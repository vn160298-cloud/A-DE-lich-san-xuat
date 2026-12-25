'use strict';
// Man hinh lich tuan va danh sach ban thanh pham thieu
let ED = null;
const isOff = date => S.off[date] ?? dow(date) === 0;
const sterilOf = (code, fac) => (S.steril.find(x => x.code === code && x.nm === fac) || S.steril.find(x => x.code === code) || {}).prog || '';
const itemName = it => it.code && P[it.code] ? P[it.code].name : it.name;
const facOf = kip => KIPS.find(x => x.k === kip).fac;

// so lenh: tu tang theo ngay lam viec cua tung nha may tu so da nhap, sua duoc
function orderNumbers() {
  const out = {}, last = { LL: null, BC: null }, keys = Object.keys(S.orders);
  if (!keys.length) return out;
  const end = addDays(S.week, 6);
  for (let date = keys.map(k => k.slice(0, 10)).sort()[0]; date <= end; date = addDays(date, 1)) {
    if (isOff(date)) continue;
    for (const fac of ['LL', 'BC']) {
      const key = date + '|' + fac, val = S.orders[key] ?? (last[fac] === null ? '' : last[fac] + 1);
      out[key] = val;
      const n = parseInt(val, 10);
      if (!Number.isNaN(n)) last[fac] = n;
    }
  }
  return out;
}

// da xep tu hom nay tro di (ngay da qua coi nhu da nam trong file ton)
function scheduled() {
  const out = {};
  for (const it of S.items) {
    if (!it.code || !P[it.code] || it.date < D.today || isOff(it.date)) continue;
    out[it.code] = (out[it.code] || 0) + it.qty * unitOf(P[it.code]).f;
  }
  return out;
}
const shortOf = (p, sch) => Math.max(0, p.need - p.stockBC - p.stockLL - (sch[p.code] || 0));
const prBadge = pr => pr ? `<span class="nn-status nn-tone-${TONE[pr][0]}">${icon(TONE[pr][1])}${pr}</span>` : '';

/* ---- bang lich ---- */
function renderBoard() {
  const start = S.week;
  const kips = KIPS.filter(k => S.fac === 'all' || k.fac === S.fac);
  const facs = [...new Set(kips.map(k => k.fac))];
  $('undoShift').hidden = !S.undo;
  const nums = orderNumbers();
  let h = '<thead><tr><th class="col-day" rowspan="2">Ngày</th>';
  h += facs.map(f => `<th class="fac" colspan="2">${FAC[f]}</th>`).join('');
  h += '</tr><tr>' + kips.map(k => `<th>KIP ${k.k}<small>Ca ${k.ca}</small></th>`).join('') + '</tr></thead><tbody>';
  const DOW = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const totals = {};
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i), off = isOff(date);
    h += `<tr class="${date < D.today ? 'past' : ''}"><td class="day"><b>${DOW[i]}</b>${dm(date)}`;
    if (!off) h += facs.map(f => `<div class="lenh">Lệnh ${f}<input inputmode="numeric" data-order="${date}|${f}" value="${esc(nums[date + '|' + f] ?? '')}" aria-label="Lệnh sản xuất ${FAC[f]} ngày ${dm(date)}"></div>`).join('');
    h += `<label class="off-toggle"><input type="checkbox" data-off="${date}" ${off ? 'checked' : ''}>Nghỉ</label></td>`;
    if (off) { h += `<td class="off" colspan="${kips.length}">OFF</td></tr>`; continue; }
    for (const k of kips) {
      h += `<td class="slot" data-date="${date}" data-kip="${k.k}" data-label="KIP ${k.k} – ${FAC[k.fac]}, ca ${k.ca}">`;
      if (S.down[date + '|' + k.k]) h += `<div class="down">${icon('warn', 14)}Máy hư</div>`;
      for (const it of S.items.filter(x => x.date === date && x.kip === k.k)) {
        const p = P[it.code], u = unitOf(p);
        if (u.f === 1) totals[k.k] = (totals[k.k] || 0) + it.qty;
        const steril = it.steril ?? (p ? sterilOf(it.code, k.fac) : '');
        const wrong = p && p.ran.length && !p.ran.includes(k.fac);
        h += `<button class="item" draggable="true" data-item="${it.id}"><b>${esc(itemName(it))}</b>`
          + `<span class="qty">${fmt(it.qty)}${u.f > 1 ? ' kg' : ''}</span>`
          + (it.lot ? ` <span class="meta lot">${esc(it.lot)}</span>` : '')
          + (steril ? `<span class="meta">${esc(steril)}</span>` : '')
          + (it.note ? `<span class="meta">${esc(it.note)}</span>` : '')
          + (wrong ? `<span class="warnline">${icon('warn', 12)}${FAC[k.fac]} chưa chạy món này</span>` : '')
          + '</button>';
      }
      h += '<div class="cell-btns">' + (S.down[date + '|' + k.k] ? '' : `<button class="add" data-add="${date}|${k.k}">+ Thêm</button>`)
        + (date >= D.today ? `<button class="add chg" data-change="${date}|${k.k}" aria-label="Đổi lịch KIP ${k.k} ngày ${dm(date)}">Đổi lịch</button>` : '') + '</div></td>';
    }
    h += '</tr>';
  }
  const facTotal = f => kips.filter(k => k.fac === f).reduce((a, k) => a + (totals[k.k] || 0), 0);
  h += '<tr class="total"><td>Tổng kíp</td>' + kips.map(k => `<td data-label="KIP ${k.k}">${fmt(totals[k.k] || 0)}</td>`).join('') + '</tr>';
  h += '<tr class="total"><td>Tổng nhà máy</td>' + facs.map(f => `<td colspan="2" data-label="${FAC[f]}">${fmt(facTotal(f))}</td>`).join('') + '</tr></tbody>';
  $('board').innerHTML = h;
  if (!can('edit')) $('board').querySelectorAll('input, [draggable]').forEach(x => { if (x.tagName === 'INPUT') x.disabled = true; else x.draggable = false; });
  const end = addDays(start, 6);
  $('weekTitle').textContent = `Tuần ${weekNo(start)}  (${dmy(start)} – ${dmy(end)})`;
  document.querySelectorAll('#facSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === S.fac)));
}

/* ---- danh sach thieu ---- */
function card(p, sch) {
  const u = unitOf(p), short = shortOf(p, sch), done = sch[p.code] || 0;
  let badge = short > 0 ? prBadge(p.pr) : done && p.need > p.stockBC + p.stockLL
    ? `<span class="nn-status nn-tone-success">${icon('pass')}Đã xếp đủ</span>`
    : `<span class="nn-status nn-tone-info">${icon('pass')}Không thiếu</span>`;
  const src = p.src.map(s => s.fc === null
    ? `<li>${esc(s.name)}: còn phải làm ${fmt(s.short)}, cần ${fmt(s.btp / u.f)} ${esc(u.label)}</li>`
    : `<li><b>${s.pr}</b> – ${esc(s.name)} (${s.code}): thiếu ${fmt(s.short)} ${esc(s.unit)}, tồn đủ ${String(s.days).replace('.', ',')} ngày</li>`).join('');
  return `<div class="card" draggable="true" tabindex="0" data-code="${p.code}">
    <div class="card-top"><span class="card-name">${esc(p.name)}</span>${badge}</div>
    <div class="card-short">${fmt(short / u.f)}<small>${esc(u.label)} còn thiếu</small></div>
    <div class="card-meta">Tồn BC ${fmt(p.stockBC / u.f)} · LL ${fmt(p.stockLL / u.f)} · Đã xếp ${fmt(done / u.f)}</div>
    <div class="card-meta">${p.days === null ? '' : 'Thành phẩm còn đủ ' + String(p.days).replace('.', ',') + ' ngày · '}${p.ran.length ? 'Đã chạy ở ' + p.ran.map(f => FAC[f]).join(', ') : 'Chưa có trong phiếu'}</div>
    ${src ? `<details><summary>Xem thành phẩm đang thiếu (${p.src.length})</summary><ul>${src}</ul></details>` : ''}
  </div>`;
}
function renderList() {
  const sch = scheduled();
  const all = Object.values(P).filter(p => S.fac === 'all' || !p.ran.length || p.ran.includes(S.fac));
  const order = (a, b) => (RANK[a.pr] || 9) - (RANK[b.pr] || 9) || (a.days ?? 999) - (b.days ?? 999) || shortOf(b, sch) - shortOf(a, sch);
  const short = all.filter(p => shortOf(p, sch) > 0).sort(order);
  const done = all.filter(p => shortOf(p, sch) === 0 && sch[p.code] && p.need > p.stockBC + p.stockLL).sort(order);
  const rest = all.filter(p => !short.includes(p) && !done.includes(p)).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  $('counts').innerHTML = Object.keys(RANK).map(pr => {
    const n = short.filter(p => p.pr === pr).length;
    return n ? `<span class="nn-status nn-tone-${TONE[pr][0]}">${icon(TONE[pr][1])}${pr}: ${n}</span>` : '';
  }).join('');
  let h = short.map(p => card(p, sch)).join('') || '<div class="extra">Không còn mã nào thiếu.</div>';
  if (done.length) h += `<details class="extra"><summary>Đã xếp đủ (${done.length})</summary>${done.map(p => card(p, sch)).join('')}</details>`;
  if (S.showAll) h += rest.map(p => card(p, sch)).join('');
  h += `<details class="extra"><summary>${D.unmapped.length} mã thành phẩm thiếu chưa quy đổi được</summary><ul>`
    + D.unmapped.map(x => `<li>${x.code} – ${esc(x.name)}: thiếu ${fmt(x.short)} ${esc(x.unit)}</li>`).join('') + '</ul></details>';
  $('list').innerHTML = h;
  if (!can('edit')) $('list').querySelectorAll('.card').forEach(x => { x.draggable = false; });
  $('showAll').checked = S.showAll;
}
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ---- hop nhap lenh ---- */
const findCode = text => {
  const t = text.trim().toLowerCase();
  return Object.values(P).find(p => p.name.toLowerCase() === t || p.code === t)?.code || '';
};
const defaultQty = (code, fac) => P[code] ? (P[code].qty[fac][0] ?? P[code].qty[fac === 'LL' ? 'BC' : 'LL'][0] ?? '') : '';
function onProduct(fillQty) {
  const fac = facOf(ED.kip), code = findCode($('edName').value), p = P[code];
  $('edUnit').textContent = unitOf(p).label || 'đơn vị';
  let msg = '';
  if (p && p.ran.length && !p.ran.includes(fac)) msg = `${icon('warn', 14)}${FAC[fac]} chưa từng chạy món này trong phiếu. Vẫn lưu được.`;
  else if (p) { const sh = shortOf(p, scheduled()); msg = sh > 0 ? `${p.pr}: còn thiếu ${fmt(sh / unitOf(p).f)} ${unitOf(p).label}` : 'Món này đang không thiếu.'; }
  else if ($('edName').value.trim()) msg = 'Tên tự do: không trừ vào danh sách thiếu.';
  $('edProdMsg').innerHTML = msg;
  const common = [5000, 10000, 20000, 24000, 30000];
  let list = p ? [...new Set([...p.qty[fac], ...p.qty[fac === 'LL' ? 'BC' : 'LL']])].slice(0, 6) : common;
  if (list.length < 3 && (!list.length || Math.max(...list) >= 10000)) list = [...new Set([...list, 10000, 20000, 24000, 30000])];
  $('qtyChips').innerHTML = list.map(n => `<button type="button" class="chip" data-qty="${n}">${fmt(n)}</button>`).join('');
  if (fillQty) $('edQty').value = defaultQty(code, fac) === '' ? '' : fmt(defaultQty(code, fac));
  if (!ED.sterilTouched) $('edSteril').value = p ? sterilOf(code, fac) : '';
}
function renderNoteChips() {
  const all = [...new Set([...S.notes.filter(Boolean), ...ED.note])];
  $('noteChips').innerHTML = all.map(n => `<button type="button" class="chip" aria-pressed="${ED.note.has(n)}" data-note="${esc(n)}">${esc(n)}</button>`).join('');
}
function openEditor(date, kip, id, code, insert) {
  const it = id ? S.items.find(x => x.id === id) : null;
  const k = KIPS.find(x => x.k === kip);
  const parts = (it?.note || '').split(';').map(s => s.trim()).filter(Boolean);
  ED = { id, date, kip, note: new Set(parts.filter(n => S.notes.includes(n))), sterilTouched: !!(it && it.steril !== null && it.steril !== undefined) };
  ED.insert = !!insert;
  $('edTitle').textContent = `${insert ? 'Chen vào ' : ''}KIP ${kip} – ${FAC[k.fac]}, ca ${k.ca}, ngày ${dmy(date)}`;
  $('edSave').textContent = insert ? 'Xem lịch mới' : 'Lưu vào ca';
  $('edName').value = it ? itemName(it) : code ? P[code].name : '';
  $('edLot').value = it?.lot || '';
  $('edNote').value = parts.filter(n => !S.notes.includes(n)).join('; ');
  $('edSteril').value = it?.steril ?? '';
  $('handGrid').innerHTML = HAND.map(([f, label]) => `<div class="nn-field"><label class="nn-label" for="h-${f}">${label}</label><div class="nn-input-wrap nn-input-md"><input class="nn-input" id="h-${f}" autocomplete="off" value="${esc(it?.[f] || '')}"></div></div>`).join('');
  $('handBox').open = HAND.some(([f]) => it?.[f]);
  $('edDelete').hidden = !it;
  onProduct(!it);
  if (it) $('edQty').value = fmt(it.qty);
  renderNoteChips();
  $('editor').showModal();
}
function saveEditor() {
  const name = $('edName').value.trim();
  const qty = parseInt($('edQty').value.replace(/[^\d]/g, ''), 10);
  if (!name) { $('edProdMsg').innerHTML = `${icon('warn', 14)}Chưa chọn sản phẩm.`; $('edName').focus(); return; }
  if (!qty) { $('edProdMsg').innerHTML = `${icon('warn', 14)}Chưa nhập sản lượng.`; $('edQty').focus(); return; }
  const code = findCode(name), fac = facOf(ED.kip);
  const typed = $('edSteril').value.trim();
  const item = ED.id ? S.items.find(x => x.id === ED.id) : { id: crypto.randomUUID(), date: ED.date, kip: ED.kip };
  if (!item) { $('editor').close(); toast('Lệnh này vừa bị người khác xóa.'); return; }
  Object.assign(item, {
    code, name: code ? '' : name, qty, lot: $('edLot').value.trim(),
    steril: typed === (code ? sterilOf(code, fac) : '') ? null : typed,
    note: [...ED.note, $('edNote').value.trim()].filter(Boolean).join('; ')
  });
  for (const [f] of HAND) item[f] = $('h-' + f).value.trim();
  if (ED.insert) { $('editor').close(); previewShift(planInsert(ED.date, ED.kip, item)); return; }
  if (!ED.id) S.items.push(item);
  S.undo = null;
  $('editor').close(); render();
}

/* ---- danh muc tiet trung, ghi chu, mau ---- */
function renderCatalog() {
  $('sterilBody').innerHTML = S.steril.map((x, i) => `<tr><td>${esc(x.name)}</td><td>${FAC[x.nm]}</td><td><input data-steril="${i}" value="${esc(x.prog)}" aria-label="Tiệt trùng ${esc(x.name)} ${FAC[x.nm]}"></td></tr>`).join('');
  $('colorBody').innerHTML = Object.values(P).filter(p => p.ran.length || S.colors[p.code]).sort((a, b) => a.name.localeCompare(b.name, 'vi')).map(p => {
    const x = S.colors[p.code] || { c: '', row: false };
    return `<tr><td>${esc(p.name)}</td><td><select data-color="${p.code}" aria-label="Màu ${esc(p.name)}">${Object.entries(COLORS).map(([k, t]) => `<option value="${k}"${k === x.c ? ' selected' : ''}>${t}</option>`).join('')}</select></td><td><input type="checkbox" data-row="${p.code}"${x.row ? ' checked' : ''} aria-label="Tô cả dòng ${esc(p.name)}"></td></tr>`;
  }).join('');
  $('noteList').innerHTML = S.notes.map((n, i) => `<div class="note-row"><div class="nn-input-wrap nn-input-sm" style="flex:1"><input class="nn-input" data-notei="${i}" value="${esc(n)}" aria-label="Ghi chú ${i + 1}"></div><button class="nn-btn nn-btn-ghost nn-btn-sm" data-notedel="${i}">Bỏ</button></div>`).join('');
}

/* ---- doi lich trong mot cot kip: don den ngay trong dau tien, bo qua ngay nghi va ca may hu ---- */
const itemsAt = (date, kip) => S.items.filter(x => x.date === date && x.kip === kip);
function nextSlot(date, kip) {
  let d = addDays(date, 1);
  while (isOff(d) || S.down[d + '|' + kip]) d = addDays(d, 1);
  return d;
}
function pushChain(date, kip) {
  const moves = [];
  let cur = date, block = itemsAt(date, kip);
  while (block.length) {
    const nx = nextSlot(cur, kip), following = itemsAt(nx, kip);
    moves.push(...block.map(it => ({ it, to: nx })));
    block = following; cur = nx;
  }
  return moves;
}
const planInsert = (date, kip, item) => ({ type: 'insert', date, kip, add: item, remove: [], moves: pushChain(date, kip) });
const planDown = (date, kip) => ({ type: 'down', date, kip, remove: [], moves: pushChain(date, kip) });
function planPull(date, kip) {
  const moves = [];
  let cur = date, nx = nextSlot(date, kip);
  while (itemsAt(nx, kip).length) { moves.push(...itemsAt(nx, kip).map(it => ({ it, to: cur }))); cur = nx; nx = nextSlot(cur, kip); }
  return { type: 'pull', date, kip, remove: itemsAt(date, kip), moves };
}
const SHIFT_NAME = { insert: 'Chen món, lùi lịch', down: 'Máy hư ca này, lùi lịch', pull: 'Bỏ món, đôn lịch lên' };
const DAY = d => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(d + 'T00:00:00Z').getUTCDay()] + ' ' + dm(d);
let PLAN = null;
function previewShift(plan) {
  PLAN = plan;
  const k = KIPS.find(x => x.k === plan.kip);
  const label = it => `${esc(itemName(it))} · ${fmt(it.qty)}`;
  const to = d => `<b>${DAY(d)}</b>${weekStartOf(d) !== weekStartOf(plan.date) ? ` <span class="nn-status nn-tone-warning">${icon('warn', 12)}sang tuần ${weekNo(weekStartOf(d))}</span>` : ''}`;
  const rows = [];
  if (plan.add) rows.push([label(plan.add), 'Món chen thêm', to(plan.date)]);
  if (plan.type === 'down') rows.push(['Máy hư', '', to(plan.date)]);
  rows.push(...plan.remove.map(it => [label(it), DAY(it.date), `<span class="nn-status nn-tone-danger">${icon('fail', 12)}Bỏ khỏi lịch</span>`]));
  rows.push(...plan.moves.map(m => [label(m.it), DAY(m.it.date), to(m.to)]));
  $('shiftTitle').textContent = `${SHIFT_NAME[plan.type]} – KIP ${plan.kip}, ${FAC[k.fac]} ca ${k.ca}`;
  $('shiftBody').innerHTML = `<div class="card-meta">Chỉ cột KIP ${plan.kip} thay đổi. Số lệnh ở lại theo ngày.${plan.remove.length ? ' Món bị bỏ trở lại danh sách thiếu.' : ''}</div>
    <div class="nn-table-wrap"><table class="nn-table"><thead><tr><th>Món</th><th>Ngày cũ</th><th>Ngày mới</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table></div>`;
  $('shift').showModal();
}
function applyShift() {
  S.undo = { items: S.items.map(x => ({ ...x })), down: { ...S.down } };
  const gone = new Set(PLAN.remove.map(x => x.id));
  S.items = S.items.filter(x => !gone.has(x.id));
  for (const m of PLAN.moves) { const it = S.items.find(x => x.id === m.it.id); if (it) it.date = m.to; }
  if (PLAN.add) S.items.push(PLAN.add);
  if (PLAN.type === 'down') S.down[PLAN.date + '|' + PLAN.kip] = true;
  PLAN = null;
  $('shift').close(); render(); toast('Đã đổi lịch. Bấm "Hoàn tác đổi lịch" nếu nhầm.');
}
let CELL = null;
function openCellMenu(date, kip) {
  const k = KIPS.find(x => x.k === kip), has = itemsAt(date, kip).length, broken = S.down[date + '|' + kip];
  CELL = { date, kip };
  $('cellTitle').textContent = `KIP ${kip} – ${FAC[k.fac]}, ca ${k.ca}, ngày ${dmy(date)}`;
  const btn = (act, title, note, on) => `<button class="nn-btn nn-btn-secondary nn-btn-md" data-act="${act}" ${on ? '' : 'disabled'}><div>${title}<span>${note}</span></div></button>`;
  $('cellBody').innerHTML = broken
    ? btn('up', 'Bỏ báo máy hư', 'Ca này trống trở lại, các ngày khác giữ nguyên', true)
    : btn('insert', 'Chen món, lùi lịch', 'Món mới vào ca này, món đang có và các ngày sau lùi lại', true)
    + btn('down', 'Máy hư ca này', 'Ca này nghỉ, món đang có và các ngày sau lùi lại', true)
    + btn('pull', 'Bỏ món, đôn lịch lên', 'Bỏ món của ca này, các ngày sau đôn lên', has);
  $('cellMenu').showModal();
}
$('cellBody').onclick = e => {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
  const { date, kip } = CELL;
  $('cellMenu').close();
  if (act === 'insert') openEditor(date, kip, null, '', true);
  else if (act === 'down') previewShift(planDown(date, kip));
  else if (act === 'pull') previewShift(planPull(date, kip));
  else { S.undo = { items: S.items.map(x => ({ ...x })), down: { ...S.down } }; delete S.down[date + '|' + kip]; render(); }
};
$('cellClose').onclick = () => $('cellMenu').close();
$('shiftCancel').onclick = () => { PLAN = null; $('shift').close(); };
$('shiftOk').onclick = applyShift;
$('undoShift').onclick = () => { if (!S.undo) return; S.items = S.undo.items; S.down = S.undo.down; S.undo = null; render(); toast('Đã hoàn tác'); };

/* ---- su kien ---- */
$('prev').onclick = () => { S.week = addDays(S.week, -7); render(); };
$('next').onclick = () => { S.week = addDays(S.week, 7); render(); };
$('facSeg').onclick = e => { const f = e.target.dataset.f; if (f) { S.fac = f; render(); } };
$('showAll').onchange = e => { S.showAll = e.target.checked; render(); };
let armed = 0;
$('clearWeek').onclick = () => {
  if (!armed) { $('clearWeek').textContent = 'Bấm lần nữa để xóa'; armed = setTimeout(() => { armed = 0; $('clearWeek').textContent = 'Xóa tuần này'; }, 3000); return; }
  clearTimeout(armed); armed = 0; $('clearWeek').textContent = 'Xóa tuần này';
  const a = S.week, b = addDays(a, 6);
  S.items = S.items.filter(x => x.date < a || x.date > b); S.undo = null;
  for (const x of Object.keys(S.down)) if (x >= a && x.slice(0, 10) <= b) delete S.down[x];
  render(); toast('Đã xóa lịch tuần ' + weekNo(S.week));
};
$('board').addEventListener('click', e => {
  if (!can('edit')) return;
  const add = e.target.closest('[data-add]'), it = e.target.closest('[data-item]');
  const chg = e.target.closest('[data-change]');
  if (chg) { const [date, kip] = chg.dataset.change.split('|'); openCellMenu(date, kip); }
  else if (add) { const [date, kip] = add.dataset.add.split('|'); openEditor(date, kip, null); }
  else if (it) { const x = S.items.find(v => v.id === it.dataset.item); openEditor(x.date, x.kip, x.id); }
});
$('board').addEventListener('change', e => {
  if (e.target.dataset.order) { const v = e.target.value.trim(); if (v) S.orders[e.target.dataset.order] = v.slice(0, 20); else delete S.orders[e.target.dataset.order]; render(); }
  if (e.target.dataset.off) { S.off[e.target.dataset.off] = e.target.checked; render(); }
});
document.addEventListener('dragstart', e => {
  const c = e.target.closest?.('[data-code], [data-item]');
  if (!c) return;
  e.dataTransfer.setData('text/plain', c.dataset.code ? 'code:' + c.dataset.code : 'item:' + c.dataset.item);
  e.dataTransfer.effectAllowed = 'copyMove';
});
$('board').addEventListener('dragover', e => { const td = e.target.closest('td.slot'); if (td) { e.preventDefault(); td.classList.add('over'); } });
$('board').addEventListener('dragleave', e => { const td = e.target.closest('td.slot'); if (td && !td.contains(e.relatedTarget)) td.classList.remove('over'); });
$('board').addEventListener('drop', e => {
  const td = e.target.closest('td.slot'); if (!td) return;
  e.preventDefault(); td.classList.remove('over');
  if (!can('edit')) return;
  if (S.down[td.dataset.date + '|' + td.dataset.kip]) { toast('Ca này đang báo máy hư, không xếp được.'); return; }
  S.undo = null;
  const [type, val] = e.dataTransfer.getData('text/plain').split(':');
  const { date, kip } = td.dataset, fac = facOf(kip);
  if (type === 'item') {
    const it = S.items.find(x => x.id === val); if (it) { it.date = date; it.kip = kip; render(); }
  } else if (type === 'code' && P[val]) {
    const qty = defaultQty(val, fac);
    if (qty === '') { openEditor(date, kip, null, val); return; }
    S.items.push({ id: crypto.randomUUID(), date, kip, code: val, name: '', qty, lot: '', note: '', steril: null });
    render(); toast(`Đã xếp ${P[val].name} ${fmt(qty)} vào KIP ${kip}. Bấm vào ô để sửa.`);
  }
});
$('edName').addEventListener('input', () => onProduct(true));
$('edSteril').addEventListener('input', () => { ED.sterilTouched = true; });
$('qtyChips').onclick = e => { if (e.target.dataset.qty) $('edQty').value = fmt(+e.target.dataset.qty); };
$('noteChips').onclick = e => {
  const n = e.target.dataset.note; if (!n) return;
  ED.note.has(n) ? ED.note.delete(n) : ED.note.add(n); renderNoteChips();
};
$('edSave').onclick = saveEditor;
$('edCancel').onclick = () => $('editor').close();
$('edDelete').onclick = () => { S.undo = null; S.items = S.items.filter(x => x.id !== ED.id); $('editor').close(); render(); toast('Đã xóa lệnh'); };
$('editor').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); saveEditor(); } });
$('openCat').onclick = () => { renderCatalog(); $('catalog').showModal(); };
$('catClose').onclick = () => $('catalog').close();
$('catalog').addEventListener('close', () => { S.notes = S.notes.map(s => s.trim()).filter(Boolean); render(); });
$('catalog').addEventListener('input', e => {
  if (e.target.dataset.steril !== undefined) S.steril[+e.target.dataset.steril].prog = e.target.value;
  if (e.target.dataset.notei !== undefined) S.notes[+e.target.dataset.notei] = e.target.value;
  save();
});
$('catalog').addEventListener('change', e => {
  const code = e.target.dataset.color || e.target.dataset.row; if (!code) return;
  const x = S.colors[code] || (S.colors[code] = { c: '', row: false });
  if (e.target.dataset.color) x.c = e.target.value; else x.row = e.target.checked;
  save();
});
$('noteList').onclick = e => { if (e.target.dataset.notedel !== undefined) { S.notes.splice(+e.target.dataset.notedel, 1); renderCatalog(); save(); } };
$('addNote').onclick = () => { S.notes.push(''); renderCatalog(); $('noteList').querySelector(`[data-notei="${S.notes.length - 1}"]`).focus(); };
