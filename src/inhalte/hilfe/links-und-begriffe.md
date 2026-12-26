---
title: Links und Begriffe
icon: 🔗
reihenfolge: 8
kapitel: schreiben
---
Links zwischen Seiten funktionieren wie in einem Wiki: Du schreibst den Titel einer Seite in doppelte eckige Klammern, und MarkdownCraft findet die Seite, auch wenn sie später woanders liegt. Begriffe sind Namen mit einem festen Ziel, das du an einer einzigen Stelle pflegst.

## Wiki-Links
<!-- deckt: format:Link intern -->

Ein Wiki-Link zeigt über den Titel auf eine andere Seite. MarkdownCraft sucht die Seite erst beim Anzeigen und beim Klicken. Deshalb funktioniert der Link auch dann noch, wenn du die Seite verschiebst.

1. Tippe `[[` oder `@` und dann den Anfang eines Titels.
2. Wähl die Seite aus der Liste.
3. Drück Enter. Dann steht der Link mit dem Titel der Seite als Text da.

Wenn du `[[Titel]]` ganz ausschreibst, entsteht beim letzten `]` derselbe Link. Wenn du schon Text markiert hast, öffnet `Mod+K` das Fenster für Links. Dort suchst du im selben Feld nach Seiten.

```beispiel
Mehr zum Ordnen steht unter [[Seiten ordnen]].
```

- Die Suche ist großzügig und findet schon Wortanfänge. Umlaute darfst du auch als ae, oe und ue tippen. Wenn du noch nichts getippt hast, siehst du die ersten acht Seiten nach Titel.
- `@` funktioniert am Anfang einer Zeile oder nach einem Leerzeichen und endet beim nächsten Leerzeichen. Mit `[[` kannst du auch Titel mit Leerzeichen suchen.
- Gibt es die Seite noch nicht, steht oben in der Liste "Neue Seite anlegen".
- Wenn zwei Seiten gleich heißen, schreibt MarkdownCraft den Pfad ohne Endung, etwa `[[Projekte/Alpha]]`.
- Klassische Markdown-Links wie `[Text](Ordner/Seite.md)` versteht MarkdownCraft auch.

## Links auf einen Abschnitt
<!-- deckt: format:Anker -->

Ein Link kann auch direkt zu einer Überschrift einer Seite springen. Tippe nach dem Titel ein `#`, also `[[Seite#`. Dann zeigt MarkdownCraft die Überschriften dieser Seite, und du wählst eine aus. Mit `[[#` siehst du die Abschnitte der Seite, auf der du gerade bist. Als Text steht danach die Überschrift im Link.

Wie MarkdownCraft den Anker aus der Überschrift bildet, steht unter [[Blöcke#überschriften|Überschriften]].

```beispiel
Wie es geht, steht unter [[Seiten ordnen#umbenennen|Umbenennen]]. Weiter unten auf dieser Seite: [[#vorschaukarte|Vorschaukarte]].
```

## Eigener Linktext
<!-- deckt: -->

Ein Link kann einen anderen Text zeigen als den Titel der Seite. Tippe in der Suche nach dem Titel einen senkrechten Strich `|` und dann den Text, etwa `[[Seiten ordnen|hier]]`, und drück Enter. Das Ziel steht also vor dem Strich, der Text dahinter.

```beispiel
Wie Löschen geht, steht [[Seiten ordnen#papierkorb|beim Papierkorb]].
```

In Tabellen steht vor dem Strich ein Backslash: `[[Seiten ordnen\|hier]]`.

## Links ins Internet
<!-- deckt: format:Link extern -->

Links ins Internet sind ganz normale Adressen. Sie haben einen kleinen Pfeil, und wenn du mit der Maus darüberfährst, steht die Domain dabei. Sie öffnen in einem neuen Fenster.

1. Markier den Text, der zum Link werden soll.
2. Drück `Mod+K` oder klick im Menü über der Auswahl beziehungsweise in der Werkzeugleiste auf das Kettensymbol.
3. Trag die Adresse ein und drück Enter.

Wenn du eine Adresse einfügst, während Text markiert ist, wird der Text zum Link. Adressen, die du einfach so in den Text schreibst, werden von selbst zu Links.

```beispiel
Mehr steht im [Handbuch](https://example.com/handbuch), eine Adresse allein geht auch: https://example.com
```

Wenn du beim Bearbeiten kurz über einem Link ins Internet bleibst, erscheint eine kleine Leiste mit Öffnen, Bearbeiten, Kopieren und Entfernen.

<!-- ausgabe: pro -->
Nach außen öffnet MarkdownCraft nur Links, die mit `http:`, `https:` oder `mailto:` beginnen. Im Browser öffnen sie in einem neuen Tab, in der App für den Mac im Standardbrowser beziehungsweise im Mail-Programm. Andere Links, etwa mit `file:` oder `javascript:`, öffnet MarkdownCraft nicht. Eine Meldung sagt dann, womit der Link beginnt. Im Text bleiben sie trotzdem stehen, so wie du sie geschrieben hast.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Nach außen öffnet MarkdownCraft nur Links, die mit `http:`, `https:` oder `mailto:` beginnen. Sie öffnen in einem neuen Tab. Andere Links, etwa mit `file:` oder `javascript:`, öffnet MarkdownCraft nicht. Eine Meldung sagt dann, womit der Link beginnt. Im Text bleiben sie trotzdem stehen, so wie du sie geschrieben hast.
<!-- /ausgabe -->

## Link über das Slash-Menü
<!-- deckt: slash:link -->

Tippe `/link` und drück Enter. Dann öffnet sich dasselbe Fenster wie mit `Mod+K`, auch ohne markierten Text. Such darin eine Seite oder trag eine Adresse ein und drück Enter. Der Titel der Seite oder die Adresse steht danach als Link an der Stelle, an der du `/` getippt hast.

## Link als Vorschau
<!-- deckt: befehl:bearbeiten.linkVorschau, format:Linkvorschau -->

<!-- ausgabe: pro -->
Wenn ein Link allein in seinem Absatz steht, kann MarkdownCraft darunter eine Karte mit einer Vorschau zeigen. Bei einer Adresse zeigt die Karte Titel, Beschreibung, Bild und Domain der Webseite. Bei einer Seite im Bereich zeigt sie Titel, Ort und die ersten Zeilen. So siehst du schon vorher, was hinter dem Link steckt.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Wenn ein Link auf eine Seite im Bereich allein in seinem Absatz steht, kann MarkdownCraft darunter eine Karte mit einer Vorschau zeigen. Die Karte zeigt Titel, Ort und die ersten Zeilen der Seite. So siehst du schon vorher, was hinter dem Link steckt.
<!-- /ausgabe -->

Fahr mit der Maus über den Link und klick in der kleinen Leiste beziehungsweise in der Vorschaukarte auf das Zeitungssymbol "Als Vorschau zeigen". Du kannst auch den Cursor in den Absatz setzen und in den Befehlen (`Mod+Shift+P`) "Link als Vorschau ein/aus" wählen. Genauso schaltest du die Vorschau wieder aus, oder du klickst auf das Auge an der Karte. Mit `Mod+Z` nimmst du das Umschalten zurück.

<!-- ausgabe: pro -->
```markdown
[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->

[[Projekte/Alpha]] <!-- kt:vorschau -->
```
<!-- /ausgabe -->
<!-- ausgabe: basic -->
```markdown
[[Projekte/Alpha]] <!-- kt:vorschau -->
```
<!-- /ausgabe -->

<!-- ausgabe: pro -->
- Titel, Beschreibung und Bild holt der Sync-Dienst einmal und speichert sie im Bereich unter `.klartext/vorschau/`. Die Karte zeigt nur diese gespeicherte Vorschau, die Webseite selbst wird nie geladen.
<!-- /ausgabe -->
- Steht der Cursor im Link, kommst du mit Tab auch zur Karte und zu ihren Tasten. Enter auf der Karte öffnet den Link.
<!-- ausgabe: pro -->
- Mit "Aktualisieren" an der Karte holst du die Vorschau neu. Seiten im Bereich brauchen das nicht, ihre Vorschau ist immer aktuell.
- Ohne Sync-Dienst, also im Speicher des Browsers und in Ordnern auf dem Rechner, gibt es die Vorschau nur für Seiten im Bereich. Vorschauen, die schon gespeichert sind, erscheinen trotzdem.
<!-- /ausgabe -->
- Mit einem Klick auf die Karte öffnest du den Link.
- In der Datei steht hinter dem Link nur ein unsichtbarer Kommentar. Andere Programme zeigen einen ganz normalen Link.
- Wenn du weiteren Text in den Absatz schreibst, verschwindet die Karte, weil es die Vorschau nur für einen Link allein gibt.

## Fehlende Ziele
<!-- deckt: -->

Wenn ein Link auf eine Seite zeigt, die es nicht gibt, ist er gestrichelt in einer Warnfarbe unterstrichen.

Klick auf den Link, beim Bearbeiten mit gedrückter `Mod`-Taste. Dann bietet MarkdownCraft "Seite anlegen: <Titel>" an. Die neue Seite liegt neben der aktuellen und öffnet sich gleich. Auch die Vorschaukarte beim Überfahren zeigt "Diese Seite gibt es noch nicht." mit der Taste "Seite anlegen". Und wenn du nach `[[` einen Titel tippst, den es nicht gibt, steht oben in der Liste "Neue Seite anlegen: <Text>".

```beispiel
Dieser Link zeigt ins Leere: [[Seite, die es noch nicht gibt]].
```

Solange etwas anderes passt, wählt Enter in der Liste nie von selbst "Neue Seite anlegen". So entsteht keine Datei aus Versehen.

## Vorschaukarte
<!-- deckt: -->
<!-- bild: vorschaukarte | Vorschaukarte über einem Seitenlink mit Titel, Ort und ersten Zeilen -->

Wenn du mit der Maus über einen Link auf eine Seite fährst, erscheint nach einer kurzen Pause eine kleine Karte mit Titel, Ort und den ersten Zeilen der Seite. Mit einem Klick auf die Karte öffnest du die Seite.

Beim Bearbeiten setzt ein Klick in den Link nur den Cursor. Mit gedrückter `Mod`-Taste und Klick folgst du dem Link. In der Ansicht Lesen reicht ein Klick beziehungsweise Tippen.

```beispiel
Fahr mit der Maus über diesen Link: [[Seiten ordnen]].
```

## Vorschläge beim Schreiben
<!-- deckt: -->

Wenn du den Titel einer Seite oder einen Begriff als normalen Text schreibst, unterstreicht MarkdownCraft ihn fein gepunktet und schlägt einen Link vor. Drück direkt hinter dem Wort Tab, dann wird ein Link daraus. Du kannst auch mit der Maus über das Wort fahren und auf "Verlinken" klicken.

In Code, in Überschriften, in vorhandenen Links und für die eigene Seite schlägt MarkdownCraft nichts vor.

```beispiel
Im Text steht das Wort Tabellen. Beim Schreiben schlägt MarkdownCraft daraus einen Link vor.
```

Wenn dir das zu viel ist, schaltest du in den Einstellungen im Tab "Editor" "Links vorschlagen" aus.

## Links auf diese Seite
<!-- deckt: -->

Ganz unten zeigt jede Seite, welche anderen Seiten auf sie verlinken, jeweils mit dem Satz, in dem der Link steht. Roll dafür auf der Seite ganz nach unten zum Abschnitt "Links auf diese Seite". Er erscheint, sobald eine andere Seite hierher verlinkt. Mit einem Klick öffnest du die Seite, von der der Link kommt.

## Erwähnungen ohne Link
<!-- deckt: -->

Unter "Links auf diese Seite" steht der Abschnitt "Erwähnungen ohne Link". Dort findest du Stellen in anderen Seiten, an denen der Titel dieser Seite oder einer ihrer Begriffe nur als Text steht. Mit "Verlinken" wird aus der Stelle ein Link, ohne dass du die andere Seite öffnen musst. In der Ansicht Lesen fehlt diese Taste.

## Begriffe
<!-- deckt: befehl:navigation.begriffe -->
<!-- bild: begriffe-seite | Seite Begriffe mit Suche, Liste, Zahl der Verwendungen und Menü einer Zeile -->

Ein Begriff ist ein Name mit einem Ziel. Das Ziel kann eine Seite sein, ein Abschnitt, eine Adresse oder ein anderer Begriff. Im Text steht nur der Name, das Ziel steht ein einziges Mal im Verzeichnis. Wenn das Ziel umzieht, änderst du es dort, und alle Links folgen.

Das Verzeichnis öffnest du mit "Begriffe" oben in der Seitenleiste oder mit dem Befehl "Begriffe". Bei einer einzelnen geöffneten Datei gibt es keine Begriffe.

Im Verzeichnis stehen alle Begriffe, jeweils mit Ziel, Varianten, Beschreibung und der Zahl der Verwendungen. Darüber steht ein Suchfeld. Wenn du auf die Zahl klickst, siehst du alle Stellen. Im Text sieht ein Begriff aus wie jeder andere Wiki-Link. Im Bereich steht das Verzeichnis als Tabelle in der Datei `.klartext/begriffe.md`, die auch jedes andere Programm lesen kann:

```beispiel
| Begriff | Ziel | Varianten | Beschreibung |
|---|---|---|---|
| Schnellsuche | Suchen und Springen#schnellsuche | Suchfeld | Ein Feld für Seiten, Text und Befehle |
| Hinweisbox | Schreiben/Blöcke#hinweisboxen | Hinweisboxen | Kästen für Tipps, Warnungen und Notizen |
| Handbuch | https://example.com/handbuch | | |
| Altes Projekt | -> Projekt Alpha | | Weiterleitung nach dem Umzug |
```

Im Text sieht das dann so aus:

```beispiel
Mit der [[Schnellsuche]] findest du alles. Wie eine [[Hinweisbox]] aussieht, zeigt dir die Vorschau, und [[Hinweisboxen]] führt genauso dorthin.
```

## Begriff anlegen
<!-- deckt: -->

So legst du für ein Wort im Text einen Begriff an. Das Wort wird dabei gleich zum Link.

1. Markier das Wort.
2. Wähl im Menü über der Auswahl oder in der Werkzeugleiste unter "Mehr" (die drei Punkte) "Als Begriff anlegen". Du kannst auch `Mod+K` drücken oder auf das Kettensymbol klicken und unten im Fenster "Als Begriff anlegen" wählen.
3. Trag im Fenster das Ziel ein, dazu bei Bedarf Varianten und eine Beschreibung.

Auf der Seite Begriffe legst du mit "Neuer Begriff" einen Begriff an, ohne vorher ein Wort zu markieren. Im Namen sind `[`, `]`, `|` und `#` nicht erlaubt.

```beispiel
> [!tip] Probier es aus
> Markier hier das Wort Gliederung und leg es als Begriff an, mit der Seite "Suchen und Springen" als Ziel.
```

## Begriffe ändern
<!-- deckt: -->

Öffne auf der Seite Begriffe das Menü einer Zeile mit den drei Punkten. Was du dort änderst, gilt sofort für alle Links.

- Mit **Umbenennen** steht überall, wo der alte Name als Link steht, danach der neue. Ein Link mit eigenem Text behält seinen Text und bekommt nur das neue Ziel.
- Mit **Umlenken** änderst du nur das Ziel. Der Text in den Seiten bleibt, wie er ist.
- Mit **Zusammenlegen** geht der Begriff in einem anderen auf. Seine Varianten und Links kommen mit. Diesen Eintrag gibt es, sobald es mindestens zwei Begriffe gibt.
- Mit **Andere Mappe ...** gilt der Begriff künftig in einer anderen Mappe oder im ganzen Bereich. Mehr dazu unter "Begriffe je Mappe".

Vor jeder Änderung zeigt dir das Fenster alle Stellen, die sich ändern, nach Seiten sortiert.

```beispiel
Nach dem Umbenennen von "Alpha" in "Projekt Alpha" steht hier [[Projekt Alpha]], und [[Projekt Alpha|unser Projekt]] behält seinen Text.
```

## Begriff entfernen
<!-- deckt: -->

Wähl auf der Seite Begriffe im Menü der Zeile "Entfernen". Dann verschwindet der Begriff aus dem Verzeichnis, und der Text in den Seiten bleibt, wie er ist. Vorher zeigt dir MarkdownCraft jede Stelle, die danach ins Leere zeigt. Erst mit "Entfernen" wird der Begriff gelöscht.

## Varianten
<!-- deckt: -->

Varianten sind weitere Schreibweisen eines Begriffs, etwa die Mehrzahl oder eine Abkürzung. MarkdownCraft erkennt sie beim Schreiben, und sie führen zum selben Ziel. Du trägst sie im Fenster des Begriffs unter "Varianten" ein, mit Komma getrennt. Groß- und Kleinschreibung spielt keine Rolle.

```beispiel
| Begriff | Ziel | Varianten | Beschreibung |
|---|---|---|---|
| Hinweisbox | Blöcke#hinweisboxen | Hinweisboxen, Infobox | |
```

## Weiterleitungen
<!-- deckt: -->

Eine Weiterleitung ist ein Begriff, der auf einen anderen Begriff zeigt. Trag dafür als Ziel `-> Name` ein, etwa beim Anlegen oder Umlenken. Ketten von Weiterleitungen löst MarkdownCraft auf. Kreise erkennt es und lässt sie nicht zu.

Wenn du eine Seite umbenennst und Links über den alten Titel auf sie zeigen, legt MarkdownCraft selbst eine Weiterleitung vom alten auf den neuen Titel an. Die Meldung danach bietet "Links umschreiben" an und zeigt dir vorher jede Stelle.

```beispiel
| Begriff | Ziel | Varianten | Beschreibung |
|---|---|---|---|
| Altes Projekt | -> Projekt Alpha | | Weiterleitung nach dem Umzug |
```

## Begriffe je Mappe
<!-- deckt: -->

Eine Mappe ist eine Seite mit Unterseiten, etwa "Astrax" mit allen Seiten zu einem Spiel. Ein Begriff gilt entweder im ganzen Bereich oder nur in einer Mappe. So darf "Materie" in Astrax etwas anderes bedeuten als in Nebelreich, und beide stören sich nicht.

Beim Anlegen wählst du unter "Gilt für" den ganzen Bereich, die Mappe der Seite, auf der du gerade schreibst, oder mit "Andere Mappe" eine beliebige. MarkdownCraft wählt die Mappe der Seite vor. Gibt es denselben Namen schon in einer anderen Mappe, steht das als Hinweis darunter.

Ein Link sucht von seiner Seite aus nach außen: zuerst in der eigenen Mappe, dann in jeder Mappe darüber, zuletzt im ganzen Bereich. Ein Begriff aus Nebelreich gilt in Astrax nie. Die Karte eines Links zeigt, aus welcher Mappe sein Begriff kommt. Mit dem Buch unten rechts springst du zum Begriff auf der Seite Begriffe.

Auf der Seite Begriffe grenzt du die Liste oben mit "Alle", "Ganzer Bereich" oder einer Mappe ein. Die Begriffe stehen nach Mappen gegliedert. Steht derselbe Name auch in einer anderen Mappe, siehst du das unter "auch in".

Verschiebst du eine Seite in eine andere Mappe und finden ihre Links dort andere Begriffe, zeigt MarkdownCraft dir das vorher, Link für Link mit altem und neuem Ziel. Dann wählst du:

- **Begriffe der neuen Mappe:** Die Links folgen den Begriffen am neuen Ort.
- **Ziel festhalten:** Die Links zeigen weiter auf ihr bisheriges Ziel und werden dafür zu einem Link mit Pfad und eigenem Text.

Benennst du eine Mappe um oder verschiebst sie, ziehen ihre Begriffe mit. In der Datei steht die Mappe in einer eigenen Spalte:

```beispiel
| Begriff | Ziel | Varianten | Beschreibung | Mappe |
|---|---|---|---|---|
| Materie | Astrax/Wirtschaft#Materie | Materien | Rohstoff für Schiffe | Astrax |
| Materie | Nebelreich/Rohstoffe#Materie | | Gesammelter Nebelstaub | Nebelreich |
```
