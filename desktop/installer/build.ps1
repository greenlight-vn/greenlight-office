# Tạo bộ cài GreenLight-Office-Setup.exe bằng IExpress (có sẵn trong Windows)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$app = Join-Path (Split-Path $root) 'app'
# 1) Dựng giao diện web (cài sẵn trong app để chạy không cần mạng)
Push-Location $app
npm run build | Out-Null
if ($LASTEXITCODE) { throw 'npm run build failed' }
Pop-Location
$stage = Join-Path $PSScriptRoot 'stage'
$outExe = Join-Path $root 'GreenLight-Office-Setup.exe'
Push-Location $root
dotnet build -c Release -o out | Out-Null
Pop-Location
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $stage | Out-Null
$o = Join-Path $root 'out'
Copy-Item "$o\GreenLightOffice.exe", "$o\GreenLightOffice.exe.config" $stage
Get-ChildItem "$o\*.dll" | Where-Object { $_.Name -ne 'Microsoft.Web.WebView2.Wpf.dll' } | Copy-Item -Destination $stage
Copy-Item "$o\runtimes\win-x64\native\WebView2Loader.dll" "$stage\WebView2Loader-x64.dll"
Copy-Item "$o\runtimes\win-x86\native\WebView2Loader.dll" "$stage\WebView2Loader-x86.dll"
Copy-Item "$PSScriptRoot\uninstall.cmd", "$PSScriptRoot\server.txt", "$PSScriptRoot\prereq.ps1" $stage
# In nét (PdfiumPrint.cs): thư viện PDFium Windows x64 (không V8, không XFA) của pdfium-binaries, đúng bản và mã SHA-256 ghi trong
# pdfium.json; tải một lần rồi giữ trong pdfium-cache. Cài cạnh app thành GLPdfium.dll, kèm giấy phép PDFium và các thư viện bên trong nó.
$pdfium = Get-Content (Join-Path $PSScriptRoot 'pdfium.json') -Raw | ConvertFrom-Json
$pcache = Join-Path $PSScriptRoot 'pdfium-cache'
New-Item -ItemType Directory $pcache -Force | Out-Null
$ptgz = Join-Path $pcache ("pdfium-win-x64-" + ($pdfium.release -replace '[^0-9A-Za-z.]', '-') + ".tgz")
if (!(Test-Path $ptgz) -or (Get-FileHash $ptgz -Algorithm SHA256).Hash -ne $pdfium.sha256) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest $pdfium.url -OutFile "$ptgz.part" -UseBasicParsing
  Move-Item "$ptgz.part" $ptgz -Force
}
if ((Get-FileHash $ptgz -Algorithm SHA256).Hash -ne $pdfium.sha256) { throw "PDFium package does not match the SHA-256 in pdfium.json" }
$px = Join-Path $pcache 'x'
Remove-Item $px -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $px | Out-Null
& "$env:SystemRoot\System32\tar.exe" -x -f $ptgz -C $px
if ($LASTEXITCODE -or !(Test-Path "$px\bin\pdfium.dll")) { throw 'Unpacking PDFium failed' }
Copy-Item "$px\bin\pdfium.dll" "$stage\GLPdfium.dll"
$plic = @("PDFium $($pdfium.version) ($($pdfium.release)) - used by GreenLight Office for sharp printing (GLPdfium.dll, Windows x64).",
  'Source: https://pdfium.googlesource.com/pdfium  Build: https://github.com/bblanchon/pdfium-binaries',
  'PDFium and the libraries built into it are used under the licenses below.', '', ('=' * 78), 'pdfium-binaries', '', (Get-Content "$px\LICENSE" -Raw -Encoding UTF8))
foreach ($f in Get-ChildItem "$px\licenses" -File | Sort-Object Name) { $plic += @('', ('=' * 78), $f.Name, '', (Get-Content $f.FullName -Raw -Encoding UTF8)) }
Set-Content "$stage\PDFIUM-LICENSES.txt" ($plic -join "`r`n") -Encoding UTF8
Remove-Item $px -Recurse -Force
# Giấy phép GNU AGPL v3 của GreenLight Office và giấy phép thư viện bên thứ ba (npm run build vừa tạo trong app\public)
Copy-Item (Join-Path $app 'public\LICENSE.txt'), (Join-Path $app 'public\THIRD-PARTY-NOTICES.txt') $stage
# Biểu tượng loại tệp (W / E / P / PDF)
Copy-Item (Join-Path $root "icons\*.ico") $stage
# Giao diện: nén thư mục dist (bỏ trang quản trị và chính bộ cài)
$web = Join-Path $PSScriptRoot 'webstage'
Remove-Item $web -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item (Join-Path $app 'dist') $web -Recurse
Remove-Item "$web\GreenLight-Office-Setup.exe", "$web\admin.html" -Force -ErrorAction SilentlyContinue
Get-ChildItem "$web\assets" -Filter 'admin-*' | Remove-Item -Force
Compress-Archive -Path "$web\*" -DestinationPath "$stage\web.zip" -CompressionLevel Optimal
Remove-Item $web -Recurse -Force
# Lõi ONLYOFFICE (trình soạn Word mới): có onlyoffice\dist\win (dựng bằng "node onlyoffice/fetch.mjs --platform win") thì đóng kèm
$ooDist = Join-Path (Split-Path $root) 'onlyoffice\dist\win'
if (Test-Path (Join-Path $ooDist 'version.json')) {
  # x2t.exe cần thư viện Visual C++ (không phải máy nào cũng có): đặt cạnh x2t.exe, lấy từ Visual Studio hoặc System32 của máy dựng
  $redist = Get-ChildItem "${env:ProgramFiles}\Microsoft Visual Studio\2022\*\VC\Redist\MSVC\*\x64\Microsoft.VC143.CRT" -Directory -ErrorAction SilentlyContinue | Sort-Object FullName | Select-Object -Last 1
  $crtInfo = @()
  foreach ($d in 'msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll') {
    $src = if ($redist -and (Test-Path (Join-Path $redist.FullName $d))) { Join-Path $redist.FullName $d } else { Join-Path "$env:SystemRoot\System32" $d }
    if (!(Test-Path $src)) { throw "Missing Visual C++ runtime file $d (needed by x2t.exe)" }
    Copy-Item $src (Join-Path $ooDist 'converter') -Force
    $crtInfo += "$d=$((Get-Item $src).VersionInfo.FileVersion)"
  }
  # tar của Windows nén vài nghìn tệp nhanh hơn Compress-Archive nhiều lần
  & "$env:SystemRoot\System32\tar.exe" -a -c -f "$stage\onlyoffice.zip" -C $ooDist .
  if ($LASTEXITCODE -or !(Test-Path "$stage\onlyoffice.zip")) { throw 'Packing ONLYOFFICE failed' }
  # Dấu phiên bản: bộ cài chỉ giải nén lại lõi khi dấu này khác bản đang cài
  $oo = Get-Content (Join-Path $ooDist 'version.json') -Raw | ConvertFrom-Json
  Set-Content "$stage\onlyoffice.ver" "$($oo.version).$($oo.build) $($oo.content) $($crtInfo -join ' ')" -Encoding ASCII
}
# Ghi số phiên bản (từ .csproj) vào bộ cài để hiện trong Settings > Apps
$version = ([xml](Get-Content (Join-Path $root 'GreenLightOffice.csproj'))).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
(Get-Content "$PSScriptRoot\install.cmd" -Raw).Replace('__VERSION__', $version) | Set-Content "$stage\install.cmd" -Encoding ASCII -NoNewline
$files = Get-ChildItem $stage -File | ForEach-Object Name
$sed = @"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=1
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$outExe
FriendlyName=GreenLight Office Setup
AppLaunched=cmd /c .\install.cmd
PostInstallCmd=<None>
AdminQuietInstCmd=cmd /c .\install.cmd
UserQuietInstCmd=cmd /c .\install.cmd
SourceFiles=SourceFiles
[Strings]
$(($files | ForEach-Object -Begin {$i=0} { "FILE$i=`"$_`""; $i++ }) -join "`r`n")
[SourceFiles]
SourceFiles0=$stage\
[SourceFiles0]
$(($files | ForEach-Object -Begin {$i=0} { "%FILE$i%="; $i++ }) -join "`r`n")
"@
$sedPath = Join-Path $PSScriptRoot 'setup.sed'
Set-Content $sedPath $sed -Encoding ASCII
& "$env:SystemRoot\System32\iexpress.exe" /N /Q $sedPath | Out-Null
while (Get-Process iexpress -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 300 }
Remove-Item $stage -Recurse -Force
"{0}  v{1}  {2:N0} KB" -f $outExe, $version, ((Get-Item $outExe).Length / 1KB)
