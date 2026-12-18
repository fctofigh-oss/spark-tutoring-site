// Site-wide accessibility & display preferences persisted in localStorage.
export const A11Y_KEY = 'spark_a11y_prefs';

export const DEFAULT_A11Y = {
  textSize: 'normal', // 'normal' | 'lg' | 'xl'
  reduceMotion: false,
  highContrast: false,
  readingSpacing: false,
  underlineLinks: false,
};

export function getA11yPrefs() {
  try {
    const raw = localStorage.getItem(A11Y_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return { ...DEFAULT_A11Y, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DEFAULT_A11Y };
  }
}

export function applyA11yPrefs(prefs = getA11yPrefs()) {
  const root = document.documentElement;
  root.classList.toggle('a11y-text-lg', prefs.textSize === 'lg');
  root.classList.toggle('a11y-text-xl', prefs.textSize === 'xl');
  root.classList.toggle('a11y-reduce-motion', Boolean(prefs.reduceMotion));
  root.classList.toggle('a11y-high-contrast', Boolean(prefs.highContrast));
  root.classList.toggle('a11y-reading-spacing', Boolean(prefs.readingSpacing));
  root.classList.toggle('a11y-underline-links', Boolean(prefs.underlineLinks));
  window.dispatchEvent(new CustomEvent('spark:a11y-change', { detail: prefs }));
}

export function saveA11yPrefs(patch) {
  const next = { ...getA11yPrefs(), ...patch };
  try {
    localStorage.setItem(A11Y_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage limits */
  }
  applyA11yPrefs(next);
  return next;
}

export function resetA11yPrefs() {
  try {
    localStorage.removeItem(A11Y_KEY);
  } catch {
    /* ignore */
  }
  applyA11yPrefs({ ...DEFAULT_A11Y });
  return { ...DEFAULT_A11Y };
}

export function initA11y() {
  applyA11yPrefs(getA11yPrefs());
  window.addEventListener('storage', (e) => {
    if (e.key === A11Y_KEY) applyA11yPrefs(getA11yPrefs());
  });
}
