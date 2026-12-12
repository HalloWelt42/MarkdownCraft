---
title: Storage and workspaces
icon: 🏠
reihenfolge: 50
---
A workspace is a folder full of Markdown pages, like "Notes" or "Projects". Each workspace lives in a storage. A workspace under "This browser" exists only in this browser. In the app for the computer, this storage is called "This computer", and its workspaces exist only on this computer. A workspace in Cloud or on the NAS you open on any device.

You'll find more on this topic on these pages:

<!-- kt:unterseiten -->
- [[Save]]
- [[Single documents]]
- [[Offline]]
<!-- /kt:unterseiten -->

## Start page

<!-- deckt: befehl:datei.bereichSchliessen -->

When no workspace is open, MarkdownCraft shows the start page. There, all storages sit side by side, each with a list of its workspaces and documents. Click a workspace and it opens right at the page you had open there last. The first time, it opens at the first text page. If a workspace only contains handwriting, you see all its sheets and stacks right away.

Below the list you can create something new or open a folder or a file. Each type has its own color. That way you can tell workspaces, text pages, handwriting, and files apart at a glance.

You get to the start page via the house icon at the top left in the page header. You can also type `>` in Quick search and choose "Go to start page", or click the workspace name at the top of the sidebar and then "Go to start page".

<!-- ausgabe: pro -->
<!-- bild: startseite | Start page with the storages This browser, Cloud, and NAS side by side, each storage with a list of its workspaces and documents. Cloud is currently unreachable. -->
<!-- /ausgabe -->

- Below the name of a storage, you see where you find it. "Only here" means only in this browser or only on this computer. For Cloud and NAS, it says "On all devices".
- Each workspace and each document appears only once in the list. Next to it you see where it lives, that is "Browser", "Folder", "File", or "Draft". For documents in the browser, the size is shown too.
- On the right side of the row you see when you last changed something. If that's unknown, you see when you last opened it. Hover over the time with the mouse to see whether it's "Modified" or "Opened". In a narrow window, the row shows only the name. You see location and time when you hover over the row.
- At first you see the five entries you opened most recently. With "Show all" you see everything. Then you can search and sort by "Last opened", "Modified", or "Name". With "Show less" you collapse the list again. How many entries you see at first you set in Settings, in the "Files" tab, under "Entries on the start page".
- At the end of a row is the "More" menu. Depending on the entry, you'll find "Apply", "Download", "Move to Trash", or "Remove from list" there. With a mouse you only see "More" when you hover over the row or reach it with Tab. With a finger and in the "Compact" density you always see it.
- Under "New document" you create an empty document as "Markdown", "Text", or "Handwriting". More under [[Single documents#new-document|New document]]. "Handwriting" isn't available on the phone.
- You can also just drag a folder or a file onto the start page.
- At the very bottom are "Help", "Settings", and "Tips". If you expand "Tips", you'll find a short sentence about each key.
- At the very bottom in the middle, in small type, you see which version of MarkdownCraft is running, for example "Version 0.7.9". The same number appears in Settings under "Info".
- If there's a new version of MarkdownCraft, "New version" appears at the top. The old number is still shown below until the new one has loaded. If you tap "New version", MarkdownCraft loads it as soon as everything is saved. Usually it also loads on its own when you switch workspaces or go to the start page.
- As soon as something has been deleted in a storage, a Trash appears below its list. Under "This browser" it collects deleted workspaces and documents in two groups, "Workspaces" and "Documents". In the app for the computer, deleted items end up in the system Trash under "This computer".

## Storage

<!-- deckt: -->

A storage is where your workspaces live. On the start page, each storage has its own column.

- **This browser** is the storage in your browser. In the app for the computer, it's called **This computer**. Below it, you'll see "Only here". In the browser, a workspace is either a folder on the computer that you opened with "Open folder", or it lives in the browser's storage if you created it with "New workspace". In the app, every new workspace gets its own folder on the computer.
<!-- ausgabe: pro -->
- **Cloud** and **NAS** are central storage on your home network, accessed through the sync service. Whatever you write there is on all devices within 10 seconds at the latest. If two devices edit the same page at the same time, the sync service merges both versions. So there's never a conflict.
<!-- /ausgabe -->

You can see all storages on the start page and in the menu at the top of the sidebar when you click the workspace name.

<!-- ausgabe: pro -->
<!-- bild: speicher-lampen | Heads of the central storages: Cloud with an orange lamp (unreachable), NAS with a green lamp (connected) -->

- The lamp next to Cloud and the NAS shows whether the storage is currently reachable. If it isn't, you can still keep writing. Your changes then wait in this browser or in the app on this computer and are sent as soon as the connection is back. More in [[Offline]].
- To create a new workspace in Cloud or on the NAS, use "New workspace". You'll need a connection for that.
- Cloud and the NAS only appear when the sync service is set up. Otherwise there's only "This browser" or "This computer".
<!-- /ausgabe -->
- What lives in the browser's storage only exists in this browser. If you want real files that other programs can read too, use a folder on the computer.

## Open a folder or file

<!-- deckt: befehl:datei.ordnerOeffnen, befehl:datei.dateiOeffnen -->

You can open a folder with Markdown files as a workspace, or a single `.md` or `.txt` file as a document. The files stay where they are, and you can keep opening them with any other program.

1. Go to the start page.
2. Under "This browser" or "This computer", click "Open" next to "Open folder" or "Open file".
3. Select the folder or file.

You'll find the same commands in Quick search after `>` and in the menu at the top of the sidebar under "Open folder ..." and "Open file ...". It's faster to use `Mod+O` for a file and `Mod+Shift+O` for a folder.

- "Open folder" only appears if the browser can open real folders. Only then do `Mod+O` and `Mod+Shift+O` work too. If it can't, "Open file" opens a copy in the browser, and for folders you create a new workspace.
- A single file has no page tree and no terms. More in [[Single documents]].

## Switch between storage and workspaces

<!-- deckt: -->

At the top of the sidebar you'll see the name of the workspace, and with multiple storage locations also the name of the storage. Tap it and you'll see all storage locations with their workspaces. Each workspace opens at the page you last had open there. That way you jump back and forth without taking a detour via the start page.

<!-- bild: bereich-wechseln | The "Switch storage and workspace" menu open, showing all storage locations with a check mark next to the open workspace -->

- Below each storage location is "New workspace". Under "This browser" the entry reads "New workspace (In browser)", and under "This computer" in the app it reads "New workspace (In the app)".
- At the bottom of the menu you'll also find "Open folder ...", "Open file ...", and "Go to start page", plus "Show in file manager" in the app. If the open workspace was created by MarkdownCraft itself, "Move workspace to Trash" appears there as well.

## Move workspace to Trash

<!-- deckt: -->

You can delete a workspace that MarkdownCraft created itself as a whole. It then ends up in the Trash of its storage location, and you can restore it from there. Workspaces from Cloud and from the NAS go into their respective Trash, workspaces from the browser go into the browser's Trash, and workspaces from the app go into the system Trash.

1. On the start page, tap "More" at the end of the workspace's row and choose "Move to Trash". You can also tap the workspace name at the top of the sidebar and choose "Move workspace to Trash".
2. Read the preview. It shows the storage location, the location, the scope, and all files and links from other apps that will go along.
3. Tap "Move to Trash".

<!-- ausgabe: pro -->
Suppose you delete the workspace "Notes" under Cloud. "Notes" then disappears on all devices and sits in the Trash under Cloud. With "Restore" you bring it back along with all its pages.
<!-- /ausgabe -->

- MarkdownCraft never deletes folders and files that you only opened. For those, "More" only offers "Remove from list", and the files stay where they are.
<!-- ausgabe: pro -->
- A Cloud workspace is only deleted permanently once you empty the Trash in Cloud itself. MarkdownCraft never empties the NAS Trash. It lives there in the folder `.klartext/papierkorb`.
<!-- /ausgabe -->
- Under "This browser", the "Workspaces" group in the Trash has its own "Empty permanently" button; beforehand you can see what will be deleted. After that the workspaces are gone.
- If you move a workspace from the browser somewhere else with [[Single documents#apply|Take over]], the original also ends up in the browser's Trash.
- You restore an app workspace in the system Trash with "Put back". It then appears on the start page again.
- If the workspace changed after you opened the preview, MarkdownCraft deletes nothing and shows you the new preview.
- "Move to Trash" only appears when the storage location is currently reachable. If there are still changes pending for the workspace, MarkdownCraft sends them first.
- If the workspace is open on another device, that device gets a message and switches to the start page. Whatever it hadn't sent yet stays there and is sent as soon as you restore the workspace.
- If the name is already taken when you restore, the workspace gets a suffix. The message tells you the new name.

## Last opened

<!-- deckt: -->

MarkdownCraft remembers which workspaces and individual documents you had open most recently, and in each workspace the pages you opened last.

The start page shows the workspaces and documents you had open most recently, at the top of the list in their storage. You see the last eight pages of the open workspace when you open Quick search (`Mod+K`) with an empty field. In the app for the computer you also find the list in the File menu under "Last opened".

- For a folder or a file, you find the entry "Remove from list" on the start page under "More". The files stay where they are.
- Documents in the browser can't be removed from the list, only moved to the Trash.
- For workspaces that MarkdownCraft created itself, "Move to Trash" appears under "More" instead; see [[#move-workspace-to-trash|Workspace in the Trash]].

## Continue

<!-- deckt: -->

When you reopen a folder on the computer by its address, for example after reloading or via a bookmark, the browser asks once whether MarkdownCraft may open the folder again. MarkdownCraft shows a simple page with the "Continue" button for this. Click it and allow access, then you carry on at the same place. "Go to start page" cancels.

<!-- bild: fortsetzen | Page "Continue notes" with the buttons Continue and Go to start page -->

<!-- ausgabe: pro -->
## Connections

<!-- deckt: -->

Connections are services on your home network that MarkdownCraft uses through the sync service. A connection lets you, for example, run code in code blocks. What the sync service itself offers is here too, such as the "PDF layout" for large pages and for tablet and phone.

You find the connections in Settings (`Mod+,`) in the "Connections" tab. Each connection has its own card there with a light, the address, the time of the last check, and the "Check" button.

<!-- bild: anbindungen | Connections tab with the card of the code forge: light, address, last check, and Check button -->

- Green means ready, yellow means reachable but not ready yet, red means unreachable, and gray means not set up.
- Connections are set up in the sync service. In MarkdownCraft you only see whether they're running.
- Without a sync service, the tab only shows a note.
- In the app for the computer, the "Cloud" card appears at the top of the tab. There you connect the app with a code; see [[App for the computer#connect-to-cloud|Connect with Cloud]]. The connections appear as soon as the app is connected.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## Access for other programs
<!-- anker: zugang -->

<!-- deckt: -->

Your own scripts and AI programs can read, search, and write your pages. Each program gets its own key. You decide what it may do with that key and in which workspaces.

Here's how to create a key:

1. Open Settings with `Mod+,` and switch to the "Connections" tab.
2. In the "Access for other programs" card, click "New key".
3. Give it a name, ideally the name of the program. Turn on the permissions the program needs. "Read" covers pages, the page tree, and terms, "Search" covers full-text search, and "Write" covers changing and creating pages.
4. Leave "All workspaces" on or turn it off and pick individual workspaces.
5. Click "Create" and copy the key into your program. Until then it stays in the card, even if you open Help in the meantime, want to undo a key, create another one, switch tabs, or close Settings. "Done" removes it, and a copied one too, as soon as you leave the card. After that MarkdownCraft never shows it again. It isn't stored anywhere; if you reload the page before copying, it's gone too.

The addresses for programs are at the top of the card, under "API" for example `https://markdowncraft.example/api/v1/programme`. Your program sends the key along in the header `Authorization: Bearer kt_...`. That works from other devices on your home network too, and your program doesn't need to log in. This is how it fetches the list of workspaces the key applies to:

```sh
curl -H "Authorization: Bearer kt_..." https://markdowncraft.example/api/v1/programme/bereiche
```

And this is how it searches all of those workspaces for a word:

```sh
curl -H "Authorization: Bearer kt_..." -H "Content-Type: application/json" \
  -d '{"anfrage": "Raised bed"}' https://markdowncraft.example/api/v1/programme/suche
```

Your program reads a page at `.../programme/bereiche/<workspace>/seite?pfad=Projects/Plan.md`. The response contains the text and the version of the page in the `fassung` field. To write, the program sends the entire new text and exactly that version back. If someone else has changed the page in the meantime, MarkdownCraft writes nothing and reports the new version. Your program then reads the page again and writes afterwards. That way no change is ever lost.

You connect AI programs via MCP. Enter the address under "MCP" from the card there, that is `.../api/v1/mcp`, and the key as the header `Authorization: Bearer kt_...`. The AI then sees your workspaces and page trees, searches, reads, writes, creates pages, and looks up terms, always only with the permissions of its key.

- Under "Recent access" you can see which program accessed which page and when. Texts and search terms never appear there.
- "Undo" locks a key immediately. MarkdownCraft first shows you the key with its permissions and workspaces and asks you to confirm. The key then stays in the list with a date.
- A key only opens the paths for programs. A program can't create workspaces, manage keys, or change Settings.
- Pages in hidden folders like `.klartext` stay closed to programs.
- If a program sends a very large number of requests in a short time, MarkdownCraft briefly slows it down. The response says after how many seconds it can continue.
- The light at the top of the card shows whether access is ready. If it says "Locked", the sync service can't read its keys. Until then no program gets in and new keys don't work. Below it you'll see what's going on and where the file is. MarkdownCraft doesn't overwrite it. Restore it from a backup or have it repaired, then open the card again. If you delete the file, no old key works anymore and you create new ones.
<!-- /ausgabe -->
