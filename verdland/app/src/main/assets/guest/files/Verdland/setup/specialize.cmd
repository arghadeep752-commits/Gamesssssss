@echo off
rem Runs once, as SYSTEM, while Windows prepares the PC for its first start.
rem Most settings are already in place: see registry.txt.
call :main > C:\Verdland\setup\specialize.log 2>&1
exit /b 0

:main
echo Network driver
pnputil /add-driver "C:\Verdland\drivers\*.inf" /subdirs /install

echo The screen stays on: the phone turns it off
for %%t in (monitor-timeout-ac standby-timeout-ac disk-timeout-ac) do powercfg /change %%t 0

echo The real event source instead of the stand-in from registry.txt
set KEY=HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\WINEVT\Publishers\{43833e12-078d-4d7d-8aaf-ae8c8520f18c}
set DLL=WindowsAppSdk.AppxDeploymentExtensions.Desktop-EventLog-Instrumentation.dll
set APP=
for /d %%d in ("C:\Program Files\WindowsApps\Microsoft.WindowsAppRuntime.*_arm64__8wekyb3d8bbwe") do if exist "%%d\EventLog-Instrumentation.man" set APP=%%d
reg delete "%KEY%" /f
if defined APP wevtutil im "%APP%\EventLog-Instrumentation.man" "/rf:%APP%\%DLL%" "/mf:%APP%\%DLL%"
rmdir /s /q C:\Verdland\Microsoft.WindowsAppRuntime.9_9.9.9.9_arm64__8wekyb3d8bbwe

echo No OneDrive setup for new users
reg load HKU\VerdlandDefault C:\Users\Default\NTUSER.DAT
reg delete "HKU\VerdlandDefault\Software\Microsoft\Windows\CurrentVersion\Run" /v OneDriveSetup /f
reg unload HKU\VerdlandDefault
goto :eof
