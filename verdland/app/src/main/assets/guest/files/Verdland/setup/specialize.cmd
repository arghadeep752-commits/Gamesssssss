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

echo No OneDrive setup for new users
reg load HKU\VerdlandDefault C:\Users\Default\NTUSER.DAT
reg delete "HKU\VerdlandDefault\Software\Microsoft\Windows\CurrentVersion\Run" /v OneDriveSetup /f
reg unload HKU\VerdlandDefault
goto :eof
