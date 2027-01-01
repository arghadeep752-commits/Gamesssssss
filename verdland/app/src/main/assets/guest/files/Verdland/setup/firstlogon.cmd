@echo off
rem Runs once at the first sign-in, then tells the app that the PC is ready.
call :main > C:\Verdland\setup\firstlogon.log 2>&1
exit /b 0

:main
rem The answer file holds the chosen password, so it must not stay on the disk.
del /f /q C:\Windows\Panther\unattend.xml C:\Windows\System32\Sysprep\unattend.xml
if exist C:\Verdland\setup\autologon.reg (
  reg import C:\Verdland\setup\autologon.reg
  del /f /q C:\Verdland\setup\autologon.reg
)
sc config edgeupdate start= delayed-auto
sc config edgeupdatem start= demand
schtasks /create /f /tn Verdland\Clock /xml C:\Verdland\setup\clock.xml
call :ready
rem registry.txt has already connected the phone's files as P:. This never asks anything.
if not exist P:\ net use P: http://10.0.2.100/phone /persistent:yes /y < nul

rem All apps are set up: see "wevtutil" in registry.txt.
reg delete "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\wevtutil.exe" /f
set DLL=WindowsAppSdk.AppxDeploymentExtensions.Desktop-EventLog-Instrumentation.dll
set APP=
for /d %%d in ("C:\Program Files\WindowsApps\Microsoft.WindowsAppRuntime.*_arm64__8wekyb3d8bbwe") do if exist "%%d\EventLog-Instrumentation.man" set APP=%%d
if defined APP wevtutil im "%APP%\EventLog-Instrumentation.man" "/rf:%APP%\%DLL%" "/mf:%APP%\%DLL%"
goto :eof

:ready
rem 10.0.2.100 is a private line to the Verdland app. It is not on any network.
for /l %%i in (1,1,30) do (
  curl.exe -s -m 10 http://10.0.2.100/ready && goto :eof
  timeout /t 5 /nobreak > nul
)
goto :eof
