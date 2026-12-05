# Tasks

Common to the groups:

- The work goes one group at a time: the assistant carries out the tasks of one group and stops, the next group
  is begun after the word of the developer. This is stronger than the instruction of `operations.apply.guidance` in
  [config.yaml](/openspec/config.yaml) to go through the groups without stopping.
- The tests of a task do not pass because they stand on the code of the next task or group — this is neither a reason to stop
  in the middle of a group nor a reason to edit the test: the assistant brings the group to its end and stops, as usual.
  Such a task is not ticked, and a line under the task says which tests are red and what they wait for:
  so the next assistant sees why the task is open.
- The tests are decision 22 of `design.md`. "Tests" in a task name the scenarios of the specs, a test is named by the name of its scenario.
- In a task with tests the tests are written first, then the code:
  1. The tests of the task are written by the scenarios of the specs and by the text of the task. The code of the task does not exist yet.
  2. The tests are run before the code. A test of a new behavior fails, and it fails because that does not exist yet: there is no
     module, export, event. A test of a behavior the task does not change is green.
  3. A test of a new behavior that is green before the code does not check what the task changes: it is dealt with before the code.
  4. The code of the task is written, until the tests are green. A test is edited after that only if the test itself was wrong, and not
     to fit it to the code.
- `npm run test` is green by the end of every task with tests.
- Groups 7–11 remove the mixing in of the defaults (decisions 25–33 of `design.md`). They also edit what
  tasks 2.1, 2.2, 5.5 and 6.3 delivered: the comparison of the first write with the default, the defaults in the mirror, the markup
  of the locked options page and the branch of the sync "there is no key of a setting". The test of a scenario that is no longer in
  the spec is deleted together with the code of its task.
- Group 17 edits what tasks 10.3, 15.2 and 16.1 delivered (decision 38 of `design.md`): the entry "6" stops
  adding keys to the cloud, the block of the local-only settings leaves `syncData`, the default group looks at the first
  group. The lines of "The user's check" of groups 10, 15 and 16 that say otherwise are replaced by "The user's
  check" of group 17. The order inside group 17 is set by the developer: the tests, their check by an agent, the edit
  of the tests, a run before the code, the code.
- Group 18 edits what task 17.4 delivered (decision 38 of `design.md`): the check of completeness of the gist and what a gist of an
  older format takes from the local data move from three functions of one call into `syncData` and into the merge of their
  subject. The behavior is the same: the tests are not edited, there are no new ones, the lines of "The user's check" of group 17 stay
  true.
- A round of `test-addon` is checked by an agent before the developer runs it, reading only (the developer): the assistant
  rechecks the findings by the code and edits itself. The edits of the artifacts and the code of a group are checked in the same way.

## 1. `shared-state.js`, `createEmitter`, `broadcast.js`

- [x] 1.1 A new [shared-state.js](/addon/src/js/shared-state.js): `export default function sharedState(key, create)`
  on `(self[Symbol.for('__ext_shared_state__')] ??= new Map).getOrInsertComputed(key, () => create())`,
  the header of the module — what it is and why a promise (decision 3 of `design.md`). Move to it
  [queue-core.js:15](/addon/src/js/queue-core.js#L15), [operations.js:9](/addon/src/js/operations.js#L9) and
  [containers.js:22](/addon/src/js/containers.js#L22): `const shared = await sharedState('containers', load)`,
  where `load` builds the former object. In the same place [normalizeContainersInGroups](/addon/src/js/groups.js#L1129):
  `Containers.get(id)?.cookieStoreId ?? Containers.DEFAULT.cookieStoreId` instead of
  `Containers.get(id).cookieStoreId` ([groups.js:1139](/addon/src/js/groups.js#L1139)) — for a removed
  container `get` gives `null`, and the handler of `Containers.onChanged`, which after the cure of No. 51
  will begin to be called, would fail. [addon/test/README.md](/addon/test/README.md): the test files of the modules and
  the rule of the name of a test (decision 22). A new [shared-state.test.js](/addon/test/shared-state.test.js):
  - two calls with one key, `create` gives a promise: `create` is called once and without arguments, both
    calls wait for one object;
  - in the background `new (await import('/js/queue.js')).default('Groups')` throws `queue "Groups" already exists`:
    the state of `queue-core.js` is one for all the instances, as before;
  - the background imports `/js/containers.js` and `/js/containers.js?add-listeners` at the same time, a container
    is removed: the handler of `Containers.onChanged` set through the first instance is called.

  Check: `node --check`; the tests above; the test "the whole background.js loads" in
  [stub-coverage.test.js](/addon/test/stub-coverage.test.js) is green.
- [x] 1.2 Add to [channel-utils.js](/addon/src/js/channel-utils.js) `createEmitter()` → `{on, off, dispatch}`
  on `addActionHandler`/`removeHandlers`/`dispatchActionHandlers`; `on` returns the function that unsubscribes, as
  [broadcast.js:55](/addon/src/js/broadcast.js#L55) does; `createEmitter({logger = console, prefs = [], actions = null} = {})`:
  `logger` — where the error of a handler goes, without it this is `console`; `prefs` — the list of the keys
  of the preferences of a subscription the module accepts, `actions` — the list of the names of the events
  of the module, without it any name is accepted; `on(actions, func, prefs = {})` throws when `func` is not a function, on a key
  of `prefs` not from the list and, if the list of names is given, on a name of an event not from it, otherwise it puts `prefs` into the record
  of the handler; `dispatch(message, accepts = () => true)` calls a handler only if `accepts(handler)`,
  gives every called one `structuredClone(message)` and calls each in a `try` of its own: it writes the error into
  `logger.error` with the name of the event, without the message, and goes to the next one (decision 10). Move
  [broadcast.js](/addon/src/js/broadcast.js) to it without a change of its API; it gives no logger and writes to the console, as
  today: it must not import `logger.js`, that one itself imports `broadcast.js`. A new
  [events.test.js](/addon/test/events.test.js): the scenarios "Two handlers in the context that raised the event",
  "A channel handler throws" and tests without a scenario:
  - `Groups.on('updated', f, {skipEqual: true})` — an error;
  - `createEmitter({actions: ['changed']})`: `on('changed', f)` subscribes, `on('change', f)` and `on('*', f)`
    throw.

  Check: `node --check`; the tests above.
- [x] 1.3 Extend [DESIGN-MESSAGES.md](/docs/DESIGN-MESSAGES.md) §6: the channels of the add-on — `broadcast.js` and
  `createEmitter`, the shape of a message `{action, ...fields}`, the rules of a name (a dot narrows the subject,
  a colon — another set of data, the kind of a change of a storage key — `added.`/`changed.`/`removed.`),
  the exception for objects in `changed.<key>`, `prefs` of a subscription (the meaning of the keys is decided by the module that hands out),
  the list of the names of the events of a module (who has it, a subscription to another name throws),
  a copy for every called handler, the list of the channels and their events from
  Context of `design.md`. [DESIGN-QUEUES.md](/docs/DESIGN-QUEUES.md) §5:
  the guard on `shared-state.js`, the module itself is described in `DESIGN-MODULES.md`. Check: not a single name
  of a local variable and no line number in the text.
- [x] 1.4 `Groups.on('updated')` → `{groupId, changeInfo}` (decision 16 of `design.md`): `sendUpdated(groupId,
  changeInfo)` in [groups.js:284](/addon/src/js/groups.js#L284) and its calls
  [groups.js:821](/addon/src/js/groups.js#L821), [groups.js:1082](/addon/src/js/groups.js#L1082),
  [groups.js:1151](/addon/src/js/groups.js#L1151); [tab-groups.mixin.js:168](/addon/src/js/mixins/tab-groups.mixin.js#L168)
  finds the group by `groupId` and does `Object.assign(group, changeInfo)`; [external.js:98](/addon/src/js/external.js#L98),
  when `changeInfo` has a key from `EXTERNAL_GROUP_UPDATE_KEYS`, reads the group through `Groups.load(groupId)` and
  sends it to the plugins. A receiver that did not find the group skips the event: the mixin changes nothing
  (it closes the item about `tab-groups.mixin.js` in entry 16 of `BUGS.md`, the item is removed after the confirmation
  of the developer), `external.js` sends nothing. [normalizeContainersInGroups](/addon/src/js/groups.js#L1129) stops sending
  `updated` ([groups.js:1151](/addon/src/js/groups.js#L1151)) and returns the changed groups; the handler of
  `Containers.onChanged` ([groups.js:305](/addon/src/js/groups.js#L305)) after `save` sends for each
  `updated` with three keys of the containers, `init` ([background.js:1639](/addon/src/background.js#L1639))
  looks whether there are changed ones, the undo of a removal of a group ([groups.js:752](/addon/src/js/groups.js#L752)) after
  `save` sends `updated` for the changed groups in the same way; the check of `mainStorage.inited` inside the function goes away. The tests in
  [events.test.js](/addon/test/events.test.js): "A plugin is told of a group update", "The group is gone by
  the time it is read" (the test sends `updated` with the id of a group that is not in the storage), "A handler reads the
  group it is told about", "The containers of groups are put in order". Check: the tests above; `grep sendUpdated` — there is no
  call inside `normalizeContainersInGroups`.
- [x] 1.5 A new [version-utils.js](/addon/src/js/version-utils.js) without imports (decision 19 of `design.md`):
  `compareNumericVersions` moves from [utils.js:553](/addon/src/js/utils.js#L553),
  `isDataVersionNewer` — from [migration.js:63](/addon/src/js/migration.js#L63), new is
  `isDataVersionCurrent`. The version of the add-on is `browser.runtime.getManifest().version`. The calls are converted:
  [migration.js](/addon/src/js/migration.js#L50) (three places), [host.js:85](/addon/src/js/host.js#L85),
  [background.js:1607](/addon/src/background.js#L1607), [sync-storage.js:4](/addon/src/js/sync/sync-storage.js#L4).
  The header of `migration.js` names `version-utils.js`. A new
  [version-utils.test.js](/addon/test/version-utils.test.js): `isDataVersionCurrent` with the manifest `6.x` is
  `true` for `6.0`, `false` for `7.0`, `5.6`, `abc` and `undefined`. Check: the test above;
  `grep compareNumericVersions|isDataVersionNewer` — the definitions are only in `version-utils.js`, they are not in `utils.js` and
  `migration.js`.
- [x] 1.6 The events of the channel `cloud` are the stages of the sync (decision 21 of `design.md`): `sync-start` → `start.sync`,
  `sync-progress` → `progress.sync`, `sync-end` → `success.sync`, `sync-error` → `fail.sync`,
  `sync-finish` → `finish.sync`, `sync-ui-request` → `request.sync.ui`, `sync-ui-response` →
  `response.sync.ui`. The senders — [cloud.js:76](/addon/src/js/sync/cloud/cloud.js#L76) and on to
  [cloud.js:1246](/addon/src/js/sync/cloud/cloud.js#L1246); the receivers —
  [background.js:1540](/addon/src/background.js#L1540), [sync-cloud.mixin.js:27](/addon/src/js/mixins/sync-cloud.mixin.js#L27),
  [Popup.vue:225](/addon/src/popup/Popup.vue#L225), [Options.vue:235](/addon/src/options/Options.vue#L235),
  [tab-groups.mixin.js:190](/addon/src/js/mixins/tab-groups.mixin.js#L190). The Vue event `sync-finish`
  ([sync-cloud.mixin.js:59](/addon/src/js/mixins/sync-cloud.mixin.js#L59), [github-gist.vue:107](/addon/src/options/github-gist.vue#L107))
  → `finish.sync`, only through `this.$on`. [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7 —
  the new names; in the § of `DESIGN-MESSAGES.md` from task 1.3 the channel `cloud` — with the new names. The tests in
  [events.test.js](/addon/test/events.test.js): "A successful sync", "A failed sync"; they look only at
  the names and the order of the events of the sync. The gist for them is the new
  [github-gist-prop.js](/addon/test/github-gist-prop.js) (decision 22): `profile.network` on
  `https://api.github.com/` with one gist in the memory of the test, it answers to the list of gists, to a gist, its commits,
  a creation and an edit; a failed sync is a wrong token in the storage. In
  [addon/test/README.md](/addon/test/README.md) — what this file is and who uses it. Check: the tests
  above; `grep "sync-(start|progress|end|error|finish|ui-request|ui-response)"` over `addon/src` and `docs` is empty
  (except for the id `sync-error-icon` in `Popup.vue`).
- [x] 1.7 A new [docs/DESIGN-MODULES.md](/docs/DESIGN-MODULES.md) — a module in a context, three sections
  (decision 14 of `design.md`):
  - a context and the instances of a module: the background and every page have their own, an import with another query is one more
    instance in the same context;
  - the shared state of the instances: `shared-state.js`, why a promise, who stands on it (decision 3);
  - a call of a module written as data: [module-runner.js](/addon/src/js/module-runner.js) and the map
    [module-runner-map.js](/addon/src/js/module-runner-map.js) — what a description of a call is, why it is data, where
    it is kept and when it is executed ([menus.js:44](/addon/src/js/menus.js#L44),
    [notification.js:54](/addon/src/js/notification.js#L54)), who gives the names of the modules, how it differs from
    a call of a module by name through a message to the background. The code of `module-runner.js` does not change.

  Check: every phrase about `module-runner.js` is compared with its code and its calls; not a single name of a local
  variable and no line number in the text.

- The user's check:
  - `npm run test` — all the tests are green;
  - the add-on loads without errors, the popup opens and switches groups;
  - remove a container that stands as `newTabContainer` of a group — the log has the line
    `Containers.onChanged listener` ([groups.js:310](/addon/src/js/groups.js#L310)), the container of the group
    is reset;
  - rename a group in the popup — the manager and the options page showed the new name (the scenario "A group
    renamed (manual)");
  - change the icon of a group with a plugin from the list installed — the log has
    `SEND-EXTERNAL-MESSAGE#group-updated`;
  - move a tab between groups — the tab counters in the popup are right;
  - a manual sync from the options page — the progress is on the button of the add-on and in the block of the page, at the end the button
    is green, the data of the page is updated;
  - a sync with a wrong token from the options page — the page showed the error, there is no notification (the scenario
    "A page that shows the sync answers the background (manual)");
  - the same sync from the popup with the options page closed — the popup has the error icon.

## 2. `Storage.on` and `settings.js`

- [x] 2.1 In [storage.js](/addon/src/js/storage.js): the import
  `listeners.js?storage.local.onChanged={"keepAllPending":true,"sharedArgs":true}`; the handler for
  every key of the event by the kind of the change (decision 1 of `design.md`) calls `dispatch({action: 'added.<key>', key, newValue})`,
  `dispatch({action: 'removed.<key>', key, oldValue})` or `dispatch({action: 'changed.<key>', key, oldValue, newValue})`
  (a scalar — only when it differs, an object — always), after all the keys — `dispatch({action: 'changed', changes})`
  and `dispatch({action: 'changed:keys', keys})` for the keys that got an event; the export `on`, `off` from
  `createEmitter({logger, prefs: ['skipEqual']})` with the logger `Storage`; `export function unsubscribe()` removes the subscription to the event
  of the browser through `unsubscribe` of `listeners.js`, a repeated call does nothing (decision 1). `skipEqual` of a subscription (decision 1): the comparison of a key is computed inside the handling
  of one event, at the first need and once per key, with the default from `DEFAULT_OPTIONS` for `added` and
  `removed`; for a subscriber with `skipEqual` the batch events carry only the changed keys and do not come if there are
  none. In the § of `DESIGN-MESSAGES.md` from task 1.3 —
  `skipEqual` of `Storage.on`, the exception for objects is worded through it. The table "when an event comes,
  with `skipEqual` and without" is not repeated by the doc and the header of `storage.js`: they name the spec `storage`, the scenario
  "Every event without skipEqual and with it" (decisions 1 and 14). The tests:
  - a new [storage.test.js](/addon/test/storage.test.js) — all the scenarios of the spec `storage`; the scenario with a table
    — a test per row of the table;
  - [events.test.js](/addon/test/events.test.js): "Two handlers of a storage key", "One write, three names",
    "A storage subscription with a mistyped pref", "A handler that is not a function".

  Check: `node --check`; the tests above.
- [x] 2.2 A new [settings.js](/addon/src/js/settings.js) by decisions 2–5, 11, 18 and 19 of `design.md`: `KEYS`,
  the mirror, the emitter and `pending` are variables of the module: there is one instance in a context, an import without a
  query (decision 4); `save` before a write reads `version` from the storage, the module keeps no copy of the version
  of its own, and on `!isDataVersionCurrent(version)` it writes `warn`, writes nothing and
  answers `false`, and having written answers `true` (decision 19),
  the subscriptions `Storage.on` stand in the body of the module above the first `await`, `get(key)` with a freeze, `copy(key)` is
  an unfrozen deep copy, both throw on a key that is not among the settings; `save(changes)`
  (not an object — throw, an unknown key — throw, its own copy of what was passed through `structuredClone`, a write of all
  the passed keys without a comparison with the mirror, the mirror right after `Storage.set`), `Storage.on(KEYS.flatMap(key => ['added.' + key, 'changed.' + key]), onKeyChanged, {skipEqual: true})`
  without a comparison of its own, the old value by the kind of the event (`added` — `DEFAULT_OPTIONS[key]`, `changed` —
  `oldValue`), and `Storage.on('changed:keys', onKeysChanged)` without `skipEqual`, which with a non-empty
  `pending` gives out what was gathered: `changed.<key>` for every key, then `changed` `{changes}` and `changed:keys` `{keys}` (`onKeyChanged` itself does not call the subscribers); `removed.<key>` is not listened to; `on`/`off` — the emitter of the module,
  with the logger `Settings` and with the list of the names of the events `changed`, `changed:keys` and
  `changed.<key>` by `KEYS`: a subscription to another name throws (decision 10). The logger `Settings` writes only the names of the keys, without the values. The tests:
  - a new [settings.test.js](/addon/test/settings.test.js) — the scenarios of the requirements of the spec `settings`: "Settings
    are readable at once after the module loads", "An unfrozen copy is available", "Saving writes every
    passed key", "Wrong arguments are refused", "Saving touches only data in the add-on's format", "A write past the module is a change too", "Only a real difference is a change",
    "Subscribers are told by key and as a batch"; the scenario with the table "Every event of a setting" — a test per
    row of the table;
  - in the same place without a scenario: `save` in the background reaches a page by one event `changed` and by a new value of
    `get`; a write that came during the read at the load of the module is not lost; the log records of `Settings`
    have no values; an edit of the object passed to `save` does not change `Settings.get` after the call; a handler of
    `changed.<key>` reads another key of the same write and gets the new value, in the writing context and in
    another one;
  - [events.test.js](/addon/test/events.test.js): "A handler of a frozen value", "The same names in the
    settings module", "A settings subscription with skipEqual", "A settings subscription with an unknown
    event name", "A settings handler throws".

  Check: `node --check`; the tests above.
- [x] 2.3 A new [docs/DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md): the model of the settings and `Storage.on`
  (decisions 1, 2, 4–6, 9–11 of `design.md`) with links to `BEHAVIOR-STORAGE.md` §1–§6. The doc does not repeat the tables
  of the events (decision 14): it names the specs `storage` and `settings` and says in words what to choose —
  `Settings.on` for the settings, `Storage.on` for the keys that are not settings. Check: the doc has no names of
  local variables and no line numbers, every phrase about the browser stands on a `§`, there are no tables of events in the doc.
- [x] 2.4 The anonymizing (decision 17 of `design.md`): `autoBackupFilePath` and `temporaryContainerTitle` in
  `USER_DATA_KEYS` ([stg-debug.js:57](/addon/src/help/stg-debug.js#L57)); both kinds of data in
  [DESIGN-LOGGER.md](/docs/DESIGN-LOGGER.md) §5; both keys in the list of keys of §8. Check: `node --check`; `rg "autoBackupFilePath|temporaryContainerTitle"` over
  [stg-debug.js](/addon/src/help/stg-debug.js) and [DESIGN-LOGGER.md](/docs/DESIGN-LOGGER.md) finds both
  keys in each.

- The user's check:
  - `npm run test` — all the tests are green;
  - the add-on loads without errors, the options page opens and saves a switch;
  - the debug file from an ordinary, not a temporary installation — in the section of the storage and in the log records the values of
    `autoBackupFilePath` and `temporaryContainerTitle` are replaced by a word.

## 3. The readers and the reactions in the modules

- [x] 3.1 [tabs.js](/addon/src/js/tabs.js): remove `settings` ([tabs.js:36](/addon/src/js/tabs.js#L36)) and
  [onStorageChanged](/addon/src/js/tabs.js#L564) with its subscription; `updateThumbnail` and `sendMessage` read
  `Settings.get`; `Cache.setUseThumbnails` at the load from `Settings.get` and on
  `Settings.on('changed.showTabsWithThumbnailsInManageGroups')`. The same in
  [windows.js](/addon/src/js/windows.js#L27) and [sub-groups.js](/addon/src/js/sub-groups.js#L22): the mirrors and
  `onStorageChanged` go away, the read is `Settings.get` at the place of use. Check: `node --check`;
  `rg onStorageChanged` over the three files is empty; `npm run test`.
- [x] 3.2 [groups.js](/addon/src/js/groups.js): `getDefaults` is synchronous on `Settings.copy('defaultGroupProps')`
  (its result is edited by [removeRefs](/addon/src/js/groups.js#L642)); in
  [Groups.remove](/addon/src/js/groups.js#L573) its call moves from the beginning of the turn
  ([groups.js:603](/addon/src/js/groups.js#L603)) to right before the loop over `removedGroups`
  ([groups.js:620](/addon/src/js/groups.js#L620)), after the tabs are closed (decision 6);
  `await` is removed from its calls (`groups.js`, [Popup.vue:291](/addon/src/popup/Popup.vue#L291),
  [Manage.vue:167](/addon/src/manage/Manage.vue#L167), [edit-group.vue:146](/addon/src/components/edit-group.vue#L146),
  [edit-group.vue:305](/addon/src/components/edit-group.vue#L305), [default-group.mixin.js:12](/addon/src/js/mixins/default-group.mixin.js#L12));
  `saveDefault` writes through `Settings.save({defaultGroupProps})`;
  `alwaysAskNewGroupName` and `showNotificationAfterGroupDelete` through `Settings.get`.
  [bookmarks.js:86](/addon/src/js/bookmarks.js#L86), [file.js:158](/addon/src/js/file.js#L158),
  [cloud.js:143](/addon/src/js/sync/cloud/cloud.js#L143) — `Settings.get`. The tests in
  [settings.test.js](/addon/test/settings.test.js): "Asking a name for a new group"; without a scenario: the default
  group has "move to the group" G chosen, G is removed — the removal passed without an error, the choice of the
  default group is cleared. Check: `node --check`; the tests above.
- [x] 3.3 [containers.js](/addon/src/js/containers.js): `TEMPORARY.name` at the load from `Settings.get`
  instead of `Storage.get` ([containers.js:32](/addon/src/js/containers.js#L32)); the instance `?add-listeners`
  is subscribed to `Settings.on('changed.temporaryContainerTitle')` → `updateTemporaryContainerTitle` with the new and
  the old title of the event, the other instances set `TEMPORARY.name` on the same event; the function searches for
  the temporary containers by the old title, not by `TEMPORARY.name`
  ([containers.js:363](/addon/src/js/containers.js#L363)), without it — by the current name, as
  `restoreBackup` calls it ([background.js:1306](/addon/src/background.js#L1306)) (decision 7); the field `temporaryContainerTitle`
  leaves the broadcast `updated` ([containers.js:49](/addon/src/js/containers.js#L49),
  [containers.js:381](/addon/src/js/containers.js#L381)), and the broadcast sends `{action: 'updated', containers}`
  without the wrapper `data` — the sender [containers.js:65](/addon/src/js/containers.js#L65) and the receiver
  [containers.js:49](/addon/src/js/containers.js#L49); the call from `saveOptions`
  ([background.js:1151](/addon/src/background.js#L1151)) is removed. `removeEvents`
  ([background.js:388](/addon/src/background.js#L388)) does not remove the subscription to `changed.temporaryContainerTitle`:
  it is silenced by `Storage.unsubscribe()` at its end (decision 1). A test in [settings.test.js](/addon/test/settings.test.js): "The temporary
  container title". It loads the whole background, with both instances of `containers.js`, and before the change of the title creates
  a temporary container: otherwise the test does not check the order of the handlers. Check: `node --check`; the test above.
- [x] 3.4 [menus-tab.js](/addon/src/js/menus-tab.js), [menus-link.js](/addon/src/js/menus-link.js),
  [menus-bookmark.js](/addon/src/js/menus-bookmark.js): `loadSettings` → `Settings.get` of their keys,
  `onStorageChanged` → handlers of `Settings.on('changed.<key>')` in `addListeners`/`removeListeners`, the same
  logic by the state of the menu; `listeners.js?storage.local.onChanged` leaves their imports. The handler of
  `showArchivedGroups` in `menus-tab.js` and `menus-link.js` looks whether the menu of its context exists (`Menus.has`), and
  not at the setting: the order of the handlers of two keys of one write means nothing (decision 7 of `design.md`).
  The tests in [settings.test.js](/addon/test/settings.test.js): "Context menus", "Archived groups in the menus";
  without a scenario: one write turns the context menus on and hides the archived groups — in both orders of the keys
  of the write there are no errors, the items of an archived group are hidden. Check: `node --check`; the tests above.
- [x] 3.5 In `DESIGN-SETTINGS.md` the section "who reads and who is subscribed" by the results of the group. Check:
  every module from 3.1–3.4 is named with what it reads or what it is subscribed to.
- [x] 3.6 [menus-main.js](/addon/src/js/menus-main.js): a subscription to
  `Settings.on('changed.temporaryContainerTitle')` in [addListeners](/addon/src/js/menus-main.js#L59), the removal in
  [removeListeners](/addon/src/js/menus-main.js#L65); the handler calls
  [groupsUpdated](/addon/src/js/menus-main.js#L111): the menus of the contexts are rebuilt, and the item "open in
  a temporary container" gets the new title (decision 7 of `design.md`). In `DESIGN-SETTINGS.md`, the section "who
  reads and who is subscribed", — `menus-main.js`. A test: "The temporary container title" in
  [settings.test.js](/addon/test/settings.test.js) checks the title of the item in the menu of a tab, a link and a bookmark
  before the change of the setting and after. Check: `node --check`; the test above.

- The user's check:
  - `npm run test` — all the tests are green;
  - turn the thumbnails on — the manager shows them for the tabs that loaded after that (the scenario "Thumbnails
    (manual)");
  - turn on "Create a new group when opening a new window" — a new window gets a group;
  - toggle the cloning of sub-groups — a partial move of the tabs of a sub-group to another group behaves
    by the setting;
  - remove a group with the notification turned on — there is a notification;
  - the export of groups to bookmarks goes into the chosen folder, "Open backup folder" on the options page
    opens it;
  - change the title of the temporary container on the options page — the open popup shows the new
    title in the menu of containers without a reload (the scenario "The temporary container title in an open popup
    (manual)");
  - after the same change of the title open the context menu of a tab and the submenu of the add-on in it — the item of the temporary
    container is named anew;
  - untick and tick again "Show context menu on links" — the item disappears and appears.

## 4. The background

- [x] 4.1 [background.js](/addon/src/background.js): all the reads of `options.*` → `Settings.get`
  ([background.js:301](/addon/src/background.js#L301), [309](/addon/src/background.js#L309),
  [326](/addon/src/background.js#L326), [861](/addon/src/background.js#L861), [1064](/addon/src/background.js#L1064),
  [1165](/addon/src/background.js#L1165), [1175](/addon/src/background.js#L1175)); the read in `init`
  ([background.js:1636](/addon/src/background.js#L1636)) takes `data.browserSettings` (decision 9);
  the reactions in `addEvents`/`removeEvents`: `changed.hotkeys` → `update-hotkeys` to the tabs,
  `changed.autoBackupEnable|autoBackupIntervalKey|autoBackupIntervalValue` → `resetLocalBackupAlarm`,
  `changed.syncEnable|syncIntervalKey|syncIntervalValue` → `resetSyncAlarm`,
  `changed.browserSettings` → `BrowserSettings.set(newValue)` with the permission (decision 7); `removeEvents`
  ([background.js:388](/addon/src/background.js#L388)) at its end calls `Storage.unsubscribe()` (decision 1); `saveOptions` becomes
  `await Settings.save(changes)` plus the port `options-updated` with the keys (the pages are still on it), the check of
  `inited` and the reactions leave it. [Groups.on('saved')](/addon/src/background.js#L356) →
  `Groups.on('updated.needBlockBeforeRequest', ({needBlockBeforeRequest}) => …)`, the handler is the same,
  the subscription is set in `addEvents` and removed in `removeEvents`, and not in the body of the module (decision 15);
  `send('saved', …)` in [groups.js:390](/addon/src/js/groups.js#L390) sends the new name with the same field;
  [DESIGN-EVENTS.md](/docs/DESIGN-EVENTS.md) §5 is edited in this same task. `createBackup` ([background.js:1229](/addon/src/background.js#L1229))
  gathers the data from `Settings.copy()` instead of `Storage.get()`. The tests in
  [settings.test.js](/addon/test/settings.test.js): "The backup interval", "The sync schedule", "Browser
  settings from the cloud", "A backup carries the current settings"; "Browser settings from the cloud"
  runs a sync on a gist from [github-gist-prop.js](/addon/test/github-gist-prop.js) and looks only at
  the browser setting. Check: `node --check`; the tests above.
- [x] 4.2 `init`: `Utils.assignKeys(options, …)` ([background.js:1631](/addon/src/background.js#L1631)) and
  the object `options` ([background.js:61](/addon/src/background.js#L61)) go away; the write of the whole `data`
  ([background.js:1656](/addon/src/background.js#L1656)) splits into `Storage.set({groups})` on
  a normalization of the containers and `Settings.save({autoBackupLocation})` on the loss of the host.
  `restoreBackup`: `Cache.setUseThumbnails` straight from the data of the backup or the default
  ([background.js:1309](/addon/src/background.js#L1309)), `defaultGroupProps` from `Settings.get`
  ([background.js:1351](/addon/src/background.js#L1351)), `hotkeys` from `Settings.get` instead of `Storage.get`
  ([background.js:1328](/addon/src/background.js#L1328)). Remove `Storage.isChangedKey`
  ([storage-utils.js:51](/addon/src/js/storage-utils.js#L51)) and correct "Conclusions for the add-on" in
  [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md): about the module of the settings instead of `isChangedKey`. Remove the name
  `Storage.isChangedKey` from the description of the test [round-25.js](/test-addon/tests/round-25.js) and from
  [test-addon/README.md](/test-addon/README.md). A test in
  [settings.test.js](/addon/test/settings.test.js): "Restoring a backup after the default group was edited".
  Check: `node --check`; the test above.
- [x] 4.3 `DESIGN-SETTINGS.md`: the reactions of the background, why `save` does not wait for the start of the background, what the
  check of the format of the data replaces it with, and that `save` answers whether it wrote (decisions 9 and 19).
  Check: `grep isChangedKey` over `addon/src`, `docs` and `test-addon` is empty.

- The user's check:
  - `npm run test` — all the tests are green;
  - a restart of the add-on without errors;
  - change a hotkey — in an open tab of a site that is not unloaded from memory the new combination works (the scenario
    "Hotkeys (manual)");
  - "Open the manager in a tab" — the manager opens by the setting;
  - add a catch rule to a group — the log has `addListenerOnBeforeRequest`, remove it —
    `removeListenerOnBeforeRequest`;
  - with the permission for the browser settings granted change the position of a new tab on the options page —
    it changed in the browser, the page shows the same (the scenario "Browser settings on the options page
    (manual)");
  - withdraw the native messaging permission with the backup into the host — the backup location switched to the downloads, and
    the options page shows it.

## 5. The pages and the removal of the old way

- [x] 5.1 [options.mixin.js](/addon/src/js/mixins/options.mixin.js): the import of `settings.js`;
  `options` in `data()` is `Settings.copy()`; `optionsLoadPromise` goes away together with
  the waits in [Popup.vue:90](/addon/src/popup/Popup.vue#L90), [Manage.vue:74](/addon/src/manage/Manage.vue#L74),
  [Options.vue:708](/addon/src/options/Options.vue#L708); the initial value is applied when the page
  is created (decision 12): the watchers `options.colorScheme`
  ([options.mixin.js:37](/addon/src/js/mixins/options.mixin.js#L37)) and `options.fullPopupWidth`
  ([Popup.vue:110](/addon/src/popup/Popup.vue#L110)) get `immediate: true`, and `mounted` of the manager
  ([Manage.vue:70](/addon/src/manage/Manage.vue#L70)) after the groups are loaded calls `loadAvailableTabThumbnails`
  if the thumbnails are turned on; on `Settings.on('changed:keys')` the mixin writes into `options` a copy of every
  changed key, for any change that came, without exceptions; `optionsReload` and the removal with
  the setting of the watchers go away: the watchers of the fields are set once, at the creation, and `optionsWatch`
  works by the sketch of decision 12 — it leaves when the screen shows what is saved, otherwise it calls the function of the watcher,
  on its `undefined` does not save, after `await optionsSave` writes what is saved to the screen;
  the special case of `hotkeys` ([options.mixin.js:25](/addon/src/js/mixins/options.mixin.js#L25)) is removed.
  The draft of the hotkeys moves into the hotkeys editor (decision 12): in [Options.vue](/addon/src/options/Options.vue)
  a list of its own `hotkeysDraft`, the function `toSavedHotkeys`, the watchers `options.hotkeys` and `hotkeysDraft` by
  the sketch of decision 12; `optionsWatch('hotkeys', …)` ([Options.vue:283](/addon/src/options/Options.vue#L283))
  goes away; to `hotkeysDraft` move the template of the editor ([Options.vue:1084](/addon/src/options/Options.vue#L1084)),
  the removal and the addition of a row ([Options.vue:1123](/addon/src/options/Options.vue#L1123),
  [Options.vue:1135](/addon/src/options/Options.vue#L1135)) and the highlight of the duplicates
  ([Options.vue:343](/addon/src/options/Options.vue#L343));
  `optionsSave` → `Settings.save`;
  `$root.$on('options-updated')` goes away. The event `options-reloaded` goes away: the mixin at its creation calls
  `this.addCustomWatchers?.()` once (decision 12); the subscriptions
  `$on('options-reloaded')` in [Options.vue:223](/addon/src/options/Options.vue#L223),
  [backup-location-host.vue:73](/addon/src/options/backup-location-host.vue#L73),
  [backup-location-downloads.vue:25](/addon/src/options/backup-location-downloads.vue#L25) are removed.
  The subscription of the mixin to `Settings.on('changed:keys')` is removed in `beforeDestroy`
  ([options.mixin.js:39](/addon/src/js/mixins/options.mixin.js#L39)): `backup-location-*` are created and
  destroyed through `v-if` ([Options.vue:1260](/addon/src/options/Options.vue#L1260)). [global.mixin.js:14](/addon/src/js/mixins/global.mixin.js#L14)
  listens only to `lock-addon` and on it, next to `disconnect()`, calls `Storage.unsubscribe()` (decision 1). [Options.vue:235](/addon/src/options/Options.vue#L235): on `success.sync` only
  `loadGroups()`. Check: `rg "options-reloaded|optionsLoadPromise|optionsReload|optionsUnwatchers"` over
  `addon/src` is empty; `npm run test`.
- [x] 5.2 [default-group.mixin.js:19](/addon/src/js/mixins/default-group.mixin.js#L19) →
  `Settings.save({defaultGroupProps: changes})`; `Groups.saveDefault` is removed,
  [groups.js:631](/addon/src/js/groups.js#L631) calls `Settings.save`. [github-gist.vue](/addon/src/options/github-gist.vue)
  settles on `options.mixin.js`: the location of the sync settings is its field (`optionsWatchKeys: ['syncOptionsLocation']`,
  the list of the choice on `options.syncOptionsLocation`), its own watcher after the load
  ([github-gist.vue:102](/addon/src/options/github-gist.vue#L102)) goes away; `local.options` holds only
  the token and the file name, like `sync.options`, and `saveLocalOptions`
  ([github-gist.vue:138](/addon/src/options/github-gist.vue#L138)) writes them through `Storage.set`. Check:
  `rg "saveDefault\b"` over `addon/src` is empty; `npm run test`.
- [x] 5.3 The removal: `saveOptions`, `self.saveOptions`, `BG.saveOptions` in `INTERNAL_MODULES`
  ([background.js:475](/addon/src/background.js#L475)), the message `options-updated`,
  [js/background.js](/addon/src/js/background.js) and its import in [cloud.js:22](/addon/src/js/sync/cloud/cloud.js#L22);
  `cloud.js` calls `Settings.save(localData without groups and version)`. A new
  [addon-data.js](/addon/src/js/addon-data.js) with `load(params)` (decision 23 of `design.md`): the settings from
  `Settings.copy()`, the version, the groups with their tabs and their containers as one object. To it move
  [createBackup](/addon/src/background.js#L1216) and the snapshot of the sync
  ([cloud.js:236](/addon/src/js/sync/cloud/cloud.js#L236)), the snapshot no longer reads `Storage.get()`;
  [mapDefaultContainer](/addon/src/js/containers.js#L310) is called by the sync itself, as now. In
  `DESIGN-SETTINGS.md`, the section "who reads and who is subscribed", — where the backup and the sync take the data of the add-on.
  Check: `grep` over `addon/src`: `saveOptions`, `options-updated`, `backgroundSelf`,
  `js/background.js` are empty; `rg "stampVersion\(Settings\.copy\(\)\)"` over `addon/src` finds only
  `addon-data.js`; `npm run test`.
- [x] 5.4 `DESIGN-SETTINGS.md`: the pages — how the mixin holds the copy and why the watcher of a field works
  only when the screen does not show what is saved;
  reread `DESIGN-MESSAGES.md` §3: the port of `global.mixin.js` stays, the list of the actions of the port is not
  named in the doc — no edit is needed. Check: `rg "options-updated" docs` is empty.
- [x] 5.5 The options page while the add-on is not working (decision 20 of `design.md`):
  - [options.js](/addon/src/options/options.js): the first line is `import '/js/wait-background.js'`, like
    [popup.js:1](/addon/src/popup/popup.js#L1).
  - [wait-background.js](/addon/src/js/wait-background.js#L10): the branch `PAGES.isOptions` in
    `reloadPageOnAddonReady` — without `inited` the page does not wait for the background, and on `i-am-back` it does
    `location.reload()`. The module gives `isAddonReady`: what it has read.
  - [Options.vue](/addon/src/options/Options.vue): `isAddonReady` from `wait-background.js` into `data()`, the page has no
    read of the mark of its own.
  - "General" and "Hotkeys" ([Options.vue:804](/addon/src/options/Options.vue#L804),
    [Options.vue:1073](/addon/src/options/Options.vue#L1073)): the content is in
    `<fieldset :disabled="!isAddonReady">`, `#debug-block` ([Options.vue:1068](/addon/src/options/Options.vue#L1068))
    — outside the `<fieldset>`, in the same section.
  - "Backup" ([Options.vue:1147](/addon/src/options/Options.vue#L1147)): all the current content is under
    `v-if="isAddonReady"`, the clearing of the add-on ([Options.vue:1409](/addon/src/options/Options.vue#L1409)) — outside
    it.
  - `DESIGN-SETTINGS.md`: a section about the page in an add-on that is not working.

  Check: `node --check` of the two JS files; the diagnostics of the editor of `Options.vue` without errors;
  `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - choose the dark theme with the light theme of the system, open the popup, the manager and the options page anew —
    every page opened dark;
  - turn on the full width of the popup and open the popup anew — it is wide;
  - turn on the thumbnails and open the manager — the loaded tabs without a thumbnail got one;
  - with the saved backup interval 50 enter 99 — the field has 50 at once (the scenario "An input corrected to the
    saved value (manual)");
  - enter a wrong backup path, then one more wrong one — both times a notification and the former path in the field, after
    a reload of the page the path is the former one (the scenario "A refused backup path (manual)");
  - open the options page and the popup, untick "Show archived groups" in the menu of the popup — the checkbox on
    the page goes out without a reload; turn it on on the page — the sidebar showed the archived groups;
  - change a hotkey on the page — the field is not reset during the edit;
  - add a row of a hotkey without an action — the row is on the screen, after a reload of the page it is not there;
  - give a hotkey a combination that already exists — both rows stayed on the screen and are highlighted; change
    a third hotkey — it was saved (after a reload of the page it is the new one), the duplicate stayed on the screen;
  - open a second options page and change a hotkey on the first one — the second one showed the new one;
  - right after the page opens change the backup interval and the backup path — after a reload of the page both are
    new;
  - change the default group from the popup, the manager and the options page — a new group gets
    what was changed;
  - change the location of the sync settings — after a reload of the page the choice is saved;
  - a manual sync passes, the settings after the sync were updated on the page once (the log has one
    `Settings.save`);
  - in the console of the background `delete localStorage.create('Background').inited`, open the options page — "General" and
    "Hotkeys" are not available, the button of the debug page works, "Backup" has only the clearing;
  - with a locked page open, in the console of the background
    `localStorage.create('Background').inited = true; (await import('/js/messages.js')).sendMessageFromBackground('i-am-back')`
    — the page reloaded itself, everything is available;
  - open the options page in a tab of a container — it reopened in an ordinary tab, everything is available;
  - start the clearing of the add-on from the options page — the page showed no errors, the add-on reloaded
    (the scenario "A page stops hearing the storage when the add-on locks it (manual)").

## 6. The sync writes only what has changed

- [x] 6.1 [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1018) gathers `changes.local.settingKeys` (a `Set`)
  for the keys that got the value of the cloud; `assignGroupKeys` for
  `defaultGroupProps` marks its key; after the merge [cloud.js:271](/addon/src/js/sync/cloud/cloud.js#L271)
  calls `Settings.save` with these keys only; `changes.local` is the object of the changes of the local data of decision 35 of
  `design.md`, its parts for the groups are task 10.5. The tests: a new
  [cloud-sync.test.js](/addon/test/cloud-sync.test.js) — four scenarios of the spec `cloud-sync`, on a gist from
  [github-gist-prop.js](/addon/test/github-gist-prop.js). The test looks only at the settings (decision 22):
  - what the sync wrote into the storage: the values of the keys of the settings and the keys of the writes of the background by
    `profile.calls('storage.local.set')`;
  - what the subscribers of `Settings.on` got;
  - the content of the cloud is what the add-on itself uploaded by the first sync, with changed keys of the settings;
  - "the user toggled a setting during the sync" is `Settings.save` of a page from a handler of
    `progress.sync` in the background at step 46, after the sync has read the local data: a toggle before
    the read the cloud overwrites by intent, and the test would stay red (decision 22);
  - the same test checks the order of the writes by `profile.calls('storage.local.set')`: the write of the page with
    `showArchivedGroups` stands before the write of the background with `colorScheme`. A toggle after the write of the sync would survive
    with any code, and the test would check nothing (decision 22);
  - the groups, the tabs, the containers and the upload to the cloud the test does not check.

  Check: `node --check`; the tests above.

  Opened anew for the form of `changes` of decision 35: the tests of the task exist and are green, they do not see the name of the key,
  only the code is edited.
- [x] 6.2 `DESIGN-SETTINGS.md` and [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7: the sync writes
  only the keys changed by the merge. `TODO.md`: entry 18 is removed after the confirmation
  of the developer; `BUGS.md`: entry 51 — after the confirmation. Check: every scenario of the specs without
  `(manual)` has a test with its name.
- [x] 6.3 [json.js](/addon/src/js/json.js) is the native `JSON` except for cyclic references (decision 24 of `design.md`):
  - [stringify](/addon/src/js/json.js#L18) and [clone](/addon/src/js/json.js#L24) lose the default `= null`:
    `stringify(undefined)` gives `undefined`, `clone` of a value that has no JSON text gives
    `undefined`;
  - the protection from cycles remembers only the ancestors of the value: an object met twice without a cycle stays in both
    places;
  - the replacer of the caller gets the native `this`, a replacer array throws a `TypeError`;
  - the header of the module says what it promises;
  - in [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1020) the branch "there is no key of a setting" stays only for
    the cloud (decision 8): the absence of a key is again checked by `JSON.stringify`, as the branch is written in the commit
    `8e406f2f`, the half about the local data goes away together with its mark in `changes.local.settingKeys`;
  - entry 30 of `BUGS.md` is removed, the developer confirmed it.

  The tests: a new [json.test.js](/addon/test/json.test.js), without scenarios:
  - values without cycles give the same as the native `JSON`: `undefined`, a function and a symbol at the top level and
    inside an object and an array, an object with `toJSON`, the indent `space`;
  - an object met twice without a cycle stays in both places;
  - a cyclic reference drops out: a key of an object disappears, an item of an array becomes `null`;
  - a replacer function gets the same `this`, keys and values as with the native `JSON`, a replacer array
    throws;
  - `clone`: `undefined` and a function give `undefined`, the copy shares no objects with the source value.

  Check: `node --check`; the tests above; the scenario "The cloud lacks a setting" in
  [cloud-sync.test.js](/addon/test/cloud-sync.test.js) is green; `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - the add-on loads without errors, the debug file is saved and opens in the viewer, the log records with objects
    are in place: the logger stands on `json.js`;
  - a sync that trusts the cloud where the cloud differs by one setting — the log has `Settings.save` with one
    key; a sync without differences in the settings — there is no `Settings.save` in the log;
  - toggle a setting during a long sync (many tabs) — after the sync it stayed
    toggled;
  - a sync that trusts the cloud changes only the hotkeys with the options page open — the page showed the hotkeys
    from the cloud (the scenario "Hotkeys from the sync reach the options page (manual)");
  - go through the `(manual)` scenarios of the specs `settings` and `events` in the browser — each gives its THEN.

## 7. The facts of the browser about reading the storage

- [x] 7.1 A new round [round-49.js](/test-addon/tests/round-49.js) by the rules of
  [BEHAVIOR-NOTATION.md](/docs/BEHAVIOR-NOTATION.md) and of the section "Writing a round" in
  [test-addon/README.md](/test-addon/README.md) (decision 32 of `design.md`). For `storage.local`,
  `storage.session` and `storage.sync`: what `get` gives for a string, for an array of two keys, for an object with
  defaults and for a call without an argument, when the key exists and when it does not; for an object apart — the default
  `undefined`. The test builds the scene itself and cleans up after itself. The expectations are by MDN: a string and an array — only the keys
  found, an object — the default in place of what is not found, without an argument — the whole area. The line of the round — in the table
  "Rounds" of the README, the name of the round — in `ROUNDS` of [constants.js](/test-addon/constants.js). Check: `node --check`.
- [x] 7.2 (manual) The developer runs the round, `T.start('round-49')` in the console of the test add-on, and gives
  the report. By the report the facts go to the end of "Verified facts" of [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md)
  under the next numbers, with the numbers of the tests of the round. Compared with them are the model of `get` in
  [browser-stub.js](/browser-stub/browser-stub.js) and the line about the forms of `get` in the coverage table of
  [browser-stub/README.md](/browser-stub/README.md): the facts are named there as the source, not MDN. A fact that
  differs from decision 26 is a finding in `proposal.md`, and group 9 does not begin until the developer answers.
  Check: every test of the round has `OK` in the report; `npm run test`.

- The user's check:
  - `T.start('round-49')` in the console of the test add-on — the report opened, all the tests of the round are `OK`.

## 8. The data of the add-on whole in the storage

- [x] 8.1 The entry "6" itself adds the keys of the format 6 (decision 29 of `design.md`). In
  [migrations-main.js](/addon/src/js/migrations-main.js#L55) the first step of the entry is a frozen list
  of the values of 6.0, as literals: one for every key of the data of the format 6 except `version`. A key that is not in
  the data gets its value from the list. The `??=` lines for `hotkeys`, `defaultGroupProps` and
  `browserSettings` ([migrations-main.js:73](/addon/src/js/migrations-main.js#L73),
  [318](/addon/src/js/migrations-main.js#L318), [354](/addon/src/js/migrations-main.js#L354)) go away. The tests are
  a new [addon-data.test.js](/addon/test/addon-data.test.js):
  - the requirement "A key of the data is added only by a migration" of the spec `addon-data`. Its scenarios go through
    a start of the add-on and are green before the code: for now the keys are added by the mixing in of `initLocalData`, and for the storage
    the task changes not the outcome but the one who adds the key;
  - without a scenario, a guard test: the data `{version: '5.3', groups: []}` after
    [migrate](/addon/src/js/migration.js#L66) has exactly the keys of `DEFAULT_OPTIONS` and `version`. Before
    the code it is red.

  [addon/test/README.md](/addon/test/README.md): the new test file. Check: `node --check`; the tests above;
  `npm run test`.
- [x] 8.2 The data of a new install and the start without mixing in (decisions 25 and 28). In
  [constants.js](/addon/src/js/constants.js) — the constant `DATA_KEYS`: `NON_OPTION_KEYS` and `ALL_OPTION_KEYS`
  together. In [migration.js](/addon/src/js/migration.js):
  - a new `createFreshData()`: `DEFAULT_OPTIONS` with the version marker;
  - a new function that gives the keys of `DATA_KEYS` that the data lacks: it is used by the start and the sync
    (task 10.3);
  - [initLocalData](/addon/src/js/migration.js#L126) on an empty storage writes the data of a new install
    whole, by one write; a non-empty one it gives to `migrate` as it is, without `DEFAULT_OPTIONS` under it
    ([migration.js:140](/addon/src/js/migration.js#L140)); after the migration, before the write, it throws with the names of the
    keys the data lacks.

  A new prop of the tests [fresh-data-prop.js](/addon/test/fresh-data-prop.js) (decision 22): the data of a new
  install for the storage of a test, from `createFreshData`. To it move
  [startAddon](/addon/test/cloud-sync.test.js#L18) in `cloud-sync.test.js`,
  [startAddonWithGist](/addon/test/events.test.js#L42) in `events.test.js` and the test "Browser settings from the
  cloud" in [settings.test.js](/addon/test/settings.test.js#L594): they start the background on a storage without all the
  keys. The prop is named in `addon/test/README.md`. The guard test of task 8.1 compares the keys with
  `createFreshData()` and gets a second half: the data of a new install is not changed by `migrate`. The tests in
  `addon-data.test.js`, the requirements of the spec `addon-data`:
  - "The data of the add-on holds every key of its format": the scenario with a table — a test per row of the table.
    The row of the cloud is given by the first sync on a gist from [github-gist-prop.js](/addon/test/github-gist-prop.js),
    the row of a backup — by `create-backup`;
  - "A new install creates the whole data";
  - "Data of an older format is migrated at the start and saved in one write";
  - "Incomplete data stops the start".

  Check: `node --check`; the tests above; `npm run test`.
- [x] 8.3 A restore of a backup writes only keys of the data (decision 30). In
  [restoreBackup](/addon/src/background.js#L1246):
  - from what was passed are taken `groups` and the keys of the settings, the rest is not written into the storage;
  - with the clearing `createFreshData()` is written and the keys of the backup over it, by one write
    ([background.js:1424](/addon/src/background.js#L1424));
  - the hotkeys with the clearing are from the backup, and without them in the backup — from the data of a new install; the merge of the lists
    ([background.js:1364](/addon/src/background.js#L1364)) stays with a restore without the clearing and runs only
    when the backup has hotkeys; there is no `??=` line for the hotkeys ([background.js:1300](/addon/src/background.js#L1300));
  - the thumbnails for the time of a restore with the clearing are from the data of a new install, not from `DEFAULT_OPTIONS`
    ([background.js:1286](/addon/src/background.js#L1286)).

  The tests in `addon-data.test.js`, the requirements "A restore of a backup writes only keys of the data" and "A restore
  with the clearing leaves the whole data", except for the scenario `(manual)`. The scenario "The next start after a
  restore with the clearing" starts the add-on a second time on the storage the restore left.
  Check: `node --check`; the tests above.
- [x] 8.4 The docs of the group (decision 33):
  - a new [docs/DESIGN-DATA.md](/docs/DESIGN-DATA.md): the data of the add-on and the three places where it lies; the rule
    of completeness and who creates, changes and reads a key; a change of a default in the code concerns only new installs;
    a new install; the start, the migration and the version marker; the check of completeness; a restore of a backup; what a
    migration entry must do;
  - the header of [migration.js](/addon/src/js/migration.js): a short label and a link to the doc;
  - [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §4: a new install writes the data whole;
  - [AGENTS.md](/AGENTS.md), the section "Data format and migrations": the data of the add-on holds every key of its
    format in the storage, in the cloud and in a backup; a key is added only by a migration entry, a default is not put in
    at a read; a version without a migration is not a major.

  Check: the doc has no names of local variables and no line numbers; `rg "defaults" docs/DESIGN-DATA.md` —
  only about the data of a new install.
- [x] 8.5 A script for the console of the background (`design.md`, Migration Plan): it adds to the storage the keys
  of `DATA_KEYS` that are not in it, with the values of `createFreshData()`, and prints their names through `console.debug`.
  It is needed by profiles with a build of 6 installed before this group: their storage does not have all the keys, and the start after
  task 8.2 stops. The assistant gives the script in the chat together with the group, it does not go into the repository.
  Check: on a storage without a part of the keys the script names them, after it `DATA_KEYS` are all in the storage; a second
  run names none.

- The user's check:
  - `npm run test` — all the tests are green;
  - a working profile with a build of 6: the add-on does not start, the button of the add-on offers to reload it, the log
    names the keys that are absent; run the script of task 8.5 in the console of the background and reload the add-on — it
    starts, the groups and the settings are in place;
  - a new profile: after the first start `await browser.storage.local.get()` in the console of the background shows
    `version`, `groups` and every setting;
  - a profile with the data of version 5: after the update the add-on starts, the groups, the tabs and the settings are in place;
  - restore a backup with the clearing — the storage has `version`, the log of the next start has no line
    `version marker is missing`;
  - restore a backup with the clearing, unticking "Hotkeys" in the dialog — the options page has the hotkeys of a new install;
  - restore a backup without the clearing, unticking "General" — the settings stayed as they were;
  - the scenario "A file that is not a backup of the add-on (manual)" of the spec `addon-data`.

## 9. A read without the defaults

- [x] 9.1 `Storage.get` and the mirror of the settings without the defaults (decisions 1, 2, 26 and 27 of `design.md`), by one task:
  the tests of `settings.test.js` stand on both modules.
  - [storage.js](/addon/src/js/storage.js): [get](/addon/src/js/storage.js#L32) passes `keys` to the browser as
    it is — a string, an array, an object, without an argument the whole storage; on an object with a key from `DATA_KEYS` it throws.
    The second argument `defaultData`, [getRaw](/addon/src/js/storage.js#L42) and
    [getKeysData](/addon/src/js/storage-utils.js#L4) go away.
  - The callers: `initLocalData` reads `Storage.get()`; the sync and the sync block of the options page —
    `Storage.get(Constants.DEFAULT_SYNC_OPTIONS)` ([cloud.js:159](/addon/src/js/sync/cloud/cloud.js#L159),
    [github-gist.vue:126](/addon/src/options/github-gist.vue#L126)).
  - [isValueChanged](/addon/src/js/storage.js#L136): the first write and a removal of a key are always a change,
    the default of the key is not read.
  - [settings.js](/addon/src/js/settings.js): at the load the keys that are in the storage go into the mirror;
    [onKeyChanged](/addon/src/js/settings.js#L116) takes the old value from the event, `added.<key>` does not have
    one.
  - The headers of `storage.js` and `settings.js` — without words about the defaults.

  The tests:
  - [storage.test.js](/addon/test/storage.test.js): the requirement "A read gives only what the storage holds";
    the rows `added` and `removed` of the table "Every event without skipEqual and with it"; the scenarios "The first
    write of a key for a skip-equal subscriber" and "A removal of a key for a skip-equal subscriber". The tests
    of five scenarios about the first write and a removal against the default are deleted.
  - [settings.test.js](/addon/test/settings.test.js): the scenarios "A stored value", "The data is not prepared
    yet", "The first write of a key", the row "the first write of the key of a setting" of the table "Every event
    of a setting". The tests of the scenarios "A stored value and a default", "The first write equal to the default" and
    "The first write different from the default" are deleted. The test "A copy of everything carries the current
    values" takes a storage with every setting from the prop `fresh-data-prop.js`.
  - [events.test.js](/addon/test/events.test.js): the comment about a write over the defaults of a new profile.

  Check: `node --check`; the tests above; `rg "getKeysData|getRaw|defaultData" addon/src addon/test` is empty;
  `npm run test`.
- [x] 9.2 `initLocalData` returns when its write has been heard (decision 28): before the write of the data it
  subscribes to `added.version` and `changed.version` through `Storage.on`, after the write waits for the event, and
  only then answers. The tests in `settings.test.js`, the requirement "The settings are complete once the start
  has prepared the data" of the spec `settings`. The scenario "The start reads a setting right after it prepared the
  data" calls `initLocalData` on an empty storage and reads `Settings.get` in the same synchronous line after
  its answer: before the code it is red. Check: `node --check`; the tests above.
- [x] 9.3 [content-script.js](/addon/src/web/content-script.js): [loadHotkeys](/addon/src/web/content-script.js#L17)
  reads `hotkeys` by name, without a default of its own; there is no key — the read is repeated, as on an error
  (decision 26). Check: `node --check`; in "The user's check" of the group.
- [x] 9.4 A page of the add-on and data not of its format (decision 20):
  - [wait-background.js](/addon/src/js/wait-background.js):
    [reloadPageOnAddonReady](/addon/src/js/wait-background.js#L13) reads `version` of the storage, and
    `isAddonReady` is the mark `inited` together with `isDataVersionCurrent(version)`;
  - a new [clear-addon.vue](/addon/src/options/clear-addon.vue): the caption, the warning, the button, the confirmation
    window and the call of `BG.clearAddon` from `Options.vue`
    ([Options.vue:1431](/addon/src/options/Options.vue#L1431),
    [Options.vue:1656](/addon/src/options/Options.vue#L1656),
    [runClearAddonConfirm](/addon/src/options/Options.vue#L672)); `Options.vue` puts it in their place;
  - a new [options-locked.vue](/addon/src/options/options-locked.vue): the button of the debug page and
    `clear-addon.vue`, without the settings, the groups and `options.mixin.js`;
  - [options.js](/addon/src/options/options.js) creates `Options.vue` when `isAddonReady`, and
    `options-locked.vue` when not;
  - gone from `Options.vue` are `isAddonReady` ([Options.vue:107](/addon/src/options/Options.vue#L107)), both
    `<fieldset :disabled="!isAddonReady">` and `v-if="isAddonReady"` of the section "Backup".

  A test in `settings.test.js`: the scenario "The data in the storage is not of the format of the add-on" —
  a page imports `wait-background.js` with the mark `inited` left and a storage with `version` `5.3`.
  Check: `node --check` of the JS files; the diagnostics of the editor of the three `.vue` files without errors; the test above;
  `rg "isAddonReady" addon/src` — only `wait-background.js` and `options.js`.
- [x] 9.5 The docs of the group (decision 33): [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §1–§5 and §8;
  [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md), "Conclusions for the add-on": a new install writes all the
  keys, the first write of a key is a change, a read by name gives only what lies in the area (§9), and
  the default `undefined` is not a way to ask for a key (§10); [DESIGN-MESSAGES.md](/docs/DESIGN-MESSAGES.md) §6: `skipEqual` without
  words about the default of a key; [DESIGN-DATA.md](/docs/DESIGN-DATA.md): a read without the defaults and the wait for the write
  of the start. Check: `rg "its default|default of the key" docs/DESIGN-SETTINGS.md docs/DESIGN-MESSAGES.md`
  finds only words about the data of a new install and about the field of the title of the temporary container.

- The user's check:
  - `npm run test` — all the tests are green;
  - a new profile: the add-on starts without errors, the popup opens, the context menus of a tab and a link are
    in place, the log of the start has `resetAlarm` of the auto-backup with the alarm turned on;
  - a new profile: on a page of a site opened after the installation Ctrl+` switches the group;
  - open a tab in a temporary container — the container is named by the title from the settings;
  - in the console of the background `delete localStorage.create('Background').inited`, open the options page — it has
    the button of the debug page and the clearing of the add-on, and nothing more (the scenario "The page of an add-on that is not
    working (manual)");
  - in the same place `localStorage.create('Background').inited = true; (await import('/js/messages.js')).sendMessageFromBackground('i-am-back')`
    — the page reloaded itself, all the sections are in place;
  - the options page in a tab of a container reopened in an ordinary tab;
  - the clearing of the add-on from the options page — after a reload the add-on starts as a new install.

## 10. The cloud: read, migrated, saved

- [x] 10.1 The migrated cloud is uploaded by the same sync (decision 31 of `design.md`): in
  [syncData](/addon/src/js/sync/cloud/cloud.js#L388) `changes.cloud` starts with `resultMigrate.migrated`.
  The tests in [cloud-sync.test.js](/addon/test/cloud-sync.test.js), the requirement "Cloud data of an older format is
  migrated and uploaded by the same sync": "An older cloud and nothing else differs" — a test for each
  trust, "A cloud of the add-on's format and nothing differs", "A cloud newer than the add-on". The test makes a cloud of
  a lower major from the one uploaded by the first sync: it changes `version` to `5.3` and puts it back into the gist.
  Whether there was an upload the test learns from the prop of the gist: [github-gist-prop.js](/addon/test/github-gist-prop.js)
  gets a counter of the writes of the file made by the add-on. Check: `node --check`; the tests above.
- [x] 10.2 The stubs do not reach the migration (decision 31):
  - in [cloud.js](/addon/src/js/sync/cloud/cloud.js) a new `isStub`, next to
    [createStub](/addon/src/js/sync/cloud/cloud.js#L842); before the migration `syncData` takes the stubs out of
    `groups` of the data of the gist and after it puts each back into its place;
  - [importAddonSettings](/addon/src/options/Options.vue#L404) drops the stubs before the migration, by the same
    `isStub`;
  - in [restoreBackup](/addon/src/background.js#L1246) the branch of a stub
    ([background.js:1250](/addon/src/background.js#L1250)) goes away, the refusal of a group without tabs stays.

  A test in `cloud-sync.test.js`: the scenario "A record without tabs in an older cloud". Before the code it is red:
  the entry "6" fails on a group without tabs. Check: `node --check`; the test above; the diagnostics of the editor of
  `Options.vue` without errors.
- [x] 10.3 The data of the gist: without the local-only settings, damaged data stops the sync, the merge of the settings is a plain
  comparison (decisions 8, 25 and 31):
  - [constants.js](/addon/src/js/constants.js): `LOCAL_ONLY_OPTION_KEYS` — an explicit list of the twelve
    local-only settings from the spec `addon-data`, and `CLOUD_DATA_KEYS` — `DATA_KEYS` without them;
  - the function of task 8.2 that gives the missing keys gets the list of keys as the second argument, by
    default `DATA_KEYS`;
  - the first sync ([cloud.js:245](/addon/src/js/sync/cloud/cloud.js#L245)) uploads a copy of the local data without
    the local-only settings;
  - after the migration `syncData` takes the local-only settings out of the data of the gist; if at least one is taken out —
    `changes.cloud` from the very beginning, as with a migrated cloud (task 10.1); then it checks the keys
    `CLOUD_DATA_KEYS` and on a missing one throws `CloudError('githubInvalidGistContent')`;
  - [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1020): the loop over the settings of the cloud is `ALL_OPTION_KEYS` without
    `LOCAL_ONLY_OPTION_KEYS` and without `defaultGroupProps`, the list of prefixes
    ([cloud.js:1023](/addon/src/js/sync/cloud/cloud.js#L1023)) goes away; the block "the key of a setting is not in the cloud"
    ([cloud.js:1038](/addon/src/js/sync/cloud/cloud.js#L1038)) is removed.

  The tests in `cloud-sync.test.js`: the requirement "Damaged cloud data stops the sync" — "The cloud lacks a setting"
  a test for each trust, "The cloud lacks the default group"; the requirement "The local-only settings stay
  local" — its three scenarios. The former test of the scenario "The cloud lacks a setting", which expected the sync
  to pass, is replaced. In `addon-data.test.js` the test "What each place carries: the cloud" expects the keys of the row
  of the cloud: without the local-only settings. Check: `node --check`; the tests above; `npm run test`.
- [x] 10.4 The docs of the group (decision 33): [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §6 — without the rule
  about the stubs for a migration entry, the local-only settings do not go into the gist, §7 — the migrated cloud is uploaded by
  the same sync, damaged data of the gist stops the sync; [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6
  — the merge of the settings without the branch about a missing key, the local-only settings do not go into the cloud;
  [DESIGN-DATA.md](/docs/DESIGN-DATA.md) — §1: the gist carries the data without the local-only settings, the data of the gist:
  the migration, the stubs, the local-only settings, the completeness, §6: a gist imported as a backup; the header of `migration.js`
  — without the rule about the stubs. Check: `rg "stub" addon/src/js/migration.js` is empty; `rg "completed by
  nobody|no defaults" docs` is empty.
- [x] 10.5 The merge marks the changes of the groups apart from the settings, in the form of `changes` (decisions 8 and 35 of `design.md`):
  - [syncData](/addon/src/js/sync/cloud/cloud.js#L422) creates
    `changes = {local: {settingKeys, groupIds, groupsToRemove, tabsToRemove}, cloud}`, all four collections are
    a `Set`. `groupsToRemove` and `tabsToRemove` move into `local`, `groupsToRemove` becomes a `Set`
    of groups instead of a `Map`;
  - every place of the merge that sets `changes.local = true` writes `changes.local.groupIds.add(id)` of the group
    it changed. A removal of a group ([cloud.js:834](/addon/src/js/sync/cloud/cloud.js#L834)) puts it
    only into `groupsToRemove`. [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1064) and the branch of the default
    group in [assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1005) mark only `settingKeys`;
  - the check of the order in `syncGroups` ([cloud.js:839](/addon/src/js/sync/cloud/cloud.js#L839)) and the line
    [cloud.js:257](/addon/src/js/sync/cloud/cloud.js#L257) go away. [sync](/addon/src/js/sync/cloud/cloud.js#L129)
    in the turn of the queue of groups takes a string of the ids of the groups separated by commas right after `AddonData.load()` and the same one after
    `syncData`. The groups have changed when `groupIds` is not empty or the strings differ: then the turn writes the groups, otherwise
    it answers `null`. The conversion of the default container back and the write of the settings stand before the exit;
  - after the turn `Groups.remove` gets the ids of the groups from `groupsToRemove`. The pass through the tabs
    ([cloud.js:304](/addon/src/js/sync/cloud/cloud.js#L304)) and the rebuilding of the menus run when the groups have changed;
    for now the pass goes over all the groups that are not archived, as today, task 13.1 narrows it. After the pass the sync calls
    [Groups.sendUpdatedAll](/addon/src/js/groups.js#L308);
  - `sync` gives the result without `changes`. The handlers of `success.sync` in
    [tab-groups.mixin.js:195](/addon/src/js/mixins/tab-groups.mixin.js#L195) and
    [Options.vue:240](/addon/src/options/Options.vue#L240) go away, with them the hook `onGroupsSyncEnd` and the import of
    `cloud.js` in `tab-groups.mixin.js`;
  - the docs: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, "The local save", — a sync that changed only
    settings writes only them, the groups — when the merge changed a group or their order, and the open pages
    learn of a change of the groups from `updated.all` of the groups; [DESIGN-SUB-GROUPS.md](/docs/DESIGN-SUB-GROUPS.md) §8 —
    a group with a reissued sub-group gets into `changes.local.groupIds`, and `changes.cloud` is set.

  The tests in `cloud-sync.test.js`:
  - the scenario "Only settings differ" by `profile.calls('storage.local.set')` of the second sync;
  - the scenarios of the requirement "The open pages learn of the groups a sync changed". The handler of
    `Groups.on('updated.all')` stands on the options page from `startAddon`. The cloud is the one uploaded by the first sync,
    in it a group is renamed, two groups are swapped or `colorScheme` is changed. "A changed group is told to
    the pages" and "A new order of groups is told to the pages" are red before the code: the sync does not send `updated.all`.
    "Nothing is told without a change of the groups" is green before the code for the same reason: it guards that
    the event does not go out without a change of the groups;
  - the header of the file also names that a page learns of the groups.

  Check: `node --check`; the tests above; `rg "localKeys|onGroupsSyncEnd" addon/src` is empty;
  `rg "success\.sync" addon/src/js/mixins/tab-groups.mixin.js addon/src/options/Options.vue` is empty;
  `npm run test`.

  Opened anew for the form of `changes` of decision 35: the test "Only settings differ" exists and is green.
- [x] 10.6 A gist without `version` is damaged data (decision 31, a finding of `proposal.md`):
  [syncData](/addon/src/js/sync/cloud/cloud.js#L391) before the migration checks `version` and without it throws
  `CloudError('githubInvalidGistContent')`; [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, the point "The
  data of the gist". A test in `cloud-sync.test.js`: the scenario "The cloud lacks the version". Before the code it is red: the sync
  fails with an error of `migrate`. Check: `node --check`; the test above; `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - an ordinary sync of two profiles passes as before;
  - put `"version": "5.3"` into the gist by hand, run a sync without other changes — the gist has the version
    of the add-on again;
  - remove the key `colorScheme` from the gist by hand, run a sync — the error "GitHub Gist backup has incorrect
    data", the local theme did not change, the gist did not change; put the key back — the sync passes;
  - remove the key `version` from the gist by hand, run a sync — the same error, the gist did not change;
  - a group with the upload to the cloud turned off on the second profile, `"version": "5.3"` in the gist by hand, a sync on
    the first — the sync passes, the record `{id, uploadToCloud: false}` is in its place in the gist;
  - download a gist with such a record and import it as a backup — the dialog opened, there is no group without tabs
    in it;
  - delete the file of the gist and run a sync — the new gist has no keys `autoBackup…` and `sync…`;
  - write `"autoBackupFilePath": "other"` into the gist by hand, run a sync that trusts the cloud — the local backup path
    did not change, the key is not in the gist again;
  - change only `colorScheme` in the gist by hand, run a sync that trusts the cloud — the theme changed, the log
    of the sync has `Settings.save` with one key and no write of `groups`.

## 11. The outcome

- [x] 11.1 A check that no mixing in is left:
  - `rg "DEFAULT_OPTIONS" addon/src` — only [constants.js](/addon/src/js/constants.js), `createFreshData`
    in [migration.js](/addon/src/js/migration.js) and the field of the title of the temporary container in
    [Options.vue](/addon/src/options/Options.vue#L316);
  - `rg "DEFAULT_SYNC_OPTIONS" addon/src` — `constants.js`, `cloud.js`, `sync-storage.js`, `github-gist.vue`;
  - `rg "getKeysData|getRaw|defaultData" addon docs` is empty;
  - every scenario of the specs without `(manual)` has a test with its name, and there is no test of a scenario that is not in
    the specs;
  - `openspec validate settings-module --type change --strict` prints one line.
- [x] 11.2 `TODO.md`: the token and the file name of the gist are read with their own defaults — an entry as a separate task.
  The developer decided so in a finding of `proposal.md`: not in this change.

- The user's check:
  - `npm run test` — all the tests are green;
  - go through the `(manual)` scenarios of the specs `addon-data` and `settings` that groups 8–10 added — each gives
    its THEN.

## 12. The migration knows the place of the data

- [x] 12.1 The place of the data in the migration (decision 34 of `design.md`):
  - [constants.js](/addon/src/js/constants.js): `DATA_PLACE` — `storage`, `file`, `cloud`;
  - [migrate](/addon/src/js/migration.js#L52): the second argument `place` is mandatory, a place not from `DATA_PLACE` —
    throw. A file and the cloud without `version`, without a list `groups` or with a group without a list `tabs` get `error` with
    the key of their place, `invalidBackupFile` or `githubInvalidGistContent`, and an exit before the entries. The storage
    `migrate` does not refuse: what is absent from it is given by the entry "6". The entries get `place` instead of
    `applyToCurrentInstance`, the place is written into the log of `migrate`;
  - [initLocalData](/addon/src/js/migration.js#L112) (decision 28): the first question to the storage is whether it has
    `version`. No, and the storage is empty — a new install, as now. No, and there is data — the storage gets
    `version` `'0'` and goes into `migrate`; the comment above the line and the `warn` record name the versions 5.2–5.3.1.
    The constant `LEGACY_VERSION` goes away;
  - [migrations-main.js](/addon/src/js/migrations-main.js#L55): in the entry "6" the three `applyToCurrentInstance` are
    `place === Constants.DATA_PLACE.STORAGE`;
  - the callers: `initLocalData` — `STORAGE`; [syncData](/addon/src/js/sync/cloud/cloud.js#L389) — `CLOUD`,
    `assertCloudKeys(cloudData, 'version')` goes away, the error of `migrate` goes by the common branch
    `CloudError(resultMigrate.error)`; [openBackupToRestore](/addon/src/options/Options.vue#L392) —
    `FILE`, its own check of `version` and the groups goes away;
  - [extractGroupStubs](/addon/src/js/sync/cloud/cloud.js#L878) accepts any value of `groups`: in what is
    not a list there are no stubs. `?? []` at the call in `syncData` goes away;
  - the locales en, ru, uk: the key `invalidBackupFile`, the text of en — "This is wrong backup!".

  The tests:
  - [addon-data.test.js](/addon/test/addon-data.test.js), the scenarios of the spec `addon-data`: "Data without a version
    and without groups" and "Old data without groups". Both are green before the code too, the task does not change the outcome: the list of groups
    is given to such a storage by the entry "6", and the tests guard that the start does not stop on it;
  - in the same place, without a scenario: a place not from `DATA_PLACE` throws; a file without `version`, a file whose `groups` is not
    a list, and a file with a group without a list `tabs` get `error` `invalidBackupFile`; the guard test passes
    `STORAGE`;
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js): "The cloud has no list of groups", "A group of the
    cloud without tabs". The test "The cloud lacks the version" stays green.

  Check: `node --check`; the diagnostics of the editor of `Options.vue` without errors; the tests above;
  `rg "applyToCurrentInstance|LEGACY_VERSION" addon/src` is empty; `rg "This is wrong backup" addon/src` finds
  only the locale en; `npm run test`.
- [x] 12.2 The contract "foreign data is checked at the entry, from there on it is trusted" for the data of a restore
  (decision 34):
  - [getData](/addon/src/options/manage-addon-backup.vue#L116) always gives `groups`: the chosen groups or
    an empty list;
  - [restoreBackup](/addon/src/background.js#L1246) trusts the shape: `data.groups ?? []`, `data.groups ??= []` and
    the refusal of a group without tabs go away;
  - [mapDefaultContainer](/addon/src/js/containers.js#L310): `storageData.groups?.forEach` — without `?.`, the skip of
    an absent `defaultGroupProps` stays.

  The test "A backup with a key that is not data" in `addon-data.test.js` passes `groups: []`, like the dialog.
  Check: `node --check`; the diagnostics of the editor of `manage-addon-backup.vue` without errors; `restoreBackup` has no
  `groups ??`; `npm run test`.
- [x] 12.3 The docs (decision 34):
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md): §2 — the marker is given to a storage without `version` by the start; §4 — a storage without
    the marker at the start: who left it and what it gets; the place of the data: what the entries get, the check of foreign
    data before the entries and the answer by the place, there is no refusal for the storage; §6 — the page passes the place of a file,
    the file is checked by the migration; a new section at the end, the numbers of the former ones do not change, — the places where data enters the add-on:
    what each checks and what shape it guarantees, the contract of the restore dialog, and that inside the shape is not
    checked again;
  - [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, "The data of the gist": `version`, the list
    `groups` and the tabs of the groups are checked by the migration by the place;
  - [AGENTS.md](/AGENTS.md), "Principles of the add-on", next to "Foreign data": "Foreign data is checked
    where it enters the add-on; from there on modules trust its shape and do not check it again".

  Check: `rg "applyToCurrentInstance" docs` is empty.
- [x] 12.4 An empty list of hotkeys in a backup is a choice of the user (decision 34): the dialog offers "Hotkeys" when the
  data has the key `hotkeys`, whatever the list is ([showHotkeys](/addon/src/options/manage-addon-backup.vue#L48)).
  The helpers of the tests that pick the keys like the dialog, in `addon-data.test.js` and `migration.test.js`, — too.
  [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §8, the contract of the dialog. Check: `npm run test`; the scenario `(manual)` in
  "The user's check".

- The user's check:
  - `npm run test` — all the tests are green;
  - the add-on starts on the working profile, the popup opens;
  - a new profile with the version 5.3.1: change a setting without creating groups, and update the add-on to a build of 6 — the add-on
    starts, the setting is in place, the log of the start has a `warn` line about a storage without the marker with the versions 5.2–5.3.1; after
    a restart of the add-on this line is not in the log;
  - remove `version` from the gist by hand, run a sync — the error "GitHub Gist backup has incorrect data", the gist did not
    change;
  - write `"groups": {}` into the gist by hand, run a sync — the same error;
  - remove `tabs` of a group with `"uploadToCloud": true` from the gist by hand, run a sync — the same error;
  - import a JSON without `version` as a backup — a notification about a wrong backup, in the Russian interface
    in Russian; the same for a backup where a group has no `tabs` — the dialog did not open;
  - restore a backup, unticking all the groups in the dialog and leaving "General" — the restore passed, the groups of the add-on are
    in place;
  - restore a backup, leaving only "Hotkeys" in the dialog — the hotkeys were restored, the groups and the other
    settings are as they were;
  - restore the last backup of the host — the dialog opened as before;
  - remove all the hotkeys on the options page, save a backup and restore it with the clearing: the dialog has the checkbox
    "Hotkeys", after the restore the list of hotkeys is empty (the scenario "A backup of an add-on whose hotkeys the user removed
    (manual)" of the spec `addon-data`).

## 13. The sync goes through the tabs of the changed groups only

Group 13 does not depend on group 12 and goes before it (the developer). Tasks 6.1 and 10.5 are opened anew for the form of
`changes` of decision 35 of `design.md`. They are done in one pass with this group, before its tasks, and are checked in its
"The user's check".

- [x] 13.1 The pass through the tabs of the changed groups only (decision 35): the loop
  [cloud.js:305](/addon/src/js/sync/cloud/cloud.js#L305) goes over the groups of the merge whose id is in
  `changes.local.groupIds`, it skips the archived ones, as today. The rebuilding of the menus and `Groups.sendUpdatedAll()` run
  as task 10.5 placed them: when the groups have changed.

  The tests in `cloud-sync.test.js`, the scenarios of the requirement "A sync goes through the tabs of the changed groups only":
  - before the first sync the add-on has two groups with tabs. The cloud is the one uploaded by the first sync, in it the first
    group has one tab more, or the groups are swapped;
  - through the tabs of which groups the sync went the test sees by `profile.calls('tabs.get')` of the second sync: the pass reads
    every tab of a group. In "The tabs of an untouched group" the tabs of the first group are read and not a single tab
    of the second, in "The tabs when only the order of the groups changed" — not a single one;
  - before the code both tests are red: the sync goes through the tabs of all the groups;
  - the header of the file names this too.

  Check: `node --check`; the tests above; `npm run test`.
- [x] 13.2 The docs (decision 35): [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, "The local save", —
  the sync goes through the tabs of only those groups in which the merge changed at least something, of each whole; a
  reordering of the groups alone does not touch the tabs. Check: the doc has no names of local variables and no line numbers.
- [x] 13.3 A group is marked only when its list of tabs has really changed (decision 35). In
  [syncTabs](/addon/src/js/sync/cloud/cloud.js#L674) the new list of the local tabs is compared with the former one once,
  when it is gathered; the marks by the numbers of the tabs, by the new and the removed tabs leave the branches. The tests in
  `cloud-sync.test.js`: the scenario "A new local tab before the tabs both sides have", red before the code; without a scenario —
  a tab another device moved or removed, in a live and in an archived group. `DESIGN-CLOUD-UPLOAD.md`
  §7, "What the merge changed". Check: `node --check`; the tests above; `npm run test`.
- [x] 13.4 The sub-group and `lastAccessed` of a matched tab are taken from the cloud by `syncTabs` itself, there is no function `syncTabKeys`
  (the developer: fewer small functions): all three branches called it alike. A branch says only how to create a tab
  that does not exist locally, and what to do with a local one that is not in the gist. The behavior is the same. The tests in `cloud-sync.test.js`,
  without a scenario, are written before the move and are green before and after it: a tab on both sides got a sub-group or left
  it, in a live and in an archived group; another time of an archived tab. Check: `rg "syncTabKeys" addon/src docs` is empty;
  `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - two groups with tabs on two profiles. Rename a group on the second, a sync on the first that trusts the cloud —
    the popup and the open options page showed the new name without a reload, the `ensureSorted` records in the log of the sync —
    only with the tabs of this group;
  - add a tab to a group on the second profile, a sync on the first — the tab appeared in the group, the
    `ensureSorted` records in the log of the sync — only with the tabs of this group;
  - reorder the groups on the second profile, a sync on the first — the order in the popup and in the context menu of a tab is new,
    the log of the sync has no `ensureSorted`;
  - archive a group on the second profile, a sync on the first — its tabs were closed; unarchive it, a sync — the tabs
    were created;
  - remove a group on the second profile, a sync on the first — the group disappeared, its tabs are closed;
  - change only the theme on the second profile, a sync on the first — the theme changed, the log of the sync has no write of `groups` and
    no `ensureSorted`;
  - after a sync open a new tab on the first profile and put it first in the group, on the second change the theme and
    run a sync, then a sync on the first — the tab stayed first, the log of the sync has no write of `groups` and no
    `ensureSorted`.

## 14. Data newer than the add-on is recognized before the shape

- [x] 14.1 [migrate](/addon/src/js/migration.js#L50) recognizes data newer than the add-on before the check of the shape of foreign data
  (decision 34 of `design.md`): the block `isDataVersionNewer` ([migration.js:84](/addon/src/js/migration.js#L84)) comes
  before `hasMinimalDataStructure` ([migration.js:70](/addon/src/js/migration.js#L70)), the check of the shape itself does not
  change. Data without `version` is not taken for newer and goes into the check of the shape, as now.

  The tests:
  - [addon-data.test.js](/addon/test/addon-data.test.js), without a scenario, the inside of `migrate`: a file and a cloud of a major
    above the add-on, whose `groups` is not a list, get `error` `updateAddonToLatestVersion`, the entries do not run. Before
    the code it is red: the answer is the error of the shape of their place;
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js): the scenario "A newer cloud of another shape" of the spec
    `cloud-sync`. Before the code it is red for the same reason.

  Check: `node --check`; the tests above; `npm run test`.
- [x] 14.2 The docs (decision 34): [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §2, §4 and §6 — data newer than the add-on is recognized
  by `version` alone, before the check of the shape of foreign data, and why; a file newer than the add-on the page refuses with a request
  to update the add-on; [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, "The data of the gist", — the same
  order. Check: the docs have no names of local variables and no line numbers.
- [x] 14.3 A damaged gist is written into the log alike, whoever refused it (decision 34): in
  [syncData](/addon/src/js/sync/cloud/cloud.js#L397) the expected refusal of the migration, `warn`, is only data newer than the add-on.
  A gist with incorrect data is `error` and gets into the saved errors, like a gist without a key of its format. The tests in
  `cloud-sync.test.js`, without a scenario: the saved errors after a sync with a gist without `version`, with `groups` that is not a list, without
  a setting and newer than the add-on; before the code the first two are red. Check: `node --check`; `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - write `"version": "7.0"` and `"groups": {}` into the gist by hand, run a sync — the error "Please, update addon to
    latest version", and not "GitHub Gist backup has incorrect data", the gist did not change; put the former values back —
    the sync passes;
  - import the JSON `{"version": "7.0", "groups": {}}` as a backup — a notification with a request to update the add-on, the dialog
    did not open (the scenario "A backup newer than the add-on (manual)" of the spec `addon-data`);
  - import a JSON without `version` as a backup — a notification about a wrong backup, as before.

## 15. The migration entries: each gets the data of the previous one, a file is given no keys

- [x] 15.1 The loop of the entries (decision 36 of `design.md`). In [migrate](/addon/src/js/migration.js#L50):
  - the third argument is the list of the entries, by default `mainMigrations`;
  - the function of an entry is called without `this`: `migration.migration?.call(null, data, place)`, a comment above the call says
    what for;
  - the keys `remove` of an entry are removed from the data right after its function;
  - `keysToRemove` in the answer is the keys that were in the data before the first entry and are not there after the last one.

  The twin [migrateSyncData](/addon/src/js/migration.js#L191) — by the same three rules.

  The tests in [addon-data.test.js](/addon/test/addon-data.test.js), without a scenario, the inside of `migrate` on training
  entries:
  - the next entry gets the data without the keys `remove` of the previous one;
  - a key one entry added and a later one named in `remove` does not get into the final data;
  - a key one entry named in `remove` and a later one added anew stays in the data with the value of
    the second entry and does not get into `keysToRemove`;
  - a key the function of an entry removed from the data itself gets into `keysToRemove`;
  - the function of an entry is called without `this`.

  Before the code all five are red: there is no third argument.

  Check: `node --check`; the tests above; `npm run test`.
- [x] 15.2 The entry "6": to the data of a backup file it adds no keys (decision 36). In
  [migrations-main.js](/addon/src/js/migrations-main.js#L55):
  - the filling of the data with the list of the values of 6.0 ([migrations-main.js:138](/addon/src/js/migrations-main.js#L138)) and
    the filling of a group with the list `exampleGroup` ([migrations-main.js:388](/addon/src/js/migrations-main.js#L388)) do not work
    for a file;
  - the lines that set a key of a group when it does not exist (`iconViewType`, `catchTabContainers`,
    `excludeContainersForReOpen`, `newTabContainer`, `ifDifferentContainerReOpen`, `iconColor`) work for a file
    only when the group holds this key;
  - the id of a group is computed alike for any place: for a group of a file without `iconUrl` or `iconViewType` the values
    the storage and the cloud would have got go into the computation;
  - `discardTabsAfterHide`, `discardExcludeAudioTabs` and `prependTitleToWindow` of a group are derived for a file only
    when the file holds the common setting they come from;
  - the two loops over `hotkeys` go over the list when it exists;
  - the blocks of the default group work when `defaultGroupProps` exists; when it does not, and the data has at least
    one of the six old keys of the default group, the entry creates it;
  - there are no lines with `this.remove.push` ([migrations-main.js:587](/addon/src/js/migrations-main.js#L587));
  - `exportGroupToMainBookmarkFolder` goes into `remove`.

  A new prop [old-data-prop.js](/addon/test/old-data-prop.js) (decision 22): the data of the versions 5.3.1, 5.0.2 and 4.7
  as the storage kept it and a backup wrote it into a file, by the defaults of these versions from the tags; it is named in
  [addon/test/README.md](/addon/test/README.md).

  The tests in `addon-data.test.js`:
  - the requirement "A migration gives a backup file no key it did not hold" of the spec `addon-data`, the scenario with a table —
    a test per row;
  - the scenario "A key the migration made and retired";
  - the scenario "The data of a released version", a test per row of the table;
  - without a scenario, on the real entry: a file with only `version` and `groups` after `migrate` holds only them; a group of
    a file with only `id`, `title` and `tabs` — only them; `tabsToRestore` with a tab of a group that exists stays in
    the data in the format 6; `tabsToRestore` with tabs of groups that do not exist only leaves the data and gets into
    `keysToRemove`.

  That the storage and the cloud get from the entry the same as before the edit is checked by a comparison on a set of old data:
  a copy of the sources before the edit against the sources after, `sandbox/settings-module/migration-before-after-probe.test.js`.

  Check: `node --check`; the tests above; the comparison without differences; `rg "\bthis\b" addon/src/js/migrations-main.js`
  finds only words in comments; `npm run test`.
- [x] 15.3 The docs (decision 36): [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §4 — the entries run in order and each gets
  the data of the previous one, `remove` is removed after each, what to remove from the storage is told by two snapshots of the keys, the function
  of an entry is called without `this`; what an entry must do: to the storage and the cloud it adds every key of the format, to a file it
  adds nothing; the paragraph about the entry "6" and a file of version 5; the second guard, for a file; §6 — a restore writes
  only what the file held, and a key of a group that is not in the file is taken from the local default group.
  Check: the doc has no names of local variables and no line numbers; `rg "every key of the format 6 as well" docs`
  is empty.
- [x] 15.4 The twin of the loop is built the same way as `migrate` (decision 36). In
  [migrateSyncData](/addon/src/js/migration.js#L191): the second argument is the list of the entries, by default
  `syncMigrations`; it puts the version marker on the result of the migration itself; the log of the beginning and the end — as `migrate` has.
  [SyncStorage.get](/addon/src/js/sync/sync-storage.js#L14) writes the result as it is, it puts no marker of its own.
  "Migrated" stays a comparison of the data before and after the entries: the entries of the area run at every read and are not chosen by
  the version. [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §7 — in what the twin is equal to `migrate` and in what it differs.

  The tests in [addon-data.test.js](/addon/test/addon-data.test.js), without a scenario, the inside of `migrateSyncData` on
  training entries: the five rules of the loop, as with `migrate`; the entries run on any version of the area; entries that
  changed nothing give no migration, and the version of the area stays; entries that changed the area give
  a migration with the marker of the version of the add-on; on an empty area and on an area newer than the add-on the entries do not run. Before the code
  eight are red: there is no second argument, the marker is put by the caller.

  Check: `node --check`; the tests above; `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - `node --test sandbox/settings-module/migration-before-after-probe.test.js` — there are no differences;
  - a profile with the data of 5.3.1: after the update the add-on starts, the groups, the tabs and the settings are in place,
    `await browser.storage.local.get()` has no keys of old versions;
  - on the working profile of 6 untick "Upload to the cloud" of the default group, turn off "Show archived
    groups", then restore a backup file of 5.3.1 without the clearing with "General" ticked: the settings of the file
    were restored, "Show archived groups" and the sync settings stayed as they were, the restored groups have
    "Upload to the cloud" unticked;
  - the same file with the clearing: the settings of the file are in place, the rest — as with a new install;
  - a backup file that has only `version` and `groups`: the dialog does not show "General" and "Hotkeys".

## 16. The default group at a restore without the clearing

- [x] 16.1 In [restoreBackup](/addon/src/background.js#L1246), without the clearing and when the backup carries `defaultGroupProps`
  (decision 37 of `design.md`): from the local default group are thrown out the keys held by at least one
  of the restored groups of the backup, and over the rest is laid the default group of the backup. The block stands before
  the groups of the backup are completed to whole ones ([background.js:1303](/addon/src/background.js#L1303)).

  The tests in [addon-data.test.js](/addon/test/addon-data.test.js), the requirement "A restore keeps the parts of the
  default group the backup did not know" of the spec `addon-data`, four scenarios. The backup is the sample of 5.3.1 from
  [old-data-prop.js](/addon/test/old-data-prop.js), it goes through the migration of a file, as on the page. Before the code the first
  three are red: the local default group is replaced whole. The fourth is green before the code too: with the clearing the edit
  changes nothing.

  Check: `node --check`; the tests above; `npm run test`.
- [x] 16.2 The docs (decision 37): [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §6 — the default group at a restore
  without the clearing: what is taken from the backup, what stays local and how it is seen by the groups of the backup; the case without
  groups. Check: the doc has no names of local variables and no line numbers.

- The user's check:
  - `npm run test` — all the tests are green;
  - on a profile of 6 untick "Upload to the cloud" of the default group and give it a color; restore a backup file of
    5.3.1 without the clearing, with "General" and at least one group: the default group has "Upload to the cloud" unticked, and
    the color is the one the default group had in the backup; if it was not set in 5, the color set on the profile of 6
    is reset;
  - the same, unticking all the groups in the dialog: "Upload to the cloud" is unticked, the color stayed the one set on the profile of 6.

## 17. Foreign data of an older format: only the local data gives keys

- [x] 17.1 The tests of the states of the migration, before the code (decisions 22 and 38 of `design.md`). The states of the data may be thought up by
  agents, reading only; the assistant rechecks each by the spec and the code.
  - A new prop [migration-entries-prop.js](/addon/test/migration-entries-prop.js): three training entries "4",
    "5" and "6" on real keys of the format 6 and a training history of these keys. The entries take the place of the entries of
    the add-on by a replacement of the content of the list of [migrations-main.js](/addon/src/js/migrations-main.js) in the context of a test.
    The data of the formats `3.0`, `4.0` and `5.0` the prop gets by converting back the data the add-on itself created.
    The cases of the history, one per setting and one per key of a group:

    | Case | A setting | A key of a group |
    | - | - | - |
    | was always there | `closePopupAfterChangeGroup` | `title` |
    | appeared in "4" | `colorScheme` | — |
    | appeared in "4", renamed in "6" | `bookmarksParent` → `defaultBookmarksParent` | `sticky` → `isSticky` |
    | appeared in "4" as a string, became a list in "5" | `contextMenuGroup` | — |
    | appeared in "6" | `contextMenuTab` | `iconViewType` |
    | renamed in "5" | `closePopupAfterSelect` → `closePopupAfterSelectTab` | `prependTitle` → `prependTitleToWindow` |
    | changed the kind of its value in "5" | `openGroupAfterChange`: `'yes'`/`'no'` → `true`/`false` | `muteTabsWhenGroupCloseAndRestoreWhenOpen`, the same way |
    | removed in "5" | `legacyOption` | `legacyGroupKey` |
    | removed in "5" as a width in pixels, introduced anew in "6" as a switch | `fullPopupWidth` | — |

    The value an entry gives to the storage, the value of a new install and the local value differ in the tests:
    the value shows where it was taken from.
  - A new [migration.test.js](/addon/test/migration.test.js), tests without a scenario, the name says what happens and
    what is expected:
    - `migrate` on the training entries: for a file and the cloud the result is one and the same and holds only what the data
      held, in the names of the format of the add-on; the storage gets the values of the entries; the data of every version — `3.0`,
      `4.0`, `5.0`, of the format of the add-on, newer than the add-on, without a version — for every place;
    - a start on a storage of `3.0`, `4.0` and `5.0`: exactly the keys of the data of a new install, a key that was not there has
      the value of the entry in the form of the format of the add-on, the values of the user are kept and converted, the old keys are removed from
      the storage, a group holds exactly the keys of a group the add-on creates; the second start writes nothing;
      an entry that forgot a key stops the start;
    - a restore of a file of `3.0`, `4.0` and `5.0`, without the clearing and with the clearing: a setting the file held, under
      its own and under an older name; a setting the file did not hold stays as it was locally, and with the clearing
      gets the value of a new install; a key of a group the file did not hold — from the local default
      group; the default group with the groups of the file and without them; the removed keys do not get into the storage;
    - a sync with a gist of `3.0`, `4.0` and `5.0`, trusting the cloud and the local data: a setting the gist
      held — by the trust; one it did not hold — stays as it was locally and goes into the gist; the same for a key of
      a group on both sides; a group only in the gist gets a key like a new local group; a group only
      local; the default group; a gist without groups; a stub as the first record of the gist stands in its place and
      is not counted as a group; the removed keys leave the gist; after the sync the gist is of the format of the add-on, and the second sync
      uploads nothing and writes nothing locally.
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js): the scenarios of the requirement "What an older cloud did not hold
    comes from the local data" of the spec `cloud-sync`, "A setting an older cloud did not hold" — a test for each
    trust; the scenario "A cloud with a local-only setting" by the new THEN: the local path did not change, the sync
    uploaded nothing; the scenario "An older cloud lacks the default group" of the requirement "Damaged cloud data stops
    the sync". A gist of an older format is the one uploaded by the first sync, with `version` `5.3` and without the key needed.
  - [addon-data.test.js](/addon/test/addon-data.test.js): the scenario "A group of old data", a test per row
    of the table of versions; the guards of foreign data get the cloud: a cloud with only `version` and `groups` and a group of a cloud
    with only `id`, `title` and `tabs` after `migrate` hold only them; the test of the samples of a file checks the same for
    the cloud.
  - [addon/test/README.md](/addon/test/README.md): the new test file and the new prop.

  Check: `node --check` of the new files; the tests run. Which of them are red before the code is task 17.3.

  An agent thought up states too. Taken are: a key removed by one entry and introduced anew by a later one;
  a restore of groups alone, without the clearing and with it; a gist that differs from the local data only by what it did not hold;
  a gist with one record without tabs; a local-only setting in a gist of an older format. Not taken are: a restore
  of a revision of the gist (the prop of the gist holds no revisions), a downloaded gist as a file (the test does not load the page), two
  profiles on one gist.
- [x] 17.2 The check of the tests of task 17.1 by an agent, reading only. The agent reads the specs `addon-data` and `cloud-sync`,
  decisions 22, 36, 37 and 38 of `design.md`, the code of the migration, the restore and the sync and the tests of task 17.1 and answers
  four questions:
  - which state of the data is not covered;
  - which test checks something other than its name says;
  - which expectation is derived from the code and not from the rule;
  - which test stays green with any code.

  The assistant rechecks every remark by the spec and the code. A test is edited only when the remark is logically
  right; the rejected remarks are named by a line under the task, with the reason.

  Taken into the tests:
  - the training history had no key of a group that a late entry introduces, and the formats `4.0` and `5.0` had no
    key of a group they did not hold: `iconViewType` is now introduced by "6";
  - a group only local, with each trust;
  - what a restore wrote the test takes by the writes after its message, not by the last write;
  - the write of the whole data at the start is compared by the keys;
  - in the scenario "A group of an older cloud the local data does not have" the local group has "sticky" unticked: the key
    can come only from the default group;
  - the names of the tests of trusting the local data, of a gist with one record without tabs and of the second sync say what the
    test checks;
  - a run before the code with entries that give keys to the gist: task 17.3.

  Rejected:
  - "the filling in only for a migrated gist is not checked for the keys of the groups": the spec promises nothing about a gist
    of the format of the add-on in which a group lacks a key — it is a gist edited by hand;
  - "the tests of the block `migrate` check properties of the entries of the test themselves": the block checks the prop and the loop of the entries, on
    them stand the tests of the flows, and the name of the block says so;
  - "the cloud is equal to the file — an expectation from the same `migrate`": that is the rule itself, the conversion is one for both places;
    the values of a file are checked by the tests of the restore;
  - "set the values apart so that each tells its source": a switch has two values. Every pair of the sides
    is told apart by a key with a string or a list, the header of the prop says so.
- [x] 17.3 A run before the code: `npm run test`. Under the task — which tests are red and what each waits for. A test of a new
  behavior that is green before the code is dealt with before the code ("Common to the groups"). The tests of a behavior the group does
  not change are green.

  Before the code: 926 tests, 888 green, 38 red.
  - `migration.test.js`, 25 tests of the block "The sync with a gist of an older format". The sync stops at
    the check of completeness of the gist: the entries of the test give no keys to the gist, and `syncData` does not take them from the local data yet. To
    see that the checks of the values fail too, the block was run once with entries that give keys to the gist,
    as the entry "6" does now. 19 are red: all the tests of trusting the cloud, the next sync, a stub as the first record, a gist
    without groups, a gist that differs only by what it did not hold, a local-only setting in the gist. 6 are green: three tests
    of trusting the local data (the local value is put into the gist by the merge itself, the test guards that the sync passes with this
    trust), a gist with one record without tabs and two tests of a group that is only local (a behavior
    the group does not change).
  - `cloud-sync.test.js`, 8 tests. Five scenarios of the requirement "What an older cloud did not hold comes from the
    local data" and "A setting an older cloud did not hold: the cloud trusted": the entry "6" gives the gist a key with its
    own value. "A cloud with a local-only setting": the sync takes the setting out and uploads the gist. "An older
    cloud lacks the default group": the entry gives the gist an empty default group, and the sync passes.
  - `addon-data.test.js`, 5 guards of the cloud: the entry "6" adds keys to the cloud.

  The tests green before the code that were written in task 17.1:
  - "A setting an older cloud did not hold: the local data trusted" is green by its nature: when the local
    data is trusted the merge puts the value into the gist. It is a row of the scenario;
  - "A setting an older cloud held", "A setting an older cloud held under an older name", "A group of old
    data" and the blocks of `migrate`, the start and the restore in `migration.test.js` check a behavior the group
    does not change: they guard it for the next majors.
- [x] 17.4 The code (decisions 29, 31, 37 and 38 of `design.md`):
  - [migrations-main.js](/addon/src/js/migrations-main.js#L56), the entry "6": there is no flag `addsKeys`
    ([migrations-main.js:60](/addon/src/js/migrations-main.js#L60)). The filling of the data with the list of the values of 6.0
    ([migrations-main.js:141](/addon/src/js/migrations-main.js#L141)) and the filling of a group with the list `exampleGroup`
    ([migrations-main.js:405](/addon/src/js/migrations-main.js#L405)) run on `isStorage`. The color of a group
    ([migrations-main.js:573](/addon/src/js/migrations-main.js#L573)) — on `isStorage` or when the group holds the
    key. Eight conditions of the conversion of a key of a group lose `addsKeys ||`: `iconViewType`, `catchTabContainers`,
    `newTabContainer`, `ifDifferentContainerReOpen`, `excludeContainersForReOpen`, `discardTabsAfterHide`,
    `discardExcludeAudioTabs`, `prependTitleToWindow`;
  - [groups.js](/addon/src/js/groups.js): a new `getMissingDefaultGroupProps(groups, defaultGroupProps)` next to
    [create](/addon/src/js/groups.js#L414) — the properties of the default group whose keys the first group of
    the list does not have; the list is empty — all;
  - [restoreBackup](/addon/src/background.js#L1246): the block of the default group
    ([background.js:1272](/addon/src/background.js#L1272)) calls this function and lays the default group of the backup
    over it;
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js): the first gist
    ([cloud.js:247](/addon/src/js/sync/cloud/cloud.js#L247)) is gathered from the keys `CLOUD_DATA_KEYS` and
    `containers`. From [syncData](/addon/src/js/sync/cloud/cloud.js#L396) goes away the block `deviceKeysInCloud`
    ([cloud.js:417](/addon/src/js/sync/cloud/cloud.js#L417)), `changes.cloud` starts with
    `resultMigrate.migrated`; the list of the settings over which
    [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1073) goes becomes a constant of the module; a migrated gist
    gets the settings by it from a new `addMissingSettings` before
    [assertCloudKeys](/addon/src/js/sync/cloud/cloud.js#L463) and the keys of the groups from a new `addMissingGroupKeys` after
    [mapContainers](/addon/src/js/sync/cloud/cloud.js#L1148);
    [insertGroupStubs](/addon/src/js/sync/cloud/cloud.js#L897) comes after it.

  That the storage and a backup file get from the entry "6" the same as before the edit, and the cloud the same as a file,
  is checked by a comparison on a set of old data: `sandbox/settings-module/migration-before-after-17-probe.test.js`,
  a copy of the sources before the edit `sandbox/settings-module/src-before-17/` against the sources after.

  Check: `node --check`; the tests of task 17.1 are green; the comparison without differences;
  `rg "addsKeys|deviceKeysInCloud" addon/src` is empty; `npm run test`.
- [x] 17.5 The docs (decision 38):
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md): §1 — the data of the gist: an entry adds no keys, a gist of an older format
    takes from the local data what it did not hold, the local-only settings do not get into the gist and are not taken
    out of it; §4
    — an entry divides the data into its own and foreign, the table of the place, "what an entry must do", the guards; §6 — the default
    group: the first group, one function for the restore and the sync; §8 — the entry of the gist;
  - [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6: the completeness of the data of the gist before the merge — after
    a gist of an older format has taken from the local data the settings it did not hold;
  - [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md): §6 — the keys of a group the gist did not hold,
    `uploadToCloud` among them, and the local-only settings; §7, "The data of the gist", — the steps by the new order;
  - [addon/test/README.md](/addon/test/README.md) is compared with the tests of task 17.1.

  Check: the docs have no names of local variables and no line numbers;
  `rg "holds one loses it|those the migration gave" docs` is empty.

- The user's check:
  - `npm run test` — all the tests are green;
  - `node --test sandbox/settings-module/migration-before-after-17-probe.test.js` — there are no differences: the storage and
    a file get from the entry "6" the same as before the group, the cloud — the same as a file;
  - an ordinary sync of two profiles passes as before;
  - a profile with the data of 5.3.1: after the update the add-on starts, the groups, the tabs and the settings are in place;
  - delete the file of the gist and run a sync — the new gist has no keys `autoBackup…` and `sync…`;
  - write `"autoBackupFilePath": "other"` into the gist by hand, run a sync that trusts the cloud — the local backup
    path did not change, the key stayed in the gist;
  - turn off "Show archived groups"; in the gist put `"version": "5.3"` by hand and remove the key
    `showArchivedGroups`; a sync that trusts the cloud — the setting stayed off, the gist has the version of the add-on and
    `"showArchivedGroups": false`;
  - make a group "sticky"; in the gist put `"version": "5.3"` by hand and remove the key `isSticky`
    from the record of this group; a sync that trusts the cloud — the group stayed sticky, its record in the gist has `"isSticky": true`;
  - remove the key `colorScheme` by hand from a gist of the format of the add-on, run a sync — the error "GitHub Gist backup has
    incorrect data", as before;
  - restore a backup file of 5.3.1 without the clearing, with "General" and a group, having unticked before that "Upload to
    the cloud" of the default group: it is unticked for the default group, for the restored group too.

## 18. The sync: one function per subject

- [x] 18.1 The code (decisions 8, 31 and 38 of `design.md`). In [cloud.js](/addon/src/js/sync/cloud/cloud.js):
  - [syncData](/addon/src/js/sync/cloud/cloud.js#L403): the error of the migration is thrown by one branch; the check of completeness is
    a bare block in the function itself, and it knows the format of the gist: a migrated gist must have `NON_OPTION_KEYS` and
    `defaultGroupProps`, a gist of the format of the add-on — `CLOUD_DATA_KEYS`;
    [insertGroupStubs](/addon/src/js/sync/cloud/cloud.js#L936) comes right after the check, before
    [mapContainers](/addon/src/js/sync/cloud/cloud.js#L1183); then four functions in a row: `syncOptions`, the new
    `syncDefaultGroup`, `syncGroups`, `syncContainers`;
  - [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1112): the list of the settings of the cloud is its local constant; at
    the beginning of the loop a setting that is not in the data of the gist gets the local value, and the loop goes on without
    a comparison; the call of [assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1053) for the default group goes away;
  - a new `syncDefaultGroup` next to `syncOptions`: the default group of a migrated gist gets the local
    keys the first group of the gist does not have
    ([getMissingDefaultGroupProps](/addon/src/js/groups.js#L456)), the stubs do not count
    ([isStub](/addon/src/js/sync/cloud/cloud.js#L917)); then `assignGroupKeys`;
  - [syncGroups](/addon/src/js/sync/cloud/cloud.js#L510): in the first block of the function a record of a group of the gist, the stubs
    aside, gets the keys it does not have — from the local group with the same id, and without such one — like a new
    local group;
  - gone are [assertCloudKeys](/addon/src/js/sync/cloud/cloud.js#L470),
    [addMissingSettings](/addon/src/js/sync/cloud/cloud.js#L479),
    [addMissingGroupKeys](/addon/src/js/sync/cloud/cloud.js#L488) and the constant of the module `CLOUD_OPTION_KEYS`
    ([cloud.js:50](/addon/src/js/sync/cloud/cloud.js#L50)).

  The tests are neither edited nor written: the behavior is the same, it is guarded by
  [cloud-sync.test.js](/addon/test/cloud-sync.test.js) and [migration.test.js](/addon/test/migration.test.js).
  One case changes, and no test covers it: the spec is silent about it (task 17.2, "Rejected"). A gist of the format
  of the add-on, from the record of a group of which a key was erased by hand, gets it from the local data; before, when the cloud was trusted,
  `undefined` was written into the local group.

  Check: `node --check`; `rg "assertCloudKeys|addMissingSettings|addMissingGroupKeys|CLOUD_OPTION_KEYS" addon/src`
  finds only the local constant in `syncOptions`; `npm run test` — the tests are the same and green.
- [x] 18.2 The docs (decisions 8, 31 and 38):
  - [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md): §6 — the gist takes from the local data in the merge; §7, "The
    data of the gist", — the steps of the preparation of the data of the gist: the check of completeness by the format of the gist, the stubs, the common names
    of the containers; a setting, a key of the default group and a key of a group are taken in the merge of their subject;
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md): §1 — the data of the gist: what a gist of each format must hold and the order
    "the settings, the default group, the groups"; §4 — the gist takes from the local data in the merge, and what of it asks
    "the gist is migrated"; §8 — the entry of the gist;
  - [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6: the merge of the settings and a setting a gist of an older
    format does not have.

  Check: the docs have no names of local variables and no line numbers;
  `rg "after a gist of an older format has taken|After the settings every key" docs` is empty.
- [x] 18.3 The write of a local value into the data of the gist marks the upload (decision 38 of `design.md`, a finding of
  `proposal.md`). In [cloud.js](/addon/src/js/sync/cloud/cloud.js) `changes.cloud = true` comes next to every
  place where the merge puts a local value into the data of the gist: a key of the record of a group
  ([cloud.js:490](/addon/src/js/sync/cloud/cloud.js#L490)), a setting
  ([cloud.js:1104](/addon/src/js/sync/cloud/cloud.js#L1104)) and the keys of the default group
  ([cloud.js:1130](/addon/src/js/sync/cloud/cloud.js#L1130)).
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, "The data of the gist", — such a write marks
  the gist as changed, and the same sync uploads it.

  The tests in [cloud-sync.test.js](/addon/test/cloud-sync.test.js), without a scenario, the last group "The inside of the
  sync". A gist of the format of the add-on from whose record of a group a key is erased, as a hand does it:
  - `isSticky` is erased, the cloud is trusted: the local group stayed sticky, the record in the gist holds
    `isSticky: true`, and it was uploaded by this same sync;
  - the last key of the record is erased, a test for each trust: the record in the gist holds the key after this same sync.
    The last key, brought back, takes its former place, and the comparison of the records by text sees no difference.

  Before the code all three are red. The header of the file names the group of tests without a scenario. The marks of a setting and of the default
  group cannot be told by a test: only a migrated gist gets to them, and its sync uploads anyway.

  Check: `node --check`; the tests above; `npm run test`.
- [x] 18.4 A local value for the data of the gist is copied by `structuredClone`, not by `JSON.clone` (decision 38 of
  `design.md`, the developer): a key of the record of a group in the block of [syncGroups](/addon/src/js/sync/cloud/cloud.js#L490) and
  a setting in the loop of [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1105). The result is the same: the probe
  `sandbox/settings-module/clone-probe.test.js` compared both ways on every setting of the cloud and every key of
  a group, there are no differences. Check: `node --check`; `npm run test`.
- [x] 18.5 The other copies in [cloud.js](/addon/src/js/sync/cloud/cloud.js) are `structuredClone` too (a finding of
  `proposal.md`, the developer): all the data of the gist at the end of [syncData](/addon/src/js/sync/cloud/cloud.js#L457), a new
  local group from a record of the gist ([cloud.js:654](/addon/src/js/sync/cloud/cloud.js#L654)), the merged sub-groups
  in [mergeSubGroups](/addon/src/js/sync/cloud/cloud.js#L1030) and a record of the gist from a local group in
  `prepareCloudGroup` ([cloud.js:572](/addon/src/js/sync/cloud/cloud.js#L572)). The last one is copied whole,
  `structuredClone(localGroup)`: the copy without the tabs, `structuredClone({...localGroup, tabs: []})`, the developer
  turned back into a copy of the whole group. `JSON` from `json.js` stays in the module for the comparisons by text.

  No tests are written: the result is the same. Checked by a temporary gauge in these four places, which computed both clones
  and compared them key by key, with the order of keys: the whole set of tests and the probe
  `sandbox/settings-module/clone-sites-probe.test.js` (tabs, a sub-group, an archive, a group only in the gist) — 244
  calls, there is one difference, inside the tabs, which are replaced right there: a live tab has the key `isArticle` with
  the value `undefined`. `structuredClone` did not throw once.

  Check: `node --check`; `rg "JSON\.clone" addon/src/js/sync/cloud/cloud.js` is empty; `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - an ordinary sync of two profiles passes as before;
  - turn off "Show archived groups"; in the gist put `"version": "5.3"` by hand and remove the key
    `showArchivedGroups`; a sync that trusts the cloud — the setting stayed off, the gist has the version of the add-on and
    `"showArchivedGroups": false`;
  - make a group "sticky"; in the gist put `"version": "5.3"` by hand and remove the key `isSticky`
    from the record of this group; a sync that trusts the cloud — the group stayed sticky, its record in the gist has `"isSticky": true`;
  - remove the key `colorScheme` by hand from a gist of the format of the add-on, run a sync — the error "GitHub Gist backup has
    incorrect data", as before;
  - remove the key `defaultGroupProps` from the gist by hand, leaving the version of the add-on, then putting `"version": "5.3"`, —
    both times the same error;
  - make a group "sticky"; in a gist of the format of the add-on remove by hand the key `isSticky` from the record of this group; a sync —
    the group stayed sticky, its record in the gist has `"isSticky": true` again;
  - a group with tabs on two profiles: add a tab on the second, a sync on the first — the tab appeared;
    archive the group on the second, a sync on the first — its tabs were closed (the copies in the sync, task 18.5).

## 19. `local` instead of `device`

The group changes only names and words (a finding of `proposal.md`, the developer): the behavior is the same. It edits what the
tasks of groups 10 and 15–18 named: the constant `DEVICE_OPTION_KEYS`, the term and the names of the requirements and the scenarios of the specs, the names
in the tests. Every place is edited by hand, by the meaning around it: the word `device` stays where one of
several devices of the user is meant.

- [x] 19.1 The code:
  - [constants.js](/addon/src/js/constants.js): `DEVICE_OPTION_KEYS` → `LOCAL_ONLY_OPTION_KEYS`;
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js): the name of the constant in `syncOptions`; `deviceGroup` → `localGroup` in
    the block of [syncGroups](/addon/src/js/sync/cloud/cloud.js#L475); the comments of this block, of `syncOptions`,
    `syncDefaultGroup` and of the first gist — "local data", "local group", "local-only setting".

  Check: `node --check`; `rg -i "device" addon/src/js/sync addon/src/js/constants.js` finds only "another
  device" and `stubRemovedByOtherDevice`; `npm run test`.
- [x] 19.2 The specs `addon-data` and `cloud-sync`:
  - the term "settings of the device" → "local-only settings", in the table of terms of `addon-data` and everywhere it
    is named;
  - the requirement "The settings of the device stay on the device" → "The local-only settings stay local", its
    scenario "A cloud with a setting of the device" → "A cloud with a local-only setting";
  - the requirement "What an older cloud did not hold comes from the device" → "… comes from the local data", its
    scenario "A group of an older cloud the device does not have" → "… the local data does not have";
  - in the descriptions and the scenarios: "the default group of the device" → "the local default group", "on the device" →
    "locally", "the device has" → "the local data has".

  Check: `openspec validate settings-module --type change --strict` prints one line; the description of every
  requirement is not longer than 500 characters; `rg -i "device" openspec/changes/settings-module/specs` finds only "each
  device", "another device" and "this device".
- [x] 19.3 The tests, by the new names of the specs and the code:
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js): the names of the groups and the tests by the names of the requirements and the scenarios;
    `deviceSettingsOf` → `localOnlySettingsOf`, `groupOfDeviceId` → `localGroupId`, `defaultGroupOfDevice` and
    `defaultGroupOfCloud` → `localDefaultGroup` and `cloudDefaultGroup`, `groupOfDevice` and `recordOfCloud` →
    `localGroup` and `cloudRecord`;
  - [migration.test.js](/addon/test/migration.test.js): `DEVICE_SETTINGS`, `DEVICE_GROUP_PROPS`,
    `DEVICE_DEFAULT_GROUP` → `LOCAL_…`; `startDevice`, `startDeviceWithGroup` → `startAddon`,
    `startAddonWithGroup`; `groupOnlyOnDevice` → `groupOnlyLocal`; the titles of the groups of the test `'The local group'` and
    `'Only local'`; the names of the tests and the comments. `putGistOfAnotherDevice` stays: it is another device;
  - [addon-data.test.js](/addon/test/addon-data.test.js): `deviceSettingKeys` → `localOnlySettingKeys`,
    `defaultGroupOfDevice` and `defaultGroupOfBackup` → `localDefaultGroup` and `backupDefaultGroup`;
  - [migration-entries-prop.js](/addon/test/migration-entries-prop.js) and
    [addon/test/README.md](/addon/test/README.md): the words in a comment and in the description.

  Check: `node --check`; `npm run test` — the tests are the same and green; every scenario of the specs without `(manual)` has
  a test with its name.
- [x] 19.4 The docs and the rule:
  - [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md): §1 — a new row "Local" in the table of terms: what
    is called `local`, where `device` stays and what `local-only` is; §6 and §7 — the words;
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1, §4, §6 and §8, [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6 —
    the words and the name of the constant.

  Check: `rg -i "of the device|on the device|the device (has|answers)" docs` is empty.
- [x] 19.5 The artifacts of the change: `proposal.md`, `design.md` and `tasks.md` — `устройство` in the sense of the local
  side becomes `локальный`, `настройки устройства` — `только-локальные настройки`, the names of the requirements,
  the scenarios and the constant are new. Check: `rg "устройств" openspec/changes/settings-module` finds only
  the places where one of several devices is meant.

- The user's check:
  - `npm run test` — all the tests are green;
  - `rg -i "device" addon/src/js addon/test docs/DESIGN-CLOUD-UPLOAD.md docs/DESIGN-DATA.md` — every place
    speaks of another device, of every device or of this device among the others;
  - an ordinary sync of two profiles passes as before; on the second profile the path of the auto-backup and the sync settings are its own
    after a sync too (the local-only settings).

## 20. A manifest from a test in the stub

The group edits only the stub (decision 39 of `design.md`, a finding of `proposal.md`): the code of the add-on and the tests in `addon/test/`
do not change and stay green.

- [x] 20.1 The tests, before the code. In [browser-stub.test.js](/browser-stub/browser-stub.test.js):
  - five scenarios of the requirement "A launch changes keys of the manifest" of the spec `test-browser`, a test is named by the name
    of its scenario;
  - without a scenario: an edit of the object passed to `launch` does not change `runtime.getManifest()` after the call, a key
    of the file is replaced whole, and the next profile without the option reads the version of the file; a temporary add-on with a changed
    version names it in `previousVersion` of the event `runtime.onInstalled`, at the start and after a reload;
  - the tests of `host-addon.test.js` and `all-urls-addon.test.js` move here as they are and set the permissions by the option
    `manifest`.

  A run before the code: red are all the new and all the moved tests, `launch` refuses the key `manifest`. The scenario "A
  manifest option that is not an object" is green before the code for the same reason; a check of the form of the value it
  becomes when the key appears.

  Before the code: `browser-stub.test.js` has 547 tests, 536 green, 11 red — four scenarios, two tests without
  a scenario and five moved ones.
- [x] 20.2 The code in [browser-stub.js](/browser-stub/browser-stub.js) (decision 39):
  - `LAUNCH_RULES`: the key `manifest`, an object, empty by default;
  - `readManifestFile` puts the keys of the test over the file and removes a key with the value `null`;
    [createAddon](/browser-stub/browser-stub.js#L1391) gives it the option;
  - [createFetch](/browser-stub/browser-stub.js#L751): `/manifest.json` of a profile with a changed manifest is the text of
    the changed manifest;
  - the header of the file names the option.

  Deleted are `browser-stub/host-addon.test.js`, `browser-stub/all-urls-addon.test.js` and the folders
  `browser-stub/fixtures/host-addon/` and `browser-stub/fixtures/all-urls-addon/`.

  Check: `node --check`; the tests of task 20.1 are green; `npm run test`.
- [x] 20.3 The docs: [browser-stub/README.md](/browser-stub/README.md) — the line `manifest` in the table of `launch`,
  `profile.addon` and `fetch` in "Contexts", the list of the test files at the beginning. Check:
  `rg "host-addon|all-urls-addon" browser-stub openspec/specs docs` is empty;
  `openspec validate settings-module --type change --strict` prints one line.
- [x] 20.4 The two folders of the check of the locales are replaced by the option (decision 39). There is no code, only the tests change:
  - [browser-stub.test.js](/browser-stub/browser-stub.test.js): the test of the refusal of `launch` of a manifest the browser
    does not install calls `launch(t, {manifest: {default_locale: null}})` in its own process; `empty-locales-addon` it
    still runs in a separate process;
  - [bare-addon.test.js](/browser-stub/bare-addon.test.js): a new test, `launch(t, {manifest: {default_locale: 'en'}})`
    throws "`default_locale` without its folder";
  - deleted are the folders `browser-stub/fixtures/no-default-locale-addon/` and
    `browser-stub/fixtures/no-locales-folder-addon/`.

  Before the edit it was checked by a probe in four processes: the option over `sample-addon` and over `bare-addon` gives word for word the same
  texts of the refusal as the folders being deleted.

  Check: `node --check`; `rg "no-default-locale|no-locales-folder" browser-stub openspec/specs docs` is empty;
  `npm run test`.
- [x] 20.5 The edits by the check of the group by an agent, reading only; the assistant rechecked every finding by the code and by
  a probe (decision 39):
  - [createFetch](/browser-stub/browser-stub.js#L760) gives the changed manifest as bytes, not as a string: the answer
    comes without a `Content-Type` of its own, like a file from the disk; the comment above the function names the changed manifest;
  - the test "the stub does not hold the object of the test" read `runtime.getManifest()`, which is built at the launch and would not see an edit
    of the object without the copy either. Now after the edit it reads `fetch('/manifest.json')`, checks that a key
    passed as `null` is not in the given file, and compares the headers of the answer with the answer of a profile without the option;
  - the moved tests of the host permissions remove `content_scripts` from the manifest: the scene is equal to the deleted folders;
  - `pageKeysOf` and `PAGE_KEYS` are one for both blocks of the tests of the host permissions;
  - [browser-stub/README.md](/browser-stub/README.md), the introduction: `empty-locales-addon` has no test file of its own.

  Before the code one test is red: the headers of the answers differ. The other edits of the tests do not change the behavior.

  Check: `node --check`; `npm run test`.
- [x] 20.6 An import with attributes is not modeled and says so (decision 39). In
  [browser-stub.js](/browser-stub/browser-stub.js) the `resolve` hook of the loader, on an import with the attribute `type` in a module
  of the add-on, throws `NotModeledError` with the address and the type. The README: "Contexts", `context.import`, and the list
  of what is not modeled. A test without a scenario in [browser-stub.test.js](/browser-stub/browser-stub.test.js), the module for it
  is the new [imports-json.js](/browser-stub/fixtures/sample-addon/js/imports-json.js). Before the code the test is red: the import
  fails with a `SyntaxError`.

  Check: `node --check`; the test above; `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green, the tests in `addon/test/` did not change.

## 21. The facts of the browser about the order of keys in the storage

The group measures in what order the storage gives the keys. It does not touch the code of the add-on.

- [x] 21.1 A new round [round-50.js](/test-addon/tests/round-50.js) by the rules of
  [BEHAVIOR-NOTATION.md](/docs/BEHAVIOR-NOTATION.md) and of the section "Writing a round" in
  [test-addon/README.md](/test-addon/README.md). For `storage.local`, `storage.session` and `storage.sync`:
  - inside a value: the order of the keys of an object, of a list of objects and of the objects nested in them — as they were written, as
    they came in `newValue` and `oldValue` of the event of the write, as `get` gave them. The cases: a flat object, the same keys
    over it in the reverse order, a key appended to an object that was read, a key removed and assigned anew, names that are numbers,
    groups with tabs in miniature, an object of 40 keys;
  - the top level of an area: the order of the keys in the answer of `get()`, `get(list)` and `get(object of defaults)`, in
    the event of one write of three keys and of one removal;
  - `R50.07`: the same for `storage.local` before a restart of the browser and after.

  The line of the round — in the table "Rounds" of the README and in the list of the tests with a restart, the name of the round — in `ROUNDS` of
  [constants.js](/test-addon/constants.js). Before the launch the round was run on the stub:
  `sandbox/settings-module/round-50-dry-run.test.js`. Check: `node --check`.
- [x] 21.2 (manual) The developer ran the round on Firefox 163, `T.start('round-50')`, and gave the report: 7 tests, without
  differences. By the report:
  - the facts §11–§14 at the end of "Verified facts" of [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md), with the logs of the report, and
    the conclusion in "Conclusions for the add-on";
  - the expectations in the round: every fact is a `t.expect`;
  - the check of the round and of the facts by an agent, reading only. Two findings are confirmed and corrected: an expectation of the order
    of the keys in `oldValue`, which the fact §11 did not have, and a break of a case when its two named orders matched.

  Check: `node --check`; on the stub only five checks of the top level are red, where its model differs from
  the fact §12.

- The user's check:
  - `T.start('round-50')` in the console of the test add-on — all the checks are `OK`, after a restart of the browser and
    `T.continue()` too.
