---
title: Settings
icon: ⚙️
reihenfolge: 75
---
<!-- ausgabe: pro -->
In Settings you'll find everything in one place, organized into tabs. Each setting takes effect immediately and is saved in this browser or in the app on this computer.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Settings keeps everything in one place, split into tabs. Every setting takes effect right away and is saved in this browser.
<!-- /ausgabe -->

## Open settings
<!-- deckt: befehl:ansicht.einstellungen -->

Press `Mod+,` or click "Settings" at the bottom of the sidebar. You can also click "All settings" in the "Appearance" window or choose "Settings" from the commands.

<!-- bild: einstellungen-editor | Settings with the tabs on the left and the Editor tab on the right -->

On the phone, the tabs appear as icons in a row at the top, and the name of the open tab appears as a heading below. Most tabs have their own address, such as `/~einstellungen/editor`.

## The tabs

<!-- deckt: -->

- Under **Appearance** you'll find everything from the "Appearance" window. Added are "System light" and "System dark", "Sidebar" (show the page tree on the left), "Sidebar width", "Outline" (show headings to the right of the text) and "Readable line length". With a double-click on the slider, you restore a page with an adjusted width to this length. The default is 80 characters.
- Under **Editor** you'll find "View on open" (Edit or Read), "Toolbar", "Status bar", "Reading speed", "Suggest links" and "Drawing app". With "Reading speed" you set how many words you read in a minute. The status bar then calculates the reading time. With "Suggest links", MarkdownCraft offers known page titles and terms as links while you write. With "Drawing app" you enter the address of your own installation. If the field is empty, MarkdownCraft uses the built-in one.
<!-- ausgabe: pro -->
- Under **Save** you set "Auto-save" with the "Delay", from 0.3 to 10 seconds after the last input. The default is 0.8 seconds. Below that you can set something different for each storage under "Per storage", see [[Save#auto-save|Auto-save]]. Under "Offline" you set what MarkdownCraft saves for on the go, see [[Offline]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under **Save** you set "Auto-save" with its "Delay", from 0.3 to 10 seconds after the last input. The default is 0.8 seconds. Below that, you can set something different for each storage under "Per storage", see [[Save#auto-save|Auto-save]].
<!-- /ausgabe -->
- Under **Files** you'll find "Folder for attachments", "Show all files", "Large files in source", "SVG files as block" and "Entries on the start page". The folder for attachments applies from the page on, the default is `assets`, and `{seite}` stands for the file name without the extension. With "Show all files" you also see images and other files in the page tree. With "Large files in source" you set at which size a file opens in source. The default is 2 MB. With "SVG files as block" you choose up to which size a stored or inserted SVG file becomes an SVG graphic whose code you edit in the page. Larger ones stay images, with "Never" every one. The default is 256 KB, see [[Images and media#insert-and-store-files|Insert and store files]]. With "Entries on the start page" you choose how many recently opened entries you see per storage, 3, 5, 10 or 20. The default is 5, you see the rest with "Show all".
<!-- ausgabe: pro -->
- Under **Print** you'll find "Page margins", "Font size in print" and "Page numbers" for printing and PDF, plus "PDF in browser up to" and, if there's more than one possibility, "Create PDF", see [[Export and print#export-pdf|Export PDF]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under **Print** you find "Page margins", "Font size in print", and "Page numbers" for printing and PDF, plus "PDF in browser up to", see [[Export and print#export-pdf|Export PDF]].
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- Under **Connections** you see the services on your home network, see [[Storage and workspaces#connections|Connections]].
<!-- /ausgabe -->
- Under **Shortcuts** you'll find all keyboard shortcuts with a search field.
- Under **Info** you'll find the version, where the open workspace is located, whether MarkdownCraft is ready offline, and the licenses.

## Reset

<!-- deckt: -->

At the bottom of the tabs Appearance, Editor, Save, Files and Print is "Reset all settings". After a confirmation prompt, all settings get their default values back. Your pages remain unchanged.

## Licenses

<!-- deckt: -->

MarkdownCraft includes building blocks from other projects. Here's how to see which ones they are and under which license they're released:

1. Open Settings with `Mod+,`.
2. Switch to the "Info" tab.
3. Click "Licenses".

<!-- ausgabe: pro -->
The building blocks are grouped: app interface, PDF typesetting in the browser, sync service, and - in the app for the computer - additionally the desktop app. Expand a group and you'll see every building block with its name, version, and license, and you can search within it. If you expand a building block, you'll see the full license and notice texts. For licenses that require the source code, there's a link to that exact version of the source code.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
The building blocks are in two groups: app interface and PDF typesetting in the browser. Expand a group and you'll see every building block with name, version, and license, and you can search within it. Expand a building block to see the full license and notice texts. For licenses that require the source code, there's a link to that exact version of the source code.
<!-- /ausgabe -->
