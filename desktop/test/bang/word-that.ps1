# Mo cac tep .docx trong -Muc bang Microsoft Word that (mot ban rieng, an, chi doc) va in vi tri dong dau cua tung bang, don vi mm. Dung cho kiem-1451.mjs.
param([string]$Muc)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
try { $x = New-Object -ComObject Word.Application } catch { 'WORD khong co tren may nay'; exit 0 }
try {
  $x.Visible = $false; $x.DisplayAlerts = 0
  foreach ($f in Get-ChildItem -LiteralPath $Muc -Filter *.docx) {
    $d = $x.Documents.Open($f.FullName, $false, $true, $false)
    try {
      $d.Repaginate(); $o = @()
      foreach ($t in $d.Tables) {
        $r = $t.Cell(1, 1).Range; $r.Collapse(1)
        # 3 = so trang, 6 = cach mep tren trang, 5 = cach mep trai trang (point)
        $o += "trang $($r.Information(3)), tren $([math]::Round($r.Information(6) * 0.352778, 1)), trai $([math]::Round($r.Information(5) * 0.352778, 1))"
      }
      "WORD $($f.BaseName) | $($o -join ' | ')"
    } finally { $d.Close(0) }
  }
} catch { "WORD LOI $($_.Exception.Message)" } finally { $x.Quit(0); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($x) }
