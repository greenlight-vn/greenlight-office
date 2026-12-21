@echo off
rem Go cai dat GreenLight Office (giu lai cai dat may chu neu cai lai)
taskkill /im GreenLightOffice.exe /f >nul 2>&1
"%LOCALAPPDATA%\Programs\GreenLightOffice\GreenLightOffice.exe" --unregister
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\GreenLight Office.lnk" >nul 2>&1
powershell -NoProfile -Command "Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'GreenLight Office.lnk') -ErrorAction SilentlyContinue"
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenLightOffice" /f >nul 2>&1
rmdir /s /q "%LOCALAPPDATA%\GreenLightOffice" >nul 2>&1
cd /d "%TEMP%"
start "" /b cmd /c "timeout /t 2 >nul & rmdir /s /q ""%LOCALAPPDATA%\Programs\GreenLightOffice"""
