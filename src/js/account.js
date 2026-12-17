// /account: sign in (anyone), then see your bookings. Team members also get a link to the dashboard.
import { fmtDay } from './_session.js';
import { escapeHtml } from './_extras.js';
import { mountSignIn, signOut, GOOGLE_BUTTON } from './_signin.js';

const $ = (s) => document.querySelector(s);
const signinPanel = $('[data-account-signin]');
const account = $('[data-account]');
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

async function show(me) {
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
}

function showSignIn() {
  account.hidden = true; signinPanel.hidden = false;
  $('[data-account-title]').textContent = 'Your bookings';
  $('[data-account-lead]').textContent = 'Sign in to keep all of your family’s Spark bookings in one place.';
}

mountSignIn(signinPanel, { status: $('[data-account-status]'), onSignedIn: (d) => show(d) });
$('[data-account-signout]').addEventListener('click', async () => { await signOut(); showSignIn(); });

fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.json()).then((s) => (s.signedIn ? show(s) : showSignIn())).catch(showSignIn);
