---
title: Export und Drucken
icon: 📤
reihenfolge: 60
---
Die offene Seite kannst du als Datei mitnehmen oder drucken: als HTML, als fertiges PDF, als Bilder ihrer Seiten oder als Markdown, so wie die Datei ist. Einen ganzen Ordner nimmst du als ZIP mit.

## Export
<!-- deckt: befehl:datei.exportHtml, befehl:datei.exportPdf, befehl:datei.exportMarkdown, befehl:datei.drucken, befehl:datei.alsMarkdown -->

Öffne das Seitenmenü mit den drei Punkten oben rechts. Unter "Exportieren" findest du diese Einträge:

- **HTML** ist eine einzelne Datei mit allen Bildern darin, schlicht gestaltet und gut zu drucken.
- Mit **PDF** erstellt MarkdownCraft selbst ein fertiges PDF. Vor dem Speichern siehst du eine Vorschau. Mehr dazu unter [[#pdf-exportieren|PDF exportieren]].
- **PNG** macht aus jeder Seite des PDF ein Bild. Mehr dazu unter [[#seiten-als-png|Seiten als PNG]].
- **Ordner als ZIP** steht da, wenn die Seite Unterseiten hat. Mehr dazu unter [[#ordner-als-zip|Ordner als ZIP]].
- **Markdown** ist die Datei, so wie sie ist. Bei reinem Text heißt der Eintrag "Text", siehe [[Einzelne Dokumente#text-exportieren|Text exportieren]].
- **Drucken** druckt die Seite ohne Leisten und Tasten. Mehr dazu unter [[#drucken|Drucken]].

Mit "Als Markdown kopieren" im Seitenmenü kommen Titel und Text ohne Vorspann in die Zwischenablage. In den Befehlen heißen die Einträge "Exportieren als HTML", "Exportieren als PDF", "Exportieren als PNG", "Exportieren als Markdown", "Drucken" und "Als Markdown kopieren".

Die Datei heißt wie die Seite. Steht im Vorspann ein `title`, nimmt MarkdownCraft diesen. Eine neue Seite, die noch "Ohne Titel" heißt, bekommt den Namen ihrer ersten Überschrift. Hat sie keine Überschrift, bleibt es bei "Ohne Titel". Derselbe Name steht beim PDF und beim HTML auch als Titel im Dokument.

## PDF exportieren
<!-- deckt: -->

<!-- ausgabe: pro -->
MarkdownCraft setzt die Seite selbst zu einem PDF in Buchqualität, mit Silbentrennung, Inhaltsverzeichnis mit Seitenzahlen, Lesezeichen und Fußnoten unten auf der Seite. Das PDF ist barrierefrei (PDF/UA-1). Du kannst also jeden Text darin durchsuchen und vorlesen lassen. In der App für den Rechner und im Sync-Dienst eignet es sich außerdem zum Archivieren (PDF/A-2a).
<!-- /ausgabe -->
<!-- ausgabe: basic -->
MarkdownCraft setzt die Seite selbst zu einem PDF in Buchqualität, mit Silbentrennung, Inhaltsverzeichnis mit Seitenzahlen, Lesezeichen und Fußnoten unten auf der Seite. Das PDF ist barrierefrei (PDF/UA-1). Du kannst also jeden Text darin durchsuchen und vorlesen lassen.
<!-- /ausgabe -->

1. Öffne das Seitenmenü mit den drei Punkten oben rechts und wähl unter "Exportieren" den Eintrag "PDF". In den Befehlen heißt er "Exportieren als PDF".
2. Wähl Format (A4, A5 oder Letter), Ausrichtung, Ränder, Schrift und Seitenzahlen. MarkdownCraft merkt sich deine Wahl.
3. Klick auf "PDF erstellen". Daneben, auf dem Telefon darunter, erscheint die Vorschau des fertigen PDF. Darunter steht, wo es erstellt wurde und welche Normen es erfüllt, und dazu der Exportbericht.
<!-- ausgabe: pro -->
4. Speichere das PDF. In der App für den Rechner fragt "Speichern" nach dem Ort. Im Browser lädst du die Datei mit "Herunterladen" herunter. Auf iPad und iPhone steht daneben "Teilen oder Sichern". Damit sicherst du das PDF in "Dateien", schickst es weiter oder druckst es.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
4. Speichere das PDF. Mit "Herunterladen" lädst du die Datei herunter. Auf iPad und iPhone steht daneben "Teilen oder Sichern". Damit sicherst du das PDF in "Dateien", schickst es weiter oder druckst es.
<!-- /ausgabe -->

Wenn du danach noch Format oder Ränder änderst, zeigt die Vorschau weiter den alten Stand. Mit "Neu erstellen" setzt MarkdownCraft das PDF neu.

Eine Handschrift-Notiz exportierst du aus ihrem Menü. Dort wird jede Seite des Blatts eine eigene Seite, siehe [[Handschrift#als-pdf-oder-bilder|Als PDF oder Bilder]].

### Der Exportbericht

Der Exportbericht nennt alles, was MarkdownCraft nicht genau wie in der Seite setzen konnte, jeweils mit der Anzahl. Mit "Alle zeigen" (etwa "Alle 5 zeigen") siehst du jede einzelne Stelle. Dazu gehören Formeln, die als LaTeX-Text dastehen, Bilder, Grafiken und Diagramme ohne Beschreibung, fehlende Bilder, Zeichen, die in keiner Schrift vorkommen, und Diagramme, die so stark verkleinert werden mussten, dass ihre Schrift kleiner als 7 pt ist. Es fehlt also nie etwas, ohne dass du davon erfährst.

### Was im PDF steht

- Damit das PDF vorgelesen werden kann, braucht jedes Bild und jede Formel einen Text. Bilder nehmen ihren Alt-Text (`![Beschreibung](bild.png)`), sonst die Bildunterschrift. Diagramme nehmen ihren Titel oder ihre Beschreibung (`accTitle: ...`, `accDescr: ...` oder `title`), SVG-Grafiken ihr `<title>`. Formeln liest das PDF auf Deutsch vor, etwa "a geteilt durch b plus x hoch 2". Wo das nicht geht, steht der LaTeX-Text da. Wenn eine Beschreibung fehlt, setzt MarkdownCraft einen Ersatz ein und nennt die Stelle im Bericht.
- Begriffe, die die Seite mit `[[Begriff]]` nennt, stehen am Ende unter "Begriffe", mit ihrer Beschreibung und den Seiten, auf denen sie vorkommen. Ein Klick auf einen Begriff im Text springt dorthin, ein Klick auf eine Seitenzahl wieder zurück.
- Aufklapper stehen offen da. Hinweisboxen, Spalten und Status-Marken sehen aus wie in der Seite. Skizzen behalten ihre Handschrift, weil MarkdownCraft die Schrift aus der Zeichnung mitnimmt.
- Schatten in Diagrammen und Zeichnungen lässt MarkdownCraft im PDF weg, damit alles als Vektor scharf bleibt.
- Bilder aus dem Internet lädt MarkdownCraft nicht nach. An ihrer Stelle steht die Adresse. Videos, Tondateien und Einbettungen erscheinen als Link.
- Links auf andere Seiten werden zu normalem Text. Sprünge innerhalb der Seite und Links ins Internet bleiben Links.

### Wo das PDF entsteht

<!-- ausgabe: pro -->
- In der App für den Rechner entsteht das PDF in der App. Im Browser entsteht es bis zu einer bestimmten Größe im Browser und darüber im Sync-Dienst. Auf iPad und iPhone entsteht es im Sync-Dienst, wenn er erreichbar ist, weil der Browser dort wenig Speicher hat.
- Wenn es mehr als eine Möglichkeit gibt, kannst du in den Einstellungen im Tab "Drucken" unter "PDF erstellen" eine bevorzugen. Wenn die gewählte gerade nicht geht, nimmt MarkdownCraft eine andere.
- Sehr große Seiten setzt der Browser nicht, weil das viel Arbeitsspeicher braucht. Die Grenze stellst du in den Einstellungen im Tab "Drucken" unter "PDF im Browser bis" ein. Wenn der Sync-Dienst erreichbar ist, setzt er solche Seiten.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Das PDF entsteht im Browser, auf deinem Gerät.
- Sehr große Seiten setzt der Browser nicht, weil das viel Arbeitsspeicher braucht. Die Grenze stellst du in den Einstellungen im Tab "Drucken" unter "PDF im Browser bis" ein.
<!-- /ausgabe -->
- Beim ersten PDF lädt MarkdownCraft das Programm dafür nach. Das dauert einen Moment.
- Welche Bausteine anderer Projekte MarkdownCraft dafür mitbringt und unter welcher Lizenz, steht in den Einstellungen im Tab "Info" unter "Lizenzen", siehe [[Einstellungen#lizenzen|Lizenzen]].

## Seiten als PNG
<!-- deckt: befehl:datei.exportPng -->

Jede Seite des fertigen PDF wird ein Bild, genau so, wie sie im PDF aussieht, auf weißem Papier.

1. Öffne das Seitenmenü mit den drei Punkten oben rechts und wähl unter "Exportieren" den Eintrag "PNG". In den Befehlen heißt er "Exportieren als PNG". Du kannst auch im Fenster "PDF exportieren" oben den Dateityp "PNG" wählen.
2. Wähl Format, Ausrichtung, Ränder, Schrift und Seitenzahlen wie beim PDF und dazu die Auflösung: 96 dpi für den Bildschirm, 150 dpi als Mittel, 200 dpi oder 300 dpi für den Druck. Unter der Auflösung steht, wie viele Pixel eine Seite hat, bei A4 und 150 dpi etwa 1240 x 1754. MarkdownCraft merkt sich deine Wahl.
3. Klick auf "PNG erstellen". MarkdownCraft erstellt erst das PDF und zeichnet dann jede Seite als Bild. Solange das läuft, steht da, wie viele Bilder schon fertig sind. Mit "Abbrechen" hörst du auf.
4. Speichere das Ergebnis wie beim PDF. Eine einzelne Seite ist ein PNG mit dem Namen der Seite. Mehrere Seiten kommen als ZIP mit nummerierten Bildern, etwa `Bericht-1.png` bis `Bericht-3.png`.

Jedes Bild trägt seine Auflösung. Programme, die das lesen, setzen es in der Größe des Papiers ein. Wenn du nach dem PDF nur Dateityp oder Auflösung wechselst, setzt MarkdownCraft das PDF nicht neu, es zeichnet nur die Bilder.

## Ordner als ZIP
<!-- deckt: befehl:datei.exportZip -->

<!-- ausgabe: pro -->
Ein Ordner mit allen Seiten, Unterseiten und ihren Anhängen kommt als eine ZIP-Datei. Das geht bei jedem Speicherort, also im Ordner auf dem Rechner, im Speicher des Browsers, im Sync-Dienst und in der App.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Ein Ordner mit allen Seiten, Unterseiten und ihren Anhängen kommt als eine ZIP-Datei. Das geht bei jedem Speicherort, also im Ordner auf dem Rechner und im Speicher des Browsers.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
Ohne Netz packt MarkdownCraft bei Cloud und NAS, was es für unterwegs aufgehoben hat, siehe [[Ohne Netz#was-ohne-netz-geht|Was ohne Netz geht]]. Seiten und Handschrift-Notizen sind dabei. Ob auch Bilder und andere Dateien mitkommen, hängt davon ab, wo du exportierst:

- Im Browser, auch in der App auf dem Home-Bildschirm, kommen die Bilder und Dateien mit, die du schon einmal angesehen hast, so viele, wie unter "Ohne Netz" bei "Bilder bis" Platz haben. Die übrigen fehlen.
- In der App für den Rechner fehlen ohne Netz alle Bilder und anderen Dateien, weil sie für unterwegs nur Seiten und Handschrift-Notizen aufhebt.

Was fehlt, nennt MarkdownCraft am Ende. Fehlt alles, gibt es kein ZIP, und MarkdownCraft sagt dir, warum.
<!-- /ausgabe -->

- Für eine Seite mit Unterseiten wähl im Seitenbaum über "Mehr" an ihrer Zeile den Eintrag "Als ZIP exportieren". Ist sie offen, steht im Seitenmenü unter "Exportieren" auch "Ordner als ZIP".
<!-- ausgabe: pro -->
- Den ganzen Bereich packst du über das Menü oben in der Seitenleiste, das du mit einem Klick auf den Namen des Bereichs öffnest, mit "Ordner als ZIP exportieren". In den Befehlen und in der App im Menü "Ablage" heißt der Eintrag genauso.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Den ganzen Bereich packst du über das Menü oben in der Seitenleiste, das du mit einem Klick auf den Namen des Bereichs öffnest, mit "Ordner als ZIP exportieren". In den Befehlen heißt der Eintrag genauso.
<!-- /ausgabe -->

MarkdownCraft packt diese Dateien ins ZIP:

- Die Seite selbst, ihr Ordner mit allen Unterseiten und alles, was darin liegt.
- Anhänge nach der Regel in den Einstellungen im Tab "Dateien" unter "Ordner für Anhänge". Liegen sie in einem eigenen Ordner je Seite, kommt dieser Ordner ganz mit. Liegen sie in einem gemeinsamen Ordner wie `assets`, kommen nur die Dateien mit, auf die die Seiten im ZIP zeigen.
- Bilder, Handschrift-Notizen und andere Dateien, auf die die Seiten zeigen, auch wenn sie weiter oben im Bereich liegen.

Ordner und Dateien, deren Name mit einem Punkt beginnt, bleiben draußen, etwa `.klartext` mit Papierkorb und Einstellungen. Zeigt eine Seite auf so eine Datei, nennt MarkdownCraft sie am Ende mit dem Grund. Auch Dateien mit einem Backslash `\` im Namen bleiben draußen, weil ZIP-Programme ihn als Trenner zwischen Ordnern lesen. MarkdownCraft nennt sie ebenfalls mit dem Grund.

Die Pfade im ZIP sind dieselben wie im Bereich. Das ZIP beginnt bei dem Ordner, in dem der exportierte Ordner liegt. Zeigt eine Seite auf ein Bild weiter oben, etwa im Ordner `assets` ganz oben im Bereich, beginnt das ZIP so weit oben, dass auch dieses Bild darin Platz hat. So stimmen Links und Bildpfade auch nach dem Entpacken. Links auf Seiten außerhalb des Ordners zeigen dort ins Leere.

<!-- ausgabe: pro -->
Während MarkdownCraft packt, steht da, wie viele Dateien schon im ZIP sind und wie groß sie zusammen sind. Mit "Abbrechen" hörst du auf, ohne dass etwas gespeichert wird. Am Ende siehst du, wie viele Dateien drin sind und wie groß das ZIP ist. Lässt sich eine Datei nicht lesen, fehlt sie im ZIP, und MarkdownCraft nennt sie. Gespeichert wird wie beim PDF, in der App über "Speichern", im Browser über "Herunterladen" und auf iPad und iPhone auch über "Teilen oder Sichern".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Während MarkdownCraft packt, steht da, wie viele Dateien schon im ZIP sind und wie groß sie zusammen sind. Mit "Abbrechen" hörst du auf, ohne dass etwas gespeichert wird. Am Ende siehst du, wie viele Dateien drin sind und wie groß das ZIP ist. Lässt sich eine Datei nicht lesen, fehlt sie im ZIP, und MarkdownCraft nennt sie. Gespeichert wird wie beim PDF über "Herunterladen", auf iPad und iPhone auch über "Teilen oder Sichern".
<!-- /ausgabe -->

<!-- ausgabe: pro -->
Ein ZIP fasst höchstens 65.535 Dateien und 4 GB. Ist ein Ordner größer, sagt MarkdownCraft das vorher, und du exportierst seine Unterordner einzeln. Das ZIP entsteht im Browser oder in der App, bevor du es speicherst, und braucht dabei Arbeitsspeicher. Im Browser auf einem Rechner war ein ZIP mit 1 GB in etwa 6 Sekunden fertig, der Browser brauchte dafür gut 1 GB mehr Arbeitsspeicher. In der App geht das fertige ZIP danach in Stücken auf die Platte.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Ein ZIP fasst höchstens 65.535 Dateien und 4 GB. Ist ein Ordner größer, sagt MarkdownCraft das vorher, und du exportierst seine Unterordner einzeln. Das ZIP entsteht im Browser, bevor du es speicherst, und braucht dabei Arbeitsspeicher. Im Browser auf einem Rechner war ein ZIP mit 1 GB in etwa 6 Sekunden fertig, der Browser brauchte dafür gut 1 GB mehr Arbeitsspeicher.
<!-- /ausgabe -->

## Drucken
<!-- deckt: -->

MarkdownCraft druckt immer die ganze Seite, ohne Leisten und Tasten. Das klappt auch, wenn du die Seite gerade im Quelltext bearbeitest oder noch nicht bis zum Ende gerollt hast.

Öffne das Seitenmenü mit den drei Punkten oben rechts und wähl "Drucken", oder wähl in den Befehlen "Drucken".

- Der Druck ist immer hell, und oben steht der Titel der Seite.
- Diagramme und Formeln sind vollständig gezeichnet, bevor der Druckdialog kommt. Wenn das länger dauert, steht unten kurz "Druck wird vorbereitet".
- Breite Tabellen brechen in den Zellen um, und zu breite Formeln werden kleiner. Die Kopfzeile einer langen Tabelle steht auf jeder Seite.
- Aufklapper sind offen, und der Block "Seitenumbruch" beginnt eine neue Seite.
- Fußnoten (`[^name]` im Text und `[^name]: Text` als eigener Absatz) stehen nummeriert am Ende unter "Fußnoten". Im Editor stehen sie als Markdown da.
- Links auf andere Seiten und Begriffe erscheinen als Text. Links ins Internet und Sprünge innerhalb der Seite bleiben Links.
- Unten auf jeder Seite steht "Seite 1 von 3", wenn der Browser das kann. Manche Browser lassen die Zahl weg.
- Drucken geht nur im Browser, nicht in der App vom Home-Bildschirm. Dort nimmst du [[#pdf-exportieren|PDF exportieren]], dann "Teilen oder Sichern" und im Teilen-Menü "Drucken".

In den Einstellungen im Tab "Drucken" stellst du Seitenränder (Schmal, Normal, Breit), Schriftgröße im Druck und Seitenzahlen ein. Diese Einstellungen gelten auch für das PDF. Papierformat und Ausrichtung wählst du beim Drucken im Druckdialog und beim PDF im Fenster für den Export.
