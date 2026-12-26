// Phần cứng của máy cho khung Hệ thống ở Trang chủ, cùng dạng dữ liệu với desktop/SysInfo.cs. Không gửi đi đâu.
import os from 'node:os';
import { promises as fs, readFileSync, readdirSync } from 'node:fs';

const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
const osName = (() => {
  const name = /^PRETTY_NAME="?([^"\n]*)"?/m.exec(read('/etc/os-release'))?.[1] || 'Linux';
  return `${name} (${os.release()})`;
})();
/** Thư mục con của /sys (tệp ảo): tên card mạng thật, bỏ loopback và card ảo của Docker, VPN */
const netCards = () => { try { return readdirSync('/sys/class/net').filter((n) => n !== 'lo' && !/^(veth|docker|br-|virbr|tun|tap)/.test(n)); } catch { return []; } };

let prevCpu = null, prevNet = null;

async function disks() {
  const out = [], seen = new Set();
  for (const line of read('/proc/mounts').split('\n')) {
    const [dev, rawPath, type] = line.split(' ');
    // Ảnh đĩa chỉ đọc (snap, AppImage, đĩa CD) không phải ổ chứa tệp của người dùng
    if (!dev?.startsWith('/dev/') || /^\/dev\/loop/.test(dev) || /^(squashfs|erofs|iso9660|udf)$/.test(type) || seen.has(dev)) continue;
    const mount = rawPath.replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
    if (/^\/(boot|snap|efi)(\/|$)/.test(mount)) continue;
    try {
      const s = await fs.statfs(mount);
      if (s.blocks <= 0) continue;
      seen.add(dev);
      out.push({ name: mount, label: '', total: s.blocks * s.bsize, free: s.bavail * s.bsize });
    } catch { /* ổ không đọc được */ }
  }
  return out;
}

/** Một lần đọc. % CPU và tốc độ mạng tính so với lần đọc trước (lần đầu trả null). */
export async function readSysInfo() {
  const cpus = os.cpus();
  const times = cpus.reduce((a, c) => { const t = c.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a; }, { idle: 0, total: 0 });
  let cpu = null;
  if (prevCpu && times.total > prevCpu.total) cpu = Math.max(0, Math.min(100, Math.round((1 - (times.idle - prevCpu.idle) / (times.total - prevCpu.total)) * 1000) / 10));
  prevCpu = times;

  // MemAvailable tính cả bộ đệm có thể trả lại, đúng với "RAM còn dùng được" hơn os.freemem()
  const avail = Number(/^MemAvailable:\s+(\d+)/m.exec(read('/proc/meminfo'))?.[1] || 0) * 1024 || os.freemem();

  let rx = 0, tx = 0;
  const cards = netCards();
  for (const n of cards) { rx += Number(read(`/sys/class/net/${n}/statistics/rx_bytes`)) || 0; tx += Number(read(`/sys/class/net/${n}/statistics/tx_bytes`)) || 0; }
  const now = Date.now(), secs = prevNet ? (now - prevNet.at) / 1000 : 0;
  const rate = (a, b) => (secs > 0.2 ? Math.max(0, Math.round((a - b) / secs)) : null);
  // Card chính = card có đường ra mặc định
  const main = read('/proc/net/route').split('\n').map((l) => l.split('\t')).find((f) => f[1] === '00000000')?.[0] ?? '';
  const net = {
    name: !main ? '' : read(`/sys/class/net/${main}/uevent`).includes('DEVTYPE=wlan') ? 'Wi-Fi' : /^(e|usb)/.test(main) ? 'Ethernet' : main,
    speed: Math.max(0, Number(read(`/sys/class/net/${main}/speed`)) || 0) * 1e6,
    rx: rate(rx, prevNet?.rx), tx: rate(tx, prevNet?.tx),
    online: !!main || cards.some((n) => read(`/sys/class/net/${n}/operstate`).trim() === 'up'),
  };
  prevNet = { at: now, rx, tx };

  return {
    cpuName: (cpus[0]?.model || '').replace(/\s+/g, ' ').trim(), cores: cpus.length, cpu,
    memTotal: os.totalmem(), memUsed: os.totalmem() - avail,
    disks: await disks(), net, os: osName, arch: os.arch(), uptime: Math.round(os.uptime()),
  };
}
/** Dung lượng RAM (GB, làm tròn lên) */
export const memoryGb = () => Math.ceil(os.totalmem() / 2 ** 30);
