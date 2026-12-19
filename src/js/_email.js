// Client helper for Spark Tutoring's Resend automatic email bot (/api/email).
export async function sendAutoEmail(kind, data, idToken = '') {
  try {
    const res = await fetch('/api/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, data, idToken }),
    });
    return await res.json().catch(() => ({ ok: false }));
  } catch {
    return { ok: false, offline: true };
  }
}

export async function getEmailBotStatus() {
  try {
    const res = await fetch('/api/email/status', { cache: 'no-store' });
    if (!res.ok) return { configured: false };
    return await res.json();
  } catch {
    return { configured: false };
  }
}
