---
title: Storage and workspaces
icon: 🏠
reihenfolge: 50
---
<!-- ausgabe: pro -->
A workspace is a folder full of Markdown pages, such as "Notes" or "Projects". Every workspace lives in a storage. A workspace under "This browser" is only in this browser. In the app for the computer, this storage is called "This computer", and its workspaces are only on this computer. You can open a workspace in Cloud or on the NAS on any device.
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
When no workspace is open, MarkdownCraft shows the start page. There, all storages sit side by side, each with a list of its workspaces and documents. Click a workspace and it opens exactly at the page you had open there last. The first time, it opens at the first text page. If the workspace only has handwriting, you see all sheets and stacks right away.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
When no workspace is open, MarkdownCraft shows the start page. There you find the storage "This browser" with a list of its workspaces and documents. Click a workspace and it opens right at the page you had open there last. The first time, it opens at the first text page. If a workspace only has handwriting, you see all its sheets and stacks right away.
<!-- /ausgabe -->

Below the list, you create something new or open a folder or a file. Each type has its own color. That way you can tell workspaces, text pages, handwriting, and files apart at a glance.

You get to the start page with the house icon at the top left in the page header. You can also type `>` in Quick search and choose "Go to start page", or click the workspace name at the top of the sidebar and then "Go to start page".

<!-- ausgabe: pro -->
<!-- bild: startseite | Start page with the storages This browser, Cloud, and NAS side by side, each storage with a list of its workspaces and documents. Cloud is currently unreachable. -->
<!-- /ausgabe -->

<!-- ausgabe: pro -->
- Under the name of a storage it says where you see it. "Only here" means only in this browser or only on this computer. For Cloud and NAS it says "On all devices".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under the name of the storage it says "Only here". You can only see what's inside it in this browser.
<!-- /ausgabe -->
- Each workspace and each document appears only once in the list. Next to it is where it lives, that is "Browser", "Folder", "File", or "Draft". For documents in the browser, the size is shown too.
- On the right of the row it says when you last changed something. If that isn't known, it says when you last opened it. Hover over the time with the mouse to see whether it is "Modified" or "Opened". In a narrow window, the row shows only the name. You see the location and the time when you hover over the row.
- At first you see the five entries you opened most recently. With "Show all" you see all of them. Then you can search and sort by "Last opened", "Modified", or "Name". With "Show less" you collapse the list again. How many entries you see at first, you set in Settings in the "Files" tab under "Entries on the start page".
- At the end of a row is the "More" menu. Depending on the entry, you find "Apply", "Download", "Move to Trash", or "Remove from list" there. With a mouse, you only see "More" when you hover over the row or reach it with Tab. With a finger and in the "Compact" density, you always see it.
- Under "New document" you create an empty document as "Markdown", "Text", or "Handwriting". Read more at [[Single documents#new-document|New document]]. "Handwriting" isn't available on the phone.
- You can also simply drag a folder or a file onto the start page.
- At the very bottom are "Help", "Settings", and "Tips". When you expand "Tips", there's a short sentence for each key.
- At the very bottom in the middle, in small type, it shows which version of MarkdownCraft is running, for example "Version 0.7.9". The same number appears in Settings under "Info".
- If there's a new version of MarkdownCraft, "New version" appears at the top. The old number stays at the bottom until the new one has loaded. If you tap "New version", MarkdownCraft loads it as soon as everything is saved. Usually it also loads on its own when you switch workspaces or go to the start page.
<!-- ausgabe: pro -->
- As soon as something is deleted in a storage, a Trash appears below its list. Under "This browser" it collects deleted workspaces and documents in two groups, "Workspaces" and "Documents". In the app for the computer, deleted items end up under "This computer" in the system's Trash.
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
- **Cloud** and **NAS** are central storage on your home network, running through the sync service. What you write there shows up on all devices within 10 seconds at the latest. If two devices write to the same page at the same time, the sync service merges both versions. So there's never a conflict there.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
You see all storage on the start page and in the menu at the top of the sidebar when you click the name of the workspace.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You'll find the storage on the start page and in the menu at the top of the sidebar when you click the name of the workspace.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
<!-- bild: speicher-lampen | Heads of the central storage: Cloud with orange lamp (unreachable), NAS with green lamp (connected) -->

- The lamp on Cloud and NAS shows whether the storage is reachable right now. If it isn't, you can still keep writing. Your changes wait in this browser or in the app on this computer and are sent as soon as the connection is back. More in [[Offline]].
- You create a new workspace in Cloud or on the NAS with "New workspace". That takes a connection.
- Cloud and NAS only appear if the sync service is set up. Otherwise there's only "This browser" or "This computer".
<!-- /ausgabe -->
- What lives in the browser's storage only exists in this browser. If you want real files that other programs can read too, use a folder on the computer.

## Open a folder or file

<!-- deckt: befehl:datei.ordnerOeffnen, befehl:datei.dateiOeffnen -->

You can open a folder with Markdown files as a workspace or a single `.md` or `.txt` file as a document. The files stay where they are, and you can keep opening them with any other program.

1. Go to the start page.
<!-- ausgabe: pro -->
2. Under "This browser" or "This computer", click "Open folder" or "Open file" next to "Open".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
2. Under "This browser", click "Open" and then "Open folder" or "Open file".
<!-- /ausgabe -->
3. Pick the folder or the file.

You find the same commands in Quick search after `>` and in the menu at the top of the sidebar under "Open folder ..." and "Open file ...". Faster: `Mod+O` for a file and `Mod+Shift+O` for a folder.

- "Open folder" only appears if the browser can open real folders. Only then do `Mod+O` and `Mod+Shift+O` work. If it can't, "Open file" opens a copy in the browser, and for folders you create a new workspace.
- A single file has no page tree and no terms. More in [[Single documents]].

## Switch between storage and workspaces

<!-- deckt: -->

At the top of the sidebar you see the name of the workspace and, if you have more than one storage, the name of the storage too. Click it and you see all storage with their workspaces. Each workspace opens at the page you last had open there. That way you jump back and forth without a detour via the start page.

<!-- bild: bereich-wechseln | Open menu "Switch storage and workspace" with all storage, check mark on the open workspace -->

<!-- ausgabe: pro -->
- Under each storage is "New workspace". Under "This browser" the entry is called "New workspace (In this browser)", under "This computer" in the app it is "New workspace (In the app)".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under "This browser" you find "New workspace (In this browser)".
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- At the bottom of the menu are also "Open folder ...", "Open file ...", and "Go to start page", and in the app also "Show in file manager". If the open workspace is one that MarkdownCraft created itself, "Move workspace to Trash" appears there too.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- At the bottom of the menu you also find "Open folder ...", "Open file ...", and "Go to start page". If the open workspace is one that MarkdownCraft created itself, you also see "Move workspace to Trash".
<!-- /ausgabe -->

## Move workspace to Trash

<!-- deckt: -->

<!-- ausgabe: pro -->
You can delete a workspace that MarkdownCraft created itself in its entirety. It then ends up in the Trash of its storage, and you can restore it from there. Workspaces from Cloud and from the NAS go to their Trash, workspaces from the browser go to the Trash in the browser, and workspaces from the app go to the system Trash.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You can delete a workspace that MarkdownCraft created itself as a whole. It then ends up in the Trash in the browser, and you can restore it from there.
<!-- /ausgabe -->

1. On the start page, click "More" at the end of the workspace's row and choose "Move to Trash". You can also click the name of the workspace at the top of the sidebar and choose "Move workspace to Trash".
2. Read the preview. It shows the storage, the location, the scope, and all files and links from other apps that go along.
3. Click "Move to Trash".

<!-- ausgabe: pro -->
Assume you delete the workspace "Notes" under Cloud. "Notes" then disappears on all devices and sits in the Trash under Cloud. With "Restore" you bring it back with all its pages.
<!-- /ausgabe -->

- MarkdownCraft never deletes folders and files you only opened. For those, "More" only offers "Remove from list", and the files stay where they are.
<!-- ausgabe: pro -->
- A Cloud workspace is only deleted permanently once you empty the Trash in Cloud itself. MarkdownCraft never empties the NAS Trash. It sits there in the folder `.klartext/papierkorb`.
<!-- /ausgabe -->
- Under "This browser", the "Workspaces" group in the Trash has its own "Empty permanently" button; before that you see what will be deleted. After that the workspaces are gone.
- If you move a workspace out of the browser somewhere else with [[Single documents#apply|Take over]], the original also goes into the Trash in the browser.
<!-- ausgabe: pro -->
- You get an app workspace back in the system Trash with "Put back". It then appears on the start page again.
<!-- /ausgabe -->
- If the workspace changed after you opened the preview, MarkdownCraft deletes nothing and shows you the new preview.
<!-- ausgabe: pro -->
- "Move to Trash" only appears when the storage is reachable right now. If there are still changes to the workspace waiting here, MarkdownCraft sends them first.
- If the workspace is open on another device, that device gets a message and switches to the start page. Whatever it hadn't sent yet stays there and is sent as soon as you restore the workspace.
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
- For workspaces that MarkdownCraft created itself, "Move to Trash" appears under "More" instead; see [[#move-workspace-to-trash|Move a workspace to the Trash]].

## Continue

<!-- deckt: -->

When you reopen a folder on the computer by its address, for example after reloading or via a bookmark, the browser asks once whether MarkdownCraft may open the folder again. MarkdownCraft shows a simple page with the "Continue" button for this. Click it and allow access, then you pick up right where you left off. Use "Go to start page" to cancel.

<!-- bild: fortsetzen | Page "Continue notes" with the Continue and Go to start page buttons -->

<!-- ausgabe: pro -->
## Connections

<!-- deckt: -->

Connections are services on your home network that MarkdownCraft uses through the sync service. A connection lets you, for example, run code in code blocks. What the sync service itself offers is here too, such as "PDF typesetting" for large pages and for tablet and phone.

You find the connections in Settings (`Mod+,`) in the "Connections" tab. Each connection has its own card there, with a light, the address, the time of the last check, and the "Check" button.

<!-- bild: anbindungen | Connections tab with the Code Forge card: light, address, last check, and Check button -->

- Green means ready, yellow means reachable but not ready yet, red means unreachable, and gray means not set up.
- You set up connections in the sync service. In MarkdownCraft you only see whether they're running.
- Without a sync service, the tab only shows a note.
- In the app for the computer, the "Cloud" card appears at the top of the tab. There you connect the app with a code; see [[App for the computer#connect-to-cloud|Connect with Cloud]]. The connections appear as soon as the app is connected.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## Access for other programs
<!-- anker: zugang -->

<!-- deckt: -->

Your own scripts and AI programs can read, search, and write your pages. Each program gets its own key for this. You decide what it may do with that key and in which workspaces.

Here's how to create a key:

1. Open Settings with `Mod+,` and switch to the "Connections" tab.
2. In the "Access for other programs" card, click "New key".
3. Give it a name, ideally the name of the program. Turn on the permissions the program needs. "Read" covers pages, page tree, terms, and comments, "Search" covers full-text search, "Writing" covers changing and creating pages, and "Comment" covers creating, replying to, and resolving comments.
4. Leave "All workspaces" on, or turn it off and pick individual workspaces.
5. Click "Create" and copy the key into your program. Until then it stays in the card, even if you open Help in the meantime, want to revoke a key, create another one, switch tabs, or close Settings. "Done" removes it, and a copied one too, as soon as you leave the card. After that MarkdownCraft never shows it again. It isn't saved anywhere; if you reload the page before copying, it's gone too.

The addresses for programs are at the top of the card, under "API" for example `https://markdowncraft.example/api/v1/programme`. Your program sends the key along in the `Authorization: Bearer kt_...` header. This works from other devices on your home network too; your program doesn't need to sign in. Here's how it fetches the list of workspaces the key applies to:

```sh
curl -H "Authorization: Bearer kt_..." https://markdowncraft.example/api/v1/programme/bereiche
```

And here's how it searches for a word in all of those workspaces:

```sh
curl -H "Authorization: Bearer kt_..." -H "Content-Type: application/json" \
  -d '{"anfrage": "raised bed"}' https://markdowncraft.example/api/v1/programme/suche
```

Your program reads a page at `.../programme/bereiche/<Workspace>/seite?pfad=Projects/Plan.md`. The response contains the text and the version of the page in the `fassung` field. To write, the program sends the entire new text and exactly that version back. If someone else has changed the page in the meantime, MarkdownCraft writes nothing and reports the new version. Your program then reads the page again and writes afterwards. That way no change is ever lost.

A program adds comments at a spot in the text without touching the page's text. To do so, it names the spot the way it reads, that is, without asterisks and other Markdown characters. The key's name appears as the author on the comment. A program may edit only its own comments; it can reply to and resolve all of them. The routes are under `.../programme/bereiche/<Workspace>/kommentare?pfad=...`.

You connect AI programs via MCP. Enter the address under "MCP" from the card there, that is `.../api/v1/mcp`, and the key as the header `Authorization: Bearer kt_...`. The AI then sees your workspaces and page trees, searches, reads, writes, and creates pages, looks up terms, and comments, always only with the permissions of its key.

- Under "Recent access" you can see which program accessed which page and when. Texts and search terms never appear there.
- "Undo" locks a key immediately. Before that, MarkdownCraft shows you the key with its permissions and workspaces and asks you to confirm. The key then stays in the list with its date.
- A key only opens the routes for programs. It can't be used to create workspaces, manage keys, or change Settings.
- Pages in hidden folders like `.klartext` stay closed to programs.
- If a program sends a huge number of requests in a short time, MarkdownCraft slows it down briefly. The response says how many seconds to wait before continuing.
- The light at the top of the card shows whether access is ready. If it says "Locked", the sync service can't read its keys. Until then no program gets in and new keys don't work. Below it you'll see what's wrong and where the file is. MarkdownCraft doesn't overwrite it. Restore it from a backup or have it repaired, then open the card again. If you delete the file, no old key works anymore and you create new ones.
<!-- /ausgabe -->
