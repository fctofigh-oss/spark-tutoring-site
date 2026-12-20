import { mailingList } from './_mailing.js';
import { escapeHtml } from './_extras.js';

const box = document.querySelector('[data-unsubscribe]');
const t = new URLSearchParams(location.search).get('t') || '';

const render = (text, label, next) => {
  box.innerHTML = `<p role="status">${text}</p>${label ? `<div class="actions"><button class="button${next ? '' : ' button-gold'}" type="button">${label}</button></div><p class="status-msg" role="alert"></p>` : ''}`;
  const btn = box.querySelector('button');
  if (btn) btn.onclick = async () => {
    btn.disabled = true;
    const r = await mailingList({ t }, next);
    if (r.ok) { show(r); return; }
    btn.disabled = false;
    const msg = box.querySelector('.status-msg');
    msg.dataset.state = 'error';
    msg.textContent = 'That didn’t go through. Please try again.';
  };
};

function show(r) {
  const who = `<strong>${escapeHtml(r.email)}</strong>`;
  if (r.subscribed) render(`${who} is on the mailing list for news and open spots. If you leave, you’ll still get confirmations and reminders for sessions you book.`, 'Unsubscribe', false);
  else render(`${who} is off the mailing list. You’ll still get confirmations and reminders for sessions you book.`, 'Join again', true);
}

const first = t ? await mailingList({ t }) : { status: 403 };
if (first.ok) show(first);
else if (first.status === 403) render('This link isn’t working. You can turn off the mailing list in your <a href="/account">account settings</a>, or email <a href="mailto:Fctofigh@gmail.com">Fctofigh@gmail.com</a> and we’ll take you off.');
else render('The mailing list didn’t load. Refresh the page to try again, or email <a href="mailto:Fctofigh@gmail.com">Fctofigh@gmail.com</a>.');
