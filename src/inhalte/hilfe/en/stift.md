---
ausgabe: pro
title: Stylus instead of keyboard
icon: ✒️
reihenfolge: 3
kapitel: handschrift
---
On a Markdown page you can write with the stylus instead of the keyboard in the Edit view. At the bottom, where the on-screen keyboard usually is, a writing field then appears across the full width with tall lines. What you write there, MarkdownCraft converts into text after a short pause and inserts it at the cursor.

## Open the writing field
<!-- deckt: befehl:bearbeiten.stift -->

In the page header, tap the stylus. You see the stylus in the header on devices with a touchscreen and as soon as MarkdownCraft has detected a stylus. Otherwise you'll find the entry in the page menu under "Write with the stylus" and in the commands under "Toggle stylus writing". On the phone there is no writing field.

In the writing field you write only with the stylus. Your hand and fingers may rest on the screen, but they never write. The on-screen keyboard stays closed, and the cursor in the text stays visible. If you want to place it somewhere else, tap into the text with your finger.

## From stylus to text
<!-- deckt: -->

1. Write in the field.
2. Stop writing for a moment. Then the recognized text appears where your strokes are. Words MarkdownCraft is unsure about are highlighted in color.
3. Just keep writing. Then the recognized text moves into the page, with spaces and punctuation in the right places.

If you split a word at the end of a line in the writing field, say "Wri-" and "te" on the next line, MarkdownCraft puts it back together, even if you paused in between. If the stroke is in the middle of the line, as in "German-French", you either tapped the word beforehand or pressed "Apply" after it, and it stays. A hyphen like in "e-mail" always stays.

With "Apply" you move everything into the text right away. With "New paragraph" you start a new paragraph afterwards.

## Correct
<!-- deckt: -->

In the writing field you correct with the stylus:

- If a word was recognized incorrectly, tap it, with the stylus or your finger, and pick a different reading. You can also just write over the word again.
- To delete a word, scribble through it.
- To select several words, circle them. Then you can delete them.
- A vertical stroke through a word splits it into two words. A vertical stroke in the gap between two words joins them.

With Undo in the field you undo strokes and corrections. What's already in the text you undo with the text's normal Undo; each Apply counts as one step.

## What happens to what you write
<!-- deckt: -->

- If there's no network, what you write stays in the field. MarkdownCraft converts it as soon as the service is reachable again.
- MarkdownCraft saves what's in the field in the browser or in the app. So it's still there after you reload or switch pages. When you open the page again, it's back in the field and only moves into the text once you keep writing or accept it.
- If the page has been changed somewhere else in the meantime, what you write also waits in the field. Then place the cursor and accept it.
- The conversion runs through the sync service on your home network. After the conversion, MarkdownCraft doesn't store the strokes anywhere.

## Pause and recognizer
<!-- deckt: -->

The tools sit at the top of the field. Use the arrow to collapse them; then only Accept and Close remain.

Under "Pause and recognizer" you set how long MarkdownCraft waits after you write. The default is 1.5 seconds. You also choose there who reads your handwriting:

- "Thorough (both)" uses both recognizers and offers you several readings to choose from.
- "Fast (system)" uses only the recognition that evaluates the strokes.
- "Image model only" uses only the recognizer that reads the image of the handwriting.
