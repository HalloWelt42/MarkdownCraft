---
title: Kommentare
icon: 💬
reihenfolge: 9
kapitel: schreiben
---
Mit einem Kommentar merkst du etwas zu einer Stelle im Text an, ohne den Text zu ändern. Andere antworten darauf, und wenn alles geklärt ist, setzt ihr den Faden auf erledigt.

## Kommentar schreiben
<!-- deckt: befehl:bearbeiten.kommentar -->

Markier die Stelle, um die es geht. Dann tippst du im Menü über der Markierung auf die Sprechblase, wählst im Kontextmenü "Kommentar" oder drückst `Mod+Alt+M`.

Rechts geht die Spalte mit den Kommentaren auf. Oben steht die markierte Stelle und darunter ein Feld für deinen Text. Mit "Speichern" oder `Mod+Enter` ist der Kommentar da, mit Esc verwirfst du ihn. Die Stelle im Text ist danach leicht farbig hinterlegt.

<!-- ausgabe: pro -->
Adressen wie `https://...`, Wiki-Links wie `[[Seite#Abschnitt]]` und Kennungen von Karten der Pinnwand wie `TRI-4` werden im Kommentar zu Links. Ein Klick öffnet das Ziel. Kennungen sind nur Links, wenn die Anbindung Pinnwand eingerichtet ist (Einstellungen, Anbindungen).
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Adressen wie `https://...` und Wiki-Links wie `[[Seite#Abschnitt]]` werden im Kommentar zu Links. Ein Klick öffnet das Ziel.
<!-- /ausgabe -->

## Blöcke und die ganze Seite

Ein Diagramm, eine Formel, ein Bild oder einen anderen Block kommentierst du als Ganzes. Tipp auf den Griff links neben dem Block und wähl im Menü "Kommentieren". Ist der Block gewählt, geht das auch mit `Mod+Alt+M`. Ein kommentierter Block ist leicht farbig hinterlegt, und oben rechts steht eine Marke mit der Zahl seiner Fäden. Ein Tipp auf die Marke zeigt den Faden in der Spalte.

In der Spalte steht über dem Kommentar, welcher Block gemeint ist, etwa "Diagramm" mit dem Anfang seines Inhalts. Kommentieren geht bei Diagrammen, SVG, Code, Formeln, Tabellen, Hinweisboxen, Bildern, Tönen, Videos, PDF, Zeichnungen, Handschrift und Einbettungen. Wählst du "Kommentieren" am Griff eines Absatzes, nimmt MarkdownCraft seinen ganzen Text als Stelle.

Eine Anmerkung zur ganzen Seite schreibst du mit "Zur Seite" oben in der Spalte oder mit "Seite kommentieren" im Menü der Seite mit den drei Punkten. Solche Fäden stehen in der Spalte ganz oben, mit "Ganze Seite" und dem Titel. Sie gehen auch in den Ansichten Lesen und Quelltext.

## Kommentare ansehen
<!-- deckt: befehl:ansicht.kommentare -->

Die Sprechblase oben im Kopf der Seite öffnet und schließt die Spalte. Die Zahl daran sagt dir, wie viele Fäden noch offen sind.

- Klick auf eine hinterlegte Stelle im Text, dann siehst du ihren Kommentar in der Spalte.
- Klick auf einen Kommentar in der Spalte, dann springt der Text zu seiner Stelle.
- Die Fäden stehen in der Reihenfolge ihrer Stellen im Text, Fäden zur ganzen Seite stehen oben.
- Auf einem breiten Bildschirm steht die Spalte neben dem Text. Wenn der Platz nicht reicht, liegt sie über dem Text, und am Telefon steht sie unten als Leiste.
- Ob die Spalte neben dem Text gleich offen ist, stellst du unter Einstellungen bei Darstellung ein.

## Antworten und erledigen

Wenn du einen Faden wählst, steht unter dem letzten Kommentar das Feld "Antworten". Deine Antwort hängt dann am selben Faden.

Mit dem Haken am ersten Kommentar setzt du den Faden auf erledigt. Erledigte Fäden blendet die Spalte aus, und ihre Stelle ist im Text nicht mehr hinterlegt. Oben in der Spalte zeigt die Taste mit der Zahl der erledigten Fäden sie wieder an. Dort öffnest du einen Faden auch wieder, wenn noch etwas offen ist.

## Bearbeiten und löschen

Bearbeiten und Löschen findest du im Menü mit den drei Punkten an jedem Kommentar. Ein bearbeiteter Kommentar trägt den Vermerk "bearbeitet".

<!-- ausgabe: pro -->
Vor dem Löschen zeigt dir MarkdownCraft, was wegkommt, mit Seite und Datei. Löschst du den ersten Kommentar eines Fadens, kommen auch alle Antworten weg. Erst wenn du das bestätigst, ist der Kommentar gelöscht, und zwar auf allen Geräten.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Vor dem Löschen zeigt dir MarkdownCraft, was wegkommt, mit Seite und Datei. Löschst du den ersten Kommentar eines Fadens, kommen auch alle Antworten weg. Erst wenn du das bestätigst, ist der Kommentar gelöscht.
<!-- /ausgabe -->

## Wenn sich der Text ändert

Ein Kommentar bleibt an seiner Stelle, auch wenn du davor etwas schreibst oder Absätze verschiebst. Dafür merkt sich MarkdownCraft den markierten Text und ein kurzes Stück davor und danach. Änderst du den markierten Text selbst, findet MarkdownCraft die Stelle über dieses Stück davor und danach.

Findet MarkdownCraft die Stelle nicht mehr, etwa weil du den Absatz gelöscht hast, steht am Kommentar "Stelle nicht mehr gefunden". Der Kommentar bleibt erhalten, bis du ihn selbst löschst. Holst du den Text zurück, etwa mit Rückgängig, ist auch die Stelle wieder da.

Einen Block erkennt MarkdownCraft an seinem Inhalt wieder, auch wenn du ihn verschiebst. Änderst du seinen Inhalt, findet MarkdownCraft ihn über seine Art und seinen Platz unter den Blöcken dieser Art, also etwa das zweite Diagramm der Seite. Ist der Block weg, steht am Kommentar etwa "Diagramm nicht mehr gefunden", und der Kommentar bleibt.

## Wo Kommentare liegen

Kommentare stehen nicht in der Seite, die Markdown-Datei bleibt genau so, wie du sie schreibst. MarkdownCraft legt die Kommentare einer Seite in eine eigene Datei im Bereich, unter `.klartext/kommentare/` mit dem Pfad der Seite. Zur Seite `Projekte/Plan.md` gehört also `.klartext/kommentare/Projekte/Plan.md.json`.

- Benennst du eine Seite um oder verschiebst du sie, ziehen ihre Kommentare mit. Bei einem Ordner gilt das für alle Seiten und Dateien darin.
- Legst du eine Seite in den Papierkorb, bleiben ihre Kommentare liegen. Holst du die Seite zurück, sind sie wieder da, auch wenn du ihren Ordner inzwischen umbenannt hast.
- Eine Kopie der Seite beginnt ohne Kommentare.
- Eine neue Seite beginnt ohne Kommentare, auch wenn früher eine andere Seite so hieß. Deren Kommentare legt MarkdownCraft in den Papierkorb unter `.klartext/papierkorb`.

<!-- ausgabe: pro -->
## Mehrere Geräte und ohne Netz

Kommentare gleicht der Sync-Dienst ab wie die Seiten. Schreiben zwei Geräte gleichzeitig Kommentare zur selben Seite, kommen beide an. Jeder Kommentar hat eine eigene Kennung, deshalb überschreibt keiner den anderen.

Ohne Netz geht es wie bei den Seiten. Du siehst die Kommentare, die schon da waren, und neue werden gesendet, sobald wieder Netz da ist. Benennst du ohne Netz eine Seite um, stehen ihre Kommentare gleich an der umbenannten Seite.

Schreibt jemand auf einem anderen Gerät gerade einen Kommentar zu einer Seite, die du umbenennst oder verschiebst, landet er trotzdem an der Seite, an ihrem neuen Ort.

An jedem Kommentar steht, wer ihn geschrieben hat. In der App ist das dein Konto aus der Anmeldung, im Browser die Art des Geräts. Einen eigenen Namen trägst du unter Einstellungen bei Editor ein, im Feld "Name an Kommentaren".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
## Wer einen Kommentar geschrieben hat

An jedem Kommentar steht, wer ihn geschrieben hat. Von selbst ist das die Art des Geräts. Einen eigenen Namen trägst du unter Einstellungen bei Editor ein, im Feld "Name an Kommentaren".
<!-- /ausgabe -->

## Wo es keine Kommentare gibt

In der Ansicht Lesen siehst du alle Kommentare und kannst antworten. In einem Entwurf, der noch keinen Ort hat, und in einer einzeln geöffneten Datei gibt es keine Kommentare, weil MarkdownCraft dort keinen Platz für die Datei mit den Kommentaren hat. Auch eine sehr große Seite, die du nur im Quelltext siehst, hat keine.
