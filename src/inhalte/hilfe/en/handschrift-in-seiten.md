---
title: Handwriting in pages
icon: 🖼️
reihenfolge: 4
kapitel: handschrift
---
A handwritten note can sit right in the middle of a text page, as an image of your writing. A tap on it opens it, and you keep writing with the stylus. You can also link to notes, and then you see their image right at the link.

## Insert a note
<!-- deckt: slash:medien-handschrift, format:Handschrift -->

1. Tap `/` and choose "Handwriting". You'll also find this entry in the toolbar under "Insert", behind the plus on a block's handle, and in the context menu of an empty line under "Insert".
2. MarkdownCraft creates an empty note and opens it. Write with the stylus.
3. Tap "Done" in the top right corner. You're back in the page, at the same spot, and you see the image of your note.

The note sits like an image in the attachments folder next to the page, usually `assets/`. In Markdown it appears as an image, for example `![Handwriting](assets/Handschrift.handschrift.svg "width=60")`. Other programs show the image there.

## Insert an existing note
<!-- deckt: slash:medien-handschrift-einbinden -->

With `/` and "Insert handwriting" you pick a note from the Handwriting workspace, a sheet, a page of a notebook, or a note under a page. It appears as an image in the page. The note stays where it is. If you change it later, the page shows the new image.

## The note in the page
<!-- deckt: -->

- Tap the image to open the note. With "Done" you come back, and the image is up to date.
- You set the size just like for images: select the block via the handle on the left or the context menu and drag the handles. The width is in percent in the Markdown.
- In the bar above it you align the image and give it a caption and alt text. Screen readers read the alt text aloud, and it appears with the image in the PDF.
- In the PDF and when printing, your writing appears in dark ink without lines.

On the phone you see the image. A tap opens the note for reading.

## Links with images
<!-- deckt: -->

A link to a note looks just like a link to a page:

- `[[~handschrift/Note/Window]]` points to a sheet, even one in a stack.
- `[[~handschrift/Ideen]]` points to a stack.
- `[[~handschrift/Meeting#Page 3]]` points to a page in a notebook.

Hover over the link with your mouse or press and hold it with your finger. A card then appears showing the image of the note - for a stack, the image of its top sheet. Tapping the card opens the note. A term can also point to a note; in that case the Target column shows something like `~handschrift/Sketch Shelf`.

If you rename or move a note, a stack, or a notebook, MarkdownCraft updates images, links, and terms on all pages.
