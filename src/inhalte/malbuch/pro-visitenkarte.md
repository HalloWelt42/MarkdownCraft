---
titel: Visitenkarte und Logo
untertitel: Ein Logo aus Kreisen und Balken, dazu eine Karte mit Vorder- und Rückseite für die Druckerei
teil: Projekte
icon: 📇
reihenfolge: 6
---
Jona repariert Fahrräder. Seine Werkstatt heißt Morgenrad, und seine Visitenkarte ist bisher ein abgerissener Kassenzettel mit Telefonnummer. Das ändern wir jetzt.

Am Ende hast du zwei Dateien, die jede Druckerei annimmt: Vorderseite und Rückseite, 85 mal 55 mm, mit dem nötigen Rand zum Abschneiden.

<!-- bild: pro-visitenkarte-rechner-vorderseite | Die Vorderseite: halb Rad, halb Sonnenaufgang -->

<!-- bild: pro-visitenkarte-rechner-rueckseite | Die Rückseite: alles, was man zum Anrufen braucht -->

## Drei Linien, die jede Karte braucht

Gedruckt werden Karten auf große Bögen, und eine Maschine schneidet sie auseinander. Die trifft auf den Millimeter, aber nicht genauer. Deshalb malst du über den Rand hinaus und bleibst mit wichtigen Dingen davon weg.

| Rand | Lage | Wofür |
| --- | --- | --- |
| Beschnitt | 3 mm außerhalb | Farbe, die beim Schneiden wegfällt |
| Schnittkante | 85 mal 55 mm | So groß ist die fertige Karte |
| Schutzrand | 5 mm innerhalb | Schrift und Logo bleiben dahinter |

Das Blatt muss also 91 mal 61 mm groß sein.

### Blatt und Maßstab

1. Leg ein neues Bild an, öffne "Leinwand" und trag 1820 und 1220 ein. Tippe auf "Übernehmen".
2. Wähl "Konstruktion", öffne "Objekt" und trag bei "1 mm sind" 20 ein.

Jetzt ist jeder Millimeter 20 Pixel breit. Druckereien wollen mindestens 12, du liegst also gut darüber, und die Schrift wird gestochen scharf.

### Hilfslinien

Öffne das Feld "Raster" und leg acht Hilfslinien an. Bei den senkrechten trägst du 3, 88, 8 und 83 ein, bei den waagrechten 3, 58, 8 und 53.

<!-- bild: pro-visitenkarte-rechner-hilfslinien | Außen die Schnittkante, innen der Schutzrand -->

Wenn alles sitzt, schalte "Gegen Verschieben sperren" ein. Es gibt wenig Ärgerlicheres als eine Schnittkante, die heimlich gewandert ist.

### Der Hintergrund

Zeichne ein Rechteck in `#17404a` über das ganze Blatt: "X" 0, "Y" 0, "Breite" 91, "Höhe" 61, ohne Linie. Sperr danach im Feld "Ebenen" die Ebene mit "Sperren". Sonst erwischst du beim Auswählen ständig den Hintergrund statt des Logos.

## Das Logo

Ein gutes Logo erkennst du auch, wenn es so klein ist wie ein Fingernagel. Es braucht deshalb wenige, kräftige Formen. Unseres ist ein halbes Rad, das wie die Sonne über der Straße aufgeht.

Leg mit "Neue Konstruktion" eine eigene Ebene an und nenn sie "Logo". Alle Teile werden in `#e8743b` gefüllt.

### Reifen und Nabe

1. Zeichne einen Kreis mit 26 mm "Durchmesser" und in seine Mitte einen mit 21 mm.
2. Wähl beide aus und tippe auf "Abziehen". Es bleibt ein Ring.
3. In die Mitte kommt ein Kreis mit 8 mm, das ist die Nabe.

<!-- bild: pro-visitenkarte-rechner-kreise | Zwei Kreise mit demselben Mittelpunkt, kurz vor dem Abziehen -->

> [!info] Am MacBook
> Klick den ersten Kreis an und den zweiten mit gehaltener Umschalttaste.

> [!tip] Am iPad
> Was du gerade gezeichnet hast, ist schon ausgewählt. Schalte "Mehrere wählen" ein und tippe nur noch auf das andere Teil. Tippst du auf das gewählte, fällt es wieder heraus.

### Speichen

Eine Speiche läuft einmal ganz durch: ein Rechteck, 1,2 mm breit und 22,6 mm hoch. Du brauchst fünf davon mit den Winkeln 0, 30, 60, 120 und 150 Grad. Zeichne sie einfach irgendwo neben den Ring, um die Lage kümmern wir uns gleich.

<!-- bild: pro-visitenkarte-rechner-balken | Links der Speichensalat, rechts wartet das Rad -->

Zieh einen Rahmen um alles und tippe im Feld "Objekt" auf "Waagrecht zentrieren" und "Senkrecht zentrieren". Alle Teile rutschen auf denselben Mittelpunkt.

<!-- bild: pro-visitenkarte-rechner-mitte | Zwei Tipps später sitzt jede Speiche genau in der Mitte -->

Tippe dann auf "Vereinen". Aus sieben Teilen wird eine Form ohne innere Kanten. Schieb sie mit "X" 32,5 und "Y" 13 an ihren Platz.

<!-- bild: pro-visitenkarte-rechner-rad | Das Rad ist jetzt eine einzige Form -->

### Der Horizont

Zeichne ein Rechteck über die untere Hälfte. Seine Oberkante läuft genau durch die Radmitte bei 26 mm. Wähl Rad und Rechteck aus und tippe auf "Abziehen".

<!-- bild: pro-visitenkarte-rechner-deckel | Das helle Rechteck schneidet gleich die untere Hälfte weg -->

Darunter kommt die Straße: ein Rechteck in `#fbf4e6`, 46 mm breit, 1,4 mm hoch, "Rundung" 0,7, "X" 22,5 und "Y" 27,2.

<!-- bild: pro-visitenkarte-ipad-rad | Dasselbe Zeichen am iPad. Auf Weiß verschwindet die helle Straße fast, auf dunklem Grund leuchtet sie -->

> [!note] Teste dein Logo klein
> Zoome hinaus, bis die Karte so groß ist wie eine Briefmarke. Erkennst du das Rad noch, ist es gut. Siehst du nur einen orangen Fleck, sind die Speichen zu dünn.

## Der Name

Unter die Straße kommen zwei Texte in Barlow:

| Text | "Größe" | Farbe |
| --- | --- | --- |
| Morgenrad | 9 mm, "Fett" | `#fbf4e6` |
| Fahrradwerkstatt | 4,2 mm | `#f3b48f` |

Wähl beide Texte zusammen mit Rad und Straße aus und tippe auf "Waagrecht zentrieren". Die Straße ist am breitesten und steht schon in der Mitte der Karte, also richtet sich alles nach ihr.

<!-- bild: pro-visitenkarte-rechner-zentriert | Alles hat dieselbe Mitte, und nichts ragt in den Schutzrand -->

## Die Rückseite

Vorder- und Rückseite liegen im selben Bild auf verschiedenen Ebenen. So passen sie sicher zusammen, und das Logo zeichnest du nur einmal.

1. Öffne "Ebenen", wähl "Logo" und tippe auf "Duplizieren". Nenn die Kopie "Rückseite".
2. Blende "Logo" und den dunklen Hintergrund mit dem Auge aus.
3. Lösch auf der Rückseite die beiden Texte und die Straße. Nur das Rad bleibt.

<!-- bild: pro-visitenkarte-rechner-ebenen | Die Vorderseite macht Pause, gearbeitet wird auf der Rückseite -->

### Ein großes Rad als Schmuck

Gib dem Rad die blasse Farbe `#f7dcc0` und zieh es an einer Ecke groß, bis es gut halb so breit ist wie die Karte. Schieb es dann nach unten rechts, sodass es über beide Kanten hinausläuft.

<!-- bild: pro-visitenkarte-rechner-kopie | Das Rad darf über den Rand hinaus. Genau dafür ist der Beschnitt da -->

Leg ein Rechteck in `#fbf4e6` über das ganze Blatt und tippe im Feld "Objekt" auf "Nach hinten". Damit liegt es unter dem Rad.

### Name und Anschrift

Links kommen drei Texte hin, alle beginnen bei 9 mm:

- "Jona Feldkamp", fett, 7 mm, `#17404a`
- "Räder aller Art und jeden Baujahrs", 3,4 mm, `#e8743b`
- die Anschrift in vier Zeilen, 3,2 mm, `#4c6a70`, "Zeilenabstand" 1,40

<!-- bild: pro-visitenkarte-rechner-anschrift | Vier Zeilen in einem Text. So bleiben die Abstände immer gleich -->

> [!warning] Nicht kleiner als 2,5 mm
> Auf dem Bildschirm sieht kleine Schrift großzügig aus, denn die Karte ist dort viel größer als in echt. Unter 2,5 mm braucht mancher eine Lupe. Halte dir zum Vergleich ein Lineal daneben.

## Zwei Dateien für die Druckerei

1. Schalte im Feld "Raster" "Hilfslinien zeigen" aus und sieh dir die Karte noch einmal ohne Linien an.
2. Exportier die Rückseite als "PNG".
3. Blende "Rückseite" aus und die beiden anderen Ebenen ein.
4. Exportier die Vorderseite.

Jede Datei ist 1820 mal 1220 Pixel groß. Sag der Druckerei dazu: Endformat 85 mal 55 mm, ringsum 3 mm Beschnitt.

> [!warning] Erst lesen, dann drucken lassen
> Lies Telefonnummer und Adresse laut vor, am besten jemand anderem. 500 Karten mit Zahlendreher sind sehr teure Notizzettel.

Das Logo allein brauchst du bestimmt auch fürs Schaufenster. Blende alle anderen Ebenen aus und nimm "SVG, nur Konstruktion". Diese Datei lässt sich beliebig groß ziehen und bleibt scharf. Mehr dazu steht unter [Benennen und exportieren](/~hilfe/malbuch-exportieren).

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| Endformat | Die Größe des fertigen Stücks nach dem Schneiden |
| Beschnitt | Streifen außen herum, der abgeschnitten wird |
| Schutzrand | Abstand, den Schrift und Logo zur Kante halten |
| Bildmarke | Das Zeichen eines Logos ohne Schrift, hier das halbe Rad |
| Wortmarke | Der Name in seiner festen Schrift |

### Aufgabe 1: Deine Karte

Tausch Namen und Anschrift gegen deine eigenen aus. Das Rad ersetzt du durch einen Kreis in deiner Lieblingsfarbe.

**Tipp:** Ändere zuerst nur die Texte und schau, ob noch alles in den Schutzrand passt. Lange Namen setzt du lieber kleiner, statt sie in zwei Zeilen zu brechen.

### Aufgabe 2: Eine einzige Farbe

Mach eine Fassung des Logos, die nur Schwarz und Weiß braucht, etwa für einen Stempel.

**Tipp:** Farbe darf nichts Wichtiges allein sagen. Wenn das Logo ohne sie nicht mehr zu erkennen ist, fehlt ihm eine Form.

### Aufgabe 3: Logo für ein Café

Entwirf ein Zeichen für ein Café, das "Zur halben Tasse" heißt. Erlaubt sind nur Kreise und Rechtecke.

**Tipp:** Zeichne zuerst eine ganze Tasse aus Rechteck, Halbkreis und Ring als Henkel. Das Halbieren kennst du schon.

### Aufgabe 4: Zehn auf einen Streich

Leg zehn Karten auf ein A4-Blatt, um sie selbst auszudrucken und zu schneiden.

**Tipp:** Zwei nebeneinander und fünf untereinander ergeben 170 mal 275 mm. Ohne Beschnitt dazwischen brauchst du nur einen Schnitt zwischen zwei Karten. Wie man so einen Bogen baut, steht unter [Etiketten und Aufkleber](/~hilfe/malbuch-pro-etiketten).
