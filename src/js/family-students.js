// Student card controls for the family setup form.
const cards = document.getElementById('studentCards');
const add = document.getElementById('addStudent');
const limit = document.getElementById('studentLimit');

if (cards && add && limit) {
  const template = cards.querySelector('.student-card').cloneNode(true);
  let nextIndex = 1;
  const maxStudents = 4;

  function refreshCards() {
    const students = [...cards.querySelectorAll('.student-card')];
    students.forEach((card, position) => {
      card.querySelector('h3').textContent = 'Student ' + (position + 1);
      const remove = card.querySelector('[data-remove-student]');
      if (remove) remove.setAttribute('aria-label', 'Remove student ' + (position + 1));
    });
    add.disabled = students.length >= maxStudents;
    limit.textContent = students.length >= maxStudents
      ? 'You have added the maximum of 4 students.'
      : 'Up to 4 students can be added.';
  }

  function makeCard(index) {
    const card = template.cloneNode(true);
    card.dataset.studentIndex = String(index);
    const ids = new Map();
    card.querySelectorAll('input, textarea, select').forEach(input => {
      const oldId = input.id;
      if (oldId) {
        const newId = oldId + '-student-' + index;
        ids.set(oldId, newId);
        input.id = newId;
      }
      if (input.dataset.field === 'grade' || input.dataset.field === 'subject') {
        input.name = input.dataset.field + '-' + index;
      } else if (input.name) {
        input.name = input.name + '-' + index;
      }
      if (input.type === 'radio' || input.type === 'checkbox') {
        input.checked = false;
        input.defaultChecked = false;
      } else {
        input.value = '';
        input.defaultValue = '';
      }
    });
    card.querySelectorAll('label[for]').forEach(label => {
      if (ids.has(label.htmlFor)) label.htmlFor = ids.get(label.htmlFor);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-sm';
    remove.dataset.removeStudent = '';
    remove.textContent = 'Remove';
    card.querySelector('.student-card-head').append(remove);
    return card;
  }

  add.addEventListener('click', () => {
    if (cards.querySelectorAll('.student-card').length >= maxStudents) return;
    const card = makeCard(nextIndex++);
    cards.append(card);
    refreshCards();
    card.querySelector('[data-field="studentName"]').focus();
  });

  cards.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-student]');
    if (!remove || !cards.contains(remove)) return;
    const card = remove.closest('.student-card');
    if (!card || card.dataset.studentIndex === '0') return;
    card.remove();
    refreshCards();
    add.focus();
  });

  refreshCards();
}
