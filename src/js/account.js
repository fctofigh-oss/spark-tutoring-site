import { calendarButton, forgetBooking } from "./_extras.js";
import { setPortalUser } from './_portal-header.js';
import { getA11yPrefs, saveA11yPrefs, resetA11yPrefs } from './_a11y.js';
import { BUILTIN_TEAM, resolveTeamList } from './_team-defaults.js';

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
const WEEKLY_WEEKS_AHEAD = 8;
const CONFIG_DOC_ID = "site_config";

const STORAGE_KEYS = {
  previewSessions: "spark_preview_sessions_v1",
  previewBookings: "spark_preview_bookings_v1",
  customTeam: "spark_custom_team",
  customPhotos: "spark_custom_photos",
  satRequests: "spark_sat_requests",
  sessionLogs: "spark_session_logs_v1",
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
let allTeamMembers = [];
let allGalleryPhotos = [];
let allSatRequests = [];
let allSessionLogs = [];
let latestMailingList = [];
let activeEmailFilter = "all"; // 'all' | 'signed_up' | 'waitlist'
let pendingTeamPhotoData = "";
let pendingGalleryPhotoData = "";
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

function isWeekendYMD(ymd) {
  const dt = parseYMD(ymd);
  return Boolean(dt && (dt.getDay() === 6 || dt.getDay() === 0));
}

function dayNameYMD(ymd) {
  const dt = parseYMD(ymd);
  return dt?.getDay() === 0 ? "Sunday" : "Saturday";
}

function getDefaultDayOfWeek() {
  return Number(siteConfig?.defaultDay) === 0 ? 0 : 6; // 6 = Saturday (main), 0 = Sunday
}

function formatDateLabel(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return ymd || "";
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

// Detects the current day/time and finds the closest upcoming Saturday (or target dayOfWeek: 6=Sat, 0=Sun).
// On that day before 5:00 PM (end of tutoring), returns today; at/after 5:00 PM, advances to next week.
function getClosestUpcomingWeekday(targetDay = 6, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = start.getDay(); // 0 = Sun ... 6 = Sat
  let delta = (targetDay - day + 7) % 7;
  if (day === targetDay && now.getHours() >= 17) {
    delta = 7;
  }
  start.setDate(start.getDate() + delta);
  return start;
}

function getClosestUpcomingSaturday(now = new Date()) {
  return getClosestUpcomingWeekday(6, now);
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

// Returns upcoming Saturdays AND Sundays chronologically for the next `count` weekends.
function getUpcomingWeekendDates(count = WEEKLY_WEEKS_AHEAD) {
  const satStart = getClosestUpcomingWeekday(6);
  const sunStart = getClosestUpcomingWeekday(0);
  const set = new Set();
  for (let i = 0; i < count; i++) {
    const sat = new Date(satStart);
    sat.setDate(satStart.getDate() + i * 7);
    set.add(toYMD(sat));
    const sun = new Date(sunStart);
    sun.setDate(sunStart.getDate() + i * 7);
    set.add(toYMD(sun));
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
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
    ? "Sign up once, then book the coming Saturday whenever you need it."
    : "Sign in to see your bookings.";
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

// ---------- Dashboard: the family view on one page, plus the admin view ----------
const FAMILY_SECTIONS = ["mine", "students", "sat", "settings"];
const ADMIN_SECTIONS = ["sessions", "logs", "sat", "emails", "team", "photos"];
let spyPausedUntil = 0;

function setActiveNav(prefix, names, name) {
  names.forEach((t) => {
    const btn = $(prefix + t);
    btn.classList.toggle("active", t === name);
    if (t === name) btn.setAttribute("aria-current", "true");
    else btn.removeAttribute("aria-current");
  });
  // keep the active link in view when the menu scrolls sideways on phones
  const btn = $(prefix + name);
  const strip = btn.parentElement;
  if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2 });
}

function setView(admin) {
  $("family-view").classList.toggle("hidden", admin);
  $("nav-family-group").classList.toggle("hidden", admin);
  $("panel-admin").classList.toggle("hidden", !admin);
  $("nav-admin-group").classList.toggle("hidden", !admin);
  $("view-family").setAttribute("aria-pressed", String(!admin));
  $("nav-admin").setAttribute("aria-pressed", String(admin));
}

function showTab(name, { scroll = true } = {}) {
  const admin = name === "admin";
  if (admin && userProfile?.role !== "admin") return;
  setView(admin);
  if (admin) showAdminTab("sessions", { scroll: false });
  else setActiveNav("nav-", FAMILY_SECTIONS, name);
  if (!scroll) return;
  if (admin) keepMenuInPlace();
  else scrollToSection(name === "mine" ? null : $("panel-" + name));
}

function scrollToSection(target) {
  spyPausedUntil = Date.now() + 900;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-reduce-motion");
  const behavior = calm ? "instant" : "smooth";
  if (target) target.scrollIntoView({ behavior, block: "start" });
  else window.scrollTo({ top: 0, behavior });
}

// Changing tabs never moves the page. Only when the menu is already stuck to the top does the new tab
// line up just under it, so it opens at its start and the menu doesn't budge.
function keepMenuInPlace() {
  const nav = document.querySelector(".dash-nav");
  const hero = document.querySelector(".dash-hero");
  const stuckAt = hero.getBoundingClientRect().bottom + window.scrollY + parseFloat(getComputedStyle(hero).marginBottom) - parseFloat(getComputedStyle(nav).top);
  if (window.scrollY > stuckAt) window.scrollTo({ top: stuckAt, behavior: "instant" });
}

const goTo = (hash) => {
  history.replaceState(null, "", "#" + hash);
  showTab(hash);
};
FAMILY_SECTIONS.forEach((t) => { $("nav-" + t).onclick = () => goTo(t); });
$("view-family").onclick = () => {
  history.replaceState(null, "", "#mine");
  showTab("mine", { scroll: false });
  keepMenuInPlace();
};
$("nav-admin").onclick = () => goTo("admin");

// Highlight the section being read, and give the menu a backing once it meets the header
let spyQueued = false;
window.addEventListener("scroll", () => {
  if (spyQueued) return;
  spyQueued = true;
  requestAnimationFrame(() => {
    spyQueued = false;
    if ($("dashboard-view").classList.contains("hidden")) return;
    const nav = document.querySelector(".dash-nav");
    nav.classList.toggle("is-stuck", nav.getBoundingClientRect().top <= parseFloat(getComputedStyle(nav).top) + 1);
    if (Date.now() < spyPausedUntil || $("family-view").classList.contains("hidden")) return;
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    let current = FAMILY_SECTIONS[0];
    FAMILY_SECTIONS.forEach((t) => {
      if ($("panel-" + t).getBoundingClientRect().top < window.innerHeight * 0.4) current = t;
    });
    if (atEnd && window.scrollY > 0) current = FAMILY_SECTIONS[FAMILY_SECTIONS.length - 1];
    if (!$("nav-" + current).classList.contains("active")) setActiveNav("nav-", FAMILY_SECTIONS, current);
  });
}, { passive: true });

// First click asks, second click acts
function confirmTwice(btn, question, action, { busy = "Cancelling…", status = "mine-status", failed = "That couldn’t be cancelled right now. Please try again, or email Fctofigh@gmail.com." } = {}) {
  const label = btn.textContent;
  const reset = () => {
    btn.disabled = false;
    btn.dataset.armed = "";
    btn.textContent = label;
  };
  reset();
  btn.onclick = async () => {
    if (btn.dataset.armed !== "1") {
      btn.dataset.armed = "1";
      btn.textContent = question;
      setTimeout(() => { if (btn.textContent === question) reset(); }, 4500);
      return;
    }
    btn.disabled = true;
    btn.textContent = busy;
    try {
      await action();
    } catch {
      reset();
      setMsg(status, failed, true);
    }
  };
}
const removing = (status) => ({ busy: "Removing…", status, failed: "That couldn’t be removed right now. Please try again." });

function showAdminTab(name, { scroll = true } = {}) {
  ADMIN_SECTIONS.forEach((t) => $("admin-pane-" + t).classList.toggle("hidden", t !== name));
  setActiveNav("admin-tab-", ADMIN_SECTIONS, name);
  if (name === "sessions") {
    renderAdminLockControls();
    loadAdminRoster();
  }
  if (name === "logs") renderAdminSessionLogs({ prefillIfEmpty: true });
  if (name === "sat") renderAdminSatRequests();
  if (name === "emails") loadAdminMailingList();
  if (name === "team") renderAdminTeamList();
  if (name === "photos") renderAdminPhotosList();
  if (scroll) keepMenuInPlace();
}
ADMIN_SECTIONS.forEach((t) => { $("admin-tab-" + t).onclick = () => showAdminTab(t); });

// One row style for every list: an avatar, a title with a tag, a few lines, and actions
function listRow({ lead = "", title, tag = "", lines = [], actions = "" }) {
  return `<li class="dash-row">${lead}
    <div class="dash-row-main"><strong>${esc(title)}</strong>${tag}${lines.filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join("")}</div>
    ${actions ? `<div class="dash-row-actions">${actions}</div>` : ""}
  </li>`;
}
const avatar = (name, src) => src
  ? `<img class="dash-avatar" src="${esc(src)}" alt="">`
  : `<span class="dash-avatar" aria-hidden="true">${esc(getInitials(name || "?"))}</span>`;
const emptyNote = (text) => `<p class="fam-empty">${esc(text)}</p>`;
const gradeLabel = (g) => (g ? (g === "K" ? "Kindergarten" : /^\d+$/.test(g) ? `Grade ${g}` : g) : "");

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
  $("view-switch").classList.toggle("hidden", !isAdmin);
  $("toggle-preview-role-btn").textContent = isAdmin ? "Switch to Parent View" : "Switch to Admin View";
  if (!isAdmin && !$("panel-admin").classList.contains("hidden")) showTab("mine");

  syncPortalHeaderUser();

  hydrateSavedStudentsFromProfile();
  await seedSavedStudentsFromPastBookings();
  await loadSchedule();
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
  if (FAMILY_SECTIONS.includes(h) || h === "admin") showTab(h, { scroll: h !== "mine" || window.scrollY > 0 });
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

const dashLoading = (on) => document.documentElement.classList.toggle("dash-loading", on);

// Nothing from one family may stay on screen, or in a form, for the next person
let shownUid = null;
function clearFamily() {
  shownUid = null;
  dashLoading(false);
  userProfile = null;
  savedStudents = [];
  myBookings = [];
  allSatRequests = [];
  latestMailingList = [];
  currentUserHasBookings = false;
  try { localStorage.removeItem(STORAGE_KEYS.satRequests); } catch { /* ignore */ }
  ["user-name", "user-email", "fam-next", "mine-container", "my-sat-list", "settings-students-list", "admin-roster", "admin-stats",
    "admin-waitlist", "admin-sat-list"].forEach((id) => { $(id).textContent = ""; });
  $("dashboard-view").querySelectorAll("form").forEach((f) => f.reset());
  $("dashboard-view").querySelectorAll(".msg").forEach((m) => { m.textContent = ""; });
  $("view-switch").classList.add("hidden");
  setView(false);
}

async function performSignOut() {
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

async function loadSchedule() {
  const docs = await dbGetAllSessions();
  sessionDocsByDate = new Map();
  const remoteTeam = [];
  const remotePhotos = [];
  const remoteSat = [];
  const remoteLogs = [];
  let loadedConfig = { ...DEFAULT_CONFIG };

  docs.forEach((data) => {
    const id = data.id;
    if (id === CONFIG_DOC_ID || data.type === "config") {
      loadedConfig = { ...DEFAULT_CONFIG, ...data };
    } else if (data.type === "workshop" || id.startsWith("workshop_")) {
      // workshops aren't shown on the site any more
    } else if (data.type === "team_member" || id.startsWith("team_")) {
      remoteTeam.push(data);
    } else if (data.type === "gallery_photo" || id.startsWith("photo_")) {
      remotePhotos.push(data);
    } else if (data.type === "session_log" || id.startsWith("log_")) {
      remoteLogs.push(data);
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

  // Sync Team, Gallery Photos, SAT Requests & Session Logs with localStorage
  const localTeam = readLS(STORAGE_KEYS.customTeam, []);
  const localPhotos = readLS(STORAGE_KEYS.customPhotos, []);
  const localLogs = readLS(STORAGE_KEYS.sessionLogs, []);
  const isMine = (r) => r.userId === currentUser?.uid || (r.parentEmail || "").toLowerCase() === (currentUser?.email || "").toLowerCase();
  const localSat = readLS(STORAGE_KEYS.satRequests, []).filter((r) => previewMode || isMine(r));
  allTeamMembers = previewMode ? localTeam : mergeById(remoteTeam, localTeam);
  allGalleryPhotos = previewMode ? localPhotos : mergeById(remotePhotos, localPhotos);
  allSatRequests = previewMode ? localSat : mergeById(remoteSat, localSat);
  allSessionLogs = previewMode ? localLogs : mergeById(remoteLogs, localLogs);
  if (!previewMode) {
    writeLS(STORAGE_KEYS.customTeam, allTeamMembers);
    writeLS(STORAGE_KEYS.customPhotos, allGalleryPhotos);
    writeLS(STORAGE_KEYS.satRequests, allSatRequests);
    writeLS(STORAGE_KEYS.sessionLogs, allSessionLogs);
  }

  siteConfig = loadedConfig;
  applyLocationUI();

  // Auto-generate upcoming Saturdays & Sundays; main day (Saturday by default, or Sunday if set) is open unless closed.
  const mainDay = getDefaultDayOfWeek();
  const upcomingWeekend = getUpcomingWeekendDates(WEEKLY_WEEKS_AHEAD);
  const dateSet = new Set(upcomingWeekend);
  sessionDocsByDate.forEach((_, dateKey) => {
    if (isWeekendYMD(dateKey)) dateSet.add(dateKey);
  });
  const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));

  const today = toYMD(new Date());
  allSaturdays = sortedDates.map((date) => {
    const override = sessionDocsByDate.get(date);
    const dt = parseYMD(date);
    const isMain = dt ? dt.getDay() === mainDay : true;
    const cap = Number(siteConfig.defaultCapacity) || 4;
    const defaultSlots = {};
    TIME_SLOTS.forEach((t) => (defaultSlots[t] = cap));
    const closed = override && typeof override.closed === "boolean"
      ? override.closed
      : !isMain;
    return {
      date,
      slots: override?.slots ? { ...defaultSlots, ...override.slots } : defaultSlots,
      location: override?.location || "",
      closed,
      isMainDay: isMain,
      accessCode: /^\d{4}$/.test(override?.accessCode || "") ? override.accessCode : "",
      isCustom: Boolean(override)
    };
  });

  const nextOpen = allSaturdays.find((s) => s.date >= today && !s.closed)?.date
    || toYMD(getClosestUpcomingWeekday(mainDay));
  if ($("admin-default-day")) $("admin-default-day").value = String(mainDay);

  const select = $("admin-date-select");
  const prevDate = select.value;
  select.innerHTML = allSaturdays.map((s) => {
    const tag = s.date === nextOpen ? (s.date === today ? " (today)" : " (next)") : "";
    const note = s.closed
      ? (s.isMainDay ? ", closed" : ", off")
      : (!s.isMainDay ? ", open" : "") + (getRequiredAccessCode(s) ? ", code needed" : "");
    return `<option value="${esc(s.date)}">${esc(formatDateLabel(s.date))}${tag}${note}</option>`;
  }).join("");
  select.value = allSaturdays.some((s) => s.date === prevDate) ? prevDate : nextOpen;
  loadAdminDayFormForDate(select.value);

  await loadMyBookings();
  renderMySatRequests();
  renderSettingsPanel();
  if (userProfile?.role === "admin") {
    renderAdminLockControls();
    await loadAdminRoster();
    renderAdminSatRequests();
    await loadAdminMailingList();
    renderAdminTeamList();
    renderAdminPhotosList();
    renderAdminSessionLogs({ prefillIfEmpty: true });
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
      pill.textContent = `On, code ${code}`;
      pill.className = "badge-locked";
    } else {
      pill.textContent = "Open to everyone";
      pill.className = "badge-soft";
    }
  }
}

["admin-lock-code", "admin-day-access-code"].forEach((id) => {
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
    setMsg("admin-lock-status", `Generated code ${code}. Press Save code to use it.`);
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
      setMsg(
        "admin-lock-status",
        nextEnabled
          ? `Early access lock turned ON! Families must enter code ${code} to unlock sessions.`
          : "Early access lock turned OFF. Sessions are now open to everyone."
      );
      await loadSchedule();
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
      setMsg(
        "admin-lock-status",
        enabled
          ? `Saved! Sessions are locked with 4-digit code ${code}.`
          : `Saved 4-digit code ${code}. Flip the switch above to On whenever you want to block off sessions.`
      );
      await loadSchedule();
    } catch (err) {
      setMsg("admin-lock-status", "Could not save access code: " + err.message, true);
    }
  };
}

// Active tutoring bookings for a given Saturday (older weekly bookings count up to the coming one)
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
  return candidates.filter((b) => (b.type || "tutoring") === "tutoring" && b.status !== "cancelled" && isOn(b, date));
}

// Helper: record a cancelled parent email on the Cancelled mailing list (unless they still have another active booking)
async function recordCancelledEmail({ parentEmail, parentName = "", studentName = "", grade = "", date = "", time = "", cancelledBy = "parent" } = {}) {
  const email = (parentEmail || "").trim().toLowerCase();
  if (!email) return;
  try {
    let existingDocs = [];
    try {
      const list = await dbGetBookingsByField("type", "mailing_list");
      existingDocs = list.filter((d) => (d.parentEmail || "").trim().toLowerCase() === email);
    } catch { existingDocs = []; }

    const payload = {
      status: "cancelled",
      parentName: parentName || existingDocs[0]?.parentName || "Parent",
      parentEmail: email,
      studentName: studentName || existingDocs[0]?.studentName || "",
      grade: grade || existingDocs[0]?.grade || "",
      cancelledDate: date || "",
      cancelledTime: time || "",
      cancelledBy,
      cancelledAt: Date.now()
    };

    if (existingDocs.length) {
      await Promise.all(existingDocs.map((w) => dbUpdateBookingDoc(w.id, payload).catch(() => {})));
    } else {
      await dbAddBookingDoc({
        type: "mailing_list",
        userId: currentUser?.uid || "",
        requestedDate: date || "",
        ...payload
      });
    }
  } catch { /* non-blocking */ }
}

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
    await Promise.all(waitlistDocs.map((w) => {
      const desiredStatus = hasActiveBooking ? "signed_up" : (w.status === "cancelled" ? "cancelled" : "waitlist");
      if (w.status === desiredStatus) return Promise.resolve();
      return dbUpdateBookingDoc(w.id, { status: desiredStatus });
    }));
  } catch { /* non-blocking if user lacks collection-wide read */ }
}

// ---------- Overview: upcoming weekend booking and past sessions ----------
let myBookings = [];
let bookingsFailed = false;

function longDate(ymd) {
  const dt = parseYMD(ymd);
  return dt ? dt.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : ymd || "";
}

// A booking is for one session day (Saturday by default, or Sunday when scheduled).
const thisSaturdayYMD = () => {
  const today = toYMD(new Date());
  const nextOpen = allSaturdays.find((s) => s.date >= today && !s.closed);
  if (nextOpen) return nextOpen.date;
  return toYMD(getClosestUpcomingWeekday(getDefaultDayOfWeek()));
};
function isOn(b, date) {
  if (!b.recurring) return b.date === date;
  return (b.startDate || b.date || "") <= date && date <= thisSaturdayYMD() && !b.cancelledDates?.includes(date);
}
const byTime = (a, b) => TIME_SLOTS.indexOf(a.time) - TIME_SLOTS.indexOf(b.time);

// "1:30 PM" -> "1:30–2:00"
function blockLabel(label) {
  const i = TIME_SLOTS.indexOf(label);
  const clock = (n) => (n < TIME_SLOTS.length ? TIME_SLOTS[n].replace(" PM", "") : "5:00");
  return i < 0 ? label || "" : `${clock(i)}–${clock(i + 1)}`;
}

function toCalendar(b) {
  const [start, end] = blockLabel(b.time).split("–");
  const i = TIME_SLOTS.indexOf(b.time);
  return {
    token: b.manageToken, childName: b.studentName || "Student", subject: b.subject, location: b.location,
    startsAt: parseYMD(b.date || thisSaturdayYMD()).setHours(13, 0, 0, 0),
    slots: i < 0 ? [] : [{ time: `${13 + Math.floor(i / 2)}:${i % 2 ? "30" : "00"}`, start, end }],
  };
}

function whenLabel(ymd) {
  const days = Math.round((parseYMD(ymd) - parseYMD(toYMD(new Date()))) / 864e5);
  return days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

const aboutBooking = (b) => [gradeLabel(b.grade), b.subject || "STEM+", b.note || b.topic].filter(Boolean).join(" · ");

function renderOverview() {
  if (!currentUser) return;
  const hour = new Date().getHours();
  $("fam-greeting").textContent = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const box = $("fam-next");
  if (bookingsFailed) {
    box.innerHTML = `<div class="pass-body"><h2>Your bookings didn’t load</h2><p>Check your connection and refresh the page.</p></div>`;
    return;
  }
  const sat = thisSaturdayYMD();
  const session = allSaturdays.find((s) => s.date === sat);
  const booked = myBookings.filter((b) => isOn(b, sat)).sort(byTime);
  const dt = parseYMD(sat);
  const stub = `<div class="pass-stub" aria-hidden="true"><span>${dt.toLocaleDateString("en-US", { month: "long" })}</span><b>${dt.getDate()}</b><span>${esc(whenLabel(sat))}</span></div>`;
  const where = booked[0]?.location || formatLocationLine(session?.location || "");
  const names = [...new Set(booked.map((b) => b.studentName || "Your student"))];
  const rows = booked.length
    ? `<ul class="pass-list">${booked.map((b) => `<li>
        <b>${esc(blockLabel(b.time))}</b>
        <div><strong>${esc(b.studentName || "Student")}</strong><p>${esc(aboutBooking(b))}</p></div>
        <button class="link-danger" type="button" data-cancel="${esc(b.id)}" aria-label="Cancel ${esc(b.studentName || "this booking")} at ${esc(blockLabel(b.time))}">Cancel</button>
      </li>`).join("")}</ul>`
    : "";

  if (session?.closed) {
    box.innerHTML = `${stub}<div class="pass-body">
      <h2>No tutoring this ${esc(dayNameYMD(sat))}</h2>
      <p>${booked.length ? `The session on ${esc(longDate(sat))} isn’t running, so please don’t travel to the library for it.` : "Please check back next week."}</p>${rows}</div>`;
  } else if (booked.length) {
    box.innerHTML = `${stub}<div class="pass-body">
      <h2>${esc(names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join(" and "))} ${names.length > 1 ? "are" : "is"} booked</h2>
      <p>${esc(longDate(sat))} at ${esc(where)}</p>${rows}
      <div class="pass-foot">
        ${calendarButton(booked.map(toCalendar))}
        <a class="btn btn-outline" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}" target="_blank" rel="noopener">Directions</a>
        <a class="btn btn-outline" href="/book">Add another time</a>
      </div></div>`;
  } else {
    box.innerHTML = `${stub}<div class="pass-body">
      <h2>Nothing booked yet</h2>
      <p>Free one-on-one tutoring on ${esc(longDate(sat))}, 1:00–5:00 PM at ${esc(where)}.</p>
      <div class="pass-foot"><a class="btn" href="/book">Book a Session</a></div></div>`;
  }
  box.querySelectorAll("[data-cancel]").forEach((btn) => confirmTwice(btn, "Tap again to cancel", async () => {
    const gone = myBookings.find((b) => b.id === btn.dataset.cancel);
    await dbDeleteBookingDoc(btn.dataset.cancel);
    if (gone?.manageToken && !myBookings.some((b) => b !== gone && b.manageToken === gone.manageToken)) forgetBooking(gone.manageToken);
    await recordCancelledEmail({
      parentEmail: gone?.parentEmail || currentUser.email,
      parentName: gone?.parentName || userProfile?.name || "Parent",
      studentName: gone?.studentName || "",
      grade: gone?.grade || "",
      date: gone?.date || sat,
      time: gone?.time || "",
      cancelledBy: "parent"
    });
    await syncWaitlistTagForEmail(gone?.parentEmail || currentUser.email);
    await loadMyBookings();
    setMsg("mine-status", "Booking cancelled. The spot is open for another student.");
    $("h-mine").focus({ preventScroll: true });
    if (userProfile?.role === "admin") {
      await loadAdminRoster();
      await loadAdminMailingList();
    }
  }));
}

async function loadMyBookings() {
  try {
    myBookings = (await dbGetBookingsByField("userId", currentUser.uid)).filter((b) => (b.type || "tutoring") === "tutoring");
    bookingsFailed = false;
  } catch {
    bookingsFailed = true;
  }
  if (!currentUser) return; // signed out while loading
  const sat = thisSaturdayYMD();
  currentUserHasBookings = myBookings.some((b) => isOn(b, sat));
  syncPortalHeaderUser();
  renderOverview();

  const past = myBookings.filter((b) => b.date && b.date < sat).sort((a, b) => b.date.localeCompare(a.date) || byTime(a, b));
  $("mine-container").innerHTML = past.length
    ? `<details class="fam-more"><summary>Past sessions (${past.length})</summary><ul class="dash-list">${past.map((b) => listRow({
      title: `${b.studentName || "Student"}, ${formatDateLabel(b.date)}`,
      lines: [`${blockLabel(b.time)} PM · ${aboutBooking(b)}`],
    })).join("")}</ul></details>`
    : "";
}

// ---------- ADMIN: Customize a Specific Saturday or Sunday ----------
$("add-day-form").onsubmit = async (e) => {
  e.preventDefault();
  const date = $("admin-date-select").value;
  if (!isWeekendYMD(date)) {
    setMsg("admin-status", "Please choose a Saturday or Sunday.", true);
    return;
  }
  const cap = parseInt($("admin-cap").value, 10) || siteConfig.defaultCapacity || 4;
  const chosenDefaultDay = Number($("admin-default-day")?.value) === 0 ? 0 : 6;
  const presetVal = $("admin-day-loc-preset").value;
  const isCustom = presetVal === "custom";
  const presetLib = !isCustom ? findLibraryPreset(presetVal) : null;
  const locationName = isCustom ? $("admin-day-loc-name").value.trim() : (presetLib?.name || DEFAULT_CONFIG.locationName);
  const locationAddress = isCustom ? $("admin-day-loc-address").value.trim() : (presetLib?.address || DEFAULT_CONFIG.locationAddress);
  const locationNotes = $("admin-day-notes").value.trim();
  const dayAccessCode = ($("admin-day-access-code")?.value || "").replace(/\D/g, "").slice(0, 4);
  if (dayAccessCode && !/^\d{4}$/.test(dayAccessCode)) {
    setMsg("admin-status", "Session access code must be 4 digits (or leave it blank).", true);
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

    if (applyDefault || chosenDefaultDay !== getDefaultDayOfWeek()) {
      const cfgPatch = { type: "config", defaultDay: chosenDefaultDay };
      if (applyDefault) {
        Object.assign(cfgPatch, {
          locationPreset: isCustom ? "custom" : presetVal,
          locationName,
          locationAddress,
          locationNotes,
          defaultCapacity: cap
        });
      }
      await dbSetSessionDoc(CONFIG_DOC_ID, cfgPatch, true);
    }

    $("admin-apply-default").checked = false;
    const codeNote = dayAccessCode ? ` · Locked with code ${dayAccessCode}` : "";
    const mainLabel = chosenDefaultDay === 0 ? "Sunday" : "Saturday";
    setMsg("admin-status", applyDefault
      ? `Saved ${formatDateLabel(date)} (${locationName}, ${cap} spots${codeNote}) and set ${mainLabel} as the main day!`
      : `Saved ${formatDateLabel(date)} (${locationName}, ${cap} spots per block${codeNote}).`
    );
    await loadSchedule();
  } catch (err) { setMsg("admin-status", err.message, true); }
};

// ADMIN: the board for the picked session day, time by time
const studentKey = (b) => `${(b.parentEmail || "").toLowerCase()}|${(b.studentName || "").trim().toLowerCase()}`;
// "1:30 PM" -> "13:30"
const to24h = (label) => label.replace(/^(\d+):(\d+) PM$/, (_, h, m) => `${(Number(h) % 12) + 12}:${m}`);

async function loadAdminRoster() {
  const date = $("admin-date-select").value;
  const sat = allSaturdays.find((s) => s.date === date);
  if (!sat) return;

  const dayWord = dayNameYMD(date);
  const toggle = $("toggle-day-closed-btn");
  toggle.textContent = sat.closed ? `Open this ${dayWord}` : `Close this ${dayWord}`;
  toggle.className = sat.closed ? "btn btn-outline" : "btn btn-danger";
  confirmTwice(toggle, sat.closed ? "Tap again to open" : "Tap again to close", async () => {
    await dbSetSessionDoc(date, { type: "session", date, closed: !sat.closed }, true);
    await loadSchedule();
    setMsg("roster-status", sat.closed ? `${longDate(date)} is open for booking.` : `${longDate(date)} is closed. Families can’t book it.`);
  }, { busy: "Saving…", status: "roster-status", failed: "That couldn’t be saved. Please try again." });
  $("admin-day").classList.toggle("hidden", date < toYMD(new Date())); // past days can't be planned

  let list;
  try {
    list = await getActiveTutoringBookingsForDate(date);
  } catch {
    $("admin-stats").textContent = "";
    $("admin-roster").innerHTML = emptyNote("The roster didn’t load. Refresh the page to try again.");
    return;
  }
  if ($("admin-date-select").value !== date) return; // another day was picked meanwhile
  list.sort((a, b) => byTime(a, b) || (a.studentName || "").localeCompare(b.studentName || ""));

  const cap = (t) => Number(sat.slots[t] || 0);
  const open = TIME_SLOTS.reduce((n, t) => n + Math.max(0, cap(t) - list.filter((b) => b.time === t).length), 0);
  const count = (pick) => new Set(list.map(pick).filter(Boolean)).size;
  const students = count(studentKey);
  const families = count((b) => (b.parentEmail || "").toLowerCase());
  $("admin-stats").innerHTML = [
    [students, students === 1 ? "student" : "students"],
    [families, families === 1 ? "family" : "families"],
    [list.length, list.length === 1 ? "half hour booked" : "half hours booked"],
    sat.closed ? ["Closed", "to new bookings"] : [open, open === 1 ? "spot still open" : "spots still open"],
  ].map(([n, label]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join("");

  const times = [...TIME_SLOTS, ...new Set(list.map((b) => b.time).filter((t) => !TIME_SLOTS.includes(t)))];
  $("admin-roster").innerHTML = times.map((t) => {
    const here = list.filter((b) => b.time === t);
    const total = Math.max(cap(t), here.length);
    const people = here.map((b) => `<li>
        <div><strong>${esc(b.studentName || "Student")}</strong><p>${esc(aboutBooking(b))}</p></div>
        <div class="board-parent"><span>${esc(b.parentName || "Parent")}</span><p>${b.parentEmail ? `<a href="mailto:${esc(b.parentEmail)}">${esc(b.parentEmail)}</a>` : ""}${b.parentPhone ? ` <a href="tel:${esc(b.parentPhone.replace(/[^+\d]/g, ""))}">${esc(b.parentPhone)}</a>` : ""}</p></div>
        <button class="link-danger" type="button" data-del="${esc(b.id)}" aria-label="Remove ${esc(b.studentName || "student")} at ${esc(blockLabel(t))}">Remove</button>
      </li>`).join("");
    const pips = Array.from({ length: Math.min(total, 12) }, (_, i) => `<i${i < here.length ? ' class="on"' : ""}></i>`).join("");
    return `<div class="board-row">
      <div class="board-time"><b>${esc(blockLabel(t) || "No time")}</b><span class="board-pips" role="img" aria-label="${here.length} of ${cap(t)} booked">${pips}</span></div>
      ${here.length ? `<ul>${people}</ul>` : `<p class="board-open">${sat.closed ? "Closed" : "No one yet"}</p>`}
    </div>`;
  }).join("");
  $("admin-roster").querySelectorAll("[data-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    const gone = list.find((b) => b.id === btn.dataset.del);
    await dbDeleteBookingDoc(btn.dataset.del);
    if (gone?.parentEmail) {
      await recordCancelledEmail({
        parentEmail: gone.parentEmail,
        parentName: gone.parentName || "Parent",
        studentName: gone.studentName || "",
        grade: gone.grade || "",
        date: gone.date || date,
        time: gone.time || "",
        cancelledBy: "admin"
      });
    }
    await syncWaitlistTagForEmail(gone?.parentEmail);
    await Promise.all([loadAdminRoster(), loadMyBookings(), loadAdminMailingList()]);
    setMsg("roster-status", `Removed ${gone?.studentName || "the booking"} from ${blockLabel(gone?.time)}. Email added to Cancelled list.`);
  }, removing("roster-status")));
}
$("admin-date-select").onchange = () => {
  setMsg("roster-status", "");
  loadAdminDayFormForDate($("admin-date-select").value);
  loadAdminRoster();
};

$("signin-sheet-btn").onclick = async () => {
  const btn = $("signin-sheet-btn");
  const label = btn.querySelector("span");
  const date = $("admin-date-select").value;
  btn.disabled = true;
  label.textContent = "Making the PDF…";
  try {
    const list = (await getActiveTutoringBookingsForDate(date)).sort(byTime); // the latest bookings, not what was on screen
    const students = new Map();
    list.forEach((b) => {
      const s = students.get(studentKey(b)) || {
        childName: b.studentName || "Student", grade: b.grade || "–", subject: b.subject || "STEM+", topic: b.topic || b.note || "",
        parentName: b.parentName || "", parentPhone: b.parentPhone || "", firstTime: b.firstTime, photoOk: b.photoOk, slots: [],
      };
      if (TIME_SLOTS.includes(b.time)) s.slots.push(to24h(b.time));
      students.set(studentKey(b), s);
    });
    const { buildSignInSheet } = await import("./_signin-sheet.js");
    const sat = allSaturdays.find((s) => s.date === date);
    const bytes = await buildSignInSheet({
      dateLabel: longDate(date),
      location: formatLocationLine(sat?.location || "").split("·")[0].trim(),
      roster: [...students.values()],
    });
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `spark-sign-in-${date}.pdf`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setMsg("roster-status", `Sign-in sheet for ${longDate(date)} downloaded.`);
  } catch {
    setMsg("roster-status", "The sign-in sheet couldn’t be made. Please try again.", true);
  } finally {
    btn.disabled = false;
    label.textContent = "Download sign-in sheet";
  }
};

// ---------- ADMIN: Unified Mailing List (All, Signed Up, Waitlist, Cancelled) ----------
function setEmailFilter(filter) {
  activeEmailFilter = filter;
  const map = { all: "email-tab-all", signed_up: "email-tab-signed", waitlist: "email-tab-waitlist", cancelled: "email-tab-cancelled" };
  Object.entries(map).forEach(([key, id]) => {
    const active = key === filter;
    $(id)?.classList.toggle("active", active);
    $(id)?.setAttribute("aria-selected", String(active));
  });
  renderAdminMailingList();
}
$("email-tab-all").onclick = () => setEmailFilter("all");
$("email-tab-signed").onclick = () => setEmailFilter("signed_up");
$("email-tab-waitlist").onclick = () => setEmailFilter("waitlist");
$("email-tab-cancelled").onclick = () => setEmailFilter("cancelled");

async function loadAdminMailingList() {
  try {
    const allBookings = await dbGetAllBookings();
    const today = toYMD(new Date());
    const contacts = new Map();
    const statusSyncPromises = [];

    // Pass 1: active tutoring & workshop bookings -> automatically tagged "Signed Up"
    allBookings.forEach((b) => {
      if (b.type === "mailing_list" || b.type === "sat_request") return;
      if (b.status === "cancelled") return;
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
        entry.details.push(`${formatDateLabel(thisSaturdayYMD())} · ${b.time}`);
      } else {
        entry.details.push(`${formatDateLabel(b.date)} · ${b.time}`);
      }
      contacts.set(email, entry);
    });

    // Pass 2: waitlist / cancelled mailing_list docs -> "Cancelled" or "Waitlist" unless they have an active booking
    allBookings.forEach((w) => {
      if (w.type !== "mailing_list") return;
      const email = (w.parentEmail || "").trim().toLowerCase();
      if (!email) return;

      const existing = contacts.get(email);
      if (existing) {
        existing.waitlistDocIds.push(w.id);
        if (existing.status === "signed_up" && w.status !== "signed_up") {
          statusSyncPromises.push(dbUpdateBookingDoc(w.id, { status: "signed_up" }).catch(() => {}));
        } else if (existing.status === "waitlist" && w.status === "cancelled") {
          existing.status = "cancelled";
          if (w.cancelledDate) existing.details.unshift(`Cancelled ${formatDateLabel(w.cancelledDate)}`);
        }
      } else {
        const isCancelled = w.status === "cancelled";
        const detail = isCancelled
          ? (w.cancelledDate
            ? `Cancelled ${formatDateLabel(w.cancelledDate)}${w.cancelledTime ? ` · ${w.cancelledTime}` : ""}${w.cancelledBy === "admin" ? " (by admin)" : ""}`
            : "Booking cancelled")
          : (w.requestedDate ? `Waitlisted for ${formatDateLabel(w.requestedDate)}` : "Added to waitlist");
        const entry = {
          email,
          parentName: w.parentName || "Parent",
          status: isCancelled ? "cancelled" : "waitlist",
          students: new Set(w.studentName ? [`${w.studentName}${w.grade ? ` (Gr. ${w.grade})` : ""}`] : []),
          details: [detail],
          waitlistDocIds: [w.id]
        };
        contacts.set(email, entry);
        const desired = isCancelled ? "cancelled" : "waitlist";
        if (w.status !== desired) {
          statusSyncPromises.push(dbUpdateBookingDoc(w.id, { status: desired }).catch(() => {}));
        }
      }
    });

    if (statusSyncPromises.length) Promise.all(statusSyncPromises);

    const statusOrder = { signed_up: 0, waitlist: 1, cancelled: 2 };
    latestMailingList = Array.from(contacts.values()).sort((a, b) => {
      if (a.status !== b.status) return (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
      return a.email.localeCompare(b.email);
    });

    const signedCount = latestMailingList.filter((c) => c.status === "signed_up").length;
    const waitlistCount = latestMailingList.filter((c) => c.status === "waitlist").length;
    const cancelledCount = latestMailingList.filter((c) => c.status === "cancelled").length;
    $("email-count-all").textContent = `(${latestMailingList.length})`;
    $("email-count-signed").textContent = `(${signedCount})`;
    $("email-count-waitlist").textContent = `(${waitlistCount})`;
    if ($("email-count-cancelled")) $("email-count-cancelled").textContent = `(${cancelledCount})`;
    const tabBadge = $("admin-emails-count");
    if (tabBadge) {
      tabBadge.textContent = String(latestMailingList.length);
      tabBadge.classList.toggle("hidden", latestMailingList.length === 0);
    }

    renderAdminMailingList();
  } catch {
    $("admin-waitlist").innerHTML = emptyNote("The mailing list didn’t load. Refresh the page to try again.");
  }
}

function getFilteredMailingList() {
  if (activeEmailFilter === "signed_up") return latestMailingList.filter((c) => c.status === "signed_up");
  if (activeEmailFilter === "waitlist") return latestMailingList.filter((c) => c.status === "waitlist");
  if (activeEmailFilter === "cancelled") return latestMailingList.filter((c) => c.status === "cancelled");
  return latestMailingList;
}

function renderAdminMailingList() {
  const container = $("admin-waitlist");
  const list = getFilteredMailingList();
  const copyLabels = {
    all: "Copy all emails",
    signed_up: "Copy signed-up emails",
    waitlist: "Copy waitlist emails",
    cancelled: "Copy cancelled emails"
  };
  $("copy-waitlist-btn").textContent = copyLabels[activeEmailFilter] || "Copy Emails";

  if (!list.length) {
    const emptyMsg = activeEmailFilter === "signed_up"
      ? "No signed-up families yet."
      : activeEmailFilter === "waitlist"
        ? "No families currently on the waitlist."
        : activeEmailFilter === "cancelled"
          ? "No cancelled bookings yet."
          : "No emails in the mailing list yet.";
    container.innerHTML = emptyNote(emptyMsg);
    return;
  }
  container.innerHTML = `<ul class="dash-list">${list.map((c) => listRow({
    lead: avatar(c.parentName),
    title: c.parentName,
    tag: c.status === "signed_up"
      ? `<span class="tag-signed-up">Signed up</span>`
      : c.status === "cancelled"
        ? `<span class="tag-cancelled">Cancelled</span>`
        : `<span class="tag-waitlist">Waitlist</span>`,
    lines: [c.email, [...c.students, ...c.details.slice(0, 2)].join(" · ") + (c.details.length > 2 ? ` and ${c.details.length - 2} more` : "")],
    actions: (c.status === "waitlist" || c.status === "cancelled") && c.waitlistDocIds.length
      ? `<button class="link-danger" type="button" data-wl-del="${esc(c.waitlistDocIds.join(","))}" aria-label="Remove ${esc(c.parentName)}">Remove</button>` : "",
  })).join("")}</ul>`;
  container.querySelectorAll("[data-wl-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    await Promise.all(btn.dataset.wlDel.split(",").filter(Boolean).map((id) => dbDeleteBookingDoc(id)));
    await loadAdminMailingList();
  }, removing("admin-waitlist-status")));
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

// ---------- ADMIN: Team Management (Executives & Tutors with Photos, Edit & Delete All) ----------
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

function resetTeamForm() {
  $("admin-team-form").reset();
  if ($("tm-edit-id")) $("tm-edit-id").value = "";
  pendingTeamPhotoData = "";
  updateTeamPhotoPreview("", "");
  if ($("h-teamadd")) $("h-teamadd").textContent = "Add a person";
  if ($("tm-form-sub")) $("tm-form-sub").textContent = "A photo helps families recognize them.";
  if ($("tm-submit-btn")) $("tm-submit-btn").textContent = "Add Team Member";
  $("tm-cancel-edit-btn")?.classList.add("hidden");
}

function startEditTeamMember(member) {
  if (!member) return;
  if ($("tm-edit-id")) $("tm-edit-id").value = member.id;
  $("tm-group").value = member.group === "executive" ? "executive" : "tutor";
  $("tm-name").value = member.name || "";
  $("tm-role").value = member.role || "";
  $("tm-bio").value = member.bio || "";
  pendingTeamPhotoData = "";
  $("tm-photo-file").value = "";
  const photo = member.photoDataUrl || "";
  $("tm-photo-url").value = photo.startsWith("data:") ? "" : photo;
  if (photo.startsWith("data:")) pendingTeamPhotoData = photo;
  updateTeamPhotoPreview(photo, photo ? "Current photo (upload a new one to replace)" : "");
  if ($("h-teamadd")) $("h-teamadd").textContent = `Edit ${member.name}`;
  if ($("tm-form-sub")) $("tm-form-sub").textContent = "Update their details or photo and save.";
  if ($("tm-submit-btn")) $("tm-submit-btn").textContent = "Save Changes";
  $("tm-cancel-edit-btn")?.classList.remove("hidden");
  $("admin-team-add")?.scrollIntoView({ behavior: "smooth", block: "start" });
  $("tm-name")?.focus({ preventScroll: true });
}

if ($("tm-cancel-edit-btn")) {
  $("tm-cancel-edit-btn").onclick = () => {
    resetTeamForm();
    setMsg("admin-team-status", "");
  };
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
  if (pendingTeamPhotoData && !pendingTeamPhotoData.startsWith("data:")) pendingTeamPhotoData = "";
  const url = $("tm-photo-url").value.trim();
  if (url) pendingTeamPhotoData = "";
  updateTeamPhotoPreview(url, url ? "Using photo URL" : "");
};

$("admin-team-form").onsubmit = async (e) => {
  e.preventDefault();
  const editId = ($("tm-edit-id")?.value || "").trim();
  const group = $("tm-group").value === "executive" ? "executive" : "tutor";
  const name = $("tm-name").value.trim();
  const role = $("tm-role").value.trim();
  const bio = $("tm-bio").value.trim();
  const photoUrl = pendingTeamPhotoData || $("tm-photo-url").value.trim();

  if (!name || !role) return;

  const isEditing = Boolean(editId);
  const builtinBase = BUILTIN_TEAM.find((b) => b.id === editId);
  const existing = allTeamMembers.find((m) => m.id === editId);
  const id = isEditing ? editId : `team_${Date.now()}`;
  const member = {
    ...(existing || {}),
    ...(builtinBase ? { builtinId: builtinBase.builtinId, order: builtinBase.order } : {}),
    id,
    type: "team_member",
    group,
    name,
    role,
    bio,
    photoDataUrl: photoUrl,
    deleted: false,
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  try {
    const prevList = allTeamMembers;
    allTeamMembers = [member, ...allTeamMembers.filter((m) => m.id !== id)];
    const savedLocal = writeLS(STORAGE_KEYS.customTeam, allTeamMembers);
    if (!savedLocal) {
      allTeamMembers = prevList;
      throw new Error("Browser storage is full — try a smaller photo or remove older photos.");
    }
    if (!previewMode && db) {
      await dbSetSessionDoc(id, member, false);
    }
    resetTeamForm();
    setMsg(
      "admin-team-status",
      isEditing
        ? `Updated ${name}! Changes are live on the Team page.`
        : `Added ${name} as ${group === "executive" ? "an Executive" : "a Tutor"}! View them live on the Team page.`
    );
    renderAdminTeamList();
  } catch (err) {
    setMsg("admin-team-status", "Could not save team member: " + err.message, true);
  }
};

function renderAdminTeamList() {
  const resolved = resolveTeamList(allTeamMembers);
  const countEl = $("admin-team-count");
  if (countEl) {
    countEl.textContent = String(resolved.length);
    countEl.classList.toggle("hidden", resolved.length === 0);
  }
  const container = $("admin-team-list");
  if (!resolved.length) {
    container.innerHTML = emptyNote("No team members currently listed. Add someone below.");
    return;
  }
  const sorted = [...resolved].sort((a, b) => {
    if (a.group !== b.group) return a.group === "executive" ? -1 : 1;
    if ((a.order || 999) !== (b.order || 999)) return (a.order || 999) - (b.order || 999);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  container.innerHTML = `<ul class="dash-list">${sorted.map((m) => listRow({
    lead: avatar(m.name, m.photoDataUrl),
    title: m.name,
    tag: `<span class="badge-soft">${m.group === "executive" ? "Executive" : "Tutor"}</span>`,
    lines: [m.role, m.bio],
    actions: `<div class="inline-actions"><button class="btn btn-outline btn-sm" type="button" data-team-edit="${esc(m.id)}">Edit</button><button class="link-danger" type="button" data-team-del="${esc(m.id)}" aria-label="Remove ${esc(m.name)}">Remove</button></div>`,
  })).join("")}</ul>`;

  container.querySelectorAll("[data-team-edit]").forEach((btn) => {
    btn.onclick = () => {
      const m = resolved.find((item) => item.id === btn.dataset.teamEdit);
      startEditTeamMember(m);
    };
  });

  container.querySelectorAll("[data-team-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    const id = btn.dataset.teamDel;
    const builtinBase = BUILTIN_TEAM.find((b) => b.id === id);
    if (builtinBase) {
      // Mark built-in board member as deleted so /team hides them too
      const tombstone = {
        id: builtinBase.id,
        builtinId: builtinBase.builtinId,
        type: "team_member",
        deleted: true,
        updatedAt: Date.now()
      };
      if (!previewMode && db) await dbSetSessionDoc(id, tombstone, false);
      allTeamMembers = [tombstone, ...allTeamMembers.filter((m) => m.id !== id)];
    } else {
      if (!previewMode && db) await dbDeleteSessionDoc(id);
      allTeamMembers = allTeamMembers.filter((m) => m.id !== id);
    }
    writeLS(STORAGE_KEYS.customTeam, allTeamMembers);
    if ($("tm-edit-id")?.value === id) resetTeamForm();
    setMsg("admin-team-status", "Removed from the Team page.");
    renderAdminTeamList();
  }, removing("admin-team-status")));
}

// ---------- ADMIN: Gallery Photos Management (Optional Description + EXIF / Manual Date Taken) ----------
// Zero-dependency JPEG EXIF DateTimeOriginal / DateTime parser -> returns "YYYY-MM-DD" or ""
async function extractPhotoDateFromFile(file) {
  if (!file) return "";
  try {
    const buf = await file.slice(0, 131072).arrayBuffer();
    const view = new DataView(buf);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xFFD8) return "";
    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xFFE1) {
        const len = view.getUint16(offset, false);
        if (offset + 8 > view.byteLength) return "";
        // Check "Exif\0\0"
        if (view.getUint32(offset + 2, false) !== 0x45786966) {
          offset += len;
          continue;
        }
        const tiffStart = offset + 8;
        const little = view.getUint16(tiffStart, false) === 0x4949;
        const firstIfdOffset = view.getUint32(tiffStart + 4, little);
        const readAscii = (pos, count) => {
          if (pos < 0 || pos + count > view.byteLength) return "";
          let out = "";
          for (let i = 0; i < count; i++) {
            const ch = view.getUint8(pos + i);
            if (!ch) break;
            out += String.fromCharCode(ch);
          }
          return out.trim();
        };
        const parseExifDate = (str) => {
          const m = str.match(/^(\d{4}):(\d{2}):(\d{2})/);
          if (!m || m[1] === "0000") return "";
          return `${m[1]}-${m[2]}-${m[3]}`;
        };
        const scanIfd = (ifdPos) => {
          if (ifdPos < 0 || ifdPos + 2 > view.byteLength) return {};
          const entries = view.getUint16(ifdPos, little);
          const found = {};
          for (let i = 0; i < entries; i++) {
            const ePos = ifdPos + 2 + i * 12;
            if (ePos + 12 > view.byteLength) break;
            const tag = view.getUint16(ePos, little);
            const count = view.getUint32(ePos + 4, little);
            const valOffset = view.getUint32(ePos + 8, little);
            if (tag === 0x8769) found.exifIfd = tiffStart + valOffset;
            if (tag === 0x9003 || tag === 0x9004 || tag === 0x0132) {
              const strPos = count > 4 ? tiffStart + valOffset : ePos + 8;
              const ymd = parseExifDate(readAscii(strPos, Math.min(count, 24)));
              if (ymd) found[tag] = ymd;
            }
          }
          return found;
        };
        const ifd0 = scanIfd(tiffStart + firstIfdOffset);
        const exif = ifd0.exifIfd ? scanIfd(ifd0.exifIfd) : {};
        return exif[0x9003] || exif[0x9004] || ifd0[0x0132] || "";
      } else if ((marker & 0xFF00) !== 0xFF00) {
        break;
      } else {
        const len = view.getUint16(offset, false);
        if (len < 2) break;
        offset += len;
      }
    }
  } catch { /* ignore non-JPEG / malformed EXIF */ }
  return "";
}

function formatPhotoDate(ymd) {
  const dt = parseYMD(ymd);
  if (!dt) return "";
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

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

function resetPhotoForm() {
  $("admin-photo-form").reset();
  if ($("ph-edit-id")) $("ph-edit-id").value = "";
  pendingGalleryPhotoData = "";
  updateGalleryPhotoPreview("", "");
  if ($("ph-date-hint")) $("ph-date-hint").textContent = "";
  if ($("h-photoadd")) $("h-photoadd").textContent = "Add a photo";
  if ($("ph-form-sub")) $("ph-form-sub").textContent = "Choose a file or paste a link. Description and date taken are optional.";
  if ($("ph-submit-btn")) $("ph-submit-btn").textContent = "Add Photo to Gallery";
  $("ph-cancel-edit-btn")?.classList.add("hidden");
}

function startEditPhoto(photo) {
  if (!photo) return;
  if ($("ph-edit-id")) $("ph-edit-id").value = photo.id;
  $("ph-caption").value = photo.description || photo.caption || "";
  if ($("ph-date")) $("ph-date").value = photo.dateTaken || "";
  if ($("ph-date-hint")) $("ph-date-hint").textContent = photo.dateTaken ? "Edit or clear the date if needed (optional)." : "Enter a date taken if you’d like (optional).";
  pendingGalleryPhotoData = "";
  $("ph-file").value = "";
  const src = photo.photoDataUrl || "";
  $("ph-url").value = src.startsWith("data:") ? "" : src;
  if (src.startsWith("data:")) pendingGalleryPhotoData = src;
  updateGalleryPhotoPreview(src, "Current photo (upload a new one to replace)");
  if ($("h-photoadd")) $("h-photoadd").textContent = "Edit photo";
  if ($("ph-form-sub")) $("ph-form-sub").textContent = "Update the description, date taken, or image.";
  if ($("ph-submit-btn")) $("ph-submit-btn").textContent = "Save Changes";
  $("ph-cancel-edit-btn")?.classList.remove("hidden");
  $("admin-photo-add")?.scrollIntoView({ behavior: "smooth", block: "start" });
  $("ph-caption")?.focus({ preventScroll: true });
}

if ($("ph-cancel-edit-btn")) {
  $("ph-cancel-edit-btn").onclick = () => {
    resetPhotoForm();
    setMsg("admin-photo-status", "");
  };
}

$("ph-file").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) {
    pendingGalleryPhotoData = "";
    updateGalleryPhotoPreview($("ph-url").value.trim(), "Using photo URL");
    if ($("ph-date-hint")) $("ph-date-hint").textContent = "";
    return;
  }
  try {
    setMsg("admin-photo-status", "Processing photo...");
    const [compressed, detectedDate] = await Promise.all([
      compressImageFile(file, 1100, 0.78),
      extractPhotoDateFromFile(file)
    ]);
    pendingGalleryPhotoData = compressed.dataUrl;
    updateGalleryPhotoPreview(compressed.dataUrl, `${file.name} (${compressed.width}×${compressed.height})`);
    if ($("ph-date")) {
      if (detectedDate) {
        $("ph-date").value = detectedDate;
        if ($("ph-date-hint")) $("ph-date-hint").textContent = `Detected date taken from photo: ${formatPhotoDate(detectedDate)} (optional — edit or clear anytime).`;
      } else {
        if (!$("ph-date").value && $("ph-date-hint")) {
          $("ph-date-hint").textContent = "Couldn’t detect the date taken from this file — enter one manually if you’d like (optional).";
        }
      }
    }
    setMsg("admin-photo-status", "");
  } catch (err) {
    pendingGalleryPhotoData = "";
    setMsg("admin-photo-status", err.message, true);
  }
};

$("ph-url").oninput = () => {
  if (pendingGalleryPhotoData && !pendingGalleryPhotoData.startsWith("data:")) pendingGalleryPhotoData = "";
  const url = $("ph-url").value.trim();
  if (url) pendingGalleryPhotoData = "";
  updateGalleryPhotoPreview(url, url ? "Using photo URL" : "");
};

$("admin-photo-form").onsubmit = async (e) => {
  e.preventDefault();
  const editId = ($("ph-edit-id")?.value || "").trim();
  const description = $("ph-caption").value.trim();
  const dateTaken = ($("ph-date")?.value || "").trim();
  const photoUrl = pendingGalleryPhotoData || $("ph-url").value.trim();
  if (!photoUrl) {
    setMsg("admin-photo-status", "Please upload a photo or enter a photo URL first.", true);
    return;
  }

  const isEditing = Boolean(editId);
  const existing = allGalleryPhotos.find((p) => p.id === editId);
  const id = isEditing ? editId : `photo_${Date.now()}`;
  const photo = {
    ...(existing || {}),
    id,
    type: "gallery_photo",
    caption: description,
    description,
    dateTaken,
    photoDataUrl: photoUrl,
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  try {
    const prevList = allGalleryPhotos;
    allGalleryPhotos = [photo, ...allGalleryPhotos.filter((p) => p.id !== id)];
    const savedLocal = writeLS(STORAGE_KEYS.customPhotos, allGalleryPhotos);
    if (!savedLocal) {
      allGalleryPhotos = prevList;
      throw new Error("Browser storage is full — try a smaller photo or remove an older photo.");
    }
    if (!previewMode && db) {
      await dbSetSessionDoc(id, photo, false);
    }
    resetPhotoForm();
    setMsg("admin-photo-status", isEditing ? "Photo updated! View it live on the Photos page." : "Photo added! View it live on the Photos page.");
    renderAdminPhotosList();
  } catch (err) {
    setMsg("admin-photo-status", "Could not save photo: " + err.message, true);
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
    container.innerHTML = emptyNote("No photos added yet.");
    return;
  }
  container.innerHTML = `
    <div class="admin-photo-grid">
      ${allGalleryPhotos.map((p) => {
        const desc = p.description || p.caption || "";
        const dateStr = formatPhotoDate(p.dateTaken);
        return `
        <div class="admin-photo-tile">
          <img src="${esc(p.photoDataUrl)}" alt="${esc(desc || "Spark Tutoring photo")}">
          <div class="admin-photo-tile-foot">
            <div>
              ${desc ? `<p>${esc(desc)}</p>` : `<p style="color:var(--muted);font-style:italic;">No description</p>`}
              ${dateStr ? `<span class="photo-date-tag">${esc(dateStr)}</span>` : ""}
            </div>
            <div class="inline-actions">
              <button class="btn btn-outline btn-sm" type="button" data-photo-edit="${esc(p.id)}">Edit</button>
              <button class="link-danger" type="button" data-photo-del="${esc(p.id)}" aria-label="Remove photo">Remove</button>
            </div>
          </div>
        </div>
      `;
      }).join("")}
    </div>
  `;
  container.querySelectorAll("[data-photo-edit]").forEach((btn) => {
    btn.onclick = () => {
      const p = allGalleryPhotos.find((item) => item.id === btn.dataset.photoEdit);
      startEditPhoto(p);
    };
  });
  container.querySelectorAll("[data-photo-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    const id = btn.dataset.photoDel;
    if (!previewMode && db) await dbDeleteSessionDoc(id);
    allGalleryPhotos = allGalleryPhotos.filter((p) => p.id !== id);
    writeLS(STORAGE_KEYS.customPhotos, allGalleryPhotos);
    if ($("ph-edit-id")?.value === id) resetPhotoForm();
    setMsg("admin-photo-status", "Photo removed from the gallery.");
    renderAdminPhotosList();
  }, removing("admin-photo-status")));
}

// ---------- ADMIN: Session Log, Tutor Hours (30 min / 1 hr), Totals, Leaderboard & CSV ----------
let logDraftAttendance = new Map(); // normalizedName -> { name, hours: 0.5 | 1, present: boolean, role: string, photo: string }
let logExtraTutors = []; // extra names added in current form session

function fmtHours(h) {
  const n = Math.round((Number(h) || 0) * 100) / 100;
  if (n === 0.5) return "30 min";
  if (n === 1) return "1 hr";
  return `${n % 1 === 0 ? n.toFixed(0) : n.toFixed(1)} hrs`;
}

function fmtHoursShort(h) {
  return Number(h) === 0.5 ? "30 min" : "1 hr";
}

function getKnownTutorRoster() {
  const byKey = new Map();
  // 1. All active Team members (tutors + executives)
  resolveTeamList(allTeamMembers).forEach((m) => {
    const key = (m.name || "").trim().toLowerCase();
    if (!key) return;
    byKey.set(key, {
      key,
      name: m.name.trim(),
      role: m.group === "executive" ? "Executive" : "Tutor",
      photo: m.photoDataUrl || ""
    });
  });
  // 2. Any tutor names from past session logs
  allSessionLogs.forEach((log) => {
    (log.tutors || []).forEach((t) => {
      const name = (t.name || "").trim();
      const key = name.toLowerCase();
      if (!key || byKey.has(key)) return;
      byKey.set(key, { key, name, role: "Guest tutor", photo: "" });
    });
  });
  // 3. Any extra tutor added during current form entry
  logExtraTutors.forEach((name) => {
    const clean = name.trim();
    const key = clean.toLowerCase();
    if (!key || byKey.has(key)) return;
    byKey.set(key, { key, name: clean, role: "Added", photo: "" });
  });
  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function renderLogTutorPicker() {
  const wrap = $("log-tutor-picker");
  if (!wrap) return;
  const roster = getKnownTutorRoster();
  if (!roster.length) {
    wrap.innerHTML = `<p style="color:var(--muted);margin:0;">Add tutors below to start logging hours.</p>`;
    return;
  }
  wrap.innerHTML = roster.map((t) => {
    const state = logDraftAttendance.get(t.key) || { name: t.name, present: false, hours: 1 };
    const checked = Boolean(state.present);
    const hrs = Number(state.hours) === 0.5 ? 0.5 : 1;
    return `
      <div class="log-tutor-row${checked ? " is-checked" : ""}" data-tutor-key="${esc(t.key)}" data-tutor-name="${esc(t.name)}">
        <label class="log-tutor-check">
          <input type="checkbox" data-tutor-toggle="${esc(t.key)}" ${checked ? "checked" : ""}>
          <span><strong>${esc(t.name)}</strong><small>${esc(t.role)}</small></span>
        </label>
        <div class="log-dur-group" role="group" aria-label="Time for ${esc(t.name)}">
          <button type="button" class="log-dur-btn${checked && hrs === 0.5 ? " is-active" : ""}" data-tutor-dur="0.5" data-for="${esc(t.key)}">30 min</button>
          <button type="button" class="log-dur-btn${checked && hrs === 1 ? " is-active" : ""}" data-tutor-dur="1" data-for="${esc(t.key)}">1 hr</button>
        </div>
      </div>
    `;
  }).join("");

  wrap.querySelectorAll("[data-tutor-toggle]").forEach((cb) => {
    cb.onchange = () => {
      const key = cb.dataset.tutorToggle;
      const row = cb.closest(".log-tutor-row");
      const name = row?.dataset.tutorName || key;
      const prev = logDraftAttendance.get(key) || { name, present: false, hours: 1 };
      logDraftAttendance.set(key, { name, present: cb.checked, hours: prev.hours || 1 });
      renderLogTutorPicker();
    };
  });

  wrap.querySelectorAll("[data-tutor-dur]").forEach((btn) => {
    btn.onclick = () => {
      const key = btn.dataset.for;
      const hours = Number(btn.dataset.tutorDur) === 0.5 ? 0.5 : 1;
      const row = btn.closest(".log-tutor-row");
      const name = row?.dataset.tutorName || key;
      logDraftAttendance.set(key, { name, present: true, hours });
      renderLogTutorPicker();
    };
  });
}

async function prefillSessionLogFromSelected(showNotice = false) {
  const date = $("admin-date-select")?.value || thisSaturdayYMD();
  const sat = allSaturdays.find((s) => s.date === date);
  if ($("log-date")) $("log-date").value = date || toYMD(new Date());
  if ($("log-location")) {
    $("log-location").value = formatLocationLine(sat?.location || "").split("·")[0].trim();
  }
  if (date && $("log-students")) {
    try {
      const list = await getActiveTutoringBookingsForDate(date);
      const uniqueStudents = new Set(list.map(studentKey).filter(Boolean)).size;
      $("log-students").value = String(uniqueStudents);
    } catch {
      $("log-students").value = "0";
    }
  }
  if (showNotice) {
    setMsg("admin-log-status", `Pre-filled date, location, and student count from ${formatDateLabel(date)}.`);
  }
}

function resetSessionLogForm({ prefill = true } = {}) {
  $("admin-log-form")?.reset();
  if ($("log-edit-id")) $("log-edit-id").value = "";
  logDraftAttendance = new Map();
  logExtraTutors = [];
  if ($("h-logadd")) $("h-logadd").textContent = "Log a session";
  if ($("log-form-sub")) $("log-form-sub").textContent = "Check off the tutors who came and choose 30 min or 1 hr for each tutor.";
  if ($("log-submit-btn")) $("log-submit-btn").textContent = "Submit Session";
  $("log-cancel-edit-btn")?.classList.add("hidden");
  renderLogTutorPicker();
  if (prefill) prefillSessionLogFromSelected(false);
}

function startEditSessionLog(log) {
  if (!log) return;
  if ($("log-edit-id")) $("log-edit-id").value = log.id;
  if ($("log-date")) $("log-date").value = log.date || "";
  if ($("log-students")) $("log-students").value = String(Number(log.studentsCount) || 0);
  if ($("log-location")) $("log-location").value = log.location || "";
  if ($("log-notes")) $("log-notes").value = log.notes || "";
  logDraftAttendance = new Map();
  logExtraTutors = [];
  (log.tutors || []).forEach((t) => {
    const name = (t.name || "").trim();
    const key = name.toLowerCase();
    if (!key) return;
    logDraftAttendance.set(key, { name, present: true, hours: Number(t.hours) === 0.5 ? 0.5 : 1 });
  });
  renderLogTutorPicker();
  if ($("h-logadd")) $("h-logadd").textContent = `Edit session (${formatDateLabel(log.date)})`;
  if ($("log-form-sub")) $("log-form-sub").textContent = "Update tutor attendance, hours, student count, or notes.";
  if ($("log-submit-btn")) $("log-submit-btn").textContent = "Save Session";
  $("log-cancel-edit-btn")?.classList.remove("hidden");
  $("admin-log-add")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

if ($("log-prefill-btn")) {
  $("log-prefill-btn").onclick = () => prefillSessionLogFromSelected(true);
}

if ($("log-cancel-edit-btn")) {
  $("log-cancel-edit-btn").onclick = () => {
    resetSessionLogForm({ prefill: true });
    setMsg("admin-log-status", "");
  };
}

if ($("log-extra-add-btn")) {
  $("log-extra-add-btn").onclick = () => {
    const name = ($("log-extra-name")?.value || "").trim();
    if (!name) return;
    const hours = Number($("log-extra-hours")?.value) === 0.5 ? 0.5 : 1;
    const key = name.toLowerCase();
    if (!logExtraTutors.some((n) => n.toLowerCase() === key)) {
      logExtraTutors.push(name);
    }
    logDraftAttendance.set(key, { name, present: true, hours });
    $("log-extra-name").value = "";
    renderLogTutorPicker();
  };
}

if ($("admin-log-form")) {
  $("admin-log-form").onsubmit = async (e) => {
    e.preventDefault();
    const editId = ($("log-edit-id")?.value || "").trim();
    const date = ($("log-date")?.value || "").trim();
    const studentsCount = Math.max(0, parseInt($("log-students")?.value || "0", 10) || 0);
    const location = ($("log-location")?.value || "").trim();
    const notes = ($("log-notes")?.value || "").trim();
    const tutors = Array.from(logDraftAttendance.values())
      .filter((t) => t.present && t.name)
      .map((t) => ({ name: t.name.trim(), hours: Number(t.hours) === 0.5 ? 0.5 : 1 }))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (!date) {
      setMsg("admin-log-status", "Please choose a session date.", true);
      return;
    }
    if (!tutors.length) {
      setMsg("admin-log-status", "Please check off at least one tutor who came to this session.", true);
      return;
    }

    const totalHours = tutors.reduce((sum, t) => sum + t.hours, 0);
    const isEditing = Boolean(editId);
    const existing = allSessionLogs.find((l) => l.id === editId);
    const id = isEditing ? editId : `log_${Date.now()}`;
    const entry = {
      ...(existing || {}),
      id,
      type: "session_log",
      date,
      location,
      studentsCount,
      tutors,
      totalHours,
      notes,
      loggedBy: userProfile?.name || currentUser?.email || "Admin",
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now()
    };

    try {
      const prev = allSessionLogs;
      allSessionLogs = [entry, ...allSessionLogs.filter((l) => l.id !== id)];
      if (!writeLS(STORAGE_KEYS.sessionLogs, allSessionLogs)) {
        allSessionLogs = prev;
        throw new Error("Could not save to browser storage.");
      }
      if (!previewMode && db) {
        await dbSetSessionDoc(id, entry, false);
      }
      resetSessionLogForm({ prefill: false });
      setMsg(
        "admin-log-status",
        isEditing
          ? `Updated session for ${formatDateLabel(date)} (${fmtHours(totalHours)} across ${tutors.length} tutor${tutors.length === 1 ? "" : "s"}).`
          : `Logged ${formatDateLabel(date)} — ${fmtHours(totalHours)} across ${tutors.length} tutor${tutors.length === 1 ? "" : "s"}!`
      );
      renderAdminSessionLogs();
    } catch (err) {
      setMsg("admin-log-status", "Could not save session log: " + err.message, true);
    }
  };
}

function computeTutorTotals(logs) {
  const byTutor = new Map();
  const teamByKey = new Map();
  resolveTeamList(allTeamMembers).forEach((m) => {
    const k = (m.name || "").trim().toLowerCase();
    if (k) teamByKey.set(k, m);
  });

  logs.forEach((log) => {
    (log.tutors || []).forEach((t) => {
      const name = (t.name || "").trim();
      const key = name.toLowerCase();
      if (!key) return;
      const hrs = Number(t.hours) === 0.5 ? 0.5 : 1;
      const cur = byTutor.get(key) || {
        key,
        name: teamByKey.get(key)?.name || name,
        photo: teamByKey.get(key)?.photoDataUrl || "",
        totalHours: 0,
        sessions: 0,
        fullHoursCount: 0,
        halfHoursCount: 0,
        lastDate: ""
      };
      cur.totalHours = Math.round((cur.totalHours + hrs) * 100) / 100;
      cur.sessions += 1;
      if (hrs === 0.5) cur.halfHoursCount += 1;
      else cur.fullHoursCount += 1;
      if (log.date && log.date > cur.lastDate) cur.lastDate = log.date;
      byTutor.set(key, cur);
    });
  });

  return Array.from(byTutor.values()).sort((a, b) =>
    b.totalHours - a.totalHours || b.sessions - a.sessions || a.name.localeCompare(b.name)
  );
}

function downloadCsv(filename, rows) {
  const escapeCell = (val) => {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(escapeCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

if ($("log-export-tutors-btn")) {
  $("log-export-tutors-btn").onclick = () => {
    const totals = computeTutorTotals(allSessionLogs);
    if (!totals.length) {
      setMsg("admin-log-status", "Log at least one session before exporting tutor hours.", true);
      return;
    }
    const rows = [
      ["Rank", "Tutor", "Total Hours", "Sessions", "1 hr Sessions", "30 min Sessions", "Last Session"],
      ...totals.map((t, idx) => [idx + 1, t.name, t.totalHours, t.sessions, t.fullHoursCount, t.halfHoursCount, t.lastDate])
    ];
    downloadCsv(`spark-tutor-hours-${toYMD(new Date())}.csv`, rows);
    setMsg("admin-log-status", `Exported ${totals.length} tutor total${totals.length === 1 ? "" : "s"} to CSV.`);
  };
}

if ($("log-export-sessions-btn")) {
  $("log-export-sessions-btn").onclick = () => {
    if (!allSessionLogs.length) {
      setMsg("admin-log-status", "No logged sessions to export yet.", true);
      return;
    }
    const sorted = [...allSessionLogs].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
    const rows = [
      ["Date", "Location", "Students Tutored", "Total Tutor Hours", "Tutors & Hours", "Notes"],
      ...sorted.map((s) => [
        s.date || "",
        s.location || "",
        Number(s.studentsCount) || 0,
        Number(s.totalHours) || 0,
        (s.tutors || []).map((t) => `${t.name} (${fmtHoursShort(t.hours)})`).join("; "),
        s.notes || ""
      ])
    ];
    downloadCsv(`spark-session-log-${toYMD(new Date())}.csv`, rows);
    setMsg("admin-log-status", `Exported ${sorted.length} session${sorted.length === 1 ? "" : "s"} to CSV.`);
  };
}

function renderAdminSessionLogs({ prefillIfEmpty = false } = {}) {
  const countEl = $("admin-logs-count");
  if (countEl) {
    countEl.textContent = String(allSessionLogs.length);
    countEl.classList.toggle("hidden", allSessionLogs.length === 0);
  }

  renderLogTutorPicker();
  if (prefillIfEmpty && $("log-date") && !$("log-date").value && !$("log-edit-id")?.value) {
    prefillSessionLogFromSelected(false);
  }

  const totals = computeTutorTotals(allSessionLogs);
  const grandHours = Math.round(allSessionLogs.reduce((sum, s) => sum + (Number(s.totalHours) || 0), 0) * 100) / 100;
  const totalStudents = allSessionLogs.reduce((sum, s) => sum + (Number(s.studentsCount) || 0), 0);

  if ($("log-stats")) {
    $("log-stats").innerHTML = [
      [fmtHours(grandHours), "total tutor time"],
      [allSessionLogs.length, allSessionLogs.length === 1 ? "session logged" : "sessions logged"],
      [totals.length, totals.length === 1 ? "active tutor" : "active tutors"],
      [totalStudents, totalStudents === 1 ? "student tutored" : "students tutored"],
    ].map(([n, label]) => `<div><dt>${label}</dt><dd>${esc(String(n))}</dd></div>`).join("");
  }

  // Leaderboard & tutor totals
  const boardEl = $("log-leaderboard");
  if (boardEl) {
    if (!totals.length) {
      boardEl.innerHTML = emptyNote("No tutor hours logged yet. Submit your first session above to build the leaderboard.");
    } else {
      const topHours = Math.max(0.5, totals[0].totalHours);
      boardEl.innerHTML = `<ol class="log-leader-list">${totals.map((t, idx) => {
        const rank = idx + 1;
        const pct = Math.min(100, Math.round((t.totalHours / topHours) * 100));
        const breakdown = [
          t.fullHoursCount ? `${t.fullHoursCount} × 1 hr` : "",
          t.halfHoursCount ? `${t.halfHoursCount} × 30 min` : ""
        ].filter(Boolean).join(" · ");
        const rankClass = rank === 1 ? " is-gold" : rank === 2 ? " is-silver" : rank === 3 ? " is-bronze" : "";
        return `
          <li class="log-leader-row">
            <span class="log-rank${rankClass}">#${rank}</span>
            ${avatar(t.name, t.photo)}
            <div class="log-leader-main">
              <div class="log-leader-top">
                <strong>${esc(t.name)}</strong>
                <span class="log-leader-hours">${esc(fmtHours(t.totalHours))}</span>
              </div>
              <div class="log-leader-bar"><i style="width:${pct}%"></i></div>
              <p class="log-leader-sub">${t.sessions} session${t.sessions === 1 ? "" : "s"}${breakdown ? ` (${breakdown})` : ""}${t.lastDate ? ` · Last: ${esc(formatDateLabel(t.lastDate))}` : ""}</p>
            </div>
          </li>
        `;
      }).join("")}</ol>`;
    }
  }

  // Individual sessions history
  const histEl = $("log-sessions-list");
  if (histEl) {
    if (!allSessionLogs.length) {
      histEl.innerHTML = emptyNote("No individual sessions logged yet.");
    } else {
      const sorted = [...allSessionLogs].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
      histEl.innerHTML = `<ul class="dash-list">${sorted.map((s) => {
        const tutors = s.tutors || [];
        const chips = tutors.map((t) => `<span class="log-tutor-chip">${esc(t.name)} <b>${esc(fmtHoursShort(t.hours))}</b></span>`).join("");
        const meta = [
          s.location,
          `${Number(s.studentsCount) || 0} student${Number(s.studentsCount) === 1 ? "" : "s"}`,
          `${tutors.length} tutor${tutors.length === 1 ? "" : "s"}`
        ].filter(Boolean).join(" · ");
        return `
          <li class="dash-row log-session-item">
            <div class="dash-row-main">
              <strong>${esc(formatDateLabel(s.date))}</strong>
              <span class="badge-soft">${esc(fmtHours(s.totalHours))}</span>
              <p>${esc(meta)}</p>
              <div class="log-chip-row">${chips}</div>
              ${s.notes ? `<p class="log-session-note">${esc(s.notes)}</p>` : ""}
            </div>
            <div class="dash-row-actions">
              <div class="inline-actions">
                <button class="btn btn-outline btn-sm" type="button" data-log-edit="${esc(s.id)}">Edit</button>
                <button class="link-danger" type="button" data-log-del="${esc(s.id)}" aria-label="Remove session log">Remove</button>
              </div>
            </div>
          </li>
        `;
      }).join("")}</ul>`;

      histEl.querySelectorAll("[data-log-edit]").forEach((btn) => {
        btn.onclick = () => {
          const item = allSessionLogs.find((l) => l.id === btn.dataset.logEdit);
          startEditSessionLog(item);
        };
      });
      histEl.querySelectorAll("[data-log-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
        const id = btn.dataset.logDel;
        if (!previewMode && db) await dbDeleteSessionDoc(id);
        allSessionLogs = allSessionLogs.filter((l) => l.id !== id);
        writeLS(STORAGE_KEYS.sessionLogs, allSessionLogs);
        if ($("log-edit-id")?.value === id) resetSessionLogForm({ prefill: false });
        setMsg("admin-log-status", "Session log removed.");
        renderAdminSessionLogs();
      }, removing("admin-log-status")));
    }
  }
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

  container.innerHTML = `<ul class="dash-list">${list.map((r) => listRow({
    lead: avatar(r.studentName),
    title: r.studentName,
    tag: r.status === "confirmed" ? `<span class="tag-signed-up">Confirmed</span>` : `<span class="tag-waitlist">Finding a tutor</span>`,
    lines: [[r.focus, r.duration || "1 hour ($25)"].join(" · "), [r.location || r.format || "Central Branch Library", r.availability, r.scores].filter(Boolean).join(" · ")],
    actions: `<button class="link-danger" type="button" data-sat-cancel="${esc(r.id)}" aria-label="Cancel the request for ${esc(r.studentName)}">Cancel</button>`,
  })).join("")}</ul>`;
  container.querySelectorAll("[data-sat-cancel]").forEach((btn) => confirmTwice(btn, "Tap again to cancel", async () => {
    const id = btn.dataset.satCancel;
    if (!previewMode && db) await dbDeleteBookingDoc(id);
    allSatRequests = allSatRequests.filter((r) => r.id !== id);
    writeLS(STORAGE_KEYS.satRequests, allSatRequests);
    renderMySatRequests();
    if (userProfile?.role === "admin") renderAdminSatRequests();
  }, { status: "portal-sat-status" }));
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
    container.innerHTML = emptyNote("No requests yet.");
    return;
  }

  container.innerHTML = `<ul class="dash-list">${list.map((r) => {
    const confirmed = r.status === "confirmed";
    return listRow({
      lead: avatar(r.studentName),
      title: [r.studentName, gradeLabel(r.grade)].filter(Boolean).join(", "),
      tag: confirmed ? `<span class="tag-signed-up">Confirmed</span>` : `<span class="tag-waitlist">Pending</span>`,
      lines: [[r.focus, r.duration || "1 hour ($25)"].join(" · "), [r.location || r.format || "Central Branch Library", r.availability, r.scores, r.notes].filter(Boolean).join(" · "), [r.parentName || "Parent", r.parentEmail, r.parentPhone].filter(Boolean).join(" · ")],
      actions: `<button class="btn btn-outline btn-sm" type="button" data-sat-toggle="${esc(r.id)}">${confirmed ? "Set to pending" : "Confirm"}</button>
        <button class="link-danger" type="button" data-sat-del="${esc(r.id)}" aria-label="Remove the request for ${esc(r.studentName)}">Remove</button>`,
    });
  }).join("")}</ul>`;
  container.querySelectorAll("[data-sat-toggle]").forEach((btn) => {
    btn.onclick = async () => {
      const target = allSatRequests.find((r) => r.id === btn.dataset.satToggle);
      if (!target) return;
      const status = target.status === "confirmed" ? "pending" : "confirmed";
      btn.disabled = true;
      try {
        if (!previewMode && db) await dbUpdateBookingDoc(target.id, { status });
      } catch {
        btn.disabled = false;
        setMsg("admin-sat-status", "That couldn’t be saved. Please try again.", true);
        return;
      }
      target.status = status;
      writeLS(STORAGE_KEYS.satRequests, allSatRequests);
      setMsg("admin-sat-status", `${target.studentName}’s request is now ${status}.`);
      renderAdminSatRequests();
      renderMySatRequests();
    };
  });
  container.querySelectorAll("[data-sat-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    const id = btn.dataset.satDel;
    if (!previewMode && db) await dbDeleteBookingDoc(id);
    allSatRequests = allSatRequests.filter((r) => r.id !== id);
    writeLS(STORAGE_KEYS.satRequests, allSatRequests);
    setMsg("admin-sat-status", "Request removed.");
    renderAdminSatRequests();
    renderMySatRequests();
  }, removing("admin-sat-status")));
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
    wrap.innerHTML = `<li>${emptyNote("No students saved yet.")}</li>`;
    return;
  }
  wrap.innerHTML = savedStudents.map((s, idx) => listRow({
    lead: avatar(s.name),
    title: s.name,
    lines: [`${gradeLabel(s.grade)} · ${s.subject || "Math"}`],
    actions: `<button class="link-danger" type="button" data-rm-student="${idx}" aria-label="Remove ${esc(s.name)}">Remove</button>`,
  })).join("");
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
  setMsg("settings-student-status", `${name} is saved.`);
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
    if (!ok || !auth) {
      dashLoading(false);
      return;
    }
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
        if (!shownUid) dashLoading(true); // until the bookings are in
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
        $("user-name").textContent = displayName.trim().split(/\s+/)[0];

        syncPortalHeaderUser();

        hydrateSavedStudentsFromProfile();
        $("view-switch").classList.toggle("hidden", !isAdmin);
        showTab("mine", { scroll: false });
        renderSettingsPanel();
        const seeded = seedSavedStudentsFromPastBookings().then(renderSettingsStudents).catch(() => {});
        try {
          await loadSchedule();
        } catch {
          if (currentUser !== user) return;
          await loadMyBookings();
          setMsg("mine-status", "Some of your dashboard didn’t load. Refresh the page to try again.", true);
        }
        await seeded;
        if (currentUser !== user) return;
        dashLoading(false);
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
