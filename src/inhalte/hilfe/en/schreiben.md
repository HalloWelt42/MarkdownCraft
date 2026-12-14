---
title: Writing
icon: ✍️
reihenfolge: 10
---
Writing in MarkdownCraft works just like in any text program. If you know Markdown, you can type the characters directly too: `## ` at the start of a line becomes a heading, `- ` becomes a list, and `> ` becomes a quote. Without Markdown, use `/` or the menu that appears when you select text.

These pages cover the individual building blocks of a page:

<!-- kt:unterseiten -->
- [[Text styling]]
- [[Lists and to-dos]]
- [[Blocks]]
- [[Tables]]
- [[Formulas and code]]
- [[Diagrams and graphics]]
- [[Images and media]]
- [[Links and terms]]
- [[Comments]]
<!-- /kt:unterseiten -->

## Markdown while typing

MarkdownCraft converts the characters as soon as they're complete: at the start of a line after the space, or in the text after the closing character.

| You type | You get |
|---|---|
| `# ` through `###### ` | Heading level 1 through 6 |
| `- ` or `* ` | Bullet list |
| `1. ` | Numbered list |
| `[ ] ` or `[x] ` | Task |
| `> ` | Quote |
| `:::info ` (or another type) | Callout |
| `---` | Horizontal rule |
| `**bold**` | **bold** |
| `*italic*` | *italic* |
| `~~gone~~` | ~~gone~~ |
| `` `code` `` | `code` |
| `==highlighted==` | ==highlighted== |
| `^sup^` and `~sub~` | ^sup^ and ~sub~ |
| `:rocket:` | 🚀 |

```beispiel
**Bold** appears as soon as the second pair of asterisks is in place. ==Highlighted== works the same way.
```

If MarkdownCraft converts something you didn't want, press Backspace right after. That undoes the conversion, and the characters you typed stay put.

## Slash menu

The slash menu is the fastest way to insert a block. Type `/` and a few letters, and you'll see the matching entries.

You open it with `/` in the text or with the plus sign next to a block. The toolbar has the same entries under "Insert".

<!-- bild: slash-menue | Slash menu with groups and search text "tab" -->

- The search recognizes other words too: `/todo` finds the to-do list and `/callout` finds the callout.
- Use the arrow keys to pick an entry, Enter or Tab to insert it, and Esc to close the menu.
- If an entry has a Markdown character, it's shown next to it. That way you know how to do it without the menu.
- In code blocks, `/` is just a regular character.

## Menu over selected text

When you select text, a small formatting menu appears above it. On a tablet, you select as usual with your finger. The menu then sits below the selection so it doesn't cover the device's own menu.

<!-- bild: blasenmenue | Bubble menu over selected text -->

The menu contains:

- "Turn into" with text, heading 1 to 3, bulleted list, numbered list, to-do list, quote, code, callout, and collapsible block
- Bold, italic, underline, strikethrough, and code
- Link
- Comment, see [[Comments]]
- Color for text color and highlight
- Status with its colors, see [[Text styling#status|Status]]
- Alignment
- Under "More" (the three dots): superscript, subscript, formula, create term, and remove formatting

If you've turned on the toolbar, the menu only shows link, comment, and status. You'll find everything else in the toolbar. The menu doesn't appear in code blocks or in Read view.

## Toolbar
<!-- deckt: befehl:ansicht.werkzeugleiste -->

If you prefer fixed buttons, you turn on the toolbar above the text. It's off by default.

You turn it on in Settings, in the "Editor" tab under "Toolbar", or you pick "Toggle toolbar" in the Commands (`Mod+Shift+P`).

<!-- bild: werkzeugleiste | Toolbar above the text -->

The bar has Undo and Redo, "Turn into", Bold, Italic, Underline, Strikethrough, Code, Color, Alignment, More, the three lists, Link, and "Insert" with all the entries from the slash menu.

- The bar only appears while editing; it's gone when you read.
- In the "Spacious" density, you only see Undo, Redo, and More when you hover over the bar with the mouse.

## Handle, plus, and block menu

When you hover over a block with the mouse, two buttons appear to its left. The plus inserts a new block below it, and the slash menu opens right away. You drag the block somewhere else by the handle. If you click the handle, the block menu opens.

Every block has its handle, including a list item and a paragraph inside a callout, a collapsible block, or a column. While you drag, a line shows where the block lands: above the upper half of a block it goes before it, above the lower half it goes after. Above the first block it lands at the start of the page, below the last one at the end. If no line appears, the block stays where it is. A heading takes its whole section along, see [[Blocks#collapsing-sections|Collapse sections]]. With `Mod+Z` you undo the move in one step. Formulas, status, and images in the text you grab directly and drag to another spot in the text.

On a tablet, the plus and the handle belong to the block the cursor is in. Tap the handle or press and hold it, and the block menu opens. On the phone, the handle only appears when you hold your finger on the edge to the left of the block, see [[Tablet and phone#handle-on-a-block|Handle on a block]].

<!-- bild: blockmenue | Handle and plus to the left of a paragraph, with the open block menu below -->

The block menu has:

- Turn into
- Duplicate
- Move up and Move down
- Copy as Markdown
- Delete

With your finger, you press and hold the handle and then keep dragging without letting go. The block menu closes again as you do. Without dragging, you move the block with "Move up" and "Move down". Just like when dragging, a heading takes its whole section along, see [[Blocks#collapsing-sections|Collapse sections]]. "Copy as Markdown" copies the block exactly as it appears in the file. You'll find the same entries in the context menu under "Block".

## Context menu
<!-- deckt: befehl:bearbeiten.kontextmenue -->

Right-click in the text to open MarkdownCraft's context menu. It shows what's available at that spot:

- Insert, plus Cut and Copy when text is selected
- when text is selected, the formats, "Set link", "Formula", "Create as term", and "Clear formatting"
- on a link, "Open link", "Edit link", "Copy address", and "Remove link". A wiki link has no "Copy address".
- in a table, the menu for the cell
- on an image, the buttons of its bar
- at the end, the block with everything from the block menu

On a Mac, Control-click works too. The context menu key or `Shift+F10` opens it without a mouse. If you need the browser's menu, hold Shift while right-clicking.

- If the browser allows clipboard access, "Insert" pastes directly, and images are attached as if you used `Mod+V`. Otherwise `Mod+V` appears next to the entry, and clicking it reminds you of the shortcut. That way the browser doesn't ask in its own window.
- Only the browser's menu shows spell-check suggestions. So hold Shift and right-click the word with the red underline.
- In a cell or on an image, the entries for the block appear as a collapsible group at the end. Delete then appears only once, for the image or for the table.
- If you right-click outside the selection, MarkdownCraft moves the cursor there. Inside the selection, the selection stays.
- In fields like the source of a code block, you get the browser's menu.
- On a touch screen, a long press on text opens the device's menu for selecting. MarkdownCraft's menu appears where there's nothing to select, see [[Tablet and phone#long-press|Long press]].

## Format and Insert in Commands

<!-- deckt: befehl:format.zeichen.fett, befehl:format.zeichen.kursiv, befehl:format.zeichen.unterstrichen, befehl:format.zeichen.durchgestrichen, befehl:format.zeichen.code, befehl:format.zeichen.hochgestellt, befehl:format.zeichen.tiefgestellt, befehl:format.link, befehl:format.entfernen, befehl:format.block.text, befehl:format.block.ueberschrift1, befehl:format.block.ueberschrift2, befehl:format.block.ueberschrift3, befehl:format.block.aufzaehlung, befehl:format.block.nummeriert, befehl:format.block.aufgaben, befehl:format.block.zitat, befehl:format.block.code, befehl:format.block.hinweisbox, befehl:format.block.aufklapper, befehl:format.ausrichtung.left, befehl:format.ausrichtung.center, befehl:format.ausrichtung.right, befehl:format.ausrichtung.justify -->

<!-- ausgabe: pro -->
You'll find everything for formatting and inserting in the commands (`Mod+Shift+P`) and in the app's menu under Edit. Both act where the cursor is in the text.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You'll find everything for formatting and inserting in the Commands (`Mod+Shift+P`) as well. They apply where the cursor is in the text.
<!-- /ausgabe -->

- The formats have the same names as in the menu over selected text, such as "Bold", "Superscript", "Link", and "Clear formatting".
- You turn blocks with "Block: Heading 1", "Block: Quote", and so on. "Alignment: Center" aligns a paragraph.
- With "Insert" and the name, you insert what's in the slash menu, such as "Insert: Table" or "Insert: Image". Text, headings, and lists are under "Block".
<!-- ausgabe: pro -->
- In the app's menu they're under "Format" and "Insert", with blocks and alignment as their own submenus. A check mark shows which format and which block is set at that spot.
<!-- /ausgabe -->
- The commands work only while editing and only as long as the cursor is in the text. If you're typing in the title or another field, they don't change the text. The shortcuts for them are listed under [[Keyboard shortcuts#in-the-text-format|In text: Format]].

## Undo and redo

With `Mod+Z` you undo the last step; with `Mod+Shift+Z` or `Mod+Y` you bring it back. The toolbar and the bar above the on-screen keyboard each have their own buttons for this.
