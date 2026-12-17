import { SLOTS, currentWindow, slotLabel, sessionStartMs, addDays } from './schedule.js';
import { emailOn, sendOnce, sendBookingEmail, sendReminders, sampleEmail, EMAIL_KINDS } from './email.js';
import { owners, verifyGoogleCredential, makeSession, sessionCookie, clearCookie, readSession, isApproved, TEAM_SESSION_MS, FAMILY_SESSION_MS } from './auth.js';

const GRADES = ['K', '1', '2', '3', '4', '5', '6', '7', '8'];
const SUBJECTS = ['Math', 'Science', 'Technology', 'Engineering', 'Homework help'];
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
const fail = (status, error, details) => json({ error, ...(details ? { details } : {}) }, status);

function nowMs(request, env) {
  // Local testing only: ?now=ISO lets you preview open/closed states. Ignored in production.
  if (env.DEV_TIME_TRAVEL === 'true') {
    const q = new URL(request.url).searchParams.get('now') || request.headers.get('x-test-now');
    if (q && !Number.isNaN(Date.parse(q))) return Date.parse(q);
  }
  return Date.now();
}

const tz = (env) => env.TIMEZONE || 'America/New_York';

async function getCapacity(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'capacity'").first();
  const n = parseInt(row?.value ?? env.DEFAULT_CAPACITY ?? '4', 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

const maxBlocks = (env) => Math.max(1, parseInt(env.MAX_BLOCKS_PER_STUDENT || '4', 10) || 4);

async function slotCounts(env, date) {
  const { results } = await env.DB.prepare(
    'SELECT slot, COUNT(*) AS n FROM booking_slots WHERE session_date = ? GROUP BY slot',
  ).bind(date).all();
  return Object.fromEntries(results.map((r) => [r.slot, r.n]));
}

async function sessionInfo(request, env) {
  const now = nowMs(request, env);
  const w = currentWindow(now, tz(env));
  const [capacity, counts, closure] = await Promise.all([
    getCapacity(env),
    slotCounts(env, w.sessionDate),
    env.DB.prepare('SELECT reason FROM closures WHERE session_date = ?').bind(w.sessionDate).first(),
  ]);
  const slots = SLOTS.map((time) => {
    const booked = counts[time] || 0;
    return { time, ...slotLabel(time), booked, remaining: Math.max(0, capacity - booked) };
  });
  const totalRemaining = slots.reduce((a, s) => a + s.remaining, 0);
  return {
    now,
    timeZone: tz(env),
    sessionDate: w.sessionDate,
    startsAt: w.startsAt,
    endsAt: w.endsAt,
    closesAt: w.closesAt,
    nextOpensAt: w.nextOpensAt,
    nextSessionDate: w.nextSessionDate,
    cancelled: Boolean(closure),
    cancelReason: closure?.reason || null,
    open: w.open && !closure,
    capacity,
    maxBlocks: maxBlocks(env),
    slots,
    totalRemaining,
    full: totalRemaining === 0,
  };
}

const firstName = (n) => { const f = String(n).split(' ')[0].replace(/[^\p{L}\p{M}'’-]/gu, ''); return f.charAt(0).toUpperCase() + f.slice(1); };
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const cleanMultiline = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');

function token(bytes = 24) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createBooking(request, env, ctx) {
  const account = await readSession(request, env); // signed in: save the booking to their account
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Please send the form again.');
  }
  // Honeypot: real visitors never fill this in.
  if (body.website) return json({ ok: true, id: 'ignored' }, 201);

  const info = await sessionInfo(request, env);
  if (info.cancelled) return fail(409, `There’s no tutoring this Saturday${info.cancelReason ? ` (${info.cancelReason})` : ''}.`);
  if (!info.open) return fail(409, 'Sign-ups for this Saturday have closed. Sign-ups for next week open when this Saturday’s session starts.');
  if (body.sessionDate && body.sessionDate !== info.sessionDate) {
    return fail(409, 'The sign-up week changed while you were filling this in. Please check your times and try again.');
  }

  const data = {
    parentName: clean(body.parentName, 100),
    parentEmail: clean(body.parentEmail, 254).toLowerCase(),
    parentPhone: clean(body.parentPhone, 30),
    childName: clean(body.childName, 100),
    grade: clean(body.grade, 2).toUpperCase(),
    subject: clean(body.subject, 30),
    topic: clean(body.topic, 200),
    school: clean(body.school, 120),
    notes: cleanMultiline(body.notes, 1000),
    firstTime: body.firstTime === true,
    photoOk: body.photoOk === true,
  };
  const slots = Array.isArray(body.slots) ? [...new Set(body.slots.filter((s) => typeof s === 'string'))].sort() : [];

  const errors = {};
  if (data.parentName.length < 2) errors.parentName = 'Please enter the parent or guardian’s full name.';
  if (data.childName.length < 2) errors.childName = 'Please enter your child’s full name.';
  if (!EMAIL_RE.test(data.parentEmail)) errors.parentEmail = 'Please enter a valid email address.';
  if (data.parentPhone && !/^[+()\d\s.-]{7,30}$/.test(data.parentPhone)) errors.parentPhone = 'Please enter a valid phone number, or leave it blank.';
  if (!GRADES.includes(data.grade)) errors.grade = 'Please choose a grade.';
  if (!SUBJECTS.includes(data.subject)) errors.subject = 'Please choose a subject.';
  if (body.confirm !== true) errors.confirm = 'Please confirm you’re the student’s parent or guardian.';
  if (!slots.length) errors.slots = 'Pick at least one 30-minute block.';
  else if (slots.some((s) => !SLOTS.includes(s))) errors.slots = 'One of those times isn’t available.';
  else if (slots.length > info.maxBlocks) errors.slots = `You can book up to ${info.maxBlocks} blocks per student.`;
  if (Object.keys(errors).length) return fail(422, 'Please check the highlighted fields.', errors);

  // Same child, same Saturday: don't double-book a block.
  const existing = await env.DB.prepare(
    `SELECT bs.slot FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id
     WHERE b.session_date = ? AND b.status = 'confirmed' AND lower(b.child_name) = lower(?) AND b.parent_email = ?`,
  ).bind(info.sessionDate, data.childName, data.parentEmail).all();
  const already = new Set(existing.results.map((r) => r.slot));
  const overlap = slots.filter((s) => already.has(s));
  if (overlap.length) {
    return fail(409, `${firstName(data.childName)} is already booked at ${overlap.map((s) => slotLabel(s).start).join(', ')} this Saturday.`, { slots: overlap });
  }
  if (already.size + slots.length > info.maxBlocks) {
    return fail(409, `Each student can have up to ${info.maxBlocks} blocks per Saturday. ${firstName(data.childName)} already has ${already.size}.`);
  }

  const id = crypto.randomUUID();
  const cancelToken = token();
  const createdAt = new Date().toISOString();
  const capacity = info.capacity;
  const stmts = [
    env.DB.prepare(
      `INSERT INTO bookings (id, session_date, parent_name, parent_email, parent_phone, child_name, grade, subject, topic, school, first_time, photo_ok, notes, cancel_token, created_at, account_email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, info.sessionDate, data.parentName, data.parentEmail, data.parentPhone || null, data.childName, data.grade, data.subject,
      data.topic || null, data.school || null, data.firstTime ? 1 : 0, data.photoOk ? 1 : 0, data.notes || null, cancelToken, createdAt, account?.email || null),
    // Each block is claimed only if it still has room, this child isn't already in it, and the child
    // stays within the per-Saturday limit. D1 runs a batch as one transaction, so these checks are atomic.
    ...slots.map((slot) => env.DB.prepare(
      `INSERT INTO booking_slots (booking_id, session_date, slot)
       SELECT ?1, ?2, ?3
       WHERE (SELECT COUNT(*) FROM booking_slots WHERE session_date = ?2 AND slot = ?3) < ?4
         AND NOT EXISTS (SELECT 1 FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id
               WHERE bs.session_date = ?2 AND bs.slot = ?3 AND b.id <> ?1 AND b.status = 'confirmed'
                 AND lower(b.child_name) = lower(?5) AND b.parent_email = ?6)
         AND (SELECT COUNT(*) FROM booking_slots bs JOIN bookings b ON b.id = bs.booking_id
               WHERE bs.session_date = ?2 AND b.status = 'confirmed'
                 AND lower(b.child_name) = lower(?5) AND b.parent_email = ?6) < ?7`,
    ).bind(id, info.sessionDate, slot, capacity, data.childName, data.parentEmail, info.maxBlocks)),
    // All-or-nothing: if any block wasn't claimed, undo the booking inside the same transaction.
    env.DB.prepare('DELETE FROM bookings WHERE id = ?1 AND (SELECT COUNT(*) FROM booking_slots WHERE booking_id = ?1) < ?2').bind(id, slots.length),
    env.DB.prepare('DELETE FROM booking_slots WHERE booking_id = ?1 AND NOT EXISTS (SELECT 1 FROM bookings WHERE id = ?1)').bind(id),
  ];
  const results = await env.DB.batch(stmts);
  const full = slots.filter((_, i) => !results[i + 1].meta.changes);
  if (full.length) {
    return fail(409, `Sorry, ${full.map((s) => slotLabel(s).start).join(', ')} just filled up. Please choose another time.`, { slots: full });
  }

  ctx?.waitUntil(sendBookingEmail(env, id, 'confirmation').catch((e) => console.error(e)));
  return json({
    ok: true,
    id,
    cancelToken,
    sessionDate: info.sessionDate,
    startsAt: info.startsAt,
    childName: data.childName,
    parentEmail: data.parentEmail,
    subject: data.subject,
    slots: slots.map((time) => ({ time, ...slotLabel(time) })),
  }, 201);
}

async function getBookingByToken(env, t) {
  if (!t || t.length < 20) return null;
  const b = await env.DB.prepare('SELECT * FROM bookings WHERE cancel_token = ?').bind(t).first();
  if (!b) return null;
  const { results } = await env.DB.prepare('SELECT slot FROM booking_slots WHERE booking_id = ? ORDER BY slot').bind(b.id).all();
  return { b, slots: results.map((r) => r.slot) };
}

function publicBooking(b, slots, env, now) {
  const startsAt = sessionStartMs(b.session_date, tz(env));
  return {
    sessionDate: b.session_date,
    startsAt,
    status: b.status,
    childName: b.child_name,
    parentName: b.parent_name,
    parentEmail: b.parent_email,
    grade: b.grade,
    subject: b.subject,
    topic: b.topic,
    slots: slots.map((time) => ({ time, ...slotLabel(time) })),
    canCancel: b.status === 'confirmed' && now < startsAt,
  };
}

// ---------- calendar ----------
const BLOCK_MS = 30 * 60 * 1000;
const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// RFC 5545: lines longer than 75 octets are folded onto continuation lines that start with a space.
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = []; let cur = '', n = 0;
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length;
    if (n + len > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
    cur += ch; n += len;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const icsText = (v) => String(v || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

/** Merge booked 30-minute blocks into continuous [startMs, endMs] ranges. */
function blockRanges(startsAt, slots) {
  const idx = slots.map((t) => SLOTS.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b);
  const out = [];
  for (const i of idx) {
    const last = out[out.length - 1];
    if (last && i === last.end) last.end = i + 1; else out.push({ start: i, end: i + 1 });
  }
  return out.map((r) => [startsAt + r.start * BLOCK_MS, startsAt + r.end * BLOCK_MS]);
}

function bookingIcs(b, slots, env, origin) {
  const startsAt = sessionStartMs(b.session_date, tz(env));
  const manage = `${origin}/booking?t=${b.cancel_token}`;
  const events = blockRanges(startsAt, slots).map(([a, z], i) => [
    'BEGIN:VEVENT',
    `UID:${b.id}-${i}@sparktutoring.org`,
    `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(a)}`,
    `DTEND:${icsDate(z)}`,
    `SUMMARY:${icsText(`Spark Tutoring: ${b.child_name} (${b.subject})`)}`,
    'LOCATION:Central Branch Library\\, 10375 Little Patuxent Pkwy\\, Columbia\\, MD 21044',
    `DESCRIPTION:${icsText(`Free STEM tutoring. Bring homework or questions.\nView or cancel: ${manage}`)}`,
    `URL:${manage}`,
    // one reminder per booking, on its first block
    ...(i === 0 ? ['BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Spark Tutoring today', 'END:VALARM'] : []),
    'END:VEVENT',
  ].map(fold).join('\r\n'));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spark Tutoring//Booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...events, 'END:VCALENDAR', ''].join('\r\n');
}

// ---------- cancel by parent name ----------
// Case, spacing, curly vs straight apostrophes and accents don't matter when matching names.
const normName = (v) => clean(v, 120).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019\u02bc`]/g, "'").toLowerCase();

async function cancelByName(request, env, ctx) {
  let body;
  try { body = await request.json(); } catch { return fail(400, 'Please enter your full name.'); }
  const name = normName(body?.parentName);
  if (name.length < 2) return fail(400, 'Please enter your full name.');
  const now = nowMs(request, env);
  const w = currentWindow(now, tz(env));
  // currentWindow() moves on to next week once a session starts, so check for one running today.
  const prevStart = sessionStartMs(addDays(w.sessionDate, -7), tz(env));
  if (now >= prevStart && now < prevStart + 4 * 3600 * 1000) {
    return fail(409, 'Today’s session has already started, so it can’t be cancelled online. Please email Fctofigh@gmail.com.');
  }
  const { results } = await env.DB.prepare(
    "SELECT id, parent_name FROM bookings WHERE session_date = ? AND status = 'confirmed'",
  ).bind(w.sessionDate).all();
  const ids = results.filter((r) => normName(r.parent_name) === name).map((r) => r.id);
  if (!ids.length) return fail(404, 'We couldn’t find a booking under that name for this Saturday. Check the spelling and use the same name you booked with.');
  const at = new Date().toISOString();
  await env.DB.batch(ids.flatMap((id) => [
    env.DB.prepare('DELETE FROM booking_slots WHERE booking_id = ?').bind(id),
    env.DB.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = 'parent-name' WHERE id = ?").bind(at, id),
  ]));
  for (const id of ids) ctx?.waitUntil(sendBookingEmail(env, id, 'cancelled').catch((e) => console.error(e)));
  return json({ ok: true, cancelled: ids.length, sessionDate: w.sessionDate });
}

// ---------- team sign-in ----------
const ipKey = (request) => request.headers.get('cf-connecting-ip') || 'local';

async function logActivity(env, actor, action, detail) {
  try {
    await env.DB.prepare('INSERT INTO activity (at, actor, action, detail) VALUES (?, ?, ?, ?)')
      .bind(new Date().toISOString(), actor, action, detail ? String(detail).slice(0, 300) : null).run();
  } catch (err) { console.error('activity log', err); }
}

async function startSession(env, who, how) {
  // Anyone can sign in (families use it to keep their bookings). Only the team gets the dashboard.
  const team = await isApproved(env, who.email);
  const ttl = team ? TEAM_SESSION_MS : FAMILY_SESSION_MS;
  if (team) {
    await env.DB.prepare(
      `INSERT INTO admins (email, name, added_by, added_at, last_sign_in) VALUES (?1, ?2, 'owner list', ?3, ?3)
       ON CONFLICT(email) DO UPDATE SET last_sign_in = ?3, name = COALESCE(NULLIF(?2, ''), name)`,
    ).bind(who.email, who.name || null, new Date().toISOString()).run();
    await logActivity(env, who.email, 'sign-in', `Signed in with ${how}`);
  }
  const profile = await getProfile(env, who.email);
  return json({ ok: true, team, email: who.email, name: profile?.fullName || who.name, picture: who.picture, needsName: !profile }, 200, { 'set-cookie': sessionCookie(await makeSession(env, who, ttl), ttl) });
}

// ---------- saved profile (families) ----------
async function getProfile(env, email) {
  const p = await env.DB.prepare('SELECT full_name, phone, children, photo_ok FROM profiles WHERE email = ?').bind(email).first();
  if (!p) return null;
  let children = [];
  try { children = JSON.parse(p.children) || []; } catch { /* ignore */ }
  return { fullName: p.full_name, phone: p.phone || '', children, photoOk: p.photo_ok === null ? null : Boolean(p.photo_ok) };
}

function cleanProfile(body) {
  const errors = {};
  const fullName = clean(body.fullName, 100);
  const phone = clean(body.phone, 30);
  if (fullName.length < 2 || !/\S\s+\S/.test(fullName)) errors.fullName = 'Please enter your first and last name.';
  if (phone && !/^[+()\d\s.-]{7,30}$/.test(phone)) errors.phone = 'Please enter a valid phone number, or leave it blank.';
  const kids = Array.isArray(body.children) ? body.children.slice(0, 8) : [];
  const children = [];
  kids.forEach((k, i) => {
    const name = clean(k?.name, 100);
    const grade = clean(k?.grade, 2);
    const school = clean(k?.school, 120);
    if (!name && !school) return; // empty row
    if (name.length < 2) errors[`child${i}`] = 'Please enter the student’s full name.';
    else if (grade && !GRADES.includes(grade)) errors[`child${i}`] = 'Please choose a grade.';
    children.push({ name, grade: GRADES.includes(grade) ? grade : '', school });
  });
  const photoOk = body.photoOk === true ? 1 : body.photoOk === false ? 0 : null;
  return { errors, fullName, phone, children, photoOk };
}

async function accountBookings(env, email) {
  const { results } = await env.DB.prepare(
    `SELECT b.id, b.session_date, b.child_name, b.grade, b.subject, b.topic, b.status, b.cancel_token,
            (SELECT group_concat(slot) FROM (SELECT slot FROM booking_slots s WHERE s.booking_id = b.id ORDER BY slot)) AS slots
       FROM bookings b WHERE b.account_email = ?1 OR lower(b.parent_email) = ?1
      ORDER BY b.session_date DESC, b.created_at DESC LIMIT 60`,
  ).bind(email).all();
  return results.map((r) => ({
    childName: r.child_name, grade: r.grade, subject: r.subject, topic: r.topic, sessionDate: r.session_date,
    status: r.status, token: r.cancel_token, slots: r.slots ? r.slots.split(',') : [],
  }));
}

async function handleAuth(request, env, url) {
  const path = url.pathname.replace(/^\/api\/auth/, '');
  if (path === '/config' && request.method === 'GET') {
    return json({ clientId: env.GOOGLE_CLIENT_ID || null, devLogin: env.DEV_LOGIN === 'true', ready: Boolean(env.SESSION_SECRET && owners(env).length) });
  }
  if (path === '/logout' && request.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
  // Lets every page's header show the dashboard tab and profile icon for signed-in team members.
  if (path === '/status' && request.method === 'GET') {
    const who = await readSession(request, env);
    if (!who) return json({ signedIn: false });
    const profile = await getProfile(env, who.email);
    return json({ signedIn: true, team: await isApproved(env, who.email), email: who.email, name: profile?.fullName || who.name || null,
      picture: who.picture || null, needsName: !profile, profile });
  }
  if (path === '/profile') {
    const who = await readSession(request, env);
    if (!who) return fail(401, 'Please sign in.');
    if (request.method === 'GET') return json({ profile: await getProfile(env, who.email), googleName: who.name || '' });
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM profiles WHERE email = ?').bind(who.email).run();
      return json({ ok: true });
    }
    if (request.method === 'POST') {
      if (env.BOOKING_LIMITER) {
        const { success } = await env.BOOKING_LIMITER.limit({ key: ipKey(request) });
        if (!success) return fail(429, 'Too many tries in a row. Please wait a minute and try again.');
      }
      const body = await request.json().catch(() => ({}));
      const p = cleanProfile(body);
      if (Object.keys(p.errors).length) return fail(422, 'Please check the highlighted fields.', p.errors);
      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO profiles (email, full_name, phone, children, photo_ok, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
         ON CONFLICT(email) DO UPDATE SET full_name = ?2, phone = ?3, children = ?4, photo_ok = ?5, updated_at = ?6`,
      ).bind(who.email, p.fullName, p.phone || null, JSON.stringify(p.children), p.photoOk, now).run();
      return json({ ok: true, profile: await getProfile(env, who.email) });
    }
    return fail(405, 'Method not allowed');
  }
  if (path === '/bookings' && request.method === 'GET') {
    const who = await readSession(request, env);
    if (!who) return fail(401, 'Please sign in.');
    if (env.ADMIN_LIMITER) {
      const { success } = await env.ADMIN_LIMITER.limit({ key: ipKey(request) });
      if (!success) return fail(429, 'Too many requests. Please wait a minute and try again.');
    }
    const w = currentWindow(Date.now(), tz(env));
    return json({ currentSession: w.sessionDate, bookings: await accountBookings(env, who.email) });
  }
  if (request.method !== 'POST') return fail(404, 'Not found');
  if (!env.SESSION_SECRET || !owners(env).length) return fail(503, 'Team sign-in isn’t set up yet (SESSION_SECRET and ADMIN_EMAILS).');
  if (env.ADMIN_LIMITER) {
    const { success } = await env.ADMIN_LIMITER.limit({ key: ipKey(request) });
    if (!success) return fail(429, 'Too many attempts. Please wait a minute and try again.');
  }
  const body = await request.json().catch(() => ({}));
  if (path === '/google') {
    if (!env.GOOGLE_CLIENT_ID) return fail(503, 'Google sign-in isn’t set up yet (GOOGLE_CLIENT_ID).');
    let who;
    try { who = await verifyGoogleCredential(body.credential, env.GOOGLE_CLIENT_ID); } catch (err) { return fail(401, err.message); }
    return startSession(env, who, 'Google');
  }
  // Local testing only (DEV_LOGIN=true in .dev.vars): sign in as an email without Google.
  if (path === '/dev' && env.DEV_LOGIN === 'true') {
    const email = clean(body.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) return fail(422, 'Enter an email.');
    return startSession(env, { email, name: email.split('@')[0], picture: '' }, 'dev login');
  }
  return fail(404, 'Not found');
}

async function adminRoster(env, date) {
  const { results: bookings } = await env.DB.prepare(
    "SELECT * FROM bookings WHERE session_date = ? ORDER BY status = 'cancelled', created_at",
  ).bind(date).all();
  const { results: slotRows } = await env.DB.prepare(
    'SELECT booking_id, slot FROM booking_slots WHERE session_date = ? ORDER BY slot',
  ).bind(date).all();
  const byBooking = {};
  for (const r of slotRows) (byBooking[r.booking_id] ||= []).push(r.slot);
  return bookings.map((b) => ({
    id: b.id, status: b.status, createdAt: b.created_at, cancelledAt: b.cancelled_at, cancelledBy: b.cancelled_by,
    parentName: b.parent_name, parentEmail: b.parent_email, parentPhone: b.parent_phone,
    childName: b.child_name, grade: b.grade, subject: b.subject, topic: b.topic, school: b.school,
    firstTime: !!b.first_time, photoOk: !!b.photo_ok, notes: b.notes,
    slots: byBooking[b.id] || [],
  }));
}

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // avoid spreadsheet formula injection
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function handleAdmin(request, env, url, ctx) {
  if (env.ADMIN_LIMITER) {
    const { success } = await env.ADMIN_LIMITER.limit({ key: ipKey(request) });
    if (!success) return fail(429, 'Too many requests. Please wait a minute and try again.');
  }
  const me = await readSession(request, env);
  if (!me) return fail(401, 'Please sign in.', null);
  if (!(await isApproved(env, me.email))) return fail(403, 'The dashboard is only for the Spark team.', null);
  const path = url.pathname.replace(/^\/api\/admin/, '');

  if (path === '/me' && request.method === 'GET') return json({ ...me, owner: owners(env).includes(me.email) });

  if (path === '/team' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT email, name, added_by, added_at, last_sign_in FROM admins ORDER BY added_at').all();
    const ownerList = owners(env);
    const rows = new Map(results.map((r) => [r.email, r]));
    const team = [
      ...ownerList.map((email) => ({ email, owner: true, name: rows.get(email)?.name || null, lastSignIn: rows.get(email)?.last_sign_in || null })),
      ...results.filter((r) => !ownerList.includes(r.email)).map((r) => ({ email: r.email, owner: false, name: r.name, addedBy: r.added_by, addedAt: r.added_at, lastSignIn: r.last_sign_in })),
    ];
    return json({ team, me: me.email });
  }
  if (path === '/team' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const email = clean(body.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) return fail(422, 'Enter the person’s Google account email.');
    if (owners(env).includes(email)) return fail(409, `${email} is already an owner.`);
    const r = await env.DB.prepare('INSERT OR IGNORE INTO admins (email, added_by, added_at) VALUES (?, ?, ?)').bind(email, me.email, new Date().toISOString()).run();
    if (!r.meta.changes) return fail(409, `${email} already has access.`);
    await logActivity(env, me.email, 'team', `Gave dashboard access to ${email}`);
    return json({ ok: true });
  }
  const teamMatch = path.match(/^\/team\/(.+)$/);
  if (teamMatch && request.method === 'DELETE') {
    const email = decodeURIComponent(teamMatch[1]).toLowerCase();
    if (owners(env).includes(email)) return fail(409, 'Owners can’t be removed from the dashboard.');
    if (email === me.email) return fail(409, 'You can’t remove your own access.');
    const r = await env.DB.prepare('DELETE FROM admins WHERE email = ?').bind(email).run();
    if (!r.meta.changes) return fail(404, 'That account doesn’t have access.');
    await logActivity(env, me.email, 'team', `Removed dashboard access for ${email}`);
    return json({ ok: true });
  }
  if (path === '/tutors' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM tutor_applications ORDER BY created_at DESC LIMIT 200').all();
    return json({ tutors: results });
  }
  const tutorMatch = path.match(/^\/tutors\/([0-9a-f-]{36})$/);
  if (tutorMatch && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    if (!TUTOR_STATUS.includes(body.status)) return fail(422, 'Pick a status.');
    const t = await env.DB.prepare('SELECT name FROM tutor_applications WHERE id = ?').bind(tutorMatch[1]).first();
    if (!t) return fail(404, 'Application not found.');
    await env.DB.prepare('UPDATE tutor_applications SET status = ?, updated_by = ?, updated_at = ? WHERE id = ?')
      .bind(body.status, me.email, new Date().toISOString(), tutorMatch[1]).run();
    await logActivity(env, me.email, 'tutor', `Marked ${t.name}’s tutor application as ${body.status}`);
    return json({ ok: true });
  }
  if (path === '/email' && request.method === 'GET') {
    const [stats, recent] = await Promise.all([
      env.DB.prepare('SELECT kind, SUM(ok) AS sent, SUM(1 - ok) AS failed FROM email_log GROUP BY kind').all(),
      env.DB.prepare('SELECT kind, recipient, sent_at, ok, error FROM email_log ORDER BY id DESC LIMIT 10').all(),
    ]);
    return json({ on: emailOn(env), configured: Boolean(env.RESEND_API_KEY), from: env.EMAIL_FROM || null, kinds: EMAIL_KINDS, stats: stats.results, recent: recent.results });
  }
  if (path === '/email/preview' && request.method === 'GET') {
    const kind = url.searchParams.get('kind');
    if (!EMAIL_KINDS.includes(kind)) return fail(404, 'Unknown email');
    const m = sampleEmail(kind);
    return new Response(m.html.replaceAll('https://sparktutoring.org/assets/', `${url.origin}/assets/`).replace('<title>', `<title>Preview: ${m.subject.replace(/</g, '')} · `), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-email-subject': encodeURIComponent(m.subject) },
    });
  }
  if (path === '/activity' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT at, actor, action, detail FROM activity ORDER BY id DESC LIMIT 40').all();
    return json({ activity: results });
  }
  const info = await sessionInfo(request, env);

  if (path === '/overview' && request.method === 'GET') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '') ? url.searchParams.get('date') : info.sessionDate;
    const [roster, counts, dates, closures] = await Promise.all([
      adminRoster(env, date),
      slotCounts(env, date),
      env.DB.prepare("SELECT session_date AS date, COUNT(*) AS bookings FROM bookings WHERE status = 'confirmed' GROUP BY session_date ORDER BY session_date DESC LIMIT 60").all(),
      env.DB.prepare('SELECT session_date AS date, reason FROM closures WHERE session_date >= ? ORDER BY session_date').bind(addDays(info.sessionDate, -7)).all(),
    ]);
    const totals = await env.DB.prepare(
      "SELECT COUNT(*) AS bookings, COUNT(DISTINCT lower(child_name) || parent_email) AS students FROM bookings WHERE status = 'confirmed'",
    ).first();
    const blocks = await env.DB.prepare('SELECT COUNT(*) AS n FROM booking_slots').first();
    return json({
      session: info,
      date,
      slots: SLOTS.map((time) => ({ time, ...slotLabel(time), booked: counts[time] || 0 })),
      roster,
      dates: dates.results,
      closures: closures.results,
      totals: { bookings: totals.bookings, students: totals.students, blocks: blocks.n, hours: blocks.n / 2 },
    });
  }

  if (path === '/export.csv' && request.method === 'GET') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '') ? url.searchParams.get('date') : info.sessionDate;
    const roster = await adminRoster(env, date);
    const head = ['Status', 'Times', 'Child', 'Grade', 'Subject', 'Topic', 'School', 'First time', 'Photo OK', 'Parent', 'Email', 'Phone', 'Notes', 'Booked at'];
    const rows = roster.map((r) => [r.status, r.slots.map((s) => slotLabel(s).start).join(' / '), r.childName, r.grade, r.subject, r.topic, r.school,
      r.firstTime ? 'yes' : '', r.photoOk ? 'yes' : '', r.parentName, r.parentEmail, r.parentPhone, r.notes, r.createdAt]);
    await logActivity(env, me.email, 'export', `Exported the roster for ${date}`);
    const csv = [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    return new Response(`﻿${csv}`, {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="spark-signups-${date}.csv"`, 'cache-control': 'no-store' },
    });
  }

  const cancelMatch = path.match(/^\/bookings\/([0-9a-f-]{36})$/);
  if (cancelMatch && request.method === 'DELETE') {
    const id = cancelMatch[1];
    const b = await env.DB.prepare('SELECT child_name, session_date FROM bookings WHERE id = ?').bind(id).first();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM booking_slots WHERE booking_id = ?').bind(id),
      env.DB.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = ? WHERE id = ?").bind(new Date().toISOString(), `team (${me.email})`, id),
    ]);
    if (b) await logActivity(env, me.email, 'booking', `Cancelled ${b.child_name}’s booking for ${b.session_date}`);
    ctx?.waitUntil(sendBookingEmail(env, id, 'cancelled').catch((e) => console.error(e)));
    return json({ ok: true });
  }

  if (path === '/closures' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date || '') || new Date(`${body.date}T12:00:00Z`).getUTCDay() !== 6) return fail(422, 'Pick a Saturday.');
    await env.DB.prepare('INSERT OR REPLACE INTO closures (session_date, reason) VALUES (?, ?)').bind(body.date, clean(body.reason, 140) || null).run();
    await logActivity(env, me.email, 'closure', `No session on ${body.date}${body.reason ? ` (${clean(body.reason, 140)})` : ''}`);
    return json({ ok: true });
  }
  const closureMatch = path.match(/^\/closures\/(\d{4}-\d{2}-\d{2})$/);
  if (closureMatch && request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM closures WHERE session_date = ?').bind(closureMatch[1]).run();
    await logActivity(env, me.email, 'closure', `Removed the closure on ${closureMatch[1]}`);
    return json({ ok: true });
  }

  if (path === '/settings' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const cap = parseInt(body.capacity, 10);
    if (!Number.isFinite(cap) || cap < 1 || cap > 50) return fail(422, 'Spots per block must be between 1 and 50.');
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('capacity', ?)").bind(String(cap)).run();
    await logActivity(env, me.email, 'settings', `Set spots per block to ${cap}`);
    return json({ ok: true, capacity: cap });
  }

  return fail(404, 'Not found');
}

// ---------- tutor volunteers ----------
const TUTOR_SUBJECTS = ['Math', 'Science', 'Technology', 'Engineering', 'Homework help'];
const TUTOR_GRADES = ['9th grade', '10th grade', '11th grade', '12th grade', 'College', 'Adult'];
const TUTOR_LEVELS = ['K-2', '3-5', '6-8'];
const TUTOR_AVAIL = ['Every Saturday', 'Most Saturdays', 'A couple of Saturdays a month', 'Now and then'];
const TUTOR_STATUS = ['new', 'contacted', 'accepted', 'declined'];

async function createTutorApplication(request, env, ctx) {
  let body;
  try { body = await request.json(); } catch { return fail(400, 'Please send the form again.'); }
  if (body.website) return json({ ok: true }, 201); // honeypot
  const pick = (list, v) => (Array.isArray(v) ? [...new Set(v)].filter((x) => list.includes(x)) : []);
  const d = {
    name: clean(body.name, 100), email: clean(body.email, 254).toLowerCase(), phone: clean(body.phone, 30),
    school: clean(body.school, 120), grade: clean(body.grade, 20), subjects: pick(TUTOR_SUBJECTS, body.subjects),
    gradeLevels: pick(TUTOR_LEVELS, body.gradeLevels), availability: clean(body.availability, 60),
    sslHours: body.sslHours === true, experience: cleanMultiline(body.experience, 1500), heardFrom: clean(body.heardFrom, 120),
  };
  const errors = {};
  if (d.name.length < 2) errors.name = 'Please enter your full name.';
  if (!EMAIL_RE.test(d.email)) errors.email = 'Please enter a valid email address.';
  if (d.phone && !/^[+()\d\s.-]{7,30}$/.test(d.phone)) errors.phone = 'Please enter a valid phone number, or leave it blank.';
  if (d.school.length < 2) errors.school = 'Please enter your school.';
  if (!TUTOR_GRADES.includes(d.grade)) errors.grade = 'Please choose your grade.';
  if (!d.subjects.length) errors.subjects = 'Pick at least one subject you can help with.';
  if (!TUTOR_AVAIL.includes(d.availability)) errors.availability = 'Please tell us how often you can come.';
  if (body.commit !== true) errors.commit = 'Please confirm you can arrive on time and stay for your shift.';
  if (Object.keys(errors).length) return fail(422, 'Please check the highlighted fields.', errors);
  const dupe = await env.DB.prepare("SELECT 1 FROM tutor_applications WHERE email = ? AND created_at > ?")
    .bind(d.email, new Date(Date.now() - 86400_000).toISOString()).first();
  if (dupe) return fail(409, 'We already got an application from that email today. We’ll be in touch soon.');
  const id = crypto.randomUUID();
  const row = { id, created_at: new Date().toISOString(), name: d.name, email: d.email, phone: d.phone || null, school: d.school, grade: d.grade,
    subjects: d.subjects.join(', '), grade_levels: d.gradeLevels.join(', ') || null, availability: d.availability, ssl_hours: d.sslHours ? 1 : 0,
    experience: d.experience || null, heard_from: d.heardFrom || null };
  await env.DB.prepare(`INSERT INTO tutor_applications (id, created_at, name, email, phone, school, grade, subjects, grade_levels, availability, ssl_hours, experience, heard_from)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...Object.values(row)).run();
  ctx?.waitUntil((async () => {
    await sendOnce(env, { ref: id, kind: 'tutor-thanks', to: d.email, data: row });
    const team = env.TEAM_EMAIL || owners(env)[0];
    if (team) await sendOnce(env, { ref: id, kind: 'tutor-alert', to: team, data: row });
  })().catch((e) => console.error(e)));
  return json({ ok: true, firstName: firstName(d.name) }, 201);
}

async function handleApi(request, env, url, ctx) {
  const { pathname } = url;
  const method = request.method;

  if (pathname === '/api/session' && method === 'GET') return json(await sessionInfo(request, env));
  if (pathname === '/api/bookings' && method === 'POST') {
    if (env.BOOKING_LIMITER) {
      const { success } = await env.BOOKING_LIMITER.limit({ key: request.headers.get('cf-connecting-ip') || 'local' });
      if (!success) return fail(429, 'Too many tries in a row. Please wait a minute and try again.');
    }
    return createBooking(request, env, ctx);
  }

  if (pathname === '/api/bookings/cancel' && method === 'POST') {
    const limiter = env.CANCEL_LIMITER || env.BOOKING_LIMITER;
    if (limiter) {
      const { success } = await limiter.limit({ key: request.headers.get('cf-connecting-ip') || 'local' });
      if (!success) return fail(429, 'Too many tries in a row. Please wait a minute, or email Fctofigh@gmail.com and we’ll cancel it for you.');
    }
    return cancelByName(request, env, ctx);
  }

  const ics = pathname.match(/^\/api\/bookings\/([A-Za-z0-9_-]{20,64})\/calendar\.ics$/);
  if (ics && method === 'GET') {
    const found = await getBookingByToken(env, ics[1]);
    if (!found || found.b.status !== 'confirmed') return fail(404, 'We couldn’t find that booking.');
    return new Response(bookingIcs(found.b, found.slots, env, url.origin), {
      headers: {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': `inline; filename="spark-tutoring-${found.b.session_date}.ics"`,
        'cache-control': 'no-store',
      },
    });
  }

  const m = pathname.match(/^\/api\/bookings\/([A-Za-z0-9_-]{20,64})$/);
  if (m) {
    const found = await getBookingByToken(env, m[1]);
    if (!found) return fail(404, 'We couldn’t find that booking. The link may be incomplete.');
    const now = nowMs(request, env);
    if (method === 'GET') return json(publicBooking(found.b, found.slots, env, now));
    if (method === 'DELETE') {
      const pb = publicBooking(found.b, found.slots, env, now);
      if (found.b.status === 'cancelled') return json({ ok: true, alreadyCancelled: true });
      if (!pb.canCancel) return fail(409, 'This session has already started, so it can’t be cancelled online.');
      await env.DB.batch([
        env.DB.prepare('DELETE FROM booking_slots WHERE booking_id = ?').bind(found.b.id),
        env.DB.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancelled_by = 'parent' WHERE id = ?").bind(new Date().toISOString(), found.b.id),
      ]);
      ctx?.waitUntil(sendBookingEmail(env, found.b.id, 'cancelled').catch((e) => console.error(e)));
      return json({ ok: true });
    }
  }

  if (pathname === '/api/tutors' && method === 'POST') {
    if (env.BOOKING_LIMITER) {
      const { success } = await env.BOOKING_LIMITER.limit({ key: request.headers.get('cf-connecting-ip') || 'local' });
      if (!success) return fail(429, 'Too many tries in a row. Please wait a minute and try again.');
    }
    return createTutorApplication(request, env, ctx);
  }
  if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, url, ctx);
  if (pathname.startsWith('/api/auth/')) return handleAuth(request, env, url);
  return fail(404, 'Not found');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (['POST', 'DELETE'].includes(request.method)) {
        // Only accept writes from our own pages.
        const origin = request.headers.get('origin');
        if (origin && origin !== url.origin) return fail(403, 'Forbidden');
      }
      try {
        return await handleApi(request, env, url, ctx);
      } catch (err) {
        console.error(err);
        return fail(500, 'Something went wrong on our end. Please try again, or email us.');
      }
    }
    return env.ASSETS.fetch(request);
  },

  // Friday-evening reminder emails (see triggers in wrangler.jsonc). Does nothing while email is off.
  async scheduled(event, env, ctx) {
    if (!emailOn(env)) return;
    const w = currentWindow(event.scheduledTime, tz(env));
    ctx.waitUntil(sendReminders(env, w.sessionDate));
  },
};
