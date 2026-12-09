@echo off
rem Tavern push proba: elinditja a teszt-push.ps1-et (az asztali parancsikon ezt hivja).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0teszt-push.ps1" %*
