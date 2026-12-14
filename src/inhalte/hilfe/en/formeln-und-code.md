---
title: Formulas and code
icon: 📐
reihenfolge: 5
kapitel: schreiben
---
You write formulas in LaTeX, and MarkdownCraft shows them as finished formulas. If you don't know LaTeX, you can build the formula in the formula workshop from building blocks. Source code appears in code blocks, colored to match the language.

## Formula in text

<!-- deckt: slash:formel-text, format:Formel im Text -->

A formula in text sits right in the middle of a sentence, for example a quantity or a short equation.

Type `$`, then the formula, then another `$`. As soon as the second dollar sign is there, it becomes a formula. You can also type `/formula` or choose the formula via the plus sign on the left of the block or in the toolbar under "Insert". If the text is already there, select it and choose "Formula" under "More" in the menu above the selection.

```beispiel
A circle with radius $r$ has area $A = \pi r^2$ and circumference $U = 2 \pi r$.
```

- There must be no space directly after the first `$` and directly before the second `$`, and no digit after the second one. That's why prices like 5 $ and 10 $ stay plain text.
- Use `\$` whenever you want a dollar sign.
- "Formula" in the menu only works if the selection is within a single line.

## Edit a formula

<!-- deckt: slash:formel-text, slash:formel-block -->

Click or tap a formula. A small field with the LaTeX opens, and above it you see the preview as you type. When a formula is selected, Enter opens the field too. A double-click or "Edit in formula workshop" in the small field opens the full workshop.

To move a formula, grab it with the mouse and drag it somewhere else. With your finger, press and hold on the formula, then keep dragging. An open field closes along the way and keeps what you typed.

- Enter or Esc closes the field. In a formula block, you start a new line with `Shift+Enter`.
- The LaTeX is shown in colors. When you type `\`, MarkdownCraft suggests matching commands, such as `\frac` for a fraction. You choose with Enter, the mouse, or your finger, and the cursor lands right in the first parenthesis.
- If something is wrong, the spot gets a red underline, and below the LaTeX you see what's missing. In the document, the formula then appears in red. Your text stays exactly as it was.
- In a formula block, you delete the entire formula with the Trash icon in the field.
- If you reload the page while the field or the workshop is open, MarkdownCraft reopens it afterward with what you typed. It only goes into the formula once you're done.

## Formula block

<!-- deckt: slash:formel-block, format:Formelblock -->

A formula block is a formula as its own paragraph, large and centered.

Type `$$` on a line by itself and press Enter. You can also type `/formula block` or choose the formula block via the plus sign to the left of the block or in the toolbar under "Insert".

```beispiel
$$
x_{1,2} = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$
```

```beispiel
$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$
```

- In the file, `$$` sits on its own line each time, with the LaTeX in between.
- If `$$x$$` appears in the middle of a paragraph, MarkdownCraft displays the formula on its own line but writes it back to the file exactly as it is.

## Formula workshop

<!-- deckt: slash:formel-werkstatt -->

In the formula workshop you build formulas without knowing LaTeX by heart. You tap building blocks and fill in the placeholders. In the formula field you build the formula, and the preview shows it the way it looks in the document.

Type `/formula workshop` or choose the formula workshop via the plus sign to the left of the block or in the toolbar under "Insert". To open an existing formula in the workshop, double-tap it or tap "Edit in formula workshop" in the small formula field.

<!-- bild: formel-werkstatt | Formula workshop with formula field, preview, topics, and building blocks -->

With the "pq formula" template, this formula appears in one click:

```beispiel
$$
x_{1,2} = -\frac{p}{2} \pm \sqrt{\left(\frac{p}{2}\right)^2 - q}
$$
```

- In an empty paragraph you get a formula block, otherwise a formula in the text.
- With `Mod+Enter` or "Done" you take over the formula. With Esc or "Cancel" you discard it. If you've already changed something, MarkdownCraft asks first.
- With "Show LaTeX" you reveal the LaTeX text. The LaTeX text is always what gets saved, and both views show the same state.
- If the formula field writes a command differently than before, "Syntax adjusted" appears with "Undo".

## Palettes and templates

<!-- deckt: slash:formel-werkstatt -->

The building blocks in the workshop are sorted by topic. Pick a topic and click on a building block, and MarkdownCraft inserts it at the cursor.

- These topics are available: basic arithmetic, fractions and roots, powers and roots, Greek, relations, sets and logic, calculus, matrices, arrows, and templates.
- Templates are complete formulas you can adapt, such as the pq-formula, quadratic formula, binomial formulas, Pythagorean theorem, case distinction, or system of equations.
- In the LaTeX text, press Tab to jump to the next placeholder of a building block and `Shift+Tab` to go back.
- When you hover over a building block with the mouse, you see its name, its LaTeX, and its shortcut.

## Search for building blocks

<!-- deckt: slash:formel-werkstatt -->

Instead of searching within a topic, you can find a building block by its name. Type into the search field in the workshop, for example "Root", "Sum", or "unequal".

- The search understands German and English, so "sqrt" or "sum" work too.
- Press Enter to insert the first match. Press Esc to clear the search.

## Recent and Favorites

<!-- deckt: slash:formel-werkstatt -->

Building blocks you need often are in the "Recent" and "Favorites" rows. Right-click a building block to add it to your favorites or remove it again. On a tablet, press and hold the building block.

- "Recent" shows the twelve building blocks you used most recently.
<!-- ausgabe: pro -->
- MarkdownCraft remembers Recent and Favorites in this browser or in the app. In a private window, they only apply while it's open.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- MarkdownCraft remembers Recent and Favorites in this browser. In a private window, they only last as long as the window is open.
<!-- /ausgabe -->

## Shortcuts in the formula workshop

<!-- deckt: slash:formel-werkstatt -->

Short letter sequences turn into finished building blocks as you type. In the formula field, just type the shortcut. In the LaTeX text, type the shortcut and then press Tab.

| Shortcut | becomes |
|---|---|
| `ff` | fraction |
| `sq` | root |
| `sr`, `cb` | squared, cubed |
| `sum`, `int`, `lim` | sum, integral with limits, limit |
| `NN`, `ZZ`, `QQ`, `RR`, `CC` | number sets |
| `neq`, `leq`, `geq`, `approx` | not equal, less than or equal, greater than or equal, approximately |
| `mat`, `case`, `ali` | matrix, case distinction, aligned equations |

- In the formula field, `=>` and `<=>` become implication arrow and equivalence. In the LaTeX text, only shortcuts made of letters work with Tab.
- In the LaTeX text, everything after a backslash stays as it is. So `\int` is a command, not a shortcut.

## Formula workshop on the tablet

<!-- deckt: slash:formel-werkstatt -->

On the tablet and in narrow windows, the workshop fills the whole screen. If you work with your finger, a dedicated keyboard appears automatically.

<!-- bild: formel-werkstatt-tablet | Formula workshop on the tablet with its own keyboard and the layers 123, abc, Greek, Relations, Calculus, Templates -->

- The keyboard has the layers 123, abc, αβγ, ≤ ∈, ∑ ∫ and Templates.
- Dedicated keys move the cursor left and right, jump to the next placeholder, and delete.
- If you press a building block for a long time, it becomes a favorite.

<!-- ausgabe: pro -->
## Formulas with the stylus

<!-- deckt: slash:formel-werkstatt -->

With the stylus you write digits and characters directly into the formula. The workshop dictates the structure - fractions, roots, superscripts and subscripts with their placeholders - and you fill the placeholders by hand. On this computer you write with the mouse or a graphics tablet.

Tip: in the workshop, tap the stylus at the top, and a writing area appears below the formula field. Select a placeholder in the formula field and write on the area. As soon as you lift briefly or select another spot, MarkdownCraft inserts what you wrote there, and the area is free again.

- Above the area you choose what you write: "Digits" for 0 through 9, or "Formula symbols" for letters, Greek letters, operators, and parentheses too. MarkdownCraft remembers your choice and whether the stylus is on.
- If MarkdownCraft wasn't sure what it read, other readings appear next to it. Tap one and MarkdownCraft swaps it in.
- If nothing was recognized or the sync service doesn't respond, the strokes stay put. Write on top of them, delete them with "Delete strokes", or convert them once more with "Convert now".
- If you change the formula in LaTeX in the meantime and the formula field can't quite parse it right now, say in the middle of a command, the area with its strokes stays and tells you why it isn't inserting anything. Once the formula field understands the formula again, select the spot and tap "Convert now".
- "Done" also inserts what's on the area. If strokes are still there, the workshop stays open.
- The stylus needs the sync service on your home network. Without it the button is disabled, and tapping it tells you why. The stylus isn't available on the phone.
<!-- /ausgabe -->

## Code block

<!-- deckt: slash:code, format:Codeblock, befehl:bearbeiten.codeblockAuswaehlen -->

A code block shows source code in a fixed font and with colors that match the language. Everything in it stays exactly as you write it, character for character.

At the start of a line, type ```` ``` ````, then the language right after it, then a space or Enter, for example ```` ```python ````. You can also type `/code` or choose the code block via the plus sign at the left of the block or under "Insert" in the toolbar.

````beispiel
```python
def gruss(name):
    return f"Hallo {name}!"

print(gruss("Welt"))
```
````

````beispiel
```js
function gruessen(name) {
  return `Hallo, ${name}!`;
}
```
````

- Tab indents by two spaces.
- With `Mod+Alt+P` you select the entire code block in the code. Then Tab takes you to the buttons at the top right, such as language and Copy, even if the code block is inside a list. With `Shift+Tab` you go back into the text, or press Esc to return to the same spot in the code.
- In the file, the code sits between three backticks, with the language as the first word. Any further info on that line is kept.

## Code block language

<!-- deckt: format:Codeblock -->

The language determines the colors. If no language is set, MarkdownCraft guesses it.

Hover over the code block with the mouse or tap into it. Then click the button with the language at the top right and pick the language from the list.

- "Automatic" lets MarkdownCraft guess the language. With "Plain text" the code stays without colors.
- With "Diagram from text" and "SVG graphic," the block immediately becomes a diagram or a graphic.
- Common short forms in the file like `js`, `py`, or `sh` are recognized by MarkdownCraft, which shows the full name.

## Copy and wrap lines

<!-- deckt: format:Codeblock -->

Hover over the code block with the mouse or tap into it. At the top right you copy all the code with "Copy". Long lines usually wrap. With "Wrap lines" you turn wrapping off for this block, and then you scroll long lines sideways.

- "Copy" also works in the Read view. "Wrap lines" is only available while editing.
- Without wrapping, `wrap=off` appears in the file after the language, for example ```` ```js wrap=off ````. That way the setting also applies when reading.

<!-- ausgabe: pro -->
## Run code

<!-- deckt: format:Codeblock -->

You can run code right in the page and see the output below it. For that you need a configured connection for running code. Without one, the button doesn't exist. You can see whether the connection is ready at the light in Settings under the "Connections" tab.

Press `Mod+Enter` in the code block. Or hover over the block with the mouse and click "Run" (the triangle) at the top right.

<!-- bild: code-ausfuehren | Code block with the Run button and output below -->

- Which languages can run is determined by the configured service. With other languages and with "Automatic" the button doesn't appear, because the block needs a fixed language.
- While the code runs, you stop it with "Cancel". If there's an error with a line number, you jump to that line with a click.
- The output appears in its own window, like a console. If it's longer, the window scrolls inside and keeps the end in view. Drag its bottom edge to make it bigger.
- What your code prints, for example with `print()`, you copy with "Copy output". "Insert output as a block below" puts it as a text block under the code, and then it's in the file too.
- The arrow collapses the output. Only the header with the number of lines stays.
- Otherwise you only see the output in the page; it isn't saved. With "Close output" you hide it.
- If the code runs too long or outputs too much, MarkdownCraft stops it and tells you.
<!-- /ausgabe -->
