# MarkdownCraft

Ein **nativer** Markdown-Editor für macOS -- ein vollständiger Nachbau von *Typora*.
Hier siehst du die WYSIWYG-Darstellung direkt im nativen Fenster.

## Aufgaben

- [x] Editor-Kern auf CodeMirror 6
- [x] WYSIWYG-Live-Preview
        - [ ] Tabellen als Grid
- [ ] Mathematik und Diagramme

1. hallo
  2. dd



## Formatierung

Text kann **fett**, *kursiv*, ~~durchgestrichen~~ oder als `Inline-Code` gesetzt werden.
Ein [Link zur Doku](https://typora.io) ist ebenfalls möglich.

> Ein Blockzitat zeigt, wie ruhig gedämpfter Text wirkt -- ohne harten Seitenrand.

## Mathematik

Die Energie ist $E = mc^2$, und es gilt $\sqrt{a^2 + b^2}$.

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

---

## Code

```swift
func gruessen(name: String) -> String {
    return "Hallo, \(name)!"
}
```

## Diagramm

```mermaid
flowchart LR
    A[Schreiben] --> B{Markdown?}
    B -->|ja| C[WYSIWYG]
    B -->|nein| D[Quelltext]
    C --> E[Export]
    D --> E
```

## Tabelle

| Funktion | Status |
| --- | :---: |
| Live-Preview | fertig |
| Tabellen-Grid | geplant |
| Export | geplant |

Viel Spaß beim Schreiben.
