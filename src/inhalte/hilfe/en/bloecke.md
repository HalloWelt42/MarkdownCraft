---
title: Blocks
icon: 🧱
reihenfolge: 3
kapitel: schreiben
---
Blocks help you structure a page. They include headings, quotes, colored callouts, collapsible content, columns, and tables of contents that MarkdownCraft keeps up to date on its own.

## Headings
<!-- deckt: slash:ueberschrift-1, slash:ueberschrift-2, slash:ueberschrift-3, format:Überschriften, format:Anker -->

Headings structure the page. They appear in the outline and in the table of contents, and you can link to any heading.

Type `# ` at the start of a line for the largest heading, `## ` for the next one, and so on up to `###### `. You can also type `/Heading 1` through `/Heading 3`, pick a heading in the "Turn into" menu, or press `Mod+Alt+1` through `Mod+Alt+3`.

```beispiel
# Large heading

## Medium heading

### Small heading

#### Even smaller
```

- There are six levels. You'll find the first three in the slash menu and in the menu; they're almost always enough. For levels 4 to 6, type `####`, `#####`, or `######` followed by a space.
- Every heading gets an anchor for links. MarkdownCraft derives it from the text: everything is lowercased, spaces become `-`, punctuation is dropped, and accented letters stay as they are. "Café plans 2027" becomes `#café-plans-2027`.
- If you press the same shortcut again, it turns back into a paragraph.

## Collapsing sections
<!-- deckt: befehl:ansicht.alleAufklappen, befehl:ansicht.alleZuklappen -->

Long pages are easier to read when you collapse sections. A section runs from its heading to the next heading at the same or a higher level. This also works with headings inside collapsible blocks, columns, and callouts.

Click the arrow to the left of the heading. With a mouse you see the arrow when you hover over the heading; with your finger it's always visible. With the keyboard, Tab moves you out of the text to the arrow of the innermost section or collapsible block the cursor is in, and Enter or Space toggles it. Tab skips the other arrows on the page. `Mod+Z` works on the arrow just like in the text, and `Shift+Tab` brings you back into the text. In the page menu, "Expand all" and "Collapse all" open or close everything at once. In Commands, the two are called "Expand all sections and collapsible blocks" and "Collapse all sections and collapsible blocks".

<!-- bild: abschnitt-eingeklappt | Heading with collapse arrow, section collapsed -->

```beispiel
## Trip

### Getting there

Take the train to the main station.

### Lodging

A room with a view of the lake.

## Costs

If you collapse "Trip", this section appears right below it.
```

<!-- ausgabe: pro -->
- Collapsing doesn't change the file. MarkdownCraft remembers, in this browser or in the app, for each page and each file opened on its own, what's collapsed. After reloading, everything is still as it was, also after "Save as" and "Open in folder".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Collapsing doesn't change the file. MarkdownCraft remembers in this browser, for every page and every file opened on its own, what is collapsed. After reloading, everything is still the same, even after "Save as" and "Open in folder".
<!-- /ausgabe -->
- "Expand all" and "Collapse all" apply to headings and collapsible blocks together. The menu only shows what would actually change something right now.
- If you jump to a collapsed section via the outline, a link, or search, it expands on its own.
- If you change something in a collapsed section, it expands. That happens with Enter at the end of the heading, with Delete after it, with Backspace at the start of the next block, and with Undo. So nothing ever changes out of your sight.
- If you drag a heading by its handle, its entire section comes along, even if it's collapsed. If you drag several selected blocks and the last one is a collapsed heading, its hidden section comes along too. No line appears inside that section, and if you release there, everything stays as it is. Whatever was collapsed stays collapsed. `Mod+Z` undoes the move in one step.
- "Move up" and "Move down" in a heading's block menu also move its entire section. Each time, it jumps past the next heading at the same or a higher level and never lands between a heading and its text. Whatever was collapsed stays collapsed, and `Mod+Z` undoes each step individually.
- With a finger, tap the arrow. On the phone, it fills the edge to the left of the heading. If you press and hold it, the menu for that specific heading opens, even inside a collapsible block, a column, or a callout. If you then keep dragging, you move it along with its section.
- Printing and exporting always include everything.

## Quote
<!-- deckt: slash:zitat, format:Zitat -->

A quote sets someone else's words apart from the rest of your text.

Type `> ` at the start of a line or `/Quote`. You can also pick "Quote" from the "Turn into" menu.

```beispiel
> He who writes, endures.
```

If you type `[!warning]` and a space in the first line of a quote, it becomes a callout.

## Divider
<!-- deckt: slash:trennlinie, format:Trennlinie -->

A horizontal line visibly separates sections from each other. Type `---` at the start of a line or `/Divider`.

```beispiel
The one thing up here.

---

The other thing down here.
```

## Callouts
<!-- deckt: slash:hinweisbox, format:Hinweisbox -->

Colored boxes highlight what shouldn't get lost. There are nine types: Note, Info, Tip, Important, Success, Warning, Caution, Error, and Neutral.

Type `/Callout` and you get an info box. You can also type `:::info` and a space at the start of a line, or another type like `:::warning`. Or type `[!tip]` and a space in the first line of a quote. In the "Turn into" menu, the entry is called "Callout".

<!-- bild: hinweisbox-typ | Callout with the "Choose type" menu open -->

```beispiel
> [!note]
> A note for later.

> [!info]
> Good to know.

> [!tip] With your own title
> You can add a title after the type.

> [!important]
> Don't skip this.

> [!success]
> It worked.

> [!warning]
> Watch out, step.

> [!caution]
> Only with care.

> [!error]
> That went wrong.

> [!neutral]
> No fuss at all.
```

- Click the icon at the top of the box, then pick a different type. At the very bottom of that list is "Title". That gives the box its own heading.
- With the keyboard, pressing Tab moves you from the box's text, past the section's arrow, to the icon and - if the box has a title - to the title. If the cursor is outside the box, Tab skips both. While reading, you can't change the type or the title, so Tab stops at neither.
- In the file, the types are in English: note, info, tip, important, success, warning, caution, error, and neutral.
- Other programs at least show the box as a quote, so nothing gets lost.

## Collapsible block
<!-- deckt: slash:aufklapper, format:Aufklapper -->

A collapsible block hides content behind a title. Click the arrow to expand it. You can put anything inside: headings, tables, code, formulas, callouts, columns, and more collapsible blocks.

Type `/Collapsible block` or `:::details` at the start of a line, followed by a space. If you've already selected blocks, wrap them in a collapsible block with `Mod+Shift+Enter` or via "Turn into" > "Collapsible block" in the menu.

```beispiel
:::details Click me

Content hides here that doesn't always need to be visible. **Formatting** and lists work too:

- one
- two

:::

:::details ### Title as a heading

This collapsible block shows up in the outline and the table of contents, and you can link to it.

:::

:::details **Bold**, `code`, and [links](https://beispiel.de) in the title

| Month | Total |
|---|--:|
| January | 120 |

:::
```

- If the title should be a heading, type `## ` at the start of the title, or choose "Turn into" and "Heading 1" through "Heading 3" in the title (`Mod+Alt+1` through `Mod+Alt+3`). `Mod+Alt+0` turns it back into normal text.
- If you want to dissolve the collapsible block again, press `Mod+Shift+Enter` inside it, choose "Turn into" and "Collapsible block" once more, or press Backspace at the beginning of the title. The title then becomes a paragraph or a heading, and the content follows in the page as usual.
- Press Enter in the title to jump into the content. Press Enter in the empty last paragraph to leave the collapsible block.
- Press Tab to move from the text to the arrow of the innermost collapsible block or section the cursor is in, and collapse it with Enter or the space bar. `Mod+Z` works at the arrow just like in the text, and `Shift+Tab` brings you back into the text.
- In the file, the collapsible block sits between two lines of colons: `:::details` with the title at the top, `:::` at the bottom. Other programs show the title and content as normal text.
<!-- ausgabe: pro -->
- Expanding and collapsing doesn't change the file. MarkdownCraft remembers it in this browser or in the app, for each page separately. If `<!-- kt:offen -->` follows the title, the collapsible block is open when the page opens.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Expanding and collapsing doesn't change the file. MarkdownCraft remembers it in this browser, for each page. If `<!-- kt:offen -->` follows the title, the collapsible block is open when you open the page.
<!-- /ausgabe -->
- If a search, the outline, or a link leads into a collapsed collapsible block, it expands on its own.

## Columns
<!-- deckt: slash:medien-spalten-2, slash:medien-spalten-3, slash:medien-spalten-4, format:Spalten -->

Columns let you place content side by side, in two, three, or four columns. Every column can hold anything that can go on a page.

Type `/2 columns`, `/3 columns` or `/4 columns`. As soon as the cursor is in the columns, a bar appears above them. There you change the number and the layout, or delete the columns with "Delete columns".

<!-- bild: spalten-leiste | Columns with the bar for number and layout -->

```beispiel
::::spalten gleich

:::spalte

The first thing goes on the left.

:::

:::spalte

The other thing goes on the right. In the bar above the columns you pick other layouts.

:::

::::
```

```beispiel
::::spalten links-schmal

:::spalte

**Narrow left**

:::

:::spalte

On the right there is twice as much room for the actual text.

:::

::::
```

- These layouts are available: "Equal width", "Narrow left", "Narrow right", and from three columns on, "Wide middle".
- If you choose fewer columns, the content of the removed columns moves into the last column. Nothing gets lost.
- In the file, each column sits between `:::spalte` and `:::`, all together between `::::spalten` with the layout and `::::`. Other programs show the columns stacked on top of each other.

## Page break
<!-- deckt: slash:seitenumbruch, format:Seitenumbruch -->

A page break starts a new page at this point when printing and in the PDF. Type `/Page break`. On screen you'll see a dashed line labeled "Page break" at that spot.

```beispiel
This part is still on the first page.

<!-- kt:seitenumbruch -->

From here on, a new page begins on paper.
```

In the file, this is represented by the invisible note `<!-- kt:seitenumbruch -->` on its own line.

## Table of contents
<!-- deckt: slash:inhaltsverzeichnis, format:Inhaltsverzeichnis -->

A table of contents lists all the headings on the page and stays up to date while you write.

Type `/Table of contents`. In the file, this is `[TOC]` alone on a line.

```beispiel
[TOC]

## First section

## Second section
```

Click an entry and you'll jump to that heading. If the page doesn't have any headings yet, it shows "No headings yet".

## Subpage list
<!-- deckt: slash:unterseiten, format:Unterseiten-Liste -->

This list shows all subpages of the current page. When a subpage is added or removed, MarkdownCraft refreshes the list on save.

Type `/Subpages`. On the [[Writing]] page you get a list like this: it shows the pages of this chapter.

```beispiel
<!-- kt:unterseiten -->
<!-- /kt:unterseiten -->
```

- Click an entry and the subpage opens.
- If the page has no subpages yet, it says "No subpages yet".
- In the file, each subpage has a link like `- [[Title]]` between the two markers. That way other programs can read the list too.
