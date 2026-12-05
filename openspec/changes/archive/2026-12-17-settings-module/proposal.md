# Proposal

## Why

The settings of the add-on have no owner. The object `options` lives in the memory of the background
([background.js:61](/addon/src/background.js#L61)), [saveOptions](/addon/src/background.js#L1101) writes it,
and everyone reads the settings on their own: by a fresh read `Storage.get` by key (`groups.js`, `bookmarks.js`,
`file.js`, `cloud.js`, `menus-*`), by a mirror in memory with its own `storage.onChanged` ([tabs.js:36](/addon/src/js/tabs.js#L36),
[windows.js:27](/addon/src/js/windows.js#L27), [sub-groups.js:22](/addon/src/js/sub-groups.js#L22)),
by a mirror that follows nothing ([containers.js:32](/addon/src/js/containers.js#L32)), and the pages — by their own read
in [options.mixin.js](/addon/src/js/mixins/options.mixin.js#L49) and a reread on the port message
`options-updated`. Out of this come six identical `onStorageChanged`, a mirror of the background that lies
after `Groups.saveDefault` ([groups.js:466](/addon/src/js/groups.js#L466)) and after the direct write of
`syncOptionsLocation` in [github-gist.vue](/addon/src/options/github-gist.vue#L102), a double
reread on the options page after a sync, and the last reader of the global functions of the background:
[cloud.js:22](/addon/src/js/sync/cloud/cloud.js#L22) imports [js/background.js](/addon/src/js/background.js)
for the sake of `backgroundSelf.saveOptions`, while under MV3 `getBackgroundPage` does not work. Entry 18 in `TODO.md`.

Now, because the architecture must settle so that it is not rewritten under MV3: the facts
`BEHAVIOR-STORAGE.md` §4–§6 are measured, and one can build on them.

The second reason surfaced at the last group of tasks. The value of a setting whose key is not in the storage
the add-on takes from the defaults: at a read of the storage, in the mirror of the settings and before the migration
of the data. The storage therefore holds only the keys somebody wrote, while the gist and a backup file hold all of
them, and the format of the cloud is never equal to the format of the storage. The data of the gist goes through the
migration without the defaults and is not saved after it, and the merge of the settings patches the difference with the
check "is the key in the cloud". In version 5 `version` lay among the defaults in the same way, and because of it
migrations were skipped. Version 6 is not published, the cloud appears in it: the rule "the data is whole, a key is
added only by a migration" is set now, while there is not a single gist of somebody else.

## What Changes

A change under the hood: the user will see nothing new, and that is the main requirement to it.
Everything the settings do today stays as it is and is written down in the spec `settings`:

- a switch in the menu of the popup or the sidebar is reflected at once on an open options page, and
  the other way round;
- a change of the hotkeys reaches the open tabs, a change of the interval of the backup or the sync resets
  the alarm, a change of the title of the temporary container renames the containers, turning the
  thumbnails on starts capturing them, the switches of the context menu and "Show archived groups"
  rebuild the menus;
- the default group from the options page is applied to new groups.

One new thing the user will see: the options page opened while the add-on is not working (the background is still
starting, a migration is running, the data is newer than the add-on) does not let the data be changed. There is only
the button of the debug page and the clearing of the add-on on it: it does not show the settings, and a restore of a
backup goes into an already cleared, working add-on. When the add-on has started to work, the page reloads itself. A
page opened in a container reopens in an ordinary tab, like the popup and the manager.

And one repair the user will notice: the browser settings (the position of a new tab and
others) that came from a cloud sync are applied in the browser at once. Now they go into the storage
and are applied only after a restart of the add-on.

And a second one: the item "open in a temporary container" in the context menus of a tab, a link and a bookmark
gets the new title at once when the title of the temporary container changes. Now it holds the old one
until the menu is rebuilt.

And two things around the data of the add-on that the user will notice:

- after an update of the add-on to a new major the very first sync uploads the cloud in the new format. From that
  moment a device on the previous major gets "update the add-on" at a sync, until it is updated;
- a restore of a backup with the clearing, in which there are no hotkeys, leaves the hotkeys of a new install, like the
  other settings. Now it leaves an empty list.

A backup of an old version restored without the clearing writes only what it held: the settings its version did not
have stay locally as they were, and a key its group does not have the group takes from the local default
group. The same inside the default group itself: from the backup is taken what its version knew, and
the keys it did not know stay local.

A gist of an older format likewise changes locally only what it held. A setting and a key of a group its
format did not know stay locally as they were, whatever is trusted, and go into the gist. This will show from version 7:
there are no gists of an older format before it.

What changes inside:

- A new `shared-state.js`: `sharedState(key, create)` — one state for all the instances of a module in
  a context (an instance is an import with another query), the promise from `create` is one for all as well. `queue-core.js`,
  `operations.js` and `containers.js` move to it; for `containers.js` this is the cure of No. 51 of
  `BUGS.md`.
- `createEmitter()` in `channel-utils.js` — one assembly of `on`/`off`/`dispatch` for `storage.js`,
  `settings.js` and `broadcast.js`. `dispatch` gives every handler its own `structuredClone` of the
  message; the handlers of `Groups.on`, `Tabs.on`, `Windows.on`, `Cloud.on` get copies in their own context too,
  as they get them in another context from `BroadcastChannel`. A module declares which
  keys of the preferences of a subscription it accepts: `Storage.on` — `skipEqual`, `Settings.on` and the channels — none.
  A subscription with another key throws. `Settings.on` also declares the names of its events: a subscription to
  another name (`changed.groups`, a typo in a key) throws. A handler that threw does not hinder
  the others: the module gives `createEmitter` its logger, the error goes there and into the debug file, without
  a notification.
- `storage.js` hands out the events of the storage, the kind of the change is in the name: `Storage.on('added.<key>', {key, newValue})`
  — the first write of a key; `Storage.on('removed.<key>', {key, oldValue})` — a removal;
  `Storage.on('changed.<key>', {key, oldValue, newValue})` — a write over the former value: for
  a scalar only one that differs, for an object and an array — any, the comparison of big values is left
  to the subscriber; `Storage.on('changed', {changes})` and `Storage.on('changed:keys', {keys})` — all the keys of
  the write for which an event by key went out, of any of the three kinds. A subscriber may ask for real
  changes only: `Storage.on(actions, func, {skipEqual: true})`. Then an object is compared by its
  content, the first write and a removal of a key are always a change, and the batch events carry only
  the keys that have changed. The comparison is computed only if somebody asked for it: `settings.js` asks for
  its keys, and nobody is subscribed to `groups`. The spec `storage`. `createEmitter` gets `prefs` of the subscription,
  the meaning of the keys is decided by the module that hands the events out. One subscription to
  `storage.local.onChanged` per context through `listeners.js`. `Settings.on` has three events: `changed`,
  `changed:keys`, `changed.<key>` — the key of a setting appears together with the data of the add-on and is not removed
  while the add-on works. The first write of a key comes as `changed.<key>` without an old value.
- Before a restore of a backup and before the clearing the add-on stops hearing the storage: `Storage.unsubscribe()`
  is called by the background in `removeEvents` and by a page on `lock-addon` in `global.mixin.js`. A reload always
  follows it, and an event in between is needed by nobody.
- `Groups.on('updated')` carries `{groupId, changeInfo}`, as `Tabs.on('updated')` carries
  `{tabId, changeInfo}`; `external.js` reads the group for the plugins itself. The event of a change goes out
  after the write: a handler that reads the storage sees the new. Therefore
  [normalizeContainersInGroups](/addon/src/js/groups.js#L1129) stops sending `updated` itself, before
  the write of the groups; it is sent by the handler of `Containers.onChanged` ([groups.js:305](/addon/src/js/groups.js#L305))
  after the write.
- The broadcast `updated` of `Containers` puts `containers` next to `action`, without the wrapper `data`, like all
  the other channels.
- The events of the channel `cloud` are the stages of the sync, the subject after the dot: `start.sync`, `progress.sync`,
  `success.sync`, `fail.sync`, `finish.sync`, `request.sync.ui`, `response.sync.ui` instead of `sync-start`,
  `sync-progress`, `sync-end`, `sync-error`, `sync-finish`, `sync-ui-request`, `sync-ui-response`.
  The Vue event `sync-finish` inside the pages is the same name `finish.sync`. The rule of names in `AGENTS.md`
  tells an event about a thing (the past tense) from a stage of a process (the name of the stage).
- A new module `settings.js` — the only owner of the settings: it reads them at the load of the module and
  gives them synchronously (`get`), writes through `save`, follows the storage through `Storage.on` and announces
  the changes to its subscribers by the events `changed`, `changed:keys` and `changed.<key>`. `save` is called by any
  code of the add-on, in the background and on the pages. The module has no import flags, there is one instance in a
  context. The mirror is frozen.
- The modules read `Settings.get(key)` at the moment of use; their own mirrors and the six `onStorageChanged`
  go away, `Storage.isChangedKey` is removed.
- The reactions to a change subscribe to `Settings.on('changed.<key>')` where the thing
  they change lies: the alarms and the hotkeys in `background.js` inside `addEvents`/`removeEvents`, the title of the
  temporary container in `containers.js`, the thumbnails in `tabs.js`, the menus in `menus-*`.
- The pages write the settings themselves through `Settings.save` and learn of the changes from `Settings.on`. Gone are
  `saveOptions`, `options` and `self.options` of the background, `js/background.js`, the port message
  `options-updated`, `BG.saveOptions` from `INTERNAL_MODULES`, `Groups.saveDefault`, the second
  reread of the settings on `sync-end` in `Options.vue`, `optionsLoadPromise` in the mixin and its three
  waits, `optionsReload` with the removal and the setting of the watchers, the mixin event `options-reloaded`:
  the mixin itself calls `addCustomWatchers` of the component once.
- `options.mixin.js` stays as the link of a field with a setting: a reactive copy of the settings for the templates, the
  write of a change that came into it on `Settings.on('changed:keys')` and the watchers of the fields. The watcher of a
  field works only when the screen does not show what is saved. After an input a field shows what is saved: the corrected
  value, or the former one when the input is refused.
- The skip of the hotkeys by the name of the key and of the page in the mixin
  ([options.mixin.js:25](/addon/src/js/mixins/options.mixin.js#L25)) goes away: the mixin puts on the screen any
  change that came. The draft of the hotkeys, with unfinished rows and duplicates, is held by the hotkeys editor
  itself in `Options.vue`, which replaces it only when the list that came differs from its clean form.
  An edit of the hotkeys on a second open options page and the hotkeys from a sync reach the page, and a repeat of
  a combination the user is still editing stays on the screen.
- **BREAKING for the internal behavior:** the check of `inited` in `saveOptions`
  ([background.js:1104](/addon/src/background.js#L1104)) goes away, its intent moves into two places:
  - `Settings.save` writes only when the format of the data in the storage is the format of this add-on: the major
    numbers of `version` and of the manifest are equal. Data newer than the add-on and data the migration has not
    written yet are not touched. It reads `version` from the storage before every write and keeps no copy of its own.
    The call answers whether it wrote: `true` or `false`.
  - The options page while the add-on is not working (there is no `mainStorage.inited`, or the data in the storage is
    not of the format of the add-on) is a separate small component with the debug button and the clearing. It reloads on
    `i-am-back`. This is done by [wait-background.js](/addon/src/js/wait-background.js), which the options page
    starts to import.

  The integrity of the write of the whole object `data` in `init` ([background.js:1656](/addon/src/background.js#L1656))
  no longer needs the check: `init` writes only what it changed (the groups apart, `autoBackupLocation`
  through `Settings.save`). The decisions of the start `init` still takes from the data that
  [initLocalData](/addon/src/js/migration.js#L127) returned: the mirror of the background is loaded before the migration,
  and the write of the migration reaches it by an event a little later.
- A new `version-utils.js` without imports: `compareNumericVersions` (moves from
  [utils.js:553](/addon/src/js/utils.js#L553)), `isDataVersionNewer` (moves from
  [migration.js:63](/addon/src/js/migration.js#L63)) and `isDataVersionCurrent`. All their calls move
  to it. `settings.js` cannot take the comparison from `migration.js`: through `migrations-main.js` that one
  pulls `tabs.js`, which will pull `settings.js`.
- The sync writes only the keys the merge changed, and not all thirty: a switch the
  user touched during the sync and the merge did not concern stays. A sync whose merge
  changed only settings writes only them: it does not write the groups and does not go through the tabs. The merge marks which
  groups it changed, and the sync goes through the tabs of those groups only, not of all. The open pages learn of a
  change of the groups from the module of groups, by the event `updated.all`, and not from the result of the sync: the
  result no longer carries the changes of the merge. The spec `cloud-sync`.
- [json.js](/addon/src/js/json.js) behaves like the native `JSON`, except for cyclic references:
  - `stringify(undefined)` gives `undefined`, not the string `'null'`;
  - `clone` of a value that has no JSON text gives `undefined`;
  - an object met twice without a cycle stays in both places;
  - the replacer gets the native `this`, a replacer array throws.

  The branch of the sync "the key of a setting is not in the cloud" was written for the native behavior. It is removed:
  after the migration the data of the cloud holds every key (below).
- `restoreBackup` takes `defaultGroupProps` from the module, not from the mirror of the background: a restore without
  the clearing applies the actual default values to the groups.
- `Settings.copy(key)` — an unfrozen deep copy for code that edits the value in place.
  `createBackup` and the snapshot of the sync take the settings from `Settings.copy()`, not from `Storage.get()`;
  `Storage.get` puts no defaults in at all (below). [Groups.getDefaults](/addon/src/js/groups.js#L444) gives a copy
  too: [removeRefs](/addon/src/js/groups.js#L642) edits
  `defaultGroupProps` in place when a group is removed.
- A new [addon-data.js](/addon/src/js/addon-data.js): the data of the add-on as one object — the settings, the version, the groups with their tabs and their
  containers. The backup and the sync each gathered them on their own, by two identical pieces. Now both call
  `load`, and a new key of the data is added in one place.
- The log of `Settings` writes only the names of the keys. The debug file anonymizes `autoBackupFilePath` and
  `temporaryContainerTitle`, like titles and file names.
- The event `saved` of the groups with the flag `needBlockBeforeRequest` gets a name by its meaning:
  `updated.needBlockBeforeRequest`. Whether the interception of requests is needed is still decided by the module of
  groups, the background sets and removes the handler on the event. The subscription of the background moves from the body
  of `background.js` into `addEvents` and `removeEvents`. `DESIGN-EVENTS.md` §5.
- A new `docs/DESIGN-SETTINGS.md` (the settings, `Storage.on`), the section "Conclusions for
  the add-on" in `BEHAVIOR-STORAGE.md` without `isChangedKey`; `DESIGN-MESSAGES.md` §6 is extended about the channels
  of the add-on: the names of events, the shape of a message, the copies for the handlers, the exception for objects in
  `changed.<key>`.
- A new `docs/DESIGN-MODULES.md` — a module in a context, what is common to many modules and had no doc of its
  own: the instances of a module in a context, their shared state (`shared-state.js`) and a call of a module
  written as data (`module-runner.js`). The code of `module-runner.js` does not change, it is only described.
- A wrong argument breaks loudly: `Settings.get` and `Settings.copy` throw on a key that is not
  among the settings, `Settings.save` also on an argument that is not an object; `on` of any module throws
  when the handler is not a function, `Settings.on` also on the name of an event not from its list.
- **The data of the add-on holds all the keys of its format, the defaults are mixed in nowhere.** The data of the add-on
  is `version`, `groups` and every setting. It lies in the storage, in the gist and in a backup file. In the storage
  and in a backup file it has every key of the format, in the gist — every one but the local-only settings: those of the
  auto-backup and of the sync itself, every device has its own. Besides the data the gist and a backup carry `containers`,
  a backup also `pinnedTabs`. The defaults are needed once: to create the data of a new install. From then on a key is
  added, changed and removed only by a migration entry, and a major of the version is a migration of the data. The spec
  `addon-data`. What changes:
  - a new install writes the data into the storage whole, not `version` alone;
  - [initLocalData](/addon/src/js/migration.js#L126) gives the migration what lies in the storage, without
    defaults under it. After the migration it checks that the data has every key of the format: on incomplete
    data the add-on does not start. It returns when its write has reached the mirror of the settings;
  - the entry "6" itself adds the keys of the format 6 that the old data lacks: by a frozen list of the values
    of 6.0. So for the storage; to foreign data, a backup file and the cloud, it adds no keys, it only converts what
    is in them. The major 6 is not published, the entry is edited in place;
  - `Storage.get` gives only what lies in the storage. `getKeysData` and `getRaw` go away, a default for
    a key of the data throws;
  - the mirror of the settings holds what lies in the storage. The first write of a key is a change, not a comparison
    with the default;
  - a restore of a backup writes only keys of the data, and with the clearing — the data of a new install and the
    backup over it, with the version marker. Now after it the storage is left without `version`, and the next start
    runs all the migration entries over the restored data;
  - a page of the add-on shows the settings only when the data in the storage is of the format of the add-on;
  - the content script reads the hotkeys from the storage without a default of its own.
- **The cloud goes "read, migrated, saved" to the end.** The spec `cloud-sync`:
  - a cloud of a lower major is migrated and uploaded by the same sync, even when the merge changed nothing.
    Now it stays old in the gist and is migrated in memory at every sync;
  - the stubs of the local groups `{id, uploadToCloud: false}` do not reach the migration entries: they are taken out and
    put back into their places by [cloud.js](/addon/src/js/sync/cloud/cloud.js);
  - what a gist of an older format did not hold the sync takes from the local data, in the merge of its subject and before
    the values are compared: a setting — from the storage, a key of a group — from the same local group, and for a group
    that does not exist locally — as a new local group has it; in the default group the keys the format of the gist did
    not know stay local. After the merge the data of the gist is whole;
  - the merge of the settings is a plain comparison of values. The former block "the key of a setting is not in the cloud", which put
    the default into the gist, is removed; for a setting a gist of an older format does not have the merge gives the local value;
  - the sync has one function per subject: the settings, the default group, the groups, the containers. There are no small
    functions for a single call, `syncData` reads from top to bottom;
  - the local-only settings do not go into the gist: the first gist is gathered from the keys of the cloud. A key of a
    local-only setting written into the gist by hand the sync neither reads nor removes;
  - the data of a gist without `version` or without the default group, and of a gist of the format of the add-on also without
    another key of the cloud, is damaged: the sync stops with an error and writes nothing, neither locally nor into the gist.
    A gist of an older format without a setting gets its local value.
- **The migration knows where the data lies.** [migrate](/addon/src/js/migration.js#L52) gets a mandatory
  argument of the place, `place` — `storage`, `file` or `cloud` — instead of the flag `applyToCurrentInstance`, and
  passes it to the migration entries. Foreign data, a backup file and the cloud, is checked before the entries by the
  migration itself, not by the caller: without `version` or without a list `groups`, every group of which has a list of tabs, the entries
  do not run, and `migrate` answers with the locale key of its place in `error`. The cloud — "GitHub Gist backup has incorrect
  data", a file — "This is wrong backup!". The second key is new, it appears in en, ru and uk. The user sees the same
  refusals as today, the message about a wrong file is now translated, and a file with a group without tabs is refused
  at once instead of breaking the restore dialog.

  Data newer than the add-on the migration recognizes before the check of the shape, by `version` alone: the add-on does
  not know the shape of the next major. To a gist or a file of a higher major it answers "update the add-on", whatever
  their shape.

  The migration entries run in order, and each gets what the previous one left: the keys `remove` of an entry
  are removed from the data right after its function, not after all the entries. From the storage the start removes the keys that
  were in the data before the migration and are not there after it. The function of an entry is called without `this` and
  does not reach its own description: the entry "6" no longer appends a key to its own `remove`. Into `remove` of the entry "6" goes
  `exportGroupToMainBookmarkFolder`, a key of the versions 3.3.8–5.0.2 that no version ever removed from the storage.

  The migration does not refuse the storage: it is the add-on's own data, and what old versions left in it is repaired and
  does not stop the start. A storage without `version` was left by a new install of the versions 5.2–5.3.1: it did not
  write the marker and saved the keys one at a time, so the list `groups` may be absent from it too. The marker of the very
  oldest format is given to it by the start, once per install
  ([initLocalData](/addon/src/js/migration.js#L112)), and the list of groups and the other keys — by the entry "6". A storage with
  a marker does not enter this branch of the start.

  The stubs, the keys of the cloud and where a gist of an older format takes the keys it did not hold stay in
  `cloud.js`: these are traits of the cloud, not of the migration.

  A migration entry divides the data into its own and foreign. The conversion of what the data holds is the same for any place.
  A key that is not in the data the entry gives to the storage only: its value suits its own data, and about the foreign
  data knows the one who applies it — the restore and the sync. The default group both gather by one function,
  `Groups.getMissingDefaultGroupProps` in [groups.js](/addon/src/js/groups.js): the keys of the default group
  that the first group of the data that came does not have stay local.
- **Foreign data is checked where it enters the add-on, from there on it is trusted.** There are four places of entry: the storage at
  the start, the gist, a backup of STG and the backups of other add-ons. Each guarantees the shape of what it lets through, and the modules behind
  it do not check it again. The restore dialog always gives `groups`, as an empty list when no groups are
  chosen; `restoreBackup` and `mapDefaultContainer` no longer check the key of the groups and the tabs of the groups. The rule
  is written into `DESIGN-DATA.md` and into `AGENTS.md`.
- New facts of the browser: what `storage.local.get` gives for a string, an array, an object and a call without an argument for
  a key that does not exist. A round of tests in [test-addon](/test-addon/README.md), the facts — in
  [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md).
- A new [docs/DESIGN-DATA.md](/docs/DESIGN-DATA.md): the data of the add-on, its format and the three places, a new
  install, the migration, the restore. In `AGENTS.md`, the section "Data format and migrations", — the rule: a key of the
  data is added only by a migration entry, a version without a migration is not a major.
- Tests in Node on [browser-stub](/browser-stub/README.md): one test per scenario of the specs without the mark
  `(manual)`. The tests of a task are written before its code. The tests of the sync check what the sync writes into the settings after
  the merge, how its stages are named, the tabs of which groups it goes through and when it tells the pages about the groups;
  the merge of the groups and the tabs itself they do not check.
- The browser stub accepts a manifest from a test: `launch(t, {manifest})` puts the passed keys over
  `manifest.json` of the add-on under test, a key with the value `null` removes it. Such a manifest goes through everything
  the file goes through: the check by the schema of Firefox, the names in `browser.*` by the permissions, `runtime.getManifest()`;
  `fetch('/manifest.json')` of a page gives the same one. The file on the disk does not change. What for: a test needs an add-on of another
  version or with other permissions, and until now that was a folder of its own in `browser-stub/fixtures/` and a test file
  of its own in a process of its own. The tests of two such folders, `host-addon` and `all-urls-addon`, move into
  [browser-stub.test.js](/browser-stub/browser-stub.test.js), the folders and their test files are deleted. Gone are also two
  folders of the check of the locales, `no-default-locale-addon` and `no-locales-folder-addon`: their manifests differed by one
  key `default_locale`, and their test started a separate process. An import with attributes in a module of the add-on,
  `with {type: 'json'}`, is not modeled by the stub, and now it says so: `NotModeledError` instead of `SyntaxError`.
  This does not touch the code of the add-on and the tests in `addon/test/`. The spec `test-browser`.
- New facts of the browser about the order of keys in the storage: a value comes back with its keys in the order in which
  it was written, in all three areas and after a restart of the browser; the whole area `storage.local` gives the keys by
  their names, `storage.session` — in the order of the first write, `storage.sync` — of the last one; one write of several keys
  comes as one event with the keys in the order of the written object. The round
  [round-50.js](/test-addon/tests/round-50.js), the facts — [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) §11–§14.

Outside the scope of the change:

- the renaming `options` → `settings` across the project (the names of the constants, of the mixin, of the folder of the page,
  of the storage key `syncOptionsLocation`): a separate talk at the end;
- the keys of the data are not renamed, and there is no new migration entry: what changes is the rule by which a key
  gets into the data, and the entry "6", whose major is not published yet;
- `storage.sync` and the keys `githubGistToken` / `githubGistFileName`: these are not data of the add-on, they live as they
  lived and are read with their own defaults `DEFAULT_SYNC_OPTIONS` (Findings).

## Capabilities

### New Capabilities

- `settings`: the settings of the add-on — how they are read, saved, kept in agreement between the background and the
  pages, and what follows a change of each of them.
- `cloud-sync`: the cloud sync; in this change seven requirements — what the sync writes locally after the
  merge, which groups it brings in order in the browser and when it tells the pages about them, what it does with a cloud of an
  older format and where it takes the keys that one did not hold, and what with a damaged cloud and with the local-only
  settings.
- `addon-data`: the data of the add-on — what it consists of and where it lies, who creates the data of a new install, how
  data of an older format is brought to the format of the add-on and what a restore of a backup writes.
- `events`: the events the modules of the add-on raise for each other and for the pages through `on`
  (`Groups.on`, `Tabs.on`, `Storage.on`, `Settings.on`, …): what a handler gets and what the name of an
  event says.
- `storage`: the storage of the add-on as the modules see it: what a read gives, what an event about a write of a
  key tells and how a subscriber asks for real changes only (`skipEqual`).

### Modified Capabilities

- `test-browser`: a new requirement — the launch of a profile changes keys of the manifest of the add-on under test.

## Impact

- New: [settings.js](/addon/src/js/settings.js), [shared-state.js](/addon/src/js/shared-state.js),
  [version-utils.js](/addon/src/js/version-utils.js), [addon-data.js](/addon/src/js/addon-data.js),
  [docs/DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md), [docs/DESIGN-MODULES.md](/docs/DESIGN-MODULES.md); the tests
  [shared-state.test.js](/addon/test/shared-state.test.js),
  [version-utils.test.js](/addon/test/version-utils.test.js),
  [events.test.js](/addon/test/events.test.js), [storage.test.js](/addon/test/storage.test.js),
  [settings.test.js](/addon/test/settings.test.js), [cloud-sync.test.js](/addon/test/cloud-sync.test.js),
  [json.test.js](/addon/test/json.test.js) and
  a gist for the tests with a run of the sync [github-gist-prop.js](/addon/test/github-gist-prop.js).
- Moving to `shared-state.js`: [queue-core.js:15](/addon/src/js/queue-core.js#L15),
  [operations.js:9](/addon/src/js/operations.js#L9), [containers.js:22](/addon/src/js/containers.js#L22).
- Removed: [js/background.js](/addon/src/js/background.js); `saveOptions`, `options`,
  `resetLocalBackupAlarm`/`resetSyncAlarm` stay but read the module; `Storage.isChangedKey` in
  [storage-utils.js](/addon/src/js/storage-utils.js#L51); `Groups.saveDefault` in
  [groups.js](/addon/src/js/groups.js#L466); the name of the event `saved` in [groups.js](/addon/src/js/groups.js#L390);
  `options-updated` in [messages → global.mixin.js](/addon/src/js/mixins/global.mixin.js#L14).
- Changing: [storage.js](/addon/src/js/storage.js), [channel-utils.js](/addon/src/js/channel-utils.js),
  [broadcast.js](/addon/src/js/broadcast.js), [background.js](/addon/src/background.js),
  [tabs.js](/addon/src/js/tabs.js), [windows.js](/addon/src/js/windows.js),
  [sub-groups.js](/addon/src/js/sub-groups.js), [groups.js](/addon/src/js/groups.js),
  [bookmarks.js](/addon/src/js/bookmarks.js), [file.js](/addon/src/js/file.js),
  [containers.js](/addon/src/js/containers.js), [menus-tab.js](/addon/src/js/menus-tab.js),
  [menus-link.js](/addon/src/js/menus-link.js), [menus-bookmark.js](/addon/src/js/menus-bookmark.js),
  [menus-main.js](/addon/src/js/menus-main.js),
  [cloud.js](/addon/src/js/sync/cloud/cloud.js), [options.mixin.js](/addon/src/js/mixins/options.mixin.js),
  [global.mixin.js](/addon/src/js/mixins/global.mixin.js),
  [default-group.mixin.js](/addon/src/js/mixins/default-group.mixin.js),
  [github-gist.vue](/addon/src/options/github-gist.vue), [Options.vue](/addon/src/options/Options.vue),
  [Popup.vue](/addon/src/popup/Popup.vue), [Manage.vue](/addon/src/manage/Manage.vue),
  [external.js](/addon/src/js/external.js), [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js),
  [edit-group.vue](/addon/src/components/edit-group.vue),
  [backup-location-host.vue](/addon/src/options/backup-location-host.vue),
  [backup-location-downloads.vue](/addon/src/options/backup-location-downloads.vue),
  [stg-debug.js](/addon/src/help/stg-debug.js), [utils.js](/addon/src/js/utils.js),
  [migration.js](/addon/src/js/migration.js), [host.js](/addon/src/js/host.js),
  [sync-storage.js](/addon/src/js/sync/sync-storage.js),
  [wait-background.js](/addon/src/js/wait-background.js), [options.js](/addon/src/options/options.js),
  [sync-cloud.mixin.js](/addon/src/js/mixins/sync-cloud.mixin.js), [json.js](/addon/src/js/json.js).
- The docs: the new `DESIGN-SETTINGS.md` and `DESIGN-MODULES.md`;
  [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) "Conclusions for the add-on";
  [DESIGN-EVENTS.md](/docs/DESIGN-EVENTS.md) §5 — the handler of requests follows the write of the groups into the
  storage; [DESIGN-MESSAGES.md](/docs/DESIGN-MESSAGES.md) §6, the channels of the add-on;
  [DESIGN-PARAMS.md](/docs/DESIGN-PARAMS.md) §2, the mention of `Cache.setUseThumbnails` stays true;
  [DESIGN-LOGGER.md](/docs/DESIGN-LOGGER.md) §5 and §8:
  the anonymizing of `autoBackupFilePath` and `temporaryContainerTitle`;
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7: the names of the events of the channel `cloud`;
  [addon/test/README.md](/addon/test/README.md): the test files of the modules.
- `TODO.md`: entry 18 is removed after the confirmation of the developer; `BUGS.md`: entry 51 — after
  the confirmation, when the check in the browser shows the line `Containers.onChanged listener`; entry 30 — together
  with the edit of `json.js`.
- The plugins are not concerned: `storage.js`, `channel-utils.js` and `broadcast.js` are not in the list of the modules shared with
  the plugins (`DESIGN-LISTENERS.md` §4). `module-runner.js` is in it, but its code does not change.
- The data of the add-on without mixing in:
  - new: [options-locked.vue](/addon/src/options/options-locked.vue),
    [clear-addon.vue](/addon/src/options/clear-addon.vue), [docs/DESIGN-DATA.md](/docs/DESIGN-DATA.md),
    the tests [addon-data.test.js](/addon/test/addon-data.test.js), the prop of the tests
    [fresh-data-prop.js](/addon/test/fresh-data-prop.js), the round
    [round-49.js](/test-addon/tests/round-49.js);
  - changing: [migration.js](/addon/src/js/migration.js),
    [migrations-main.js](/addon/src/js/migrations-main.js), [constants.js](/addon/src/js/constants.js),
    [storage.js](/addon/src/js/storage.js), [storage-utils.js](/addon/src/js/storage-utils.js),
    [settings.js](/addon/src/js/settings.js), [background.js](/addon/src/background.js),
    [cloud.js](/addon/src/js/sync/cloud/cloud.js), [github-gist.vue](/addon/src/options/github-gist.vue),
    [content-script.js](/addon/src/web/content-script.js),
    [wait-background.js](/addon/src/js/wait-background.js), [options.js](/addon/src/options/options.js),
    [Options.vue](/addon/src/options/Options.vue);
  - the tests: [storage.test.js](/addon/test/storage.test.js), [settings.test.js](/addon/test/settings.test.js),
    [cloud-sync.test.js](/addon/test/cloud-sync.test.js), [events.test.js](/addon/test/events.test.js);
  - the docs: [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §1–§6 and §8,
    [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) — the new facts about a read and "Conclusions for the add-on",
    [DESIGN-MESSAGES.md](/docs/DESIGN-MESSAGES.md) §6, [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md)
    §6 and §7, [browser-stub/README.md](/browser-stub/README.md), [test-addon/README.md](/test-addon/README.md),
    [AGENTS.md](/AGENTS.md) — the section "Data format and migrations";
  - `BUGS.md`: entry 61, `syncTabFavIcons`, is not a part of this change.
- The place of the data in the migration: changing are [constants.js](/addon/src/js/constants.js),
  [migration.js](/addon/src/js/migration.js), [migrations-main.js](/addon/src/js/migrations-main.js),
  [cloud.js](/addon/src/js/sync/cloud/cloud.js), [Options.vue](/addon/src/options/Options.vue),
  [manage-addon-backup.vue](/addon/src/options/manage-addon-backup.vue),
  [background.js](/addon/src/background.js), [containers.js](/addon/src/js/containers.js), the locales en, ru, uk;
  the tests [addon-data.test.js](/addon/test/addon-data.test.js) and [cloud-sync.test.js](/addon/test/cloud-sync.test.js);
  the docs [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §2, §4, §6 and a new section about the places of entry,
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, [AGENTS.md](/AGENTS.md) — "Principles of the
  add-on".
- The sync by the changed groups: changing are [cloud.js](/addon/src/js/sync/cloud/cloud.js),
  [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js), [Options.vue](/addon/src/options/Options.vue);
  the tests [cloud-sync.test.js](/addon/test/cloud-sync.test.js); the docs
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, [DESIGN-SUB-GROUPS.md](/docs/DESIGN-SUB-GROUPS.md) §8.
- Foreign data of an older format: changing are [migrations-main.js](/addon/src/js/migrations-main.js),
  [cloud.js](/addon/src/js/sync/cloud/cloud.js), [groups.js](/addon/src/js/groups.js),
  [background.js](/addon/src/background.js); new are the tests [migration.test.js](/addon/test/migration.test.js) and
  the prop [migration-entries-prop.js](/addon/test/migration-entries-prop.js), changing are the tests
  [cloud-sync.test.js](/addon/test/cloud-sync.test.js) and [addon-data.test.js](/addon/test/addon-data.test.js);
  the docs [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1, §4, §6 and §8,
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §6 and §7, [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md)
  §6, [addon/test/README.md](/addon/test/README.md).
- The sync, one function per subject: changing is [cloud.js](/addon/src/js/sync/cloud/cloud.js); the tests do not change; the docs
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §6 and §7, [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1, §4 and
  §8, [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6.
- A manifest from a test in the stub: changing are [browser-stub.js](/browser-stub/browser-stub.js),
  [browser-stub.test.js](/browser-stub/browser-stub.test.js), [bare-addon.test.js](/browser-stub/bare-addon.test.js)
  and [browser-stub/README.md](/browser-stub/README.md); a new module for a test
  [imports-json.js](/browser-stub/fixtures/sample-addon/js/imports-json.js); deleted are `browser-stub/host-addon.test.js`,
  `browser-stub/all-urls-addon.test.js` and four folders in `browser-stub/fixtures/`: `host-addon/`,
  `all-urls-addon/`, `no-default-locale-addon/` and `no-locales-folder-addon/`.
- The facts of the browser about the order of keys in the storage: the round [round-50.js](/test-addon/tests/round-50.js); the docs
  [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) §11–§14, [test-addon/README.md](/test-addon/README.md) and
  [constants.js](/test-addon/constants.js) of the test add-on.

## Findings

<!-- For the assistant: before any work on this change, read openspec/config.yaml in full: its context and its rules are the user's rules. -->

- [x] ✅ `containers.js:23`: `self[SHARED_KEY] ??= {containers: await load(), …}` with two instances in the
  background gives two different shared states (`BUGS.md` No. 51, ⚠ not rechecked in the browser).
  It is the same form of a shared state that `settings.js` introduces, the cure is the same — a promise in
  `self[SHARED_KEY]`. Take it into this change?
  - Decision: taken, through the new `shared-state.js` (the developer): `design.md` decision 3, task 1.1.
    `settings.js` itself did not settle on it: the flag `?can-save` is removed, and the module has one instance.
- [x] ✅ `Groups.on('updated')` carries `{group, fullGroup}` ([groups.js:284](/addon/src/js/groups.js#L284):
  `group` — the changed keys with `id`, `fullGroup` — the whole group), and `Tabs.on('updated')` —
  `{tabId, changeInfo}` ([tabs.js:408](/addon/src/js/tabs.js#L408)). One kind of event, two shapes. The one
  shape is `{<thing>Id, changeInfo}` and nothing third: for tabs it is so already, for groups
  `{groupId, changeInfo}`. `fullGroup` is needed by one receiver, [external.js:98](/addon/src/js/external.js#L98):
  it reads the group itself through `Groups.load(groupId)` when `changeInfo` has a key from
  `EXTERNAL_GROUP_UPDATE_KEYS` — one read of the storage per rare event. The places: the senders
  [groups.js:821](/addon/src/js/groups.js#L821), [groups.js:1082](/addon/src/js/groups.js#L1082),
  [groups.js:1151](/addon/src/js/groups.js#L1151), the receivers
  [tab-groups.mixin.js:168](/addon/src/js/mixins/tab-groups.mixin.js#L168) (`Object.assign(group, changeInfo)`),
  [external.js:98](/addon/src/js/external.js#L98). Take it into this change (I propose to take it: there are five places,
  the spec `events` will get a requirement about one shape)?
  - Decision: taken: What Changes, `design.md` decision 16, task 1.4, the spec `events`.
- [x] ✅ `Containers` sends `updated` with the fields under `data` ([containers.js:65](/addon/src/js/containers.js#L65):
  `{action, data: {containers}}`), all the other channels put the fields of the message next to `action`
  (`{action, ...data}`). The one shape is `{action, containers}`; the places: the sender and the receiver
  [containers.js:49](/addon/src/js/containers.js#L49). Take it (I propose to take it: two places, and
  `temporaryContainerTitle` leaves there in this same change)?
  - Decision: taken: What Changes, `design.md` decision 7, task 3.3. About `temporaryContainerTitle`: only it leaves
    the data of the broadcast `updated` — the instances of `containers.js` on the pages take the
    title from `Settings.on('changed.temporaryContainerTitle')`, and the broadcast is no longer needed for it;
    `containers` stays in the broadcast, now next to `action`.
- [x] ✅ The channel `cloud` names its events with the prefix `sync-` (`sync-start`, `sync-end`, …,
  [cloud.js:76](/addon/src/js/sync/cloud/cloud.js#L76)), and the channels `groups`, `tabs`, `windows` — without
  a prefix of the name of the channel (`added`, `updated.group`); on the default channel `stg` lie two events
  foreign to each other, `show-error-notification` and `add-restore-tab-on-removed-window`.
  - Decision: taken for the channel `cloud`, together with the Vue event `sync-finish`: the events of the stages of the sync
    (`start.sync`, `success.sync`, …), the rule about the stages of a process in `AGENTS.md`. What Changes,
    `design.md` decision 21, the spec `events`, task 1.6. The channel `stg` is not a part of this change.
- [ ] `Groups.send('saved')` ([groups.js:390](/addon/src/js/groups.js#L390)) and the subscription
  [background.js:356](/addon/src/background.js#L356) to it: with `Storage.on` the same is given by
  `Storage.on('changed.groups')`, and under MV3 that is an honest signal. Replace it here, with an edit of
  `DESIGN-EVENTS.md` §5?
  - Decision: not replaced (the developer). Whether the interception of requests is needed is decided by the module of groups, which tells it
    by one flag; the background only sets and removes the handler. A subscription to the storage would make the background decide
    for the groups and would cost two copies of all the groups at every save. The event gets the name
    `updated.needBlockBeforeRequest`. What Changes, `design.md` decision 15, task 4.1.
- [x] ✅ `createBackup` ([background.js:1229](/addon/src/background.js#L1229)) and the snapshot of the sync
  ([cloud.js:235](/addon/src/js/sync/cloud/cloud.js#L235)) read the whole object `Storage.get()`; with the module
  this can be `{...Settings.get(), groups}`, and `Storage.get` is left with one consumer of the
  defaults — `groups`. Leave as it is or convert?
  - Decision: taken, with the method `Settings.copy(key)`: the same `get`, but an unfrozen copy. The developer: there will be many
    such places, and it is hard to keep in mind the subtleties of mutations around `[...Storage.get()]`. Both
    places of the finding turned out to be twins: the data for them is gathered by the new
    [addon-data.js](/addon/src/js/addon-data.js). What
    Changes, Impact, `design.md` decisions 5 and 23, tasks 2.2, 4.1, 5.1, 5.3.
- [ ] The content script keeps a copy of `hotkeys`, which the background sends by the message `update-hotkeys`
  ([content-script.js:31](/addon/src/web/content-script.js#L31)) to all the tabs that are not unloaded. It could
  listen to `storage.onChanged` itself and do without the sending; the delivery of the event to a content script is not
  measured.
  - Decision: not in this change: moved to `TODO.md` 19, first a test of the delivery of the event to
    a content script.
- [x] ✅ `Options.vue` applies `browserSettings` in the browser itself ([Options.vue:269](/addon/src/options/Options.vue#L269)),
  and the background — at the start and when the permission is granted ([background.js:300](/addon/src/background.js#L300)). Two
  appliers of one setting.
  - Decision: both stay, it is meant so: the page — for the answer of the browser at once, the background — for the start and
    for a permission granted on the page of the add-on in the browser. The hole is taken: a value from a sync did not get into the browser
    until a restart. The background applies on `changed.browserSettings` too. What Changes, `design.md`
    decision 7, the spec `settings`, task 4.1.
- [x] ✅ [Groups.getDefaults](/addon/src/js/groups.js#L444) on a frozen `Settings.get` breaks
  [Groups.remove](/addon/src/js/groups.js#L573): the tabs of the removed group are already closed
  ([groups.js:616](/addon/src/js/groups.js#L616)), and `delete` in [removeRefs](/addon/src/js/groups.js#L656)
  throws before the write of the groups, and an empty group is left in the storage.
  - Decision: taken: `design.md` decisions 5 and 12, task 3.2.
- [x] ✅ `Options.vue` and `backup-location-*.vue` set their watchers on the event `options-reloaded`
  ([Options.vue:223](/addon/src/options/Options.vue#L223),
  [backup-location-host.vue:73](/addon/src/options/backup-location-host.vue#L73),
  [backup-location-downloads.vue:25](/addon/src/options/backup-location-downloads.vue#L25)). In Vue 2
  `created` of a mixin runs before `created` of the component, and an event from a synchronous `created` of the mixin
  the component will not hear.
  - Decision: taken: `design.md` decision 12, task 5.1.
- [x] ✅ [normalizeContainersInGroups](/addon/src/js/groups.js#L1129) sends `updated`
  ([groups.js:1151](/addon/src/js/groups.js#L1151)) before the write of the groups ([groups.js:317](/addon/src/js/groups.js#L317)):
  `external.js`, which reads the group itself, will get it old.
  - Decision: taken: `design.md` decision 16, task 1.4, the spec `events`.
- [x] ✅ The check of task 2.2 waited for a page to learn of `Settings.save` from the console of the background by the port, while
  only `saveOptions` sends by the port.
  - Decision: taken: task 2.2.
- [x] ✅ The mirror of the background is loaded before the migration: `init`, which reads `Settings.get` right after
  [initLocalData](/addon/src/js/migration.js#L127), will get the data from before the migration.
  - Decision: taken: `design.md` decision 9, tasks 4.1 and 4.2.
- [x] ✅ The values of the settings in the log: `autoBackupFilePath` and `temporaryContainerTitle` are not anonymized
  ([stg-debug.js:57](/addon/src/help/stg-debug.js#L57)).
  - Decision: taken: the log of `Settings` writes only the names of the keys, both keys are anonymized; `design.md`
    decisions 2 and 17, tasks 2.2 and 2.4.
- [x] ✅ The check of `inited` in [saveOptions](/addon/src/background.js#L1104) protected not only the write of `init`.
  The options page opens without the background too ([options.js](/addon/src/options/options.js)), and its write
  was dropped while the add-on is not working. Without the check the page would write into data newer than the add-on
  (a rollback of the version, `init` stopped in [background.js:1624](/addon/src/background.js#L1624)) and into data
  the migration has read and has not written yet ([migration.js:159](/addon/src/js/migration.js#L159)).
  - Decision: taken: What Changes, `design.md` decisions 9, 19 and 20, the spec `settings`, tasks 1.5, 2.2, 5.5.
- [x] ✅ The options page skips an event that has only `hotkeys` in it
  ([options.mixin.js:25](/addon/src/js/mixins/options.mixin.js#L25)), so that the echo of its own write does not overwrite
  a repeat of a combination on the screen. The skip goes by the name of the key and of the page: a second open options
  page and a sync that writes only the changed keys are skipped too.
  - Decision: taken: the skip in the mixin goes away, the draft of the hotkeys is held by the hotkeys editor in `Options.vue`
    (the developer: a common mechanism with the flag `pure` is rejected). What Changes, `design.md` decision 12, the spec
    `settings`, task 5.1.
- [x] ✅ The test of the module `addon/test/settings.test.js` was postponed by a decision of the developer: there was no stub of the environment
  (`browser.runtime`, `browser.i18n`, `browser.storage.local` with the events by §1–§6, `localStorage` with
  the prototype `Storage`, its own `BroadcastChannel`). Now there is one:
  [browser-stub](/browser-stub/README.md). `listeners.test.js` does not change
  ([addon/test/README.md](/addon/test/README.md)). Take the tests by the scenarios of the specs into this change?
  - Decision: taken: What Changes, `design.md` decision 22, the tests in the tasks of groups 1–4 and 6, in each task
    before its code. The tests of the sync check only the settings. Entry 21 of `TODO.md` is removed.
- [x] ✅ The scenario "Two handlers in the context that raised the event" of the spec `events` speaks of the object of a group
  in the message of `Groups.on('updated')`. After decision 16 of `design.md` there is only
  `{groupId, changeInfo}` in the message. Rewrite the scenario: the first handler writes a new field into `changeInfo`, the second one
  gets `changeInfo` without it.
  - Decision: taken differently: the scenario moved to `Groups.on('added')`, its message has the object of a group.
    The words of the scenario stayed, its second half is checked by the group that `Groups.add` returned. The test
    of the scenario took the place of a test without a scenario about the same in task 1.2, it left task 1.4. `design.md`
    decision 10, the spec `events`.
- [x] ✅ A group may be removed between the event `updated` and its handling, decision 16 of `design.md` is silent about it.
  The receivers then fail with a `TypeError`:
  - [tab-groups.mixin.js:169](/addon/src/js/mixins/tab-groups.mixin.js#L169) does not find the group in the list and
    calls `Object.assign` for `undefined`, so it is today too (`BUGS.md` No. 16);
  - [external.js:98](/addon/src/js/external.js#L98) by decision 16 reads the group through `Groups.load(groupId)`
    and will get `undefined`.

  Add to decision 16 and to task 1.4: the mixin skips such an event, `external.js` sends nothing to the
  plugins. Into the spec `events` — the scenario "The group is gone by the time it is read" and a test into task 1.4.
  - Decision: taken as insurance: a person will not manage to cause this (the developer). `design.md` decision 16,
    the spec `events`, task 1.4.
- [x] ✅ Task 5.1 says "on `sync-end` only `loadGroups()`", and task 1.6 has already renamed this event.
  Replace `sync-end` with `success.sync` in task 5.1.
  - Decision: taken: task 5.1.
- [x] ✅ The section of [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) the artifacts call `Выводы для аддона`
  is now called "Conclusions for the add-on". Replace the name in Impact, in decision 14 of `design.md` and in task
  4.2.
  - Decision: taken: What Changes, Impact, `design.md` decision 14, task 4.2.
- [x] ✅ The requirement "Batch events carry the keys of one write" of the spec `storage` says "changes-only subscriber",
  while the term of the spec is `skip-equal subscriber`. Replace.
  - Decision: taken: the spec `storage`.
- [ ] The rule of the config "every input of a requirement has a scenario for its malformed form" is not fulfilled to the end:
  the specs `settings` and `cloud-sync` do not describe a value of a setting of a wrong type in the storage and in the cloud.
  Add such scenarios.
  - Decision: not added: the add-on does not defend itself against data the user corrupted
    ([AGENTS.md](/AGENTS.md), "Foreign data").
- [x] ✅ `Settings.on('changed.<key>')` with a typo in the key subscribes silently, and the handler will never be
  called. For `Storage.on` it must be so, any key is possible there, while for `Settings.on` the list of events is known:
  `changed`, `changed:keys` and `changed.<key>` by `KEYS`. Throw on a name not from the list: the key `actions` of
  `createEmitter` (decision 10), a scenario into the requirement "A subscription refuses wrong arguments" of the spec
  `events`, tasks 1.2 and 2.2.
  - Decision: taken: What Changes, `design.md` decisions 10 and 18 and the section "New capabilities", the spec `events`,
    the scenario "A settings subscription with an unknown event name", tasks 1.2, 1.3 and 2.2. The name `*` with
    `Settings.on` throws too.
- [ ] The module of the settings reads the storage right at the load of the module. If the read fails, no module
  that imports it will load, and `init` will not set the button that reloads the add-on
  ([background.js:1729](/addon/src/background.js#L1729)). Remember the error of the read and give it to `init`.
  - Decision: not done (the developer): the add-on trusts the browser just as it does not defend itself against data
    the user corrupted. If the browser did not give the storage, a reload of the add-on will not cure it.
- [x] ✅ Decision 15 of `design.md` puts the subscription `Storage.on(['added.groups', 'changed.groups'])` into the body of
  `background.js`, "as `Groups.on('saved')` today". But `saved` is sent only by
  [Groups.save](/addon/src/js/groups.js#L371), while the event of the storage comes for any write of the groups. The handler of
  requests will then be turned on at the beginning of `init`: after the write of the migration
  ([migration.js:159](/addon/src/js/migration.js#L159)) and its own write of the groups
  ([background.js:1656](/addon/src/background.js#L1656)), before the windows and the tabs are read, and not at the end
  ([background.js:1707](/addon/src/background.js#L1707)). The write of a backup in `restoreBackup` will not turn it on: after
  `removeEvents` the background does not hear the storage (decision 1).

  Move the subscription into `addEvents` and `removeEvents`, like the reactions to the settings in decision 7. The decision of
  `init` at the start by the state stays.
  - Decision: taken: the subscription stands in `addEvents` and `removeEvents`. Its place in the body turned out to be a trace of a move
    from the commit `5ab68272`, it has no reason of its own. Later the subscription to the storage was replaced by the event of the groups
    `updated.needBlockBeforeRequest`, the place of the subscription is the same. What Changes, `design.md` decisions 14 and 15,
    task 4.1.
- [x] ✅ Decision 10 of `design.md` does not say what `dispatch` does when a handler throws. Today
  [broadcast.js:46](/addon/src/js/broadcast.js#L46) catches the error of every handler and writes it to the console. For
  `storage.js` and `settings.js` this matters more than for the channels: the handler of `settings.js` itself calls the subscribers of
  `Settings.on`. An error of one of them would cut short the handling of the write in `storage.js`:
  - the other keys of the write would not reach the mirror;
  - the batch event would not go out, and `pending` would stay unhandled until the next write.

  Write into decision 10: `dispatch` calls every handler separately, an error of one does not hinder the others and the
  module that hands the event out, and goes as an unhandled error of the page (`self.reportError`), as in `listeners.js`
  (`DESIGN-LISTENERS.md` §2). Into the spec `events` — the scenario "A handler that throws", a test into task 1.2.
  - Decision: taken differently (the developer): the module gives `createEmitter` its logger, the caught error goes into
    `logger.error` and into the debug file, without a notification. The channels keep `console` as their logger. What Changes,
    `design.md` decisions 10 and 18, the spec `events`, the requirement "A handler that throws does not stop the
    others", tasks 1.2, 2.1 and 2.2.
- [x] ✅ Decision 6 of `design.md` says that the only "read, changed, wrote" over the settings is the merge of the
  sync. There is a second one: [Groups.remove](/addon/src/js/groups.js#L573) reads `defaultGroupProps` at the beginning of its
  turn ([groups.js:603](/addon/src/js/groups.js#L603)), closes the tabs
  ([groups.js:616](/addon/src/js/groups.js#L616)) and at the end writes the whole object
  ([groups.js:631](/addon/src/js/groups.js#L631)). An edit of the default group from the options page in the meantime
  is overwritten, so it is today too. With the synchronous `Settings.copy` the read comes right next to the write: take a copy, remove
  the reference and save. Correct decision 6 and tasks 3.2 and 5.2.
  - Decision: taken: the read comes right before the loop over `removedGroups` (the developer). `design.md` decision 6,
    task 3.2.
- [x] ✅ The event of `storage.local.clear()` is not measured: `BEHAVIOR-STORAGE.md` §1 is about `remove`. Today the shape of this
  event does not matter: [isChangedKey](/addon/src/js/storage-utils.js#L51) drops a new value of a wrong type.
  Decision 1 of `design.md` removes this check and recognizes a removal by the absence of `newValue`. If `clear` gives
  `newValue` with the value `undefined`, [clearAddon](/addon/src/background.js#L1477) would give `changed.<key>` for
  every setting, and the mirrors of the pages would get `undefined`. Add a test to `test-addon/` and a fact to
  `BEHAVIOR-STORAGE.md`: what comes for `storage.local.clear()`.
  - Decision: taken differently, without a test (the developer): before a restore and a clearing the add-on stops hearing the
    storage, `Storage.unsubscribe()` in `removeEvents` of the background and on `lock-addon` on a page. Nobody
    hears the event of the clearing. What Changes, `design.md` decisions 1, 2, 7, 12 and Risks, the spec `storage`, tasks 2.1,
    4.1 and 5.1.
- [x] ✅ The scenario "A setting toggled during the sync survives" of the spec `cloud-sync` says "the user toggled
  `showArchivedGroups` during the sync". The promise holds only for a toggle after the sync has read the
  local data. What was toggled before the read the merge sees as a difference from the cloud, and when the cloud is trusted the cloud
  wins: it is meant so (`design.md`, decision 22 and Risks). Make WHEN of the scenario precise: "after the sync has read
  the local data".
  - Decision: taken: the spec `cloud-sync`. The name of the scenario stayed.
- [x] ✅ The flag `?can-save` costs the module of the settings more than it gives. The right to write is now `can-save` in the address of
  the import: `save` from an instance without the flag throws (`design.md`, decision 4).
  - What it gives: the line of the import shows who writes the settings.
  - What it does not give: a ban. Any file can import the module with the flag.
  - What it costs: the module has two instances in a context, `settings.js` and `settings.js?can-save`. For their sake the mirror,
    the list of subscribers and the subscription lie in a shared state with a promise, the rule "not a single
    `await` above the subscription" holds in `load`, and the spec and the tests have "both instances share one state" and "`on` of the instances is
    one function" (decisions 3 and 18).
  - Without the flag the module has one instance: the mirror and the subscribers are ordinary variables of the module, "the subscription before the read"
    is two lines in a row in its body. `shared-state.js` stays: `queue-core.js`, `operations.js` and
    `containers.js` need it. Who writes the settings is found by a search for `Settings.save(`.

  Choose the way:
  - [x] (recommended) Remove the flag. Gone are the flag from decision 4 and almost all of decision 18, the requirement "Only a saver
    may save" and the scenario "Every instance of a context shares one state" of the spec `settings`, the imports `?can-save`
    in six files.
    - Decision: taken, together with the shared state of `settings.js` (the developer). The module has one instance in a
      context, the mirror, `pending` and the emitter are variables of the module, `save` is called by any code of the add-on. If
      a flag of the import is needed later, an edit of one file brings the shared state back. What Changes, `design.md`
      decisions 2–4, 10, 14, 18, 19 and 22, the sketch of the API and Risks, the spec `settings`, tasks 2.2, 3.2 and 5.1–5.3.
  - [ ] Keep the flag: it is in the spirit of `cloud.js?can-do-synchronization` and `containers.js?add-listeners`.
- [x] ✅ The test of the scenario "A setting toggled during the sync survives" is tied to the progress step 46
  ([cloud.js:247](/addon/src/js/sync/cloud/cloud.js#L247)): on it the test toggles the setting (`design.md`,
  decision 22). If the progress steps in the sync shift, the test will miss, and in different ways:
  - it toggles before the local data is read: it turns red with correct code, this is visible at once;
  - it toggles after the write of the sync: the setting survives with any code, the test is green and checks nothing.

  Add to the test a check of the order by `profile.calls('storage.local.set')`: the write of the page stands before the write
  of the settings by the background. Add it to decision 22 and to task 6.1.
  - Decision: taken: the write of the page with `showArchivedGroups` stands before the write of the background with `colorScheme`.
    `design.md` decision 22, task 6.1.
- [x] ✅ `Settings.save` refuses silently. When the data in the storage is not of the format of the add-on, the call writes nothing,
  leaves a `warn` line and ends as a successful one (`design.md`, decision 19; the spec `settings`, the requirement
  "Saving touches only data in the add-on's format"). The caller cannot tell a write from a refusal, and the mistake
  "saved at a wrong time" hides behind a line of the log. Return from `save` whether it wrote: `true` or `false`.
  The scenarios of a refusal get "the call resolves with `false`". The behavior does not change, only an answer appears.
  - Decision: taken (the developer: it should have been so from the very beginning): wrote — `true`, refused —
    `false`. What Changes, `design.md` decisions 2 and 19 and the sketch of the API, the spec `settings`, the requirement "Saving
    touches only data in the add-on's format", tasks 2.2 and 4.3.
- [x] ✅ `init` may get a refusal of `Settings.save` right after the migration. The module of the settings learns `version` from
  the event of the storage, and that comes about 2 ms after the write of the migration has resolved
  (`BEHAVIOR-STORAGE.md` §5). If `init` gets to `Settings.save({autoBackupLocation})` in this time on
  the loss of the host (`design.md`, decision 9; task 4.2), the module still sees the old version and refuses
  (decision 19):
  - until the next start of the add-on the storage keeps the backup location "host", which does not exist;
  - today `init` writes the data straight into the storage ([background.js:1656](/addon/src/background.js#L1656)), and
    there can be no refusal;
  - between the write of the migration and this `save` there is at least one `await`
    ([background.js:1635](/addon/src/background.js#L1635)), but it is not measured that the event of the storage comes
    before its answer.

  Choose the way:
  - [ ] (recommended) `init` writes `autoBackupLocation` straight into the storage, `Storage.set`, like the normalized
    groups. `init` has just got the format of the data from the migration itself, and the module of the settings will pick the write up
    by the event.
  - [ ] `init` calls `Settings.save` and looks at the answer: on `false` it writes `error` into the log. The backup location
    will be corrected at the next start.
  - Decision: taken differently (the developer), neither of the ways is needed. `save` reads `version` from the storage
    before every write and keeps no copy of its own: after the write of the migration it sees the new version, and `init`
    writes through `Settings.save`, as it was in the plan. A measurement in the console of the background: a read of the version takes about 0.1 ms,
    the event of a write never came later than the answer of `permissions.contains` (0 of 1000 on three profiles), so
    the former risk did not show on this machine either. What Changes, `design.md` decisions 18 and 19, the spec
    `settings`, the scenario "The version was written a moment before", task 2.2.
- [x] ✅ Three watchers of settings will stop firing when a page opens. Today `options` in the mixin
  is empty at first ([options.mixin.js:14](/addon/src/js/mixins/options.mixin.js#L14)), and after the read of the storage
  it is replaced whole ([options.mixin.js:52](/addon/src/js/mixins/options.mixin.js#L52)): it is this replacement that wakes up
  the watchers without `immediate`. By decision 12 of `design.md` `options` lies in `data()` at once, and there is no replacement:
  - `options.colorScheme` ([options.mixin.js:37](/addon/src/js/mixins/options.mixin.js#L37)): the theme is not set,
    the popup, the sidebar, the manager and the options page open in the theme of the system, not in the chosen one;
  - `options.fullPopupWidth` ([Popup.vue:110](/addon/src/popup/Popup.vue#L110)): the popup opens narrow with
    the full width turned on;
  - `options.showTabsWithThumbnailsInManageGroups` ([Manage.vue:87](/addon/src/manage/Manage.vue#L87)): the manager
    does not capture the missing thumbnails when it opens.

  Apply the initial value when the page is created. To the first two watchers — `immediate: true`. To the manager —
  a call in `mounted` after the groups are loaded: an `immediate` handler runs before `created`, when
  `tabGroupsPromise` ([tab-groups.mixin.js:107](/addon/src/js/mixins/tab-groups.mixin.js#L107)) does not exist yet.
  Add it to decision 12, task 5.1 and "The user's check" of group 5.
  - Decision: taken: to the theme and the full width of the popup — `immediate: true`, to the manager — a call in `mounted` after
    the groups are loaded. `design.md` decision 12, task 5.1, three lines in "The user's check" of group 5.
- [x] ✅ A corrected input does not come back to the screen when it is equal to what is already saved. The watcher of a field corrects
  the value and saves it: the intervals of the backup and the sync are cut to 1…50
  ([Options.vue:277](/addon/src/options/Options.vue#L277)), a wrong or an empty backup path is replaced by the former one
  ([backup-location-downloads.vue:30](/addon/src/options/backup-location-downloads.vue#L30),
  [backup-location-host.vue:78](/addon/src/options/backup-location-host.vue#L78)). Today the background sends
  `options-updated` after any write ([background.js:1155](/addon/src/background.js#L1155)), the mixin rereads the key, and the field
  is corrected. By the plan the screen is corrected by the event of its own write (`design.md`, decision 12: "99 was entered, 50 was
  saved, 50 is on the screen"), while a write of the same value gives no event (decision 1):
  - 50 is saved, 99 is entered: 50 is saved, there is no event, 99 stays in the field, and the alarm works with 50;
  - a wrong backup path is entered: the former path is saved, there is no event, the wrong one stays in the field;
  - then another wrong path is entered: the watcher gets the first wrong path as the former value and
    saves it. A wrong path is in the storage, the auto-backup fails with it.

  The mixin itself puts on the screen what it saves: `optionsWatch` after the function of the watcher puts its result into
  `options` when it differs from the value on the screen. No event is needed for that. Add it to decision 12,
  task 5.1 and "The user's check" of group 5.
  - Decision: taken differently (the developer): the mixin is rethought as a whole. `optionsReload` and the removal and the setting of
    the watchers go away. A change that came the mixin simply writes into `options` on
    `Settings.on('changed:keys')`, and the watcher of a field works only when the screen does not show what is saved,
    and after the saving writes what is saved to the screen. What Changes, `design.md` decision 12 and Risks, the spec
    `settings`, the requirement "A field of the options page shows the saved value", tasks 5.1 and 5.4, two lines
    in "The user's check" of group 5.
- [x] ✅ The renaming of the temporary containers depends on the order of two handlers in the background. By decision 7 of `design.md`
  and task 3.3 the instance `containers.js?add-listeners` on `changed.temporaryContainerTitle` calls
  [updateTemporaryContainerTitle](/addon/src/js/containers.js#L359), and "the other instances" on the same
  event set `TEMPORARY.name`. The background has both instances, and they share `TEMPORARY`
  ([containers.js:41](/addon/src/js/containers.js#L41)):
  - `updateTemporaryContainerTitle` finds the temporary containers by the current name
    ([containers.js:363](/addon/src/js/containers.js#L363)) and only then sets the new one;
  - if the handler of the ordinary instance fires first, the name is already new, and not a single container is found;
  - the old temporary containers are not renamed and stop being temporary: the cleaning of the unused
    ones ([removeTemporaryUnusedBy](/addon/src/js/containers.js#L344)) no longer touches them.

  Today there is no such thing: the function is called by `saveOptions`, and the other instances learn the name from the broadcast, which does not
  come into its own context ([containers.js:65](/addon/src/js/containers.js#L65)).

  Choose the way:
  - [x] (recommended) The old containers are searched by `oldValue` of the event, not by `TEMPORARY.name`. Then the order
    of the handlers means nothing.
    - Decision: taken: `updateTemporaryContainerTitle` gets the old title from the event and searches by it, without
      it — by the current name, as `restoreBackup` calls it. `design.md` decision 7, task 3.3 with a refinement of
      the test "The temporary container title".
  - [ ] In the background only the instance `?add-listeners` is subscribed to the event, the ordinary instance subscribes only
    on the pages.
- [x] ✅ `Settings.save` in the sketch puts the objects of the caller into the mirror, without a copy (`design.md`, decision 2:
  `values = {...values, ...changes}`). Today `saveOptions` copies the value
  ([background.js:1113](/addon/src/background.js#L1113)). A page gives live Vue objects to `save`:
  `options.browserSettings` ([Options.vue:273](/addon/src/options/Options.vue#L273)) and the rows of the draft of the hotkeys
  (decision 12):
  - the mirror of the page refers to an object the user is editing on the screen, and `Settings.get` gives
    unsaved edits;
  - the deep freeze of "every new value" (decision 5) freezes the object of the page, and adding a new
    key through `$set` ([Options.vue:730](/addon/src/options/Options.vue#L730)) throws;
  - the reference lives until the event of its own write replaces the value, and a write of the same content gives no event.

  `save` puts a `structuredClone` of the passed values into the mirror. Add it to decisions 2 and 5 and to task 2.2, a test
  without a scenario: an edit of the passed object after `save` does not change `Settings.get`.
  - Decision: taken: `save` takes its own copy of what was passed at once, and it is the copy that goes into the storage and into the mirror. `design.md`
    decisions 2 and 5, task 2.2 with a test without a scenario.
- [x] ✅ [normalizeContainersInGroups](/addon/src/js/groups.js#L1129) has a third caller that decision 16 of
  `design.md` and task 1.4 do not name: the undo of a removal of a group,
  [groups.js:752](/addon/src/js/groups.js#L752). By the plan the function stops sending `updated` and returns
  the changed groups. The undo of a removal will then not tell about the groups whose container the normalization reset:
  the popup and the plugins will learn of it only after a reload. Add the caller to decision 16 and task 1.4:
  after `save` it sends `updated` for the changed groups, like the handler of `Containers.onChanged`.
  - Decision: taken, an edit without a choice: `design.md` decision 16, task 1.4.
- [ ] After the read of the version in `save` the promise "of two `save` of one key in a row the last one wins" rests
  on an unmeasured order. Every `save` now first waits for a read of `version` (`design.md`, decision 19), and
  the order of two writes is decided by the order in which two reads resolve. Decision 2 derived the order from the
  writes leaving at once (`BEHAVIOR-STORAGE.md` §6), and decision 6 says "there is no queue":
  - `save({x: false})` and at once `save({x: true})`: if the read of the first call resolves later, the storage and the
    mirror are left with `false`. The spec `settings`, the scenario "Two saves of one key in a row", promises `true`;
  - the way that changes the order for certain: the read of the first call failed, and
    [nativeGet](/addon/src/js/storage-utils.js#L20) repeats it after 200 ms. The second call has time to write;
  - the order of two `storage.local.get` of one context is not measured: §6 measured only two writes in a row.

  The `save` calls of one context go one at a time, through a queue of the module ([queue.js](/addon/src/js/queue.js)):
  the read of the version, the write and the mirror are one turn. The queue `Settings` stands below the others: the sync calls `save` inside
  a turn of the queue of groups ([cloud.js:234](/addon/src/js/sync/cloud/cloud.js#L234)). Correct decisions 2, 6 and 19,
  task 2.2 and `DESIGN-QUEUES.md` §2.
  - Decision: not done (the developer): the scenario is far-fetched, no queue is added. A read of the storage fails only
    on a failure of the browser itself, and a write does not work then either. Without that way two things are needed at once: two reads
    in a row resolved not in the order of the calls (not measured, the mechanism is unknown) and two `save` of one key in
    one context within the time of one read, about 0.1 ms. Nobody writes like that: the pages save at the speed
    of a person, and the sync, `init` and the removal of a group call `save` once each. The scenario "Two saves of one key in a
    row" stays.
- [x] ✅ The lock of the options page stands on the flag `mainStorage.inited`, and that one can lie both ways
  (`design.md`, decision 20; task 5.5):
  - The flag of the previous run lives until the background gets to its body
    ([background.js:51](/addon/src/background.js#L51)), that is, to the end of the load of all its modules. An options
    page that loaded earlier reads `true`, takes the add-on for a working one and does not lock. If then
    `init` stops on data newer than the add-on, or a migration is still running, the section "Backup" is open. `Settings.save`
    is protected by the check of the format, while a call of a module of the background by name does not check `inited`
    ([background.js:542](/addon/src/background.js#L542)): the restore, the sync and the clearing go through it. Not
    measured: whether a page of the add-on can run its first module before the body of the background at the start of the browser.
  - The page first reads the flag and only then connects for `i-am-back`
    ([wait-background.js:11](/addon/src/js/wait-background.js#L11)). The background sends `i-am-back` only to the ports already
    connected ([messages.js:166](/addon/src/js/messages.js#L166)). If it set the flag between the read
    and the connection, the page stays locked until a reload by hand.

  The popup, the sidebar and the manager have the same mechanism today, but decision 20 is the first to hold the protection of the data on it.

  Choose the way:
  - [ ] (recommended) The options page does not read the flag but asks the background: first it connects a port with a subscription to
    `i-am-back`, then sends `are-you-here` through it ([background.js:515](/addon/src/background.js#L515)). The answer
    is given by a live background, the order of the load means nothing, and `i-am-back` is not lost.
  - [ ] First measure in `test-addon/` whether a page can overtake the body of the background at the start of the browser, and decide by
    the fact.
  - [x] Leave as it is and write into Risks: the lock of the page is a convenience, not a protection.
    - Decision: taken (the developer), the recommendation is changed from the first way to this one: both cases are rare, and
      a miss brings today's behavior back and does not break the new one. `design.md`, Risks.
- [x] ✅ Five places where the text of the plan differs from the code:
  - decision 1 of `design.md` says that a reload always follows `Storage.unsubscribe()`. On an error in
    `restoreBackup` or `clearAddon` after `removeEvents` ([background.js:1289](/addon/src/background.js#L1289),
    [background.js:1483](/addon/src/background.js#L1483)) there is no reload, and the background no longer hears the storage;
  - the same decision says that nobody hears the event of the clearing. The pages
    [stg-debug.js](/addon/src/help/stg-debug.js) and [open-in-container.js](/addon/src/help/open-in-container.js)
    import `storage.js` without `global.mixin.js` and do not get `lock-addon`;
  - decision 5 of `design.md` says that the defaults of `Storage.get` stay only for the sake of `groups`, while
    `restoreBackup` reads `hotkeys` through it ([background.js:1328](/addon/src/background.js#L1328)). Decision 13
    and task 4.2 do not name this read;
  - decision 7 and task 3.3 write that `removeEvents` calls `Containers.removeListeners()`. Today nobody calls it
    ([background.js:388](/addon/src/background.js#L388)), and it is not needed for the subscription to the settings:
    `Storage.unsubscribe()` at the end of `removeEvents` silences it;
  - after the removal of `Storage.isChangedKey` it is named by the description of the test `test-addon/tests/round-25.js` and by
    `test-addon/README.md`. The check of task 4.3 searches only in `addon/src` and `docs`.

  Correct the text: write the error after `removeEvents` into Risks, make the words "nobody hears" precise, convert the read of
  `hotkeys` in `restoreBackup` to `Settings.get`, remove the words about `Containers.removeListeners()`, add both
  files of `test-addon/` to task 4.2.
  - Decision: taken, edits without a choice: `design.md` decisions 1, 7, 13 and Risks, tasks 3.3, 4.2 and 4.3.
- [x] ✅ The list of the channels and their events in [DESIGN-MESSAGES.md](/docs/DESIGN-MESSAGES.md) §6 (task 1.3) names two
  events that tasks 3.3 and 4.1 change further on, while the tasks themselves do not name the doc. Without an edit the list
  will be left with the old names:
  - task 3.3: the broadcast of the channel `containers` `updated {data}` becomes `updated {containers}`. The line of
    the list in the doc is corrected together with the code of task 3.3;
  - task 4.1: the event of the channel `groups` `saved {needBlockBeforeRequest}` becomes
    `updated.needBlockBeforeRequest`. The line of the list in the doc is corrected together with the code of task 4.1.

  Add the edit of this list in §6 to tasks 3.3 and 4.1.
  - Decision: done while carrying out tasks 3.3 and 4.1, the list in the doc keeps the current names and fields.
- [x] ✅ A handler of `Settings.on('changed.<key>')` sees a half-updated mirror when the write was made by another
  context. [onKeyChanged](/addon/src/js/settings.js#L116) puts one key into the mirror and at once calls the subscribers
  of that key, as decision 2 of `design.md` says. The other keys of the same write are still old in the mirror:
  - the background saves `{autoBackupEnable: true, autoBackupIntervalValue: 7}`, a handler of `changed.autoBackupEnable`
    on a page reads `Settings.get('autoBackupIntervalValue')` and gets the old `1`;
  - in the writing context the same handler gets `7`: `save` puts the whole write into the mirror before the events;
  - it will touch the handlers that read a key they are not subscribed to: the menus (task 3.4) and the reactions of the background
    (task 4.1).

  Hand out `changed.<key>` at the end of the write. `onKeyChanged` only puts the value into the mirror and gathers the change.
  On the batch event of the storage go first `changed.<key>` for the gathered keys, then `changed` and
  `changed:keys`. The order of the events for a subscriber is the same, and the mirror is whole already at the first handler, in any
  context. Correct decision 2 of `design.md` and `DESIGN-SETTINGS.md` §3 and §5, add a test without a scenario to
  task 2.2.
  - Decision: taken (the developer): the events of the keys go at the end of the write, from `onKeysChanged`. `design.md`
    decision 2 and the section "New capabilities", task 2.2 with a test without a scenario, `DESIGN-SETTINGS.md` §3 and §5.
- [x] ✅ After the cure of No. 51 the creation of a temporary container calls the subscribers of `Containers.onChanged`, and with them
  the handler of the groups in the background ([groups.js:312](/addon/src/js/groups.js#L312)). For every temporary container this is
  a turn of the queue of groups, a read of all the groups and a second broadcast of the containers to the pages.
  - [update](/addon/src/js/containers.js#L199) writes the new name into the shared object of the containers before the call of the browser
    (the line with `// TODO check if need`). [onUpdated](/addon/src/js/containers.js#L113) therefore does not see
    the intermediate name, by which it keeps silent about its own temporary container.
  - Before the cure the instances held different objects, and the instance with the listeners saw the intermediate name.
  - Checked in the stub: with this line the handler of the groups is called for every `createTemporary`, without it it is not
    called. The stub takes the order of the container events from the Firefox sources, there is no such
    fact in `BEHAVIOR-*.md`.
  - It shows on a group whose `newTabContainer` is the temporary container: every new tab, and at a
    restore of such a group every tab of it.

  Choose the way:
  - [x] (recommended) Remove the early write of the name in `update`: the next line replaces the object by the
    answer of the browser anyway.
    - Decision: taken (the developer), after a recheck that nobody relies on the line: `update` is called only by
      `createTemporary` and `updateTemporaryContainerTitle`, nobody reads the name between the call and the answer. A test in
      [shared-state.test.js](/addon/test/shared-state.test.js). The order of the events is measured: the event of a container
      comes before the answer of its call, [round-48.js](/test-addon/tests/round-48.js), R48.01–R48.04,
      `BEHAVIOR-CREATE-TABS.md` §71. The removed line was the cause indeed, `onUpdated` needs no other way to recognize
      its own renaming.
  - [ ] First measure in `test-addon/` the order of `contextualIdentities.onCreated` and `onUpdated` relative to
    the answers of `create` and `update`, decide by the fact.
- [ ] After the cure of No. 51 `Containers.get(id)` in the background gives `null` for a removed container, and three places read
  a field of it without a check: [groups.js:1325](/addon/src/js/groups.js#L1325) (the name of the container in the title of a group:
  the menus and the button of the add-on), [tabs.js:631](/addon/src/js/tabs.js#L631) (the creation of a tab) and
  [background.js:242](/addon/src/background.js#L242). While a group refers to a removed container, they fail
  with a `TypeError`:
  - for a short time — between the removal of the container and the turn of the handler of `Containers.onChanged`; for longer if the queue of groups
    is busy with a sync;
  - until a restart of the add-on — if the container is removed during `init`: the handler leaves on `!mainStorage.inited`
    ([groups.js:313](/addon/src/js/groups.js#L313)) and does not catch up later.

  Before the cure the instance without the listeners kept an outdated list and gave the old object: there was no error, but
  the group was left with the removed container until a restart.

  Choose the way:
  - [ ] (recommended) In these three places take a fallback value: the default container where a
    `cookieStoreId` is needed, as in [normalizeContainersInGroups](/addon/src/js/groups.js#L1139), and a title without the name
    of the container.
  - [ ] Let the handler catch up with the normalization after `init`, and leave the short window as it is.
  - Decision: not in this change (the developer). There is no answer in the artifacts: they name only `?.` inside
    `normalizeContainersInGroups` (task 1.1). A check in three places would cure the symptom, while the cause is common with
    No. 52 of `BUGS.md`: a group may hold the id of a container that does not exist. Written down in `BUGS.md` No. 57, to be cured together
    with No. 52.
- [x] ✅ Two handlers of a menu for one write may fire in the wrong order, and one of them will fail. Task 3.4
  divides `onStorageChanged` of a menu into handlers of `Settings.on('changed.<key>')`, one per key. Before the task
  it was one function with a rigid order: first "show the menu", then "the archived groups". With two
  handlers the order is set by the order of the keys in the event of the storage, and that is not measured:
  - one write turns `showContextMenuOnTabs` on and changes `showArchivedGroups`. The sync writes like that;
  - the handler of the archived groups ([onShowArchivedGroupsChanged](/addon/src/js/menus-tab.js#L178)) goes first,
    sees the setting turned on and updates the items of a menu that does not exist yet:
    [Menus.update](/addon/src/js/menus.js#L145) throws `menu … doesn't exist`, a record in the saved errors;
  - checked by the probe `sandbox/settings-module/menus-order-probe.test.js`: with the check by the setting there is an error
    when `showArchivedGroups` stands first in the write;
  - later the order was measured (`BEHAVIOR-STORAGE.md` §14): the keys of the event go in the order of the written object. The decision
    of the finding does not depend on it: the order of the keys is set by the one who writes.

  Choose the way:
  - [x] (recommended) The handler of the archived groups looks whether the menu of its context exists (`Menus.has`), not at
    the setting: a menu that does not exist yet will be built by the settings at the moment of the building. The order of the handlers then
    means nothing. So it is already done while carrying out task 3.4, in [menus-tab.js](/addon/src/js/menus-tab.js) and
    [menus-link.js](/addon/src/js/menus-link.js), and written into `DESIGN-SETTINGS.md` §6. It is left to add to
    task 3.4 a test without a scenario in [settings.test.js](/addon/test/settings.test.js): one write turns the menus on
    and hides the archived groups, in both orders of the keys there are no errors.
    - Decision: taken: the handler of the archived groups looks at the menu of its context, the test without a scenario is written.
      `design.md` decision 7, task 3.4, `DESIGN-SETTINGS.md` §6.
  - [ ] One handler of the batch event `Settings.on('changed')` with the former order of the blocks. It is called
    on a change of any setting and gets a copy of all the changes of the write.
- [x] ✅ The item "open in a temporary container" in the context menus of a tab, a link and a bookmark holds the old
  title after a change of the setting `temporaryContainerTitle` (`BUGS.md` No. 58). The item gets its title
  once, when the menu is built ([menus-tab.js:79](/addon/src/js/menus-tab.js#L79)), and the menus are not subscribed to
  a change of the setting. The new one is set only when the menu is rebuilt: a group is added, the debug mode is toggled, the add-on
  is restarted.
  - Decision: taken into this change (the developer): `menus-main.js` is subscribed to
    `Settings.on('changed.temporaryContainerTitle')` and rebuilds the menus of the contexts. What Changes, Impact,
    `design.md` decision 7, the spec `settings`, the scenario "The temporary container title", task 3.6. Entry 58 of
    `BUGS.md` is removed.
- [x] ✅ An erased title of the temporary container stays empty in the field, though it is not saved. The watcher of the field
  gives `undefined` for an empty input ([Options.vue:315](/addon/src/options/Options.vue#L315)), and the mixin on
  `undefined` does not save and does not touch the field (`design.md`, decision 12). The spec `settings`, the requirement "A field
  of the options page shows the saved value", promises otherwise: after an input the field shows what is saved, and on a
  refusal of the page — the former value.
  - the title `Tmp` is saved, the user erases the field: the field is empty, the default title
    stands as a placeholder, and the containers are still named `Tmp`;
  - after a reload of the page the field has `Tmp` again. So it is today too.

  Choose the way:
  - [x] (recommended) An empty input means "the default title": the watcher of `temporaryContainerTitle` gives
    the default of the setting for it, it is saved and set into the field. An empty field shows the
    default title as a placeholder anyway: the user gets what they see.
    - Decision: taken (the developer), the recommendation is changed from the way "the former value" to this one:
      [Options.vue:315](/addon/src/options/Options.vue#L315). `|| undefined` stood there so that an empty title
      is not written, and that stays: an empty string does not get into the storage. `undefined` is left for the case
      "the page cannot apply it": the browser settings without the permission. The spec `settings`, the scenario "An
      emptied title of the temporary container (manual)".
  - [ ] The watcher of `temporaryContainerTitle` gives the former value for an empty input, like
    the watchers of the backup path ([backup-location-downloads.vue:27](/addon/src/options/backup-location-downloads.vue#L27)):
    the saved title is set into the field.
  - [ ] The mixin on `undefined` puts what is saved into the field too: one rule for all the fields. Decision 12 of
    `design.md` and task 5.1 are edited.
  - [ ] Leave as it is and narrow the requirement of the spec to a corrected and a refused input.
- [x] ✅ The line "reload the add-on — the open page reloaded itself, everything is available" in "The user's
  check" of group 5 cannot be carried out: when the add-on is reloaded the browser closes its pages
  (`BEHAVIOR-LIFECYCLE.md` §9), the options tab will close, not reload. Replace the line with a check without
  a reload of the add-on: with a locked page open run in the console of the background
  `localStorage.create('Background').inited = true; (await import('/js/messages.js')).sendMessageFromBackground('i-am-back')`
  — the page reloaded itself, everything is available.
  - Decision: taken, the developer checked it in the browser: the line in "The user's check" of group 5 is replaced.
- [x] ✅ The options page read the mark `inited` twice, and the reads could differ. `wait-background.js` by the
  first read decided whether to wait for `i-am-back`, and `Options.vue` by the second read, already after the load of the modules
  of the page, decided on the lock (decision 20 of `design.md`, task 5.5). If between the reads the background erases the mark
  of the previous run, the page is locked and does not wait for `i-am-back`: until a reload by hand. Risks describes
  another outcome: such a page is not locked.
  - Decision: taken (the developer): the mark is read once. `wait-background.js` gives what it has read
    ([wait-background.js:11](/addon/src/js/wait-background.js#L11)), `Options.vue` takes this value
    ([Options.vue:107](/addon/src/options/Options.vue#L107)): a locked page always waits for
    `i-am-back`. The price: the case "the page connected an instant after `i-am-back`" is no longer cured by the second read
    and stays as it is written in Risks. `design.md` decision 20, task 5.5, `DESIGN-SETTINGS.md`
    §8.
- [x] ✅ A choice of the location of the sync settings made right after the block was opened was not saved. The watcher that
  saves the choice was set by [github-gist.vue](/addon/src/options/github-gist.vue) only after its own load, and
  that one waits for a network request about the gist (task 5.2). The list of the choice is available all that time: the new location is on the screen,
  the former one is saved. So it was before this change too.
  - Decision: taken (the developer): the block stands on `options.mixin.js`, the location is its field. It is known at once when
    the block is created and is saved at any moment, and a change of the location in another context reaches the list.
    `local.options` holds only the token and the file name, the areas `local` and `sync` are built alike. `design.md`
    decisions 4 and 12, task 5.2, `DESIGN-SETTINGS.md` §7.
- [x] ✅ The branch "the key of a setting is absent on one of the sides" in [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1020)
  never fired: a sync that trusts the cloud wrote `null` into a local setting whose key is not in the
  cloud. The scenario "The cloud lacks a setting" of the spec `cloud-sync` was red for this reason before the code of task 6.1.
  - The absence of a key was checked as `JSON.stringify(value) === undefined`. But `JSON` in `cloud.js` is
    [json.js](/addon/src/js/json.js), and its [stringify](/addon/src/js/json.js#L18) on `undefined` gives the string
    `'null'`.
  - The branch appeared in the commit `8e406f2f`, when `cloud.js` already imported this `JSON`: it was dead from birth.
  - When a key is not in the cloud: the cloud was uploaded by an add-on that did not have the setting yet, and the one syncing is an add-on
    that has it already.

  In task 6.1 the absence of a key is checked by the value itself, the rest of the code of the branch is not touched: without it
  the scenario does not pass. The behavior is now the one written in decision 8 of `design.md`: a setting that is not in the
  cloud does not change locally. Add the revived branch to decision 8 and to task 6.1.
  - Decision: taken differently (the developer): the cause is cured, not the branch. `json.js` is meant as the native `JSON`
    except for cyclic references, and `stringify(undefined)` with the string `'null'` is its bug since the commit `c5d35dca`.
    The module is brought to the native behavior, the check by the value from task 6.1 is removed: the branch recognizes the absence
    of a key by `JSON.stringify`, as it is written. The half of the branch about the local data is removed: a local
    setting always has a value. What Changes, Impact, `design.md` decisions 8, 22 and 24, tasks 6.1 and 6.3.
    Entry 30 of `BUGS.md` is removed.
- [ ] A setting that is not in the cloud gets in the cloud, when the cloud is trusted, the default and not the local value
  ([cloud.js:1058](/addon/src/js/sync/cloud/cloud.js#L1058)). In this sync the local setting does not change, but the
  next sync that trusts the cloud may bring the default back and overwrite the choice of the user:
  - device A: the user changed a setting whose key is not in the cloud;
  - A syncs trusting the cloud: the default goes into the cloud, the choice of the user stays locally;
  - another device uploads the cloud with any change of its own. The key with the default stays in the cloud: the sync does not
    remove from the data of the cloud the keys it did not change;
  - A syncs again. The cloud has changed, so the cloud is trusted: the local setting gets the default.

  Before task 6.1 this branch did not work at all (the finding above), nobody saw its behavior.

  Choose the way:
  - [ ] (recommended) The cloud gets the local value whatever is trusted. The key is not in the cloud, so not a single
    device put it there, and there is nothing in the cloud to trust.
  - [ ] Leave as it is written: when the cloud is trusted the cloud gets the default.
  - Decision: neither of the ways is done (the developer): the block "the key of a setting is not in the cloud" is removed
    as a whole. After the migration the data of the cloud is of the same format as the local data, and the merge of the settings is a plain
    comparison of values.
- [x] ✅ A sync that changed only settings still saves the groups and goes through the tabs of all the groups.
  The flag `changes.local` is set by the merge of the settings too ([cloud.js:1077](/addon/src/js/sync/cloud/cloud.js#L1077)), and
  on it depend:
  - the write of all the groups into the storage ([cloud.js:273](/addon/src/js/sync/cloud/cloud.js#L273));
  - the pass through the tabs of every group that is not archived and the rebuilding of the menus
    ([cloud.js:303](/addon/src/js/sync/cloud/cloud.js#L303));
  - the reread of the groups on the open pages
    ([tab-groups.mixin.js:196](/addon/src/js/mixins/tab-groups.mixin.js#L196)).

  So it was before task 6.1 too, it does not change this. The words of the task "`changes.local` stays for the groups" are read
  so: the flag stays as it is, the groups use it. Now the settings have a list of changed keys of their own, and
  the flag can be left to the groups alone.

  Choose the way:
  - [x] (recommended) `changes.local` is set only by the groups. A sync that changed only settings writes those
    settings and does nothing more locally. Edited are `syncOptions`, the branch of the default group in
    [assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L960) and the condition of the write in
    [sync](/addon/src/js/sync/cloud/cloud.js#L261).
    - Decision: taken: What Changes, `design.md` decision 8, the spec `cloud-sync`, the scenario "Only settings
      differ", task 10.5, a line in "The user's check" of group 10. The conversion of the default container back
      comes before the write of the settings: it edits `defaultGroupProps` too.
  - [ ] Leave as it is.
- [x] ✅ A cloud of a lower major is not uploaded after the migration until the merge itself changes something.
  [syncData](/addon/src/js/sync/cloud/cloud.js#L388) migrates the data of the gist in memory, and the flag of the upload
  `changes.cloud` is set only by the merge. The rule "read, migrated, saved" is fulfilled for the storage
  ([initLocalData](/addon/src/js/migration.js#L126)) and is not fulfilled for the cloud:
  - the former version stays in the gist, and the migration of the cloud is repeated in memory at every sync;
  - checked by the probe `sandbox/settings-module/cloud-migration-probe.test.js`: a cloud with `version: '5.3'`,
    the rest equal to the local — after a sync the gist still has `5.3`, whatever is trusted.

  The migrated cloud is uploaded by the same sync: `changes.cloud` starts with `resultMigrate.migrated`. This is not
  a price but a duty of a major (the developer): a major is a migration of the data, that is, an addition, a change or
  a removal of keys; a version without a migration is not a major. From the first such upload a device on the previous major
  gets "update the add-on" at a sync, until it is updated. Needed are a requirement in the spec `cloud-sync` and a test,
  edits of the header of [migration.js](/addon/src/js/migration.js) and of
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md).
  - Decision: taken (the developer): What Changes, `design.md` decision 31, the spec `cloud-sync`, the requirement
    "Cloud data of an older format is migrated and uploaded by the same sync", tasks 10.1 and 10.4.
- [x] ✅ The block "the key of a setting is not in the cloud" in [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1020)
  ([cloud.js:1038](/addon/src/js/sync/cloud/cloud.js#L1038)) must not exist. The data of the cloud after
  the migration is of the same format as the local data, with all the keys of the settings. The merge of the settings is a plain
  comparison: the values differ — it is written where the trust says. There is no check "but is the key in the cloud" in it
  (the developer).
  - The block appeared in the commit `8e406f2f`, before the current system of migration: then nobody brought the cloud to the format,
    and the block created a missing key on either side.
  - It leaves the sides different. The probe `sandbox/settings-module/cloud-migration-probe.test.js`: the cloud
    has no `colorScheme`, the cloud is trusted — the sync is successful, locally `dark`, in the cloud `auto`.

  Remove the block. Edited are decisions 8 and 24 of `design.md`, the scenario "The cloud lacks a setting" of the spec
  `cloud-sync` with its test, task 6.3, [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6. A gist without a key of the
  data is a gist edited by hand: the sync stops on it with an error and writes nothing, neither locally,
  nor into the gist. To complete it silently would mean to write into the local settings what nobody chose.
  - Decision: taken (the developer): What Changes, `design.md` decisions 8, 24 and 31, the spec `cloud-sync`,
    the requirement "Damaged cloud data stops the sync" with the scenario "The cloud lacks a setting", tasks 10.3 and
    10.4. Later the check "is the key in the data of the gist" came back into `syncOptions` in another form: a gist of an older
    format gets the local value, not the default, and a gist of the format of the add-on without a setting still
    stops the sync (the last finding, `design.md` decisions 8 and 38, the group of tasks 18).
- [x] ✅ A restore of a backup with the clearing leaves the storage without `version`. The dialog gives the groups and the settings
  without the version ([getData](/addon/src/options/manage-addon-backup.vue#L116)), and
  [restoreBackup](/addon/src/background.js#L1246) after the clearing writes the defaults and the backup over them
  ([background.js:1424](/addon/src/background.js#L1424)). In 5 the version lay in `DEFAULT_OPTIONS` and got
  into this write by itself. In 6 it was removed from there, and the restore stayed as before.
  - The next start sees a storage without the marker, takes the data for old
    ([migration.js:145](/addon/src/js/migration.js#L145)) and runs all the migration entries over data of the current
    format, with `applyToCurrentInstance`.
  - The entry "6" bears it: it looks at the shape of the data. The entry "7" would run over data of the format 7 after every
    such restore.
  - Checked by the probe `sandbox/settings-module/restore-version-probe.test.js`: after the restore the
    storage has 37 keys and no `version`; at the next start the first write of the storage is all the data with
    `version`.

  A restore with the clearing writes the version marker by the same write as the data: by this moment the data has gone through
  the migration on the page ([Options.vue:426](/addon/src/options/Options.vue#L426)). Needed are a requirement in the spec and
  a test, an edit of the header of [migration.js](/addon/src/js/migration.js): "the marker does not go without the data" is true the
  other way round too.
  - Decision: taken (the developer), together with the rule "a backup writes nothing into the storage but keys of the
    data": a restore with the clearing writes the data of a new install and the keys of the backup over it, the version marker
    is a part of the data of a new install. What Changes, `design.md` decision 30, the spec `addon-data`, the requirements
    "A restore of a backup writes only keys of the data" and "A restore with the clearing leaves the whole
    data", task 8.3.
- [x] ✅ A migration entry that goes through the tabs of the groups will fail on a stub of the cloud
  `{id, uploadToCloud: false}`: a stub has no `tabs`. Today "skip the stub" is a rule for the author of
  an entry (the header of [migration.js](/addon/src/js/migration.js),
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §6), and it rests on their memory. A stub is
  a trait of the cloud, and it must be hidden by the owner of the cloud:
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js) takes the stubs out of the data of the gist before the migration and
    puts them back into their places after it. A migration entry does not see the stubs.
  - A gist downloaded and imported as a backup goes through the migration on the page
    ([Options.vue:426](/addon/src/options/Options.vue#L426)) before `restoreBackup` drops the
    stubs ([background.js:1250](/addon/src/background.js#L1250)): there the stubs are dropped before the
    migration too.

  The rule for the author of an entry goes away from the header of `migration.js` and from `DESIGN-CLOUD-UPLOAD.md` §6: an entry
  gets only groups with tabs.
  - Decision: taken (the developer): What Changes, `design.md` decision 31, the spec `cloud-sync`, the scenario "A
    record without tabs in an older cloud", tasks 10.2 and 10.4.
- [x] ✅ The defaults are put under the data before the migration, and a new key of a setting "appears by itself", without
  a migration entry. Three places are built like that today:
  - [initLocalData](/addon/src/js/migration.js#L126) puts `DEFAULT_OPTIONS` under the data of the storage
    ([migration.js:140](/addon/src/js/migration.js#L140)) and only then calls the migration entries.
  - A clean install writes `version` alone into the storage
    ([migration.js:132](/addon/src/js/migration.js#L132)): the values of the settings are taken from the defaults at
    a read.
  - `Storage.get` and the mirror of `settings.js` put a default in for a key that is not in the storage
    ([storage.js:32](/addon/src/js/storage.js#L32), [settings.js:41](/addon/src/js/settings.js#L41)).

  What comes of it:
  - The storage holds only the keys somebody wrote, while the gist and a backup file hold all: they are gathered from
    the mirror. The format of the cloud and the format of the storage are never equal.
  - After the migration `initLocalData` writes the mixture whole: a user who updated has all the
    keys in the storage, a new install — none. A default changed in the code later changes the setting only for
    the second ones.
  - A migration entry cannot tell a value of the user from a default of the new version.
  - The data of the gist goes through the same entries without the defaults, it does not have the new key. It was this difference that the block
    "the key of a setting is not in the cloud" in `syncOptions` covered.

  The position of the developer: there must be no defaults under the data. A new key is added by a migration entry, it has no choice of
  "not adding". The storage is empty — the defaults are taken, the migration has nothing to do with them, the data
  is saved. The mixing in adds slippery errors, like `version` among the defaults in 5.

  Choose the way:
  - [ ] (recommended) The data of the add-on of the format N holds all the keys of the format N: in the storage, in the gist and in a file
    of a backup. The defaults are needed once — to create the data of a clean install; from then on the keys are added, changed and
    removed only by a migration entry:
    - `initLocalData` puts no defaults under: an empty storage gets the data of a clean install with the version
      by one write, a non-empty one goes into the migration as it is;
    - the entry "6" itself adds the keys of the format 6 that the old data lacks: a frozen list of the values
      of 6.0, like `exampleGroup` for the groups ([migrations-main.js:188](/addon/src/js/migrations-main.js#L188));
    - a restore with the clearing writes the data of a clean install and the backup over it;
    - the data of the gist goes through the migration as now, without the defaults;
    - a test: after the migration the data has exactly the keys of a clean install. An entry that forgot a key is
      a red test;
    - the read with the defaults in `Storage.get` and in the mirror stays for now: a new install needs it between
      the load of the modules and the first write of `init`. Whether to remove it is a separate decision.
  - [x] The same, and the read with the defaults is removed in this same change: the start of the mirror and the
    comparison of the first write with the default in `storage.js`, the scenarios of the specs `storage` and `settings` and their tests are redone.
    - Decision: taken (the developer): this is not a fork, the add-on changes as a whole or not at all. No defaults
      are left either under the data or at a read; the data of the add-on lies in the storage, in the cloud and in a backup and
      is read from there. Besides the data the gist and a backup have `containers`, a backup also `pinnedTabs`. What Changes,
      Capabilities, Impact, `design.md` decisions 1, 2, 5, 9, 11, 19, 20, 25–30, 32 and 33, Risks and Migration
      Plan, the new spec `addon-data`, the specs `storage` and `settings`, the groups of tasks 7–9 and 11.
  - [ ] Leave the defaults under the data and put them under the data of the gist too.
- [x] ✅ The token and the file name of the gist are read with the defaults `DEFAULT_SYNC_OPTIONS`: an empty token and the name
  `STG-backup.json`. This is the last place where the value of a key that does not exist is taken from the code:
  - the sync and the sync block of the options page read them from the storage when the location of the sync settings is the storage
    ([cloud.js:159](/addon/src/js/sync/cloud/cloud.js#L159),
    [github-gist.vue:126](/addon/src/options/github-gist.vue#L126));
  - [SyncStorage.get](/addon/src/js/sync/sync-storage.js#L14) completes the Firefox Sync area with them
    ([sync-storage.js:41](/addon/src/js/sync/sync-storage.js#L41)).

  These two keys are not data of the add-on: they do not go into a backup and into the cloud, they live in one of two places by
  the setting `syncOptionsLocation`. The Firefox Sync area on a new device is empty until the browser
  has brought it, so the key may be absent there at any moment. But the weakness is the same the settings had: a file name
  the user has never saved is taken from the code, and a change of the default in a new version would silently
  switch the sync to another file of the gist.

  Choose the way:
  - [x] (recommended) Not in this change: write it into `TODO.md` as a separate task. Both keys live in two
    places with different rules, and this is a decision of its own with a migration of its own. In this change `Storage.get`
    gets their defaults explicitly, by an object at the place of the call, and refuses a default for a key of the data
    (`design.md`, decision 26). So it is written in the artifacts.
    - Decision: taken (the developer): not in this change. What Changes, "Outside the scope of the change", `design.md`
      Non-Goals and decisions 25 and 26, the entry in `TODO.md` — task 11.2.
  - [ ] Take it into this change: the file name and the token are written into their place at the first save of the sync
    settings, and a read without them means "the sync is not set up". Edited are `cloud.js`, `sync-storage.js`,
    `github-gist.vue`, the migrations of the Firefox Sync area and the spec `cloud-sync`.
- [x] ✅ The options page of an add-on that is not working is today the same `Options.vue` with closed sections: "General" and
  "Hotkeys" in `<fieldset disabled>`, in "Backup" only the clearing (task 5.5). The closed fields show the values of
  the settings, and that rested on the defaults at a read. Without them the page fails on data not of its format:
  - the watcher of the draft of the hotkeys ([Options.vue:270](/addon/src/options/Options.vue#L270)) gets
    `undefined` instead of a list;
  - [loadGroups](/addon/src/options/Options.vue#L319) gets `undefined` instead of the groups;
  - so it will be on a new install before the first write of the start and on data of version 5 before the write of the migration: an options
    tab restored by the browser at its start loads before the background.

  Choose the way:
  - [x] (recommended) The page of an add-on that is not working is a separate small component: the button of the debug page
    and the clearing of the add-on, without the settings. The sign "the add-on is working" for every page of the add-on is the mark `inited` and
    the version of the data in the storage of the same major. The price: a read of one key per opening of a page, the markup
    of task 5.5 in `Options.vue` goes away, the user sees two buttons on such a page instead of closed
    sections. So it is written in the artifacts: `design.md` decision 20, the spec `settings`, the requirement "The
    options page locks while the add-on is not working", task 9.4.
    - Decision: taken (the developer): What Changes, Impact, `design.md` decision 20 and Risks, the spec `settings`,
      the requirement "The options page locks while the add-on is not working" with the scenarios "The page of an
      add-on that is not working (manual)" and "The data in the storage is not of the format of the add-on",
      tasks 9.4 and 9.5.
  - [ ] Leave `Options.vue` with closed sections and add checks in the two places where it fails.
    The page is still built on data not of its format, the fields in it are empty.
- [x] ✅ The settings that take no part in the merge go into the gist too: seven keys `autoBackup*` and five `sync*`.
  The first sync uploads a copy of the local data whole ([cloud.js:246](/addon/src/js/sync/cloud/cloud.js#L246)),
  and [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1020) then skips these keys
  ([cloud.js:1023](/addon/src/js/sync/cloud/cloud.js#L1023)). What comes of it:
  - the values of the first device lie in the gist forever, and not a single device reads them;
  - among them is `autoBackupFilePath`, a path with the names of the folders of the user: in the debug file it is anonymized, and
    into the gist it goes as it is. The gist is private and belongs to the user;
  - a gist downloaded and restored as a backup on another device brings the backup path and the sync
    settings of the first device;
  - by the rule of this change the data of the gist holds every key of the format (`design.md`, decision 31), so
    these twelve keys are mandatory in the gist, and the check of completeness demands them.

  Checked by the probe `sandbox/settings-module/sync-keys-probe.test.js`: after the first sync the gist has 39 keys,
  36 settings among them.

  Choose the way:
  - [ ] (recommended) Leave as it is in this change: the data of the gist is the data of the add-on whole, one
    rule for three places. Write into `TODO.md`: decide whether the settings of one device should travel to the cloud.
  - [x] Do not upload them: the data of the gist is the data of the add-on without the keys every device has its own of.
    Edited are the definition of the data in the spec `addon-data`, the check of completeness of the gist (task 10.3) and the first sync.
    - Decision: taken (the developer): What Changes, Capabilities, `design.md` Goals, decisions 8, 22, 23, 25, 30,
      31, 33 and Risks, the spec `addon-data` (the term "local-only settings", the row of the cloud in "What each place
      carries"), the spec `cloud-sync` (the requirement "The local-only settings stay local", the completeness of the gist
      without them), tasks 10.3 and 10.4, three lines in "The user's check" of group 10. The list of the local-only
      settings is an explicit constant `LOCAL_ONLY_OPTION_KEYS`, not prefixes of names. A migration entry gives an old
      gist the local-only settings too: `cloud.js` takes them out after the migration, together with those found in the gist, and
      uploads the gist without them by the same sync — the rule "read, migrated, saved" of decision 31. Later an entry
      stopped giving keys to the gist, and the block that took the local-only settings out of the data of the gist was removed:
      the first gist
      is gathered from the keys of the cloud (the finding about a gist of an older format below, `design.md` decisions 31 and 38).
- [x] ✅ Task 8.3 leaves the line `data.hotkeys ??= []` to a restore without the clearing. With it a backup without hotkeys
  still writes the key `hotkeys`, by the former list of the add-on. The spec `addon-data`, the requirement "A restore of a
  backup writes only keys of the data", promises otherwise: into the storage go the groups and those settings that are in
  the chosen part of the backup, and no other key.
  - Done by the spec ([restoreBackup](/addon/src/background.js#L1246)): without the clearing `hotkeys` is written
    only when the backup has hotkeys. Then they are merged with the list of the add-on, as before.
  - The outcome in the storage is the same: before, the list written there was the one that already lay there.
  - The keys of the write of a restore are checked by the test of the scenario "A restore without the clearing".

  Correct the words of task 8.3: the merge of the lists stays with a restore without the clearing and runs only when
  the backup has hotkeys; there is no `??=` line for the hotkeys.
  - Decision: taken: task 8.3 and `design.md` decision 30.
- [x] ✅ A gist without `version` stops the sync with an unclear error "data.version is not defined", not with the error of a gist
  with incorrect data. The requirement "Damaged cloud data stops the sync" of the spec `cloud-sync` checks the keys after
  the migration, and without `version` the migration does not run:
  - [syncData](/addon/src/js/sync/cloud/cloud.js#L391) gives the data of the gist to `migrate`, and that one throws on
    data without a version ([migration.js:68](/addon/src/js/migration.js#L68));
  - nothing is written either locally or into the gist: the outcome is the same as with a gist without another key, but the user
    sees a text for the developer, in the popup, on the page and in the notification of the auto-sync;
  - the add-on does not write such a gist: it was edited by hand, like a gist without `colorScheme`.

  Choose the way:
  - [x] (recommended) `syncData` checks `version` before the migration and without it throws
    `CloudError('githubInvalidGistContent')`. The spec `cloud-sync`: the scenario "The cloud lacks the version" in
    the requirement "Damaged cloud data stops the sync", a test in `cloud-sync.test.js`; `DESIGN-CLOUD-UPLOAD.md` §7.
    - Decision: taken (the developer): What Changes, `design.md` decision 31, the spec `cloud-sync` — the description of
      the requirement "Damaged cloud data stops the sync" and the scenario "The cloud lacks the version", task 10.6 and a line
      in "The user's check" of group 10. Later the check of `version` of the gist was taken over by the migration by the place of the data
      (the finding below, group 12): the outcome for the user is the same.
  - [ ] Leave as it is.
- [x] ✅ The migration does not know whose data it gets. The entries see only the flag `applyToCurrentInstance` — "is this
  the storage or not", — and every caller prepares its data for the entries itself:
  - the start puts `LEGACY_VERSION` in for a storage without the marker ([initLocalData](/addon/src/js/migration.js#L112));
  - the sync checks `version` of the gist before the migration ([syncData](/addon/src/js/sync/cloud/cloud.js#L389));
  - the page checks `version` and the list of groups of a file ([openBackupToRestore](/addon/src/options/Options.vue#L392));
  - [migrate](/addon/src/js/migration.js#L52) itself throws an error for the developer on data without a version.

  An entry of the next major that needs a local-only setting will not find it in the data of the gist. To fill
  the local-only settings with defaults before the migration is a silent error instead of a loud one: a key of the cloud derived from
  a default a sync that trusts the cloud will hand out to all the devices.

  Choose the way:
  - [x] A mandatory argument of the place of the data, `place`, instead of `applyToCurrentInstance`, down the chain to the entries.
    - Decision: taken (the developer): the places are `storage`, `file`, `cloud` (`DATA_PLACE` in `constants.js`); `file` is
      both a chosen file and a backup of the host: they have one logic.
      Foreign data is checked by `migrate` itself: a file and the cloud without `version` or without a list `groups`, every group
      of which has a list of tabs, get in `error` the locale key of their place — `githubInvalidGistContent` for
      the cloud, a new key "This is wrong backup!" for a file (en, ru, uk). The storage `migrate` does not refuse: the marker
      is given to a storage without `version` by the start, the rest is repaired by the entry "6" — this was decided by the finding below. The stubs and
      the local-only settings stay in `cloud.js`: these are traits of the cloud.
      Together with this — a contract for the whole add-on: foreign data is checked where it enters the add-on, from there on it
      is trusted. The restore dialog always gives `groups`, as an empty list when no groups are chosen (now
      there is no key, [getData](/addon/src/options/manage-addon-backup.vue#L116)); `restoreBackup` and
      `mapDefaultContainer` do not check the shape again. What Changes, Impact, `design.md` decisions 28, 31 and 34, the spec
      `cloud-sync` — the description of the requirement "Damaged cloud data stops the sync", the scenarios "The cloud has no list of
      groups" and "A group of the cloud without tabs", the spec `addon-data` — the scenario "A file that is not a backup of
      the add-on (manual)", the group of tasks 12, a line in `AGENTS.md`.
  - [ ] Fill the local-only settings with defaults before the migration and remove them after.
- [x] ✅ To be discussed separately, before group 12 begins (the developer): the minimum of the data without which the migration entries do not
  run differs between the places. Decision 34 of `design.md` and task 12.1 wrote so:
  - a storage without `version` is the very oldest format. It does not demand a list `groups` before the migration: the entry "6" gives
    it to the old data itself (decision 29), and the completeness after the migration is checked by the start (decision 28);
  - a backup file and the cloud without `version` or without a list `groups` do not pass the migration: `migrate` answers
    with the locale key of its place.

  The developer does not like that the storage has another rule.

  The second question, whether the minimum includes "every group has a list of tabs", is decided in the chat (the developer): for a file
  and the cloud it does and is checked at the entry, by the contract "foreign data is checked where it enters the add-on"
  (`design.md` decision 34). Only the rule for the storage remained open.
  - Decision: taken (the developer): an old storage is repaired and does not stop the start, the user gets
    a working add-on with their data. `migrate` does not refuse the storage, a refusal is left to foreign data, a file and
    the cloud. What is known about a storage without the marker:
    - a storage without `version` was left only by a new install of the versions 5.2–5.3.1. Before 5.1 the default of `version`
      was `'1.0'`: the first start recognized it and wrote all the data with the marker. Since 5.2 the default became the version
      of the manifest: the start took the data for current and wrote nothing (checked by the tags);
    - all the versions wrote the marker only together with all the data (the tags 2.2–5.3.1). A storage without the marker holds only
      keys saved one at a time, and the list `groups` may be absent from it too. A storage with the marker is whole;
    - the install event with `previousVersion` does not suit a one-time cure: an add-on updated while disabled does not
      get it at all, and the order of the event and of the first read of the storage is not guaranteed
      (`BEHAVIOR-LIFECYCLE.md` §1 and §2).

    The marker is given to such a storage by the start, in the branch "there is no marker in the storage", next to a new install: a non-empty one
    gets `version` `'0'` and goes into `migrate`. There is no constant `LEGACY_VERSION`. The list of groups and the other keys
    that are absent are given by the entry "6": to a storage without the marker and to a storage with the marker of an old version alike. What Changes,
    `design.md` decisions 28, 29, 31 and 34, the spec `addon-data` — the scenarios "Data without a version and without groups"
    and "Old data without groups", tasks 12.1 and 12.3, a line in "The user's check" of group 12.
- [x] ✅ One flag `changes.local` of the sync starts everything at once (the developer). It is set by 17 places, and they record
  different things: the list of groups has changed, the record of a group, the tabs of one group. By the flag:
  - the groups are written ([cloud.js:269](/addon/src/js/sync/cloud/cloud.js#L269));
  - the sync goes through the tabs of every group that is not archived and rebuilds the menus
    ([cloud.js:304](/addon/src/js/sync/cloud/cloud.js#L304));
  - the open pages reread the groups on `success.sync`, reading `changes.local` from the result of the sync
    ([tab-groups.mixin.js:196](/addon/src/js/mixins/tab-groups.mixin.js#L196),
    [Options.vue:241](/addon/src/options/Options.vue#L241)).

  A sync that changed one group goes through the tabs of all the groups.
  - Decision: taken (the developer):
    - `changes.local` is four `Set`s: `settingKeys`, `groupIds`, `groupsToRemove`, `tabsToRemove`. A group
      gets into `groupIds` on any change inside it, a removed one — only into `groupsToRemove`;
    - the order of the groups is computed by `sync` from the strings of ids before and after the merge, it is not in `changes`;
    - the sync goes through the tabs of the groups from `groupIds` only;
    - the pages learn of a change of the groups from `updated.all`, `changes` does not leave `cloud.js`.

    What Changes, Capabilities, Impact, `design.md` decisions 8, 22 and 35, the spec `cloud-sync` — Purpose and the
    requirements "The open pages learn of the groups a sync changed" and "A sync goes through the tabs of the
    changed groups only". Tasks 6.1 and 10.5 are opened anew for the new form of `changes`: by the rule a task does not
    rename what an earlier task delivered. The order of the groups and the pages went into 10.5: without them it would leave
    a sync that loses a reordering of the groups, and pages that reread the groups after every sync.
    The group of tasks 13 is the pass through the changed groups only.
- [x] ✅ [migrate](/addon/src/js/migration.js#L50) first checks the structure of the data of a file and of the cloud (`version`,
  the list `groups`, the lists `tabs`), and then whether the data is newer than the add-on. Today this breaks nothing. But
  the published 6.x will stay with this order forever:
  - if the format 7 changes the shape of the groups or the tabs, a device on 6.x will answer to its gist "GitHub Gist backup has
    incorrect data", and to its backup file — "This is wrong backup!", instead of "update the add-on";
  - the user will decide that the gist is damaged, though an update of the add-on cures it;
  - the probe `sandbox/settings-module/places-matrix-probe.test.js`: data `7.0` without a list of groups gives
    `invalidBackupFile` and `githubInvalidGistContent`.

  Put the check "the data is newer than the add-on" before the check of the structure: it needs `version` alone. It can be corrected
  only before 6 is published.
  - Decision: taken (the developer): the block "the data is newer than the add-on" stands in `migrate` before the check of the shape, the
    check of the shape itself did not change. The price is accepted: data where `version` is not a string and the shape is broken as well gives
    a `TypeError` of the comparison of versions instead of a refusal by the shape; it is data corrupted by hand. What Changes, `design.md`
    decision 34, the spec `cloud-sync` — the scenario "A newer cloud of another shape" and the description of the requirement "Damaged
    cloud data stops the sync", the spec `addon-data` — the scenario "A backup newer than the add-on (manual)", made precise is
    "A file that is not a backup of the add-on (manual)", the description of the requirement "A restore of a backup writes only
    keys of the data", the group of tasks 14.
- [x] ✅ A backup of version 5 restored without the clearing with "General" ticked overwrites settings that were not in
  the file, and the local-only settings among them. The entry "6" adds to the data of the file every key of the format 6
  with the value of 6.0 (decision 29 of `design.md`), the dialog gives all the keys of the settings
  ([getData](/addon/src/options/manage-addon-backup.vue#L116)), and `restoreBackup` writes them. That the settings new
  in 6 are written with the values of a new install was decided earlier (What Changes). But the local-only settings from somebody else's
  file were not taken into account:
  - `syncOptionsLocation` gets the value of a new install. The sync now looks for the token and the file name of the gist in another
    place and does not find them, while the notification of an empty token is suppressed
    ([shouldShowSyncErrorNotification](/addon/src/js/sync/cloud/cloud.js#L1257)): the sync silently stops working;
  - a sync that was turned off is turned on, its interval is reset;
  - `DESIGN-DATA.md` §1 says that every device has local-only settings of its own, and for a gist chosen as a
    backup §6 promises that without the clearing they stay as they were. For a file of version 5 this is not fulfilled;
  - the probe `sandbox/settings-module/v5-backup-restore-probe.test.js`: `syncEnable: false → true`,
    `syncOptionsLocation: "local" → "ff-sync"`, `syncIntervalValue: 7 → 1`.

  Choose the way:
  - [ ] (recommended) A local-only setting that was not in the file before the migration a restore without the clearing does not
    write: the page removes such keys from the data of the file after the migration. With the clearing everything is as before: there the
    data of a new install is written.
  - [x] The same for any setting that was not in the file: a restore without the clearing writes only what
    the file held. It cancels the former decision about the settings new in 6.
    - Decision: taken (the developer), wider than the way says. The rule: a restore writes only what
      the file held, under an older name too; a setting that was not in the file stays locally as it was,
      with the clearing it gets the value of a new install. The same for the keys of the groups of the file: a key a group does not have
      it takes from the local default group. The means: a migration entry adds no keys to the data of a backup file,
      this is decided by the function of the entry itself by the place of the data. Together with this the concept of the migration is put together
      (the developer): the entries run in order, each gets the data of the previous one, the keys `remove` are removed after
      every entry, only the function adds and changes, a published entry does not change. The function of an entry
      is called without `this`, the keys to remove from the storage are named by two snapshots of the keys of the data. What Changes,
      `design.md` decisions 29 and 36, the spec `addon-data` — the requirement "A migration gives a backup file no key it
      did not hold", the scenarios "A key the migration made and retired" and "The data of a released version", the group
      of tasks 15.
  - [ ] Leave as it is.
- [x] ✅ The default group is an object setting, and a restore without the clearing writes it whole. The part of the object
  the version of the file did not know is lost in this:
  - locally `defaultGroupProps: {uploadToCloud: false}`, "Upload to the cloud" of the default group is unticked;
  - in a file of 5.3.1 lies `defaultGroupProps: {}`: the user did not change the default group in 5, and the key
    `uploadToCloud` did not exist in 5;
  - after a restore with "General" there is `{}` locally, and every new group is uploaded to the cloud again;
  - the probe `sandbox/settings-module/migration-review-probe.test.js`.

  The rule of decision 36 of `design.md` is fulfilled for whole settings, and for a part of an object setting it is not. The object holds
  only the changed keys of a group, so "there is no key" means both "in 5 it was at its default" and "5 did not know it":
  they can be told apart only by a list of the keys of a group the version of the file did not know.

  Choose the way:
  - [x] (recommended) A restore without the clearing leaves in the local default group the keys
    the version of the file did not know, and takes the rest from the file. The list of such keys is given by the migration of the file.
    - Decision: taken (the developer), but the list is taken not from the migration but from the file itself. The entry "6" is one for all
      the versions before 6 and does not know of which version the file is, and a list next to the function of every future entry would rest on
      the memory of its author. The groups in a file are whole for their version: a key that none of the restored
      groups of the file has the version of the file did not know. Such a key stays from the local default group, the rest
      is taken from the file; when not a single group is restored, the default group of the file is laid over
      the local one. What Changes, `design.md` decision 37, the spec `addon-data`, the requirement "A restore keeps
      the parts of the default group the backup did not know", the group of tasks 16. Later (the developer) one group is looked
      at, the first of the restored: all the groups of one data hold the same keys, and the code became a common
      function `Groups.getMissingDefaultGroupProps` for the restore and the sync (`design.md` decisions 37 and 38,
      the group of tasks 17).
  - [ ] Leave as it is: "General" restores the default group whole, as it was in the file.
- [x] ✅ At the migration a gist of an older format gets the keys its format did not know with the values from the migration
  entry, though locally these keys already have real values. When the cloud is trusted such a value
  overwrites the choice of the user. It will show not before version 7: there are no gists of an older format before it.

  An example: version 7 added the setting `option3`, the entry "7" gives it the value `3`. Locally the user
  set `option3: 4`. The gist is still of the format 6, there is no key `option3` in it.
  1. The sync reads the gist and calls [migrate](/addon/src/js/migration.js#L51) with the place "the cloud"
     ([cloud.js:407](/addon/src/js/sync/cloud/cloud.js#L407)).
  2. The migration entry adds `option3: 3` to the data of the gist. The entry "6" is already built like that: it adds keys both
     to the storage and to the cloud ([migrations-main.js:60](/addon/src/js/migrations-main.js#L60)).
  3. The merge compares `4` in the storage and `3` in the data of the gist and, when the cloud is trusted, writes `3` into the storage
     ([syncOptions](/addon/src/js/sync/cloud/cloud.js#L1073)).
  4. The gist is uploaded in the format 7 with `option3: 3`, and the other devices take this value.

  Neither the migration nor the sync is wrong on its own: the migration adds a key that does not exist, the sync trusts
  the cloud. The mistake is in their link, and it is architectural (the developer): at step 2 the migration does not see the local
  data and takes the value from the entry. The value from the entry suits only the local storage, when there
  are no other values.

  The same happens with a key of a group ([cloud.js:1065](/addon/src/js/sync/cloud/cloud.js#L1065)) and with a key
  of the default group: there a key that is not in the gist is removed from the storage when the cloud is trusted
  ([cloud.js:1059](/addon/src/js/sync/cloud/cloud.js#L1059)).

  A gist of an older format meets trust in the cloud in four cases:
  - "restore a revision of the gist" on the options page
    ([github-gist.vue:224](/addon/src/options/github-gist.vue#L224)). Revisions of an older format always lie in the history
    of the gist, so this is not a one-time window after an update;
  - the gist was changed by a device on the previous major while this one was updated and had not synced yet;
  - the first sync of a device with a gist that already exists;
  - the button "trust the cloud".

  Where the first discussion stopped. This idea is not accepted: what was decided is said at the end of the finding.
  - [migrate](/addon/src/js/migration.js#L51) for any place gives whole data of the format of the add-on: the code
    that calls it must get data of its own format (the developer).
  - For foreign data, a file and the cloud, `migrate` gets the data of the storage as the third argument:
    `migrate(data, place, storageData)`, the name is a working one. A key that is not in the foreign data is taken from there.
  - The migration entries add no keys to foreign data, they only convert what is in it. The keys are filled in
    once, at the end of `migrate`, after all the entries, by the list of the keys of the format of the add-on.
  - `migrate` names in its answer the keys it added itself, `addedKeys`, as it already names `keysToRemove`.
  - `migrate(fileData, FILE, storageData)` and `migrate(cloudData, CLOUD, storageData)` on the same data give
    one and the same.

  A sketch, [migration.js](/addon/src/js/migration.js):

  ```js
  export default async function migrate(data, place, storageData = null, migrations = mainMigrations) {
      // … the place, data newer than the add-on, the shape of foreign data, the loop of the entries — as now
      // … in result next to keysToRemove: addedKeys: []

      if (!result.migrated) {
          return result; // data of the format of the add-on is not filled in: a key that is not in it is damage, as now
      }

      // new: what the older format of the data did not know is taken from the storage
      if (storageData) {
          for (const key of Constants.DATA_KEYS) {
              if (!Object.hasOwn(data, key)) {
                  data[key] = structuredClone(storageData[key]);
                  result.addedKeys.push(key);
              }
          }
      }

      stampVersion(data);
      // …
  }
  ```

  Why the keys are not filled in inside an entry. An entry is frozen after it is published, while the data of the storage is always in
  the format of the current version. If the entry "9" renames `option3` to `optionC`, the entry "7" will look for its `option3` in
  a storage of the format 9, will not find it and will take the default. The probe
  `sandbox/settings-module/migrate-from-storage-probe.test.js`: on a renaming and on a change of the type of a key in
  a later major an entry that takes the value from the storage itself gives the default or corrupts
  the value. The keys filled in after all the entries are equal to the values of the storage.

  What `addedKeys` is for. A file is migrated before the user has chosen whether to clear the data:
  1. the page calls `migrate` ([openBackupToRestore](/addon/src/options/Options.vue#L386));
  2. the restore dialog opens, it shows the data already migrated;
  3. in the dialog the user ticks or unticks "clear the data"
     ([manage-addon-backup.vue:153](/addon/src/options/manage-addon-backup.vue#L153));
  4. the button calls [restoreBackup](/addon/src/background.js#L1246).

  At step 1 it is not known yet where to take the keys that are not in the file: from the storage or from the data of a new
  install. Therefore at step 1 they are taken from the storage, and at step 4 a restore with the clearing does not take the keys from
  `addedKeys` from the file, and they keep the values of a new install. Today the same is remembered by
  the absence of a key: an entry adds no keys to a file (decision 36 of `design.md`), `restoreBackup` without the clearing does not
  write them, and with the clearing puts the data of a new install under the keys of the file
  ([background.js:1263](/addon/src/background.js#L1263)).

  Rejected (the developer): to take steps 1–4 of the first example for lawful behavior of trust in the cloud and to change
  nothing.

  What is left to work out:
  - the core of the idea for the objects of groups:
    - where a group of foreign data takes a key its format did not know, when such a group exists in the storage
      and when it does not;
    - what `migrate` says about it in its answer for a restore with the clearing;
  - the default group. It holds only the changed keys, and "there is no key" means both "was not changed" and "the format
    did not know it". Today they are told apart by a block in `restoreBackup`
    ([background.js:1272](/addon/src/background.js#L1272), decision 37 of `design.md`). In `migrate` it would become
    common for a file and the cloud;
  - the traits of the cloud:
    - the local-only settings are in the data of the storage and do not go into the gist;
    - a key with the id of a container is named differently by the storage and by the gist until the sync has brought them to common names
      ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1148));
  - a gist of an older format from which a key was erased by hand will get it from the storage and will not stop the sync. A gist
    of the format of the add-on without a key stops the sync, as now;
  - the entry "6", while it is not published: it adds keys to the storage only;
  - which decisions of `design.md`, requirements of the specs `addon-data` and `cloud-sync`, tests and docs this changes.
  - Decision: taken differently (the developer): the core of the idea stays, the place is another. What foreign data did not hold
    is given by the local data, after all the entries, but not inside `migrate`: there is no third argument and no `addedKeys`.
    - `migrate(data, place)` for a file and the cloud only converts what the data holds. A key that is not in the
      data an entry gives to the storage alone: the flag `addsKeys` in the entry "6" goes away.
    - A file stays as it is: it is laid over whole data, the storage or the data of a new install, and
      the absence of a key itself says "do not write". Filling in at the opening of the dialog a restore with the clearing
      would have to undo.
    - A gist of an older format is filled in by the sync, in `cloud.js`, before the merge and whatever is trusted: a setting — from
      the storage, a key of a group — from the same local group, and for a group that does not exist locally — as
      a new local group has it, with the local default group. The keys of the groups are filled in after the conversion
      of the containers to common names, the stubs come back after the filling in.
    - The default group: the keys that the first group of the data that came does not have stay local. One
      function `Groups.getMissingDefaultGroupProps` for the restore and for the sync.
    - The block that took the local-only settings out of the data of the gist is removed: the first gist is gathered from the keys
      of the cloud. A key of a local-only setting written into the gist by hand the sync neither reads nor removes. A setting
      that becomes a local-only one in the next major is removed from the data of the gist by the entry of that major.
    - A gist of an older format from which a setting was erased by hand gets its local value. A gist of the format
      of the add-on without a key stops the sync, as before.
    - The default group itself is not filled in among the settings: its value holds ids of containers, and a local
      copy put into the data of the gist before the conversion of the containers would bring the sync down. A gist without it is damaged in
      any format.

    What Changes, Capabilities, Impact, `design.md` Goals, decisions 8, 22, 25, 29, 31, 34, 36, 37 and the new 38,
    Risks and Migration Plan; the spec `cloud-sync` — a new requirement "What an older cloud did not hold comes from
    the local data", the requirements "The local-only settings stay local" and "Damaged cloud data stops the
    sync"; the spec `addon-data` — the requirements "A key of the data is added only by a migration" with the scenario "A
    group of old data" and "A restore keeps the parts of the default group the backup did not know"; the group
    of tasks 17. Later (the developer) what the gist takes from the local data moved from the preparation in `syncData` into
    the merge of its subject, and the stubs come back before the merge (the last finding, the group of tasks 18).
- [x] ✅ In `cloud.js` the work with a gist of an older format is scattered over the module: to read
  [syncData](/addon/src/js/sync/cloud/cloud.js#L403) one has to jump around the file (the developer).
  - Three functions are called once each, only from `syncData`:
    [assertCloudKeys](/addon/src/js/sync/cloud/cloud.js#L470),
    [addMissingSettings](/addon/src/js/sync/cloud/cloud.js#L479) and
    [addMissingGroupKeys](/addon/src/js/sync/cloud/cloud.js#L488).
  - The default group is not seen as a subject. Its merge is the last line of
    [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1112)
    ([cloud.js:1132](/addon/src/js/sync/cloud/cloud.js#L1132)), and its local keys lie inside
    `addMissingGroupKeys`.

  The rule (the developer): the sync has one function per subject — the settings, the default group, the groups, the containers —
  and not a single small function for one call. A step of a function with variables of its own is a bare block `{ … }` with a label above
  it. The behavior does not change, except for one case at the end of the finding.

  What to do in [cloud.js](/addon/src/js/sync/cloud/cloud.js):

  1. `syncData`: the preparation of the data of the gist and four functions in a row. The check of completeness is a block in the function itself, and
     it knows the format of the gist.

     ```js
     // syncData — after progressFunc?.(0)
     const stubByIndex = extractGroupStubs(cloudData.groups);
     const resultMigrate = await Migration(cloudData, Constants.DATA_PLACE.CLOUD);

     progressFunc?.(10);

     if (resultMigrate.error) {
         throw log.error('migrate data', new CloudError(resultMigrate.error, {expected: true}));
     }

     // a gist edited by hand stops the sync. A setting may be absent only from a gist of an older format:
     // syncOptions takes it from the local data
     {
         const requiredKeys = resultMigrate.migrated
             ? [...Constants.NON_OPTION_KEYS, 'defaultGroupProps']
             : Constants.CLOUD_DATA_KEYS;
         const missingKeys = getMissingDataKeys(cloudData, requiredKeys);

         if (missingKeys.length) {
             throw log.error('the cloud data lacks keys of its format:', missingKeys, new CloudError('githubInvalidGistContent'));
         }
     }

     insertGroupStubs(cloudData.groups, stubByIndex);

     const changes = {/* as now */, cloud: resultMigrate.migrated};

     await mapContainers(localData, cloudData);
     await syncOptions(localData, cloudData, sourceOfTruth, changes);
     await syncDefaultGroup(localData, cloudData, sourceOfTruth, changes, resultMigrate.migrated);
     await syncGroups(localData, cloudData, sourceOfTruth, syncContext, changes);
     await syncContainers(localData, cloudData);
     // … the calls of progressFunc between them and the end of the function — as now
     ```

  2. `syncOptions`: at the beginning of the loop over the settings. The call of `assignGroupKeys` for the default group leaves
     the function.

     ```js
     // only a gist of an older format lacks a setting: its format did not know it, the local data answers
     if (!Object.hasOwn(cloudData, key)) {
         cloudData[key] = JSON.clone(localData[key]);
         continue;
     }
     // … the comparison of the values, as now
     ```

  3. A new `syncDefaultGroup`, next to `syncOptions`: everything about the default group.

     ```js
     function syncDefaultGroup(localData, cloudData, sourceOfTruth, changes, isCloudMigrated) {
         // a gist of an older format: the keys its format did not know stay local
         if (isCloudMigrated) {
             const cloudGroups = cloudData.groups.filter(group => !isStub(group));

             cloudData.defaultGroupProps = {
                 ...Groups.getMissingDefaultGroupProps(cloudGroups, localData.defaultGroupProps),
                 ...cloudData.defaultGroupProps,
             };
         }

         assignGroupKeys(localData.defaultGroupProps, cloudData.defaultGroupProps, sourceOfTruth, changes);
     }
     ```

  4. [syncGroups](/addon/src/js/sync/cloud/cloud.js#L510): the first block of the function, before `favIconsByUrl`
     ([cloud.js:519](/addon/src/js/sync/cloud/cloud.js#L519)).

     ```js
     // only a gist of an older format lacks a key of a group: the local data answers
     {
         const localGroupById = new Map(localGroups.map(group => [group.id, group]));

         for (const cloudGroup of cloudGroups) {
             if (isStub(cloudGroup)) {
                 continue;
             }

             // there is no such local group — the keys as a new local group has them
             const localGroup = localGroupById.get(cloudGroup.id)
                 ?? Groups.create(cloudGroup.id, cloudGroup.title, localData.defaultGroupProps);

             for (const key of Object.keys(localGroup)) {
                 if (!Object.hasOwn(cloudGroup, key)) {
                     cloudGroup[key] = JSON.clone(localGroup[key]);
                 }
             }
         }
     }
     ```

  5. Gone are `assertCloudKeys`, `addMissingSettings`, `addMissingGroupKeys` and the constant of the module
     `CLOUD_OPTION_KEYS` ([cloud.js:50](/addon/src/js/sync/cloud/cloud.js#L50)): the list of the settings comes back into
     `syncOptions` as a local constant, only it reads the list.

  What must not be lost in this scheme:
  - The flag "the gist is migrated" is given to `syncDefaultGroup` alone. A setting and a key of a group are told by the absence of the key
    itself. For the default group the absence of a key means "was not changed": without the flag a gist of the format of the add-on without groups
    would leave locally a key another device has reset.
  - `syncDefaultGroup` stands before `syncGroups`: it looks at the groups of the gist while their keys are not filled in yet.
  - The block in `syncGroups` stands first: the code below reads keys of the groups of the gist — `uploadToCloud`, `subGroups`,
    `isArchive`.
  - `defaultGroupProps` is checked before [mapContainers](/addon/src/js/sync/cloud/cloud.js#L1183) for a gist of any
    format: without it `mapContainers` fails. Therefore it stands in `requiredKeys` of a migrated gist. The
    local default group itself is not taken whole: its value holds ids of containers
    (`design.md`, decision 38).
  - The stubs come back before the four functions, as it was before group 17: `syncGroups` works with them itself.
    `syncDefaultGroup` and the block in `syncGroups` skip them through
    [isStub](/addon/src/js/sync/cloud/cloud.js#L917).
  - The check "is the key in the cloud" comes back into `syncOptions`, from where the finding above removed it ("The block "the key
    of a setting is not in the cloud" … must not exist"). The developer knows it: then the block put the default into the gist,
    now it puts the local value, and a gist of the format of the add-on without a setting is still stopped by the check
    in `syncData`.

  One case where the behavior changes: a gist of the format of the add-on, from the record of a group of which a key was erased by hand,
  will get it from the local data. Now, when the cloud is trusted, `undefined` is written into the local group
  ([cloud.js:1104](/addon/src/js/sync/cloud/cloud.js#L1104)).

  The order of the work in a new session:
  1. `openspec-update-change`: `design.md` — decision 38 (the sketch of the code and the points about where the sync takes the keys from
     the local data), decision 31 (the check of completeness knows the format of the gist) and decision 8 (the merge of the settings has a branch
     "a gist of an older format does not have the key"); `tasks.md` — a new group 18. The specs do not change: the behavior is the same.
  2. `openspec-apply-change`: the code by the points above. The tests are not edited and stay green: the guards are
     [cloud-sync.test.js](/addon/test/cloud-sync.test.js) and [migration.test.js](/addon/test/migration.test.js).
  3. The docs in the same pass: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7 — the steps of the preparation of the data
     of the gist and that the settings and the keys of the groups are taken in the merge of their subject;
     [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1 — the order "first the settings, then the keys of the groups";
     [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6 — the merge of the settings and a setting a gist of an older
     format does not have.

  Not a part of this edit: [assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1053) itself guesses the default
  group by the absence of `tabs` and keeps separate branches for it. To move them into `syncDefaultGroup` is a separate
  decision of the developer.
  - Decision: taken (the developer), the code by the points of the finding. There is one difference from the sketch: `syncDefaultGroup` is called
    without `await`, there is nothing to wait for in it. The price that was not in the finding: the block in `syncGroups` goes through the records
    of the groups of the gist at every sync, not once per major; over the keys of a record, without the tabs. The tests were not edited: 926
    green before the edit and after. What Changes, Impact, `design.md` decisions 8, 25, 31, 34 and 38, the group of tasks 18;
    the docs `DESIGN-CLOUD-UPLOAD.md` §6 and §7, `DESIGN-DATA.md` §1, §4 and §8, `DESIGN-SETTINGS.md` §6.
- [x] ✅ Three places where the merge puts a local value into the data of the gist do not mark that the gist has changed
  (the developer): a key of the record of a group ([cloud.js:490](/addon/src/js/sync/cloud/cloud.js#L490)), a setting
  ([cloud.js:1104](/addon/src/js/sync/cloud/cloud.js#L1104)) and the keys of the default group
  ([cloud.js:1130](/addon/src/js/sync/cloud/cloud.js#L1130)). Their upload is given only by the flag `changes.cloud`,
  which is raised from the very beginning for a migrated gist
  ([cloud.js:438](/addon/src/js/sync/cloud/cloud.js#L438)). For a gist of the format of the add-on it is not raised:
  - such a gist does not get to a setting and to the keys of the default group: without a setting it is stopped by
    the check of completeness, and the block of the default group stands under the flag "the gist is migrated";
  - a gist from whose record a key was erased by hand does get to a key of the record of a group. The record gets the key in memory,
    and the gist is not uploaded;
  - the probe `sandbox/settings-module/group-key-upload-probe.test.js`, `isSticky` is erased, the cloud is trusted: this sync
    uploads nothing. The key comes back into the gist by the next sync, and only because the comparison of the records through
    `JSON.stringify` ([cloud.js:623](/addon/src/js/sync/cloud/cloud.js#L623)) sees another order of keys;
  - the same probe, the last key of the record, `subGroups`, is erased: three syncs in a row whatever is trusted, there are no uploads,
    the key is not in the gist. Before the group of tasks 18 trusting the local data by hand uploaded such a gist.

  Mark `changes.cloud` next to every write of a local value into the data of the gist.
  - Decision: taken (the developer): the mark stands in all three places. For a setting and for the default group it does not change
    the outcome, but the rule "who writes into the data of the gist marks it" is seen on the spot and knows no
    exceptions. Tests without a scenario in `cloud-sync.test.js`, the group "The inside of the sync". `design.md`
    decision 38, task 18.3, `DESIGN-CLOUD-UPLOAD.md` §7.
- [x] ✅ Copies in `cloud.js` are made in two ways: the first gist and `Groups.getMissingDefaultGroupProps` take
  `structuredClone`, six other places — `JSON.clone` from [json.js](/addon/src/js/json.js), a round trip through text with
  a function guarding against cycles for every value (the developer: the module needs `JSON` for comparison by text, and only that).
  The six places:
  - a local value for the data of the gist: a key of the record of a group
    ([cloud.js:490](/addon/src/js/sync/cloud/cloud.js#L490)) and a setting
    ([cloud.js:1105](/addon/src/js/sync/cloud/cloud.js#L1105));
  - all the data of the gist at the end of `syncData` ([cloud.js:457](/addon/src/js/sync/cloud/cloud.js#L457));
  - a record of the gist from a local group ([cloud.js:572](/addon/src/js/sync/cloud/cloud.js#L572));
  - a new local group from a record of the gist ([cloud.js:654](/addon/src/js/sync/cloud/cloud.js#L654));
  - the merged sub-groups ([cloud.js:1030](/addon/src/js/sync/cloud/cloud.js#L1030)).

  What the check showed:
  - for the first two places the probe `sandbox/settings-module/clone-probe.test.js` compared both ways on 72
    values — every setting of the cloud and every key of a group: there are no differences;
  - in the other four a temporary gauge computed both clones and compared them key by key, with the order of keys, on
    the whole set of tests and on the probe `sandbox/settings-module/clone-sites-probe.test.js`: 244 calls,
    `structuredClone` did not throw once;
  - one thing differed: in a record of the gist from a local group, the copy of a live tab. A tab has the key `isArticle`
    with the value `undefined`, the round trip through text throws it out. These tabs are replaced by the next lines, it does not
    affect the result;
  - all the tabs of the group are copied there too, and the copy is thrown away at once.

  Replace all six with `structuredClone`, and copy the record of the gist from a local group without the tabs.
  - Decision: taken (the developer): all six places are on `structuredClone`. The copy without the tabs is not taken: the record
    of the gist from a local group is copied whole, `structuredClone(localGroup)`. There is no `JSON.clone` in `cloud.js`
    any more. No tests were written: the result is the same, 929 green. `design.md` decision 38, tasks 18.4 and 18.5.
- [x] ✅ The side of the add-on on which a sync and a restore run was called by the artifacts, the docs, the specs, the tests and the new code
  `устройство`, `device`: `deviceGroup`, "the default group of the device", "the value of the device". In
  the code of the sync it is `local` everywhere: `localData`, `localGroup`, `TRUST_LOCAL` (the developer). The word `device` meanwhile
  is taken by another meaning — one of several devices of the user: "another device", "each device".
  - Decision: taken (the developer):
    - the local side is called `local` everywhere: the local data, a local group, the local default
      group, a local value, locally. In the sync and in a restore of a backup;
    - `device`, `устройство` stays where one of several devices is meant: another device, every
      device, a device on the previous major;
    - the settings that do not go into the cloud are `local-only settings`, after the pattern of
      `localOnlyGroupIds`; the constant `LOCAL_ONLY_OPTION_KEYS` instead of `DEVICE_OPTION_KEYS`. The name `local settings`
      is not taken: "the local `colorScheme`" in the specs already means the local value of an ordinary setting;
    - the names of the requirements and the scenarios of the specs, the tests with their names: "The local-only settings stay local", "A cloud
      with a local-only setting", "What an older cloud did not hold comes from the local data", "A group of an
      older cloud the local data does not have";
    - the rule is written into `DESIGN-CLOUD-UPLOAD.md` §1, the row "Local" of the table of terms.

    The behavior does not change. What Changes, Capabilities, `design.md` and `tasks.md` as a whole, the specs `addon-data` and
    `cloud-sync`, the group of tasks 19; the code [cloud.js](/addon/src/js/sync/cloud/cloud.js) and
    [constants.js](/addon/src/js/constants.js); the tests `cloud-sync.test.js`, `migration.test.js`,
    `addon-data.test.js`, `migration-entries-prop.js`, `addon/test/README.md`; the docs `DESIGN-CLOUD-UPLOAD.md`,
    `DESIGN-DATA.md`, `DESIGN-SETTINGS.md`.
- [x] ✅ A test needs an add-on with another manifest, and the stub reads the manifest only from the disk (the developer). The version in
  the tests is always the version of the file, `6.0`: the training migration entries are therefore named "4", "5" and "6", and the real entry "6"
  does not get into whole flows next to the entries of the next majors (decision 22 of `design.md`). Another manifest meant
  another folder in `browser-stub/fixtures/` and a test file of its own: there is one stub per process.
  - Decision: taken (the developer): the option `manifest` of `launch` — the keys of `manifest.json` that differ from
    the file; a key of the top level is replaced whole, `null` removes a key; `fetch('/manifest.json')` gives the same
    manifest. Together with it the tests of the folders `host-addon` and `all-urls-addon` move into `browser-stub.test.js`, the folders
    are deleted. The two folders of the check of the locales, `no-default-locale-addon` and `no-locales-folder-addon`, are replaced by the option
    too: it is checked that the option gives word for word the same refusals of `launch`. Only the stub is done: the code of the add-on and the tests in `addon/test/` do not change, tests on the real entry
    "6" are a separate decision. What Changes, Capabilities, Impact, `design.md` decision 39, the spec `test-browser`,
    the requirement "A launch changes keys of the manifest", the group of tasks 20.
- [x] ✅ A phrase in [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md), the section "who reads and who is subscribed", is outdated:
  "the order of the keys in the event of the storage is not measured". Now it is measured (`BEHAVIOR-STORAGE.md` §14): the keys go in the order
  of the written object. The handlers of the menus still look at the menu and not at the order.

  Correct the phrase: refer to the fact §14 and keep the rule "a handler looks at the state, not at the order".
  - Decision: taken (the developer): the phrase refers to the fact §14 and says that the order of the keys is set by the one who writes.
