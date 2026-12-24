param(
  [switch]$CheckOnly,
  [switch]$SimulateMissing,
  [switch]$ForceUi
)

$ErrorActionPreference = 'Stop'

function Get-DotNet48Status {
  $rel = 0
  try {
    $v = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full' -ErrorAction SilentlyContinue).Release
    if ($v) { $rel = [int]$v }
  } catch { }
  $installed = $rel -ge 528040
  $ver = if ($rel -ge 533320) { "4.8.1 (Release $rel)" }
         elseif ($rel -ge 528040) { "4.8 (Release $rel)" }
         elseif ($rel -gt 0) { "Cu hon 4.8 / Older than 4.8 (Release $rel)" }
         else { "Chua cai dat / Not installed" }
  return [pscustomobject]@{
    Id          = 'dotnet48'
    NameVi      = 'Microsoft .NET Framework 4.8 trở lên'
    NameEn      = 'Microsoft .NET Framework 4.8+'
    Installed   = $installed
    Version     = $ver
    Release     = $rel
    DirectUrl   = 'https://go.microsoft.com/fwlink/?LinkId=2085155'
    ManualUrl   = 'https://dotnet.microsoft.com/download/dotnet-framework/net48'
    Installer   = 'ndp48-web.exe'
  }
}

function Get-WebView2Status {
  $paths = @(
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU:\Software\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
  )
  $pv = ''
  foreach ($p in $paths) {
    try {
      $val = (Get-ItemProperty $p -ErrorAction SilentlyContinue).pv
      if ($val -and $val -ne '0.0.0.0') { $pv = [string]$val; break }
    } catch { }
  }
  $installed = -not [string]::IsNullOrWhiteSpace($pv)
  return [pscustomobject]@{
    Id          = 'webview2'
    NameVi      = 'Microsoft Edge WebView2 Runtime'
    NameEn      = 'Microsoft Edge WebView2 Runtime'
    Installed   = $installed
    Version     = if ($installed) { "v$pv" } else { 'Chưa cài đặt / Not installed' }
    DirectUrl   = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703'
    ManualUrl   = 'https://developer.microsoft.com/microsoft-edge/webview2/'
    Installer   = 'MicrosoftEdgeWebview2Setup.exe'
  }
}

function Get-AllStatus {
  $dn = Get-DotNet48Status
  $wv = Get-WebView2Status
  if ($SimulateMissing) {
    $dn.Installed = $false
    $dn.Version = 'Chưa cài đặt / Not installed (Simulated)'
    $wv.Installed = $false
    $wv.Version = 'Chưa cài đặt / Not installed (Simulated)'
  }
  return @($dn, $wv)
}

$items = Get-AllStatus
$allOk = ($items | Where-Object { -not $_.Installed }).Count -eq 0

if ($CheckOnly) {
  $items | Select-Object Id, NameVi, NameEn, Installed, Version, DirectUrl, ManualUrl | ConvertTo-Json -Depth 3
  if ($allOk) { exit 0 } else { exit 1 }
}

if ($allOk -and -not $ForceUi) {
  exit 0
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$guideText = @"
=== HƯỚNG DẪN CÀI ĐẶT THƯ VIỆN NỀN (TIẾNG VIỆT) ===
GreenLight Office chỉ nặng khoảng 6 MB vì tận dụng sẵn hai thành phần hệ thống của Windows 10/11. Nếu máy dùng Windows cũ hơn (Windows 7/8/10 bản cũ) hoặc bản LTSC chưa có sẵn, bạn chỉ cần cài 1 lần theo thứ tự:
1. Microsoft .NET Framework 4.8 (nếu thiếu):
   - Tải trực tiếp: https://go.microsoft.com/fwlink/?LinkId=2085155
   - Trang tải Microsoft: https://dotnet.microsoft.com/download/dotnet-framework/net48
2. Microsoft Edge WebView2 Runtime (nếu thiếu):
   - Tải trực tiếp (Evergreen Bootstrapper): https://go.microsoft.com/fwlink/p/?LinkId=2124703
   - Trang tải Microsoft: https://developer.microsoft.com/microsoft-edge/webview2/
Lưu ý: Sau khi cài .NET Framework 4.8 trên Windows cũ, nên khởi động lại máy rồi mở lại bộ cài GreenLight Office.

=== PREREQUISITES INSTALLATION GUIDE (ENGLISH) ===
GreenLight Office is lightweight (~6 MB) because it uses built-in Windows 10/11 components. On older Windows editions or stripped LTSC builds, install these official Microsoft runtimes once:
1. Microsoft .NET Framework 4.8 (if missing):
   - Direct installer: https://go.microsoft.com/fwlink/?LinkId=2085155
   - Official page: https://dotnet.microsoft.com/download/dotnet-framework/net48
2. Microsoft Edge WebView2 Runtime (if missing):
   - Direct installer (Evergreen Bootstrapper): https://go.microsoft.com/fwlink/p/?LinkId=2124703
   - Official page: https://developer.microsoft.com/microsoft-edge/webview2/
Note: After installing .NET Framework 4.8 on older Windows, restart Windows if prompted, then re-run GreenLight Office Setup.
"@

$script:exitCode = 0
$form = New-Object System.Windows.Forms.Form
$form.Text = 'GreenLight Office — Kiểm tra thư viện / Prerequisites Check'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.StartPosition = 'CenterScreen'
$form.AutoScaleMode = 'Font'
$form.ClientSize = New-Object System.Drawing.Size(640, 490)
$form.Font = New-Object System.Drawing.Font('Segoe UI', 9)
$form.BackColor = [System.Drawing.Color]::White

$hdr = New-Object System.Windows.Forms.Label
$hdr.SetBounds(16, 12, 608, 42)
$hdr.Text = "Kiểm tra thành phần hệ thống trước khi cài đặt GreenLight Office.`r`nChecking required Microsoft runtimes before installing GreenLight Office:"
$hdr.ForeColor = [System.Drawing.Color]::FromArgb(24, 48, 74)
$form.Controls.Add($hdr)

$panel = New-Object System.Windows.Forms.Panel
$panel.SetBounds(16, 58, 608, 108)
$panel.BorderStyle = 'FixedSingle'
$panel.BackColor = [System.Drawing.Color]::FromArgb(247, 249, 252)
$form.Controls.Add($panel)

$rowCtrls = @()
for ($i = 0; $i -lt 2; $i++) {
  $y = 10 + $i * 48
  $lblIcon = New-Object System.Windows.Forms.Label
  $lblIcon.SetBounds(10, $y, 24, 22)
  $lblIcon.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)

  $lblName = New-Object System.Windows.Forms.Label
  $lblName.SetBounds(34, $y, 385, 18)
  $lblName.Font = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)

  $lblState = New-Object System.Windows.Forms.Label
  $lblState.SetBounds(34, ($y + 18), 385, 18)
  $lblState.ForeColor = [System.Drawing.Color]::FromArgb(75, 85, 99)

  $lnk = New-Object System.Windows.Forms.LinkLabel
  $lnk.SetBounds(424, ($y + 6), 174, 22)
  $lnk.TextAlign = 'MiddleRight'
  $lnk.Text = 'Tải thủ công / Manual'
  $idx = $i
  $lnk.Add_LinkClicked({
    param($s, $e)
    try { Start-Process $s.Tag } catch { }
  })

  $panel.Controls.AddRange(@($lblIcon, $lblName, $lblState, $lnk))
  $rowCtrls += [pscustomobject]@{ Icon = $lblIcon; Name = $lblName; State = $lblState; Link = $lnk }
}

$lblGuide = New-Object System.Windows.Forms.Label
$lblGuide.SetBounds(16, 174, 608, 18)
$lblGuide.Text = 'Hướng dẫn chi tiết (Tiếng Việt & English) kèm liên kết tải chính thức từ Microsoft:'
$lblGuide.Font = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
$form.Controls.Add($lblGuide)

$txtGuide = New-Object System.Windows.Forms.TextBox
$txtGuide.SetBounds(16, 195, 608, 186)
$txtGuide.Multiline = $true
$txtGuide.ReadOnly = $true
$txtGuide.ScrollBars = 'Vertical'
$txtGuide.BackColor = [System.Drawing.Color]::FromArgb(250, 251, 253)
$txtGuide.Font = New-Object System.Drawing.Font('Consolas', 8.5)
$txtGuide.Text = $guideText
$form.Controls.Add($txtGuide)

$lblProg = New-Object System.Windows.Forms.Label
$lblProg.SetBounds(16, 388, 608, 18)
$lblProg.AutoEllipsis = $true
$lblProg.Text = ''
$form.Controls.Add($lblProg)

$bar = New-Object System.Windows.Forms.ProgressBar
$bar.SetBounds(16, 410, 608, 16)
$bar.Minimum = 0
$bar.Maximum = 100
$bar.Visible = $false
$form.Controls.Add($bar)

$btnAuto = New-Object System.Windows.Forms.Button
$btnAuto.SetBounds(16, 440, 220, 34)
$btnAuto.BackColor = [System.Drawing.Color]::FromArgb(21, 128, 61)
$btnAuto.ForeColor = [System.Drawing.Color]::White
$btnAuto.FlatStyle = 'Flat'
$btnAuto.Font = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
$btnAuto.Text = 'Tự động tải & cài / Auto Install'

$btnCopy = New-Object System.Windows.Forms.Button
$btnCopy.SetBounds(244, 440, 152, 34)
$btnCopy.Text = 'Sao chép / Copy Links'

$btnContinue = New-Object System.Windows.Forms.Button
$btnContinue.SetBounds(404, 440, 134, 34)
$btnContinue.Text = 'Tiếp tục / Continue'

$btnCancel = New-Object System.Windows.Forms.Button
$btnCancel.SetBounds(546, 440, 78, 34)
$btnCancel.Text = 'Hủy / Cancel'

$form.Controls.AddRange(@($btnAuto, $btnCopy, $btnContinue, $btnCancel))
$form.CancelButton = $btnCancel

function Refresh-StatusUi {
  $script:curItems = Get-AllStatus
  $missingCount = 0
  for ($i = 0; $i -lt 2; $i++) {
    $it = $script:curItems[$i]
    $rc = $rowCtrls[$i]
    $rc.Name.Text = "$($it.NameVi) ($($it.NameEn))"
    $rc.Link.Tag = $it.ManualUrl
    if ($it.Installed) {
      $rc.Icon.Text = [char]0x2713
      $rc.Icon.ForeColor = [System.Drawing.Color]::FromArgb(21, 128, 61)
      $rc.State.Text = "Đã cài đặt / Installed: $($it.Version)"
    } else {
      $missingCount++
      $rc.Icon.Text = [char]0x2717
      $rc.Icon.ForeColor = [System.Drawing.Color]::FromArgb(185, 28, 28)
      $rc.State.Text = "Chưa có / Missing — $($it.Version)"
    }
  }
  $btnAuto.Enabled = $missingCount -gt 0
  if ($missingCount -eq 0) {
    $lblProg.ForeColor = [System.Drawing.Color]::FromArgb(21, 128, 61)
    $lblProg.Text = 'Tất cả thư viện cần thiết đã sẵn sàng / All required runtimes are installed.'
    $btnContinue.Text = 'Cài đặt ngay / Install'
  } else {
    $lblProg.ForeColor = [System.Drawing.Color]::FromArgb(180, 83, 9)
    $lblProg.Text = "Thiếu $missingCount thành phần. Bấm 'Tự động tải & cài' hoặc xem hướng dẫn bên trên."
  }
}

$btnCopy.Add_Click({
  try {
    [System.Windows.Forms.Clipboard]::SetText($guideText)
    $lblProg.ForeColor = [System.Drawing.Color]::FromArgb(21, 128, 61)
    $lblProg.Text = 'Đã sao chép hướng dẫn & link tải vào Clipboard / Guide & links copied.'
  } catch { }
})

$btnContinue.Add_Click({
  $script:exitCode = 0
  $form.Close()
})

$btnCancel.Add_Click({
  $script:exitCode = 2
  $form.Close()
})

$btnAuto.Add_Click({
  $missing = $script:curItems | Where-Object { -not $_.Installed }
  if (-not $missing) { Refresh-StatusUi; return }

  $btnAuto.Enabled = $false
  $btnContinue.Enabled = $false
  $btnCancel.Enabled = $false
  $bar.Visible = $true
  $bar.Value = 0

  $tmp = Join-Path $env:TEMP ('GreenLightPrereq-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory $tmp -Force | Out-Null
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 } catch { }

  $needReboot = $false
  $failed = $null
  foreach ($m in $missing) {
    $dest = Join-Path $tmp $m.Installer
    $lblProg.ForeColor = [System.Drawing.Color]::FromArgb(30, 64, 175)
    $lblProg.Text = "Đang tải / Downloading $($m.NameEn)..."
    $bar.Value = 5
    [System.Windows.Forms.Application]::DoEvents()

    $wc = New-Object System.Net.WebClient
    $sync = [hashtable]::Synchronized(@{ Done = $false; Error = $null; Pct = 5 })
    $ev1 = Register-ObjectEvent -InputObject $wc -EventName DownloadProgressChanged -MessageData $sync -Action {
      $Event.MessageData.Pct = [int]$EventArgs.ProgressPercentage
    }
    $ev2 = Register-ObjectEvent -InputObject $wc -EventName DownloadFileCompleted -MessageData $sync -Action {
      $Event.MessageData.Error = $EventArgs.Error
      $Event.MessageData.Done = $true
    }

    $dlErr = $null
    try {
      $wc.DownloadFileAsync([Uri]$m.DirectUrl, $dest)
      while (-not $sync.Done) {
        $bar.Value = [Math]::Max(5, [Math]::Min(100, [int]$sync.Pct))
        [System.Windows.Forms.Application]::DoEvents()
        Start-Sleep -Milliseconds 40
      }
      $dlErr = $sync.Error
    } finally {
      Unregister-Event -SourceIdentifier $ev1.Name -Force -ErrorAction SilentlyContinue
      Unregister-Event -SourceIdentifier $ev2.Name -Force -ErrorAction SilentlyContinue
      $wc.Dispose()
    }

    if ($dlErr -ne $null -or -not (Test-Path $dest)) {
      $msg = if ($dlErr) { $dlErr.Message } else { 'Download failed' }
      $failed = "Không tải được $($m.NameEn): $msg`r`nHãy kiểm tra mạng hoặc tải thủ công theo link trong hướng dẫn."
      break
    }

    # Chỉ chạy bộ cài có chữ ký số hợp lệ của Microsoft
    $sig = Get-AuthenticodeSignature -FilePath $dest
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
      Remove-Item $dest -Force -ErrorAction SilentlyContinue
      $failed = "Tệp $($m.Installer) tải về không có chữ ký hợp lệ của Microsoft nên không được chạy. Hãy tải thủ công theo link trong hướng dẫn."
      break
    }

    $lblProg.Text = "Đang cài đặt / Installing $($m.NameEn)..."
    $bar.Style = 'Marquee'
    [System.Windows.Forms.Application]::DoEvents()

    $argStr = if ($m.Id -eq 'webview2') { '/silent /install' } else { '/passive /norestart' }
    $proc = Start-Process -FilePath $dest -ArgumentList $argStr -PassThru
    while (-not $proc.HasExited) {
      [System.Windows.Forms.Application]::DoEvents()
      Start-Sleep -Milliseconds 80
    }
    $bar.Style = 'Blocks'
    $bar.Value = 100

    if ($proc.ExitCode -eq 3010) {
      $needReboot = $true
    } elseif ($proc.ExitCode -ne 0) {
      $failed = "Cài đặt $($m.NameEn) trả về mã lỗi $($proc.ExitCode). Bạn có thể mở link tải thủ công để chạy trực tiếp."
      break
    }
  }

  $bar.Visible = $false
  $btnContinue.Enabled = $true
  $btnCancel.Enabled = $true
  $SimulateMissing = $false
  Refresh-StatusUi

  if ($failed) {
    $lblProg.ForeColor = [System.Drawing.Color]::FromArgb(185, 28, 28)
    $lblProg.Text = $failed
    [System.Windows.Forms.MessageBox]::Show($form, $failed, 'GreenLight Office', 'OK', 'Warning') | Out-Null
  } else {
    $msgOk = if ($needReboot) {
      "Đã cài xong thư viện. Windows khuyến nghị khởi động lại máy sau khi cài đặt hoàn tất.`r`nRuntimes installed. A Windows restart is recommended after setup."
    } else {
      "Đã cài đặt đầy đủ thư viện nền tảng! Nhấn OK để tiếp tục cài GreenLight Office.`r`nAll prerequisites installed! Click OK to continue installing GreenLight Office."
    }
    [System.Windows.Forms.MessageBox]::Show($form, $msgOk, 'GreenLight Office', 'OK', 'Information') | Out-Null
    $script:exitCode = 0
    $form.Close()
  }
})

Refresh-StatusUi
[void]$form.ShowDialog()
exit $script:exitCode
