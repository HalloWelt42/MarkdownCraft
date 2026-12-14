---
title: Tablet and phone
icon: 📱
reihenfolge: 80
---
MarkdownCraft runs on the tablet, portrait and landscape, and on the phone. Everything works with your finger, you don't need a mouse. How to write with the stylus is covered in [[Handwriting]].
<!-- ausgabe: pro -->
Writing with the stylus instead of the keyboard is covered in [[Stylus instead of keyboard]].
How to work away from home without your home network is described under [[Offline]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
How to work offline is described under [[Offline]].
<!-- /ausgabe -->

## On the home screen

<!-- deckt: -->

If you put MarkdownCraft on the home screen, it launches like an app, without an address bar and with the whole screen for text.

1. Open MarkdownCraft in the browser.
2. Tap the share icon.
3. Choose "Add to Home Screen".

<!-- bild: home-bildschirm | The browser's share menu with the Add to Home Screen entry -->

- At the top, MarkdownCraft leaves enough room for the device's status bar, and on the sides it keeps the screen edges clear.
- Print only works in the browser, not in the app from the home screen. There, use [[Export and print#export-pdf|Export PDF]], then "Share or save" and, in the share menu, "Print".
- The app on the home screen and the browser have separate storage, see [[Offline#app-and-browser|App and browser]].

## Long press

<!-- deckt: -->

Where you would right-click with a mouse, you hold your finger still for a moment, about half a second. If you move your finger first, you scroll as usual.

<!-- bild: telefon-langes-druecken | The page tree on the phone with the menu of a row open after a long press -->

- On a **row in the page tree**, its menu opens, with things like add subpage, rename, move to, add to favorites, and move to trash. If you keep dragging afterward, you move the page to another spot in the tree. If you drag it out of the sidebar into the text, a link to it is created there.
- On the **handle on a block**, the block menu opens. If you keep dragging afterward, you move the block. A line shows where it lands. At the top or bottom edge, the page scrolls as long as your finger stays there.
- On the **edge left next to a block**, the handle appears on that block, and MarkdownCraft's menu opens with everything from the block menu. The block is briefly highlighted. If you keep dragging afterward, you move the block to that height, say to a list item.
- On an **image, chart, formula block, or a divider**, the same thing happens as on the edge. For images, videos, and PDFs, the menu also includes the buttons from their toolbar.
- On a **formula, a status, or an image in the text**, MarkdownCraft's menu opens. If you keep dragging afterward, you move it to another spot in the text.
- On a **table cell**, the cell's menu opens while editing. The cell is briefly highlighted.
- On **text**, the device's menu appears with select, copy, and paste. MarkdownCraft's menu only appears where there is nothing to select.

## Handle on a block

<!-- deckt: -->

You can't hover over things with your finger the way you do with a mouse. On a tablet, the plus sign and the handle therefore sit on the block where the cursor is. Tap into a paragraph and you'll see both to its left. The plus inserts something below. Tap or long-press the handle to open the block menu.

On the phone there's no room to the left of the text. There, the handle only appears when you hold your finger on the edge to the left of a block. It then sits at the top left of the block, or, for a table, in the free strip above it, and the block menu opens right away. For a heading with an arrow, only the menu appears, and below the heading, because the handle would sit on its text. On the phone you insert something with `/` in the text or with "Insert" in the bar above the keyboard.

<!-- bild: tablet-blockgriff | Paragraph on the tablet with plus sign and handle to the left and the block menu open -->

With your finger, you move a block via the block menu using "Move up" and "Move down".

## Tables with your finger

<!-- deckt: -->

When you tap a cell, you only place the cursor. After that, the handles, the Trash, and the bars with the plus sign appear on that cell. Everything is large enough to tap and doesn't cover the text above the table. While editing, MarkdownCraft leaves a strip free above every table, holding the column handle and the Trash.

- If you **long-press a cell**, its menu opens with Select cells, Merge cells, Split cell, Color, Clear, and Delete table.
- After **Select cells**, the selection grows with each tap on a cell, see [[Tables#select-cells-with-a-finger|Select cells with your finger]].
- When you **tap a handle**, the menu for that row or column opens.
- When you **press and hold a handle and drag**, you move the row or column.
- If you **drag the bottom-right corner**, you change the size of the table.

The strip above the table always has the same height while editing, even if the cursor isn't in the table. That way nothing jumps when you tap into the table or back out of it. When reading, there's no strip.

## On-screen keyboard

<!-- deckt: befehl:bearbeiten.tastaturWeg -->

When you tap into the text, the title, or the source, the on-screen keyboard appears. To leave enough room, the header, toolbar, and status bar disappear. A narrow bar appears right above the keyboard, and the cursor always stays visible. Menus like the one after `/` or the one for selected text stay in the visible part above the keyboard.

- The **bar above the keyboard** starts with "Insert", then Undo, Redo, Turn into, Formats, Color, Alignment, More, Lists, and Link. You can scroll it sideways.
- The button at the far right of the bar **toggles the keyboard off**. The cursor stays where it was, and the header and bars come back. In Commands this is called "Hide keyboard".
- Every field gets the **matching keyboard**: search fields get the search key, fields for addresses get the keyboard for addresses. For names and code, the keyboard doesn't correct anything, and text starts lowercase.
- Windows with a list, such as Move, Keyboard shortcuts, or Collapse terms, don't open the keyboard on their own. Tap into the search field if you want to search.
- If you tap menus, handles, or switches, no keyboard appears. It only shows up when you tap into the text.

With your finger, the menu for selected text appears below the selection, so the device's menu has room at the top. Input fields have at least 16 px font. That's why the browser doesn't zoom in on its own when you tap. With a connected keyboard there's no bar above the keyboard, and the same [[Keyboard shortcuts]] apply as on the computer.

## Tall and wide

<!-- deckt: -->

MarkdownCraft adapts to the width of the screen so the text always has enough room.

- On the **phone**, the sidebar and outline overlay the text. The header is narrow, and Edit, Read, and Source live in the side menu with the three dots.
- On the **tablet in portrait**, the sidebar and outline overlay the text, and the views in the header appear as icons only.
- On the **tablet in landscape**, the sidebar sits fixed next to the text, and the outline overlays it. If you hide the sidebar, the outline also sits fixed beside it.

You show the sidebar with the icon at the top left, the outline with the icon at the top right.

<!-- bild: tablet-quer-hoch | Tablet in landscape with a fixed sidebar and tablet in portrait with an overlaying sidebar, side by side -->

- When the sidebar overlays the text, tap the dimmed area next to it to close it again.
- With a larger font, the bars overlay the text sooner.

## Tapping and zooming

<!-- deckt: -->

Every button is at least 44 px with a finger. Pinch-to-zoom with two fingers always works.

- In the "Spacious" density, the small tools stay visible with a finger at all times.
- On the tablet, the font is larger by default than on the computer, 20 instead of 17 px.
- If you want to read even larger, set a bigger font under "Appearance". The entire interface grows along with it, including the help. In the help, you reach "Appearance" via the palette icon in the top right.
