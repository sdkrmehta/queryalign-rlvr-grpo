@echo off
setlocal
set "REPO_ROOT=%~dp0"
if "%REPO_ROOT:~-1%"=="\" set "REPO_ROOT=%REPO_ROOT:~0,-1%"
set "PYTHONPATH=%REPO_ROOT%\src;%REPO_ROOT%;%REPO_ROOT%\.venv\Lib\site-packages"

set "PY_EXE="
call :try_py "%REPO_ROOT%\.venv\Scripts\python.exe"
if not defined PY_EXE call :try_py "%APPDATA%\uv\python\cpython-3.11-windows-x86_64-none\python.exe"
if not defined PY_EXE (
    for /f "delims=" %%D in ('dir /b /ad "%APPDATA%\uv\python\cpython-3.11*" 2^>nul') do (
        if not defined PY_EXE call :try_py "%APPDATA%\uv\python\%%D\python.exe"
    )
)
if not defined PY_EXE (
    for /f "delims=" %%I in ('where python 2^>nul') do (
        echo %%I | findstr /I /C:"\WindowsApps\" >nul || if not defined PY_EXE call :try_py "%%I"
    )
)

if not defined PY_EXE (
    echo Error: No runnable Python 3.11+ interpreter found.
    exit /b 1
)

"%PY_EXE%" %*
exit /b %ERRORLEVEL%

:try_py
if "%~1"=="" goto :eof
if not exist "%~1" goto :eof
"%~1" -c "import sys" >nul 2>nul
if %ERRORLEVEL% EQU 0 set "PY_EXE=%~1"
goto :eof
