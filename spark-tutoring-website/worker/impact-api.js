// Server-only: expose the four public totals, never the spreadsheet URL or rows.
const IMPACT_SOURCE_CSV_URL = "https://docs.google.com/spreadsheets/d/1-RzJXPn1r8airWQxNNpvcq0O-kBl0rlybd0iKhchvsU/gviz/tq?tqx=out:csv&gid=1927303780&range=A4:J9&headers=0&tq=options%20no_format";
const IMPACT_MAX_CSV_BYTES = 8192;
const IMPACT_FRESH_MS = 60000;
const IMPACT_CACHE_MS = 300000;
const IMPACT_TIMEOUT_MS = 8000;

function parseImpactCsv(text) {
  const input = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  let endedRow = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += character;
      }
      endedRow = false;
      continue;
    }

    if (character === ",") {
      row.push(field);
      field = "";
      closedQuote = false;
      endedRow = false;
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      closedQuote = false;
      endedRow = true;
    } else if (character === '"' && field === "" && !closedQuote) {
      quoted = true;
      endedRow = false;
    } else {
      if (closedQuote || character === '"') throw new Error("Invalid CSV");
      field += character;
      endedRow = false;
    }
  }
  if (quoted) throw new Error("Invalid CSV");
  if (!endedRow || row.length > 0 || field.length > 0 || closedQuote) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length !== 2 || rows.some((values) => values.length !== 9)) {
    throw new Error("Unexpected totals shape");
  }
  return rows;
}

function parseImpactNumber(cell, integer = false) {
  const text = cell.trim();
  if (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) {
    throw new Error("Invalid total");
  }
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0 || (integer && !Number.isSafeInteger(number))) {
    throw new Error("Invalid total");
  }
  return number;
}

async function readImpactCsv(response) {
  const length = response.headers.get("content-length");
  if (length !== null && Number(length) > IMPACT_MAX_CSV_BYTES) {
    throw new Error("Totals response too large");
  }
  if (!response.body) throw new Error("Empty totals response");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > IMPACT_MAX_CSV_BYTES) {
        await reader.cancel();
        throw new Error("Totals response too large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

async function fetchImpactMetrics() {
  const controller = new AbortController();
  let timer;
  try {
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("Totals request timed out"));
      }, IMPACT_TIMEOUT_MS);
    });
    const operation = (async () => {
      const response = await fetch(IMPACT_SOURCE_CSV_URL, {
        signal: controller.signal,
        headers: { Accept: "text/csv" },
        redirect: "follow",
      });
      if (!response.ok) throw new Error("Totals request failed");
      const rows = parseImpactCsv(await readImpactCsv(response));
      // Validate the other aggregate count cells too; return only approved totals.
      parseImpactNumber(rows[1][4], true);
      parseImpactNumber(rows[1][8], true);
      return {
        sessions: parseImpactNumber(rows[0][0], true),
        students: parseImpactNumber(rows[1][0], true),
        studentHours: parseImpactNumber(rows[0][8]),
        tutorHours: parseImpactNumber(rows[0][4]),
      };
    })();
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function validImpactCache(value) {
  if (!value || typeof value !== "object" || !value.metrics || typeof value.checkedAt !== "string") return null;
  const metrics = {};
  for (const name of ["sessions", "students", "studentHours", "tutorHours"]) {
    const number = value.metrics[name];
    if (typeof number !== "number" || !Number.isFinite(number) || number < 0) return null;
    if ((name === "sessions" || name === "students") && !Number.isSafeInteger(number)) return null;
    metrics[name] = number;
  }
  const checked = Date.parse(value.checkedAt);
  if (!Number.isFinite(checked) || checked > Date.now()) return null;
  return { metrics, checkedAt: new Date(checked).toISOString(), stale: false };
}

function impactResponse(request, payload, status = 200, extraHeaders = {}) {
  return new Response(request.method === "HEAD" ? null : JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

export async function getImpactResponse(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return impactResponse(request, { error: "Please use GET or HEAD." }, 405, { Allow: "GET, HEAD" });
  }

  let cache;
  let cacheKey;
  let cached;
  try {
    cache = typeof caches !== "undefined" ? caches.default : undefined;
    cacheKey = new Request(new URL("/__impact-cache/v1", request.url).href, { method: "GET" });
    if (cache) {
      const response = await cache.match(cacheKey);
      if (response) cached = validImpactCache(await response.json());
    }
  } catch {
    // Cache availability is optional; fetch directly when it cannot be read.
    cached = null;
  }

  if (cached && Date.now() - Date.parse(cached.checkedAt) <= IMPACT_FRESH_MS) {
    return impactResponse(request, cached);
  }

  try {
    const metrics = await fetchImpactMetrics();
    const payload = { metrics, checkedAt: new Date().toISOString(), stale: false };
    if (cache && cacheKey) {
      const cachedResponse = new Response(JSON.stringify(payload), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" },
      });
      try {
        const write = Promise.resolve(cache.put(cacheKey, cachedResponse)).catch(() => {});
        if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(write);
        else await write;
      } catch {
        // A cache write failure must not hide successfully retrieved public totals.
      }
    }
    return impactResponse(request, payload);
  } catch {
    if (cached && Date.now() - Date.parse(cached.checkedAt) <= IMPACT_CACHE_MS) {
      return impactResponse(request, { ...cached, stale: true });
    }
    return impactResponse(request, { error: "Tutoring totals are temporarily unavailable. Please try again soon." }, 502);
  }
}
