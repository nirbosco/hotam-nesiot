(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STATUS = { none: 'לא הוגש', draft: 'טיוטה', submitted: 'ממתין לאישור', approved: 'מאושר', returned: 'הוחזר לתיקון' };
  const chip = (st) => `<span class="chip s-${st}">${STATUS[st]}</span>`;
  const fmtKm = (n) => Math.round(Number(n) || 0).toLocaleString('he-IL');
  const fmtILS = (n) => '₪' + (Number(n) || 0).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${DAYS[new Date(y, m - 1, d).getDay()]} ${d}.${m}`; };
  const fmtStamp = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${d.getDate()}.${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const sumKm = (r) => (r ? r.trips.reduce((s, t) => s + (Number(t.km) || 0), 0) : 0);
  const fullName = (e) => `${e.firstName} ${e.lastName}`;
  const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  function defaultYm() {
    const d = new Date(); let y = d.getFullYear(), m = d.getMonth() + 1;
    if (d.getDate() <= 10) { m--; if (m === 0) { m = 12; y--; } }
    return { y, m };
  }
  const ymAdd = (ym, n) => { const d = new Date(ym.y, ym.m - 1 + n, 1); return { y: d.getFullYear(), m: d.getMonth() + 1 }; };
  const ymCmp = (a, z) => (a.y - z.y) * 12 + (a.m - z.m);
  const ymParse = (k) => { const [y, m] = k.split('-').map(Number); return { y, m }; };
  const LATE_MONTHS = 3; // כמה חודשים אחורה עובד יכול להשלים דיווח
  const S = { ym: defaultYm(), view: 'mine', user: null, settings: null, employees: [] };
  const monthLabel = (ym) => `${Store.MONTHS[ym.m - 1]} ${ym.y}`;

  /* ---------- helpers ---------- */
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function ask({ title, html = '', okText = 'אישור', input = null, okClass = 'primary', check = null }) {
    const dlg = $('#askDlg');
    $('#askTitle').textContent = title;
    $('#askBody').innerHTML = html;
    const wrap = $('#askInputWrap');
    wrap.hidden = !input;
    if (input) { $('#askInputLabel').textContent = input.label; $('#askInput').value = input.value || ''; $('#askInput').rows = input.rows || 3; }
    $('#askCheckWrap').hidden = !check;
    if (check) { $('#askCheckLabel').textContent = check.label; $('#askCheck').checked = !!check.value; }
    const ok = $('#askOk'); ok.textContent = okText; ok.className = `btn ${okClass}`;
    dlg.returnValue = '';
    dlg.showModal();
    if (input) setTimeout(() => $('#askInput').focus(), 50);
    return new Promise((res) => {
      dlg.addEventListener('close', () => {
        if (dlg.returnValue !== 'ok') return res(false);
        const v = input ? $('#askInput').value.trim() : true;
        res(check ? { value: v, checked: $('#askCheck').checked } : v);
      }, { once: true });
    });
  }

  /* ---------- boot ---------- */
  async function boot() {
    await Store.init();
    $$('dialog [value=cancel]').forEach((b) => b.setAttribute('formnovalidate', ''));
    setupTripDialog();
    setupProfileDialog();
    setupImport();
    const u = await Store.currentUser();
    if (!u) return showLogin();
    await enter(u);
  }
  async function enter(u) {
    S.user = u;
    await reloadBase();
    S.ym = defaultYm();
    S.view = S.user.isManager ? 'manager' : 'mine';
    $('#login').hidden = true; $('#shell').hidden = false;
    render();
  }
  async function reloadBase() {
    S.settings = await Store.getSettings();
    S.employees = await Store.listEmployees();
    S.user = (await Store.currentUser()) || S.user;
  }

  /* ---------- כניסה ---------- */
  async function showLogin(msg = '', mode = '') {
    $('#shell').hidden = true;
    S.settings = await Store.getSettings();
    const box = $('#login'); box.hidden = false;
    if (!Store.LIVE) return showDemoLogin(msg);
    const canCode = await Store.codeReady();
    if (!mode) mode = canCode ? 'code' : 'login';
    if (mode === 'code') return showCodeLogin(msg);
    const M = {
      login: { h: 'כניסה', p: 'דיווח הנסיעות החודשי לעובדי חותם.', btn: 'כניסה', pw: 'סיסמה', code: false },
      join: { h: 'הצטרפות', p: 'בפעם הראשונה בוחרים סיסמה. את קוד ההצטרפות מקבלים מהמנהל.', btn: 'הצטרפות', pw: 'סיסמה (8 תווים לפחות)', code: true },
      reset: { h: 'סיסמה חדשה', p: 'עם קוד ההצטרפות שקיבלת מהמנהל אפשר לקבוע סיסמה חדשה.', btn: 'שמירה וכניסה', pw: 'סיסמה חדשה (8 תווים לפחות)', code: true },
    }[mode];
    const prev = box.querySelector('[name=email]') ? box.querySelector('[name=email]').value : '';
    box.innerHTML = `<form class="box" id="loginForm" novalidate>
      <div class="brand"><img src="assets/hotam-color.png" alt="חותם"><span>נסיעות</span></div>
      <h1>${M.h}</h1>
      <p>${M.p}</p>
      <label class="f"><span>המייל שלך בחותם</span><input name="email" type="email" dir="ltr" autocomplete="username" placeholder="name@tfi.org.il" value="${h(prev)}" required></label>
      ${M.code ? `<label class="f"><span>קוד הצטרפות</span><input name="code" dir="ltr" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="4F7A92C1" required></label>` : ''}
      <label class="f"><span>${M.pw}</span><input name="password" type="password" dir="ltr" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="${mode === 'login' ? 1 : 8}" required></label>
      <div class="err" id="loginErr" role="alert">${h(msg)}</div>
      <button class="btn primary" style="width:100%">${M.btn}</button>
      ${canCode ? `<div class="alt"><button type="button" data-mode="code">כניסה עם קוד במייל, בלי סיסמה</button></div>` : ''}
      <div class="alt">${mode === 'login'
        ? `<span>בפעם הראשונה כאן? <button type="button" data-mode="join">הצטרפות עם קוד מהמנהל</button></span><button type="button" data-mode="reset">שכחתי סיסמה</button>`
        : `<button type="button" data-mode="login">חזרה לכניסה</button>`}</div>
    </form>`;
    $$('#loginForm [data-mode]').forEach((b) => b.onclick = () => showLogin('', b.dataset.mode));
    $('#loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, err = $('#loginErr');
      const email = f.email.value.trim(), pw = f.password.value, code = f.code ? f.code.value.trim() : '';
      if (!email) { err.textContent = 'צריך להקליד מייל.'; return; }
      if (M.code && !code) { err.textContent = 'צריך להקליד את קוד ההצטרפות.'; return; }
      if (!pw) { err.textContent = 'צריך להקליד סיסמה.'; return; }
      const btn = f.querySelector('.btn.primary'); btn.disabled = true; err.textContent = '';
      try {
        const u = mode === 'join' ? await Store.signUp(email, code, pw) : mode === 'reset' ? await Store.resetPassword(email, code, pw) : await Store.signIn(email, pw);
        enter(u);
      } catch (x) { err.textContent = x.message; btn.disabled = false; }
    };
    setTimeout(() => $('#loginForm [name=email]').focus(), 30);
  }

  // כניסה עם קוד חד-פעמי: מייל, ואז הקוד שהגיע אליו. מתאים גם לפעם הראשונה
  function showCodeLogin(msg = '', sentTo = '') {
    const box = $('#login');
    const prev = sentTo || (box.querySelector('[name=email]') ? box.querySelector('[name=email]').value : '');
    box.innerHTML = `<form class="box" id="loginForm" novalidate>
      <div class="brand"><img src="assets/hotam-color.png" alt="חותם"><span>נסיעות</span></div>
      <h1>${sentTo ? 'הקוד בדרך אליך' : 'כניסה'}</h1>
      <p>${sentTo ? `אם <bdi dir="ltr">${h(sentTo)}</bdi> ברשימת העובדים, נשלח אליו עכשיו קוד בן 6 ספרות. הוא תקף ל-15 דקות.` : 'מקלידים את המייל בחותם, ומקבלים אליו קוד כניסה. גם בפעם הראשונה.'}</p>
      ${sentTo
        ? `<label class="f"><span>הקוד מהמייל</span><input name="code" dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="123456" required></label>`
        : `<label class="f"><span>המייל שלך בחותם</span><input name="email" type="email" dir="ltr" autocomplete="username" placeholder="name@tfi.org.il" value="${h(prev)}" required></label>`}
      <div class="err" id="loginErr" role="alert">${h(msg)}</div>
      <button class="btn primary" style="width:100%">${sentTo ? 'כניסה' : 'שליחת קוד'}</button>
      <div class="alt">${sentTo
        ? `<button type="button" id="codeAgain">שליחת קוד חדש</button><button type="button" id="codeOther">מייל אחר</button>`
        : `<button type="button" id="usePassword">כניסה עם סיסמה</button>`}</div>
      ${sentTo ? '<p style="margin:16px 0 0;font-size:14px">לא הגיע? כדאי לבדוק בדואר הזבל ושהמייל נכתב נכון.</p>' : ''}
    </form>`;
    const err = $('#loginErr'), btn = $('#loginForm .btn.primary');
    if (sentTo) {
      $('#codeOther').onclick = () => { showCodeLogin(); $('#loginForm [name=email]').value = sentTo; };
      $('#codeAgain').onclick = async (e) => {
        e.target.disabled = true; err.textContent = '';
        try { await Store.sendCode(sentTo); toast('נשלח קוד חדש'); $('#loginForm [name=code]').value = ''; }
        catch (x) { err.textContent = x.message; }
        e.target.disabled = false;
      };
    } else $('#usePassword').onclick = () => showLogin('', 'login');
    $('#loginForm').onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      if (!sentTo) {
        const email = e.target.email.value.trim();
        if (!email) { err.textContent = 'צריך להקליד מייל.'; return; }
        btn.disabled = true;
        try { await Store.sendCode(email); showCodeLogin('', email); }
        catch (x) {
          if (x.reason === 'wait') return showCodeLogin('כבר נשלח אליך קוד. אפשר להקליד אותו כאן.', email);
          err.textContent = x.message; btn.disabled = false;
        }
        return;
      }
      const code = e.target.code.value.replace(/\D/g, '');
      if (code.length !== 6) { err.textContent = 'הקוד הוא בן 6 ספרות.'; return; }
      btn.disabled = true;
      try { enter(await Store.signInWithCode(sentTo, code)); }
      catch (x) { err.textContent = x.message; btn.disabled = false; }
    };
    setTimeout(() => { const i = $('#loginForm input'); if (i) i.focus(); }, 30);
  }

  async function showDemoLogin(msg) {
    const box = $('#login');
    box.innerHTML = `<form class="box" id="loginForm" novalidate>
      <div class="brand"><img src="assets/hotam-color.png" alt="חותם"><span>נסיעות</span></div>
      <h1>כניסה</h1>
      <p>דיווח הנסיעות החודשי של ${h(S.settings.domain || 'התחום')}.</p>
      <label class="f"><span>המייל שלך בחותם</span><input name="email" type="email" dir="ltr" autocomplete="email" placeholder="name@tfi.org.il" required></label>
      <div class="err" id="loginErr">${h(msg)}</div>
      <button class="btn primary" style="width:100%">כניסה</button>
      <div class="demo"><small><span class="demo-tag">הדגמה</span> בגרסה החיה יישלח קישור כניסה למייל. כאן אפשר להיכנס בלחיצה:</small>
        <div class="chips" id="demoUsers"></div></div>
    </form>`;
    const demo = await Store.demoUsers();
    $('#demoUsers').innerHTML = demo.map((e) => `<button type="button" data-email="${h(e.email)}">${h(e.name)}${e.isManager ? ' (מנהל)' : ''}</button>`).join('');
    const go = async (email) => {
      const u = await Store.signIn(email);
      if (!u) { $('#loginErr').textContent = 'המייל הזה לא ברשימת העובדים. כדאי לפנות למנהל התחום.'; return; }
      enter(u);
    };
    $('#loginForm').onsubmit = (e) => {
      e.preventDefault();
      const v = e.target.email.value.trim();
      if (!v) { $('#loginErr').textContent = 'צריך להקליד מייל.'; return; }
      go(v);
    };
    $$('#demoUsers [data-email]').forEach((b) => b.onclick = () => go(b.dataset.email));
    setTimeout(() => $('#loginForm [name=email]').focus(), 30);
  }

  function renderTop() {
    const tabs = S.user.isManager ? [['manager', 'לוח מנהל'], ['mine', 'הנסיעות שלי'], ['settings', 'הגדרות']] : [['mine', 'הנסיעות שלי']];
    $('#tabs').innerHTML = tabs.map(([k, l]) => `<button class="tab" data-tab="${k}" aria-current="${S.view === k}">${l}</button>`).join('');
    $$('#tabs .tab').forEach((b) => b.onclick = () => { S.view = b.dataset.tab; render(); });
    const u = S.user;
    $('#meCard').innerHTML = `<span class="av">${h((u.firstName || '?')[0])}</span><span class="nm"><b>${h(fullName(u))}</b><small>${u.isManager ? 'מנהל התחום' : h(u.title || '')}</small></span><button type="button" id="signOut">יציאה</button>`;
    $('#signOut').onclick = async () => { await Store.signOut(); S.user = null; showLogin(); };
  }

  function monthBar(right = '') {
    const lim = S.view === 'mine' ? { min: ymAdd(defaultYm(), -LATE_MONTHS), max: ymAdd(defaultYm(), 1) } : null;
    const dis = (n) => (lim && ymCmp(ymAdd(S.ym, n), n < 0 ? lim.min : lim.max) * n > 0 ? 'disabled' : '');
    return `<div class="monthbar"><div class="month-nav">
      <button class="icon-btn" data-month="-1" aria-label="החודש הקודם" ${dis(-1)}>›</button>
      <h1>${monthLabel(S.ym)}</h1>
      <button class="icon-btn" data-month="1" aria-label="החודש הבא" ${dis(1)}>‹</button>
    </div><div class="row">${right}</div></div>`;
  }
  function bindMonth() {
    $$('[data-month]').forEach((b) => b.onclick = () => {
      let { y, m } = S.ym; m += Number(b.dataset.month);
      if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
      S.ym = { y, m }; render();
    });
  }

  async function render() {
    renderTop();
    if (S.view === 'manager' && S.user.isManager) await renderManager();
    else if (S.view === 'settings' && S.user.isManager) await renderSettings();
    else { S.view = 'mine'; renderTop(); await renderMine(); }
    bindMonth();
  }

  /* ======================= עובד ======================= */
  async function renderMine() {
    const r = await Store.getReport(S.user.id, S.ym);
    S.report = r;
    const editable = ['none', 'draft', 'returned'].includes(r.status);
    const km = sumKm(r), rate = Number(S.settings.ratePerKm) || 1.2;
    const trips = [...r.trips].sort((a, z) => a.date.localeCompare(z.date));
    let notices = '';
    if (!S.user.home) notices += `<div class="notice info"><div><b>עוד לא נשמרה כתובת מגורים</b>מספיק לשמור אותה פעם אחת, ומכאן כל נסיעה חדשה תתחיל ממנה.</div><span class="spacer"></span><button class="btn sm" data-act="profile">השלמת פרטים</button></div>`;
    if (r.status === 'returned') notices += `<div class="notice bad"><div><b>הדוח הוחזר לתיקון</b>${h(r.returnNote || '')}</div></div>`;
    if (r.status === 'submitted') notices += `<div class="notice info"><div><b>הדוח נשלח לאישור ב-${fmtStamp(r.submittedAt)}</b>כל עוד המנהל לא אישר, אפשר להחזיר אותו לעריכה.</div><span class="spacer"></span><button class="btn sm" data-act="withdraw">החזרה לעריכה</button></div>`;
    if (r.status === 'approved') notices += `<div class="notice ok"><div><b>הדוח אושר</b>${h(r.approvedBy || '')}, ${fmtStamp(r.approvedAt)}${r.payYm && r.payYm !== r.ym ? `. ישולם עם הדוח של ${monthLabel(ymParse(r.payYm))}` : ''}</div></div>`;
    const PAY = defaultYm();
    if (ymCmp(S.ym, PAY) < 0) {
      // צפייה בחודש שעבר
      const meta = await Store.getMonthMeta(S.ym);
      if (r.status !== 'approved') notices = `<div class="notice info"><div><b>דיווח על ${monthLabel(S.ym)}, חודש שעבר</b>אפשר להוסיף נסיעות ולשלוח לאישור כרגיל. מה שיאושר ייכלל בתשלום עם הדוח של ${monthLabel(PAY)}.</div><span class="spacer"></span><button class="btn sm" data-goym="${Store.ymKey(PAY)}">חזרה ל${Store.MONTHS[PAY.m - 1]}</button></div>` + notices;
    } else {
      // בחודש הנוכחי: תזכורת על חודשים קודמים שנשארו פתוחים
      const mine = (await Store.listAllReports()).filter((x) => x.empId === S.user.id);
      const open = [];
      for (let i = 1; i <= LATE_MONTHS; i++) {
        const ym = ymAdd(PAY, -i), x = mine.find((z) => z.ym === Store.ymKey(ym));
        if (x && x.trips.length && ['draft', 'returned'].includes(x.status)) open.push({ ym, x });
      }
      notices = open.map(({ ym, x }) => `<div class="notice warn"><div><b>${x.status === 'returned' ? `הדוח של ${monthLabel(ym)} הוחזר לתיקון` : `הדוח של ${monthLabel(ym)} עוד לא נשלח`}</b>יש בו ${x.trips.length} נסיעות (${fmtKm(sumKm(x))} ק"מ). אפשר להשלים ולשלוח אותו עכשיו.</div><span class="spacer"></span><button class="btn sm" data-goym="${Store.ymKey(ym)}">ל${Store.MONTHS[ym.m - 1]}</button></div>`).join('') + notices;
    }

    const rows = trips.map((t) => `<tr>
        <td class="c-date num">${fmtDate(t.date)}</td>
        <td class="c-desc">${h(t.desc)}</td>
        <td class="c-route route">${[t.origin, ...(t.stops || []), t.dest].map((p) => h(p.label)).join('<span class="arrow">←</span>')}</td>
        <td class="c-km"><span class="km num">${fmtKm(t.km)}</span> <span class="rt">ק"מ${t.roundTrip ? ' · הלוך וחזור' : ''}</span></td>
        <td class="acts">${editable ? `<button data-edit="${t.id}">עריכה</button><button data-dup="${t.id}">שכפול</button><button data-del="${t.id}">מחיקה</button>` : ''}</td>
      </tr>`).join('');

    $('#view').innerHTML = `
      ${monthBar(`<button class="btn sm" data-act="past">דיווח על חודש קודם</button><button class="btn sm" data-act="profile">הפרטים שלי</button>`)}
      ${notices}
      <div class="stats">
        <div class="card stat"><small>נסיעות</small><b class="num">${trips.length}</b></div>
        <div class="card stat"><small>סה"כ ק"מ</small><b class="num">${fmtKm(km)}</b></div>
        <div class="card stat accent"><small>החזר משוער (${rate} ₪ לק"מ)</small><b class="num">${fmtILS(km * rate)}</b></div>
        <div class="card stat"><small>סטטוס</small><b style="font-size:16px;margin-top:6px">${chip(r.status)}</b></div>
      </div>
      <div class="card trips">
        <div class="trips-head"><h2>נסיעות ב${Store.MONTHS[S.ym.m - 1]}</h2><span class="spacer"></span>
          ${editable ? `<button class="btn sm" data-act="upload" title="אפשר גם לגרור קובץ לכאן">העלאת טופס אקסל</button>` : ''}
          ${trips.length ? `<button class="btn sm" data-act="xlsx">הורדת הטופס לאקסל</button>` : ''}
          ${editable ? `<button class="btn sm primary hide-m" data-act="add">＋ נסיעה חדשה</button>` : ''}
        </div>
        ${trips.length ? `<table><thead><tr><th>תאריך</th><th>פירוט</th><th>מסלול</th><th>ק"מ</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
          : `<div class="empty"><b>אין עדיין נסיעות החודש</b>${editable ? 'הוסיפו נסיעה והמערכת תחשב את המרחק, או העלו את טופס האקסל הרגיל.' : ''}</div>`}
        ${trips.length ? `<div class="foot"><span class="tot">סה"כ <b class="num">${fmtKm(km)}</b> ק"מ · <b class="num">${fmtILS(km * rate)}</b></span><span class="spacer"></span>
          ${editable ? `<button class="btn cyan" data-act="submit">שליחה לאישור המנהל</button>` : ''}</div>` : ''}
      </div>
      ${editable ? `<button class="btn primary fab" data-act="add">＋ נסיעה חדשה</button>` : ''}`;

    $$('[data-act=add]').forEach((b) => b.onclick = () => openTrip());
    const up = $('[data-act=upload]'); if (up) up.onclick = () => { IM.self = true; $('#impFile').click(); };
    $$('[data-goym]').forEach((b) => b.onclick = () => { S.ym = ymParse(b.dataset.goym); render(); });
    $('[data-act=past]').onclick = async () => {
      const mine = (await Store.listAllReports()).filter((x) => x.empId === S.user.id);
      const opts = [];
      for (let i = 1; i <= LATE_MONTHS; i++) {
        const ym = ymAdd(defaultYm(), -i), x = mine.find((z) => z.ym === Store.ymKey(ym));
        opts.push(`<button type="button" class="pick-month" data-pick="${Store.ymKey(ym)}"><b>${monthLabel(ym)}</b>${chip(x ? x.status : 'none')}<small>${x && x.trips.length ? `${x.trips.length} נסיעות` : 'אין נסיעות'}</small></button>`);
      }
      const p = ask({ title: 'דיווח על חודש קודם', html: `<p style="margin:0 0 12px">שכחתם לדווח על חודש? בוחרים אותו, מוסיפים את הנסיעות ושולחים לאישור. אפשר לחזור עד ${LATE_MONTHS} חודשים אחורה.</p><div class="pick-list">${opts.join('')}</div>`, okText: 'סגירה' });
      $$('[data-pick]').forEach((b) => b.onclick = () => { $('#askDlg').close(); S.ym = ymParse(b.dataset.pick); render(); });
      await p;
    };
    $$('[data-act=profile]').forEach((b) => b.onclick = () => openProfile(S.user));
    $$('[data-edit]').forEach((b) => b.onclick = () => openTrip(r.trips.find((t) => t.id === b.dataset.edit)));
    $$('[data-dup]').forEach((b) => b.onclick = () => { const t = r.trips.find((x) => x.id === b.dataset.dup); openTrip({ ...t, id: null, date: nextDate(t.date) }); });
    $$('[data-del]').forEach((b) => b.onclick = async () => {
      const t = r.trips.find((x) => x.id === b.dataset.del);
      if (!(await ask({ title: 'למחוק את הנסיעה?', html: `${h(t.desc)}, ${fmtDate(t.date)} (${fmtKm(t.km)} ק"מ)`, okText: 'מחיקה', okClass: 'danger' }))) return;
      r.trips = r.trips.filter((x) => x.id !== t.id); await Store.saveReport(r); render();
    });
    const sub = $('[data-act=submit]');
    if (sub) sub.onclick = async () => {
      if (!S.user.empNo && !(await ask({ title: 'חסר מספר עובד', html: 'בלי מספר עובד השכר לא יוכל לשייך את התשלום. לשלוח בכל זאת?', okText: 'שליחה בכל זאת' }))) return;
      if (!(await ask({ title: 'שליחה לאישור', html: `${trips.length} נסיעות, ${fmtKm(km)} ק"מ, החזר של ${fmtILS(km * rate)}.<br>אחרי השליחה הדוח ננעל לעריכה עד שהמנהל יאשר או יחזיר אותו.`, okText: 'שליחה', okClass: 'cyan' }))) return;
      r.status = 'submitted'; r.submittedAt = new Date().toISOString(); delete r.returnNote;
      await Store.saveReport(r); toast('הדוח נשלח למנהל'); render();
    };
    const wd = $('[data-act=withdraw]');
    if (wd) wd.onclick = async () => { r.status = 'draft'; await Store.saveReport(r); render(); };
    const x = $('[data-act=xlsx]');
    if (x) x.onclick = async () => { const f = await XlsxExport.employeeFile({ emp: S.user, report: r, settings: S.settings, ym: S.ym }); download(f.blob, f.name); };
  }
  const nextDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

  /* ---------- דיאלוג נסיעה ---------- */
  const T = { trip: null, loc: { origin: null, dest: null, stops: [] }, routes: [], sel: 0, manual: false, map: null, layers: [] };
  const ALT_COLORS = ['#0046ff', '#0fb4f5', '#6437eb'];

  function attachAC(wrap, onPick) {
    const input = $('input', wrap), list = $('.ac-list', wrap);
    let ctrl = null, timer = null, items = [], hi = -1;
    const close = () => { list.classList.remove('open'); hi = -1; };
    const draw = () => {
      list.innerHTML = items.map((p, i) => `<button type="button" class="ac-item ${i === hi ? 'hi' : ''}" data-i="${i}">${h(p.name)}${p.sub ? `<small>${h(p.sub)}</small>` : ''}</button>`).join('');
      list.classList.toggle('open', items.length > 0);
      $$('.ac-item', list).forEach((b) => b.onmousedown = (e) => { e.preventDefault(); pick(items[+b.dataset.i]); });
    };
    const pick = (p) => { close(); input.value = p.name; wrap.classList.add('has-geo'); input.classList.add('has-geo'); onPick({ label: p.name, lat: p.lat, lon: p.lon }); };
    input.addEventListener('input', () => {
      input.classList.remove('has-geo'); onPick({ label: input.value.trim() }, true);
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (ctrl) ctrl.abort(); ctrl = new AbortController();
        try { items = await Routing.searchPlaces(input.value, ctrl.signal); hi = -1; draw(); } catch (e) { /* aborted */ }
      }, 280);
    });
    input.addEventListener('keydown', (e) => {
      if (!list.classList.contains('open')) return;
      if (e.key === 'ArrowDown') { hi = Math.min(items.length - 1, hi + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(items[Math.max(0, hi)]); }
      else if (e.key === 'Escape') { close(); e.stopPropagation(); e.preventDefault(); }
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
    return { set(p) { input.value = p ? p.label : ''; input.classList.toggle('has-geo', !!(p && p.lat)); } };
  }

  let AC = {};
  function setupTripDialog() {
    const form = $('#tripForm');
    AC.origin = attachAC($('[data-ac=origin]'), (p, typing) => { T.loc.origin = p; updateStars(); if (!typing) maybeCalc(); else clearRoutes(); });
    AC.dest = attachAC($('[data-ac=dest]'), (p, typing) => { T.loc.dest = p; updateStars(); if (!typing) maybeCalc(); else clearRoutes(); });
    form.roundTrip.addEventListener('change', () => { if (filledStops().length) maybeCalc(true); else if (!T.manual && T.routes.length) applyKm(); });
    $('#addStop').onclick = () => { T.loc.stops.push(null); renderStops(); const ins = $$('#stops input'); ins[ins.length - 1].focus(); };
    $$('[data-star]').forEach((b) => b.onclick = () => toggleFav(b.dataset.star));
    form.km.addEventListener('input', () => { T.manual = true; $('#kmHint').textContent = 'המרחק הוזן ידנית.'; });
    $('#calcBtn').onclick = () => calc(true);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const act = e.submitter ? e.submitter.value : 'save';
      if (act === 'cancel') return $('#tripDlg').close();
      await saveTrip(act === 'saveNew');
    });
  }

  async function openTrip(trip = null) {
    const form = $('#tripForm');
    const isEdit = !!(trip && trip.id);
    T.trip = trip; T.routes = []; T.sel = trip && trip.routeIdx != null ? trip.routeIdx : 0; T.manual = !!(trip && (trip.source === 'manual' || trip.source === 'import'));
    $('#tripTitle').textContent = isEdit ? 'עריכת נסיעה' : 'נסיעה חדשה';
    const last = [...S.report.trips].sort((a, z) => z.date.localeCompare(a.date))[0];
    const inMonth = (iso) => iso && iso.startsWith(Store.ymKey(S.ym));
    form.date.value = trip ? trip.date : (inMonth(isoToday()) ? isoToday() : (last ? last.date : `${Store.ymKey(S.ym)}-01`));
    form.date.min = `${Store.ymKey(S.ym)}-01`;
    form.date.max = `${Store.ymKey(S.ym)}-${new Date(S.ym.y, S.ym.m, 0).getDate()}`;
    form.desc.value = trip ? trip.desc : '';
    T.loc.origin = trip ? trip.origin : (S.user.home || (last ? last.origin : null));
    T.loc.dest = trip ? trip.dest : null;
    T.loc.stops = trip && trip.stops ? trip.stops.map((x) => ({ ...x })) : [];
    AC.origin.set(T.loc.origin); AC.dest.set(T.loc.dest);
    renderStops(); updateStars();
    form.roundTrip.checked = trip ? trip.roundTrip !== false : true;
    form.km.value = trip ? trip.km : '';
    form.note.value = trip ? trip.note || '' : '';
    $('#kmHint').textContent = trip && trip.source === 'import' ? 'המרחק נלקח מהקובץ שהעובד שלח.' : T.manual && trip ? 'המרחק הוזן ידנית.' : '';
    $('#tripSaveNew').hidden = isEdit;
    clearRoutes();
    await drawQuick();
    $('#tripDlg').showModal();
    if (!isEdit) setTimeout(() => form.desc.focus(), 50);
    if (trip && trip.origin.lat && trip.dest.lat) calc(false);
  }

  async function drawQuick() {
    const all = await Store.allTripsOf(S.user.id);
    const uniq = (arr) => { const m = new Map(); arr.forEach((p) => { if (p && p.label && !m.has(p.label)) m.set(p.label, p); }); return [...m.values()]; };
    const freq = (key) => { const c = {}; all.forEach((t) => { const l = t[key].label; c[l] = (c[l] || 0) + 1; }); return c; };
    const fo = freq('origin'), fd = freq('dest');
    const favs = (S.user.favorites || []).map((f) => ({ ...f, fav: true }));
    const home = S.user.home ? { ...S.user.home, home: true } : null;
    const nFav = favs.length + (home ? 1 : 0);
    const origins = uniq([home, ...favs, ...S.settings.offices, ...all.map((t) => t.origin).sort((a, b) => (fo[b.label] || 0) - (fo[a.label] || 0))]).slice(0, nFav + 3);
    const dests = uniq([...favs, home, ...S.settings.offices, ...all.map((t) => t.dest).sort((a, b) => (fd[b.label] || 0) - (fd[a.label] || 0))]).slice(0, nFav + 5);
    T.quickStops = uniq([...favs, home, ...S.settings.offices]);
    paintQuick($('[data-quick=origin]'), origins, (p) => { T.loc.origin = p; AC.origin.set(p); updateStars(); maybeCalc(true); });
    paintQuick($('[data-quick=dest]'), dests, (p) => { T.loc.dest = p; AC.dest.set(p); updateStars(); maybeCalc(true); });
  }
  function paintQuick(el, list, onPick) {
    el.innerHTML = list.map((p, i) => `<button type="button" data-i="${i}" class="${p.fav || p.home ? 'fav' : ''}">${p.home ? '🏠 ' : p.fav ? '★ ' : ''}${h(p.label)}</button>`).join('');
    $$('button', el).forEach((b) => b.onclick = () => { const p = list[+b.dataset.i]; onPick({ label: p.label, lat: p.lat, lon: p.lon }); });
  }

  /* ---------- עצירות בדרך ---------- */
  const stopsTitle = (n) => (n === 1 ? 'מסלול עם עצירה אחת' : `מסלול עם ${n} עצירות`);
  const filledStops = () => T.loc.stops.filter((x) => x && x.label);
  function renderStops() {
    const box = $('#stops');
    box.innerHTML = T.loc.stops.map((st, i) => `<div class="f ac stop" data-stop="${i}"><span>עצירה ${i + 1} בדרך</span>
        <div class="stop-row"><input autocomplete="off" placeholder="כתובת או עיר"><button type="button" class="x" aria-label="הסרת העצירה">×</button></div>
        <div class="ac-list"></div><div class="quick"></div></div>`).join('');
    $$('.stop', box).forEach((wrap) => {
      const i = +wrap.dataset.stop;
      const ac = attachAC(wrap, (p, typing) => { T.loc.stops[i] = p; if (!typing) maybeCalc(); else clearRoutes(); });
      ac.set(T.loc.stops[i]);
      $('.x', wrap).onclick = () => { T.loc.stops.splice(i, 1); renderStops(); T.manual = false; maybeCalc(true); if (!T.routes.length) clearRoutes(); };
      paintQuick($('.quick', wrap), T.quickStops || [], (p) => { T.loc.stops[i] = p; ac.set(p); maybeCalc(true); });
    });
    $('#rtLabel').textContent = T.loc.stops.length ? 'חזרה לנקודת המוצא בסוף המסלול' : 'הלוך וחזור (המרחק יוכפל)';
    $('#addStop').textContent = T.loc.stops.length ? '＋ עוד עצירה' : '＋ עצירה בדרך';
  }

  /* ---------- מקומות קבועים ---------- */
  const isFav = (p) => !!(p && p.label && ((S.user.home && S.user.home.label === p.label) || (S.user.favorites || []).some((f) => f.label === p.label)));
  function updateStars() {
    $$('[data-star]').forEach((b) => { const on = isFav(T.loc[b.dataset.star]); b.classList.toggle('on', on); b.textContent = on ? '★' : '☆'; b.title = on ? 'מקום קבוע (לחיצה מסירה)' : 'שמירה כמקום קבוע'; });
  }
  async function toggleFav(key) {
    let p = T.loc[key];
    if (!p || !p.label) { toast('קודם בוחרים כתובת'); return; }
    if (isFav(p)) {
      if (S.user.home && S.user.home.label === p.label) { toast('זו כתובת הבית. משנים אותה ב"הפרטים שלי"'); return; }
      S.user.favorites = S.user.favorites.filter((f) => f.label !== p.label);
      await Store.saveEmployee(S.user); await reloadBase(); await drawQuick(); renderStops(); updateStars(); toast('הוסר מהמקומות הקבועים'); return;
    }
    if (!p.lat) { const g = await Routing.geocode(p.label).catch(() => null); if (!g) { toast('הכתובת לא נמצאה במפה'); return; } p = { label: p.label, lat: g.lat, lon: g.lon }; }
    const res = await ask({ title: 'שמירה כמקום קבוע', html: h(p.label), input: { label: 'השם שיופיע בקיצורי הדרך', value: p.label, rows: 1 }, check: { label: 'זו כתובת הבית שלי, ממנה יוצאת כל נסיעה חדשה', value: key === 'origin' && !S.user.home }, okText: 'שמירה' });
    if (!res) return;
    const place = { label: res.value || p.label, lat: p.lat, lon: p.lon };
    if (res.checked) S.user.home = place;
    else S.user.favorites = [...(S.user.favorites || []).filter((f) => f.label !== place.label), place];
    await Store.saveEmployee(S.user); await reloadBase();
    T.loc[key] = place; AC[key].set(place);
    await drawQuick(); renderStops(); updateStars();
    toast(res.checked ? 'נשמר ככתובת הבית' : 'נשמר במקומות הקבועים');
  }

  function clearRoutes() {
    T.routes = [];
    $('#alts').innerHTML = '';
    $('#map').hidden = true;
    $('#calcMsg').hidden = false;
    $('#calcMsg').textContent = 'בחרו מוצא ויעד, והמרחק יחושב אוטומטית. אפשר גם להקליד ק"מ ידנית.';
  }
  function maybeCalc(force) {
    const stops = filledStops();
    const all = [T.loc.origin, ...stops, T.loc.dest];
    if (all.every((p) => p && p.label) && (force || all.every((p) => p.lat))) calc(true);
  }

  async function calc(resetManual) {
    const msg = $('#calcMsg');
    if (!T.loc.origin || !T.loc.origin.label || !T.loc.dest || !T.loc.dest.label) { msg.textContent = 'צריך למלא מוצא ויעד.'; return; }
    msg.hidden = false; msg.textContent = 'מחשב מסלולים…';
    try {
      const fix = async (p) => {
        if (p.lat) return p;
        const g = await Routing.geocode(p.label);
        if (!g) { msg.textContent = `"${p.label}" לא נמצא במפה. אפשר לבחור מהרשימה או להקליד ק"מ ידנית.`; return null; }
        return { label: p.label, lat: g.lat, lon: g.lon };
      };
      for (const k of ['origin', 'dest']) {
        const p = await fix(T.loc[k]); if (!p) return;
        if (p !== T.loc[k]) { T.loc[k] = p; AC[k].set(p); }
      }
      for (let i = 0; i < T.loc.stops.length; i++) {
        if (!T.loc.stops[i] || !T.loc.stops[i].label) continue;
        const p = await fix(T.loc.stops[i]); if (!p) return;
        T.loc.stops[i] = p;
      }
      const stops = filledStops();
      if (stops.length) {
        const pts = [T.loc.origin, ...stops, T.loc.dest];
        if ($('#tripForm').roundTrip.checked) pts.push(T.loc.origin);
        const r = await Routing.routeVia(pts);
        r.names = pts.map((x) => x.label);
        T.routes = [r];
      } else {
        T.routes = await Routing.routes(T.loc.origin, T.loc.dest);
      }
      if (resetManual) { T.manual = false; T.sel = 0; }
      if (T.sel >= T.routes.length) T.sel = 0;
      msg.hidden = true;
      drawRoutes();
      if (!T.manual) applyKm();
    } catch (e) {
      console.error(e);
      msg.textContent = 'שירות המסלולים לא זמין כרגע. אפשר להקליד ק"מ ידנית.';
    }
  }

  function applyKm() {
    const r = T.routes[T.sel]; if (!r) return;
    const rt = $('#tripForm').roundTrip.checked;
    if (r.complex) {
      $('#tripForm').km.value = Math.round(r.totalKm);
      $('#kmHint').innerHTML = `${r.legs.map((km, i) => `${h(r.names[i])} ← ${h(r.names[i + 1])}: ${km.toLocaleString('he-IL')}`).join('<br>')}<br><b>סה"כ ${r.totalKm.toLocaleString('he-IL')} ק"מ${rt ? ', כולל החזרה למוצא' : ''}</b>`;
      return;
    }
    const km = Math.round(r.oneWayKm * (rt ? 2 : 1));
    $('#tripForm').km.value = km;
    $('#kmHint').textContent = `${r.oneWayKm.toLocaleString('he-IL')} ק"מ לכיוון${rt ? ' × 2 (הלוך וחזור)' : ''}, לפי המסלול שנבחר.`;
  }

  function drawRoutes() {
    const mapEl = $('#map');
    mapEl.hidden = false;
    if (!T.map) {
      T.map = L.map(mapEl, { zoomControl: false, attributionControl: true }).setView([31.9, 34.9], 8);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 18 }).addTo(T.map);
    }
    T.layers.forEach((l) => l.remove()); T.layers = [];
    const order = T.routes.map((_, i) => i).filter((i) => i !== T.sel).concat([T.sel]);
    order.forEach((i) => {
      const r = T.routes[i];
      const line = L.geoJSON(r.geometry, { style: { color: i === T.sel ? ALT_COLORS[i % 3] : '#9aa3b8', weight: i === T.sel ? 6 : 4, opacity: i === T.sel ? 0.95 : 0.7 } }).addTo(T.map);
      line.on('click', () => { T.sel = i; T.manual = false; drawRoutes(); applyKm(); });
      T.layers.push(line);
    });
    [T.loc.origin, ...filledStops(), T.loc.dest].forEach((p, i, arr) => T.layers.push(L.circleMarker([p.lat, p.lon], { radius: i && i < arr.length - 1 ? 6 : 7, color: '#fff', weight: 2, fillColor: i === 0 ? '#0046ff' : i === arr.length - 1 ? '#0fb4f5' : '#6437eb', fillOpacity: 1 }).bindTooltip(h(p.label)).addTo(T.map)));
    const pts = T.routes[T.sel].geometry.coordinates.map(([x, y]) => [y, x]);
    setTimeout(() => { T.map.invalidateSize(); T.map.fitBounds(L.latLngBounds(pts), { padding: [24, 24] }); }, 30);
    const fastest = Math.min(...T.routes.map((r) => r.minutes));
    $('#alts').innerHTML = T.routes.map((r, i) => `<button type="button" class="alt ${i === T.sel ? 'sel' : ''}" data-i="${i}">
        <span class="dot" style="background:${ALT_COLORS[i % 3]}"></span>
        <span class="meta"><b>${r.complex ? stopsTitle(r.names.length - 2 - ($('#tripForm').roundTrip.checked ? 1 : 0)) : r.summary ? 'דרך ' + h(r.summary) : (i === 0 ? 'המסלול המומלץ' : 'מסלול חלופי ' + i)}</b><small>${r.minutes} דקות נסיעה${r.minutes === fastest && T.routes.length > 1 ? ' · הכי מהיר' : ''}</small></span>
        <span class="k num">${r.oneWayKm.toLocaleString('he-IL')} <small style="font-weight:400;font-size:12px">ק"מ</small></span>
      </button>`).join('') + (T.routes.length === 1 && !T.routes[0].complex ? '<div class="hint" style="padding:0 4px">נמצא מסלול אחד בלבד.</div>' : '');
    $$('#alts .alt').forEach((b) => b.onclick = () => { T.sel = +b.dataset.i; T.manual = false; drawRoutes(); applyKm(); });
  }

  async function saveTrip(again) {
    const f = $('#tripForm');
    const km = Number(f.km.value);
    if (!(km > 0)) { toast('חסר מספר הק"מ'); f.km.focus(); return; }
    const r = S.report;
    const t = {
      id: (T.trip && T.trip.id) || Store.uid(),
      date: f.date.value, desc: f.desc.value.trim(),
      origin: T.loc.origin && T.loc.origin.label ? T.loc.origin : { label: f.origin.value.trim() },
      dest: T.loc.dest && T.loc.dest.label ? T.loc.dest : { label: f.dest.value.trim() },
      stops: filledStops(),
      roundTrip: f.roundTrip.checked, km: Math.round(km), note: f.note.value.trim(),
      source: T.manual || !T.routes.length ? 'manual' : 'route',
      routeIdx: T.routes.length ? T.sel : null,
      routeKmOneWay: T.routes[T.sel] && !T.routes[T.sel].complex ? T.routes[T.sel].oneWayKm : null,
    };
    const i = r.trips.findIndex((x) => x.id === t.id);
    if (i >= 0) r.trips[i] = t; else r.trips.push(t);
    if (r.status === 'none') r.status = 'draft';
    await Store.saveReport(r);
    $('#tripDlg').close();
    toast('הנסיעה נשמרה');
    await render();
    if (again) openTrip({ id: null, date: nextDate(t.date), desc: '', origin: t.origin, dest: null, stops: [], roundTrip: true, km: '', note: '' });
  }

  /* ---------- פרופיל / עובד ---------- */
  let profHome = null, profEmp = null, profAC = null, profFavs = [];
  function setupProfileDialog() {
    profAC = attachAC($('[data-ac=home]'), (p) => { profHome = p; });
    $('#profForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const act = e.submitter ? e.submitter.value : 'save';
      const dlg = $('#profDlg');
      if (act === 'cancel') return dlg.close();
      if (act === 'delete') {
        if (!(await ask({ title: 'להסיר מהרשימה?', html: `השורה של ${h(fullName(profEmp))} תוסר מהדוח המרוכז. הנסיעות שכבר נשמרו יישארו.`, okText: 'הסרה', okClass: 'danger' }))) return;
        await Store.removeEmployee(profEmp.id); dlg.close(); await reloadBase(); render(); return;
      }
      const f = e.target;
      let home = profHome && profHome.label ? profHome : null;
      if (home && !home.lat) { const g = await Routing.geocode(home.label).catch(() => null); if (g) home = { label: home.label, lat: g.lat, lon: g.lon }; }
      const emp = { ...(profEmp || {}), firstName: f.firstName.value.trim(), lastName: f.lastName.value.trim(), email: f.email.value.trim().toLowerCase(), empNo: f.empNo.value.trim(), title: f.title.value.trim(), department: f.department.value.trim(), home, favorites: profFavs };
      if (S.user.isManager) emp.isManager = f.isManager.checked;
      await Store.saveEmployee(emp);
      dlg.close(); await reloadBase(); toast('הפרטים נשמרו'); render();
    });
  }
  function openProfile(emp, { asManager = false } = {}) {
    profEmp = emp; const f = $('#profForm');
    $('#profTitle').textContent = emp && emp.id === S.user.id ? 'הפרטים שלי' : emp ? `עריכת ${fullName(emp)}` : 'עובד חדש';
    ['firstName', 'lastName', 'email', 'empNo', 'title', 'department'].forEach((k) => { f[k].value = emp ? emp[k] || '' : ''; });
    if (!emp) f.title.value = S.settings.domain || '';
    profHome = emp ? emp.home : null; profAC.set(profHome);
    profFavs = emp && emp.favorites ? emp.favorites.map((x) => ({ ...x })) : [];
    const drawFavs = () => {
      $('#favList').innerHTML = profFavs.length ? profFavs.map((x, i) => `<div class="fav-item"><span>★</span><span class="n">${h(x.label)}</span><button type="button" data-fav-del="${i}">הסרה</button></div>`).join('') : '<div class="hint">עוד אין מקומות קבועים.</div>';
      $$('[data-fav-del]').forEach((b) => b.onclick = () => { profFavs.splice(+b.dataset.favDel, 1); drawFavs(); });
    };
    drawFavs();
    f.isManager.checked = !!(emp && emp.isManager);
    $('#mgrToggle').hidden = !asManager;
    $('#profDelete').hidden = !(asManager && emp && emp.id !== S.user.id);
    $('#profDlg').showModal();
  }

  /* ======================= מנהל ======================= */
  // באיזה חודש משולם דוח: דוח על חודש שלפני החודש הפתוח משולם עם החודש הפתוח; ואם חודש כבר נשלח לשכר, עם הבא אחריו
  async function payYmFor(ym) {
    const open = defaultYm();
    let p = ymCmp(ym, open) < 0 ? open : { ...ym };
    for (let i = 0; i < 24 && (await Store.getMonthMeta(p)).sentAt; i++) p = ymAdd(p, 1);
    return Store.ymKey(p);
  }
  const paidIn = (r) => r.payYm || r.ym;

  async function managerData() {
    const key = Store.ymKey(S.ym);
    const all = await Store.listAllReports();
    const reports = all.filter((x) => x.ym === key);
    const rate = Number(S.settings.ratePerKm) || 1.2;
    const money = (r) => sumKm(r) * rate + (Number(r.otherExpenses) || 0);
    const rows = S.employees.map((e) => {
      const r = reports.find((x) => x.empId === e.id) || { status: 'none', trips: [], otherExpenses: 0, ym: key };
      return { e, r, km: sumKm(r), money: money(r) };
    });
    // דיווחים על חודשים קודמים: ממתינים, או אושרו וישולמו עם החודש הזה
    const late = all.filter((r) => r.ym < key && (r.status === 'submitted' || (r.status === 'approved' && r.payYm === key)))
      .map((r) => ({ e: S.employees.find((x) => x.id === r.empId), r, km: sumKm(r), money: money(r) }))
      .filter((x) => x.e).sort((a, z) => a.r.ym.localeCompare(z.r.ym));
    return { key, rows, late, rate };
  }

  async function renderManager() {
    const meta = await Store.getMonthMeta(S.ym);
    const { key, rows, late } = await managerData();
    const count = (st) => rows.filter((x) => x.r.status === st).length;
    const paidHere = (x) => x.r.status === 'approved' && paidIn(x.r) === key;
    const approved = [...rows.filter(paidHere), ...late.filter(paidHere)];
    const latePending = late.filter((x) => x.r.status === 'submitted').length;
    const pending = count('submitted') + latePending;
    const apprKm = approved.reduce((s, x) => s + x.km, 0);
    const apprMoney = approved.reduce((s, x) => s + x.money, 0);
    const order = { submitted: 0, returned: 1, draft: 2, none: 3, approved: 4 };
    rows.sort((a, z) => order[a.r.status] - order[z.r.status] || a.e.firstName.localeCompare(z.e.firstName, 'he'));

    const body = rows.map(({ e, r, km, money }) => `<tr data-emp="${e.id}" data-ym="${key}">
        <td class="name"><b>${h(fullName(e))}</b><small>${e.empNo ? 'מס׳ ' + h(e.empNo) : 'חסר מספר עובד'}${e.email ? ' · <span dir="ltr">' + h(e.email) + '</span>' : ''}</small></td>
        <td class="c-st">${chip(r.status)}${r.status === 'approved' && paidIn(r) !== key ? `<small class="mo" style="display:block">ישולם עם ${monthLabel(ymParse(paidIn(r)))}</small>` : ''}</td>
        <td class="c-hide num">${r.trips.length || '–'}</td>
        <td class="c-hide num">${km ? fmtKm(km) : '–'}</td>
        <td class="c-sum num"><b>${km ? fmtILS(money) : '–'}</b></td>
        <td class="c-hide" style="color:var(--muted);font-size:13px">${r.submittedAt ? fmtStamp(r.submittedAt) : ''}</td>
        <td class="acts">${r.status === 'submitted' ? `<button class="btn sm ok" data-approve="${e.id}" data-aym="${key}">אישור</button>` : ''}</td>
      </tr>`).join('');

    const lateBody = late.map(({ e, r, km, money }) => `<tr data-emp="${e.id}" data-ym="${r.ym}">
        <td class="name"><b>${h(fullName(e))}</b><small>דוח ${monthLabel(ymParse(r.ym))}</small></td>
        <td class="c-st">${chip(r.status)}</td>
        <td class="c-hide num">${r.trips.length}</td>
        <td class="c-hide num">${fmtKm(km)}</td>
        <td class="c-sum num"><b>${fmtILS(money)}</b></td>
        <td class="c-hide" style="color:var(--muted);font-size:13px">${r.submittedAt ? fmtStamp(r.submittedAt) : ''}</td>
        <td class="acts">${r.status === 'submitted' ? `<button class="btn sm ok" data-approve="${e.id}" data-aym="${r.ym}">אישור</button>` : ''}</td>
      </tr>`).join('');

    $('#view').innerHTML = `
      ${monthBar(`<button class="btn" data-act="import">העלאת טופס מעובד</button><button class="btn" data-act="export">הפקת דוח מרוכז</button><button class="btn primary" data-act="payroll">שליחה לשכר</button>`)}
      ${meta.sentAt ? `<div class="notice ok"><div><b>הדוח של ${monthLabel(S.ym)} נשלח לשכר</b>${fmtStamp(meta.sentAt)}${meta.sentTo ? ' · ' + h(meta.sentTo) : ''}. דוח שיאושר מעכשיו על החודש הזה ייכלל בתשלום של החודש הבא.</div></div>` : ''}
      <div class="stats">
        <div class="card stat"><small>הגישו</small><b class="num">${count('submitted') + count('approved')} <small style="font-size:14px;color:var(--muted);font-weight:500">מתוך ${rows.length}</small></b></div>
        <div class="card stat"><small>ממתינים לאישור</small><b class="num" style="color:${pending ? 'var(--warn)' : 'inherit'}">${pending}</b>${latePending ? `<small>מהם ${latePending} על חודשים קודמים</small>` : ''}</div>
        <div class="card stat"><small>ק"מ מאושרים</small><b class="num">${fmtKm(apprKm)}</b></div>
        <div class="card stat accent"><small>סכום מאושר לתשלום</small><b class="num">${fmtILS(apprMoney)}</b></div>
      </div>
      <div class="card trips mgr">
        <div class="trips-head"><h2>דוחות העובדים</h2><span class="spacer"></span>
          ${pending > 1 ? `<button class="btn sm ok" data-act="approveAll">אישור כל הממתינים (${pending})</button>` : ''}
        </div>
        <table><thead><tr><th>עובד</th><th>סטטוס</th><th>נסיעות</th><th>ק"מ</th><th>החזר</th><th>הוגש</th><th></th></tr></thead><tbody>${body}</tbody></table>
      </div>
      ${late.length ? `<div class="card trips mgr late" style="margin-top:16px">
        <div class="trips-head"><h2>דיווחים על חודשים קודמים</h2><span class="spacer"></span><small class="mo">דוח שיאושר כאן ייכלל בתשלום של ${monthLabel(S.ym)}, עם גיליון נפרד בקובץ לשכר</small></div>
        <table><thead><tr><th>עובד</th><th>סטטוס</th><th>נסיעות</th><th>ק"מ</th><th>החזר</th><th>הוגש</th><th></th></tr></thead><tbody>${lateBody}</tbody></table>
      </div>` : ''}`;

    $$('tr[data-emp]').forEach((tr) => tr.onclick = (ev) => { if (ev.target.closest('[data-approve]')) return; openEmpDrawer(tr.dataset.emp, ymParse(tr.dataset.ym)); });
    $$('[data-approve]').forEach((b) => b.onclick = async () => { await approve(b.dataset.approve, false, ymParse(b.dataset.aym)); render(); });
    const aa = $('[data-act=approveAll]');
    if (aa) aa.onclick = async () => {
      const list = [...rows, ...late].filter((x) => x.r.status === 'submitted');
      const names = list.map((x) => fullName(x.e) + (x.r.ym !== key ? ` (${Store.MONTHS[ymParse(x.r.ym).m - 1]})` : ''));
      if (!(await ask({ title: `לאשר ${names.length} דוחות?`, html: h(names.join(', ')), okText: 'אישור הכל', okClass: 'ok' }))) return;
      for (const x of list) await approve(x.e.id, true, ymParse(x.r.ym));
      toast('הדוחות אושרו'); render();
    };
    $('[data-act=import]').onclick = () => { IM.self = false; $('#impFile').click(); };
    $('[data-act=export]').onclick = () => exportManager(false);
    $('[data-act=payroll]').onclick = () => exportManager(true);
  }

  async function approve(empId, silent, ym = S.ym) {
    const r = await Store.getReport(empId, ym);
    r.status = 'approved'; r.approvedAt = new Date().toISOString(); r.approvedBy = S.settings.managerName || fullName(S.user);
    r.payYm = await payYmFor(ym);
    await Store.saveReport(r);
    if (!silent) toast(r.payYm !== r.ym ? `הדוח אושר וייכלל בתשלום של ${monthLabel(ymParse(r.payYm))}` : 'הדוח אושר');
  }

  async function openEmpDrawer(empId, ym = ym) {
    const e = S.employees.find((x) => x.id === empId);
    const r = await Store.getReport(empId, ym);
    const rate = Number(S.settings.ratePerKm) || 1.2;
    const km = sumKm(r);
    const trips = [...r.trips].sort((a, z) => a.date.localeCompare(z.date));
    const dlg = $('#empDlg');
    $('#empDlgBody').innerHTML = `
      <div class="dlg-h"><h3>${h(fullName(e))} · ${monthLabel(ym)}</h3>${chip(r.status)}<button class="icon-btn" data-x aria-label="סגירה">×</button></div>
      <div class="dlg-b">
        ${r.importedFrom ? `<div class="notice info"><div><b>נקלט מקובץ אקסל</b>${h(r.importedFrom)}</div></div>` : ''}
        ${r.status === 'approved' && r.payYm && r.payYm !== r.ym ? `<div class="notice info"><div><b>דיווח מאוחר</b>אושר אחרי שהדוח של ${monthLabel(ym)} נשלח לשכר, ולכן ייכלל בתשלום של ${monthLabel(ymParse(r.payYm))}.</div></div>` : ''}
        ${r.status === 'returned' && r.returnNote ? `<div class="notice bad"><div><b>הוחזר לתיקון</b>${h(r.returnNote)}</div></div>` : ''}
        <div class="kv"><div><small>נסיעות</small><b class="num">${trips.length}</b></div><div><small>סה"כ ק"מ</small><b class="num">${fmtKm(km)}</b></div><div><small>החזר ק"מ</small><b class="num">${fmtILS(km * rate)}</b></div></div>
        ${trips.length ? `<div class="card" style="overflow:auto;margin-bottom:16px"><table class="drawer-trips"><thead><tr><th>תאריך</th><th>פירוט</th><th>מוצא</th><th>יעד</th><th>ק"מ</th><th>הערות</th></tr></thead><tbody>
          ${trips.map((t) => `<tr><td class="num">${fmtDate(t.date)}</td><td>${h(t.desc)}</td><td>${h(t.origin.label)}</td><td>${[...(t.stops || []), t.dest].map((p) => h(p.label)).join(' - ')}</td><td class="num"><b>${fmtKm(t.km)}</b>${t.source === 'route' ? ' <span class="rt" title="חושב לפי מסלול">✓ מסלול</span>' : t.source === 'import' ? ' <span class="rt" title="נקלט מקובץ אקסל">מקובץ</span>' : ' <span class="rt">ידני</span>'}</td><td style="color:var(--muted)">${h(t.note || '')}</td></tr>`).join('')}
        </tbody></table></div>` : `<div class="empty"><b>אין נסיעות בחודש הזה</b></div>`}
        <div class="grid2">
          <label class="f"><span>הוצאות אחרות ברוטו (₪)</span><input type="number" min="0" step="0.01" id="dOther" value="${Number(r.otherExpenses) || ''}"></label>
          <label class="f"><span>הערות לדוח המרוכז</span><input id="dNotes" value="${h(r.managerNotes || '')}"></label>
        </div>
      </div>
      <div class="dlg-f">
        ${r.status === 'submitted' ? `<button class="btn ok" data-d="approve">אישור הדוח</button><button class="btn" data-d="return">החזרה לתיקון</button>` : ''}
        ${r.status === 'approved' ? `<button class="btn" data-d="unapprove">ביטול אישור</button>` : ''}
        <span class="spacer"></span>
        ${trips.length ? `<button class="btn ghost" data-d="xlsx">הורדת הגיליון</button>` : ''}
        <button class="btn ghost" data-d="edit">פרטי עובד</button>
      </div>`;
    const persist = async () => {
      r.otherExpenses = Number($('#dOther').value) || 0; r.managerNotes = $('#dNotes').value.trim();
      if (r.status === 'none' && (r.otherExpenses || r.managerNotes)) r.status = 'draft';
      await Store.saveReport(r);
    };
    $('#dOther').onchange = persist; $('#dNotes').onchange = persist;
    const close = () => { dlg.close(); render(); };
    $('[data-x]', dlg).onclick = close;
    const act = (k, fn) => { const b = $(`[data-d=${k}]`, dlg); if (b) b.onclick = fn; };
    act('approve', async () => { await persist(); await approve(empId, false, ym); close(); });
    act('return', async () => {
      const note = await ask({ title: `החזרה לתיקון: ${fullName(e)}`, input: { label: 'מה צריך לתקן? (העובד יראה את ההערה)' }, okText: 'החזרה' });
      if (note === false) return;
      r.status = 'returned'; r.returnNote = note || 'הדוח הוחזר לתיקון.'; await Store.saveReport(r); toast('הדוח הוחזר לעובד'); close();
    });
    act('unapprove', async () => { r.status = 'submitted'; delete r.approvedAt; delete r.payYm; await Store.saveReport(r); close(); });
    act('xlsx', async () => { await persist(); const f = await XlsxExport.employeeFile({ emp: e, report: r, settings: S.settings, ym: ym }); download(f.blob, f.name); });
    act('edit', () => { dlg.close(); openProfile(e, { asManager: true }); });
    dlg.showModal();
  }

  async function exportManager(send) {
    const { key, rows, late } = await managerData();
    const paidHere = (x) => x.r.status === 'approved' && paidIn(x.r) === key;
    const notApproved = rows.filter((x) => x.r.status !== 'approved');
    const latePending = late.filter((x) => x.r.status === 'submitted');
    const lateIn = late.filter(paidHere);
    const approvedN = rows.filter(paidHere).length + lateIn.length;
    if (!approvedN) return ask({ title: 'אין עדיין דוחות מאושרים', html: 'הדוח המרוכז כולל רק דוחות שאושרו. אשרו לפחות דוח אחד ונסו שוב.', okText: 'הבנתי' });
    if (notApproved.length || latePending.length) {
      const list = [...notApproved.map((x) => `${h(fullName(x.e))} (${STATUS[x.r.status]})`), ...latePending.map((x) => `${h(fullName(x.e))} (דוח ${monthLabel(ymParse(x.r.ym))}, ממתין לאישור)`)].join('<br>');
      const ok = await ask({ title: `${notApproved.length + latePending.length} דוחות עדיין לא אושרו`, html: `הם לא ייכנסו לתשלום הזה:<br><br>${list}`, okText: 'להמשיך בכל זאת' });
      if (!ok) return;
    }
    // אל: מייל השכר הקבוע ונמענים נוספים לבחירה. העתק: תמיד למנהל ששולח
    const splitMails = (v) => String(v || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    let payroll = splitMails(S.settings.payrollEmail)[0] || '', to = [], cc = [];
    if (send) {
      const fileLine = `הקובץ יכלול גיליון ריכוז ו-${approvedN} גיליונות נסיעות מלאים, באותה תבנית שהשכר מקבל היום.${lateIn.length ? `<br>מתוכם ${lateIn.length} דיווחים על חודשים קודמים, בגיליון נפרד לכל חודש.` : ''}`;
      if (!payroll) {
        const v = await ask({ title: 'שליחה לשכר', html: fileLine, input: { label: 'כתובת המייל של השכר', value: '', rows: 1 }, okText: 'המשך' });
        if (v === false) return;
        payroll = splitMails(v)[0] || '';
        if (!payroll) return ask({ title: 'חסרה כתובת', html: 'צריך מייל של השכר כדי לשלוח. אפשר גם לקבוע אותו בלשונית ההגדרות.', okText: 'הבנתי' });
        await Store.saveSettings({ payrollEmail: payroll }); S.settings.payrollEmail = payroll;
      }
      const me = (S.user.email || '').toLowerCase();
      const extra = await ask({ title: 'שליחה לשכר', html: `${fileLine}<br><br>אל: <b dir="ltr">${h(payroll)}</b>${me ? `<br>העתק אליך: <b dir="ltr">${h(me)}</b>` : ''}`, input: { label: 'נמענים נוספים (לא חובה; כמה כתובות מפרידים בפסיק)', value: S.settings.payrollExtra || '', rows: 1 }, okText: 'הפקה ושליחה' });
      if (extra === false) return;
      const extras = splitMails(extra).filter((x) => x !== payroll && x !== me);
      if (extras.join(', ') !== (S.settings.payrollExtra || '')) { await Store.saveSettings({ payrollExtra: extras.join(', ') }); S.settings.payrollExtra = extras.join(', '); }
      to = [payroll, ...extras]; cc = me ? [me] : [];
    }
    const f = await XlsxExport.managerFile({
      employees: S.employees, reports: rows.map((x) => x.r).filter((r) => r.empId), late: lateIn.map((x) => x.r),
      settings: S.settings, ym: S.ym, statusLabel: (st) => (st === 'none' ? 'לא הוגש' : STATUS[st]),
    });
    if (!send) { download(f.blob, f.name); toast('הדוח ירד למחשב'); return; }
    const total = [...rows.filter(paidHere), ...lateIn].reduce((s, x) => s + x.money, 0);
    const subject = `דוח נסיעות ${S.settings.domain || ''} ${monthLabel(S.ym)}`;
    const text = `שלום,\n\nמצורף דוח הנסיעות המרוכז של ${S.settings.domain || 'התחום'} לחודש ${monthLabel(S.ym)}.\n${approvedN} דוחות, סה"כ לתשלום ${fmtILS(total)}.${lateIn.length ? `\nכולל ${lateIn.length} דיווחים על חודשים קודמים, בגיליונות נפרדים.` : ''}\n\nתודה,\n${S.settings.managerName || fullName(S.user)}`;
    const file = new File([f.blob], f.name, { type: f.blob.type });
    let shared = false;
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file], title: subject, text }); shared = true; } catch (e) { /* cancelled */ }
    }
    if (!shared) {
      download(f.blob, f.name);
      setTimeout(() => { location.href = `mailto:${to.map(encodeURIComponent).join(',')}?${cc.length ? `cc=${cc.map(encodeURIComponent).join(',')}&` : ''}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`; }, 400);
      await ask({ title: 'נשאר צעד אחד', html: `הקובץ <b>${h(f.name)}</b> ירד למחשב, ונפתחה טיוטת מייל אל <span dir="ltr">${h(to.join(', '))}</span>${cc.length ? `, עם העתק אליך` : ''}.<br>נשאר רק לצרף את הקובץ ולשלוח.`, okText: 'סגירה' });
    }
    await Store.saveMonthMeta(S.ym, { sentAt: new Date().toISOString(), sentTo: to.join(', ') });
    render();
  }

  /* ======================= קליטת טופס אקסל מעובד ======================= */
  const ABBR = { 'כפס': 'כפר סבא', 'תא': 'תל אביב', 'ים': 'ירושלים', 'ירושלם': 'ירושלים', 'רג': 'רמת גן', 'בש': 'באר שבע', 'פת': 'פתח תקווה', 'ראשלצ': 'ראשון לציון', 'רשלצ': 'ראשון לציון', 'הוד השרון': 'הוד השרון', 'קש': 'קריית שמונה', 'גבעת חן': 'גבעת ח"ן' };
  const IM = { queue: [], cur: null, token: 0 };
  const geoCache = new Map();

  function setupImport() {
    const input = $('#impFile');
    input.addEventListener('change', () => { const fs = [...input.files]; input.value = ''; if (fs.length) startImport(fs); });
    // גרירת קבצים ללוח המנהל
    const view = $('#view');
    const canDrop = () => S.view === 'manager' || S.view === 'mine';
    view.addEventListener('dragover', (e) => { if (!canDrop() || !e.dataTransfer.types.includes('Files')) return; e.preventDefault(); view.classList.add('drop'); });
    view.addEventListener('dragleave', (e) => { if (!view.contains(e.relatedTarget)) view.classList.remove('drop'); });
    view.addEventListener('drop', (e) => {
      view.classList.remove('drop');
      if (!canDrop()) return;
      e.preventDefault();
      IM.self = S.view === 'mine';
      const fs = [...e.dataTransfer.files]; if (fs.length) startImport(fs);
    });
    $('#impDlg').addEventListener('close', () => { IM.token++; });
  }

  async function startImport(files) {
    IM.queue = files; IM.total = files.length; IM.done = [];
    nextImport();
  }

  async function nextImport() {
    const file = IM.queue.shift();
    if (!file) {
      $('#impDlg').open && $('#impDlg').close();
      if (IM.done.length) { await reloadBase(); render(); toast(IM.self ? 'הנסיעות נקלטו מהקובץ' : IM.done.length === 1 ? `הדוח של ${IM.done[0]} נקלט` : `נקלטו ${IM.done.length} דוחות`); }
      return;
    }
    const idx = IM.total - IM.queue.length;
    let p;
    try { p = await XlsxImport.parse(file); } catch (err) {
      await ask({ title: `אי אפשר לקלוט את ${file.name}`, html: h(err.message), okText: IM.queue.length ? 'לקובץ הבא' : 'סגירה' });
      return nextImport();
    }
    const emp = IM.self ? S.user : XlsxImport.matchEmployee(S.employees, p.name, p.fileName);
    const byDates = {};
    p.trips.forEach((t) => { if (t.date) byDates[t.date.slice(0, 7)] = (byDates[t.date.slice(0, 7)] || 0) + 1; });
    const top = Object.keys(byDates).sort((a, z) => byDates[z] - byDates[a])[0];
    p.datesYm = top ? ymParse(top) : null;
    const ym = p.datesYm || p.ym || defaultYm();
    IM.cur = { p, idx, empId: emp ? emp.id : (p.name ? 'new' : ''), ym: { ...ym }, old: ymCmp(ym, defaultYm()) < 0, mode: 'replace', approveNow: false, checks: {} };
    p.trips.forEach((t) => { t.warn = t.warn.filter((w) => w !== 'התאריך לא בחודש הדיווח'); if (t.date && t.date.slice(0, 7) !== Store.ymKey(ym)) t.warn.push('התאריך לא בחודש הדיווח'); });
    drawImport();
    if (!$('#impDlg').open) $('#impDlg').showModal();
    checkImportRoutes();
  }

  async function drawImport() {
    const c = IM.cur, p = c.p;
    const groups = {};
    p.trips.filter((t) => t.include && t.date).forEach((t) => { (groups[t.date.slice(0, 7)] = groups[t.date.slice(0, 7)] || []).push(t); });
    const months = Object.keys(groups).sort();
    const multi = months.length > 1;
    if (c.split === undefined) c.split = multi;
    const split = multi && c.split;
    c.splitNow = split; c.groups = groups;
    // נשארו מסומנות נסיעות מחודש אחד בלבד: הדוח הולך לחודש הזה, אלא אם נבחר חודש ידנית
    if (months.length === 1 && !c.monthTouched) { c.ym = ymParse(months[0]); c.old = ymCmp(c.ym, defaultYm()) < 0; }
    p.trips.forEach((t) => {
      t.warn = t.warn.filter((w) => w !== 'התאריך לא בחודש הדיווח');
      if (!split && t.date && t.date.slice(0, 7) !== Store.ymKey(c.ym)) t.warn.push('התאריך לא בחודש הדיווח');
    });
    const included = p.trips.filter((t) => t.include);
    const sum = included.reduce((s, t) => s + (Number(t.km) || 0), 0);
    const warnN = p.trips.filter((t) => t.warn.length).length;
    const PAY = defaultYm();
    const known = c.empId && c.empId !== 'new';
    const targets = split ? months.map(ymParse) : [c.ym];
    const reps = await Promise.all(targets.map((ym) => (known ? Store.getReport(c.empId, ym) : null)));
    const existing = split ? null : reps[0];
    const inRange = (ym) => ymCmp(ym, ymAdd(PAY, -LATE_MONTHS)) >= 0 && ymCmp(ym, ymAdd(PAY, 1)) <= 0;
    const badRange = IM.self ? targets.filter((ym) => !inRange(ym)) : [];
    const lockedM = IM.self ? targets.filter((ym, i) => reps[i] && reps[i].status === 'approved') : [];
    const outOfRange = badRange.length > 0, locked = lockedM.length > 0;
    const otherName = IM.self && p.name && !XlsxImport.matchEmployee([S.user], p.name, '') ? p.name : '';
    const payTo = await Promise.all(targets.map((ym) => payYmFor(ym)));
    const lateIdx = targets.map((ym, i) => (payTo[i] !== Store.ymKey(ym) ? i : -1)).filter((i) => i >= 0);
    const lateNote = IM.self && !outOfRange && lateIdx.length > 0;
    c.blocked = outOfRange || locked;
    const withTrips = targets.map((ym, i) => ({ ym, r: reps[i] })).filter((x) => x.r && x.r.trips.length);
    const hasExisting = withTrips.length > 0;
    const whose = IM.self ? 'בדוח שלך כבר יש' : `ל${h(fullName(S.employees.find((e) => e.id === c.empId) || {}))} כבר יש`;
    const existTitle = !hasExisting ? '' : split
      ? `${IM.self ? 'בדוחות שלך כבר יש' : `ל${h(fullName(S.employees.find((e) => e.id === c.empId) || {}))} כבר יש`} נסיעות ב${withTrips.map((x) => `${Store.MONTHS[x.ym.m - 1]} (${x.r.trips.length}, ${STATUS[x.r.status]})`).join(', ')}`
      : `${whose} ${existing.trips.length} נסיעות ב${monthLabel(c.ym)} (${STATUS[existing.status]})`;
    const nameNew = p.name ? `עובד חדש: ${p.name}` : 'עובד חדש';
    const back = IM.self ? LATE_MONTHS : 12;
    const pastOpts = Array.from({ length: back }, (_, i) => ymAdd(PAY, -(i + 1)));
    if (c.old && !pastOpts.some((x) => ymCmp(x, c.ym) === 0)) pastOpts.push({ ...c.ym });
    const mgrLate = !IM.self && lateIdx.length > 0;
    const fileMulti = new Set(p.trips.filter((t) => t.date).map((t) => t.date.slice(0, 7))).size > 1;
    const srcBits = [p.ym ? `בכותרת הטופס: ${monthLabel(p.ym)}` : 'בכותרת הטופס לא כתוב חודש', p.datesYm && !fileMulti ? `לפי התאריכים: ${monthLabel(p.datesYm)}` : ''].filter(Boolean);
    const srcDiff = !fileMulti && p.ym && p.datesYm && ymCmp(p.ym, p.datesYm) !== 0;
    const totalOk = p.fileTotal == null || Math.round(p.fileTotal) === Math.round(p.sum);

    $('#impBody').innerHTML = `
      <div class="dlg-h"><h3>קליטת טופס${IM.total > 1 ? ` (${c.idx} מתוך ${IM.total})` : ''}</h3><button class="icon-btn" data-x aria-label="סגירה">×</button></div>
      <div class="dlg-b">
        <div class="imp-file"><span class="xl">xlsx</span><div><b>${h(p.fileName)}</b><small>${p.trips.length} שורות בטבלה${p.fileTotal != null ? ` · סה"כ בקובץ: ${fmtKm(p.fileTotal)} ק"מ` : ''}</small></div></div>
        ${!totalOk ? `<div class="notice bad"><div><b>הסכום בקובץ לא תואם לשורות</b>בשורת הסיכום כתוב ${fmtKm(p.fileTotal)} ק"מ, אבל השורות מסתכמות ב-${fmtKm(p.sum)}. כנראה הנוסחה בקובץ לא כוללת את כל השורות. נקלט הסכום של השורות.</div></div>` : ''}
        ${warnN ? `<div class="notice warn"><div><b>${warnN === 1 ? 'שורה אחת דורשת' : `${warnN} שורות דורשות`} בדיקה</b>השורות מסומנות בטבלה. אפשר לתקן תאריך וק"מ ישירות כאן.</div></div>` : ''}
        ${otherName ? `<div class="notice warn"><div><b>בטופס כתוב שם אחר: ${h(otherName)}</b>הנסיעות ייקלטו לדוח שלך. אם זה טופס של מישהו אחר, כדאי לבטל.</div></div>` : ''}
        ${outOfRange ? `<div class="notice bad"><div><b>אי אפשר לדווח כאן על ${badRange.map(monthLabel).join(', ')}</b>אפשר לדווח עד ${LATE_MONTHS} חודשים אחורה. על חודש מוקדם יותר צריך לפנות למנהל, או להוריד את הסימון מהשורות האלה.</div></div>` : ''}
        ${locked ? `<div class="notice bad"><div><b>הדוח של ${lockedM.map(monthLabel).join(', ')} כבר אושר</b>אי אפשר לשנות אותו. אם חסרות נסיעות, כדאי לפנות למנהל, או להוריד את הסימון מהשורות האלה.</div></div>` : ''}
        ${lateNote ? `<div class="notice info"><div><b>דיווח על ${lateIdx.length > 1 ? 'חודשים שעברו' : 'חודש שעבר'}</b>הנסיעות של ${lateIdx.map((i) => Store.MONTHS[targets[i].m - 1]).join(', ')} ייכללו בתשלום עם הדוח של ${monthLabel(ymParse(payTo[lateIdx[0]]))}.</div></div>` : ''}
        <div class="grid2">
          ${IM.self ? `<div class="f"><span>הדוח של</span><div class="static">${h(fullName(S.user))}</div></div>` : `<label class="f"><span>עובד${p.name ? ` <small class="muted">(בטופס: ${h(p.name)})</small>` : ''}</span>
            <select id="impEmp">
              ${c.empId ? '' : '<option value="" selected>בחרו עובד</option>'}
              ${S.employees.map((e) => `<option value="${e.id}" ${e.id === c.empId ? 'selected' : ''}>${h(fullName(e))}</option>`).join('')}
              <option value="new" ${c.empId === 'new' ? 'selected' : ''}>${h(nameNew)}</option>
            </select></label>`}
        </div>
        <fieldset class="imp-month">
          <legend>${multi ? `בטופס יש נסיעות מ-${months.length} חודשים` : 'על איזה חודש הטופס?'}</legend>
          ${multi ? `<label class="radio"><input type="radio" name="impSplit" value="1" ${split ? 'checked' : ''}> <span>לפצל לפי חודשים, דוח נפרד לכל חודש: <b>${months.map((k) => `${monthLabel(ymParse(k))} (${groups[k].length})`).join(' · ')}</b></span></label>
          <label class="radio"><input type="radio" name="impSplit" value="0" ${split ? '' : 'checked'}> הכל לדוח של חודש אחד</label>` : ''}
          ${split ? '' : `<div class="${multi ? 'sub' : ''}">
          <label class="radio"><input type="radio" name="impOld" value="0" ${c.old ? '' : 'checked'}> החודש הנוכחי, ${monthLabel(PAY)}</label>
          <label class="radio"><input type="radio" name="impOld" value="1" ${c.old ? 'checked' : ''}> טופס ישן, של חודש קודם:
            <select id="impPast" ${c.old ? '' : 'disabled'}>${pastOpts.map((x) => `<option value="${Store.ymKey(x)}" ${c.old && ymCmp(x, c.ym) === 0 ? 'selected' : ''}>${monthLabel(x)}</option>`).join('')}</select></label></div>`}
          <small class="${srcDiff ? 'w' : 'muted'}">${srcBits.join(' · ')}${srcDiff && !multi ? '. כנראה הטופס הועתק מחודש אחר בלי לעדכן את הכותרת' : ''}</small>
        </fieldset>
        ${mgrLate ? `<div class="notice info"><div><b>${lateIdx.length > 1 ? 'דיווחים על חודשים קודמים' : `דיווח על ${monthLabel(targets[lateIdx[0]])}`}</b>אחרי האישור ${lateIdx.length > 1 ? 'הם ייכללו' : 'הוא ייכלל'} בתשלום של ${monthLabel(ymParse(payTo[lateIdx[0]]))}, בגיליון נפרד ${lateIdx.length > 1 ? 'לכל חודש' : 'עם החודש המקורי'}. ${lateIdx.length > 1 ? 'הם יופיעו' : 'הוא יופיע'} בלוח המנהל תחת "דיווחים על חודשים קודמים".</div></div>` : ''}
        ${hasExisting && !locked ? `<div class="notice info"><div><b>${existTitle}</b>
          <label class="radio"><input type="radio" name="impMode" value="replace" ${c.mode === 'replace' ? 'checked' : ''}> להחליף אותן בנסיעות מהקובץ</label>
          <label class="radio"><input type="radio" name="impMode" value="append" ${c.mode === 'append' ? 'checked' : ''}> להוסיף את הנסיעות מהקובץ לקיימות</label></div></div>` : ''}
        <div class="card imp-table"><table>
          <thead><tr><th></th><th>תאריך</th><th>נסיעה</th><th>ק"מ</th><th title="מרחק הלוך וחזור לפי המפה, לבדיקה">לפי המפה</th></tr></thead>
          <tbody>${p.trips.map((t, i) => `<tr data-i="${i}" class="${t.warn.length ? 'warn' : ''} ${t.include ? '' : 'off'}">
            <td><input type="checkbox" data-inc ${t.include ? 'checked' : ''} aria-label="לכלול את השורה"></td>
            <td><input type="date" data-date value="${t.date}"></td>
            <td><b class="d">${h(t.desc) || '<span class="muted">בלי פירוט</span>'}</b><div class="route">${[t.origin || '?', ...t.stops, t.dest || '?'].map(h).join(' ← ')}</div>${t.warn.length ? `<div class="w">${t.warn.map(h).join(' · ')}</div>` : ''}${t.note ? `<div class="muted" style="font-size:12px">${h(t.note)}</div>` : ''}</td>
            <td><input type="number" min="0" step="1" data-km value="${t.km ?? ''}" class="num"></td>
            <td class="chk" data-chk>${chkCell(c.checks[i], t)}</td>
          </tr>`).join('')}</tbody></table></div>
        <div class="imp-sum"><span>${included.length} נסיעות ייקלטו</span><b class="num">${fmtKm(sum)} ק"מ · ${fmtILS(sum * (Number(S.settings.ratePerKm) || 1.2))}</b></div>
        <label class="toggle"><input type="checkbox" id="impApprove" ${c.approveNow ? 'checked' : ''}> ${IM.self ? 'לשלוח לאישור המנהל כבר עכשיו (אחרת הנסיעות יישמרו כטיוטה, ואפשר לבדוק ולשלוח אחר כך)' : 'לאשר את הדוח כבר עכשיו (אחרת הוא ייכנס לרשימה כממתין לאישור)'}</label>
      </div>
      <div class="dlg-f">
        <button class="btn primary" data-imp="save" ${c.blocked ? 'disabled' : ''}>${IM.self ? 'קליטת הנסיעות' : 'קליטת הדוח'}</button>
        ${IM.queue.length ? '<button class="btn" data-imp="skip">דילוג לקובץ הבא</button>' : ''}
        <span class="spacer"></span><button class="btn ghost" data-imp="cancel">ביטול</button>
      </div>`;

    const dlg = $('#impDlg');
    $('[data-x]', dlg).onclick = () => dlg.close();
    $('[data-imp=cancel]', dlg).onclick = () => { IM.queue = []; dlg.close(); if (IM.done.length) { reloadBase().then(render); } };
    const skip = $('[data-imp=skip]', dlg); if (skip) skip.onclick = () => nextImport();
    if ($('#impEmp')) $('#impEmp').onchange = (e) => { c.empId = e.target.value; c.mode = 'replace'; drawImport(); };
    const remonth = () => p.trips.forEach((t) => {
      t.warn = t.warn.filter((w) => w !== 'התאריך לא בחודש הדיווח');
      if (t.date && t.date.slice(0, 7) !== Store.ymKey(c.ym)) t.warn.push('התאריך לא בחודש הדיווח');
    });
    $$('[name=impSplit]', dlg).forEach((r) => r.onchange = () => { c.split = r.value === '1'; c.mode = 'replace'; drawImport(); });
    $$('[name=impOld]', dlg).forEach((r) => r.onchange = () => {
      c.old = r.value === '1'; c.monthTouched = true;
      c.ym = c.old ? ymParse($('#impPast').value) : defaultYm();
      c.mode = 'replace'; remonth(); drawImport();
    });
    if ($('#impPast')) $('#impPast').onchange = (e) => { c.monthTouched = true; c.ym = ymParse(e.target.value); c.mode = 'replace'; remonth(); drawImport(); };
    $$('[name=impMode]', dlg).forEach((r) => r.onchange = () => { c.mode = r.value; });
    $('#impApprove').onchange = (e) => { c.approveNow = e.target.checked; };
    $$('.imp-table tr[data-i]', dlg).forEach((tr) => {
      const t = p.trips[+tr.dataset.i];
      $('[data-inc]', tr).onchange = (e) => { t.include = e.target.checked; drawImport(); };
      $('[data-date]', tr).onchange = (e) => {
        t.date = e.target.value;
        t.warn = t.warn.filter((w) => !/תאריך|הפוכים/.test(w));
        if (!t.date) t.warn.push('חסר תאריך');
        else if (t.date.slice(0, 7) !== Store.ymKey(c.ym)) t.warn.push('התאריך לא בחודש הדיווח');
        drawImport();
      };
      $('[data-km]', tr).onchange = (e) => {
        const v = Number(e.target.value);
        t.km = v > 0 ? Math.round(v) : null;
        t.warn = t.warn.filter((w) => !/ק"מ/.test(w));
        if (!t.km) { t.warn.push('חסר מספר ק"מ'); t.include = false; }
        drawImport();
      };
    });
    $('[data-imp=save]', dlg).onclick = saveImport;
  }

  function chkCell(ck, t) {
    if (!ck) return '<span class="muted">…</span>';
    if (ck === 'na') return '<span class="muted" title="המקום לא זוהה במפה">–</span>';
    const gap = (Number(t.km) || 0) - ck;
    const far = Math.abs(gap) > Math.max(12, ck * 0.2);
    return far
      ? `<span class="gap" title="פער של ${fmtKm(Math.abs(gap))} ק"מ ממה שדווח">${fmtKm(ck)} <small>(${gap > 0 ? '+' : '−'}${fmtKm(Math.abs(gap))})</small></span>`
      : `<span class="okc" title="תואם בערך למה שדווח">✓ ${fmtKm(ck)}</span>`;
  }

  async function geo(label) {
    const key = label.replace(/["'״׳]/g, '').trim();
    if (!key) return null;
    if (geoCache.has(key)) return geoCache.get(key);
    const pr = (async () => {
      const emp = S.employees.find((e) => e.home && e.home.label && e.home.label.replace(/["'״׳]/g, '').trim() === key);
      if (emp && emp.home.lat) return emp.home;
      const OFFICE_WORDS = ['חותם', 'משרד', 'משרדים', 'המשרד', 'המשרדים', 'משרדי חותם'];
      const office = (S.settings.offices || []).find((o) => OFFICE_WORDS.includes(key) || o.label.includes(key));
      if (office) return office;
      const q = ABBR[key] || key;
      return Routing.geocode(q).catch(() => null);
    })();
    geoCache.set(key, pr);
    return pr;
  }

  /* בודק כל שורה מול המפה: מרחק הלוך וחזור דרך כל הנקודות. לא משנה את מה שדווח, רק מסמן פערים */
  async function checkImportRoutes() {
    const tok = IM.token, c = IM.cur;
    const pairs = new Map();
    for (let i = 0; i < c.p.trips.length; i++) {
      if (tok !== IM.token || c !== IM.cur) return;
      const t = c.p.trips[i];
      const names = [t.origin, ...t.stops, t.dest];
      const key = names.join('|');
      let km = pairs.get(key);
      if (km === undefined) {
        const pts = await Promise.all(names.map(geo));
        if (pts.some((x) => !x || x.lat == null)) km = 'na';
        else {
          try { km = Math.round((await Routing.routeVia([...pts, pts[0]])).totalKm); } catch (e) { km = 'na'; }
          t._pts = pts;
        }
        pairs.set(key, km);
      }
      c.checks[i] = km;
      if (tok !== IM.token || c !== IM.cur) return;
      const cell = $(`.imp-table tr[data-i="${i}"] [data-chk]`);
      if (cell) cell.innerHTML = chkCell(km, t);
    }
  }

  async function saveImport() {
    const c = IM.cur, p = c.p;
    if (c.blocked) return;
    if (!c.empId) { toast('בחרו לאיזה עובד שייך הטופס'); $('#impEmp').focus(); return; }
    const trips = p.trips.filter((t) => t.include);
    if (!trips.length) { toast('לא נבחרה אף נסיעה'); return; }
    const bad = trips.find((t) => !t.date || !(t.km > 0));
    if (bad) { toast('יש שורה מסומנת בלי תאריך או בלי ק"מ'); return; }
    let empId = c.empId;
    if (empId === 'new') {
      const [first, ...rest] = (p.name || 'עובד חדש').split(' ');
      const e = await Store.saveEmployee({ firstName: first, lastName: rest.join(' '), empNo: '', title: p.role || S.settings.domain || '', department: p.dept || '', home: null, favorites: [] });
      empId = e.id; await reloadBase();
    }
    const emp = S.employees.find((e) => e.id === empId);
    const parts = c.splitNow ? Object.entries(c.groups).map(([k, list]) => [ymParse(k), list]) : [[c.ym, trips]];
    for (const [ym, list] of parts) { await saveImportMonth(emp, ym, list); IM.done.push(fullName(emp)); }
    S.ym = c.splitNow ? defaultYm() : { ...c.ym };
    nextImport();
  }

  async function saveImportMonth(emp, ym, trips) {
    const c = IM.cur, p = c.p;
    const r = await Store.getReport(emp.id, ym);
    const place = (label) => ({ label });
    const newTrips = trips.map((t) => ({
      id: Store.uid(), date: t.date, desc: t.desc,
      origin: { label: t.origin || (emp.home && emp.home.label) || '' },
      dest: place(t.dest), stops: t.stops.map(place),
      roundTrip: true, km: t.km, note: t.note, source: 'import',
    }));
    r.trips = c.mode === 'append' ? [...r.trips, ...newTrips] : newTrips;
    const now = new Date().toISOString();
    r.submittedAt = now; r.importedFrom = p.fileName; delete r.returnNote;
    if (IM.self) { r.status = c.approveNow ? 'submitted' : 'draft'; if (!c.approveNow) delete r.submittedAt; }
    else if (c.approveNow) { r.status = 'approved'; r.approvedAt = now; r.approvedBy = S.settings.managerName || fullName(S.user); r.payYm = await payYmFor(ym); }
    else { r.status = 'submitted'; delete r.approvedAt; delete r.payYm; }
    await Store.saveReport(r);
  }

  /* ======================= הגדרות ======================= */
  async function renderSettings() {
    const codeOn = Store.LIVE && await Store.codeReady();
    const s = S.settings;
    $('#view').innerHTML = `
      ${monthBar()}
      <div class="settings-grid">
        <form class="card" id="setForm">
          <h2>הגדרות הדוח</h2>
          <div class="grid2">
            <label class="f"><span>תעריף החזר לק"מ (₪)</span><input name="ratePerKm" type="number" step="0.01" min="0" value="${h(s.ratePerKm)}"></label>
            <label class="f"><span>מנהל מאשר</span><input name="managerName" value="${h(s.managerName)}"></label>
            <label class="f"><span>שם התחום (שורת הכותרת בדוח)</span><input name="domain" value="${h(s.domain)}"></label>
            <label class="f"><span>שם גיליון הריכוז</span><input name="division" value="${h(s.division)}"></label>
            <label class="f"><span>אגף</span><input name="agaf" value="${h(s.agaf || '')}"></label>
            <label class="f"><span>מחלקה</span><input name="department" value="${h(s.department)}"></label>
            <label class="f"><span>תקציב מחלקתי מאושר (₪)</span><input name="budget" type="number" min="0" value="${h(s.budget ?? '')}"></label>
            <label class="f"><span>מייל השכר</span><input name="payrollEmail" type="email" dir="ltr" value="${h(s.payrollEmail)}"></label>
            <label class="f"><span>נמענים נוספים לדוח (לא חובה)</span><input name="payrollExtra" dir="ltr" placeholder="כמה כתובות, מופרדות בפסיק" value="${h(s.payrollExtra || '')}"></label>
          </div>
          <button class="btn primary">שמירה</button>
        </form>
        <div class="card">
          <div class="row" style="margin-bottom:8px"><h2 style="margin:0">עובדים בתחום</h2><span class="spacer"></span><button class="btn sm" id="addEmp">＋ עובד</button></div>
          ${S.employees.map((e) => `<div class="emp-row"><div class="n"><b>${h(fullName(e))}</b>${e.isManager ? ' <span class="chip s-approved" style="font-size:11px">מנהל</span>' : ''}<br><small>${e.empNo ? 'מס׳ ' + h(e.empNo) : 'חסר מספר עובד'} · ${e.home ? h(e.home.label) : 'אין כתובת מוצא'}</small></div><button class="btn sm" data-emp-edit="${e.id}">עריכה</button></div>`).join('')}
        </div>
        <div class="card">
          <h2>יעדים קבועים</h2>
          <p class="hint" style="margin-top:-6px">מופיעים כקיצור דרך לכל העובדים, למשל משרדי חותם.</p>
          ${s.offices.map((o, i) => `<div class="emp-row"><div class="n">${h(o.label)}</div><button class="btn sm ghost" data-off-del="${i}">הסרה</button></div>`).join('')}
          <div class="f ac" data-ac="office" style="margin-top:12px"><span>הוספת יעד</span><input autocomplete="off" placeholder="חיפוש כתובת"><div class="ac-list"></div></div>
        </div>
        ${Store.LIVE ? `<div class="card join-card">
          <h2>הצטרפות העובדים</h2>
          <p class="hint" style="margin-top:-6px">${codeOn ? 'כל עובד נכנס עם המייל שלו בחותם וקוד חד-פעמי שנשלח אליו. הקוד האישי שכאן נחוץ רק למי שמעדיף סיסמה.' : 'כל עובד נכנס בפעם הראשונה עם המייל והקוד שלו, ובוחר סיסמה. הקוד משמש גם אם שכחו סיסמה, ולכן שולחים אותו רק לעובד עצמו.'}</p>
          ${S.employees.map((e) => `<div class="emp-row"><div class="n"><b>${h(fullName(e))}</b><br><small>${e.joined ? '<span class="ok-t">הצטרף</span>' : 'עוד לא הצטרף'} · קוד <code dir="ltr">${h(e.inviteCode || '')}</code></small></div>${e.id === S.user.id ? '' : `<button class="btn sm" data-invite="${e.id}">העתקת הודעה</button>`}</div>`).join('')}
        </div>` : `<div class="card">
          <h2>מצב הדגמה</h2>
          <p class="hint">כרגע הנתונים נשמרים רק בדפדפן הזה. בגרסה החיה הם יישמרו בשרת, וכל עובד ייכנס עם המייל שלו.</p>
          <button class="btn danger" id="resetDemo">איפוס נתוני ההדגמה</button>
        </div>`}
      </div>`;
    $('#setForm').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = ev.target; const o = {};
      ['ratePerKm', 'managerName', 'domain', 'division', 'agaf', 'department', 'payrollEmail', 'payrollExtra'].forEach((k) => { o[k] = f[k].value.trim(); });
      o.ratePerKm = Number(o.ratePerKm) || 1.2; o.budget = f.budget.value ? Number(f.budget.value) : null;
      await Store.saveSettings(o); await reloadBase(); toast('ההגדרות נשמרו');
    };
    $('#addEmp').onclick = () => openProfile(null, { asManager: true });
    $$('[data-emp-edit]').forEach((b) => b.onclick = () => openProfile(S.employees.find((e) => e.id === b.dataset.empEdit), { asManager: true }));
    $$('[data-off-del]').forEach((b) => b.onclick = async () => { s.offices.splice(+b.dataset.offDel, 1); await Store.saveSettings({ offices: s.offices }); await reloadBase(); render(); });
    attachAC($('[data-ac=office]'), async (p, typing) => { if (typing || !p.lat) return; s.offices.push(p); await Store.saveSettings({ offices: s.offices }); await reloadBase(); render(); });
    $$('[data-invite]').forEach((b) => b.onclick = async () => {
      const e = S.employees.find((x) => x.id === b.dataset.invite);
      const url = location.origin + location.pathname;
      const text = codeOn
        ? `היי ${e.firstName},\nמעכשיו מדווחים על נסיעות באפליקציה: ${url}\nמקלידים את המייל שלך בחותם (${e.email}), מקבלים אליו קוד בן 6 ספרות, ומקלידים אותו במסך הכניסה. אין צורך בסיסמה.\n${S.user.firstName}`
        : `היי ${e.firstName},\nמעכשיו מדווחים על נסיעות באפליקציה: ${url}\nבכניסה הראשונה בוחרים "הצטרפות עם קוד מהמנהל", מקלידים את המייל שלך בחותם (${e.email}) ואת הקוד האישי, ובוחרים סיסמה.\nהקוד האישי שלך:\n${e.inviteCode}\nאת הקוד כדאי לשמור, הוא עוזר גם אם שוכחים את הסיסמה.\n${S.user.firstName}`;
      try { await navigator.clipboard.writeText(text); toast(`ההודעה ל${e.firstName} הועתקה`); }
      catch (x) { await ask({ title: `הודעה ל${e.firstName}`, html: `<div style="white-space:pre-wrap;user-select:all">${h(text)}</div>`, okText: 'סגירה' }); }
    });
    if ($('#resetDemo')) $('#resetDemo').onclick = async () => {
      if (!(await ask({ title: 'לאפס את ההדגמה?', html: 'כל מה שהוזן בדפדפן הזה יימחק ויוחלף בנתוני הדוגמה.', okText: 'איפוס', okClass: 'danger' }))) return;
      await Store.reset(); localStorage.removeItem('hotam-trips-who'); location.reload();
    };
  }

  window.addEventListener('unhandledrejection', (ev) => {
    const m = ev.reason && ev.reason.message;
    if (m) toast(m);
  });
  boot();
})();
