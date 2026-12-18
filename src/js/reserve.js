import { setPortalUser } from './_portal-header.js';

// Keep false in production so live Firebase Auth is always active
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

const TIME_SLOTS = [
  "1:00 PM", "1:30 PM", "2:00 PM", "2:30 PM",
  "3:00 PM", "3:30 PM", "4:00 PM", "4:30 PM"
];
const MAX_PER_DAY = 3;
const CONFIG_DOC_ID = "site_config";
const STORAGE_KEYS = {
  previewSessions: "spark_preview_sessions_v1",
  previewBookings: "spark_preview_bookings_v1",
  unlockedCodes: "spark_unlocked_codes_v1"
};
const DEFAULT_CONFIG = {
  locationName: "Central Branch Library",
  locationAddress: "10375 Little Patuxent Pkwy, Columbia, MD 21044",
  locationNotes: "",
  defaultCapacity: 4,
  accessCodeEnabled: false,
  accessCode: ""
};

let app = null;
let auth = null;
let db = null;
let onAuthStateChanged, doc, setDoc, getDoc, getDocs, addDoc, collection, query, where, serverTimestamp;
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
      ({ onAuthStateChanged } = authMod);
      ({ doc, setDoc, getDoc, getDocs, addDoc, collection, query, where, serverTimestamp } = fsMod);
      app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
      auth = authMod.getAuth(app);
      db = fsMod.getFirestore(app);
      return true;
    } catch {
      return false;
    }
  })();
  return firebaseReadyPromise;
}

const $ = (id) => document.getElementById(id);
const esc = (str) => String(str ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

function setMsg(id, text, isErr = false) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = text ? "msg " + (isErr ? "error" : "success") : "msg";
}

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

function formatLocationLine(overrideLocation, cfg) {
  if (overrideLocation && overrideLocation.trim()) return overrideLocation.trim();
  const name = cfg.locationName || DEFAULT_CONFIG.locationName;
  const addr = cfg.locationAddress || DEFAULT_CONFIG.locationAddress;
  const notes = cfg.locationNotes ? ` (${cfg.locationNotes})` : "";
  return `${name} · ${addr}${notes}`;
}

function mergeById(primary, secondary) {
  const map = new Map();
  secondary.forEach((item) => { if (item?.id) map.set(item.id, item); });
  primary.forEach((item) => { if (item?.id) map.set(item.id, item); });
  return Array.from(map.values());
}

// Parse date & times from URL query string (or sessionStorage fallback)
function parseRequestedBooking() {
  const params = new URLSearchParams(window.location.search);
  let date = (params.get("date") || "").trim();
  let rawTimes = (params.get("times") || "").trim();

  if (!date || !rawTimes) {
    try {
      const cached = JSON.parse(sessionStorage.getItem("spark_pending_reserve") || "null");
      if (cached && cached.date && Array.isArray(cached.times)) {
        if (!date) date = cached.date;
        if (!rawTimes) rawTimes = cached.times.join(",");
      }
    } catch { /* ignore */ }
  }

  const times = [...new Set(
    rawTimes.split(",").map((t) => t.trim()).filter((t) => TIME_SLOTS.includes(t))
  )].sort((a, b) => TIME_SLOTS.indexOf(a) - TIME_SLOTS.indexOf(b));

  return { date, times };
}

let previewMode = PAUSE_AUTH_FOR_PREVIEW;
let currentUser = null;
let userProfile = null;
let siteConfig = { ...DEFAULT_CONFIG };
let dayOverride = null;
let savedStudents = [];
let selectedDate = "";
let selectedTimes = [];

function getLocalStudentKey(uid) {
  return `spark_saved_students_${uid}`;
}

function loadLocalStudents(uid) {
  try {
    const raw = localStorage.getItem(getLocalStudentKey(uid));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s) => s && s.name) : [];
  } catch {
    return [];
  }
}

function persistLocalStudents(uid, list) {
  writeLS(getLocalStudentKey(uid), list);
}

function hydrateSavedStudents() {
  if (!currentUser) return;
  const fromProfile = Array.isArray(userProfile?.savedStudents) ? userProfile.savedStudents : [];
  const legacy = userProfile?.savedStudentName
    ? [{ name: userProfile.savedStudentName, grade: userProfile.savedStudentGrade || "K", subject: userProfile.savedStudentSubject || "Math" }]
    : [];
  const fromLocal = loadLocalStudents(currentUser.uid);

  const byKey = new Map();
  [...fromProfile, ...legacy, ...fromLocal].forEach((s) => {
    if (!s || !s.name) return;
    const key = s.name.trim().toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { name: s.name.trim(), grade: String(s.grade || "K"), subject: s.subject || "Math" });
    }
  });
  savedStudents = Array.from(byKey.values());
  persistLocalStudents(currentUser.uid, savedStudents);
}

async function saveStudentPreference(student) {
  if (!currentUser || !student?.name) return;
  const clean = {
    name: student.name.trim(),
    grade: String(student.grade || "K"),
    subject: student.subject || "Math"
  };
  const key = clean.name.toLowerCase();
  savedStudents = [clean, ...savedStudents.filter((s) => s.name.trim().toLowerCase() !== key)].slice(0, 6);
  persistLocalStudents(currentUser.uid, savedStudents);
  if (!previewMode && db) {
    try {
      await setDoc(doc(db, "users", currentUser.uid), {
        savedStudents,
        savedStudentName: clean.name,
        savedStudentGrade: clean.grade,
        savedStudentSubject: clean.subject
      }, { merge: true });
    } catch { /* ignore */ }
  }
}

function renderSavedStudentChips() {
  const wrap = $("reserve-saved-students");
  if (!wrap) return;
  if (!savedStudents.length) {
    wrap.classList.add("hidden");
    wrap.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  wrap.innerHTML = `<span class="chips-label">Saved students:</span>` + savedStudents.map((s, idx) =>
    `<button type="button" class="student-chip" data-idx="${idx}">${esc(s.name)} (Gr. ${esc(s.grade)})</button>`
  ).join("");
  wrap.querySelectorAll(".student-chip").forEach((chip) => {
    chip.onclick = () => {
      const s = savedStudents[Number(chip.dataset.idx)];
      if (!s) return;
      $("r-student").value = s.name;
      $("r-grade").value = s.grade || "K";
      if (s.subject) $("r-subject").value = s.subject;
    };
  });
}

function prefillStudentFields() {
  renderSavedStudentChips();
  const primary = savedStudents[0];
  if (primary) {
    if (!$("r-student").value) $("r-student").value = primary.name || "";
    $("r-grade").value = primary.grade || "K";
    if (primary.subject) $("r-subject").value = primary.subject;
  }
}

function getRequiredAccessCode() {
  if (dayOverride && /^\d{4}$/.test(dayOverride.accessCode || "")) {
    return { code: dayOverride.accessCode, scopeKey: "day:" + selectedDate };
  }
  if (siteConfig.accessCodeEnabled && /^\d{4}$/.test(siteConfig.accessCode || "")) {
    return { code: siteConfig.accessCode, scopeKey: "global" };
  }
  return null;
}

function isLockedForCurrentUser() {
  const lockInfo = getRequiredAccessCode();
  if (!lockInfo) return false;
  if (userProfile?.role === "admin") return false;
  const saved = readLS(STORAGE_KEYS.unlockedCodes, {});
  return !(saved && saved[lockInfo.scopeKey] === lockInfo.code);
}

function showView(viewId) {
  ["reserve-loading", "reserve-auth-gate", "reserve-blocked-gate", "reserve-form-wrap", "reserve-success-card"].forEach((id) => {
    $(id)?.classList.toggle("hidden", id !== viewId);
  });
}

function showBlocked(title, desc) {
  $("reserve-blocked-title").textContent = title;
  $("reserve-blocked-desc").textContent = desc;
  showView("reserve-blocked-gate");
}

function renderSelectedTimesChips() {
  const wrap = $("reserve-times-chips");
  if (!wrap) return;
  wrap.innerHTML = selectedTimes.map((t) => `
    <span class="reserve-time-pill">
      <span>${esc(t)}</span>
      ${selectedTimes.length > 1 ? `<button type="button" data-remove-time="${esc(t)}" aria-label="Remove ${esc(t)}">&times;</button>` : ""}
    </span>
  `).join("");

  wrap.querySelectorAll("[data-remove-time]").forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.removeTime;
      if (selectedTimes.length <= 1) return;
      selectedTimes = selectedTimes.filter((t) => t !== target);
      const nextUrl = `/reserve?date=${encodeURIComponent(selectedDate)}&times=${encodeURIComponent(selectedTimes.join(","))}`;
      history.replaceState(null, "", nextUrl);
      try { sessionStorage.setItem("spark_pending_reserve", JSON.stringify({ date: selectedDate, times: selectedTimes })); } catch { /* ignore */ }
      renderSelectedTimesChips();
    };
  });

  const count = selectedTimes.length;
  $("r-submit-btn").textContent = count === 1 ? "Confirm Booking" : `Confirm Booking (${count} Spots)`;
  $("reserve-heading").textContent = count === 1 ? "Book Your Session" : `Book ${count} Sessions`;
}

async function loadSessionMeta() {
  if (previewMode) {
    const map = readLS(STORAGE_KEYS.previewSessions, {});
    siteConfig = { ...DEFAULT_CONFIG, ...(map[CONFIG_DOC_ID] || {}) };
    dayOverride = map[selectedDate] || null;
    return;
  }
  const [cfgSnap, daySnap] = await Promise.all([
    getDoc(doc(db, "sessions", CONFIG_DOC_ID)).catch(() => null),
    getDoc(doc(db, "sessions", selectedDate)).catch(() => null)
  ]);
  siteConfig = cfgSnap?.exists() ? { ...DEFAULT_CONFIG, ...cfgSnap.data() } : { ...DEFAULT_CONFIG };
  dayOverride = daySnap?.exists() ? daySnap.data() : null;
}

async function getActiveTutoringBookingsForDate(date) {
  let candidates;
  if (previewMode) {
    candidates = readLS(STORAGE_KEYS.previewBookings, []);
  } else {
    const [dateSnap, recSnap] = await Promise.all([
      getDocs(query(collection(db, "bookings"), where("date", "==", date))),
      getDocs(query(collection(db, "bookings"), where("recurring", "==", true)))
    ]);
    const dateList = dateSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const recList = recSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    candidates = mergeById(dateList, recList);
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

async function addBookingDoc(data) {
  if (previewMode) {
    const list = readLS(STORAGE_KEYS.previewBookings, []);
    const id = `preview_b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    list.push({ id, ...data, createdAt: Date.now() });
    writeLS(STORAGE_KEYS.previewBookings, list);
    return id;
  }
  const ref = await addDoc(collection(db, "bookings"), { ...data, createdAt: serverTimestamp() });
  return ref.id;
}

async function syncWaitlistTagForEmail(rawEmail) {
  if (!rawEmail) return;
  const targetEmail = rawEmail.trim().toLowerCase();
  if (!targetEmail) return;
  try {
    if (previewMode) {
      const list = readLS(STORAGE_KEYS.previewBookings, []);
      let changed = false;
      list.forEach((b) => {
        if (b.type === "mailing_list" && (b.parentEmail || "").trim().toLowerCase() === targetEmail && b.status !== "signed_up") {
          b.status = "signed_up";
          changed = true;
        }
      });
      if (changed) writeLS(STORAGE_KEYS.previewBookings, list);
      return;
    }
    const snap = await getDocs(query(collection(db, "bookings"), where("type", "==", "mailing_list")));
    await Promise.all(snap.docs.map((d) => {
      const data = d.data();
      if ((data.parentEmail || "").trim().toLowerCase() !== targetEmail || data.status === "signed_up") {
        return Promise.resolve();
      }
      return setDoc(doc(db, "bookings", d.id), { status: "signed_up", updatedAt: serverTimestamp() }, { merge: true });
    }));
  } catch { /* non-blocking if user lacks collection-wide read */ }
}

async function hydrateReservePage() {
  const parsed = parseRequestedBooking();
  selectedDate = parsed.date;
  selectedTimes = parsed.times;

  if (!isSaturdayYMD(selectedDate) || !selectedTimes.length) {
    showBlocked(
      "Select a Saturday Spot First",
      "Choose one or more available Saturday time slots on the Sessions page before filling out this booking form."
    );
    return;
  }

  await loadSessionMeta();

  if (dayOverride?.closed) {
    showBlocked(
      "This Saturday Is Closed",
      `No tutoring session is scheduled for ${formatDateLabel(selectedDate)}. Please pick another Saturday.`
    );
    return;
  }

  if (isLockedForCurrentUser()) {
    showBlocked(
      "Early Access Code Required",
      "Sessions are currently locked for early access. Please return to the Sessions page and enter your 4-digit access code first."
    );
    return;
  }

  hydrateSavedStudents();

  $("reserve-date-display").textContent = formatDateLabel(selectedDate);
  $("reserve-location-display").textContent = formatLocationLine(dayOverride?.location || "", siteConfig);
  const displayName = userProfile?.name || currentUser?.displayName || "Parent";
  $("reserve-parent-display").textContent = currentUser?.email ? `${displayName} · ${currentUser.email}` : displayName;
  renderSelectedTimesChips();
  prefillStudentFields();
  setMsg("reserve-error", "");

  // Gently warm the sky to match the selected spot count
  const level = Math.min(1, selectedTimes.length / MAX_PER_DAY);
  document.documentElement.style.setProperty("--sky-hover-glow", String(0.35 + level * 0.45));
  window.dispatchEvent(new CustomEvent("spark:glow", { detail: { level, subtle: false } }));

  showView("reserve-form-wrap");
  ($("r-student").value ? $("r-note") : $("r-student")).focus();
}

$("reserve-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!currentUser || !selectedDate || !selectedTimes.length) return;

  const studentName = $("r-student").value.trim();
  const grade = $("r-grade").value;
  const subject = $("r-subject").value;
  const note = $("r-note").value.trim();
  const recurring = $("r-recurring").checked;
  if (!studentName) return;

  const submitBtn = $("r-submit-btn");
  const prevLabel = submitBtn.textContent;
  submitBtn.disabled = true;
  submitBtn.textContent = "Confirming...";
  setMsg("reserve-error", "");

  try {
    if (isLockedForCurrentUser()) {
      throw new Error("This session requires a 4-digit early access code to book.");
    }
    const active = await getActiveTutoringBookingsForDate(selectedDate);
    const myCount = active.filter((b) => b.userId === currentUser.uid).length;
    if (myCount + selectedTimes.length > MAX_PER_DAY) {
      throw new Error(`You've reached the maximum of ${MAX_PER_DAY} slots for ${formatDateLabel(selectedDate)}.`);
    }
    for (const time of selectedTimes) {
      const cap = Number(dayOverride?.slots?.[time] ?? siteConfig.defaultCapacity ?? 4);
      const taken = active.filter((b) => b.time === time).length;
      if (taken >= cap) {
        throw new Error(`Sorry, the ${time} slot just filled up. Please go back and pick another time.`);
      }
    }

    const parentName = userProfile?.name || currentUser.displayName || "Parent";
    await Promise.all(selectedTimes.map((time) => addBookingDoc({
      type: "tutoring",
      userId: currentUser.uid,
      parentName,
      parentEmail: currentUser.email || "",
      date: selectedDate,
      startDate: selectedDate,
      time,
      recurring,
      studentName,
      grade,
      subject,
      note
    })));

    await saveStudentPreference({ name: studentName, grade, subject });
    await syncWaitlistTagForEmail(currentUser.email);

    try { sessionStorage.removeItem("spark_pending_reserve"); } catch { /* ignore */ }

    setPortalUser({
      name: parentName,
      email: currentUser.email || "",
      photoURL: currentUser.photoURL || userProfile?.photoURL || "",
      role: userProfile?.role || "parent",
      hasBookings: true,
      preview: previewMode
    });

    const timeSummary = selectedTimes.join(", ");
    const locationLine = formatLocationLine(dayOverride?.location || "", siteConfig);
    $("reserve-success-title").textContent = selectedTimes.length === 1 ? "Session Confirmed!" : `${selectedTimes.length} Sessions Confirmed!`;
    $("reserve-success-summary").textContent = recurring
      ? `${studentName} is booked for every Saturday at ${timeSummary} (starting ${formatDateLabel(selectedDate)}).`
      : `${studentName} is booked for ${formatDateLabel(selectedDate)} at ${timeSummary}.`;
    $("reserve-success-details").innerHTML = `
      <div><strong>Student:</strong> ${esc(studentName)} (Grade ${esc(grade)})</div>
      <div><strong>Subject:</strong> ${esc(subject)}${note ? ` — ${esc(note)}` : ""}</div>
      <div><strong>Schedule:</strong> ${recurring ? `Every Saturday · starting ${esc(formatDateLabel(selectedDate))}` : esc(formatDateLabel(selectedDate))}</div>
      <div><strong>Time(s):</strong> ${esc(timeSummary)}</div>
      <div><strong>Location:</strong> ${esc(locationLine)}</div>
    `;

    $("reserve-heading").textContent = "You're All Set!";
    $("reserve-lead").textContent = "Your booking has been saved to your Spark Tutoring account.";
    showView("reserve-success-card");
  } catch (err) {
    setMsg("reserve-error", (err?.message || "Could not complete booking.").replace("Firebase: ", ""), true);
    submitBtn.disabled = false;
    submitBtn.textContent = prevLabel;
  }
};

// Startup
if (PAUSE_AUTH_FOR_PREVIEW) {
  currentUser = { uid: "preview-admin", email: "Fctofigh@gmail.com", photoURL: "" };
  userProfile = { name: "Finn (Preview)", email: "Fctofigh@gmail.com", role: "admin" };
  setPortalUser({
    name: userProfile.name,
    email: currentUser.email,
    photoURL: "",
    role: userProfile.role,
    preview: true
  });
  hydrateReservePage();
} else {
  initFirebase().then((ok) => {
    if (!ok || !auth) {
      showBlocked("Connection Issue", "Could not connect to Spark Tutoring booking services. Please refresh and try again.");
      return;
    }
    onAuthStateChanged(auth, async (user) => {
      currentUser = user;
      if (!user) {
        setPortalUser(null);
        showView("reserve-auth-gate");
        return;
      }
      const snap = await getDoc(doc(db, "users", user.uid)).catch(() => null);
      userProfile = snap?.exists()
        ? snap.data()
        : { name: user.displayName || "Parent", email: user.email || "", photoURL: user.photoURL || "", role: "parent" };
      if ((user.email || "").toLowerCase() === "fctofigh@gmail.com") userProfile.role = "admin";
      setPortalUser({
        name: userProfile.name || user.displayName || "Parent",
        email: user.email || "",
        photoURL: user.photoURL || userProfile.photoURL || "",
        role: userProfile.role || "parent",
        preview: false
      });
      await hydrateReservePage();
    });
  });
}
