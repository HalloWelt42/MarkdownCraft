---
title: Hefte
icon: 📓
reihenfolge: 2
kapitel: handschrift
---
Ein Heft hat Seiten in einem festen Format wie ein Heft aus Papier, A5, A4 oder Quadrat. Du blätterst von Seite zu Seite, fügst Seiten ein und stellst sie um.

## Heft anlegen
<!-- deckt: -->

1. Öffne den Bereich Handschrift, siehe [[Blätter und Stapel#bereich-handschrift-öffnen|Bereich Handschrift öffnen]].
2. Tippe auf den Pfeil neben "Neu" und dann auf "Heft".
3. Gib dem Heft einen Namen und wähl das Format A5, A4 oder Quadrat, hoch oder quer und das Papier.
4. Tippe auf "Anlegen".

Danach bist du gleich auf der ersten Seite. In der Übersicht siehst du das Heft mit seinem Deckblatt und der Zahl der Seiten. Tippe darauf, dann kommst du zur ersten Seite.

<!-- ausgabe: pro -->
Auch ohne Netz kannst du in Cloud und NAS ein Heft anlegen. MarkdownCraft merkt es vor, siehe [[Ohne Netz#vorgemerkte-umbauten|Vorgemerkte Umbauten]].
<!-- /ausgabe -->

## Auf einer Seite schreiben
<!-- deckt: -->

Du schreibst auf einer Seite wie auf jeder Handschrift-Notiz, siehe [[Handschrift#mit-dem-stift-schreiben|Mit dem Stift schreiben]]. Die Schrift ist so groß wie auf einem losen Blatt. Auf einem kleinen Tablet passt A5 hochkant genau in die Breite.

- Ist die Seite breiter als der Bildschirm, etwa A4 auf einem kleinen Tablet, siehst du sie beim Öffnen in voller Breite. Mit zwei Fingern zoomst du größer.
- Das Papier änderst du für jede Seite einzeln, oben mit "Papier". Neue Seiten bekommen das Papier, das du beim Anlegen gewählt hast.

## Blättern
<!-- deckt: -->

Du blätterst wie auf jedem Blatt, mit den Pfeilen unten, mit einem Finger oder mit `Bild ab` und `Bild auf`, siehe [[Handschrift#blättern|Blättern]]. Im Heft ist jede Seite eine eigene Datei. Mit "+" auf der letzten Seite hängst du eine neue an, und in der Seitenübersicht ordnest du sie um.

## Seiten ordnen
<!-- deckt: -->

Mit dem Pfeil links in der Leiste kommst du zur Seitenübersicht. Dort ziehst du die Seiten in eine andere Reihenfolge. Hinter der letzten Seite steht "Seite anfügen".

Im Menü einer Seite mit den drei Punkten findest du diese Einträge. Dieselben stehen auch im Menü einer Kachel in der Seitenübersicht.

- Mit "Seite davor einfügen" und "Seite danach einfügen" fügst du eine leere Seite ein.
- Mit "Nach vorn schieben" und "Nach hinten schieben" rückt die Seite um eine Stelle.
- Mit "Seite in den Papierkorb" löschst du die Seite. Vorher siehst du sie noch einmal und bestätigst. Die Seiten dahinter rücken dann nach vorn.

<!-- ausgabe: pro -->
Das geht auch ohne Netz. MarkdownCraft merkt es vor und sendet es, sobald die Verbindung wieder steht.
<!-- /ausgabe -->

## Heft in den Papierkorb
<!-- deckt: -->

Wisch das Heft in der Übersicht des Bereichs Handschrift zur Seite. Vorher siehst du alle Seiten und Dateien, die mit in den Papierkorb kommen, und bestätigst.

## Links auf eine Seite
<!-- deckt: -->

Einen Link auf eine Seite eines Hefts schreibst du so: `[[~handschrift/Besprechung#Seite 3]]`. Klickst du darauf, bist du auf dieser Seite. Die Nummer ist die Stelle im Heft. Wenn du Seiten umstellst, zeigt der Link auf die Seite, die danach an dieser Stelle steht.

## Heft als Datei
<!-- deckt: -->

Im Bereich ist ein Heft ein Ordner in `Handschrift/`. Darin liegen `heft.json` mit Format, Papier und Reihenfolge und eine Datei für jede Seite. Wie das genau aussieht, steht in der Beschreibung des Dateiformats (docs/FORMAT.md, Abschnitt Handschrift).
