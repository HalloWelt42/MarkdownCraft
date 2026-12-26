# MarkdownCraft

Ein Wiki aus normalen Markdown-Dateien, mit Handschrift. Auf dem iPad schreibst du mit dem Stift direkt auf die Seite:
Füller, Bleistift, Marker, Radierer, Lasso und Formen stehen in der Leiste über dem Blatt, und die Hand darf dabei auf
dem Bildschirm liegen.

![Handschrift-Notiz auf dem iPad mit dem Stift](docs/bilder/de/01-ipad-handschrift.png)

| | |
|---|---|
| ![Seite mit Überschriften, Listen und Tabelle auf dem iPad](docs/bilder/de/02-ipad-text.png) | ![Dieselbe Art Seite am Rechner, dunkel](docs/bilder/de/03-rechner-dunkel.png) |

[English](README.md)

MarkdownCraft gibt es in zwei Ausgaben:

- **MarkdownCraft Basic** läuft ganz im Browser, ohne Installation:
  [hallowelt42.github.io/MarkdownCraft](https://hallowelt42.github.io/MarkdownCraft/)
- **MarkdownCraft Pro** bringt dazu einen Sync-Dienst auf dem eigenen Server und eine App für den Mac. Dieses Repo
  enthält den Quellcode von beiden.

## Funktionen

- **Schreiben:** Überschriften, Listen, Aufgaben, Tabellen, Zitate, Hinweisblöcke, Code mit Hervorhebung, Formeln,
  Diagramme und Bilder, gespeichert als reines Markdown, das jedes andere Programm lesen kann
- **Wiki:** Seiten mit Unterseiten, Wiki-Links zwischen Seiten, Begriffe, die Links an einer Stelle umlenken,
  Schlagwörter und Eigenschaften
- **Handschrift:** Notizen mit dem Stift, Blätter und Stapel, Hefte mit Seiten, Handschrift mitten in Seiten; die Hand
  darf beim Schreiben auf dem Bildschirm liegen
- **Malen und Konstruieren:** eine Malfläche mit Pinseln, Ebenen, Masken, Formen, Hilfslinien und Rastern, für Stift und
  Maus eigens bedienbar; das Handbuch "Malen und Konstruieren" (652 Seiten) steckt in der Hilfe und liegt als PDF und EPUB
  [kostenlos zum Laden](https://hallowelt42.github.io/buecher/) bereit
- **Speicher:** Bereiche im Browser oder in einem Ordner auf dem Rechner, einzelne Dokumente ohne Bereich
- **Ohne Netz:** Einmal geöffnet, startet und speichert die App auch ohne Netz
- **Export:** PDF, PNG, HTML, Markdown und ZIP, oder eine Seite über das Teilen des Systems an eine andere App geben
- **Hilfe eingebaut:** Jede Funktion ist in der App erklärt, meist mit einem Beispiel zum sofort Ausprobieren
- **Darstellung:** hell, dunkel oder nach dem System, Schrift größer und kleiner, Deutsch und Englisch

![Startseite](docs/bilder/de/04-startseite.png)

## MarkdownCraft Pro

Pro hält jeden Bereich auf dem eigenen Server. Jede Änderung ist nach wenigen Sekunden auf allen offenen Geräten, und
beim Wechsel zwischen Geräten entsteht nie ein Konflikt: Der Sync-Dienst schreibt als Einziger und führt Änderungen
Zeile für Zeile zusammen. Die Bereiche liegen in einem Ordner auf dem Server, etwa in einem Ordner auf dem NAS. Die App
für den Mac nutzt dieselben Bereiche und arbeitet auch ohne Netz.

## Starten

Basic im Browser, zum Entwickeln:

```bash
git clone https://github.com/HalloWelt42/MarkdownCraft.git
cd MarkdownCraft
npm ci
tools/zeichnung-holen.sh            # holt die mitgelieferte Zeichnungs-Anwendung in fester Version
npm run dev:web                     # Basic unter http://localhost:1474/MarkdownCraft/
```

Pro mit Docker (Web-App und Sync-Dienst, gebaut aus diesem Quelltext):

```bash
cp dienst/.env.beispiel dienst/.env   # ausfüllen
docker compose up -d --build          # danach unter http://<Server>:8597
```

Wer von außerhalb des eigenen Netzes zugreift, stellt einen Proxy mit HTTPS und Anmeldung davor.

Die App für den Mac, als App und DMG in `src-tauri/target/release/bundle/`:

```bash
npm run paket
```

Prüfen: `npm run check`, `npm test` und `pytest` in `dienst/`. Das Dateiformat beschreibt
[docs/FORMAT.md](docs/FORMAT.md).

---

## Lizenz

**Nicht-kommerzielle Nutzung** - Siehe [LICENSE](LICENSE)

Erlaubt: Private Nutzung, Installation, persönliche Anpassungen, Teilen mit Quellenangabe

Verboten: Kommerzielle Nutzung, Verkauf, Einbindung in kommerzielle Produkte

---

## Unterstützen

MarkdownCraft ist ein privates Hobby-Projekt. Kein Tracking, keine Werbung, keine Kompromisse.

Wenn dir das Projekt gefällt, kannst du ihm einen Stern auf GitHub geben - oder direkt hier:

[![Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/HalloWelt42)

**Crypto:**

| Coin | Adresse |
|------|---------|
| BTC | `bc1qnd599khdkv3v3npmj9ufxzf6h4fzanny2acwqr` |
| DOGE | `DL7tuiYCqm3xQjMDXChdxeQxqUGMACn1ZV` |
| ETH | `0x8A28fc47bFFFA03C8f685fa0836E2dBe1CA14F27` |

Copyright (c) 2025-2026 HalloWelt42
