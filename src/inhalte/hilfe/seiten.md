---
title: Seiten ordnen
icon: 🗂️
reihenfolge: 30
---
Jede Seite ist eine Markdown-Datei. Seiten können Unterseiten haben, in beliebiger Tiefe. Links im Seitenbaum siehst du alle Seiten auf einen Blick und ordnest sie dort.

## Seite anlegen
<!-- deckt: befehl:datei.neueSeite -->

<!-- ausgabe: pro -->
Klick in der Seitenleiste auf das Plus neben "Seiten" und wähl "Neue Seite". Im selben Menü legst du auch eine Handschrift-Notiz, ein Bild zum Malen oder eine Scanmappe an. Du kannst auch `Mod+Alt+N` drücken, in der App für den Rechner `Mod+N`, oder in den Befehlen (`Mod+Shift+P`) "Neue Seite" wählen. In einem leeren Bereich stehen in der Seitenleiste und in der Mitte die Tasten "Erste Seite anlegen" und "Erste Handschrift-Notiz".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Klick in der Seitenleiste auf das Plus neben "Seiten" und wähl "Neue Seite". Im selben Menü legst du auch eine Handschrift-Notiz, ein Bild zum Malen oder eine Scanmappe an. Du kannst auch `Mod+Alt+N` drücken oder in den Befehlen (`Mod+Shift+P`) "Neue Seite" wählen. In einem leeren Bereich stehen in der Seitenleiste und in der Mitte die Tasten "Erste Seite anlegen" und "Erste Handschrift-Notiz".
<!-- /ausgabe -->

Die neue Seite steht auf der obersten Ebene im Seitenbaum, und der Cursor steht gleich im Titel. Tipp einfach los. Der Titel ist zugleich der Dateiname: Aus "Reiseplan" wird `Reiseplan.md`.

Unter dem Titel einer leeren Seite kannst du eine Vorlage wählen: Leer, Notiz, Aufgaben oder Besprechung.

Auch über einen Link auf eine Seite, die es noch nicht gibt, kannst du eine Seite anlegen, siehe [[Links und Begriffe#fehlende-ziele|Fehlende Ziele]].

## Unterseiten
<!-- deckt: slash:unterseiten, format:Unterseiten-Liste -->

Mit Unterseiten ordnest du deine Seiten wie Kapitel in einem Buch. Im Ordner des Bereichs liegt eine Seite mit Unterseiten als `Seite.md`, und ihre Unterseiten liegen daneben im Ordner `Seite/`.

So legst du eine Unterseite an:

- Klick im Seitenbaum auf das Plus an der Zeile der Seite und wähl "Unterseite anlegen". Eine Handschrift-Notiz legst du dort genauso an.
- Oder öffne das Menü der Zeile (drei Punkte, Rechtsklick oder mit dem Finger langes Drücken) und wähl "Unterseite anlegen". Diesen Eintrag gibt es auch im Seitenmenü.
- Oder klick ganz unten auf der Seite auf "Unterseite".

Die Seite darüber klappt dann auf, die neue Zeile ist kurz hervorgehoben, und der Cursor steht im Titel.

- Am Ende jeder Seite stehen ihre Unterseiten in einer Zeile. Wenn die Seite ihre Unterseiten schon im Text zeigt, steht dort nur die Taste "Unterseite".
- Wenn du im Seitenbaum mit der Maus über eine Ebene fährst, zeigt eine feine Linie, zu welcher Seite sie gehört.
- Mit `/Unterseiten` fügst du eine Liste aller Unterseiten in den Text ein. MarkdownCraft erneuert die Liste beim Speichern, sobald Unterseiten dazukommen oder wegfallen.

```beispiel
<!-- kt:unterseiten -->
- [[Seiten ordnen]]
- [[Links und Begriffe]]
<!-- /kt:unterseiten -->
```

## Ziehen im Seitenbaum
<!-- deckt: -->
<!-- bild: seitenbaum-ziehen | Seitenbaum beim Ziehen: Zeile "Projekte" getönt und aufgeklappt, am Zeiger das Schild Unter "Projekte" -->

Zieh eine Zeile im Seitenbaum nach oben oder unten, um die Reihenfolge zu ändern oder eine Seite woanders einzuordnen. Auf Tablet und Telefon drückst du die Zeile lange und ziehst dann. Das Menü der Zeile geht dabei wieder zu. Mit Esc brichst du ab.

- Wenn du an der oberen oder unteren Kante einer Zeile loslässt, landet die Seite davor oder dahinter. Eine Linie zeigt dir die Stelle.
- Wenn du mitten auf einer Zeile loslässt, wird die Seite zur Unterseite. Die Zeile ist dann farbig hinterlegt.
- Ein kleines Schild am Zeiger sagt dir, was passiert, etwa Unter "Projekte", Vor "Notizen" oder Nach "Notizen".
- Wenn du kurz über einer zugeklappten Seite bleibst, klappt sie auf.

Eine Seite kannst du nicht in sich selbst ziehen, dann steht auf dem Schild "Nicht in sich selbst". Wenn Links mit Pfad auf die Seite zeigen, fragt MarkdownCraft vorher nach und nennt sie dir.

Ist dir eine Seite an die falsche Stelle gerutscht, tippst du in der Meldung danach auf "Rückgängig". Dann liegt sie wieder genau dort, wo sie vorher war, unter derselben Seite und an derselben Stelle der Reihe.

## Seite als Link in den Text ziehen
<!-- deckt: -->

Zieh eine Zeile aus dem Seitenbaum in den Text, dann entsteht dort ein Link auf die Seite, etwa `[[Plan]]`. Auf Tablet und Telefon drückst du die Zeile lange und ziehst dann aus der Leiste hinaus. Wenn die Leiste über dem Text liegt, macht sie ihn dabei frei.

- Eine Linie im Text zeigt dir die Stelle, und auf dem Schild am Zeiger steht "Link auf" mit dem Titel.
- Gibt es den Titel mehrmals, steht im Link der Pfad, etwa `[[Projekte/Alpha]]`.
- Eine Notiz aus der Handschrift wird ein Link wie `[[~handschrift/Skizze]]`. Ein Heft bekommt einen Link auf das ganze Heft.
- Mit Esc brichst du ab.

## Verschieben nach
<!-- deckt: -->
<!-- bild: verschieben-dialog | Dialog "Verschieben" mit Suche, Baum, "Oberste Ebene" und Vorschau, was mitkommt -->

Ohne Ziehen geht es so:

1. Wähl im Menü der Zeile oder im Seitenmenü (drei Punkte oben rechts) "Verschieben nach ...".
2. Such das Ziel im Baum aus. Über dem Baum steht eine Suche, und ganz oben steht das Ziel "Oberste Ebene".
3. Prüf in der Vorschau, was mitkommt: Unterseiten, Anhänge und die Links in anderen Seiten, die MarkdownCraft anpasst.
4. Klick auf "Verschieben".

## Seitenbaum mit der Tastatur
<!-- deckt: -->

Im Seitenbaum geht alles auch ohne Maus. Klick einmal auf eine Zeile, dann gelten diese Tasten:

| Taste | Was passiert |
|---|---|
| Pfeil hoch, Pfeil runter | zur Zeile darüber beziehungsweise darunter |
| Pos1, Ende | zur ersten beziehungsweise letzten Zeile |
| Pfeil rechts | aufklappen beziehungsweise zur ersten Unterseite |
| Pfeil links | zuklappen beziehungsweise zur Seite darüber |
| Enter | Seite öffnen |
| `F2` | umbenennen |
| Entf | in den Papierkorb legen |
| Alt+Pfeil hoch, Alt+Pfeil runter | Seite in der Reihe nach oben beziehungsweise unten rücken |
| Tab | wird zur Unterseite der Seite darüber |
| `Shift+Tab` | rückt eine Ebene höher |
| `*` | alle Seiten derselben Ebene aufklappen |

Wenn du die ersten Buchstaben eines Titels tippst, springst du zu dieser Seite.

## Umbenennen
<!-- deckt: befehl:datei.umbenennen -->

Klick oben auf der Seite in den Titel und schreib einen neuen. Du kannst auch `F2` drücken oder im Seitenbaum im Menü der Zeile "Umbenennen" wählen. MarkdownCraft benennt die Datei und ihren Unterordner um.

Enter übernimmt den neuen Titel und bringt dich gleich in den Text, Esc holt den alten zurück. Gibt es den Namen schon, sagt MarkdownCraft es dir und lässt deinen Entwurf im Titel stehen. Du bleibst dann auf der Seite und in deiner Ansicht, bis du einen anderen Namen eingibst oder den alten zurückholst, mit Esc oder mit "Verwerfen" in der Meldung. Speichern sichert den Text der Seite trotzdem. Gibt es die Seite inzwischen nicht mehr, weil sie anderswo verschoben oder gelöscht wurde, verwirft MarkdownCraft den neuen Titel und sagt es dir. Legst du die Seite in den Papierkorb, fällt ein neuer Titel weg.

<!-- ausgabe: pro -->
Lädst du die Seite neu oder verwirft der Browser sie im Hintergrund, bevor ein neuer Titel übernommen ist, steht er danach wieder im Feld. Mit Enter übernimmst du ihn, mit Esc verwirfst du ihn. Genauso geht es mit einem Schlagwort in der Eingabe, mit den Werten der Eigenschaften und mit einer Eigenschaft, die du gerade anlegst. Auch was im Text gerade offen ist, etwa eine Formel, der Text eines Diagramms oder ein Block mit Markdown, steht danach wieder offen da, mit allem, was du getippt hast. Hat jemand den Titel oder Wert inzwischen woanders geändert, etwa auf einem anderen Gerät, lässt MarkdownCraft deinen alten Eintrag weg, damit er nichts Neueres überschreibt. Schließt du den Bereich, merkt sich MarkdownCraft nichts mehr davon.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Lädst du die Seite neu oder verwirft der Browser sie im Hintergrund, bevor ein neuer Titel übernommen ist, steht er danach wieder im Feld. Mit Enter übernimmst du ihn, mit Esc verwirfst du ihn. Genauso geht es mit einem Schlagwort in der Eingabe, mit den Werten der Eigenschaften und mit einer Eigenschaft, die du gerade anlegst. Auch was im Text gerade offen ist, etwa eine Formel, der Text eines Diagramms oder ein Block mit Markdown, steht danach wieder offen da, mit allem, was du getippt hast. Hat jemand den Titel oder Wert inzwischen woanders geändert, etwa in einem anderen Fenster, lässt MarkdownCraft deinen alten Eintrag weg, damit er nichts Neueres überschreibt. Schließt du den Bereich, merkt sich MarkdownCraft nichts mehr davon.
<!-- /ausgabe -->

Links brechen dabei nicht. Links mit Pfad passt MarkdownCraft an und zeigt dir vorher, welche es sind. Wenn Links über den alten Titel auf die Seite zeigen, legt MarkdownCraft eine Weiterleitung vom alten auf den neuen Titel an. Die Meldung danach bietet dir "Links umschreiben" an und zeigt vorher jede Stelle.

```beispiel
Wenn du die Seite "Tabellen" in "Tabellen und Raster" umbenennst, führt der Link [[Tabellen]] weiter zum neuen Titel.
```

Mehr dazu steht unter [[Links und Begriffe#weiterleitungen|Weiterleitungen]].

## Duplizieren
<!-- deckt: befehl:datei.kopie -->

Wähl im Menü der Zeile "Duplizieren" oder im Seitenmenü "Kopie anlegen". Den Befehl "Kopie anlegen" gibt es auch in den Befehlen. Dann entsteht direkt daneben eine Kopie der Seite mit allen Unterseiten. Aus `Reiseplan.md` wird `Reiseplan Kopie.md`. Wenn es den Namen schon gibt, hängt MarkdownCraft eine Zahl an.

## Papierkorb
<!-- deckt: befehl:datei.papierkorb -->
<!-- bild: papierkorb-rueckfrage | Rückfrage "In den Papierkorb legen?" mit Unterseiten, Dateien und Links, die ins Leere zeigen -->

Wenn du eine Seite nicht mehr brauchst, legst du sie in den Papierkorb. Endgültig gelöscht wird dabei nichts, du kannst die Dateien wiederherstellen.

Wähl im Menü der Zeile oder im Seitenmenü "In den Papierkorb". Du kannst auch im Seitenbaum Entf drücken oder in den Befehlen "Seite in den Papierkorb" wählen.

<!-- ausgabe: pro -->
MarkdownCraft fragt immer nach und zeigt dir vorher, was passiert: wie viele Unterseiten mitgehen, etwa "3 Unterseiten gehen mit in den Papierkorb.", alle Dateien, die betroffen sind, und alle Links, die danach ins Leere zeigen. Je nach Speicher kommen die Dateien in seinen Papierkorb oder in den Ordner `.klartext/papierkorb` des Bereichs. Die Rückfrage sagt dir, wohin. In der App für den Rechner ist es der Papierkorb des Systems.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
MarkdownCraft fragt immer nach und zeigt dir vorher, was passiert: wie viele Unterseiten mitgehen, etwa "3 Unterseiten gehen mit in den Papierkorb.", alle Dateien, die betroffen sind, und alle Links, die danach ins Leere zeigen. Je nach Speicher kommen die Dateien in seinen Papierkorb oder in den Ordner `.klartext/papierkorb` des Bereichs. Die Rückfrage sagt dir, wohin.
<!-- /ausgabe -->

## Favoriten
<!-- deckt: befehl:datei.favorit -->

Seiten, die du oft brauchst, kannst du zu den Favoriten legen. Sie stehen dann in der Seitenleiste über dem Seitenbaum.

Wähl im Menü der Zeile oder im Seitenmenü "Zu Favoriten". In den Befehlen heißt der Eintrag "Favorit ein/aus". Mit "Aus Favoriten" nimmst du die Seite wieder heraus.

## Schlagwörter
<!-- deckt: -->

Mit Schlagwörtern fasst du Seiten unabhängig vom Seitenbaum zusammen, etwa alles zu einem Projekt.

Klick unter dem Titel auf "Schlagwort hinzufügen" beziehungsweise das Plus, tipp den Namen und drück Enter oder Komma. Mit dem Kreuz am Schlagwort entfernst du es wieder. Mit der Rücktaste im leeren Feld entfernst du das letzte Schlagwort.

Beim Tippen schlägt MarkdownCraft Schlagwörter vor, die es im Bereich schon gibt, mit ihrer Anzahl. In der Datei stehen sie als `tags` im Vorspann:

```yaml
---
tags: [reise, planung]
---
```

## Eigenschaften
<!-- deckt: -->

Unter dem Titel und den Schlagwörtern stehen die Eigenschaften der Seite, etwa ein Status, ein Datum oder die Zutaten eines Rezepts. Jede Eigenschaft hat einen Namen und einen Wert.

- Klick auf "Eigenschaft hinzufügen", gib einen Namen ein, wähl die Art und trag den Wert ein. Enter fügt sie hinzu, Esc bricht ab. Wechselst du vorher die Seite oder die Ansicht, fügt MarkdownCraft sie dabei hinzu. Fehlt noch etwas, steht darunter, was, und du bleibst, wo du bist.
- Zum Ändern klickst du in den Wert. Enter übernimmt, Esc nimmt deine Eingabe zurück, Tab übernimmt und geht zum nächsten Feld.
- Passt ein Wert nicht zur Art, etwa Buchstaben in einer Zahl, bleibt er im Feld stehen. Du bleibst auf der Seite und in deiner Ansicht, bis du ihn berichtigst oder zurücknimmst, mit Esc oder mit "Verwerfen" in der Meldung.
- Ja oder Nein schaltest du mit einem Klick um. Einträge einer Liste fügst du mit dem Plus hinzu und entfernst sie am Kreuz.
- Mit dem Kreuz am Ende der Zeile entfernst du die Eigenschaft.
- Rückgängig nimmt eine Änderung an einer Eigenschaft zurück wie eine Änderung im Text.

Als Art gibt es Text, Zahl, Ja/Nein, Datum, Liste und Link. Eine Zahl darf ein Komma haben, ein Link ohne `https://` bekommt es dazu. Titel, Symbol und Schlagwörter stellst du weiter oben ein, sie stehen nicht noch einmal in der Karte. In der Ansicht Lesen siehst du die Eigenschaften nur.

Manche Werte zeigt die Karte nur, etwa eine Eigenschaft mit eigenen Feldern darunter oder Text über mehrere Zeilen. Die änderst du im Quelltext, "Im Quelltext öffnen" bringt dich hin. Ist der Vorspann kein gültiges YAML, nennt die Karte die Zeile mit dem Fehler und lässt die Datei, wie sie ist.

In der Datei stehen die Eigenschaften im Vorspann. MarkdownCraft ändert nur die Zeile der geänderten Eigenschaft, alles andere bleibt Zeichen für Zeichen, auch Kommentare und Anführungszeichen. Neue Eigenschaften kommen ans Ende:

```yaml
---
tags: [backen]
status: erprobt  # nach dem zweiten Versuch
portionen: 8
vegetarisch: true
gebacken: 2026-11-28
zutaten: [Äpfel, Mehl, Zucker]
quelle: https://beispiel.de/apfelkuchen
---
```

## Seitensymbol
<!-- deckt: -->

Vor den Titel einer Seite kannst du ein Emoji setzen. Es steht dann auch im Seitenbaum, im Pfad oben und in der Liste der Unterseiten.

- Fahr über den Titel und klick links daneben auf den Smiley "Symbol". Mit dem Finger ist er immer da.
- Such ein Emoji oder nimm eins, das du zuletzt benutzt hast.
- Zum Ändern tippst du auf das Symbol vor dem Titel, dort findest du auch "Entfernen".
- Im Seitenbaum geht es über das Menü der Zeile, "Symbol ändern". So bekommen auch Handschrift-Notizen und Hefte ein Symbol.

In der Ansicht Lesen siehst du das Symbol nur. Gespeichert wird es in der Datei, bei einer Textseite als `icon` im Vorspann.

## Pfad im Seitenkopf
<!-- deckt: -->

Oben im Kopf zeigt der Pfad, wo die Seite liegt, mit allen Seiten darüber bis zur offenen Seite. Klick auf einen Teil, dann öffnet sich diese Seite.

- Bei mehr als drei Ebenen stehen die mittleren hinter drei Punkten.
- In einem schmalen Kopf, etwa auf dem Telefon, steht nur die offene Seite da, alle anderen hinter den drei Punkten. Wird es noch enger, fehlen auch die drei Punkte.
- Die offene Seite ist auch im Seitenbaum hervorgehoben, und alle Seiten darüber sind aufgeklappt.
