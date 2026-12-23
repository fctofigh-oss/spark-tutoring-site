import { SLOTS, slotLabel, sessionEndMs, sessionStartMs, weekStatus } from './schedule.js';
import { adminFrom, currentWeek, offerSpots, parentEmailsOn, useServerKey, sampleBooking, send, sendConfirmation, sendReminders } from './bot.js';
import { clean, confirmationEmail, emailShell, esc, reminderEmail, timeText } from './emails.js';
import { handleFamily } from './family.js';
import { handleMailingList, unsubscribeUrl, withoutOptOuts } from './mailing.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

async function resendSend(apiKey, payload) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function resendBatch(apiKey, payloads) {
  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payloads),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function handleEmailApi(request, env, origin) {
  const apiKey = env.RESEND_API_KEY || '';
  const from = env.RESEND_FROM || 'Spark Tutoring <noreply@sparktutoring.org>';
  const adminEmail = env.ADMIN_EMAIL || 'Fctofigh@gmail.com';
  const siteUrl = env.SITE_URL || origin || 'https://sparktutoring.org';
  const wrapEmailHtml = (title, body, cta = '', ctaUrl = '', unsubscribe = '') => emailShell({ title, body, cta, ctaUrl, siteUrl, unsubscribe });
  const leaveUrl = (to) => unsubscribeUrl(env, to, siteUrl);

  // only our own pages may ask for an email
  const caller = request.headers.get('origin');
  if (caller && caller !== origin) return json({ ok: false, error: 'Not allowed.' }, 403);

  if (!apiKey) {
    return json({ ok: false, configured: false, error: 'RESEND_API_KEY is not configured in Cloudflare Workers secrets yet.' }, 200);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const kind = String(body?.kind || '').trim();
  const d = body?.data || {};

  // Everything a parent gets automatically waits for PARENT_EMAILS to be switched on
  const toParents = ['booking_confirm', 'booking_cancel', 'waitlist_join'].includes(kind);
  if (toParents && !parentEmailsOn(env)) return json({ ok: false, configured: true, paused: true });

  if (kind === 'booking_confirm') {
    const r = await sendConfirmation(env, d.manageToken, siteUrl).catch(() => ({ ok: false, error: 'The booking could not be read.' }));
    return json({ configured: true, ...r }, r.ok ? 200 : 502);
  }

  if (kind === 'samples') {
    const admin = await adminFrom(env, body.idToken);
    if (!admin) return json({ ok: false, error: 'Please sign in with an admin account.' }, 403);
    const b = sampleBooking(weekStatus().nextDate);
    const results = [];
    const leave = await leaveUrl(admin);
    for (const m of [confirmationEmail(b, siteUrl, leave), reminderEmail(b, siteUrl, leave)]) {
      results.push(await send(env, { to: admin, ...m, subject: `[Sample] ${m.subject}` }));
    }
    const bad = results.find((r) => !r.ok);
    return json({ ok: !bad, configured: true, error: bad?.error || null }, bad ? 502 : 200);
  }

  if (kind === 'booking_cancel') {
    if (!isEmail(d.parentEmail)) return json({ ok: false, error: 'Valid parentEmail required.' }, 400);
    const html = wrapEmailHtml(
      'Your booking has been cancelled',
      `<p>Hi ${esc(clean(d.parentName) || 'there')},</p>
       <p>Your tutoring reservation for <strong>${esc(clean(d.childName) || 'your student')}</strong> has been cancelled and the spot has been reopened for another family.</p>
       <p>You can book another session anytime on our website.</p>`,
      'Book Another Session',
      `${siteUrl}/book`,
      await leaveUrl(d.parentEmail)
    );
    const r = await resendSend(apiKey, {
      from,
      to: [d.parentEmail.trim()],
      reply_to: adminEmail,
      subject: `Booking Cancelled · Spark Tutoring`,
      html,
    });
    return json({ ok: r.ok, configured: true, id: r.data?.id || null }, r.ok ? 200 : 502);
  }

  if (kind === 'waitlist_join') {
    if (!isEmail(d.email)) return json({ ok: false, error: 'Valid email required.' }, 400);
    const times = (Array.isArray(d.times) ? d.times : []).filter((t) => SLOTS.includes(t));
    const what = times.length ? `${esc(timeText(times))} waitlist${clean(d.studentName) ? ` for ${esc(clean(d.studentName))}` : ''}` : 'waitlist';
    const html = wrapEmailHtml(
      'You’re on the Spark Tutoring waitlist',
      `<p>Hi ${esc(clean(d.name) || 'there')},</p>
       <p>You’re on the ${what}. When it’s your turn, we’ll email you and hold the spot for 24 hours so you can claim it.</p>`,
      'See your place in line',
      `${siteUrl}/account`,
      await leaveUrl(d.email)
    );
    const r = await resendSend(apiKey, {
      from,
      to: [d.email.trim()],
      reply_to: adminEmail,
      subject: 'You’re on the Spark Tutoring waitlist',
      html,
    });
    return json({ ok: r.ok, configured: true, id: r.data?.id || null }, r.ok ? 200 : 502);
  }

  if (kind === 'sat_request') {
    const emails = [];
    if (isEmail(d.parentEmail) && parentEmailsOn(env)) {
      emails.push({
        from,
        to: [d.parentEmail.trim()],
        reply_to: adminEmail,
        subject: `SAT Tutoring Request Received · Spark Tutoring`,
        html: wrapEmailHtml(
          'SAT tutoring request received!',
          `<p>Hi ${esc(d.parentName || 'there')},</p>
           <p>We received your in-person SAT tutoring request for <strong>${esc(d.studentName || 'your student')}</strong> (${esc(d.focus || 'SAT Prep')}, \$25/hr with 1500+ tutors).</p>
           <p>A Spark coordinator will reach out shortly to match you with a tutor and confirm your schedule.</p>`,
          'View Your Account',
          `${siteUrl}/account#sat`,
          await leaveUrl(d.parentEmail)
        ),
      });
    }
    emails.push({
      from,
      to: [adminEmail],
      reply_to: isEmail(d.parentEmail) ? d.parentEmail.trim() : adminEmail,
      subject: `New SAT Request: ${d.studentName || 'Student'} (${d.focus || 'SAT'})`,
      html: wrapEmailHtml(
        'New SAT tutoring request',
        `<p><strong>Parent:</strong> ${esc(d.parentName)} (${esc(d.parentEmail)})</p>
         <p><strong>Student:</strong> ${esc(d.studentName)} · ${esc(d.grade || '')}</p>
         <p><strong>Focus:</strong> ${esc(d.focus || '')} · <strong>Location:</strong> ${esc(d.location || '')}</p>
         <p><strong>Availability:</strong> ${esc(d.availability || '')}</p>
         ${d.notes ? `<p><strong>Notes:</strong> ${esc(d.notes)}</p>` : ''}`,
        'Open Admin Panel',
        `${siteUrl}/account#admin`
      ),
    });
    const r = await resendBatch(apiKey, emails);
    return json({ ok: r.ok, configured: true }, r.ok ? 200 : 502);
  }

  if (kind === 'tutor_apply') {
    const emails = [];
    if (isEmail(d.email)) {
      emails.push({
        from,
        to: [d.email.trim()],
        reply_to: adminEmail,
        subject: 'We received your Spark Tutoring volunteer application!',
        html: wrapEmailHtml(
          'Thanks for applying to tutor!',
          `<p>Hi ${esc(d.name || 'there')},</p>
           <p>Thank you for applying to volunteer with <strong>Spark Tutoring</strong>! Our team will review your application and follow up soon with next steps and shift details.</p>
           <p><strong>Subjects:</strong> ${esc((d.subjects || []).join(', ') || 'STEM+')}<br>
           <strong>Preferred shift:</strong> ${esc(d.shift || 'Either 1–3 PM or 3–5 PM')}</p>`,
          'Meet the Team',
          `${siteUrl}/team`
        ),
      });
    }
    emails.push({
      from,
      to: [adminEmail],
      reply_to: isEmail(d.email) ? d.email.trim() : adminEmail,
      subject: `New Tutor Application: ${d.name || 'Applicant'} (${d.grade || ''})`,
      html: wrapEmailHtml(
        'New volunteer tutor application',
        `<p><strong>Name:</strong> ${esc(d.name)}</p>
         <p><strong>Email:</strong> ${esc(d.email)}${d.phone ? ` · <strong>Phone:</strong> ${esc(d.phone)}` : ''}</p>
         <p><strong>School & Grade:</strong> ${esc(d.school || '—')} · ${esc(d.grade || '—')}</p>
         <p><strong>Subjects:</strong> ${esc((d.subjects || []).join(', '))}</p>
         <p><strong>Preferred shift:</strong> ${esc(d.shift || 'Either')}</p>
         ${d.satScore ? `<p><strong>SAT score:</strong> ${esc(d.satScore)}</p>` : ''}
         ${d.notes ? `<p><strong>About them:</strong> ${esc(d.notes)}</p>` : ''}`,
        'Review in Admin Panel',
        `${siteUrl}/account#admin`
      ),
    });
    const r = await resendBatch(apiKey, emails);
    return json({ ok: r.ok, configured: true }, r.ok ? 200 : 502);
  }

  if (kind === 'parent_invite' || kind === 'broadcast') {
    if (!(await adminFrom(env, body.idToken))) return json({ ok: false, error: 'Please sign in with an admin account.' }, 403);
    const asked = Array.isArray(d.recipients) ? d.recipients.filter(isEmail).slice(0, 50) : [];
    if (!asked.length) return json({ ok: false, error: 'At least one valid recipient email is required.' }, 400);
    // never email someone who left, even if their address was pasted in
    const recipients = await withoutOptOuts(asked).catch(() => null);
    if (!recipients) return json({ ok: false, error: 'Couldn’t check who has unsubscribed, so nothing was sent. Please try again.' }, 502);
    const skipped = asked.length - recipients.length;
    if (!recipients.length) return json({ ok: true, configured: true, sent: 0, skipped });
    const subject = String(d.subject || 'Spark Tutoring has moved to our new website!').trim();
    const heading = String(d.heading || subject).trim();
    const messageLines = String(d.message || '').trim().split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('');
    const ctaLabel = String(d.ctaLabel || 'Book a Weekly Session').trim();
    const ctaUrl = String(d.ctaUrl || `${siteUrl}/book`).trim();
    const payloads = await Promise.all(recipients.map(async (to) => {
      const leave = await leaveUrl(to);
      return {
        from,
        to: [to.trim()],
        reply_to: adminEmail,
        subject,
        html: wrapEmailHtml(heading, messageLines || '<p>Book your free weekly K–8 STEM+ tutoring spot online anytime.</p>', ctaLabel, ctaUrl, leave),
        headers: { 'List-Unsubscribe': `<${leave}>` },
      };
    }));
    const r = await resendBatch(apiKey, payloads);
    return json({ ok: r.ok, configured: true, sent: r.ok ? recipients.length : 0, skipped, error: r.ok ? null : (r.data?.message || 'Resend batch error') }, r.ok ? 200 : 502);
  }

  return json({ ok: false, error: `Unknown email kind: ${kind}` }, 400);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    useServerKey(env);

    if (url.pathname === '/api/session' && request.method === 'GET') {
      const tz = env.TIMEZONE || 'America/New_York';
      const capacity = Math.max(1, parseInt(env.DEFAULT_CAPACITY || '4', 10) || 4);
      const now = Date.now();
      const w = await currentWeek(now, tz);
      const slots = SLOTS.map((time) => ({
        time,
        ...slotLabel(time),
        booked: 0,
        remaining: capacity,
      }));
      return json({
        now,
        timeZone: tz,
        sessionDate: w.date,
        startsAt: sessionStartMs(w.date, tz),
        endsAt: sessionEndMs(w.date, tz),
        open: !w.off,
        cancelled: w.off,
        full: false,
        nextOpensAt: w.nextOpensAt,
        nextSessionDate: w.nextDate,
        capacity,
        slots,
      });
    }

    if (url.pathname === '/api/email/status' && request.method === 'GET') {
      return json({
        configured: Boolean(env.RESEND_API_KEY),
        parentEmails: parentEmailsOn(env),
        from: env.RESEND_FROM || 'Spark Tutoring <noreply@sparktutoring.org>',
      });
    }

    if (url.pathname === '/api/email' && request.method === 'POST') {
      return handleEmailApi(request, env, url.origin);
    }

    if (url.pathname === '/api/mailing-list' && request.method === 'POST') {
      return handleMailingList(request, env, url.origin, json);
    }

    const family = await handleFamily(request, url, json);
    if (family) return family;

    return env.ASSETS.fetch(request);
  },

  // The timers (see "triggers" in wrangler.jsonc)
  async scheduled(event, env) {
    useServerKey(env);
    if (event.cron === '*/15 * * * *') {
      const offers = await offerSpots(env, event.scheduledTime, env.SITE_URL || 'https://sparktutoring.org');
      console.log('waitlist', JSON.stringify(offers));
      return;
    }
    const result = await sendReminders(env, event.scheduledTime, env.SITE_URL || 'https://sparktutoring.org');
    console.log('reminders', JSON.stringify(result));
  },
};
