const crypto = require('crypto');
const cfg = require('./config');

const TTL_MS = 12 * 60 * 60 * 1000;
const store = new Map();

const newId = (bytes) => crypto.randomBytes(bytes).toString('base64url');

const clean = (v, max) => String(v ?? '').trim().slice(0, max);

/** Info-Text (max 1000 Zeichen), Sprechzeit (1-6 Min) und Leitfragen (max 8 Zeilen à 200 Zeichen) bereinigen. */
const DEFAULT_MINUTES = Math.min(6, Math.max(1, Math.round(cfg.maxSeconds / 60)));

function sanitizeSettings({ info, questions, slideCount, minutes }) {
  const list = Array.isArray(questions) ? questions : String(questions ?? '').split(/\r?\n/);
  return {
    info: clean(info, 1000),
    slideCount: ['1', '2', '3', '4', '5'].includes(String(slideCount)) ? Number(slideCount) : 3,
    // Sprechzeit pro Beitrag in Minuten (1-6)
    minutes: ['1', '2', '3', '4', '5', '6'].includes(String(minutes)) ? Number(minutes) : DEFAULT_MINUTES,
    questions: list.map((q) => clean(q, 200)).filter(Boolean).slice(0, 8),
  };
}

function createSession(title, settings = {}) {
  const session = {
    id: newId(6), // Teilnehmer-ID im QR-Code
    hostToken: newId(16), // Nur der Host darf Folie erzeugen
    title: String(title || '').trim().slice(0, 100),
    ...sanitizeSettings(settings),
    createdAt: Date.now(),
    voices: [], // {id, name, status: 'processing'|'done'|'error', transcript, error}
    deck: null,
  };
  store.set(session.id, session);
  return session;
}

const getSession = (id) => store.get(id) || null;

function addVoice(session, name) {
  const voice = { id: newId(4), name: String(name || '').trim().slice(0, 40) || 'Anonym', status: 'processing', transcript: '', error: '' };
  // Immutable-Update der Liste
  session.voices = [...session.voices, voice];
  return voice;
}

function updateVoice(session, voiceId, patch) {
  session.voices = session.voices.map((v) => (v.id === voiceId ? { ...v, ...patch } : v));
}

/** Teilnehmer-Sicht: keine Transkripte, kein hostToken. */
const publicView = (s) => ({ id: s.id, title: s.title, info: s.info, questions: s.questions, maxSeconds: s.minutes * 60 });

function updateSettings(session, settings) {
  Object.assign(session, sanitizeSettings(settings));
  return session;
}

/** Host-Sicht */
const hostView = (s) => ({
  id: s.id,
  title: s.title,
  info: s.info,
  questions: s.questions,
  voices: s.voices.map(({ id, name, status, transcript, error }) => ({ id, name, status, transcript, error })),
  slideCount: s.slideCount,
  minutes: s.minutes,
  deck: s.deck,
});

setInterval(() => {
  const now = Date.now();
  for (const [id, s] of store) if (now - s.createdAt > TTL_MS) store.delete(id);
}, 30 * 60 * 1000).unref();

module.exports = { createSession, updateSettings, getSession, addVoice, updateVoice, publicView, hostView };
