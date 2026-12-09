"""Deployment Readiness Tests for Render, Docker, Bootstrap, SPA Serving, and Env Config."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from unittest.mock import patch
import zipfile

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
import pytest
import yaml

from sql_grpo.data.fixtures.create_fixtures import create_test_db
from sql_grpo.env.db_registry import DatabaseRegistry
from sql_grpo.serving import api
from sql_grpo.serving.bootstrap import ensure_adapter_from_archive, ensure_fixture_database
from sql_grpo.serving.client import ServingAPIClient
from sql_grpo.serving.inference import load_serving_config


def test_package_fixture_creates_valid_registry_db(tmp_path):
    db_file = tmp_path / "fixtures" / "test_company.sqlite"
    create_test_db(db_file)
    assert db_file.is_file() and db_file.stat().st_size > 0

    ensured = ensure_fixture_database(tmp_path)
    assert ensured == db_file

    reg = DatabaseRegistry(data_root=tmp_path)
    assert "test_company" in reg.list_available_databases()


def test_bootstrap_adapter_archive_extract_and_checksum(tmp_path, monkeypatch):
    payload = b"safetensors-mock-weights"
    zip_path = tmp_path / "grpo_archive.zip"
    with zipfile.ZipFile(zip_path, "w") as zf:
        zf.writestr("outputs/grpo/final_adapter/adapter_model.safetensors", payload)
        zf.writestr("outputs/grpo/final_adapter/adapter_config.json", json.dumps({"peft_type": "LORA"}))

    expected_sha = hashlib.sha256(zip_path.read_bytes()).hexdigest().upper()
    target_dir = tmp_path / "out" / "grpo" / "final_adapter"

    monkeypatch.setattr(
        "sql_grpo.serving.bootstrap.acquire_dataset_archive",
        lambda urls, dest_path, expected_sha256=None, force=False: (
            (
                dest_path.parent.mkdir(parents=True, exist_ok=True),
                dest_path.write_bytes(zip_path.read_bytes()),
                {"sha256": expected_sha},
            )[-1]
            if (not expected_sha256 or expected_sha256 == expected_sha)
            else (_ for _ in ()).throw(ValueError("SHA-256 mismatch"))
        ),
    )

    res = ensure_adapter_from_archive(
        target_dir=target_dir,
        archive_url="https://example.com/grpo.zip",
        expected_sha256=expected_sha,
        label="grpo",
    )
    assert res == target_dir
    assert (target_dir / "adapter_model.safetensors").read_bytes() == payload
    assert (target_dir / "adapter_config.json").is_file()

    with pytest.raises(ValueError, match="SHA-256"):
        ensure_adapter_from_archive(
            target_dir=tmp_path / "out2" / "final_adapter",
            archive_url="https://example.com/grpo.zip",
            expected_sha256="0" * 64,
            label="grpo",
        )


def test_serving_config_env_overrides(monkeypatch):
    monkeypatch.setenv("DATA_ROOT", "/var/data/data")
    monkeypatch.setenv("OUTPUT_ROOT", "/var/data/outputs")
    monkeypatch.setenv("SERVING_DEVICE", "cpu")
    monkeypatch.setenv("SERVING_CPU_DTYPE", "bfloat16")
    monkeypatch.setenv("SERVING_LOAD_IN_4BIT", "false")
    monkeypatch.setenv("SERVING_LAZY_LOAD", "false")
    monkeypatch.setenv("GRPO_ADAPTER_REPO_ID", "org/queryalign-grpo")
    monkeypatch.setenv("SFT_ADAPTER_REPO_ID", "org/queryalign-sft")
    monkeypatch.setenv("TORCH_NUM_THREADS", "4")
    monkeypatch.setenv("MAX_NEW_TOKENS", "128")

    cfg = load_serving_config()
    assert cfg.device == "cpu"
    assert cfg.cpu_dtype == "bfloat16"
    assert cfg.load_in_4bit is False
    assert cfg.lazy_load is False
    assert cfg.grpo_adapter_repo_id == "org/queryalign-grpo"
    assert cfg.sft_adapter_repo_id == "org/queryalign-sft"
    assert cfg.torch_num_threads == 4
    assert cfg.max_new_tokens == 128
    assert Path(cfg.default_adapter) == Path("/var/data/outputs/grpo/final_adapter")
    assert Path(cfg.sft_adapter) == Path("/var/data/outputs/sft/best_adapter")


def test_optional_api_auth_middleware_and_client_hostport():
    client = ServingAPIClient("queryalign-api:10000")
    assert client.base_url == "http://queryalign-api:10000"

    with patch.object(api, "_API_AUTH_TOKEN", "test-secret-token"):
        # Probes remain open without auth
        assert api.is_http_request_authorized("/health", []) is True
        assert api.is_http_request_authorized("/ready", []) is True
        assert api.is_http_request_authorized("/", []) is True

        # Protected endpoints require Bearer or X-API-Key when API_AUTH_TOKEN is set
        assert api.is_http_request_authorized("/databases", []) is False
        assert api.is_http_request_authorized("/generate", [(b"x-api-key", b"wrong")]) is False
        assert api.is_http_request_authorized("/generate/jobs", [], method="POST") is False
        assert api.is_http_request_authorized("/generate/jobs/job_1", [], method="GET") is False
        assert api.is_http_request_authorized("/databases", [(b"authorization", b"Bearer test-secret-token")]) is True
        assert api.is_http_request_authorized("/generate", [(b"x-api-key", b"test-secret-token")]) is True
        assert api.is_http_request_authorized("/generate/jobs", [(b"authorization", b"Bearer test-secret-token")], method="POST") is True

        # CORS preflight OPTIONS must remain open even when API_AUTH_TOKEN is enabled
        assert api.is_http_request_authorized("/generate", [], method="OPTIONS") is True
        assert api.is_http_request_authorized("/generate/jobs", [], method="OPTIONS") is True
        assert api.is_http_request_authorized("/databases", [], method="OPTIONS") is True


def test_cors_wrapping_allows_preflight_and_attaches_cors_to_401():
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.testclient import TestClient

    cors_app = FastAPI()

    @cors_app.get("/databases")
    def _dbs():
        return {"databases": ["test_company"]}

    cors_app.add_middleware(api._OptionalAPIAuthASGIMiddleware)
    cors_app.add_middleware(
        CORSMiddleware,
        allow_origins=["https://queryalign-ui.onrender.com"],
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-API-Key", "ngrok-skip-browser-warning"],
    )

    test_client = TestClient(cors_app)
    with patch.object(api, "_API_AUTH_TOKEN", "secret-123"):
        preflight = test_client.options(
            "/databases",
            headers={
                "Origin": "https://queryalign-ui.onrender.com",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization,ngrok-skip-browser-warning",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers.get("access-control-allow-origin") == "https://queryalign-ui.onrender.com"

        unauth = test_client.get(
            "/databases",
            headers={"Origin": "https://queryalign-ui.onrender.com"},
        )
        assert unauth.status_code == 401
        assert unauth.headers.get("access-control-allow-origin") == "https://queryalign-ui.onrender.com"

        authed = test_client.get(
            "/databases",
            headers={
                "Origin": "https://queryalign-ui.onrender.com",
                "Authorization": "Bearer secret-123",
            },
        )
        assert authed.status_code == 200
        assert authed.json() == {"databases": ["test_company"]}


def test_spa_static_serving_and_path_traversal_guard(tmp_path, monkeypatch):
    dist_dir = tmp_path / "dist"
    (dist_dir / "assets").mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html><body>QueryAlign SPA</body></html>", encoding="utf-8")
    (dist_dir / "robots.txt").write_text("User-agent: *\nAllow: /\n", encoding="utf-8")

    monkeypatch.setenv("FRONTEND_DIST_DIR", str(dist_dir))
    test_app = FastAPI()

    @test_app.get("/health")
    def _h():
        return {"status": "ok"}

    api._configure_frontend_serving(test_app)

    spa_route = next(r for r in test_app.routes if getattr(r, "path", None) == "/{full_path:path}")
    res_root = spa_route.endpoint("")
    assert isinstance(res_root, FileResponse)
    assert Path(res_root.path) == (dist_dir / "index.html").resolve()

    res_robots = spa_route.endpoint("robots.txt")
    assert isinstance(res_robots, FileResponse)
    assert Path(res_robots.path) == (dist_dir / "robots.txt").resolve()

    # Unknown client-side SPA routes fall back to index.html
    res_spa = spa_route.endpoint("evaluation")
    assert Path(res_spa.path) == (dist_dir / "index.html").resolve()

    # Reserved API prefixes must return 404 instead of SPA HTML
    with pytest.raises(HTTPException) as exc_api:
        spa_route.endpoint("databases/unknown_subroute")
    assert exc_api.value.status_code == 404

    # Path traversal outside dist_dir must be rejected
    with pytest.raises(HTTPException) as exc_trav:
        spa_route.endpoint("../secret.txt")
    assert exc_trav.value.status_code == 404


def test_real_app_endpoints_with_fixture_registry():
    assert api.health()["status"] == "ok"
    dbs = api.get_databases()["databases"]
    assert "test_company" in dbs
    schema = api.get_schema("test_company")
    assert "department" in schema["metadata"]["tables"]
    assert "employee" in schema["metadata"]["tables"]


def test_render_deployment_files_are_valid():
    repo_root = Path(__file__).resolve().parents[2]

    py_ver = (repo_root / ".python-version").read_text(encoding="utf-8").strip()
    assert py_ver.startswith("3.11")

    entrypoint_bytes = (repo_root / "entrypoint.sh").read_bytes()
    assert b"\r" not in entrypoint_bytes
    assert b"exec gosu appuser" in entrypoint_bytes

    dockerfile_txt = (repo_root / "Dockerfile").read_text(encoding="utf-8")
    assert "uvicorn sql_grpo.serving.api:app" in dockerfile_txt
    assert "${PORT:-8000}" in dockerfile_txt

    reqs = (repo_root / "requirements.txt").read_text(encoding="utf-8")
    assert "--extra-index-url https://download.pytorch.org/whl/cpu" in reqs
    assert "bitsandbytes" not in reqs
    assert "nvidia-" not in reqs
    assert "cwevals" not in reqs

    bp = yaml.safe_load((repo_root / "render.yaml").read_text(encoding="utf-8"))
    assert isinstance(bp, dict) and "services" in bp and len(bp["services"]) >= 1
    svc = bp["services"][0]
    assert svc["type"] == "web"
    assert svc["runtime"] == "docker"
    assert svc["healthCheckPath"] == "/health"
    assert svc["disk"]["mountPath"] == "/var/data"
    env_keys = {item["key"] for item in svc["envVars"]}
    assert {"DATA_ROOT", "OUTPUT_ROOT", "HF_HOME", "SERVING_CPU_DTYPE", "MAX_CONCURRENT_INFERENCE"} <= env_keys

    static_bp = yaml.safe_load((repo_root / "render-frontend-static.yaml").read_text(encoding="utf-8"))
    assert isinstance(static_bp, dict) and "services" in static_bp and len(static_bp["services"]) >= 1
    static_svc = static_bp["services"][0]
    assert static_svc["type"] == "web"
    assert static_svc["runtime"] == "static"
    assert static_svc["rootDir"] == "frontend"
    assert static_svc["staticPublishPath"] == "dist"


def test_fixtures_package_imports_without_repo_root_on_syspath(tmp_path):
    """Mirror Docker build: executing create_fixtures.py and importing sql_grpo.data.fixtures without repo root on sys.path."""
    repo_root = Path(__file__).resolve().parents[2]

    import_env = os.environ.copy()
    import_env["PYTHONPATH"] = str(repo_root / "src")
    res_import = subprocess.run(
        [sys.executable, "-c", "import sql_grpo.data.fixtures as f; assert callable(f.create_test_db)"],
        cwd=tmp_path,
        env=import_env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_import.returncode == 0, f"stderr: {res_import.stderr}"

    script_env = os.environ.copy()
    script_env.pop("PYTHONPATH", None)
    (tmp_path / "data" / "fixtures").mkdir(parents=True, exist_ok=True)
    res_script = subprocess.run(
        [sys.executable, str(repo_root / "data" / "fixtures" / "create_fixtures.py")],
        cwd=tmp_path,
        env=script_env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_script.returncode == 0, f"stderr: {res_script.stderr}"
    db_file = tmp_path / "data" / "fixtures" / "test_company.sqlite"
    assert db_file.is_file() and db_file.stat().st_size > 0


def test_all_src_packages_tracked_by_git_and_built_into_wheel(tmp_path):
    """Ensure no src/ package (such as sql_grpo.env) is git-ignored or omitted from the built wheel."""
    setuptools = pytest.importorskip("setuptools")
    repo_root = Path(__file__).resolve().parents[2]

    discovered = set(setuptools.find_packages(str(repo_root / "src")))
    expected = {
        "sql_grpo",
        "sql_grpo.data",
        "sql_grpo.data.fixtures",
        "sql_grpo.env",
        "sql_grpo.evaluation",
        "sql_grpo.rewards",
        "sql_grpo.safety",
        "sql_grpo.serving",
        "sql_grpo.training",
    }
    assert expected <= discovered

    if (repo_root / ".git").exists() and shutil.which("git"):
        py_files = sorted(
            p.relative_to(repo_root).as_posix()
            for p in (repo_root / "src" / "sql_grpo").rglob("*.py")
            if "__pycache__" not in p.parts
        )
        ignore_check = subprocess.run(
            ["git", "check-ignore", "--stdin"],
            cwd=repo_root,
            input="\n".join(py_files) + "\n",
            capture_output=True,
            text=True,
            check=False,
        )
        assert ignore_check.returncode == 1 and ignore_check.stdout == "", (
            f"Source files ignored by .gitignore: {ignore_check.stdout}"
        )

    pkg_copy = tmp_path / "pkg"
    pkg_copy.mkdir()
    shutil.copy2(repo_root / "pyproject.toml", pkg_copy / "pyproject.toml")
    shutil.copy2(repo_root / "README.md", pkg_copy / "README.md")
    shutil.copytree(
        repo_root / "src",
        pkg_copy / "src",
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.egg-info"),
    )

    dist_dir = tmp_path / "dist"
    dist_dir.mkdir()
    build_env = os.environ.copy()
    build_res = subprocess.run(
        [
            sys.executable,
            "-c",
            "import sys; from setuptools.build_meta import build_wheel; print(build_wheel(sys.argv[1]))",
            str(dist_dir),
        ],
        cwd=pkg_copy,
        env=build_env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert build_res.returncode == 0, f"stderr: {build_res.stderr}\nstdout: {build_res.stdout}"

    wheels = list(dist_dir.glob("*.whl"))
    assert len(wheels) == 1
    with zipfile.ZipFile(wheels[0]) as zf:
        members = set(zf.namelist())
        for required_member in (
            "sql_grpo/env/__init__.py",
            "sql_grpo/env/db_registry.py",
            "sql_grpo/env/sqlite_sandbox.py",
            "sql_grpo/safety/__init__.py",
            "sql_grpo/safety/sql_parser.py",
            "sql_grpo/serving/__init__.py",
            "sql_grpo/serving/api.py",
            "sql_grpo/serving/bootstrap.py",
            "sql_grpo/data/fixtures/__init__.py",
        ):
            assert required_member in members

        site_dir = tmp_path / "site"
        zf.extractall(site_dir)

    runtime_dir = tmp_path / "runtime"
    runtime_dir.mkdir()
    excluded_paths = {str(repo_root.resolve()), str((repo_root / "src").resolve())}
    dep_paths = [p for p in sys.path if p and str(Path(p).resolve()) not in excluded_paths]
    runtime_env = os.environ.copy()
    runtime_env["PYTHONPATH"] = os.pathsep.join([str(site_dir), *dep_paths])
    import_res = subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "import sys; from pathlib import Path; "
                "import sql_grpo, sql_grpo.serving.bootstrap, sql_grpo.serving.api, "
                "sql_grpo.env.db_registry, sql_grpo.safety.sql_parser; "
                "assert Path(sql_grpo.__file__).resolve().is_relative_to(Path(sys.argv[1]).resolve())"
            ),
            str(site_dir),
        ],
        cwd=runtime_dir,
        env=runtime_env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert import_res.returncode == 0, f"stderr: {import_res.stderr}"


def test_local_env_loader_and_cached_snapshot_validation(tmp_path, monkeypatch):
    """Verify .env loader respects existing env vars and offline snapshot requires weights."""
    from sql_grpo.serving import inference as inf

    env_file = tmp_path / ".env"
    env_file.write_text("SERVING_CPU_DTYPE=float32\nTORCH_NUM_THREADS=6\n", encoding="utf-8")
    monkeypatch.delenv("SERVING_CPU_DTYPE", raising=False)
    monkeypatch.setenv("TORCH_NUM_THREADS", "2")
    try:
        inf.load_local_env(env_file)
        assert os.getenv("SERVING_CPU_DTYPE") == "float32"
        assert os.getenv("TORCH_NUM_THREADS") == "2"
    finally:
        monkeypatch.delenv("SERVING_CPU_DTYPE", raising=False)

    incomplete_snap = tmp_path / "snap_incomplete"
    incomplete_snap.mkdir()
    (incomplete_snap / "config.json").write_text("{}", encoding="utf-8")

    with patch("huggingface_hub.snapshot_download", return_value=str(incomplete_snap)):
        assert inf._resolve_cached_hf_snapshot("Qwen/Qwen2.5-Coder-1.5B-Instruct") is None

    (incomplete_snap / "model.safetensors").write_bytes(b"weights")
    with patch("huggingface_hub.snapshot_download", return_value=str(incomplete_snap)):
        resolved = inf._resolve_cached_hf_snapshot("Qwen/Qwen2.5-Coder-1.5B-Instruct")
        assert resolved == incomplete_snap.resolve()
