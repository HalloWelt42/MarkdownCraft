---
titel: Wenn etwas klemmt
untertitel: Häufige Rätsel und wie du sie löst
teil: Nachschlagen
icon: 🧰
reihenfolge: 2
---
Meistens ist nichts kaputt. Es ist nur etwas gesperrt, ausgeblendet oder auf einer anderen Ebene. Such dir die Überschrift heraus, die zu deinem Problem passt.

## Der Stift malt nicht

Geh der Reihe nach vor, von oben nach unten wird es seltener:

1. **Steht unten eine Meldung?** Sie nennt den Grund, etwa dass die Ebene gesperrt oder ausgeblendet ist. Oft hat sie gleich die passende Taste dabei.
2. **Ist die gewählte Ebene eine Konstruktion?** Zum Malen brauchst du eine eigene Ebene. Leg im Feld "Ebenen" mit dem Plus eine an.
3. **Gibt es noch eine Auswahl?** Dann malst du nur in ihr. `Cmd+D` hebt sie auf, am iPad tippst du auf "Auswahl aufheben".
4. **Ist "Alpha sperren" an?** Dann nimmt die Ebene nur dort Farbe an, wo schon etwas ist.
5. **Malst du Weiß auf Weiß?** Das kommt häufiger vor, als man zugeben möchte. Schau auf den Farbpunkt.
6. **Ist die Deckkraft fast auf null?** Schieb den Regler hoch.
7. **Verdeckt eine andere Ebene deinen Strich?** Blende die Ebenen darüber mit dem Auge kurz aus.

<!-- bild: klemmt-rechner-gesperrt | "Entsperren" in der Meldung erspart dir den Weg ins Feld "Ebenen" -->

## Der Stift radiert, statt zu malen

Am iPad wechselt ein doppelter Tipp mit dem Stift zum Radierer. Dafür muss der Stift kurz geruht haben, beim Schraffieren und Punktieren passiert es also selten. Tipp noch einmal doppelt, dann malst du weiter. Stört es dich trotzdem, schaltest du im Feld "Eingabe" das Doppeltippen aus.

## Das Blatt rutscht beim Arbeiten weg

> [!info] Am MacBook
> Drück `A`. Trackpad und Mausrad bewegen das Blatt dann nicht mehr. Noch einmal `A` löst es wieder.

> [!tip] Am iPad
> Tipp auf die Prozentzahl und im Feld "Ansicht" auf den Anker. Oder stell im Feld "Eingabe" unter "Ein Finger" auf "Aus".

<!-- bild: klemmt-ipad-ansicht | Das Feld "Ansicht". Der Anker hält das Blatt fest -->

Findest du das Blatt gar nicht mehr, hilft `0` oder "Einpassen".

## Meine Figur hat einen weißen Rand oder ist verschwunden

Eine Konstruktion ist eine eigene Ebene. Liegt darüber eine gefüllte Ebene, verdeckt sie die Figur. Zieh im Feld "Ebenen" die Konstruktion nach oben.

Ein heller Rand zwischen Linie und gemalter Farbe entsteht, wenn du die Fläche mit dem Pinsel ausmalst. Nimm für Figuren "Fläche füllen" in der Leiste der Konstruktion. Die Farbe reicht dann genau bis an die Linie und geht mit, wenn du die Figur änderst.

## "Hier ist nichts geschlossen"

"Fläche füllen" braucht einen Umriss ohne Lücke. Zoom auf die Ecken und sieh nach, ob sich die Linien berühren. Schalte das Einrasten mit dem Magneten an und zieh das Ende der Linie noch einmal auf den Endpunkt der anderen.

## Es passt keine Ebene mehr dazu

Jede Ebene braucht Speicher, und je größer das Blatt, desto weniger passen hinein. Im Feld "Ebenen" steht oben, wie viele es sind und wie viele gehen.

| Leinwand | Pixel | Ebenen |
| --- | --- | --- |
| Tablet | 2048 x 1536 | 19 |
| Quadrat | 2048 x 2048 | 14 |
| A4 | 2970 x 2100 | 9 |
| Breitbild | 2560 x 1440 | 16 |
| Groß | 4096 x 3072 | 4 |
| Größtes Blatt | 4096 x 4096 | 3 |

Brauchst du mehr, vereinst du zwei Ebenen, an denen du nichts mehr ändern willst.

## Die Zahl springt zurück

Jedes Feld hat Grenzen, und MarkdownCraft hält sich daran.

| Was | Von | Bis |
| --- | --- | --- |
| Seite der Leinwand | 256 Pixel | 4096 Pixel |
| Größe des Pinsels | 1 Pixel | 600 Pixel |
| Schriftgröße | 0,1 mm | 400 mm |
| Zoom | 5 % | 3200 % |
| Hilfslinien | keine | 100 je Bild |

Ein Komma und ein Punkt gelten beide als Dezimalzeichen.

## Ein Bild lässt sich nicht einfügen

"Dieses Bild lässt sich nicht öffnen" heißt, dass die Datei leer oder beschädigt ist oder ein Format hat, das der Browser nicht kennt. Öffne sie in einem anderen Programm und speichere sie dort als PNG.

Bei einem SVG nennt MarkdownCraft, was es nicht übernehmen konnte. Skripte und eingebettete Webinhalte bleiben immer draußen, die Formen kommen trotzdem an.

## Rückgängig geht nicht weiter

MarkdownCraft merkt sich bis zu 200 Schritte, bei sehr großen Strichen weniger. Vom Drehen, Zuschneiden und Ändern der Blattgröße sind es die letzten fünf. Schließt du das Bild, beginnt die Liste neu. Vor einem gewagten Umbau verdoppelst du deshalb die Ebene und blendest das Original aus.

## Üben

### Aufgabe 1: Drei Pannen mit Absicht

Sperr eine Ebene und mal darauf. Zieh eine Auswahl auf und mal daneben. Schalte "Alpha sperren" ein und mal auf eine leere Stelle. Wer die drei Pannen einmal selbst ausgelöst hat, erkennt sie später sofort.

**Tipp:** Lies jedes Mal zuerst, ob unten eine Meldung steht. Nur bei einer der drei Pannen gibt es eine.
