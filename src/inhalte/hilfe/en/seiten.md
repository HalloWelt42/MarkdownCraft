---
title: Organize pages
icon: 🗂️
reihenfolge: 30
---
Every page is a Markdown file. Pages can have subpages, at any depth. Links in the page tree show you all pages at a glance, and you can arrange them there.

## Create a page
<!-- deckt: befehl:datei.neueSeite -->

<!-- ausgabe: pro -->
In the sidebar, click the plus next to "Pages" and choose "New page". The same menu also creates a handwritten note, a picture to paint, or a scan folder. You can also press `Mod+Alt+N`, or `Mod+N` in the app for the computer, or choose "New page" in the commands (`Mod+Shift+P`). In an empty workspace, the buttons "Create first page" and "First handwritten note" appear in the sidebar and in the center.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
In the sidebar, click the plus next to "Pages" and choose "New page". The same menu also creates a handwritten note, a picture to paint, or a scan folder. You can also press `Mod+Alt+N` or choose "New page" in the commands (`Mod+Shift+P`). In an empty workspace, the buttons "Create first page" and "First handwritten note" appear in the sidebar and in the middle.
<!-- /ausgabe -->

The new page sits at the top level of the page tree, and the cursor is already in the title. Just start typing. The title is also the file name: "Travel plan" becomes `Travel plan.md`.

Below the title of an empty page you can pick a template: Blank, Note, Tasks, or Meeting.

You can also create a page from a link to a page that doesn't exist yet - see [[Links and terms#missing-targets|Missing targets]].

## Subpages
<!-- deckt: slash:unterseiten, format:Unterseiten-Liste -->

Subpages let you organize your pages like chapters in a book. In the workspace folder, a page with subpages is stored as `Page.md`, and its subpages sit next to it in the folder `Page/`.

Here's how to add a subpage:

- In the page tree, click the plus on the page's line and choose "Add subpage". You add a handwritten note there the same way.
- Or open the line's menu (three dots, right-click, or long press with your finger) and choose "Add subpage". This entry is also in the page menu.
- Or click "Subpage" at the very bottom of the page.

The page above then expands, the new line is briefly highlighted, and the cursor is in the title.

- At the end of every page, its subpages appear in a line. If the page already shows its subpages in the text, only the "Subpage" button appears there.
- When you hover over a level in the page tree with the mouse, a thin line shows which page it belongs to.
- With `/Subpages` you insert a list of all subpages into the text. MarkdownCraft refreshes the list when you save, as soon as subpages are added or removed.

```beispiel
<!-- kt:unterseiten -->
- [[Organize pages]]
- [[Links and terms]]
<!-- /kt:unterseiten -->
```

## Dragging in the page tree
<!-- deckt: -->
<!-- bild: seitenbaum-ziehen | Page tree while dragging: the "Projects" row is highlighted and expanded, with the label Under "Projects" at the pointer -->

Drag a row in the page tree up or down to change the order or to place a page somewhere else. On tablet and phone, press and hold the row, then drag. The row's menu closes while you do this. Press Esc to cancel.

- If you release at the top or bottom edge of a row, the page lands before or after it. A line shows you the spot.
- If you release in the middle of a row, the page becomes a subpage. The row is then highlighted with a color.
- A small label at the pointer tells you what will happen, for example Under "Projects", Before "Notes", or After "Notes".
- If you pause briefly over a collapsed page, it expands.

You can't drag a page into itself; the label then reads "Not inside itself". If links with a path point to the page, MarkdownCraft asks first and lists them for you.

If a page slips into the wrong place, tap "Undo" in the message that follows. The page then goes back exactly where it was, under the same page and in the same spot in the list.

## Drag a page into the text as a link
<!-- deckt: -->

Drag a row from the page tree into the text, and a link to the page appears there, for example `[[Plan]]`. On tablet and phone, press and hold the row, then drag out of the sidebar. If the sidebar is over the text, it moves out of the way.

- A line in the text shows you the spot, and the label at the pointer reads "Link to" with the title.
- If the title exists more than once, the link includes the path, for example `[[Projects/Alpha]]`.
- A note from handwriting becomes a link like `[[~handschrift/Sketch]]`. A notebook gets a link to the whole notebook.
- Press Esc to cancel.

## Move to
<!-- deckt: -->
<!-- bild: verschieben-dialog | "Move" dialog with search, tree, "Top level", and a preview of what comes along -->

If you'd rather not drag:

1. In the row's menu or in the side menu (three dots at the top right), choose "Move to ...".
2. Pick the target in the tree. There's a search field above the tree, and at the very top is the target "Top level".
3. Check the preview for what comes along: subpages, attachments, and the links in other pages that MarkdownCraft updates.
4. Click "Move".

## Page tree with the keyboard
<!-- deckt: -->

Everything in the page tree works without a mouse too. Click a line once, then these keys apply:

| Key | What happens |
|---|---|
| Up arrow, Down arrow | to the line above or below |
| Home, End | to the first or last line |
| Right arrow | expand, or go to the first subpage |
| Left arrow | collapse, or go to the page above |
| Enter | open page |
| `F2` | rename |
| Delete | move to Trash |
| Alt+Up arrow, Alt+Down arrow | move the page up or down in the list |
| Tab | becomes the subpage of the page above |
| `Shift+Tab` | moves one level up |
| `*` | expands all pages on the same level |

If you type the first letters of a title, you jump to that page.

## Rename
<!-- deckt: befehl:datei.umbenennen -->

Click the title at the top of the page and type a new one. You can also press `F2` or choose "Rename" in the line's menu in the page tree. MarkdownCraft renames the file and its subfolder.

Enter accepts the new title and takes you straight into the text; Esc brings back the old one. If the name already exists, MarkdownCraft tells you and keeps your draft in the title field. You then stay on the page and in your view until you type a different name or bring back the old one, with Esc or with "Discard" in the message. Saving still secures the page's text. If the page no longer exists by then, because it was moved or deleted somewhere else, MarkdownCraft discards the new title and tells you. If you move the page to the Trash, a new title is dropped.

<!-- ausgabe: pro -->
If you reload the page or the browser discards it in the background before a new title is accepted, it appears in the field again afterward. With Enter you accept it, with Esc you discard it. The same applies to a keyword in the input, to the values of the properties, and to a property you are just creating. Whatever is open in the text at the time, such as a formula, the text of a chart, or a block with Markdown, is still open afterward, with everything you typed. If someone has changed the title or value somewhere else in the meantime, for example on another device, MarkdownCraft drops your old entry so it doesn't overwrite anything newer. If you close the workspace, MarkdownCraft no longer remembers any of it.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
If you reload the page or the browser discards it in the background before a new title has been applied, it will be back in the field afterwards. Press Enter to apply it, Esc to discard it. The same goes for a keyword in the input, for the values of the properties, and for a property you are just creating. Whatever is open in the text right now, such as a formula, the text of a diagram, or a block with Markdown, will still be open afterwards, with everything you typed. If someone has changed the title or value somewhere else in the meantime, for example in another window, MarkdownCraft drops your old entry so it does not overwrite anything newer. When you close the workspace, MarkdownCraft no longer remembers any of it.
<!-- /ausgabe -->

Links don't break in the process. MarkdownCraft adjusts links with a path and shows you beforehand which ones they are. If links point to the page via the old title, MarkdownCraft creates a redirect from the old to the new title. The message afterward offers you "Rewrite links" and shows every occurrence beforehand.

```beispiel
If you rename the page "Tables" to "Tables and grids", the link [[Tables]] still leads to the new title.
```

More about this is under [[Links and terms#redirects|Redirects]].

## Duplicate
<!-- deckt: befehl:datei.kopie -->

Choose "Duplicate" in the row menu or "Make a copy" in the page menu. The "Make a copy" command is also available in Commands. A copy of the page is then created right next to it, along with all its subpages. `Travel plan.md` becomes `Travel plan copy.md`. If that name already exists, MarkdownCraft appends a number.

## Trash
<!-- deckt: befehl:datei.papierkorb -->
<!-- bild: papierkorb-rueckfrage | Confirmation "Move to Trash?" with subpages, files, and links that will point nowhere -->

When you no longer need a page, you can move it to the Trash. Nothing is deleted permanently - you can restore the files.

Choose "Move to Trash" in the row menu or the page menu. You can also press Delete in the page tree or choose "Move page to Trash" in Commands.

<!-- ausgabe: pro -->
MarkdownCraft always asks for confirmation and shows you what will happen beforehand: how many subpages will go along, for example "3 subpages will be moved to the Trash.", all affected files, and all links that will point nowhere afterward. Depending on your storage, the files go into its Trash or into the `.klartext/papierkorb` folder of the workspace. The confirmation tells you where. In the app for the computer, it's the system's Trash.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
MarkdownCraft always asks first and shows you what will happen: how many subpages go along, for example "3 subpages will go into the Trash.", all the files affected, and all the links that will lead nowhere afterward. Depending on the storage, the files end up in its Trash or in the workspace's `.klartext/papierkorb` folder. The prompt tells you where.
<!-- /ausgabe -->

## Favorites
<!-- deckt: befehl:datei.favorit -->

You can add pages you need often to your favorites. They then appear in the sidebar above the page tree.

Choose "Add to favorites" in the row menu or the page menu. In Commands, the entry is called "Toggle favorite". Use "Remove from favorites" to take the page out again.

## Tags
<!-- deckt: -->

Tags let you group pages independently of the page tree, for example everything related to a project.

Click "Add tag" or the plus sign below the title, type the name, and press Enter or comma. Click the cross on the tag to remove it again. Press Backspace in the empty field to remove the last tag.

As you type, MarkdownCraft suggests tags that already exist in the workspace, along with their count. In the file, they appear as `tags` in the front matter:

```yaml
---
tags: [travel, planning]
---
```

## Properties
<!-- deckt: -->

Below the title and the tags come the properties of the page, such as a status, a date, or the ingredients of a recipe. Every property has a name and a value.

- Click "Add property", type a name, pick the type, and enter the value. Enter adds it, Esc cancels. If you switch pages or views first, MarkdownCraft adds it while switching. If something is still missing, it tells you what below, and you stay where you are.
- To change a value, click on it. Enter accepts, Esc undoes your input, Tab accepts and moves to the next field.
- If a value doesn't fit the type, say letters in a number, it stays in the field. You stay on the page and in your view until you correct it or undo it, with Esc or with "Discard" in the message.
- Yes or No you toggle with a click. You add list entries with the plus and remove them with the cross.
- The cross at the end of the line removes the property.
- Undo reverts a change to a property just like a change in the text.

The types are text, number, yes/no, date, list, and link. A number may contain a comma; a link without `https://` gets one added. Title, icon, and tags you set further up - they don't appear again in the card. In the Read view you only see the properties.

Some values the card only shows, such as a property with its own fields below or text spanning several lines. You change those in the source; "Open in source" takes you there. If the front matter isn't valid YAML, the card names the line with the error and leaves the file as it is.

In the file, the properties live in the front matter. MarkdownCraft only changes the line of the property you edited; everything else stays character for character, including comments and quotes. New properties go at the end:

```yaml
---
tags: [baking]
status: tested  # after the second try
servings: 8
vegetarian: true
baked: 2026-11-28
ingredients: [apples, flour, sugar]
source: https://beispiel.de/apfelkuchen
---
```

## Page icon
<!-- deckt: -->

You can put an emoji in front of a page title. It then also shows up in the page tree, in the path at the top, and in the list of subpages.

- Hover over the title and click the smiley "Icon" to the left of it. With a finger it's always there.
- Pick an emoji or use one you've used recently.
- To change it, tap the icon in front of the title; that's also where you'll find "Remove".
- In the page tree, use the row's menu, "Change icon". This way handwritten notes and notebooks get an icon too.

In Read view you only see the icon. It's saved in the file - on a text page as `icon` in the front matter.

## Path in the page header
<!-- deckt: -->

The path at the top shows where the page sits, with all the pages above it up to the open page. Click a part and that page opens.

- With more than three levels, the middle ones are hidden behind three dots.
- In a narrow header, such as on the phone, only the open page is shown and all the others are behind the three dots. If it gets even narrower, the three dots disappear too.
- The open page is also highlighted in the page tree, and all the pages above it are expanded.
