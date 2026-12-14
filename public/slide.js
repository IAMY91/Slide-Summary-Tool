// Rendert ein Folienobjekt als 16:9-HTML (Farben/Schrift über CSS-Variablen, siehe theme.js). Nur textContent -> kein HTML-Injection-Risiko.
// Typen: overview | facts | grid | quote | goals  (entsprechen den Library-Folien 15, 16, 20, 25, 38)
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function column(sec, extraClass = '') {
  const c = el('div', `c ${extraClass}`.trim());
  c.append(el('h3', '', sec.heading));
  const ul = el('ul');
  for (const b of sec.bullets) ul.append(el('li', '', b));
  c.append(ul);
  return c;
}

const BUILDERS = {
  overview(slide, root) {
    const cols = el('div', 'cols');
    slide.sections.forEach((s) => cols.append(column(s)));
    root.append(el('h2', '', slide.title), cols);
    if (slide.takeaway) root.append(el('div', 'take', slide.takeaway));
  },
  facts(slide, root) {
    root.classList.add('light');
    const nums = el('div', 'nums cols');
    const cols = el('div', 'cols body');
    slide.sections.forEach((s, i) => {
      nums.append(el('div', `num n${i + 1}`, `0${i + 1}`));
      cols.append(column(s));
    });
    root.append(el('h2', '', slide.title), nums, cols);
  },
  grid(slide, root) {
    root.classList.add('light');
    const left = el('div', 'gridintro');
    left.append(el('h3', '', slide.intro.heading), el('p', '', slide.intro.text));
    const cells = el('div', 'gridcells');
    slide.items.forEach((it) => {
      const c = el('div', 'cell');
      c.append(el('h4', '', it.heading), el('p', '', it.text));
      cells.append(c);
    });
    root.append(el('h2', '', slide.title), left, cells);
  },
  quote(slide, root) {
    root.classList.add('quoteslide');
    const q = el('div', 'q');
    q.append(el('div', 'qmark', '„'), el('blockquote', '', `${slide.quote}`), el('div', 'author', slide.author));
    root.append(q);
  },
  goals(slide, root) {
    root.classList.add('goals');
    const cols = el('div', 'cols');
    slide.sections.forEach((s) => {
      const c = el('div', 'c');
      c.append(el('div', 'arrow', '→'), el('h3', '', s.heading));
      for (const b of s.bullets) c.append(el('p', '', b));
      cols.append(c);
    });
    root.append(el('h2', '', slide.title), cols);
  },
};

window.renderSlide = function renderSlide(slide, footer) {
  const wrap = el('div', 'slide-wrap');
  const root = el('div', `slide type-${slide.type}`);
  (BUILDERS[slide.type] || BUILDERS.overview)(slide, root);
  root.append(el('div', 'brand', footer || ''));
  const logo = window.BRAND && window.BRAND.logoText;
  if (logo) root.append(el('div', 'logo', logo));
  wrap.append(root);
  return wrap;
};
