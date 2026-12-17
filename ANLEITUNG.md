# FolienAI – Anleitung zur eigenen Nutzung

Mit FolienAI sammelt ihr in einer Gruppe spontane Sprachbeiträge per Handy und bekommt daraus automatisch
eine kleine Präsentation (1–5 Folien). Alle Beteiligten scannen einen QR-Code, sprechen ein paar Minuten ins
Handy-Mikro, ein KI-Modell transkribiert und fasst alles zusammen. Das Ergebnis siehst du im Browser (Durchklicken,
Vollbild) und kannst es als PowerPoint-Datei (PPTX) herunterladen.

Das Tool läuft auf **deinem eigenen Rechner**. Du brauchst einen eigenen Zugang zu einem KI-Dienst (API-Schlüssel).

---

## 1. Was du brauchst

| Was | Wofür | Hinweis |
|---|---|---|
| **Node.js 20 oder neuer** | Programm ausführen | Download: https://nodejs.org (LTS-Version). Prüfen: `node -v` |
| **KI-Zugang (API-Schlüssel)** | Transkription und Zusammenfassung | Jede OpenAI-kompatible API, z. B. OpenAI, Azure OpenAI, ein eigenes Gateway (LiteLLM o. Ä.) |
| **Tunnel mit HTTPS** | Handys geben das Mikrofon nur über https:// frei | z. B. Cloudflare Tunnel (kostenlos, siehe Schritt 5) |

Zum Ausprobieren ohne KI-Zugang gibt es einen **Demo-Modus** (Schritt 3).

---

## 2. Installation

1. ZIP entpacken, z. B. nach `C:\FolienAI` (oder irgendein Ordner).
2. Terminal (PowerShell / Eingabeaufforderung / Terminal) im entpackten Ordner öffnen.
3. Abhängigkeiten installieren:

```
npm install
```

---

## 3. Konfiguration (`.env`)

1. Die Datei `.env.example` kopieren und in `.env` umbenennen:

   - Windows (PowerShell): `copy .env.example .env`
   - Mac/Linux: `cp .env.example .env`

2. `.env` mit einem Texteditor öffnen und mindestens diese Werte ausfüllen:

```
LLM_BASE_URL=https://api.openai.com/v1     # Adresse deiner API (OpenAI-kompatibel, meist auf /v1 endend)
LLM_API_KEY=dein-schluessel                 # dein API-Schlüssel
LLM_CHAT_MODEL=gpt-4o                       # Modell für die Zusammenfassung
```

**Transkription (Sprache → Text)** – zwei Varianten:

- `LLM_STT_MODE=whisper` (Standard): Der Dienst hat einen Transkriptions-Endpunkt (z. B. OpenAI). Modell: `LLM_STT_MODEL=whisper-1`.
- `LLM_STT_MODE=chat`: Dein Dienst hat **keinen** solchen Endpunkt. Dann geht das Audio per Chat an ein Modell, das Audio versteht
  (z. B. ein Gemini-Modell hinter deinem Gateway). Modellname in `LLM_STT_MODEL` eintragen.

Welche Modelle dein Zugang kennt, zeigt: `npm run models`

**Nur ausprobieren (ohne KI-Zugang):** `DEMO_MODE=1` setzen. Dann gibt es Fake-Transkripte und eine Beispiel-Zusammenfassung.

> **Sicherheit:** Der API-Schlüssel gehört nur in die `.env`. Gib die `.env` niemals weiter, lade sie nicht hoch und
> schicke sie nicht mit. Wenn du das Tool weitergibst, entferne vorher deine `.env`.

---

## 4. Server starten

```
npm start
```

Danach läuft das Tool unter http://localhost:3000. Beenden mit `Strg + C` im Terminal.
Der Rechner muss während der Veranstaltung an bleiben (Energiesparmodus/Standby ausschalten).

---

## 5. Handys anbinden (HTTPS-Tunnel)

Handy-Browser erlauben das Mikrofon nur auf **https://**-Seiten. Am einfachsten geht das mit einem kostenlosen
Cloudflare-Tunnel (ohne Konto):

1. `cloudflared` installieren
   - Windows: `winget install Cloudflare.cloudflared`
   - Mac: `brew install cloudflared`
   - Andere: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
2. In einem **zweiten** Terminal (der Server läuft weiter im ersten):

```
cloudflared tunnel --url http://localhost:3000 --no-autoupdate
```

3. In der Ausgabe steht eine Adresse wie `https://irgendwas-zufaellig.trycloudflare.com`. Das ist dein öffentlicher Link.

Tipps:
- Kommt es zu Verbindungsfehlern (z. B. in Firmennetzen, die bestimmte Verbindungen blockieren), den Befehl mit
  `--protocol http2` ergänzen.
- Meldet Cloudflare „429“ (zu viele Anfragen), kurz warten und erneut starten.
- Die Adresse ändert sich bei jedem Start des Tunnels. Öffne die **Host-Seite immer über diese https-Adresse**
  (nicht über `localhost`), dann zeigt der QR-Code automatisch den richtigen Link.
- Alternativen: ngrok, Reverse Proxy auf eigenem Server o. Ä. Dann in der `.env` `PUBLIC_URL=https://deine-adresse` setzen.

---

## 6. Ablauf einer Runde

**Du (Host):**
1. Die https-Adresse aus Schritt 5 im Browser öffnen.
2. Optional **Titel**, **Infotext** und **Leitfragen** eintragen (werden den Teilnehmenden angezeigt).
3. **Anzahl Folien** (1–5) und **Sprechzeit** (1–6 Minuten) wählen, dann „Session erstellen“.
4. Den **QR-Code** zeigen (Beamer/Bildschirm). Infotext, Leitfragen und Einstellungen kannst du danach noch ändern.
5. In der Liste „Beiträge“ siehst du, wer schon gesprochen hat und ob die Verarbeitung fertig ist.
6. Wenn alle fertig sind: **„Folien erzeugen“**. Währenddessen läuft eine kleine Animation (relevante Wörter wandern in einen Kochtopf).
7. Ergebnis durchklicken (Pfeile/Punkte), **Vollbild** für den Beamer oder **„PPTX herunterladen“**.

**Teilnehmende (Handy):**
1. QR-Code scannen, optional Namen eintragen, „Weiter“.
2. Bei „Aufnahme starten?“ auf „Ja, Aufnahme starten“ tippen und das Mikrofon erlauben.
3. Frei sprechen. Die Zeit zählt rückwärts, mit „Fertig“ kann man früher beenden.
4. Danach erscheint „Danke!“. Der Beitrag fließt in die Folien ein.

---

## 7. Eigenes Design

Ohne weitere Einstellung erzeugt das Tool eine **neutrale, blaue Standard-Präsentation**. Passe sie in der `.env` an
(Farben als Hex-Code ohne `#`):

```
BRAND_NAME=Meine Firma              # Name oben im Tool
BRAND_FOOTER=Meine Firma | Teamtag  # Text unten links auf jeder Folie
BRAND_LOGO_TEXT=Meine Firma         # Text unten rechts (leer lassen = nichts)
THEME_PRIMARY=3B5BDB                # Hauptfarbe (Hintergrund der dunklen Folien)
THEME_PRIMARY_DARK=1E3A8A           # dunklerer Ton der Hauptfarbe
THEME_DARK=0F172A                   # Dunkelfarbe (z. B. Kacheln)
THEME_ACCENT=2DD4BF                 # Akzentfarbe
THEME_ACCENT2=7C3AED                # zweite Akzentfarbe
THEME_ACCENTS=5EEAD4,A78BFA,FDBA74  # drei Farben für die Zahlen 01 / 02 / 03
THEME_FONT=Arial                    # Schriftart (muss auf dem Rechner mit PowerPoint installiert sein)
```

Nach Änderungen an der `.env` den Server neu starten (`Strg + C`, dann `npm start`).

### Optional: eigene PowerPoint-Vorlage verwenden

Wenn du eine eigene Folienbibliothek (z. B. Firmenvorlage) hast, kann das Tool deren Folien befüllen:

1. Passende Folien in der Bibliothek heraussuchen: je eine für Übersicht (`overview`: Titel, drei Textspalten, Kasten),
   Zahlen/Fakten (`facts`: Titel, drei Zahlen, drei Spalten), Raster (`grid`: Einleitung und sechs Kacheln),
   Zitat (`quote`) und Ziele (`goals`: Titel, drei Spalten). Die Texte werden in die vorhandenen Textfelder der Folie
   geschrieben – die Folien sollten deshalb ähnlich aufgebaut sein.
2. Vorlage erzeugen. Die Zahlen sind die Folien-Nummern in der Bibliothek, in der Reihenfolge overview, facts, grid, quote, goals:

```
node scripts/make-template.js "C:\Pfad\zu\Bibliothek.pptx" 15,16,20,25,38
```

3. In der `.env` dieselben Nummern zuordnen: `TEMPLATE_SLIDES=overview=15,facts=16,grid=20,quote=25,goals=38`.
   `TEMPLATE_PATH` ist standardmäßig `template/slides.pptx`.
4. Server neu starten und eine Test-Runde (`DEMO_MODE=1`) herunterladen und in PowerPoint prüfen. Existiert die Datei, wird sie benutzt,
   sonst greift die neutrale Standard-PPTX.

Das ist die fortgeschrittene Variante und je nach Aufbau deiner Folien nicht immer sofort passend. Für die meisten reicht die Anpassung von Farben und Schrift.

---

## 8. Fehlerbehebung

| Problem | Lösung |
|---|---|
| Handy zeigt „Seite nicht erreichbar“ | Tunnel läuft nicht mehr oder Adresse hat sich geändert. Tunnel neu starten, Host-Seite über die neue https-Adresse öffnen, neuen QR-Code zeigen. Ggf. `--protocol http2` benutzen. |
| „Mikrofon nicht verfügbar / Zugriff verweigert“ | Seite muss über **https** geöffnet sein. Mikrofon im Browser für die Seite erlauben (Schloss-Symbol in der Adresszeile). |
| Warnung „Ohne HTTPS verweigern Handys …“ auf der Host-Seite | Du hast die Host-Seite über `localhost` geöffnet. Stattdessen die https-Tunnel-Adresse benutzen. |
| Beitrag steht auf „Fehler“ | Meist falscher Schlüssel, Modellname oder Transkriptionsmodus. Meldung im Terminal lesen. `npm run models` prüft den Zugang. Wenn dein Dienst keine Transkription kann: `LLM_STT_MODE=chat` mit einem audiofähigen Modell. |
| „KI-Dienst nicht konfiguriert“ | `LLM_BASE_URL` und `LLM_API_KEY` in der `.env` fehlen (oder `DEMO_MODE=1` zum Testen). |
| Änderungen in `.env` wirken nicht | Server neu starten. |
| Port 3000 belegt | In der `.env` `PORT=3001` setzen (Tunnel-Befehl entsprechend anpassen). |
| Runden sind weg | Die Daten liegen nur im Arbeitsspeicher (12 Stunden). Nach einem Neustart des Servers beginnt man neu. PPTX vorher herunterladen. |

---

## 9. Datenschutz und Hinweise

- Audio wird nicht gespeichert; es geht nur zur Transkription an den von dir konfigurierten KI-Dienst.
  Transkripte und Folien bleiben bis zum Neustart (max. 12 Stunden) im Arbeitsspeicher deines Rechners.
- Teilnehmende sollten vorher wissen, dass ihre Beiträge per KI verarbeitet werden. Nutze dafür das Feld „Infotext“.
- Der Tunnel macht deinen lokalen Server aus dem Internet erreichbar, solange er läuft. Wer den Link (und die Runden-ID) kennt, kann
  mitmachen. Beende den Tunnel nach der Veranstaltung.
- Prüfe die Ergebnisse der KI vor der Weitergabe. Zitate werden gegen die Beiträge geprüft, Zusammenfassungen können trotzdem Fehler enthalten.
