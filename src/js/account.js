// /account: sign in (anyone), then see your bookings. Team members also get a link to the dashboard.
import { fmtDay } from './_session.js';
import { escapeHtml } from './_extras.js';
import { mountSignIn, signOut, GOOGLE_BUTTON } from './_signin.js';
import { setTeamHeader } from './_team-header.js';

const $ = (s) => document.querySelector(s);
const signinPanel = $('[data-account-signin]');
const account = $('[data-account]');
const welcome = $('[data-welcome]');
let me = null;
$('[data-signin-slot]').innerHTML = GOOGLE_BUTTON;

const clock = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')}`;
function ranges(slots) {
  const ms = slots.map((t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; }).sort((a, b) => a - b);
  const out = [];
  for (const m of ms) { const r = out[out.length - 1]; if (r && r[1] === m) r[1] = m + 30; else out.push([m, m + 30]); }
  return out.map(([a, z]) => `${clock(a)}–${clock(z)} PM`).join(', ');
}

function card(b, upcoming) {
  const d = new Date(`${b.sessionDate}T12:00:00Z`);
  const cancelled = b.status === 'cancelled';
  return `<a class="booking-card${cancelled ? ' is-cancelled' : ''}${upcoming ? ' is-upcoming' : ''}" href="/booking?t=${encodeURIComponent(b.token)}">
    <span class="booking-date"><small>${new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(d)}</small><b>${d.getUTCDate()}</b></span>
    <span class="booking-info">
      <b>${escapeHtml(b.childName)}</b>
      <small>${fmtDay(b.sessionDate, true, true)} · ${b.slots.length ? ranges(b.slots) : '—'}</small>
      <small>${escapeHtml(b.subject)}${b.topic ? ` · ${escapeHtml(b.topic)}` : ''} · Grade ${escapeHtml(b.grade)}</small>
    </span>
    <span class="booking-state">${cancelled ? '<span class="pill">Cancelled</span>' : upcoming ? '<span class="pill pill-gold">Booked</span>' : '<span class="pill">Done</span>'}<span class="booking-go" aria-hidden="true">→</span></span>
  </a>`;
}

async function show(who) {
  me = who;
  if (me.needsName) { showWelcome(); return; }
  welcome.hidden = true;
  const r = await fetch('/api/auth/bookings', { credentials: 'same-origin', cache: 'no-store' });
  if (r.status === 401) { showSignIn(); return; }
  const d = await r.json();
  signinPanel.hidden = true; account.hidden = false;
  $('[data-account-title]').textContent = `Hi, ${(me.name || me.email).split(/[\s@]/)[0]}`;
  $('[data-account-lead]').textContent = 'Your Spark bookings, all in one place.';
  const initial = escapeHtml((me.name || me.email).charAt(0).toUpperCase());
  $('[data-account-who]').innerHTML = `${me.picture ? `<img class="profile-pic profile-pic-lg" src="${escapeHtml(me.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="profile-pic profile-pic-lg avatar-initial">${initial}</span>`}
    <div><b>${escapeHtml(me.name || me.email.split('@')[0])}</b><small>${escapeHtml(me.email)}</small></div>`;
  $('[data-team-banner]').hidden = !me.team;

  const upcoming = d.bookings.filter((b) => b.sessionDate >= d.currentSession).reverse();
  const past = d.bookings.filter((b) => b.sessionDate < d.currentSession);
  $('[data-upcoming]').innerHTML = upcoming.length ? upcoming.map((b) => card(b, b.status === 'confirmed')).join('')
    : `<div class="booking-empty"><p>No upcoming sessions.</p><a class="button button-gold" href="/book">Book a session</a></div>`;
  $('[data-past-head]').hidden = !past.length;
  $('[data-past]').innerHTML = past.map((b) => card(b, false)).join('');
  $('[data-account-note]').textContent = `Bookings made with ${me.email} show up here automatically, even ones made before you signed in.`;
  loadProfile();
  if (location.hash === '#profile') requestAnimationFrame(() => $('#profile').scrollIntoView());
}

// ---------- first sign-in: ask for a full name ----------
function showWelcome() {
  signinPanel.hidden = true; account.hidden = true; welcome.hidden = false;
  $('[data-account-title]').textContent = 'Almost done';
  $('[data-account-lead]').textContent = 'One quick question and you’re set.';
  const input = $('#w-name');
  if (!input.value && me.name && /\S\s+\S/.test(me.name)) input.value = me.name;
  input.focus();
}
function setErr(form, name, msg) {
  const f = form.querySelector(`[data-field="${name}"]`); const e = form.querySelector(`[data-error="${name}"]`);
  if (!f || !e) return;
  f.classList.toggle('has-error', Boolean(msg)); e.textContent = msg || '';
}
const fullNameError = (v) => (/\S\s+\S/.test(v.trim()) ? '' : 'Please enter your first and last name.');

$('[data-welcome-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const fullName = $('#w-name').value.trim();
  const err = fullNameError(fullName);
  setErr(form, 'fullName', err);
  if (err) return;
  const r = await fetch('/api/auth/profile', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fullName }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { setErr(form, 'fullName', d.details?.fullName || d.error || 'Couldn’t save. Please try again.'); return; }
  setTeamHeader({ ...me, name: fullName });
  show({ ...me, name: fullName, needsName: false });
});

// ---------- profile & saved details ----------
const GRADES = ['K', '1', '2', '3', '4', '5', '6', '7', '8'];
const profileForm = $('[data-profile-form]');
const profileStatus = $('[data-profile-status]');
function kidRow(k = {}, i = 0) {
  return `<div class="kid" data-field="child${i}">
    <input class="input" name="kidName" placeholder="Student’s full name" aria-label="Student’s full name" maxlength="100" value="${escapeHtml(k.name || '')}">
    <select class="select" name="kidGrade" aria-label="Grade"><option value="">Grade</option>${GRADES.map((g) => `<option value="${g}" ${k.grade === g ? 'selected' : ''}>${g === 'K' ? 'Kindergarten' : `Grade ${g}`}</option>`).join('')}</select>
    <input class="input" name="kidSchool" placeholder="School (optional)" aria-label="School" maxlength="120" value="${escapeHtml(k.school || '')}">
    <button class="kid-remove" type="button" data-remove-kid aria-label="Remove student">×</button>
    <p class="field-error" data-error="child${i}"></p>
  </div>`;
}
function renumberKids() { $('[data-kids]').querySelectorAll('.kid').forEach((el, i) => { el.dataset.field = `child${i}`; el.querySelector('.field-error').dataset.error = `child${i}`; }); }
async function loadProfile() {
  const { profile } = await fetch('/api/auth/profile', { credentials: 'same-origin' }).then((r) => r.json());
  const p = profile || { fullName: me.name || '', phone: '', children: [], photoOk: null };
  $('#p-name').value = p.fullName || '';
  $('#p-phone').value = p.phone || '';
  $('#p-email').value = me.email;
  $('[data-kids]').innerHTML = (p.children.length ? p.children : [{}]).map(kidRow).join('');
  $(p.photoOk === true ? '#ph-yes' : p.photoOk === false ? '#ph-no' : '#ph-ask').checked = true;
}
$('[data-add-kid]').addEventListener('click', () => {
  const kids = $('[data-kids]');
  if (kids.children.length >= 8) return;
  kids.insertAdjacentHTML('beforeend', kidRow({}, kids.children.length));
  kids.lastElementChild.querySelector('input').focus();
});
$('[data-kids]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-remove-kid]'); if (!b) return;
  b.closest('.kid').remove();
  if (!$('[data-kids]').children.length) $('[data-kids]').innerHTML = kidRow({}, 0);
  renumberKids();
});
profileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  profileStatus.removeAttribute('data-state'); profileStatus.textContent = '';
  const children = [...profileForm.querySelectorAll('.kid')].map((el) => ({
    name: el.querySelector('[name=kidName]').value.trim(), grade: el.querySelector('[name=kidGrade]').value, school: el.querySelector('[name=kidSchool]').value.trim(),
  }));
  const photo = profileForm.querySelector('[name=photoOk]:checked')?.value;
  const body = { fullName: $('#p-name').value.trim(), phone: $('#p-phone').value.trim(), children, photoOk: photo === 'yes' ? true : photo === 'no' ? false : null };
  const errors = { fullName: fullNameError(body.fullName) };
  children.forEach((k, i) => { if ((k.name || k.school) && !/\S\s+\S/.test(k.name)) errors[`child${i}`] = 'Please enter the student’s full name.'; });
  ['fullName', 'phone', ...children.map((_, i) => `child${i}`)].forEach((n) => setErr(profileForm, n, errors[n]));
  if (Object.values(errors).some(Boolean)) { profileStatus.dataset.state = 'error'; profileStatus.textContent = 'Please check the highlighted fields.'; return; }
  const r = await fetch('/api/auth/profile', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    Object.entries(d.details || {}).forEach(([n, m]) => setErr(profileForm, n, m));
    profileStatus.dataset.state = 'error'; profileStatus.textContent = d.error || 'Couldn’t save. Please try again.'; return;
  }
  profileStatus.dataset.state = 'success'; profileStatus.textContent = 'Saved. The booking form will fill these in for you.';
  if (body.fullName !== me.name) { me = { ...me, name: body.fullName }; setTeamHeader(me); $('[data-account-title]').textContent = `Hi, ${body.fullName.split(/\s/)[0]}`; }
  loadProfile();
});
$('[data-clear-profile]').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Click again to delete'; setTimeout(() => { b.dataset.armed = ''; b.textContent = 'Delete saved details'; }, 4000); return; }
  b.dataset.armed = ''; b.textContent = 'Delete saved details';
  await fetch('/api/auth/profile', { method: 'DELETE', credentials: 'same-origin' });
  show({ ...me, needsName: true });
});

function showSignIn() {
  account.hidden = true; welcome.hidden = true; signinPanel.hidden = false;
  $('[data-account-title]').textContent = 'Your bookings';
  $('[data-account-lead]').textContent = 'Sign in to keep all of your family’s Spark bookings in one place.';
}

mountSignIn(signinPanel, { status: $('[data-account-status]'), onSignedIn: (d) => show(d) });
$('[data-account-signout]').addEventListener('click', async () => { await signOut(); showSignIn(); });

fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.json()).then((s) => (s.signedIn ? show(s) : showSignIn())).catch(showSignIn);
