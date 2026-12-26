---
title: Bilder und Medien
icon: 🖼️
reihenfolge: 7
kapitel: schreiben
---
Bilder, Videos, Tondateien, PDFs und andere Dateien speichert MarkdownCraft als Anhang neben der Seite. In der Seite steht nur ein Link auf die Datei, und die Datei selbst bleibt eine ganz normale Datei im Ordner.

## Bild

<!-- deckt: slash:medien-bild, format:Bild -->

Am schnellsten ziehst du ein Bild ins Fenster oder fügst es mit `Mod+V` ein. Du kannst auch `/bild` tippen oder das Bild über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen" wählen. MarkdownCraft speichert die Datei im Ordner für Anhänge und zeigt das Bild gleich an.

So steht ein Bild in der Datei:

```markdown
![Hafen am Abend](assets/hafen.jpg "width=60; align=center; caption=Der Hafen kurz nach Sonnenuntergang")
```

- In den eckigen Klammern steht der Alt-Text, in den runden Klammern der Pfad zur Datei.
- Im Titel in Anführungszeichen stehen Breite, Ausrichtung und Bildunterschrift. Was dem Standard entspricht, steht nicht da. Ohne Breite erscheint das Bild in seiner eigenen Größe, höchstens so breit wie der Text, und in der Mitte.
- Ein Bild mitten im Satz erscheint so groß wie die Schrift, solange es keine Breite hat.

## Bildgröße und Ausrichtung

<!-- deckt: format:Bild -->

Klick auf das Bild. In der Leiste darüber wählst du unter "Größe" 25 %, 50 %, 75 %, 100 % oder die Originalgröße. Frei einstellen kannst du die Größe an den Griffen in den Ecken, das Seitenverhältnis bleibt dabei gleich. Links, Mitte oder Rechts wählst du ebenfalls in der Leiste. Auf dem Tablet tippst du auf das Bild und ziehst einen Griff mit dem Finger.

<!-- bild: bild-auswahl | ausgewähltes Bild mit Leiste darüber und Griffen in den Ecken -->

- Die Breite ist ein Anteil in Prozent, von 5 bis 100: im Text von der Textbreite, in einer Tabelle von der Zelle, in Spalten von der Spalte. Breiter als sein Platz wird ein Bild nie. MarkdownCraft speichert die Breite, sobald du wählst oder loslässt, etwa als `width=60`.
- Originalgröße nimmt die Breite wieder heraus. Das Bild erscheint dann in seiner eigenen Größe, höchstens so breit wie sein Platz.
- Ein Bild in der Mitte wächst beim Ziehen nach beiden Seiten.
- Ist ein Bild so klein, dass vier Griffe es verdecken würden, steht ein einzelner Griff neben seiner unteren Ecke. Schmaler als 32 Pixel ziehst du ein Bild nicht.
- Mit Rückgängig nimmst du eine Größenänderung in einem Schritt zurück.
- Ein ausgewähltes Bild liegt auf einer ruhigen grauen Fläche, Leiste und Griffe zeigen die Auswahl. Beim Lesen gibt es weder Leiste noch Griffe.
- Ein Bild mitten im Satz oder in einer Tabellenzelle stellst du genauso ein: Klick darauf, wähl unter "Größe" eine Stufe oder zieh am Griff. Statt der Originalgröße gibt es dort die Textgröße. Sie nimmt die Breite heraus, und das Bild ist wieder so hoch wie die Schrift.
- `<img src="..." width="300">` aus anderen Programmen versteht MarkdownCraft auch. Sobald sich das Bild ändert, steht es in der Bild-Schreibweise mit `width=300px` in der Datei; wählst du eine Größe oder ziehst, wird daraus ein Anteil in Prozent.

## Bildunterschrift und Alt-Text

<!-- deckt: format:Bild -->

Die Bildunterschrift steht sichtbar unter dem Bild. Der Alt-Text beschreibt das Bild für Menschen, die es sich vorlesen lassen.

Klick auf das Bild und wähl in der Leiste "Bildunterschrift" oder "Alt-Text". Eine vorhandene Bildunterschrift kannst du auch direkt anklicken.

- Bei der Bildunterschrift übernimmst du mit Enter. Beim Alt-Text nimmst du `Mod+Enter`, weil er mehrere Zeilen haben darf. Mit Esc brichst du ab.
- Beim Einfügen nimmt MarkdownCraft den Dateinamen ohne Endung als Alt-Text.
- In der Datei steht die Bildunterschrift als `caption=...` immer zuletzt im Titel. Sie darf auch Semikolons enthalten.

## Bild ersetzen und herunterladen

<!-- deckt: format:Bild -->

Du kannst ein anderes Bild an dieselbe Stelle setzen, ohne Größe, Ausrichtung und Texte neu einzustellen. Klick auf das Bild, wähl in der Leiste "Ersetzen" und such dir eine neue Datei aus. Mit "Herunterladen" speicherst du die Datei, mit "Löschen" nimmst du das Bild aus der Seite.

- Die neue Datei kommt wie jede andere in den Ordner für Anhänge, und der Link zeigt danach auf sie.
- Bei Skizze und Zeichnung steht statt "Ersetzen" der Stift zum Bearbeiten.

<!-- ausgabe: pro -->
## Bild aus dem Netz bei der Seite speichern

<!-- deckt: format:Bild -->

Ein Bild, das nur mit seiner Adresse im Netz in der Seite steht (`https://...`), holst du mit einem Klick zu dir. Klick auf das Bild und wähl in der Leiste "Bei der Seite speichern" (Wolke mit Pfeil). MarkdownCraft lädt das Bild in den Ordner für Anhänge, und in der Seite steht danach der Pfad zur Datei statt der Adresse. So bleibt das Bild da, auch wenn die Seite im Netz verschwindet oder du ohne Netz arbeitest.

```markdown
![Leuchtturm](https://bilder.beispiel.org/leuchtturm.jpg "width=60")
![Leuchtturm](assets/leuchtturm.jpg "width=60")
```

- Alt-Text, Größe, Ausrichtung und Bildunterschrift bleiben, wie sie waren.
- Mit Rückgängig steht wieder die Adresse im Netz da. Die Datei bleibt im Ordner liegen.
- Liegt dasselbe Bild schon im Ordner für Anhänge, nimmt MarkdownCraft diese Datei und legt keine zweite an. Sonst gilt die Regel für Namen: Gibt es den Namen schon, hängt MarkdownCraft `-1`, `-2` und so weiter an.
- MarkdownCraft nimmt nur Bilder als PNG, JPEG, GIF, WebP, AVIF und BMP. SVG-Grafiken holt MarkdownCraft nicht aus dem Netz, weil sie Skripte enthalten können.
- Als Vorgabe nimmt MarkdownCraft Bilder bis 25 MB und wartet bis zu 30 Sekunden auf den Server des Bildes. Beide Grenzen lassen sich ändern, für den Browser im Sync-Dienst und für die App in ihrer Konfiguration.
- Ob es wirklich ein Bild ist, prüft MarkdownCraft an der Datei selbst, nicht nur an dem, was der Server darüber sagt.
- Geht etwas schief, sagt eine Meldung warum, etwa wenn der Server einen Fehler meldet oder unter der Adresse kein Bild liegt. Das Bild bleibt dann unter seiner Adresse im Netz.
- In der App holt MarkdownCraft das Bild selbst. Im Browser holt es der Sync-Dienst, weil Browser Bilder anderer Seiten nicht lesen dürfen. Ohne Netz, ohne Sync-Dienst oder bei einer Seite ohne Ordner ist der Knopf blass, und sein Hinweis sagt, was fehlt.
<!-- /ausgabe -->

## Bild im Vollbild

<!-- deckt: format:Bild -->

Mit einem Doppelklick auf das Bild oder mit "Vollbild" in der Leiste siehst du das Bild groß im ganzen Fenster. In der Ansicht Lesen reicht ein Klick beziehungsweise Tippen. Mit einem Klick, mit Esc oder mit "Schließen" kommst du zurück.

## Dateien einfügen und ablegen

<!-- deckt: format:Bild, format:PDF, format:Anhang, format:Video, Audio -->

Am schnellsten kommen Dateien in die Seite, wenn du sie ins Fenster ziehst und an der gewünschten Stelle loslässt. Eine Linie zeigt dabei, wo sie landen. Lässt du sie zwischen zwei Spalten los, bekommen sie eine eigene Spalte. Kopierte Bilder oder Dateien fügst du mit `Mod+V` ein. An der Endung oder am Dateityp erkennt MarkdownCraft, was es ist.

- Bilder, Videos, Tondateien und PDFs zeigt MarkdownCraft gleich passend an, alles andere als Anhang.
- Eine SVG-Datei wird eine SVG-Grafik, deren Code du in der Seite bearbeitest. MarkdownCraft lässt dabei Skripte weg und ordnet den Code. Ist die Datei größer als bei "SVG-Dateien als Block" in den Einstellungen unter Dateien eingestellt, der Standard ist 256 KB, bleibt sie ein Bild. Ein Bild bleibt sie auch, wenn sie etwas zeigt, das eine SVG-Grafik in der Seite weglässt, etwa Teile aus anderen Dateien oder aus dem Internet. Steckt keine lesbare Grafik darin, kommt sie als Anhang in die Seite. Eine Meldung sagt dir dann, warum.
- Skizzen und Zeichnungen bleiben Dateien. Das gilt auch für eine SVG-Datei, die du mit `/bild` wählst oder in eine Tabellenzelle ziehst.
- Du kannst auch mehrere Dateien auf einmal einfügen. Sie erscheinen in ihrer Reihenfolge.
- Bilder, die nur als Daten in der Zwischenablage stecken, etwa aus einer Webseite, speichert MarkdownCraft ebenfalls als Datei. In der Seite steht danach ein kurzer Link.
- Wenn du Text aus einem Büroprogramm kopierst, steckt oft ein Bild dieses Textes mit in der Zwischenablage. Dann fügt MarkdownCraft den Text ein und nicht das Bild.

## Ordner für Anhänge

<!-- deckt: format:Anhang -->

Neue Dateien einer Seite landen im Ordner `assets` neben der Seite. Einen anderen Ordner stellst du in den Einstellungen im Tab "Dateien" unter "Ordner für Anhänge" ein.

- Der Pfad gilt von der Seite aus. `{seite}` steht für den Dateinamen der Seite ohne Endung. Mit `assets/{seite}` bekommt also jede Seite ihren eigenen Ordner.
- Wenn es eine Datei mit dem Namen schon gibt, hängt MarkdownCraft `-1`, `-2` und so weiter an. Es wird nie etwas überschrieben.
- Wenn das Feld leer ist, nimmt MarkdownCraft wieder `assets`.

## Video

<!-- deckt: slash:medien-video, format:Video, Audio -->

Ein Video erscheint mit einem Player direkt in der Seite. Zieh die Datei ins Fenster oder tippe `/video`. Das Video findest du auch über das Plus links am Block und in der Werkzeugleiste unter "Einfügen".

```markdown
![Probefahrt](assets/probefahrt.mp4 "width=80")
```

- Breite und Ausrichtung stellst du wie beim Bild ein: Klick auf das Video, wähl unter "Größe" eine Stufe oder zieh an den Griffen in den Ecken, und wähl Links, Mitte oder Rechts. Ohne Breite füllt ein Video die Spalte, das ist 100 %.
- In der Leiste stehen außerdem Ersetzen, Herunterladen und Löschen.
- Als Video gelten die Endungen mp4, m4v, webm, ogv und mov.

## Audio

<!-- deckt: slash:medien-audio, format:Video, Audio -->

Eine Tondatei erscheint mit einem Player in der Seite, etwa eine Sprachnotiz oder eine Aufnahme. Zieh die Datei ins Fenster oder tippe `/audio`. Audio findest du auch über das Plus links am Block und in der Werkzeugleiste unter "Einfügen".

```markdown
![Sprachnotiz Montag](assets/notiz.m4a)
```

- Für Ton gibt es weder Griffe noch Ausrichtung. In der Leiste stehen Ersetzen, Herunterladen und Löschen.
- Als Ton gelten die Endungen mp3, wav, ogg, oga, m4a, aac, flac, opus und weba.

## PDF

<!-- deckt: slash:medien-pdf, format:PDF -->

Ein PDF kannst du mitten in der Seite durchblättern. Zieh die Datei ins Fenster oder tippe `/pdf`. Das PDF findest du auch über das Plus links am Block und in der Werkzeugleiste unter "Einfügen".

```markdown
![Grundriss](assets/grundriss.pdf "height=600")
```

- Die Höhe ziehst du am Griff unten. MarkdownCraft speichert sie in Pixeln als `height=...`.
- Um das PDF auszuwählen, klickst du auf den schmalen Kopf mit dem Namen. In der Leiste stehen dann Öffnen, Herunterladen, "Als Datei zeigen" und Löschen.
- Mit "Als Datei zeigen" erscheint das PDF als Anhang mit Symbol und Namen. Die Datei bleibt dieselbe.

## Anhang

<!-- deckt: slash:medien-datei, format:Anhang -->

Jede andere Datei erscheint als Karte mit Symbol und Namen. Von dort öffnest du sie oder lädst sie herunter. Direkt nach dem Einfügen steht auch die Größe dabei, in der Datei wird sie aber nicht gespeichert.

Tippe `/datei` oder wähl den Anhang über das Plus links am Block oder in der Werkzeugleiste unter "Einfügen". Wenn du eine Datei ins Fenster ziehst, die kein Bild, Video, Ton oder PDF ist, wird sie von selbst zum Anhang.

```markdown
[messwerte.csv](assets/messwerte.csv "anhang")
```

- In der Datei ist ein Anhang ein Absatz mit genau einem Link und dem Titel `anhang`. Wenn der Link mitten im Text steht, bleibt er ein normaler Link.
- Mit einem Doppelklick auf die Karte öffnest du die Datei. Daneben stehen Öffnen, Herunterladen und Löschen.
- Bei einem PDF als Anhang kommst du mit "Als PDF zeigen" wieder zur Ansicht zum Blättern.

## Einbetten

<!-- deckt: slash:medien-einbetten, format:Einbettung -->

<!-- ausgabe: pro -->
Du kannst Inhalte einer Webseite direkt in der Seite zeigen, etwa ein Video, eine Karte oder eine Tabelle. Welche Art es ist, erkennt MarkdownCraft an der Adresse und schreibt es in den Kopf, zum Beispiel "Video" oder "Karte".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Du kannst Inhalte einer Webseite direkt in der Seite zeigen, etwa ein Video oder eine Tabelle. Welche Art es ist, erkennt MarkdownCraft an der Adresse und schreibt es in den Kopf, zum Beispiel "Video".
<!-- /ausgabe -->

Tippe `/einbetten` und trag die Adresse ins Feld ein. Den Eintrag findest du auch über das Plus links am Block und in der Werkzeugleiste unter "Einfügen". Oder du fügst eine Adresse in einen leeren Absatz ein und klickst auf die Taste "Einbetten", die daneben erscheint.

<!-- bild: einbetten-knopf | leerer Absatz mit eingefügter Adresse und dem Knopf Einbetten daneben -->

```markdown
[Webseite](https://beispiel.de/plan "embed; height=450")
```

- Eingebettet wird nur, was mit `https://` beginnt. Wenn MarkdownCraft die Adresse nicht kennt, zeigt es die Seite selbst als "Webseite".
- Die Höhe ziehst du am Griff unten. In der Leiste stehen "Link öffnen", "Link ändern", "Als Link zeigen" und Löschen.
- Ohne Netz zeigt MarkdownCraft statt des Inhalts den Link und lädt nach, sobald das Netz wieder da ist.
- In der Datei bleibt es ein Link mit dem Titel `embed`. Andere Programme zeigen ihn als ganz normalen Link.
<!-- ausgabe: pro -->
- Karten von openstreetmap.org erscheinen als Bild mit dem Hinweis "© OpenStreetMap-Mitwirkende". Der Sync-Dienst setzt das Bild beim ersten Anzeigen aus wenigen Kartenkacheln zusammen und speichert es im Bereich. Danach lädt die Seite nichts mehr aus dem Internet. Mit "Kartenbild aktualisieren" in der Leiste holst du das Bild neu, und mit einem Klick auf das Bild öffnest du die Karte in einem neuen Tab. Ohne Sync-Dienst steht dort ein Hinweis mit dem Link.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## Karten aus Videoarchiv und Cloud, Bilder aus Bildarchiv

<!-- deckt: slash:medien-dienstkarte-videoarchiv, slash:medien-dienstkarte-cloud-dateien, slash:medien-dienstkarte-bildarchiv, format:Karte aus einem eigenen Dienst -->

Ein Video aus Videoarchiv oder eine Datei aus der Cloud kannst du als Karte in die Seite setzen. Die Karte zeigt Bild, Titel und ein paar Angaben: beim Video Länge und Kanal, bei einer Datei Art, Größe und Datum. Hat eine Datei kein Bild, etwa ein PDF, steht dort das Symbol ihrer Art. Ein Klick öffnet den Eintrag im Dienst in einem neuen Tab.

Tippe `/videoarchiv`, `/cloud` oder `/bildarchiv` und such nach ein paar Wörtern aus dem Titel. Mit den Pfeiltasten oder einem Tipp wählst du einen Treffer, mit Enter oder "Einfügen" kommt er in die Seite. Hast du die Adresse schon kopiert, füg sie in einen leeren Absatz ein und klick auf "Als Karte", bei einem Bild aus Bildarchiv auf "Einbetten". Ist der Dienst inzwischen im Sync-Dienst aus, sagt dir eine Meldung das, und der Link bleibt ein Link.

Ein Bild aus Bildarchiv liegt danach in voller Größe bei der Seite, wie ein Bild, das du selbst einfügst. Du ziehst es an den Griffen größer oder kleiner, richtest es aus und gibst ihm eine Bildunterschrift. Es bleibt da, auch wenn du es in Bildarchiv löschst. Steht in einer Seite noch eine ältere Karte zu einem Bild, klick an der Karte auf "Als Bild einbetten".

```markdown
[Vortrag im Garten](https://tube.example.org/watch/aB3dE5fG7hJ) <!-- kt:vorschau -->
```

- In der Datei steht ein normaler Link mit dem unsichtbaren Kommentar der Linkvorschau. Andere Programme zeigen einfach den Link.
- Titel, Angaben und Bild holt der Sync-Dienst einmal und speichert sie im Bereich unter `.klartext/vorschau/`. Mit "Aktualisieren" an der Karte holst du sie neu.
- Neu holt die Karte nur ihr Dienst. Ist er im Sync-Dienst aus oder liegt er inzwischen unter einer anderen Adresse, fehlt "Aktualisieren", und die Karte bleibt, wie sie ist. Eine gewöhnliche Vorschau der Webseite tritt nie an ihre Stelle.
- Klappt das Aktualisieren nicht, sagt eine Meldung warum, etwa weil es den Eintrag im Dienst nicht mehr gibt, eine Freigabe fehlt oder der Dienst eine andere Fassung hat. Die Karte bleibt auch dann, wie sie war.
- Ohne Netz zeigt die Karte das gespeicherte Bild und die Angaben weiter.
- Beim Drucken und im PDF steht die Karte als Bild mit Titel und Adresse da.
- Die Einträge im Menü gibt es, sobald der Sync-Dienst den Bereich führt und der Dienst unter Einstellungen, Anbindungen bereit ist. Steht die Lampe dort auf Gelb, sagt der Text daneben, was fehlt.

## Textstellen aus Büchern

<!-- deckt: slash:medien-textstelle -->

Was du beim Lesen in BücherFreunde markiert hast, holst du als Zitat in deine Seite. Tippe `/textstelle`: Zuerst stehen die neuesten Markierungen da, mit der Suche findest du ältere über Text, Buch oder deine Notiz. Kreuz an, was du brauchst, auch über mehrere Suchen hinweg, und klick auf "Einfügen".

```markdown
> Ein Deich ist nur so stark wie die Grasnarbe, die ihn zusammenhält.
>
> [Wolken über dem Deich, Seite 47](https://buecher.example.org/book/12/read?page=47)
```

- Der Link unter dem Zitat öffnet das Buch an genau dieser Stelle.
- Das Zitat gehört zu deiner Seite. Es bleibt, auch wenn du die Markierung oder das Buch löschst.
- Umgekehrt geht es auch: Wähl beim Lesen in BücherFreunde eine Stelle aus, tipp auf "MarkdownCraft" und dann auf eine Seite. Das Zitat steht danach unten auf der Seite.
- Bei Büchern ohne feste Seiten nennt der Link die Stelle in Prozent. Kommt ein Zitat aus einer Markierung in einem EPUB, steht dort nur der Buchtitel.
- Fehlt der Eintrag im Menü, ist BücherFreunde gerade nicht erreichbar. Den Grund zeigt die Karte BücherFreunde unter Einstellungen, Anbindungen.
<!-- /ausgabe -->
