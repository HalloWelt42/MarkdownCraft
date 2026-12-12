---
title: Text styling
icon: 🅰️
reihenfolge: 1
kapitel: schreiben
---
Select some text and a formatting menu appears above it. You can also use the keyboard shortcuts or type the Markdown characters directly around the text.

## Paragraph
<!-- deckt: slash:absatz -->

A paragraph is just plain text. Every new block starts out as a paragraph, and you can turn any other block back into a paragraph.

To do that, pick "Text" from the "Turn into" menu. You'll find that menu by selecting text, in the toolbar, and in the block menu. You can also type `/Text` or press `Mod+Alt+0`.

```beispiel
A paragraph is simply text. In the file, a blank line separates it from the next paragraph.

Here the second paragraph begins.
```

## Bold, italic, and more
<!-- deckt: format:fett, kursiv, durchgestrichen, Code, format:unterstrichen, format:Code in anderer Auszeichnung, format:Auszeichnungen ineinander -->

These formats let you emphasize words. Select the text and pick the format in the menu or in the toolbar. Or use the shortcuts:

| Format | Shortcut |
|---|---|
| Bold | `Mod+B` |
| Italic | `Mod+I` |
| Underline | `Mod+U` |
| Strikethrough | `Mod+Shift+X` |
| Inline code | `Mod+E` |

```beispiel
**bold**, *italic*, <!-- kt:u -->underline<!-- /kt:u -->, ~~strikethrough~~, and `inline code`.
```

```beispiel
With **`save`** you secure, *`load`* brings back, ==`new`== creates, and [`help`](https://beispiel.de) leads on.
```

- Markdown has no dedicated character for underline. In the file, the text therefore sits between two invisible notes: `<!-- kt:u -->Text<!-- /kt:u -->`. Other programs show it as normal text.
- Code works together with the other formats. Select a bold word and press `Mod+E`, and it's bold and code at the same time. A second `Mod+E` removes just the code. Likewise, code can be italic, highlighted, colored, superscripted or subscripted, or inside a link.
- In the file, the format wraps around the code, like `` **`name`** ``. Inside the code itself everything is literal, so `` `**x**` `` stays text with asterisks.
- Formats can be combined, even across a link. In the file, each format ends at the level where it started: `**bold with [*italic* link](https://beispiel.de)** and on`. That's how other programs read it too.
- If you want to remove all formats at once, pick "Clear formatting" under "More" (the three dots).

## Colors and highlights
<!-- deckt: format:Markierung (gelb), format:Markierung farbig, format:Textfarbe -->

You can highlight text like with a highlighter or color the font itself. There's gray, brown, orange, yellow, green, blue, purple, pink, and red.

Select the text and click "Color" in the menu or in the toolbar. Then pick the text color at the top and the highlight below it.

<!-- bild: farbpalette | Color palette with the Text color and Highlight rows -->

```beispiel
A ==yellow highlight==, plus ==green==<!-- kt:mark gruen -->, ==blue==<!-- kt:mark blau -->, and ==red==<!-- kt:mark rot --> highlighted.

Font in <!-- kt:farbe lila -->purple<!-- /kt:farbe -->, <!-- kt:farbe orange -->orange<!-- /kt:farbe -->, or <!-- kt:farbe grau -->gray<!-- /kt:farbe -->.
```

- "Default" gives the text its normal color back; "None" removes the highlight.
- Yellow is the default highlight. You can also type it directly as `==Text==`, and that's how it appears in the file. For the other colors there's an invisible note behind it, like `==Text==<!-- kt:mark blau -->`.
- The text color is stored as a note around the text: `<!-- kt:farbe rot -->Text<!-- /kt:farbe -->`. Other programs show the text without color.

## Superscript and subscript
<!-- deckt: format:hochgestellt, tiefgestellt -->

You need superscript and subscript for units, short formulas, and footnote markers.

Select the text and choose "Superscript" or "Subscript" in the menu or in the toolbar under "More". You can also type `^Text^` for superscript and `~Text~` for subscript.

```beispiel
Water is H~2~O, and area is measured in m^2^.
```

A single tilde makes text subscript, two tildes strike it through. For proper formulas, use the in-text formula with `$...$`.

## Formulas in text

Between two dollar signs you write a formula in LaTeX, right in the middle of a sentence. A price like "5 $ and 6 $" still stays a price. For the details, see [[Formulas and code#formula-in-text|Formula in text]].

```beispiel
Einstein knew it already: $E = mc^2$. And 5 $ and 6 $ stay a price.
```

## Alignment
<!-- deckt: format:Ausrichtung -->

Paragraphs and headings can be left-aligned, centered, right-aligned, or justified.

Select the text and choose left, center, right, or justify under "Alignment" in the menu or in the toolbar.

```beispiel
<!-- kt:mitte -->
This line is centered.

<!-- kt:rechts -->
And this one is right-aligned.
```

- In the file, the line before contains an invisible note: `<!-- kt:mitte -->`, `<!-- kt:rechts -->`, or `<!-- kt:block -->`. Other programs show the paragraph left-aligned. Left is the default, so nothing appears in the file.
- There is no alignment in table cells or directly in list items. In tables, you align via the column's menu.

## Hard line break

With `Shift+Enter` you start a new line within the same paragraph, for example for an address or a poem. Enter alone starts a new paragraph.

```beispiel
Example Street 1\
12345 Sampletown
```

In the file, this is a `\` at the end of the line. In headings there is no line break; everything stays on one line there.

## Emoji
<!-- deckt: slash:medien-emoji, format:Emoji -->

Emoji appear in the text as perfectly ordinary characters.

Type `:` and a name, such as `:rocket`. MarkdownCraft then suggests matching characters, and you pick one. You can also type `/Emoji`.

```beispiel
Done 🚀 and checked off ✅
```

- The names are in English, such as `:smile`, `:rocket`, or `:tada`.
- If you finish the name with a colon, such as `:rocket:`, it immediately becomes the character.
- The suggestions only appear if there's a space before the `:` or the line starts there. In the middle of a word, the colon stays a colon.

## Status
<!-- deckt: slash:medien-status, format:Status -->

Small colored badges let you see at a glance how things stand.

Here's how you add a status:

- Select a word, such as "IN PROGRESS", and click "Status" (the label) in the menu above it. Then pick the color. The label also shows up when the toolbar is turned on. On tablet and phone, select the word with your finger; the menu then appears below the selection.
- Or right-click the selected text: the colors are under "Status".
- Or type `/Status` or use "Insert" in the toolbar. Click "Status" or go straight to one of the colors behind it. A field for the text then opens.

Selected text only becomes a status if it's plain. If it contains a link, a formula, another status, or a format like italic, MarkdownCraft doesn't offer the status, so none of it gets lost.

There's gray, blue, green, yellow, red, and purple. Click the badge later and the field opens again. Changes apply right away; press Enter or Esc to close the field.

<!-- bild: status-feld | Status badge with the field for text and color open -->

```beispiel
**DONE**<!-- kt:status gruen --> **IN PROGRESS**<!-- kt:status gelb --> **BLOCKED**<!-- kt:status rot --> **OPEN**<!-- kt:status grau -->
```

In the file, the text is bold, followed by an invisible note with the color. Other programs simply show it as bold.

## Date
<!-- deckt: slash:medien-datum -->

With `/Date` you insert today's date as text, for example 12.02.2026. After that it's just normal text and won't change on its own anymore.

```beispiel
As of: 12.02.2026
```
