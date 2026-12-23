import { getPublic } from './_family.js';
import { BUILTIN_TEAM, resolveTeamList } from './_team-defaults.js';

const STORAGE_KEY = "spark_custom_team";

const esc = (str) => String(str ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

function getInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "ST";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function readLocalTeam() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildMemberCard(m) {
  const isExec = m.group === "executive";
  const article = document.createElement("article");
  article.className = "member reveal is-in";
  article.dataset.dynamicMember = m.id || "";
  if (m.builtinId) article.id = m.builtinId;
  const mediaHtml = m.photoDataUrl
    ? `<figure><img src="${esc(m.photoDataUrl)}" alt="${esc(m.name)}" loading="lazy" decoding="async"></figure>`
    : `<figure><div class="member-placeholder" aria-hidden="true">${esc(getInitials(m.name))}</div></figure>`;
  article.innerHTML = `
    ${mediaHtml}
    <span class="member-badge ${isExec ? "is-exec" : "is-tutor"}">${isExec ? "Executive" : "Tutor"}</span>
    <h2>${esc(m.name)}</h2>
    <p class="role">${esc(m.role)}</p>
    ${m.bio ? `<p>${esc(m.bio)}</p>` : ""}
  `;
  return article;
}

function renderTeam(savedMembers) {
  const execGrid = document.getElementById("executives-grid");
  const tutorsGrid = document.getElementById("tutors-grid");
  const emptyNote = document.getElementById("tutors-empty-note");
  if (!execGrid || !tutorsGrid) return;

  const resolved = resolveTeamList(savedMembers);
  const execs = resolved.filter((m) => m.group === "executive")
    .sort((a, b) => (a.order || 999) - (b.order || 999) || (a.createdAt || 0) - (b.createdAt || 0));
  const tutors = resolved.filter((m) => m.group !== "executive")
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  // Replace grids cleanly so edited/deleted built-in executives reflect immediately
  execGrid.innerHTML = "";
  tutorsGrid.innerHTML = "";

  execs.forEach((m) => execGrid.appendChild(buildMemberCard(m)));
  tutors.forEach((m) => tutorsGrid.appendChild(buildMemberCard(m)));

  if (emptyNote) {
    emptyNote.classList.toggle("hidden", tutors.length > 0);
  }
}

async function fetchRemoteTeam() {
  try {
    return await getPublic('team');
  } catch {
    return null;
  }
}

const localMembers = readLocalTeam();
if (localMembers.length) renderTeam(localMembers);

fetchRemoteTeam().then((remoteMembers) => {
  if (remoteMembers === null) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(remoteMembers)); } catch { /* ignore */ }
  renderTeam(remoteMembers);
});
