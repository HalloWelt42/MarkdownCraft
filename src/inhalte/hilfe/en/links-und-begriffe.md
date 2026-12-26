---
title: Links and terms
icon: 🔗
reihenfolge: 8
kapitel: schreiben
---
Links between pages work like in a wiki: you type the title of a page in double square brackets, and MarkdownCraft finds the page even if it ends up somewhere else later. Terms are names with a fixed target that you maintain in one single place.

## Wiki links
<!-- deckt: format:Link intern -->

A wiki link points to another page by its title. MarkdownCraft looks up the page only when it displays it and when you click it. That's why the link keeps working even if you move the page.

1. Type `[[` or `@` and then the beginning of a title.
2. Pick the page from the list.
3. Press Enter. The link then appears with the page title as its text.

If you type out `[[Title]]` in full, the same link appears at the last `]`. If you've already selected text, `Mod+K` opens the links window. There you search for pages in the same field.

```beispiel
More about organizing is under [[Organize pages]].
```

- The search is forgiving and finds matches from the start of a word. You can also type umlauts as ae, oe, and ue. If you haven't typed anything yet, you see the first eight pages by title.
- `@` works at the start of a line or after a space and ends at the next space. With `[[` you can also search for titles that contain spaces.
- If the page doesn't exist yet, the top of the list shows "Create new page".
- If two pages have the same name, MarkdownCraft writes the path without the extension, for example `[[Projects/Alpha]]`.
- MarkdownCraft also understands classic Markdown links like `[Text](Folder/Page.md)`.

## Links to a section
<!-- deckt: format:Anker -->

A link can also jump straight to a heading on a page. Type a `#` after the title, so `[[Seite#`. MarkdownCraft then shows the headings on that page, and you pick one. With `[[#` you see the sections of the page you're currently on. The heading then becomes the link's text.

How MarkdownCraft creates the anchor from the heading is described under [[Blocks#headings|Headings]].

```beispiel
How it works is described under [[Organize pages#rename|Rename]]. Further down on this page: [[#preview-card|Preview card]].
```

## Custom link text
<!-- deckt: -->

A link can show different text than the page title. In the search, type the title followed by a vertical bar `|` and then the text, for example `[[Organize pages|here]]`, and press Enter. So the target comes before the bar, the text after it.

```beispiel
How to delete is described [[Organize pages#trash|under Trash]].
```

In tables, a backslash goes before the bar: `[[Organize pages\|here]]`.

## Links to the internet
<!-- deckt: format:Link extern -->

Links to the internet are just plain addresses. They have a small arrow, and when you hover over them with the mouse, the domain shows up. They open in a new window.

1. Select the text that should become a link.
2. Press `Mod+K` or click the chain icon in the menu above the selection or in the toolbar.
3. Enter the address and press Enter.

If you paste an address while text is selected, the text becomes a link. Addresses you simply type into the text turn into links on their own.

```beispiel
More info is in the [manual](https://example.com/handbuch); an address on its own works too: https://example.com
```

When you hover over a link to the internet while editing, a small bar appears with Open, Edit, Copy, and Remove.

<!-- ausgabe: pro -->
On the outside, MarkdownCraft only opens links that start with `http:`, `https:` or `mailto:`. In the browser they open in a new tab; in the Mac app they open in the default browser or in your mail program. MarkdownCraft doesn't open other links, such as those starting with `file:` or `javascript:`. A message then tells you what the link starts with. They still stay in your text, exactly as you wrote them.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Toward the outside world, MarkdownCraft only opens links that start with `http:`, `https:`, or `mailto:`. They open in a new tab. MarkdownCraft won't open other links, such as ones with `file:` or `javascript:`. A message then tells you what the link begins with. They still stay in your text, exactly as you wrote them.
<!-- /ausgabe -->

## Link via the slash menu
<!-- deckt: slash:link -->

Type `/link` and press Enter. The same window opens as with `Mod+K`, even without selected text. Search for a page in it or enter an address and press Enter. The page title or the address then appears as a link where you typed `/`.

## Link as preview
<!-- deckt: befehl:bearbeiten.linkVorschau, format:Linkvorschau -->

<!-- ausgabe: pro -->
If a link stands alone in its paragraph, MarkdownCraft can show a card with a preview below it. For an address, the card shows the title, description, image, and domain of the website. For a page in the workspace, it shows the title, location, and the first lines. That way you can see what's behind the link right away.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
When a link to a page in the workspace stands alone in its paragraph, MarkdownCraft can show a preview card below it. The card shows the title, location, and the first lines of the page. That way you can see what's behind the link before you follow it.
<!-- /ausgabe -->

Hover over the link and click the newspaper icon "Show as preview" in the small bar or in the preview card. You can also place the cursor in the paragraph and choose "Toggle link preview" in the commands (`Mod+Shift+P`). To turn the preview back off, do the same or click the eye on the card. Press `Mod+Z` to undo the toggle.

<!-- ausgabe: pro -->
```markdown
[Report](https://beispiel.de/bericht) <!-- kt:vorschau -->

[[Projects/Alpha]] <!-- kt:vorschau -->
```
<!-- /ausgabe -->
<!-- ausgabe: basic -->
```markdown
[[Projects/Alpha]] <!-- kt:vorschau -->
```
<!-- /ausgabe -->

<!-- ausgabe: pro -->
- The sync service fetches the title, description, and image once and saves them in the workspace under `.klartext/vorschau/`. The card only shows this saved preview; the website itself is never loaded.
<!-- /ausgabe -->
- When the cursor is in the link, you can use Tab to reach the card and its buttons. Pressing Enter on the card opens the link.
<!-- ausgabe: pro -->
- Use "Refresh" on the card to fetch the preview again. Pages in the workspace don't need that; their preview is always up to date.
- Without a sync service, that is in this browser's storage and in folders on this computer, the preview only exists for pages in the workspace. Previews that are already saved still appear.
<!-- /ausgabe -->
- Click the card to open the link.
- In the file, there's just an invisible comment behind the link. Other programs show a perfectly normal link.
- If you write more text in the paragraph, the card disappears, because the preview only exists for a link on its own.

## Missing targets
<!-- deckt: -->

If a link points to a page that doesn't exist, it's underlined with a dashed line in a warning color.

Click the link; while editing, hold down the `Mod` key. MarkdownCraft then offers "Create page: <Title>". The new page sits next to the current one and opens right away. The preview card on hover also shows "This page doesn't exist yet." with the "Create page" button. And if you type a title after `[[` that doesn't exist, the top of the list shows "Create new page: <Text>".

```beispiel
This link leads nowhere: [[Page that doesn't exist yet]].
```

As long as something else matches, Enter in the list never picks "Create new page" on its own. That way you don't create a file by accident.

## Preview card
<!-- deckt: -->
<!-- bild: vorschaukarte | Preview card above a page link with title, location, and first lines -->

When you hover over a link to a page, a small card with the title, location, and first lines of the page appears after a short pause. Click the card to open the page.

When editing, clicking a link only places the cursor. Hold `Mod` and click to follow the link. In Read view, a single click or tap is enough.

```beispiel
Hover over this link: [[Organize pages]].
```

## Suggestions while writing
<!-- deckt: -->

When you type the title of a page or a term as plain text, MarkdownCraft underlines it with a fine dotted line and suggests a link. Press Tab right after the word and it becomes a link. You can also hover over the word with the mouse and click "Link".

MarkdownCraft doesn't suggest anything in code, in headings, in existing links, or for the page itself.

```beispiel
The word Tables appears in the text. While writing, MarkdownCraft suggests turning it into a link.
```

If that's too much, you can turn off "Suggest links" in Settings under the "Editor" tab.

## Links to this page
<!-- deckt: -->

At the very bottom, every page shows which other pages link to it, each with the sentence the link appears in. Scroll all the way down the page to the "Links to this page" section. It appears as soon as another page links here. Click to open the page the link comes from.

## Mentions without a link
<!-- deckt: -->

Under "Links to this page" you'll find the "Mentions without a link" section. There you see places on other pages where the title of this page or one of its terms appears as plain text. "Link" turns such a place into a link without you having to open the other page. This button is missing in the Read view.

## Terms
<!-- deckt: befehl:navigation.begriffe -->
<!-- bild: begriffe-seite | Terms page with search, list, number of uses, and a row menu -->

A term is a name with a target. The target can be a page, a section, an address, or another term. In the text, only the name appears; the target is listed just once in the directory. When the target moves, you change it there, and all links follow.

You open the directory with "Terms" at the top of the sidebar or with the "Terms" command. A single open file has no terms.

The directory lists all terms, each with its target, variants, description, and number of uses. Above it is a search field. Click the number and you see every place. In the text, a term looks just like any other wiki link. In the workspace, the directory lives as a table in the file `.klartext/begriffe.md`, which any other program can read too:

```beispiel
| Begriff | Ziel | Varianten | Beschreibung |
|---|---|---|---|
| Quick search | Search and jump#quick-search | Search field | A field for pages, text, and commands |
| Callout | Writing/Blocks#callouts | Callouts | Boxes for tips, warnings, and notes |
| Manual | https://example.com/handbuch | | |
| Old project | -> Project Alpha | | Redirect after the move |
```

In the text it looks like this:

```beispiel
With [[Quick search]] you find everything. The preview shows you what a [[Callout]] looks like, and [[Callouts]] leads to the same place.
```

## Create a term
<!-- deckt: -->

Here's how you create a term for a word in the text. The word immediately becomes a link.

1. Select the word.
2. In the menu above the selection or in the toolbar under "More" (the three dots), choose "Create as term". You can also press `Mod+K` or click the chain icon and choose "Create as term" at the bottom of the window.
3. Enter the target in the window, plus variants and a description if needed.

On the Terms page, you can create a term with "New term" without selecting a word first. The name can't contain `[`, `]`, `|`, or `#`.

```beispiel
> [!tip] Give it a try
> Select the word outline here and create it as a term, with the page "Search and jump" as the target.
```

## Change terms
<!-- deckt: -->

On the Terms page, open the menu of a row using the three dots. Whatever you change there applies immediately to all links.

- With **Rename**, everywhere the old name appears as a link, the new one shows up afterward. A link with its own text keeps that text and only gets the new target.
- With **Redirect**, you only change the target. The text in the pages stays as it is.
- With **Merge**, the term is absorbed into another one. Its variants and links come along too. This entry appears as soon as there are at least two terms.
- With **Other folder ...**, the term applies from then on in a different folder or in the whole workspace. More on this under "Terms per folder".

Before each change, the window shows you all the places that will change, sorted by page.

```beispiel
After renaming "Alpha" to "Project Alpha", this reads [[Project Alpha]], and [[Project Alpha|our project]] keeps its text.
```

## Remove term
<!-- deckt: -->

On the page, choose Terms in the menu of the row "Remove". The term then disappears from the directory, and the text in the pages stays as it is. Before that, MarkdownCraft shows you every place that would point into thin air afterward. The term is only deleted when you confirm with "Remove".

## Variants
<!-- deckt: -->

Variants are additional spellings of a term, such as the plural or an abbreviation. MarkdownCraft recognizes them while you write, and they lead to the same target. You enter them in the term's window under "Variants", separated by commas. Capitalization doesn't matter.

```beispiel
| Begriff | Ziel | Varianten | Beschreibung |
|---|---|---|---|
| Callout | Blocks#callouts | Callouts, Info box | |
```

## Redirects
<!-- deckt: -->

A redirect is a term that points to another term. To create one, enter `-> Name` as the target, for example when creating or redirecting. MarkdownCraft resolves chains of redirects. It recognizes loops and doesn't allow them.

If you rename a page and links point to it under the old title, MarkdownCraft creates a redirect from the old to the new title on its own. The message afterward offers "Rewrite links" and shows you every place first.

```beispiel
| Begriff | Ziel | Varianten | Beschreibung |
|---|---|---|---|
| Old project | -> Project Alpha | | Redirect after the move |
```

## Terms per folder
<!-- deckt: -->

A folder is a page with subpages, such as "Astrax" with all the pages for one game. A term applies either in the whole workspace or only in one folder. That way "Matter" can mean something different in Astrax than in Nebelreich, and the two don't get in each other's way.

When you create a term, choose under "Applies to" the whole workspace, the folder of the page you're writing on, or any folder with "Other folder". MarkdownCraft preselects the folder of the page. If the same name already exists in another folder, a note below says so.

A link searches outward from its page: first in its own folder, then in every folder above it, and last in the whole workspace. A term from Nebelreich never applies in Astrax. The card of a link shows which folder its term comes from. The book at the bottom right takes you to the term on the Terms page.

On the Terms page, narrow the list at the top with "All", "Whole workspace" or a folder. The terms are grouped by folder. If the same name also exists in another folder, you see it under "also in".

If you move a page to another folder and its links find different terms there, MarkdownCraft shows you this first, link by link with the old and the new target. Then you choose:

- **Terms from the new folder:** The links follow the terms in the new place.
- **Keep target:** The links keep pointing to their previous target and become a link with a path and its own text for that.

If you rename or move a folder, its terms move along. In the file, the folder has a column of its own:

```beispiel
| Begriff | Ziel | Varianten | Beschreibung | Mappe |
|---|---|---|---|---|
| Matter | Astrax/Economy#Matter | Matters | Raw material for ships | Astrax |
| Matter | Nebelreich/Resources#Matter | | Collected nebula dust | Nebelreich |
```
