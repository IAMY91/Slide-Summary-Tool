// Kochtopf-Animation: überbrückt die Wartezeit, während die Folien erzeugt werden.
// Relevante Wörter aus den Beiträgen fliegen in den Topf. Nutzung:
//   const cook = window.startCooking(['Beitrag 1 …', 'Beitrag 2 …']);
//   ... await Folien ...; await cook.finish();   // oder cook.abort() bei Fehler

const STOPWORDS = new Set(`aber alle allem allen aller alles also auch auf aus bei bin bis bist dabei dadurch dafür dagegen daher dann daran darauf darüber das dass davon dazu dein deine dem den denn der des die dies diese diesem diesen dieser dieses doch dort durch eher eine einem einen einer eines einfach einmal etwas euch eure euren fast fürs gegen gern gibt haben habe hat hatte hätte heute hier hin hinter ich ihm ihn ihnen ihr ihre immer in ist jede jedem jeden jeder jedes jetzt kann kein keine können könnte machen macht man mehr mein meine mich mir mit muss müssen nach nicht noch nun nur oder ohne sehr sein seine sich sie sind soll sollen sollten sollte sonst über um und uns unser unsere unter viel vom von vor war waren warum was weil weiter welche wenn werden wie wieder will wir wird wirklich wo wollen wollte worden wurde wurden zum zur zwischen gut gute guten finde fand fänden würde würden wäre wären ganz schon eigentlich vielleicht irgendwie genau mal sowie sodass bisschen`.split(/\s+/));

/** Häufigste inhaltstragende Wörter (längere Wörter und Wiederholungen zählen mehr). */
function extractKeywords(texts, max = 18) {
  const stats = new Map();
  for (const text of texts) {
    for (const raw of String(text).match(/[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß-]{3,}/g) || []) {
      const key = raw.toLowerCase();
      if (STOPWORDS.has(key)) continue;
      const cur = stats.get(key) || { word: raw, n: 0 };
      cur.n += 1;
      if (/^[A-ZÄÖÜ]/.test(raw)) cur.word = raw; // Großschreibung (Substantiv) bevorzugen
      stats.set(key, cur);
    }
  }
  return [...stats.values()]
    .sort((a, b) => b.n * 2 + b.word.length / 8 - (a.n * 2 + a.word.length / 8))
    .slice(0, max)
    .map((x) => x.word);
}

const STEPS = [
  'Zutaten sammeln …',
  'Relevante Wörter in den Topf geben …',
  'Gut umrühren …',
  'Themen aufkochen …',
  'Folien abschmecken …',
];
const MIN_SHOW_MS = 6000; // Animation mindestens so lange zeigen, auch wenn die KI schneller ist

const POT_SVG = `
<svg class="pot" viewBox="0 0 400 330" aria-hidden="true">
  <g class="flames">
    <path class="fl f1" d="M120 322c-14-18 4-28 0-44 18 10 26 28 14 44z"/>
    <path class="fl f2" d="M170 324c-18-24 6-38 0-60 24 14 34 38 18 60z"/>
    <path class="fl f3" d="M230 324c-18-24 6-38 0-60 24 14 34 38 18 60z"/>
    <path class="fl f4" d="M282 322c-14-18 4-28 0-44 18 10 26 28 14 44z"/>
  </g>
  <path d="M40 120h320v70c0 52-30 86-74 86H114c-44 0-74-34-74-86z" style="fill:var(--dark)"/>
  <path d="M40 120h320v22H40z" style="fill:var(--dark-soft)"/>
  <path d="M58 150c0 44 22 74 56 74" stroke="#ffffff22" stroke-width="10" stroke-linecap="round" fill="none"/>
  <rect x="14" y="132" width="34" height="14" rx="7" style="fill:var(--dark)"/>
  <rect x="352" y="132" width="34" height="14" rx="7" style="fill:var(--dark)"/>
  <ellipse class="rim" cx="200" cy="120" rx="160" ry="26" style="fill:var(--dark-soft)"/>
  <ellipse class="soup" cx="200" cy="124" rx="146" ry="19" style="fill:var(--accent)"/>
  <g class="bubbles">
    <circle class="bb b1" cx="140" cy="122" r="7"/>
    <circle class="bb b2" cx="205" cy="126" r="9"/>
    <circle class="bb b3" cx="262" cy="121" r="6"/>
  </g>
</svg>`;

window.startCooking = function startCooking(texts) {
  const words = extractKeywords(texts);
  const list = words.length ? words : ['Ideen', 'Feedback', 'Austausch'];
  const startedAt = Date.now();

  const root = document.createElement('div');
  root.className = 'cook';
  root.setAttribute('role', 'status');
  root.innerHTML = `
    <div class="cook-stage">${POT_SVG}</div>
    <div class="cook-caption"><strong>Folien werden gekocht</strong><span class="cook-step"></span></div>`;
  document.body.append(root);

  const stage = root.querySelector('.cook-stage');
  const step = root.querySelector('.cook-step');
  const rim = () => root.querySelector('.rim').getBoundingClientRect();
  const stageBox = () => stage.getBoundingClientRect();
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let i = 0;
  let stepIdx = 0;
  let spawnTimer = null;
  let stepTimer = null;
  let closing = false;

  step.textContent = STEPS[0];
  stepTimer = setInterval(() => { stepIdx = Math.min(stepIdx + 1, STEPS.length - 1); step.textContent = STEPS[stepIdx]; }, 2800);

  function spawn() {
    if (closing) return;
    const word = list[i % list.length];
    i += 1;
    const sb = stageBox();
    const r = rim();
    const el = document.createElement('span');
    el.className = 'cook-word';
    el.textContent = word;
    stage.append(el);
    const w = el.offsetWidth;
    // Start: zufällig oben/links/rechts außerhalb des Topfes, Ziel: Topföffnung
    const side = Math.random();
    const x0 = side < 0.33 ? -20 : side < 0.66 ? sb.width - w + 20 : Math.random() * (sb.width - w);
    const y0 = side < 0.66 ? 20 + Math.random() * sb.height * 0.35 : -10;
    const x1 = r.left - sb.left + r.width / 2 - w / 2 + (Math.random() - 0.5) * r.width * 0.45;
    const y1 = r.top - sb.top + r.height / 2 - 12;
    const xm = x0 + (x1 - x0) * 0.6;
    const ym = Math.min(y0, y1) - 40 - Math.random() * 40;
    const dur = reduce ? 1200 : 2400 + Math.random() * 900;
    const anim = el.animate([
      { transform: `translate(${x0}px,${y0}px) scale(1.15) rotate(-4deg)`, opacity: 0 },
      { transform: `translate(${x0 + (xm - x0) * 0.4}px,${ym + 20}px) scale(1.25) rotate(3deg)`, opacity: 1, offset: 0.25 },
      { transform: `translate(${xm}px,${ym}px) scale(1.1) rotate(-2deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${x1}px,${y1}px) scale(0.35) rotate(6deg)`, opacity: 0.9, offset: 0.92 },
      { transform: `translate(${x1}px,${y1 + 8}px) scale(0.1)`, opacity: 0 },
    ], { duration: dur, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'forwards' });
    anim.onfinish = () => {
      el.remove();
      root.querySelector('.soup')?.classList.remove('splash');
      void root.querySelector('.soup')?.getBoundingClientRect(); // Reflow, damit die Animation neu startet
      root.querySelector('.soup')?.classList.add('splash');
    };
  }

  spawn();
  spawnTimer = setInterval(spawn, reduce ? 900 : 480);

  function close(message, delay) {
    closing = true;
    clearInterval(spawnTimer);
    clearInterval(stepTimer);
    root.querySelector('.cook-caption').innerHTML = `<strong>${message}</strong>`;
    return new Promise((resolve) => setTimeout(() => {
      root.classList.add('out');
      setTimeout(() => { root.remove(); resolve(); }, 450);
    }, delay));
  }

  return {
    /** Erfolg: Mindestanzeigedauer abwarten, dann „Fertig“ zeigen und ausblenden. */
    async finish() {
      const wait = Math.max(0, MIN_SHOW_MS - (Date.now() - startedAt));
      if (wait) await new Promise((r) => setTimeout(r, wait));
      root.classList.add('done');
      return close('Fertig angerichtet!', 900);
    },
    /** Fehler: sofort schließen. */
    abort() { return close('Abgebrochen', 0); },
  };
};
