// Optional: schneidet aus einer eigenen PowerPoint-Bibliothek eine schlanke Vorlage heraus (nur die genannten Folien).
// Aufruf: node scripts/make-template.js "<pfad zur Bibliothek.pptx>" [folienNrn=15,16,20,25,38] [ausgabe.pptx]
// Standard-Ausgabe: TEMPLATE_PATH (sonst template/slides.pptx). Die Zuordnung Folientyp -> Foliennummer
// der Vorlage steht in TEMPLATE_SLIDES (siehe .env.example).
const fs = require('fs');
const path = require('path');
const cfg = require('../lib/config');
const JSZip = require('jszip');

const SLIDE_NOS = (process.argv[3] || '15,16,20,25,38').split(',').map(Number);
const OUT = path.resolve(process.argv[4] || cfg.template.path);

const dirname = (p) => p.split('/').slice(0, -1).join('/');
const relsPathOf = (p) => `${dirname(p)}/_rels/${p.split('/').pop()}.rels`;
function resolve(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = dirname(base).split('/').filter(Boolean);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

async function main() {
  const src = process.argv[2];
  if (!src) throw new Error('Pfad zur Quell-Präsentation angeben');
  const zip = await JSZip.loadAsync(fs.readFileSync(src));

  // 1) Nur die gewünschte Folie in presentation.xml behalten
  const presRels = await zip.file('ppt/_rels/presentation.xml.rels').async('string');
  const keepRids = new Set();
  for (const no of SLIDE_NOS) {
    const m = presRels.match(new RegExp(`Id="(rId\\d+)"[^>]*Target="slides/slide${no}\\.xml"|Target="slides/slide${no}\\.xml"[^>]*Id="(rId\\d+)"`));
    if (!m) throw new Error(`Folie ${no} nicht gefunden`);
    keepRids.add(m[1] || m[2]);
  }
  let pres = await zip.file('ppt/presentation.xml').async('string');
  pres = pres.replace(/<p:sldId [^>]*r:id="(rId\d+)"[^>]*\/>/g, (m, rid) => (keepRids.has(rid) ? m : ''));
  pres = pres.replace(/<p:extLst>.*?<\/p:extLst>(?=<\/p:presentation>)/s, ''); // Abschnittsliste referenziert gelöschte IDs
  pres = pres.replace(/<p:custShowLst>.*?<\/p:custShowLst>/s, '');
  zip.file('ppt/presentation.xml', pres);

  let newPresRels = presRels.replace(/<Relationship [^>]*\/>/g, (m) =>
    (/Target="slides\/slide\d+\.xml"/.test(m) && !SLIDE_NOS.some((no) => m.includes(`slides/slide${no}.xml`)) ? '' : m));
  zip.file('ppt/_rels/presentation.xml.rels', newPresRels);

  // 2) Erreichbarkeit ab Wurzel berechnen
  const keep = new Set(['[Content_Types].xml']);
  const queue = ['_rels/.rels'];
  while (queue.length) {
    const relsFile = queue.pop();
    if (keep.has(relsFile)) continue;
    keep.add(relsFile);
    const f = zip.file(relsFile);
    if (!f) continue;
    const xml = await f.async('string');
    const owner = relsFile === '_rels/.rels' ? '' : relsFile.replace('/_rels/', '/').replace(/\.rels$/, '');
    for (const m of xml.matchAll(/<Relationship [^>]*>/g)) {
      if (/TargetMode="External"/.test(m[0])) continue;
      const target = m[0].match(/Target="([^"]+)"/)[1];
      const full = resolve(owner || 'x/y', target.startsWith('/') ? target : target);
      const part = owner ? full : target.replace(/^\//, '');
      if (!zip.file(part) || keep.has(part)) continue;
      keep.add(part);
      if (zip.file(relsPathOf(part))) queue.push(relsPathOf(part));
    }
  }

  // 3) Rest löschen und Content-Types bereinigen
  for (const name of Object.keys(zip.files)) {
    if (zip.files[name].dir) continue;
    if (!keep.has(name)) zip.remove(name);
  }
  let ct = await zip.file('[Content_Types].xml').async('string');
  ct = ct.replace(/<Override [^>]*PartName="([^"]+)"[^>]*\/>/g, (m, p) => (zip.file(p.slice(1)) ? m : ''));
  zip.file('[Content_Types].xml', ct);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  console.log(`OK -> ${OUT} (${(fs.statSync(OUT).size / 1024 / 1024).toFixed(1)} MB)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
