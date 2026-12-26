---
title: Translate and read aloud
icon: 🗣️
reihenfolge: 10
kapitel: schreiben
ausgabe: pro
---
MarkdownCraft translates a selection or a whole page and reads text aloud to you. Both run through the sync service. Translation uses a language model from the control center, and reading aloud uses a voice from the voice studio. Which model and which voice those are, you set in Settings.

## Translate a selection

Select a word, a sentence, or a few paragraphs. In the menu above the selection, tap "Translate". On the phone, only the icon with the two letters appears there.

A card opens below the selection. At the top, you choose the language to translate into. Below that is the translation, and at the very bottom you see which model did the translating and how long it took.

- "Replace" puts the translation in place of the selection.
- "Insert below" keeps the original and adds the translation as a new paragraph underneath.
- The icon next to it copies the translation, and the speaker plays it back to you.

Both are a single step that Undo takes back. Use Esc or the X to close the card without changing anything.

## Translate page
<!-- deckt: befehl:sprache.uebersetzen -->

In the page menu (the three dots at the top right), under "Language", you find "Translate page ...". A dialog shows the page in two columns, the original on the left and the translation on the right. The sections arrive one after another, and at the bottom you see how far it has gotten.

At the top, you set the source language, the target language, and the model. If you leave the source language at "Detect automatically", the model tells you which language it detected. If you change a choice, the translation starts over.

At the bottom, you choose where the translation goes.

- "As a new page" places it next to the page, with the language in the title, for example "Travel plan (English)". The original stays as it is.
- "Replace this page" puts the translation in place of the text. Undo brings the original back.

"Apply" only works once everything is translated.

## What gets translated

Headings, paragraphs, lists, quotes, table cells, and image descriptions are translated. Anything that isn't language stays exactly as it is:

- Code, in the text and in code blocks
- Formulas
- Links, page references like `[[Packing list]]`, and addresses
- Tags, footnotes, and HTML
- The page properties at the top in the header

In the dialog, these parts are highlighted in gray so you can see that they stay as they are. If a translation doesn't match these parts, for example because the model left out a page reference, MarkdownCraft tries them one more time individually. If that doesn't work either, the paragraph stays in the original, and a note at the bottom tells you how many parts are affected.

## Read aloud
<!-- deckt: befehl:sprache.vorlesen -->

The page menu has "Read aloud" under "Language", and `Mod+Alt+V` does the same thing. MarkdownCraft reads the whole page out loud from the top. If you only want to hear part of it, select it and tap the speaker in the menu above the selection.

A bar appears at the bottom center.

- The button in the middle pauses and plays again, the arrows next to it jump one sentence back or forward.
- Next to it you can see which sentence MarkdownCraft is on.
- Tap the voice to open the list of your voices and switch. MarkdownCraft then continues from the current sentence with the new voice.
- Each tap steps the speed up, from 0.8 to 1.5.
- The X ends the read-aloud.

If you switch pages, the read-aloud stops.

## Read along

While a page is being read aloud, the sentence you're hearing is highlighted in yellow. Text that has already been read appears a little dimmer. If the sentence isn't visible, the page scrolls along.

If you type in the page while it's being read, the highlights no longer match what you're hearing. MarkdownCraft then keeps reading the text as it was when it started, and stops highlighting. You can turn read-along off completely in Settings.

## Settings

Under Settings, "Language and voice", you choose what MarkdownCraft works with.

- The translator is the model that does the translating. Your choices are the models that can translate in the hub. Below, you see whether one is loaded right now. If a model is asleep, the hub loads it on the first request, which takes a little longer.
- The backup steps in when the translator can't, for example because the computer it runs on is switched off.
- The target language is the default for the card and the dialog. You can change it there at any time.
- The voice reads text aloud. The button next to it plays a short sample.
- Up to three more voices are available in the bar when you read aloud.
- The speed applies to every reading-aloud session until you change it in the bar.

## If it doesn't work

If the entry is missing from the menu, no translator or voice is ready right now. Under Settings, "Connections", you see under Translate and Read aloud what the problem is, such as a missing connection to the hub or to voiceover.

Your own voices from voiceover appear in the list as soon as MarkdownCraft is allowed to use private voices there. Until then, the voices from the catalog are available.
