import { fmtDay } from './_session.js';
import { addDays, isClosedDay, upcomingDay, weekdayOf } from '../schedule.js';
import { ranges, calendarButton, savedBookings, forgetBooking, escapeHtml } from './_extras.js';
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

const TIME_TO_SLOT = {
  '1:00 PM': { time: '13:00', start: '1:00', end: '1:30' },
  '1:30 PM': { time: '13:30', start: '1:30', end: '2:00' },
  '2:00 PM': { time: '14:00', start: '2:00', end: '2:30' },
  '2:30 PM': { time: '14:30', start: '2:30', end: '3:00' },
  '3:00 PM': { time: '15:00', start: '3:00', end: '3:30' },
  '3:30 PM': { time: '15:30', start: '3:30', end: '4:00' },
  '4:00 PM': { time: '16:00', start: '4:00', end: '4:30' },
  '4:30 PM': { time: '16:30', start: '4:30', end: '5:00' },
};
const LOCAL_BOOKINGS_KEY = 'spark_guest_bookings_v1';

const box = document.querySelector('[data-manage]');
const title = document.querySelector('[data-title]');
const token = new URLSearchParams(location.search).get('t') || '';
const star = '<img class="big-star" src="/assets/spark-star.png" alt="" width="259" height="276">';

let db = null;
let fbFs = null;

async function initFirestore() {
  if (db && fbFs) return true;
  try {
    const [appMod, fsMod, authMod] = await Promise.all([
      import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-app.js`),
      import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-firestore.js`),
      import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-auth.js`),
    ]);
    const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
    authMod.getAuth(app); // lets signed-in parents read and cancel their own booking here
    db = fsMod.getFirestore(app);
    fbFs = fsMod;
    return true;
  } catch {
    return false;
  }
}

function readLocalGuestBookings() {
  try {
    const raw = localStorage.getItem(LOCAL_BOOKINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalGuestBookings(list) {
  try { localStorage.setItem(LOCAL_BOOKINGS_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

function sessionStartsAtMs(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return Date.now();
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, 13, 0, 0).getTime();
}

function withTimeout(promise, ms = 3500) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

function nextWeekly(start, skipped = []) {
  let date = upcomingDay(6);
  while (date < start || skipped.includes(date)) date = addDays(date, 7);
  return date;
}

async function isClosed(date) {
  try {
    const snap = await withTimeout(fbFs.getDoc(fbFs.doc(db, 'sessions', date)), 3000);
    // it was booked, so its weekday was running: only a closed setting or a week off counts
    return isClosedDay(date, snap.exists() ? snap.data().closed : undefined, weekdayOf(date));
  } catch { return isClosedDay(date, undefined, weekdayOf(date)); }
}

async function loadBookingByToken(tok) {
  let docs = [];
  let liveOk = false;
  try {
    const ok = await withTimeout(initFirestore(), 3000);
    if (ok && db && fbFs) {
      const snap = await withTimeout(
        fbFs.getDocs(fbFs.query(fbFs.collection(db, 'bookings'), fbFs.where('manageToken', '==', tok))),
        3500,
      );
      docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      liveOk = true;
    }
  } catch { /* fallback to local */ }

  if (!docs.length) {
    docs = readLocalGuestBookings().filter((b) => b.manageToken === tok && (!liveOk || String(b.id).startsWith('local_')));
  }

  if (docs.length) {
    const first = docs[0];
    const start = first.startDate || first.date;
    const date = first.recurring ? nextWeekly(start || '', first.cancelledDates || []) : first.date || start;
    const slots = docs
      .map((d) => TIME_TO_SLOT[d.time])
      .filter(Boolean);
    return {
      docIds: docs.map((d) => d.id),
      status: 'confirmed',
      canCancel: true,
      closed: await isClosed(date),
      sessionDate: date,
      startsAt: sessionStartsAtMs(date),
      slots,
      childName: first.studentName || 'Student',
      grade: first.grade || '',
      subject: first.subject || 'STEM+',
      topic: first.topic || '',
      parentName: first.parentName || '',
      parentEmail: first.parentEmail || '',
      location: first.location || 'Central Branch Library · 10375 Little Patuxent Pkwy, Columbia, MD 21044',
    };
  }

  // the live list loaded without it: it was cancelled, so drop this device's copy too
  if (liveOk) {
    forgetBooking(tok);
    writeLocalGuestBookings(readLocalGuestBookings().filter((b) => b.manageToken !== tok));
    return null;
  }

  // Fallback to device-saved summary in spark-bookings
  const saved = savedBookings().find((b) => b.token === tok);
  if (saved) {
    return {
      docIds: [],
      status: 'confirmed',
      canCancel: true,
      sessionDate: saved.sessionDate,
      startsAt: saved.startsAt || sessionStartsAtMs(saved.sessionDate),
      slots: saved.slots || [],
      childName: saved.childName || 'Student',
      grade: saved.grade || '',
      subject: saved.subject || 'STEM+',
      topic: saved.topic || '',
      parentName: saved.parentName || '',
      parentEmail: saved.parentEmail || '',
      location: saved.location || 'Central Branch Library · 10375 Little Patuxent Pkwy, Columbia, MD 21044',
    };
  }

  return null;
}

function render(b) {
  const rs = ranges(b.slots || []);
  const cancelled = b.status === 'cancelled';
  title.textContent = cancelled ? 'Booking cancelled' : b.closed ? 'No tutoring this Saturday' : `See you ${fmtDay(b.sessionDate)}`;
  box.innerHTML = `${star}
    <p>${cancelled ? 'The spot has been released for another student. You’re welcome to book again anytime.' : b.closed ? `The session on ${fmtDay(b.sessionDate)} is closed, so please don’t travel to the library that day.` : 'Here are your details. Bring homework, worksheets, or questions.'}</p>
    <div class="confirmation-ticket">
      <dl>
        <dt>Student</dt><dd>${escapeHtml(b.childName)}${b.grade ? ` · Grade ${escapeHtml(b.grade)}` : ''}</dd>
        <dt>Schedule</dt><dd>${fmtDay(b.sessionDate)}</dd>
        ${rs.length ? `<dt>Time</dt><dd>${rs.map((r) => `${r.from}–${r.to} PM`).join('<br>')}</dd>` : ''}
        <dt>Subject</dt><dd>${escapeHtml(b.subject)}${b.topic ? ` · <span style="font-weight:500">${escapeHtml(b.topic)}</span>` : ''}</dd>
        <dt>Location</dt><dd>${escapeHtml(b.location)}</dd>
        ${b.parentName ? `<dt>Parent</dt><dd>${escapeHtml(b.parentName)}${b.parentEmail ? ` (${escapeHtml(b.parentEmail)})` : ''}</dd>` : ''}
      </dl>
    </div>
    ${cancelled || b.closed ? '' : `<div class="cal-row">${calendarButton([{ ...b, token }])}</div>`}
    <div class="hero-actions" data-actions>
      ${cancelled ? '<a class="button button-gold" href="/book">Book a session</a>' : `
        ${b.canCancel ? '<button class="button button-ghost" type="button" data-cancel>Cancel booking</button>' : ''}`}
    </div>
    <p class="status-msg" data-status role="status"></p>`;

  const cancel = box.querySelector('[data-cancel]');
  cancel?.addEventListener('click', async () => {
    if (cancel.dataset.armed !== 'true') {
      cancel.dataset.armed = 'true';
      cancel.textContent = 'Confirm cancellation';
      cancel.classList.add('is-armed');
      setTimeout(() => {
        if (cancel.isConnected && cancel.dataset.armed === 'true') {
          cancel.dataset.armed = '';
          cancel.textContent = 'Cancel booking';
          cancel.classList.remove('is-armed');
        }
      }, 4500);
      return;
    }
    cancel.disabled = true;
    cancel.textContent = 'Cancelling…';
    const status = box.querySelector('[data-status]');
    try {
      const ok = await initFirestore();
      const live = b.docIds.filter((id) => !String(id).startsWith('local_'));
      if (live.length) {
        // only say "cancelled" if the live booking was really removed
        if (!ok || !db) throw new Error('offline');
        await Promise.all(live.map((id) => fbFs.deleteDoc(fbFs.doc(db, 'bookings', id))));
        if (b.parentEmail) {
          try {
            await fbFs.addDoc(fbFs.collection(db, 'bookings'), {
              type: 'mailing_list',
              status: 'cancelled',
              parentName: b.parentName || 'Parent',
              parentEmail: b.parentEmail.trim().toLowerCase(),
              studentName: b.childName || '',
              grade: b.grade || '',
              cancelledDate: b.sessionDate || '',
              cancelledBy: 'parent',
              cancelledAt: Date.now(),
              createdAt: fbFs.serverTimestamp(),
            });
          } catch { /* non-blocking */ }
        }
      }
      const nextLocal = readLocalGuestBookings().filter((item) => item.manageToken !== token);
      writeLocalGuestBookings(nextLocal);
      forgetBooking(token);
      if (b.parentEmail) {
        sendAutoEmail('booking_cancel', {
          parentName: b.parentName,
          parentEmail: b.parentEmail,
          childName: b.childName,
        });
      }
      render({ ...b, status: 'cancelled', slots: [] });
    } catch {
      status.dataset.state = 'error';
      status.textContent = 'We couldn’t cancel that online. Please email Fctofigh@gmail.com and we’ll take care of it.';
      cancel.disabled = false;
      cancel.textContent = 'Cancel booking';
      cancel.dataset.armed = '';
    }
  });
}

(async () => {
  if (!token) {
    box.innerHTML = `${star}<h2>Missing booking link</h2><p>Open the link from your confirmation page to view your booking.</p><div class="hero-actions"><a class="button button-gold" href="/book">Book a session</a></div>`;
    return;
  }
  const booking = await loadBookingByToken(token);
  if (!booking) {
    box.innerHTML = `${star}<h2>We couldn’t find that booking</h2><p>It may have already been cancelled, or the link may be incomplete.</p><div class="hero-actions"><a class="button button-gold" href="/book">Book a session</a><a class="button button-ghost" href="/contact">Contact us</a></div>`;
    return;
  }
  render(booking);
})();
