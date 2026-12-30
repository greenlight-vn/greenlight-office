# Dung Microsoft Excel that (mot ban rieng, an) cho kiem-1450.mjs. Khong dung toi so nao dang mo.
#   -Viec chep -Dung <tep>   ghi vai o co dinh dang, Sao chep, giu mo toi khi thay tep $Dung hoac qua 90 giay
#   -Viec doc -Tep <xlsx>    mo tep (chi doc), in phong, co, dinh dang so, chu dang hien cua cac o -O
param([string]$Viec, [string]$Dung, [string]$Tep, [string]$O)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
try { $x = New-Object -ComObject Excel.Application } catch { 'KHONG-CO-EXCEL'; exit 3 }
$w = $null
try {
  $x.Visible = $false; $x.DisplayAlerts = $false
  if ($Viec -eq 'chep') {
    # NumberFormat hieu dau thap phan, dau nghin theo cai dat cua Excel tren may (may Viet Nam: 0,0%)
    $tp = [string]$x.International(3); $ng = [string]$x.International(4)
    $w = $x.Workbooks.Add(); $s = $w.Worksheets.Item(1)
    $s.Range('A1').NumberFormat = '@'; $s.Range('A1').Value2 = '0987'; $s.Range('A1').Font.Name = 'Times New Roman'; $s.Range('A1').Font.Size = 11.5
    $s.Range('B1').Value2 = 1500000; $s.Range('B1').NumberFormat = "#${ng}##0"; $s.Range('B1').Font.Name = 'Times New Roman'; $s.Range('B1').Font.Size = 13; $s.Range('B1').Font.Bold = $true
    $s.Range('C1').Value2 = 0.125; $s.Range('C1').NumberFormat = "0${tp}0%"; $s.Range('C1').Font.Name = 'Arial'; $s.Range('C1').Font.Size = 9
    [void]$s.Columns.Item('A:C').AutoFit(); [void]$s.Range('A1:C1').Copy()
    "SANSANG Excel $($x.Version) hien $($s.Range('A1').Text) $($s.Range('B1').Text) $($s.Range('C1').Text)"
    $end = (Get-Date).AddSeconds(90)
    while (!(Test-Path -LiteralPath $Dung) -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 150 }
  } else {
    $w = $x.Workbooks.Open($Tep, 0, $true); $s = $w.Worksheets.Item(1)
    foreach ($k in $O -split ',') { $c = $s.Range($k); "O $k|$($c.Font.Name)|$([string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0}', $c.Font.Size))|$($c.NumberFormat)|$($c.Value2 -is [double])" }
  }
} catch { "LOI $($_.Exception.Message)" } finally {
  try { $x.CutCopyMode = 0 } catch { }
  if ($w) { try { $w.Close($false) } catch { } }
  $x.Quit(); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($x); 'DONG'
}
