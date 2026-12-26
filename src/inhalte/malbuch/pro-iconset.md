---
titel: Ein eigenes Iconset
untertitel: Sechs Gartenzeichen auf einem Raster, als SVG und PNG
teil: Projekte
icon: 🌱
reihenfolge: 2
---
Ein Icon ist schnell gezeichnet. Sechs Icons, die aussehen wie aus einer Familie, sind die eigentliche Kunst. Dabei hilft eine kurze Liste mit Regeln, und die hältst du hier einmal von vorn bis hinten durch.

<!-- bild: pro-iconset-fertig | Das fertige Set auf farbigen Kacheln: Sonne, Regen, Blatt, Topf, Kanne, Kalender -->

Am Ende hast du sechs SVG-Dateien und sechs PNG-Dateien für eine Webseite, eine Vereins-App, Etiketten im Gewächshaus oder den Gießplan am Kühlschrank.

Kreise, Rechtecke und die Knöpfe zum Verbinden erklärt das Kapitel [Figuren](/~hilfe/malbuch-figuren), das Raster steht in [Raster und Hilfslinien](/~hilfe/malbuch-raster).

## Fünf Regeln für das ganze Set

Schreib sie auf, bevor du die erste Linie ziehst. Danach musst du nie wieder überlegen.

| Regel | Unser Wert |
| --- | --- |
| Raster | 24 × 24 Einheiten |
| Rand | 2 Einheiten bleiben rundum frei |
| Strichstärke | überall 2 Einheiten |
| Enden und Ecken | überall rund |
| Farbe | eine einzige, `#1d4a43` |

Die 24 hat einen guten Grund. Sie lässt sich durch 2, 3, 4, 6, 8 und 12 teilen, damit sitzt fast jede Form genau auf einer Rasterlinie. Und zeigt eine Webseite das Icon mit 24 Pixeln, ist der Strich genau 2 Pixel breit und bleibt scharf.

## Das Blatt vorbereiten

Eine Einheit bekommt 40 Pixel. 24 mal 40 sind 960, also ist das Blatt 960 × 960 Pixel groß.

1. Leg ein neues Bild an und trag im Feld "Leinwand" Breite 960 und Höhe 960 ein.
2. Wähl "Konstruktion" und darin eine Figur, etwa den Kreis. Öffne in der Leiste unten "Objekt" und trag ganz unten bei "1 mm sind" 40 px ein. Ab jetzt ist jeder angezeigte Millimeter eine Einheit.
3. Schalte unter "Einrasten" die Knöpfe "Punkte" und "Linien" aus. Raster und Hilfslinien reichen.
4. Stell im Feld "Raster" die Quadrate auf einen Abstand von 1 mm.
5. Leg Hilfslinien bei 2 und 22 an, senkrecht und waagrecht. Das ist der freie Rand.

<!-- bild: pro-iconset-rechner-raster | 24 mal 24 Kästchen, die Hilfslinien markieren den Rand -->

> [!note] Millimeter, die keine sind
> Die App schreibt "mm" hinter die Zahlen, gemeint sind hier Einheiten. Gedruckt wird das Icon später sowieso in jeder Größe, die du willst.

## Das erste Zeichen: die Sonne

Leg im Feld "Ebenen" mit "Neue Konstruktion" eine Ebene an und nenn sie "Sonne". Jedes Zeichen bekommt seine eigene Ebene, das zahlt sich beim Ausgeben aus.

Stell im Feld "Objekt" die Stärke auf 2 mm, solange nichts ausgewählt ist. Dann gilt sie für alles, was du neu zeichnest.

1. Zieh einen Kreis von der Mitte (12, 12) aus, 4 Einheiten nach rechts.
2. Zieh oben eine Linie von (12, 3) nach (12, 5). Mit den runden Enden reicht sie genau bis an den Rand bei 2.
3. Wiederhol das rechts, unten und links.
4. Die schrägen Strahlen laufen von (5,5 | 5,5) nach (7 | 7) und entsprechend in den anderen drei Ecken.

<!-- bild: pro-iconset-rechner-sonne | Ein Kreis und acht kurze Striche -->

> [!info] Am MacBook
> Halbe Kästchen triffst du, wenn du beim Ziehen `Alt` hältst. Dann rastet nichts ein.

> [!tip] Am iPad
> Stell für halbe Kästchen den Abstand des Rasters kurz auf 0,5 mm. Mit dem Stift ist das angenehmer, als ohne Raster zu zielen.

## Die Wolke: vier Teile werden eins

Neue Konstruktion, Name "Regen". Eine Wolke von Hand sieht jedes Mal anders aus. Baust du sie aus drei Kreisen und einem Rechteck, sitzt sie auf Anhieb.

- Kreis um (8, 10) mit Radius 4
- Kreis um (13, 8) mit Radius 5
- Kreis um (17,5 | 10,5) mit Radius 3,5
- Rechteck von (8, 9) bis (17,5 | 14)

<!-- bild: pro-iconset-rechner-wolke-vorher | Noch ist es ein Knäuel. Alle vier Teile sind ausgewählt -->

Tippe unten auf "Vereinen". Alle Linien im Inneren verschwinden, übrig bleibt ein einziger Umriss. Darunter kommen drei schräge Striche als Regen, jeder läuft 3 Einheiten nach unten und 1 nach links. Sind die Abstände ungleich geraten, wähl alle drei aus und tippe im Feld "Objekt" auf "Gleicher Abstand waagrecht".

<!-- bild: pro-iconset-rechner-regen | Dieselbe Wolke nach "Vereinen" -->

## Das Blatt: was zwei Kreise gemeinsam haben

Auf der Ebene "Blatt" ziehst du zwei große Kreise mit Radius 16. Einer hat die Mitte bei (4, 4), der andere bei (20, 20). Sie ragen weit über das Papier hinaus, das macht nichts.

<!-- bild: pro-iconset-rechner-blatt-vorher | Dort, wo beide Kreise sich überdecken, steckt das Blatt schon drin -->

Wähl beide aus und tippe auf "Schnittmenge". Danach fehlt nur die Mittelrippe von (3, 21) nach (14, 10).

<!-- bild: pro-iconset-rechner-blatt | Zwei Kreise und eine Linie -->

> [!info] Am MacBook
> Mit `Cmd+A` sind beide Kreise ausgewählt, auch wenn sie über das Blatt hinausragen.

> [!tip] Am iPad
> Ein Rahmen mit "Wählen" erwischt die großen Kreise nicht, weil er sie ganz umschließen müsste. Schalte in der Leiste unten "Mehrere wählen" ein und tippe beide Linien nacheinander an.

<!-- bild: pro-iconset-ipad-schnittmenge | Am iPad: "Mehrere wählen" ist an, beide Kreise sind ausgewählt -->

## Topf, Kanne, Kalender

Die übrigen drei bestehen aus Teilen, die du schon kennst.

- **Topf:** ein geschlossener "Linienzug" durch (5, 14), (19, 14), (17, 21) und (7, 21), dazu ein Stiel und zwei kleine Blätter. Beide entstehen wieder als Schnittmenge, einmal mit Radius 6,5 und einmal mit Radius 5.
- **Kanne:** ein Rechteck von (8, 10) bis (18, 21) mit Rundung 2, eine schräge Linie als Rohr, ein kurzer Querstrich als Brause. Die beiden Henkel sind Kurven aus je drei Punkten.
- **Kalender:** ein Rechteck von (3, 5) bis (21, 21) mit Rundung 2, eine Linie für den Kopf, zwei Ösen und ein Haken.

Der Topf hat spitze Ecken, das passt noch nicht zu unseren Regeln. Wähl alles auf der Ebene aus, öffne "Objekt" und stell "Ecken" auf "Rund". Mach das bei jedem Zeichen einmal am Schluss.

<!-- bild: pro-iconset-rechner-ecken | "Ecken" erscheint im Feld "Objekt", sobald etwas ausgewählt ist -->

<!-- bild: pro-iconset-rechner-kanne | Die Kanne füllt den Rahmen genauso aus wie die anderen Zeichen -->

## Passt alles zusammen?

Blende die Ebenen nacheinander ein und wieder aus und achte auf drei Dinge:

- **Größe:** Jedes Zeichen berührt den Rand mindestens an zwei Seiten. Keins ist auffällig klein.
- **Luft:** Zwischen zwei Strichen bleibt ungefähr eine Strichbreite frei. Wird es enger, läuft die Stelle in klein zu.
- **Gewicht:** Kneif die Augen zu. Wirkt ein Zeichen deutlich dunkler als der Rest, nimm eine Linie weg.

<!-- bild: pro-iconset-rechner-ebenen | Jedes Zeichen hat seine Ebene, nur der Kalender ist eingeblendet -->

## Als SVG und PNG ausgeben

Beim Ausgeben landet in der Datei, was gerade sichtbar ist. Deshalb die eigenen Ebenen.

1. Blende alle Zeichen bis auf eines aus.
2. Öffne "Exportieren" und tippe auf "SVG, nur Konstruktion".
3. Tippe danach auf "PNG ohne Hintergrund".
4. Gib den Dateien gleich einen Namen wie `sonne.svg`. Die App benennt sie nach dem Bild und nicht nach der Ebene, sonst hast du am Ende sechsmal dieselbe Datei mit einer Nummer dahinter.
5. Nächste Ebene einblenden, weiter geht es.

**SVG** speichert die Formen selbst. Die Datei ist winzig und bleibt in jeder Größe scharf. Für Webseiten, zum Plotten und Drucken nimmst du diese. **PNG** speichert Pixel, hier 960 × 960 mit durchsichtigem Hintergrund. Das nehmen auch Programme an, die mit SVG nichts anfangen können.

> [!warning] Aus Kreisen werden viele kleine Stücke
> Nach "Vereinen" und "Schnittmenge" besteht der Umriss aus vielen kurzen geraden Stücken. Zu sehen ist das nicht, in der SVG-Datei stehen aber entsprechend viele Punkte. Willst du später noch an den Kreisen drehen, dupliziere die Ebene vorher und blende die Kopie aus.

Für eine Übersicht wie ganz oben legst du ein zweites Bild mit bunten Rechtecken an. Wähl im ersten Bild ein Zeichen aus, kopier es, öffne das zweite und füg es dort ein.

> [!info] Am MacBook
> `Cmd+C` im einen Bild, `Cmd+V` im anderen, solange "Konstruktion" gewählt ist.

> [!tip] Am iPad
> Die Tasten "Kopieren" und "Einfügen" stehen oben in der Leiste.

## Eigene Aufgaben

### Aufgabe 1: Der Mond dazu

Zeichne einen Mond, der ins Set passt.

**Tipp:** Zwei Kreise, der zweite nach rechts oben verschoben. Wähl beide aus und tippe auf "Abziehen". Danach die Ecken auf "Rund" stellen.

### Aufgabe 2: Die dünne Ausgabe

Mach aus dem ganzen Set eine feine Variante mit 1,5 Einheiten.

**Tipp:** Wähl auf jeder Ebene alles aus und stell im Feld "Objekt" die Stärke neu ein. Prüf danach den Rand: Die Sonne reicht jetzt nur noch bis 2,25. Verlängere die Strahlen, wenn es dich stört.

### Aufgabe 3: Der Winzigkeitstest

Leg dein Set mit 24, 32 und 48 Pixeln Kantenlänge nebeneinander. Welches Zeichen erkennst du bei 24 Pixeln am schlechtesten? Vereinfache es.

**Tipp:** Zieh das SVG in den Browser und verkleinere die Ansicht. Meist hilft es, etwas wegzulassen. Beim Topf reicht im Zweifel ein einziges Blatt.

### Aufgabe 4: Deine sechs

Plane ein eigenes Set, zum Beispiel für die Küche, einen Verein oder eine Werkstatt. Schreib zuerst die fünf Regeln neu auf und ändere mindestens zwei davon.

**Tipp:** Eckige Enden und Strichstärke 1,5 wirken technisch, runde Enden und Stärke 3 freundlich und kindlich. Skizzier alle sechs auf Papier, bevor du das erste konstruierst. Dann siehst du früh, welches aus der Reihe tanzt.

## Die neuen Begriffe

| Begriff | Was er bedeutet |
| --- | --- |
| Icon | kleines Zeichen, das ohne Worte sagt, worum es geht |
| Einheit | ein Kästchen im Raster des Icons, hier 40 Pixel |
| Schutzraum | der freie Rand, damit Zeichen nirgends anstoßen |
| SVG | Datei, die Formen speichert und in jeder Größe scharf bleibt |
| PNG | Datei aus Pixeln, auf Wunsch mit durchsichtigem Hintergrund |
