---
title: Painting and construction
icon: 🎨
reihenfolge: 21
---
On the canvas you paint with brushes that mix and smudge color, and you draw exact lines and shapes with dimensions. Both sit on layers in one picture. It is made for a tablet with a pencil and works on a computer with mouse and keyboard. It isn't offered on the phone, because there isn't enough room.

To learn it step by step, with exercises and projects, open the [painting course](malbuch.md).

## New picture
<!-- deckt: -->

In the sidebar, tap the plus next to "Pages" and choose "New picture". The picture goes into the "Malerei" folder and opens right away. You rename it, move it, and put it in the trash in the page tree, like any page. With "Open image or SVG" you start from a file: a photo becomes a layer in the new picture, an SVG becomes a construction with separate shapes.

When you leave a new picture, MarkdownCraft asks for a name and suggests a few that fit your drawing. Tap one or write your own. The tag in the toolbar opens the same choice. You turn the question off there with "Ask for a name when leaving". Suggestions only appear if your storage location is connected to an image model.

You set the size of new pictures in the "Canvas" panel. That is also where you change the size of the open picture. It can be much larger than the screen, up to 4096 pixels per side. "Scale along" enlarges the content too, "Keep size" leaves it as it is. The larger the canvas, the fewer layers fit into memory. The number is shown right there.

In the same panel you rotate and flip the whole picture or crop it to a selection. You can undo that too. MarkdownCraft remembers the last five changes of this kind.

MarkdownCraft saves two seconds after the last stroke.

## Pencil and finger
<!-- deckt: -->

The pencil paints, and the finger does what you have set for it. The two are separate, so you never smudge anything by accident. Tap the button with the hand and choose what one finger does:

- "Moves the picture" pushes the canvas. This is the setting you start with.
- "Smudges" smears the color, like a finger on paper. You set brush, size, and strength for the finger alone. With "Pick up color from the layers below" you smudge on an empty layer and leave the original intact.
- "Paints", "Erases", and "Picks up color" turn the finger into a second tool.
- "Off" accepts only the pencil.

Two fingers always move, zoom, and rotate the picture. The toolbar shows the zoom as a percentage. Tap it for a slider and fixed steps. Tap with two fingers to undo the last step, with three fingers to bring it back, and with four fingers to hide and show all toolbars. Hold one finger still to pick up the color below it. You can reassign each of these gestures in the same panel.

Double-tap with the pencil to switch from the brush to the eraser, and double-tap again to switch back. [[Handwriting]] works the same way. If you don't like it, turn it off in the "Input" panel.

## Brushes
<!-- deckt: -->

Tap "Brush", "Smudge", or "Erase" to choose the tool, and tap again to see its brushes. The small corner on the key shows that there is a choice behind it. "Pencils" holds graphite pencils from 4H (hard and light) to 8B (soft and dark), a mechanical pencil, a graphite stick, and a colored pencil. Other families range from ink to oil and watercolor to chalk and spray can. Use the star to remember favorites.

Wet brushes such as oil and the mixing brush pick up color from the canvas and carry it along. Blue and yellow make green, as with real paint.

In the brush studio you change everything about a brush: tip, grain, pressure, tilt, scatter, and how wet it is. Your brush then appears under your own brushes, and the original stays as it was.

You make your own tip there under "Tip": "From layer" takes the selection or the whole layer, "From image" takes an image file. Dark areas become paint, light areas stay clear. You can save a brush as a file and pass it on, tip included. Load it with the button next to "Open in the brush studio".

If you hold the pencil still for a moment at the end of a stroke, it becomes a clean line or shape.

## Colors and palettes
<!-- deckt: -->

The "Color" panel has a color wheel, sliders, harmonies, and a set of ready-made palettes. You create your own palettes with the plus, or have them made from a photo or the open picture. On the mixing palette you mix colors as on a plate and then pick them up.

The paint bucket fills an area. In the bar below you switch to "Linear gradient" or "Radial gradient" and drag the gradient on the picture. It runs from your color to the second one or fades to transparent.

## Layers and selection
<!-- deckt: -->

Layers lie on top of each other like transparent sheets. Next to the chosen layer are the pencil to rename it and the trash can to delete it. You can reorder layers by the handle, hide them, lock them, and blend them with opacity and mode. "Lock alpha" paints only where there already is something. "Clipping mask" shows a layer only where the one below has color. "Clear" wipes the layer. With the buttons above the list you merge it with the one below or merge all visible layers into one.

"Group" puts a group around the chosen layer. Drag more layers in or out by the handle. You can collapse a group, rename it, reorder it as a whole, and hide it. If you ungroup it, the layers stay.

With "Selection" you take a part of the layer as a lasso, rectangle, ellipse, or by color. Then you fill, move, rotate, or delete only that part. You can also grow or shrink the selection by a few pixels or make it from the content of the layer.

"Move" shifts, scales, and rotates what is on the layer or in the selection. With "Distort corners freely" you drag each corner on its own to put something into perspective.

"Adjust" changes hue, brightness, levels, color balance, sharpness, and more, turns the picture black and white, or posterizes it. If something is selected, it only takes effect there.

"Copy" takes the selection, or the whole layer if nothing is selected. You can paste it in the same picture and in any other.

## Masks and patterns
<!-- deckt: -->

A mask covers parts of a layer without deleting them. Create it in the "Mask" panel and paint on it: erasing covers, painting brings back. You can turn it off or remove it at any time.

Masks and selections can be combined like sets. "Union" takes both together, "Difference" subtracts the new part, "Intersection" keeps only what lies in both, and "Symmetric difference" keeps what lies in exactly one. You can also combine with a pattern of dots, lines, checks, waves, or bricks. You set spacing, fill, and angle. With the plus you turn a selection into a pattern of your own.

## Grid and guides
<!-- deckt: -->

In the "Grid" panel you choose squares, thirds, an isometric grid, or vanishing points. That is also where you add vertical, horizontal, and slanted guides, drag them into place, or enter position and angle as numbers. "Lock against moving" keeps them in place.

For perspective you use one or two vanishing points. While the panel is open, you drag them into place in the picture, even far outside the sheet; the horizon moves along. Lines then snap toward the vanishing point.

Constructions snap to both. With "Brush follows", a painted stroke keeps to them too if it starts there.

## Construction
<!-- deckt: -->

Tap the compass to construct. Lines, polylines, rectangles, circles, ellipses, polygons, arcs, curves, and texts remain separate objects. You can pick them up and change them at any time, even after closing the picture.

- Set point after point, or drag the shape out in one go.
- Points snap to ends, midpoints, intersections, the grid, and fixed angles. The magnet turns snapping off and on.
- Length, angle, width, height, and diameter are in the toolbar. Tap a number and enter the exact value. The arrow keys change it by 1, with `Shift` by 10 and with `Alt` by 0.1.
- For round dimensions, use the "Object" panel: "Length step" 1 mm draws shapes in whole millimeters only. With "Angle step" 1° and `Shift` held down, angles stay whole numbers too. Hold `Alt` to drag freely.
- "Dimension" measures a line or the distance between two points. The dimension follows when you change the line.
- "Fill area" fills whatever lines enclose together, even if they don't belong to one shape. If you move one of the lines, the fill follows.
- "Group" keeps objects together. "Union", "Subtract", "Intersect", and "Remove overlap" turn several shapes into one. The parts are kept, and you change them with "Edit parts".
- "Curve" runs smoothly through your points. With "Edit nodes" you drag points and handles, and "Convert to curve" makes that possible with any shape.
- "Text" puts lettering on the sheet. Under "Font" you choose the typeface or load a font file of your own. It stays in the picture and is there on every device.

The "Object" panel holds line color, fill, gradient, thickness, and line style, plus the position of the selection as X and Y, the unit, and the scale for all dimensions.

A construction is a layer of its own. To paint, add a layer above or below it. A filled layer above hides the shapes; drag it below the construction in the "Layers" panel. "Convert to pixels" turns the construction into a normal layer, and then the objects can no longer be changed one by one.

## Measure
<!-- deckt: -->

With the ruler you measure without drawing anything. "Point by point" shows length and angle, and "Shape or area" shows perimeter, diameter, or area after a tap. Unit and scale are those of the construction.

## Images, SVG, and templates
<!-- deckt: -->

You insert images and SVG files with "Insert image", drag them onto the sheet, or paste them from the clipboard. An SVG arrives with its shapes, curves, texts, gradients, and groups, and you change each part on its own. A message names what MarkdownCraft couldn't take over.

You keep finished parts in the "Templates" panel with "Save selection" or "Save layer". One tap puts them into any picture in the same workspace.

In the "image archive" panel you add the picture, the selection, or images from this device to your own collection. Below, you browse all other collections and take images out, to insert them or just as a reference next to the canvas. Images that are not cleared work only as a reference. The panel needs a connected storage location.

## On the computer
<!-- deckt: -->

The mouse paints like the pencil. If you like, "Pressure from speed" makes fast strokes thinner. The space bar or the middle button moves the picture, the right button opens the quick menu, and with `Alt` you pick up a color. On the trackpad, two fingers move the picture, and pinching zooms. With `Ctrl` or `Cmd` held down, scrolling zooms too. You set what the mouse wheel does in the "Input" panel.

If the picture keeps slipping away while you work, lock it with the anchor in the "View" panel. The trackpad, the mouse wheel and fingers no longer move it. The hand, the space bar and the zoom buttons still do.

| Key | Effect |
| --- | --- |
| `B`, `S`, `E` | Brush, smudge, erase |
| `K` | Construction |
| `G`, `I`, `L`, `V` | Fill, eyedropper, selection, move |
| `N`, `H` | Measure, hand |
| `F`, `P`, `R` | Color, layers, grid |
| `X`, `M` | Swap colors, mirror the view |
| `,` and `.` | Smaller and larger brush |
| `0`, `+`, `-` | Fit, zoom in, zoom out |
| `A` | Lock the view |
| `Tab` | Hide and show the toolbars |

While constructing, `1` to `9` choose the tool and `T` the text. If a shape is being drawn, a digit goes straight into the first dimension, and the Enter key finishes. You can also end a line made of several points with `Esc` or a second tap on the last point; a tap on the first one closes it into an area. With `Shift` you keep fixed angles and equal sides, with `Alt` you drag out a copy. `Mod+G` groups, `Mod+Shift+G` ungroups.

## Put the interface together
<!-- deckt: -->

While you paint, the picture should have the room. Tap with four fingers or press `Tab`, and all toolbars disappear. Under "Interface" you can have them hide by themselves while you paint.

That is also where you choose a workspace, such as "Minimal", "Painting", "Left-handed", "Construction", or "Mouse & keyboard". With "Arrange" you rebuild it: drag buttons and sliders from the supply into one of the four toolbars, reorder them, or drag them out again. You can move panels such as color and layers freely, pin them, or dock them at the edge. You can create several workspaces of your own and reset to the default at any time.

## Together on the same picture
<!-- deckt: -->

If the picture is in a shared storage location, you can have it open on the tablet and the computer at the same time. What you draw on one device appears on the other shortly after. Objects of a construction are merged one by one. If both paint on the same layer at once, both versions stay in the picture as two layers, and a message tells you so.

## Export
<!-- deckt: -->

"Export" saves the picture as PNG, as PNG without background, as JPEG, or as OpenRaster with all layers. "SVG, construction only" stays sharp at any size. "SVG, all layers" includes painted layers as images. PNG, JPEG and SVG carry their real size in millimetres. Print at 100 % and the dimensions are right.
