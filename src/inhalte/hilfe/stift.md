---
ausgabe: pro
title: Stift statt Tastatur
icon: ✒️
reihenfolge: 3
kapitel: handschrift
---
Auf einer Markdown-Seite kannst du in der Ansicht Bearbeiten mit dem Stift schreiben statt mit der Tastatur. Unten, wo sonst die Bildschirmtastatur ist, erscheint dann ein Schreibfeld über die ganze Breite mit hohen Zeilen. Was du dort schreibst, wandelt MarkdownCraft nach einer kurzen Pause in Text um und setzt es am Cursor ein.

## Schreibfeld öffnen
<!-- deckt: befehl:bearbeiten.stift -->

Tippe im Kopf der Seite auf den Stift. Den Stift im Kopf siehst du auf Geräten mit Touchscreen und sobald MarkdownCraft einen Stift erkannt hat. Sonst findest du den Eintrag im Seitenmenü unter "Mit dem Stift schreiben" und in den Befehlen unter "Mit dem Stift schreiben ein/aus". Am Telefon gibt es das Schreibfeld nicht.

Im Schreibfeld schreibst du nur mit dem Stift. Hand und Finger dürfen aufliegen, sie schreiben nie. Die Bildschirmtastatur bleibt zu, und der Cursor im Text bleibt sichtbar. Wenn du ihn an eine andere Stelle setzen willst, tippst du mit dem Finger in den Text.

## Vom Stift in den Text
<!-- deckt: -->

1. Schreib im Feld.
2. Hör kurz auf zu schreiben. Dann erscheint der erkannte Text an der Stelle deiner Striche. Wörter, bei denen MarkdownCraft unsicher ist, sind farbig hinterlegt.
3. Schreib einfach weiter. Dann wandert der erkannte Text in die Seite, mit Leerzeichen und Satzzeichen an der richtigen Stelle.

Hast du ein Wort am Ende einer Zeile im Schreibfeld getrennt, etwa "Schreib-" und in der nächsten Zeile "feld", setzt MarkdownCraft es wieder zusammen, auch wenn du dazwischen eine Pause gemacht hast. Steht der Strich mitten in der Zeile wie in "Deutsch-französische", hast du das Wort davor getippt oder danach "Übernehmen" gedrückt, bleibt er stehen. Ein Bindestrich wie in "E-Mail" bleibt immer stehen.

Mit "Übernehmen" bringst du alles sofort in den Text. Mit "Neuer Absatz" beginnst du danach einen neuen Absatz.

## Korrigieren
<!-- deckt: -->

Im Schreibfeld korrigierst du mit dem Stift:

- Wenn ein Wort falsch erkannt ist, tippst du es an, mit dem Stift oder dem Finger, und wählst eine andere Lesart. Du kannst auch einfach neu über das Wort schreiben.
- Um ein Wort zu löschen, kritzelst du es durch.
- Um mehrere Wörter auszuwählen, kreist du sie ein. Dann kannst du sie löschen.
- Ein senkrechter Strich durch ein Wort trennt es in zwei Wörter. Ein senkrechter Strich in die Lücke zwischen zwei Wörtern verbindet sie.

Mit Rückgängig im Feld nimmst du Striche und Korrekturen zurück. Was schon im Text steht, nimmst du mit dem normalen Rückgängig des Textes zurück, jede Übernahme ist dabei ein Schritt.

## Was mit dem Geschriebenen passiert
<!-- deckt: -->

- Wenn kein Netz da ist, bleibt das Geschriebene im Feld stehen. MarkdownCraft wandelt es um, sobald der Dienst wieder erreichbar ist.
- MarkdownCraft sichert, was im Feld steht, im Browser beziehungsweise in der App. Es ist also auch nach dem Neuladen und nach einem Wechsel der Seite noch da. Wenn du die Seite wieder öffnest, steht es wieder im Feld und kommt erst in den Text, wenn du weiterschreibst oder übernimmst.
- Wenn die Seite in der Zwischenzeit anderswo geändert wurde, wartet das Geschriebene ebenfalls im Feld. Setz dann den Cursor und übernimm.
- Die Umwandlung läuft über den Sync-Dienst im Heimnetz. Nach der Umwandlung speichert MarkdownCraft die Striche nirgends.

## Pause und Erkenner
<!-- deckt: -->

Die Werkzeuge stehen oben am Feld. Mit dem Pfeil klappst du sie ein, dann bleiben nur Übernehmen und Schließen stehen.

Unter "Pause und Erkenner" stellst du ein, wie lange MarkdownCraft nach dem Schreiben wartet. Der Standard ist 1,5 Sekunden. Außerdem wählst du dort, wer deine Schrift liest:

- "Gründlich (beide)" nimmt beide Erkenner und bietet dir mehrere Lesarten zur Auswahl.
- "Schnell (System)" nimmt nur die Erkennung, die die Striche auswertet.
- "Nur Bildmodell" nimmt nur den Erkenner, der das Bild der Schrift liest.
