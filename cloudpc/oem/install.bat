@echo off
rem Cloud PC first start. dockur copies this folder to C:\OEM and runs this
rem file once, right after Windows has installed and signed in for the first
rem time. It hands over to setup.ps1, which installs Unity and the apps.
title Cloud PC setup - please wait
mkdir C:\CloudPC 2>nul
copy /Y C:\OEM\*.ps1 C:\CloudPC\ >nul
copy /Y C:\OEM\*.vbs C:\CloudPC\ >nul
copy /Y C:\OEM\*.txt C:\CloudPC\ >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\CloudPC\setup.ps1
exit /b 0
