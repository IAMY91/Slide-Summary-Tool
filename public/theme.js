// Lädt Marke und Design (BRAND_*/THEME_* aus der Server-Konfiguration) und setzt sie als CSS-Variablen.
window.BRAND = { name: 'FolienAI', footer: 'FolienAI', logoText: '' };
window.themeReady = fetch('/api/config')
  .then((r) => r.json())
  .then((c) => {
    const t = c.theme || {};
    const root = document.documentElement.style;
    const set = (k, v) => { if (v) root.setProperty(k, v); };
    set('--primary', t.primary); set('--primary-dark', t.primaryDark); set('--dark', t.dark);
    set('--accent', t.accent); set('--accent2', t.accent2); set('--font', t.font);
    (t.accents || []).slice(0, 3).forEach((col, i) => set(`--accent-${i + 1}`, col));
    window.BRAND = { ...window.BRAND, ...(c.brand || {}) };
    document.querySelectorAll('header.bar h1').forEach((h) => { h.textContent = window.BRAND.name; });
  })
  .catch(() => {});
