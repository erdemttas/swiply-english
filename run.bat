@echo off
setlocal
cd /d "%~dp0"
title Swiply English
call npm start -- --clear
pause
