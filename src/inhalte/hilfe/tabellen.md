---
title: Tabellen
icon: 📊
reihenfolge: 4
kapitel: schreiben
---
In Tabellen ordnest du Zahlen, Listen und Vergleiche in Zeilen und Spalten. Jede Tabelle steht als normale Markdown-Tabelle in der Datei. Was Markdown nicht kann, etwa verbundene Zellen oder Farben, merkt sich MarkdownCraft in einer unsichtbaren Notiz direkt unter der Tabelle. Andere Programme zeigen eine ganz normale Tabelle.

## Tabelle anlegen
<!-- deckt: slash:tabelle, format:Tabelle -->

1. Tippe `/Tabelle` oder wähl in der Werkzeugleiste unter "Einfügen" den Eintrag "Tabelle".
2. Fahr im Raster über die Größe, die du willst. Über dem Raster steht die Größe als Zeilen x Spalten, etwa `3 x 4`.
3. Klick oder tippe auf das Kästchen.

Am Anfang sind drei Zeilen und drei Spalten gewählt, und die erste Zeile ist die Kopfzeile. Mit der Tastatur wählst du die Größe mit den Pfeiltasten, legst die Tabelle mit Enter an oder brichst mit Esc ab.

```beispiel
| Obst | Farbe | Preis |
| :--- | :---: | ---: |
| Apfel | grün | 0,50 |
| Banane | gelb | 0,30 |
| Kirsche | rot | 3,20 |
```

- Unter dem Raster schaltest du mit "Kopfzeile" die Kopfzeile ab.
- Verbundene Zellen, Zellfarben, eine Kopfspalte oder eine Tabelle ohne Kopfzeile kann Markdown nicht. Das steht dann in der Notiz `<!-- kt:tabelle ... -->` unter der Tabelle. Du musst dich darum nicht kümmern.

## Was in eine Zelle passt

In einer Zelle steht Text, so wie in einer Markdown-Tabelle: mit Auszeichnung wie fett oder kursiv, mit Links, Formeln im Text, Bildern im Text, Emoji, Datum und Status. Mit Enter beginnst du in der Zelle eine neue Zeile.

Ein Bild in einer Zelle ist zuerst so hoch wie die Schrift. Klick darauf und wähl in der Leiste unter "Größe" 25 %, 50 %, 75 % oder 100 % der Zelle, oder zieh am Griff. Die Breite steht als `width=50` im Titel des Bildes, die Zeile der Tabelle bleibt eine Zeile. "Textgröße" nimmt die Breite wieder heraus.

Listen, Überschriften, Code, Hinweisboxen oder eine Tabelle in der Tabelle gibt es in Zellen nicht. Das "/"-Menü zeigt in einer Zelle deshalb nur, was in den Text passt. Wenn du eine Liste in eine Zelle einfügst, wird daraus Text mit Zeilen.

```beispiel
| Gericht | Zutaten | Preis |
| --- | --- | ---: |
| Suppe | Möhren<br>Ingwer | 4,50 |
| Salat | **frisch** vom Markt | 6,00 |
```

## Griffe an Zeile, Spalte und Zelle

Wenn du beim Bearbeiten mit der Maus über eine Zelle fährst, siehst du zwei Griffe: einen über der Spalte und einen links neben der Zeile, jeweils mit einem Papierkorb daneben. In der Zelle, in der der Cursor steht, ist außerdem ein kleiner Pfeil in der Ecke. Jeder Griff und der Pfeil öffnen ein eigenes Menü.

Ohne Maus, also mit der Tastatur oder dem Finger, stehen die Griffe an der Zelle, in der der Cursor steht. Mit dem Finger fehlt der Pfeil in der Ecke. Dort drückst du lange auf die Zelle, um ihr Menü zu öffnen.

<!-- bild: tabelle-griffe | Tabelle mit Spaltengriff und Zeilengriff, daneben das geöffnete Spaltenmenü -->

In den Menüs findest du:

- an der Spalte Kopfspalte (nur bei der ersten Spalte), Ausrichtung, Farbe, Spalte links beziehungsweise rechts einfügen, Nach links, Nach rechts, Sortieren A-Z, Sortieren Z-A, Leeren, Spalte löschen und Tabelle löschen
- an der Zeile Kopfzeile (nur bei der ersten Zeile), Farbe, Zeile oben beziehungsweise unten einfügen, Nach oben, Nach unten, Leeren, Zeile löschen und Tabelle löschen
- an der Zelle Zellen verbinden, Zelle teilen, Farbe, Leeren und Tabelle löschen

Solange du schreibst, blendet MarkdownCraft den Pfeil in der Ecke aus, damit er in schmalen Zellen nichts verdeckt. Sobald du die Maus oder den Cursor bewegst, ist er wieder da. Wie die Griffe mit dem Finger funktionieren, steht unter [[Tablet und Telefon#tabellen-mit-dem-finger|Tabellen mit dem Finger]].

## Zeilen und Spalten anhängen

Beim Bearbeiten steht unter und rechts neben der Tabelle eine schmale Leiste mit einem Plus. Klick auf die Leiste unter der Tabelle, dann kommt unten eine Zeile dazu. Klick auf die Leiste rechts daneben, dann kommt rechts eine Spalte dazu. Der Cursor steht danach in der neuen Zelle.

```beispiel
| Aufgabe | Wer |
| --- | --- |
| Einkaufen | Anna |
| Kochen | Ben |
```

- Neue Zeilen übernehmen die Ausrichtung ihrer Spalte, und die Tabelle bleibt eine Markdown-Tabelle.
- Bei einer neuen Spalte wird die neue Zelle in der Kopfzeile ebenfalls eine Kopfzelle.
- Wenn eine breite Tabelle seitlich rollt, siehst du die Leiste rechts erst, wenn das Ende der Tabelle zu sehen ist.

## Größe ziehen

An der Ecke unten rechts änderst du die Größe der Tabelle in einem Zug. Zieh nach außen, dann kommen Zeilen und Spalten dazu. Zieh nach innen, dann verschwinden leere Zeilen und Spalten am Ende. Während du ziehst, zeigt eine kleine Anzeige die neue Größe als Zeilen x Spalten. Mit Esc brichst du ab.

```beispiel
| Montag | Dienstag | Mittwoch |
| --- | --- | --- |
| Sport |  |  |
|  |  |  |
```

- Zeilen und Spalten mit Inhalt, mit Farbe oder mit einer verbundenen Zelle bleiben immer stehen. Weiter nach innen geht es dann nicht.
- Mit `Mod+Z` nimmst du das ganze Ziehen auf einmal zurück.

## Zeilen und Spalten einfügen und verschieben

Neue Zeilen und Spalten kannst du genau dort einfügen, wo du sie brauchst, und vorhandene verschieben.

Am Griff der Zeile findest du "Zeile oben einfügen", "Zeile unten einfügen", "Nach oben", "Nach unten" und "Zeile löschen". Am Griff der Spalte findest du "Spalte links einfügen", "Spalte rechts einfügen", "Nach links", "Nach rechts" und "Spalte löschen".

```beispiel
| Schritt | Wer |
| --- | --- |
| Planen | Anna |
| Bauen | Ben |
| Prüfen | Anna |
```

- "Leeren" löscht nur den Inhalt der Zeile oder Spalte, die Zellen bleiben stehen.
- Die Kopfzeile bleibt immer oben und die Kopfspalte immer links. Dort kannst du nichts verschieben.

## Verschieben per Ziehen

Du kannst Zeilen und Spalten auch am Griff an eine andere Stelle ziehen. Eine blasse Kopie folgt dem Zeiger, und eine Linie zeigt, wo die Zeile beziehungsweise Spalte landet. Am Rand rollen Tabelle und Seite mit.

Zieh den Griff der Zeile oder Spalte an die neue Stelle und lass ihn an der Linie los. Mit dem Finger hältst du den Griff kurz gedrückt und ziehst dann. Mit Esc brichst du ab.

```beispiel
| Rang | Stadt |
| --- | --- |
| 1 | Bremen |
| 2 | Hamburg |
| 3 | Kiel |
```

- Wenn du klickst oder tippst, ohne zu ziehen, öffnet sich wie gewohnt das Menü.
- Wo eine Zeile nicht hin darf, etwa über die Kopfzeile, erscheint keine Linie. Kopfzeile und Kopfspalte selbst bleiben an ihrem Platz.
- Bei verbundenen Zellen geht nur, was die Verbindung nicht zerreißt.

## Schnell löschen

Mit dem Papierkorb neben dem Griff der Zeile beziehungsweise Spalte löschst du die Zeile oder Spalte sofort, ohne das Menü zu öffnen. Wenn du mit der Maus über den Papierkorb fährst, wird rot hinterlegt, was wegfällt. Mit `Mod+Z` holst du die Zeile oder Spalte zurück.

```beispiel
| Einkauf | Menge |
| --- | --- |
| Milch | 1 |
| Brot | 2 |
| Äpfel | 6 |
```

- Bei der Kopfzeile fragt MarkdownCraft erst nach. Die Zeile darunter wird dann zur Kopfzeile, so bleibt die Tabelle eine Markdown-Tabelle. Bei der Kopfspalte gilt dasselbe mit der Spalte rechts daneben.
- Die letzte Zeile und die letzte Spalte kannst du nicht löschen. Dort fehlen der Papierkorb und "Zeile löschen" beziehungsweise "Spalte löschen". Die ganze Tabelle löschst du mit "Tabelle löschen" im Menü.

## Kopfzeile und Kopfspalte

Kopfzellen sind fett und hinterlegt. Meistens ist die erste Zeile die Kopfzeile, aber auch die erste Spalte kann eine Kopfspalte sein.

Am Griff der ersten Zeile schaltest du mit "Kopfzeile" die Kopfzeile ein und aus. Am Griff der ersten Spalte geht dasselbe mit "Kopfspalte".

```beispiel
|      | Montag | Dienstag |
| ---- | ------ | -------- |
| Früh | Sport  | Frei     |
| Spät | Kino   | Lesen    |

<!-- kt:tabelle {"kopfspalte":true} -->
```

## Ausrichtung in Spalten

Jede Spalte kann links, in der Mitte oder rechts stehen. Zahlen lesen sich rechtsbündig am besten. Wähl am Griff der Spalte unter "Ausrichtung" Links, Mitte oder Rechts.

```beispiel
| Links | Mitte | Rechts |
| :--- | :---: | ---: |
| a | b | 1,00 |
| aa | bb | 10,00 |
```

In der Datei steht die Ausrichtung in der Trennzeile unter dem Kopf: `:---` für links, `:---:` für die Mitte und `---:` für rechts.

## Zellfarbe

Du kannst einzelne Zellen, ganze Zeilen oder ganze Spalten einfärben. Es gibt Grau, Braun, Orange, Gelb, Grün, Blau, Lila, Pink und Rot.

Wähl am Griff der Zeile oder Spalte oder am Pfeil in der Ecke der Zelle den Eintrag "Farbe". Mit dem Finger drückst du lange auf die Zelle und wählst dann "Farbe". Mit "Ohne" nimmst du die Farbe wieder weg.

```beispiel
| Aufgabe  | Stand  |
| -------- | ------ |
| Angebot  | fertig |
| Rechnung | offen  |

<!-- kt:tabelle {"farben":[[],[null,"gruen"],[null,"gelb"]]} -->
```

Wenn du mehrere Zellen markierst, färbst du über den Pfeil in der Ecke alle markierten auf einmal.

## Zellen verbinden und teilen

Du kannst mehrere Zellen zu einer großen Zelle verbinden, etwa für eine Überschrift über zwei Spalten. Mit "Zelle teilen" werden daraus wieder einzelne Zellen.

1. Markier die Zellen. Mit der Maus ziehst du dafür mit gedrückter Taste über die Zellen. Mit dem Finger nimmst du "Zellen auswählen", siehe [[#zellen-auswählen-mit-dem-finger|Zellen auswählen mit dem Finger]].
2. Wähl am Pfeil in der Ecke "Zellen verbinden".

Der Text aller markierten Zellen kommt in die verbundene Zelle, jeweils in eine eigene Zeile. In der Datei steht die verbundene Zelle an ihrem ersten Platz, die übrigen Plätze bleiben leer.

Um eine verbundene Zelle wieder zu teilen, wählst du in ihr am Pfeil in der Ecke "Zelle teilen".

```beispiel
| Wochenende |         |
| ---------- | ------- |
| Samstag    | Sonntag |

<!-- kt:tabelle {"verbunden":[[0,0,1,2]]} -->
```

Solange die Tabelle verbundene Zellen hat, kannst du sie nicht sortieren.

## Zellen auswählen mit dem Finger

Mit dem Finger kannst du nicht über Zellen ziehen. Dafür gibt es im Menü der Zelle "Zellen auswählen".

1. Halte den Finger auf einer Zelle, bis das Menü aufgeht.
2. Tippe auf "Zellen auswählen".
3. Tippe auf die Zelle in der gegenüberliegenden Ecke. Die Auswahl wird dann zum Rechteck bis dorthin.

Unten erscheint eine Leiste mit der Zahl der gewählten Zellen und den Tasten Zellen verbinden, Farbe, Ausrichten und Leeren. Mit "Fertig" beendest du die Auswahl, dann steht der Cursor in der ersten Zelle.

- Markdown kennt die Ausrichtung nur für ganze Spalten. "Ausrichten" gilt deshalb für alle Spalten der Auswahl.
- Während der Auswahl bleibt die Bildschirmtastatur zu, und Tippen setzt keinen Cursor.
- Auch während der Auswahl öffnest du mit langem Drücken das Menü der Zelle. Es gilt dann für alle gewählten Zellen.

## Sortieren

Du kannst die Zeilen nach einer Spalte sortieren, alphabetisch oder nach Zahlen. Die Kopfzeile bleibt dabei oben.

Beim Bearbeiten wählst du am Griff der Spalte "Sortieren A-Z" oder "Sortieren Z-A". Beim Lesen klickst du einfach auf die Kopfzelle der Spalte.

```beispiel
| Stadt | Einwohner |
| --- | ---: |
| Hamburg | 1900000 |
| Bremen | 570000 |
| München | 1500000 |
```

- Beim Bearbeiten ändert Sortieren die Reihenfolge in der Datei.
- Beim Lesen sortiert ein Klick nur die Anzeige. Der erste Klick sortiert aufsteigend, der zweite absteigend, der dritte zeigt wieder die Reihenfolge aus der Datei.
- Zahlen werden nach ihrer Größe sortiert, leere Zellen kommen immer ans Ende.
- Mit verbundenen Zellen geht Sortieren nicht. Beim Lesen braucht die Tabelle außerdem eine Kopfzeile, sonst gibt es nichts zum Anklicken.

## Stehende Kopfzeile

Bei langen Tabellen bleibt die Kopfzeile beim Rollen oben stehen. So weißt du immer, welche Spalte was ist. Das passiert von selbst, sobald die erste Zeile eine Kopfzeile ist und die Tabelle über den oberen Rand hinausragt.

## Mit Tab durch die Zellen

Mit Tab springst du zur nächsten Zelle, mit `Shift+Tab` zur vorigen. Die Griffe wandern mit. In der letzten Zelle legt Tab eine neue Zeile an.

## Alles in der Zelle markieren

In einer Zelle markiert `Mod+A` zuerst nur den Inhalt der Zelle. Wenn du noch einmal drückst, markierst du die ganze Seite.

```beispiel
| Zitat | Quelle |
| --- | --- |
| Ordnung ist das halbe Leben | Sprichwort |
```

In einer leeren Zelle gibt es nichts zu markieren. Dort markiert `Mod+A` gleich die ganze Seite.

## Spaltenbreite

Zieh mit der Maus an der Linie zwischen zwei Spalten, dann wird die Spalte breiter oder schmaler. Die Breite gilt nur für die Anzeige und steht nicht in der Datei.
