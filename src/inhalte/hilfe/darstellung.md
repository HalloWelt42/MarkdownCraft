---
title: Ansicht und Darstellung
icon: 🎨
reihenfolge: 70
---
Farben, Abstände, Schrift und Breite stellst du so ein, wie du am liebsten liest. Jede Änderung gilt sofort und bleibt gespeichert.

## Drei Ansichten
<!-- deckt: befehl:ansicht.wechseln, befehl:ansicht.bearbeiten, befehl:ansicht.lesen, befehl:ansicht.quelltext -->

Jede Seite kannst du auf drei Arten ansehen. In **Bearbeiten** schreibst du. In **Lesen** siehst du die Seite ohne Werkzeuge. Im **Quelltext** siehst du die Datei so, wie sie ist.

Oben rechts im Kopf der Seite stehen dafür drei Tasten. Auf dem Telefon und wenn der Kopf eng ist, findest du sie oben im Seitenmenü. Mit `Mod+Shift+M` wechselst du der Reihe nach durch alle drei. In den Befehlen heißen sie "Ansicht: Bearbeiten", "Ansicht: Lesen", "Ansicht: Quelltext" und "Ansicht wechseln".

```beispiel
In der Ansicht Quelltext steht dieser Satz mit **zwei Sternen** um das fette Wort.
```

- In der Ansicht Lesen kannst du nichts aus Versehen ändern. Ein Klick auf einen Link öffnet ihn sofort.
- Der Quelltext zeigt das Markdown mit dem Vorspann. Was du dort änderst, übernimmt MarkdownCraft, wenn du zurück zu Bearbeiten wechselst.
- Große Dateien öffnen gleich im Quelltext, damit nichts hängt.
- Von sehr großen Dateien, etwa Protokollen mit Hunderten MB, lädt MarkdownCraft nur das Stück, das du gerade liest. Mit dem Regler oben springst du an jede Stelle. Willst du etwas ändern, tippst du oben rechts auf "Ganz laden". In der Suche stehen Dateien über 5 MB nur mit ihrem Titel.
- Mit welcher Ansicht Seiten öffnen, stellst du in den Einstellungen im Tab "Editor" unter "Ansicht beim Öffnen" ein.

## Darstellung
<!-- deckt: befehl:ansicht.darstellung -->

Im Fenster "Darstellung" stellst du alles ein, was das Aussehen bestimmt: Farbschema, Dichte, Schrift, Schriftgröße, Textbreite und Sprache. Darunter kommst du mit "Alle Einstellungen" zu den Einstellungen.

Klick unten in der Seitenleiste auf "Darstellung" oder wähl in den Befehlen "Darstellung". In der Hilfe öffnet das Symbol mit der Palette oben rechts dasselbe Fenster.

<!-- bild: darstellung-fenster | Fenster Darstellung über der Seitenleiste mit Farbkacheln, Dichte, Schrift, Schriftgröße und Textbreite -->

Dasselbe findest du in den Einstellungen im Tab "Darstellung". Dort kannst du zusätzlich die Farbschemata für "System hell" und "System dunkel" wählen.

## Farbschema
<!-- deckt: befehl:ansicht.schema.hell, befehl:ansicht.schema.creme, befehl:ansicht.schema.warm, befehl:ansicht.schema.sepia, befehl:ansicht.schema.dunkel, befehl:ansicht.schema.darcula, befehl:ansicht.schema.nacht -->

Es gibt sieben Farbschemata, jedes mit einer kleinen Vorschau. Helle Schemata sind Hell, Creme, Warm und Sepia, dunkle sind Dunkel, Darcula und Nacht.

Wähl das Schema im Fenster "Darstellung" unter "Farbschema". In den Befehlen heißen sie zum Beispiel "Farbschema: Sepia" oder "Farbschema: Nacht". Am schnellsten geht es über die Schnellsuche: `Mod+K` und dann `> sepia` oder `> dunkel`.

## System
<!-- deckt: befehl:ansicht.schema.system -->

Mit "System" richtet sich MarkdownCraft nach der Einstellung deines Geräts. Ist es hell eingestellt, nimmt MarkdownCraft ein helles Schema, sonst ein dunkles. Welche beiden Schemata das sind, wählst du selbst.

Wähl im Fenster "Darstellung" die Kachel "System" oder in den Befehlen "Farbschema: System". Die beiden Schemata stellst du in den Einstellungen (`Mod+,`) im Tab "Darstellung" unter "System hell" und "System dunkel" ein.

Am Anfang ist "System" mit Hell und Dunkel eingestellt. Wenn du abends lieber Nacht hast, stellst du "System dunkel" auf Nacht.

## Dichte
<!-- deckt: befehl:ansicht.dichte.dicht, befehl:ansicht.dichte.standard, befehl:ansicht.dichte.sparsam -->

Die Dichte bestimmt, wie viel Platz zwischen allem ist: Abstände, Zeilenhöhe und Größe der Leisten.

- **Dicht** spart Platz und zeigt alle Werkzeuge, etwa die Tasten im Seitenbaum, immer an.
- **Standard** liegt dazwischen.
- **Sparsam** lässt viel Luft und zeigt kleine Werkzeuge wie Kürzel und Plus erst, wenn du mit der Maus darüberfährst.

Wähl die Dichte im Fenster "Darstellung" unter "Dichte" oder in den Befehlen, etwa "Dichte: Sparsam". Auf Tablet und Telefon kannst du nicht mit der Maus über etwas fahren. Dort bleiben die Werkzeuge deshalb auch bei Sparsam immer zu sehen.

## Schrift
<!-- deckt: befehl:ansicht.schrift.sans, befehl:ansicht.schrift.serif, befehl:ansicht.schrift.mono -->

<!-- ausgabe: pro -->
Im Fenster "Darstellung" wählst du unter "Schrift" die Schrift für den Text deiner Seiten: Sans, Serif oder Mono. In den Befehlen heißen sie "Schrift: Sans", "Schrift: Serif" und "Schrift: Mono", in der App stehen sie im Menü Ansicht unter Darstellung und Schrift. Die Oberfläche bleibt in Sans, und Code steht immer in Mono.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Im Fenster "Darstellung" wählst du unter "Schrift" die Schrift für den Text deiner Seiten: Sans, Serif oder Mono. In den Befehlen heißen sie "Schrift: Sans", "Schrift: Serif" und "Schrift: Mono". Die Oberfläche bleibt in Sans, und Code steht immer in Mono.
<!-- /ausgabe -->

## Schriftgröße
<!-- deckt: befehl:ansicht.schriftGroesser, befehl:ansicht.schriftKleiner, befehl:ansicht.schriftStandard -->

Mit der Schriftgröße stellst du Text und Oberfläche zusammen größer oder kleiner. Dabei wird nichts abgeschnitten. Der Standard ist am Rechner und am Telefon 17 px, auf dem Tablet 20 px. Möglich sind 13 bis 26 px. Solange du nichts eingestellt hast, gilt der Standard des Geräts.

Mit `Mod+=` oder `Mod++` wird die Schrift größer, mit `Mod+-` kleiner, und mit `Mod+0` bekommst du wieder den Standard des Geräts. Im Fenster "Darstellung" geht das mit Minus, Plus und "Standard". In den Befehlen heißen die Einträge "Schrift größer", "Schrift kleiner" und "Schrift Standard".

- Bei großer Schrift legen sich Seitenleiste und Gliederung früher über den Text, damit er breit genug bleibt.
- Wenn im Kopf der Seite nicht genug Platz ist, wandern Speicherzustand, Ansicht, Gliederung und Kommentare ins Seitenmenü, siehe [[#enger-kopf|Enger Kopf]].

## Textbreite
<!-- deckt: befehl:ansicht.breite.schmal, befehl:ansicht.breite.normal, befehl:ansicht.breite.breit, befehl:ansicht.breite.voll -->

Die Textbreite bestimmt, wie breit die Spalte mit dem Text höchstens wird: Schmal, Normal, Breit oder Voll. Schmale Spalten lesen sich ruhiger, Voll ist gut für große Tabellen. Diese Breite gilt für alle Seiten, die keine eigene Breite haben.

Wähl die Breite im Fenster "Darstellung" unter "Textbreite" oder in den Befehlen, etwa "Textbreite: Breit".

## Sprache
<!-- deckt: befehl:ansicht.sprache.system, befehl:ansicht.sprache.de, befehl:ansicht.sprache.en -->

MarkdownCraft gibt es auf Deutsch und auf Englisch. Am Anfang steht die Sprache auf "System": MarkdownCraft nimmt dann die erste Sprache, die dein Browser oder dein Gerät anbietet. Ist keine der beiden dabei, erscheint MarkdownCraft auf Englisch.

<!-- ausgabe: pro -->
Wähl die Sprache im Fenster "Darstellung" unter "Sprache", in den Befehlen ("Sprache: Deutsch", "Sprache: English") oder in der App im Menü Ansicht unter Darstellung und Sprache. Jede Sprache steht dort in ihrem eigenen Namen, damit du sie auch findest, wenn du die andere nicht liest.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Wähl die Sprache im Fenster "Darstellung" unter "Sprache" oder in den Befehlen ("Sprache: Deutsch", "Sprache: English"). Jede Sprache steht dort in ihrem eigenen Namen, damit du sie auch findest, wenn du die andere nicht liest.
<!-- /ausgabe -->

- Nach dem Wechsel lädt MarkdownCraft neu, damit alle Menüs und Texte in der neuen Sprache erscheinen. Ist noch etwas nicht gespeichert oder ein Dialog offen, sagt MarkdownCraft Bescheid. Dann speicherst du oder schließt den Dialog und wählst die Sprache noch einmal.
- Auch die Hilfe, Datum und Uhrzeit, Zahlen und die Sortierung richten sich nach der Sprache.
- Deine Seiten bleiben, wie sie sind. Die Sprache ändert nur die Oberfläche.

## Breite je Seite
<!-- deckt: befehl:ansicht.volleBreite -->

Jede Seite kann ihre eigene Breite haben. Öffne das Seitenmenü mit den drei Punkten oben rechts und wähl unter "Breite" eine dieser Möglichkeiten:

- Der erste Eintrag heißt wie deine Textbreite aus der Darstellung, also "Schmal", "Normal" oder "Breit". Damit gilt für die Seite wieder diese Breite.
- "Voll" nimmt die ganze Breite des Fensters.
- "Angepasst" lässt dich die Breite selbst ziehen, siehe [[#angepasste-breite|Angepasste Breite]].

Mit dem Befehl "Volle Breite ein/aus" schaltest du die offene Seite zwischen "Voll" und deiner Textbreite um.

<!-- ausgabe: pro -->
- Die Breite gilt nur für diese Seite. MarkdownCraft merkt sie sich in diesem Browser beziehungsweise in der App auf diesem Rechner, die Datei bleibt unverändert. Beim Umbenennen und Verschieben bleibt sie erhalten.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Die Breite gilt nur für diese Seite. MarkdownCraft merkt sie sich in diesem Browser, die Datei bleibt unverändert. Beim Umbenennen und Verschieben bleibt sie erhalten.
<!-- /ausgabe -->
- Seiten, für die du nichts gewählt hast, richten sich nach der Textbreite aus der Darstellung, auch wenn du sie später änderst.

## Angepasste Breite
<!-- deckt: befehl:ansicht.breiteAngepasst -->

Mit "Angepasst" bekommt eine Seite ihre eigene Breite, die du mit einem Regler am oberen Rand ziehst. Der Regler reicht von einer schmalen Spalte bis zur vollen Breite, also so breit wie "Voll".

Wähl im Seitenmenü (drei Punkte oben rechts) unter "Breite" den Eintrag "Angepasst". In den Befehlen heißt er "Angepasste Breite ein/aus".

- Der Regler liegt als schmaler Balken unter dem Kopf. Am Rechner erscheint er, wenn du mit der Maus an den oberen Rand der Seite fährst. Mit dem Finger tippst du auf den oberen Rand. Kurz nach dem Öffnen der Seite ist er ebenfalls zu sehen.
- Wenn du an einem der beiden Griffe ziehst, ändern sich beide Seiten gleich, und der Text bleibt in der Mitte. Dabei steht die Breite in Zeichen pro Zeile im Balken.
- Mit einem Doppelklick auf einen Griff stellst du die Breite wieder auf die lesbare Zeilenlänge.
- Mit der Tastatur gehst du mit Tab zu einem Griff. Mit Pfeil nach außen und Pfeil hoch wird die Seite breiter, mit Pfeil nach innen und Pfeil runter schmaler. Mit Bild auf und Bild ab geht es in großen Schritten, mit Pos1 und Ende springst du an die Grenzen.
- Wenn du die Seitenleiste oder die Gliederung öffnest, bleibt weniger Platz. Die Seite wird dann nur schmaler, wenn sie sonst nicht mehr passt. Schließt du sie wieder, hat die Seite wieder deine Breite.
- Die lesbare Zeilenlänge stellst du in den Einstellungen im Tab "Darstellung" unter "Lesbare Zeilenlänge" ein. Der Standard ist 80 Zeichen.
- Auf dem Telefon ist die Seite sowieso so breit wie der Bildschirm. Deshalb fehlt dort "Angepasst". Drucken und PDF haben ihre eigene Breite und sind davon nicht betroffen.

## Seitenleiste
<!-- deckt: befehl:ansicht.leiste -->

In der Seitenleiste links stehen Suche, Begriffe, Handschrift, Favoriten und der Seitenbaum, unten Darstellung, Einstellungen und Hilfe. Wenn du nur schreiben willst, blendest du sie aus.

Drück `Mod+Shift+B` oder klick auf das Symbol oben links in der Leiste beziehungsweise im Kopf der Seite. In den Befehlen heißt der Eintrag "Seitenleiste ein/aus".

Die Breite ziehst du am rechten Rand der Leiste. Du kannst sie auch in den Einstellungen im Tab "Darstellung" unter "Breite der Seitenleiste" einstellen.

## Fokus
<!-- deckt: befehl:ansicht.fokus -->

Im Fokus siehst du nur noch deinen Text. Seitenleiste, Gliederung, Werkzeugleiste und Statusleiste verschwinden, und der Kopf der Seite tritt zurück. Schlagwörter, Unterseiten und die Links auf diese Seite kommen wieder, wenn du den Fokus verlässt.

Drück `Mod+Alt+Enter` oder öffne das Seitenmenü mit den drei Punkten oben rechts und wähl unter "Ansicht" den Eintrag "Fokus". In den Befehlen heißt er "Fokus ein/aus". Mit Esc oder demselben Kürzel verlässt du den Fokus wieder.

- Am Rechner erscheint der Kopf, sobald du mit der Maus an den oberen Rand fährst. Auf dem Tablet bleibt er blass zu sehen, damit du das Seitenmenü erreichst.
- Alle Absätze außer dem, in dem du schreibst, werden blass. Das schaltest du in den Einstellungen im Tab "Editor" unter "Absätze im Fokus dimmen" aus. Beim Lesen und im Quelltext bleibt alles hell.
- Holst du die Seitenleiste oder die Gliederung, etwa mit `Mod+Shift+B`, endet der Fokus.
- MarkdownCraft merkt sich den Fokus. Die nächste Seite öffnet also auch im Fokus.
- Auf der Schreibseite einer Handschrift gibt es keinen Fokus. Kommst du zurück zu einer Seite mit Text, gilt er wieder.

## Schreibmaschine
<!-- deckt: befehl:ansicht.schreibmaschine -->

Mit der Schreibmaschine bleibt die Zeile, in der du schreibst, in der Mitte des Fensters. Der Text rollt beim Tippen sanft nach oben, wie das Papier in einer Schreibmaschine, und dein Blick bleibt an derselben Stelle.

Drück `Mod+Alt+S` oder wähl im Seitenmenü unter "Ansicht" den Eintrag "Schreibmaschine". In den Befehlen heißt er "Schreibmaschine ein/aus".

- Sie wirkt beim Bearbeiten und im Quelltext. Beim Lesen rollst du frei.
- Oben und unten auf der Seite ist dann mehr Platz, damit auch die erste und die letzte Zeile in die Mitte kommen.
- Ist am Tablet die Bildschirmtastatur offen, rollt die Zeile in die Mitte des Teils, den die Tastatur frei lässt.
- Wenn du klickst, tippst oder selbst rollst, bleibt die Seite stehen, bis du weiterschreibst.
- Fokus und Schreibmaschine gehen einzeln oder zusammen, und MarkdownCraft merkt sich beide.

## Abschreiben
<!-- deckt: befehl:ansicht.abschreiben -->

Willst du eine Handschrift abtippen, teilst du den Bildschirm. Oben oder links steht die Handschrift als Vorlage, darunter oder daneben deine Seite. Beide rollst du für sich, und ein gelbes Lineal zeigt dir die Zeile der Vorlage, die gerade dran ist.

Tipp auf das Symbol mit dem lesenden Menschen oben im Kopf der Seite oder wähl im Seitenmenü "Abschreiben". In den Befehlen heißt der Eintrag "Abschreiben ein/aus". Beim ersten Mal wählst du die Vorlage, ein Blatt, einen Stapel oder ein Heft. Über ihren Namen über der Vorlage wechselst du sie später.

- Untereinander steht die Vorlage oben. Mit der Mitschrift bleibt die Zeile, in der du tippst, immer direkt unter der gelben Schreibkante, und der Text rollt darunter weiter, wie früher in der Schule.
- Nebeneinander gibt es am Rechner, wenn das Fenster breit genug ist. Mit den Pfeilen am Trenner tauschst du die Seiten, und durch Ziehen am Trenner verteilst du den Platz.
- Mit "Mitlaufen" rückt das Lineal bei jeder neuen Zeile im Text eine Zeile weiter, und die Vorlage rollt mit. Du musst also nicht in die Vorlage greifen.
- `Alt` mit Pfeil hoch oder runter bewegt nur das Lineal, die Schreibmarke bleibt, wo sie ist. Die Pfeile unten links tun dasselbe, und ein Tipp in die Vorlage setzt das Lineal auf diese Zeile.
- Das Lineal überspringt leere Zeilen. Am Ende eines Blatts geht es im Stapel oder Heft auf das nächste Blatt weiter.
- Mit Minus und Plus vergrößerst du die Vorlage, das Lineal schaltest du mit dem Knopf daneben aus.
- Auf dem Telefon gibt es keine Teilung. MarkdownCraft merkt sich die Art der Teilung, die Größe und die Schalter.

## Tabs
<!-- deckt: befehl:ansicht.tabs -->

Mit Tabs hast du mehrere Seiten auf einmal zur Hand und wechselst mit einem Klick zwischen ihnen. Die Tabs stehen in einer Leiste über der Seite.

Du schaltest sie in den Einstellungen (`Mod+,`) im Tab "Editor" mit "Seiten in Tabs öffnen" ein. In den Befehlen heißt der Eintrag "Seiten in Tabs öffnen ein/aus". Am Anfang sind Tabs aus, und auf dem Telefon gibt es keine.

- Eine Seite öffnest du in einem neuen Tab mit einem Klick mit dem Mausrad oder mit `Mod` und Klick, im Seitenbaum, bei den Favoriten und beim Lesen auch auf einen Link. Beim Bearbeiten öffnet `Mod` und Klick einen Link wie gewohnt, dort nimmst du das Mausrad.
- Im Menü einer Zeile im Seitenbaum und im Kontextmenü eines Links steht dafür "In neuem Tab öffnen".
- Alle anderen Wege, etwa ein Klick im Seitenbaum, die Schnellsuche oder Zurück, öffnen die Seite in dem Tab, in dem du gerade bist.
- Ein Tab schließt mit dem Kreuz, mit einem Klick mit dem Mausrad oder mit Entf, wenn er den Fokus hat. Schließt du den Tab der offenen Seite, kommt der Tab daneben.
- Die Reihenfolge änderst du, indem du einen Tab zur Seite ziehst. Mit dem Finger hältst du ihn vorher kurz fest. Esc bricht das Ziehen ab.
- MarkdownCraft merkt sich die Tabs für jeden Bereich, auch nach dem Neuladen. Benennst du eine Seite um oder verschiebst sie, wandert ihr Tab mit, auch wenn Tabs gerade aus sind. Legst du sie in den Papierkorb, verschwindet auch ihr Tab. Gibt es eine Seite nicht mehr, wenn du den Bereich wieder öffnest, fehlt auch ihr Tab.
<!-- ausgabe: pro -->
- Benennt jemand auf einem anderen Gerät eine Seite um oder verschiebt sie, wandert ihr Tab ebenso mit. Verschwindet eine Seite auf anderem Weg, etwa dort im Papierkorb oder im Dateimanager, schließt ihr Tab, und eine Meldung sagt dir, welcher. Die Seite, die du gerade offen hast, bleibt dabei stehen.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Verschwindet eine Seite auf anderem Weg, etwa im Dateimanager, schließt ihr Tab, und eine Meldung sagt dir, welcher. Die Seite, die du gerade offen hast, bleibt dabei stehen.
<!-- /ausgabe -->
- Lässt sich eine Seite nicht öffnen, bleibt die offene Seite stehen, und MarkdownCraft sagt dir, woran es lag.
- Offen ist immer nur die Seite, die du siehst. Wechselst du den Tab, speichert MarkdownCraft vorher. Ist automatisches Speichern aus, fragt MarkdownCraft nach, und ein Punkt am Tab zeigt, dass noch etwas nicht gespeichert ist.
- Im Fokus tritt die Leiste mit dem Kopf der Seite zurück.

## Werkzeugleiste und Statusleiste
<!-- deckt: befehl:ansicht.statusleiste -->

Die Werkzeugleiste ist eine feste Leiste über dem Text mit allen Formaten, siehe [[Schreiben#werkzeugleiste|Werkzeugleiste]]. Die Statusleiste zeigt am unteren Rand, wie viele Wörter und Zeichen die Seite hat und wie lange du etwa zum Lesen brauchst, zum Beispiel "4 Minuten Lesezeit". Bei sehr kurzen Seiten steht dort "unter 1 Minute Lesezeit", bei einer leeren Seite steht dort keine Lesezeit. Wörter in Code und Formeln zählen mit.

Beide schaltest du in den Einstellungen (`Mod+,`) im Tab "Editor" ein und aus, oder in den Befehlen mit "Werkzeugleiste ein/aus" und "Statusleiste ein/aus". Wörter und Zeichen siehst du auch ohne Statusleiste unten im Seitenmenü.

Die Lesezeit rechnet MarkdownCraft mit 200 Wörtern je Minute. Liest du schneller oder langsamer, stellst du unter "Lesetempo" im selben Tab 150, 250 oder 300 Wörter je Minute ein. Die Wahl gilt nur bei eingeschalteter Statusleiste.

## Enger Kopf
<!-- deckt: -->

<!-- ausgabe: pro -->
Wenn nicht alles in den Kopf der Seite passt, etwa auf dem Telefon oder mit großer Schrift, wandern Netz, Speicherzustand, Ansicht, Gliederung und Kommentare ins Seitenmenü. Im Kopf bleiben die Taste für die Seitenleiste, das Haus, der Pfad und das Seitenmenü. Es wird nichts abgeschnitten.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Wenn nicht alles in den Kopf der Seite passt, etwa auf dem Telefon oder mit großer Schrift, wandern Speicherzustand, Ansicht, Gliederung und Kommentare ins Seitenmenü. Im Kopf bleiben die Taste für die Seitenleiste, das Haus, der Pfad und das Seitenmenü. Es wird nichts abgeschnitten.
<!-- /ausgabe -->

- Wenn der Platz auch dann nicht für den Titel der Seite reicht, etwa bei 320 px mit der größten Schrift, wandert auch das Haus ins Seitenmenü. "Zur Startseite" steht dann ganz oben im Seitenmenü.
- Wird es noch enger, zeigt der Pfad nur noch den Titel der offenen Seite, ohne die drei Punkte davor. Die Seiten darüber erreichst du dann über die Seitenleiste.
<!-- ausgabe: pro -->
- Ein kleiner Punkt am Seitenmenü zeigt, dass es etwas zu wissen gibt. Grau ist er, solange gespeichert wird, kein Netz da ist oder etwas vorgemerkt ist. In der Akzentfarbe ist er bei "Nicht gespeichert", "Anmelden", "Neue Version" oder "zu klären", rot bei einem Fehler oder Konflikt. Wenn alles gespeichert und verbunden ist, ist kein Punkt da.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Ein kleiner Punkt am Seitenmenü zeigt, dass es etwas zu wissen gibt. Grau ist er, solange gespeichert wird. In der Akzentfarbe ist er bei "Nicht gespeichert" oder "Neue Version", rot bei einem Fehler oder Konflikt. Wenn alles gespeichert ist, ist kein Punkt da.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- Oben im Seitenmenü stehen dann je nach Lage "Zur Startseite", "Ohne Netz", der Speicherzustand und Tasten wie "Speichern" oder "Lösen", darunter Ansicht, "Gliederung" und "Kommentare". Tipp auf einen Zustand, dann nennt MarkdownCraft dir die Ursache.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Oben im Seitenmenü stehen dann je nach Lage "Zur Startseite", der Speicherzustand und Tasten wie "Speichern" oder "Lösen", darunter Ansicht, "Gliederung" und "Kommentare". Tipp auf einen Zustand, dann nennt MarkdownCraft dir die Ursache.
<!-- /ausgabe -->
- Ob es eng ist, misst MarkdownCraft am Kopf selbst, bei jeder Schrift, Dichte und Fensterbreite. Sobald wieder Platz ist, etwa wenn du das Gerät quer drehst, steht alles wieder im Kopf.

## Meldungen
<!-- deckt: -->

Meldungen erscheinen unten in der Mitte, neben einer festen Seitenleiste mittig über dem Text. Sie legen sich nie auf Tasten. Ist ein Fenster, ein Menü oder eine Leiste offen, endet es ein Stück höher und lässt unten Platz für die Meldungen.

- Wird es unten zu eng, etwa auf dem Telefon quer oder mit großer Schrift, siehst du nur die neueste Meldung ganz und darüber "2 weitere Meldungen". Ein Tipp darauf zeigt alle, mit "Weniger anzeigen" oder Esc fasst du sie wieder zusammen.
- Zusammengefasste Meldungen verschwinden nicht, ebenso wenig die unter dem Zeiger. So läuft dir "Rückgängig" nicht unbemerkt ab.
- Ist schon die neueste Meldung zu lang für den Platz, rollt nur ihr Text. "Rückgängig" und das Kreuz zum Schließen bleiben zu sehen.
- Mit Tab erreichst du die Meldungen auch aus einem offenen Fenster heraus, etwa um "Rückgängig" zu wählen.
