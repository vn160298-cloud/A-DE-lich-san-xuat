'use strict';
// Phieu ke hoach PD-FO-01
// anh chup mot phieu tuan cua mot nha may, de so voi phieu da gui
function snapshot(items, down, week, fac) {
  const kips = KIPS.filter(k => k.fac === fac).map(k => k.k), ids = {};
  for (const it of items) if (kips.includes(it.kip) && weekStartOf(it.date) === week) ids[it.id] = [it.date, it.kip, it.code || it.name, it.qty, it.lot, it.note, it.steril ?? ''].join('|');
  return { ids, down: Object.keys(down).filter(x => { const [d, k] = x.split('|'); return kips.includes(k) && weekStartOf(d) === week; }).sort() };
}
const sameSnap = (a, b) => JSON.stringify(a.down) === JSON.stringify(b.down) && Object.keys(a.ids).length === Object.keys(b.ids).length && Object.keys(a.ids).every(k => a.ids[k] === b.ids[k]);
/* ---- phieu PD-FO-01 ---- */
const DOW_FULL = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const SLIP_COLS = [
  ['NO', 46], ['Lệnh sản xuất', 84], ['Ngày sản xuất', 110], ['Ca thực hiện', 88], ['Sản phẩm', 206], ['Mã lô', 120], ['Tổng sản lượng dự kiến', 116],
  ['Tình trạng đơn', 94], ['Số lượng hao hụt', 94], ['Số lượng sản xuất thực', 94], ['Tỷ lệ nguyên liệu yến', 94], ['Ký xác nhận', 90], ['Đại diện Ca', 80], ['Ghi chú', 284]
];
const slipDates = () => S.slipDay !== '' ? [addDays(S.week, +S.slipDay)] : [0, 1, 2, 3, 4, 5, 6].map(i => addDays(S.week, i));

// moi kip co it nhat 2 dong nhu phieu giay; ghi chu thu hai tro di xuong dong duoi
function slipRows() {
  const fac = S.slipFac, nums = orderNumbers(), rows = [], missing = { lot: 0, items: 0 };
  let total = 0;
  const rev = revision();
  for (const date of slipDates()) {
    const off = isOff(date);
    KIPS.filter(k => k.fac === fac).forEach(k => {
      const block = [];
      if (!off) {
        for (const it of S.items.filter(x => x.date === date && x.kip === k.k)) {
          const p = P[it.code], u = unitOf(p), notes = (it.note || '').split(';').map(t => t.trim()).filter(Boolean);
          const hand = [it.status, it.loss, it.actual, it.nest];
          const steril = it.steril ?? (p ? sterilOf(it.code, fac) : '');
          const free = !hand.some(Boolean);
          block.push({ changed: rev.ids.has(it.id), color: S.colors[it.code], name: itemName(it), lot: it.lot, qty: fmt(it.qty) + (u.f > 1 ? ' kg' : ''), hand, sign: it.sign,
            note: free ? notes[0] || '' : '', program: [/^\d/.test(steril) ? 'Chương trình ' + steril : steril, free ? '' : notes.join('; ')].filter(Boolean).join('; ') });
          if (free) notes.slice(1).forEach(n => block.push({ note: n }));
          missing.items++; if (!it.lot) missing.lot++;
          if (u.f === 1) total += it.qty;
        }
      }
      if (!off && S.down[date + '|' + k.k]) block.unshift({ down: true, changed: rev.down.has(date + '|' + k.k) });
      if (!off) while (block.length < 2) block.push({});
      if (off) block.push({ off: true });
      Object.assign(block[0], { kip: 'KIP ' + k.k, ca: 'Ca ' + k.ca });
      if (k.ca === 1) Object.assign(block[0], { date: dmy(date), order: off ? '' : nums[date + '|' + fac] ?? '' });
      rows.push(...block);
    });
  }
  return { rows, total, missing, rev };
}
// so lich hien tai voi ban phieu da gui: lan dieu chinh va cac dong doi
function revision() {
  const list = S.issued[S.week + '|' + S.slipFac] || [], now = snapshot(S.items, S.down, S.week, S.slipFac);
  const same = list.length && sameSnap(list[list.length - 1], now);
  const n = same ? list.length - 1 : list.length, base = list[n - 1];
  return { n: base ? n : 0, ids: new Set(base ? Object.keys(now.ids).filter(id => now.ids[id] !== base.ids[id]) : []), down: new Set(base ? now.down.filter(x => !base.down.includes(x)) : []) };
}
function markIssued() {
  if (S.slipDay !== '' || !can('edit')) return;
  const key = S.week + '|' + S.slipFac, list = S.issued[key] || (S.issued[key] = []), now = snapshot(S.items, S.down, S.week, S.slipFac);
  if (list.length && sameSnap(list[list.length - 1], now)) return;
  list.push(now);
  DB.addIssued({ week: S.week, factory: S.slipFac, snapshot: now }).catch(e => toast('Chưa ghi được phiếu đã gửi: ' + e.message));
}

function drawSlip() {
  const { rows, total, missing, rev } = slipRows();
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
  const ink = v('--ink'), grid = v('--ink-muted'), yellow = v('--brand-yellow'), white = v('--surface-raised');
  const M = 16, W = SLIP_COLS.reduce((a, c) => a + c[1], 0), xs = [];
  SLIP_COLS.reduce((a, c) => { xs.push(a); return a + c[1]; }, 0);
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  const font = (size, bold) => `${bold ? '700 ' : ''}${size}px "Times New Roman", serif`;
  const wrap = (text, width) => {
    const out = [''];
    for (const word of String(text || '').split(' ')) {
      const t = out[out.length - 1] ? out[out.length - 1] + ' ' + word : word;
      if (g.measureText(t).width > width && out[out.length - 1]) out.push(word); else out[out.length - 1] = t;
    }
    return out;
  };
  const LH = 19, NOTE_W = SLIP_COLS.slice(7, 11).reduce((a, c) => a + c[1], 0);
  g.font = font(17);
  for (const r of rows) {
    r.nameL = wrap(r.name, SLIP_COLS[4][1] - 10);
    r.noteL = wrap(r.note, NOTE_W - 12);
    r.progL = wrap(r.program, SLIP_COLS[13][1] - 10);
    r.h = Math.max(1, r.nameL.length, r.noteL.length, r.progL.length) * LH + 9;
  }
  const foot = S.footNotes.split('\n').map(t => t.trim()).filter(Boolean);
  const TOP = 90, HEAD_H = 90, bodyH = rows.reduce((a, r) => a + r.h, 0);
  const H = TOP + HEAD_H + bodyH + 28 + 12 + Math.max(foot.length * 24, 120) + 10;
  cv.width = (W + M * 2) * 2; cv.height = (H + M * 2) * 2;
  g.scale(2, 2);
  g.fillStyle = white; g.fillRect(0, 0, W + M * 2, H + M * 2);
  g.translate(M, M);
  g.textBaseline = 'middle'; g.lineWidth = 1; g.strokeStyle = grid;
  const box = (x, y, w, h, fill) => { if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); } g.strokeRect(x + .5, y + .5, w, h); };
  // chu can giua trong o, nhieu dong
  const text = (lines, x, y, w, h, o = {}) => {
    g.fillStyle = o.color || ink; g.font = font(o.size || 17, o.bold);
    g.textAlign = o.align || 'center';
    const list = [].concat(lines), tx = g.textAlign === 'left' ? x + 6 : g.textAlign === 'right' ? x + w - 6 : x + w / 2;
    const step = o.step || LH;
    list.forEach((t, i) => g.fillText(t ?? '', tx, y + h / 2 + (i - (list.length - 1) / 2) * step));
  };
  // dau phieu
  const leftW = xs[3], rightX = xs[11], titleW = rightX - leftW;
  box(0, 0, leftW, TOP); text(S.form.company, 0, 0, leftW, TOP, { bold: true, size: 20, color: v('--brand-red') });
  const range = S.slipDay === '' ? `TUẦN ${weekNo(S.week)} (${dmy(S.week)} - ${dmy(addDays(S.week, 6))})` : `NGÀY ${dmy(slipDates()[0])} (TUẦN ${weekNo(S.week)})`;
  box(leftW, 0, titleW, TOP);
  const title = `KẾ HOẠCH SẢN XUẤT ${range} NHÀ MÁY ${FAC[S.slipFac].toLocaleUpperCase('vi-VN')}`;
  text(title, leftW, rev.n ? -13 : 0, titleW, TOP, { bold: true, size: 22 });
  if (rev.n) text(`ĐIỀU CHỈNH LẦN ${rev.n}, NGÀY ${dmy(D.today)} (dòng chữ đỏ có dấu * là thay đổi)`, leftW, 18, titleW, TOP, { bold: true, size: 18, color: v('--brand-red') });
  ['Mã số : ' + S.form.code, 'Phiên bản : ' + S.form.version, 'Ngày hiệu lực : ' + S.form.date].forEach((t, i) => { box(rightX, i * 30, W - rightX, 30); text(t, rightX, i * 30, W - rightX, 30, { align: 'left' }); });
  // tieu de cot
  SLIP_COLS.forEach(([label, w], i) => { box(xs[i], TOP, w, HEAD_H); g.font = font(17); text(wrap(label, w - 10), xs[i], TOP, w, HEAD_H); });
  // than phieu
  let y = TOP + HEAD_H;
  rows.forEach((r, n) => {
    const merged = !!r.note;
    SLIP_COLS.forEach(([, w], i) => {
      if (merged && i > 7 && i <= 10) return;
      const width = merged && i === 7 ? NOTE_W : w;
      const tint = r.color?.c && (i === 4 || (r.color.row && i > 4)) ? TINT[r.color.c] : null;
      box(xs[i], y, width, r.h, !tint && (i === 5 || (i === 13 && (r.off || r.down))) ? yellow : null);
      if (tint) { g.globalAlpha = tint[1]; g.fillStyle = v(tint[0]); g.fillRect(xs[i] + 1, y + 1, width - 1, r.h - 1); g.globalAlpha = 1; }
    });
    const red = r.changed ? v('--brand-red') : null;
    const at = (i, val, o) => text(val, xs[i], y, SLIP_COLS[i][1], r.h, red && i >= 4 ? { ...o, color: red } : o);
    at(0, n + 1 + (r.changed ? ' *' : ''), red ? { color: red, bold: true } : undefined); at(1, r.order ?? ''); at(2, r.date || ''); at(3, r.kip || '');
    at(4, r.nameL); at(5, r.lot || '', { bold: true }); at(6, r.qty || '');
    if (merged) text(r.noteL, xs[7], y, NOTE_W, r.h, { align: 'left', color: red || undefined });
    else (r.hand || []).forEach((h, i) => at(7 + i, h || ''));
    at(11, r.sign || ''); at(12, r.ca || '');
    at(13, r.off ? 'OFF' : r.down ? 'MÁY HƯ' : r.progL, r.down ? { bold: true } : undefined);
    y += r.h;
  });
  box(xs[6], y, SLIP_COLS[6][1], 28); text(fmt(total), xs[6], y, SLIP_COLS[6][1], 28, { bold: true, size: 19 });
  y += 28 + 12;
  g.fillStyle = ink; g.textAlign = 'left'; g.font = font(18, true); g.fillText('Note:', xs[2], y + 12);
  g.fillRect(xs[2], y + 22, g.measureText('Note:').width, 1);
  g.font = font(18); foot.forEach((t, i) => g.fillText('- ' + t, xs[3], y + 12 + i * 24));
  const [sy, sm, sd] = (S.signDate || D.today).split('-');
  const sx = xs[9], sw = W - xs[9];
  text(`TP. HCM, Ngày ${+sd} tháng ${+sm} năm ${sy}`, sx, y + 24, sw, 24, { size: 18 });
  text('Quản đốc Nhà máy', sx, y + 50, sw, 24, { size: 18 });
  text(S.signer, sx, y + 100, sw, 24, { size: 18 });
  return { cv, missing };
}

let slipCanvas = null;
const slipName = ext => `KHSX_tuan${weekNo(S.week)}${S.slipDay === '' ? '' : '_' + dm(slipDates()[0]).replace('/', '-')}_${S.slipFac === 'LL' ? 'LoLu' : 'BinhChieu'}.${ext}`;
const slipBlob = () => new Promise(res => slipCanvas.toBlob(res, 'image/png'));
// PDF mot trang A4 ngang chua anh phieu
function buildPdf(cv) {
  const jpg = Uint8Array.from(atob(cv.toDataURL('image/jpeg', .92).split(',')[1]), c => c.charCodeAt(0));
  const PW = 842, PH = 595, k = Math.min((PW - 24) / cv.width, (PH - 24) / cv.height), w = cv.width * k, h = cv.height * k;
  const draw = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((PW - w) / 2).toFixed(2)} ${(PH - 12 - h).toFixed(2)} cm /Im0 Do Q`;
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, ...body) => { offs[n] = len; put(`${n} 0 obj\n`); body.forEach(put); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream');
  obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = len;
  put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

function renderSlip() {
  const start = S.week;
  $('sWeek').textContent = `Tuần ${weekNo(start)}  (${dmy(start)} – ${dmy(addDays(start, 6))})`;
  document.querySelectorAll('#sFac button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === S.slipFac)));
  $('sDay').innerHTML = '<option value="">Cả tuần</option>' + [0, 1, 2, 3, 4, 5, 6].filter(i => !isOff(addDays(start, i))).map(i => `<option value="${i}">${DOW_FULL[i]} ${dm(addDays(start, i))}</option>`).join('');
  if (S.slipDay !== '' && isOff(addDays(start, +S.slipDay))) S.slipDay = '';
  $('sDay').value = S.slipDay;
  if (document.activeElement !== $('fName')) $('fName').value = S.signer;
  $('fDate').value = S.signDate;
  if (document.activeElement !== $('fNotes')) $('fNotes').value = S.footNotes;
  const { cv, missing } = drawSlip();
  slipCanvas = cv;
  $('slipImg').src = cv.toDataURL('image/png');
  $('slipMsg').textContent = !missing.items ? 'Phiếu này chưa có lệnh nào. Xếp lịch ở tab Lịch tuần.'
    : `${missing.items} lệnh${missing.lot ? `, trong đó ${missing.lot} lệnh chưa có mã lô` : ''}. Ảnh dưới đây đúng như tệp xuất ra.`;
}

$('slipImg').onclick = () => $('slipImg').classList.toggle('zoom');
$('sPrev').onclick = () => { S.week = addDays(S.week, -7); S.slipDay = ''; render(); };
$('sNext').onclick = () => { S.week = addDays(S.week, 7); S.slipDay = ''; render(); };
$('sFac').onclick = e => { const f = e.target.dataset.f; if (f) { S.slipFac = f; render(); } };
$('sDay').onchange = e => { S.slipDay = e.target.value; render(); };
$('fName').oninput = e => { S.signer = e.target.value; render(); };
$('fDate').onchange = e => { S.signDate = e.target.value || D.today; render(); };
$('fNotes').onchange = e => { S.footNotes = e.target.value; render(); };
$('sPng').onclick = async () => { if (await saveFile(slipName('png'), await slipBlob(), 'slipMsg')) markIssued(); };
$('sPdf').onclick = async () => { if (await saveFile(slipName('pdf'), buildPdf(slipCanvas), 'slipMsg')) markIssued(); };
$('sCopy').onclick = async () => {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': slipBlob() })]); $('slipMsg').textContent = 'Đã sao chép ảnh. Dán vào Zalo.'; markIssued(); }
  catch (e) { $('slipMsg').textContent = 'Trình duyệt không cho sao chép. Bấm chuột phải vào ảnh, chọn sao chép hình ảnh (điện thoại: nhấn giữ ảnh).'; }
};
// nut Chia se chi hien tren may cho phep chia se tep
try { $('sShare').hidden = !navigator.canShare?.({ files: [new File(['x'], 'a.png', { type: 'image/png' })] }); } catch (e) { }
$('sShare').onclick = async () => {
  try { await navigator.share({ files: [new File([await slipBlob()], slipName('png'), { type: 'image/png' })] }); markIssued(); }
  catch (e) { if (e.name !== 'AbortError') $('slipMsg').textContent = 'Không chia sẻ được ở đây. Dùng Tải ảnh rồi gửi qua Zalo.'; }
};
