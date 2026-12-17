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
let createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged;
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
      ({ createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged } = authMod);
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
const CONFIG_DOC_ID = "__config__";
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
  defaultCapacity: 4
};

let currentUser = null;
let userProfile = null;
let siteConfig = { ...DEFAULT_CONFIG };
let savedStudents = [];
let sessionDocsByDate = new Map();
let allSaturdays = [];
let allWorkshops = [];
let pendingBooking = null; // { mode: 'tutoring', date, time } | { mode: 'workshop', workshop }
let latestMailingList = [];
let activeEmailFilter = "all"; // 'all' | 'signed_up' | 'waitlist'
let currentDayMyCount = 0;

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

// Saved student auto-fill helpers (Firestore userProfile + localStorage fallback)
function studentStorageKey(uid) {
  return `spark_saved_students_${uid}`;
}

function loadLocalStudents(uid) {
  try {
    const raw = localStorage.getItem(studentStorageKey(uid));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalStudents(uid, list) {
  try {
    localStorage.setItem(studentStorageKey(uid), JSON.stringify(list));
  } catch { /* ignore storage errors */ }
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
    const snap = await getDocs(query(collection(db, "bookings"), where("userId", "==", currentUser.uid)));
    const docs = snap.docs
      .map((d) => d.data())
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

// Auth tabs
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
// If already on /account, clicking the header "Sign Up / Login" button switches to Sign Up and focuses the form
document.querySelectorAll(".header-cta, .nav-cta-mobile").forEach((link) => {
  link.addEventListener("click", (e) => {
    if (window.location.pathname.replace(/\/+$/, "") === "/account" || window.location.pathname.endsWith("/account.html")) {
      e.preventDefault();
      if (!$("auth-view").classList.contains("hidden")) {
        setAuthMode("signup");
        $("signup-name")?.focus();
      }
    }
  });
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

// Dashboard tabs
function showTab(name) {
  ["book", "workshops", "mine", "admin"].forEach((t) => {
    const isActive = t === name;
    $("nav-" + t).classList.toggle("active", isActive);
    $("nav-" + t).setAttribute("aria-selected", String(isActive));
    $("panel-" + t).classList.toggle("hidden", !isActive);
  });
  if (name === "workshops") renderWorkshops();
  if (name === "mine") loadMyBookings();
  if (name === "admin") {
    loadAdminRoster();
    renderAdminWorkshops();
    loadAdminMailingList();
  }
}
$("nav-book").onclick = () => showTab("book");
$("nav-workshops").onclick = () => showTab("workshops");
$("nav-mine").onclick = () => showTab("mine");
$("nav-admin").onclick = () => showTab("admin");
$("view-workshops-btn").onclick = () => showTab("workshops");

// Admin sub-tabs (Sessions main tab, Workshops tab, Mailing List & Emails tab)
function showAdminTab(name) {
  ["sessions", "workshops", "emails"].forEach((t) => {
    const isActive = t === name;
    $("admin-tab-" + t).classList.toggle("active", isActive);
    $("admin-tab-" + t).setAttribute("aria-selected", String(isActive));
    $("admin-pane-" + t).classList.toggle("hidden", !isActive);
  });
  if (name === "sessions") loadAdminRoster();
  if (name === "workshops") renderAdminWorkshops();
  if (name === "emails") loadAdminMailingList();
}
$("admin-tab-sessions").onclick = () => showAdminTab("sessions");
$("admin-tab-workshops").onclick = () => showAdminTab("workshops");
$("admin-tab-emails").onclick = () => showAdminTab("emails");

// Sign Up / Log In / Reset / Log Out
$("signup-form").onsubmit = async (e) => {
  e.preventDefault();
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
    $("user-name").textContent = name;
    hydrateSavedStudentsFromProfile();
  } catch (err) { setMsg("auth-status", err.message.replace("Firebase: ", ""), true); }
};

$("login-form").onsubmit = async (e) => {
  e.preventDefault();
  setMsg("auth-status", "Logging in...");
  try {
    await ensureFirebase();
    await signInWithEmailAndPassword(auth, $("login-email").value.trim(), $("login-password").value);
  } catch (err) { setMsg("auth-status", err.message.replace("Firebase: ", ""), true); }
};

$("reset-btn").onclick = async () => {
  const email = $("login-email").value.trim();
  if (!email) return setMsg("auth-status", "Enter your email above first.", true);
  try {
    await ensureFirebase();
    await sendPasswordResetEmail(auth, email);
    setMsg("auth-status", "Password reset email sent! Check your inbox.");
  } catch (err) { setMsg("auth-status", err.message.replace("Firebase: ", ""), true); }
};

$("logout-btn").onclick = async () => {
  if (auth && signOut) await signOut(auth);
};

// Load site config, weekly Saturdays, and workshops from `sessions` collection
async function loadPublicConfig() {
  try {
    const snap = await getDoc(doc(db, "sessions", CONFIG_DOC_ID));
    if (snap.exists()) {
      siteConfig = { ...DEFAULT_CONFIG, ...snap.data() };
      applyLocationUI();
    }
  } catch { /* unauthenticated read may be restricted by rules; loads on sign-in */ }
}

async function loadScheduleAndWorkshops() {
  const snap = await getDocs(collection(db, "sessions"));
  sessionDocsByDate = new Map();
  const workshops = [];
  let loadedConfig = { ...DEFAULT_CONFIG };

  snap.docs.forEach((d) => {
    const data = d.data();
    if (d.id === CONFIG_DOC_ID || data.type === "config") {
      loadedConfig = { ...DEFAULT_CONFIG, ...data };
    } else if (data.type === "workshop" || d.id.startsWith("workshop_")) {
      workshops.push({ id: d.id, ...data });
    } else if (data.date || /^\d{4}-\d{2}-\d{2}$/.test(d.id)) {
      const dateKey = data.date || d.id;
      sessionDocsByDate.set(dateKey, { id: d.id, date: dateKey, ...data });
    }
  });

  siteConfig = loadedConfig;
  applyLocationUI();

  // Auto-generate upcoming weekly Saturdays starting from the closest upcoming Saturday
  // and strictly filter any Firestore session overrides so ONLY Saturdays ever appear.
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
      isCustom: Boolean(override)
    };
  });

  const upcomingSats = allSaturdays.filter((s) => s.date >= closestSat);

  const prevDate = $("date-select").value;
  const prevAdminDate = $("admin-date-select").value;
  const prevCustomizeDate = $("admin-date").value;

  const fillSelect = (sel, list) => {
    sel.innerHTML = list.map((s) => {
      const tag = s.date === closestSat ? (s.date === today ? " · Today" : " · Next Saturday") : "";
      const suffix = s.closed ? " (Closed)" : "";
      return `<option value="${esc(s.date)}">${esc(formatDateLabel(s.date))}${tag}${suffix}</option>`;
    }).join("");
  };
  fillSelect($("date-select"), upcomingSats);
  fillSelect($("admin-date"), upcomingSats);
  fillSelect($("admin-date-select"), allSaturdays);

  $("date-select").value = (prevDate && upcomingSats.some((s) => s.date === prevDate)) ? prevDate : closestSat;
  $("admin-date").value = (prevCustomizeDate && upcomingSats.some((s) => s.date === prevCustomizeDate)) ? prevCustomizeDate : closestSat;
  $("admin-date-select").value = (prevAdminDate && allSaturdays.some((s) => s.date === prevAdminDate)) ? prevAdminDate : closestSat;
  loadAdminDayFormForDate($("admin-date").value);
  if ($("ws-date") && !$("ws-date").value) {
    $("ws-date").value = closestSat;
  }

  // Sort workshops by date ascending
  workshops.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  allWorkshops = workshops;
  updateOpenWorkshopsIndicators();

  await renderSlots();
  await renderWorkshops();
  if (userProfile?.role === "admin") {
    await loadAdminRoster();
    renderAdminWorkshops();
    await loadAdminMailingList();
  }
}

function updateOpenWorkshopsIndicators() {
  const today = toYMD(new Date());
  const openList = allWorkshops.filter((w) => w.open !== false && (!w.date || w.date >= today));
  const countEl = $("workshops-count");
  const banner = $("open-workshops-banner");
  if (openList.length > 0) {
    countEl.textContent = String(openList.length);
    countEl.classList.remove("hidden");
    banner.classList.remove("hidden");
    $("open-workshops-summary").textContent = openList.length === 1
      ? `${openList[0].title} (${formatDateLabel(openList[0].date)} · ${openList[0].time})`
      : `${openList.length} workshops are currently open for registration.`;
  } else {
    countEl.classList.add("hidden");
    banner.classList.add("hidden");
  }
}

// Index-free active tutoring bookings for a given Saturday (includes weekly recurring bookings!)
async function getActiveTutoringBookingsForDate(date) {
  const [dateSnap, recurringSnap] = await Promise.all([
    getDocs(query(collection(db, "bookings"), where("date", "==", date))),
    getDocs(query(collection(db, "bookings"), where("recurring", "==", true)))
  ]);
  const byId = new Map();
  [...dateSnap.docs, ...recurringSnap.docs].forEach((d) => {
    byId.set(d.id, { id: d.id, ...d.data() });
  });
  return Array.from(byId.values()).filter((b) => {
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

// Render 1:00–5:00 PM slots for selected Saturday
async function renderSlots() {
  const date = $("date-select").value;
  const container = $("slots-container");
  const waitlistBox = $("waitlist-box");
  setMsg("book-status", "");
  setMsg("waitlist-status", "");
  waitlistBox.classList.add("hidden");

  const session = allSaturdays.find((s) => s.date === date);
  if (!session) {
    container.innerHTML = "<p style='color:var(--muted);'>No upcoming Saturdays available.</p>";
    return;
  }

  $("book-location-display").textContent = formatLocationLine(session.location);

  if (session.closed) {
    container.innerHTML = "<p style='color:var(--muted);'>No tutoring session is scheduled for this Saturday. Please choose another Saturday above.</p>";
    return;
  }

  const bookings = await getActiveTutoringBookingsForDate(date);
  currentDayMyCount = bookings.filter((b) => b.userId === currentUser.uid).length;

  let totalLeft = 0;
  container.innerHTML = "";
  TIME_SLOTS.forEach((time) => {
    const cap = Number(session.slots?.[time] ?? siteConfig.defaultCapacity ?? 4);
    const taken = bookings.filter((b) => b.time === time).length;
    const left = Math.max(0, cap - taken);
    totalLeft += left;

    const mySlotBooking = bookings.find((b) => b.time === time && b.userId === currentUser.uid);
    const card = document.createElement("div");
    card.className = "slot-card" + (left === 0 ? " full" : "");
    card.innerHTML = `
      <div>
        <div class="slot-time">${esc(time)}</div>
        <div class="slot-spots">${left} of ${cap} spots left${mySlotBooking ? " · You're booked" : ""}</div>
      </div>
    `;
    const btn = document.createElement("button");
    btn.className = "btn btn-sm";
    btn.textContent = left === 0 ? "Full" : "Book";
    btn.disabled = left === 0;
    btn.onclick = () => {
      if (currentDayMyCount >= MAX_PER_DAY) {
        setMsg("book-status", `You've reached the maximum of ${MAX_PER_DAY} slots for ${formatDateLabel(date)}.`, true);
        return;
      }
      openTutoringModal(date, time);
    };
    card.appendChild(btn);
    container.appendChild(card);
  });

  // If ALL slots are full, show the mailing list sign-up card
  if (totalLeft === 0) {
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
    const existingSnap = await getDocs(query(collection(db, "bookings"), where("type", "==", "mailing_list")));
    const already = existingSnap.docs.some((d) => (d.data().parentEmail || "").toLowerCase() === email);
    if (already) {
      setMsg("waitlist-status", "You're already on our mailing list! We'll email you as soon as spots open up.");
      return;
    }
    const primaryStudent = savedStudents[0] || {};
    await addDoc(collection(db, "bookings"), {
      type: "mailing_list",
      status: "waitlist",
      userId: currentUser.uid,
      parentName: name,
      parentEmail: email,
      studentName: primaryStudent.name || "",
      grade: primaryStudent.grade || "",
      requestedDate: date,
      createdAt: serverTimestamp()
    });
    try {
      await setDoc(doc(db, "users", currentUser.uid), { onMailingList: true }, { merge: true });
    } catch { /* ignore */ }
    setMsg("waitlist-status", "You're on the mailing list! We'll notify you when spots open up.");
    if (userProfile?.role === "admin") loadAdminMailingList();
  } catch (err) {
    setMsg("waitlist-status", "Could not join mailing list: " + err.message, true);
  }
};

// Workshops (Parent view)
async function renderWorkshops() {
  const container = $("workshops-container");
  const today = toYMD(new Date());
  const openWorkshops = allWorkshops.filter((w) => w.open !== false && (!w.date || w.date >= today));

  if (!openWorkshops.length) {
    container.innerHTML = "<p style='color:var(--muted);'>No open workshops right now. Check back soon or reserve a weekly Saturday tutoring session!</p>";
    return;
  }

  let wsBookings = [];
  try {
    const snap = await getDocs(query(collection(db, "bookings"), where("type", "==", "workshop")));
    wsBookings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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

// Shared Booking & Workshop Modal (with automatic kid name & grade auto-fill!)
function prefillStudentFields() {
  renderSavedStudentChips();
  const primary = savedStudents[0];
  if (primary) {
    $("b-student").value = primary.name || "";
    $("b-grade").value = primary.grade || "K";
    if (primary.subject) $("b-subject").value = primary.subject;
  }
}

function openTutoringModal(date, time) {
  pendingBooking = { mode: "tutoring", date, time };
  const session = allSaturdays.find((s) => s.date === date);
  $("modal-title").innerHTML = `Book <span id="modal-slot-label">${esc(formatDateLabel(date))} at ${esc(time)}</span>`;
  $("modal-sub").textContent = `Location: ${formatLocationLine(session?.location || "")}`;
  $("b-subject-wrap").classList.remove("hidden");
  $("b-subject").required = true;
  $("b-recurring-wrap").classList.remove("hidden");
  $("modal-submit-btn").textContent = "Confirm Booking";
  $("book-form").reset();
  $("b-recurring").checked = true;
  prefillStudentFields();
  setMsg("modal-error", "");
  $("book-modal").classList.remove("hidden");
  ($("b-student").value ? $("b-note") : $("b-student")).focus();
}

function openWorkshopModal(workshop) {
  pendingBooking = { mode: "workshop", workshop };
  $("modal-title").innerHTML = `Register: <span id="modal-slot-label">${esc(workshop.title)}</span>`;
  $("modal-sub").textContent = `${formatDateLabel(workshop.date)} · ${workshop.time} · ${workshop.location || siteConfig.locationName}`;
  $("b-subject-wrap").classList.add("hidden");
  $("b-subject").required = false;
  $("b-recurring-wrap").classList.add("hidden");
  $("modal-submit-btn").textContent = "Confirm Registration";
  $("book-form").reset();
  prefillStudentFields();
  setMsg("modal-error", "");
  $("book-modal").classList.remove("hidden");
  ($("b-student").value ? $("b-note") : $("b-student")).focus();
}

function closeModal() {
  $("book-modal").classList.add("hidden");
  setMsg("modal-error", "");
}
$("modal-cancel").onclick = closeModal;
$("book-modal").addEventListener("click", (e) => {
  if (e.target === $("book-modal")) closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("book-modal").classList.contains("hidden")) closeModal();
});

$("book-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!pendingBooking) return;
  const studentName = $("b-student").value.trim();
  const grade = $("b-grade").value;
  const subject = $("b-subject").value;
  const note = $("b-note").value.trim();
  if (!studentName) return;

  if (pendingBooking.mode === "tutoring") {
    const { date, time } = pendingBooking;
    const recurring = $("b-recurring").checked;
    try {
      // Re-verify live slot count & 3-slot limit right before writing
      const active = await getActiveTutoringBookingsForDate(date);
      const myCount = active.filter((b) => b.userId === currentUser.uid).length;
      if (myCount >= MAX_PER_DAY) {
        setMsg("modal-error", `You've reached the maximum of ${MAX_PER_DAY} slots for this Saturday.`, true);
        return;
      }
      const session = allSaturdays.find((s) => s.date === date);
      const cap = Number(session?.slots?.[time] ?? siteConfig.defaultCapacity ?? 4);
      const taken = active.filter((b) => b.time === time).length;
      if (taken >= cap) {
        setMsg("modal-error", "Sorry, that time slot just filled up. Please pick another time.", true);
        return;
      }

      await addDoc(collection(db, "bookings"), {
        type: "tutoring",
        userId: currentUser.uid,
        parentName: userProfile.name,
        parentEmail: currentUser.email,
        date,
        startDate: date,
        time,
        recurring,
        studentName,
        grade,
        subject,
        note,
        createdAt: serverTimestamp()
      });
      await saveStudentPreference({ name: studentName, grade, subject });
      await syncWaitlistTagForEmail(currentUser.email);
      closeModal();
      setMsg("book-status", recurring
        ? `Booked ${studentName} for every Saturday at ${time} (starting ${formatDateLabel(date)})!`
        : `Booked ${studentName} for ${formatDateLabel(date)} at ${time}!`
      );
      await renderSlots();
      if (userProfile?.role === "admin") await loadAdminMailingList();
    } catch (err) {
      setMsg("modal-error", "Could not book: " + err.message, true);
    }
  } else if (pendingBooking.mode === "workshop") {
    const { workshop } = pendingBooking;
    try {
      const snap = await getDocs(query(collection(db, "bookings"), where("type", "==", "workshop")));
      const regList = snap.docs.map((d) => d.data()).filter((b) => b.workshopId === workshop.id);
      const cap = Number(workshop.capacity) || 12;
      if (regList.length >= cap) {
        setMsg("modal-error", "Sorry, this workshop just filled up.", true);
        return;
      }
      await addDoc(collection(db, "bookings"), {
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
        note,
        createdAt: serverTimestamp()
      });
      await saveStudentPreference({ name: studentName, grade, subject: savedStudents[0]?.subject || "Math" });
      await syncWaitlistTagForEmail(currentUser.email);
      closeModal();
      setMsg("workshop-status", `Registered ${studentName} for "${workshop.title}"!`);
      await renderWorkshops();
      if (userProfile?.role === "admin") await loadAdminMailingList();
    } catch (err) {
      setMsg("modal-error", "Could not register: " + err.message, true);
    }
  }
};

// Helper: sync Firestore mailing_list status tag automatically when a user books or cancels
async function syncWaitlistTagForEmail(rawEmail) {
  if (!rawEmail) return;
  const targetEmail = rawEmail.trim().toLowerCase();
  if (!targetEmail) return;
  try {
    const snap = await getDocs(collection(db, "bookings"));
    const today = toYMD(new Date());
    let hasActiveBooking = false;
    const waitlistDocs = [];
    snap.docs.forEach((d) => {
      const b = d.data();
      const bEmail = (b.parentEmail || "").trim().toLowerCase();
      if (bEmail !== targetEmail) return;
      if (b.type === "mailing_list") {
        waitlistDocs.push({ id: d.id, data: b });
      } else if (b.type === "workshop") {
        if (!b.date || b.date >= today) hasActiveBooking = true;
      } else {
        if (b.recurring || !b.date || b.date >= today) hasActiveBooking = true;
      }
    });
    const desiredStatus = hasActiveBooking ? "signed_up" : "waitlist";
    await Promise.all(waitlistDocs.map((w) => {
      if (w.data.status === desiredStatus) return Promise.resolve();
      return setDoc(doc(db, "bookings", w.id), {
        status: desiredStatus,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }));
  } catch { /* non-blocking if user lacks collection-wide read */ }
}

// My Bookings (tutoring + weekly recurring + workshops)
async function loadMyBookings() {
  const snap = await getDocs(query(collection(db, "bookings"), where("userId", "==", currentUser.uid)));
  const list = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((b) => b.type !== "mailing_list");
  list.sort((a, b) => (a.date || "").localeCompare(b.date || "") || TIME_SLOTS.indexOf(a.time) - TIME_SLOTS.indexOf(b.time));

  if (!list.length) {
    $("mine-container").innerHTML = "<p style='color:var(--muted);'>You have no bookings yet.</p>";
    return;
  }
  $("mine-container").innerHTML = `
    <table>
      <thead><tr><th>Schedule</th><th>Time</th><th>Student</th><th>Details</th><th></th></tr></thead>
      <tbody>
        ${list.map((b) => {
          const isWorkshop = b.type === "workshop";
          const schedCell = isWorkshop
            ? `${esc(formatDateLabel(b.date))}<br><span class="badge-workshop">Workshop</span>`
            : b.recurring
              ? `<span class="badge-soft">Every Saturday</span><br><span style="font-size:12px;color:var(--muted);">From ${esc(formatDateLabel(b.startDate || b.date))}</span>`
              : `${esc(formatDateLabel(b.date))}`;
          const detailsCell = isWorkshop
            ? `<strong>${esc(b.workshopTitle || "Workshop")}</strong><br><span style="font-size:12px;color:var(--muted);">${esc(b.location || "")}</span>`
            : `${esc(b.subject || "STEM")}${b.note ? ` — ${esc(b.note)}` : ""}`;
          return `
            <tr>
              <td>${schedCell}</td>
              <td><strong>${esc(b.time)}</strong></td>
              <td>${esc(b.studentName)} (Gr. ${esc(b.grade)})</td>
              <td>${detailsCell}</td>
              <td><button class="btn btn-danger btn-sm" data-cancel="${esc(b.id)}" data-recurring="${b.recurring ? "1" : "0"}">${b.recurring ? "Cancel Weekly" : "Cancel"}</button></td>
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;
  $("mine-container").querySelectorAll("[data-cancel]").forEach((btn) => {
    btn.onclick = async () => {
      const msg = btn.dataset.recurring === "1"
        ? "Cancel your weekly recurring tutoring spot?"
        : "Cancel this booking?";
      if (!confirm(msg)) return;
      await deleteDoc(doc(db, "bookings", btn.dataset.cancel));
      await syncWaitlistTagForEmail(currentUser.email);
      await loadMyBookings();
      await renderSlots();
      await renderWorkshops();
      if (userProfile?.role === "admin") await loadAdminMailingList();
    };
  });
}

// ADMIN: Open a Workshop (with Howard County library preset + Custom dropdown)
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
    await setDoc(doc(db, "sessions", wsId), {
      type: "workshop",
      title,
      date,
      time,
      location,
      capacity,
      description,
      open: true,
      createdAt: serverTimestamp()
    });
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
      await setDoc(doc(db, "sessions", id), { open: nextOpen, updatedAt: serverTimestamp() }, { merge: true });
      setMsg("admin-ws-status", nextOpen ? "Workshop reopened." : "Workshop closed.");
      await loadScheduleAndWorkshops();
    };
  });
  container.querySelectorAll("[data-ws-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Delete this workshop?")) return;
      await deleteDoc(doc(db, "sessions", btn.dataset.wsDel));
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
  const snap = await getDocs(query(collection(db, "bookings"), where("type", "==", "workshop")));
  const list = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((b) => b.workshopId === wsId);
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
      await deleteDoc(doc(db, "bookings", btn.dataset.wsRem));
      await syncWaitlistTagForEmail(btn.dataset.wsEmail);
      await loadWorkshopRoster(wsId);
      await renderWorkshops();
      await loadAdminMailingList();
    };
  });
}

// ADMIN: Customize a Specific Saturday (condensed Location + Schedule Settings)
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
    await setDoc(doc(db, "sessions", date), {
      type: "session",
      date,
      slots,
      locationPreset: isCustom ? "custom" : presetVal,
      locationName,
      locationAddress,
      locationNotes,
      location,
      closed: false,
      updatedAt: serverTimestamp()
    }, { merge: true });

    if (applyDefault) {
      await setDoc(doc(db, "sessions", CONFIG_DOC_ID), {
        type: "config",
        locationPreset: isCustom ? "custom" : presetVal,
        locationName,
        locationAddress,
        locationNotes,
        defaultCapacity: cap,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    $("admin-apply-default").checked = false;
    setMsg("admin-status", applyDefault
      ? `Saved ${formatDateLabel(date)} (${locationName}, ${cap} spots) and set as default for all upcoming Saturdays!`
      : `Saved ${formatDateLabel(date)} (${locationName}, ${cap} spots per block).`
    );
    await loadScheduleAndWorkshops();
    $("admin-date").value = date;
    $("admin-date-select").value = date;
    loadAdminDayFormForDate(date);
    await loadAdminRoster();
  } catch (err) { setMsg("admin-status", err.message, true); }
};

// ADMIN: Roster for Selected Saturday (includes weekly recurring bookings!)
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

  if (!list.length) {
    $("admin-roster").innerHTML = `<p style="color:var(--muted);">No bookings yet for ${esc(formatDateLabel(date))}.</p>`;
    return;
  }
  $("admin-roster").innerHTML = `
    <table>
      <thead><tr><th>Time</th><th>Student</th><th>Subject / Notes</th><th>Parent</th><th></th></tr></thead>
      <tbody>
        ${list.map((b) => `
          <tr>
            <td><strong>${esc(b.time)}</strong>${b.recurring ? `<br><span class="badge-soft">Weekly</span>` : ""}</td>
            <td>${esc(b.studentName)} (Gr. ${esc(b.grade)})</td>
            <td>${esc(b.subject || "STEM")}${b.note ? " — " + esc(b.note) : ""}</td>
            <td>${esc(b.parentName)}<br><span style="font-size:12px;color:var(--muted);">${esc(b.parentEmail)}</span></td>
            <td><button class="btn btn-danger btn-sm" data-del="${esc(b.id)}" data-del-email="${esc(b.parentEmail || "")}">Remove</button></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
  $("admin-roster").querySelectorAll("[data-del]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Remove this booking from the roster?")) return;
      await deleteDoc(doc(db, "bookings", btn.dataset.del));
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
  await setDoc(doc(db, "sessions", date), {
    type: "session",
    date,
    closed: nextClosed,
    updatedAt: serverTimestamp()
  }, { merge: true });
  await loadScheduleAndWorkshops();
};

// ADMIN: Unified Mailing List with 3 tabs (All, Signed Up, Waitlist) and automatic status tagging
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
    const snap = await getDocs(collection(db, "bookings"));
    const today = toYMD(new Date());
    const contacts = new Map();
    const statusSyncPromises = [];

    // Pass 1: all active tutoring & workshop bookings -> automatically tagged "Signed Up"
    snap.docs.forEach((d) => {
      const b = d.data();
      if (b.type === "mailing_list") return;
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

    // Pass 2: all waitlist / mailing_list docs -> "Waitlist" unless they have an active booking (then auto-tagged "Signed Up")
    snap.docs.forEach((d) => {
      const w = d.data();
      if (w.type !== "mailing_list") return;
      const email = (w.parentEmail || "").trim().toLowerCase();
      if (!email) return;

      const existing = contacts.get(email);
      if (existing) {
        existing.waitlistDocIds.push(d.id);
        if (w.status !== "signed_up") {
          statusSyncPromises.push(setDoc(doc(db, "bookings", d.id), { status: "signed_up", updatedAt: serverTimestamp() }, { merge: true }).catch(() => {}));
        }
      } else {
        const entry = {
          email,
          parentName: w.parentName || "Parent",
          status: "waitlist",
          students: new Set(w.studentName ? [`${w.studentName}${w.grade ? ` (Gr. ${w.grade})` : ""}`] : []),
          details: [w.requestedDate ? `Waitlisted for ${formatDateLabel(w.requestedDate)}` : "Added to waitlist"],
          waitlistDocIds: [d.id]
        };
        contacts.set(email, entry);
        if (w.status !== "waitlist") {
          statusSyncPromises.push(setDoc(doc(db, "bookings", d.id), { status: "waitlist", updatedAt: serverTimestamp() }, { merge: true }).catch(() => {}));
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
  } catch (err) {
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
      await Promise.all(ids.map((id) => deleteDoc(doc(db, "bookings", id))));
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
    const existingSnap = await getDocs(query(collection(db, "bookings"), where("type", "==", "mailing_list")));
    const already = existingSnap.docs.some((d) => (d.data().parentEmail || "").trim().toLowerCase() === email);
    if (already) {
      setMsg("admin-add-email-status", `${email} is already on the mailing list.`);
      return;
    }
    await addDoc(collection(db, "bookings"), {
      type: "mailing_list",
      status: "waitlist",
      userId: currentUser.uid,
      parentName: name,
      parentEmail: email,
      studentName: "",
      grade: "",
      requestedDate: "",
      createdAt: serverTimestamp()
    });
    $("admin-add-email-form").reset();
    setMsg("admin-add-email-status", `Added ${email} to the mailing list.`);
    await loadAdminMailingList();
  } catch (err) {
    setMsg("admin-add-email-status", "Could not add email: " + err.message, true);
  }
};

// Initialize Firebase in the background (UI controls are already active immediately)
initFirebase().then((ok) => {
  if (!ok || !auth) return;
  loadPublicConfig();

  // Watch Auth State
  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
      $("auth-view").classList.add("hidden");
      $("dashboard-view").classList.remove("hidden");
      $("user-email").textContent = user.email;
      const snap = await getDoc(doc(db, "users", user.uid));
      userProfile = snap.exists() ? snap.data() : (userProfile || { name: "Parent", role: "parent" });
      $("user-name").textContent = userProfile.name || "Parent";

      hydrateSavedStudentsFromProfile();
      await seedSavedStudentsFromPastBookings();

      const isAdmin = userProfile.role === "admin";
      $("admin-badge").classList.toggle("hidden", !isAdmin);
      $("nav-admin").classList.toggle("hidden", !isAdmin);
      await loadScheduleAndWorkshops();
    } else {
      savedStudents = [];
      $("dashboard-view").classList.add("hidden");
      $("auth-view").classList.remove("hidden");
    }
  });
});
