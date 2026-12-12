---
title: Comments
icon: 💬
reihenfolge: 9
kapitel: schreiben
---
A comment lets you note something at a spot in the text without changing the text itself. Others reply to it, and once everything is settled, you mark the thread as done.

## Write a comment
<!-- deckt: befehl:bearbeiten.kommentar -->

Select the spot you mean. Then tap the speech bubble in the menu above the selection, choose "Comment" in the context menu, or press `Mod+Alt+M`.

The comments column opens on the right. At the top you see the selected spot, and below it a field for your text. "Save" or `Mod+Enter` posts the comment; Esc discards it. The spot in the text is then highlighted with a light color.

## View comments
<!-- deckt: befehl:ansicht.kommentare -->

The speech bubble in the page header opens and closes the column. The number on it tells you how many threads are still open.

- Click a highlighted spot in the text to see its comment in the column.
- Click a comment in the column and the text jumps to that spot.
- Threads are listed in the order of their spots in the text.
- On a wide screen the column sits next to the text. If there isn't enough room, it overlays the text, and on the phone it appears as a bar at the bottom.
- Whether the column opens next to the text right away, you set under Settings in Appearance.

## Reply and mark as done

When you pick a thread, the "Reply" field appears below the last comment. Your answer then attaches to the same thread.

The checkmark on the first comment marks the thread as done. The column hides finished threads, and their spots are no longer highlighted in the text. At the top of the column, the button with the number of finished threads shows them again. You can reopen a thread there too, if something is still open.

## Edit and delete

Edit and delete are in the menu with the three dots on each comment. An edited comment shows the note "edited".

Before deleting, MarkdownCraft shows you what will go, with page and file. If you delete the first comment in a thread, all the replies go too. Only when you confirm is the comment deleted, and on all devices.

## When the text changes

A comment stays where it is, even if you write something in front of it or move paragraphs around. To do that, MarkdownCraft remembers the marked text and a short piece before and after it. If you change the marked text itself, MarkdownCraft finds the passage using that piece before and after.

If MarkdownCraft can no longer find the passage, for example because you deleted the paragraph, the comment shows "Passage no longer found". The comment stays until you delete it yourself. If you bring the text back, for example with Undo, the passage is there again too.

## Where comments live

Comments don't live in the page; the Markdown file stays exactly as you write it. MarkdownCraft stores the comments for a page in a separate file in the workspace, under `.klartext/kommentare/` with the page's path. So the page `Projects/Plan.md` goes with `.klartext/kommentare/Projects/Plan.md.json`.

- If you rename or move a page, its comments move along. For a folder, that applies to all pages and files inside it.
- If you move a page to the Trash, its comments stay put. If you restore the page, they're there again, even if you've renamed its folder in the meantime.
- A copy of a page starts without comments.
- A new page starts without comments, even if a different page had that name before. MarkdownCraft puts that page's comments in the Trash under `.klartext/papierkorb`.

## Multiple devices and offline

<!-- ausgabe: pro -->
The sync service syncs comments just like pages. If two devices write comments about the same page at the same time, both arrive. Every comment has its own ID, so none overwrites another.
<!-- /ausgabe -->

Offline works the same as with pages. You see the comments that were already there, and new ones are sent as soon as you're online again. If you rename a page while offline, its comments stay with the renamed page.

If someone on another device is writing a comment about a page you're renaming or moving right now, it still lands on the page, at its new location.

Every comment shows who wrote it. In the app that's your account from the sign-in, in the browser it's the type of device. You can add your own name under Settings in Editor, in the "Name on comments" field.

## Where there are no comments

In the Read view you can see all comments and reply to them. In a draft that doesn't have a location yet, and in a file opened on its own, there are no comments, because MarkdownCraft has no room there for the file that holds the comments. A very large page that you only see in Source has none either.
