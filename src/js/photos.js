import { getPublic } from './_family.js';
const STORAGE_KEY = "spark_custom_photos";

const esc = (str) => String(str ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

function formatPhotoDate(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || "")) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return "";
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function readLocalPhotos() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function renderDynamicPhotos(photos) {
  const grid = document.getElementById("gallery-grid");
  if (!grid) return;

  grid.querySelectorAll("[data-dynamic-photo]").forEach((el) => el.remove());

  const sorted = [...photos].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  // Insert newly added photos at the top of the gallery so admins see them right away
  const firstStatic = grid.firstElementChild;
  sorted.forEach((p) => {
    if (!p?.photoDataUrl) return;
    const desc = (p.description || p.caption || "").trim();
    const dateStr = formatPhotoDate(p.dateTaken);
    const lightboxText = [desc, dateStr].filter(Boolean).join(" · ");
    const fig = document.createElement("figure");
    fig.className = "gallery-item reveal is-in" + (desc || dateStr ? " has-meta" : "");
    fig.dataset.dynamicPhoto = p.id || "";
    fig.innerHTML = `
      <button type="button" data-gallery>
        <img src="${esc(p.photoDataUrl)}" alt="${esc(desc || (dateStr ? `Spark Tutoring photo from ${dateStr}` : "Spark Tutoring photo"))}" loading="lazy" decoding="async">
        ${(desc || dateStr) ? `<span class="photo-meta">${dateStr ? `<span class="photo-date-tag">${esc(dateStr)}</span>` : ""}${desc ? `<span class="photo-desc-text">${esc(desc)}</span>` : ""}</span>` : ""}
      </button>
      ${lightboxText ? `<figcaption class="sr-only">${esc(lightboxText)}</figcaption>` : ""}
    `;
    grid.insertBefore(fig, firstStatic);
  });
}

async function fetchRemotePhotos() {
  try {
    return await getPublic('photos');
  } catch {
    return null;
  }
}

const localPhotos = readLocalPhotos();
renderDynamicPhotos(localPhotos);

fetchRemotePhotos().then((remotePhotos) => {
  if (remotePhotos === null) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(remotePhotos)); } catch { /* ignore */ }
  renderDynamicPhotos(remotePhotos);
});
