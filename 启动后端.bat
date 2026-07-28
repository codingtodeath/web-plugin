@echo off
setlocal

title SuperWeb Backend
set "PROJECT_ROOT=%~dp0"
set "BACKEND_DIR=%PROJECT_ROOT%backend"
if not defined SUPERWEB_PORT set "SUPERWEB_PORT=17861"

if not exist "%BACKEND_DIR%\app\main.py" (
  echo [ERROR] Backend entry point not found:
  echo         %BACKEND_DIR%\app\main.py
  goto :failed
)

set "PYTHON_EXE="
set "PYTHON_ARGS="

if defined SUPERWEB_PYTHON (
  set "PYTHON_EXE=%SUPERWEB_PYTHON%"
  goto :python_selected
) else if exist "%PROJECT_ROOT%.venv\Scripts\python.exe" (
  set "PYTHON_EXE=%PROJECT_ROOT%.venv\Scripts\python.exe"
  goto :python_selected
) else (
  where python.exe >nul 2>&1
  if not errorlevel 1 (
    python.exe -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1
    if not errorlevel 1 (
      set "PYTHON_EXE=python.exe"
      goto :python_selected
    )
  )
  where py.exe >nul 2>&1
  if not errorlevel 1 (
    py.exe -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1
    if not errorlevel 1 (
      set "PYTHON_EXE=py.exe"
      set "PYTHON_ARGS=-3"
      goto :python_selected
    )
  )
)

if not defined PYTHON_EXE (
  echo [ERROR] Python 3.11 or newer was not found.
  echo Checked the active PATH environment first, then the Windows py launcher.
  echo Install Python 3.11 or newer, activate the intended environment,
  echo or set SUPERWEB_PYTHON to its python.exe path.
  goto :failed
)

:python_selected
"%PYTHON_EXE%" %PYTHON_ARGS% -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] SuperWeb requires Python 3.11 or newer.
  echo Selected command: "%PYTHON_EXE%" %PYTHON_ARGS%
  "%PYTHON_EXE%" %PYTHON_ARGS% -c "import sys; print('Detected version:', '.'.join(map(str, sys.version_info[:3]))); print('Resolved path:', sys.executable)" 2>nul
  goto :failed
)

echo Using Python:
"%PYTHON_EXE%" %PYTHON_ARGS% -c "import sys; print('  Version:', '.'.join(map(str, sys.version_info[:3]))); print('  Path:', sys.executable)"

"%PYTHON_EXE%" %PYTHON_ARGS% -c "import os; port=int(os.environ['SUPERWEB_PORT']); assert 1 <= port <= 65535" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] SUPERWEB_PORT must be an integer from 1 to 65535.
  echo Current value: %SUPERWEB_PORT%
  goto :failed
)

"%PYTHON_EXE%" %PYTHON_ARGS% -c "import fastapi, httpx, keyring, pydantic, uvicorn" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Backend dependencies are missing.
  echo Install them with:
  echo   "%PYTHON_EXE%" %PYTHON_ARGS% -m pip install -r "%BACKEND_DIR%\requirements.txt"
  goto :failed
)

"%PYTHON_EXE%" %PYTHON_ARGS% -c "import os, socket; port=int(os.environ['SUPERWEB_PORT']); sock=socket.socket(); sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1); sock.bind(('127.0.0.1', port)); sock.close()" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Port %SUPERWEB_PORT% is already in use.
  echo Choose another port before running this script, for example:
  echo   set SUPERWEB_PORT=17862
  echo   "%~f0"
  echo Then use the same port in the extension settings.
  goto :failed
)

cd /d "%BACKEND_DIR%"
echo.
echo SuperWeb backend: http://127.0.0.1:%SUPERWEB_PORT%
echo Health check:     http://127.0.0.1:%SUPERWEB_PORT%/health
echo Enter the one-time pairing code shown below in the extension settings.
echo Press Ctrl+C to stop the server.
echo.

"%PYTHON_EXE%" %PYTHON_ARGS% -m uvicorn app.main:app --host 127.0.0.1 --port %SUPERWEB_PORT%
set "SERVER_EXIT_CODE=%ERRORLEVEL%"

echo.
if not "%SERVER_EXIT_CODE%"=="0" (
  echo [ERROR] Backend exited with code %SERVER_EXIT_CODE%.
) else (
  echo Backend stopped.
)
pause
exit /b %SERVER_EXIT_CODE%

:failed
echo.
pause
exit /b 1
