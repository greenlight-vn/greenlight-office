# GreenLight Office - kiem thu "In net" (PdfiumPrint.cs) tren Windows. KHONG in ra giay:
# moi lenh in deu ghi ra tep (PrintToFile) qua "Microsoft Print to PDF" hoac trinh dieu khien may in that (tep .prn).
# Chay: powershell -NoProfile -ExecutionPolicy Bypass -File run-tests.ps1 [-RealPrinter "<ten may in that>"]
# Thu muc chay can: app\ (GreenLightOffice.exe + GLPdfium.dll + cac DLL), pdfs\ (make_pdfs.py), web.zip (giao dien da dung, cho phan B).
param([string]$RealPrinter = '')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$app = Join-Path $here 'app'
$exe = Join-Path $app 'GreenLightOffice.exe'
$res = Join-Path $here 'results'
$jobs = Join-Path $here 'jobs'
Remove-Item $res, $jobs -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $res, $jobs | Out-Null
function B64([string]$s) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)) }
$log = New-Object System.Collections.ArrayList
function Log($s) { [void]$log.Add($s); Write-Host $s }

# ---------- May in co tren may ----------
$printers = @(Get-CimInstance Win32_Printer | Select-Object Name, DriverName, PortName, WorkOffline, PrinterStatus, Default)
$printers | ConvertTo-Json | Set-Content (Join-Path $res 'printers.json') -Encoding UTF8
$pdfPrinter = 'Microsoft Print to PDF'
$hasPdf = [bool]($printers | Where-Object { $_.Name -eq $pdfPrinter })
$real = $RealPrinter
if (-not $real) { $real = ($printers | Where-Object { $_.Default -and $_.Name -notmatch 'PDF|XPS|OneNote|Fax' } | Select-Object -First 1).Name }
if (-not $real) { $real = ($printers | Where-Object { $_.Name -notmatch 'PDF|XPS|OneNote|Fax' } | Select-Object -First 1).Name }
Log "Microsoft Print to PDF: $hasPdf ; real printer: $real"
Log ("Spooler: " + (Get-Service Spooler).Status)

# ---------- Thong so thiet bi (dpi, le cung) cua tung may in, kho A4 ----------
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Drawing; using System.Drawing.Printing; using System.Runtime.InteropServices;
public static class GLCaps {
  [DllImport("gdi32.dll")] static extern int GetDeviceCaps(IntPtr dc, int i);
  public static string Get(string name) {
    try {
      var ps = new PrinterSettings { PrinterName = name };
      if (!ps.IsValid) return "invalid";
      PaperSize a4 = null; foreach (PaperSize p in ps.PaperSizes) if (p.Kind == PaperKind.A4) a4 = p;
      var pg = (PageSettings)ps.DefaultPageSettings.Clone(); if (a4 != null) pg.PaperSize = a4; pg.Landscape = false;
      using (var g = ps.CreateMeasurementGraphics(pg)) {
        var dc = g.GetHdc();
        try { return string.Format("dpi={0}x{1} phys={2}x{3} off={4},{5} maxCopies={6} duplex={7} A4={8}", GetDeviceCaps(dc, 88), GetDeviceCaps(dc, 90), GetDeviceCaps(dc, 110), GetDeviceCaps(dc, 111), GetDeviceCaps(dc, 112), GetDeviceCaps(dc, 113), ps.MaximumCopies, ps.CanDuplex, a4 != null); }
        finally { g.ReleaseHdc(dc); }
      }
    } catch (Exception ex) { return "error: " + ex.Message; }
  }
}
"@
foreach ($n in @($pdfPrinter, $real)) { if ($n) { Log ("caps [" + $n + "] " + [GLCaps]::Get($n)) } }

# ---------- Cac ca thu ----------
function Run-Case($c) {
  $job = Join-Path $jobs ($c.id + '.job')
  $out = $null
  if ($c.out) { $out = Join-Path $res ($c.id + '.' + $c.out) }
  $copies = 1; if ($c.copies -ne $null) { $copies = $c.copies }
  $duplex = 'one'; if ($c.duplex) { $duplex = $c.duplex }
  $pages = 'all'; if ($c.pages) { $pages = $c.pages }
  $exePath = $exe; if ($c.exe) { $exePath = $c.exe }
  # Moi phan tu boc trong ngoac: trong @() dau phay gan chat hon dau + (thieu ngoac thi ca dong dinh thanh mot chuoi)
  $lines = @(("pdf=" + (Join-Path $here ('pdfs\' + $c.pdf))), ("printer64=" + (B64 $c.printer)), ("name64=" + (B64 ('GL test ' + $c.id + ' ' + $c.pdf))),
    "copies=$copies", "duplex=$duplex", "collate=yes", "pages=$pages")
  if ($out) { $lines += "out=$out" }
  [IO.File]::WriteAllLines($job, $lines, (New-Object Text.UTF8Encoding $false))
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process -FilePath $exePath -ArgumentList @('--gl-print-pdf', ('"' + $job + '"')) -PassThru -WindowStyle Hidden
  if (-not $p.WaitForExit(300000)) { try { $p.Kill() } catch {}; $code = 'timeout' } else { $code = $p.ExitCode }
  $ms = $sw.ElapsedMilliseconds
  $result = ''
  if (Test-Path ($job + '.result')) { $result = ((Get-Content ($job + '.result') -Encoding UTF8) -join '; ') }
  # Tep ra cua may in: doi ghi xong (kich thuoc dung yen)
  $size = ''
  if ($out) {
    $last = -1; $stable = 0
    for ($i = 0; $i -lt 120; $i++) {
      Start-Sleep -Milliseconds 500
      if (Test-Path $out) { $len = (Get-Item $out).Length; if ($len -gt 0 -and $len -eq $last) { $stable++; if ($stable -ge 3) { break } } else { $stable = 0 }; $last = $len }
    }
    if (Test-Path $out) { $size = (Get-Item $out).Length } else { $size = 'missing' }
  }
  $ok = $result -match ('state=' + $c.expect)
  Log ("{0} {1,-5} exit={2} {3} ms out={4} | {5} | expect {6} | {7}" -f $c.id, $(if ($ok) { 'PASS' } else { 'FAIL' }), $code, $ms, $size, $result, $c.expect, $c.note)
}

$P = $pdfPrinter
$cases = @(
  @{ id = 'C01'; pdf = 't01-a4-ruler.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'A4 doc 3 trang, 100%' },
  @{ id = 'C02'; pdf = 't01-a4-ruler.pdf'; printer = $P; out = 'pdf'; pages = '3,1,3'; expect = 'sent'; note = 'thu tu trang 3,1,3' },
  @{ id = 'C03'; pdf = 't01-a4-ruler.pdf'; printer = $P; out = 'pdf'; copies = 2; expect = 'sent|state=legacy'; note = '2 ban (driver PDF co the khong ho tro)' },
  @{ id = 'C04'; pdf = 't01-a4-ruler.pdf'; printer = $P; out = 'pdf'; duplex = 'long'; pages = '2'; expect = 'sent'; note = 'hai mat (driver PDF bo qua)' },
  @{ id = 'C05'; pdf = 't02-mixed-orient.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'trang ngang + trang /Rotate 90 trong van ban doc' },
  @{ id = 'C06'; pdf = 't03-landscape.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'van ban ngang' },
  @{ id = 'C07'; pdf = 't04-letter.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'kho Letter' },
  @{ id = 'C08'; pdf = 't05-mixed-size.pdf'; printer = $P; out = 'pdf'; expect = 'legacy'; note = 'A4 + A5 -> cach cu' },
  @{ id = 'C09'; pdf = 't06-form-ap.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'bieu mau co AP -> gop vao trang' },
  @{ id = 'C10'; pdf = 't07-form-noap.pdf'; printer = $P; out = 'pdf'; expect = 'legacy'; note = 'o bieu mau thieu AP -> cach cu' },
  @{ id = 'C11'; pdf = 't08-highlight.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'to sang in, hinh vuong khong co co In thi khong in' },
  @{ id = 'C12'; pdf = 't09-restricted.pdf'; printer = $P; out = 'pdf'; expect = 'legacy'; note = 'cam in' },
  @{ id = 'C13'; pdf = 't09b-lowres.pdf'; printer = $P; out = 'pdf'; expect = 'legacy'; note = 'chi in chat luong thap' },
  @{ id = 'C14'; pdf = 't10-corrupt.pdf'; printer = $P; out = 'pdf'; expect = 'legacy'; note = 'tep hong' },
  @{ id = 'C15'; pdf = 't11-image.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'anh' },
  @{ id = 'C16'; pdf = 't12-blend.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'hoa tron Screen -> ca trang thanh anh' },
  @{ id = 'C17'; pdf = 't13-word-sample.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = 'tai lieu Word' },
  @{ id = 'C18'; pdf = 't14-40pages.pdf'; printer = $P; out = 'pdf'; expect = 'sent'; note = '40 trang (thoi gian)' },
  @{ id = 'C19'; pdf = 't01-a4-ruler.pdf'; printer = 'Khong co may in nay'; expect = 'legacy'; note = 'may in khong ton tai' },
  @{ id = 'C20'; pdf = 't01-a4-ruler.pdf'; printer = $P; expect = 'legacy'; note = 'may in ra tep, khong co out= -> cach cu, khong mo hop thoai' },
  @{ id = 'C21'; pdf = 't01-a4-ruler.pdf'; printer = $P; out = 'pdf'; pages = '9'; expect = 'legacy'; note = 'trang ngoai pham vi' },
  @{ id = 'C22'; pdf = 't01-a4-ruler.pdf'; printer = $P; out = 'pdf'; copies = 0; expect = 'legacy'; note = 'so ban 0' }
)
if ($real) {
  $cases += @{ id = 'C23'; pdf = 't01-a4-ruler.pdf'; printer = $real; out = 'prn'; pages = '1'; expect = 'sent'; note = 'driver may in that, ghi ra tep .prn (khong ra giay)' }
  $cases += @{ id = 'C24'; pdf = 't12-blend.pdf'; printer = $real; out = 'prn'; expect = 'sent'; note = 'driver may in that, trang anh (le cung)' }
  $cases += @{ id = 'C25'; pdf = 't03-landscape.pdf'; printer = $real; out = 'prn'; pages = '1'; expect = 'sent'; note = 'driver may in that, trang ngang' }
}
if (-not $hasPdf) { Log 'No Microsoft Print to PDF: PDF cases will fail' }
foreach ($c in $cases) { Run-Case $c }

# Thieu GLPdfium.dll: phai quay ve cach cu
$nodll = Join-Path $here 'app-nodll'
Remove-Item $nodll -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $nodll | Out-Null
Get-ChildItem $app -File | Where-Object { $_.Name -ne 'GLPdfium.dll' } | Copy-Item -Destination $nodll
Run-Case @{ id = 'C26'; pdf = 't01-a4-ruler.pdf'; printer = $P; out = 'pdf'; expect = 'legacy'; note = 'thieu GLPdfium.dll'; exe = (Join-Path $nodll 'GreenLightOffice.exe') }

# ---------- Phan B: duong di day du qua giao dien (WebView2) neu app GreenLight Office dang khong chay ----------
$running = @(Get-Process GreenLightOffice -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) { Log ("PART B skipped: GreenLight Office is running (" + $running.Count + " process)") }
else {
  $web = Join-Path $app 'web'
  if (-not (Test-Path (Join-Path $web 'index.html'))) { New-Item -ItemType Directory $web -Force | Out-Null; & tar.exe -xf (Join-Path $here 'web.zip') -C $web }
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'
  $gl = Start-Process -FilePath $exe -ArgumentList @(('"' + (Join-Path $here 'pdfs\t01-a4-ruler.pdf') + '"')) -PassThru
  Remove-Item Env:\WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
  $ws = $null
  for ($i = 0; $i -lt 60 -and -not $ws; $i++) {
    Start-Sleep -Seconds 1
    try { $ws = (Invoke-RestMethod 'http://127.0.0.1:9333/json/list' -TimeoutSec 2 | Where-Object { $_.url -like 'http://greenlight.app/*' } | Select-Object -First 1).webSocketDebuggerUrl } catch {}
  }
  if (-not $ws) { Log 'PART B: no WebView2 debug endpoint' }
  else {
    Log ("node " + (& node --version))
    & node (Join-Path $here 'cdp-test.mjs') $ws (Join-Path $here 'pdfs\t01-a4-ruler.pdf') $res 2>&1 | ForEach-Object { Log ("B " + $_) }
  }
  try { Stop-Process -Id $gl.Id -Force -ErrorAction SilentlyContinue } catch {}
  Start-Sleep -Seconds 2
  # Tien trinh in con sot (chi cac tien trinh in net cua thu muc thu nay)
  Get-CimInstance Win32_Process -Filter "Name='GreenLightOffice.exe'" | Where-Object { $_.ExecutablePath -like ($here + '*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
$left = @(Get-ChildItem (Join-Path $env:LOCALAPPDATA 'GreenLightOffice\print') -ErrorAction SilentlyContinue)
Log ("Temp files left in LocalAppData\GreenLightOffice\print: " + $left.Count)
$log | Set-Content (Join-Path $res 'log.txt') -Encoding UTF8
Write-Host "DONE"
