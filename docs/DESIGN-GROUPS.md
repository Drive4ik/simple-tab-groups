# Groups, tabs and windows — how a group owns its tabs

What a group promises about its tabs and which windows the add-on works in. The code is
`addon/src/js/groups.js`, `tabs.js` and `windows.js`; the browser facts are in
`BEHAVIOR-CREATE-TABS.md`, `BEHAVIOR-MOVE-TABS.md`, `BEHAVIOR-REMOVE-TABS.md` and
`BEHAVIOR-TABGROUPS.md`.

## 1. Pinned tabs are outside the logic

The add-on never touches a pinned tab. The one exception is a tab that cannot be hidden — a
microphone, a camera or a screen share, `Tabs.isSharing`: wherever the add-on would have to hide
it, it pins the tab itself and unbinds it from its group completely (`Groups.pinSharingTabs`, the
first step of `Groups.hideTabs`), and tells the user about it a couple of times
(`thisTabsWerePinned`). A move into an unloaded group (`Tabs.move`) pins such tabs in advance,
before the focus leaves and before the move. Into a loaded group such a tab moves like any
other; its copy on a recreate in another container (`recreate`) is loaded right away
(`allowDiscarded: false`). A pinned tab holds no group and no sub-group: `Tabs.clearPinnedSessions`
drops them — on every pin `tabs.onUpdated` delivers, under the mute of an operation too (a pin is
never an action of the add-on, bar the pin of a sharing tab), on the pin of a sharing tab, and over
every pinned tab at the start of the add-on (§5) and at every window the browser opens (the grand
restore of `windows.onCreated`, once for its whole batch of windows: the pinned tabs of a restored
window are in by the time it reads, `BEHAVIOR-CREATE-TABS.md` §59), for the pins the add-on did
not see.

## 2. The tabs of a group are one block

The tabs of a group always sit next to each other: a contiguous run of indexes with no foreign
tab in between. Every operation keeps the block. A move into a group aims at an edge of the
block (the anchor follows `newTabPosition`), and when that edge is a sub-group the moved
tabs join it. A loaded and an unloaded group must behave the same.

## 3. The options of a group set the state of its tabs

A tab that lands in an unloaded group by any route — a switch of groups, an unload, a move, an
add, the restore of a group or of a window, a sync, the start of the add-on — goes through the
options of the group:

- `muteTabsWhenGroupCloseAndRestoreWhenOpen` mutes it.
- `discardTabsAfterHide` discards it from memory, except an audible tab under
  `discardExcludeAudioTabs`, and except a tab that is empty by its real url (`tab.browserUrl`,
  `Utils.isUrlEmpty`): `Tabs.discard` skips such a tab — there is nothing to free, and a tab in
  reader mode discarded before its url has committed reports `about:blank` until it is activated
  (`BEHAVIOR-CREATE-TABS.md` §35); a skipped tab stays loaded until the next unload of its
  group.

A tab that lands in a loaded group with the mute option (a drag into its window included) gets
its sound back. The add-on's own mute (`mutedInfo.extensionId` is our id, `Tabs.setMute` with
`onlyMutedBySelf`) lives only while the group requires it: wherever the coupling brings a tab to
the state of a group without the mute option — a move, the opening of a group after the option
was turned off, a tab without a group — it is removed; a mute the user set in the browser is
touched only by the "restore when open" option. The speaker button of the popup mutes through
`tabs.update` too, and the browser marks it with our id: the add-on counts such a mute as its own
and removes it the same way — on purpose, the two cannot be told apart without keeping state.

The only coupling is `Groups.hideTabs` / `Groups.showTabs`; without a group (`null`) they just
hide or show, and that is how tabs without a group go in `groups.js` and `windows.js`. Hiding or
showing the tabs of a group past the coupling is forbidden. `Groups.hideTabs` does not touch an
already pinned tab at all, and it returns the tabs it hid: without the pinned ones, but with the
active tab of the window, which the browser refuses to hide (`Groups.apply` finds it in that list and
hides it in a second pass).

The exception is the tabs `createMultiple` (`hideUnloaded`) or `recreate` hides itself: with an
ordinary url they are born discarded; without a url, with `about:`, `data:`, a url over the
length limit or in reader mode (`about:reader`, created by the `openInReaderMode` flag) they are
born loaded, but a new tab has no sound.

## 4. Windows

The add-on acts in normal windows only. The "current" window of a user action — a hotkey, a
browser command, an external extension — is the normal window in focus,
`Windows.getFocusedNormalWindow`; with a private window or a `popup` window (the management
page in its own window) in focus there is no action. The one list past the normal windows is the
one the cleanup of temporary containers gets (`Containers.removeTemporaryUnusedBy`): a
container is removed only when no tab of the browser uses it, so the list comes from
`Tabs.removeUnusedTemporaryContainers` alone — every tab, the pinned ones and the windows of every
type, without sessions — at the start of the add-on and on the reopen of tabs in temporary
containers: a window of type `popup` holds a tab in a container like a normal one, and a container
removed under a living tab leaves the tab alive with the site data of the container wiped
(`BEHAVIOR-CREATE-TABS.md` §60, §61). Taken as given, not measured: a `popup`
window has no tab strip, a tab there cannot be clicked and has no context menu; a private window
is invisible to the add-on (`incognito: not_allowed`), `windows.getLastFocused()` rejects while
it is in focus (by the Firefox sources), and `windowTypes` is not read by that call (MDN). Tabs
that have no window of their own (a restore, the cloud, the archive — `Tabs.createMultiple`) get
one separately: the window of their group when it is loaded, else the window of the group's live
tabs — the kept tabs of the list (`createMissing`: the missing tabs of a group join its live ones,
§2), and for the tabs of closed windows any live tab of the group (`tryRestoreMissedTabs`: a
record may match none of them) — else the normal window in focus, else the first normal window by
id, `Windows.getFirstNormalWindowId`. The tabs of closed windows come back as soon as a window can
hold them: at the start of the add-on, after a window closes and after the browser opens a window
(the leader of the batch of `windows.onCreated`), one run at a time (`MissedTabs`,
`DESIGN-QUEUES.md` §2); the tabs of an unloaded group come back hidden.

`Groups.releaseWindow` takes the group off a window and shows the hidden tabs of that window
without a group: while a group is loaded they are hidden, and with no group in the window nothing
else would bring them back. `Groups.unload` calls it before it hides the tabs of the group, and
the cloud sync calls it for a loaded group the cloud archived (`DESIGN-CLOUD-UPLOAD.md` §7). The
start of the add-on comes to the same state by its own pass over the windows (`initializeGroups`,
§5). The restore of a closed window whose group is loaded in another window (`runGrandRestore`)
takes the group off the restored window by itself and does not show such tabs.

## 5. Start of the add-on

The add-on assumes the browser starts it once the browser itself is fully loaded: the windows,
the tabs and the native groups are restored by then. The one measured start,
`BEHAVIOR-CREATE-TABS.md` §55, had the windows there. A background that finds no normal window —
private and popup windows do not count — attaches no listener: `init` waits for
`windows.onCreated` and reloads the add-on. `initializeGroups` puts the windows and the tabs in
order. A group or a sub-group session left on a pinned tab — a pin the add-on did not see while it
was off, or one that landed between the read of a tab and the write of its group inside one
operation (`Tabs.move`) — is dropped (`Tabs.clearPinnedSessions`, §1),
and the mirror of the cache learns the pinned tabs by that read (`DESIGN-CACHE.md` §1). A live
tab whose session names an archived group is a
leftover of an archiving interrupted between the write of the storage and the closing of its tabs:
its copy already lives in the archive, and the start closes it — after the window sessions are put
in order, because a window left without visible tabs gets a temporary tab bound to the window's
group, and a stale session must not reach it. Not after a backup restore: the restored archives
hold no copies of the live tabs that were there before, so those tabs only lose their group. The
sync does not clean such leftovers, it closes only the tabs its own merge listed.

## 6. Other add-ons

Conflicts with add-ons of the same kind are possible (OneTab, Panorama Tab Groups, Tiled Tab
Groups and the like). The private mode is not supported on purpose (`"incognito": "not_allowed"`).

## 7. A backup restore

`restoreBackup` (`background.js`) materializes the live groups of the backup through
`Tabs.reconcile`: a saved tab takes a live tab with the same url and container, otherwise it is
created (`Tabs.createMultiple`, §4). A container that the restored groups, their tabs, the restored
pinned tabs or the restored default group name (§8) and this profile lacks is matched by name,
color and icon or created (`Containers.findExistOrCreateSimilar`), and all of those get the id it
has here (`AddonData.replaceContainerIds`), before the tabs are reconciled. That pass walks what the
restore brings in and nothing else: the groups the profile had name their containers by the ids of
this profile, and the same id in a backup is another container. The tabs
of a container the backup does not describe get theirs by the settings of their group, a temporary
one where the group keeps the container of a tab (§9). The tabs saved in temporary containers
(`TEMPORARY_CONTAINER`), those among them, share one temporary container created for the restore:
`reconcile` makes it at the first such tab and gives it to the rest.
Without clearing, the current groups stay as they are and only
the tabs of no current group are offered for adoption; with clearing, every tab is free.

The pinned tabs of the backup are created after the groups. One the profile has already is not
created again: a pinned tab with the same address in the same container. For both tabs the
container is the one the tab would open in (`Tabs.getContainerToOpenIn`, §9), the rule `Tabs.create`
opens the tab of the backup by: none for the default one, whatever the browser calls it, a
temporary one for a container that is gone or that the backup does not describe, and every
temporary container is one. So a backup restored in its own profile, any number of times, adds no
copy of a pinned tab.

Then the
add-on reloads, and `initializeGroups` applies the sub-groups of the group loaded in each window
from the storage (`DESIGN-SUB-GROUPS.md` §6).

## 8. The containers the data names

The data names a container by its id in four places: the keys of a group (`newTabContainer`,
`catchTabContainers`, `excludeContainersForReOpen`), the tabs of a group, the default group,
which has the same keys and holds only those the user changed, and the pinned tabs a backup
carries (`pinnedTabs`), which are tabs without a group. Each module knows its own part:

- `containers.js` knows the containers of the browser and nothing of the data;
- `groups.js` knows where a group names a container. `Groups.replaceContainerIds` is the one place
  for it: it walks the keys and the tabs of one group, or the keys of the default group, and asks
  the caller for the id to hold instead of each;
- `addon-data.js` knows the data as a whole, its groups, its default group and the pinned tabs
  of a backup (`AddonData.replaceContainerIds`, `getContainerIds`,
  `useBrowserDefaultContainer`), and walks each of them through the groups module: the pinned
  tabs as a group that has tabs and no keys.

Every pass over the containers of the data goes this way — what goes to a backup and to the cloud,
the mapped ids of a sync and the way back, the new ids of a restore, the cleaning of the
containers that are gone — so a place added to `Groups.replaceContainerIds`, or a part of the data
added to `AddonData.replaceContainerIds`, is added to all of them. The entries of the migration do
not use it: they are frozen.

The data with its containers is built by one call, `AddonData.load`: the cleaning and the
description of the containers go over everything the data names, so nothing that names a container
is added to the data after it. A backup asks that call for the pinned tabs; a sync does not, and
the cloud neither holds a pinned tab nor describes a container for one. A key `pinnedTabs`
somebody wrote into the gist by hand is not of the cloud: it waits aside before the sync walks
the containers of the gist (`DESIGN-CLOUD-UPLOAD.md` §7).

**An open tab may live in a container that is gone.** The browser lets a tab stay open in a
container that was removed (`BEHAVIOR-CREATE-TABS.md` §60), through a restart of the browser too
(§72). `Containers.get` gives no container for
such an id, and `Containers.isTemporary` says no: it is not a temporary one. The id does not go into
the data: wherever the tabs of a group are saved — the archiving of the group, its removal with the
undo, a backup and a sync (`AddonData.load`) — the group goes through the cleaning below first, so
no backup and no gist names or describes that container. The pinned tabs of a backup go through it
as well. A pinned tab has no group whose settings would decide, so a temporary container stands in
for the one that is gone (§9).

**A read before the cleaning gives what the cleaning will leave.** A group names a removed container
until the cleaning has run, a tab of a closed window that waits for a window may name one for long,
and an open tab names one for as long as it lives. A reader that meets such an id names a fallback:
`Containers.get(id, fallback)` gives the container of the fallback when the browser has none for the
id. The fallback repeats the rule of the cleaning below: for the container of a group it is "no
container" (`Groups.DEFAULT_NEW_TAB_CONTAINER`, the value of `newTabContainer` of a group without
one), for a tab
it is a temporary one, after the settings of its group have had their say (`Tabs.getContainerToOpenIn`,
which the cleaning itself asks, §9). An exclusion of the reopening that names such a container does
not hold, as after the cleaning, which takes the id out of the list (`Tabs.getNewTabContainer`). So the
title of a group, the container a new tab of the group gets
(`Tabs.getNewTabContainer`) and a tab that is opened (`Tabs.create`) are the same before the
cleaning and after it. Without a fallback `Containers.get` gives nothing for such an id: a backup
and a sync name none, they need the container as it is.

**A container that is gone leaves the data** (`Groups.replaceGoneContainers`). A key of a group and of
the default group loses it, and after the removal of a container the button and the menus, which
name the container of a group, are drawn anew for the groups that changed. They are drawn anew for
the groups of a container as well when it gets another name, and for the groups that open tabs in
a temporary container when its title changes (`Containers.on('updated')`, `'updated.temporary'`).

A saved tab — one of an archived group, or one of any group a restore or an undo is about to open —
stays, whenever the container was found gone: the container was removed just now, the start of the
add-on found it gone, a restored backup does not describe it, the removal of a group is undone, or a
group is saved with an open tab of such a container (above). A tab of the user is not removed for a
container: another add-on may have removed it, it may be gone for years, as in an archive of an
older version, or the list of the containers could not be read, and then every archive would lose
its tabs for good. Which container the tab gets is §9: the settings of its group decide, and a
temporary one stands in where they keep the container of a tab. The data holds
`TEMPORARY_CONTAINER` for that, as for any tab saved in a temporary container, and the container
itself is made when the tab opens (`Tabs.create`).

The cleaning is three functions of `groups.js`, each with its own subject:

- `Groups.replaceGoneContainers` — one group. It changes the object it is handed and tells whether it
  changed it. It is called by the code that is about to save or to open a group that does not come
  clean from the storage: one with open tabs (the archiving, the removal with the undo,
  `AddonData.load`) or one from outside (the undo of a removal, a restored backup).
  `AddonData.load` hands it the pinned tabs of a backup too, as a group without keys;
- `Groups.replaceGoneContainersInDefaultGroup` — the value of the default group setting, the same
  way, and a key that is left as a clean group has it leaves the value;
- `Groups.replaceGoneContainersInStorage` — what the add-on stores, the groups and the default group.
  It alone saves, in a turn of the queue of the groups, and gives the groups as it left them. It runs
  when a container is removed (`Containers.on('removed')`) — the background puts it on with its other
  listeners, at the end of its start (`Groups.addListeners`) — and once in the start, right before those
  listeners: for the containers removed while the add-on was off or starting. The start puts its
  data in order first and hears the browser after that, so no listener of the background hears what
  that run saves. Before that run the start reads the groups as they are: the readers above give what
  the cleaning will leave. A container removed between that run and the listeners waits for the next
  removal or the next start.

The cleaning does not touch a tab that is open in the browser: what becomes of it is §9.

## 9. The container of a tab in a group

Two settings of a group decide which container a tab of the group lives in: `newTabContainer`, the
container of the group, and `ifDifferentContainerReOpen`, "reopen a tab of another container in the
container of the group", with its exclusions `excludeContainersForReOpen`. The rule is in one place,
`Tabs.getNewTabContainer`:

| The tab is in | The option is off | The option is on |
| - | - | - |
| the container of the group | stays | stays |
| a temporary container | stays | stays |
| no container | goes to the container of the group | goes to the container of the group; stays when "no container" is among the exclusions |
| another container | stays | goes to the container of the group; stays when its container is among the exclusions |

For a group without a container "the container of the group" is no container: with the option on a
tab of another container loses its container there.

The rule is asked at three moments: a tab is created in a group (`Tabs.create`), a tab is moved
into a group (`Tabs.move`), a tab of a group makes a `GET` request (`onBeforeTabRequest`). An open
tab whose container is not the answer is closed and created anew in the answer: the copy lives in
another container, without the site data of the first one.

**A container that is gone** (§8). A tab of a removed container is a tab of another container, and
the same rule decides, the settings of the group as the user set them; an exclusion that names the
removed container does not hold. One thing is added. Where
the rule keeps the container of the tab, an open tab stays as it is, under the id of the removed
container. A tab that is saved or created cannot keep a container the browser has not: a temporary
one stands in, so a tab that was in a container stays in one (`Tabs.getContainerToOpenIn`).

| The group | An open tab: a move into the group, a request | A tab that is saved or created |
| - | - | - |
| has a container, the option is on | is reopened in the container of the group | the container of the group |
| has no container, the option is on | is reopened without a container | no container |
| has a container, the option is off | stays | a temporary container |
| has no container, the option is off | stays | a temporary container |

A tab is saved by the cleaning of §8 and created by `Tabs.create`, and both ask
`Tabs.getContainerToOpenIn`: a tab that was saved and is opened later lands where a tab opened at
once does.
