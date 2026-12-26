@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "YJ_JAVA=java"
if exist "runtime\bin\java.exe" set "YJ_JAVA=%CD%\runtime\bin\java.exe"
if not exist "target\yijing.jar" (
    call mvn -B -ntp package
    if errorlevel 1 goto failed
)
set "YJ_MODE=%~1"
if /i "%YJ_MODE%"=="lan" goto launch
if /i "%YJ_MODE%"=="internet" goto launch
if /i "%YJ_MODE%"=="pinggy" goto launch
goto failed
:launch
echo Yijing - Keep this window open while sharing. Ctrl+C stops this invitation.
"%YJ_JAVA%" --enable-native-access=ALL-UNNAMED -Dfile.encoding=UTF-8 -Xmx192m -jar "target\yijing.jar" invite "%YJ_MODE%" "%~2"
if "%errorlevel%"=="10" goto game
if errorlevel 1 goto failed
goto done
:game
if /i "%~2"=="--no-browser" goto failed
start "Yijing" ".\start.cmd"
"%YJ_JAVA%" --enable-native-access=ALL-UNNAMED -Dfile.encoding=UTF-8 -Xmx192m -jar "target\yijing.jar" invite "%YJ_MODE%" --wait
if errorlevel 1 goto failed
:done
popd
exit /b 0
:failed
echo Sharing could not start. Your local game is unaffected. See README.md for help.
if /i not "%~2"=="--no-browser" pause
popd
exit /b 1
