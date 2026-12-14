---
title: Einzelne Dokumente
icon: 📄
reihenfolge: 2
kapitel: arbeitsbereiche
---
MarkdownCraft öffnet auch eine einzelne Datei, ohne Bereich drumherum. Markdown bearbeitest du dort mit allen Werkzeugen, reinen Text so, wie er ist.

## Dokument öffnen

<!-- deckt: -->

Du kannst eine einzelne `.md`-, `.markdown`- oder `.txt`-Datei öffnen, auch eine Handschrift-Notiz mit der Endung `.handschrift.svg`. Dann gibt es keine Seitenleiste und keinen Seitenbaum, nur die Datei und darüber einen schmalen Kopf.

1. Geh zur Startseite.
<!-- ausgabe: pro -->
2. Klick unter "Dieser Browser" bei "Öffnen" auf "Datei öffnen". In der App für den Rechner heißt der Speicher "Dieser Rechner".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
2. Klick unter "Dieser Browser" bei "Öffnen" auf "Datei öffnen".
<!-- /ausgabe -->
3. Wähl die Datei aus.

Du kannst auch in der Schnellsuche nach `>` den Befehl "Datei öffnen" wählen, oben in der Seitenleiste auf den Namen des Bereichs klicken und "Datei öffnen ..." wählen oder die Datei einfach auf MarkdownCraft ziehen, siehe [[#hineinziehen|Hineinziehen]].

- Die Datei bleibt, wo sie ist. MarkdownCraft speichert genau in diese Datei, und nur dann, wenn du etwas änderst.
- Wenn der Browser keine echten Dateien öffnen kann, bearbeitest du eine Kopie im Browser, siehe [[#dokumente-im-browser|Dokumente im Browser]].
<!-- ausgabe: pro -->
- Einzelne Dokumente stehen danach auf der Startseite in der Liste von "Dieser Browser" beziehungsweise "Dieser Rechner" mit "Datei" dahinter, Dokumente im Browser mit "Browser".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Einzelne Dokumente stehen danach auf der Startseite in der Liste von "Dieser Browser" mit "Datei" dahinter, Dokumente im Browser mit "Browser".
<!-- /ausgabe -->
- Eine andere Datei, etwa ein Bild, öffnet MarkdownCraft nicht als Dokument. Du bekommst dann eine Meldung, welche Dateien gehen.

## Kopf eines Dokuments

<!-- deckt: -->

Ein einzelnes Dokument hat statt Seitenleiste und Pfad einen schmalen Kopf. Links stehen das Haus für die Startseite und der Dateiname. Rechts stehen der Speicherzustand, "Speichern unter", die Ansicht, die Darstellung, die Gliederung und das Seitenmenü.

- Neben dem Namen steht, wo die Datei liegt, wenn sie nicht auf dem Rechner liegt: "Noch ohne Ort" bei einem neuen Dokument und "Im Browser" bei einer Kopie im Browser.
<!-- ausgabe: pro -->
- Der Speicherzustand zeigt zum Beispiel "Gespeichert 22:41", "Wartet auf Netz" oder "Nicht gespeichert", siehe [[Speichern#speicherzustand|Speicherzustand]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Der Speicherzustand zeigt zum Beispiel "Gespeichert 22:41" oder "Nicht gespeichert", siehe [[Speichern#speicherzustand|Speicherzustand]].
<!-- /ausgabe -->
- Seitenbaum, Begriffe und `Mod+Shift+B` gibt es hier nicht, weil kein Bereich offen ist.
- Die Gliederung gibt es nur bei Markdown.
- Eine Handschrift-Notiz hat statt dieses Kopfs ihre eigene Leiste. "Speichern unter", "In Ordner öffnen", der Speicherzustand und die Darstellung stehen dort im Menü mit den drei Punkten, siehe [[Handschrift#die-leiste|Die Leiste]].
- In einem schmalen Fenster stehen die Tasten ohne Beschriftung da. In einem ganz schmalen Fenster wählst du die Ansicht im Seitenmenü.
- Wenn der Kopf zu eng für alles ist, etwa auf dem Telefon mit großer Schrift, bleiben nur Haus, Dateiname und Seitenmenü stehen. Netz, Speicherzustand, "Speichern unter", "In Ordner öffnen", Darstellung, Ansicht und Gliederung findest du dann oben im Seitenmenü. Reicht der Platz auch dann nicht für den Dateinamen, steht ganz oben im Seitenmenü auch "Zur Startseite", siehe [[Ansicht und Darstellung#enger-kopf|Enger Kopf]].

## Neues Dokument

<!-- deckt: -->

<!-- ausgabe: pro -->
Mit einem neuen Dokument schreibst du sofort los, als Markdown, als reiner Text oder als [[Handschrift#handschrift-notiz-anlegen|Handschrift-Notiz]]. Den Ort wählst du später mit "Speichern unter". Bis dahin sichert MarkdownCraft das Dokument ab der ersten Änderung im Speicher des Browsers beziehungsweise der App. So geht nichts verloren.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Mit einem neuen Dokument schreibst du sofort los, als Markdown, als reiner Text oder als [[Handschrift#handschrift-notiz-anlegen|Handschrift-Notiz]]. Den Ort wählst du später mit "Speichern unter". Bis dahin sichert MarkdownCraft das Dokument ab der ersten Änderung im Speicher des Browsers. So geht nichts verloren.
<!-- /ausgabe -->

1. Geh zur Startseite.
<!-- ausgabe: pro -->
2. Klick unter "Dieser Browser" beziehungsweise "Dieser Rechner" bei "Neues Dokument" auf "Markdown", "Text" oder "Handschrift".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
2. Klick unter "Dieser Browser" bei "Neues Dokument" auf "Markdown", "Text" oder "Handschrift".
<!-- /ausgabe -->
3. Schreib los.

"Handschrift" gibt es am Telefon nicht, weil man dort nicht zeichnen kann.

```beispiel
> [!tip] Erst schreiben, dann speichern
> Schreib einfach los. Mit `Mod+S` oder "Speichern unter" bekommt das Dokument seinen Namen und seinen Ort.
```

- Solange das Dokument keinen Ort hat, steht im Kopf "Noch ohne Ort", und "Speichern unter" ist hervorgehoben.
- Die Sicherung findest du auf der Startseite in der Liste, mit "Entwurf" dahinter. Du kannst das Dokument also jederzeit schließen und dort mit einem Klick wieder öffnen.
- Wenn du in einem neuen Dokument nichts änderst, bleibt nach dem Schließen nichts übrig.
- Hat der Browser keinen eigenen Speicher, etwa ohne sichere Verbindung, kann MarkdownCraft das Dokument nicht sichern. Dann fragt es beim Schließen nach.
- Als Namen schlägt MarkdownCraft die erste Zeile mit Text vor. HTML wie eine Tabelle zählt dabei nicht. Eine Handschrift-Notiz bekommt ihren Titel als Namen.

## Speichern unter

<!-- deckt: befehl:datei.speichern, befehl:datei.speichernUnter -->

<!-- ausgabe: pro -->
Mit "Speichern unter" speicherst du das Dokument unter einem neuen Namen an einem neuen Ort. Danach arbeitest du dort weiter, und die alte Datei bleibt, wie sie war. Die Sicherung eines neuen Dokuments kommt dabei in den Papierkorb im Browser, in der App in den Papierkorb des Systems. Von dort kannst du sie bei Bedarf zurückholen.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Mit "Speichern unter" speicherst du das Dokument unter einem neuen Namen an einem neuen Ort. Danach arbeitest du dort weiter, und die alte Datei bleibt, wie sie war. Die Sicherung eines neuen Dokuments kommt dabei in den Papierkorb im Browser. Von dort kannst du sie bei Bedarf zurückholen.
<!-- /ausgabe -->

1. Klick im Kopf des Dokuments auf "Speichern unter" oder drück `Mod+Shift+S`. Bei einem neuen Dokument kommst du auch mit `Mod+S` oder dem Befehl "Speichern" hierher.
2. Gib einen Dateinamen ein.
3. Wähl einen Ort.

<!-- bild: speichern-unter | Kopf eines neuen Dokuments mit geöffnetem Fenster "Speichern unter": Feld Dateiname und die Orte Als Datei und Im Browser -->

Diese Orte gibt es:

<!-- ausgabe: pro -->
- "Als Datei" legt eine neue Datei auf dem Rechner an. Der Browser beziehungsweise das System fragt dich nach dem Ordner.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- "Als Datei" legt eine neue Datei auf dem Rechner an. Der Browser fragt dich nach dem Ordner.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- "Im Browser" speichert das Dokument nur in diesem Browser, siehe [[#dokumente-im-browser|Dokumente im Browser]]. In der App heißt dieser Ort "In der App" und speichert das Dokument im Speicher der App auf diesem Rechner.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- "Im Browser" speichert das Dokument nur in diesem Browser, siehe [[#dokumente-im-browser|Dokumente im Browser]].
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- "Cloud" und "NAS" legen das Dokument in einen Bereich dort, dann ist es auf allen Geräten da. Ein Fenster fragt dich nach dem Bereich, vorhanden oder neu, und zeigt, wohin die Datei kommt. Danach ist der Bereich offen, mit dem Dokument als Seite. Beide Orte stehen nur da, solange sie erreichbar sind.
<!-- /ausgabe -->

"Speichern unter" gibt es nur bei einem einzelnen Dokument. In einem Bereich mit Seitenbaum liegt jede Seite schon an ihrem Ort.

Die Endung ergänzt MarkdownCraft selbst: `.md` für Markdown und `.txt` für Text. Wenn du selbst eine Endung dazuschreibst, bleibt sie so. Es stehen immer nur die Orte zur Wahl, die gerade gehen.

## In Ordner öffnen

<!-- deckt: -->

Mit "In Ordner öffnen" im Kopf des Dokuments öffnest du den Ordner, in dem das Dokument liegt, als Bereich. Das Dokument bleibt dabei offen. Dann hast du Seitenbaum, Links und Begriffe für alle Seiten in diesem Ordner.

- Im Browser wählst du den Ordner einmal selbst aus. Nimm den Ordner, in dem die Datei liegt, sonst bekommst du eine Meldung.
- Die Taste steht nur da, wenn MarkdownCraft an den Ordner herankommt. Bei einer Kopie im Browser fehlt sie.

## Reiner Text

<!-- deckt: -->

Eine `.txt`-Datei öffnet MarkdownCraft als reinen Text. Das ist ein schlichter Editor ohne Markdown, ohne Slash-Menü und ohne Formatierung. Gespeichert wird Zeichen für Zeichen das, was du siehst.

Reinen Text bekommst du, wenn du eine `.txt`-Datei öffnest, ein neues Dokument als "Text" anlegst oder in einem Bereich im Seitenbaum auf eine `.txt`-Datei klickst.

```beispiel
> [!info] Bleibt, wie es ist
> Sterne, Rauten und Striche sind in reinem Text einfach Zeichen. Zeilenenden und ein BOM am Anfang der Datei behält MarkdownCraft genau so, wie sie in der Datei stehen.
```

- Es gibt zwei Ansichten, Bearbeiten und Lesen. Lesen zeigt den Text unverändert, nur ohne Cursor.
- Die Schrift richtet sich nach der Einstellung "Schrift" in der Darstellung, also Sans, Serif oder Mono.
- Suchen und Ersetzen (`Mod+F`), Export und Drucken gehen wie bei jeder Seite. Statt "Exportieren als Markdown" heißt der Befehl hier "Exportieren als Text", siehe [[#text-exportieren|Text exportieren]].
- Statt "Als Markdown kopieren" steht im Seitenmenü "Text kopieren".
- In einem Bereich stehen `.txt`-Dateien im Seitenbaum wie Seiten. Wenn du in den Einstellungen im Tab "Dateien" "Alle Dateien zeigen" einschaltest, öffnen auch Dateien wie `.log`, `.csv` oder `.json` als reiner Text.
- Wenn eine Markdown-Seite und eine Textdatei gleich heißen, zeigt MarkdownCraft beide mit Endung an, etwa "Notiz.md" und "Notiz.txt".

## Text exportieren

<!-- deckt: befehl:datei.exportText -->

So lädst du reinen Text als Datei herunter, Zeichen für Zeichen so, wie er gespeichert ist. Die Datei behält ihre Endung, etwa `.txt` oder `.log`, ihre Zeilenenden und ihr BOM.

Öffne das Seitenmenü mit den drei Punkten oben rechts und wähl unter "Exportieren" den Eintrag "Text". Du kannst auch in der Schnellsuche nach `>` den Befehl "Exportieren als Text" wählen.

- Den Befehl gibt es nur bei reinem Text. Bei Markdown heißt er "Exportieren als Markdown", siehe [[Export und Drucken#export|Export]].
- Ein neues Dokument ohne Ort bekommt den Namen aus seinem Titel und die Endung `.txt`.
- So wird aus einem Dokument im Browser eine echte Datei auf dem Rechner.

## Hineinziehen

<!-- deckt: -->

Zieh einen Ordner oder eine `.md`- oder `.txt`-Datei auf MarkdownCraft, dann ist sie sofort offen. Ein Ordner öffnet als Bereich, eine Datei als einzelnes Dokument.

<!-- ausgabe: pro -->
Du kannst auf die Startseite ziehen oder auf das offene Fenster. In der App für den Rechner geht es auch über das Symbol im Dock.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Du kannst auf die Startseite ziehen oder auf das offene Fenster.
<!-- /ausgabe -->

- Auf der Startseite färbt sich beim Ziehen die Fläche, und oben steht "Zum Öffnen loslassen".
- Bilder und andere Dateien, die du auf den Text einer Markdown-Seite ziehst, werden Anhänge, siehe [[Bilder und Medien#dateien-einfügen-und-ablegen|Dateien einfügen und ablegen]].
- Wenn du eine Datei auf reinen Text ziehst, öffnet sie als eigenes Dokument. Ihr Inhalt landet nie aus Versehen im offenen Text.
- Kann der Browser keine echten Dateien öffnen, wird eine gezogene Datei zur Kopie im Browser. Für Ordner legst du dann einen neuen Bereich an.

## Dokumente im Browser

<!-- deckt: -->

Manche Browser, etwa auf dem Tablet, können keine echten Dateien öffnen. Dort bearbeitest du eine Kopie im Speicher des Browsers. Die Kopie entsteht, wenn du "Datei öffnen" wählst, eine Datei hineinziehst oder unter "Speichern unter" den Ort "Im Browser" wählst. Unter "Hinweise" auf der Startseite steht dann bei "Datei öffnen", dass du eine Kopie in diesem Browser bearbeitest.

- Die Originaldatei bleibt, wie sie ist. Beim Öffnen bekommst du eine Meldung, dass du jetzt die Kopie bearbeitest.
- Die Kopie gibt es nur in diesem Browser. Im Kopf steht deshalb "Im Browser".
- Alle Dokumente im Browser stehen auf der Startseite in der Liste von "Dieser Browser", jedes nur einmal, mit "Browser", der Größe und der Zeit der letzten Änderung. Mit einem Klick öffnest du sie. Unter "Mehr" am Ende der Zeile findest du "Übernehmen", "Herunterladen" und "In den Papierkorb", siehe [[#papierkorb-im-browser|Papierkorb im Browser]].
- Eine echte Datei bekommst du mit "Herunterladen" in der Liste oder im Seitenmenü unter "Exportieren" mit "Markdown" beziehungsweise "Text".
- Hat ein neues Dokument noch keinen Ort, steht "Entwurf" dahinter.
<!-- ausgabe: pro -->
- In die Cloud, auf das NAS oder als Datei auf den Rechner bringst du es mit "Übernehmen", siehe [[#übernehmen|Übernehmen]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Als Datei auf den Rechner bringst du es auch mit "Übernehmen", siehe [[#übernehmen|Übernehmen]].
<!-- /ausgabe -->

## Übernehmen

<!-- deckt: -->

<!-- ausgabe: pro -->
Was im Browser liegt, kannst du an einen festen Ort bringen. Dokumente und Bereiche aus dem Browser kommen in die Cloud oder auf das NAS, ein Dokument als Datei auf den Rechner und ein Bereich in einen Ordner auf dem Rechner. Du kannst dabei kopieren oder verschieben. Beim Verschieben kommt das Original in den Papierkorb im Browser. Du findest es unter "Dieser Browser" im Papierkorb, ein Dokument in der Gruppe "Dokumente" und einen Bereich in der Gruppe "Bereiche".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Was im Browser liegt, kannst du an einen festen Ort bringen. Ein Dokument kommt als Datei auf den Rechner, ein Bereich in einen Ordner auf dem Rechner. Du kannst dabei kopieren oder verschieben. Beim Verschieben kommt das Original in den Papierkorb im Browser. Du findest es unter "Dieser Browser" im Papierkorb, ein Dokument in der Gruppe "Dokumente" und einen Bereich in der Gruppe "Bereiche".
<!-- /ausgabe -->

1. Geh zur Startseite.
2. Klick bei einem Dokument oder einem Bereich im Browser am Ende der Zeile auf "Mehr" und wähl "Übernehmen".
3. Wähl das Ziel und ob du kopieren oder verschieben willst.
4. Prüf in der Liste, welche Dateien wohin kommen, und bestätige.

<!-- ausgabe: pro -->
```beispiel
> [!tip] Notizen in die Cloud
> Tippe auf der Startseite unter "Dieser Browser" beim Bereich "Notizen" auf "Mehr" und dann auf "Übernehmen". Wähl "Cloud" und "Verschieben" und tippe dann auf "Verschieben". Die Liste darunter zeigt jede Datei, die mitgeht.
```
<!-- /ausgabe -->
<!-- ausgabe: basic -->
```beispiel
> [!tip] Notizen auf den Rechner
> Klick auf der Startseite unter "Dieser Browser" beim Bereich "Notizen" auf "Mehr" und dann auf "Übernehmen". Wähl "In einen Ordner auf dem Rechner" und "Verschieben" und klick dann auf "Verschieben". Die Liste darunter zeigt jede Datei, die mitgeht.
```
<!-- /ausgabe -->

<!-- ausgabe: pro -->
- Es steht nur zur Wahl, was gerade geht: Cloud und NAS, solange sie erreichbar sind, und der Rechner nur, wenn der Browser echte Dateien schreiben kann. Gibt es kein Ziel, fehlt die Taste.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Der Rechner steht nur zur Wahl, wenn der Browser echte Dateien schreiben kann. Sonst fehlt die Taste.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- Ein Dokument kommt in einen vorhandenen oder neuen Bereich. Ein Bereich wird zu einem neuen Bereich mit seinem Namen. Gibt es den Namen schon, hängt MarkdownCraft eine Zahl an.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Für ein Dokument wählst du Ordner und Namen im Speicherdialog. Für einen Bereich wählst du einen Ordner, darin legt MarkdownCraft einen Ordner mit dem Namen des Bereichs an.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- Beim Verschieben bleibt das Original, bis alles angekommen ist. Reißt die Verbindung ab, liegt die Kopie im Ausgang dieses Browsers und wird später gesendet. Das Original bleibt dann im Browser. Sobald die Kopie angekommen ist, legst du das Original selbst in den Papierkorb. Ein zweites Übernehmen würde nur eine weitere Kopie anlegen.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Beim Verschieben bleibt das Original, bis alles angekommen ist.
<!-- /ausgabe -->
- Ändert sich ein Bereich, während MarkdownCraft ihn übernimmt, bleibt das Original ebenfalls liegen. In den Papierkorb kommt nur genau der Stand, der übernommen wurde.
- Begriffe und die Reihenfolge im Seitenbaum kommen mit, der Papierkorb eines Bereichs nicht.

## Papierkorb im Browser

<!-- deckt: -->

Im Browser gibt es keinen Papierkorb des Systems. Deshalb legt MarkdownCraft ein Dokument aus dem Browser beim Löschen zuerst in einen eigenen Papierkorb im Browser. Von dort holst du es zurück. Endgültig gelöscht ist es erst, wenn du den Papierkorb selbst leerst.

1. Klick auf der Startseite bei einem Dokument im Browser am Ende der Zeile auf "Mehr" und wähl "In den Papierkorb".
2. Lies, was passiert, und bestätige mit "In den Papierkorb".

Darunter klappst du "Papierkorb" auf. In der Gruppe "Dokumente" stehen dort "Wiederherstellen" und "Endgültig leeren".

- Der Eintrag unter "Zuletzt geöffnet" verschwindet mit dem Dokument.
- "Endgültig leeren" zeigt dir vorher alle Dokumente, die gelöscht werden. Danach kannst du sie nicht mehr zurückholen.
- Wiederhergestellte Dokumente stehen wieder in der Liste, mit demselben Namen und Inhalt wie vorher.
- Gelöschte Bereiche aus dem Browser stehen im selben Papierkorb in der Gruppe "Bereiche", auch nach "Verschieben" mit "Übernehmen", siehe [[Speicher und Bereiche#bereich-in-den-papierkorb|Bereich in den Papierkorb]]. Jede Gruppe hat ihr eigenes "Endgültig leeren".
- MarkdownCraft leert den Papierkorb nie von selbst.
