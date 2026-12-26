---
titel: Bilder, SVG, Vorlagen, Referenz
untertitel: Was schon da ist, musst du nicht noch einmal malen
teil: Bilder hinein und hinaus
icon: 📥
reihenfolge: 1
---
Nicht jedes Bild beginnt mit einem leeren Blatt. Manchmal hast du ein Foto, das nur noch ein paar Pfeile braucht. Manchmal liegt ein Symbol als SVG bereit, dem die falsche Farbe im Gesicht steht. Und manchmal willst du etwas danebenlegen und abgucken. Alles erlaubt.

In diesem Kapitel baust du eine kleine Bildanleitung, färbst einen Roboter um, malst nach Vorlage und vermehrst eine Kaffeekanne.

<!-- bild: einfuegen-rechner-fertig | Ein Bild, vier Pfeile, vier Sätze. Mehr braucht eine gute Anleitung nicht -->

## Ein Bild hereinholen

Es gibt mehrere Türen, und alle führen auf dasselbe Blatt:

| Der Weg | Wann er passt |
| --- | --- |
| "Bild einfügen" in der oberen Leiste | das Bild liegt als Datei oder Foto auf dem Gerät |
| Datei auf das Blatt ziehen | du hast den Ordner sowieso gerade offen |
| Einfügen aus der Zwischenablage | du hast das Bild eben woanders kopiert |
| "Bild oder SVG öffnen" im Plus-Menü | daraus soll ein ganz neues Bild werden |

Jedes Bild bekommt eine eigene Ebene, die so heißt wie die Datei. Ein großes Bild wird gleich auf das Blatt eingepasst, ein kleines behält seine Größe und liegt in der Mitte.

<!-- bild: einfuegen-rechner-eingefuegt | Frisch eingefügt. Die Griffe am Rand zeigen: Du kannst es sofort schieben, drehen und verkleinern -->

> [!note] Mehrere auf einmal
> Du darfst auch gleich mehrere Dateien wählen oder auf das Blatt ziehen. Jede bekommt ihre eigene Ebene, und alle liegen erst einmal übereinander in der Mitte. Die Griffe gehören zum letzten Bild. Für die anderen wählst du die Ebene und dann "Verschieben".

> [!note] Wenn du gerade konstruierst
> Ist "Konstruktion" gewählt, wird das Bild ein Objekt auf der Konstruktion, keine eigene Ebene. Zum Beschriften ist das praktisch, zum Übermalen nicht. Willst du lieber eine Ebene, wähl vorher den Pinsel.

## Eine Anleitung mit Pfeilen und Nummern

Die Kanne ist eine gerechnete, fotoähnliche Vorlage. Nimm für dich ein eigenes Foto: die Heizung, die Kaffeemaschine oder den Schrank, dessen Tür klemmt.

### Platz schaffen

1. Gib dem Hintergrund `#fbf6ea` und füg das Bild ein.
2. Zieh den Griff unten rechts zur Mitte, bis das Bild gut die Hälfte der Breite einnimmt.
3. Fass das Bild in der Mitte an und schieb es ein Stück nach unten. Oben kommt die Überschrift hin, rechts die Erklärung.
4. "Fertig".

<!-- bild: einfuegen-rechner-verkleinert | Links das Bild, rechts und oben Platz zum Reden -->

### Pfeile

1. Wähl die Farbe `#12324f`, dann "Konstruktion" und unten "Linie".
2. Schalte "Einrasten" aus, sonst springen die Pfeile auf glatte Winkel.
3. Öffne "Objekt". Solange nichts ausgewählt ist, steht oben "Gilt für neue Objekte." Genau das willst du: Stell "Pfeil" auf "Am Ende" und "Stärke" auf 0,9 mm.

<!-- bild: einfuegen-rechner-pfeil | Einmal eingestellt, viermal gezeichnet -->

4. Zieh vier Linien. Fang außen an und hör kurz vor der Stelle auf, die du meinst. Die Spitze sitzt am Ende.

> [!note] Die Spitze fehlt?
> Stellst du den Pfeil erst ein, wenn schon eine Linie ausgewählt ist, bekommt ihn nur diese eine. Wähl sie mit "Esc" oder einem Tipp daneben ab und stell es noch einmal ein.

### Nummern und Text

1. Wähl "Kreis" und zieh am Anfang jedes Pfeils einen Kreis auf, dazu rechts vier gleich große untereinander.
2. Füll sie mit "Fläche füllen".

<!-- bild: einfuegen-rechner-nummern | Acht Punkte warten auf ihre Zahlen -->

3. Nimm Weiß, wähl "Text" und schreib in jeden Kreis seine Nummer, fett und 6 mm groß.
4. Daneben kommen in Dunkelblau die Erklärungen mit 5,4 mm und oben die Überschrift mit 17 mm.

Schreib kurz. "Am Henkel anfassen" versteht jeder, bevor er sich verbrennt. Alles rund um Schrift steht im Kapitel [Text](/~hilfe/malbuch-text).

## SVG: Bilder aus Formen

Ein SVG besteht aus Formen statt aus Bildpunkten. MarkdownCraft macht daraus eine Konstruktion, in der du jedes Teil einzeln ändern kannst.

<!-- bild: einfuegen-rechner-svg | Der Roboter kommt als eine Gruppe an, mit Verlauf, Linien und Text -->

1. Wähl "Wählen" und tippe den Roboter doppelt an. Damit öffnest du die Gruppe, und jedes Teil zählt für sich.
2. Stell eine Farbe ein, hier `#f7d774`, und tippe den Kopf an.
3. Öffne "Objekt" und tippe in der Zeile "Füllung" auf "Übernehmen".

<!-- bild: einfuegen-rechner-svg-teil | "Linie" färbt den Umriss, "Füllung" das Innere -->

4. Der Bauch bekommt genauso `#e2703a`.
5. Tippe die Schrift doppelt an und schreib etwas Netteres hinein.

<!-- bild: einfuegen-rechner-svg-fertig | Aus BIEP wird HUHU. Gleich viel freundlicher -->

> [!warning] Hier nicht mit "Fläche füllen"
> In einer Gruppe legt sich "Fläche füllen" über Linien, die nichts einschließen. Dem Roboter würde der Mund verschwinden. Über "Objekt" und "Füllung" bleibt alles an seinem Platz.

### Was nicht mitkommt

Manches aus einem SVG kennt die App nicht, etwa Schatten, Masken oder Musterfüllungen. Das sagt sie dir gleich, der Rest kommt trotzdem an.

<!-- bild: einfuegen-rechner-svg-meldung | Dieses SVG hatte einen Schatten, der als Filter gespeichert war -->

Ist eine Datei gar kein Bild oder kaputt, liest du: "Dieses Bild lässt sich nicht öffnen."

## Referenzbild: abgucken erwünscht

Ein Referenzbild liegt neben dem Blatt und wird nie Teil deines Bilds. Es ist auch beim nächsten Öffnen noch da.

1. Am iPad: Öffne oben "Referenzbild" und tippe auf "Bild auswählen".
2. Tippe im kleinen Bild auf eine Stelle. Ihre Farbe ist sofort deine Malfarbe.

<!-- bild: einfuegen-ipad-referenz | Ein Tipp auf das Rot der Kanne, und die Farbe oben rechts ist dieselbe -->

Vier Farben genügen für eine flache Kanne: das mittlere Rot für den Körper, ein dunkles für die Schattenseite, ein helles für den Glanz und das Schwarz vom Knauf. Die Flächen sind mit "Auswahl" und "Lasso" gezogen und gefüllt.

<!-- bild: einfuegen-ipad-gemalt | Vier Farben, alle aus dem Bild daneben -->

## Vorlagen: einmal malen, oft benutzen

Was du öfter brauchst, merkst du dir.

1. Wähl die Ebene mit der Kanne, öffne "Vorlagen" und tippe auf "Ebene merken". Hast du etwas ausgewählt, heißt die Taste "Auswahl merken" und nimmt nur diesen Teil.
2. Gib der Vorlage gleich einen Namen.

<!-- bild: einfuegen-ipad-merken | Der Name ist schon markiert, du kannst einfach losschreiben -->

3. Tippe die Vorlage an. Sie kommt als neue Ebene auf das Blatt, mit Griffen zum Schieben und Verkleinern.

<!-- bild: einfuegen-ipad-einsetzen | Eine zweite Kanne liegt auf der ersten und lässt sich gleich wegziehen -->

<!-- bild: einfuegen-ipad-familie | Eine Kanne gemalt, eine ganze Familie bekommen -->

Vorlagen gelten in jedem Bild desselben Bereichs. Teile aus einer Konstruktion bleiben auch als Vorlage eine Konstruktion, du kannst sie also nach dem Einsetzen weiter ändern. Mit dem Stift, er heißt "Vorlagen ordnen", benennst du um oder räumst auf.

> [!note] Lohnt sich besonders für
> Nummern im Kreis, Pfeile, dein Zeichen unten rechts in der Ecke und alles, was du heute schon zum dritten Mal zeichnest.

## Bildarchiv: deine Sammlung

Hast du einen Speicher verbunden, gibt es außerdem das Feld "Bildarchiv". Dort legst du das Bild oder die Auswahl in deine Sammlung und holst andere Bilder heraus, entweder zum Einsetzen oder als Referenz neben dem Blatt. Bilder ohne Freigabe gehen nur als Referenz. Ohne Verbindung sagt dir das Feld, dass der Dienst gerade fehlt.

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Einpassen | Ein großes Bild wird so verkleinert, dass es auf das Blatt passt |
| SVG | Ein Bild aus Formen, das in jeder Größe scharf bleibt |
| Gruppe | Mehrere Teile, die zusammen ausgewählt werden |
| Referenzbild | Liegt neben dem Blatt und dient nur zum Ansehen und Farbenholen |
| Vorlage | Ein gemerktes Stück, das du in jedes Bild einsetzt |

### Aufgabe 1: Beschrifte deinen Schreibtisch

Mach ein Foto von deinem Schreibtisch und beschrifte fünf Dinge darauf. Ehrlich, auch den Kekskrümel.

**Tipp:** Zeichne einen Kreis mit Nummer und merk ihn dir als Vorlage. Danach setzt du ihn fünfmal ein und änderst nur die Zahl.

### Aufgabe 2: Nur mit fremden Farben

Such dir ein Foto mit einer Stimmung, die dir gefällt, und mal etwas ganz anderes mit höchstens sechs Farben daraus.

**Tipp:** Nimm die Farben über "Referenzbild" auf. Fang mit der dunkelsten und der hellsten an und such die übrigen dazwischen.

### Aufgabe 3: Ein Symbol in drei Kleidern

Nimm ein einfaches SVG und mach daraus drei Fassungen: eine fröhliche, eine nächtliche und eine nur mit Umrissen.

**Tipp:** Verdopple die Ebene mit der Konstruktion. Für die Umrisse öffnest du die Gruppe und tippst im Feld "Objekt" bei "Füllung" auf "Ohne Farbe".

### Aufgabe 4: Eine Anleitung für jemanden ohne Brille

Bau eine Bildanleitung mit vier Schritten, die auch aus zwei Metern Entfernung zu verstehen ist.

**Tipp:** Vier kleine Bilder nebeneinander, unter jedem höchstens drei Wörter. Ob es klappt, prüfst du, indem du zurücktrittst.
