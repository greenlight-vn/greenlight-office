// Điền phiên bản, dung lượng và ghi chú phát hành mới nhất vào trang tải về (lấy từ /api/update/latest).
(function () {
  var en = document.documentElement.lang === 'en';
  var $ = function (id) { return document.getElementById(id); };
  var mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (mobile && $('dl-mobile')) $('dl-mobile').hidden = false;
  if (!$('dl-meta')) return;
  /** Số bản và tối đa 5 dòng ghi chú đầu tiên vào ô `id`; short: chỉ lấy phần trước dấu hai chấm (máy chủ giữ ghi chú đã bỏ dấu in đậm) */
  function fill(id, rel, short) {
    var lines = String(rel.notes || '').split('\n').map(function (s) { return s.trim(); }).filter(function (s) { return /^[-*] /.test(s); }).slice(0, 5);
    if (!$(id)) return false;
    if (lines.length) {
      lines.forEach(function (s) { var li = document.createElement('li'); var head = short && /^[-*] (?:\*\*)?([^:]{3,90}):/.exec(s); li.textContent = head ? head[1].replace(/[`*]/g, '') : s.slice(2).replace(/[`*]/g, ''); $(id + '-list').appendChild(li); });
      $(id + '-ver').textContent = rel.version;
      $(id).hidden = false;
    }
    return true;
  }
  fetch('/api/update/latest').then(function (r) { return r.ok ? r.json() : {}; }).then(function (rel) {
    if (!rel || !rel.version) return;
    var parts = [(en ? 'Version ' : 'Phiên bản ') + rel.version];
    if (rel.package && rel.package.size) parts.push(Math.round(rel.package.size / 1048576) + ' MB');
    if (rel.publishedAt) { var d = new Date(rel.publishedAt); if (!isNaN(+d)) parts.push(d.toLocaleDateString(en ? 'en-GB' : 'vi-VN')); }
    var meta = document.querySelectorAll('.js-meta');
    // Giữ tên hệ điều hành ghi sẵn trong trang (đầu trang có cả Android, iOS), chỉ thêm phiên bản lên trước
    for (var i = 0; i < meta.length; i++) meta[i].textContent = parts.concat(meta[i].textContent).join(' · ');
    if (rel.package && rel.package.sha256 && $('dl-sha')) { $('dl-sha').textContent = 'SHA-256: ' + rel.package.sha256; $('dl-sha').hidden = false; }
    if (fill('dl-notes', rel)) {
      // Bản thử nghiệm mới hơn bản ổn định: chỉ giới thiệu, nút tải vẫn là bản ổn định. Khi bản đó được chuyển sang ổn định, ô này tự ẩn.
      return fetch('/api/update/latest?channel=beta').then(function (r) { return r.ok ? r.json() : {}; }).then(function (beta) {
        if (beta && beta.channel === 'beta' && beta.version !== rel.version) fill('dl-beta', beta, true);
      });
    }
  }).catch(function () {});
})();
