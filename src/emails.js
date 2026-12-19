// Spark's email designs. Plain functions that return { subject, html, text }, so the
// same code makes the real emails, the samples and the tests.
// Email apps ignore most modern CSS: keep to tables, inline styles and hosted PNGs.
import { slotLabel } from './schedule.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Visitor-typed text: one line, no links, and not too long. */
export const clean = (s, max = 80) => String(s ?? '').replace(/(https?:\/\/|www\.)\S*/gi, '').replace(/\S+\.\S+\/\S*/g, '').replace(/[\s<>]+/g, ' ').trim().slice(0, max);

const FONT = "Figtree,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const CONTACT = 'Fctofigh@gmail.com';
const VIEW_BOOKING = 'View or cancel booking';

// Gmail's phone apps recolor emails in dark mode: they flip how light text and flat
// backgrounds are, but leave gradients and images alone. So the blue and gold areas are
// gradients, the heading is a mid-tone yellow (which stays yellow when flipped), and the
// main button's lettering is an image.
const GOLD = '#ffd60a';
const button = (label, url, siteUrl) => `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:30px auto 4px;"><tr><td align="center" bgcolor="${GOLD}" style="background-color:${GOLD};background-image:linear-gradient(${GOLD},${GOLD});border-radius:999px;"><a href="${esc(url)}" style="display:inline-block;padding:18px 30px;font-size:18px;line-height:24px;font-weight:700;color:#061233;text-decoration:none;white-space:nowrap;">${label === VIEW_BOOKING
  ? `<img src="${esc(siteUrl)}/assets/email-view-booking.png" width="215" height="26" alt="${esc(label)}" style="display:block;border:0;color:#061233;font-size:18px;font-weight:700;">`
  : esc(label)}</a></td></tr></table>`;

export function emailShell({ title, preheader = '', body, cta, ctaUrl, siteUrl }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#e9edf6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#e9edf6" style="background:#e9edf6;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:${FONT};">
  <tr><td bgcolor="#0a1c4e" style="background:#0a1c4e;background-image:linear-gradient(160deg,#061233,#12307c);border-radius:18px 18px 0 0;padding:30px 32px 32px;">
    <a href="${esc(siteUrl)}" style="text-decoration:none;"><img src="${esc(siteUrl)}/assets/spark-logo-light.png" width="112" height="54" alt="Spark Tutoring" style="display:block;border:0;color:#ffffff;font-size:22px;font-weight:700;"></a>
    <h1 style="margin:26px 0 0;font-size:30px;line-height:1.2;font-weight:700;color:${GOLD};">${esc(title)}</h1>
  </td></tr>
  <tr><td bgcolor="#ffffff" style="background:#ffffff;padding:28px 32px 32px;font-size:16px;line-height:1.6;color:#26314f;">
    ${body}
    ${cta ? button(cta, ctaUrl, siteUrl) : ''}
  </td></tr>
  <tr><td bgcolor="#f5f7fc" style="background:#f5f7fc;border-radius:0 0 18px 18px;padding:20px 32px;font-size:13px;line-height:1.6;color:#5b6684;">
    Questions? Reply to this email or write to <a href="mailto:${CONTACT}" style="color:#12307c;">${CONTACT}</a>.<br>
    Spark Tutoring, free K–10 tutoring in Columbia, MD
  </td></tr>
</table></td></tr></table>
</body></html>`;
}

export const p = (html) => `<p style="margin:0 0 14px;">${html}</p>`;

export const longDay = (date) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
export const firstName = (n) => clean(n).split(' ')[0] || '';
const listOf = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** ["13:00","13:30","15:00"] -> "1:00–2:00 PM and 3:00–3:30 PM" */
export function timeText(slots) {
  const out = [];
  for (const s of [...new Set(slots)].sort()) {
    const { start, end } = slotLabel(s);
    const last = out[out.length - 1];
    if (last && last.end === start) last.end = end;
    else out.push({ start, end });
  }
  return listOf(out.map((r) => `${r.start}–${r.end} PM`));
}

const row = (label, value) => `<tr><td valign="top" width="84" style="padding:11px 0;border-top:1px solid #e3e8f3;font-size:14px;color:#5b6684;">${label}</td><td valign="top" style="padding:11px 0;border-top:1px solid #e3e8f3;font-size:16px;font-weight:600;color:#0a1c4e;">${value}</td></tr>`;

function details({ date, students, location }) {
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  const [place, ...rest] = location.split(' · ');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border-bottom:1px solid #e3e8f3;">
    ${row('Day', esc(longDay(date)))}
    ${students.map((s) => row(esc(firstName(s.name)), `${esc(timeText(s.slots))}<br><span style="font-size:14px;font-weight:400;color:#5b6684;">${esc([clean(s.subject), clean(s.topic, 120)].filter(Boolean).join(' · '))}</span>`)).join('')}
    ${row('Place', `${esc(place)}${rest.length ? `<br><span style="font-size:14px;font-weight:400;color:#5b6684;">${esc(rest.join(' · '))}</span>` : ''}<br><a href="${esc(maps)}" style="font-size:14px;font-weight:600;color:#12307c;">Get directions</a>`)}
  </table>`;
}

const plain = ({ date, students, location }) => [
  `Day: ${longDay(date)}`,
  ...students.map((s) => `${firstName(s.name)}: ${timeText(s.slots)}${s.subject ? ` (${clean(s.subject)})` : ''}`),
  `Place: ${location}`,
].join('\n');

const manageUrl = (b, siteUrl) => (b.token ? `${siteUrl}/booking?t=${encodeURIComponent(b.token)}` : `${siteUrl}/book#cancel`);
const firstTime = (b) => `${slotLabel(b.students.flatMap((s) => s.slots).sort()[0]).start} PM`;

/** booking: { parentName, date, location, token, students: [{ name, subject, topic, slots }] } */
export function confirmationEmail(b, siteUrl) {
  const names = listOf(b.students.map((s) => firstName(s.name)));
  const title = `${names} ${b.students.length > 1 ? 'are' : 'is'} booked`;
  const hi = `Hi ${firstName(b.parentName) || 'there'},`;
  const lead = `Thanks for signing up. We’ve saved a spot for ${names} on ${longDay(b.date)}.`;
  const bring = 'Bring homework, worksheets, or questions to work on.';
  const change = 'If your plans change, please cancel so another student can have the time.';
  return {
    subject: `You’re booked for ${longDay(b.date)} at ${firstTime(b)}`,
    html: emailShell({
      title, siteUrl, preheader: `${longDay(b.date)}, ${firstTime(b)}, at ${b.location.split(' · ')[0]}`,
      body: p(esc(hi)) + p(esc(lead)) + details(b) + p(bring) + `<p style="margin:0;">${change}</p>`,
      cta: VIEW_BOOKING, ctaUrl: manageUrl(b, siteUrl),
    }),
    text: `${hi}\n\n${lead}\n\n${plain(b)}\n\n${bring}\n${change}\n\nView or cancel: ${manageUrl(b, siteUrl)}\n\nSpark Tutoring`,
  };
}

export function reminderEmail(b, siteUrl) {
  const names = listOf(b.students.map((s) => firstName(s.name)));
  const hi = `Hi ${firstName(b.parentName) || 'there'},`;
  const lead = `A quick reminder that ${names} ${b.students.length > 1 ? 'have' : 'has'} tutoring tomorrow.`;
  const bring = 'Bring homework, worksheets, or questions to work on.';
  const change = 'Can’t make it? Please cancel so another student can have the time.';
  return {
    subject: `Tomorrow at ${firstTime(b)}: tutoring for ${names}`,
    html: emailShell({
      title: `See you tomorrow, ${names}`, siteUrl, preheader: `${longDay(b.date)}, ${firstTime(b)}, at ${b.location.split(' · ')[0]}`,
      body: p(esc(hi)) + p(esc(lead)) + details(b) + p(bring) + `<p style="margin:0;">${change}</p>`,
      cta: VIEW_BOOKING, ctaUrl: manageUrl(b, siteUrl),
    }),
    text: `${hi}\n\n${lead}\n\n${plain(b)}\n\n${bring}\n${change}\n\nView or cancel: ${manageUrl(b, siteUrl)}\n\nSpark Tutoring`,
  };
}
