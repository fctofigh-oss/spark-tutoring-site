import { SLOTS, currentWindow, slotLabel } from './schedule.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

function wrapEmailHtml(title, bodyHtml, ctaLabel = '', ctaUrl = '') {
  const cta = ctaLabel && ctaUrl
    ? `<p style="margin:24px 0 8px;"><a href="${esc(ctaUrl)}" style="display:inline-block;background:#f5c842;color:#071538;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;">${esc(ctaLabel)}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f4f5f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:#071538;padding:22px 28px;border-bottom:3px solid #f5c842;">
      <div style="font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#f5c842;font-weight:700;">Spark Tutoring</div>
      <h1 style="margin:6px 0 0;font-size:21px;line-height:1.3;color:#ffffff;">${esc(title)}</h1>
    </div>
    <div style="padding:24px 28px;font-size:15px;line-height:1.6;color:#1f2937;">
      ${bodyHtml}
      ${cta}
    </div>
    <div style="padding:16px 28px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
      Spark Tutoring · Free K–10 STEM+ Tutoring · Howard County, MD<br>
      Questions? Reply to this email or contact <a href="mailto:Fctofigh@gmail.com" style="color:#071538;">Fctofigh@gmail.com</a>.
    </div>
  </div>
</body></html>`;
}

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

  if (kind === 'booking_confirm') {
    if (!isEmail(d.parentEmail)) return json({ ok: false, error: 'Valid parentEmail required.' }, 400);
    const manageUrl = d.manageToken ? `${siteUrl}/booking?t=${encodeURIComponent(d.manageToken)}` : `${siteUrl}/account`;
    const html = wrapEmailHtml(
      'Your weekly tutoring spot is confirmed!',
      `<p>Hi ${esc(d.parentName || 'there')},</p>
       <p>We’ve reserved a recurring weekly spot for <strong>${esc(d.childName || 'your student')}</strong>${d.grade ? ` (Grade ${esc(d.grade)})` : ''}.</p>
       <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
         <tr><td style="padding:8px 0;color:#6b7280;width:110px;">Weekly time</td><td style="padding:8px 0;font-weight:600;">${esc(d.timeText || d.times || 'Saturdays')}</td></tr>
         <tr><td style="padding:8px 0;color:#6b7280;">Subject</td><td style="padding:8px 0;">${esc(d.subject || 'STEM+')}</td></tr>
         <tr><td style="padding:8px 0;color:#6b7280;">Location</td><td style="padding:8px 0;">${esc(d.location || 'Central Branch Library, Columbia, MD')}</td></tr>
       </table>
       <p>Because sessions repeat every week, you only need to sign up once. If your plans change, you can cancel anytime with one click below.</p>`,
      'Manage or Cancel Booking',
      manageUrl
    );
    const r = await resendSend(apiKey, {
      from,
      to: [d.parentEmail.trim()],
      reply_to: adminEmail,
      subject: `Confirmed: ${d.childName || 'Student'} · Spark Tutoring (${d.timeText || 'Weekly'})`,
      html,
    });
    return json({ ok: r.ok, configured: true, id: r.data?.id || null, error: r.ok ? null : (r.data?.message || 'Resend error') }, r.ok ? 200 : 502);
  }

  if (kind === 'booking_cancel') {
    if (!isEmail(d.parentEmail)) return json({ ok: false, error: 'Valid parentEmail required.' }, 400);
    const html = wrapEmailHtml(
      'Your booking has been cancelled',
      `<p>Hi ${esc(d.parentName || 'there')},</p>
       <p>Your tutoring reservation for <strong>${esc(d.childName || 'your student')}</strong>${d.timeText ? ` (${esc(d.timeText)})` : ''} has been cancelled and the spot has been reopened for another family.</p>
       <p>You can book a new weekly spot anytime on our website.</p>`,
      'Book Another Session',
      `${siteUrl}/book`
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
    const html = wrapEmailHtml(
      'You’re on the Spark Tutoring waitlist',
      `<p>Hi ${esc(d.name || 'there')},</p>
       <p>Thanks for joining the waitlist! We’ll email you as soon as a weekly tutoring spot opens up.</p>`,
      'View Schedule',
      `${siteUrl}/book`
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
    if (isEmail(d.parentEmail)) {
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
          `${siteUrl}/account#sat`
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
    const recipients = Array.isArray(d.recipients) ? d.recipients.filter(isEmail).slice(0, 50) : [];
    if (!recipients.length) return json({ ok: false, error: 'At least one valid recipient email is required.' }, 400);
    const subject = String(d.subject || 'Spark Tutoring has moved to our new website!').trim();
    const heading = String(d.heading || subject).trim();
    const messageLines = String(d.message || '').trim().split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('');
    const ctaLabel = String(d.ctaLabel || 'Book a Weekly Session').trim();
    const ctaUrl = String(d.ctaUrl || `${siteUrl}/book`).trim();
    const html = wrapEmailHtml(heading, messageLines || '<p>Book your free weekly K–10 STEM+ tutoring spot online anytime.</p>', ctaLabel, ctaUrl);
    const payloads = recipients.map((to) => ({
      from,
      to: [to.trim()],
      reply_to: adminEmail,
      subject,
      html,
    }));
    const r = await resendBatch(apiKey, payloads);
    return json({ ok: r.ok, configured: true, sent: r.ok ? recipients.length : 0, error: r.ok ? null : (r.data?.message || 'Resend batch error') }, r.ok ? 200 : 502);
  }

  return json({ ok: false, error: `Unknown email kind: ${kind}` }, 400);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/session' && request.method === 'GET') {
      const tz = env.TIMEZONE || 'America/New_York';
      const capacity = Math.max(1, parseInt(env.DEFAULT_CAPACITY || '4', 10) || 4);
      const now = Date.now();
      const w = currentWindow(now, tz);
      const slots = SLOTS.map((time) => ({
        time,
        ...slotLabel(time),
        booked: 0,
        remaining: capacity,
      }));
      return json({
        now,
        timeZone: tz,
        sessionDate: w.sessionDate,
        startsAt: w.startsAt,
        endsAt: w.endsAt,
        closesAt: w.closesAt,
        open: true,
        cancelled: false,
        full: false,
        nextOpensAt: w.nextOpensAt,
        nextSessionDate: w.nextSessionDate,
        capacity,
        slots,
      });
    }

    if (url.pathname === '/api/email/status' && request.method === 'GET') {
      return json({
        configured: Boolean(env.RESEND_API_KEY),
        from: env.RESEND_FROM || 'Spark Tutoring <noreply@sparktutoring.org>',
      });
    }

    if (url.pathname === '/api/email' && request.method === 'POST') {
      return handleEmailApi(request, env, url.origin);
    }

    return env.ASSETS.fetch(request);
  },
};
