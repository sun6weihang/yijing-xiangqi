@echo off
setlocal
set "YJ_CASES="
if /i "%~1"=="selftest" if not "%~2"=="" set "YJ_CASES=%~f2"
pushd "%~dp0" || exit /b 1
set "YJ_JAVA=java"
if exist "runtime\bin\java.exe" set "YJ_JAVA=%CD%\runtime\bin\java.exe"
if exist "target\yijing.jar" goto launch
echo Building Yijing from source with JDK 17+ and Maven...
call mvn -B -ntp package
if errorlevel 1 goto failed
:launch
set "YJ_OPEN=--open-browser"
if /i "%~1"=="--no-browser" set "YJ_OPEN=--desktop"
if /i "%~1"=="selftest" set "YJ_OPEN=selftest"
echo Yijing - Keep this window open while playing. Press Ctrl+C to stop.
if defined YJ_CASES (
    "%YJ_JAVA%" --enable-native-access=ALL-UNNAMED -Dfile.encoding=UTF-8 -jar "target\yijing.jar" selftest "%YJ_CASES%"
) else (
    "%YJ_JAVA%" --enable-native-access=ALL-UNNAMED -Dfile.encoding=UTF-8 -jar "target\yijing.jar" %YJ_OPEN%
)
if errorlevel 1 goto failed
popd
exit /b 0
:failed
if /i "%~1"=="selftest" (
    echo Self-test failed. Check the input path, FEN and expected moves above.
    popd
    exit /b 1
)
echo Could not start. Check Java 17+, the database folder and the configured port.
popd
if "%~1"=="" pause
exit /b 1
