---
title: Schreiben
icon: ✍️
reihenfolge: 10
---
Schreiben funktioniert in MarkdownCraft wie in jedem Textprogramm. Wenn du Markdown kennst, kannst du die Zeichen auch direkt tippen: `## ` am Anfang einer Zeile wird zur Überschrift, `- ` zur Liste und `> ` zum Zitat. Ohne Markdown nimmst du `/` oder das Menü über markiertem Text.

Auf diesen Seiten geht es um die einzelnen Bausteine einer Seite:

<!-- kt:unterseiten -->
- [[Text gestalten]]
- [[Listen und Aufgaben]]
- [[Blöcke]]
- [[Tabellen]]
- [[Formeln und Code]]
- [[Diagramme und Grafiken]]
- [[Bilder und Medien]]
- [[Links und Begriffe]]
- [[Kommentare]]
<!-- /kt:unterseiten -->

## Markdown beim Tippen

MarkdownCraft wandelt die Zeichen um, sobald sie vollständig sind: am Anfang einer Zeile nach dem Leerzeichen, im Text nach dem schließenden Zeichen.

| Du tippst | Das entsteht |
|---|---|
| `# ` bis `###### ` | Überschrift Ebene 1 bis 6 |
| `- ` oder `* ` | Aufzählung |
| `1. ` | Nummerierte Liste |
| `[ ] ` oder `[x] ` | Aufgabe |
| `> ` | Zitat |
| `:::info ` (oder ein anderer Typ) | Hinweisbox |
| `---` | Trennlinie |
| `**fett**` | **fett** |
| `*kursiv*` | *kursiv* |
| `~~weg~~` | ~~weg~~ |
| `` `code` `` | `code` |
| `==markiert==` | ==markiert== |
| `^hoch^` und `~tief~` | ^hoch^ und ~tief~ |
| `:rocket:` | 🚀 |

```beispiel
**Fett** entsteht, sobald das zweite Sternpaar steht. ==Markiert== genauso.
```

Wenn MarkdownCraft etwas umwandelt, das du nicht wolltest, drück direkt danach die Rücktaste. Dann ist die Umwandlung rückgängig, und deine getippten Zeichen bleiben stehen.

## Slash-Menü

Mit dem Slash-Menü fügst du am schnellsten einen Block ein. Tippe `/` und ein paar Buchstaben, dann siehst du die passenden Einträge.

Du öffnest es mit `/` im Text oder mit dem Plus links neben einem Block. In der Werkzeugleiste stehen dieselben Einträge unter "Einfügen".

<!-- bild: slash-menue | Slash-Menü mit Gruppen und Suchtext "tab" -->

- Die Suche kennt auch andere Wörter: `/todo` findet die Aufgabenliste und `/callout` die Hinweisbox.
- Mit den Pfeiltasten wählst du einen Eintrag, mit Enter oder Tab fügst du ihn ein, mit Esc schließt du das Menü.
- Wenn es für einen Eintrag ein Markdown-Zeichen gibt, steht es daneben. Dann weißt du, wie es auch ohne Menü geht.
- In Codeblöcken ist `/` ein ganz normales Zeichen.

## Menü über markiertem Text

Wenn du Text markierst, erscheint darüber ein kleines Menü zum Formatieren. Auf dem Tablet markierst du wie gewohnt mit dem Finger. Das Menü steht dann unter der Auswahl, damit es das Menü des Geräts nicht verdeckt.

<!-- bild: blasenmenue | Blasenmenü über markiertem Text -->

Im Menü findest du:

- "Umwandeln in" mit Text, Überschrift 1 bis 3, Aufzählung, Nummerierte Liste, Aufgabenliste, Zitat, Code, Hinweisbox und Aufklapper
- Fett, Kursiv, Unterstrichen, Durchgestrichen und Code
- Link
- Kommentar, siehe [[Kommentare]]
- Farbe für Textfarbe und Markierung
- Status mit seinen Farben, siehe [[Text gestalten#status|Status]]
- Ausrichtung
- unter "Mehr" (die drei Punkte) Hochgestellt, Tiefgestellt, Formel, Als Begriff anlegen und Formatierung entfernen

Wenn du die Werkzeugleiste eingeschaltet hast, zeigt das Menü nur noch Link, Kommentar und Status. Alles andere findest du dann in der Leiste. In Codeblöcken und in der Ansicht Lesen erscheint das Menü nicht.

## Werkzeugleiste
<!-- deckt: befehl:ansicht.werkzeugleiste -->

Wenn du lieber feste Tasten hast, schaltest du die Werkzeugleiste über dem Text ein. Am Anfang ist sie aus.

Du schaltest sie in den Einstellungen im Tab "Editor" unter "Werkzeugleiste" ein, oder du wählst in den Befehlen (`Mod+Shift+P`) "Werkzeugleiste ein/aus".

<!-- bild: werkzeugleiste | Werkzeugleiste über dem Text -->

In der Leiste stehen Rückgängig und Wiederholen, "Umwandeln in", Fett, Kursiv, Unterstrichen, Durchgestrichen, Code, Farbe, Ausrichtung, Mehr, die drei Listen, Link und "Einfügen" mit allen Einträgen des Slash-Menüs.

- Die Leiste erscheint nur beim Bearbeiten, beim Lesen ist sie weg.
- In der Dichte "Sparsam" siehst du Rückgängig, Wiederholen und Mehr erst, wenn du mit der Maus über die Leiste fährst.

## Griff, Plus und Blockmenü

Wenn du mit der Maus über einen Block fährst, erscheinen links daneben zwei Tasten. Mit dem Plus fügst du darunter einen neuen Block ein, und das Slash-Menü geht gleich auf. Am Griff ziehst du den Block an eine andere Stelle. Wenn du auf den Griff klickst, öffnet sich das Blockmenü.

Jeder Block hat seinen Griff, auch ein Listenpunkt und ein Absatz in einer Hinweisbox, einem Aufklapper oder einer Spalte. Beim Ziehen zeigt eine Linie, wo der Block landet: Über der oberen Hälfte eines Blocks kommt er davor, über der unteren dahinter. Über dem ersten Block landet er am Anfang der Seite, unter dem letzten am Ende. Wenn keine Linie erscheint, bleibt der Block, wo er ist. Eine Überschrift nimmt ihren ganzen Abschnitt mit, siehe [[Blöcke#abschnitte-einklappen|Abschnitte einklappen]]. Mit `Mod+Z` nimmst du das Verschieben in einem Schritt zurück. Formeln, Status und Bilder im Text greifst du direkt und ziehst sie an eine andere Stelle im Text.

Auf dem Tablet stehen Plus und Griff an dem Block, in dem der Cursor steht. Tippe auf den Griff oder drück lange darauf, dann öffnet sich das Blockmenü. Am Telefon erscheint der Griff erst, wenn du den Finger auf den Rand links neben dem Block hältst, siehe [[Tablet und Telefon#griff-am-block|Griff am Block]].

<!-- bild: blockmenue | Griff und Plus links neben einem Absatz, darunter das geöffnete Blockmenü -->

Im Blockmenü findest du:

- Umwandeln in
- Duplizieren
- Nach oben und Nach unten
- Als Markdown kopieren
- Löschen

Mit dem Finger drückst du lange auf den Griff und ziehst dann weiter, ohne loszulassen. Das Blockmenü geht dabei wieder zu. Ohne Ziehen verschiebst du den Block mit "Nach oben" und "Nach unten". Eine Überschrift nimmt dabei wie beim Ziehen ihren ganzen Abschnitt mit, siehe [[Blöcke#abschnitte-einklappen|Abschnitte einklappen]]. "Als Markdown kopieren" kopiert den Block so, wie er in der Datei steht. Dieselben Einträge findest du auch im Kontextmenü unter "Block".

## Kontextmenü
<!-- deckt: befehl:bearbeiten.kontextmenue -->

Mit einem Rechtsklick in den Text öffnest du das Kontextmenü von MarkdownCraft. Es zeigt, was an dieser Stelle geht:

- Einfügen, bei markiertem Text auch Ausschneiden und Kopieren
- bei markiertem Text die Formate, "Link setzen", "Formel", "Als Begriff anlegen" und "Formatierung entfernen"
- auf einem Link "Link öffnen", "Link bearbeiten", "Adresse kopieren" und "Link entfernen". Bei einem Wiki-Link fehlt "Adresse kopieren".
- in einer Tabelle das Menü der Zelle
- an einem Bild die Tasten seiner Leiste
- zum Schluss den Block mit allem aus dem Blockmenü

Am Mac geht auch Control und Klick. Mit der Taste für das Kontextmenü oder `Shift+F10` öffnest du es ohne Maus. Wenn du das Menü des Browsers brauchst, halte beim Rechtsklick Shift gedrückt.

- Wenn der Browser die Zwischenablage freigibt, fügt "Einfügen" direkt ein, und Bilder werden wie mit `Mod+V` zum Anhang. Sonst steht `Mod+V` neben dem Eintrag, und ein Klick erinnert dich an das Kürzel. So fragt der Browser nicht mit einem eigenen Fenster nach.
- Die Vorschläge der Rechtschreibprüfung zeigt nur das Menü des Browsers. Halte deshalb Shift gedrückt und klick mit der rechten Maustaste auf das rot unterstrichene Wort.
- In einer Zelle oder an einem Bild stehen die Einträge für den Block als aufklappbare Gruppe am Ende. Löschen steht dann nur einmal da, beim Bild beziehungsweise bei der Tabelle.
- Wenn du mit rechts außerhalb der Auswahl klickst, setzt MarkdownCraft den Cursor an diese Stelle. Innerhalb der Auswahl bleibt die Auswahl stehen.
- In Feldern wie dem Quelltext eines Codeblocks bekommst du das Menü des Browsers.
- Mit dem Finger öffnet langes Drücken auf Text das Menü des Geräts zum Markieren. Das Menü von MarkdownCraft erscheint dort, wo es nichts zu markieren gibt, siehe [[Tablet und Telefon#langes-drücken|Langes Drücken]].

## Format und Einfügen in den Befehlen

<!-- deckt: befehl:format.zeichen.fett, befehl:format.zeichen.kursiv, befehl:format.zeichen.unterstrichen, befehl:format.zeichen.durchgestrichen, befehl:format.zeichen.code, befehl:format.zeichen.hochgestellt, befehl:format.zeichen.tiefgestellt, befehl:format.link, befehl:format.entfernen, befehl:format.block.text, befehl:format.block.ueberschrift1, befehl:format.block.ueberschrift2, befehl:format.block.ueberschrift3, befehl:format.block.aufzaehlung, befehl:format.block.nummeriert, befehl:format.block.aufgaben, befehl:format.block.zitat, befehl:format.block.code, befehl:format.block.hinweisbox, befehl:format.block.aufklapper, befehl:format.ausrichtung.left, befehl:format.ausrichtung.center, befehl:format.ausrichtung.right, befehl:format.ausrichtung.justify -->

<!-- ausgabe: pro -->
Alles zum Formatieren und Einfügen findest du auch in den Befehlen (`Mod+Shift+P`) und in der App oben im Menü unter Bearbeiten. Beides wirkt an der Stelle, an der der Cursor im Text steht.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Alles zum Formatieren und Einfügen findest du auch in den Befehlen (`Mod+Shift+P`). Sie wirken an der Stelle, an der der Cursor im Text steht.
<!-- /ausgabe -->

- Die Formate heißen wie im Menü über markiertem Text, etwa "Fett", "Hochgestellt", "Link" und "Formatierung entfernen".
- Blöcke wandelst du mit "Block: Überschrift 1", "Block: Zitat" und so weiter um. Mit "Ausrichtung: Mitte" richtest du einen Absatz aus.
- Mit "Einfügen" und dem Namen fügst du ein, was im Slash-Menü steht, etwa "Einfügen: Tabelle" oder "Einfügen: Bild". Text, Überschriften und Listen findest du unter "Block".
<!-- ausgabe: pro -->
- Im Menü der App stehen sie unter "Format" und "Einfügen", Blöcke und Ausrichtung als eigene Untermenüs. Ein Haken zeigt, welches Format und welcher Block an der Stelle gesetzt ist.
<!-- /ausgabe -->
- Die Befehle gehen nur beim Bearbeiten und nur, solange der Cursor im Text steht. Schreibst du gerade im Titel oder in einem anderen Feld, ändern sie den Text nicht. Die Tastenkürzel dazu stehen unter [[Tastenkürzel#im-text-format|Im Text: Format]].

## Rückgängig und Wiederholen

Mit `Mod+Z` nimmst du den letzten Schritt zurück, mit `Mod+Shift+Z` oder `Mod+Y` holst du ihn wieder. In der Werkzeugleiste und in der Leiste über der Bildschirmtastatur stehen dafür eigene Tasten.
