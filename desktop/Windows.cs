// Nhiều cửa sổ trong một lần chạy app, và việc chuyển thẻ tài liệu giữa các cửa sổ (từ 1.4.45).
//
// Kéo một thẻ ra khỏi thanh tiêu đề rồi thả: thẻ thành cửa sổ riêng. Thả lên hàng thẻ của cửa sổ GreenLight khác: gộp vào
// cửa sổ đó. Cửa sổ chỉ có một thẻ: dời cả cửa sổ tới chỗ thả. Mọi cửa sổ chạy chung một tiến trình (một lõi ONLYOFFICE,
// một bộ WebView2), mỗi cửa sổ là một trang riêng nên tài liệu được chuyển bằng cách: cửa sổ nguồn gửi nội dung hiện tại
// lên vỏ, cửa sổ đích tải về và mở lại. Phía giao diện: app/src/windows.ts, tabWindows.ts, DocTabs.tsx.
//
// Mọi thứ ở đây chạy trên luồng giao diện (sự kiện của WebView2 và của cửa sổ đều tới ở luồng này) nên không cần khoá.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace GreenLightOffice
{
    partial class MainForm
    {
        /// <summary>Một thẻ đang trên đường từ cửa sổ này sang cửa sổ khác</summary>
        sealed class Transfer
        {
            public string Ref, Name = "", Path = "", Mode = "view", Key = "";
            public MainForm Source, Target;
            public bool Direct, Dirty, Empty;
            /// <summary>Cửa sổ nguồn đã giao xong (nội dung + thông tin); đã gửi lệnh nhận cho cửa sổ đích</summary>
            public bool Given, Sent;
            /// <summary>Nội dung tài liệu cửa sổ nguồn gửi lên, giữ tới khi cửa sổ đích báo đã nhận</summary>
            public byte[] Data;
        }

        static readonly ApplicationContext appContext = new ApplicationContext();
        static readonly List<MainForm> windows = new List<MainForm>();
        static readonly Dictionary<string, Transfer> transfers = new Dictionary<string, Transfer>();
        static System.Threading.SynchronizationContext ui;
        /// <summary>Cửa sổ người dùng vừa dùng gần nhất: tệp bấm đúp trong Explorer mở ở đây</summary>
        static MainForm lastActive;
        static MainForm hoverTarget;
        static TabGhost ghost;

        // Cửa sổ này đang mở những tệp nào, bao nhiêu tệp chưa lưu (giao diện báo bằng win-docs)
        HashSet<string> docPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        int dirtyDocs;
        /// <summary>Cửa sổ mở ra để nhận thẻ này (rỗng: cửa sổ thường)</summary>
        readonly Transfer born;

        /// <summary>Mở cửa sổ đầu tiên rồi chạy tới khi cửa sổ cuối cùng đóng.</summary>
        public static void RunApp(List<string> files)
        {
            new MainForm(files, null, null).Show();
            Application.Run(appContext);
        }

        /// <summary>Gọi một lần cho mỗi cửa sổ, trong hàm dựng.</summary>
        void RegisterWindow()
        {
            if (ui == null)
            {
                ui = System.Threading.SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
                StartPipeServer();
            }
            windows.Add(this);
            lastActive = this;
            Activated += (_, __) => lastActive = this;
            FormClosed += (_, __) => OnWindowClosed();
        }

        void OnWindowClosed()
        {
            windows.Remove(this);
            if (lastActive == this) lastActive = windows.LastOrDefault();
            if (hoverTarget == this) hoverTarget = null;
            foreach (var tr in transfers.Values.ToList())
            {
                // Cửa sổ đích đóng trước khi nhận: báo cửa sổ nguồn giữ lại thẻ
                if (tr.Target == this) { transfers.Remove(tr.Ref); tr.Data = null; if (tr.Source != null) tr.Source.Post(TabDone(tr.Ref, false, "closed")); }
                // Cửa sổ nguồn đóng khi chưa giao xong: cửa sổ đích bỏ thẻ chờ
                else if (tr.Source == this && !tr.Given) { transfers.Remove(tr.Ref); tr.Data = null; if (tr.Target != null) tr.Target.Post("{\"type\":\"tab-take-fail\",\"ref\":\"" + tr.Ref + "\"}"); }
            }
            ReleaseAutosaveKeys();
            if (windows.Count == 0)
            {
                try { if (ghost != null) ghost.Dispose(); } catch { }
                appContext.ExitThread();
            }
            else BroadcastWinInfo();
        }

        /// <summary>Đưa cửa sổ lên trước (đang thu nhỏ thì trả về cỡ cũ, không ép phóng to)</summary>
        void BringUp()
        {
            try
            {
                if (WindowState == FormWindowState.Minimized) ShowWindow(Handle, 9 /* SW_RESTORE */);
                Activate(); TopMost = true; TopMost = false;
            }
            catch { }
        }

        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);

        /// <summary>Cửa sổ GreenLight nằm trên cùng tại một điểm của màn hình (cửa sổ của app khác che thì không tính)</summary>
        static MainForm WindowAt(Point screen)
        {
            try
            {
                var h = WindowFromPoint(screen);
                if (h == IntPtr.Zero) return null;
                var root = GetAncestor(h, 2 /* GA_ROOT */);
                foreach (var w in windows) if (!w.IsDisposed && w.IsHandleCreated && w.Handle == root) return w;
            }
            catch { }
            return null;
        }

        static int Int(string json, string name)
        {
            int v;
            return int.TryParse(Field(json, name), System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out v) ? v : (int)Number(json, name);
        }

        /* ---------------- Tệp mở từ ngoài (bấm đúp trong Explorer khi app đang chạy) ---------------- */

        /// <summary>Nhận đường dẫn tệp từ lần chạy sau của app: mở ở cửa sổ vừa dùng gần nhất.</summary>
        static void StartPipeServer()
        {
            var t = new System.Threading.Thread(() =>
            {
                while (true)
                {
                    try
                    {
                        using (var srv = new System.IO.Pipes.NamedPipeServerStream(Program.PipeName, System.IO.Pipes.PipeDirection.In))
                        {
                            srv.WaitForConnection();
                            var text = new StreamReader(srv, System.Text.Encoding.UTF8).ReadToEnd();
                            ui.Post(_ => OpenFromOutside(text), null);
                        }
                    }
                    catch { System.Threading.Thread.Sleep(500); }
                }
            }) { IsBackground = true };
            t.Start();
        }

        static void OpenFromOutside(string text)
        {
            var w = lastActive != null && !lastActive.IsDisposed ? lastActive : windows.LastOrDefault(x => !x.IsDisposed);
            if (w == null) return;
            foreach (var rawLine in text.Split(new[] { '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries))
            {
                var line = rawLine.Trim().Trim('"');
                if (line != "--activate" && File.Exists(line)) w.pendingFiles.Add(Path.GetFullPath(line));
            }
            w.BringUp();
            w.FlushFiles();
        }

        /// <summary>Tệp sắp mở đang mở sẵn ở cửa sổ khác: chuyển yêu cầu sang cửa sổ đó (nó sẽ bật đúng thẻ ấy lên),
        /// để một tệp không bị mở ở hai cửa sổ rồi lưu đè lẫn nhau.</summary>
        void RouteOpenFiles()
        {
            foreach (var f in pendingFiles.ToArray())
            {
                var other = windows.FirstOrDefault(w => w != this && !w.IsDisposed && w.appReady && w.docPaths.Contains(f));
                if (other == null) continue;
                pendingFiles.Remove(f);
                other.pendingFiles.Add(f);
                other.BringUp();
                other.FlushFiles();
            }
        }

        /* ---------------- Giao diện báo tình hình của cửa sổ ---------------- */

        void WinDocs(string msg)
        {
            dirtyDocs = (int)Number(msg, "dirty");
            docPaths = new HashSet<string>(From64(Field(msg, "paths64")).Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries), StringComparer.OrdinalIgnoreCase);
            BroadcastWinInfo();
        }

        /// <summary>Báo mọi cửa sổ: app đang có mấy cửa sổ, các cửa sổ KHÁC còn bao nhiêu tệp chưa lưu
        /// (cài bản cập nhật sẽ đóng hết mọi cửa sổ nên giao diện phải hỏi trước).</summary>
        static void BroadcastWinInfo()
        {
            int total = 0;
            foreach (var w in windows) total += w.dirtyDocs;
            foreach (var w in windows)
                if (w.appReady) w.Post("{\"type\":\"win-info\",\"wins\":" + windows.Count + ",\"otherDirty\":" + (total - w.dirtyDocs) + "}");
        }

        /// <summary>Trang vừa sẵn sàng (cửa sổ mới, hoặc trang nạp lại sau khi đổi ngôn ngữ).</summary>
        void OnAppReady(bool reloaded)
        {
            if (reloaded)
            {
                // Các tài liệu của trang cũ không còn: bản tự động lưu của chúng thành bản bỏ lại, trang mới sẽ hỏi khôi phục
                ReleaseAutosaveKeys();
                docPaths.Clear();
                dirtyDocs = 0;
            }
            foreach (var tr in transfers.Values.ToList()) if (tr.Target == this && tr.Given) SendTake(tr);
            BroadcastWinInfo();
        }

        /* ---------------- Bản tự động lưu khi có nhiều cửa sổ ---------------- */

        // Khoá tự động lưu đang được một cửa sổ dùng, và các bản bỏ lại đã đem ra hỏi khôi phục trong lần chạy này.
        // Không có hai danh sách này thì mỗi cửa sổ mới mở sẽ hỏi "khôi phục" chính các tệp đang mở ở cửa sổ khác.
        static readonly Dictionary<string, MainForm> liveKeys = new Dictionary<string, MainForm>();
        static readonly HashSet<string> offeredLeftovers = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void ReleaseAutosaveKeys()
        {
            foreach (var k in liveKeys.Where(p => p.Value == this).Select(p => p.Key).ToList()) liveKeys.Remove(k);
        }

        /// <summary>Bản tự động lưu này có nên đem ra hỏi khôi phục ở cửa sổ đang hỏi không (mỗi bản chỉ hỏi một lần).</summary>
        static bool OfferLeftover(string fileName)
        {
            var cut = fileName.IndexOf('~');
            if (cut > 0 && liveKeys.ContainsKey(fileName.Substring(0, cut))) return false;
            return offeredLeftovers.Add(fileName);
        }

        /* ---------------- Kéo thẻ ra ngoài thanh tiêu đề ---------------- */

        /// <summary>Thẻ đang được kéo ở ngoài thanh tiêu đề: vẽ hình thẻ đi theo chuột, báo cửa sổ nằm dưới chuột để nó hiện vạch chèn.</summary>
        void TabDrag(string msg)
        {
            var state = Field(msg, "state");
            if (state != "out" && state != "move" && state != "over") { HideGhost(); ClearHover(); return; }
            var p = web.PointToScreen(new Point(Int(msg, "cx"), Int(msg, "cy")));
            var over = WindowAt(p);
            if (over == this || (over != null && !over.appReady)) over = null;
            Post("{\"type\":\"tab-over\",\"on\":" + (over != null && CoversStrip(over, p) ? "true" : "false") + "}");
            if (state == "over") return;
            float scale = 1f;
            try { scale = GetDpiForWindow(Handle) / 96f; } catch { }
            if (scale < 0.5f) scale = 1f;
            if (state == "out")
            {
                if (ghost == null || ghost.IsDisposed) ghost = new TabGhost();
                ghost.Set(From64(Field(msg, "name64")), Field(msg, "kind"), scale);
            }
            if (ghost != null && !ghost.IsDisposed)
            {
                ghost.Location = new Point(p.X + (int)(12 * scale), p.Y + (int)(16 * scale));
                if (!ghost.Visible) ghost.Show();
            }
            if (hoverTarget != over) { ClearHover(); hoverTarget = over; }
            if (over != null)
            {
                var c = over.web.PointToClient(p);
                over.Post("{\"type\":\"tab-hover\",\"x\":" + c.X + ",\"y\":" + c.Y + "}");
            }
        }

        /// <summary>Thẻ phải rời hàng ngay dù chuột còn sát thanh tiêu đề của cửa sổ này: cửa sổ kia đang che chính chỗ đó, hoặc chuột
        /// nằm trên hàng thẻ của nó (cùng khoảng với stripDropIndex trong DocTabs.tsx). Còn thân của một cửa sổ nằm phía sau thì không
        /// tính, để kéo ngang đổi chỗ thẻ mà lỡ tay chệch lên một chút không làm thẻ tách ra.</summary>
        bool CoversStrip(MainForm over, Point p)
        {
            if (web.ClientRectangle.Contains(web.PointToClient(p))) return true;
            float s = 1f;
            try { s = GetDpiForWindow(over.Handle) / 96f; } catch { }
            int y = over.web.PointToClient(p).Y;
            return y >= -4 * s && y <= 46 * s;
        }

        static void HideGhost()
        {
            try { if (ghost != null && !ghost.IsDisposed) ghost.Hide(); } catch { }
        }

        static void ClearHover()
        {
            var w = hoverTarget;
            hoverTarget = null;
            if (w != null && !w.IsDisposed) w.Post("{\"type\":\"tab-hover\",\"off\":true}");
        }

        /// <summary>Hỏi trang của cửa sổ này: điểm (trên màn hình) có nằm trên hàng thẻ không, thả vào đó thì chèn ở vị trí nào. -1: không.</summary>
        async System.Threading.Tasks.Task<int> ProbeTabStrip(Point screen)
        {
            if (!appReady || web.CoreWebView2 == null) return -1;
            try
            {
                var c = web.PointToClient(screen);
                var r = await web.CoreWebView2.ExecuteScriptAsync("window.greenLightTabProbe ? window.greenLightTabProbe(" + c.X + "," + c.Y + ") : -1");
                int i;
                return int.TryParse(r, out i) ? i : -1;
            }
            catch { return -1; }
        }

        /// <summary>Thả thẻ. Trả lời giao diện bằng tab-reply: merge (gộp vào cửa sổ dưới chuột), moved (cửa sổ chỉ có một thẻ nên
        /// dời cả cửa sổ), new (mở cửa sổ mới cho thẻ), none (không làm gì).</summary>
        async void TabDrop(string msg)
        {
            string id = Field(msg, "id");
            if (!IsId(id)) return;
            HideGhost();
            ClearHover();
            string how = "none";
            Transfer tr = null;
            try
            {
                bool menu = Field(msg, "menu") == "1", single = Field(msg, "single") == "1";
                string name = From64(Field(msg, "name64"));
                var p = web.PointToScreen(new Point(Int(msg, "cx"), Int(msg, "cy")));
                var grab = new Point(Int(msg, "tx"), Int(msg, "ty"));
                var target = menu ? null : WindowAt(p);
                int index = target != null ? await target.ProbeTabStrip(p) : -1;
                if (IsDisposed) return;
                if (target == this && index >= 0)
                {
                    // Vừa quay về hàng thẻ của chính mình thì nhả chuột ngay, trang chưa kịp nhận tab-over: thẻ về chỗ cũ
                }
                else if (index >= 0 && target != null && !target.IsDisposed)
                {
                    tr = NewTransfer(this, target);
                    target.Post("{\"type\":\"tab-take-start\",\"ref\":\"" + tr.Ref + "\",\"name\":" + JsonString(name) + ",\"index\":" + index + "}");
                    target.BringUp();
                    how = "merge";
                }
                else if (single)
                {
                    // Cửa sổ chỉ có một thẻ: kéo thẻ đi đâu là cả cửa sổ đi theo đó, không mở thêm cửa sổ
                    if (!menu) { PlaceUnder(p, grab); how = "moved"; }
                }
                else
                {
                    tr = NewTransfer(this, null);
                    tr.Name = name;   // cửa sổ mới hiện thẻ chờ mang tên này ngay khi mở
                    var w = new MainForm(null, tr, menu ? CascadeBounds() : BoundsUnder(p, grab, NormalSize()));
                    tr.Target = w;
                    w.Show();
                    w.Activate();
                    how = "new";
                }
            }
            catch (Exception ex)
            {
                OnlyOfficeLog("Không tách được thẻ: " + ex.Message);
                if (tr != null) { transfers.Remove(tr.Ref); if (tr.Target != null && how == "new") try { tr.Target.allowClose = true; tr.Target.Close(); } catch { } }
                tr = null;
                how = "none";
            }
            Post("{\"type\":\"tab-reply\",\"id\":\"" + id + "\",\"how\":\"" + how + "\""
                + (tr != null ? ",\"ref\":\"" + tr.Ref + "\",\"put\":" + JsonString(TabUrl(tr.Ref)) : "") + "}");
        }

        static Transfer NewTransfer(MainForm source, MainForm target)
        {
            var tr = new Transfer { Ref = Guid.NewGuid().ToString("N"), Source = source, Target = target };
            transfers[tr.Ref] = tr;
            return tr;
        }

        static string TabUrl(string reference) => "http://" + LocalFileHost + "/tab/" + reference;
        static string TabDone(string reference, bool ok, string error) =>
            "{\"type\":\"tab-done\",\"ref\":\"" + reference + "\",\"ok\":" + (ok ? "true" : "false") + ",\"error\":" + JsonString(error ?? "") + "}";

        /// <summary>Cỡ của cửa sổ này khi không phóng to (cửa sổ mới tách ra lấy cỡ đó, như trình duyệt)</summary>
        Size NormalSize() => WindowState == FormWindowState.Normal ? Size : RestoreBounds.Size;

        /// <summary>Vị trí cửa sổ sao cho điểm `grab` của vùng trang (chỗ thẻ đầu tiên bị nắm) nằm đúng dưới điểm `p` của màn hình.
        /// Luôn chừa thanh tiêu đề trong vùng làm việc của màn hình để còn nắm kéo được.</summary>
        Rectangle BoundsUnder(Point p, Point grab, Size size)
        {
            int border = GetMetric(32) + GetMetric(92);   // viền trái của cửa sổ (vùng trang bắt đầu sau viền này; phía trên không có viền)
            var wa = Screen.FromPoint(p).WorkingArea;
            size = new Size(Math.Min(size.Width, wa.Width + 2 * border), Math.Min(size.Height, wa.Height + border));
            int x = p.X - grab.X - border, y = p.Y - grab.Y;
            x = Math.Max(wa.Left - size.Width + 220, Math.Min(x, wa.Right - 220));
            y = Math.Max(wa.Top, Math.Min(y, wa.Bottom - 60));
            return new Rectangle(new Point(x, y), size);
        }

        /// <summary>Dời cửa sổ này (đang phóng to thì trả về cỡ thường trước) tới dưới chuột.</summary>
        void PlaceUnder(Point p, Point grab)
        {
            if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
            Bounds = BoundsUnder(p, grab, Size);
        }

        /// <summary>Lệnh "Chuyển sang cửa sổ mới": cửa sổ mới lệch xuống dưới bên phải một chút so với cửa sổ này.</summary>
        Rectangle CascadeBounds()
        {
            var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            var wa = Screen.FromHandle(Handle).WorkingArea;
            int step = GetMetric(4) + GetMetric(33) + GetMetric(92);   // cao bằng một thanh tiêu đề
            var size = new Size(Math.Min(b.Width, wa.Width), Math.Min(b.Height, wa.Height));
            int x = b.X + step, y = b.Y + step;
            if (x + size.Width > wa.Right) x = wa.Left;
            if (y + size.Height > wa.Bottom) y = wa.Top;
            return new Rectangle(new Point(Math.Max(wa.Left, x), Math.Max(wa.Top, y)), size);
        }

        /* ---------------- Giao và nhận thẻ ---------------- */

        /// <summary>Nội dung của thẻ đang chuyển: cửa sổ nguồn gửi lên (POST), cửa sổ đích tải về (GET). Dạng nhị phân, không qua base64.</summary>
        void ServeTab(CoreWebView2 core, CoreWebView2WebResourceRequestedEventArgs a, string reference)
        {
            const string cors = "Access-Control-Allow-Origin: *\r\nCache-Control: no-store";
            Action<int, string> reply = (status, reason) => a.Response = core.Environment.CreateWebResourceResponse(null, status, reason, cors);
            Transfer tr;
            if (!transfers.TryGetValue(reference ?? "", out tr)) { reply(404, "Not Found"); return; }
            var method = (a.Request.Method ?? "GET").ToUpperInvariant();
            try
            {
                if (method == "POST" && tr.Source == this && !tr.Given)
                {
                    using (var ms = new MemoryStream())
                    {
                        var content = a.Request.Content;
                        if (content != null) content.CopyTo(ms);
                        tr.Data = ms.ToArray();
                    }
                    reply(tr.Data.Length > 0 ? 200 : 400, tr.Data.Length > 0 ? "OK" : "Empty");
                }
                else if (method == "GET" && tr.Target == this && tr.Given && tr.Data != null)
                    a.Response = core.Environment.CreateWebResourceResponse(new MemoryStream(tr.Data), 200, "OK", "Content-Type: application/octet-stream\r\n" + cors);
                else reply(403, "Forbidden");
            }
            catch (Exception ex) { OnlyOfficeLog("Lỗi khi chuyển nội dung thẻ: " + ex.Message); try { reply(500, "Error"); } catch { } }
        }

        /// <summary>Cửa sổ nguồn giao thẻ: nội dung đã gửi lên trước đó, đây là phần thông tin (tên, đường dẫn tệp gốc, chế độ, dấu chưa lưu).</summary>
        void TabGive(string msg)
        {
            Transfer tr;
            if (!transfers.TryGetValue(Field(msg, "ref"), out tr) || tr.Source != this || tr.Given) return;
            tr.Name = From64(Field(msg, "name64"));
            tr.Path = From64(Field(msg, "path64"));
            tr.Mode = Field(msg, "mode") == "edit" ? "edit" : "view";
            tr.Direct = Field(msg, "direct") == "1";
            tr.Dirty = Field(msg, "dirty") == "1";
            tr.Empty = Field(msg, "empty") == "1";
            tr.Key = IsId(Field(msg, "key")) ? Field(msg, "key") : "";
            // Đường dự phòng: trang không gửi được nội dung qua POST thì gửi kèm ở đây dạng base64 (trường "data" đứng cuối tin)
            if (!tr.Empty && tr.Data == null)
            {
                try { var b64 = Field(msg, "data"); if (b64.Length > 0) tr.Data = Convert.FromBase64String(b64); } catch { }
            }
            if ((!tr.Empty && tr.Data == null) || tr.Target == null || tr.Target.IsDisposed)
            {
                transfers.Remove(tr.Ref);
                tr.Data = null;
                Post(TabDone(tr.Ref, false, tr.Target == null || tr.Target.IsDisposed ? "closed" : "no data"));
                return;
            }
            tr.Given = true;
            tr.Target.SendTake(tr);
        }

        /// <summary>Bảo trang của cửa sổ này (cửa sổ đích) mở thẻ. Trang chưa sẵn sàng thì gửi sau, lúc trang báo app-ready.</summary>
        void SendTake(Transfer tr)
        {
            if (!appReady || tr.Sent) return;
            tr.Sent = true;
            Post("{\"type\":\"tab-take\",\"ref\":\"" + tr.Ref + "\",\"name\":" + JsonString(tr.Name) + ",\"path\":" + JsonString(tr.Path) + ",\"mode\":\"" + tr.Mode + "\""
                + ",\"direct\":" + (tr.Direct ? "true" : "false") + ",\"dirty\":" + (tr.Dirty ? "true" : "false") + ",\"key\":\"" + tr.Key + "\""
                + (tr.Empty ? ",\"empty\":true" : ",\"url\":" + JsonString(TabUrl(tr.Ref))) + "}");
        }

        /// <summary>Cửa sổ đích báo đã mở xong thẻ (hoặc không mở được): báo lại cửa sổ nguồn để nó bỏ thẻ (hoặc hiện lại thẻ).</summary>
        void TabTaken(string msg)
        {
            Transfer tr;
            if (!transfers.TryGetValue(Field(msg, "ref"), out tr) || tr.Target != this) return;
            transfers.Remove(tr.Ref);
            tr.Data = null;
            bool ok = Field(msg, "ok") == "1";
            // Bản tự động lưu của tài liệu từ nay do cửa sổ này dùng tiếp
            if (ok && tr.Key != "") liveKeys[tr.Key] = this;
            if (tr.Source != null && !tr.Source.IsDisposed) tr.Source.Post(TabDone(tr.Ref, ok, ok ? "" : From64(Field(msg, "error64"))));
        }

        /// <summary>Cửa sổ nguồn không giao được (chụp nội dung lỗi, chờ quá lâu): cửa sổ đích bỏ thẻ chờ.</summary>
        void TabCancel(string reference)
        {
            Transfer tr;
            if (!transfers.TryGetValue(reference ?? "", out tr) || tr.Source != this) return;
            transfers.Remove(tr.Ref);
            tr.Data = null;
            if (tr.Target != null && !tr.Target.IsDisposed) tr.Target.Post("{\"type\":\"tab-take-fail\",\"ref\":\"" + tr.Ref + "\"}");
        }

        /// <summary>Các lệnh về cửa sổ và thẻ. true: đã xử lý.</summary>
        bool OnWindowMessage(string type, string msg)
        {
            switch (type)
            {
                case "win-docs": WinDocs(msg); return true;
                case "tab-drag": TabDrag(msg); return true;
                case "tab-drop": TabDrop(msg); return true;
                case "tab-give": TabGive(msg); return true;
                case "tab-taken": TabTaken(msg); return true;
                case "tab-cancel": TabCancel(Field(msg, "ref")); return true;
                default: return false;
            }
        }
    }

    /// <summary>Hình thẻ đi theo chuột khi thẻ đã được kéo ra khỏi thanh tiêu đề. Không nhận chuột, không giành tiêu điểm.</summary>
    sealed class TabGhost : Form
    {
        string label = "", badge = "";
        Color accent = Color.Gray;
        float scale = 1f;

        public TabGhost()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.White;
            Opacity = 0.96;
            // Không đặt TopMost ở đây: WinForms sẽ kích hoạt cửa sổ khi Show, cửa sổ đang kéo thẻ mất tiêu điểm. Nằm trên cùng nhờ WS_EX_TOPMOST bên dưới.
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                // WS_EX_LAYERED | WS_EX_TRANSPARENT (chuột xuyên qua) | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST
                cp.ExStyle |= 0x00080000 | 0x00000020 | 0x08000000 | 0x00000080 | 0x00000008;
                return cp;
            }
        }

        static GraphicsPath Rounded(RectangleF r, float radius)
        {
            float d = radius * 2;
            var path = new GraphicsPath();
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        /// <summary>Tên tệp và loại tệp (writer, sheets, slides, pdf, image, archive) hiện trên hình thẻ.</summary>
        public void Set(string name, string kind, float dpiScale)
        {
            label = name ?? "";
            scale = dpiScale <= 0 ? 1f : dpiScale;
            switch (kind)
            {
                case "writer": badge = "W"; accent = Color.FromArgb(0x2b, 0x6c, 0xb0); break;
                case "sheets": badge = "E"; accent = Color.FromArgb(0x1e, 0x7a, 0x3c); break;
                case "slides": badge = "P"; accent = Color.FromArgb(0xc2, 0x55, 0x1f); break;
                case "pdf": badge = "PDF"; accent = Color.FromArgb(0xb4, 0x23, 0x18); break;
                case "image": badge = "IMG"; accent = Color.FromArgb(0x0d, 0x7a, 0x6f); break;
                case "archive": badge = "ZIP"; accent = Color.FromArgb(0x8a, 0x53, 0x14); break;
                default: badge = ""; accent = Color.Gray; break;
            }
            int textWidth;
            using (var f = new Font("Segoe UI", 13f * scale, FontStyle.Regular, GraphicsUnit.Pixel))
                textWidth = TextRenderer.MeasureText(label, f, new Size(int.MaxValue, int.MaxValue), TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine).Width;
            int w = (int)Math.Min(300 * scale, 46 * scale + textWidth), h = (int)(32 * scale);
            Size = new Size(Math.Max(w, (int)(90 * scale)), h);
            using (var path = Rounded(new RectangleF(0, 0, Width, Height), 7 * scale)) Region = new Region(path);
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Color.White);
            using (var path = Rounded(new RectangleF(0.5f, 0.5f, Width - 1, Height - 1), 7 * scale))
            using (var pen = new Pen(Color.FromArgb(0xb4, 0xbf, 0xcd)))
                g.DrawPath(pen, path);
            float box = 17 * scale, x = 10 * scale, y = (Height - box) / 2f;
            using (var path = Rounded(new RectangleF(x, y, box, box), 3 * scale))
            using (var b = new SolidBrush(accent))
                g.FillPath(b, path);
            if (badge.Length > 0)
                using (var f = new Font("Segoe UI", (badge.Length > 1 ? 6.5f : 11f) * scale, FontStyle.Bold, GraphicsUnit.Pixel))
                    TextRenderer.DrawText(g, badge, f, Rectangle.Round(new RectangleF(x - scale, y, box + 2 * scale, box)), Color.White,
                        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
            using (var f = new Font("Segoe UI", 13f * scale, FontStyle.Regular, GraphicsUnit.Pixel))
                TextRenderer.DrawText(g, label, f, new Rectangle((int)(x + box + 7 * scale), 0, Width - (int)(x + box + 15 * scale), Height), Color.FromArgb(0x10, 0x20, 0x33),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
        }
    }
}
