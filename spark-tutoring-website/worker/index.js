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
