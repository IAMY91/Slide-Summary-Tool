// Befüllt eine Firmen-PPTX-Vorlage (optional, siehe TEMPLATE_PATH / TEMPLATE_SLIDES in .env).
// Je Folientyp wird die zugeordnete Vorlagenfolie geklont und befüllt; Absatz- und Run-Formate
// (Farben, Größen, Aufzählung) stammen aus der Vorlage selbst.
const fs = require('fs');
const JSZip = require('jszip');
const cfg = require('./config');

const TEMPLATE = cfg.template.path;
const FOOTER = cfg.brand.footer;

/** Folientyp -> Foliennummer in der Vorlage (konfigurierbar) */
const TYPE_SLIDE = cfg.template.slides;
const hasTemplate = () => fs.existsSync(TEMPLATE) && Object.keys(TYPE_SLIDE).length > 0;
const SLIDE_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';
const SLIDE_CT = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- Shape-Hilfen ----------
function shapeInfo(sp) {
  const head = sp.split('<p:txBody>')[0];
  const geo = head.match(/<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"/) || [];
  return {
    name: (sp.match(/<p:cNvPr id="\d+" name="([^"]*)"/) || [])[1] || '',
    ph: (sp.match(/<p:ph type="(\w+)"/) || [])[1] || '',
    x: Number(geo[1] || 0), y: Number(geo[2] || 0),
    blip: /<a:blipFill>/.test(head),
  };
}

/** Paragraph-Vorlagen (pPr + erste rPr) der Absätze eines Shapes. */
function paraTemplates(sp) {
  const body = sp.split(/<\/a:lstStyle>|<a:lstStyle\/>/).pop();
  return (body.match(/<a:p>[\s\S]*?<\/a:p>/g) || []).map((p) => ({
    pPr: (p.match(/<a:pPr[^>]*\/>|<a:pPr[^>]*>[\s\S]*?<\/a:pPr>/) || [''])[0],
    rPr: ((p.match(/<a:rPr[^>]*\/>|<a:rPr[^>]*>[\s\S]*?<\/a:rPr>/) || ['<a:rPr lang="de-DE"/>'])[0])
      .replace(/ err="1"/g, '').replace(/lang="[^"]*"/, 'lang="de-DE"'),
  }));
}

const para = (tpl, text, pPrOverride) => `<a:p>${pPrOverride ?? tpl.pPr}<a:r>${tpl.rPr}<a:t>${esc(text)}</a:t></a:r></a:p>`;

function setParagraphs(sp, paragraphsXml) {
  return sp.replace(/(<\/a:lstStyle>|<a:lstStyle\/>)[\s\S]*?(<\/p:txBody>)/, `$1${paragraphsXml}$2`);
}

/** Überschrift (Absatz 1 der Vorlage) + Aufzählungspunkte (Format von Absatz 2, Ebene 0 = ">"-Bullet). */
function headingWithBullets(sp, heading, bullets) {
  const [h, b = h] = paraTemplates(sp);
  return setParagraphs(sp, para(h, heading) + bullets.map((t) => para(b, t, '<a:pPr lvl="0"/>')).join(''));
}

/** Überschrift + Fließtext (Absatz-Format 2 der Vorlage, ohne Aufzählung). */
function headingWithText(sp, heading, text) {
  const [h, b = h] = paraTemplates(sp);
  return setParagraphs(sp, para(h, heading) + (text ? para(b, text) : ''));
}

function setSingleText(sp, text, { sz } = {}) {
  const [h] = paraTemplates(sp);
  const tpl = sz ? { ...h, rPr: h.rPr.replace(/sz="\d+"/, `sz="${sz}"`) } : h;
  return setParagraphs(sp, para(tpl, text));
}

// ---------- Fülllogik je Folientyp ----------
/** Ersetzt Texte in allen <p:sp>; `plan(infos)` liefert eine Funktion sp -> neues sp (oder null = entfernen). */
function transform(xml, buildHandler) {
  const sps = xml.match(/<p:sp>[\s\S]*?<\/p:sp>/g) || [];
  const entries = sps.map((sp) => ({ sp, ...shapeInfo(sp) }));
  const handler = buildHandler(entries);
  for (const e of entries) if (e.ph === 'ftr' && !handler.has(e.sp)) handler.set(e.sp, setSingleText(e.sp, FOOTER)); // Footer immer ersetzen
  return xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, (sp) => {
    const out = handler.get(sp);
    return out === undefined ? sp : out === null ? '' : out;
  });
}

const sortedBy = (list, ...keys) => [...list].sort((a, b) => keys.map((k) => a[k] - b[k]).find((d) => d) || 0);

function commonHandlers(entries, slide, map) {
  for (const e of entries) {
    if (e.ph === 'title') map.set(e.sp, setSingleText(e.sp, slide.title));
    else if (e.ph === 'ftr') map.set(e.sp, setSingleText(e.sp, FOOTER));
  }
}

const FILL = {
  overview(xml, slide) {
    return transform(xml, (entries) => {
      const map = new Map();
      commonHandlers(entries, slide, map);
      const cols = sortedBy(entries.filter((e) => e.name.startsWith('Textplatzhalter') && !e.ph && !e.blip), 'x');
      cols.forEach((c, i) => {
        const s = slide.sections[i] || { heading: '', bullets: [] };
        map.set(c.sp, headingWithBullets(c.sp, s.heading, s.bullets));
      });
      const concl = entries.find((e) => e.blip);
      if (concl) map.set(concl.sp, setSingleText(concl.sp, slide.takeaway));
      return map;
    });
  },
  facts(xml, slide) {
    return transform(xml, (entries) => {
      const map = new Map();
      commonHandlers(entries, slide, map);
      const cols = sortedBy(entries.filter((e) => e.name === 'Textplatzhalter 8'), 'x');
      cols.forEach((c, i) => {
        const s = slide.sections[i] || { heading: '', bullets: [] };
        map.set(c.sp, headingWithBullets(c.sp, s.heading, s.bullets));
      });
      return map;
    });
  },
  grid(xml, slide) {
    return transform(xml, (entries) => {
      const map = new Map();
      commonHandlers(entries, slide, map);
      const left = entries.find((e) => e.name === 'Textplatzhalter 8' && !e.blip);
      if (left) map.set(left.sp, headingWithText(left.sp, slide.intro.heading, slide.intro.text));
      sortedBy(entries.filter((e) => e.blip && e.name === 'Textplatzhalter 8'), 'y', 'x').forEach((cell, i) => {
        const item = slide.items[i];
        map.set(cell.sp, item ? headingWithText(cell.sp, item.heading, item.text) : null); // unbenutzte Karte entfernen
      });
      return map;
    });
  },
  quote(xml, slide) {
    return transform(xml, (entries) => {
      const map = new Map();
      const box = entries.find((e) => e.name.startsWith('Inhaltsplatzhalter'));
      if (box) {
        const [q, a = q] = paraTemplates(box.sp);
        map.set(box.sp, setParagraphs(box.sp, para(q, `„${slide.quote}“`) + para(a, slide.author)));
      }
      return map;
    });
  },
  goals(xml, slide) {
    return transform(xml, (entries) => {
      const map = new Map();
      const title = entries.find((e) => e.name === 'Textplatzhalter 24');
      if (title) map.set(title.sp, setSingleText(title.sp, slide.title, { sz: 3600 }));
      sortedBy(entries.filter((e) => e.name.startsWith('Inhaltsplatzhalter')), 'x').forEach((c, i) => {
        const s = slide.sections[i] || { heading: '', bullets: [] };
        const [h, b = h] = paraTemplates(c.sp);
        map.set(c.sp, setParagraphs(c.sp, para(h, s.heading) + s.bullets.map((t) => para(b, t)).join('')));
      });
      return map;
    });
  },
};

function fillSlideXml(xml, slide) {
  return (FILL[slide.type] || FILL.overview)(xml, slide);
}

// ---------- PPTX zusammensetzen ----------
/** slides: Array von Folienobjekten (siehe lib/ai.js) -> PPTX-Buffer, eine Folie je Eintrag. */
async function buildPptx(slides) {
  const list = Array.isArray(slides) ? slides : [slides];
  const zip = await JSZip.loadAsync(fs.readFileSync(TEMPLATE));
  const read = (f) => zip.file(f).async('string');

  let ct = await read('[Content_Types].xml');
  let presRels = await read('ppt/_rels/presentation.xml.rels');
  let pres = await read('ppt/presentation.xml');

  // Vorlagenfolien einlesen
  const base = {};
  for (const no of new Set(Object.values(TYPE_SLIDE))) {
    base[no] = { xml: await read(`ppt/slides/slide${no}.xml`), rels: await read(`ppt/slides/_rels/slide${no}.xml.rels`) };
  }

  // Neue Folien schreiben
  let entries = '';
  let newRels = '';
  for (const [i, slide] of list.entries()) {
    const no = TYPE_SLIDE[slide.type] || TYPE_SLIDE.overview || Object.values(TYPE_SLIDE)[0];
    const part = 200 + i;
    const rid = `rId${9001 + i}`;
    zip.file(`ppt/slides/slide${part}.xml`, fillSlideXml(base[no].xml, slide));
    zip.file(`ppt/slides/_rels/slide${part}.xml.rels`, base[no].rels.replace(/<Relationship [^>]*notesSlide[^>]*\/>/g, ''));
    ct = ct.replace('</Types>', `<Override PartName="/ppt/slides/slide${part}.xml" ContentType="${SLIDE_CT}"/></Types>`);
    newRels += `<Relationship Id="${rid}" Type="${SLIDE_NS}" Target="slides/slide${part}.xml"/>`;
    entries += `<p:sldId id="${1000 + i}" r:id="${rid}"/>`;
  }

  // Originalfolien samt Notizen entfernen
  const removed = [];
  for (const no of Object.values(TYPE_SLIDE)) {
    const rels = base[no]?.rels || '';
    const notes = (rels.match(/Target="\.\.\/notesSlides\/([^"]+)"/) || [])[1];
    removed.push(`ppt/slides/slide${no}.xml`, `ppt/slides/_rels/slide${no}.xml.rels`);
    if (notes) removed.push(`ppt/notesSlides/${notes}`, `ppt/notesSlides/_rels/${notes}.rels`);
  }
  for (const f of new Set(removed)) {
    zip.remove(f);
    ct = ct.replace(new RegExp(`<Override [^>]*PartName="/${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>`), '');
  }
  presRels = presRels.replace(/<Relationship [^>]*Target="slides\/slide\d+\.xml"[^>]*\/>/g, '').replace('</Relationships>', `${newRels}</Relationships>`);
  pres = pres.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, `<p:sldIdLst>${entries}</p:sldIdLst>`);

  zip.file('[Content_Types].xml', ct);
  zip.file('ppt/_rels/presentation.xml.rels', presRels);
  zip.file('ppt/presentation.xml', pres);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

module.exports = { buildPptx, fillSlideXml, TYPE_SLIDE, hasTemplate };
