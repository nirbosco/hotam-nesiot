/* הפקת קובצי אקסל בתבנית המדויקת של חותם:
   1. גיליון "דיווח ק"מ רכב פרטי בתפקיד" לכל עובד (כמו "נסיעות ניר בוסקו מאי 26.xlsx").
   2. גיליון ריכוז מנהל (כמו "דוח מנהל הוצאות עובדים החינוך היוצר ספטמבר 26.xlsx").
   הצבעים והגבולות הועתקו מהקבצים המקוריים. */
(function () {
  const C = {
    label: 'FFD9E1F2',   // accent1 + 80% בהיר
    yellow: 'FFFFFF99',
    yellowStrong: 'FFFFFF00',
    header: 'FF4472C4',  // accent1
    domain: 'FFFFE699',  // accent4 + 60%
    km: 'FFC6E0B4',      // accent6 + 60%
  };
  const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const b = (left, right, top, bottom) => {
    const o = {};
    if (left) o.left = { style: left };
    if (right) o.right = { style: right };
    if (top) o.top = { style: top };
    if (bottom) o.bottom = { style: bottom };
    return o;
  };
  const font = (sz = 11, bold = false, color, underline) => ({ name: 'Arial', size: sz, bold, ...(underline ? { underline: 'single' } : {}), ...(color ? { color: { argb: color } } : {}) });

  function set(ws, addr, value, st = {}) {
    const c = ws.getCell(addr);
    if (value !== undefined) c.value = value;
    if (st.font) c.font = st.font;
    if (st.fill) c.fill = st.fill;
    if (st.border) c.border = st.border;
    if (st.alignment) c.alignment = st.alignment;
    if (st.numFmt) c.numFmt = st.numFmt;
    return c;
  }

  const dmy = (d) => { const x = new Date(d); return `${x.getDate()}.${x.getMonth() + 1}.${String(x.getFullYear()).slice(2)}`; };
  const toExcelDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const safeSheetName = (s, used) => {
    let n = (s || 'עובד').replace(/[:\\/?*\[\]]/g, '').slice(0, 31).trim() || 'עובד';
    let base = n, i = 2;
    while (used.has(n)) n = `${base.slice(0, 28)} ${i++}`;
    used.add(n); return n;
  };

  let logoBuf = null;
  async function logo() {
    if (logoBuf) return logoBuf;
    try { logoBuf = await (await fetch('assets/hotam-color.png')).arrayBuffer(); } catch (e) { logoBuf = null; }
    return logoBuf;
  }

  /* ---------- גיליון עובד ---------- */
  function employeeSheet(wb, ws, { emp, report, settings, monthName, year, logoId }) {
    ws.views = [{ rightToLeft: true }];
    ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    const widths = { A: 10.3, B: 28.8, C: 11.7, D: 13.8, E: 21.2, F: 16.2, G: 9 };
    Object.entries(widths).forEach(([k, w]) => { ws.getColumn(k).width = w; });
    [[5, 23], [7, 21.5], [8, 21.5], [9, 21.5], [10, 21.5], [12, 24], [13, 21.75]].forEach(([r, h]) => { ws.getRow(r).height = h; });

    if (logoId !== undefined) ws.addImage(logoId, { tl: { col: 1.01, row: 0 }, ext: { width: 155, height: 59 }, editAs: 'oneCell' });

    ws.mergeCells('A5:F5');
    set(ws, 'A5', ' דיווח ק"מ רכב פרטי בתפקיד ', { font: font(18, true, 'FF000000', true), alignment: { horizontal: 'center', vertical: 'middle' } });

    const lbl = { font: font(11, true, 'FF000000'), fill: fill(C.label), border: b('thin', 'thin', 'thin', 'thin'), alignment: { horizontal: 'left', vertical: 'middle', wrapText: true } };
    const val = { font: font(11, true, 'FF000000'), fill: fill(C.yellow), border: b('thin', 'thin', 'thin', 'thin'), alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } };

    set(ws, 'A7', 'חודש דיווח:', lbl);
    set(ws, 'B7', monthName, { ...val, border: b('thin', null, 'thin', 'thin') });
    set(ws, 'C7', year, { ...val, border: b(null, 'thin', 'thin', 'thin') });
    const rows = [[8, 'שם עובד: ', `${emp.firstName} ${emp.lastName}`], [9, 'תפקיד:', emp.title || ''], [10, 'מחלקה:', emp.department || settings.department || '']];
    rows.forEach(([r, l, v]) => {
      ws.mergeCells(`B${r}:C${r}`);
      set(ws, `A${r}`, l, lbl);
      set(ws, `B${r}`, v, val);
      set(ws, `C${r}`, undefined, { border: b(null, 'thin', 'thin', 'thin') });
    });

    set(ws, 'A12', ' דיווח החזר ק"מ רכב פרטי', { font: font(14, true, 'FF000000', true), alignment: { vertical: 'middle' } });
    const head = ['תאריך', 'פירוט נסיעה', 'מוצא', 'יעד', 'סה"כ ק"מ (הלוך + חזור)', 'הערות'];
    const headB = [b('medium', 'thin', 'medium', 'medium'), b('thin', 'thin', 'medium', 'medium'), b(null, 'thin', 'medium', 'medium'), b('thin', null, 'medium', 'medium'), b('medium', 'medium', 'medium', 'medium'), b(null, 'medium', 'medium', 'medium')];
    head.forEach((t, i) => set(ws, `${'ABCDEF'[i]}13`, t, { font: font(11, true), fill: fill(C.label), border: headB[i], alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } }));

    const trips = [...report.trips].sort((a, z) => a.date.localeCompare(z.date));
    const n = Math.max(trips.length, 12);
    const first = 14, last = first + n - 1;
    for (let i = 0; i < n; i++) {
      const r = first + i, t = trips[i];
      set(ws, `A${r}`, t ? toExcelDate(t.date) : null, { font: font(10), border: b('medium', 'thin', null, 'thin'), alignment: { vertical: 'top', wrapText: true }, numFmt: 'd.m.yy' });
      set(ws, `B${r}`, t ? t.desc : null, { font: font(10), border: b('thin', 'thin', null, 'thin'), alignment: { vertical: 'top', wrapText: true } });
      set(ws, `C${r}`, t ? t.origin.label : null, { font: font(10), border: b(null, 'thin', 'thin', 'thin'), alignment: { horizontal: 'center' } });
      set(ws, `D${r}`, t ? [...(t.stops || []).map((s) => s.label), t.dest.label].join(' - ') : null, { font: font(10), border: b('thin', null, 'thin', 'thin'), alignment: { horizontal: 'center' } });
      set(ws, `E${r}`, t ? Number(t.km) || 0 : null, { font: font(10), fill: fill(C.yellow), border: b('medium', 'medium', 'thin', 'thin'), alignment: { horizontal: 'center' }, numFmt: '#,##0' });
      set(ws, `F${r}`, t ? (t.note || null) : null, { font: font(10), border: b(null, 'medium', null, 'thin'), alignment: { wrapText: true } });
    }
    const tr = last + 1;
    ws.getRow(tr).height = 15;
    ws.mergeCells(`C${tr}:D${tr}`);
    const total = trips.reduce((s, t) => s + (Number(t.km) || 0), 0);
    set(ws, `C${tr}`, 'סה"כ ק"מ:', { font: font(11, true), fill: fill(C.yellow), border: b('medium', null, 'medium', 'medium'), alignment: { horizontal: 'center' } });
    set(ws, `D${tr}`, undefined, { border: b(null, null, 'medium', 'medium') });
    set(ws, `E${tr}`, { formula: `SUM(E${first}:E${last})`, result: total }, { font: font(11, true), fill: fill(C.yellow), border: b('medium', 'medium', null, 'medium'), alignment: { horizontal: 'center' }, numFmt: '#,##0' });

    const sr = tr + 4;
    const sig = { font: font(11, true, 'FF000000'), fill: fill(C.label), border: b(null, null, null, 'thin'), alignment: { vertical: 'middle' } };
    set(ws, `B${sr}`, report.submittedAt ? dmy(report.submittedAt) : dmy(new Date()), sig);
    set(ws, `D${sr}`, `${emp.firstName} ${emp.lastName}`, { ...sig, font: font(11) });
    set(ws, `F${sr}`, report.status === 'approved' ? `${report.approvedBy || settings.managerName}, ${dmy(report.approvedAt || new Date())}` : null, sig);
    const sigL = { font: font(11, true, 'FF000000'), fill: fill(C.label), border: b(null, null, 'thin', null), alignment: { horizontal: 'center', vertical: 'middle' } };
    set(ws, `B${sr + 1}`, 'תאריך עריכת הדוח', sigL);
    set(ws, `D${sr + 1}`, 'חתימת העובד', sigL);
    set(ws, `F${sr + 1}`, 'חתימת המנהל הישיר', { ...sigL, alignment: { vertical: 'middle' } });
    return total;
  }

  /* ---------- גיליון ריכוז מנהל ---------- */
  function summarySheet(ws, { rows, settings, monthName, year }) {
    ws.views = [{ rightToLeft: true }];
    ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    const widths = { A: 5.7, B: 19.2, C: 19.2, D: 15, E: 13, F: 13.3, G: 12.3, H: 12.2, I: 16.3, J: 8.7 };
    Object.entries(widths).forEach(([k, w]) => { ws.getColumn(k).width = w; });
    [[1, 20], [3, 17], [4, 17], [5, 17], [6, 17], [7, 15], [8, 31], [9, 15]].forEach(([r, h]) => { ws.getRow(r).height = h; });
    const rate = Number(settings.ratePerKm) || 1.2;

    ws.mergeCells('A1:I1');
    set(ws, 'A1', ' דיווח ק"מ רכב פרטי בגין נסיעות בתפקיד', { font: font(16, true, null, true), alignment: { horizontal: 'center', vertical: 'middle' } });
    const lbl = { font: font(12), fill: fill(C.label), border: b('thin', 'thin', 'thin', 'thin'), alignment: { horizontal: 'left', vertical: 'middle', wrapText: true } };
    const val = { font: font(12), fill: fill(C.yellow), border: b('thin', 'thin', 'thin', 'thin'), alignment: { horizontal: 'center', vertical: 'middle' } };
    set(ws, 'D3', 'חודש דיווח:', lbl);
    set(ws, 'E3', monthName, { ...val, border: b('thin', null, 'thin', 'thin'), alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } });
    set(ws, 'F3', year, { ...val, border: b(null, 'thin', 'thin', 'thin') });
    [[4, 'אגף:', settings.agaf || ''], [5, 'מחלקה:', settings.department || ''], [6, 'מנהל מאשר:', settings.managerName || '']].forEach(([r, l, v]) => {
      ws.mergeCells(`E${r}:F${r}`);
      set(ws, `D${r}`, l, lbl);
      set(ws, `E${r}`, v || null, val);
      set(ws, `F${r}`, undefined, { border: b(null, 'thin', 'thin', 'thin') });
    });
    set(ws, 'E7', 'שדה למילוי', { font: font(11), alignment: { horizontal: 'center', vertical: 'middle' } });

    const head = ['מספר עובד', 'שם עובד', 'שם משפחה', 'סטטוס אישור', 'סה"כ ק"מ', ' החזר ק"מ  ב-₪ ', 'הוצאות אחרות ברוטו ב-₪ ', ' סה"כ לעובד ב-₪ ', 'הערות'];
    head.forEach((t, i) => {
      const col = 'ABCDEFGHI'[i];
      const bd = i === 0 ? b('medium', 'thin', 'medium', null) : i === 8 ? b('thin', 'medium', 'medium', null) : b('thin', 'thin', 'medium', null);
      set(ws, `${col}8`, t, { font: font(11, true, 'FFFFFFFF'), fill: fill(C.header), border: bd, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } });
    });
    ws.mergeCells('A9:I9');
    set(ws, 'A9', settings.domain || '', { font: font(11, true), fill: fill(C.domain), border: b('medium', 'medium', 'medium', 'medium'), alignment: { horizontal: 'center', vertical: 'middle' } });
    for (const col of 'BCDEFGHI') set(ws, `${col}9`, undefined, { border: b(null, col === 'I' ? 'medium' : null, 'medium', 'medium') });

    const first = 10;
    const n = Math.max(rows.length, 1);
    let sums = { km: 0, refund: 0, other: 0 };
    for (let i = 0; i < n; i++) {
      const r = first + i, x = rows[i] || {};
      const km = x.km ?? null, other = x.other || null;
      const refund = km ? km * rate : 0;
      sums.km += km || 0; sums.refund += refund; sums.other += other || 0;
      set(ws, `A${r}`, x.empNo ? (isNaN(+x.empNo) ? x.empNo : +x.empNo) : null, { font: font(11) });
      set(ws, `B${r}`, x.firstName || null, { font: font(11) });
      set(ws, `C${r}`, x.lastName || null, { font: font(11) });
      set(ws, `D${r}`, x.status || null, { font: font(11), alignment: { horizontal: 'center' } });
      set(ws, `E${r}`, km, { font: font(11), fill: fill(C.km), border: b('thin', 'thin', null, 'hair'), alignment: { horizontal: 'center' }, numFmt: '#,##0' });
      set(ws, `F${r}`, { formula: `E${r}*${rate}`, result: refund }, { font: font(11), border: b('thin', 'thin', 'hair', 'hair'), alignment: { horizontal: 'center' }, numFmt: '#,##0.00' });
      set(ws, `G${r}`, other, { font: font(11), border: b('thin', 'thin', 'hair', 'hair'), alignment: { horizontal: 'center' }, numFmt: '#,##0.00' });
      set(ws, `H${r}`, { formula: `SUM(F${r}:G${r})`, result: refund + (other || 0) }, { font: font(11, true), border: b('thin', 'thin', 'hair', 'hair'), alignment: { horizontal: 'center' }, numFmt: '#,##0.00' });
      set(ws, `I${r}`, x.notes || null, { font: font(11), border: b('thin', 'medium', null, 'hair'), alignment: { horizontal: 'right' }, numFmt: '_ * #,##0.00_ ;_ * \\-#,##0.00_ ;_ * "-"??_ ;_ @_ ' });
    }
    const last = first + n - 1, tr = last + 1;
    ws.getRow(tr).height = 17; ws.getRow(tr + 1).height = 16; ws.getRow(tr + 2).height = 16;
    const lbl2 = { font: font(11, true), fill: fill(C.label), border: b('thin', 'thin', 'thin', 'thin'), alignment: { horizontal: 'left', vertical: 'middle', wrapText: true } };
    const dval = { font: font(12, true), fill: fill(C.yellow), border: b(null, 'thin', 'thin', 'thin'), alignment: { horizontal: 'center', vertical: 'middle' }, numFmt: '"₪"\\ #,##0' };
    const budget = settings.budget ? Number(settings.budget) : null;
    [[tr, 'תקציב מחלקתי מאושר'], [tr + 1, 'ניצול בפועל'], [tr + 2, 'חריגה לא מאושרת']].forEach(([r, l]) => {
      set(ws, `B${r}`, l, lbl2);
      set(ws, `C${r}`, undefined, { ...lbl2, border: b(null, 'thin', 'thin', 'thin') });
    });
    const tot = sums.refund + sums.other;
    set(ws, `D${tr}`, budget, dval);
    const st = { font: font(11, true), fill: fill(C.yellowStrong), border: b('thin', null, 'medium', 'medium'), alignment: { horizontal: 'center' } };
    set(ws, `E${tr}`, { formula: `SUM(E${first}:E${last})`, result: sums.km }, { ...st, numFmt: '#,##0' });
    set(ws, `F${tr}`, { formula: `SUM(F${first}:F${last})`, result: sums.refund }, { ...st, numFmt: '"₪"\\ #,##0.00' });
    set(ws, `G${tr}`, { formula: `SUM(G${first}:G${last})`, result: sums.other }, { ...st, numFmt: '"₪"\\ #,##0.00' });
    set(ws, `H${tr}`, { formula: `SUM(H${first}:H${last})`, result: tot }, { ...st, numFmt: '"₪"\\ #,##0.00' });
    set(ws, `I${tr}`, undefined, { border: b('thin', 'medium', 'medium', 'medium') });
    set(ws, `D${tr + 1}`, { formula: `H${tr}`, result: tot }, dval);
    const over = Math.min(0, (budget || 0) - tot);
    set(ws, `D${tr + 2}`, { formula: `IF((D${tr}-D${tr + 1})>0,0,(D${tr}-D${tr + 1}))`, result: over }, { ...dval, font: font(12, true, 'FFFF0000'), numFmt: '"₪"\\ #,##0;[Red]"₪"\\ \\-#,##0' });
  }

  async function newWorkbook() {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'חותם · נסיעות';
    wb.created = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };
    const buf = await logo();
    const logoId = buf ? wb.addImage({ buffer: buf, extension: 'png' }) : undefined;
    return { wb, logoId };
  }

  async function toBlob(wb) {
    const out = await wb.xlsx.writeBuffer();
    return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  /** קובץ עובד בודד */
  async function employeeFile({ emp, report, settings, ym }) {
    const monthName = Store.MONTHS[ym.m - 1];
    const { wb, logoId } = await newWorkbook();
    const ws = wb.addWorksheet('ק"מ');
    employeeSheet(wb, ws, { emp, report, settings, monthName, year: ym.y, logoId });
    const name = `נסיעות ${emp.firstName} ${emp.lastName} ${monthName} ${String(ym.y).slice(2)}.xlsx`;
    return { blob: await toBlob(wb), name };
  }

  /** דוח מנהל מרוכז + גיליון מלא לכל עובד */
  async function managerFile({ employees, reports, late = [], settings, ym, statusLabel }) {
    const monthName = Store.MONTHS[ym.m - 1];
    const key = Store.ymKey(ym);
    const { wb, logoId } = await newWorkbook();
    const used = new Set();
    const kmOf = (r) => r.trips.reduce((s, t) => s + (Number(t.km) || 0), 0);
    // דוח של החודש נכנס לתשלום רק אם אושר ולא הועבר לתשלום של חודש אחר
    const paidHere = (r) => r && r.status === 'approved' && (!r.payYm || r.payYm === key);
    const label = (k) => { const [y, m] = k.split('-').map(Number); return `${Store.MONTHS[m - 1]} ${y}`; };
    const sumWs = wb.addWorksheet(safeSheetName(settings.division || 'ריכוז', used));
    // שורה לכל עובד על החודש הזה, ועוד שורה לכל דיווח מאוחר שלו (עם החודש המקורי בהערות)
    const rows = [];
    for (const e of employees) {
      const r = reports.find((x) => x.empId === e.id);
      const here = paidHere(r);
      let status = statusLabel(r ? r.status : 'none');
      if (r && r.status === 'approved' && !here) status = `אושר, בתשלום ${label(r.payYm)}`;
      rows.push({ empNo: e.empNo, firstName: e.firstName, lastName: e.lastName, status,
        km: here ? kmOf(r) : null, other: here ? Number(r.otherExpenses) || null : null, notes: (r && r.managerNotes) || '' });
      for (const x of late.filter((z) => z.empId === e.id).sort((a, z) => a.ym.localeCompare(z.ym))) {
        rows.push({ empNo: e.empNo, firstName: e.firstName, lastName: e.lastName, status: statusLabel(x.status),
          km: kmOf(x), other: Number(x.otherExpenses) || null, notes: [`דיווח מאוחר על ${label(x.ym)}`, x.managerNotes].filter(Boolean).join('; ') });
      }
    }
    summarySheet(sumWs, { rows, settings, monthName, year: ym.y });
    for (const e of employees) {
      const r = reports.find((x) => x.empId === e.id);
      if (paidHere(r) && r.trips.length) {
        const ws = wb.addWorksheet(safeSheetName(`${e.firstName} ${e.lastName}`, used));
        employeeSheet(wb, ws, { emp: e, report: r, settings, monthName, year: ym.y, logoId });
      }
      for (const x of late.filter((z) => z.empId === e.id)) {
        const [y, m] = x.ym.split('-').map(Number);
        const ws = wb.addWorksheet(safeSheetName(`${e.firstName} ${e.lastName} ${Store.MONTHS[m - 1]}`, used));
        employeeSheet(wb, ws, { emp: e, report: x, settings, monthName: Store.MONTHS[m - 1], year: y, logoId });
      }
    }
    const name = `דוח מנהל הוצאות עובדים ${settings.domain || ''} ${monthName} ${String(ym.y).slice(2)}.xlsx`.replace(/\s+/g, ' ');
    return { blob: await toBlob(wb), name };
  }

  window.XlsxExport = { employeeFile, managerFile };
})();
