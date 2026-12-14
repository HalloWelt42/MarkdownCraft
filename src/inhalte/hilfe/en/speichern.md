---
title: Save
icon: 💾
reihenfolge: 1
kapitel: arbeitsbereiche
---
Normally you don't have to think about saving: MarkdownCraft saves on its own, shortly after you stop typing. At the top of the page header you can always see whether everything is saved.

## Save

<!-- deckt: befehl:datei.speichern -->

If you keep typing without a pause, MarkdownCraft saves no later than 10 seconds after the first change. Only what actually changed gets saved.

Press `Mod+S` to save right away, without waiting for the pause. You'll find the same command under Commands in "Save". If you've turned off auto-save, the header also shows the "Save" button.

## Auto-save

<!-- deckt: -->

<!-- ausgabe: pro -->
You can set whether MarkdownCraft saves on its own and how long it waits after you stop typing. You set this once for all storage, and if needed for each storage separately - that is, for Cloud, NAS, in the browser, Folder on this computer, and in the app. So for example Cloud can save right away while a Folder on this computer only saves when you want it to.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
You can set whether MarkdownCraft saves on its own and how long it waits after you stop typing. You set this once for all storage, and if you need to, for each storage separately: in the browser and for folders on this computer. That way, for example, the browser can save right away and a folder on this computer only when you want it to.
<!-- /ausgabe -->

1. Open Settings with `Mod+,`.
2. Switch to the "Save" tab.
3. Set "Auto-save" and the "Delay" at the top.
4. Below that, under "Per storage", you can choose something different for individual storage.

```beispiel
> [!tip] Only save when you want to
> In Settings, on the "Save" tab, choose "Off" for "Folder on this computer" under "Per storage". The header then shows "Not saved" with the "Save" button until you press `Mod+S`.
```

- "Default" takes over the setting from above. "Off" or, for example, "After 3 s" applies only to that one storage.
<!-- ausgabe: pro -->
- Only the storages that exist in this browser or in the app are listed. Cloud and NAS show up as soon as the sync service is set up.
<!-- /ausgabe -->
- If auto-save is off and you've made changes, MarkdownCraft asks before you switch pages, close the workspace, open the terms, or move the page to the Trash.
<!-- ausgabe: pro -->
  In the app, MarkdownCraft also asks before you quit it with "Quit MarkdownCraft" in the menu, close its window, or restart it. You then choose "Save", "Don't save", or "Cancel", and MarkdownCraft shows you which file is affected where. If you quit the app via the Dock, log out, or shut down the computer, the system doesn't ask MarkdownCraft - see [[App for the computer#menu|App menu]].
<!-- /ausgabe -->
- If you close the tab or window in the browser, the browser shows its own notice. That's all the browser can do at this point.
- When you rename or move pages, unsaved changes are kept and the page stays open. "Rewrite links" and changes to terms save the open page first, because they rewrite files.
- MarkdownCraft always saves a new document without a location right away - see [[Single documents#new-document|New document]].

## Storage status

<!-- deckt: -->

At the top of the header of every page and every document you can see whether everything is saved:

- "Saved 10:41 PM" means everything is in the file. The time is the time of the last save; on another day the date is shown as well.
- "Saving..." means MarkdownCraft is writing right now. A single dot means MarkdownCraft will save on its own shortly.
<!-- ausgabe: pro -->
- "Waiting for network" means Cloud or the NAS can't be reached right now. Your text is safe in this browser or on this computer and will be sent as soon as the connection is back. Nothing is lost.
- "Waiting on you" means a queued restructure on this page is waiting for your decision, see [[Offline#when-another-device-was-faster|When another device was faster]].
<!-- /ausgabe -->
- "Not saved" with the "Save" button means automatic saving is off for this storage.
- "Not saved" in red with "Try again" means something went wrong while saving. Your changes are still there.
<!-- ausgabe: pro -->
  More on this in [[#when-the-storage-wont-accept-anything|When the storage won't accept anything]].
<!-- /ausgabe -->
- "Conflict" with the "Resolve" button means another program changed the file while you were writing in it too. See [[#changes-from-outside|Changes from outside]].
<!-- ausgabe: pro -->
- "Secured 10:41 PM" appears for a new document without a location. It lives in the browser's or the app's storage until you give it a location.
<!-- /ausgabe -->
<!-- ausgabe: basic -->
- "Saved 22:41" appears for a new document without a location. It sits in the browser's storage until you give it a location.
<!-- /ausgabe -->

Tap the status and MarkdownCraft tells you the cause. If the header is too cramped, the storage status appears at the top of the page menu, and a dot on the page menu points to it, see [[View and appearance#narrow-header|Cramped header]].

<!-- ausgabe: pro -->
## When the storage won't accept anything

<!-- deckt: -->

Sometimes Cloud or the NAS doesn't accept a change because the storage is full or the file is too large. Then the header shows "Not saved" in red, and a message explains why. Your text stays in this browser or on this computer. It won't be lost either if you switch pages, reload, or keep writing offline. When you open the page again, it's still there, and the message tells you the reason once more.

- If storage is full, MarkdownCraft tries again on its own: the next time you connect, at startup, and after 1, 5, 15, and 60 minutes, then every hour. Free up space in Cloud or on the NAS, and the change will be sent on the next attempt.
- If the file is too large, the message shows its size and the limit of the sync service. The limit is 100 MB. MarkdownCraft won't send this version again. Make the page smaller, for example by moving large parts to a page of their own, and the new version is sent.
- Renaming, moving, and Trash still work. The held text moves along to the new location or into the Trash as its own file.
<!-- /ausgabe -->

## Changes from outside

<!-- deckt: -->

If another program changes the open file, MarkdownCraft notices and shows the new version, as long as you haven't changed anything yourself. If you've also written in the meantime, the header shows "Conflict". Click "Resolve", then you see both versions side by side and decide which one counts.

<!-- bild: konflikt | Dialog "The file was changed outside the app" with both versions and the buttons Keep mine, Use file version, Later -->

- With "Keep mine" you write your text into the file. With "Use file version" the text from the file counts. With "Later" you take your time. Copy over whatever you want to keep from the other version first.
- If the open file is deleted outside the app, you get a message. If you keep writing, MarkdownCraft creates the file again.
<!-- ausgabe: pro -->
- In Cloud and on the NAS this dialog never appears. Changes from other devices arrive there on their own, and the sync service merges them with yours.
- In the app for the computer, MarkdownCraft watches folders and files itself, see [[App for the computer#changes-from-outside|Changes from outside in the app]].
<!-- /ausgabe -->
