// Tutor volunteer form on /volunteer.
const $ = (s, r = document) => r.querySelector(s);
const form = $('[data-volunteer-form]');
const status = $('[data-volunteer-status]');
const FIELDS = ['name', 'email', 'phone', 'school', 'grade', 'subjects', 'availability', 'commit'];

function setError(name, msg) {
  const field = $(`[data-field="${name}"]`);
  const err = $(`[data-error="${name}"]`);
  if (!field || !err) return;
  field.classList.toggle('has-error', Boolean(msg));
  err.textContent = msg || '';
  if (!err.id) err.id = `verr-${name}`;
  const target = field.matches('fieldset') ? field : $(`[name="${name}"]`, field);
  if (target) { target.setAttribute('aria-invalid', msg ? 'true' : 'false'); target.setAttribute('aria-describedby', err.id); }
}

function values() {
  const f = form.elements;
  const checked = (n) => [...form.querySelectorAll(`[name="${n}"]:checked`)].map((i) => i.value);
  return {
    name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), school: f.school.value.trim(),
    grade: checked('grade')[0] || '', subjects: checked('subjects'), gradeLevels: checked('gradeLevels'),
    availability: checked('availability')[0] || '', experience: f.experience.value, heardFrom: f.heardFrom.value.trim(),
    sslHours: f.sslHours.checked, commit: f.commit.checked, website: f.website.value,
  };
}

function check(v) {
  const e = {};
  if (v.name.length < 2) e.name = 'Please enter your full name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) e.email = 'Please enter a valid email address.';
  if (v.phone && !/^[+()\d\s.-]{7,30}$/.test(v.phone)) e.phone = 'Please enter a valid phone number, or leave it blank.';
  if (v.school.length < 2) e.school = 'Please enter your school.';
  if (!v.grade) e.grade = 'Please choose your grade.';
  if (!v.subjects.length) e.subjects = 'Pick at least one subject you can help with.';
  if (!v.availability) e.availability = 'Please tell us how often you can come.';
  if (!v.commit) e.commit = 'Please confirm you can arrive on time and stay for your shift.';
  return e;
}

function showErrors(errors) {
  FIELDS.forEach((n) => setError(n, errors[n]));
  const firstBad = FIELDS.find((n) => errors[n]);
  if (firstBad) {
    const el = $(`[data-field="${firstBad}"]`);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    ($('input:not([type=hidden])', el) || el).focus({ preventScroll: true });
  }
  return Boolean(firstBad);
}

form.addEventListener('change', (e) => { if (e.target.name && $(`[data-field="${e.target.name}"]`)?.classList.contains('has-error')) setError(e.target.name, check(values())[e.target.name]); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  status.removeAttribute('data-state');
  const v = values();
  if (showErrors(check(v))) return;
  const btn = $('[data-submit]');
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const r = await fetch('/api/tutors', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (d.details) showErrors(d.details);
      status.dataset.state = 'error'; status.textContent = d.error || 'Something went wrong. Please try again.';
      return;
    }
    form.hidden = true;
    const done = $('[data-volunteer-done]');
    done.hidden = false;
    if (d.firstName) $('[data-done-title]').textContent = `Thanks, ${d.firstName}!`;
    done.focus({ preventScroll: true });
    done.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    status.dataset.state = 'error'; status.textContent = 'We couldn’t reach the server. Check your connection and try again.';
  } finally {
    btn.disabled = false; btn.textContent = 'Send application';
  }
});
