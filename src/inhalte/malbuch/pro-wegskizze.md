---
titel: Eine Wegskizze
untertitel: Ein Lageplan zum Sommerfest mit Straßen, Zeichen, Legende und einem Maßstab, der stimmt
teil: Projekte
icon: 🗺️
reihenfolge: 7
---
Am Mühlteich wird gefeiert, und die Hälfte der Gäste kennt den Mühlteich nicht. Eine Adresse gibt es dort auch keine, nur Wiese. Also bekommt die Einladung einen Lageplan im Format A5, auf dem niemand suchen muss.

<!-- bild: pro-wegskizze-rechner-fertig | Der fertige Plan auf A5. Vom Bahnhof zur Festwiese in einer roten Linie -->

Ein guter Wegplan ist keine Landkarte. Er lässt fast alles weg. Drauf kommt nur, was jemand braucht, der zu Fuß am Bahnhof steht und in die richtige Richtung loslaufen will.

## Vor dem Zeichnen

Nimm einen Zettel und beantworte drei Fragen:

- **Woher kommen die Leute?** Hier mit Bahn, Bus und Auto. Bahnhof, Haltestelle und Parkplatz müssen also drauf.
- **Wo könnten sie falsch abbiegen?** Diese Kreuzungen zeichnest du genau, der Rest darf großzügig sein.
- **Was sieht man unterwegs?** Ein Teich, ein Wald, eine Bahnlinie. Daran merkt man, dass man richtig ist.

### Blatt und Maßstab

Der Plan soll quer auf A5 passen, das sind 210 mal 148,5 mm. Mit 10 Pixeln je Millimeter ergibt das eine Leinwand von 2100 mal 1485.

Ein Millimeter auf dem Papier soll 5 Meter in echt sein. Dann ist der Plan gut einen Kilometer breit. Ein Meter ist damit 2 Pixel lang, und genau das trägst du im Feld "Objekt" ein: "Einheit" auf "Meter", "1 m sind" auf 2.

<!-- bild: pro-wegskizze-rechner-massstab | Ab jetzt zeigt jedes Maß echte Meter an -->

> [!note] Zwei Einheiten, ein Blatt
> Straßen und Entfernungen denkst du in Metern, Schriftgrößen in Millimetern. Du darfst jederzeit umschalten: "Millimeter" mit 10 Pixeln, "Meter" mit 2. Am Bild ändert das nichts, nur an den Zahlen. Die Maße in diesem Kapitel sind Millimeter auf dem Papier.

## Schicht für Schicht

Ein Plan wird von unten nach oben gebaut: erst das Land, dann die Straßen, dann alles, was darauf steht. Jede Schicht bekommt ihre eigene Ebene und wird gesperrt, sobald sie fertig ist.

### Das Land

1. Zeichne ein Rechteck in `#f4f0e0` über das ganze Blatt.
2. Umfahre mit "Kurve" den Wald und den Teich. Sieben oder acht Punkte reichen, die Kurve rundet dazwischen. Der Wald bekommt `#b9d3a0`, der Teich `#a9d3e6`.
3. Setz ein paar Kreise in `#7fa968` als Bäume in den Wald, mal 8, mal 10 mm groß. Lass in der Mitte Platz, dort steht später der Name.
4. Wähl alles aus und tippe im Feld "Objekt" auf "Linie: Ohne Farbe". Flächen ohne Umriss wirken ruhiger.
5. Der Bach ist eine offene Kurve mit "Stärke" 6 in der Farbe des Teichs.

<!-- bild: pro-wegskizze-rechner-land | Vier Farben, keine Umrisse. Das Land soll sich im Hintergrund halten -->

Blasse Farben sind hier Absicht. Alles, was wichtig wird, kommt später kräftig obendrauf.

### Straßen aus zwei Linien

Eine Straße mit Rand sieht nach viel Arbeit aus. In Wirklichkeit liegen da einfach zwei Linien aufeinander, eine breite dunkle und eine schmalere helle.

Leg mit "Neue Konstruktion" die Ebene "Straßen" an. Zeichne zuerst alle Straßen in `#a79c86`, die Hauptstraße mit "Stärke" 8, die Nebenstraßen mit 6.

<!-- bild: pro-wegskizze-rechner-rand | Erste Runde: alle Straßen breit und dunkel -->

Dann fährst du jede noch einmal mit denselben Punkten nach, diesmal weiß und 1,4 mm schmaler. An den Kreuzungen fließt alles von selbst zusammen.

<!-- bild: pro-wegskizze-rechner-strassen | Zweite Runde: weiß darüber, und die Kreuzungen sind offen -->

> [!warning] Erst alle dunklen, dann alle hellen
> Zeichnest du eine Straße nach der anderen fertig, läuft an jeder Kreuzung ein dunkler Strich quer über die Fahrbahn. Die Reihenfolge macht den ganzen Trick aus.

### Die Bahnlinie

Für die Bahn funktioniert derselbe Trick. Unten liegt eine dunkle Linie mit "Stärke" 2, darüber eine weiße mit 1,2, bei der "Strichart" auf "Gestrichelt" steht.

<!-- bild: pro-wegskizze-rechner-bahn | Dunkle Linie, weiße Striche darauf, und jeder erkennt die Eisenbahn -->

### Häuser

Auf einer dritten Ebene namens "Zeichen" stehen kleine Rechtecke in `#d3b99a` am Straßenrand. Dreh jedes mit "Winkel" um ein paar Grad, bis es zur Straße passt. Zeichne nur so viele, dass man sieht: Hier ist der Ort. Niemand zählt nach.

<!-- bild: pro-wegskizze-rechner-haeuser | Zehn Kästchen genügen für ein Dorf -->

## Zeichen, die jeder versteht

Drei Zeichen reichen für diesen Plan. Alle sind etwa 8 mm groß, damit man sie auch am Handy erkennt.

| Zeichen | So entsteht es |
| --- | --- |
| Festwiese | Dreieck mit "Linienzug", die Spitze unten, darauf ein Kreis mit 10 mm und ein weißer mit 4 mm |
| Parkplatz | Quadrat mit 8 mm und "Rundung" 1,4 in `#2f6fb0`, darin ein fettes P |
| Haltestelle | Kreis mit 7,6 mm in `#f5c83b` mit grüner Linie, darin ein fettes H |

Den Buchstaben schiebst du nicht von Hand in die Mitte. Wähl ihn zusammen mit dem Kasten aus und tippe auf "Waagrecht zentrieren" und "Senkrecht zentrieren".

<!-- bild: pro-wegskizze-rechner-zeichen | Die Spitze der Nadel zeigt genau auf das Ende der Straße -->

<!-- bild: pro-wegskizze-ipad-zeichen | Am iPad lohnt es sich, die Zeichen einmal groß auf einem leeren Blatt zu üben -->

Am Bahnhof steht ein dunkles Schild mit weißer Schrift. Von dort laufen die meisten los, deshalb darf er auffallen.

## Der Weg

Jetzt kommt das Wichtigste, und zwar in der einzigen lauten Farbe des ganzen Plans: `#d9482b`.

1. Wähl "Linienzug" und stell im Feld "Objekt" "Strichart" auf "Gestrichelt" und "Pfeil" auf "Am Ende".
2. Setz am Bahnhof den ersten Punkt und dann überall dort einen, wo der Weg die Richtung ändert.
3. Tippe den letzten Punkt vor der Festwiese ein zweites Mal an, damit ist der Zug fertig.
4. Gib ihm "Rundung" 6. Aus den Ecken werden weiche Bögen.

<!-- bild: pro-wegskizze-rechner-weg | Der Pfeil sagt, wohin es geht, und lässt keinen Gast rückwärts laufen -->

### Wie weit ist das eigentlich?

"Ein paar Minuten" sagt jeder. Du kannst es nachmessen.

Stell die Einheit auf Meter, nimm "Messen" und tippe den Weg Punkt für Punkt ab, den letzten wieder zweimal. Die Leiste zeigt die ganze Länge.

<!-- bild: pro-wegskizze-rechner-messen | Gut 600 Meter vom Bahnhof bis zur Wiese -->

Zu Fuß schafft man in der Minute ungefähr 75 Meter. Macht acht Minuten, mit Kuchenblech in der Hand zehn.

## Beschriften

Schrift macht aus der Zeichnung einen Plan. Halte dich an wenige Größen:

| Text | "Größe" | Aussehen |
| --- | --- | --- |
| Titel | 9,5 mm | Merriweather, fett, rot |
| Datum | 5,5 mm | Barlow, dunkel |
| Teich | 5,5 mm | kursiv, dunkles Blau |
| Wald | 4,6 mm | kursiv, dunkles Grün |
| Hauptstraße | 4 mm | dunkel, mit "Winkel" an die Straße angelegt |

Gewässer und Wälder stehen auf Karten gern kursiv in ihrer eigenen Farbe. Das ist eine alte Gewohnheit der Kartenzeichner, und sie hilft: Man erkennt ohne Nachdenken, welcher Name wozu gehört.

### Norden und Maßstab

Ein Pfeil mit einem N zeigt, wo Norden ist. Auf den meisten Karten ist das oben. Wenn dein Plan gedreht besser aufs Blatt passt, dreh den Pfeil mit.

Der Maßstabsbalken ist eine Linie von 40 mm mit zwei kurzen Endstrichen. 40 mal 5 Meter sind 200 Meter, also schreibst du "200 m" darüber.

> [!note] Warum ein Balken und keine Zahl
> "1 : 5000" stimmt nur, solange der Plan genau in dieser Größe gedruckt wird. Der Balken wächst und schrumpft mit und hat immer recht, auch auf dem Handy.

### Die Legende

Unten rechts liegt ein weißer Kasten, 63 mal 40 mm, mit "Rundung" 2. Darin steht links jedes Zeichen und rechts, was es bedeutet: "Festwiese", "Parkplatz", "Bushaltestelle" und "Fußweg, gut 600 m".

Was in der Legende steht, muss im Plan vorkommen, und umgekehrt. Den Bahnhof kannst du weglassen, denn der hat sein Schild schon.

## Prüfen und verschicken

Gib den Plan jemandem, der den Ort nicht kennt, und frag: "Du steigst aus dem Zug. Was machst du?" Kommt die Antwort ohne Zögern, ist er fertig.

Stell danach im Feld "Objekt" die Einheit zurück auf "Millimeter" mit 10 Pixeln und exportier den Plan als "PNG". Jetzt steht in der Datei, dass sie 210 mm breit ist, und mit 100 % gedruckt passt sie genau auf A5. Bei Metern lässt MarkdownCraft die Angabe weg, denn ein Blatt von einem Kilometer Breite hat kein Drucker im Fach.

Zum Verschicken nimmst du dieselbe Datei. Auf dem Handy zieht man sie einfach größer.

> [!warning] Nichts abpausen
> Eine fremde Karte einfach nachzufahren ist nicht erlaubt. Geh den Weg selbst ab, mach dir Notizen und zeichne daraus deinen eigenen Plan. Das ist außerdem die beste Probe, ob die Beschreibung stimmt.

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Maßstab | Wie viel Wirklichkeit in einem Millimeter steckt |
| Maßstabsbalken | Eine Strecke zum Vergleichen, die mit dem Bild mitwächst |
| Legende | Die Liste, die alle Zeichen erklärt |
| Nordpfeil | Zeigt, wie der Plan zu halten ist |
| Piktogramm | Ein Zeichen, das ohne Worte auskommt |

### Aufgabe 1: Dein Schulweg

Zeichne den Weg von deiner Haustür zur Schule, zur Arbeit oder zum Bäcker. Höchstens drei Straßen haben einen Namen.

**Tipp:** Schreib zuerst auf, was du jemandem am Telefon sagen würdest. Genau diese Dinge gehören auf den Plan.

### Aufgabe 2: Ein Zeichen mehr

Erfinde ein Zeichen für die Eisdiele und eins für die Toiletten und nimm beide in die Legende auf.

**Tipp:** Zeig sie jemandem ohne Erklärung. Wird die Eisdiele für eine Fackel gehalten, fehlt eine zweite Kugel.

### Aufgabe 3: Der Plan fürs Gelände

Zeichne die Festwiese selbst: Bühne, Kuchentisch, Bierbänke, Kinderecke. Jetzt sind 5 cm in der Wirklichkeit ein Millimeter auf dem Blatt.

**Tipp:** Stell "1 m sind" auf 200 und zeichne einen Biertisch mit 2,20 mal 0,50 m. Den duplizierst du und siehst sofort, wie viele hinpassen.

### Aufgabe 4: Ganz ohne Farbe

Mach eine Fassung, die auch auf einem Schwarzweißdrucker lesbar bleibt.

**Tipp:** Der Weg braucht dann etwas anderes als Rot, zum Beispiel eine kräftigere Linie. Wald und Wasser unterscheidest du durch Bäume und Wellen.
