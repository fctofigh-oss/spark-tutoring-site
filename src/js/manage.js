import { fmtDay, testNowParam } from './_session.js';
import { ranges, calendarRow, forgetBooking, escapeHtml, firstName } from './_extras.js';

const box = document.querySelector('[data-manage]');
const title = document.querySelector('[data-title]');
const token = new URLSearchParams(location.search).get('t') || '';
const api = `/api/bookings/${encodeURIComponent(token)}${testNowParam()}`;

const star = '<img class="big-star" src="/assets/spark-star.png" alt="" width="259" height="276">';

function render(b) {
  const rs = ranges(b.slots);
  const cancelled = b.status === 'cancelled';
  title.textContent = cancelled ? 'Booking cancelled' : `See you ${fmtDay(b.sessionDate)}`;
  box.innerHTML = `${star}
    <p>${cancelled ? 'The spot has been released for another student. You’re welcome to book again anytime.' : 'Here are the details. Bring homework, worksheets or questions.'}</p>
    <div class="confirmation-ticket">
      <dl>
        <dt>Student</dt><dd>${escapeHtml(b.childName)} · Grade ${escapeHtml(b.grade)}</dd>
        <dt>Date</dt><dd>${fmtDay(b.sessionDate)}</dd>
        ${rs.length ? `<dt>Time</dt><dd>${rs.map((r) => `${r.from}–${r.to} PM`).join('<br>')}</dd>` : ''}
        <dt>Subject</dt><dd>${escapeHtml(b.subject)}${b.topic ? ` · <span style="font-weight:500">${escapeHtml(b.topic)}</span>` : ''}</dd>
        <dt>Parent</dt><dd>${escapeHtml(b.parentName)}</dd>
      </dl>
    </div>
    ${cancelled ? '' : calendarRow({ token, startsAt: b.startsAt, slots: b.slots, childName: b.childName, subject: b.subject })}
    <div class="hero-actions" data-actions>
      ${cancelled ? '<a class="button button-gold" href="/book">Book a session</a>' : `
        ${b.canCancel ? '<button class="button button-ghost" type="button" data-cancel>Cancel booking</button>' : ''}`}
    </div>
    <p class="status-msg" data-status role="status"></p>`;

  const cancel = box.querySelector('[data-cancel]');
  cancel?.addEventListener('click', async () => {
    // two-step confirm without a blocking dialog
    if (cancel.dataset.armed !== 'true') {
      cancel.dataset.armed = 'true';
      cancel.textContent = 'Confirm cancellation';
      cancel.classList.add('is-armed');
      setTimeout(() => { if (cancel.isConnected && cancel.dataset.armed === 'true') { cancel.dataset.armed = ''; cancel.textContent = 'Cancel booking'; cancel.classList.remove('is-armed'); } }, 4000);
      return;
    }
    cancel.disabled = true; cancel.textContent = 'Cancelling…';
    const status = box.querySelector('[data-status]');
    try {
      const r = await fetch(api, { method: 'DELETE' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error);
      forgetBooking(token);
      render({ ...b, status: 'cancelled', slots: [] });
    } catch (err) {
      status.dataset.state = 'error';
      status.textContent = err.message || 'We couldn’t cancel that. Please try again or email us.';
      cancel.disabled = false; cancel.textContent = 'Cancel booking'; cancel.dataset.armed = '';
    }
  });
}

(async () => {
  if (!token) {
    box.innerHTML = `${star}<h2>Missing booking link</h2><p>Open the link from your confirmation page to view your booking.</p><div class="hero-actions"><a class="button button-gold" href="/book">Book a session</a></div>`;
    return;
  }
  try {
    const r = await fetch(api, { cache: 'no-store' });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    render(data);
  } catch (err) {
    box.innerHTML = `${star}<h2>We couldn’t find that booking</h2><p>${escapeHtml(err.message || 'Please check the link and try again.')}</p><div class="hero-actions"><a class="button button-gold" href="/book">Book a session</a><a class="button button-ghost" href="/contact">Contact us</a></div>`;
  }
})();
