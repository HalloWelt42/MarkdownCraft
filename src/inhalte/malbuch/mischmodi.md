---
titel: Mischmodi
untertitel: Aus einem sonnigen Dorf wird eine Mondnacht
teil: Ordnen
icon: 🌙
reihenfolge: 2
---
Normalerweise deckt eine Ebene zu, was unter ihr liegt. Wie ein Blatt Papier. Ein Mischmodus ändert das: Die Farben beider Ebenen werden miteinander verrechnet, Punkt für Punkt. Dann ist die obere Ebene eher eine getönte Scheibe, eine Lampe oder ein Eimer Farbe, der die Struktur darunter stehen lässt.

Das klingt nach Mathematik, und das ist es auch. Rechnen muss aber nur die App. Du nimmst ein Dorf am Mittag und machst Nacht daraus, ohne einen einzigen Strich am Dorf zu ändern.

<!-- bild: mischmodi-ipad-fertig | Dasselbe Dorf, zwölf Stunden später -->

## Wo der Modus steht

Öffne das Feld "Ebenen". Unter der Liste und dem Regler "Deckkraft" steht "Modus". Er gilt immer für die Ebene, die gerade gewählt ist, und bestimmt, wie sie sich mit allem mischt, was unter ihr liegt. Bei einer neuen Ebene steht dort "Normal".

Du kannst den Modus jederzeit wechseln. An deinen Strichen ändert sich nichts, und "Normal" bringt alles zurück. Ausprobieren kostet also nichts.

## Das Dorf bei Tag

Für die Übung reicht ein einfaches Bild mit klaren Flächen. So ist das Dorf gebaut:

- Hintergrund `#bfe3f2`, das ist der Himmel
- Ebene "Hügel" in zwei Grüntönen, `#a3cc8a` und `#7fb069`
- Ebene "Häuser" mit Straße, Wänden, Dächern, Fenstern und Laterne

Alle Flächen sind mit "Rechteck" und "Lasso" aus dem Werkzeug "Auswahl" umfahren und mit "Auswahl füllen" gefärbt. Wie du Ebenen und Hintergrund anlegst, steht im Kapitel [Ebenen und Gruppen](/~hilfe/malbuch-ebenen).

<!-- bild: mischmodi-ipad-tag | Mittags um zwölf. Alle schlafen, aber das ändert sich gleich -->

## Die Nacht hereinholen

1. Leg ganz oben eine neue Ebene an und nenn sie `Nacht`.
2. Stell die Farbe `#34479a` ein, ein kräftiges Blau.
3. Wähl links "Auswahl", dann unten in der Leiste "Alles auswählen" und "Auswahl füllen". Danach hebst du die Auswahl mit "Auswahl aufheben" auf.

<!-- bild: mischmodi-ipad-normal | Im Modus "Normal" ist das Dorf weg. Es liegt noch da, nur eben unter einer blauen Wand -->

4. Stell im Feld "Ebenen" den "Modus" auf "Multiplizieren".

<!-- bild: mischmodi-ipad-multiplizieren | Ein Klick später ist es Nacht. Auch der Himmel ist mitgegangen -->

Multiplizieren kann nur dunkler machen. Stell dir vor, du schaust durch eine blaue Scheibe: Weißes sieht blau aus, Buntes wird dunkler und blauer, Schwarzes bleibt schwarz. Die Unterschiede zwischen den Häusern bleiben erhalten, darum erkennst du noch alles.

> [!note] Welche Farbe für die Nacht?
> Je heller die Farbe auf der Ebene "Nacht" ist, desto heller bleibt dein Bild. Weiß ändert beim Multiplizieren gar nichts, Schwarz macht alles schwarz. Nimm ein mittleres Blau, dann ist die Nacht dunkel, aber nicht zappenduster.

## Lichter an

Jetzt sollen Fenster leuchten. Sie dürfen nicht unter der blauen Scheibe liegen, sonst werden sie auch dunkel.

1. Neue Ebene `Licht` über "Nacht". Der Modus bleibt "Normal".
2. Füll neun der zwölf Fenster mit `#ffd166`. Ein paar Leute schlafen immer schon.
3. Die Laterne bekommt `#fff0b8`.
4. Neue Ebene `Mond`: ein Kreis in `#fdf3cf` und ein paar Punkte mit dem "Fineliner" in Weiß.

<!-- bild: mischmodi-ipad-lichter | Die Fenster sind hell, aber sie leuchten noch nicht. Es sieht aus wie gelbes Papier -->

Was fehlt, ist der Schein. Licht hört am Fensterrahmen nicht auf, es streut in die Umgebung.

1. Neue Ebene `Schein`, ganz oben.
2. Nimm den "Airbrush weich", Größe 330, Farbe `#e08a2e`.
3. Kreis ein paarmal um den Kopf der Laterne. Mit Größe 170 kommt ein kleiner Kringel auf jedes helle Fenster, mit Größe 110 ein flaches Oval auf die Straße unter der Laterne.

<!-- bild: mischmodi-ipad-schein-normal | Im Modus "Normal": Der Airbrush liegt wie Nebel vor der Lampe und macht sie trüber -->

4. Stell den Modus dieser Ebene auf "Negativ multiplizieren".

<!-- bild: mischmodi-ipad-schein-negativ | Mit "Negativ multiplizieren": Die Fenster bleiben hell, die Umgebung bekommt Licht ab -->

"Negativ multiplizieren" ist das Gegenstück zu "Multiplizieren". Es kann nur heller machen. Was schon hell ist, bleibt hell, was dunkel ist, bekommt Farbe dazu. So verhält sich Licht, wenn zwei Lampen auf dieselbe Wand scheinen.

<!-- bild: mischmodi-ipad-ebenen | Der ganze Stapel. Unter jedem Namen steht der Modus der Ebene -->

### Dämmerung in einem Zug

Weil die Nacht eine eigene Ebene ist, kannst du die Uhr zurückdrehen. Wähl "Nacht" und schieb "Deckkraft" auf 60 %.

<!-- bild: mischmodi-ipad-daemmerung | Halb neun am Abend. Ein einziger Regler, und die Uhrzeit stimmt -->

> [!warning] Es passiert nichts?
> Schau nach, welche Ebene gewählt ist. Der Modus mischt nur mit dem, was darunter liegt. Auf einer leeren Ebene oder ganz unten über weißem Papier siehst du von "Multiplizieren" keinen Unterschied, und das ist richtig so.

## Ein Dach umfärben

Modi können noch etwas: Farbe tauschen und die Zeichnung stehen lassen. Das rote Dach hat Ziegel, und du möchtest ein grünes, ohne die Ziegel neu zu zeichnen.

<!-- bild: mischmodi-rechner-dach-vorher | Das Dach mit seinen Ziegeln -->

Leg eine Ebene `Neues Dach` an, umfahre das Dach mit dem "Lasso" und füll es mit `#2f8f83`. Im Modus "Normal" sind die Ziegel verschwunden.

<!-- bild: mischmodi-rechner-dach-normal | Normal deckt zu -->

Stell den Modus auf "Farbton". Jetzt kommt von deiner Ebene nur noch, welche Farbe es ist. Wie hell und wie kräftig, bestimmt weiter das alte Dach.

<!-- bild: mischmodi-rechner-dach-farbton | Farbton tauscht die Farbe, jeder Ziegel bleibt -->

Dieselbe Idee gibt es in vier Spielarten. Eine Farbe besteht aus Farbton, Sättigung und Helligkeit, und die vier Modi am Ende der Liste nehmen davon jeweils nur einen Teil von oben:

| Modus | Von deiner Ebene kommt | Gut für |
| --- | --- | --- |
| "Farbton" | nur die Farbe selbst | Buntes umfärben |
| "Sättigung" | nur, wie kräftig sie ist | Farben beruhigen oder aufdrehen |
| "Farbe" | Farbton und Sättigung | graue Zeichnungen und alte Bilder bunt machen |
| "Luminanz" | nur die Helligkeit | Licht und Schatten neu setzen, ohne die Farben zu ändern |

> [!note] Grau bleibt grau
> "Farbton" braucht unten eine echte Farbe. Auf Weiß, Grau und Schwarz tut er nichts. Nimm dort "Farbe".

### Schatten, die zum Haus passen

Unter jedem Dach fehlt noch ein Schatten. Du könntest für jede Wand einen eigenen dunkleren Ton suchen. Oder du legst eine Ebene `Schatten` an, füllst schmale Streifen unter den Dächern mit `#8f97b8` und stellst "Multiplizieren" ein. Eine Farbe reicht dann für alle drei Häuser.

<!-- bild: mischmodi-rechner-schatten | Eine Schattenfarbe, drei passende Schatten: auf Gelb, auf Weiß und auf Rosa -->

## Alle siebzehn auf einen Blick

Hier liegt über der rechten Hälfte jedes Bildchens dasselbe Orange, `#e8863a`. Nur der Modus ist jedes Mal ein anderer. Achte darauf, was mit der weißen Sonne, dem schwarzen Baum und dem blauen Himmel passiert.

<!-- bild: mischmodi-rechner-tafel | Siebzehn Ebenen mit demselben Orange. Die kleine Landschaft darunter ist eine gerechnete Vorlage -->

Du musst dir keine siebzehn Rezepte merken. Fünf Familien genügen.

| Das Bild wird | Modi | Merksatz |
| --- | --- | --- |
| dunkler | "Multiplizieren", "Abdunkeln", "Nachbelichten" | Weiß tut nichts. Für Schatten und Nacht |
| heller | "Negativ multiplizieren", "Aufhellen", "Abwedeln", "Addieren" | Schwarz tut nichts. Für Licht, Feuer und Schein |
| kräftiger | "Ineinanderkopieren", "Weiches Licht", "Hartes Licht" | Helles heller, Dunkles dunkler. Für Stimmung und Struktur |
| verkehrt | "Differenz", "Ausschluss" | Zieht Farben voneinander ab. Für Effekte und zum Vergleichen |
| neu getönt | "Farbton", "Sättigung", "Farbe", "Luminanz" | Nimmt nur einen Teil der Farbe |

Innerhalb einer Familie unterscheidet sich vor allem die Stärke. "Addieren" und "Abwedeln" werden schnell gleißend weiß, "Negativ multiplizieren" bleibt sanft. "Nachbelichten" brennt die Farben richtig ein, "Multiplizieren" legt nur einen Schatten darüber.

> [!note] Zu viel des Guten?
> Fast jeder Modus sieht mit 100 % Deckkraft übertrieben aus. Such erst den Modus aus und nimm dann die Deckkraft zurück, bis es natürlich wirkt.

"Differenz" hat einen praktischen Nebenberuf. Zwei gleiche Bilder übereinander ergeben damit reines Schwarz. Bleibt irgendwo etwas Farbiges stehen, unterscheiden sie sich genau dort.

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Mischmodus | Die Rechenart, mit der eine Ebene sich mit denen darunter mischt |
| Multiplizieren | Wird dunkler, wie eine getönte Scheibe |
| Negativ multiplizieren | Wird heller, wie eine zweite Lampe |
| Farbton | Welche Farbe es ist, ohne Rücksicht auf hell und kräftig |
| Sättigung | Wie kräftig eine Farbe ist, von Grau bis knallig |
| Luminanz | Wie hell eine Farbe wirkt |

### Aufgabe 1: Sonnenuntergang

Nimm ein Bild mit Himmel und lass die Sonne untergehen. Eine Ebene in Orange und ein Modus genügen.

**Tipp:** Fang mit `#f0a060` und "Multiplizieren" an. Wird es zu dunkel, versuch "Weiches Licht" oder nimm die Deckkraft zurück.

### Aufgabe 2: Lagerfeuer

Mal ein kleines Feuer auf dunklem Grund und drei Leute, die darum sitzen. Ihr Gesicht und ihre Hände sollen vom Feuer angeleuchtet sein.

**Tipp:** Zwei Ebenen im Modus "Negativ multiplizieren": eine große, schwache in Dunkelorange und darüber eine kleine, kräftige in Gelb. Der Schein sitzt nur auf der Seite, die zum Feuer zeigt.

### Aufgabe 3: Großmutters Bild wird bunt

Zeichne etwas nur mit Grautönen, zum Beispiel eine Teekanne. Koloriere sie danach auf einer eigenen Ebene.

**Tipp:** Der Modus heißt "Farbe". Mit "Farbton" passiert auf Grau nichts. Die Farbe darf ruhig etwas über den Rand gehen, das räumst du hinterher mit dem Radierer auf.

### Aufgabe 4: Vier Tageszeiten

Mal eine Straße bei Tag und zeig sie viermal: Morgen, Mittag, Abend, Nacht. Die Straße selbst bleibt unverändert, nur Ebenen darüber wechseln.

**Tipp:** Leg für jede Tageszeit eine Gruppe an und blende immer nur eine ein. Morgens ist das Licht rosa und schwach, mittags brauchst du nichts, abends Orange, nachts Blau.
