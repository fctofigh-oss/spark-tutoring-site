// Printable sign-in sheet (PDF, US Letter portrait) built in the browser from the admin roster.
// Dense, printer-friendly layout with spaced write-in boxes and total time instead of sign-in/out times.
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const NAVY = rgb(0.043, 0.122, 0.341);
const INK = rgb(0.1, 0.11, 0.17);
const SOFT = rgb(0.38, 0.4, 0.48);
const BOX = rgb(0.68, 0.71, 0.78);
const HAIR = rgb(0.84, 0.86, 0.9);
const TINT = rgb(0.965, 0.972, 0.988);
const RED = rgb(0.72, 0.16, 0.12);

// US Letter portrait (8.5" x 11")
const W = 612, H = 792, M = 28;
const USABLE = W - M * 2; // 556 pt
const TABLE_TOP = H - 96; // desk illustration rests on this rule
const HEAD = 20, FOOT = 34, TALLY = 28;
const GAP = 8; // horizontal breathing room between boxes
const TUTOR_GAP = 10;

// Student columns (widths + 5 * 8pt gaps = 556pt)
const COLS = [
  ['Slot', 56],
  ['Student', 104],
  ['Parent / phone', 114],
  ['Tutor', 82],
  ['Total time', 54],
  ['Parent signature', 106],
];
// Tutor columns (widths + 3 * 10pt gaps = 556pt)
const TUTOR_COLS = [
  ['Tutor', 156],
  ['School', 136],
  ['Total time', 72],
  ['Signature', 162],
];

const ROW = 30, WALK_ROW = 32, WALK_HEAD = 22, TUTOR_ROW = 30;

const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const clock = (mins) => `${((Math.floor(mins / 60) + 11) % 12) + 1}:${String(mins % 60).padStart(2, '0')}`;
/** ["1:00–2:00", "3:30–4:00"] from 30-minute slot starts. */
export function slotRanges(slots) {
  const ms = [...slots].map(minutes).sort((a, b) => a - b);
  const out = [];
  for (const m of ms) { const r = out[out.length - 1]; if (r && r[1] === m) r[1] = m + 30; else out.push([m, m + 30]); }
  return out.map(([a, z]) => `${clock(a)}–${clock(z)}`);
}

const file = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.arrayBuffer();
};

export async function buildSignInSheet({ dateLabel, location, roster }) {
  const [displayTtf, textTtf, boldTtf, logoPng, deskPng] = await Promise.all([
    '/fonts/print/bricolage-semibold.ttf', '/fonts/print/figtree-regular.ttf', '/fonts/print/figtree-semibold.ttf',
    '/assets/spark-logo-color.png', '/assets/sign-in-desk.png',
  ].map(file));

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`Spark Tutoring sign-in, ${dateLabel}`);
  pdf.setAuthor('Spark Tutoring');
  const display = await pdf.embedFont(displayTtf);
  const text = await pdf.embedFont(textTtf);
  const bold = await pdf.embedFont(boldTtf);
  const logo = await pdf.embedPng(logoPng);
  const desk = await pdf.embedPng(deskPng);

  // Leave out emoji and the like; mark letters the fonts don't have
  const known = new Set(text.getCharacterSet());
  const clean = (s) => [...String(s ?? '').normalize('NFC')]
    .map((ch) => (known.has(ch.codePointAt(0)) ? ch : /\p{L}|\p{N}/u.test(ch) ? '?' : /\s/.test(ch) ? ' ' : ''))
    .join('').replace(/\s+/g, ' ').trim();
  const fit = (s, f, size, max) => {
    let t = clean(s);
    if (f.widthOfTextAtSize(t, size) <= max) return t;
    while (t.length > 1 && f.widthOfTextAtSize(`${t}…`, size) > max) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };

  const line = (page, x1, y1, x2, y2, thickness = 0.5, color = HAIR) =>
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color });
  const put = (page, s, x, y, size, font = text, color = INK) =>
    page.drawText(s, { x, y, size, font, color });
  const xOf = (cols, i, gap = GAP) => M + cols.slice(0, i).reduce((n, c) => n + c[1] + gap, 0);

  /** Spaced-out write-in box with comfortable margins around it. */
  const drawBox = (page, x, rowTop, w, rowH, hint = '') => {
    const padY = 4.5;
    const h = rowH - padY * 2;
    const by = rowTop - rowH + padY;
    page.drawRectangle({
      x, y: by, width: w, height: h,
      borderColor: BOX, borderWidth: 0.65,
    });
    if (hint) {
      put(page, hint, x + 4, by + 3, 6.5, text, BOX);
    }
  };

  const newPage = (title, cols, gap = GAP) => {
    const page = pdf.addPage([W, H]);
    const lh = 22;
    page.drawImage(logo, { x: M - 1, y: H - 20 - lh, width: (logo.width / logo.height) * lh, height: lh });
    const dw = 186, dh = (desk.height / desk.width) * dw;
    const maxTitleW = W - M * 2 - dw - 12;
    put(page, fit(dateLabel, display, 22, maxTitleW), M, H - 68, 22, display, NAVY);
    put(page, fit(title, text, 9.5, maxTitleW), M, H - 83, 9.5, text, INK);
    page.drawImage(desk, { x: W - M - dw, y: TABLE_TOP - 1, width: dw, height: dh });

    line(page, M, TABLE_TOP, W - M, TABLE_TOP, 1.5, NAVY);
    page.drawRectangle({ x: M, y: TABLE_TOP - HEAD, width: USABLE, height: HEAD, color: TINT });
    cols.forEach(([label], i) => {
      put(page, label, xOf(cols, i, gap) + 2, TABLE_TOP - 13.5, 8.5, bold, NAVY);
    });
    line(page, M, TABLE_TOP - HEAD, W - M, TABLE_TOP - HEAD, 0.8, NAVY);
    return page;
  };

  // ----- students -----
  const title = `Student sign-in · 1:00–5:00 PM at ${location}`;
  const students = [...roster].sort(
    (a, b) => (a.slots.join() || '99').localeCompare(b.slots.join() || '99') || a.childName.localeCompare(b.childName),
  );
  const bottom = FOOT + TALLY;
  let page = newPage(title, COLS, GAP);
  let y = TABLE_TOP - HEAD;
  let shownTime = null;

  students.forEach((r) => {
    if (y - ROW < bottom) {
      line(page, M, y, W - M, y, 0.7, NAVY);
      page = newPage(title, COLS, GAP);
      y = TABLE_TOP - HEAD;
      shownTime = null;
    }
    const times = slotRanges(r.slots);
    const time = times.join(', ');
    if (shownTime !== null) {
      line(page, time === shownTime ? xOf(COLS, 1) : M, y, W - M, y, 0.45, time === shownTime ? HAIR : BOX);
    }
    if (time !== shownTime) {
      const shown = times.slice(0, 2);
      shown.forEach((t, i) => {
        const ty = shown.length === 1 ? y - 18.5 : y - 13 - i * 11;
        put(page, fit(t, display, i ? 9 : 10, COLS[0][1]), M + 1, ty, i ? 9 : 10, display, NAVY);
      });
    }
    shownTime = time;

    // Student column: name only (no grade/subject), plus optional tiny flag underneath
    const sx = xOf(COLS, 1) + 2, sw = COLS[1][1] - 4;
    let size = 10.5;
    while (size > 8 && bold.widthOfTextAtSize(clean(r.childName), size) > sw) size -= 0.5;
    const notes = [r.firstTime && ['First visit', NAVY], r.photoOk === false && ['No photos', RED]].filter(Boolean);
    const nameY = notes.length ? y - 13.5 : y - 18.5;
    put(page, fit(r.childName, bold, size, sw), sx, nameY, size, bold, INK);
    if (notes.length) {
      let nx = sx;
      notes.forEach(([tag, color]) => {
        put(page, tag, nx, y - 24, 7.5, bold, color);
        nx += bold.widthOfTextAtSize(tag, 7.5) + 7;
      });
    }

    // Parent / phone column
    const px = xOf(COLS, 2) + 2, pw = COLS[2][1] - 4;
    if (r.parentName && r.parentPhone) {
      put(page, fit(r.parentName, text, 9.5, pw), px, y - 13, 9.5, text, INK);
      put(page, fit(r.parentPhone, text, 8.5, pw), px, y - 23.5, 8.5, text, SOFT);
    } else if (r.parentName) {
      put(page, fit(r.parentName, text, 9.5, pw), px, y - 12.5, 9.5, text, INK);
      line(page, px, y - 25.5, px + pw, y - 25.5, 0.5, BOX);
      put(page, 'Phone', px, y - 23.5, 6.5, text, BOX);
    } else {
      drawBox(page, xOf(COLS, 2), y, COLS[2][1], ROW, 'Name / phone');
    }

    // Spaced write-in boxes: Tutor, Total time, Parent signature
    drawBox(page, xOf(COLS, 3), y, COLS[3][1], ROW);
    drawBox(page, xOf(COLS, 4), y, COLS[4][1], ROW);
    drawBox(page, xOf(COLS, 5), y, COLS[5][1], ROW);

    y -= ROW;
  });

  if (students.length) {
    line(page, M, y, W - M, y, 0.8, NAVY);
  }

  // ----- walk-ins fill the remaining space (or a fresh page if fewer than 3 fit) -----
  const room = Math.floor((y - (students.length ? WALK_HEAD : 0) - bottom) / WALK_ROW);
  if (room < 3) {
    page = newPage(title, COLS, GAP);
    y = TABLE_TOP - HEAD;
  }
  if (students.length) {
    put(page, 'Walk-ins', M + 1, y - 15, 11, display, NAVY);
    y -= WALK_HEAD;
    line(page, M, y, W - M, y, 0.8, NAVY);
  }
  while (y - WALK_ROW >= bottom) {
    drawBox(page, xOf(COLS, 0), y, COLS[0][1], WALK_ROW);
    drawBox(page, xOf(COLS, 1), y, COLS[1][1], WALK_ROW);
    drawBox(page, xOf(COLS, 2), y, COLS[2][1], WALK_ROW, 'Name / phone');
    drawBox(page, xOf(COLS, 3), y, COLS[3][1], WALK_ROW);
    drawBox(page, xOf(COLS, 4), y, COLS[4][1], WALK_ROW);
    drawBox(page, xOf(COLS, 5), y, COLS[5][1], WALK_ROW);
    y -= WALK_ROW;
  }

  // Bottom tally strip
  let tx = M;
  for (const [label, w] of [['Students today', 40], ['Tutors today', 40], ['Sheet kept by', 164]]) {
    put(page, label, tx, FOOT + 6, 9, bold, NAVY);
    tx += bold.widthOfTextAtSize(label, 9) + 6;
    line(page, tx, FOOT + 4, tx + w, FOOT + 4, 0.65, BOX);
    tx += w + 20;
  }

  // ----- tutors (SSL hours record, portrait, spaced boxes) -----
  page = newPage('Tutor sign-in · SSL hours record — please fill in every box.', TUTOR_COLS, TUTOR_GAP);
  y = TABLE_TOP - HEAD;
  while (y - TUTOR_ROW >= FOOT + 4) {
    TUTOR_COLS.forEach(([, w], i) => {
      drawBox(page, xOf(TUTOR_COLS, i, TUTOR_GAP), y, w, TUTOR_ROW);
    });
    y -= TUTOR_ROW;
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    put(p, 'Spark Tutoring · sparktutoring.org', M, 16, 8, text, SOFT);
    const n = `${i + 1} of ${pages.length}`;
    put(p, n, W - M - text.widthOfTextAtSize(n, 8), 16, 8, text, SOFT);
  });
  return pdf.save();
}
