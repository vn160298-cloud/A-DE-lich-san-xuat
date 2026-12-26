'use strict';
// Man hinh NVL thieu va gui mua hang
const nvlStockText = () => S.loads.nvl ? `Tồn NVL nạp ${stamp(S.loads.nvl.created_at)}` : 'Chưa nạp tồn NVL';
const NVL_ST = {
  short: ['danger', 'fail', 'Thiếu'],
  wait: ['warning', 'hold', 'Đủ nếu chờ kiểm đạt'],
  none: ['info', 'info', 'Chưa có số liệu'],
  ok: ['success', 'pass', 'Đủ']
};
const NVL_RANK = { short: 0, wait: 1, none: 2, ok: 3 };
// lenh tinh NVL: tu hom nay, khong tinh ngay nghi, xep theo ngay roi ca
function datedLines() {
  return S.items.filter(it => it.date >= D.today && !isOff(it.date) && afterLine(D.cuts.nvl, it))
    .sort((a, b) => a.date.localeCompare(b.date) || KIPS.find(k => k.k === a.kip).ca - KIPS.find(k => k.k === b.kip).ca);
}
function nvlCalc(mode) {
  const lines = datedLines(), req = [], noBom = new Set();
  let free = 0;
  for (const it of lines) {
    if (!it.code || !D.bom[it.code]) { it.code && P[it.code] ? noBom.add(P[it.code].name) : free++; continue; }
    req.push({ code: it.code, qty: it.qty * unitOf(P[it.code]).f, date: it.date, kip: it.kip });
  }
  if (mode === 'month') {
    const sch = scheduled();
    for (const p of Object.values(P)) {
      const rest = shortOf(p, sch);
      if (rest <= 0) continue;
      if (D.bom[p.code]) req.push({ code: p.code, qty: rest, date: null }); else noBom.add(p.name);
    }
  }
  const rows = {};
  for (const r of req) {
    for (const [m, q] of D.bom[r.code]) {
      const x = rows[m] || (rows[m] = { code: m, ...D.mat[m], need: 0, from: null, used: new Set(), lines: [] });
      x.need += r.qty * q;
      x.lines.push({ code: r.code, date: r.date, kip: r.kip, qty: r.qty, per: q, sum: x.need });
      x.used.add(P[r.code].name);
      if (x.from === null && r.date && x.has && x.need > x.ok + 1e-6) x.from = r.date;
    }
  }
  const list = Object.values(rows);
  for (const x of list) {
    x.st = !x.has ? 'none' : x.need <= x.ok + 1e-6 ? 'ok' : x.need <= x.ok + x.wait + 1e-6 ? 'wait' : 'short';
    x.short = x.has ? Math.max(0, x.need - x.ok) : null;
  }
  list.sort((a, b) => NVL_RANK[a.st] - NVL_RANK[b.st] || (a.from || '9999').localeCompare(b.from || '9999') || a.code.localeCompare(b.code));
  return { list, lines, noBom: [...noBom], free };
}
const fromText = x => x.st === 'ok' || x.st === 'none' ? '' : x.from ? dmy(x.from) : 'Chưa xếp lịch';
function scopeText(lines) {
  const range = lines.length ? `${lines.length} lệnh từ ${dm(lines[0].date)} đến ${dmy(lines[lines.length - 1].date)}` : 'chưa có lệnh nào từ hôm nay';
  return S.nvlMode === 'board' ? `Theo lịch đã xếp: ${range}.` : `Cả phần còn thiếu của tháng ${D.month || ''}, gồm ${range}.`;
}
function renderNvl() {
  const c = nvlCalc(S.nvlMode), n = k => c.list.filter(x => x.st === k).length;
  const boardShort = S.nvlMode === 'board' ? n('short') : nvlCalc('board').list.filter(x => x.st === 'short').length;
  $('nvlTab').innerHTML = boardShort ? `<span class="nn-status nn-tone-danger">${boardShort}</span>` : '';
  document.querySelectorAll('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === S.nvlMode)));
  $('nvlAll').checked = S.nvlAll;
  $('nvlScope').textContent = `${scopeText(c.lines)} ${nvlStockText()} (gộp 2 nhà máy, chỉ của ${D.cfg.owner}); chưa tính hàng đang về. Thiếu = Cần − Tồn đạt. Định mức bao bì là đề xuất, chưa được Kỹ thuật xác nhận.`;
  document.querySelector('[data-m=month]').textContent = 'Cả nhu cầu tháng ' + (D.month || '');
  $('nvlCounts').innerHTML = Object.keys(NVL_ST).map(k => `<span class="nn-status nn-tone-${NVL_ST[k][0]}">${icon(NVL_ST[k][1])}${NVL_ST[k][2]}: ${n(k)}</span>`).join('');
  const warn = [];
  if (c.noBom.length) warn.push('Chưa có định mức: ' + c.noBom.join(', '));
  if (c.free) warn.push(`${c.free} lệnh gõ tên tự do`);
  $('nvlWarn').innerHTML = warn.length ? `<div class="nn-alert nn-alert-warning" role="status"><span class="nn-alert-icon nn-tone-warning">${icon('warn', 20)}</span><div class="nn-alert-body"><div class="nn-alert-title">Chưa kiểm được NVL cho một số lệnh</div><div class="nn-alert-text">${esc(warn.join('. '))}.</div></div></div>` : '';
  const rows = S.nvlAll ? c.list : c.list.filter(x => x.st !== 'ok');
  $('nvlBody').innerHTML = rows.map(x => `<tr>
    <td><span class="nn-status nn-tone-${NVL_ST[x.st][0]}">${icon(NVL_ST[x.st][1])}${NVL_ST[x.st][2]}</span></td>
    <td class="nn-mono">${x.code}</td>
    <td><b>${esc(x.name)}</b><div class="card-meta">Dùng cho: ${esc([...x.used].join(', '))}</div><button type="button" class="link" data-calcm="${esc(x.code)}">Cách tính</button></td>
    <td data-label="ĐVT" class="num">${uOf(x.unit).label}</td>
    <td data-label="Cần" class="num">${fmtU(x.need, x.unit)}</td>
    <td data-label="Tồn đạt" class="num">${x.has ? fmtU(x.ok, x.unit) : '—'}</td>
    <td data-label="Chờ kiểm" class="num">${x.has ? fmtU(x.wait, x.unit) : '—'}</td>
    <td data-label="Thiếu" class="num${x.st === 'short' ? ' short' : ''}">${x.short > 0 ? fmtU(x.short, x.unit) : '—'}</td>
    <td data-label="Thiếu từ ngày" class="num">${fromText(x) || '—'}</td></tr>`).join('')
    || `<tr><td colspan="9">${c.list.length ? 'Không thiếu mã nào. Tích "Xem cả mã đủ" để xem hết.' : 'Chưa có lệnh nào để tính. Xếp lịch ở tab Lịch tuần.'}</td></tr>`;
}

function openNvlCalc(code) {
  const x = nvlCalc(S.nvlMode).list.find(v => v.code === code);
  if (!x) return;
  const unit = uOf(x.unit).label, q = v => fmtU(v, x.unit);
  let marked = false;
  const rows = x.lines.map(l => {
    const p = P[l.code], crossed = !marked && x.has && l.sum > x.ok + 1e-6;
    if (crossed) marked = true;
    return `<tr${crossed ? ' class="cross"' : ''}><td>${l.date ? `${DAY(l.date)}, KIP ${l.kip}` : 'Chưa xếp lịch'}</td><td>${esc(p.name)}</td>
      <td class="num">${l.qty.toLocaleString('vi-VN')} ${esc(p.unit)}</td><td class="num">× ${numIn(l.per)} ${esc(x.unit)}</td><td class="num">${q(l.qty * l.per)}</td><td class="num">${q(l.sum)}</td></tr>`;
  }).join('');
  const line = (label, v, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num">${v}</td></tr>`;
  $('calcTitle').textContent = `Cách tính: ${x.name}`;
  $('calcBody').innerHTML = `<div class="nn-label">1. Lượng cần theo lịch = sản lượng × định mức (cột cần tính bằng ${unit})</div>
    <div class="nn-table-wrap"><table class="nn-table calc"><thead><tr><th>Lệnh</th><th>Bán thành phẩm</th><th class="num">Sản lượng</th><th class="num">Định mức</th><th class="num">Cần</th><th class="num">Cộng dồn</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="nn-label">2. So với tồn kho (${unit})</div>
    <div class="nn-table-wrap"><table class="nn-table calc"><tbody>
      ${line('Cần', q(x.need))}
      ${x.has && x.spent ? line('Tồn đạt trong file', q(x.fileOk)) + line('Đã dùng cho lệnh đã chạy từ lúc xuất file', q(x.spent)) : ''}
      ${line(x.spent ? 'Tồn đạt hiện tại' : 'Tồn đạt', x.has ? '− ' + q(x.ok) : 'không có trong file tồn')}
      ${x.has ? line(x.short > 0 ? 'Thiếu' : 'Còn dư', q(x.short > 0 ? x.short : x.ok - x.need), 'sum') + line('Đang chờ kiểm (chưa tính)', q(x.wait)) : ''}
    </tbody></table></div>
    <div class="card-meta">Dòng tô màu là lệnh đầu tiên vượt tồn đạt, tức ngày bắt đầu thiếu. ${scopeText(datedLines())} Chưa tính hàng đang về.</div>`;
  $('calc').showModal();
}

/* ---- gui mua hang: anh va Excel ---- */
const HEAD = ['Mã', 'Nguyên liệu, bao bì', 'ĐVT', 'Cần', 'Tồn đạt', 'Chờ kiểm', 'Thiếu', 'Thiếu từ ngày'];
function sendRows() {
  const c = nvlCalc(S.nvlMode);
  const keep = x => x.st === 'short' || (x.st === 'wait' && $('incWait').checked) || (x.st === 'none' && $('incNone').checked);
  return { c, rows: c.list.filter(keep) };
}
const sendTitle = () => 'NVL cần mua – lập ngày ' + dmy(D.today);
const sendNote = c => `${scopeText(c.lines)} ${nvlStockText()}, chưa tính hàng đang về.`;
const fileName = ext => `NVL_can_mua_${D.today}.${ext}`;
const rowCells = (x, val) => [x.code, x.name, uOf(x.unit).label, val(x.need, x), x.has ? val(x.ok, x) : '—', x.has ? val(x.wait, x) : '—', x.short > 0 ? val(x.short, x) : '—', fromText(x) || '—'];

function drawImage({ c, rows }) {
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
  const W = 1100, cols = [96, 380, 56, 110, 110, 100, 110, 138], pad = 10, lh = 20;
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  const font = (w, s) => `${w} ${s}px ${v('--font-sans')}`;
  const wrap = (text, width) => {
    const out = [''];
    for (const word of String(text).split(' ')) {
      const t = out[out.length - 1] ? out[out.length - 1] + ' ' + word : word;
      if (g.measureText(t).width > width && out[out.length - 1]) out.push(word); else out[out.length - 1] = t;
    }
    return out;
  };
  g.font = font(400, 14);
  const body = rows.map(x => { const cells = rowCells(x, (n, r) => fmtU(n, r.unit)); const name = wrap(cells[1], cols[1] - pad * 2); return { cells, name, h: Math.max(1, name.length) * lh + 12, st: x.st }; });
  g.font = font(400, 13);
  const note = wrap(sendNote(c), W - 40);
  const top = 56 + note.length * 18, H = top + 32 + body.reduce((a, r) => a + r.h, 0) + 20;
  cv.width = W * 2; cv.height = H * 2; g.scale(2, 2);
  g.fillStyle = v('--surface-raised'); g.fillRect(0, 0, W, H);
  g.textBaseline = 'top';
  g.fillStyle = v('--ink'); g.font = font(700, 20); g.fillText(sendTitle(), 20, 18);
  g.fillStyle = v('--ink-muted'); g.font = font(400, 13); note.forEach((t, i) => g.fillText(t, 20, 48 + i * 18));
  const x0 = 0, xs = []; cols.reduce((a, w) => { xs.push(a); return a + w; }, x0);
  const cell = (text, i, y, right) => { g.textAlign = right ? 'right' : 'left'; g.fillText(text, right ? xs[i] + cols[i] - pad : xs[i] + pad, y); g.textAlign = 'left'; };
  const isNum = i => i >= 3 && i <= 6;
  let y = top;
  g.fillStyle = v('--surface-sunken'); g.fillRect(0, y, W, 32);
  g.fillStyle = v('--ink-muted'); g.font = font(600, 12); HEAD.forEach((t, i) => cell(t.toUpperCase(), i, y + 9, isNum(i)));
  y += 32;
  for (const r of body) {
    g.fillStyle = v('--line'); g.fillRect(0, y, W, 1);
    g.fillStyle = v('--ink'); g.font = font(400, 14);
    r.cells.forEach((t, i) => {
      if (i === 1) { r.name.forEach((part, k) => cell(part, 1, y + 7 + k * lh)); return; }
      g.font = font(i === 6 && r.st === 'short' ? 700 : 400, 14);
      cell(t, i, y + 7, isNum(i));
    });
    y += r.h;
  }
  return cv;
}

function buildXlsx({ c, rows }) {
  return writeXlsx([{ name: 'NVL can mua', widths: [12, 48, 7, 14, 14, 14, 14, 16], rows: [[[sendTitle(), 2]], [sendNote(c)], [], HEAD.map(h => [h, 1]),
    ...rows.map(x => rowCells(x, (n, r) => shown(n, r.unit)).map((v, i) => [v, i >= 3 && i <= 6 ? 3 : 0]))] }]);
}

async function saveFile(filename, data, msgId = 'sendMsg') {
  const say = t => { $(msgId).textContent = t; };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data); link.download = filename; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  say('Đã tải ' + filename);
  return true;
}
let sendCanvas = null;
function renderSend() {
  const data = sendRows(), has = data.rows.length > 0;
  sendCanvas = has ? drawImage(data) : null;
  $('sendImg').hidden = !has;
  if (has) $('sendImg').src = sendCanvas.toDataURL('image/png');
  $('sendMsg').textContent = has ? `${data.rows.length} mã trong danh sách.` : 'Không có mã nào để gửi.';
  for (const id of ['copyImg', 'saveImg', 'saveXlsx']) $(id).disabled = !has;
}
const pngBlob = () => new Promise(res => sendCanvas.toBlob(res, 'image/png'));
$('openSend').onclick = () => { renderSend(); $('send').showModal(); };
$('sendClose').onclick = () => $('send').close();
$('incWait').onchange = renderSend;
$('incNone').onchange = renderSend;
$('saveXlsx').onclick = () => saveFile(fileName('xlsx'), buildXlsx(sendRows()));
$('saveImg').onclick = async () => saveFile(fileName('png'), await pngBlob());
$('copyImg').onclick = async () => {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob() })]); $('sendMsg').textContent = 'Đã sao chép ảnh. Dán vào Zalo.'; }
  catch (e) { $('sendMsg').textContent = 'Trình duyệt không cho sao chép. Bấm chuột phải vào ảnh, chọn sao chép hình ảnh.'; }
};
$('nvlBody').addEventListener('click', e => { const code = e.target.closest('[data-calcm]')?.dataset.calcm; if (code) openNvlCalc(code); });
$('modeSeg').onclick = e => { const m = e.target.dataset.m; if (m) { S.nvlMode = m; render(); } };
$('nvlAll').onchange = e => { S.nvlAll = e.target.checked; render(); };
