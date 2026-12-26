@echo off
call "%~dp0share.cmd" internet "%~1"
exit /b %errorlevel%
