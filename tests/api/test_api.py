"""API Acceptance Tests covering FastAPI validation, safety, readiness, and error handling."""

from unittest.mock import patch
from fastapi import HTTPException, Response
from pydantic import ValidationError
import pytest

from sql_grpo.env.sqlite_sandbox import SQLiteSandbox
from sql_grpo.serving import api
from sql_grpo.serving.generator import SQLGenerator
from sql_grpo.serving.inference import ModelUnavailableError
from sql_grpo.serving.schemas import TextToSQLRequest
from tests.serving.test_generator import StubInferenceBackend


def _with_stub_generator(completions_by_mode=None, ready=True):
    stub = StubInferenceBackend(completions_by_mode=completions_by_mode)
    stub.is_ready = lambda: ready
    gen = SQLGenerator(
        registry=api.registry,
        sandbox=SQLiteSandbox(),
        inference_backend=stub,
    )
    return gen, stub


def test_health_and_readiness_distinguish_liveness_from_model_ready():
    h = api.health()
    assert h["status"] == "ok"

    gen_not_ready, _ = _with_stub_generator(ready=False)
    with patch.object(api, "generator", gen_not_ready):
        resp = Response()
        r = api.ready(resp)
        assert resp.status_code == 503
        assert r["status"] == "not_ready"
        assert r["model_ready"] is False

    gen_ready, _ = _with_stub_generator(ready=True)
    with patch.object(api, "generator", gen_ready):
        resp = Response()
        r = api.ready(resp)
        assert r["status"] == "ready"
        assert r["model_ready"] is True


def test_request_validation_rejects_empty_whitespace_and_unknown_db():
    for bad_q in ["", "   \n\t  ", "x" * 501]:
        with pytest.raises(ValidationError):
            TextToSQLRequest(database_id="test_company", question=bad_q)

    with pytest.raises(ValidationError):
        TextToSQLRequest(database_id="test_company", question="list", num_candidates=9)

    with pytest.raises(HTTPException) as exc:
        api.generate(TextToSQLRequest(database_id="../../etc", question="list employee"))
    assert exc.value.status_code == 400


def test_execute_false_skips_execution_and_marks_not_verified():
    gen, _ = _with_stub_generator({1: ["<sql>SELECT name FROM employee</sql>"]})
    with patch.object(api, "generator", gen):
        res = api.generate(
            TextToSQLRequest(
                database_id="test_company",
                question="list employee name",
                num_candidates=1,
                execute=False,
            )
        )
    assert res.status == "not_execution_verified"
    assert res.execution_verified is False
    assert res.verification_label == "not execution-verified"
    assert res.sql == "SELECT name FROM employee"
    assert res.execution is None
    assert res.result_preview is None
    assert res.latency_ms["execution"] == 0.0


def test_unsafe_sql_rejected_without_execution_and_no_path_leak():
    gen, _ = _with_stub_generator({1: ["<sql>DROP TABLE employee;</sql>"]})
    with patch.object(api, "generator", gen):
        res = api.generate(
            TextToSQLRequest(database_id="test_company", question="drop employee", execute=True)
        )
    assert res.status == "ast_rejected"
    assert res.sql is None
    assert res.execution is None
    assert res.validation.ast_safe is False
    assert res.validation.error_code == "DISALLOWED_OPERATION"


def test_majority8_consensus_and_abstention_status():
    # Consensus elected
    gen_ok, _ = _with_stub_generator({8: ["<sql>SELECT name FROM employee</sql>"] * 5 + ["bad"] * 3})
    with patch.object(api, "generator", gen_ok):
        res_ok = api.generate(
            TextToSQLRequest(database_id="test_company", question="list names", num_candidates=8)
        )
    assert res_ok.status == "success"
    assert res_ok.execution_verified is True
    assert res_ok.candidate_count == 8
    assert res_ok.safe_candidate_count == 5
    assert res_ok.executed_candidate_count == 5
    assert res_ok.consensus is not None and res_ok.consensus.cluster_size == 5
    assert len(res_ok.result_preview or []) == 5

    # Tie -> abstained (must not return sql or status="success")
    tie_cands = ["<sql>SELECT name FROM employee</sql>"] * 4 + ["<sql>SELECT name FROM department</sql>"] * 4
    gen_tie, _ = _with_stub_generator({8: tie_cands})
    with patch.object(api, "generator", gen_tie):
        res_tie = api.generate(
            TextToSQLRequest(database_id="test_company", question="list names", num_candidates=8)
        )
    assert res_tie.status == "abstained"
    assert res_tie.sql is None
    assert res_tie.execution_verified is False
    assert res_tie.consensus is not None and res_tie.consensus.abstention_reason == "NO_CONSENSUS_TIE"


def test_model_unavailable_oom_and_queue_full_return_503_without_leaks():
    class _BrokenBackend:
        def is_ready(self):
            return False

        def status(self):
            return {"loaded": False}

        def generate(self, **_kwargs):
            raise ModelUnavailableError("C:\\secret\\host\\path\\missing")

    gen_broken = SQLGenerator(registry=api.registry, sandbox=SQLiteSandbox(), inference_backend=_BrokenBackend())
    with patch.object(api, "generator", gen_broken):
        with pytest.raises(HTTPException) as exc:
            api.generate(TextToSQLRequest(database_id="test_company", question="list"))
        assert exc.value.status_code == 503
        assert "C:\\secret" not in str(exc.value.detail)

    class _OOMBackend(_BrokenBackend):
        def generate(self, **_kwargs):
            raise RuntimeError("CUDA out of memory while allocating tensor")

    gen_oom = SQLGenerator(registry=api.registry, sandbox=SQLiteSandbox(), inference_backend=_OOMBackend())
    with patch.object(api, "generator", gen_oom):
        with pytest.raises(HTTPException) as exc_oom:
            api.generate(TextToSQLRequest(database_id="test_company", question="list"))
        assert exc_oom.value.status_code == 503
        assert "memory" in str(exc_oom.value.detail).lower()

    # Queue full check
    class _BusySem:
        def acquire(self, timeout=None):
            return False

        def release(self):
            pass

    gen_ok, _ = _with_stub_generator()
    with patch.object(api, "generator", gen_ok), patch.object(api, "_INFERENCE_SEMAPHORE", _BusySem()):
        with pytest.raises(HTTPException) as exc_q:
            api.generate(TextToSQLRequest(database_id="test_company", question="list"))
        assert exc_q.value.status_code == 503


def test_async_generation_jobs_lifecycle_and_errors():
    import time

    # Unknown DB fails fast with 400
    with pytest.raises(HTTPException) as exc_db:
        api.create_generation_job(TextToSQLRequest(database_id="missing_db", question="list"))
    assert exc_db.value.status_code == 400

    # Unknown job ID returns 404
    with pytest.raises(HTTPException) as exc_404:
        api.get_generation_job("job_does_not_exist")
    assert exc_404.value.status_code == 404

    # Happy path job completion
    gen_ok, _ = _with_stub_generator({1: ["<sql>SELECT name FROM employee</sql>"]})
    with patch.object(api, "generator", gen_ok):
        created = api.create_generation_job(
            TextToSQLRequest(database_id="test_company", question="list employee name")
        )
        assert created.status == "running"
        deadline = time.perf_counter() + 5.0
        polled = api.get_generation_job(created.job_id)
        while polled.status == "running" and time.perf_counter() < deadline:
            time.sleep(0.02)
            polled = api.get_generation_job(created.job_id)

    assert polled.status == "completed"
    assert polled.result is not None
    assert polled.result.sql == "SELECT name FROM employee"
    assert polled.result.execution_verified is True

    # Failure path maps ModelUnavailableError to status="failed", status_code=503 and releases semaphore
    class _BrokenBackend:
        def is_ready(self):
            return False

        def status(self):
            return {"loaded": False}

        def generate(self, **_kwargs):
            raise ModelUnavailableError("C:\\secret\\missing")

    gen_broken = SQLGenerator(registry=api.registry, sandbox=SQLiteSandbox(), inference_backend=_BrokenBackend())
    with patch.object(api, "generator", gen_broken):
        created_err = api.create_generation_job(
            TextToSQLRequest(database_id="test_company", question="list employee name")
        )
        deadline = time.perf_counter() + 5.0
        polled_err = api.get_generation_job(created_err.job_id)
        while polled_err.status == "running" and time.perf_counter() < deadline:
            time.sleep(0.02)
            polled_err = api.get_generation_job(created_err.job_id)

    assert polled_err.status == "failed"
    assert polled_err.status_code == 503
    assert polled_err.error is not None and "C:\\secret" not in polled_err.error

    # Verify semaphore was released after failure
    assert api._INFERENCE_SEMAPHORE.acquire(timeout=0.05) is True
    api._INFERENCE_SEMAPHORE.release()


def test_execution_results_preserve_all_rows_types_nulls_empty_and_runtime_errors():
    import json

    # 1. Cross join returning > 10 rows (25 rows) preserves all rows and exact column casing
    sql_25_rows = (
        "<sql>SELECT e1.name AS EmployeeName, e2.salary AS SalaryAmount "
        "FROM employee AS e1 CROSS JOIN employee AS e2</sql>"
    )
    gen_25, _ = _with_stub_generator({1: [sql_25_rows]})
    with patch.object(api, "generator", gen_25):
        res_25 = api.generate(
            TextToSQLRequest(database_id="test_company", question="pair employees")
        )
    assert res_25.status == "success"
    assert res_25.execution_verified is True
    assert res_25.columns == ["EmployeeName", "SalaryAmount"]
    assert res_25.execution is not None and res_25.execution.row_count == 25
    assert res_25.result_preview is not None and len(res_25.result_preview) == 25

    # 2. Empty result set (0 rows) preserves column names and complete=True
    gen_empty, _ = _with_stub_generator(
        {1: ["<sql>SELECT name, salary FROM employee WHERE salary < 0</sql>"]}
    )
    with patch.object(api, "generator", gen_empty):
        res_empty = api.generate(
            TextToSQLRequest(database_id="test_company", question="negative salary")
        )
    assert res_empty.status == "success"
    assert res_empty.execution_verified is True
    assert res_empty.columns == ["name", "salary"]
    assert res_empty.result_preview == []
    assert res_empty.execution is not None and res_empty.execution.row_count == 0

    # 3. Special types (NULL, empty string, zero, float, NaN/Inf, bytes) serialize cleanly to JSON
    assert api._serialize_result_cell(None) is None
    assert api._serialize_result_cell("") == ""
    assert api._serialize_result_cell(0) == 0
    assert api._serialize_result_cell(False) is False
    assert api._serialize_result_cell(float("nan")) == "NaN"
    assert api._serialize_result_cell(float("inf")) == "Infinity"
    assert api._serialize_result_cell(b"\xde\xad\xbe\xef") == "0xdeadbeef"
    json.dumps(
        [
            api._serialize_result_cell(v)
            for v in (None, "", 0, False, float("nan"), float("inf"), b"\x01\x02")
        ]
    )

    gen_types, _ = _with_stub_generator(
        {1: ["<sql>SELECT NULL AS null_col, '' AS empty_col, 0 AS zero_col, 12.5 AS num_col FROM employee LIMIT 1</sql>"]}
    )
    with patch.object(api, "generator", gen_types):
        res_types = api.generate(
            TextToSQLRequest(database_id="test_company", question="special types")
        )
    assert res_types.status == "success"
    assert res_types.columns == ["null_col", "empty_col", "zero_col", "num_col"]
    assert res_types.result_preview == [[None, "", 0, 12.5]]

    # 4. Runtime SQLite operational failure reports execution_error (never mislabeled as truncated)
    gen_err, _ = _with_stub_generator(
        {1: ["<sql>SELECT COUNT(DISTINCT emp_id, name) FROM employee</sql>"]}
    )
    with patch.object(api, "generator", gen_err):
        res_err = api.generate(
            TextToSQLRequest(database_id="test_company", question="bad distinct count")
        )
    assert res_err.status == "execution_error"
    assert res_err.execution_verified is False
    assert res_err.execution is not None
    assert res_err.execution.success is False
    assert res_err.execution.truncated is False
    assert res_err.execution.error_code == "SQLITE_OPERATIONAL_ERROR"
    assert res_err.execution.error_message and "count" in res_err.execution.error_message.lower()
    assert res_err.result_preview is None
