import { hasOffer, isQueued, isQueueRecord, lineFor, offerRanOut, placeInLine } from "../waitlist.js";
import { calendarButton, forgetBooking } from "./_extras.js";
import { setPortalUser } from './_portal-header.js';
import { getA11yPrefs, saveA11yPrefs, resetA11yPrefs } from './_a11y.js';
import { BUILTIN_TEAM, resolveTeamList } from './_team-defaults.js';
import { SEED_SESSION_LOGS, LEGACY_TUTOR_HOURS } from './_seed-logs.js';
import { sendAutoEmail, getEmailBotStatus } from './_email.js';
import { mailingList } from './_mailing.js';
import { getPublic, myWaitlist, rosterFor } from "./_family.js";
import { addDays, isClosedDay, OFF_DATES, todayYMD, upcomingDay, weekStatus, weekdayOf } from "../schedule.js";
import { onNewWeek } from "./_session.js";
import { joinNote, sessionEditor } from "./_session-editor.js";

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
const ROLE_ASSIGNMENTS_DOC_ID = "role_assignments";

const STORAGE_KEYS = {
  previewSessions: "spark_preview_sessions_v1",
  previewBookings: "spark_preview_bookings_v1",
  customTeam: "spark_custom_team",
  customPhotos: "spark_custom_photos",
  satRequests: "spark_sat_requests",
  sessionLogs: "spark_session_logs_v1",
  workshops: "spark_workshops_v1",
  roleAssignments: "spark_role_assignments_v1",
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
let allWorkshops = [];
let roleAssignments = {}; // email (lowercase) -> { role: 'executive' | 'mod' | 'workshop_host' | 'tutor' | 'parent', name, updatedAt }
let registeredAccounts = []; // optional live list from Firestore users collection
let latestMailingList = [];

const isExecutive = () => userProfile?.role === "admin" || userProfile?.role === "executive" || (currentUser?.email || "").toLowerCase() === "fctofigh@gmail.com";
const isMod = () => userProfile?.role === "mod";
const isWorkshopHost = () => userProfile?.role === "workshop_host";
const isTutor = () => userProfile?.role === "tutor";
const canManageLogs = () => isExecutive() || isMod();
const canManageWorkshops = () => isExecutive() || isWorkshopHost();
const isTutorOrExec = () => isExecutive() || isMod() || isWorkshopHost() || isTutor();
const ROLE_LABELS = {
  executive: "Executive",
  mod: "MOD",
  workshop_host: "Workshop Host",
  tutor: "Tutor",
  parent: "Parent"
};
let activeEmailFilter = "all"; // 'all' | 'signed_up' | 'waitlist' | 'cancelled' | 'unsubscribed'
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
  return parseYMD(upcomingDay(targetDay, now.getTime()));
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
  // tutoring logs and roles are for the team; families get the public part
  const onTeam = getAllowedAdminTabs().length > 0
    || await getDoc(doc(db, "sessions", ROLE_ASSIGNMENTS_DOC_ID)).then((s) => s.exists(), () => false); // only the team may open it
  const snap = onTeam ? await getDocs(collection(db, "sessions")).catch(() => null) : null;
  if (!snap) {
    const [cfg, docs] = await Promise.all([getDoc(doc(db, "sessions", CONFIG_DOC_ID)), getPublic("all")]);
    return [...docs.filter((d) => d.id !== CONFIG_DOC_ID), ...(cfg.exists() ? [{ id: cfg.id, ...cfg.data() }] : [])];
  }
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

// ---------- Back to booking ----------
// The booking page sends signed-out families here as /account?next=book&times=13:00,13:30
const pageQuery = new URLSearchParams(window.location.search);
const nextTimes = pageQuery.get("times") || "";
const nextClaim = pageQuery.get("claim") || ""; // a waitlist offer, from the link in the email
const bookNext = pageQuery.get("next") === "book"
  ? `/book${/^[A-Za-z0-9_-]{6,64}$/.test(nextClaim) ? `?claim=${nextClaim}` : /^\d\d:\d\d(,\d\d:\d\d)*$/.test(nextTimes) ? `?times=${nextTimes}` : ""}`
  : "";
let signingIn = false; // a form is still saving the profile, so don't leave the page yet
function returnToBooking() {
  signingIn = false;
  if (bookNext) window.location.replace(bookNext);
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
  $("auth-sub").textContent = bookNext
    ? `${isSignup ? "Make a free account" : "Log in"} and we’ll take you back to your booking.`
    : isSignup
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
const ADMIN_SECTIONS = ["sessions", "workshops", "logs", "roles", "sat", "emails", "team", "photos"];
let spyPausedUntil = 0;

function getAllowedAdminTabs() {
  if (isExecutive()) return ADMIN_SECTIONS;
  if (isMod()) return ["logs"];
  if (isWorkshopHost()) return ["workshops", "logs"];
  if (isTutor()) return ["logs"];
  return [];
}

function applyRoleUI() {
  const exec = isExecutive();
  const allowed = getAllowedAdminTabs();
  const hasStaff = allowed.length > 0;
  $("view-switch")?.classList.toggle("hidden", !hasStaff);
  if ($("nav-admin")) {
    $("nav-admin").textContent = exec
      ? "Admin panel"
      : isMod()
        ? "MOD portal"
        : isWorkshopHost()
          ? "Workshop portal"
          : "Leaderboard";
  }
  ADMIN_SECTIONS.forEach((t) => {
    $("admin-tab-" + t)?.classList.toggle("hidden", !allowed.includes(t));
  });
  // Rename Session log tab to "Leaderboard" for read-only viewers (Tutors & Workshop Hosts)
  const logTabBtn = $("admin-tab-logs");
  if (logTabBtn) {
    const countBadge = $("admin-logs-count");
    const labelText = canManageLogs() ? "Session log" : "Leaderboard";
    if (logTabBtn.firstChild && logTabBtn.firstChild.nodeType === 3) {
      logTabBtn.firstChild.textContent = labelText;
    } else if (!countBadge) {
      logTabBtn.textContent = labelText;
    }
  }
  // Only Executive & MOD can log or import sessions/shifts; Tutors & Workshop Hosts get read-only Leaderboard
  const logWrite = canManageLogs();
  $("admin-log-fast")?.classList.toggle("hidden", !logWrite);
  $("admin-log-add")?.classList.toggle("hidden", !logWrite);
  $("admin-log-import")?.classList.toggle("hidden", !logWrite);
}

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
  $("dashboard-view").classList.toggle("is-admin", admin);
  $("family-view").classList.toggle("hidden", admin);
  $("nav-family-group").classList.toggle("hidden", admin);
  $("panel-admin").classList.toggle("hidden", !admin);
  $("nav-admin-group").classList.toggle("hidden", !admin);
  $("view-family").setAttribute("aria-pressed", String(!admin));
  $("nav-admin").setAttribute("aria-pressed", String(admin));
}

function showTab(name, { scroll = true } = {}) {
  const admin = name === "admin";
  if (admin && !isTutorOrExec()) return;
  setView(admin);
  if (admin) showAdminTab(getAllowedAdminTabs()[0] || "logs", { scroll: false });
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
  const allowed = getAllowedAdminTabs();
  if (!allowed.includes(name)) name = allowed[0] || "logs";
  ADMIN_SECTIONS.forEach((t) => $("admin-pane-" + t).classList.toggle("hidden", t !== name));
  setActiveNav("admin-tab-", ADMIN_SECTIONS, name);
  if (name === "sessions") {
    renderAdminLockControls();
    loadAdminRoster();
  }
  if (name === "workshops") renderAdminWorkshops();
  if (name === "logs") renderAdminSessionLogs({ prefillIfEmpty: true });
  if (name === "roles") loadAdminRoles();
  if (name === "sat") renderAdminSatRequests();
  if (name === "emails") {
    loadAdminMailingList();
    refreshEmailBotBadge();
  }
  if (name === "team") {
    renderAdminTeamList();
    loadTutorApplications();
  }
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
    if (tab === "admin" && !isTutorOrExec()) return;
    showTab(tab);
  } else if (PAUSE_AUTH_FOR_PREVIEW) {
    enterPreviewDashboard(previewRole).then(() => {
      if (tab === "admin" && !isTutorOrExec()) return;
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
  signingIn = true;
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
    returnToBooking();
  } catch (err) {
    signingIn = false;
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
  signingIn = true;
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
    returnToBooking();
  } catch (err) { signingIn = false; setMsg("auth-status", err.message.replace("Firebase: ", ""), true); }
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

let pickedAdminDay = false; // the admin chose a day themselves; otherwise the picker follows the week

// When a session ends, everything on an open dashboard moves on to the next week.
onNewWeek(() => {
  if (!currentUser) return;
  pickedAdminDay = false;
  loadSchedule().catch(() => {});
});

/** The day being logged: the latest session that has happened (or today's), until the next one comes round. */
function logDay() {
  if (pickedAdminDay) return $("admin-date-select").value;
  const mainDay = getDefaultDayOfWeek();
  const today = todayYMD();
  for (let i = 0; i <= 70; i++) {
    const d = addDays(today, -i);
    if ([0, 6].includes(weekdayOf(d)) && !isClosedDay(d, sessionDocsByDate.get(d)?.closed, mainDay)) return d;
  }
  return today;
}

async function loadSchedule() {
  const docs = await dbGetAllSessions();
  sessionDocsByDate = new Map();
  const remoteTeam = [];
  const remotePhotos = [];
  const remoteSat = [];
  const remoteLogs = [];
  const remoteWorkshops = [];
  let loadedConfig = { ...DEFAULT_CONFIG };
  let loadedRoles = readLS(STORAGE_KEYS.roleAssignments, {});

  docs.forEach((data) => {
    const id = data.id;
    if (id === CONFIG_DOC_ID || data.type === "config") {
      loadedConfig = { ...DEFAULT_CONFIG, ...data };
    } else if (id === ROLE_ASSIGNMENTS_DOC_ID || data.type === "role_assignments") {
      loadedRoles = { ...(data.byEmail || {}) };
    } else if (data.type === "workshop" || id.startsWith("workshop_")) {
      remoteWorkshops.push(data);
    } else if (data.type === "team_member" || id.startsWith("team_")) {
      remoteTeam.push(data);
    } else if (data.type === "gallery_photo" || id.startsWith("photo_")) {
      remotePhotos.push(data);
    } else if (data.type === "session_log" || data.type === "shift_log" || id.startsWith("log_") || id.startsWith("shift_")) {
      remoteLogs.push(data);
    } else if (data.date || /^\d{4}-\d{2}-\d{2}$/.test(id)) {
      const dateKey = data.date || id;
      sessionDocsByDate.set(dateKey, { ...data, date: dateKey });
    }
  });

  roleAssignments = (loadedRoles && typeof loadedRoles === "object") ? loadedRoles : {};
  writeLS(STORAGE_KEYS.roleAssignments, roleAssignments);

  // Apply assigned role (executive / mod / workshop_host / tutor / parent) for the signed-in email automatically
  const myEmailKey = (currentUser?.email || "").trim().toLowerCase();
  if (myEmailKey && myEmailKey !== "fctofigh@gmail.com" && roleAssignments[myEmailKey]?.role && userProfile) {
    const assigned = roleAssignments[myEmailKey].role;
    if (["executive", "mod", "workshop_host", "tutor", "parent"].includes(assigned)) {
      userProfile.role = assigned;
    }
  }
  applyRoleUI();
  syncPortalHeaderUser();

  if (!previewMode && db) {
    try {
      // families only fetch their own requests
      const lists = isExecutive()
        ? [await dbGetBookingsByField("type", "sat_request")]
        : await Promise.all([["userId", currentUser.uid], ["parentEmail", myEmailKey]]
          .map(([f, v]) => dbGetBookingsByField(f, v).catch(() => [])));
      remoteSat.push(...mergeById([], lists.flat()).filter((b) => b.type === "sat_request"));
    } catch { /* ignore */ }
  }

  // Sync Team, Gallery Photos, SAT Requests, Workshops & Session Logs (merged with imported Google Sheet history)
  const localTeam = readLS(STORAGE_KEYS.customTeam, []);
  const localPhotos = readLS(STORAGE_KEYS.customPhotos, []);
  const localLogs = readLS(STORAGE_KEYS.sessionLogs, []);
  const localWorkshops = readLS(STORAGE_KEYS.workshops, []);
  const isMine = (r) => r.userId === currentUser?.uid || (r.parentEmail || "").toLowerCase() === myEmailKey;
  const localSat = readLS(STORAGE_KEYS.satRequests, []).filter((r) => previewMode || isMine(r));
  allTeamMembers = previewMode ? localTeam : mergeById(remoteTeam, localTeam);
  allGalleryPhotos = previewMode ? localPhotos : mergeById(remotePhotos, localPhotos);
  allSatRequests = previewMode ? localSat : mergeById(remoteSat, localSat);
  allWorkshops = (previewMode ? localWorkshops : mergeById(remoteWorkshops, localWorkshops)).filter((w) => !w.deleted);
  const savedLogs = previewMode ? localLogs : mergeById(remoteLogs, localLogs);
  allSessionLogs = mergeById(savedLogs, SEED_SESSION_LOGS).filter((l) => !l.deleted);
  if (!previewMode) {
    writeLS(STORAGE_KEYS.customTeam, allTeamMembers);
    writeLS(STORAGE_KEYS.customPhotos, allGalleryPhotos);
    writeLS(STORAGE_KEYS.satRequests, allSatRequests);
    writeLS(STORAGE_KEYS.workshops, allWorkshops);
    writeLS(STORAGE_KEYS.sessionLogs, savedLogs);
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

  const today = todayYMD();
  allSaturdays = sortedDates.map((date) => {
    const override = sessionDocsByDate.get(date);
    const dt = parseYMD(date);
    const isMain = dt ? dt.getDay() === mainDay : true;
    const cap = Number(siteConfig.defaultCapacity) || 4;
    const defaultSlots = {};
    TIME_SLOTS.forEach((t) => (defaultSlots[t] = cap));
    const closed = isClosedDay(date, override?.closed, mainDay);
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

  const nextOpen = allSaturdays.find((s) => s.date >= upcomingDay(weekdayOf(s.date)) && !s.closed)?.date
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
  select.value = pickedAdminDay && allSaturdays.some((s) => s.date === prevDate) ? prevDate : nextOpen;
  loadAdminDayFormForDate(select.value);

  await loadMyBookings();
  renderMySatRequests();
  renderSettingsPanel();
  if (!window.location.hash) dashLoading(false); // the first tab is ready; the admin lists carry on behind it
  if (isExecutive()) {
    renderAdminLockControls();
    renderAdminBlockedDates();
    const rosterReady = loadAdminRoster();
    renderAdminWorkshops();
    renderAdminSatRequests();
    await Promise.all([rosterReady, loadAdminMailingList()]);
    renderAdminTeamList();
    renderAdminPhotosList();
    renderAdminSessionLogs({ prefillIfEmpty: true });
    loadAdminRoles();
  } else if (isTutorOrExec()) {
    if (canManageWorkshops()) renderAdminWorkshops();
    renderAdminSessionLogs({ prefillIfEmpty: true });
  }
}

// ---------- Block Out No-Tutoring Dates (Admin Panel → Sessions) ----------
function renderAdminBlockedDates() {
  const box = $("admin-blocked-dates-list");
  if (!box) return;
  const mainDay = getDefaultDayOfWeek();
  const today = todayYMD();
  const dates = new Set();
  OFF_DATES.forEach((d) => { if (d >= today) dates.add(d); });
  sessionDocsByDate.forEach((doc, dateKey) => {
    if (dateKey >= today && doc.closed === true) dates.add(dateKey);
  });
  const blocked = Array.from(dates)
    .filter((date) => {
      const ov = sessionDocsByDate.get(date);
      if (ov && typeof ov.closed === "boolean") return ov.closed;
      return isClosedDay(date, undefined, mainDay);
    })
    .sort((a, b) => a.localeCompare(b));

  if (!blocked.length) {
    box.innerHTML = emptyNote("No upcoming blocked dates. Pick any date above to mark a holiday or day off.");
    return;
  }

  box.innerHTML = `<ul class="dash-list">${blocked.map((date) => {
    const reason = sessionDocsByDate.get(date)?.closedReason || "";
    const actions = `<button class="btn btn-outline btn-sm" type="button" data-unblock-date="${esc(date)}">Unblock / Reopen</button>`;
    return listRow({
      title: formatDateLabel(date),
      tag: `<span class="badge-closed">No tutoring</span>`,
      lines: reason ? [reason] : ["Shown on /book as a no-tutoring date"],
      actions
    });
  }).join("")}</ul>`;

  box.querySelectorAll("[data-unblock-date]").forEach((btn) => {
    btn.onclick = async () => {
      const date = btn.dataset.unblockDate;
      if (!date) return;
      btn.disabled = true;
      btn.textContent = "Reopening…";
      try {
        await dbSetSessionDoc(date, { type: "session", date, closed: false, closedReason: "" }, true);
        setMsg("admin-block-date-status", `Reopened ${formatDateLabel(date)}.`);
        await loadSchedule();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = "Unblock / Reopen";
        setMsg("admin-block-date-status", "Could not reopen date: " + err.message, true);
      }
    };
  });
}

/** The tutoring days from `first` to `last`: every main day, plus the other weekend day where it was opened. */
function tutoringDaysBetween(first, last) {
  const days = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (weekdayOf(d) === getDefaultDayOfWeek() || sessionDocsByDate.get(d)?.closed === false) days.push(d);
  }
  return days;
}

$("admin-block-date").oninput = () => { $("admin-block-end").min = $("admin-block-date").value; };

$("admin-block-date-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!isExecutive()) return;
  const say = (text, bad) => setMsg("admin-block-date-status", text, bad);
  const btn = e.submitter || $("admin-block-date-form").querySelector("[type=submit]");
  const emailBtn = $("admin-block-email");
  const first = $("admin-block-date").value;
  const last = $("admin-block-end").value || first;
  const closedReason = $("admin-block-reason").value.trim();
  emailBtn.hidden = true;
  if (!first) return;
  if (first < todayYMD()) return say("That date has already passed.", true);
  if (last < first) return say("The last day is before the first day.", true);
  if (last > addDays(first, 366)) return say("Block up to a year at a time.", true);
  const oneDay = first === last;
  if (oneDay && ![0, 6].includes(weekdayOf(first))) return say("Tutoring only runs on weekends, so pick a Saturday or Sunday.", true);
  const dates = oneDay ? [first] : tutoringDaysBetween(first, last);
  if (!dates.length) return say("There’s no tutoring between those dates, so there’s nothing to block.", true);

  btn.disabled = true;
  say("Blocking…");
  try {
    await Promise.all(dates.map((date) => dbSetSessionDoc(date, { type: "session", date, closed: true, closedReason }, true)));
  } catch (err) {
    btn.disabled = false;
    await loadSchedule().catch(() => {});
    return say(`Not every date could be blocked. Check the list below and try again. (${err.message})`, true);
  }
  $("admin-block-date-form").reset();
  $("admin-block-end").min = "";
  btn.disabled = false;
  const label = oneDay ? formatDateLabel(first) : `${dates.length} day${dates.length === 1 ? "" : "s"} (${dates.map((d) => formatDateLabel(d).replace(/, \d{4}$/, "")).join("; ")})`;
  await loadSchedule().catch(() => {});

  let emails;
  try {
    const booked = (await dbGetAllBookings()).filter((b) => (b.type || "tutoring") === "tutoring" && b.status !== "cancelled" && dates.some((d) => isOn(b, d)));
    emails = [...new Set(booked.map((b) => (b.parentEmail || "").trim().toLowerCase()).filter(Boolean))];
  } catch { return say(`Blocked ${label}. We couldn’t check which families are booked, so look at the board above.`); }
  if (!emails.length) return say(`Blocked ${label}. No families are booked then.`);
  const families = `${emails.length} famil${emails.length === 1 ? "y" : "ies"}`;
  say(`Blocked ${label}. ${families} booked then ${emails.length === 1 ? "hasn’t" : "haven’t"} been told yet.`);
  emailBtn.textContent = `Email ${families}`;
  emailBtn.hidden = false;
  emailBtn.onclick = () => writeToFamilies(emails, {
    subject: `No tutoring ${oneDay ? `on ${longDate(first)}` : `from ${longDate(dates[0])} to ${longDate(dates.at(-1))}`}`,
    message: `There’s no tutoring on ${dates.map(longDate).join("; ")}${closedReason ? ` (${closedReason})` : ""}. Your weekly spot is saved, and you don’t need to do anything.`,
    about: "booked for the blocked dates"
  });
};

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

// Active tutoring bookings for a given session day
async function getActiveTutoringBookingsForDate(date) {
  let candidates;
  if (previewMode) {
    candidates = await dbGetAllBookings();
  } else if (!isExecutive()) {
    candidates = await rosterFor(await currentUser.getIdToken(), date);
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
      const list = isExecutive() || previewMode ? await dbGetBookingsByField("type", "mailing_list") : (await dbGetBookingsByField("userId", currentUser.uid)).filter((d) => d.type === "mailing_list");
      existingDocs = list.filter((d) => d.status !== "preference" && !isQueueRecord(d) && (d.parentEmail || "").trim().toLowerCase() === email);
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
    const allBookings = isExecutive() || previewMode ? await dbGetAllBookings() : await dbGetBookingsByField("userId", currentUser.uid);
    const today = toYMD(new Date());
    let hasActiveBooking = false;
    const waitlistDocs = [];
    allBookings.forEach((b) => {
      const bEmail = (b.parentEmail || "").trim().toLowerCase();
      if (bEmail !== targetEmail) return;
      if (b.type === "sat_request") return;
      if (b.type === "mailing_list") {
        if (b.status !== "preference" && !isQueueRecord(b)) waitlistDocs.push(b);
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
  const now = Date.now();
  const nextOpen = allSaturdays.find((s) => s.date >= upcomingDay(weekdayOf(s.date), now) && !s.closed);
  if (nextOpen) return nextOpen.date;
  return toYMD(getClosestUpcomingWeekday(getDefaultDayOfWeek()));
};
const thisWeek = () => weekStatus({
  mainDay: getDefaultDayOfWeek(),
  flagFor: (date) => sessionDocsByDate.get(date)?.closed
});
function isOn(b, date) {
  if (!b.recurring) return b.date === date;
  const start = b.startDate || b.date || "";
  // the coming session has every weekly family; later ones have those who come that weekday
  const comes = date <= thisSaturdayYMD() || !start || (b.dayOfWeek ?? weekdayOf(start)) === weekdayOf(date);
  return start <= date && comes && !b.cancelledDates?.includes(date);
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
  const week = thisWeek();
  const sat = week.date;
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

  if (week.off) {
    box.innerHTML = `${stub}<div class="pass-body">
      <h2>No tutoring this ${esc(dayNameYMD(sat))}</h2>
      <p>${booked.length ? `The session on ${esc(longDate(sat))} isn’t running, so please don’t travel to the library for it.` : ""} ${week.nextDate ? `We’re back ${esc(longDate(week.nextDate))}.` : "Please check back soon."}</p>${rows}</div>`;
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

// Times this family is waiting for, with their place in line
async function loadMyWaitlist() {
  const box = $("fam-waitlist");
  let line = [];
  try {
    line = previewMode
      ? (await dbGetBookingsByField("queued", true)).filter(isQueued).map((e, _, all) => ({ ...e, place: placeInLine(all, e) }))
      : (await myWaitlist(await currentUser.getIdToken())).filter(isQueued);
  } catch { /* the rest of the dashboard still works */ }
  if (!currentUser) return;
  const mine = line.filter((e) => e.userId === currentUser.uid && !offerRanOut(e)).sort(byTime);
  box.classList.toggle("hidden", !mine.length);
  box.innerHTML = mine.length ? `<h3>Waitlist</h3><ul class="dash-list">${mine.map((e) => listRow({
    title: `${e.studentName || "Student"}, ${blockLabel(e.time)} PM`,
    tag: hasOffer(e) ? `<span class="tag-signed-up">Spot ready</span>` : "",
    lines: [hasOffer(e)
      ? `Held for you until ${new Date(e.offerExpiresAt).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" })}`
      : `Number ${e.place} in line`],
    actions: `${hasOffer(e) ? `<a class="btn btn-sm" href="/book?claim=${encodeURIComponent(e.id)}">Claim</a>` : ""}<button class="link-danger" type="button" data-leave="${esc(e.id)}" aria-label="Leave the ${esc(blockLabel(e.time))} waitlist">Leave</button>`,
  })).join("")}</ul>` : "";
  box.querySelectorAll("[data-leave]").forEach((btn) => confirmTwice(btn, "Tap again to leave", async () => {
    await dbDeleteBookingDoc(btn.dataset.leave);
    await loadMyWaitlist();
    setMsg("mine-status", "You’ve left the waitlist for that time.");
    $("h-mine").focus({ preventScroll: true });
  }, { busy: "Leaving…", failed: "That didn’t go through. Please try again, or email Fctofigh@gmail.com." }));
}

async function loadMyBookings() {
  loadMyWaitlist();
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
  let queue = [];
  try {
    [list, queue] = await Promise.all([
      getActiveTutoringBookingsForDate(date),
      dbGetBookingsByField("queued", true).catch(() => [])
    ]);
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
        <div class="board-student">
          <strong>${esc(b.studentName || "Student")}</strong>
          <p>${esc([gradeLabel(b.grade), b.subject].filter(Boolean).join(" · "))}</p>
        </div>
        <div class="board-parent">
          <span>${esc(b.parentName || "Parent")}</span>
          <p>${[b.parentEmail ? `<a href="mailto:${esc(b.parentEmail)}">${esc(b.parentEmail)}</a>` : "", b.parentPhone ? `<a href="tel:${esc(String(b.parentPhone).replace(/[^+\d]/g, ""))}">${esc(b.parentPhone)}</a>` : ""].join("")}</p>
        </div>
        <div class="actions"><button class="button button-sm" type="button" data-edit="${esc(b.id)}" aria-label="Edit ${esc(b.studentName || "this booking")} at ${esc(blockLabel(t))}">Edit</button></div>
        ${b.note || b.topic ? `<p class="board-note">${esc(b.note || b.topic)}</p>` : ""}
      </li>`).join("");
    const line = date < toYMD(new Date()) ? [] : lineFor(queue, to24h(t));
    const waitingHere = line.length ? `<div class="board-line"><h4>Waitlist (${line.length})</h4><ol>${line.map((e) => `<li>
        <span>${esc(e.studentName || "Student")}, ${esc([gradeLabel(e.grade), e.subject].filter(Boolean).join(" · "))}<br>${esc(e.parentName || "Parent")} · <a href="mailto:${esc(e.parentEmail)}">${esc(e.parentEmail)}</a>${hasOffer(e) ? `<br>Spot held until ${esc(new Date(e.offerExpiresAt).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }))}` : ""}</span>
        <span class="board-line-actions"><button class="btn btn-sm" type="button" data-give="${esc(e.id)}" aria-label="Book ${esc(e.studentName || "student")} in at ${esc(blockLabel(t))}">Book in</button>
        <button class="link-danger" type="button" data-unqueue="${esc(e.id)}" aria-label="Remove ${esc(e.studentName || "student")} from the waitlist">Remove</button></span></li>`).join("")}</ol></div>` : "";
    const pips = Array.from({ length: Math.min(total, 12) }, (_, i) => `<i${i < here.length ? ' class="on"' : ""}></i>`).join("");
    return `<div class="board-row">
      <div class="board-time"><b>${esc(blockLabel(t) || "No time")}</b><span class="board-pips" role="img" aria-label="${here.length} of ${cap(t)} booked">${pips}</span></div>
      ${here.length ? `<ul>${people}</ul>` : `<p class="board-open">${sat.closed ? "Closed" : "No one yet"}</p>`}
      ${waitingHere}
    </div>`;
  }).join("");
  $("admin-roster").querySelectorAll("[data-unqueue]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    await dbDeleteBookingDoc(btn.dataset.unqueue);
    await Promise.all([loadAdminRoster(), loadAdminMailingList()]);
    setMsg("roster-status", "Removed from the waitlist.");
  }, removing("roster-status")));
  $("admin-roster").querySelectorAll("[data-edit]").forEach((btn) => {
    btn.onclick = () => {
      const booking = list.find((b) => b.id === btn.dataset.edit);
      openBooking({ booking, siblings: list.filter((b) => b !== booking && studentKey(b) === studentKey(booking)), date, dateLabel: shortDay(date) });
    };
  });
  $("admin-roster").querySelectorAll("[data-give]").forEach((btn) => {
    const entry = queue.find((e) => e.id === btn.dataset.give);
    const isFull = list.filter((b) => b.time === entry.time).length >= cap(entry.time);
    confirmTwice(btn, isFull ? "It’s full. Book anyway?" : "Tap again to book", () => bookFromWaitlist(entry, date),
      { busy: "Booking…", status: "roster-status", failed: "That couldn’t be booked right now. Please try again." });
  });
  roster = { date, list };
  filterRoster();
  loadAway(date);
}

// ---------- ADMIN: booking tools for the board ----------
let roster = { date: "", list: [] };
const shortDay = (ymd) => parseYMD(ymd)?.toLocaleDateString("en-US", { month: "short", day: "numeric" }) || ymd;
const refreshBoard = () => Promise.all([loadAdminRoster(), loadMyBookings(), loadAdminMailingList()]);

/** Who holds a time, and how many spots are left after them and any offers to the waitlist. */
async function spotsLeft(date, time) {
  const [weekly, dated, queue] = await Promise.all([
    dbGetBookingsByField("recurring", true), dbGetBookingsByField("date", date), dbGetBookingsByField("queued", true).catch(() => []),
  ]);
  // a family skipping a week still has their weekly spot
  const taken = mergeById(dated, weekly).filter((b) => (b.type || "tutoring") === "tutoring" && b.status !== "cancelled" && b.time === time);
  const held = lineFor(queue, to24h(time)).filter((e) => hasOffer(e)).length;
  const cap = Number(allSaturdays.find((s) => s.date === date)?.slots[time] ?? siteConfig.defaultCapacity ?? 4);
  return { left: cap - taken.length - held, taken };
}

/** Saves a new booking for a family, on their own account if they have one, and emails them if emails are on. */
async function addBookingFor(date, values, time, recurring, knownUid = "") {
  if (!registeredAccounts.length) await loadRegisteredAccounts();
  const account = registeredAccounts.find((u) => (u.email || "").trim().toLowerCase() === values.parentEmail);
  const uid = knownUid || account?.uid || "";
  const manageToken = Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => x.toString(16).padStart(2, "0")).join("");
  await dbAddBookingDoc({
    type: "tutoring", manageToken, guest: !uid, userId: uid || `guest:${values.parentEmail}`, addedBy: "admin",
    ...values, note: joinNote(values), date, startDate: date, time, timeKey: to24h(time), recurring, dayOfWeek: weekdayOf(date),
    location: formatLocationLine(allSaturdays.find((s) => s.date === date)?.location || "")
  });
  return (await sendAutoEmail("booking_confirm", { manageToken })).ok ? " We emailed them a confirmation." : " They weren’t emailed.";
}

async function bookFromWaitlist(entry, date) {
  const { taken } = await spotsLeft(date, entry.time);
  let note = "";
  if (!taken.some((b) => studentKey(b) === studentKey(entry))) {
    note = await addBookingFor(date, {
      parentName: entry.parentName || "", parentEmail: (entry.parentEmail || "").trim().toLowerCase(), parentPhone: entry.parentPhone || "",
      studentName: entry.studentName || "", grade: entry.grade || "", subject: entry.subject || "",
      school: "", topic: "", notes: "", firstTime: false, photoOk: false
    }, entry.time, true, entry.userId);
  }
  await dbDeleteBookingDoc(entry.id);
  await refreshBoard();
  setMsg("roster-status", `${entry.studentName || "The student"} is booked for ${blockLabel(entry.time)} every week.${note}`);
}

const openBooking = sessionEditor({
  times: TIME_SLOTS,
  blockLabel,
  confirmTwice,
  spotsLeft,
  async save({ booking, siblings, values, time }) {
    const patch = { ...values, note: joinNote(values) };
    await Promise.all([booking, ...siblings].map((b) => dbUpdateBookingDoc(b.id, b === booking ? { ...patch, time, timeKey: to24h(time) } : patch)));
    await refreshBoard();
    setMsg("roster-status", booking.time === time ? `Saved ${values.studentName}’s details.` : `Saved. ${values.studentName} moved from ${blockLabel(booking.time)} to ${blockLabel(time)}.`);
  },
  async add({ date, values, time, recurring }) {
    const note = await addBookingFor(date, values, time, recurring);
    await refreshBoard();
    setMsg("roster-status", `Added ${values.studentName} at ${blockLabel(time)}${recurring ? " every week" : ` on ${shortDay(date)}`}.${note}`);
  },
  async skip({ booking, siblings, date }) {
    await Promise.all([booking, ...siblings].filter((b) => b.recurring).map((b) => dbUpdateBookingDoc(b.id, { cancelledDates: [...new Set([...(b.cancelledDates || []), date])] })));
    await refreshBoard();
    setMsg("roster-status", `${booking.studentName || "The student"} is skipping ${shortDay(date)} and keeps their weekly spot.`);
  },
  async remove({ booking, siblings, date }) {
    await dbDeleteBookingDoc(booking.id);
    if (booking.parentEmail && !siblings.length) {
      await recordCancelledEmail({
        parentEmail: booking.parentEmail, parentName: booking.parentName || "Parent", studentName: booking.studentName || "", grade: booking.grade || "",
        date: booking.date || date, time: booking.time || "", cancelledBy: "admin"
      });
    }
    await syncWaitlistTagForEmail(booking.parentEmail);
    await refreshBoard();
    setMsg("roster-status", `Removed ${booking.studentName || "the booking"} from ${blockLabel(booking.time)}.`);
  }
});

// Weekly families who are skipping the picked day, with a way to undo it
async function loadAway(date) {
  const box = $("roster-away");
  let away = [];
  try {
    away = (await dbGetBookingsByField("recurring", true)).filter((b) => (b.type || "tutoring") === "tutoring" && b.status !== "cancelled" && b.cancelledDates?.includes(date)).sort(byTime);
  } catch { /* the board itself loaded */ }
  if ($("admin-date-select").value !== date) return;
  box.classList.toggle("hidden", !away.length);
  box.innerHTML = away.length ? `<h3>Skipping ${esc(shortDay(date))}</h3><ul class="dash-list">${away.map((b) => listRow({
    title: `${b.studentName || "Student"}, ${blockLabel(b.time)} PM`,
    lines: [b.parentName || b.parentEmail],
    actions: `<button class="btn btn-outline btn-sm" type="button" data-back="${esc(b.id)}" aria-label="Put ${esc(b.studentName || "student")} back">Put back</button>`
  })).join("")}</ul>` : "";
  box.querySelectorAll("[data-back]").forEach((btn) => {
    btn.onclick = async () => {
      const b = away.find((x) => x.id === btn.dataset.back);
      btn.disabled = true;
      try {
        await dbUpdateBookingDoc(b.id, { cancelledDates: b.cancelledDates.filter((d) => d !== date) });
        await loadAdminRoster();
        setMsg("roster-status", `${b.studentName || "The student"} is back on for ${shortDay(date)}.`);
      } catch {
        btn.disabled = false;
        setMsg("roster-status", "That couldn’t be saved. Please try again.", true);
      }
    };
  });
}

function filterRoster() {
  const find = $("roster-search").value.trim().toLowerCase();
  $("admin-roster").querySelectorAll(".board-row").forEach((row) => {
    let hits = 0;
    row.querySelectorAll("li").forEach((li) => {
      const hit = !find || li.textContent.toLowerCase().includes(find);
      li.hidden = !hit;
      if (hit) hits++;
    });
    row.querySelectorAll(".board-line").forEach((box) => { box.hidden = !box.querySelector("li:not([hidden])"); });
    row.hidden = Boolean(find) && !hits;
  });
}
$("roster-search").oninput = filterRoster;
$("roster-add").onclick = () => openBooking({ date: $("admin-date-select").value, dateLabel: shortDay($("admin-date-select").value) });

/** Opens the email form filled in for these families. Nothing is sent until the admin presses send. */
function writeToFamilies(emails, { subject, message = "", about }) {
  $("bc-recipients").value = emails.join(", ");
  $("bc-subject").value = subject;
  $("bc-message").value = message; // replaces the "new website" message, so it isn't sent by mistake
  $("bc-cta-label").value = "Book or manage your spot"; // the button opens /book
  showAdminTab("emails");
  setMsg("admin-bc-status", `Ready to write to ${emails.length} famil${emails.length === 1 ? "y" : "ies"} ${about}.${emails.length > 50 ? " Only 50 can be sent at once, so split the list." : ""}`);
  $("admin-email-broadcast").scrollIntoView({ block: "start" });
  $("bc-message").focus({ preventScroll: true });
}

const rosterEmails = () => [...new Set(roster.list.map((b) => (b.parentEmail || "").trim().toLowerCase()).filter(Boolean))];
$("roster-copy").onclick = async () => {
  const emails = rosterEmails();
  if (!emails.length) return setMsg("roster-status", "Nobody is booked this day yet.", true);
  try {
    await navigator.clipboard.writeText(emails.join(", "));
    setMsg("roster-status", `Copied ${emails.length} email${emails.length === 1 ? "" : "s"}.`);
  } catch { setMsg("roster-status", emails.join(", ")); }
};
$("roster-email").onclick = () => {
  const emails = rosterEmails();
  if (!emails.length) return setMsg("roster-status", "Nobody is booked this day yet.", true);
  writeToFamilies(emails, { subject: `About tutoring on ${longDate(roster.date)}`, about: `booked for ${longDate(roster.date)}` });
};
$("admin-date-select").onchange = () => {
  pickedAdminDay = true;
  if (!$("log-edit-id")?.value) $("log-date").value = logDay();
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

// ---------- ADMIN: Unified Mailing List (everyone who signed up, minus anyone who left) ----------
function setEmailFilter(filter) {
  activeEmailFilter = filter;
  const map = { all: "email-tab-all", signed_up: "email-tab-signed", waitlist: "email-tab-waitlist", cancelled: "email-tab-cancelled", unsubscribed: "email-tab-unsubscribed" };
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
$("email-tab-unsubscribed").onclick = () => setEmailFilter("unsubscribed");

async function loadAdminMailingList() {
  try {
    const [allBookings] = await Promise.all([dbGetAllBookings(), loadRegisteredAccounts()]);
    const choices = new Map(); // email -> true once they unsubscribed, false if they came back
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
      if (w.status === "preference") {
        choices.set(email, Boolean(w.unsubscribed));
        return;
      }
      if (isQueueRecord(w)) { // waiting for a full time; the entry itself is never re-tagged
        if (!isQueued(w) || contacts.has(email)) return;
        contacts.set(email, {
          email, parentName: w.parentName || "Parent", status: "waitlist",
          students: new Set(w.studentName ? [`${w.studentName}${w.grade ? ` (Gr. ${w.grade})` : ""}`] : []),
          details: [`Waiting for ${blockLabel(w.time)} PM`], waitlistDocIds: [w.id]
        });
        return;
      }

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

    // Pass 3: everyone else who signed up, through an account or an earlier booking
    const addMember = (rawEmail, name, detail) => {
      const email = (rawEmail || "").trim().toLowerCase();
      if (!email || contacts.has(email)) return;
      contacts.set(email, { email, parentName: name || "Parent", status: "member", students: new Set(), details: [detail], waitlistDocIds: [] });
    };
    registeredAccounts.forEach((u) => {
      addMember(u.email, u.name || u.displayName, "Has an account");
      const email = (u.email || "").trim().toLowerCase();
      if (u.onMailingList === false && !choices.has(email)) choices.set(email, true); // turned off in settings before
    });
    allBookings.forEach((b) => {
      if (b.type !== "mailing_list" && b.type !== "sat_request" && b.type !== "tutor_application") addMember(b.parentEmail, b.parentName, "Booked before");
    });
    choices.forEach((left, email) => {
      if (!left) return;
      addMember(email, "", "");
      contacts.get(email).status = "unsubscribed";
    });

    const statusOrder = { signed_up: 0, waitlist: 1, member: 2, cancelled: 3, unsubscribed: 4 };
    latestMailingList = Array.from(contacts.values()).sort((a, b) => {
      if (a.status !== b.status) return (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
      return a.email.localeCompare(b.email);
    });

    const signedCount = latestMailingList.filter((c) => c.status === "signed_up").length;
    const waitlistCount = latestMailingList.filter((c) => c.status === "waitlist").length;
    const cancelledCount = latestMailingList.filter((c) => c.status === "cancelled").length;
    const unsubscribedCount = latestMailingList.filter((c) => c.status === "unsubscribed").length;
    const onListCount = latestMailingList.length - unsubscribedCount;
    $("email-count-all").textContent = `(${onListCount})`;
    $("email-count-unsubscribed").textContent = `(${unsubscribedCount})`;
    $("email-count-signed").textContent = `(${signedCount})`;
    $("email-count-waitlist").textContent = `(${waitlistCount})`;
    if ($("email-count-cancelled")) $("email-count-cancelled").textContent = `(${cancelledCount})`;
    const tabBadge = $("admin-emails-count");
    if (tabBadge) {
      tabBadge.textContent = String(onListCount);
      tabBadge.classList.toggle("hidden", onListCount === 0);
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
  if (activeEmailFilter === "unsubscribed") return latestMailingList.filter((c) => c.status === "unsubscribed");
  return latestMailingList.filter((c) => c.status !== "unsubscribed");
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
  $("copy-waitlist-btn").classList.toggle("hidden", activeEmailFilter === "unsubscribed"); // nobody should be emailing them
  $("copy-waitlist-btn").textContent = copyLabels[activeEmailFilter] || "Copy Emails";

  if (!list.length) {
    const emptyMsg = activeEmailFilter === "signed_up"
      ? "No signed-up families yet."
      : activeEmailFilter === "waitlist"
        ? "No families currently on the waitlist."
        : activeEmailFilter === "cancelled"
          ? "No cancelled bookings yet."
          : activeEmailFilter === "unsubscribed"
          ? "Nobody has unsubscribed."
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
        : c.status === "unsubscribed"
        ? `<span class="tag-cancelled">Unsubscribed</span>`
        : c.status === "member"
        ? ""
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
    if (latestMailingList.some((c) => c.email === email && c.status === "unsubscribed")) {
      setMsg("admin-add-email-status", `${email} unsubscribed. Only they can rejoin, from their settings or the link in our emails.`, true);
      return;
    }
    const already = latestMailingList.some((c) => c.email === email && c.status !== "member")
      || existingList.some((d) => d.status !== "preference" && (d.parentEmail || "").trim().toLowerCase() === email);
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

// ---------- ADMIN: Quick Session Log + Shift Attendance (1–3 / 3–5 PM), Totals, Leaderboard & CSV ----------
const KNOWN_SPARK_TUTORS = [
  "Adil Ozturk",
  "Andrew Ryan",
  "Avi Dhaliwal",
  "Brady Lin",
  "Colin Campbell",
  "Elijah Matthews",
  "Finn Tofigh",
  "Jacob Lee",
  "Jake Ryan",
  "Jakub Halasko",
  "Joel Park",
  "Johnanathan Kim",
  "Nehemiah Shin",
  "Olivia Ahn",
  "Reed Rimmer",
  "Sam Patoski",
  "Sankarsh Velga",
  "Somesh Ambarkar",
  "Tej Dhaliwal",
  "Upraj Mata"
];

// 15-minute increments from 1:00 PM (780 mins) to 5:00 PM (1020 mins)
const QUARTER_TIMES = (() => {
  const list = [];
  for (let mins = 13 * 60; mins <= 17 * 60; mins += 15) {
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const h12 = ((h24 + 11) % 12) + 1;
    list.push({ mins, label: `${h12}:${String(m).padStart(2, "0")} PM` });
  }
  return list;
})();

const SHIFT_BOUNDS = {
  "1-3": { startMins: 13 * 60, endMins: 15 * 60, label: "1–3 PM" },
  "3-5": { startMins: 15 * 60, endMins: 17 * 60, label: "3–5 PM" }
};

let activeLogMode = "session"; // 'session' | 'shift'
let activeLbFilter = "all"; // 'all' | 'sessions' | 'shifts'
let activeHistFilter = "all"; // 'all' | 'sessions' | 'shifts'
let sessionSelectedTutors = new Set(); // normalized names
let shiftAttendanceMap = new Map(); // normalizedName -> { name, present, partial, startMins, endMins }
let extraLogTutors = []; // extra names added via "Other"

function minsToLabel(mins) {
  const hit = QUARTER_TIMES.find((t) => t.mins === Number(mins));
  if (hit) return hit.label;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  return `${((h24 + 11) % 12) + 1}:${String(m).padStart(2, "0")} PM`;
}

function fmtHours(h) {
  const n = Math.round((Number(h) || 0) * 100) / 100;
  if (n === 0) return "0 hrs";
  if (n === 0.25) return "15 min";
  if (n === 0.5) return "30 min";
  if (n === 0.75) return "45 min";
  if (n === 1) return "1 hr";
  return `${n % 1 === 0 ? n.toFixed(0) : Number(n.toFixed(2))} hrs`;
}

function getKnownTutorRoster() {
  const byKey = new Map();
  const add = (rawName, role = "Tutor", photo = "") => {
    const name = String(rawName || "").trim();
    const key = name.toLowerCase();
    if (!key) return;
    if (!byKey.has(key)) byKey.set(key, { key, name, role, photo });
    else if (photo && !byKey.get(key).photo) byKey.get(key).photo = photo;
  };
  // 1. Active Team members (with photos)
  resolveTeamList(allTeamMembers).forEach((m) => add(m.name, m.group === "executive" ? "Executive" : "Tutor", m.photoDataUrl || ""));
  // 2. Built-in Spark Tutoring tutor list
  KNOWN_SPARK_TUTORS.forEach((n) => add(n, "Tutor"));
  // 3. Any tutors from past logs
  allSessionLogs.forEach((log) => (log.tutors || []).forEach((t) => add(t.name, "Tutor")));
  // 4. Any unlisted tutors added during this session
  extraLogTutors.forEach((n) => add(n, "Added"));
  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function setLogMode(mode) {
  activeLogMode = mode === "shift" ? "shift" : "session";
  const isShift = activeLogMode === "shift";
  $("log-mode-session")?.classList.toggle("active", !isShift);
  $("log-mode-shift")?.classList.toggle("active", isShift);
  $("log-mode-session")?.setAttribute("aria-selected", String(!isShift));
  $("log-mode-shift")?.setAttribute("aria-selected", String(isShift));
  $("admin-log-form")?.classList.toggle("hidden", isShift);
  $("admin-shift-form")?.classList.toggle("hidden", !isShift);
  if (isShift) renderShiftTutorPicker();
  else renderSessionTutorPicker();
}

if ($("log-mode-session")) $("log-mode-session").onclick = () => setLogMode("session");
if ($("log-mode-shift")) $("log-mode-shift").onclick = () => setLogMode("shift");

// Populate 15-min start/end dropdowns for Quick Session Log
function initSessionTimeSelects() {
  const startSel = $("log-start");
  const endSel = $("log-end");
  if (!startSel || !endSel) return;
  if (!startSel.options.length) {
    startSel.innerHTML = QUARTER_TIMES.slice(0, -1).map((t) => `<option value="${t.mins}">${t.label}</option>`).join("");
    startSel.value = String(13 * 60); // 1:00 PM
  }
  syncSessionEndOptions(14 * 60); // default 1 hr (2:00 PM)
}

function syncSessionEndOptions(preferredEndMins = null) {
  const startSel = $("log-start");
  const endSel = $("log-end");
  if (!startSel || !endSel) return;
  const startMins = Number(startSel.value) || 13 * 60;
  const prevEnd = preferredEndMins ?? (Number(endSel.value) || startMins + 60);
  const validEnds = QUARTER_TIMES.filter((t) => t.mins > startMins);
  endSel.innerHTML = validEnds.map((t) => `<option value="${t.mins}">${t.label}</option>`).join("");
  const chosen = validEnds.some((t) => t.mins === prevEnd) ? prevEnd : (validEnds.find((t) => t.mins === startMins + 60) || validEnds[0])?.mins;
  if (chosen) endSel.value = String(chosen);
  updateSessionDurPreview();
}

// Every 30-minute group counts as 1 session, rounding up (e.g. 30 min = 1, 45 min = 2, 1 hr = 2).
function toSessionBlocks(val, isHours = false) {
  const mins = isHours ? Math.round((Number(val) || 0) * 60) : Math.round(Number(val) || 0);
  return Math.max(1, Math.ceil(mins / 30));
}

function fmtSessionBlocks(blocks) {
  const n = Math.max(1, Number(blocks) || 1);
  return `${n} ${n === 1 ? "session" : "sessions"}`;
}

function updateSessionDurPreview() {
  const startMins = Number($("log-start")?.value) || 13 * 60;
  const endMins = Number($("log-end")?.value) || startMins + 60;
  const diff = Math.max(0, endMins - startMins);
  const blocks = toSessionBlocks(diff, false);
  const hrs = blocks / 2;
  if ($("log-dur-preview")) $("log-dur-preview").textContent = `${fmtSessionBlocks(blocks)} · ${fmtHours(hrs)}`;
  document.querySelectorAll("[data-quick-dur]").forEach((b) => {
    b.classList.toggle("is-active", Number(b.dataset.quickDur) === diff);
  });
  updateSessionLiveSummary();
}

function updateSessionLiveSummary() {
  const el = $("log-live-summary");
  if (!el) return;
  const st1 = ($("log-student")?.value || "").trim();
  const isTwo = $("log-two-on-one")?.value === "yes";
  const st2 = isTwo ? ($("log-student2")?.value || "").trim() : "";
  const startMins = Number($("log-start")?.value) || 13 * 60;
  const endMins = Number($("log-end")?.value) || startMins + 60;
  const blocks = toSessionBlocks(Math.max(0, endMins - startMins), false);
  const count = sessionSelectedTutors.size;
  if (!st1 && !count) {
    el.textContent = "Pick a student and tutor to log";
    return;
  }
  const who = [st1 || "Student", st2].filter(Boolean).join(" & ");
  el.textContent = `${who} · ${minsToLabel(startMins)}–${minsToLabel(endMins)} (${fmtSessionBlocks(blocks)}) · ${count} tutor${count === 1 ? "" : "s"}`;
}

function setTwoOnOne(yes) {
  if ($("log-two-on-one")) $("log-two-on-one").value = yes ? "yes" : "no";
  $("log-student2-wrap")?.classList.toggle("hidden", !yes);
  if ($("log-student2")) $("log-student2").required = yes;
  const btn = $("log-two-toggle");
  if (btn) {
    btn.setAttribute("aria-pressed", String(yes));
    btn.classList.toggle("is-active", yes);
    btn.textContent = yes ? "− Remove 2nd student" : "+ 2nd student (2-on-1)";
  }
  updateSessionLiveSummary();
}

function setShiftBlock(val) {
  const block = val === "3-5" ? "3-5" : "1-3";
  if ($("shift-block")) $("shift-block").value = block;
  document.querySelectorAll("[data-shift-pick]").forEach((b) => {
    const on = b.dataset.shiftPick === block;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  const bounds = SHIFT_BOUNDS[block];
  shiftAttendanceMap.forEach((v) => {
    if (!v.partial) {
      v.startMins = bounds.startMins;
      v.endMins = bounds.endMins;
    } else {
      v.startMins = Math.max(bounds.startMins, Math.min(bounds.endMins - 15, v.startMins));
      v.endMins = Math.max(v.startMins + 15, Math.min(bounds.endMins, v.endMins));
    }
  });
  renderShiftTutorPicker();
}

if ($("log-start")) $("log-start").onchange = () => syncSessionEndOptions();
if ($("log-end")) $("log-end").onchange = updateSessionDurPreview;
if ($("log-student")) $("log-student").oninput = updateSessionLiveSummary;
if ($("log-student2")) $("log-student2").oninput = updateSessionLiveSummary;

document.querySelectorAll("[data-quick-dur]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const startMins = Number($("log-start")?.value) || 13 * 60;
    const add = Number(btn.dataset.quickDur) || 60;
    const target = Math.min(17 * 60, startMins + add);
    syncSessionEndOptions(target);
  });
});

if ($("log-two-toggle")) {
  $("log-two-toggle").onclick = () => setTwoOnOne($("log-two-on-one")?.value !== "yes");
}

if ($("shift-lead")) {
  $("shift-lead").onchange = () => {
    const other = $("shift-lead").value === "__other__";
    $("shift-lead-other-wrap")?.classList.toggle("hidden", !other);
    if ($("shift-lead-other")) $("shift-lead-other").required = other;
  };
}

document.querySelectorAll("[data-shift-pick]").forEach((btn) => {
  btn.addEventListener("click", () => setShiftBlock(btn.dataset.shiftPick));
});

if ($("log-extra-name")) {
  $("log-extra-name").oninput = () => renderSessionTutorPicker();
  $("log-extra-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      $("log-extra-add-btn")?.click();
    }
  });
}

function renderSessionTutorPicker() {
  const wrap = $("log-tutor-picker");
  if (!wrap) return;
  const q = ($("log-extra-name")?.value || "").trim().toLowerCase();
  const roster = getKnownTutorRoster().filter((t) => !q || t.name.toLowerCase().includes(q) || sessionSelectedTutors.has(t.key));
  wrap.innerHTML = roster.length
    ? roster.map((t) => {
        const on = sessionSelectedTutors.has(t.key);
        return `
          <button type="button" class="log-pill${on ? " is-checked" : ""}" data-sess-tutor="${esc(t.key)}" aria-pressed="${on}">
            <span>${esc(t.name)}</span>
          </button>
        `;
      }).join("")
    : `<span style="font-size:13.5px;color:var(--muted);">No match — click <strong>+ Add</strong> to add "${esc($("log-extra-name").value.trim())}".</span>`;
  wrap.querySelectorAll("[data-sess-tutor]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.sessTutor;
      if (sessionSelectedTutors.has(k)) sessionSelectedTutors.delete(k);
      else sessionSelectedTutors.add(k);
      renderSessionTutorPicker();
    };
  });
  if ($("log-tutor-count")) {
    const n = sessionSelectedTutors.size;
    $("log-tutor-count").textContent = `${n} selected`;
    $("log-tutor-count").classList.toggle("has-items", n > 0);
  }
  updateSessionLiveSummary();
}

function renderShiftTutorPicker() {
  const wrap = $("shift-tutor-picker");
  if (!wrap) return;
  const shiftKey = $("shift-block")?.value || "1-3";
  const bounds = SHIFT_BOUNDS[shiftKey] || SHIFT_BOUNDS["1-3"];
  const shiftTimes = QUARTER_TIMES.filter((t) => t.mins >= bounds.startMins && t.mins <= bounds.endMins);
  const roster = getKnownTutorRoster();

  const presentList = Array.from(shiftAttendanceMap.values()).filter((v) => v.present);
  const totalShiftHrs = Math.round(presentList.reduce((s, v) => s + Math.max(0.25, (v.endMins - v.startMins) / 60), 0) * 100) / 100;
  if ($("shift-tutor-count")) {
    $("shift-tutor-count").textContent = `${presentList.length} present`;
    $("shift-tutor-count").classList.toggle("has-items", presentList.length > 0);
  }
  if ($("shift-live-summary")) {
    $("shift-live-summary").textContent = `${bounds.label} shift · ${presentList.length} tutor${presentList.length === 1 ? "" : "s"} (${fmtHours(totalShiftHrs)})`;
  }

  wrap.innerHTML = roster.map((t) => {
    const st = shiftAttendanceMap.get(t.key) || {
      name: t.name,
      present: false,
      partial: false,
      startMins: bounds.startMins,
      endMins: bounds.endMins
    };
    const hrs = st.present ? Math.max(0.25, (st.endMins - st.startMins) / 60) : 0;
    const partialControls = st.present && st.partial ? `
      <div class="shift-partial-row">
        <select data-shift-start="${esc(t.key)}" aria-label="${esc(t.name)} arrival time">
          ${shiftTimes.slice(0, -1).map((opt) => `<option value="${opt.mins}"${opt.mins === st.startMins ? " selected" : ""}>${opt.label}</option>`).join("")}
        </select>
        <span>to</span>
        <select data-shift-end="${esc(t.key)}" aria-label="${esc(t.name)} departure time">
          ${shiftTimes.filter((opt) => opt.mins > st.startMins).map((opt) => `<option value="${opt.mins}"${opt.mins === st.endMins ? " selected" : ""}>${opt.label}</option>`).join("")}
        </select>
      </div>
    ` : "";
    return `
      <div class="log-tutor-row shift-tutor-row${st.present ? " is-checked" : ""}" data-tutor-key="${esc(t.key)}" data-tutor-name="${esc(t.name)}">
        <div class="shift-tutor-top">
          <label class="log-tutor-check">
            <input type="checkbox" data-shift-toggle="${esc(t.key)}" ${st.present ? "checked" : ""}>
            <span><strong>${esc(t.name)}</strong><small>${st.present ? (st.partial ? `${minsToLabel(st.startMins)}–${minsToLabel(st.endMins)} (${fmtHours(hrs)})` : `Full shift (${fmtHours(hrs)})`) : t.role}</small></span>
          </label>
          ${st.present ? `<button type="button" class="log-dur-btn${st.partial ? " is-active" : ""}" data-shift-partial="${esc(t.key)}">${st.partial ? "Full shift" : "Late/early"}</button>` : ""}
        </div>
        ${partialControls}
      </div>
    `;
  }).join("");

  wrap.querySelectorAll("[data-shift-toggle]").forEach((cb) => {
    cb.onchange = () => {
      const k = cb.dataset.shiftToggle;
      const name = cb.closest(".log-tutor-row")?.dataset.tutorName || k;
      const prev = shiftAttendanceMap.get(k);
      shiftAttendanceMap.set(k, {
        name,
        present: cb.checked,
        partial: prev?.partial || false,
        startMins: prev?.partial ? prev.startMins : bounds.startMins,
        endMins: prev?.partial ? prev.endMins : bounds.endMins
      });
      renderShiftTutorPicker();
    };
  });

  wrap.querySelectorAll("[data-shift-partial]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.shiftPartial;
      const prev = shiftAttendanceMap.get(k);
      if (!prev) return;
      const nextPartial = !prev.partial;
      shiftAttendanceMap.set(k, {
        ...prev,
        partial: nextPartial,
        startMins: bounds.startMins,
        endMins: bounds.endMins
      });
      renderShiftTutorPicker();
    };
  });

  wrap.querySelectorAll("[data-shift-start]").forEach((sel) => {
    sel.onchange = () => {
      const k = sel.dataset.shiftStart;
      const prev = shiftAttendanceMap.get(k);
      if (!prev) return;
      const startMins = Number(sel.value);
      const endMins = Math.max(startMins + 15, prev.endMins);
      shiftAttendanceMap.set(k, { ...prev, startMins, endMins: Math.min(bounds.endMins, endMins) });
      renderShiftTutorPicker();
    };
  });

  wrap.querySelectorAll("[data-shift-end]").forEach((sel) => {
    sel.onchange = () => {
      const k = sel.dataset.shiftEnd;
      const prev = shiftAttendanceMap.get(k);
      if (!prev) return;
      shiftAttendanceMap.set(k, { ...prev, endMins: Number(sel.value) });
      renderShiftTutorPicker();
    };
  });
}

if ($("log-extra-add-btn")) {
  $("log-extra-add-btn").onclick = () => {
    const name = ($("log-extra-name")?.value || "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (!extraLogTutors.some((n) => n.toLowerCase() === key)) extraLogTutors.push(name);
    sessionSelectedTutors.add(key);
    $("log-extra-name").value = "";
    renderSessionTutorPicker();
  };
}

if ($("shift-extra-add-btn")) {
  $("shift-extra-add-btn").onclick = () => {
    const name = ($("shift-extra-name")?.value || "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    const bounds = SHIFT_BOUNDS[$("shift-block")?.value || "1-3"] || SHIFT_BOUNDS["1-3"];
    if (!extraLogTutors.some((n) => n.toLowerCase() === key)) extraLogTutors.push(name);
    shiftAttendanceMap.set(key, { name, present: true, partial: false, startMins: bounds.startMins, endMins: bounds.endMins });
    $("shift-extra-name").value = "";
    renderShiftTutorPicker();
  };
}

function resetQuickSessionForm() {
  $("admin-log-form")?.reset();
  if ($("log-edit-id")) $("log-edit-id").value = "";
  if ($("log-date")) $("log-date").value = logDay();
  setTwoOnOne(false);
  sessionSelectedTutors = new Set();
  initSessionTimeSelects();
  renderSessionTutorPicker();
  if ($("log-submit-btn")) $("log-submit-btn").textContent = "Submit Session";
  $("log-cancel-edit-btn")?.classList.add("hidden");
}

function resetShiftForm() {
  $("admin-shift-form")?.reset();
  if ($("shift-edit-id")) $("shift-edit-id").value = "";
  $("shift-lead-other-wrap")?.classList.add("hidden");
  if ($("shift-lead-other")) $("shift-lead-other").required = false;
  shiftAttendanceMap = new Map();
  setShiftBlock("1-3");
  if ($("shift-submit-btn")) $("shift-submit-btn").textContent = "Submit Shift Attendance";
  $("shift-cancel-edit-btn")?.classList.add("hidden");
}

if ($("log-cancel-edit-btn")) $("log-cancel-edit-btn").onclick = () => { resetQuickSessionForm(); setMsg("admin-log-status", ""); };
if ($("shift-cancel-edit-btn")) $("shift-cancel-edit-btn").onclick = () => { resetShiftForm(); setMsg("admin-log-status", ""); };

function startEditLogEntry(entry) {
  if (!entry) return;
  if (entry.type === "shift_log") {
    setLogMode("shift");
    if ($("shift-edit-id")) $("shift-edit-id").value = entry.id;
    const block = entry.shiftBlock === "3-5" ? "3-5" : "1-3";
    const leadOpts = Array.from($("shift-lead")?.options || []).map((o) => o.value);
    if (leadOpts.includes(entry.shiftLead)) {
      $("shift-lead").value = entry.shiftLead;
      $("shift-lead-other-wrap")?.classList.add("hidden");
    } else {
      $("shift-lead").value = "__other__";
      $("shift-lead-other-wrap")?.classList.remove("hidden");
      $("shift-lead-other").value = entry.shiftLead || "";
    }
    if ($("shift-date")) $("shift-date").value = entry.date || "";
    if ($("shift-notes")) $("shift-notes").value = entry.notes || "";
    const bounds = SHIFT_BOUNDS[block];
    shiftAttendanceMap = new Map();
    (entry.tutors || []).forEach((t) => {
      const name = (t.name || "").trim();
      const key = name.toLowerCase();
      if (!key) return;
      const sm = Number(t.startMins) || bounds.startMins;
      const em = Number(t.endMins) || bounds.endMins;
      shiftAttendanceMap.set(key, {
        name,
        present: true,
        partial: sm !== bounds.startMins || em !== bounds.endMins,
        startMins: sm,
        endMins: em
      });
    });
    setShiftBlock(block);
    if ($("shift-submit-btn")) $("shift-submit-btn").textContent = "Save Shift";
    $("shift-cancel-edit-btn")?.classList.remove("hidden");
  } else {
    setLogMode("session");
    if ($("log-edit-id")) $("log-edit-id").value = entry.id;
    if ($("log-student")) $("log-student").value = entry.studentName || "";
    if ($("log-subject")) $("log-subject").value = entry.subject || "";
    if ($("log-date")) $("log-date").value = entry.date || toYMD(new Date());
    const isTwo = Boolean(entry.twoOnOne);
    setTwoOnOne(isTwo);
    if ($("log-student2")) $("log-student2").value = entry.studentName2 || "";
    initSessionTimeSelects();
    if (entry.startMins) $("log-start").value = String(entry.startMins);
    syncSessionEndOptions(entry.endMins || (Number($("log-start").value) + 60));
    if ($("log-notes")) $("log-notes").value = entry.notes || "";
    sessionSelectedTutors = new Set((entry.tutors || []).map((t) => (t.name || "").trim().toLowerCase()).filter(Boolean));
    renderSessionTutorPicker();
    if ($("log-submit-btn")) $("log-submit-btn").textContent = "Save Session";
    $("log-cancel-edit-btn")?.classList.remove("hidden");
  }
  $("admin-log-add")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Submit Mode 1: Quick Session Log
if ($("admin-log-form")) {
  $("admin-log-form").onsubmit = async (e) => {
    e.preventDefault();
    const editId = ($("log-edit-id")?.value || "").trim();
    const studentName = ($("log-student")?.value || "").trim();
    const twoOnOne = $("log-two-on-one")?.value === "yes";
    const studentName2 = twoOnOne ? ($("log-student2")?.value || "").trim() : "";
    const subject = ($("log-subject")?.value || "").trim();
    const date = ($("log-date")?.value || "").trim() || toYMD(new Date());
    const startMins = Number($("log-start")?.value) || 13 * 60;
    const endMins = Number($("log-end")?.value) || startMins + 60;
    const notes = ($("log-notes")?.value || "").trim();

    if (!studentName || !subject) {
      setMsg("admin-log-status", "Please enter the student name and subject / activity.", true);
      return;
    }
    if (twoOnOne && !studentName2) {
      setMsg("admin-log-status", "Please enter the second student's name for a 2-on-1 session.", true);
      return;
    }
    if (endMins <= startMins) {
      setMsg("admin-log-status", "End time must be later than start time.", true);
      return;
    }

    const rosterByKey = new Map(getKnownTutorRoster().map((t) => [t.key, t.name]));
    const durationHours = toSessionBlocks(endMins - startMins, false) / 2;
    const tutors = Array.from(sessionSelectedTutors)
      .map((k) => ({ name: rosterByKey.get(k) || k, hours: durationHours, startMins, endMins }))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (!tutors.length) {
      setMsg("admin-log-status", "Please select at least one tutor who helped.", true);
      return;
    }

    const totalHours = Math.round(tutors.reduce((sum, t) => sum + t.hours, 0) * 100) / 100;
    const isEditing = Boolean(editId);
    const existing = allSessionLogs.find((l) => l.id === editId);
    const id = isEditing ? editId : `log_${Date.now()}`;
    const entry = {
      ...(existing || {}),
      id,
      type: "session_log",
      date,
      studentName,
      studentName2,
      twoOnOne,
      studentsCount: twoOnOne ? 2 : 1,
      subject,
      startMins,
      endMins,
      startTime: minsToLabel(startMins),
      endTime: minsToLabel(endMins),
      durationHours,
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
      if (!previewMode && db) await dbSetSessionDoc(id, entry, false);
      resetQuickSessionForm();
      setMsg(
        "admin-log-status",
        isEditing
          ? `Updated session for ${studentName} (${minsToLabel(startMins)}–${minsToLabel(endMins)}).`
          : `Logged ${studentName}${twoOnOne ? ` & ${studentName2}` : ""} · ${minsToLabel(startMins)}–${minsToLabel(endMins)} (${fmtHours(durationHours)} each for ${tutors.length} tutor${tutors.length === 1 ? "" : "s"}).`
      );
      renderAdminSessionLogs();
    } catch (err) {
      setMsg("admin-log-status", "Could not save session: " + err.message, true);
    }
  };
}

// Submit Mode 2: Shift Attendance Log (1–3 PM / 3–5 PM)
if ($("admin-shift-form")) {
  $("admin-shift-form").onsubmit = async (e) => {
    e.preventDefault();
    const editId = ($("shift-edit-id")?.value || "").trim();
    const shiftBlock = $("shift-block")?.value === "3-5" ? "3-5" : "1-3";
    const bounds = SHIFT_BOUNDS[shiftBlock];
    const leadSel = $("shift-lead")?.value || "";
    const shiftLead = leadSel === "__other__" ? ($("shift-lead-other")?.value || "").trim() : leadSel;
    const date = ($("shift-date")?.value || "").trim() || toYMD(new Date());
    const notes = ($("shift-notes")?.value || "").trim();

    if (!shiftLead) {
      setMsg("admin-log-status", "Please select or enter the shift lead.", true);
      return;
    }

    const tutors = Array.from(shiftAttendanceMap.values())
      .filter((t) => t.present && t.name)
      .map((t) => {
        const sm = t.partial ? t.startMins : bounds.startMins;
        const em = t.partial ? t.endMins : bounds.endMins;
        const hours = Math.round(((em - sm) / 60) * 100) / 100;
        return {
          name: t.name.trim(),
          hours,
          startMins: sm,
          endMins: em,
          partial: Boolean(t.partial && (sm !== bounds.startMins || em !== bounds.endMins))
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    if (!tutors.length) {
      setMsg("admin-log-status", "Please check off at least one tutor who attended this shift.", true);
      return;
    }

    const totalHours = Math.round(tutors.reduce((sum, t) => sum + t.hours, 0) * 100) / 100;
    const isEditing = Boolean(editId);
    const existing = allSessionLogs.find((l) => l.id === editId);
    const id = isEditing ? editId : `shift_${Date.now()}`;
    const entry = {
      ...(existing || {}),
      id,
      type: "shift_log",
      date,
      shiftBlock,
      shiftLabel: bounds.label,
      shiftLead,
      startMins: bounds.startMins,
      endMins: bounds.endMins,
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
      if (!previewMode && db) await dbSetSessionDoc(id, entry, false);
      resetShiftForm();
      setMsg(
        "admin-log-status",
        isEditing
          ? `Updated ${bounds.label} shift on ${formatDateLabel(date)}.`
          : `Logged ${bounds.label} shift (${formatDateLabel(date)}) — ${tutors.length} tutor${tutors.length === 1 ? "" : "s"}, ${fmtHours(totalHours)} total.`
      );
      renderAdminSessionLogs();
    } catch (err) {
      setMsg("admin-log-status", "Could not save shift attendance: " + err.message, true);
    }
  };
}

function setLeaderboardFilter(f) {
  activeLbFilter = f;
  [["all", "lb-filter-all"], ["shifts", "lb-filter-shifts"], ["legacy", "lb-filter-legacy"]].forEach(([k, id]) => {
    $(id)?.classList.toggle("active", k === f);
  });
  renderAdminSessionLogs();
}
if ($("lb-filter-all")) $("lb-filter-all").onclick = () => setLeaderboardFilter("all");
if ($("lb-filter-shifts")) $("lb-filter-shifts").onclick = () => setLeaderboardFilter("shifts");
if ($("lb-filter-legacy")) $("lb-filter-legacy").onclick = () => setLeaderboardFilter("legacy");

function setHistoryFilter(f) {
  activeHistFilter = f;
  [["all", "hist-filter-all"], ["sessions", "hist-filter-sessions"], ["shifts", "hist-filter-shifts"]].forEach(([k, id]) => {
    $(id)?.classList.toggle("active", k === f);
  });
  renderAdminSessionLogs();
}
if ($("hist-filter-all")) $("hist-filter-all").onclick = () => setHistoryFilter("all");
if ($("hist-filter-sessions")) $("hist-filter-sessions").onclick = () => setHistoryFilter("sessions");
if ($("hist-filter-shifts")) $("hist-filter-shifts").onclick = () => setHistoryFilter("shifts");

function computeTutorTotals(logs, filter = "all") {
  const byTutor = new Map();
  const teamByKey = new Map();
  resolveTeamList(allTeamMembers).forEach((m) => {
    const k = (m.name || "").trim().toLowerCase();
    if (k) teamByKey.set(k, m);
  });

  const getOrCreate = (rawName) => {
    const name = String(rawName || "").trim();
    const key = name.toLowerCase();
    if (!key) return null;
    if (!byTutor.has(key)) {
      byTutor.set(key, {
        key,
        name: teamByKey.get(key)?.name || name,
        photo: teamByKey.get(key)?.photoDataUrl || "",
        legacyHours: 0,
        sessionCount: 0,
        shiftHours: 0,
        shiftCount: 0,
        totalHours: 0,
        lastDate: ""
      });
    }
    return byTutor.get(key);
  };

  // 1. Seed legacy baseline hours
  LEGACY_TUTOR_HOURS.forEach((entry) => {
    const cur = getOrCreate(entry.name);
    if (!cur) return;
    cur.legacyHours = Math.round((cur.legacyHours + (Number(entry.hours) || 0)) * 100) / 100;
  });

  // 2. Add new shift/outreach hours only (individual sessions are tracked for count, NOT added to tutor time)
  logs.forEach((log) => {
    const isShift = log.type === "shift_log";
    (log.tutors || []).forEach((t) => {
      const cur = getOrCreate(t.name);
      if (!cur) return;
      const hrs = Number(t.hours) || 0;
      if (isShift) {
        cur.shiftHours = Math.round((cur.shiftHours + hrs) * 100) / 100;
        cur.shiftCount += 1;
      } else {
        cur.sessionCount += toSessionBlocks(hrs, true);
      }
      if (log.date && log.date > cur.lastDate) cur.lastDate = log.date;
    });
  });

  const list = Array.from(byTutor.values()).map((cur) => {
    const totalHours = filter === "shifts"
      ? cur.shiftHours
      : filter === "legacy"
        ? cur.legacyHours
        : Math.round((cur.legacyHours + cur.shiftHours) * 100) / 100;
    return { ...cur, totalHours };
  }).filter((cur) => {
    if (filter === "shifts") return cur.shiftHours > 0;
    if (filter === "legacy") return cur.legacyHours > 0;
    return cur.totalHours > 0;
  });

  return list.sort((a, b) =>
    b.totalHours - a.totalHours || b.shiftCount - a.shiftCount || b.sessionCount - a.sessionCount || a.name.localeCompare(b.name)
  );
}

// Count 30-minute student sessions (rounding up: 45 min = 2 sessions; overlapping tutors on same student/time count once)
function countThirtyMinStudentSessions(logs) {
  const byVisit = new Map();
  logs.filter((l) => l.type !== "shift_log").forEach((l) => {
    const durMins = (l.endMins && l.startMins)
      ? Math.max(15, Number(l.endMins) - Number(l.startMins))
      : Math.round((Number(l.durationHours) || Number(l.totalHours) || 0.5) * 60);
    const blocks = toSessionBlocks(durMins, false);
    const base = `${l.date || ""}|${l.startMins || ""}|${l.endMins || ""}`;
    if (l.studentName) {
      const k = `${base}|${l.studentName.trim().toLowerCase()}`;
      byVisit.set(k, Math.max(byVisit.get(k) || 0, blocks));
    }
    if (l.twoOnOne && l.studentName2) {
      const k2 = `${base}|${l.studentName2.trim().toLowerCase()}`;
      byVisit.set(k2, Math.max(byVisit.get(k2) || 0, blocks));
    }
    if (!l.studentName && l.studentsCount) {
      byVisit.set(`legacy|${l.id}`, blocks * Number(l.studentsCount));
    }
  });
  let sum = 0;
  byVisit.forEach((n) => { sum += n; });
  return sum;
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
    const totals = computeTutorTotals(allSessionLogs, "all");
    if (!totals.length) {
      setMsg("admin-log-status", "Log at least one session or shift before exporting tutor hours.", true);
      return;
    }
    const rows = [
      ["Rank", "Tutor", "Legacy Hours", "New Shift Hours", "Shifts", "Total Tutor Hours", "30-Min Sessions Assisted", "Last Active"],
      ...totals.map((t, idx) => [idx + 1, t.name, t.legacyHours, t.shiftHours, t.shiftCount, t.totalHours, t.sessionCount, t.lastDate])
    ];
    downloadCsv(`spark-tutor-hours-${toYMD(new Date())}.csv`, rows);
    setMsg("admin-log-status", `Exported ${totals.length} tutor total${totals.length === 1 ? "" : "s"} to CSV.`);
  };
}

if ($("log-export-sessions-btn")) {
  $("log-export-sessions-btn").onclick = () => {
    if (!allSessionLogs.length) {
      setMsg("admin-log-status", "No logged sessions or shifts to export yet.", true);
      return;
    }
    const sorted = [...allSessionLogs].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
    const rows = [
      ["Type", "Date", "Time / Shift", "Student(s) / Shift Lead", "Subject", "2-on-1", "30-Min Sessions", "Total Tutor Hours", "Tutors & Times", "Notes"],
      ...sorted.map((s) => {
        const isShift = s.type === "shift_log";
        const timeText = isShift ? (s.shiftLabel || s.shiftBlock) : `${s.startTime || minsToLabel(s.startMins)}–${s.endTime || minsToLabel(s.endMins)}`;
        const who = isShift
          ? `Lead: ${s.shiftLead || ""}`
          : [s.studentName, s.twoOnOne ? s.studentName2 : ""].filter(Boolean).join(" & ");
        const blocks = isShift ? "" : toSessionBlocks(s.durationHours || s.totalHours || 0.5, true);
        const tutorsStr = (s.tutors || []).map((t) =>
          t.partial ? `${t.name} (${minsToLabel(t.startMins)}–${minsToLabel(t.endMins)}, ${fmtHours(t.hours)})` : `${t.name} (${fmtHours(t.hours)})`
        ).join("; ");
        return [isShift ? "Shift" : "Session", s.date || "", timeText, who, s.subject || "", s.twoOnOne ? "Yes" : "No", blocks, Number(s.totalHours) || 0, tutorsStr, s.notes || ""];
      })
    ];
    downloadCsv(`spark-session-log-${toYMD(new Date())}.csv`, rows);
    setMsg("admin-log-status", `Exported ${sorted.length} entry${sorted.length === 1 ? "" : " entries"} to CSV.`);
  };
}

function renderAdminSessionLogs({ prefillIfEmpty = false } = {}) {
  const countEl = $("admin-logs-count");
  if (countEl) {
    countEl.textContent = String(allSessionLogs.length);
    countEl.classList.toggle("hidden", allSessionLogs.length === 0);
  }

  initSessionTimeSelects();
  renderSessionTutorPicker();
  renderShiftTutorPicker();
  if (prefillIfEmpty && $("log-date") && !$("log-date").value && !$("log-edit-id")?.value) {
    $("log-date").value = logDay();
  }

  const allTotals = computeTutorTotals(allSessionLogs, "all");
  const filteredTotals = computeTutorTotals(allSessionLogs, activeLbFilter);
  const shiftLogs = allSessionLogs.filter((l) => l.type === "shift_log");
  const totalThirtyMinSessions = countThirtyMinStudentSessions(allSessionLogs);
  const sessionHours = Math.round((totalThirtyMinSessions / 2) * 100) / 100;
  const legacyHoursTotal = Math.round(LEGACY_TUTOR_HOURS.reduce((s, t) => s + (Number(t.hours) || 0), 0) * 100) / 100;
  const shiftHours = Math.round(shiftLogs.reduce((s, l) => s + (Number(l.totalHours) || 0), 0) * 100) / 100;
  const combinedTutorHours = Math.round((legacyHoursTotal + shiftHours) * 100) / 100;

  if ($("log-stats")) {
    $("log-stats").innerHTML = [
      [fmtHours(sessionHours), "tutoring hrs"],
      [totalThirtyMinSessions, totalThirtyMinSessions === 1 ? "30-min session" : "30-min sessions"],
      [fmtHours(combinedTutorHours), "tutor hrs (legacy + shifts)"],
      [allTotals.length, allTotals.length === 1 ? "active tutor" : "active tutors"],
    ].map(([n, label]) => `<div><dt>${label}</dt><dd>${esc(String(n))}</dd></div>`).join("");
  }

  // Leaderboard & tutor totals
  const boardEl = $("log-leaderboard");
  if (boardEl) {
    if (!filteredTotals.length) {
      boardEl.innerHTML = emptyNote("No tutor hours logged for this filter yet.");
    } else {
      const topHours = Math.max(0.25, filteredTotals[0].totalHours);
      boardEl.innerHTML = `<ol class="log-leader-list">${filteredTotals.map((t, idx) => {
        const rank = idx + 1;
        const pct = Math.min(100, Math.round((t.totalHours / topHours) * 100));
        const parts = [];
        if (t.legacyHours) parts.push(`${fmtHours(t.legacyHours)} legacy`);
        if (t.shiftCount) parts.push(`${t.shiftCount} shift${t.shiftCount === 1 ? "" : "s"} (${fmtHours(t.shiftHours)})`);
        if (t.sessionCount) parts.push(`${fmtSessionBlocks(t.sessionCount)} assisted`);
        if (t.lastDate) parts.push(`Last: ${formatDateLabel(t.lastDate)}`);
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
              <p class="log-leader-sub">${esc(parts.join(" · "))}</p>
            </div>
          </li>
        `;
      }).join("")}</ol>`;
    }
  }

  // Individual sessions & shifts history
  const histEl = $("log-sessions-list");
  if (histEl) {
    const filtered = allSessionLogs.filter((l) => {
      if (activeHistFilter === "sessions") return l.type !== "shift_log";
      if (activeHistFilter === "shifts") return l.type === "shift_log";
      return true;
    });
    if (!filtered.length) {
      histEl.innerHTML = emptyNote("No entries logged yet.");
    } else {
      const sorted = [...filtered].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
      histEl.innerHTML = `<ul class="dash-list">${sorted.map((s) => {
        const isShift = s.type === "shift_log";
        const tutors = s.tutors || [];
        const chips = tutors.map((t) => {
          const detail = t.partial
            ? `${minsToLabel(t.startMins)}–${minsToLabel(t.endMins)} (${fmtHours(t.hours)})`
            : fmtHours(t.hours);
          return `<span class="log-tutor-chip">${esc(t.name)} <b>${esc(detail)}</b></span>`;
        }).join("");
        const durHrs = s.durationHours || s.totalHours || 0.5;
        const blocks = toSessionBlocks(durHrs, true);
        const title = isShift
          ? `${formatDateLabel(s.date)} · ${s.shiftLabel || s.shiftBlock} Shift`
          : `${s.studentName || "Student"}${s.twoOnOne && s.studentName2 ? ` & ${s.studentName2}` : ""} · ${formatDateLabel(s.date)}`;
        const badge = isShift
          ? `<span class="badge-soft">Shift · ${esc(fmtHours(s.totalHours))}</span>`
          : `<span class="badge-soft">${esc(fmtSessionBlocks(blocks))} · ${esc(fmtHours(durHrs))}</span>${s.twoOnOne ? ` <span class="tag-waitlist">2-on-1</span>` : ""}`;
        const meta = isShift
          ? `Shift lead: ${s.shiftLead || "—"} · ${tutors.length} tutor${tutors.length === 1 ? "" : "s"} attended`
          : [
              s.startTime && s.endTime ? `${s.startTime}–${s.endTime}` : "",
              s.subject,
              `${tutors.length} tutor${tutors.length === 1 ? "" : "s"}`
            ].filter(Boolean).join(" · ");
        return `
          <li class="dash-row log-session-item">
            <div class="dash-row-main">
              <strong>${esc(title)}</strong> ${badge}
              <p>${esc(meta)}</p>
              <div class="log-chip-row">${chips}</div>
              ${s.notes ? `<p class="log-session-note">${esc(s.notes)}</p>` : ""}
            </div>
            ${canManageLogs() ? `<div class="dash-row-actions">
              <div class="inline-actions">
                <button class="btn btn-outline btn-sm" type="button" data-log-edit="${esc(s.id)}">Edit</button>
                <button class="link-danger" type="button" data-log-del="${esc(s.id)}" aria-label="Remove log entry">Remove</button>
              </div>
            </div>` : ""}
          </li>
        `;
      }).join("")}</ul>`;

      histEl.querySelectorAll("[data-log-edit]").forEach((btn) => {
        btn.onclick = () => {
          const item = allSessionLogs.find((l) => l.id === btn.dataset.logEdit);
          startEditLogEntry(item);
        };
      });
      histEl.querySelectorAll("[data-log-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
        const id = btn.dataset.logDel;
        const isSeed = SEED_SESSION_LOGS.some((s) => s.id === id);
        const saved = readLS(STORAGE_KEYS.sessionLogs, []);
        if (isSeed) {
          const tombstone = { id, type: "session_log", deleted: true, updatedAt: Date.now() };
          if (!previewMode && db) await dbSetSessionDoc(id, tombstone, false);
          writeLS(STORAGE_KEYS.sessionLogs, [tombstone, ...saved.filter((l) => l.id !== id)]);
        } else {
          if (!previewMode && db) await dbDeleteSessionDoc(id);
          writeLS(STORAGE_KEYS.sessionLogs, saved.filter((l) => l.id !== id));
        }
        allSessionLogs = allSessionLogs.filter((l) => l.id !== id);
        if ($("log-edit-id")?.value === id) resetQuickSessionForm();
        if ($("shift-edit-id")?.value === id) resetShiftForm();
        setMsg("admin-log-status", "Entry removed.");
        renderAdminSessionLogs();
      }, removing("admin-log-status")));
    }
  }

  renderFastRosterLog();
}

// ---------- 1-Tap Fast Log from Today's Roster + Shift Auto-Check ----------
async function renderFastRosterLog() {
  const wrap = $("log-fast-roster");
  if (!wrap) return;
  if (!canManageLogs()) return; // only they see the log form
  const date = logDay();
  if ($("log-fast-sub")) {
    $("log-fast-sub").textContent = `Booked students for ${formatDateLabel(date)} — pick a tutor and tap Log to record in one click.`;
  }

  let bookings = [];
  try {
    bookings = await getActiveTutoringBookingsForDate(date);
  } catch {
    wrap.innerHTML = emptyNote("Couldn’t load today’s booked roster. You can still log manually below.");
    return;
  }

  if (!bookings.length) {
    wrap.innerHTML = emptyNote(`No students booked for ${formatDateLabel(date)} yet. Use the Quick Session Log below for walk-ins.`);
    return;
  }

  // Group consecutive 30-min slots per student into a single appointment row
  const byStudent = new Map();
  bookings.sort(byTime).forEach((b) => {
    const key = studentKey(b);
    const slotIdx = TIME_SLOTS.indexOf(b.time);
    const startMins = slotIdx >= 0 ? 13 * 60 + slotIdx * 30 : 13 * 60;
    const endMins = startMins + 30;
    const cur = byStudent.get(key) || {
      studentName: (b.studentName || "Student").trim(),
      subject: b.subject || "Tutoring",
      startMins,
      endMins,
      note: b.topic || b.note || ""
    };
    cur.startMins = Math.min(cur.startMins, startMins);
    cur.endMins = Math.max(cur.endMins, endMins);
    byStudent.set(key, cur);
  });

  const roster = getKnownTutorRoster();
  const myName = (userProfile?.name || "").trim().toLowerCase();
  const defaultTutor = roster.find((t) => t.key === myName)?.name || roster[0]?.name || "";
  const tutorOpts = roster.map((t) => `<option value="${esc(t.name)}"${t.name === defaultTutor ? " selected" : ""}>${esc(t.name)}</option>`).join("");

  const items = Array.from(byStudent.values()).sort((a, b) => a.startMins - b.startMins || a.studentName.localeCompare(b.studentName));
  wrap.innerHTML = `<ul class="dash-list">${items.map((item, idx) => {
    const durHrs = Math.round(((item.endMins - item.startMins) / 60) * 100) / 100;
    const already = allSessionLogs.find((l) =>
      l.type !== "shift_log" &&
      l.date === date &&
      (l.studentName || "").trim().toLowerCase() === item.studentName.toLowerCase() &&
      Number(l.startMins) === item.startMins
    );
    const timeRange = `${minsToLabel(item.startMins)}–${minsToLabel(item.endMins)}`;
    return `
      <li class="dash-row fast-roster-row${already ? " is-logged" : ""}">
        <div class="dash-row-main">
          <strong>${esc(item.studentName)}</strong>
          <span class="badge-soft">${esc(timeRange)} (${esc(fmtHours(durHrs))})</span>
          <p>${esc(item.subject)}${item.note ? ` · ${esc(item.note)}` : ""}</p>
        </div>
        <div class="dash-row-actions fast-roster-actions">
          ${already
            ? `<span class="tag-signed-up">Logged ✓ (${esc((already.tutors || []).map((t) => t.name).join(", "))})</span>`
            : `<select class="fast-tutor-sel" data-fast-sel="${idx}" aria-label="Tutor for ${esc(item.studentName)}">${tutorOpts}</select>
               <button class="btn btn-sm" type="button" data-fast-log="${idx}">Log ${esc(fmtHours(durHrs))} ✓</button>`}
        </div>
      </li>
    `;
  }).join("")}</ul>`;

  wrap.querySelectorAll("[data-fast-log]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.dataset.fastLog);
      const item = items[idx];
      const tutorName = wrap.querySelector(`[data-fast-sel="${idx}"]`)?.value || "";
      if (!item || !tutorName) return;
      btn.disabled = true;
      btn.textContent = "Logging…";
      const durHrs = Math.round(((item.endMins - item.startMins) / 60) * 100) / 100;
      const id = `log_${Date.now()}_${idx}`;
      const entry = {
        id,
        type: "session_log",
        date,
        studentName: item.studentName,
        studentName2: "",
        twoOnOne: false,
        studentsCount: 1,
        subject: item.subject,
        startMins: item.startMins,
        endMins: item.endMins,
        startTime: minsToLabel(item.startMins),
        endTime: minsToLabel(item.endMins),
        durationHours: durHrs,
        tutors: [{ name: tutorName, hours: durHrs, startMins: item.startMins, endMins: item.endMins }],
        totalHours: durHrs,
        notes: item.note || "",
        loggedBy: userProfile?.name || currentUser?.email || "Admin",
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      try {
        allSessionLogs = [entry, ...allSessionLogs];
        const saved = readLS(STORAGE_KEYS.sessionLogs, []);
        writeLS(STORAGE_KEYS.sessionLogs, [entry, ...saved.filter((l) => l.id !== id)]);
        if (!previewMode && db) await dbSetSessionDoc(id, entry, false);
        setMsg("admin-log-status", `Logged ${item.studentName} with ${tutorName} (${fmtHours(durHrs)})!`);
        renderAdminSessionLogs();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = `Log ${fmtHours(durHrs)} ✓`;
        setMsg("admin-log-status", "Could not log session: " + err.message, true);
      }
    };
  });
}

if ($("log-fast-refresh-btn")) {
  $("log-fast-refresh-btn").onclick = () => renderFastRosterLog();
}

if ($("shift-autofill-btn")) {
  $("shift-autofill-btn").onclick = () => {
    const shiftKey = $("shift-block")?.value === "3-5" ? "3-5" : "1-3";
    const bounds = SHIFT_BOUNDS[shiftKey];
    const date = ($("shift-date")?.value || "").trim() || toYMD(new Date());
    const matching = allSessionLogs.filter((l) =>
      l.type !== "shift_log" &&
      l.date === date &&
      Number(l.startMins) < bounds.endMins &&
      Number(l.endMins) > bounds.startMins
    );
    let added = 0;
    matching.forEach((l) => {
      (l.tutors || []).forEach((t) => {
        const name = (t.name || "").trim();
        const key = name.toLowerCase();
        if (!key) return;
        shiftAttendanceMap.set(key, { name, present: true, partial: false, startMins: bounds.startMins, endMins: bounds.endMins });
        added += 1;
      });
    });
    renderShiftTutorPicker();
    setMsg(
      "admin-log-status",
      added
        ? `Auto-checked tutors from ${matching.length} session${matching.length === 1 ? "" : "s"} logged during ${bounds.label} on ${formatDateLabel(date)}.`
        : `No student sessions logged yet for ${bounds.label} on ${formatDateLabel(date)}.`,
      !added
    );
  };
}

// ---------- ADMIN: Roles & Accounts Management (Tutor / Executive / Parent) ----------
async function saveRoleAssignment(emailRaw, role, name = "") {
  const email = (emailRaw || "").trim().toLowerCase();
  if (!email) return;
  const next = { ...roleAssignments };
  if (role === "parent") {
    delete next[email];
  } else {
    next[email] = { role, name: name.trim() || next[email]?.name || "", updatedAt: Date.now() };
  }
  roleAssignments = next;
  writeLS(STORAGE_KEYS.roleAssignments, roleAssignments);
  if (!previewMode && db) {
    await dbSetSessionDoc(ROLE_ASSIGNMENTS_DOC_ID, { type: "role_assignments", byEmail: roleAssignments }, false);
    // Also update live users/{uid} doc if we have that account's uid
    const acct = registeredAccounts.find((u) => (u.email || "").trim().toLowerCase() === email);
    if (acct?.uid) {
      try { await setDoc(doc(db, "users", acct.uid), { role }, { merge: true }); } catch { /* ignore if rules restrict cross-user write */ }
    }
  }
}

async function loadRegisteredAccounts() {
  if (!previewMode && db && isExecutive()) {
    try {
      const snap = await getDocs(collection(db, "users"));
      registeredAccounts = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
    } catch {
      registeredAccounts = [];
    }
  }
}

async function loadAdminRoles() {
  await loadRegisteredAccounts();
  renderAdminRolesList();
}

function renderAdminRolesList() {
  const entries = new Map();
  // 1. Founder always executive
  entries.set("fctofigh@gmail.com", { email: "fctofigh@gmail.com", name: "Finn Tofigh (Owner)", role: "executive", locked: true });
  // 2. Registered accounts from Firestore users collection
  registeredAccounts.forEach((u) => {
    const email = (u.email || "").trim().toLowerCase();
    if (!email || entries.has(email)) return;
    entries.set(email, {
      email,
      name: u.name || u.displayName || "Account",
      role: u.role === "admin" ? "executive" : (u.role || "parent"),
      uid: u.uid
    });
  });
  // 3. Explicit role assignments from sessions/role_assignments
  Object.entries(roleAssignments || {}).forEach(([emailKey, info]) => {
    const email = emailKey.trim().toLowerCase();
    if (!email || email === "fctofigh@gmail.com") return;
    const prev = entries.get(email) || { email, name: info?.name || email };
    entries.set(email, {
      ...prev,
      name: info?.name || prev.name || email,
      role: info?.role || "parent"
    });
  });

  const list = Array.from(entries.values()).sort((a, b) => {
    const order = { executive: 0, mod: 1, workshop_host: 2, tutor: 3, parent: 4 };
    return (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.email.localeCompare(b.email);
  });

  const staffCount = list.filter((x) => x.role && x.role !== "parent").length;
  const badge = $("admin-roles-count");
  if (badge) {
    badge.textContent = String(staffCount);
    badge.classList.toggle("hidden", staffCount === 0);
  }

  const box = $("admin-roles-list");
  if (!box) return;
  if (!list.length) {
    box.innerHTML = emptyNote("No roles assigned yet.");
    return;
  }

  box.innerHTML = `<ul class="dash-list">${list.map((u) => {
    const tag = u.role === "executive"
      ? `<span class="badge-soft">Executive</span>`
      : u.role === "mod"
        ? `<span class="tag-signed-up">MOD</span>`
        : u.role === "workshop_host"
          ? `<span class="tag-waitlist">Workshop Host</span>`
          : u.role === "tutor"
            ? `<span class="tag-signed-up">Tutor</span>`
            : `<span class="badge-closed">Parent</span>`;
    const controls = u.locked
      ? `<span style="font-size:13px;color:var(--muted);">Owner</span>`
      : `<div class="inline-actions">
          <select class="role-inline-sel" data-role-select="${esc(u.email)}" data-role-name="${esc(u.name)}" aria-label="Role for ${esc(u.email)}">
            <option value="executive"${u.role === "executive" ? " selected" : ""}>Executive</option>
            <option value="mod"${u.role === "mod" ? " selected" : ""}>MOD</option>
            <option value="workshop_host"${u.role === "workshop_host" ? " selected" : ""}>Workshop Host</option>
            <option value="tutor"${u.role === "tutor" ? " selected" : ""}>Tutor</option>
            <option value="parent"${u.role === "parent" ? " selected" : ""}>Parent</option>
          </select>
        </div>`;
    return listRow({
      lead: avatar(u.name || u.email),
      title: u.name || u.email,
      tag,
      lines: [u.email],
      actions: controls
    });
  }).join("")}</ul>`;

  box.querySelectorAll("[data-role-select]").forEach((sel) => {
    sel.onchange = async () => {
      const email = sel.dataset.roleSelect;
      const name = sel.dataset.roleName || "";
      const role = sel.value;
      try {
        await saveRoleAssignment(email, role, name);
        setMsg("admin-roles-status", `Updated ${email} to ${ROLE_LABELS[role] || role}.`);
        renderAdminRolesList();
      } catch (err) {
        setMsg("admin-roles-status", "Could not update role: " + err.message, true);
      }
    };
  });
}

if ($("admin-role-form")) {
  $("admin-role-form").onsubmit = async (e) => {
    e.preventDefault();
    const email = ($("role-email")?.value || "").trim().toLowerCase();
    const name = ($("role-name")?.value || "").trim();
    const role = $("role-level")?.value || "tutor";
    if (!email) return;
    if (email === "fctofigh@gmail.com") {
      setMsg("admin-roles-status", "The owner account always keeps Executive access.");
      return;
    }
    try {
      await saveRoleAssignment(email, role, name);
      $("admin-role-form").reset();
      setMsg("admin-roles-status", `Saved! ${email} now has the ${ROLE_LABELS[role] || role} role.`);
      renderAdminRolesList();
    } catch (err) {
      setMsg("admin-roles-status", "Could not save role: " + err.message, true);
    }
  };
}

// ---------- Bulk Import Session Logs (MOD & Executive) ----------
const IMPORT_TUTOR_NORM = {
  "nehemiah": "Nehemiah Shin",
  "jakub hlasko": "Jakub Halasko",
  "tej dalhiwal": "Tej Dhaliwal",
  "somesh ambarakar": "Somesh Ambarkar",
  "elijah matthews": "Elijah Matthews"
};

function parseTimeToMins(str) {
  const s = String(str || "").trim().toUpperCase();
  if (!s) return null;
  const m12 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
  if (m12) {
    let h = Number(m12[1]) % 12;
    if (m12[3] === "PM") h += 12;
    return h * 60 + Number(m12[2]);
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) return Number(m24[1]) * 60 + Number(m24[2]);
  return null;
}

function splitDelimitedRow(line, sep) {
  if (sep === "\t") return line.split("\t").map((c) => c.trim());
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === sep && !inQ) {
      out.push(cur.trim()); cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseImportRows(rawText) {
  const lines = String(rawText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const parsed = [];
  let skipped = 0;
  lines.forEach((line, idx) => {
    const sep = line.includes("\t") ? "\t" : ",";
    let cols = splitDelimitedRow(line, sep);
    // Optional leading row number column (like Google Sheet copy-paste)
    if (/^\d+$/.test(cols[0]) && /^\d{4}-\d{2}-\d{2}$/.test(cols[1] || "")) {
      cols = cols.slice(1);
    }
    const dateRaw = cols[0] || "";
    // Normalize M/D/YYYY or YYYY-MM-DD
    let date = "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      date = dateRaw;
    } else {
      const mdy = dateRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
      if (mdy) {
        const y = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
        date = `${y}-${mdy[1].padStart(2, "0")}-${mdy[2].padStart(2, "0")}`;
      }
    }
    const studentName = (cols[1] || "").trim();
    const startMins = parseTimeToMins(cols[2]);
    const endMins = parseTimeToMins(cols[3]);
    const subject = (cols[4] || "Math").trim() || "Math";
    const tutorsRaw = (cols[5] || "").split(/[;,]/).map((t) => t.trim()).filter(Boolean);

    if (!date || !studentName || startMins == null || endMins == null || endMins <= startMins || !tutorsRaw.length) {
      skipped++;
      return;
    }
    if (studentName.toLowerCase() === "test") {
      skipped++;
      return;
    }

    const blocks = toSessionBlocks(endMins - startMins, false);
    const durationHours = blocks / 2;
    const tutors = tutorsRaw.map((raw) => {
      const norm = IMPORT_TUTOR_NORM[raw.toLowerCase()] || raw;
      return { name: norm, hours: durationHours, startMins, endMins };
    });
    const totalHours = Math.round(durationHours * tutors.length * 100) / 100;
    parsed.push({
      id: `log_imp_${Date.now()}_${idx}`,
      type: "session_log",
      imported: true,
      date,
      studentName,
      studentName2: "",
      twoOnOne: false,
      studentsCount: 1,
      subject,
      startMins,
      endMins,
      startTime: minsToLabel(startMins),
      endTime: minsToLabel(endMins),
      durationHours,
      tutors,
      totalHours,
      notes: (cols[6] && isNaN(Number(cols[6]))) ? cols[6].trim() : "",
      loggedBy: userProfile?.name || currentUser?.email || "MOD",
      createdAt: Date.now() + idx
    });
  });
  return { parsed, skipped };
}

function updateLogImportPreview() {
  const txt = $("log-import-text")?.value || "";
  const preview = $("log-import-preview");
  const btn = $("log-import-run-btn");
  if (!txt.trim()) {
    if (preview) preview.textContent = "";
    if (btn) btn.disabled = true;
    return;
  }
  const { parsed, skipped } = parseImportRows(txt);
  const totalBlocks = parsed.reduce((s, r) => s + toSessionBlocks(r.endMins - r.startMins, false), 0);
  if (preview) {
    preview.textContent = parsed.length
      ? `Ready to import ${parsed.length} session${parsed.length === 1 ? "" : "s"} (${totalBlocks} 30-min blocks)${skipped ? ` · ${skipped} header/invalid row${skipped === 1 ? "" : "s"} skipped` : ""}.`
      : "No valid rows detected yet. Format: Date, Student, Start, End, Subject, Tutors.";
  }
  if (btn) btn.disabled = parsed.length === 0;
}

if ($("log-import-text")) {
  $("log-import-text").oninput = updateLogImportPreview;
}
if ($("log-import-file")) {
  $("log-import-file").onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if ($("log-import-text")) $("log-import-text").value = text;
      updateLogImportPreview();
    } catch (err) {
      setMsg("log-import-status", "Could not read file: " + err.message, true);
    }
  };
}
if ($("log-import-clear-btn")) {
  $("log-import-clear-btn").onclick = () => {
    if ($("log-import-text")) $("log-import-text").value = "";
    if ($("log-import-file")) $("log-import-file").value = "";
    updateLogImportPreview();
    setMsg("log-import-status", "");
  };
}
if ($("log-import-run-btn")) {
  $("log-import-run-btn").onclick = async () => {
    if (!canManageLogs()) return;
    const { parsed } = parseImportRows($("log-import-text")?.value || "");
    if (!parsed.length) return;
    const existingKeys = new Set(
      allSessionLogs
        .filter((l) => l.type !== "shift_log")
        .map((l) => `${l.date}|${l.startMins}|${l.endMins}|${(l.studentName || "").trim().toLowerCase()}`)
    );
    const fresh = parsed.filter((r) => {
      const k = `${r.date}|${r.startMins}|${r.endMins}|${r.studentName.toLowerCase()}`;
      if (existingKeys.has(k)) return false;
      existingKeys.add(k);
      return true;
    });
    if (!fresh.length) {
      setMsg("log-import-status", "All pasted sessions are already in the log (duplicates skipped).");
      return;
    }
    const btn = $("log-import-run-btn");
    btn.disabled = true;
    btn.textContent = "Importing…";
    try {
      const saved = readLS(STORAGE_KEYS.sessionLogs, []);
      const nextSaved = [...fresh, ...saved];
      writeLS(STORAGE_KEYS.sessionLogs, nextSaved);
      if (!previewMode && db) {
        await Promise.all(fresh.map((entry) => dbSetSessionDoc(entry.id, entry, false)));
      }
      allSessionLogs = [...fresh, ...allSessionLogs];
      if ($("log-import-text")) $("log-import-text").value = "";
      if ($("log-import-file")) $("log-import-file").value = "";
      updateLogImportPreview();
      renderAdminSessionLogs();
      setMsg("log-import-status", `Imported ${fresh.length} new session${fresh.length === 1 ? "" : "s"}${fresh.length < parsed.length ? ` (${parsed.length - fresh.length} duplicate${parsed.length - fresh.length === 1 ? "" : "s"} skipped)` : ""}.`);
    } catch (err) {
      setMsg("log-import-status", "Could not import sessions: " + err.message, true);
    } finally {
      btn.textContent = "Import sessions";
      updateLogImportPreview();
    }
  };
}

// ---------- Workshops Management (Workshop Host & Executive) ----------
function resetWorkshopForm() {
  $("admin-workshop-form")?.reset();
  if ($("ws-edit-id")) $("ws-edit-id").value = "";
  if ($("ws-capacity")) $("ws-capacity").value = "12";
  if ($("ws-host") && userProfile?.name) $("ws-host").value = userProfile.name;
  if ($("ws-location") && siteConfig?.locationName) $("ws-location").value = siteConfig.locationName;
  if ($("ws-submit-btn")) $("ws-submit-btn").textContent = "Create Workshop";
  $("ws-cancel-btn")?.classList.add("hidden");
  if ($("h-wsadd")) $("h-wsadd").textContent = "Create a workshop";
}

function startEditWorkshop(ws) {
  if (!ws) return;
  if ($("ws-edit-id")) $("ws-edit-id").value = ws.id;
  if ($("ws-title")) $("ws-title").value = ws.title || "";
  if ($("ws-host")) $("ws-host").value = ws.host || "";
  if ($("ws-date")) $("ws-date").value = ws.date || "";
  if ($("ws-time")) $("ws-time").value = ws.time || "";
  if ($("ws-capacity")) $("ws-capacity").value = String(ws.capacity || 12);
  if ($("ws-location")) $("ws-location").value = ws.location || "";
  if ($("ws-grades")) $("ws-grades").value = ws.grades || "";
  if ($("ws-desc")) $("ws-desc").value = ws.description || "";
  if ($("ws-submit-btn")) $("ws-submit-btn").textContent = "Save Changes";
  $("ws-cancel-btn")?.classList.remove("hidden");
  if ($("h-wsadd")) $("h-wsadd").textContent = "Edit workshop";
  $("admin-workshops-add")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

if ($("ws-cancel-btn")) {
  $("ws-cancel-btn").onclick = () => {
    resetWorkshopForm();
    setMsg("admin-ws-status", "");
  };
}

function renderAdminWorkshops() {
  const badge = $("admin-workshops-count");
  if (badge) {
    badge.textContent = String(allWorkshops.length);
    badge.classList.toggle("hidden", allWorkshops.length === 0);
  }
  if ($("ws-host") && !$("ws-host").value && !$("ws-edit-id")?.value && userProfile?.name) {
    $("ws-host").value = userProfile.name;
  }
  if ($("ws-location") && !$("ws-location").value && !$("ws-edit-id")?.value && siteConfig?.locationName) {
    $("ws-location").value = siteConfig.locationName;
  }

  const box = $("admin-workshops-list");
  if (!box) return;
  if (!allWorkshops.length) {
    box.innerHTML = emptyNote("No workshops scheduled yet. Use the form above to create one.");
    return;
  }

  const sorted = [...allWorkshops].sort((a, b) => (a.date || "").localeCompare(b.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
  box.innerHTML = `<ul class="dash-list">${sorted.map((w) => {
    const tag = w.closed
      ? `<span class="badge-closed">Closed</span>`
      : `<span class="badge-soft">Open · ${esc(String(w.capacity || 12))} seats</span>`;
    const meta1 = [
      w.date ? formatDateLabel(w.date) : "",
      w.time || "",
      w.location || ""
    ].filter(Boolean).join(" · ");
    const meta2 = [
      w.host ? `Host: ${w.host}` : "",
      w.grades ? w.grades : ""
    ].filter(Boolean).join(" · ");
    const lines = [meta1, meta2, w.description].filter(Boolean);
    const actions = `<div class="inline-actions">
      <button class="btn btn-outline btn-sm" type="button" data-ws-edit="${esc(w.id)}">Edit</button>
      <button class="btn btn-outline btn-sm" type="button" data-ws-toggle="${esc(w.id)}">${w.closed ? "Reopen" : "Close"}</button>
      <button class="link-danger" type="button" data-ws-del="${esc(w.id)}">Remove</button>
    </div>`;
    return listRow({ title: w.title || "Workshop", tag, lines, actions });
  }).join("")}</ul>`;

  box.querySelectorAll("[data-ws-edit]").forEach((btn) => {
    btn.onclick = () => startEditWorkshop(allWorkshops.find((w) => w.id === btn.dataset.wsEdit));
  });
  box.querySelectorAll("[data-ws-toggle]").forEach((btn) => {
    btn.onclick = async () => {
      const ws = allWorkshops.find((w) => w.id === btn.dataset.wsToggle);
      if (!ws) return;
      const updated = { ...ws, closed: !ws.closed, updatedAt: Date.now() };
      allWorkshops = allWorkshops.map((w) => (w.id === ws.id ? updated : w));
      writeLS(STORAGE_KEYS.workshops, allWorkshops);
      if (!previewMode && db) await dbSetSessionDoc(ws.id, updated, false);
      setMsg("admin-ws-status", `${updated.title} is now ${updated.closed ? "closed" : "open"}.`);
      renderAdminWorkshops();
    };
  });
  box.querySelectorAll("[data-ws-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    const id = btn.dataset.wsDel;
    if (!previewMode && db) await dbDeleteSessionDoc(id);
    allWorkshops = allWorkshops.filter((w) => w.id !== id);
    writeLS(STORAGE_KEYS.workshops, allWorkshops);
    if ($("ws-edit-id")?.value === id) resetWorkshopForm();
    setMsg("admin-ws-status", "Workshop removed.");
    renderAdminWorkshops();
  }, removing("admin-ws-status")));
}

if ($("admin-workshop-form")) {
  $("admin-workshop-form").onsubmit = async (e) => {
    e.preventDefault();
    if (!canManageWorkshops()) return;
    const editId = ($("ws-edit-id")?.value || "").trim();
    const title = ($("ws-title")?.value || "").trim();
    const host = ($("ws-host")?.value || "").trim() || userProfile?.name || "Spark Tutoring";
    const date = ($("ws-date")?.value || "").trim();
    const time = ($("ws-time")?.value || "").trim();
    const capacity = Math.max(1, Number($("ws-capacity")?.value) || 12);
    const location = ($("ws-location")?.value || "").trim() || siteConfig?.locationName || "";
    const grades = ($("ws-grades")?.value || "").trim();
    const description = ($("ws-desc")?.value || "").trim();
    if (!title || !date || !time) {
      setMsg("admin-ws-status", "Please enter a title, date, and time.", true);
      return;
    }

    const existing = allWorkshops.find((w) => w.id === editId);
    const id = editId || `workshop_${Date.now()}`;
    const entry = {
      ...(existing || {}),
      id,
      type: "workshop",
      title,
      host,
      date,
      time,
      capacity,
      location,
      grades,
      description,
      closed: existing?.closed || false,
      createdBy: existing?.createdBy || currentUser?.email || "",
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now()
    };

    try {
      allWorkshops = [entry, ...allWorkshops.filter((w) => w.id !== id)];
      writeLS(STORAGE_KEYS.workshops, allWorkshops);
      if (!previewMode && db) await dbSetSessionDoc(id, entry, false);
      resetWorkshopForm();
      setMsg("admin-ws-status", editId ? `Updated "${title}".` : `Created workshop "${title}" for ${formatDateLabel(date)}.`);
      renderAdminWorkshops();
    } catch (err) {
      setMsg("admin-ws-status", "Could not save workshop: " + err.message, true);
    }
  };
}

// ---------- Resend Email Bot & Parent Migration Broadcast (Executive) ----------
async function refreshEmailBotBadge() {
  const el = $("email-bot-badge");
  if (!el) return;
  const st = await getEmailBotStatus();
  if (st?.configured) {
    el.textContent = st.parentEmails
      ? `On. Parents get a confirmation when they book and a reminder at 5 PM the day before. Sending from ${st.from || "Spark Tutoring"}.`
      : "Connected, but automatic emails to parents are switched off. You can still send yourself samples.";
  } else {
    el.textContent = "Resend API key not added yet — add RESEND_API_KEY in Cloudflare Workers → Settings → Variables and Secrets to activate automatic emails.";
  }
}

function fillBroadcastRecipients(statusFilter = "all") {
  const emails = (latestMailingList || [])
    .filter((entry) => entry.status !== "unsubscribed" && (statusFilter === "all" || entry.status === statusFilter))
    .map((entry) => entry.email)
    .filter(Boolean);
  if ($("bc-recipients")) $("bc-recipients").value = emails.join(", ");
  setMsg("admin-bc-status", emails.length
    ? `Filled ${emails.length} email${emails.length === 1 ? "" : "s"} from ${statusFilter === "all" ? "the full mailing list" : statusFilter.replace("_", " ")}.`
    : "No emails found in that mailing list tab yet.");
}
if ($("bc-fill-all")) $("bc-fill-all").onclick = () => fillBroadcastRecipients("all");
if ($("bc-fill-signed")) $("bc-fill-signed").onclick = () => fillBroadcastRecipients("signed_up");
if ($("bc-fill-waitlist")) $("bc-fill-waitlist").onclick = () => fillBroadcastRecipients("waitlist");

if ($("bc-samples")) {
  $("bc-samples").onclick = async () => {
    const btn = $("bc-samples");
    btn.disabled = true;
    const res = await sendAutoEmail("samples", {}, await currentUser?.getIdToken?.());
    btn.disabled = false;
    setMsg("admin-bc-status", res.ok ? `Sent a sample confirmation and reminder to ${currentUser.email}.` : res.error || "The samples couldn’t be sent.", !res.ok);
  };
}

if ($("admin-broadcast-form")) {
  $("admin-broadcast-form").onsubmit = async (e) => {
    e.preventDefault();
    if (!isExecutive()) return;
    const raw = ($("bc-recipients")?.value || "").trim();
    const left = new Set(latestMailingList.filter((c) => c.status === "unsubscribed").map((c) => c.email));
    const asked = Array.from(new Set(
      raw.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    ));
    if (!asked.length) {
      setMsg("admin-bc-status", "Please enter at least one valid email address.", true);
      return;
    }
    const recipients = asked.filter((email) => !left.has(email));
    if (!recipients.length) {
      setMsg("admin-bc-status", "Nothing sent. Everyone entered has unsubscribed.", true);
      return;
    }
    const subject = ($("bc-subject")?.value || "").trim();
    const ctaLabel = ($("bc-cta-label")?.value || "").trim();
    const message = ($("bc-message")?.value || "").trim();
    const btn = $("bc-send-btn");
    btn.disabled = true;
    btn.textContent = `Sending to ${recipients.length}…`;
    try {
      let sent = 0;
      let skipped = asked.length - recipients.length; // the server checks again
      for (let i = 0; i < recipients.length; i += 50) {
        const chunk = recipients.slice(i, i + 50);
        const res = await sendAutoEmail("parent_invite", { recipients: chunk, subject, message, ctaLabel }, await currentUser?.getIdToken?.());
        if (!res.ok) {
          throw new Error(res.configured === false
            ? "RESEND_API_KEY is not set in Cloudflare Workers Secrets yet."
            : (res.error || "Resend could not send this batch."));
        }
        sent += res.sent;
        skipped += res.skipped || 0;
      }
      setMsg("admin-bc-status", `Sent to ${sent} parent${sent === 1 ? "" : "s"}.${skipped ? ` Skipped ${skipped} who unsubscribed.` : ""}`);
    } catch (err) {
      setMsg("admin-bc-status", err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "Send email";
    }
  };
}

// ---------- Tutor Applications Review (from /apply) ----------
async function loadTutorApplications() {
  const box = $("admin-tapps-list");
  if (!box || !isExecutive()) return;
  let apps = [];
  if (!previewMode && db) {
    try {
      apps = await dbGetBookingsByField("type", "tutor_application");
    } catch { apps = []; }
  }
  apps.sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));
  if (!apps.length) {
    box.innerHTML = emptyNote("No tutor applications yet. Share sparktutoring.org/apply with prospective tutors!");
    return;
  }
  box.innerHTML = `<ul class="dash-list">${apps.map((a) => {
    const isApproved = a.status === "approved";
    const tag = isApproved
      ? `<span class="tag-signed-up">Approved</span>`
      : `<span class="tag-waitlist">Pending</span>`;
    const lines = [
      [a.email, a.phone].filter(Boolean).join(" · "),
      [a.school, a.grade, a.shift].filter(Boolean).join(" · "),
      `Subjects: ${(a.subjects || []).join(", ") || "STEM+"}${a.satScore ? ` · SAT: ${a.satScore}` : ""}`,
      a.notes || ""
    ].filter(Boolean);
    const actions = `<div class="inline-actions">
      ${!isApproved ? `<button class="btn btn-sm" type="button" data-tapp-approve="${esc(a.id)}" data-tapp-email="${esc(a.email || "")}" data-tapp-name="${esc(a.name || "")}">Approve as Tutor</button>` : ""}
      <button class="link-danger" type="button" data-tapp-del="${esc(a.id)}">Remove</button>
    </div>`;
    return listRow({ lead: avatar(a.name || a.email), title: a.name || a.email, tag, lines, actions });
  }).join("")}</ul>`;

  box.querySelectorAll("[data-tapp-approve]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.tappApprove;
      const email = (btn.dataset.tappEmail || "").trim().toLowerCase();
      const name = btn.dataset.tappName || "";
      btn.disabled = true;
      btn.textContent = "Approving…";
      try {
        if (email) await saveRoleAssignment(email, "tutor", name);
        if (!previewMode && db) await dbUpdateBooking(id, { status: "approved" });
        setMsg("admin-tapps-status", `Approved ${name || email} and granted them the Tutor role!`);
        loadTutorApplications();
        renderAdminRolesList();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = "Approve as Tutor";
        setMsg("admin-tapps-status", "Could not approve: " + err.message, true);
      }
    };
  });
  box.querySelectorAll("[data-tapp-del]").forEach((btn) => confirmTwice(btn, "Tap again to remove", async () => {
    const id = btn.dataset.tappDel;
    if (!previewMode && db) await dbDeleteBooking(id);
    setMsg("admin-tapps-status", "Application removed.");
    loadTutorApplications();
  }, removing("admin-tapps-status")));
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

  // Send non-blocking Resend + Web3Forms notification in live mode
  if (!previewMode) {
    sendAutoEmail("sat_request", entry);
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

// Everyone starts on the mailing list. The saved choice wins, since they may have used the link in an email.
async function syncMailingSwitch() {
  const user = currentUser;
  if (previewMode || !user?.getIdToken) return;
  const idToken = await user.getIdToken().catch(() => "");
  let r = await mailingList({ idToken });
  if (r.ok && !r.chosen && userProfile?.onMailingList === false) r = await mailingList({ idToken }, false); // turned off before this list existed
  if (!r.ok || currentUser !== user || $("set-mailing-list").disabled) return;
  userProfile = { ...(userProfile || {}), onMailingList: r.subscribed };
  setSwitchState($("set-mailing-list"), r.subscribed);
}

function renderSettingsPanel({ preservePasswordMsg = false } = {}) {
  if ($("set-name")) $("set-name").value = userProfile?.name || "";
  if ($("set-email-readonly")) $("set-email-readonly").value = currentUser?.email || "";
  setSwitchState($("set-mailing-list"), userProfile?.onMailingList !== false);
  syncMailingSwitch();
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
  btn.disabled = true;
  try {
    if (!previewMode && db) {
      const r = await mailingList({ idToken: await currentUser.getIdToken() }, optedIn);
      if (!r.ok) throw new Error("save failed");
      setDoc(doc(db, "users", currentUser.uid), { onMailingList: optedIn }, { merge: true }).catch(() => {});
    }
    userProfile = { ...(userProfile || {}), onMailingList: optedIn };
    setMsg("settings-profile-status", optedIn ? "You’re on the mailing list." : "You’re off the mailing list.");
  } catch {
    setSwitchState(btn, prev);
    setMsg("settings-profile-status", "That didn’t save. Please try again.", true);
  } finally {
    btn.disabled = false;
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
      if (user && bookNext && !signingIn) return returnToBooking();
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
        const isAdmin = userProfile.role === "admin" || userProfile.role === "executive" || (user.email || "").toLowerCase() === "fctofigh@gmail.com";
        if (isAdmin && userProfile.role !== "executive") userProfile.role = "admin";
        $("user-name").textContent = displayName.trim().split(/\s+/)[0];

        syncPortalHeaderUser();

        hydrateSavedStudentsFromProfile();
        applyRoleUI();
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
