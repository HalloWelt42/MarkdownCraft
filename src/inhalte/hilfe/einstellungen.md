---
title: Einstellungen
icon: ⚙️
reihenfolge: 75
---
<!-- ausgabe: pro -->
In den Einstellungen findest du alles an einem Ort, aufgeteilt in Tabs. Jede Einstellung gilt sofort und bleibt in diesem Browser beziehungsweise in der App auf diesem Rechner gespeichert.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
In den Einstellungen findest du alles an einem Ort, aufgeteilt in Tabs. Jede Einstellung gilt sofort und bleibt in diesem Browser gespeichert.
<!-- /ausgabe -->

## Einstellungen öffnen
<!-- deckt: befehl:ansicht.einstellungen -->

Drück `Mod+,` oder klick unten in der Seitenleiste auf "Einstellungen". Du kannst auch im Fenster "Darstellung" auf "Alle Einstellungen" klicken oder in den Befehlen "Einstellungen" wählen.

<!-- bild: einstellungen-editor | Einstellungen mit den Tabs links und dem Tab Editor rechts -->

Auf dem Telefon stehen die Tabs als Symbole in einer Reihe oben, und der Name des offenen Tabs steht als Überschrift darunter. Die meisten Tabs haben eine eigene Adresse, etwa `/~einstellungen/editor`.

## Die Tabs

<!-- deckt: -->

- Unter **Darstellung** findest du alles aus dem Fenster "Darstellung". Dazu kommen "System hell" und "System dunkel", "Seitenleiste" (Seitenbaum links zeigen), "Breite der Seitenleiste", "Gliederung" (Überschriften rechts neben dem Text zeigen) und "Lesbare Zeilenlänge". Mit einem Doppelklick auf den Regler stellst du eine Seite mit angepasster Breite wieder auf diese Länge. Der Standard ist 80 Zeichen.
- Unter **Editor** findest du "Ansicht beim Öffnen" (Bearbeiten oder Lesen), "Werkzeugleiste", "Statusleiste", "Lesetempo", "Links vorschlagen" und "Zeichnungs-Anwendung". Beim "Lesetempo" stellst du ein, wie viele Wörter du in einer Minute liest. Danach rechnet die Statusleiste die Lesezeit aus. Bei "Links vorschlagen" bietet MarkdownCraft bekannte Seitentitel und Begriffe beim Schreiben als Link an. Bei "Zeichnungs-Anwendung" trägst du die Adresse einer eigenen Installation ein. Wenn das Feld leer ist, nimmt MarkdownCraft die eingebaute.
<!-- ausgabe: pro -->
- Unter **Speichern** stellst du "Automatisch speichern" mit der "Wartezeit" ein, von 0,3 bis 10 Sekunden nach der letzten Eingabe. Der Standard ist 0,8 Sekunden. Darunter kannst du unter "Je Speicher" für jeden Speicher etwas anderes einstellen, siehe [[Speichern#automatisch-speichern|Automatisch speichern]]. Unter "Ohne Netz" stellst du ein, was MarkdownCraft für unterwegs speichert, siehe [[Ohne Netz]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Unter **Speichern** stellst du "Automatisch speichern" mit der "Wartezeit" ein, von 0,3 bis 10 Sekunden nach der letzten Eingabe. Der Standard ist 0,8 Sekunden. Darunter kannst du unter "Je Speicher" für jeden Speicher etwas anderes einstellen, siehe [[Speichern#automatisch-speichern|Automatisch speichern]].
<!-- /ausgabe -->
- Unter **Dateien** findest du "Ordner für Anhänge", "Alle Dateien zeigen", "Große Dateien im Quelltext", "Sehr große Dateien in Ausschnitten", "SVG-Dateien als Block" und "Einträge auf der Startseite". Der Ordner für Anhänge gilt von der Seite aus, der Standard ist `assets`, und `{seite}` steht für den Dateinamen ohne Endung. Mit "Alle Dateien zeigen" siehst du im Seitenbaum auch Bilder und andere Dateien. Bei "Große Dateien im Quelltext" stellst du ein, ab welcher Größe eine Datei im Quelltext öffnet. Der Standard ist 2 MB. Bei "SVG-Dateien als Block" wählst du, bis zu welcher Größe eine abgelegte oder eingefügte SVG-Datei eine SVG-Grafik wird, deren Code du in der Seite bearbeitest. Größere bleiben Bilder, mit "Nie" jede. Der Standard ist 256 KB, siehe [[Bilder und Medien#dateien-einfügen-und-ablegen|Dateien einfügen und ablegen]]. Bei "Einträge auf der Startseite" wählst du, wie viele zuletzt geöffnete Einträge du je Speicher siehst, 3, 5, 10 oder 20. Der Standard ist 5, den Rest siehst du mit "Alle zeigen".
<!-- ausgabe: pro -->
- Unter **Sprache und Stimme** wählst du den Übersetzer, seinen Ersatz und die Zielsprache, dazu die Stimme zum Vorlesen, bis zu drei weitere Stimmen, das Tempo und das Mitlesen, siehe [[Übersetzen und Vorlesen#einstellungen|Einstellungen]].
- Unter **Drucken** findest du "Seitenränder", "Schriftgröße im Druck" und "Seitenzahlen" für Drucken und PDF, dazu "PDF im Browser bis" und, wenn es mehr als eine Möglichkeit gibt, "PDF erstellen", siehe [[Export und Drucken#pdf-exportieren|PDF exportieren]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Unter **Drucken** findest du "Seitenränder", "Schriftgröße im Druck" und "Seitenzahlen" für Drucken und PDF, dazu "PDF im Browser bis", siehe [[Export und Drucken#pdf-exportieren|PDF exportieren]].
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- Unter **Anbindungen** siehst du die Dienste im Heimnetz, siehe [[Speicher und Bereiche#anbindungen|Anbindungen]].
<!-- /ausgabe -->
- Unter **Kürzel** findest du alle Tastenkürzel mit einem Suchfeld.
- Unter **Info** stehen die Version, wo der offene Bereich liegt, ob MarkdownCraft ohne Netz bereit ist, und die Lizenzen.

## Zurücksetzen

<!-- deckt: -->

Unten in den Tabs Darstellung, Editor, Speichern, Dateien und Drucken steht "Alle Einstellungen zurücksetzen". Nach einer Rückfrage bekommen alle Einstellungen wieder ihre Standardwerte. Deine Seiten bleiben dabei unverändert.

## Lizenzen

<!-- deckt: -->

MarkdownCraft bringt Bausteine aus anderen Projekten mit. Welche das sind und unter welcher Lizenz sie stehen, siehst du so:

1. Öffne die Einstellungen mit `Mod+,`.
2. Wechsle zum Tab "Info".
3. Klick auf "Lizenzen".

<!-- ausgabe: pro -->
Die Bausteine stehen in Gruppen: App-Oberfläche, PDF-Satz im Browser, Sync-Dienst und in der App für den Rechner zusätzlich Desktop-App. Klapp eine Gruppe auf, dann siehst du jeden Baustein mit Name, Version und Lizenz und kannst darin suchen. Wenn du einen Baustein aufklappst, siehst du die vollständigen Lizenz- und Hinweistexte. Bei Lizenzen, die den Quelltext verlangen, steht dabei ein Link auf genau diese Version des Quelltexts.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Die Bausteine stehen in zwei Gruppen, App-Oberfläche und PDF-Satz im Browser. Klapp eine Gruppe auf, dann siehst du jeden Baustein mit Name, Version und Lizenz und kannst darin suchen. Wenn du einen Baustein aufklappst, siehst du die vollständigen Lizenz- und Hinweistexte. Bei Lizenzen, die den Quelltext verlangen, steht dabei ein Link auf genau diese Version des Quelltexts.
<!-- /ausgabe -->
