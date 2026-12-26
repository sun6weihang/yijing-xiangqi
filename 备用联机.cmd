@echo off
call "%~dp0share.cmd" pinggy "%~1"
exit /b %errorlevel%
