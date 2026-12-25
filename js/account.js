'use strict';
// Dang nhap, doi PIN, quan ly tai khoan, sao luu.
const errBox = (id, text) => { $(id).innerHTML = text ? `<div class="login-err">${icon('fail', 16)}<span>${esc(text)}</span></div>` : ''; };
const PIN_OK = v => /^\d{4,6}$/.test(v);
const LOGIN_AT = 'kh-dang-nhap-luc';
const expired = () => { const at = +localStorage.getItem(LOGIN_AT); return !at || Date.now() - at > SESSION_HOURS * 3600e3; };

function showLogin(message) {
  ME = null; server = null;
  $('boot').hidden = true; $('app').hidden = true; $('acct').hidden = true; $('login').hidden = false;
  errBox('lErr', message);
}
// dang xuat thi tai lai trang, de khong con so lieu cua nguoi truoc tren may
async function logout() {
  clearInterval(pollTimer);
  if (server && can('edit')) { await sync(); await saveSettings(); }
  clearTimeout(settingsTimer);
  server = null;
  try { await DB.signOut(); } catch (e) { /* van ra man hinh dang nhap */ }
  localStorage.removeItem(LOGIN_AT);
  location.reload();
}

$('loginForm').onsubmit = async e => {
  e.preventDefault();
  const code = $('lCode').value.trim().toUpperCase(), pin = $('lPin').value;
  if (!code) { errBox('lErr', 'Chưa nhập mã nhân viên.'); $('lCode').focus(); return; }
  if (!PIN_OK(pin)) { errBox('lErr', 'PIN gồm 4 đến 6 số.'); $('lPin').focus(); return; }
  const button = $('loginForm').querySelector('button[type=submit]');
  button.disabled = true; errBox('lErr', '');
  try {
    await DB.signIn(code, pin);
    await DB.logLogin(code);
    localStorage.setItem(LOGIN_AT, String(Date.now()));
    $('lPin').value = '';
    await enter();
    $('lCode').value = '';
  } catch (err) {
    const text = String(err.message || '');
    if (/banned/i.test(text)) errBox('lErr', 'Tài khoản đã khóa. Báo Quản trị.');
    else if (/invalid login|credentials/i.test(text)) { errBox('lErr', 'Mã nhân viên hoặc PIN không đúng.'); DB.logLogin(code).catch(() => { }); }
    else errBox('lErr', 'Không đăng nhập được: ' + (text || 'mất kết nối') + '.');
  } finally { button.disabled = false; }
};
$('lShow').onchange = e => { $('lPin').type = e.target.checked ? 'text' : 'password'; };

$('acct').onclick = () => {
  $('meName').textContent = ME.name;
  $('meInfo').textContent = `${ME.code} · ${ROLES[ME.role].name}${ME.factory ? ' · ' + FAC[ME.factory] : ''}. Tự đăng xuất sau ${SESSION_HOURS} giờ. Phiên bản ${CFG.VERSION}.`;
  $('backupMsg').textContent = '';
  $('me').showModal();
};
$('meClose').onclick = () => $('me').close();
$('meOut').onclick = logout;
$('mePin').onclick = () => { $('me').close(); openPin(false); };

let forced = false;
function openPin(first) {
  forced = first;
  $('pinTitle').textContent = first ? 'Đặt PIN mới cho lần đăng nhập đầu' : 'Đổi PIN';
  $('pinOldBox').hidden = first;
  for (const id of ['pinOld', 'pinNew', 'pinAgain']) $(id).value = '';
  errBox('pinErr', '');
  $('pinDlg').showModal();
}
$('pinSave').onclick = async () => {
  const a = $('pinNew').value;
  if (!forced && !PIN_OK($('pinOld').value)) return errBox('pinErr', 'Nhập PIN đang dùng.');
  if (!PIN_OK(a)) return errBox('pinErr', 'PIN mới gồm 4 đến 6 số.');
  if (a !== $('pinAgain').value) return errBox('pinErr', 'Hai lần nhập PIN mới không giống nhau.');
  if (!forced && a === $('pinOld').value) return errBox('pinErr', 'PIN mới phải khác PIN đang dùng.');
  $('pinSave').disabled = true;
  try {
    if (!forced) {
      try { await DB.signIn(ME.code, $('pinOld').value); }
      catch (e) { return errBox('pinErr', 'PIN đang dùng không đúng.'); }
    }
    await DB.changePin(a);
    ME.must_change_pin = false;
    $('pinDlg').close();
    toast('Đã đổi PIN');
  } catch (e) {
    errBox('pinErr', /different/i.test(e.message) ? 'PIN mới phải khác PIN tạm.' : 'Không đổi được PIN: ' + e.message);
  } finally { $('pinSave').disabled = false; }
};
// lan dau bat buoc dat PIN: huy thi dang xuat
$('pinCancel').onclick = () => { $('pinDlg').close(); if (forced) logout(); };
$('pinDlg').addEventListener('cancel', e => { if (forced) e.preventDefault(); });

/* ---- tai khoan (Quan tri) ---- */
async function loadUsers() {
  try {
    [S.users, S.authLog] = await Promise.all([DB.users(), DB.authLog()]);
    if (S.view === 'users') renderUsers();
  } catch (e) { toast('Không tải được danh sách tài khoản: ' + e.message); }
}
function renderUsers() {
  $('userBody').innerHTML = S.users.map(u => `<tr><td class="nn-mono">${esc(u.code)}</td><td>${esc(u.name)}</td><td>${ROLES[u.role].name}</td><td>${u.factory ? FAC[u.factory] : 'Cả 2'}</td>
    <td>${!u.active ? `<span class="nn-status nn-tone-danger">${icon('fail')}Đã khóa</span>` : u.must_change_pin ? `<span class="nn-status nn-tone-warning">${icon('hold')}Chờ đặt PIN</span>` : `<span class="nn-status nn-tone-success">${icon('pass')}Đang dùng</span>`}</td>
    <td><span class="acts">${u.code === ME.code ? '' : `<button class="nn-btn nn-btn-secondary nn-btn-sm" data-reset="${esc(u.code)}">Đặt lại PIN</button><button class="nn-btn ${u.active ? 'nn-btn-danger' : 'nn-btn-secondary'} nn-btn-sm" data-lock="${esc(u.code)}">${u.active ? 'Khóa' : 'Mở khóa'}</button>`}</span></td></tr>`).join('');
  $('logBody').innerHTML = S.authLog.map(l => `<tr><td>${stamp(l.at)}</td><td class="nn-mono">${esc(l.code)}</td><td>${esc(l.result)}</td></tr>`).join('') || '<tr><td colspan="3">Chưa có lượt nào.</td></tr>';
}
const userNote = (tone, html) => { $('userMsg').innerHTML = `<div class="nn-alert nn-alert-${tone}" role="status"><span class="nn-alert-icon nn-tone-${tone}">${icon(tone === 'danger' ? 'fail' : 'info', 20)}</span><div class="nn-alert-body"><div class="nn-alert-text">${html}</div></div></div>`; };
const pinNote = (code, pin) => userNote('info', `PIN tạm của <b>${esc(code)}</b>: <b class="nn-mono">${esc(pin)}</b>. Chỉ hiện một lần, đưa tận tay người dùng. Lần đăng nhập đầu phải đặt PIN mới.`);
$('userBody').onclick = async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const reset = b.dataset.reset, lock = b.dataset.lock;
  b.disabled = true;
  try {
    if (reset) pinNote(reset, (await DB.admin('reset', { code: reset })).pin);
    if (lock) {
      const u = S.users.find(x => x.code === lock);
      await DB.admin(u.active ? 'lock' : 'unlock', { code: lock });
      userNote('info', `${u.active ? 'Đã khóa' : 'Đã mở khóa'} tài khoản <b>${esc(lock)}</b>.`);
    }
    await loadUsers();
  } catch (err) { userNote('danger', esc(err.message)); b.disabled = false; }
};
$('addUser').onclick = () => { $('uCode').value = ''; $('uName').value = ''; $('uRole').value = 'plan'; $('uFacBox').hidden = true; errBox('uErr', ''); $('userDlg').showModal(); };
$('uRole').onchange = e => { $('uFacBox').hidden = e.target.value !== 'pack'; };
$('uCancel').onclick = () => $('userDlg').close();
$('uSave').onclick = async () => {
  const code = $('uCode').value.trim().toUpperCase(), name = $('uName').value.trim(), role = $('uRole').value;
  if (!/^[A-Z0-9]{2,12}$/.test(code)) return errBox('uErr', 'Mã nhân viên gồm 2 đến 12 chữ hoặc số, không dấu, không cách.');
  if (!name) return errBox('uErr', 'Chưa nhập họ tên.');
  $('uSave').disabled = true;
  try {
    const { pin } = await DB.admin('create', { code, name, role, factory: role === 'pack' ? $('uFac').value : null });
    $('userDlg').close();
    pinNote(code, pin);
    await loadUsers();
  } catch (e) { errBox('uErr', e.message); }
  finally { $('uSave').disabled = false; }
};

/* ---- sao luu ---- */
$('backup').onclick = async () => {
  $('backup').disabled = true;
  $('backupMsg').textContent = 'Đang gom dữ liệu…';
  try {
    const lines = await DB.allLines();
    const head = names => names.map(n => [n, 1]);
    const pairs = o => Object.entries(o).sort().map(([k, v]) => [...k.split('|'), v]);
    const book = writeXlsx([
      { name: 'LICH', widths: [12, 6, 12, 28, 12, 14, 40, 20], rows: [head(['Ngày', 'Kíp', 'Mã BTP', 'Tên', 'Sản lượng', 'Mã lô', 'Ghi chú', 'Tiệt trùng', ...HAND.map(h => h[1])]),
        ...lines.map(l => [dmy(l.day), l.kip, l.code, l.name || P[l.code]?.name || '', +l.qty, l.lot, l.note, l.steril || '', ...HAND.map(([f]) => (l.hand || {})[f] || '')])] },
      { name: 'SO_LENH', widths: [12, 10, 10], rows: [head(['Ngày', 'Nhà máy', 'Số lệnh']), ...pairs(S.orders).map(([d, f, v]) => [dmy(d), f, String(v)])] },
      { name: 'MAY_HU', widths: [12, 8], rows: [head(['Ngày', 'Kíp']), ...pairs(S.down).map(([d, k]) => [dmy(d), k])] },
      { name: 'CAI_DAT', widths: [30, 12, 60], rows: [head(['Tiệt trùng: sản phẩm', 'Nhà máy', 'Chương trình']), ...S.steril.map(x => [x.name, x.nm, x.prog]), [], head(['Ghi chú']), ...S.notes.map(n => [n]), [], head(['Cuối phiếu']), ...S.footNotes.split('\n').map(n => [n])] },
      { name: 'CAC_LAN_NAP', widths: [26, 40, 16, 24], rows: [head(['Loại', 'File', 'Nạp lúc', 'Người nạp']), ...S.history.map(h => [KINDS[h.kind], h.file_name, stamp(h.created_at), h.by_name])] }
    ]);
    await saveFile(`Sao_luu_lich_san_xuat_${todayISO()}.xlsx`, book, 'backupMsg');
  } catch (e) { $('backupMsg').textContent = 'Không sao lưu được: ' + e.message; }
  finally { $('backup').disabled = false; }
};
