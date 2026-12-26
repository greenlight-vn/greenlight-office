// Kiểm tra chữ ký số trong tệp PDF bằng lệnh openssl của hệ thống. Ký bằng USB token chưa có trên Linux.
import { execFile } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const openssl = (args) => new Promise((resolve) => {
  execFile('openssl', args, { timeout: 20000, maxBuffer: 64 * 1024 * 1024, encoding: 'buffer', env: { ...process.env, LC_ALL: 'C' } },
    (err, _out, stderr) => resolve({ ok: !err, missing: err?.code === 'ENOENT', text: String(stderr || '') }));
});
const cn = (dn) => /^CN=(.*)$/m.exec(dn || '')?.[1] ?? /^O=(.*)$/m.exec(dn || '')?.[1] ?? '';

/** Giờ ký (thuộc tính signingTime 1.2.840.113549.1.9.5 trong chữ ký), dạng ISO; '' nếu không có */
export function signingTime(der) {
  const oid = Buffer.from('06092a864886f70d010905', 'hex');
  const at = der.indexOf(oid);
  if (at < 0) return '';
  let p = at + oid.length;
  if (der[p] !== 0x31) return '';           // SET
  p += 2;
  const type = der[p], len = der[p + 1], s = der.toString('latin1', p + 2, p + 2 + len);
  const m = type === 0x17 ? /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/.exec(s) : /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/.exec(s);
  if (!m) return '';
  const y = m[1].length === 4 ? +m[1] : +m[1] + (+m[1] < 50 ? 2000 : 1900);
  return new Date(Date.UTC(y, m[2] - 1, +m[3], +m[4], +m[5], +m[6])).toISOString();
}

export async function verifySignature(data, cms) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'greenlight-sig-'));
  try {
    const f = (n) => path.join(dir, n);
    await fs.writeFile(f('data'), data);
    await fs.writeFile(f('sig'), cms);
    const base = ['cms', '-verify', '-binary', '-inform', 'DER', '-in', f('sig'), '-content', f('data'), '-out', '/dev/null', '-purpose', 'any'];
    const sig = await openssl([...base, '-noverify', '-signer', f('signer.pem')]);
    if (sig.missing) throw new Error('openssl is not installed');
    const time = signingTime(cms);
    let signer = '', issuer = '';
    try {
      const c = new X509Certificate(await fs.readFile(f('signer.pem')));
      signer = cn(c.subject); issuer = cn(c.issuer);
    } catch { /* không tách được chứng thư: chỉ báo đúng / sai */ }
    if (!sig.ok) return { valid: false, trusted: false, signer, issuer, time, chainError: '' };
    // Chuỗi chứng thư xét tại thời điểm ký, theo kho chứng thư gốc của máy
    const chain = await openssl([...base, ...(time ? ['-attime', String(Math.floor(Date.parse(time) / 1000))] : [])]);
    return { valid: true, trusted: chain.ok, signer, issuer, time, chainError: chain.ok ? '' : /Verify error:\s*(.*)/i.exec(chain.text)?.[1]?.trim() ?? '' };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
