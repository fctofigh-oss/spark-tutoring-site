import { fmtDay, fmtTime, onNewWeek } from './_session.js';
import { addDays, isClosedDay, OFF_DATES, todayYMD, upcomingDay, weekdayOf } from '../schedule.js';
import { ranges, minutesLabel, calendarButton, savedBookings, saveBooking, escapeHtml, firstName } from './_extras.js';
import { setPortalUser } from './_portal-header.js';
import { getEmailBotStatus, sendAutoEmail } from './_email.js';
import { getAvailability, getPublic, myWaitlist } from './_family.js';
import { hasOffer, HOLD_HOURS, isQueued, isQueueRecord, offerRanOut } from '../waitlist.js';

const FIREBASE_VER = '13.5.1';
const firebaseConfig = {
  apiKey: 'AIzaSyBke7emEN0kjDmwVKtYSAwjVatEavQwFXg',
  authDomain: 'spark-tutoring-2826d.firebaseapp.com',
  projectId: 'spark-tutoring-2826d',
  storageBucket: 'spark-tutoring-2826d.firebasestorage.app',
  messagingSenderId: '225950279829',
  appId: '1:225950279829:web:fd32d62595b0e6812f539c',
  measurementId: 'G-0NMQTTXWWG',
};

const SLOTS_META = [
  { key: '13:00', label: '1:00 PM', start: '1:00', end: '1:30' },
  { key: '13:30', label: '1:30 PM', start: '1:30', end: '2:00' },
  { key: '14:00', label: '2:00 PM', start: '2:00', end: '2:30' },
  { key: '14:30', label: '2:30 PM', start: '2:30', end: '3:00' },
  { key: '15:00', label: '3:00 PM', start: '3:00', end: '3:30' },
  { key: '15:30', label: '3:30 PM', start: '3:30', end: '4:00' },
  { key: '16:00', label: '4:00 PM', start: '4:00', end: '4:30' },
  { key: '16:30', label: '4:30 PM', start: '4:30', end: '5:00' },
];
const MAX_BLOCKS = 3;
const CONFIG_DOC_ID = 'site_config';
const STORAGE_KEYS = {
  unlockedCodes: 'spark_unlocked_codes_v1',
  localBookings: 'spark_guest_bookings_v1',
};
const DEFAULT_CONFIG = {
  locationName: 'Central Branch Library',
  locationAddress: '10375 Little Patuxent Pkwy, Columbia, MD 21044',
  locationNotes: '',
  defaultCapacity: 4,
  accessCodeEnabled: false,
  accessCode: '',
};

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

let auth = null;
let db = null;
let fbAuth = null;
let fbFs = null;
let firebasePromise = null;

function initFirebase() {
  if (firebasePromise) return firebasePromise;
  firebasePromise = (async () => {
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-app.js`),
        import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-auth.js`),
        import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-firestore.js`),
      ]);
      const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
      auth = authMod.getAuth(app);
      db = fsMod.getFirestore(app);
      fbAuth = authMod;
      fbFs = fsMod;
      return true;
    } catch {
      return false;
    }
  })();
  return firebasePromise;
}

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* ignore */ }
}

function parseYMD(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function formatDateShort(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return ymd;
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatLocationLine(overrideLoc, cfg) {
  if (overrideLoc && overrideLoc.trim()) return overrideLoc.trim();
  const name = cfg.locationName || DEFAULT_CONFIG.locationName;
  const addr = cfg.locationAddress || DEFAULT_CONFIG.locationAddress;
  const notes = cfg.locationNotes ? ` (${cfg.locationNotes})` : '';
  return `${name} · ${addr}${notes}`;
}

function sessionStartsAtMs(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return Date.now();
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 13, 0, 0).getTime();
}

function slotHasStarted(ymd, key) {
  const dt = parseYMD(ymd);
  const [h, m] = key.split(':').map(Number);
  return Boolean(dt) && Date.now() >= new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), h, m).getTime();
}

function makeToken() {
  const bytes = new Uint8Array(10);
  if (crypto?.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const states = {
  loading: $('[data-state="loading"]'),
  message: $('[data-state="message"]'),
  form: $('[data-state="form"]'),
  success: $('[data-state="success"]'),
};
const form = states.form;
const slotWrap = $('[data-slots]');
const submitBtn = $('[data-submit]');
const backBtn = $('[data-back]');

let siteConfig = { ...DEFAULT_CONFIG };
let sessionDocsByDate = new Map();
let thisSaturday = null; // only the upcoming Saturday can be booked
let currentDate = upcomingDay(6);
let currentSession = null;
let selected = new Set(); // stores SLOTS_META keys e.g. '13:00'
const waiting = new Set(); // full times picked for the waitlist
let lastBooking = null;
let submitting = false;
let signedInUser = null;
let signedInProfile = null;
let markAuthKnown;
const authKnown = new Promise((r) => { markAuthKnown = r; }); // settles once we know who is (or isn't) signed in
let savedKids = [];

// Step navigation (TD 3-step flow: 1 Times -> 2 Student -> 3 Parent)
const STEP_FIELDS = {
  1: ['slots'],
  2: ['childName', 'grade', 'subject'],
  3: ['parentName', 'parentEmail', 'parentPhone', 'confirm'],
};
let step = 1;
const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

function goStep(n, { push = true, scroll = true } = {}) {
  step = Math.max(1, Math.min(3, n));
  $$('fieldset[data-step]', form).forEach((el) => { el.hidden = Number(el.dataset.step) !== step; });
  $$('[data-step-tab]').forEach((li) => {
    const k = Number(li.dataset.stepTab);
    li.classList.toggle('is-active', k === step);
    li.classList.toggle('is-done', k < step);
    const b = $('button', li);
    b.disabled = k >= step;
    if (k === step) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  backBtn.hidden = step === 1;
  submitBtn.textContent = step < 3 ? 'Continue' : 'Reserve my spot';
  $('[data-form-status]').textContent = '';
  if (currentSession) renderWaitlist();
  setGlow();
  if (push) history.pushState({ bookStep: step }, '');
  if (scroll) {
    const top = $('[data-steps]').getBoundingClientRect().top;
    if (top < 70 || top > innerHeight * 0.4) $('[data-steps]').scrollIntoView({ behavior: smooth, block: 'start' });
    if (n > 1 && matchMedia('(pointer: fine)').matches) {
      setTimeout(() => $(`fieldset[data-step="${n}"] input:not([type=radio]):not([type=checkbox])`)?.focus({ preventScroll: true }), 260);
    }
  }
}

let ignorePops = 0;
history.scrollRestoration = 'manual';
function rewind(delta) { if (delta < 0) { ignorePops++; history.go(delta); } }
function backTo(n) { const delta = n - step; goStep(n, { push: false }); rewind(delta); }
backBtn.addEventListener('click', () => backTo(step - 1));
$$('[data-step-tab] button').forEach((b) => b.addEventListener('click', () => backTo(Number(b.closest('li').dataset.stepTab))));
history.replaceState({ bookStep: 1 }, '');
goStep(1, { push: false, scroll: false });
addEventListener('popstate', (e) => {
  if (ignorePops) { ignorePops--; return; }
  if (states.form.hidden) return;
  goStep(selected.size ? e.state?.bookStep || 1 : 1, { push: false }); // no later steps without a time
});

function show(name) {
  for (const [k, el] of Object.entries(states)) el.hidden = k !== name;
  setGlow();
}

// The sky warms toward gold with each time picked, and settles back for the later steps
function setGlow() {
  const level = states.form.hidden ? 0 : (selected.size / MAX_BLOCKS) * (step === 1 ? 1 : 0.4);
  document.documentElement.style.setProperty('--sky-glow', level.toFixed(3));
  document.documentElement.classList.toggle('sky-warm', level > 0);
  dispatchEvent(new CustomEvent('spark:glow', { detail: level }));
}

// Early Access 4-digit passcode helpers (works with Admin Panel lock)
function getRequiredLock(sat) {
  if (sat && /^\d{4}$/.test(sat.accessCode || '')) {
    return { code: sat.accessCode, scope: 'day', scopeKey: `day:${sat.date}` };
  }
  if (siteConfig.accessCodeEnabled && /^\d{4}$/.test(siteConfig.accessCode || '')) {
    return { code: siteConfig.accessCode, scope: 'global', scopeKey: 'global' };
  }
  return null;
}

function isLockedForVisitor(sat) {
  const lock = getRequiredLock(sat);
  if (!lock) return false;
  if (signedInProfile?.role === 'admin') return false;
  const saved = readLS(STORAGE_KEYS.unlockedCodes, {});
  return !(saved && saved[lock.scopeKey] === lock.code);
}

function saveUnlockedCode(lock) {
  if (!lock) return;
  const saved = readLS(STORAGE_KEYS.unlockedCodes, {});
  writeLS(STORAGE_KEYS.unlockedCodes, { ...(saved && typeof saved === 'object' ? saved : {}), [lock.scopeKey]: lock.code });
}

function withTimeout(promise, ms = 4000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

let weekendDays = [];

function buildWeekendCandidate(date, isMain) {
  const ov = sessionDocsByDate.get(date);
  const cap = Number(siteConfig.defaultCapacity) || 4;
  const defaultSlots = {};
  SLOTS_META.forEach((s) => { defaultSlots[s.label] = cap; });
  const closed = isClosedDay(date, ov?.closed, Number(siteConfig.defaultDay) === 0 ? 0 : 6);
  return {
    date,
    isMain,
    slotsCap: ov?.slots ? { ...defaultSlots, ...ov.slots } : defaultSlots,
    location: ov?.location || '',
    closed,
    accessCode: /^\d{4}$/.test(ov?.accessCode || '') ? ov.accessCode : '',
  };
}

function weeklyDayLabel(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return 'Every Saturday';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getDay() === 0 ? 'Every Sunday' : 'Every Saturday';
}

function renderWeekendDaySwitch() {
  const openDays = weekendDays.filter((d) => !d.closed);
  let bar = $('[data-day-switch]');
  if (openDays.length <= 1) {
    if (bar) bar.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'day-switch';
    bar.dataset.daySwitch = '';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Choose session day');
    slotWrap?.parentElement?.insertBefore(bar, slotWrap);
  }
  bar.innerHTML = openDays.map((d) => `
    <button type="button" class="day-switch-btn${d.date === currentDate ? ' is-active' : ''}" data-pick-day="${d.date}" aria-pressed="${d.date === currentDate}">
      ${weeklyDayLabel(d.date)}
    </button>
  `).join('');
  bar.querySelectorAll('[data-pick-day]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.pickDay;
      if (!next || next === currentDate) return;
      currentDate = next;
      thisSaturday = weekendDays.find((d) => d.date === currentDate) || thisSaturday;
      renderWeekendDaySwitch();
      loadDate(currentDate);
    });
  });
}

function rebuildSaturday() {
  const mainDay = Number(siteConfig.defaultDay) === 0 ? 0 : 6;
  const satDate = upcomingDay(6);
  const sunDate = upcomingDay(0);
  const pair = [
    buildWeekendCandidate(satDate, mainDay === 6),
    buildWeekendCandidate(sunDate, mainDay === 0),
  ].sort((a, b) => a.date.localeCompare(b.date));
  weekendDays = pair;

  const openDays = pair.filter((d) => !d.closed);
  const picked = openDays.find((d) => d.date === currentDate)
    || openDays.find((d) => d.isMain)
    || openDays[0]
    || pair.find((d) => d.isMain)
    || pair[0];
  thisSaturday = picked;
  currentDate = picked.date;
  renderWeekendDaySwitch();
}

/** Loads the live schedule. Returns false when it can't be read, so nothing is offered on a guess. */
async function fetchScheduleFromFirestore() {
  let cfg = { ...DEFAULT_CONFIG };
  const nextDocs = new Map();
  try {
    const ok = await withTimeout(initFirebase(), 4000);
    if (ok && db && fbFs) {
      const [cfgSnap, days] = await withTimeout(Promise.all([
        fbFs.getDoc(fbFs.doc(db, 'sessions', CONFIG_DOC_ID)),
        getPublic('days'),
      ]), 8000);
      if (cfgSnap.exists()) cfg = { ...DEFAULT_CONFIG, ...cfgSnap.data() };
      days.forEach((d) => nextDocs.set(d.date || d.id, { ...d, date: d.date || d.id }));
      siteConfig = cfg;
      sessionDocsByDate = nextDocs;
      rebuildSaturday();
      return true;
    }
  } catch { /* offline or blocked */ }
  return false;
}

/** This family's own bookings that hold a place on this date. Everyone else's are only ever counted. */
async function fetchMyBookings(date) {
  if (!signedInUser || !db) return [];
  const snap = await withTimeout(fbFs.getDocs(fbFs.query(fbFs.collection(db, 'bookings'), fbFs.where('userId', '==', signedInUser.uid))), 5000);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((b) => (b.type || 'tutoring') === 'tutoring' && b.status !== 'cancelled' && (b.recurring || b.date === date));
}

function renderMyBookings() {
  const box = $('[data-my-bookings]');
  if (!box) return;
  const today = todayYMD();
  const upcoming = savedBookings().filter((b) => b && (!b.sessionDate || b.sessionDate >= today));
  if (!upcoming.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.className = 'saved-bookings';
  box.innerHTML = `<p>Your bookings: ${upcoming.map((b) =>
    `<a href="/booking?t=${encodeURIComponent(b.token)}">${escapeHtml(b.childName)} · ${weeklyDayLabel(b.sessionDate)}</a>`
  ).join(' · ')}</p>${calendarButton(upcoming)}`;
}

function renderSlots() {
  if (!currentSession) return;
  const locked = isLockedForVisitor(currentSession.sat);
  const lockBox = $('#book-lock-box');
  const hint = $('[data-slot-hint]');
  lockBox?.classList.toggle('hidden', !locked);

  if (locked) {
    const lock = getRequiredLock(currentSession.sat);
    $('#book-lock-title').textContent = lock?.scope === 'day'
      ? `Early Access Only · ${formatDateShort(currentDate)}`
      : 'Early Access Sessions Locked';
    slotWrap.innerHTML = '';
    if (hint) hint.hidden = true;
    submitBtn.disabled = true;
    waiting.clear();
    renderWaitlist();
    return;
  }

  submitBtn.disabled = false;
  if (hint) {
    hint.hidden = false;
    hint.textContent = 'All times are PM. Sign up once — your weekly spot repeats every week until you cancel.';
  }

  const existing = new Map($$('.slot', slotWrap).map((b) => [b.dataset.time, b]));
  if (existing.size !== currentSession.slots.length) slotWrap.innerHTML = '';

  currentSession.slots.forEach((s) => {
    let b = existing.get(s.time);
    if (!b || !slotWrap.contains(b)) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot';
      b.dataset.time = s.time;
      b.innerHTML = `<span class="slot-time">${s.start}–${s.end}</span><span class="slot-left"></span>`;
      b.addEventListener('click', () => (b.classList.contains('is-full') ? toggleWaiting(s.time) : toggleSlot(s.time)));
      slotWrap.append(b);
    }
    const full = s.remaining <= 0 && !selected.has(s.time);
    if (!full) waiting.delete(s.time);
    const inLine = currentSession.queue.filter((e) => e.timeKey === s.time && isMine(e));
    const held = inLine.some((e) => hasOffer(e));
    b.classList.toggle('is-full', full);
    b.setAttribute('aria-pressed', String(selected.has(s.time) || waiting.has(s.time)));
    $('.slot-left', b).textContent = full ? (held ? 'Held for you · Claim it' : inLine.length ? 'On the waitlist' : 'Full · Join waitlist') : `${s.remaining} ${s.remaining === 1 ? 'spot' : 'spots'} left`;
    b.setAttribute('aria-label', `${s.start} to ${s.end} PM, ${full ? (held ? 'held for you, claim it' : inLine.length ? 'full, you’re on the waitlist' : 'full, join the waitlist') : `${s.remaining} spot${s.remaining === 1 ? '' : 's'} left`}${selected.has(s.time) || waiting.has(s.time) ? ', selected' : ''}`);
  });
  renderWaitlist();
}

function toggleSlot(timeKey) {
  if (selected.has(timeKey)) {
    selected.delete(timeKey);
  } else {
    if (selected.size >= MAX_BLOCKS) {
      setError('slots', `You can pick up to ${MAX_BLOCKS} blocks per student for one Saturday.`);
      return;
    }
    selected.add(timeKey);
  }
  setError('slots', '');
  renderSlots();
  renderSummary();
}

function renderSummary() {
  setGlow();
  if (!currentSession) return;
  const chosen = currentSession.slots.filter((s) => selected.has(s.time));
  const rs = ranges(chosen);
  $('[data-sum-text]').innerHTML = chosen.length
    ? `<b>${rs.map((r) => `${r.from}–${r.to}`).join(', ')} PM</b> · ${minutesLabel(chosen.length)}`
    : 'No times selected';
}

/* ---------------- validation ---------------- */
function setError(name, msg) {
  const field = $(`[data-field="${name}"]`);
  const err = $(`[data-error="${name}"]`);
  if (!field || !err) return;
  field.classList.toggle('has-error', Boolean(msg));
  err.textContent = msg || '';
  if (err.id === '') err.id = `err-${name}`;
  const target = field.matches('fieldset') ? field : $('[data-slots]', field) || $(`[name="${name}"]`, field);
  if (target) {
    target.setAttribute('aria-invalid', msg ? 'true' : 'false');
    target.setAttribute('aria-describedby', err.id);
  }
}

const nameOk = (v) => v.trim().length >= 2;
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

function collect() {
  const fd = new FormData(form);
  return {
    sessionDate: currentDate,
    slots: [...selected].sort(),
    childName: (fd.get('childName') || '').trim(),
    grade: fd.get('grade') || '',
    subject: fd.get('subject') || '',
    topic: (fd.get('topic') || '').trim(),
    school: (fd.get('school') || '').trim(),
    firstTime: fd.get('firstTime') === 'on',
    parentName: (fd.get('parentName') || '').trim(),
    parentEmail: (fd.get('parentEmail') || '').trim().toLowerCase(),
    parentPhone: (fd.get('parentPhone') || '').trim(),
    notes: (fd.get('notes') || '').trim(),
    photoOk: fd.get('photoOk') === 'on',
    confirm: fd.get('confirm') === 'on',
    website: fd.get('website') || '',
  };
}

function validate(mark = true, only = null) {
  const d = collect();
  const errs = {
    slots: d.slots.length ? '' : 'Pick at least one 30-minute block.',
    childName: nameOk(d.childName) ? '' : 'Please enter your child’s name.',
    grade: d.grade ? '' : 'Please choose a grade.',
    subject: d.subject ? '' : 'Please choose a subject.',
    parentName: nameOk(d.parentName) ? '' : 'Please enter your full name.',
    parentEmail: emailOk(d.parentEmail) ? '' : 'Please enter a valid email address.',
    parentPhone: !d.parentPhone || /^[+()\d\s.-]{7,30}$/.test(d.parentPhone) ? '' : 'Please enter a valid phone number, or leave it blank.',
    confirm: d.confirm ? '' : 'Please confirm you’re the parent or guardian.',
  };
  let first = null;
  for (const [k, v] of Object.entries(errs)) {
    if (only && !only.includes(k)) continue;
    if (mark) setError(k, v);
    if (v && !first) first = $(`[data-field="${k}"]`);
  }
  return first;
}

form.addEventListener('input', (e) => {
  const field = e.target.closest('[data-field]');
  if (field?.classList.contains('has-error')) {
    const name = field.dataset.field;
    const d = collect();
    const ok = {
      childName: nameOk(d.childName),
      parentName: nameOk(d.parentName),
      parentEmail: emailOk(d.parentEmail),
      grade: !!d.grade,
      subject: !!d.subject,
      confirm: d.confirm,
      parentPhone: !d.parentPhone || /^[+()\d\s.-]{7,30}$/.test(d.parentPhone),
    }[name];
    if (ok) setError(name, '');
  }
});

/* ---------------- submit ---------------- */
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (submitting) return;
  const bad = validate(true, STEP_FIELDS[step]);
  if (bad) {
    bad.scrollIntoView({ behavior: smooth, block: 'center' });
    $('input, button, textarea', bad)?.focus();
    return;
  }
  if (!signedInUser) {
    submitBtn.disabled = true;
    await Promise.race([authKnown, new Promise((r) => { setTimeout(r, 6000); })]);
    submitBtn.disabled = false;
    if (!signedInUser) {
      location.href = accountUrl(); // an account is needed to book; the picked times come back with them
      return;
    }
  }
  if (step < 3) {
    goStep(step + 1);
    return;
  }
  for (const k of [1, 2]) {
    if (validate(false, STEP_FIELDS[k])) {
      goStep(k, { push: false });
      validate(true, STEP_FIELDS[k]);
      return;
    }
  }

  const d = collect();
  if (d.website) return; // honeypot

  const status = $('[data-form-status]');
  status.textContent = '';
  submitting = true;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Booking…';

  try {
    // the team may have closed, locked or resized this Saturday since the page was opened
    const refreshed = await fetchScheduleFromFirestore();
    if (!refreshed && !currentSession?.sat) {
      throw new Error('We couldn’t reach the schedule, so nothing was booked. Check your connection and try again.');
    }
    if (refreshed) currentSession.sat = thisSaturday;
    if (isLockedForVisitor(currentSession.sat)) {
      throw new Error('Early access code required to book right now.');
    }

    const [myActive, queue, offers, counts] = await Promise.all([fetchMyBookings(d.sessionDate), fetchQueue(), offersOn(), getAvailability(d.sessionDate)])
      .catch(() => { throw new Error('We couldn’t reach the schedule, so nothing was booked. Check your connection and try again.'); });
    const chosenSlotMeta = d.slots.map((k) => SLOTS_META.find((m) => m.key === k)).filter(Boolean);

    // the same student can't hold a block twice, or more than the limit
    const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
    const mine = myActive.filter((b) => same(b.studentName, d.childName));
    const repeat = chosenSlotMeta.find((m) => mine.some((b) => b.time === m.label));
    if (repeat) throw new Error(`${d.childName} is already booked for ${repeat.start}–${repeat.end} PM.`);
    if (mine.length + chosenSlotMeta.length > MAX_BLOCKS) {
      throw new Error(`${d.childName} already has ${mine.length} block${mine.length === 1 ? '' : 's'}. The limit is ${MAX_BLOCKS} per student.`);
    }

    for (const sMeta of chosenSlotMeta) {
      const cap = Number(currentSession.sat.slotsCap?.[sMeta.label] ?? siteConfig.defaultCapacity ?? 4);
      if (counts.taken[sMeta.key] + (offers ? counts.waiting[sMeta.key] : 0) >= cap) {
        throw new Error(`Sorry, the ${sMeta.start}–${sMeta.end} PM block just filled up. Please pick another time.`);
      }
    }

    const manageToken = makeToken();
    const userId = signedInUser?.uid || `guest:${d.parentEmail}`;
    const noteCombined = [d.topic, d.school ? `School: ${d.school}` : '', d.notes].filter(Boolean).join(' · ');
    const locationLine = formatLocationLine(currentSession.sat.location, siteConfig);

    const docsToSave = chosenSlotMeta.map((sMeta) => ({
      type: 'tutoring',
      manageToken,
      guest: !signedInUser,
      userId,
      parentName: d.parentName,
      parentEmail: d.parentEmail,
      parentPhone: d.parentPhone,
      date: d.sessionDate,
      startDate: d.sessionDate,
      time: sMeta.label,
      timeKey: sMeta.key,
      recurring: true,
      dayOfWeek: weekdayOf(d.sessionDate),
      studentName: d.childName,
      grade: d.grade,
      subject: d.subject,
      topic: d.topic,
      school: d.school,
      firstTime: d.firstTime,
      photoOk: d.photoOk,
      note: noteCombined,
      location: locationLine,
    }));

    const localList = readLS(STORAGE_KEYS.localBookings, []);
    let savedToCloud = false;
    try {
      const ok = await withTimeout(initFirebase(), 3000);
      if (ok && db && fbFs) {
        await withTimeout(Promise.all(docsToSave.map(async (entry) => {
          const ref = await fbFs.addDoc(fbFs.collection(db, 'bookings'), {
            ...entry,
            createdAt: fbFs.serverTimestamp(),
          });
          localList.push({ id: ref.id, ...entry, createdAt: Date.now() });
        })), 5000);
        savedToCloud = true;
      }
    } catch (err) {
      if (err?.code === 'permission-denied') throw new Error('We couldn’t save this booking, so nothing was reserved. Please log in again and retry.');
      // Fallback: keep local booking record and send Web3Forms notification so team always gets it
    }
    if (!savedToCloud) {
      docsToSave.forEach((entry, idx) => {
        localList.push({ id: `local_${Date.now()}_${idx}`, ...entry, createdAt: Date.now() });
      });
    }
    writeLS(STORAGE_KEYS.localBookings, localList);

    // they have the time now, so they don't need to wait for it
    if (savedToCloud) {
      queue.filter((x) => isMine(x) && d.slots.includes(x.timeKey) && sameName(x.studentName, d.childName))
        .forEach((x) => fbFs.deleteDoc(fbFs.doc(db, 'bookings', x.id)).catch(() => {}));
    }

    // If signed in, save student for future auto-fill and update header CTA to "My Bookings"
    if (signedInUser && db && fbFs) {
      try {
        const cleanKid = { name: d.childName, grade: d.grade, subject: d.subject, school: d.school };
        const nextKids = [cleanKid, ...savedKids.filter((k) => k.name.toLowerCase() !== d.childName.toLowerCase())].slice(0, 6);
        savedKids = nextKids;
        await fbFs.setDoc(fbFs.doc(db, 'users', signedInUser.uid), {
          savedStudents: nextKids,
          savedStudentName: cleanKid.name,
          savedStudentGrade: cleanKid.grade,
          savedStudentSubject: cleanKid.subject,
        }, { merge: true });
      } catch { /* ignore */ }
      setPortalUser({
        name: signedInProfile?.name || d.parentName,
        email: signedInUser.email || d.parentEmail,
        photoURL: signedInUser.photoURL || signedInProfile?.photoURL || '',
        role: signedInProfile?.role || 'parent',
        hasBookings: true,
        preview: false,
      });
    }

    // Send automatic Resend confirmation email (non-blocking)
    if (savedToCloud) sendAutoEmail('booking_confirm', { manageToken }); // the bot reads the booking itself

    // If guest booking couldn't write directly to Firestore yet, also notify Spark team via Web3Forms
    if (!savedToCloud) {
      fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: '167f9925-cca6-4550-ac68-442b981f05a0',
          subject: `New Guest Tutoring Booking: ${d.childName} (${d.sessionDate})`,
          from_name: d.parentName,
          email: d.parentEmail,
          message: `Parent: ${d.parentName} (${d.parentEmail}${d.parentPhone ? `, ${d.parentPhone}` : ''})\nStudent: ${d.childName} (Grade ${d.grade})\nSubject: ${d.subject}\nSaturday: ${d.sessionDate}\nTimes: ${chosenSlotMeta.map((s) => `${s.start}–${s.end} PM`).join(', ')}\nLocation: ${locationLine}${noteCombined ? `\nNotes: ${noteCombined}` : ''}`,
        }),
      }).catch(() => {});
    }

    const ticketSlots = chosenSlotMeta.map((s) => ({ time: s.key, start: s.start, end: s.end }));
    const startsAt = sessionStartsAtMs(d.sessionDate);
    lastBooking = {
      token: manageToken,
      sessionDate: d.sessionDate,
      startsAt,
      slots: ticketSlots,
      childName: d.childName,
      grade: d.grade,
      subject: d.subject,
      topic: d.topic,
      parentName: d.parentName,
      parentEmail: d.parentEmail,
      location: locationLine,
    };

    saveBooking({
      token: manageToken,
      childName: d.childName,
      sessionDate: d.sessionDate,
      slots: ticketSlots,
      startsAt,
      grade: d.grade,
      subject: d.subject,
      topic: d.topic,
      parentName: d.parentName,
      parentEmail: d.parentEmail,
      location: locationLine,
    });

    showSuccess(lastBooking);
    renderMyBookings();
  } catch (err) {
    status.dataset.state = 'error';
    status.textContent = err?.message || 'Could not complete your booking. Please try again.';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Reserve my spot';
  } finally {
    submitting = false;
  }
});

function showSuccess(b) {
  const rs = ranges(b.slots);
  const timeText = rs.map((r) => `${r.from}–${r.to} PM`).join(', ');
  const dayLabel = weeklyDayLabel(b.sessionDate);
  $('[data-success-title]').textContent = `You’re booked, ${firstName(b.childName)}!`;
  $('[data-success-body]').textContent = `Your weekly spot is reserved for ${dayLabel} (${timeText}). Bring homework, worksheets, or questions.`;

  $('[data-ticket]').innerHTML = `
    <div><dt>Student</dt><dd>${escapeHtml(b.childName)} · Grade ${escapeHtml(b.grade)}</dd></div>
    <div><dt>Schedule</dt><dd>${dayLabel}</dd></div>
    <div><dt>Time</dt><dd>${escapeHtml(timeText)}</dd></div>
    <div><dt>Subject</dt><dd>${escapeHtml(b.subject)}${b.topic ? ` · ${escapeHtml(b.topic)}` : ''}</dd></div>
    <div><dt>Location</dt><dd>${escapeHtml(b.location)}</dd></div>
    <div><dt>Parent</dt><dd>${escapeHtml(b.parentName)} (${escapeHtml(b.parentEmail)})</dd></div>
  `;

  const manageUrl = `/booking?t=${encodeURIComponent(b.token)}`;
  $('[data-manage]').setAttribute('href', manageUrl);
  $('[data-cal]').innerHTML = calendarButton([b]);

  show('success');
  states.success.focus();
  states.success.scrollIntoView({ behavior: smooth, block: 'start' });
}

$('[data-copy-link]')?.addEventListener('click', async (e) => {
  if (!lastBooking) return;
  const btn = e.currentTarget;
  const full = `${location.origin}/booking?t=${encodeURIComponent(lastBooking.token)}`;
  try {
    await navigator.clipboard.writeText(full);
    btn.textContent = 'Copied ✓';
  } catch {
    btn.textContent = 'Couldn’t copy';
  }
  setTimeout(() => { btn.textContent = 'Copy link'; }, 2200);
});

$('[data-book-another]')?.addEventListener('click', () => {
  selected.clear();
  ['childName', 'school', 'topic'].forEach((n) => { if (form.elements[n]) form.elements[n].value = ''; });
  $$('input[name="grade"], input[name="subject"]', form).forEach((r) => { r.checked = false; });
  goStep(1, { push: false });
  loadDate(currentDate);
  show('form');
});

/* ---------------- Early Access 4-digit unlock ---------------- */
const lockInput = $('#book-lock-input');
lockInput?.addEventListener('input', () => {
  lockInput.value = lockInput.value.replace(/\D/g, '').slice(0, 4);
});
lockInput?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  $('#book-lock-unlock-btn').click();
});
$('#book-lock-unlock-btn')?.addEventListener('click', () => {
  const lock = getRequiredLock(currentSession?.sat);
  const status = $('#book-lock-status');
  const entered = (lockInput?.value || '').replace(/\D/g, '').slice(0, 4);
  if (!lock) return;
  if (!/^\d{4}$/.test(entered)) {
    status.dataset.state = 'error';
    status.textContent = 'Please enter all 4 digits.';
    return;
  }
  if (entered !== lock.code) {
    status.dataset.state = 'error';
    status.textContent = 'Incorrect 4-digit code. Please double-check and try again.';
    lockInput.select();
    return;
  }
  saveUnlockedCode(lock);
  status.textContent = '';
  lockInput.value = '';
  renderSlots();
  renderSummary();
});

/* ---------------- Waitlist for full times ---------------- */
const timesText = (keys) => ranges([...keys].sort().map((k) => SLOTS_META.find((m) => m.key === k)).filter(Boolean).map((m) => ({ ...m, time: m.key })))
  .map((r) => `${r.from}–${r.to} PM`).join(', ');
const sameName = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
const isMine = (e) => Boolean(signedInUser) && e.userId === signedInUser.uid;

/** This family's own places in line, or [] when they can't be read. */
async function fetchQueue() {
  if (!signedInUser) return [];
  try { return (await myWaitlist(await signedInUser.getIdToken())).filter(isQueued); } catch { return []; }
}

// Open spots are only kept for the line while the email bot is on to offer them. Otherwise nobody could book them.
let botStatus = null;
const offersOn = async () => Boolean((await (botStatus ||= getEmailBotStatus())).parentEmails);

function setWaitStatus(text, state = '') {
  const el = $('#wl-status');
  el.dataset.state = state;
  el.textContent = text;
}

function renderWaitlist() {
  const box = $('#book-waitlist-box');
  const locked = !currentSession || isLockedForVisitor(currentSession.sat);
  box.classList.toggle('hidden', locked || !waiting.size);
  $('.submit-bar', form).hidden = step === 1 && waiting.size > 0 && !selected.size; // the card has its own button
  if (locked || !waiting.size) return;
  $('#wl-title').textContent = `Join the waitlist for ${timesText(waiting)}`;
  $('#wl-text').textContent = currentSession.offers
    ? `When it’s your turn, we’ll email you and hold the spot for ${HOLD_HOURS} hours so you can claim it.`
    : 'We’ll email you if a weekly spot opens up at this time.';
  $('[data-wl-fields]').hidden = !signedInUser;
  const signin = $('[data-wl-signin]');
  signin.hidden = Boolean(signedInUser);
  signin.href = accountUrl();
}

function toggleWaiting(timeKey) {
  setWaitStatus('');
  const held = currentSession?.queue.find((e) => e.timeKey === timeKey && isMine(e) && hasOffer(e));
  if (held) {
    location.href = `/book?claim=${encodeURIComponent(held.id)}`;
    return;
  }
  if (currentSession?.queue.some((e) => e.timeKey === timeKey && isMine(e)) && !waiting.has(timeKey)) {
    setWaitStatus('You’re already on the waitlist for this time. You can add another student below, or see your place in line on your dashboard.');
  }
  if (waiting.has(timeKey)) waiting.delete(timeKey);
  else if (waiting.size >= MAX_BLOCKS) {
    setWaitStatus(`You can wait for up to ${MAX_BLOCKS} times per student.`, 'error');
    return;
  } else waiting.add(timeKey);
  renderSlots();
  if (waiting.size === 1 && waiting.has(timeKey)) $('#book-waitlist-box').scrollIntoView({ behavior: smooth, block: 'center' });
}

$('#wl-child')?.addEventListener('input', (e) => {
  const kid = savedKids.find((k) => sameName(k.name, e.target.value));
  if (!kid) return;
  if (kid.grade) $('#wl-grade').value = kid.grade;
  if (kid.subject) $('#wl-subject').value = kid.subject;
});

$('#wl-submit')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const studentName = $('#wl-child').value.trim();
  const grade = $('#wl-grade').value;
  const subject = $('#wl-subject').value;
  const missing = !nameOk(studentName) ? ['#wl-child', 'Please enter your child’s name.']
    : !grade ? ['#wl-grade', 'Please choose a grade.']
      : !subject ? ['#wl-subject', 'Please choose a subject.']
        : !$('#wl-confirm').checked ? ['#wl-confirm', 'Please confirm you’re the parent or guardian.'] : null;
  if (missing) {
    setWaitStatus(missing[1], 'error');
    $(missing[0]).focus();
    return;
  }
  btn.disabled = true;
  setWaitStatus('Adding you to the waitlist…', 'pending');
  try {
    if (!signedInUser || !db) throw new Error('offline');
    const times = [...waiting].sort();
    const email = (signedInUser.email || '').trim().toLowerCase();
    const parentName = signedInProfile?.name || signedInUser.displayName || '';
    // read the line again, and don't swallow a failure: joining twice would be unfair to everyone else
    const mine = (await myWaitlist(await signedInUser.getIdToken())).filter((x) => isQueued(x) && sameName(x.studentName, studentName) && !offerRanOut(x));
    const booked = (await fetchMyBookings(currentDate)).filter((b) => sameName(b.studentName, studentName));
    const label = (k) => SLOTS_META.find((m) => m.key === k).label;
    const repeat = times.find((k) => mine.some((x) => x.timeKey === k));
    const has = times.find((k) => booked.some((b) => b.time === label(k)));
    const problem = repeat ? `${studentName} is already on the waitlist for ${timesText([repeat])}.`
      : has ? `${studentName} is already booked for ${timesText([has])}.`
        : mine.length + times.length > MAX_BLOCKS ? `${studentName} can wait for up to ${MAX_BLOCKS} times, and is already waiting for ${mine.length}.` : '';
    if (problem) {
      setWaitStatus(problem, 'error');
      return;
    }
    const batch = fbFs.writeBatch(db);
    times.forEach((timeKey) => batch.set(fbFs.doc(fbFs.collection(db, 'bookings')), {
      type: 'mailing_list',
      status: 'waitlist',
      queued: true,
      timeKey,
      time: label(timeKey),
      dayOfWeek: weekdayOf(currentDate),
      offerExpiresAt: 0,
      userId: signedInUser.uid,
      parentName,
      parentEmail: email,
      studentName,
      grade,
      subject,
      requestedDate: currentDate,
      createdAt: fbFs.serverTimestamp(),
    }));
    await withTimeout(batch.commit(), 6000);
    if (currentSession.offers) sendAutoEmail('waitlist_join', { name: parentName, email, studentName, times });
    waiting.clear();
    $('#wl-child').value = '';
    $('#wl-confirm').checked = false;
    await loadDate(currentDate, { preserveSelected: true });
    const places = times.map((k) => currentSession.queue.find((x) => x.timeKey === k && sameName(x.studentName, studentName))?.place);
    setWaitStatus(`${studentName} is on the waitlist for ${timesText(times)}${times.length === 1 && places[0] ? ` (number ${places[0]} in line)` : ''}. You can see your place or leave the line on your dashboard.`, 'success');
  } catch {
    setWaitStatus('That didn’t go through. Please try again, or email Fctofigh@gmail.com.', 'error');
  } finally {
    btn.disabled = false;
  }
});

/* ---------------- Claiming an offered spot: /book?claim=<waitlist entry> ---------------- */
const claimId = /^[A-Za-z0-9_-]{6,64}$/.test(new URLSearchParams(location.search).get('claim') || '') ? new URLSearchParams(location.search).get('claim') : '';

function claimMessage(title, text, actions = '') {
  const box = $('[data-claim]');
  box.innerHTML = `<h4>${escapeHtml(title)}</h4><p>${escapeHtml(text)}</p>${actions}<p class="status-msg" data-claim-status role="alert"></p>`;
  box.hidden = false;
  box.scrollIntoView({ behavior: smooth, block: 'center' });
}

async function renderClaim() {
  if (!claimId) return;
  if (!signedInUser) {
    claimMessage('Log in to claim your spot', 'Use the same account you joined the waitlist with.', `<a class="button button-gold" href="/account?tab=login&amp;next=book&amp;claim=${encodeURIComponent(claimId)}">Log in</a>`);
    return;
  }
  let entry;
  try {
    const snap = await withTimeout(fbFs.getDoc(fbFs.doc(db, 'bookings', claimId)), 5000);
    entry = snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (err) {
    if (err?.code === 'permission-denied') {
      claimMessage('This spot is held for another account', 'Log in with the account you joined the waitlist with to claim it.');
      return;
    }
    claimMessage('We couldn’t load your spot', 'Check your connection and refresh the page.');
    return;
  }
  if (!entry || !isQueueRecord(entry)) {
    claimMessage('This spot was already claimed', 'If you claimed it, you’ll see it on your dashboard.', '<a class="button" href="/account">Open dashboard</a>');
    return;
  }
  if (!isMine(entry)) {
    claimMessage('This spot is held for another account', 'Log in with the account you joined the waitlist with to claim it.');
    return;
  }
  if (!isQueued(entry) || !hasOffer(entry)) {
    const ended = !isQueued(entry) || offerRanOut(entry);
    claimMessage(ended ? 'This spot is no longer held' : 'It isn’t your turn yet', ended
      ? `The ${HOLD_HOURS} hours ran out, so it went to the next family. You can join the waitlist again below.`
      : 'We’ll email you when a spot opens up for you.');
    return;
  }
  const until = new Date(entry.offerExpiresAt).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  claimMessage(`A ${timesText([entry.timeKey])} spot is ready for ${firstName(entry.studentName)}`,
    `It’s yours every week, starting ${fmtDay(entry.offerDate)}. We’re holding it until ${until}.`,
    '<button class="button button-gold" type="button" data-claim-go>Claim this spot</button>');
  $('[data-claim-go]').addEventListener('click', (e) => claimSpot(entry, e.currentTarget));
}

async function claimSpot(entry, btn) {
  const status = $('[data-claim-status]');
  btn.disabled = true;
  btn.textContent = 'Claiming…';
  try {
    if (!hasOffer(entry)) { await renderClaim(); return; }
    const meta = SLOTS_META.find((m) => m.key === entry.timeKey);
    const mine = (await fetchMyBookings(entry.offerDate)).filter((b) => sameName(b.studentName, entry.studentName));
    const problem = mine.some((b) => b.time === meta.label) ? `${entry.studentName} is already booked for this time.`
      : mine.length >= MAX_BLOCKS ? `${entry.studentName} already has ${MAX_BLOCKS} blocks, which is the limit. Cancel one first, then claim this spot.` : '';
    if (problem) {
      status.dataset.state = 'error';
      status.textContent = problem;
      btn.disabled = false;
      btn.textContent = 'Claim this spot';
      return;
    }
    const manageToken = makeToken();
    const locationLine = formatLocationLine(sessionDocsByDate.get(entry.offerDate)?.location || '', siteConfig);
    // both or neither: the booking is saved and the family leaves the line. It fails if the entry is already gone.
    await withTimeout(fbFs.runTransaction(db, async (tx) => {
      const ref = fbFs.doc(db, 'bookings', entry.id);
      const now = await tx.get(ref);
      if (!now.exists() || !hasOffer(now.data())) throw new Error('gone');
      tx.set(fbFs.doc(fbFs.collection(db, 'bookings')), {
        type: 'tutoring',
        manageToken,
        guest: false,
        userId: entry.userId,
        parentName: entry.parentName,
        parentEmail: entry.parentEmail,
        parentPhone: '',
        date: entry.offerDate,
        startDate: entry.offerDate,
        time: meta.label,
        timeKey: meta.key,
        recurring: true,
        dayOfWeek: weekdayOf(entry.offerDate),
        studentName: entry.studentName,
        grade: entry.grade,
        subject: entry.subject,
        topic: '',
        school: '',
        firstTime: false,
        photoOk: false,
        note: '',
        location: locationLine,
        createdAt: fbFs.serverTimestamp(),
      });
      tx.delete(ref);
    }), 8000);
    sendAutoEmail('booking_confirm', { manageToken });
    lastBooking = {
      token: manageToken,
      childName: entry.studentName,
      sessionDate: entry.offerDate,
      startsAt: sessionStartsAtMs(entry.offerDate),
      slots: [{ time: meta.key, start: meta.start, end: meta.end }],
      grade: entry.grade,
      subject: entry.subject,
      topic: '',
      parentName: entry.parentName,
      parentEmail: entry.parentEmail,
      location: locationLine,
    };
    saveBooking(lastBooking);
    $('[data-claim]').hidden = true;
    history.replaceState(history.state, '', '/book');
    showSuccess(lastBooking);
    renderMyBookings();
  } catch (err) {
    if (err?.message === 'gone') { await renderClaim(); return; }
    status.dataset.state = 'error';
    status.textContent = 'That didn’t go through. Please check your dashboard, then try again.';
    btn.disabled = false;
    btn.textContent = 'Claim this spot';
  }
}

/* ---------------- Booking needs an account ---------------- */
const accountUrl = () => {
  const times = [...selected, ...waiting].sort().join(',');
  return `/account?tab=signup&next=book${times ? `&times=${times}` : ''}`;
};

function showAccountNeed() {
  $('[data-need-account]').hidden = Boolean(signedInUser);
  $$('[data-make-account]').forEach((a) => { a.hidden = Boolean(signedInUser); });
}

/* ---------------- Upcoming blocked / no-tutoring dates ---------------- */
function getUpcomingBlockedDates() {
  const mainDay = Number(siteConfig.defaultDay) === 0 ? 0 : 6;
  const today = todayYMD();
  const candidates = new Set();
  const first = upcomingDay(mainDay);
  for (let i = 0; i < 8; i++) candidates.add(addDays(first, i * 7));
  OFF_DATES.forEach((d) => { if (d >= today) candidates.add(d); });
  sessionDocsByDate.forEach((doc, dateKey) => {
    if (dateKey >= today && doc.closed === true) candidates.add(dateKey);
  });
  return Array.from(candidates)
    .filter((date) => {
      if (date < today) return false;
      const ov = sessionDocsByDate.get(date);
      if (ov && typeof ov.closed === 'boolean') return ov.closed;
      return weekdayOf(date) === mainDay && isClosedDay(date, undefined, mainDay);
    })
    .sort((a, b) => a.localeCompare(b));
}

/* ---------------- Load weekly recurring slots (always open!) ---------------- */
async function loadDate(date, { preserveSelected = false } = {}) {
  currentDate = date;
  if (!preserveSelected) {
    selected.clear();
    waiting.clear();
  }
  const sat = thisSaturday;
  if (!sat) return;

  let counts, queue, offers;
  try {
    [counts, queue, offers] = await Promise.all([getAvailability(sat.date), fetchQueue(), offersOn()]);
  } catch {
    showLoadError(); // never guess that a time is open
    return;
  }
  const slots = SLOTS_META.map((m) => {
    const cap = Number(sat.slotsCap?.[m.label] ?? siteConfig.defaultCapacity ?? 4);
    return { time: m.key, label: m.label, start: m.start, end: m.end, cap, remaining: Math.max(0, cap - counts.taken[m.key] - (offers ? counts.waiting[m.key] : 0)) };
  });

  currentSession = { sat, slots, queue, offers };
  $('[data-session-card]').hidden = false;
  $('[data-when]').textContent = weeklyDayLabel(sat.date);
  const locLine = formatLocationLine(sat.location, siteConfig);
  const whereEl = $('[data-where]');
  if (whereEl) whereEl.textContent = locLine.split('·')[0].trim();

  const noticeEl = $('[data-countdown-label]');
  if (noticeEl) {
    const blocked = getUpcomingBlockedDates();
    if (blocked.length) {
      const labels = blocked.slice(0, 4).map((d) => {
        const reason = sessionDocsByDate.get(d)?.closedReason;
        return reason ? `${fmtDay(d, true)} (${reason})` : fmtDay(d, true);
      }).join(', ') + (blocked.length > 4 ? ` and ${blocked.length - 4} more` : '');
      noticeEl.textContent = `No tutoring on ${labels}. Sign up once below — your weekly spot repeats every week until you cancel.`;
    } else {
      noticeEl.textContent = 'Sign up once — your weekly spot repeats every week until you cancel.';
    }
  }

  renderMyBookings();
  renderSlots();
  renderSummary();
  if (states.success.hidden) show('form');
}

/* ---------------- Links to /book#cancel open the cancel help ---------------- */
function openCancel() {
  if (location.hash === '#cancel') {
    const el = $('#cancel');
    if (el) {
      el.open = true;
      el.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
  }
}
openCancel();
addEventListener('hashchange', openCancel);

/* ---------------- Optional Firebase Auth prefill (when signed in) ---------------- */
function applySignedInPrefill() {
  if (!signedInUser) return;
  const setVal = (sel, v) => { const el = $(sel); if (el && !el.value && v) el.value = v; };
  setVal('#parentName', signedInProfile?.name || signedInUser.displayName || '');
  setVal('#parentEmail', signedInUser.email || '');

  const kids = Array.isArray(signedInProfile?.savedStudents) ? signedInProfile.savedStudents.filter((k) => k?.name) : [];
  savedKids = kids;
  $('#wl-kids').innerHTML = kids.map((k) => `<option value="${escapeHtml(k.name)}"></option>`).join('');
  if (kids.length === 1 && !$('#wl-child').value) {
    $('#wl-child').value = kids[0].name;
    $('#wl-child').dispatchEvent(new Event('input'));
  }
  const box = $('[data-saved-kids]');
  if (box && kids.length) {
    box.hidden = false;
    box.innerHTML = '<span>Saved students:</span>';
    kids.forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'saved-kid';
      b.textContent = `${k.name}${k.grade ? ` (Gr. ${k.grade})` : ''}`;
      b.addEventListener('click', () => {
        $('#childName').value = k.name;
        if (k.school) $('#school').value = k.school;
        const g = $(`#g-${k.grade}`);
        if (g) { g.checked = true; g.dispatchEvent(new Event('change', { bubbles: true })); }
        if (k.subject) {
          const subRadio = $$(`input[name="subject"]`).find((r) => r.value === k.subject);
          if (subRadio) { subRadio.checked = true; subRadio.dispatchEvent(new Event('change', { bubbles: true })); }
        }
        $('#childName').dispatchEvent(new Event('input', { bubbles: true }));
        $$('.saved-kid', box).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      });
      box.appendChild(b);
    });
    if (kids.length === 1 && !$('#childName').value) $('.saved-kid', box)?.click();
  }

  const hint = $('[data-account-hint]');
  if (hint) {
    hint.innerHTML = `Signed in as <b>${escapeHtml(signedInUser.email)}</b>. This booking will be saved to <a href="/account">your dashboard</a>.`;
  }
}

/* ---------------- Boot ---------------- */
onNewWeek(async () => {
  if (submitting || !states.success.hidden || !(await fetchScheduleFromFirestore())) return;
  await loadDate(currentDate);
  if (!states.form.hidden) goStep(1, { push: false, scroll: false });
});

function showLoadError() {
  $('[data-msg-title]').textContent = 'We couldn’t load this Saturday’s times';
  $('[data-msg-body]').textContent = 'Check your connection and try again. If it keeps happening, email Fctofigh@gmail.com and we’ll book you in.';
  $('[data-msg-actions]').innerHTML = '<button class="button button-gold" type="button" onclick="location.reload()">Try again</button><a class="button" href="mailto:Fctofigh@gmail.com">Email us</a>';
  show('message');
}

(async () => {
  if (!(await fetchScheduleFromFirestore())) {
    markAuthKnown();
    showLoadError();
    return;
  }
  await loadDate(currentDate);
  // times picked on the dashboard arrive as /book?times=13:00,13:30
  if (!currentSession) { markAuthKnown(); return; }
  const picked = (new URLSearchParams(location.search).get('times') || '').split(',');
  currentSession?.slots.filter((s) => picked.includes(s.time) && s.remaining > 0).slice(0, MAX_BLOCKS).forEach((s) => selected.add(s.time));
  currentSession?.slots.filter((s) => picked.includes(s.time) && s.remaining <= 0).slice(0, MAX_BLOCKS).forEach((s) => waiting.add(s.time));
  renderSlots();
  renderSummary();

  try {
    const ok = await withTimeout(initFirebase(), 4000);
    if (ok && auth && fbAuth) {
      fbAuth.onAuthStateChanged(auth, async (user) => {
        signedInUser = user;
        if (user && db && fbFs) {
          try {
            const snap = await withTimeout(fbFs.getDoc(fbFs.doc(db, 'users', user.uid)), 4000);
            signedInProfile = snap.exists()
              ? snap.data()
              : { name: user.displayName || '', email: user.email || '', role: 'parent' };
            if ((user.email || '').toLowerCase() === 'fctofigh@gmail.com') signedInProfile.role = 'admin';
          } catch {
            signedInProfile = { name: user.displayName || '', email: user.email || '', role: 'parent' };
          }
          applySignedInPrefill();
          renderSlots();
        }
        markAuthKnown();
        if (user && currentSession) currentSession.queue = await fetchQueue();
        showAccountNeed();
        renderSlots();
        renderClaim();
      });
    }
  } catch { /* offline: booking will ask them to sign in */ }
})().catch((err) => {
  console.error(err);
  if (!states.loading.hidden) showLoadError(); // never leave the page stuck on its placeholder
});
