' Starts the Cloud PC agent without a console window.
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File ""C:\CloudPC\agent.ps1""", 0, False
