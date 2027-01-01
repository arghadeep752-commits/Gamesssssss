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
if not exist P:\ net use P: http://10.0.2.100/phone /persistent:yes
rem 10.0.2.100 is a private line to the Verdland app. It is not on any network.
for /l %%i in (1,1,30) do (
  curl.exe -s -m 10 http://10.0.2.100/ready && goto :eof
  timeout /t 5 /nobreak > nul
)
goto :eof
