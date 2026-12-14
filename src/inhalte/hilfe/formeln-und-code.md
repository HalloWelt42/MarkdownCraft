---
title: Formeln und Code
icon: 📐
reihenfolge: 5
kapitel: schreiben
---
Formeln schreibst du in LaTeX, und MarkdownCraft zeigt sie als fertige Formel. Wenn du LaTeX nicht kennst, baust du die Formel in der Formel-Werkstatt aus Bausteinen zusammen. Quelltext steht in Codeblöcken, mit Farben passend zur Sprache.

## Formel im Text

<!-- deckt: slash:formel-text, format:Formel im Text -->

Eine Formel im Text steht mitten im Satz, etwa eine Größe oder eine kurze Gleichung.

Tippe `$`, dann die Formel und dann noch ein `$`. Sobald das zweite Dollarzeichen steht, wird daraus die Formel. Du kannst auch `/formel` tippen oder die Formel über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen" wählen. Wenn der Text schon dasteht, markierst du ihn und wählst im Menü über der Auswahl unter "Mehr" den Eintrag "Formel".

```beispiel
Ein Kreis mit Radius $r$ hat die Fläche $A = \pi r^2$ und den Umfang $U = 2 \pi r$.
```

- Direkt nach dem ersten `$` und direkt vor dem zweiten `$` darf kein Leerzeichen stehen, und nach dem zweiten keine Ziffer. Deshalb bleiben Preise wie 5 $ und 10 $ einfach Text.
- Mit `\$` schreibst du immer ein Dollarzeichen.
- "Formel" im Menü geht nur, wenn die Auswahl in einer Zeile liegt.

## Formel bearbeiten

<!-- deckt: slash:formel-text, slash:formel-block -->

Klick oder tippe auf eine Formel. Dann öffnet sich ein kleines Feld mit dem LaTeX, und darüber siehst du beim Tippen die Vorschau. Wenn eine Formel ausgewählt ist, öffnet auch Enter das Feld. Mit einem Doppelklick oder mit "In der Formel-Werkstatt bearbeiten" im kleinen Feld öffnest du die große Werkstatt.

Um eine Formel zu verschieben, greifst du sie mit der Maus und ziehst sie an eine andere Stelle. Mit dem Finger drückst du lange auf die Formel und ziehst dann weiter. Ein offenes Feld geht dabei zu und behält, was du getippt hast.

- Mit Enter oder Esc schließt du das Feld. In einem Formelblock beginnst du mit `Shift+Enter` eine neue Zeile.
- Das LaTeX steht in Farben da. Wenn du `\` tippst, schlägt MarkdownCraft passende Befehle vor, etwa `\frac` für einen Bruch. Du wählst mit Enter, mit der Maus oder mit dem Finger, und der Cursor steht gleich in der ersten Klammer.
- Wenn etwas nicht stimmt, ist die Stelle rot unterstrichen, und unter dem LaTeX steht, was fehlt. Im Dokument erscheint die Formel dann rot. Dein Text bleibt dabei genau erhalten.
- Bei einem Formelblock löschst du mit dem Papierkorb im Feld die ganze Formel.
- Lädst du die Seite neu, während das Feld oder die Werkstatt offen ist, öffnet MarkdownCraft sie danach wieder mit dem, was du getippt hast. In der Formel steht es erst, wenn du fertig bist.

## Formelblock

<!-- deckt: slash:formel-block, format:Formelblock -->

Ein Formelblock ist eine Formel als eigener Absatz, groß und in der Mitte.

Tippe `$$` allein in eine Zeile und drück Enter. Du kannst auch `/formelblock` tippen oder den Formelblock über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen" wählen.

```beispiel
$$
x_{1,2} = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$
```

```beispiel
$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$
```

- In der Datei steht `$$` jeweils in einer eigenen Zeile, dazwischen das LaTeX.
- Wenn `$$x$$` mitten in einem Absatz steht, zeigt MarkdownCraft die Formel abgesetzt, schreibt sie aber genau so zurück in die Datei.

## Formel-Werkstatt

<!-- deckt: slash:formel-werkstatt -->

In der Formel-Werkstatt baust du Formeln, ohne LaTeX auswendig zu kennen. Du klickst Bausteine an und füllst die Platzhalter aus. Im Formelfeld baust du die Formel, und die Vorschau zeigt sie so, wie sie im Dokument aussieht.

Tippe `/werkstatt` oder wähl die Formel-Werkstatt über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen". Um eine vorhandene Formel in der Werkstatt zu öffnen, klickst du doppelt auf sie oder klickst im kleinen Formelfeld auf "In der Formel-Werkstatt bearbeiten".

<!-- bild: formel-werkstatt | Formel-Werkstatt mit Formelfeld, Vorschau, Themen und Bausteinen -->

Mit der Vorlage "pq-Formel" entsteht mit einem Klick diese Formel:

```beispiel
$$
x_{1,2} = -\frac{p}{2} \pm \sqrt{\left(\frac{p}{2}\right)^2 - q}
$$
```

- In einem leeren Absatz entsteht ein Formelblock, sonst eine Formel im Text.
- Mit `Mod+Enter` oder "Fertig" übernimmst du die Formel. Mit Esc oder "Abbrechen" verwirfst du sie. Wenn du schon etwas geändert hast, fragt MarkdownCraft vorher nach.
- Mit "LaTeX zeigen" blendest du den LaTeX-Text ein. Gespeichert wird immer der LaTeX-Text, und beide Ansichten zeigen denselben Stand.
- Wenn das Formelfeld einen Befehl anders schreibt als vorher, erscheint "Schreibweise angepasst" mit "Rückgängig".

## Paletten und Vorlagen

<!-- deckt: slash:formel-werkstatt -->

Die Bausteine der Werkstatt sind nach Themen sortiert. Wähl ein Thema und klick auf einen Baustein, dann setzt MarkdownCraft ihn am Cursor ein.

- Diese Themen gibt es: Grundrechnung, Brüche und Wurzeln, Hoch und Tief, Griechisch, Relationen, Mengen und Logik, Analysis, Matrizen, Pfeile und Vorlagen.
- Vorlagen sind ganze Formeln zum Anpassen, etwa pq-Formel, Mitternachtsformel, binomische Formeln, Satz des Pythagoras, Fallunterscheidung oder Gleichungssystem.
- Im LaTeX-Text springst du mit Tab zum nächsten Platzhalter eines Bausteins und mit `Shift+Tab` zurück.
- Wenn du mit der Maus über einen Baustein fährst, siehst du seinen Namen, sein LaTeX und sein Kürzel.

## Bausteine suchen

<!-- deckt: slash:formel-werkstatt -->

Statt im Thema zu suchen, kannst du einen Baustein über seinen Namen finden. Tippe in der Werkstatt ins Suchfeld, etwa "Wurzel", "Summe" oder "ungleich".

- Die Suche versteht Deutsch und Englisch, also auch "sqrt" oder "sum".
- Mit Enter setzt du den ersten Treffer ein. Mit Esc leerst du die Suche.

## Zuletzt und Favoriten

<!-- deckt: slash:formel-werkstatt -->

Bausteine, die du oft brauchst, findest du in den Reihen "Zuletzt" und "Favoriten". Mit einem Rechtsklick legst du einen Baustein zu den Favoriten oder nimmst ihn wieder heraus. Auf dem Tablet drückst du lange auf den Baustein.

- "Zuletzt" zeigt die zwölf Bausteine, die du zuletzt genutzt hast.
<!-- ausgabe: pro -->
- Zuletzt und Favoriten merkt sich MarkdownCraft in diesem Browser beziehungsweise in der App. In einem privaten Fenster gelten sie nur, solange es offen ist.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Zuletzt und Favoriten merkt sich MarkdownCraft in diesem Browser. In einem privaten Fenster gelten sie nur, solange es offen ist.
<!-- /ausgabe -->

## Kürzel in der Formel-Werkstatt

<!-- deckt: slash:formel-werkstatt -->

Kurze Buchstabenfolgen werden beim Tippen zu fertigen Bausteinen. Im Formelfeld tippst du das Kürzel einfach. Im LaTeX-Text tippst du das Kürzel und drückst dann Tab.

| Kürzel | wird zu |
|---|---|
| `ff` | Bruch |
| `sq` | Wurzel |
| `sr`, `cb` | hoch zwei, hoch drei |
| `sum`, `int`, `lim` | Summe, Integral mit Grenzen, Grenzwert |
| `NN`, `ZZ`, `QQ`, `RR`, `CC` | Zahlenbereiche |
| `neq`, `leq`, `geq`, `approx` | ungleich, kleiner gleich, größer gleich, ungefähr |
| `mat`, `case`, `ali` | Matrix, Fallunterscheidung, Gleichungen untereinander |

- Im Formelfeld werden `=>` und `<=>` zu Folgepfeil und Äquivalenz. Im LaTeX-Text gehen mit Tab nur Kürzel aus Buchstaben.
- Im LaTeX-Text bleibt hinter einem Backslash alles, wie es ist. `\int` ist also ein Befehl und kein Kürzel.

## Formel-Werkstatt auf dem Tablet

<!-- deckt: slash:formel-werkstatt -->

Auf dem Tablet und in schmalen Fenstern füllt die Werkstatt den ganzen Bildschirm. Wenn du mit dem Finger arbeitest, erscheint dazu von selbst eine eigene Tastatur.

<!-- bild: formel-werkstatt-tablet | Formel-Werkstatt auf dem Tablet mit eigener Tastatur und den Ebenen 123, abc, Griechisch, Relationen, Analysis, Vorlagen -->

- Die Tastatur hat die Ebenen 123, abc, αβγ, ≤ ∈, ∑ ∫ und Vorlagen.
- Mit eigenen Tasten bewegst du den Cursor nach links und rechts, springst zum nächsten Platzhalter und löschst.
- Wenn du lange auf einen Baustein drückst, wird er zum Favoriten.

<!-- ausgabe: pro -->
## Formeln mit dem Stift

<!-- deckt: slash:formel-werkstatt -->

Mit dem Stift schreibst du Ziffern und Zeichen direkt in die Formel. Den Aufbau gibt die Werkstatt vor, also Bruch, Wurzel, Hoch und Tief mit ihren Platzhaltern, und du füllst die Platzhalter mit der Hand aus. Am Rechner schreibst du mit der Maus oder einem Grafiktablett.

Tipp in der Werkstatt oben auf den Stift, dann erscheint unter dem Formelfeld eine Schreibfläche. Wähl im Formelfeld einen Platzhalter und schreib auf die Fläche. Sobald du kurz absetzt oder eine andere Stelle wählst, setzt MarkdownCraft das Geschriebene dort ein, und die Fläche ist wieder frei.

- Über der Fläche wählst du, was du schreibst: "Ziffern" für 0 bis 9 oder "Formelzeichen" auch für Buchstaben, griechische Buchstaben, Rechenzeichen und Klammern. Die Wahl und ob der Stift an ist, merkt sich MarkdownCraft.
- Wenn MarkdownCraft unsicher gelesen hat, stehen daneben andere Lesarten. Tipp eine an, dann tauscht MarkdownCraft sie aus.
- Wenn nichts erkannt wurde oder der Sync-Dienst nicht antwortet, bleiben die Striche stehen. Schreib dazu, lösch sie mit "Striche löschen" oder wandle sie mit "Jetzt umwandeln" noch einmal um.
- Wenn du die Formel zwischendurch im LaTeX änderst und das Formelfeld sie gerade nicht ganz versteht, etwa mitten in einem Befehl, bleibt die Fläche mit ihren Strichen stehen und sagt, warum sie gerade nichts einsetzt. Versteht das Formelfeld die Formel wieder, wählst du die Stelle und tippst auf "Jetzt umwandeln".
- "Fertig" setzt erst noch ein, was auf der Fläche steht. Stehen dann noch Striche da, bleibt die Werkstatt offen.
- Der Stift braucht den Sync-Dienst im Heimnetz. Ohne ihn ist der Knopf gesperrt, und ein Tipp darauf sagt dir, warum. Auf dem Telefon gibt es den Stift nicht.
<!-- /ausgabe -->

## Codeblock

<!-- deckt: slash:code, format:Codeblock, befehl:bearbeiten.codeblockAuswaehlen -->

Ein Codeblock zeigt Quelltext in fester Schrift und mit Farben passend zur Sprache. Alles darin bleibt Zeichen für Zeichen so, wie du es schreibst.

Tippe am Anfang einer Zeile ```` ``` ````, gleich dahinter die Sprache und dann ein Leerzeichen oder Enter, etwa ```` ```python ````. Du kannst auch `/code` tippen oder den Codeblock über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen" wählen.

````beispiel
```python
def gruss(name):
    return f"Hallo {name}!"

print(gruss("Welt"))
```
````

````beispiel
```js
function gruessen(name) {
  return `Hallo, ${name}!`;
}
```
````

- Mit Tab rückst du um zwei Leerzeichen ein.
- Mit `Mod+Alt+P` wählst du im Code den ganzen Codeblock aus. Danach kommst du mit Tab zu den Tasten oben rechts, etwa Sprache und Kopieren, auch wenn der Codeblock in einer Liste steht. Mit `Shift+Tab` zurück in den Text oder mit Esc stehst du wieder an derselben Stelle im Code.
- In der Datei steht der Code zwischen drei Backticks, mit der Sprache als erstem Wort. Weitere Angaben in dieser Zeile bleiben erhalten.

## Sprache des Codeblocks

<!-- deckt: format:Codeblock -->

Die Sprache bestimmt die Farben. Wenn keine Sprache feststeht, rät MarkdownCraft sie.

Fahr mit der Maus über den Codeblock oder tippe hinein. Dann klickst du oben rechts auf die Taste mit der Sprache und suchst die Sprache in der Liste.

- Mit "Automatisch" rät MarkdownCraft die Sprache. Mit "Nur Text" bleibt der Code ohne Farben.
- Mit "Diagramm aus Text" und "SVG-Grafik" wird aus dem Block gleich ein Diagramm beziehungsweise eine Grafik.
- Übliche Kurzformen in der Datei wie `js`, `py` oder `sh` erkennt MarkdownCraft und zeigt den vollen Namen.

## Kopieren und Zeilenumbruch

<!-- deckt: format:Codeblock -->

Fahr mit der Maus über den Codeblock oder tippe hinein. Oben rechts kopierst du mit "Kopieren" den ganzen Code. Lange Zeilen brechen normalerweise um. Mit "Zeilenumbruch" schaltest du den Umbruch für diesen Block aus, dann rollst du lange Zeilen seitlich.

- "Kopieren" geht auch in der Ansicht Lesen. "Zeilenumbruch" gibt es nur beim Bearbeiten.
- Ohne Umbruch steht `wrap=off` in der Datei hinter der Sprache, etwa ```` ```js wrap=off ````. So gilt die Einstellung auch beim Lesen.

<!-- ausgabe: pro -->
## Code ausführen

<!-- deckt: format:Codeblock -->

Du kannst Code direkt in der Seite laufen lassen und die Ausgabe darunter sehen. Dafür brauchst du eine eingerichtete Anbindung zum Ausführen von Code. Ohne sie gibt es die Taste nicht. Ob die Anbindung bereit ist, siehst du an der Lampe in den Einstellungen im Tab "Anbindungen".

Drück im Codeblock `Mod+Enter`. Oder fahr mit der Maus über den Block und klick oben rechts auf "Ausführen" (das Dreieck).

<!-- bild: code-ausfuehren | Codeblock mit Knopf Ausführen und Ausgabe darunter -->

- Welche Sprachen laufen, legt der eingerichtete Dienst fest. Bei anderen Sprachen und bei "Automatisch" erscheint die Taste nicht, denn der Block braucht eine feste Sprache.
- Während der Code läuft, brichst du mit "Abbrechen" ab. Bei einem Fehler mit Zeilennummer springst du mit einem Klick zur Zeile.
- Die Ausgabe steht in einem eigenen Fenster wie in einer Konsole. Ist sie länger, rollt das Fenster innen, und das Ende bleibt im Blick. Am unteren Rand ziehst du es größer.
- Was dein Code ausgibt, etwa mit `print()`, kopierst du mit "Ausgabe kopieren". "Ausgabe als Block darunter einfügen" setzt sie als Textblock unter den Code, dann steht sie auch in der Datei.
- Mit dem Pfeil klappst du die Ausgabe ein. Dann bleibt nur die Kopfzeile mit der Zahl der Zeilen stehen.
- Sonst siehst du die Ausgabe nur in der Seite, gespeichert wird sie nicht. Mit "Ausgabe schließen" blendest du sie aus.
- Wenn der Code zu lange läuft oder zu viel ausgibt, bricht MarkdownCraft ab und sagt dir das.
<!-- /ausgabe -->
