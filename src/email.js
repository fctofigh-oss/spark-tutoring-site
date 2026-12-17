// Automatic emails ("the email bot").
//
// OFF until you switch it on. To turn it on:
//   1. Make a free account at resend.com, add and verify the sparktutoring.org domain.
//   2. wrangler secret put RESEND_API_KEY
//   3. In wrangler.jsonc set EMAIL_ENABLED to "true" (and check EMAIL_FROM / TEAM_EMAIL), then deploy.
// While it's off nothing is sent; the team dashboard can still preview every email.
//
// What it sends:
//   confirmation  - right after a family books
//   reminder      - Friday evening before the Saturday session (cron in wrangler.jsonc)
//   cancelled     - when a booking is cancelled (by the family or the team)
//   tutor-thanks  - to someone who fills in the tutor volunteer form
//   tutor-alert   - to the team when a new tutor application comes in
// Each one is logged in email_log and never sent twice for the same booking.

import { SLOTS, slotLabel } from './schedule.js';

const SITE = 'https://sparktutoring.org';
const ADDRESS = 'Central Branch Library, 10375 Little Patuxent Pkwy, Columbia, MD 21044';

export const emailOn = (env) => env.EMAIL_ENABLED === 'true' && Boolean(env.RESEND_API_KEY);

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const first = (n) => String(n || '').trim().split(/\s+/)[0] || 'there';

function dayLabel(dateStr) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${dateStr}T12:00:00Z`));
}

/** ["1:00–2:00 PM", "3:30–4:00 PM"] from booked 30-minute slots. */
export function timeRanges(slots) {
  const idx = slots.map((s) => SLOTS.indexOf(s)).filter((i) => i >= 0).sort((a, b) => a - b);
  const runs = [];
  for (const i of idx) { const r = runs[runs.length - 1]; if (r && i === r[1]) r[1] = i + 1; else runs.push([i, i + 1]); }
  return runs.map(([a, z]) => {
    const endSlot = z < SLOTS.length ? SLOTS[z] : null;
    const end = endSlot ? slotLabel(endSlot).start : slotLabel(SLOTS[z - 1]).end;
    return `${slotLabel(SLOTS[a]).start}–${end} PM`;
  });
}

function layout({ preheader, heading, intro, rows = [], button, after = '' }) {
  const table = rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0;border:1px solid #e6e2d6;border-radius:12px;border-collapse:separate">
      ${rows.map(([k, v], i) => `<tr><td style="padding:12px 16px;${i ? 'border-top:1px solid #efece3;' : ''}color:#6b6f80;font-size:13px;width:110px;vertical-align:top">${esc(k)}</td><td style="padding:12px 16px;${i ? 'border-top:1px solid #efece3;' : ''}color:#14182b;font-size:15px;font-weight:600">${v}</td></tr>`).join('')}
    </table>` : '';
  const btn = button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 4px"><tr><td style="background:#ffc61a;border-radius:999px"><a href="${esc(button.href)}" style="display:inline-block;padding:13px 26px;color:#1a1300;font-weight:700;font-size:15px;text-decoration:none">${esc(button.label)}</a></td></tr></table>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(heading)}</title></head>
<body style="margin:0;background:#f4f1e8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1e8;padding:28px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="background:#0a1a4a;background-image:linear-gradient(160deg,#0e2a6e,#071843);border-radius:18px 18px 0 0;padding:26px 30px">
      <img src="${SITE}/assets/spark-logo-light.png" width="104" alt="Spark Tutoring" style="display:block;width:104px;height:auto">
    </td></tr>
    <tr><td style="background:#ffffff;border-radius:0 0 18px 18px;padding:30px 30px 34px">
      <h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:#14182b">${esc(heading)}</h1>
      <p style="margin:0;font-size:15.5px;line-height:1.6;color:#3a3f55">${intro}</p>
      ${table}${btn}${after}
    </td></tr>
    <tr><td style="padding:18px 8px;text-align:center;font-size:12.5px;line-height:1.6;color:#7a7d8c">
      Spark Tutoring · Free K–8 STEM tutoring · Saturdays 1–5 PM<br>${esc(ADDRESS)}<br>
      Questions? Reply to this email or write to <a href="mailto:Fctofigh@gmail.com" style="color:#7a7d8c">Fctofigh@gmail.com</a>.
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

const toText = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|tr|h1|table)>/g, '\n')
  .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, '$2 ($1)').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'")
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*/g, '\n\n').trim();

/** Builds { subject, html, text } for one kind of email. b = booking row (+ slots) or tutor application row. */
export function buildEmail(kind, b) {
  const manage = b.cancel_token ? `${SITE}/booking?t=${b.cancel_token}` : `${SITE}/book`;
  const bookingRows = () => [
    ['Student', `${esc(b.child_name)} · Grade ${esc(b.grade)}`],
    ['When', `${esc(dayLabel(b.session_date))}<br>${timeRanges(b.slots || []).map(esc).join('<br>')}`],
    ['Subject', `${esc(b.subject)}${b.topic ? ` · <span style="font-weight:400">${esc(b.topic)}</span>` : ''}`],
    ['Where', `Central Branch Library<br><span style="font-weight:400">10375 Little Patuxent Pkwy, Columbia</span>`],
  ];
  let m;
  if (kind === 'confirmation') {
    m = {
      subject: `${first(b.child_name)} is booked for ${dayLabel(b.session_date)}`,
      html: layout({
        preheader: `Free STEM tutoring at the Central Branch Library, ${timeRanges(b.slots || []).join(', ')}.`,
        heading: `${first(b.child_name)} is booked!`,
        intro: `Hi ${esc(first(b.parent_name))}, thanks for signing up with Spark Tutoring. Here are the details. Please bring any homework, worksheets or questions ${esc(first(b.child_name))} is working on.`,
        rows: bookingRows(),
        button: { href: manage, label: 'View or cancel booking' },
        after: `<p style="margin:18px 0 0;font-size:14px;line-height:1.6;color:#6b6f80"><a href="${SITE}/api/bookings/${esc(b.cancel_token)}/calendar.ics" style="color:#0e2a6e">Add to calendar</a> · Can’t make it? Please cancel so another student can have the spot.</p>`,
      }),
    };
  } else if (kind === 'reminder') {
    m = {
      subject: `Reminder: Spark Tutoring tomorrow at ${timeRanges(b.slots || [])[0] || '1:00 PM'}`,
      html: layout({
        preheader: 'See you tomorrow at the Central Branch Library.',
        heading: 'See you tomorrow!',
        intro: `Hi ${esc(first(b.parent_name))}, just a reminder that ${esc(first(b.child_name))} has tutoring tomorrow. Come to the Central Branch Library a few minutes early and look for the Spark table.`,
        rows: bookingRows(),
        button: { href: manage, label: 'View or cancel booking' },
      }),
    };
  } else if (kind === 'cancelled') {
    m = {
      subject: `Booking cancelled: ${first(b.child_name)}, ${dayLabel(b.session_date)}`,
      html: layout({
        preheader: 'The spot has been released for another student.',
        heading: 'Your booking was cancelled',
        intro: `Hi ${esc(first(b.parent_name))}, ${esc(first(b.child_name))}’s tutoring on ${esc(dayLabel(b.session_date))} has been cancelled and the spot was released. If this was a mistake, you can book again while sign-ups are open.`,
        button: { href: `${SITE}/book`, label: 'Book another session' },
      }),
    };
  } else if (kind === 'tutor-thanks') {
    m = {
      subject: 'Thanks for volunteering with Spark Tutoring',
      html: layout({
        preheader: 'We got your tutor application.',
        heading: `Thanks, ${first(b.name)}!`,
        intro: 'We got your application to tutor with Spark. Someone from the team will email you within a week about a first Saturday and what to expect. Sessions run every Saturday, 1–5 PM, at the Central Branch Library.',
        rows: [['Subjects', esc(b.subjects)], ['Availability', esc(b.availability)], ...(b.ssl_hours ? [['SSL hours', 'Yes, we’ll sign off on your hours']] : [])],
        button: { href: `${SITE}/team`, label: 'Meet the team' },
      }),
    };
  } else if (kind === 'tutor-alert') {
    m = {
      subject: `New tutor application: ${b.name}`,
      html: layout({
        preheader: `${b.name}, ${b.school}`,
        heading: 'New tutor application',
        intro: `${esc(b.name)} wants to tutor with Spark. Review it in the team dashboard.`,
        rows: [['Name', esc(b.name)], ['Email', `<a href="mailto:${esc(b.email)}" style="color:#0e2a6e">${esc(b.email)}</a>`], ['School', `${esc(b.school)} · ${esc(b.grade)}`],
          ['Subjects', esc(b.subjects)], ['Grades', esc(b.grade_levels || 'Any')], ['Availability', esc(b.availability)]],
        button: { href: `${SITE}/admin`, label: 'Open the dashboard' },
      }),
    };
  } else throw new Error(`Unknown email kind: ${kind}`);
  return { ...m, text: toText(m.html) };
}

/** Sends one email through Resend, at most once per (ref, kind). Does nothing while the bot is off. */
export async function sendOnce(env, { ref, kind, to, data }) {
  if (!emailOn(env)) return { skipped: 'email is off' };
  const claim = await env.DB.prepare('INSERT OR IGNORE INTO email_log (ref, kind, recipient, sent_at, ok) VALUES (?, ?, ?, ?, 0)')
    .bind(ref, kind, to, new Date().toISOString()).run();
  if (!claim.meta.changes) return { skipped: 'already sent' };
  const msg = buildEmail(kind, data);
  let error = null;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM || 'Spark Tutoring <hello@sparktutoring.org>', to: [to], reply_to: env.EMAIL_REPLY_TO || 'Fctofigh@gmail.com', subject: msg.subject, html: msg.html, text: msg.text }),
    });
    if (!r.ok) error = `${r.status} ${(await r.text()).slice(0, 200)}`;
  } catch (err) { error = String(err).slice(0, 200); }
  await env.DB.prepare('UPDATE email_log SET ok = ?, error = ? WHERE ref = ? AND kind = ?').bind(error ? 0 : 1, error, ref, kind).run();
  if (error) console.error('email failed', kind, error);
  return error ? { error } : { sent: true };
}

async function bookingWithSlots(env, id) {
  const b = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first();
  if (!b) return null;
  const { results } = await env.DB.prepare('SELECT slot FROM booking_slots WHERE booking_id = ? ORDER BY slot').bind(id).all();
  return { ...b, slots: results.map((r) => r.slot) };
}

export async function sendBookingEmail(env, bookingId, kind, slotsOverride) {
  if (!emailOn(env)) return;
  const b = await bookingWithSlots(env, bookingId);
  if (!b) return;
  if (slotsOverride) b.slots = slotsOverride;
  await sendOnce(env, { ref: bookingId, kind, to: b.parent_email, data: b });
}

/** Cron: Friday evening reminders for tomorrow's session. */
export async function sendReminders(env, sessionDate) {
  if (!emailOn(env)) return { skipped: 'email is off' };
  const { results } = await env.DB.prepare(
    `SELECT id FROM bookings b WHERE session_date = ? AND status = 'confirmed'
       AND NOT EXISTS (SELECT 1 FROM email_log e WHERE e.ref = b.id AND e.kind = 'reminder')`,
  ).bind(sessionDate).all();
  for (const r of results) await sendBookingEmail(env, r.id, 'reminder');
  return { reminded: results.length };
}

/** A sample of each email for the dashboard preview. */
export function sampleEmail(kind) {
  const booking = { child_name: 'Maya Chen', parent_name: 'Lin Chen', grade: '5', subject: 'Math', topic: 'Long division', session_date: '2026-12-19', slots: ['13:00', '13:30', '15:00'], cancel_token: 'sample-token-for-preview-only' };
  const tutor = { name: 'Jordan Lee', email: 'jordan@example.com', school: 'Centennial High School', grade: '11th grade', subjects: 'Math, Science', grade_levels: '3-5, 6-8', availability: 'Most Saturdays', ssl_hours: 1 };
  return buildEmail(kind, kind.startsWith('tutor') ? tutor : booking);
}

export const EMAIL_KINDS = ['confirmation', 'reminder', 'cancelled', 'tutor-thanks', 'tutor-alert'];
