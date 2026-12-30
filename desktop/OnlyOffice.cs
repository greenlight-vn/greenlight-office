using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace GreenLightOffice
{
    /// <summary>
    /// Lõi ONLYOFFICE chạy ngay trên máy, không cần Document Server: phục vụ tệp của trình soạn (web-apps, sdkjs)
    /// và các địa chỉ mà trình soạn cần, dùng x2t.exe để đổi tệp. Làm đúng những việc của onlyoffice/server.mjs
    /// (bản Node dùng khi phát triển); hai bên phải giữ cùng địa chỉ và cùng kiểu trả lời:
    ///
    ///   GET  gl/info                    -> { ok, version, build }
    ///   POST gl/open?name=a.docx        -> x2t: tệp -> Editor.bin + media/, trả { id }
    ///   GET  gl/doc/&lt;id&gt;/files          -> { "Editor.bin": url, "media/image1.png": url, ... }
    ///   GET  gl/doc/&lt;id&gt;/&lt;đường dẫn&gt;    -> tệp trong thư mục làm việc của tài liệu
    ///   POST gl/close/&lt;id&gt;              -> xoá thư mục làm việc
    ///   POST gl/imgurls/&lt;id&gt;            -> lưu ảnh dán vào (data: URL hoặc http) vào media/
    ///   POST upload/&lt;id&gt;/...            -> ảnh chèn từ máy
    ///   POST downloadas/&lt;id&gt;?cmd=json   -> trình soạn gửi nội dung (Tải về, Lưu, In): x2t đổi sang .docx/.pdf/...
    ///   GET  gl/dl/&lt;id&gt;/&lt;khoá&gt;/&lt;tên&gt;    -> tệp kết quả của downloadas
    ///   GET  fonts/&lt;tên&gt;                -> tệp phông của máy
    ///   GET  sdkjs/common/AllFonts.js   -> danh sách phông dạng web
    ///   GET  &lt;còn lại&gt;                  -> tệp tĩnh trong &lt;root&gt;\editors
    ///
    /// Lớp này không dùng WinForms hay WebView2 để có thể kiểm thử riêng (desktop/tools/OoEngineTest).
    /// </summary>
    public sealed class OnlyOfficeEngine
    {
        public sealed class Reply
        {
            public int Status = 200;
            public string ContentType = "application/octet-stream";
            public Stream Body;
            public readonly List<KeyValuePair<string, string>> Headers = new List<KeyValuePair<string, string>>();
            public Reply Header(string name, string value) { Headers.Add(new KeyValuePair<string, string>(name, value)); return this; }
        }

        sealed class HttpError : Exception
        {
            public readonly int Status;
            public HttpError(int status, string message) : base(message) { Status = status; }
        }

        /// <summary>Tiền tố đường dẫn trên máy chủ ảo; các địa chỉ trả về cho trình soạn đều bắt đầu bằng tiền tố này.</summary>
        public const string BasePath = "/onlyoffice/";
        // Mã định dạng của x2t (AVS_OFFICESTUDIO_FILE_*)
        const int FmtDocx = 65, FmtPptx = 129, FmtXlsx = 257, FmtPdf = 513, FmtPdfA = 2057, FmtEditorBin = 8193;
        // Bản web của sdkjs chờ phông "odttf": 32 byte đầu XOR với khoá cố định (như Document Server ghi vào /fonts)
        static readonly byte[] FontKey = { 0xA0, 0x66, 0xD6, 0x20, 0x14, 0x96, 0x47, 0xFA, 0x95, 0x69, 0xB8, 0x50, 0xB0, 0x41, 0x49, 0x48 };
        static readonly Regex VersionPrefix = new Regex(@"^\d+\.\d+\.\d+-[\w.]+/", RegexOptions.Compiled);
        static readonly Regex IdRe = new Regex("^[A-Za-z0-9_-]{8,64}$", RegexOptions.Compiled);
        static readonly Regex KeyRe = new Regex("^[A-Za-z0-9_-]{6,40}$", RegexOptions.Compiled);
        static readonly Dictionary<string, string> Mime = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" }, { ".mjs", "text/javascript; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" }, { ".json", "application/json; charset=utf-8" }, { ".svg", "image/svg+xml" },
            { ".png", "image/png" }, { ".jpg", "image/jpeg" }, { ".jpeg", "image/jpeg" }, { ".gif", "image/gif" }, { ".webp", "image/webp" },
            { ".ico", "image/x-icon" }, { ".wasm", "application/wasm" }, { ".woff", "font/woff" }, { ".woff2", "font/woff2" }, { ".ttf", "font/ttf" },
            { ".otf", "font/otf" }, { ".txt", "text/plain; charset=utf-8" }, { ".xml", "application/xml" }, { ".bin", "application/octet-stream" },
            { ".emf", "image/emf" }, { ".wmf", "image/wmf" }, { ".bmp", "image/bmp" }, { ".tif", "image/tiff" }, { ".tiff", "image/tiff" },
            { ".pdf", "application/pdf" },
        };

        readonly string editors, converterDir, x2t, docsDir, fontsDir, bundledFonts;
        readonly Action<string> log;
        readonly object fontsLock = new object();
        readonly Random random = new Random();
        FontSet fonts;
        // Số tệp tĩnh của trình soạn đã trả (gl/info báo lại): để đo xem WebView có dùng lại bản đã lưu đệm không
        long staticServed;
        const string StaticCache = "public, max-age=31536000, immutable";
        public string Version { get; private set; }
        public long Build { get; private set; }

        sealed class FontSet
        {
            /// <summary>Thư mục chứa AllFonts.js + font_selection.bin của bộ này (m_sFontDir của x2t)</summary>
            public string Dir;
            public string NativeAllFonts;
            public byte[] Web;
            public Dictionary<string, string> ByName;
        }

        /// <summary>root: thư mục chứa editors\, converter\ và version.json (bản cài: cạnh GreenLightOffice.exe, trong onlyoffice\).</summary>
        public OnlyOfficeEngine(string root, string cacheDir, Action<string> log = null)
        {
            editors = Path.GetFullPath(Path.Combine(root, "editors"));
            converterDir = Path.GetFullPath(Path.Combine(root, "converter"));
            x2t = Path.Combine(converterDir, Path.DirectorySeparatorChar == '\\' ? "x2t.exe" : "x2t");
            docsDir = Path.GetFullPath(Path.Combine(cacheDir, "docs"));
            fontsDir = Path.GetFullPath(Path.Combine(cacheDir, "fonts"));
            // Phông tiếng Việt đi kèm app (onlyoffice/fonts.json): dùng được cả khi máy chưa cài
            bundledFonts = Path.GetFullPath(Path.Combine(root, "fonts"));
            this.log = log ?? (_ => { });
            try
            {
                var v = Json.Parse(File.ReadAllText(Path.Combine(root, "version.json"), Encoding.UTF8)) as Dictionary<string, object>;
                if (v != null)
                {
                    object o;
                    if (v.TryGetValue("version", out o)) Version = o as string;
                    if (v.TryGetValue("build", out o) && o is double) Build = (long)(double)o;
                }
            }
            catch { /* không có version.json: vẫn chạy, chỉ thiếu số phiên bản */ }
        }

        /// <summary>Có đủ trình soạn và bộ chuyển không (bản cài nhẹ không kèm lõi thì app dùng trình soạn cũ).</summary>
        public bool Available
        {
            get { return File.Exists(x2t) && File.Exists(Path.Combine(editors, "web-apps", "apps", "api", "documents", "api.js")); }
        }

        /// <summary>Gọi khi app khởi động: xoá thư mục làm việc của lần chạy trước và lập sẵn danh sách phông.</summary>
        public void WarmUp()
        {
            try { if (Directory.Exists(docsDir)) Directory.Delete(docsDir, true); } catch { /* tệp đang bị khoá: bỏ qua */ }
            try { GetFonts(); } catch (Exception e) { log("ONLYOFFICE: không lập được danh sách phông: " + e.Message); }
        }

        /* ---------------- Xử lý một yêu cầu ---------------- */

        /// <summary>relUrl: phần sau "/onlyoffice/" (còn mã hoá %, kèm ?query). Không bao giờ ném lỗi: lỗi thành trả lời 4xx/5xx.</summary>
        public Reply Handle(string method, string relUrl, string contentType, byte[] body)
        {
            Reply r;
            try { r = Route((method ?? "GET").ToUpperInvariant(), relUrl ?? "", contentType ?? "", body ?? new byte[0]); }
            catch (HttpError e) { r = Text(e.Status, e.Message); }
            catch (Exception e)
            {
                log("ONLYOFFICE lỗi " + relUrl + ": " + e.Message);
                r = Text(500, e.Message);
            }
            // App GreenLight ở nguồn (origin) khác với trình soạn
            r.Header("Access-Control-Allow-Origin", "*");
            return r;
        }

        Reply Route(string method, string relUrl, string contentType, byte[] body)
        {
            if (method == "OPTIONS")
                return new Reply { Status = 204, Body = new MemoryStream(new byte[0]) }
                    .Header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS").Header("Access-Control-Allow-Headers", "*").Header("Access-Control-Max-Age", "86400");
            string path = relUrl, query = "";
            int q = relUrl.IndexOf('?');
            if (q >= 0) { path = relUrl.Substring(0, q); query = relUrl.Substring(q + 1); }
            int hash = path.IndexOf('#');
            if (hash >= 0) path = path.Substring(0, hash);
            // api.js gắn tiền tố phiên bản (10.0.0-169/web-apps/...) để trình duyệt lưu đệm theo phiên bản: bỏ đi khi tìm tệp
            bool versioned = VersionPrefix.IsMatch(path);
            path = VersionPrefix.Replace(path, "");
            var seg = path.Split('/');
            bool get = method == "GET" || method == "HEAD", post = method == "POST";

            if (seg.Length >= 2 && seg[0] == "gl")
            {
                if (get && seg.Length == 2 && seg[1] == "info")
                    return JsonReply("{\"ok\":true,\"version\":" + Json.Str(Version) + ",\"build\":" + (Build > 0 ? Build.ToString(CultureInfo.InvariantCulture) : "null")
                        + ",\"fontsBuilding\":" + (fontsBuilding && fonts == null ? "true" : "false")
                        + ",\"served\":" + System.Threading.Interlocked.Read(ref staticServed).ToString(CultureInfo.InvariantCulture) + "}");
                if (post && seg.Length == 2 && seg[1] == "open") return Open(Query(query, "name"), body, Query(query, "net") == "1");
                if (post && seg.Length == 2 && seg[1] == "convert") return ConvertFile(Query(query, "name"), Query(query, "to"), body);
                if (get && seg.Length == 4 && seg[1] == "doc" && seg[3] == "files") return JsonReply(ListFiles(seg[2]));
                if (get && seg.Length >= 4 && seg[1] == "doc")
                    return FileReply(DocPath(seg[2], new[] { "out" }.Concat(seg.Skip(3).Select(Uri.UnescapeDataString)).ToArray()));
                if ((post && seg.Length == 3 && seg[1] == "close") || (method == "DELETE" && seg.Length == 3 && seg[1] == "doc"))
                {
                    var dir = DocPath(seg[2]);
                    try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch { /* đang bị khoá: WarmUp lần sau sẽ dọn */ }
                    return JsonReply("{\"ok\":true}");
                }
                if (post && seg.Length == 3 && seg[1] == "imgurls") return ImgUrls(seg[2], body);
                if (get && seg.Length == 5 && seg[1] == "dl")
                {
                    if (!KeyRe.IsMatch(seg[3])) throw new HttpError(400, "bad key");
                    var name = SafeName(Uri.UnescapeDataString(seg[4]));
                    var r = FileReply(DocPath(seg[2], "dl", seg[3], name));
                    r.Header("Content-Disposition", (Query(query, "inline") != null ? "inline" : "attachment") + "; filename*=UTF-8''" + Uri.EscapeDataString(name));
                    r.Header("Cache-Control", "no-store");
                    return r;
                }
            }
            if (post && seg.Length >= 2 && seg[0] == "upload")
            {
                var m = SaveMedia(seg[1], body, ImageExt(contentType));
                return JsonReply("{" + Json.Str(m.Key) + ":" + Json.Str(m.Value) + "}");
            }
            if (post && seg.Length == 2 && seg[0] == "downloadas") return DownloadAs(seg[1], Query(query, "cmd"), body);
            if (get && path == "sdkjs/common/AllFonts.js")
                return new Reply { ContentType = Mime[".js"], Body = new MemoryStream(GetFonts().Web) }.Header("Cache-Control", "no-cache");
            if (get && seg.Length == 2 && seg[0] == "fonts")
            {
                string file;
                if (!GetFonts().ByName.TryGetValue(Uri.UnescapeDataString(seg[1]), out file) || !File.Exists(file)) throw new HttpError(404, "font");
                var data = File.ReadAllBytes(file);
                for (int i = 0; i < 32 && i < data.Length; i++) data[i] ^= FontKey[i % 16];
                // no-store: tệp phông lớn (hàng chục MB) được nhiều khung cùng tải, ghi vào bộ đệm của trình duyệt dễ lỗi
                return new Reply { Body = new MemoryStream(data) }.Header("Cache-Control", "no-store");
            }
            if (!get) throw new HttpError(404, "not found");
            // Tệp tĩnh của trình soạn. Gọi qua tiền tố phiên bản thì nội dung không bao giờ đổi (đổi bản ONLYOFFICE hoặc glRev là đổi
            // tiền tố): cho WebView giữ lâu dài để lần mở tài liệu sau không tải và biên dịch lại hơn 20 MB mã của trình soạn.
            // gl/shim.js và trang .html để nguyên (giống máy chủ Node khi phát triển, nơi các tệp này hay được sửa).
            var reply = FileReply(Inside(editors, seg.Select(Uri.UnescapeDataString).ToArray()));
            System.Threading.Interlocked.Increment(ref staticServed);
            if (versioned && seg[0] != "gl" && !path.EndsWith(".html", StringComparison.OrdinalIgnoreCase)) reply.Header("Cache-Control", StaticCache);
            return reply;
        }

        /* ---------------- Mở tài liệu ---------------- */

        Reply Open(string name, byte[] body, bool net)
        {
            if (string.IsNullOrEmpty(name)) name = "document.docx";
            var ext = Regex.Replace(Path.GetExtension(name).TrimStart('.').ToLowerInvariant(), "[^a-z0-9]", "");
            if (ext.Length == 0) ext = "docx";
            var id = Guid.NewGuid().ToString("N");
            var dir = DocPath(id);
            Directory.CreateDirectory(Path.Combine(dir, "out"));
            var input = Path.Combine(dir, "input." + ext);
            File.WriteAllBytes(input, body);
            var sw = Stopwatch.StartNew();
            try { Convert(input, Path.Combine(dir, "out", "Editor.bin"), FmtEditorBin, Path.Combine(dir, "tmp"), "", net); }
            catch { try { Directory.Delete(dir, true); } catch { } throw; }
            log("ONLYOFFICE: mở " + name + " (" + sw.ElapsedMilliseconds + " ms)");
            return JsonReply("{\"id\":" + Json.Str(id) + "}");
        }

        /// <summary>Đổi tệp ngay trên máy bằng x2t, không gửi đi đâu: định dạng cũ (.doc, .xls, .ppt, .rtf, .odt, .ods, .odp...)
        /// sang .docx / .xlsx / .pptx, hoặc sang .pdf để xem và in.</summary>
        Reply ConvertFile(string name, string to, byte[] body)
        {
            int format;
            switch ((to ?? "").ToLowerInvariant())
            {
                case "docx": format = FmtDocx; break;
                case "xlsx": format = FmtXlsx; break;
                case "pptx": format = FmtPptx; break;
                case "pdf": format = FmtPdf; break;
                default: throw new HttpError(400, "bad format");
            }
            var ext = Regex.Replace(Path.GetExtension(name ?? "").TrimStart('.').ToLowerInvariant(), "[^a-z0-9]", "");
            if (ext.Length == 0) throw new HttpError(400, "bad name");
            if (body == null || body.Length == 0) throw new HttpError(400, "empty file");
            var dir = DocPath("cv" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            var sw = Stopwatch.StartNew();
            try
            {
                var input = Path.Combine(dir, "input." + ext);
                var output = Path.Combine(dir, "output." + to.ToLowerInvariant());
                File.WriteAllBytes(input, body);
                // Bảng tính sang PDF để xem, in: viết số kiểu Việt Nam (1.234,5) như trên màn hình, không thì x2t dùng kiểu Mỹ
                var extra = format == FmtPdf && Regex.IsMatch(ext, "^(xls[xm]?|ods)$") ? "<m_nLcid>1066</m_nLcid>\n" : "";
                Convert(input, output, format, Path.Combine(dir, "tmp"), extra);
                var data = File.ReadAllBytes(output);
                log("ONLYOFFICE: đổi " + name + " -> " + to + " (" + sw.ElapsedMilliseconds + " ms)");
                return new Reply { Body = new MemoryStream(data) }.Header("Cache-Control", "no-store");
            }
            finally { try { Directory.Delete(dir, true); } catch { } }
        }

        string ListFiles(string id)
        {
            var outDir = DocPath(id, "out");
            if (!Directory.Exists(outDir)) throw new HttpError(404, "doc");
            var sb = new StringBuilder("{");
            bool first = true;
            foreach (var f in Directory.EnumerateFiles(outDir, "*", SearchOption.AllDirectories))
            {
                var rel = f.Substring(outDir.Length).TrimStart('\\', '/').Replace('\\', '/');
                // Phần nội dung do trình soạn gửi để xuất tệp (dl-*.bin) không thuộc tài liệu
                if (rel.StartsWith("dl-", StringComparison.Ordinal)) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append(Json.Str(rel)).Append(':').Append(Json.Str(BasePath + "gl/doc/" + id + "/" + string.Join("/", rel.Split('/').Select(Uri.EscapeDataString))));
            }
            return sb.Append('}').ToString();
        }

        /* ---------------- Ảnh ---------------- */

        static string ImageExt(string contentType)
        {
            var m = Regex.Match(contentType ?? "", @"image/([a-z0-9.+-]+)", RegexOptions.IgnoreCase);
            var ext = m.Success ? m.Groups[1].Value.ToLowerInvariant() : "png";
            ext = Regex.Replace(ext.Replace("svg+xml", "svg").Replace("jpeg", "jpg"), "[^a-z0-9]", "");
            return ext.Length == 0 ? "png" : ext;
        }

        /// <summary>Lưu ảnh vào media/ của tài liệu. Trả về (đường dẫn trong tài liệu, địa chỉ để trình soạn tải).</summary>
        KeyValuePair<string, string> SaveMedia(string id, byte[] data, string ext)
        {
            var mediaDir = DocPath(id, "out", "media");
            if (!Directory.Exists(DocPath(id, "out"))) throw new HttpError(404, "doc");
            Directory.CreateDirectory(mediaDir);
            string name;
            lock (random) name = "gl" + DateTime.UtcNow.Ticks.ToString("x") + random.Next(0x10000, 0xFFFFF).ToString("x") + "." + ext;
            File.WriteAllBytes(Path.Combine(mediaDir, name), data);
            return new KeyValuePair<string, string>("media/" + name, BasePath + "gl/doc/" + id + "/media/" + name);
        }

        Reply ImgUrls(string id, byte[] body)
        {
            var urls = Json.Parse(Encoding.UTF8.GetString(body)) as List<object> ?? new List<object>();
            var sb = new StringBuilder("[");
            for (int i = 0; i < urls.Count; i++)
            {
                if (i > 0) sb.Append(',');
                string path = "error", url = "error";
                try
                {
                    var u = urls[i] as string ?? "";
                    byte[] data; string ext;
                    var m = Regex.Match(u, @"^data:image/([a-z0-9.+-]+);base64,(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
                    if (m.Success) { data = System.Convert.FromBase64String(m.Groups[2].Value); ext = ImageExt("image/" + m.Groups[1].Value); }
                    else if (u.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
#pragma warning disable SYSLIB0014
                        using (var wc = new WebClient())
                        {
                            data = wc.DownloadData(u);
                            ext = ImageExt(wc.ResponseHeaders != null ? wc.ResponseHeaders["Content-Type"] : null);
                        }
#pragma warning restore SYSLIB0014
                    }
                    else throw new InvalidOperationException("unsupported");
                    var saved = SaveMedia(id, data, ext);
                    path = saved.Key; url = saved.Value;
                }
                catch (HttpError) { throw; }
                catch { /* ảnh này không lấy được: trình soạn bỏ qua */ }
                sb.Append("{\"url\":").Append(Json.Str(url)).Append(",\"path\":").Append(Json.Str(path)).Append('}');
            }
            return JsonReply(sb.Append(']').ToString());
        }

        /* ---------------- Tải về / Lưu / In ---------------- */

        // Tài liệu lớn được chia nhiều phần: savetype 0 (đầu), 1 (giữa), 2 (cuối); một phần duy nhất là 3.
        Reply DownloadAs(string id, string cmdJson, byte[] body)
        {
            Dictionary<string, object> cmd;
            try { cmd = Json.Parse(cmdJson ?? "{}") as Dictionary<string, object>; } catch { cmd = null; }
            if (cmd == null) throw new HttpError(400, "cmd");
            var dir = DocPath(id);
            if (!Directory.Exists(Path.Combine(dir, "out"))) throw new HttpError(404, "doc");
            var key = cmd.ContainsKey("savekey") ? cmd["savekey"] as string : null;
            if (key == null || !KeyRe.IsMatch(key)) { lock (random) key = "s" + DateTime.UtcNow.Ticks.ToString("x") + random.Next(0x10000, 0xFFFFF).ToString("x"); }
            int saveType = Json.Int(cmd, "savetype", 3);
            // Đặt cạnh media/ vì nội dung PDF tham chiếu ảnh theo đường dẫn tương đối
            var part = Path.Combine(dir, "out", "dl-" + key + ".bin");
            using (var fs = new FileStream(part, saveType == 0 || saveType == 3 ? FileMode.Create : FileMode.Append, FileAccess.Write))
                fs.Write(body, 0, body.Length);
            if (saveType != 2 && saveType != 3) return JsonReply("{\"type\":\"save\",\"status\":\"ok\",\"data\":" + Json.Str(key) + "}");

            var title = SafeName(cmd.ContainsKey("title") ? cmd["title"] as string : null);
            if (title == "document") title = "document.docx";
            var ext = Path.GetExtension(title).TrimStart('.').ToLowerInvariant();
            if (ext.Length == 0) ext = "docx";
            int format = Json.Int(cmd, "outputformat", FmtDocx);
            var extra = new StringBuilder();
            if (format == FmtPdfA) { format = FmtPdf; extra.Append("<m_bIsPDFA>true</m_bIsPDFA>\n"); }
            if (cmd.ContainsKey("codepage") && cmd["codepage"] is double) extra.Append("<m_nCsvTxtEncoding>").Append(Json.Int(cmd, "codepage", 0)).Append("</m_nCsvTxtEncoding>\n");
            if (cmd.ContainsKey("lcid") && cmd["lcid"] is double) extra.Append("<m_nLcid>").Append(Json.Int(cmd, "lcid", 0)).Append("</m_nLcid>\n");
            var outDir = Path.Combine(dir, "dl", key);
            Directory.CreateDirectory(outDir);
            var target = Path.Combine(outDir, title);
            var sw = Stopwatch.StartNew();
            try { Convert(part, target, format, Path.Combine(dir, "tmp"), extra.ToString()); }
            finally { try { File.Delete(part); } catch { } }
            log("ONLYOFFICE: xuất " + title + " (" + sw.ElapsedMilliseconds + " ms)");
            bool inline = cmd.ContainsKey("inline") && cmd["inline"] != null && !(cmd["inline"] is bool && !(bool)cmd["inline"]) && !(cmd["inline"] is double && (double)cmd["inline"] == 0);
            var url = BasePath + "gl/dl/" + id + "/" + key + "/" + Uri.EscapeDataString(title) + (inline ? "?inline=1" : "");
            return JsonReply("{\"type\":\"save\",\"status\":\"ok\",\"data\":" + Json.Str(key) + ",\"gl\":{\"url\":" + Json.Str(url) + ",\"filetype\":" + Json.Str(ext) + "}}");
        }

        /* ---------------- x2t ---------------- */

        static string Xml(string s) { return (s ?? "").Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;"); }

        /// <summary>Giới hạn cho x2t khi đọc tệp lạ:
        /// - không cho kết nối mạng: ảnh liên kết ngoài (TargetMode="External") làm máy tự gọi tới địa chỉ do người gửi tệp đặt
        ///   ngay khi mở, lộ địa chỉ mạng và lúc mở tệp. Chỉ khi người dùng bấm "Tải ảnh" (gl/open?net=1) mới cho kết nối;
        /// - phần XML sau giải nén có mức trần: tệp vài trăm KB có thể cố ý bung ra hàng chục GB làm treo máy.</summary>
        const string NoNetwork = "<options><allowNetworkRequest>false</allowNetworkRequest></options>\n";
        const string SafeOptions =
            "<m_oInputLimits>" +
            "<m_oInputLimit type=\"docx;dotx;docm;dotm\"><m_oZip uncompressed=\"314572800\" template=\"*.xml\"/></m_oInputLimit>" +
            "<m_oInputLimit type=\"xlsx;xltx;xlsm;xltm\"><m_oZip uncompressed=\"838860800\" template=\"*.xml\"/></m_oInputLimit>" +
            "<m_oInputLimit type=\"pptx;ppsx;potx;pptm;ppsm;potm\"><m_oZip uncompressed=\"314572800\" template=\"*.xml\"/></m_oInputLimit>" +
            "</m_oInputLimits>\n";

        /// <summary>Mỗi lần đổi dùng một thư mục tạm riêng rồi xoá: x2t để lại docx_unpacked\... trong thư mục tạm,
        /// dùng lại sẽ làm tệp kết quả lẫn phần thừa của lần đổi trước.</summary>
        public void Convert(string from, string to, int format, string tmp, string extra, bool net = false)
        {
            var f = GetFonts();
            var work = Path.Combine(tmp, "c-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(work);
            try
            {
                var pars = Path.Combine(work, "params.xml");
                File.WriteAllText(pars,
                    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" +
                    "<TaskQueueDataConvert xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" xmlns:xsd=\"http://www.w3.org/2001/XMLSchema\">\n" +
                    "<m_sFileFrom>" + Xml(from) + "</m_sFileFrom>\n" +
                    "<m_sFileTo>" + Xml(to) + "</m_sFileTo>\n" +
                    "<m_nFormatTo>" + format.ToString(CultureInfo.InvariantCulture) + "</m_nFormatTo>\n" +
                    "<m_bIsNoBase64>true</m_bIsNoBase64>\n" +
                    "<m_sAllFontsPath>" + Xml(f.NativeAllFonts) + "</m_sAllFontsPath>\n" +
                    "<m_sFontDir>" + Xml(f.Dir) + "</m_sFontDir>\n" +
                    "<m_sTempDir>" + Xml(work) + "</m_sTempDir>\n" +
                    (net ? "" : NoNetwork) + SafeOptions + (extra ?? "") + "</TaskQueueDataConvert>", new UTF8Encoding(false));
                RunX2t("\"" + pars + "\"");
            }
            finally { try { Directory.Delete(work, true); } catch { } }
            if (!File.Exists(to)) throw new InvalidOperationException("x2t không tạo được tệp kết quả");
        }

        void RunX2t(string args)
        {
            var psi = new ProcessStartInfo(x2t, args)
            {
                WorkingDirectory = converterDir, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true,
            };
            using (var p = new Process { StartInfo = psi })
            {
                var output = new StringBuilder();
                DataReceivedEventHandler collect = (_, e) => { if (e.Data != null) lock (output) { if (output.Length < 4000) output.AppendLine(e.Data); } };
                p.OutputDataReceived += collect;
                p.ErrorDataReceived += collect;
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                if (!p.WaitForExit(180000))
                {
                    try { p.Kill(); } catch { }
                    throw new InvalidOperationException("x2t quá thời gian");
                }
                p.WaitForExit();
                if (p.ExitCode != 0) throw new InvalidOperationException("x2t lỗi " + p.ExitCode + ": " + output.ToString().Trim());
            }
        }

        /* ---------------- Phông chữ ---------------- */

        static IEnumerable<string> SystemFontDirs()
        {
            if (Path.DirectorySeparatorChar != '\\') yield break;
            var win = Environment.GetEnvironmentVariable("WINDIR");
            if (!string.IsNullOrEmpty(win)) yield return Path.Combine(win, "Fonts");
            // Phông người dùng tự cài (Windows 10 1809 trở lên)
            yield return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "Windows", "Fonts");
        }

        /// <summary>Dấu để biết máy vừa cài thêm / gỡ phông: số tệp và ngày sửa mới nhất của các thư mục phông của Windows,
        /// cộng tên + cỡ các phông đi kèm app. Phông đi kèm không tính theo ngày sửa: mỗi lần cập nhật app giải nén lại lõi,
        /// ngày sửa đổi theo mà phông vẫn y hệt, trước đây làm app lập lại danh sách phông (~10 giây) sau mỗi bản cập nhật.</summary>
        string FontStamp()
        {
            long count = 0, newest = 0;
            foreach (var d in SystemFontDirs())
            {
                try
                {
                    foreach (var f in new DirectoryInfo(d).EnumerateFiles())
                    {
                        count++;
                        var tk = f.LastWriteTimeUtc.Ticks;
                        if (tk > newest) newest = tk;
                    }
                }
                catch { /* thư mục không có */ }
            }
            long bundled = 0;
            try
            {
                if (Directory.Exists(bundledFonts))
                    foreach (var f in new DirectoryInfo(bundledFonts).EnumerateFiles().OrderBy(x => x.Name, StringComparer.OrdinalIgnoreCase))
                    {
                        // Không dùng GetHashCode của chuỗi: .NET mới đổi giá trị mỗi lần chạy
                        bundled = unchecked(bundled * 31 + f.Length);
                        foreach (var c in f.Name.ToLowerInvariant()) bundled = unchecked(bundled * 31 + c);
                    }
            }
            catch { }
            return (Version ?? "") + "." + Build + "|" + count + "|" + newest + "|b" + bundled.ToString("x", CultureInfo.InvariantCulture);
        }

        volatile bool fontsBuilding;
        bool rebuildStarted;

        /// <summary>Thư mục của bộ phông ứng với dấu stamp: mỗi lần lập lại dùng thư mục mới, để x2t đang chạy vẫn đọc bộ cũ.</summary>
        string FontSetDir(string stamp)
        {
            uint h = 2166136261;
            foreach (var c in stamp) { h ^= c; h *= 16777619; }
            return Path.Combine(fontsDir, "set-" + h.ToString("x8", CultureInfo.InvariantCulture));
        }

        static bool FontSetComplete(string dir)
        {
            return File.Exists(Path.Combine(dir, "AllFonts.js")) && File.Exists(Path.Combine(dir, "font_selection.bin"))
                && File.Exists(Path.Combine(dir, "gl-stamp.txt"));
        }

        void BuildFontSet(string dir, string stamp)
        {
            fontsBuilding = true;
            try
            {
                try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch { }
                Directory.CreateDirectory(dir);
                log("ONLYOFFICE: đang lập danh sách phông...");
                var sw = Stopwatch.StartNew();
                RunX2t("-create-allfonts \"" + dir.TrimEnd('\\') + "\"" + (Directory.Exists(bundledFonts) ? " \"" + bundledFonts.TrimEnd('\\') + "\"" : ""));
                if (!File.Exists(Path.Combine(dir, "AllFonts.js"))) throw new InvalidOperationException("x2t không lập được AllFonts.js");
                // Ghi dấu sau cùng: có dấu nghĩa là bộ phông đã lập xong
                File.WriteAllText(Path.Combine(dir, "gl-stamp.txt"), stamp);
                log("ONLYOFFICE: xong danh sách phông (" + sw.ElapsedMilliseconds + " ms)");
            }
            finally { fontsBuilding = false; }
        }

        /// <summary>Bộ phông đã lập trước đây (mới nhất), dùng tạm trong lúc lập bộ mới. Gồm cả cách lưu cũ (tệp nằm thẳng trong fonts\).</summary>
        string LatestFontSet(string except)
        {
            var dirs = new List<string>();
            try { dirs.AddRange(Directory.GetDirectories(fontsDir, "set-*")); } catch { }
            dirs.Add(fontsDir);
            return dirs.Where(d => !string.Equals(d, except, StringComparison.OrdinalIgnoreCase) && FontSetComplete(d))
                .OrderByDescending(d => { try { return File.GetLastWriteTimeUtc(Path.Combine(d, "gl-stamp.txt")); } catch { return DateTime.MinValue; } })
                .FirstOrDefault();
        }

        /// <summary>Xoá các bộ phông cũ (bộ x2t đang đọc thì bị khoá, để lần sau).</summary>
        void CleanFontSets(string keep)
        {
            try
            {
                foreach (var d in Directory.GetDirectories(fontsDir, "set-*"))
                    if (!string.Equals(d, keep, StringComparison.OrdinalIgnoreCase)) try { Directory.Delete(d, true); } catch { }
                foreach (var n in new[] { "AllFonts.js", "font_selection.bin", "fonts.log", "gl-stamp.txt" })
                    try { File.Delete(Path.Combine(fontsDir, n)); } catch { }
            }
            catch { }
        }

        /// <summary>Danh sách phông của máy: "x2t -create-allfonts" lập AllFonts.js (đường dẫn đầy đủ) + font_selection.bin cho x2t;
        /// bản web (tên tệp) cho trình soạn; fonts/&lt;tên&gt; trả đúng tệp phông đó.
        /// Danh sách đã cũ (vừa cài thêm phông, vừa cập nhật lõi) mà còn bộ trước: dùng ngay bộ trước, lập bộ mới ở luồng nền,
        /// để việc mở tài liệu không phải chờ ~10 giây. Chỉ lần chạy đầu tiên (chưa có bộ nào) mới phải chờ.</summary>
        FontSet GetFonts()
        {
            lock (fontsLock)
            {
                if (fonts != null) return fonts;
                var stamp = FontStamp();
                var dir = FontSetDir(stamp);
                if (FontSetComplete(dir) && File.ReadAllText(Path.Combine(dir, "gl-stamp.txt")) == stamp)
                {
                    fonts = LoadFontSet(dir);
                    return fonts;
                }
                var old = LatestFontSet(dir);
                if (old != null && !rebuildStarted)
                {
                    try
                    {
                        var set = LoadFontSet(old);
                        rebuildStarted = true;
                        System.Threading.ThreadPool.QueueUserWorkItem(_ =>
                        {
                            try
                            {
                                BuildFontSet(dir, stamp);
                                var fresh = LoadFontSet(dir);
                                lock (fontsLock) fonts = fresh;
                                CleanFontSets(dir);
                            }
                            catch (Exception e) { log("ONLYOFFICE: không lập lại được danh sách phông: " + e.Message); }
                        });
                        fonts = set;
                        return fonts;
                    }
                    catch (Exception e) { log("ONLYOFFICE: bộ phông cũ hỏng: " + e.Message); }
                }
                BuildFontSet(dir, stamp);
                fonts = LoadFontSet(dir);
                CleanFontSets(dir);
                return fonts;
            }
        }

        static FontSet LoadFontSet(string dir)
        {
            var native = Path.Combine(dir, "AllFonts.js");
            var js = File.ReadAllText(native, Encoding.UTF8).TrimStart('\uFEFF');
            var m = Regex.Match(js, @"(window\[""__fonts_files""\]\s*=\s*)(\[[\s\S]*?\]);");
            if (!m.Success) throw new InvalidOperationException("AllFonts.js không đúng định dạng");
            var files = Json.Parse(m.Groups[2].Value) as List<object> ?? new List<object>();
            var byName = new Dictionary<string, string>(StringComparer.Ordinal);
            var names = new List<string>();
            foreach (var o in files)
            {
                var p = o as string ?? "";
                var baseName = p.Substring(p.LastIndexOfAny(new[] { '/', '\\' }) + 1);
                var name = baseName;
                for (int i = 1; byName.ContainsKey(name); i++) name = i + "_" + baseName;
                byName[name] = p;
                names.Add(name);
            }
            var web = js.Substring(0, m.Index) + m.Groups[1].Value + "[" + string.Join(",\n", names.Select(Json.Str)) + "];" + js.Substring(m.Index + m.Length);
            return new FontSet { Dir = dir, NativeAllFonts = native, Web = new UTF8Encoding(false).GetBytes(web), ByName = byName };
        }

        /* ---------------- Tiện ích ---------------- */

        string DocPath(string id, params string[] rest)
        {
            if (!IdRe.IsMatch(id ?? "")) throw new HttpError(400, "bad id");
            return Inside(Path.Combine(docsDir, id), rest);
        }

        /// <summary>Ghép đường dẫn và bảo đảm kết quả vẫn nằm trong thư mục gốc (chặn "..").</summary>
        static string Inside(string root, string[] parts)
        {
            var full = Path.GetFullPath(root);
            var p = full;
            foreach (var part in parts)
            {
                if (part.Length == 0) continue;
                if (part.IndexOfAny(new[] { '\\', ':', '\0' }) >= 0) throw new HttpError(400, "bad path");
                p = Path.Combine(p, part);
            }
            p = Path.GetFullPath(p);
            if (p != full && !p.StartsWith(full.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.Ordinal)) throw new HttpError(400, "bad path");
            return p;
        }

        /// <summary>Tên tệp an toàn để ghi vào thư mục làm việc (không dấu gạch chéo, không ký tự Windows cấm).</summary>
        static string SafeName(string name)
        {
            var n = Regex.Replace(name ?? "", "[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
            n = Regex.Replace(n, @"^\.+", "").Trim();
            if (n.Length > 120) n = n.Substring(n.Length - 120);
            return n.Length == 0 ? "document" : n;
        }

        static string Query(string query, string name)
        {
            foreach (var kv in (query ?? "").Split('&'))
            {
                int eq = kv.IndexOf('=');
                var k = eq < 0 ? kv : kv.Substring(0, eq);
                if (Uri.UnescapeDataString(k) == name) return eq < 0 ? "" : Uri.UnescapeDataString(kv.Substring(eq + 1).Replace('+', ' '));
            }
            return null;
        }

        static Reply Text(int status, string message)
        {
            return new Reply { Status = status, ContentType = "text/plain; charset=utf-8", Body = new MemoryStream(Encoding.UTF8.GetBytes(message ?? "error")) };
        }

        static Reply JsonReply(string json)
        {
            return new Reply { ContentType = Mime[".json"], Body = new MemoryStream(Encoding.UTF8.GetBytes(json)) }.Header("Cache-Control", "no-store");
        }

        static Reply FileReply(string path)
        {
            if (!File.Exists(path)) throw new HttpError(404, "not found");
            string type;
            if (!Mime.TryGetValue(Path.GetExtension(path), out type)) type = "application/octet-stream";
            return new Reply { ContentType = type, Body = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete) };
        }

        public static string Reason(int status)
        {
            switch (status)
            {
                case 200: return "OK";
                case 204: return "No Content";
                case 400: return "Bad Request";
                case 404: return "Not Found";
                default: return status >= 500 ? "Internal Server Error" : "Error";
            }
        }

        /// <summary>JSON tối thiểu (đối tượng, mảng, chuỗi, số, true/false/null): đủ cho lệnh của trình soạn, không cần thêm thư viện.</summary>
        public static class Json
        {
            public static string Str(string s)
            {
                if (s == null) return "null";
                var sb = new StringBuilder("\"");
                foreach (var c in s)
                {
                    switch (c)
                    {
                        case '"': sb.Append("\\\""); break;
                        case '\\': sb.Append("\\\\"); break;
                        case '\n': sb.Append("\\n"); break;
                        case '\r': sb.Append("\\r"); break;
                        case '\t': sb.Append("\\t"); break;
                        default:
                            if (c < 0x20 || c == '\u2028' || c == '\u2029') sb.Append("\\u").Append(((int)c).ToString("x4"));
                            else sb.Append(c);
                            break;
                    }
                }
                return sb.Append('"').ToString();
            }

            public static int Int(Dictionary<string, object> o, string key, int fallback)
            {
                object v;
                if (o == null || !o.TryGetValue(key, out v) || !(v is double)) return fallback;
                var d = (double)v;
                return d >= int.MinValue && d <= int.MaxValue ? (int)d : fallback;
            }

            public static object Parse(string text)
            {
                int i = 0;
                var v = Value(text ?? "", ref i);
                Ws(text ?? "", ref i);
                if (i != (text ?? "").Length) throw new FormatException("JSON");
                return v;
            }

            static void Ws(string s, ref int i) { while (i < s.Length && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r' || s[i] == '\uFEFF')) i++; }

            static object Value(string s, ref int i)
            {
                Ws(s, ref i);
                if (i >= s.Length) throw new FormatException("JSON");
                char c = s[i];
                if (c == '{')
                {
                    var o = new Dictionary<string, object>(StringComparer.Ordinal);
                    i++; Ws(s, ref i);
                    if (i < s.Length && s[i] == '}') { i++; return o; }
                    while (true)
                    {
                        Ws(s, ref i);
                        var k = String(s, ref i);
                        Ws(s, ref i);
                        if (i >= s.Length || s[i] != ':') throw new FormatException("JSON");
                        i++;
                        o[k] = Value(s, ref i);
                        Ws(s, ref i);
                        if (i < s.Length && s[i] == ',') { i++; continue; }
                        if (i < s.Length && s[i] == '}') { i++; return o; }
                        throw new FormatException("JSON");
                    }
                }
                if (c == '[')
                {
                    var a = new List<object>();
                    i++; Ws(s, ref i);
                    if (i < s.Length && s[i] == ']') { i++; return a; }
                    while (true)
                    {
                        a.Add(Value(s, ref i));
                        Ws(s, ref i);
                        if (i < s.Length && s[i] == ',') { i++; continue; }
                        if (i < s.Length && s[i] == ']') { i++; return a; }
                        throw new FormatException("JSON");
                    }
                }
                if (c == '"') return String(s, ref i);
                if (string.CompareOrdinal(s, i, "true", 0, 4) == 0) { i += 4; return true; }
                if (string.CompareOrdinal(s, i, "false", 0, 5) == 0) { i += 5; return false; }
                if (string.CompareOrdinal(s, i, "null", 0, 4) == 0) { i += 4; return null; }
                int st = i;
                while (i < s.Length && (char.IsDigit(s[i]) || s[i] == '-' || s[i] == '+' || s[i] == '.' || s[i] == 'e' || s[i] == 'E')) i++;
                if (i == st) throw new FormatException("JSON");
                return double.Parse(s.Substring(st, i - st), NumberStyles.Float, CultureInfo.InvariantCulture);
            }

            static string String(string s, ref int i)
            {
                if (i >= s.Length || s[i] != '"') throw new FormatException("JSON");
                var sb = new StringBuilder();
                i++;
                while (i < s.Length)
                {
                    char c = s[i++];
                    if (c == '"') return sb.ToString();
                    if (c != '\\') { sb.Append(c); continue; }
                    if (i >= s.Length) break;
                    c = s[i++];
                    switch (c)
                    {
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'u':
                            if (i + 4 > s.Length) throw new FormatException("JSON");
                            sb.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture));
                            i += 4;
                            break;
                        default: sb.Append(c); break;
                    }
                }
                throw new FormatException("JSON");
            }
        }
    }
}
