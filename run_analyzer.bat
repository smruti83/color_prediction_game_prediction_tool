@echo off
cd /d "%~dp0"
echo Starting local WinGo read-only analyzer...
py -m pip install -r requirements.txt
if errorlevel 1 (
  echo Dependency installation failed. Check Python and internet connection.
  pause
  exit /b 1
)
py analyzer.py
pause
