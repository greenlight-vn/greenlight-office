using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing.Printing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace GreenLightOffice
{
    /// <summary>
    /// "In nét": in tệp PDF thẳng ra máy in bằng PDFium, lõi đọc PDF của Chrome/Edge (cũng là lõi in khi bấm "In bằng hộp thoại
    /// của hệ thống…", cách in mà người dùng thấy nét). Chữ và đường kẻ tới máy in ở dạng vector, máy in tự dựng ở độ phân giải thật
    /// của nó; cách cũ chụp mỗi trang thành ảnh 600 dpi nên mép chữ bị nhoè.
    ///
    /// PDFium chạy trong một tiến trình riêng (chính GreenLightOffice.exe với tham số --gl-print-pdf &lt;tệp lệnh&gt;): một tệp PDF
    /// hỏng có làm lõi PDFium đổ vỡ thì chỉ lệnh in hỏng, cửa sổ app cùng các tài liệu chưa lưu vẫn còn nguyên.
    ///
    /// Kết quả trả về giao diện:
    ///   sent   - đã gửi xong tới máy in;
    ///   legacy - chưa có gì tới máy in (ô biểu mẫu không có hình hiển thị sẵn, khổ giấy lẫn lộn, máy in không có khổ của tài liệu,
    ///            thiếu thư viện...),
    ///            giao diện in tiếp bằng cách cũ;
    ///   error  - có thể máy in đã nhận một phần lệnh: không tự in lại, người dùng xem hàng đợi máy in rồi mới in lại.
    /// Thư viện: GLPdfium.dll (bản pdfium-binaries của bblanchon, Windows x64, không V8, không XFA), cài cạnh GreenLightOffice.exe.
    /// Quản trị viên tắt hẳn bộ in mới trên một máy bằng cách tạo tệp trống direct-pdf.disabled cạnh GreenLightOffice.exe.
    /// </summary>
    static class PdfiumPrint
    {
        internal const string HelperArg = "--gl-print-pdf";
        const string DllName = "GLPdfium.dll";
        internal const int MaxBytes = 32 * 1024 * 1024;
        const int MaxPages = 2000;
        static string AppDir => AppDomain.CurrentDomain.BaseDirectory;

        /// <summary>Máy này dùng được bộ in mới: app chạy x64, có GLPdfium.dll cạnh app, không có tệp tắt direct-pdf.disabled.
        /// Chỉ xem tệp, không nạp thư viện vào tiến trình app.</summary>
        internal static bool Available
        {
            get
            {
                try
                {
                    return RuntimeInformation.ProcessArchitecture == Architecture.X64
                        && File.Exists(Path.Combine(AppDir, DllName))
                        && !File.Exists(Path.Combine(AppDir, "direct-pdf.disabled"));
                }
                catch { return false; }
            }
        }

        internal sealed class Job
        {
            public string Printer = "", Sides = "one", Pages = "all", Name = "";
            public int Copies = 1;
            public bool Collate = true;
            /// <summary>Chỉ dùng khi kiểm thử (tệp lệnh viết tay): in ra tệp thay vì ra giấy. App không bao giờ đặt trường này.</summary>
            public string OutFile;
        }

        internal sealed class Outcome
        {
            public readonly string State, Reason;
            public Outcome(string state, string reason = null) { State = state; Reason = reason; }
        }
        static Outcome Legacy(string reason) => new Outcome("legacy", reason);

        /* ===================== Phía app: gửi lệnh cho tiến trình in, chờ kết quả ===================== */

        /// <summary>Ghi PDF + tệp lệnh vào thư mục tạm của app, chạy tiến trình in, chờ xong rồi xoá tệp tạm. Gọi ở luồng nền.</summary>
        internal static Outcome Run(byte[] pdf, Job job, string workDir)
        {
            if (pdf == null || pdf.Length < 5 || pdf.Length > MaxBytes) return Legacy("size");
            string id = Guid.NewGuid().ToString("N");
            string pdfPath = Path.Combine(workDir, id + ".pdf"), jobPath = Path.Combine(workDir, id + ".job"), resPath = jobPath + ".result";
            bool started = false;
            try
            {
                Directory.CreateDirectory(workDir);
                // Tệp tạm còn sót lại từ lần app bị tắt ngang khi đang in
                foreach (var old in Directory.GetFiles(workDir))
                    try { if (File.GetLastWriteTimeUtc(old) < DateTime.UtcNow.AddDays(-1)) File.Delete(old); } catch { }
                File.WriteAllBytes(pdfPath, pdf);
                var lines = new StringBuilder();
                lines.Append("pdf=").Append(pdfPath).Append('\n')
                     .Append("printer64=").Append(B64(job.Printer)).Append('\n')
                     .Append("name64=").Append(B64(job.Name)).Append('\n')
                     .Append("copies=").Append(job.Copies).Append('\n')
                     .Append("duplex=").Append(job.Sides).Append('\n')
                     .Append("collate=").Append(job.Collate ? "yes" : "no").Append('\n')
                     .Append("pages=").Append(job.Pages).Append('\n');
                File.WriteAllText(jobPath, lines.ToString(), new UTF8Encoding(false));
                var exe = Process.GetCurrentProcess().MainModule.FileName;
                var psi = new ProcessStartInfo(exe, HelperArg + " \"" + jobPath + "\"") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = AppDir };
                using (var p = Process.Start(psi))
                {
                    started = true;
                    // Trình điều khiển máy in treo: sau 30 phút thì dừng hẳn tiến trình in (giao diện đã được báo từ trước)
                    if (!p.WaitForExit(30 * 60 * 1000)) { try { p.Kill(); } catch { } p.WaitForExit(5000); }
                }
                return ReadOutcome(resPath);
            }
            catch (Exception ex)
            {
                // Chưa chạy được tiến trình in thì chưa có gì tới máy in: in theo cách cũ
                if (!started) return Legacy("start: " + ex.Message);
                var o = ReadOutcome(resPath);
                return o.State == "legacy" && o.Reason == "engine-crash" ? new Outcome("error", "wait: " + ex.Message) : o;
            }
            finally { TryDelete(pdfPath); TryDelete(jobPath); TryDelete(resPath); }
        }

        /// <summary>Đọc kết quả tiến trình in. Tiến trình dừng bất thường (lõi PDFium đổ vỡ): chưa in xong trang nào thì cách cũ
        /// in lại an toàn; đã xong ít nhất một trang thì không tự in lại.</summary>
        static Outcome ReadOutcome(string resPath)
        {
            var kv = File.Exists(resPath) ? ReadKv(resPath) : new Dictionary<string, string>();
            string state, reason;
            kv.TryGetValue("state", out state);
            kv.TryGetValue("reason", out reason);
            if (state == "sent" || state == "legacy" || state == "error") return new Outcome(state, reason);
            return kv.ContainsKey("phase") ? new Outcome("error", "crash-after-start") : Legacy("engine-crash");
        }

        /* ===================== Tiến trình in (GreenLightOffice.exe --gl-print-pdf <tệp lệnh>) ===================== */

        /// <summary>Thân tiến trình in. Ghi kết quả vào &lt;tệp lệnh&gt;.result từng dòng một (khoá=giá trị), trả về mã thoát
        /// 0 = đã gửi, 2 = dùng cách cũ, 1 = lỗi.</summary>
        internal static int RunHelper(string jobFile)
        {
            StreamWriter res;
            try { res = new StreamWriter(new FileStream(jobFile + ".result", FileMode.Create, FileAccess.Write, FileShare.Read), new UTF8Encoding(false)) { AutoFlush = true }; }
            catch { return 2; }
            using (res)
            {
                bool pageDone = false;
                Action<string, string> put = (k, v) => res.Write(k + "=" + (v ?? "").Replace('\r', ' ').Replace('\n', ' ') + "\n");
                try
                {
                    var kv = ReadKv(jobFile);
                    Func<string, string> get = k => { string v; return kv.TryGetValue(k, out v) ? v : ""; };
                    int copies;
                    int.TryParse(get("copies"), out copies);
                    var job = new Job
                    {
                        Printer = From64(get("printer64")), Name = From64(get("name64")), Copies = copies, Sides = get("duplex"),
                        Collate = get("collate") != "no", Pages = get("pages"), OutFile = get("out") == "" ? null : get("out"),
                    };
                    var pdf = File.ReadAllBytes(get("pdf"));
                    // Đã xong trọn một trang (máy in có thể đã nhận): từ đây có trục trặc cũng không cho in lại bằng cách cũ
                    var o = Print(pdf, job, () => { if (!pageDone) { pageDone = true; put("phase", "page"); } });
                    put("state", o.State);
                    if (o.Reason != null) put("reason", o.Reason);
                    return o.State == "sent" ? 0 : o.State == "legacy" ? 2 : 1;
                }
                catch (Exception ex)
                {
                    // Thiếu / hỏng GLPdfium.dll, sai kiến trúc, lỗi đọc tệp...: chưa in trang nào thì cách cũ in được
                    put("state", pageDone ? "error" : "legacy");
                    put("reason", (pageDone ? "" : "engine: ") + ex.GetType().Name + ": " + ex.Message);
                    return pageDone ? 1 : 2;
                }
            }
        }

        /// <summary>Kiểm tra tài liệu và máy in rồi in. Mọi lý do "legacy" xảy ra trước khi gửi bất cứ gì tới máy in.</summary>
        static Outcome Print(byte[] bytes, Job job, Action onPageDone)
        {
            if (bytes.Length < 5 || bytes.Length > MaxBytes) return Legacy("size");
            if (job.Copies < 1 || job.Copies > 99) return Legacy("copies");
            if (job.OutFile == null && IsFilePrinter(job.Printer)) return Legacy("virtual-printer");
            // Nạp đúng tệp cạnh app (không tìm theo PATH)
            if (LoadLibraryW(Path.Combine(AppDir, DllName)) == IntPtr.Zero) return Legacy("engine: load " + Marshal.GetLastWin32Error());
            var pin = GCHandle.Alloc(bytes, GCHandleType.Pinned);
            bool inited = false;
            IntPtr doc = IntPtr.Zero;
            try
            {
                FPDF_InitLibrary();
                inited = true;
                doc = FPDF_LoadMemDocument(pin.AddrOfPinnedObject(), bytes.Length, null);
                if (doc == IntPtr.Zero) return Legacy("open " + FPDF_GetLastError());
                // Tệp cấm in hoặc chỉ cho in chất lượng thấp: để cách cũ xử lý như trước nay
                if ((FPDF_GetDocPermissions(doc) & 0x804u) != 0x804u) return Legacy("restricted");
                // XFA động: nội dung chỉ nằm trong XFA, bản PDFium này không có XFA
                int form = FPDF_GetFormType(doc);
                if (form == FORMTYPE_XFA_FULL) return Legacy("form");
                int n = FPDF_GetPageCount(doc);
                if (n < 1 || n > MaxPages) return Legacy("pages");
                var pages = ParsePages(job.Pages, n);
                if (pages == null) return Legacy("range");
                // Biểu mẫu, chữ ký số (AcroForm): FPDF_RenderPage không vẽ các ô (widget), nên làm như Chrome khi in PDF:
                // gộp hình hiển thị của ô và ghi chú có cờ In vào nội dung trang rồi mới in (chỉ trong bộ nhớ, tệp gốc không đổi)
                if (form != 0)
                    foreach (int i in new HashSet<int>(pages))
                    {
                        var why = FlattenForPrint(doc, i);
                        if (why != null) return Legacy(why);
                    }
                // Mọi trang in trên một khổ giấy: khổ của trang 1 (như cách cũ). Trang khác hướng (trang ngang trong văn bản dọc)
                // được xoay 90° như cách cũ; trang khác khổ thì để cách cũ co giãn.
                FS_SIZEF first;
                if (FPDF_GetPageSizeByIndexF(doc, 0, out first) == 0 || !(first.width > 0 && first.height > 0)) return Legacy("size");
                if (first.width > 14400 || first.height > 14400) return Legacy("size");
                foreach (int i in pages)
                {
                    FS_SIZEF s;
                    if (FPDF_GetPageSizeByIndexF(doc, i, out s) == 0) return Legacy("size");
                    if (Math.Abs(Math.Min(s.width, s.height) - Math.Min(first.width, first.height)) > 1.5
                        || Math.Abs(Math.Max(s.width, s.height) - Math.Max(first.width, first.height)) > 1.5) return Legacy("mixed-size");
                }
                bool docLandscape = first.width > first.height;

                using (var pd = new PrintDocument())
                {
                    var ps = new PrinterSettings { PrinterName = job.Printer };
                    if (!ps.IsValid) return Legacy("printer");
                    if (ps.IsPlotter) return Legacy("plotter");
                    if (job.Copies > 1 && job.Copies > ps.MaximumCopies) return Legacy("copies");
                    var paper = MatchPaper(ps, first);
                    if (paper == null) return Legacy("no-paper");
                    ps.Copies = (short)job.Copies;
                    ps.Collate = job.Collate;
                    // Máy không in hai mặt: in một mặt như cách cũ (ô Hai mặt ở trang In cũng chỉ còn Một mặt)
                    if (ps.CanDuplex) ps.Duplex = job.Sides == "long" ? Duplex.Vertical : job.Sides == "short" ? Duplex.Horizontal : Duplex.Simplex;
                    if (job.OutFile != null) { ps.PrintToFile = true; ps.PrintFileName = job.OutFile; }
                    pd.PrinterSettings = ps;
                    var setup = ps.DefaultPageSettings;
                    setup.PaperSize = paper;
                    setup.Landscape = docLandscape;
                    setup.Margins = new Margins(0, 0, 0, 0);
                    pd.DefaultPageSettings = setup;
                    pd.OriginAtMargins = false;
                    pd.DocumentName = string.IsNullOrWhiteSpace(job.Name) ? "GreenLight Office" : job.Name.Trim();
                    pd.PrintController = new StandardPrintController();
                    int cursor = 0;
                    string fail = null;
                    pd.PrintPage += (sender, e) =>
                    {
                        if (cursor > 0) onPageDone();
                        int index = pages[cursor];
                        IntPtr page = IntPtr.Zero;
                        try
                        {
                            page = FPDF_LoadPage(doc, index);
                            if (page == IntPtr.Zero) throw new InvalidDataException("load");
                            IntPtr dc = e.Graphics.GetHdc();
                            try
                            {
                                int dpiX = GetDeviceCaps(dc, LOGPIXELSX), dpiY = GetDeviceCaps(dc, LOGPIXELSY);
                                int offX = GetDeviceCaps(dc, PHYSICALOFFSETX), offY = GetDeviceCaps(dc, PHYSICALOFFSETY);
                                bool paperLandscape = GetDeviceCaps(dc, PHYSICALWIDTH) > GetDeviceCaps(dc, PHYSICALHEIGHT);
                                double w = FPDF_GetPageWidthF(page), h = FPDF_GetPageHeightF(page);
                                // Trang ngang trên giấy dọc (hoặc ngược lại): xoay 90° ngược chiều kim đồng hồ, như cách cũ
                                bool turn = Math.Abs(w - h) > 2 && (w > h) != paperLandscape;
                                int sx = (int)Math.Round((turn ? h : w) * dpiX / 72.0), sy = (int)Math.Round((turn ? w : h) * dpiY / 72.0);
                                if (dpiX <= 0 || dpiY <= 0 || sx < 1 || sy < 1) throw new InvalidOperationException("device");
                                // 100% như Word: góc trang trùng góc tờ giấy (gốc toạ độ của máy in nằm ở mép vùng in được)
                                if (FPDF_RenderPage(dc, page, -offX, -offY, sx, sy, turn ? 3 : 0, FPDF_ANNOT | FPDF_PRINTING) == 0)
                                    throw new InvalidOperationException("render");
                            }
                            finally { e.Graphics.ReleaseHdc(dc); }
                            e.HasMorePages = ++cursor < pages.Count;
                        }
                        catch (Exception ex)
                        {
                            // Huỷ cả lệnh in (AbortDoc) để máy in không ra nửa tài liệu
                            fail = "page " + (index + 1) + ": " + ex.Message;
                            e.Cancel = true;
                            e.HasMorePages = false;
                        }
                        finally { if (page != IntPtr.Zero) FPDF_ClosePage(page); }
                    };
                    try { pd.Print(); }
                    catch (Exception ex)
                    {
                        // Lỗi khi mở lệnh in (máy in mất kết nối, trình điều khiển từ chối...) trước khi dựng trang nào: cách cũ thử lại được
                        if (cursor == 0 && fail == null) return Legacy("spool: " + ex.Message);
                        return new Outcome("error", fail ?? ex.Message);
                    }
                    if (fail != null) return new Outcome(cursor == 0 ? "legacy" : "error", fail);
                    if (cursor != pages.Count) return new Outcome("error", "incomplete");
                    return new Outcome("sent");
                }
            }
            finally
            {
                if (doc != IntPtr.Zero) FPDF_CloseDocument(doc);
                if (inited) FPDF_DestroyLibrary();
                pin.Free();
            }
        }

        /// <summary>Gộp ô biểu mẫu / chữ ký và ghi chú có cờ In của trang vào nội dung trang (FPDFPage_Flatten, FLAT_PRINT, như Chrome).
        /// Ô hay ghi chú cần in mà không có hình hiển thị sẵn (/AP) thì PDFium bỏ qua khi gộp: để cách cũ in. Trả null khi xong.</summary>
        static string FlattenForPrint(IntPtr doc, int index)
        {
            IntPtr page = FPDF_LoadPage(doc, index);
            if (page == IntPtr.Zero) return "form";
            try
            {
                int count = FPDFPage_GetAnnotCount(page);
                for (int k = 0; k < count; k++)
                {
                    IntPtr annot = FPDFPage_GetAnnot(page, k);
                    if (annot == IntPtr.Zero) continue;
                    try
                    {
                        int sub = FPDFAnnot_GetSubtype(annot), flags = FPDFAnnot_GetFlags(annot);
                        if (sub == FPDF_ANNOT_POPUP || sub == FPDF_ANNOT_LINK) continue;
                        if ((flags & FPDF_ANNOT_FLAG_HIDDEN) != 0 || (flags & FPDF_ANNOT_FLAG_PRINT) == 0) continue;
                        if (FPDFAnnot_HasKey(annot, "AP") == 0) return "form";
                    }
                    finally { FPDFPage_CloseAnnot(annot); }
                }
                // Trang nạp lại sau đó (FPDF_LoadPage) đọc nội dung đã gộp
                return FPDFPage_Flatten(page, FLAT_PRINT) == FLATTEN_FAIL ? "form" : null;
            }
            finally { FPDF_ClosePage(page); }
        }

        /// <summary>"all" hoặc "3,1,3" (đánh số từ 1, đúng thứ tự người dùng gõ) thành chỉ số trang từ 0. Sai: null</summary>
        static List<int> ParsePages(string range, int n)
        {
            var pages = new List<int>();
            if (range == "all") { for (int i = 0; i < n; i++) pages.Add(i); return pages; }
            if (string.IsNullOrEmpty(range) || range.Length > 20000) return null;
            foreach (var item in range.Split(','))
            {
                int k;
                if (!int.TryParse(item, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out k) || k < 1 || k > n || pages.Count >= MaxPages) return null;
                pages.Add(k - 1);
            }
            return pages.Count > 0 ? pages : null;
        }

        /// <summary>Khổ giấy của máy in trùng khổ trang (sai lệch tối đa ~2 mm, như ô Khổ giấy của trang In). Không có: null</summary>
        static PaperSize MatchPaper(PrinterSettings ps, FS_SIZEF page)
        {
            // PaperSize tính bằng phần trăm inch; trang PDF tính bằng point (1/72 inch)
            double pw = Math.Min(page.width, page.height) * 100 / 72, ph = Math.Max(page.width, page.height) * 100 / 72;
            PaperSize best = null;
            double bestDiff = 8;
            foreach (PaperSize p in ps.PaperSizes)
            {
                // Bỏ các khổ "xoay sẵn" (A4 Rotated...): hướng giấy do Landscape quyết định
                if (p.Width <= 0 || p.Height <= 0 || p.Width > p.Height) continue;
                double d = Math.Max(Math.Abs(p.Width - pw), Math.Abs(p.Height - ph));
                if (d < bestDiff) { bestDiff = d; best = p; }
            }
            return best;
        }

        /// <summary>Máy in ra tệp (PDF, XPS, OneNote, Fax): trình điều khiển tự mở hộp thoại hỏi nơi lưu, để cách cũ lo</summary>
        static bool IsFilePrinter(string name) =>
            name.IndexOf("PDF", StringComparison.OrdinalIgnoreCase) >= 0 || name.IndexOf("XPS", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("OneNote", StringComparison.OrdinalIgnoreCase) >= 0 || name.Equals("Fax", StringComparison.OrdinalIgnoreCase);

        static Dictionary<string, string> ReadKv(string path)
        {
            var d = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var line in File.ReadAllLines(path, Encoding.UTF8))
            {
                int i = line.IndexOf('=');
                if (i > 0) d[line.Substring(0, i)] = line.Substring(i + 1);
            }
            return d;
        }
        static string B64(string s) => Convert.ToBase64String(Encoding.UTF8.GetBytes(s ?? ""));
        static string From64(string s) { try { return Encoding.UTF8.GetString(Convert.FromBase64String(s ?? "")); } catch { return ""; } }
        static void TryDelete(string path) { try { if (File.Exists(path)) File.Delete(path); } catch { } }

        /* ===================== PDFium (khai báo theo public/fpdfview.h của chính bản chromium/8206 đóng kèm) ===================== */
        const int FPDF_ANNOT = 0x01, FPDF_PRINTING = 0x800, FORMTYPE_XFA_FULL = 2;
        const int FPDF_ANNOT_LINK = 2, FPDF_ANNOT_POPUP = 16, FPDF_ANNOT_FLAG_HIDDEN = 1 << 1, FPDF_ANNOT_FLAG_PRINT = 1 << 2, FLAT_PRINT = 1, FLATTEN_FAIL = 0;
        const int LOGPIXELSX = 88, LOGPIXELSY = 90, PHYSICALWIDTH = 110, PHYSICALHEIGHT = 111, PHYSICALOFFSETX = 112, PHYSICALOFFSETY = 113;

        [StructLayout(LayoutKind.Sequential)] struct FS_SIZEF { public float width, height; }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibraryW(string path);
        [DllImport("gdi32.dll")] static extern int GetDeviceCaps(IntPtr dc, int index);
        [DllImport(DllName, ExactSpelling = true)] static extern void FPDF_InitLibrary();
        [DllImport(DllName, ExactSpelling = true)] static extern void FPDF_DestroyLibrary();
        [DllImport(DllName, ExactSpelling = true)] static extern uint FPDF_GetLastError();
        [DllImport(DllName, ExactSpelling = true, CharSet = CharSet.Ansi, BestFitMapping = false)] static extern IntPtr FPDF_LoadMemDocument(IntPtr data, int size, string password);
        [DllImport(DllName, ExactSpelling = true)] static extern void FPDF_CloseDocument(IntPtr doc);
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDF_GetPageCount(IntPtr doc);
        [DllImport(DllName, ExactSpelling = true)] static extern uint FPDF_GetDocPermissions(IntPtr doc);
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDF_GetFormType(IntPtr doc);
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDF_GetPageSizeByIndexF(IntPtr doc, int index, out FS_SIZEF size);
        [DllImport(DllName, ExactSpelling = true)] static extern IntPtr FPDF_LoadPage(IntPtr doc, int index);
        [DllImport(DllName, ExactSpelling = true)] static extern void FPDF_ClosePage(IntPtr page);
        [DllImport(DllName, ExactSpelling = true)] static extern float FPDF_GetPageWidthF(IntPtr page);
        [DllImport(DllName, ExactSpelling = true)] static extern float FPDF_GetPageHeightF(IntPtr page);
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDFPage_GetAnnotCount(IntPtr page);
        [DllImport(DllName, ExactSpelling = true)] static extern IntPtr FPDFPage_GetAnnot(IntPtr page, int index);
        [DllImport(DllName, ExactSpelling = true)] static extern void FPDFPage_CloseAnnot(IntPtr annot);
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDFAnnot_GetSubtype(IntPtr annot);
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDFAnnot_GetFlags(IntPtr annot);
        [DllImport(DllName, ExactSpelling = true, CharSet = CharSet.Ansi, BestFitMapping = false)] static extern int FPDFAnnot_HasKey(IntPtr annot, string key);
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDFPage_Flatten(IntPtr page, int flag);
        /// <summary>Bản chromium/8206 trả FPDF_BOOL (bản cũ trả void): 0 = không dựng được trang</summary>
        [DllImport(DllName, ExactSpelling = true)] static extern int FPDF_RenderPage(IntPtr dc, IntPtr page, int x, int y, int w, int h, int rotate, int flags);
    }
}
