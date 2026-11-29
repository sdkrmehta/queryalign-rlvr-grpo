@echo off
setlocal
set "PYTHONPATH=%~dp0src;%~dp0;%~dp0.venv\Lib\site-packages"
where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    python %*
) else if exist "%USERPROFILE%\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\python.exe" (
    "%USERPROFILE%\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\python.exe" %*
) else (
    uv run python %*
)
