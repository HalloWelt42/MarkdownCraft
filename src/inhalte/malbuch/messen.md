---
titel: Messen
untertitel: Aus einem Zimmerplan alle Maße holen, die niemand drangeschrieben hat
teil: Konstruieren
icon: 📏
reihenfolge: 7
---
Auf dem Plan steht genau eine Zahl: 5,00 m. Du willst aber wissen, wie breit die Tür ist, wie viel Bodenbelag du brauchst und ob der neue Schrank hineinpasst. Mit einer einzigen bekannten Länge kannst du alles andere ausmessen, ohne einmal unters Bett zu kriechen.

<!-- bild: messen-rechner-plan | Der Plan aus dem Mietvertrag. Eine Zahl muss reichen -->

"Messen" ist ein eigenes Werkzeug in der Leiste links. Es verändert nichts am Bild. Du kannst also nach Herzenslust messen, kaputt geht dabei nichts.

## Der Plan kommt aufs Blatt

Füg den Plan als Bild ein, zum Beispiel ein Foto oder einen Scan. Wie das geht, steht unter [Bilder, SVG, Vorlagen, Referenz](/~hilfe/malbuch-einfuegen). Hast du gerade keinen zur Hand, zeichne das Zimmer nach dem Bild oben ab, das ist gleich eine gute Übung.

Sperr danach die Ebene mit dem Plan: Öffne das Feld "Ebenen", wähl sie aus und tippe auf "Sperren". Dann verrutscht nichts mehr.

> [!warning] Schräg fotografiert heißt schief gemessen
> Halte die Kamera gerade über den Plan. Bei einem schrägen Foto ist hinten alles kürzer als vorn, und dann stimmt nur ein Teil der Maße. Ein Scan ist besser als ein Foto.

## Den Maßstab finden

Die App weiß noch nicht, wie groß ein Meter auf deinem Plan ist. Das bringst du ihr mit der einen bekannten Länge bei.

### Schritt 1: In Pixeln messen

1. Wähl "Konstruktion", öffne "Objekt" und stell die "Einheit" auf "Pixel".
2. Wähl "Messen" in der Leiste links.
3. Zieh vom einen Ende der bekannten Strecke zum anderen.

<!-- bild: messen-rechner-pixel | Die 5 Meter sind auf dem Blatt 1.200 Pixel lang -->

Unten steht die "Länge", hier 1.200 px. Schreib sie dir auf.

> [!info] Am MacBook
> Halte beim Ziehen `Umschalt`, dann bleibt die Strecke genau waagrecht oder senkrecht.

> [!tip] Am iPad
> Zoome mit zwei Fingern heran, bis du das Ende der Linie gut siehst. Je größer du es siehst, desto genauer triffst du es.

### Schritt 2: Teilen

Teile die Pixel durch die Meter: 1200 : 5 = 240. Ein Meter ist auf diesem Plan also 240 Pixel lang.

Nimm die längste Strecke, deren Maß du kennst. Liegst du bei 5 Metern um zwei Pixel daneben, merkt das niemand. Bei einer 40 cm langen Strecke wäre derselbe Fehler mehr als zehnmal so schlimm.

### Schritt 3: Eintragen

Geh zurück zu "Konstruktion" und "Objekt". Stell die "Einheit" auf "Meter" und trag bei "1 m sind" 240 ein.

<!-- bild: messen-rechner-meter | Ganz unten im Feld stehen Einheit und Maßstab -->

### Schritt 4: Nachprüfen

Miss die bekannte Strecke noch einmal. Jetzt müssen ungefähr 5 m dastehen. Zeigt die App 4,998 m, ist alles in Ordnung, das sind zwei Millimeter. Stehen da 4,8 m, hast du dich verrechnet oder ein Ende verfehlt.

## Strecken messen

Für eine einzelne Strecke ziehst du von Punkt zu Punkt.

<!-- bild: messen-ipad-tuer | Die Tür ist 0,9 m breit -->

In der Leiste unten stehen vier Werte:

| Wert | Bedeutung |
| --- | --- |
| Länge | Der direkte Weg zwischen beiden Punkten |
| Breite | Wie weit sie waagrecht auseinanderliegen |
| Höhe | Wie weit sie senkrecht auseinanderliegen |
| Winkel | Die Richtung der Strecke, 0° zeigt nach rechts, 90° nach oben |

Einen runden Tisch misst du genauso: quer durch die Mitte, von Rand zu Rand. Bei diesem kommen 1,1 m heraus.

> [!note] Und gleich die nächste
> Ziehst du noch eine Strecke, ist die alte weg und die App misst neu. Ganz aufräumen kannst du mit dem Kreuz in der Leiste unten, es heißt "Zurücksetzen". Am MacBook geht auch `Esc`.

Miss immer an derselben Seite der Linien, also von Innenkante zu Innenkante oder von Mitte zu Mitte. Dicke Wände schummeln sonst ein paar Zentimeter dazu.

## Winkel und Wege

Statt zu ziehen, kannst du auch Punkt für Punkt tippen. Ab dem dritten Punkt steht an jeder Ecke der Winkel, und die "Länge" zählt alle Strecken zusammen.

<!-- bild: messen-ipad-winkel | Die schräge Wand steht im Winkel von 135 Grad zur oberen -->

Mit einem zweiten Tipp auf den letzten Punkt hörst du auf. So findest du auch heraus, wie lang ein Kabel sein muss, das an drei Wänden entlangläuft.

> [!info] Am MacBook
> Die Rücktaste nimmt den letzten Punkt zurück. `Esc` beendet die Messung, ein zweites `Esc` räumt sie weg.

> [!tip] Vertippt?
> "Rückgängig" nimmt den letzten Punkt weg, am iPad auch der Tipp mit zwei Fingern. Ist die Messung schon abgeschlossen, gilt "Rückgängig" wieder der Zeichnung.

## Die Fläche

Wie viel Boden hat das Zimmer? Tippe alle Ecken der Reihe nach an und zum Schluss noch einmal auf die erste. Dann schließt sich der Umriss.

<!-- bild: messen-rechner-flaeche | Sieben Ecken, 16,27 Quadratmeter -->

- Die "Fläche" sagt dir, wie viel Bodenbelag du brauchst. Rechne ein Zehntel für den Verschnitt dazu, dann sind es hier rund 18 m².
- Der "Umfang" ist die Länge aller Wände, 17,292 m. Zieh die Tür ab, und du weißt, wie viel Fußleiste du kaufen musst: rund 16,4 m.

Im Bild siehst du auch, wie genau die Sache ist. Statt 3,8 m stehen da 3,799 m. Einen Millimeter daneben liegt jeder Finger, und kein Maler der Welt streicht genauer.

> [!note] Immer außen herum
> Geh die Ecken der Reihe nach ab, ohne dass sich der Umriss selbst kreuzt. Aus Versehen wird sonst eine Acht daraus. Die App zählt dann beide Schlaufen zusammen, dein Zimmer ist das aber nicht.

## Passt der Schrank?

Der Maßstab gilt auch für alles, was du neu zeichnest. Also stellen wir den Schrank einfach hinein.

1. Öffne das Feld "Ebenen" und leg mit "Neue Konstruktion" eine eigene Ebene an.
2. Zeichne ein Rechteck und trag die echten Maße ein: "Breite" 0,6 m, "Höhe" 1,8 m.
3. Schieb es dahin, wo der Schrank stehen soll.

<!-- bild: messen-rechner-schrank | Der Schrank von oben. Gewicht: null -->

Jetzt misst du, was übrig bleibt. Zwischen der offenen Tür und dem Schrank sind es 1,32 m.

<!-- bild: messen-rechner-platz | Hier kommt man auch mit einem vollen Wäschekorb durch -->

Gefällt dir der Platz nicht, schieb den Schrank woandershin. Das geht deutlich leichter als in echt.

## Eigene Figuren mit einem Tipp messen

Was du selbst konstruiert hast, musst du nicht Punkt für Punkt abtippen. Schalte in der Leiste unten auf "Form oder Fläche" um.

<!-- bild: messen-rechner-form | Ein Tipp in den Schrank: 1,08 Quadratmeter -->

| Du tippst auf | Du bekommst |
| --- | --- |
| eine Kante | Länge, Breite, Höhe und Winkel |
| den Rand eines Kreises | Durchmesser, Radius, Umfang und Fläche |
| in eine geschlossene Fläche | Fläche und Umfang |

Auf dem Plan selbst geht das nicht. Er ist ein Bild aus Pixeln, und die App weiß nicht, dass die dunklen Streifen Wände sein sollen. Sie meldet dann: "Hier ist keine Form zum Messen." Mit "Punkt für Punkt" misst du dort weiter.

## Messen oder "Maß"?

Beides klingt gleich, ist aber für Verschiedenes da. "Messen" zeigt dir einen Wert und vergisst ihn wieder. "Maß" in der Konstruktion zeichnet einen Pfeil mit Zahl, der im Bild bleibt und mitgedruckt wird. Wie man bemaßt, steht unter [Genaue Maße](/~hilfe/malbuch-masse).

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Maßstab | Wie viele Pixel auf dem Blatt ein echter Meter sind |
| Punkt für Punkt | Messen zwischen Stellen, die du selbst antippst |
| Form oder Fläche | Messen an deinen eigenen Figuren mit einem Tipp |
| Umfang | Einmal ganz außen herum |
| Fläche | Wie viel innen Platz hat, bei Metern in Quadratmetern |
| Verschnitt | Reste, die beim Zuschneiden übrig bleiben |

### Aufgabe 1: Das Fenster

Miss auf dem Plan, wie breit das Fenster in der linken Wand ist.

**Tipp:** Das Fenster ist das dünne Stück der Wand. Heraus kommen ungefähr 1,2 m.

### Aufgabe 2: Farbe kaufen

Die Wände sind 2,5 m hoch. Wie viel Quadratmeter musst du streichen?

**Tipp:** Fläche der Wände ist Umfang mal Höhe. Tür und Fenster ziehst du ab, wenn du es genau willst.

### Aufgabe 3: Dein eigenes Zimmer

Fotografiere oder zeichne einen Plan deines Zimmers. Miss in echt nur eine einzige Wand nach und hol den Rest aus dem Plan. Prüf danach zwei Maße mit dem Zollstock.

**Tipp:** Weichen beide Maße in dieselbe Richtung ab, stimmt der Maßstab nicht. Weicht nur eins ab, ist der Plan an der Stelle ungenau.

### Aufgabe 4: Ein Blatt vom Baum

Leg ein Blatt neben eine Münze und fotografiere beides genau von oben. Wie groß ist die Fläche des Blatts?

**Tipp:** Die Münze ist deine bekannte Strecke, eine Ein-Euro-Münze hat 23,25 mm Durchmesser. Stell die "Einheit" auf "Millimeter" und umrunde das Blatt mit vielen Tipps.
