---
title: Scan folders
icon: 📖
reihenfolge: 5
kapitel: handschrift
---
A scan folder collects book pages and documents as images. Each page gets its number in the order it arrives. A few taps make all pages smaller, so many copies take little space.

## Create a scan folder
<!-- deckt: -->

1. In the sidebar, tap the plus next to "Pages" and choose "New scan folder".
2. The folder sits in "Scans" and opens right away. In the tree it shows an open book.

You rename and move it in the tree like any folder.

## Add pages
<!-- deckt: -->

- On a tablet or phone, tap "Camera". More on that just below.
- "Images" takes existing photos and image files, several at once if you like.
- "Drop folder" takes images and PDF files from a folder your scanner saves into. More on that further down.

New pages go to the end. Images MarkdownCraft can't read stay out, and the message names them.

## Scan with the camera
<!-- deckt: -->

The camera finds the page in the picture and shows it with a blue frame. When it takes the picture, MarkdownCraft straightens the page and cuts away the table around it. Each picture becomes the next page of the folder right away.

- With "Automatic" the camera takes the picture by itself as soon as the page lies still for a moment. Then it waits until you turn the page. That way you capture a whole book without tapping.
- Without "Automatic" you take the picture with the round shutter. On a keyboard the space bar works too.
- The book at the top right splits an open double page at the fold into two pages.
- Turn on the flash at the top if the camera has a light.
- "Done" closes the camera. At the bottom left you see the last picture and how many there are.

MarkdownCraft remembers your choice for "Automatic" and the double page. If the browser does not allow the camera, "Take a photo" uses the device camera without page detection.

## From a drop folder
<!-- deckt: -->

Many scanners and phones put their scans into a folder. A scan folder can use that folder as its drop folder: images and PDF files in it become pages, in the order of their names. A PDF becomes one page per PDF page.

1. Tap "Drop folder" in the scan folder.
2. Choose a folder in the same workspace. "New folder Scans/Inbox" creates a suitable one. Set up your scanner to save there.
3. Set the two switches and tap "Save". If files are already waiting, the button takes them right away.

- With "Take new files automatically", new files are added while the scan folder is open. MarkdownCraft waits until the scanner has finished writing a file.
- Without this switch, the top of the scan folder shows how many files are waiting. A tap on it takes them.
- With "Move taken files to "Done"", each taken file moves to the subfolder "Done". That way you see in the folder what is still waiting. If the switch is off, the files stay where they are, and MarkdownCraft remembers which ones are already in the scan folder.

Nothing is deleted. A file MarkdownCraft can't read is named in the message. "Detach folder" separates the scan folder from the folder; the files in it stay as they are.

## View pages
<!-- deckt: -->

Tap a page to see it large. The arrows or the arrow keys flip to the next one, Esc closes the view. Below each page you see its number, where it came from, and how big it is. At the top you see how many pages the folder has and how much space they take together.

## Select, rotate, and delete pages
<!-- deckt: -->

1. Tap "Select" and then the pages you mean. "All" takes every page.
2. "Rotate" turns the selected pages 90 degrees clockwise.
3. "Trash" moves them to the trash after a question that shows their numbers and files.
4. "Done" ends selecting.

You can also move a single page to the trash with the cross below it. The numbers after it move up right away. Until the message closes, "Undo" brings the pages back.

With a keyboard: Delete moves the selected pages to the trash, Ctrl+A or Command+A selects all, Esc ends selecting.

<!-- ausgabe: pro -->
## Read text
<!-- deckt: -->

MarkdownCraft reads the writing on a page through the image recognition on your home network. Without it, the button isn't there.

1. Open a page large and tap "Text" at the top. Its text then appears next to or below the page.
2. "Read text" reads the page. Later, the circular arrows next to it read the text again.
3. Words that may have been misread have a wavy line. Tap into them and correct them, MarkdownCraft saves on its own.

With a keyboard, Tab jumps to the next uncertain word and selects it. Start typing to replace it. If it is correct, Enter confirms it and jumps on. Esc leaves the field. Without a keyboard, "keep as is" confirms the word you are in.

### Only parts of a page

Under "Areas", drag a frame around the text you need. MarkdownCraft reads only what is inside the frame. Frames on several pages are collected, each with its number. The arrows change the order, the cross removes an area.

### Passing text on

- "Copy" puts the text on the clipboard.
- "To document" creates a new document next to the folder or appends the text to a document you opened recently.
- "Join lines into paragraphs" turns the lines of the page into flowing paragraphs. "Add page numbers" puts each page's number before it.

### All pages at once

In the overview, "Read text" reads all pages, only those without text, or the selected ones. If you like, it also creates a document with the whole text. Pages you have already corrected stay as they are. Pages with text show an A below the image.
<!-- /ausgabe -->

## Quality and size
<!-- deckt: -->

"Quality" makes pages smaller. Without a selection it applies to all pages, otherwise to the selected ones.

- Three presets are ready: "Balanced" in color, "Reading copy" in grayscale, and "Text only" in black and white for plain text.
- You can also set color, resolution, quality, and format yourself.
- On the right you see one page before and after, with size and pixels. The arrows pick another page as the sample.
- At the bottom you see how big the pages are now and about how big afterwards.

"Apply" converts all these pages and then asks with exact numbers. The originals go to the trash, where you can restore them. A page that wouldn't get smaller stays as it is.
