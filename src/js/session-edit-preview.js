// Fill the edit form from the selected session's available details.
document.addEventListener('click', event => {
  const button = event.target.closest('[data-edit-session]');
  if (!button) return;
  const editor = document.getElementById('family-edit-heading')?.closest('section');
  if (!editor) return;
  let data;
  try {
    data = JSON.parse(button.dataset.editValues || '{}');
  } catch {
    return;
  }
  const values = {
    'edit-parent-name': data.parentName,
    'edit-parent-email': data.email,
    'edit-parent-phone': data.phone,
    'edit-student-name': data.studentName,
    'edit-school': data.school,
    'edit-topic': data.topic,
    'edit-notes': data.notes,
    'edit-slot-day': data.day || document.getElementById('admin-date-select')?.selectedOptions[0]?.textContent,
    'edit-slot-time': data.time,
    'edit-slot-location': data.location
  };
  Object.entries(values).forEach(([id, value]) => {
    const input = document.getElementById(id);
    if (input) input.value = value ?? '';
  });
  const grade = String(data.grade ?? '').trim().replace(/(?:st|nd|rd|th)?\s*grade$/i, '').replace(/(\d+)(st|nd|rd|th)$/i, '$1').trim().toLowerCase();
  const subject = String(data.subject ?? '').trim().toLowerCase();
  editor.querySelectorAll('input[name="edit-grade"]').forEach(input => {
    input.checked = Boolean(grade) && input.value.toLowerCase() === grade;
  });
  editor.querySelectorAll('input[name="edit-subject"]').forEach(input => {
    input.checked = Boolean(subject) && input.value.toLowerCase() === subject;
  });
  const firstTime = document.getElementById('edit-first-time');
  const photo = document.getElementById('edit-photo');
  if (firstTime) firstTime.checked = data.firstTime === true;
  if (photo) photo.checked = data.photo === true;
  const details = editor.querySelector('details');
  if (details) details.open = true;
  editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('edit-parent-name')?.focus({ preventScroll: true });
});
