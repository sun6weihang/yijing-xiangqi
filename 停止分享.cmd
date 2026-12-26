@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "YJ_DATA=%CD%\data"
if defined YIJING_DATA set "YJ_DATA=%YIJING_DATA%"
for %%G in (lan) do (
  if exist "%YJ_DATA%\share\%%G.html.pid" type nul > "%YJ_DATA%\share\%%G.html.stop"
  if exist "%YJ_DATA%\share\%%G.html.pending" type nul > "%YJ_DATA%\share\%%G.html.stop"
)
echo Stopping Wi-Fi sharing. Your local game will stay open.
popd
exit /b 0
