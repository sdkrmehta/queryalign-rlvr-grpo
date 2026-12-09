@echo off
setlocal
set "REPO_ROOT=%~dp0"
if "%REPO_ROOT:~-1%"=="\" set "REPO_ROOT=%REPO_ROOT:~0,-1%"

if not exist "%REPO_ROOT%\data\fixtures\test_company.sqlite" (
    call "%REPO_ROOT%\run_python.bat" "%REPO_ROOT%\data\fixtures\create_fixtures.py"
    if errorlevel 1 exit /b %errorlevel%
)

if not defined CORS_ORIGINS (
    if exist "%REPO_ROOT%\.env" (
        findstr /R /C:"^ *CORS_ORIGINS=" "%REPO_ROOT%\.env" >nul 2>nul
        if errorlevel 1 set "CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173"
    ) else (
        set "CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173"
    )
)
if not defined HOST set "HOST=127.0.0.1"
if not defined PORT set "PORT=8000"

call "%REPO_ROOT%\run_python.bat" -m uvicorn sql_grpo.serving.api:app --host %HOST% --port %PORT%
