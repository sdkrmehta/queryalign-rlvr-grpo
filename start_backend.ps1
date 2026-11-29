$env:PYTHONPATH = "src;.;$PSScriptRoot\.venv\Lib\site-packages"
$venvPython = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (Test-Path $venvPython) {
    & $venvPython -m uvicorn sql_grpo.serving.api:app --host 0.0.0.0 --port 8000
} else {
    python -m uvicorn sql_grpo.serving.api:app --host 0.0.0.0 --port 8000
}
