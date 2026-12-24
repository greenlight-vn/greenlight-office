using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace GreenLightOffice
{
    /// <summary>
    /// Thông tin phần cứng của chính máy đang cài app, cho khung "Hệ thống" ở Trang chủ:
    /// CPU (tên, số luồng, % đang dùng), RAM, các ổ đĩa cố định, mạng (tốc độ vào/ra), Windows, thời gian máy đã chạy.
    /// Chỉ trả về giao diện trong cùng máy (chrome.webview), không gửi đi đâu.
    /// </summary>
    static class SysInfo
    {
        [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
        [DllImport("kernel32.dll")] static extern ulong GetTickCount64();
        [StructLayout(LayoutKind.Sequential)]
        sealed class MemStatus
        {
            public uint Length = (uint)Marshal.SizeOf(typeof(MemStatus));
            public uint Load;
            public ulong TotalPhys, AvailPhys, TotalPageFile, AvailPageFile, TotalVirtual, AvailVirtual, AvailExtendedVirtual;
        }
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool GlobalMemoryStatusEx([In, Out] MemStatus buf);
        /// <summary>Dung lượng RAM (GB, làm tròn lên). Không đọc được thì trả 8 (coi như máy thường).</summary>
        public static int TotalMemoryGb()
        {
            try { var m = new MemStatus(); if (GlobalMemoryStatusEx(m)) return (int)Math.Ceiling(m.TotalPhys / 1073741824.0); } catch { }
            return 8;
        }

        static readonly object gate = new object();
        static long prevIdle, prevTotal, prevRx, prevTx;
        static DateTime prevNet;
        static string cpuName, osName;

        static string J(string s)
        {
            var sb = new StringBuilder("\"");
            foreach (char c in s ?? "")
            {
                if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                else if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                else sb.Append(c);
            }
            return sb.Append('"').ToString();
        }
        static string N(double v) => double.IsNaN(v) ? "null" : v.ToString("0.#", CultureInfo.InvariantCulture);

        static string Reg(string key, string name)
        {
            try { using (var k = Registry.LocalMachine.OpenSubKey(key)) return Convert.ToString(k?.GetValue(name) ?? "").Trim(); }
            catch { return ""; }
        }

        static string Os()
        {
            if (osName != null) return osName;
            const string cv = @"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
            string name = Reg(cv, "ProductName"), ver = Reg(cv, "DisplayVersion"), build = Reg(cv, "CurrentBuildNumber");
            // Windows 11 vẫn ghi "Windows 10" trong ProductName: nhận biết bằng số bản dựng
            int b;
            if (int.TryParse(build, out b) && b >= 22000 && name.StartsWith("Windows 10")) name = "Windows 11" + name.Substring(10);
            if (name.Length == 0) name = Environment.OSVersion.VersionString;
            osName = name + (ver.Length > 0 ? " " + ver : "") + (build.Length > 0 ? " (" + build + ")" : "");
            return osName;
        }

        /// <summary>Một lần đọc. % CPU và tốc độ mạng tính so với lần đọc trước (lần đầu trả null).</summary>
        public static string Read()
        {
            lock (gate)
            {
                var sb = new StringBuilder("{");
                // CPU
                if (cpuName == null) cpuName = Reg(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0", "ProcessorNameString");
                double cpu = double.NaN;
                long idle, kernel, user;
                if (GetSystemTimes(out idle, out kernel, out user))
                {
                    long total = kernel + user; // kernel đã gồm thời gian rảnh
                    if (prevTotal > 0 && total > prevTotal) cpu = Math.Max(0, Math.Min(100, (1 - (double)(idle - prevIdle) / (total - prevTotal)) * 100));
                    prevIdle = idle; prevTotal = total;
                }
                sb.Append("\"cpuName\":").Append(J(System.Text.RegularExpressions.Regex.Replace(cpuName ?? "", "\\s+", " ")))
                  .Append(",\"cores\":").Append(Environment.ProcessorCount)
                  .Append(",\"cpu\":").Append(N(cpu));
                // RAM
                var m = new MemStatus();
                if (GlobalMemoryStatusEx(m))
                    sb.Append(",\"memTotal\":").Append(m.TotalPhys).Append(",\"memUsed\":").Append(m.TotalPhys - m.AvailPhys);
                // Ổ đĩa cố định
                sb.Append(",\"disks\":[");
                bool first = true;
                foreach (var d in DriveInfo.GetDrives())
                {
                    try
                    {
                        if (d.DriveType != DriveType.Fixed || !d.IsReady || d.TotalSize <= 0) continue;
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append("{\"name\":").Append(J(d.Name.TrimEnd('\\'))).Append(",\"label\":").Append(J(d.VolumeLabel))
                          .Append(",\"total\":").Append(d.TotalSize).Append(",\"free\":").Append(d.TotalFreeSpace).Append('}');
                    }
                    catch { /* ổ không đọc được */ }
                }
                sb.Append(']');
                // Mạng: cộng các card đang bật (bỏ loopback, tunnel)
                long rx = 0, tx = 0, speed = 0;
                string netName = "";
                try
                {
                    foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                    {
                        if (ni.OperationalStatus != OperationalStatus.Up) continue;
                        if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback || ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                        try
                        {
                            var s = ni.GetIPStatistics();
                            rx += s.BytesReceived; tx += s.BytesSent;
                            // Card chính = card có cổng mặc định
                            if (netName.Length == 0 && ni.GetIPProperties().GatewayAddresses.Count > 0)
                            {
                                netName = (ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? "Wi-Fi" : ni.NetworkInterfaceType == NetworkInterfaceType.Ethernet ? "Ethernet" : ni.Name);
                                speed = ni.Speed;
                            }
                        }
                        catch { }
                    }
                }
                catch { }
                var now = DateTime.UtcNow;
                double secs = (now - prevNet).TotalSeconds, rxRate = double.NaN, txRate = double.NaN;
                if (prevNet != default(DateTime) && secs > 0.2)
                {
                    rxRate = Math.Max(0, (rx - prevRx) / secs);
                    txRate = Math.Max(0, (tx - prevTx) / secs);
                }
                prevRx = rx; prevTx = tx; prevNet = now;
                sb.Append(",\"net\":{\"name\":").Append(J(netName)).Append(",\"speed\":").Append(speed)
                  .Append(",\"rx\":").Append(N(rxRate)).Append(",\"tx\":").Append(N(txRate))
                  .Append(",\"online\":").Append(NetworkInterface.GetIsNetworkAvailable() ? "true" : "false").Append('}');
                sb.Append(",\"os\":").Append(J(Os()))
                  .Append(",\"arch\":").Append(J(Environment.Is64BitOperatingSystem ? "x64" : "x86"))
                  .Append(",\"uptime\":").Append(GetTickCount64() / 1000);
                return sb.Append('}').ToString();
            }
        }
    }
}
