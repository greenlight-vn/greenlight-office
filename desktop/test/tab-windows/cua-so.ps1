# Tro giup cho kiem-tach-the.mjs. Chay bang powershell.exe 5.1 (co san trong Windows), in ra mot dong JSON.
# Tep nay chi dung chu khong dau (ASCII): PowerShell 5.1 doc tep khong co BOM theo bang ma cua may.
#   list  -ProcId <pid>                      cac cua so dang hien cua mot tien trinh, tu tren xuong duoi
#   front -Hwnd <h> [-Focus 1]               dua cua so len tren cung (Focus 1: xin ca tieu diem ban phim)
#   place -Hwnd <h> -X -Y -W -H              doi cho, doi co cua so (dang phong to thi tra ve co thuong truoc)
#   at    -X -Y                              cua so goc nam tren cung tai mot diem cua man hinh
#   shot  -Path <png> -X -Y -W -H            chup mot vung man hinh
#   idle                                     so mili giay tu lan cuoi nguoi dung dong vao chuot / ban phim
#   drag  -Hwnd <h> -X -Y -X2 -Y2 -HoldMs    keo CHUOT THAT tu (X,Y) toi (X2,Y2); chi nhan chuot khi diem dau thuoc dung cua so Hwnd
#   close -Hwnd <h>                          gui WM_CLOSE (nhu bam nut X)
# Moi toa do la diem anh that cua man hinh (khong phu thuoc ti le 125%, 150%).
param(
  [Parameter(Mandatory = $true)][ValidateSet('list', 'front', 'place', 'at', 'shot', 'idle', 'drag', 'close')][string]$Cmd,
  [int]$ProcId = 0, [long]$Hwnd = 0, [string]$Path = '', [int]$Focus = 0,
  [int]$X = 0, [int]$Y = 0, [int]$W = 0, [int]$H = 0, [int]$X2 = 0, [int]$Y2 = 0, [int]$HoldMs = 0
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class GlWin
{
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public MOUSEINPUT mi; }
    delegate bool EnumProc(IntPtr h, IntPtr l);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO i);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, uint rop);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);

    // Toa do la diem anh that: luong nay tu khai "per-monitor v2" du powershell.exe khong khai
    static void Aware() { try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } }
    static string Esc(string s) { return s.Replace("\\", "\\\\").Replace("\"", "\\\""); }
    static string B(bool v) { return v ? "true" : "false"; }

    public static string List(int pid)
    {
        Aware();
        var sb = new StringBuilder("[");
        IntPtr fg = GetForegroundWindow();
        int z = 0;
        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h)) return true;
            z++;
            uint p; GetWindowThreadProcessId(h, out p);
            if (p != (uint)pid) return true;
            RECT r, c; GetWindowRect(h, out r); GetClientRect(h, out c);
            POINT o = new POINT(); ClientToScreen(h, ref o);
            var title = new StringBuilder(256); GetWindowText(h, title, 256);
            var cls = new StringBuilder(256); GetClassName(h, cls, 256);
            int ex = GetWindowLong(h, -20);
            uint dpi = 96; try { dpi = GetDpiForWindow(h); } catch { }
            if (sb.Length > 1) sb.Append(',');
            sb.Append("{\"hwnd\":").Append(h.ToInt64()).Append(",\"z\":").Append(z)
              .Append(",\"title\":\"").Append(Esc(title.ToString())).Append("\",\"cls\":\"").Append(Esc(cls.ToString())).Append("\"")
              .Append(",\"x\":").Append(r.L).Append(",\"y\":").Append(r.T).Append(",\"w\":").Append(r.R - r.L).Append(",\"h\":").Append(r.B - r.T)
              .Append(",\"cx\":").Append(o.X).Append(",\"cy\":").Append(o.Y).Append(",\"cw\":").Append(c.R).Append(",\"ch\":").Append(c.B)
              .Append(",\"max\":").Append(B(IsZoomed(h))).Append(",\"min\":").Append(B(IsIconic(h))).Append(",\"fg\":").Append(B(h == fg))
              .Append(",\"tool\":").Append(B((ex & 0x80) != 0)).Append(",\"through\":").Append(B((ex & 0x20) != 0))
              .Append(",\"dpi\":").Append(dpi).Append("}");
            return true;
        }, IntPtr.Zero);
        return sb.Append("]").ToString();
    }

    public static string Front(long hwnd, bool focus)
    {
        Aware();
        IntPtr h = new IntPtr(hwnd);
        if (IsIconic(h)) ShowWindow(h, 9);
        // Len tren cung ma khong gianh tieu diem ban phim cua nguoi dang dung may: bat roi tat "luon o tren"
        SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
        SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
        bool fg = GetForegroundWindow() == h;
        if (focus && !fg)
        {
            // Windows chi cho gianh tieu diem khi tien trinh goi vua nhan phim: nhan nha phim Alt
            keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
            SetForegroundWindow(h);
            Thread.Sleep(150);
            fg = GetForegroundWindow() == h;
        }
        return "{\"ok\":true,\"fg\":" + B(fg) + "}";
    }

    public static string Place(long hwnd, int x, int y, int w, int h)
    {
        Aware();
        IntPtr hw = new IntPtr(hwnd);
        if (IsZoomed(hw) || IsIconic(hw)) { ShowWindow(hw, 9); Thread.Sleep(250); }
        uint flags = 0x0004 | 0x0010;
        if (w <= 0 || h <= 0) flags |= 0x0001;
        return "{\"ok\":" + B(SetWindowPos(hw, IntPtr.Zero, x, y, w, h, flags)) + "}";
    }

    public static string At(int x, int y)
    {
        Aware();
        IntPtr hit = WindowFromPoint(new POINT { X = x, Y = y });
        IntPtr root = hit == IntPtr.Zero ? IntPtr.Zero : GetAncestor(hit, 2);
        uint pid = 0; if (root != IntPtr.Zero) GetWindowThreadProcessId(root, out pid);
        return "{\"hwnd\":" + root.ToInt64() + ",\"pid\":" + pid + "}";
    }

    public static string Shot(string path, int x, int y, int w, int h)
    {
        Aware();
        using (var bmp = new Bitmap(w, h))
        {
            // Goi thang BitBlt: Graphics.CopyFromScreen cua .NET Framework khong nhan SourceCopy ghep voi CaptureBlt (bao loi tham so)
            using (var g = Graphics.FromImage(bmp))
            {
                IntPtr d = g.GetHdc(), src = GetDC(IntPtr.Zero); bool ok = false;
                try { ok = BitBlt(d, 0, 0, w, h, src, x, y, 0x00CC0020 | 0x40000000); } finally { ReleaseDC(IntPtr.Zero, src); g.ReleaseHdc(d); }
                if (!ok) throw new InvalidOperationException("BitBlt");
            }
            bmp.Save(path, ImageFormat.Png);
        }
        return "{\"ok\":true}";
    }

    public static string Idle()
    {
        var i = new LASTINPUTINFO(); i.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
        GetLastInputInfo(ref i);
        uint ms = unchecked((uint)Environment.TickCount - i.dwTime);
        return "{\"ms\":" + ms + "}";
    }

    static void Move(int x, int y)
    {
        int vx = GetSystemMetrics(76), vy = GetSystemMetrics(77), vw = GetSystemMetrics(78), vh = GetSystemMetrics(79);
        var inp = new INPUT[1];
        inp[0].type = 0;
        inp[0].mi.dx = (int)Math.Round((x - vx) * 65535.0 / Math.Max(1, vw - 1));
        inp[0].mi.dy = (int)Math.Round((y - vy) * 65535.0 / Math.Max(1, vh - 1));
        inp[0].mi.dwFlags = 0x0001 | 0x8000 | 0x4000;   // MOVE | ABSOLUTE | VIRTUALDESK
        SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
    }
    static void Button(bool down)
    {
        var inp = new INPUT[1];
        inp[0].type = 0;
        inp[0].mi.dwFlags = down ? 0x0002u : 0x0004u;
        SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
    }

    // Keo chuot that. Chi nhan chuot khi diem dau dang thuoc dung cua so cua app thu, va con tro toi duoc diem do
    // (man hinh dang khoa thi con tro khong di chuyen: bo qua, khong nhan gi).
    public static string Drag(long hwnd, int x1, int y1, int x2, int y2, int holdMs)
    {
        Aware();
        IntPtr hit = WindowFromPoint(new POINT { X = x1, Y = y1 });
        IntPtr root = hit == IntPtr.Zero ? IntPtr.Zero : GetAncestor(hit, 2);
        if (root != new IntPtr(hwnd)) return "{\"ok\":false,\"why\":\"covered\",\"hit\":" + root.ToInt64() + "}";
        POINT old; GetCursorPos(out old);
        Move(x1, y1); Thread.Sleep(200);
        POINT now; GetCursorPos(out now);
        if (Math.Abs(now.X - x1) > 3 || Math.Abs(now.Y - y1) > 3) { SetCursorPos(x1, y1); Thread.Sleep(150); GetCursorPos(out now); }
        if (Math.Abs(now.X - x1) > 3 || Math.Abs(now.Y - y1) > 3) { Move(old.X, old.Y); return "{\"ok\":false,\"why\":\"cursor did not move\",\"x\":" + now.X + ",\"y\":" + now.Y + "}"; }
        bool down = false;
        try
        {
            Button(true); down = true; Thread.Sleep(180);
            for (int i = 1; i <= 8; i++) { Move(x1 + i * 2, y1); Thread.Sleep(25); }
            int sx = x1 + 16, n = 40;
            for (int i = 1; i <= n; i++) { Move(sx + (x2 - sx) * i / n, y1 + (y2 - y1) * i / n); Thread.Sleep(18); }
            Move(x2, y2); Thread.Sleep(Math.Max(holdMs, 300));
            GetCursorPos(out now);
        }
        finally { if (down) Button(false); }
        Thread.Sleep(150);
        Move(old.X, old.Y);
        return "{\"ok\":true,\"x\":" + now.X + ",\"y\":" + now.Y + "}";
    }

    public static string Close(long hwnd) { return "{\"ok\":" + B(PostMessage(new IntPtr(hwnd), 0x0010, IntPtr.Zero, IntPtr.Zero)) + "}"; }
}
'@
$r = switch ($Cmd) {
  'list'  { [GlWin]::List($ProcId) }
  'front' { [GlWin]::Front($Hwnd, $Focus -ne 0) }
  'place' { [GlWin]::Place($Hwnd, $X, $Y, $W, $H) }
  'at'    { [GlWin]::At($X, $Y) }
  'shot'  { [GlWin]::Shot($Path, $X, $Y, $W, $H) }
  'idle'  { [GlWin]::Idle() }
  'drag'  { [GlWin]::Drag($Hwnd, $X, $Y, $X2, $Y2, $HoldMs) }
  'close' { [GlWin]::Close($Hwnd) }
}
[Console]::Out.WriteLine($r)
