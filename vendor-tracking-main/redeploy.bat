@echo off
cd /d "%~dp0"
if not exist docker-compose.yml (echo Put this file next to docker-compose.yml & goto end)

echo Building new version...
docker compose build
if errorlevel 1 (echo BUILD FAILED. Is Docker Desktop open? Your old app was not changed. & goto end)

echo Backing up data...
docker compose stop pocketbase
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set STAMP=%%i
if exist pocketbase\pb_data (
  xcopy pocketbase\pb_data backups\%STAMP% /E /I /Q /Y
  if errorlevel 1 (echo BACKUP FAILED. Restarting old app. & docker compose start pocketbase & goto end)
)

echo Starting new version...
docker compose up -d
if errorlevel 1 (echo START FAILED. Read the error above. & goto end)
docker compose ps
echo Done.

:end
pause
