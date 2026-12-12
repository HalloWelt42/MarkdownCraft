---
titel: Anleitung
art: Erste Schritte
stand: 2026
---

# Willkommen bei MarkdownCraft

MarkdownCraft ist ein nativer Markdown-Editor für macOS - klar, ruhig und schnell. Du schreibst in Markdown und siehst zugleich das fertige Ergebnis. Diese Anleitung zeigt die wichtigsten Funktionen. Du kannst direkt darin herumprobieren oder alles löschen und einfach loslegen.

## Die Leiste oben links

Über die schmale Leiste am oberen Rand erreichst du alles Wichtige mit einem Klick. Jeder Knopf schaltet eine Sache weiter:

- **Gliederung** blendet die Übersicht der Überschriften ein und aus
- **Modus** wechselt zwischen Schreiben, Fokus, Schreibmaschine, Lesen und Quelltext
- **Hell / Dunkel** dreht die Darstellung durch
- **Code-Schrift** und **Schrift** wechseln die Schriftarten
- **Suche** blendet die Suche ein
- **Thema** dreht durch die Farbwelten
- **Breite** stellt die Textbreite ein
- **Lupe minus / plus** verkleinert und vergrößert den Text

Der aktuelle Modus steht unten links in der Statusleiste. Alle Einstellungen bleiben beim nächsten Start erhalten.

## Abschnitte ein- und ausklappen

Vor jeder Überschrift sitzt ein kleiner Pfeil. Ein Klick darauf klappt den ganzen Abschnitt - die Überschrift mit allem Inhalt bis zur nächsten gleichrangigen Überschrift - zusammen oder wieder auf. So behältst du auch in langen Texten den Überblick. Klappst du eine Hauptüberschrift ein, wandern alle Unterabschnitte gleich mit.

## Schreiben und Formatieren

Markiere Text und drücke **Cmd+B** für **fett** oder **Cmd+I** für *kursiv*. Auch ~~durchgestrichen~~, `Inline-Code` und ein [Link](https://example.com) sind möglich. Mit doppelten Gleichheitszeichen hebst du etwas ==farbig== hervor.

Tippe **/** am Zeilenanfang, um das Bausteinmenü zu öffnen - so fügst du Überschriften, Listen, Tabellen, Code und mehr ein.

## Listen und Aufgaben

- Erste Ebene
  - Zweite Ebene
    - Dritte Ebene

1. Erster Schritt
2. Zweiter Schritt
   1. Unterschritt
3. Dritter Schritt

- [x] Erledigte Aufgabe
- [ ] Offene Aufgabe

## Hinweisboxen

> [!info]
> Info-Boxen heben Wichtiges farbig hervor.

> [!tip]
> Mit "/" lassen sich Info-, Warn-, Tipp-, Fehler- und Neutral-Boxen einfügen.

> [!warning]
> Warnungen erscheinen in Bernstein.

## Mathematik

Inline wie $E = mc^2$ oder als eigener Block:

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

## Code

```swift
func gruessen(name: String) -> String {
    return "Hallo, \(name)!"
}
```

## Tabellen

| Funktion      | Status  |
| ------------- | ------- |
| Live-Vorschau | fertig  |
| Diagramme     | fertig  |
| Export        | geplant |

Fahre über eine Tabelle, um Zeilen und Spalten zu bearbeiten.

## Diagramme

```mermaid
flowchart LR
    A[Schreiben] --> B{Markdown?}
    B -->|ja| C[Vorschau]
    B -->|nein| D[Quelltext]
    C --> E[Fertig]
    D --> E
```

Fahre über ein Diagramm und öffne den Diagramm-Editor, um es bequem zu bearbeiten.

## SVG-Grafiken

Ein SVG-Block zeigt eine Vektorgrafik direkt an - der Code wird beim Anzeigen sicher bereinigt. Fahre über die Grafik und stelle Größe, Ausrichtung und Hintergrund ein oder öffne den Quelltext zum Bearbeiten.

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">
  <rect width="120" height="80" rx="10" fill="#4a88c7"/>
  <text x="60" y="46" font-family="sans-serif" font-size="20" fill="#fff" text-anchor="middle">SVG</text>
</svg>
```

Ziehst du eine SVG-Datei ins Fenster, wird daraus automatisch ein solcher Block.

## Bilder

Ziehe ein Bild ins Fenster oder füge es mit **Cmd+V** ein - es wird neben dem Dokument abgelegt.

---

Viel Freude beim Schreiben.
