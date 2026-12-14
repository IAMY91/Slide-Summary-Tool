const cfg = require('./config');

function assertConfigured() {
  if (!cfg.llm.baseUrl || !cfg.llm.apiKey) {
    throw new Error('KI-Dienst nicht konfiguriert (LLM_BASE_URL / LLM_API_KEY in .env setzen oder DEMO_MODE=1).');
  }
}

async function hubFetch(pathname, init) {
  const res = await fetch(`${cfg.llm.baseUrl}${pathname}`, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.llm.apiKey}`, ...(init.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`KI-Dienst ${pathname} -> HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json();
}

const AUDIO_FORMATS = { wav: 'wav', wave: 'wav', mpeg: 'mp3', mp3: 'mp3', ogg: 'ogg', mp4: 'mp4', aac: 'aac', webm: 'webm' };
function audioFormat(mimeType) {
  const sub = String(mimeType).split(';')[0].split('/')[1] || '';
  return AUDIO_FORMATS[sub.replace(/^x-/, '')] || 'wav';
}

const TRANSCRIBE_PROMPT = 'Transkribiere diese Sprachaufnahme wörtlich auf Deutsch. Gib ausschließlich den gesprochenen Text aus, ohne Kommentar. Ist nichts Verständliches zu hören, gib einen leeren Text aus.';

/** Audio (Buffer) -> Text */
async function transcribe(buffer, mimeType) {
  if (cfg.demoMode) {
    return 'Ich wünsche mir mehr Zeit für Austausch zwischen den Teams. Außerdem sollten wir KI-Werkzeuge schneller in den Projektalltag bringen und Erfahrungen teilen.';
  }
  assertConfigured();
  if (cfg.llm.sttMode === 'whisper') {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), `voice.${audioFormat(mimeType)}`);
    form.append('model', cfg.llm.sttModel);
    form.append('language', 'de');
    const data = await hubFetch('/audio/transcriptions', { method: 'POST', body: form });
    return String(data.text || '').trim();
  }
  const data = await hubFetch('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.llm.sttModel,
      temperature: 0,
      max_tokens: 2000,
      messages: [{ role: 'user', content: [
        { type: 'text', text: TRANSCRIBE_PROMPT },
        { type: 'input_audio', input_audio: { data: buffer.toString('base64'), format: audioFormat(mimeType) } },
      ] }],
    }),
  });
  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'content_filter') throw new Error('Transkription vom Modell blockiert (content_filter).');
  return String(choice?.message?.content || '').trim();
}

const SYSTEM_PROMPT = `Du bist Moderationsassistent und erstellst aus Sprachbeiträgen von Veranstaltungsteilnehmenden einen kurzen Foliensatz auf Deutsch.
Du bekommst einen Folienplan mit dem Typ jeder Folie. Liefere die Folien in genau dieser Reihenfolge und mit genau diesen Typen.
Antworte ausschließlich mit JSON: { "slides": [ ... ] }. Jede Folie hat "type" und je nach Typ diese Felder:

- "overview": { "type", "title" (max. 60 Zeichen), "sections": [GENAU 3 x { "heading" (max. 28), "bullets": [max. 3 x max. 70 Zeichen] }], "takeaway" (1-2 Sätze, max. 170 Zeichen) }
  = Überblick über die wichtigsten Themen aller Beiträge.
- "facts": { "type", "title" (max. 60), "sections": [GENAU 3 x { "heading" (max. 28), "bullets": [max. 3 x max. 75 Zeichen] }] }
  = drei nummerierte Kernpunkte zu EINEM Themenschwerpunkt (vertiefend, gibt es Leitfragen: zu einer Leitfrage).
- "grid": { "type", "title" (max. 60), "intro": { "heading" (max. 28), "text" (max. 200 Zeichen) }, "items": [GENAU 6 x { "heading" (max. 24), "text" (max. 70) }] }
  = ein Thema mit sechs Einzelaspekten oder Ideen aus den Beiträgen.
- "quote": { "type", "quote" }
  = ein besonders treffendes Zitat, WÖRTLICH und unverändert aus einem Beitrag übernommen (1-2 Sätze, max. 220 Zeichen).
- "goals": { "type", "title" (max. 40), "sections": [GENAU 3 x { "heading" (max. 28), "bullets": [max. 2 x max. 75 Zeichen] }] }
  = Fazit: die drei Kernaussagen bzw. Wünsche.

Regeln: ausschließlich Inhalte aus den Beiträgen verwenden (keine eigenen Empfehlungen, keine erfundenen nächsten Schritte), Beiträge anonym zusammenfassen, keine Namen nennen, Folien dürfen sich inhaltlich nicht wiederholen.`;

const MIN_SLIDES = 1;
const MAX_SLIDES = 5;
const DEFAULT_SLIDES = 3;

/** Folientypen je Anzahl: Überblick vorne, Fazit hinten, dazwischen abwechselnd. */
const PLANS = {
  1: ['overview'],
  2: ['overview', 'goals'],
  3: ['overview', 'facts', 'goals'],
  4: ['overview', 'facts', 'quote', 'goals'],
  5: ['overview', 'facts', 'grid', 'quote', 'goals'],
};

/** Einstellung (1-5) -> gültige Anzahl, sonst Standard 3. */
function resolveSlideCount(setting) {
  const n = Number(setting);
  return Number.isInteger(n) && n >= MIN_SLIDES && n <= MAX_SLIDES ? n : DEFAULT_SLIDES;
}

const planFor = (count) => PLANS[resolveSlideCount(count)];

/** Transkripte -> Foliensatz { slides: [...] } */
async function summarizeToDeck(transcripts, eventTitle, questions = [], slideCount = DEFAULT_SLIDES) {
  const texts = transcripts.filter(Boolean);
  const plan = planFor(slideCount);
  if (cfg.demoMode) return demoDeck(texts, eventTitle, plan);
  assertConfigured();
  const guide = questions.length
    ? `Leitfragen an die Teilnehmenden:\n${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\n`
    : '';
  const planText = plan.map((t, i) => `Folie ${i + 1}: ${t}`).join('\n');
  const user = `Veranstaltung: ${eventTitle || 'Veranstaltung'}\n\nFolienplan (${plan.length} Folien):\n${planText}\n\n${guide}Beiträge:\n` +
    texts.map((t, i) => `[${i + 1}] ${t}`).join('\n\n');

  const ask = async () => {
    const body = {
      model: cfg.llm.chatModel, temperature: 0.3, max_tokens: 5000,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: user }],
    };
    const call = (extra) => hubFetch('/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, ...extra }),
    });
    let data;
    try {
      data = await call({ response_format: { type: 'json_object' } });
    } catch (err) {
      // Manche Gateways/Modelle (z. B. Claude) lehnen response_format ab -> ohne erneut versuchen
      if (!/HTTP 4\d\d/.test(err.message)) throw err;
      data = await call({});
    }
    return normalizeDeck(extractJson(data.choices?.[0]?.message?.content), plan, texts);
  };

  let deck = await ask();
  if (deck.slides.length < plan.length) { // einmal nachfassen, falls Folien fehlen/unbrauchbar waren
    const retry = await ask().catch(() => deck);
    if (retry.slides.length > deck.slides.length) deck = retry;
  }
  return deck;
}

/** Robust gegen ```json-Zäune und Text vor/nach dem JSON (typisch bei Claude). */
function extractJson(text) {
  const raw = String(text || '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('LLM-Antwort enthielt kein JSON.');
  return JSON.parse(raw.slice(start, end + 1));
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const list = (v) => (Array.isArray(v) ? v : []);

const normSections = (raw, maxBullets, maxLen) => list(raw?.sections).slice(0, 3).map((s) => ({
  heading: str(s?.heading, 34),
  bullets: list(s?.bullets).slice(0, maxBullets).map((b) => str(b, maxLen)).filter(Boolean),
})).filter((s) => s.heading || s.bullets.length);

// ---------- Zitat-Prüfung: nur wörtliche Zitate aus den Beiträgen ----------
const canon = (t) => String(t).toLowerCase().replace(/[„“”"'‚‘’»«]/g, '').replace(/\s+/g, ' ').trim();
const words = (t) => canon(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);

function verbatimQuote(candidate, texts) {
  const q = str(candidate, 400).replace(/^[„“"'»«]+|[„“"'»«]+$/g, '').trim();
  if (!q) return '';
  if (texts.some((t) => canon(t).includes(canon(q)))) return str(q, 230);
  // Fallback: ähnlichster ganzer Satz aus den Beiträgen (wörtlich, daher sicher)
  const target = new Set(words(q));
  let best = { score: 0, sentence: '' };
  for (const t of texts) {
    for (const sentence of t.split(/(?<=[.!?])\s+/)) {
      const score = words(sentence).filter((w) => target.has(w)).length;
      if (score > best.score && sentence.length >= 20) best = { score, sentence: sentence.trim() };
    }
  }
  const s = best.sentence;
  return s.length > 230 ? `${s.slice(0, 227).replace(/\s+\S*$/, '')} …` : s;
}

const NORMALIZERS = {
  overview: (raw) => ({ title: str(raw.title, 70), sections: normSections(raw, 3, 80), takeaway: str(raw.takeaway, 190) }),
  facts: (raw) => ({ title: str(raw.title, 70), sections: normSections(raw, 3, 80) }),
  goals: (raw) => ({ title: str(raw.title, 50), sections: normSections(raw, 2, 80) }),
  grid: (raw) => ({
    title: str(raw.title, 70),
    intro: { heading: str(raw.intro?.heading, 34), text: str(raw.intro?.text, 220) },
    items: list(raw.items).slice(0, 6).map((i) => ({ heading: str(i?.heading, 30), text: str(i?.text, 80) })).filter((i) => i.heading || i.text),
  }),
  quote: (raw, texts) => ({ quote: verbatimQuote(raw.quote, texts), author: 'Stimme aus der Runde' }),
};

const isUsable = {
  overview: (s) => s.sections.length > 0,
  facts: (s) => s.sections.length > 0,
  goals: (s) => s.sections.length > 0,
  grid: (s) => s.items.length >= 3 && Boolean(s.intro.heading),
  quote: (s) => s.quote.length >= 10,
};

/** Schützt Rendering/Export vor fehlerhaftem LLM-Output; Typ kommt aus dem Plan, nicht vom Modell. */
function normalizeSlide(raw, type = 'overview', texts = []) {
  const body = (NORMALIZERS[type] || NORMALIZERS.overview)(raw || {}, texts);
  return { type, ...body, title: body.title ?? '' };
}

function normalizeDeck(raw, plan = PLANS[DEFAULT_SLIDES], texts = []) {
  const rawSlides = Array.isArray(raw?.slides) ? raw.slides : raw?.sections ? [raw] : [];
  const slides = plan.map((type, i) => normalizeSlide(rawSlides[i], type, texts)).filter((s) => isUsable[s.type](s));
  if (!slides.length) throw new Error('LLM lieferte keine verwertbaren Folien.');
  return { slides };
}

function demoDeck(texts, eventTitle, plan) {
  const t = eventTitle || 'Veranstaltung';
  const sec = (a, b, c) => [
    { heading: a[0], bullets: a.slice(1) }, { heading: b[0], bullets: b.slice(1) }, { heading: c[0], bullets: c.slice(1) },
  ];
  const demo = {
    overview: { title: `Stimmen: ${t}`, sections: sec(['Zusammenarbeit', 'Mehr Austausch zwischen Teams', 'Erfahrungen aktiv teilen'], ['KI im Alltag', 'KI-Werkzeuge schneller einführen'], ['Rahmen', 'Mehr Zeit für Gespräche']), takeaway: 'Austausch und schnelle Umsetzung sind die größten Hebel.' },
    facts: { title: 'Vertiefung: Zusammenarbeit', sections: sec(['Austausch', 'Teams besser vernetzen'], ['Wissen teilen', 'Erfahrungen dokumentieren'], ['Zeit', 'Mehr Raum für Gespräche']) },
    grid: { title: 'Ideen aus der Runde', intro: { heading: 'Eure Ideen', text: 'Sechs Anregungen, die in den Beiträgen mehrfach vorkamen.' },
      items: ['Mittagessen', 'Workshops', 'Pausen', 'Agenda', 'Lautstärke', 'Netzwerken'].map((h) => ({ heading: h, text: `${h}: Wunsch aus den Beiträgen` })) },
    quote: { quote: texts[0] || 'Ich wünsche mir mehr Zeit für den Austausch.' },
    goals: { title: 'Drei Kernaussagen', sections: sec(['Austausch', 'Wichtigster Wunsch'], ['KI', 'Schneller in den Alltag'], ['Umsetzung', 'Gemeinsam und sichtbar']) },
  };
  return normalizeDeck({ slides: plan.map((type) => ({ type, ...demo[type] })) }, plan, texts.length ? texts : [demo.quote.quote]);
}

module.exports = { transcribe, summarizeToDeck, normalizeSlide, normalizeDeck, resolveSlideCount, planFor, MIN_SLIDES, MAX_SLIDES, DEFAULT_SLIDES };
