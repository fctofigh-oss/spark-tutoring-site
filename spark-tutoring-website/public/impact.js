(() => {
  'use strict';
  const panel = document.querySelector('[data-impact-metrics]');
  const refresh = document.querySelector('[data-impact-refresh]');
  const status = document.querySelector('[data-impact-status]');
  const checked = document.querySelector('[data-impact-checked]');
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  let loading = false;
  let hasTotals = false;

  async function loadTotals() {
    if (loading) return;
    loading = true;
    panel.setAttribute('aria-busy', 'true');
    refresh.disabled = true;
    refresh.textContent = 'Checking…';
    if (!hasTotals) status.textContent = 'Checking the latest totals…';
    try {
      const response = await fetch('/api/impact', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Totals unavailable');
      const result = await response.json();
      const keys = ['sessions', 'students', 'studentHours', 'tutorHours'];
      if (!keys.every((key) => Number.isFinite(result.metrics?.[key]) && result.metrics[key] >= 0)) throw new Error('Invalid totals');
      const checkedAt = new Date(result.checkedAt);
      if (Number.isNaN(checkedAt.getTime())) throw new Error('Invalid check time');
      for (const key of keys) panel.querySelector(`[data-metric="${key}"]`).textContent = number.format(result.metrics[key]);
      hasTotals = true;
      status.textContent = result.stale ? 'Showing the last successful totals. We’ll check again shortly.' : 'Live totals · checks automatically every minute';
      const time = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(checkedAt);
      checked.textContent = `Last checked ${time}`;
    } catch {
      status.textContent = hasTotals ? 'Showing the last successful totals. Try refreshing again shortly.' : 'Live totals are temporarily unavailable. Please try refreshing.';
    } finally {
      loading = false;
      panel.setAttribute('aria-busy', 'false');
      refresh.disabled = false;
      refresh.textContent = 'Refresh totals';
    }
  }
  refresh.addEventListener('click', loadTotals);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadTotals(); });
  window.setInterval(() => { if (!document.hidden) loadTotals(); }, 60000);
  loadTotals();
})();
