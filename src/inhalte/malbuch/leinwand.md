---
titel: Größe und Format
untertitel: Eine Postkarte, ein Aushang und ein Kopfbild, alle in der richtigen Größe
teil: Ankommen
icon: 📐
reihenfolge: 6
---
Es gibt zwei Sorten Menschen: Die einen überlegen sich vor dem Malen, wie groß das Bild werden soll. Die anderen kleben hinterher einen Streifen Papier an, weil die Füße fehlen. Dieses Kapitel ist für beide. Du lernst, eine Leinwand gleich richtig anzulegen, und was geht, wenn es dafür zu spät ist.

Drei Dinge entstehen: eine Postkarte vom Waldsee, ein Aushang im Hochformat und ein breites Kopfbild für eine Webseite.

<!-- bild: leinwand-rechner-karte | Eine Postkarte in A6, 148 mal 105 mm -->

## Pixel und Millimeter

Ein Bild besteht aus Pixeln, kleinen Quadraten in Reih und Glied. Ein neues Bild hat 2048 davon in der Breite und 1536 in der Höhe.

Auf Papier zählt etwas anderes: Millimeter. MarkdownCraft rechnet ab Werk mit 10 Pixeln je Millimeter. Das ist so fein, dass du im Druck keine Pixel mehr siehst, und lässt sich im Kopf ausrechnen. Häng einfach eine Null an.

| Was | Papier | Breite und Höhe |
| --- | --- | --- |
| Postkarte, A6 | 148 x 105 mm | 1480 x 1050 |
| Grußkarte, A5 | 210 x 148 mm | 2100 x 1480 |
| Aushang, A4 | 297 x 210 mm | 2970 x 2100 |
| Kopfbild | nur am Schirm | etwa 1500 x 500 |
| Profilbild | nur am Schirm | 1000 x 1000 |

Für Bilder, die nur am Schirm bleiben, sind Millimeter egal. Da zählen allein die Pixel.

## Die Leinwand einstellen

Die Größe steht im Feld "Leinwand". Die Taste sieht aus wie ein Rahmen zum Zuschneiden und liegt oben rechts.

<!-- bild: leinwand-rechner-feld | Das Feld "Leinwand". Oben drehen, spiegeln und zuschneiden, darunter fünf Vorlagen und die Maße -->

Für die Postkarte gehst du so vor:

1. Leg ein neues Bild an und öffne "Leinwand".
2. Tipp in "Breite" und schreib 1480. In "Höhe" kommt 1050.
3. Tipp auf "Übernehmen". Die Taste erscheint erst, wenn sich etwas geändert hat.

<!-- bild: leinwand-rechner-postkarte | Unter den Maßen steht, wie viele Ebenen bei dieser Größe passen -->

Mit "Tablet", "Quadrat", "A4", "Breitbild" und "Groß" füllst du beide Zahlen auf einmal aus. Auch danach wartet MarkdownCraft auf dein "Übernehmen".

> [!note] Die Vorlage "A4" und der Drucker
> Die Vorlage misst 2970 mal 2100 Pixel. Bei 10 Pixeln je Millimeter sind das im Druck genau 297 mal 210 mm. Änderst du den Maßstab im Feld "Objekt", ändert sich auch die gedruckte Größe.

Malst du immer in derselben Größe, tipp auf "Als Standard für neue Bilder". Dann beginnt jedes neue Bild so.

> [!warning] Von 256 bis 4096
> Eine Seite hat mindestens 256 und höchstens 4096 Pixel. Außerhalb davon wird der Hinweis rot, und "Übernehmen" bleibt gesperrt. Je größer das Blatt, desto weniger Ebenen passen: Bei einer A6-Karte sind es 38, bei 4096 mal 4096 nur noch drei.

<!-- bild: leinwand-rechner-grenze | 100 ist zu schmal, 9000 zu hoch. MarkdownCraft sagt gleich, was geht -->

## Die Postkarte

Das Motiv ist schnell gemalt:

1. Zieh mit dem "Fineliner" in Größe 7 die Uferlinie quer über das Blatt, darüber eine Bergkette, darunter die Wiese. Lass alle Linien ein Stück über den Rand hinauslaufen, dann ist jede Fläche dicht.
2. Setz ein Boot mit zwei Segeln in die Mitte und eine Sonne daneben.
3. Füll Himmel, Berge, See und Wiese: `#cfe9f5`, `#8fa3bd`, `#5fa8c9`, `#8cb36a`.
4. Ein paar helle Striche machen aus der blauen Fläche Wasser.
5. Schreib mit dem Werkzeug "Text" einen Gruß auf die Wiese, "Größe" 9 und "Fett".

> [!note] Der Rand gehört dem Drucker
> Viele Drucker lassen rundum drei bis fünf Millimeter weiß. Lass Schrift und Gesichter mindestens 5 mm vom Rand weg, also 50 Pixel.

### Richtig groß ausdrucken

Gib die Karte über "Exportieren" als "PNG" aus. In der Datei steht, dass sie 148 mal 105 mm groß ist. Dein Druckfenster fragt trotzdem nach der Größe. Wähl dort 100 % oder "Tatsächliche Größe" und lass "An Seite anpassen" aus, sonst wird aus der Karte ein Plakat.

Miss den ersten Ausdruck mit dem Lineal nach. Stimmt die Breite, stimmen alle weiteren auch.

## Nachträglich ändern

Die Karte gefällt dir, und jetzt soll sie auch dein Profilbild werden. Dafür muss sie quadratisch sein. Trag 1050 mal 1050 ein, und unter den Maßen erscheint die Frage nach dem "Inhalt":

<!-- bild: leinwand-rechner-inhalt | Zwei Wege: das Bild lassen, wie es ist, oder mit der Leinwand wachsen und schrumpfen -->

**"Größe behalten"** lässt dein Bild, wie es ist. Die Leinwand wird darum herum kleiner oder größer, immer von der Mitte aus. Was übersteht, wird abgeschnitten.

<!-- bild: leinwand-rechner-behalten | "Größe behalten": Links und rechts fehlt etwas, der Rest ist scharf wie vorher -->

**"Mitwachsen"** verkleinert oder vergrößert dein Bild, bis es ganz auf die neue Leinwand passt. Verzerrt wird dabei nichts. Passt das Format nicht, bleiben Streifen in der Farbe des Hintergrunds.

<!-- bild: leinwand-rechner-mitwachsen | "Mitwachsen": Alles ist drauf, dafür kleiner und mit weißen Streifen -->

> [!warning] Abgeschnitten ist abgeschnitten
> Machst du die Leinwand später wieder größer, bleibt der Rand leer. Der Weg zurück heißt "Rückgängig". Er holt bis zu fünf solcher Umbauten zurück, aber die Striche davor lassen sich danach nicht mehr einzeln zurücknehmen. Bei einem Bild, das dir wichtig ist, arbeite mit einer Kopie.

> [!note] Was der Drucker daraus macht
> Schneidest du die Karte auf 1050 mal 1050 zu, ist sie im Druck 105 mm breit. Lässt du sie mitwachsen, bleibt sie 148 mm breit, denn MarkdownCraft merkt sich, dass jeder Millimeter jetzt weniger Pixel hat.

Vergrößern macht ein Bild auch nicht schärfer. Aus 500 Pixeln werden mit "Mitwachsen" 2000, aber es bleiben die alten 500, nur breiter. Fang lieber groß an und verklein am Ende.

## Ein Kopfbild ausschneiden

Ein Kopfbild ist sehr breit und ziemlich flach. Du musst es nicht neu malen, denn in der Postkarte steckt schon eines:

1. Nimm das Werkzeug "Auswahl" mit "Rechteck" und zieh einen Streifen über Berge und Boot, vom linken bis zum rechten Rand.
2. Öffne "Leinwand" und tipp auf "Auf die Auswahl zuschneiden", die fünfte Taste oben.

<!-- bild: leinwand-rechner-streifen | Nur was im Rahmen liegt, bleibt übrig -->

<!-- bild: leinwand-rechner-kopfbild | Ein Kopfbild mit 1480 mal 577 Pixeln. Gemalt werden musste dafür nichts -->

Ohne Auswahl ist die Taste blass. Ist die Auswahl schmaler oder flacher als 256 Pixel, sagt MarkdownCraft dir das und lässt das Bild, wie es ist.

## Ein Aushang im Hochformat

Im Treppenhaus lag ein Handschuh. Rot, links, offenbar einsam. Er bekommt einen Aushang in A4 mit Zetteln zum Abreißen.

> [!tip] Am iPad
> Tipp auf die Zahl, dann kommt die Tastatur mit den Ziffern. Trag 2970 und 2100 ein und tipp danach auf die beiden Pfeile zwischen den Zahlen. "Hochformat & Querformat tauschen" stellt das Blatt auf die Füße.

<!-- bild: leinwand-ipad-hoch | A4 im Hochformat. Der Pfeil zwischen den Zahlen vertauscht sie -->

1. Zeichne den Handschuh groß in die Mitte und füll ihn mit `#d8433b`. Ein gestrickter Stern in Weiß macht ihn unverwechselbar.
2. Schreib oben "Gefunden!" in der Größe 32. Einen Aushang liest man im Vorbeigehen, da darf es laut sein.
3. Darunter kommen zwei Zeilen: was gefunden wurde und wo man es abholt.
4. Zieh mit "Linie" aus der "Konstruktion" einen waagrechten Strich bei 250 mm und sechs senkrechte im Abstand von 30 mm. Das ergibt sieben Zettel.
5. Schreib auf jeden Zettel die Zimmernummer. Damit alle gleich sitzen, trägst du im Feld "Objekt" überall dasselbe "Y" ein und bei jedem weiteren Zettel ein um 30 größeres "X".

<!-- bild: leinwand-ipad-aushang | Fertig zum Aufhängen. Die Zettel unten schneidest du mit der Schere ein -->

Druck den Aushang mit 100 % auf A4. Kommt er auf dem Kopf oder quer heraus, dreh ihn im Druckfenster, nicht im Bild.

## Drehen und spiegeln

Die ersten vier Tasten im Feld drehen das ganze Bild um 90 Grad nach links oder rechts und spiegeln es waagrecht oder senkrecht. Anders als bei der [Ansicht](/~hilfe/malbuch-ansicht) ändert sich hier wirklich das Bild. Schrift steht nach dem Spiegeln verkehrt herum, auch im Export. Beim Bügelbild fürs T-Shirt ist genau das richtig.

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Leinwand | Das Blatt mit seiner Breite und Höhe in Pixeln |
| Maßstab | Wie viele Pixel ein Millimeter hat, ab Werk zehn |
| "Größe behalten" | Leinwand ändern, Bild nicht anfassen, Rand abschneiden |
| "Mitwachsen" | Bild an die neue Leinwand anpassen, ohne zu verzerren |
| Zuschneiden | Die Leinwand auf eine Auswahl verkleinern |

## Üben

### Aufgabe 1: Lesezeichen

Leg ein Lesezeichen an, 50 mm breit und 180 mm hoch, und mal eine Ranke von unten nach oben. Druck es aus und miss nach.

**Tipp:** Häng an jede Zahl eine Null, also 500 mal 1800. Ist der Ausdruck größer, stand im Druckfenster noch "An Seite anpassen".

### Aufgabe 2: Ein Bild, drei Formate

Mal eine Landschaft in 2560 mal 1440. Mach daraus ein Quadrat und ein Kopfbild, ohne das Original zu verlieren.

**Tipp:** Mach vor dem Schneiden zwei Kopien. In der Seitenleiste steht dafür "Duplizieren" im Menü des Bildes. Beim Quadrat hilft "Größe behalten", wenn das Wichtigste in der Mitte steht. Sonst nimm eine Auswahl.

### Aufgabe 3: Mehr Himmel

Nimm ein fertiges Bild und gib ihm oben ein Fünftel mehr Himmel, ohne dass unten etwas dazukommt.

**Tipp:** Die Leinwand wächst mit "Größe behalten" nach allen Seiten gleich. Mach sie also höher als nötig und schneide den unteren Streifen mit einer Auswahl wieder ab.
