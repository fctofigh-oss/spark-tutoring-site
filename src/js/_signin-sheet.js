// Printable sign-in sheet (PDF, US Letter landscape) built in the browser from the admin roster.
// Made for a pen: tall rows, wide write-in columns, and white paper that doesn't eat printer ink.
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const NAVY = rgb(0.043, 0.122, 0.341);
const INK = rgb(0.1, 0.11, 0.17);
const SOFT = rgb(0.36, 0.38, 0.45);
const HAIR = rgb(0.72, 0.74, 0.79);
const RED = rgb(0.72, 0.16, 0.12);

const W = 792, H = 612, M = 34;
const TABLE_TOP = H - 122; // the illustration's desk stands on this line
const HEAD = 21, FOOT = 46;
const COLS = [
  ['Time', 78], ['Student', 152], ['Parent or guardian', 140], ['Tutor', 94], ['In', 54], ['Out', 54], ['Parent signature', 152],
];
const TUTOR_COLS = [['Tutor', 186], ['School', 146], ['In', 64], ['Out', 64], ['Hours', 58], ['Signature', 206]];
const ROW = 48, WALK_ROW = 54, WALK_HEAD = 24, TUTOR_ROW = 42, TALLY = 34;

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
  const wrap = (s, f, size, max, lines) => {
    const out = [''];
    for (const word of clean(s).split(' ')) {
      const next = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) <= max || !out[out.length - 1]) out[out.length - 1] = next;
      else out.push(word);
    }
    return (out.length > lines ? [...out.slice(0, lines - 1), out.slice(lines - 1).join(' ')] : out).map((l) => fit(l, f, size, max));
  };

  const line = (page, x1, y1, x2, y2, thickness = 0.5, color = HAIR) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color });
  const put = (page, s, x, y, size, font = text, color = INK) => page.drawText(s, { x, y, size, font, color });
  const xOf = (cols, i) => M + cols.slice(0, i).reduce((n, c) => n + c[1], 0);
  /** A line to write on, with its small label underneath, the way paper forms do it. */
  const blank = (page, label, x, y, w) => {
    line(page, x, y, x + w, y, 0.5, SOFT);
    put(page, label, x, y - 8, 7, text, SOFT);
  };

  const newPage = (title, cols) => {
    const page = pdf.addPage([W, H]);
    const lh = 30;
    page.drawImage(logo, { x: M - 1, y: H - 24 - lh, width: (logo.width / logo.height) * lh, height: lh });
    put(page, clean(dateLabel), M, H - 87, 28, display, NAVY);
    put(page, clean(title), M, H - 106, 11.5, text, INK);
    const dw = 246, dh = (desk.height / desk.width) * dw;
    page.drawImage(desk, { x: W - M - dw, y: TABLE_TOP - 1, width: dw, height: dh });
    line(page, M, TABLE_TOP, W - M, TABLE_TOP, 1.6, NAVY);
    cols.forEach(([label], i) => put(page, label, xOf(cols, i) + (i ? 7 : 0), TABLE_TOP - 14.5, 9.5, bold, NAVY));
    line(page, M, TABLE_TOP - HEAD, W - M, TABLE_TOP - HEAD, 0.7, NAVY);
    return page;
  };
  const columnRules = (page, cols, from, yTop, yBottom) => {
    for (let i = from; i < cols.length; i++) line(page, xOf(cols, i), yTop, xOf(cols, i), yBottom);
  };

  // ----- students -----
  const title = `Student sign-in. Tutoring runs 1:00–5:00 PM at ${location}.`;
  const students = [...roster].sort((a, b) => (a.slots.join() || '99').localeCompare(b.slots.join() || '99') || a.childName.localeCompare(b.childName));
  const bottom = FOOT + TALLY;
  let page = newPage(title, COLS);
  let y = TABLE_TOP - HEAD;
  let shownTime = null;
  const closePage = () => {
    columnRules(page, COLS, 3, TABLE_TOP - HEAD, y);
    line(page, M, y, W - M, y, 0.7, NAVY);
  };

  students.forEach((r) => {
    if (y - ROW < bottom) { closePage(); page = newPage(title, COLS); y = TABLE_TOP - HEAD; shownTime = null; }
    const times = slotRanges(r.slots);
    const time = times.join(', ');
    // students who share a time read as one group
    if (shownTime !== null) line(page, time === shownTime ? xOf(COLS, 1) : M, y, W - M, y, 0.5, time === shownTime ? HAIR : SOFT);
    if (time !== shownTime) times.slice(0, 3).forEach((t, i) => put(page, t, M, y - 17 - i * 13, i ? 10.5 : 12.5, display, NAVY));
    shownTime = time;

    const sx = xOf(COLS, 1) + 7, sw = COLS[1][1] - 14;
    let size = 13; // long names get smaller before they get cut
    while (size > 8.5 && bold.widthOfTextAtSize(clean(r.childName), size) > sw) size -= 0.5;
    put(page, fit(r.childName, bold, size, sw), sx, y - 17, size, bold);
    const grade = r.grade === 'K' ? 'Kindergarten' : /^\d+$/.test(r.grade) ? `Grade ${r.grade}` : '';
    const about = [grade, r.subject].filter(Boolean).join(', ') + (r.topic ? `: ${r.topic}` : '');
    wrap(about, text, 9, sw, 2).forEach((l, i) => put(page, l, sx, y - 29 - i * 11, 9, text, SOFT));

    const px = xOf(COLS, 2) + 7, pw = COLS[2][1] - 14;
    if (r.parentName) put(page, fit(r.parentName, text, 11, pw), px, y - 17, 11);
    if (r.parentPhone) put(page, fit(r.parentPhone, text, 10, pw), px, y - 30, 10);
    else blank(page, 'Phone', px, y - 35, pw);
    const notes = [r.firstTime && ['First visit', NAVY], r.photoOk === false && ['No photos', RED]].filter(Boolean);
    let nx = px + pw;
    notes.reverse().forEach(([t, color]) => { nx -= bold.widthOfTextAtSize(t, 8.5); put(page, t, nx, y - 43, 8.5, bold, color); nx -= 8; });
    y -= ROW;
  });

  // ----- walk-ins fill what's left, with room to write everything we'd ask for -----
  const room = Math.floor((y - (students.length ? WALK_HEAD : 0) - bottom) / WALK_ROW);
  if (room < 3) { closePage(); page = newPage(title, COLS); y = TABLE_TOP - HEAD; }
  if (students.length) {
    if (room >= 3) closePage();
    put(page, 'Walk-ins', M, y - 16, 12.5, display, NAVY);
    y -= WALK_HEAD;
    line(page, M, y, W - M, y, 0.7, NAVY);
  }
  const walkTop = y;
  while (y - WALK_ROW >= bottom) {
    blank(page, 'Time', M, y - 43, COLS[0][1] - 12);
    const sx = xOf(COLS, 1) + 7, sw = COLS[1][1] - 14;
    blank(page, 'Name', sx, y - 19, sw);
    blank(page, 'Grade', sx, y - 43, 34);
    blank(page, 'Subject', sx + 42, y - 43, sw - 42);
    const px = xOf(COLS, 2) + 7, pw = COLS[2][1] - 14;
    blank(page, 'Name', px, y - 19, pw);
    blank(page, 'Phone', px, y - 43, pw);
    y -= WALK_ROW;
    line(page, M, y, W - M, y);
  }
  columnRules(page, COLS, 3, walkTop, y);
  let tx = M;
  for (const [label, w] of [['Students today', 46], ['Tutors today', 46], ['Sheet kept by', 190]]) {
    put(page, label, tx, FOOT + 4, 10, bold, NAVY);
    tx += bold.widthOfTextAtSize(label, 10) + 8;
    line(page, tx, FOOT + 2, tx + w, FOOT + 2, 0.6, SOFT);
    tx += w + 26;
  }

  // ----- tutors (this page is the record for SSL hours) -----
  page = newPage('Tutor sign-in. This page is our record for SSL hours, so please fill in every box.', TUTOR_COLS);
  y = TABLE_TOP - HEAD;
  while (y - TUTOR_ROW >= FOOT) { y -= TUTOR_ROW; line(page, M, y, W - M, y); }
  columnRules(page, TUTOR_COLS, 1, TABLE_TOP - HEAD, y);

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    put(p, 'Spark Tutoring, sparktutoring.org', M, 20, 8.5, text, SOFT);
    const n = `${i + 1} of ${pages.length}`;
    put(p, n, W - M - text.widthOfTextAtSize(n, 8.5), 20, 8.5, text, SOFT);
  });
  return pdf.save();
}
