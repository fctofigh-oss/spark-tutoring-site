(() => {
  'use strict';
  const form = document.querySelector('.contact-form');
  if (!form) return;
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('.contact-form-status');
  let pending = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending || !form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    if (!data.access_key) {
      status.dataset.state = 'error';
      status.textContent = 'The contact form is being connected. Please email Fctofigh@gmail.com directly for now.';
      return;
    }
    if (data.botcheck) return;
    pending = true;
    button.disabled = true;
    button.textContent = 'Sending…';
    status.dataset.state = 'pending';
    status.textContent = 'Sending your message…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data), signal: controller.signal
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error('Delivery not confirmed');
      status.dataset.state = 'success';
      status.textContent = 'Thanks! Your message has been sent. We’ll reply to the email address you provided.';
      form.reset();
    } catch {
      status.dataset.state = 'error';
      status.textContent = 'We couldn’t confirm delivery. Your message is still here. Please email Fctofigh@gmail.com directly, or try again later.';
    } finally {
      clearTimeout(timeout);
      pending = false;
      button.disabled = false;
      button.textContent = 'Send message';
      status.focus();
    }
  });
})();
