---
titel: Benennen und exportieren
untertitel: Ein Kaktus zieht in die Welt hinaus
teil: Bilder hinein und hinaus
icon: 📤
reihenfolge: 2
---
Dein Bild ist fertig, und nun soll es an die Wand, in eine Nachricht oder auf einen Aufkleber. Dafür gibt es sechs Dateiarten. Du musst sie nicht auswendig kennen. Es genügt, wenn du weißt, wohin das Bild will.

Unser Reisender ist Kalle, ein Kaktus mit klarer Haltung. Er besteht aus drei gemalten Ebenen, "Kaktus", "Topf" und "Stacheln", und einer Konstruktion mit der Schrift. Das ist wichtig, denn nicht jede Dateiart nimmt alles mit.

<!-- bild: exportieren-rechner-kaktus | Kalle vor der Abreise -->

## Zuerst ein Name

Jedes neue Bild heißt "Neues Bild". Nach dem zehnten wird es unübersichtlich. Und weil die ausgegebene Datei so heißt wie das Bild, hast du dann auch zehnmal "Neues Bild.png" im Ordner liegen.

Tippe oben auf das Schild. Es heißt "Bild benennen".

<!-- bild: exportieren-rechner-name | Der alte Name ist schon markiert. Einfach losschreiben und mit der Eingabetaste bestätigen -->

Vergisst du es, fragt MarkdownCraft beim ersten Verlassen des Bilds von selbst nach.

<!-- bild: exportieren-ipad-verlassen | Dieselbe Frage, wenn du zur Übersicht zurückgehst -->

Nervt dich die Frage, schaltest du sie im selben Fenster mit "Beim Verlassen nach dem Namen fragen" ab. Ist dein Speicher mit einem Bildmodell verbunden, siehst du unter "Vorschläge" ein paar Namen, die zu deinem Bild passen sollen. Ohne Verbindung steht dort nur ein Hinweis, und du musst selbst kreativ sein.

<!-- bild: exportieren-ipad-uebersicht | In der Übersicht unter "Bilder" findest du Kalle mit seinem Namen wieder -->

## Das Feld "Exportieren"

Tippe auf den Pfeil nach oben. Jede Taste ist eine Dateiart, und ein Tipp genügt.

<!-- bild: exportieren-rechner-feld | Sechs Tasten, sechs Dateien, einmal dasselbe Bild -->

| Wohin damit? | Nimm |
| --- | --- |
| Drucken, aufheben, verlustfrei weitergeben | "PNG" |
| Auf farbiges Papier, in eine Präsentation, als Aufkleber | "PNG ohne Hintergrund" |
| Verschicken, auf eine Webseite, überall wo es klein sein soll | "JPEG" |
| In einem anderen Malprogramm weiterarbeiten | "OpenRaster mit Ebenen" |
| Schrift und Formen in jeder Größe scharf | "SVG, nur Konstruktion" |
| Alles in einem SVG | "SVG, alle Ebenen" |

> [!info] Am MacBook
> Im Browser landet die Datei in deinem Ordner für Downloads. Hast du MarkdownCraft als App, fragt ein Fenster nach dem Ort.

> [!tip] Am iPad
> Hier sind es zwei Schritte. Zuerst tippst du auf die Dateiart und die Datei entsteht. Dann erscheint "Teilen oder sichern", und damit schickst du sie weiter oder legst sie in "Dateien" ab.

<!-- bild: exportieren-ipad-teilen | Unter der blauen Taste steht, wie die Datei heißt -->

Ausgegeben wird immer, was gerade zu sehen ist. Ausgeblendete Ebenen fehlen in PNG, JPEG und SVG. Das ist praktisch: Blende die Schrift aus, und du bekommst denselben Kaktus ohne Spruch.

## Für den Druck

"PNG" speichert jeden Bildpunkt genau so, wie du ihn gemalt hast. Kalles Datei misst 2048 mal 1536 Pixel, so groß ist auch sein Blatt.

Reicht das? Bei einem Druck aus der Nähe rechnet man mit etwa 100 Pixeln je Zentimeter. Kalle wird damit gut 20 Zentimeter breit. Für eine Postkarte ist das reichlich, für ein Plakat zu wenig. Lege die Größe fest, bevor du malst, denn mehr Pixel kommen beim Exportieren nicht dazu.

> [!note] Die Datei weiß, wie groß sie ist
> MarkdownCraft schreibt die wirkliche Größe mit hinein, bei Kalle 204,8 mal 153,6 mm. Sie kommt aus dem Maßstab im Feld "Objekt", ab Werk sind 10 Pixel ein Millimeter. Damit dein Drucker sich daran hält, wählst du im Druckfenster 100 % oder "Tatsächliche Größe". Steht dort "An Seite anpassen", wird das Bild trotzdem gestreckt. Wie du nachmisst, steht im Kapitel [Genaue Maße](/~hilfe/malbuch-masse).

## Ohne Hintergrund

Bei "PNG ohne Hintergrund" bleibt alles durchsichtig, wo nichts gemalt ist. Legst du Kalle danach auf ein anderes Bild, bringt er keinen Kasten mit.

<!-- bild: exportieren-rechner-aufkleber | Die ausgegebene Datei, dreimal auf gelbes Papier gelegt. Kein mintgrüner Rand weit und breit -->

Das klappt nur, wenn die Farbe hinter deinem Motiv wirklich der Hintergrund aus dem Feld "Ebenen" ist. Hast du den Himmel selbst gemalt, gehört er zum Bild. Blende seine Ebene dann vorher aus.

## Für das Netz

"JPEG" macht kleine Dateien. Bei Kalle sind es rund 84 Kilobyte gegenüber 126 beim PNG. Je mehr Farben und feine Übergänge ein Bild hat, desto größer wird der Abstand. Dafür lässt JPEG winzige Einzelheiten weg und kennt keine Durchsicht, der Hintergrund kommt also immer mit.

Bearbeite ein JPEG nicht immer wieder neu. Jedes Speichern nimmt ein bisschen weg, wie eine Kopie von einer Kopie. Das Original liegt ja sicher in MarkdownCraft.

## Zum Weiterarbeiten

"OpenRaster mit Ebenen" packt alle Ebenen mit ihren Namen in eine Datei mit der Endung `.ora`. Andere Malprogramme, die dieses Format lesen, zeigen dir wieder "Kaktus", "Topf", "Stacheln" und den Hintergrund einzeln. Die Konstruktion ist darin ein gemaltes Bild, ihre Schrift kannst du dort nicht mehr umschreiben.

> [!warning] Eine Fahrt ohne Rückfahrschein
> MarkdownCraft gibt `.ora` aus, liest es aber nicht wieder ein. Heb dein Bild deshalb in MarkdownCraft auf und lösch es nicht, nur weil es eine Datei davon gibt.

## SVG: scharf in jeder Größe

SVG speichert Formen statt Pixel. Deshalb gibt es diese Tasten nur, wenn dein Bild eine sichtbare Konstruktion hat. Holst du die Dateien wieder herein, siehst du sofort, was in ihnen steckt.

"SVG, nur Konstruktion" enthält Linien, Formen und Schrift, sonst nichts. Gemaltes fehlt, der Hintergrund auch.

<!-- bild: exportieren-rechner-svg-nur | Wieder eingefügt: Von Kalle ist nur seine Meinung übrig -->

"SVG, alle Ebenen" nimmt den Rest mit. Gemalte Ebenen stecken darin als Bild. Die Schrift bleibt beim Vergrößern scharf, der Kaktus wird irgendwann pixelig.

<!-- bild: exportieren-rechner-svg-alles | Diesmal ist alles da, auch der Hintergrund -->

Die verwendete Schrift reist in der Datei mit. Der Text sieht also auch dort richtig aus, wo sie nicht installiert ist.

Für Logos, Schilder und Symbole ist "SVG, nur Konstruktion" die beste Wahl. Wie du dafür sauber zeichnest, steht unter [Formen verrechnen und füllen](/~hilfe/malbuch-formen).

> [!note] So heißen die Dateien
> "PNG" wird zu `Kaktus Kalle.png`, "PNG ohne Hintergrund" zu `Kaktus Kalle ohne Hintergrund.png`. Beim SVG mit allen Ebenen steht "alle Ebenen" dahinter. Gibst du dieselbe Art zweimal aus, etwa einmal mit und einmal ohne Schrift, musst du selbst umbenennen.

## Was du jetzt kannst

| Begriff | Was er bedeutet |
| --- | --- |
| PNG | Speichert jeden Bildpunkt genau, auf Wunsch mit Durchsicht |
| JPEG | Kleine Datei, lässt Feinheiten weg, ohne Durchsicht |
| OpenRaster | Datei mit allen Ebenen für andere Malprogramme |
| SVG | Speichert Formen, bleibt in jeder Größe scharf |
| Durchsicht | Stellen, an denen nichts ist, auch kein Weiß |
| Verlustfrei | Beim Speichern geht nichts verloren |

### Aufgabe 1: Räum auf

Geh deine letzten Bilder durch und gib jedem einen Namen, unter dem du es in einem Jahr wiederfindest.

**Tipp:** Schreib zuerst, was zu sehen ist, dann wofür. "Kaktus für Einladung" ist besser als "final neu 3".

### Aufgabe 2: Drei Wünsche

Eine Freundin möchte dein Bild als Hintergrund fürs Telefon, der Verein will es drucken, und dein Bruder will es auf eine bunte Folie kleben. Welche drei Dateien gibst du aus?

**Tipp:** Lies noch einmal die Tabelle weiter oben. Eine Datei soll klein sein, eine genau und eine ohne Rand.

### Aufgabe 3: Mit und ohne Spruch

Gib dasselbe Motiv in zwei Fassungen aus, einmal mit Schrift und einmal ohne.

**Tipp:** Das Auge neben der Ebene genügt. Denk an den Namen, sonst heißen beide Dateien gleich.

### Aufgabe 4: Der Schärfetest

Schreib deinen Namen als Text in einer Konstruktion und gib ihn als PNG und als SVG aus. Öffne beide Dateien und vergrößere sie, bis du einen Unterschied siehst.

**Tipp:** Klein anfangen lohnt sich. Bei einer Schrift von 5 mm Höhe zeigt sich der Unterschied schon nach wenigen Schritten.
