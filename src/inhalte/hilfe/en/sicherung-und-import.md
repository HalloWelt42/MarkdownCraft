---
title: Backup and import
icon: 📦
reihenfolge: 4
kapitel: arbeitsbereiche
---
A backup takes everything from this browser into a single file. Import brings pages, images, and handwriting from files into a workspace.

## Full backup

<!-- deckt: -->

The backup is a ZIP file. It contains all workspaces in this browser with their pages, handwriting, scan folders, and calendars, the documents in the browser, plus your settings, favorites, and paper templates.

1. Open Settings and go to the "Backup" tab.
2. At the top you see what goes into the backup.
3. Click "Download backup". The browser saves the file `markdowncraft-sicherung-` with the date, usually in your Downloads folder.

Keep the file in a safe place, for example on a USB stick or in your cloud. Data in the browser is gone if you clear website data or if the browser needs space.

### Reminder

Under "Last backed up" you set how many days MarkdownCraft waits before reminding you. When it's time, the start page shows a note with the "Back up now" button. Choose "Never remind" and you won't see a note.

### Restore a backup

1. In the "Backup" tab, click "Choose backup ..." and pick the ZIP file.
2. MarkdownCraft shows which workspaces are in it. A workspace that doesn't exist here yet is marked "New".
3. If a workspace already exists, it stays as it is. The backup is then added as a copy with an extra bit in the name, which you can change.
4. Clear the check marks for anything you don't need. With the "Apply settings" switch, appearance, editor, favorites, and paper templates from the backup replace the current ones.
5. Click "Restore".

Restoring never overwrites or deletes a workspace. MarkdownCraft won't restore a file that didn't come from MarkdownCraft, or entries with unsafe paths.

## Import

<!-- deckt: -->

Here's how you bring files into the open workspace:

1. In the sidebar, click "Import ...". To import into a specific page, use the menu with the three dots next to the page and choose "Import here ...".
2. Choose what you want to bring in: individual files, a whole folder, or a ZIP file. Under "Destination", you set where the files end up.
3. MarkdownCraft labels each file:
   - "New": The file is added unchanged.
   - "Added as ...": That name already exists there. The file is added under the next free name, for example "Recipes 2". If a folder with subpages is added and gets the same name, the links inside stay intact.
   - "Stays out": MarkdownCraft doesn't accept this kind of file, or its path leads outside the folder.
4. Click "Import files".

MarkdownCraft accepts Markdown and text, handwritten notes, images, videos, audio, and PDFs. Existing pages are never overwritten.

- You can only pick a whole folder on this computer. On tablet and phone, put it in a ZIP file first.
- A ZIP export from MarkdownCraft can be imported again this way, see [[export#export|Export]].
