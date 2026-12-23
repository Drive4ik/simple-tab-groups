# Settings — one owner, the storage is the only channel

What a setting of the add-on is, who owns the settings, how a change of one reaches every context,
what tells of a write of the storage, which module reads a setting or follows its change (§6),
how a page ties a field to a setting (§7), and what the options page shows while the add-on is not
working (§8). The code is `addon/src/js/settings.js` (the owner), `storage.js` (the events of the
storage), `constants.js` (the keys and the values of a new install), `mixins/options.mixin.js` (the
pages), `wait-background.js` and `options/options.js`; the browser facts are `BEHAVIOR-STORAGE.md`
§1–§6 and §9.
What the two modules promise, scenario by scenario, is in the specs `settings` and `storage`; how
an event is named and what a handler gets is `DESIGN-MESSAGES.md` §6.

## 1. The settings and their owner

A setting is the value under one of the keys of `ALL_OPTION_KEYS`: every key of `DEFAULT_OPTIONS`
but `groups`. Each setting is one key of `storage.local`, written whole. `version` and `groups` are
keys of the storage that are not settings.

The value of a setting is the one the storage holds, and nothing puts a default in its place
(`DESIGN-DATA.md` §1). In a working add-on the storage holds every setting. Before the start has
prepared the data — a new install before its first write, old data before the write of its
migration — a setting the storage has not has no value, and the module gives nothing for it. The
start waits until its write has reached the mirror (§4), so the code that runs after the start
always finds a value; the two modules that read a setting while they load are subscribed to its
change and are brought in line by that write (§6).

`settings.js` owns the settings. A context has one instance of it (`DESIGN-MODULES.md` §1), and
the instance keeps a mirror of the settings in memory:

- `Settings.get(key)` gives a value at once, with no `await`: code reads a setting at the moment
  it uses it and keeps no copy of its own. Without a key it gives all the settings.
- What `get` gives is frozen, to its depth: an edit in place throws. Code that edits a value
  takes `Settings.copy(key)`, the same value as a deep copy of its own.
- `Settings.save(changes)` is the way the code of the add-on writes a setting, in the background
  and on a page alike: a page saves by itself and does not depend on a live background. `save`
  takes a copy of what it was given, so an object of the caller never gets into the mirror, and
  writes every key it was given (§3).
- A key that is not a setting is a mistake of the developer: `get`, `copy` and `save` throw, and
  so does `save` for an argument that is not an object of settings; nothing is written then.

The logger of the module writes the names of the keys and never a value: among the settings are
the path of the backups and the title of the temporary container.

## 2. The storage tells of its writes: `Storage.on`

The storage is the channel between the contexts. A write of `storage.local` is told by the
browser to every context of the add-on, the writer too, with the same change (§4); no message of
the add-on's own carries a change of a setting. A read through `Storage.get` gives what the storage
holds (§9): a key it has not is absent from the answer (`DESIGN-DATA.md` §1).

`storage.js` holds the one subscription of its context to that event and tells its subscribers,
`Storage.on(actions, handler, {skipEqual})`. It takes every event, one by one — each write is a
fact of its own — and takes the object of the event as it is: the copy is made for each handler
that is called, so a write of the groups nobody listens to copies nothing.

For every key of a write the kind of the change is read off the change the browser gives (§1,
§2):

- the old value is `undefined` — the key was not there: `added.<key>`;
- there is no new value — the key is removed: `removed.<key>`;
- both are there: `changed.<key>`. The browser tells of a write of the same value too (§2), so a
  scalar written again as it was gives no event at all, while an object and an array give one on
  every write — they are not compared.

Then come the batch events of the write as a whole, `changed` with the changes and `changed:keys`
with the names alone: the keys an event of a key went out for. A write of nothing but the same
scalars gives none.

**`skipEqual`: a subscriber asks for real changes only.** The value of a key is what the storage
holds; a key it has not has no value. A subscriber with `skipEqual` is called only when that value
became another one. So an object is compared by its content (`Utils.isDeepEqual`): the order of
its keys is no content, and a value written again with its keys in another order is no change.
The first write of a key and its removal are always a change — the key had no value before, or
has none after — and a batch event brings such a subscriber the changed keys alone, or does not
come when there are none. The comparison is made only when a subscriber that asked for it is
there, once per key, and is kept for the handling of that one event of the browser: nothing of it
lives between two writes, so it cannot be out of date. A key nobody listens to with `skipEqual`
is never compared — that is the groups.

A subscriber is told of what comes after it subscribed: nothing is kept for a late one.

`Storage.unsubscribe()` ends the hearing of the storage in its context for good: no subscriber
of `Storage.on` there is called any more, and so none of `Settings.on`; the reads and the writes
go on. It is for the flows that end with a reload of the add-on, the restore of a backup and the
clearing of the data: an event in between could only break something. There is no way back, as
with `unsubscribe` of `listeners.js`, which it calls (`DESIGN-LISTENERS.md` §2). What the browser
tells of `storage.local.clear()` is not measured — §1 measured a removal — and a context that has
unsubscribed does not depend on it.

Each context ends its own hearing. The background does it as the last step of taking its
listeners off (`removeEvents`). A page does it when the background tells it that the add-on is
locked: `lock-addon` on the port of `global.mixin.js`, the message at which the page closes that
port as well. The background cannot do it for a page — a page has an instance of `storage.js` of
its own (`DESIGN-MODULES.md` §1) — and the clearing is started from the options page, which is
open at that moment. A help page has no such port: `global.mixin.js` is the mixin of the popup,
the manager and the options page. The help pages that load `storage.js`, the debug page and the
page that opens a tab in a container among them, are not told and hear the storage until the
reload.

## 3. The mirror follows the storage, a change is judged by the event

`settings.js` is a subscriber of `Storage.on` itself: of `added.<key>` and `changed.<key>` of
every setting, with `skipEqual`. So it hears only of real changes and compares nothing of its
own. On each of them:

- the mirror takes the new value;
- the change is the one of the event: `changed.<key>` brings the old value, while `added.<key>`,
  the first write of the key, has none — the key had no value before it;
- the change is kept until the end of the write; nobody is told yet.

The batch event of the storage, `changed:keys`, ends a write. `settings.js` listens to it without
`skipEqual`, as a signal alone — with `skipEqual` the storage would compare every key of every
write, the groups too. If the write changed a setting, what was kept goes out:
`Settings.on('changed.<key>')` for every changed key, then `Settings.on('changed')` with the
changes and `Settings.on('changed:keys')` with the names. A write that changed none — a save of
the groups — tells nothing.

The events of the keys wait for the end of the write on purpose. A write of several settings is
in the mirror whole by then, so a handler of one key that reads another key of the same write
gets its new value. Told key by key, as the storage tells them, such a handler would read the old
value in every context but the one that wrote, where `save` has put the whole write into the
mirror before any event.

The removal of a key is not listened to. The key of a setting comes with the data of the add-on
and is not removed while the add-on works: only the clearing of the data removes it, after the
contexts have stopped hearing the storage (§2). After a removal the mirror keeps what it had. So
the module tells of the change of a setting alone, and the first write of a key is such a change
without an old value: that is how the write of a new install and the write of a migration reach the
mirror of every context and the subscribers.

**The change is the delta of the event, never the event against the mirror.** In the context
that writes, `set` resolves about 2 ms before the events of that write come (§5). `save` puts the
values into the mirror right after its write, so `get` after `await save()` gives the new value;
the event then brings the same value again. Compared with the mirror, a write would be no change
for the subscribers of the context that made it. The delta of the event knows nothing of the
mirror and gives the same events in every context.

**`save` writes every key it was given, without a look at the mirror.** A comparison before the
write is "read, compare, write" with no queue, and it loses a write twice. Inside a context:
`save` of `false` and at once `save` of `true` over a stored `true` — the second sees `true` still
in the mirror, writes nothing, and the storage ends with `false`. Between contexts: one page
writes `false`, the event has not reached another page yet, that one saves `true` over the `true`
of its mirror and writes nothing. Without the comparison both writes go, and the last one wins
(§6). A write that changes nothing costs an event in every context, dropped at once: a scalar by
`storage.js`, an object by `skipEqual`.

**No queue stands around the writes.** A key is written whole, the writes of different keys do
not meet, and two writers of one key end in "the last one wins", which is what both asked for.
The events come in the order of the writes in every context (§6), so every mirror ends equal to
the storage.

**The subscription stands before the read.** `settings.js` subscribes to the storage and only
then reads the keys of the settings, with nothing awaited in between; the mirror takes those the
storage holds. A write that comes during the read reaches the
mirror by its event, and the read, when it answers, does not overwrite it: the value of an event
is newer than the value read before it (§6). Subscribed after the read, the module would miss
that write and hold the old value until the key is written again.

## 4. A write only into the data of the add-on's format

The format of the data is the major number of `version` (`DESIGN-DATA.md` §2). `save` reads
`version` from the storage right before its write and writes only when its major number equals
the one of the add-on. Otherwise it writes nothing, leaves a `warn`, and nobody is told.
The call answers whether it wrote: `true` — the keys are in the storage, whether or not a value
changed; `false` — refused. A refusal is a rule of the add-on and not a mistake of the caller, so
it is an answer and not a throw.

What that covers: data newer than the add-on; data the migration has read and not written yet —
it writes the data and its version in one write; a new install before the start has written its
data — the data of a new install is written whole, `version` in it (`DESIGN-DATA.md` §3); a
`version` that is no version.

The module keeps no copy of `version`. A copy would be as late as the event that brings it (§5):
a `save` made right after the write of the migration would be judged by the version from before
it. A read made after a write has resolved gives what was written — every turn of the queue of
the groups reads what the turn before it wrote (`DESIGN-QUEUES.md` §1). The price is a read of
one key at every `save`.

**`save` does not wait for the start of the background.** It is one call for the background and
for a page: a page saves with no background alive, and the start of the background saves through
it too. What a wait for the start would guard is guarded otherwise. Data newer than the add-on
and data in the middle of a migration are refused by their format, above. And the start writes no
snapshot of the whole data over the storage: the groups go in a write of their own, and of the
settings the start writes two, through `save` and only when it has a reason to — the place of the
auto backup, when the host cannot be used, and the default group, when it names a container that is
gone (§6). So a setting saved while the background starts stays as it was saved.

**The start goes on once its write is heard.** The mirror of the background is read when its
modules load, before the start has prepared the data, and the write of the start — the data of a
new install or the result of a migration — reaches it by its event, a moment after that write has
resolved (§5). So `initLocalData` subscribes to the change of `version` before it writes, waits
for that event after the write, and only then answers (`DESIGN-DATA.md` §4). Such a write always
changes `version`: a new install adds the key, a migration puts the version of the add-on in place
of an older one. The storage tells every key of a write and then the write as a whole in one run of
the code, so by the time the start goes on the mirror holds the whole write and its subscribers are
told: the alarms, the menus and the title of the temporary container the start sets up next read
the settings right.

The start takes the settings of the browser it applies and the place of the auto backup from the
data the migration gave it; the mirror holds the same values by then.

## 5. The events of the settings: `Settings.on`

`Settings.on(actions, handler)` tells of the settings alone and of real changes alone:
`changed.<key>` with `{key, oldValue, newValue}`, then `changed` with `{changes}` and
`changed:keys` with `{keys}`, once per write that changed a setting. The fields are those of the
events of the same names of `Storage.on`; the first write of a key has no old value. When each of the events of the two modules comes is a table in the spec of each: the
spec `storage`, the scenario "Every event without skipEqual and with it", and the spec `settings`,
the scenario "Every event of a setting".

`Settings.on` names its events, so a subscription to any other name throws: `changed.groups`, a
mistyped key, `added.<key>`, `*`. It takes no prefs: with `skipEqual` it throws too, since the pref
would promise every write and the module tells of real changes whatever it is given.

Which of the two to ask:

- A setting is read with `Settings.get(key)` where it is used; a reaction to its change is
  `Settings.on('changed.<key>')`.
- A key that is not a setting, `version`, is heard through `Storage.on`.
- The groups are better not heard through `Storage.on`: every save of the groups would hand the
  handler a copy of the old groups and of the new ones, and with `skipEqual` compare them as
  well. `Storage.on('changed')` hands the same copies on a write of the groups; a subscriber that
  needs the names takes `changed:keys`.

What both have in common:

- The event comes in every open context, the one that wrote too (§4), and there after `save` has
  resolved (§5): `Settings.get` gives the new value at once, the handlers are called a moment
  later. By the time a handler is called, `Settings.get` gives the new value of every key of that
  write, in every context (§3).
- A handler gets a copy of the message of its own and may edit it; what `Settings.get` gives it
  may not. A handler that throws stops nobody: the error goes into the log of the module and the
  saved errors, with no notification (`DESIGN-MESSAGES.md` §6).

## 6. Who reads and who is subscribed

A module reads a setting where it uses it and keeps no copy of it: the value is the last one
written, by whatever context. A module that has a thing of its own to bring in line with a
setting subscribes to the change of that key, so the reaction lives next to the thing it changes.

Read at the moment of use:

- `tabs.js` — `showTabsWithThumbnailsInManageGroups` before it takes the thumbnail of a tab,
  `colorScheme` for every message it sends to the content script of a tab;
- `windows.js` — `createNewGroupWhenOpenNewWindow` when a window opens without a group;
- `sub-groups.js` — `cloneSubGroupsWhenMovingTabs` when a part of a sub-group moves to another
  group (`DESIGN-SUB-GROUPS.md` §7);
- `groups.js` — `alwaysAskNewGroupName` when the user creates a group,
  `showNotificationAfterGroupDelete` after a group is removed, `showArchivedGroups` for the item
  of a group in the context menus, and `defaultGroupProps` (below);
- `bookmarks.js` — `defaultBookmarksParent`, the folder the groups are exported under;
- `file.js` — `autoBackupFilePath`, to open the folder of the backups;
- `sync/cloud/cloud.js` — `syncOptionsLocation` at the start of a sync;
- `menus-tab.js` and `menus-link.js` — `showContextMenuOnTabs` and `showContextMenuOnLinks`
  whenever they build or update the menu of their context;
- `background.js` — `openManageGroupsInTab` when the manager is opened, `syncEnable` when the
  action that starts a sync comes and when the alarm of a retry runs, `autoBackupIncludeTabFavIcons` and
  `autoBackupIncludeTabThumbnails` when the alarm of the auto backup runs, the three keys of a
  schedule when its alarm is set (below), `autoBackupLocation` when the permission for the host is
  taken away, `browserSettings` when the permission for them is granted. The restore of a backup
  that does not clear the data takes `hotkeys`, to join them with those of the backup, and
  `defaultGroupProps`, the base of every group it restores;
- `addon-data.js` — a copy of all the settings, whenever the data of the add-on is asked for as
  one object (below).

**The data of the add-on as one object.** A backup and a sync begin with the same thing: the
settings, the version of their format, the groups with their tabs and the containers those groups,
their tabs and the default group use, in one object. `AddonData.load` builds it, and both take it from there, so a new key of the
data is added in one place and neither of the two can miss it. A backup asks the same call for
the pinned tabs: they name containers too, and the containers are cleaned and described once,
over everything the object names. The same module holds the passes
over the containers that whole object names (`DESIGN-GROUPS.md` §8). The settings in it are a copy from
the mirror (§1), not a read of the storage: the object is the caller's own, and the merge of a
sync writes into it. What is in the data is the keys of the settings, `version` and `groups`
(`DESIGN-DATA.md` §1); the other keys of the storage — the tabs to restore, the token and the
file name of the gist — go neither into a backup nor to the cloud. The module knows the add-on, a caller knows where the
data goes. The backup leaves an empty auto backup unsaved and turns the pinned tabs and the
tabs of every group into the form of a file. The sync names the default container the way the
cloud does, and turns it back before it writes.

**The default group.** `Groups.getDefaults` gives `defaultGroupProps` as a copy (§1), and its
callers take it as their own: a new group is built of it, and the removal of a group edits it.
`Groups.remove` reads a setting, changes it and writes it back: a removed group that the default
group named as the one for the tabs no rule caught leaves the default group too. It reads the
default group right before that write, after the tabs of the removed groups have closed, and not
at the start of its turn. Closing the tabs can take seconds, and an edit of the default group
made on a page meanwhile would be overwritten by the copy from before it. Between the read and
the write stands one save of the groups.

A container that is gone leaves the default group as it leaves the groups (`DESIGN-GROUPS.md` §8):
the setting is cleaned and saved together with the groups, in the same turn of the queue of the
groups (`Groups.replaceGoneContainersInStorage`), when a container is removed and once
in the start of the add-on. The data of the add-on asked for as one object (`AddonData.load`), before
a backup and a sync, cleans its own copy and saves nothing: that turn may still be waiting. A key
that is left as a clean group has it leaves the setting. An id that stayed would stop every sync, which names the containers of
the default group too, and would pass to every new group.

**The sync.** A cloud sync reads the settings, changes them and writes them back too: it takes
them with the rest of the data of the add-on (above), merges that with the data of the cloud and
saves the result. Between its read and its write lies the whole merge, and a queue around `save`
would not guard that. So of the settings the sync saves only those the merge gave another value,
and passes the rest by:

- a setting the user changed after the sync had read the settings, and the merge left alone,
  stays as the user set it: what the sync read is not written over it;
- a setting the merge changed takes the value of the merge, whatever was saved meanwhile. The
  merge changes a local setting only when the cloud is trusted (`DESIGN-CLOUD-UPLOAD.md` §1), and
  the value is the one of the cloud. A setting the user changed before that read is to the merge
  a difference from the cloud like any other;
- a merge that changed no setting saves none, and nobody is told;
- a merge that changed the settings alone saves them and nothing else: the groups are not written
  and the tabs are not walked (`DESIGN-CLOUD-UPLOAD.md` §7).

The merge goes over the settings of the cloud alone: a key of the cloud data that is not a setting
is never saved. The local-only settings — of the auto backup and of the sync itself — are not
settings of the cloud: each device keeps its own, they neither go to the cloud nor come from it
(`DESIGN-DATA.md` §1). Locally every setting of the cloud has a value: it is in the mirror (§1). A
gist of the format of the add-on has it too: the data of the gist is checked for the keys of its
format before the merge (`DESIGN-CLOUD-UPLOAD.md` §7). Only a gist of an older format may lack a
setting, one its format did not know. The merge gives the gist the local value then and compares
nothing: trust settles which of two values wins, and the gist has none. For every other setting
the merge is a plain comparison: when the two values differ, the side that is trusted wins. The
default group is merged apart, key by key, and is saved whole once one of its keys has changed.

Subscribed to `Settings.on('changed.<key>')`:

- `tabs.js` — `showTabsWithThumbnailsInManageGroups`. The cache is told whether the thumbnails
  are in use at the load of the module and at every change (`DESIGN-PARAMS.md` §2), in the
  background and on a page alike.
- `containers.js` — `temporaryContainerTitle`. The title in the memory is the setting at the load
  of the module. On a change the instance that hears the events of the containers, the
  background's (`DESIGN-MODULES.md` §1), renames the temporary containers there are and tells every
  context of the new title, `updated.temporary` of `Containers.on` (`DESIGN-MESSAGES.md` §6), with
  no temporary container to rename as well; the renamed containers reach the other contexts ahead
  of that event. Every other
  instance, the second one of the background and the one of a page, only takes the new title into
  its memory. The containers to rename are found by the old title, which the event carries, and
  not by the title in the memory. The two instances of the background share that memory
  (`DESIGN-MODULES.md` §2) and both hear the event: the other one may have put the new title there
  first, and no container carries that title yet. With the old title of the event the order of
  the two handlers does not matter. The first write of the key, a new install or a migration that
  adds it, brings no old title: no container carries a title to rename then, and the title only goes
  into the memory. The restore of a backup names the title in the memory as the old one.
- `menus-tab.js`, `menus-link.js` and `menus-bookmark.js` — `showArchivedGroups`, the first two
  the key of their own menu as well; from `addListeners` to `removeListeners` of the background.
  A handler looks at the menu as it is, not at the change alone. The menu of a context is created
  when its setting is on and the menu is not there, and removed when the setting is off and the
  menu is there. The items of the groups are updated for `showArchivedGroups` only while the menu
  of the context is there — for the bookmarks, while their permission is granted; a menu that is
  not there yet is built by the settings of the moment it is built at. So the handlers of two
  keys of one write may run in either order: an event of the storage has the keys in the order of
  the written object (`BEHAVIOR-STORAGE.md` §14), and that order is up to the one who writes. Each
  handler is a transaction of the menus (`DESIGN-QUEUES.md` §2).
- `menus-main.js` — `temporaryContainerTitle`, from `addListeners` to `removeListeners` of the
  background as well. The menus of tabs, links and bookmarks each have an item that opens a
  temporary container, named by that title, and an item gets its title when its menu is built. So
  on a change the menus of the three contexts are built anew, the way they are when a group is
  added, in one transaction of the menus. The new title is in the memory of `containers.js` by
  then: its handlers put it there at once, and the menus are built after the wait for the
  transaction.
- `background.js` — from `addEvents` to `removeEvents`, with the other listeners of the
  background:
  - `hotkeys` — the new list goes to the content script of every tab that is not discarded: a
    content script reads the hotkeys once, when its page loads, and keeps them;
  - `autoBackupEnable`, `autoBackupIntervalKey`, `autoBackupIntervalValue` — the alarm of the auto
    backup is set anew, counted from the last backup, or removed when the backup is off;
  - `syncEnable`, `syncIntervalKey`, `syncIntervalValue` — the same for the alarm of the sync,
    counted from the last sync;
  - `browserSettings` — they are applied to the browser, while the add-on has the permission for
    them.

  The background makes sure the browser has the stored settings of the browser, wherever they came
  from: at its start, when the permission is granted — the user may grant it on the page of the
  add-on in the browser itself, with no page of the add-on open — and at a change, which a sync
  brings as well. The options page applies them by itself too: it needs the answer of the
  browser at once, what was really set. After a save of the page the background applies the same
  values once more, and that changes nothing: a setting the browser already has is not written.

  A subscription speeds a reaction up, it is not the only way to it: but for the hotkeys, each of
  these reactions is a function of the state, and the start of the add-on runs it too — it sets
  both alarms and applies the settings of the browser. `removeEvents` ends with
  `Storage.unsubscribe()` (§2).

## 7. The pages: a field and its setting

The popup, the sidebar, the manager, the options page and three blocks inside it — the two of the
place of the backups and the one of the sync — share `options.mixin.js`. A template cannot stand on `Settings.get`: what it
gives is frozen and not reactive, and a field edits its value in place. So the mixin gives its
component `options`, a reactive copy of all the settings (§1), and ties a field to its setting
both ways. The copy is taken when the component is created: the settings are there at once, and
a page waits for nothing before it shows them.

**From the setting to the field.** The mixin is subscribed to `Settings.on('changed:keys')` and
puts a fresh copy of every changed key into `options` — any key, whoever wrote it: this page,
another one, the background, a sync. The subscription ends with the component: the blocks of the
options page are created and destroyed while the page lives.

**From the field to the setting.** The watchers of the fields are put once, when the component is
created. For the keys the component lists (`optionsWatchKeys`) a watcher saves the value as it
is. A field that needs a check of its own gets its watcher in `addCustomWatchers` of the
component, a method the mixin calls. It is a call and not an event, because the hook of a mixin
runs before the hook of its component: an event raised there would be heard by nobody.

A watcher cannot tell the input of the user from a value the mixin has just put into `options`:
both are a change of the same field. One rule tells them apart: **a watcher works only while the
screen shows something else than what is saved.** It compares the field with `Settings.get` — a
scalar as it is, an object by its content, as the storage does (§2) — and leaves when they are
equal. When they differ:

1. the function of the watcher checks the input and gives the value to save. `undefined` means
   it refused: nothing is saved, and the field keeps what the user entered;
2. the value is saved, `Settings.save`;
3. the field gets what is saved now, a copy of the setting.

What comes of it:

- A value that came by an event is on the screen and in the settings alike: the watcher leaves,
  and nothing is checked or saved a second time. So the settings of the browser a sync brought
  are not applied by the options page, that is the background's (§6).
- An input the function corrected. `50` is saved, the user enters `99`, the function gives `50`:
  the field gets `50`, the watcher runs once more and leaves. No event is needed for it, and a
  write of the same value gives none (§3).
- An input the function turned down by giving the former value, as a path of the backups the
  add-on cannot write to: the field gets the saved path back.
- A save that was refused (§4): the field gets the saved value back.

**What a page applies when it is created.** The settings are in `options` from the start, so
nothing changes at the load and no watcher wakes. What a page shows by a setting it applies
itself: the color scheme and the full width of the popup by watchers that run at once, the
thumbnails of the manager once its groups are loaded — the manager takes the thumbnails its tabs
lack.

**The hotkeys are edited in a draft.** A field shows what is saved, but for the hotkeys. Their
editor shows the rows the user has not finished and two rows with one combination, highlighted,
while only a clean list is saved: without the repeats, and only when every row has an action and
a whole combination. The saved list, put back on the screen, would wipe the row the user is
editing. So the draft is a state of the editor — a list of the options page of its own, not a
setting among `options` — and one function says what a draft is saved as: the clean list, or
nothing while a row is unfinished.

- The draft changed: when it has a clean list and that list differs from the saved one, the clean
  list is saved.
- The saved list changed — by the echo of the page's own save, by another options page, by a
  sync: when it equals the clean list of the draft, the draft stays; otherwise the saved list
  takes its place.

So the echo of an own save leaves the draft alone, an edit of another hotkey is saved while a
repeat is on the screen, and a list written elsewhere reaches the page. A row that is not
finished is lost when the hotkeys are changed elsewhere meanwhile: the write of another wins. The
mixin knows nothing of the draft, and `settings.js` knows nothing of whose write an event is.

**Who saves from a page.** A field, through its watcher. The settings menu of the popup and of
the sidebar: it saves a switch directly and shows it when the event comes. The editor of the
default group, `defaultGroupProps` (§6).

Where the options of the sync are kept, `syncOptionsLocation`, is a field like any other, of the
block of the sync: it is known as soon as the block is created and is saved whenever the user
changes it. The token and the file name of the gist are not settings. The block reads and writes
them itself, as plain keys of the place the setting names, the storage of the add-on or Firefox
Sync, and the two places are handled alike.

## 8. The options page while the add-on is not working

The add-on works once the start of the background has finished on data of its own format. The
background keeps the mark of a finished start, `inited`, in the `localStorage` of the add-on: it
takes the mark away when it loads and puts it back at the end of its start. A page of the add-on
takes the add-on as working when the mark is there and the `version` in the storage is of the
format of the add-on (`DESIGN-DATA.md` §2). Otherwise — the background is starting, a migration
runs, the data is newer than the add-on, the start failed — the popup and the manager wait.

The version is the second sign because the mark can mislead: the mark of the last run of the
browser is there until the background has loaded (below). The version in the storage does not
mislead: until the write of the migration it is the old one, until the write of a new install there
is none. A page that took the add-on as working by the mark alone would stand on a mirror of the
settings that lacks keys (§1). The price is a read of one key at the opening of a page.

The options page opens all the same, but shows no setting and does not let the user change the
data. Its entry, `options.js`, creates the page of the settings only in a working add-on, and
otherwise a small page of two things:

- the button of the debug page: that page is for a broken add-on;
- the clearing of the add-on, since it is what brings the add-on back to work. A backup is restored
  after it, into a working add-on, and so never meets data newer than the add-on.

The two pages share the clearing as one component, and the entry sets up what the page needs
whichever of them it shows: the translation of the page, its log and the mixin of every component. The small page is
not the page of the settings with its fields disabled: a disabled field shows the value of a
setting, and an add-on that is not working may have none — the editor of the hotkeys and the list
of the groups would break on a mirror without keys.

`wait-background.js`, the first import of the page, reads both signs. When the add-on is not
working the page loads at once, as the small page, and waits on a port for `i-am-back`, the message
of the background that its start has finished; at that message the page reloads as a whole. So
what the page read at its load holds for its life. The signs are read once: the module gives what
it read, and the entry picks the page by that value and reads nothing of its own. Two reads could
differ, and a page picked by a later one would not be waiting for the message.

The same module reopens the page in the default container when it was opened in a tab of another
one, as it does for the manager. A page in a container has a `localStorage` of its own
(`BEHAVIOR-CREATE-TABS.md` §19): the mark would never appear there, and the page would stay
locked for good.

The lock is a convenience of the page, not the guard of the data, and the mark can still mislead it
both ways. The mark of the last run of the browser is there until the background has loaded: a
page that reads it before that — whether a page can load that early is not measured — is not
locked, when the data in the storage is of the format of the add-on. And the background sends
`i-am-back` to the ports open at that moment: a locked page that opened its port a moment later
stays locked until it is reloaded. What guards the data is `save` itself (§4).
