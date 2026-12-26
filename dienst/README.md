# MarkdownCraft-Sync

Zentraler Dienst von MarkdownCraft. Er hält die Arbeitsbereiche in zentralen Speichern, damit jeder Stand
spätestens nach 10 Sekunden auf allen Geräten da ist und beim Gerätewechsel nie ein Konflikt entsteht.
Die Geräte haben keinen eigenen Zugang zu den Speichern; der Dienst ist der einzige Schreiber. Vorgabe:
`../docs/SYNC.md`.

## Was der Dienst macht

- **Speicher**: Cloud (Ordner im App-Zweig, Wurzel aus `ich().zweig`) und ein eingehängter NAS-Ordner.
  Beide sitzen hinter derselben Schnittstelle (`markdowncraft_sync/speicher.py`). Ein Speicher ist nur dabei,
  wenn er eingerichtet ist.
- **Bereiche**: ein Unterordner je Bereich. Die Kennung trägt den Speicher vorn (`cloud:<uuid>`,
  `nas:<uuid>`) und bleibt beim Umbenennen gleich. In der Cloud ist sie die Knoten-id des Ordners,
  auf dem NAS steht sie in `<bereich>/.klartext/bereich.json`.
- **Schreiben ohne Konflikt**: Alle Zugriffe eines Bereichs laufen nacheinander. Ein Text wird mit seiner
  Basis (Fassung und Text) geschickt. Weicht der Stand ab, führt der Dienst Zeile für Zeile zusammen:
  Änderungen an verschiedenen Stellen bleiben beide erhalten, an derselben Stelle gewinnt der neue Text.
  Fügen beide Seiten nur Zeilen ein, bleiben beide Einfügungen. Bei Binärdateien gewinnt der letzte Schreiber.
- **Fassungen**: In der Cloud der `etag`, auf dem NAS Änderungszeit und Größe. Geschrieben wird nur
  gegen die erwartete Fassung. Ändert sich die Datei dazwischen, liest der Dienst neu und versucht es erneut.
- **Papierkorb**: In der Cloud ihr eigener Papierkorb, auf dem NAS
  `<bereich>/.klartext/papierkorb/<zeitstempel>/<pfad>`. Endgültig gelöscht wird nie.
- **Anbindungen Linkvorschau und Kartenbilder**: Beide sprechen Dienste außerhalb des Heimnetzes an
(`extern` in der Liste) und tun das nur auf ausdrücklichen Wunsch. Der Abruf nimmt nur `http` und `https`, nur GET,
ohne Kekse, folgt höchstens drei Umleitungen mit derselben Prüfung und hält Zeit- und Größengrenzen ein. Abgelegt
wird unter `<bereich>/.klartext/vorschau/<schlüssel>.json` mit dem Bild als WebP daneben (Format in
`../docs/FORMAT.md`). Ihre Prüfung geht nie ins Netz. Fehler: abgeschaltet 404, Adresse abgelehnt 422, Seite oder
Kachelquelle mit Fehler oder nicht erreichbar 502, Kachelquelle ungültig 503, keine Antwort in der Zeitgrenze 504.

- **Anbindungen Videoarchiv, Cloud-Dateien und Bildarchiv**: Karten aus eigenen Diensten. Je Dienst
eine Anbindung (`markdowncraft_sync/anbindungen/dienstkarten.py` als gemeinsame Grundlage) mit Suche (`GET .../suche`),
kleinem Bild eines Treffers (`GET .../bild/{kennung}`, nur im Speicher) (bei Bildarchiv auch das Bild in voller Größe, `POST .../original`) und Holen (`POST .../holen`), das Titel,
Angaben und Vorschaubild unter dem Schlüssel der Linkvorschau ablegt (`art: "dienst"`). Angemeldet wird mit dem
App-Schlüssel der Cloud, ohne Umleitungen und nur lesend (Ausnahme: Ablegen aus der Malerei in Bildarchiv); ein abgewiesener Schlüssel macht die Lampe gelb, ein
stummer Dienst rot. Welche Adressen eine Anbindung holt, steht in `GET /anbindungen` unter `karten`. Fehler: nicht
eingerichtet oder Eintrag fehlt 404, Schlüssel abgewiesen 403, Adresse führt zu keinem Eintrag 422, Dienst mit Fehler
502, nicht erreichbar oder nicht bereit 503.

- **Bildarchiv für die Malerei**: `markdowncraft_sync/anbindungen/bildarchiv_sammlungen.py` ergänzt die Anbindung
um Sammlungen, Bilder, Originale und das Ablegen in die eigene Sammlung (`MARKDOWNCRAFT_BILDARCHIV_SAMMLUNG`). Was in ein
anderes Bild darf, entscheidet Bildarchiv.

- **Anbindung Bildnamen**: `markdowncraft_sync/anbindungen/bildnamen.py` lässt ein Bildmodell der KiZentrale ein
gemaltes Bild ansehen und gibt Namen zurück (`POST .../bildnamen/vorschlagen`). Abgelegt wird nichts.

- **Anbindung Tonnotizen** (`markdowncraft_sync/anbindungen/tonnotizen.py`): reicht die Notizen der Vertonung
durch, Ton, Text und Ordner bleiben dort. Angemeldet wird mit dem App-Schlüssel der Cloud, die Vertonung braucht
MarkdownCraft in der Liste der Apps mit Zugang zu Notizen. Ton läuft als Strom durch den Dienst, abgelegt wird nichts. Wege
in `../docs/SYNC.md`, Grenzen in `.env.beispiel`.

- **Anbindung PDF-Satz**: setzt PDF mit derselben Vorlage, demselben Druckdokument und denselben
Schriften wie die App und der Browser, mit beiden Normen in einem Lauf (PDF/UA-1 und PDF/A-2a). Die Geräte schicken
das Satzpaket (`markdowncraft_sync/pdfsatz/paket.py`) an `POST /api/v1/anbindungen/pdfsatz/setzen`, die Antwort ist das
PDF oder `{"fehler": [{pfad, meldung}]}`. Jeder Satz läuft in einem eigenen Prozess (Zeitgrenze, Abbruch, Speicher
geht danach zurück), mit Zeit- und Speichergrenze, sieht nur die Schriften und Dateien des Pakets, keine des Systems,
keine Pakete des Satzkerns und geht nie ins Netz (jeder Abruf läuft auf einen Vermittler, den es nicht gibt).
Abgelegt wird nichts. Satzkern ist das Python-Paket `typst` 0.15.2 (Apache-2.0, bündelt den Satzstand 0.15.1, Räder
für Linux aarch64, also den Pi 5). Fehler: abgeschaltet 404, Paket unlesbar 422, zu groß 413 (`zu_gross`), Zeitgrenze 503.

**Ereignisse**: Jede Änderung bekommt eine fortlaufende Fassung des Bereichs und geht als Server-Sent
  Event an alle Geräte. Wer die Verbindung verliert, bekommt mit `seit` alles Verpasste nachgeliefert.
- **Änderungen von außen**: Der Dienst folgt dem Änderungsjournal der Cloud und fragt den NAS-Ordner
  regelmäßig ab. Er meldet nur fremde Änderungen, eigene nie doppelt.

## Start

Mit Docker zusammen mit der Web-App über `compose.yml` im Wurzelordner:

```sh
cp dienst/.env.beispiel dienst/.env        # ausfüllen
docker compose up -d --build
```

Zum Entwickeln:

```sh
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-test.txt
.venv/bin/python -m markdowncraft_sync          # liest .env im aktuellen Ordner
.venv/bin/python -m pytest
```

## Abhängigkeiten und Lizenzen

`requirements.txt` nennt die Pakete, die der Dienst braucht. Das Image installiert genau die Fassungen aus
`requirements.lock` (für Linux aarch64 und Python 3.12 aufgelöst, der Befehl steht im Kopf der Datei). Nach jeder
Änderung an `requirements.txt` die Sperrdatei neu erzeugen und danach `node tools/lizenzen.mjs dienst` im Wurzelordner
laufen lassen: Es schreibt `LIZENZEN.txt` (liegt im Image unter `/app`) und die Liste für die Ansicht "Lizenzen" der App.

## Einstellungen

Alle Einstellungen kommen aus Umgebungsvariablen oder `.env`, jeweils mit der Vorsilbe `MARKDOWNCRAFT_`.

| Variable | Vorgabe | Bedeutung |
|---|---|---|
| `MARKDOWNCRAFT_CLOUD_ADRESSE` | leer | Adresse der Cloud; mit Schlüssel ist der Speicher eingerichtet |
| `MARKDOWNCRAFT_CLOUD_SCHLUESSEL` | leer | App-Schlüssel der App MarkdownCraft |
| `MARKDOWNCRAFT_CLOUD_NAME` | `Cloud` | Anzeigename |
| `MARKDOWNCRAFT_CLOUD_GEDULD_S` | `10` | so lange wartet ein Aufruf auf eine fehlende Cloud |
| `MARKDOWNCRAFT_NAS_ORDNER` | leer | NAS-Ordner (im Container `/nas`); gesetzt heißt eingerichtet |
| `MARKDOWNCRAFT_NAS_NAME` | `NAS` | Anzeigename |
| `MARKDOWNCRAFT_NAS_ABFRAGE_S` | `5` | Takt der Abfrage nach Änderungen von außen |
| `MARKDOWNCRAFT_NAS_MUSS_EINGEHAENGT_SEIN` | `true` | nur nutzen, wenn dort wirklich etwas eingehängt ist |
| `MARKDOWNCRAFT_CODESANDBOX_ADRESSE` | leer | Adresse der CodeSandbox; gesetzt (mit dem Schlüssel der Cloud) heißt: Code ausführen ist eingerichtet |
| `MARKDOWNCRAFT_CODESANDBOX_ZEITGRENZE_S` | `30` | so lange darf ein Lauf samt Antwort dauern |
| `MARKDOWNCRAFT_CODESANDBOX_PRUEFEN_S` | `5` | so lange wartet die Prüfung der Erreichbarkeit |
| `MARKDOWNCRAFT_BUECHERFREUNDE_ADRESSE` | leer | Adresse von BücherFreunde; gesetzt (mit dem Schlüssel der Cloud) gibt es den Speicher `buecherfreunde` mit dem Bereich der Buchseiten |
| `MARKDOWNCRAFT_BUECHERFREUNDE_NAME` | `Buchseiten` | Name dieses Bereichs |
| `MARKDOWNCRAFT_BUECHERFREUNDE_ABFRAGE_S` | `5` | Takt, in dem der Dienst nach neuen und geänderten Buchseiten fragt |
| `MARKDOWNCRAFT_BUECHERFREUNDE_ZEITGRENZE_S` | `40` | so lange darf ein Blatt oder ein Seitenbild dauern |
| `MARKDOWNCRAFT_BUECHERFREUNDE_PRUEFEN_S` | `5` | so lange wartet der Aufbau der Verbindung |
| `MARKDOWNCRAFT_KIZENTRALE_ADRESSE` | leer | Adresse der KiZentrale; mit Schlüssel ist "Handschrift erkennen" eingerichtet |
| `MARKDOWNCRAFT_KIZENTRALE_SCHLUESSEL` | leer | Schlüssel der Anwendung "MarkdownCraft" in der KiZentrale (Fähigkeiten `handschrift_erkennen`, `uebersetzen`, `text`, `bild_beschreiben`); nur in der `.env` |
| `MARKDOWNCRAFT_HANDSCHRIFT_ZEITGRENZE_S` | `40` | so lange darf ein Auftrag mit dem Bildmodell dauern; danach liest die Strich-Erkennung des Systems allein nach |
| `MARKDOWNCRAFT_HANDSCHRIFT_NACHLESEN_S` | `15` | so lange darf dieses Nachlesen dauern; beide Fristen gelten für den ganzen Auftrag samt Verbindungsaufbau und bleiben zusammen unter der Frist der Geräte von 60 s |
| `MARKDOWNCRAFT_HANDSCHRIFT_PRUEFEN_S` | `5` | so lange wartet die Prüfung der Erreichbarkeit der KiZentrale |
| `MARKDOWNCRAFT_HANDSCHRIFT_HOECHSTENS_MB` | `12` | größter Auftrag des Schreibfelds; ein größerer Rumpf wird nicht weiter gelesen (413) |
| `MARKDOWNCRAFT_HANDSCHRIFT_VORRANG` | leer | bei beiden Erkennern: wessen Lesart gilt (`system`, `bildmodell`); leer heißt Vorgabe des Dienstes (derzeit `system`) |
| `MARKDOWNCRAFT_HANDSCHRIFT_BILDMODELL` | leer | Bildmodell der KiZentrale für den Bildweg; leer heißt Vorgabe des Dienstes |
| `MARKDOWNCRAFT_LINKVORSCHAU` | `true` | Linkvorschauen holen; `false` schaltet den Abruf fremder Seiten ab |
| `MARKDOWNCRAFT_KARTE_KACHELN` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | Kachelquelle der Kartenbilder mit `{z}`, `{x}`, `{y}`; leer heißt: keine Kartenbilder |
| `MARKDOWNCRAFT_KARTE_VERMERK` | `© OpenStreetMap-Mitwirkende` | Pflichtvermerk der Kachelquelle am Bild |
| `MARKDOWNCRAFT_KARTE_BREITE`, `MARKDOWNCRAFT_KARTE_HOEHE` | `640`, `320` | Größe eines Kartenbilds in Pixeln (höchstens zwölf Kacheln) |
| `MARKDOWNCRAFT_KARTE_ZEITGRENZE_S` | `40` | so lange darf ein ganzes Kartenbild samt aller Kacheln dauern; bleibt unter der Frist der Geräte von 60 s |
| `MARKDOWNCRAFT_ABRUF_KENNUNG` | leer | User-Agent der Abrufe; leer heißt `MarkdownCraft-Sync/<Version>`. Die Nutzungsregeln von tile.openstreetmap.org bitten um eine Kontaktmöglichkeit, etwa `MarkdownCraft-Sync/0.2 (+mail@example.org)` |
| `MARKDOWNCRAFT_ABRUF_ZEITGRENZE_S` | `10` | so lange darf ein Abruf samt Umleitungen dauern |
| `MARKDOWNCRAFT_ABRUF_UMLEITUNGEN` | `3` | so vielen Umleitungen folgt ein Abruf höchstens |
| `MARKDOWNCRAFT_ABRUF_SEITE_HOECHSTENS_KB` | `1024` | so viel einer Seite wird höchstens gelesen |
| `MARKDOWNCRAFT_ABRUF_BILD_HOECHSTENS_MB` | `5` | größtes Bild, das noch verkleinert wird |
| `MARKDOWNCRAFT_VORSCHAU_BILDBREITE` | `640` | Breite, auf die Vorschaubilder verkleinert werden |
| `MARKDOWNCRAFT_NETZBILD` | `true` | Bilder aus dem Netz für den Browser holen ("Bei der Seite speichern" in der Bildleiste); `false` schaltet es im Browser ab, die App holt selbst |
| `MARKDOWNCRAFT_NETZBILD_HOECHSTENS_MB` | `25` | größtes Bild, das der Dienst aus dem Netz holt |
| `MARKDOWNCRAFT_NETZBILD_ZEITGRENZE_S` | `30` | so lange darf ein Bild samt Umleitungen dauern; bleibt unter der Frist der Geräte von 60 s |
| `MARKDOWNCRAFT_PDF_SATZ` | `true` | PDF setzen; `false` heißt: die Geräte setzen PDF selbst |
| `MARKDOWNCRAFT_PDF_HOECHSTENS_MB` | `200` | größtes Satzpaket (Text, Bilder, Schriften) |
| `MARKDOWNCRAFT_PDF_ZEITGRENZE_S` | `50` | so lange darf ein Satz dauern; bleibt unter der Frist der App von 60 s je Antwort |
| `MARKDOWNCRAFT_PDF_GLEICHZEITIG` | `1` | so viele Sätze laufen höchstens gleichzeitig (Speicher des Pi) |
| `MARKDOWNCRAFT_PDF_SPEICHER_MB` | `4096` | so viel Speicher (Adressraum) darf ein Satz belegen, dann endet er ohne PDF; gilt unter Linux, also auf dem Pi |
| `SSL_CERT_FILE` | leer | Stammzertifikate, denen die Clients des Dienstes bei TLS vertrauen; im Betrieb die Zertifizierungsstelle (`../deploy/compose.yml`), leer heißt: die üblichen Stellen. Linkvorschau, Kartenbilder und Bilder aus dem Netz vertrauen den üblichen Stellen und dazu dieser Datei, damit öffentliche Seiten und eigene Dienste im Heimnetz gehen (`vertrauen.py`) |
| `MARKDOWNCRAFT_DATEN_ORDNER` | `daten` | Ereignisprotokolle des Dienstes, Sendungsbücher (`sendungen/`), Schlüssel und Zugriffsprotokoll für andere Programme (`zugang/`) |
| `MARKDOWNCRAFT_ZUGANG_JE_MINUTE` | `120` | so viele Anfragen darf ein Schlüssel für Programme je Minute stellen, dann 429 |
| `MARKDOWNCRAFT_ZUGANG_FEHLVERSUCHE` | `30` | so viele Anfragen mit ungültigem Schlüssel nimmt der Dienst in zehn Minuten an, dann 429 |
| `MARKDOWNCRAFT_ZUGANG_TREFFER_HOECHSTENS` | `50` | so viele Treffer liefert eine Suche für Programme höchstens |
| `MARKDOWNCRAFT_ANHANG_ORDNER` | `assets` | Regel für Anhangordner wie in der App (`assets`, `{seite}.assets`); der Seitenbaum für Programme blendet sie aus |
| `MARKDOWNCRAFT_EREIGNISSE_BEHALTEN` | `1000` | so viele Ereignisse je Bereich liefert `seit` nach |
| `MARKDOWNCRAFT_SENDUNGEN_BEHALTEN_TAGE` | `30` | so lange erkennt der Dienst ein Senden wieder, das er schon geschrieben hat, und schreibt es nicht noch einmal (docs/SYNC.md "Sendung ohne Antwort") |
| `MARKDOWNCRAFT_HERZSCHLAG_S` | `15` | Herzschlag im Ereignisstrom |
| `MARKDOWNCRAFT_HOECHSTE_DATEIGROESSE_MB` | `100` | größte angenommene Datei |
| `MARKDOWNCRAFT_SCHREIB_VERSUCHE` | `5` | Versuche, wenn sich eine Datei beim Schreiben gerade ändert |
| `MARKDOWNCRAFT_FOLGEN_WIEDERHOLEN_S` | `10` | Pause, bis das Folgen nach einem Abbruch neu beginnt |
| `MARKDOWNCRAFT_ZUSTAND_MERKEN_S` | `30` | so lange gilt die letzte Prüfung der Erreichbarkeit |
| `MARKDOWNCRAFT_CORS_URSPRUENGE` | leer | erlaubte Browser-Ursprünge, durch Komma getrennt |
| `MARKDOWNCRAFT_ADRESSE`, `MARKDOWNCRAFT_PORT` | `0.0.0.0`, `8597` | wo der Dienst lauscht |
| `MARKDOWNCRAFT_ABSCHALTEN_S` | `5` | Wartezeit für offene Verbindungen beim Beenden |

## Schnittstelle `/api/v1`

| Methode und Pfad | Zweck |
|---|---|
| `GET /zustand` | bereit, Version, Speicher mit Erreichbarkeit |
| `GET /speicher` | eingerichtete Speicher: `id`, `name`, `erreichbar`, `meldung`, `fremd` (gehört einer anderen App, steht in keiner Auswahl) |
| `GET /bereiche` | Bereiche aller erreichbaren Speicher: `id`, `speicher`, `name`, `fassung` |
| `POST /bereiche` `{speicher, name}` | Bereich anlegen |
| `POST /bereiche/{id}/umbenennen` `{name}` | umbenennen, die Kennung bleibt |
| `GET /bereiche/{id}/baum` | Einträge mit `pfad`, `name`, `art`, `groesse`, `geaendert` (ms), `fassung` |
| `GET /bereiche/{id}/datei?pfad=` | Inhalt; Kopf `ETag` und `X-Klartext-Fassung`, `If-None-Match` ergibt 304 |
| `PUT /bereiche/{id}/text?pfad=` | JSON `{text, basis, basis_text, geraet}`; Antwort `{fassung, text, zusammengefuehrt, ueberlappungen, bereich_fassung}` |
| `PUT /bereiche/{id}/datei?pfad=` | Binär schreiben, Kopf `X-Klartext-Geraet`; der letzte Schreiber gewinnt |
| `POST /bereiche/{id}/verschieben` `{von, nach}` | verschieben oder umbenennen, auch Ordner |
| `POST /bereiche/{id}/kopieren` `{von, nach}` | kopieren, auch Ordner |
| `POST /bereiche/{id}/ordner` `{pfad}` | Ordner anlegen, fehlende Elternordner mit |
| `POST /bereiche/{id}/papierkorb` `{pfad}` | in den Papierkorb des Speichers |
| `GET /bereiche/{id}/ereignisse?seit=` | Server-Sent Events |
| `GET /anbindungen` | Anbindungen an andere Dienste: `id`, `name`, `eingerichtet`, `erreichbar`, `bereit`, `adresse`, `letzte_pruefung`, `meldung`, `extern` |
| `POST /anbindungen/{id}/pruefen` | Zustand sofort neu prüfen |
| `GET /anbindungen/codesandbox/sprachen` | Sprachen der Sandbox: `sprache`, `fassungen` |
| `POST /anbindungen/codesandbox/ausfuehren` `{code, sprache, fassung}` | Code ausführen; Antwort `{ausgabe, hinweise, fehler, fehlerzeile, gekuerzt, zeitueberschreitung, laufzeit_ms}` |
| `GET /anbindungen/buecherfreunde/seite/{buch}/{seite}?breite=` | Bild einer Buchseite (WebP) in den festen Breiten von BücherFreunde |
| `POST /anbindungen/handschrift/erkennen` `{striche, bereiche?, erkenner, sprachen}` | Striche des Schreibfelds in Text umsetzen (über die KiZentrale), Striche eines Eingabefelds (`bereiche`, Art `zeichen`) in Zeichen; Antwort `{text, zeilen: [{woerter: [{text, rahmen, zuverlaessigkeit, lesarten}]}], zeichen: [{id, text, kandidaten: [{text, zuverlaessigkeit}]}], hinweise}` |
| `POST /anbindungen/linkvorschau/holen` `{bereich, adresse}` | Linkvorschau holen und im Bereich ablegen; Antwort ist die abgelegte JSON-Datei |
| `POST /anbindungen/karte/holen` `{bereich, adresse}` | Kartenbild einer Adresse von openstreetmap.org zusammensetzen und ablegen |
| `GET /zugaenge`, `POST /zugaenge` `{name, rechte, bereiche}` | Schlüssel für andere Programme auflisten und anlegen; der Wert steht nur in der Antwort auf das Anlegen |
| `POST /zugaenge/{id}/umbenennen` `{name}`, `POST /zugaenge/{id}/widerrufen` | umbenennen, widerrufen (gilt sofort, bleibt in der Liste) |
| `GET /zugaenge/protokoll?anzahl=` | letzte Zugriffe anderer Programme, ohne Inhalte |
| `GET /zugaenge/zustand` | `{bereit, meldung}`: ob die Schlüssel gelten; sonst, was los ist und wo die Datei liegt (Lampe der Karte) |
| `/programme/...`, `POST /mcp` | Wege für andere Programme, nur mit Schlüssel (`Authorization: Bearer kt_...`, der Proxy lässt das ohne Anmeldung durch; als Ausnahme im Kopf `X-Klartext-Schluessel`); Einzelheiten in `../docs/SYNC.md`, Abschnitt "Andere Programme" |

**Andere Programme**: Schlüssel mit Rechten (`lesen`, `suchen`, `schreiben`) und Bereichsgrenzen, im
Datenordner nur als SHA-256-Prüfsumme. Jeder Vorgang prüft Recht, Bereich und Pfad selbst (`programme/dienst.py`),
HTTP-Wege und MCP-Werkzeuge rufen dieselben Vorgänge. Ein Schlüssel öffnet nichts außer `/api/v1/programme` und
`/api/v1/mcp` (403), ungültige Schlüssel 401, zu viele Anfragen 429 mit `Retry-After`. Geschrieben wird nur auf die
gelesene Fassung (409 mit der Fassung, die jetzt gilt). Suche und Seitenbaum rechnen wie die App, samt der Symbole von
Handschrift-Notizen (aus dem Kopf) und Heften (aus `heft.json`); die gemeinsame Probe `tests/gleich_wie_app.json` hält
beide gleich. Zugriffe stehen ohne Inhalte je Monat in
`<daten_ordner>/zugang/protokoll/<jahr>-<monat>.jsonl`; der Dienst löscht davon nichts.

Lässt sich `<daten_ordner>/zugang/schluessel.json` nicht lesen, startet der Dienst trotzdem und gilt kein
Schlüssel: Die Wege für Programme antworten mit 503 (ohne Pfad), Liste, Anlegen, Umbenennen und Widerrufen ebenfalls mit
503 und dem Ort der Datei, `GET /zugaenge/zustand` meldet dasselbe ohne Fehler, und im Protokoll des Dienstes steht eine
Warnung mit Pfad und Art des Fehlers, nie mit Inhalt. Der Dienst schreibt nie über eine Datei, die er nicht gelesen hat:
Ändert sie sich von außen, liest er sie vor dem nächsten Zugriff neu. Ist sie wieder lesbar oder gelöscht, gilt sie
ohne Neustart.

**Anbindung CodeSandbox** (Code ausführen): Der Dienst meldet sich mit dem App-Schlüssel der
Cloud an. MarkdownCraft muss in der CodeSandbox unter "Sandbox für Apps" stehen, sonst kommt 403 mit
diesem Hinweis. Erreichbar heißt: `GET /api/v1/app` der CodeSandbox nennt ihre Kennung; bereit heißt
zusätzlich, dass die Sprachen abrufbar sind. Fehler: nicht eingerichtet 404, nicht erreichbar 503, nicht
freigegeben 403, schon ein Lauf von MarkdownCraft 429, keine Antwort in der Zeitgrenze 504.

**Buchseiten aus BücherFreunde**: BücherFreunde besitzt Buch, Seite und Tinte und nennt sie unter
`/api/v1/schreiben`. Der Dienst zeigt die Blätter als Speicher `buecherfreunde` mit genau einem Bereich fester Kennung;
Ausgang ohne Netz, Zusammenführen und Ereignisse gelten damit unverändert. MarkdownCraft muss drüben in `SCHREIB_APPS` stehen,
sonst kommt 403 mit diesem Hinweis. Geschrieben wird nur auf die erwartete Fassung (`If-Match`, sonst 412 und
Zusammenführen). Neue Dateien legt nur BücherFreunde an.

**Anbindung Handschrift** (Schreiben mit dem Stift): Der Dienst reicht die Striche mit dem Schlüssel der
Anwendung "MarkdownCraft" an die KiZentrale (`POST /v1/dienste/handschrift-erkennen/erkennen`, Kopf `X-KiZentrale-Titel`),
Schnittstelle im Repo Handschrift, `docs/SCHNITTSTELLE.md`. Erreichbar heißt: `GET /v1/dienste` der KiZentrale antwortet
mit dem Schlüssel; bereit heißt zusätzlich, dass der Dienst `handschrift-erkennen` dort steht und MarkdownCraft ihn aufrufen
darf (ist er aus, startet ihn die KiZentrale beim ersten Auftrag). Braucht das Bildmodell länger als
`MARKDOWNCRAFT_HANDSCHRIFT_ZEITGRENZE_S`, liest die Strich-Erkennung des Systems dieselben Striche allein nach (Hinweis in
der Antwort). Fehler: nicht eingerichtet 404, KiZentrale lehnt ab 403, Auftrag zu groß 413, Striche nicht lesbar 422,
Antwort des Dienstes nicht lesbar 502, KiZentrale oder Dienst nicht erreichbar oder zu langsam 503 (das Schreibfeld
behält die Striche und sendet erneut). Meldungen der KiZentrale und des Dienstes stehen nur im Protokoll des
Sync-Dienstes; das Gerät bekommt einen eigenen Satz je Grund, ohne Rechnernamen, Adressen oder Pfade.

Eingabefelder (Formel-Werkstatt): Ein Auftrag kann je Feld einen Bereich
`{art: "zeichen", id, striche, zeichenvorrat: "ziffern" | "formelzeichen", hoechstens?, feld?: {x, y, breite, hoehe}}`
tragen, höchstens 64, mit eindeutiger Kennung und nur Strichen des Auftrags, jeder Strich in höchstens einem Feld. Die
Antwort nennt je Feld in `zeichen` Text und Kandidaten; kommt ein Feld nicht genau einmal zurück, gilt die Antwort als
nicht lesbar (502). Nach einem Fehler sendet das Gerät die Striche eines Felds nicht von selbst erneut, sie bleiben zum
Nachschreiben stehen; die Sätze sagen das.

**Anbindungen Linkvorschau und Kartenbilder**: Beide sprechen Dienste außerhalb des Heimnetzes an
(`extern` in der Liste) und tun das nur auf ausdrücklichen Wunsch. Der Abruf nimmt nur `http` und `https`, nur GET,
ohne Kekse, folgt höchstens drei Umleitungen mit derselben Prüfung und hält Zeit- und Größengrenzen ein. Abgelegt
wird unter `<bereich>/.klartext/vorschau/<schlüssel>.json` mit dem Bild als WebP daneben (Format in
`../docs/FORMAT.md`). Ihre Prüfung geht nie ins Netz. Fehler: abgeschaltet 404, Adresse abgelehnt 422, Seite oder
Kachelquelle mit Fehler oder nicht erreichbar 502, Kachelquelle ungültig 503, keine Antwort in der Zeitgrenze 504.

**Ereignisse**: Jede Änderung kommt als Nachricht ohne Ereignisnamen, mit `id` gleich der Fassung des
Bereichs und den Daten `{fassung, art, pfad, nach?, geraet?, von_aussen, zeit}`. Mögliche Arten sind
`neu`, `geaendert`, `entfernt`, `verschoben` und `neu_laden`. Dazwischen kommt `event: herzschlag` mit
`{fassung}`. Ohne `seit` gilt der Kopf `Last-Event-ID`, den der Browser beim Wiederverbinden von selbst
schickt. Reicht das Protokoll nicht so weit zurück oder lief der Dienst zwischendurch nicht, kommt
`neu_laden`: Das Gerät liest dann den Baum neu.

**Fehler** kommen immer als JSON `{art, meldung, pfad?}`. Die Arten stammen aus
`src/ablage/schnittstelle.ts`. Eine Datei oder Anfrage über ihrer Größengrenze ist `413 zu_gross` mit `grenze` und,
soweit bekannt, `groesse` in Bytes; ist nur die ganze Anfrage gemessen (Text samt Basistext), steht statt
dessen `anfrage_grenze` darin, und lehnt der Speicher hinter dem Dienst ab, ohne eine Grenze zu nennen, sein Name als
`speicher`; `ablage_voll` (507) heißt nur, dass der Speicher voll ist, auch wenn die Cloud mit 507 meldet, dass ihr Speicher voll ist. Pfade sind relative POSIX-Pfade; `..`, absolute Pfade, Rückstriche und
Steuerzeichen werden abgewiesen (400). Ist ein Speicher nicht erreichbar, lautet die Antwort 503. Die
Änderung bleibt dann im Ausgang des Geräts.

## Aufbau

| Modul | Aufgabe |
|---|---|
| `einstellungen.py` | Einstellungen über `MARKDOWNCRAFT_*` |
| `pfade.py` | Pfadprüfung, Auflösung im Ordner, Medientypen |
| `fehler.py` | Fehlerarten, HTTP-Status, Meldungen |
| `speicher.py` | Schnittstelle eines Speichers |
| `cloud_speicher.py` | Cloud über `appkern.kellerwolke.Kellerwolke`, Knotenbaum, Journal |
| `ordner_speicher.py` | NAS-Ordner, atomares Schreiben, Abfrage |
| `zusammenfuehren.py` | Drei-Wege-Zusammenführung mit difflib |
| `ereignisse.py` | Ereignisprotokoll und Server-Sent Events |
| `bereiche.py` | Sperre je Bereich, Schreiben mit Zusammenführen, Folgen fremder Änderungen |
| `api.py` | FastAPI-Wege und Fehlerantworten |
| `rumpf.py` | Rumpf einer Anfrage mit Größengrenze |
| `vertrauen.py` | Wem der Dienst bei TLS vertraut (`SSL_CERT_FILE`), für Abrufe fremder Adressen mit den üblichen Stellen dazu |
| `buecherfreunde.py`, `buecherfreunde_speicher.py` | Zugang zu BücherFreunde und sein Speicher mit den Buchseiten |
| `anbindungen/` | Anbindungen an andere Dienste: `basis.py` (Zustand, Prüfung), `wege.py`, `codesandbox.py`, `vorschauen.py` (Linkvorschau, Kartenbilder), `pdfsatz.py` (PDF-Satz), `handschrift.py` (Handschrift über die KiZentrale) |
| `pdfsatz/` | PDF-Satz: `paket.py` (Satzpaket lesen, Pfade prüfen), `auftrag.py` (eigener Prozess, Zeitgrenze, Abbruch), `lauf.py` (der Satz im Prozess) |
| `vorschau/` | Vorschauen: `abruf.py` (sicherer Abruf), `seite.py` (Metadaten aus HTML), `bild.py` (Verkleinern), `karte.py` (Kacheln), `ablage.py` (Ablage im Bereich) |
| `geraet.py` | Gerätename aus `X-Klartext-Geraet` |
| `zugang/` | Schlüssel für andere Programme: `schluessel.py` (Schlüsselbund, Prüfsummen, Sperre bei unlesbarer Datei), `pruefung.py` (Schlüssel je Anfrage, Bremsen, Torwache), `bremse.py`, `protokoll.py` (Zugriffe ohne Inhalte), `verwaltung.py` (Wege `/api/v1/zugaenge`) |
| `programme/` | Wege für andere Programme: `dienst.py` (Vorgänge mit Rechten und Bereichsgrenzen), `wege.py` (`/api/v1/programme`), `mcp.py` (MCP-Werkzeuge nach `appkern.mcp`) |
| `seiten/` | Seiten wie in der App: `text.py` (Titel, Überschriften, MarkdownCraft), `suche.py` (Volltextsuche), `baum.py` (Seitenbaum), `begriffe.py`, `katalog.py` (Stand je Bereich, nachgeführt über Fassungen), `symbol.py` (Symbole von Handschrift und Heften), `pfade.py` |
