---
titel: Ein Kalenderblatt
untertitel: März mit Hase, Drachen und einunddreißig Tagen, für die du nur sieben Texte schreibst
teil: Projekte
icon: 📅
reihenfolge: 21
---
Ein gekaufter Kalender hat zwölf schöne Bilder und passt nie zu deiner Familie. Ein selbst gemalter zeigt den Hasen, den nur ihr versteht, und die Geburtstage stehen gleich mit drauf.

In diesem Projekt entsteht ein Monatsblatt in A4. Oben ist ein gemaltes Bild, unten stehen die Tage. Der Aufwand lohnt sich zwölfmal, denn für den nächsten Monat tauschst du nur noch Bild und Zahlen aus.

<!-- bild: pro-kalender-rechner-fertig | Das Märzblatt für 2027. Der Hase hält die Schnur, der Wind macht den Rest -->

## Das Blatt einteilen

Leg ein neues Bild an und trag im Feld "Leinwand" 2100 mal 2970 ein. Das ist A4 im Hochformat, mit 10 Pixeln je Millimeter.

| Bereich | Von oben gemessen |
| --- | --- |
| Bild | 0 bis 150 mm |
| Monatsname | bei 170 mm |
| Wochentage | bei 184 mm |
| Tage | 188 bis 278 mm, jede Woche 18 mm hoch |
| Rand zum Aufhängen und Drucken | die letzten 19 mm |

Sieben Spalten zu 26 mm ergeben 182 mm. Links und rechts bleiben also je 14 mm frei. Das reicht für jeden Drucker und für einen Klebestreifen.

> [!note] Welcher Tag ist der Erste?
> Schau nach, mit welchem Wochentag der Monat beginnt, bevor du anfängst. Der März 2027 beginnt an einem Montag, das macht es bequem. Ein Kalender, in dem alle Tage um eins verrutscht sind, fällt garantiert erst im Wartezimmer auf.

## Das Bild malen

Gemalt wird auf "Ebene 1", alles mit dem "Fineliner". Der Trick mit den Flächen: Zieh die Kante in derselben Farbe, mit der du danach füllst. Dann bleibt keine Linie stehen.

### Himmel und Hügel

1. Zieh bei 150 mm einen waagrechten Strich in `#cfe6ee`, 14 Pixel dick, über die ganze Breite. Füll darüber mit derselben Farbe. Das ist der Himmel.
2. Zieh eine Hügelkante in `#a9c9a4` und füll darunter.
3. Mach dasselbe zweimal weiter vorn, mit `#86b478` und `#5f9a5b`.

<!-- bild: pro-kalender-rechner-flaechen | Vorn dunkel, hinten hell. Schon hat das Bild Tiefe -->

Weit entfernte Hügel sind heller und blasser. Warum das so ist, steht unter [Landschaft](/~hilfe/malbuch-landschaft).

### Wolken und Drachen

1. Jede Wolke besteht aus vier dicken weißen Tupfern nebeneinander, 100 bis 170 Pixel groß. Für die Wolke dahinter nimmst du kleinere.
2. Der Drachen ist ein schiefes Viereck mit einem Kreuz darin. Zieh die Striche mit gehaltener `Umschalt`-Taste gerade und füll die vier Felder mit vier Farben.
3. Die Schnur ist ein einziger lockerer Schwung nach links unten. Drei rote Kreuze sind die Schleifen.

<!-- bild: pro-kalender-rechner-drachen | Der Drachen steht schräg. Stünde er gerade, sähe es nach Windstille aus -->

### Der Hase

Er schaut nach oben und dreht dir den Rücken zu. Das spart dir das Gesicht.

1. Der Rumpf ist ein kurzer, sehr dicker Strich in `#a07a58`, 150 Pixel. Der Kopf ist ein Tupfer mit 95.
2. Zwei Striche mit 34 sind die Ohren, innen kommen schmale rosa Striche darauf.
3. Ein kurzer Arm greift nach der Schnur.
4. Zum Schluss der weiße Tupfer hinten. Ohne ihn wäre es ein Bär mit Sorgen.

<!-- bild: pro-kalender-rechner-hase | Acht Striche und ein Hase -->

Ein paar Krokusse vorn füllen die Wiese: zwei, drei grüne Halme und oben drei kurze, dicke Striche als Blüte.

## Der Kalender

Ab hier wird konstruiert. Öffne "Ebenen" und leg mit "Neue Konstruktion" eine eigene Ebene an. Nenn sie "Kalender". So kannst du später das Bild tauschen, ohne eine Zahl zu berühren.

### Monat und Wochentage

1. Nimm "Text" und tipp auf 170 mm Höhe. Ein neuer Text beginnt immer mit dem markierten Wort "Text". Tipp so, dass es mitten auf dem Blatt steht.
2. Schalt im Feld zuerst "Mittig" ein und schreib dann "März 2027".
3. Stell "Merriweather", "Fett" und "Größe" 17 ein.

> [!note] Erst "Mittig", dann schreiben
> Dann wachsen die Buchstaben von dieser Stelle aus nach beiden Seiten. Schaltest du "Mittig" erst hinterher ein, bleibt der Text, wo er ist, und nur seine Zeilen rücken zueinander. Sitzt etwas ein paar Millimeter daneben, rückst du es im Feld "Objekt" mit "X" zurecht.

Die Wochentage sind sieben kleine Texte in Barlow, fett, Größe 6. Ihre Mitten liegen bei 27, 53, 79, 105, 131, 157 und 183 mm. "So" bekommt Rot, `#c8452f`, die anderen Grau, `#6d7a86`.

### Einunddreißig Tage in sieben Texten

Jetzt kommt der Teil, vor dem sich alle fürchten. Einunddreißig Zahlen einzeln zu setzen dauert, und am Ende tanzen sie. Schreib deshalb eine ganze Spalte auf einmal:

1. Setz einen neuen Text unter "Mo", 199 mm von oben, und schalt "Mittig" ein.
2. Schreib 1, 8, 15, 22 und 29 untereinander, jede Zahl in eine eigene Zeile.
3. Stell "Größe" auf 7,2 und "Zeilenabstand" auf 2,50.

<!-- bild: pro-kalender-rechner-spalte | Alle Montage in einem Text. Der Zeilenabstand sorgt für die Reihen -->

7,2 mal 2,5 sind 18. Jede Zahl steht damit genau 18 mm unter der vorigen, und das ist die Höhe einer Woche. Mach es mit den anderen sechs Tagen genauso. Die Sonntage werden rot.

<!-- bild: pro-kalender-rechner-zahlen | Sieben Texte, alle Tage. Verrutschen kann hier nichts mehr -->

> [!warning] Bei 2,50 ist Schluss
> Mehr Zeilenabstand gibt der Regler nicht her. Sollen die Wochen höher werden, musst du die Zahlen größer machen: Größe 8 ergibt höchstens 20 mm.

### Linien und Feiertage

Fünf dünne Linien trennen die Wochen. Zieh die erste von 14 bis 196 mm in der Höhe 188 und die übrigen je 18 mm tiefer. Farbe `#b9c4cc`, Stärke 0,3.

Feiertage bekommen einen Ring: "Kreis" mit 9,2 mm Durchmesser, Linie in `#e0a21f`, 0,7 stark. Darunter steht in Größe 3, was gefeiert wird. 2027 liegen Karfreitag, Ostern und Ostermontag am 26., 28. und 29. März.

<!-- bild: pro-kalender-rechner-raster | Unter jeder Zahl ist noch Platz für einen Zahnarzttermin -->

Geburtstage machst du genauso, nur in einer anderen Farbe. Dann sieht man auf einen Blick, wofür es Kuchen gibt.

## Drucken

Exportier das Blatt als "PNG". Die Datei weiß, dass sie 210 mal 297 mm groß ist. Wähl im Druckfenster A4 und 100 %. Ein weißer Rand, den dein Drucker lässt, kostet oben einen Streifen Himmel. Den vermisst niemand.

Auf Papier mit 160 Gramm hängt das Blatt glatt an der Wand, und du kannst mit Bleistift darauf schreiben. Von glänzendem Fotopapier lässt sich nichts wieder wegradieren.

## Der nächste Monat

Lass das fertige Blatt, wie es ist, und arbeite in einer Kopie weiter:

1. Dupliziere das Bild über sein Menü in der Seitenleiste und nenn es "April".
2. Leg für das neue Motiv eine Ebene an und blende den März aus.
3. Ändere den Monatsnamen und tausch in jeder Spalte die Zahlen aus.

Der April 2027 beginnt an einem Donnerstag. Die ersten drei Spalten haben dann oben keine Zahl. Lass in diesen Texten die erste Zeile leer, dann rutscht nichts.

<!-- bild: pro-kalender-ipad-april | Der April am iPad. Montag bis Mittwoch beginnen mit einer leeren Zeile -->

| Monat | Beginnt am | Tage |
| --- | --- | --- |
| April 2027 | Donnerstag | 30 |
| Mai 2027 | Samstag | 31 |
| Juni 2027 | Dienstag | 30 |
| Juli 2027 | Donnerstag | 31 |

> [!tip] Am iPad
> Mal die Motive am iPad mit dem Stift und setz die Zahlen am MacBook. Sind beide Geräte mit deinem Sync-Dienst verbunden, arbeiten sie am selben Bild, und du musst nichts hin und her schicken.

Beginnt ein langer Monat am Samstag oder Sonntag, braucht er sechs Wochen. Der Mai ist so einer. Schreib die 31 dann mit in die Zeile der 24, also "24/31". So machen es die Kalender aus dem Laden auch, wenn ihnen der Platz ausgeht.

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Zeilenabstand | Wie weit zwei Zeilen eines Textes auseinanderstehen, als Vielfaches der Größe |
| Spaltentext | Ein Text, der eine ganze Spalte füllt |
| "Neue Konstruktion" | Eigene Ebene für Text und Linien, getrennt vom Gemalten |
| Vorlage | Ein fertiges Blatt, das du kopierst und nur noch anpasst |

## Üben

### Aufgabe 1: Dein Geburtstagsmonat

Mach aus dem Blatt den Monat, in dem du Geburtstag hast, und mal ein Motiv dazu, das nur zu dir passt.

**Tipp:** Schreib dir zuerst auf einen Zettel, welche Zahlen unter welchem Wochentag stehen. Dann tippst du nur noch ab.

### Aufgabe 2: Nummer der Woche

Setz links neben jede Reihe klein die Kalenderwoche.

**Tipp:** Auch das ist nur ein einziger Text mit fünf Zeilen. Wähl eine kleinere Größe und rechne den Zeilenabstand neu aus, damit weiter 18 mm herauskommen. Reicht der Regler nicht, nimmst du fünf einzelne Texte.

### Aufgabe 3: Das ganze Jahr

Bring zwölf Monate auf ein einziges A4-Blatt im Querformat, ganz ohne Bild.

**Tipp:** Vier Monate nebeneinander, drei untereinander. Baust du den ersten Monat aus Spaltentexten, kannst du ihn elfmal duplizieren und nur die Zahlen austauschen.
