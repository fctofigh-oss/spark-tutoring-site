import { sendAutoEmail } from './_email.js';

const FIREBASE_VER = '13.5.1';
const firebaseConfig = {
  apiKey: 'AIzaSyBke7emEN0kjDmwVKtYSAwjVatEavQwFXg',
  authDomain: 'spark-tutoring-2826d.firebaseapp.com',
  projectId: 'spark-tutoring-2826d',
  storageBucket: 'spark-tutoring-2826d.firebasestorage.app',
  messagingSenderId: '225950279829',
  appId: '1:225950279829:web:6925343f7d36270e5e4198',
};

let db = null;
let fbFs = null;

async function initFirestore() {
  if (db) return true;
  try {
    const [appMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-firestore.js`),
    ]);
    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(firebaseConfig);
    db = fsMod.getFirestore(app);
    fbFs = fsMod;
    return true;
  } catch {
    return false;
  }
}

const form = document.getElementById('tutor-apply-form');
const btn = document.getElementById('ta-submit');
const status = document.getElementById('ta-status');

if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('ta-name')?.value.trim() || '';
    const email = document.getElementById('ta-email')?.value.trim().toLowerCase() || '';
    const phone = document.getElementById('ta-phone')?.value.trim() || '';
    const school = document.getElementById('ta-school')?.value.trim() || '';
    const grade = document.getElementById('ta-grade')?.value || '';
    const shift = document.getElementById('ta-shift')?.value || 'Either (1–3 PM or 3–5 PM)';
    const satScore = document.getElementById('ta-sat')?.value.trim() || '';
    const notes = document.getElementById('ta-notes')?.value.trim() || '';
    const subjects = Array.from(form.querySelectorAll('input[name="subjects"]:checked')).map((c) => c.value);

    if (!name || !email || !school || !grade) {
      status.dataset.state = 'error';
      status.textContent = 'Please fill in your name, email, school, and grade.';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Submitting…';
    status.textContent = '';

    const payload = {
      type: 'tutor_application',
      status: 'pending',
      name,
      email,
      parentEmail: email,
      phone,
      school,
      grade,
      subjects: subjects.length ? subjects : ['Math'],
      shift,
      satScore,
      notes,
      submittedAt: Date.now(),
    };

    try {
      const ok = await initFirestore();
      if (ok && db) {
        await fbFs.addDoc(fbFs.collection(db, 'bookings'), {
          ...payload,
          createdAt: fbFs.serverTimestamp(),
        });
      }
      // Send Resend confirmation + admin alert
      await sendAutoEmail('tutor_apply', payload);
      form.reset();
      status.dataset.state = 'success';
      status.textContent = `Thanks, ${name.split(/\s+/)[0]}! Your tutor application has been received — we’ll email you at ${email} soon.`;
      status.focus();
    } catch {
      status.dataset.state = 'error';
      status.textContent = 'Something went wrong submitting your application. Please try again or email Fctofigh@gmail.com.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Tutor Application';
    }
  });
}
