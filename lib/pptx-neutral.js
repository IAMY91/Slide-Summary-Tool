// Neutrale PPTX ohne Firmenvorlage (pptxgenjs). Farben, Schrift, Footer und Logo-Text kommen aus der Konfiguration
// (THEME_*, BRAND_* in .env). Das Layout entspricht der Browser-Vorschau (public/slide.js).
const PptxGenJS = require('pptxgenjs');
const cfg = require('./config');

const bare = (c) => String(c).replace(/^#/, '');
const T = Object.fromEntries(Object.entries(cfg.theme).filter(([k]) => k !== 'accents' && k !== 'font').map(([k, v]) => [k, bare(v)]));
const ACCENTS = cfg.theme.accents.map(bare);
const FONT = cfg.theme.font;
const W = 13.333;
const cq = (n) => n * (W / 100); // 1 cqw der Vorschau in Zoll

const X = cq(8.66); // linker Rand
const COL_W = cq(27.27);
const COL_GAP = cq(3.1);
const colX = (i) => X + i * (COL_W + COL_GAP);

function bullets(items, color, size = 14) {
  return items.map((t) => ({
    text: t,
    options: { bullet: { code: '003E' }, color, fontSize: size, fontFace: FONT, breakLine: true, paraSpaceAfter: 4 },
  }));
}

function columns(s, sections, { y, h, headingColor, textColor }) {
  sections.forEach((sec, i) => {
    s.addText(sec.heading, { x: colX(i), y, w: COL_W, h: 0.4, fontFace: FONT, fontSize: 16, bold: true, color: headingColor, valign: 'top', margin: 0, fit: 'shrink' });
    s.addText(bullets(sec.bullets, textColor), { x: colX(i), y: y + 0.45, w: COL_W, h: h - 0.45, valign: 'top', margin: 0, fit: 'shrink' });
  });
}

function title(s, text, color, opts = {}) {
  s.addText(text, { x: X, y: cq(4.2), w: cq(88), h: cq(8.9), fontFace: FONT, fontSize: 32, bold: true, color, valign: 'middle', margin: 0, fit: 'shrink', ...opts });
}

const DRAW = {
  overview(s, slide) {
    s.background = { color: T.primary };
    title(s, slide.title, 'FFFFFF');
    columns(s, slide.sections, { y: cq(14.5), h: 3.5, headingColor: 'FFFFFF', textColor: 'FFFFFF' });
    if (slide.takeaway) {
      s.addShape('roundRect', { x: X, y: cq(38.8), w: cq(57.3), h: cq(11.8), fill: { color: T.accent2 }, line: { color: T.accent2 }, rectRadius: 0.08 });
      s.addText(slide.takeaway, { x: X + 0.2, y: cq(38.8), w: cq(57.3) - 0.4, h: cq(11.8), fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF', valign: 'middle', margin: 0, fit: 'shrink' });
    }
  },
  facts(s, slide) {
    s.background = { color: 'FFFFFF' };
    title(s, slide.title, '000000');
    slide.sections.forEach((_, i) => {
      s.addText(`0${i + 1}`, { x: colX(i), y: cq(14.5), w: COL_W, h: cq(5.3), fontFace: FONT, fontSize: 48, bold: true, color: ACCENTS[i % ACCENTS.length], valign: 'bottom', margin: 0 });
    });
    columns(s, slide.sections, { y: cq(21), h: 3.8, headingColor: T.primary, textColor: '000000' });
  },
  grid(s, slide) {
    s.background = { color: 'FFFFFF' };
    title(s, slide.title, '000000');
    s.addText([
      { text: slide.intro.heading, options: { bold: true, color: T.primary, fontSize: 16, breakLine: true } },
      { text: slide.intro.text, options: { color: '000000', fontSize: 14 } },
    ], { x: X, y: cq(14.5), w: cq(18.9), h: 4.5, valign: 'top', margin: 0, fontFace: FONT, fit: 'shrink' });
    slide.items.slice(0, 6).forEach((it, i) => {
      const x = cq(36.4) + (i % 3) * cq(20.6);
      const y = cq(14.5) + Math.floor(i / 3) * cq(18.8);
      s.addShape('roundRect', { x, y, w: cq(18.9), h: cq(17.1), fill: { color: T.dark }, line: { color: T.dark }, rectRadius: 0.08 });
      s.addText([
        { text: it.heading, options: { bold: true, fontSize: 16, breakLine: true } },
        { text: it.text, options: { fontSize: 14 } },
      ], { x: x + 0.2, y: y + 0.2, w: cq(18.9) - 0.4, h: cq(17.1) - 0.4, color: 'FFFFFF', valign: 'top', margin: 0, fontFace: FONT, fit: 'shrink' });
    });
  },
  quote(s, slide) {
    s.background = { color: T.primary };
    s.addText('„', { x: X, y: cq(8), w: 1.5, h: 1.2, fontFace: FONT, fontSize: 90, bold: true, color: T.accent, margin: 0, valign: 'top' });
    s.addText(slide.quote, { x: X, y: cq(18), w: cq(82.7), h: cq(22), fontFace: FONT, fontSize: 32, bold: true, color: 'FFFFFF', valign: 'top', margin: 0, fit: 'shrink' });
    s.addText(slide.author, { x: X, y: cq(42), w: cq(60), h: 0.5, fontFace: FONT, fontSize: 16, bold: true, color: T.accent, margin: 0 });
  },
  goals(s, slide) {
    s.background = { color: T.primary };
    title(s, slide.title, 'FFFFFF', { y: cq(16.9), w: cq(41.9), h: cq(8), fontSize: 36 });
    slide.sections.forEach((sec, i) => {
      s.addText('→', { x: colX(i), y: cq(31), w: COL_W, h: 0.55, fontFace: FONT, fontSize: 28, color: T.accent, margin: 0 });
      s.addText([
        { text: sec.heading, options: { bold: true, fontSize: 16, breakLine: true } },
        ...sec.bullets.map((b) => ({ text: b, options: { fontSize: 14, breakLine: true, paraSpaceAfter: 4 } })),
      ], { x: colX(i), y: cq(37.5), w: COL_W, h: 1.9, fontFace: FONT, color: 'FFFFFF', valign: 'top', margin: 0, fit: 'shrink' });
    });
  },
};

async function buildPptx(slides) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = cfg.brand.name;
  for (const slide of Array.isArray(slides) ? slides : [slides]) {
    const s = pptx.addSlide();
    (DRAW[slide.type] || DRAW.overview)(s, slide);
    const dark = !['facts', 'grid'].includes(slide.type);
    s.addText(cfg.brand.footer, { x: X, y: 7.05, w: 6, h: 0.3, fontFace: FONT, fontSize: 9, color: dark ? 'FFFFFF' : '6B7280', margin: 0 });
    if (cfg.brand.logoText) {
      s.addText(cfg.brand.logoText, { x: W - 3.4, y: 7.0, w: 2.8, h: 0.35, align: 'right', fontFace: FONT, fontSize: 14, bold: true, color: dark ? 'FFFFFF' : T.primary, margin: 0 });
    }
  }
  return pptx.write({ outputType: 'nodebuffer' });
}

module.exports = { buildPptx };
