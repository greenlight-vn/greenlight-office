using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.Pkcs;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace GreenLightOffice
{
    static class Program
    {
        /// <summary>Bản chạy thử cạnh bản đã cài (chỉ dùng khi kiểm thử): có biến môi trường GL_INSTANCE=tên thì app dùng thư mục dữ liệu,
        /// khoá "chỉ một bản chạy" và ống nhận tệp riêng, nên không đụng tới bản đang cài, các tệp đang mở và dữ liệu của nó.</summary>
        internal static readonly string Instance = ReadInstance();
        static string ReadInstance()
        {
            var v = Environment.GetEnvironmentVariable("GL_INSTANCE") ?? "";
            return System.Text.RegularExpressions.Regex.IsMatch(v, "^[A-Za-z0-9_]{1,32}$") ? "-" + v : "";
        }
        internal static readonly string PipeName = "GreenLightOffice.OpenFile" + Instance;

        [STAThread]
        static void Main(string[] args)
        {
            // Tiến trình in nét (PdfiumPrint.cs): do chính app mở cho từng lệnh in, chạy xong là thoát, không mở cửa sổ
            if (args.Length == 2 && args[0] == PdfiumPrint.HelperArg) { Environment.Exit(PdfiumPrint.RunHelper(args[1])); return; }
            if (args.Length > 0 && args[0] == "--register") { FileAssoc.Register(); return; }
            if (args.Length > 0 && args[0] == "--unregister") { FileAssoc.Unregister(); return; }
            if (ArchiveShell.TryHandleArgs(args)) return;
            // Mở một tài liệu Word, trình soạn ONLYOFFICE gửi cùng lúc hơn 200 yêu cầu, mỗi yêu cầu chạy trên một luồng của ThreadPool.
            // Mặc định ThreadPool chỉ có sẵn số luồng bằng số nhân CPU và thêm rất chậm (khoảng 2 luồng/giây) khi có luồng phải chờ
            // (x2t đang đổi tệp, đang lập danh sách phông): các yêu cầu còn lại xếp hàng, tài liệu hiện chậm hẳn trên máy ít nhân.
            int minWorker, minIo;
            System.Threading.ThreadPool.GetMinThreads(out minWorker, out minIo);
            System.Threading.ThreadPool.SetMinThreads(Math.Max(minWorker, 32), minIo);
            var files = new System.Collections.Generic.List<string>();
            foreach (var a in args)
            {
                var p = (a ?? "").Trim().Trim('"');
                if (!p.StartsWith("--") && File.Exists(p)) files.Add(Path.GetFullPath(p));
            }
            // Đã có cửa sổ GreenLight Office đang chạy: gửi tệp sang đó (mở thành thẻ mới) rồi thoát
            bool first;
            var mutex = new System.Threading.Mutex(true, "Local\\GreenLightOffice.Single" + Instance, out first);
            if (!first)
            {
                if (SendToRunning(files)) return;
            }
            EnableHighDpi();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            // Mỗi cửa sổ là một MainForm; app chạy tới khi cửa sổ cuối cùng đóng (Windows.cs)
            MainForm.RunApp(files);
            GC.KeepAlive(mutex);
        }

        // Báo Windows rằng app tự vẽ theo DPI màn hình (125%, 150%...): nếu không, Windows phóng to
        // cả cửa sổ như phóng ảnh khiến chữ, biểu tượng bị nhoè. WebView2 khi đó vẽ sắc nét ở độ phân giải thật.
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
        [System.Runtime.InteropServices.DllImport("shcore.dll")] static extern int SetProcessDpiAwareness(int v);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        internal static void EnableHighDpi()
        {
            try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return; } catch { }   // Per-Monitor V2 (Win10 1703+)
            try { if (SetProcessDpiAwareness(2) == 0) return; } catch { }                 // Per-Monitor (Win 8.1)
            try { SetProcessDPIAware(); } catch { }                                       // System DPI (Win 7)
        }

        static bool SendToRunning(System.Collections.Generic.List<string> files)
        {
            try
            {
                using (var c = new System.IO.Pipes.NamedPipeClientStream(".", PipeName, System.IO.Pipes.PipeDirection.Out))
                {
                    c.Connect(3000);
                    var w = new StreamWriter(c, System.Text.Encoding.UTF8);
                    w.WriteLine(files.Count == 0 ? "--activate" : string.Join("\n", files));
                    w.Flush();
                }
                return true;
            }
            catch { return false; }
        }
    }

    /// <summary>Đăng ký loại tệp cho người dùng hiện tại: biểu tượng W/E/P/PDF, mục "Mở bằng" và "Ứng dụng mặc định".</summary>
    static class FileAssoc
    {
        static readonly string[][] Kinds = {
            new[] { "GreenLight.Word", "GreenLight Document", "word.ico", ".doc .docx .docm .dot .dotx .rtf .odt .txt" },
            new[] { "GreenLight.Excel", "GreenLight Spreadsheet", "excel.ico", ".xls .xlsx .xlsm .xlsb .xlt .xltx .ods .csv .tsv" },
            new[] { "GreenLight.PowerPoint", "GreenLight Presentation", "powerpoint.ico", ".ppt .pptx .pps .ppsx .potx .odp" },
            new[] { "GreenLight.Pdf", "GreenLight PDF Document", "pdf.ico", ".pdf" },
        };
        const string Classes = @"Software\Classes\";
        const string Caps = @"Software\GreenLightOffice\Capabilities";

        [System.Runtime.InteropServices.DllImport("shell32.dll")]
        static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);

        public static void Register()
        {
            var exe = Application.ExecutablePath;
            var dir = Path.GetDirectoryName(exe);
            var cmd = "\"" + exe + "\" \"%1\"";
            var R = Microsoft.Win32.Registry.CurrentUser;
            using (var app = R.CreateSubKey(Classes + @"Applications\GreenLightOffice.exe"))
            {
                app.SetValue("FriendlyAppName", "GreenLight Office");
                using (var k = app.CreateSubKey(@"shell\open\command")) k.SetValue("", cmd);
                using (var st = app.CreateSubKey("SupportedTypes"))
                {
                    foreach (var kd in Kinds) foreach (var e in kd[3].Split(' ')) st.SetValue(e, "");
                    foreach (var e in new[] { ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".ico", ".avif", ".zip", ".rar" }) st.SetValue(e, "");
                }
            }
            using (var caps = R.CreateSubKey(Caps))
            {
                caps.SetValue("ApplicationName", "GreenLight Office");
                caps.SetValue("ApplicationDescription", "Word, Excel, PowerPoint & PDF");
                caps.SetValue("ApplicationIcon", exe + ",0");
                using (var fa = caps.CreateSubKey("FileAssociations"))
                    foreach (var kd in Kinds) foreach (var e in kd[3].Split(' ')) fa.SetValue(e, kd[0]);
            }
            using (var ra = R.CreateSubKey(@"Software\RegisteredApplications")) ra.SetValue("GreenLight Office", Caps);
            foreach (var kd in Kinds)
            {
                using (var p = R.CreateSubKey(Classes + kd[0]))
                {
                    p.SetValue("", kd[1]);
                    p.SetValue("FriendlyTypeName", kd[1]);
                    using (var i = p.CreateSubKey("DefaultIcon")) i.SetValue("", Path.Combine(dir, "icons", kd[2]));
                    using (var c = p.CreateSubKey(@"shell\open\command")) c.SetValue("", cmd);
                    using (var a = p.CreateSubKey(@"shell\open")) a.SetValue("FriendlyAppName", "GreenLight Office");
                }
                foreach (var e in kd[3].Split(' '))
                {
                    using (var ek = R.CreateSubKey(Classes + e))
                    {
                        using (var ow = ek.CreateSubKey("OpenWithProgids")) ow.SetValue(kd[0], new byte[0], Microsoft.Win32.RegistryValueKind.None);
                        // Chỉ đặt làm mặc định khi người dùng chưa tự chọn ứng dụng mở loại tệp này
                        var cur = (ek.GetValue("") as string) ?? "";
                        if (!HasUserChoice(e) && (cur == "" || cur.StartsWith("GreenLight."))) ek.SetValue("", kd[0]);
                    }
                }
            }
            ArchiveShell.Register(exe);
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); // SHCNE_ASSOCCHANGED
        }

        static bool HasUserChoice(string ext)
        {
            using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\" + ext + @"\UserChoice"))
                if (k != null) return true;
            // Máy đã có ứng dụng khác (vd Microsoft Office) đăng ký cho toàn máy: không giành quyền mặc định
            using (var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"Software\Classes\" + ext))
            {
                var v = k?.GetValue("") as string;
                if (!string.IsNullOrEmpty(v) && Microsoft.Win32.Registry.ClassesRoot.OpenSubKey(v + @"\shell") != null) return true;
            }
            return false;
        }

        public static void Unregister()
        {
            var R = Microsoft.Win32.Registry.CurrentUser;
            foreach (var kd in Kinds)
            {
                try { R.DeleteSubKeyTree(Classes + kd[0], false); } catch { }
                foreach (var e in kd[3].Split(' '))
                    try
                    {
                        using (var ek = R.OpenSubKey(Classes + e, true))
                        {
                            if (ek == null) continue;
                            using (var ow = ek.OpenSubKey("OpenWithProgids", true)) ow?.DeleteValue(kd[0], false);
                            if ((ek.GetValue("") as string) == kd[0]) ek.DeleteValue("", false);
                        }
                    }
                    catch { }
            }
            try { R.DeleteSubKeyTree(Classes + @"Applications\GreenLightOffice.exe", false); } catch { }
            try { R.DeleteSubKeyTree(@"Software\GreenLightOffice", false); } catch { }
            try { using (var ra = R.OpenSubKey(@"Software\RegisteredApplications", true)) ra?.DeleteValue("GreenLight Office", false); } catch { }
            ArchiveShell.Unregister();
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        }
    }

    /// <summary>
    /// Cửa sổ chính: giao diện GreenLight Office được cài sẵn trong thư mục "web" (chạy cả khi không có mạng),
    /// máy chủ GreenLight chỉ dùng cho cập nhật, phản hồi và mở định dạng cũ (.doc, .xls, .ppt).
    /// </summary>
    partial class MainForm : Form
    {
        const string DefaultServer = "https://office.greenlight.com.vn";
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
        readonly string server;
        static readonly string dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GreenLightOffice" + Program.Instance);
        const string AppHost = "greenlight.app";
        const string LocalFileHost = "localfile.greenlight.app";
        // Lõi ONLYOFFICE (trình soạn Word) chạy trong khung riêng ở địa chỉ ảo này; mọi yêu cầu do app trả lời, không ra mạng
        const string OnlyOfficeHost = "onlyoffice.greenlight.app";
        // Mọi cửa sổ dùng chung một lõi (lõi dọn thư mục làm việc lúc khởi động nên chỉ được dựng một lần cho cả app)
        static OnlyOfficeEngine onlyoffice;
        static bool onlyofficeTried;
        // Mọi cửa sổ dùng chung một môi trường WebView2 (một tiến trình trình duyệt, một hồ sơ)
        static System.Threading.Tasks.Task<CoreWebView2Environment> sharedEnv;
        static System.Threading.Tasks.Task<CoreWebView2Environment> SharedEnvironment()
        {
            return sharedEnv ?? (sharedEnv = CoreWebView2Environment.CreateAsync(null, Path.Combine(dataDir, "WebView2")));
        }
        static readonly string webDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web");
        string home;

        readonly System.Collections.Generic.List<string> pendingFiles;
        readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> localFiles = new System.Collections.Concurrent.ConcurrentDictionary<string, string>();
        bool appReady, isLocal;
        bool checkingClose, allowClose;
        bool lastMax = true;
        bool wasPlain = true; // cửa sổ đang ở cỡ thường (không phóng to, không thu nhỏ)

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        struct RECT { public int Left, Top, Right, Bottom; }

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        struct NCCALCSIZE_PARAMS { public RECT rgrc0, rgrc1, rgrc2; public IntPtr lppos; }

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        struct MARGINS { public int Left, Right, Top, Bottom; }

        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool ReleaseCapture();
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern int GetSystemMetrics(int nIndex);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int nIndex, uint dpi);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hWnd);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [System.Runtime.InteropServices.DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(IntPtr hWnd, ref MARGINS pMarInset);

        int GetMetric(int index)
        {
            try { return GetSystemMetricsForDpi(index, GetDpiForWindow(Handle)); }
            catch { return GetSystemMetrics(index); }
        }

        void ExtendDwmFrame()
        {
            try
            {
                var m = new MARGINS { Top = 1 };
                DwmExtendFrameIntoClientArea(Handle, ref m);
            }
            catch { }
        }

        // ───────── Toàn màn hình (Trình chiếu, xem PDF và ảnh toàn màn hình) ─────────
        // WebView2 chỉ phủ kín phần trong của cửa sổ, nên app tự đưa cửa sổ ra kín màn hình. Cửa sổ đang phóng to mà không làm vậy
        // thì hở một dải ở chỗ thanh tác vụ. Trạng thái phóng to (WS_MAXIMIZE) giữ nguyên, nên nút phóng to / thu về không đổi.
        const int GWL_STYLE = -16, FRAME = 0x00C70000; // WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX
        const uint SWP_FULL = 0x0020 | 0x0010 | 0x0200; // FRAMECHANGED | NOACTIVATE | NOOWNERZORDER
        bool fullScreen;
        Rectangle beforeFull;

        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hWnd, int index);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hWnd, int index, int value);

        void SetFullScreen(bool on)
        {
            if (on == fullScreen || IsDisposed || !IsHandleCreated || WindowState == FormWindowState.Minimized && on) return;
            var screen = Screen.FromHandle(Handle);
            Rectangle to;
            int style = GetWindowLong(Handle, GWL_STYLE);
            if (on)
            {
                beforeFull = Bounds;
                to = screen.Bounds;
                style &= ~FRAME;
            }
            else
            {
                to = beforeFull;
                style |= FRAME;
                // Đang phóng to: tính lại theo màn hình hiện tại (viền của cửa sổ phóng to nằm ngoài vùng làm việc)
                if (IsZoomed(Handle)) to = Rectangle.Inflate(screen.WorkingArea, GetMetric(32) + GetMetric(92), GetMetric(33) + GetMetric(92));
            }
            fullScreen = on; // đặt trước: WM_NCCALCSIZE bên dưới dựa vào giá trị này
            SetWindowLong(Handle, GWL_STYLE, style);
            SetWindowPos(Handle, IntPtr.Zero, to.X, to.Y, to.Width, to.Height, SWP_FULL);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            ExtendDwmFrame();
            SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x0020 | 0x0002 | 0x0001 | 0x0004 | 0x0010);
        }

        protected override void WndProc(ref Message m)
        {
            const int WM_ACTIVATE = 0x0006;
            const int WM_NCCALCSIZE = 0x0083;
            const int WM_WINDOWPOSCHANGED = 0x0047;
            if (m.Msg == WM_NCCALCSIZE && m.WParam != IntPtr.Zero)
            {
                if (fullScreen) { m.Result = IntPtr.Zero; return; } // không chừa viền
                int bx = GetMetric(32) + GetMetric(92); // SM_CXFRAME + SM_CXPADDEDBORDER
                int by = GetMetric(33) + GetMetric(92); // SM_CYFRAME + SM_CXPADDEDBORDER
                var p = (NCCALCSIZE_PARAMS)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(NCCALCSIZE_PARAMS));
                if (IsZoomed(Handle))
                {
                    p.rgrc0.Left += bx;
                    p.rgrc0.Right -= bx;
                    p.rgrc0.Top += by;
                    p.rgrc0.Bottom -= by;
                }
                else
                {
                    p.rgrc0.Left += bx;
                    p.rgrc0.Right -= bx;
                    p.rgrc0.Bottom -= by;
                }
                System.Runtime.InteropServices.Marshal.StructureToPtr(p, m.LParam, false);
                m.Result = IntPtr.Zero;
                return;
            }
            if (m.Msg == WM_ACTIVATE) ExtendDwmFrame();
            // Vừa thu về (từ phóng to hoặc thu nhỏ): WinForms tính lại cỡ theo khung chuẩn có thanh tiêu đề, trong khi app đã bỏ thanh đó,
            // nên mỗi lần thu về cửa sổ cao thêm một thanh tiêu đề. Giữ đúng chỗ và cỡ Windows vừa trả lại.
            if (m.Msg == WM_WINDOWPOSCHANGED)
            {
                bool plain = !IsZoomed(Handle) && !IsIconic(Handle), restored = plain && !wasPlain;
                wasPlain = plain;
                RECT was, now;
                if (restored && GetWindowRect(Handle, out was))
                {
                    base.WndProc(ref m);
                    if (GetWindowRect(Handle, out now) && !now.Equals(was))
                        SetWindowPos(Handle, IntPtr.Zero, was.Left, was.Top, was.Right - was.Left, was.Bottom - was.Top, 0x0004 | 0x0010); // NOZORDER | NOACTIVATE
                    return;
                }
            }
            base.WndProc(ref m);
        }

        // Let the current document offer Save / Discard / Cancel before WebView2 is disposed.
        protected override async void OnFormClosing(FormClosingEventArgs e)
        {
            if (allowClose || !appReady || web.CoreWebView2 == null || e.CloseReason != CloseReason.UserClosing)
            {
                base.OnFormClosing(e);
                return;
            }
            e.Cancel = true;
            if (checkingClose) return;
            checkingClose = true;
            try
            {
                var result = await web.CoreWebView2.ExecuteScriptAsync("window.greenLightCheckClose?.() === true");
                if (result == "true") return;
            }
            catch { /* The page may already have closed. */ }
            finally { checkingClose = false; }
            if (!IsDisposed && IsHandleCreated)
            {
                allowClose = true;
                BeginInvoke(new Action(Close));
            }
        }

        /// <param name="take">Cửa sổ mở ra để nhận một thẻ kéo từ cửa sổ khác (rỗng: cửa sổ thường)</param>
        /// <param name="place">Vị trí và cỡ cửa sổ (rỗng: phóng to như lần đầu mở app)</param>
        MainForm(System.Collections.Generic.List<string> files, Transfer take, Rectangle? place)
        {
            pendingFiles = files ?? new System.Collections.Generic.List<string>();
            born = take;
            RegisterWindow();
            server = ReadServer();
            Text = "GreenLight Office";
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            if (place.HasValue)
            {
                StartPosition = FormStartPosition.Manual;
                Bounds = place.Value;
                lastMax = false;
            }
            else
            {
                StartPosition = FormStartPosition.CenterScreen;
                using (var g = CreateGraphics()) { float k = g.DpiX / 96f; Size = new Size((int)(1280 * k), (int)(800 * k)); }
                // CreateGraphics ở trên đã tạo cửa sổ theo cỡ mặc định (nhỏ), nên phải tự đặt lại giữa màn hình theo cỡ vừa đổi
                var wa = Screen.FromHandle(Handle).WorkingArea;
                int w = Math.Min(Width, wa.Width), h = Math.Min(Height, wa.Height);
                Bounds = new Rectangle(wa.X + (wa.Width - w) / 2, wa.Y + (wa.Height - h) / 2, w, h);
                WindowState = FormWindowState.Maximized;
            }
            SizeChanged += (_, __) =>
            {
                if (!appReady || WindowState == FormWindowState.Minimized) return;
                bool max = WindowState == FormWindowState.Maximized;
                if (max != lastMax)
                {
                    lastMax = max;
                    Post("{\"type\":\"win-state\",\"maximized\":" + (max ? "true" : "false") + "}");
                }
            };
            BackColor = Color.White;
            web.DefaultBackgroundColor = Color.White;
            Controls.Add(web);
            Load += async (s, e) =>
            {
                try
                {
                    await web.EnsureCoreWebView2Async(await SharedEnvironment());
                }
                catch (WebView2RuntimeNotFoundException)
                {
                    sharedEnv = null;
                    if (await PromptInstallWebView2())
                    {
                        try
                        {
                            await web.EnsureCoreWebView2Async(await SharedEnvironment());
                        }
                        catch { Close(); return; }
                    }
                    else
                    {
                        Close();
                        return;
                    }
                }
                var core = web.CoreWebView2;
                // Cho giao diện biết đang chạy trong app máy tính và phiên bản nào (để nhận cập nhật)
                core.Settings.UserAgent += $" GreenLightOffice/{AppVersion}";
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsZoomControlEnabled = true;
                RoutePrintMenu(core);
                // Giao diện cài sẵn: phục vụ thư mục "web" qua địa chỉ ảo http://greenlight.app/
                isLocal = File.Exists(Path.Combine(webDir, "index.html"));
                var localPrefix = $"http://{LocalFileHost}/";
                core.AddWebResourceRequestedFilter(localPrefix + "*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += (_, a) =>
                {
                    if (!a.Request.Uri.StartsWith(localPrefix, StringComparison.OrdinalIgnoreCase)) return;
                    var token = Uri.UnescapeDataString(a.Request.Uri.Substring(localPrefix.Length));
                    // Nội dung của thẻ đang chuyển giữa hai cửa sổ (Windows.cs)
                    if (token.StartsWith("tab/", StringComparison.Ordinal)) { ServeTab(core, a, token.Substring(4)); return; }
                    if (!localFiles.TryRemove(token, out var path) || !File.Exists(path))
                    {
                        a.Response = core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "Access-Control-Allow-Origin: *");
                        return;
                    }
                    // Đọc tệp ở luồng nền: tệp trên ổ mạng, USB có thể đọc lâu, đọc ngay ở đây thì cửa sổ đứng hình
                    var deferral = a.GetDeferral();
                    System.Threading.Tasks.Task.Run(() =>
                    {
                        Stream body = null;
                        try
                        {
                            body = new FileInfo(path).Length <= 64L * 1024 * 1024 ? (Stream)new MemoryStream(ReadSharedBytes(path))
                                : new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                        }
                        catch { }
                        try
                        {
                            BeginInvoke((Action)(() =>
                            {
                                try
                                {
                                    a.Response = body != null
                                        ? core.Environment.CreateWebResourceResponse(body, 200, "OK", "Content-Type: application/octet-stream\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *")
                                        : core.Environment.CreateWebResourceResponse(null, 500, "Error", "Access-Control-Allow-Origin: *");
                                }
                                catch { }
                                try { deferral.Complete(); } catch { }
                            }));
                        }
                        catch { /* cửa sổ đã đóng */ }
                    });
                };
                if (isLocal)
                {
                    core.SetVirtualHostNameToFolderMapping(AppHost, webDir, CoreWebView2HostResourceAccessKind.Allow);
                    home = $"http://{AppHost}/index.html";
                }
                else home = server;
                // Lõi ONLYOFFICE cài kèm (thư mục "onlyoffice" cạnh app). Chỉ bật khi giao diện cũng chạy từ máy (cùng http://),
                // còn giao diện tải từ máy chủ https thì khung http bị chặn nên app dùng trình soạn cũ.
                var ooScript = "";
                if (isLocal)
                {
                    try
                    {
                        if (!onlyofficeTried)
                        {
                            onlyofficeTried = true;
                            var fresh = new OnlyOfficeEngine(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "onlyoffice"), Path.Combine(dataDir, "onlyoffice"), OnlyOfficeLog);
                            if (fresh.Available)
                            {
                                onlyoffice = fresh;
                                // Dọn thư mục làm việc cũ và lập danh sách phông ở luồng nền (lần đầu mất vài giây)
                                System.Threading.ThreadPool.QueueUserWorkItem(state => fresh.WarmUp());
                            }
                        }
                        var engine = onlyoffice;
                        if (engine != null)
                        {
                            var ooPrefix = $"http://{OnlyOfficeHost}/";
                            // Kèm cả yêu cầu từ khung khác tiến trình và worker (WebView2 đời cũ chưa có thì dùng bộ lọc thường)
                            try { core.AddWebResourceRequestedFilter(ooPrefix + "*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All); }
                            catch { core.AddWebResourceRequestedFilter(ooPrefix + "*", CoreWebView2WebResourceContext.All); }
                            core.WebResourceRequested += (_, a) =>
                            {
                                if (a.Request.Uri.StartsWith(ooPrefix, StringComparison.OrdinalIgnoreCase)) ServeOnlyOffice(core, a, ooPrefix);
                            };
                            ooScript = $" window.__GL_ONLYOFFICE__ = {JsonString(ooPrefix + "onlyoffice/")};";
                        }
                    }
                    catch (Exception ex) { ooScript = ""; OnlyOfficeLog("Không khởi động được lõi ONLYOFFICE: " + ex.Message); }
                }
                // __GL_WINDOWS__ = 1: kéo thẻ ra thành cửa sổ riêng được (cần giao diện cài sẵn trên máy: nội dung thẻ đi qua địa chỉ ảo http).
                // __GL_MAXIMIZED__: cửa sổ đang phóng to hay không, để nút phóng to / thu về hiện đúng ngay từ đầu.
                var winScript = (isLocal ? " window.__GL_WINDOWS__ = 1;" : "") + " window.__GL_MAXIMIZED__ = " + (WindowState == FormWindowState.Maximized ? "true" : "false") + ";";
                // __GL_DIRECT_PDF__ = 1: có bộ in nét (PdfiumPrint.cs, giao diện cài sẵn trên máy + GLPdfium.dll cạnh app)
                var directPdf = isLocal && PdfiumPrint.Available ? 1 : 0;
                await core.AddScriptToExecuteOnDocumentCreatedAsync($"window.__GL_SERVER__ = {JsonString(server)}; window.__GL_DESKTOP__ = {JsonString(AppVersion)}; window.__GL_CUSTOM_FRAME__ = true; window.__GL_DISK__ = 2; window.__GL_CLIP__ = 1; window.__GL_DIRECT_PDF__ = {directPdf}; window.__GL_RAM_GB__ = {SysInfo.TotalMemoryGb()};{winScript}{ooScript}");
                core.DocumentTitleChanged += (_, __) => Text = core.DocumentTitle;
                core.ContainsFullScreenElementChanged += (_, __) => SetFullScreen(core.ContainsFullScreenElement);
                // Liên kết ra ngoài (trang khác máy chủ) mở bằng trình duyệt mặc định
                core.NewWindowRequested += (_, a) => { a.Handled = true; OpenExternal(a.Uri); };
                core.NavigationStarting += (_, a) =>
                {
                    // So đúng nguồn (giao thức, tên máy, cổng): so phần đầu chuỗi thì địa chỉ giả kiểu https://office.greenlight.com.vn.xxx cũng lọt
                    if (!SameOrigin(a.Uri, server) && !SameOrigin(a.Uri, $"http://{AppHost}/")
                        && !a.Uri.StartsWith("data:") && !a.Uri.StartsWith("about:"))
                    { a.Cancel = true; OpenExternal(a.Uri); }
                };
                core.NavigationCompleted += (_, a) => { if (!a.IsSuccess && a.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) ShowOffline(); };
                core.WebMessageReceived += (_, a) =>
                {
                    string msg;
                    try { msg = a.TryGetWebMessageAsString(); } catch { return; }
                    if (msg == "retry") { core.Navigate(home); return; }
                    // Các lệnh dưới đây lưu tệp, in, ký số, cài cập nhật...: chỉ nhận từ đúng giao diện của app
                    if (!SameOrigin(a.Source, home)) return;
                    if (Field(msg, "type") == "app-ready")
                    {
                        bool reloaded = appReady;
                        appReady = true;
                        lastMax = WindowState == FormWindowState.Maximized;
                        Post("{\"type\":\"win-state\",\"maximized\":" + (lastMax ? "true" : "false") + "}");
                        OnAppReady(reloaded);
                        FlushFiles();
                    }
                    // Nhiều cửa sổ, kéo thẻ giữa các cửa sổ (Windows.cs)
                    else if (OnWindowMessage(Field(msg, "type"), msg)) { }
                    else if (Field(msg, "type") == "win-drag")
                    {
                        ReleaseCapture();
                        SendMessage(Handle, 0x00A1, (IntPtr)2, IntPtr.Zero);
                    }
                    else if (Field(msg, "type") == "win-resize-top")
                    {
                        if (WindowState == FormWindowState.Normal)
                        {
                            ReleaseCapture();
                            SendMessage(Handle, 0x00A1, (IntPtr)12, IntPtr.Zero);
                        }
                    }
                    else if (Field(msg, "type") == "win-minimize") WindowState = FormWindowState.Minimized;
                    else if (Field(msg, "type") == "win-maximize") WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
                    else if (Field(msg, "type") == "win-close") Close();
                    // Giao diện đã hỏi lưu xong từng tệp: đóng hẳn
                    else if (Field(msg, "type") == "win-close-now") { allowClose = true; Close(); }
                    // Trang chủ: phần cứng của chính máy này (CPU, RAM, ổ đĩa, mạng), đọc ở luồng nền
                    else if (Field(msg, "type") == "sys-info")
                    {
                        string id = Regex.Replace(Field(msg, "id"), "[^\\w-]", "");
                        System.Threading.Tasks.Task.Run(() =>
                        {
                            string data;
                            try { data = SysInfo.Read(); } catch (Exception ex) { data = "{\"error\":" + JsonString(ex.Message) + "}"; }
                            Post("{\"type\":\"sys-info\",\"id\":\"" + id + "\",\"data\":" + data + "}");
                        });
                    }
                    else if (Field(msg, "type") == "disk-save") DiskSave(Field(msg, "id"), From64(Field(msg, "path64")), From64(Field(msg, "name64")), Field(msg, "dialog") == "1", Field(msg, "data"));
                    else if (Field(msg, "type") == "disk-pick") DiskPick(Field(msg, "id"), From64(Field(msg, "path64")), From64(Field(msg, "name64")));
                    else if (Field(msg, "type") == "disk-open-dialog") OpenDialog();
                    else if (Field(msg, "type") == "disk-open-path") OpenPath(Field(msg, "id"), From64(Field(msg, "path64")));
                    else if (Field(msg, "type") == "autosave-write") AutosaveWrite(Field(msg, "id"), Field(msg, "key"), From64(Field(msg, "name64")), Field(msg, "data"));
                    else if (Field(msg, "type") == "autosave-clear") AutosaveClear(Field(msg, "key"));
                    else if (Field(msg, "type") == "autosave-list") AutosaveList(Field(msg, "id"));
                    else if (Field(msg, "type") == "autosave-read") AutosaveRead(Field(msg, "id"), From64(Field(msg, "name64")));
                    else if (Field(msg, "type") == "autosave-folder") { try { Directory.CreateDirectory(AutosaveDir); System.Diagnostics.Process.Start("explorer.exe", "\"" + AutosaveDir + "\""); } catch { } }
                    else if (Field(msg, "type") == "install-update") InstallUpdate(Field(msg, "url"), Field(msg, "sha256"), Field(msg, "version"));
                    else if (Field(msg, "type") == "print-pdf") PrintPdf(Field(msg, "id"), Number(msg, "width"), Number(msg, "height"));
                    else if (Field(msg, "type") == "printers-list") ListPrinters(Field(msg, "id"));
                    else if (Field(msg, "type") == "printer-default") SetDefault(Field(msg, "id"), From64(Field(msg, "name64")));
                    else if (Field(msg, "type") == "printer-find") FindPrinters(Field(msg, "id"));
                    else if (Field(msg, "type") == "print-pages") PrintPages(Field(msg, "id"), From64(Field(msg, "name64")), (int)Number(msg, "copies"), Number(msg, "width"), Number(msg, "height"),
                        Field(msg, "duplex"), Field(msg, "collate") != "no", (int)Number(msg, "perSheet"));
                    // In nét: tên lệnh mới, không trùng lệnh cũ nào (1.4.38 từng đặt trùng "print-pdf" của Xuất PDF làm treo In)
                    else if (Field(msg, "type") == "direct-pdf-v1") DirectPdf(msg, a.Source);
                    else if (Field(msg, "type") == "printer-props") PrinterProps(Field(msg, "id"), From64(Field(msg, "name64")));
                    else if (Field(msg, "type") == "clip-read") ClipReadKey(Field(msg, "id"));
                    else if (Field(msg, "type") == "share-file") ShareFile(Field(msg, "id"), Field(msg, "app"), Field(msg, "name"), Field(msg, "data"));
                    else if (Field(msg, "type") == "sign-list-certs") ListCertificates(Field(msg, "id"));
                    else if (Field(msg, "type") == "sign-data") SignData(Field(msg, "id"), Field(msg, "thumb"), Field(msg, "data"), Field(msg, "pin"));
                    else if (Field(msg, "type") == "sign-verify") VerifySignature(Field(msg, "id"), Field(msg, "data"), Field(msg, "cms"));
                };
                // Cửa sổ mở ra để nhận một thẻ: ghi mã và tên thẻ vào địa chỉ, trang hiện thẻ chờ ngay từ khung hình đầu
                core.Navigate(born != null && isLocal ? home + "#gl-take=" + born.Ref + "&n=" + Uri.EscapeDataString(born.Name ?? "") : home);
            };
        }

        /// <summary>Hai địa chỉ cùng nguồn: giao thức, tên máy và cổng giống hệt nhau.</summary>
        static bool SameOrigin(string a, string b)
        {
            Uri x, y;
            return Uri.TryCreate(a, UriKind.Absolute, out x) && Uri.TryCreate(b, UriKind.Absolute, out y)
                && x.Scheme == y.Scheme && string.Equals(x.Host, y.Host, StringComparison.OrdinalIgnoreCase) && x.Port == y.Port;
        }

        /// <summary>Trả lời một yêu cầu của khung ONLYOFFICE (tệp của trình soạn, mở / lưu / xuất tài liệu bằng x2t).
        /// Sự kiện tới ở luồng giao diện: đọc thân yêu cầu tại đây, phần nặng chạy ở luồng nền rồi quay lại trả lời.</summary>
        void ServeOnlyOffice(CoreWebView2 core, CoreWebView2WebResourceRequestedEventArgs a, string prefix)
        {
            const string cors = "Access-Control-Allow-Origin: *";
            var engine = onlyoffice;
            string rest = a.Request.Uri.Substring(prefix.Length);
            if (engine == null || !rest.StartsWith("onlyoffice/", StringComparison.Ordinal))
            {
                a.Response = core.Environment.CreateWebResourceResponse(null, 404, "Not Found", cors);
                return;
            }
            string rel = rest.Substring("onlyoffice/".Length);
            string method = a.Request.Method ?? "GET";
            string contentType = "";
            try { if (a.Request.Headers.Contains("Content-Type")) contentType = a.Request.Headers.GetHeader("Content-Type"); } catch { }
            byte[] body = null;
            try
            {
                var content = a.Request.Content;
                if (content != null) using (var ms = new MemoryStream()) { content.CopyTo(ms); body = ms.ToArray(); }
            }
            catch (Exception ex) { OnlyOfficeLog("Không đọc được thân yêu cầu " + rel + ": " + ex.Message); }
            var deferral = a.GetDeferral();
            System.Threading.Tasks.Task.Run(() =>
            {
                int status = 500;
                string headers = cors;
                MemoryStream data = null;
                try
                {
                    var r = engine.Handle(method, rel, contentType, body);
                    status = r.Status;
                    // Chép vào bộ nhớ rồi đóng tệp ngay: WebView2 không tự đóng luồng tệp, để mở thì không xoá được thư mục làm việc
                    if (r.Body != null)
                    {
                        using (r.Body)
                        {
                            if (method != "HEAD" && status != 204) { data = new MemoryStream(); r.Body.CopyTo(data); data.Position = 0; }
                        }
                    }
                    var sb = new System.Text.StringBuilder("Content-Type: ").Append(r.ContentType);
                    foreach (var h in r.Headers) sb.Append("\r\n").Append(h.Key).Append(": ").Append(h.Value);
                    headers = sb.ToString();
                }
                catch (Exception ex) { status = 500; data = null; headers = cors; OnlyOfficeLog("Lỗi khi trả lời " + rel + ": " + ex.Message); }
                try
                {
                    BeginInvoke((Action)(() =>
                    {
                        try { a.Response = core.Environment.CreateWebResourceResponse(data != null && data.Length > 0 ? data : null, status, OnlyOfficeEngine.Reason(status), headers); }
                        catch (Exception ex) { OnlyOfficeLog("Không gửi được trả lời " + rel + ": " + ex.Message); }
                        try { deferral.Complete(); } catch { }
                    }));
                }
                catch { /* cửa sổ đã đóng */ }
            });
        }

        static readonly object ooLogLock = new object();
        /// <summary>Nhật ký của lõi ONLYOFFICE: %LOCALAPPDATA%\GreenLightOffice\onlyoffice\engine.log (tự cắt khi quá 1 MB).</summary>
        static void OnlyOfficeLog(string message)
        {
            try
            {
                var dir = Path.Combine(dataDir, "onlyoffice");
                var file = Path.Combine(dir, "engine.log");
                lock (ooLogLock)
                {
                    Directory.CreateDirectory(dir);
                    try { if (new FileInfo(file).Exists && new FileInfo(file).Length > 1024 * 1024) File.Delete(file); } catch { }
                    File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + message + Environment.NewLine, System.Text.Encoding.UTF8);
                }
            }
            catch { }
        }

        static byte[] ReadSharedBytes(string path)
        {
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var ms = new MemoryStream())
            {
                fs.CopyTo(ms);
                return ms.ToArray();
            }
        }

        /// <summary>Gửi các tệp chờ mở sang giao diện (mở thành thẻ, như bấm Mở)</summary>
        void FlushFiles()
        {
            if (!appReady || web.CoreWebView2 == null) return;
            // Tệp đang mở sẵn ở cửa sổ khác thì chuyển sang cửa sổ đó (Windows.cs)
            RouteOpenFiles();
            foreach (var f in pendingFiles.ToArray())
            {
                try
                {
                    var fi = new FileInfo(f);
                    allowedPaths.Add(f); RememberHost(f);
                    if (fi.Length > 300L * 1024 * 1024) { MessageBox.Show(this, "Tệp quá lớn để mở: " + fi.Name, "GreenLight Office"); continue; }
                    // Tệp từ 2 MB: giao diện tải thẳng nội dung. Gửi kèm trong tin nhắn (base64) phải mã hoá, chép rồi giải mã lại, chậm và tốn bộ nhớ
                    if (isLocal && fi.Length > 2L * 1024 * 1024)
                    {
                        var token = Guid.NewGuid().ToString("N");
                        localFiles[token] = f;
                        var url = $"http://{LocalFileHost}/{token}";
                        web.CoreWebView2.PostWebMessageAsJson("{\"type\":\"open-file-ref\",\"name\":" + JsonString(fi.Name) + ",\"path\":" + JsonString(f) + ",\"token\":" + JsonString(token) + ",\"url\":" + JsonString(url) + "}");
                    }
                    else
                    {
                        var filePath = f;
                        var fileName = fi.Name;
                        // Báo giao diện ngay để thẻ tài liệu và thanh tiến trình hiện trước khi đọc xong tệp (tệp trên ổ mạng / USB có thể đọc lâu)
                        var openRef = Guid.NewGuid().ToString("N");
                        web.CoreWebView2.PostWebMessageAsJson("{\"type\":\"open-file-start\",\"name\":" + JsonString(fileName) + ",\"path\":" + JsonString(filePath) + ",\"ref\":\"" + openRef + "\"}");
                        System.Threading.Tasks.Task.Run(() =>
                        {
                            try
                            {
                                var data = Convert.ToBase64String(ReadSharedBytes(filePath));
                                Post("{\"type\":\"open-file\",\"name\":" + JsonString(fileName) + ",\"path\":" + JsonString(filePath) + ",\"ref\":\"" + openRef + "\",\"data\":\"" + data + "\"}");
                            }
                            catch (Exception ex)
                            {
                                Post("{\"type\":\"open-file-fail\",\"ref\":\"" + openRef + "\",\"error\":" + JsonString(ex.Message) + "}");
                                BeginInvoke((Action)(() => MessageBox.Show(this, "Không mở được tệp:\n" + filePath + "\n\n" + ex.Message, "GreenLight Office")));
                            }
                        });
                    }
                }
                catch (Exception ex) { MessageBox.Show(this, "Không mở được tệp:\n" + f + "\n\n" + ex.Message, "GreenLight Office"); }
            }
            pendingFiles.Clear();
        }

        static string AppVersion
        {
            get { var v = typeof(MainForm).Assembly.GetName().Version; return $"{v.Major}.{v.Minor}.{v.Build}"; }
        }

        static string JsonString(string s)
        {
            var sb = new System.Text.StringBuilder("\"");
            foreach (var ch in s ?? "")
                if (ch == '"' || ch == '\\') sb.Append('\\').Append(ch);
                else if (ch < ' ') sb.Append("\\u").Append(((int)ch).ToString("x4"));
                else sb.Append(ch);
            return sb.Append('"').ToString();
        }

        static double Number(string json, string name)
        {
            var m = Regex.Match(json ?? "", "\"" + name + "\"\\s*:\\s*([0-9.]+)");
            return m.Success && double.TryParse(m.Groups[1].Value, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v) ? v : 0;
        }

        /// <summary>Menu chuột phải mặc định của WebView2 có mục "In": nó mở hộp thoại in của trình duyệt và in chính giao diện app.
        /// Giữ nguyên chỗ và tên mục đó nhưng đổi thành lệnh của app: giao diện nhận "print-request" rồi mở trang In (Tệp > In)
        /// của tài liệu đang xem, như khi bấm Ctrl+P. Không có tài liệu để in thì không làm gì.</summary>
        void RoutePrintMenu(CoreWebView2 core)
        {
            core.ContextMenuRequested += (_, e) =>
            {
                try
                {
                    var items = e.MenuItems;
                    for (int i = 0; i < items.Count; i++)
                    {
                        if (items[i].Name != "print") continue;
                        var own = core.Environment.CreateContextMenuItem(items[i].Label, null, CoreWebView2ContextMenuItemKind.Command);
                        own.CustomItemSelected += (s2, e2) => Post("{\"type\":\"print-request\"}");
                        items.RemoveAt(i);
                        items.Insert(i, own);
                    }
                }
                catch { /* không đổi được thì bỏ hẳn mục In của trình duyệt, không để nó mở hộp thoại in của hệ thống */
                    try { for (int i = e.MenuItems.Count - 1; i >= 0; i--) if (e.MenuItems[i].Name == "print") e.MenuItems.RemoveAt(i); } catch { }
                }
            };
        }

        /// <summary>Xuất PDF từ trang đang hiển thị (giao diện đã dựng sẵn các trang in), trả về dạng base64.</summary>
        async void PrintPdf(string id, double widthIn, double heightIn)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            try
            {
                var core = web.CoreWebView2;
                var ps = core.Environment.CreatePrintSettings();
                ps.ShouldPrintBackgrounds = true;
                ps.ShouldPrintHeaderAndFooter = false;
                ps.MarginTop = ps.MarginBottom = ps.MarginLeft = ps.MarginRight = 0;
                if (widthIn > 1 && heightIn > 1) { ps.PageWidth = widthIn; ps.PageHeight = heightIn; }
                ps.Orientation = CoreWebView2PrintOrientation.Portrait;
                using (var stream = await core.PrintToPdfStreamAsync(ps))
                using (var ms = new MemoryStream())
                {
                    await stream.CopyToAsync(ms);
                    Post("{\"type\":\"pdf-result\",\"id\":\"" + id + "\",\"data\":\"" + Convert.ToBase64String(ms.ToArray()) + "\"}");
                }
            }
            catch (Exception ex)
            {
                Post("{\"type\":\"pdf-result\",\"id\":\"" + id + "\",\"error\":\"" + ex.Message.Replace("\\", "/").Replace("\"", "'") + "\"}");
            }
        }

        /* ---------------- Máy in ---------------- */
        static string From64(string b64) { try { return System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(b64 ?? "")); } catch { return ""; } }

        [System.Runtime.InteropServices.DllImport("winspool.drv", CharSet = System.Runtime.InteropServices.CharSet.Unicode, SetLastError = true)]
        static extern bool SetDefaultPrinter(string name);

        static System.Collections.Generic.List<string> Installed()
        {
            var l = new System.Collections.Generic.List<string>();
            foreach (string n in System.Drawing.Printing.PrinterSettings.InstalledPrinters) l.Add(n);
            return l;
        }

        /// <summary>Danh sách máy in đã cài trên máy (cả máy in mạng đã thêm) và máy in mặc định.</summary>
        void ListPrinters(string id)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            System.Threading.Tasks.Task.Run(() =>
            {
                try
                {
                    var def = new System.Drawing.Printing.PrinterSettings().PrinterName;
                    var names = Installed();
                    // Máy in mạng đang tắt / mất kết nối có thể làm WMI và việc đọc khổ giấy treo rất lâu (app báo "Timeout",
                    // không thấy máy in nào). Đọc song song, chờ tối đa 6 giây; máy nào chưa xong thì vẫn liệt kê, chỉ thiếu chi tiết.
                    var stTask = System.Threading.Tasks.Task.Run(() => PrinterStates());
                    var details = new System.Threading.Tasks.Task<string>[names.Count];
                    for (int i = 0; i < names.Count; i++) { var n = names[i]; details[i] = System.Threading.Tasks.Task.Run(() => PrinterDetail(n)); }
                    try { System.Threading.Tasks.Task.WaitAll(details, 6000); } catch { }
                    var st = stTask.Wait(3000) ? stTask.Result : new System.Collections.Generic.Dictionary<string, string>();
                    var items = new System.Collections.Generic.List<string>();
                    for (int i = 0; i < names.Count; i++)
                    {
                        var n = names[i];
                        string s; st.TryGetValue(n, out s);
                        var extra = details[i].Status == System.Threading.Tasks.TaskStatus.RanToCompletion ? details[i].Result : ",\"duplex\":false";
                        items.Add("{\"name\":" + JsonString(n) + ",\"isDefault\":" + (n == def ? "true" : "false") + ",\"network\":" + (n.StartsWith(@"\\") ? "true" : "false")
                            + ",\"status\":" + JsonString(s ?? "") + extra + "}");
                    }
                    Post("{\"type\":\"printers-result\",\"id\":\"" + id + "\",\"printers\":[" + string.Join(",", items) + "]}");
                }
                catch (Exception ex) { Post("{\"type\":\"printers-result\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
            });
        }

        /// <summary>Hai mặt, độ phân giải và khổ giấy (mm) của một máy in, dạng đoạn JSON bắt đầu bằng dấu phẩy</summary>
        static string PrinterDetail(string n)
        {
            bool duplex = false;
            int dpi = 0;
            string paper = "", sizes = "";
            try
            {
                var pst = new System.Drawing.Printing.PrinterSettings { PrinterName = n };
                duplex = pst.CanDuplex;
                // Độ phân giải mặc định (dpi): app dựng ảnh trang đúng độ phân giải này để chữ in ra không bị mờ
                try { var res = pst.DefaultPageSettings.PrinterResolution; if (res != null && res.X > 0) dpi = res.X; } catch { }
                // Khổ giấy (mm): để app co bản in vừa giấy khi máy in không có khổ của tài liệu (vd. văn bản Letter, máy in A4)
                Func<System.Drawing.Printing.PaperSize, string> mm = ps2 => "[" + Math.Round(ps2.Width * 0.254) + "," + Math.Round(ps2.Height * 0.254) + "]";
                var dp = pst.DefaultPageSettings.PaperSize;
                if (dp != null && dp.Width > 0 && dp.Height > 0) paper = mm(dp);
                var l = new System.Collections.Generic.List<string>();
                foreach (System.Drawing.Printing.PaperSize z in pst.PaperSizes)
                    if (z.Width > 0 && z.Height > 0 && l.Count < 80) { var v = mm(z); if (!l.Contains(v)) l.Add(v); }
                sizes = string.Join(",", l);
            }
            catch { }
            return ",\"duplex\":" + (duplex ? "true" : "false") + (dpi > 0 ? ",\"dpi\":" + dpi : "")
                + (paper != "" ? ",\"paper\":" + paper : "") + (sizes != "" ? ",\"sizes\":[" + sizes + "]" : "");
        }

        /// <summary>Trạng thái từng máy in (WMI): ready / offline / busy / error / paper</summary>
        static System.Collections.Generic.Dictionary<string, string> PrinterStates()
        {
            var d = new System.Collections.Generic.Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                using (var q = new System.Management.ManagementObjectSearcher("SELECT Name, WorkOffline, PrinterStatus, DetectedErrorState FROM Win32_Printer"))
                    foreach (System.Management.ManagementObject o in q.Get())
                    {
                        var name = o["Name"] as string; if (name == null) continue;
                        bool off = o["WorkOffline"] is bool b && b;
                        int ps = Convert.ToInt32(o["PrinterStatus"] ?? 0), err = Convert.ToInt32(o["DetectedErrorState"] ?? 0);
                        d[name] = off || ps == 7 ? "offline" : err == 4 || err == 5 ? "paper" : err == 9 || err == 6 || err == 8 || err == 10 || err == 11 ? "error" : ps == 4 || ps == 5 ? "busy" : "ready";
                    }
            }
            catch { }
            return d;
        }

        /// <summary>Mở hộp thoại Tuỳ chọn in (Printing Preferences) của trình điều khiển máy in.</summary>
        void PrinterProps(string id, string name)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            try
            {
                if (!Installed().Contains(name)) throw new Exception("Printer not found");
                var p = new Process { StartInfo = new ProcessStartInfo("rundll32.exe", "printui.dll,PrintUIEntry /e /n \"" + name.Replace("\"", "") + "\"") { UseShellExecute = false }, EnableRaisingEvents = true };
                p.Exited += (_, __) => Post("{\"type\":\"printer-done\",\"id\":\"" + id + "\"}");
                p.Start();
            }
            catch (Exception ex) { Post("{\"type\":\"printer-done\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
        }

        /// <summary>Đặt máy in mặc định của Windows (chỉ cho máy in đã cài).</summary>
        void SetDefault(string id, string name)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            string error = null;
            if (!Installed().Contains(name)) error = "Printer not found";
            else if (!SetDefaultPrinter(name)) error = new System.ComponentModel.Win32Exception().Message;
            Post("{\"type\":\"printer-done\",\"id\":\"" + id + "\"" + (error != null ? ",\"error\":" + JsonString(error) : "") + "}");
        }

        /// <summary>Tìm máy in trong mạng: mở trình "Thêm máy in" của Windows (tự quét máy in mạng/Wi-Fi/WSD); xong thì báo để tải lại danh sách.</summary>
        void FindPrinters(string id)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            try
            {
                var p = new Process { StartInfo = new ProcessStartInfo("rundll32.exe", "printui.dll,PrintUIEntry /il") { UseShellExecute = false }, EnableRaisingEvents = true };
                p.Exited += (_, __) => Post("{\"type\":\"printer-done\",\"id\":\"" + id + "\"}");
                p.Start();
            }
            catch (Exception ex) { Post("{\"type\":\"printer-done\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
        }

        /// <summary>In thẳng các trang đang dựng sẵn (#gl-print) ra máy in đã chọn, không qua hộp thoại.</summary>
        /// <summary>Thiết lập in cho print-pages</summary>
        CoreWebView2PrintSettings MakePrintSettings(CoreWebView2Environment env, string printer, int copies, double widthIn, double heightIn, string duplex, bool collate, int perSheet)
        {
            var ps = env.CreatePrintSettings();
            ps.PrinterName = printer;
            ps.Copies = Math.Max(1, Math.Min(99, copies));
            ps.Collation = collate ? CoreWebView2PrintCollation.Collated : CoreWebView2PrintCollation.Uncollated;
            ps.Duplex = duplex == "long" ? CoreWebView2PrintDuplex.TwoSidedLongEdge : duplex == "short" ? CoreWebView2PrintDuplex.TwoSidedShortEdge
                : duplex == "one" ? CoreWebView2PrintDuplex.OneSided : CoreWebView2PrintDuplex.Default;
            if (perSheet == 2 || perSheet == 4 || perSheet == 6 || perSheet == 9 || perSheet == 16) ps.PagesPerSide = perSheet;
            ps.ShouldPrintBackgrounds = true;
            ps.ShouldPrintHeaderAndFooter = false;
            ps.MarginTop = ps.MarginBottom = ps.MarginLeft = ps.MarginRight = 0;
            if (widthIn > 1 && heightIn > 1)
            {
                // Trang ngang: báo hướng Ngang để máy in xoay giấy đúng
                if (widthIn > heightIn) { ps.Orientation = CoreWebView2PrintOrientation.Landscape; ps.PageWidth = heightIn; ps.PageHeight = widthIn; }
                else { ps.Orientation = CoreWebView2PrintOrientation.Portrait; ps.PageWidth = widthIn; ps.PageHeight = heightIn; }
            }
            return ps;
        }

        static string PrintStatusError(CoreWebView2PrintStatus st) =>
            st == CoreWebView2PrintStatus.Succeeded ? null : st == CoreWebView2PrintStatus.PrinterUnavailable ? "Printer is not available (offline or out of paper?)" : "Print failed";

        async void PrintPages(string id, string printer, int copies, double widthIn, double heightIn, string duplex, bool collate, int perSheet)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            try
            {
                if (!Installed().Contains(printer)) throw new Exception("Printer not found: " + printer);
                var core = web.CoreWebView2;
                var st = await core.PrintAsync(MakePrintSettings(core.Environment, printer, copies, widthIn, heightIn, duplex, collate, perSheet));
                var err = PrintStatusError(st);
                Post("{\"type\":\"printer-done\",\"id\":\"" + id + "\"" + (err == null ? "" : ",\"error\":" + JsonString(err)) + "}");
            }
            catch (Exception ex) { Post("{\"type\":\"printer-done\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
        }

        // Chung cho mọi cửa sổ: mỗi lúc chỉ một lệnh in nét (dùng chung thư mục làm việc)
        static int directBusy;
        /// <summary>In nét: giao diện gửi tệp PDF (base64) + máy in + số bản, hai mặt, xếp bộ, trang; in bằng tiến trình PDFium riêng
        /// (PdfiumPrint.cs). Trả về state = sent / legacy (chưa gửi gì, giao diện in theo cách cũ) / error (không tự in lại).</summary>
        async void DirectPdf(string msg, string source)
        {
            string id = Field(msg, "id");
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            string state = "legacy", reason = null;
            Uri origin;
            bool claimed = false, launched = false;
            try
            {
                if (!isLocal || !PdfiumPrint.Available) reason = "unavailable";
                // Chỉ nhận từ giao diện cài sẵn của app
                else if (!Uri.TryCreate(source, UriKind.Absolute, out origin) || origin.GetLeftPart(UriPartial.Authority) != new Uri(home).GetLeftPart(UriPartial.Authority)) reason = "origin";
                else if (System.Threading.Interlocked.CompareExchange(ref directBusy, 1, 0) != 0) { state = "error"; reason = "busy"; }
                else
                {
                    claimed = true;
                    var job = new PdfiumPrint.Job
                    {
                        Printer = From64(Field(msg, "name64")), Name = From64(Field(msg, "doc64")), Copies = (int)Number(msg, "copies"),
                        Sides = Field(msg, "duplex"), Collate = Field(msg, "collate") != "no", Pages = Field(msg, "pages"),
                    };
                    string data = Field(msg, "data");
                    var work = Path.Combine(dataDir, "print");
                    var run = System.Threading.Tasks.Task.Run(() =>
                    {
                        try { if (!Installed().Contains(job.Printer)) return new PdfiumPrint.Outcome("legacy", "printer"); }
                        catch (Exception ex) { return new PdfiumPrint.Outcome("legacy", "printers: " + ex.Message); }
                        byte[] pdf;
                        try { pdf = Convert.FromBase64String(data); } catch { return new PdfiumPrint.Outcome("legacy", "data"); }
                        return PdfiumPrint.Run(pdf, job, work);
                    });
                    launched = true;
                    // Lệnh này chạy xong hẳn (kể cả khi đã báo giao diện vì quá lâu) mới nhận lệnh in nét tiếp theo
                    var _ = run.ContinueWith(t => System.Threading.Interlocked.Exchange(ref directBusy, 0));
                    // Giao diện chờ tối đa 10 phút: báo trước khi hết giờ, tiến trình in vẫn chạy tiếp (không huỷ, không in lại)
                    if (await System.Threading.Tasks.Task.WhenAny(run, System.Threading.Tasks.Task.Delay(9 * 60 * 1000)) == run)
                    { state = run.Result.State; reason = run.Result.Reason; }
                    else { state = "error"; reason = "slow"; }
                }
            }
            catch (Exception ex) { state = launched ? "error" : "legacy"; reason = ex.Message; }
            finally { if (claimed && !launched) System.Threading.Interlocked.Exchange(ref directBusy, 0); }
            Post("{\"type\":\"direct-pdf-done\",\"id\":\"" + id + "\",\"state\":" + JsonString(state) + (reason == null ? "" : ",\"reason\":" + JsonString(reason)) + "}");
        }

        /// <summary>Chia sẻ nhanh: lưu tệp tạm, chép tệp vào clipboard rồi mở ứng dụng chat (Zalo, Telegram...) để người dùng dán (Ctrl+V).</summary>
        /* ---------------- Lưu tệp xuống máy, mở tệp, tự động lưu ---------------- */

        // Chỉ ghi đè thẳng lên tệp mà người dùng đã mở bằng app hoặc đã chọn trong hộp thoại Lưu; đường dẫn khác luôn hỏi lại.
        // Chung cho mọi cửa sổ: thẻ kéo sang cửa sổ khác vẫn lưu đè được tệp gốc của nó.
        static readonly System.Collections.Generic.HashSet<string> allowedPaths = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
        static string AutosaveDir => Path.Combine(dataDir, "AutoSave");
        static string SafeName(string name)
        {
            name = Regex.Replace(name ?? "", "[\\\\/:*?\"<>|\\x00-\\x1f]", "_").Trim().TrimStart('.');
            return name.Length == 0 ? "GreenLight" : name;
        }
        // Loại tệp app mở và lưu được. Giao diện không được tự ghi đè hay mở loại khác (.exe, .dll, .cmd, .lnk...);
        // muốn lưu tên khác thì luôn qua hộp thoại Lưu của Windows để người dùng thấy.
        static readonly Regex DocumentExt = new Regex(@"^\.(docx|docm|dotx|dotm|doc|dot|rtf|odt|ott|txt|log|md|html?|epub|fb2|xlsx|xlsm|xltx|xltm|xlsb|xls|xlt|ods|csv|tsv|tab|pptx|pptm|ppsx|ppsm|potx|potm|ppt|pps|pot|odp|pdf|png|jpe?g|jfif|gif|bmp|webp|svg|ico|tiff?|avif|heic|heif|zip|rar|7z|tar|gz|tgz|bz2|xz)$", RegexOptions.IgnoreCase);
        static bool IsDocument(string path)
        {
            try
            {
                var full = Path.GetFullPath(path);
                return DocumentExt.IsMatch(Path.GetExtension(full)) && full.IndexOf(':', 2) < 0 // "a.docx:b" là luồng dữ liệu ẩn
                    && !full.StartsWith(Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory), StringComparison.OrdinalIgnoreCase);
            }
            catch { return false; }
        }
        static bool IsId(string id) => Regex.IsMatch(id ?? "", "^[a-z0-9]{1,40}$");

        /// <summary>Ghi qua tệp tạm rồi thay thế, để mất điện giữa chừng không làm hỏng tệp gốc.</summary>
        static void WriteReplace(string path, byte[] bytes)
        {
            var tmp = path + ".~gl" + Guid.NewGuid().ToString("N").Substring(0, 6);
            try
            {
                File.WriteAllBytes(tmp, bytes);
                if (File.Exists(path))
                {
                    try { File.Replace(tmp, path, null, true); }
                    catch (IOException) when (File.Exists(tmp)) { File.Copy(tmp, path, true); File.Delete(tmp); }
                    catch (PlatformNotSupportedException) { File.Copy(tmp, path, true); File.Delete(tmp); }
                }
                else File.Move(tmp, path);
            }
            catch
            {
                try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
                throw;
            }
        }

        /// <summary>Lưu đè lên tệp gốc; chưa có đường dẫn (tệp mới, Lưu Như, đổi định dạng) thì mở hộp thoại Lưu của Windows.</summary>
        /// <summary>Hộp thoại Lưu của Windows, bắt đầu ở thư mục của tệp đang mở. Trả về đường dẫn đã chọn, null khi bấm Hủy.</summary>
        string AskSavePath(string path, string name)
        {
            name = SafeName(name);
            var ext = Path.GetExtension(name);
            using (var dlg = new SaveFileDialog())
            {
                dlg.Title = "Lưu";
                dlg.FileName = name;
                dlg.OverwritePrompt = true;
                dlg.AddExtension = true;
                if (ext.Length > 1)
                {
                    dlg.DefaultExt = ext.Substring(1);
                    dlg.Filter = ext.Substring(1).ToUpperInvariant() + " (*" + ext + ")|*" + ext + "|Tất cả tệp (*.*)|*.*";
                }
                try { var dir = string.IsNullOrEmpty(path) ? null : Path.GetDirectoryName(path); if (dir != null && Directory.Exists(dir)) dlg.InitialDirectory = dir; } catch { }
                if (dlg.ShowDialog(this) != DialogResult.OK) return null;
                allowedPaths.Add(dlg.FileName); RememberHost(dlg.FileName);
                return dlg.FileName;
            }
        }

        void DiskSave(string id, string path, string name, bool dialog, string b64)
        {
            if (!IsId(id)) return;
            try
            {
                if (dialog || string.IsNullOrEmpty(path) || !allowedPaths.Contains(path) || !IsDocument(path))
                {
                    path = AskSavePath(path, name);
                    if (path == null) { Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"canceled\":true}"); return; }
                }
                WriteReplace(path, Convert.FromBase64String(b64 ?? ""));
                Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"path\":" + JsonString(path) + ",\"name\":" + JsonString(Path.GetFileName(path)) + "}");
            }
            catch (Exception ex) { Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
        }

        /// <summary>Lưu Như: chỉ chọn nơi lưu (chưa ghi). Đường dẫn chọn ở đây được phép ghi thẳng bằng disk-save sau đó.</summary>
        void DiskPick(string id, string path, string name)
        {
            if (!IsId(id)) return;
            try
            {
                var picked = AskSavePath(path, name);
                if (picked == null) Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"canceled\":true}");
                else Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"path\":" + JsonString(picked) + ",\"name\":" + JsonString(Path.GetFileName(picked)) + "}");
            }
            catch (Exception ex) { Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
        }

        /// <summary>Hộp thoại Mở của Windows: tệp mở kèm đường dẫn nên Lưu sẽ ghi đè đúng tệp gốc.</summary>
        void OpenDialog()
        {
            using (var dlg = new OpenFileDialog())
            {
                dlg.Title = "Mở";
                dlg.Multiselect = true;
                dlg.Filter = "Tệp hỗ trợ|*.docx;*.docm;*.dotx;*.doc;*.dot;*.rtf;*.odt;*.txt;*.log;*.md;*.xlsx;*.xlsm;*.xlsb;*.xls;*.xlt;*.xltx;*.ods;*.csv;*.tsv;*.pptx;*.ppsx;*.potx;*.ppt;*.pps;*.odp;*.pdf;*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg;*.ico;*.avif;*.zip;*.rar|Tất cả tệp (*.*)|*.*";
                if (dlg.ShowDialog(this) != DialogResult.OK) return;
                foreach (var f in dlg.FileNames) pendingFiles.Add(f);
            }
            FlushFiles();
        }

        // Các máy trong mạng (NAS, máy chủ tệp) mà người dùng đã mở tệp từ đó: mở lại không phải hỏi
        string HostsFile => Path.Combine(dataDir, "network-hosts.txt");
        static string UncHost(string path)
        {
            Uri u;
            return Uri.TryCreate(Path.GetFullPath(path), UriKind.Absolute, out u) && u.IsUnc ? u.Host.ToLowerInvariant() : null;
        }
        bool KnownHost(string path)
        {
            var host = UncHost(path);
            if (host == null) return true; // ổ đĩa trên máy hoặc ổ đã ánh xạ (Z:)
            try { return File.Exists(HostsFile) && Array.IndexOf(File.ReadAllLines(HostsFile), host) >= 0; } catch { return false; }
        }
        void RememberHost(string path)
        {
            try
            {
                if (KnownHost(path)) return;
                Directory.CreateDirectory(dataDir);
                File.AppendAllText(HostsFile, UncHost(path) + Environment.NewLine);
            }
            catch { }
        }

        /// <summary>Mở lại tệp theo đường dẫn đã lưu trong danh sách Gần đây (đọc bản mới nhất trên đĩa).</summary>
        void OpenPath(string id, string path)
        {
            if (!IsId(id)) return;
            var ok = false;
            // Chỉ mở lại loại tệp app hỗ trợ và không nằm trong thư mục cài app. Tệp trên máy khác (\\\\máy\\thư mục) chỉ cần chạm vào là Windows
            // gửi thông tin đăng nhập tới máy đó, nên máy chưa từng dùng (chưa mở tệp nào từ đó) thì hỏi người dùng một lần.
            try
            {
                ok = !string.IsNullOrEmpty(path) && Path.IsPathRooted(path) && IsDocument(path);
                if (ok && !allowedPaths.Contains(path) && !KnownHost(path))
                    ok = MessageBox.Show(this, "Mở tệp trên máy khác trong mạng?\n\n" + path, "GreenLight Office", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
                ok = ok && File.Exists(path);
            }
            catch { ok = false; }
            if (ok) { pendingFiles.Add(Path.GetFullPath(path)); FlushFiles(); }
            Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"ok\":" + (ok ? "true" : "false") + "}");
        }

        /// <summary>Bản tự động lưu: %LOCALAPPDATA%\GreenLightOffice\AutoSave\&lt;khóa&gt;~&lt;tên tệp&gt;. Mỗi tài liệu đang mở giữ một bản.</summary>
        void AutosaveWrite(string id, string key, string name, string b64)
        {
            if (!IsId(id) || !IsId(key)) return;
            string error = null;
            liveKeys[key] = this;
            try
            {
                Directory.CreateDirectory(AutosaveDir);
                var bytes = Convert.FromBase64String(b64 ?? "");
                var target = Path.Combine(AutosaveDir, key + "~" + SafeName(name));
                foreach (var old in Directory.GetFiles(AutosaveDir, key + "~*"))
                    if (!string.Equals(old, target, StringComparison.OrdinalIgnoreCase)) try { File.Delete(old); } catch { }
                WriteReplace(target, bytes);
            }
            catch (Exception ex) { error = ex.Message; }
            Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\"" + (error == null ? "" : ",\"error\":" + JsonString(error)) + "}");
        }

        void AutosaveClear(string key)
        {
            if (!IsId(key)) return;
            liveKeys.Remove(key);
            try { foreach (var f in Directory.GetFiles(AutosaveDir, key + "~*")) try { File.Delete(f); } catch { } } catch { }
        }

        /// <summary>Các bản tự động lưu còn sót (app bị tắt đột ngột). Bản cũ hơn 30 ngày được dọn.</summary>
        void AutosaveList(string id)
        {
            if (!IsId(id)) return;
            var sb = new System.Text.StringBuilder("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"files\":[");
            try
            {
                var first = true;
                if (Directory.Exists(AutosaveDir))
                    foreach (var fi in new DirectoryInfo(AutosaveDir).GetFiles())
                    {
                        var cut = fi.Name.IndexOf('~');
                        if (cut < 1 || fi.Name.Contains(".~gl") || fi.LastWriteTime < DateTime.Now.AddDays(-30)) { try { fi.Delete(); } catch { } continue; }
                        // Bản đang được một cửa sổ dùng, hoặc đã đem ra hỏi ở cửa sổ khác trong lần chạy này: không hỏi nữa (Windows.cs)
                        if (!OfferLeftover(fi.Name)) continue;
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append("{\"file\":").Append(JsonString(fi.Name)).Append(",\"name\":").Append(JsonString(fi.Name.Substring(cut + 1)))
                          .Append(",\"size\":").Append(fi.Length).Append(",\"time\":").Append((long)(fi.LastWriteTimeUtc - new DateTime(1970, 1, 1)).TotalMilliseconds).Append('}');
                    }
            }
            catch { }
            Post(sb.Append("]}").ToString());
        }

        void AutosaveRead(string id, string file)
        {
            if (!IsId(id)) return;
            try
            {
                if (string.IsNullOrEmpty(file) || file != Path.GetFileName(file)) throw new IOException("Tên tệp không hợp lệ");
                var data = Convert.ToBase64String(File.ReadAllBytes(Path.Combine(AutosaveDir, file)));
                Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"data\":\"" + data + "\"}");
            }
            catch (Exception ex) { Post("{\"type\":\"disk-reply\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
        }

        void ShareFile(string id, string app, string name, string b64)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            string how = "folder", error = null;
            try
            {
                name = Regex.Replace(name ?? "", "[\\\\/:*?\"<>|\\x00-\\x1f]", "_").Trim().TrimStart('.');
                if (name.Length == 0) name = "GreenLight";
                var dir = Path.Combine(Path.GetTempPath(), "GreenLightShare");
                Directory.CreateDirectory(dir);
                // Dọn tệp chia sẻ cũ hơn 1 ngày
                foreach (var old in new DirectoryInfo(dir).GetDirectories())
                    try { if (old.CreationTime < DateTime.Now.AddDays(-1)) old.Delete(true); } catch { }
                var sub = Path.Combine(dir, id);
                Directory.CreateDirectory(sub);
                var file = Path.Combine(sub, name);
                File.WriteAllBytes(file, Convert.FromBase64String(b64 ?? ""));

                var files = new System.Collections.Specialized.StringCollection { file };
                var data = new DataObject();
                data.SetFileDropList(files);
                data.SetData("Preferred DropEffect", new MemoryStream(new byte[] { 1, 0, 0, 0 })); // sao chép
                Clipboard.SetDataObject(data, true);

                if (app == "folder") Process.Start("explorer.exe", "/select,\"" + file + "\"");
                else if (LaunchChat(app)) how = "app";
                else
                {
                    var web = app == "zalo" ? "https://chat.zalo.me/" : app == "telegram" ? "https://web.telegram.org/"
                        : app == "whatsapp" ? "https://web.whatsapp.com/" : app == "messenger" ? "https://www.messenger.com/" : null;
                    if (web != null) { OpenExternal(web); how = "app"; }
                    else Process.Start("explorer.exe", "/select,\"" + file + "\"");
                }
            }
            catch (Exception ex) { error = ex.Message; }
            Post("{\"type\":\"share-result\",\"id\":\"" + id + "\",\"how\":\"" + how + "\"" +
                 (error != null ? ",\"error\":" + JsonString(error) : "") + "}");
        }

        /* ================= Ký số PDF bằng USB token =================
           Phần mềm của nhà cung cấp chữ ký số (VNPT-CA, Viettel-CA, BKAV-CA, FPT-CA...) nạp chứng thư trong USB token vào
           kho "Personal" của Windows. App chỉ dùng chứng thư qua Windows: khoá bí mật không bao giờ rời khỏi token,
           mã PIN do chính phần mềm token hỏi. */

        static string CertName(X509Certificate2 c, X509NameType t = X509NameType.SimpleName) => c.GetNameInfo(t, false) ?? "";
        static string NamePart(string dn, string key)
        {
            var m = Regex.Match(dn ?? "", "(?:^|,\\s*)" + key + "=(\"[^\"]*\"|[^,]*)");
            return m.Success ? m.Groups[1].Value.Trim('"', ' ') : "";
        }

        static bool CanSign(X509Certificate2 c)
        {
            if (!c.HasPrivateKey || c.NotAfter < DateTime.Now || c.NotBefore > DateTime.Now) return false;
            foreach (var ext in c.Extensions)
                if (ext is X509KeyUsageExtension ku)
                    return (ku.KeyUsages & (X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.NonRepudiation)) != 0;
            return true;
        }

        [System.Runtime.InteropServices.DllImport("crypt32.dll", SetLastError = true)]
        static extern bool CertGetCertificateContextProperty(IntPtr ctx, int propId, IntPtr data, ref int size);

        /// <summary>Tên trình cung cấp khoá (CSP/KSP) của chứng thư: cho biết khoá nằm trong USB token hay trên máy, không cần mở token.</summary>
        static string KeyProvider(X509Certificate2 c)
        {
            int size = 0;
            if (!CertGetCertificateContextProperty(c.Handle, 2 /* CERT_KEY_PROV_INFO_PROP_ID */, IntPtr.Zero, ref size) || size <= 0) return "";
            var buf = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
            try
            {
                if (!CertGetCertificateContextProperty(c.Handle, 2, buf, ref size)) return "";
                return System.Runtime.InteropServices.Marshal.PtrToStringUni(System.Runtime.InteropServices.Marshal.ReadIntPtr(buf, IntPtr.Size)) ?? "";
            }
            finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(buf); }
        }
        static bool IsHardware(string prov) =>
            prov.Length > 0 && (!prov.StartsWith("Microsoft", StringComparison.OrdinalIgnoreCase) || prov.IndexOf("Smart Card", StringComparison.OrdinalIgnoreCase) >= 0);

        /// <summary>Danh sách chứng thư số dùng để ký được (USB token xếp trước).</summary>
        void ListCertificates(string id)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            try
            {
                var store = new X509Store(StoreName.My, StoreLocation.CurrentUser);
                store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
                var items = new System.Collections.Generic.List<Tuple<bool, string>>();
                foreach (var c in store.Certificates)
                {
                    if (!CanSign(c)) continue;
                    var prov = KeyProvider(c);
                    var hw = IsHardware(prov);
                    items.Add(Tuple.Create(hw, "{\"thumb\":\"" + c.Thumbprint + "\",\"name\":" + JsonString(CertName(c)) +
                        ",\"org\":" + JsonString(NamePart(c.Subject, "O")) + ",\"issuer\":" + JsonString(c.GetNameInfo(X509NameType.SimpleName, true)) +
                        ",\"validFrom\":\"" + c.NotBefore.ToString("yyyy-MM-dd") + "\",\"validTo\":\"" + c.NotAfter.ToString("yyyy-MM-dd") +
                        "\",\"serial\":\"" + c.SerialNumber + "\",\"provider\":" + JsonString(prov) + ",\"token\":" + (hw ? "true" : "false") + "}"));
                }
                store.Close();
                items.Sort((x, y) => y.Item1.CompareTo(x.Item1));
                Post("{\"type\":\"sign-certs\",\"id\":\"" + id + "\",\"certs\":[" + string.Join(",", items.ConvertAll(x => x.Item2)) + "]}");
            }
            catch (Exception ex) { Post("{\"type\":\"sign-certs\",\"id\":\"" + id + "\",\"error\":" + JsonString(ex.Message) + "}"); }
        }

        void SignData(string id, string thumb, string b64, string pinB64)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            string pin = "";
            try { pin = string.IsNullOrEmpty(pinB64) ? "" : System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(pinB64)); } catch { }
            try
            {
                if (!Regex.IsMatch(thumb ?? "", "^[0-9A-Fa-f]{40}$")) throw new Exception("Chứng thư không hợp lệ");
                var store = new X509Store(StoreName.My, StoreLocation.CurrentUser);
                store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
                var found = store.Certificates.Find(X509FindType.FindByThumbprint, thumb, false);
                store.Close();
                if (found.Count == 0) throw new Exception("Không tìm thấy chứng thư đã chọn. Hãy cắm lại USB token.");
                var cert = found[0];
                var data = Convert.FromBase64String(b64 ?? "");
                byte[] cms;
                try { cms = Cms.Sign(cert, data, pin, Handle, true); }
                catch (CryptographicException ex) when (!IsCancel(ex) && !IsWrongPin(ex) && ex.Message.IndexOf("algorithm", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    cms = Cms.Sign(cert, data, pin, Handle, false); // token đời cũ chỉ hỗ trợ SHA-1
                }
                Post("{\"type\":\"sign-result\",\"id\":\"" + id + "\",\"cms\":\"" + Convert.ToBase64String(cms) + "\"}");
            }
            catch (Exception ex)
            {
                var ce = ex as CryptographicException;
                var msg = ce != null && IsCancel(ce) ? "cancelled"
                    : ce != null && IsWrongPin(ce) ? "WRONG_PIN"
                    : ce != null && (uint)ce.HResult == 0x8010006C ? "PIN_BLOCKED"
                    : ex.Message.Contains("Keyset does not exist") || ex.Message.Contains("không tồn tại") || (ce != null && ((uint)ce.HResult == 0x80090016 || (uint)ce.HResult == 0x8010000C))
                        ? "NO_TOKEN" : ex.Message.Trim();
                Post("{\"type\":\"sign-result\",\"id\":\"" + id + "\",\"error\":" + JsonString(msg) + "}");
            }
            finally { pin = null; }
        }

        static bool IsCancel(CryptographicException ex) =>
            (uint)ex.HResult == 0x800704C7 || (uint)ex.HResult == 0x8010006E || ex.Message.IndexOf("cancel", StringComparison.OrdinalIgnoreCase) >= 0;
        static bool IsWrongPin(CryptographicException ex) =>
            (uint)ex.HResult == 0x8010006B || (uint)ex.HResult == 0x80090029 && ex.Message.IndexOf("PIN", StringComparison.OrdinalIgnoreCase) >= 0
            || ex.Message.IndexOf("wrong PIN", StringComparison.OrdinalIgnoreCase) >= 0 || ex.Message.IndexOf("incorrect PIN", StringComparison.OrdinalIgnoreCase) >= 0;

        void VerifySignature(string id, string b64Data, string b64Cms)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            bool valid = false, trusted = false;
            string signer = "", issuer = "", time = "", chainError = "";
            try
            {
                var cms = new SignedCms(new ContentInfo(Convert.FromBase64String(b64Data ?? "")), true);
                cms.Decode(Convert.FromBase64String(b64Cms ?? ""));
                var si = cms.SignerInfos[0];
                var cert = si.Certificate;
                if (cert != null)
                {
                    signer = CertName(cert);
                    issuer = cert.GetNameInfo(X509NameType.SimpleName, true);
                }
                foreach (var attr in si.SignedAttributes)
                    if (attr.Oid.Value == "1.2.840.113549.1.9.5" && attr.Values.Count > 0)
                        time = new Pkcs9SigningTime(attr.Values[0].RawData).SigningTime.ToUniversalTime().ToString("o");
                try { cms.CheckSignature(true); valid = true; } catch { valid = false; }
                if (valid && cert != null)
                {
                    var chain = new X509Chain();
                    chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
                    chain.ChainPolicy.ExtraStore.AddRange(cms.Certificates);
                    if (time != "") chain.ChainPolicy.VerificationTime = DateTime.Parse(time, null, System.Globalization.DateTimeStyles.RoundtripKind).ToLocalTime();
                    trusted = chain.Build(cert);
                    if (!trusted) foreach (var st in chain.ChainStatus) chainError += st.StatusInformation.Trim() + " ";
                }
            }
            catch (Exception ex) { chainError = ex.Message; }
            Post("{\"type\":\"sign-verified\",\"id\":\"" + id + "\",\"valid\":" + (valid ? "true" : "false") + ",\"trusted\":" + (trusted ? "true" : "false") +
                 ",\"signer\":" + JsonString(signer) + ",\"issuer\":" + JsonString(issuer) + ",\"time\":" + JsonString(time) + ",\"chainError\":" + JsonString(chainError.Trim()) + "}");
        }

        /// <summary>Mở ứng dụng chat đã cài: ưu tiên tệp .exe ở vị trí cài mặc định, sau đó giao thức đã đăng ký (tg://, whatsapp://, viber://).</summary>
        static bool LaunchChat(string app)
        {
            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            var roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string[] exes; string scheme;
            switch (app)
            {
                case "zalo": exes = new[] { Path.Combine(local, @"Programs\Zalo\Zalo.exe") }; scheme = "zalo"; break;
                case "telegram": exes = new[] { Path.Combine(roaming, @"Telegram Desktop\Telegram.exe") }; scheme = "tg"; break;
                case "whatsapp": exes = new[] { Path.Combine(local, @"WhatsApp\WhatsApp.exe") }; scheme = "whatsapp"; break;
                case "viber": exes = new[] { Path.Combine(local, @"Viber\Viber.exe") }; scheme = "viber"; break;
                default: return false;
            }
            foreach (var exe in exes)
                if (File.Exists(exe)) { Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(exe) }); return true; }
            using (var key = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey(scheme))
                if (key != null && key.GetValue("URL Protocol") != null && scheme != "zalo")
                { Process.Start(new ProcessStartInfo(scheme + "://") { UseShellExecute = true }); return true; }
            return false;
        }

        static string Field(string json, string name)
        {
            var m = Regex.Match(json ?? "", "\"" + name + "\"\\s*:\\s*\"([^\"\\\\]*)\"");
            return m.Success ? m.Groups[1].Value : "";
        }

        /// <summary>Kết nối Gemini: chỉ trả về khóa API Gemini nếu bộ nhớ tạm đang chứa đúng một khóa như vậy, mọi nội dung khác trả về rỗng.</summary>
        void ClipReadKey(string id)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-z0-9]{1,20}$")) return;
            var key = "";
            try
            {
                var text = Clipboard.ContainsText() ? (Clipboard.GetText() ?? "").Trim() : "";
                if (text.Length <= 200 && Regex.IsMatch(text, @"^(AIza[\w-]{30,60}|AQ\.[\w-]{30,120})$")) key = text;
            }
            catch { }
            Post("{\"type\":\"clip-reply\",\"id\":\"" + id + "\",\"key\":" + JsonString(key) + "}");
        }

        void Post(string json) { try { BeginInvoke((Action)(() => web.CoreWebView2?.PostWebMessageAsJson(json))); } catch { } }
        void PostError(string message) => Post("{\"type\":\"update-error\",\"message\":\"" + message.Replace("\\", "/").Replace("\"", "'") + "\"}");

        static bool updating;
        /// <summary>Tải gói cài đặt từ máy chủ GreenLight, kiểm tra SHA-256, cài ngầm; bộ cài tự đóng app cũ và mở bản mới.</summary>
        void InstallUpdate(string url, string sha256, string version)
        {
            if (updating) return;
            Uri u;
            // Chỉ chấp nhận gói từ máy chủ GreenLight chính thức hoặc đúng máy chủ đã cấu hình. Máy cài từ bản 1.4.0 còn giữ địa chỉ cũ
            // trong server.txt, giao diện thì đã tự đổi sang địa chỉ chính thức: chỉ so với server.txt thì máy đó không bao giờ cập nhật được.
            if ((!SameOrigin(url, DefaultServer) && !SameOrigin(url, server)) || !Uri.TryCreate(url, UriKind.Absolute, out u))
            { PostError("Invalid update address"); return; }
            if (!Regex.IsMatch(sha256 ?? "", "^[0-9a-fA-F]{64}$")) { PostError("Missing package checksum"); return; }
            if (!Regex.IsMatch(version ?? "", "^\\d+\\.\\d+\\.\\d+$")) version = "new";
            updating = true;
            // Thư mục mới, tên ngẫu nhiên: chương trình khác không đặt sẵn được tệp giả (hay .dll giả) cạnh bộ cài
            var folder = Path.Combine(Path.GetTempPath(), "GreenLightUpdate-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(folder);
            var file = Path.Combine(folder, $"GreenLight-Office-Setup-{version}.exe");
            var wc = new WebClient();
            wc.DownloadProgressChanged += (_, e) => Post($"{{\"type\":\"update-progress\",\"received\":{e.BytesReceived},\"total\":{e.TotalBytesToReceive}}}");
            wc.DownloadFileCompleted += (_, e) =>
            {
                wc.Dispose();
                if (e.Error != null) { updating = false; try { Directory.Delete(folder, true); } catch { } PostError(e.Error.Message); return; }
                try
                {
                    Post("{\"type\":\"update-stage\",\"stage\":\"verifying\"}");
                    // Giữ tệp mở (chỉ cho đọc) từ lúc kiểm tra tới lúc chạy: không ai tráo được bộ cài ở giữa
                    using (var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read))
                    {
                        string hash;
                        using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(fs)).Replace("-", "");
                        if (!hash.Equals(sha256, StringComparison.OrdinalIgnoreCase)) throw new Exception("Package checksum does not match");
                        Post("{\"type\":\"update-stage\",\"stage\":\"installing\"}");
                        // /Q: chạy ngầm. install.cmd sẽ đóng app này, chép bản mới và mở lại.
                        Process.Start(new ProcessStartInfo(file, "/Q") { UseShellExecute = true, WorkingDirectory = folder });
                    }
                    Post("{\"type\":\"update-stage\",\"stage\":\"restarting\"}");
                    var t = new Timer { Interval = 4000 };
                    t.Tick += (__, ___) => { t.Stop(); Application.Exit(); };
                    t.Start();
                }
                catch (Exception ex) { updating = false; try { Directory.Delete(folder, true); } catch { } PostError(ex.Message); }
            };
            wc.Headers[HttpRequestHeader.CacheControl] = "no-cache";
            wc.DownloadFileAsync(u, file);
        }

        /// <summary>Địa chỉ máy chủ: file server.txt cạnh chương trình, nếu không có thì dùng mặc định.</summary>
        static string ReadServer()
        {
            try
            {
                var f = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "server.txt");
                if (File.Exists(f))
                {
                    var s = File.ReadAllText(f).Trim().TrimEnd('/');
                    if (s.StartsWith("http://") || s.StartsWith("https://")) return s;
                }
            }
            catch { }
            return DefaultServer;
        }

        void ShowOffline()
        {
            web.CoreWebView2.NavigateToString($@"<!DOCTYPE html><html><head><meta charset='utf-8'><style>
body{{font-family:'Segoe UI',sans-serif;background:#dfe7f1;display:grid;place-items:center;height:100vh;margin:0;color:#1e395b}}
.b{{background:#fff;border:1px solid #a7b8cf;padding:28px 34px;max-width:460px;text-align:center}}
button{{margin-top:14px;padding:6px 22px;border:1px solid #155c2e;background:#1f7a3f;color:#fff;font:inherit;cursor:pointer}}</style></head>
<body><div class='b'><h2>Cannot connect to the GreenLight server</h2>
<p>Không kết nối được máy chủ GreenLight<br><small>{System.Net.WebUtility.HtmlEncode(server)}</small></p>
<p><small>Check your network connection / Kiểm tra kết nối mạng.</small></p>
<button onclick=""chrome.webview.postMessage('retry')"">Retry / Thử lại</button></div></body></html>");
        }

        async System.Threading.Tasks.Task<bool> PromptInstallWebView2()
        {
            const string DirectUrl = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
            const string ManualUrl = "https://developer.microsoft.com/microsoft-edge/webview2/";
            var msg =
                "Máy chưa cài Microsoft Edge WebView2 Runtime (cần thiết để hiển thị giao diện GreenLight Office).\n\n" +
                "• Chọn [Yes / Có]: Tự động tải và cài đặt từ Microsoft.\n" +
                "• Chọn [No / Không]: Mở trang tải thủ công của Microsoft (" + ManualUrl + ").\n" +
                "• Chọn [Cancel / Hủy]: Thoát.\n\n" +
                "---\n" +
                "Microsoft Edge WebView2 Runtime is missing.\n" +
                "• Yes: Auto download & install from Microsoft.\n" +
                "• No: Open official Microsoft manual download page.\n" +
                "• Cancel: Exit.";
            var r = MessageBox.Show(this, msg, "GreenLight Office — WebView2 Runtime", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Warning);
            if (r == DialogResult.No) { OpenExternal(ManualUrl); return false; }
            if (r != DialogResult.Yes) return false;

            var tmpDir = Path.Combine(Path.GetTempPath(), "GreenLightPrereq-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tmpDir);
            var exe = Path.Combine(tmpDir, "MicrosoftEdgeWebview2Setup.exe");
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                using (var wc = new WebClient())
                    await wc.DownloadFileTaskAsync(new Uri(DirectUrl), exe);
                var proc = Process.Start(new ProcessStartInfo(exe, "/silent /install") { UseShellExecute = true });
                if (proc != null) await System.Threading.Tasks.Task.Run(() => proc.WaitForExit());
                if (proc != null && proc.ExitCode == 0) return true;
            }
            catch { }

            MessageBox.Show(this,
                "Không thể tự động tải hoặc cài đặt WebView2 Runtime (vui lòng kiểm tra kết nối mạng).\nSẽ mở trang tải chính thức của Microsoft để bạn cài thủ công:\n" + ManualUrl +
                "\n\n---\nCould not auto-install WebView2 Runtime. Opening Microsoft's official download page.",
                "GreenLight Office", MessageBoxButtons.OK, MessageBoxIcon.Information);
            OpenExternal(ManualUrl);
            return false;
        }

        static void OpenExternal(string url)
        {
            try { if (url.StartsWith("http://") || url.StartsWith("https://")) Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }
    }
}
