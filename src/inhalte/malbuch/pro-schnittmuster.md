---
titel: Ein Schnittmuster
untertitel: Eine kleine Buchtasche in echter Größe, mit Nahtzugabe, Stoffbruch und Zuschneideplan
teil: Projekte
icon: 🧵
reihenfolge: 9
---
Stoff verzeiht wenig. Ein falscher Strich auf dem Bildschirm ist mit einem Fingertipp weg, ein falscher Schnitt im Lieblingsstoff bleibt für immer. Deshalb zeichnen Schneiderinnen zuerst auf Papier, und du zeichnest jetzt für das Papier.

Am Ende kommt ein A4-Blatt aus dem Drucker, das du ausschneidest und direkt auf den Stoff legst. Daraus wird eine Tasche von 30 mal 23 cm, gerade richtig für zwei Bücher und einen Apfel.

<!-- bild: pro-schnittmuster-rechner-fertig | Das fertige Schnittteil. Gedruckt mit 100 % stimmt jeder Zentimeter -->

## Was ein Schnittmuster weiß

Auf dem Blatt stecken zwei Linien, die man nicht verwechseln darf:

- **Schnittlinie:** Hier fährt die Schere entlang. Sie ist durchgezogen.
- **Nahtlinie:** Hier läuft die Nähmaschine. Sie ist gestrichelt.

Dazwischen liegt die Nahtzugabe. Ohne diesen Streifen säße die Naht genau auf der Stoffkante, und beim ersten schweren Buch wäre die Tasche keine Tasche mehr.

| Stelle | Zugabe | Warum |
| --- | --- | --- |
| Seite und Boden | 1 cm | Platz für die Naht |
| Oben | 3 cm | Der Rand wird zweimal nach innen geschlagen |

### Nur die Hälfte zeichnen

Die Tasche ist links und rechts gleich. Du zeichnest deshalb nur eine Hälfte. Beim Zuschneiden faltest du den Stoff, legst die gerade Kante an die Falte und schneidest durch beide Lagen. Aufgeklappt ist das Teil ganz, und beide Seiten sind garantiert gleich.

Diese Falte heißt Stoffbruch. Sie hat noch einen Vorteil: Ein Teil von 32 cm Breite passt so auf ein Blatt von 21.

## Das Blatt vorbereiten

1. Leg eine Leinwand mit 2100 mal 2970 an, also A4 hoch.
2. Stell im Feld "Objekt" die Einheit auf "Zentimeter" und "1 cm sind" auf 100 Pixel.
3. Schalte im Feld "Raster" "Quadrate" ein, "Abstand" 50. Ein Kästchen ist dann einen halben Zentimeter groß.

Lass ringsum mindestens einen Zentimeter frei. Bis ganz an die Papierkante kommt kaum ein Drucker.

## Das Taschenteil

Die Hälfte ist fast ein Rechteck. Nur die Ecke unten rechts soll rund sein, denn in spitzen Ecken sammeln sich Krümel. Die "Rundung" eines Rechtecks gilt aber für alle vier Ecken. Mit einem kleinen Trick bekommst du trotzdem genau eine.

### Drei Rechtecke werden eins

Fang mit der Schnittlinie an, gefüllt mit `#f6d9a8`:

1. Zeichne ein Rechteck von 16 mal 27 cm und gib ihm "Rundung" 5.
2. Leg ein zweites darüber, genauso breit, aber unten 5 cm kürzer. Es füllt die beiden oberen Ecken auf.
3. Leg ein drittes darüber, genauso hoch, aber rechts 5 cm schmaler. Es füllt die Ecke unten links.

<!-- bild: pro-schnittmuster-rechner-drei | Drei Rechtecke übereinander. Nur unten rechts schaut die Rundung noch heraus -->

Wähl alle drei aus und tippe in der Leiste auf "Vereinen".

<!-- bild: pro-schnittmuster-rechner-vereint | Eine Form, drei gerade Ecken und eine runde -->

### Die Nahtlinie

Die zweite Form entsteht genauso, nur kleiner: 15 mal 23 cm, "Rundung" 4, gefüllt mit `#fffaf0`. Sie beginnt links an derselben Kante, 3 cm unter dem oberen Rand. Stell danach "Strichart" auf "Gestrichelt".

<!-- bild: pro-schnittmuster-rechner-naht | Der farbige Streifen ist die Nahtzugabe. Links fehlt er, denn dort liegt die Falte -->

> [!note] Warum 5 und 4?
> Die äußere Ecke hat 1 cm mehr Radius als die innere. Nur so bleibt der Streifen auch in der Kurve überall gleich breit. Bei gleichen Radien wäre er in der Ecke zu dick.

Sperr die Ebene jetzt. Alles Weitere kommt auf eine neue Konstruktion mit dem Namen "Zeichen".

## Die Zeichen der Schneiderei

Jedes Schnittmuster spricht dieselbe kleine Sprache:

| Zeichen | Bedeutung | So zeichnest du es |
| --- | --- | --- |
| Rote Linie mit Pfeilen zur Kante | Stoffbruch, hier nicht schneiden | Linie mit "Strichpunkt", dazu ein Linienzug mit "Pfeil" "An beiden Enden" |
| Langer Doppelpfeil | Fadenlauf | Linie mit "Pfeil" "An beiden Enden" |
| Gepunktete Linie oben | Erste Falte des Saums | Linie mit "Gepunktet", 1 cm unter der Kante |
| Zwei kurze Striche | Hier sitzt der Träger | Zwei Linien im Abstand von 2,5 cm |

<!-- bild: pro-schnittmuster-rechner-zeichen | Links der Stoffbruch, rechts der Fadenlauf, oben zwei Striche für den Träger -->

Der Fadenlauf ist wichtiger, als er aussieht. Er zeigt, wie der Stoff gewebt ist, und muss gerade zur Webkante liegen. Schneidest du schräg, hängt die Tasche nach dem ersten Einkauf wie ein müdes Ohr.

### Maße und Prüffeld

Nimm "Maß" und zieh einmal quer und einmal von oben nach unten über die Nahtform. Die Zahl schreibt MarkdownCraft selbst. Sie zeigt 15 und 23 cm, also die fertige Größe ohne Zugabe.

<!-- bild: pro-schnittmuster-rechner-masse | Die Maße zeigen die halbe fertige Tasche -->

Dann kommt das unscheinbarste und nützlichste Teil: ein Quadrat von genau 5 mal 5 cm. Nach dem Drucken legst du ein Lineal daran. Stimmt es, stimmt alles.

> [!warning] Erst messen, dann schneiden
> Ist das Quadrat nur 4,8 cm groß, hat der Drucker die Seite verkleinert. Wähl im Druckfenster 100 % oder "Tatsächliche Größe" und druck noch einmal. Vier Prozent klingen harmlos, aber die Tasche wird über einen Zentimeter schmaler, und das Buch bleibt draußen.

### Beschriften

Schreib auf das Teil, was es ist und wie oft man es braucht: "Vorder- und Rückseite, 2 x im Stoffbruch zuschneiden". In drei Wochen weißt du es sonst nicht mehr.

Texte entlang einer Kante drehst du mit "Winkel" 90. Danach rückst du sie im Feld "Objekt" mit "X" und "Y" an ihren Platz.

> [!note] Schriftgrößen in Millimetern
> Stell zum Beschriften die Einheit auf "Millimeter" mit 10 Pixeln. 5,5 mm liest sich leichter als 0,55 cm. Die Zeichnung bleibt dabei, wie sie ist.

## Der Zuschneideplan

Wie viel Stoff musst du kaufen? Dafür legst du alle Teile verkleinert auf ein gezeichnetes Stück Stoff.

Leg ein neues Bild mit 1750 mal 1375 an und stell "1 cm sind" auf 25. Das Blatt ist jetzt ein Stoff von 70 mal 55 cm. Darauf liegen:

- zwei ganze Taschenteile, je 32 mal 27 cm
- zwei Träger, je 60 mal 10 cm

Das Taschenteil baust du wieder mit "Vereinen", diesmal aus zwei Rechtecken. Das zweite Teil ist eine Kopie. Tippe auf "Duplizieren" und trag bei "X" 36 ein.

<!-- bild: pro-schnittmuster-rechner-kopie | Zwischen den Teilen bleiben 2 cm Luft für die Schere -->

<!-- bild: pro-schnittmuster-rechner-plan | Der ganze Einkaufszettel auf einem Bild: 70 mal 55 cm Stoff -->

> [!tip] Am iPad
> Schieb die Teile mit dem Finger hin und her, bis möglichst wenig übrig bleibt. Das ist wie ein Puzzle, bei dem du Geld sparst.

<!-- bild: pro-schnittmuster-ipad-puzzle | Andere Ordnung, 60 mal 64 cm. Gespart ist diesmal nichts, aber jetzt weiß man es -->

## Drucken und nähen

Exportier das Schnittteil als "PNG". MarkdownCraft schreibt die Größe von 21 mal 29,7 cm in die Datei, der Drucker muss sich nur daran halten.

1. Drucken, Prüffeld messen, an der äußeren Linie ausschneiden.
2. Stoff falten, das Papier mit der roten Linie an die Falte legen, feststecken und zweimal zuschneiden.
3. Jeden Träger der Länge nach zur Mitte falten, noch einmal zusammenklappen und an den Kanten entlang nähen. Er ist jetzt 2,5 cm breit.
4. Beide Taschenteile rechts auf rechts legen, also mit den schönen Seiten nach innen. Seiten und Boden auf der gestrichelten Linie nähen.
5. Oben 1 cm und dann 2 cm nach innen schlagen, die Träger an den Strichen einschieben und rundherum festnähen.
6. Wenden, bewundern, Apfel hinein.

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Schnittlinie | Linie, an der die Schere entlangfährt |
| Nahtlinie | Linie, auf der genäht wird |
| Nahtzugabe | Der Streifen zwischen Schnitt und Naht |
| Stoffbruch | Die Falte im Stoff, an die ein halbes Teil gelegt wird |
| Fadenlauf | Richtung, in der die langen Fäden des Stoffs laufen |
| Prüffeld | Quadrat mit bekannter Größe zum Nachmessen |

### Aufgabe 1: Eine Innentasche

Zeichne ein aufgesetztes Fach von 12 mal 14 cm fertiger Größe, mit 1 cm Zugabe an drei Seiten und 2 cm oben.

**Tipp:** Das Schnittteil ist 14 mal 17 cm groß. Zeichne die Nahtform zuerst, dann siehst du sofort, wohin die Zugabe gehört.

### Aufgabe 2: Ein Kissenbezug

Zeichne einen Zuschneideplan für ein Kissen von 40 mal 40 cm. Hinten überlappen sich zwei Teile, damit man das Kissen hineinstecken kann.

**Tipp:** Vorn brauchst du ein Teil von 42 mal 42 cm, hinten zwei von 42 mal 28 cm. Rechne nach, wie weit sie sich überlappen, wenn jedes einen Saum bekommt.

### Aufgabe 3: Die Tasche in groß

Mach die Tasche 38 cm breit und 40 cm hoch. Das passt nicht mehr auf ein Blatt.

**Tipp:** Verteil das Teil auf mehrere Seiten, die sich 1 cm überlappen. Setz auf jede Klebekante ein Dreieck, das auf der Nachbarseite sein Gegenstück hat.
