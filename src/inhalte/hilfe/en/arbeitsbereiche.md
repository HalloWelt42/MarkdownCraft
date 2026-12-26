---
title: Storage and workspaces
icon: 🏠
reihenfolge: 50
---
<!-- ausgabe: pro -->
A workspace is a folder full of Markdown pages, like "Notes" or "Projects". Every workspace lives in a storage. A workspace under "This browser" is only in this browser. In the app for the computer, this storage is called "This computer", and its workspaces are only on this computer. You can open a workspace in Cloud or on the NAS on any device.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
A workspace is a folder full of Markdown pages, like "Notes" or "Projects". Every workspace lives in a storage. A workspace under "This browser" is only in this browser.
<!-- /ausgabe -->

You can read more about this on these pages:

<!-- kt:unterseiten -->
- [[Save]]
- [[Single documents]]
- [[Offline]]
<!-- /kt:unterseiten -->

## Start page

<!-- deckt: befehl:datei.bereichSchliessen -->

<!-- ausgabe: pro -->
When no workspace is open, MarkdownCraft shows the start page. There, all storages sit side by side, each with a list of its workspaces and documents. Click a workspace and it opens right at the page you had open there last. The first time, it opens at the first text page. If a workspace only has handwriting, you see all its sheets and stacks right away.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
When no workspace is open, MarkdownCraft shows the start page. There you find the "This browser" storage with a list of its workspaces and documents. Click a workspace and it opens right at the page you had open there last. The first time, it opens at the first text page. If a workspace only has handwriting, you see all its sheets and stacks right away.
<!-- /ausgabe -->

Below the list, you create something new or open a folder or a file. Each type has its own color, so you can tell workspaces, text pages, handwriting, and files apart at a glance.

You get to the start page with the house icon in the top left of the page header. You can also type `>` in Quick search and choose "Go to start page", or click the workspace name at the top of the sidebar and then "Go to start page".

<!-- ausgabe: pro -->
<!-- bild: startseite | Start page with the storages This browser, Cloud, and NAS side by side, each storage with a list of its workspaces and documents. Cloud is currently unreachable. -->
<!-- /ausgabe -->

<!-- ausgabe: pro -->
- Under the name of a storage you see where you see it. "Only here" means only in this browser or only on this computer. For Cloud and the NAS it says "On all devices".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under the name of the storage it says "Only here". What's inside is only visible in this browser.
<!-- /ausgabe -->
- Each workspace and each document appears only once in the list. Next to it you see where it lives: "Browser", "Folder", "File", or "Draft". For documents in the browser, the size is shown too.
- On the right of the row you see when you last changed something. If that isn't known, it shows when you last opened it. Hover over the time with the mouse to see whether it's "Modified" or "Opened". In a narrow window, the row shows only the name. You see the location and the time when you hover over the row.
- At first you see the five entries you opened most recently. "Show all" shows everything. Then you can search and sort by "Last opened", "Modified", or "Name". "Show less" collapses the list again. How many entries you see at first is set in Settings, in the "Files" tab, under "Entries on the start page".
- At the end of a row is the "More" menu. Depending on the entry, you'll find "Apply", "Download", "Move to Trash", or "Remove from list" there. With a mouse, you only see "More" when you hover over the row or reach it with Tab. With a finger, and in the "Compact" density, you always see it.
- Under "New document", you create an empty document as "Markdown", "Text", or "Handwriting". More in [[Single documents#new-document|New document]]. "Handwriting" isn't available on the phone.
- You can also just drag a folder or a file onto the start page.
- At the very bottom are "Help", "Settings", and "Tips". Expand "Tips" and you'll find a short sentence for every key.
- At the very bottom in the middle, in small type, you see which version of MarkdownCraft is running, for example "Version 0.7.9". The same number appears in Settings under "Info".
- When there's a new version of MarkdownCraft, "New version" appears at the top. The old number stays below until the new one is loaded. Tap "New version" and MarkdownCraft loads it as soon as everything is saved. Usually it also loads on its own when you switch workspaces or go to the start page.
<!-- ausgabe: pro -->
- As soon as something is deleted in a storage, a Trash appears below its list. Under "This browser" it collects deleted workspaces and documents in two groups, "Workspaces" and "Documents". In the app for the computer, deleted items end up under "This computer" in the system Trash.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- As soon as something is deleted in a storage, a Trash appears below its list. Under "This browser" it collects deleted workspaces and documents in two groups, "Workspaces" and "Documents".
<!-- /ausgabe -->

## Storage

<!-- deckt: -->

<!-- ausgabe: pro -->
A storage is the place where your workspaces live. On the start page, each storage has its own column.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
A storage is the place where your workspaces live.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
- **This browser** is the storage in your browser. In the app for the computer, it's called **This computer**. Underneath it says "Only here". In the browser, a workspace is either a folder on the computer that you opened with "Open folder", or it lives in the browser's storage if you created it with "New workspace". In the app, every new workspace gets its own folder on the computer.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- **This browser** is the storage in your browser. Underneath it says "Only here". A workspace there is either a folder on the computer that you opened with "Open folder", or it lives in the browser's storage if you created it with "New workspace".
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- **Cloud** and **NAS** are central storage on your home network, running over the sync service. What you write there is on all devices within 10 seconds at the latest. If two devices write to the same page at the same time, the sync service merges both versions. So there's never a conflict there.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
You see all storage on the start page and in the menu at the top of the sidebar when you click the name of the workspace.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You see the storage on the start page and in the menu at the top of the sidebar when you click the name of the workspace.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
<!-- bild: speicher-lampen | Heads of the central storage: Cloud with orange lamp (unreachable), NAS with green lamp (connected) -->

- The lamp on Cloud and NAS shows whether the storage is reachable right now. If it isn't, you can still keep writing. Your changes wait in this browser or in the app on this computer and are sent as soon as the connection is back. More in [[Offline]].
- You create a new workspace in Cloud or on the NAS with "New workspace". That requires a connection.
- Cloud and NAS only appear if the sync service is set up. Otherwise there's only "This browser" or "This computer".
<!-- /ausgabe -->
- What lives in the browser's storage only exists in this browser. If you want real files that other programs can read too, use a folder on the computer.

## Open a folder or file

<!-- deckt: befehl:datei.ordnerOeffnen, befehl:datei.dateiOeffnen -->

You can open a folder with Markdown files as a workspace, or a single `.md` or `.txt` file as a document. The files stay where they are, and you can keep opening them with any other program.

1. Go to the start page.
<!-- ausgabe: pro -->
2. Under "This browser" or "This computer", click "Open" and then "Open folder" or "Open file".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
2. Under "This browser", click "Open" and then "Open folder" or "Open file".
<!-- /ausgabe -->
3. Choose the folder or the file.

You'll find the same commands in Quick search after `>` and in the menu at the top of the sidebar under "Open folder ..." and "Open file ...". Faster: `Mod+O` for a file and `Mod+Shift+O` for a folder.

- "Open folder" only shows up if the browser can open real folders. Only then do `Mod+O` and `Mod+Shift+O` work too. If it can't, "Open file" opens a copy in the browser, and for folders you create a new workspace.
- A single file has no page tree and no terms. Learn more in [[Single documents]].

## Switch between storages and workspaces

<!-- deckt: -->

At the top of the sidebar you'll see the name of the workspace, and with several storages also the name of the storage. Click it and you'll see all storages with their workspaces. Each workspace opens at the page you had open there last. That way you jump back and forth without a detour via the start page.

<!-- bild: bereich-wechseln | The open menu "Switch storage and workspace" with all storages and a check mark next to the open workspace -->

<!-- ausgabe: pro -->
- Under each storage you'll find "New workspace". Under "This browser" the entry reads "New workspace (In the browser)", under "This computer" in the app "New workspace (In the app)".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under "This browser" you'll find "New workspace (In the browser)".
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- At the bottom of the menu you'll also find "Open folder ...", "Open file ...", and "Go to start page", and in the app also "Show in file manager". If the open workspace is one that MarkdownCraft created itself, "Move workspace to Trash" appears there too.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- At the bottom of the menu you'll also find "Open folder ...", "Open file ...", and "Go to start page". If the open workspace is one that MarkdownCraft created itself, "Move workspace to Trash" appears there too.
<!-- /ausgabe -->

## Move workspace to Trash

<!-- deckt: -->

<!-- ausgabe: pro -->
You can delete a workspace that MarkdownCraft created itself in its entirety. It then ends up in the Trash of its storage, and you can restore it from there. Workspaces from Cloud and the NAS go to their Trash, workspaces from the browser go to the Trash in the browser, and app workspaces go to the system Trash.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You can delete a workspace that MarkdownCraft created itself in its entirety. It then ends up in the Trash in the browser, and you can restore it from there.
<!-- /ausgabe -->

1. On the home page, click "More" at the end of the workspace's row and choose "Move to Trash". You can also click the workspace name at the top of the sidebar and choose "Move workspace to Trash".
2. Read the preview. It shows the storage, the location, the scope, and all files and links from other apps that will go along.
3. Click "Move to Trash".

<!-- ausgabe: pro -->
Suppose you delete the "Notes" workspace under Cloud. After that, "Notes" is gone on all devices and sits in the Trash under Cloud. "Restore" brings it back with all its pages.
<!-- /ausgabe -->

- MarkdownCraft never deletes folders and files that you only opened. For those, "More" only offers "Remove from list", and the files stay where they are.
<!-- ausgabe: pro -->
- A Cloud workspace is only deleted permanently once you empty the Trash in Cloud itself. MarkdownCraft never empties the NAS Trash. It sits there in the `.klartext/papierkorb` folder.
<!-- /ausgabe -->
- Under "This browser", the "Workspaces" group in the Trash has its own "Empty permanently" button; before that you see what will be deleted. After that, the workspaces are gone.
- If you move a workspace out of the browser to another location with [[Single documents#apply|Take over]], the original also goes into the Trash in the browser.
<!-- ausgabe: pro -->
- You bring an app workspace back in the system Trash with "Put back". After that, it appears on the home page again.
<!-- /ausgabe -->
- If the workspace changed after you opened the preview, MarkdownCraft deletes nothing and shows you the new preview.
<!-- ausgabe: pro -->
- "Move to Trash" only appears when the storage is reachable right now. If changes to the workspace are still waiting here, MarkdownCraft sends them first.
- If the workspace is open on another device, that device gets a message and switches to the home page. Whatever it hadn't sent yet stays there and is sent as soon as you restore the workspace.
<!-- /ausgabe -->
- If the name is already taken when you restore, the workspace gets a suffix. The message tells you the new name.

## Last opened

<!-- deckt: -->

MarkdownCraft remembers which workspaces and individual documents you had open most recently, and in each workspace the pages you opened last.

<!-- ausgabe: pro -->
On the start page, the workspaces and documents you had open most recently appear at the top of their storage's list. You see the last eight pages of the open workspace when you open Quick search (`Mod+K`) with an empty field. In the app for the computer, you also find the list in the File menu under "Last opened".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
On the start page, the workspaces and documents you had open most recently appear at the top of their storage's list. You see the last eight pages of the open workspace when you open Quick search (`Mod+K`) with an empty field.
<!-- /ausgabe -->

- For a folder or a file, you find the entry "Remove from list" under "More" on the start page. The files stay where they are.
- You can't remove documents in the browser from the list, only move them to the Trash.
- For workspaces that MarkdownCraft created itself, "Move to Trash" appears under "More" instead, see [[#move-workspace-to-trash|Move a workspace to the Trash]].

## Continue

<!-- deckt: -->

When you reopen a folder on this computer by its address, for example after reloading or via a bookmark, the browser asks once whether MarkdownCraft may open the folder again. MarkdownCraft shows a simple page with the "Continue" button for this. Click it and allow access, then you pick up right where you left off. Use "Go to start page" to cancel.

<!-- bild: fortsetzen | Page "Continue notes" with the Continue and Go to start page buttons -->

<!-- ausgabe: pro -->
## Connections

<!-- deckt: -->

Connections are services on your home network that MarkdownCraft uses through the sync service. With a connection you can, for example, run code in code blocks or have text translated and read aloud, see [[Translate and read aloud]]. What the sync service itself offers is listed here too, such as "PDF layout" for large pages and for tablet and phone.

You find the connections in Settings (`Mod+,`) in the "Connections" tab. Each connection has its own card there with a light, the address, the time of the last check, and the "Check" button.

<!-- bild: anbindungen | Connections tab with the code sandbox card: light, address, last check, and Check button -->

- Green means ready, yellow means reachable but not ready yet, red means unreachable, and gray means not set up.
- Connections are set up in the sync service. In MarkdownCraft you only see whether they're running.
- Without a sync service, the tab only shows a note.
- In the app for the computer, the "Cloud" card appears at the top of the tab. There you connect the app with a code, see [[App for the computer#connect-to-cloud|Connect with Cloud]]. The connections appear as soon as the app is connected.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## Access for other programs
<!-- anker: zugang -->

<!-- deckt: -->

Your own scripts and AI programs can read, search, and write your pages. Each program gets its own key for this. You decide what it may do with that key and in which workspaces.

Here's how to create a key:

1. Open Settings with `Mod+,` and switch to the "Connections" tab.
2. In the "Access for other programs" card, click "New key".
3. Give it a name, ideally the name of the program. Turn on the permissions the program needs. "Read" covers pages, page tree, terms, and comments, "Search" covers full-text search, "Write" covers changing and creating pages, "Comment" covers creating, replying to, and resolving comments, and "Attachments" covers storing and removing images, sounds, and drawings.
4. Leave "All workspaces" on, or turn it off and pick individual workspaces.
5. Click "Create" and copy the key into your program. Until then it stays in the card, even if you open Help in the meantime, want to revoke a key, create another one, switch tabs, or close Settings. "Done" makes it disappear, and so does a copied key as soon as you leave the card. MarkdownCraft never shows it again after that. It isn't saved anywhere, and if you reload the page before copying, it's gone too.

The addresses for programs are at the top of the card, under "API" for example `https://markdowncraft.example/api/v1/programme`. Your program sends the key along in the header `Authorization: Bearer kt_...`. This works from other devices on your home network as well; your program doesn't need to sign in. Here's how it fetches the list of workspaces the key applies to:

```sh
curl -H "Authorization: Bearer kt_..." https://markdowncraft.example/api/v1/programme/bereiche
```

And here's how it searches for a word in all of those workspaces:

```sh
curl -H "Authorization: Bearer kt_..." -H "Content-Type: application/json" \
  -d '{"anfrage": "Raised bed"}' https://markdowncraft.example/api/v1/programme/suche
```

Your program reads a page at `.../programme/bereiche/<Workspace>/seite?pfad=Projects/Plan.md`. The response contains the text, the version of the page in the `fassung` field, and under `abschnitte` every heading with its address in MarkdownCraft. With that address a program links exactly one section, for example from a comment or from a pinboard card. To write, the program sends the entire new text and exactly that version back. If someone else has changed the page in the meantime, MarkdownCraft writes nothing and reports the new version. Your program then reads the page again and writes afterwards. That way no change is ever lost.

A program attaches comments to a spot in the text without touching the text of the page. It identifies the spot the way it reads, so without asterisks and other Markdown characters. The name of the key appears as the author of the comment. Instead of a spot in the text, a whole block such as a diagram or a formula works too: `seite_lesen` lists the blocks of the page under `bloecke` with kind and number, and the program passes exactly those. For a note on the whole page it passes `seite`. A program may only edit its own comments, but can reply to and resolve all of them. The endpoints are at `.../programme/bereiche/<Workspace>/kommentare?pfad=...`.

With the "Attachments" permission a program puts images, sounds, videos, PDFs, and drawings into the attachment folder next to a page, for example `Projects/assets/Plan.png`. It sends the file to `.../programme/bereiche/<Workspace>/anhang?pfad=...`. Without a version MarkdownCraft only creates it, with the version from reading it replaces exactly that one. The sync service sets how large an attachment may be, 25 MB by default. A program moves pages and attachments to the Trash via `.../papierkorb`, here too only in the version it has read. A page with subpages stays where it is. You restore anything in the Trash in MarkdownCraft.

With the "Write" permission a program renames and moves pages just like you do in MarkdownCraft, via `.../programme/bereiche/<Workspace>/umbenennen` with the new title and `.../programme/bereiche/<Workspace>/verschieben` with the page it goes under. Subpages, attachments, and comments come along, MarkdownCraft adjusts links with a path, and if links point to the page via the old title, it creates a redirect. With `vorschau` MarkdownCraft only says what would change and changes nothing. The old address of the page keeps leading to it, links from other programs too, for example from a card on the pinboard. If the title in the front matter has an unusual form, for example across several lines, MarkdownCraft doesn't rename and says what to do.

You connect AI programs over MCP. Enter the address from the card under "MCP" there, that is `.../api/v1/mcp`, and the key as the header `Authorization: Bearer kt_...`. The AI then sees your workspaces and page trees, searches, reads, writes, and creates pages, looks up terms, comments, renames, moves, stores attachments, and clears things away, always only with the permissions of its key.

- Under "Recent access" you can see which program accessed which page and when. Texts and search words never appear there.
- "Revoke" locks a key immediately. MarkdownCraft first shows you the key with its permissions and workspaces and asks you to confirm. The key then stays in the list with its date.
- A key only opens the endpoints for programs. It can't be used to create workspaces, manage keys, or change Settings.
- Pages in hidden folders like `.klartext` stay closed to programs.
- If a program sends a huge number of requests in a short time, MarkdownCraft briefly slows it down. The response says how many seconds until it can continue.
- The light at the top of the card shows whether access is ready. If it says "Locked", the sync service can't read its keys. Until then no program gets in and new keys don't work. Below it you'll see what's wrong and where the file is. MarkdownCraft doesn't overwrite it. Restore it from a backup or have it repaired, then reopen the card. If you delete the file, no old key works anymore and you create new ones.
<!-- /ausgabe -->
