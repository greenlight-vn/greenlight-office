// Sinh trang giới thiệu / tải về / điều khoản / quyền riêng tư / hỗ trợ (tiếng Việt + tiếng Anh)
// vào app/public/site/. Chạy tự động trong `npm run build`; sửa nội dung ở tệp này rồi build lại.
// Đường dẫn công khai do server/nginx.conf ánh xạ: /, /privacy, /terms, /support và /en/...
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/* ---------- Thông tin dùng chung: đổi ở đây ---------- */
const COMPANY = 'GREENLIGHT SUSTAINABLE., JSC';
const WEBSITE = 'https://greenlight.com.vn';
/** Email hỗ trợ hiện trên trang (chợ ứng dụng yêu cầu có liên hệ hỗ trợ). Để trống thì trang chỉ dẫn tới website và mục Gửi phản hồi trong app. */
const CONTACT_EMAIL = 'greenlight.com.vn@gmail.com';
/** Địa chỉ kho mã nguồn công khai. Để trống khi kho chưa mở: trang sẽ ghi "cung cấp theo yêu cầu". */
const SOURCE_URL = 'https://github.com/greenlight-vn/greenlight-office';
/** Liên kết chợ ứng dụng; để trống khi chưa phát hành (trang hiện "Sắp ra mắt"). */
const APP_STORE_URL = 'https://apps.apple.com/us/app/greenlight-office/id6849442525';
const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=vn.com.greenlight.office';
const APPLE_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.67-.81 1.12-1.94 1-3.08-.96.04-2.13.64-2.82 1.45-.61.71-1.15 1.86-1.01 2.96 1.07.08 2.16-.54 2.83-1.33"/></svg>';
/** Ngày hiệu lực của Điều khoản và Chính sách quyền riêng tư: đổi mỗi khi sửa nội dung hai trang đó. */
const EFFECTIVE = { vi: '26/12/2026', en: '26 December 2026' };
const DOWNLOAD = '/api/download'; // đếm lượt tải rồi chuyển tới bộ cài mới nhất

/** Bản Linux: tên, cỡ và SHA-256 do linux/build.mjs ghi vào linux/release.json; tệp đặt ở mục phát hành của kho công khai trên GitHub */
const LINUX_FILE = new URL('../../linux/release.json', import.meta.url);
const LINUX = existsSync(LINUX_FILE) ? JSON.parse(readFileSync(LINUX_FILE, 'utf8')) : null;
const LINUX_RELEASE = LINUX && `${SOURCE_URL}/releases/tag/v${LINUX.version}`;
const linuxUrl = (kind) => `${SOURCE_URL}/releases/download/v${LINUX.version}/${LINUX.files[kind].name}`;
const mb = (n) => `${Math.round(n / 1048576)} MB`;

/** Gắn vào địa chỉ site.css, site.js để trình duyệt và Cloudflare không giữ tệp cũ khi trang đổi */
const V = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const out = fileURLToPath(new URL('../public/site/', import.meta.url));
const L = (lang, vi, en) => (lang === 'vi' ? vi : en);
const url = (lang, page) => (lang === 'vi' ? '' : '/en') + (page === 'index' ? (lang === 'vi' ? '/' : '') : `/${page}`);

const contact = (lang) => {
  const mail = CONTACT_EMAIL ? `<li>Email: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></li>` : '';
  return `<ul>${mail}
<li>${L(lang, 'Trong ứng dụng: <b>Tệp &gt; Gửi phản hồi</b> (báo lỗi, góp ý).', 'In the app: <b>File &gt; Send Feedback</b> (bug reports, suggestions).')}</li>
<li>Website: <a href="${WEBSITE}" rel="noopener">${WEBSITE.replace('https://', '')}</a></li>
<li>${L(lang, 'Đơn vị phát hành', 'Publisher')}: ${COMPANY}</li></ul>`;
};
const source = (lang) => SOURCE_URL
  ? L(lang, `Mã nguồn: <a href="${SOURCE_URL}" rel="noopener">${SOURCE_URL}</a>.`, `Source code: <a href="${SOURCE_URL}" rel="noopener">${SOURCE_URL}</a>.`)
  : L(lang, `Kho mã nguồn công khai đang được chuẩn bị. Trong lúc chờ, mã nguồn của phiên bản bạn đang dùng được cung cấp miễn phí theo yêu cầu, xem trang <a href="${url(lang, 'support')}">Hỗ trợ</a>.`,
    `The public source repository is being prepared. Until then, the source code of the version you use is provided free of charge on request; see <a href="${url(lang, 'support')}">Support</a>.`);

function page(lang, name, title, desc, body) {
  const other = lang === 'vi' ? 'en' : 'vi';
  const nav = [
    ['index', L(lang, 'Giới thiệu', 'Overview')],
    ['support', L(lang, 'Hỗ trợ', 'Support')],
    ['terms', L(lang, 'Điều khoản', 'Terms')],
    ['privacy', L(lang, 'Quyền riêng tư', 'Privacy')],
  ];
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="theme-color" content="#1f7a3f">
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="canonical" href="https://office.greenlight.com.vn${url(lang, name)}">
<link rel="alternate" hreflang="vi" href="https://office.greenlight.com.vn${url('vi', name)}">
<link rel="alternate" hreflang="en" href="https://office.greenlight.com.vn${url('en', name)}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:url" content="https://office.greenlight.com.vn${url(lang, name)}">
<meta property="og:site_name" content="GreenLight Office">
<meta property="og:image" content="https://office.greenlight.com.vn/site/og-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://office.greenlight.com.vn/site/og-image.jpg">
<link rel="stylesheet" href="/site/site.css?v=${V}">
</head>
<body>
<header class="top"><div class="wrap">
<a class="brand" href="${url(lang, 'index')}"><img src="/logo-mark.png" alt="" width="32" height="32">GreenLight Office</a>
<nav class="main">
${nav.map(([p, t]) => `<a href="${url(lang, p)}"${p === name ? ' aria-current="page"' : ''}>${t}</a>`).join('\n')}
<a class="lang" href="${url(other, name)}" hreflang="${other}" lang="${other}">${other === 'en' ? 'English' : 'Tiếng Việt'}</a>
</nav>
</div></header>
<main>
${body}
</main>
<footer class="end"><div class="wrap">
<div class="cols">
<a href="${url(lang, 'index')}#download">${L(lang, 'Tải về', 'Download')}</a>
<a href="${url(lang, 'support')}">${L(lang, 'Hỗ trợ', 'Support')}</a>
<a href="${url(lang, 'terms')}">${L(lang, 'Điều khoản sử dụng', 'Terms of use')}</a>
<a href="${url(lang, 'privacy')}">${L(lang, 'Chính sách quyền riêng tư', 'Privacy policy')}</a>
<a href="/LICENSE.txt">${L(lang, 'Giấy phép GNU AGPL v3', 'GNU AGPL v3 license')}</a>
<a href="/THIRD-PARTY-NOTICES.txt">${L(lang, 'Giấy phép thành phần mã nguồn mở', 'Open-source notices')}</a>
</div>
<p>© 2026 ${COMPANY}. ${L(lang, 'GreenLight Office là phần mềm tự do, mã nguồn mở, phát hành theo giấy phép GNU AGPL v3, không kèm bảo hành.', 'GreenLight Office is free and open-source software released under the GNU AGPL v3 license, without warranty.')}</p>
<p>${L(lang, 'Microsoft, Word, Excel, PowerPoint và Office là nhãn hiệu của Microsoft Corporation. GreenLight Office là sản phẩm độc lập, không thuộc và không được Microsoft bảo trợ.', 'Microsoft, Word, Excel, PowerPoint and Office are trademarks of Microsoft Corporation. GreenLight Office is an independent product, not affiliated with or endorsed by Microsoft.')}</p>
<p>${L(lang, 'Trình soạn Văn bản và bộ chuyển đổi dựa trên ONLYOFFICE Docs do Ascensio System SIA phát triển, được GreenLight sửa đổi năm 2026.', 'The document editor and the file converter are based on ONLYOFFICE Docs, originally developed by Ascensio System SIA and modified by GreenLight in 2026.')} ONLYOFFICE is a trademark of Ascensio System SIA. ${L(lang, 'GreenLight Office không phải phần mềm ONLYOFFICE gốc, không thuộc và không được Ascensio System SIA bảo trợ.', 'GreenLight Office is not the original ONLYOFFICE software and is not affiliated with or endorsed by Ascensio System SIA.')}</p>
</div></footer>
<script src="/site/site.js?v=${V}" defer></script>
</body>
</html>
`;
}

/* ---------- Khung tải bản Linux ---------- */
function linuxBox(t) {
  const kinds = [
    ['deb', '.deb', 'Ubuntu, Debian, Linux Mint', `sudo apt install ./${LINUX.files.deb.name}`],
    ['rpm', '.rpm', 'Fedora, RHEL, openSUSE', `sudo dnf install ./${LINUX.files.rpm.name}`],
    ['appimage', 'AppImage', t('Các bản Linux khác, chạy không cần cài', 'Other distributions, runs without installing'), `chmod +x ${LINUX.files.appimage.name}`],
  ];
  return `<div class="dl-box featured linux" id="linux">
<div class="dl-head"><h3>Linux</h3><span class="live-pill">${t('Mới · Bản đầy đủ · 64-bit', 'New · Full Suite · 64-bit')}</span></div>
<p>${t('Cùng giao diện và lõi soạn thảo với bản Windows: Văn bản, Bảng tính, Trình chiếu, PDF, tệp nén, in ấn và Trợ lý AI, làm việc ngay trên máy.', 'The same interface and editors as on Windows: documents, spreadsheets, presentations, PDF, archives, printing and the AI Assistant, all on your computer.')}</p>
<div class="lx">
${kinds.map(([k, label, who, cmd]) => `<div><a class="btn" href="${linuxUrl(k)}">⬇ ${t('Tải', 'Download')} ${label}</a><p><b>${who}</b> · ${mb(LINUX.files[k].size)}</p><code>${cmd}</code></div>`).join('\n')}
</div>
<p class="meta">${t('Phiên bản', 'Version')} ${LINUX.version} · <a href="${LINUX_RELEASE}" target="_blank" rel="noopener">${t('Trang phát hành và mã nguồn trên GitHub', 'Release page and source code on GitHub')}</a></p>
<p class="req">${t('Yêu cầu: Linux x64 có giao diện đồ họa, Ubuntu 22.04 / Debian 12 trở lên hoặc tương đương. Ubuntu từ 24.04 hãy dùng tệp .deb. Chưa có ký số PDF bằng USB token và tự cài bản mới (app báo khi có bản mới).', 'Requires desktop Linux on x64, Ubuntu 22.04 / Debian 12 or later, or equivalent. On Ubuntu 24.04 and later use the .deb package. Not available yet: PDF signing with a USB token and automatic installation of updates (the app tells you when there is a new version).')}</p>
<details><summary>SHA-256</summary>${kinds.map(([k]) => `<p class="sha">${LINUX.files[k].name}<br>${LINUX.files[k].sha256}</p>`).join('')}</details>
</div>`;
}

/* ---------- Trang chủ: giới thiệu + tải về ---------- */
function home(lang) {
  const t = (vi, en) => L(lang, vi, en);
  const apps = [
    ['#2b5fb4', 'W', t('Văn bản', 'Documents'), t('Soạn và sửa tệp Word: kiểu chữ, bảng, hình ảnh, đầu trang chân trang, mục lục, theo dõi thay đổi.', 'Write and edit Word files: styles, tables, pictures, headers and footers, table of contents, tracked changes.')],
    ['#1f7a3f', 'E', t('Bảng tính', 'Spreadsheets'), t('Công thức, bộ lọc và sắp xếp, định dạng có điều kiện, biểu đồ, thiết lập trang in.', 'Formulas, filter and sort, conditional formatting, charts, page setup for printing.')],
    ['#c8501e', 'P', t('Trình chiếu', 'Presentations'), t('Tạo slide với chủ đề, hình dạng, bảng, biểu đồ, chuyển trang, hoạt ảnh, chỉnh màu ảnh, chiếu toàn màn hình và chế độ diễn giả.', 'Build slides with themes, shapes, tables, charts, transitions, animations, picture recolouring, full-screen shows and presenter view.')],
    ['#b3261e', 'PDF', 'PDF', t('Xem, ghi chú, ghép tách trang, xuất tài liệu ra PDF và ký số PDF bằng USB token.', 'View, annotate, merge and split pages, export documents to PDF, and sign PDFs with a USB token.')],
    ['#6b4fbb', 'AI', t('Trợ lý AI', 'AI Assistant'), t('Tùy chọn: nhờ AI viết, tóm tắt, lập công thức hoặc dựng slide. Ứng dụng vẫn dùng đầy đủ khi không bật AI.', 'Optional: ask the AI to write, summarise, build formulas or draft slides. The app is fully usable without it.')],
    ['#5b6b61', 'ZIP', t('Ảnh và tệp nén', 'Images and archives'), t('Xem và sửa nhanh ảnh, mở tệp ZIP và RAR ngay trong ứng dụng.', 'View and quickly edit images, and open ZIP and RAR archives inside the app.')],
  ];
  const soonStores = [
    ['MacBook (macOS)', '', 'Mac App Store', t('Phiên bản dành riêng cho máy Mac (Apple Silicon & Intel) đang được chuẩn bị.', 'Native macOS edition for Mac computers is currently in preparation.')],
  ];
  return page(lang, 'index',
    t('GreenLight Office: bộ ứng dụng văn phòng miễn phí, mã nguồn mở', 'GreenLight Office: free, open-source office suite'),
    t('Tải GreenLight Office miễn phí cho Windows, Linux, Android và iOS (iPhone, iPad). Mở, soạn và lưu Word, Excel, PowerPoint, PDF, ZIP/RAR trong một ứng dụng, làm việc ngay trên máy, không cần tài khoản.', 'Download GreenLight Office free for Windows, Linux, Android and iOS (iPhone, iPad). Open, edit and save Word, Excel, PowerPoint, PDF, ZIP/RAR files in one app, on your own device, with no account.'),
    `<section class="hero"><div class="wrap">
<ul class="badges"><li>${t('Miễn phí cho mọi người', 'Free for everyone')}</li><li>${t('Mã nguồn mở AGPL v3', 'Open source, AGPL v3')}</li><li>${t('Không cần tài khoản', 'No account needed')}</li></ul>
<h1>${t('Word, Excel, PowerPoint và PDF<br>trong một ứng dụng', 'Word, Excel, PowerPoint and PDF<br>in one app')}</h1>
<p class="lead">${t('GreenLight Office là bộ ứng dụng văn phòng miễn phí cho cá nhân và doanh nghiệp trên Windows, Linux, Android, iOS và Web. Tệp được mở, sửa và lưu ngay trên thiết bị của bạn, kể cả khi không có mạng.', 'GreenLight Office is a free office suite for personal and business use across Windows, Linux, Android, iOS and the Web. Your files open, edit and save locally on your own device, even offline.')}</p>
<div class="cta">
<a class="btn" href="${DOWNLOAD}">⬇ ${t('Tải cho Windows', 'Download for Windows')}</a>
${LINUX ? `<a class="btn" href="#linux">⬇ ${t('Tải cho Linux', 'Download for Linux')}</a>
` : ''}<a class="btn play" href="${GOOGLE_PLAY_URL}" target="_blank" rel="noopener">▶ ${t('Tải trên Google Play', 'Get it on Google Play')}</a>
<a class="btn apple" href="${APP_STORE_URL}" target="_blank" rel="noopener">${APPLE_ICON} ${t('Tải trên App Store', 'Download on App Store')}</a>
<a class="btn ghost" href="/app">${t('Mở bản Web', 'Launch Web App')}</a>
</div>
<p class="meta js-meta" id="dl-meta">Windows 10/11 (64-bit) · Linux x64 · Android 8.0+ · iOS / iPadOS</p>
<p class="meta" id="dl-mobile" hidden>${t('Bạn đang dùng điện thoại: có thể tải ngay trên Google Play (Android), App Store (iPhone/iPad) hoặc mở trực tiếp bản Web; bản macOS đang hoàn thiện.', 'You are on a mobile device: install from Google Play (Android), the App Store (iPhone/iPad) or launch the Web app; macOS is coming soon.')}</p>
<div class="shot hero-shot"><img src="/site/shot-chart.webp" width="1600" height="689" alt="${t('Bảng tính GreenLight Office với bảng dữ liệu và biểu đồ cột', 'GreenLight Office spreadsheet with a data table and a column chart')}"></div>
</div></section>

<section class="block soft" id="features"><div class="wrap">
<h2>${t('Một ứng dụng cho mọi loại tệp văn phòng', 'One app for every office file')}</h2>
<p class="sub">${t('Mỗi tệp mở trong một thẻ riêng, trên máy tính kéo thẻ ra ngoài là thành cửa sổ mới. Giao diện tiếng Việt và tiếng Anh, có chế độ sáng/tối đồng bộ.', 'Each file opens in its own tab; on a computer, drag a tab out to get a new window. Vietnamese and English interfaces, automatic dark mode.')}</p>
<div class="grid grid-3">
${apps.map(([c, i, h, p]) => `<div class="card"><div class="ic" style="background:${c};font-size:${i.length > 1 ? 12 : 18}px">${i}</div><h3>${h}</h3><p>${p}</p></div>`).join('\n')}
</div>
</div></section>

<section class="block" id="devices"><div class="wrap">
<h2>${t('Đồng bộ trên máy tính và di động', 'Built for desktop, tablet and phone')}</h2>
<p class="sub">${t('Làm việc đầy đủ trên Windows, Linux, Android và iOS (điện thoại, máy tính bảng, màn hình gập). Phiên bản dành cho MacBook (macOS) sẽ ra mắt trong thời gian tới.', 'Full productivity on Windows, Linux, Android and iOS (phones, tablets and foldables). The edition for MacBook (macOS) is on the way.')}</p>
<div class="showcase">
<div class="dev-card dev-tablet">
<div class="dev-top"><span class="dev-badge">${t('Máy tính bảng & Màn hình gập', 'Tablet & Foldable')}</span><span class="dev-note">${t('Hỗ trợ bàn phím rời & bút cảm ứng', 'External keyboard & stylus ready')}</span></div>
<div class="dev-frame"><img src="/site/shot-android-tablet.png" loading="lazy" alt="${t('Soạn thảo Word trên máy tính bảng Android với GreenLight Office', 'Word editing on an Android tablet with GreenLight Office')}"></div>
<ul class="ticks compact">
<li>${t('Giao diện Ribbon đầy đủ cho Word, Excel, PowerPoint', 'Full Ribbon interface for Word, Excel & PowerPoint')}</li>
<li>${t('Tạo mới tài liệu, hỗ trợ đa nhiệm chia đôi màn hình', 'Create documents natively with split-screen multitasking')}</li>
<li>${t('Phím tắt bàn phím rời & bút cảm ứng S Pen mượt mà', 'Hardware keyboard shortcuts & smooth stylus support')}</li>
</ul>
</div>
<div class="dev-card dev-phone">
<div class="dev-top"><span class="dev-badge">${t('Điện thoại', 'Smartphone')}</span></div>
<div class="dev-frame phone-frame"><img src="/site/shot-android-phone.png" loading="lazy" alt="${t('Trang chủ GreenLight Office trên điện thoại Android', 'GreenLight Office home screen on Android phone')}"></div>
<ul class="ticks compact">
<li>${t('Mở nhanh từ Zalo, Gmail, Tệp', 'Open straight from messaging & Files')}</li>
<li>${t('Quét giấy tờ PDF & mã QR trên máy', 'Scan documents to PDF & read QR codes')}</li>
<li>${t('Thu phóng 60fps mượt mà, gọn nhẹ', 'Silky 60fps pinch-zoom & compact APK')}</li>
</ul>
</div>
</div>
</div></section>

<section class="block soft"><div class="wrap two">
<div>
<h2>${t('Tệp của bạn ở lại trên máy bạn', 'Your files stay on your device')}</h2>
<ul class="ticks">
<li>${t('Làm việc ngoại tuyến: mở và lưu tệp ngay trên máy, không tải lên máy chủ.', 'Works offline: files are opened and saved locally, not uploaded.')}</li>
<li>${t('Lưu ghi đè đúng tệp gốc, tự động lưu mỗi 2 phút để tránh mất dữ liệu.', 'Saves over the original file, with autosave every 2 minutes to prevent data loss.')}</li>
<li>${t('Mở tệp trực tiếp từ File Explorer hoặc ứng dụng Tệp/Zalo trên điện thoại.', 'Opens files directly from File Explorer on PC or Files and chat apps on mobile.')}</li>
<li>${t('Không quảng cáo, không cần khóa bản quyền, không cần đăng ký tài khoản.', 'No ads, no license key, no account registration.')}</li>
<li>${t('Cài đặt gọn nhẹ, không cần quyền quản trị, tự kiểm tra bản cập nhật.', 'Lightweight installation without admin rights and automatic update checks.')}</li>
</ul>
</div>
<div class="shot" style="margin:0"><img src="/site/shot-slides.webp" width="1600" height="844" loading="lazy" alt="${t('Trình chiếu GreenLight Office với bảng chọn chủ đề', 'GreenLight Office presentation editor with the theme picker')}"></div>
</div></section>

<section class="block"><div class="wrap">
<h2>${t('Định dạng hỗ trợ', 'Supported formats')}</h2>
<p class="sub">${t('Đọc được cả định dạng mới và cũ. Một số tệp trình chiếu có biểu đồ hoặc SmartArt được chuyển sang PDF để hiển thị chính xác.', 'Reads both modern and legacy formats. Presentations containing complex charts or SmartArt can be rendered cleanly via PDF.')}</p>
<table class="fmt">
<tr><th>${t('Loại', 'Type')}</th><th>${t('Định dạng', 'Formats')}</th></tr>
<tr><td>${t('Văn bản', 'Documents')}</td><td><code>.docx .docm .dotx .doc .dot .rtf .odt .txt</code></td></tr>
<tr><td>${t('Bảng tính', 'Spreadsheets')}</td><td><code>.xlsx .xlsm .xlsb .xls .xlt .xltx .ods .csv</code></td></tr>
<tr><td>${t('Trình chiếu', 'Presentations')}</td><td><code>.pptx .ppsx .potx .ppt .pps .odp</code></td></tr>
<tr><td>PDF</td><td><code>.pdf</code></td></tr>
<tr><td>${t('Khác', 'Other')}</td><td>${t('Ảnh (PNG, JPG, WebP…),', 'Images (PNG, JPG, WebP…),')} <code>.zip .rar</code></td></tr>
</table>
</div></section>

<section class="block soft" id="download"><div class="wrap">
<h2>${t('Tải về', 'Download')}</h2>
<p class="sub">${t('Miễn phí cho cá nhân lẫn doanh nghiệp, cài đặt trên không giới hạn thiết bị.', 'Free for personal and business use, installable on unlimited devices.')}</p>
<div class="dl-grid-main">
<div class="dl-box featured">
<div class="dl-head"><h3>Windows</h3><span class="live-pill">${t('Bản đầy đủ · 64-bit', 'Full Suite · 64-bit')}</span></div>
<p>${t('Soạn thảo chuyên sâu Văn bản, Bảng tính, Trình chiếu, chỉnh sửa & ký số PDF, mở tệp nén và Trợ lý AI.', 'Full editor for Word, Excel, PowerPoint, PDF editing & digital signing, archive tools and optional AI Assistant.')}</p>
<p><a class="btn" href="${DOWNLOAD}">⬇ ${t('Tải bộ cài cho Windows', 'Download Windows Installer')}</a></p>
<p class="meta js-meta">Windows 10/11 (64-bit)</p>
<p class="sha" id="dl-sha" hidden></p>
<p class="req">${t('Yêu cầu: Windows 10/11 (64-bit) và Microsoft Edge WebView2 Runtime (có sẵn trên Windows 11).', 'Requires Windows 10/11 (64-bit) and Microsoft Edge WebView2 Runtime (built into Windows 11).')}</p>
<div id="dl-notes" hidden><h3 style="font-size:15px;margin-top:16px">${t('Có gì mới trong bản', "What's new in")} <span id="dl-notes-ver"></span></h3><ul class="notes" id="dl-notes-list"></ul></div>
<div id="dl-beta" class="beta" hidden><h3>${t('Đang thử nghiệm: bản', 'In beta: version')} <span id="dl-beta-ver"></span></h3><ul class="notes" id="dl-beta-list"></ul>
<p class="req">${t('Muốn dùng sớm: cài bản ổn định ở trên, rồi vào <b>Tệp &gt; Tùy chọn &gt; Kênh cập nhật</b> và bật <b>Nhận bản thử nghiệm</b>.', 'To try it early: install the stable version above, then open <b>File &gt; Options &gt; Update channel</b> and turn on <b>Receive beta versions</b>.')}</p></div>
</div>
<div class="dl-box featured">
<div class="dl-head"><h3>Android</h3><span class="live-pill">${t('Google Play · Mới nhất', 'Google Play · Live')}</span></div>
<p>${t('Xem, chỉnh sửa nhanh Word, Excel, PowerPoint, PDF, ZIP/RAR; quét giấy tờ PDF và mã QR ngoại tuyến trên điện thoại, máy tính bảng và máy gập.', 'View & quick-edit Word, Excel, PowerPoint, PDF, ZIP/RAR, scan documents to PDF and scan QR codes offline on phones, tablets & foldables.')}</p>
<p><a class="btn play" href="${GOOGLE_PLAY_URL}" target="_blank" rel="noopener">▶ ${t('Tải trên Google Play', 'Get it on Google Play')}</a></p>
<p class="meta">${t('Android 8.0 trở lên · Tối ưu 64-bit gọn nhẹ (~25 MB)', 'Android 8.0+ · Compact 64-bit app (~25 MB)')}</p>
</div>
<div class="dl-box featured">
<div class="dl-head"><h3>iPhone / iPad</h3><span class="live-pill">${t('App Store · Mới nhất', 'App Store · Live')}</span></div>
<p>${t('Xem, chỉnh sửa nhanh Word, Excel, PowerPoint, PDF, ZIP/RAR; quét giấy tờ PDF và mã QR ngoại tuyến trên iPhone và iPad.', 'View & quick-edit Word, Excel, PowerPoint, PDF, ZIP/RAR, scan documents to PDF and scan QR codes offline on iPhone and iPad.')}</p>
<p><a class="btn apple" href="${APP_STORE_URL}" target="_blank" rel="noopener">${APPLE_ICON} ${t('Tải trên App Store', 'Download on App Store')}</a></p>
<p class="meta">${t('iOS & iPadOS · Miễn phí trên App Store', 'iOS & iPadOS · Free on the App Store')}</p>
</div>
</div>
${LINUX ? linuxBox(t) : ''}
<div class="dl-grid-soon">
${soonStores.map(([dev, link, store, descText]) => `<div class="dl-box"><h3>${dev}<span class="soon">${t('Đang chuẩn bị · Sắp ra mắt', 'In preparation · Soon')}</span></h3>
<p>${descText}</p>
${link ? `<p><a class="btn" href="${link}" target="_blank" rel="noopener">${t('Tải trên', 'Get it on')} ${store}</a></p>` : `<p class="meta">${t('Sẽ phát hành trên', 'Coming to')} ${store}.</p>`}</div>`).join('\n')}
</div>
<p class="meta" style="margin-top:18px">${t(`Khi tải và sử dụng, bạn đồng ý với <a href="${url(lang, 'terms')}">Điều khoản sử dụng</a> và <a href="${url(lang, 'privacy')}">Chính sách quyền riêng tư</a>.`, `By downloading and using the app you agree to the <a href="${url(lang, 'terms')}">Terms of use</a> and the <a href="${url(lang, 'privacy')}">Privacy policy</a>.`)}</p>
</div></section>

<section class="block"><div class="wrap">
<h2>${t('Miễn phí và mã nguồn mở', 'Free and open source')}</h2>
<p class="sub">${t('GreenLight Office được phát hành theo giấy phép GNU Affero General Public License phiên bản 3 (AGPL v3): bạn được dùng, sao chép, nghiên cứu, sửa đổi và chia sẻ phần mềm theo giấy phép đó.', 'GreenLight Office is released under the GNU Affero General Public License version 3 (AGPL v3): you may use, copy, study, modify and share it under that license.')}</p>
<p>${source(lang)}</p>
<p>${t('Toàn văn', 'Full text')}: <a href="/LICENSE.txt">${t('Giấy phép GNU AGPL v3', 'GNU AGPL v3 license')}</a> · <a href="/THIRD-PARTY-NOTICES.txt">${t('Giấy phép các thành phần mã nguồn mở', 'Open-source component notices')}</a></p>
</div></section>`);
}

/* ---------- Điều khoản sử dụng (cùng nội dung với mục Điều khoản trong app, PR 14) ---------- */
function terms(lang) {
  const t = (vi, en) => L(lang, vi, en);
  const items = [
    [t('Miễn phí', 'Free of charge'), t('Mọi người đều được cài đặt và sử dụng GreenLight Office cho mọi mục đích, ở nhà hay tại nơi làm việc, trên số máy tùy ý. Không cần khóa bản quyền, tài khoản hay đăng ký.', 'Anyone may install and use GreenLight Office for any purpose, at home or at work, on any number of devices. No license key, account or registration is needed.')],
    [t('Mã nguồn mở', 'Open source'), t('Bạn được sao chép, sửa đổi và phát hành lại phần mềm, với điều kiện giữ nguyên các thông báo bản quyền và giấy phép, và phát hành phiên bản của bạn theo cùng giấy phép GNU AGPL v3 kèm mã nguồn.', 'You may copy, modify and redistribute the software, on condition that you keep the copyright and license notices and release your version under the same GNU AGPL v3 license together with its source code.') + ' ' + source(lang)],
    [t('Không bảo hành', 'No warranty'), t('Phần mềm được cung cấp "nguyên trạng". Tác giả không bảo hành và không chịu trách nhiệm về mất dữ liệu hay thiệt hại khác, trong phạm vi pháp luật cho phép. Hãy sao lưu các tệp quan trọng.', 'The software is provided "as is". The authors give no warranty and are not liable for lost data or other damage, to the extent permitted by law. Keep backups of important files.')],
    [t('Tệp của bạn', 'Your files'), t('Tệp được mở, sửa và lưu trên thiết bị của bạn. Tệp không được tải lên máy chủ, trừ khi bạn chọn chuyển đổi Trực tuyến, gửi tệp cho Trợ lý AI, hoặc đính kèm vào phản hồi. Bạn chịu trách nhiệm về nội dung tệp của mình.', 'Files are opened, edited and saved on your device. They are not uploaded, except when you choose Online conversion, send a file to the AI Assistant, or attach it to feedback. You are responsible for the content of your files.')],
    [t('Dữ liệu gửi về máy chủ GreenLight', 'What is sent to the GreenLight server'), t(`Kiểm tra cập nhật; tín hiệu sử dụng ẩn danh (mã thiết bị ngẫu nhiên, phiên bản ứng dụng và loại tệp đã mở, không bao giờ có tên tệp hay nội dung); phản hồi bạn chủ động gửi (kèm mã thiết bị); và yêu cầu Trợ lý AI khi bạn dùng lượng token do GreenLight cấp. Khung thời tiết lấy dữ liệu từ Open-Meteo theo thành phố bạn chọn. Chi tiết: <a href="${url(lang, 'privacy')}">Chính sách quyền riêng tư</a>.`, `Update checks; an anonymous usage ping (a random device code, the app version, and the type of file opened, never file names or contents); feedback you choose to send (with the device code); and AI Assistant requests when you use the tokens granted by GreenLight. The weather panel gets data from Open-Meteo for the city you choose. Details: <a href="${url(lang, 'privacy')}">Privacy policy</a>.`)],
    [t('Trợ lý AI', 'AI Assistant'), t('Nội dung bạn nhập và đính kèm được gửi tới nhà cung cấp AI bạn chọn (Google khi dùng Gemini, Anthropic khi dùng Claude, OpenAI khi dùng GPT) để nhận câu trả lời, qua máy chủ GreenLight hoặc trực tiếp bằng khóa API của riêng bạn. Trợ lý AI là tùy chọn; ứng dụng vẫn hoạt động khi không dùng. Câu trả lời của AI có thể sai, hãy kiểm tra trước khi sử dụng.', 'What you type and attach is sent to the AI provider you choose (Google for Gemini, Anthropic for Claude, OpenAI for GPT) to get an answer, through the GreenLight server or directly with your own API key. The AI Assistant is optional; the app works without it. AI answers can be wrong; check them before relying on them.')],
    [t('Dịch vụ trực tuyến', 'Online services'), t('Cập nhật, chuyển đổi trực tuyến và lượng token AI được cấp là các dịch vụ tùy chọn do GreenLight vận hành. Chúng không thuộc giấy phép phần mềm và có thể thay đổi hoặc ngừng; ứng dụng đã cài vẫn hoạt động ngoại tuyến. Không được lạm dụng, gây quá tải hoặc dùng các dịch vụ này cho mục đích trái pháp luật.', 'Updates, online conversion and granted AI tokens are optional services run by GreenLight. They are not part of the software license and may change or stop; the installed app keeps working offline. Do not abuse, overload or use these services for unlawful purposes.')],
    [t('Thành phần của bên thứ ba', 'Third-party components'), t('Ứng dụng có các thành phần mã nguồn mở (ONLYOFFICE Docs, Univer, SheetJS, TipTap, PDF.js, libarchive và các thành phần khác). Mỗi thành phần được dùng theo giấy phép riêng; xem <a href="/THIRD-PARTY-NOTICES.txt">Giấy phép các thành phần mã nguồn mở</a>.', 'The app includes open-source components (ONLYOFFICE Docs, Univer, SheetJS, TipTap, PDF.js, libarchive and others). Each is used under its own license; see the <a href="/THIRD-PARTY-NOTICES.txt">open-source notices</a>.')],
    [t('Nhãn hiệu', 'Trademarks'), t(`Tên và logo GreenLight thuộc ${COMPANY}. Nếu bạn phát hành bản đã sửa đổi, hãy dùng tên và logo khác.`, `The GreenLight name and logo belong to ${COMPANY}. If you distribute a modified version, give it a different name and logo.`)],
    [t('Ứng dụng trên App Store và Google Play', 'Apps from the App Store and Google Play'), t('Bản di động được cung cấp miễn phí theo cùng các điều khoản này. Khi tải từ chợ ứng dụng, bạn cũng tuân theo điều khoản của chợ đó. Apple và Google không phải là bên cung cấp ứng dụng, không có nghĩa vụ bảo hành hay hỗ trợ ứng dụng; mọi yêu cầu hỗ trợ gửi về GreenLight.', 'The mobile apps are provided free of charge under these same terms. When you download from an app store, that store\'s terms also apply. Apple and Google are not the providers of the app and have no obligation to give warranty or support for it; send support requests to GreenLight.')],
    [t('Thay đổi điều khoản', 'Changes'), t('Chúng tôi có thể cập nhật trang này khi phần mềm hoặc dịch vụ thay đổi; ngày hiệu lực ở đầu trang cho biết bản mới nhất. Các quyền bạn có theo giấy phép GNU AGPL v3 đối với bản đã nhận không bị thu hồi.', 'We may update this page when the software or services change; the effective date at the top shows the latest version. The rights you hold under the GNU AGPL v3 for a version you received are not withdrawn.')],
    [t('Luật áp dụng và liên hệ', 'Governing law and contact'), t(`Các điều khoản này được điều chỉnh theo pháp luật Việt Nam. Liên hệ: xem trang <a href="${url(lang, 'support')}">Hỗ trợ</a>.`, `These terms are governed by the laws of Vietnam. Contact: see <a href="${url(lang, 'support')}">Support</a>.`)],
  ];
  return page(lang, 'terms', t('Điều khoản sử dụng · GreenLight Office', 'Terms of use · GreenLight Office'),
    t('Điều khoản sử dụng GreenLight Office: miễn phí, mã nguồn mở theo GNU AGPL v3, không kèm bảo hành.', 'GreenLight Office terms of use: free, open source under the GNU AGPL v3, provided without warranty.'),
    `<article class="doc">
<h1>${t('Điều khoản sử dụng', 'Terms of use')}</h1>
<p class="date">${t('Có hiệu lực từ', 'Effective')} ${EFFECTIVE[lang]} · ${COMPANY}</p>
<p>${t('Các điều khoản này áp dụng cho ứng dụng GreenLight Office trên Windows và Linux, ứng dụng di động GreenLight Office và trang office.greenlight.com.vn.', 'These terms apply to the GreenLight Office app for Windows and Linux, the GreenLight Office mobile apps and the website office.greenlight.com.vn.')}</p>
<p class="note">${t('Đây là bản tóm tắt dễ đọc. Văn bản có giá trị ràng buộc đối với phần mềm là <a href="/LICENSE.txt">giấy phép GNU AGPL v3</a>.', 'This is a readable summary. The binding text for the software is the <a href="/LICENSE.txt">GNU AGPL v3 license</a>.')}</p>
${items.map(([h, p], i) => `<h2>${i + 1}. ${h}</h2>\n<p>${p}</p>`).join('\n')}
</article>`);
}

/* ---------- Chính sách quyền riêng tư ---------- */
function privacy(lang) {
  const t = (vi, en) => L(lang, vi, en);
  return page(lang, 'privacy', t('Chính sách quyền riêng tư · GreenLight Office', 'Privacy policy · GreenLight Office'),
    t('GreenLight Office không cần tài khoản, không quảng cáo, không theo dõi. Tệp của bạn ở lại trên thiết bị của bạn.', 'GreenLight Office needs no account, shows no ads and does no tracking. Your files stay on your device.'),
    `<article class="doc">
<h1>${t('Chính sách quyền riêng tư', 'Privacy policy')}</h1>
<p class="date">${t('Có hiệu lực từ', 'Effective')} ${EFFECTIVE[lang]} · ${COMPANY}</p>
<p>${t(`Chính sách này áp dụng cho ứng dụng GreenLight Office trên Windows và Linux, ứng dụng di động GreenLight Office (iOS, Android) và trang office.greenlight.com.vn, do ${COMPANY} ("GreenLight", "chúng tôi") phát hành.`, `This policy covers the GreenLight Office app for Windows and Linux, the GreenLight Office mobile apps (iOS, Android) and the website office.greenlight.com.vn, published by ${COMPANY} ("GreenLight", "we").`)}</p>
<div class="note"><b>${t('Tóm tắt', 'In short')}:</b> ${t('không cần tài khoản, không quảng cáo, không theo dõi bạn qua các ứng dụng hay trang web khác, không bán dữ liệu. Tệp của bạn được xử lý trên thiết bị của bạn.', 'no account, no ads, no tracking across other apps or websites, no selling of data. Your files are processed on your device.')}</div>

<h2>1. ${t('Tệp và nội dung của bạn', 'Your files and content')}</h2>
<p>${t('Tệp được mở, sửa và lưu trên thiết bị của bạn. Chúng tôi không nhận được tệp, tên tệp hay nội dung tệp, trừ ba trường hợp bạn chủ động chọn dưới đây:', 'Files are opened, edited and saved on your device. We do not receive your files, file names or contents, except in the three cases below, which only happen when you choose them:')}</p>
<ul>
<li><b>${t('Chuyển đổi Trực tuyến', 'Online conversion')}.</b> ${t('Nếu bạn đặt chuyển đổi là Trực tuyến, hoặc thiết bị không có bộ chuyển đổi sẵn (ví dụ để mở một số định dạng cũ), tệp được gửi tới máy chủ GreenLight để chuyển đổi rồi trả kết quả về. Tệp chỉ nằm trong thư mục tạm trong lúc chuyển đổi và bị xóa ngay sau đó.', 'If you set conversion to Online, or the device has no built-in converter (for example to open some legacy formats), the file is sent to the GreenLight server, converted and returned. It is held in a temporary folder only during conversion and deleted right after.')}</li>
<li><b>${t('Trợ lý AI', 'AI Assistant')}.</b> ${t('Khi bạn dùng Trợ lý AI, nội dung bạn nhập và phần tài liệu bạn đính kèm được gửi tới nhà cung cấp mô hình AI bạn chọn để tạo câu trả lời. Khi dùng Claude, nội dung tới Anthropic qua máy chủ GreenLight (token được tặng) hoặc trực tiếp bằng khóa API của riêng bạn. Máy chủ GreenLight chỉ chuyển tiếp yêu cầu và không lưu nội dung trò chuyện; nó ghi lại số token đã dùng theo mã thiết bị để tính hạn mức. Khi dùng Gemini (kết nối bằng tài khoản Google của bạn) hoặc GPT, nội dung được gửi thẳng từ máy bạn tới Google hoặc OpenAI bằng khóa của bạn, không qua máy chủ GreenLight. Mỗi nhà cung cấp xử lý dữ liệu theo chính sách của họ.', 'When you use the AI Assistant, what you type and the document parts you attach are sent to the AI model provider you choose to produce an answer. With Claude, the content goes to Anthropic through the GreenLight server (granted tokens) or directly with your own API key. The GreenLight server only relays the request and does not store the conversation; it records the number of tokens used per device code to apply the quota. With Gemini (connected through your Google account) or GPT, the content goes directly from your computer to Google or OpenAI with your key, not through the GreenLight server. Each provider handles the data under its own policies.')} <a href="https://www.anthropic.com/legal/privacy" rel="noopener">anthropic.com/legal/privacy</a></li>
<li><b>${t('Gửi phản hồi', 'Send Feedback')}.</b> ${t('Khi bạn gửi phản hồi, chúng tôi lưu nội dung bạn viết, phân loại, điểm đánh giá, phiên bản ứng dụng, nền tảng, ngôn ngữ giao diện và mã thiết bị ngẫu nhiên của máy gửi (để biết góp ý đến từ thiết bị nào và trả lời đúng máy đó). Không lưu tên hay địa chỉ IP. Đừng ghi thông tin cá nhân vào phản hồi nếu bạn không muốn chia sẻ.', 'When you send feedback, we store what you wrote, its category, your rating, the app version, the platform, the interface language and the random device code of the sending device (so we know which device the feedback came from and can follow up for that device). No name or IP address is stored. Do not put personal information in feedback unless you want to share it.')}</li>
</ul>

<h2>2. ${t('Dữ liệu ứng dụng tự gửi', 'Data the app sends by itself')}</h2>
<table class="fmt">
<tr><th>${t('Dữ liệu', 'Data')}</th><th>${t('Mục đích', 'Purpose')}</th></tr>
<tr><td>${t('Kiểm tra cập nhật', 'Update check')}</td><td>${t('Ứng dụng hỏi máy chủ GreenLight về phiên bản mới nhất và tải bộ cài khi có bản mới (bản Linux chỉ báo và mở trang tải về).', 'The app asks the GreenLight server for the latest version and downloads the installer when there is one (the Linux app only tells you and opens the download page).')}</td></tr>
<tr><td>${t('Tín hiệu sử dụng ẩn danh', 'Anonymous usage ping')}</td><td>${t('Khi khởi động và khi mở tệp, ứng dụng gửi: một mã thiết bị ngẫu nhiên do ứng dụng tự tạo, phiên bản ứng dụng, nền tảng (Windows, Linux, web, di động) và loại tệp (ví dụ docx, xlsx, pdf). Không có tên, tên máy, tên tệp, nội dung tệp hay địa chỉ IP được lưu. Dùng để đếm số máy đang dùng và biết loại tệp nào phổ biến.', 'On start and when a file is opened, the app sends: a random device code generated by the app, the app version, the platform (Windows, Linux, web, mobile) and the file type (for example docx, xlsx, pdf). No name, computer name, file name, file content or IP address is stored. It is used to count active devices and see which file types are common.')}</td></tr>
<tr><td>${t('Thời tiết ở Trang chủ', 'Weather on the Home page')}</td><td>${t('Ứng dụng lấy dự báo thời tiết từ Open-Meteo (open-meteo.com) theo tọa độ của thành phố bạn tự chọn (mặc định Hà Nội). Khi bạn tìm thành phố, chữ bạn gõ được gửi tới Open-Meteo để tìm. Ứng dụng không dò vị trí của thiết bị. Như mọi trang web, Open-Meteo nhận địa chỉ IP của kết nối. Có thể tắt khung thời tiết trong menu chọn thành phố; khi tắt, không yêu cầu nào được gửi.', 'The app gets the forecast from Open-Meteo (open-meteo.com) for the coordinates of the city you choose (Hanoi by default). When you search for a city, the text you type is sent to Open-Meteo. The app does not detect the device location. Like any website, Open-Meteo receives the IP address of the connection. You can turn the weather off in the city menu; then no request is sent.')}</td></tr>
<tr><td>${t('Lượt tải bộ cài', 'Installer downloads')}</td><td>${t('Chỉ đếm tổng số lượt tải theo ngày.', 'Only a daily total is counted.')}</td></tr>
</table>
<p>${t('Mã thiết bị ngẫu nhiên không gắn với danh tính của bạn và không được dùng để theo dõi bạn ở nơi khác. Trang chủ của ứng dụng hiện mã này dưới dạng ngắn GL-XXXX-XXXX để bạn đọc cho bộ phận hỗ trợ; quản trị viên GreenLight dùng nó để xem phiên bản đang dùng, góp ý gửi từ thiết bị và tặng thêm token AI cho đúng thiết bị đó.', 'The random device code is not linked to your identity and is not used to track you anywhere else. The app Home page shows it in a short form, GL-XXXX-XXXX, so you can quote it to support; GreenLight administrators use it to see the version in use, the feedback sent from the device, and to grant extra AI tokens to that device.')}</p>

<h2>3. ${t('Dữ liệu chúng tôi không thu thập', 'What we do not collect')}</h2>
<ul>
<li>${t('Không có tài khoản: không tên, email, số điện thoại, mật khẩu.', 'No accounts: no name, email, phone number or password.')}</li>
<li>${t('Không đọc vị trí của thiết bị (thời tiết dùng thành phố bạn tự chọn), danh bạ, ảnh, micro, camera hay mã định danh quảng cáo.', 'No device location (the weather uses the city you choose), contacts, photos, microphone, camera or advertising identifier.')}</li>
<li>${t('Không quảng cáo, không công cụ phân tích hay theo dõi của bên thứ ba trong ứng dụng.', 'No ads and no third-party analytics or tracking tools in the app.')}</li>
<li>${t('Trang web này không dùng cookie theo dõi.', 'This website uses no tracking cookies.')}</li>
</ul>

<h2>4. ${t('Dữ liệu lưu trên thiết bị', 'Data kept on your device')}</h2>
<p>${t('Cài đặt, danh sách tệp gần đây, bản tự động lưu, thành phố chọn cho thời tiết, bộ đếm số ngày dùng và số lần mở, và khóa API AI của riêng bạn (nếu bạn nhập) chỉ lưu trên thiết bị của bạn. Gỡ ứng dụng hoặc xóa dữ liệu ứng dụng sẽ xóa chúng. Khung Hệ thống ở Trang chủ đọc thông tin phần cứng của máy (tên CPU, mức dùng CPU, RAM, ổ đĩa, tốc độ mạng, phiên bản hệ điều hành) chỉ để hiển thị trên chính máy đó; thông tin này không được gửi đi.', 'Settings, the recent files list, autosave copies, the city chosen for the weather, the days-of-use and open counters, and your own AI API key (if you enter one) are stored only on your device. Uninstalling the app or clearing its data removes them. The System panel on the Home page reads the computer hardware (CPU name and load, RAM, disks, network speed, operating system version) only to show it on that computer; this information is not sent anywhere.')}</p>

<h2>5. ${t('Ứng dụng di động', 'Mobile apps')}</h2>
<p>${t('Ứng dụng di động dùng để xem tệp và áp dụng đúng các nguyên tắc trên. Ứng dụng chỉ đọc những tệp bạn tự chọn mở hoặc chia sẻ vào ứng dụng, không yêu cầu quyền truy cập vị trí, danh bạ, micro hay camera.', 'The mobile apps are file viewers and follow the same principles. They read only the files you choose to open or share into the app and do not ask for access to location, contacts, microphone or camera.')}</p>

<h2>6. ${t('Chia sẻ dữ liệu', 'Sharing')}</h2>
<p>${t('Chúng tôi không bán và không cho thuê dữ liệu. Dữ liệu chỉ đến bên thứ ba trong các trường hợp: (a) nhà cung cấp AI bạn chọn (Google, Anthropic hoặc OpenAI), khi bạn dùng Trợ lý AI; (b) Open-Meteo, cho khung thời tiết như mô tả ở trên; (c) nhà cung cấp hạ tầng mạng đứng trước máy chủ của chúng tôi, nơi xử lý kết nối (gồm địa chỉ IP) để phân phối và bảo vệ dịch vụ; (d) khi pháp luật yêu cầu.', 'We do not sell or rent data. Data reaches third parties only: (a) the AI provider you choose (Google, Anthropic or OpenAI), when you use the AI Assistant; (b) Open-Meteo, for the weather panel as described above; (c) the network infrastructure provider in front of our server, which processes connections (including IP addresses) to deliver and protect the service; (d) when the law requires it.')}</p>
<p>${t('Ứng dụng có thể mở các trang và dịch vụ của bên thứ ba khi bạn chọn (ví dụ liên kết trong tài liệu hoặc ứng dụng nhắn tin trên web). Những dịch vụ đó theo chính sách riêng của họ.', 'The app can open third-party pages and services when you choose to (for example links in a document or web messaging apps). Those services follow their own policies.')}</p>

<h2>7. ${t('Lưu trữ và bảo mật', 'Retention and security')}</h2>
<ul>
<li>${t('Tệp chuyển đổi trực tuyến: xóa ngay sau khi chuyển đổi xong.', 'Files converted online: deleted as soon as conversion finishes.')}</li>
<li>${t('Thống kê theo ngày: giữ khoảng 400 ngày. Bản ghi theo mã thiết bị (ngày đầu, ngày gần nhất, phiên bản, số lần mở, số token AI đã dùng và được tặng thêm) được giữ trong thời gian dịch vụ hoạt động.', 'Daily statistics: kept for about 400 days. Per-device-code records (first and last day seen, version, open counts, AI tokens used and granted) are kept while the service operates.')}</li>
<li>${t('Phản hồi: giữ đến khi đã xử lý xong hoặc bạn yêu cầu xóa.', 'Feedback: kept until it has been handled or you ask us to delete it.')}</li>
<li>${t('Mọi kết nối tới máy chủ dùng HTTPS. Máy chủ đặt tại Việt Nam.', 'All connections to the server use HTTPS. The server is located in Vietnam.')}</li>
</ul>

<h2>8. ${t('Lựa chọn và quyền của bạn', 'Your choices and rights')}</h2>
<ul>
<li>${t('Trợ lý AI, chuyển đổi Trực tuyến và Gửi phản hồi đều là tùy chọn; không dùng thì không có nội dung nào được gửi đi.', 'The AI Assistant, Online conversion and Send Feedback are all optional; if you do not use them, no content is sent.')}</li>
<li>${t('Ứng dụng làm việc được khi không có mạng; khi đó không có dữ liệu nào được gửi.', 'The app works offline; nothing is sent in that case.')}</li>
<li>${t(`Bạn có thể yêu cầu xem hoặc xóa dữ liệu gắn với mã thiết bị của mình, hoặc phản hồi đã gửi, bằng cách liên hệ qua trang <a href="${url(lang, 'support')}">Hỗ trợ</a>. Vì chúng tôi không biết bạn là ai, hãy cho biết nội dung phản hồi hoặc mã thiết bị để chúng tôi tìm đúng bản ghi.`, `You may ask to see or delete the data linked to your device code, or feedback you sent, by contacting us through <a href="${url(lang, 'support')}">Support</a>. Because we do not know who you are, tell us the feedback text or device code so we can find the right record.`)}</li>
</ul>

<h2>9. ${t('Trẻ em', 'Children')}</h2>
<p>${t('Ứng dụng là công cụ văn phòng dành cho mọi người và không nhằm thu thập thông tin cá nhân của trẻ em. Chúng tôi không cố ý thu thập dữ liệu cá nhân của trẻ dưới 13 tuổi.', 'The app is a general office tool and is not designed to collect personal information from children. We do not knowingly collect personal data from children under 13.')}</p>

<h2>10. ${t('Thay đổi chính sách', 'Changes to this policy')}</h2>
<p>${t('Khi chính sách thay đổi, chúng tôi cập nhật trang này và ngày hiệu lực ở đầu trang.', 'When this policy changes, we update this page and the effective date at the top.')}</p>

<h2>11. ${t('Liên hệ', 'Contact')}</h2>
${contact(lang)}
</article>`);
}

/* ---------- Hỗ trợ ---------- */
function support(lang) {
  const t = (vi, en) => L(lang, vi, en);
  const faq = [
    [t('GreenLight Office có mất phí không?', 'Does GreenLight Office cost anything?'), t('Không. Ứng dụng miễn phí cho cá nhân và doanh nghiệp, không cần khóa bản quyền hay đăng ký.', 'No. It is free for personal and business use, with no license key or registration.')],
    [t('Cài đặt trên Windows thế nào?', 'How do I install it on Windows?'), t(`Tải bộ cài ở <a href="${url(lang, 'index')}#download">trang Tải về</a>, chạy tệp GreenLight-Office-Setup và làm theo hướng dẫn. Không cần quyền quản trị. Nếu Windows SmartScreen hiện cảnh báo, chọn "More info" rồi "Run anyway".`, `Download the installer from the <a href="${url(lang, 'index')}#download">Download section</a>, run GreenLight-Office-Setup and follow the steps. No administrator rights are needed. If Windows SmartScreen shows a warning, choose "More info" then "Run anyway".`)],
    ...(LINUX ? [[t('Cài đặt trên Linux thế nào?', 'How do I install it on Linux?'), t(`Tải tệp ở <a href="${url(lang, 'index')}#linux">khung Linux</a>. Ubuntu, Debian, Linux Mint: bấm đúp tệp .deb hoặc chạy <code>sudo apt install ./${LINUX.files.deb.name}</code>. Fedora, RHEL: <code>sudo dnf install ./${LINUX.files.rpm.name}</code>. openSUSE: <code>sudo zypper install --allow-unsigned-rpm ./${LINUX.files.rpm.name}</code>. Bản khác: cho phép tệp AppImage chạy (<code>chmod +x</code>) rồi mở. Khi có bản mới, app báo và mở trang tải về; tải tệp mới rồi cài đè.`, `Get the file from the <a href="${url(lang, 'index')}#linux">Linux section</a>. Ubuntu, Debian, Linux Mint: double-click the .deb file or run <code>sudo apt install ./${LINUX.files.deb.name}</code>. Fedora, RHEL: <code>sudo dnf install ./${LINUX.files.rpm.name}</code>. openSUSE: <code>sudo zypper install --allow-unsigned-rpm ./${LINUX.files.rpm.name}</code>. Other distributions: make the AppImage executable (<code>chmod +x</code>) and open it. When a new version is out, the app tells you and opens the download page; install the new file over the old one.`)]] : []),
    [t('Cập nhật thế nào?', 'How do I update?'), t('Ứng dụng tự báo khi có bản mới. Bạn cũng có thể vào Tệp &gt; Tùy chọn &gt; Thông tin ứng dụng và bấm Kiểm tra cập nhật, hoặc tải bộ cài mới từ trang này và cài đè. Muốn dùng sớm tính năng mới, bật bản thử nghiệm ở Tệp &gt; Tùy chọn &gt; Kênh cập nhật; mặc định bạn luôn nhận bản ổn định.', 'The app tells you when a new version is out. You can also go to File &gt; Options &gt; About GreenLight Office and click Check for updates, or download the new installer here and install over the old one. To get new features early, turn on beta versions in File &gt; Options &gt; Update channel; by default you always receive stable versions.')],
    [t('Gỡ cài đặt thế nào?', 'How do I uninstall?'), t('Vào Settings &gt; Apps &gt; Installed apps của Windows, tìm GreenLight Office và chọn Uninstall. Trên Linux: <code>sudo apt remove greenlight-office</code> hoặc <code>sudo dnf remove greenlight-office</code>; bản AppImage chỉ cần xoá tệp.', 'Open Windows Settings &gt; Apps &gt; Installed apps, find GreenLight Office and choose Uninstall. On Linux: <code>sudo apt remove greenlight-office</code> or <code>sudo dnf remove greenlight-office</code>; for the AppImage just delete the file.')],
    [t('Tệp của tôi có bị tải lên mạng không?', 'Are my files uploaded?'), t(`Không, trừ khi bạn chọn chuyển đổi Trực tuyến, gửi cho Trợ lý AI hoặc gửi phản hồi. Xem <a href="${url(lang, 'privacy')}">Chính sách quyền riêng tư</a>.`, `No, unless you choose Online conversion, send them to the AI Assistant or send feedback. See the <a href="${url(lang, 'privacy')}">Privacy policy</a>.`)],
    [t('Ứng dụng trên điện thoại, máy tính bảng và MacBook ở đâu?', 'Where are the phone, tablet and MacBook apps?'), t(`Bản Android đã phát hành trên <a href="${GOOGLE_PLAY_URL}" target="_blank" rel="noopener">Google Play</a>, bản iPhone/iPad đã phát hành trên <a href="${APP_STORE_URL}" target="_blank" rel="noopener">App Store</a>. Phiên bản cho MacBook (macOS) đang được hoàn thiện để phát hành tiếp theo.`, `The Android app is available on <a href="${GOOGLE_PLAY_URL}" target="_blank" rel="noopener">Google Play</a> and the iPhone/iPad app is available on the <a href="${APP_STORE_URL}" target="_blank" rel="noopener">App Store</a>. The MacBook (macOS) version is in preparation.`)],
    [t('Lấy mã nguồn ở đâu?', 'Where is the source code?'), source(lang) + (SOURCE_URL ? '' : ' ' + t('Gửi yêu cầu qua các kênh liên hệ bên dưới và cho biết số phiên bản bạn đang dùng.', 'Send a request through the contact channels below and tell us which version you use.'))],
  ];
  return page(lang, 'support', t('Hỗ trợ · GreenLight Office', 'Support · GreenLight Office'),
    t('Hỗ trợ GreenLight Office: cài đặt, cập nhật, gỡ cài đặt, báo lỗi và liên hệ.', 'GreenLight Office support: install, update, uninstall, report a problem and contact.'),
    `<article class="doc">
<h1>${t('Hỗ trợ', 'Support')}</h1>
<p class="date">GreenLight Office · ${COMPANY}</p>
<h2>${t('Liên hệ', 'Contact')}</h2>
<p>${t('Báo lỗi, góp ý hoặc hỏi về ứng dụng (Windows, Linux, iOS, Android):', 'Report a problem, suggest an improvement or ask about the app (Windows, Linux, iOS, Android):')}</p>
${contact(lang)}
<p>${t('Khi báo lỗi, hãy cho biết số phiên bản (Tệp &gt; Tùy chọn &gt; Thông tin ứng dụng), loại tệp và các bước dẫn tới lỗi.', 'When reporting a problem, include the version number (File &gt; Options &gt; About GreenLight Office), the file type and the steps that lead to it.')}</p>
<h2>${t('Câu hỏi thường gặp', 'Frequently asked questions')}</h2>
${faq.map(([q, a]) => `<h3>${q}</h3>\n<p>${a}</p>`).join('\n')}
</article>`);
}

const pages = { index: home, terms, privacy, support };
for (const lang of ['vi', 'en']) {
  const dir = lang === 'vi' ? out : `${out}en/`;
  mkdirSync(dir, { recursive: true });
  for (const [name, make] of Object.entries(pages)) writeFileSync(`${dir}${name}.html`, make(lang));
}
// App Linux hỏi phiên bản mới ở đây (app/src/update.ts). Danh sách phát hành của máy chủ (/api/update/latest) chỉ dành cho bộ cài Windows.
if (LINUX) writeFileSync(`${out}linux.json`, JSON.stringify({ version: LINUX.version, notes: '', publishedAt: LINUX.publishedAt, package: { version: LINUX.version, size: LINUX.files.deb.size, sha256: LINUX.files.deb.sha256, url: '/#linux' } }));
console.log(`site: ${Object.keys(pages).length * 2} trang -> app/public/site/`);
