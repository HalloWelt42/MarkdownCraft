---
title: Tables
icon: 📊
reihenfolge: 4
kapitel: schreiben
---
Tables let you organize numbers, lists, and comparisons into rows and columns. Every table lives as a regular Markdown table in the file. Things Markdown can't do, such as merged cells or colors, are remembered by MarkdownCraft in an invisible note right below the table. Other programs show a perfectly ordinary table.

## Create a table
<!-- deckt: slash:tabelle, format:Tabelle -->

1. Type `/Table` or pick "Table" from "Insert" in the toolbar.
2. Hover over the grid to pick the size you want. Above the grid, the size shows as rows x columns, for example `3 x 4`.
3. Click or tap the box.

At first, three rows and three columns are selected, and the first row is the header row. With the keyboard you pick the size with the arrow keys, create the table with Enter, or cancel with Esc.

```beispiel
| Fruit | Color | Price |
| :--- | :---: | ---: |
| Apple | green | 0.50 |
| Banana | yellow | 0.30 |
| Cherry | red | 3.20 |
```

- Below the grid, "Header row" toggles the header row off.
- Merged cells, cell colors, a header column, or a table without a header row aren't possible in Markdown. Those settings go into the note `<!-- kt:tabelle ... -->` below the table. You don't need to worry about it.

## What fits in a cell

A cell holds text, just like in a Markdown table: with formatting like bold or italic, with links, inline formulas, inline images, emoji, dates, and status. Press Enter to start a new line inside the cell.

An image in a cell is first as tall as the text. Click it and pick 25 %, 50 %, 75 %, or 100 % of the cell under "Size" in the bar, or drag the handle. The width is stored as `width=50` in the image title, and the table row stays one row. "Text size" removes the width again.

Lists, headings, code, callouts, or a table inside a table don't exist in cells. That's why the "/" menu inside a cell only shows what fits in text. If you paste a list into a cell, it becomes text with line breaks.

```beispiel
| Dish | Ingredients | Price |
| --- | --- | ---: |
| Soup | Carrots<br>Ginger | 4.50 |
| Salad | **fresh** from the market | 6.00 |
```

## Handles on rows, columns, and cells

When you hover over a cell with the mouse while editing, you see two handles: one above the column and one to the left of the row, each with a Trash icon next to it. The cell the cursor is in also has a small arrow in the corner. Each handle and the arrow open their own menu.

Without a mouse - that is, with the keyboard or your finger - the handles appear on the cell the cursor is in. With a finger, the arrow in the corner is missing. There, press and hold the cell to open its menu.

<!-- bild: tabelle-griffe | Table with column handle and row handle, and the open column menu next to it -->

The menus contain:

- on the column: header column (only for the first column), alignment, color, insert column left or right, move left, move right, sort A-Z, sort Z-A, clear, delete column, and delete table
- on the row: header row (only for the first row), color, insert row above or below, move up, move down, clear, delete row, and delete table
- on the cell: merge cells, split cell, color, clear, and delete table

While you're typing, MarkdownCraft hides the arrow in the corner so it doesn't cover anything in narrow cells. As soon as you move the mouse or the cursor, it's back. For how the handles work with a finger, see [[Tablet and phone#tables-with-your-finger|Tables with a finger]].

## Append rows and columns

While editing, a thin bar with a plus sign appears below and to the right of the table. Click the bar below the table and a row is added at the bottom. Click the bar to the right and a column is added on the right. The cursor then lands in the new cell.

```beispiel
| Task | Who |
| --- | --- |
| Groceries | Anna |
| Cooking | Ben |
```

- New rows inherit the alignment of their column, and the table stays a Markdown table.
- For a new column, the new cell in the header row also becomes a header cell.
- If a wide table scrolls horizontally, you only see the bar on the right once the end of the table is visible.

## Resize by dragging

At the bottom-right corner you can resize the table in one go. Drag outward to add rows and columns. Drag inward and the empty rows and columns at the end disappear. While you drag, a small readout shows the new size as rows x columns. Press Esc to cancel.

```beispiel
| Monday | Tuesday | Wednesday |
| --- | --- | --- |
| PE |  |  |
|  |  |  |
```

- Rows and columns with content, with color, or with a linked cell always stay. You can't drag any further inward.
- `Mod+Z` undoes the entire drag in one step.

## Insert and move rows and columns

You can insert new rows and columns exactly where you need them, and move existing ones.

On the row handle you'll find "Insert row above", "Insert row below", "Move up", "Move down", and "Delete row". On the column handle you'll find "Insert column left", "Insert column right", "Left", "Right", and "Delete column".

```beispiel
| Step | Who |
| --- | --- |
| Plan | Anna |
| Build | Ben |
| Check | Anna |
```

- "Clear" only deletes the content of the row or column; the cells stay.
- The header row always stays at the top and the header column always on the left. You can't move anything there.

## Move by dragging

You can also drag rows and columns by the handle to a different spot. A faint copy follows the pointer, and a line shows where the row or column will land. At the edge, the table and page scroll along.

Drag the row or column handle to the new spot and release it at the line. With a finger, hold the handle briefly and then drag. Press Esc to cancel.

```beispiel
| Rank | City |
| --- | --- |
| 1 | Bremen |
| 2 | Hamburg |
| 3 | Kiel |
```

- If you click or tap without dragging, the menu opens as usual.
- Where a row can't go, for example above the header row, no line appears. The header row and the first column stay where they are.
- With merged cells, only moves that don't tear the merge apart are possible.

## Quick delete

The Trash icon next to the handle of the row or column deletes the row or column right away, without opening the menu. When you hover over the Trash icon with the mouse, it highlights in red what will be removed. Press `Mod+Z` to bring the row or column back.

```beispiel
| Shopping | Quantity |
| --- | --- |
| Milk | 1 |
| Bread | 2 |
| Apples | 6 |
```

- For the header row, MarkdownCraft asks first. The row below then becomes the header row, so the table stays a Markdown table. The same applies to the first column, using the column to its right.
- You can't delete the last row or the last column. The Trash and "Delete row" or "Delete column" are missing there. To delete the whole table, use "Delete table" in the menu.

## Header row and header column

Header cells are bold and shaded. Usually the first row is the header row, but the first column can be a header column too.

On the handle of the first row, you toggle the header row on and off with "Header row". On the handle of the first column, the same works with "Header column".

```beispiel
|      | Monday | Tuesday |
| ---- | ------ | ------- |
| Morn | Gym    | Free    |
| Eve  | Movie  | Reading |

<!-- kt:tabelle {"kopfspalte":true} -->
```

## Alignment in columns

Each column can be left-aligned, centered, or right-aligned. Numbers read best right-aligned. On the column handle, pick Left, Center, or Right under "Alignment".

```beispiel
| Left | Center | Right |
| :--- | :---: | ---: |
| a | b | 1.00 |
| aa | bb | 10.00 |
```

In the file, the alignment is stored in the separator line below the header: `:---` for left, `:---:` for center, and `---:` for right.

## Cell color

You can color individual cells, whole rows, or whole columns. There's gray, brown, orange, yellow, green, blue, purple, pink, and red.

On the handle of the row or column, or on the arrow in the corner of the cell, pick the "Color" entry. With your finger, press and hold on the cell and then pick "Color". Use "None" to remove the color again.

```beispiel
| Task     | Status |
| -------- | ------ |
| Proposal | done   |
| Invoice  | open   |

<!-- kt:tabelle {"farben":[[],[null,"gruen"],[null,"gelb"]]} -->
```

If you select several cells, you color all selected cells at once using the arrow in the corner.

## Merge and split cells

You can merge several cells into one large cell, for example for a heading spanning two columns. "Split cell" turns them back into individual cells.

1. Select the cells. With a mouse, drag across the cells while holding the button down. With a finger, use "Select cells", see [[#select-cells-with-a-finger|Select cells with a finger]].
2. Choose "Merge cells" at the arrow in the corner.

The text of all selected cells ends up in the merged cell, each on its own line. In the file, the merged cell sits at its first position; the other positions stay empty.

To split a merged cell again, choose "Split cell" at the arrow in the corner inside it.

```beispiel
| Weekend |         |
| ------- | ------- |
| Sat     | Sun     |

<!-- kt:tabelle {"verbunden":[[0,0,1,2]]} -->
```

As long as the table has merged cells, you can't sort it.

## Select cells with a finger

With a finger you can't drag across cells. That's what "Select cells" in the cell menu is for.

1. Hold your finger on a cell until the menu opens.
2. Tap "Select cells".
3. Tap the cell in the opposite corner. The selection then becomes a rectangle up to that point.

A bar appears at the bottom showing the number of selected cells and the buttons Merge cells, Color, Align, and Clear. "Done" ends the selection; the cursor then sits in the first cell.

- Markdown only knows alignment for whole columns. "Align" therefore applies to all columns of the selection.
- While you're selecting, the on-screen keyboard stays closed, and tapping doesn't place a cursor.
- Even while selecting, you can open the cell menu with a long press. It then applies to all selected cells.

## Sort

You can sort rows by a column, alphabetically or by numbers. The header row stays at the top.

When editing, you choose "Sort A-Z" or "Sort Z-A" at the column's handle. When reading, you just click the column's header cell.

```beispiel
| City | Population |
| --- | ---: |
| Hamburg | 1900000 |
| Bremen | 570000 |
| Munich | 1500000 |
```

- When editing, sorting changes the order in the file.
- When reading, a click only sorts the display. The first click sorts ascending, the second descending, the third shows the order from the file again.
- Numbers are sorted by their size; empty cells always come last.
- Sorting doesn't work with merged cells. When reading, the table also needs a header row, otherwise there's nothing to click.

## Sticky header

In long tables, the header row stays at the top while you scroll. That way you always know which column is which. This happens automatically as soon as the first row is a header row and the table extends beyond the top edge.

## Tab through the cells

With Tab you jump to the next cell, with `Shift+Tab` to the previous one. The handles move along too. In the last cell, Tab creates a new row.

## Select everything in the cell

In a cell, `Mod+A` first selects only the cell's content. If you press it again, you select the whole page.

```beispiel
| Quote | Source |
| --- | --- |
| Order is half of life | Proverb |
```

In an empty cell there's nothing to select. There, `Mod+A` selects the whole page right away.

## Column width

Drag the line between two columns with your mouse to make the column wider or narrower. The width only affects the display and isn't saved in the file.
