import { fmtDay, fmtTime, testNowParam } from './_session.js';
import { escapeHtml } from './_extras.js';
import { setTeamHeader } from './_team-header.js';

const $ = (s) => document.querySelector(s);
let current = null;
let armed = null;
let me = null;

const login = $('[data-login]');
const dash = $('[data-dash]');
const status = $('[data-dash-status]');
const loginStatus = $('[data-login-status]');

const label = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`; };
const ago = (iso) => {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

function showLogin(msg, state = 'error') {
  setTeamHeader(null);
  dash.hidden = true; login.hidden = false;
  if (msg) { loginStatus.dataset.state = state; loginStatus.textContent = msg; } else loginStatus.removeAttribute('data-state');
  setupSignIn();
}

async function api(path, opts = {}) {
  const sep = path.includes('?') ? '&' : '?';
  const q = testNowParam().replace('?', '');
  const r = await fetch(`/api/admin${path}${q ? sep + q : ''}`, {
    ...opts, credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(opts.headers || {}) },
  });
  if (r.status === 401 || r.status === 403) {
    const d = await r.json().catch(() => ({}));
    showLogin(r.status === 403 ? d.error : '');
    throw new Error('signed-out');
  }
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Request failed'); }
  return r;
}

// ---------- sign-in ----------
let signInReady = false;
async function setupSignIn() {
  if (signInReady) return;
  signInReady = true;
  const cfg = await fetch('/api/auth/config').then((r) => r.json()).catch(() => ({}));
  if (cfg.devLogin) $('[data-dev-login]').hidden = false;
  const fallback = $('[data-google-fallback]');
  if (!cfg.clientId) {
    // Keep the button visible; explain what's missing when it's clicked.
    fallback.onclick = () => {
      loginStatus.dataset.state = 'error';
      loginStatus.textContent = cfg.devLogin
        ? 'Google sign-in needs a Google Client ID (GOOGLE_CLIENT_ID in wrangler.jsonc). Use the local test sign-in below for now.'
        : 'Google sign-in isn’t set up on this site yet. Ask an owner to add the Google Client ID.';
    };
    return;
  }
  fallback.disabled = true;
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true;
  s.onload = () => {
    google.accounts.id.initialize({ client_id: cfg.clientId, callback: (res) => signIn('/api/auth/google', { credential: res.credential }), ux_mode: 'popup' });
    const box = $('[data-google-btn]');
    box.innerHTML = '';
    google.accounts.id.renderButton(box, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
  };
  s.onerror = () => { fallback.disabled = false; fallback.onclick = () => { loginStatus.dataset.state = 'error'; loginStatus.textContent = 'Couldn’t load Google sign-in. Check your connection or ad blocker, then reload.'; }; };
  document.head.appendChild(s);
}

async function signIn(url, body) {
  loginStatus.removeAttribute('data-state');
  const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { showLogin(d.error || 'Sign-in failed.'); return; }
  start();
}

$('[data-dev-login]').addEventListener('submit', (e) => { e.preventDefault(); signIn('/api/auth/dev', { email: $('#dev-email').value }); });

async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  me = null;
  showLogin('You’re signed out.', 'success');
}

// ---------- dashboard ----------
function flash(msg, state = 'success') {
  status.dataset.state = state; status.textContent = msg;
  setTimeout(() => status.removeAttribute('data-state'), 3500);
}

function renderMe() {
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/New_York' }).format(new Date()));
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  $('[data-hello]').textContent = `${part}, ${(me.name || me.email).split(/[\s@]/)[0]}`;
  $('[data-hello-date]').textContent = `Team dashboard · ${new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' }).format(new Date())}`;
  const initial = escapeHtml((me.name || me.email).charAt(0).toUpperCase());
  $('[data-me]').innerHTML = `${me.picture ? `<img src="${escapeHtml(me.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="avatar">${initial}</span>`}
    <span class="me-name" title="${escapeHtml(me.email)}">${escapeHtml(me.name || me.email)}</span>
    <button class="button button-ghost button-sm" type="button" data-logout>Sign out</button>`;
}

const bars = (counts, total) => Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) =>
  `<div class="bar-row"><span>${escapeHtml(k)}</span><div class="slot-meter"><i style="width:${total ? (n / total) * 100 : 0}%"></i></div><b>${n}</b></div>`).join('');

async function load(date) {
  const r = await api(`/overview${date ? `?date=${date}` : ''}`);
  const d = await r.json();
  current = d;
  login.hidden = true; dash.hidden = false;
  const s = d.session;
  const active = d.roster.filter((x) => x.status === 'confirmed');
  const filled = d.slots.reduce((a, x) => a + x.booked, 0);
  const isCurrent = d.date === s.sessionDate;

  $('[data-dash-title]').textContent = fmtDay(d.date);
  const dates = new Set([s.sessionDate, ...d.dates.map((x) => x.date)]);
  $('[data-date]').innerHTML = [...dates].sort().reverse().map((x) => {
    const n = d.dates.find((y) => y.date === x)?.bookings || 0;
    return `<option value="${x}" ${x === d.date ? 'selected' : ''}>${fmtDay(x, true)}${x === s.sessionDate ? ' (upcoming)' : ''} · ${n}</option>`;
  }).join('');

  const until = new Date(s.startsAt).getTime() - Date.now();
  $('[data-countdown]').innerHTML = !isCurrent ? '' : s.cancelled ? 'No session this Saturday.'
    : until > 0 ? `Next session in <b>${until > 86400000 ? `${Math.floor(until / 86400000)} day${until >= 172800000 ? 's' : ''}, ` : ''}${Math.floor((until % 86400000) / 3600000)} h</b> · ${active.length} student${active.length === 1 ? '' : 's'} coming`
      : `Session underway · ${active.length} student${active.length === 1 ? '' : 's'}`;
  const signupState = !isCurrent ? 'Past session' : s.cancelled ? 'No session (closed)' : s.open ? `Open until ${fmtDay(new Date(s.closesAt), true, true)} ${fmtTime(s.closesAt)}` : 'Closed (session soon)';
  $('[data-stats]').innerHTML = [
    [active.length, 'students booked'],
    [`${filled}/${s.capacity * d.slots.length}`, 'spots filled'],
    [active.filter((x) => x.firstTime).length, 'first-timers'],
    [signupState, 'sign-ups'],
  ].map(([b, l], i) => `<div class="stat stat-${i}"><b style="${String(b).length > 8 ? 'font-size:20px;padding:8px 0' : ''}">${escapeHtml(b)}</b><span>${l}</span></div>`).join('');

  $('[data-admin-slots]').innerHTML = d.slots.map((x) => `<div class="admin-slot"><b>${x.start}</b><span>${x.booked}/${s.capacity}</span><div class="slot-meter"><i style="width:${Math.min(100, (x.booked / s.capacity) * 100)}%;${x.booked >= s.capacity ? 'background:var(--coral)' : ''}"></i></div></div>`).join('');

  $('[data-roster]').innerHTML = d.roster.length ? d.roster.map((x) => `
    <tr class="${x.status === 'cancelled' ? 'is-cancelled' : ''}">
      <td><div class="times">${x.slots.map((t) => `<span>${label(t)}</span>`).join('') || '—'}</div></td>
      <td><b>${escapeHtml(x.childName)}</b><small>Grade ${escapeHtml(x.grade)}${x.school ? ` · ${escapeHtml(x.school)}` : ''}</small>${x.firstTime ? '<span class="pill">First time</span>' : ''}${x.photoOk ? '<span class="pill">Photos OK</span>' : ''}</td>
      <td><b>${escapeHtml(x.subject)}</b>${x.topic ? `<small>${escapeHtml(x.topic)}</small>` : ''}</td>
      <td>${escapeHtml(x.parentName)}<small><a href="mailto:${escapeHtml(x.parentEmail)}">${escapeHtml(x.parentEmail)}</a></small>${x.parentPhone ? `<small><a href="tel:${escapeHtml(x.parentPhone)}">${escapeHtml(x.parentPhone)}</a></small>` : ''}</td>
      <td style="max-width:260px">${x.notes ? escapeHtml(x.notes) : '<small>—</small>'}${x.status === 'cancelled' ? `<small>Cancelled by ${escapeHtml(x.cancelledBy || '')}</small>` : ''}</td>
      <td class="no-print">${x.status === 'confirmed' ? `<button class="button button-ghost button-sm" type="button" data-cancel="${x.id}">Cancel</button>` : ''}</td>
    </tr>`).join('') : '<tr><td colspan="6" style="text-align:center;padding:40px;color:var(--muted)">No sign-ups yet for this Saturday.</td></tr>';

  // who's coming: subjects and grades
  const subj = {}, grades = {};
  for (const x of active) { subj[x.subject] = (subj[x.subject] || 0) + 1; const g = x.grade === 'K' ? 'K' : `Grade ${x.grade}`; grades[g] = (grades[g] || 0) + 1; }
  $('[data-breakdown]').innerHTML = active.length
    ? `<h3>Subjects</h3>${bars(subj, active.length)}<h3>Grades</h3>${bars(grades, active.length)}`
    : '<p class="hint">Nothing yet for this Saturday.</p>';

  // recent Saturdays
  const recent = d.dates.slice(0, 8).reverse();
  const peak = Math.max(1, ...recent.map((x) => x.bookings));
  $('[data-trend]').innerHTML = recent.length
    ? recent.map((x) => `<div class="trend-col${x.date === d.date ? ' is-on' : ''}" title="${x.bookings} bookings"><b>${x.bookings}</b><i style="height:${(x.bookings / peak) * 100}%"></i><span>${fmtDay(x.date, true).replace(/^\w+,?\s*/, '')}</span></div>`).join('')
    : '<p class="hint">No sessions yet.</p>';

  $('[data-closures]').innerHTML = d.closures.length
    ? d.closures.map((c) => `<li>${fmtDay(c.date, true)}${c.reason ? ` · ${escapeHtml(c.reason)}` : ''} <button class="button button-ghost button-sm" type="button" data-unclose="${c.date}" style="min-height:30px;margin-left:6px">Remove</button></li>`).join('')
    : '<li class="hint" style="list-style:none;margin-left:-18px">No closures scheduled.</li>';
  $('#cap').value = s.capacity;
  $('[data-totals]').innerHTML = `<b>All time:</b> ${d.totals.bookings} bookings · ${d.totals.students} students · ${d.totals.hours} student-hours of tutoring`;
  loadTeam();
  loadActivity();
  loadTutors();
  loadEmail();
}

// ---------- tutor applications ----------
let tutors = [];
let tutorFilter = 'open';
const STATUS_LABEL = { new: 'New', contacted: 'Contacted', accepted: 'Accepted', declined: 'Declined' };
async function loadTutors() {
  ({ tutors } = await (await api('/tutors')).json());
  const fresh = tutors.filter((t) => t.status === 'new').length;
  const c = $('[data-tutor-count]'); c.hidden = !fresh; c.textContent = fresh;
  renderTutors();
}
function renderTutors() {
  const list = tutors.filter((t) => tutorFilter === 'all' || (tutorFilter === 'open' ? ['new', 'contacted'].includes(t.status) : t.status === tutorFilter));
  $('[data-tutors]').innerHTML = list.length ? list.map((t) => `
    <article class="tutor-card is-${t.status}">
      <header><div><b>${escapeHtml(t.name)}</b><small>${escapeHtml(t.school)} · ${escapeHtml(t.grade)} · applied ${ago(t.created_at)}</small></div>
        <select class="select select-sm" data-tutor-status="${t.id}" aria-label="Status for ${escapeHtml(t.name)}">${Object.entries(STATUS_LABEL).map(([v, l]) => `<option value="${v}" ${v === t.status ? 'selected' : ''}>${l}</option>`).join('')}</select></header>
      <div class="tutor-tags">${t.subjects.split(', ').map((x) => `<span class="pill">${escapeHtml(x)}</span>`).join('')}${t.grade_levels ? `<span class="pill pill-dim">Grades ${escapeHtml(t.grade_levels.replace(/-/g, '–'))}</span>` : ''}${t.ssl_hours ? '<span class="pill pill-gold">SSL hours</span>' : ''}</div>
      <p class="tutor-meta"><span>${escapeHtml(t.availability)}</span> · <a href="mailto:${escapeHtml(t.email)}">${escapeHtml(t.email)}</a>${t.phone ? ` · <a href="tel:${escapeHtml(t.phone)}">${escapeHtml(t.phone)}</a>` : ''}</p>
      ${t.experience ? `<p class="tutor-exp">${escapeHtml(t.experience)}</p>` : ''}
      ${t.heard_from ? `<small>Heard about Spark from: ${escapeHtml(t.heard_from)}</small>` : ''}
    </article>`).join('')
    : `<p class="hint empty">${tutors.length ? 'Nothing in this list.' : 'No applications yet. Share <a href="/volunteer" target="_blank" rel="noopener">sparktutoring.org/volunteer</a> with high schoolers who want to help.'}</p>`;
}
$('[data-tutor-filter]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  tutorFilter = b.dataset.f;
  $('[data-tutor-filter]').querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  renderTutors();
});
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-tutor-status]'); if (!sel) return;
  try {
    await api(`/tutors/${sel.dataset.tutorStatus}`, { method: 'POST', body: JSON.stringify({ status: sel.value }) });
    const t = tutors.find((x) => x.id === sel.dataset.tutorStatus); if (t) t.status = sel.value;
    flash(`Marked ${t?.name || 'application'} as ${STATUS_LABEL[sel.value].toLowerCase()}.`);
    loadTutors(); loadActivity();
  } catch (err) { if (err.message !== 'signed-out') flash(err.message, 'error'); }
});

// ---------- automatic emails ----------
const EMAIL_INFO = {
  confirmation: ['Booking confirmation', 'Right after a family books'],
  reminder: ['Saturday reminder', 'Friday evening before each session'],
  cancelled: ['Cancellation notice', 'When a booking is cancelled'],
  'tutor-thanks': ['Thanks, tutor', 'When someone applies to tutor'],
  'tutor-alert': ['New tutor alert', 'To the team, for each application'],
};
async function loadEmail() {
  const d = await (await api('/email')).json();
  $('[data-email-state]').innerHTML = d.on
    ? '<span class="dot dot-on"></span> On. Families and tutors get these automatically.'
    : `<span class="dot"></span> Off. Nothing is sent yet${d.configured ? '' : ' (no email service connected)'}. Preview what each email will look like:`;
  const sent = Object.fromEntries(d.stats.map((x) => [x.kind, x]));
  $('[data-email-kinds]').innerHTML = d.kinds.map((k) => `
    <a class="email-kind" href="/api/admin/email/preview?kind=${k}" target="_blank" rel="noopener">
      <b>${EMAIL_INFO[k][0]}</b><small>${EMAIL_INFO[k][1]}</small>
      <span class="email-kind-foot">${sent[k] ? `${sent[k].sent} sent${sent[k].failed ? ` · ${sent[k].failed} failed` : ''}` : 'Preview ↗'}</span>
    </a>`).join('');
  $('[data-email-log]').innerHTML = d.recent.map((x) => `<li><span>${escapeHtml(EMAIL_INFO[x.kind]?.[0] || x.kind)} → ${escapeHtml(x.recipient)}${x.ok ? '' : ' <b style="color:var(--error)">failed</b>'}</span><small>${ago(x.sent_at)}</small></li>`).join('');
}

// ---------- sign-in sheet (PDF) ----------
$('[data-sheet]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const { buildSignInSheet } = await import('./_signin-sheet.js');
    const bytes = await buildSignInSheet({ dateLabel: fmtDay(current.date), roster: current.roster, capacity: current.session.capacity });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    a.download = `spark-sign-in-sheet-${current.date}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    flash('Sign-in sheet downloaded. Print it landscape.');
  } catch (err) { console.error(err); flash('Couldn’t make the sign-in sheet. Try again.', 'error'); }
  finally { btn.disabled = false; }
});

async function loadTeam() {
  const { team } = await (await api('/team')).json();
  $('[data-team]').innerHTML = team.map((t) => `
    <li>
      <div><b>${escapeHtml(t.name || t.email)}</b>${t.owner ? '<span class="pill">Owner</span>' : ''}${t.email === me.email ? '<span class="pill">You</span>' : ''}
        <small>${t.name ? `${escapeHtml(t.email)} · ` : ''}last signed in ${ago(t.lastSignIn)}${t.addedBy && !t.owner ? ` · added by ${escapeHtml(t.addedBy)}` : ''}</small></div>
      ${!t.owner && t.email !== me.email ? `<button class="button button-ghost button-sm" type="button" data-remove="${escapeHtml(t.email)}">Remove</button>` : ''}
    </li>`).join('');
}

async function loadActivity() {
  const { activity } = await (await api('/activity')).json();
  $('[data-activity]').innerHTML = activity.length
    ? activity.map((a) => `<li><span>${escapeHtml(a.detail || a.action)}</span><small>${escapeHtml(a.actor)} · ${ago(a.at)}</small></li>`).join('')
    : '<li class="hint">Nothing yet.</li>';
}

// ---------- actions ----------
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-logout]')) { signOut(); return; }
  const c = e.target.closest('[data-cancel]');
  if (c) {
    if (armed !== c) { armed = c; c.textContent = 'Confirm?'; setTimeout(() => { if (armed === c) { armed = null; c.textContent = 'Cancel'; } }, 3500); return; }
    armed = null;
    try { await api(`/bookings/${c.dataset.cancel}`, { method: 'DELETE' }); flash('Booking cancelled. The spot is open again.'); load(current.date); } catch (err) { if (err.message !== 'signed-out') flash(err.message, 'error'); }
  }
  const u = e.target.closest('[data-unclose]');
  if (u) { try { await api(`/closures/${u.dataset.unclose}`, { method: 'DELETE' }); flash('Closure removed.'); load(current.date); } catch (err) { if (err.message !== 'signed-out') flash(err.message, 'error'); } }
  const rm = e.target.closest('[data-remove]');
  if (rm) {
    if (armed !== rm) { armed = rm; rm.textContent = 'Confirm?'; setTimeout(() => { if (armed === rm) { armed = null; rm.textContent = 'Remove'; } }, 3500); return; }
    armed = null;
    try { await api(`/team/${encodeURIComponent(rm.dataset.remove)}`, { method: 'DELETE' }); flash(`${rm.dataset.remove} can no longer open the dashboard.`); loadTeam(); loadActivity(); } catch (err) { if (err.message !== 'signed-out') flash(err.message, 'error'); }
  }
});

$('[data-refresh]').addEventListener('click', () => load($('[data-date]').value));
$('[data-date]').addEventListener('change', (e) => load(e.target.value));
$('[data-export]').addEventListener('click', async () => {
  const r = await api(`/export.csv?date=${current.date}`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = `spark-signups-${current.date}.csv`;
  a.click();
  loadActivity();
});
$('[data-copy-emails]').addEventListener('click', async () => {
  const emails = [...new Set(current.roster.filter((x) => x.status === 'confirmed').map((x) => x.parentEmail))];
  if (!emails.length) { flash('No parent emails for this Saturday yet.', 'error'); return; }
  try { await navigator.clipboard.writeText(emails.join(', ')); flash(`Copied ${emails.length} parent email${emails.length === 1 ? '' : 's'}. Paste them into BCC.`); }
  catch { flash('Couldn’t copy. Your browser blocked the clipboard.', 'error'); }
});

$('[data-closure-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/closures', { method: 'POST', body: JSON.stringify({ date: $('#cl-date').value, reason: $('#cl-reason').value }) });
    e.target.reset(); flash('Saved. Families will see that there’s no session that day.'); load(current.date);
  } catch (err) { if (err.message !== 'signed-out') flash(err.message, 'error'); }
});
$('[data-cap-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await api('/settings', { method: 'POST', body: JSON.stringify({ capacity: $('#cap').value }) }); flash('Spots per block updated.'); load(current.date); }
  catch (err) { if (err.message !== 'signed-out') flash(err.message, 'error'); }
});
$('[data-team-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#team-email').value.trim();
  try { await api('/team', { method: 'POST', body: JSON.stringify({ email }) }); e.target.reset(); flash(`${email} can now sign in with Google.`); loadTeam(); loadActivity(); }
  catch (err) { if (err.message !== 'signed-out') flash(err.message, 'error'); }
});

async function start() {
  try {
    me = await (await api('/me')).json();
    setTeamHeader(me);
    renderMe();
    await load();
  } catch { /* api() shows the sign-in panel */ }
}
start();

// Highlight the dashboard tab for the section in view.
const navLinks = [...document.querySelectorAll('.dash-nav a')];
const spy = new IntersectionObserver((entries) => {
  for (const en of entries) if (en.isIntersecting) navLinks.forEach((a) => a.classList.toggle('is-on', a.hash === `#${en.target.id}`));
}, { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('.dash-section').forEach((s) => spy.observe(s));
