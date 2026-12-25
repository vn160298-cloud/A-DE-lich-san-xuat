'use strict';
// Tinh toan va doc file. Khong goi may chu, khong dung giao dien.
let D = null, P = {};

// ghep danh muc va so lieu moi nhat thanh bang tinh: ban thanh pham thieu, NVL
function derive(cat, loads, today) {
  const c = cat || { products: {}, tpMap: {}, comps: {}, bom: {}, mat: {}, cfg: { whse: {}, owner: '' } };
  const don = loads.don?.data, btpStock = { BC: loads.BC?.data.stock || {}, LL: loads.LL?.data.stock || {} }, nvl = loads.nvl?.data.stock || {};
  const RK = { 'Khẩn': 1, 'Cao': 2, 'Thường': 3, 'Thấp': 4 };
  const need = {}, src = {}, unmapped = [], tpShort = {};
  let nShort = 0;
  const add = (b, n, s) => { need[b] = (need[b] || 0) + n; (src[b] || (src[b] = [])).push(s); };
  for (const r of don?.rows || []) {
    tpShort[r.tp] = r.short;
    if (r.short <= 0) continue;
    nShort++;
    const map = c.tpMap[r.tp];
    if (!map) { unmapped.push({ code: r.tp, name: r.name, unit: r.unit, short: r.short, pr: r.pr }); continue; }
    for (const [b, k] of Object.entries(map)) add(b, r.short * k, { code: r.tp, name: r.name, unit: r.unit, fc: r.fc, stock: r.stock, short: r.short, k, btp: Math.round(r.short * k), days: r.days, pr: r.pr });
  }
  const info = b => c.products[b] || {};
  // thanh phan cua chao: tinh tren phan con phai lam cua ban thanh pham cha
  for (const [parent, list] of Object.entries(c.comps)) {
    const net = Math.max(0, (need[parent] || 0) - (btpStock.BC[parent] || 0) - (btpStock.LL[parent] || 0));
    if (net <= 0) continue;
    const pr = src[parent].map(s => s.pr).sort((a, b) => RK[a] - RK[b])[0], days = Math.min(...src[parent].map(s => s.days));
    for (const [b, q] of list) add(b, net * q, { code: parent, name: 'Thành phần của ' + (info(parent).name || parent), unit: info(parent).unit || '', fc: null, stock: null, short: Math.round(net), k: Math.round(q * 100) / 100, btp: Math.round(net * q), days, pr });
  }
  const products = {};
  const codes = new Set([...Object.keys(need), ...Object.keys(c.products).filter(b => c.products[b].slip)]);
  for (const b of codes) {
    const x = info(b), list = (src[b] || []).slice().sort((a, z) => RK[a.pr] - RK[z.pr] || a.days - z.days);
    const name = x.name || loads.BC?.data.names?.[b] || loads.LL?.data.names?.[b] || b;
    const qty = x.qty || { LL: [], BC: [] };
    products[b] = { code: b, name, full: x.full || name, unit: x.unit || '', group: x.group || 'Khác', qty, ran: ['LL', 'BC'].filter(f => qty[f].length),
      need: Math.round(need[b] || 0), stockBC: btpStock.BC[b] || 0, stockLL: btpStock.LL[b] || 0,
      pr: list.length ? list[0].pr : null, days: list.length ? Math.min(...list.map(s => s.days)) : null, src: list };
  }
  const mat = {};
  for (const [m, x] of Object.entries(c.mat)) mat[m] = { name: x.name, unit: x.unit, ok: nvl[m]?.ok || 0, wait: nvl[m]?.wait || 0, has: m in nvl };
  // ban thanh pham co he so (hoac la thanh phan): moi tinh duoc phan du
  const rated = new Set([...Object.values(c.tpMap).flatMap(m => Object.keys(m)), ...Object.values(c.comps).flatMap(l => l.map(x => x[0]))]);
  return { today, rated, hasCatalog: !!cat, cfg: c.cfg, month: don?.month?.replace('FC ', '') || '', products, bom: c.bom, mat, unmapped, tpShort, btpStock,
    btpCodes: Object.keys(c.products), mapped: Object.keys(c.tpMap), nShortTP: nShort };
}

/* ---- kiem tung loai file ---- */
const KINDS = { don: 'Đơn hàng thành phẩm', BC: 'Tồn BTP Bình Chiểu', LL: 'Tồn BTP Lò Lu', nvl: 'Tồn kho NVL (chung)', catalog: 'Danh mục' };
const OK_ST = ['ĐẠT', 'CHỜ KIỂM'];
const clean = h => String(h ?? '').replace(/\s+/g, ' ').trim();
const codeOf = v => String(v ?? '').replace(/\.0$/, '').trim();
function columns(header, need) {
  const map = {};
  header.forEach((h, i) => { const k = clean(h); if (!(k in map)) map[k] = i; });
  const missing = need.filter(n => !(n in map));
  if (missing.length) throw new Error('Thiếu cột: ' + missing.join(', ') + '. Xuất lại file đúng mẫu.');
  return map;
}
function isoDate(v) {
  if (typeof v === 'number') return iso(new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5));
  const m = String(v ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
// gom canh bao cung loai vao mot dong, liet ke chi tiet ben trong
function checker() {
  const map = new Map();
  return {
    add(level, text, detail) { const x = map.get(text) || map.set(text, { level, text, n: 0, detail: [] }).get(text); x.n++; if (detail) x.detail.push(detail); },
    list() { const rank = { error: 0, warn: 1, info: 2 }; return [...map.values()].sort((a, b) => rank[a.level] - rank[b.level]); }
  };
}

function parseStockRows(rows, col, chk, onRow) {
  let n = 0;
  for (const r of rows) {
    const code = codeOf(r[col['MÃ HÀNG']]);
    if (!code) { chk.add('warn', 'Dòng không có mã hàng, bỏ qua', `Dòng ${r.line}`); continue; }
    n++;
    const raw = r[col['CÓ SẴN']] ?? 0, qty = Number(raw), st = String(r[col['TRẠNG THÁI']] ?? '').trim();
    if (!Number.isFinite(qty) || qty < 0) { chk.add('error', 'Số CÓ SẴN không hợp lệ', `Dòng ${r.line}: ${code}, giá trị "${raw}"`); continue; }
    const hsd = isoDate(r[col['LOTTABLE05']]);
    if (!hsd) chk.add('warn', 'Dòng không đọc được hạn dùng, vẫn tính', `Dòng ${r.line}: ${code}`);
    const expired = hsd && hsd < D.today;
    if (expired) chk.add(st === 'ĐẠT' ? 'warn' : 'info', st === 'ĐẠT' ? 'Lô ghi ĐẠT nhưng đã hết hạn, không tính' : 'Lô đã hết hạn, không tính', `Dòng ${r.line}: ${code}, hạn ${dmy(hsd)}`);
    if (!OK_ST.includes(st)) chk.add('info', `Dòng trạng thái ${st || 'trống'}, không tính`, `Dòng ${r.line}: ${code}`);
    onRow(r, code, expired || !OK_ST.includes(st) ? null : qty, st);
  }
  return n;
}

function parseBtp(rows, fac) {
  const col = columns(rows[0], ['KHO HÀNG', 'MÃ HÀNG', 'TÊN HÀNG', 'TRẠNG THÁI', 'MÃ PALLET', 'CÓ SẴN', 'LOTTABLE05']);
  const chk = checker(), stock = {}, names = {};
  const n = parseStockRows(rows.slice(1), col, chk, (r, code, qty) => {
    const kho = String(r[col['KHO HÀNG']] ?? '');
    if (!kho.startsWith(D.cfg.whse[fac])) { chk.add('error', `Lẫn kho khác, file này chỉ được có kho ${D.cfg.whse[fac]}`, `Dòng ${r.line}: ${kho || 'trống'}`); return; }
    names[code] = String(r[col['TÊN HÀNG']] ?? '');
    if (!D.btpCodes.includes(code)) chk.add('warn', 'Mã chưa có trong danh mục', `${code} ${names[code]}`);
    if (qty === null) return;
    if (qty > 0 && /^(QC|RD)/.test(String(r[col['MÃ PALLET']] ?? ''))) chk.add('info', 'Dòng trên pallet QC, RD vẫn được tính', `Dòng ${r.line}: ${code}, ${fmt(qty)}`);
    stock[code] = (stock[code] || 0) + qty;
  });
  const old = D.btpStock[fac], codes = new Set([...Object.keys(stock), ...Object.keys(old)]);
  const changes = [...codes].map(c => ({ code: c, name: P[c]?.name || names[c] || c, before: old[c] || 0, after: Math.round(stock[c] || 0) }))
    .filter(x => x.before !== x.after).map(x => ({ ...x, before: fmt(x.before), after: fmt(x.after) }));
  const total = Object.values(stock).reduce((a, b) => a + b, 0);
  return { stats: [['Số dòng', fmt(n)], ['Mã BTP còn tồn', fmt(Object.keys(stock).length)], ['Tổng tồn tính được', fmt(total)]], checks: chk.list(), changes, data: { stock: Object.fromEntries(Object.entries(stock).map(([c, v]) => [c, Math.round(v)])), names } };
}

function parseNvl(rows) {
  const col = columns(rows[0], ['CHỦ HÀNG', 'MÃ HÀNG', 'TÊN HÀNG', 'TRẠNG THÁI', 'CÓ SẴN', 'ĐƠN VỊ NHỎ NHẤT', 'LOTTABLE05']);
  const chk = checker(), now = {}, UNIT = { 'Gram': 'GRAM', 'Cái': 'CAI', 'Hũ': 'HU', 'Chai': 'CHAI', 'Kg': 'KG', 'Mét': 'M' };
  const n = parseStockRows(rows.slice(1), col, chk, (r, code, qty, st) => {
    const m = D.mat[code];
    if (String(r[col['CHỦ HÀNG']]).trim() !== D.cfg.owner) { if (m) chk.add('info', 'Hàng của chủ khác, không tính', `Dòng ${r.line}: ${code}, ${r[col['CHỦ HÀNG']]}`); return; }
    const x = now[code] || (now[code] = { ok: 0, wait: 0 });
    const unit = String(r[col['ĐƠN VỊ NHỎ NHẤT']]).trim();
    if (m && unit !== UNIT[m.unit]) { chk.add('error', 'Đơn vị khác định mức', `Dòng ${r.line}: ${code} ghi ${unit}, định mức ${UNIT[m.unit] || m.unit}`); return; }
    if (qty !== null) x[st === 'ĐẠT' ? 'ok' : 'wait'] += qty;
  });
  const all = Object.keys(D.mat);
  for (const c of all) if (!now[c]) chk.add('warn', 'Mã trong định mức không có trong file', `${c} ${D.mat[c].name}`);
  const show = (v, m, unit) => v ? `${fmtU(v.ok, unit)}${v.wait ? ' + ' + fmtU(v.wait, unit) + ' chờ kiểm' : ''} ${uOf(unit).label}` : 'không có';
  const changes = all.map(c => {
    const m = D.mat[c], a = m.has ? m : null, b = now[c] || null;
    const same = a && b ? Math.abs(a.ok - b.ok) < .01 && Math.abs(a.wait - b.wait) < .01 : !a && !b;
    return same ? null : { code: c, name: m.name, before: show(a, m, m.unit), after: show(b, m, m.unit) };
  }).filter(Boolean);
  return { stats: [['Số dòng', fmt(n)], ['Mã trong định mức có tồn', `${all.filter(c => now[c]).length}/${all.length}`]], checks: chk.list(), changes, data: { stock: Object.fromEntries(Object.entries(now).map(([c, v]) => [c, { ok: Math.round(v.ok * 1000) / 1000, wait: Math.round(v.wait * 1000) / 1000 }])) } };
}

const fcCols = header => header.map(clean).filter(h => /^FC \d\d\/\d\d$/.test(h));
const PR_TEXT = { 1: 'Khẩn', 2: 'Cao', 3: 'Thường', 4: 'Thấp', 'khẩn': 'Khẩn', 'cao': 'Cao', 'thường': 'Thường', 'thấp': 'Thấp' };
function parseOrders(report, template, month) {
  const rc = columns(report[0], ['SKU', 'TÊN HÀNG', 'ĐVT', 'Số Ngày Min']);
  const tHead = template[0].slice(); tHead.forEach((h, i) => { if (h === 'sku') tHead[i] = 'SKU'; });
  const tc = columns(tHead, ['whseid', 'SKU', 'status', 'qtyavailable', 'phanloai_shelflife']);
  const chk = checker(), stock = {};
  let lines = 0;
  for (const r of template) {
    if (!String(r[tc.whseid] ?? '').startsWith(D.cfg.whse.TP)) continue;
    lines++;
    if (!OK_ST.includes(r[tc.status]) || String(r[tc.phanloai_shelflife]).toUpperCase() !== 'YES') continue;
    const c = codeOf(r[tc.SKU]); stock[c] = (stock[c] || 0) + (Number(r[tc.qtyavailable]) || 0);
  }
  if (!lines) chk.add('error', `Sheet Template không có dòng nào của kho TP ${D.cfg.whse.TP}`);
  const months = fcCols(report[0]);
  const i = rc[month] ?? report[0].findIndex(h => clean(h) === month);
  if (!months.includes(month)) chk.add('error', 'Không tìm thấy cột ' + month);
  const iPr = rc['MỨC ƯU TIÊN'], seen = new Set(), now = {}, names = {}, pri = { 'Khẩn': 0, 'Cao': 0, 'Thường': 0, 'Thấp': 0 };
  let filled = 0, nShort = 0, stale = 0;
  const out = [];
  const iOld = rc['TỒN KHO TP BÌNH CHIỂU'];
  for (const r of report.slice(1)) {
    const c = codeOf(r[rc.SKU]); if (!c) continue;
    if (seen.has(c)) chk.add('error', 'Mã TP bị lặp trong sheet Report', `Dòng ${r.line}: ${c}`);
    seen.add(c); names[c] = String(r[rc['TÊN HÀNG']] ?? '');
    const fc = Number(r[i]) || 0, have = stock[c] || 0, short = Math.round(Math.max(0, fc - have));
    if (fc) filled++;
    if (iOld !== undefined && Math.abs((Number(r[iOld]) || 0) - have) > .5) stale++;
    now[c] = short;
    const row = { tp: c, name: names[c], unit: String(r[rc['ĐVT']] ?? ''), fc: Math.round(fc), stock: Math.round(have), short };
    out.push(row);
    if (short <= 0) continue;
    nShort++;
    const days = have / (fc / 26), min = Number(r[rc['Số Ngày Min']]) || 0;
    const typed = iPr === undefined ? '' : String(r[iPr] ?? '').trim().toLowerCase();
    if (typed && !PR_TEXT[typed]) chk.add('warn', 'Mức ưu tiên ghi không đúng, app tự xếp', `Dòng ${r.line}: ${c}, "${r[iPr]}"`);
    row.pr = PR_TEXT[typed] || (days <= 3 ? 'Khẩn' : days < min / 2 ? 'Cao' : days < min ? 'Thường' : 'Thấp');
    row.days = Math.round(days * 10) / 10;
    pri[row.pr]++;
    if (!D.mapped.includes(c)) chk.add('warn', 'Mã TP thiếu nhưng chưa quy đổi được sang BTP', `${c} ${names[c]}: thiếu ${fmt(short)} ${r[rc['ĐVT']]}`);
  }
  if (!filled && months.includes(month)) chk.add('error', `Cột ${month} đang trống, chọn tháng khác`);
  if (iPr === undefined) chk.add('info', 'Chưa có cột MỨC ƯU TIÊN, app tự xếp theo số ngày tồn');
  if (stale) chk.add('info', `Cột tồn tính sẵn trong file lệch ở ${stale} mã, app tự tính từ sheet Template`);
  const changes = [...new Set([...Object.keys(now), ...Object.keys(D.tpShort)])]
    .filter(c => (now[c] || 0) !== (D.tpShort[c] || 0))
    .map(c => ({ code: c, name: names[c] || c, before: fmt(D.tpShort[c] || 0), after: fmt(now[c] || 0) }));
  return { stats: [['Mã thành phẩm', fmt(seen.size)], ['Mã còn thiếu', fmt(nShort)], ...Object.entries(pri).filter(x => x[1]).map(([k, v]) => ['Ưu tiên ' + k, v])], checks: chk.list(), changes, months, data: { month, rows: out } };
}

// ---- file danh muc ----
const CATALOG_SHEETS = ['SAN_PHAM', 'QUY_DOI', 'THANH_PHAN', 'DINH_MUC', 'TIET_TRUNG', 'GHI_CHU', 'CAI_DAT', 'LUU_Y'];
async function parseCatalog(wb) {
  const missing = CATALOG_SHEETS.filter(s => !wb.sheets.includes(s));
  if (missing.length) throw new Error('File danh mục thiếu sheet: ' + missing.join(', ') + '.');
  const chk = checker();
  const table = async (sheet, names) => {
    const rows = await wb.rows(sheet);
    const col = columns(rows[0] || [], names);
    return rows.slice(1).map(r => ({ line: r.line, get: k => String(r[col[k]] ?? '').trim(), raw: k => r[col[k]] }));
  };
  const number = (row, key, sheet) => {
    const v = Number(row.raw(key));
    if (!(v > 0)) chk.add('error', `Số không hợp lệ ở sheet ${sheet}, cột ${key}`, `Dòng ${row.line}: "${row.get(key)}"`);
    return v;
  };
  const yes = v => v !== '';
  const products = {}, tpMap = {}, comps = {}, bom = {}, mat = {}, steril = [], colors = {};
  const list = v => v.split(';').map(Number).filter(n => n > 0);
  for (const r of await table('SAN_PHAM', ['Mã BTP', 'Tên trên phiếu', 'Tên đầy đủ', 'ĐVT', 'Nhóm', 'Trên phiếu', 'Màu', 'Tô cả dòng', 'SL hay chạy Lò Lu', 'SL hay chạy Bình Chiểu'])) {
    const c = codeOf(r.get('Mã BTP')); if (!c) continue;
    if (products[c]) chk.add('error', 'Mã BTP bị lặp ở SAN_PHAM', `Dòng ${r.line}: ${c}`);
    products[c] = { name: r.get('Tên trên phiếu') || r.get('Tên đầy đủ') || c, full: r.get('Tên đầy đủ'), unit: r.get('ĐVT'), group: r.get('Nhóm'), slip: yes(r.get('Trên phiếu')),
      qty: { LL: list(r.get('SL hay chạy Lò Lu')), BC: list(r.get('SL hay chạy Bình Chiểu')) } };
    const color = r.get('Màu');
    if (color) { if (!COLORS[color]) chk.add('warn', 'Màu không đúng (cam, xanh, xanhdam), bỏ qua', `Dòng ${r.line}: ${color}`); else colors[c] = { c: color, row: yes(r.get('Tô cả dòng')) }; }
  }
  const known = (c, sheet, line) => { if (!products[c]) chk.add('warn', `Mã BTP ở sheet ${sheet} không có trong SAN_PHAM`, `Dòng ${line}: ${c}`); };
  for (const r of await table('QUY_DOI', ['Mã TP', 'Mã BTP', 'Hệ số'])) {
    const tp = codeOf(r.get('Mã TP')), b = codeOf(r.get('Mã BTP')); if (!tp || !b) continue;
    known(b, 'QUY_DOI', r.line); (tpMap[tp] || (tpMap[tp] = {}))[b] = number(r, 'Hệ số', 'QUY_DOI');
  }
  for (const r of await table('THANH_PHAN', ['Mã BTP', 'Mã BTP thành phần', 'Lượng'])) {
    const b = codeOf(r.get('Mã BTP')), c = codeOf(r.get('Mã BTP thành phần')); if (!b || !c) continue;
    known(c, 'THANH_PHAN', r.line); (comps[b] || (comps[b] = [])).push([c, number(r, 'Lượng', 'THANH_PHAN')]);
  }
  for (const r of await table('DINH_MUC', ['Mã BTP', 'Mã NVL', 'Tên NVL', 'ĐVT', 'Định mức'])) {
    const b = codeOf(r.get('Mã BTP')), m = codeOf(r.get('Mã NVL')); if (!b || !m) continue;
    known(b, 'DINH_MUC', r.line); (bom[b] || (bom[b] = [])).push([m, number(r, 'Định mức', 'DINH_MUC')]);
    if (mat[m] && mat[m].unit !== r.get('ĐVT')) chk.add('error', 'Một mã NVL có 2 đơn vị tính', `Dòng ${r.line}: ${m}`);
    mat[m] = { name: r.get('Tên NVL'), unit: r.get('ĐVT') };
  }
  for (const r of await table('TIET_TRUNG', ['Mã BTP', 'Nhà máy', 'Chương trình'])) {
    const c = codeOf(r.get('Mã BTP')), nm = r.get('Nhà máy'); if (!c) continue;
    if (!FAC[nm]) { chk.add('error', 'Nhà máy phải là BC hoặc LL', `TIET_TRUNG dòng ${r.line}`); continue; }
    steril.push({ code: c, name: products[c]?.name || c, nm, prog: r.get('Chương trình') });
  }
  const lines = async (sheet, col) => (await table(sheet, [col])).map(r => r.get(col)).filter(Boolean);
  const set = Object.fromEntries((await table('CAI_DAT', ['Khóa', 'Giá trị'])).map(r => [r.get('Khóa'), r.get('Giá trị')]));
  for (const k of ['whse_BC', 'whse_LL', 'whse_TP', 'owner']) if (!set[k]) chk.add('error', 'Sheet CAI_DAT thiếu khóa', k);
  const schedule = [], orders = [];
  if (wb.sheets.includes('LICH')) for (const r of await table('LICH', ['Ngày', 'Kíp', 'Mã BTP', 'Tên', 'Sản lượng', 'Mã lô', 'Ghi chú'])) {
    const day = isoDate(r.raw('Ngày')), kip = r.get('Kíp').toUpperCase();
    if (!day || !['A', 'B', 'C', 'D'].includes(kip)) { chk.add('error', 'Sheet LICH: ngày hoặc kíp không đúng', `Dòng ${r.line}`); continue; }
    schedule.push({ day, kip, code: codeOf(r.get('Mã BTP')), name: r.get('Tên'), qty: number(r, 'Sản lượng', 'LICH'), lot: r.get('Mã lô'), note: r.get('Ghi chú') });
  }
  if (wb.sheets.includes('SO_LENH')) for (const r of await table('SO_LENH', ['Ngày', 'Nhà máy', 'Số lệnh'])) {
    const day = isoDate(r.raw('Ngày')), nm = r.get('Nhà máy');
    if (day && FAC[nm] && r.get('Số lệnh')) orders.push({ day, factory: nm, value: r.get('Số lệnh') });
  }
  const data = {
    catalog: { products, tpMap, comps, bom, mat, cfg: { whse: { BC: set.whse_BC, LL: set.whse_LL, TP: set.whse_TP }, owner: set.owner } },
    settings: { steril, notes: await lines('GHI_CHU', 'Ghi chú'), colors, footNotes: (await lines('LUU_Y', 'Lưu ý')).join('\n'), signer: set.signer,
      form: { company: set.company, code: set.form_code, version: set.form_version, date: set.form_date } },
    schedule, orders
  };
  return { stats: [['Bán thành phẩm', fmt(Object.keys(products).length)], ['Mã TP có hệ số', fmt(Object.keys(tpMap).length)], ['Nguyên liệu, bao bì', fmt(Object.keys(mat).length)], ['Lệnh lịch sẵn có', fmt(schedule.length)]], checks: chk.list(), changes: null, data };
}
