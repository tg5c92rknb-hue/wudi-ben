/* charts.js - 原生 SVG 图表：横向条形图、饼图、折线图，无外部依赖 */

window.MBCharts = (function () {
  'use strict';

  var PALETTE = ['#F59E42', '#2BB3A3', '#E5534B', '#7C8CF8', '#E0A526', '#B07CD6', '#4C9BE8', '#57A773'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // 横向条形图：data = [{label, value}]
  function bar(el, data, opts) {
    opts = opts || {};
    if (!data.length) { el.innerHTML = '<div class="empty">暂无数据</div>'; return; }
    var max = Math.max.apply(null, data.map(function (d) { return d.value; })) || 1;
    var rowH = 38, pad = 8, labelW = opts.labelW || 110, w = 560;
    var h = data.length * rowH + pad * 2;
    var barW = w - labelW - 56;
    var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="条形图">';
    data.forEach(function (d, i) {
      var y = pad + i * rowH;
      var bw = Math.max(2, Math.round(d.value / max * barW));
      var color = opts.single ? (opts.singleColor || PALETTE[0]) : PALETTE[i % PALETTE.length];
      s += '<text x="' + (labelW - 10) + '" y="' + (y + 21) + '" text-anchor="end" font-size="14" fill="#6B747D">' + esc(d.label) + '</text>';
      s += '<rect x="' + labelW + '" y="' + (y + 4) + '" width="' + bw + '" height="24" rx="6" fill="' + color + '"/>';
      s += '<text x="' + (labelW + bw + 8) + '" y="' + (y + 21) + '" font-size="14" fill="#33383D">' + d.value + '</text>';
    });
    s += '</svg>';
    el.innerHTML = s;
  }

  // 饼图（环形）：data = [{label, value}]
  function pie(el, data) {
    var total = data.reduce(function (a, d) { return a + d.value; }, 0);
    if (!total) { el.innerHTML = '<div class="empty">暂无数据</div>'; return; }
    var cx = 130, cy = 130, r = 96, inner = 56;
    var s = '<svg viewBox="0 0 270 270" width="100%" height="270" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="饼图">';
    var angle = -90;
    data.forEach(function (d, i) {
      var sweep = d.value / total * 360;
      var c = PALETTE[i % PALETTE.length];
      if (sweep >= 359.99) {
        s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + ((r + inner) / 2) + '" fill="none" stroke="' + c + '" stroke-width="' + (r - inner) + '"/>';
      } else {
        var p1 = polar(cx, cy, r, angle);
        var p2 = polar(cx, cy, r, angle + sweep);
        var p3 = polar(cx, cy, inner, angle + sweep);
        var p4 = polar(cx, cy, inner, angle);
        var large = sweep > 180 ? 1 : 0;
        s += '<path d="M' + p1.x + ' ' + p1.y + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + p2.x + ' ' + p2.y +
             ' L' + p3.x + ' ' + p3.y + ' A' + inner + ' ' + inner + ' 0 ' + large + ' 0 ' + p4.x + ' ' + p4.y + ' Z" fill="' + c + '"/>';
      }
      angle += sweep;
    });
    s += '<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" font-size="26" font-weight="700" fill="#33383D">' + total + '</text>';
    s += '<text x="' + cx + '" y="' + (cy + 20) + '" text-anchor="middle" font-size="13" fill="#6B747D">道错题</text>';
    s += '</svg>';
    var legend = '<div class="legend">' + data.map(function (d, i) {
      return '<span class="legend-item"><i style="background:' + PALETTE[i % PALETTE.length] + '"></i>' + esc(d.label) + ' ' + d.value + '</span>';
    }).join('') + '</div>';
    el.innerHTML = '<div class="pie-wrap">' + s + legend + '</div>';
  }

  function polar(cx, cy, r, deg) {
    var rad = (deg - 90) * Math.PI / 180;
    return { x: +(cx + r * Math.cos(rad)).toFixed(2), y: +(cy + r * Math.sin(rad)).toFixed(2) };
  }

  // 折线图：data = [{label, value}]，按日期错题数
  function line(el, data) {
    if (!data.length) { el.innerHTML = '<div class="empty">暂无数据</div>'; return; }
    var w = 560, h = 220, padL = 40, padR = 20, padT = 20, padB = 40;
    var max = Math.max.apply(null, data.map(function (d) { return d.value; })) || 1;
    var innerW = w - padL - padR, innerH = h - padT - padB;
    var stepX = data.length > 1 ? innerW / (data.length - 1) : 0;
    var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="折线图">';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + innerH * g / 4;
      s += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (w - padR) + '" y2="' + gy + '" stroke="#E8E4DE" stroke-width="1"/>';
      s += '<text x="' + (padL - 8) + '" y="' + (gy + 4) + '" text-anchor="end" font-size="12" fill="#9AA1A7">' + Math.round(max * (4 - g) / 4) + '</text>';
    }
    var pts = data.map(function (d, i) {
      var x = padL + stepX * i;
      var y = padT + innerH - (d.value / max * innerH);
      return { x: x, y: y, d: d };
    });
    s += '<polyline points="' + pts.map(function (p) { return p.x + ',' + p.y; }).join(' ') + '" fill="none" stroke="#2BB3A3" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
    pts.forEach(function (p, i) {
      s += '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="#fff" stroke="#2BB3A3" stroke-width="2.5"/>';
      var showEvery = data.length > 8 ? Math.ceil(data.length / 8) : 1;
      if (i % showEvery === 0 || i === data.length - 1) {
        s += '<text x="' + p.x + '" y="' + (h - 12) + '" text-anchor="middle" font-size="11" fill="#9AA1A7">' + esc(p.d.label) + '</text>';
      }
    });
    s += '</svg>';
    el.innerHTML = s;
  }

  return { bar: bar, pie: pie, line: line, PALETTE: PALETTE };
})();
