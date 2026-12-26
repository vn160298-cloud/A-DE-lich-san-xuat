'use strict';
// Ham dung chung
const $ = id => document.getElementById(id);
const KIPS = [
  { k: 'A', fac: 'LL', ca: 1 }, { k: 'B', fac: 'LL', ca: 2 },
  { k: 'C', fac: 'BC', ca: 1 }, { k: 'D', fac: 'BC', ca: 2 }
];
const FAC = { LL: 'Lò Lu', BC: 'Bình Chiểu' };
const RANK = { 'Đơn gấp': 0, 'Rất gấp': 1, 'Gấp': 2, 'Chưa gấp': 3 };
const TONE = { 'Đơn gấp': ['danger', 'warn'], 'Rất gấp': ['danger', 'warn'], 'Gấp': ['warning', 'warn'], 'Chưa gấp': ['info', 'info'] };
const HAND = [['status', 'Tình trạng đơn'], ['loss', 'Số lượng hao hụt'], ['actual', 'Số lượng sản xuất thực'], ['nest', 'Tỷ lệ nguyên liệu yến'], ['sign', 'Ký xác nhận']];
const PATHS = {
  pass: ['M5 12.5l4.5 4.5L19 7.5'],
  hold: ['M12 7v5l3 2', 'M12 21a9 9 0 100-18 9 9 0 000 18z'],
  info: ['M12 11v6', 'M12 7.5v.5', 'M12 21a9 9 0 100-18 9 9 0 000 18z'],
  warn: ['M12 4l9 16H3l9-16z', 'M12 10v4', 'M12 17v.5'],
  fail: ['M6 6l12 12M18 6L6 18']
};
const icon = (n, s = 14) => `<svg class="nn-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[n].map(p => `<path d="${p}"/>`).join('')}</svg>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Math.round(n).toLocaleString('vi-VN');
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const dm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
const dmy = s => dm(s) + '/' + s.slice(0, 4);
// tuan Chu nhat - Thu bay; so tuan theo nam cua ngay Thu nam (27/12/2026 = tuan 53, 03/01/2027 = tuan 1)
const dow = s => new Date(s + 'T00:00:00Z').getUTCDay();
const weekStartOf = s => addDays(s, -dow(s));
const weekNo = sunday => { const th = addDays(sunday, 4); return Math.floor((Date.parse(th) - Date.parse(th.slice(0, 4) + '-01-01')) / 6048e5) + 1; };
const todayISO = () => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))); };
const stamp = d => { const x = new Date(d), p = n => String(n).padStart(2, '0'); return `${p(x.getDate())}/${p(x.getMonth() + 1)} ${p(x.getHours())}:${p(x.getMinutes())}`; };
// phai giong hang so trong Edge Function tai-khoan
const EMAIL_DOMAIN = 'pin.nutrinest.com';
const PIN_SUFFIX = '#khsx';
const SESSION_HOURS = 12;
// don vi hien thi: phoi chao tinh gram trong he thong, phieu ghi theo kg
const unitOf = p => p && p.unit === 'Gram' ? { label: 'kg', f: 1000 } : { label: p ? p.unit : '', f: 1 };

// vai tro va quyen (Supabase chan bang RLS; o day chi an nut)
const ROLES = {
  admin: { name: 'Quản trị', tabs: ['plan', 'tp', 'dg', 'nvl', 'slip', 'load', 'catalog', 'users'], edit: true, send: true, rush: true },
  plan: { name: 'Kế hoạch', tabs: ['plan', 'tp', 'nvl', 'slip', 'load', 'catalog'], edit: true, send: true, rush: true },
  kho: { name: 'Kho', tabs: ['load', 'plan', 'tp', 'nvl'], edit: false, send: false, rush: true },
  pack: { name: 'Đóng gói', tabs: ['plan', 'slip'], edit: false, send: false }
};
const COLORS = { '': 'Không tô', cam: 'Cam', xanh: 'Xanh lá', xanhdam: 'Xanh đậm' };
const TINT = { cam: ['--dept-sanxuat', .45], xanh: ['--success', .3], xanhdam: ['--success', .6] };
// Gram hien thi theo kg; cai, hu, chai lam tron len
const UNITS = { 'Gram': { label: 'kg', f: 1000, d: 3 }, 'Kg': { label: 'kg', f: 1, d: 3 }, 'Mét': { label: 'm', f: 1, d: 1 }, 'Cái': { label: 'cái', f: 1, d: 0 }, 'Hũ': { label: 'hũ', f: 1, d: 0 }, 'Chai': { label: 'chai', f: 1, d: 0 } };
const uOf = unit => UNITS[unit] || { label: unit, f: 1, d: 2 };
const shown = (v, unit) => { const u = uOf(unit), k = 10 ** u.d, x = v / u.f * k; return (u.d === 0 ? Math.ceil(x - 1e-6) : Math.round(x)) / k + 0; };  // + 0: khong hien -0
const fmtU = (v, unit) => { const x = shown(v, unit); return x === 0 && v > 0 ? '< 0,001' : x.toLocaleString('vi-VN', { maximumFractionDigits: x >= 100 ? 0 : uOf(unit).d }); };
