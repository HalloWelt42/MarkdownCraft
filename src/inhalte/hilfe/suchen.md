---
title: Suchen und Springen
icon: 🔎
reihenfolge: 40
---
Mit der Schnellsuche findest du jede Seite, jeden Text und jeden Befehl in einem einzigen Feld. Dazu kommen die Suche auf der offenen Seite, die Gliederung und Zurück und Vor wie im Browser.

## Schnellsuche
<!-- deckt: befehl:navigation.palette -->

In der Schnellsuche findest du Seiten nach Titel, Stellen im Text aller Seiten und alle Befehle.

Drück `Mod+K` oder klick oben in der Seitenleiste auf "Suchen". Tipp dann, was du suchst. Mit den Pfeiltasten wählst du einen Treffer, mit Enter öffnest du ihn, mit Esc schließt du das Feld. Wenn das Feld leer ist, siehst du die Seiten, die du zuletzt offen hattest.

<!-- bild: schnellsuche | Schnellsuche mit den Gruppen Seiten, Inhalte und Befehle -->

```beispiel
> [!tip] Nur Befehle
> Tippe in der Schnellsuche zuerst `>`, dann siehst du nur Befehle. Probier mal `> dunkel`.
```

- Wenn im Text etwas markiert ist, setzt `Mod+K` dort einen Link. Ohne Markierung öffnet es die Schnellsuche.
- Ohne offenen Bereich findet die Schnellsuche nur Befehle.

## Seite öffnen
<!-- deckt: befehl:navigation.seiteOeffnen -->

Mit `Mod+P` öffnest du eine Suche nur nach Seitentiteln. Das ist praktisch, wenn du schon weißt, welche Seite du willst. In den Befehlen heißt der Eintrag "Seite öffnen".

## Befehle
<!-- deckt: befehl:navigation.befehle -->

Mit `Mod+Shift+P` siehst du alle Befehle von MarkdownCraft in einer Liste, jeweils mit seinem Kürzel. Es erscheinen nur Befehle, die gerade gehen. Dieselbe Liste bekommst du, wenn du in der Schnellsuche zuerst `>` tippst.

Du kannst auch nach anderen Wörtern suchen: `> zoom` findet die Schriftgröße und `> volltext` die Suche im Ordner.

## Im Ordner suchen
<!-- deckt: befehl:navigation.suchenOrdner -->

Damit durchsuchst du den Text aller Seiten im Bereich. Zu jedem Treffer siehst du einen Ausschnitt. Mit einem Klick öffnest du die Seite an der passenden Stelle.

Drück `Mod+Shift+F` oder wähl im Seitenmenü (drei Punkte oben rechts) "Im Ordner suchen".

- Treffer im Titel, in Schlagwörtern und in Überschriften stehen weiter oben als Treffer im übrigen Text.
- Es reicht, wenn du den Anfang eines Wortes tippst. Kleine Tippfehler verzeiht die Suche, und Umlaute findest du auch mit ae, oe, ue und ss.

## Suchen und Ersetzen
<!-- deckt: befehl:bearbeiten.suchen, befehl:bearbeiten.weitersuchen, befehl:bearbeiten.zuruecksuchen -->

Mit `Mod+F` suchst du Text auf der offenen Seite und ersetzt ihn auf Wunsch. In den Befehlen heißt der Eintrag "Suchen auf der Seite".

<!-- bild: suchen-ersetzen | Suchleiste mit aufgeklapptem Ersetzen-Feld und Trefferzahl -->

- Mit Enter springst du zum nächsten Treffer, mit `Shift+Enter` zum vorigen, mit Esc schließt du die Suche.
- Mit `Mod+G` springst du zum nächsten Treffer und mit `Mod+Shift+G` zum vorigen, auch während du im Text schreibst. In den Befehlen heißen sie "Weitersuchen" und "Zurücksuchen". Ist die Suche zu, öffnen beide sie wie `Mod+F`.
- Mit dem Pfeil vor dem Suchfeld öffnest du das Feld "Ersetzen durch" mit "Ersetzen" und "Alle ersetzen". In diesem Feld ersetzt Enter den aktuellen Treffer und `Mod+Enter` alle Treffer.
- Mit den Schaltern "Groß/Klein", "Ganzes Wort" und "Regulärer Ausdruck" suchst du genauer.
- In der Ansicht Lesen kannst du nur suchen, nicht ersetzen. In der Ansicht Quelltext öffnet `Mod+F` die Suche des Quelltexts.

## Gliederung
<!-- deckt: befehl:ansicht.gliederung -->

Die Gliederung zeigt rechts neben dem Text alle Überschriften der Seite. Der Abschnitt, in dem du gerade liest, ist hervorgehoben.

Klick im Kopf der Seite auf das Listensymbol oder drück `Mod+Shift+L`. In den Befehlen heißt der Eintrag "Gliederung ein/aus". Wenn der Kopf eng ist, findest du "Gliederung" im Seitenmenü.

Mit einem Klick auf eine Überschrift springst du zu diesem Abschnitt. Dabei steht der Abschnitt auch hinten in der Adresse, und du kannst ihn so weitergeben.

```beispiel
## Anreise
### Mit der Bahn
## Unterkunft
```

Ob die Gliederung immer zu sehen ist, stellst du in den Einstellungen im Tab "Darstellung" unter "Gliederung" ein.

## Zurück und Vor
<!-- deckt: befehl:navigation.zurueck, befehl:navigation.vor -->

Wie im Browser gehst du zurück zur vorigen Seite und wieder vor. Drück dafür `Mod+[` beziehungsweise `Mod+]`. Wenn du gerade nicht im Text oder in einem Feld schreibst, gehen auch Alt+Pfeil links und Alt+Pfeil rechts. In den Befehlen heißen die Einträge "Zurück" und "Vor".

Die Tasten Zurück und Vor des Browsers gehen genauso.

## Adresse teilen
<!-- deckt: befehl:datei.linkKopieren -->

<!-- ausgabe: pro -->
Jede Seite hat ihre eigene Adresse. Du kannst sie teilen oder als Lesezeichen speichern, und nach dem Neuladen bist du wieder an derselben Stelle. Auf einem anderen Gerät mit demselben Speicher öffnet die Adresse dieselbe Seite.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Jede Seite hat ihre eigene Adresse. Du kannst sie teilen oder als Lesezeichen speichern, und nach dem Neuladen bist du wieder an derselben Stelle.
<!-- /ausgabe -->

Wähl im Seitenmenü oder im Menü der Zeile im Seitenbaum "Link kopieren". In den Befehlen heißt der Eintrag ebenfalls "Link kopieren". Für einen bestimmten Abschnitt klickst du in der Gliederung auf die Überschrift. Dann steht der Abschnitt mit `#` hinten in der Adresse, und du kopierst sie oben aus dem Browser.

Die Adresse besteht aus dem Speicher, der Kennung des Bereichs und dem Pfad der Seite ohne `.md`. Umlaute bleiben lesbar, Leerzeichen werden zu `_`. Dazu kommen `#anker` für einen Abschnitt und `?ansicht=lesen` oder `?ansicht=quelltext`, wenn die Ansicht eine andere ist als beim Öffnen.

```beispiel
`/lokal/<bereich>/Projekte/Reise_nach_Köln?ansicht=lesen#anreise`
```

Auch die Begriffe und die Einstellungen haben eigene Adressen. Die Seite Begriffe erreichst du unter `/<speicher>/<bereich>/~begriffe`, die Einstellungen zum Beispiel unter `/~einstellungen/editor`.
