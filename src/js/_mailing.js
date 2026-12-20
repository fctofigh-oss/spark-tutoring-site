/** Reads a mailing list choice, or changes it when `subscribed` is given. `who` is { t } or { idToken }. */
export async function mailingList(who, subscribed) {
  try {
    const r = await fetch('/api/mailing-list', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...who, subscribed }),
    });
    return { status: r.status, ...(await r.json()) };
  } catch {
    return { ok: false };
  }
}
