---
title: Offline
icon: 🔌
reihenfolge: 3
kapitel: arbeitsbereiche
---
<!-- ausgabe: pro -->
MarkdownCraft works on the go without a home network too. The app launches, you keep writing, and the help, sketches, drawings, and PDFs work as well. MarkdownCraft keeps track of changes to pages in Cloud and on the NAS and sends them as soon as you're connected again. That applies to creating, renaming, moving, or trashing items too.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
MarkdownCraft works without a network. It starts up, you keep writing, and help, sketches, drawings, and PDFs work as well. Your pages live in this browser or in folders on your computer, so MarkdownCraft needs no network for that.
<!-- /ausgabe -->

## Get ready for offline use

<!-- deckt: -->

<!-- ausgabe: pro -->
In the browser and in the app on the home screen, you need to open MarkdownCraft once while on your home network so it has everything it needs when you're offline.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
MarkdownCraft has to load once with a network connection so it has everything it needs offline. This applies in the browser and in the app on the Home Screen.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
1. Open MarkdownCraft on your home network.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
1. Open MarkdownCraft while you still have a connection.
<!-- /ausgabe -->
2. Open Settings with `Mod+,` and switch to the "Info" tab.
3. Wait until it says "Ready offline" there.

<!-- ausgabe: pro -->
After that, MarkdownCraft works offline too. The app for the computer includes everything it needs for that, so that step isn't necessary there.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
After that, MarkdownCraft works offline too.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
In the "Save" tab, you set under "Offline" how many workspaces from Cloud and NAS MarkdownCraft stores for on the go, and how much space their texts may take up. In the browser and in the app on the home screen, you also set there under "Images up to" how much space images and other attachments may take up.
<!-- /ausgabe -->

## What works offline

<!-- deckt: -->

<!-- ausgabe: pro -->
Offline, you have the most recently opened workspaces from Cloud and from the NAS with all texts and handwritten notes, plus everything under "This browser" or "This computer". MarkdownCraft fetches what you opened last first. What another device creates or changes while you're connected shows up here shortly after that.

Whether you also have images and other attachments from Cloud and the NAS depends on where you work:

- In the browser and in the app on the home screen, the images and attachments are there that you've already viewed there since MarkdownCraft became available offline. There are as many as fit under "Images up to" in "Offline". When space runs low, the ones you haven't opened for the longest go first. Anything you've never viewed there is missing.
- In the app for the computer, all images and attachments from Cloud and the NAS are missing offline, because for on the go it only stores pages and handwritten notes.

You can edit pages, write with the stylus, and do everything you can do with a connection in the page tree:

- Create pages, subpages, notes, stacks, and notebooks
- Rename, move, duplicate, and change the order
- Set an icon
- Move something to the Trash
- Insert and reorder pages in notebooks

MarkdownCraft remembers such changes in this browser or on this computer. The page tree shows the new state right away. Anything that is only pending there carries a small clock in the tree. Even if you quit or reload the app, everything stays pending.

Only creating a new workspace and moving something to a different location requires a connection again. MarkdownCraft hides these buttons as long as there's no network.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
Without a network, you still have everything under "This browser" and your folders on this computer, with all the text, images, and handwritten notes. You can edit pages, write with the stylus, and do everything in the page tree that you can do with a network.

Only things that come from the internet, such as embedded videos or images with an address on the web, show up again once you have a network.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## Queued changes

<!-- deckt: -->

The header next to the storage status shows how much is queued, for example "2 queued". Tap it and you'll see the list.

- Each entry says what you did, for example renaming "Note" to "List".
- "Redo" sends the change again right away once there's a connection.
- "Discard" undoes a change before it's sent. The page goes back to how and where it was before, and what you wrote afterward stays. New pages and notes can't be discarded; for those there's the Trash.

As soon as the connection is back, MarkdownCraft sends everything in the order you did it. The clocks in the tree disappear once it's arrived.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## How you can tell there's no connection

<!-- deckt: -->

When you're offline, a plug with a cross appears in the page header. Tap it and you'll see what's going on. If the header is too narrow, "Offline" appears at the top of the page menu, and a gray dot shows on the page menu.

The storage status shows "Waiting for network" for pages from Cloud and NAS. The text is safely stored in this browser or on this computer at that point.

## When the connection is back

<!-- deckt: -->

As soon as the connection is back, MarkdownCraft sends all waiting changes.

- If your sign-in has expired, the header shows "Sign in". Sign in, and the waiting changes will be sent afterward.
- If other devices changed the same lines in the meantime, your change wins. A message tells you how many spots are affected, and the other version ends up in the Trash of Cloud or the NAS.
- Nothing gets lost in handwritten notes. MarkdownCraft merges the strokes and shapes from both devices, as well as the pages of a notebook and the order in the page tree and in stacks. More under [[Handwriting#on-multiple-devices|On multiple devices]].
- If another device has changed something in the meantime that a queued change needs, MarkdownCraft asks you. See [[#when-another-device-was-faster|When another device was faster]].
- A new version of MarkdownCraft never loads in the middle of writing. It comes when you switch pages or workspaces, go to the start page, or bring the app back to the foreground. Until then the header shows "New version", also on the start page and when no page is open. If you tap it, it loads as soon as everything is saved.
- In a new document where you haven't written anything yet, the new version doesn't load on its own. Otherwise the document would be gone afterward.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
## New version

<!-- deckt: -->

A new version of MarkdownCraft never loads in the middle of writing. It comes when you switch pages or workspaces, go to the start page, or bring MarkdownCraft back to the front. Until then, the header shows "New version", also on the start page and when no page is open. If you tap it, it loads as soon as everything is saved.

In a new document where you haven't written anything yet, the new version doesn't load on its own. Otherwise the document would be gone afterward.
<!-- /ausgabe -->

<!-- ausgabe: pro -->
## When another device was faster

<!-- deckt: -->

Sometimes a queued change no longer fits by the time it is sent. MarkdownCraft then shows a message with a choice, and the heading reads "1 to resolve". Until you choose, this change waits, along with everything attached to the same page. Other things are already being sent. MarkdownCraft never deletes anything on its own.

| What happened | What you can choose |
|---|---|
| The name already exists, for example because another device created a page called "Groceries" | "Under new name" takes "Groceries 2". For a new page you can also choose "Merge"; then both texts end up on one page. For a rename or move, "Discard" undoes your change. |
| Another device has renamed or moved the page in the meantime | "Rename anyway" or "Move anyway" works from the new location. "Discard" leaves it where the other device put it. |
| Another device moved the page to the Trash | "Discard" leaves it in the Trash. Whatever you changed after that arrives as a new page. |
| You moved something to the Trash that another device has since changed | "Keep" leaves the page with the other device's change in place. "Move to Trash anyway" puts everything in, including the other change. You can get it back from the Trash. |
| The storage doesn't accept the name | "Under new name" takes a name the storage recognizes. |

Anything you move to the Trash also ends up in the Trash of Cloud or your NAS, even if you created the page on the go.
<!-- /ausgabe -->

## App and browser

<!-- deckt: -->

<!-- ausgabe: pro -->
The app on the home screen and the browser have separate storage. So set up the app once on your home network and use it on the go. Anything that only lives in the browser under "This browser" isn't visible to the app. Here's how to put MarkdownCraft on your home screen: [[Tablet and phone#on-the-home-screen|Add to the home screen]].
<!-- /ausgabe -->
<!-- ausgabe: basic -->
The app on the home screen and the browser have separate storage. The app can't see what's stored in the browser under "This browser", and vice versa. So always work in the same place. Here's how to put MarkdownCraft on your home screen: [[Tablet and phone#on-the-home-screen|On the home screen]].
<!-- /ausgabe -->
