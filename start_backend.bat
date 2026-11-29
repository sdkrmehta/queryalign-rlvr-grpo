@echo off
setlocal
set PYTHONPATH=src;.;%~dp0.venv\Lib\site-packages
if exist "%~dp0.venv\Scripts\python.exe" (
    "%~dp0.venv\Scripts\python.exe" -m uvicorn sql_grpo.serving.api:app --host 0.0.0.0 --port 8000
) else (
    python -m uvicorn sql_grpo.serving.api:app --host 0.0.0.0 --port 8000
)
