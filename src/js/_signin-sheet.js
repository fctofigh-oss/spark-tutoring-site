// Printable sign-in sheet (PDF, US Letter landscape) built in the browser from the dashboard roster.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const NAVY = rgb(0.03, 0.09, 0.26);
const NAVY_2 = rgb(0.055, 0.165, 0.43);
const GOLD = rgb(1, 0.776, 0.1);
const INK = rgb(0.08, 0.09, 0.17);
const MUTED = rgb(0.4, 0.42, 0.5);
const LINE = rgb(0.84, 0.84, 0.86);
const ZEBRA = rgb(0.975, 0.97, 0.95);
const HEAD_BG = rgb(1, 0.965, 0.86);

const W = 792, H = 612, M = 36;
const COLS = [
  ['#', 22], ['Time', 64], ['Student', 122], ['Subject / topic', 110], ['Parent / guardian', 126],
  ['Tutor', 76], ['In', 40], ['Out', 40], ['Parent signature', 120],
];
const ROW = 33;

const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const clock = (mins) => `${((Math.floor(mins / 60) + 11) % 12) + 1}:${String(mins % 60).padStart(2, '0')}`;
/** ["1:00–2:00", "3:30–4:00"] from 30-minute slot starts. */
export function slotRanges(slots) {
  const ms = [...slots].map(minutes).sort((a, b) => a - b);
  const out = [];
  for (const m of ms) { const r = out[out.length - 1]; if (r && r[1] === m) r[1] = m + 30; else out.push([m, m + 30]); }
  return out.map(([a, z]) => `${clock(a)}–${clock(z)}`);
}

export async function buildSignInSheet({ dateLabel, roster, capacity }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Spark Tutoring sign-in sheet – ${dateLabel}`);
  pdf.setAuthor('Spark Tutoring');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logo = null;
  try { logo = await pdf.embedPng(await fetch('/assets/spark-logo-light.png').then((r) => r.arrayBuffer())); } catch { /* text fallback */ }

  // Standard PDF fonts only cover Western characters: strip accents, replace anything else.
  const safe = (s, f = font) => {
    let out = '';
    for (const ch of String(s ?? '').normalize('NFC')) {
      try { f.widthOfTextAtSize(ch, 10); out += ch; } catch {
        const base = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
        try { f.widthOfTextAtSize(base, 10); out += base; } catch { out += '?'; }
      }
    }
    return out;
  };
  const fit = (s, f, size, max) => {
    let t = safe(s, f);
    if (f.widthOfTextAtSize(t, size) <= max) return t;
    while (t.length > 1 && f.widthOfTextAtSize(`${t}…`, size) > max) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };

  const students = roster.filter((r) => r.status === 'confirmed')
    .sort((a, b) => (a.slots[0] || '99').localeCompare(b.slots[0] || '99') || a.childName.localeCompare(b.childName));
  const walkIns = Math.max(4, Math.min(10, (capacity || 4) * 2 - students.length));
  const rows = [...students, ...Array.from({ length: walkIns }, () => null)];

  const top = (page, title, sub) => {
    page.drawRectangle({ x: 0, y: H - 86, width: W, height: 86, color: NAVY });
    page.drawRectangle({ x: 0, y: H - 89, width: W, height: 3, color: GOLD });
    if (logo) { const h = 40; page.drawImage(logo, { x: M, y: H - 63, width: (logo.width / logo.height) * h, height: h }); }
    else page.drawText('Spark', { x: M, y: H - 55, size: 26, font: bold, color: rgb(1, 1, 1) });
    const t1 = safe(title, bold).toUpperCase();
    page.drawText(t1, { x: W - M - bold.widthOfTextAtSize(t1, 10), y: H - 36, size: 10, font: bold, color: GOLD, characterSpacing: 1.5 });
    const t2 = safe(dateLabel, bold);
    page.drawText(t2, { x: W - M - bold.widthOfTextAtSize(t2, 22), y: H - 62, size: 22, font: bold, color: rgb(1, 1, 1) });
    page.drawText(safe(sub), { x: M, y: H - 112, size: 10.5, font, color: MUTED });
  };
  const footer = (page, n, total) => {
    page.drawLine({ start: { x: M, y: 30 }, end: { x: W - M, y: 30 }, thickness: 0.6, color: LINE });
    page.drawText('Spark Tutoring  ·  Free K–8 STEM tutoring  ·  sparktutoring.org', { x: M, y: 17, size: 8.5, font, color: MUTED });
    const p = `Page ${n} of ${total}`;
    page.drawText(p, { x: W - M - font.widthOfTextAtSize(p, 8.5), y: 17, size: 8.5, font, color: MUTED });
  };
  const header = (page, y, cols) => {
    page.drawRectangle({ x: M, y: y - 22, width: W - 2 * M, height: 22, color: HEAD_BG });
    let x = M;
    for (const [label, w] of cols) { page.drawText(safe(label, bold).toUpperCase(), { x: x + 6, y: y - 15, size: 7.5, font: bold, color: NAVY_2, characterSpacing: 0.6 }); x += w; }
    return y - 22;
  };
  const grid = (page, yTop, yBottom, cols) => {
    let x = M;
    for (const [, w] of cols.slice(0, -1)) { x += w; page.drawLine({ start: { x, y: yTop }, end: { x, y: yBottom }, thickness: 0.4, color: LINE }); }
    page.drawRectangle({ x: M, y: yBottom, width: W - 2 * M, height: yTop - yBottom, borderColor: LINE, borderWidth: 0.8 });
  };

  // ----- student pages -----
  const perPage = Math.floor((H - 128 - 22 - 52) / ROW);
  const pages = [];
  for (let i = 0; i < rows.length; i += perPage) pages.push(rows.slice(i, i + perPage));
  const totalPages = pages.length + 1; // + tutor page
  pages.forEach((chunk, pi) => {
    const page = pdf.addPage([W, H]);
    top(page, 'Student sign-in sheet', `Central Branch Library  ·  1:00–5:00 PM  ·  ${students.length} booked  ·  Parents: please sign when you drop off and pick up.`);
    const yTop = H - 128;
    let y = header(page, yTop, COLS);
    chunk.forEach((r, ri) => {
      const n = pi * perPage + ri + 1;
      if ((n % 2) === 0) page.drawRectangle({ x: M, y: y - ROW, width: W - 2 * M, height: ROW, color: ZEBRA });
      page.drawLine({ start: { x: M, y: y - ROW }, end: { x: W - M, y: y - ROW }, thickness: 0.4, color: LINE });
      let x = M;
      const cell = (i) => { const cx = x; x += COLS[i][1]; return cx + 6; };
      const line1 = y - 14, line2 = y - 25;
      page.drawText(String(n), { x: cell(0), y: line1 - 4, size: 9, font, color: MUTED });
      if (r) {
        const times = slotRanges(r.slots);
        const tx = cell(1);
        page.drawText(fit(times[0] || '', bold, 9, COLS[1][1] - 10), { x: tx, y: line1, size: 9, font: bold, color: INK });
        if (times[1]) page.drawText(fit(times.slice(1).join(', '), font, 8, COLS[1][1] - 10), { x: tx, y: line2, size: 8, font, color: MUTED });
        const sx = cell(2);
        page.drawText(fit(r.childName, bold, 10, COLS[2][1] - 12), { x: sx, y: line1, size: 10, font: bold, color: INK });
        page.drawText(fit(`Grade ${r.grade}${r.firstTime ? '  ·  First visit' : ''}`, font, 8, COLS[2][1] - 12), { x: sx, y: line2, size: 8, font, color: r.firstTime ? NAVY_2 : MUTED });
        const jx = cell(3);
        page.drawText(fit(r.subject, font, 9.5, COLS[3][1] - 12), { x: jx, y: line1, size: 9.5, font, color: INK });
        if (r.topic) page.drawText(fit(r.topic, font, 8, COLS[3][1] - 12), { x: jx, y: line2, size: 8, font, color: MUTED });
        const px = cell(4);
        page.drawText(fit(r.parentName, font, 9.5, COLS[4][1] - 12), { x: px, y: line1, size: 9.5, font, color: INK });
        if (r.parentPhone) page.drawText(fit(r.parentPhone, font, 8, COLS[4][1] - 12), { x: px, y: line2, size: 8, font, color: MUTED });
        if (!r.photoOk) { const t = 'No photos'; page.drawText(t, { x: M + COLS.slice(0, 5).reduce((a, c) => a + c[1], 0) - font.widthOfTextAtSize(t, 7) - 6, y: line2, size: 7, font, color: rgb(0.75, 0.3, 0.25) }); }
      } else {
        const wx = cell(1);
        page.drawText('Walk-in', { x: wx, y: line1 - 4, size: 8.5, font, color: rgb(0.7, 0.7, 0.74) });
      }
      y -= ROW;
    });
    grid(page, yTop, y, COLS);
    footer(page, pi + 1, totalPages);
  });

  // ----- tutor page (for volunteer / SSL hours) -----
  const TCOLS = [['#', 22], ['Tutor name', 170], ['School', 150], ['Time in', 70], ['Time out', 70], ['Hours', 58], ['Signature', 180]];
  const page = pdf.addPage([W, H]);
  top(page, 'Tutor sign-in sheet', 'Tutors: sign in when you arrive and out when you leave. We use this sheet to sign off on SSL hours.');
  const yTop = H - 128;
  let y = header(page, yTop, TCOLS);
  for (let n = 1; n <= 12; n++) {
    if (n % 2 === 0) page.drawRectangle({ x: M, y: y - ROW, width: W - 2 * M, height: ROW, color: ZEBRA });
    page.drawLine({ start: { x: M, y: y - ROW }, end: { x: W - M, y: y - ROW }, thickness: 0.4, color: LINE });
    page.drawText(String(n), { x: M + 6, y: y - 19, size: 9, font, color: MUTED });
    y -= ROW;
  }
  grid(page, yTop, y, TCOLS);
  footer(page, totalPages, totalPages);

  return pdf.save();
}
