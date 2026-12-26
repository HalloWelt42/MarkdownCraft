---
title: Export and print
icon: 📤
reihenfolge: 60
---
You can take the open page with you as a file or print it: as HTML, as a finished PDF, as images of your pages, or as Markdown, just as the file is. You take a whole folder with you as a ZIP.

## Export
<!-- deckt: befehl:datei.exportHtml, befehl:datei.exportPdf, befehl:datei.exportMarkdown, befehl:datei.drucken, befehl:datei.alsMarkdown -->

Open the page menu with the three dots at the top right. Under "Export" you'll find these entries:

- **HTML** is a single file with all the images in it, simply designed and easy to print.
- With **PDF**, MarkdownCraft creates a finished PDF itself. You see a preview before saving. More under [[#export-pdf|Export PDF]].
- **PNG** turns each page of the PDF into an image. More under [[#pages-as-png|Pages as PNG]].
- **Folder as ZIP** appears when the page has subpages. More under [[#folder-as-zip|Folder as ZIP]].
- **Markdown** is the file just as it is. For plain text, the entry is called "Text", see [[Single documents#export-text|Export text]].
- **Print** prints the page without bars and buttons. More under [[#print|Print]].

With "Copy as Markdown" in the page menu, the title and text go to the clipboard without any preamble. In Commands, the entries are called "Export as HTML", "Export as PDF", "Export as PNG", "Export as Markdown", "Print", and "Copy as Markdown".

The file is named after the page. If there's a `title` in the preamble, MarkdownCraft uses it. A new page that's still called "Untitled" gets the name of its first heading. If it has no heading, it stays "Untitled". The same name also appears as the title in the document for the PDF and the HTML.

## Export PDF
<!-- deckt: -->

<!-- ausgabe: pro -->
MarkdownCraft turns the page itself into a book-quality PDF, with hyphenation, a table of contents with page numbers, bookmarks, and footnotes at the bottom of the page. The PDF is accessible (PDF/UA-1). So you can search and have any text in it read aloud. In the app for the computer and in the sync service, it's also good for archiving (PDF/A-2a).
<!-- /ausgabe -->
<!-- ausgabe: basic -->
MarkdownCraft turns the page into a book-quality PDF on its own, with hyphenation, a table of contents with page numbers, bookmarks, and footnotes at the bottom of the page. The PDF is accessible (PDF/UA-1), so you can search and read aloud any text in it.
<!-- /ausgabe -->

1. Open the page menu with the three dots at the top right and choose the "PDF" entry under "Export". In Commands it's called "Export as PDF".
2. Choose format (A4, A5, or Letter), orientation, margins, font, and page numbers. MarkdownCraft remembers your choice.
3. Click "Create PDF". Next to it, on the phone below it, the preview of the finished PDF appears. Below that you see where it was created and which standards it meets, along with the export report.
<!-- ausgabe: pro -->
4. Save the PDF. In the app for the computer, "Save" asks for the location. In the browser, you download the file with "Download". On iPad and iPhone, "Share or save" appears next to it. That way you save the PDF to "Files", send it on, or print it.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
4. Save the PDF. With "Download" you download the file. On iPad and iPhone, "Share or save" appears next to it. That way you save the PDF to "Files", send it on, or print it.
<!-- /ausgabe -->

If you change the format or margins afterward, the preview still shows the old version. With "Create again", MarkdownCraft creates the PDF anew.

You export a handwritten note from its own menu. There each page of the sheet becomes a page of its own, see [[Handwriting#as-pdf-or-images|As PDF or images]].

### The export report

The export report lists everything MarkdownCraft couldn't set exactly as in the page, each with the number of occurrences. With "Show all" (for example, "Show all 5") you see every single spot. These include formulas that appear as LaTeX text, images, graphics, and diagrams without a description, missing images, characters that don't exist in any font, and diagrams that had to be shrunk so much that their font is smaller than 7 pt. So nothing is ever missing without you finding out.

### What's in the PDF

- So the PDF can be read aloud, every image and every formula needs a text. Images use their alt text (`![Description](image.png)`), otherwise the caption. Diagrams use their title or description (`accTitle: ...`, `accDescr: ...`, or `title`), SVG graphics their `<title>`. The PDF reads formulas aloud in English, for example "a divided by b plus x to the power of 2". Where that's not possible, the LaTeX text appears. If a description is missing, MarkdownCraft inserts a substitute and names the spot in the report.
- Terms that the page refers to with `[[Term]]` appear at the end under "Terms", with their description and the pages they occur on. Clicking a term in the text jumps there, clicking a page number jumps back.
- Collapsible blocks appear open. Callouts, columns, and status badges look as they do on the page. Sketches keep their handwriting, because MarkdownCraft takes the writing from the drawing along.
- MarkdownCraft leaves out shadows in diagrams and drawings in the PDF so that everything stays sharp as vectors.
- MarkdownCraft doesn't load images from the internet. Their address appears instead. Videos, audio files, and embeds appear as a link.
- Links to other pages become plain text. Jumps within the page and links to the internet stay links.

### Where the PDF is created

<!-- ausgabe: pro -->
- In the app for the computer, the PDF is created in the app. In the browser, it's created in the browser up to a certain size and above that in the sync service. On iPad and iPhone, it's created in the sync service when it's reachable, because the browser there has little memory.
- If there's more than one possibility, you can prefer one in Settings in the "Print" tab under "Create PDF". If the chosen one isn't available right now, MarkdownCraft takes another.
- The browser doesn't create very large pages, because that takes a lot of memory. You set the limit in Settings in the "Print" tab under "PDF in browser up to". When the sync service is reachable, it creates such pages.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- The PDF is created in the browser, on your device.
- The browser doesn't render very large pages because that takes a lot of memory. You set the limit in Settings in the "Print" tab under "PDF in browser up to".
<!-- /ausgabe -->
- For the first PDF, MarkdownCraft downloads the program for it. That takes a moment.
- Which building blocks from other projects MarkdownCraft brings along for this and under which license is listed in Settings in the "Info" tab under "Licenses", see [[Settings#licenses|Licenses]].

## Pages as PNG
<!-- deckt: befehl:datei.exportPng -->

Every page of the finished PDF becomes an image, exactly as it looks in the PDF, on white paper.

1. Open the page menu with the three dots at the top right and choose "PNG" under "Export". In Commands it's called "Export as PNG". You can also pick the file type "PNG" at the top of the "Export PDF" window.
2. Choose format, orientation, margins, font, and page numbers just like for the PDF, plus the resolution: 96 dpi for the screen, 150 dpi as a middle ground, 200 dpi or 300 dpi for print. Below the resolution you see how many pixels a page has - for A4 at 150 dpi, about 1240 x 1754. MarkdownCraft remembers your choice.
3. Click "Create PNG". MarkdownCraft creates the PDF first and then renders each page as an image. While that's running, it shows how many images are already done. "Cancel" stops it.
4. Save the result just like the PDF. A single page is a PNG named after the page. Multiple pages come as a ZIP with numbered images, for example `Report-1.png` through `Report-3.png`.

Every image carries its resolution. Programs that read it use it to set the paper size. If you change only the file type or the resolution after the PDF, MarkdownCraft doesn't rebuild the PDF, it just renders the images.

## Folder as ZIP
<!-- deckt: befehl:datei.exportZip -->

<!-- ausgabe: pro -->
A folder with all pages, subpages, and their attachments comes as a single ZIP file. This works with every storage location: in a folder on this computer, in this browser's storage, in the sync service, and in the app.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
A folder with all pages, subpages and their attachments comes as a ZIP file. That works with every storage location, so in the folder on the computer and in the browser's storage.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
Offline, MarkdownCraft packs what it has saved for offline use with Cloud and NAS, see [[Offline#what-works-offline|What works offline]]. Pages and handwritten notes are included. Whether images and other files come along too depends on where you export from:

- In the browser, and also in the app on the home screen, the images and files you have already viewed come along, as many as fit under "Offline" at "Images up to". The rest are missing.
- In the computer app, all images and other files are missing offline, because it only saves pages and handwritten notes for on the go.

MarkdownCraft tells you at the end what is missing. If everything is missing, there is no ZIP, and MarkdownCraft tells you why.
<!-- /ausgabe -->

- For a page with subpages, choose "Export as ZIP" from "More" on its row in the page tree. If it's open, the page menu also shows "Folder as ZIP" under "Export".
<!-- ausgabe: pro -->
- To pack the entire workspace, use the menu at the top of the sidebar, which you open by clicking the workspace name, and choose "Export folder as ZIP". In Commands and in the app's "File" menu, the entry has the same name.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- To pack the entire workspace, use the menu at the top of the sidebar, which you open by clicking the workspace name, and choose "Export folder as ZIP". In Commands, the entry has the same name.
<!-- /ausgabe -->

MarkdownCraft puts these files into the ZIP:

- The page itself, its folder with all subpages, and everything inside it.
- Attachments, following the rule in Settings under the "Files" tab at "Folder for attachments". If they're in a separate folder per page, that folder comes along in full. If they're in a shared folder like `assets`, only the files the pages point to in the ZIP come along.
- Images, handwritten notes, and other files the pages point to, even if they're higher up in the workspace.

Folders and files whose name starts with a dot stay out, such as `.klartext` with the Trash and settings. If a page points to such a file, MarkdownCraft lists it at the end with the reason. Files with a backslash `\` in the name also stay out, because ZIP programs read it as a separator between folders. MarkdownCraft lists those with the reason too.

The paths in the ZIP are the same as in the workspace. The ZIP starts at the folder that contains the exported folder. If a page points to an image further up, for example in the `assets` folder at the very top of the workspace, the ZIP starts high enough up to include that image too. That way links and image paths still work after unzipping. Links to pages outside the folder point nowhere there.

<!-- ausgabe: pro -->
While MarkdownCraft is packing, it shows how many files are already in the ZIP and how large they are together. "Cancel" stops it without saving anything. At the end you see how many files are inside and how large the ZIP is. If a file can't be read, it's missing from the ZIP, and MarkdownCraft lists it. Saving works like with the PDF: in the app via "Save", in the browser via "Download", and on iPad and iPhone also via "Share or save".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
While MarkdownCraft packs, it shows how many files are already in the ZIP and how big they are together. "Cancel" stops it without saving anything. At the end you see how many files are in it and how large the ZIP is. If a file can't be read, it's missing from the ZIP, and MarkdownCraft names it. Saving works as it does with PDF: via "Download", and on iPad and iPhone also via "Share or save".
<!-- /ausgabe -->

<!-- ausgabe: pro -->
A ZIP holds at most 65,535 files and 4 GB. If a folder is larger, MarkdownCraft tells you beforehand, and you export its subfolders one at a time. The ZIP is created in the browser or in the app before you save it, and it uses memory in the process. In the browser on a computer, a 1 GB ZIP took about 6 seconds, and the browser needed a good 1 GB more memory for it. In the app, the finished ZIP is then written to disk in chunks.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
A ZIP holds at most 65,535 files and 4 GB. If a folder is larger, MarkdownCraft tells you beforehand, and you export its subfolders one at a time. The ZIP is created in the browser before you save it, and it needs memory while doing so. In a browser on a computer, a 1 GB ZIP took about 6 seconds, and the browser needed a good 1 GB more memory for it.
<!-- /ausgabe -->

## Print
<!-- deckt: -->

MarkdownCraft always prints the entire page, without bars or buttons. That works even if you're currently editing the page in source mode or haven't scrolled all the way to the end yet.

Open the page menu with the three dots in the upper right and choose "Print", or choose "Print" in the commands.

- The printout is always light, and the page title appears at the top.
- Charts and formulas are fully drawn before the print dialog appears. If that takes longer, "Preparing printout" shows briefly at the bottom.
- Wide tables wrap within their cells, and formulas that are too wide are scaled down. The header row of a long table appears on every page.
- Collapsible blocks are expanded, and the "Page break" block starts a new page.
- Footnotes (`[^name]` in the text and `[^name]: text` as a separate paragraph) appear numbered at the end under "Footnotes". In the editor, they appear as Markdown.
- Links to other pages and terms appear as text. Links to the internet and jumps within the page stay links.
- At the bottom of every page, "Page 1 of 3" appears if the browser supports it. Some browsers leave out the number.
- Printing only works in the browser, not in the app from the home screen. There, use [[#export-pdf|Export PDF]], then "Share or save" and "Print" in the share menu.

In Settings under the "Print" tab, you set page margins (Narrow, Normal, Wide), font size in print, and page numbers. These settings also apply to the PDF. You choose the paper size and orientation when printing in the print dialog, and for the PDF in the export window.
