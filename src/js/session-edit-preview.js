// Open the family edit preview from a visible session row.
document.addEventListener('click', event => {
  const button = event.target.closest('[data-edit-session]');
  if (!button) return;
  const row = button.closest('li');
  const editor = document.getElementById('family-edit-heading')?.closest('section');
  if (!row || !editor) return;
  const parent = row.querySelector('.board-parent');
  const date = document.getElementById('admin-date-select');
  const values = {
    'edit-student-name': row.querySelector('strong')?.textContent || '',
    'edit-parent-name': parent?.querySelector('span')?.textContent || '',
    'edit-parent-email': parent?.querySelector('a[href^="mailto:"]')?.textContent || '',
    'edit-parent-phone': parent?.querySelector('a[href^="tel:"]')?.textContent || '',
    'edit-slot-day': date?.selectedOptions[0]?.textContent || '',
    'edit-slot-time': row.closest('.board-row')?.querySelector('.board-time b')?.textContent || ''
  };
  editor.querySelectorAll('input, textarea').forEach(input => {
    if (input.type === 'radio' || input.type === 'checkbox') input.checked = false;
    else input.value = values[input.id] || '';
  });
  const details = editor.querySelector('details');
  if (details) details.open = true;
  editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('edit-student-name')?.focus({ preventScroll: true });
});
