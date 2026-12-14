---
title: Search and jump
icon: 🔎
reihenfolge: 40
---
Quick search lets you find any page, any text, and any command in a single field. On top of that there's search within the open page, the outline, and back and forward like in a browser.

## Quick search
<!-- deckt: befehl:navigation.palette -->

Quick search finds pages by title, passages in the text of all pages, and all commands.

Press `Mod+K` or click "Search" at the top of the sidebar. Then type what you're looking for. Use the arrow keys to pick a result, Enter to open it, and Esc to close the field. When the field is empty, you see the pages you had open most recently.

<!-- bild: schnellsuche | Quick search with the groups Pages, Content, and Commands -->

```beispiel
> [!tip] Commands only
> In quick search, type `>` first and you'll see only commands. Try `> dark`.
```

- If you've selected something in the text, `Mod+K` creates a link there. Without a selection, it opens quick search.
- Without an open workspace, quick search finds only commands.

## Open page
<!-- deckt: befehl:navigation.seiteOeffnen -->

With `Mod+P` you open a search that looks only at page titles. That's handy when you already know which page you want. In Commands, the entry is called "Open page".

## Commands
<!-- deckt: befehl:navigation.befehle -->

With `Mod+Shift+P` you see all of MarkdownCraft's commands in a list, each with its shortcut. Only commands that work right now show up. You get the same list if you type `>` first in quick search.

You can also search for other words: `> zoom` finds the font size and `> fulltext` finds search in folder.

## Find in folder
<!-- deckt: befehl:navigation.suchenOrdner -->

This searches the text of every page in the workspace. For each match you see a snippet. Click it to open the page at the right spot.

Press `Mod+Shift+F` or choose "Find in folder" in the page menu (three dots at the top right).

- Matches in the title, in tags, and in headings rank above matches in the rest of the text.
- Typing the beginning of a word is enough. The search forgives small typos, and you can find umlauts with ae, oe, ue, and ss.

## Find and replace
<!-- deckt: befehl:bearbeiten.suchen, befehl:bearbeiten.weitersuchen, befehl:bearbeiten.zuruecksuchen -->

With `Mod+F` you search for text on the open page and replace it if you like. In Commands, the entry is called "Find on page".

<!-- bild: suchen-ersetzen | Search bar with the replace field expanded and a match count -->

- Press Enter to jump to the next match, `Shift+Enter` for the previous one, and Esc to close the search.
- With `Mod+G` you jump to the next match and with `Mod+Shift+G` to the previous one, even while you're writing in the text. In Commands they're called "Find next" and "Find previous". If the search is closed, both open it just like `Mod+F`.
- The arrow in front of the search field opens the "Replace with" field with "Replace" and "Replace all". In that field, Enter replaces the current match and `Mod+Enter` replaces all matches.
- The "Match case", "Whole word", and "Regular expression" toggles let you search more precisely.
- In Read view you can only search, not replace. In Source view, `Mod+F` opens the source search.

## Outline
<!-- deckt: befehl:ansicht.gliederung -->

The outline shows all the headings of the page to the right of the text. The section you're currently reading is highlighted.

Click the list icon in the page header or press `Mod+Shift+L`. In Commands, the entry is called "Toggle outline". If the header is tight, you'll find "Outline" in the page menu.

Click a heading to jump to that section. The section also appears at the end of the address, so you can share it that way.

```beispiel
## Getting there
### By train
## Accommodation
```

You can set whether the outline is always visible in Settings, in the "Appearance" tab under "Outline".

## Back and forward
<!-- deckt: befehl:navigation.zurueck, befehl:navigation.vor -->

Just like in a browser, you go back to the previous page and forward again. Use `Mod+[` or `Mod+]` for that. If you're not currently typing in the text or in a field, Alt+Left Arrow and Alt+Right Arrow work too. In Commands, the entries are called "Back" and "Forward".

The browser's Back and Forward buttons work the same way.

## Share an address
<!-- deckt: befehl:datei.linkKopieren -->

<!-- ausgabe: pro -->
Every page has its own address. You can share it or save it as a bookmark, and after reloading you're back in the same spot. On another device with the same storage, the address opens the same page.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Every page has its own address. You can share it or save it as a bookmark, and after reloading you're right back where you were.
<!-- /ausgabe -->

In the page menu or in the menu of the row in the page tree, choose "Copy link". In Commands, the entry is also called "Copy link". For a specific section, click the heading in the outline. Then the section appears at the end of the address as `#`, and you copy it from the browser bar at the top.

The address consists of the storage, the identifier of the workspace, and the path of the page without `.md`. Umlauts stay readable, spaces become `_`. On top of that come `#anchor` for a section and `?ansicht=lesen` or `?ansicht=quelltext` when the view differs from the one used when opening.

```beispiel
`/lokal/<workspace>/Projects/Trip_to_Cologne?ansicht=lesen#arrival`
```

Terms and Settings have their own addresses too. You reach the Terms page at `/<storage>/<workspace>/~begriffe`, and Settings, for example, at `/~einstellungen/editor`.
