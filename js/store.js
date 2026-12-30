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
    if (/Invalid login credentials/i.test(m)) return 'המייל או הסיסמה לא נכונים.';
    if (/already registered|already been registered|exists/i.test(m)) return 'המייל הזה כבר רשום. אפשר להיכנס עם הסיסמה, ואם שכחת אותה, לקבוע חדשה עם הקוד.';
    if (/signup_not_allowed|Database error/i.test(m)) return 'המייל או קוד ההצטרפות לא נכונים. את הקוד מקבלים מהמנהל.';
    if (/Password should be|at least|weak/i.test(m)) return 'הסיסמה צריכה להיות באורך 8 תווים לפחות.';
    if (/rate limit|too many/i.test(m)) return 'היו יותר מדי ניסיונות. כדאי לחכות כמה דקות ולנסות שוב.';
    if (/fetch|network/i.test(m)) return 'אין חיבור לשרת. כדאי לבדוק את האינטרנט ולנסות שוב.';
    return 'משהו לא הצליח. כדאי לנסות שוב.';
  };
  async function afterAuth() {
    const u = await loadMe();
    if (!u) { await sb.auth.signOut(); throw new Error('המייל הזה לא ברשימת העובדים. כדאי לפנות למנהל התחום.'); }
    return structuredClone(u);
  }

  /* קוד חד-פעמי במייל: פונקציית השרת login-code שולחת ובודקת, וכאן רק מחליפים את התשובה בכניסה */
  const CODE_URL = `${URL}/functions/v1/login-code`;
  const codeCall = async (payload) => {
    let out;
    try {
      const r = await fetch(CODE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      out = await r.json();
    } catch (x) { throw new Error('אין חיבור לשרת. כדאי לבדוק את האינטרנט ולנסות שוב.'); }
    if (out.ok) return out;
    throw Object.assign(new Error({
      'bad-email': 'המייל לא נראה תקין. כדאי לבדוק אותו.',
      wait: 'כבר נשלח קוד. אפשר לבקש קוד חדש אחרי דקה.',
      limit: 'נשלחו כבר כמה קודים בשעה האחרונה. כדאי לחכות קצת ולנסות שוב.',
      'not-ready': 'המייל לא נשלח. אפשר להיכנס בינתיים עם סיסמה.',
      'send-failed': 'המייל לא נשלח. אפשר לנסות שוב, או להיכנס עם סיסמה.',
      wrong: 'הקוד לא נכון. כדאי לבדוק שהקלדת את הקוד מהמייל האחרון.',
      expired: 'הקוד כבר לא בתוקף. אפשר לבקש קוד חדש.',
      locked: 'היו יותר מדי ניסיונות עם הקוד הזה. צריך לבקש קוד חדש.',
    }[out.reason] || 'משהו לא הצליח. כדאי לנסות שוב.'), { reason: out.reason });
  };
  // האם השרת כבר יכול לשלוח קודים. אם לא, או אם אין תשובה מהר, נשארים עם הסיסמה
  const codeReady = Promise.race([
    fetch(CODE_URL).then((r) => r.json()).then((x) => !!x.ready).catch(() => false),
    new Promise((ok) => setTimeout(() => ok(false), 4000)),
  ]);
  const cleanCode = (c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');

  const Store = {
    LIVE: true, MONTHS, ymKey, uid,
    async init() { await loadMe(); },
    codeReady() { return codeReady; },

    /* ---------- כניסה ---------- */
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password });
      if (error) throw new Error(authMsg(error));
      return afterAuth();
    },
    async sendCode(email) { await codeCall({ action: 'request', email: String(email).trim() }); },
    async signInWithCode(email, code) {
      const { token_hash } = await codeCall({ action: 'verify', email: String(email).trim(), code: String(code) });
      const { error } = await sb.auth.verifyOtp({ token_hash, type: 'email' });
      if (error) throw new Error(authMsg(error));
      return afterAuth();
    },
    async signUp(email, code, password) {
      if (String(password).length < 8) throw new Error('הסיסמה צריכה להיות באורך 8 תווים לפחות.');
      const { data, error } = await sb.auth.signUp({ email: String(email).trim().toLowerCase(), password, options: { data: { code: cleanCode(code) } } });
      if (error) throw new Error(authMsg(error));
      if (!data.session) return Store.signIn(email, password);
      return afterAuth();
    },
    async resetPassword(email, code, password) {
      if (String(password).length < 8) throw new Error('הסיסמה צריכה להיות באורך 8 תווים לפחות.');
      const { data, error } = await sb.rpc('reset_password', { p_email: String(email).trim(), p_code: cleanCode(code), p_password: password });
      if (error) throw new Error(authMsg(error));
      if (!data) throw new Error('המייל או קוד ההצטרפות לא נכונים. אם עוד לא הצטרפת, צריך לבחור "הצטרפות".');
      return Store.signIn(email, password);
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
