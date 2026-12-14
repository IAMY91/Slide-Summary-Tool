// Wählt den PPTX-Export: Firmenvorlage (falls TEMPLATE_PATH existiert) oder neutrale Standard-PPTX.
const template = require('./pptx-template');
const neutral = require('./pptx-neutral');

async function buildPptx(slides) {
  return template.hasTemplate() ? template.buildPptx(slides) : neutral.buildPptx(slides);
}

module.exports = { buildPptx };
