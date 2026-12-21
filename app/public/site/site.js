// Điền phiên bản, dung lượng và ghi chú phát hành mới nhất vào trang tải về (lấy từ /api/update/latest).
(function () {
  var en = document.documentElement.lang === 'en';
  var $ = function (id) { return document.getElementById(id); };
  var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (mobile && $('dl-mobile')) $('dl-mobile').hidden = false;
  if (!$('dl-meta')) return;
  fetch('/api/update/latest').then(function (r) { return r.ok ? r.json() : {}; }).then(function (rel) {
    if (!rel || !rel.version) return;
    var parts = [(en ? 'Version ' : 'Phiên bản ') + rel.version];
    if (rel.package && rel.package.size) parts.push(Math.round(rel.package.size / 1048576) + ' MB');
    if (rel.publishedAt) { var d = new Date(rel.publishedAt); if (!isNaN(+d)) parts.push(d.toLocaleDateString(en ? 'en-GB' : 'vi-VN')); }
    parts.push('Windows 10/11 (64-bit)');
    var meta = document.querySelectorAll('.js-meta');
    for (var i = 0; i < meta.length; i++) meta[i].textContent = parts.join(' · ');
    if (rel.package && rel.package.sha256 && $('dl-sha')) { $('dl-sha').textContent = 'SHA-256: ' + rel.package.sha256; $('dl-sha').hidden = false; }
    var lines = String(rel.notes || '').split('\n').map(function (s) { return s.trim(); }).filter(function (s) { return /^[-*] /.test(s); }).slice(0, 5);
    if (lines.length && $('dl-notes')) {
      var ul = $('dl-notes-list');
      lines.forEach(function (s) { var li = document.createElement('li'); li.textContent = s.slice(2).replace(/[`*]/g, ''); ul.appendChild(li); });
      $('dl-notes-ver').textContent = rel.version;
      $('dl-notes').hidden = false;
    }
  }).catch(function () {});
})();
