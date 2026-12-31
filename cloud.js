/* ============================================================
   طبقة البيانات السحابية (Supabase) — تُحمَّل قبل app.js
   المفتاح العام فقط؛ لا يوجد أي مفتاح خدمة في الواجهة.
   لا تعمل إلا عندما يكون USE_CLOUD = true في app.js
   ============================================================ */
window.TFCloud = (function () {
  const URL = 'https://xnzqvekrdrkmzpwrhgnl.supabase.co';
  const KEY = 'sb_publishable_7c3LBjJCRvW5TIWNFzrpMw_oYEUELQ1';
  const SESS = 'tahfeez_cloud_session_v1';

  let auth = null;          // { access_token, refresh_token, user_id }
  let profile = null;       // صف المستخدم في profiles
  let centerId = null;

  const emailOf = code => String(code).trim() + '@tahfeez.demo';
  const passOf = code => 'tf-' + String(code).trim() + '-demo';
  const norm = s => String(s || '').replace(/^(الشيخ|الأستاذة|الأستاذ)\s+/, '').trim().replace(/\s+/g, ' ');

  function readAuth() { try { return JSON.parse(localStorage.getItem(SESS) || 'null'); } catch (e) { return null; } }
  function writeAuth(v) { try { v ? localStorage.setItem(SESS, JSON.stringify(v)) : localStorage.removeItem(SESS); } catch (e) {} }

  async function call(path, opts = {}) {
    const headers = Object.assign({
      apikey: KEY,
      'Content-Type': 'application/json'
    }, opts.headers || {});
    if (auth && auth.access_token) headers.Authorization = 'Bearer ' + auth.access_token;
    let res;
    try {
      res = await fetch(URL + path, Object.assign({}, opts, { headers }));
    } catch (netErr) {
      window.__tfOffline = true;
      try { window.dispatchEvent(new Event('tf-offline')); } catch (e) {}
      throw netErr;
    }
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
    if (!res.ok) {
      const err = new Error((body && (body.message || body.msg || body.error_description)) || ('HTTP ' + res.status));
      err.status = res.status; err.body = body;
      throw err;
    }
    return body;
  }

  async function tokenRequest(grant, payload) {
    const res = await fetch(URL + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((body && (body.msg || body.error_description || body.message)) || 'sign-in failed');
      err.status = res.status; throw err;
    }
    return body;
  }

  function setAuth(t) {
    auth = {
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      user_id: (t.user && t.user.id) || null,
      expires_at: Date.now() + ((t.expires_in || 3600) * 1000)
    };
    writeAuth(auth);
  }

  async function refresh() {
    if (!auth || !auth.refresh_token) return false;
    try { setAuth(await tokenRequest('refresh_token', { refresh_token: auth.refresh_token })); return true; }
    catch (e) { auth = null; writeAuth(null); return false; }
  }

  async function me() {
    const rows = await call('/rest/v1/profiles?select=id,center_id,role,full_name,phone,code,active,must_change_password,password_changed_at&id=eq.' + auth.user_id);
    return rows && rows[0] ? rows[0] : null;
  }

  /* الواجهة تتكلم بأرقام صفوف teachers/students مش بأرقام الحساب */
  async function actorId(p) {
    if (!p) return null;
    if (p.role === 'teacher') {
      const rows = await call('/rest/v1/teachers?select=id&profile_id=eq.' + p.id + '&limit=1');
      return rows && rows[0] ? rows[0].id : p.id;
    }
    if (p.role === 'student') {
      const rows = await call('/rest/v1/students?select=id&profile_id=eq.' + p.id + '&limit=1');
      return rows && rows[0] ? rows[0].id : p.id;
    }
    return p.id;
  }

  async function signIn(code, password) {
    const t = await tokenRequest('password', { email: emailOf(code), password: String(password) });
    setAuth(t);
    const p = await me();
    if (!p) { auth = null; writeAuth(null); throw new Error('no profile'); }
    if (p.active === false) { auth = null; writeAuth(null); throw new Error('inactive'); }
    profile = p; centerId = p.center_id;
    return { role: p.role, id: await actorId(p), profile: p };
  }

  /* طلب انضمام من غير حساب — السيرفر بيتحقق من كود الطالب */
  async function publicJoin(p) {
    return await call('/rest/v1/rpc/tf_public_join', {
      method: 'POST',
      body: JSON.stringify({ p_name: p.name, p_guardian: p.guardian, p_phone: p.phone, p_student_code: p.code, p_note: p.note || '' })
    });
  }
  /* قبول طلب: بيعمل حساب ولي أمر ويربطه بالطالب ويرجع كلمة سر مؤقتة */
  async function approveRegistration(regId, code, days) {
    return await call('/rest/v1/rpc/tf_approve_registration', {
      method: 'POST', body: JSON.stringify({ p_reg: regId, p_student_code: code || null, p_days: days || null })
    });
  }
  async function rejectRegistration(regId, reason) {
    return await call('/rest/v1/rpc/tf_reject_registration', {
      method: 'POST', body: JSON.stringify({ p_reg: regId, p_reason: reason })
    });
  }
  /* الفلوس: المتأخرات وتقفيل الشهور والإيصالات */
  async function loadArrears(month) {
    return await call('/rest/v1/rpc/tf_arrears', { method: 'POST', body: JSON.stringify({ p_month: month || null }) });
  }
  async function loadMonthStatus() {
    return await call('/rest/v1/rpc/tf_month_status', { method: 'POST', body: '{}' });
  }
  async function closeMonth(month, note) {
    return await call('/rest/v1/rpc/tf_close_month', { method: 'POST', body: JSON.stringify({ p_month: month, p_note: note || null }) });
  }
  async function reopenMonth(month, reason) {
    return await call('/rest/v1/rpc/tf_reopen_month', { method: 'POST', body: JSON.stringify({ p_month: month, p_reason: reason }) });
  }
  /* التشغيل: نسخة احتياطية وفحص */
  async function opsStatus() {
    return await call('/rest/v1/rpc/tf_ops_status', { method: 'POST', body: '{}' });
  }
  async function publicBrand() {
    return await call('/rest/v1/rpc/tf_public_brand', { method: 'POST', body: '{}' });
  }
  async function sampleStatus() {
    return await call('/rest/v1/rpc/tf_sample_status', { method: 'POST', body: '{}' });
  }
  async function clearSample() {
    return await call('/rest/v1/rpc/tf_clear_sample_data', { method: 'POST', body: '{}' });
  }
  async function runBackup() {
    return await call('/rest/v1/rpc/tf_backup_snapshot', { method: 'POST', body: JSON.stringify({ p_source: 'manual' }) });
  }
  async function loadReceipt(paymentId) {
    return await call('/rest/v1/rpc/tf_receipt', { method: 'POST', body: JSON.stringify({ p_payment: paymentId }) });
  }
  async function loadRegistrations(status) {
    return await call('/rest/v1/rpc/tf_registrations', { method: 'POST', body: JSON.stringify({ p_status: status || 'pending' }) });
  }

  /* تغيير كلمة السر — التحقق من القديمة وتطبيق القواعد على السيرفر */
  async function changePassword(oldPassword, newPassword) {
    return await call('/rest/v1/rpc/tf_change_password', {
      method: 'POST', body: JSON.stringify({ p_old: String(oldPassword), p_new: String(newPassword) })
    });
  }

  /* الإدارة بتعمل كلمة سر مؤقتة لحساب تاني — بترجع الكلمة مرة واحدة */
  async function adminResetPassword(profileId) {
    return await call('/rest/v1/rpc/tf_admin_reset_password', {
      method: 'POST', body: JSON.stringify({ p_profile: profileId })
    });
  }

  async function restore() {
    auth = readAuth();
    if (!auth) return null;
    if (auth.expires_at && auth.expires_at < Date.now() + 30000) { if (!(await refresh())) return null; }
    try {
      const p = await me();
      if (!p) { auth = null; writeAuth(null); return null; }
      profile = p; centerId = p.center_id;
      return { role: p.role, id: await actorId(p), profile: p };
    } catch (e) {
      if (e.status === 401) { if (await refresh()) return restore(); }
      return null;
    }
  }

  async function signOut() {
    auth = null; profile = null; writeAuth(null);
  }

  /* ---------- قراءة كل البيانات وتحويلها لشكل الواجهة الحالية ---------- */
  async function get(path) {
    try { return await call('/rest/v1/' + path); }
    catch (e) { if (e.status === 401 && await refresh()) return await call('/rest/v1/' + path); throw e; }
  }

  async function loadAll() {
    const sel = {
      center: 'centers?select=id,name,phone,logo_url&limit=1',
      profiles: 'profiles?select=id,role,full_name,phone,code&order=code.asc',
      teachers: 'teachers?select=id,profile_id,full_name,phones,active&order=created_at.asc',
      students: 'students?select=id,profile_id,full_name,teacher_id,juz,surah_id,ayah,days,fee,student_phones,active&order=created_at.asc',
      guardians: 'guardians?select=id,profile_id,full_name,phones',
      sg: 'student_guardians?select=student_id,guardian_id,relation',
      attendance: 'attendance?select=student_id,date,status&order=date.desc',
      sessions: 'sessions?select=id,student_id,teacher_id,date,status,notes&order=date.desc',
      memo: 'memorization?select=id,session_id,student_id,surah_id,from_ayah,to_ayah,grade,mistakes,text,mode&order=created_at.asc',
      rev: 'revision?select=id,session_id,student_id,surah_id,from_ayah,to_ayah,grade,mistakes,text,mode&order=created_at.asc',
      homework: 'homework?select=id,student_id,teacher_id,body,assigned_on,status,carried_to,submission&order=assigned_on.desc',
      payments: 'payments?select=id,student_id,month,amount,paid_on,serial&order=month.desc',
      registrations: 'registrations?select=id,full_name,guardian_name,phones,student_phones,days,note,status,student_code,created_at&status=eq.pending&order=created_at.desc'
    };
    const keys = Object.keys(sel);
    const out = {};
    await Promise.all(keys.map(async k => { out[k] = await get(sel[k]); }));

    const profById = {};
    (out.profiles || []).forEach(p => { profById[p.id] = p; });
    const guardById = {};
    (out.guardians || []).forEach(g => { guardById[g.id] = g; });
    const guardianOfStudent = {};
    (out.sg || []).forEach(r => { if (!guardianOfStudent[r.student_id]) guardianOfStudent[r.student_id] = guardById[r.guardian_id]; });

    const c = (out.center && out.center[0]) || { name: '', phone: '' };

    const teachers = (out.teachers || []).map(t => {
      const p = t.profile_id ? profById[t.profile_id] : null;
      return { id: t.id, name: t.full_name, phone: (t.phones || [])[0] || '', phones: t.phones || [], code: p ? p.code : '' };
    });

    const admins = (out.profiles || []).filter(p => p.role === 'admin')
      .map(p => ({ id: p.id, name: p.full_name, phone: p.phone || '', phones: p.phone ? [p.phone] : [], code: p.code }));

    const students = (out.students || []).map(s => {
      const p = s.profile_id ? profById[s.profile_id] : null;
      const g = guardianOfStudent[s.id];
      return {
        id: s.id, profileId: s.profile_id || null, name: s.full_name, teacherId: s.teacher_id,
        juz: s.juz, surahId: s.surah_id, ayah: s.ayah,
        code: p ? p.code : '', days: s.days || [0, 2, 4], fee: Number(s.fee) || 0,
        guardian: g ? g.full_name : 'ولي الأمر',
        phone: g && g.phones && g.phones[0] ? g.phones[0] : '',
        guardianPhones: g ? (g.phones || []) : [],
        studentPhone: (s.student_phones || [])[0] || '',
        studentPhones: s.student_phones || []
      };
    });

    const recOf = {};
    const pushRec = (r, kind) => {
      const sn = (typeof SURAH_NAME === 'function') ? SURAH_NAME : (window.SURAH_NAME || null);
      const text = r.text || (sn && r.surah_id ? sn(r.surah_id) + ' من ' + r.from_ayah + ' إلى ' + r.to_ayah : '');
      (recOf[r.session_id] = recOf[r.session_id] || []).push({
        text, mode: r.mode || 'rating',
        grade: r.grade || 'ممتاز', mistakes: r.mistakes || 0, _id: r.id, _kind: kind
      });
    };
    (out.memo || []).forEach(r => pushRec(r, 'memorization'));
    (out.rev || []).forEach(r => pushRec(r, 'revision'));

    const sessions = (out.sessions || []).map(s => ({
      id: s.id, date: s.date, studentId: s.student_id, teacherId: s.teacher_id,
      status: s.status, notes: s.notes || '', recitations: recOf[s.id] || []
    }));

    const homework = (out.homework || []).map(h => ({
      id: h.id, studentId: h.student_id, teacherId: h.teacher_id, text: h.body || '',
      date: h.assigned_on, status: h.status, carriedTo: h.carried_to, submission: h.submission || null
    }));

    const payments = (out.payments || []).map(p => ({
      id: p.id, studentId: p.student_id, month: p.month, amount: Number(p.amount) || 0, date: p.paid_on, serial: p.serial
    }));

    const requests = (out.registrations || []).map(r => ({
      id: r.id, name: r.full_name, guardian: r.guardian_name || 'ولي الأمر',
      phone: (r.phones || [])[0] || '', phones: r.phones || [],
      studentPhones: r.student_phones || [], days: r.days || [0, 2, 4],
      date: String(r.created_at || '').slice(0, 10), note: r.note || '', code: r.student_code || ''
    }));

    /* أولياء الأمور: بروفايل بدور parent + صف guardians + ربطه بالطلاب */
    const guardByProfile = {};
    (out.guardians || []).forEach(g => { if (g.profile_id) guardByProfile[g.profile_id] = g; });
    const kidsOfGuard = {};
    (out.sg || []).forEach(r => { (kidsOfGuard[r.guardian_id] = kidsOfGuard[r.guardian_id] || []).push(r.student_id); });
    /* كل ولي أمر: صف guardians، ولو ليه حساب دخول بنجيب الكود من البروفايل */
    const profOfGuardian = {};
    (out.guardians || []).forEach(g => { if (g.profile_id && profById[g.profile_id]) profOfGuardian[g.id] = profById[g.profile_id]; });
    const parents = (out.guardians || []).map(g => {
      const p = profOfGuardian[g.id] || null;
      const phones = (Array.isArray(g.phones) && g.phones.length) ? g.phones : (p && p.phone ? [p.phone] : []);
      return {
        id: g.id, guardianId: g.id, profileId: p ? p.id : null,
        name: g.full_name, code: p ? p.code : '',
        phone: phones[0] || '', phones,
        hasLogin: !!p,
        studentIds: kidsOfGuard[g.id] || []
      };
    });
    /* بروفايل ولي أمر من غير صف guardians (حالة نادرة) */
    (out.profiles || []).filter(p => p.role === 'parent' && !(out.guardians || []).some(g => g.profile_id === p.id))
      .forEach(p => parents.push({
        id: p.id, guardianId: null, profileId: p.id, name: p.full_name, code: p.code,
        phone: p.phone || '', phones: p.phone ? [p.phone] : [], hasLogin: true, studentIds: []
      }));

    const maxCode = arr => arr.reduce((m, x) => Math.max(m, parseInt(x.code, 10) || 0), 0);
    return {
      center: { name: c.name, photo: c.logo_url || null, phone: c.phone || '' },
      admins, teachers, students, parents, attendance: (out.attendance || []).map(a => ({ studentId: a.student_id, date: a.date, status: a.status })),
      sessions, homework, payments, requests,
      seq: { admin: Math.max(1000, maxCode(admins)), teacher: Math.max(2100, maxCode(teachers)), student: Math.max(3100, maxCode(students)), parent: Math.max(4000, maxCode(parents)) },
      _ids: {
        attendance: {}, sessions: {}, homework: {}, payments: {},
        students: {}, teachers: {}, admins: {}, requests: {}
      }
    };
  }

  /* ---------- كتابة الفروق ---------- */
  const isUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
  const key = (a, b) => String(a) + '|' + String(b);

  async function upsert(table, rows, onConflict) {
    if (!rows.length) return;
    const q = '/rest/v1/' + table + (onConflict ? '?on_conflict=' + onConflict : '');
    await call(q, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(rows) });
  }
  async function patch(table, filter, body) {
    await call('/rest/v1/' + table + '?' + filter, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body) });
  }
  async function del(table, filter) {
    await call('/rest/v1/' + table + '?' + filter, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  }

  /* الحذف بس للحاجات اللي المستخدم داس عليها حذف بنفسه.
     أي صف ناقص في نسخة قديمة محفوظة في التاب مابنلمسوش. */
  function tfMayDelete(table, key) {
    const set = window.TF_DEL && window.TF_DEL[table];
    return !!(set && set.has(String(key)));
  }
  function diff(prev, next, idOf, table) {
    const p = new Map((prev || []).map(x => [idOf(x), x]));
    const n = new Map((next || []).map(x => [idOf(x), x]));
    const added = [], changed = [], removed = [];
    n.forEach((v, k) => { const old = p.get(k); if (!old) added.push(v); else if (JSON.stringify(old) !== JSON.stringify(v)) changed.push({ old, cur: v }); });
    p.forEach((v, k) => { if (!n.has(k) && tfMayDelete(table, k)) removed.push(v); });
    return { added, changed, removed };
  }

  async function sync(prev, next) {
    if (!auth) return;
    const remap = {};   // old student id -> new uuid

    /* الطلاب */
    {
      const d = diff(prev.students, next.students, s => s.id, 'students');
      for (const s of d.added) {
        const profId = await call('/rest/v1/rpc/tf_create_account', {
          method: 'POST', body: JSON.stringify({ p_role: 'student', p_name: s.name, p_phone: s.studentPhone || null, p_code: String(s.code) })
        });
        const rows = await call('/rest/v1/students', {
          method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify([{
            center_id: centerId, profile_id: profId, full_name: s.name, teacher_id: isUuid(s.teacherId) ? s.teacherId : null,
            juz: s.juz || null, surah_id: s.surahId || null, ayah: s.ayah || null,
            days: s.days || [0, 2, 4], fee: s.fee || 0, student_phones: s.studentPhones || []
          }])
        });
        const newId = rows[0].id;
        remap[s.id] = newId; s.id = newId;
        await saveGuardian(newId, s);
      }
      for (const { old, cur } of d.changed) {
        if (!isUuid(cur.id)) continue;
        await patch('students', 'id=eq.' + cur.id, {
          full_name: cur.name, teacher_id: isUuid(cur.teacherId) ? cur.teacherId : null,
          juz: cur.juz || null, surah_id: cur.surahId || null, ayah: cur.ayah || null,
          days: cur.days || [0, 2, 4], fee: cur.fee || 0, student_phones: cur.studentPhones || []
        });
        if (JSON.stringify(old.guardianPhones) !== JSON.stringify(cur.guardianPhones) || old.guardian !== cur.guardian) await saveGuardian(cur.id, cur);
      }
      for (const s of d.removed) {
        if (!isUuid(s.id)) continue;
        let gone = false;
        if (isUuid(s.profileId)) {
          gone = await call('/rest/v1/rpc/tf_delete_account', { method: 'POST', body: JSON.stringify({ p_profile: s.profileId }) })
            .then(() => true).catch(() => false);
        }
        if (!gone) {
          /* مفيش حساب دخول للطالب — امسح صف الطالب وروابطه بنفسه */
          await del('student_guardians', 'student_id=eq.' + s.id).catch(() => {});
          await del('enrollments', 'student_id=eq.' + s.id).catch(() => {});
          await del('students', 'id=eq.' + s.id).catch(() => {});
        }
      }
    }

    /* أولياء الأمور: الاسم والأرقام بس — الربط بالطلاب بيتظبط من صفحة الطالب */
    {
      const d = diff(prev.parents || [], next.parents || [], p => p.id, 'parents');
      for (const { cur } of d.changed) {
        const pid = cur.profileId || cur.id;
        if (!isUuid(pid)) continue;
        await patch('profiles', 'id=eq.' + pid, { full_name: cur.name, phone: (cur.phones || [])[0] || null });
        if (cur.guardianId && isUuid(cur.guardianId)) {
          await patch('guardians', 'id=eq.' + cur.guardianId, { full_name: cur.name, phones: cur.phones || [] });
        }
      }
    }

    /* المدرسون */
    {
      const d = diff(prev.teachers, next.teachers, t => t.id, 'teachers');
      for (const t of d.added) {
        const profId = await call('/rest/v1/rpc/tf_create_account', {
          method: 'POST', body: JSON.stringify({ p_role: 'teacher', p_name: t.name, p_phone: (t.phones || [])[0] || null, p_code: String(t.code) })
        });
        const rows = await call('/rest/v1/teachers', {
          method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify([{ center_id: centerId, profile_id: profId, full_name: t.name, phones: t.phones || [] }])
        });
        t.id = rows[0].id;
      }
      for (const { cur } of d.changed) if (isUuid(cur.id)) await patch('teachers', 'id=eq.' + cur.id, { full_name: cur.name, phones: cur.phones || [] });
    }

    /* الإداريون */
    {
      const d = diff(prev.admins, next.admins, a => a.id, 'admins');
      for (const a of d.added) {
        await call('/rest/v1/rpc/tf_create_account', { method: 'POST', body: JSON.stringify({ p_role: 'admin', p_name: a.name, p_phone: (a.phones || [])[0] || null, p_code: String(a.code) }) });
        a.id = a.code;
      }
      for (const { cur } of d.changed) if (isUuid(cur.id)) await patch('profiles', 'id=eq.' + cur.id, { full_name: cur.name, phone: (cur.phones || [])[0] || null });
    }

    /* الحضور */
    {
      const idOf = a => key(a.studentId, a.date);
      const d = diff(prev.attendance, next.attendance, idOf, 'attendance');
      for (const a of d.added.concat(d.changed.map(c => c.cur))) {
        const sid = remap[a.studentId] || a.studentId;
        if (!isUuid(sid)) continue;
        await upsert('attendance', [{ center_id: centerId, student_id: sid, date: a.date, status: a.status, recorded_by: profile.id }], 'student_id,date');
      }
      for (const a of d.removed) {
        const sid = remap[a.studentId] || a.studentId;
        if (!isUuid(sid)) continue;
        await del('attendance', 'student_id=eq.' + sid + '&date=eq.' + a.date);
      }
    }

    /* الحصص + التسميع والمراجعة */
    {
      const idOf = s => key(s.studentId, s.date);
      const d = diff(prev.sessions, next.sessions, idOf, 'sessions');
      const touched = d.added.concat(d.changed.map(c => c.cur));
      for (const s of touched) {
        const sid = remap[s.studentId] || s.studentId;
        if (!isUuid(sid)) continue;
        const rows = await call('/rest/v1/sessions?on_conflict=student_id,date', {
          method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify([{
            center_id: centerId, student_id: sid,
            teacher_id: isUuid(s.teacherId) ? s.teacherId : null,
            date: s.date, status: s.status || null, notes: s.notes || null
          }])
        });
        const sessionId = rows[0].id;
        await del('memorization', 'session_id=eq.' + sessionId);
        await del('revision', 'session_id=eq.' + sessionId);
        const recs = s.recitations || [];
        if (recs.length) {
          await call('/rest/v1/memorization', {
            method: 'POST', headers: { Prefer: 'return=minimal' },
            body: JSON.stringify(recs.map(r => ({
              center_id: centerId, session_id: sessionId, student_id: sid,
              grade: r.grade || null, mistakes: r.mistakes || 0, text: r.text || null,
              mode: r.mode || 'rating', surah_id: null, from_ayah: null, to_ayah: null
            })))
          });
        }
      }
      for (const s of d.removed) {
        const sid = remap[s.studentId] || s.studentId;
        if (!isUuid(sid)) continue;
        await del('sessions', 'student_id=eq.' + sid + '&date=eq.' + s.date);
      }
    }

    /* الواجب */
    {
      const idOf = h => h.id;
      const d = diff(prev.homework, next.homework, idOf, 'homework');
      for (const h of d.added) {
        const sid = remap[h.studentId] || h.studentId;
        if (!isUuid(sid)) continue;
        const rows = await call('/rest/v1/homework', {
          method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify([{
            center_id: centerId, student_id: sid,
            teacher_id: isUuid(h.teacherId) ? h.teacherId : null,
            body: h.text || '', assigned_on: h.date, status: h.status || 'open',
            carried_to: h.carriedTo || null, submission: h.submission || null
          }])
        });
        h.id = rows[0].id;
      }
      for (const { cur } of d.changed) {
        if (!isUuid(cur.id)) continue;
        await patch('homework', 'id=eq.' + cur.id, {
          body: cur.text || '', status: cur.status || 'open',
          carried_to: cur.carriedTo || null, submission: cur.submission || null
        });
      }
      for (const h of d.removed) if (isUuid(h.id)) await del('homework', 'id=eq.' + h.id);
    }

    /* المدفوعات */
    {
      const idOf = p => key(p.studentId, p.month);
      const d = diff(prev.payments, next.payments, idOf, 'payments');
      for (const p of d.added.concat(d.changed.map(c => c.cur))) {
        const sid = remap[p.studentId] || p.studentId;
        if (!isUuid(sid)) continue;
        await upsert('payments', [{
          center_id: centerId, student_id: sid, month: p.month,
          amount: p.amount || 0, paid_on: p.date || new Date().toISOString().slice(0, 10), recorded_by: profile.id
        }], 'student_id,month');
      }
      for (const p of d.removed) {
        const sid = remap[p.studentId] || p.studentId;
        if (!isUuid(sid)) continue;
        await del('payments', 'student_id=eq.' + sid + '&month=eq.' + p.month);
      }
    }

    /* الطلبات */
    {
      const d = diff(prev.requests, next.requests, r => r.id, 'requests');
      for (const r of d.added) {
        if (isUuid(r.id)) continue;
        const rows = await call('/rest/v1/registrations', {
          method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify([{
            center_id: centerId, full_name: r.name, guardian_name: r.guardian,
            phones: r.phones || [], student_phones: r.studentPhones || [],
            days: r.days || [0, 2, 4], note: r.note || null, status: 'pending'
          }])
        });
        r.id = rows[0].id;
      }
      for (const r of d.removed) if (isUuid(r.id)) await patch('registrations', 'id=eq.' + r.id, { status: 'approved' });
    }

    /* بيانات المركز */
    if (prev.center && JSON.stringify(prev.center) !== JSON.stringify(next.center)) {
      await patch('centers', 'id=eq.' + centerId, {
        name: next.center.name, phone: next.center.phone || null, logo_url: next.center.photo || null
      });
    }
  }

  async function saveGuardian(studentId, s) {
    const phones = s.guardianPhones || [];
    const name = s.guardian || 'ولي الأمر';
    const rows = await call('/rest/v1/guardians?on_conflict=id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify([{ id: (isUuid(s._guardianId) ? s._guardianId : crypto.randomUUID()), center_id: centerId, full_name: name, phones }])
    });
    s._guardianId = rows[0].id;
    await call('/rest/v1/student_guardians?on_conflict=student_id,guardian_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([{ student_id: studentId, guardian_id: rows[0].id, relation: 'الأب' }])
    });
  }

  /* سجل التغييرات — للإداري فقط (RLS تمنع غيره) */
  async function loadAudit(params) {
    const p = params || {};
    const q = ['select=id,at,actor_id,actor_name,actor_role,table_name,action,row_id,label,changes,snapshot',
      'order=at.desc', 'limit=' + (p.limit || 200)];
    if (p.from) q.push('at=gte.' + p.from + 'T00:00:00');
    if (p.to) q.push('at=lte.' + p.to + 'T23:59:59.999');
    if (p.actor) q.push('actor_name=eq.' + encodeURIComponent(p.actor));
    if (p.table) q.push('table_name=eq.' + p.table);
    return await call('/rest/v1/audit_log?' + q.join('&'));
  }

  return {
    url: URL, key: KEY,
    signIn, signOut, restore, loadAll, sync, loadAudit, changePassword, adminResetPassword,
    publicJoin, approveRegistration, rejectRegistration, loadRegistrations,
    loadArrears, loadMonthStatus, closeMonth, reopenMonth, loadReceipt, opsStatus, runBackup, sampleStatus, clearSample, publicBrand,
    get profile() { return profile; },
    get centerId() { return centerId; },
    isOn: () => !!auth
  };
})();
