// Zeigt die beim KI-Dienst verfügbaren Modelle: npm run models
const cfg = require('../lib/config');
(async () => {
  if (!cfg.llm.baseUrl || !cfg.llm.apiKey) throw new Error('LLM_BASE_URL / LLM_API_KEY in .env setzen');
  const res = await fetch(`${cfg.llm.baseUrl}/models`, { headers: { Authorization: `Bearer ${cfg.llm.apiKey}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const ids = ((await res.json()).data || []).map((m) => m.id).sort();
  console.log(ids.join('\n'));
  console.log('\nClaude-Modelle:\n' + (ids.filter((i) => /claude|sonnet|opus|haiku/i.test(i)).join('\n') || '(keine gefunden)'));
})().catch((e) => { console.error(e.message); process.exit(1); });
