---
ausgabe: pro
title: App for the computer
icon: 🖥️
reihenfolge: 85
---
MarkdownCraft is also available as an app for Mac. The app does everything MarkdownCraft can do in the browser, and works directly with the files and folders on your computer. You can open files with a double-click, drag folders onto the Dock, and find all commands in the menu at the top of the screen.

## Install

<!-- deckt: -->

The app is a single program called MarkdownCraft. Drag it into the Applications folder and start it there with a double-click, just like any other program.

- The app brings everything it needs, including the drawing application. It doesn't download anything from the internet.
- Your files stay where they are. The app only remembers which folders and files you have opened.
- As long as the app isn't connected to Cloud, it works only on this computer, see [[#connect-to-cloud|Connect to Cloud]].

## Open with and double-click

<!-- deckt: -->

MarkdownCraft registers with the system for Markdown (`.md`, `.markdown`) and for text (`.txt`). That's why you find the app under "Open with" for such files, without anything changing about your default program.

In Finder, right-click the file and choose "Open with" and then "MarkdownCraft".

If a double-click should always open MarkdownCraft, here's how:

1. Select the file in Finder.
2. Press `Mod+I` for "Get Info".
3. Under "Open with", choose MarkdownCraft.
4. Click "Change All".

A file opens as a single document, see [[Single documents]]. With "Open in folder" in the header, you open the whole folder. If MarkdownCraft is already running, the file opens in the open window.

You open a handwritten note (`.handschrift.svg`) with "Open" in the File menu, or by dragging it onto the window. It opens as a single document on the handwriting page, and what you write goes back into its file. MarkdownCraft doesn't register for handwritten notes for double-click and "Open with". The system recognizes a file only by its last extension, and that's `.svg`. Otherwise MarkdownCraft would show up under "Open with" for every SVG image.

It still works in Finder. Choose "Open with" for the note and then "Other ...", set "Enable" to "All Applications", and choose MarkdownCraft. In the info panel (`Mod+I`) you can also link a single note firmly to MarkdownCraft this way. Just don't click "Change All", or every SVG image will open in MarkdownCraft.

## Drag to the Dock or a window

<!-- deckt: -->

Drag a folder or a `.md` or `.txt` file onto the MarkdownCraft icon in the Dock or onto an open window and release. A folder opens as a workspace, a file as a single document. Drag a handwritten note onto the window; the Dock icon won't accept it, for the same reason a double-click doesn't.

- When you drag over the window, it tells you what will happen: "Release to open the folder" or "Release to open the document".
- Images and other files you drag onto the text of a page come in as an attachment on the page.
- If you drag several things at once, MarkdownCraft opens the first one and tells you so.

## Menu

<!-- deckt: -->

At the top of the screen, the app has its own menu with the entries MarkdownCraft, File, Edit, View, Go, Window, and Help. They contain the same commands as the Commands in MarkdownCraft, with the same keyboard shortcuts.

- Under **File** you find New Page, Open, Open Folder, [[#last-opened|Recently opened]], Save, Save As, Export, and "Go to start page".
- Under **Edit** you find Undo, Copy, Paste, Find, Find Next, and Find Previous, plus the "Insert" and "Format" submenus. "Insert" holds everything from the slash menu that adds something new to the page, such as a table, image, or chart. "Format" holds the character formats, Link, and "Clear formatting", along with the "Block" and "Alignment" submenus. More under [[Writing#format-and-insert-in-commands|Format and Insert in the commands]].
- Under **View** you find Edit, Read, Source, Sidebar, Outline, Font Size, and the "Appearance" submenu with color scheme, font, density, and text width.
- Under **Go** you find Quick search, Open Page, Commands, Reveal in Finder, Back, Forward, and Terms.

Things that aren't available right now are grayed out. You find Settings under MarkdownCraft or with `Mod+,`. You create a new page in the app with `Mod+N`, in the browser with `Mod+Alt+N`.

If you quit the app with "Quit MarkdownCraft" in the menu, close its window, or restart it from Settings, MarkdownCraft first picks up whatever is still pending in fields, such as a new title or a formula, and saves the page.

- If an entry can't be applied, such as a title that already exists in the folder, the app stays open. MarkdownCraft jumps to the field and tells you there what's wrong.
- If saving takes longer than a few seconds, MarkdownCraft asks whether you want to discard the latest changes and close anyway. If saving finishes in the meantime, the question goes away on its own and the app quits.
- If MarkdownCraft stops responding altogether, a second "Quit MarkdownCraft" quits the app after a few seconds.

If you quit the app through the Dock, log out, or shut down the computer, the system doesn't ask MarkdownCraft. Whatever was pending in fields will show up in the field again the next time you start up, as soon as you edit the page again, as long as nothing has changed there in the meantime. Text changes that hadn't been saved yet are lost.

## Last opened

<!-- deckt: -->

The File menu lists the ten workspaces and documents you had open most recently under "Last opened". Click an entry and it opens at the page you were last on. The start page shows the same entries at the top of the list for their storage. If you haven't opened anything yet, the menu says "Nothing open yet".

## New workspace in the app

<!-- deckt: -->

If you don't want to pick a folder, you can create a workspace in a folder of the app itself. The pages in it are still real Markdown files.

On the start page, click "New workspace" under "This computer". In the menu at the top of the sidebar, which you open by clicking the name of the workspace, the entry is called "New workspace (In the app)".

"Show in file manager" in the same menu tells you where the folder is. This entry also appears in the menu of every row in the page tree.

## System Trash

<!-- deckt: -->

If you move a page to the Trash in the app, it ends up in the system Trash along with its subpages. From there you restore it just like any other file. The confirmation tells you so too: "The files end up in the system Trash and can be restored from there." How the Trash works is described in [[Organize pages#trash|Trash]].

## Changes from outside

<!-- deckt: -->

The app watches the open folder or file. When another program makes a change, you see it right away: new, renamed, and deleted pages show up in the page tree, and new text appears in the open page.

- If you were also editing the same page yourself, MarkdownCraft asks which version to keep, see [[Save#changes-from-outside|Changes from outside]].
- This applies to plain text as well. If another program changes a `.txt` file, you immediately see the new state.
- What MarkdownCraft saves itself doesn't trigger a message.

## Connect to Cloud

<!-- deckt: -->

The app connects to Cloud like a phone does, with a code. After that it has the central storage locations Cloud and NAS and the connections. You don't enter a password in the app.

1. Open Settings with `Mod+,` and switch to the "Connections" tab.
2. In the "Cloud" card, click "Open Cloud". The Cloud devices page opens in your browser.
3. Click "Pair device" there. Cloud shows you a code made of eight characters.
4. Enter the code in the "Code" field in the app and click "Connect".

After that, the "Connected as" card shows your account and the name of the device. In Cloud you see the computer under Devices as "MarkdownCraft on" followed by the name of the computer.

- A code is valid for ten minutes and only once. If it has expired, get a new one in Cloud.
- The connection is stored in the computer's keychain. The next time you start the app, it's connected again right away.
- "Disconnect" disconnects the app. Cloud forgets the device, and anything that hasn't been sent yet stays on the computer. You can also disconnect the app in Cloud under Devices.
- If the connection is no longer valid, for example because someone disconnected the device in Cloud, a message tells you. You just keep writing, and after you connect again, MarkdownCraft sends everything.
- The list of connections appears below the card once the app is connected.

## Advanced

<!-- deckt: -->

Under "Advanced" in the "Cloud" card you find the addresses of the sync service and of Cloud, the certificate, and the device name. The app already comes with all of it, so normally you don't change anything here.

- **Sync service** is the address MarkdownCraft uses to reach your storage locations, for example `https://markdowncraft.example`. This is not the address of Cloud.
- **Cloud** is the address of Cloud itself. That's where you get the code.
- **Certificate** tells the app whom to trust on encrypted connections. The certificate of your own server is included. "Choose file" lets you use a different one, and "Reset" brings back the included one.
- **Device name** is the name under which the computer shows up in Cloud. Change it before you connect.

"Check" shows you who answers at an address. If the sync service is set to the address of Cloud, "Check" tells you so and names the correct address. "Apply" makes a new address take effect right away, without a restart. "Default" restores the address the app came with.

Each sync service has its own state on your computer. If you change the address while changes are still waiting to be sent, they stay stored for the old address, and a message tells you how many there are. The same message appears at every start as long as they're waiting. MarkdownCraft sends them only when you switch back to the old address, never to the new service.

If a workspace of the old service was open, MarkdownCraft saves the open page for the old address, even if automatic saving is off, and returns to the start page. If the page can't be saved, for example because of a conflict, the workspace stays open, and a message tells you. Then you resolve the page and close the workspace yourself.

## Content from the internet

<!-- deckt: -->

The app shows images, videos, and audio with an `https://` address just like the browser does. It only embeds web pages from services that are set up as a connection. Everything else the app loads only from itself, from your sync service, or from the bundled drawing app.

- If a new connection is added in the sync service, you can embed its pages after restarting the app. Settings will offer you the restart at that point.
- The app doesn't embed web pages from anywhere else. The embed box then stays empty. In the browser, MarkdownCraft shows them as usual, see [[Images and media#embed|Embedding]].
- Links with `http:`, `https:` or `mailto:` open in the default browser or mail program, never in a separate window. The app doesn't open other links and tells you so, see [[Links and terms#links-to-the-internet|Links to the internet]].
- The app only opens things you click yourself. An embedded page can't open anything on its own. If it tries to load a third-party page into the app, the app blocks it and tells you.
