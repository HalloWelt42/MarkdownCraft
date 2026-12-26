---
title: Comments
icon: 💬
reihenfolge: 9
kapitel: schreiben
---
A comment lets you note something about a spot in the text without changing the text. Others reply, and when everything is settled, you mark the thread as done.

## Write a comment
<!-- deckt: befehl:bearbeiten.kommentar -->

Select the spot you mean. Then tap the speech bubble in the menu above the selection, choose "Comment" in the context menu, or press `Mod+Alt+M`.

The comments column opens on the right. The selected spot appears at the top, with a field for your text below it. "Save" or `Mod+Enter` adds the comment, and Esc discards it. The spot in the text is then highlighted with a light color.

<!-- ausgabe: pro -->
Addresses like `https://...`, wiki links like `[[Page#Section]]`, and card IDs from the pinboard like `TRI-4` become links in the comment. A click opens the target. IDs are only links if the pinboard connection is set up (Settings, Connections).
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Addresses like `https://...` and wiki links like `[[Page#Section]]` turn into links in comments. A click opens the target.
<!-- /ausgabe -->

## Blocks and the whole page

You comment on a diagram, a formula, an image or another block as a whole. Tap the handle to the left of the block and choose "Comment" in the menu. When the block is selected, `Mod+Alt+M` works too. A commented block is lightly highlighted, and a badge at its top right shows the number of its threads. Tapping the badge shows the thread in the column.

In the column, the comment says which block it means, for example "Diagram" with the start of its content. Commenting works on diagrams, SVG, code, formulas, tables, callouts, images, audio, video, PDF, drawings, handwriting and embeds. If you choose "Comment" on the handle of a paragraph, MarkdownCraft takes its whole text as the spot.

You write a note on the whole page with "Page" at the top of the column or with "Comment on page" in the page menu with the three dots. These threads sit at the very top of the column, with "Whole page" and the title. They also work in the Read and Source views.

## View comments
<!-- deckt: befehl:ansicht.kommentare -->

The speech bubble at the top of the page header opens and closes the column. The number on it tells you how many threads are still open.

- Click a highlighted spot in the text to see its comment in the column.
- Click a comment in the column and the text jumps to its spot.
- Threads are listed in the order of their spots in the text, threads on the whole page come first.
- On a wide screen the column sits next to the text. If there isn't enough room, it covers the text, and on the phone it appears at the bottom as a bar.
- Whether the column opens next to the text right away, you set in Settings under Appearance.

## Reply and mark done

When you pick a thread, the "Reply" field appears below the last comment. Your answer then belongs to the same thread.

The check mark on the first comment marks the thread as done. The column hides done threads, and their spot is no longer highlighted in the text. At the top of the column, the button with the number of done threads shows them again. You can also reopen a thread there, even if something is still open.

## Edit and delete

You find Edit and Delete in the menu with the three dots on every comment. An edited comment is marked "edited".

<!-- ausgabe: pro -->
Before you delete, MarkdownCraft shows you what will go, with page and file. If you delete the first comment in a thread, all the replies go too. The comment is deleted only after you confirm, and that means on all devices.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
MarkdownCraft shows you what will be deleted before you delete it, with page and file. If you delete the first comment in a thread, all the replies go too. The comment is only deleted once you confirm.
<!-- /ausgabe -->

## When the text changes

A comment stays where it is, even if you write something before it or move paragraphs around. To do that, MarkdownCraft remembers the marked text plus a short piece before and after it. If you change the marked text itself, MarkdownCraft finds the spot using that piece before and after.

If MarkdownCraft can no longer find the spot, say because you deleted the paragraph, the comment says "Passage no longer found". The comment stays until you delete it yourself. If you bring the text back, for example with Undo, the spot is back too.

MarkdownCraft recognizes a block by its content, even if you move it. If you change its content, MarkdownCraft finds it by its kind and its place among the blocks of that kind, say the second diagram on the page. If the block is gone, the comment says something like "Diagram no longer found", and the comment stays.

## Where comments live

Comments don't live in the page; the Markdown file stays exactly as you write it. MarkdownCraft puts a page's comments in a separate file in the workspace, under `.klartext/kommentare/` followed by the page path. So the page `Projects/Plan.md` goes with `.klartext/kommentare/Projects/Plan.md.json`.

- If you rename or move a page, its comments move with it. For a folder, that applies to all pages and files inside it.
- If you move a page to the Trash, its comments stay put. Bring the page back and they're there again, even if you've renamed its folder in the meantime.
- A copy of the page starts without comments.
- A new page starts without comments, even if a different page used to have that name. MarkdownCraft puts those comments in the Trash under `.klartext/papierkorb`.

<!-- ausgabe: pro -->
## Multiple devices and offline

The sync service syncs comments just like pages. If two devices write comments on the same page at the same time, both arrive. Every comment has its own ID, so none overwrites another.

Offline works the same way as with pages. You see the comments that were already there, and new ones are sent as soon as you're back online. If you rename a page while offline, its comments end up on the renamed page right away.

If someone on another device is writing a comment on a page you're renaming or moving, it still lands on the page, at its new location.

Every comment shows who wrote it. In the app that's your account from sign-in, in the browser it's the type of device. You can set your own name in Settings under Editor, in the "Name on comments" field.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
## Who wrote a comment

Every comment shows who wrote it. By default that's the type of device. You can set your own name under Settings in Editor, in the "Name on comments" field.
<!-- /ausgabe -->

## Where there are no comments

In the Read view you see all comments and can reply. In a draft that doesn't have a location yet, and in a file opened on its own, there are no comments, because MarkdownCraft has no room there for the file that holds the comments. A very large page that you only see in Source has none either.
