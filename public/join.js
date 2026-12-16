const $ = (id) => document.getElementById(id);
const sessionId = new URLSearchParams(location.search).get('s');
let maxSeconds = 120;

const show = (name) => ['intro', 'confirm', 'rec', 'done'].forEach((n) => $(n).classList.toggle('hidden', n !== name));
const minLabel = (s) => `${s / 60} ${s === 60 ? 'Minute' : 'Minuten'}`;
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function pickMime() {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return candidates.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

(async () => {
  try {
    if (!sessionId) throw new Error('Ungültiger Link – bitte QR-Code erneut scannen.');
    const [, s] = await Promise.all([
      window.themeReady,
      fetch(`/api/sessions/${encodeURIComponent(sessionId)}/public`).then(async (r) => {
        if (!r.ok) throw new Error('Diese Runde existiert nicht (mehr).');
        return r.json();
      }),
    ]);
    maxSeconds = s.maxSeconds || 120;
    $('minutesText').textContent = $('confirmMinutes').textContent = minLabel(maxSeconds);
    $('evt').textContent = s.title;
    if (s.info) { $('infoText').textContent = s.info; $('infoBox').classList.remove('hidden'); }
    if (s.questions?.length) {
      for (const box of ['qBoxIntro', 'qBoxRec']) {
        const ol = $(box).querySelector('ol');
        for (const q of s.questions) { const li = document.createElement('li'); li.textContent = q; ol.append(li); }
        $(box).classList.remove('hidden');
      }
    }
    $('timer').textContent = fmt(maxSeconds);
  } catch (e) { $('err').textContent = e.message; $('start').disabled = true; }
})();

async function record() {
  $('err2').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) {
    $('err2').textContent = 'Mikrofon nicht verfügbar. Die Seite muss über HTTPS geöffnet werden.';
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    $('err2').textContent = 'Mikrofon-Zugriff verweigert. Bitte in den Browser-Einstellungen erlauben.';
    return;
  }

  const mime = pickMime();
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  let left = maxSeconds;
  let finished = false;
  const tick = () => {
    $('timer').textContent = fmt(left);
    $('bar').style.width = `${((maxSeconds - left) / maxSeconds) * 100}%`;
  };
  const timerId = setInterval(() => { left -= 1; tick(); if (left <= 0) stop(); }, 1000);

  function stop() {
    if (finished) return;
    finished = true;
    clearInterval(timerId);
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }

  recorder.onstop = () => upload(new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' }));
  $('stop').onclick = stop;
  tick();
  show('rec');
  recorder.start(1000);
}

// Aufnahme (webm/mp4) -> 16 kHz Mono-WAV: einheitliches Format für alle Geräte, vom KI-Modell sicher lesbar.
async function toWav(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const rate = 16000;
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o, t) => [...t].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, pcm.length * 2, true);
    pcm.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
    return new Blob([out], { type: 'audio/wav' });
  } finally { ctx.close?.(); }
}

async function upload(blob) {
  show('done');
  $('doneTitle').textContent = 'Wird hochgeladen …';
  $('doneText').textContent = '';
  try {
    if (blob.size < 1000) throw new Error('Die Aufnahme war leer.');
    let payload = blob;
    try { payload = await toWav(blob); } catch (e) { /* Fallback: Original hochladen */ }
    const form = new FormData();
    form.append('name', $('name').value);
    const ext = payload.type.includes('wav') ? 'wav' : payload.type.includes('mp4') ? 'mp4' : payload.type.includes('ogg') ? 'ogg' : 'webm';
    form.append('audio', payload, `voice.${ext}`);
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/voices`, { method: 'POST', body: form });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Fehler ${res.status}`);
    $('doneTitle').textContent = 'Danke! 🎉';
    $('doneText').textContent = 'Dein Beitrag ist angekommen und wird in die Folie einfließen.';
  } catch (e) {
    $('doneTitle').textContent = 'Das hat nicht geklappt';
    $('doneText').textContent = e.message;
  }
}

// Erst bestätigen lassen, dann Mikrofon anfordern und aufnehmen
$('start').addEventListener('click', () => { $('err').textContent = ''; $('err2').textContent = ''; show('confirm'); });
$('no').addEventListener('click', () => show('intro'));
$('yes').addEventListener('click', record);
