const os = require('os');
const path = require('path');
const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');

const cfg = require('./lib/config');
const ai = require('./lib/ai');
const { buildPptx } = require('./lib/pptx');
const S = require('./lib/sessions');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true); // hinter Tunnel/Reverse-Proxy: https + Host korrekt erkennen
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  next();
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: cfg.maxUploadBytes, files: 1 } });
const ALLOWED_AUDIO = /^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|wave|x-m4a|aac)/;

// --- Hilfsfunktionen ---------------------------------------------------------
function lanIp() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) return i.address;
  }
  return 'localhost';
}

function baseUrl(req) {
  if (cfg.publicUrl) return cfg.publicUrl;
  const host = req.get('host') || `localhost:${cfg.port}`;
  if (/^(localhost|127\.0\.0\.1)/.test(host)) return `http://${lanIp()}:${cfg.port}`;
  // Öffentlicher Host (Tunnel/Proxy): Handys brauchen https; nur bei reiner IP/lokalem Zugriff bleibt http
  const isIpOrLocal = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(host) || /^[^.]+(:\d+)?$/.test(host);
  return `${isIpOrLocal ? req.protocol : 'https'}://${host}`;
}

const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Interner Fehler' });
});

function hostSession(req, res) {
  const s = S.getSession(req.params.id);
  if (!s) { res.status(404).json({ error: 'Session nicht gefunden' }); return null; }
  if (req.get('x-host-token') !== s.hostToken) { res.status(403).json({ error: 'Nicht erlaubt' }); return null; }
  return s;
}

// Sehr einfaches Rate-Limit für Uploads (pro IP)
const hits = new Map();
function rateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return res.status(429).json({ error: 'Zu viele Anfragen, bitte kurz warten.' });
  hits.set(key, [...recent, now]);
  next();
}

// --- API ---------------------------------------------------------------------
app.get('/api/config', (req, res) => res.json({ maxSeconds: cfg.maxSeconds, brand: cfg.brand, theme: cfg.theme }));

app.post('/api/sessions', (req, res) => {
  const s = S.createSession(req.body?.title, req.body || {});
  res.status(201).json({ id: s.id, hostToken: s.hostToken });
});

// Infotext/Leitfragen nachträglich ändern (nur Host)
app.patch('/api/sessions/:id', (req, res) => {
  const s = hostSession(req, res);
  if (!s) return;
  S.updateSettings(s, req.body || {});
  res.json({ info: s.info, questions: s.questions, slideCount: s.slideCount, minutes: s.minutes });
});

// Teilnehmer-Sicht
app.get('/api/sessions/:id/public', (req, res) => {
  const s = S.getSession(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session nicht gefunden' });
  res.json(S.publicView(s));
});

// Host-Sicht (Polling)
app.get('/api/sessions/:id', (req, res) => {
  const s = hostSession(req, res);
  if (s) res.json(S.hostView(s));
});

app.get('/api/sessions/:id/qr', wrap(async (req, res) => {
  const s = hostSession(req, res);
  if (!s) return;
  const joinUrl = `${baseUrl(req)}/join.html?s=${encodeURIComponent(s.id)}`;
  const svg = await QRCode.toString(joinUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  res.json({ joinUrl, svg });
}));

// Aufnahme hochladen -> transkribieren (asynchron)
app.post('/api/sessions/:id/voices', rateLimit, upload.single('audio'), (req, res) => {
  const s = S.getSession(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session nicht gefunden' });
  if (!req.file || !req.file.size) return res.status(400).json({ error: 'Keine Audiodaten' });
  if (!ALLOWED_AUDIO.test(req.file.mimetype)) return res.status(415).json({ error: 'Audioformat nicht unterstützt' });
  if (s.voices.length >= 100) return res.status(429).json({ error: 'Maximale Teilnehmerzahl erreicht' });

  const voice = S.addVoice(s, req.body?.name);
  res.status(202).json({ id: voice.id });

  ai.transcribe(req.file.buffer, req.file.mimetype)
    .then((text) => S.updateVoice(s, voice.id, { status: 'done', transcript: text }))
    .catch((err) => {
      console.error('Transkription fehlgeschlagen:', err.message);
      S.updateVoice(s, voice.id, { status: 'error', error: 'Transkription fehlgeschlagen' });
    });
});

// Folie erzeugen
app.post('/api/sessions/:id/slide', wrap(async (req, res) => {
  const s = hostSession(req, res);
  if (!s) return;
  const transcripts = s.voices.filter((v) => v.status === 'done' && v.transcript).map((v) => v.transcript);
  if (!transcripts.length) return res.status(400).json({ error: 'Noch keine fertigen Beiträge vorhanden.' });
  s.deck = await ai.summarizeToDeck(transcripts, s.title, s.questions, s.slideCount);
  res.json(s.deck);
}));

app.get('/api/sessions/:id/slide.pptx', wrap(async (req, res) => {
  const s = S.getSession(req.params.id);
  if (!s || req.query.t !== s.hostToken) return res.status(403).send('Nicht erlaubt');
  if (!s.deck) return res.status(404).send('Noch keine Folien');
  const buf = await buildPptx(s.deck.slides);
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'Content-Disposition': 'attachment; filename="folien.pptx"',
  });
  res.send(buf);
}));

app.use(express.static(path.join(__dirname, 'public')));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err instanceof multer.MulterError ? 413 : 500;
  res.status(status).json({ error: status === 413 ? 'Datei zu groß' : 'Interner Fehler' });
});

app.listen(cfg.port, () => {
  console.log(`FolienAI läuft: http://localhost:${cfg.port}`);
  if (cfg.demoMode) console.log('DEMO_MODE aktiv (kein KI-Dienst).');
  if (!cfg.publicUrl) console.log(`Hinweis: Mikrofon auf Handys braucht HTTPS -> PUBLIC_URL setzen (z.B. Tunnel).`);
});
