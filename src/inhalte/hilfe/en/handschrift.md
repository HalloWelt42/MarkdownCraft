---
title: Handwriting
icon: 🖋️
reihenfolge: 20
---
A handwritten note is a sheet with pages that you write on with the stylus. It appears in the page tree like any other page, with its own icon, and is a file with the extension `.handschrift.svg`. Every other program shows the file as an image.

More about handwriting is on these pages:

<!-- kt:unterseiten -->
- [[Sheets and stacks]]
- [[Notebooks]]
<!-- ausgabe: pro -->
- [[Stylus instead of keyboard]]
<!-- /ausgabe -->
- [[Handwriting in pages]]
<!-- /kt:unterseiten -->

## Add a handwritten note
<!-- deckt: befehl:datei.neuHandschrift -->

<!-- ausgabe: pro -->
In the sidebar, tap the plus next to "Pages" and choose "New handwritten note". You can also choose "New handwritten note" in the commands (`Mod+Shift+P`). In the app for the computer, the command is in the File menu under "New page". In an empty workspace, the sidebar and the center show "First handwritten note", right next to "Create first page".
<!-- /ausgabe -->
<!-- ausgabe: basic -->
In the sidebar, tap the plus next to "Pages" and choose "New handwritten note". You can also choose "New handwritten note" in Commands (`Mod+Shift+P`). In an empty workspace, "First handwritten note" appears in the sidebar and in the middle, right next to "Create first page".
<!-- /ausgabe -->

If the note should sit under a specific page, open that page's menu in the page tree and choose "Add handwritten note".

- Without a specific page, the note goes into the `Handschrift/` folder of the workspace. Under a page, it goes into that page's subfolder.
- The note opens right away, and its line in the page tree is briefly highlighted.
- Renaming, moving, copying, and moving to Trash work just like with any page. Because the sheet has no title field, you rename the note in the page tree, with `F2` or with "Rename" in the line's menu.
- A handwritten note has no subpages.
- Handwritten notes have the same color everywhere - on the start page, in the empty workspace, and in the page tree. Text pages have a different color.
- On the phone you can't create a handwritten note, because you can't draw there.

<!-- ausgabe: pro -->
You create a single note without a workspace on the start page. Under "This browser" or "This computer", click "Handwriting" next to "New document". From the very first stroke on, the note is saved in the browser or in the app. Use "Save as" to give it a name and a location, just like any [[Single documents#new-document|new document]]. MarkdownCraft suggests its title as the name.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You create a single note without a workspace on the start page. Click "Handwriting" next to "New document" under "This browser". From the first stroke on, the note is saved in the browser. With "Save as" you give it a name and a location, just like any [[Single documents#new-document|new document]]. MarkdownCraft suggests its title as the name.
<!-- /ausgabe -->

## Write with the stylus

On the sheet you write only with the stylus. Your finger doesn't draw, and your hand may rest on the screen. MarkdownCraft recognizes the hand by the large contact area and by the fact that it touches down while you write with the stylus.

- With one finger you scroll the sheet, with two fingers you zoom.
- Double-tap with one finger to fit the page to the width again.
- Double-tap with the stylus to switch to the eraser, and again to switch back. You turn this off in the three-dot menu.
- Tap with two fingers to undo the last step. With three fingers you redo it. Right after writing with the stylus, this tap doesn't count, so a resting hand doesn't undo anything.
- On a computer you scroll the sheet with the mouse. Hold `Ctrl` and use the mouse wheel to zoom, or two fingers on the trackpad. If you want to draw with the mouse, turn on "Draw with the mouse" in the three-dot menu.

MarkdownCraft saves shortly after your last stroke, just like on text pages. How to get to the next page is covered in [[Handwriting#turning-pages|Turning pages]]. A notebook has pages in A5, A4, or square, which you switch individually - see [[Notebooks]].

Even on large sheets with thousands of strokes, scrolling stays smooth. MarkdownCraft renders finished strokes into tiles in the background; the stroke under the stylus appears immediately.

## Turning pages
<!-- deckt: -->

Every sheet has pages, all the same size. You always see one page. A new sheet has one page. If you write below the edge, no new page is added. You only get a new page when you attach one. If you write past the right edge, the stroke ends at the edge, and a shape you draw stays on the page.

At the bottom there's a small bar with arrows for the previous and the next page. Between them it shows which page you're on, for example 2 / 3. If the window is too narrow for that, it appears above the arrows. Here's how you turn pages:

- Tap one of the arrows.
- Swipe horizontally with one finger to the next or previous page. This works everywhere the page doesn't scroll sideways.
- Press `Page Down` or `Page Up`.

On the last page there's a "+". It attaches an empty page and takes you straight there. On a loose sheet and in a notebook, "+" sits where the forward arrow is; in a stack it sits next to it, because there the arrow goes on to the next sheet. With Undo you can remove it again. With "Show full page" in the menu with the three dots, you see the open page all at once.

This is how you turn pages everywhere: on a loose sheet, in a stack, and in a notebook. In a stack it goes through the pages of the sheet first and then to the next sheet, see [[Sheets and stacks#browse-within-a-stack|Turning pages in a stack]]. In a notebook, every page is its own file, see [[Notebooks#flip-through-pages|Turning pages in a notebook]].

A link with `#Page 2` after the name of the note opens it on its second page. If there aren't that many pages, you end up on the last one.

Sheets you wrote with an earlier version of MarkdownCraft that grew longer downward get their pages when you open them. If such a sheet grew wider back then, it keeps its width. Nothing in the file changes; everything stays where it is.

## The bar
<!-- deckt: -->

A single bar sits above the sheet. On the far left is a switch with three levels:

- With the up arrow you hide the bar. Then only the sheet remains at full size, and the switch floats exactly where the bar was. Next to it are your favorite pens and the three pens you used last, each as a small stroke in its color and width. A tap on one of them picks it without opening the bar. A tap on the switch brings the bar back, at the level you had last.
- The small square puts the bar in its normal state.
- The large square makes it big: the tools show their names, and colors and thicknesses get larger buttons. That helps if you want to aim more precisely with the stylus.

Next to it, the arrow goes back: from a sheet in a stack to the stack, from a page in a notebook to the page overview, otherwise to the handwriting workspace or to the page the note sits under. Then comes the title of the note. On the right are Undo, Redo, "Paper", and the three-dot menu. If you opened the note from a text page, "Done" appears at the far right.

How many rows the bar has depends on the space available. In landscape, everything usually fits in one row. In portrait, Back, title, history, Paper, and the menu sit at the top, with the pens below, in three rows at the large level. If a row is tight on space, only the title drops out. On the tablet, all buttons are at least 44 pixels, even with large text.

<!-- ausgabe: pro -->
The note has no page header of its own. You turn on the sidebar and Appearance in the three-dot menu. That menu also shows the storage status and, if the network is missing, a note about it. A dot on the menu means there's something in there you should look at.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
The note has no page header of its own. You turn the sidebar and Appearance on in the menu with the three dots. The storage status is there too. A dot on the menu means there's something there you should look at.
<!-- /ausgabe -->

## Tools
<!-- deckt: -->

The bar holds four tools: Pen, eraser, lasso, and Shapes. Next to them are the properties of the selected tool. For the pen, that's the pen picker, the colors, and the widths as small strokes, drawn exactly the way the pen draws. How to switch pens is described under "Pens" below. Each pen remembers its own color, width, and settings. Undo and Redo also work with `Mod+Z` and `Mod+Shift+Z`. After "Don't save", the saved state applies again, and the discarded steps can't be redone.

- With the pen you write and draw, see "Pens". The pencil and the highlighter have their own sections below.
- The eraser deletes whole strokes and shapes. Whatever it hits fades and disappears as soon as you lift the stylus. An erasing stroke is one step you can undo. It only works on the open page; next to it you erase nothing. With the eraser you choose Small, Medium, or Large. With the highlighter icon next to it you erase only highlighter; your text and your shapes then stay put.
- With the lasso you select strokes and shapes, see "Lasso".
- With the Shapes tool you draw lines, arrows, rectangles, circles, and triangles, see "Shapes".

The colors are stored in the file as names. That's why black turns light in the dark color scheme and stays readable.

## Pens
<!-- deckt: -->

A tap on the pen picker in the bar, the stroke with the name next to it, opens the pen menu. The pens are grouped by use:

- For writing there's the fountain pen, which responds to pressure, the fineliner, which is always the same width, and the ballpoint, which responds slightly to pressure.
- For calligraphy there are the broad nib, pointed nib, brush pen, and calligraphy marker.
- For drawing and highlighting there are the pencil and the highlighter.

At the very top of the menu is a scratch pad. Try a pen there before you write on the sheet. Each stroke on the pad keeps the pen you drew it with, so you can compare two pens or two widths side by side. The pad stays until you clear it with the broom, and it never ends up in your note.

Below the pens you set color and width. Widths are in millimeters, for the broad nib roughly 1.5 to 6 mm. The slider below lets you set any value in between. For the calligraphy pens the bar also has minus and plus; each press changes the width by a quarter millimeter.

The broad nib and the calligraphy marker have a wide tip. As with a real nib, pulling across the tip gives the thick downstroke, pulling along it the fine hairline. How the tip is tilted is the nib angle: use the buttons 0, 30, 40, 45, 60, and 90 degrees, or set it freely with the slider. If you write with your left hand, turn on "Left-handed". The angle is then mirrored, and hairlines and downstrokes fall the way a left hand makes them.

For pressure-sensitive pens you set the pressure feel. Soft follows pressure strongly; even a light press makes the stroke clearly wider. Firm changes the width only a little. Medium is in between.

With the star you keep a pen with its color and width as a favorite, up to eight. Favorites appear in the collapsed bar, see "The bar". A second tap on the star removes the favorite again.

For the calligraphy pens, "Guide lines for this nib" puts matching paper on the open note: the height of the small letters is five nib widths, plus ascenders, descenders, and slanted guide lines. You can change it like any paper under "Paper".

If you hold your finger still on a stroke for a good half second, the selected pen takes that stroke's color and width, and with the same nib its angle too. A hint tells you what was taken over. A highlighter color doesn't match ink; then everything stays as it was.

## Shapes
<!-- deckt: -->

Lines, arrows, rectangles, circles, ellipses, and triangles are separate objects on the sheet. You can move them later, resize them, rotate them, and change their color.

Here's how a shape comes together:

- Draw it in one stroke with the pen or the pencil, then rest the stylus briefly at the end. After half a second without movement, the stroke turns into the ideal shape. As long as the stylus is still resting, you keep guiding it: for a line the end follows, otherwise the size. When you lift off, the shape is there and selected. If MarkdownCraft doesn't recognize a shape, the stroke stays as it is. The highlighter never creates a shape.
- With the shapes tool and "Automatic", it's enough to draw the shape and lift off, without holding. If nothing is recognized, the stroke stays, and a short note tells you so.
- If you pick a type in the shapes tool, you draw it out: line and arrow from start to end, rectangle, circle, and triangle from corner to corner. A quick tap doesn't create a shape. An arrow only exists this way.
- New shapes take the color and thickness of the pen, and after holding, those of the stroke. Whether they're filled is set in the shapes tool with the paint bucket.

What MarkdownCraft recognizes: a line, if the stroke is nearly straight. A closed shape, if the start and end are close together. With three corners it becomes a triangle, with four a rectangle, round a circle, or, if it's clearly longer than it is wide, an ellipse. What lies nearly horizontal or vertical becomes exactly horizontal or vertical. Very short strokes never become a shape. Letters like u, v, or n, narrow loops, and strokes you draw back and forth stay text, even if you pause while writing. If you don't want the holding behavior, you turn off "Shapes when holding" in the menu with the three dots.

Here's how you change a shape:

- Tap it with your finger, with any tool. With the stylus or the mouse, you select it in the shapes tool. A dashed frame then appears around the shape.
- At the four corners you change the size; the opposite corner stays put. With the handle above the frame you rotate the shape, and it snaps into place at every quarter turn. Line and arrow have two handles at their ends instead.
- Drag inside the shape to move it. Tap next to it and the selection is gone, and the stylus keeps writing right away. With two fingers you can zoom and scroll even on a selected shape; two-finger tap undoes the last step.
- Above the shape there's a menu with five colors, three thicknesses, the fill (for closed shapes), duplicate, and delete. On the computer, `Del` deletes the selected shape, `Esc` clears the selection.

Every new shape, every drag on a handle, and every change in the menu is a step you can undo. Shapes sit above the highlighter and below the text. That way text in a filled shape stays readable. In the file, every shape is a real SVG shape, so other programs display it the same way.

## Ruler and set square
<!-- deckt: -->

Next to the tools in the bar you find the ruler and the set square. A tap puts one on the page, a second tap takes it away again. Both also sit next to your favorites in the collapsed bar.

You move them with your fingers only, just like a real ruler on a desk:

- One finger moves it.
- Two fingers turn it. The second finger may also rest next to the ruler.
- Without a second finger you turn it with the round handle at its end. On a computer the mouse wheel turns it, with Shift in fine steps.

The pen never moves the ruler. It simply keeps writing, even on top of the ruler.

If the ruler has slipped, Undo puts it back where it was. Every move, turn, placing and removal is a step of its own, in the right order with your strokes. If you turn it with the mouse wheel, one turn in one go counts as one step.

The middle always shows how far the ruler is turned. When it snaps, the number changes color. In the small bar at the bottom you choose how it snaps: "Free" turns in tenths of a degree, "1°" snaps to whole degrees, "15°" to 0, 15, 30, 45 degrees and so on. "0°" lays it straight, the cross takes it away.

If you start a stroke at an edge, it becomes a perfectly straight line along that edge, even if your hand wobbles. While the pen touches the screen you see the line as a preview from where you started to the pen; it becomes final when you lift the pen, exactly as you last saw it. It is as wide as your pen draws right now. The ruler has two edges, the set square its long edge with the scale. Next to that you choose how long the stroke becomes: "mm" puts start and end on whole millimeters of the scale, "cm" on whole centimeters, with "Free" it ends exactly where you lift the pen. If the edge crosses a line or a shape already on the page, MarkdownCraft puts start and end right there as soon as you get close. The same goes for the end of a line already lying there. That way two lines meet exactly. If you start a new line at the end of a matching line and keep going in the same direction, both grow into one.

The scale shows centimeters of the page. When you zoom it grows along, one centimeter on the ruler is always one centimeter on the paper. The set square also has a protractor to measure angles.

For math and geometry you turn on the matching profile with the root sign in the small bar. Then every line along an edge shows its length next to it in very thin writing, for example "3.8 cm", already while you draw. When two lines grow into one, it shows the whole length. The line is a shape as described under "Shapes": you can move, turn and recolor it later, and MarkdownCraft recalculates the length. Very short strokes below one millimeter stay strokes.

The length label finds a free spot by itself. If a line, a stroke or another label is already there, it moves below the line, along the line or a little further away. If you later draw over a label, it moves out of the way as well. To put it somewhere else, select the line and drag the label or the round handle next to it. It then stays there and no longer moves by itself.

Lines can be joined. Select a line and drag its start or end onto the end of another line. It snaps there, and its handle is filled afterwards. If you later move either line, the joined end of the other one follows. "Disconnect" in the line's menu separates them again.

## Highlighter
<!-- deckt: -->

The highlighter comes in yellow, green, blue, pink, and orange. It's always the same width, no matter how hard you press. Lines and text show through, and two highlighter strokes on top of each other get darker, just like on paper.

The highlighter always sits below the text, even if you draw it afterward. So you can write first and then highlight, and the text stays easy to read.

## Pencil
<!-- deckt: -->

The pencil responds to pressure and to the tilt of the stylus. Light pressure makes the line thin and pale; firm pressure makes it wider and darker. Hold the stylus flat and the line becomes wide and faint, so you can shade the way you would with the side of a pencil lead.

MarkdownCraft doesn't store anything extra for this. Pressure and tilt are already saved with every point in the file, and the pencil draws from them. Drawn with the mouse, the line is uniform.

## Lasso
<!-- deckt: -->

Pick the lasso and draw a circle around what you want to select with the stylus. Every stroke and shape that lies almost entirely inside the lasso is selected. A dashed frame appears around the selection, with a small menu above it.

- To move the selection, place the stylus on the frame and drag. With your finger you scroll the sheet as usual, even over the selection.
- In the menu you change color and weight. An ink color changes every pen with ink and the shapes; highlighters keep their color. If only highlighters are selected, the highlighter colors appear there.
- There's also Copy, Cut, Duplicate, and Delete.
- To insert, tap "Insert" in the bar next to the lasso. With "Select all" next to it, you select all strokes and shapes on the open page.
- If you tap with the lasso outside the selection, the selection goes away.

You undo each of these steps individually with Undo. You can also use the keyboard: `Mod+C`, `Mod+X`, `Mod+V`, `Mod+A`, `Del`, and `Esc`.

You can also paste copied strokes and shapes into a different sheet, a notebook page, or a sheet in a stack. If the copied spot is also currently visible there, they land in the same place. That way you can transfer something page by page to the same spot, even onto a different page of the same sheet. On the same page, the copy appears slightly offset. Copied strokes stay in MarkdownCraft as long as the tab is open, even if you reload. Other programs don't get any of that.

## Paper
<!-- deckt: -->

Tap "Paper" in the bar at the top. On the left you see the templates as small pictures. Your favorites come first, then the ones people use often, such as Ruled, Blank, and Squared. More follow after that, and special ones such as music staves, storyboards, or comics are at the very bottom. Tap the star on a template to add it to your favorites. Use "Search" to find a template by name.

On the right you see a page with the chosen paper. Below it you set the paper type, such as White, Cream, Kraft paper, or Chalkboard, and the surface from smooth to rough. Under "Lines and sizes" you find line spacing, margins, line color, and line weight, depending on the template. "Default" brings back the values of the template. The sample writing shows how text sits on the lines, and "Whole page at actual size" shows you the page as large as when you write.

At the top you choose what the paper is for: "This page" or "New pages". "Apply" applies it, and you undo a change to the page the same way as a stroke. Once you have set up a paper you like, save it with "Save as template". It then appears under "Your own".

Every paper comes in light and dark and follows the appearance of MarkdownCraft. On dark paper such as the chalkboard, your writing turns light. The paper is saved with the sheet. Older versions of MarkdownCraft show the closest of their four papers instead.

<!-- ausgabe: pro -->
## On multiple devices
<!-- deckt: -->

If the notebook is in Cloud or on the NAS, you keep writing in it on every device, even offline. MarkdownCraft does this by remembering the most recently opened notebooks in this browser or on this computer, see [[Offline]].

- If you write in the same notebook on two devices, all strokes and shapes from both devices are in it afterward. This is true even if both were offline. None of it ends up in the Trash.
- If you change a stroke on both devices, it appears once afterward, just as you last changed it. The entire last change always counts. If you moved it on one device and then changed its color on the other, it appears in the new color at its old position. The same applies to shapes.
- What you erase on one device stays erased on the other, even if you've since changed it there.
- A copy is its own stroke. If you cut the same stroke on both devices and paste it in different places, both copies are there afterward.
- If the other device's version arrives while the notebook is open, Undo keeps undoing only your own steps. The other device's strokes stay. If the other device changed a stroke after you, Undo leaves it alone. Undo and Redo count as changes themselves, so at the next sync they count as the most recent.
- If both devices attach a page to a sheet, it has one more page afterward, and the writing from both devices is on it.
- The same applies to notebooks and stacks. New pages from both devices are in the notebook afterward. If one device moves a page to the Trash that the other has since written on, it comes back into the notebook at the end with its content.

## Fill in book pages
<!-- deckt: -->

You can fill in pages of a PDF in BücherFreunde here with the stylus, for example in an exercise book. Open the page there and tap "Ausfüllen". What you write then lies on top of the page in the book, and the book file stays unchanged.

- First you see the whole page. Every exercise has a frame; blue means open, green means filled in. A tap shows the exercise full screen. "Start" opens the first one that is still empty.
- At the bottom you move from exercise to exercise or tap its number. The button on the far left shows the whole page again.
- If you need more space, "Note for more space" puts a squared sheet below the exercise. In the book it appears as a yellow marker at the edge.
- If a frame does not fit, tap "Change frames" on the whole page. You can move frames, drag their corners, draw new ones on a free area and remove them. If something is written on an exercise's note, its frame stays.
- "Done" takes you back to the book.

To practise again, start a new round in BücherFreunde.
<!-- /ausgabe -->

## On the phone
<!-- deckt: -->

On the phone you can only read handwritten notes. You can scroll, zoom, swipe through pages, copy the link, and download the file. The bar there only has the toggle, the way back, the title, and the menu. In the handwriting workspace you see all sheets, stacks, and notebooks and can browse through them. You can't create anything there, insert pages, or drag or swipe anything away.

A tablet stays a tablet even in split screen. So you can write with the stylus there, even if the window is narrow.

## As PDF or images

In the note's three-dot menu you also find "PDF" and "PNG" under "Export". Each page of the sheet becomes a page of its own in the PDF, in the proportions of the sheet and as large as the chosen format allows. The paper fills the page with its lines, without margin, title, or page number. A notebook page in landscape stays landscape in the PDF.

- Choose the format: A4, A5, or Letter. On A4 a page of a sheet is 198 x 297 mm.
- In a stack or notebook you choose under "Scope" whether only "This sheet" goes into the PDF, or "Whole stack". In a notebook the choice is "This page" or "Whole notebook". The pages appear in the order in which you turn them.
- Each page carries a text for reading aloud, such as "Sketch, page 2 of 3". In a notebook the pages are counted throughout.
- On dark paper such as Chalkboard the writing appears in the light colors, as you see it while writing.
- What you haven't saved yet goes into the PDF too.

Creating, preview, and saving work as with a text page, see [[Export and print#export-pdf|Export PDF]]. With "PNG" each page becomes an image, several pages come as a ZIP, see [[Export and print#pages-as-png|Pages as PNG]].

## File and InkML
<!-- deckt: befehl:datei.exportInkml -->

Open the note's menu with the three dots in the top right. Under "Export" you'll find these entries:

- "Export as InkML" downloads the strokes as a `.inkml` file. InkML is an open format for digital ink and contains all points with time, pressure, and tilt. Shapes are stored in it as strokes along their outline, with a note about which shape it was.
- With "Import InkML ..." you bring strokes from an InkML file onto your existing handwriting. If there isn't enough room, more pages are added, and you immediately see the spot where the new strokes begin. MarkdownCraft adjusts strokes from other programs to the width of the sheet, and each color becomes the closest color in the palette.
- "Download file (.handschrift.svg)" downloads the file itself.

How the file is structured is described in the file format description (docs/FORMAT.md, handwriting section).
