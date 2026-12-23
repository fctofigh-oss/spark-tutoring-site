// In-page family detail drafts. No account records are read or written.
const form = document.getElementById('family-draft-form');
const select = document.getElementById('family-draft-select');
const cards = document.getElementById('draft-students');
const template = document.getElementById('draft-student-template');
const add = document.getElementById('draft-add-student');
const status = document.getElementById('family-draft-status');

if (form && select && cards && template && add && status) {
  const drafts = new Map();
  let nextId = 1;
  const keys = ['parentName', 'email', 'phone', 'notes', 'photoOk'];

  function refresh() {
    const students = [...cards.children];
    students.forEach((card, i) => {
      card.querySelector('h3').textContent = 'Student ' + (i + 1);
      card.querySelector('[data-remove-draft]').hidden = i === 0;
    });
    add.disabled = students.length >= 4;
  }

  function addStudent(values = {}) {
    if (cards.children.length >= 4) return;
    const card = template.content.firstElementChild.cloneNode(true);
    card.querySelectorAll('[data-key]').forEach(input => {
      if (input.type === 'checkbox') input.checked = Boolean(values[input.dataset.key]);
      else input.value = values[input.dataset.key] || '';
    });
    card.querySelector('[data-remove-draft]').addEventListener('click', () => {
      if (cards.firstElementChild === card) return;
      card.remove();
      refresh();
    });
    cards.append(card);
    refresh();
  }

  function showDraft() {
    const data = drafts.get(select.value) || {};
    keys.forEach(key => {
      const input = form.elements.namedItem(key);
      if (input.type === 'checkbox') input.checked = Boolean(data[key]);
      else input.value = data[key] || '';
    });
    cards.replaceChildren();
    (data.students?.length ? data.students : [{}]).forEach(addStudent);
  }

  add.addEventListener('click', () => addStudent());
  select.addEventListener('change', () => {
    showDraft();
    status.textContent = 'Draft loaded.';
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = {};
    keys.forEach(key => {
      const input = form.elements.namedItem(key);
      data[key] = input.type === 'checkbox' ? input.checked : input.value.trim();
    });
    data.students = [...cards.children].map(card => {
      const student = {};
      card.querySelectorAll('[data-key]').forEach(input => {
        student[input.dataset.key] = input.type === 'checkbox' ? input.checked : input.value.trim();
      });
      return student;
    });
    const id = select.value || String(nextId++);
    drafts.set(id, data);
    let option = [...select.options].find(item => item.value === id);
    if (!option) {
      option = document.createElement('option');
      option.value = id;
      select.append(option);
    }
    option.textContent = data.parentName + ' — ' + data.email;
    select.value = id;
    status.textContent = 'Draft saved in this open page only.';
  });
  showDraft();
}
