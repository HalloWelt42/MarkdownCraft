---
title: View and appearance
icon: 🎨
reihenfolge: 70
---
Set colors, spacing, font, and width however you like reading best. Every change takes effect right away and stays saved.

## Three views
<!-- deckt: befehl:ansicht.wechseln, befehl:ansicht.bearbeiten, befehl:ansicht.lesen, befehl:ansicht.quelltext -->

You can view every page in three ways. In **Edit** you write. In **Read** you see the page without tools. In **Source** you see the file as it is.

There are three buttons for this in the top right of the page header. On the phone and when the header is tight, you'll find them at the top of the page menu. Press `Mod+Shift+M` to cycle through all three in turn. In Commands they're called "View: Edit", "View: Read", "View: Source", and "Switch view".

```beispiel
In the Source view, this sentence has **two asterisks** around the bold word.
```

- In the Read view you can't change anything by accident. A click on a link opens it right away.
- The source shows the Markdown with the front matter. What you change there is picked up by MarkdownCraft when you switch back to Edit.
- Large files open in Source right away so nothing lags.
- With very large files, such as logs of hundreds of MB, MarkdownCraft only loads the part you are reading. The slider at the top takes you to any position. To change something, tap "Load all" at the top right. In search, files over 5 MB only appear by title.
- Which view pages open in, you set in Settings under the "Editor" tab in "View on open".

## Appearance
<!-- deckt: befehl:ansicht.darstellung -->

In the "Appearance" window you set everything that determines how things look: color scheme, density, font, font size, text width, and language. Below that, "All settings" takes you to Settings.

Click "Appearance" at the bottom of the sidebar, or choose "Appearance" in the commands. In Help, the icon with the palette in the top right opens the same window.

<!-- bild: darstellung-fenster | Appearance window above the sidebar with color swatches, density, font, font size, and text width -->

You'll find the same thing in Settings under the "Appearance" tab. There you can also choose the color schemes for "System light" and "System dark".

## Color scheme
<!-- deckt: befehl:ansicht.schema.hell, befehl:ansicht.schema.creme, befehl:ansicht.schema.warm, befehl:ansicht.schema.sepia, befehl:ansicht.schema.dunkel, befehl:ansicht.schema.darcula, befehl:ansicht.schema.nacht -->

There are seven color schemes, each with a small preview. The light ones are Light, Cream, Warm, and Sepia; the dark ones are Dark, Darcula, and Night.

Pick the scheme in the "Appearance" window under "Color scheme". In Commands they're called things like "Color scheme: Sepia" or "Color scheme: Night". The fastest way is Quick search: `Mod+K` and then `> sepia` or `> dark`.

## System
<!-- deckt: befehl:ansicht.schema.system -->

With "System", MarkdownCraft follows your device's setting. If it's set to light, MarkdownCraft uses a light scheme; otherwise a dark one. You choose which two schemes those are.

In the "Appearance" window, pick the "System" tile, or in Commands choose "Color scheme: System". You set the two schemes in Settings (`Mod+,`) in the "Appearance" tab under "System light" and "System dark".

By default, "System" is set to Light and Dark. If you prefer Night in the evening, set "System dark" to Night.

## Density
<!-- deckt: befehl:ansicht.dichte.dicht, befehl:ansicht.dichte.standard, befehl:ansicht.dichte.sparsam -->

Density controls how much space there is between things: spacing, line height, and the size of bars.

- **Compact** saves space and always shows all tools, such as the buttons in the page tree.
- **Default** is in between.
- **Spacious** leaves plenty of room and only shows small tools like shortcuts and the plus button when you hover over them with the mouse.

Pick the density in the "Appearance" window under "Density" or in Commands, for example "Density: Spacious". On tablet and phone you can't hover over things with a mouse, so there the tools always stay visible even in Spacious.

## Font
<!-- deckt: befehl:ansicht.schrift.sans, befehl:ansicht.schrift.serif, befehl:ansicht.schrift.mono -->

<!-- ausgabe: pro -->
In the "Appearance" window, you pick the font for your page text under "Font": Sans, Serif, or Mono. In Commands they're called "Font: Sans", "Font: Serif", and "Font: Mono"; in the app they're in the View menu under Appearance and Font. The interface stays in Sans, and code is always in Mono.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
In the "Appearance" window, you pick the font for your page text under "Font": Sans, Serif, or Mono. In Commands they're called "Font: Sans", "Font: Serif", and "Font: Mono". The interface stays in Sans, and code is always in Mono.
<!-- /ausgabe -->

## Font size
<!-- deckt: befehl:ansicht.schriftGroesser, befehl:ansicht.schriftKleiner, befehl:ansicht.schriftStandard -->

The font size lets you make text and the interface larger or smaller together. Nothing gets cut off. The default is 17 px on the computer and phone, and 20 px on the tablet. Values from 13 to 26 px are possible. Until you set something, the device's default applies.

Press `Mod+=` or `Mod++` to increase the font size, `Mod+-` to decrease it, and `Mod+0` to return to the device's default. In the "Appearance" window you can use Minus, Plus, and "Default". In Commands the entries are called "Increase font size", "Decrease font size", and "Default font size".

- With a large font, the sidebar and outline overlap the text sooner so it stays wide enough.
- If there isn't enough room in the page header, storage status, appearance, outline, and comments move into the side menu, see [[#narrow-header|Tight header]].

## Text width
<!-- deckt: befehl:ansicht.breite.schmal, befehl:ansicht.breite.normal, befehl:ansicht.breite.breit, befehl:ansicht.breite.voll -->

The text width determines how wide the text column can get at most: Narrow, Normal, Wide, or Full. Narrow columns read more calmly; Full is good for large tables. This width applies to all pages that don't have their own width.

Choose the width in the "Appearance" window under "Text width" or in Commands, for example "Text width: Wide".

## Language
<!-- deckt: befehl:ansicht.sprache.system, befehl:ansicht.sprache.de, befehl:ansicht.sprache.en -->

MarkdownCraft is available in German and English. At first the language is set to "System": MarkdownCraft then takes the first language your browser or device offers. If neither of the two is among them, MarkdownCraft appears in English.

<!-- ausgabe: pro -->
Choose the language in the "Appearance" window under "Language", in Commands ("Sprache: Deutsch", "Sprache: English"), or in the app under View > Appearance and Language. Each language is listed there in its own name, so you can find it even if you can't read the other one.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Choose the language in the "Appearance" window under "Language" or in the commands ("Language: Deutsch", "Language: English"). Each language is listed there in its own name, so you can find it even if you can't read the other one.
<!-- /ausgabe -->

- After switching, MarkdownCraft reloads so that all menus and text appear in the new language. If something hasn't been saved yet or a dialog is open, MarkdownCraft lets you know. Then you save or close the dialog and choose the language again.
- Help, dates and times, numbers, and sorting also follow the language.
- Your pages stay as they are. The language only changes the interface.

## Width per page
<!-- deckt: befehl:ansicht.volleBreite -->

Each page can have its own width. Open the side menu with the three dots at the top right and choose one of these options under "Width":

- The first entry is named after your text width from Appearance, so "Narrow", "Normal", or "Wide". That width then applies to the page again.
- "Full" takes the entire width of the window.
- "Custom" lets you drag the width yourself, see [[#custom-width|Custom width]].

With the command "Toggle full width" you switch the open page between "Full" and your text width.

<!-- ausgabe: pro -->
- The width applies only to this page. MarkdownCraft remembers it in this browser or in the app on this computer; the file stays unchanged. It is preserved when you rename or move the page.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- The width applies only to this page. MarkdownCraft remembers it in this browser; the file stays unchanged. It's kept when you rename or move the page.
<!-- /ausgabe -->
- Pages you haven't chosen a width for follow the text width from Appearance, even if you change it later.

## Custom width
<!-- deckt: befehl:ansicht.breiteAngepasst -->

With "Custom", a page gets its own width, which you adjust with a slider at the top edge. The slider ranges from a narrow column to full width, that is, as wide as "Full".

In the page menu (three dots at the top right), choose "Custom" under "Width". In Commands it's called "Toggle custom width".

- The slider appears as a thin bar below the header. On a computer it shows up when you move the mouse to the top edge of the page. On a touch device, tap the top edge. It's also visible briefly after you open the page.
- When you drag one of the two handles, both sides change equally and the text stays centered. The bar shows the width in characters per line.
- Double-click a handle to reset the width to the readable line length.
- With the keyboard, press Tab to move to a handle. Arrow out and arrow up make the page wider, arrow in and arrow down make it narrower. Page up and page down move in large steps, Home and End jump to the limits.
- When you open the sidebar or the outline, there's less room. The page then only gets narrower if it no longer fits otherwise. Close them again and the page returns to your width.
- You set the readable line length in Settings, in the "Appearance" tab under "Readable line length". The default is 80 characters.
- On the phone, the page is as wide as the screen anyway. That's why "Custom" is missing there. Print and PDF have their own width and aren't affected.

## Sidebar
<!-- deckt: befehl:ansicht.leiste -->

The sidebar on the left holds search, terms, handwriting, favorites, and the page tree; at the bottom are Appearance, Settings, and Help. If you only want to write, you can hide it.

Press `Mod+Shift+B` or click the icon at the top left in the bar or in the page header. In Commands, the entry is called "Toggle sidebar".

You drag the width at the right edge of the bar. You can also set it in Settings, in the "Appearance" tab under "Sidebar width".

## Focus mode
<!-- deckt: befehl:ansicht.fokus -->

In focus mode you only see your text. The sidebar, outline, toolbar, and status bar disappear, and the page header recedes. Tags, subpages, and links to this page come back when you leave focus mode.

Press `Mod+Alt+Enter` or open the page menu with the three dots at the top right and choose "Focus mode" under "View". In Commands it's called "Toggle focus mode". Press Esc or the same shortcut to leave focus mode again.

- On a computer, the header appears as soon as you move the mouse to the top edge. On a tablet it stays faintly visible so you can reach the page menu.
- All paragraphs except the one you're writing in turn faint. You turn this off in Settings, in the "Editor" tab under "Dim paragraphs in focus mode". In Read and Source, everything stays bright.
- If you bring back the sidebar or the outline, say with `Mod+Shift+B`, focus mode ends.
- MarkdownCraft remembers focus mode. So the next page opens in focus mode too.
- On a handwriting page, there's no focus mode. When you return to a page with text, it applies again.

## Typewriter mode
<!-- deckt: befehl:ansicht.schreibmaschine -->

With typewriter mode, the line you're writing on stays in the middle of the window. As you type, the text scrolls gently upward, like paper in a typewriter, and your eyes stay in one place.

Press `Mod+Alt+S` or choose "Typewriter mode" under "View" in the page menu. In Commands it's called "Toggle typewriter mode".

- It works while editing and in source. In Read mode you scroll freely.
- There's more room at the top and bottom of the page, so the first and last lines can reach the middle too.
- If the on-screen keyboard is open on a tablet, the line scrolls to the middle of the part the keyboard leaves free.
- When you click, type, or scroll yourself, the page stays put until you keep writing.
- Focus mode and typewriter mode work separately or together, and MarkdownCraft remembers both.

## Copying handwriting
<!-- deckt: befehl:ansicht.abschreiben -->

To type up handwriting, split the screen. The handwriting sits on top or on the left as a template, with your page below it or next to it. You scroll each one on its own, and a yellow ruler shows you the template line you're on.

Tap the icon with the reading person at the top of the page or choose "Copy from handwriting" in the page menu. In Commands it's called "Toggle copy mode". The first time, you pick the template: a sheet, a stack, or a notebook. Click its name above the template to switch later.

- Stacked, the template is on top. With fixed writing line, the line you're typing on always stays right below the yellow writing edge, and the text scrolls on beneath it, like taking notes at school.
- Side by side is available on a computer when the window is wide enough. Use the arrows on the divider to swap sides, and drag the divider to share the space.
- With "Follow", the ruler moves down one line for every new line in your text, and the template scrolls along. You don't have to reach into the template.
- `Alt` with arrow up or down moves only the ruler, and your cursor stays where it is. The arrows at the bottom left do the same, and tapping a line in the template puts the ruler there.
- The ruler skips empty lines. At the end of a sheet in a stack or notebook it moves on to the next sheet.
- Use minus and plus to zoom the template, and the button next to them turns the ruler off.
- There's no split view on a phone. MarkdownCraft remembers the kind of split, the size, and the switches.

## Tabs
<!-- deckt: befehl:ansicht.tabs -->

With tabs you have several pages at hand at once and switch between them with a click. The tabs sit in a bar above the page.

You turn them on in Settings (`Mod+,`) in the "Editor" tab with "Open pages in tabs". In Commands the entry is called "Toggle opening pages in tabs". Tabs are off to start, and there are none on the phone.

- You open a page in a new tab with a click of the mouse wheel or with `Mod` and a click - in the page tree, among the favorites, and while reading also on a link. While editing, `Mod` and a click opens a link as usual; there you use the mouse wheel.
- In the menu of a line in the page tree and in the context menu of a link, this is "Open in new tab".
- All other ways, such as a click in the page tree, Quick search, or Back, open the page in the tab you're in.
- A tab closes with the cross, with a click of the mouse wheel, or with Delete when it has focus. If you close the tab of the open page, the tab next to it comes up.
- You change the order by dragging a tab sideways. With a finger, hold it briefly first. Esc cancels the drag.
- MarkdownCraft remembers the tabs for each workspace, even after reloading. If you rename or move a page, its tab moves along, even if tabs are currently off. If you put it in the Trash, its tab disappears too. If a page no longer exists when you reopen the workspace, its tab is missing as well.
<!-- ausgabe: pro -->
- If someone renames or moves a page on another device, its tab moves along too. If a page disappears in some other way, for example into the Trash there or in the file manager, its tab closes, and a message tells you which one. The page you currently have open stays put.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- If a page disappears in some other way, for example in the file manager, its tab closes, and a message tells you which one. The page you currently have open stays put.
<!-- /ausgabe -->
- If a page can't be opened, the open page stays put, and MarkdownCraft tells you what went wrong.
- Only the page you see is open. When you switch tabs, MarkdownCraft saves first. If automatic saving is off, MarkdownCraft asks, and a dot on the tab shows that something isn't saved yet.
- In focus mode, the bar with the page header steps back.

## Toolbar and status bar
<!-- deckt: befehl:ansicht.statusleiste -->

The toolbar is a fixed bar above the text with all the formats, see [[Writing#toolbar|Toolbar]]. The status bar shows at the bottom edge how many words and characters the page has and roughly how long it takes you to read it, for example "4 minutes read time". On very short pages it says "under 1 minute read time", and on an empty page no read time is shown. Words in code and formulas count too.

You turn both on and off in Settings (`Mod+,`) in the "Editor" tab, or in Commands with "Toggle toolbar" and "Toggle status bar". You can also see the word and character count without the status bar at the bottom of the page menu.

MarkdownCraft calculates reading time at 200 words per minute. If you read faster or slower, you can set 150, 250, or 300 words per minute under "Reading speed" in the same tab. This only applies when the status bar is on.

## Narrow header
<!-- deckt: -->

<!-- ausgabe: pro -->
If not everything fits in the page header, for example on the phone or with a large font, the network, storage status, appearance, outline, and comments move into the page menu. The header keeps the button for the sidebar, the house, the path, and the page menu. Nothing gets cut off.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
When not everything fits in the page header, for example on the phone or with large text, storage status, appearance, outline, and comments move into the page menu. The header keeps the sidebar button, the home icon, the path, and the page menu. Nothing gets cut off.
<!-- /ausgabe -->

- If there's still not enough room for the page title, for example at 320 px with the largest font, the house also moves into the page menu. "Go to start page" then appears at the very top of the page menu.
- If it gets even tighter, the path shows only the title of the open page, without the three dots before it. You can then reach the pages above it via the sidebar.
<!-- ausgabe: pro -->
- A small dot on the page menu indicates that there's something to know about. It's gray while saving is in progress, when there's no network, or when something is queued. It's in the accent color for "Not saved", "Sign in", "New version", or "to resolve", and red for an error or conflict. When everything is saved and connected, there's no dot.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- A small dot on the page menu shows that there's something to know. It's gray while saving is in progress. It's in the accent color for "Not saved" or "New version", and red for an error or conflict. When everything is saved, there's no dot.
<!-- /ausgabe -->
<!-- ausgabe: pro -->
- At the top of the page menu you'll then see, depending on the situation, "Go to start page", "Offline", the storage status, and buttons like "Save" or "Resolve", and below that appearance, "Outline", and "Comments". Tap a status and MarkdownCraft will tell you the cause.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- At the top of the page menu you'll then see, depending on the situation, "Go to start page", the storage status, and buttons like "Save" or "Resolve", and below that View, "Outline", and "Comments". Tap a status and MarkdownCraft tells you the cause.
<!-- /ausgabe -->
- MarkdownCraft measures whether it's tight based on the header itself, at every font, density, and window width. As soon as there's room again, for example when you rotate the device to landscape, everything is back in the header.

## Notifications
<!-- deckt: -->

Notifications appear at the bottom center, or next to a fixed sidebar in the middle above the text. They never cover buttons. When a window, menu, or bar is open, they end a bit higher up and leave room at the bottom for notifications.

- If space runs out at the bottom - for example on the phone in landscape or with large text - you see only the newest notification in full, with "2 more notifications" above it. Tapping that shows them all; "Show less" or Esc collapses them again.
- Grouped notifications don't disappear, and neither do the ones under the pointer. That way "Undo" never expires without you noticing.
- If even the newest notification is too long for the space, only its text scrolls. "Undo" and the close button stay visible.
- Tab also gets you to the notifications from an open window, for example to choose "Undo".
