"""FastAPI Service: Guarded local inference endpoint with defense-in-depth safety checks."""

from contextlib import asynccontextmanager
from dataclasses import dataclass
from decimal import Decimal
import hmac
import logging
import math
import os
from pathlib import Path
import threading
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from sql_grpo.data.schema_serializer import SchemaSerializer
from sql_grpo.env.db_registry import DatabaseRegistry
from sql_grpo.env.sqlite_sandbox import SQLiteSandbox
from sql_grpo.serving.bootstrap import ensure_fixture_database
from sql_grpo.serving.generator import SQLGenerator
from sql_grpo.serving.inference import ModelUnavailableError, load_local_env
from sql_grpo.serving.schemas import (
    ConsensusStatus,
    ExecutionStatus,
    GenerationJobCreateResponse,
    GenerationJobStatusResponse,
    TextToSQLRequest,
    TextToSQLResponse,
    ValidationStatus,
)

load_local_env()

logger = logging.getLogger(__name__)
if not logger.handlers:
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

_REPO_ROOT = Path(__file__).resolve().parents[3]


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return float(raw.strip())
    except ValueError:
        return default


_MAX_CONCURRENT_INFERENCE = max(1, _env_int("MAX_CONCURRENT_INFERENCE", 2))
_INFERENCE_SEMAPHORE = threading.Semaphore(_MAX_CONCURRENT_INFERENCE)
_API_PREVIEW_ROW_LIMIT = max(10, _env_int("API_PREVIEW_ROW_LIMIT", 500))
_DATA_ROOT = os.getenv("DATA_ROOT", "./data")
_API_AUTH_TOKEN = (os.getenv("API_AUTH_TOKEN") or "").strip()


def _serialize_result_cell(val: Any) -> Any:
    """Converts SQLite cell values to JSON-compliant primitives without losing type fidelity."""
    if val is None or isinstance(val, (bool, int, str)):
        return val
    if isinstance(val, float):
        if math.isnan(val):
            return "NaN"
        if math.isinf(val):
            return "Infinity" if val > 0 else "-Infinity"
        return val
    if isinstance(val, Decimal):
        if val.is_nan():
            return "NaN"
        if val.is_infinite():
            return "Infinity" if val > 0 else "-Infinity"
        return float(val) if val.as_tuple().exponent < 0 else int(val)
    if isinstance(val, (bytes, bytearray, memoryview)):
        raw = bytes(val)
        return f"0x{raw.hex()}" if len(raw) <= 64 else f"0x{raw[:64].hex()}… ({len(raw)} bytes)"
    return str(val)

registry = DatabaseRegistry(data_root=_DATA_ROOT)
sandbox = SQLiteSandbox(
    row_limit=_env_int("SANDBOX_ROW_LIMIT", 5000),
    byte_limit=_env_int("SANDBOX_BYTE_LIMIT", 1_048_576),
    timeout_seconds=_env_float("SANDBOX_TIMEOUT_SECONDS", 2.5),
    isolate_process=_env_bool("SANDBOX_ISOLATE_PROCESS", True),
    hard_timeout_seconds=_env_float("SANDBOX_HARD_TIMEOUT_SECONDS", 4.0),
)
serializer = SchemaSerializer()
generator = SQLGenerator(registry=registry, sandbox=sandbox)


def _preload_model_background() -> None:
    try:
        logger.info("Background model preload started.")
        generator.inference_backend._ensure_loaded()
        logger.info("Background model preload completed successfully.")
    except Exception as exc:
        logger.warning("Background model preload did not complete (%s: %s).", type(exc).__name__, exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        ensure_fixture_database(registry.data_root)
    except Exception as exc:
        logger.warning("Failed to ensure fixture database under %s: %s", registry.data_root, exc)

    if _env_bool("SERVING_PRELOAD_IN_BACKGROUND", False) and not generator.inference_backend.is_ready():
        threading.Thread(target=_preload_model_background, name="model-preload", daemon=True).start()

    logger.info(
        "QueryAlign serving API starting (max_concurrent=%d, data_root=%s).",
        _MAX_CONCURRENT_INFERENCE,
        registry.data_root,
    )
    yield
    logger.info("QueryAlign serving API shutting down cleanly.")


app = FastAPI(
    title="Autonomous Text-to-SQL Engine (RLVR + GRPO)",
    description="Guarded local-inference API service for Text-to-SQL generation and execution.",
    version="0.2.0",
    lifespan=lifespan,
)


def is_http_request_authorized(
    path: str,
    headers: List[Tuple[bytes, bytes]] | Dict[str, str],
    expected_token: Optional[str] = None,
    method: str = "GET",
) -> bool:
    """Validate optional API_AUTH_TOKEN for protected endpoints while keeping probes open."""
    if method.upper() == "OPTIONS":
        return True
    token = _API_AUTH_TOKEN if expected_token is None else expected_token.strip()
    if not token:
        return True
    if not (path == "/generate" or path.startswith("/generate/") or path.startswith("/databases")):
        return True

    if isinstance(headers, dict):
        norm_headers = {str(k).lower(): str(v) for k, v in headers.items()}
    else:
        norm_headers = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in headers
        }

    auth_header = norm_headers.get("authorization", "")
    bearer = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    x_api_key = norm_headers.get("x-api-key", "").strip()
    supplied = bearer or x_api_key
    return bool(supplied and hmac.compare_digest(supplied, token))


class _OptionalAPIAuthASGIMiddleware:
    """Pure-ASGI optional Bearer / X-API-Key authentication middleware."""

    def __init__(self, asgi_app):
        self.app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and not is_http_request_authorized(
            path=scope.get("path", ""),
            headers=scope.get("headers") or [],
            method=scope.get("method", "GET"),
        ):
            resp = JSONResponse(status_code=401, content={"detail": "Unauthorized"})
            await resp(scope, receive, send)
            return
        await self.app(scope, receive, send)


# Register auth inside CORS so even 401 responses receive CORS headers for cross-origin SPAs.
app.add_middleware(_OptionalAPIAuthASGIMiddleware)

_cors_origins_raw = (os.getenv("CORS_ORIGINS") or "").strip()
if _cors_origins_raw:
    _cors_origins: List[str] = [
        o.strip().rstrip("/") if o.strip() != "*" else "*"
        for o in _cors_origins_raw.split(",")
        if o.strip()
    ]
    if _cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=_cors_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "X-API-Key", "ngrok-skip-browser-warning"],
        )


@app.get("/health")
def health() -> Dict[str, str]:
    """Liveness probe: confirms the HTTP service process is alive without exposing internals."""
    return {"status": "ok", "service": "sql-grpo-serving"}


@app.get("/ready")
def ready(response: Response) -> Dict[str, Any]:
    """Readiness probe: distinguishes process alive from local model/database readiness."""
    dbs = registry.list_available_databases()
    model_ready = generator.inference_backend.is_ready()
    is_ready = bool(dbs) and model_ready
    if not is_ready:
        response.status_code = 503
    return {
        "status": "ready" if is_ready else "not_ready",
        "model_ready": model_ready,
        "databases_count": len(dbs),
    }


@app.get("/databases")
def get_databases() -> Dict[str, Any]:
    return {"databases": registry.list_available_databases()}


@app.get("/databases/{db_id}/schema")
def get_schema(db_id: str) -> Dict[str, Any]:
    if not registry.is_registered(db_id):
        raise HTTPException(
            status_code=400,
            detail=f"Database '{db_id}' is not in approved registry.",
        )
    try:
        db_path = registry.get_path(db_id)
        info = serializer.serialize_database(db_path)
        text = serializer.to_compact_text(info)
        return {"database_id": db_id, "schema_text": text, "metadata": info}
    except Exception as exc:
        logger.exception("Schema serialization failed for database_id=%s: %s", db_id, type(exc).__name__)
        raise HTTPException(status_code=500, detail="Failed to inspect schema metadata.")


def _is_oom_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "out of memory" in msg or "cuda error" in msg or type(exc).__name__ == "OutOfMemoryError"


@dataclass
class _GenerationJob:
    job_id: str
    status: str
    created_at: float
    completed_at: Optional[float] = None
    result: Optional[TextToSQLResponse] = None
    error: Optional[str] = None
    status_code: Optional[int] = None


_JOBS_LOCK = threading.Lock()
_GENERATION_JOBS: Dict[str, _GenerationJob] = {}
_MAX_RETAINED_JOBS = 64
_JOB_TTL_SECONDS = 3600.0


def _prune_jobs_locked(now: Optional[float] = None) -> None:
    """Evict expired or excess finished jobs while _JOBS_LOCK is held."""
    ts = time.time() if now is None else now
    expired_ids = [
        jid
        for jid, j in _GENERATION_JOBS.items()
        if j.completed_at is not None and (ts - j.completed_at) > _JOB_TTL_SECONDS
    ]
    for jid in expired_ids:
        _GENERATION_JOBS.pop(jid, None)

    if len(_GENERATION_JOBS) <= _MAX_RETAINED_JOBS:
        return
    finished = sorted(
        (j for j in _GENERATION_JOBS.values() if j.completed_at is not None),
        key=lambda item: item.completed_at or item.created_at,
    )
    for item in finished[: max(0, len(_GENERATION_JOBS) - _MAX_RETAINED_JOBS)]:
        _GENERATION_JOBS.pop(item.job_id, None)


def _run_generation_locked(req: TextToSQLRequest, req_id: str, start_time: float) -> TextToSQLResponse:
    """Execute generation, AST validation, and sandbox evaluation while holding _INFERENCE_SEMAPHORE."""
    try:
        mode = "Majority@8 (Self-Consistency)" if req.num_candidates > 1 else "Greedy (Pass@1)"
        result = generator.execute_and_evaluate(
            question=req.question,
            database_id=req.database_id,
            model_choice=req.model_choice,
            inference_mode=mode,
            execute=req.execute,
            num_candidates=req.num_candidates,
        )
    except ModelUnavailableError as exc:
        logger.error("request_id=%s model unavailable: %s", req_id, exc)
        raise HTTPException(
            status_code=503,
            detail="Local Text-to-SQL model is currently unavailable.",
        )
    except Exception as exc:
        if _is_oom_error(exc):
            logger.error("request_id=%s inference OOM: %s", req_id, type(exc).__name__)
            try:
                import torch

                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
            except Exception:
                pass
            raise HTTPException(
                status_code=503,
                detail="Inference device ran out of memory; reduce candidate count and retry.",
            )
        logger.exception("request_id=%s unexpected generation error: %s", req_id, type(exc).__name__)
        raise HTTPException(status_code=500, detail="Internal generation error.")

    total_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
    latencies: Dict[str, float] = {
        "generation": result.generation_latency_ms,
        "validation": result.validation_latency_ms,
        "execution": result.execution_latency_ms,
        "total": total_ms,
    }

    cand_count = len(result.candidates) if result.candidates else 1
    safe_count = (
        sum(1 for c in result.candidates if c.is_ast_safe)
        if result.candidates
        else (1 if result.ast_safe else 0)
    )
    exec_count = (
        sum(1 for c in result.candidates if c.is_executed)
        if result.candidates
        else (1 if (result.execution_result and result.execution_result.success) else 0)
    )

    consensus_status = None
    if result.voting_outcome:
        vo = result.voting_outcome
        consensus_status = ConsensusStatus(
            enabled=True,
            cluster_size=vo.cluster_size,
            total_candidates=vo.total_candidates,
            confidence_score=round(vo.confidence_score, 3),
            abstention_reason=vo.abstention_reason,
            num_safe=vo.num_safe,
            num_executed=vo.num_executed,
        )

    if not result.format_valid:
        resp = TextToSQLResponse(
            request_id=req_id,
            status="format_error",
            sql=None,
            execution_verified=False,
            validation=ValidationStatus(
                format_valid=False,
                ast_safe=False,
                error_code=result.ast_error_code or "TAG_SYNTAX_ERROR",
            ),
            consensus=consensus_status,
            candidate_count=cand_count,
            safe_candidate_count=safe_count,
            executed_candidate_count=exec_count,
            adapter_sha256=result.adapter_sha256,
            latency_ms=latencies,
        )
        logger.info("request_id=%s db=%s status=%s total_ms=%.2f", req_id, req.database_id, resp.status, total_ms)
        return resp

    if not result.ast_safe:
        resp = TextToSQLResponse(
            request_id=req_id,
            status="ast_rejected",
            sql=None,
            execution_verified=False,
            validation=ValidationStatus(
                format_valid=True,
                ast_safe=False,
                error_code=result.ast_error_code,
                error_message=result.ast_error_message,
            ),
            consensus=consensus_status,
            candidate_count=cand_count,
            safe_candidate_count=safe_count,
            executed_candidate_count=exec_count,
            adapter_sha256=result.adapter_sha256,
            latency_ms=latencies,
        )
        logger.info("request_id=%s db=%s status=%s err=%s total_ms=%.2f", req_id, req.database_id, resp.status, result.ast_error_code, total_ms)
        return resp

    if result.voting_outcome and result.voting_outcome.is_abstained:
        resp = TextToSQLResponse(
            request_id=req_id,
            status="abstained",
            sql=None,
            execution_verified=False,
            verification_label=result.voting_outcome.abstention_reason or "ABSTAINED",
            validation=ValidationStatus(format_valid=True, ast_safe=True),
            consensus=consensus_status,
            candidate_count=cand_count,
            safe_candidate_count=safe_count,
            executed_candidate_count=exec_count,
            adapter_sha256=result.adapter_sha256,
            latency_ms=latencies,
        )
        logger.info(
            "request_id=%s db=%s status=abstained reason=%s total_ms=%.2f",
            req_id,
            req.database_id,
            result.voting_outcome.abstention_reason,
            total_ms,
        )
        return resp

    if not req.execute:
        resp = TextToSQLResponse(
            request_id=req_id,
            status="not_execution_verified",
            sql=result.selected_sql,
            execution_verified=False,
            verification_label="not execution-verified",
            validation=ValidationStatus(format_valid=True, ast_safe=True),
            execution=None,
            result_preview=None,
            columns=None,
            consensus=consensus_status,
            candidate_count=cand_count,
            safe_candidate_count=safe_count,
            executed_candidate_count=0,
            adapter_sha256=result.adapter_sha256,
            latency_ms=latencies,
        )
        logger.info("request_id=%s db=%s status=%s total_ms=%.2f", req_id, req.database_id, resp.status, total_ms)
        return resp

    exec_status = None
    result_preview = None
    columns = None
    resp_status = "success"
    exec_verified = False

    if result.execution_result:
        res = result.execution_result
        exec_status = ExecutionStatus(
            success=res.success,
            complete=res.complete,
            row_count=res.row_count_seen,
            truncated=res.truncated,
            error_code=res.error_code,
            error_message=res.error_message_safe,
        )
        if not res.success:
            resp_status = "execution_error"
        elif res.truncated or not res.complete:
            resp_status = "truncated"
        else:
            exec_verified = True
            columns = list(res.columns)
            if res.rows is not None:
                result_preview = [
                    [_serialize_result_cell(cell) for cell in r]
                    for r in res.rows[:_API_PREVIEW_ROW_LIMIT]
                ]

    resp = TextToSQLResponse(
        request_id=req_id,
        status=resp_status,
        sql=result.selected_sql,
        execution_verified=exec_verified,
        validation=ValidationStatus(format_valid=True, ast_safe=True),
        execution=exec_status,
        result_preview=result_preview,
        columns=columns,
        consensus=consensus_status,
        candidate_count=cand_count,
        safe_candidate_count=safe_count,
        executed_candidate_count=exec_count,
        adapter_sha256=result.adapter_sha256,
        latency_ms=latencies,
    )
    logger.info(
        "request_id=%s db=%s status=%s rows=%s total_ms=%.2f",
        req_id,
        req.database_id,
        resp.status,
        exec_status.row_count if exec_status else 0,
        total_ms,
    )
    return resp


def _execute_generation_job(job_id: str, req: TextToSQLRequest, start_time: float) -> None:
    """Background worker completing an async generation job and releasing _INFERENCE_SEMAPHORE."""
    try:
        resp = _run_generation_locked(req=req, req_id=job_id, start_time=start_time)
        with _JOBS_LOCK:
            job = _GENERATION_JOBS.get(job_id)
            if job is not None:
                job.status = "completed"
                job.completed_at = time.time()
                job.result = resp
            _prune_jobs_locked()
    except HTTPException as exc:
        with _JOBS_LOCK:
            job = _GENERATION_JOBS.get(job_id)
            if job is not None:
                job.status = "failed"
                job.completed_at = time.time()
                job.error = str(exc.detail)
                job.status_code = exc.status_code
            _prune_jobs_locked()
    except Exception as exc:
        logger.exception("job_id=%s unexpected generation error: %s", job_id, type(exc).__name__)
        with _JOBS_LOCK:
            job = _GENERATION_JOBS.get(job_id)
            if job is not None:
                job.status = "failed"
                job.completed_at = time.time()
                job.error = "Internal generation error."
                job.status_code = 500
            _prune_jobs_locked()
    finally:
        _INFERENCE_SEMAPHORE.release()


@app.post("/generate", response_model=TextToSQLResponse)
def generate(req: TextToSQLRequest) -> TextToSQLResponse:
    req_id = f"req_{uuid.uuid4().hex[:8]}"
    start_time = time.perf_counter()

    if not registry.is_registered(req.database_id):
        raise HTTPException(
            status_code=400,
            detail=f"Database '{req.database_id}' is not in approved registry.",
        )

    acquired = _INFERENCE_SEMAPHORE.acquire(timeout=0.05)
    if not acquired:
        logger.warning("request_id=%s rejected due to inference queue capacity", req_id)
        raise HTTPException(
            status_code=503,
            detail="Inference queue is currently full; please retry shortly.",
        )

    try:
        return _run_generation_locked(req=req, req_id=req_id, start_time=start_time)
    finally:
        _INFERENCE_SEMAPHORE.release()


@app.post("/generate/jobs", status_code=202, response_model=GenerationJobCreateResponse)
def create_generation_job(req: TextToSQLRequest) -> GenerationJobCreateResponse:
    """Start an asynchronous Text-to-SQL generation job to avoid reverse-proxy HTTP timeouts."""
    if not registry.is_registered(req.database_id):
        raise HTTPException(
            status_code=400,
            detail=f"Database '{req.database_id}' is not in approved registry.",
        )

    acquired = _INFERENCE_SEMAPHORE.acquire(timeout=0.05)
    if not acquired:
        logger.warning("async job rejected due to inference queue capacity")
        raise HTTPException(
            status_code=503,
            detail="Inference queue is currently full; please retry shortly.",
        )

    job_id = f"job_{uuid.uuid4().hex[:12]}"
    created_at = time.time()
    start_time = time.perf_counter()
    transferred = False
    try:
        with _JOBS_LOCK:
            _prune_jobs_locked(created_at)
            _GENERATION_JOBS[job_id] = _GenerationJob(
                job_id=job_id,
                status="running",
                created_at=created_at,
            )

        worker = threading.Thread(
            target=_execute_generation_job,
            args=(job_id, req, start_time),
            name=f"gen-{job_id}",
            daemon=True,
        )
        worker.start()
        transferred = True
        return GenerationJobCreateResponse(
            job_id=job_id,
            status="running",
            created_at=created_at,
        )
    finally:
        if not transferred:
            with _JOBS_LOCK:
                _GENERATION_JOBS.pop(job_id, None)
            _INFERENCE_SEMAPHORE.release()


@app.get("/generate/jobs/{job_id}", response_model=GenerationJobStatusResponse)
def get_generation_job(job_id: str) -> GenerationJobStatusResponse:
    """Poll the status and result of an asynchronous generation job."""
    with _JOBS_LOCK:
        _prune_jobs_locked()
        job = _GENERATION_JOBS.get(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail=f"Generation job '{job_id}' not found.")
        return GenerationJobStatusResponse(
            job_id=job.job_id,
            status=job.status,
            created_at=job.created_at,
            completed_at=job.completed_at,
            result=job.result,
            error=job.error,
            status_code=job.status_code,
        )


def _configure_frontend_serving(application: FastAPI) -> None:
    """Serve built React SPA static assets when frontend/dist exists."""
    dist_env = os.getenv("FRONTEND_DIST_DIR")
    if dist_env:
        dist_dir = Path(dist_env).resolve(strict=False)
    else:
        repo_dist = (_REPO_ROOT / "frontend" / "dist").resolve(strict=False)
        dist_dir = (
            repo_dist
            if (repo_dist / "index.html").is_file()
            else (Path.cwd() / "frontend" / "dist").resolve(strict=False)
        )
    index_html = dist_dir / "index.html"

    if not index_html.is_file():
        @application.get("/", include_in_schema=False)
        def root_info() -> Dict[str, str]:
            return {
                "service": "sql-grpo-serving",
                "health": "/health",
                "ready": "/ready",
                "docs": "/docs",
            }
        return

    assets_dir = dist_dir / "assets"
    if assets_dir.is_dir():
        application.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    _reserved_prefixes = ("health", "ready", "databases", "generate", "docs", "redoc", "openapi.json")

    @application.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        clean = (full_path or "").lstrip("/")
        if clean and any(clean == p or clean.startswith(f"{p}/") for p in _reserved_prefixes):
            raise HTTPException(status_code=404, detail="Not found")

        if clean:
            candidate = (dist_dir / clean).resolve(strict=False)
            try:
                candidate.relative_to(dist_dir)
            except ValueError:
                raise HTTPException(status_code=404, detail="Not found")
            if candidate.is_file():
                return FileResponse(candidate)

        return FileResponse(index_html)


_configure_frontend_serving(app)
