import { BUILTIN_TEAM, resolveTeamList } from './_team-defaults.js';

const STORAGE_KEY = "spark_custom_team";
const FIREBASE_VER = "13.5.1";
const firebaseConfig = {
  apiKey: "AIzaSyBke7emEN0kjDmwVKtYSAwjVatEavQwFXg",
  authDomain: "spark-tutoring-2826d.firebaseapp.com",
  projectId: "spark-tutoring-2826d",
  storageBucket: "spark-tutoring-2826d.firebasestorage.app",
  messagingSenderId: "225950279829",
  appId: "1:225950279829:web:fd32d62595b0e6812f539c"
};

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
    const [appMod, fsMod] = await Promise.all([
      import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-app.js`),
      import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-firestore.js`)
    ]);
    const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
    const db = fsMod.getFirestore(app);
    const id = fsMod.documentId();
    const snap = await fsMod.getDocs(fsMod.query(fsMod.collection(db, "sessions"), fsMod.where(id, ">=", "team_"), fsMod.where(id, "<", "team`")));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((d) => d.type === "team_member" || d.id.startsWith("team_"));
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
