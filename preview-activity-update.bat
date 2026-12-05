@echo off
cd /d "%~dp0"
start "" /min cmd /c "python -m http.server 8000 --bind 127.0.0.1"
timeout /t 1 /nobreak >nul
start "" "http://localhost:8000/activity-update/index.html"
