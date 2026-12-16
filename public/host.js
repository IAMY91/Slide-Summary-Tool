const $ = (id) => document.getElementById(id);
const footer = () => (window.BRAND && window.BRAND.footer) || '';
const state = { id: null, token: null, deck: null, index: 0, voices: [], pollTimer: null };

const headers = () => ({ 'x-host-token': state.token, 'Content-Type': 'application/json' });

async function api(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...headers(), ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Fehler ${res.status}`);
  return data;
}

// ---------- Start / Session ----------
async function start() {
  $('startErr').textContent = '';
  try {
    const res = await fetch('/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: $('title').value, info: $('info').value, questions: $('questions').value, slideCount: $('slideCount').value, minutes: $('minutes').value,
      }),
    });
    const s = await res.json();
    if (!res.ok) throw new Error(s.error || 'Session konnte nicht erstellt werden');
    state.id = s.id; state.token = s.hostToken;
    sessionStorage.setItem('folien', JSON.stringify({ id: s.id, token: s.hostToken }));
    await showApp();
  } catch (e) { $('startErr').textContent = e.message; }
}

async function showApp() {
  await window.themeReady;
  $('start').classList.add('hidden');
  $('app').classList.remove('hidden');
  const qr = await api(`/api/sessions/${state.id}/qr`);
  $('qr').innerHTML = qr.svg; // SVG stammt vom eigenen Server (qrcode-Lib), kein Nutzerinhalt
  $('joinUrl').textContent = qr.joinUrl;
  $('httpsWarn').classList.toggle('hidden', qr.joinUrl.startsWith('https://'));
  const cur = await api(`/api/sessions/${state.id}`);
  $('infoEdit').value = cur.info || '';
  $('questionsEdit').value = (cur.questions || []).join('\n');
  $('slideCountEdit').value = String(cur.slideCount ?? 3);
  $('minutesEdit').value = String(cur.minutes ?? 2);
  poll();
  state.pollTimer = setInterval(poll, 2000);
}

const STATUS = { processing: 'wird verarbeitet …', done: 'fertig', error: 'Fehler' };

async function poll() {
  try {
    const s = await api(`/api/sessions/${state.id}`);
    state.voices = s.voices;
    $('count').textContent = s.voices.length;
    $('voices').replaceChildren(...s.voices.map((v) => {
      const li = document.createElement('li');
      const st = document.createElement('span');
      st.className = `st ${v.status}`; st.textContent = STATUS[v.status];
      const name = document.createElement('strong'); name.textContent = v.name;
      li.append(st, name);
      if (v.transcript) { const q = document.createElement('q'); q.textContent = v.transcript; li.append(q); }
      return li;
    }));
    if (!state.generating) $('gen').disabled = !s.voices.some((v) => v.status === 'done');
    if (s.deck && !state.deck) showDeck(s.deck); // z. B. nach Reload
  } catch (e) { /* Poll-Fehler ignorieren, nächster Versuch folgt */ }
}

// ---------- Foliensatz-Viewer ----------
function showDeck(deck, index = 0) {
  state.deck = deck;
  state.index = Math.min(index, deck.slides.length - 1);
  renderViewer();
  $('full').classList.remove('hidden');
  const dl = $('dl');
  dl.href = `/api/sessions/${state.id}/slide.pptx?t=${encodeURIComponent(state.token)}`;
  dl.classList.remove('hidden');
}

function go(delta) {
  const n = state.deck.slides.length;
  state.index = (state.index + delta + n) % n;
  renderViewer();
}

function navButton(label, text, onClick, extra = {}) {
  const b = document.createElement('button');
  b.className = extra.className || 'secondary';
  b.textContent = text;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  if (extra.current) b.setAttribute('aria-current', 'true');
  return b;
}

function renderViewer() {
  const { slides } = state.deck;
  const nav = document.createElement('div');
  nav.className = 'deck-nav';
  const dots = document.createElement('div');
  dots.className = 'dots';
  slides.forEach((_, i) => dots.append(navButton(`Folie ${i + 1}`, String(i + 1), () => { state.index = i; renderViewer(); },
    { className: 'dot', current: i === state.index })));
  const count = document.createElement('span');
  count.className = 'deck-count';
  count.textContent = `Folie ${state.index + 1} / ${slides.length}`;
  nav.append(navButton('Vorherige Folie', '‹ Zurück', () => go(-1)), dots, count, navButton('Nächste Folie', 'Weiter ›', () => go(1)));
  $('slideHost').replaceChildren(window.renderSlide(slides[state.index], footer()), nav);
}

function fullscreen() {
  const overlay = document.createElement('div');
  overlay.className = 'fullscreen-slide';
  const draw = () => {
    overlay.replaceChildren(window.renderSlide(state.deck.slides[state.index], footer()));
    const hint = document.createElement('div');
    hint.className = 'fs-hint';
    hint.textContent = `Folie ${state.index + 1} / ${state.deck.slides.length} · Pfeiltasten oder Klick = weiter · Esc = schließen`;
    overlay.append(hint);
  };
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); renderViewer(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(1); draw(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { go(-1); draw(); }
  };
  overlay.addEventListener('click', (e) => {
    const right = e.clientX > window.innerWidth / 2;
    if (right) { go(1); draw(); } else if (state.index === 0 && e.clientX < window.innerWidth / 4) close(); else { go(-1); draw(); }
  });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  draw();
}

// ---------- Folien erzeugen (mit Kochtopf-Animation) ----------
async function generate() {
  $('err').textContent = '';
  state.generating = true;
  $('gen').disabled = true; $('gen').textContent = 'Folien werden gekocht …';
  const transcripts = state.voices.filter((v) => v.status === 'done' && v.transcript).map((v) => v.transcript);
  const cook = window.startCooking(transcripts);
  try {
    const deck = await api(`/api/sessions/${state.id}/slide`, { method: 'POST' });
    await cook.finish();
    state.deck = null;
    showDeck(deck);
  } catch (e) {
    await cook.abort();
    $('err').textContent = e.message;
  } finally {
    state.generating = false;
    $('gen').disabled = false; $('gen').textContent = 'Folien neu erzeugen';
  }
}

// ---------- Einstellungen ----------
async function saveSettings() {
  $('saveMsg').textContent = '';
  try {
    const res = await api(`/api/sessions/${state.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ info: $('infoEdit').value, questions: $('questionsEdit').value, slideCount: $('slideCountEdit').value, minutes: $('minutesEdit').value }),
    });
    $('questionsEdit').value = res.questions.join('\n');
    $('saveMsg').textContent = ' Gespeichert – Sprechzeit gilt für alle, die danach die Aufnahme starten.';
  } catch (e) { $('saveMsg').textContent = ` ${e.message}`; }
}

$('create').addEventListener('click', start);
$('saveSettings').addEventListener('click', saveSettings);
$('gen').addEventListener('click', generate);
$('full').addEventListener('click', fullscreen);

// Reload-Schutz: laufende Session wieder aufnehmen
(async () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem('folien') || 'null');
    if (!saved) return;
    state.id = saved.id; state.token = saved.token;
    await showApp();
  } catch (e) { sessionStorage.removeItem('folien'); $('start').classList.remove('hidden'); $('app').classList.add('hidden'); }
})();
