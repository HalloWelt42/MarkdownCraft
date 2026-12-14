---
title: Notebooks
icon: 📓
reihenfolge: 2
kapitel: handschrift
---
A notebook has pages in a fixed format, like a paper notebook: A5, A4, or square. You flip from page to page, insert pages, and reorder them.

## Create a notebook
<!-- deckt: -->

1. Open the Handwriting workspace, see [[Sheets and stacks#open-the-handwriting-workspace|Open the Handwriting workspace]].
2. Tap the arrow next to "New" and then tap "Notebook".
3. Give the notebook a name and choose the format A5, A4, or square, portrait or landscape, and the paper.
4. Tap "Create".

After that you're right on the first page. In the overview you see the notebook with its cover and the number of pages. Tap it and you'll go to the first page.

<!-- ausgabe: pro -->
You can also create a notebook in Cloud and NAS while offline. MarkdownCraft queues it up, see [[Offline#queued-changes|Queued changes]].
<!-- /ausgabe -->

## Write on a page
<!-- deckt: -->

You write on a page just like on any handwritten note, see [[Handwriting#write-with-the-stylus|Writing with the stylus]]. The text is as large as on a loose sheet. On a small tablet, A5 in portrait fits the width exactly.

- If the page is wider than the screen, say A4 on a small tablet, you see it at full width when you open it. Pinch with two fingers to zoom in.
- You change the paper for each page individually, at the top with "Paper". New pages get the paper you chose when creating the notebook.

## Flip through pages
<!-- deckt: -->

You flip pages just like on any sheet - with the arrows at the bottom, with a finger, or with `Page Down` and `Page Up`, see [[Handwriting#turning-pages|Flipping pages]]. In a notebook, every page is its own file. Tap "+" on the last page to add a new one, and reorder them in the page overview.

## Organize pages
<!-- deckt: -->

Use the arrow on the left in the toolbar to get to the page overview. There you drag pages into a different order. Behind the last page you'll find "Add page".

The menu of a page, opened with the three dots, contains these entries. The same ones appear in the menu of a tile in the page overview.

- "Insert page before" and "Insert page after" insert an empty page.
- "Move to front" and "Move back" shift the page by one position.
- "Move page to Trash" deletes the page. You see it once more first and confirm. The pages behind it then move up.

<!-- ausgabe: pro -->
This works offline too. MarkdownCraft notes it and sends it as soon as the connection is back.
<!-- /ausgabe -->

## Move a notebook to Trash
<!-- deckt: -->

Swipe the notebook aside in the overview of the Handwriting workspace. You'll first see all the pages and files that go into the Trash with it, and then confirm.

## Links to a page
<!-- deckt: -->

Here's how you write a link to a page in a notebook: `[[~handschrift/Meeting#Page 3]]`. Tap it and you land on that page. The number is the position in the notebook. If you rearrange pages, the link points to the page that ends up in that position.

## Notebook as a file
<!-- deckt: -->

In the workspace, a notebook is a folder in `Handschrift/`. Inside are `heft.json` with the format, paper, and order, plus one file for each page. For the exact details, see the file format description (docs/FORMAT.md, Handwriting section).
