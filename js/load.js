'use strict';
// Man hinh nap file: doc, kiem, so voi so dang dung, xac nhan.
const staged = {};   // loai -> { name, size, at, result | error, month, report, template }
let loadBusy = 0;
const nextMonthCol = () => { const d = new Date(todayISO() + 'T00:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); return `FC ${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCFullYear()).slice(2)}`; };
// danh muc chi hien o day khi nap lan dau, hoac Quan tri vua chon file danh muc (tab Danh muc > Nap tu Excel)
const myKinds = () => ME.role === 'admin' && (!D.hasCatalog || staged.catalog) ? ['catalog', 'don', 'BC', 'LL', 'nvl'] : ['don', 'BC', 'LL', 'nvl'];

async function readFile(file) {
  const entry = { name: file.name, size: file.size, at: file.lastModified };
  let kind = null;
  const needCatalog = () => { if (!D.hasCatalog) throw new Error('Chưa có danh mục. Quản trị nạp và xác nhận file danh mục trước.'); };
  try {
    const wb = await openXlsx(await file.arrayBuffer());
    if (wb.sheets.includes('SAN_PHAM')) {
      if (ME.role !== 'admin') throw new Error('Chỉ Quản trị được nạp file danh mục.');
      kind = 'catalog';
      entry.result = await parseCatalog(wb);
      entry.withSettings = !server.settingsRev;
      entry.withSchedule = !S.loads.catalog && !!entry.result.data.schedule.length;   // chi tu nhap lich o lan nap dau
    } else if (wb.sheets.includes('Report') && wb.sheets.includes('Template')) {
      kind = 'don';
      needCatalog();
      entry.report = await wb.rows('Report'); entry.template = await wb.rows('Template');
      const months = fcCols(entry.report[0]);
      entry.month = months.includes(nextMonthCol()) ? nextMonthCol() : months[months.length - 1];
      entry.result = parseOrders(entry.report, entry.template, entry.month);
    } else if (wb.sheets.includes('Default')) {
      const rows = await wb.rows('Default'), head = (rows[0] || []).map(clean), iCode = head.indexOf('MÃ HÀNG');
      if (iCode < 0) throw new Error('Sheet Default không có cột MÃ HÀNG.');
      const codes = rows.slice(1).map(r => codeOf(r[iCode])).filter(Boolean);
      if (codes.filter(c => c.startsWith('30')).length > codes.length / 2) {
        const iKho = head.indexOf('KHO HÀNG'), whse = D.cfg.whse;
        const count = w => rows.filter(r => String(r[iKho] ?? '').startsWith(w)).length;
        if (iKho < 0 || !(count(whse.BC) + count(whse.LL))) throw new Error(`File tồn BTP nhưng không thấy kho ${whse.BC} hoặc ${whse.LL}.`);
        kind = count(whse.BC) >= count(whse.LL) ? 'BC' : 'LL';
        needCatalog();
        entry.result = parseBtp(rows, kind);
      } else { kind = 'nvl'; needCatalog(); entry.result = parseNvl(rows); }
    } else throw new Error('Không nhận ra file: cần sheet Default, hoặc Report và Template, hoặc file danh mục.');
  } catch (e) {
    return { kind, entry, error: e.message || 'Không đọc được file.' };
  }
  return { kind, entry };
}
async function addFiles(list) {
  const msgs = [];
  for (const file of list) {
    loadBusy++;
    $('loadMsg').innerHTML = `<div class="card-meta">Đang đọc ${esc(file.name)}…</div>`;
    await new Promise(r => setTimeout(r, 30));
    const { kind, entry, error } = await readFile(file);
    loadBusy--;
    if (!kind) { msgs.push(`${file.name}: ${error}`); continue; }
    if (error) entry.error = error;
    if (staged[kind]) msgs.push(`${KINDS[kind]}: thay file ${staged[kind].name} bằng ${file.name}.`);
    const dup = S.history.find(x => x.file_name === file.name && x.file_size === file.size && x.file_time && Date.parse(x.file_time) === file.lastModified);
    entry.dup = dup ? stamp(dup.created_at) : '';
    staged[kind] = entry;
  }
  const times = Object.entries(staged).filter(([k]) => k !== 'catalog').map(([, x]) => x.at);
  if (times.length > 1 && Math.max(...times) - Math.min(...times) > 3 * 3600e3) msgs.push('Các file lưu lệch nhau hơn 3 giờ, dễ tính trùng. Nên xuất cùng một lúc.');
  renderLoad(msgs);
}
const good = x => x && !x.error && !x.result.checks.some(c => c.level === 'error');
const LV = { error: ['danger', 'fail'], warn: ['warning', 'warn'], info: ['info', 'info'] };

function fileCard(kind) {
  const x = staged[kind], cur = S.loads[kind];
  let badge = `<span class="nn-status nn-tone-info">${icon('info')}Chưa chọn file mới</span>`;
  let body = `<div class="card-meta">${cur ? `Đang dùng: ${esc(cur.file_name)}, ${esc(cur.by_name)} nạp ${stamp(cur.created_at)}` : 'Chưa nạp lần nào.'}</div>`;
  if (x) {
    badge = good(x) ? `<span class="nn-status nn-tone-warning">${icon('hold')}Chờ xác nhận</span>` : `<span class="nn-status nn-tone-danger">${icon('fail')}Có lỗi</span>`;
    body = `<div class="card-meta">${esc(x.name)}, lưu ${stamp(x.at)}</div>`;
    if (x.dup) body += `<div class="check"><span class="nn-tone-warning">${icon('warn')}</span><span>File này đã nạp lúc ${x.dup}.</span></div>`;
    if (x.error) body += `<div class="check"><span class="nn-tone-danger">${icon('fail')}</span><span>${esc(x.error)}</span></div>`;
    else {
      const r = x.result;
      if (kind === 'don') body += `<div class="check">Tính thiếu theo dự báo <select id="monthSel" aria-label="Tháng dự báo">${r.months.map(m => `<option${m === x.month ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></div>`;
      body += `<dl class="stats">${r.stats.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
      body += r.checks.map(c => `<div class="check"><span class="nn-tone-${LV[c.level][0]}">${icon(LV[c.level][1])}</span><div>${esc(c.text)}${c.detail.length ? `<details><summary>${c.detail.length} dòng</summary><ul>${c.detail.map(d => `<li>${esc(d)}</li>`).join('')}</ul></details>` : ''}</div></div>`).join('');
      if (kind === 'catalog') {
        if (D.hasCatalog) body += `<div class="check"><span class="nn-tone-warning">${icon('warn')}</span><span>Nạp file này sẽ thay toàn bộ sản phẩm, hệ số, định mức đang có, kể cả phần đã sửa trong app.</span></div>`;
        body += '<div class="imp">';
        if (server.settingsRev) body += `<label><input type="checkbox" data-opt="withSettings"${x.withSettings ? ' checked' : ''}> Thay cả tiệt trùng, ghi chú, màu, phần cuối phiếu bằng file này</label>`;
        if (r.data.schedule.length) body += `<label><input type="checkbox" data-opt="withSchedule"${x.withSchedule ? ' checked' : ''}> Nhập ${r.data.schedule.length} lệnh lịch trong file (bỏ qua ngày, ca đã có lệnh)</label>`;
        body += '</div>';
      } else if (!r.changes.length) body += `<div class="check"><span class="nn-tone-success">${icon('pass')}</span><span>Số liệu giống bản đang dùng.</span></div>`;
      else body += `<details><summary>${r.changes.length} mã đổi so với bản đang dùng</summary><div class="diff"><table><thead><tr><th>Mã, tên</th><th class="num">${kind === 'don' ? 'Thiếu trước' : 'Trước'}</th><th class="num">${kind === 'don' ? 'Thiếu mới' : 'Mới'}</th></tr></thead><tbody>${r.changes.map(c => `<tr><td><span class="nn-mono">${esc(c.code)}</span> ${esc(c.name)}</td><td class="num">${c.before}</td><td class="num">${c.after}</td></tr>`).join('')}</tbody></table></div></details>`;
    }
    body += `<div><button class="nn-btn nn-btn-ghost nn-btn-sm" data-drop="${kind}">Bỏ file này</button></div>`;
  }
  return `<section class="fcard"><div class="top"><h2>${KINDS[kind]}</h2>${badge}</div>${body}</section>`;
}
function renderLoad(msgs) {
  if (msgs) $('loadMsg').innerHTML = msgs.map(m => `<div class="check"><span class="nn-tone-warning">${icon('warn')}</span><span>${esc(m)}</span></div>`).join('');
  $('loadGrid').innerHTML = myKinds().map(fileCard).join('');
  const ready = Object.keys(staged).filter(k => good(staged[k])).length;
  $('confirmLoad').disabled = !ready || loadBusy > 0;
  $('confirmLoad').textContent = ready ? `Xác nhận nạp ${ready} file` : 'Xác nhận nạp';
  $('histBody').innerHTML = S.history.map(l => `<tr><td>${KINDS[l.kind]}</td><td>${esc(l.file_name)}</td><td>${stamp(l.created_at)}</td><td>${esc(l.by_name)}</td></tr>`).join('') || '<tr><td colspan="4">Chưa có lần nạp nào.</td></tr>';
}

// sau khi nap danh muc: ap cai dat va lich co san
function importCatalog(x) {
  const { settings, schedule, orders } = x.result.data;
  if (x.withSettings) Object.assign(S, JSON.parse(JSON.stringify(settings)));
  if (!x.withSchedule) return [];
  const taken = new Set(S.items.map(i => i.date + '|' + i.kip)), weeks = new Set();
  for (const e of schedule) {
    if (taken.has(e.day + '|' + e.kip)) continue;
    S.items.push({ id: crypto.randomUUID(), date: e.day, kip: e.kip, code: e.code, name: e.code && P[e.code] ? '' : e.name, qty: e.qty, lot: e.lot, note: e.note, steril: null });
    weeks.add(weekStartOf(e.day));
  }
  for (const o of orders) S.orders[o.day + '|' + o.factory] ??= o.value;
  return [...weeks];
}
// lich nhap tu phieu giay: coi nhu phieu da gui
function markPaper(weeks) {
  for (const week of weeks) for (const fac of ['LL', 'BC']) {
    if (S.issued[week + '|' + fac]) continue;
    const snap = snapshot(S.items, S.down, week, fac);
    if (!Object.keys(snap.ids).length) continue;
    S.issued[week + '|' + fac] = [snap];
    DB.addIssued({ week, factory: fac, snapshot: snap }).catch(e => toast('Chưa ghi được phiếu đã gửi: ' + e.message));
  }
}
async function confirmLoad() {
  $('confirmLoad').disabled = true;
  const ready = myKinds().filter(k => good(staged[k]));
  const catalog = ready.includes('catalog') ? staged.catalog : null;
  let n = 0;
  try {
    for (const kind of ready) {
      const x = staged[kind];
      await DB.addLoad({ kind, file_name: x.name, file_size: x.size, file_time: new Date(x.at).toISOString(), data: x.result.data });
      delete staged[kind];
      n++;
    }
    await reload();
    if (catalog) {
      const weeks = importCatalog(catalog);
      save();
      await sync();
      await saveSettings();
      markPaper(weeks);
    }
    render();
    $('loadMsg').innerHTML = `<div class="check"><span class="nn-tone-success">${icon('pass')}</span><span>Đã nạp ${n} file.</span></div>`;
  } catch (e) {
    render();
    $('loadMsg').innerHTML = `<div class="check"><span class="nn-tone-danger">${icon('fail')}</span><span>Đã nạp ${n} file, còn lại chưa nạp được: ${esc(e.message)}</span></div>`;
  }
}

$('pick').onclick = () => $('files').click();
$('drop').onclick = () => $('files').click();
$('drop').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('files').click(); } };
$('files').onchange = e => { const list = [...e.target.files]; e.target.value = ''; addFiles(list); };
$('viewLoad').addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('drop').classList.add('over'); } });
$('viewLoad').addEventListener('dragleave', e => { if (!$('viewLoad').contains(e.relatedTarget)) $('drop').classList.remove('over'); });
$('viewLoad').addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); addFiles([...e.dataTransfer.files]); });
$('loadGrid').addEventListener('click', e => { const k = e.target.closest('[data-drop]')?.dataset.drop; if (k) { delete staged[k]; renderLoad([]); } });
$('loadGrid').addEventListener('change', e => {
  if (e.target.dataset.opt) { staged.catalog[e.target.dataset.opt] = e.target.checked; return; }
  if (e.target.id !== 'monthSel') return;
  const x = staged.don;
  x.month = e.target.value;
  x.result = parseOrders(x.report, x.template, x.month);
  renderLoad();
});
$('confirmLoad').onclick = confirmLoad;
