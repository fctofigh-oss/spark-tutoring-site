import { fmtDay, fmtTime, onNewWeek } from './_session.js';
import { addDays, isClosedDay, OFF_DATES, todayYMD, upcomingDay, weekdayOf } from '../schedule.js';
import { ranges, minutesLabel, calendarButton, savedBookings, saveBooking, forgetSession, escapeHtml, firstName } from './_extras.js';
import { setPortalUser } from './_portal-header.js';
import { sendAutoEmail } from './_email.js';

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
      // Only the settings and the session days: the same collection also holds team and gallery photos.
      const col = fbFs.collection(db, 'sessions');
      const [cfgSnap, daySnap] = await withTimeout(Promise.all([
        fbFs.getDoc(fbFs.doc(db, 'sessions', CONFIG_DOC_ID)),
        fbFs.getDocs(fbFs.query(col, fbFs.where(fbFs.documentId(), '>=', '2'), fbFs.where(fbFs.documentId(), '<', '3'))),
      ]), 4500);
      [...(cfgSnap.exists() ? [cfgSnap] : []), ...daySnap.docs].forEach((d) => {
        const data = { id: d.id, ...d.data() };
        if (d.id === CONFIG_DOC_ID || data.type === 'config') {
          cfg = { ...DEFAULT_CONFIG, ...data };
        } else if (data.date || /^\d{4}-\d{2}-\d{2}$/.test(d.id)) {
          const dateKey = data.date || d.id;
          nextDocs.set(dateKey, { ...data, date: dateKey });
        }
      });
      siteConfig = cfg;
      sessionDocsByDate = nextDocs;
      rebuildSaturday();
      return true;
    }
  } catch { /* offline or blocked */ }
  return false;
}

async function fetchBookingsForDate(date) {
  const local = readLS(STORAGE_KEYS.localBookings, []);
  let remote = [];
  let remoteOk = false;
  try {
    const ok = await withTimeout(initFirebase(), 3500);
    if (ok && db && fbFs) {
      const [dateSnap, recSnap] = await withTimeout(Promise.all([
        fbFs.getDocs(fbFs.query(fbFs.collection(db, 'bookings'), fbFs.where('date', '==', date))),
        fbFs.getDocs(fbFs.query(fbFs.collection(db, 'bookings'), fbFs.where('recurring', '==', true))),
      ]), 4500);
      const byId = new Map();
      dateSnap.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
      recSnap.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
      remote = [...byId.values()];
      remoteOk = true;
    }
  } catch { /* fallback to local if Firestore rules restrict guest reads or offline */ }

  const combined = new Map();
  // when the live list loaded, a device copy only counts if it never reached the database
  local.forEach((b) => { if (b?.id && (!remoteOk || String(b.id).startsWith('local_'))) combined.set(b.id, b); });
  remote.forEach((b) => { if (b?.id) combined.set(b.id, b); });

  return [...combined.values()].filter((b) => {
    if ((b.type || 'tutoring') !== 'tutoring') return false;
    if (b.status === 'cancelled') return false;
    if (b.recurring) {
      const start = b.startDate || b.date || '';
      if (start && start > date) return false;
      if (Array.isArray(b.cancelledDates) && b.cancelledDates.includes(date)) return false;
      return true;
    }
    return b.date === date;
  });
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
  const wlBox = $('#book-waitlist-box');
  const hint = $('[data-slot-hint]');
  lockBox?.classList.toggle('hidden', !locked);
  wlBox?.classList.add('hidden');

  if (locked) {
    const lock = getRequiredLock(currentSession.sat);
    $('#book-lock-title').textContent = lock?.scope === 'day'
      ? `Early Access Only · ${formatDateShort(currentDate)}`
      : 'Early Access Sessions Locked';
    slotWrap.innerHTML = '';
    if (hint) hint.hidden = true;
    submitBtn.disabled = true;
    return;
  }

  submitBtn.disabled = false;
  if (hint) {
    hint.hidden = false;
    hint.textContent = 'All times are PM. Sign up once — your weekly spot repeats every week until you cancel.';
  }

  const existing = new Map($$('.slot', slotWrap).map((b) => [b.dataset.time, b]));
  if (existing.size !== currentSession.slots.length) slotWrap.innerHTML = '';

  let totalRemaining = 0;
  currentSession.slots.forEach((s) => {
    totalRemaining += s.remaining;
    let b = existing.get(s.time);
    if (!b || !slotWrap.contains(b)) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot';
      b.dataset.time = s.time;
      b.innerHTML = `<span class="slot-time">${s.start}–${s.end}</span><span class="slot-left"></span>`;
      b.addEventListener('click', () => toggleSlot(s.time));
      slotWrap.append(b);
    }
    const full = s.remaining <= 0 && !selected.has(s.time);
    b.disabled = full;
    b.setAttribute('aria-pressed', String(selected.has(s.time)));
    $('.slot-left', b).textContent = full ? 'Full' : `${s.remaining} ${s.remaining === 1 ? 'spot' : 'spots'} left`;
    b.setAttribute('aria-label', `${s.start} to ${s.end} PM, ${full ? 'full' : `${s.remaining} spot${s.remaining === 1 ? '' : 's'} left`}${selected.has(s.time) ? ', selected' : ''}`);
  });

  if (totalRemaining === 0 && wlBox) {
    wlBox.classList.remove('hidden');
    if (signedInProfile?.name && !$('#bwl-name').value) $('#bwl-name').value = signedInProfile.name;
    if (signedInUser?.email && !$('#bwl-email').value) $('#bwl-email').value = signedInUser.email;
  }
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

    const activeBookings = await fetchBookingsForDate(d.sessionDate);
    const chosenSlotMeta = d.slots.map((k) => SLOTS_META.find((m) => m.key === k)).filter(Boolean);

    // the same student can't hold a block twice, or more than the limit
    const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
    const mine = activeBookings.filter((b) => same(b.parentEmail, d.parentEmail) && same(b.studentName, d.childName));
    const repeat = chosenSlotMeta.find((m) => mine.some((b) => b.time === m.label));
    if (repeat) throw new Error(`${d.childName} is already booked for ${repeat.start}–${repeat.end} PM.`);
    if (mine.length + chosenSlotMeta.length > MAX_BLOCKS) {
      throw new Error(`${d.childName} already has ${mine.length} block${mine.length === 1 ? '' : 's'}. The limit is ${MAX_BLOCKS} per student.`);
    }

    for (const sMeta of chosenSlotMeta) {
      const cap = Number(currentSession.sat.slotsCap?.[sMeta.label] ?? siteConfig.defaultCapacity ?? 4);
      const taken = activeBookings.filter((b) => b.time === sMeta.label).length;
      if (taken >= cap) {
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
    } catch {
      // Fallback: keep local booking record and send Web3Forms notification so team always gets it
    }
    if (!savedToCloud) {
      docsToSave.forEach((entry, idx) => {
        localList.push({ id: `local_${Date.now()}_${idx}`, ...entry, createdAt: Date.now() });
      });
    }
    writeLS(STORAGE_KEYS.localBookings, localList);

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

/* ---------------- Full-slots mailing list ---------------- */
$('#bwl-submit')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const name = ($('#bwl-name')?.value || '').trim();
  const email = ($('#bwl-email')?.value || '').trim().toLowerCase();
  const status = $('#bwl-status');
  if (!name || !emailOk(email)) {
    status.dataset.state = 'error';
    status.textContent = 'Please enter your name and a valid email address.';
    return;
  }
  status.dataset.state = 'pending';
  status.textContent = 'Adding you to the mailing list…';
  btn.disabled = true;
  try {
    if (!(await initFirebase()) || !db) throw new Error('offline');
    await fbFs.addDoc(fbFs.collection(db, 'bookings'), {
      type: 'mailing_list',
      status: 'waitlist',
      userId: signedInUser?.uid || `guest:${email}`,
      parentName: name,
      parentEmail: email,
      requestedDate: currentDate,
      createdAt: fbFs.serverTimestamp(),
    });
    sendAutoEmail('waitlist_join', { name, email });
    status.dataset.state = 'success';
    status.textContent = 'You’re on the mailing list! We’ll email you as soon as spots open up.';
  } catch {
    btn.disabled = false;
    status.dataset.state = 'error';
    status.textContent = 'That didn’t go through. Please try again, or email Fctofigh@gmail.com.';
  }
});

/* ---------------- Booking needs an account ---------------- */
const accountUrl = () => `/account?tab=signup&next=book${selected.size ? `&times=${[...selected].sort().join(',')}` : ''}`;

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
  }
  const sat = thisSaturday;
  if (!sat) return;

  const bookings = await fetchBookingsForDate(sat.date);
  const slots = SLOTS_META.map((m) => {
    const cap = Number(sat.slotsCap?.[m.label] ?? siteConfig.defaultCapacity ?? 4);
    const taken = bookings.filter((b) => b.time === m.label).length;
    return { time: m.key, label: m.label, start: m.start, end: m.end, cap, remaining: Math.max(0, cap - taken) };
  });

  currentSession = { sat, slots };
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
      }).join(', ');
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

/* ---------------- Cancel by parent name or email (no sign-in needed) ---------------- */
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

const cancelForm = $('[data-cancel-form]');
const cancelStatus = $('[data-cancel-status]');
let cancelArmed = false;
let cancelTimer;

cancelForm?.elements.parentName.addEventListener('input', () => {
  cancelArmed = false;
  cancelForm.querySelector('button').textContent = 'Cancel booking';
});

cancelForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = cancelForm.querySelector('button');
  const queryVal = cancelForm.elements.parentName.value.trim().toLowerCase();
  if (queryVal.length < 2) {
    cancelStatus.dataset.state = 'error';
    cancelStatus.textContent = 'Please enter the parent name or email you booked with.';
    return;
  }
  if (!cancelArmed) {
    cancelArmed = true;
    btn.textContent = 'Confirm cancellation';
    btn.classList.add('is-armed');
    clearTimeout(cancelTimer);
    cancelTimer = setTimeout(() => {
      if (cancelArmed) {
        cancelArmed = false;
        btn.textContent = 'Cancel booking';
        btn.classList.remove('is-armed');
        cancelStatus.textContent = '';
      }
    }, 4500);
    cancelStatus.dataset.state = 'pending';
    cancelStatus.textContent = 'Press again to confirm cancellation.';
    return;
  }

  clearTimeout(cancelTimer);
  cancelArmed = false;
  btn.disabled = true;
  btn.classList.remove('is-armed');
  btn.textContent = 'Cancelling…';

  try {
    const active = await fetchBookingsForDate(currentDate);
    const matches = active.filter((b) =>
      (b.parentName || '').trim().toLowerCase() === queryVal ||
      (b.parentEmail || '').trim().toLowerCase() === queryVal
    );
    const families = new Set(matches.map((b) => (b.parentEmail || '').trim().toLowerCase()));
    if (families.size > 1) {
      cancelStatus.dataset.state = 'error';
      cancelStatus.textContent = 'More than one family booked under that name. Please enter the email you booked with instead.';
    } else if (!matches.length) {
      cancelStatus.dataset.state = 'error';
      cancelStatus.innerHTML = `No weekly booking found under that name or email. Need help? Email <a href="mailto:Fctofigh@gmail.com">Fctofigh@gmail.com</a>.`;
    } else {
      // only say "cancelled" if the live booking was really removed
      const live = matches.filter((m) => !String(m.id).startsWith('local_'));
      if (live.length) {
        if (!(await withTimeout(initFirebase(), 4000)) || !db) throw new Error('offline');
        await withTimeout(Promise.all(live.map((m) => {
          const ref = fbFs.doc(db, 'bookings', m.id);
          // an older every-week booking only skips this session
          return m.recurring
            ? fbFs.setDoc(ref, { cancelledDates: [...(m.cancelledDates || []), currentDate] }, { merge: true })
            : fbFs.deleteDoc(ref);
        })), 6000);
        const sample = live[0];
        const email = (sample?.parentEmail || '').trim().toLowerCase();
        if (email) {
          try {
            await fbFs.addDoc(fbFs.collection(db, 'bookings'), {
              type: 'mailing_list',
              status: 'cancelled',
              parentName: sample.parentName || 'Parent',
              parentEmail: email,
              studentName: sample.studentName || '',
              grade: sample.grade || '',
              cancelledDate: currentDate,
              cancelledTime: sample.time || '',
              cancelledBy: 'parent',
              cancelledAt: Date.now(),
              createdAt: fbFs.serverTimestamp(),
            });
          } catch { /* non-blocking */ }
        }
      }
      const matchIds = new Set(matches.map((m) => m.id));
      const localList = readLS(STORAGE_KEYS.localBookings, []).filter((b) => !matchIds.has(b.id));
      writeLS(STORAGE_KEYS.localBookings, localList);
      forgetSession(currentDate);
      cancelStatus.dataset.state = 'success';
      cancelStatus.textContent = matches.length > 1
        ? `Done. ${matches.length} weekly booked blocks were cancelled.`
        : `Done. Your weekly booking was cancelled.`;
      cancelForm.reset();
      await loadDate(currentDate);
    }
  } catch {
    cancelStatus.dataset.state = 'error';
    cancelStatus.innerHTML = 'Could not cancel right now. Please email <a href="mailto:Fctofigh@gmail.com">Fctofigh@gmail.com</a>.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Cancel booking';
  }
});

/* ---------------- Optional Firebase Auth prefill (when signed in) ---------------- */
function applySignedInPrefill() {
  if (!signedInUser) return;
  const setVal = (sel, v) => { const el = $(sel); if (el && !el.value && v) el.value = v; };
  setVal('#parentName', signedInProfile?.name || signedInUser.displayName || '');
  setVal('#parentEmail', signedInUser.email || '');

  const kids = Array.isArray(signedInProfile?.savedStudents) ? signedInProfile.savedStudents.filter((k) => k?.name) : [];
  savedKids = kids;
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
  const picked = (new URLSearchParams(location.search).get('times') || '').split(',');
  currentSession?.slots.filter((s) => picked.includes(s.time) && s.remaining > 0).slice(0, MAX_BLOCKS).forEach((s) => selected.add(s.time));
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
        showAccountNeed();
      });
    }
  } catch { /* offline: booking will ask them to sign in */ }
})().catch((err) => {
  console.error(err);
  if (!states.loading.hidden) showLoadError(); // never leave the page stuck on its placeholder
});
