'use strict';
// Don gap (o rieng tren danh sach thieu), tab Thanh pham (ma thieu, ma vuot du bao), man hinh Dong goi.
const donRows = () => (D?.oldDon ? [] : S.loads.don?.data.rows || []);
const tpMapNow = () => S.loads.catalog?.data.catalog.tpMap || {};

/* ---- o Don gap ---- */
function rushBox(urgent, sch) {
  if (S.rushMissing) return `<div class="extra">Muốn dùng Đơn gấp: Quản trị chạy file 05_cap_nhat_1.2.0.sql trên Supabase.</div>`;
  const open = D.rush;
  if (!open.length) return '';
  const info = Object.fromEntries(donRows().map(r => [r.tp, r])), map = tpMapNow();
  const rows = open.map(o => {
    const r = info[o.tp], own = o.by_name === ME.name;
    return `<div class="rush-row"><div><b>${esc(r?.name || o.tp)}</b> <span class="card-meta">${esc(o.tp)}</span>
      <div>Thêm <b>${fmt(o.qty)}</b> ${esc(r?.unit || '')}${o.left < o.qty ? `, đã đóng ${fmt(o.qty - o.left)}, còn <b>${fmt(o.left)}</b>` : ''}</div>
      <div class="card-meta">${esc(o.by_name)} · ${stamp(o.created_at)}</div>
      ${map[o.tp] ? '' : `<div class="warnline">${icon('warn', 12)}<span>Chưa có hệ số, chưa đổi được sang bán thành phẩm</span></div>`}</div>
      <div class="rush-acts">${can('edit') ? `<button type="button" class="nn-btn nn-btn-secondary nn-btn-sm" data-rushdone="${o.id}">Đã xong</button>` : ''}
      ${can('edit') || own ? `<button type="button" class="nn-btn nn-btn-ghost nn-btn-sm" data-rushdel="${o.id}">Xóa</button>` : ''}</div></div>`;
  }).join('');
  return `<section class="rush" aria-label="Đơn gấp"><h3>${icon('warn', 16)}Đơn gấp (${open.length})</h3>${rows}${urgent.map(p => card(p, sch)).join('')}</section>`;
}

/* ---- hop them don gap ---- */
function rushHint() {
  const tp = $('rushTp').value.trim(), qty = parseInt($('rushQty').value.replace(/[^\d]/g, ''), 10);
  const r = donRows().find(x => x.tp === tp), map = tpMapNow()[tp];
  $('rushUnit').textContent = r?.unit || 'đơn vị';
  const parts = [];
  if (r) parts.push(esc(r.name));
  if (tp && (r || map)) {
    if (!map) parts.push('Mã này chưa có hệ số: vẫn lưu được nhưng chưa đổi sang bán thành phẩm');
    else if (qty > 0) parts.push('Đổi ra: ' + Object.entries(map).map(([b, k]) => `${fmt(qty * k / unitOf(P[b]).f)} ${esc(unitOf(P[b]).label)} ${esc(P[b]?.name || b)}`).join(', '));
    const open = D.rush.filter(o => o.tp === tp).reduce((a, o) => a + o.left, 0);
    if (open) parts.push(`Đang có đơn gấp ${fmt(open)} cho mã này, lưu sẽ cộng thêm`);
  }
  $('rushHint').innerHTML = parts.join('. ');
}
function openRush() {
  if (S.rushMissing) return toast('Chưa chạy file 05_cap_nhat_1.2.0.sql trên Supabase.');
  if (!D.hasCatalog) return toast('Chưa có danh mục.');
  $('rushTp').value = ''; $('rushQty').value = '';
  const known = Object.fromEntries(donRows().map(r => [r.tp, r.name]));
  for (const tp of Object.keys(tpMapNow())) known[tp] ??= tp;
  $('rushList').innerHTML = Object.entries(known).map(([tp, name]) => `<option value="${esc(tp)}">${esc(name)}</option>`).join('');
  errBox('rushErr', '');
  rushHint();
  $('rushDlg').showModal();
}
async function refreshRush(message) {
  await sync();
  await reload(); render(); toast(message);
}
async function saveRush() {
  const tp = $('rushTp').value.trim(), text = $('rushQty').value.trim(), qty = parseInt(text.replace(/[.\s]/g, ''), 10);
  if (!donRows().some(r => r.tp === tp) && !tpMapNow()[tp]) return errBox('rushErr', 'Mã thành phẩm không có trong file đơn hàng và danh mục. Gõ tên rồi chọn trong danh sách.');
  if (!/^[\d.\s]+$/.test(text) || !(qty > 0)) return errBox('rushErr', 'Số lượng phải là số nguyên lớn hơn 0.');
  $('rushSave').disabled = true;
  try {
    await DB.addRush({ tp, qty });
    $('rushDlg').close();
    await refreshRush('Đã thêm đơn gấp.');
  } catch (e) { errBox('rushErr', 'Chưa lưu được: ' + (e.message || 'mất kết nối') + '.'); }
  finally { $('rushSave').disabled = false; }
}
// bam hai lan moi lam, tranh bam nham
let rushArmed = '';
async function rushAction(button) {
  const done = button.dataset.rushdone, del = button.dataset.rushdel, key = done ? 'done' + done : 'del' + del;
  if (rushArmed !== key) { rushArmed = key; button.textContent = 'Bấm lần nữa'; return; }
  rushArmed = ''; button.disabled = true;
  try {
    await (done ? DB.doneRush(+done) : DB.delRush(+del));
    await refreshRush(done ? 'Đã đánh dấu xong.' : 'Đã xóa đơn gấp.');
  } catch (e) { await recover(e); }
}

/* ---- tab Thanh pham ---- */
function renderTp() {
  const rows = donRows(), month = D.month;
  const q = $('tpFind').value.trim().toLowerCase();
  document.querySelectorAll('#tpSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === S.tpFilter)));
  $('tpScope').textContent = rows.length
    ? `Theo sheet Report, dự báo ${month}. Thiếu lấy từ cột Nhu cầu đóng gói. Mức gấp theo số ngày tồn: dưới Min là Rất gấp, trên Max là Gấp, ở giữa là Chưa gấp.`
    : 'Chưa nạp file đơn hàng.';
  const packed = r => D.tpPacked[r.tp] || 0, left = r => Math.max(0, r.short - packed(r));
  const short = rows.filter(r => left(r) > 0), over = rows.filter(r => !r.short && r.over > 0);
  $('tpCounts').innerHTML = LEVELS.map(k => `<span class="nn-status nn-tone-${TONE[k][0]}">${icon(TONE[k][1])}${k}: ${short.filter(r => r.pr === k).length}</span>`).join('')
    + `<span class="nn-status nn-tone-success">${icon('pass')}Vượt dự báo: ${over.length}</span>`;
  const byLevel = (a, b) => (left(a) ? RANK[a.pr] : 9) - (left(b) ? RANK[b.pr] : 9) || (left(a) ? (a.days ?? 0) - (b.days ?? 0) : (b.days ?? 99999) - (a.days ?? 99999));
  const list = (S.tpFilter === 'short' ? short : S.tpFilter === 'over' ? over : rows).filter(r => !q || `${r.tp} ${r.name}`.toLowerCase().includes(q)).slice().sort(byLevel);
  const badge = r => left(r) ? prBadge(r.pr) : r.short ? `<span class="nn-status nn-tone-success">${icon('pass')}Đã đóng đủ</span>` : r.over > 0 ? `<span class="nn-status nn-tone-success">${icon('pass')}Vượt dự báo</span>` : `<span class="nn-status nn-tone-info">${icon('pass')}Đủ</span>`;
  $('tpBody').innerHTML = list.map(r => `<tr><td>${badge(r)}</td><td class="nn-mono">${esc(r.tp)}</td><td>${esc(r.name)}</td><td>${esc(r.unit)}</td>
    <td class="num">${fmt(r.stock)}</td><td class="num">${fmt(r.fc)}</td><td class="num">${packed(r) ? fmt(packed(r)) : '—'}</td><td class="num">${left(r) ? '<b>' + fmt(left(r)) + '</b>' : '—'}</td><td class="num">${r.over ? fmt(r.over) : '—'}</td>
    <td class="num">${r.days === null ? '—' : r.days.toLocaleString('vi-VN')}</td></tr>`).join('') || '<tr><td colspan="10">Không có mã nào.</td></tr>';
}

/* ---- man hinh Dong goi (chi Quan tri nhap) ---- */
const knownTp = () => {
  const out = Object.fromEntries(donRows().map(r => [r.tp, r.name]));
  for (const tp of Object.keys(tpMapNow())) out[tp] ??= tp;
  return out;
};
const readQty = text => /^[\d.\s]+$/.test(text.trim()) ? parseInt(text.replace(/[.\s]/g, ''), 10) : NaN;
function packHint() {
  const tp = $('packTp').value.trim(), qty = readQty($('packQty').value);
  const r = donRows().find(x => x.tp === tp), map = tpMapNow()[tp];
  $('packUnit').textContent = r?.unit || 'đơn vị';
  const parts = [];
  if (r) parts.push(esc(r.name));
  if (r || map) {
    if (!map) parts.push('Mã này chưa có hệ số nên không trừ được tồn bán thành phẩm');
    else if (qty > 0) parts.push('Dùng ' + Object.entries(map).map(([b, k]) => `${fmt(qty * k / unitOf(P[b]).f)} ${esc(unitOf(P[b]).label)} ${esc(P[b]?.name || b)}`).join(', '));
    const rush = D.rush.filter(o => o.tp === tp).reduce((a, o) => a + o.left, 0);
    if (rush) parts.push(`Trừ vào đơn gấp trước (còn ${fmt(rush)})`);
    const short = r ? Math.max(0, r.short - (D.tpPacked[tp] || 0)) : 0;
    if (short) parts.push(`Đang thiếu theo file ${fmt(short)}`);
  }
  $('packHint').innerHTML = parts.join('. ');
}
function renderPack() {
  const names = knownTp(), info = Object.fromEntries(donRows().map(r => [r.tp, r]));
  $('packList').innerHTML = Object.entries(names).map(([tp, name]) => `<option value="${esc(tp)}">${esc(name)}</option>`).join('');
  $('packDay').value = S.packDay; $('packDay').max = todayISO();
  document.querySelectorAll('#packFac button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === S.packFac)));
  $('packWarn').innerHTML = S.packMissing ? `<div class="check"><span class="nn-tone-warning">${icon('warn')}</span><span>Muốn nhập đóng gói: chạy file 06_cap_nhat_1.3.0.sql trên Supabase.</span></div>` : '';
  $('packSave').disabled = S.packMissing;
  const rows = S.packing.filter(e => e.day === S.packDay).slice().reverse();
  $('packTitle').textContent = `Đã nhập ngày ${dmy(S.packDay)} (${rows.length} dòng)`;
  $('packBody').innerHTML = rows.map(e => `<tr><td class="nn-mono">${esc(e.tp)}</td><td>${esc(names[e.tp] || e.tp)}</td><td>${FAC[e.factory]}</td>
    <td class="num"><b>${fmt(e.qty)}</b> ${esc(info[e.tp]?.unit || '')}</td><td>${esc(e.by_name)} · ${stamp(e.created_at)}</td>
    <td><button type="button" class="nn-btn nn-btn-ghost nn-btn-sm" data-packdel="${e.id}">Xóa</button></td></tr>`).join('') || '<tr><td colspan="6">Chưa nhập dòng nào.</td></tr>';
  packHint();
}
async function savePack() {
  const tp = $('packTp').value.trim(), qty = readQty($('packQty').value), day = $('packDay').value;
  if (S.packMissing) return;
  if (!day || day > todayISO()) return errBox('packErr', 'Ngày đóng gói không được sau hôm nay.');
  if (!knownTp()[tp]) return errBox('packErr', 'Mã thành phẩm không có trong file đơn hàng và danh mục. Gõ tên rồi chọn trong danh sách.');
  if (!(qty > 0)) return errBox('packErr', 'Số lượng phải là số nguyên lớn hơn 0.');
  errBox('packErr', '');
  $('packSave').disabled = true;
  try {
    await DB.addPack({ day, factory: S.packFac, tp, qty });
    $('packTp').value = ''; $('packQty').value = '';
    S.packDay = day;
    await refreshRush(`Đã lưu đóng gói ${tp}: ${fmt(qty)}.`);
    $('packTp').focus();
  } catch (e) { errBox('packErr', 'Chưa lưu được: ' + (e.message || 'mất kết nối') + '.'); }
  finally { $('packSave').disabled = false; }
}
async function deletePack(button) {
  const key = 'pack' + button.dataset.packdel;
  if (rushArmed !== key) { rushArmed = key; button.textContent = 'Bấm lần nữa'; return; }
  rushArmed = ''; button.disabled = true;
  try { await DB.delPack(+button.dataset.packdel); await refreshRush('Đã xóa dòng đóng gói.'); }
  catch (e) { await recover(e); }
}

/* ---- su kien ---- */
$('addRush').onclick = openRush;
$('rushSave').onclick = saveRush;
$('rushCancel').onclick = () => $('rushDlg').close();
$('rushDlg').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); saveRush(); } });
for (const id of ['rushTp', 'rushQty']) $(id).addEventListener('input', rushHint);
$('list').addEventListener('click', e => { const b = e.target.closest('[data-rushdone], [data-rushdel]'); if (b) rushAction(b); });
$('tpSeg').onclick = e => { const t = e.target.dataset.t; if (t) { S.tpFilter = t; renderTp(); } };
$('tpFind').oninput = renderTp;
$('packSave').onclick = savePack;
$('packBody').onclick = e => { const b = e.target.closest('[data-packdel]'); if (b) deletePack(b); };
for (const id of ['packTp', 'packQty']) {
  $(id).addEventListener('input', packHint);
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (id === 'packTp') $('packQty').focus(); else savePack(); } });
}
$('packDay').onchange = e => { if (e.target.value) { S.packDay = e.target.value; renderPack(); } };
$('packFac').onclick = e => { const f = e.target.dataset.f; if (f) { S.packFac = f; save(); renderPack(); } };

