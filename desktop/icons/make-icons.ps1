# Tạo biểu tượng loại tệp (W / E / P / PDF) dạng .ico nhiều kích thước bằng System.Drawing
Add-Type -AssemblyName System.Drawing
$out = $PSScriptRoot
$kinds = @(
  @{ n='word';       l='W';   c='#2B6CB0' },
  @{ n='excel';      l='E';   c='#1E7A3C' },
  @{ n='powerpoint'; l='P';   c='#C2551F' },
  @{ n='pdf';        l='PDF'; c='#B42318' }
)
function RoundRect([float]$x,[float]$y,[float]$w,[float]$h,[float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = 2*$r
  $p.AddArc($x,$y,$d,$d,180,90); $p.AddArc($x+$w-$d,$y,$d,$d,270,90)
  $p.AddArc($x+$w-$d,$y+$h-$d,$d,$d,0,90); $p.AddArc($x,$y+$h-$d,$d,$d,90,90); $p.CloseFigure(); $p
}
function Draw($k, [int]$s) {
  # Kiểu riêng của GreenLight: trang bo tròn viền màu, chữ màu ở giữa, chiếc lá xanh ở góc trên phải
  $bmp = New-Object System.Drawing.Bitmap $s, $s, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $col = [System.Drawing.ColorTranslator]::FromHtml($k.c)
  $leafCol = [System.Drawing.ColorTranslator]::FromHtml('#3DAA4A')
  $f = $s / 32.0
  $sf = New-Object System.Drawing.StringFormat; $sf.Alignment = 'Center'; $sf.LineAlignment = 'Center'
  if ($s -lt 24) {
    # Cỡ nhỏ: hình tròn màu có chữ trắng
    $g.FillEllipse((New-Object System.Drawing.SolidBrush $col), 0.5, 0.5, $s-1.5, $s-1.5)
    $size = if ($k.l.Length -gt 1) { $s*0.36 } else { $s*0.62 }
    $font = New-Object System.Drawing.Font 'Segoe UI', $size, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
    $g.DrawString($k.l, $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF 0, ($s*0.03), $s, $s), $sf)
  } else {
    $px = 4.5*$f; $py = 1.5*$f; $pw = 23*$f; $ph = 29*$f
    $page = RoundRect $px $py $pw $ph (3.5*$f)
    $g.FillPath([System.Drawing.Brushes]::White, $page)
    $g.DrawPath((New-Object System.Drawing.Pen $col, ([Math]::Max(1.2, 1.6*$f))), $page)
    # Dải màu nhạt phía dưới
    $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(40,$col.R,$col.G,$col.B))), $px+1.5*$f, $py+$ph-8*$f, $pw-3*$f, 6.3*$f)
    # Chữ
    $size = if ($k.l.Length -gt 1) { 8.6*$f } else { 15*$f }
    $font = New-Object System.Drawing.Font 'Segoe UI', $size, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
    $g.DrawString($k.l, $font, (New-Object System.Drawing.SolidBrush $col), (New-Object System.Drawing.RectangleF $px, ($py+5*$f), $pw, (16*$f)), $sf)
    # Hai dòng chữ giả trong dải dưới
    $lp = New-Object System.Drawing.Pen $col, ([Math]::Max(1, 1.3*$f))
    $g.DrawLine($lp, $px+5*$f, $py+$ph-5.6*$f, $px+$pw-5*$f, $py+$ph-5.6*$f)
    $g.DrawLine($lp, $px+5*$f, $py+$ph-3.2*$f, $px+$pw-9*$f, $py+$ph-3.2*$f)
  }
  $g.Dispose()
  ,$bmp
}
function PngBytes($bmp) { $ms = New-Object System.IO.MemoryStream; $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); ,$ms.ToArray() }
# Mục ICO dạng DIB 32-bit (BGRA, dưới lên + mặt nạ AND) cho cỡ < 256 để mọi phiên bản Windows đọc được
function DibBytes($bmp) {
  $w = $bmp.Width; $h = $bmp.Height
  $ms = New-Object System.IO.MemoryStream; $bw = New-Object System.IO.BinaryWriter $ms
  $bw.Write([uint32]40); $bw.Write([int32]$w); $bw.Write([int32]($h*2)); $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]0); $bw.Write([uint32]0); $bw.Write([int32]0); $bw.Write([int32]0); $bw.Write([uint32]0); $bw.Write([uint32]0)
  for ($y = $h-1; $y -ge 0; $y--) { for ($x = 0; $x -lt $w; $x++) { $c = $bmp.GetPixel($x,$y); $bw.Write([byte]$c.B); $bw.Write([byte]$c.G); $bw.Write([byte]$c.R); $bw.Write([byte]$c.A) } }
  $stride = [int]([Math]::Ceiling($w/32.0))*4
  $bw.Write((New-Object byte[] ($stride*$h)))
  ,$ms.ToArray()
}
foreach ($k in $kinds) {
  $sizes = 16,20,24,32,40,48,64,128,256
  $imgs = foreach ($s in $sizes) { $b = Draw $k $s; if ($s -ge 256) { ,(PngBytes $b) } else { ,(DibBytes $b) }; $b.Dispose() }
  $fs = New-Object System.IO.MemoryStream; $w = New-Object System.IO.BinaryWriter $fs
  $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
  $off = 6 + 16*$sizes.Count
  for ($i=0; $i -lt $sizes.Count; $i++) {
    $s = $sizes[$i]; $d = $imgs[$i]
    $w.Write([byte]($s % 256)); $w.Write([byte]($s % 256)); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$d.Length); $w.Write([uint32]$off); $off += $d.Length
  }
  foreach ($d in $imgs) { $w.Write([byte[]]$d) }
  [System.IO.File]::WriteAllBytes((Join-Path $out "$($k.n).ico"), $fs.ToArray())
  # Ảnh xem thử
  $pb = Draw $k 256; [System.IO.File]::WriteAllBytes((Join-Path $out "$($k.n)-preview.png"), (PngBytes $pb)); $pb.Dispose()
}
"ok"
