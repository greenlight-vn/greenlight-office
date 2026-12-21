@echo off
rem GreenLight Office - cai dat cho nguoi dung hien tai (khong can quyen Administrator)
rem Phan mem mien phi, ma nguon mo theo giay phep GNU AGPL v3: xem LICENSE.txt trong thu muc cai
setlocal
set "DEST=%LOCALAPPDATA%\Programs\GreenLightOffice"
rem Kiem tra thu vien nen tang (.NET Framework 4.8 & WebView2 Runtime)
if exist "%~dp0prereq.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0prereq.ps1"
  if errorlevel 2 (
    echo Da huy cai dat / Installation cancelled.
    exit /b 2
  )
)
taskkill /im GreenLightOffice.exe /f >nul 2>&1
rem Doi ban cu thoat han (toi da ~20 giay): chep de khi file con bi giu thi that bai -> mo lai ban cu, phai cap nhat lai
set /a WAITN=0
:waitexit
tasklist /fi "imagename eq GreenLightOffice.exe" 2>nul | find /i "GreenLightOffice.exe" >nul
if errorlevel 1 goto exited
set /a WAITN+=1
if %WAITN% geq 20 goto exited
taskkill /im GreenLightOffice.exe /f >nul 2>&1
ping -n 2 127.0.0.1 >nul
goto waitexit
:exited
mkdir "%DEST%\runtimes\win-x64\native" >nul 2>&1
mkdir "%DEST%\runtimes\win-x86\native" >nul 2>&1
rem Chep file chuong trinh, thu lai neu file van dang bi khoa
set /a COPYN=0
:copyexe
copy /y GreenLightOffice.exe "%DEST%\" >nul 2>&1
if not errorlevel 1 goto copied
set /a COPYN+=1
if %COPYN% geq 15 goto copied
ping -n 2 127.0.0.1 >nul
goto copyexe
:copied
copy /y GreenLightOffice.exe.config "%DEST%\" >nul
for %%F in (*.dll) do (
  if /i not "%%F"=="WebView2Loader-x64.dll" if /i not "%%F"=="WebView2Loader-x86.dll" copy /y "%%F" "%DEST%\" >nul
)
copy /y WebView2Loader-x64.dll "%DEST%\runtimes\win-x64\native\WebView2Loader.dll" >nul
copy /y WebView2Loader-x86.dll "%DEST%\runtimes\win-x86\native\WebView2Loader.dll" >nul
copy /y uninstall.cmd "%DEST%\" >nul
rem Giay phep ma nguon mo (GNU AGPL v3) va giay phep cac thu vien ben thu ba
if exist LICENSE.txt copy /y LICENSE.txt "%DEST%\" >nul
if exist THIRD-PARTY-NOTICES.txt copy /y THIRD-PARTY-NOTICES.txt "%DEST%\" >nul
if exist PDFIUM-LICENSES.txt copy /y PDFIUM-LICENSES.txt "%DEST%\" >nul
rem Bieu tuong loai tep (W / E / P / PDF)
mkdir "%DEST%\icons" >nul 2>&1
copy /y word.ico "%DEST%\icons\" >nul
copy /y excel.ico "%DEST%\icons\" >nul
copy /y powerpoint.ico "%DEST%\icons\" >nul
copy /y pdf.ico "%DEST%\icons\" >nul
rem Giao dien cai san (chay khi khong co mang)
if exist "%DEST%\web" rmdir /s /q "%DEST%\web"
mkdir "%DEST%\web" >nul 2>&1
tar -xf web.zip -C "%DEST%\web" >nul 2>&1 || powershell -NoProfile -Command "if (Get-Command Expand-Archive -ErrorAction SilentlyContinue) { Expand-Archive -Force -Path 'web.zip' -DestinationPath '%DEST%\web' } else { Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('web.zip', '%DEST%\web') }"
rem Loi ONLYOFFICE (trinh soan Word moi, neu bo cai co kem): chi giai nen lai khi khac ban dang cai
if not exist onlyoffice.zip goto oodone
fc /b onlyoffice.ver "%DEST%\onlyoffice\onlyoffice.ver" >nul 2>&1
if not errorlevel 1 goto oodone
if exist "%DEST%\onlyoffice" rmdir /s /q "%DEST%\onlyoffice"
mkdir "%DEST%\onlyoffice" >nul 2>&1
tar -xf onlyoffice.zip -C "%DEST%\onlyoffice" >nul 2>&1 || powershell -NoProfile -Command "Remove-Item -Recurse -Force '%DEST%\onlyoffice' -ErrorAction SilentlyContinue; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('onlyoffice.zip', '%DEST%\onlyoffice')"
if exist "%DEST%\onlyoffice\converter\x2t.exe" copy /y onlyoffice.ver "%DEST%\onlyoffice\" >nul
:oodone
if not exist "%DEST%\server.txt" copy /y server.txt "%DEST%\" >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
 "$w=New-Object -ComObject WScript.Shell; foreach($d in @([Environment]::GetFolderPath('Programs'),[Environment]::GetFolderPath('Desktop'))){ $s=$w.CreateShortcut((Join-Path $d 'GreenLight Office.lnk')); $s.TargetPath='%DEST%\GreenLightOffice.exe'; $s.WorkingDirectory='%DEST%'; $s.Description='GreenLight Office'; $s.Save() }"
set "KEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenLightOffice"
reg add "%KEY%" /v DisplayName /d "GreenLight Office" /f >nul
reg add "%KEY%" /v DisplayVersion /d "__VERSION__" /f >nul
reg add "%KEY%" /v Publisher /d "GREENLIGHT SUSTAINABLE., JSC" /f >nul
reg add "%KEY%" /v Comments /d "Free and open-source software (GNU AGPL v3)" /f >nul
reg add "%KEY%" /v URLInfoAbout /d "https://github.com/greenlight-vn/greenlight-office" /f >nul
reg add "%KEY%" /v Readme /d "%DEST%\LICENSE.txt" /f >nul
reg add "%KEY%" /v DisplayIcon /d "%DEST%\GreenLightOffice.exe" /f >nul
reg add "%KEY%" /v InstallLocation /d "%DEST%" /f >nul
reg add "%KEY%" /v UninstallString /d "\"%DEST%\uninstall.cmd\"" /f >nul
reg add "%KEY%" /v EstimatedSize /t REG_DWORD /d 20000 /f >nul
reg add "%KEY%" /v NoModify /t REG_DWORD /d 1 /f >nul
reg add "%KEY%" /v NoRepair /t REG_DWORD /d 1 /f >nul
rem Dang ky loai tep: bieu tuong, "Open with" va "Default apps"
"%DEST%\GreenLightOffice.exe" --register
start "" "%DEST%\GreenLightOffice.exe"
endlocal
