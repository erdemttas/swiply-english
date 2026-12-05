@echo off
setlocal

cd /d "%~dp0"
set "NODE_ENV=development"

echo Swiply development client baslatiliyor...
call npx expo start --dev-client

pause
