// The admin's window for one booking: change it, move it, skip a week, remove it, or add a new one.
// account.js supplies the data and the database calls.
const $ = (id) => document.getElementById(id);
const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
const okEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

/** Bookings store topic, school and notes joined in `note`. This gets the parent's own notes back out. */
export function notesOnly(b) {
  if (typeof b.notes === 'string') return b.notes;
  return String(b.note || '').split(' · ').filter((part) => part && part !== b.topic && !part.startsWith('School: ')).join(' · ');
}
export const joinNote = ({ topic, school, notes }) => [topic, school ? `School: ${school}` : '', notes].filter(Boolean).join(' · ');

export function sessionEditor({ times, blockLabel, spotsLeft, save, add, skip, remove, confirmTwice }) {
  const dialog = $('booking-dialog');
  const form = $('booking-form');
  let now = null; // { booking, siblings, date } while editing, { date } while adding
  let fullOk = ''; // the full time the admin has already been warned about

  const status = (text, bad = false) => {
    $('be-status').textContent = text;
    $('be-status').className = text ? `msg ${bad ? 'error' : 'success'}` : 'msg';
  };
  const values = () => ({
    parentName: $('be-parent').value.trim(), parentEmail: $('be-email').value.trim().toLowerCase(), parentPhone: $('be-phone').value.trim(),
    studentName: $('be-student').value.trim(), grade: $('be-grade').value, subject: $('be-subject').value,
    school: $('be-school').value.trim(), topic: $('be-topic').value.trim(), notes: $('be-notes').value.trim(),
    firstTime: $('be-first').checked, photoOk: $('be-photo').checked,
  });

  function open({ booking = null, siblings = [], date, dateLabel, time }) {
    now = { booking, siblings, date };
    fullOk = '';
    const b = booking || {};
    $('be-title').textContent = booking ? `${b.studentName || 'Student'}, ${blockLabel(b.time)} PM` : 'Add a booking';
    $('be-sub').textContent = booking
      ? (siblings.length ? `Details are shared with ${b.studentName}’s other time${siblings.length > 1 ? 's' : ''} (${siblings.map((s) => blockLabel(s.time)).join(', ')}). Changing the time moves only this one.` : '')
      : `Starting ${dateLabel}. Use this for families who sign up in person or by email.`;
    const fill = { 'be-parent': b.parentName, 'be-email': b.parentEmail, 'be-phone': b.parentPhone, 'be-student': b.studentName, 'be-school': b.school, 'be-topic': b.topic, 'be-notes': notesOnly(b) };
    Object.entries(fill).forEach(([id, v]) => { $(id).value = v || ''; });
    [['be-grade', b.grade], ['be-subject', b.subject]].forEach(([id, v]) => {
      const el = $(id);
      el.querySelectorAll('[data-extra]').forEach((o) => o.remove());
      if (v && ![...el.options].some((o) => o.value === v)) { // keep an older value instead of silently dropping it
        const o = new Option(v, v);
        o.dataset.extra = '';
        el.append(o);
      }
      el.value = v || '';
    });
    $('be-first').checked = b.firstTime === true;
    $('be-photo').checked = b.photoOk === true;
    $('be-time').innerHTML = times.map((t) => `<option value="${t}">${blockLabel(t)} PM</option>`).join('');
    $('be-time').value = b.time || time || times[0];
    $('be-weekly-wrap').hidden = Boolean(booking);
    $('be-weekly').value = 'weekly';
    $('be-save').textContent = booking ? 'Save changes' : 'Add booking';
    $('be-save').disabled = false;
    $('be-more').hidden = !booking;
    $('be-skip').hidden = !b.recurring;
    if (booking) {
      $('be-skip').textContent = `Skip ${dateLabel}`;
      $('be-remove').textContent = b.recurring ? 'Remove weekly booking' : 'Remove booking';
      const after = (action) => async () => { await action(now); dialog.close(); };
      confirmTwice($('be-skip'), 'Tap again to skip', after(skip), { busy: 'Saving…', status: 'be-status', failed: 'That couldn’t be saved. Please try again.' });
      confirmTwice($('be-remove'), 'Tap again to remove', after(remove), { busy: 'Removing…', status: 'be-status', failed: 'That couldn’t be removed. Please try again.' });
    }
    status('');
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = values();
    const time = $('be-time').value;
    const { booking, siblings, date } = now;
    const bad = v.studentName.length < 2 ? ['be-student', 'Please enter the student’s name.']
      : v.parentName.length < 2 ? ['be-parent', 'Please enter the parent’s name.']
        : !okEmail(v.parentEmail) ? ['be-email', 'Please enter a valid email address.'] : null;
    if (bad) {
      status(bad[1], true);
      $(bad[0]).focus();
      return;
    }
    if (siblings.some((s) => s.time === time)) {
      status(`${v.studentName} already has ${blockLabel(time)}.`, true);
      return;
    }
    const btn = $('be-save');
    const label = btn.textContent;
    btn.disabled = true;
    try {
      if (!booking || booking.time !== time) {
        const { left, taken } = await spotsLeft(date, time);
        if (!booking && taken.some((t) => same(t.studentName, v.studentName) && same(t.parentEmail, v.parentEmail))) {
          status(`${v.studentName} is already booked for ${blockLabel(time)}.`, true);
          return;
        }
        if (left <= 0 && fullOk !== time) {
          fullOk = time;
          status(`${blockLabel(time)} is full, or held for the waitlist. Press the button again to add them anyway.`, true);
          return;
        }
      }
      btn.textContent = 'Saving…';
      if (booking) await save({ ...now, values: v, time });
      else await add({ date, values: v, time, recurring: $('be-weekly').value === 'weekly' });
      dialog.close();
    } catch {
      status('That couldn’t be saved. Check your connection and try again.', true);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });
  $('be-close').addEventListener('click', () => dialog.close());
  return open;
}
