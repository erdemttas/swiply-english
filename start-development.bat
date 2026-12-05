@echo off
setlocal

cd /d "%~dp0"
set "NODE_ENV=development"

echo Swiply development client baslatiliyor...
echo Telefon ve bilgisayar ayni Wi-Fi aginda olmali; development APK kurulu olmali.
call npx expo start --dev-client --lan

pause
