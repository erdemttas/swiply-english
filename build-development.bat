@echo off
setlocal

set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=C:\Users\ERDEM\AppData\Local\Android\Sdk"
set "ANDROID_SDK_ROOT=%ANDROID_HOME%"
set "NODE_ENV=development"
set "BUILD_DIR=C:\s\android"

if not exist "%BUILD_DIR%\gradlew.bat" (
  echo HATA: C:\s\android bulunamadi. Once build klasorunu guncelleyin.
  pause
  exit /b 1
)

pushd "%BUILD_DIR%"
call gradlew.bat :app:assembleDebug -PreactNativeArchitectures=arm64-v8a --init-script ..\scripts\windows-native-build.gradle --max-workers=2 --no-daemon --console=plain
set "BUILD_EXIT=%ERRORLEVEL%"
popd

if "%BUILD_EXIT%"=="0" (
  echo.
  echo BUILD BASARILI.
  echo APK: C:\s\android\app\build\outputs\apk\debug\app-debug.apk
) else (
  echo.
  echo BUILD HATALI. Cikis kodu: %BUILD_EXIT%
)

pause
exit /b %BUILD_EXIT%
