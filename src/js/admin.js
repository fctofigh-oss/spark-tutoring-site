import { fmtDay, fmtTime, testNowParam } from './_session.js';
import { escapeHtml } from './_extras.js';

const $ = (s) => document.querySelector(s);
const KEY = 'spark-admin';
let pw = sessionStorage.getItem(KEY) || '';
let current = null;
let armed = null;

const login = $('[data-login]');
const dash = $('[data-dash]');
const status = $('[data-dash-status]');

const label = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`; };

async function api(path, opts = {}) {
  const sep = path.includes('?') ? '&' : '?';
  const q = testNowParam().replace('?', '');
  const r = await fetch(`/api/admin${path}${q ? sep + q : ''}`, {
    ...opts, headers: { authorization: `Bearer ${pw}`, 'content-type': 'application/json', ...(opts.headers || {}) },
  });
  if (r.status === 401) { signOut('That password didn’t work.'); throw new Error('unauthorized'); }
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Request failed'); }
  return r;
}

function signOut(msg) {
  pw = ''; sessionStorage.removeItem(KEY);
  dash.hidden = true; login.hidden = false;
  const s = $('[data-login-status]');
  if (msg) { s.dataset.state = 'error'; s.textContent = msg; } else s.removeAttribute('data-state');
}

login.addEventListener('submit', async (e) => {
  e.preventDefault();
  pw = $('#pw').value;
  try { await load(); sessionStorage.setItem(KEY, pw); } catch { /* handled */ }
});
$('[data-logout]').addEventListener('click', () => signOut());
$('[data-refresh]').addEventListener('click', () => load($('[data-date]').value));
$('[data-date]').addEventListener('change', (e) => load(e.target.value));
$('[data-export]').addEventListener('click', async () => {
  const r = await api(`/export.csv?date=${current.date}`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = `spark-signups-${current.date}.csv`;
  a.click();
});

function flash(msg, state = 'success') {
  status.dataset.state = state; status.textContent = msg;
  setTimeout(() => status.removeAttribute('data-state'), 3500);
}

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

  $('[data-closures]').innerHTML = d.closures.length
    ? d.closures.map((c) => `<li>${fmtDay(c.date, true)}${c.reason ? ` · ${escapeHtml(c.reason)}` : ''} <button class="button button-ghost button-sm" type="button" data-unclose="${c.date}" style="min-height:30px;margin-left:6px">Remove</button></li>`).join('')
    : '<li class="hint" style="list-style:none;margin-left:-18px">No closures scheduled.</li>';
  $('#cap').value = s.capacity;
  $('[data-totals]').innerHTML = `<b>All time:</b> ${d.totals.bookings} bookings · ${d.totals.students} students · ${d.totals.hours} student-hours of tutoring`;
}

document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-cancel]');
  if (c) {
    if (armed !== c) { armed = c; c.textContent = 'Confirm?'; setTimeout(() => { if (armed === c) { armed = null; c.textContent = 'Cancel'; } }, 3500); return; }
    armed = null;
    await api(`/bookings/${c.dataset.cancel}`, { method: 'DELETE' });
    flash('Booking cancelled. The spot is open again.');
    load(current.date);
  }
  const u = e.target.closest('[data-unclose]');
  if (u) { await api(`/closures/${u.dataset.unclose}`, { method: 'DELETE' }); flash('Closure removed.'); load(current.date); }
});

$('[data-closure-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/closures', { method: 'POST', body: JSON.stringify({ date: $('#cl-date').value, reason: $('#cl-reason').value }) });
    e.target.reset(); flash('Saved. Families will see that there’s no session that day.'); load(current.date);
  } catch (err) { flash(err.message, 'error'); }
});
$('[data-cap-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await api('/settings', { method: 'POST', body: JSON.stringify({ capacity: $('#cap').value }) }); flash('Spots per block updated.'); load(current.date); }
  catch (err) { flash(err.message, 'error'); }
});

if (pw) load().catch(() => {}); else login.hidden = false;
