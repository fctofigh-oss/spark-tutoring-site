import { SLOTS, currentWindow, slotLabel } from './schedule.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });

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

    if (url.pathname === '/book' || url.pathname === '/book/' || url.pathname === '/booking' || url.pathname === '/booking/') {
      return Response.redirect(new URL('/account', url.origin), 302);
    }

    return env.ASSETS.fetch(request);
  },
};
