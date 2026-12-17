/*__ASSETS__*/
/*__IMPACT_API__*/

const STATIC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};

function serveAsset(key, method, status = 200) {
  const asset = STATIC_ASSETS[key];
  if (!asset) return new Response('Not found', { status: 404 });
  const headers = {
    ...STATIC_HEADERS,
    'Content-Type': asset.type,
    'Cache-Control': key.startsWith('assets/') ? 'public, max-age=3600' : 'no-cache',
  };
  const binary = atob(asset.data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Response(method === 'HEAD' ? null : bytes, { status, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.replace(/\/$/, '') === '/api/impact') {
      return getImpactResponse(request, env, ctx);
    }
    if (url.pathname === "/api/notify" && request.method === "POST") {
      try {
        const { type, date, time, studentName, grade, subject, parentEmail } = await request.json();

        const isCancel = type === "cancel";
        const emailSubject = isCancel
          ? `❌ Cancelled: ${studentName} (${date} @ ${time})`
          : `✅ New Booking: ${studentName} (${date} @ ${time})`;

        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: "Spark Tutoring <notifications@sparktutoring.org>",
            to: [env.ADMIN_EMAIL],
            subject: emailSubject,
            html: `
              <h3>${isCancel ? "Booking Cancelled" : "New Tutoring Booking"}</h3>
              <p><strong>Date & Time:</strong> ${date} at ${time}</p>
              <p><strong>Student:</strong> ${studentName} (Grade ${grade})</p>
              <p><strong>Subject:</strong> ${subject}</p>
              <p><strong>Parent Email:</strong> ${parentEmail || "N/A"}</p>
            `,
          }),
        });

        if (!res.ok) {
          return new Response(await res.text(), { status: 500 });
        }
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 400 });
      }
    }
    if (['/impact', '/impact.html', '/impact/'].includes(url.pathname)) {
      return Response.redirect(new URL('/tutoring.html#impact', url).href, 301);
    }
    if (url.pathname.startsWith('/api/')) {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    let path;
    try { path = decodeURIComponent(url.pathname).replace(/^\//, ''); }
    catch { return new Response('Not found', { status: 404 }); }
    if (!path || path.endsWith('/')) path += 'index.html';
    if (!STATIC_ASSETS[path] && !path.includes('.')) path += '.html';
    if (STATIC_ASSETS[path]) return serveAsset(path, request.method);
    // Pages and Workers asset bindings remain available for any non-bundled files.
    if (env?.ASSETS) {
      const response = await env.ASSETS.fetch(request);
      if (response.status !== 404) return response;
    }
    return serveAsset('404.html', request.method, 404);
  },
};
