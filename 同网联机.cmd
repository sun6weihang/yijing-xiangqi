@echo off
call "%~dp0share.cmd" lan "%~1"
exit /b %errorlevel%
