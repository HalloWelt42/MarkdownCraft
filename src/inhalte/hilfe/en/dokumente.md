---
title: Single documents
icon: 📄
reihenfolge: 2
kapitel: arbeitsbereiche
---
MarkdownCraft also opens a single file, without a workspace around it. There you edit Markdown with all the tools, and plain text just as it is.

## Open a document

<!-- deckt: -->

You can open a single `.md`, `.markdown`, or `.txt` file, including a handwritten note with the extension `.handschrift.svg`. In that case there is no sidebar and no page tree, just the file and a slim header above it.

1. Go to the start page.
<!-- ausgabe: pro -->
2. Under "This browser", tap "Open" next to "Open file". In the app for the computer, the storage is called "This computer".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
2. Under "This browser", click "Open" and then "Open file".
<!-- /ausgabe -->
3. Pick the file.

You can also type `>` in Quick search and choose the "Open file" command, tap the name of the workspace at the top of the sidebar and choose "Open file ...", or simply drag the file onto MarkdownCraft, see [[#drag-in|Drag and drop]].

- The file stays where it is. MarkdownCraft saves into exactly that file, and only when you change something.
- If the browser can't open real files, you edit a copy in the browser, see [[#documents-in-the-browser|Documents in the browser]].
<!-- ausgabe: pro -->
- Individual documents then appear on the start page in the list under "This browser" or "This computer" with "File" behind them, documents in the browser with "Browser".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Single documents then appear on the start page in the list of "This browser" with "File" after them, documents in the browser with "Browser".
<!-- /ausgabe -->
- MarkdownCraft doesn't open a different kind of file, such as an image, as a document. You'll get a message telling you which files work.

## The header of a document

<!-- deckt: -->

Instead of a sidebar and a path, a single document has a slim header. On the left are the house for the start page and the file name. On the right are the storage status, "Save as", the view, the appearance, the outline, and the page menu.

- Next to the name you see where the file is located, if it isn't on the computer: "No location yet" for a new document and "In the browser" for a copy in the browser.
<!-- ausgabe: pro -->
- The storage status shows things like "Saved 10:41 PM", "Waiting for network", or "Not saved", see [[Save#storage-status|Storage status]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- The storage status shows, for example, "Saved 22:41" or "Not saved", see [[Save#storage-status|Storage status]].
<!-- /ausgabe -->
- There's no page tree, no terms, and no `Mod+Shift+B` here, because no workspace is open.
- The outline only exists for Markdown.
- A handwritten note has its own bar instead of this header. "Save as", "Open in folder", the storage status, and the appearance are in the menu with the three dots there, see [[Handwriting#the-bar|The bar]].
- In a narrow window, the buttons appear without labels. In a very narrow window, you choose the view in the page menu.
- If the header is too tight for everything, for example on the phone with a large font, only the house, the file name, and the page menu remain. You'll then find network, storage status, "Save as", "Open in folder", appearance, view, and outline at the top of the page menu. If there isn't even enough room for the file name, "Go to start page" also appears at the very top of the page menu, see [[View and appearance#narrow-header|Tight header]].

## New document

<!-- deckt: -->

<!-- ausgabe: pro -->
With a new document you start writing right away - as Markdown, as plain text, or as a [[Handwriting#add-a-handwritten-note|handwritten note]]. You choose the location later with "Save as". Until then, MarkdownCraft saves the document in the browser's or the app's storage starting from the first change. Nothing gets lost.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
With a new document you start writing right away, as Markdown, as plain text, or as a [[Handwriting#add-a-handwritten-note|handwritten note]]. You choose the location later with "Save as". Until then, MarkdownCraft saves the document in the browser's storage from the very first change on. Nothing gets lost.
<!-- /ausgabe -->

1. Go to the start page.
<!-- ausgabe: pro -->
2. Under "This browser" or "This computer", click "Markdown", "Text", or "Handwriting" next to "New document".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
2. Under "This browser", click "Markdown", "Text", or "Handwriting" for "New document".
<!-- /ausgabe -->
3. Start writing.

There is no "Handwriting" on the phone, because you can't draw there.

```beispiel
> [!tip] Write first, save later
> Just start writing. With `Mod+S` or "Save as", the document gets its name and its location.
```

- As long as the document has no location, the header shows "No location yet", and "Save as" is highlighted.
- You find the backup on the start page in the list, with "Draft" behind it. So you can close the document at any time and reopen it there with a click.
- If you don't change anything in a new document, nothing is left after you close it.
- If the browser has no storage of its own, for example without a secure connection, MarkdownCraft can't back up the document. Then it asks when you close it.
- MarkdownCraft suggests the first line with text as the name. HTML such as a table doesn't count. A handwritten note gets its title as its name.

## Save as

<!-- deckt: befehl:datei.speichern, befehl:datei.speichernUnter -->

<!-- ausgabe: pro -->
With "Save as" you save the document under a new name in a new location. After that you keep working there, and the old file stays as it was. The backup of a new document ends up in the Trash in the browser, in the app in the system's Trash. You can get it back from there if you need to.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
With "Save as" you save the document under a new name in a new location. You then keep working there, and the old file stays just as it was. The backup copy of a new document goes to the Trash in the browser. You can get it back from there if you need it.
<!-- /ausgabe -->

1. In the document header, click "Save as" or press `Mod+Shift+S`. In a new document you also get here with `Mod+S` or the "Save" command.
2. Enter a file name.
3. Choose a location.

<!-- bild: speichern-unter | Header of a new document with the open "Save as" window: the file name field and the locations As file and In the browser -->

These locations exist:

<!-- ausgabe: pro -->
- "As file" creates a new file on the computer. The browser or the system asks you for the folder.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- "As file" creates a new file on this computer. The browser asks you for the folder.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- "In the browser" saves the document only in this browser, see [[#documents-in-the-browser|Documents in the browser]]. In the app this location is called "In the app" and saves the document in the app's storage on this computer.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- "In the browser" saves the document only in this browser, see [[#documents-in-the-browser|Documents in the browser]].
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- "Cloud" and "NAS" put the document in a workspace there, so it's available on all devices. A window asks you for the workspace, an existing one or a new one, and shows where the file goes. After that the workspace is open, with the document as a page. Both locations only exist as long as they're reachable.
<!-- /ausgabe -->

"Save as" is only available for a single document. In a workspace with a page tree, every page is already in its place.

MarkdownCraft adds the extension itself: `.md` for Markdown and `.txt` for Text. If you add an extension yourself, it stays as it is. Only the locations that work right now are available to choose from.

## Open in folder

<!-- deckt: -->

With "Open in folder" in the document header, you open the folder that contains the document as a workspace. The document stays open. You then get the page tree, links, and terms for all pages in that folder.

- In the browser, you pick the folder yourself. Choose the folder the file is in, or you'll get a message.
- The button only appears when MarkdownCraft can reach the folder. For a copy in the browser, it's missing.

## Plain text

<!-- deckt: -->

MarkdownCraft opens a `.txt` file as plain text. That's a simple editor without Markdown, without a slash menu, and without formatting. It saves exactly the characters you see.

You get plain text when you open a `.txt` file, create a new document as "Text", or click a `.txt` file in the page tree of a workspace.

```beispiel
> [!info] Stays as it is
> Asterisks, hashes, and dashes are just characters in plain text. MarkdownCraft keeps line endings and a BOM at the start of the file exactly as they are in the file.
```

- There are two views, Edit and Read. Read shows the text unchanged, just without a cursor.
- The font follows the "Font" setting in Appearance, so sans, serif, or mono.
- Find and replace (`Mod+F`), export, and printing work as on any page. Instead of "Export as Markdown", the command here is "Export as text", see [[#export-text|Export text]].
- Instead of "Copy as Markdown", the page menu shows "Copy text".
- In a workspace, `.txt` files appear in the page tree like pages. If you turn on "Show all files" in the "Files" tab in Settings, files like `.log`, `.csv`, or `.json` also open as plain text.
- If a Markdown page and a text file have the same name, MarkdownCraft shows both with their extension, for example "Notiz.md" and "Notiz.txt".

## Export text

<!-- deckt: befehl:datei.exportText -->

This is how you download plain text as a file, character for character as it's saved. The file keeps its extension, such as `.txt` or `.log`, its line endings, and its BOM.

Open the page menu with the three dots at the top right and choose "Text" under "Export". You can also type `>` in Quick search and pick the command "Export as text".

- The command only exists for plain text. In Markdown it's called "Export as Markdown", see [[Export and print#export|Export]].
- A new document without a location gets its name from its title and the extension `.txt`.
- This turns a document in the browser into a real file on the computer.

## Drag in

<!-- deckt: -->

Drag a folder or a `.md` or `.txt` file onto MarkdownCraft and it opens right away. A folder opens as a workspace, a file as a single document.

<!-- ausgabe: pro -->
You can drag onto the start page or onto the open window. In the app for the computer, the Dock icon works too.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You can drag onto the start page or onto the open window.
<!-- /ausgabe -->

- On the start page, the surface changes color while you drag, and "Release to open" appears at the top.
- Images and other files that you drag onto the text of a Markdown page become attachments, see [[Images and media#insert-and-store-files|Insert and place files]].
- If you drag a file onto plain text, it opens as its own document. Its content never ends up in the open text by accident.
- If the browser can't open real files, a dragged file becomes a copy in the browser. For folders, you then create a new workspace.

## Documents in the browser

<!-- deckt: -->

Some browsers, for example on the tablet, can't open real files. There you edit a copy in the browser's storage. The copy is created when you choose "Open file", drag a file in, or pick "In the browser" as the location under "Save as". Under "Tips" on the start page, "Open file" then says that you're editing a copy in this browser.

- The original file stays as it is. When you open it, you get a message that you're now editing the copy.
- The copy only exists in this browser. That's why the header says "In the browser".
- All documents in the browser appear on the start page in the "This browser" list, each only once, with "Browser", the size, and the time of the last change. One click opens it. Under "More" at the end of the row you find "Apply", "Download", and "Move to Trash", see [[#trash-in-the-browser|Trash in the browser]].
- You get a real file with "Download" in the list, or in the page menu under "Export" as "Markdown" or "Text".
- If a new document doesn't have a location yet, "Draft" appears after it.
<!-- ausgabe: pro -->
- You move it into Cloud, to the NAS, or to the computer as a file with "Apply", see [[#apply|Apply]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- To get it on your computer as a file, also use "Apply", see [[#apply|Apply]].
<!-- /ausgabe -->

## Apply

<!-- deckt: -->

<!-- ausgabe: pro -->
What sits in the browser, you can move to a permanent location. Documents and workspaces from the browser go into Cloud or to the NAS, a document as a file to the computer, and a workspace into a folder on the computer. You can copy or move. When you move, the original goes into the Trash in the browser. You find it under "This browser" in the Trash, a document in the "Documents" group and a workspace in the "Workspaces" group.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Anything stored in the browser can be moved to a permanent place. A document goes to the computer as a file, a workspace into a folder on the computer. You can copy or move. When you move, the original goes to the Trash in the browser. You'll find it under "This browser" in the Trash: a document in the "Documents" group and a workspace in the "Workspaces" group.
<!-- /ausgabe -->

1. Go to the start page.
2. For a document or a workspace in the browser, click "More" at the end of the row and choose "Apply".
3. Choose the target and whether you want to copy or move.
4. Check in the list which files go where, and confirm.

<!-- ausgabe: pro -->
```beispiel
> [!tip] Notes into Cloud
> On the start page under "This browser", tap "More" next to the "Notes" workspace and then tap "Apply". Choose "Cloud" and "Move", then tap "Move". The list below shows every file that goes along.
```
<!-- /ausgabe -->
<!-- ausgabe: basic -->
```beispiel
> [!tip] Notes onto this computer
> On the start page under "This browser", click "More" in the "Notes" section and then click "Apply". Choose "Into a folder on this computer" and "Move", then click "Move". The list below shows every file that goes along.
```
<!-- /ausgabe -->

<!-- ausgabe: pro -->
- Only what's currently possible is offered: Cloud and the NAS as long as they're reachable, and the computer only if the browser can write real files. If there's no target, the button is missing.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- The computer is only offered if the browser can write real files. Otherwise the button is missing.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- A document goes into an existing or a new workspace. A workspace becomes a new workspace with its name. If the name already exists, MarkdownCraft adds a number.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- For a document, you pick a folder and a name in the save dialog. For a workspace, you pick a folder, and MarkdownCraft creates a folder with the workspace's name inside it.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- When you move, the original stays until everything has arrived. If the connection drops, the copy stays in this browser's outgoing queue and is sent later. The original then stays in the browser. Once the copy has arrived, you put the original in the Trash yourself. A second Apply would only create another copy.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- When you move, the original stays put until everything has arrived.
<!-- /ausgabe -->
- If a workspace changes while MarkdownCraft is applying it, the original also stays. Only the exact version that was applied goes into the Trash.
- Terms and the order in the page tree come along, but a workspace's Trash doesn't.

## Trash in the browser

<!-- deckt: -->

The browser has no system Trash. So when you delete a document from the browser, MarkdownCraft first puts it in its own Trash inside the browser. You can get it back from there. It's only deleted permanently once you empty the Trash yourself.

1. On the start page, tap "More" at the end of a document's row in the browser and choose "Move to Trash".
2. Read what will happen and confirm with "Move to Trash".

Below that, expand "Trash". In the "Documents" group you'll find "Restore" and "Empty permanently".

- The entry under "Last opened" disappears along with the document.
- "Empty permanently" first shows you all the documents that will be deleted. After that you can't get them back.
- Restored documents appear in the list again, with the same name and content as before.
- Deleted workspaces from the browser are in the same Trash, in the "Workspaces" group, also after "Move" with "Apply" - see [[Storage and workspaces#move-workspace-to-trash|Move a workspace to the Trash]]. Each group has its own "Empty permanently".
- MarkdownCraft never empties the Trash on its own.
