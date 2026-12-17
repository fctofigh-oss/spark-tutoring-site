import { fmtDay, fmtTime, testNowParam } from './_session.js';
import { escapeHtml } from './_extras.js';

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
  if (!cfg.clientId) {
    $('[data-google-btn]').innerHTML = `<p class="hint">Google sign-in isn’t switched on yet${cfg.devLogin ? ' (no GOOGLE_CLIENT_ID locally)' : ''}.</p>`;
    return;
  }
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true;
  s.onload = () => {
    google.accounts.id.initialize({ client_id: cfg.clientId, callback: (res) => signIn('/api/auth/google', { credential: res.credential }), ux_mode: 'popup' });
    google.accounts.id.renderButton($('[data-google-btn]'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
  };
  s.onerror = () => { $('[data-google-btn]').innerHTML = '<p class="hint">Couldn’t load Google sign-in. Check your connection or ad blocker.</p>'; };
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

  const signupState = !isCurrent ? 'Past session' : s.cancelled ? 'No session (closed)' : s.open ? `Open until ${fmtDay(new Date(s.closesAt), true, true)} ${fmtTime(s.closesAt)}` : 'Closed (session soon)';
  $('[data-stats]').innerHTML = [
    [active.length, 'students booked'],
    [`${filled}/${s.capacity * d.slots.length}`, 'spots filled'],
    [active.filter((x) => x.firstTime).length, 'first-timers'],
    [signupState, 'sign-ups'],
  ].map(([b, l]) => `<div class="stat"><b style="${String(b).length > 8 ? 'font-size:20px;padding:8px 0' : ''}">${escapeHtml(b)}</b><span>${l}</span></div>`).join('');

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
}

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
    renderMe();
    await load();
  } catch { /* api() shows the sign-in panel */ }
}
start();
