---
title: Settings
icon: ⚙️
reihenfolge: 75
---
<!-- ausgabe: pro -->
In Settings you find everything in one place, split into tabs. Every setting takes effect right away and is saved in this browser or in the app on this computer.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
In Settings you find everything in one place, split into tabs. Every setting takes effect right away and is saved in this browser.
<!-- /ausgabe -->

## Open Settings
<!-- deckt: befehl:ansicht.einstellungen -->

Press `Mod+,` or click "Settings" at the bottom of the sidebar. You can also click "All settings" in the "Appearance" window or choose "Settings" in Commands.

<!-- bild: einstellungen-editor | Settings with the tabs on the left and the Editor tab on the right -->

On the phone, the tabs appear as icons in a row at the top, and the name of the open tab appears as a heading below. Most tabs have their own address, for example `/~einstellungen/editor`.

## The tabs

<!-- deckt: -->

- Under **Appearance** you find everything from the "Appearance" window. There's also "System light" and "System dark", "Sidebar" (show the page tree on the left), "Sidebar width", "Outline" (show headings to the right of the text), and "Readable line length". Double-click the slider to set a page with an adjusted width back to this length. The default is 80 characters.
- Under **Editor** you find "View on open" (Edit or Read), "Toolbar", "Status bar", "Reading speed", "Suggest links", and "Drawing app". "Reading speed" sets how many words you read in a minute. The status bar then calculates the reading time. "Suggest links" offers MarkdownCraft known page titles and terms as a link while you write. "Drawing app" is where you enter the address of your own installation. If the field is empty, MarkdownCraft uses the built-in one.
<!-- ausgabe: pro -->
- Under **Save** you set "Auto-save" with its "Delay", from 0.3 to 10 seconds after the last input. The default is 0.8 seconds. Below that, you can set something different for each storage under "Per storage", see [[Save#auto-save|Auto-save]]. Under "Offline" you set what MarkdownCraft saves for on the go, see [[Offline]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under **Save** you set "Auto-save" with its "Delay", from 0.3 to 10 seconds after the last input. The default is 0.8 seconds. Below that, you can set something different for each storage under "Per storage", see [[Save#auto-save|Auto-save]].
<!-- /ausgabe -->
- Under **Files** you find "Folder for attachments", "Show all files", "Large files in source", "Very large files in excerpts", "SVG files as block", and "Entries on the start page". The folder for attachments is relative to the page, the default is `assets`, and `{page}` stands for the file name without the extension. "Show all files" also shows images and other files in the page tree. "Large files in source" sets the size at which a file opens in source. The default is 2 MB. "SVG files as block" lets you choose up to which size an attached or inserted SVG file becomes an SVG graphic whose code you edit in the page. Larger ones stay images, and with "Never" every one stays an image. The default is 256 KB, see [[Images and media#insert-and-store-files|Insert and attach files]]. "Entries on the start page" sets how many recently opened entries you see per storage: 3, 5, 10, or 20. The default is 5, and you see the rest with "Show all".
<!-- ausgabe: pro -->
- Under **Language and voice** you choose the translator, its fallback, and the target language, plus the voice for reading aloud, up to three more voices, the speed, and read-along, see [[Translate and read aloud#settings|Settings]].
- Under **Print** you find "Page margins", "Font size in print", and "Page numbers" for printing and PDF, plus "PDF in browser up to" and, if there is more than one option, "Create PDF", see [[Export and print#export-pdf|Export PDF]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- Under **Print** you find "Page margins", "Font size in print", and "Page numbers" for printing and PDF, plus "PDF in browser up to", see [[Export and print#export-pdf|Export PDF]].
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- Under **Connections** you see the services on your home network, see [[Storage and workspaces#connections|Connections]].
<!-- /ausgabe -->
- Under **Shortcuts** you find all keyboard shortcuts with a search field.
- Under **Info** you find the version, where the open workspace is located, whether MarkdownCraft is ready offline, and the licenses.

## Reset

<!-- deckt: -->

At the bottom of the Appearance, Editor, Save, Files, and Print tabs, you'll find "Reset all settings". After you confirm, all settings go back to their default values. Your pages stay unchanged.

## Licenses

<!-- deckt: -->

MarkdownCraft includes building blocks from other projects. Here's how to see which ones they are and which license they use:

1. Open Settings with `Mod+,`.
2. Switch to the "Info" tab.
3. Click "Licenses".

<!-- ausgabe: pro -->
The building blocks are grouped: App interface, PDF typesetting in the browser, sync service, and, in the app for the computer, Desktop app as well. Expand a group and you'll see every building block with its name, version, and license, and you can search within it. When you expand a building block, you see the full license and notice texts. For licenses that require the source code, there's a link to exactly that version of the source code.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
The building blocks are in two groups: App interface and PDF typesetting in the browser. Expand a group and you'll see every building block with its name, version, and license, and you can search within it. When you expand a building block, you see the full license and notice texts. For licenses that require the source code, there's a link to exactly that version of the source code.
<!-- /ausgabe -->
