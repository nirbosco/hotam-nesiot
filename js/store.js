/* שכבת נתונים לגרסה החיה: Supabase.
   אותו ממשק כמו store.js של ההדגמה. ההרשאות נאכפות בשרת (RLS וטריגרים), כאן רק מתרגמים. */
(function () {
  const URL = 'https://raslbccnjhobombsowwc.supabase.co';
  const KEY = 'sb_publishable_z7GN2yv8q3YMwqtLw8AJuQ_9TnahEv8';
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const ymKey = (ym) => (typeof ym === 'string' ? ym : `${ym.y}-${String(ym.m).padStart(2, '0')}`);
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  const sb = window.supabase.createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'hotam-nesiot-auth' } });
  let me = null;

  const fail = (error) => {
    if (!error) return;
    const m = String(error.message || error);
    if (/row-level security|הרשאה|permission/i.test(m)) throw new Error('אין הרשאה לפעולה הזו');
    if (/Failed to fetch|NetworkError|network/i.test(m)) throw new Error('אין חיבור לשרת. כדאי לבדוק את האינטרנט ולנסות שוב.');
    throw new Error(m);
  };

  // שורת עובד ⇄ אובייקט באפליקציה
  const EMP_COLS = ['id', 'email', 'isManager', 'inviteCode', 'joined'];
  const toEmp = (row) => ({ ...(row.data || {}), id: row.id, email: row.email, isManager: row.is_manager, inviteCode: row.invite_code });
  const fromEmp = (e) => {
    const data = { ...e }; EMP_COLS.forEach((k) => delete data[k]);
    return { id: e.id, email: (e.email || '').trim().toLowerCase(), is_manager: !!e.isManager, data };
  };
  // שורת דוח ⇄ אובייקט
  const REP_COLS = ['empId', 'ym', 'status', 'payYm', 'updatedAt'];
  const toRep = (row) => ({ ...(row.data || {}), empId: row.emp_id, ym: row.ym, status: row.status, payYm: row.pay_ym || undefined, updatedAt: row.updated_at });
  const fromRep = (r) => {
    const data = { ...r }; REP_COLS.forEach((k) => delete data[k]);
    Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
    return { emp_id: r.empId, ym: r.ym, status: r.status || 'draft', pay_ym: r.payYm || null, data };
  };

  async function loadMe() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { me = null; return null; }
    const email = (session.user.email || '').toLowerCase();
    const { data, error } = await sb.from('employees').select('*').ilike('email', email).maybeSingle();
    fail(error);
    me = data ? toEmp(data) : null;
    return me;
  }

  const authMsg = (error) => {
    const m = String((error && error.message) || '');
    if (/rate limit|too many/i.test(m)) return 'היו יותר מדי ניסיונות. כדאי לחכות כמה דקות ולנסות שוב.';
    if (/fetch|network/i.test(m)) return 'אין חיבור לשרת. כדאי לבדוק את האינטרנט ולנסות שוב.';
    return 'משהו לא הצליח. כדאי לנסות שוב.';
  };
  // קריאה לפונקציית השרת login-code. בלי failMsg, השגיאה מתורגמת לפי הקוד שהשרת החזיר
  const LOGIN_ERR = {
    wrong: 'הקוד לא נכון. כדאי לבדוק ולנסות שוב.',
    expired: 'הקוד כבר לא בתוקף. אפשר לבקש קוד חדש.',
    too_many: 'היו יותר מדי ניסיונות. צריך לבקש קוד חדש.',
  };
  async function callLogin(body, failMsg) {
    let r;
    try {
      r = await fetch(`${URL}/functions/v1/login-code`, {
        method: 'POST',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) { throw new Error('אין חיבור לשרת. כדאי לבדוק את האינטרנט ולנסות שוב.'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok) throw new Error(failMsg || LOGIN_ERR[data.error] || 'משהו לא הצליח. כדאי לנסות שוב.');
    return data;
  }
  async function afterAuth() {
    const u = await loadMe();
    if (!u) { await sb.auth.signOut(); throw new Error('המייל הזה לא ברשימת העובדים. כדאי לפנות למנהל התחום.'); }
    return structuredClone(u);
  }

  const Store = {
    LIVE: true, MONTHS, ymKey, uid,
    async init() { await loadMe(); },

    /* ---------- כניסה ---------- */
    async sendCode(email) {
      return callLogin({ action: 'send', email: String(email).trim().toLowerCase() }, 'לא הצלחנו לשלוח את הקוד. כדאי לנסות שוב בעוד רגע.');
    },
    async verifyCode(email, code) {
      const { token_hash } = await callLogin({ action: 'verify', email: String(email).trim().toLowerCase(), code: String(code) });
      let { error } = await sb.auth.verifyOtp({ token_hash, type: 'email' });
      if (error) ({ error } = await sb.auth.verifyOtp({ token_hash, type: 'magiclink' }));
      if (error) throw new Error(authMsg(error));
      return afterAuth();
    },
    async demoUsers() { return []; },
    async signOut() { await sb.auth.signOut(); me = null; },
    async currentUser() { await loadMe(); return me ? structuredClone(me) : null; },
    async reset() {},

    /* ---------- הגדרות ---------- */
    async getSettings() {
      if (!me) return {};
      const { data, error } = await sb.from('settings').select('data').eq('id', 1).maybeSingle();
      fail(error);
      return { offices: [], ...((data && data.data) || {}) };
    },
    async saveSettings(s) {
      const cur = await Store.getSettings();
      const { error } = await sb.from('settings').update({ data: { ...cur, ...s } }).eq('id', 1);
      fail(error);
    },

    /* ---------- עובדים ---------- */
    async listEmployees() {
      const { data, error } = await sb.from('employees').select('*').order('created_at');
      fail(error);
      const list = data.map(toEmp);
      if (me && me.isManager) {
        const { data: j } = await sb.rpc('joined_emails');
        const set = new Set((j || []).map((x) => String(x.email || x).toLowerCase()));
        list.forEach((e) => { e.joined = set.has(e.email.toLowerCase()); });
      }
      return list;
    },
    async saveEmployee(e) {
      const row = fromEmp(e);
      if (e.id) {
        const { error } = await sb.from('employees').update(row).eq('id', e.id);
        fail(error);
      } else {
        row.id = 'e-' + uid(); e.id = row.id;
        if (!row.email) row.email = `${row.id}@no-email.local`;
        const { error } = await sb.from('employees').insert(row);
        fail(error);
      }
      if (me && e.id === me.id) await loadMe();
      return structuredClone(e);
    },
    async removeEmployee(id) {
      const { error } = await sb.from('employees').delete().eq('id', id);
      fail(error);
    },

    /* ---------- דוחות ---------- */
    async getReport(empId, ym) {
      const k = ymKey(ym);
      const { data, error } = await sb.from('reports').select('*').eq('emp_id', empId).eq('ym', k).maybeSingle();
      fail(error);
      return data ? toRep(data) : { empId, ym: k, status: 'none', trips: [], otherExpenses: 0, managerNotes: '' };
    },
    async saveReport(r) {
      const { data, error } = await sb.from('reports').upsert(fromRep(r), { onConflict: 'emp_id,ym' }).select().single();
      fail(error);
      return toRep(data);
    },
    async listReports(ym) {
      const { data, error } = await sb.from('reports').select('*').eq('ym', ymKey(ym));
      fail(error);
      return data.map(toRep);
    },
    async listAllReports() {
      const { data, error } = await sb.from('reports').select('*');
      fail(error);
      return data.map(toRep);
    },
    async allTripsOf(empId) {
      const { data, error } = await sb.from('reports').select('data').eq('emp_id', empId);
      fail(error);
      return data.flatMap((x) => (x.data && x.data.trips) || []);
    },

    /* ---------- חודשים ---------- */
    async getMonthMeta(ym) {
      const { data, error } = await sb.from('month_meta').select('data').eq('ym', ymKey(ym)).maybeSingle();
      fail(error);
      return (data && data.data) || {};
    },
    async saveMonthMeta(ym, meta) {
      const cur = await Store.getMonthMeta(ym);
      const { error } = await sb.from('month_meta').upsert({ ym: ymKey(ym), data: { ...cur, ...meta } });
      fail(error);
    },
  };
  window.Store = Store;
})();
