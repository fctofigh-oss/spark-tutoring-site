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

// Gmail's phone apps recolor live text in dark mode but leave gradients and images alone, so
// live text on the blue gradient can fade into it. Anything on blue or gold is therefore an
// image. Live text only sits on the flat white areas, where text and background flip together.
const GOLD = '#ffd60a';
const picture = (siteUrl, file, width, height, alt, color, center = false) => `<img src="${esc(siteUrl)}/assets/${file}.png" width="${width}" height="${height}" alt="${esc(alt)}" style="display:block;border:0;width:${width}px;max-width:100%;height:auto;${center ? 'margin:0 auto;' : ''}color:${color};font-size:22px;font-weight:700;">`;
const HEADINGS = {
  booked: ['email-booked', 222, 40, 'You’re booked!'],
  tomorrow: ['email-tomorrow', 283, 40, 'See you tomorrow!'],
};
// The main button is one picture, shape and words together, so no app can shift the words.
const button = (label, url, siteUrl) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:28px 0 4px;"><tr><td align="center">${label === VIEW_BOOKING
  ? `<a href="${esc(url)}" style="display:inline-block;text-decoration:none;color:#12307c;">${picture(siteUrl, 'email-button', 280, 60, label, '#12307c', true)}</a>`
  : `<a href="${esc(url)}" style="display:inline-block;padding:16px 28px;border-radius:999px;background-color:#ffffff;border:2px solid #12307c;font-size:18px;line-height:24px;font-weight:700;color:#12307c;text-decoration:none;">${esc(label)}</a>`}</td></tr></table>`;

export function emailShell({ title, heading, preheader = '', body, cta, ctaUrl, siteUrl, unsubscribe = '' }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#e9edf6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#e9edf6" style="background:#e9edf6;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:${FONT};">
  <tr><td bgcolor="#0a1c4e" style="background:#0a1c4e;background-image:linear-gradient(160deg,#061233,#12307c);border-radius:18px 18px 0 0;padding:30px 32px 32px;">
    <a href="${esc(siteUrl)}" style="text-decoration:none;"><img src="${esc(siteUrl)}/assets/spark-logo-light.png" width="112" height="54" alt="Spark Tutoring" style="display:block;border:0;color:#ffffff;font-size:22px;font-weight:700;"></a>
    ${HEADINGS[heading] ? `<h1 style="margin:24px 0 0;font-size:30px;line-height:1.2;">${picture(siteUrl, ...HEADINGS[heading], GOLD)}</h1>` : ''}
  </td></tr>
  <tr><td bgcolor="#ffffff" style="background:#ffffff;padding:28px 32px 32px;font-size:16px;line-height:1.6;color:#26314f;">
    ${HEADINGS[heading] ? '' : `<h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;font-weight:700;color:#0a1c4e;">${esc(title)}</h1>`}
    ${body}
    ${cta ? button(cta, ctaUrl, siteUrl) : ''}
  </td></tr>
  <tr><td bgcolor="#f5f7fc" style="background:#f5f7fc;border-radius:0 0 18px 18px;padding:20px 32px;font-size:13px;line-height:1.6;color:#46506d;">
    Questions? Reply to this email or write to <a href="mailto:${CONTACT}" style="color:#12307c;">${CONTACT}</a>.<br>
    Spark Tutoring, free K–8 tutoring in Columbia, MD${unsubscribe ? `<br>
    Don’t want news from Spark? <a href="${esc(unsubscribe)}" style="color:#12307c;">Unsubscribe from the mailing list</a>.` : ''}
  </td></tr>
</table></td></tr></table>
</body></html>`;
}

const leave = (url) => (url ? `\nUnsubscribe from the mailing list: ${url}` : '');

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

const row = (label, value) => `<tr><td valign="top" width="84" style="padding:11px 0;border-top:1px solid #e3e8f3;font-size:14px;color:#46506d;">${label}</td><td valign="top" style="padding:11px 0;border-top:1px solid #e3e8f3;font-size:16px;font-weight:600;color:#0a1c4e;">${value}</td></tr>`;

// With one student the email already says who it's for; with more, each time needs a name beside it.
const about = (s, students) => [students.length > 1 ? firstName(s.name) : '', clean(s.subject), clean(s.topic, 120)].filter(Boolean);

function details({ date, students, location }) {
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  const [place, ...rest] = location.split(' · ');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border-bottom:1px solid #e3e8f3;">
    ${row('Day', esc(longDay(date)))}
    ${students.map((s) => row('Time', `${esc(timeText(s.slots))}<br><span style="font-size:14px;font-weight:400;color:#46506d;">${esc(about(s, students).join(' · '))}</span>`)).join('')}
    ${row('Place', `${esc(place)}${rest.length ? `<br><span style="font-size:14px;font-weight:400;color:#46506d;">${esc(rest.join(' · '))}</span>` : ''}<br><a href="${esc(maps)}" style="font-size:14px;font-weight:600;color:#12307c;">Get directions</a>`)}
  </table>`;
}

const plain = ({ date, students, location }) => [
  `Day: ${longDay(date)}`,
  ...students.map((s) => `Time: ${timeText(s.slots)}${about(s, students).length ? ` (${about(s, students).join(', ')})` : ''}`),
  `Place: ${location}`,
].join('\n');

const manageUrl = (b, siteUrl) => (b.token ? `${siteUrl}/booking?t=${encodeURIComponent(b.token)}` : `${siteUrl}/book#cancel`);
const firstTime = (b) => `${slotLabel(b.students.flatMap((s) => s.slots).sort()[0]).start} PM`;

/** booking: { parentName, date, location, token, students: [{ name, subject, topic, slots }] } */
export function confirmationEmail(b, siteUrl, unsubscribe = '') {
  const names = listOf(b.students.map((s) => firstName(s.name)));
  const title = `${names} ${b.students.length > 1 ? 'are' : 'is'} booked`;
  const hi = `Hi ${firstName(b.parentName) || 'there'},`;
  const lead = `Thanks for signing up. We’ve saved a spot for ${names} on ${longDay(b.date)}.`;
  const bring = 'Bring homework, worksheets, or questions to work on.';
  const change = 'If your plans change, please cancel so another student can have the time.';
  return {
    subject: `You’re booked for ${longDay(b.date)} at ${firstTime(b)}`,
    html: emailShell({
      title, heading: 'booked', siteUrl, unsubscribe, preheader: `${longDay(b.date)}, ${firstTime(b)}, at ${b.location.split(' · ')[0]}`,
      body: p(esc(hi)) + p(esc(lead)) + details(b) + p(bring) + `<p style="margin:0;">${change}</p>`,
      cta: VIEW_BOOKING, ctaUrl: manageUrl(b, siteUrl),
    }),
    text: `${hi}\n\n${lead}\n\n${plain(b)}\n\n${bring}\n${change}\n\nView or cancel: ${manageUrl(b, siteUrl)}\n\nSpark Tutoring${leave(unsubscribe)}`,
  };
}

export function reminderEmail(b, siteUrl, unsubscribe = '') {
  const names = listOf(b.students.map((s) => firstName(s.name)));
  const hi = `Hi ${firstName(b.parentName) || 'there'},`;
  const lead = `A quick reminder that ${names} ${b.students.length > 1 ? 'have' : 'has'} tutoring tomorrow.`;
  const bring = 'Bring homework, worksheets, or questions to work on.';
  const change = 'Can’t make it? Please cancel so another student can have the time.';
  return {
    subject: `Tomorrow at ${firstTime(b)}: tutoring for ${names}`,
    html: emailShell({
      title: `See you tomorrow, ${names}`, heading: 'tomorrow', siteUrl, unsubscribe, preheader: `${longDay(b.date)}, ${firstTime(b)}, at ${b.location.split(' · ')[0]}`,
      body: p(esc(hi)) + p(esc(lead)) + details(b) + p(bring) + `<p style="margin:0;">${change}</p>`,
      cta: VIEW_BOOKING, ctaUrl: manageUrl(b, siteUrl),
    }),
    text: `${hi}\n\n${lead}\n\n${plain(b)}\n\n${bring}\n${change}\n\nView or cancel: ${manageUrl(b, siteUrl)}\n\nSpark Tutoring${leave(unsubscribe)}`,
  };
}


const claimBy = (ms, timeZone) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(ms));

/** A weekly spot opened for the next family on the waitlist. entry: { id, parentName, studentName, timeKey, subject, date, location, offerExpiresAt } */
export function spotOpenEmail(e, siteUrl, timeZone, unsubscribe = '') {
  const b = { date: e.date, location: e.location, students: [{ name: e.studentName, subject: e.subject, slots: [e.timeKey] }] };
  const name = firstName(e.studentName) || 'your student';
  const time = timeText([e.timeKey]);
  const hi = `Hi ${firstName(e.parentName) || 'there'},`;
  const lead = `A weekly ${time} spot opened up, and ${name} is next on the waitlist. The first session would be ${longDay(e.date)}.`;
  const hold = `We’re holding it for you until ${claimBy(e.offerExpiresAt, timeZone)}. After that it goes to the next family.`;
  const url = `${siteUrl}/book?claim=${encodeURIComponent(e.id)}`;
  return {
    subject: `A ${time} spot opened up for ${name}`,
    html: emailShell({
      title: 'Your spot is ready to claim', siteUrl, unsubscribe, preheader: hold,
      body: p(esc(hi)) + p(esc(lead)) + details(b) + `<p style="margin:0;">${esc(hold)}</p>`,
      cta: 'Claim this spot', ctaUrl: url,
    }),
    text: `${hi}\n\n${lead}\n\n${plain(b)}\n\n${hold}\n\nClaim this spot: ${url}\n\nSpark Tutoring${leave(unsubscribe)}`,
  };
}

// Invitation design for families who already have a reserved spot.
// The caller supplies the existing claim URL and reservation details.
export function claimSpotEmail({ parentName = '', slots = [], claimUrl, siteUrl }) {
  const greeting = firstName(parentName);
  const rows = slots.map((slot) => {
    const label = [clean(slot.studentName), clean(slot.day), clean(slot.time), clean(slot.location, 120)]
      .filter(Boolean);
    return label.length ? row('Reserved', label.map(esc).join('<br>')) : '';
  }).join('');
  const body = [
    p(greeting ? `Hi ${esc(greeting)},` : 'Hello,'),
    p('Your Spark Tutoring spot is reserved. Finish setting up your family account to review your details and get ready for your session.'),
    rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border-bottom:1px solid #e3e8f3;">${rows}</table>` : '',
    p('Use the button below to claim your spot. If anything looks incorrect, reply to this email and we’ll help.')
  ].join('');
  return {
    subject: 'Claim your spot at Spark Tutoring',
    html: emailShell({
      title: 'Claim your spot',
      preheader: 'Finish your family setup for your reserved Spark Tutoring session.',
      body, cta: 'Claim your spot', ctaUrl: claimUrl, siteUrl
    }),
    text: [
      greeting ? `Hi ${greeting},` : 'Hello,',
      'Your Spark Tutoring spot is reserved. Finish setting up your family account.',
      ...slots.map(slot => [slot.studentName, slot.day, slot.time, slot.location].filter(Boolean).join(' · ')),
      `Claim your spot: ${claimUrl}`,
      `Questions? Reply to this email or write to ${CONTACT}.`
    ].filter(Boolean).join('\n\n')
  };
}
