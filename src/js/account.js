import { forgetBooking } from "./_extras.js";
import { setPortalUser } from './_portal-header.js';
import { getA11yPrefs, saveA11yPrefs, resetA11yPrefs } from './_a11y.js';

// Toggle this flag to true only when previewing the dashboard without Firebase Auth
const PAUSE_AUTH_FOR_PREVIEW = false;

const FIREBASE_VER = "13.5.1";
const firebaseConfig = {
  apiKey: "AIzaSyBke7emEN0kjDmwVKtYSAwjVatEavQwFXg",
  authDomain: "spark-tutoring-2826d.firebaseapp.com",
  projectId: "spark-tutoring-2826d",
  storageBucket: "spark-tutoring-2826d.firebasestorage.app",
  messagingSenderId: "225950279829",
  appId: "1:225950279829:web:fd32d62595b0e6812f539c",
  measurementId: "G-0NMQTTXWWG"
};

let app = null;
let auth = null;
let db = null;
let createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, linkWithCredential, updatePassword;
let doc, setDoc, getDoc, getDocs, addDoc, deleteDoc, collection, query, where, serverTimestamp;
let firebaseLoadError = null;
let firebaseReadyPromise = null;

function initFirebase() {
  if (firebaseReadyPromise) return firebaseReadyPromise;
  firebaseReadyPromise = (async () => {
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-app.js`),
        import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-auth.js`),
        import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-firestore.js`)
      ]);
      ({ createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, linkWithCredential, updatePassword } = authMod);
      ({ doc, setDoc, getDoc, getDocs, addDoc, deleteDoc, collection, query, where, serverTimestamp } = fsMod);
      app = appMod.initializeApp(firebaseConfig);
      auth = authMod.getAuth(app);
      db = fsMod.getFirestore(app);
      firebaseLoadError = null;
      return true;
    } catch (err) {
      firebaseLoadError = err;
      return false;
    }
  })();
  return firebaseReadyPromise;
}

async function ensureFirebase() {
  const ok = await initFirebase();
  if (!ok || !auth || !db) {
    throw new Error(
      "Could not connect to Firebase authentication" +
      (firebaseLoadError?.message ? ` (${firebaseLoadError.message})` : "") +
      ". Please check your internet connection or disable content blockers and try again."
    );
  }
}

const TIME_SLOTS = [
  "1:00 PM", "1:30 PM", "2:00 PM", "2:30 PM",
  "3:00 PM", "3:30 PM", "4:00 PM", "4:30 PM"
];
const MAX_PER_DAY = 3;
const WEEKLY_WEEKS_AHEAD = 8;
const CONFIG_DOC_ID = "site_config";

const STORAGE_KEYS = {
  previewSessions: "spark_preview_sessions_v1",
  previewBookings: "spark_preview_bookings_v1",
  customTeam: "spark_custom_team",
  customPhotos: "spark_custom_photos",
  satRequests: "spark_sat_requests",
  unlockedCodes: "spark_unlocked_codes_v1"
};

const HOCO_LIBRARIES = [
  { id: "central", name: "Central Branch Library", address: "10375 Little Patuxent Pkwy, Columbia, MD 21044" },
  { id: "miller", name: "Miller Branch Library", address: "9421 Frederick Rd, Ellicott City, MD 21042" },
  { id: "east-columbia", name: "East Columbia Branch Library", address: "6600 Cradlerock Way, Columbia, MD 21045" },
  { id: "elkridge", name: "Elkridge Branch Library", address: "6540 Washington Blvd, Elkridge, MD 21075" },
  { id: "glenwood", name: "Glenwood Branch Library", address: "2350 MD-97, Cooksville, MD 21723" },
  { id: "savage", name: "Savage Branch Library", address: "9525 Durness Ln, Laurel, MD 20723" }
];
const DEFAULT_CONFIG = {
  locationPreset: "central",
  locationName: HOCO_LIBRARIES[0].name,
  locationAddress: HOCO_LIBRARIES[0].address,
  locationNotes: "",
  defaultCapacity: 4,
  accessCodeEnabled: false,
  accessCode: ""
};

let previewMode = PAUSE_AUTH_FOR_PREVIEW;
let previewRole = "admin";
let currentUser = null;
let userProfile = null;
let siteConfig = { ...DEFAULT_CONFIG };
let savedStudents = [];
let sessionDocsByDate = new Map();
let allSaturdays = [];
let allWorkshops = [];
let allTeamMembers = [];
let allGalleryPhotos = [];
let allSatRequests = [];
let pendingBooking = null; // { mode: 'workshop', workshop }
let latestMailingList = [];
let activeEmailFilter = "all"; // 'all' | 'signed_up' | 'waitlist'
let pendingTeamPhotoData = "";
let pendingGalleryPhotoData = "";
let adminPreviewingLock = false;
let currentUserHasBookings = false;

const $ = (id) => document.getElementById(id);
const esc = (str) => String(str ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const setMsg = (id, text, isErr = false) => {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = text ? "msg " + (isErr ? "error" : "success") : "msg";
};

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Date helpers (local calendar YYYY-MM-DD so Saturdays never shift across time zones)
function toYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseYMD(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || "")) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function isSaturdayYMD(ymd) {
  const dt = parseYMD(ymd);
  return Boolean(dt && dt.getDay() === 6);
}

function formatDateLabel(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return ymd || "";
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

// Detects the current day/time and finds the closest upcoming Saturday.
// On Saturday before 5:00 PM (end of tutoring), returns today; at/after 5:00 PM, advances to next Saturday.
function getClosestUpcomingSaturday(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = start.getDay(); // 0 = Sun ... 6 = Sat
  let daysUntilSat = (6 - day + 7) % 7;
  if (day === 6 && now.getHours() >= 17) {
    daysUntilSat = 7;
  }
  start.setDate(start.getDate() + daysUntilSat);
  return start;
}

function getUpcomingSaturdays(count = WEEKLY_WEEKS_AHEAD) {
  const start = getClosestUpcomingSaturday();
  const list = [];
  for (let i = 0; i < count; i++) {
    const sat = new Date(start);
    sat.setDate(start.getDate() + i * 7);
    list.push(toYMD(sat));
  }
  return list;
}

// ---------- Storage abstraction (Preview localStorage <-> Live Firestore) ----------
function ensurePreviewSeeded() {
  const closestSat = getUpcomingSaturdays(2);
  const nextSat = closestSat[0];
  const followingSat = closestSat[1] || nextSat;

  let sessionsMap = readLS(STORAGE_KEYS.previewSessions, null);
  if (!sessionsMap || typeof sessionsMap !== "object") {
    sessionsMap = {
      [CONFIG_DOC_ID]: { type: "config", ...DEFAULT_CONFIG },
      workshop_sample_1: {
        type: "workshop",
        title: "Intro to Scratch & Python",
        date: followingSat,
        time: "2:00 PM – 3:30 PM",
        location: `${HOCO_LIBRARIES[1].name} · ${HOCO_LIBRARIES[1].address}`,
        capacity: 12,
        description: "Hands-on coding workshop for grades 3–8. Laptops are welcome or share one with a tutor.",
        open: true
      }
    };
    writeLS(STORAGE_KEYS.previewSessions, sessionsMap);
  }

  let bookingsList = readLS(STORAGE_KEYS.previewBookings, null);
  if (!Array.isArray(bookingsList)) {
    bookingsList = [
      {
        id: "bk_sample_1",
        type: "tutoring",
        userId: "preview-admin",
        parentName: "Finn (Preview)",
        parentEmail: "Fctofigh@gmail.com",
        date: nextSat,
        startDate: nextSat,
        time: "1:00 PM",
        recurring: true,
        studentName: "Maya",
        grade: "5",
        subject: "Math",
        note: "Fractions & word problems"
      },
      {
        id: "bk_sample_2",
        type: "tutoring",
        userId: "sample-parent-2",
        parentName: "Priya Sharma",
        parentEmail: "priya.sharma@example.com",
        date: nextSat,
        startDate: nextSat,
        time: "2:00 PM",
        recurring: true,
        studentName: "Liam",
        grade: "7",
        subject: "English / Reading & Writing",
        note: "Essay structure & grammar"
      },
      {
        id: "wl_sample_1",
        type: "mailing_list",
        status: "waitlist",
        userId: "sample-waitlist-1",
        parentName: "Jordan Rivera",
        parentEmail: "jordan.rivera@example.com",
        studentName: "Leo",
        grade: "4",
        requestedDate: nextSat
      }
    ];
    writeLS(STORAGE_KEYS.previewBookings, bookingsList);
  }
}

async function dbGetAllSessions() {
  if (previewMode) {
    ensurePreviewSeeded();
    const map = readLS(STORAGE_KEYS.previewSessions, {});
    return Object.entries(map).map(([id, data]) => ({ id, ...data }));
  }
  const snap = await getDocs(collection(db, "sessions"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function dbSetSessionDoc(id, data, merge = true) {
  if (previewMode) {
    ensurePreviewSeeded();
    const map = readLS(STORAGE_KEYS.previewSessions, {});
    map[id] = merge && map[id] ? { ...map[id], ...data } : { ...data };
    writeLS(STORAGE_KEYS.previewSessions, map);
    return;
  }
  const payload = { ...data, updatedAt: serverTimestamp() };
  await setDoc(doc(db, "sessions", id), payload, { merge });
}

async function dbDeleteSessionDoc(id) {
  if (previewMode) {
    ensurePreviewSeeded();
    const map = readLS(STORAGE_KEYS.previewSessions, {});
    delete map[id];
    writeLS(STORAGE_KEYS.previewSessions, map);
    return;
  }
  await deleteDoc(doc(db, "sessions", id));
}

async function dbGetAllBookings() {
  if (previewMode) {
    ensurePreviewSeeded();
    return readLS(STORAGE_KEYS.previewBookings, []);
  }
  const snap = await getDocs(collection(db, "bookings"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function dbGetBookingsByField(field, value) {
  if (previewMode) {
    const all = await dbGetAllBookings();
    return all.filter((b) => b[field] === value);
  }
  const snap = await getDocs(query(collection(db, "bookings"), where(field, "==", value)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function dbAddBookingDoc(data) {
  if (previewMode) {
    ensurePreviewSeeded();
    const list = readLS(STORAGE_KEYS.previewBookings, []);
    const item = { id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ...data, createdAt: Date.now() };
    list.push(item);
    writeLS(STORAGE_KEYS.previewBookings, list);
    return item.id;
  }
  const ref = await addDoc(collection(db, "bookings"), { ...data, createdAt: serverTimestamp() });
  return ref.id;
}

async function dbUpdateBookingDoc(id, data) {
  if (previewMode) {
    ensurePreviewSeeded();
    const list = readLS(STORAGE_KEYS.previewBookings, []);
    const idx = list.findIndex((b) => b.id === id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...data };
      writeLS(STORAGE_KEYS.previewBookings, list);
    }
    return;
  }
  await setDoc(doc(db, "bookings", id), { ...data, updatedAt: serverTimestamp() }, { merge: true });
}

async function dbDeleteBookingDoc(id) {
  if (previewMode) {
    ensurePreviewSeeded();
    const list = readLS(STORAGE_KEYS.previewBookings, []).filter((b) => b.id !== id);
    writeLS(STORAGE_KEYS.previewBookings, list);
    return;
  }
  await deleteDoc(doc(db, "bookings", id));
}

// ---------- Image compression helper for Team & Photos uploads ----------
function compressImageFile(file, maxDim = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Please select an image file (JPG, PNG, or WebP)."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not decode image file."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        try {
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve({ dataUrl, width, height });
        } catch (err) {
          reject(err);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function getInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "ST";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

// ---------- Location & Howard County Library Presets ----------
function formatLocationLine(overrideLocation = "") {
  if (overrideLocation && overrideLocation.trim()) return overrideLocation.trim();
  const parts = [siteConfig.locationName, siteConfig.locationAddress].filter(Boolean);
  const base = parts.join(" · ");
  return siteConfig.locationNotes ? `${base} (${siteConfig.locationNotes})` : base;
}

function findLibraryPreset(nameOrId) {
  if (!nameOrId) return null;
  const lower = nameOrId.trim().toLowerCase();
  return HOCO_LIBRARIES.find((l) => l.id === lower || l.name.toLowerCase() === lower) || null;
}

function populateLibraryDropdowns() {
  const libraryOptions = HOCO_LIBRARIES.map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join("");
  if ($("admin-day-loc-preset")) {
    $("admin-day-loc-preset").innerHTML = libraryOptions + `<option value="custom">Custom location…</option>`;
  }
  if ($("ws-loc-preset")) {
    $("ws-loc-preset").innerHTML = `<option value="default">Use default location</option>` + libraryOptions + `<option value="custom">Custom location…</option>`;
  }
}

function syncAdminDayLocationControls() {
  const presetSel = $("admin-day-loc-preset");
  if (!presetSel) return;
  const val = presetSel.value;
  const isCustom = val === "custom";
  $("admin-day-custom-wrap").classList.toggle("hidden", !isCustom);
  $("admin-day-preset-preview").classList.toggle("hidden", isCustom);
  $("admin-day-loc-name").required = isCustom;
  $("admin-day-loc-address").required = isCustom;

  if (!isCustom) {
    const lib = findLibraryPreset(val) || HOCO_LIBRARIES[0];
    $("admin-day-loc-name").value = lib.name;
    $("admin-day-loc-address").value = lib.address;
    $("admin-day-preset-preview").innerHTML = `<strong>${esc(lib.name)}</strong> · ${esc(lib.address)}`;
  }
}

function loadAdminDayFormForDate(date) {
  if (!$("admin-day-loc-preset")) return;
  const override = sessionDocsByDate.get(date);
  const cap = override?.slots?.[TIME_SLOTS[0]] ?? siteConfig.defaultCapacity ?? 4;
  $("admin-cap").value = cap;

  const locPreset = override?.locationPreset || (!override?.location ? siteConfig.locationPreset : "");
  const locName = override?.locationName || (!override?.location ? siteConfig.locationName : "");
  const locAddr = override?.locationAddress || (!override?.location ? siteConfig.locationAddress : "");
  const locNotes = override?.locationNotes !== undefined ? override.locationNotes : (siteConfig.locationNotes || "");

  const matched = findLibraryPreset(locPreset) || findLibraryPreset(locName)
    || (override?.location ? HOCO_LIBRARIES.find((l) => override.location.toLowerCase().startsWith(l.name.toLowerCase())) : null);

  if (matched && locPreset !== "custom") {
    $("admin-day-loc-preset").value = matched.id;
  } else if (override?.location && !locName) {
    $("admin-day-loc-preset").value = "custom";
    const parts = override.location.split("·").map((p) => p.trim());
    $("admin-day-loc-name").value = parts[0] || override.location;
    $("admin-day-loc-address").value = parts.slice(1).join(" · ") || "";
  } else {
    $("admin-day-loc-preset").value = "custom";
    $("admin-day-loc-name").value = locName || "";
    $("admin-day-loc-address").value = locAddr || "";
  }
  $("admin-day-notes").value = locNotes;
  if ($("admin-day-access-code")) {
    $("admin-day-access-code").value = /^\d{4}$/.test(override?.accessCode || "") ? override.accessCode : "";
  }
  syncAdminDayLocationControls();
}

function applyLocationUI() {
  $("intro-location-name").textContent = siteConfig.locationName || DEFAULT_CONFIG.locationName;
  const addrLine = siteConfig.locationNotes
    ? `${siteConfig.locationAddress} · ${siteConfig.locationNotes}`
    : siteConfig.locationAddress;
  $("intro-location-address").textContent = addrLine || DEFAULT_CONFIG.locationAddress;
}

populateLibraryDropdowns();
$("admin-day-loc-preset").onchange = syncAdminDayLocationControls;
$("admin-date").onchange = () => loadAdminDayFormForDate($("admin-date").value);
$("ws-loc-preset").onchange = () => {
  const isCustom = $("ws-loc-preset").value === "custom";
  $("ws-custom-loc-wrap").classList.toggle("hidden", !isCustom);
  $("ws-location").required = isCustom;
};

// ---------- Saved student auto-fill helpers ----------
function studentStorageKey(uid) {
  return `spark_saved_students_${uid}`;
}

function loadLocalStudents(uid) {
  const parsed = readLS(studentStorageKey(uid), []);
  return Array.isArray(parsed) ? parsed : [];
}

function persistLocalStudents(uid, list) {
  writeLS(studentStorageKey(uid), list);
}

function mergeStudentIntoList(list, student) {
  if (!student?.name) return list;
  const cleanName = student.name.trim();
  if (!cleanName) return list;
  const entry = {
    name: cleanName,
    grade: student.grade || "K",
    subject: student.subject || "Math"
  };
  const filtered = list.filter((s) => s.name.toLowerCase() !== cleanName.toLowerCase());
  return [entry, ...filtered].slice(0, 6);
}

async function saveStudentPreference(student) {
  if (!currentUser || !student?.name) return;
  savedStudents = mergeStudentIntoList(savedStudents, student);
  persistLocalStudents(currentUser.uid, savedStudents);
  if (previewMode || !db) return;
  try {
    await setDoc(doc(db, "users", currentUser.uid), {
      savedStudentName: savedStudents[0].name,
      savedStudentGrade: savedStudents[0].grade,
      savedStudentSubject: savedStudents[0].subject,
      savedStudents
    }, { merge: true });
  } catch { /* localStorage still preserves auto-fill */ }
}

function hydrateSavedStudentsFromProfile() {
  let list = [];
  if (Array.isArray(userProfile?.savedStudents)) {
    list = [...userProfile.savedStudents];
  } else if (userProfile?.savedStudentName) {
    list = [{
      name: userProfile.savedStudentName,
      grade: userProfile.savedStudentGrade || "K",
      subject: userProfile.savedStudentSubject || "Math"
    }];
  }
  if (currentUser) {
    loadLocalStudents(currentUser.uid).forEach((localEntry) => {
      if (!list.some((s) => s.name.toLowerCase() === localEntry.name.toLowerCase())) {
        list.push(localEntry);
      }
    });
  }
  savedStudents = list;
}

async function seedSavedStudentsFromPastBookings() {
  if (!currentUser || savedStudents.length > 0) return;
  try {
    const docs = (await dbGetBookingsByField("userId", currentUser.uid))
      .filter((b) => b.studentName && b.type !== "mailing_list");
    docs.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    docs.forEach((b) => {
      savedStudents = mergeStudentIntoList(savedStudents, {
        name: b.studentName,
        grade: b.grade || "K",
        subject: b.subject || "Math"
      });
    });
    if (savedStudents.length > 0) {
      persistLocalStudents(currentUser.uid, savedStudents);
    }
  } catch { /* ignore */ }
}

function renderSavedStudentChips() {
  const wrap = $("saved-children-chips");
  if (!savedStudents.length) {
    wrap.classList.add("hidden");
    wrap.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  wrap.innerHTML = `<span class="child-chips-label">Saved student:</span>` + savedStudents.map((s, idx) => `
    <button type="button" class="child-chip${idx === 0 ? " active" : ""}" data-student-idx="${idx}">
      ${esc(s.name)} (Gr. ${esc(s.grade)})
    </button>
  `).join("");
  wrap.querySelectorAll("[data-student-idx]").forEach((btn) => {
    btn.onclick = () => {
      const picked = savedStudents[Number(btn.dataset.studentIdx)];
      if (!picked) return;
      $("b-student").value = picked.name;
      $("b-grade").value = picked.grade || "K";
      if (picked.subject && $("b-subject")) $("b-subject").value = picked.subject;
      wrap.querySelectorAll(".child-chip").forEach((c) => c.classList.toggle("active", c === btn));
    };
  });
}

// ---------- Auth tabs ----------
function setAuthMode(mode) {
  const isSignup = mode === "signup";
  $("tab-login").classList.toggle("active", !isSignup);
  $("tab-signup").classList.toggle("active", isSignup);
  $("tab-login").setAttribute("aria-selected", String(!isSignup));
  $("tab-signup").setAttribute("aria-selected", String(isSignup));
  $("login-form").classList.toggle("hidden", isSignup);
  $("signup-form").classList.toggle("hidden", !isSignup);
  $("auth-heading").textContent = isSignup ? "Create a family account" : "Welcome back";
  $("auth-sub").textContent = isSignup
    ? "Sign up once to hold your weekly Saturday tutoring spot or register for workshops."
    : "Sign in to manage your weekly Saturday spot or join an open workshop.";
  setMsg("auth-status", "");
}
$("tab-login").onclick = () => setAuthMode("login");
$("tab-signup").onclick = () => setAuthMode("signup");
document.querySelectorAll("[data-switch-tab]").forEach((btn) => {
  btn.addEventListener("click", () => setAuthMode(btn.dataset.switchTab));
});

if (window.location.hash === "#signup" || new URLSearchParams(window.location.search).get("tab") === "signup") {
  setAuthMode("signup");
}

// Show / hide password toggles
document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = $(btn.dataset.togglePassword);
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    btn.textContent = showing ? "Show" : "Hide";
    btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
  });
});

// ---------- Dashboard: every family section on one page, plus the admin view ----------
const FAMILY_SECTIONS = ["mine", "book", "workshops", "students", "sat", "settings"];
let spyPausedUntil = 0;

function setActiveNav(name) {
  [...FAMILY_SECTIONS, "admin"].forEach((t) => {
    const on = t === name;
    $("nav-" + t).classList.toggle("active", on);
    if (on) $("nav-" + t).setAttribute("aria-current", "true");
    else $("nav-" + t).removeAttribute("aria-current");
  });
  // keep the active pill in view when the menu scrolls sideways on phones
  const nav = document.querySelector(".fam-nav");
  const btn = $("nav-" + name);
  if (nav && btn && nav.scrollWidth > nav.clientWidth) {
    nav.scrollTo({ left: btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2 });
  }
}

function showTab(name, { scroll = true } = {}) {
  const admin = name === "admin";
  if (admin && userProfile?.role !== "admin") return;
  $("family-view").classList.toggle("hidden", admin);
  $("panel-admin").classList.toggle("hidden", !admin);
  setActiveNav(name);
  if (admin) {
    clearSelectedSlots();
    renderAdminLockControls();
    loadAdminRoster();
    renderAdminWorkshops();
    renderAdminSatRequests();
    loadAdminMailingList();
    renderAdminTeamList();
    renderAdminPhotosList();
  }
  if (!scroll) return;
  spyPausedUntil = Date.now() + 900;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-reduce-motion");
  const target = name === "mine" || admin ? $("dashboard-view") : $("panel-" + name);
  target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
}
[...FAMILY_SECTIONS, "admin"].forEach((t) => {
  $("nav-" + t).onclick = () => {
    history.replaceState(null, "", "#" + t);
    showTab(t);
  };
});

// Highlight the section being read
let spyQueued = false;
window.addEventListener("scroll", () => {
  if (spyQueued) return;
  spyQueued = true;
  requestAnimationFrame(() => {
    spyQueued = false;
    if (Date.now() < spyPausedUntil || $("dashboard-view").classList.contains("hidden") || $("family-view").classList.contains("hidden")) return;
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    let current = FAMILY_SECTIONS[0];
    FAMILY_SECTIONS.forEach((t) => {
      if ($("panel-" + t).getBoundingClientRect().top < window.innerHeight * 0.4) current = t;
    });
    if (atEnd) current = FAMILY_SECTIONS[FAMILY_SECTIONS.length - 1];
    if (!$("nav-" + current).classList.contains("active")) setActiveNav(current);
  });
}, { passive: true });

// First click asks, second click acts
function confirmTwice(btn, question, action) {
  btn.onclick = async () => {
    const label = btn.dataset.label || btn.textContent;
    btn.dataset.label = label;
    if (btn.dataset.armed !== "1") {
      btn.dataset.armed = "1";
      btn.textContent = question;
      setTimeout(() => {
        if (btn.isConnected && btn.dataset.armed === "1" && !btn.disabled) {
          btn.dataset.armed = "";
          btn.textContent = label;
        }
      }, 4500);
      return;
    }
    btn.disabled = true;
    btn.textContent = "Cancelling…";
    try {
      await action();
    } catch {
      btn.disabled = false;
      btn.dataset.armed = "";
      btn.textContent = label;
      showCancelError(btn);
    }
  };
}
function showCancelError(btn) {
  const box = btn.closest("#my-sat-list") ? "portal-sat-status" : "mine-status";
  setMsg(box, "That couldn’t be cancelled right now. Please try again, or email Fctofigh@gmail.com.", true);
}

// Admin sub-tabs (Sessions, Workshops, SAT Requests, Mailing List & Emails, Team, Photos)
function showAdminTab(name) {
  ["sessions", "workshops", "sat", "emails", "team", "photos"].forEach((t) => {
    const isActive = t === name;
    $("admin-tab-" + t).classList.toggle("active", isActive);
    $("admin-tab-" + t).setAttribute("aria-selected", String(isActive));
    $("admin-pane-" + t).classList.toggle("hidden", !isActive);
  });
  if (name === "sessions") {
    renderAdminLockControls();
    loadAdminRoster();
  }
  if (name === "workshops") renderAdminWorkshops();
  if (name === "sat") renderAdminSatRequests();
  if (name === "emails") loadAdminMailingList();
  if (name === "team") renderAdminTeamList();
  if (name === "photos") renderAdminPhotosList();
}
$("admin-tab-sessions").onclick = () => showAdminTab("sessions");
$("admin-tab-workshops").onclick = () => showAdminTab("workshops");
$("admin-tab-sat").onclick = () => showAdminTab("sat");
$("admin-tab-emails").onclick = () => showAdminTab("emails");
$("admin-tab-team").onclick = () => showAdminTab("team");
$("admin-tab-photos").onclick = () => showAdminTab("photos");

function syncPortalHeaderUser() {
  if (!currentUser) {
    setPortalUser(null);
    return;
  }
  const displayName = userProfile?.name || currentUser.displayName || "Parent";
  setPortalUser({
    name: displayName,
    email: currentUser.email || "",
    photoURL: currentUser.photoURL || userProfile?.photoURL || "",
    role: userProfile?.role || "parent",
    hasBookings: currentUserHasBookings,
    preview: previewMode
  });
}

async function refreshMyBookingStatus() {
  if (!currentUser) {
    currentUserHasBookings = false;
    setPortalUser(null);
    return false;
  }
  try {
    const list = (await dbGetBookingsByField("userId", currentUser.uid))
      .filter((b) => b.type !== "mailing_list" && b.type !== "sat_request");
    const today = toYMD(new Date());
    currentUserHasBookings = list.some((b) => b.recurring || !b.date || b.date >= today);
  } catch {
    currentUserHasBookings = false;
  }
  syncPortalHeaderUser();
  return currentUserHasBookings;
}

// ---------- Preview Mode Controls ----------
async function enterPreviewDashboard(role = previewRole) {
  previewMode = true;
  previewRole = role;
  currentUser = { uid: "preview-admin", email: "Fctofigh@gmail.com", photoURL: "" };
  userProfile = {
    name: role === "admin" ? "Finn (Preview)" : "Parent (Preview)",
    email: "Fctofigh@gmail.com",
    role
  };
  $("auth-view").classList.add("hidden");
  $("dashboard-view").classList.remove("hidden");
  $("preview-banner").classList.remove("hidden");
  $("auth-preview-banner").classList.remove("hidden");
  $("user-name").textContent = userProfile.name;
  $("user-email").textContent = currentUser.email;

  const isAdmin = role === "admin";
  $("admin-badge").classList.toggle("hidden", !isAdmin);
  $("nav-admin").classList.toggle("hidden", !isAdmin);
  $("toggle-preview-role-btn").textContent = isAdmin ? "Switch to Parent View" : "Switch to Admin View";
  if (!isAdmin && !$("panel-admin").classList.contains("hidden")) showTab("mine");

  syncPortalHeaderUser();

  hydrateSavedStudentsFromProfile();
  await seedSavedStudentsFromPastBookings();
  await loadScheduleAndWorkshops();
  await refreshMyBookingStatus();
}

function showPreviewSignInView() {
  $("dashboard-view").classList.add("hidden");
  $("auth-view").classList.remove("hidden");
  if (PAUSE_AUTH_FOR_PREVIEW) {
    $("auth-preview-banner").classList.remove("hidden");
  }
  currentUserHasBookings = false;
  setPortalUser(null);
}

$("toggle-preview-role-btn").onclick = () => {
  enterPreviewDashboard(previewRole === "admin" ? "parent" : "admin");
};
$("view-signin-btn").onclick = showPreviewSignInView;
$("back-to-preview-btn").onclick = () => enterPreviewDashboard(previewRole);

function openRequestedHashTab() {
  const h = window.location.hash.replace(/^#/, "");
  if (FAMILY_SECTIONS.includes(h) || h === "admin") showTab(h);
}

window.addEventListener("hashchange", () => {
  if (!$("dashboard-view").classList.contains("hidden")) {
    openRequestedHashTab();
  }
});

window.addEventListener("spark:open-tab", (e) => {
  const tab = e.detail?.tab;
  if (!tab) return;
  if (!$("dashboard-view").classList.contains("hidden")) {
    if (tab === "admin" && userProfile?.role !== "admin") return;
    showTab(tab);
  } else if (PAUSE_AUTH_FOR_PREVIEW) {
    enterPreviewDashboard(previewRole).then(() => {
      if (tab === "admin" && userProfile?.role !== "admin") return;
      showTab(tab);
    });
  }
});

// Nothing from one family may stay on screen, or in a form, for the next person
let shownUid = null;
function clearFamily() {
  shownUid = null;
  userProfile = null;
  savedStudents = [];
  myBookings = [];
  allSatRequests = [];
  latestMailingList = [];
  saturdaySpots = null;
  currentUserHasBookings = false;
  adminPreviewingLock = false;
  try { localStorage.removeItem(STORAGE_KEYS.satRequests); } catch { /* ignore */ }
  closeModal();
  ["user-name", "user-email", "fam-next", "fam-stats", "mine-container", "slots-container", "my-sat-list", "workshops-container",
    "settings-students-list", "admin-roster", "admin-stats", "admin-waitlist", "admin-ws-roster", "admin-sat-list", "saved-children-chips"].forEach((id) => { $(id).textContent = ""; });
  $("dashboard-view").querySelectorAll("form").forEach((f) => f.reset());
  $("dashboard-view").querySelectorAll(".msg").forEach((m) => { m.textContent = ""; });
  $("admin-badge").classList.add("hidden");
  $("nav-admin").classList.add("hidden");
  $("panel-admin").classList.add("hidden");
  $("family-view").classList.remove("hidden");
}

async function performSignOut() {
  adminPreviewingLock = false;
  currentUserHasBookings = false;
  try { localStorage.removeItem(STORAGE_KEYS.unlockedCodes); } catch { /* ignore */ }
  if (previewMode) {
    showPreviewSignInView();
    return;
  }
  currentUser = null;
  clearFamily();
  setPortalUser(null);
  $("dashboard-view").classList.add("hidden");
  $("auth-view").classList.remove("hidden");
  try {
    await ensureFirebase();
    if (auth && signOut) {
      await signOut(auth);
    }
  } catch { /* ignore */ }
  if (window.location.hash === "#signout") {
    history.replaceState(null, "", window.location.pathname);
  }
  setMsg("auth-status", "You have been signed out.");
}

window.addEventListener("spark:signout", performSignOut);

// ---------- Google Sign-In ----------
$("google-signin-btn").onclick = async () => {
  if (PAUSE_AUTH_FOR_PREVIEW) {
    await enterPreviewDashboard("admin");
    setMsg("book-status", "Signed in to dashboard preview (live Google Sign-In activates automatically once sign-in is unpaused).");
    return;
  }
  setMsg("auth-status", "Signing in with Google...");
  try {
    await ensureFirebase();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const cred = await signInWithPopup(auth, provider);
    const user = cred.user;
    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const profileData = {
        name: user.displayName || user.email?.split("@")[0] || "Parent",
        email: user.email || "",
        photoURL: user.photoURL || "",
        role: "parent",
        createdAt: serverTimestamp()
      };
      await setDoc(ref, profileData);
      userProfile = { ...profileData };
    } else {
      const existing = snap.data();
      if (user.photoURL && existing.photoURL !== user.photoURL) {
        await setDoc(ref, { photoURL: user.photoURL }, { merge: true }).catch(() => {});
      }
      userProfile = { ...existing, photoURL: user.photoURL || existing.photoURL || "" };
    }
    if ((user.email || "").toLowerCase() === "fctofigh@gmail.com") userProfile.role = "admin";
    $("user-name").textContent = userProfile.name || user.displayName || "Parent";
    syncPortalHeaderUser();
    setMsg("auth-status", "");
  } catch (err) {
    if (err?.code === "auth/popup-closed-by-user") {
      setMsg("auth-status", "");
      return;
    }
    setMsg("auth-status", (err?.message || "Could not sign in with Google.").replace("Firebase: ", ""), true);
  }
};

// ---------- Sign Up / Log In / Reset / Log Out ----------
$("signup-form").onsubmit = async (e) => {
  e.preventDefault();
  if (PAUSE_AUTH_FOR_PREVIEW) {
    const name = $("signup-name").value.trim() || "Parent (Preview)";
    const initialStudent = $("signup-student").value.trim();
    const initialGrade = $("signup-grade").value || "K";
    if (initialStudent) {
      persistLocalStudents("preview-admin", [{ name: initialStudent, grade: initialGrade, subject: "Math" }]);
    }
    await enterPreviewDashboard("admin");
    userProfile.name = name;
    $("user-name").textContent = name;
    syncPortalHeaderUser();
    setMsg("book-status", "Entered dashboard preview (sign-in is currently paused for testing).");
    return;
  }
  setMsg("auth-status", "Creating account...");
  try {
    await ensureFirebase();
    const name = $("signup-name").value.trim();
    const email = $("signup-email").value.trim();
    const initialStudent = $("signup-student").value.trim();
    const initialGrade = $("signup-grade").value || "K";
    const cred = await createUserWithEmailAndPassword(auth, email, $("signup-password").value);
    const profileData = { name, email, role: "parent", createdAt: serverTimestamp() };
    if (initialStudent) {
      profileData.savedStudentName = initialStudent;
      profileData.savedStudentGrade = initialGrade;
      profileData.savedStudents = [{ name: initialStudent, grade: initialGrade, subject: "Math" }];
      persistLocalStudents(cred.user.uid, profileData.savedStudents);
    }
    await setDoc(doc(db, "users", cred.user.uid), profileData);
    userProfile = { ...profileData };
    if (email.toLowerCase() === "fctofigh@gmail.com") userProfile.role = "admin";
    $("user-name").textContent = name;
    hydrateSavedStudentsFromProfile();
    syncPortalHeaderUser();
  } catch (err) { setMsg("auth-status", err.message.replace("Firebase: ", ""), true); }
};

$("login-form").onsubmit = async (e) => {
  e.preventDefault();
  if (PAUSE_AUTH_FOR_PREVIEW) {
    await enterPreviewDashboard("admin");
    return;
  }
  setMsg("auth-status", "Logging in...");
  try {
    await ensureFirebase();
    await signInWithEmailAndPassword(auth, $("login-email").value.trim(), $("login-password").value);
  } catch (err) { setMsg("auth-status", err.message.replace("Firebase: ", ""), true); }
};

$("reset-btn").onclick = async () => {
  const email = $("login-email").value.trim();
  if (!email) return setMsg("auth-status", "Enter your email above first.", true);
  if (PAUSE_AUTH_FOR_PREVIEW) {
    return setMsg("auth-status", "Sign-in is currently paused for preview mode. Click 'Back to Dashboard Preview' above.");
  }
  try {
    await ensureFirebase();
    await sendPasswordResetEmail(auth, email);
    setMsg("auth-status", "Password reset email sent! Check your inbox.");
  } catch (err) { setMsg("auth-status", err.message.replace("Firebase: ", ""), true); }
};

$("logout-btn").onclick = performSignOut;

// ---------- Load site config, weekly Saturdays, workshops, team & photos ----------
async function loadPublicConfig() {
  if (previewMode || !db) return;
  try {
    const snap = await getDoc(doc(db, "sessions", CONFIG_DOC_ID));
    if (snap.exists()) {
      siteConfig = { ...DEFAULT_CONFIG, ...snap.data() };
      applyLocationUI();
    }
  } catch { /* unauthenticated read may be restricted by rules; loads on sign-in */ }
}

function mergeById(primary, secondary) {
  const map = new Map();
  secondary.forEach((item) => { if (item?.id) map.set(item.id, item); });
  primary.forEach((item) => { if (item?.id) map.set(item.id, item); });
  return Array.from(map.values());
}

async function loadScheduleAndWorkshops() {
  const docs = await dbGetAllSessions();
  sessionDocsByDate = new Map();
  const workshops = [];
  const remoteTeam = [];
  const remotePhotos = [];
  const remoteSat = [];
  let loadedConfig = { ...DEFAULT_CONFIG };

  docs.forEach((data) => {
    const id = data.id;
    if (id === CONFIG_DOC_ID || data.type === "config") {
      loadedConfig = { ...DEFAULT_CONFIG, ...data };
    } else if (data.type === "workshop" || id.startsWith("workshop_")) {
      workshops.push(data);
    } else if (data.type === "team_member" || id.startsWith("team_")) {
      remoteTeam.push(data);
    } else if (data.type === "gallery_photo" || id.startsWith("photo_")) {
      remotePhotos.push(data);
    } else if (data.date || /^\d{4}-\d{2}-\d{2}$/.test(id)) {
      const dateKey = data.date || id;
      sessionDocsByDate.set(dateKey, { ...data, date: dateKey });
    }
  });

  if (!previewMode && db) {
    try {
      // families only fetch their own requests
      const lists = userProfile?.role === "admin"
        ? [await dbGetBookingsByField("type", "sat_request")]
        : await Promise.all([["userId", currentUser.uid], ["parentEmail", (currentUser.email || "").toLowerCase()]]
          .map(([f, v]) => dbGetBookingsByField(f, v).catch(() => [])));
      remoteSat.push(...mergeById([], lists.flat()).filter((b) => b.type === "sat_request"));
    } catch { /* ignore */ }
  }

  // Sync Team, Gallery Photos & SAT Requests with localStorage so /team, /photos, /sat and /account stay consistent
  const localTeam = readLS(STORAGE_KEYS.customTeam, []);
  const localPhotos = readLS(STORAGE_KEYS.customPhotos, []);
  const isMine = (r) => r.userId === currentUser?.uid || (r.parentEmail || "").toLowerCase() === (currentUser?.email || "").toLowerCase();
  const localSat = readLS(STORAGE_KEYS.satRequests, []).filter((r) => previewMode || isMine(r));
  allTeamMembers = previewMode ? localTeam : mergeById(remoteTeam, localTeam);
  allGalleryPhotos = previewMode ? localPhotos : mergeById(remotePhotos, localPhotos);
  allSatRequests = previewMode ? localSat : mergeById(remoteSat, localSat);
  if (!previewMode) {
    writeLS(STORAGE_KEYS.customTeam, allTeamMembers);
    writeLS(STORAGE_KEYS.customPhotos, allGalleryPhotos);
    writeLS(STORAGE_KEYS.satRequests, allSatRequests);
  }

  siteConfig = loadedConfig;
  applyLocationUI();

  // Auto-generate upcoming weekly Saturdays starting from the closest upcoming Saturday
  // and strictly filter any overrides so ONLY Saturdays ever appear.
  const upcomingWeekly = getUpcomingSaturdays(WEEKLY_WEEKS_AHEAD);
  const closestSat = upcomingWeekly[0];
  const dateSet = new Set(upcomingWeekly);
  sessionDocsByDate.forEach((_, dateKey) => {
    if (isSaturdayYMD(dateKey)) dateSet.add(dateKey);
  });
  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));

  const today = toYMD(new Date());
  allSaturdays = sortedDates.map((date) => {
    const override = sessionDocsByDate.get(date);
    const cap = Number(siteConfig.defaultCapacity) || 4;
    const defaultSlots = {};
    TIME_SLOTS.forEach((t) => (defaultSlots[t] = cap));
    return {
      date,
      slots: override?.slots ? { ...defaultSlots, ...override.slots } : defaultSlots,
      location: override?.location || "",
      closed: Boolean(override?.closed),
      accessCode: /^\d{4}$/.test(override?.accessCode || "") ? override.accessCode : "",
      isCustom: Boolean(override)
    };
  });

  const upcomingSats = allSaturdays.filter((s) => s.date >= closestSat);

  const prevAdminDate = $("admin-date-select").value;
  const prevCustomizeDate = $("admin-date").value;

  const fillSelect = (sel, list, isAdminSelect = false) => {
    sel.innerHTML = list.map((s) => {
      const tag = s.date === closestSat ? (s.date === today ? " · Today" : " · Next Saturday") : "";
      const lockInfo = getRequiredAccessCode(s);
      const lockSuffix = !s.closed && lockInfo
        ? (isAdminSelect ? ` (Code: ${lockInfo.code})` : (!isSessionUnlocked(lockInfo) ? " (Early Access)" : ""))
        : "";
      const suffix = s.closed ? " (Closed)" : lockSuffix;
      return `<option value="${esc(s.date)}">${esc(formatDateLabel(s.date))}${tag}${suffix}</option>`;
    }).join("");
  };
  fillSelect($("date-select"), upcomingSats.slice(0, 1), false); // families book this Saturday only
  fillSelect($("admin-date"), upcomingSats, true);
  fillSelect($("admin-date-select"), allSaturdays, true);

  $("admin-date").value = (prevCustomizeDate && upcomingSats.some((s) => s.date === prevCustomizeDate)) ? prevCustomizeDate : closestSat;
  $("admin-date-select").value = (prevAdminDate && allSaturdays.some((s) => s.date === prevAdminDate)) ? prevAdminDate : closestSat;
  loadAdminDayFormForDate($("admin-date").value);
  if ($("ws-date") && !$("ws-date").value) {
    $("ws-date").value = closestSat;
  }

  workshops.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  allWorkshops = workshops;
  updateOpenWorkshopsIndicators();

  await Promise.all([renderSlots(), renderWorkshops(), loadMyBookings()]);
  renderMySatRequests();
  renderSettingsPanel();
  if (userProfile?.role === "admin") {
    renderAdminLockControls();
    await loadAdminRoster();
    renderAdminWorkshops();
    renderAdminSatRequests();
    await loadAdminMailingList();
    renderAdminTeamList();
    renderAdminPhotosList();
  }
}

// ---------- Early Access 4-Digit Session Lock ----------
function generateRandom4DigitCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getRequiredAccessCode(session) {
  if (session && /^\d{4}$/.test(session.accessCode || "")) {
    return { code: session.accessCode, scope: "day", scopeKey: "day:" + session.date };
  }
  if (siteConfig.accessCodeEnabled && /^\d{4}$/.test(siteConfig.accessCode || "")) {
    return { code: siteConfig.accessCode, scope: "global", scopeKey: "global" };
  }
  return null;
}

function isSessionUnlocked(lockInfo) {
  if (!lockInfo) return true;
  const saved = readLS(STORAGE_KEYS.unlockedCodes, {});
  return Boolean(saved && saved[lockInfo.scopeKey] === lockInfo.code);
}

function saveUnlockedCode(lockInfo) {
  if (!lockInfo) return;
  const saved = readLS(STORAGE_KEYS.unlockedCodes, {});
  const next = (saved && typeof saved === "object") ? { ...saved } : {};
  next[lockInfo.scopeKey] = lockInfo.code;
  writeLS(STORAGE_KEYS.unlockedCodes, next);
}

function isSessionLockedForCurrentUser(session) {
  const lockInfo = getRequiredAccessCode(session);
  if (!lockInfo) return false;
  const isAdmin = userProfile?.role === "admin";
  if (isAdmin && !adminPreviewingLock) return false;
  if (isAdmin && adminPreviewingLock) return true;
  return !isSessionUnlocked(lockInfo);
}

function renderAdminLockControls() {
  const enabled = Boolean(siteConfig.accessCodeEnabled && /^\d{4}$/.test(siteConfig.accessCode || ""));
  const code = /^\d{4}$/.test(siteConfig.accessCode || "") ? siteConfig.accessCode : "";
  setSwitchState($("admin-lock-toggle"), enabled);
  if ($("admin-lock-code") && document.activeElement !== $("admin-lock-code")) {
    $("admin-lock-code").value = code;
  }
  const pill = $("admin-lock-pill");
  if (pill) {
    if (enabled) {
      pill.textContent = `Locked · Code ${code}`;
      pill.className = "badge-locked";
    } else {
      pill.textContent = "Open to Everyone";
      pill.className = "badge-soft";
    }
  }
}

["unlock-code-input", "admin-lock-code", "admin-day-access-code"].forEach((id) => {
  const input = $(id);
  if (!input) return;
  input.addEventListener("input", () => {
    input.value = input.value.replace(/\D/g, "").slice(0, 4);
  });
});

if ($("admin-lock-random-btn")) {
  $("admin-lock-random-btn").onclick = () => {
    const code = generateRandom4DigitCode();
    $("admin-lock-code").value = code;
    setMsg("admin-lock-status", `Generated code ${code}. Click "Save Lock Settings" to apply.`);
  };
}

if ($("admin-lock-copy-btn")) {
  $("admin-lock-copy-btn").onclick = async () => {
    const code = ($("admin-lock-code").value || siteConfig.accessCode || "").trim();
    if (!/^\d{4}$/.test(code)) {
      setMsg("admin-lock-status", "Enter or generate a 4-digit code first.", true);
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setMsg("admin-lock-status", `Copied 4-digit code ${code}! Share it with families for early access.`);
    } catch {
      setMsg("admin-lock-status", `Your 4-digit code is ${code}.`);
    }
  };
}

if ($("admin-lock-toggle")) {
  $("admin-lock-toggle").onclick = async () => {
    const btn = $("admin-lock-toggle");
    const nextEnabled = btn.getAttribute("aria-checked") !== "true";
    let code = ($("admin-lock-code").value || siteConfig.accessCode || "").replace(/\D/g, "").slice(0, 4);
    if (nextEnabled && !/^\d{4}$/.test(code)) {
      code = generateRandom4DigitCode();
      $("admin-lock-code").value = code;
    }
    setSwitchState(btn, nextEnabled);
    try {
      await dbSetSessionDoc(CONFIG_DOC_ID, {
        type: "config",
        accessCodeEnabled: nextEnabled,
        accessCode: code
      }, true);
      adminPreviewingLock = false;
      setMsg(
        "admin-lock-status",
        nextEnabled
          ? `Early access lock turned ON! Families must enter code ${code} to unlock sessions.`
          : "Early access lock turned OFF. Sessions are now open to everyone."
      );
      await loadScheduleAndWorkshops();
    } catch (err) {
      setSwitchState(btn, !nextEnabled);
      setMsg("admin-lock-status", "Could not update lock setting: " + err.message, true);
    }
  };
}

if ($("admin-lock-form")) {
  $("admin-lock-form").onsubmit = async (e) => {
    e.preventDefault();
    const code = $("admin-lock-code").value.replace(/\D/g, "").slice(0, 4);
    if (!/^\d{4}$/.test(code)) {
      setMsg("admin-lock-status", "Please enter a 4-digit numeric code (0000–9999).", true);
      return;
    }
    const enabled = $("admin-lock-toggle").getAttribute("aria-checked") === "true";
    try {
      await dbSetSessionDoc(CONFIG_DOC_ID, {
        type: "config",
        accessCodeEnabled: enabled,
        accessCode: code
      }, true);
      adminPreviewingLock = false;
      setMsg(
        "admin-lock-status",
        enabled
          ? `Saved! Sessions are locked with 4-digit code ${code}.`
          : `Saved 4-digit code ${code}. Flip the switch above to On whenever you want to block off sessions.`
      );
      await loadScheduleAndWorkshops();
    } catch (err) {
      setMsg("admin-lock-status", "Could not save access code: " + err.message, true);
    }
  };
}

if ($("admin-preview-lock-btn")) {
  $("admin-preview-lock-btn").onclick = () => {
    adminPreviewingLock = true;
    renderSlots();
  };
}

if ($("admin-exit-lock-preview-btn")) {
  $("admin-exit-lock-preview-btn").onclick = () => {
    adminPreviewingLock = false;
    renderSlots();
  };
}

if ($("unlock-code-form")) {
  $("unlock-code-form").onsubmit = async (e) => {
    e.preventDefault();
    const entered = $("unlock-code-input").value.replace(/\D/g, "").slice(0, 4);
    const date = $("date-select").value;
    const session = allSaturdays.find((s) => s.date === date);
    const lockInfo = getRequiredAccessCode(session);
    if (!lockInfo) {
      adminPreviewingLock = false;
      await renderSlots();
      return;
    }
    if (!/^\d{4}$/.test(entered)) {
      setMsg("unlock-code-status", "Please enter all 4 digits of your access code.", true);
      return;
    }
    if (entered !== lockInfo.code) {
      setMsg("unlock-code-status", "Incorrect 4-digit code. Please double-check the code from Spark Tutoring and try again.", true);
      $("unlock-code-input").select();
      return;
    }
    saveUnlockedCode(lockInfo);
    adminPreviewingLock = false;
    $("unlock-code-input").value = "";
    setMsg("unlock-code-status", "");
    await renderSlots();
    setMsg("book-status", "Early access unlocked! You can now pick a time below.");
  };
}

function updateOpenWorkshopsIndicators() {
  const today = toYMD(new Date());
  const openList = allWorkshops.filter((w) => w.open !== false && (!w.date || w.date >= today));
  const countEl = $("workshops-count");
  countEl.textContent = String(openList.length);
  countEl.classList.toggle("hidden", openList.length === 0);
}

// Active tutoring bookings for a given Saturday (includes weekly recurring bookings)
async function getActiveTutoringBookingsForDate(date) {
  let candidates;
  if (previewMode) {
    candidates = await dbGetAllBookings();
  } else {
    const [dateList, recurringList] = await Promise.all([
      dbGetBookingsByField("date", date),
      dbGetBookingsByField("recurring", true)
    ]);
    candidates = mergeById(dateList, recurringList);
  }
  return candidates.filter((b) => {
    if ((b.type || "tutoring") !== "tutoring") return false;
    if (b.recurring) {
      const start = b.startDate || b.date || "";
      if (start && start > date) return false;
      if (Array.isArray(b.cancelledDates) && b.cancelledDates.includes(date)) return false;
      return true;
    }
    return b.date === date;
  });
}

// "1:30 PM" -> "13:30"
function to24h(label) {
  const [h, m] = label.replace(" PM", "").split(":");
  return `${Number(h) + 12}:${m}`;
}

function slotHasStarted(date, label) {
  const dt = parseYMD(date);
  const [h, m] = to24h(label).split(":").map(Number);
  return Boolean(dt) && Date.now() >= new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), h, m).getTime();
}

let selectedSlots = new Set();
let hoveredSlot = null;

function updateSkyBookingGlow({ x = null, y = null, added = false } = {}) {
  const count = selectedSlots.size;
  const base = Math.min(1, count / MAX_PER_DAY);
  let level = base;
  let subtle = false;
  let cssGlow = base > 0 ? 0.35 + base * 0.5 : 0;

  if (hoveredSlot) {
    if (count === 0) {
      level = 0.25;
      subtle = true;
      cssGlow = 0.55;
    } else {
      level = Math.min(1, base + 0.12);
      cssGlow = Math.min(1, 0.45 + base * 0.5);
    }
  }

  document.documentElement.style.setProperty("--sky-hover-glow", String(cssGlow));
  window.dispatchEvent(new CustomEvent("spark:glow", {
    detail: { level, subtle, x, y, added }
  }));
}

function getSortedSelectedSlots() {
  return [...selectedSlots].sort((a, b) => TIME_SLOTS.indexOf(a) - TIME_SLOTS.indexOf(b));
}

function syncMultiSelectUI() {
  const times = getSortedSelectedSlots();
  const count = times.length;
  const bar = $("multi-book-bar");

  $("slots-container")?.querySelectorAll(".slot-card[data-time]").forEach((card) => {
    const time = card.dataset.time;
    const isSel = selectedSlots.has(time);
    card.classList.toggle("is-selected", isSel);
    card.setAttribute("aria-pressed", String(isSel));
    const btn = card.querySelector(".slot-select-btn");
    if (btn && !btn.disabled) {
      btn.textContent = isSel ? "Selected ✓" : "Select";
      btn.className = isSel ? "btn btn-sm slot-select-btn" : "btn btn-outline btn-sm slot-select-btn";
    }
  });

  if (bar) {
    bar.classList.toggle("hidden", count === 0);
    if (count > 0) {
      $("multi-book-count").textContent = count === 1 ? "1 spot selected" : `${count} spots selected`;
      $("multi-book-times").textContent = times.join(" · ");
      $("book-selected-btn").textContent = count === 1 ? `Book ${times[0]}` : `Book ${count} Spots`;
    }
  }
}

function clearSelectedSlots() {
  selectedSlots.clear();
  hoveredSlot = null;
  syncMultiSelectUI();
  updateSkyBookingGlow();
}

if ($("clear-selected-slots-btn")) {
  $("clear-selected-slots-btn").onclick = () => {
    clearSelectedSlots();
    setMsg("book-status", "");
  };
}

if ($("book-selected-btn")) {
  $("book-selected-btn").onclick = () => {
    const date = $("date-select").value;
    const times = getSortedSelectedSlots();
    if (!times.length) return;
    const session = allSaturdays.find((s) => s.date === date);
    if (isSessionLockedForCurrentUser(session)) {
      renderSlots();
      return;
    }
    if (times.length > MAX_PER_DAY) {
      setMsg("book-status", `You can book up to ${MAX_PER_DAY} slots for ${formatDateLabel(date)}.`, true);
      return;
    }
    window.location.href = `/book?times=${times.map(to24h).join(",")}`;
  };
}

// ---------- Render 1:00–5:00 PM slots for selected Saturday ----------
async function renderSlots() {
  const date = $("date-select").value;
  const container = $("slots-container");
  const waitlistBox = $("waitlist-box");
  const lockBox = $("session-lock-box");
  const adminLockBanner = $("admin-lock-banner");
  selectedSlots.clear();
  hoveredSlot = null;
  $("multi-book-bar")?.classList.add("hidden");
  updateSkyBookingGlow();
  setMsg("book-status", "");
  setMsg("waitlist-status", "");
  setMsg("unlock-code-status", "");
  waitlistBox.classList.add("hidden");
  lockBox?.classList.add("hidden");
  adminLockBanner?.classList.add("hidden");

  const session = allSaturdays.find((s) => s.date === date);
  if (!session) {
    container.innerHTML = "<p style='color:var(--muted);'>No upcoming Saturdays available.</p>";
    return;
  }

  saturdaySpots = null;
  $("book-location-display").textContent = formatLocationLine(session.location);
  $("book-date-line").textContent = `${longDate(date)}, 1:00–5:00 PM. Pick up to ${MAX_PER_DAY} half-hour blocks.`;

  if (session.closed) {
    container.innerHTML = "<p style='color:var(--muted);'>There’s no tutoring session this Saturday. Please check back next week.</p>";
    return;
  }

  const lockInfo = getRequiredAccessCode(session);
  const isAdmin = userProfile?.role === "admin";
  if (lockInfo && isSessionLockedForCurrentUser(session)) {
    container.innerHTML = "";
    if ($("session-lock-title")) {
      $("session-lock-title").textContent = lockInfo.scope === "day"
        ? `Early Access Only · ${formatDateLabel(date)}`
        : "Early Access Sessions Locked";
    }
    if ($("session-lock-desc")) {
      $("session-lock-desc").textContent = lockInfo.scope === "day"
        ? `${formatDateLabel(date)} is currently reserved for early access. Enter your 4-digit access code to unlock and book a spot.`
        : "Sessions are currently blocked off for early access. Enter the 4-digit code from Spark Tutoring to unlock and reserve a spot.";
    }
    $("admin-exit-lock-preview-btn")?.classList.toggle("hidden", !(isAdmin && adminPreviewingLock));
    lockBox?.classList.remove("hidden");
    return;
  }

  if (lockInfo && isAdmin && adminLockBanner) {
    $("admin-lock-banner-text").textContent = lockInfo.scope === "day"
      ? `${formatDateLabel(date)} requires 4-digit code ${lockInfo.code} for families.`
      : `All sessions require 4-digit code ${lockInfo.code} for families. (You can see slots because you're an admin.)`;
    adminLockBanner.classList.remove("hidden");
  }

  const bookings = await getActiveTutoringBookingsForDate(date);

  let totalLeft = 0;
  container.innerHTML = "";
  TIME_SLOTS.forEach((time) => {
    const cap = Number(session.slots?.[time] ?? siteConfig.defaultCapacity ?? 4);
    const slotBookings = bookings.filter((b) => b.time === time);
    const taken = slotBookings.length;
    const started = slotHasStarted(date, time);
    const left = started ? 0 : Math.max(0, cap - taken);
    totalLeft += left;

    const mySlotBooking = slotBookings.find((b) => b.userId === currentUser.uid);
    const parentNames = [...new Set(slotBookings.map((b) => (b.parentName || "").trim()).filter(Boolean))];
    const parentsHtml = isAdmin && parentNames.length
      ? `<div class="slot-parents"><strong>${parentNames.length === 1 ? "Parent" : "Parents"}:</strong> ${esc(parentNames.join(", "))}</div>`
      : "";

    const card = document.createElement("div");
    card.className = "slot-card" + (left === 0 ? " full" : "");
    card.dataset.time = time;
    card.innerHTML = `
      <div>
        <div class="slot-time">${esc(time)}</div>
        <div class="slot-spots">${started ? "Already started" : left === 0 ? "No spots left" : `${left} of ${cap} spots left`}</div>
        ${mySlotBooking ? `<div class="slot-mine">You’re booked</div>` : ""}
        ${parentsHtml}
      </div>
    `;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = left === 0 ? "btn btn-sm slot-select-btn" : "btn btn-outline btn-sm slot-select-btn";
    btn.textContent = started ? "Started" : left === 0 ? "Full" : "Select";
    btn.disabled = left === 0;

    if (left > 0) {
      const toggleSelect = (evt) => {
        if (isSessionLockedForCurrentUser(session)) {
          renderSlots();
          return;
        }
        setMsg("book-status", "");
        const rect = card.getBoundingClientRect();
        const x = (rect.left + rect.width / 2) / Math.max(1, window.innerWidth);
        const y = (rect.top + rect.height / 2) / Math.max(1, window.innerHeight);

        if (selectedSlots.has(time)) {
          selectedSlots.delete(time);
          syncMultiSelectUI();
          updateSkyBookingGlow({ x, y, added: false });
        } else {
          if (selectedSlots.size >= MAX_PER_DAY) {
            setMsg(
              "book-status",
              `You can pick up to ${MAX_PER_DAY} blocks per student.`,
              true
            );
            return;
          }
          selectedSlots.add(time);
          syncMultiSelectUI();
          updateSkyBookingGlow({ x, y, added: true });
        }
        if (evt) evt.stopPropagation();
      };

      card.addEventListener("click", (e) => {
        if (e.target === btn) return;
        toggleSelect(e);
      });
      btn.addEventListener("click", toggleSelect);

      card.addEventListener("mouseenter", () => {
        hoveredSlot = time;
        updateSkyBookingGlow();
      });
      card.addEventListener("mouseleave", () => {
        if (hoveredSlot === time) {
          hoveredSlot = null;
          updateSkyBookingGlow();
        }
      });
    }

    card.appendChild(btn);
    container.appendChild(card);
  });

  saturdaySpots = totalLeft;
  renderOverview();
  if (totalLeft === 0 && !slotHasStarted(date, TIME_SLOTS[TIME_SLOTS.length - 1])) {
    waitlistBox.classList.remove("hidden");
    $("wl-name").value = userProfile?.name || "";
    $("wl-email").value = currentUser?.email || "";
  }
}
$("date-select").onchange = renderSlots;

// Mailing list sign-up when all slots are full
$("waitlist-form").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("wl-name").value.trim();
  const email = $("wl-email").value.trim().toLowerCase();
  const date = $("date-select").value;
  if (!name || !email) return;

  setMsg("waitlist-status", "Adding you to the mailing list...");
  try {
    const existingList = await dbGetBookingsByField("type", "mailing_list");
    const already = existingList.some((d) => (d.parentEmail || "").toLowerCase() === email);
    if (already) {
      setMsg("waitlist-status", "You're already on our mailing list! We'll email you as soon as spots open up.");
      return;
    }
    const primaryStudent = savedStudents[0] || {};
    await dbAddBookingDoc({
      type: "mailing_list",
      status: "waitlist",
      userId: currentUser.uid,
      parentName: name,
      parentEmail: email,
      studentName: primaryStudent.name || "",
      grade: primaryStudent.grade || "",
      requestedDate: date
    });
    if (!previewMode && db) {
      try {
        await setDoc(doc(db, "users", currentUser.uid), { onMailingList: true }, { merge: true });
      } catch { /* ignore */ }
    }
    setMsg("waitlist-status", "You're on the mailing list! We'll notify you when spots open up.");
    if (userProfile?.role === "admin") loadAdminMailingList();
  } catch (err) {
    setMsg("waitlist-status", "Could not join mailing list: " + err.message, true);
  }
};

// ---------- Workshops (Parent view) ----------
async function renderWorkshops() {
  const container = $("workshops-container");
  const today = toYMD(new Date());
  const openWorkshops = allWorkshops.filter((w) => w.open !== false && (!w.date || w.date >= today));

  if (!openWorkshops.length) {
    container.innerHTML = "<p class='fam-empty'>No workshops are open right now. New ones show up here as soon as they’re announced.</p>";
    return;
  }

  let wsBookings = [];
  try {
    wsBookings = await dbGetBookingsByField("type", "workshop");
  } catch { /* ignore */ }

  container.innerHTML = "";
  openWorkshops.forEach((w) => {
    const regList = wsBookings.filter((b) => b.workshopId === w.id);
    const cap = Number(w.capacity) || 12;
    const left = Math.max(0, cap - regList.length);
    const alreadyMine = regList.some((b) => b.userId === currentUser.uid);

    const card = document.createElement("div");
    card.className = "workshop-card";
    card.innerHTML = `
      <div>
        <div class="workshop-card-top">
          <h4>${esc(w.title)}</h4>
          <span class="badge-workshop">Workshop</span>
        </div>
        <div class="workshop-meta">
          <div><strong>Date:</strong> ${esc(formatDateLabel(w.date))} · ${esc(w.time || "")}</div>
          <div><strong>Location:</strong> ${esc(w.location || siteConfig.locationName)}</div>
        </div>
        ${w.description ? `<p class="workshop-desc">${esc(w.description)}</p>` : ""}
      </div>
      <div class="workshop-card-foot">
        <span class="workshop-spots">${left} of ${cap} spots left</span>
      </div>
    `;
    const btn = document.createElement("button");
    btn.className = "btn btn-sm";
    if (alreadyMine) {
      btn.textContent = "Registered";
      btn.disabled = true;
    } else if (left === 0) {
      btn.textContent = "Full";
      btn.disabled = true;
    } else {
      btn.textContent = "Sign Up";
      btn.onclick = () => openWorkshopModal(w);
    }
    card.querySelector(".workshop-card-foot").appendChild(btn);
    container.appendChild(card);
  });
}

// ---------- Shared Booking & Workshop Modal (auto-fills kid name & grade) ----------
function prefillStudentFields() {
  renderSavedStudentChips();
  const primary = savedStudents[0];
  if (primary) {
    $("b-student").value = primary.name || "";
    $("b-grade").value = primary.grade || "K";
    if (primary.subject) $("b-subject").value = primary.subject;
  }
}

let modalOpener = null;
function openWorkshopModal(workshop) {
  modalOpener = document.activeElement;
  pendingBooking = { mode: "workshop", workshop };
  $("modal-title").innerHTML = `Register: <span id="modal-slot-label">${esc(workshop.title)}</span>`;
  $("modal-sub").textContent = `${formatDateLabel(workshop.date)} · ${workshop.time} · ${workshop.location || siteConfig.locationName}`;
  $("b-subject-wrap").classList.add("hidden");
  $("b-subject").required = false;
  $("modal-submit-btn").textContent = "Confirm Registration";
  $("book-form").reset();
  prefillStudentFields();
  setMsg("modal-error", "");
  $("book-modal").classList.remove("hidden");
  ($("b-student").value ? $("b-note") : $("b-student")).focus();
}

function closeModal() {
  $("book-modal").classList.add("hidden");
  if (modalOpener?.isConnected) modalOpener.focus();
  modalOpener = null;
  setMsg("modal-error", "");
}
$("modal-cancel").onclick = closeModal;
$("book-modal").addEventListener("click", (e) => {
  if (e.target === $("book-modal")) closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("book-modal").classList.contains("hidden")) closeModal();
  if (e.key === "Tab" && !$("book-modal").classList.contains("hidden")) {
    const stops = [...$("book-modal").querySelectorAll("button, input, select, a[href]")].filter((el) => el.offsetParent && !el.disabled);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement === edge || !$("book-modal").contains(document.activeElement)) {
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    }
  }
});

$("book-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!pendingBooking) return;
  const studentName = $("b-student").value.trim();
  const grade = $("b-grade").value;
  const note = $("b-note").value.trim();
  if (!studentName) return;

  if (pendingBooking.mode === "workshop") {
    const { workshop } = pendingBooking;
    if ($("modal-submit-btn").disabled) return;
    $("modal-submit-btn").disabled = true;
    try {
      const allWs = await dbGetBookingsByField("type", "workshop");
      const regList = allWs.filter((b) => b.workshopId === workshop.id);
      const cap = Number(workshop.capacity) || 12;
      if (regList.length >= cap) {
        setMsg("modal-error", "Sorry, this workshop just filled up.", true);
        return;
      }
      await dbAddBookingDoc({
        type: "workshop",
        workshopId: workshop.id,
        workshopTitle: workshop.title,
        date: workshop.date,
        time: workshop.time,
        location: workshop.location || siteConfig.locationName,
        userId: currentUser.uid,
        parentName: userProfile.name,
        parentEmail: currentUser.email,
        studentName,
        grade,
        note
      });
      await saveStudentPreference({ name: studentName, grade, subject: savedStudents[0]?.subject || "Math" });
      await syncWaitlistTagForEmail(currentUser.email);
      closeModal();
      await loadMyBookings();
      setMsg("workshop-status", `Registered ${studentName} for "${workshop.title}"!`);
      await renderWorkshops();
      await refreshMyBookingStatus();
      if (userProfile?.role === "admin") await loadAdminMailingList();
    } catch (err) {
      setMsg("modal-error", "Could not register: " + err.message, true);
    } finally {
      $("modal-submit-btn").disabled = false;
    }
  }
};

// Helper: sync mailing_list status tag automatically when a user books or cancels
async function syncWaitlistTagForEmail(rawEmail) {
  if (!rawEmail) return;
  const targetEmail = rawEmail.trim().toLowerCase();
  if (!targetEmail) return;
  try {
    const allBookings = await dbGetAllBookings();
    const today = toYMD(new Date());
    let hasActiveBooking = false;
    const waitlistDocs = [];
    allBookings.forEach((b) => {
      const bEmail = (b.parentEmail || "").trim().toLowerCase();
      if (bEmail !== targetEmail) return;
      if (b.type === "sat_request") return;
      if (b.type === "mailing_list") {
        waitlistDocs.push(b);
      } else if (b.type === "workshop") {
        if (!b.date || b.date >= today) hasActiveBooking = true;
      } else {
        if (b.recurring || !b.date || b.date >= today) hasActiveBooking = true;
      }
    });
    const desiredStatus = hasActiveBooking ? "signed_up" : "waitlist";
    await Promise.all(waitlistDocs.map((w) => {
      if (w.status === desiredStatus) return Promise.resolve();
      return dbUpdateBookingDoc(w.id, { status: desiredStatus });
    }));
  } catch { /* non-blocking if user lacks collection-wide read */ }
}

// ---------- Overview: next session, numbers at a glance, and the bookings list ----------
let myBookings = [];
let bookingsFailed = false;
let saturdaySpots = null; // open spots this Saturday, or null when closed/locked

function longDate(ymd) {
  const dt = parseYMD(ymd);
  return dt ? dt.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : ymd || "";
}

// Older "every Saturday" bookings count toward the coming Saturday until they're cancelled
const nextDateOf = (b) => {
  if (!b.recurring) return b.date || "";
  const first = toYMD(getClosestUpcomingSaturday());
  const start = b.startDate || b.date || "";
  let date = start > first ? start : first;
  while (b.cancelledDates?.includes(date)) { // skip any single week that was cancelled
    const d = parseYMD(date);
    d.setDate(d.getDate() + 7);
    date = toYMD(d);
  }
  return date;
};
const isUpcoming = (b) => b.recurring || !b.date || b.date >= toYMD(new Date());
const byWhen = (a, b) => nextDateOf(a).localeCompare(nextDateOf(b)) || TIME_SLOTS.indexOf(a.time) - TIME_SLOTS.indexOf(b.time);

function dateTile(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return "";
  return `<div class="date-tile" aria-hidden="true"><span>${dt.toLocaleDateString("en-US", { month: "short" })}</span><b>${dt.getDate()}</b></div>`;
}

// ["1:30 PM", "2:00 PM", "4:00 PM"] -> "1:30–2:30 and 4:00–4:30 PM"
function timeRanges(labels) {
  const at = [...new Set(labels.map((t) => TIME_SLOTS.indexOf(t)).filter((i) => i >= 0))].sort((a, b) => a - b);
  if (!at.length) return labels.join(", ");
  const clock = (i) => (i < TIME_SLOTS.length ? TIME_SLOTS[i].replace(" PM", "") : "5:00");
  const runs = [];
  at.forEach((i) => {
    const last = runs[runs.length - 1];
    if (last && last[1] === i) last[1] = i + 1;
    else runs.push([i, i + 1]);
  });
  return `${runs.map(([a, b]) => `${clock(a)}–${clock(b)}`).join(" and ")} PM`;
}

function whenLabel(ymd) {
  const days = Math.round((parseYMD(ymd) - parseYMD(toYMD(new Date()))) / 864e5);
  return days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

function renderOverview() {
  if (!currentUser) return;
  const hour = new Date().getHours();
  $("fam-greeting").textContent = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const upcoming = myBookings.filter(isUpcoming).sort(byWhen);
  const sat = toYMD(getClosestUpcomingSaturday());
  const session = allSaturdays.find((s) => s.date === sat);
  const box = $("fam-next");
  const next = upcoming.find((b) => parseYMD(nextDateOf(b)));
  if (bookingsFailed) {
    box.innerHTML = `<div class="fam-next-body"><h2>We couldn’t load your bookings</h2><p>Check your connection and refresh the page.</p></div>`;
  } else if (next) {
    const date = nextDateOf(next);
    const same = upcoming.filter((b) => nextDateOf(b) === date && b.type === next.type && b.workshopId === next.workshopId);
    const closed = next.type !== "workshop" && allSaturdays.find((s) => s.date === date)?.closed;
    const students = [...new Set(same.map((b) => b.studentName).filter(Boolean))].join(" and ");
    const labels = [...new Set(same.map((b) => b.time).filter(Boolean))];
    const times = next.type === "workshop" ? labels.join(", ") : timeRanges(labels);
    const where = next.type === "workshop" ? next.location || siteConfig.locationName : next.location || formatLocationLine(allSaturdays.find((s) => s.date === date)?.location || "");
    box.innerHTML = closed ? `${dateTile(date)}
      <div class="fam-next-body">
        <p class="fam-next-when">Session closed</p>
        <h2>No tutoring on ${esc(longDate(date))}</h2>
        <p>${esc(students || "Your student")} was booked for ${esc(times)}, but this session isn’t running. Please don’t travel to the library for it.</p>
      </div>` : `${dateTile(date)}
      <div class="fam-next-body">
        <p class="fam-next-when">${esc(whenLabel(date))}</p>
        <h2>${esc(next.type === "workshop" ? next.workshopTitle || "Workshop" : `${students || "Your student"}’s tutoring session`)}</h2>
        <p>${esc(longDate(date))}, ${esc(times)}</p>
        <p class="fam-next-where">${esc(where)}</p>
      </div>
      <div class="fam-next-actions">
        ${next.manageToken ? `<a class="btn" href="/booking?t=${encodeURIComponent(next.manageToken)}">View details</a>` : ""}
        <a class="btn btn-outline" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}" target="_blank" rel="noopener">Directions</a>
      </div>`;
  } else {
    const line = session?.closed
      ? "There’s no tutoring this Saturday. Please check back next week."
      : saturdaySpots === 0
        ? "This Saturday is full. Join the mailing list below to hear when spots open."
        : saturdaySpots
          ? `${saturdaySpots} half-hour spots are open between 1:00 and 5:00 PM.`
          : "Free one-on-one tutoring, 1:00–5:00 PM.";
    box.innerHTML = `${dateTile(sat)}
      <div class="fam-next-body"><p class="fam-next-when">Nothing booked yet</p><h2>${esc(longDate(sat))}</h2><p>${esc(line)}</p></div>
      ${session?.closed ? "" : `<div class="fam-next-actions"><a class="btn" href="/book">Book a Session</a></div>`}`;
  }

  const today = toYMD(new Date());
  const openWorkshops = allWorkshops.filter((w) => w.open !== false && (!w.date || w.date >= today)).length;
  const past = myBookings.filter((b) => !isUpcoming(b) && b.type !== "workshop").length;
  const stat = (n, label, to) => `<button type="button" data-go="${to}"><b>${n}</b><span>${label}</span></button>`;
  $("fam-stats").innerHTML =
    stat(bookingsFailed ? "–" : upcoming.length, upcoming.length === 1 ? "upcoming booking" : "upcoming bookings", "mine")
    + stat(saturdaySpots ?? "–", "spots open this Saturday", "book")
    + stat(openWorkshops, openWorkshops === 1 ? "workshop open" : "workshops open", "workshops")
    + stat(bookingsFailed ? "–" : past, past === 1 ? "past session" : "past sessions", "mine");
  $("fam-stats").querySelectorAll("[data-go]").forEach((b) => { b.onclick = () => showTab(b.dataset.go); });
}

function bookingRow(b, past) {
  const isWorkshop = b.type === "workshop";
  const date = past ? b.date : nextDateOf(b);
  const closed = !past && !isWorkshop && allSaturdays.find((s) => s.date === date)?.closed;
  const title = isWorkshop ? b.workshopTitle || "Workshop" : b.studentName || "Student";
  const about = isWorkshop
    ? `${b.studentName || ""}${b.grade ? `, grade ${b.grade}` : ""} · ${b.location || siteConfig.locationName}`
    : [b.grade ? `Grade ${b.grade}` : "", b.subject || "STEM+", b.note || b.topic || ""].filter(Boolean).join(" · ");
  return `<li class="booking-row${past ? " is-past" : ""}">
    ${dateTile(date)}
    <div class="booking-main">
      <strong>${esc(title)}</strong>
      ${isWorkshop ? `<span class="badge-workshop">Workshop</span>` : ""}${b.recurring ? `<span class="badge-soft">Every Saturday since ${esc(formatDateLabel(b.startDate || b.date))}</span>` : ""}${closed ? `<span class="badge-closed">Session closed</span>` : ""}
      <p>${esc(longDate(date))}, ${esc(isWorkshop ? b.time || "" : timeRanges([b.time || ""]))}</p>
      <p class="booking-about">${esc(about)}</p>
    </div>
    ${past ? "" : `<button class="btn btn-danger btn-sm" type="button" data-cancel="${esc(b.id)}">${b.recurring ? "Cancel every week" : "Cancel"}</button>`}
  </li>`;
}

async function loadMyBookings() {
  try {
    myBookings = (await dbGetBookingsByField("userId", currentUser.uid))
      .filter((b) => b.type !== "mailing_list" && b.type !== "sat_request");
    bookingsFailed = false;
  } catch {
    bookingsFailed = true;
  }
  if (!currentUser) return; // signed out while loading
  const upcoming = myBookings.filter(isUpcoming).sort(byWhen);
  const past = myBookings.filter((b) => !isUpcoming(b)).sort((a, b) => byWhen(b, a));
  currentUserHasBookings = upcoming.length > 0;
  syncPortalHeaderUser();
  renderOverview();

  const box = $("mine-container");
  if (bookingsFailed) {
    box.innerHTML = `<p class="fam-empty">Your bookings didn’t load. Refresh the page to try again.</p>`;
    return;
  }
  box.innerHTML = (upcoming.length
    ? `<ul class="booking-list">${upcoming.map((b) => bookingRow(b, false)).join("")}</ul>`
    : `<p class="fam-empty">Nothing coming up. Sessions you book while signed in show up here.</p>`)
    + (past.length
      ? `<details class="fam-more"><summary>Past bookings (${past.length})</summary><ul class="booking-list">${past.map((b) => bookingRow(b, true)).join("")}</ul></details>`
      : "");
  box.querySelectorAll("[data-cancel]").forEach((btn) => confirmTwice(btn, "Tap again to cancel", async () => {
    const gone = myBookings.find((b) => b.id === btn.dataset.cancel);
    await dbDeleteBookingDoc(btn.dataset.cancel);
    if (gone?.manageToken && !myBookings.some((b) => b !== gone && b.manageToken === gone.manageToken)) forgetBooking(gone.manageToken);
    await syncWaitlistTagForEmail(currentUser.email);
    await Promise.all([loadMyBookings(), renderSlots(), renderWorkshops()]);
    setMsg("mine-status", "Booking cancelled. The spot is open for another student.");
    $("h-mine").focus({ preventScroll: true });
    if (userProfile?.role === "admin") {
      await loadAdminRoster();
      await loadAdminMailingList();
    }
  }));
}

// ADMIN: workshops
$("workshop-form").onsubmit = async (e) => {
  e.preventDefault();
  const title = $("ws-title").value.trim();
  const date = $("ws-date").value;
  const time = $("ws-time").value.trim();
  const presetVal = $("ws-loc-preset").value;
  let location = formatLocationLine();
  if (presetVal === "custom") {
    location = $("ws-location").value.trim() || formatLocationLine();
  } else if (presetVal !== "default") {
    const lib = findLibraryPreset(presetVal);
    if (lib) location = `${lib.name} · ${lib.address}`;
  }
  const capacity = parseInt($("ws-cap").value, 10) || 12;
  const description = $("ws-desc").value.trim();
  if (!title || !date || !time) return;

  const wsId = `workshop_${Date.now()}`;
  try {
    await dbSetSessionDoc(wsId, {
      type: "workshop",
      title,
      date,
      time,
      location,
      capacity,
      description,
      open: true
    }, false);
    $("workshop-form").reset();
    $("ws-loc-preset").value = "default";
    $("ws-custom-loc-wrap").classList.add("hidden");
    $("ws-location").required = false;
    $("ws-cap").value = "12";
    setMsg("admin-ws-status", `Opened workshop "${title}"!`);
    await loadScheduleAndWorkshops();
  } catch (err) {
    setMsg("admin-ws-status", "Could not open workshop: " + err.message, true);
  }
};

function renderAdminWorkshops() {
  const countEl = $("admin-ws-count");
  if (countEl) {
    countEl.textContent = String(allWorkshops.length);
    countEl.classList.toggle("hidden", allWorkshops.length === 0);
  }
  const container = $("admin-workshops-list");
  if (!allWorkshops.length) {
    container.innerHTML = "<p style='color:var(--muted);'>No workshops created yet.</p>";
    $("admin-ws-roster").innerHTML = "";
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr><th>Workshop</th><th>Date &amp; Time</th><th>Location</th><th>Status</th><th></th></tr></thead>
      <tbody>
        ${allWorkshops.map((w) => {
          const isOpen = w.open !== false;
          return `
            <tr>
              <td><strong>${esc(w.title)}</strong><br><span style="font-size:12px;color:var(--muted);">Max ${esc(w.capacity || 12)} spots</span></td>
              <td>${esc(formatDateLabel(w.date))}<br><span style="font-size:12px;color:var(--muted);">${esc(w.time || "")}</span></td>
              <td>${esc(w.location || siteConfig.locationName)}</td>
              <td><span class="${isOpen ? "badge-soft" : "badge-closed"}">${isOpen ? "Open" : "Closed"}</span></td>
              <td>
                <div class="inline-actions">
                  <button class="btn btn-outline btn-sm" type="button" data-ws-roster="${esc(w.id)}">Roster</button>
                  <button class="btn btn-outline btn-sm" type="button" data-ws-toggle="${esc(w.id)}" data-open="${isOpen ? "1" : "0"}">${isOpen ? "Close" : "Reopen"}</button>
                  <button class="btn btn-danger btn-sm" type="button" data-ws-del="${esc(w.id)}">Delete</button>
                </div>
              </td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;
  container.querySelectorAll("[data-ws-toggle]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.wsToggle;
      const nextOpen = btn.dataset.open !== "1";
      await dbSetSessionDoc(id, { open: nextOpen }, true);
      setMsg("admin-ws-status", nextOpen ? "Workshop reopened." : "Workshop closed.");
      await loadScheduleAndWorkshops();
    };
  });
  container.querySelectorAll("[data-ws-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Delete this workshop?")) return;
      await dbDeleteSessionDoc(btn.dataset.wsDel);
      setMsg("admin-ws-status", "Workshop deleted.");
      $("admin-ws-roster").innerHTML = "";
      await loadScheduleAndWorkshops();
    };
  });
  container.querySelectorAll("[data-ws-roster]").forEach((btn) => {
    btn.onclick = () => loadWorkshopRoster(btn.dataset.wsRoster);
  });
}

async function loadWorkshopRoster(wsId) {
  const ws = allWorkshops.find((w) => w.id === wsId);
  const allWs = await dbGetBookingsByField("type", "workshop");
  const list = allWs.filter((b) => b.workshopId === wsId);
  const target = $("admin-ws-roster");
  if (!list.length) {
    target.innerHTML = `<p style="color:var(--muted);">No registrations yet for <strong>${esc(ws?.title || "workshop")}</strong>.</p>`;
    return;
  }
  target.innerHTML = `
    <h4 style="margin:0 0 8px;">Roster: ${esc(ws?.title || "Workshop")} (${list.length}/${esc(ws?.capacity || 12)})</h4>
    <table>
      <thead><tr><th>Student</th><th>Notes</th><th>Parent</th><th></th></tr></thead>
      <tbody>
        ${list.map((b) => `
          <tr>
            <td>${esc(b.studentName)} (Gr. ${esc(b.grade)})</td>
            <td>${esc(b.note || "—")}</td>
            <td>${esc(b.parentName)}<br><span style="font-size:12px;color:var(--muted);">${esc(b.parentEmail)}</span></td>
            <td><button class="btn btn-danger btn-sm" data-ws-rem="${esc(b.id)}" data-ws-email="${esc(b.parentEmail || "")}">Remove</button></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
  target.querySelectorAll("[data-ws-rem]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Remove this student from the workshop?")) return;
      await dbDeleteBookingDoc(btn.dataset.wsRem);
      await syncWaitlistTagForEmail(btn.dataset.wsEmail);
      await loadWorkshopRoster(wsId);
      await renderWorkshops();
      await loadAdminMailingList();
    };
  });
}

// ---------- ADMIN: Customize a Specific Saturday ----------
$("add-day-form").onsubmit = async (e) => {
  e.preventDefault();
  const date = $("admin-date").value;
  if (!isSaturdayYMD(date)) {
    setMsg("admin-status", "Please choose a Saturday.", true);
    return;
  }
  const cap = parseInt($("admin-cap").value, 10) || siteConfig.defaultCapacity || 4;
  const presetVal = $("admin-day-loc-preset").value;
  const isCustom = presetVal === "custom";
  const presetLib = !isCustom ? findLibraryPreset(presetVal) : null;
  const locationName = isCustom ? $("admin-day-loc-name").value.trim() : (presetLib?.name || DEFAULT_CONFIG.locationName);
  const locationAddress = isCustom ? $("admin-day-loc-address").value.trim() : (presetLib?.address || DEFAULT_CONFIG.locationAddress);
  const locationNotes = $("admin-day-notes").value.trim();
  const dayAccessCode = ($("admin-day-access-code")?.value || "").replace(/\D/g, "").slice(0, 4);
  if (dayAccessCode && !/^\d{4}$/.test(dayAccessCode)) {
    setMsg("admin-status", "Saturday access code must be 4 digits (or leave it blank).", true);
    return;
  }
  const applyDefault = $("admin-apply-default").checked;

  if (!locationName || !locationAddress) {
    setMsg("admin-status", "Please enter both a location name and address.", true);
    return;
  }

  const baseLoc = `${locationName} · ${locationAddress}`;
  const location = locationNotes ? `${baseLoc} (${locationNotes})` : baseLoc;
  const slots = {};
  TIME_SLOTS.forEach((t) => (slots[t] = cap));

  try {
    await dbSetSessionDoc(date, {
      type: "session",
      date,
      slots,
      locationPreset: isCustom ? "custom" : presetVal,
      locationName,
      locationAddress,
      locationNotes,
      location,
      accessCode: dayAccessCode,
      closed: false
    }, true);

    if (applyDefault) {
      await dbSetSessionDoc(CONFIG_DOC_ID, {
        type: "config",
        locationPreset: isCustom ? "custom" : presetVal,
        locationName,
        locationAddress,
        locationNotes,
        defaultCapacity: cap
      }, true);
    }

    $("admin-apply-default").checked = false;
    const codeNote = dayAccessCode ? ` · Locked with code ${dayAccessCode}` : "";
    setMsg("admin-status", applyDefault
      ? `Saved ${formatDateLabel(date)} (${locationName}, ${cap} spots${codeNote}) and set as default for all upcoming Saturdays!`
      : `Saved ${formatDateLabel(date)} (${locationName}, ${cap} spots per block${codeNote}).`
    );
    await loadScheduleAndWorkshops();
    $("admin-date").value = date;
    $("admin-date-select").value = date;
    loadAdminDayFormForDate(date);
    await loadAdminRoster();
  } catch (err) { setMsg("admin-status", err.message, true); }
};

// ADMIN: Roster for Selected Saturday
async function loadAdminRoster() {
  const date = $("admin-date-select").value;
  const sat = allSaturdays.find((s) => s.date === date);
  const toggleBtn = $("toggle-day-closed-btn");
  if (sat) {
    toggleBtn.textContent = sat.closed ? "Reopen Selected Saturday" : "Close Selected Saturday";
    toggleBtn.className = sat.closed ? "btn btn-sm" : "btn btn-danger btn-sm";
  }

  if (!date) {
    $("admin-roster").innerHTML = "<p style='color:var(--muted);'>Select a Saturday above.</p>";
    return;
  }
  const list = await getActiveTutoringBookingsForDate(date);
  list.sort((a, b) => TIME_SLOTS.indexOf(a.time) - TIME_SLOTS.indexOf(b.time));

  const open = sat && !sat.closed ? TIME_SLOTS.reduce((n, t) => n + Number(sat.slots[t] || 0), 0) : 0;
  const count = (pick) => new Set(list.map(pick).filter(Boolean)).size;
  $("admin-stats").innerHTML = [
    [list.length, list.length === 1 ? "block booked" : "blocks booked"],
    [Math.max(0, open - list.length), "spots still open"],
    [count((b) => `${b.parentEmail}|${(b.studentName || "").toLowerCase()}`), "students"],
    [count((b) => b.parentEmail), "families"],
  ].map(([n, label]) => `<div><b>${n}</b><span>${label}</span></div>`).join("");

  if (!list.length) {
    $("admin-roster").innerHTML = `<p style="color:var(--muted);">No bookings yet for ${esc(formatDateLabel(date))}.</p>`;
    return;
  }
  $("admin-roster").innerHTML = `
    <table>
      <thead><tr><th>Time</th><th>Parent</th><th>Student</th><th>Subject / Notes</th><th></th></tr></thead>
      <tbody>
        ${list.map((b) => `
          <tr>
            <td><strong>${esc(b.time)}</strong>${b.recurring ? `<br><span class="badge-soft">Weekly</span>` : ""}</td>
            <td><strong>${esc(b.parentName || "Parent")}</strong><br><span style="font-size:12px;color:var(--muted);">${esc(b.parentEmail)}</span></td>
            <td>${esc(b.studentName)} (Gr. ${esc(b.grade)})</td>
            <td>${esc(b.subject || "STEM+")}${b.note ? " — " + esc(b.note) : ""}</td>
            <td><button class="btn btn-danger btn-sm" data-del="${esc(b.id)}" data-del-email="${esc(b.parentEmail || "")}">Remove</button></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
  $("admin-roster").querySelectorAll("[data-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Remove this booking from the roster?")) return;
      await dbDeleteBookingDoc(btn.dataset.del);
      await syncWaitlistTagForEmail(btn.dataset.delEmail);
      await loadAdminRoster();
      await renderSlots();
      await loadAdminMailingList();
    };
  });
}
$("admin-date-select").onchange = loadAdminRoster;

$("toggle-day-closed-btn").onclick = async () => {
  const date = $("admin-date-select").value;
  const sat = allSaturdays.find((s) => s.date === date);
  if (!date || !sat) return;
  const nextClosed = !sat.closed;
  if (!confirm(nextClosed ? `Close tutoring for ${formatDateLabel(date)}?` : `Reopen tutoring for ${formatDateLabel(date)}?`)) return;
  await dbSetSessionDoc(date, { type: "session", date, closed: nextClosed }, true);
  await loadScheduleAndWorkshops();
};

// ---------- ADMIN: Unified Mailing List (All, Signed Up, Waitlist) ----------
function setEmailFilter(filter) {
  activeEmailFilter = filter;
  const map = { all: "email-tab-all", signed_up: "email-tab-signed", waitlist: "email-tab-waitlist" };
  Object.entries(map).forEach(([key, id]) => {
    const active = key === filter;
    $(id).classList.toggle("active", active);
    $(id).setAttribute("aria-selected", String(active));
  });
  renderAdminMailingList();
}
$("email-tab-all").onclick = () => setEmailFilter("all");
$("email-tab-signed").onclick = () => setEmailFilter("signed_up");
$("email-tab-waitlist").onclick = () => setEmailFilter("waitlist");

async function loadAdminMailingList() {
  try {
    const allBookings = await dbGetAllBookings();
    const today = toYMD(new Date());
    const contacts = new Map();
    const statusSyncPromises = [];

    // Pass 1: active tutoring & workshop bookings -> automatically tagged "Signed Up"
    allBookings.forEach((b) => {
      if (b.type === "mailing_list" || b.type === "sat_request") return;
      const email = (b.parentEmail || "").trim().toLowerCase();
      if (!email) return;

      const isActive = b.type === "workshop"
        ? (!b.date || b.date >= today)
        : (Boolean(b.recurring) || !b.date || b.date >= today);
      if (!isActive) return;

      const entry = contacts.get(email) || {
        email,
        parentName: b.parentName || "Parent",
        status: "signed_up",
        students: new Set(),
        details: [],
        waitlistDocIds: []
      };
      entry.status = "signed_up";
      if (b.parentName) entry.parentName = b.parentName;
      if (b.studentName) entry.students.add(`${b.studentName}${b.grade ? ` (Gr. ${b.grade})` : ""}`);
      if (b.type === "workshop") {
        entry.details.push(`Workshop: ${b.workshopTitle || "Workshop"}`);
      } else if (b.recurring) {
        entry.details.push(`Every Sat · ${b.time}`);
      } else {
        entry.details.push(`${formatDateLabel(b.date)} · ${b.time}`);
      }
      contacts.set(email, entry);
    });

    // Pass 2: waitlist / mailing_list docs -> "Waitlist" unless they have an active booking
    allBookings.forEach((w) => {
      if (w.type !== "mailing_list") return;
      const email = (w.parentEmail || "").trim().toLowerCase();
      if (!email) return;

      const existing = contacts.get(email);
      if (existing) {
        existing.waitlistDocIds.push(w.id);
        if (w.status !== "signed_up") {
          statusSyncPromises.push(dbUpdateBookingDoc(w.id, { status: "signed_up" }).catch(() => {}));
        }
      } else {
        const entry = {
          email,
          parentName: w.parentName || "Parent",
          status: "waitlist",
          students: new Set(w.studentName ? [`${w.studentName}${w.grade ? ` (Gr. ${w.grade})` : ""}`] : []),
          details: [w.requestedDate ? `Waitlisted for ${formatDateLabel(w.requestedDate)}` : "Added to waitlist"],
          waitlistDocIds: [w.id]
        };
        contacts.set(email, entry);
        if (w.status !== "waitlist") {
          statusSyncPromises.push(dbUpdateBookingDoc(w.id, { status: "waitlist" }).catch(() => {}));
        }
      }
    });

    if (statusSyncPromises.length) Promise.all(statusSyncPromises);

    latestMailingList = Array.from(contacts.values()).sort((a, b) => {
      if (a.status !== b.status) return a.status === "signed_up" ? -1 : 1;
      return a.email.localeCompare(b.email);
    });

    const signedCount = latestMailingList.filter((c) => c.status === "signed_up").length;
    const waitlistCount = latestMailingList.filter((c) => c.status === "waitlist").length;
    $("email-count-all").textContent = `(${latestMailingList.length})`;
    $("email-count-signed").textContent = `(${signedCount})`;
    $("email-count-waitlist").textContent = `(${waitlistCount})`;
    const tabBadge = $("admin-emails-count");
    if (tabBadge) {
      tabBadge.textContent = String(latestMailingList.length);
      tabBadge.classList.toggle("hidden", latestMailingList.length === 0);
    }

    renderAdminMailingList();
  } catch {
    $("admin-waitlist").innerHTML = `<p style="color:var(--muted);">Could not load mailing list.</p>`;
  }
}

function getFilteredMailingList() {
  if (activeEmailFilter === "signed_up") return latestMailingList.filter((c) => c.status === "signed_up");
  if (activeEmailFilter === "waitlist") return latestMailingList.filter((c) => c.status === "waitlist");
  return latestMailingList;
}

function renderAdminMailingList() {
  const container = $("admin-waitlist");
  const list = getFilteredMailingList();
  const copyLabels = { all: "Copy All Emails", signed_up: "Copy Signed Up Emails", waitlist: "Copy Waitlist Emails" };
  $("copy-waitlist-btn").textContent = copyLabels[activeEmailFilter] || "Copy Emails";

  if (!list.length) {
    const emptyMsg = activeEmailFilter === "signed_up"
      ? "No signed-up families yet."
      : activeEmailFilter === "waitlist"
        ? "No families currently on the waitlist."
        : "No emails in the mailing list yet.";
    container.innerHTML = `<p style='color:var(--muted);'>${emptyMsg}</p>`;
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr><th>Parent</th><th>Email</th><th>Status</th><th>Details</th><th></th></tr></thead>
      <tbody>
        ${list.map((c) => {
          const tagHtml = c.status === "signed_up"
            ? `<span class="tag-signed-up">Signed Up</span>`
            : `<span class="tag-waitlist">Waitlist</span>`;
          const studentList = Array.from(c.students).join(", ");
          const detailText = c.details.slice(0, 2).join(" · ") + (c.details.length > 2 ? ` (+${c.details.length - 2} more)` : "");
          const removeBtn = c.status === "waitlist" && c.waitlistDocIds.length
            ? `<button class="btn btn-danger btn-sm" data-wl-del="${esc(c.waitlistDocIds.join(","))}">Remove</button>`
            : "";
          return `
            <tr>
              <td><strong>${esc(c.parentName)}</strong>${studentList ? `<br><span style="font-size:12px;color:var(--muted);">${esc(studentList)}</span>` : ""}</td>
              <td>${esc(c.email)}</td>
              <td>${tagHtml}</td>
              <td><span style="font-size:13px;color:var(--muted);">${esc(detailText)}</span></td>
              <td>${removeBtn}</td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;
  container.querySelectorAll("[data-wl-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Remove this email from the waitlist?")) return;
      const ids = btn.dataset.wlDel.split(",").filter(Boolean);
      await Promise.all(ids.map((id) => dbDeleteBookingDoc(id)));
      await loadAdminMailingList();
    };
  });
}

$("copy-waitlist-btn").onclick = async () => {
  const list = getFilteredMailingList();
  if (!list.length) {
    setMsg("admin-waitlist-status", "No emails in this tab to copy yet.", true);
    return;
  }
  const emails = list.map((c) => c.email).join(", ");
  try {
    await navigator.clipboard.writeText(emails);
    setMsg("admin-waitlist-status", `Copied ${list.length} email address(es) to clipboard.`);
  } catch {
    setMsg("admin-waitlist-status", emails);
  }
};

$("admin-add-email-form").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("adm-wl-name").value.trim();
  const email = $("adm-wl-email").value.trim().toLowerCase();
  if (!name || !email) return;
  try {
    const existingList = await dbGetBookingsByField("type", "mailing_list");
    const already = existingList.some((d) => (d.parentEmail || "").trim().toLowerCase() === email);
    if (already) {
      setMsg("admin-add-email-status", `${email} is already on the mailing list.`);
      return;
    }
    await dbAddBookingDoc({
      type: "mailing_list",
      status: "waitlist",
      userId: currentUser.uid,
      parentName: name,
      parentEmail: email,
      studentName: "",
      grade: "",
      requestedDate: ""
    });
    $("admin-add-email-form").reset();
    setMsg("admin-add-email-status", `Added ${email} to the mailing list.`);
    await loadAdminMailingList();
  } catch (err) {
    setMsg("admin-add-email-status", "Could not add email: " + err.message, true);
  }
};

// ---------- ADMIN: Team Management (Executives & Tutors with Photos) ----------
function updateTeamPhotoPreview(src, note) {
  const box = $("tm-photo-preview");
  if (!src) {
    box.classList.add("hidden");
    $("tm-photo-preview-img").removeAttribute("src");
    $("tm-photo-preview-note").textContent = "";
    return;
  }
  $("tm-photo-preview-img").src = src;
  $("tm-photo-preview-note").textContent = note || "Photo ready";
  box.classList.remove("hidden");
}

$("tm-photo-file").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) {
    pendingTeamPhotoData = "";
    updateTeamPhotoPreview($("tm-photo-url").value.trim(), "Using photo URL");
    return;
  }
  try {
    setMsg("admin-team-status", "Processing photo...");
    const { dataUrl, width, height } = await compressImageFile(file, 680, 0.8);
    pendingTeamPhotoData = dataUrl;
    updateTeamPhotoPreview(dataUrl, `${file.name} (${width}×${height})`);
    setMsg("admin-team-status", "");
  } catch (err) {
    pendingTeamPhotoData = "";
    setMsg("admin-team-status", err.message, true);
  }
};

$("tm-photo-url").oninput = () => {
  if (pendingTeamPhotoData) return;
  const url = $("tm-photo-url").value.trim();
  updateTeamPhotoPreview(url, url ? "Using photo URL" : "");
};

$("admin-team-form").onsubmit = async (e) => {
  e.preventDefault();
  const group = $("tm-group").value === "executive" ? "executive" : "tutor";
  const name = $("tm-name").value.trim();
  const role = $("tm-role").value.trim();
  const bio = $("tm-bio").value.trim();
  const photoUrl = pendingTeamPhotoData || $("tm-photo-url").value.trim();

  if (!name || !role) return;

  const id = `team_${Date.now()}`;
  const member = {
    id,
    type: "team_member",
    group,
    name,
    role,
    bio,
    photoDataUrl: photoUrl,
    createdAt: Date.now()
  };

  try {
    allTeamMembers = [member, ...allTeamMembers];
    const savedLocal = writeLS(STORAGE_KEYS.customTeam, allTeamMembers);
    if (!savedLocal) {
      allTeamMembers = allTeamMembers.filter((m) => m.id !== id);
      throw new Error("Browser storage is full — try a smaller photo or remove older photos.");
    }
    if (!previewMode && db) {
      await dbSetSessionDoc(id, member, false);
    }
    $("admin-team-form").reset();
    pendingTeamPhotoData = "";
    updateTeamPhotoPreview("", "");
    setMsg("admin-team-status", `Added ${name} as ${group === "executive" ? "an Executive" : "a Tutor"}! View them live on the Team page.`);
    renderAdminTeamList();
  } catch (err) {
    setMsg("admin-team-status", "Could not add team member: " + err.message, true);
  }
};

function renderAdminTeamList() {
  const countEl = $("admin-team-count");
  if (countEl) {
    countEl.textContent = String(allTeamMembers.length);
    countEl.classList.toggle("hidden", allTeamMembers.length === 0);
  }
  const container = $("admin-team-list");
  if (!allTeamMembers.length) {
    container.innerHTML = "<p style='color:var(--muted);'>No executives or tutors added yet. Use the form above to add tutors or new executives with their photo.</p>";
    return;
  }
  const sorted = [...allTeamMembers].sort((a, b) => {
    if (a.group !== b.group) return a.group === "executive" ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  container.innerHTML = `
    <table>
      <thead><tr><th>Photo</th><th>Name &amp; Role</th><th>Category</th><th>Bio / Subjects</th><th></th></tr></thead>
      <tbody>
        ${sorted.map((m) => {
          const thumb = m.photoDataUrl
            ? `<img class="admin-media-thumb" src="${esc(m.photoDataUrl)}" alt="${esc(m.name)}">`
            : `<div class="admin-media-thumb" style="display:grid;place-items:center;font-weight:700;color:var(--gold-2);font-size:15px;">${esc(getInitials(m.name))}</div>`;
          const badge = m.group === "executive"
            ? `<span class="member-badge is-exec" style="margin:0;">Executive</span>`
            : `<span class="member-badge is-tutor" style="margin:0;">Tutor</span>`;
          return `
            <tr>
              <td>${thumb}</td>
              <td><strong>${esc(m.name)}</strong><br><span style="font-size:12.5px;color:var(--muted);">${esc(m.role)}</span></td>
              <td>${badge}</td>
              <td><span style="font-size:13px;color:var(--muted);">${esc(m.bio || "—")}</span></td>
              <td><button class="btn btn-danger btn-sm" type="button" data-team-del="${esc(m.id)}">Remove</button></td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;
  container.querySelectorAll("[data-team-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Remove this team member from the Team page?")) return;
      const id = btn.dataset.teamDel;
      allTeamMembers = allTeamMembers.filter((m) => m.id !== id);
      writeLS(STORAGE_KEYS.customTeam, allTeamMembers);
      if (!previewMode && db) {
        try { await dbDeleteSessionDoc(id); } catch { /* ignore */ }
      }
      setMsg("admin-team-status", "Team member removed.");
      renderAdminTeamList();
    };
  });
}

// ---------- ADMIN: Gallery Photos Management ----------
function updateGalleryPhotoPreview(src, note) {
  const box = $("ph-photo-preview");
  if (!src) {
    box.classList.add("hidden");
    $("ph-photo-preview-img").removeAttribute("src");
    $("ph-photo-preview-note").textContent = "";
    return;
  }
  $("ph-photo-preview-img").src = src;
  $("ph-photo-preview-note").textContent = note || "Photo ready";
  box.classList.remove("hidden");
}

$("ph-file").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) {
    pendingGalleryPhotoData = "";
    updateGalleryPhotoPreview($("ph-url").value.trim(), "Using photo URL");
    return;
  }
  try {
    setMsg("admin-photo-status", "Processing photo...");
    const { dataUrl, width, height } = await compressImageFile(file, 1100, 0.78);
    pendingGalleryPhotoData = dataUrl;
    updateGalleryPhotoPreview(dataUrl, `${file.name} (${width}×${height})`);
    setMsg("admin-photo-status", "");
  } catch (err) {
    pendingGalleryPhotoData = "";
    setMsg("admin-photo-status", err.message, true);
  }
};

$("ph-url").oninput = () => {
  if (pendingGalleryPhotoData) return;
  const url = $("ph-url").value.trim();
  updateGalleryPhotoPreview(url, url ? "Using photo URL" : "");
};

$("admin-photo-form").onsubmit = async (e) => {
  e.preventDefault();
  const caption = $("ph-caption").value.trim();
  const photoUrl = pendingGalleryPhotoData || $("ph-url").value.trim();
  if (!photoUrl) {
    setMsg("admin-photo-status", "Please upload a photo or enter a photo URL first.", true);
    return;
  }
  if (!caption) return;

  const id = `photo_${Date.now()}`;
  const photo = {
    id,
    type: "gallery_photo",
    caption,
    photoDataUrl: photoUrl,
    createdAt: Date.now()
  };

  try {
    allGalleryPhotos = [photo, ...allGalleryPhotos];
    const savedLocal = writeLS(STORAGE_KEYS.customPhotos, allGalleryPhotos);
    if (!savedLocal) {
      allGalleryPhotos = allGalleryPhotos.filter((p) => p.id !== id);
      throw new Error("Browser storage is full — try a smaller photo or remove an older photo.");
    }
    if (!previewMode && db) {
      await dbSetSessionDoc(id, photo, false);
    }
    $("admin-photo-form").reset();
    pendingGalleryPhotoData = "";
    updateGalleryPhotoPreview("", "");
    setMsg("admin-photo-status", "Photo added! View it live on the Photos page.");
    renderAdminPhotosList();
  } catch (err) {
    setMsg("admin-photo-status", "Could not add photo: " + err.message, true);
  }
};

function renderAdminPhotosList() {
  const countEl = $("admin-photos-count");
  if (countEl) {
    countEl.textContent = String(allGalleryPhotos.length);
    countEl.classList.toggle("hidden", allGalleryPhotos.length === 0);
  }
  const container = $("admin-photos-list");
  if (!allGalleryPhotos.length) {
    container.innerHTML = "<p style='color:var(--muted);'>No extra photos added yet. Upload a photo above to display it on the Photos page.</p>";
    return;
  }
  container.innerHTML = `
    <div class="admin-photo-grid">
      ${allGalleryPhotos.map((p) => `
        <div class="admin-photo-tile">
          <img src="${esc(p.photoDataUrl)}" alt="${esc(p.caption)}">
          <div class="admin-photo-tile-foot">
            <p>${esc(p.caption)}</p>
            <button class="btn btn-danger btn-sm" type="button" data-photo-del="${esc(p.id)}" style="align-self:flex-start;">Remove</button>
          </div>
        </div>
      `).join("")}
    </div>
  `;
  container.querySelectorAll("[data-photo-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Remove this photo from the gallery?")) return;
      const id = btn.dataset.photoDel;
      allGalleryPhotos = allGalleryPhotos.filter((p) => p.id !== id);
      writeLS(STORAGE_KEYS.customPhotos, allGalleryPhotos);
      if (!previewMode && db) {
        try { await dbDeleteSessionDoc(id); } catch { /* ignore */ }
      }
      setMsg("admin-photo-status", "Photo removed from gallery.");
      renderAdminPhotosList();
    };
  });
}

// ---------- SAT Tutoring ($25/hr · 1500+ Tutors · In-Person) Portal & Admin Management ----------
$("portal-sat-form").onsubmit = async (e) => {
  e.preventDefault();
  const studentName = $("psat-student").value.trim();
  const grade = $("psat-grade").value;
  const focus = $("psat-focus").value;
  const location = $("psat-location").value;
  const duration = $("psat-duration").value;
  const availability = $("psat-availability").value.trim();
  const scores = $("psat-scores").value.trim();
  const notes = $("psat-notes").value.trim();
  if (!studentName || !availability) return;

  const id = `sat_${Date.now()}`;
  const entry = {
    id,
    type: "sat_request",
    userId: currentUser?.uid || "",
    parentName: userProfile?.name || "Parent",
    parentEmail: (currentUser?.email || "").toLowerCase(),
    studentName,
    grade,
    focus,
    location,
    duration,
    availability,
    scores,
    notes,
    status: "pending",
    createdAt: Date.now()
  };

  allSatRequests = [entry, ...allSatRequests];
  writeLS(STORAGE_KEYS.satRequests, allSatRequests);
  if (!previewMode && db) {
    try { await setDoc(doc(db, "bookings", id), { ...entry, createdAt: serverTimestamp() }); } catch { /* local fallback kept */ }
  }

  // Send non-blocking Web3Forms notification in live mode
  if (!previewMode) {
    fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        access_key: "167f9925-cca6-4550-ac68-442b981f05a0",
        subject: `In-Person SAT Tutoring Request ($25/hr): ${studentName} (${focus})`,
        from_name: entry.parentName,
        email: entry.parentEmail,
        message: `Parent: ${entry.parentName} (${entry.parentEmail})\nStudent: ${studentName} (Grade ${grade})\nFocus: ${focus}\nLibrary Branch: ${location}\nLength: ${duration}\nAvailability: ${availability}${scores ? `\nScores: ${scores}` : ""}${notes ? `\nNotes: ${notes}` : ""}`
      })
    }).catch(() => {});
  }

  $("portal-sat-form").reset();
  setMsg("portal-sat-status", `In-person SAT tutoring request saved for ${studentName} at ${location} (${duration})! We'll match you with a 1500+ tutor and email ${entry.parentEmail || "you"} to confirm.`);
  renderMySatRequests();
  if (userProfile?.role === "admin") renderAdminSatRequests();
};

function renderMySatRequests() {
  const container = $("my-sat-list");
  if (!container) return;
  const myEmail = (currentUser?.email || "").toLowerCase();
  const list = allSatRequests.filter((r) =>
    (currentUser?.uid && r.userId === currentUser.uid) ||
    (myEmail && (r.parentEmail || "").toLowerCase() === myEmail)
  );
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (!list.length) {
    container.innerHTML = `<p class="fam-empty">No requests yet.</p>`;
    return;
  }

  container.innerHTML = `<ul class="booking-list">${list.map((r) => `
    <li class="booking-row">
      <div class="booking-main">
        <strong>${esc(r.studentName)}</strong>
        ${r.status === "confirmed" ? `<span class="tag-signed-up">Confirmed</span>` : `<span class="tag-waitlist">Finding a tutor</span>`}
        <p>${esc([r.focus, r.duration || "1 hour ($25)"].join(" · "))}</p>
        <p class="booking-about">${esc([r.location || r.format || "Central Branch Library", r.availability, r.scores].filter(Boolean).join(" · "))}</p>
      </div>
      <button class="btn btn-danger btn-sm" type="button" data-sat-cancel="${esc(r.id)}">Cancel</button>
    </li>`).join("")}</ul>`;
  container.querySelectorAll("[data-sat-cancel]").forEach((btn) => confirmTwice(btn, "Tap again to cancel", async () => {
    const id = btn.dataset.satCancel;
    if (!previewMode && db) await dbDeleteBookingDoc(id);
    allSatRequests = allSatRequests.filter((r) => r.id !== id);
    writeLS(STORAGE_KEYS.satRequests, allSatRequests);
    renderMySatRequests();
    if (userProfile?.role === "admin") renderAdminSatRequests();
  }));
}

function renderAdminSatRequests() {
  const countEl = $("admin-sat-count");
  if (countEl) {
    countEl.textContent = String(allSatRequests.length);
    countEl.classList.toggle("hidden", allSatRequests.length === 0);
  }
  const container = $("admin-sat-list");
  if (!container) return;

  const list = [...allSatRequests].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (!list.length) {
    container.innerHTML = "<p style='color:var(--muted);'>No SAT tutoring requests yet. Requests submitted on /sat or the Portal SAT tab will appear here.</p>";
    return;
  }

  container.innerHTML = `
    <table>
      <thead><tr><th>Parent</th><th>Student</th><th>Focus &amp; Library</th><th>Availability / Goals</th><th>Status</th><th></th></tr></thead>
      <tbody>
        ${list.map((r) => {
          const isConfirmed = r.status === "confirmed";
          const statusTag = isConfirmed
            ? `<span class="tag-signed-up">Confirmed</span>`
            : `<span class="tag-waitlist">Pending</span>`;
          const locLabel = r.location || r.format || "Central Branch Library";
          return `
            <tr>
              <td><strong>${esc(r.parentName || "Parent")}</strong><br><span style="font-size:12px;color:var(--muted);">${esc(r.parentEmail || "")}</span></td>
              <td>${esc(r.studentName)} (Gr. ${esc(r.grade)})<br><span style="font-size:12px;color:var(--muted);">${esc(r.duration || "1 hour ($25)")}</span></td>
              <td>${esc(r.focus)}<br><span style="font-size:12px;color:var(--muted);">${esc(locLabel)}</span></td>
              <td>${esc(r.availability)}${r.scores ? `<br><span style="font-size:12px;color:var(--muted);">${esc(r.scores)}</span>` : ""}${r.notes ? `<br><span style="font-size:12px;color:var(--muted);">${esc(r.notes)}</span>` : ""}</td>
              <td>${statusTag}</td>
              <td>
                <div class="inline-actions">
                  <button class="btn btn-outline btn-sm" type="button" data-sat-toggle="${esc(r.id)}">${isConfirmed ? "Set Pending" : "Confirm"}</button>
                  <button class="btn btn-danger btn-sm" type="button" data-sat-del="${esc(r.id)}">Remove</button>
                </div>
              </td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;

  container.querySelectorAll("[data-sat-toggle]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.satToggle;
      const target = allSatRequests.find((r) => r.id === id);
      if (!target) return;
      target.status = target.status === "confirmed" ? "pending" : "confirmed";
      writeLS(STORAGE_KEYS.satRequests, allSatRequests);
      if (!previewMode && db) {
        try { await dbUpdateBookingDoc(id, { status: target.status }); } catch { /* ignore */ }
      }
      setMsg("admin-sat-status", `Updated ${target.studentName}'s SAT request to ${target.status === "confirmed" ? "Confirmed" : "Pending"}.`);
      renderAdminSatRequests();
      renderMySatRequests();
    };
  });

  container.querySelectorAll("[data-sat-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Remove this SAT tutoring request?")) return;
      const id = btn.dataset.satDel;
      allSatRequests = allSatRequests.filter((r) => r.id !== id);
      writeLS(STORAGE_KEYS.satRequests, allSatRequests);
      if (!previewMode && db) {
        try { await dbDeleteBookingDoc(id); } catch { /* ignore */ }
      }
      setMsg("admin-sat-status", "SAT request removed.");
      renderAdminSatRequests();
      renderMySatRequests();
    };
  });
}

// ---------- Settings: Profile, Saved Students, Change Password & Accessibility ----------
function setSwitchState(btn, checked) {
  if (!btn) return;
  const on = Boolean(checked);
  btn.setAttribute("aria-checked", String(on));
  const label = btn.querySelector(".a11y-switch-label");
  if (label) label.textContent = on ? "On" : "Off";
}

function syncA11yControlsUI() {
  const prefs = getA11yPrefs();
  document.querySelectorAll("[data-a11y-size]").forEach((btn) => {
    const active = btn.dataset.a11ySize === (prefs.textSize || "normal");
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  setSwitchState($("a11y-reduce-motion"), prefs.reduceMotion);
  setSwitchState($("a11y-high-contrast"), prefs.highContrast);
  setSwitchState($("a11y-reading-spacing"), prefs.readingSpacing);
  setSwitchState($("a11y-underline-links"), prefs.underlineLinks);
}

function renderSettingsStudents() {
  const wrap = $("settings-students-list");
  if (!wrap) return;
  if (!savedStudents.length) {
    wrap.innerHTML = `<span style="font-size:14px;color:var(--muted);">No saved students yet. Add one below for automatic booking fill.</span>`;
    return;
  }
  wrap.innerHTML = savedStudents.map((s, idx) => `
    <span class="saved-student-pill">
      <span><strong>${esc(s.name)}</strong> · Gr. ${esc(s.grade)} · ${esc(s.subject || "Math")}</span>
      <button type="button" data-rm-student="${idx}" aria-label="Remove ${esc(s.name)}">&times;</button>
    </span>
  `).join("");
  wrap.querySelectorAll("[data-rm-student]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.dataset.rmStudent);
      const removed = savedStudents[idx];
      savedStudents = savedStudents.filter((_, i) => i !== idx);
      if (currentUser) persistLocalStudents(currentUser.uid, savedStudents);
      if (!previewMode && db && currentUser) {
        try {
          await setDoc(doc(db, "users", currentUser.uid), {
            savedStudents,
            savedStudentName: savedStudents[0]?.name || "",
            savedStudentGrade: savedStudents[0]?.grade || "",
            savedStudentSubject: savedStudents[0]?.subject || ""
          }, { merge: true });
        } catch { /* ignore */ }
      }
      renderSettingsStudents();
      setMsg("settings-student-status", removed ? `Removed ${removed.name} from saved students.` : "Saved student removed.");
    };
  });
}

function renderSettingsPanel({ preservePasswordMsg = false } = {}) {
  if ($("set-name")) $("set-name").value = userProfile?.name || "";
  if ($("set-email-readonly")) $("set-email-readonly").value = currentUser?.email || "";
  setSwitchState($("set-mailing-list"), Boolean(userProfile?.onMailingList));
  renderSettingsStudents();
  syncA11yControlsUI();

  // Show Change Password form if the account has an email/password provider;
  // show direct "Set Account Password" + reset link option for Google-only accounts.
  const activeUser = auth?.currentUser || currentUser;
  const providers = Array.isArray(activeUser?.providerData)
    ? activeUser.providerData.map((p) => p.providerId)
    : [];
  const isGoogleOnly = providers.length > 0 && !providers.includes("password");
  $("google-password-note")?.classList.toggle("hidden", !isGoogleOnly);
  $("change-password-form")?.classList.toggle("hidden", isGoogleOnly);
  if (!preservePasswordMsg) setMsg("change-password-status", "");
}

$("settings-profile-form").onsubmit = async (e) => {
  e.preventDefault();
  const nextName = $("set-name").value.trim();
  if (!nextName || !currentUser) return;
  try {
    userProfile = { ...(userProfile || {}), name: nextName };
    $("user-name").textContent = nextName;
    syncPortalHeaderUser();
    if (!previewMode && db) {
      await setDoc(doc(db, "users", currentUser.uid), { name: nextName }, { merge: true });
    }
    setMsg("settings-profile-status", "Display name updated!");
  } catch (err) {
    setMsg("settings-profile-status", "Could not update name: " + err.message, true);
  }
};

$("set-mailing-list").onclick = async () => {
  if (!currentUser) return;
  const btn = $("set-mailing-list");
  const prev = btn.getAttribute("aria-checked") === "true";
  const optedIn = !prev;
  setSwitchState(btn, optedIn);
  userProfile = { ...(userProfile || {}), onMailingList: optedIn };
  try {
    if (!previewMode && db) {
      await setDoc(doc(db, "users", currentUser.uid), { onMailingList: optedIn }, { merge: true });
    }
    setMsg("settings-profile-status", optedIn ? "Email updates enabled." : "Email updates turned off.");
  } catch (err) {
    setSwitchState(btn, prev);
    userProfile = { ...(userProfile || {}), onMailingList: prev };
    setMsg("settings-profile-status", "Could not save email preference: " + err.message, true);
  }
};

$("settings-add-student-form").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("set-st-name").value.trim();
  const grade = $("set-st-grade").value;
  const subject = $("set-st-subject").value;
  if (!name) return;
  await saveStudentPreference({ name, grade, subject });
  $("settings-add-student-form").reset();
  renderSettingsStudents();
  setMsg("settings-student-status", `Saved ${name} (Gr. ${grade}) for one-tap booking auto-fill!`);
};

$("change-password-form").onsubmit = async (e) => {
  e.preventDefault();
  const currentPw = $("pw-current").value;
  const newPw = $("pw-new").value;
  const confirmPw = $("pw-confirm").value;
  const submitBtn = $("pw-submit-btn");

  if (!currentPw) {
    setMsg("change-password-status", "Please enter your current password.", true);
    return;
  }
  if (newPw.length < 6) {
    setMsg("change-password-status", "New password must be at least 6 characters.", true);
    return;
  }
  if (newPw !== confirmPw) {
    setMsg("change-password-status", "New password and confirmation do not match.", true);
    return;
  }
  if (currentPw === newPw) {
    setMsg("change-password-status", "Please choose a different password from your current password.", true);
    return;
  }
  if (previewMode) {
    $("change-password-form").reset();
    setMsg("change-password-status", "Preview Mode: live password changes activate when signed into Firebase Auth.");
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Updating...";
  }
  setMsg("change-password-status", "Verifying current password and updating...");
  try {
    await ensureFirebase();
    if (!auth?.currentUser?.email) {
      throw new Error("Please sign in again to change your password.");
    }
    if (
      typeof EmailAuthProvider?.credential !== "function" ||
      typeof reauthenticateWithCredential !== "function" ||
      typeof updatePassword !== "function"
    ) {
      throw new Error("Firebase password service did not load properly. Please refresh the page and try again.");
    }
    const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPw);
    await reauthenticateWithCredential(auth.currentUser, credential);
    await updatePassword(auth.currentUser, newPw);
    $("change-password-form").reset();
    setMsg("change-password-status", "Your password has been updated! Use your new password the next time you sign in.");
  } catch (err) {
    const code = err?.code || "";
    if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
      setMsg("change-password-status", "Your current password is incorrect. Please check it and try again.", true);
    } else if (code === "auth/weak-password") {
      setMsg("change-password-status", "Please choose a stronger password (at least 6 characters).", true);
    } else if (code === "auth/requires-recent-login") {
      setMsg("change-password-status", "For security, please sign out and sign back in, then try changing your password again.", true);
    } else if (code === "auth/too-many-requests") {
      setMsg("change-password-status", "Too many attempts. Please wait a few minutes and try again.", true);
    } else if (code === "auth/network-request-failed") {
      setMsg("change-password-status", "Network error while updating password. Please check your connection and try again.", true);
    } else {
      setMsg("change-password-status", (err?.message || "Could not update password.").replace("Firebase: ", ""), true);
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Update Password";
    }
  }
};

$("set-google-password-form").onsubmit = async (e) => {
  e.preventDefault();
  const newPw = $("gpw-new").value;
  const confirmPw = $("gpw-confirm").value;
  const submitBtn = $("gpw-submit-btn");

  if (newPw.length < 6) {
    setMsg("change-password-status", "New password must be at least 6 characters.", true);
    return;
  }
  if (newPw !== confirmPw) {
    setMsg("change-password-status", "New password and confirmation do not match.", true);
    return;
  }
  if (previewMode) {
    $("set-google-password-form").reset();
    setMsg("change-password-status", "Preview Mode: password setup activates when signed into live Firebase Auth.");
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Setting Password...";
  }
  setMsg("change-password-status", "Setting your account password...");
  try {
    await ensureFirebase();
    if (!auth?.currentUser?.email) {
      throw new Error("Please sign in again to set a password.");
    }
    if (
      typeof EmailAuthProvider?.credential !== "function" ||
      typeof linkWithCredential !== "function"
    ) {
      throw new Error("Firebase password service did not load properly. Please refresh the page and try again.");
    }
    const credential = EmailAuthProvider.credential(auth.currentUser.email, newPw);
    try {
      await linkWithCredential(auth.currentUser, credential);
    } catch (linkErr) {
      if (linkErr?.code === "auth/requires-recent-login" && typeof reauthenticateWithPopup === "function") {
        setMsg("change-password-status", "Confirming your Google sign-in for security...");
        await reauthenticateWithPopup(auth.currentUser, new GoogleAuthProvider());
        await linkWithCredential(auth.currentUser, credential);
      } else {
        throw linkErr;
      }
    }
    try { await auth.currentUser.reload(); } catch { /* ignore */ }
    currentUser = auth.currentUser;
    $("set-google-password-form").reset();
    renderSettingsPanel({ preservePasswordMsg: true });
    setMsg("change-password-status", "Password added to your account! You can now sign in with either Google or your email & password.");
  } catch (err) {
    const code = err?.code || "";
    if (code === "auth/provider-already-linked") {
      try { await auth.currentUser?.reload(); } catch { /* ignore */ }
      currentUser = auth?.currentUser || currentUser;
      renderSettingsPanel({ preservePasswordMsg: true });
      setMsg("change-password-status", "This account already has a password. Use the Change Password form above to update it.");
    } else if (code === "auth/weak-password") {
      setMsg("change-password-status", "Please choose a stronger password (at least 6 characters).", true);
    } else if (code === "auth/requires-recent-login") {
      setMsg("change-password-status", "For security, please sign out, sign back in with Google, and set your password again.", true);
    } else if (code === "auth/popup-closed-by-user") {
      setMsg("change-password-status", "Google confirmation was cancelled. Please try again to finish setting your password.", true);
    } else if (code === "auth/operation-not-allowed") {
      setMsg("change-password-status", "Email/Password sign-in must be enabled in Firebase Authentication settings first.", true);
    } else {
      setMsg("change-password-status", (err?.message || "Could not set account password.").replace("Firebase: ", ""), true);
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Set Account Password";
    }
  }
};

$("send-pw-reset-btn").onclick = async () => {
  const email = auth?.currentUser?.email || currentUser?.email;
  if (!email) return;
  if (previewMode) {
    setMsg("change-password-status", "Preview Mode: password setup email sends when signed into live Firebase Auth.");
    return;
  }
  const btn = $("send-pw-reset-btn");
  if (btn) btn.disabled = true;
  try {
    await ensureFirebase();
    await sendPasswordResetEmail(auth, email);
    setMsg("change-password-status", `Password reset link sent to ${email}! Check your inbox (and spam folder).`);
  } catch (err) {
    setMsg("change-password-status", (err?.message || "Could not send link.").replace("Firebase: ", ""), true);
  } finally {
    if (btn) btn.disabled = false;
  }
};

document.querySelectorAll("[data-a11y-size]").forEach((btn) => {
  btn.addEventListener("click", () => {
    saveA11yPrefs({ textSize: btn.dataset.a11ySize });
    syncA11yControlsUI();
    setMsg("a11y-status", "Text size updated across the entire site.");
  });
});

function wireA11ySwitch(id, key, onMsg, offMsg) {
  const btn = $(id);
  if (!btn) return;
  btn.onclick = () => {
    const next = btn.getAttribute("aria-checked") !== "true";
    saveA11yPrefs({ [key]: next });
    syncA11yControlsUI();
    setMsg("a11y-status", next ? onMsg : offMsg);
  };
}

wireA11ySwitch("a11y-reduce-motion", "reduceMotion", "Calm sky & reduced motion enabled.", "Animations restored.");
wireA11ySwitch("a11y-high-contrast", "highContrast", "High contrast mode enabled.", "Standard contrast restored.");
wireA11ySwitch("a11y-reading-spacing", "readingSpacing", "Dyslexia-friendly reading spacing enabled.", "Standard text spacing restored.");
wireA11ySwitch("a11y-underline-links", "underlineLinks", "All links underlined.", "Default link styling restored.");

$("a11y-reset-btn").onclick = () => {
  resetA11yPrefs();
  syncA11yControlsUI();
  setMsg("a11y-status", "Display and accessibility preferences reset to defaults.");
};

// ---------- Startup ----------
if (PAUSE_AUTH_FOR_PREVIEW) {
  if (window.location.hash === "#login") {
    showPreviewSignInView();
  } else {
    enterPreviewDashboard("admin").then(openRequestedHashTab);
  }
} else {
  // Live Firebase Auth mode
  $("auth-preview-banner")?.classList.add("hidden");
  $("preview-banner")?.classList.add("hidden");
  initFirebase().then(async (ok) => {
    if (!ok || !auth) return;
    if (window.location.hash === "#signout") {
      try { await signOut(auth); } catch { /* ignore */ }
      setPortalUser(null);
      history.replaceState(null, "", window.location.pathname);
      setMsg("auth-status", "You have been signed out.");
    }
    loadPublicConfig();

    onAuthStateChanged(auth, async (user) => {
      currentUser = user;
      if (user) {
        previewMode = false;
        if (shownUid && shownUid !== user.uid) clearFamily();
        shownUid = user.uid;
        $("auth-view").classList.add("hidden");
        $("dashboard-view").classList.remove("hidden");
        $("preview-banner").classList.add("hidden");
        $("user-email").textContent = user.email;
        const snap = await getDoc(doc(db, "users", user.uid)).catch(() => null);
        if (currentUser !== user) return;
        userProfile = snap?.exists()
          ? snap.data()
          : (userProfile || { name: user.displayName || "Parent", email: user.email || "", photoURL: user.photoURL || "", role: "parent" });
        const displayName = userProfile.name || user.displayName || "Parent";
        const isAdmin = userProfile.role === "admin" || (user.email || "").toLowerCase() === "fctofigh@gmail.com";
        if (isAdmin) userProfile.role = "admin";
        $("user-name").textContent = displayName;

        syncPortalHeaderUser();

        hydrateSavedStudentsFromProfile();
        await seedSavedStudentsFromPastBookings();

        $("admin-badge").classList.toggle("hidden", !isAdmin);
        $("nav-admin").classList.toggle("hidden", !isAdmin);
        showTab("mine", { scroll: false });
        renderOverview();
        renderSettingsPanel();
        try {
          await loadScheduleAndWorkshops();
        } catch {
          if (currentUser !== user) return;
          await loadMyBookings();
          setMsg("book-status", "This Saturday’s times didn’t load. Refresh the page to try again.", true);
        }
        openRequestedHashTab();
      } else {
        clearFamily();
        setPortalUser(null);
        $("dashboard-view").classList.add("hidden");
        $("auth-view").classList.remove("hidden");
      }
    });
  });
}
