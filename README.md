# FolienAI

Teilnehmende scannen einen QR-Code, sprechen nach einer Bestätigung („Aufnahme starten?“) bis zu 1–6 Minuten (vom Host je Runde einstellbar) ins Handy-Mikro, ein KI-Modell transkribiert
und fasst alle Beiträge zu 1–5 Folien zusammen – Anzeige im Browser (Durchklicken, Vollbild) und PPTX-Download.
Marke, Farben, Schrift, KI-Zugang und (optional) die PowerPoint-Vorlage sind frei konfigurierbar.

Eine ausführliche Schritt-für-Schritt-Anleitung steht in [ANLEITUNG.md](ANLEITUNG.md).

## Start
    npm install
    copy .env.example .env      # LLM_* ausfüllen (oder DEMO_MODE=1 zum Ausprobieren ohne KI)
    npm start                   # http://localhost:3000

## Eigene KI-Zugänge
Jede OpenAI-kompatible API funktioniert (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_CHAT_MODEL`). Verfügbare Modelle: `npm run models`.
- Transkription mit `LLM_STT_MODE=whisper` (Standard): Endpunkt `/audio/transcriptions`, Modell `LLM_STT_MODEL`.
- Hat der Dienst keinen solchen Endpunkt: `LLM_STT_MODE=chat` – das Audio (16-kHz-WAV, im Handy-Browser umgewandelt) geht dann
  als `input_audio` per Chat an ein multimodales Modell (`LLM_STT_MODEL`).
- Der Schlüssel gehört nur in die `.env` (steht in `.gitignore`).

## Eigenes Design
- **Ohne Vorlage** baut das Tool eine neutrale PPTX (`lib/pptx-neutral.js`) und die Browser-Vorschau aus den Werten
  `THEME_PRIMARY`, `THEME_PRIMARY_DARK`, `THEME_DARK`, `THEME_ACCENT`, `THEME_ACCENT2`, `THEME_ACCENTS`, `THEME_FONT`
  sowie `BRAND_NAME`, `BRAND_FOOTER` und `BRAND_LOGO_TEXT` (siehe `.env.example`).
- **Mit eigener PowerPoint-Vorlage** (z. B. Firmen-Bibliothek): Aus der Bibliothek die passenden Folien herausschneiden

      node scripts/make-template.js "<pfad zur Bibliothek.pptx>" 15,16,20,25,38

  Das legt `TEMPLATE_PATH` (Standard `template/slides.pptx`) an. In `TEMPLATE_SLIDES` steht, welche Folie welchem Typ entspricht
  (`overview`, `facts`, `grid`, `quote`, `goals`). Vorlagen liegen bewusst nicht im Repository (`template/` ist ignoriert).
  Existiert die Datei, wird sie befüllt (Logik: `lib/pptx-template.js`); sonst greift die neutrale PPTX.

## Folientypen
`overview`, `facts`, `grid`, `quote`, `goals`. Der Plan je Folienanzahl steht in `lib/ai.js` (`PLANS`). Zitate werden gegen die
Beiträge geprüft (nur wörtlich). Neuen Typ ergänzen: `lib/ai.js`, `lib/pptx-neutral.js`, `lib/pptx-template.js`,
`public/slide.js` und `public/style.css`.

## Wichtig
- **HTTPS ist Pflicht** für Mikrofon-Zugriff auf Handys. `PUBLIC_URL` auf eine https-Adresse setzen
  (Reverse Proxy oder Tunnel, z. B. `cloudflared tunnel --url http://localhost:3000`).
- Sessions liegen im Arbeitsspeicher (12 h), Audio wird nicht gespeichert.
