---
title: Übersetzen und Vorlesen
icon: 🗣️
reihenfolge: 10
kapitel: schreiben
ausgabe: pro
---
MarkdownCraft übersetzt eine Markierung oder eine ganze Seite und liest dir Text vor. Beides läuft über den Sync-Dienst. Übersetzt wird mit einem Sprachmodell aus der KI-Zentrale, vorgelesen mit einer Stimme aus der Vertonung. Welches Modell und welche Stimme das sind, legst du in den Einstellungen fest.

## Markierung übersetzen

Markier ein Wort, einen Satz oder ein paar Absätze. Im Menü über der Markierung tippst du auf "Übersetzen". Am Telefon steht dort nur das Symbol mit den zwei Schriftzeichen.

Unter der Markierung geht eine Karte auf. Oben wählst du die Sprache, in die übersetzt wird. Darunter steht die Übersetzung, und ganz unten siehst du, welches Modell übersetzt hat und wie lange es gedauert hat.

- "Ersetzen" setzt die Übersetzung an die Stelle der Markierung.
- "Darunter einfügen" lässt das Original stehen und setzt die Übersetzung als neuen Absatz darunter.
- Mit dem Symbol daneben kopierst du die Übersetzung, mit dem Lautsprecher hörst du sie dir an.

Beides ist ein Schritt, den Rückgängig wieder zurücknimmt. Mit Esc oder dem Kreuz schließt du die Karte, ohne etwas zu ändern.

## Seite übersetzen
<!-- deckt: befehl:sprache.uebersetzen -->

Im Menü der Seite (die drei Punkte oben rechts) steht unter "Sprache" der Eintrag "Seite übersetzen ...". Ein Dialog zeigt die Seite in zwei Spalten, links das Original und rechts die Übersetzung. Die Abschnitte kommen nacheinander dazu, unten siehst du, wie weit es ist.

Oben stellst du ein, aus welcher Sprache und in welche übersetzt wird und mit welchem Modell. Lässt du die Ausgangssprache auf "Automatisch erkennen", sagt dir das Modell, welche Sprache es erkannt hat. Änderst du eine Wahl, fängt die Übersetzung von vorn an.

Unten wählst du, wohin die Übersetzung kommt.

- "Als neue Seite" legt sie neben die Seite, mit der Sprache im Titel, etwa "Reiseplan (Englisch)". Das Original bleibt, wie es ist.
- "Diese Seite ersetzen" setzt die Übersetzung an die Stelle des Textes. Rückgängig holt das Original zurück.

"Übernehmen" geht erst, wenn alles übersetzt ist.

## Was übersetzt wird

Übersetzt werden Überschriften, Absätze, Listen, Zitate, die Zellen von Tabellen und die Beschreibungen von Bildern. Was keine Sprache ist, bleibt Zeichen für Zeichen stehen:

- Code, im Text wie im Codeblock
- Formeln
- Links, Seitenverweise wie `[[Packliste]]` und Adressen
- Schlagwörter, Fußnoten und HTML
- die Eigenschaften der Seite oben im Vorspann

Im Dialog sind diese Stellen grau hinterlegt, damit du siehst, dass sie bleiben. Passt eine Übersetzung nicht zu diesen Stellen, etwa weil das Modell einen Seitenverweis weggelassen hat, versucht MarkdownCraft es noch einmal einzeln. Klappt es auch dann nicht, bleibt dieser Absatz im Original, und unten steht, wie viele Stellen das betrifft.

## Vorlesen
<!-- deckt: befehl:sprache.vorlesen -->

Im Menü der Seite steht unter "Sprache" auch "Vorlesen", genauso mit `Mod+Alt+V`. MarkdownCraft liest die ganze Seite von oben vor. Willst du nur einen Teil hören, markierst du ihn und tippst im Menü über der Markierung auf den Lautsprecher.

Unten in der Mitte erscheint eine Leiste.

- Die Taste in der Mitte hält an und liest weiter, die Pfeile daneben springen einen Satz zurück oder vor.
- Daneben steht, beim wievielten Satz MarkdownCraft ist.
- Mit der Stimme öffnest du die Liste deiner Stimmen und wechselst sie. MarkdownCraft liest dann ab dem aktuellen Satz mit der neuen Stimme weiter.
- Das Tempo schaltest du mit jedem Tipp weiter, von 0,8 bis 1,5.
- Das Kreuz beendet das Vorlesen.

Wechselst du die Seite, endet das Vorlesen.

## Mitlesen

Beim Vorlesen einer Seite ist der Satz, den du gerade hörst, gelb hinterlegt. Was schon gelesen ist, steht etwas heller da. Ist der Satz nicht zu sehen, rollt die Seite mit.

Schreibst du während des Vorlesens in die Seite, passen die Stellen nicht mehr zum Gehörten. MarkdownCraft liest dann den Text weiter, wie er beim Start war, und hört mit dem Hinterlegen auf. Das Mitlesen schaltest du in den Einstellungen ganz aus.

## Einstellungen

Unter Einstellungen, "Sprache und Stimme", legst du fest, womit MarkdownCraft arbeitet.

- Der Übersetzer ist das Modell, das übersetzt. Zur Wahl stehen die Modelle, die in der KI-Zentrale Übersetzen können. Darunter siehst du, ob es gerade geladen ist. Ein Modell, das schläft, lädt die KI-Zentrale beim ersten Auftrag, das dauert dann etwas länger.
- Der Ersatz springt ein, wenn der Übersetzer nicht kann, etwa weil der Rechner, auf dem er läuft, ausgeschaltet ist.
- Die Zielsprache ist die Vorgabe für die Karte und den Dialog. Dort änderst du sie jederzeit.
- Die Stimme liest vor. Mit der Taste daneben hörst du eine kurze Probe.
- Bis zu drei weitere Stimmen stehen dir beim Vorlesen in der Leiste zur Wahl.
- Das Tempo gilt für jedes Vorlesen, bis du es in der Leiste änderst.

## Wenn es nicht geht

Fehlt der Eintrag im Menü, ist gerade kein Übersetzer oder keine Stimme bereit. Unter Einstellungen, "Anbindungen", siehst du bei Übersetzen und Vorlesen, woran es liegt, etwa an einer fehlenden Verbindung zur KI-Zentrale oder zur Vertonung.

Deine eigenen Stimmen aus der Vertonung erscheinen in der Liste, sobald dort MarkdownCraft für private Stimmen freigegeben ist. Bis dahin stehen die Stimmen aus dem Katalog zur Wahl.
