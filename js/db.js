'use strict';
// Moi trao doi voi Supabase nam o day. Quyen do RLS tren may chu quyet dinh.
const DB = (() => {
  let sb = null;
  const email = code => code.trim().toLowerCase() + '@' + EMAIL_DOMAIN;
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  // PostgREST tra toi da 1000 dong moi lan
  async function all(build) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const part = ok(await build().range(i, i + 999));
      out.push(...part);
      if (part.length < 1000) return out;
    }
  }
  return {
    init(cfg) { sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY); },
    async session() { return ok(await sb.auth.getSession()).session; },
    async signIn(code, pin) { const { error } = await sb.auth.signInWithPassword({ email: email(code), password: pin + PIN_SUFFIX }); if (error) throw error; },
    async logLogin(code) { await sb.rpc('log_login', { p_code: code }); },
    async signOut() { await sb.auth.signOut({ scope: 'local' }); },
    async profile() {
      const s = await this.session();
      if (!s) return null;
      return ok(await sb.from('profiles').select('*').eq('id', s.user.id))[0] || null;
    },
    async changePin(pin) {
      const { error } = await sb.auth.updateUser({ password: pin + PIN_SUFFIX });
      if (error) throw error;
      ok(await sb.rpc('mark_pin_changed'));
    },
    async stamp() { return ok(await sb.from('stamp').select('n'))[0]?.n ?? null; },
    async latest(kind) { return ok(await sb.from('loads').select('*').eq('kind', kind).order('id', { ascending: false }).limit(1))[0] || null; },
    async history() { return ok(await sb.from('loads').select('id,kind,file_name,file_size,file_time,by_name,created_at').order('id', { ascending: false }).limit(100)); },
    async schedule(from) {
      const [lines, down, days, orders, settings, issued] = await Promise.all([
        all(() => sb.from('lines').select('*').gte('day', from).order('day').order('id')),
        all(() => sb.from('down_slots').select('day,kip').gte('day', from).order('day').order('kip')),
        all(() => sb.from('day_settings').select('day,off').order('day')),
        all(() => sb.from('order_numbers').select('day,factory,value').order('day').order('factory')),
        sb.from('settings').select('data,rev').eq('id', 1).then(ok),
        all(() => sb.from('issued').select('week,factory,snapshot').gte('week', from).order('id'))
      ]);
      return { lines, down, days, orders, settings: settings[0] || null, issued };
    },
    async allLines() { return all(() => sb.from('lines').select('*').order('day').order('kip').order('id')); },
    async apply(p) { return ok(await sb.rpc('schedule_apply', { p })); },
    async saveSettings(data, rev) {
      if (rev === null) { ok(await sb.from('settings').insert({ id: 1, data })); return 1; }
      const rows = ok(await sb.from('settings').update({ data, rev: rev + 1, updated_at: new Date().toISOString() }).eq('id', 1).eq('rev', rev).select('rev'));
      if (!rows.length) throw new Error('conflict');
      return rows[0].rev;
    },
    async addLoad(row) { ok(await sb.from('loads').insert(row)); },
    async rush() { return ok(await sb.from('rush_orders').select('*').eq('done', false).order('id')); },
    async addRush(row) { ok(await sb.from('rush_orders').insert(row)); },
    async doneRush(id) { if (!ok(await sb.from('rush_orders').update({ done: true }).eq('id', id).select('id')).length) throw new Error('forbidden'); },
    async delRush(id) { if (!ok(await sb.from('rush_orders').delete().eq('id', id).select('id')).length) throw new Error('forbidden'); },
    async packing(from) { return all(() => sb.from('packing').select('*').gte('day', from).order('day').order('id')); },
    async addPack(row) { ok(await sb.from('packing').insert(row)); },
    async delPack(id) { if (!ok(await sb.from('packing').delete().eq('id', id).select('id')).length) throw new Error('forbidden'); },
    async addIssued(row) { ok(await sb.from('issued').insert(row)); },
    async users() { return ok(await sb.from('profiles').select('code,name,role,factory,active,must_change_pin').order('code')); },
    async authLog() { return ok(await sb.from('auth_log').select('at,code,result').order('id', { ascending: false }).limit(30)); },
    async admin(action, payload) {
      const { data, error } = await sb.functions.invoke('tai-khoan', { body: { action, ...payload } });
      if (!error) return data;
      let message = error.message;
      try { message = (await error.context.json()).error || message; } catch (e) { /* giu thong bao goc */ }
      throw new Error(message);
    }
  };
})();
