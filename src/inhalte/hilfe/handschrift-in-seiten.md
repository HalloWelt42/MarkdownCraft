---
title: Handschrift in Seiten
icon: 🖼️
reihenfolge: 4
kapitel: handschrift
---
Eine Handschrift-Notiz kann mitten in einer Textseite stehen, als Bild deiner Schrift. Ein Tipp darauf öffnet sie, und du schreibst mit dem Stift weiter. Auf Notizen kannst du auch verlinken, dann siehst du ihr Bild schon am Link.

## Notiz einfügen
<!-- deckt: slash:medien-handschrift, format:Handschrift -->

1. Tippe `/` und wähl "Handschrift". Den Eintrag findest du auch in der Werkzeugleiste unter "Einfügen" hinter dem Plus am Griff eines Blocks und im Kontextmenü einer leeren Zeile unter "Einfügen".
2. MarkdownCraft legt eine leere Notiz an und öffnet sie. Schreib mit dem Stift.
3. Tippe oben rechts auf "Fertig". Du bist wieder in der Seite, an derselben Stelle, und siehst das Bild deiner Notiz.

Die Notiz liegt wie ein Bild im Ordner für Anhänge neben der Seite, meist `assets/`. Im Markdown steht sie als Bild, etwa `![Handschrift](assets/Handschrift.handschrift.svg "width=60")`. Andere Programme zeigen dort das Bild.

## Vorhandene Notiz einbinden
<!-- deckt: slash:medien-handschrift-einbinden -->

Mit `/` und "Handschrift einbinden" wählst du eine Notiz aus dem Bereich Handschrift, ein Blatt, eine Seite eines Hefts oder eine Notiz unter einer Seite. Sie erscheint als Bild in der Seite. Die Notiz bleibt, wo sie ist. Wenn du sie später änderst, zeigt die Seite das neue Bild.

## Notiz in der Seite
<!-- deckt: -->

- Tippe auf das Bild, um die Notiz zu öffnen. Mit "Fertig" kommst du zurück, und das Bild ist aktuell.
- Die Größe stellst du wie bei Bildern ein: Wähl den Block über den Griff links oder das Kontextmenü und zieh an den Griffen. Die Breite steht in Prozent im Markdown.
- In der Leiste darüber richtest du das Bild aus und gibst ihm eine Bildunterschrift und einen Alt-Text. Den Alt-Text lesen Bildschirmleser vor, und er steht im PDF beim Bild.
- Im PDF und beim Drucken erscheint deine Schrift in dunkler Tinte ohne Linien.

Am Telefon siehst du das Bild. Ein Tipp öffnet die Notiz zum Lesen.

## Links mit Bild
<!-- deckt: -->

Ein Link auf eine Notiz sieht aus wie ein Link auf eine Seite:

- `[[~handschrift/Zettel/Fenster]]` zeigt auf ein Blatt, auch auf einem Stapel.
- `[[~handschrift/Ideen]]` zeigt auf einen Stapel.
- `[[~handschrift/Besprechung#Seite 3]]` zeigt auf eine Seite eines Hefts.

Fahr mit der Maus über den Link oder drück lange mit dem Finger darauf. Dann erscheint eine Karte mit dem Bild der Notiz, bei einem Stapel mit seinem obersten Blatt. Ein Tipp auf die Karte öffnet die Notiz. Auch ein Begriff kann auf eine Notiz zeigen, dann steht in der Spalte Ziel etwa `~handschrift/Skizze Regal`.

Wenn du eine Notiz, einen Stapel oder ein Heft umbenennst oder verschiebst, passt MarkdownCraft Bilder, Links und Begriffe in allen Seiten an.
