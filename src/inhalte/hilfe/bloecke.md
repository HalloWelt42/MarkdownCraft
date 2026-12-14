---
title: Blöcke
icon: 🧱
reihenfolge: 3
kapitel: schreiben
---
Mit Blöcken gliederst du eine Seite. Dazu gehören Überschriften, Zitate, farbige Hinweise, Inhalt zum Aufklappen, Spalten und Verzeichnisse, die MarkdownCraft von selbst aktuell hält.

## Überschriften
<!-- deckt: slash:ueberschrift-1, slash:ueberschrift-2, slash:ueberschrift-3, format:Überschriften, format:Anker -->

Überschriften gliedern die Seite. Sie erscheinen in der Gliederung und im Inhaltsverzeichnis, und auf jede Überschrift kannst du verlinken.

Tippe am Anfang einer Zeile `# ` für die größte Überschrift, `## ` für die nächste und so weiter bis `###### `. Du kannst auch `/Überschrift 1` bis `/Überschrift 3` tippen, im Menü "Umwandeln in" eine Überschrift wählen oder `Mod+Alt+1` bis `Mod+Alt+3` drücken.

```beispiel
# Große Überschrift

## Mittlere Überschrift

### Kleine Überschrift

#### Noch kleiner
```

- Es gibt sechs Ebenen. Im Slash-Menü und im Menü findest du die ersten drei, die reichen fast immer. Für Ebene 4 bis 6 tippst du `####`, `#####` oder `######` und ein Leerzeichen.
- Jede Überschrift bekommt einen Anker für Links. MarkdownCraft bildet ihn aus dem Text: Alles wird klein geschrieben, Leerzeichen werden zu `-`, Satzzeichen fallen weg, und Umlaute bleiben. Aus "Mein Plan für 2027" wird `#mein-plan-für-2027`.
- Wenn du dasselbe Kürzel noch einmal drückst, wird wieder ein Absatz daraus.

## Abschnitte einklappen
<!-- deckt: befehl:ansicht.alleAufklappen, befehl:ansicht.alleZuklappen -->

Lange Seiten werden übersichtlicher, wenn du Abschnitte einklappst. Ein Abschnitt reicht von seiner Überschrift bis zur nächsten Überschrift derselben oder einer höheren Ebene. Das geht auch mit Überschriften in Aufklappern, Spalten und Hinweisboxen.

Klick auf den Pfeil links vor der Überschrift. Mit der Maus siehst du den Pfeil, wenn du über die Überschrift fährst, mit dem Finger siehst du ihn immer. Mit der Tastatur kommst du mit Tab aus dem Text zum Pfeil des innersten Abschnitts oder Aufklappers, in dem der Cursor steht, und klappst mit Enter oder der Leertaste. Andere Pfeile der Seite überspringt Tab. `Mod+Z` wirkt am Pfeil wie im Text, und mit `Shift+Tab` bist du wieder im Text. Im Seitenmenü klappst du mit "Alle aufklappen" beziehungsweise "Alle zuklappen" alles auf einmal auf oder zu. In den Befehlen heißen die beiden "Alle Abschnitte und Aufklapper aufklappen" und "Alle Abschnitte und Aufklapper zuklappen".

<!-- bild: abschnitt-eingeklappt | Überschrift mit Klapp-Pfeil, Abschnitt eingeklappt -->

```beispiel
## Reise

### Anreise

Mit der Bahn bis zum Hauptbahnhof.

### Unterkunft

Zimmer mit Blick auf den See.

## Kosten

Wenn du "Reise" einklappst, steht dieser Abschnitt direkt darunter.
```

<!-- ausgabe: pro -->
- Einklappen ändert die Datei nicht. MarkdownCraft merkt sich in diesem Browser beziehungsweise in der App für jede Seite und jede einzeln geöffnete Datei, was eingeklappt ist. Nach dem Neuladen ist alles noch so, auch nach "Speichern unter" und "In Ordner öffnen".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Einklappen ändert die Datei nicht. MarkdownCraft merkt sich in diesem Browser für jede Seite und jede einzeln geöffnete Datei, was eingeklappt ist. Nach dem Neuladen ist alles noch so, auch nach "Speichern unter" und "In Ordner öffnen".
<!-- /ausgabe -->
- "Alle aufklappen" und "Alle zuklappen" gelten für Überschriften und Aufklapper zusammen. Im Menü steht nur, was gerade etwas ändern würde.
- Wenn du über die Gliederung, einen Link oder die Suche in einen eingeklappten Abschnitt springst, klappt er von selbst auf.
- Wenn du an einem eingeklappten Abschnitt etwas änderst, klappt er auf. Das passiert bei Enter am Ende der Überschrift, bei Entf dahinter, bei der Rücktaste am Anfang des nächsten Blocks und bei Rückgängig. So ändert sich nie etwas, das du nicht siehst.
- Wenn du eine Überschrift am Griff ziehst, kommt ihr ganzer Abschnitt mit, auch wenn er eingeklappt ist. Ziehst du mehrere markierte Blöcke und der letzte ist eine eingeklappte Überschrift, kommt auch ihr verborgener Abschnitt mit. In ihrem eigenen Abschnitt erscheint keine Linie, und wenn du dort loslässt, bleibt alles, wie es ist. Was eingeklappt war, bleibt eingeklappt. Mit `Mod+Z` nimmst du das Verschieben in einem Schritt zurück.
- "Nach oben" und "Nach unten" im Blockmenü einer Überschrift verschieben auch ihren ganzen Abschnitt. Er springt jedes Mal an der nächsten Überschrift derselben oder einer höheren Ebene vorbei und landet nie zwischen einer Überschrift und ihrem Text. Was eingeklappt war, bleibt eingeklappt, und `Mod+Z` nimmt jeden Schritt einzeln zurück.
- Mit dem Finger tippst du auf den Pfeil. Am Telefon füllt er den Rand links neben der Überschrift. Wenn du lange auf ihn drückst, geht das Menü genau dieser Überschrift auf, auch in einem Aufklapper, einer Spalte oder einer Hinweisbox. Wenn du dann weiterziehst, verschiebst du sie mit ihrem Abschnitt.
- Gedruckt und exportiert wird immer alles.

## Zitat
<!-- deckt: slash:zitat, format:Zitat -->

Mit einem Zitat setzt du fremde Worte vom übrigen Text ab.

Tippe `> ` am Anfang einer Zeile oder `/Zitat`. Du kannst auch im Menü "Umwandeln in" den Eintrag "Zitat" wählen.

```beispiel
> Wer schreibt, der bleibt.
```

Wenn du in die erste Zeile eines Zitats `[!warning]` und ein Leerzeichen tippst, wird daraus eine Hinweisbox.

## Trennlinie
<!-- deckt: slash:trennlinie, format:Trennlinie -->

Eine waagrechte Linie trennt Abschnitte sichtbar voneinander. Tippe `---` am Anfang einer Zeile oder `/Trennlinie`.

```beispiel
Oben das eine.

---

Unten das andere.
```

## Hinweisboxen
<!-- deckt: slash:hinweisbox, format:Hinweisbox -->

Mit farbigen Boxen hebst du hervor, was nicht untergehen soll. Es gibt neun Arten: Notiz, Info, Tipp, Wichtig, Erfolg, Warnung, Vorsicht, Fehler und Neutral.

Tippe `/Hinweisbox`, dann entsteht eine Info-Box. Du kannst auch am Anfang einer Zeile `:::info` und ein Leerzeichen tippen, oder eine andere Art wie `:::warning`. Oder du tippst `[!tip]` und ein Leerzeichen in die erste Zeile eines Zitats. Im Menü "Umwandeln in" heißt der Eintrag "Hinweisbox".

<!-- bild: hinweisbox-typ | Hinweisbox mit geöffnetem Menü "Typ wählen" -->

```beispiel
> [!note]
> Eine Notiz für nebenbei.

> [!info]
> Gut zu wissen.

> [!tip] Mit eigenem Titel
> Hinter die Art darf ein Titel.

> [!important]
> Bitte nicht überlesen.

> [!success]
> Hat geklappt.

> [!warning]
> Vorsicht, Stufe.

> [!caution]
> Nur mit Bedacht.

> [!error]
> Das ging schief.

> [!neutral]
> Ganz ohne Aufregung.
```

- Klick auf das Symbol oben in der Box, dann wählst du eine andere Art. Ganz unten in dieser Liste steht "Titel". Damit bekommt die Box eine eigene Überschrift.
- Mit der Tastatur kommst du mit Tab aus dem Text der Box nach dem Pfeil des Abschnitts zum Symbol und, wenn die Box einen Titel hat, zum Titel. Steht der Cursor außerhalb der Box, überspringt Tab beides. Beim Lesen lassen sich Art und Titel nicht ändern, dann hält Tab an keinem von beiden.
- In der Datei heißen die Arten englisch: note, info, tip, important, success, warning, caution, error und neutral.
- Andere Programme zeigen die Box zumindest als Zitat, es geht also nichts verloren.

## Aufklapper
<!-- deckt: slash:aufklapper, format:Aufklapper -->

In einem Aufklapper versteckst du Inhalt hinter einem Titel. Mit einem Klick auf den Pfeil klappt er auf. Darin darf alles stehen: Überschriften, Tabellen, Code, Formeln, Hinweisboxen, Spalten und weitere Aufklapper.

Tippe `/Aufklapper` oder am Anfang einer Zeile `:::details` und ein Leerzeichen. Wenn du schon Blöcke markiert hast, packst du sie mit `Mod+Shift+Enter` oder im Menü "Umwandeln in" mit "Aufklapper" in einen Aufklapper.

```beispiel
:::details Klick mich auf

Hier versteckt sich Inhalt, der nicht immer zu sehen sein muss. Auch **Formate** und Listen gehen:

- eins
- zwei

:::

:::details ### Titel als Überschrift

Dieser Aufklapper steht in der Gliederung und im Inhaltsverzeichnis, und du kannst auf ihn verlinken.

:::

:::details **Fett**, `Code` und [Links](https://beispiel.de) im Titel

| Monat | Summe |
|---|--:|
| Januar | 120 |

:::
```

- Wenn der Titel eine Überschrift sein soll, tippe `## ` am Anfang des Titels oder wähl im Titel "Umwandeln in" und "Überschrift 1" bis "Überschrift 3" (`Mod+Alt+1` bis `Mod+Alt+3`). Mit `Mod+Alt+0` wird er wieder normaler Text.
- Wenn du den Aufklapper wieder auflösen willst, drück darin `Mod+Shift+Enter`, wähl noch einmal "Umwandeln in" und "Aufklapper" oder drück die Rücktaste am Anfang des Titels. Der Titel wird dann ein Absatz beziehungsweise eine Überschrift, und der Inhalt steht danach ganz normal in der Seite.
- Mit Enter im Titel springst du in den Inhalt. Mit Enter im leeren letzten Absatz verlässt du den Aufklapper.
- Mit Tab kommst du aus dem Text zum Pfeil des innersten Aufklappers oder Abschnitts, in dem der Cursor steht, und klappst mit Enter oder der Leertaste. `Mod+Z` wirkt am Pfeil wie im Text, und mit `Shift+Tab` bist du wieder im Text.
- In der Datei steht der Aufklapper zwischen zwei Zeilen aus Doppelpunkten: oben `:::details` mit dem Titel, unten `:::`. Andere Programme zeigen Titel und Inhalt als normalen Text.
<!-- ausgabe: pro -->
- Auf- und Zuklappen ändert die Datei nicht. MarkdownCraft merkt es sich in diesem Browser beziehungsweise in der App für jede Seite. Steht hinter dem Titel `<!-- kt:offen -->`, ist der Aufklapper beim Öffnen offen.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Auf- und Zuklappen ändert die Datei nicht. MarkdownCraft merkt es sich in diesem Browser für jede Seite. Steht hinter dem Titel `<!-- kt:offen -->`, ist der Aufklapper beim Öffnen offen.
<!-- /ausgabe -->
- Wenn Suche, Gliederung oder ein Link in einen zugeklappten Aufklapper führen, klappt er von selbst auf.

## Spalten
<!-- deckt: slash:medien-spalten-2, slash:medien-spalten-3, slash:medien-spalten-4, format:Spalten -->

Mit Spalten setzt du Inhalte nebeneinander, in zwei, drei oder vier Spalten. In jede Spalte passt alles, was auch sonst auf einer Seite stehen kann.

Tippe `/2 Spalten`, `/3 Spalten` oder `/4 Spalten`. Sobald der Cursor in den Spalten steht, erscheint darüber eine Leiste. Dort änderst du die Anzahl und die Aufteilung oder löschst die Spalten mit "Spalten löschen".

<!-- bild: spalten-leiste | Spalten mit der Leiste für Anzahl und Aufteilung -->

```beispiel
::::spalten gleich

:::spalte

Links steht das eine.

:::

:::spalte

Rechts steht das andere. In der Leiste über den Spalten wählst du andere Aufteilungen.

:::

::::
```

```beispiel
::::spalten links-schmal

:::spalte

**Links schmal**

:::

:::spalte

Rechts ist doppelt so viel Platz für den eigentlichen Text.

:::

::::
```

- Diese Aufteilungen gibt es: "Gleich breit", "Links schmal", "Rechts schmal" und ab drei Spalten "Mitte breit".
- Wenn du weniger Spalten wählst, wandert der Inhalt der entfernten Spalten in die letzte Spalte. Es geht nichts verloren.
- In der Datei steht jede Spalte zwischen `:::spalte` und `:::`, alle zusammen zwischen `::::spalten` mit der Aufteilung und `::::`. Andere Programme zeigen die Spalten untereinander.

## Seitenumbruch
<!-- deckt: slash:seitenumbruch, format:Seitenumbruch -->

Mit einem Seitenumbruch beginnt beim Drucken und im PDF an dieser Stelle eine neue Seite. Tippe `/Seitenumbruch`. Am Bildschirm siehst du an der Stelle eine gestrichelte Linie mit der Aufschrift "Seitenumbruch".

```beispiel
Das hier steht noch auf der ersten Seite.

<!-- kt:seitenumbruch -->

Ab hier beginnt auf Papier eine neue Seite.
```

In der Datei steht dafür die unsichtbare Notiz `<!-- kt:seitenumbruch -->` in einer eigenen Zeile.

## Inhaltsverzeichnis
<!-- deckt: slash:inhaltsverzeichnis, format:Inhaltsverzeichnis -->

Ein Inhaltsverzeichnis listet alle Überschriften der Seite auf und ist beim Schreiben immer aktuell.

Tippe `/Inhaltsverzeichnis`. In der Datei steht dafür `[TOC]` allein in einer Zeile.

```beispiel
[TOC]

## Erster Abschnitt

## Zweiter Abschnitt
```

Klick auf einen Eintrag, dann springst du zur Überschrift. Hat die Seite noch keine Überschriften, steht dort "Noch keine Überschriften".

## Unterseiten-Liste
<!-- deckt: slash:unterseiten, format:Unterseiten-Liste -->

Diese Liste zeigt alle Unterseiten der aktuellen Seite. Wenn eine Unterseite dazukommt oder wegfällt, erneuert MarkdownCraft die Liste beim Speichern.

Tippe `/Unterseiten`. Auf der Seite [[Schreiben]] siehst du so eine Liste: Sie zeigt die Seiten dieses Kapitels.

```beispiel
<!-- kt:unterseiten -->
<!-- /kt:unterseiten -->
```

- Klick auf einen Eintrag, dann öffnet sich die Unterseite.
- Hat die Seite noch keine Unterseiten, steht dort "Noch keine Unterseiten".
- In der Datei steht für jede Unterseite ein Link wie `- [[Titel]]` zwischen den beiden Markierungen. So können auch andere Programme die Liste lesen.
