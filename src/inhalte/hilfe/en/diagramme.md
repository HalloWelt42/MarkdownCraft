---
title: Diagrams and graphics
icon: 📈
reihenfolge: 6
kapitel: schreiben
---
Diagrams come from a few lines of text, graphics from SVG code. For everything you'd rather draw by hand, there's Sketch and Drawing.

## Diagram from text

<!-- deckt: slash:diagramm, format:Diagramm aus Text -->

With a diagram from text you draw workflows, sequences, schedules, and more. You just write text. When you change a line, the image changes too.

Type ```` ```mermaid ```` at the start of a line, then a space or Enter. You can also type `/diagram`, choose the diagram via the plus on the left of the block or in the toolbar under "Insert", or set the language to "Diagram from text" in a code block.

````beispiel
```mermaid
flowchart LR
    A[Idea] --> B{Write it down?}
    B -->|yes| C[MarkdownCraft]
    B -->|no| D[Forget it]
```
````

- Click or tap the diagram, and the text opens next to it, with line numbers and colors. When the diagram is selected, Enter works too. The preview redraws MarkdownCraft as soon as you pause typing for a moment.
- With "Done", Esc, `Mod+Enter`, or a click next to it, you close the text. Tab indents by two spaces.
- If you reload the page while the text is open, it's still open afterward, including what you typed last. It reaches the diagram only when you keep typing or close the text.
- As you type, MarkdownCraft suggests what fits at that spot: in the first line the diagram types, at the start of a line the words of that type, and after a node the arrows. You choose with Enter, with the mouse, or with your finger. Esc closes the suggestions first, then the text. If you pick a type in an empty diagram, a small example appears right away.
- If something in the text is wrong, the spot is underlined in red, and the line is shown below the text. Tap the hint and you jump there. The preview keeps showing the last state that worked. Your text is preserved.
- The colors adapt to the color scheme, light as well as dark.

## Chart size

<!-- deckt: format:Diagramm aus Text -->

You can display a chart larger or smaller without changing the text. Hover over the chart and click "Larger" or "Smaller" in the top right (the magnifying glasses). Without a mouse, change the number in the line `%% kt-scale: 1.5 %%` in the text.

````beispiel
```mermaid
%% kt-scale: 1.5 %%
sequenceDiagram
    Anna->>Ben: Do you have the notes?
    Ben-->>Anna: They're already on the page.
```
````

- Without this line, the default is 2. If you go back to 2, MarkdownCraft removes the line.
- Each click changes the size by 0.25, from 0.5 to 4.

## Chart style

<!-- deckt: format:Diagramm aus Text -->

You can change the look, for example hand-drawn for a casual draft. Hover over the chart, click "Style" in the top right (the color palette) and pick a style.

````beispiel
```mermaid
%%{init: {"look":"handDrawn"}}%%
flowchart TD
    A[Breakfast] --> B[Coffee]
    B --> C[Good mood]
```
````

- These styles are available: Automatic, Hand-drawn, Clear, Neutral, Forest, and Dark.
- The style is stored as the first line `%%{init: ...}%%` in the text. With "Automatic", MarkdownCraft removes the line again, and the chart then follows the color scheme.

## SVG graphic

<!-- deckt: slash:svg, format:SVG -->

An SVG graphic is a vector graphic made of SVG code. It stays sharp at any size.

Type ```` ```svg ```` at the beginning of a line, then a space or Enter. You can also type `/svg`, pick the graphic via the plus sign on the left of the block or in the toolbar under "Insert", or set the language to "SVG graphic" in a code block. An SVG file that you drag into the window or paste with `Mod+V` also becomes an SVG graphic; see [[Images and media#insert-and-store-files|Inserting and placing files]].

````beispiel
```svg w=180
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="80" viewBox="0 0 180 80">
  <rect width="180" height="80" rx="8" fill="#0b60d8"/>
  <text x="90" y="49" font-family="sans-serif" font-size="22" fill="#fff" text-anchor="middle">MarkdownCraft</text>
</svg>
```
````

````beispiel
```svg w=200 bg=#f0ebe0
<svg xmlns="http://www.w3.org/2000/svg" width="200" height="90" viewBox="0 0 200 90">
  <circle cx="45" cy="45" r="30" fill="#0b60d8"/>
  <rect x="95" y="20" width="80" height="50" rx="6" fill="#e8590c"/>
</svg>
```
````

- Hover over the graphic with the mouse, and you'll find Smaller, Bigger, Size, Alignment, Background, and Source at the top right. If you click the graphic, the source opens as well.
- Under "Size" you pick 25 %, 50 %, 75 %, or 100 % of the column, or the original size. MarkdownCraft converts the step to pixels and saves it as `w=`; the original size removes `w=`.
- The settings live in the first line. `w=` is the width in pixels, `align=` the alignment (left, center, or right), and `bg=` the background. Anything that matches the default, so centered and transparent, isn't shown.
- Background options are Transparent, White, Sand, Gray, Dark, and Black.
- MarkdownCraft cleans up the code when it displays it. Scripts in it never run, and links to the internet are dropped. References inside the graphic itself stay, such as `<use href="#star"/>` for an element with `id="star"`.
- If you reload the page while the source is open, it's open again afterward, including whatever you typed last. It only reaches the graphic once you keep typing or close the source.
- In the source, MarkdownCraft only suggests what the graphic actually shows: elements that fit at that spot, their attributes, and for fixed values only those, such as butt, round, or square for `stroke-linecap`. For colors you see a small color swatch, plus the colors MarkdownCraft offers and the ones already used in the graphic.
- Anything the graphic can't show, such as a script, an unknown attribute, or a wrong value, is underlined, and a short note under the code explains why.
- "Format code" makes MarkdownCraft indent the code and write long tags across multiple lines. Otherwise the code stays exactly as you wrote it. Use "Undo" next to it or `Mod+Z` to undo the formatting.

## Sketch

<!-- deckt: slash:medien-skizze, format:Skizze -->

In a sketch you draw freely, just like on a blackboard, with stylus, shapes, and text. The sketch is saved as an SVG file in the attachments folder, and every other program displays it as an image.

Type `/sketch` or choose the sketch via the plus sign to the left of the block or in the toolbar under "Insert". To edit a sketch later, click it and choose the stylus in the bar. A double-click works too.

<!-- bild: skizze-vollbild | Sketch in full screen with tools and the Save and Close buttons -->

```markdown
![Sketch](assets/sketch-1a2b3c4d.excalidraw.svg)
```

- The sketch opens in full screen. With "Save" you write the file. If you choose "Close" and haven't saved yet, MarkdownCraft asks you.
- The entire drawing is inside the SVG file itself. So the next time you edit it, you pick up right where you left off.
- You set size, alignment, and caption just like for any image.

## Drawing

<!-- deckt: slash:medien-zeichnung, format:Zeichnung -->

In a drawing you build diagrams from shapes and connecting lines, such as workflows, org charts, or plans. The drawing is also an SVG file in the attachments folder.

Type `/drawing` or choose the drawing via the plus sign to the left of the block or in the toolbar under "Insert". To edit a drawing later, click it and choose the stylus in the bar. A double-click works too.

<!-- bild: zeichnung-vollbild | Drawing in full screen with shapes and the Save and Close buttons -->

```markdown
![Drawing](assets/drawing-5e6f7a8b.drawio.svg)
```

- The drawing opens in full screen. With "Save" you write the file. If you choose "Close" and haven't saved yet, MarkdownCraft asks you.
- The diagram is inside the SVG file itself, so you can keep editing it at any time.
<!-- ausgabe: pro -->
- The drawing app is built into MarkdownCraft, in the browser as well as in the app for the computer. It doesn't load anything from the internet and works offline too.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- The drawing app is built into MarkdownCraft. It doesn't load anything from the internet and works offline too.
<!-- /ausgabe -->
- Whether the drawing is light or dark depends on MarkdownCraft's color scheme.
- If you have your own installation of the drawing app, enter it in Settings in the "Editor" tab under "Drawing app". If the field is empty, MarkdownCraft uses the built-in one.
