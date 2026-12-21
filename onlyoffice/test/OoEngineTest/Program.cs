using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;

namespace GreenLightOffice
{
    /// <summary>Kiểm thử OnlyOfficeEngine (desktop/OnlyOffice.cs) ngoài app: tự kiểm (đổi tệp bằng x2t) hoặc chạy như máy chủ HTTP nội bộ cho Playwright.</summary>
    static class OoEngineTest
    {
        static int Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            if (args.Length < 3) { Console.Error.WriteLine("usage: selftest <root> <cache> <docx> | serve <root> <cache> <port> [www]"); return 2; }
            var engine = new OnlyOfficeEngine(args[1], args[2], m => Console.WriteLine(m));
            if (!engine.Available) { Console.Error.WriteLine("Không thấy lõi ONLYOFFICE trong " + args[1]); return 2; }
            engine.WarmUp();
            if (args[0] == "selftest") return SelfTest(engine, args.Length > 3 ? args[3] : null);
            if (args[0] == "serve") { Serve(engine, int.Parse(args[3]), args.Length > 4 ? args[4] : null); return 0; }
            return 2;
        }

        static string Read(OnlyOfficeEngine.Reply r)
        {
            using (var ms = new MemoryStream()) { r.Body.CopyTo(ms); r.Body.Dispose(); return Encoding.UTF8.GetString(ms.ToArray()); }
        }
        static byte[] ReadBytes(OnlyOfficeEngine.Reply r)
        {
            using (var ms = new MemoryStream()) { r.Body.CopyTo(ms); r.Body.Dispose(); return ms.ToArray(); }
        }
        static void Check(bool ok, string what) { Console.WriteLine((ok ? "PASS " : "FAIL ") + what); if (!ok) failed++; }
        static int failed;

        /// <summary>Mở .docx -> Editor.bin, liệt kê tệp, lưu lại .docx và .odt qua downloadas, lấy danh sách phông và một tệp phông.</summary>
        static int SelfTest(OnlyOfficeEngine engine, string docx)
        {
            var info = engine.Handle("GET", "gl/info", null, null);
            Check(info.Status == 200 && Read(info).Contains("\"ok\":true"), "gl/info");
            if (docx == null || !File.Exists(docx)) { Console.Error.WriteLine("Thiếu tệp .docx để thử"); return 2; }
            var sw = Stopwatch.StartNew();
            var open = engine.Handle("POST", "gl/open?name=" + Uri.EscapeDataString(Path.GetFileName(docx)), "application/octet-stream", File.ReadAllBytes(docx));
            var openText = Read(open);
            Check(open.Status == 200, "gl/open " + sw.ElapsedMilliseconds + " ms " + (open.Status == 200 ? "" : openText));
            if (open.Status != 200) return 1;
            var id = (string)((Dictionary<string, object>)OnlyOfficeEngine.Json.Parse(openText))["id"];
            var files = (Dictionary<string, object>)OnlyOfficeEngine.Json.Parse(Read(engine.Handle("GET", "gl/doc/" + id + "/files", null, null)));
            Check(files.ContainsKey("Editor.bin"), "files: " + files.Count + " tệp, có Editor.bin");
            var bin = ReadBytes(engine.Handle("GET", "10.0.0-1/gl/doc/" + id + "/Editor.bin", null, null));
            Check(bin.Length > 100 && Encoding.ASCII.GetString(bin, 0, 4) == "DOCY", "Editor.bin " + bin.Length + " byte (qua tiền tố phiên bản)");
            foreach (var fmt in new[] { new KeyValuePair<string, int>("docx", 65), new KeyValuePair<string, int>("odt", 67) })
            {
                sw.Restart();
                var cmd = "{\"c\":\"save\",\"id\":\"" + id + "\",\"outputformat\":" + fmt.Value + ",\"title\":\"Kết quả thử." + fmt.Key + "\",\"nobase64\":true,\"savetype\":3,\"saveindex\":1}";
                var dl = engine.Handle("POST", "downloadas/" + id + "?cmd=" + Uri.EscapeDataString(cmd), "application/octet-stream", bin);
                var dlText = Read(dl);
                Check(dl.Status == 200 && dlText.Contains("\"gl\""), "downloadas " + fmt.Key + " " + sw.ElapsedMilliseconds + " ms " + (dl.Status == 200 ? "" : dlText));
                if (dl.Status != 200) continue;
                var gl = (Dictionary<string, object>)((Dictionary<string, object>)OnlyOfficeEngine.Json.Parse(dlText))["gl"];
                var url = (string)gl["url"];
                var res = engine.Handle("GET", url.Substring(OnlyOfficeEngine.BasePath.Length), null, null);
                var bytes = ReadBytes(res);
                Check(res.Status == 200 && bytes.Length > 1000 && bytes[0] == (byte)'P' && bytes[1] == (byte)'K', "tệp " + fmt.Key + " " + bytes.Length + " byte");
            }
            var up = engine.Handle("POST", "upload/" + id + "/x", "image/png", new byte[] { 0x89, 0x50, 0x4e, 0x47 });
            Check(up.Status == 200 && Read(up).Contains("media/gl"), "upload ảnh");
            var fontsJs = Read(engine.Handle("GET", "sdkjs/common/AllFonts.js", null, null));
            var m = System.Text.RegularExpressions.Regex.Match(fontsJs, "__fonts_files\"\\]\\s*=\\s*\\[\\s*\"([^\"]+)\"");
            Check(m.Success, "AllFonts.js (" + fontsJs.Length + " ký tự), phông đầu: " + (m.Success ? m.Groups[1].Value : "?"));
            if (m.Success)
            {
                var font = engine.Handle("GET", "fonts/" + Uri.EscapeDataString(m.Groups[1].Value), null, null);
                var fb = ReadBytes(font);
                Check(font.Status == 200 && fb.Length > 1000, "fonts/" + m.Groups[1].Value + " " + fb.Length + " byte");
            }
            Check(engine.Handle("GET", "web-apps/apps/api/documents/api.js", null, null).Status == 200, "tệp tĩnh api.js");
            Check(engine.Handle("GET", "gl/shim.js", null, null).Status == 200, "tệp tĩnh gl/shim.js");
            Check(engine.Handle("GET", "../converter/x2t", null, null).Status == 400, "chặn đường dẫn ..");
            Check(engine.Handle("GET", "gl/doc/" + id + "/..%2F..%2F..%2Fx", null, null).Status == 400, "chặn .. đã mã hoá");
            Check(engine.Handle("POST", "gl/close/" + id, null, null).Status == 200, "gl/close");
            Check(engine.Handle("GET", "gl/doc/" + id + "/files", null, null).Status == 404, "đã xoá thư mục làm việc");
            Console.WriteLine(failed == 0 ? "TẤT CẢ ĐẠT" : failed + " mục KHÔNG ĐẠT");
            return failed == 0 ? 0 : 1;
        }

        /// <summary>Máy chủ HTTP tối thiểu trên 127.0.0.1 để Playwright mở trình soạn với lõi C# (không dùng trong app).</summary>
        static void Serve(OnlyOfficeEngine engine, int port, string www)
        {
            var listener = new TcpListener(IPAddress.Loopback, port);
            listener.Start();
            Console.WriteLine("listening " + port);
            while (true)
            {
                var client = listener.AcceptTcpClient();
                Task.Run(() => { try { Client(engine, client, www); } catch (Exception e) { Console.WriteLine("client: " + e.Message); } finally { client.Close(); } });
            }
        }

        static void Client(OnlyOfficeEngine engine, TcpClient client, string www)
        {
            client.NoDelay = true;
            var s = client.GetStream();
            while (true)
            {
                // Đọc dòng yêu cầu + tiêu đề
                var head = new MemoryStream();
                int b, state = 0;
                while (state < 4 && (b = s.ReadByte()) >= 0)
                {
                    head.WriteByte((byte)b);
                    state = (b == '\r' && (state == 0 || state == 2)) || (b == '\n' && (state == 1 || state == 3)) ? state + 1 : (b == '\r' ? 1 : 0);
                }
                if (state < 4) return;
                var lines = Encoding.ASCII.GetString(head.ToArray()).Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
                var first = lines[0].Split(' ');
                string method = first[0], target = first[1], ctype = null;
                int length = 0;
                for (int i = 1; i < lines.Length; i++)
                {
                    int c = lines[i].IndexOf(':');
                    if (c < 0) continue;
                    var k = lines[i].Substring(0, c).Trim().ToLowerInvariant(); var v = lines[i].Substring(c + 1).Trim();
                    if (k == "content-length") length = int.Parse(v);
                    else if (k == "content-type") ctype = v;
                }
                var body = new byte[length];
                for (int off = 0; off < length;) { int n = s.Read(body, off, length - off); if (n <= 0) return; off += n; }

                OnlyOfficeEngine.Reply r;
                if (target.StartsWith(OnlyOfficeEngine.BasePath, StringComparison.Ordinal)) r = engine.Handle(method, target.Substring(OnlyOfficeEngine.BasePath.Length), ctype, body);
                else
                {
                    var name = target.Split('?')[0].TrimStart('/');
                    if (name.Length == 0) name = "host.html";
                    var file = www == null || name.Contains("..") ? null : Path.Combine(www, name);
                    r = file != null && File.Exists(file)
                        ? new OnlyOfficeEngine.Reply { ContentType = name.EndsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream", Body = new MemoryStream(File.ReadAllBytes(file)) }
                        : new OnlyOfficeEngine.Reply { Status = 404, ContentType = "text/plain", Body = new MemoryStream(Encoding.ASCII.GetBytes("nf")) };
                }
                using (var ms = new MemoryStream())
                {
                    if (r.Body != null) { r.Body.CopyTo(ms); r.Body.Dispose(); }
                    var sb = new StringBuilder("HTTP/1.1 " + r.Status + " " + OnlyOfficeEngine.Reason(r.Status) + "\r\n");
                    sb.Append("Content-Type: ").Append(r.ContentType).Append("\r\n").Append("Content-Length: ").Append(method == "HEAD" || r.Status == 204 ? 0 : ms.Length).Append("\r\n");
                    foreach (var h in r.Headers) sb.Append(h.Key).Append(": ").Append(h.Value).Append("\r\n");
                    sb.Append("Connection: keep-alive\r\n\r\n");
                    var hb = Encoding.ASCII.GetBytes(sb.ToString());
                    s.Write(hb, 0, hb.Length);
                    if (method != "HEAD" && r.Status != 204) { ms.Position = 0; ms.CopyTo(s); }
                    s.Flush();
                }
            }
        }
    }
}
