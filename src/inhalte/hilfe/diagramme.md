---
title: Diagramme und Grafiken
icon: 📈
reihenfolge: 6
kapitel: schreiben
---
Diagramme entstehen aus ein paar Zeilen Text, Grafiken aus SVG-Code. Für alles, was du lieber von Hand zeichnest, gibt es Skizze und Zeichnung.

## Diagramm aus Text

<!-- deckt: slash:diagramm, format:Diagramm aus Text -->

Mit einem Diagramm aus Text zeichnest du Abläufe, Sequenzen, Zeitpläne und mehr. Du schreibst nur Text. Wenn du eine Zeile änderst, ändert sich das Bild mit.

Tippe am Anfang einer Zeile ```` ```mermaid ```` und dann ein Leerzeichen oder Enter. Du kannst auch `/diagramm` tippen, das Diagramm über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen" wählen oder in einem Codeblock die Sprache "Diagramm aus Text" einstellen.

````beispiel
```mermaid
flowchart LR
    A[Idee] --> B{Aufschreiben?}
    B -->|ja| C[MarkdownCraft]
    B -->|nein| D[Vergessen]
```
````

- Klick oder tippe auf das Diagramm, dann öffnet sich daneben der Text, mit Zeilennummern und in Farben. Wenn das Diagramm ausgewählt ist, geht das auch mit Enter. Die Vorschau zeichnet MarkdownCraft neu, sobald du kurz mit dem Tippen aufhörst.
- Mit "Fertig", Esc, `Mod+Enter` oder einem Klick daneben schließt du den Text. Mit Tab rückst du um zwei Leerzeichen ein.
- Lädst du die Seite neu, während der Text offen ist, steht er danach wieder offen da, auch mit dem, was du zuletzt getippt hast. Ins Diagramm kommt es erst, wenn du weitertippst oder den Text schließt.
- Beim Tippen schlägt MarkdownCraft vor, was an der Stelle passt: in der ersten Zeile die Diagrammarten, am Zeilenanfang die Wörter der Art und hinter einem Knoten die Pfeile. Du wählst mit Enter, mit der Maus oder mit dem Finger. Esc schließt erst die Vorschläge, dann den Text. Wählst du in einem leeren Diagramm eine Art, steht gleich ein kleines Beispiel da.
- Wenn im Text etwas nicht stimmt, ist die Stelle rot unterstrichen, und unter dem Text steht die Zeile. Tipp auf den Hinweis, dann springst du hin. Die Vorschau zeigt so lange den letzten Stand, der ging. Dein Text bleibt erhalten.
- Die Farben passen sich dem Farbschema an, hell wie dunkel.

## Diagrammgröße

<!-- deckt: format:Diagramm aus Text -->

Du kannst ein Diagramm größer oder kleiner anzeigen, ohne den Text zu ändern. Fahr mit der Maus über das Diagramm und klick oben rechts auf "Größer" oder "Kleiner" (die Lupen). Ohne Maus änderst du die Zahl in der Zeile `%% kt-scale: 1.5 %%` im Text.

````beispiel
```mermaid
%% kt-scale: 1.5 %%
sequenceDiagram
    Anna->>Ben: Hast du die Notizen?
    Ben-->>Anna: Stehen schon in der Seite.
```
````

- Ohne diese Zeile gilt der Standard 2. Wenn du wieder auf 2 gehst, entfernt MarkdownCraft die Zeile.
- Jeder Klick ändert die Größe um 0,25, von 0,5 bis 4.

## Diagrammstil

<!-- deckt: format:Diagramm aus Text -->

Du kannst das Aussehen ändern, etwa handgezeichnet für einen lockeren Entwurf. Fahr mit der Maus über das Diagramm, klick oben rechts auf "Stil" (die Farbpalette) und wähl einen Stil.

````beispiel
```mermaid
%%{init: {"look":"handDrawn"}}%%
flowchart TD
    A[Frühstück] --> B[Kaffee]
    B --> C[Gute Laune]
```
````

- Diese Stile gibt es: Automatisch, Handgezeichnet, Klar, Neutral, Wald und Dunkel.
- Der Stil steht als erste Zeile `%%{init: ...}%%` im Text. Mit "Automatisch" entfernt MarkdownCraft die Zeile wieder, dann richtet sich das Diagramm nach dem Farbschema.

## SVG-Grafik

<!-- deckt: slash:svg, format:SVG -->

Eine SVG-Grafik ist eine Vektorgrafik aus SVG-Code. Sie ist in jeder Größe scharf.

Tippe am Anfang einer Zeile ```` ```svg ```` und dann ein Leerzeichen oder Enter. Du kannst auch `/svg` tippen, die Grafik über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen" wählen oder in einem Codeblock die Sprache "SVG-Grafik" einstellen. Eine SVG-Datei, die du ins Fenster ziehst oder mit `Mod+V` einfügst, wird ebenfalls eine SVG-Grafik, siehe [[Bilder und Medien#dateien-einfügen-und-ablegen|Dateien einfügen und ablegen]].

````beispiel
```svg w=180
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="80" viewBox="0 0 180 80">
  <rect width="180" height="80" rx="8" fill="#0b60d8"/>
  <text x="90" y="49" font-family="sans-serif" font-size="22" fill="#fff" text-anchor="middle">MarkdownCraft</text>
</svg>
```
````

````beispiel
```svg w=200 bg=#f0ebe0
<svg xmlns="http://www.w3.org/2000/svg" width="200" height="90" viewBox="0 0 200 90">
  <circle cx="45" cy="45" r="30" fill="#0b60d8"/>
  <rect x="95" y="20" width="80" height="50" rx="6" fill="#e8590c"/>
</svg>
```
````

- Fahr mit der Maus über die Grafik, dann findest du oben rechts Kleiner, Größer, Größe, Ausrichtung, Hintergrund und Quelltext. Wenn du auf die Grafik klickst, öffnet sich ebenfalls der Quelltext.
- Unter "Größe" wählst du 25 %, 50 %, 75 % oder 100 % der Spalte oder die Originalgröße. MarkdownCraft rechnet die Stufe in Pixel um und speichert sie als `w=`, die Originalgröße nimmt `w=` heraus.
- Die Einstellungen stehen in der ersten Zeile. `w=` ist die Breite in Pixeln, `align=` die Ausrichtung (left, center oder right) und `bg=` der Hintergrund. Was dem Standard entspricht, also mittig und durchsichtig, steht nicht da.
- Als Hintergrund gibt es Transparent, Weiß, Sand, Grau, Dunkel und Schwarz.
- MarkdownCraft bereinigt den Code beim Anzeigen. Skripte darin laufen nie, und Verweise ins Internet fallen weg. Verweise in die Grafik selbst bleiben, etwa `<use href="#stern"/>` für ein Element mit `id="stern"`.
- Lädst du die Seite neu, während der Quelltext offen ist, steht er danach wieder offen da, auch mit dem, was du zuletzt getippt hast. In die Grafik kommt es erst, wenn du weitertippst oder den Quelltext schließt.
- Im Quelltext schlägt MarkdownCraft nur vor, was die Grafik auch zeigt: Elemente, die an die Stelle passen, ihre Attribute und bei festen Werten nur diese, etwa butt, round oder square bei `stroke-linecap`. Bei Farben siehst du eine kleine Farbprobe, dazu die Farben von MarkdownCraft und die, die schon in der Grafik stehen.
- Was die Grafik nicht zeigen kann, etwa ein Skript, ein unbekanntes Attribut oder ein falscher Wert, ist unterstrichen, und unter dem Code steht kurz, warum.
- Mit "Code ordnen" rückt MarkdownCraft den Code ein und schreibt lange Tags auf mehrere Zeilen. Sonst bleibt der Code genau so, wie du ihn geschrieben hast. Mit "Rückgängig" daneben oder `Mod+Z` nimmst du das Ordnen zurück.

## Skizze

<!-- deckt: slash:medien-skizze, format:Skizze -->

In einer Skizze zeichnest du frei wie auf einer Tafel, mit Stift, Formen und Text. Die Skizze wird als SVG-Datei im Ordner für Anhänge gespeichert, und jedes andere Programm zeigt sie als Bild.

Tippe `/skizze` oder wähl die Skizze über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen". Um eine Skizze später zu bearbeiten, klickst du sie an und wählst in der Leiste den Stift. Ein Doppelklick geht auch.

<!-- bild: skizze-vollbild | Skizze im Vollbild mit Werkzeugen und den Knöpfen Speichern und Schließen -->

```markdown
![Skizze](assets/skizze-1a2b3c4d.excalidraw.svg)
```

- Die Skizze öffnet im Vollbild. Mit "Speichern" schreibst du die Datei. Wenn du "Schließen" wählst und noch nicht gespeichert hast, fragt MarkdownCraft nach.
- Die ganze Zeichnung steckt in der SVG-Datei selbst. Beim nächsten Bearbeiten geht es also genau dort weiter.
- Größe, Ausrichtung und Bildunterschrift stellst du wie bei jedem Bild ein.

## Zeichnung

<!-- deckt: slash:medien-zeichnung, format:Zeichnung -->

In einer Zeichnung baust du Diagramme aus Formen und Verbindungslinien, etwa Abläufe, Organigramme oder Pläne. Auch die Zeichnung ist eine SVG-Datei im Ordner für Anhänge.

Tippe `/zeichnung` oder wähl die Zeichnung über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen". Um eine Zeichnung später zu bearbeiten, klickst du sie an und wählst in der Leiste den Stift. Ein Doppelklick geht auch.

<!-- bild: zeichnung-vollbild | Zeichnung im Vollbild mit Formen und den Knöpfen Speichern und Schließen -->

```markdown
![Zeichnung](assets/zeichnung-5e6f7a8b.drawio.svg)
```

- Die Zeichnung öffnet im Vollbild. Mit "Speichern" schreibst du die Datei. Wenn du "Schließen" wählst und noch nicht gespeichert hast, fragt MarkdownCraft nach.
- Das Diagramm steckt in der SVG-Datei selbst, du kannst es also jederzeit weiter bearbeiten.
<!-- ausgabe: pro -->
- Die Zeichnungs-Anwendung ist in MarkdownCraft eingebaut, im Browser wie in der App für den Rechner. Sie lädt nichts aus dem Internet nach und funktioniert auch ohne Netz.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Die Zeichnungs-Anwendung ist in MarkdownCraft eingebaut. Sie lädt nichts aus dem Internet nach und funktioniert auch ohne Netz.
<!-- /ausgabe -->
- Ob die Zeichnung hell oder dunkel ist, richtet sich nach dem Farbschema von MarkdownCraft.
- Wenn du eine eigene Installation der Zeichnungs-Anwendung hast, trägst du sie in den Einstellungen im Tab "Editor" unter "Zeichnungs-Anwendung" ein. Wenn das Feld leer ist, nimmt MarkdownCraft die eingebaute.
