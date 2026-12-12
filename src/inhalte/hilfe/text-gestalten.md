---
title: Text gestalten
icon: 🅰️
reihenfolge: 1
kapitel: schreiben
---
Markier Text, dann erscheint darüber ein Menü zum Formatieren. Du kannst auch die Tastenkürzel nehmen oder die Markdown-Zeichen direkt um den Text tippen.

## Absatz
<!-- deckt: slash:absatz -->

Ein Absatz ist ganz normaler Text. Jeder neue Block beginnt als Absatz, und jeden anderen Block kannst du wieder in einen Absatz verwandeln.

Wähl dafür im Menü "Umwandeln in" den Eintrag "Text". Das Menü findest du über markiertem Text, in der Werkzeugleiste und im Blockmenü. Du kannst auch `/Text` tippen oder `Mod+Alt+0` drücken.

```beispiel
Ein Absatz ist einfach Text. In der Datei trennt eine Leerzeile ihn vom nächsten Absatz.

Hier beginnt der zweite Absatz.
```

## Fett, kursiv und Co.
<!-- deckt: format:fett, kursiv, durchgestrichen, Code, format:unterstrichen, format:Code in anderer Auszeichnung, format:Auszeichnungen ineinander -->

Mit diesen Formaten hebst du Wörter hervor. Markier den Text und wähl das Format im Menü oder in der Werkzeugleiste. Oder du nimmst die Kürzel:

| Format | Kürzel |
|---|---|
| Fett | `Mod+B` |
| Kursiv | `Mod+I` |
| Unterstrichen | `Mod+U` |
| Durchgestrichen | `Mod+Shift+X` |
| Code im Text | `Mod+E` |

```beispiel
**fett**, *kursiv*, <!-- kt:u -->unterstrichen<!-- /kt:u -->, ~~durchgestrichen~~ und `Code im Text`.
```

```beispiel
Mit **`speichern`** sicherst du, *`laden`* holt zurück, ==`neu`== legt an, und [`hilfe`](https://beispiel.de) führt weiter.
```

- Für Unterstrichen gibt es in Markdown kein eigenes Zeichen. In der Datei steht der Text deshalb zwischen zwei unsichtbaren Notizen: `<!-- kt:u -->Text<!-- /kt:u -->`. Andere Programme zeigen ihn als normalen Text.
- Code verträgt sich mit den anderen Formaten. Markier ein fettes Wort und drück `Mod+E`, dann ist es fett und zugleich Code. Ein zweites `Mod+E` nimmt nur den Code wieder weg. Genauso kann Code kursiv, markiert, farbig, hoch- oder tiefgestellt sein oder in einem Link stehen.
- In der Datei steht das Format außen um den Code, etwa `` **`name`** ``. Im Code selbst ist alles wörtlich, `` `**x**` `` bleibt also Text mit Sternchen.
- Formate lassen sich mischen, auch über einen Link hinweg. In der Datei endet jedes Format in der Ebene, in der es begonnen hat: `**fett mit [*kursivem* Link](https://beispiel.de)** und weiter`. So lesen auch andere Programme es genauso.
- Wenn du alle Formate auf einmal entfernen willst, wähl unter "Mehr" (die drei Punkte) den Eintrag "Formatierung entfernen".

## Farben und Markierungen
<!-- deckt: format:Markierung (gelb), format:Markierung farbig, format:Textfarbe -->

Du kannst Text wie mit einem Textmarker markieren oder die Schrift selbst einfärben. Es gibt Grau, Braun, Orange, Gelb, Grün, Blau, Lila, Pink und Rot.

Markier den Text und klick im Menü oder in der Werkzeugleiste auf "Farbe". Dann wählst du oben die Textfarbe und darunter die Markierung.

<!-- bild: farbpalette | Farbpalette mit den Reihen Textfarbe und Markierung -->

```beispiel
Ein ==gelber Marker==, dazu ==grün==<!-- kt:mark gruen -->, ==blau==<!-- kt:mark blau --> und ==rot==<!-- kt:mark rot --> markiert.

Schrift in <!-- kt:farbe lila -->Lila<!-- /kt:farbe -->, <!-- kt:farbe orange -->Orange<!-- /kt:farbe --> oder <!-- kt:farbe grau -->Grau<!-- /kt:farbe -->.
```

- Mit "Standard" bekommt der Text wieder seine normale Farbe, mit "Keine" verschwindet die Markierung.
- Gelb ist die Standardmarkierung. Du kannst sie auch direkt als `==Text==` tippen, und so steht sie auch in der Datei. Bei den anderen Farben steht dahinter eine unsichtbare Notiz, etwa `==Text==<!-- kt:mark blau -->`.
- Die Textfarbe steht als Notiz um den Text: `<!-- kt:farbe rot -->Text<!-- /kt:farbe -->`. Andere Programme zeigen den Text ohne Farbe.

## Hoch- und Tiefstellung
<!-- deckt: format:hochgestellt, tiefgestellt -->

Hoch- und Tiefstellung brauchst du für Einheiten, kurze Formeln und Fußnotenzeichen.

Markier den Text und wähl im Menü oder in der Werkzeugleiste unter "Mehr" den Eintrag "Hochgestellt" oder "Tiefgestellt". Du kannst auch `^Text^` für hoch und `~Text~` für tief tippen.

```beispiel
Wasser ist H~2~O, und Flächen misst man in m^2^.
```

Eine einzelne Tilde stellt tief, zwei Tilden streichen durch. Für richtige Formeln nimmst du die Formel im Text mit `$...$`.

## Formel im Text

Zwischen zwei Dollarzeichen schreibst du eine Formel in LaTeX, mitten im Satz. Ein Preis wie "5 $ und 6 $" bleibt trotzdem ein Preis. Wie das genau geht, steht unter [[Formeln und Code#formel-im-text|Formel im Text]].

```beispiel
Einstein wusste schon: $E = mc^2$. Und 5 $ und 6 $ bleiben ein Preis.
```

## Ausrichtung
<!-- deckt: format:Ausrichtung -->

Absätze und Überschriften können links, in der Mitte, rechts oder im Blocksatz stehen.

Markier den Text und wähl im Menü oder in der Werkzeugleiste unter "Ausrichtung" Links, Mitte, Rechts oder Blocksatz.

```beispiel
<!-- kt:mitte -->
Diese Zeile steht in der Mitte.

<!-- kt:rechts -->
Und diese rechts.
```

- In der Datei steht in der Zeile davor eine unsichtbare Notiz: `<!-- kt:mitte -->`, `<!-- kt:rechts -->` oder `<!-- kt:block -->`. Andere Programme zeigen den Absatz links. Links ist der Standard, dafür steht nichts in der Datei.
- In Tabellenzellen und direkt in Listenpunkten gibt es keine Ausrichtung. In Tabellen richtest du über das Menü der Spalte aus.

## Harter Umbruch

Mit `Shift+Enter` beginnst du eine neue Zeile im selben Absatz, etwa für eine Adresse oder ein Gedicht. Enter allein beginnt einen neuen Absatz.

```beispiel
Beispielweg 1\
12345 Musterstadt
```

In der Datei steht dafür ein `\` am Ende der Zeile. In Überschriften gibt es keinen Umbruch, dort bleibt alles in einer Zeile.

## Emoji
<!-- deckt: slash:medien-emoji, format:Emoji -->

Emoji stehen als ganz normale Zeichen im Text.

Tippe `:` und einen Namen, etwa `:rocket`. Dann schlägt MarkdownCraft passende Zeichen vor, und du wählst eins aus. Du kannst auch `/Emoji` tippen.

```beispiel
Geschafft 🚀 und abgehakt ✅
```

- Die Namen sind englisch, etwa `:smile`, `:rocket` oder `:tada`.
- Wenn du den Namen mit Doppelpunkt zu Ende schreibst, etwa `:rocket:`, wird er sofort zum Zeichen.
- Die Vorschläge erscheinen nur, wenn vor dem `:` ein Leerzeichen steht oder die Zeile dort beginnt. Mitten in einem Wort bleibt der Doppelpunkt ein Doppelpunkt.

## Status
<!-- deckt: slash:medien-status, format:Status -->

Mit kleinen farbigen Marken siehst du auf einen Blick, wie es steht.

So setzt du einen Status:

- Markier ein Wort, etwa "IN ARBEIT", und klick im Menü darüber auf "Status" (das Etikett). Dann wählst du die Farbe. Das Etikett steht dort auch, wenn die Werkzeugleiste eingeschaltet ist. Auf Tablet und Telefon markierst du das Wort mit dem Finger, das Menü steht dann unter der Auswahl.
- Oder Rechtsklick auf den markierten Text: Unter "Status" stehen die Farben.
- Oder tippe `/Status` beziehungsweise nimm in der Werkzeugleiste "Einfügen". Klick auf "Status" oder gleich auf eine der Farben dahinter. Dann öffnet sich ein Feld für den Text.

Aus markiertem Text wird nur dann ein Status, wenn er schlicht ist. Steckt darin ein Link, eine Formel, ein anderer Status oder ein Format wie Kursiv, bietet MarkdownCraft den Status nicht an, damit nichts davon verloren geht.

Es gibt Grau, Blau, Grün, Gelb, Rot und Lila. Klick später auf die Marke, dann öffnet sich das Feld wieder. Änderungen gelten sofort, mit Enter oder Esc schließt du das Feld.

<!-- bild: status-feld | Status-Marke mit geöffnetem Feld für Text und Farbe -->

```beispiel
**FERTIG**<!-- kt:status gruen --> **IN ARBEIT**<!-- kt:status gelb --> **BLOCKIERT**<!-- kt:status rot --> **OFFEN**<!-- kt:status grau -->
```

In der Datei steht der Text fett, dahinter eine unsichtbare Notiz mit der Farbe. Andere Programme zeigen ihn einfach fett.

## Datum
<!-- deckt: slash:medien-datum -->

Mit `/Datum` fügst du das heutige Datum als Text ein, etwa 02.12.2026. Danach ist es ganz normaler Text und ändert sich nicht mehr von selbst.

```beispiel
Stand: 02.12.2026
```
