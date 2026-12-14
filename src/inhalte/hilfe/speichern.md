---
title: Speichern
icon: 💾
reihenfolge: 1
kapitel: arbeitsbereiche
---
Normalerweise musst du dich um das Speichern nicht kümmern: MarkdownCraft speichert von selbst, kurz nachdem du aufhörst zu tippen. Oben im Kopf der Seite siehst du jederzeit, ob alles gespeichert ist.

## Speichern

<!-- deckt: befehl:datei.speichern -->

Wenn du ohne Pause weiterschreibst, speichert MarkdownCraft spätestens 10 Sekunden nach der ersten Änderung. Gespeichert wird nur, was sich wirklich geändert hat.

Mit `Mod+S` speicherst du sofort, ohne die Pause abzuwarten. Denselben Befehl findest du in den Befehlen unter "Speichern". Wenn du automatisches Speichern ausgeschaltet hast, steht im Kopf außerdem die Taste "Speichern".

## Automatisch speichern

<!-- deckt: -->

<!-- ausgabe: pro -->
Du kannst einstellen, ob MarkdownCraft von selbst speichert und wie lange es nach dem Tippen wartet. Das stellst du einmal für alle Speicher ein und bei Bedarf für jeden Speicher einzeln, also für Cloud, NAS, im Browser, Ordner auf dem Rechner und in der App. So kann zum Beispiel die Cloud sofort speichern und ein Ordner auf dem Rechner nur, wenn du es willst.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Du kannst einstellen, ob MarkdownCraft von selbst speichert und wie lange es nach dem Tippen wartet. Das stellst du einmal für alle Speicher ein und bei Bedarf für jeden Speicher einzeln, also im Browser und für Ordner auf dem Rechner. So kann zum Beispiel der Browser sofort speichern und ein Ordner auf dem Rechner nur, wenn du es willst.
<!-- /ausgabe -->

1. Öffne die Einstellungen mit `Mod+,`.
2. Wechsle zum Tab "Speichern".
3. Stell oben "Automatisch speichern" und die "Wartezeit" ein.
4. Darunter kannst du unter "Je Speicher" für einzelne Speicher etwas anderes wählen.

```beispiel
> [!tip] Nur speichern, wenn du es willst
> Wähl in den Einstellungen im Tab "Speichern" unter "Je Speicher" bei "Ordner auf dem Rechner" die Einstellung "Aus". Danach steht im Kopf "Nicht gespeichert" mit der Taste "Speichern", bis du `Mod+S` drückst.
```

- "Standard" übernimmt die Einstellung von oben. "Aus" oder zum Beispiel "Nach 3 s" gilt nur für diesen einen Speicher.
<!-- ausgabe: pro -->
- Es stehen nur die Speicher da, die es in diesem Browser beziehungsweise in der App gibt. Cloud und NAS erscheinen, sobald der Sync-Dienst eingerichtet ist.
<!-- /ausgabe -->
- Wenn automatisches Speichern aus ist und du etwas geändert hast, fragt MarkdownCraft nach, bevor du die Seite wechselst, den Bereich schließt, die Begriffe öffnest oder die Seite in den Papierkorb legst.
<!-- ausgabe: pro -->
  In der App fragt MarkdownCraft auch, bevor du sie mit "MarkdownCraft beenden" im Menü beendest, ihr Fenster schließt oder sie neu startest. Du wählst dann "Speichern", "Nicht speichern" oder "Abbrechen", und MarkdownCraft zeigt dir, welche Datei wo betroffen ist. Beendest du die App über das Dock, meldest du dich ab oder fährst du den Rechner herunter, fragt das System MarkdownCraft nicht, siehe [[App für den Rechner#menü|Menü der App]].
<!-- /ausgabe -->
- Wenn du im Browser den Tab oder das Fenster schließt, zeigt der Browser seinen eigenen Hinweis. Mehr erlaubt der Browser an dieser Stelle nicht.
- Beim Umbenennen und Verschieben bleiben ungespeicherte Änderungen erhalten, und die Seite bleibt offen. "Links umschreiben" und Änderungen an Begriffen speichern die offene Seite vorher, weil sie Dateien umschreiben.
- Ein neues Dokument ohne Ort sichert MarkdownCraft immer sofort, siehe [[Einzelne Dokumente#neues-dokument|Neues Dokument]].

## Speicherzustand

<!-- deckt: -->

Oben im Kopf jeder Seite und jedes Dokuments steht, ob alles gespeichert ist:

- "Gespeichert 22:41" heißt, dass alles in der Datei steht. Die Uhrzeit ist die Zeit des letzten Speicherns, an einem anderen Tag steht das Datum dabei.
- "Speichert ..." heißt, dass MarkdownCraft gerade schreibt. Ein Punkt heißt, dass MarkdownCraft gleich von selbst speichert.
<!-- ausgabe: pro -->
- "Wartet auf Netz" heißt, dass Cloud oder NAS gerade nicht erreichbar sind. Der Text liegt sicher in diesem Browser beziehungsweise auf diesem Rechner und wird gesendet, sobald die Verbindung wieder steht. Es geht nichts verloren.
- "Wartet auf dich" heißt, dass vor dieser Seite ein vorgemerkter Umbau auf deine Entscheidung wartet, siehe [[Ohne Netz#wenn-ein-anderes-gerät-schneller-war|Wenn ein anderes Gerät schneller war]].
<!-- /ausgabe -->
- "Nicht gespeichert" mit der Taste "Speichern" heißt, dass automatisches Speichern für diesen Speicher aus ist.
- "Nicht gespeichert" in Rot mit "Erneut versuchen" heißt, dass beim Speichern etwas schiefging. Deine Änderungen sind noch da.
<!-- ausgabe: pro -->
  Mehr dazu unter [[#wenn-der-speicher-nichts-annimmt|Wenn der Speicher nichts annimmt]].
<!-- /ausgabe -->
- "Konflikt" mit der Taste "Lösen" heißt, dass ein anderes Programm die Datei geändert hat, während du auch daran geschrieben hast. Siehe [[#änderungen-von-außen|Änderungen von außen]].
<!-- ausgabe: pro -->
- "Gesichert 22:41" steht bei einem neuen Dokument ohne Ort. Es liegt im Speicher des Browsers beziehungsweise der App, bis du ihm einen Ort gibst.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- "Gesichert 22:41" steht bei einem neuen Dokument ohne Ort. Es liegt im Speicher des Browsers, bis du ihm einen Ort gibst.
<!-- /ausgabe -->

Tipp auf den Zustand, dann nennt MarkdownCraft dir die Ursache. Wenn der Kopf zu eng ist, steht der Speicherzustand oben im Seitenmenü, und ein Punkt am Seitenmenü weist darauf hin, siehe [[Ansicht und Darstellung#enger-kopf|Enger Kopf]].

<!-- ausgabe: pro -->
## Wenn der Speicher nichts annimmt

<!-- deckt: -->

Manchmal nimmt die Cloud oder das NAS eine Änderung nicht an, weil der Speicher voll oder die Datei zu groß ist. Dann steht im Kopf "Nicht gespeichert" in Rot, und eine Meldung nennt den Grund. Dein Text bleibt in diesem Browser beziehungsweise auf diesem Rechner. Er geht auch nicht verloren, wenn du die Seite wechselst, neu lädst oder ohne Netz weiterschreibst. Öffnest du die Seite wieder, steht er darin, und die Meldung nennt noch einmal den Grund.

- Ist der Speicher voll, versucht MarkdownCraft es von selbst wieder: beim nächsten Verbinden, beim Start und nach 1, 5, 15 und 60 Minuten, danach jede Stunde. Gib in der Cloud beziehungsweise auf dem NAS Platz frei, dann wird die Änderung beim nächsten Versuch gesendet.
- Ist die Datei zu groß, nennt die Meldung ihre Größe und die Grenze des Sync-Dienstes. Die Grenze liegt bei 100 MB. MarkdownCraft schickt diesen Stand nicht noch einmal. Mach die Seite kleiner, etwa indem du große Teile in eine eigene Seite verschiebst, dann wird der neue Stand gesendet.
- Umbenennen, Verschieben und Papierkorb gehen trotzdem. Der gehaltene Text zieht mit an den neuen Ort beziehungsweise als eigene Datei in den Papierkorb.
<!-- /ausgabe -->

## Änderungen von außen

<!-- deckt: -->

Wenn ein anderes Programm die offene Datei ändert, merkt MarkdownCraft das und zeigt den neuen Stand, solange du selbst nichts geändert hast. Hast du in der Zwischenzeit auch geschrieben, steht im Kopf "Konflikt". Klick auf "Lösen", dann siehst du beide Versionen nebeneinander und entscheidest, welche gilt.

<!-- bild: konflikt | Dialog "Die Datei wurde außerhalb geändert" mit beiden Versionen und den Knöpfen Meine behalten, Datei übernehmen, Später -->

- Mit "Meine behalten" schreibst du deinen Text in die Datei. Mit "Datei übernehmen" gilt der Text aus der Datei. Mit "Später" lässt du dir Zeit. Kopier dir vorher, was du aus der anderen Version behalten willst.
- Wird die offene Datei außerhalb gelöscht, bekommst du eine Meldung. Wenn du weiterschreibst, legt MarkdownCraft die Datei neu an.
<!-- ausgabe: pro -->
- In der Cloud und auf dem NAS gibt es diesen Dialog nie. Änderungen anderer Geräte kommen dort von selbst an, und der Sync-Dienst führt sie mit deinen zusammen.
- In der App für den Rechner beobachtet MarkdownCraft Ordner und Dateien selbst, siehe [[App für den Rechner#änderungen-von-außen|Änderungen von außen in der App]].
<!-- /ausgabe -->
