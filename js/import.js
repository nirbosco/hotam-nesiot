/* קריאת טופס נסיעות שעובד שלח באקסל (התבנית "דיווח ק"מ רכב פרטי בתפקיד").
   הטפסים ממולאים ידנית ולכן לא אחידים: תאריך כטקסט ("3.5.26"), כמספר עשרוני (3.5),
   כתאריך אמיתי, ולפעמים בפורמט אמריקאי. מספר השורות משתנה, ושורת הסיכום זזה. */
(function () {
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const MONTH_ALIASES = { 'מרס': 3, 'אפר': 4, 'ספט': 9, 'אוק': 10, 'נוב': 11, 'דצמ': 12, 'ינו': 1, 'פבר': 2 };
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const validDay = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();

  /* ערך תא ב-ExcelJS יכול להיות נוסחה, טקסט עשיר, קישור או תאריך. מחזירים ערך פשוט. */
  function plain(v) {
    if (v == null) return null;
    if (v instanceof Date) return v;
    if (typeof v === 'object') {
      if ('result' in v) return plain(v.result);
      if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
      if ('text' in v) return plain(v.text);
      if ('error' in v) return null;
      return null;
    }
    return v;
  }
  const text = (v) => { const p = plain(v); if (p == null) return ''; if (p instanceof Date) return ''; return String(p).replace(/\s+/g, ' ').trim(); };
  const norm = (s) => String(s || '').replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim();

  function monthFromText(s) {
    const t = norm(s);
    if (!t) return null;
    const n = Number(t); if (n >= 1 && n <= 12) return n;
    const i = MONTHS.findIndex((m) => t.includes(m)); if (i >= 0) return i + 1;
    for (const [k, v] of Object.entries(MONTH_ALIASES)) if (t.includes(k)) return v;
    return null;
  }

  /* מחזיר { date, fixed } או null. reportYm עוזר להשלים שנה וחודש חסרים. */
  function parseDate(raw, ym) {
    const v = plain(raw);
    if (v == null || v === '') return null;
    if (v instanceof Date) {
      // ExcelJS מחזיר תאריכים בחצות UTC
      let y = v.getUTCFullYear(), m = v.getUTCMonth() + 1, d = v.getUTCDate();
      // תאריך שהוקלד במחשב עם הגדרה אמריקאית: 3/5 נשמר כ-5 במרץ. אם ההיפוך נופל בחודש הדיווח, מתקנים
      if (ym && m !== ym.m && d === ym.m && validDay(y, d, m)) return { date: iso(y, d, m), fixed: 'יום וחודש היו הפוכים (פורמט אמריקאי) ותוקנו' };
      return { date: iso(y, m, d) };
    }
    if (typeof v === 'number') {
      if (v > 20000) { // מספר סידורי של תאריך באקסל
        const dt = new Date(Math.round((v - 25569) * 86400000));
        return parseDate(dt, ym);
      }
      const [ds, ms] = String(v).split('.');
      const d = Number(ds);
      let m = ms ? Number(ms) : ym ? ym.m : NaN;
      // 3.10 נשמר במספר כ-3.1. אם חודש הדיווח הוא אוקטובר, זה כנראה 10
      if (ms === '1' && ym && ym.m === 10) m = 10;
      const y = ym ? ym.y : new Date().getFullYear();
      return validDay(y, m, d) ? { date: iso(y, m, d) } : null;
    }
    const s = String(v).trim();
    const mt = s.match(/^(\d{1,2})\s*[./\-\\,]\s*(\d{1,2})(?:\s*[./\-\\,]\s*(\d{2,4}))?/);
    if (mt) {
      const d = Number(mt[1]), m = Number(mt[2]);
      let y = mt[3] ? Number(mt[3]) : ym ? ym.y : new Date().getFullYear();
      if (y < 100) y += 2000;
      return validDay(y, m, d) ? { date: iso(y, m, d) } : null;
    }
    return null;
  }

  function parseKm(raw) {
    const v = plain(raw);
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v;
    const m = String(v).replace(/,/g, '').match(/\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  }

  /* מוצא את שורת הכותרות של טבלת הנסיעות ומשייך עמודות לפי הטקסט שבהן */
  function findTable(ws) {
    const max = Math.min(ws.rowCount, 60);
    for (let r = 1; r <= max; r++) {
      const row = ws.getRow(r);
      const cols = {};
      row.eachCell({ includeEmpty: false }, (c, col) => {
        const t = norm(text(c.value));
        if (!t) return;
        if (t === 'תאריך' || t.startsWith('תאריך נסיעה')) cols.date = col;
        else if (t.includes('פירוט') || t.includes('מטרת')) cols.desc = col;
        else if (t === 'מוצא' || t.startsWith('מוצא')) cols.origin = col;
        else if (t === 'יעד' || t.startsWith('יעד')) cols.dest = col;
        else if (t.includes('קמ')) cols.km = col;
        else if (t.includes('הערות')) cols.note = col;
      });
      if (cols.date && cols.km) return { headerRow: r, cols };
    }
    return null;
  }

  /* שדה מהכותרת: "שם עובד:" בעמודה אחת והערך בתאים שאחריה */
  function findField(ws, label, upto) {
    for (let r = 1; r <= upto; r++) {
      const row = ws.getRow(r);
      let found = null;
      row.eachCell({ includeEmpty: false }, (c, col) => { if (!found && norm(text(c.value)).startsWith(label)) found = col; });
      if (found) {
        const vals = [];
        for (let col = found + 1; col <= found + 4; col++) { const v = plain(row.getCell(col).value); if (v != null && v !== '') vals.push(v); }
        const own = norm(text(row.getCell(found).value)).slice(label.length).replace(/^[:\s]+/, '');
        if (own) vals.unshift(own);
        return vals;
      }
    }
    return [];
  }

  async function parse(file) {
    if (!/\.xlsx$/i.test(file.name)) {
      throw new Error(/\.xls$/i.test(file.name) ? 'הקובץ בפורמט אקסל ישן (xls). פתחו אותו ושמרו כ-xlsx, ואז העלו שוב.' : 'אפשר להעלות רק קובצי אקסל (xlsx).');
    }
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(await file.arrayBuffer()); } catch (e) { throw new Error('לא הצלחנו לפתוח את הקובץ. ייתכן שהוא פגום או מוגן בסיסמה.'); }

    let ws = null, table = null;
    for (const sheet of wb.worksheets) { const t = findTable(sheet); if (t) { ws = sheet; table = t; break; } }
    if (!ws) {
      const isSummary = wb.worksheets.some((sh) => { let f = false; sh.eachRow((row) => row.eachCell((c) => { if (norm(text(c.value)).includes('סטטוס אישור')) f = true; })); return f; });
      if (isSummary) throw new Error('זה דוח מנהל מרוכז. כאן מעלים את טופס הנסיעות של עובד אחד.');
      throw new Error('בקובץ לא נמצאה טבלת נסיעות (שורה עם "תאריך" ו"סה"כ ק"מ"). זה טופס הנסיעות הרגיל?');
    }
    const { headerRow, cols } = table;

    // פרטי הטופס
    const monthVals = findField(ws, 'חודש דיווח', headerRow);
    let m = null, y = null;
    for (const v of monthVals) {
      if (v instanceof Date) { m = v.getUTCMonth() + 1; y = v.getUTCFullYear(); break; }
      if (typeof v === 'number' && v > 1900 && v < 2200) y = v;
      else if (!m) { m = monthFromText(String(v)); const yy = String(v).match(/(20\d{2})|\b(\d{2})\b$/); if (yy && !y) y = yy[1] ? Number(yy[1]) : 2000 + Number(yy[2]); }
    }
    // גיבוי: מתוך שם הקובץ ("נסיעות תום שי מאי 26.xlsx")
    if (!m) m = monthFromText(file.name);
    if (!y) { const fy = file.name.match(/(20\d{2})|\s(\d{2})(?=\D*\.xlsx$)/i); if (fy) y = fy[1] ? Number(fy[1]) : 2000 + Number(fy[2]); }
    const name = text(findField(ws, 'שם עובד', headerRow)[0]);
    const role = text(findField(ws, 'תפקיד', headerRow)[0]);
    const dept = text(findField(ws, 'מחלקה', headerRow)[0]);

    // שורות הנסיעות: עד שורת "סה"כ"
    const rows = [];
    let fileTotal = null;
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      let isTotal = false;
      row.eachCell({ includeEmpty: false }, (c) => { if (norm(text(c.value)).startsWith('סהכ')) isTotal = true; });
      if (isTotal) { fileTotal = parseKm(row.getCell(cols.km).value); break; }
      const cell = (k) => (cols[k] ? row.getCell(cols[k]).value : null);
      const rawDate = cell('date');
      const r0 = { row: r, rawDate: plain(rawDate), desc: text(cell('desc')), origin: text(cell('origin')), dest: text(cell('dest')), km: parseKm(cell('km')), note: text(cell('note')) };
      if (r0.rawDate == null && !r0.desc && !r0.origin && !r0.dest && r0.km == null) continue;
      rows.push(r0);
    }
    if (!rows.length) throw new Error('טבלת הנסיעות בקובץ ריקה.');

    // אם החודש לא כתוב בטופס, מסיקים מהתאריכים
    if (!m || !y) {
      const counts = {};
      rows.forEach((x) => { const p = parseDate(x.rawDate, null); if (p) { const k = p.date.slice(0, 7); counts[k] = (counts[k] || 0) + 1; } });
      const best = Object.entries(counts).sort((a, z) => z[1] - a[1])[0];
      if (best) { const [by, bm] = best[0].split('-').map(Number); y = y || by; m = m || bm; }
    }
    const ym = m && y ? { y, m } : null;

    const trips = rows.map((x) => {
      const warn = [];
      const p = parseDate(x.rawDate, ym);
      if (!p) warn.push(x.rawDate == null ? 'חסר תאריך' : `התאריך "${x.rawDate instanceof Date ? x.rawDate.toISOString().slice(0, 10) : x.rawDate}" לא ברור`);
      else {
        if (p.fixed) warn.push(p.fixed);
        if (ym && p.date.slice(0, 7) !== `${ym.y}-${pad(ym.m)}`) warn.push('התאריך לא בחודש הדיווח');
      }
      if (x.km == null) warn.push('חסר מספר ק"מ');
      else if (x.km <= 0) warn.push('מספר הק"מ לא תקין');
      if (!x.dest) warn.push('חסר יעד');
      // "חריש - חדרה" בעמודת היעד: עצירה בדרך ויעד
      const parts = x.dest.split(/\s+-\s+/).map((s) => s.trim()).filter(Boolean);
      const dest = parts.length ? parts[parts.length - 1] : x.dest;
      const stops = parts.slice(0, -1);
      return {
        include: x.km != null && x.km > 0 && !!p,
        date: p ? p.date : '', desc: x.desc, origin: x.origin, dest, stops, km: x.km != null ? Math.round(x.km) : null,
        note: x.note, warn, sourceRow: x.row,
      };
    });

    const sum = trips.reduce((s, t) => s + (t.km || 0), 0);
    return { fileName: file.name, sheet: ws.name, name, role, dept, ym, trips, fileTotal, sum };
  }

  /* התאמת שם מהטופס לעובד ברשימה */
  function matchEmployee(employees, name, fileName) {
    const n = norm(name), fn = norm(fileName);
    const scored = employees.map((e) => {
      const first = norm(e.firstName), last = norm(e.lastName), full = `${first} ${last}`.trim();
      let sc = 0;
      if (n && n === full) sc = 100;
      else if (n && first && last && n.startsWith(first + ' ') && (n.includes(last) || last.startsWith(n.slice(first.length + 1)))) sc = 80;
      else if (fn && full.includes(' ') && fn.includes(full)) sc = 70;
      else if (n && first && (n === first || n.startsWith(first + ' '))) sc = 40;
      else if (fn && first && fn.split(/[\s\-_.]+/).includes(first)) sc = 20;
      return { e, sc };
    }).filter((x) => x.sc).sort((a, z) => z.sc - a.sc);
    if (!scored.length) return null;
    if (scored[1] && scored[1].sc === scored[0].sc) return null; // שני מועמדים שווים: לא מנחשים
    return scored[0].e;
  }

  window.XlsxImport = { parse, matchEmployee, parseDate, monthFromText };
})();
