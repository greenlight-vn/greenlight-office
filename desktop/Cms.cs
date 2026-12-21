using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace GreenLightOffice
{
    /// <summary>
    /// Tạo chữ ký CMS/PKCS#7 tách rời (dùng cho PDF, SubFilter adbe.pkcs7.detached) bằng khoá trong USB token.
    /// Tự dựng cấu trúc CMS để ký trực tiếp bằng khoá đã mở với mã PIN người dùng nhập trong app.
    /// </summary>
    static class Cms
    {
        public static byte[] Sign(X509Certificate2 cert, byte[] content, string pin, IntPtr owner, bool sha256)
        {
            var hashName = sha256 ? HashAlgorithmName.SHA256 : HashAlgorithmName.SHA1;
            var digestOid = sha256 ? "2.16.840.1.101.3.4.2.1" : "1.3.14.3.2.26";
            byte[] digest, certHash;
            using (var h = sha256 ? (HashAlgorithm)SHA256.Create() : SHA1.Create()) digest = h.ComputeHash(content);
            using (var h = SHA256.Create()) certHash = h.ComputeHash(cert.RawData);

            // Thuộc tính được ký: loại nội dung, thời điểm ký, mã băm nội dung, chứng thư ký (ESS signingCertificateV2)
            var attrs = new List<byte[]>
            {
                Attr("1.2.840.113549.1.9.3", Oid("1.2.840.113549.1.7.1")),
                Attr("1.2.840.113549.1.9.5", Tlv(0x17, Encoding.ASCII.GetBytes(DateTime.UtcNow.ToString("yyMMddHHmmss") + "Z"))),
                Attr("1.2.840.113549.1.9.4", Tlv(0x04, digest)),
                Attr("1.2.840.113549.1.9.16.2.47", Seq(Seq(Seq(Tlv(0x04, certHash))))),
            };
            var signedAttrsSet = SetOf(attrs);               // dạng SET (0x31) để ký
            var signature = RawSign(cert, signedAttrsSet, hashName, pin, owner);

            var signedAttrsImplicit = (byte[])signedAttrsSet.Clone();
            signedAttrsImplicit[0] = 0xA0;                    // [0] IMPLICIT trong SignerInfo

            var serial = cert.GetSerialNumber(); Array.Reverse(serial);
            var signerInfo = Seq(
                Int(1),
                Seq(cert.IssuerName.RawData, Tlv(0x02, serial)),
                AlgId(digestOid),
                signedAttrsImplicit,
                Seq(Oid("1.2.840.113549.1.1.1"), new byte[] { 0x05, 0x00 }),
                Tlv(0x04, signature));

            // Chuỗi chứng thư (không gồm chứng thư gốc) để phần mềm đọc PDF tự dựng được chuỗi tin cậy
            var certs = new List<byte[]> { cert.RawData };
            try
            {
                using (var chain = new X509Chain())
                {
                    chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
                    chain.ChainPolicy.VerificationFlags = X509VerificationFlags.AllFlags;
                    chain.Build(cert);
                    foreach (var el in chain.ChainElements)
                    {
                        var c = el.Certificate;
                        if (c.Thumbprint == cert.Thumbprint || c.Subject == c.Issuer) continue;
                        certs.Add(c.RawData);
                    }
                }
            }
            catch { }
            var certSet = SetOf(certs); certSet[0] = 0xA0;

            var signedData = Seq(
                Int(1),
                SetOf(new List<byte[]> { AlgId(digestOid) }),
                Seq(Oid("1.2.840.113549.1.7.1")),
                certSet,
                SetOf(new List<byte[]> { signerInfo }));
            return Seq(Oid("1.2.840.113549.1.7.2"), Tlv(0xA0, signedData));
        }

        /// <summary>Ký bằng khoá RSA của chứng thư. Có mã PIN: nạp PIN vào khoá để không hiện hộp nhập PIN của phần mềm token.</summary>
        static byte[] RawSign(X509Certificate2 cert, byte[] data, HashAlgorithmName hash, string pin, IntPtr owner)
        {
            var key = cert.GetRSAPrivateKey();
            if (key == null) throw new CryptographicException("Chứng thư không có khoá RSA dùng để ký.");
            try
            {
                if (key is RSACng cng)
                {
                    try { cng.Key.ParentWindowHandle = owner; } catch { }
                    if (!string.IsNullOrEmpty(pin))
                        cng.Key.SetProperty(new CngProperty("SmartCardPin", Encoding.Unicode.GetBytes(pin + "\0"), CngPropertyOptions.None));
                    return cng.SignData(data, hash, RSASignaturePadding.Pkcs1);
                }
                if (key is RSACryptoServiceProvider csp)
                {
                    var info = csp.CspKeyContainerInfo;
                    var p = new CspParameters(info.ProviderType, info.ProviderName, info.KeyContainerName)
                    {
                        KeyNumber = (int)info.KeyNumber,
                        Flags = CspProviderFlags.UseExistingKey | (info.MachineKeyStore ? CspProviderFlags.UseMachineKeyStore : 0),
                        ParentWindowHandle = owner,
                    };
                    if (!string.IsNullOrEmpty(pin))
                    {
                        var sec = new SecureString();
                        foreach (var ch in pin) sec.AppendChar(ch);
                        sec.MakeReadOnly();
                        p.KeyPassword = sec;
                    }
                    using (var rsa = new RSACryptoServiceProvider(p))
                    {
                        var name = hash == HashAlgorithmName.SHA256 ? "SHA256" : "SHA1";
                        return rsa.SignData(data, name);
                    }
                }
                return key.SignData(data, hash, RSASignaturePadding.Pkcs1);
            }
            finally { key.Dispose(); }
        }

        /* ---------- DER ---------- */
        static byte[] Tlv(byte tag, byte[] v)
        {
            var ms = new MemoryStream();
            ms.WriteByte(tag);
            var n = v.Length;
            if (n < 0x80) ms.WriteByte((byte)n);
            else
            {
                var len = new List<byte>();
                while (n > 0) { len.Insert(0, (byte)(n & 0xFF)); n >>= 8; }
                ms.WriteByte((byte)(0x80 | len.Count));
                ms.Write(len.ToArray(), 0, len.Count);
            }
            ms.Write(v, 0, v.Length);
            return ms.ToArray();
        }
        static byte[] Cat(params byte[][] parts) => parts.SelectMany(x => x).ToArray();
        static byte[] Seq(params byte[][] parts) => Tlv(0x30, Cat(parts));
        /// <summary>SET OF theo DER: các phần tử xếp theo thứ tự mã hoá tăng dần</summary>
        static byte[] SetOf(List<byte[]> items)
        {
            var sorted = items.ToList();
            sorted.Sort((a, b) =>
            {
                for (int i = 0; i < Math.Min(a.Length, b.Length); i++) if (a[i] != b[i]) return a[i].CompareTo(b[i]);
                return a.Length.CompareTo(b.Length);
            });
            return Tlv(0x31, Cat(sorted.ToArray()));
        }
        static byte[] Int(int v) => Tlv(0x02, new[] { (byte)v });
        static byte[] Oid(string oid) => CryptoConfig.EncodeOID(oid);
        static byte[] AlgId(string oid) => Seq(Oid(oid), new byte[] { 0x05, 0x00 });
        static byte[] Attr(string oid, byte[] value) => Seq(Oid(oid), Tlv(0x31, value));
    }
}
