'use strict';

/* ============================================================
   نظام إدارة مركز تحفيظ القرآن
   البيانات وهمية ومحفوظة في localStorage على هذا الجهاز فقط.
   ============================================================ */

const LS_DATA = 'tahfeez_demo_v6';
const LS_SESS = 'tahfeez_session_v6';

/* مفتاح التحويل إلى قاعدة البيانات السحابية:
   false = البيانات المحلية
   true  = القراءة والكتابة على Supabase عبر RLS */
const USE_CLOUD = true;
let CLOUD_SNAP = null;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/* كل حسابات التاريخ من نص ISO بتتحسب على UTC، عشان يوم الأسبوع والتاريخ
   ما يتأثروش بإعداد المنطقة الزمنية على جهاز المستخدم. */
const utcDate = s => { const p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); };
const dow = s => utcDate(s).getUTCDay();
const fmtLong = s => { const d = utcDate(s); return DAYS[dow(s)] + '، ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
const fmtShort = s => { const d = utcDate(s); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; };
const HIJRI_LONG = new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const HIJRI_SHORT = new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const fmtHijri = s => HIJRI_LONG.format(utcDate(s));
const fmtHijriShort = s => HIJRI_SHORT.format(utcDate(s));
const initial = n => (String(n).trim()[0] || '؟');
const stripTitle = n => String(n || '').replace(/^(الشيخ|الأستاذة|الأستاذ)\s+/, '');
const av = (p, cls) => {
  const c = 'avatar' + (cls ? ' ' + cls : '');
  if (p && p.photo) return '<img class="' + c + '" src="' + p.photo + '" alt="">';
  return '<div class="' + c + '">' + initial(stripTitle(p ? p.name : '')) + '</div>';
};

/* ---------- أيام الحضور ---------- */
const DAY_SETS = [[0, 2, 4], [1, 3, 6], [0, 3], [2, 6]];
const daysLabel = a => (a && a.length ? a.slice().sort((x, y) => x - y).map(d => DAYS[d]).join('، ') : 'لم تُحدَّد');
const daysSummary = a => (a && a.length ? daysLabel(a) + ' · ' + a.length + (a.length === 1 ? ' يوم' : ' أيام') : 'لم تُحدَّد أيام');
const dayPicker = (name, sel) =>
  '<div class="daylist" data-days="' + name + '">' +
    '<div class="daylist-sum" data-sum="' + name + '">' + esc(daysSummary(sel)) + '</div>' +
    DAYS.map((d, i) =>
      '<div class="dayrow">' +
        '<span class="dayrow-n">' + d + '</span>' +
        '<button type="button" class="switch" role="switch" data-act="day-toggle" data-day="' + i + '" aria-checked="' + String(((sel || []).indexOf(i)) > -1) + '">' +
          '<span class="knob"></span>' +
        '</button>' +
      '</div>').join('') +
  '</div>';
const readDays = name =>
  $$('[data-days="' + name + '"] [data-day][aria-checked="true"]').map(b => Number(b.dataset.day)).sort((a, b) => a - b);
const syncDaySum = name => {
  const el = $('[data-sum="' + name + '"]');
  if (el) el.textContent = daysSummary(readDays(name));
};
/* ---------- أرقام ولي الأمر ---------- */
const phoneRow = v =>
  '<div class="phone-row">' +
    '<input class="phInput" type="tel" dir="ltr" inputmode="tel" placeholder="01xxxxxxxxx" value="' + esc(v || '') + '">' +
    '<button type="button" class="icon-btn danger" data-act="phone-del" title="حذف الرقم" aria-label="حذف الرقم">' + icon('x') + '</button>' +
  '</div>';
const phoneList = (name, list) =>
  '<div class="phone-list" data-phones="' + name + '">' + (list && list.length ? list : ['']).map(phoneRow).join('') + '</div>' +
  '<button type="button" class="btn ghost sm phone-add" data-act="phone-add" data-name="' + name + '">' + icon('plus') + 'إضافة رقم آخر</button>';
const readPhones = name =>
  $$('[data-phones="' + name + '"] .phInput').map(i => i.value.trim()).filter(Boolean);
const phonesLabel = list => (list && list.length ? list.join(' · ') : '—');
/* أرقام أي شخص: الطالب في studentPhones، والمحفظ والإداري في phones */
const personPhones = (p, role) => !p ? []
  : role === 'student' ? (Array.isArray(p.studentPhones) ? p.studentPhones : (p.studentPhone ? [p.studentPhone] : []))
  : (Array.isArray(p.phones) ? p.phones : (p.phone ? [p.phone] : []));
function setPersonPhones(rec, role, list) {
  const clean = (list || []).filter(Boolean);
  if (role === 'student') { rec.studentPhones = clean; rec.studentPhone = clean[0] || ''; }
  else { rec.phones = clean; rec.phone = clean[0] || ''; }
}

/* ---------- الحذف الصريح بس ---------- */
/* كل صف بيتحذف لازم يتسجل هنا؛ المزامنة مش بتحذف أي حاجة تانية */
window.TF_DEL = { students: new Set(), teachers: new Set(), admins: new Set(), requests: new Set(), attendance: new Set(), sessions: new Set(), homework: new Set(), payments: new Set(), parents: new Set() };
function tfMarkDel(table, key) {
  const set = window.TF_DEL[table];
  if (set && key != null) set.add(String(key));
}
function tfClearDel() {
  Object.keys(window.TF_DEL).forEach(k => window.TF_DEL[k].clear());
}

/* ---------- icons ---------- */
const I = {
  home: '<path d="M4 10.6 12 4l8 6.6"/><path d="M6 9.8V20h12V9.8"/><path d="M10 20v-5.2h4V20"/>',
  users: '<circle cx="9" cy="8" r="3.1"/><path d="M3.4 19.4c0-3.1 2.5-5.2 5.6-5.2s5.6 2.1 5.6 5.2"/><path d="M16.4 5.6a3 3 0 0 1 0 5.6"/><path d="M17.6 14.6c2 .5 3.4 2.2 3.4 4.4"/>',
  teacher: '<circle cx="12" cy="7.4" r="3.2"/><path d="M5.6 20c0-3.4 2.8-5.8 6.4-5.8s6.4 2.4 6.4 5.8"/><path d="M17.6 12.4l1.6 1.6 3-3"/>',
  inbox: '<path d="M3.4 13.6 6.2 5.4h11.6l2.8 8.2v3.6a2 2 0 0 1-2 2H5.4a2 2 0 0 1-2-2z"/><path d="M3.4 13.6h4l1.2 2.2h6.8l1.2-2.2h4"/>',
  clipboard: '<rect x="5.2" y="4.6" width="13.6" height="16" rx="3"/><path d="M9 4.6V3.8h6v.8"/><path d="M8.8 12.4l2 2 4.4-4.4"/>',
  book: '<path d="M12 6.5C10.2 5.2 7.9 4.6 5 4.6v13.2c2.9 0 5.2.6 7 1.9 1.8-1.3 4.1-1.9 7-1.9V4.6c-2.9 0-5.2.6-7 1.9Z"/><path d="M12 6.5v13.2"/>',
  chat: '<path d="M20.4 11.6c0 4.2-3.8 7.6-8.4 7.6-1 0-2-.2-2.9-.5L4 20.4l1.5-3.6A7.2 7.2 0 0 1 3.6 11.6C3.6 7.4 7.4 4 12 4s8.4 3.4 8.4 7.6Z"/>',
  card: '<rect x="3" y="5.4" width="18" height="13.2" rx="3.2"/><circle cx="8.6" cy="11.4" r="2.2"/><path d="M5.6 16.2c.5-1.4 1.6-2.2 3-2.2s2.5.8 3 2.2"/><path d="M14.4 10.6h4"/><path d="M14.4 13.8h4"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h9"/>',
  search: '<circle cx="11" cy="11" r="6.4"/><path d="M15.8 15.8 20 20"/>',
  external: '<path d="M14 5h5v5"/><path d="M19 5l-7.4 7.4"/><path d="M18.4 14.6V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.6a2 2 0 0 1 2-2h3.6"/>',
  check: '<path d="M5 12.8l4.4 4.4L19 6.8"/>',
  clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.8V12l2.8 1.8"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V5.4h5V7"/><path d="M6.6 7l.9 12.1a2 2 0 0 0 2 1.9h5a2 2 0 0 0 2-1.9L17.4 7"/><path d="M10.4 11v5.6"/><path d="M13.6 11v5.6"/>',
  swap: '<path d="M4 8.5h13"/><path d="M13.6 5.1 17 8.5l-3.4 3.4"/><path d="M20 15.5H7"/><path d="M10.4 12.1 7 15.5l3.4 3.4"/>',
  shield: '<path d="M12 3.6 19 6v6c0 4-3 6.9-7 8.4-4-1.5-7-4.4-7-8.4V6z"/><path d="M9.2 12.2l2 2 3.6-3.8"/>',
  chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
  chevR: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  chevL: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  alert: '<path d="M12 4.6 21 19.4H3z"/><path d="M12 10v4"/><path d="M12 16.6v.4"/>',
  x: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
  key: '<circle cx="8" cy="16" r="3.4"/><path d="M10.6 13.6 17.4 6.8"/><path d="M15.2 5.6l3.2 3.2"/>',
  gear: '<circle cx="12" cy="12" r="3.1"/><path d="M19.2 14.4a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a1.9 1.9 0 1 1-2.7-2.7l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a1.9 1.9 0 1 1 0-3.8h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a1.9 1.9 0 1 1 2.7-2.7l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a1.9 1.9 0 1 1 3.8 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1h.2a1.9 1.9 0 1 1 0 3.8h-.1a1.6 1.6 0 0 0-1.5 1Z"/>',
  download: '<path d="M12 4v10"/><path d="M8.2 10.4 12 14.2l3.8-3.8"/><path d="M5 17.6v1.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-1.4"/>',
  camera: '<path d="M4 8.4h2.8l1.4-2h7.6l1.4 2H20a1.6 1.6 0 0 1 1.6 1.6v8a1.6 1.6 0 0 1-1.6 1.6H4a1.6 1.6 0 0 1-1.6-1.6v-8A1.6 1.6 0 0 1 4 8.4Z"/><circle cx="12" cy="13.8" r="3.2"/>'
};
const icon = (k, cls = '') => '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (I[k] || '') + '</svg>';

/* ---------- data ---------- */
function seed() {
  const teachers = [
    { id: 't1', name: 'الشيخ أحمد عبد الرحمن', phone: '01001234567', phones: ['01001234567'], code: '2101' },
    { id: 't2', name: 'الشيخ محمود السيد', phone: '01007654321', phones: ['01007654321'], code: '2102' },
    { id: 't3', name: 'الأستاذة هدى مصطفى', phone: '01122334455', phones: ['01122334455'], code: '2103' }
  ];
  const roster = [
    ['يوسف عبد الله', 't1', 3, 18, 20],
    ['مصطفى سامي', 't1', 2, 2, 45],
    ['زياد حسام', 't1', 4, 36, 12],
    ['طه إبراهيم', 't1', 1, 2, 6],
    ['أنس شعبان', 't1', 5, 18, 14],
    ['ياسين عادل', 't2', 6, 18, 20],
    ['حمزة صبري', 't2', 3, 18, 11],
    ['عمر خالد', 't2', 7, 18, 25],
    ['سيف الدين محمود', 't2', 2, 2, 30],
    ['مالك أشرف', 't3', 8, 18, 18],
    ['بلال رمضان', 't3', 4, 36, 9],
    ['آدم شريف', 't1', 9, 18, 22],
    ['عبد الرحمن فتحي', 't2', 5, 18, 16],
    ['خالد منصور', 't3', 6, 18, 24],
    ['معاذ حسن', 't1', 7, 18, 13],
    ['إبراهيم سعد', 't2', 8, 18, 19],
    ['علي ماهر', 't3', 2, 2, 40],
    ['حسن عاطف', 't1', 10, 18, 12],
    ['أحمد طارق', 't2', 11, 18, 21],
    ['محمد عادل', 't3', 3, 18, 15],
    ['نور الدين صابر', 't1', 4, 18, 8],
    ['سلمان ياسر', 't2', 12, 18, 26],
    ['عمار نبيل', 't3', 5, 18, 11],
    ['رامي فؤاد', 't1', 6, 18, 17],
    ['تامر وجدي', 't2', 7, 18, 14],
    ['كريم صلاح', 't3', 8, 18, 20],
    ['محمود عزت', 't1', 9, 18, 10],
    ['أيمن رشاد', 't2', 10, 18, 23],
    ['سامي عبد الحميد', 't3', 11, 18, 16],
    ['هشام لطفي', 't1', 12, 18, 19]
  ];
  const students = roster.map((r, i) => ({
    id: 's' + (i + 1),
    name: r[0],
    teacherId: r[1],
    juz: r[2],
    surahId: r[3],
    ayah: r[4],
    code: String(3101 + i),
    guardian: 'والد ' + r[0].split(' ')[0],
    phone: '010' + String(20000000 + i * 137).slice(0, 8),
    guardianPhones: ['010' + String(20000000 + i * 137).slice(0, 8), '011' + String(30000000 + i * 313).slice(0, 8)],
    studentPhone: '011' + String(10000000 + i * 731).slice(0, 8),
    studentPhones: ['011' + String(10000000 + i * 731).slice(0, 8)],
    days: DAY_SETS[i % DAY_SETS.length],
    fee: i % 4 === 0 ? 400 : i % 4 === 2 ? 300 : 350
  }));

  /* أيام الحصص: آخر أسبوعين، الجمعة إجازة */
  const dates = [];
  for (let d = 0; d < 16 && dates.length < 11; d++) {
    const date = daysAgo(d);
    if (dow(date) === 5) continue;
    dates.push(date);
  }

  /* اليوم: محفظان بدآ التسجيل، والثالث لم يبدأ بعد */
  const todayLimit = { t1: 5, t2: 12 };
  const seen = {};
  const attendance = [];
  students.forEach((s, i) => {
    seen[s.teacherId] = (seen[s.teacherId] || 0) + 1;
    const idx = seen[s.teacherId] - 1;
    const limit = todayLimit[s.teacherId];
    dates.forEach((date, di) => {
      if (di === 0 && (limit == null || idx >= limit)) return;
      attendance.push({ date, studentId: s.id, status: (i * 5 + di * 3) % 11 === 4 ? 'absent' : 'present' });
    });
  });

  /* كل يوم حاضر: حصة فيها تسميع أو أكتر، كل واحد بتقديره، وملاحظات */
  const GRADE_CYCLE = ['ممتاز', 'جيد جدًا', 'جيد', 'ممتاز', 'جيد جدًا', 'ضعيف'];
  const sessions = [];
  const homework = [];
  students.forEach((s, i) => {
    let pos = { s: s.surahId, a: Math.max(1, s.ayah - 40) };
    const presentDays = dates.slice().reverse().filter(date => {
      const a = attendance.find(x => x.studentId === s.id && x.date === date);
      return a && a.status === 'present';
    });
    presentDays.forEach((date, k) => {
      const lastAyah = SURAH_AYAHS(pos.s);
      const to = Math.min(pos.a + 9, lastAyah);
      const recitations = [{
        text: SURAH_NAME(pos.s) + ' من ' + pos.a + ' إلى ' + to,
        mode: (i + k) % 3 === 2 ? 'mistakes' : 'rating',
        grade: GRADE_CYCLE[(i + k) % GRADE_CYCLE.length],
        mistakes: (i + k) % 5
      }];
      if ((i + k) % 4 === 1) {
        recitations.push({
          text: SURAH_NAME(Math.max(1, pos.s - 1)) + ' من 1 إلى 15',
          mode: (i + k) % 2 === 0 ? 'rating' : 'mistakes',
          grade: GRADE_CYCLE[(i + k + 2) % GRADE_CYCLE.length],
          mistakes: (i + k) % 3
        });
      }
      const roll = to + 1 > lastAyah;
      const ns = roll ? Math.min(114, pos.s + 1) : pos.s;
      const nf = roll ? 1 : to + 1;
      sessions.push({
        id: 'x' + (sessions.length + 1), date, studentId: s.id, recitations,
        notes: (i + k) % 5 === 3 ? 'يحتاج تثبيت الآيات الأخيرة قبل الانتقال.' : ''
      });
      pos = { s: ns, a: nf };
    });
    s.surahId = pos.s; s.ayah = pos.a;

    /* واجب لآخر ٣ حصص: الأقدم انتقل للمراجعة في الحصة اللي بعدها، والأخير مفتوح أو مُسلَّم */
    const hwDays = presentDays.slice(-3);
    const lastAyah = SURAH_AYAHS(pos.s);
    hwDays.forEach((date, k) => {
      const from = Math.max(1, Math.min(pos.a - 20 + k * 10, lastAyah));
      const to = Math.min(from + 9, lastAyah);
      const isLast = k === hwDays.length - 1;
      const done = isLast && i % 3 === 2;
      homework.push({
        id: 'h' + (homework.length + 1), studentId: s.id, teacherId: s.teacherId,
        text: SURAH_NAME(pos.s) + ' من ' + from + ' إلى ' + to,
        date, status: isLast ? (done ? 'done' : 'open') : 'carried',
        carriedTo: isLast ? null : hwDays[k + 1],
        submission: done ? {
          date, mode: i % 2 === 0 ? 'rating' : 'mistakes',
          grade: GRADE_CYCLE[i % GRADE_CYCLE.length], mistakes: i % 4, note: ''
        } : null
      });
    });
  });

  /* سجل مدفوعات شهري: الشهر الحالي والشهرين اللي قبله */
  const monthOf = d => d.slice(0, 7);
  const shiftMonth = (key, delta) => {
    const p = key.split('-').map(Number);
    const dt = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1));
    return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1);
  };
  const thisMonth = monthOf(today());
  const months = [shiftMonth(thisMonth, -2), shiftMonth(thisMonth, -1), thisMonth];
  const payments = [];
  students.forEach((s, i) => {
    months.forEach((m, mi) => {
      const paid = mi < 2 ? i % 7 !== 3 : i % 3 !== 0;
      if (!paid) return;
      const day = String(2 + ((i + mi) % 20)).padStart(2, '0');
      /* آخر شهر: بعض الطلاب دفعوا جزء والمتبقي لسه */
      const amount = mi === months.length - 1 && i % 5 === 2 ? Math.round(s.fee / 2) : s.fee;
      payments.push({ id: 'p' + (payments.length + 1), studentId: s.id, month: m, amount, date: m + '-' + day });
    });
  });

  const requests = [
    { id: 'r1', name: 'عبد الرحمن محمود', guardian: 'محمود عبد الرحمن', phone: '01098765432', phones: ['01098765432', '01276543210'], date: daysAgo(1), note: 'مستوى متوسط، يحفظ جزئين.' },
    { id: 'r2', name: 'مروان أشرف', guardian: 'أشرف كمال', phone: '01122334466', phones: ['01122334466'], date: today(), note: 'مبتدئ، يفضّل حصة بعد العصر.' }
  ];

  const admins = [{ id: 'a1', name: 'مدير المركز', phone: '', phones: [], code: '1000' }];

  return {
    center: { name: '', photo: null, phone: '' },
    admins, teachers, students, attendance, sessions, homework, payments, requests, parents: [],
    seq: { admin: 1000, teacher: 2103, student: 3130, parent: 4000 }
  };
}

let DB = null;
let session = null;
let ui = { view: 'home', setPage: null, setFrom: null, ppId: null, search: '', q: {}, att: null, reportId: null, fuStudentId: null, addOpen: false, addAdminOpen: false, editReport: null, day: null, fuAtt: null, delId: null, moveId: null, recs: null, notes: null, repTab: 'daily', repDay: null, month: null, payFor: null, hwStudentId: null, hwText: '', hwFor: null, hwMode: {}, hwValue: {}, hwGrade: {}, spId: null, confirmLogout: false, menuOpen: false, spPage: 0, sheet: null, resetAsk: null };

function load() {
  try { DB = JSON.parse(localStorage.getItem(LS_DATA)); } catch (e) { DB = null; }
  if (!DB || !DB.students || !DB.attendance || !DB.admins || !DB.seq || !DB.sessions || !DB.homework || !DB.payments) { DB = seed(); save(); return; }
  /* ترقية البيانات المحفوظة عند جهاز قديم، من غير ما نمسح اللي المستخدم كتبه */
  if (!DB.center) DB.center = { name: '', photo: null, phone: '' };
  DB.students.forEach((s, i) => {
    if (!Array.isArray(s.days)) s.days = DAY_SETS[i % DAY_SETS.length];
    if (s.studentPhone == null) s.studentPhone = '';
    if (!Array.isArray(s.studentPhones)) s.studentPhones = s.studentPhone ? [s.studentPhone] : [];
    if (s.guardian == null) s.guardian = 'ولي الأمر';
    if (s.fee == null) s.fee = 350;
    if (!Array.isArray(s.guardianPhones)) s.guardianPhones = s.phone ? [s.phone] : [];
  });
  (DB.requests || []).forEach(r => {
    if (!Array.isArray(r.phones)) r.phones = r.phone ? [r.phone] : [];
  });
  DB.homework.forEach(h => { if (!h.status) h.status = 'open'; });
  (DB.teachers || []).forEach(t => { if (!Array.isArray(t.phones)) t.phones = t.phone ? [t.phone] : []; });
  (DB.admins || []).forEach(a => { if (!Array.isArray(a.phones)) a.phones = a.phone ? [a.phone] : []; });
  if (!Array.isArray(DB.parents)) DB.parents = [];
  if (!DB.seq) DB.seq = {};
  if (!DB.seq.parent) DB.seq.parent = 4000;
  save();
}
function save() {
  if (USE_CLOUD && window.TFCloud && TFCloud.isOn()) {
    if (!navigator.onLine && CLOUD_SNAP) {
      toast('أنت غير متصل — التعديل لم يُحفظ');
      DB = JSON.parse(JSON.stringify(CLOUD_SNAP));
      render(false);
      return;
    }
    const prev = CLOUD_SNAP;
    TFCloud.sync(prev, DB)
      .then(() => { CLOUD_SNAP = JSON.parse(JSON.stringify(DB)); tfClearDel(); })
      .catch(err => { toast('تعذّر الحفظ على الخادم'); console.error(err); });
    return;
  }
  try { localStorage.setItem(LS_DATA, JSON.stringify(DB)); } catch (e) {}
}
function saveSession() { try { localStorage.setItem(LS_SESS, JSON.stringify(session)); } catch (e) {} }
function clearSession() { session = null; try { localStorage.removeItem(LS_SESS); } catch (e) {} }

const teacherOf = id => DB.teachers.find(t => t.id === id);
const studentOf = id => DB.students.find(s => s.id === id);
const studentsOf = tid => DB.students.filter(s => s.teacherId === tid);
const parentOf = id => (DB.parents || []).find(p => p.id === id);
const kidsOfParent = p => (p && p.studentIds ? p.studentIds.map(id => studentOf(id)).filter(Boolean) : []);
const attendanceOf = (sid, date) => DB.attendance.find(a => a.studentId === sid && a.date === date);
const sessionsOf = sid => DB.sessions.filter(x => x.studentId === sid).sort((a, b) => b.date.localeCompare(a.date));
const sessionOf = (sid, date) => DB.sessions.find(x => x.studentId === sid && x.date === date);
const lastSession = sid => sessionsOf(sid)[0];
const mistakesLabel = n => {
  n = Number(n) || 0;
  if (n === 0) return 'بدون أخطاء';
  if (n === 1) return 'خطأ واحد';
  if (n === 2) return 'خطأان';
  if (n <= 10) return n + ' أخطاء';
  return n + ' خطأً';
};
const gradeText = r => !r ? '' : (r.grade || (r.mode === 'mistakes' ? mistakesLabel(r.mistakes) : 'ممتاز'));
const monthKey = d => d.slice(0, 7);
const shiftMonthKey = (key, delta) => {
  const p = key.split('-').map(Number);
  const dt = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1));
  return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1);
};
const monthLabel = key => {
  const p = key.split('-').map(Number);
  return MONTHS[p[1] - 1] + ' ' + p[0];
};
const paymentFor = (sid, month) => DB.payments.find(p => p.studentId === sid && p.month === month);
const paidFor = (sid, month) => { const p = paymentFor(sid, month); return p ? (Number(p.amount) || 0) : 0; };
const dueFor = (s, month) => Math.max(0, (s.fee || 0) - paidFor(s.id, month));
const payState = (s, month) => { const paid = paidFor(s.id, month); if (paid <= 0) return 'none'; return dueFor(s, month) > 0 ? 'part' : 'full'; };
const homeworkOf = sid => DB.homework.filter(h => h.studentId === sid).sort((a, b) => b.date.localeCompare(a.date));
const eff = () => (session.role === 'admin' && session.as) ? session.as : { role: session.role, id: session.id };
function nextCode(kind) {
  const used = new Set([].concat(DB.admins, DB.teachers, DB.students).map(x => String(x.code)));
  let n = (DB.seq && DB.seq[kind]) || 1000;
  do { n += 1; } while (used.has(String(n)));
  DB.seq[kind] = n;
  return String(n);
}
const teacherOptions = sel => DB.teachers.map(t =>
  '<option value="' + t.id + '"' + (t.id === sel ? ' selected' : '') + '>' + esc(t.name) + '</option>'
).join('');
const confirmBar = (kind, id) =>
  '<div class="row-panel danger-panel"><span class="lbl">حذف نهائي؟</span>' +
  '<div class="panel-actions">' +
    '<button class="btn danger sm hold" data-hold="650" data-act="do-del" data-kind="' + kind + '" data-id="' + id + '">نعم، احذف<span class="hold-hint">اضغط باستمرار</span></button>' +
    '<button class="btn ghost sm" data-act="cancel-panel">إلغاء</button>' +
  '</div></div>';
const adminOf = id => DB.admins.find(a => a.id === id);

/* ---------- auth ---------- */
function norm(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/^(الشيخ|الشيخة|الأستاذ|الأستاذة|الاستاذ|الاستاذة)\s+/, '')
    .replace(/\s+/g, ' ').trim();
}
function accounts() {
  return [
    ...DB.admins.map(a => ({ role: 'admin', id: a.id, name: a.name, code: a.code })),
    ...DB.teachers.map(t => ({ role: 'teacher', id: t.id, name: t.name, code: t.code })),
    ...DB.students.map(s => ({ role: 'student', id: s.id, name: s.name, code: s.code })),
    ...(DB.parents || []).map(p => ({ role: 'parent', id: p.id, name: p.name, code: p.code }))
  ];
}
function findAccount(name, code) {
  const n = norm(name);
  if (!n) return { err: 'اكتب الاسم والكود.' };
  const all = accounts();
  const exact = all.filter(a => norm(a.name) === n);
  if (exact.length === 1) return exact[0].code === String(code).trim() ? exact[0] : { err: 'الكود غير صحيح.' };
  if (exact.length > 1) {
    const hit = exact.find(a => a.code === String(code).trim());
    return hit || { err: 'هناك أكثر من حساب بهذا الاسم، اكتب الاسم كاملًا.' };
  }
  const first = all.filter(a => norm(a.name).split(' ')[0] === n.split(' ')[0]);
  if (first.length === 1) return first[0].code === String(code).trim() ? first[0] : { err: 'الكود غير صحيح.' };
  if (first.length > 1) return { err: 'هناك أكثر من حساب بهذا الاسم، اكتب الاسم كاملًا.' };
  return { err: 'لا يوجد حساب بهذا الاسم.' };
}

/* ---------- navigation ---------- */
const NAV = {
  admin: [
    { key: 'home', label: 'الرئيسية', ic: 'home' },
    { key: 'requests', label: 'الطلبات', ic: 'inbox' },
    { key: 'reports', label: 'التقارير', ic: 'chart' }
  ],
  teacher: [
    { key: 'home', label: 'الرئيسية', ic: 'home' },
    { key: 'attendance', label: 'الحضور', ic: 'clipboard' },
    { key: 'followup', label: 'المتابعة', ic: 'book' },
    { key: 'report', label: 'التقرير', ic: 'chat' }
  ],
  student: [
    { key: 'card', label: 'بطاقتي', ic: 'card' },
    { key: 'settings', label: 'الإعدادات', ic: 'gear' }
  ],
  parent: [
    { key: 'child', label: 'ابني', ic: 'users' },
    { key: 'settings', label: 'الإعدادات', ic: 'gear' }
  ]
};

function navItems() {
  const role = eff().role;
  return MENU_BY_ROLE[role] || NAV[role] || [];
}
function isNavActive(key) {
  if (ui.view === key) return true;
  if (key === 'students' && ui.view === 'spage') return true;
  if (key === 'parents' && ui.view === 'ppage') return true;
  return false;
}
function renderNav() {
  const nav = $('#nav');
  if (!nav) return;
  const items = navItems();
  nav.innerHTML = '<span class="nav-pill" aria-hidden="true"></span>' + items.map(it =>
    '<button type="button" data-act="tab" data-view="' + it.key + '" aria-current="' + (isNavActive(it.key) ? 'page' : 'false') + '">' +
      icon(it.ic) + '<span class="nlabel">' + it.label + '</span>' +
      (it.count ? '<span class="mcount">' + it.count() + '</span>' : '') +
    '</button>'
  ).join('');
  requestAnimationFrame(positionNavPill);
}
function positionNavPill() {
  const nav = $('#nav'); if (!nav) return;
  const pill = nav.querySelector('.nav-pill');
  const cur = nav.querySelector('button[aria-current="page"]');
  if (!pill) return;
  if (!cur) { pill.style.opacity = 0; return; }
  pill.style.opacity = 1;
  pill.style.height = cur.offsetHeight + 'px';
  pill.style.transform = 'translateY(' + cur.offsetTop + 'px)';
}

/* ---------- header menu (⋮) ---------- */
const MENU_BY_ROLE = {
  admin: [
    { key: 'home', label: 'الرئيسية', ic: 'home' },
    { key: 'students', label: 'الطلاب', ic: 'users', count: () => DB.students.length },
    { key: 'teachers', label: 'المحفظون', ic: 'teacher', count: () => DB.teachers.length },
    { key: 'parents', label: 'أولياء الأمور', ic: 'users', count: () => (DB.parents || []).length },
    { key: 'admins', label: 'الإداريون', ic: 'shield', count: () => DB.admins.length },
    { key: 'requests', label: 'الطلبات', ic: 'inbox' },
    { key: 'reports', label: 'التقارير', ic: 'chart' },
    { key: 'money', label: 'الفلوس والمتأخرات', ic: 'card' },
    { key: 'audit', label: 'سجل التغييرات', ic: 'clock' },
    { key: 'settings', label: 'الإعدادات', ic: 'gear' }
  ],
  teacher: [
    { key: 'home', label: 'الرئيسية', ic: 'home' },
    { key: 'students', label: 'طلبتي', ic: 'users', count: () => studentsOf(eff().id).length },
    { key: 'attendance', label: 'الحضور', ic: 'clipboard' },
    { key: 'followup', label: 'المتابعة', ic: 'book' },
    { key: 'report', label: 'التقرير', ic: 'chat' },
    { key: 'settings', label: 'الإعدادات', ic: 'gear' }
  ],
  parent: [
    { key: 'child', label: 'ابني', ic: 'users' },
    { key: 'settings', label: 'الإعدادات', ic: 'gear' }
  ],
  student: [
    { key: 'card', label: 'بطاقتي', ic: 'card' },
    { key: 'settings', label: 'الإعدادات', ic: 'gear' }
  ]
};

function renderMenu() {
  const side = $('#side'), scrim = $('#sideScrim'), btn = $('#menuBtn');
  const open = !!ui.menuOpen;
  if (side) side.classList.toggle('open', open);
  if (scrim) scrim.classList.toggle('on', open);
  if (btn) { btn.hidden = false; btn.setAttribute('aria-expanded', String(open)); }
  document.body.classList.toggle('nav-open', open);
  if (open) requestAnimationFrame(positionNavPill);
}

/* ---------- small pieces ---------- */
const qOf = k => (ui.q && ui.q[k]) || '';
const setQ = (k, v) => { ui.q = ui.q || {}; ui.q[k] = v; };
const hits = (q, ...fields) => !q || fields.some(f => norm(f || '').includes(q));
const searchBox = (k, ph) =>
  '<div class="search">' + icon('search') +
    '<input id="q" data-q="' + k + '" type="text" placeholder="' + ph + '" value="' + esc(qOf(k)) + '" autocomplete="off">' +
    (qOf(k) ? '<button class="qclear" data-act="q-clear" data-q="' + k + '" aria-label="مسح البحث">' + icon('x') + '</button>' : '') +
  '</div>';

const kpi = (label, ic, value, hint, cls = '') =>
  '<div class="kpi ' + cls + '"><div class="k-label">' + icon(ic) + label + '</div>' +
  '<div class="k-value">' + value + '</div>' + (hint ? '<div class="k-hint">' + hint + '</div>' : '') + '</div>';

const empty = (ic, title, sub) =>
  '<div class="empty"><div class="ic">' + icon(ic) + '</div><b>' + title + '</b><span>' + sub + '</span></div>';

const dlRow = (k, v) => '<div class="dl-row"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>';

const attBadge = st => st === 'present' ? '<span class="badge ok">حاضر</span>'
  : st === 'absent' ? '<span class="badge miss">غائب</span>'
  : '<span class="badge">لم يُسجَّل</span>';

const codeBadge = code => '<span class="code">' + esc(code) + '</span>';

/* ---------- admin: home ---------- */
function viewAdminHome() {
  const reqRows = DB.requests.slice(0, 3).map(r =>
    '<div class="row">' + av(r) +
    '<div class="main"><div class="title">' + esc(r.name) + '</div>' +
    '<div class="meta">ولي الأمر: ' + esc(r.guardian) + ' · ' + esc(r.phone) + '</div></div>' +
    '<div class="trail"><span class="badge info">جديد</span></div></div>'
  ).join('');

  const teacherRows = DB.teachers.map(t => {
    const n = studentsOf(t.id).length;
    return '<div class="row">' + av(t) +
      '<div class="main"><div class="title">' + esc(t.name) + '</div>' +
      '<div class="meta">' + n + ' ' + arN(n, 'طالب', 'طالبان', 'طلاب', 'طالبًا') + ' · ' + esc(t.phone) + '</div></div>' +
      '<div class="trail">' + codeBadge(t.code) + '</div></div>';
  }).join('');

  return '<div class="page-head"><h2>لوحة الإدارة</h2><p>الطلاب والمحفظون وطلبات التسجيل</p></div>' +
    setupCard() +
    '<div class="kpis three">' +
      kpi('الطلاب', 'users', DB.students.length, 'مسجّلون في المركز') +
      kpi('المحفظون', 'teacher', DB.teachers.length, 'كل طالب تابع لمحفظه') +
      kpi('طلبات جديدة', 'inbox', DB.requests.length, 'بانتظار المراجعة', DB.requests.length ? 'warn' : '') +
    '</div>' +
    '<div class="split" style="margin-top:18px">' +
      '<div class="sec">' +
        '<div class="sec-head"><h3>طلبات تسجيل جديدة</h3><button data-act="go" data-view="requests">عرض الكل</button></div>' +
        '<div class="list">' + (reqRows || empty('inbox', 'لا توجد طلبات جديدة', 'كل الطلبات تمت مراجعتها.')) + '</div>' +
      '</div>' +
      '<div class="sec">' +
        '<div class="sec-head"><h3>المحفظون</h3><button data-act="go" data-view="teachers">إدارة المحفظين</button></div>' +
        '<div class="list">' + teacherRows + '</div>' +
      '</div>' +
    '</div>';
}

/* ---------- admin: students ---------- */
function viewAdminStudents() {
  const q = norm(qOf('students'));
  const list = DB.students.filter(s => hits(q, s.name, s.code, teacherOf(s.teacherId).name));
  const rows = list.map(s => {
    const moving = ui.moveId === s.id;
    return '<div class="row col">' +
      '<div class="row-top tappable" data-act="open-spage" data-id="' + s.id + '">' +
        av(s) +
        '<div class="main"><div class="title">' + esc(s.name) + '</div>' +
        '<div class="meta">' + esc(teacherOf(s.teacherId).name) + ' · كود ' + esc(s.code) + '</div>' +
        '<div class="meta">أيام الحضور: ' + esc(daysLabel(s.days)) + '</div></div>' +
        '<div class="trail acts">' +
          '<button class="act" data-act="edit-person" data-role="student" data-id="' + s.id + '" title="تعديل بيانات الطالب">' + icon('gear') + '<span>تعديل</span></button>' +
          '<button class="act" data-act="reset-pw" data-id="' + s.id + '" data-name="' + esc(s.name) + '" title="إعادة تعيين كلمة السر">' + icon('key') + '<span>كلمة السر</span></button>' +
          '<button class="act" data-act="open-student" data-id="' + s.id + '" title="فتح واجهة الطالب">' + icon('external') + '<span>فتح</span></button>' +
          '<button class="act" data-act="ask-move" data-id="' + s.id + '" title="نقل إلى محفظ آخر">' + icon('swap') + '<span>نقل</span></button>' +
          '<button class="act danger" data-act="ask-del" data-kind="student" data-id="' + s.id + '" title="حذف الطالب">' + icon('trash') + '<span>حذف</span></button>' +
        '</div>' +
      '</div>' +
      (moving ? '<div class="row-panel">' +
        '<span class="lbl">نقل الطالب إلى</span>' +
        '<select id="mvTeacher">' + teacherOptions(s.teacherId) + '</select>' +
        '<div class="panel-actions">' +
          '<button class="btn primary sm" data-act="do-move" data-id="' + s.id + '">نقل</button>' +
          '<button class="btn ghost sm" data-act="cancel-panel">إلغاء</button>' +
        '</div>' +
      '</div>' : '') +
      (ui.delId === s.id ? confirmBar('student', s.id) : '') +
    '</div>';
  }).join('');

  const form = ui.addOpen ? (
    '<div class="form-card">' +
      '<h3>إضافة طالب جديد</h3>' +
      '<label class="field"><span>اسم الطالب</span><input id="nsName" type="text" placeholder="الاسم الكامل"></label>' +
      '<label class="field"><span>المحفظ</span><select id="nsTeacher">' + teacherOptions(null) + '</select></label>' +
      '<div class="field"><span>أرقام الطالب</span>' + phoneList('news', ['']) + '</div>' +
      '<div class="field"><span>أرقام ولي الأمر</span>' + phoneList('new', ['']) + '</div>' +
      '<div class="field"><span>أيام الحضور</span>' + dayPicker('new', [0, 2, 4]) + '</div>' +
      '<label class="field"><span>الاشتراك الشهري (ج.م)</span><input id="nsFee" type="number" min="0" inputmode="numeric" value="350" dir="ltr"></label>' +
      '<div class="form-actions">' +
        '<button class="btn primary" data-act="add-student">إضافة الطالب</button>' +
        '<button class="btn ghost" data-act="toggle-add">إلغاء</button>' +
      '</div>' +
      '<p class="demo-note">أيام الحضور والاشتراك الشهري يحددهم المركز، ويُصدر النظام كود دخول خاصًا بالطالب بعد الإضافة.</p>' +
    '</div>'
  ) : '';

  const impBar = '<div class="tool-row">' +
    '<button class="btn ghost sm" data-act="exp-students">' + icon('download') + 'تصدير CSV</button>' +
    '<button class="btn ghost sm" data-act="imp-open">' + icon('plus') + 'استيراد من ملف</button>' +
  '</div>';
  return '<div class="page-head"><h2>الطلاب</h2><p>' + DB.students.length + ' ' + arN(DB.students.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا') + ' مسجّل في المركز</p></div>' +
    '<button class="add-toggle" data-act="toggle-add">' + icon('plus') + 'إضافة طالب</button>' +
    impBar +
    (ui.impOpen ? importPanel() : '') +
    form +
    searchBox('students', 'ابحث بالاسم أو المحفظ أو الكود') +
    '<div class="list">' + (rows || (q ? empty('search', 'لا يوجد طالب بهذا الاسم', 'جرّب اسمًا آخر أو امسح البحث.')
      : empty('users', 'لا يوجد طلاب بعد', 'اضغط «إضافة طالب» فوق لتسجيل أول طالب في المركز.'))) + '</div>';
}


/* ---------- CSV / Excel: تصدير واستيراد ---------- */
const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvText(rows) {
  return '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function downloadText(name, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
/* ---------- حقل تاريخ بشكل عربي ---------- */
function dateLabel(v) {
  if (!v) return '';
  try { return fmtShort(v) + ' ' + utcDate(v).getUTCFullYear(); } catch (e) { return v; }
}
function dateInput(id, value, extra) {
  const v = value || '';
  return '<div class="date-wrap">' +
    '<span class="date-show' + (v ? '' : ' is-empty') + '">' + (v ? esc(dateLabel(v)) : 'اختر التاريخ') + '</span>' +
    icon('clock') +
    '<input type="date"' + (id ? ' id="' + id + '"' : '') + ' value="' + esc(v) + '"' + (extra || '') + '>' +
  '</div>';
}
const csvCode = s => parseInt(s.code, 10) || 0;
function exportStudentsCsv() {
  const head = ['الكود', 'اسم الطالب', 'المحفظ', 'أيام الحضور', 'الاشتراك', 'الجزء', 'اسم ولي الأمر', 'رقم ولي الأمر', 'رقم الطالب'];
  const rows = DB.students.slice().sort((a, b) => csvCode(a) - csvCode(b)).map(s => {
    const t = teacherOf(s.teacherId);
    return [s.code || '', s.name, t ? t.name : '',
      (s.days || []).map(d => DAY_NAMES[d]).join('، '), s.fee || 0, s.juz || '',
      s.guardian || '', (s.guardianPhones || []).join(' / '), (s.studentPhones || []).join(' / ')];
  });
  downloadText('tahfeez-students-' + today() + '.csv', csvText([head].concat(rows)));
  toast('تم تصدير ' + DB.students.length + ' طالب');
}
function exportPaymentsCsv() {
  const head = ['الشهر', 'الكود', 'اسم الطالب', 'المحفظ', 'المبلغ', 'تاريخ الدفع'];
  const rows = DB.payments.slice().sort((a, b) => (b.month || '').localeCompare(a.month || '')).map(p => {
    const s = studentOf(p.studentId);
    const t = s ? teacherOf(s.teacherId) : null;
    return [p.month || '', s ? s.code : '', s ? s.name : '', t ? t.name : '', p.amount || 0, p.date || ''];
  });
  downloadText('tahfeez-payments-' + today() + '.csv', csvText([head].concat(rows)));
  toast('تم تصدير ' + DB.payments.length + ' ' + arN(DB.payments.length, 'دفعة', 'دفعتين', 'دفعات', 'دفعة'));
}
function parseCsv(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const first = (text.split(/\r?\n/)[0] || '');
  const count = ch => first.split(ch).length;
  const delim = count('\t') > count(',') ? '\t' : (count(';') > count(',') ? ';' : ',');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('no-inflate');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unzip(buf) {
  const b = new Uint8Array(buf);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('bad-zip');
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const out = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (off + 46 > b.length || dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true);
    const csize = dv.getUint32(off + 20, true);
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const cmtLen = dv.getUint16(off + 32, true);
    const lho = dv.getUint32(off + 42, true);
    const name = dec.decode(b.subarray(off + 46, off + 46 + nameLen));
    const lNameLen = dv.getUint16(lho + 26, true);
    const lExtraLen = dv.getUint16(lho + 28, true);
    const start = lho + 30 + lNameLen + lExtraLen;
    const raw = b.subarray(start, start + csize);
    out[name] = method === 0 ? raw : await inflateRaw(raw);
    off += 46 + nameLen + extraLen + cmtLen;
  }
  return out;
}
const xmlUnesc = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function xlsxRows(files) {
  const sheet = Object.keys(files).find(n => /^xl\/worksheets\/sheet1\.xml$/.test(n)) || Object.keys(files).find(n => /^xl\/worksheets\/.*\.xml$/.test(n));
  if (!sheet) throw new Error('no-sheet');
  const dec = new TextDecoder();
  const shared = [];
  if (files['xl/sharedStrings.xml']) {
    const xml = dec.decode(files['xl/sharedStrings.xml']);
    const si = /<si[\s\S]*?<\/si>/g;
    let m;
    while ((m = si.exec(xml))) {
      shared.push(xmlUnesc([...m[0].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
    }
  }
  const xml = dec.decode(files[sheet]);
  const rows = [];
  const rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(xml))) {
    const cells = [];
    const cRe = /<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cRe.exec(rm[1]))) {
      const attrs = cm[1] || '', inner = cm[2] || '';
      const ref = (attrs.match(/r="([A-Z]+)\d+"/) || [])[1] || '';
      let col = 0;
      for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64);
      col = col ? col - 1 : cells.length;
      const t = (attrs.match(/t="([^"]+)"/) || [])[1];
      let val = '';
      if (t === 's') { const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; val = shared[Number(v)] || ''; }
      else if (t === 'inlineStr') val = xmlUnesc([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
      else { const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; val = v == null ? '' : xmlUnesc(v); }
      cells[col] = val;
    }
    rows.push(cells.map(x => (x == null ? '' : String(x))));
  }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
const normHead = h => String(h == null ? '' : h).trim().toLowerCase()
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[^\w\u0600-\u06FF ]/g, ' ').replace(/\s+/g, ' ').trim();
const IMPORT_COLS = {
  name: ['اسم الطالب', 'الاسم', 'name', 'student name', 'student'],
  teacher: ['المحفظ', 'المعلم', 'teacher'],
  code: ['الكود', 'كود', 'كود الدخول', 'code'],
  days: ['أيام الحضور', 'الايام', 'ايام الحضور', 'days'],
  fee: ['الاشتراك', 'الاشتراك الشهري', 'fee'],
  juz: ['الجزء', 'juz'],
  guardian: ['اسم ولي الامر', 'ولي الامر', 'guardian'],
  gphone: ['رقم ولي الامر', 'ارقام ولي الامر', 'جوال ولي الامر', 'guardian phone'],
  sphone: ['رقم الطالب', 'ارقام الطالب', 'جوال الطالب', 'student phone']
};
function parseDaysCell(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  if (/^[0-6](\s*[,،\-/ ]\s*[0-6])*$/.test(s)) {
    return [...new Set(s.split(/[^0-6]/).filter(x => x !== '').map(Number))].sort();
  }
  const map = { 'الاحد': 0, 'احد': 0, 'الاثنين': 1, 'الاتنين': 1, 'اثنين': 1, 'الثلاثاء': 2, 'ثلاثاء': 2, 'الاربعاء': 3, 'اربعاء': 3, 'الخميس': 4, 'خميس': 4, 'الجمعه': 5, 'جمعه': 5, 'السبت': 6, 'سبت': 6 };
  const out = [];
  s.split(/[,،/]+|\s+و\s*|\s+/).map(normHead).filter(Boolean).forEach(x => {
    if (x in map && out.indexOf(map[x]) < 0) out.push(map[x]);
  });
  return out.length ? out.sort() : null;
}
function buildImport(rows) {
  const header = rows[0] || [];
  const map = {};
  header.forEach((h, i) => {
    const n = normHead(h);
    Object.keys(IMPORT_COLS).forEach(k => {
      if (map[k] == null && IMPORT_COLS[k].some(a => normHead(a) === n)) map[k] = i;
    });
  });
  const teachers = {};
  DB.teachers.forEach(t => { teachers[normHead(t.name)] = t; });
  const usedCodes = new Set(DB.students.map(s => String(s.code)));
  const usedNames = new Set(DB.students.map(s => normHead(s.name) + '|' + String(s.teacherId)));
  const recs = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = k => (map[k] == null || r[map[k]] == null) ? '' : String(r[map[k]]).trim();
    const rec = {
      line: i + 1, name: get('name'), teacherName: get('teacher'), code: get('code'),
      days: parseDaysCell(get('days')), fee: Math.max(0, Number(get('fee')) || 350),
      juz: Math.max(1, Number(get('juz')) || 1), guardian: get('guardian'),
      gphone: get('gphone'), sphone: get('sphone'), problems: [], note: ''
    };
    if (rec.name.length < 3) rec.problems.push('الاسم ناقص');
    const t = rec.teacherName ? teachers[normHead(rec.teacherName)] : (DB.teachers.length === 1 ? DB.teachers[0] : null);
    if (!t) rec.problems.push(rec.teacherName ? 'المحفظ «' + rec.teacherName + '» غير موجود' : 'المحفظ غير محدد');
    else rec.teacherId = t.id;
    if (rec.code && usedCodes.has(rec.code)) rec.problems.push('الكود مستخدم بالفعل');
    if (rec.name.length >= 3 && t && usedNames.has(normHead(rec.name) + '|' + String(t.id))) rec.problems.push('الطالب مسجّل بالفعل مع نفس المحفظ');
    if (!rec.days) {
      rec.days = [0, 2, 4];
      if (get('days')) rec.note = 'أيام غير مفهومة — استخدمنا الافتراضي';
    }
    recs.push(rec);
  }
  let next = Number(nextCode('student'));
  recs.forEach(rec => {
    if (rec.problems.length) return;
    if (!rec.code) {
      while (usedCodes.has(String(next))) next += 1;
      rec.code = String(next);
      next += 1;
    }
    usedCodes.add(String(rec.code));
    usedNames.add(normHead(rec.name) + '|' + String(rec.teacherId));
  });
  const ready = recs.filter(r => !r.problems.length).length;
  return { header: header.map(h => String(h)), mapped: map, recs: recs, ready: ready, skipped: recs.length - ready };
}
async function handleImportFile(file) {
  const nm = String(file.name || '').toLowerCase();
  try {
    let rows;
    if (nm.endsWith('.xlsx')) rows = xlsxRows(await unzip(await file.arrayBuffer()));
    else if (nm.endsWith('.xls')) { toast('صيغة xls القديمة غير مدعومة — احفظ الملف xlsx أو csv'); return; }
    else rows = parseCsv(await file.text());
    if (rows.length < 2) { toast('الملف فاضي أو فيه سطر عناوين بس'); return; }
    const built = buildImport(rows);
    if (built.mapped.name == null) { toast('مفيش عمود «اسم الطالب» في الملف'); return; }
    ui.imp = { file: file.name, built: built };
    ui.impOpen = true;
    render(false);
  } catch (e) {
    console.error(e);
    toast('تعذّر قراءة الملف — تأكد إنه CSV أو Excel سليم');
  }
}
async function commitImport() {
  const built = ui.imp && ui.imp.built;
  if (!built) return;
  const ready = built.recs.filter(r => !r.problems.length);
  if (!ready.length) { toast('مفيش صفوف جاهزة للإضافة'); return; }
  const stamp = Date.now().toString(36).slice(-4);
  ready.forEach((r, i) => {
    const id = 's' + (DB.students.length + 1) + '_' + stamp + i.toString(36);
    DB.students.push({
      id: id, name: r.name, teacherId: r.teacherId, juz: r.juz, surahId: 1, ayah: 1, code: r.code,
      guardian: r.guardian || 'ولي الأمر', phone: r.gphone || '',
      guardianPhones: r.gphone ? [r.gphone] : [], studentPhone: r.sphone || '',
      studentPhones: r.sphone ? [r.sphone] : [], days: r.days, fee: r.fee
    });
  });
  const want = ready.map(r => String(r.code));
  ui.imp = null; ui.impOpen = false;
  if (USE_CLOUD && window.TFCloud && TFCloud.isOn()) {
    toast('جاري إضافة ' + ready.length + ' طالب على الخادم...');
    const prev = CLOUD_SNAP;
    try {
      await TFCloud.sync(prev, DB);
      DB = await TFCloud.loadAll();
      CLOUD_SNAP = JSON.parse(JSON.stringify(DB));
      render(false);
      const have = new Set(DB.students.map(s => String(s.code)));
      const missed = want.filter(c => !have.has(c)).length;
      toast(missed ? 'أُضيف ' + (want.length - missed) + ' من ' + want.length + ' — ' + missed + ' لم يُضف' : 'تمت إضافة ' + want.length + ' طالب');
    } catch (e) {
      console.error(e);
      DB = await TFCloud.loadAll().catch(() => DB);
      CLOUD_SNAP = JSON.parse(JSON.stringify(DB));
      render(false);
      toast('تعذّر الاستيراد على الخادم — راجع القائمة');
    }
    return;
  }
  save(); render(false);
  toast('تمت إضافة ' + ready.length + ' طالب');
}
function importTemplateCsv() {
  const head = ['اسم الطالب', 'المحفظ', 'أيام الحضور', 'الاشتراك', 'كود', 'اسم ولي الأمر', 'رقم ولي الأمر', 'رقم الطالب', 'الجزء'];
  const t = DB.teachers[0];
  const sample = ['محمد أحمد', t ? t.name : 'اسم المحفظ', 'الأحد، الثلاثاء، الخميس', '350', '', 'أحمد محمد', '01012345678', '', '1'];
  downloadText('tahfeez-import-template.csv', csvText([head, sample]));
  toast('نزل نموذج CSV — املأه وارفعه تاني');
}
function importPanel() {
  const st = ui.imp;
  if (!st) {
    return '<div class="form-card">' +
      '<h3>استيراد طلاب من ملف</h3>' +
      '<p class="demo-note">CSV أو Excel (xlsx). الأعمدة المطلوبة: «اسم الطالب» و«المحفظ». الاختياري: أيام الحضور، الاشتراك، الكود، اسم ولي الأمر، رقم ولي الأمر، رقم الطالب، الجزء. الكود الفاضي بيتولّد تلقائيًا.</p>' +
      '<label class="field"><span>الملف</span><input id="impFile" type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>' +
      '<div class="form-actions">' +
        '<button class="btn ghost" data-act="imp-template">تنزيل نموذج CSV</button>' +
        '<button class="btn ghost" data-act="imp-close">إلغاء</button>' +
      '</div>' +
      '<p class="demo-note">مفيش أي حاجة بتتحفظ قبل ما تراجع الصفوف وتأكد.</p>' +
    '</div>';
  }
  const b = st.built;
  const ready = b.recs.filter(r => !r.problems.length);
  const skipped = b.recs.filter(r => r.problems.length);
  const cap = 60;
  const cell = (v) => '<td>' + esc(v == null || v === '' ? '—' : v) + '</td>';
  const readyTable = ready.length ? '<div class="doc-table-wrap"><table class="doc-table"><thead><tr>' +
      '<th>السطر</th><th>الطالب</th><th>المحفظ</th><th>الأيام</th><th>الاشتراك</th><th>الكود</th></tr></thead><tbody>' +
      ready.slice(0, cap).map(r => '<tr><td>' + r.line + '</td>' + cell(r.name) + cell((teacherOf(r.teacherId) || {}).name) +
        cell(r.days.map(d => DAY_NAMES[d]).join('، ')) + cell(r.fee) + cell(r.code) + '</tr>').join('') +
      '</tbody></table></div>' + (ready.length > cap ? '<p class="demo-note">معروض أول ' + cap + ' صف من ' + ready.length + '.</p>' : '')
    : '<p class="demo-note">مفيش صفوف جاهزة.</p>';
  const skippedTable = skipped.length ? '<h4 style="margin:14px 0 6px">صفوف هتتخطى</h4><div class="doc-table-wrap"><table class="doc-table"><thead><tr>' +
      '<th>السطر</th><th>الطالب</th><th>السبب</th></tr></thead><tbody>' +
      skipped.slice(0, cap).map(r => '<tr><td>' + r.line + '</td>' + cell(r.name) + '<td>' + esc(r.problems.join(' · ')) + '</td></tr>').join('') +
      '</tbody></table></div>' + (skipped.length > cap ? '<p class="demo-note">معروض أول ' + cap + ' صف من ' + skipped.length + '.</p>' : '')
    : '';
  const notes = b.recs.filter(r => r.note).length;
  return '<div class="form-card">' +
    '<h3>مراجعة الاستيراد — ' + esc(st.file) + '</h3>' +
    '<div class="kpis two" style="margin:10px 0 12px">' +
      kpi('جاهز للإضافة', 'check', String(ready.length), 'صف سليم') +
      kpi('هيتخطى', 'alert', String(skipped.length), 'فيه مشكلة', skipped.length ? 'warn' : '') +
    '</div>' +
    (notes ? '<p class="demo-note">' + notes + ' صف فيه ملاحظة (زي أيام غير مفهومة) — هنستخدم القيمة الافتراضية.</p>' : '') +
    readyTable + skippedTable +
    '<div class="form-actions" style="margin-top:12px">' +
      '<button class="btn primary" data-act="imp-confirm"' + (ready.length ? '' : ' disabled') + '>تأكيد إضافة ' + ready.length + ' طالب</button>' +
      '<button class="btn ghost" data-act="imp-close">إلغاء</button>' +
    '</div>' +
    '<p class="demo-note">مفيش حاجة اتسجلت لحد دلوقتي — التأكيد هو اللي بيكتب.</p>' +
  '</div>';
}

/* ---------- admin: one student page ---------- */
function recentMonths(n) {
  const base = monthKey(today()).split('-').map(Number);
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(base[0], base[1] - 1 - i, 1));
    out.push(d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1));
  }
  return out;
}

function studentDayList(sid) {
  const set = {};
  DB.attendance.filter(a => a.studentId === sid).forEach(a => { set[a.date] = 1; });
  DB.sessions.filter(f => f.studentId === sid).forEach(f => { set[f.date] = 1; });
  DB.homework.filter(h => h.studentId === sid).forEach(h => { set[h.date] = 1; });
  set[today()] = 1;
  return Object.keys(set).sort((a, b) => b.localeCompare(a));
}

function dayCard(sid, d, editable) {
  const a = attendanceOf(sid, d);
  const ses = sessionOf(sid, d);
  const hws = DB.homework.filter(h => h.studentId === sid && h.date === d);
  const status = a ? a.status : null;
  const head = '<div class="feed-head">' +
    '<div class="feed-date"><b>' + fmtHijriShort(d) + '</b><span>' + fmtLong(d) + '</span></div>' +
    '<div class="feed-actions">' + attBadge(status) +
      (editable ? '<button class="icon-btn" data-act="edit-record" data-id="' + sid + '" data-date="' + d + '" title="تعديل اليوم" aria-label="تعديل اليوم">' + icon('gear') + '</button>' : '') +
    '</div>' +
  '</div>';
  if (status === 'absent') {
    return '<div class="card feed-card absent" id="d-' + d + '">' + head + '</div>';
  }
  const recs = ses && ses.recitations.length
    ? ses.recitations.map(r => '<div class="daily-rec"><span>' + esc(r.text) + '</span><b>' + esc(gradeText(r)) + '</b></div>').join('')
    : '';
  const hwBlock = hws.map(h =>
    '<div class="feed-hw"><span>الواجب: ' + esc(h.text) + '</span>' +
      (h.status === 'done' && h.submission
        ? '<b>سلّمه في ' + fmtShort(h.submission.date) + ' — ' + esc(gradeText(h.submission)) + '</b>'
        : h.status === 'carried'
          ? '<b class="wait">انتقل للمراجعة في ' + fmtShort(h.carriedTo || d) + '</b>'
          : '<b class="wait">بانتظار التسليم</b>') +
      (editable ? '<button class="icon-btn sm" data-act="edit-hw" data-id="' + h.id + '" title="تعديل الواجب" aria-label="تعديل الواجب">' + icon('gear') + '</button>' : '') +
    '</div>').join('');
  const notes = ses && ses.notes ? '<div class="feed-notes">ملاحظات: ' + esc(ses.notes) + '</div>' : '';
  const empty = !recs && !hwBlock && !notes
    ? '<div class="hint">' + (status === 'present' ? 'حاضر، ولا يوجد تسميع مسجّل في هذا اليوم.' : 'لم يُسجَّل محتوى لهذا اليوم.') + '</div>'
    : '';
  return '<div class="card feed-card ' + (status === 'present' ? 'present' : 'unknown') + '" id="d-' + d + '">' +
    head + recs + hwBlock + notes + empty + '</div>';
}

function viewAdminStudentPage() {
  const s = studentOf(ui.spId);
  const isTeacher = eff().role === 'teacher';
  const canEdit = eff().role === 'admin';
  if (!s || (isTeacher && s.teacherId !== eff().id)) return isTeacher ? viewTeacherStudents() : viewAdminStudents();
  const t = teacherOf(s.teacherId);
  const atts = DB.attendance.filter(a => a.studentId === s.id);
  const present = atts.filter(a => a.status === 'present').length;
  const absent = atts.filter(a => a.status === 'absent').length;
  const sess = sessionsOf(s.id);
  const recCount = sess.reduce((n, x) => n + x.recitations.length, 0);
  const allDays = studentDayList(s.id);
  const per = 7;
  const page = ui.spPage || 0;
  const maxPage = Math.max(0, Math.ceil(allDays.length / per) - 1);
  const p2 = Math.min(page, maxPage);
  const shown = allDays.slice(p2 * per, p2 * per + per);
  const months = recentMonths(3);

  const strip = '<div class="daystrip">' +
    '<button class="daynav" data-act="sp-page" data-step="1" aria-label="أيام أقدم" title="أيام أقدم"' + (p2 >= maxPage ? ' disabled' : '') + '>' + icon('chevL') + '</button>' +
    '<div class="daystrip-scroll">' + shown.map(d =>
      '<button class="day-chip" data-act="sp-jump" data-date="' + d + '">' +
        '<span>' + DAYS[utcDate(d).getUTCDay()] + '</span><b>' + utcDate(d).getUTCDate() + '</b><i>' + fmtHijriShort(d).replace(/ \d{4}.*/, '') + '</i>' +
      '</button>').join('') + '</div>' +
    '<button class="daynav" data-act="sp-page" data-step="-1" aria-label="أيام أحدث" title="أيام أحدث"' + (p2 <= 0 ? ' disabled' : '') + '>' + icon('chevR') + '</button>' +
  '</div>';

  const payRows = months.map(m => {
    const p = DB.payments.find(x => x.studentId === s.id && x.month === m);
    const paid = paidFor(s.id, m);
    const due = dueFor(s, m);
    return '<div class="row flat" style="padding:9px 11px">' +
      '<div class="main"><div class="title" style="font-weight:500">' + monthLabel(m) + '</div>' +
      '<div class="meta">' + (s.fee || 0) + ' ج.م · مدفوع ' + paid + ' ج.م · متبقي ' + due + ' ج.م' + (p ? ' · ' + fmtShort(p.date) : '') + '</div></div>' +
      '<div class="trail">' + (paid > 0 ? (due > 0 ? '<span class="badge due">متبقي ' + due + '</span>' : '<span class="badge ok">مكتمل</span>') : '<span class="badge">لم يُدفع</span>') +
        (canEdit ? '<button class="act" data-act="edit-payment" data-id="' + s.id + '" data-month="' + m + '" title="تعديل الدفع">' + icon('gear') + '<span>تعديل</span></button>' : '') +
      '</div>' +
    '</div>';
  }).join('');

  return '<button class="btn ghost sm" data-act="tab" data-view="students" style="margin-bottom:12px">' + icon('chevR') + 'رجوع للطلاب</button>' +
    '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        av(s) +
        '<div class="main"><div class="title">' + esc(s.name) + '</div>' +
        '<div class="meta">' + esc(t ? t.name : '—') + '</div>' +
        '<div class="meta" style="margin-top:3px">أيام الحضور: ' + esc(daysLabel(s.days)) + '</div>' +
        '<div class="meta" style="margin-top:3px">ولي الأمر: ' + esc(s.guardian || '—') + ' · ' + esc(phonesLabel(s.guardianPhones)) + '</div>' +
        '<div class="meta" style="margin-top:3px">كود الدخول ' + esc(s.code) + ' · هاتف الطالب: ' + esc(phonesLabel(s.studentPhones)) + '</div></div>' +
        '<div class="trail acts">' +
          (canEdit ? '<button class="act" data-act="edit-person" data-role="student" data-id="' + s.id + '" title="تعديل بيانات الطالب">' + icon('gear') + '<span>تعديل</span></button>' : '') +
          (isTeacher ? '' : '<button class="act" data-act="open-student" data-id="' + s.id + '" title="فتح واجهة الطالب">' + icon('external') + '<span>فتح</span></button>') +
        '</div>' +
      '</div>' +
    '</div>' +
    (canEdit
      ? '<div class="row-actions" style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' +
          '<button class="btn ghost sm" data-act="edit-record" data-id="' + s.id + '" data-date="' + today() + '">' + icon('plus') + 'تسجيل أو تعديل يوم</button>' +
          '<button class="btn ghost sm" data-act="edit-person" data-role="student" data-id="' + s.id + '">' + icon('gear') + 'تعديل البيانات</button>' +
          '<button class="btn ghost sm" data-act="pdf" data-kind="student" data-id="' + s.id + '">' + icon('chart') + 'تقرير PDF</button>' +
        '</div>'
      : '') +
    '<div class="kpis three" style="margin:14px 0">' +
      kpi('حاضر', 'check', present, 'يوم مسجّل') +
      kpi('غائب', 'alert', absent, 'يوم مسجّل', absent ? 'warn' : '') +
      kpi('تسميعات', 'book', recCount, 'في ' + sess.length + ' ' + arN(sess.length, 'حصة', 'حصتين', 'حصص', 'حصة')) +
    '</div>' +
    strip +
    '<div class="day-feed">' + shown.map(d => dayCard(s.id, d, canEdit)).join('') + '</div>' +
    '<div class="sec-head"><h3>المدفوعات</h3><span class="hint">آخر ٣ شهور</span></div>' +
    '<div class="list">' + payRows + '</div>';
}

/* ---------- admin: teachers ---------- */
function viewAdminTeachers() {
  const q = norm(qOf('teachers'));
  const cards = DB.teachers.filter(t => hits(q, t.name, t.phone, (t.phones || []).join(' '), t.code)).map(t => {
    const st = studentsOf(t.id);
    const names = st.slice(0, 6).map(s => '<span class="badge">' + esc(s.name) + '</span>').join(' ') +
      (st.length > 6 ? ' <span class="badge">+' + (st.length - 6) + '</span>' : '');
    return '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        av(t) +
        '<div class="main"><div class="title">' + esc(t.name) + '</div>' +
        '<div class="meta">' + esc(phonesLabel(personPhones(t, 'teacher'))) + ' · ' + st.length + ' ' + arN(st.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا') + ' · كود الدخول ' + esc(t.code) + '</div></div>' +
        '<div class="trail acts">' +
          '<button class="act" data-act="edit-person" data-role="teacher" data-id="' + t.id + '" title="تعديل بيانات المحفظ">' + icon('gear') + '<span>تعديل</span></button>' +
          '<button class="act" data-act="reset-pw" data-id="' + t.id + '" data-name="' + esc(t.name) + '" title="إعادة تعيين كلمة السر">' + icon('key') + '<span>كلمة السر</span></button>' +
          '<button class="act" data-act="open-teacher" data-id="' + t.id + '" title="فتح واجهة المحفظ">' + icon('external') + '<span>فتح الواجهة</span></button>' +
          '<button class="act danger" data-act="ask-del" data-kind="teacher" data-id="' + t.id + '" title="حذف المحفظ">' + icon('trash') + '<span>حذف</span></button>' +
        '</div>' +
      '</div>' +
      (ui.delId === t.id ? confirmBar('teacher', t.id) : '') +
      '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:12px">' + (names || '<span class="badge">لا طلاب بعد</span>') + '</div>' +
    '</div>';
  }).join('');

  const form = ui.addOpen ? (
    '<div class="form-card">' +
      '<h3>إضافة محفظ جديد</h3>' +
      '<label class="field"><span>اسم المحفظ</span><input id="ntName" type="text" placeholder="مثال: الشيخ خالد إبراهيم"></label>' +
      '<div class="field"><span>أرقام الهاتف</span>' + phoneList('newt', ['']) + '</div>' +
      '<div class="form-actions">' +
        '<button class="btn primary" data-act="add-teacher">إضافة المحفظ</button>' +
        '<button class="btn ghost" data-act="toggle-add">إلغاء</button>' +
      '</div>' +
      '<p class="demo-note">يُصدر النظام كود دخول خاصًا بالمحفظ بعد الإضافة.</p>' +
    '</div>'
  ) : '';

  return '<div class="page-head"><h2>المحفظون</h2><p>' + DB.teachers.length + ' محفظين، وكل طالب تابع لمحفظه</p></div>' +
    '<button class="add-toggle" data-act="toggle-add">' + icon('plus') + 'إضافة محفظ</button>' +
    form +
    searchBox('teachers', 'ابحث باسم المحفظ أو رقمه أو كوده') +
    '<div class="list">' + (cards || (q ? empty('search', 'لا يوجد محفظ بهذا الاسم', 'جرّب اسمًا آخر أو امسح البحث.')
      : empty('teacher', 'لا يوجد محفظون بعد', 'اضغط «إضافة محفظ» فوق لتبدأ.'))) + '</div>';
}

/* ---------- admin: parents ---------- */
function viewAdminParents() {
  const q = norm(qOf('parents'));
  const all = (DB.parents || []).slice().sort((a, b) =>
    (kidsOfParent(b).length - kidsOfParent(a).length) ||
    ((b.hasLogin ? 1 : 0) - (a.hasLogin ? 1 : 0)) ||
    String(a.name).localeCompare(String(b.name), 'ar'));
  const list = all.filter(p => hits(q, p.name, (p.phones || []).join(' '), p.phone || '', p.code, kidsOfParent(p).map(s => s.name).join(' ')));
  const cards = list.map(p => {
    const kids = kidsOfParent(p);
    const chips = kids.slice(0, 8).map(s => '<button type="button" class="badge" data-act="open-student" data-id="' + s.id + '" title="فتح صفحة الطالب">' + esc(s.name) + '</button>').join(' ') +
      (kids.length > 8 ? ' <span class="badge">+' + (kids.length - 8) + ' كمان</span>' : '');
    return '<div class="card">' +
      '<div class="row-top tappable" data-act="open-ppage" data-id="' + p.id + '">' +
        av(p) +
        '<div class="main"><div class="title">' + esc(p.name) + '</div>' +
        '<div class="meta">' + esc(phonesLabel(personPhones(p, 'parent'))) + ' · ' +
          (p.hasLogin ? 'كود الدخول ' + esc(p.code) : 'مفيش حساب دخول') + ' · ' +
          (kids.length === 1 ? 'طالب واحد' : kids.length + ' طلاب') + '</div></div>' +
        '<div class="trail acts">' +
          '<button class="act" data-act="edit-person" data-role="parent" data-id="' + p.id + '" title="تعديل بيانات ولي الأمر">' + icon('gear') + '<span>تعديل</span></button>' +
          (p.hasLogin ? '<button class="act" data-act="reset-pw" data-id="' + p.profileId + '" data-name="' + esc(p.name) + '" title="إعادة تعيين كلمة السر">' + icon('key') + '<span>كلمة السر</span></button>' : '') +
          (kids.length === 1 ? '<button class="act" data-act="open-student" data-id="' + kids[0].id + '" title="فتح واجهة الطالب">' + icon('external') + '<span>فتح الطالب</span></button>' : '') +
        '</div>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:12px">' + (chips || '<span class="badge">مش مربوط بأي طالب</span>') + '</div>' +
    '</div>';
  }).join('');

  const withLogin = all.filter(p => p.hasLogin).length;
  const linked = all.filter(p => kidsOfParent(p).length > 0).length;
  return '<div class="page-head"><h2>أولياء الأمور</h2><p>' + all.length + ' ولي أمر في السجلات · ' + linked + ' مربوطين بطالب · ' + withLogin + ' ليهم حساب دخول</p></div>' +
    searchBox('parents', 'ابحث باسم ولي الأمر أو رقمه أو كوده أو اسم الطالب') +
    '<div class="list">' + (cards || (q
      ? empty('search', 'لا يوجد ولي أمر بهذا البحث', 'جرّب اسمًا آخر أو امسح البحث.')
      : empty('users', 'لا يوجد أولياء أمور بعد', 'حساب ولي الأمر بيتعمل من صفحة الطالب أو من قبول طلب تسجيل.'))) + '</div>';
}

/* ---------- admin: parent record page ---------- */
function viewParentPage() {
  const p = (DB.parents || []).find(x => x.id === ui.ppId);
  const canEdit = eff().role === 'admin';
  if (!p) return viewAdminParents();
  const kids = kidsOfParent(p);
  const kidIds = kids.map(k => k.id);
  const att = DB.attendance.filter(a => kidIds.indexOf(a.studentId) >= 0);
  const present = att.filter(a => a.status === 'present').length;
  const recCount = DB.sessions.filter(x => kidIds.indexOf(x.studentId) >= 0)
    .reduce((n, x) => n + (x.recitations || []).length, 0);

  const kidRows = kids.map(k => {
    const t = teacherOf(k.teacherId);
    const ses = sessionsOf(k.id);
    const last = ses.length ? ses[0] : null;
    const lg = last && last.recitations.length
      ? last.recitations.map(r => r.text + ' — ' + gradeText(r)).join('، ') : '';
    return '<div class="row"><div class="row-top tappable" data-act="open-spage" data-id="' + k.id + '">' +
      av(k) +
      '<div class="main"><div class="title">' + esc(k.name) + '</div>' +
      '<div class="meta">' + esc(t ? t.name : '—') + ' · كود ' + esc(k.code || '—') + ' · ' + esc(daysLabel(k.days)) + '</div>' +
      (lg ? '<div class="meta" style="margin-top:3px">آخر تسميع: ' + esc(lg) + '</div>' : '') +
      '</div>' +
      '<div class="trail"><button class="act" data-act="open-spage" data-id="' + k.id + '" title="فتح صفحة الطالب">' + icon('chevL') + '<span>فتح</span></button></div>' +
    '</div></div>';
  }).join('');

  return '<button class="btn ghost sm" data-act="tab" data-view="parents" style="margin-bottom:12px">' + icon('chevR') + 'رجوع لأولياء الأمور</button>' +
    '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        av(p) +
        '<div class="main"><div class="title">' + esc(p.name) + '</div>' +
        '<div class="meta">' + esc(phonesLabel(personPhones(p, 'parent'))) + '</div>' +
        '<div class="meta" style="margin-top:3px">' + (p.hasLogin ? 'كود الدخول ' + esc(p.code) : 'مفيش حساب دخول') +
          ' · ' + (kids.length === 1 ? 'طالب واحد' : kids.length + ' طلاب') + '</div></div>' +
        '<div class="trail acts">' +
          (canEdit ? '<button class="act" data-act="edit-person" data-role="parent" data-id="' + p.id + '" title="تعديل بيانات ولي الأمر">' + icon('gear') + '<span>تعديل</span></button>' : '') +
          (canEdit && p.hasLogin ? '<button class="act" data-act="reset-pw" data-id="' + p.profileId + '" data-name="' + esc(p.name) + '" title="إعادة تعيين كلمة السر">' + icon('key') + '<span>كلمة السر</span></button>' : '') +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="kpis three" style="margin:14px 0">' +
      kpi('الطلاب', 'users', kids.length, 'مربوطين بولي الأمر') +
      kpi('حضور', 'check', present, 'يوم مسجّل') +
      kpi('تسميعات', 'book', recCount, 'لكل الطلاب') +
    '</div>' +
    '<div class="sec-head"><h3>الطلاب</h3><span class="hint">اضغط على الطالب لفتح صفحته</span></div>' +
    '<div class="list">' + (kidRows || empty('users', 'مش مربوط بأي طالب', 'اربط ولي الأمر بطالب من صفحة الطالب.')) + '</div>';
}

/* ---------- admin: admins ---------- */
function viewAdminAdmins() {
  const qa = norm(qOf('admins'));
  const rows = DB.admins.filter(a => hits(qa, a.name, a.phone, (a.phones || []).join(' '), a.code)).map(a => {
    const me = a.id === session.id;
    return '<div class="row col">' +
      '<div class="row-top">' +
        av(a) +
        '<div class="main"><div class="title">' + esc(a.name) + (me ? ' <span class="badge info">أنت</span>' : '') + '</div>' +
        '<div class="meta">' + esc(phonesLabel(personPhones(a, 'admin')) || 'إداري') + '</div></div>' +
        '<div class="trail">' + codeBadge(a.code) +
          '<button class="act" data-act="reset-pw" data-id="' + a.id + '" data-name="' + esc(a.name) + '" title="إعادة تعيين كلمة السر">' + icon('key') + '<span>كلمة السر</span></button>' +
          '<button class="act" data-act="edit-person" data-role="admin" data-id="' + a.id + '" title="تعديل بيانات الإداري">' + icon('gear') + '<span>تعديل</span></button>' +
          (me ? '' : '<button class="act danger" data-act="ask-del" data-kind="admin" data-id="' + a.id + '" title="حذف الإداري">' + icon('trash') + '<span>حذف</span></button>') +
        '</div>' +
      '</div>' +
      (ui.delId === a.id ? confirmBar('admin', a.id) : '') +
    '</div>';
  }).join('');

  const form = ui.addAdminOpen ? (
    '<div class="form-card">' +
      '<h3>إضافة إداري جديد</h3>' +
      '<label class="field"><span>اسم الإداري</span><input id="naName" type="text" placeholder="الاسم الكامل"></label>' +
      '<div class="field"><span>أرقام الهاتف</span>' + phoneList('newa', ['']) + '</div>' +
      '<div class="form-actions">' +
        '<button class="btn primary" data-act="add-admin">إضافة الإداري</button>' +
        '<button class="btn ghost" data-act="toggle-add-admin">إلغاء</button>' +
      '</div>' +
      '<p class="demo-note">يُصدر النظام كود دخول خاصًا به بعد الإضافة.</p>' +
    '</div>'
  ) : '';

  return '<div class="page-head"><h2>الإداريون</h2><p>' + DB.admins.length + ' إداري، لكل واحد كود دخول خاص</p></div>' +
    '<button class="add-toggle" data-act="toggle-add-admin">' + icon('plus') + 'إضافة إداري</button>' +
    form +
    searchBox('admins', 'ابحث باسم الإداري أو رقمه') +
    '<div class="list">' + (rows || (q ? empty('search', 'لا يوجد إداري بهذا الاسم', 'جرّب اسمًا آخر أو امسح البحث.')
      : empty('shield', 'لا يوجد إداريون غيرك', 'اضغط «إضافة إداري» فوق لإضافة حساب إدارة آخر.'))) + '</div>';
}

/* ---------- admin: requests ---------- */
function viewAdminRequests() {
  const qr = norm(qOf('requests'));
  const rows = DB.requests.filter(r => hits(qr, r.name, r.guardian, r.phone, (r.phones || []).join(' '))).map(r =>
    '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        av(r) +
        '<div class="main"><div class="title">' + esc(r.name) + '</div>' +
        '<div class="meta">طلب انضمام جديد</div></div>' +
        '<div class="trail"><span class="badge info">' + fmtShort(r.date) + '</span></div>' +
      '</div>' +
      '<div class="dl">' +
        dlRow('اسم الطالب', r.name) +
        dlRow('ولي الأمر', r.guardian) +
        dlRow('تاريخ الطلب', fmtHijri(r.date) + ' · ' + fmtLong(r.date)) +
        '<div class="field"><span>كود الطالب في المركز</span><input id="rqc' + r.id + '" value="' + esc(r.code || '') + '" inputmode="numeric" dir="ltr" placeholder="مثال: 3101"><em class="hint">لو الطالب مسجل بالفعل، اكتب كوده هنا عشان ولي الأمر يتربط بيه. لو مش مسجل، سجّله الأول من «الطلاب».</em></div>' +
        dlRow('ملاحظة ولي الأمر', r.note || 'لا يوجد') +
        dlRow('الحالة', 'بانتظار المراجعة') +
      '</div>' +
      '<div class="field" style="margin-top:10px"><span>أرقام ولي الأمر</span>' + phoneList('rqg-' + r.id, r.phones || []) + '</div>' +
      '<div class="field"><span>أرقام الطالب</span>' + phoneList('rqs-' + r.id, r.studentPhones || []) + '</div>' +
      '<div class="field"><span>أيام الحضور (تحددها الإدارة)</span>' + dayPicker('rq-' + r.id, r.days || [0, 2, 4]) + '</div>' +
      '<div class="row-panel" style="margin-top:12px">' +
        '<span class="lbl">يُسجَّل عند</span>' +
        '<select id="rq' + r.id + '">' + teacherOptions(null) + '</select>' +
      '</div>' +
      (ui.rejectId === r.id
        ? '<div class="row-panel" style="margin-top:10px"><span class="lbl">سبب الرفض (هيتسجل في الطلب)</span>' +
          '<textarea id="rjReason" rows="2" placeholder="مثال: الكود مش بتاع طالب عندنا"></textarea>' +
          '<div class="panel-actions">' +
            '<button class="btn danger sm" data-act="do-reject-req" data-id="' + r.id + '">تأكيد الرفض</button>' +
            '<button class="btn ghost sm" data-act="cancel-reject" data-id="' + r.id + '">إلغاء</button>' +
          '</div></div>'
        : '') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
        '<button class="btn primary sm" data-act="approve-parent" data-id="' + r.id + '" data-code="' + esc(r.code || '') + '">قبول ولي أمر</button>' +
        '<button class="btn ghost sm" data-act="accept-req" data-id="' + r.id + '">قبول كطالب جديد</button>' +
        '<button class="btn ghost sm" data-act="ask-reject" data-id="' + r.id + '">رفض</button>' +
        '<button class="btn ghost sm" data-act="dismiss-req" data-id="' + r.id + '">تجاهل</button>' +
        '<button class="act" data-act="edit-request" data-id="' + r.id + '" title="تعديل الطلب">' + icon('gear') + '<span>تعديل الطلب</span></button>' +
      '</div>' +
    '</div>'
  ).join('');

  const tabs = '<div class="tool-row" style="margin-bottom:12px">' +
    '<button class="btn ' + (ui.reqTab === 'decided' ? 'ghost' : 'primary') + ' sm" data-act="req-tab" data-tab="pending">بانتظار المراجعة (' + DB.requests.length + ')</button>' +
    '<button class="btn ' + (ui.reqTab === 'decided' ? 'primary' : 'ghost') + ' sm" data-act="req-tab" data-tab="decided">تمت مراجعتها</button>' +
    '</div>';

  if (ui.reqTab === 'decided') {
    const d = ui.decided || {};
    const rows2 = (d.rows || []).filter(r => hits(qr, r.full_name, r.guardian_name, r.student_code)).map(r => {
      const ok = r.status === 'approved';
      return '<div class="card">' +
        '<div class="row flat" style="padding:0;border:none;background:none">' +
          '<div class="main"><div class="title">' + esc(r.full_name) + '</div>' +
          '<div class="meta">ولي الأمر: ' + esc(r.guardian_name || '—') + ' · ' + esc((r.phones || [])[0] || '') +
            ' · كود الطالب ' + esc(r.student_code || '—') + '</div></div>' +
          '<div class="trail"><span class="badge ' + (ok ? 'ok' : 'miss') + '">' + (ok ? 'مقبول' : 'مرفوض') + '</span></div>' +
        '</div>' +
        (r.decided_at ? '<div class="hint">اتقرر ' + esc(fmtShort(String(r.decided_at).slice(0, 10))) + '</div>' : '') +
        (!ok && r.reject_reason ? '<div class="hint">سبب الرفض: ' + esc(r.reject_reason) + '</div>' : '') +
      '</div>';
    }).join('');
    return '<div class="page-head"><h2>طلبات التسجيل</h2><p>الطلبات الواردة من صفحة التسجيل العامة</p></div>' + tabs +
      (d.loading || !d.rows ? '<div class="list">' + tfSkeletonRows(3,'s') + '</div>'
        : (rows2 || empty('inbox', 'لا توجد طلبات مُراجَعة', 'الطلبات اللي اتقبلت أو اترفضت هتظهر هنا مع سبب الرفض.')));
  }

  return '<div class="page-head"><h2>طلبات التسجيل</h2><p>الطلبات الواردة من صفحة التسجيل العامة</p></div>' + tabs +
    searchBox('requests', 'ابحث باسم الطالب أو ولي الأمر') +
    (rows || empty('inbox', qOf('requests') ? 'لا يوجد طلب بهذا الاسم' : 'لا توجد طلبات', qOf('requests') ? 'جرّب اسمًا آخر أو امسح البحث.' : 'كل الطلبات تمت مراجعتها.'));
}

/* ---------- teacher ---------- */
function myStudents() { return studentsOf(eff().id); }

function viewTeacherStudents() {
  const st = myStudents();
  const q = norm(qOf('students'));
  const list = st.filter(x => hits(q, x.name, x.code));
  const rows = list.map(x => {
    const last = lastSession(x.id);
    const lg = last && last.recitations.length ? gradeText(last.recitations[0]) : '';
    return '<div class="row"><div class="row-top tappable" data-act="open-spage" data-id="' + x.id + '">' + av(x) +
      '<div class="main"><div class="title">' + esc(x.name) + '</div>' +
      '<div class="meta">' + (last ? 'آخر حصة ' + fmtShort(last.date) + ' · ' + esc(lg) : 'لم تُسجَّل حصة بعد') + '</div></div>' +
      '<div class="trail">' + attBadge(attendanceOf(x.id, today()) ? attendanceOf(x.id, today()).status : null) + '</div></div></div>';
  }).join('');
  return '<div class="page-head"><h2>طلبتي</h2><p>' + st.length + ' ' + arN(st.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا') + ' تحت إشرافك — اضغط أي طالب تشوف ملفه كامل</p></div>' +
    searchBox('students', 'ابحث باسم الطالب أو الكود') +
    '<div class="list">' + (rows || empty('search', 'لا يوجد طالب بهذا الاسم', 'جرّب اسمًا آخر أو امسح البحث.')) + '</div>';
}

function viewTeacherHome() {
  const me = eff().id;
  const st = myStudents();
  const marked = st.filter(s => attendanceOf(s.id, today())).length;
  const absent = st.filter(s => { const a = attendanceOf(s.id, today()); return a && a.status === 'absent'; }).length;

  const subs = DB.homework
    .filter(h => h.teacherId === me && h.status === 'done' && h.submission)
    .sort((a, b) => (b.submission.date || '').localeCompare(a.submission.date || ''));
  const subRows = subs.slice(0, 8).map(h => {
    const s2 = studentOf(h.studentId);
    return '<div class="row">' + av(s2) +
      '<div class="main"><div class="title">' + esc(s2 ? s2.name : '—') + '</div>' +
      '<div class="meta">' + esc(h.text) + '</div></div>' +
      '<div class="trail"><span class="badge ok">' + esc(gradeText(h.submission)) + '</span>' +
      '<span class="hint">' + fmtShort(h.submission.date) + '</span></div></div>';
  }).join('');

  return '<div class="page-head"><h2>أهلاً، ' + esc(teacherOf(me).name.replace(/^(الشيخ|الأستاذة)\s+/, '')) + '</h2>' +
    '<p>اللي محتاجك النهارده</p></div>' +
    '<div class="kpis three">' +
      kpi('تسليمات واجب', 'check', subs.length, 'من طلبتك') +
      kpi('حضور اليوم', 'clipboard', marked + '<small> / ' + st.length + '</small>', 'تم تسجيلهم') +
      kpi('غياب اليوم', 'alert', absent, 'من ' + st.length + ' ' + arN(st.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا'), absent ? 'warn' : '') +
    '</div>' +
    '<div class="sec-head" style="margin-top:18px"><h3>تسليمات الواجب</h3><span class="hint">' + subs.length + '</span></div>' +
    '<div class="list">' + (subRows || empty('check', 'لا يوجد تسليم بعد', 'لما الطالب يسلّم واجبه هيظهر هنا.')) + '</div>' +
    '<button class="btn primary wide" style="margin-top:14px" data-act="go" data-view="followup">تسجيل حصة اليوم</button>';
}

function attTally(st) {
  const c = { present: 0, absent: 0 };
  Object.keys(ui.att).forEach(k => { const v = ui.att[k]; if (v) c[v]++; });
  const marked = c.present + c.absent;
  return '<b>' + marked + '</b> من ' + st.length + ' · ' + c.present + ' حاضر، ' + c.absent + ' غائب';
}

function viewTeacherAttendance() {
  const st = myStudents();
  if (!ui.att) {
    ui.att = {};
    st.forEach(s => { const a = attendanceOf(s.id, today()); ui.att[s.id] = a ? a.status : null; });
  }
  const qat = norm(qOf('attendance'));
  const rows = st.filter(x => hits(qat, x.name)).map(s => {
    const cur = ui.att[s.id];
    const seg = ['present', 'absent'].map(k =>
      '<button data-act="att" data-id="' + s.id + '" data-status="' + k + '" aria-pressed="' + (cur === k) + '">' + STATUS_LABEL[k] + '</button>'
    ).join('');
    return '<div class="row">' + av(s) +
      '<div class="main"><div class="title">' + esc(s.name) + '</div>' +
      '<div class="meta">الجزء ' + s.juz + ' · ' + SURAH_NAME(s.surahId) + ' ' + s.ayah + '</div></div>' +
      '<div class="trail"><div class="seg3">' + seg + '</div></div></div>';
  }).join('');

  return '<div class="page-head"><h2>الحضور</h2><p>' + fmtLong(today()) + ' · ' + st.length + ' طالب</p></div>' +
    searchBox('attendance', 'ابحث باسم الطالب') +
    '<div class="list">' + (rows || empty('search', 'لا يوجد طالب بهذا الاسم', 'جرّب اسمًا آخر أو امسح البحث.')) + '</div>' +
    '<div class="savebar"><div class="tally">' + attTally(st) + '</div>' +
    '<button class="btn primary sm" data-act="save-att">حفظ الحضور</button></div>';
}

function recRow(r, i) {
  const modeBtns = [['rating', 'تقدير'], ['mistakes', 'عدد الأخطاء']].map(m =>
    '<button data-act="rec-mode" data-i="' + i + '" data-mode="' + m[0] + '" aria-pressed="' + (r.mode === m[0]) + '">' + m[1] + '</button>'
  ).join('');
  const value = r.mode === 'mistakes'
    ? '<div class="rec-mistakes"><input class="recMist" data-i="' + i + '" type="number" min="0" value="' + (r.mistakes || 0) + '"><span>أخطاء</span></div>'
    : '<div class="grades sm">' + GRADES.map(g => '<button data-act="rec-grade" data-i="' + i + '" data-grade="' + g + '" aria-pressed="' + (r.grade === g) + '">' + g + '</button>').join('') + '</div>';
  return '<div class="rec" data-i="' + i + '">' +
    '<div class="rec-head"><span>تسميع ' + (i + 1) + '</span>' +
      (i > 0 ? '<button class="icon-btn danger hold" data-hold="650" data-act="rec-del" data-i="' + i + '" title="حذف التسميع" aria-label="حذف التسميع">' + icon('trash') + '</button>' : '') +
    '</div>' +
    '<label class="field"><span>ما تم تسميعه</span><textarea class="recText" data-i="' + i + '" placeholder="مثال: الكهف من 10 إلى 20">' + esc(r.text || '') + '</textarea></label>' +
    '<div class="seg3 wide sm">' + modeBtns + '</div>' +
    value +
  '</div>';
}

function viewTeacherFollowup() {
  const st = myStudents();
  const sid = ui.fuStudentId || (st[0] && st[0].id);
  const s = studentOf(sid) || st[0];
  const opts = st.map(x => '<option value="' + x.id + '"' + (x.id === s.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('');
  const att = attendanceOf(s.id, today());
  const cur = sessionOf(s.id, today());
  const curAtt = ui.fuAtt || (att ? att.status : 'present');
  if (!ui.recs) ui.recs = cur ? cur.recitations.map(r => Object.assign({}, r)) : [{ text: '', mode: 'rating', grade: 'ممتاز', mistakes: 0 }];
  if (ui.notes == null) ui.notes = cur ? (cur.notes || '') : '';
  const hwList = homeworkOf(s.id);
  const todayHw = hwList.find(h => h.date === today()) || null;
  const prevHw = hwList.find(h => h.date !== today()) || null;
  if (ui.hwFor !== s.id) {
    ui.hwFor = s.id;
    ui.hwText = todayHw ? todayHw.text : (prevHw ? prevHw.text : '');
  }

  const seg = ['present', 'absent'].map(k =>
    '<button data-act="fu-att" data-status="' + k + '" aria-pressed="' + (curAtt === k) + '">' + STATUS_LABEL[k] + '</button>'
  ).join('');

  const body = curAtt === 'absent'
    ? '<p class="log-empty">الطالب غائب اليوم، فلا يُسجَّل تسميع.</p>'
    : ui.recs.map(recRow).join('') +
      '<button class="add-toggle" data-act="rec-add">' + icon('plus') + 'إضافة تسميع آخر</button>' +
      '<label class="field"><span>ملاحظات الحصة</span><textarea id="fuNotes" placeholder="ملاحظة قصيرة عن الحصة">' + esc(ui.notes || '') + '</textarea></label>';

  return '<div class="page-head"><h2>المتابعة</h2><p>حصة اليوم: ' + fmtLong(today()) + '</p></div>' +
    '<div class="card">' +
      '<label class="field"><span>الطالب</span><select id="fuStudent">' + opts + '</select></label>' +
      '<div class="sec-head" style="margin:14px 0 8px"><h3>الحضور</h3></div>' +
      '<div class="seg3 wide">' + seg + '</div>' +
      '<div style="margin-top:16px">' + body + '</div>' +
      '<button class="btn primary wide" style="margin-top:16px" data-act="save-fu">حفظ الحصة</button>' +
    '</div>' +
    '<div class="sec-head" style="margin-top:22px"><h3>واجب ' + esc(s.name) + '</h3><span class="hint">' + hwList.length + '</span></div>' +
    (prevHw
      ? '<div class="card tight hw-card hw-review">' +
          '<div class="hw-meta">واجب الحصة السابقة · أُسند في ' + fmtShort(prevHw.date) + '</div>' +
          '<div class="hw-text">' + esc(prevHw.text) + '</div>' +
          (prevHw.status === 'done' && prevHw.submission
            ? '<div class="hw-sub">سلّمه في ' + fmtShort(prevHw.submission.date) + ' — ' + esc(gradeText(prevHw.submission)) + '</div>'
            : '<span class="badge">' + (prevHw.status === 'carried' ? 'انتقل للمراجعة في ' + fmtShort(prevHw.carriedTo || today()) : 'لم يسلّمه بعد') + '</span>') +
        '</div>'
      : '') +
    '<div class="card">' +
      '<label class="field"><span>' + (todayHw ? 'واجب اليوم' : 'واجب جديد') + '</span><textarea id="hwText" placeholder="مثال: الكهف من 21 إلى 30">' + esc(ui.hwText || '') + '</textarea></label>' +
      (prevHw ? '<div class="hint" style="margin:-4px 2px 10px">الواجب بدأ من واجب الحصة السابقة، عدّله زي ما تحب قبل الحفظ.</div>' : '') +
      '<button class="btn primary wide" data-act="hw-assign">' + (todayHw ? 'حفظ واجب اليوم' : 'إسناد الواجب') + '</button>' +
    '</div>' +
    '<div class="list" style="margin-top:12px">' +
      (hwList.map(h =>
        '<div class="card tight hw-card">' +
          '<div class="hw-text">' + esc(h.text) + '</div>' +
          '<div class="hw-meta">أُسند في ' + fmtShort(h.date) + '</div>' +
          (h.status === 'done' && h.submission
            ? '<div class="hw-sub">سلّمه في ' + fmtShort(h.submission.date) + ' — ' + esc(gradeText(h.submission)) + '</div>'
            : h.status === 'carried'
              ? '<span class="badge">انتقل للمراجعة في ' + fmtShort(h.carriedTo || h.date) + '</span>'
              : '<span class="badge">بانتظار تسليم الطالب</span>') +
        '</div>').join('') ||
        empty('check', 'لا يوجد واجب', 'أسنِد واجبًا من الأعلى.')) +
    '</div>';
}

function reportText(s) {
  const t = teacherOf(s.teacherId);
  const att = attendanceOf(s.id, today());
  const ses = sessionOf(s.id, today());
  const hw = homeworkOf(s.id).filter(h => h.status === 'open')[0];
  const lines = [s.name + ' — ' + fmtShort(today())];
  if (!att) {
    lines.push('لم يُسجَّل حضور اليوم بعد.');
  } else if (att.status === 'absent') {
    lines.push('غائب اليوم.');
  } else {
    const recs = ses && ses.recitations.length
      ? ses.recitations.map(r => r.text + ' — ' + gradeText(r)).join('، ')
      : '';
    lines.push('حضر اليوم.' + (recs ? ' سمّع: ' + recs : ''));
  }
  if (hw) lines.push('الواجب: ' + hw.text);
  lines.push('المحفظ: ' + t.name);
  return lines.join('\n');
}

function viewTeacherReport() {
  const st = myStudents();
  const s = studentOf(ui.reportId) || st[0];
  const opts = st.map(x => '<option value="' + x.id + '"' + (x.id === s.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('');
  const text = ui.editReport != null ? ui.editReport : reportText(s);

  return '<div class="page-head"><h2>تقرير ولي الأمر</h2><p>رسالة قصيرة، عدّلها قبل الإرسال</p></div>' +
    '<label class="field"><span>الطالب</span><select id="repStudent">' + opts + '</select></label>' +
    '<label class="field"><span>نص التقرير</span>' +
      '<textarea id="repEdit" style="min-height:180px;font-size:14px;line-height:1.9">' + esc(text) + '</textarea>' +
    '</label>' +
    '<div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap">' +
      '<button class="btn primary" data-act="copy-report">نسخ التقرير</button>' +
      '<a class="btn ghost" id="repWa" href="https://wa.me/?text=' + encodeURIComponent(text) + '" target="_blank" rel="noopener">فتح واتساب</a>' +
      '<button class="btn ghost" data-act="reset-report">استعادة النص</button>' +
      '<button class="btn ghost" data-act="pdf" data-kind="student" data-id="' + s.id + '">' + icon('chart') + 'تقرير الطالب PDF</button>' +
      '<button class="btn ghost" data-act="pdf" data-kind="teacher" data-id="' + eff().id + '">' + icon('users') + 'تقرير المجموعة PDF</button>' +
    '</div>';
}

/* ---------- student ---------- */
function studentDays(sid) {
  const set = {};
  DB.attendance.filter(a => a.studentId === sid).forEach(a => { set[a.date] = 1; });
  DB.sessions.filter(f => f.studentId === sid).forEach(f => { set[f.date] = 1; });
  set[today()] = 1;
  return Object.keys(set).sort((a, b) => b.localeCompare(a)).slice(0, 14);
}

function hwSubmitForm(h) {
  const mode = ui.hwMode[h.id] || 'rating';
  const modeBtns = [['rating', 'تقدير'], ['mistakes', 'عدد الأخطاء']].map(m =>
    '<button data-act="hw-mode" data-id="' + h.id + '" data-mode="' + m[0] + '" aria-pressed="' + (mode === m[0]) + '">' + m[1] + '</button>'
  ).join('');
  const value = mode === 'mistakes'
    ? '<div class="rec-mistakes"><input class="hwMist" data-id="' + h.id + '" type="number" min="0" value="' + (ui.hwValue[h.id] != null ? ui.hwValue[h.id] : 0) + '"><span>أخطاء</span></div>'
    : '<div class="grades sm">' + GRADES.map(g => '<button data-act="hw-grade" data-id="' + h.id + '" data-grade="' + g + '" aria-pressed="' + ((ui.hwGrade[h.id] || 'ممتاز') === g) + '">' + g + '</button>').join('') + '</div>';
  return '<div class="seg3 wide sm" style="margin-bottom:8px">' + modeBtns + '</div>' + value +
    '<button class="btn primary sm" style="margin-top:10px" data-act="hw-submit" data-id="' + h.id + '">تسليم الواجب</button>';
}

function viewStudentCard() {
  const s = studentOf(eff().id);
  const t = teacherOf(s.teacherId);
  const days = studentDays(s.id);
  const sel = ui.day && days.indexOf(ui.day) > -1 ? ui.day : days[0];
  const pos = days.indexOf(sel);
  const att = attendanceOf(s.id, sel);
  const ses = sessionOf(s.id, sel);
  const absent = att && att.status === 'absent';

  const chips = days.map(d => {
    const dt = utcDate(d);
    const a = attendanceOf(s.id, d);
    return '<button class="day' + (a && a.status === 'absent' ? ' miss' : '') + '" data-act="day" data-date="' + d + '" aria-pressed="' + (d === sel) + '">' +
      '<span class="dw">' + DAYS[dow(d)] + '</span>' +
      '<span class="dd">' + dt.getUTCDate() + '</span>' +
      '<span class="dh">' + fmtHijriShort(d) + '</span>' +
    '</button>';
  }).join('');

  let panel = '';
  if (!absent) {
    if (ses && ses.recitations.length) {
      panel = '<div class="rec-list">' + ses.recitations.map(r =>
        '<div class="rec-item"><div class="t">' + esc(r.text) + '</div><span class="badge ok">' + esc(gradeText(r)) + '</span></div>'
      ).join('') + '</div>' +
      (ses.notes ? '<div class="me-box" style="margin-top:10px"><div class="l">ملاحظات الحصة</div><div class="v" style="font-size:13px">' + esc(ses.notes) + '</div></div>' : '');
    } else {
      panel = '<p class="log-empty">' + (att ? 'لا يوجد تسميع مسجّل لهذا اليوم.' : 'لم يُسجَّل هذا اليوم بعد.') + '</p>';
    }
  }

  const hws = homeworkOf(s.id);
  const hwSection = '<div class="sec" style="margin-top:18px">' +
    '<div class="sec-head"><h3>الواجب</h3><span class="hint">' + hws.filter(h => h.status === 'open').length + ' مطلوب</span></div>' +
    '<div class="list">' + (hws.length ? hws.map(h =>
      '<div class="card tight hw-card">' +
        '<div class="hw-text">' + esc(h.text) + '</div>' +
        '<div class="hw-meta">أُسند في ' + fmtShort(h.date) + '</div>' +
        (h.status === 'done' && h.submission
          ? '<div class="hw-sub">سلّمته في ' + fmtShort(h.submission.date) + ' — ' + esc(gradeText(h.submission)) + '</div>'
          : h.status === 'carried'
            ? '<span class="badge">انتقل للمراجعة في ' + fmtShort(h.carriedTo || h.date) + '</span>'
            : hwSubmitForm(h)) +
      '</div>'
    ).join('') : empty('check', 'لا يوجد واجب', 'المحفظ لم يُسند واجبًا بعد.')) + '</div>' +
  '</div>';

  return '<div class="card">' +
      '<div class="me-head">' + av(s) +
        '<div class="main" style="flex:1"><div class="name">' + esc(s.name) + '</div><div class="sub">' + esc(t.name) + '</div></div>' +
      '</div>' +
    '</div>' +
    '<div class="daybar">' +
      '<button class="daynav" data-act="day-step" data-step="-1" aria-label="يوم أحدث" title="يوم أحدث"' + (pos <= 0 ? ' disabled' : '') + '>' + icon('chevR') + '</button>' +
      '<div class="days" id="days">' + chips + '</div>' +
      '<button class="daynav" data-act="day-step" data-step="1" aria-label="يوم أقدم" title="يوم أقدم"' + (pos >= days.length - 1 ? ' disabled' : '') + '>' + icon('chevL') + '</button>' +
    '</div>' +
    '<div class="card daypanel">' +
      '<div class="day-head">' +
        '<div><div class="d-hijri">' + fmtHijri(sel) + '</div><div class="d-greg">' + fmtLong(sel) + '</div></div>' +
        attBadge(att ? att.status : null) +
      '</div>' +
      panel +
    '</div>' +
    hwSection;
}

/* ---------- parent: my child (read only) ---------- */
function parentChildren() {
  if (!DB || !DB.students) return [];
  const e = eff();
  const list = DB.parents || [];
  const p = list.find(x => x.profileId && x.profileId === e.id) || list.find(x => x.id === e.id);
  return p ? kidsOfParent(p) : [];
}
function parentChild() {
  const list = parentChildren();
  if (!list.length) return null;
  return list.find(x => x.id === ui.child) || list[0];
}

function viewParentChild() {
  const s = parentChild();
  const kids = parentChildren();
  const kidSwitcher = kids.length > 1
    ? '<div class="chips" style="margin-bottom:12px">' + kids.map(k =>
        '<button class="chip" data-act="child" data-id="' + k.id + '" aria-pressed="' + (k.id === s.id) + '">' + esc(k.name) + '</button>').join('') + '</div>'
    : '';
  if (!s) {
    return '<div class="page-head"><h2>ابني</h2><p>حساب ولي الأمر</p></div>' +
      empty('users', 'لا يوجد طالب مرتبط بحسابك', 'تواصل مع إدارة المركز لربط حسابك بالطالب.');
  }
  const t = teacherOf(s.teacherId);
  const days = studentDays(s.id);
  const sel = ui.day && days.indexOf(ui.day) > -1 ? ui.day : days[0];
  const pos = days.indexOf(sel);
  const att = attendanceOf(s.id, sel);
  const ses = sessionOf(s.id, sel);
  const absent = att && att.status === 'absent';

  const chips = days.map(d => {
    const dt = utcDate(d);
    const a = attendanceOf(s.id, d);
    return '<button class="day' + (a && a.status === 'absent' ? ' miss' : '') + '" data-act="day" data-date="' + d + '" aria-pressed="' + (d === sel) + '">' +
      '<span class="dw">' + DAYS[dow(d)] + '</span>' +
      '<span class="dd">' + dt.getUTCDate() + '</span>' +
      '<span class="dh">' + fmtHijriShort(d) + '</span>' +
    '</button>';
  }).join('');

  let panel = '';
  if (!absent) {
    if (ses && ses.recitations.length) {
      panel = '<div class="rec-list">' + ses.recitations.map(r =>
        '<div class="rec-item"><div class="t">' + esc(r.text) + '</div><span class="badge ok">' + esc(gradeText(r)) + '</span></div>'
      ).join('') + '</div>' +
      (ses.notes ? '<div class="me-box" style="margin-top:10px"><div class="l">ملاحظات المحفظ</div><div class="v" style="font-size:13px">' + esc(ses.notes) + '</div></div>' : '');
    } else {
      panel = '<p class="log-empty">' + (att ? 'لا يوجد تسميع مسجّل لهذا اليوم.' : 'لم يُسجَّل هذا اليوم بعد.') + '</p>';
    }
  }

  const marked = DB.attendance.filter(a => a.studentId === s.id);
  const present = marked.filter(a => a.status === 'present').length;
  const rate = marked.length ? Math.round((present / marked.length) * 100) : 0;
  const months = recentMonths(3);
  const monthNow = monthKey(today());
  const dueNow = dueFor(s, monthNow);
  const payRows = months.map(m => {
    const paid = paidFor(s.id, m);
    const due = dueFor(s, m);
    return '<div class="row flat" style="padding:9px 11px">' +
      '<div class="main"><div class="title" style="font-weight:500">' + monthLabel(m) + '</div>' +
      '<div class="meta">الاشتراك ' + (s.fee || 0) + ' ج.م · مدفوع ' + paid + ' ج.م' + (due ? ' · متبقي ' + due + ' ج.م' : '') + '</div></div>' +
      '<div class="trail">' + (paid <= 0 ? '<span class="badge">لم يُدفع</span>' : due > 0 ? '<span class="badge due">متبقي ' + due + '</span>' : '<span class="badge ok">مكتمل</span>') + '</div>' +
    '</div>';
  }).join('');

  const hws = homeworkOf(s.id).slice(0, 4);

  return kidSwitcher + '<div class="card">' +
      '<div class="me-head">' + av(s) +
        '<div class="main" style="flex:1"><div class="name">' + esc(s.name) + '</div>' +
        '<div class="sub">' + (t ? esc(t.name) : '') + ' · أيام الحضور: ' + esc(daysLabel(s.days)) + '</div></div>' +
      '</div>' +
      '<button class="btn ghost wide" style="margin-top:12px" data-act="pdf" data-kind="student" data-id="' + s.id + '">' + icon('chart') + 'تحميل تقرير التقدم PDF</button>' +
    '</div>' +
    '<div class="kpis three" style="margin:14px 0">' +
      kpi('الجزء', 'book', s.juz || '—', 'آخر موضع') +
      kpi('الحضور', 'check', rate + '%', present + ' من ' + marked.length + ' ' + arN(marked.length, 'يوم', 'يومين', 'أيام', 'يوم')) +
      kpi('المتبقي', 'card', (dueNow ? dueNow : 0) + ' ج.م', dueNow ? 'اشتراك ' + monthLabel(monthNow) : 'مدفوع بالكامل', dueNow ? 'warn' : '') +
    '</div>' +
    '<div class="daybar">' +
      '<button class="daynav" data-act="day-step" data-step="-1" aria-label="يوم أحدث" title="يوم أحدث"' + (pos <= 0 ? ' disabled' : '') + '>' + icon('chevR') + '</button>' +
      '<div class="days" id="days">' + chips + '</div>' +
      '<button class="daynav" data-act="day-step" data-step="1" aria-label="يوم أقدم" title="يوم أقدم"' + (pos >= days.length - 1 ? ' disabled' : '') + '>' + icon('chevL') + '</button>' +
    '</div>' +
    '<div class="card daypanel">' +
      '<div class="day-head">' +
        '<div><div class="d-hijri">' + fmtHijri(sel) + '</div><div class="d-greg">' + fmtLong(sel) + '</div></div>' +
        attBadge(att ? att.status : null) +
      '</div>' +
      panel +
    '</div>' +
    '<div class="sec" style="margin-top:18px">' +
      '<div class="sec-head"><h3>الواجب</h3><span class="hint">' + hws.filter(h => h.status === 'open').length + ' مطلوب</span></div>' +
      '<div class="list">' + (hws.length ? hws.map(h =>
        '<div class="card tight hw-card">' +
          '<div class="hw-text">' + esc(h.text) + '</div>' +
          '<div class="hw-meta">أُسند في ' + fmtShort(h.date) + '</div>' +
          (h.status === 'done' && h.submission
            ? '<div class="hw-sub">سلّمه في ' + fmtShort(h.submission.date) + ' — ' + esc(gradeText(h.submission)) + '</div>'
            : h.status === 'carried'
              ? '<span class="badge">انتقل للمراجعة في ' + fmtShort(h.carriedTo || h.date) + '</span>'
              : '<span class="badge due">لم يُسلَّم بعد</span>') +
        '</div>').join('') : empty('check', 'لا يوجد واجب', 'المحفظ لم يُسند واجبًا بعد.')) + '</div>' +
    '</div>' +
    '<div class="sec" style="margin-top:18px">' +
      '<div class="sec-head"><h3>المدفوعات</h3><span class="hint">آخر ٣ شهور</span></div>' +
      '<div class="list">' + payRows + '</div>' +
    '</div>';
}

/* ---------- teacher: homework ---------- */
/* ---------- admin: reports (secondary) ---------- */
function viewAdminReports() {
  const tabs = [['daily', 'التقرير اليومي'], ['payments', 'المدفوعات']];
  const sub = '<div class="chips" style="margin-bottom:14px">' + tabs.map(t =>
    '<button class="chip" data-act="rep-tab" data-tab="' + t[0] + '" aria-pressed="' + (ui.repTab === t[0]) + '">' + t[1] + '</button>'
  ).join('') + '</div>';
  const m = ui.month || monthKey(today());
  const pdfBar = '<div class="pdf-bar">' +
    [['pay', 'تقرير المدفوعات', 'شهر ' + monthLabel(m), 'card'],
     ['att', 'تقرير الحضور', 'باختيار المحفظ والطلاب والفترة', 'clipboard'],
     ['all', 'التقرير الشامل', 'كل بيانات الشهر', 'chart'],
     ['teacher-all', 'تقارير المحفظين', 'تقدم كل مجموعة على حدة', 'teacher']].map(x =>
      '<div class="pdf-card">' +
        '<span class="pdf-ic">' + icon(x[3]) + '</span>' +
        '<div class="pdf-t"><b>' + x[1] + '</b><span>' + x[2] + '</span></div>' +
        '<button class="btn primary sm" data-act="' + (x[0] === 'att' ? 'att-filter' : 'pdf') + '" data-kind="' + (x[0] === 'teacher-all' ? 'teacher' : x[0]) + '" data-id="' + (x[0] === 'teacher-all' ? 'all' : '') + '">تحميل PDF</button>' +
      '</div>').join('') +
  '</div>' +
  '<p class="hint" style="margin:-8px 2px 14px">كل تقرير يفتح نافذة الطباعة، اختر منها «حفظ كـ PDF».</p>';
  return '<div class="page-head"><h2>التقارير</h2><p>تقارير جاهزة للطباعة وللإدارة، وتفاصيل اليوم والشهر</p></div>' + pdfBar + sub +
    (ui.repTab === 'payments' ? viewAdminPayments() : viewAdminDaily());
}

function viewAdminDaily() {
  const day = ui.repDay || today();
  const marked = DB.attendance.filter(a => a.date === day);
  const present = marked.filter(a => a.status === 'present').length;
  const absent = marked.filter(a => a.status === 'absent').length;
  const notMarked = DB.students.length - marked.length;

  const qd = norm(qOf('daily'));
  const teacherCards = DB.teachers.map(t => {
    const all = studentsOf(t.id);
    const st = all.filter(x => hits(qd, x.name) || hits(qd, t.name));
    const p = st.filter(s => { const a = attendanceOf(s.id, day); return a && a.status === 'present'; });
    const ab = st.filter(s => { const a = attendanceOf(s.id, day); return a && a.status === 'absent'; });
    const rows = st.map(s => {
      const a = attendanceOf(s.id, day);
      const ses = sessionOf(s.id, day);
      const detail = a && a.status === 'present' && ses && ses.recitations.length
        ? ses.recitations.map(r => '<div class="daily-rec"><span>' + esc(r.text) + '</span><b>' + esc(gradeText(r)) + '</b></div>').join('')
        : '';
      return '<div class="row col"><div class="row-top">' + av(s) +
        '<div class="main"><div class="title">' + esc(s.name) + '</div></div>' +
        '<div class="trail">' + attBadge(a ? a.status : null) + '</div></div>' + detail + '</div>';
    }).join('');
    if (qd && !st.length) return '';
    return '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        av(t) +
        '<div class="main"><div class="title">' + esc(t.name) + '</div>' +
        '<div class="meta">' + p.length + ' حاضر · ' + ab.length + ' غائب · ' + (st.length - p.length - ab.length) + ' بدون تسجيل</div></div>' +
      '</div>' +
      '<div class="list" style="margin-top:12px">' + rows + '</div>' +
    '</div>';
  }).join('');

  return '<div class="daybar">' +
      '<button class="daynav" data-act="rep-day" data-step="-1" aria-label="يوم أحدث" title="يوم أحدث"' + (day >= today() ? ' disabled' : '') + '>' + icon('chevR') + '</button>' +
      '<div class="rep-day"><div class="d-hijri" style="font-size:15px">' + fmtHijri(day) + '</div><div class="d-greg">' + fmtLong(day) + '</div></div>' +
      '<button class="daynav" data-act="rep-day" data-step="1" aria-label="يوم أقدم" title="يوم أقدم">' + icon('chevL') + '</button>' +
    '</div>' +
    '<div class="kpis three" style="margin-bottom:14px">' +
      kpi('حضور اليوم', 'clipboard', present, 'من ' + DB.students.length + ' ' + arN(DB.students.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا')) +
      kpi('غياب اليوم', 'alert', absent, 'مسجّل غيابهم', absent ? 'warn' : '') +
      kpi('بدون تسجيل', 'clock', notMarked, 'لم يُسجَّل لهم حضور') +
    '</div>' +
    searchBox('daily', 'ابحث باسم الطالب أو المحفظ') +
    '<div class="list">' + (teacherCards || empty('search', 'لا يوجد طالب بهذا الاسم', 'جرّب اسمًا آخر أو امسح البحث.')) + '</div>';
}

function viewAdminPayments() {
  const month = ui.month || monthKey(today());
  const paid = DB.students.filter(s => paidFor(s.id, month) > 0);
  const collected = DB.students.reduce((n, s) => n + paidFor(s.id, month), 0);
  const remaining = DB.students.reduce((n, s) => n + dueFor(s, month), 0);
  const qp = norm(qOf('payments'));
  const rows = DB.students.filter(s => hits(qp, s.name, teacherOf(s.teacherId).name, s.code)).map(s => {
    const p = paymentFor(s.id, month);
    const editing = ui.payFor === s.id;
    const paid = paidFor(s.id, month);
    const due = dueFor(s, month);
    const st = payState(s, month);
    return '<div class="row col"><div class="row-top">' +
      av(s) +
      '<div class="main"><div class="title">' + esc(s.name) + '</div>' +
      '<div class="meta">' + esc(teacherOf(s.teacherId).name) + ' · الاشتراك ' + (s.fee || 0) + ' · المدفوع ' + paid + ' · المتبقي ' + due + ' ج.م</div></div>' +
      '<div class="trail">' + (st === 'full' ? '<span class="badge ok">مكتمل</span>'
        : st === 'part' ? '<span class="badge due">متبقي ' + due + '</span>'
        : '<span class="badge">لم يُدفع</span>') +
        (p ? '<button class="act" data-act="print-receipt" data-id="' + p.id + '" title="طبع إيصال الدفعة">' + icon('download') + '<span>إيصال</span></button>' : '') +
        '<button class="btn ghost sm" data-act="pay-ask" data-id="' + s.id + '">' + (paid > 0 ? 'تعديل الدفع' : 'تسجيل الدفع') + '</button>' + '</div>' +
    '</div>' +
    (editing ? '<div class="row-panel">' +
      '<span class="lbl">المدفوع</span><input id="payAmount" type="number" min="0" value="' + (paid > 0 ? paid : (s.fee || 0)) + '" dir="ltr">' +
      '<span class="lbl">التاريخ</span>' + dateInput('payDate', p ? p.date : today()) +
      '<span class="lbl">متبقي ' + due + ' ج.م</span>' +
      '<div class="panel-actions">' +
        (due > 0 ? '<button class="btn ghost sm" data-act="pay-rest" data-id="' + s.id + '">دفع المتبقي</button>' : '') +
        '<button class="btn primary sm" data-act="pay-save" data-id="' + s.id + '">حفظ</button>' +
        '<button class="btn ghost sm" data-act="cancel-panel">إلغاء</button>' +
      '</div></div>' : '') +
    '</div>';
  }).join('');

  return '<div class="daybar">' +
      '<button class="daynav" data-act="month-step" data-step="-1" aria-label="شهر أحدث" title="شهر أحدث"' + (month >= monthKey(today()) ? ' disabled' : '') + '>' + icon('chevR') + '</button>' +
      '<div class="rep-day"><div class="d-hijri" style="font-size:15px">' + monthLabel(month) + '</div><div class="d-greg">سجل مدفوعات الشهر</div></div>' +
      '<button class="daynav" data-act="month-step" data-step="1" aria-label="شهر أقدم" title="شهر أقدم">' + icon('chevL') + '</button>' +
    '</div>' +
    '<div class="kpis" style="margin-bottom:14px">' +
      kpi('محصّل', 'check', collected + ' ج.م', paid.length + ' من ' + DB.students.length + ' ' + arN(DB.students.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا')) +
      kpi('متبقّي', 'clock', remaining + ' ج.م', 'لم يُحصَّل بعد', remaining ? 'warn' : '') +
      kpi('لم يُدفع', 'alert', DB.students.length - paid.length, 'بدون أي دفعة', (DB.students.length - paid.length) ? 'warn' : '') +
    '</div>' +
    '<div class="tool-row"><button class="btn ghost sm" data-act="exp-payments">' + icon('download') + 'تصدير المدفوعات CSV</button></div>' +
    searchBox('payments', 'ابحث باسم الطالب أو المحفظ') +
    '<div class="list">' + (rows || (qp ? empty('search', 'لا يوجد طالب بهذا الاسم', 'جرّب اسمًا آخر أو امسح البحث.')
      : empty('users', 'لا يوجد طلاب بعد', 'سجّل طالبًا أولًا لتتابع مدفوعاته.'))) + '</div>';
}

/* ---------- settings ---------- */
function meRecord() {
  const e = eff();
  if (e.role === 'parent') {
    const list = DB.parents || [];
    return list.find(p => p.profileId === e.id) || list.find(p => p.id === e.id) ||
      { id: e.id, name: e.name || '', phones: e.phone ? [e.phone] : [] };
  }
  return e.role === 'admin' ? DB.admins.find(a => a.id === e.id)
    : e.role === 'teacher' ? teacherOf(e.id) : studentOf(e.id);
}
const draftOf = (cur, draft) => (draft === undefined ? cur : draft);

function bigAvatar(name, photo, sq) {
  return photo
    ? '<img class="avatar lg' + (sq ? ' sq' : '') + '" src="' + photo + '" alt="">'
    : '<div class="avatar lg' + (sq ? ' sq' : '') + '">' + (sq ? icon('book') : initial(stripTitle(name))) + '</div>';
}

/* ---------- الإعدادات: ليستة، كل بند لوحده وله صفحته ---------- */
function settingsRow(page, ic, title, sub, act) {
  const attrs = act === 'privacy'
    ? ' href="privacy.html" target="_blank" rel="noopener"'
    : ' type="button" data-act="set-open" data-page="' + page + '"';
  const tag = act === 'privacy' ? 'a' : 'button';
  return '<' + tag + ' class="set-row"' + attrs + '>' +
    '<span class="set-ic">' + icon(ic) + '</span>' +
    '<span class="set-txt"><b>' + esc(title) + '</b>' + (sub ? '<em>' + esc(sub) + '</em>' : '') + '</span>' +
    '<span class="set-chev">' + icon('chevL') + '</span>' +
  '</' + tag + '>';
}

function viewSettings() {
  if (ui.setPage) return settingsPage(ui.setPage);
  const e = eff();
  const me = meRecord();
  const ph = (personPhones(me, e.role) || []).filter(Boolean);
  return '<div class="page-settings">' +
    '<div class="set-top"><button class="set-back" type="button" data-act="set-exit" aria-label="رجوع">' + icon('chevR') + '</button>' +
      '<h2>الإعدادات</h2></div>' +
    '<div class="page-head"><p>كل بند لوحده — دوس على اللي تحبه</p></div>' +
    '<div class="set-group"><div class="set-group-h">الحساب</div>' +
      settingsRow('me', 'users', 'بياناتي', me.name + (ph[0] ? ' · ' + ph[0] : '')) +
      settingsRow('password', 'key', 'كلمة السر', 'غيّر كلمة السر بتاعتك') +
      settingsRow('account', 'logout', 'الحساب والخروج', 'الخصوصية والخروج من الحساب') +
    '</div>' +
    (e.role === 'admin'
      ? '<div class="set-group"><div class="set-group-h">المركز</div>' +
          settingsRow('center', 'book', 'بيانات المركز', DB.center.name) +
          settingsRow('ops', 'shield', 'التشغيل والنسخ الاحتياطي', 'آخر نسخة وفحص التشغيل') +
          settingsRow('sample', 'trash', 'البيانات التجريبية', 'مسح بيانات العرض قبل التسليم') +
        '</div>'
      : '') +
    '<div class="set-group"><div class="set-group-h">التطبيق</div>' +
      settingsRow('install', 'download', 'تنزيل التطبيق', 'ثبّته على الشاشة الرئيسية') +
      settingsRow('', 'shield', 'الخصوصية وحماية بيانات الأطفال', 'صفحة الخصوصية', 'privacy') +
    '</div>' +
  '</div>';
}

function settingsPage(page) {
  const e = eff();
  const me = meRecord();
  const isAdmin = e.role === 'admin';
  const myPhoto = draftOf(me.photo, ui.photoDraft);
  const cPhoto = isAdmin ? draftOf(DB.center.photo, ui.centerDraft) : null;
  const titles = {
    me: 'بياناتي', center: 'بيانات المركز', password: 'كلمة السر',
    install: 'تنزيل التطبيق', ops: 'التشغيل والنسخ الاحتياطي',
    sample: 'البيانات التجريبية', account: 'الحساب'
  };
  const saveBar = '<div class="settings-save"><button class="btn primary wide" data-act="save-settings">حفظ التغييرات</button></div>';
  let body = '';
  if (page === 'me') {
    body = '<div class="card">' +
        (e.role === 'parent' ? '' : '<div class="set-photo">' + bigAvatar(me.name, myPhoto, false) +
          '<div class="set-photo-act">' +
            '<label class="btn ghost sm file-btn">' + icon('camera') + 'تغيير الصورة<input type="file" id="phMe" accept="image/*"></label>' +
            (myPhoto ? '<button class="btn ghost sm" data-act="rm-photo">إزالة</button>' : '') +
          '</div>' +
        '</div>') +
        '<label class="field"><span>الاسم الظاهر</span><input id="setName" value="' + esc(me.name) + '"></label>' +
        '<div class="hint">الاسم ده اللي بيظهر في القوائم والتقارير.</div>' +
        '<div class="field"><span>أرقام الهاتف</span>' + phoneList('setph', personPhones(me, e.role)) +
          '<div class="hint">تقدر تضيف أكتر من رقم، وأول رقم هو الرقم الأساسي.</div></div>' +
      '</div>' + saveBar;
  } else if (page === 'center' && isAdmin) {
    body = '<div class="card">' +
        '<div class="set-photo">' + bigAvatar(DB.center.name, cPhoto, true) +
          '<div class="set-photo-act">' +
            '<label class="btn ghost sm file-btn">' + icon('camera') + 'صورة المركز<input type="file" id="phCenter" accept="image/*"></label>' +
            (cPhoto ? '<button class="btn ghost sm" data-act="rm-center-photo">إزالة</button>' : '') +
          '</div>' +
        '</div>' +
        '<label class="field"><span>اسم المركز</span><input id="setCenter" value="' + esc(DB.center.name) + '"></label>' +
        '<label class="field"><span>هاتف المركز</span><input id="setCenterPhone" value="' + esc(DB.center.phone || '') + '" dir="ltr" inputmode="tel"></label>' +
        '<label class="field"><span>رابط صورة المركز للأيقونة (اختياري)</span><input id="setIconUrl" value="' + esc(DB.center.iconUrl || '') + '" dir="ltr" placeholder="https://.../logo.png"></label>' +
        '<div class="hint">لأيقونة التطبيق على الشاشة الرئيسية. لازم رابط صورة عام على النت (png أو jpg)، لأن أندرويد بينزّل الأيقونة بنفسه وقت التثبيت. الصورة اللي بترفعها هنا بتظهر جوّه البرنامج على الجهاز ده بس.</div>' +
        '<div class="hint">الاسم والصورة بيظهروا في الترويسة وشاشة الدخول، والهاتف تحت اسم المركز.</div>' +
      '</div>' + saveBar +
      '<div class="hint" style="text-align:center;margin-top:10px">اسم المركز وهاتفه وصورته بيظهروا في الترويسة والإيصالات والتقارير.</div>';
  } else if (page === 'password') {
    body = passwordCard();
  } else if (page === 'install') {
    body = installBlock();
  } else if (page === 'ops' && isAdmin) {
    body = opsCard();
  } else if (page === 'sample' && isAdmin) {
    body = sampleCard();
  } else if (page === 'account') {
    body = '<div class="card">' +
        '<a class="btn ghost wide" href="privacy.html" target="_blank" rel="noopener" style="margin-bottom:8px;text-decoration:none">' + icon('shield') + 'الخصوصية وحماية بيانات الأطفال</a>' +
        (ui.confirmLogout
          ? '<div class="row-panel danger-panel" style="margin:0"><span class="lbl">تأكيد الخروج من الحساب؟</span>' +
            '<div class="panel-actions">' +
              '<button class="btn danger sm hold" data-hold="650" data-act="do-logout">نعم، خروج<span class="hold-hint">اضغط باستمرار</span></button>' +
              '<button class="btn ghost sm" data-act="cancel-logout">إلغاء</button>' +
            '</div></div>'
          : '<button class="btn ghost wide" data-act="ask-logout">' + icon('logout') + 'خروج من الحساب</button>') +
      '</div>';
  } else {
    ui.setPage = null;
    return viewSettings();
  }
  return '<div class="page-settings">' +
    '<div class="set-top"><button class="set-back" type="button" data-act="set-back" aria-label="رجوع">' + icon('chevR') + '</button>' +
      '<h2>' + (titles[page] || 'الإعدادات') + '</h2></div>' +
    body +
  '</div>';
}

function readPhoto(file, cb) {
  if (!file) return cb(undefined);
  const fr = new FileReader();
  fr.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 512;
      const sc = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round((img.width || 1) * sc));
      cv.height = Math.max(1, Math.round((img.height || 1) * sc));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      let out = null;
      try { out = cv.toDataURL('image/jpeg', 0.82); } catch (err) { out = null; }
      cb(out);
    };
    img.onerror = () => cb(null);
    img.src = fr.result;
  };
  fr.onerror = () => cb(null);
  fr.readAsDataURL(file);
}

/* ---------- تطبيق قابل للتثبيت: الاسم والأيقونة يتبعوا بيانات المركز ---------- */
function iconFromPhoto(photo, size) {
  return new Promise(res => {
    if (!photo) return res(null);
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const g = cv.getContext('2d');
      g.fillStyle = '#0B5445';
      g.fillRect(0, 0, size, size);
      const sc = Math.min(size / (img.width || 1), size / (img.height || 1));
      const w = (img.width || 1) * sc, h = (img.height || 1) * sc;
      g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      try { res(cv.toDataURL('image/png')); } catch (e) { res(null); }
    };
    img.onerror = () => res(null);
    img.src = photo;
  });
}

let lastIconKey = null;
function applyInstallBrand() {
  const c = (DB && DB.center) || {};
  const key = (c.photo || '') + '|' + (c.name || '') + '|' + (c.iconUrl || '');
  if (key === lastIconKey) return;
  lastIconKey = key;
  const setLink = (rel, href) => {
    let el = document.querySelector('link[rel="' + rel + '"]');
    if (!el) { el = document.createElement('link'); el.rel = rel; document.head.appendChild(el); }
    el.href = href;
  };
  if (!window.__defaultApple) {
    const a = document.querySelector('link[rel="apple-touch-icon"]');
    window.__defaultApple = a ? a.getAttribute('href') : '';
  }
  const defIcon = new URL('icon.svg', location.href).href;
  const brand = { name: c.name || 'تحفيظ', photo: c.photo || null, iconUrl: c.iconUrl || '' };
  /* نسخة للـservice worker (لو حد قرا /manifest.webmanifest من الشبكة) */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(reg => {
      const target = reg.active || navigator.serviceWorker.controller;
      if (target) target.postMessage({ type: 'brand', brand: brand });
    }).catch(() => {});
  }
  if (!c.photo) {
    window.__iconSmall = null;
    setLink('icon', defIcon);
    setLink('apple-touch-icon', window.__defaultApple || defIcon);
    return;
  }
  iconFromPhoto(c.photo, 192).then(small => {
    window.__iconSmall = small;
    setLink('icon', small || defIcon);
    setLink('apple-touch-icon', small || window.__defaultApple || defIcon);
  });
}

/* تثبيت التطبيق */
let installEvt = null;
window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEvt = ev; syncInstallUI(); render(false); });
window.addEventListener('appinstalled', () => { installEvt = null; syncInstallUI(); toast('تم تثبيت التطبيق على جهازك'); });

function installBlock() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (standalone) return '<div class="card"><div class="reset-txt"><b>التطبيق مثبَّت</b><span>الموقع مفتوح كتطبيق على الجهاز ده.</span></div></div>';
  return '<div class="card">' +
    '<div class="reset-txt" style="margin-bottom:10px"><b>تنزيل الموقع كتطبيق</b><span>بيتثبت على الشاشة الرئيسية ويفتح لوحده من غير شريط المتصفح. الاسم والصورة بيجوا من بيانات المركز.</span></div>' +
    (installEvt
      ? '<button class="btn primary wide" data-act="do-install">تثبيت التطبيق</button>'
      : '<div class="hint">على الآيفون: زرار المشاركة في سفاري ← «إضافة إلى الشاشة الرئيسية». على أندرويد: قائمة المتصفح ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</div>') +
    '<div class="hint" style="margin-top:8px">جوه الموقع الاسم واللوجو بيتغيّروا فورًا. أيقونة التطبيق على الشاشة الرئيسية: أندرويد بيحدّثها لوحده بعد ما تفتح التطبيق تاني، والآيفون لازم تمسح التطبيق وتضيفه من جديد.</div>' +
  '</div>';
}

function applyBrand() {
  const c = (DB && DB.center) || { name: '', photo: null, phone: '' };
  document.title = c.name || 'تحفيظ';
  /* الآيفون بياخد اسم التطبيق من الميتا دي وقت الإضافة، مش من المانيفست */
  const words = String(c.name || '').trim().split(/\s+/);
  const shortName = words.length > 2 ? words.slice(0, 2).join(' ') : (c.name || 'مركز تحفيظ القرآن');
  let t = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (!t) { t = document.createElement('meta'); t.name = 'apple-mobile-web-app-title'; document.head.appendChild(t); }
  t.setAttribute('content', shortName);
  let tt = document.querySelector('meta[name="application-name"]');
  if (!tt) { tt = document.createElement('meta'); tt.name = 'application-name'; document.head.appendChild(tt); }
  tt.setAttribute('content', shortName);
  applyInstallBrand();
  ['#centerNameApp', '#centerNameLogin'].forEach(sel => { const el = $(sel); if (el) el.textContent = c.name || 'تحفيظ'; });
  const ph = $('#centerPhoneLogin');
  if (ph) { ph.textContent = c.phone ? 'هاتف المركز: ' + c.phone : ''; ph.hidden = !c.phone; }
  const fl = $('#footLine');
  if (fl) fl.textContent = c.phone ? 'هاتف المركز: ' + c.phone : '';
  ['#centerMarkApp', '#centerMarkLogin'].forEach(sel => {
    const el = $(sel); if (!el) return;
    el.classList.toggle('photo', !!c.photo);
    el.innerHTML = c.photo ? '<img src="' + c.photo + '" alt="">' : icon('book');
  });
}

/* ---------- لوحة التعديل: الإدارة تعدّل أي بيانات مخزّنة ---------- */
function openSheet(o) { ui.sheet = Object.assign({ confirmDel: false }, o); renderSheet(); }
function closeSheet() { ui.sheet = null; renderSheet(); }

function captureSheetRecs() {
  if (!ui.sheet || !ui.sheet.recs) return;
  $$('.sh-rec').forEach(el => {
    const i = +el.dataset.i;
    const t = el.querySelector('.shRecText');
    const g = el.querySelector('.shRecGrade');
    const m = el.querySelector('.shRecMist');
    if (!ui.sheet.recs[i]) return;
    if (t) ui.sheet.recs[i].text = t.value;
    if (g) ui.sheet.recs[i].grade = g.value;
    if (m) ui.sheet.recs[i].mistakes = m.value === '' ? null : Number(m.value);
  });
}
function captureAttSheet() {
  const f = attFilterDefault();
  const t = $('#afTeacher'); if (t) f.teacher = t.value;
  const m = $('#afMonth'); if (m) f.month = m.value;
  const fr = $('#afFrom'); if (fr && fr.value) f.from = fr.value;
  const to = $('#afTo'); if (to && to.value) f.to = to.value;
  f.students = $$('.afPick').filter(c => c.checked).map(c => c.value);
}
function captureSheetTop() {
  if (!ui.sheet) return;
  const d = $('#shDate'); if (d && d.value) ui.sheet.date = d.value;
  const n = $('#shNotes'); if (n) ui.sheet.notes = n.value;
}

function recSheetRow(r, i) {
  return '<div class="sh-rec" data-i="' + i + '">' +
    '<input class="shRecText" data-i="' + i + '" value="' + esc(r.text || '') + '" placeholder="مثال: الكهف من 10 إلى 20">' +
    '<div class="sh-rec-row">' +
      '<select class="shRecGrade" data-i="' + i + '" aria-label="التقدير">' +
        GRADES.map(g => '<option' + (r.grade === g ? ' selected' : '') + '>' + g + '</option>').join('') +
      '</select>' +
      '<input class="shRecMist" data-i="' + i + '" type="number" min="0" placeholder="أخطاء" value="' + (r.mistakes == null ? '' : r.mistakes) + '" dir="ltr">' +
      '<button class="icon-btn danger" data-act="sh-rec-del" data-i="' + i + '" title="حذف التسميع" aria-label="حذف التسميع">' + icon('trash') + '</button>' +
    '</div>' +
  '</div>';
}

function renderSheet() {
  const box = $('#sheet');
  if (!box) return;
  const sh = ui.sheet;
  if (!sh) { box.hidden = true; box.innerHTML = ''; tfHistoryTick(); return; }
  let title = '', body = '', foot = '';

  if (sh.kind === 'person') {
    const role = sh.role;
    const rec = role === 'student' ? studentOf(sh.id) : role === 'teacher' ? teacherOf(sh.id) : role === 'parent' ? parentOf(sh.id) : adminOf(sh.id);
    if (!rec) { ui.sheet = null; box.hidden = true; box.innerHTML = ''; return; }
    title = role === 'student' ? 'تعديل بيانات الطالب' : role === 'teacher' ? 'تعديل بيانات المحفظ' : role === 'parent' ? 'تعديل بيانات ولي الأمر' : 'تعديل بيانات الإداري';
    body =
      '<label class="field"><span>الاسم</span><input id="shName" value="' + esc(rec.name) + '"></label>' +
      (role === 'parent' && rec.hasLogin === false
        ? '<div class="hint">ولي الأمر ده متسجّل في بيانات الطالب بس، ومفيش ليه حساب دخول.</div>'
        : '<div class="field-row">' +
            '<label class="field"><span>كود الدخول</span><input id="shCode" value="' + esc(rec.code) + '" dir="ltr" inputmode="numeric"></label>' +
          '</div>') +
      (role === 'student' ? '' : '<div class="field"><span>أرقام الهاتف</span>' + phoneList('editp', personPhones(rec, role)) + '</div>') +
      (role === 'student'
        ? '<label class="field"><span>المحفظ</span><select id="shTeacher">' + teacherOptions(rec.teacherId) + '</select></label>' +
          '<div class="field"><span>أرقام الطالب</span>' + phoneList('edits', rec.studentPhones || []) + '</div>' +
          '<label class="field"><span>ولي الأمر</span><input id="shGuardian" value="' + esc(rec.guardian || '') + '"></label>' +
          '<div class="field"><span>أرقام ولي الأمر</span>' + phoneList('editg', rec.guardianPhones || []) + '</div>' +
          '<div class="field-row">' +
            '<label class="field"><span>الجزء</span><input id="shJuz" type="number" min="1" max="30" value="' + (rec.juz || 1) + '" dir="ltr"></label>' +
            '<label class="field"><span>الاشتراك الشهري (ج.م)</span><input id="shFee" type="number" min="0" value="' + (rec.fee || 0) + '" dir="ltr"></label>' +
          '</div>' +
          '<div class="field"><span>أيام الحضور</span>' + dayPicker('edit', rec.days) + '<div class="hint">أيام الحضور يحددها المركز.</div></div>'
        : '');
    foot = '<button class="btn primary wide" data-act="sheet-save">حفظ التعديلات</button>';
  }

  if (sh.kind === 'record') {
    const s = studentOf(sh.sid);
    if (!s) { ui.sheet = null; box.hidden = true; box.innerHTML = ''; return; }
    const att = attendanceOf(sh.sid, sh.origDate);
    const ses = sessionOf(sh.sid, sh.origDate);
    if (!sh.recs) sh.recs = ses ? ses.recitations.map(r => Object.assign({}, r)) : [];
    if (sh.notes == null) sh.notes = ses ? (ses.notes || '') : '';
    if (!sh.status) sh.status = att ? att.status : 'none';
    title = 'يوم ' + fmtShort(sh.origDate) + ' — ' + s.name;
    body =
      '<label class="field"><span>التاريخ</span>' + dateInput('shDate', sh.date) + '</label>' +
      '<div class="field"><span>الحضور</span><div class="seg3 wide three">' +
        [['present', 'حاضر'], ['absent', 'غائب'], ['none', 'بدون تسجيل']].map(x =>
          '<button type="button" data-act="sh-status" data-status="' + x[0] + '" aria-pressed="' + (sh.status === x[0]) + '">' + x[1] + '</button>').join('') +
      '</div></div>' +
      (sh.status === 'absent'
        ? '<p class="log-empty">الطالب غائب في اليوم ده، فلا يُسجَّل تسميع.</p>'
        : '<div class="sec-head" style="margin:6px 2px 8px"><h3>التسميع</h3><span class="hint">' + sh.recs.length + '</span></div>' +
          '<div id="shRecs">' + sh.recs.map(recSheetRow).join('') + '</div>' +
          '<button class="btn ghost sm" data-act="sh-rec-add">' + icon('plus') + 'إضافة تسميع</button>' +
          '<label class="field" style="margin-top:12px"><span>ملاحظات الحصة</span><textarea id="shNotes">' + esc(sh.notes) + '</textarea></label>');
    foot = '<button class="btn primary wide" data-act="sheet-save">حفظ اليوم</button>' +
      (att || ses ? '<button class="btn ghost wide hold" data-hold="650" data-act="sheet-del">' + icon('trash') + 'حذف سجل اليوم<span class="hold-hint">اضغط باستمرار</span></button>' : '');
  }

  if (sh.kind === 'hw') {
    const h = DB.homework.find(x => x.id === sh.id);
    if (!h) { ui.sheet = null; box.hidden = true; box.innerHTML = ''; return; }
    const s = studentOf(h.studentId);
    title = 'تعديل الواجب' + (s ? ' — ' + s.name : '');
    body =
      '<label class="field"><span>نص الواجب</span><textarea id="shHwText">' + esc(h.text) + '</textarea></label>' +
      '<div class="field-row">' +
        '<label class="field"><span>التاريخ</span>' + dateInput('shHwDate', h.date) + '</label>' +
        '<label class="field"><span>الحالة</span><select id="shHwStatus">' +
          [['open', 'بانتظار التسليم'], ['done', 'مُسلَّم'], ['carried', 'انتقل للمراجعة']].map(x =>
            '<option value="' + x[0] + '"' + (h.status === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') +
        '</select></label>' +
      '</div>' +
      (h.submission ? '<div class="hint">تسليم مسجّل: ' + fmtShort(h.submission.date) + ' — ' + esc(gradeText(h.submission)) + '</div>' : '');
    foot = '<button class="btn primary wide" data-act="sheet-save">حفظ الواجب</button>' +
      '<button class="btn ghost wide hold" data-hold="650" data-act="sheet-del">' + icon('trash') + 'حذف الواجب<span class="hold-hint">اضغط باستمرار</span></button>';
  }

  if (sh.kind === 'pay') {
    const s = studentOf(sh.sid);
    if (!s) { ui.sheet = null; box.hidden = true; box.innerHTML = ''; return; }
    const p = paymentFor(sh.sid, sh.month);
    title = 'دفعة ' + monthLabel(sh.month) + ' — ' + s.name;
    body =
      '<div class="field-row">' +
        '<label class="field"><span>المدفوع (ج.م)</span><input id="shAmount" type="number" min="0" value="' + (p ? (Number(p.amount) || 0) : (s.fee || 0)) + '" dir="ltr"></label>' +
        '<label class="field"><span>تاريخ الدفع</span>' + dateInput('shPayDate', p ? p.date : today()) + '</label>' +
      '</div>' +
      '<div class="hint">الاشتراك ' + (s.fee || 0) + ' ج.م · المدفوع ' + paidFor(sh.sid, sh.month) + ' ج.م · المتبقي ' + dueFor(s, sh.month) + ' ج.م</div>' +
      (dueFor(s, sh.month) > 0 ? '<button class="btn ghost wide" data-act="sheet-pay-rest">دفع المتبقي (' + dueFor(s, sh.month) + ' ج.م)</button>' : '');
    foot = '<button class="btn primary wide" data-act="sheet-save">حفظ الدفعة</button>' +
      (p ? '<button class="btn ghost wide hold" data-hold="650" data-act="sheet-del">' + icon('trash') + 'حذف الدفعة<span class="hold-hint">اضغط باستمرار</span></button>' : '');
  }

  if (sh.kind === 'attfilter') {
    const f = attFilterDefault();
    const scope = f.teacher === 'all' ? DB.students : studentsOf(f.teacher);
    const pick = sh.pick || [];
    title = 'تقرير الحضور';
    body =
      '<label class="field"><span>المحفظ</span><select id="afTeacher">' +
        '<option value="all"' + (f.teacher === 'all' ? ' selected' : '') + '>كل المحفظين</option>' +
        DB.teachers.map(t => '<option value="' + t.id + '"' + (f.teacher === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') +
      '</select></label>' +
      '<div class="field"><span>الطلاب</span>' +
        '<div class="picklist">' + (scope.slice().sort(byName).map(x =>
          '<label class="pickrow"><input type="checkbox" class="afPick" value="' + x.id + '"' + (pick.indexOf(x.id) > -1 ? ' checked' : '') + '>' +
            '<span>' + esc(x.name) + '</span><i>' + esc(x.code) + '</i></label>').join('') || '<div class="hint">لا يوجد طلاب.</div>') +
        '</div>' +
        '<div class="pick-acts">' +
          '<button type="button" class="linkbtn" data-act="af-all">تحديد الكل</button>' +
          '<button type="button" class="linkbtn" data-act="af-none">إلغاء التحديد</button>' +
          '<span class="hint">بدون تحديد = كل طلاب المحفظ</span>' +
        '</div>' +
      '</div>' +
      '<div class="field"><span>الفترة</span><div class="seg3 wide">' +
        [['month', 'شهر'], ['range', 'فترة محددة']].map(x =>
          '<button type="button" data-act="af-mode" data-mode="' + x[0] + '" aria-pressed="' + (f.mode === x[0]) + '">' + x[1] + '</button>').join('') +
      '</div></div>' +
      (f.mode === 'month'
        ? '<label class="field"><span>الشهر</span><select id="afMonth">' +
            recentMonths(6).map(m => '<option value="' + m + '"' + (f.month === m ? ' selected' : '') + '>' + monthLabel(m) + '</option>').join('') +
          '</select></label>'
        : '<div class="field-row">' +
            '<label class="field"><span>من تاريخ</span>' + dateInput('afFrom', f.from) + '</label>' +
            '<label class="field"><span>إلى تاريخ</span>' + dateInput('afTo', f.to) + '</label>' +
          '</div>');
    foot = '<button class="btn primary wide" data-act="af-print">تحميل PDF</button>';
  }

  if (sh.kind === 'req') {
    const r = DB.requests.find(x => x.id === sh.id);
    if (!r) { ui.sheet = null; box.hidden = true; box.innerHTML = ''; return; }
    title = 'تعديل الطلب';
    body =
      '<label class="field"><span>اسم الطالب</span><input id="shName" value="' + esc(r.name) + '"></label>' +
      '<label class="field"><span>ولي الأمر</span><input id="shGuardian" value="' + esc(r.guardian) + '"></label>' +
      '<div class="field"><span>أرقام ولي الأمر</span>' + phoneList('req', r.phones || []) + '</div>' +
      '<label class="field"><span>ملاحظة</span><textarea id="shNote">' + esc(r.note || '') + '</textarea></label>' +
      '<div class="hint">أيام الحضور تُحدَّد عند القبول من صفحة الطلبات.</div>';
    foot = '<button class="btn primary wide" data-act="sheet-save">حفظ الطلب</button>' +
      '<button class="btn ghost wide hold" data-hold="650" data-act="sheet-del">تجاهل الطلب<span class="hold-hint">اضغط باستمرار</span></button>';
  }

  if (sh.confirmDel) {
    foot = '<div class="row-panel danger-panel" style="margin:0"><span class="lbl">تأكيد الحذف؟</span>' +
      '<div class="panel-actions">' +
        '<button class="btn danger sm hold" data-hold="650" data-act="sheet-del">نعم، احذف<span class="hold-hint">اضغط باستمرار</span></button>' +
        '<button class="btn ghost sm" data-act="sheet-del-cancel">إلغاء</button>' +
      '</div></div>';
  }

  box.hidden = false;
  box.innerHTML = '<button class="sheet-scrim" data-act="sheet-close" aria-label="إغلاق" tabindex="-1"></button>' +
    '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="sheet-head"><b>' + esc(title) + '</b>' +
        '<button class="icon-btn" data-act="sheet-close" aria-label="إغلاق">' + icon('x') + '</button>' +
      '</div>' +
      '<div class="sheet-body">' + body + '</div>' +
      '<div class="sheet-foot">' + foot + '</div>' +
    '</div>';
  tfHistoryTick();
}


/* ---------- تقارير PDF ---------- */
const docStats = items => '<div class="doc-stats">' + items.map(i =>
  '<div class="dstat"><span>' + esc(i[0]) + '</span><b>' + esc(i[1]) + '</b></div>').join('') + '</div>';

const docTable = (head, rows, cls) =>
  '<table class="doc-table ' + (cls || '') + '"><thead><tr>' +
  head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
  rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') +
  '</tbody></table>';

const docSection = (title, body, hint) =>
  '<section class="doc-sec"><div class="doc-sec-head"><h2>' + esc(title) + '</h2>' +
  (hint ? '<span>' + esc(hint) + '</span>' : '') + '</div>' + body + '</section>';

function docShell(title, period, body, filters) {
  const c = (DB && DB.center) || {};
  return '<div class="doc">' +
    '<header class="doc-head">' +
      '<div class="doc-brand">' +
        (c.photo ? '<img class="doc-logo" src="' + c.photo + '" alt="">' : '<span class="doc-logo">' + icon('book') + '</span>') +
        '<div class="doc-brand-t"><b>' + esc(c.name) + '</b><span>' + esc(c.phone || '') + '</span></div>' +
      '</div>' +
      '<div class="doc-meta">' +
        '<h1>' + esc(title) + '</h1>' +
        '<span class="doc-period">' + esc(period) + '</span>' +
        (filters ? '<span>' + esc(filters) + '</span>' : '') +
        '<span>صدر في ' + fmtHijri(today()) + ' · ' + fmtLong(today()) + '</span>' +
      '</div>' +
    '</header>' +
    body +
    '<footer class="doc-foot"><span>' + esc(c.name) + '</span><span>تقرير صادر من نظام المركز — ' + fmtLong(today()) + '</span></footer>' +
  '</div>';
}

const byName = (a, b) => a.name.localeCompare(b.name, 'ar');

function pdfPayRows(month) {
  return DB.students.slice().sort(byName).map((s, i) => {
    const t = teacherOf(s.teacherId);
    const p = paymentFor(s.id, month);
    const paid = paidFor(s.id, month);
    const due = dueFor(s, month);
    return [String(i + 1), esc(s.name), esc(s.code), esc(t ? t.name : '—'), (s.fee || 0) + ' ج.م',
      paid ? paid + ' ج.م' : '—', due + ' ج.م', p ? fmtShort(p.date) : '—',
      due <= 0 ? '<span class="dok">مدفوع بالكامل</span>'
        : paid > 0 ? '<span class="dno">متبقي ' + due + ' ج.م</span>'
        : '<span class="dno">لم يُدفع</span>'];
  });
}

function pdfPayBody(month) {
  const list = DB.students;
  const paid = list.filter(s => paidFor(s.id, month) > 0);
  const full = list.filter(s => paidFor(s.id, month) > 0 && dueFor(s, month) <= 0);
  const total = list.reduce((n, s) => n + paidFor(s.id, month), 0);
  const due = list.reduce((n, s) => n + dueFor(s, month), 0);
  const expected = list.reduce((n, s) => n + (s.fee || 0), 0);
  return docSection('ملخص الشهر', docStats([
    ['عدد الطلاب', String(list.length)],
    ['دفعوا بالكامل', String(full.length)],
    ['دفعوا جزءًا', String(paid.length - full.length)],
    ['لم يدفعوا', String(list.length - paid.length)],
    ['إجمالي المحصّل', total + ' ج.م'],
    ['إجمالي المتبقي', due + ' ج.م'],
    ['المتوقع للشهر', expected + ' ج.م']
  ]), 'شهر ' + monthLabel(month)) +
  docSection('تفصيل المدفوعات', docTable(
    ['#', 'الطالب', 'الكود', 'المحفظ', 'الاشتراك', 'المدفوع', 'المتبقي', 'تاريخ الدفع', 'الحالة'],
    pdfPayRows(month)));
}

/* تصفية تقرير الحضور */
function attFilterDefault() {
  if (!ui.attF) ui.attF = { teacher: 'all', students: [], mode: 'month', month: ui.month || monthKey(today()), from: daysAgo(29), to: today() };
  return ui.attF;
}
const attPeriodLabel = f => f.mode === 'range'
  ? 'من ' + fmtShort(f.from) + ' إلى ' + fmtShort(f.to)
  : 'شهر ' + monthLabel(f.month);
function attScope(f) {
  return DB.students.filter(s => (f.teacher === 'all' || s.teacherId === f.teacher) &&
    (!f.students.length || f.students.indexOf(s.id) > -1)).sort(byName);
}
const attRange = f => f.mode === 'range' ? { from: f.from, to: f.to } : { from: f.month + '-01', to: f.month + '-31' };
function attFilterLabel(f) {
  const t = f.teacher === 'all' ? 'كل المحفظين' : (teacherOf(f.teacher) || {}).name || '';
  const n = attScope(f).length;
  return t + ' · ' + n + ' ' + arN(n, 'طالب', 'طالبان', 'طلاب', 'طالبًا');
}

function pdfAttBody(f) {
  const r = attRange(f);
  const scope = attScope(f);
  const inR = d => d >= r.from && d <= r.to;
  const days = DB.attendance.filter(a => inR(a.date) && scope.some(s => s.id === a.studentId));
  const pr = days.filter(a => a.status === 'present').length;
  const ab = days.filter(a => a.status === 'absent').length;
  const rows = scope.map((s, i) => {
    const mine = days.filter(a => a.studentId === s.id);
    const p = mine.filter(a => a.status === 'present').length;
    const b = mine.filter(a => a.status === 'absent').length;
    return [String(i + 1), esc(s.name), esc(s.code), esc(teacherOf(s.teacherId).name), String(p), String(b), String(p + b), (p + b) ? Math.round(p * 100 / (p + b)) + '%' : '—'];
  });
  const dates = Array.from(new Set(days.map(a => a.date))).sort((a, b) => b.localeCompare(a));
  const dateRows = dates.map(d => {
    const dd = days.filter(a => a.date === d);
    const p = dd.filter(a => a.status === 'present').length;
    const abs = dd.filter(a => a.status === 'absent');
    return [fmtHijriShort(d), DAYS[dow(d)], fmtShort(d), String(p), String(abs.length),
      esc(abs.map(a => (studentOf(a.studentId) || {}).name || '').filter(Boolean).join('، ') || '—')];
  });
  return docSection('ملخص الفترة', docStats([
    ['أيام مسجّلة', String(dates.length)],
    ['حضور', String(pr)],
    ['غياب', String(ab)],
    ['الطلاب', String(scope.length)],
    ['المحفظون', String(f.teacher === 'all' ? DB.teachers.length : 1)]
  ]), attPeriodLabel(f)) +
  docSection('ملخص الطلاب', docTable(['#', 'الطالب', 'الكود', 'المحفظ', 'حضور', 'غياب', 'أيام مسجّلة', 'نسبة الحضور'], rows)) +
  docSection('يوم بيوم', docTable(['التاريخ الهجري', 'اليوم', 'التاريخ الميلادي', 'حاضر', 'غائب', 'الغائبون'], dateRows));
}

function pdfAllBody(month) {
  const list = DB.students;
  const paid = list.filter(s => paymentFor(s.id, month));
  const total = paid.reduce((n, s) => n + (paymentFor(s.id, month).amount || 0), 0);
  const days = DB.attendance.filter(a => a.date.slice(0, 7) === month);
  const pr = days.filter(a => a.status === 'present').length;
  const ab = days.filter(a => a.status === 'absent').length;
  const attRows = list.slice().sort(byName).map((s, i) => {
    const mine = days.filter(a => a.studentId === s.id);
    const p = mine.filter(a => a.status === 'present').length;
    const b = mine.filter(a => a.status === 'absent').length;
    return [String(i + 1), esc(s.name), esc(s.code), esc(teacherOf(s.teacherId).name), String(p), String(b), String(p + b), (p + b) ? Math.round(p * 100 / (p + b)) + '%' : '—'];
  });
  return docSection('بيانات المركز', docStats([
    ['الطلاب', String(list.length)],
    ['المحفظون', String(DB.teachers.length)],
    ['الإداريون', String(DB.admins.length)],
    ['الطلبات الجديدة', String(DB.requests.length)],
    ['حضور الشهر', String(pr)],
    ['غياب الشهر', String(ab)],
    ['المحصّل', total + ' ج.م'],
    ['المتبقي', list.reduce((n, s) => n + dueFor(s, month), 0) + ' ج.م'],
    ['المتوقع', list.reduce((n, s) => n + (s.fee || 0), 0) + ' ج.م']
  ]), 'شهر ' + monthLabel(month)) +
  docSection('المدفوعات', docTable(['#', 'الطالب', 'الكود', 'المحفظ', 'الاشتراك', 'المدفوع', 'المتبقي', 'تاريخ الدفع', 'الحالة'], pdfPayRows(month))) +
  docSection('الحضور', docTable(['#', 'الطالب', 'الكود', 'المحفظ', 'حضور', 'غياب', 'أيام مسجّلة', 'نسبة الحضور'], attRows)) +
  docSection('المحفظون', docTable(['المحفظ', 'الهاتف', 'كود الدخول', 'عدد الطلاب'],
    DB.teachers.map(t => [esc(t.name), esc(phonesLabel(personPhones(t, 'teacher'))), esc(t.code), String(studentsOf(t.id).length)])));
}

/* ---------- تقارير التقدم: طالب / محفظ ---------- */
function progressRange() {
  return { from: daysAgo(29), to: today() };
}

function studentProgress(s, from, to) {
  const att = DB.attendance.filter(a => a.studentId === s.id && a.date >= from && a.date <= to);
  const ses = DB.sessions.filter(x => x.studentId === s.id && x.date >= from && x.date <= to);
  const recs = ses.reduce((arr, x) => arr.concat(x.recitations || []), []);
  const hws = homeworkOf(s.id).filter(h => h.date >= from && h.date <= to);
  const present = att.filter(a => a.status === 'present').length;
  const absent = att.filter(a => a.status === 'absent').length;
  const total = att.length;
  return {
    att, ses, recs, hws, present, absent, total,
    rate: total ? Math.round(present * 100 / total) : 0,
    openHw: hws.filter(h => h.status === 'open').length,
    doneHw: hws.filter(h => h.status === 'done').length
  };
}

function pdfStudentBody(sid, from, to) {
  const s = studentOf(sid);
  if (!s) return docSection('لا بيانات', '<p class="log-empty">لم يُعثر على الطالب.</p>');
  const t = teacherOf(s.teacherId);
  const st = studentProgress(s, from, to);
  const dayRows = st.ses.slice().sort((a, b) => b.date.localeCompare(a.date)).map(x => {
    const a = attendanceOf(s.id, x.date);
    const recText = (x.recitations || []).map(r => (r.text ? r.text + ' — ' : '') + gradeText(r)).join(' / ') || '—';
    return [fmtHijriShort(x.date), DAYS[dow(x.date)], fmtShort(x.date),
      a && a.status === 'absent' ? '<span class="dno">غائب</span>' : a ? '<span class="dok">حاضر</span>' : '—',
      esc(recText), esc(x.notes || '—')];
  });
  const GRADE_ORDER = ['ممتاز', 'جيد جدًا', 'جيد', 'ضعيف'];
  const recLines = st.ses.slice().sort((a, b) => b.date.localeCompare(a.date)).reduce((arr, x) => {
    (x.recitations || []).forEach(r => arr.push({ date: x.date, text: r.text || '—', grade: gradeText(r), mistakes: r.mistakes || 0 }));
    return arr;
  }, []);
  const gradeRank = g => { const i = GRADE_ORDER.indexOf(g); return i < 0 ? GRADE_ORDER.length : i; };
  const recSorted = recLines.slice().sort((a, b) => (gradeRank(a.grade) - gradeRank(b.grade)) || b.date.localeCompare(a.date));
  const gradeSummary = GRADE_ORDER.map(g => [g, recLines.filter(r => r.grade === g).length])
    .filter(x => x[1] > 0).map(x => x[0] + ': ' + x[1]).join(' · ');
  const months = recentMonths(3);
  const payRows = months.map(m => [monthLabel(m), (s.fee || 0) + ' ج.م', paidFor(s.id, m) + ' ج.م', dueFor(s.id, m) + ' ج.م',
    dueFor(s.id, m) <= 0 ? '<span class="dok">مكتمل</span>' : '<span class="dno">متبقي</span>']);
  return docSection('بيانات الطالب', docTable(['الطالب', 'المحفظ', 'كود الدخول', 'أيام الحضور', 'آخر موضع'],
      [[esc(s.name), esc(t ? t.name : '—'), esc(s.code || '—'), esc(daysLabel(s.days)),
        'الجزء ' + (s.juz || '—') + ' · ' + (window.SURAH_NAME ? SURAH_NAME(s.surahId) : '') + ' ' + (s.ayah || '')]])) +
    docSection('ملخص الفترة', docStats([
      ['أيام مسجّلة', String(st.total)],
      ['حضور', String(st.present)],
      ['غياب', String(st.absent)],
      ['نسبة الحضور', st.rate + '%'],
      ['تسميعات', String(st.recs.length)],
      ['واجبات مفتوحة', String(st.openHw)]
    ]), 'من ' + fmtShort(from) + ' إلى ' + fmtShort(to)) +
    docSection('التسميع والتقديرات', recSorted.length
      ? docTable(['التقدير', 'ما سمعه الطالب', 'الغلطات', 'التاريخ'],
          recSorted.map(r => [esc(r.grade), esc(r.text), String(r.mistakes), fmtShort(r.date)]))
      : '<p class="log-empty">لا يوجد تسميع مسجّل في هذه الفترة.</p>', gradeSummary) +
    docSection('المدفوعات', docTable(['الشهر', 'الاشتراك', 'المدفوع', 'المتبقي', 'الحالة'], payRows)) +
    docSection('يوم بيوم', dayRows.length ? docTable(['التاريخ الهجري', 'اليوم', 'التاريخ الميلادي', 'الحضور', 'التسميع', 'ملاحظات'], dayRows)
      : '<p class="log-empty">لا توجد حصص مسجّلة في هذه الفترة.</p>');
}

function pdfTeacherBody(tid, from, to) {
  const teachers = tid === 'all' ? DB.teachers : DB.teachers.filter(t => t.id === tid);
  if (!teachers.length) return docSection('لا بيانات', '<p class="log-empty">لا يوجد محفظون.</p>');
  return teachers.map(t => {
    const mine = studentsOf(t.id).slice().sort(byName);
    const rows = mine.map((s, i) => {
      const st = studentProgress(s, from, to);
      return [String(i + 1), esc(s.name), esc(s.code || '—'), String(st.total), String(st.present), st.rate + '%',
        String(st.recs.length), 'الجزء ' + (s.juz || '—'), String(st.openHw)];
    });
    const all = mine.map(s => studentProgress(s, from, to));
    const totalRec = all.reduce((a, b) => a + b.recs.length, 0);
    const totalAtt = all.reduce((a, b) => a + b.total, 0);
    const totalPresent = all.reduce((a, b) => a + b.present, 0);
    return docSection(t.name, docStats([
      ['الطلاب', String(mine.length)],
      ['أيام مسجّلة', String(totalAtt)],
      ['نسبة الحضور', totalAtt ? Math.round(totalPresent * 100 / totalAtt) + '%' : '—'],
      ['تسميعات', String(totalRec)]
    ]) + docTable(['#', 'الطالب', 'الكود', 'أيام', 'حضور', 'النسبة', 'تسميعات', 'آخر موضع', 'واجبات مفتوحة'], rows),
      'من ' + fmtShort(from) + ' إلى ' + fmtShort(to));
  }).join('');
}

function printReport(kind, filter) {
  const month = ui.month || monthKey(today());
  const box = $('#printDoc');
  if (!box) return;
  if (kind === 'pay') box.innerHTML = docShell('تقرير المدفوعات', 'شهر ' + monthLabel(month), pdfPayBody(month));
  else if (kind === 'att') {
    const f = filter || attFilterDefault();
    box.innerHTML = docShell('تقرير الحضور', attPeriodLabel(f), pdfAttBody(f), attFilterLabel(f));
  } else if (kind === 'student') {
    const r = progressRange();
    const s = studentOf(filter);
    box.innerHTML = docShell('تقرير تقدم الطالب', 'من ' + fmtShort(r.from) + ' إلى ' + fmtShort(r.to),
      pdfStudentBody(filter, r.from, r.to), s ? s.name : '');
  } else if (kind === 'teacher') {
    const r = progressRange();
    const t = filter === 'all' ? null : teacherOf(filter);
    box.innerHTML = docShell(filter === 'all' ? 'تقارير المحفظين' : 'تقرير تقدم المجموعة',
      'من ' + fmtShort(r.from) + ' إلى ' + fmtShort(r.to), pdfTeacherBody(filter, r.from, r.to), t ? t.name : 'كل المحفظين');
  } else box.innerHTML = docShell('التقرير الشامل', 'شهر ' + monthLabel(month), pdfAllBody(month));
  document.body.classList.add('printing');
  toast('اختر «حفظ كـ PDF» من نافذة الطباعة');
  setTimeout(() => { try { window.print(); } catch (e) {} }, 150);
}
window.addEventListener('afterprint', () => {
  document.body.classList.remove('printing');
  const box = $('#printDoc');
  if (box) box.innerHTML = '';
});

/* ---------- admin: سجل التغييرات ---------- */
const AUDIT_TABLES = { students: 'طالب', teachers: 'محفظ', profiles: 'حساب', attendance: 'حضور', payments: 'دفعة' };
const AUDIT_ACTIONS = { insert: 'إضافة', update: 'تعديل', delete: 'حذف' };
const AUDIT_ROLES = { admin: 'إداري', teacher: 'محفظ', student: 'طالب', parent: 'ولي أمر' };
const AUDIT_FIELDS = {
  full_name: 'الاسم', name: 'الاسم', teacher_id: 'المحفظ', days: 'أيام الحضور', fee: 'الاشتراك',
  juz: 'الجزء', surah_id: 'السورة', ayah: 'الآية', status: 'الحالة', date: 'التاريخ',
  amount: 'المبلغ', month: 'الشهر', paid_on: 'تاريخ الدفع', phone: 'الرقم', phones: 'الأرقام',
  student_phones: 'أرقام الطالب', role: 'الدور', code: 'الكود', active: 'نشط', profile_id: 'الحساب',
  center_id: 'المركز', relation: 'صفة ولي الأمر', body: 'النص', notes: 'ملاحظات', recorded_by: 'سجّلها'
};
const auditField = k => AUDIT_FIELDS[k] || k;
function auditValue(k, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (k === 'teacher_id') { const t = teacherOf(v); return t ? t.name : '—'; }
  if (k === 'days' && Array.isArray(v)) return v.map(d => DAY_NAMES[d] || d).join('، ');
  if (k === 'surah_id' && window.SURAH_NAME) { try { return SURAH_NAME(Number(v)) || String(v); } catch (e) { return String(v); } }
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
function auditWhen(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const p = n => String(n).padStart(2, '0');
  const day = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  return fmtShort(day) + ' · ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function auditPeople() {
  const seen = {};
  return [].concat(DB.admins || [], DB.teachers || []).filter(p => {
    if (!p || !p.name || seen[p.name]) return false;
    seen[p.name] = 1; return true;
  }).map(p => p.name);
}
let auditBusy = false;
async function ensureAudit() {
  const a = ui.audit || (ui.audit = {});
  if (a.loaded || auditBusy) return;
  if (!(USE_CLOUD && window.TFCloud && TFCloud.isOn())) {
    a.loaded = true; a.rows = []; a.offline = true;
    render(false);
    return;
  }
  auditBusy = true;
  a.loading = true;
  a.err = '';
  try {
    a.rows = await TFCloud.loadAudit({
      from: ui.auditFrom || '', to: ui.auditTo || '',
      actor: ui.auditActor || '', table: ui.auditTable || '', limit: 200
    }) || [];
    a.loaded = true;
  } catch (e) {
    console.error(e);
    a.err = 'تعذّر تحميل السجل';
    a.rows = [];
    a.loaded = true;
  }
  a.loading = false;
  auditBusy = false;
  render(false);
}
function auditRefresh() {
  ui.audit = { loaded: false };
  render(false);
}
function viewAdminAudit() {
  const a = ui.audit || {};
  const opt = (v, label, cur) => '<option value="' + esc(v) + '"' + (cur === v ? ' selected' : '') + '>' + esc(label) + '</option>';
  const filters = '<div class="form-card" style="margin-bottom:14px">' +
    '<div class="audit-filters">' +
      '<label class="field"><span>من تاريخ</span>' + dateInput('', ui.auditFrom, ' data-audit="from"') + '</label>' +
      '<label class="field"><span>إلى تاريخ</span>' + dateInput('', ui.auditTo, ' data-audit="to"') + '</label>' +
      '<label class="field"><span>الشخص</span><select data-audit="actor">' + opt('', 'كل الأشخاص', ui.auditActor || '') +
        auditPeople().map(n => opt(n, n, ui.auditActor || '')).join('') + '</select></label>' +
      '<label class="field"><span>النوع</span><select data-audit="table">' + opt('', 'كل الأنواع', ui.auditTable || '') +
        Object.keys(AUDIT_TABLES).map(k => opt(k, AUDIT_TABLES[k], ui.auditTable || '')).join('') + '</select></label>' +
    '</div>' +
    '<div class="tool-row" style="margin:10px 0 0">' +
      '<button class="btn ghost sm" data-act="audit-today">اليوم</button>' +
      '<button class="btn ghost sm" data-act="audit-week">آخر 7 أيام</button>' +
      '<button class="btn ghost sm" data-act="audit-month">آخر 30 يومًا</button>' +
      '<button class="btn ghost sm" data-act="audit-clear">مسح الفلاتر</button>' +
      '<button class="btn ghost sm" data-act="audit-reload">تحديث</button>' +
    '</div>' +
  '</div>';

  let body;
  if (a.offline) {
    body = empty('shield', 'السجل يعمل على النسخة السحابية', 'السجل بيشتغل على النسخة السحابية بس.');
  } else if (a.loading || (!a.loaded && !a.rows)) {
    body = '<div class="list">' + tfSkeletonRows(3,'m') + '</div>';
  } else if (a.err) {
    body = empty('alert', a.err, 'جرّب «تحديث» تاني.');
  } else if (!(a.rows || []).length) {
    body = empty('clock', 'لا توجد تغييرات في هذه الفترة', 'أي إضافة أو تعديل أو حذف على الطلاب أو الحضور أو الدفعات أو الحسابات هيظهر هنا.');
  } else {
    body = '<div class="list">' + a.rows.map(r => {
      const keys = r.changes ? Object.keys(r.changes) : [];
      const det = keys.length ? '<div class="audit-chg">' + keys.slice(0, 6).map(k =>
          '<div class="audit-chg-row"><span class="k">' + esc(auditField(k)) + '</span>' +
          '<span class="o">' + esc(auditValue(k, r.changes[k].old)) + '</span>' +
          '<span class="sep">←</span>' +
          '<span class="n">' + esc(auditValue(k, r.changes[k].new)) + '</span></div>').join('') +
          (keys.length > 6 ? '<div class="hint">و' + (keys.length - 6) + ' حقل آخر</div>' : '') + '</div>' : '';
      const badge = r.action === 'delete' ? 'miss' : r.action === 'insert' ? 'ok' : 'due';
      return '<div class="row col"><div class="row-top">' +
        '<div class="main"><div class="title">' + esc(r.label || '—') + '</div>' +
        '<div class="meta">' + esc(AUDIT_TABLES[r.table_name] || r.table_name) + ' · ' + esc(r.actor_name || 'غير معروف') +
          (r.actor_role ? ' (' + esc(AUDIT_ROLES[r.actor_role] || r.actor_role) + ')' : '') +
          ' · ' + esc(auditWhen(r.at)) + '</div></div>' +
        '<div class="trail"><span class="badge ' + badge + '">' + esc(AUDIT_ACTIONS[r.action] || r.action) + '</span></div>' +
      '</div>' + det + '</div>';
    }).join('') + '</div>' +
    (a.rows.length >= 200 ? '<p class="hint" style="margin:10px 2px">معروض آخر 200 تغيير — ضيّق الفترة عشان تشوف الأقدم.</p>' : '');
  }

  return '<div class="page-head"><h2>سجل التغييرات</h2><p>مين عدّل إيه وامتى — للطلاب والحضور والدفعات والحسابات</p></div>' +
    filters + body;
}

/* ---------- أول تشغيل: بيانات المركز وخطوات البداية ---------- */
function setupNeeded() {
  const c = (DB && DB.center) || {};
  return !String(c.name || '').trim() || !DB.teachers.length || !DB.students.length;
}

function setupCard() {
  if (!setupNeeded()) return '';
  const c = (DB && DB.center) || {};
  const photo = draftOf(c.photo, ui.centerDraft);
  const steps = [];
  if (!String(c.name || '').trim()) steps.push('اكتب اسم المركز ورقم هاتفه');
  if (!DB.teachers.length) steps.push('أضف المحفظين من «إدارة المحفظين»');
  if (!DB.students.length) steps.push('أضف الطلاب من «الطلاب»');
  steps.push('حدّد الاشتراك الشهري لكل طالب من صفحته');
  return '<div class="sec-head"><h3>إعداد المركز</h3></div>' +
    '<div class="card" id="setupCard">' +
      '<div class="hint">دي أول خطوات المركز، وبعدها الشاشات بتبدأ تمتلئ ببياناتك:</div>' +
      '<ol class="hint" style="margin:8px 18px 0;padding:0;line-height:2">' + steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
      '<div class="set-photo" style="margin-top:14px">' + bigAvatar(c.name || 'المركز', photo, true) +
        '<div class="set-photo-act"><label class="btn ghost sm file-btn">' + icon('camera') + 'شعار المركز<input type="file" id="phCenter" accept="image/*"></label>' +
        (photo ? '<button class="btn ghost sm" data-act="rm-center-photo">إزالة</button>' : '') + '</div></div>' +
      '<label class="field"><span>اسم المركز</span><input id="setCenter" value="' + esc(c.name || '') + '" placeholder="اسم المركز زي ما هيظهر للطلاب وأولياء الأمور"></label>' +
      '<label class="field"><span>هاتف المركز</span><input id="setCenterPhone" value="' + esc(c.phone || '') + '" dir="ltr" inputmode="tel" placeholder="01xxxxxxxxx"></label>' +
      '<button class="btn primary wide" data-act="setup-save">حفظ بيانات المركز</button>' +
    '</div>';
}

function ensureSample() {
  const s = ui.sample || (ui.sample = {});
  if (s.loading || s.data) return;
  if (!(USE_CLOUD && window.TFCloud) || !TFCloud.sampleStatus) return;
  s.loading = true;
  TFCloud.sampleStatus().then(d => { s.data = d || {}; s.loading = false; render(false); })
    .catch(() => { s.loading = false; });
}

function sampleCard() {
  const s = (ui.sample && ui.sample.data) || null;
  const n = s ? (+s.students || 0) : 0;
  const busy = !!(ui.sample && ui.sample.loading);
  const body = n
    ? '<div class="hint">في المركز دلوقتي <b>' + n + '</b> طالب و<b>' + (+s.teachers || 0) + '</b> محفظ و<b>' + (+s.payments || 0) + '</b> دفعة و<b>' + (+s.attendance || 0) + '</b> سجل حضور بيانات نموذجية للعرض. لما تسلّم المركز لصاحبه، الزرار ده بيمسحهم كلهم مرة واحدة — الطلاب ودفعاتهم وحضورهم وأولياء أمورهم وطلبات التسجيل، والمحفظين النموذجيين — وحساباتهم الداخلة كلها.</div>' +
      (ui.confirmSample
        ? '<div class="row-panel danger-panel" style="margin:12px 0 0"><span class="lbl">المسح نهائي ومش بيرجع. متأكد؟</span>' +
          '<div class="panel-actions"><button class="btn danger sm hold" data-hold="800" data-act="do-clear-sample" ' + (busy ? 'disabled' : '') + '>' + (busy ? 'جاري المسح…' : 'نعم، امسح<span class="hold-hint">اضغط باستمرار</span>') + '</button>' +
          '<button class="btn ghost sm" data-act="cancel-clear-sample">إلغاء</button></div></div>'
        : '<button class="btn ghost wide" style="margin-top:12px" data-act="ask-clear-sample">امسح البيانات التجريبية</button>')
    : '<div class="hint">مفيش بيانات نموذجية في المركز. الشاشات كلها على بيانات المركز الحقيقية.</div>';
  return '<div class="card">' + body + '</div>';
}

function ensureOps() {
  const o = ui.ops || (ui.ops = {});
  if (o.loading || o.data) return;
  if (!(USE_CLOUD && window.TFCloud)) return;
  o.loading = true;
  TFCloud.opsStatus().then(d => { o.data = d; o.loading = false; render(false); })
    .catch(() => { o.loading = false; });
}

function opsCard() {
  const o = (ui.ops && ui.ops.data) || {};
  const b = o.last_backup || null;
  const h = o.last_health || null;
  const fmt = ts => ts ? fmtShort(String(ts).slice(0, 10)) + ' · ' + String(ts).slice(11, 16) : '—';
  const bkOk = !!(b && b.status === 'ok');
  const hOk = !!(h && h.ok);
  return '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        '<div class="main"><div class="title">آخر نسخة احتياطية</div>' +
          '<div class="meta">' + (b ? (bkOk ? 'تمت ' + fmt(b.finished_at) + ' · ' + (b.rows_count || 0) + ' صف في ' + (b.tables_count || 0) + ' جدول' : 'فشلت — راجع السجل') : 'لسه مفيش نسخة') + '</div></div>' +
        '<div class="trail">' + (b ? (bkOk ? '<span class="badge ok">سليمة</span>' : '<span class="badge miss">فشلت</span>') : '<span class="badge">—</span>') + '</div>' +
      '</div>' +
      (b && b.restore_ok
        ? '<div class="hint">اتجرب استرجاعها فعليًا ' + esc(fmt(b.restore_tested_at)) + ' وطلعت مطابقة: ' + esc(b.restore_note || '') + '</div>'
        : (b ? '<div class="hint">النسخة دي لسه ما اتجربش استرجاعها.</div>' : '')) +
      '<div class="row flat" style="padding:0;border:none;background:none;margin-top:12px">' +
        '<div class="main"><div class="title">فحص التشغيل</div>' +
          '<div class="meta">' + (h ? fmt(h.at) + ' · ' + (h.students || 0) + ' ' + arN(h.students || 0, 'طالب', 'طالبان', 'طلاب', 'طالبًا') + ' · ' + (h.payments || 0) + ' ' + arN(h.payments || 0, 'دفعة', 'دفعتين', 'دفعات', 'دفعة') + ' · آخر نسخة قبل ' + (h.backup_age_hours != null ? h.backup_age_hours + ' ساعة' : '—') : 'لسه مفيش فحص') + '</div></div>' +
        '<div class="trail">' + (h ? (hOk ? '<span class="badge ok">سليم</span>' : '<span class="badge miss">محتاج مراجعة</span>') : '<span class="badge">—</span>') + '</div>' +
      '</div>' +
      '<button class="btn ghost wide" style="margin-top:12px" data-act="run-backup">' + icon('download') + 'خُد نسخة احتياطية الآن</button>' +
      '<div class="hint">خُد نسخة في أي وقت بالزرار ده. وفيه كمان نسخة تلقائية كل يوم جوه قاعدة البيانات، وبتتشال بعد ١٤ يوم. ولو آخر نسخة بقالها أكتر من ٨ أيام، الفحص بيرجّع «محتاج مراجعة».</div>' +
    '</div>';
}

function ensureDecided() {
  const d = ui.decided || (ui.decided = {});
  if (d.loading || d.rows) return;
  if (!(USE_CLOUD && window.TFCloud)) { d.rows = []; return; }
  d.loading = true;
  TFCloud.loadRegistrations('all')
    .then(rows => { d.rows = (rows || []).filter(r => r.status !== 'pending'); d.loading = false; render(false); })
    .catch(() => { d.rows = []; d.loading = false; render(false); });
}

/* ---------- الفلوس: المتأخرات وتقفيل الشهور ---------- */
function ensureMoney() {
  const m = ui.money || (ui.money = { tab: 'arrears', month: monthKey(today()) });
  if (m.loading) return;
  if (m.arrears && m.months) return;
  if (!(USE_CLOUD && window.TFCloud)) { m.arrears = []; m.months = []; return; }
  m.loading = true; m.err = '';
  const month = m.month || monthKey(today());
  Promise.all([TFCloud.loadArrears(month), TFCloud.loadMonthStatus()])
    .then(([arr, mon]) => { m.arrears = arr || []; m.months = mon || []; m.loading = false; render(false); })
    .catch(() => { m.err = 'تعذّر تحميل بيانات الفلوس — جرّب تحديث'; m.loading = false; render(false); });
}

function moneyTabBtn(key, label, cur) {
  return '<button class="btn ' + (cur === key ? 'primary' : 'ghost') + ' sm" data-act="money-tab" data-tab="' + key + '">' + label + '</button>';
}

function viewAdminMoney() {
  const m = ui.money || { tab: 'arrears', month: monthKey(today()) };
  const tabs = '<div class="tool-row" style="margin-bottom:12px">' +
    moneyTabBtn('arrears', 'المتأخرات', m.tab) + moneyTabBtn('close', 'تقفيل الشهور', m.tab) +
    '<button class="btn ghost sm" data-act="money-reload">' + icon('clock') + 'تحديث</button></div>';

  if (m.tab === 'close') {
    const rows = (m.months || []).slice().sort((a, b) => (b.month || '').localeCompare(a.month || ''));
    const known = {};
    rows.forEach(r => { known[r.month] = 1; });
    const payMonths = Array.from(new Set((DB.payments || []).map(p => p.month))).filter(x => x && !known[x]).sort().reverse();
    const openRows = payMonths.map(mo => {
      const list = (DB.payments || []).filter(p => p.month === mo);
      const total = list.reduce((n, p) => n + (Number(p.amount) || 0), 0);
      return '<div class="card">' +
        '<div class="row flat" style="padding:0;border:none;background:none">' +
          '<div class="main"><div class="title">' + esc(monthLabel(mo)) + '</div>' +
          '<div class="meta">' + list.length + ' دفعة · إجمالي ' + total + ' ج.م · الشهر مفتوح</div></div>' +
          '<div class="trail"><span class="badge">مفتوح</span></div>' +
        '</div>' +
        '<div class="field" style="margin-top:10px"><span>ملاحظة التقفيل (اختياري)</span><input id="closeNote-' + esc(mo) + '" placeholder="مثال: تم مراجعة كل الدفعات"></div>' +
        '<button class="btn primary wide" data-act="close-month" data-month="' + esc(mo) + '">تقفيل شهر ' + esc(monthLabel(mo)) + '</button>' +
        '<div class="hint">التقفيل بيمنع أي إضافة أو تعديل أو حذف لدفعات الشهر ده. مفيش دفعة بتتمسح أو بتتغير وقت التقفيل.</div>' +
      '</div>';
    }).join('');
    const closedRows = rows.map(r => {
      const open = !!r.reopened_at;
      return '<div class="card">' +
        '<div class="row flat" style="padding:0;border:none;background:none">' +
          '<div class="main"><div class="title">' + esc(monthLabel(r.month)) + '</div>' +
          '<div class="meta">' + (r.payments_count || 0) + ' ' + arN(r.payments_count || 0, 'دفعة', 'دفعتين', 'دفعات', 'دفعة') + ' · ' + (r.students_count || 0) + ' ' + arN(r.students_count || 0, 'طالب', 'طالبان', 'طلاب', 'طالبًا') + ' · إجمالي ' + (Number(r.total_amount) || 0) + ' ج.م' +
            (r.closed_at ? ' · اتقفل ' + esc(fmtShort(String(r.closed_at).slice(0, 10))) : '') +
            (r.closed_by_name ? ' بواسطة ' + esc(r.closed_by_name) : '') + '</div></div>' +
          '<div class="trail">' + (open ? '<span class="badge">اتفتح تاني</span>' : '<span class="badge ok">مقفول</span>') + '</div>' +
        '</div>' +
        (open
          ? '<div class="hint">سبب الفتح: ' + esc(r.reopen_reason || '—') + '</div>'
          : (ui.reopenMonth === r.month
            ? '<div class="row-panel" style="margin-top:10px"><span class="lbl">سبب فتح الشهر</span>' +
              '<textarea id="reopenReason" rows="2" placeholder="مثال: دفعة اتسجلت بالغلط"></textarea>' +
              '<div class="panel-actions">' +
                '<button class="btn danger sm" data-act="do-reopen" data-month="' + esc(r.month) + '">تأكيد الفتح</button>' +
                '<button class="btn ghost sm" data-act="cancel-reopen">إلغاء</button>' +
              '</div></div>'
            : '<button class="btn ghost sm" style="margin-top:10px" data-act="ask-reopen" data-month="' + esc(r.month) + '">فتح الشهر للتصحيح</button>')) +
      '</div>';
    }).join('');
    return '<div class="page-head"><h2>الفلوس</h2><p>تقفيل الشهور والمتأخرات</p></div>' + tabs +
      (m.loading ? '<div class="list">' + tfSkeletonRows(2,'s') + '</div>' : '') +
      (m.err ? empty('alert', m.err, 'اضغط تحديث.') : '') +
      (openRows || closedRows ? (openRows + closedRows) : (m.loading ? '' : empty('card', 'لا توجد دفعات بعد', 'سجّل أول دفعة من التقارير.')));
  }

  const month = m.month || monthKey(today());
  const arr = (m.arrears || []).filter(r => Number(r.due) > 0);
  const byStudent = {};
  arr.forEach(r => {
    const k = r.student_id;
    const o = byStudent[k] || (byStudent[k] = { name: r.student, code: r.code, teacher: r.teacher, total: 0, months: [] });
    o.total += Number(r.due) || 0;
    o.months.push({ month: r.month, due: Number(r.due) || 0 });
  });
  const list = Object.keys(byStudent).map(k => byStudent[k]).sort((a, b) => b.total - a.total);
  const grand = list.reduce((n, s) => n + s.total, 0);
  const cards = list.map(s => '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        '<div class="main"><div class="title">' + esc(s.name) + '</div>' +
        '<div class="meta">كود ' + esc(s.code) + ' · ' + esc(s.teacher || '—') + '</div></div>' +
        '<div class="trail"><span class="badge due">' + s.total + ' ج.م</span></div>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:10px">' +
        s.months.map(x => '<span class="badge due">' + esc(monthLabel(x.month)) + ' · ' + x.due + '</span>').join('') +
      '</div></div>').join('');
  const monthOpts = Array.from(new Set((DB.payments || []).map(p => p.month).concat([monthKey(today())]))).filter(Boolean).sort().reverse()
    .map(mo => '<option value="' + esc(mo) + '"' + (mo === month ? ' selected' : '') + '>' + esc(monthLabel(mo)) + '</option>').join('');
  return '<div class="page-head"><h2>الفلوس</h2><p>تقفيل الشهور والمتأخرات</p></div>' + tabs +
    '<div class="form-card" style="margin-bottom:12px"><label class="field"><span>احسب المتأخرات لحد شهر</span>' +
      '<select id="moneyMonth">' + monthOpts + '</select></label>' +
      '<div class="tool-row">' +
        '<button class="btn ghost sm" data-act="money-pick-month">تحديث الحساب</button>' +
        '<button class="btn ghost sm" data-act="print-arrears">' + icon('download') + 'طباعة قائمة المتأخرات</button>' +
      '</div></div>' +
    '<div class="kpis" style="margin-bottom:12px">' +
      kpi('إجمالي المتأخرات', 'alert', grand + ' ج.م', 'لحد ' + monthLabel(month), grand ? 'warn' : '') +
      kpi('طالب عليهم متأخرات', 'users', list.length, 'من ' + (DB.students || []).length + ' ' + arN((DB.students || []).length, 'طالب', 'طالبان', 'طلاب', 'طالبًا'), list.length ? 'warn' : '') +
    '</div>' +
    (m.loading ? '<div class="list">' + tfSkeletonRows(2,'s') + '</div>' : '') +
    (m.err ? empty('alert', m.err, 'اضغط تحديث.') : '') +
    (list.length ? '<div class="list">' + cards + '</div>'
      : (m.loading ? '' : empty('check', 'مفيش متأخرات', 'كل الطلاب دفعوا لحد ' + monthLabel(month) + '.')));
}

function receiptDoc(r) {
  const pad = n => String(n || 0).padStart(6, '0');
  const due = Math.max((Number(r.fee) || 0) - (Number(r.total_paid_month) || 0), 0);
  return '<div class="doc rcpt">' +
    '<header class="doc-head">' +
      '<div class="doc-brand"><span class="doc-logo">' + icon('book') + '</span>' +
        '<div class="doc-brand-t"><b>' + esc(r.center_name || DB.center.name) + '</b><span>' + esc(r.center_phone || DB.center.phone || '') + '</span></div>' +
      '</div>' +
      '<div class="doc-meta"><h1>إيصال استلام نقدية</h1>' +
        '<span class="doc-period">إيصال رقم ' + pad(r.serial) + '</span>' +
        '<span>التاريخ: ' + fmtHijri(String(r.paid_on).slice(0, 10)) + ' · ' + fmtLong(String(r.paid_on).slice(0, 10)) + '</span>' +
      '</div>' +
    '</header>' +
    '<section class="doc-sec"><div class="rcpt-amt"><span>المبلغ المستلم</span><b>' + (Number(r.amount) || 0) + ' ج.م</b></div>' +
      docTable(['البيان', 'التفاصيل'], [
        ['اسم الطالب', esc(r.student) + ' <span class="doc-code">(' + esc(r.student_code) + ')</span>'],
        ['المحفظ', esc(r.teacher || '—')],
        ['عن شهر', esc(monthLabel(r.month))],
        ['الاشتراك الشهري', (Number(r.fee) || 0) + ' ج.م'],
        ['إجمالي المدفوع عن الشهر', (Number(r.total_paid_month) || 0) + ' ج.م'],
        ['المتبقي على الشهر', due + ' ج.م'],
        ['استلم بواسطة', esc(r.recorded_by || '—')]
      ]) +
      (r.note ? '<p class="doc-note">ملاحظة: ' + esc(r.note) + '</p>' : '') +
    '</section>' +
    '<div class="rcpt-sign"><span>توقيع المستلم</span><span>ختم المركز</span></div>' +
    '<footer class="doc-foot"><span>' + esc(r.center_name || DB.center.name) + '</span><span>إيصال صادر من نظام المركز — ' + fmtLong(String(r.paid_on).slice(0, 10)) + '</span></footer>' +
  '</div>';
}

async function printReceipt(paymentId) {
  if (!(USE_CLOUD && window.TFCloud)) { toast('الإيصال متاح على النسخة السحابية'); return; }
  const box = $('#printDoc');
  if (!box) return;
  toast('جاري تجهيز الإيصال…');
  try {
    const r = await TFCloud.loadReceipt(paymentId);
    if (!r) { toast('مش لاقي الدفعة'); return; }
    box.innerHTML = receiptDoc(r);
    document.body.classList.add('printing');
    setTimeout(() => { try { window.print(); } catch (e) {} }, 200);
  } catch (e) { toast('تعذّر تجهيز الإيصال'); }
}

/* ---------- كلمة السر ---------- */
function syncPwBanner() {
  const el = $('#pwBanner');
  if (!el) return;
  const p = (USE_CLOUD && window.TFCloud && TFCloud.profile) ? TFCloud.profile : null;
  const need = !!(session && p && p.must_change_password);
  el.hidden = !need;
}

function passwordCard() {
  const p = (USE_CLOUD && window.TFCloud && TFCloud.profile) ? TFCloud.profile : null;
  const legacy = !!(p && p.must_change_password);
  return '<div class="card" id="pwCard">' +
      (legacy
        ? '<div class="note-warn">كلمة السر بتاعتك لسه هي الكود اللي دخلت بيه. غيّرها لحاجة تعرفها انت بس.</div>'
        : '<div class="hint">آخر تغيير: ' + (p && p.password_changed_at ? esc(fmtShort(String(p.password_changed_at).slice(0, 10))) : '—') + '</div>') +
      '<label class="field"><span>كلمة السر الحالية</span><input id="pwOld" type="password" autocomplete="current-password" dir="ltr" placeholder="••••••••"></label>' +
      '<label class="field"><span>كلمة السر الجديدة</span><input id="pwNew" type="password" autocomplete="new-password" dir="ltr" placeholder="٨ خانات على الأقل"></label>' +
      '<label class="field"><span>تأكيد كلمة السر الجديدة</span><input id="pwNew2" type="password" autocomplete="new-password" dir="ltr" placeholder="اكتبها تاني"></label>' +
      '<div class="hint">٨ خانات على الأقل، وفيها حرف واحد ورقم واحد على الأقل. كلمة السر بتتخزن مشفّرة على السيرفر، ومحدش يقدر يقراها — ولا الإدارة.</div>' +
      '<p class="err" id="pwErr" role="alert" hidden></p>' +
      '<button class="btn primary wide" data-act="do-pw">تغيير كلمة السر</button>' +
    '</div>';
}

function viewAccountSimple() {
  const p = (USE_CLOUD && window.TFCloud && TFCloud.profile) || {};
  const roleName = { admin: 'إدارة', teacher: 'محفظ', student: 'طالب', parent: 'ولي أمر' }[p.role] || '';
  return '<div class="set-top"><button class="set-back" type="button" data-act="set-exit" aria-label="رجوع">' + icon('chevR') + '</button>' +
      '<h2>الإعدادات</h2></div>' +
    '<div class="page-head"><p>حسابك وكلمة السر</p></div>' +
    '<div class="card">' +
      '<div class="row flat" style="padding:0;border:none;background:none">' +
        '<div class="avatar lg">' + initial(stripTitle(p.full_name || 'حسابي')) + '</div>' +
        '<div class="main"><div class="title">' + esc(p.full_name || '') + '</div>' +
        '<div class="meta">' + esc(roleName) + (p.code ? ' · كود الدخول ' + esc(p.code) : '') + '</div></div>' +
      '</div>' +
    '</div>' +
    passwordCard() +
    (ui.confirmLogout
      ? '<div class="card"><div class="row-panel danger-panel" style="margin:0"><span class="lbl">تأكيد الخروج من الحساب؟</span>' +
        '<div class="panel-actions">' +
          '<button class="btn danger sm hold" data-hold="650" data-act="do-logout">نعم، خروج<span class="hold-hint">اضغط باستمرار</span></button>' +
          '<button class="btn ghost sm" data-act="cancel-logout">إلغاء</button>' +
        '</div></div></div>'
      : '<div class="card"><button class="btn ghost wide" data-act="ask-logout">' + icon('logout') + 'خروج من الحساب</button></div>');
}

function showCredentials(name, code, temp, student) {
  let box = $('#secretModal');
  if (!box) {
    box = document.createElement('div');
    box.id = 'secretModal';
    box.className = 'modal-wrap';
    document.body.appendChild(box);
  }
  box.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-label="حساب ولي الأمر">' +
    '<h3>تم قبول الطلب</h3>' +
    '<p class="hint">' + esc(name) + (student ? ' — مربوط بـ ' + esc(student) : '') + '</p>' +
    '<div class="secret-box"><div class="hint" style="margin:0 0 4px">كود الدخول</div><b id="secretVal">' + esc(code) + '</b></div>' +
    '<div class="secret-box"><div class="hint" style="margin:0 0 4px">كلمة سر مؤقتة</div><b>' + esc(temp) + '</b></div>' +
    '<p class="hint">سلّم الكود وكلمة السر لولي الأمر بنفسك. هيتطلب منه يغيّرها أول ما يدخل. مش هتظهر تاني بعد ما تقفل الرسالة.</p>' +
    '<div class="form-actions">' +
      '<button class="btn primary" data-act="secret-copy">نسخ الكود</button>' +
      '<button class="btn ghost" data-act="secret-close">تم</button>' +
    '</div>' +
  '</div>';
  box.hidden = false;
}

function showConfirmReset(id, name) {
  let box = $('#secretModal');
  if (!box) {
    box = document.createElement('div');
    box.id = 'secretModal';
    box.className = 'modal-wrap';
    document.body.appendChild(box);
  }
  box.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-label="إعادة تعيين كلمة السر">' +
    '<h3>إعادة تعيين كلمة السر</h3>' +
    '<p class="hint">' + esc(name) + ' — هيتعمل كلمة سر مؤقتة، والقديمة هتبقى مش شغالة. هتظهر لك مرة واحدة بس، فخدها وسلّمها له على طول.</p>' +
    '<div class="form-actions">' +
      '<button class="btn primary" data-act="confirm-reset-pw" data-id="' + esc(id) + '" data-name="' + esc(name) + '">نعم، اعمل كلمة سر مؤقتة</button>' +
      '<button class="btn ghost" data-act="cancel-reset-pw">إلغاء</button>' +
    '</div>' +
  '</div>';
  box.hidden = false;
}

function showSecret(title, name, secret) {
  let box = $('#secretModal');
  if (!box) {
    box = document.createElement('div');
    box.id = 'secretModal';
    box.className = 'modal-wrap';
    document.body.appendChild(box);
  }
  box.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
    '<h3>' + esc(title) + '</h3>' +
    '<p class="hint">' + esc(name) + '</p>' +
    '<div class="secret-box" dir="ltr"><b id="secretVal">' + esc(secret) + '</b></div>' +
    '<p class="hint">سلّمها لصاحب الحساب بنفسك. هيتطلب منه يغيّرها أول ما يدخل. مش هتظهر تاني بعد ما تقفل الرسالة.</p>' +
    '<div class="form-actions">' +
      '<button class="btn primary" data-act="secret-copy">نسخ</button>' +
      '<button class="btn ghost" data-act="secret-close">تم</button>' +
    '</div>' +
  '</div>';
  box.hidden = false;
}

/* ---------- render ---------- */
/* ---------- مؤثرات صغيرة: شريط التبويب المتحرك ---------- */
const tfGlideMemo = new Map();
function tfGlide(root) {
  if (!root) return;
  const boxes = root.querySelectorAll('.chips, .tool-row, .daystrip-scroll, .seg3.wide');
  boxes.forEach((box, idx) => {
    const act = box.querySelector('[aria-pressed="true"], .btn.primary');
    if (!act) return;
    const key = (box.dataset.glide || box.className.split(' ').join('.')) + '#' + box.children.length + '#' + idx;
    let pill = box.querySelector(':scope > .tf-pill');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'tf-pill';
      box.insertBefore(pill, box.firstChild);
      box.classList.add('glide');
      const memo0 = tfGlideMemo.get(key);
      if (memo0) {
        pill.style.transition = 'none';
        pill.style.width = memo0.w + 'px';
        pill.style.height = memo0.h + 'px';
        pill.style.transform = 'translate(' + memo0.x + 'px,' + memo0.y + 'px)';
        pill.style.opacity = '1';
        void pill.offsetWidth;
        pill.style.transition = '';
      }
    }
    const br = box.getBoundingClientRect();
    const ar = act.getBoundingClientRect();
    const x = ar.left - br.left + box.scrollLeft;
    const y = ar.top - br.top + box.scrollTop;
    pill.style.width = ar.width + 'px';
    pill.style.height = ar.height + 'px';
    pill.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    pill.style.borderRadius = getComputedStyle(act).borderRadius || '12px';
    pill.classList.add('on');
    tfGlideMemo.set(key, { x, y, w: ar.width, h: ar.height });
    act.classList.add('glide-on');
  });
}

/* ---------- زر الرجوع بتاع الموبايل: يقفل الشيت أو يرجع خطوة ---------- */
let tfHistKey = '';
let tfFromPop = false;
let tfIgnorePop = 0;

function tfOpenKey() {
  if (ui.sheet) return 'sheet';
  if (ui.setPage) return 'page';
  if (ui.view === 'spage' || ui.view === 'ppage') return 'sub';
  if (ui.view === 'settings') return 'settings';
  return '';
}

function tfHistoryTick() {
  const key = tfOpenKey();
  if (key === tfHistKey) return;
  const prev = tfHistKey;
  tfHistKey = key;
  if (tfFromPop) { tfFromPop = false; return; }
  if (key !== '' && prev === '') { try { history.pushState({ tf: 1 }, ''); } catch (e) {} return; }
  if (key === '' && prev !== '') { tfIgnorePop++; try { history.back(); } catch (e) {} return; }
  if (key !== '' && prev !== '') { try { history.pushState({ tf: 1 }, ''); } catch (e) {} }
}

function tfBackStep() {
  if (ui.sheet) { tfFromPop = true; ui.sheet = null; renderSheet(); render(false); return; }
  if (ui.setPage) { tfFromPop = true; ui.setPage = null; render(); return; }
  if (ui.view === 'spage') { tfFromPop = true; ui.view = eff().role === 'admin' ? 'students' : 'students'; render(); return; }
  if (ui.view === 'ppage') { tfFromPop = true; ui.view = 'parents'; render(); return; }
  if (ui.view === 'settings') {
    tfFromPop = true;
    const role = eff().role;
    const nav0 = ((NAV[role] || [])[0] || {}).key || 'home';
    ui.setPage = null;
    ui.view = (ui.setFrom && ui.setFrom !== 'settings') ? ui.setFrom : nav0;
    ui.setFrom = null;
    render(); return;
  }
}

window.addEventListener('popstate', () => {
  if (tfIgnorePop > 0) { tfIgnorePop--; return; }
  tfBackStep();
});

function render(scroll = true) {
  if (!session) return;
  const e = eff();
  const nav = NAV[e.role];
  const subViews = e.role === 'admin' ? ['spage', 'ppage', 'students', 'teachers', 'parents', 'admins', 'settings', 'audit', 'money']
    : e.role === 'teacher' ? ['spage', 'students', 'settings'] : [];
  if (!nav.some(n => n.key === ui.view) && subViews.indexOf(ui.view) < 0) ui.view = nav[0].key;
  if (e.role === 'admin' && ui.view === 'audit') ensureAudit();
  if (e.role === 'admin' && ui.view === 'money') ensureMoney();
  if (e.role === 'admin' && ui.view === 'settings') { ensureOps(); ensureSample(); }
  if (e.role === 'admin' && ui.view === 'requests' && ui.reqTab === 'decided') ensureDecided();
  syncOnlineUI();

  $('#todayLine').innerHTML = '<span class="tl-h">' + fmtHijri(today()) + '</span><span class="tl-g">' + fmtLong(today()) + '</span>';
  $('#whoTag').textContent = e.role === 'admin' ? 'الإدارة' : e.role === 'teacher' ? 'المحفظ' : e.role === 'parent' ? 'ولي الأمر' : 'الطالب';
  const whoTag = $('#whoTag');
  if (whoTag) whoTag.hidden = e.role === 'admin';
  const tTitle = $('#topTitle');
  if (tTitle) {
    const cur = (MENU_BY_ROLE[e.role] || []).filter(it => isNavActive(it.key))[0];
    tTitle.textContent = ui.view === 'spage' ? 'صفحة الطالب'
      : ui.view === 'ppage' ? 'صفحة ولي الأمر'
      : (cur ? cur.label : '');
  }
  syncPwBanner();

  const banner = $('#impBanner');
  if (session.role === 'admin' && session.as) {
    banner.hidden = false;
    $('#impName').textContent = e.role === 'teacher' ? teacherOf(e.id).name : studentOf(e.id).name;
  } else banner.hidden = true;

  renderNav();
  renderMenu();

  let html = '';
  if (e.role === 'admin') {
    html = ui.view === 'spage' ? viewAdminStudentPage()
      : ui.view === 'students' ? viewAdminStudents()
      : ui.view === 'teachers' ? viewAdminTeachers()
      : ui.view === 'parents' ? viewAdminParents()
      : ui.view === 'ppage' ? viewParentPage()
      : ui.view === 'admins' ? viewAdminAdmins()
      : ui.view === 'requests' ? viewAdminRequests()
      : ui.view === 'reports' ? viewAdminReports()
      : ui.view === 'money' ? viewAdminMoney()
      : ui.view === 'audit' ? viewAdminAudit()
      : ui.view === 'settings' ? viewSettings()
      : viewAdminHome();
  } else if (e.role === 'teacher') {
    html = ui.view === 'students' ? viewTeacherStudents()
      : ui.view === 'spage' ? viewAdminStudentPage()
      : ui.view === 'settings' ? viewSettings()
      : ui.view === 'attendance' ? viewTeacherAttendance()
      : ui.view === 'followup' ? viewTeacherFollowup()
      : ui.view === 'report' ? viewTeacherReport()
      : ui.view === 'settings' ? viewSettings()
      : viewTeacherHome();
  } else if (e.role === 'parent') {
    html = ui.view === 'settings' ? viewSettings() : viewParentChild();
  } else {
    html = ui.view === 'settings' ? viewSettings() : viewStudentCard();
  }
  const vEl = $('#view');
  vEl.innerHTML = html;
  /* أزرار الأيقونات من غير نص: اسم لقرّاء الشاشة من الـtitle */
  vEl.querySelectorAll('button,a').forEach(b => {
    if (!b.getAttribute('aria-label') && !(b.textContent || '').trim()) {
      const t = b.getAttribute('title');
      if (t) b.setAttribute('aria-label', t);
    }
  });
  renderSheet();
  vEl.classList.toggle('no-anim', skipAnim);
  vEl.classList.remove('swap');
  if (!skipAnim) { void vEl.offsetWidth; vEl.classList.add('swap'); }
  if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  tfGlide($('#view'));
  tfHistoryTick();
}

let toastTimer = null;
let skipAnim = false;
function toast(msg) {
  const el = $('#toast');
  const ok = /^(تم|تمت)/.test(String(msg || ''));
  el.innerHTML = (ok ? '<span class="liquid" aria-hidden="true"></span>' : '') + esc(msg);
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2400);
}

/* ٨) الزرار المغناطيسي — بماوس بس */
const TF_FINE = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
function tfFine() { return !!(TF_FINE && TF_FINE.matches); }
document.addEventListener('pointermove', ev => {
  if (ev.pointerType !== 'mouse' || !tfFine()) return;
  const btn = ev.target.closest('.btn.primary, .btn.magnet');
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  const dx = Math.max(-3, Math.min(3, (ev.clientX - (r.left + r.width / 2)) * 0.08));
  const dy = Math.max(-3, Math.min(3, (ev.clientY - (r.top + r.height / 2)) * 0.12));
  btn.style.transform = 'translate3d(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px,0)';
}, { passive: true });
document.addEventListener('pointerout', ev => {
  const btn = ev.target.closest && ev.target.closest('.btn.primary, .btn.magnet');
  if (btn && !(ev.relatedTarget && btn.contains(ev.relatedTarget))) btn.style.transform = '';
}, { passive: true });

/* ٩) ميل بسيط للكروت حسب سرعة الماوس — ديسكتوب بماوس بس */
let tfTiltLast = null;
document.addEventListener('pointermove', ev => {
  if (ev.pointerType !== 'mouse' || !tfFine() || window.innerWidth < 900) return;
  const card = ev.target.closest('.card');
  if (!card) return;
  const now = performance.now();
  let speed = 0;
  if (tfTiltLast) {
    const dt = Math.max(8, now - tfTiltLast.t);
    const dist = Math.abs(ev.clientX - tfTiltLast.x) + Math.abs(ev.clientY - tfTiltLast.y);
    speed = Math.min(1, (dist / dt) * 0.9);
  }
  tfTiltLast = { x: ev.clientX, y: ev.clientY, t: now };
  const r = card.getBoundingClientRect();
  const px = (ev.clientX - (r.left + r.width / 2)) / (r.width / 2);
  const py = (ev.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const amt = 0.6 + speed * 1.6;
  card.classList.add('tilt');
  card.style.transform = 'perspective(900px) rotateX(' + (-py * amt).toFixed(2) + 'deg) rotateY(' + (px * amt).toFixed(2) + 'deg)';
}, { passive: true });
document.addEventListener('pointerout', ev => {
  const card = ev.target.closest && ev.target.closest('.card.tilt');
  if (card && !(ev.relatedTarget && card.contains(ev.relatedTarget))) card.style.transform = '';
}, { passive: true });

/* السكيليتون بياخد مقاسه من الصف اللي بيحل محله:
   'tall' = صفوف قوايم الطلاب/المحفظين/أولياء الأمور/الإداريين (أزرارها بتنزل سطرين على الموبايل)
   's'    = صفوف الرئيسية/الطلبات/الفلوس/المتأخرات/السجل (سطر واحد) */
/* جمع عربي مبسّط: 1 مفرد، 2 مثنى، 3-10 جمع، 11+ مفرد منصوب */
function arN(n, one, two, few, many) {
  n = Math.abs(Number(n) || 0);
  if (n === 1) return one;
  if (n === 2) return two;
  return (n >= 3 && n <= 10) ? few : many;
}

function tfSkeletonRows(n, kind) {
  const short = kind === 's' || kind === 'm';
  const med = kind === 'm';
  let out = '';
  const acts = '<span class="act sk-act"></span>'.repeat(short ? 2 : 5);
  for (let i = 0; i < (n || 3); i++) {
    out += '<div class="row col sk-row' + (med ? ' sk-med' : short ? ' sk-short' : '') + '" aria-hidden="true">' +
      '<div class="row-top">' +
        '<span class="avatar sk-av"></span>' +
        '<div class="main"><div class="sk-l1"></div><div class="sk-l2"></div>' + (short ? '' : '<div class="sk-l3"></div>') + '</div>' +
        '<div class="trail acts">' + acts + '</div>' +
      '</div>' +
    '</div>';
  }
  return out;
}

function enter() {
  document.body.classList.remove('logged-out');
  ui.view = NAV[eff().role][0].key;
  ui.att = null; ui.search = ''; ui.addOpen = false; ui.editReport = null; ui.day = null; ui.fuAtt = null; ui.delId = null; ui.moveId = null; ui.addAdminOpen = false; ui.recs = null; ui.notes = null; ui.payFor = null; ui.hwText = ''; ui.hwFor = null; ui.photoDraft = undefined; ui.centerDraft = undefined; ui.menuOpen = false; ui.sheet = null;
  applyBrand();
  renderNav();
  $('#view').innerHTML = tfSkeletonRows(3,'s');
  window.scrollTo({ top: 0 });
  /* نرسم أول ما الداتا تكون جاهزة، مش على مؤقّت ثابت */
  requestAnimationFrame(() => requestAnimationFrame(() => render()));
}

function doLogout() {
  if (USE_CLOUD && window.TFCloud) { TFCloud.signOut(); CLOUD_SNAP = null; }
  ui.menuOpen = false;
  ui.sheet = null;
  renderSheet();
  const mbox = $('#adminMenu'); if (mbox) { mbox.hidden = true; mbox.innerHTML = ''; }
  const mbtn = $('#menuBtn'); if (mbtn) { mbtn.hidden = true; mbtn.classList.remove('on'); mbtn.setAttribute('aria-expanded', 'false'); }
  clearSession();
  document.body.classList.add('logged-out');
  $('#nav').innerHTML = '';
  $('#view').innerHTML = '';
  $('#lgCode').value = '';
  $('#lgPass').value = '';
  $('#lgErr').hidden = true;
  window.scrollTo({ top: 0 });
}

/* ---------- events ---------- */
/* اضغط باستمرار للتأكيد — للأفعال اللي مش بترجع بس */
let tfHoldTimer = null, tfHoldEl = null;
function tfHoldStart(el) {
  if (tfHoldEl) return;
  tfHoldEl = el;
  const ms = Number(el.dataset.hold) || 650;
  el.style.setProperty('--hold-ms', ms + 'ms');
  el.classList.add('pressing');
  tfHoldTimer = setTimeout(() => {
    el.classList.remove('pressing');
    el.style.setProperty('--hold', '1');
    const done = el;
    tfHoldEl = null; tfHoldTimer = null;
    done.dataset.holdDone = '1';
    done.click();
    setTimeout(() => { done.style.setProperty('--hold', '0'); delete done.dataset.holdDone; }, 260);
  }, ms);
}
function tfHoldCancel() {
  if (tfHoldTimer) clearTimeout(tfHoldTimer);
  tfHoldTimer = null;
  if (tfHoldEl) { tfHoldEl.classList.remove('pressing'); tfHoldEl = null; }
}
document.addEventListener('pointerdown', ev => {
  const el = ev.target.closest('[data-hold]');
  if (!el) return;
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  tfHoldStart(el);
}, { passive: true });
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, tfHoldCancel, { passive: true }));
document.addEventListener('pointerout', ev => {
  const el = ev.target.closest && ev.target.closest('[data-hold]');
  if (el && !(ev.relatedTarget && el.contains(ev.relatedTarget))) tfHoldCancel();
}, { passive: true });
window.addEventListener('blur', tfHoldCancel);
document.addEventListener('visibilitychange', () => { if (document.hidden) tfHoldCancel(); });

function captureRecs() {
  if (ui.recs) {
    $$('.rec').forEach(el => {
      const i = +el.dataset.i;
      const ta = el.querySelector('.recText');
      if (ui.recs[i] && ta) ui.recs[i].text = ta.value;
      const mi = el.querySelector('.recMist');
      if (ui.recs[i] && mi) ui.recs[i].mistakes = Number(mi.value) || 0;
    });
  }
  const notes = $('#fuNotes');
  if (notes) ui.notes = notes.value;
}
function captureHw() {
  $$('.hwMist').forEach(el => { ui.hwValue[el.dataset.id] = el.value; });
}
const TF_BUSY_ACTS = ['sheet-save', 'save-settings', 'save-att', 'do-pw', 'add-student', 'add-teacher', 'add-admin', 'do-clear-sample', 'setup-save'];
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  /* الضغط-باستمرار لازم يتأكد قبل أي فعل تدميري */
  if (b.hasAttribute('data-hold')) {
    if (b.dataset.holdDone === '1') {
      delete b.dataset.holdDone;
    } else if (ev.detail === 0) {
      const now = Date.now();
      if (b.dataset.holdArmed && now - Number(b.dataset.holdArmed) < 3000) {
        delete b.dataset.holdArmed;
        b.classList.remove('armed');
      } else {
        b.dataset.holdArmed = String(now);
        b.classList.add('armed');
        toast('دوس تاني للتأكيد');
        return;
      }
    } else {
      return;
    }
  }
  if (TF_BUSY_ACTS.indexOf(act) >= 0 && b.classList.contains('btn')) {
    b.classList.add('is-busy');
    setTimeout(() => b.classList.remove('is-busy'), 900);
  }

  if (act === 'set-open') { ui.setPage = b.dataset.page || null; render(); return; }
  if (act === 'set-back') { ui.setPage = null; render(); return; }
  if (act === 'set-exit') {
    const role = eff().role;
    const nav0 = ((NAV[role] || [])[0] || {}).key || 'home';
    const back = (ui.setFrom && ui.setFrom !== 'settings') ? ui.setFrom : nav0;
    ui.setPage = null; ui.setFrom = null; ui.view = back;
    render(); return;
  }

  if (act === 'do-pw') {
    const oldP = ($('#pwOld') || {}).value || '';
    const newP = ($('#pwNew') || {}).value || '';
    const new2 = ($('#pwNew2') || {}).value || '';
    const errEl = $('#pwErr');
    const bad = m => { if (errEl) { errEl.textContent = m; errEl.hidden = false; } toast(m); };
    if (!(USE_CLOUD && window.TFCloud)) return bad('تغيير كلمة السر متاح على النسخة السحابية');
    if (!oldP) return bad('اكتب كلمة السر الحالية');
    if (newP.length < 8) return bad('كلمة السر الجديدة لازم ٨ خانات على الأقل');
    if (!/[A-Za-z]/.test(newP) || !/[0-9]/.test(newP)) return bad('لازم فيها حرف ورقم');
    if (newP !== new2) return bad('تأكيد كلمة السر مش مطابق');
    b.disabled = true;
    TFCloud.changePassword(oldP, newP).then(() => {
      b.disabled = false;
      if (errEl) errEl.hidden = true;
      ['#pwOld', '#pwNew', '#pwNew2'].forEach(id => { const el = $(id); if (el) el.value = ''; });
      if (TFCloud.profile) { TFCloud.profile.must_change_password = false; TFCloud.profile.password_changed_at = new Date().toISOString(); }
      syncPwBanner();
      render(false);
      toast('تم تغيير كلمة السر');
    }).catch(e => { b.disabled = false; bad((e && e.message) || 'تعذّر تغيير كلمة السر'); });
    return;
  }
  if (act === 'run-backup') {
    if (!(USE_CLOUD && window.TFCloud)) { toast('النسخ متاح على النسخة السحابية'); return; }
    b.disabled = true;
    TFCloud.runBackup().then(id => {
      b.disabled = false;
      ui.ops = null;
      toast('تم أخذ نسخة احتياطية — رقم ' + id);
      render(false);
    }).catch(e => { b.disabled = false; toast((e && e.message) || 'تعذّر أخذ النسخة'); });
    return;
  }
  if (act === 'money-pick-month') {
    const sel = $('#moneyMonth');
    ui.money = ui.money || {};
    ui.money.month = sel ? sel.value : (ui.money.month || monthKey(today()));
    ui.money.arrears = null;
    render(false);
    return;
  }
  if (act === 'print-arrears') {
    const m = ui.money || {};
    const month = m.month || monthKey(today());
    const arr = (m.arrears || []).filter(r => Number(r.due) > 0);
    if (!arr.length) { toast('مفيش متأخرات تتحسب'); return; }
    const by = {};
    arr.forEach(r => {
      const o = by[r.student_id] || (by[r.student_id] = { name: r.student, code: r.code, teacher: r.teacher, total: 0, months: [] });
      o.total += Number(r.due) || 0;
      o.months.push(monthLabel(r.month) + ' (' + r.due + ')');
    });
    const list = Object.keys(by).map(k => by[k]).sort((a, b) => b.total - a.total);
    const grand = list.reduce((n, s) => n + s.total, 0);
    const box = $('#printDoc');
    if (!box) return;
    box.innerHTML = docShell('المتأخرات', 'لحد شهر ' + monthLabel(month),
      docSection('ملخص', docStats([
        ['عدد الطلاب', String(list.length)],
        ['إجمالي المتأخرات', grand + ' ج.م']
      ]), monthLabel(month)) +
      docSection('التفصيل', docTable(['#', 'الطالب', 'الكود', 'المحفظ', 'الشهور المتأخرة', 'الإجمالي'],
        list.map((s, i) => [String(i + 1), esc(s.name), esc(s.code), esc(s.teacher || '—'), s.months.join(' · '), s.total + ' ج.م']))),
      monthLabel(month));
    document.body.classList.add('printing');
    setTimeout(() => { try { window.print(); } catch (e) {} }, 200);
    return;
  }
  if (act === 'print-receipt') {
    printReceipt(b.dataset.id);
    return;
  }
  if (act === 'money-tab') {
    ui.money = ui.money || {};
    ui.money.tab = b.dataset.tab;
    ui.money.arrears = null; ui.money.months = null;
    render(false);
    return;
  }
  if (act === 'money-month') {
    ui.money = ui.money || {};
    ui.money.month = b.dataset.month;
    ui.money.arrears = null;
    render(false);
    return;
  }
  if (act === 'money-reload') {
    ui.money = { tab: (ui.money && ui.money.tab) || 'arrears', month: (ui.money && ui.money.month) || monthKey(today()) };
    render(false);
    return;
  }
  if (act === 'close-month') {
    const m = b.dataset.month;
    const noteEl = $('#closeNote-' + m);
    const note = noteEl ? noteEl.value.trim() : '';
    if (!(USE_CLOUD && window.TFCloud)) { toast('التقفيل متاح على النسخة السحابية'); return; }
    b.disabled = true;
    TFCloud.closeMonth(m, note).then(res => {
      b.disabled = false;
      ui.money = { tab: 'close', month: (ui.money && ui.money.month) || monthKey(today()) };
      render(false);
      toast('تم تقفيل شهر ' + monthLabel(m) + ' — ' + ((res && res.payments_count) || 0) + ' دفعة بإجمالي ' + ((res && res.total_amount) || 0) + ' ج.م');
    }).catch(e => { b.disabled = false; toast((e && e.message) || 'تعذّر تقفيل الشهر'); });
    return;
  }
  if (act === 'ask-reopen') {
    ui.reopenMonth = b.dataset.month;
    render(false);
    return;
  }
  if (act === 'cancel-reopen') {
    ui.reopenMonth = null;
    render(false);
    return;
  }
  if (act === 'do-reopen') {
    const m = ui.reopenMonth;
    const ta = $('#reopenReason');
    const reason = ta ? ta.value.trim() : '';
    if (reason.length < 3) { toast('اكتب سبب فتح الشهر'); return; }
    if (!(USE_CLOUD && window.TFCloud)) { toast('الفتح متاح على النسخة السحابية'); return; }
    b.disabled = true;
    TFCloud.reopenMonth(m, reason).then(() => {
      b.disabled = false;
      ui.reopenMonth = null;
      ui.money = { tab: 'close', month: (ui.money && ui.money.month) || monthKey(today()) };
      render(false);
      toast('تم فتح شهر ' + monthLabel(m) + ' — السبب اتسجل');
    }).catch(e => { b.disabled = false; toast((e && e.message) || 'تعذّر فتح الشهر'); });
    return;
  }
  if (act === 'req-tab') {
    ui.reqTab = b.dataset.tab;
    if (ui.reqTab === 'decided') ui.decided = null;
    render(false);
    return;
  }
  if (act === 'ask-reject') {
    ui.rejectId = b.dataset.id;
    render(false);
    return;
  }
  if (act === 'cancel-reject') {
    ui.rejectId = null;
    render(false);
    return;
  }
  if (act === 'do-reject-req') {
    const ta = $('#rjReason');
    const reason = ta ? ta.value.trim() : '';
    if (reason.length < 3) { toast('اكتب سبب الرفض'); return; }
    if (!(USE_CLOUD && window.TFCloud)) { toast('الرفض متاح على النسخة السحابية'); return; }
    b.disabled = true;
    TFCloud.rejectRegistration(b.dataset.id, reason).then(() => {
      tfMarkDel('requests', b.dataset.id);
      DB.requests = DB.requests.filter(x => x.id !== b.dataset.id);
      ui.rejectId = null;
      ui.decided = null;
      if (TFCloud.loadAll) TFCloud.loadAll().then(d => { DB = d; CLOUD_SNAP = JSON.parse(JSON.stringify(DB)); render(false); }).catch(() => {});
      render(false);
      toast('تم رفض الطلب — السبب اتسجل');
    }).catch(e => { b.disabled = false; toast((e && e.message) || 'تعذّر رفض الطلب'); });
    return;
  }
  if (act === 'approve-parent') {
    if (!(USE_CLOUD && window.TFCloud)) { toast('القبول متاح على النسخة السحابية'); return; }
    const rq = DB.requests.find(x => x.id === b.dataset.id);
    if (!rq) return;
    b.disabled = true;
    const codeEl = $('#rqc' + b.dataset.id);
    const typedCode = codeEl ? codeEl.value.trim() : '';
    TFCloud.approveRegistration(rq.id, typedCode || rq.code || b.dataset.code || '', rq.days || null).then(res => {
      b.disabled = false;
      showCredentials((res && res.parent_name) || rq.guardian, (res && res.parent_code) || '', (res && res.temp_password) || '', (res && res.student) || '');
      tfMarkDel('requests', rq.id);
      DB.requests = DB.requests.filter(x => x.id !== rq.id);
      ui.decided = null;
      if (TFCloud.loadAll) TFCloud.loadAll().then(d => { DB = d; CLOUD_SNAP = JSON.parse(JSON.stringify(DB)); render(false); }).catch(() => {});
      render(false);
    }).catch(e => { b.disabled = false; toast((e && e.message) || 'تعذّر قبول الطلب'); });
    return;
  }
  if (act === 'reset-pw') {
    if (!(USE_CLOUD && window.TFCloud)) { toast('إعادة التعيين متاحة على النسخة السحابية'); return; }
    showConfirmReset(b.dataset.id, b.dataset.name || 'الحساب');
    return;
  }
  if (act === 'confirm-reset-pw') {
    const rid = b.dataset.id, who = b.dataset.name || 'الحساب';
    const box = $('#secretModal');
    if (box) box.innerHTML = '<div class="modal-card"><p class="hint" style="text-align:center">جاري التنفيذ…</p></div>';
    TFCloud.adminResetPassword(rid).then(tmp => {
      showSecret('كلمة سر مؤقتة', who, tmp);
    }).catch(e => { if (box) { box.hidden = true; box.innerHTML = ''; } toast((e && e.message) || 'تعذّر إعادة التعيين'); });
    return;
  }
  if (act === 'cancel-reset-pw') {
    const box = $('#secretModal');
    if (box) { box.hidden = true; box.innerHTML = ''; }
    return;
  }
  if (act === 'secret-copy') {
    const v = $('#secretVal');
    if (v && navigator.clipboard) navigator.clipboard.writeText(v.textContent).then(() => toast('تم النسخ'), () => {});
    return;
  }
  if (act === 'secret-close') {
    const m = $('#secretModal');
    if (m) { m.hidden = true; m.innerHTML = ''; }
    return;
  }

  if (act === 'tab' || act === 'go') {
    if (b.dataset.view === 'settings' && ui.view !== 'settings') ui.setFrom = ui.view;
    ui.view = b.dataset.view;
    ui.att = null; ui.addOpen = false; ui.editReport = null; ui.day = null; ui.fuAtt = null; ui.recs = null; ui.notes = null; ui.payFor = null; ui.spId = null; ui.confirmLogout = false; ui.menuOpen = false;
    render();
    return;
  }
  if (act === 'toggle-add') {
    ui.addOpen = !ui.addOpen; ui.delId = null;
    render(false);
    return;
  }
  if (act === 'toggle-add-admin') {
    ui.addAdminOpen = !ui.addAdminOpen; ui.delId = null;
    render(false);
    return;
  }
  if (act === 'cancel-panel') {
    ui.delId = null; ui.moveId = null;
    render(false);
    return;
  }
  if (act === 'ask-del') {
    ui.delId = b.dataset.id; ui.moveId = null;
    render(false);
    return;
  }
  if (act === 'ask-move') {
    ui.moveId = b.dataset.id; ui.delId = null;
    render(false);
    return;
  }
  if (act === 'do-move') {
    const s2 = studentOf(b.dataset.id);
    const tid = $('#mvTeacher') ? $('#mvTeacher').value : null;
    if (!s2 || !tid) return;
    if (s2.teacherId === tid) { toast('الطالب عنده نفس المحفظ'); return; }
    s2.teacherId = tid;
    ui.moveId = null; save(); render(false);
    toast('تم نقل ' + s2.name + ' إلى ' + teacherOf(tid).name);
    return;
  }
  if (act === 'do-del') {
    const kind = b.dataset.kind, id = b.dataset.id;
    if (kind === 'student') {
      const st = studentOf(id);
      if (!st) return;
      DB.attendance.filter(x => x.studentId === id).forEach(x => tfMarkDel('attendance', x.studentId + '|' + x.date));
      DB.sessions.filter(x => x.studentId === id).forEach(x => tfMarkDel('sessions', x.studentId + '|' + x.date));
      DB.homework.filter(x => x.studentId === id).forEach(x => tfMarkDel('homework', x.id));
      DB.payments.filter(x => x.studentId === id).forEach(x => tfMarkDel('payments', x.studentId + '|' + x.month));
      tfMarkDel('students', id);
      DB.students = DB.students.filter(x => x.id !== id);
      DB.attendance = DB.attendance.filter(x => x.studentId !== id);
      DB.sessions = DB.sessions.filter(x => x.studentId !== id);
      DB.homework = DB.homework.filter(x => x.studentId !== id);
      DB.payments = DB.payments.filter(x => x.studentId !== id);
      ui.delId = null; save(); render(false);
      toast('تم حذف الطالب ' + st.name);
      return;
    }
    if (kind === 'teacher') {
      const t = teacherOf(id);
      if (!t) return;
      if (studentsOf(id).length) { ui.delId = null; render(false); toast('انقل طلاب ' + t.name + ' إلى محفظ آخر أولًا'); return; }
      tfMarkDel('teachers', id);
      DB.teachers = DB.teachers.filter(x => x.id !== id);
      ui.delId = null; save(); render(false);
      toast('تم حذف المحفظ ' + t.name);
      return;
    }
    if (kind === 'admin') {
      const a = adminOf(id);
      if (!a) return;
      if (a.id === session.id) { ui.delId = null; render(false); toast('لا يمكنك حذف حسابك الحالي'); return; }
      tfMarkDel('admins', id);
      DB.admins = DB.admins.filter(x => x.id !== id);
      ui.delId = null; save(); render(false);
      toast('تم حذف الإداري ' + a.name);
      return;
    }
  }
  if (act === 'add-admin') {
    const name = $('#naName').value.trim();
    const phones = readPhones('newa');
    if (name.length < 3) { toast('اكتب اسم الإداري'); return; }
    const id = 'a' + (DB.admins.length + 1) + '_' + Date.now().toString(36).slice(-3);
    const code = nextCode('admin');
    DB.admins.push({ id, name, phones, phone: phones[0] || '', code });
    save(); ui.addAdminOpen = false; render(false);
    toast('تمت إضافة ' + name + ' — كود الدخول ' + code);
    return;
  }
  if (act === 'open-teacher' || act === 'open-student') {
    const role = act === 'open-teacher' ? 'teacher' : 'student';
    session.as = { role, id: b.dataset.id };
    saveSession();
    ui.view = 'home'; ui.att = null; ui.addOpen = false;
    render();
    toast('تعرض واجهة ' + (role === 'teacher' ? teacherOf(b.dataset.id).name : studentOf(b.dataset.id).name));
    return;
  }
  if (act === 'open-fu') {
    ui.fuStudentId = b.dataset.id; ui.fuAtt = null; ui.recs = null; ui.notes = null;
    ui.view = 'followup';
    render();
    return;
  }
  if (act === 'add-teacher') {
    const name = $('#ntName').value.trim();
    const phones = readPhones('newt');
    if (name.length < 3) { toast('اكتب اسم المحفظ'); return; }
    const id = 't' + (DB.teachers.length + 1) + '_' + Date.now().toString(36).slice(-3);
    const code = nextCode('teacher');
    DB.teachers.push({ id, name, phones, phone: phones[0] || '', code });
    save(); ui.addOpen = false; render(false);
    toast('تمت إضافة ' + name + ' — كود الدخول ' + code);
    return;
  }
  if (act === 'child') { ui.child = b.dataset.id; ui.day = null; render(false); return; }
  if (act === 'audit-today') { ui.auditFrom = today(); ui.auditTo = today(); auditRefresh(); return; }
  if (act === 'audit-week') { ui.auditFrom = daysAgo(6); ui.auditTo = today(); auditRefresh(); return; }
  if (act === 'audit-month') { ui.auditFrom = daysAgo(29); ui.auditTo = today(); auditRefresh(); return; }
  if (act === 'audit-clear') { ui.auditFrom = ''; ui.auditTo = ''; ui.auditActor = ''; ui.auditTable = ''; auditRefresh(); return; }
  if (act === 'audit-reload') { auditRefresh(); return; }
  if (act === 'exp-students') { exportStudentsCsv(); return; }
  if (act === 'exp-payments') { exportPaymentsCsv(); return; }
  if (act === 'imp-open') { ui.imp = null; ui.impOpen = true; ui.addOpen = false; render(false); return; }
  if (act === 'imp-close') { ui.imp = null; ui.impOpen = false; render(false); return; }
  if (act === 'imp-template') { importTemplateCsv(); return; }
  if (act === 'imp-confirm') { commitImport(); return; }
  if (act === 'add-student') {
    const name = $('#nsName').value.trim();
    const tid = $('#nsTeacher').value;
    const gphones = readPhones('new');
    const sphones = readPhones('news');
    const days = readDays('new');
    if (name.length < 3) { toast('اكتب اسم الطالب'); return; }
    if (!days.length) { toast('اختر أيام حضور الطالب'); return; }
    const id = 's' + (DB.students.length + 1) + '_' + Date.now().toString(36).slice(-3);
    const code = nextCode('student');
    DB.students.push({
      id, name, teacherId: tid, juz: 1, surahId: 1, ayah: 1, code,
      guardian: 'ولي الأمر', phone: gphones[0] || '', guardianPhones: gphones,
      studentPhone: sphones[0] || '', studentPhones: sphones, days,
      fee: Math.max(0, Number($('#nsFee').value) || 0)
    });
    save(); ui.addOpen = false; render(false);
    toast('تمت إضافة ' + name + ' — كود الدخول ' + code);
    return;
  }
  if (act === 'accept-req') {
    const r = DB.requests.find(x => x.id === b.dataset.id);
    if (!r) return;
    const sel = $('#rq' + r.id);
    if (!sel || !sel.value) { toast('اختر المحفظ أولًا'); return; }
    const t = teacherOf(sel.value);
    if (!t) { toast('اختر المحفظ أولًا'); return; }
    const days = readDays('rq-' + r.id);
    if (!days.length) { toast('اختر أيام الحضور'); return; }
    const id = 's' + (DB.students.length + 1) + '_' + Date.now().toString(36).slice(-3);
    const code = nextCode('student');
    DB.students.push({
      id, name: r.name, teacherId: t.id, juz: 1, surahId: 1, ayah: 1, code,
      guardian: r.guardian, phone: (readPhones('rqg-' + r.id)[0] || r.phone), guardianPhones: readPhones('rqg-' + r.id),
      studentPhone: (readPhones('rqs-' + r.id)[0] || ''), studentPhones: readPhones('rqs-' + r.id), days
    });
    tfMarkDel('requests', r.id);
    DB.requests = DB.requests.filter(x => x.id !== r.id);
    save(); render(false);
    toast('تم قبول ' + r.name + ' في طلاب ' + t.name + ' — كود الدخول ' + code);
    return;
  }
  if (act === 'dismiss-req') {
    const r = DB.requests.find(x => x.id === b.dataset.id);
    tfMarkDel('requests', b.dataset.id);
    DB.requests = DB.requests.filter(x => x.id !== b.dataset.id);
    save(); render(false);
    toast('تم تجاهل الطلب' + (r ? ' — ' + r.name : ''));
    return;
  }
  if (act === 'att') {
    ui.att[b.dataset.id] = b.dataset.status;
    const row = b.closest('.row');
    if (row) row.querySelectorAll('.seg3 button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.status === b.dataset.status)));
    const tally = $('.savebar .tally');
    if (tally) tally.innerHTML = attTally(myStudents());
    return;
  }
  if (act === 'save-att') {
    const rows = Object.keys(ui.att).filter(k => ui.att[k]);
    rows.forEach(sid => {
      const cur = attendanceOf(sid, today());
      if (cur) cur.status = ui.att[sid];
      else DB.attendance.push({ date: today(), studentId: sid, status: ui.att[sid] });
    });
    save();
    toast(rows.length ? 'تم حفظ حضور ' + rows.length + ' طالب' : 'لم تسجّل حضور أي طالب بعد');
    return;
  }
  if (act === 'rec-add') {
    captureRecs();
    ui.recs.push({ text: '', mode: 'rating', grade: 'ممتاز', mistakes: 0 });
    render(false);
    return;
  }
  if (act === 'rec-del') {
    captureRecs();
    ui.recs.splice(+b.dataset.i, 1);
    if (!ui.recs.length) ui.recs.push({ text: '', mode: 'rating', grade: 'ممتاز', mistakes: 0 });
    render(false);
    return;
  }
  if (act === 'rec-mode') {
    captureRecs();
    const r = ui.recs[+b.dataset.i];
    if (r) r.mode = b.dataset.mode;
    render(false);
    return;
  }
  if (act === 'rec-grade') {
    captureRecs();
    const r = ui.recs[+b.dataset.i];
    if (r) { r.grade = b.dataset.grade; }
    render(false);
    return;
  }
  if (act === 'hw-mode') {
    captureHw();
    ui.hwMode[b.dataset.id] = b.dataset.mode;
    render(false);
    return;
  }
  if (act === 'hw-grade') {
    captureHw();
    ui.hwGrade[b.dataset.id] = b.dataset.grade;
    render(false);
    return;
  }
  if (act === 'hw-submit') {
    captureHw();
    const h = DB.homework.find(x => x.id === b.dataset.id);
    if (!h) return;
    const mode = ui.hwMode[h.id] || 'rating';
    h.status = 'done';
    h.submission = {
      date: today(), mode,
      grade: ui.hwGrade[h.id] || 'ممتاز',
      mistakes: Number(ui.hwValue[h.id] || 0),
      note: ''
    };
    save(); render(false);
    toast('تم تسليم الواجب');
    return;
  }
  if (act === 'hw-assign') {
    const sel = $('#hwStudent');
    const sid = sel ? sel.value : (ui.fuStudentId || (myStudents()[0] && myStudents()[0].id));
    const text = ($('#hwText').value || '').trim();
    const s2 = studentOf(sid);
    if (!s2) return;
    if (!text) { toast('اكتب المطلوب في الواجب'); return; }
    const todayHw = DB.homework.find(h => h.studentId === sid && h.date === today());
    if (todayHw) {
      todayHw.text = text;
    } else {
      /* الواجب القديم المفتوح ينتقل للمراجعة في حصة اليوم */
      DB.homework.forEach(h => {
        if (h.studentId === sid && h.status === 'open' && h.date !== today()) { h.status = 'carried'; h.carriedTo = today(); }
      });
      DB.homework.push({ id: 'h' + Date.now().toString(36), studentId: sid, teacherId: s2.teacherId, text, date: today(), status: 'open', carriedTo: null, submission: null });
    }
    ui.hwText = ''; ui.hwFor = null;
    save(); render(false);
    toast(todayHw ? 'تم تحديث واجب اليوم' : 'تم إسناد الواجب لـ ' + s2.name);
    return;
  }
  if (act === 'rep-tab') {
    ui.repTab = b.dataset.tab; ui.payFor = null;
    render(false);
    return;
  }
  if (act === 'rep-day') {
    const step = Number(b.dataset.step);
    const cur = ui.repDay || today();
    ui.repDay = daysAgo(Math.max(0, Math.round((Date.parse(today()) - Date.parse(cur)) / 86400000) + step));
    if (ui.repDay > today()) ui.repDay = today();
    render(false);
    return;
  }
  if (act === 'month-step') {
    const cur = ui.month || monthKey(today());
    const next = shiftMonthKey(cur, -Number(b.dataset.step));
    ui.month = next > monthKey(today()) ? monthKey(today()) : next;
    ui.payFor = null;
    render(false);
    return;
  }
  if (act === 'pay-ask') {
    ui.payFor = b.dataset.id;
    render(false);
    return;
  }
  if (act === 'pay-rest') {
    const sid = b.dataset.id;
    const st = studentOf(sid);
    const el = $('#payAmount');
    if (st && el) el.value = String(st.fee || 0);
    return;
  }
  if (act === 'sheet-pay-rest') {
    const sh = ui.sheet;
    const st = sh && sh.kind === 'pay' ? studentOf(sh.sid) : null;
    const el = $('#shAmount');
    if (st && el) el.value = String(st.fee || 0);
    return;
  }
  if (act === 'pay-save') {
    const sid = b.dataset.id;
    const month = ui.month || monthKey(today());
    const amount = Number($('#payAmount').value) || 0;
    const date = $('#payDate').value || today();
    const cur = paymentFor(sid, month);
    if (cur) { cur.amount = amount; cur.date = date; }
    else DB.payments.push({ id: 'p' + Date.now().toString(36), studentId: sid, month, amount, date });
    ui.payFor = null;
    save(); render(false);
    toast('تم تسجيل الدفع');
    return;
  }
  if (act === 'fu-att') {
    ui.fuAtt = b.dataset.status;
    render(false);
    return;
  }
  if (act === 'day' || act === 'day-step') {
    const days = studentDays(eff().id);
    if (act === 'day') ui.day = b.dataset.date;
    else {
      const i = days.indexOf(ui.day || days[0]);
      const next = i + Number(b.dataset.step);
      if (next < 0 || next >= days.length) return;
      ui.day = days[next];
    }
    render(false);
    const el = $('.day[aria-pressed="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center' });
    return;
  }
  if (act === 'save-fu') {
    captureRecs();
    const sid = $('#fuStudent').value;
    const s2 = studentOf(sid);
    if (!s2) return;
    const att = ui.fuAtt || 'present';
    const cur = attendanceOf(sid, today());
    if (cur) cur.status = att; else DB.attendance.push({ date: today(), studentId: sid, status: att });
    if (att === 'present') {
      const recs = (ui.recs || []).map(r => ({
        text: String(r.text || '').trim(), mode: r.mode,
        grade: r.grade || 'ممتاز', mistakes: Number(r.mistakes) || 0
      })).filter(r => r.text);
      const existing = sessionOf(sid, today());
      if (existing) { existing.recitations = recs; existing.notes = ui.notes || ''; }
      else DB.sessions.push({ id: 'x' + Date.now().toString(36), date: today(), studentId: sid, recitations: recs, notes: ui.notes || '' });
    }
    save(); ui.fuAtt = null; ui.recs = null; ui.notes = null; render(false);
    toast('تم حفظ حصة ' + s2.name);
    return;
  }
  if (act === 'day-toggle') {
    const on = b.getAttribute('aria-checked') === 'true';
    b.setAttribute('aria-checked', String(!on));
    const box = b.closest('[data-days]');
    if (box) syncDaySum(box.dataset.days);
    return;
  }
  if (act === 'phone-add') {
    const list = $('[data-phones="' + b.dataset.name + '"]');
    if (!list) return;
    list.insertAdjacentHTML('beforeend', phoneRow(''));
    const inputs = $$('.phInput', list);
    if (inputs.length) inputs[inputs.length - 1].focus();
    return;
  }
  if (act === 'phone-del') {
    const row = b.closest('.phone-row');
    const list = row ? row.parentElement : null;
    if (!row || !list) return;
    if ($$('.phone-row', list).length > 1) row.remove();
    else { const i = row.querySelector('.phInput'); if (i) i.value = ''; }
    return;
  }
  if (act === 'edit-person') { openSheet({ kind: 'person', role: b.dataset.role, id: b.dataset.id }); return; }
  if (act === 'edit-record') { openSheet({ kind: 'record', sid: b.dataset.id, date: b.dataset.date, origDate: b.dataset.date }); return; }
  if (act === 'edit-hw') { openSheet({ kind: 'hw', id: b.dataset.id }); return; }
  if (act === 'edit-payment') { openSheet({ kind: 'pay', sid: b.dataset.id, month: b.dataset.month }); return; }
  if (act === 'edit-request') { openSheet({ kind: 'req', id: b.dataset.id }); return; }
  if (act === 'sheet-close') { closeSheet(); return; }
  if (act === 'sheet-del-cancel') { if (ui.sheet) { ui.sheet.confirmDel = false; renderSheet(); } return; }
  if (act === 'sh-status') {
    if (!ui.sheet) return;
    captureSheetRecs(); captureSheetTop();
    ui.sheet.status = b.dataset.status;
    renderSheet();
    return;
  }
  if (act === 'sh-rec-add') {
    if (!ui.sheet) return;
    captureSheetRecs(); captureSheetTop();
    ui.sheet.recs = ui.sheet.recs || [];
    ui.sheet.recs.push({ text: '', mode: 'rating', grade: 'ممتاز', mistakes: null });
    renderSheet();
    return;
  }
  if (act === 'sh-rec-del') {
    if (!ui.sheet) return;
    captureSheetRecs(); captureSheetTop();
    ui.sheet.recs.splice(+b.dataset.i, 1);
    renderSheet();
    return;
  }
  if (act === 'sheet-del') {
    const sh = ui.sheet;
    if (!sh) return;
    if (!sh.confirmDel) { sh.confirmDel = true; renderSheet(); return; }
    if (sh.kind === 'record') {
      tfMarkDel('attendance', sh.sid + '|' + sh.origDate);
      tfMarkDel('sessions', sh.sid + '|' + sh.origDate);
      DB.attendance = DB.attendance.filter(x => !(x.studentId === sh.sid && x.date === sh.origDate));
      DB.sessions = DB.sessions.filter(x => !(x.studentId === sh.sid && x.date === sh.origDate));
      save(); closeSheet(); render(false); toast('تم حذف سجل اليوم'); return;
    }
    if (sh.kind === 'hw') { tfMarkDel('homework', sh.id); DB.homework = DB.homework.filter(x => x.id !== sh.id); save(); closeSheet(); render(false); toast('تم حذف الواجب'); return; }
    if (sh.kind === 'pay') { tfMarkDel('payments', sh.sid + '|' + sh.month); DB.payments = DB.payments.filter(x => !(x.studentId === sh.sid && x.month === sh.month)); save(); closeSheet(); render(false); toast('تم حذف الدفعة'); return; }
    if (sh.kind === 'req') { tfMarkDel('requests', sh.id); DB.requests = DB.requests.filter(x => x.id !== sh.id); save(); closeSheet(); render(false); toast('تم تجاهل الطلب'); return; }
    return;
  }
  if (act === 'sheet-save') {
    const sh = ui.sheet;
    if (!sh) return;
    if (sh.kind === 'person') {
      const role = sh.role;
      const rec = role === 'student' ? studentOf(sh.id) : role === 'teacher' ? teacherOf(sh.id) : role === 'parent' ? parentOf(sh.id) : adminOf(sh.id);
      if (!rec) { closeSheet(); return; }
      const nm = ($('#shName').value || '').trim();
      const noLogin = role === 'parent' && rec.hasLogin === false;
      const code = noLogin ? (rec.code || '') : ($('#shCode').value || '').trim();
      if (nm.length < 3) { toast('اكتب اسمًا من ٣ حروف على الأقل'); return; }
      if (!noLogin && !/^\d{3,6}$/.test(code)) { toast('الكود لازم يكون من ٣ إلى ٦ أرقام'); return; }
      const clash = !noLogin && accounts().some(a => String(a.code) === code && !(a.role === role && a.id === rec.id));
      if (clash) { toast('الكود ده مستخدم لحساب تاني — اختر كود آخر'); return; }
      if (role === 'student') {
        const days = readDays('edit');
        if (!days.length) { toast('اختر يومًا واحدًا على الأقل للحضور'); return; }
        rec.days = days;
        rec.studentPhones = readPhones('edits');
        rec.studentPhone = rec.studentPhones[0] || '';
        rec.guardian = ($('#shGuardian').value || '').trim() || 'ولي الأمر';
        rec.guardianPhones = readPhones('editg');
        rec.phone = rec.guardianPhones[0] || '';
        rec.teacherId = $('#shTeacher').value || rec.teacherId;
        rec.juz = Math.min(30, Math.max(1, Number($('#shJuz').value) || 1));
        rec.fee = Math.max(0, Number($('#shFee').value) || 0);
      } else {
        setPersonPhones(rec, role, readPhones('editp'));
      }
      rec.name = nm; rec.code = code;
      save(); closeSheet(); render(false);
      toast('تم حفظ التعديلات');
      return;
    }
    if (sh.kind === 'record') {
      captureSheetRecs(); captureSheetTop();
      const s = studentOf(sh.sid);
      if (!s) { closeSheet(); return; }
      const nd = sh.date || sh.origDate;
      if (nd > today()) { toast('مينفعش تسجّل يوم في المستقبل'); return; }
      const notes = (sh.notes || '').trim();
      const recs = (sh.recs || []).map(r => ({
        text: String(r.text || '').trim(),
        mode: (r.mistakes == null || r.mistakes === '') ? 'rating' : 'mistakes',
        grade: r.grade || 'ممتاز',
        mistakes: Number(r.mistakes) || 0
      })).filter(r => r.text);
      if (nd !== sh.origDate) {
        tfMarkDel('attendance', sh.sid + '|' + sh.origDate);
        tfMarkDel('sessions', sh.sid + '|' + sh.origDate);
        DB.attendance = DB.attendance.filter(x => !(x.studentId === sh.sid && x.date === sh.origDate));
        DB.sessions = DB.sessions.filter(x => !(x.studentId === sh.sid && x.date === sh.origDate));
      }
      DB.attendance = DB.attendance.filter(x => !(x.studentId === sh.sid && x.date === nd));
      if (sh.status === 'present' || sh.status === 'absent') DB.attendance.push({ date: nd, studentId: sh.sid, status: sh.status });
      DB.sessions = DB.sessions.filter(x => !(x.studentId === sh.sid && x.date === nd));
      if (sh.status === 'present' && (recs.length || notes)) {
        DB.sessions.push({ id: 'x' + Date.now().toString(36), date: nd, studentId: sh.sid, recitations: recs, notes });
      }
      save(); closeSheet(); render(false);
      toast('تم حفظ يوم ' + fmtShort(nd));
      return;
    }
    if (sh.kind === 'hw') {
      const h = DB.homework.find(x => x.id === sh.id);
      if (!h) { closeSheet(); return; }
      const txt = ($('#shHwText').value || '').trim();
      if (!txt) { toast('اكتب نص الواجب'); return; }
      h.text = txt;
      h.date = $('#shHwDate').value || h.date;
      const st2 = $('#shHwStatus').value;
      if (st2 !== h.status) {
        h.status = st2;
        if (st2 === 'done' && !h.submission) h.submission = { date: today(), mode: 'rating', grade: 'ممتاز', mistakes: 0, note: '' };
        if (st2 !== 'done') h.submission = null;
        if (st2 !== 'carried') h.carriedTo = null; else h.carriedTo = h.carriedTo || today();
      }
      save(); closeSheet(); render(false);
      toast('تم حفظ الواجب');
      return;
    }
    if (sh.kind === 'pay') {
      const amount = Number($('#shAmount').value) || 0;
      const date = $('#shPayDate').value || today();
      const cur = paymentFor(sh.sid, sh.month);
      if (cur) { cur.amount = amount; cur.date = date; }
      else DB.payments.push({ id: 'p' + Date.now().toString(36), studentId: sh.sid, month: sh.month, amount, date });
      save(); closeSheet(); render(false);
      toast('تم حفظ الدفعة');
      return;
    }
    if (sh.kind === 'req') {
      const r = DB.requests.find(x => x.id === sh.id);
      if (!r) { closeSheet(); return; }
      const nm = ($('#shName').value || '').trim();
      if (nm.length < 3) { toast('اكتب اسم الطالب'); return; }
      r.name = nm;
      r.guardian = ($('#shGuardian').value || '').trim() || 'ولي الأمر';
      r.phones = readPhones('req');
      r.phone = r.phones[0] || '';
      r.note = ($('#shNote').value || '').trim();
      save(); closeSheet(); render(false);
      toast('تم حفظ الطلب');
      return;
    }
    return;
  }
  if (act === 'pdf') { printReport(b.dataset.kind, b.dataset.id || null); return; }
  if (act === 'att-filter') { attFilterDefault(); openSheet({ kind: 'attfilter' }); return; }
  if (act === 'af-mode') {
    captureAttSheet();
    ui.attF.mode = b.dataset.mode;
    ui.sheet.pick = ui.attF.students.slice();
    renderSheet();
    return;
  }
  if (act === 'af-all' || act === 'af-none') {
    $$('.afPick').forEach(c => { c.checked = b.dataset.act === 'af-all'; });
    return;
  }
  if (act === 'af-print') {
    captureAttSheet();
    const f = ui.attF;
    if (f.mode === 'range' && (!f.from || !f.to || f.from > f.to)) { toast('اختر فترة صحيحة'); return; }
    if (!attScope(f).length) { toast('اختر طالبًا واحدًا على الأقل'); return; }
    closeSheet();
    printReport('att', f);
    return;
  }
  if (act === 'q-clear') { setQ(b.dataset.q, ''); render(false); return; }
  if (act === 'menu-toggle') { ui.menuOpen = !ui.menuOpen; renderMenu(); return; }
  if (act === 'menu-close') { ui.menuOpen = false; renderMenu(); return; }
  if (act === 'menu-go') {
    if (b.dataset.view === 'settings' && ui.view !== 'settings') ui.setFrom = ui.view;
    ui.view = b.dataset.view; ui.menuOpen = false; ui.spId = null; ui.ppId = null; ui.search = '';
    ui.delId = null; ui.moveId = null; ui.addOpen = false; ui.confirmLogout = false;
    render(); return;
  }
  if (act === 'open-spage') {
    ui.spId = b.dataset.id; ui.view = 'spage'; ui.delId = null; ui.moveId = null; ui.spPage = 0;
    render(); return;
  }
  if (act === 'open-ppage') {
    ui.ppId = b.dataset.id; ui.view = 'ppage'; ui.delId = null; ui.moveId = null;
    render(); return;
  }
  if (act === 'sp-page') {
    ui.spPage = Math.max(0, (ui.spPage || 0) + Number(b.dataset.step));
    render(false); return;
  }
  if (act === 'sp-jump') {
    const el = document.getElementById('d-' + b.dataset.date);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (act === 'do-install') {
    if (!readyForInstall(true)) return;
    if (installEvt) { installEvt.prompt(); installEvt = null; }
    else toast('اتبع خطوات المتصفح لإضافة الموقع للشاشة الرئيسية');
    return;
  }
  if (act === 'ask-logout') { ui.confirmLogout = true; render(false); return; }
  if (act === 'cancel-logout') { ui.confirmLogout = false; render(false); return; }
  if (act === 'do-logout') { ui.confirmLogout = false; doLogout(); return; }
  if (act === 'rm-photo') { ui.photoDraft = ''; render(false); return; }
  if (act === 'rm-center-photo') { ui.centerDraft = ''; render(false); return; }
  if (act === 'setup-save') {
    const cn = (($('#setCenter') || {}).value || '').trim();
    const cp = (($('#setCenterPhone') || {}).value || '').trim();
    if (cn.length < 3) { toast('اكتب اسم المركز'); return; }
    DB.center.name = cn; DB.center.phone = cp;
    if (ui.centerDraft !== undefined) DB.center.photo = ui.centerDraft || null;
    ui.centerDraft = undefined;
    save(); applyBrand(); render(false);
    toast('تم حفظ بيانات المركز');
    return;
  }
  if (act === 'ask-clear-sample') { ui.confirmSample = true; render(false); return; }
  if (act === 'cancel-clear-sample') { ui.confirmSample = false; render(false); return; }
  if (act === 'do-clear-sample') {
    if (!(USE_CLOUD && window.TFCloud && TFCloud.clearSample)) { toast('المسح متاح على النسخة السحابية'); return; }
    ui.sample = { loading: true, data: (ui.sample && ui.sample.data) || null };
    render(false);
    TFCloud.clearSample().then(r => {
      ui.confirmSample = false; ui.sample = null; ui.ops = null;
      const st = (r && r.students) || 0;
      return TFCloud.loadAll().then(d => {
        DB = d; CLOUD_SNAP = JSON.parse(JSON.stringify(DB));
        render(false);
        toast('اتمسح ' + st + ' طالب وكل بياناتهم النموذجية');
      });
    }).catch(e => {
      ui.sample = null;
      render(false);
      toast((e && e.message) || 'تعذّر مسح البيانات');
    });
    return;
  }
  if (act === 'save-settings') {
    const nameEl = $('#setName');
    if (!nameEl) {
      /* صفحة بيانات المركز لوحدها */
      const cn = (($('#setCenter') || {}).value || '').trim();
      const cp = (($('#setCenterPhone') || {}).value || '').trim();
      const iu = (($('#setIconUrl') || {}).value || '').trim();
      if (cn.length < 3) { toast('اكتب اسم المركز'); return; }
      DB.center.name = cn; DB.center.phone = cp; DB.center.iconUrl = iu;
      if (ui.centerDraft !== undefined) DB.center.photo = ui.centerDraft || null;
      ui.centerDraft = undefined;
      save(); applyBrand(); render(false);
      toast('تم حفظ بيانات المركز');
      return;
    }
    const me = meRecord();
    const nm = nameEl.value.trim();
    if (nm.length < 3) { toast('اكتب اسمًا من ٣ حروف على الأقل'); return; }
    me.name = nm;
    setPersonPhones(me, eff().role, readPhones('setph'));
    if (ui.photoDraft !== undefined) me.photo = ui.photoDraft || null;
    if (eff().role === 'admin') {
      const cnEl = $('#setCenter');
      const cn = cnEl ? cnEl.value.trim() : '';
      if (cn.length >= 3) DB.center.name = cn;
      const cpEl = $('#setCenterPhone');
      if (cpEl) DB.center.phone = cpEl.value.trim();
      const iuEl = $('#setIconUrl');
      if (iuEl) DB.center.iconUrl = iuEl.value.trim();
      if (ui.centerDraft !== undefined) DB.center.photo = ui.centerDraft || null;
    }
    ui.photoDraft = undefined; ui.centerDraft = undefined;
    save(); applyBrand(); render(false);
    toast('تم حفظ الإعدادات');
    return;
  }
  if (act === 'reset-report') {
    ui.editReport = null;
    render(false);
    return;
  }
  if (act === 'copy-report') {
    const txt = $('#repEdit') ? $('#repEdit').value : '';
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast('تم نسخ التقرير'), () => toast('لم يتم النسخ — انسخه يدويًا'));
    else toast('النسخ غير متاح في هذا المتصفح');
    return;
  }
});

document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && ui.menuOpen) { ui.menuOpen = false; renderMenu(); }
  if (ev.key === 'Escape' && ui.sheet) { ui.sheet = null; renderSheet(); }
});

document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'phMe') { readPhoto(t.files && t.files[0], url => { ui.photoDraft = url || undefined; render(false); }); return; }
  if (t.id === 'phCenter') { readPhoto(t.files && t.files[0], url => { ui.centerDraft = url || undefined; render(false); }); return; }
  if (t.id === 'fuStudent') { ui.fuStudentId = t.value; ui.fuAtt = null; ui.recs = null; ui.notes = null; render(false); }
  if (t.id === 'hwStudent') { ui.hwStudentId = t.value; ui.hwText = ''; render(false); }
  if (t.id === 'repStudent') { ui.reportId = t.value; ui.editReport = null; render(false); }
  if (t.id === 'afTeacher') {
    captureAttSheet();
    ui.attF.teacher = t.value;
    ui.attF.students = [];
    if (ui.sheet) ui.sheet.pick = [];
    renderSheet();
  }
});

document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'q') {
    setQ(t.dataset.q || 'students', t.value);
    const pos = t.selectionStart;
    skipAnim = true; render(false); skipAnim = false;
    const q = $('#q');
    if (q) { q.focus(); q.setSelectionRange(pos, pos); }
  }
  if (t.id === 'repEdit') {
    ui.editReport = t.value;
    const wa = $('#repWa');
    if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(t.value);
  }
});

const logoutBtn = $('#logoutBtn');
if (logoutBtn) logoutBtn.addEventListener('click', doLogout);
document.addEventListener('click', ev => {
  const w = ev.target && ev.target.closest ? ev.target.closest('.date-wrap') : null;
  if (!w) return;
  const i = w.querySelector('input[type=date]');
  if (i && i.showPicker) { try { i.showPicker(); } catch (e) {} }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (!t) return;
  if (t.type === 'date') {
    const w = t.closest ? t.closest('.date-wrap') : null;
    const lab = w ? w.querySelector('.date-show') : null;
    if (lab) {
      lab.textContent = t.value ? dateLabel(t.value) : 'اختر التاريخ';
      lab.classList.toggle('is-empty', !t.value);
    }
  }
  if (t.id === 'impFile' && t.files && t.files[0]) { handleImportFile(t.files[0]); return; }
  if (t.dataset && t.dataset.audit) {
    const k = t.dataset.audit;
    if (k === 'from') ui.auditFrom = t.value;
    else if (k === 'to') ui.auditTo = t.value;
    else if (k === 'actor') ui.auditActor = t.value;
    else if (k === 'table') ui.auditTable = t.value;
    auditRefresh();
  }
});

$('#impBack').addEventListener('click', () => {
  session.as = null;
  saveSession();
  ui.view = 'home'; ui.addOpen = false;
  render();
});

const bootRetryBtn = $('#bootRetry');
if (bootRetryBtn) bootRetryBtn.addEventListener('click', () => { bootShow('جاري تجهيز البيانات…', false); cloudBoot(); });

/* login */
$('#loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const code = ($('#lgCode').value || '').trim();
  const pass = ($('#lgPass').value || '');
  const err = $('#lgErr');

  if (!code || !pass) { err.textContent = 'اكتب الكود وكلمة السر'; err.hidden = false; return; }

  if (USE_CLOUD && window.TFCloud) {
    const btn = $('#loginForm').querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const who = await TFCloud.signIn(code, pass);
      err.hidden = true;
      session = { role: who.role, id: who.id, as: null };
      saveSession();
      DB = await TFCloud.loadAll();
      CLOUD_SNAP = JSON.parse(JSON.stringify(DB));
      enter();
    } catch (e) {
      const net = !navigator.onLine || (e && e.name === 'TypeError');
      err.textContent = net ? 'أنت غير متصل — محتاج نت عشان تسجّل الدخول'
        : (e && e.message === 'inactive' ? 'الحساب موقوف — كلّم إدارة المركز'
        : 'الكود أو كلمة السر غير صحيح');
      err.hidden = false;
    } finally {
      if (btn) btn.disabled = false;
    }
    return;
  }

  const acc = findAccount(name, code);
  if (acc.err) { err.textContent = acc.err; err.hidden = false; return; }
  err.hidden = true;
  session = { role: acc.role, id: acc.id, as: null };
  saveSession();
  enter();
});



const forgotBtn = $('#forgotBtn'), forgotBox = $('#forgotBox');
if (forgotBtn && forgotBox) forgotBtn.addEventListener('click', () => { forgotBox.hidden = !forgotBox.hidden; });

/* التثبيت بيقرا المانيفست من الـservice worker، فلازم يكون شغال قبل التثبيت */
/* ---------- حالة الاتصال ---------- */
function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}
function setOfflineUI(off) {
  window.__tfOffline = !!off;
  const bar = $('#offlineBar');
  if (bar) bar.hidden = !off;
  document.body.classList.toggle('is-offline', !!off);
}
function syncOnlineUI() {
  setOfflineUI(navigator.onLine === false || window.__tfOffline === true);
}
async function probeOnline() {
  if (navigator.onLine === false) { setOfflineUI(true); return false; }
  try {
    await fetch('./manifest.webmanifest?ping=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
    setOfflineUI(false);
    return true;
  } catch (e) {
    setOfflineUI(true);
    return false;
  }
}
window.addEventListener('tf-offline', () => syncOnlineUI());
function syncInstallUI() {
  const cta = $('.install-cta');
  if (!cta) return;
  if (isStandalone()) { cta.hidden = true; return; }
  cta.hidden = false;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const steps = $('#installSteps');
  if (steps) steps.hidden = !(isIOS || !installEvt);
  const btn = $('#installBtn');
  if (btn) btn.textContent = installEvt ? 'تنزيل الموقع كتطبيق' : 'إزاي تثبّت الموقع كتطبيق';
}
window.addEventListener('online', () => {
  probeOnline().then(ok => {
    if (!ok) return;
    toast('رجع الاتصال');
    if (USE_CLOUD && window.TFCloud && TFCloud.isOn() && session) reloadCloud();
  });
});
function reloadCloud() {
  if (USE_CLOUD && window.TFCloud && TFCloud.isOn() && session) {
    TFCloud.loadAll().then(d => {
      DB = d;
      CLOUD_SNAP = JSON.parse(JSON.stringify(DB));
      render(false);
    }).catch(() => {});
  }
}
window.addEventListener('offline', () => {
  setOfflineUI(true);
  toast('انقطع الاتصال — التعديلات مقفولة لحد ما يرجع');
});

function readyForInstall(reloadIfNeeded) {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return true;
  if (navigator.serviceWorker.controller) return true;
  if (reloadIfNeeded) {
    toast('هيفتح الموقع تاني مرة عشان يجهّز التطبيق');
    setTimeout(() => location.reload(), 700);
  }
  return false;
}

const installBtn = $('#installBtn');
if (installBtn) installBtn.addEventListener('click', () => {
  if (!readyForInstall(true)) return;
  if (installEvt) { installEvt.prompt(); installEvt = null; installBtn.textContent = 'جاري التثبيت…'; return; }
  const steps = $('#installSteps');
  if (steps) steps.hidden = !steps.hidden;
});

syncInstallUI();
syncOnlineUI();
probeOnline();




/* طلب انضمام من صفحة الترحيب */
const joinToggle = $('#joinToggle');
if (joinToggle) joinToggle.addEventListener('click', () => {
  const f = $('#joinForm');
  f.hidden = !f.hidden;
  document.body.classList.toggle('joining', !f.hidden);
  if (!f.hidden) {
    $('#jnName').focus({ preventScroll: true });
    f.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
});

const joinForm = $('#joinForm');
if (joinForm) joinForm.addEventListener('submit', ev => {
  ev.preventDefault();
  const name = $('#jnName').value.trim();
  const guardian = $('#jnGuardian').value.trim();
  const phone = $('#jnPhone').value.trim();
  const code = ($('#jnCode') ? $('#jnCode').value.trim() : '');
  const note = $('#jnNote').value.trim();
  const err = $('#jnErr');
  const fail = m => { err.textContent = m; err.hidden = false; };
  if (name.length < 3) return fail('اكتب اسم الطالب كاملًا.');
  if (!/^0\d{9,11}$/.test(phone)) return fail('اكتب رقم هاتف صحيح لولي الأمر.');
  if (!code) return fail('اكتب كود الطالب اللي في المركز.');
  err.hidden = true;
  const btn = joinForm.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  const done = () => {
    if (btn) btn.disabled = false;
    joinForm.reset();
    joinForm.hidden = true;
    document.body.classList.remove('joining');
    toast('تم إرسال الطلب للإدارة — لا يُنشأ حساب قبل الموافقة');
  };
  if (USE_CLOUD && window.TFCloud) {
    TFCloud.publicJoin({ name, guardian: guardian || 'ولي الأمر', phone, code, note })
      .then(done)
      .catch(e => { if (btn) btn.disabled = false; fail((e && e.message) || 'تعذّر إرسال الطلب — حاول تاني'); });
    return;
  }
  DB.requests.push({ id: 'r' + Date.now().toString(36), name, guardian: guardian || 'ولي الأمر', phone, phones: [phone], studentPhones: [], days: [0, 2, 4], date: today(), note, code });
  save();
  done();
});

/* boot */
function bootShow(text, isErr) {
  const box = $('#bootState');
  if (!box) return;
  box.hidden = false;
  box.querySelector('.boot-card').classList.toggle('is-err', !!isErr);
  const t = $('#bootText');
  if (t) t.textContent = text;
  const r = $('#bootRetry');
  if (r) r.hidden = !isErr;
  const card = box.querySelector('.boot-card');
  let sk = card && card.querySelector('.boot-sk');
  if (card) {
    if (!isErr) {
      if (!sk) {
        sk = document.createElement('div');
        sk.className = 'boot-sk';
        sk.innerHTML = '<i></i><i></i><i></i>';
        card.appendChild(sk);
      }
      sk.hidden = false;
    } else if (sk) sk.hidden = true;
  }
}
function bootHide() {
  const box = $('#bootState');
  if (box) box.hidden = true;
}
async function cloudBoot() {
  try {
    const sess = await TFCloud.restore();
    if (!sess) {
      bootHide(); document.body.classList.add('logged-out');
      if (TFCloud.publicBrand) {
        try {
          const b = await TFCloud.publicBrand();
          if (b && b.name) { DB = DB || {}; DB.center = { name: b.name, phone: b.phone || '', photo: b.logo_url || null }; }
        } catch (e) {}
      }
      applyBrand(); return;
    }
    bootShow('جاري تجهيز البيانات…', false);
    session = { role: sess.role, id: sess.id, as: null };
    DB = await TFCloud.loadAll();
    CLOUD_SNAP = JSON.parse(JSON.stringify(DB));
    bootHide();
    applyBrand();
    enter();
  } catch (e) {
    console.error(e);
    document.body.classList.add('logged-out');
    applyBrand();
    const offline = !navigator.onLine || (e && e.name === 'TypeError');
    bootShow(offline ? 'محتاج نت عشان نفتح حسابك — شغّل الاتصال وحاول تاني' : 'تعذّر الاتصال بالخادم', true);
  }
}

(function boot() {
  if (USE_CLOUD && window.TFCloud) { cloudBoot(); return; }
  load();
  applyBrand();
  try { session = JSON.parse(localStorage.getItem(LS_SESS)); } catch (e) { session = null; }
  if (session && session.role) {
    const ok = session.role === 'admin'
      ? true
      : session.role === 'teacher' ? !!teacherOf(session.id) : !!studentOf(session.id);
    if (ok && session.as) {
      const asOk = session.as.role === 'teacher' ? !!teacherOf(session.as.id) : !!studentOf(session.as.id);
      if (!asOk) session.as = null;
    }
    if (ok) enter(); else clearSession();
  }
})();
