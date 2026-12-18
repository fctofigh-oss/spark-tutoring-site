import { getPortalUser } from './_portal-header.js';

const STORAGE_KEY = 'spark_sat_requests';
const form = document.getElementById('sat-request-form');
const statusEl = document.getElementById('sat-form-status');
const submitBtn = document.getElementById('sat-submit-btn');

function readRequests() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRequestLocally(entry) {
  try {
    const list = [entry, ...readRequests()];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* ignore storage limits */
  }
}

function setStatus(text, isErr = false) {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.className = text ? `msg ${isErr ? 'error' : 'success'}` : 'msg';
}

// Auto-fill parent name & email if signed into the portal
const user = getPortalUser();
if (user && form) {
  const parentInput = document.getElementById('sat-parent');
  const emailInput = document.getElementById('sat-email');
  if (parentInput && !parentInput.value && user.name) parentInput.value = user.name;
  if (emailInput && !emailInput.value && user.email) emailInput.value = user.email;
}

if (form) {
  let pending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pending || !form.reportValidity()) return;
    const raw = Object.fromEntries(new FormData(form));
    if (raw.botcheck) return;

    const entry = {
      id: `sat_${Date.now()}`,
      type: 'sat_request',
      parentName: (raw.parentName || '').trim(),
      parentEmail: (raw.email || '').trim().toLowerCase(),
      studentName: (raw.studentName || '').trim(),
      grade: raw.grade || '11',
      focus: raw.focus || 'Full SAT (Math + Reading & Writing)',
      location: raw.location || 'Central Branch Library',
      duration: raw.duration || '1 hour ($25)',
      availability: (raw.availability || '').trim(),
      targetDate: (raw.targetDate || '').trim(),
      scores: (raw.scores || '').trim(),
      notes: (raw.notes || '').trim(),
      status: 'pending',
      createdAt: Date.now(),
    };

    pending = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting…';
    }
    setStatus('Submitting your in-person SAT tutoring request…');

    saveRequestLocally(entry);

    let emailSent = false;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: raw.access_key,
          subject: `In-Person SAT Tutoring Request ($25/hr): ${entry.studentName} (${entry.focus})`,
          from_name: entry.parentName,
          email: entry.parentEmail,
          message: [
            `Parent / Guardian: ${entry.parentName} (${entry.parentEmail})`,
            `Student: ${entry.studentName} (Grade ${entry.grade})`,
            `Focus: ${entry.focus}`,
            `Library Branch: ${entry.location}`,
            `Session Length: ${entry.duration}`,
            `Preferred Availability: ${entry.availability}`,
            entry.targetDate ? `Target SAT Date: ${entry.targetDate}` : '',
            entry.scores ? `Current / Goal Score: ${entry.scores}` : '',
            entry.notes ? `Notes: ${entry.notes}` : '',
          ].filter(Boolean).join('\n'),
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const json = await res.json();
      emailSent = Boolean(res.ok && json.success === true);
    } catch {
      /* non-blocking: request is already recorded locally */
    }

    form.reset();
    if (user) {
      const parentInput = document.getElementById('sat-parent');
      const emailInput = document.getElementById('sat-email');
      if (parentInput && user.name) parentInput.value = user.name;
      if (emailInput && user.email) emailInput.value = user.email;
    }

    setStatus(
      emailSent
        ? `Request received for ${entry.studentName}! We’ll match you with a 1500+ SAT tutor at ${entry.location} and email ${entry.parentEmail} soon.`
        : `Request saved for ${entry.studentName}! You can also view it in your Portal or email Fctofigh@gmail.com to confirm your $25/hr in-person session.`
    );

    pending = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Request In-Person SAT Tutoring ($25/hr)';
    }
  });
}
