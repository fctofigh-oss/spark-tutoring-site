import { getSession, fmtDay, fmtTime, testNowParam } from './_session.js';
import { ranges, minutesLabel, calendarRow, savedBookings, saveBooking, forgetSession, firstName, escapeHtml } from './_extras.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
const states = Object.fromEntries($$('[data-state]').map((el) => [el.dataset.state, el]));
const form = states.form;
const slotWrap = $('[data-slots]');
const submitBtn = $('[data-submit]');
const formStatus = $('[data-form-status]');
const backBtn = $('[data-back]');

/* ---------------- steps: times → student → parent ---------------- */
const STEP_FIELDS = { 1: ['slots'], 2: ['childName', 'grade', 'subject'], 3: ['parentName', 'parentEmail', 'parentPhone', 'confirm'] };
const LAST = 3;
let step = 1;
const stepOf = (name) => Number(Object.keys(STEP_FIELDS).find((k) => STEP_FIELDS[k].includes(name)) || 1);

function goStep(n, { push = true, scroll = true } = {}) {
  step = n;
  $$('fieldset[data-step]', form).forEach((f) => { f.hidden = Number(f.dataset.step) !== n; });
  $$('[data-step-tab]').forEach((li) => {
    const k = Number(li.dataset.stepTab);
    li.classList.toggle('is-done', k < n);
    if (k === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    $('button', li).disabled = k >= n; // you can jump back to a finished step, not ahead
  });
  backBtn.hidden = n === 1;
  submitBtn.textContent = n === LAST ? 'Confirm booking' : 'Continue';
  formStatus.removeAttribute('data-state');
  formStatus.textContent = '';
  if (push) history.pushState({ bookStep: n }, '');
  setGlow();
  if (scroll) {
    const top = $('[data-steps]').getBoundingClientRect().top;
    if (top < 70 || top > innerHeight * 0.4) $('[data-steps]').scrollIntoView({ behavior: smooth, block: 'start' });
    // on touch screens, don't pop the keyboard up on every page
    if (n > 1 && matchMedia('(pointer: fine)').matches) setTimeout(() => $(`fieldset[data-step="${n}"] input:not([type=radio]):not([type=checkbox])`)?.focus({ preventScroll: true }), 300);
  }
}
// Going back (Back button, a finished step's tab, or an error on an earlier page) rewinds the
// browser history to match, so the browser's own Back never lands on a step ahead of you.
let ignorePops = 0;
history.scrollRestoration = "manual"; // we scroll for each step ourselves; stop the browser jumping on history.go()
function rewind(delta) { if (delta < 0) { ignorePops++; history.go(delta); } }
function backTo(n) { const delta = n - step; goStep(n, { push: false }); rewind(delta); }
backBtn.addEventListener('click', () => backTo(step - 1));
$$('[data-step-tab] button').forEach((b) => b.addEventListener('click', () => backTo(Number(b.closest('li').dataset.stepTab))));
// the browser's own Back button walks back through the steps
history.replaceState({ bookStep: 1 }, '');
goStep(1, { push: false, scroll: false });
addEventListener('popstate', (e) => {
  if (ignorePops) { ignorePops--; return; }
  if (states.form.hidden) return;
  goStep(e.state?.bookStep || 1, { push: false });
});

let session = null;
let selected = new Set();
let lastBooking = null;
let submitting = false;
let skew = 0; // server clock minus device clock

function show(name) {
  for (const [k, el] of Object.entries(states)) el.hidden = k !== name;
}

/* ---------------- session line ---------------- */
let cdTimer;
function startCountdown(target, label) {
  $('[data-session-card]').hidden = false;
  $('[data-countdown-label]').textContent = label;
  // reload the moment sign-ups open or close
  clearTimeout(cdTimer);
  const ms = target - (Date.now() + skew);
  if (ms > 0 && ms < 2 ** 31 - 1 && !testNowParam()) cdTimer = setTimeout(() => load(true), ms + 1500);
}

/* ---------------- slots ---------------- */
function renderSlots() {
  const existing = new Map($$('.slot', slotWrap).map((b) => [b.dataset.time, b]));
  const max = session.maxBlocks;
  session.slots.forEach((s) => {
    let b = existing.get(s.time);
    if (!b) {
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
    $('.slot-left', b).textContent = full ? 'Full' : `${s.remaining} ${s.remaining === 1 ? 'spot' : 'spots'}`;
    b.setAttribute('aria-label', `${s.start} to ${s.end} PM, ${full ? 'full' : `${s.remaining} spot${s.remaining === 1 ? '' : 's'} left`}${selected.has(s.time) ? ', selected' : ''}`);
  });
  $('[data-slot-hint]').textContent = `All times are PM. Each block is 30 minutes; choose up to ${max}.`;
}

function toggleSlot(time) {
  if (selected.has(time)) selected.delete(time);
  else {
    if (selected.size >= session.maxBlocks) {
      setError('slots', `You can pick up to ${session.maxBlocks} blocks per student.`);
      return;
    }
    selected.add(time);
  }
  setError('slots', '');
  renderSlots();
  renderSummary();
  setGlow($(`.slot[data-time="${time}"]`, slotWrap), selected.has(time));
}

// Picking times brightens the sky behind the page: a little more for each block.
var lastGlow = -1; // var: goStep() calls setGlow() before this line runs
function setGlow(from = null, added = false) {
  const level = !states.form.hidden && session ? (selected.size / session.maxBlocks) * (step === 1 ? 1 : 0.4) : 0;
  if (level === lastGlow && !from) return;
  lastGlow = level;
  const detail = { level };
  if (from) {
    const r = from.getBoundingClientRect();
    detail.x = (r.left + r.width / 2) / innerWidth;
    detail.y = (r.top + r.height / 2) / innerHeight;
    detail.added = added;
  }
  dispatchEvent(new CustomEvent('spark:glow', { detail }));
  document.documentElement.style.setProperty('--sky-glow', level.toFixed(3)); // CSS fallback without the 3D sky
}

function renderSummary() {
  setGlow();
  const chosen = session.slots.filter((s) => selected.has(s.time));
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
  // Radio groups and the slot grid describe the error on the group; single inputs on the input.
  const target = field.matches('fieldset') ? field : $('[data-slots]', field) || $(`[name="${name}"]`, field);
  if (target) { target.setAttribute('aria-invalid', msg ? 'true' : 'false'); target.setAttribute('aria-describedby', err.id); }
}

const twoWords = (v) => v.trim().length >= 2; // full name; single-word names are fine
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

function collect() {
  const fd = new FormData(form);
  return {
    sessionDate: session.sessionDate,
    slots: [...selected].sort(),
    childName: (fd.get('childName') || '').trim(),
    grade: fd.get('grade') || '',
    subject: fd.get('subject') || '',
    topic: (fd.get('topic') || '').trim(),
    school: (fd.get('school') || '').trim(),
    firstTime: fd.get('firstTime') === 'on',
    parentName: (fd.get('parentName') || '').trim(),
    parentEmail: (fd.get('parentEmail') || '').trim(),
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
    childName: twoWords(d.childName) ? '' : 'Please enter your child’s full name.',
    grade: d.grade ? '' : 'Please choose a grade.',
    subject: d.subject ? '' : 'Please choose a subject.',
    parentName: twoWords(d.parentName) ? '' : 'Please enter your full name.',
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

// Clear an error as soon as the field is fixed; mark steps complete live.
form.addEventListener('input', (e) => {
  const field = e.target.closest('[data-field]');
  if (field?.classList.contains('has-error')) {
    const name = field.dataset.field;
    const d = collect();
    const ok = { childName: twoWords(d.childName), parentName: twoWords(d.parentName), parentEmail: emailOk(d.parentEmail), grade: !!d.grade, subject: !!d.subject, confirm: d.confirm, parentPhone: !d.parentPhone || /^[+()\d\s.-]{7,30}$/.test(d.parentPhone) }[name];
    if (ok) setError(name, '');
  }
  validate(false);
});
form.addEventListener('focusout', (e) => {
  const name = e.target.name;
  if (!['childName', 'parentName', 'parentEmail', 'parentPhone'].includes(name) || !e.target.value) return;
  const d = collect();
  const msg = {
    childName: twoWords(d.childName) ? '' : 'Please enter your child’s full name.',
    parentName: twoWords(d.parentName) ? '' : 'Please enter your full name.',
    parentEmail: emailOk(d.parentEmail) ? '' : 'That email doesn’t look quite right.',
    parentPhone: /^[+()\d\s.-]{7,30}$/.test(d.parentPhone) ? '' : 'Please enter a valid phone number, or leave it blank.',
  }[name];
  setError(name, msg);
});

/* ---------------- submit ---------------- */
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (submitting) return;
  formStatus.removeAttribute('data-state');
  if (step < LAST) {
    // Continue: check only this page's fields, then move on
    const bad = validate(true, STEP_FIELDS[step]);
    if (bad) {
      bad.scrollIntoView({ behavior: smooth, block: 'center' });
      const focusable = $('input, button.slot:not(:disabled)', bad);
      setTimeout(() => focusable?.focus({ preventScroll: true }), 350);
      return;
    }
    goStep(step + 1);
    return;
  }
  const bad = validate(true);
  if (bad) {
    const s = stepOf(bad.dataset.field);
    if (s !== step) backTo(s);
    bad.scrollIntoView({ behavior: smooth, block: 'center' });
    const focusable = $('input, button.slot:not(:disabled)', bad);
    setTimeout(() => focusable?.focus({ preventScroll: true }), 350);
    return;
  }
  submitting = true;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Booking…';
  try {
    const res = await fetch(`/api/bookings${testNowParam()}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(collect()),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.details) {
        for (const [k, v] of Object.entries(data.details)) if (typeof v === 'string') setError(k, v);
        // send them to the first page with a problem
        const firstBad = Object.keys(data.details).map(stepOf).sort()[0];
        if (firstBad && firstBad < step) backTo(firstBad);
      }
      if (res.status === 409 && Array.isArray(data.details?.slots)) {
        // someone grabbed a block first: refresh counts and flag it
        session = await getSession(true);
        data.details.slots.forEach((t) => selected.delete(t));
        renderSlots(); renderSummary();
        data.details.slots.forEach((t) => $(`.slot[data-time="${t}"]`)?.classList.add('just-filled'));
        setTimeout(() => $$('.slot.just-filled').forEach((b) => b.classList.remove('just-filled')), 800);
      }
      formStatus.dataset.state = 'error';
      formStatus.textContent = data.error || 'Something went wrong. Please try again.';
      formStatus.scrollIntoView({ behavior: smooth, block: 'center' });
      if (res.status === 409 && !data.details) setTimeout(() => load(true), 2500);
      return;
    }
    onBooked(data, collect());
  } catch {
    formStatus.dataset.state = 'error';
    formStatus.textContent = 'We couldn’t reach the server. Check your connection and try again.';
  } finally {
    submitting = false;
    submitBtn.disabled = false;
    submitBtn.textContent = step === LAST ? 'Confirm booking' : 'Continue';
  }
});

function manageUrl(token) { return `${location.origin}/booking?t=${encodeURIComponent(token)}`; }

function onBooked(data, sent) {
  lastBooking = { ...data, parent: { parentName: sent.parentName, parentEmail: sent.parentEmail, parentPhone: sent.parentPhone }, slotsSent: sent.slots };
  saveBooking({ token: data.cancelToken, childName: data.childName, sessionDate: data.sessionDate, slots: data.slots.map((s) => s.time) });
  const first = escapeHtml(firstName(data.childName));
  const rs = ranges(data.slots);
  $('[data-success-title]').textContent = `${firstName(data.childName)} is booked`;
  $('[data-success-body]').innerHTML = `See you ${fmtDay(data.sessionDate)}. Please bring any homework or materials ${first} is working on.`;
  $('[data-ticket]').innerHTML = `
    <div><dt>Student</dt><dd>${escapeHtml(data.childName)}</dd></div>
    <div><dt>Date</dt><dd>${fmtDay(data.sessionDate)}</dd></div>
    <div><dt>Time</dt><dd>${rs.map((r) => `${r.from}–${r.to} PM`).join('<br>')}</dd></div>
    <div><dt>Subject</dt><dd>${escapeHtml(data.subject)}</dd></div>
    <div><dt>Location</dt><dd>Central Branch Library, 10375 Little Patuxent Pkwy, Columbia</dd></div>`;
  $('[data-manage]').href = `/booking?t=${encodeURIComponent(data.cancelToken)}`;
  $('[data-cal]').innerHTML = calendarRow({ token: data.cancelToken, startsAt: data.startsAt, slots: data.slots, childName: data.childName, subject: data.subject });
  // forget the step entries in history: Back from here leaves /book in one press
  rewind(1 - step);
  goStep(1, { push: false, scroll: false });
  show('success');
  setGlow();
  renderMyBookings();
  states.success.scrollIntoView({ behavior: smooth, block: 'start' });
  states.success.focus({ preventScroll: true });
}

$('[data-copy-link]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const url = manageUrl(lastBooking.cancelToken);
  try { await navigator.clipboard.writeText(url); btn.textContent = 'Copied ✓'; }
  catch {
    const p = btn.previousElementSibling;
    p.innerHTML = `<b>Your booking link:</b> <a href="${url}" style="word-break:break-all">${url}</a>`;
  }
  setTimeout(() => { btn.textContent = 'Copy link'; }, 2200);
});
$('[data-book-another]').addEventListener('click', async () => {
  // keep the parent's details and times; clear the student
  for (const n of ['childName', 'topic', 'school', 'notes']) form.elements[n].value = '';
  for (const n of ['grade', 'subject']) $$(`[name="${n}"]`, form).forEach((r) => { r.checked = false; });
  form.elements.firstTime.checked = false;
  const p = lastBooking.parent;
  form.elements.parentName.value = p.parentName;
  form.elements.parentEmail.value = p.parentEmail;
  form.elements.parentPhone.value = p.parentPhone;
  session = await getSession(true);
  selected = new Set(lastBooking.slotsSent.filter((t) => session.slots.find((s) => s.time === t)?.remaining > 0));
  formStatus.removeAttribute('data-state');
  $$('.has-error').forEach((f) => f.classList.remove('has-error'));
  renderSlots(); renderSummary(); validate(false);
  show('form');
  if (selected.size) goStep(2); else goStep(1, { push: false });
  setGlow();
});

/* ---------------- saved bookings banner ---------------- */
function renderMyBookings() {
  const box = $('[data-my-bookings]');
  const upcoming = savedBookings().filter((b) => session && b.sessionDate >= session.sessionDate);
  if (!upcoming.length) { box.hidden = true; return; }
  box.hidden = false;
  box.className = 'saved-bookings';
  box.innerHTML = `Your bookings: ${upcoming.map((b) => `<a href="/booking?t=${encodeURIComponent(b.token)}">${escapeHtml(b.childName)} · ${fmtDay(b.sessionDate, true)}</a>`).join(' · ')}`;
}

/* ---------------- state machine ---------------- */
function message(title, body, actions) {
  $('[data-msg-title]').textContent = title;
  $('[data-msg-body]').innerHTML = body;
  $('[data-msg-actions]').innerHTML = actions;
  show('message');
}

async function load(force = false) {
  try {
    session = await getSession(force);
  } catch {
    message('We can’t load sign-ups right now', 'Please refresh in a moment. If it keeps happening, email us at <a href="mailto:Fctofigh@gmail.com">Fctofigh@gmail.com</a>.', '<a class="button" href="">Try again</a>');
    return;
  }
  skew = session.now - Date.now();
  $('[data-when]').textContent = fmtDay(session.sessionDate);
  renderMyBookings();

  if (session.cancelled) {
    startCountdown(session.nextOpensAt, '');
    message(`No tutoring on ${fmtDay(session.sessionDate)}`,
      `${session.cancelReason ? `${escapeHtml(session.cancelReason)}. ` : ''}Booking for ${fmtDay(session.nextSessionDate)} opens ${fmtDay(new Date(session.nextOpensAt), false, true)} at ${fmtTime(session.nextOpensAt)}.`,
      '<a class="button" href="/contact">Contact us</a>');
    return;
  }
  if (!session.open) {
    $('[data-when]').textContent = fmtDay(session.nextSessionDate);
    startCountdown(session.nextOpensAt, '');
    message('Sign-ups are closed',
      `Booking for ${fmtDay(session.nextSessionDate)} opens ${fmtDay(new Date(session.nextOpensAt), false, true)} at ${fmtTime(session.nextOpensAt)}.`,
      '<a class="button" href="/contact">Contact us</a>');
    return;
  }
  startCountdown(session.closesAt, `Sign-ups close ${fmtDay(new Date(session.closesAt), false, true)} at ${fmtTime(session.closesAt)}`);
  if (session.full && !selected.size) {
    message(`${fmtDay(session.sessionDate)} is fully booked`,
      `Spots sometimes open up when families cancel. Booking for ${fmtDay(session.nextSessionDate)} opens ${fmtDay(new Date(session.nextOpensAt), false, true)} at ${fmtTime(session.nextOpensAt)}.`,
      '<a class="button button-gold" href="">Check again</a><a class="button" href="/contact">Contact us</a>');
    return;
  }
  for (const t of [...selected]) if (!session.slots.find((s) => s.time === t)) selected.delete(t);
  renderSlots();
  renderSummary();
  if (states.success.hidden) show('form');
  if (!openedCancel) { openedCancel = true; openCancel(); } // the page has grown now; land on the box properly
}
let openedCancel = false;

load();
// keep seat counts fresh while the page is open
setInterval(() => { if (!document.hidden && !states.form.hidden && !submitting) load(true); }, 45000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !states.form.hidden) load(true); });

/* ---------- cancel by parent name ---------- */
// links to /book#cancel (e.g. from the FAQ) open the box straight away
function openCancel() { if (location.hash === '#cancel') { $('#cancel').open = true; $('#cancel').scrollIntoView({ block: 'start', behavior: 'auto' }); } }
openCancel();
addEventListener('hashchange', openCancel);
const cancelForm = $('[data-cancel-form]');
const cancelStatus = $('[data-cancel-status]');
let cancelFails = 0, cancelArmed = false, cancelTimer;
const EMAIL = 'Fctofigh@gmail.com';
cancelForm?.elements.parentName.addEventListener('input', () => {
  cancelArmed = false; cancelForm.querySelector('button').textContent = 'Cancel booking';
});
cancelForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = cancelForm.querySelector('button');
  const parentName = cancelForm.elements.parentName.value.trim();
  if (parentName.length < 2) { cancelStatus.dataset.state = 'error'; cancelStatus.textContent = 'Please enter your full name.'; return; }
  if (!cancelArmed) {
    // second press confirms, so a stray tap can't cancel anything
    cancelArmed = true; btn.textContent = 'Confirm cancellation'; btn.classList.add('is-armed');
    clearTimeout(cancelTimer);
    cancelTimer = setTimeout(() => { if (cancelArmed) { cancelArmed = false; btn.textContent = 'Cancel booking'; btn.classList.remove('is-armed'); cancelStatus.textContent = ''; } }, 4000);
    cancelStatus.dataset.state = 'pending'; cancelStatus.textContent = 'Press again to cancel.';
    return;
  }
  clearTimeout(cancelTimer); cancelArmed = false; btn.disabled = true; btn.classList.remove('is-armed'); btn.textContent = 'Cancelling…';
  try {
    const res = await fetch(`/api/bookings/cancel${testNowParam()}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ parentName }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      cancelFails = 0;
      cancelStatus.dataset.state = 'success';
      forgetSession(data.sessionDate);
      cancelStatus.textContent = data.cancelled > 1 ? `Done. ${data.cancelled} bookings for ${fmtDay(data.sessionDate)} were cancelled.` : `Done. Your booking for ${fmtDay(data.sessionDate)} was cancelled.`;
      cancelForm.reset();
      load(true);
      renderMyBookings();
    } else {
      cancelFails++;
      cancelStatus.dataset.state = 'error';
      const msg = escapeHtml(data.error || 'Something went wrong. Please try again.');
      cancelStatus.innerHTML = cancelFails >= 2 && res.status !== 429
        ? `${msg} Still stuck? Email <a href="mailto:${EMAIL}?subject=${encodeURIComponent('Cancel a Spark Tutoring booking')}">${EMAIL}</a> with your child’s name and we’ll cancel it for you.`
        : msg;
    }
  } catch {
    cancelStatus.dataset.state = 'error';
    cancelStatus.textContent = 'We couldn’t reach the server. Check your connection and try again.';
  } finally {
    btn.disabled = false; btn.textContent = 'Cancel booking';
  }
});

// Signed in: fill in saved details (parent name, email, phone, students, photo choice) and say the booking is saved to their account.
fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.json()).then((s) => {
  if (!s.signedIn) return;
  const p = s.profile || {};
  const set = (sel, v) => { const el = document.querySelector(sel); if (el && !el.value && v) el.value = v; };
  set('#parentName', p.fullName || (s.name && /\s/.test(s.name) ? s.name : ''));
  set('#parentEmail', s.email);
  set('#parentPhone', p.phone);
  const photo = document.querySelector('[name="photoOk"]');
  if (photo && typeof p.photoOk === 'boolean') photo.checked = p.photoOk;
  const kids = (p.children || []).filter((k) => k.name);
  const box = document.querySelector('[data-saved-kids]');
  if (box && kids.length) {
    box.hidden = false;
    kids.forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'saved-kid'; b.textContent = k.name;
      b.addEventListener('click', () => {
        document.querySelector('#childName').value = k.name;
        document.querySelector('#school').value = k.school || '';
        const g = document.querySelector(`#g-${k.grade}`);
        if (g) { g.checked = true; g.dispatchEvent(new Event('change', { bubbles: true })); }
        document.querySelector('#childName').dispatchEvent(new Event('input', { bubbles: true }));
        box.querySelectorAll('.saved-kid').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      });
      box.appendChild(b);
    });
    if (kids.length === 1 && !document.querySelector('#childName').value) box.querySelector('.saved-kid').click();
  }
  const hint = document.querySelector('[data-account-hint]');
  if (hint) hint.innerHTML = `Signed in as <b>${s.email.replace(/[&<>"']/g, '')}</b>. This booking will be saved to <a href="/account">your account</a>. <a href="/account#profile">Edit saved details</a>`;
}).catch(() => {});
