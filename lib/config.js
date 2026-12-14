const fs = require('fs');
const path = require('path');

// Minimaler .env-Loader (keine zusätzliche Abhängigkeit)
function loadEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();

const env = process.env;

/** Neue Variablennamen zuerst, alte (AI_HUB_*) bleiben als Alias erhalten. */
const pick = (...names) => names.map((n) => env[n]).find((v) => v !== undefined && v !== '') ?? '';
const hex = (v, fallback) => `#${String(v || fallback).replace(/^#/, '')}`;

const accents = String(pick('THEME_ACCENTS') || '5EEAD4,A78BFA,FDBA74').split(',').map((c) => hex(c.trim(), '888888'));

module.exports = Object.freeze({
  port: Number(env.PORT) || 3000,
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  maxSeconds: Number(env.MAX_SECONDS) || 120,
  demoMode: env.DEMO_MODE === '1',

  // OpenAI-kompatibler KI-Dienst (eigener Hub, OpenAI, LiteLLM, ...)
  llm: Object.freeze({
    baseUrl: pick('LLM_BASE_URL', 'AI_HUB_BASE_URL').replace(/\/$/, ''),
    apiKey: pick('LLM_API_KEY', 'AI_HUB_API_KEY'),
    chatModel: pick('LLM_CHAT_MODEL', 'AI_HUB_CHAT_MODEL') || 'gpt-4o',
    sttModel: pick('LLM_STT_MODEL', 'AI_HUB_STT_MODEL') || 'whisper-1',
    // 'whisper' = POST /audio/transcriptions (Standard); 'chat' = Audio per Chat-Completion an ein multimodales Modell
    sttMode: pick('LLM_STT_MODE', 'AI_HUB_STT_MODE') === 'chat' ? 'chat' : 'whisper',
  }),

  // Marke und Design (Browser-Vorschau und neutrale PPTX)
  brand: Object.freeze({
    name: pick('BRAND_NAME') || 'FolienAI',
    footer: pick('BRAND_FOOTER') || 'FolienAI',
    logoText: pick('BRAND_LOGO_TEXT'), // optional: kurzer Text unten rechts auf den Folien
  }),
  theme: Object.freeze({
    primary: hex(pick('THEME_PRIMARY'), '3B5BDB'),
    primaryDark: hex(pick('THEME_PRIMARY_DARK'), '1E3A8A'),
    dark: hex(pick('THEME_DARK'), '0F172A'),
    accent: hex(pick('THEME_ACCENT'), '2DD4BF'),
    accent2: hex(pick('THEME_ACCENT2'), '7C3AED'),
    accents: Object.freeze(accents.slice(0, 3)),
    font: pick('THEME_FONT') || 'Arial',
  }),

  // Optionale Firmenvorlage (PPTX). Ohne Datei wird eine neutrale PPTX erzeugt.
  template: Object.freeze({
    path: path.resolve(__dirname, '..', pick('TEMPLATE_PATH') || 'template/slides.pptx'),
    // Folientyp -> Foliennummer in der Vorlage
    slides: Object.freeze(Object.fromEntries(
      String(pick('TEMPLATE_SLIDES') || 'overview=15,facts=16,grid=20,quote=25,goals=38')
        .split(',').map((kv) => kv.split('=').map((x) => x.trim())).filter(([k, v]) => k && Number(v)).map(([k, v]) => [k, Number(v)]),
    )),
  }),
  maxUploadBytes: 25 * 1024 * 1024,
});
