@echo off
setlocal

cd /d "%~dp0"
set "NODE_ENV=development"

echo Swiply development client baslatiliyor...
echo Telefon USB ile bagli olmali ve development APK kurulu olmali.
call npx expo start --dev-client --android

pause
