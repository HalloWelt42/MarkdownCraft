---
ausgabe: pro
title: App für den Rechner
icon: 🖥️
reihenfolge: 85
---
MarkdownCraft gibt es auch als App für den Mac. Die App kann alles, was MarkdownCraft im Browser kann, und arbeitet direkt mit den Dateien und Ordnern auf dem Rechner. Du kannst Dateien per Doppelklick öffnen, Ordner aufs Dock ziehen und alle Befehle im Menü oben am Bildschirm finden.

## Installieren

<!-- deckt: -->

Die App ist ein einzelnes Programm namens MarkdownCraft. Zieh es in den Ordner Programme und starte es dort mit einem Doppelklick, wie jedes andere Programm.

- Die App bringt alles mit, was sie braucht, auch die Zeichnungs-Anwendung. Sie lädt nichts aus dem Internet nach.
- Deine Dateien bleiben, wo sie sind. Die App merkt sich nur, welche Ordner und Dateien du geöffnet hast.
- Solange die App nicht mit der Cloud verbunden ist, arbeitet sie nur auf diesem Rechner, siehe [[#mit-der-cloud-verbinden|Mit der Cloud verbinden]].

## Öffnen mit und Doppelklick

<!-- deckt: -->

MarkdownCraft meldet sich beim System für Markdown (`.md`, `.markdown`) und für Text (`.txt`) an. Deshalb findest du die App bei solchen Dateien unter "Öffnen mit", ohne dass sich an deinem Standardprogramm etwas ändert.

Klick im Finder mit der rechten Maustaste auf die Datei und wähl "Öffnen mit" und dann "MarkdownCraft".

Wenn ein Doppelklick immer MarkdownCraft öffnen soll, geht das so:

1. Wähl die Datei im Finder aus.
2. Drück `Mod+I` für "Informationen".
3. Wähl unter "Öffnen mit" MarkdownCraft aus.
4. Klick auf "Alle ändern".

Eine Datei öffnet als einzelnes Dokument, siehe [[Einzelne Dokumente]]. Mit "In Ordner öffnen" im Kopf öffnest du den ganzen Ordner. Wenn MarkdownCraft schon läuft, öffnet die Datei im offenen Fenster.

Eine Handschrift-Notiz (`.handschrift.svg`) öffnest du mit "Öffnen" im Menü Ablage oder indem du sie aufs Fenster ziehst. Sie öffnet als einzelnes Dokument auf der Schreibseite, und was du schreibst, landet wieder in ihrer Datei. Für Doppelklick und "Öffnen mit" meldet sich MarkdownCraft bei Handschrift-Notizen nicht an. Das System erkennt eine Datei nur an ihrer letzten Endung, und das ist `.svg`. MarkdownCraft stünde sonst bei jedem SVG-Bild unter "Öffnen mit".

Im Finder geht es trotzdem. Wähl bei der Notiz "Öffnen mit" und dann "Andere ...", stell "Aktivieren" auf "Alle Programme" und wähl MarkdownCraft. In den Informationen (`Mod+I`) verbindest du so auch eine einzelne Notiz fest mit MarkdownCraft. Klick dabei nicht auf "Alle ändern", sonst öffnet jedes SVG-Bild in MarkdownCraft.

## Aufs Dock oder Fenster ziehen

<!-- deckt: -->

Zieh einen Ordner oder eine `.md`- oder `.txt`-Datei auf das MarkdownCraft-Symbol im Dock oder auf das offene Fenster und lass sie los. Ein Ordner öffnet als Bereich, eine Datei als einzelnes Dokument. Eine Handschrift-Notiz ziehst du aufs Fenster, das Symbol im Dock nimmt sie aus demselben Grund wie beim Doppelklick nicht an.

- Wenn du über das Fenster ziehst, steht dort, was passiert: "Loslassen, um den Ordner zu öffnen" beziehungsweise "Loslassen, um das Dokument zu öffnen".
- Bilder und andere Dateien, die du auf den Text einer Seite ziehst, kommen als Anhang in die Seite.
- Wenn du mehrere Dinge auf einmal ziehst, öffnet MarkdownCraft das erste und sagt dir das.

## Menü

<!-- deckt: -->

Oben am Bildschirm hat die App ihr eigenes Menü mit den Einträgen MarkdownCraft, Ablage, Bearbeiten, Ansicht, Gehe zu, Fenster und Hilfe. Darin stehen dieselben Befehle wie in den Befehlen von MarkdownCraft, mit denselben Tastenkürzeln.

- Unter **Ablage** findest du Neue Seite, Öffnen, Ordner öffnen, [[#zuletzt-geöffnet|Zuletzt geöffnet]], Speichern, Speichern unter, Export und "Zur Startseite".
- Unter **Bearbeiten** findest du Widerrufen, Kopieren, Einsetzen, Suchen, Weitersuchen und Zurücksuchen, dazu die Untermenüs "Einfügen" und "Format". Unter "Einfügen" steht alles aus dem Slash-Menü, was neu in die Seite kommt, etwa Tabelle, Bild oder Diagramm. Unter "Format" stehen die Zeichenformate, Link und "Formatierung entfernen" sowie die Untermenüs "Block" und "Ausrichtung". Mehr dazu unter [[Schreiben#format-und-einfügen-in-den-befehlen|Format und Einfügen in den Befehlen]].
- Unter **Ansicht** findest du Bearbeiten, Lesen, Quelltext, Seitenleiste, Gliederung, Schriftgröße und das Untermenü "Darstellung" mit Farbschema, Schrift, Dichte und Textbreite.
- Unter **Gehe zu** findest du Schnellsuche, Seite öffnen, Befehle, Im Ordner suchen, Zurück, Vor und Begriffe.

Was gerade nicht geht, ist grau. Die Einstellungen findest du unter MarkdownCraft oder mit `Mod+,`. Eine neue Seite legst du in der App mit `Mod+N` an, im Browser mit `Mod+Alt+N`.

Beendest du die App mit "MarkdownCraft beenden" im Menü, schließt du ihr Fenster oder startest du sie aus den Einstellungen neu, übernimmt MarkdownCraft vorher, was in Feldern noch offen ist, etwa einen neuen Titel oder eine Formel, und sichert die Seite.

- Lässt sich ein Eintrag nicht übernehmen, etwa ein Titel, den es im Ordner schon gibt, bleibt die App offen. MarkdownCraft springt in das Feld und sagt dir dort, was nicht geht.
- Dauert das Sichern länger als ein paar Sekunden, fragt MarkdownCraft, ob du die letzten Änderungen verwerfen und trotzdem schließen willst. Wird das Sichern währenddessen fertig, geht die Frage von selbst zu, und die App endet.
- Reagiert MarkdownCraft gar nicht mehr, beendet ein zweites "MarkdownCraft beenden" die App nach ein paar Sekunden.

Beendest du die App über das Dock, meldest du dich ab oder fährst du den Rechner herunter, fragt das System MarkdownCraft nicht. Was dann in Feldern offen war, steht beim nächsten Start wieder im Feld, sobald du die Seite wieder bearbeitest, wenn sich dort inzwischen nichts geändert hat. Änderungen im Text, die noch nicht gespeichert waren, gehen dabei verloren.

## Zuletzt geöffnet

<!-- deckt: -->

Im Menü Ablage unter "Zuletzt geöffnet" stehen die zehn Bereiche und Dokumente, die du zuletzt offen hattest. Klick auf einen Eintrag, dann öffnet er bei der Seite, an der du zuletzt warst. Auf der Startseite stehen dieselben Einträge oben in der Liste ihres Speichers. Wenn du noch nichts geöffnet hast, steht im Menü "Noch nichts geöffnet".

## Neuer Bereich in der App

<!-- deckt: -->

Wenn du keinen Ordner aussuchen willst, legst du einen Bereich in einem eigenen Ordner der App an. Die Seiten darin sind trotzdem echte Markdown-Dateien.

Klick auf der Startseite unter "Dieser Rechner" auf "Neuer Bereich". Im Menü oben in der Seitenleiste, das du mit einem Klick auf den Namen des Bereichs öffnest, heißt der Eintrag "Neuer Bereich (In der App)".

Wo der Ordner liegt, zeigt dir "Im Dateimanager zeigen" im selben Menü. Diesen Eintrag gibt es auch im Menü jeder Zeile im Seitenbaum.

## Papierkorb des Systems

<!-- deckt: -->

Wenn du in der App eine Seite in den Papierkorb legst, landet sie mit ihren Unterseiten im Papierkorb des Systems. Von dort holst du sie wie jede andere Datei zurück. Die Rückfrage sagt dir das auch: "Die Dateien landen im Papierkorb des Systems und lassen sich dort wiederherstellen." Wie der Papierkorb funktioniert, steht unter [[Seiten ordnen#papierkorb|Papierkorb]].

## Änderungen von außen

<!-- deckt: -->

Die App beobachtet den offenen Ordner beziehungsweise die offene Datei. Wenn ein anderes Programm etwas ändert, siehst du es sofort: Neue, umbenannte und gelöschte Seiten erscheinen im Seitenbaum, und neuer Text erscheint in der offenen Seite.

- Wenn du an derselben Seite selbst geschrieben hast, fragt MarkdownCraft, welche Version gilt, siehe [[Speichern#änderungen-von-außen|Änderungen von außen]].
- Das gilt auch für reinen Text. Ändert ein anderes Programm eine `.txt`-Datei, siehst du gleich den neuen Stand.
- Was MarkdownCraft selbst speichert, löst keine Meldung aus.

## Mit der Cloud verbinden

<!-- deckt: -->

Die App verbindet sich mit der Cloud wie ein Telefon, mit einem Code. Danach hat sie die zentralen Speicher Cloud und NAS und die Anbindungen. Ein Passwort gibst du in der App nicht ein.

1. Öffne die Einstellungen mit `Mod+,` und wechsle zum Tab "Anbindungen".
2. Klick in der Karte "Cloud" auf "Cloud öffnen". Die Seite Geräte der Cloud öffnet sich im Browser.
3. Klick dort auf "Gerät koppeln". Die Cloud zeigt dir einen Code aus acht Zeichen.
4. Gib den Code in der App ins Feld "Code" ein und klick auf "Verbinden".

Danach steht in der Karte "Verbunden als", dein Konto und der Name des Geräts. In der Cloud siehst du den Rechner unter Geräte als "MarkdownCraft auf" und dem Namen des Rechners.

- Ein Code gilt zehn Minuten und nur einmal. Wenn er abgelaufen ist, holst du dir in der Cloud einen neuen.
- Die Verbindung liegt im Schlüsselbund des Rechners. Beim nächsten Start ist die App gleich wieder verbunden.
- Mit "Trennen" trennst du die App. Die Cloud vergisst das Gerät, und was noch nicht gesendet ist, bleibt auf dem Rechner. Du kannst die App auch in der Cloud unter Geräte trennen.
- Wenn die Verbindung nicht mehr gilt, etwa weil jemand das Gerät in der Cloud getrennt hat, sagt dir das eine Meldung. Du schreibst einfach weiter, und nach dem neuen Verbinden sendet MarkdownCraft alles.
- Die Liste der Anbindungen steht unter der Karte, sobald die App verbunden ist.

## Erweitert

<!-- deckt: -->

Unter "Erweitert" in der Karte "Cloud" stehen die Adressen des Sync-Dienstes und der Cloud, das Zertifikat und der Gerätename. Die App bringt alles schon mit, normalerweise änderst du hier nichts.

- **Sync-Dienst** ist die Adresse, über die MarkdownCraft deine Speicher erreicht, etwa `https://markdowncraft.example`. Das ist nicht die Adresse der Cloud.
- **Cloud** ist die Adresse der Cloud selbst. Dort holst du den Code.
- **Zertifikat** sagt, wem die App bei verschlüsselten Verbindungen vertraut. Mitgeliefert ist das Zertifikat der Zertifizierungsstelle. Mit "Datei wählen" nimmst du ein anderes, mit "Zurücksetzen" wieder das mitgelieferte.
- **Gerätename** ist der Name, unter dem der Rechner in der Cloud erscheint. Du änderst ihn vor dem Verbinden.

Mit "Prüfen" siehst du, wer unter einer Adresse antwortet. Steht beim Sync-Dienst die Adresse der Cloud, sagt dir "Prüfen" das und nennt die richtige Adresse. Mit "Übernehmen" gilt eine neue Adresse sofort, ohne Neustart. "Standard" holt die Adresse zurück, die die App mitbringt.

Jeder Sync-Dienst hat auf deinem Rechner seinen eigenen Stand. Wechselst du die Adresse, während noch Änderungen auf das Senden warten, bleiben sie für die alte Adresse aufgehoben, und eine Meldung sagt dir, wie viele es sind. Dieselbe Meldung kommt bei jedem Start, solange sie warten. MarkdownCraft sendet sie erst, wenn du wieder zur alten Adresse wechselst, nie an den neuen Dienst.

War gerade ein Bereich des alten Dienstes offen, speichert MarkdownCraft die offene Seite für die alte Adresse, auch wenn automatisches Speichern aus ist, und kehrt zur Startseite zurück. Lässt sich die Seite nicht speichern, etwa bei einem Konflikt, bleibt der Bereich offen, und eine Meldung sagt es. Dann klärst du die Seite und schließt den Bereich selbst.

## Inhalte aus dem Internet

<!-- deckt: -->

Bilder, Videos und Audio mit einer `https://`-Adresse zeigt die App genauso wie der Browser. Eingebettete Webseiten zeigt sie nur von Diensten, die als Anbindung eingerichtet sind. Alles andere lädt die App nur aus sich selbst, von deinem Sync-Dienst oder aus der mitgelieferten Zeichnungs-Anwendung.

- Kommt im Sync-Dienst eine neue Anbindung dazu, kannst du ihre Seiten nach einem Neustart der App einbetten. Die Einstellungen bieten dir den Neustart dann an.
- Webseiten von anderswo bettet die App nicht ein. Der Kasten der Einbettung bleibt dann leer. Im Browser zeigt MarkdownCraft sie wie gewohnt, siehe [[Bilder und Medien#einbetten|Einbetten]].
- Links mit `http:`, `https:` oder `mailto:` öffnet die App im Standardbrowser beziehungsweise im Mail-Programm, nie in einem eigenen Fenster. Andere Links öffnet sie nicht und sagt es dir, siehe [[Links und Begriffe#links-ins-internet|Links ins Internet]].
- Nach außen öffnet die App nur, was du selbst anklickst. Eine eingebettete Seite kann von sich aus nichts öffnen. Will sie eine fremde Seite in die App laden, sperrt die App das und sagt es dir.
