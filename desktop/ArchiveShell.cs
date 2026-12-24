using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;
using SharpCompress.Archives;
using SharpCompress.Common;
using SharpCompress.Readers;

namespace GreenLightOffice
{
    /// <summary>
    /// Menu chuột phải Windows Explorer "GreenLight ZIP" (cho .zip, .rar, thư mục và tệp)
    /// cùng các lệnh giải nén / nén trực tiếp ngoại tuyến.
    /// </summary>
    static class ArchiveShell
    {
        const string Classes = @"Software\Classes\";
        const string SubKeyName = "GreenLightZip";
        const string CompressFileSubKeyName = "GreenLightZipCompress";

        static readonly string[] ArchiveMenus = {
            Classes + @"SystemFileAssociations\.zip\shell\" + SubKeyName,
            Classes + @"SystemFileAssociations\.rar\shell\" + SubKeyName,
        };

        public static void Register(string exe)
        {
            var r = Registry.CurrentUser;
            var icon = exe + ",0";

            foreach (var rootPath in ArchiveMenus)
            {
                try { r.DeleteSubKeyTree(rootPath, false); } catch { }
                using (var root = r.CreateSubKey(rootPath))
                {
                    root.SetValue("MUIVerb", "GreenLight ZIP");
                    root.SetValue("Icon", icon);
                    root.SetValue("SubCommands", "");
                    AddSubCommand(root, "01_open", "Mở bằng GreenLight Office", icon, $"\"{exe}\" \"%1\"");
                    AddSubCommand(root, "02_extract_here", "Giải nén tại đây (Extract Here)", icon, $"\"{exe}\" --extract-here \"%1\"");
                    AddSubCommand(root, "03_extract_folder", "Giải nén vào thư mục riêng (Extract to folder\\)", icon, $"\"{exe}\" --extract-folder \"%1\"");
                    AddSubCommand(root, "04_extract_to", "Giải nén đến… (Extract files…)", icon, $"\"{exe}\" --extract-to \"%1\"");
                }
            }

            RegisterCompressMenu(r, Classes + @"Directory\shell\" + SubKeyName, "GreenLight ZIP", icon, exe);
            RegisterCompressMenu(r, Classes + @"*\shell\" + CompressFileSubKeyName, "Nén với GreenLight ZIP", icon, exe);
        }

        public static void Unregister()
        {
            var r = Registry.CurrentUser;
            foreach (var path in ArchiveMenus)
                try { r.DeleteSubKeyTree(path, false); } catch { }
            try { r.DeleteSubKeyTree(Classes + @"Directory\shell\" + SubKeyName, false); } catch { }
            try { r.DeleteSubKeyTree(Classes + @"*\shell\" + CompressFileSubKeyName, false); } catch { }
        }

        static void RegisterCompressMenu(RegistryKey r, string rootPath, string title, string icon, string exe)
        {
            try { r.DeleteSubKeyTree(rootPath, false); } catch { }
            using (var root = r.CreateSubKey(rootPath))
            {
                root.SetValue("MUIVerb", title);
                root.SetValue("Icon", icon);
                root.SetValue("SubCommands", "");
                AddSubCommand(root, "01_compress", "Nén thành tệp .zip", icon, $"\"{exe}\" --compress-zip \"%1\"");
                AddSubCommand(root, "02_compress_to", "Nén thành .zip vào vị trí khác…", icon, $"\"{exe}\" --compress-to \"%1\"");
            }
        }

        static void AddSubCommand(RegistryKey root, string keyName, string label, string icon, string cmd)
        {
            using (var k = root.CreateSubKey(@"shell\" + keyName))
            {
                k.SetValue("MUIVerb", label);
                k.SetValue("Icon", icon);
                using (var c = k.CreateSubKey("command")) c.SetValue("", cmd);
            }
        }

        public static bool TryHandleArgs(string[] args)
        {
            if (args == null || args.Length == 0) return false;
            string op = null;
            string target = null;
            bool quiet = false;
            foreach (var raw in args)
            {
                if (raw == "--quiet") { quiet = true; continue; }
                if (raw == "--extract-here" || raw == "--extract-folder" || raw == "--extract-to"
                    || raw == "--compress-zip" || raw == "--compress-to")
                {
                    op = raw;
                    continue;
                }
                if (target == null && !raw.StartsWith("--")) target = raw;
            }
            if (op == null) return false;

            if (!quiet)
            {
                Program.EnableHighDpi();
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
            }

            if (string.IsNullOrWhiteSpace(target))
            {
                if (!quiet) MessageBox.Show("Không tìm thấy đường dẫn tệp hoặc thư mục.", "GreenLight ZIP", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                Environment.ExitCode = 1;
                return true;
            }

            string fullPath;
            try { fullPath = Path.GetFullPath(target.TrimEnd('\\')); }
            catch (Exception ex)
            {
                if (!quiet) MessageBox.Show("Đường dẫn không hợp lệ:\n" + ex.Message, "GreenLight ZIP", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Environment.ExitCode = 1;
                return true;
            }
            // Giữ lại dấu ổ đĩa gốc nếu là "C:"
            if (fullPath.Length == 2 && fullPath[1] == ':') fullPath += "\\";

            if (op == "--extract-here" || op == "--extract-folder" || op == "--extract-to")
            {
                if (!File.Exists(fullPath))
                {
                    if (!quiet) MessageBox.Show("Không tìm thấy tệp nén:\n" + fullPath, "GreenLight ZIP", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    Environment.ExitCode = 1;
                    return true;
                }
                var baseDir = Path.GetDirectoryName(fullPath) ?? Environment.CurrentDirectory;
                string destDir;
                if (op == "--extract-here")
                {
                    destDir = baseDir;
                }
                else if (op == "--extract-folder")
                {
                    var folderName = Path.GetFileNameWithoutExtension(fullPath);
                    if (string.IsNullOrWhiteSpace(folderName)) folderName = "Extracted";
                    destDir = Path.Combine(baseDir, folderName);
                }
                else
                {
                    if (quiet)
                    {
                        destDir = Path.Combine(baseDir, Path.GetFileNameWithoutExtension(fullPath));
                    }
                    else
                    {
                        using (var fbd = new FolderBrowserDialog
                        {
                            Description = $"Chọn thư mục giải nén cho \"{Path.GetFileName(fullPath)}\"",
                            SelectedPath = baseDir,
                            ShowNewFolderButton = true,
                        })
                        {
                            if (fbd.ShowDialog() != DialogResult.OK || string.IsNullOrWhiteSpace(fbd.SelectedPath))
                                return true;
                            destDir = fbd.SelectedPath;
                        }
                    }
                }
                RunExtract(fullPath, destDir, op != "--extract-here", quiet);
                return true;
            }

            // Nén .zip
            if (!File.Exists(fullPath) && !Directory.Exists(fullPath))
            {
                if (!quiet) MessageBox.Show("Không tìm thấy tệp hoặc thư mục cần nén:\n" + fullPath, "GreenLight ZIP", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                Environment.ExitCode = 1;
                return true;
            }

            var parentDir = Path.GetDirectoryName(fullPath) ?? fullPath;
            var itemName = Directory.Exists(fullPath)
                ? new DirectoryInfo(fullPath).Name
                : Path.GetFileNameWithoutExtension(fullPath);
            if (string.IsNullOrWhiteSpace(itemName)) itemName = "Archive";

            string zipPath;
            if (op == "--compress-zip" || quiet)
            {
                zipPath = UniqueZipPath(parentDir, itemName);
            }
            else
            {
                using (var sfd = new SaveFileDialog
                {
                    Title = "Lưu tệp nén ZIP",
                    Filter = "Tệp nén ZIP (*.zip)|*.zip",
                    InitialDirectory = parentDir,
                    FileName = itemName + ".zip",
                })
                {
                    if (sfd.ShowDialog() != DialogResult.OK || string.IsNullOrWhiteSpace(sfd.FileName))
                        return true;
                    zipPath = sfd.FileName;
                }
            }

            RunCompress(fullPath, zipPath, quiet);
            return true;
        }

        static string UniqueZipPath(string dir, string baseName)
        {
            var candidate = Path.Combine(dir, baseName + ".zip");
            for (int n = 2; File.Exists(candidate); n++)
                candidate = Path.Combine(dir, $"{baseName} ({n}).zip");
            return candidate;
        }

        static void RunExtract(string archivePath, string destDir, bool openFolderAfter, bool quiet)
        {
            string password = null;
            for (int attempt = 0; attempt < 4; attempt++)
            {
                try
                {
                    int extracted = 0;
                    ExecuteWithUi(
                        $"Giải nén {Path.GetFileName(archivePath)}",
                        quiet,
                        (report, ct) => extracted = ExtractArchive(archivePath, destDir, password, report, ct)
                    );
                    if (!quiet && openFolderAfter && Directory.Exists(destDir))
                        try { System.Diagnostics.Process.Start("explorer.exe", "\"" + destDir + "\""); } catch { }
                    return;
                }
                catch (OperationCanceledException)
                {
                    return;
                }
                catch (Exception ex) when (IsPasswordError(ex))
                {
                    if (quiet || attempt >= 3)
                    {
                        if (!quiet) MessageBox.Show("Sai mật khẩu hoặc không mở được tệp nén có mật khẩu.", "GreenLight ZIP", MessageBoxButtons.OK, MessageBoxIcon.Error);
                        Environment.ExitCode = 1;
                        return;
                    }
                    password = PromptPassword(Path.GetFileName(archivePath), attempt > 0);
                    if (password == null) return;
                }
                catch (Exception ex)
                {
                    if (!quiet) MessageBox.Show("Không giải nén được:\n" + ex.Message, "GreenLight ZIP", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    Environment.ExitCode = 1;
                    return;
                }
            }
        }

        static void RunCompress(string sourcePath, string zipPath, bool quiet)
        {
            try
            {
                ExecuteWithUi(
                    $"Đang nén thành {Path.GetFileName(zipPath)}",
                    quiet,
                    (report, ct) => CompressToZip(sourcePath, zipPath, report, ct)
                );
                if (!quiet && File.Exists(zipPath))
                    try { System.Diagnostics.Process.Start("explorer.exe", "/select,\"" + zipPath + "\""); } catch { }
            }
            catch (OperationCanceledException)
            {
                try { if (File.Exists(zipPath)) File.Delete(zipPath); } catch { }
            }
            catch (Exception ex)
            {
                try { if (File.Exists(zipPath)) File.Delete(zipPath); } catch { }
                if (!quiet) MessageBox.Show("Không nén được tệp:\n" + ex.Message, "GreenLight ZIP", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Environment.ExitCode = 1;
            }
        }

        static bool IsPasswordError(Exception ex)
        {
            for (var cur = ex; cur != null; cur = cur.InnerException)
            {
                if (cur is SharpCompress.Common.CryptographicException) return true;
                var msg = cur.Message ?? "";
                if (msg.IndexOf("password", StringComparison.OrdinalIgnoreCase) >= 0
                    || msg.IndexOf("encrypted", StringComparison.OrdinalIgnoreCase) >= 0)
                    return true;
            }
            return false;
        }

        static string PromptPassword(string fileName, bool retry)
        {
            using (var f = new Form
            {
                Text = "GreenLight ZIP — Mật khẩu",
                FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false,
                MinimizeBox = false,
                StartPosition = FormStartPosition.CenterScreen,
                ClientSize = new Size(360, 140),
            })
            {
                try { f.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
                var lbl = new Label
                {
                    Left = 14,
                    Top = 14,
                    Width = 332,
                    Height = 32,
                    Text = retry ? $"Sai mật khẩu. Nhập lại mật khẩu cho \"{fileName}\":" : $"Tệp \"{fileName}\" có mật khẩu bảo vệ:",
                };
                var box = new TextBox { Left = 14, Top = 50, Width = 332, UseSystemPasswordChar = true };
                var ok = new Button { Text = "Giải nén", Left = 186, Top = 92, Width = 78, DialogResult = DialogResult.OK };
                var cancel = new Button { Text = "Hủy", Left = 270, Top = 92, Width = 76, DialogResult = DialogResult.Cancel };
                f.Controls.AddRange(new Control[] { lbl, box, ok, cancel });
                f.AcceptButton = ok;
                f.CancelButton = cancel;
                return f.ShowDialog() == DialogResult.OK ? box.Text : null;
            }
        }

        static int ExtractArchive(string archivePath, string destDir, string password, Action<int, string> report, CancellationToken ct)
        {
            Directory.CreateDirectory(destDir);
            var rootFull = Path.GetFullPath(destDir);
            var rootWithSep = rootFull.EndsWith(Path.DirectorySeparatorChar.ToString()) ? rootFull : rootFull + Path.DirectorySeparatorChar;
            var opts = new ReaderOptions
            {
                Password = password,
                ArchiveEncoding = new ArchiveEncoding { Default = Encoding.UTF8 },
            };

            using (var archive = ArchiveFactory.Open(archivePath, opts))
            {
                var allEntries = archive.Entries.ToList();
                if (password == null && allEntries.Any(e => e.IsEncrypted))
                    throw new SharpCompress.Common.CryptographicException("Archive requires a password.");

                int totalFiles = Math.Max(1, allEntries.Count(e => !e.IsDirectory));
                int done = 0;
                var zone = ReadZone(archivePath);
                // Tệp do chính lượt này tạo ra: sai mật khẩu thì bỏ đi để lượt nhập lại không ra bản trùng "(2)"
                var made = new System.Collections.Generic.List<string>();
                string current = null;

                try
                {
                using (var reader = archive.ExtractAllEntries())
                {
                    while (reader.MoveToNextEntry())
                    {
                        ct.ThrowIfCancellationRequested();
                        var entry = reader.Entry;
                        var target = SafeDestPath(rootFull, rootWithSep, entry.Key);
                        if (target == null) continue;

                        if (entry.IsDirectory)
                        {
                            Directory.CreateDirectory(target);
                            continue;
                        }

                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        report(Math.Min(99, done * 100 / totalFiles), entry.Key ?? Path.GetFileName(target));
                        // Không ghi đè tệp đang có: đặt tên khác như Explorer ("bao-cao (2).docx")
                        target = FreeName(target);
                        using (var fs = new FileStream(target, FileMode.CreateNew, FileAccess.Write))
                        {
                            made.Add(target); current = target;
                            reader.WriteEntryTo(fs);
                        }
                        current = null;
                        if (zone != null) CopyZone(zone, target);

                        if (entry.LastModifiedTime.HasValue)
                        {
                            try { File.SetLastWriteTime(target, entry.LastModifiedTime.Value); } catch { }
                        }
                        done++;
                        report(Math.Min(100, done * 100 / totalFiles), entry.Key ?? Path.GetFileName(target));
                    }
                }
                }
                catch (Exception ex)
                {
                    // Tệp đang ghi dở là tệp hỏng; sai mật khẩu thì mọi tệp của lượt này (chưa từng có trước đó) đều làm lại
                    if (!IsPasswordError(ex)) made.RemoveAll(f => f != current);
                    foreach (var f in made) try { File.Delete(f); } catch { }
                    throw;
                }
                return done;
            }
        }

        static string FreeName(string path)
        {
            if (!File.Exists(path) && !Directory.Exists(path)) return path;
            string dir = Path.GetDirectoryName(path), name = Path.GetFileNameWithoutExtension(path), ext = Path.GetExtension(path);
            for (int i = 2; ; i++)
            {
                var p = Path.Combine(dir, name + " (" + i + ")" + ext);
                if (!File.Exists(p) && !Directory.Exists(p)) return p;
            }
        }

        // Tệp nén tải từ Internet mang dấu "Zone.Identifier" (luồng dữ liệu phụ của NTFS). Giải nén phải chép dấu này sang tệp con,
        // nếu không Windows không còn cảnh báo khi chạy chương trình lấy từ tệp nén đó, và Office mở macro không qua Chế độ xem Được bảo vệ.
        // .NET Framework không mở được đường dẫn có luồng phụ nên gọi thẳng CreateFile.
        [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode, SetLastError = true)]
        static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint mode, uint flags, IntPtr template);
        static byte[] ReadZone(string path)
        {
            try
            {
                using (var h = CreateFile(path + ":Zone.Identifier", 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero))
                {
                    if (h.IsInvalid) return null;
                    using (var fs = new FileStream(h, FileAccess.Read)) using (var ms = new MemoryStream()) { fs.CopyTo(ms); return ms.Length > 0 && ms.Length < 65536 ? ms.ToArray() : null; }
                }
            }
            catch { return null; }
        }
        static void CopyZone(byte[] zone, string target)
        {
            try
            {
                using (var h = CreateFile(target + ":Zone.Identifier", 0x40000000, 0, IntPtr.Zero, 2, 0, IntPtr.Zero))
                {
                    if (h.IsInvalid) return; // ổ FAT/USB không có luồng phụ
                    using (var fs = new FileStream(h, FileAccess.Write)) fs.Write(zone, 0, zone.Length);
                }
            }
            catch { }
        }

        static string SafeDestPath(string rootFull, string rootWithSep, string rawKey)
        {
            if (string.IsNullOrWhiteSpace(rawKey)) return null;
            var rel = rawKey.Replace('/', '\\').TrimStart('\\');
            if (rel.Length >= 2 && rel[1] == ':') rel = rel.Substring(2).TrimStart('\\');
            if (string.IsNullOrWhiteSpace(rel)) return null;
            var combined = Path.GetFullPath(Path.Combine(rootFull, rel));
            if (!combined.StartsWith(rootWithSep, StringComparison.OrdinalIgnoreCase)
                && !string.Equals(combined, rootFull, StringComparison.OrdinalIgnoreCase))
                return null;
            return combined;
        }

        static void CompressToZip(string sourcePath, string zipPath, Action<int, string> report, CancellationToken ct)
        {
            var destDir = Path.GetDirectoryName(zipPath);
            if (!string.IsNullOrEmpty(destDir)) Directory.CreateDirectory(destDir);
            var zipFull = Path.GetFullPath(zipPath);

            using (var fs = new FileStream(zipPath, FileMode.Create, FileAccess.ReadWrite, FileShare.None))
            using (var zip = new ZipArchive(fs, ZipArchiveMode.Create, false, Encoding.UTF8))
            {
                if (File.Exists(sourcePath))
                {
                    ct.ThrowIfCancellationRequested();
                    var name = Path.GetFileName(sourcePath);
                    report(10, name);
                    zip.CreateEntryFromFile(sourcePath, name, CompressionLevel.Optimal);
                    report(100, name);
                    return;
                }

                var root = new DirectoryInfo(sourcePath);
                var baseLen = root.FullName.TrimEnd('\\').Length + 1;
                var files = new List<FileInfo>();
                var emptyDirs = new List<string>();
                CollectTree(root, baseLen, zipFull, files, emptyDirs, ct);

                int total = Math.Max(1, files.Count);
                int done = 0;
                foreach (var dirRel in emptyDirs)
                {
                    ct.ThrowIfCancellationRequested();
                    zip.CreateEntry(dirRel.Replace('\\', '/').TrimEnd('/') + "/");
                }
                foreach (var fi in files)
                {
                    ct.ThrowIfCancellationRequested();
                    var rel = fi.FullName.Substring(baseLen).Replace('\\', '/');
                    report(Math.Min(99, done * 100 / total), rel);
                    zip.CreateEntryFromFile(fi.FullName, rel, CompressionLevel.Optimal);
                    done++;
                    report(Math.Min(100, done * 100 / total), rel);
                }
            }
        }

        static void CollectTree(DirectoryInfo dir, int baseLen, string zipFull, List<FileInfo> files, List<string> emptyDirs, CancellationToken ct)
        {
            ct.ThrowIfCancellationRequested();
            var subDirs = dir.GetDirectories();
            var dirFiles = dir.GetFiles().Where(f => !string.Equals(f.FullName, zipFull, StringComparison.OrdinalIgnoreCase)).ToArray();
            if (subDirs.Length == 0 && dirFiles.Length == 0 && dir.FullName.Length > baseLen)
                emptyDirs.Add(dir.FullName.Substring(baseLen));
            files.AddRange(dirFiles);
            foreach (var sub in subDirs) CollectTree(sub, baseLen, zipFull, files, emptyDirs, ct);
        }

        static void ExecuteWithUi(string title, bool quiet, Action<Action<int, string>, CancellationToken> work)
        {
            if (quiet)
            {
                work((_, __) => { }, CancellationToken.None);
                return;
            }

            Exception error = null;
            using (var cts = new CancellationTokenSource())
            using (var form = new Form
            {
                Text = "GreenLight ZIP",
                FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false,
                MinimizeBox = false,
                StartPosition = FormStartPosition.CenterScreen,
                ClientSize = new Size(420, 130),
            })
            {
                try { form.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
                var lblTitle = new Label { Left = 14, Top = 12, Width = 392, Height = 20, Text = title, Font = new Font(Control.DefaultFont, FontStyle.Bold) };
                var lblItem = new Label { Left = 14, Top = 36, Width = 392, Height = 18, AutoEllipsis = true, Text = "Đang chuẩn bị…" };
                var bar = new ProgressBar { Left = 14, Top = 60, Width = 392, Height = 20, Minimum = 0, Maximum = 100, Style = ProgressBarStyle.Continuous };
                var cancel = new Button { Text = "Hủy", Left = 330, Top = 90, Width = 76 };
                cancel.Click += (_, __) => { cancel.Enabled = false; cts.Cancel(); };
                form.FormClosing += (_, e) => { if (!cts.IsCancellationRequested && e.CloseReason == CloseReason.UserClosing) cts.Cancel(); };
                form.Controls.AddRange(new Control[] { lblTitle, lblItem, bar, cancel });

                form.Shown += async (_, __) =>
                {
                    try
                    {
                        await Task.Run(() => work((pct, item) =>
                        {
                            try
                            {
                                if (form.IsHandleCreated && !form.IsDisposed)
                                {
                                    form.BeginInvoke((Action)(() =>
                                    {
                                        if (!form.IsDisposed)
                                        {
                                            bar.Value = Math.Max(0, Math.Min(100, pct));
                                            lblItem.Text = item ?? "";
                                        }
                                    }));
                                }
                            }
                            catch { }
                        }, cts.Token));
                    }
                    catch (Exception ex) { error = ex; }
                    finally
                    {
                        try { if (!form.IsDisposed) form.Close(); } catch { }
                    }
                };

                Application.Run(form);
            }
            if (error != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(error).Throw();
        }
    }
}
