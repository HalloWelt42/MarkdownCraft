---
title: Images and media
icon: 🖼️
reihenfolge: 7
kapitel: schreiben
---
MarkdownCraft stores images, videos, audio files, PDFs, and other files as an attachment next to the page. The page itself only contains a link to the file, and the file stays a perfectly normal file in the folder.

## Image

<!-- deckt: slash:medien-bild, format:Bild -->

The fastest way is to drag an image into the window or insert it with `Mod+V`. You can also type `/image` or pick the image via the plus sign to the left of the block or in the toolbar under "Insert". MarkdownCraft saves the file in the attachments folder and shows the image right away.

Here's how an image looks in the file:

```markdown
![Harbor in the evening](assets/hafen.jpg "width=60; align=center; caption=The harbor shortly after sunset")
```

- The square brackets hold the alt text, the round parentheses hold the path to the file.
- The title in quotes holds width, alignment, and caption. Anything that matches the default isn't listed. Without a width, the image appears at its own size, at most as wide as the text, and centered.
- An image in the middle of a sentence appears as large as the text, as long as it has no width.

## Image size and alignment

<!-- deckt: format:Bild -->

Click the image. In the bar above it, choose 25 %, 50 %, 75 %, 100 %, or the original size under "Size". You can set the size freely using the handles in the corners; the aspect ratio stays the same. Left, center, or right: you pick those in the bar too. On a tablet, tap the image and drag a handle with your finger.

<!-- bild: bild-auswahl | selected image with the bar above it and handles in the corners -->

- The width is a percentage, from 5 to 100: of the text width in the text, of the cell in a table, of the column in columns. An image never gets wider than its space. MarkdownCraft saves the width as soon as you choose a value or let go, for example as `width=60`.
- Original size removes the width again. The image then appears at its own size, at most as wide as its space.
- A centered image grows toward both sides as you drag.
- If an image is so small that four handles would cover it, a single handle appears next to its bottom corner. You can't make an image narrower than 32 pixels.
- With Undo, you revert a size change in one step.
- A selected image sits on a calm gray surface; the bar and handles show the selection. While reading, there's neither bar nor handles.
- You set the size of an image in the middle of a sentence or in a table cell the same way: click it, choose a step under "Size", or drag a handle. Instead of the original size there's the text size. It removes the width, and the image is as tall as the text again.
- MarkdownCraft also understands `<img src="..." width="300">` from other programs. As soon as the image changes, it's stored in the file using the image syntax with `width=300px`; if you choose a size or drag, it becomes a percentage.

## Caption and alt text

<!-- deckt: format:Bild -->

The caption appears visibly below the image. The alt text describes the image for people who have it read aloud.

Click the image and choose "Caption" or "Alt text" in the toolbar. You can also click an existing caption directly.

- For the caption, you confirm with Enter. For the alt text, use `Mod+Enter`, because it may span several lines. Press Esc to cancel.
- When you insert an image, MarkdownCraft uses the file name without the extension as the alt text.
- In the file, the caption is stored as `caption=...` and always comes last in the title. It may contain semicolons too.

## Replace and download an image

<!-- deckt: format:Bild -->

You can put a different image in the same spot without readjusting size, alignment, and text. Click the image, choose "Replace" in the toolbar, and pick a new file. "Download" saves the file, and "Delete" removes the image from the page.

- The new file goes into the attachments folder like any other, and the link then points to it.
- For sketches and drawings, the stylus for editing appears instead of "Replace".

<!-- ausgabe: pro -->
## Save an image from the web with the page

<!-- deckt: format:Bild -->

An image that exists in the page only through its address on the web (`https://...`) can be brought to you with a single click. Click the image and choose "Save with page" in the toolbar (cloud with an arrow). MarkdownCraft downloads the image into the attachments folder, and the page then shows the path to the file instead of the address. That way the image stays put, even if the page disappears from the web or you work offline.

```markdown
![Lighthouse](https://bilder.beispiel.org/leuchtturm.jpg "width=60")
![Lighthouse](assets/leuchtturm.jpg "width=60")
```

- Alt text, size, alignment, and caption stay as they were.
- With Undo, the address on the web is back. The file stays in the folder.
- If the same image is already in the attachments folder, MarkdownCraft uses that file and doesn't create a second one. Otherwise the rule for names applies: if the name already exists, MarkdownCraft appends `-1`, `-2`, and so on.
- MarkdownCraft only accepts images as PNG, JPEG, GIF, WebP, AVIF, and BMP. It doesn't fetch SVG graphics from the web, because they can contain scripts.
- By default, MarkdownCraft accepts images up to 25 MB and waits up to 30 seconds for the image's server. Both limits can be changed, for the browser in the sync service and for the app in its configuration.
- MarkdownCraft checks whether it really is an image by looking at the file itself, not just at what the server says about it.
- If something goes wrong, a message says why, for example if the server reports an error or there's no image at that address. The image then stays at its address on the web.
- In the app, MarkdownCraft fetches the image itself. In the browser, the sync service does it, because browsers aren't allowed to read images from other sites. Without a network, without a sync service, or on a page without a folder, the button is dimmed, and its hint says what's missing.
<!-- /ausgabe -->

## Full-screen image

<!-- deckt: format:Bild -->

Double-click the image or use "Full screen" in the toolbar to see it large in the whole window. In Read view, a single click or tap is enough. Click again, press Esc, or use "Close" to go back.

## Insert and store files

<!-- deckt: format:Bild, format:PDF, format:Anhang, format:Video, Audio -->

The fastest way to get files into a page is to drag them into the window and drop them where you want them. A line shows where they'll land. If you drop them between two columns, they get a column of their own. Copied images or files you insert with `Mod+V`. MarkdownCraft recognizes what a file is from its extension or file type.

- MarkdownCraft displays images, videos, audio files, and PDFs right away in a fitting way; everything else becomes an attachment.
- An SVG file becomes an SVG graphic whose code you can edit in the page. MarkdownCraft strips scripts and formats the code. If the file is larger than the size set under "SVG files as block" in Settings > Files (the default is 256 KB), it stays an image. It also stays an image if it shows something that an SVG graphic in the page would skip, such as parts from other files or from the internet. If there's no readable graphic inside, it goes into the page as an attachment. A message then tells you why.
- Sketches and drawings stay files. That also applies to an SVG file you pick with `/image` or drag into a table cell.
- You can also insert several files at once. They appear in their order.
- Images that exist only as data in the clipboard, for example from a web page, are also saved by MarkdownCraft as a file. The page then shows a short link.
- When you copy text from an office program, an image of that text is often on the clipboard too. MarkdownCraft then inserts the text, not the image.

## Folder for attachments

<!-- deckt: format:Anhang -->

New files for a page go into the `assets` folder next to the page. You can set a different folder in Settings > Files under "Folder for attachments".

- The path is relative to the page. `{seite}` stands for the file name of the page without the extension. So `assets/{seite}` gives every page its own folder.
- If a file with that name already exists, MarkdownCraft appends `-1`, `-2`, and so on. Nothing is ever overwritten.
- If the field is empty, MarkdownCraft uses `assets` again.

## Video

<!-- deckt: slash:medien-video, format:Video, Audio -->

A video appears with a player right in the page. Drag the file into the window or type `/video`. You can also find the video via the plus sign on the left of the block and in the toolbar under "Insert".

```markdown
![Test drive](assets/probefahrt.mp4 "width=80")
```

- You set width and alignment the same way as for images: click the video, pick a size under "Size" or drag the corner handles, and choose Left, Center, or Right. Without a width, a video fills the column, which is 100%.
- The bar also has Replace, Download, and Delete.
- The extensions mp4, m4v, webm, ogv, and mov count as video.

## Audio

<!-- deckt: slash:medien-audio, format:Video, Audio -->

An audio file appears in the page with a player, for example a voice memo or a recording. Drag the file into the window or type `/audio`. You'll also find audio via the plus sign at the left of the block and in the toolbar under "Insert".

```markdown
![Voice memo Monday](assets/notiz.m4a)
```

- Audio has neither handles nor alignment. The bar offers Replace, Download, and Delete.
- The extensions mp3, wav, ogg, oga, m4a, aac, flac, opus, and weba count as audio.

## PDF

<!-- deckt: slash:medien-pdf, format:PDF -->

You can browse through a PDF right in the middle of the page. Drag the file into the window or type `/pdf`. You'll also find the PDF via the plus sign at the left of the block and in the toolbar under "Insert".

```markdown
![Floor plan](assets/grundriss.pdf "height=600")
```

- You drag the height using the handle at the bottom. MarkdownCraft saves it in pixels as `height=...`.
- To select the PDF, click the narrow header with the name. The bar then offers Open, Download, "Show as file", and Delete.
- With "Show as file", the PDF appears as an attachment with icon and name. The file itself stays the same.

## Attachment

<!-- deckt: slash:medien-datei, format:Anhang -->

Every other file appears as a card with icon and name. From there you open it or download it. Right after inserting, the size is shown too, but it isn't saved in the file.

Type `/file` or choose the attachment via the plus sign at the left of the block or in the toolbar under "Insert". If you drag a file into the window that isn't an image, video, audio, or PDF, it automatically becomes an attachment.

```markdown
[messwerte.csv](assets/messwerte.csv "anhang")
```

- In the file, an attachment is a paragraph with exactly one link and the title `anhang`. If the link sits in the middle of text, it stays a normal link.
- Double-click the card to open the file. Next to it are Open, Download, and Delete.
- For a PDF as an attachment, "Show as PDF" takes you back to the view for browsing.

## Embed

<!-- deckt: slash:medien-einbetten, format:Einbettung -->

<!-- ausgabe: pro -->
You can show content from a website right in the page, such as a video, a map, or a table. MarkdownCraft recognizes what kind it is from the address and writes it into the header, for example "Video" or "Map".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You can show content from a web page right inside the page, such as a video or a table. MarkdownCraft recognizes the type from the address and writes it into the head, for example "Video".
<!-- /ausgabe -->

Type `/embed` and enter the address in the field. You can also find this entry via the plus sign on the left of the block and in the toolbar under "Insert". Or paste an address into an empty paragraph and click the "Embed" button that appears next to it.

<!-- bild: einbetten-knopf | empty paragraph with a pasted address and the Embed button next to it -->

```markdown
[Website](https://beispiel.de/plan "embed; height=450")
```

- Only content that starts with `https://` is embedded. If MarkdownCraft doesn't recognize the address, it shows the page itself as a "Website".
- You resize the height by dragging the handle at the bottom. The bar shows "Open link", "Change link", "Show as link", and Delete.
- Offline, MarkdownCraft shows the link instead of the content and loads it again as soon as the connection is back.
- In the file it stays a link with the title `embed`. Other programs show it as a perfectly normal link.
<!-- ausgabe: pro -->
- Maps from openstreetmap.org appear as an image with the note "© OpenStreetMap contributors". The sync service assembles the image from a few map tiles the first time it's shown and stores it in the workspace. After that the page no longer loads anything from the internet. Use "Refresh map image" in the bar to fetch the image again, and click the image to open the map in a new tab. Without a sync service, a note with the link appears there instead.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## Cards from video archive and Cloud, images from image archive

<!-- deckt: slash:medien-dienstkarte-videoarchiv, slash:medien-dienstkarte-cloud-dateien, slash:medien-dienstkarte-bildarchiv, format:Karte aus einem eigenen Dienst -->

You can add a video from video archive or a file from Cloud to a page as a card. The card shows the image, the title, and a few details: for videos, length and channel; for files, type, size, and date. If a file has no image, such as a PDF, the card shows the icon for its type. Clicking it opens the item in the service in a new tab.

Type `/videoarchiv`, `/cloud` or `/bildarchiv` and search for a few words from the title. Use the arrow keys or a tap to pick a result, and Enter or "Insert" puts it in the page. If you already copied the address, paste it into an empty paragraph and click "As card", or, for an image from image archive, click "Embed". If the service has since been turned off in the sync service, a message tells you, and the link stays a link.

An image from image archive then sits with the page at full size, like an image you insert yourself. You drag it by the handles to make it bigger or smaller, align it, and give it a caption. It stays there even if you delete it in image archive. If a page still has an older card for an image, click "Embed as image" on the card.

```markdown
[Talk in the garden](https://tube.example.org/watch/aB3dE5fG7hJ) <!-- kt:vorschau -->
```

- In the file there's a normal link with the invisible link preview comment. Other programs simply show the link.
- The sync service fetches the title, details, and image once and stores them in the workspace under `.klartext/vorschau/`. Use "Refresh" on the card to fetch them again.
- Only the card's own service fetches new data. If it's turned off in the sync service or has since moved to a different address, "Refresh" is missing and the card stays as it is. A plain preview of the website never takes its place.
- If refreshing doesn't work, a message says why - for example because the entry no longer exists in the service, a share is missing, or the service has a different version. The card stays as it was in that case too.
- Offline, the card keeps showing the stored image and the details.
- When printing and in the PDF, the card appears as an image with title and address.
- The entries in the menu appear as soon as the sync service manages the workspace and the service is ready under Settings, Connections. If the light there is yellow, the text next to it says what's missing.

## Passages from books

<!-- deckt: slash:medien-textstelle -->

Whatever you highlighted while reading in BücherFreunde, you can pull in as a quote on your page. Type `/passage`: the newest highlights come first, and search finds older ones by text, book, or your note. Tick what you need, even across several searches, and click "Insert".

```markdown
> A dike is only as strong as the sod that holds it together.
>
> [Clouds over the dike, page 47](https://buecher.example.org/book/12/read?page=47)
```

- The link under the quote opens the book at exactly that spot.
- The quote belongs to your page. It stays, even if you delete the highlight or the book.
- It works the other way around too: while reading in BücherFreunde, select a passage, tap "MarkdownCraft", then tap a page. The quote then appears at the bottom of the page.
- For books without fixed pages, the link gives the location as a percentage. If a quote comes from a highlight in an EPUB, only the book title shows.
- If the entry is missing from the menu, BücherFreunde isn't reachable right now. The BücherFreunde card under Settings, Connections shows why.
<!-- /ausgabe -->
