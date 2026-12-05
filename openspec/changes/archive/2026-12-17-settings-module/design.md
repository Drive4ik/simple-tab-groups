# Design

## Context

The motivation is in `proposal.md`, the section Why. How it is built now:

- The keys of the settings are `ALL_OPTION_KEYS`, the defaults — `DEFAULT_OPTIONS`
  ([constants.js:484](/addon/src/js/constants.js#L484), [constants.js:570](/addon/src/js/constants.js#L570)).
  `NON_OPTION_KEYS` are `version` and `groups`. `Storage.get` puts in the defaults from `DEFAULT_OPTIONS`
  ([storage.js:10](/addon/src/js/storage.js#L10)).
- The background holds `options` ([background.js:61](/addon/src/background.js#L61)) and fills it in `init`
  ([background.js:1631](/addon/src/background.js#L1631)). It writes through [saveOptions](/addon/src/background.js#L1101):
  a selection of the keys, the write, `Object.assign`, the reactions (the hotkeys to the tabs, the alarms, the title of
  the container), the port `options-updated` to the pages. The sync calls it as `backgroundSelf.saveOptions`
  ([cloud.js:271](/addon/src/js/sync/cloud/cloud.js#L271)) inside a turn of the queue `Groups`.
- Writing past `saveOptions` are:
  - [Groups.saveDefault](/addon/src/js/groups.js#L466): from a page by the port and from
    [remove](/addon/src/js/groups.js#L631)
  - [github-gist.vue](/addon/src/options/github-gist.vue#L102): `syncOptionsLocation` together with the token
    and the file name
  - `init` by the whole object ([background.js:1656](/addon/src/background.js#L1656))
  - the migration ([initLocalData](/addon/src/js/migration.js#L127))
  - `restoreBackup` and `clearAddon`, both followed by a reload
- Reading are:
  - a mirror plus an `onStorageChanged` of its own: [tabs.js](/addon/src/js/tabs.js#L564),
    [windows.js](/addon/src/js/windows.js#L537), [sub-groups.js](/addon/src/js/sub-groups.js#L26)
  - a mirror that follows nothing: [containers.js](/addon/src/js/containers.js#L32)
  - following without a mirror: [menus-tab.js](/addon/src/js/menus-tab.js#L171),
    [menus-link.js](/addon/src/js/menus-link.js#L137), [menus-bookmark.js](/addon/src/js/menus-bookmark.js#L176)
  - a fresh read: [groups.js](/addon/src/js/groups.js#L542), [bookmarks.js](/addon/src/js/bookmarks.js#L86),
    [file.js](/addon/src/js/file.js#L158), [cloud.js](/addon/src/js/sync/cloud/cloud.js#L143) and `loadSettings`
    of the menus
- All nine calls of [Storage.isChangedKey](/addon/src/js/storage-utils.js#L51) are about keys of the settings.
  Eight go with `Boolean`, one with `String` ([tabs.js:569](/addon/src/js/tabs.js#L569), `colorScheme`).
  There is no subscriber to a key with an object value today.
- The pages:
  - [options.mixin.js](/addon/src/js/mixins/options.mixin.js#L44) reads `Storage.get` itself.
  - On `options-updated` from the port ([global.mixin.js:14](/addon/src/js/mixins/global.mixin.js#L14)) the mixin
    rereads the keys. It removes the watchers and sets them anew, so that its own write does not come back as
    an echo.
  - After a sync the options page rereads everything once more ([Options.vue:235](/addon/src/options/Options.vue#L235)).
- The shared state of the instances of one module in a context (an instance is an import with another query) lies in
  `self[Symbol.for(…)]` in three places:
  - [queue-core.js:15](/addon/src/js/queue-core.js#L15) and [operations.js:9](/addon/src/js/operations.js#L9)
    build the object synchronously.
  - [containers.js:23](/addon/src/js/containers.js#L23) builds it with an `await` inside, and that is No. 51 of
    `BUGS.md`.
  - The list of subscribers lies in the same shared object, not in an instance: `onChangedListeners` of
    [containers.js:25](/addon/src/js/containers.js#L25), `idleHandlers` of
    [operations.js:11](/addon/src/js/operations.js#L11).

  `listeners.js` holds its two symbols itself: it is shared with the plugins and cannot import modules of
  the add-on.
- The events of the modules go through [broadcast.js](/addon/src/js/broadcast.js). `send({action, ...data})` sends
  a `BroadcastChannel` message to the other contexts and `dispatchMessage` to its own. Every handler of its own
  context gets the same object. The assembly of `on`/`off`/`dispatch` stands on
  [channel-utils.js](/addon/src/js/channel-utils.js).
- The shapes of the messages by the channels:
  - `groups`: `added {group, windowId}`, `updated {group, fullGroup}`, `removed {groupId, windowId}`,
    `loaded {groupId, windowId, addTabs}`, `unloaded {groupId, windowId}`, `updated.all`,
    `saved {needBlockBeforeRequest}`
  - `tabs`: `updated {tabId, changeInfo}`, `updated.group {groupId}`, `updated.unsync {windowId}`,
    `removed {tabId, groupId}`, `removed.unsync {tabId}`
  - `windows`: `opened {windowIds}`, `closed {windowIds}`
  - `cloud`: `sync-start`, `sync-progress {progress}`, `sync-end`/`sync-error`/`sync-finish` with the fields of
    `syncResult`, `sync-ui-request`
  - `containers`: `updated {data}`
  - `debug`: `changed {mode}`

  The fields of a message lie next to `action` everywhere except `containers` (`data`). The differences of the shapes are in
  Findings of `proposal.md`.

The facts of the browser the decision stands on are `BEHAVIOR-STORAGE.md`:

- §1–§2: the first write has `oldValue`, and it is equal to `undefined`. A removal has no `newValue`. A repeat of the same
  value is an event too.
- §4: a page of the add-on gets `storage.onChanged` and `storage.local.onChanged` with the same object
  of the change as the background, for its own write and for another's.
- §5: in the context that writes, `await storage.local.set()` resolves before the events of that
  write, by about 2 ms.
- §6: the events come in the order of the writes in all contexts. The last event names what
  `get` reads.

What `listeners.js` promises under MV3 is `DESIGN-LISTENERS.md` §1: a listener set at the load of
a module wakes the event page. This is not measured and is taken as the support of the whole `listeners.js`.

## Goals / Non-Goals

**Goals:**

- One owner of the settings with a synchronous read in any context.
- The storage is the only channel: a write into it is the message about a change of a setting. No port and no
  broadcast between the contexts. Under MV3 the write wakes the background itself.
- One way to write for the code of the add-on (`save`) and an honest reflection of any write past it.
- A reaction lives next to the thing it changes.
- One form for one kind of things:
  - the shared state of the instances — one module
  - the events of the modules — one assembly and one set of rules of a name and of a message
  - a copy of the message of its own for every handler
- The data of the add-on holds every key of its format in the storage and in a backup file, and in the gist — every one but the
  local-only settings. A default is put in nowhere at a read and is not laid under the data: it is
  needed once, for a new install.
- Data of an older format goes "read, migrated, saved" to the end both in the storage and in the cloud.
- Foreign data of an older format, a backup file and the gist, changes locally only what it held. What its
  format did not know stays as it was locally.

**Non-Goals:**

- The token and the file name of the gist: these are not data of the add-on, reading them with `DEFAULT_SYNC_OPTIONS` stays as it is
  (Findings of `proposal.md`).

- The renaming `options` → `settings` in the names, in the folder of the page and in the key `syncOptionsLocation`.
- A queue around the write of the settings: it is not needed, decision 6.
- `inited` under MV3 (`delete storage.inited` at every load of the background): it is the care of `background.js`, not
  of the settings.
- The differences of the shapes of events not marked in Findings of `proposal.md`.

## Decisions

1. **The events of the storage are handed out by `storage.js` (`Storage.on`, `Storage.off`), not by a subscription inside
   `settings.js`.**
   `storage.js` imports `listeners.js?storage.local.onChanged={"keepAllPending":true,"sharedArgs":true}`.
   Its handler looks, for every key of the event, at the kind of the change as the browser gives it (§1, §2):
   - `oldValue === undefined` → `dispatch({action: 'added.<key>', key, newValue})`.
   - There is no property `newValue` → `dispatch({action: 'removed.<key>', key, oldValue})`.
   - Both exist, a scalar, `oldValue !== newValue` → `dispatch({action: 'changed.<key>', key, oldValue, newValue})`.
     Equal scalars give nothing.
   - Both exist, an object or an array → `changed.<key>` on every write, without a comparison.

   Then go `dispatch({action: 'changed', changes})` and `dispatch({action: 'changed:keys', keys})`.
   They carry exactly the keys for which an event by key went out, of any kind. `changes[key]` does not have the
   side the browser does not have.

   So `Storage.isChangedKey` is taken apart:
   - the kind of the change is in the name of the event
   - the comparison of scalars is here, always: it is cheap, and the browser sends a repeat of the same value on every
     write (§2)
   - the comparison of objects is here as well, but only for a subscriber that asked for it (`skipEqual`, below)
   - the check of the type (`Boolean`, `String`) is removed. Its own writes are typed by the options page, a backup and
     the cloud go through the migration, and the add-on does not defend itself against foreign data (`AGENTS.md`, Foreign data).

   `Storage.on(actions, func, {skipEqual})` and `Storage.off(func, actions)` are built as in
   `broadcast.js`. There is one real subscription to the browser per context.

   **`skipEqual`: a subscriber asks for real changes only.** By default `false`. The value of a key is
   what lies in the storage; a key that is not there has no value (decision 26). With `skipEqual`
   a subscriber is called:
   - on `added.<key>` — always: there was no value, now there is.
   - on `changed.<key>` — when `newValue` differs from `oldValue`. For a scalar this is always so anyway, for
     an object and an array the comparison is by `JSON.stringify`.
   - on `removed.<key>` — always: there was a value, now there is none.
   - on `changed` and `changed:keys` — only with the keys that have really changed by the same rules.
     None has changed — it is not called.

   Without `skipEqual` a subscriber gets all the events, as in the list above: an object — on every write,
   the batch ones — with all the keys of the write.

   The full table "when an event comes, with `skipEqual` and without" is in the spec `storage`, the scenario
   "Every event without skipEqual and with it". It lies in one place: in the spec a test checks it for
   every row, a copy in the doc or in the code nothing would check. `DESIGN-MESSAGES.md` and the header of
   `storage.js` do not repeat the table but name the spec (decision 14).

   Where the comparison is computed. Inside the handling of one event of the browser, at the first need, and once per
   key: the result lies in a variable of that handling and is thrown away together with it. Between events it
   does not live, so it cannot become outdated. If a key has no subscriber with `skipEqual`, the comparison is not
   computed at all. Therefore nobody compares `groups`: nobody is subscribed to them (decision 15).

   ```js
   // storage.js — the handling of one event storage.local.onChanged
   function onChanged(changes) {
       const isChanged = new Map; // key → has it changed; lives only in this call

       const isChangedKey = key => isChanged.getOrInsertComputed(key, () => …); // the comparison by the rules above
       const accepts = key => handler => !handler.prefs.skipEqual || isChangedKey(key);

       for (const key of Object.keys(changes)) {
           // … dispatch(the message of the key, accepts(key))
       }
       // … the batch ones: to a subscriber with skipEqual — only the keys for which isChangedKey(key)
   }
   ```

   The preferences of the subscription:
   - `keepAllPending`: every write is a fact of its own with keys of its own, and `storage.js` gets every one,
     not only the last (`DESIGN-LISTENERS.md` §2). The handler is set at the load of the module, so
     in ordinary life the queue is empty. The promise concerns `storage.js` itself. A subscriber of `Storage.on`
     that subscribed later than an event will not get that event: `Storage.on` does not hold events back.
     Under MV3 the write that woke the background is lost in this way for the reactions subscribed at the end of `init`
     (decision 7).
   - `sharedArgs`: `listeners.js` gives `storage.js` the object of the event without a clone of its own. `storage.js` does not
     edit it, and a copy for every subscriber is made by `dispatch` (decision 10). Without this every write of
     `groups` would cost an extra copy of the groups with the tabs of the archived ones.

   **The end of the subscription: `Storage.unsubscribe()`.** Before a restore of a backup and before the clearing the add-on
   stops hearing the storage. A reload of the add-on follows, and an event that came in
   between could only break something. One way is left without a reload, an error in the middle of
   a restore or a clearing (Risks). `Storage.unsubscribe()` removes the subscription of `storage.js` to
   the event of the browser: it calls `unsubscribe` of the same name of `listeners.js`. After it not a single subscription of
   `Storage.on` fires in this context, and so not a single one of `Settings.on`. The reads and the writes
   of the storage work as before. A repeated call does nothing.

   The name is the same as in `listeners.js` on purpose: there `unsubscribe` already means the end, after it a subscription cannot be
   brought back (`DESIGN-LISTENERS.md` §2). The function has no pair "turn it on again", and there must not be one.

   It is called in two places:
   - in the background — from `removeEvents`, which both `restoreBackup` and `clearAddon` call
   - on a page — from the handler of `lock-addon` in [global.mixin.js](/addon/src/js/mixins/global.mixin.js#L17).
     It is one for the popup, the manager and the options page, the port is closed there by the same message

   The background cannot remove the subscription of a page itself: every page has an instance of `storage.js` of its own. And the clearing
   is started from the options page, which is open at that moment.

   Therefore the shape of the event of `storage.local.clear()` does not matter to the add-on, though it is not measured
   (`BEHAVIOR-STORAGE.md` §1 is about `remove`): the background and the pages with `global.mixin.js` do not hear the event of the clearing.
   Two service pages, [stg-debug.js](/addon/src/help/stg-debug.js) and
   [open-in-container.js](/addon/src/help/open-in-container.js), import `storage.js` without
   `global.mixin.js` and do not get `lock-addon`. They hear the storage until the reload of the add-on, and the shape
   of the event of the clearing is not measured for them.

   The alternative is a subscription in `settings.js`. It would give a second subscription to the same key as soon as
   the next reader of the storage appears.

2. **The mirror repeats the storage, a change is decided by the delta of the event.**
   Where the mirror and the subscription live and when it is set is decision 18. `settings.js` is subscribed to
   `added.<key>` and `changed.<key>` with `skipEqual` (decision 1). It has no comparison of its own: a repeat of an object
   with the same content is cut off by `storage.js`. `settings.js` only completes the shape of its event. On
   every event it got:
   - The mirror gets `newValue`.
   - The old value is `oldValue` of the event. The first write of a key, `added.<key>`, does not have it: there was no value
     before it (decision 27).
   - The key is gathered in `pending[key] = {key, oldValue, newValue}` until the end of the write. Nothing goes to the subscribers
     yet.

   `changed:keys` comes after all the events by the keys of the same write (decision 1). `settings.js`
   listens to it without `skipEqual`, only as the signal "the write is over". With `skipEqual` `storage.js`
   would compare all the keys of the write, `groups` too. If `pending` is not empty, what was gathered goes out: first
   `Settings.on('changed.<key>')` for every key, then `Settings.on('changed', {changes})` and
   `Settings.on('changed:keys', {keys})`, and `pending` empties.
   An empty `pending` is a write without changes of the settings (a write of the groups, for example), and there are no events.

   Why the events of the keys wait for the end of the write. A write of several settings lies in the mirror
   whole by that moment: a handler of one key that reads another key of the same write gets the new value.
   If they were handed out by key as `storage.js` gives them, such a handler would read the old value everywhere
   except the writing context: there `save` puts the whole write into the mirror before the events.

   What `settings.js` does not listen to:
   - `Storage.on('changed')` with the full data. On every write of `groups` it would get a copy of the groups
     it does not need.
   - `removed.<key>`. The add-on removes the keys of the settings only in `clearAddon`: after the background and the pages
     stopped hearing the storage (decision 1), and before a reload. The key of a setting appears together with the
     data of the add-on (decision 25) and is not removed while the add-on works. Therefore `Settings.on` gives only
     `changed`, `changed:keys` and `changed.<key>`: the first write of a key comes as `changed.<key>` without
     an old value.

   `save` writes all the passed keys without comparing them with the mirror, and puts the values into the mirror right
   after `Storage.set`. Without this `get` after `await save()` would give the old for about 2 ms more (§5).
   The event then brings the same value and the delta, and `changed` comes out by it.

   ```js
   // settings.js
   export async function save(changes) {
       // … not an object, unknown keys (decision 4)
       changes = structuredClone(changes); // its own copy: the object of the caller does not get into the mirror

       // … the format of the data (decision 19)
       await Storage.set(changes);       // all the passed keys, without a read of the mirror
       values = {...values, ...changes}; // get right after await save is already new

       return true; // wrote; on a refusal by the format — false (decision 19)
   }
   ```

   `save` takes its own copy of what was passed at once: it is the copy that goes into the storage and into the mirror, not the object of the caller.
   `saveOptions` does the same today ([background.js:1113](/addon/src/background.js#L1113)). A page
   gives live Vue objects to `save`: `options.browserSettings`
   ([Options.vue:273](/addon/src/options/Options.vue#L273)) and the rows of the draft of the hotkeys (decision 12). Without the copy
   the mirror would refer to an object the user is editing on the screen, and the deep freeze (decision 5)
   would freeze the object of the page.

   Why without a comparison. A comparison with the mirror before a write is "read, compared, wrote" without
   a queue, and it gives two races:
   - Inside a context. `save({x: false})` and at once `save({x: true})` with `x = true`: the second one still sees
     `true` in the mirror, takes it for "the same" and does not write. `false` is left in the storage.
   - Between contexts. Page B wrote `x: false`, the event is still on its way to page A. A saves
     `x: true`, its mirror is still `true`, it does not write. `false` is left in the storage.

   Without a comparison both writes go out, and the last one wins (§6). In the writing context the resolution of the second
   write comes after the events of the first one, so the mirror passes through `false`, `false`, `true`, `true`.
   The mirror changes only after a successful write, no rollback is needed.

   "Nothing has changed" is cut off in the subscription: a repeat of a scalar — in `storage.js`, a repeat of an object —
   by `skipEqual` of the subscription of `settings.js` (decision 1). The subscribers of `Settings.on` get nothing for a save of the same
   value. An extra write into the storage costs an event in all contexts, which is
   dropped at once.

   A comparison with the mirror does not suit the decision "it has changed". In the writing context `save` puts the new
   value into the mirror before the event comes (§5). The event and the mirror are then equal, and its own write
   would not give `changed` to its own subscribers. The delta of the event does not know this and gives `changed` in every
   context alike.

   The alternative is a single writer with a broadcast: `save` writes, updates the mirror and sends
   `changed` to the other contexts. A sleeping background does not hear a broadcast, and the pages would have to write through
   a message to the background. The alternative is rejected for the sake of MV3.

   The logger `Settings` writes only the names of the keys, without the values: among the settings there are the backup path and
   the title of the temporary container (decision 17).

3. **`shared-state.js` is one state for all the instances of a module in a context.**
   `sharedState(key, create)` → `(self[Symbol.for('__ext_shared_state__')] ??= new Map).getOrInsertComputed(key, () => create())`.
   - There is one symbol per add-on, the key is the name of the module.
   - `getOrInsertComputed` is native since Firefox 144.
   - `create` is called without arguments. `getOrInsertComputed` would pass it the key, and a load function with
     a parameter would get the name of the module.
   - `create` returns an object or a promise. The promise is put into the `Map` synchronously, and all the
     instances wait for it: `const shared = await sharedState('containers', load)`.

   Neighboring modules with an `await` at the root start at the same time. Therefore the form of `containers.js`
   (`??= {x: await …}`) builds an object of its own for every instance (checked in Node,
   `sandbox/tla-shared-check/`, `BUGS.md` No. 51). The form with a promise does not let this happen.

   `queue-core.js`, `operations.js` and `containers.js` (with `await`) move to `shared-state.js`.
   `settings.js` does not stand on it: it has one instance in a context (decision 4).

   This is not "cross-context". Every context has a `self` of its own, and the background does not share a state with a page.
   It is shared by the instances of one module inside a context. `listeners.js` stays on its own symbols: it is
   shared with the plugins and does not import modules of the add-on.

4. **`save` is called by any code of the add-on: the module has no right to write and no import flags.**
   Everyone imports `settings.js` without a query, so there is one instance of the module in a context. `save` is a function
   of the owner of the settings: it is called by the one who needs to write, in the background and on a page. Under MV3 a page does not
   depend on a live background.

   `save` loudly refuses an argument that is not an object and a key that is not among the settings: the call
   throws and writes not a single key. It is a mistake of the developer (`AGENTS.md`).

   Who writes:
   - the pages: `options.mixin.js`, `default-group.mixin.js`
   - the background: `background.js`, `cloud.js`, `groups.js`

   Who writes the settings is found by a search for `Settings.save(`.

   Rejected:
   - `throw` outside the background. It ties the module to a context and pulls the pages to the port.
   - A right to write by an import flag: `save` works only in the instance `settings.js?can-save`. What is against it:
     - The flag gives no ban: any file can import the module with the flag. It only shows the writers by
       the line of the import, and the same is given by a search for `Settings.save(`.
     - It is not like the flags of the add-on. `cloud.js?can-do-synchronization` is a role of a context: only the background
       imports the module with the flag ([background.js:46](/addon/src/background.js#L46)), and there is one instance in a
       context. `containers.js?add-listeners` changes what an instance does at its load
       ([containers.js:46](/addon/src/js/containers.js#L46)). Both the background and the pages write the settings: the flag would divide
       the files of one context.
     - The module would have two instances in a context, and the mirror, the subscribers and the subscription would go into a shared
       state (decision 3). It is such a pair of instances in `containers.js` that No. 51 of `BUGS.md` cures.

   If the module ever needs an import flag, an edit of one file brings the shared state back:
   the variables of the module (decision 18) will move into an object built by `sharedState('settings', …)`.
   The exports and the callers will not change.

5. **The mirror is frozen, the one who edits takes a copy.**
   `Object.freeze` goes deep at the load and on every new value. A write past `save` fails
   in strict mode. In `save` its copy of what was passed is frozen, not the object of the caller (decision 2).

   `get(key)` and `copy(key)` throw on a key that is not among the settings: an `undefined` given silently
   would hide a typo.

   For code that edits the value in place there is `copy(key)`: the same `get`, but a deep
   unfrozen copy (`structuredClone`). Without a key it gives all the settings. It is taken by:
   - `options.mixin.js`: `this.options = Settings.copy()`. `Options.vue` edits `options.browserSettings`
     in place.
   - The hotkeys editor in `Options.vue`: the draft is a copy of its own `Settings.copy('hotkeys')` (decision 12).
   - `createBackup` and the snapshot of the sync: the settings from `Settings.copy()` instead of `Storage.get()`, both take them
     through [addon-data.js](/addon/src/js/addon-data.js) (decision 23). The merge writes into `localData[key]`.
   - [Groups.getDefaults](/addon/src/js/groups.js#L444): `Settings.copy('defaultGroupProps')`. The callers
     take its result for their own. [removeRefs](/addon/src/js/groups.js#L642) removes from it the reference to
     the group being removed, and [Groups.create](/addon/src/js/groups.js#L403) lays its nested arrays out
     over the new group.

   `Storage.get` puts no defaults in at all (decision 26).

   The price is a clone of a small object per page, per change and per snapshot.

   The alternative is to keep in mind where a value is edited and to clone by hand. The developer called
   it unbearable.

6. **There is no queue.**
   Why it is not needed:
   - The keys of the settings are atomic and are written whole.
   - `storage.local.set` of different keys does not conflict.
   - If one key is written from two places, the last write wins. Both wanted their own.
   - The mirror is led by the events in the order of the writes (§6), so without a queue it does not diverge from the storage.

   A queue would protect the order of `Object.assign` after `await set`, and that is no more.

   There are two places of "read, changed, wrote" over the settings, and neither needs a queue around `save`:
   - The merge of the sync. It lasts the whole sync, and a queue would not protect it. It is protected by decision 8.
   - [Groups.remove](/addon/src/js/groups.js#L573) and `defaultGroupProps`: the removal takes the reference to the removed
     group out of the default group and writes the object whole. Today it reads it at the beginning of the turn
     ([groups.js:603](/addon/src/js/groups.js#L603)), before the tabs are closed, and an edit of the default group
     from the options page in these seconds is overwritten. The read comes right before the loop over `removedGroups`
     ([groups.js:620](/addon/src/js/groups.js#L620)): it is there that the object is needed. It is synchronous
     (`Groups.getDefaults` on `Settings.copy`, decision 5), and only one save of the groups is left before the write.

7. **The reactions are next to the thing.**
   - `background.js`, in `addEvents`/`removeEvents`, like the other listeners of the background (`clearAddon` removes
     them before `Storage.clear`). `removeEvents` at its end calls `Storage.unsubscribe()` (decision 1):
     - `changed.hotkeys` → `update-hotkeys` to the tabs
     - `changed.autoBackupEnable|autoBackupIntervalKey|autoBackupIntervalValue` → `resetLocalBackupAlarm`
     - `changed.syncEnable|syncIntervalKey|syncIntervalValue` → `resetSyncAlarm`. `syncOptionsLocation`
       leaves the list: `resetSyncAlarm` does not read it.
     - `changed.browserSettings` → `BrowserSettings.set(newValue)` if there is the permission. Today
       a value from a sync (`browserSettings` is not excluded in [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1021))
       goes into the storage and does not get into the browser until a restart of the add-on: the background applies only at
       the start ([background.js:1635](/addon/src/background.js#L1635)) and when the permission is granted
       ([background.js:301](/addon/src/background.js#L301)), and a page puts in a foreign value with the watchers
       removed.

   `browserSettings` has two appliers, and it is meant so:
   - The background guarantees that the browser has what is written, wherever it came from: the start, the grant
     of the permission, a change. The user can grant the permission on the page of the add-on in the browser
     itself too, and the add-on learns of it only from the event `permissions.onAdded`, which the background listens to.
   - The options page applies it itself, in a watcher ([Options.vue:269](/addon/src/options/Options.vue#L269)):
     it needs the answer of the browser at once — what was really set and whether another extension
     holds the setting. Through a message to the background this answer would go an extra round.

   After a save from the page the background calls `set` a second time. The repeat is harmless: `setSetting`
   reads the current value and does not write the same one ([browser-settings.js:30](/addon/src/js/browser-settings.js#L30)).
   The price is an extra read of the browser settings per change from the page.
   - `containers.js`:
     - The instance `?add-listeners` on `changed.temporaryContainerTitle` calls
       `updateTemporaryContainerTitle`. This subscription need not be removed in `removeEvents`: it is silenced by
       `Storage.unsubscribe()` at its end (decision 1).
     - The other instances take `TEMPORARY.name` from `Settings.get` at the load and from the same event.
     - The old temporary containers [updateTemporaryContainerTitle](/addon/src/js/containers.js#L359) finds
       by the old title from the event, `oldValue`, not by `TEMPORARY.name`
       ([containers.js:363](/addon/src/js/containers.js#L363)). In the background both instances of
       `containers.js` are subscribed to the event, and they share `TEMPORARY` (decision 3): the ordinary instance may set the new name
       earlier, and a search by the current name would not find a single container. With the old title from the event
       the order of the handlers means nothing. When the key was not in the storage yet, the event has no old title
       (decision 27), and there is nothing to rename: the temporary containers created before the first write of
       the key bear the title of a new install, and it is the one written.
     - Without an old title the function renames nothing: the first write of the key calls it so.
       `restoreBackup` ([background.js:1306](/addon/src/background.js#L1306)) passes the current
       `TEMPORARY.name` as the old title, and it searches by it, as today.
     - The field `temporaryContainerTitle` leaves the broadcast `updated`.
     - The broadcast itself becomes `{action: 'updated', containers}` without the wrapper `data`, as in the other
       channels (decision 11).
   - `tabs.js`: `changed.showTabsWithThumbnailsInManageGroups` → `Cache.setUseThumbnails`.
   - `menus-*`: a subscription to their keys in `addListeners`/`removeListeners`, a handler per key. The logic is the former one:
     look at the state of the menu, not at the delta. The handler of `showArchivedGroups` therefore looks whether the menu
     of its context exists, not at the setting "show the menu". One write may change both keys, the sync writes so, and
     the order of the keys in the event of the storage is the order of the written object (`BEHAVIOR-STORAGE.md` §14): it is set by
     the one who writes. A menu that does not exist yet will be built by the settings at the moment of the building, and the order of the two
     handlers means nothing.
   - `menus-main.js`: `changed.temporaryContainerTitle` → the menus of the contexts are rebuilt, as when a group
     is added. The menus of a tab, a link and a bookmark have the item "open in a temporary container". It is named
     by the title of the temporary container and gets it once, when the menu is built: today after a change of the setting
     the item holds the old title until the menu is rebuilt. There is one subscription, in
     `addListeners`/`removeListeners` of the module. The price is a rebuilding of the items of the groups in three menus on a rare event.
     Rejected — to update one item: it needs a constant id, and the handler would be repeated in the three modules of
     the menus.
   - `windows.js`, `sub-groups.js`, `groups.js`, `bookmarks.js`, `file.js`, `cloud.js` read
     `Settings.get(key)` at the moment of use, without a subscription.

   A subscription is a speed-up for a live background, not the only way of a reaction. Under MV3 a write that
   woke the background will not reach the reactions from `addEvents` (decision 1). It is covered by a reaction being
   a function of the state, which the start of the background calls too. Built so already are:
   - the alarms: `init` calls `resetLocalBackupAlarm` and `resetSyncAlarm` ([background.js:1699](/addon/src/background.js#L1699))
   - the menus: `MenusMain.create` in `init` reads the settings when it builds ([background.js:1702](/addon/src/background.js#L1702))
   - the thumbnails and the title of the temporary container in memory: `tabs.js` and `containers.js` take them from
     `Settings.get` at the load

   Not built so, and under MV3 it is an open question (`TODO.md`, MV3):
   - the hotkeys in the open tabs: the start of the background does not send them to the tabs
   - the renaming of the temporary containers already created: the start of the background does not do it

8. **The sync writes only the keys changed by the merge.**
   [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1018) gathers in `changes.local.settingKeys` (a `Set`) the keys
   that got the value of the cloud. `assignGroupKeys` for `defaultGroupProps` marks
   its key in the same way.

   The loop goes over the settings of the cloud: `ALL_OPTION_KEYS` without the local-only settings (decision 25) and without
   `defaultGroupProps`: the default group is merged by a function of its own, `syncDefaultGroup` (decision 38). The list is
   a local constant of `syncOptions`, only it reads the list. A key of the cloud that is not a setting and
   a local-only setting do not reach `Settings.save`.

   **Two values are compared. When the gist has no value, the local data answers.**
   - The local data the sync takes from `Settings.copy()` (decision 23): in a working add-on the mirror has
     every setting (decision 25).
   - A gist of the format of the add-on holds every setting of the cloud itself: a gist without one is stopped by the check of completeness
     in `syncData`, and it does not reach the merge (decision 31).
   - Only a gist of an older format may lack a setting: its format did not know it. The first line of the loop
     puts the local value into the data of the gist and goes on to the next setting, without a comparison (decision 38).
     Locally nothing is changed or marked by this.
   - For the other settings the merge is a plain comparison: the values differ — the side that is
     trusted wins.

   After the merge instead of `saveOptions(localData)` goes
   `Settings.save(Object.fromEntries([...settingKeys].map(key => [key, localData[key]])))`.

   **The changes of the groups the merge marks apart from the settings** (decision 35). On them depend the write of the groups,
   the pass through the tabs with the rebuilding of the menus ([cloud.js:303](/addon/src/js/sync/cloud/cloud.js#L303)) and whether
   the open pages learn of the groups ([tab-groups.mixin.js:196](/addon/src/js/mixins/tab-groups.mixin.js#L196)).
   A sync whose merge changed only settings writes those settings and does nothing more locally:
   - `syncOptions` and the branch of the default group in [assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L960)
     mark only `changes.local.settingKeys`;
   - in the turn of the queue of groups ([cloud.js:261](/addon/src/js/sync/cloud/cloud.js#L261)) the write of the settings comes
     before the exit "the groups have not changed", after the conversion of the default container back
     ([mapDefaultContainer](/addon/src/js/containers.js#L310)): it edits `defaultGroupProps` too.

   Today the flag `changes.local` is set by the merge of the settings too, and a sync that changed only the theme writes all the groups
   and goes through the tabs of all the groups (a finding of `proposal.md`).

   A key the user touched during the sync and the merge did not concern the snapshot does not
   overwrite.

9. **The check of `inited` in the write goes away, its intent moves into the module and onto the page.**
   The check in [saveOptions](/addon/src/background.js#L1104) protected three things:
   - The integrity of the write of the whole `data` in `init`. `init` stops writing the object whole:
     the normalized groups are written by `Storage.set({groups})`, `autoBackupLocation` on the loss of the host is written by
     `Settings.save`.
   - Data newer than the add-on. `init` stops on it ([background.js:1624](/addon/src/background.js#L1624)),
     while the options page opens without the background too. This is decision 19.
   - Data the migration has read and has not written yet ([migration.js:159](/addon/src/js/migration.js#L159)).
     This is decision 19 too.

   So `save` is the same in the background and on a page, and `init` can use it itself. What the user
   sees on the page while the add-on is not working is decision 20.

   The decisions of the start `init` takes from `data` that [initLocalData](/addon/src/js/migration.js#L127) returned,
   not from `Settings.get`. The mirror of the background is loaded at the load of the modules, that is, before the migration. The write
   of the migration reaches it by an event about 2 ms after `set` has resolved (§5).
   Therefore `BrowserSettings.set` ([background.js:1636](/addon/src/background.js#L1636)) takes
   `data.browserSettings`.

   `initLocalData` waits for this event and returns when the mirror holds what was written (decision 28). The modules
   `init` calls further on already read `Settings.get` right: the alarms, the menus, the title of the temporary
   container.

10. **`createEmitter()` in `channel-utils.js` for `storage.js`, `settings.js` and `broadcast.js`, with a copy
    for every handler.**
    `createEmitter({logger = console, prefs = [], actions = null} = {})` returns `{on, off, dispatch}` on `addActionHandler`/`removeHandlers`/`dispatchActionHandlers`,
    which `channel-utils.js` already has.
    - `logger` of the emitter is where the error of a handler goes. It is optional: without it this is `console`.
      `storage.js` and `settings.js` give their `Logger`. `broadcast.js` gives nothing and writes to
      the console, as today. The emitter calls only `error` of the logger.
    - `prefs` of the emitter is the list of the keys of the preferences of a subscription this module accepts:
      `createEmitter({prefs: ['skipEqual']})` in `storage.js`, an empty one in `settings.js` and `broadcast.js`.
    - `actions` of the emitter is the list of the names of the events the module raises. It is given by `settings.js`:
      `changed`, `changed:keys` and `changed.<key>` for every key of the settings. `storage.js` and `broadcast.js`
      have no list, and any name is possible there: a storage key may be any, and the channels do not declare their events.
    - `on(actions, func, prefs = {})` throws in three cases: `func` is not a function; `prefs` has a key not from
      the list; the emitter has a list of names, and the name of the event is not from it. A typo or a key of another module is
      a mistake of the developer, it breaks loudly (`AGENTS.md`). Otherwise `on` puts `prefs` next to `func` into
      the record of the handler. What the keys mean the emitter does not know: it is decided by the module that hands out
      (`skipEqual` in `storage.js`, decision 1).
    - `Settings.on` with `skipEqual` throws in the same way. The key would change nothing: `Settings.on` always
      gives only real changes (decision 2), and a silently accepted `{skipEqual: false}` would promise
      every write and not keep the promise.
    - `Settings.on('changed.groups')` and `Settings.on` with a typo in the key throw: the module does not raise such an
      event, and a silently accepted handler would never be called. The name `*`, "all the events", is not in the list
      and throws with `Settings.on` too.
    - `dispatch(message, accepts = () => true)` calls a handler only if `accepts(handler)` gives
      `true`. Every called handler gets `structuredClone(message)`, without a preference and without
      exceptions.
    - `on` returns the function that unsubscribes, as [broadcast.js:55](/addon/src/js/broadcast.js#L55) does today.

    **A handler that threw does not hinder the others.** `dispatch` calls every handler in a
    `try` of its own and writes the caught error into `logger.error` with the name of the event, without the message: it may have data
    of the user in it. The other handlers and the module that hands out go on.

    What for. An event of the storage goes by a chain: `storage.js`, the handler of `settings.js`, the subscribers of
    `Settings.on`. An uncaught error of a subscriber would cut short the handling of the write in `storage.js`:
    - the other keys of the same write would not reach the mirror, and `Settings.get` would give the old
    - the batch event would not go out, and `pending` would stay unhandled until the next write

    Why the logger comes from outside. `logger.js` itself imports `broadcast.js`
    ([logger.js:6](/addon/src/js/logger.js#L6)): neither `broadcast.js` nor `channel-utils.js` can import
    the logger, it would make a cycle. Therefore the channels keep `console`, as today
    ([broadcast.js:49](/addon/src/js/broadcast.js#L49)), and the record goes with the name of the module whose
    handler failed.

    What the user sees: nothing. `Logger.error` puts the record into the saved errors, it will get into
    the debug file. There is no notification and no debug mode: they are raised by another way, an unhandled error
    of a page (`DESIGN-LOGGER.md` §3).

    What does not change: an error inside an `async` handler. It goes past `dispatch`, as an unhandled
    rejection of a promise, does not break the chain and is handled as today.

    The alternative is to give what was caught as an unhandled error of the page (`self.reportError`), like
    `listeners.js`. Then every such error would show a notification. The developer: the user has enough
    notifications as it is.

    A repeated `on` of the same function for the same event adds nothing, as today in
    [addActionHandler](/addon/src/js/channel-utils.js#L24): `prefs` of the second call are not applied.

    Who stands on it:
    - `storage.js` exports `on`/`off` of its `createEmitter()`.
    - `settings.js` exports `on`/`off` of its `createEmitter()`, with the logger `Settings` and the list
      of the names of the events (decision 18).
    - `broadcast.js` builds `on`/`off`/`dispatchMessage` on it. Its handlers in their own context
      get copies in the same way as in another context they get them from `BroadcastChannel`.

    A copy is made for any event, `dispatch` does not look at the name of the event. What would be without it:
    - The first handler, having written `newValue.unknownKey = 1`, would show it to the second.
    - A handler would edit the data of the sender. `Groups.add` puts into `added` the same object of the group
      ([groups.js:524](/addon/src/js/groups.js#L524)) it then returns to the caller: `group.x = 1` in
      a handler would get into the answer of `Groups.add`.
    - A handler of `Settings.on` would get a frozen value of the mirror and fail on an edit.

    The spec `events` shows this promise by three examples, one per module that hands events out:
    a channel (`Groups.on('added')`), `Storage.on`, `Settings.on`. A scenario for every event is not needed: it
    would check one and the same place.

    Checked by the code: today the handlers of their own context edit nothing. `external.js` maps
    the group into a new object, `background.js` reads the fields of `syncResult`. The behavior does not change, what changes
    is only what one can rely on.

    The price is a `structuredClone` per called handler per event. A big value is in
    `changed.groups`: the message has `oldValue` and `newValue`, both are the groups with the tabs of the archived ones. Nobody is
    subscribed to it (decision 15), and without a handler no copy is made.

11. **The shape of a message and of a name.**
    - A message is `{action, ...fields}`, the fields next to `action`, as in all the channels.
    - A name says what happened. A dot narrows the subject (`updated.group`, `changed.<key>`). A colon
      gives another set of data of the same event (`changed:keys`).
    - The kind of the change of a storage key is in the name:
      - `added.<key>` → `{key, newValue}`
      - `removed.<key>` → `{key, oldValue}`
      - `changed.<key>` → `{key, oldValue, newValue}`
      - `changed` → `{changes}`. `changes[key]` = `{key, oldValue, newValue}`, for an addition and a removal
        without the absent side.
      - `changed:keys` → `{keys}`
    - `Settings.on` gives `changed`, `changed:keys`, `changed.<key>` in the same shapes. There is no `oldValue` when
      the key did not exist (decision 27).
    - `key` repeats the name of the event, so that one handler can stand on several keys.
    - The changes in `changed` lie under `changes`, not next to `action`. The names of the storage keys are not ours,
      and a key named `action` would break the parsing of the message.

    **An exception, it is written next to the rule.** `changed.<key>` of `Storage.on` for an object and an array
    promises that the value differs only to a subscriber with `skipEqual` (decision 1). Without it an object
    comes on every write: to compare big values on every write of `groups` is expensive, and
    a subscriber may not need it. There is one subscriber today: `settings.js`, with `skipEqual`.

    `Settings.on('changed.<key>')` comes only when the value has really changed, an object too:
    `settings.js` itself is subscribed to the storage with `skipEqual` (decision 2).

    The rules are written into `DESIGN-MESSAGES.md` §6 and into the spec `events`.

12. **The pages.**
    `options.mixin.js`:
    - The data from `Settings.copy()` goes straight into `data()`.
    - `optionsLoadPromise` and its waits in [Popup.vue:90](/addon/src/popup/Popup.vue#L90),
      [Manage.vue:74](/addon/src/manage/Manage.vue#L74), [Options.vue:708](/addon/src/options/Options.vue#L708)
      go away.
    - Three watchers apply a setting to the page, and today they are woken by the replacement of the empty `options` after
      the read of the storage. There is no replacement any more, so the initial value is applied when the page is created:
      - the theme, `options.colorScheme` ([options.mixin.js:37](/addon/src/js/mixins/options.mixin.js#L37)):
        `immediate: true`
      - the full width of the popup, `options.fullPopupWidth` ([Popup.vue:110](/addon/src/popup/Popup.vue#L110)):
        `immediate: true`. `this.PAGES`, which the handler reads, exists by this moment: it is set in
        `data()` ([tab-groups.mixin.js:18](/addon/src/js/mixins/tab-groups.mixin.js#L18))
      - the thumbnails of the manager, `options.showTabsWithThumbnailsInManageGroups`
        ([Manage.vue:87](/addon/src/manage/Manage.vue#L87)): `mounted` of the manager after the groups are loaded calls
        [loadAvailableTabThumbnails](/addon/src/manage/Manage.vue#L147) if the thumbnails are turned on. The watcher
        stays for turning the thumbnails on on an open page

      `immediate` does not suit the manager. Vue calls such a handler right after `data()`, before `created` and
      `mounted` ([vue.runtime.esm.js:5714](/addon/src/js/vue.runtime.esm.js#L5714)). And `tabGroupsPromise`
      is set in `mounted` of the mixin ([tab-groups.mixin.js:107](/addon/src/js/mixins/tab-groups.mixin.js#L107)),
      and the groups are not loaded yet at that moment.
    - `Settings.on('changed:keys')`: the mixin simply writes into `options` a copy of every changed
      key, `Settings.copy(key)`. So any change that came gets onto the screen, without exceptions by a key
      or a page. The subscription is removed in `beforeDestroy`.
    - The special case of `hotkeys` on the options page ([options.mixin.js:25](/addon/src/js/mixins/options.mixin.js#L25))
      goes away: the draft of the hotkeys is held by the hotkeys editor (below).
    - `optionsSave` → `Settings.save`.
    - The watchers of the fields are set once, at the creation: by `optionsWatchKeys` and by the call
      `this.addCustomWatchers?.()`. `optionsReload`, the removal and the setting of the watchers and the event
      `options-reloaded` go away.

    Why not an event: in Vue 2 `created` of a mixin runs before `created` of the component. An event from
    a synchronous `created` of the mixin the component would not hear. Then without their watchers would be left
    `Options.vue` ([Options.vue:223](/addon/src/options/Options.vue#L223)),
    `backup-location-host.vue` ([backup-location-host.vue:73](/addon/src/options/backup-location-host.vue#L73))
    and `backup-location-downloads.vue` ([backup-location-downloads.vue:25](/addon/src/options/backup-location-downloads.vue#L25)).
    Today it works only because `optionsReload` is asynchronous.

    **The watcher of a field works only when the screen does not show what is saved.** The mixin holds a reactive
    copy of the settings for the templates and links a field with a setting both ways. A write into `options` wakes
    the watcher of the field, and that one cannot tell an input of a person from a value the mixin wrote. Today this
    is solved by removing the watchers for the time of the write
    ([options.mixin.js:45](/addon/src/js/mixins/options.mixin.js#L45)). The rule replaces it as a whole:
    the watcher compares the value on the screen with the saved one, `Settings.get(key)`, and leaves if they
    are equal. A simple value is compared by `===`, an object — by its content.

    ```js
    // options.mixin.js
    created() {
        // a setting has changed: the value is put into the field
        this.optionsOff = Settings.on('changed:keys', ({keys}) => {
            for (const key of keys) {
                this.options[key] = Settings.copy(key);
            }
        });

        // the watchers of the fields are set once
        for (const key of this.optionsWatchKeys ?? []) {
            this.optionsWatch(key, value => value);
        }

        this.addCustomWatchers?.();
    },
    beforeDestroy() {
        this.optionsOff();
    },
    methods: {
        // an input into a field: check and save
        optionsWatch(key, func, watchOptions) {
            this.$watch(`options.${key}`, async (...args) => {
                if (isSaved(key, this.options[key])) {
                    return; // the screen shows what is saved: this is not an input
                }

                const value = await func.call(this, ...args);

                if (value === undefined) {
                    return; // the function of the watcher refused to save
                }

                await this.optionsSave(key, value);

                this.options[key] = Settings.copy(key); // the screen shows what is saved
            }, watchOptions);
        },
    },
    ```

    What comes out:
    - The value came from an event, its own echo or a foreign write: the mixin wrote it, the watcher sees "equal to
      what is saved" and leaves. There is no check and no repeated write. Therefore `browserSettings` from a sync the page
      does not apply in the browser, the background does it (decision 7).
    - The input is corrected: 50 is saved, 99 is entered, the function of the watcher returned 50
      ([Options.vue:277](/addon/src/options/Options.vue#L277)). 50 gets onto the screen, the watcher fires
      once more and leaves at once. The event of its own write is not needed for this: a write of the same value does not
      give it anyway (decision 1).
    - The input is refused: the function returned the former value, like the watchers of the backup path
      ([backup-location-downloads.vue:30](/addon/src/options/backup-location-downloads.vue#L30),
      [backup-location-host.vue:78](/addon/src/options/backup-location-host.vue#L78)). The saved
      path is put into the field, there is no second run of the check.
    - `save` refused (decision 19): the saved value is put into the field.

    A watcher set through `$watch` Vue removes itself when the component is destroyed
    ([vue.runtime.esm.js:3827](/addon/src/js/vue.runtime.esm.js#L3827)): the mixin no longer needs a list of watchers
    of its own.

    The price is a comparison per run of a watcher. For an object this is two `JSON.stringify`, today there is one such
    key, `browserSettings`.

    Rejected:
    - To remove the watchers for the time of the write and to set them anew, like `optionsReload`. Then the mixin itself must
      put the corrected value onto the screen by the same procedure, and the components set their watchers after
      every change.
    - To do without the mixin, by a subscription `Settings.on` in every component. `Settings.get` gives a frozen
      and not reactive value, and the templates need a reactive copy: 39 fields `v-model="options.…"` in five
      files. Each of the six components with the mixin would repeat the copy, the subscription and the unsubscribing.

    **The draft of the hotkeys is held by the hotkeys editor.** A field shows what is saved (above). This is true for
    all the keys except the hotkeys:
    - There is a draft on the screen: unfinished rows and duplicates, highlighted
      ([Options.vue:343](/addon/src/options/Options.vue#L343)).
    - A clean list is saved: without duplicates and only when all the rows are finished
      ([Options.vue:283](/addon/src/options/Options.vue#L283)).
    - The clean list coming back would overwrite the row the user is editing.

    Today this is covered by a skip by the name of the key and of the page: the options page does not reread an event
    with `hotkeys` only ([options.mixin.js:25](/addon/src/js/mixins/options.mixin.js#L25)). The skip does not
    tell its own echo from a foreign write:
    - a second open options page skips an edit from the first one
    - a sync that writes only the changed keys (decision 8) would change the hotkeys alone, and the page
      would skip it. The next edit on the page would write the old list over the one from the cloud.

    A draft is a state of the editor, not a setting. Therefore it lies in `Options.vue`, not in `options`
    of the mixin:
    - The page has a list of its own, `hotkeysDraft`. The template of the editor, the addition and the removal of a row and the highlight
      of the duplicates work with it, not with `options.hotkeys`.
    - One function says how the draft turns into what is saved: `toSavedHotkeys` gives a list without
      duplicates, and while there is an unfinished row — `null`.
    - The draft has changed: if it is finished and its clean form differs from the settings, the clean form
      is saved.
    - `options.hotkeys` has changed, by its own echo, a second page or a sync: if it is equal to the clean form
      of the draft, the draft stays, otherwise it is replaced by the list that came.
    - `optionsWatch('hotkeys', …)` leaves `addCustomWatchers`.

    ```js
    // Options.vue

    // the clean form of the draft; null while there is an unfinished row
    function toSavedHotkeys(hotkeys) {
        const isFinished = hotkeys.every(hotkey => hotkey.action && isValidHotkeyValue(hotkey.value));

        if (!isFinished) {
            return null;
        }

        return hotkeys.filter((hotkey, index, self) => self.findIndex(h => h.value === hotkey.value) === index);
    }

    data() {
        return {
            hotkeysDraft: [], // what the editor shows: with unfinished rows and duplicates
        };
    },
    watch: {
        // the settings have changed: its own echo, a second page, a sync
        'options.hotkeys': {
            immediate: true,
            handler(hotkeys) {
                if (JSON.stringify(toSavedHotkeys(this.hotkeysDraft)) !== JSON.stringify(hotkeys)) {
                    this.hotkeysDraft = Settings.copy('hotkeys');
                }
            },
        },
        // the user edits the draft
        hotkeysDraft: {
            deep: true,
            handler(hotkeysDraft) {
                const hotkeys = toSavedHotkeys(hotkeysDraft);

                if (hotkeys && JSON.stringify(hotkeys) !== JSON.stringify(this.options.hotkeys)) {
                    this.optionsSave('hotkeys', hotkeys);
                }
            },
        },
    },
    ```

    The mixin does not know about the draft: it has neither a flag nor an exception.

    What comes out:
    - With a duplicate on the screen the other edits of the hotkeys are saved, as today.
    - Its own echo does not touch the draft.
    - An edit from a second page and the hotkeys from a sync reach the page.
    - `settings.js` does not know about "its own" writes.

    The price:
    - two `JSON.stringify` of the list of hotkeys per change of it.
    - An unfinished row of a hotkey on the screen disappears if someone else changed the hotkeys at that time:
      the foreign write wins.

    Rejected:
    - A common mechanism in the mixin: the function of a watcher with the flag `pure`, and the mixin skips a change
      if the value on the screen after that function is equal to the one that came. The flag is named by a property of the function and
      means "this key has a draft on the screen". The function "cut to 1…50" is pure too: marked
      honestly, it would stop bringing the cut value back to the screen. And the mechanism is common, while only one
      key has a draft.
    - `settings.js` marks an event as a write of its own context. Then the module would know about the writers, while
      one place of the options page needs this knowledge. The module gives only real changes, and
      this promise of its stays the only one.

    The other pages:
    - `global.mixin.js` listens by the port only to `lock-addon`. On it the page closes the port and calls
      `Storage.unsubscribe()` (decision 1).
    - `github-gist.vue` stands on the mixin: the location of the sync settings, `syncOptionsLocation`, is its field, like
      the backup path of `backup-location-*`. It has no watcher of its own that was set after the load of the block:
      the choice is saved at any moment. The token and the file name the block writes through `Storage.set`, as before, and
      the areas `local` and `sync` are built alike.
    - `default-group.mixin.js` → `Settings.save({defaultGroupProps})`.
    - `Groups.getDefaults` becomes synchronous on `Settings.copy('defaultGroupProps')` (decision 5).
      `await` is removed from its calls.

13. **`restoreBackup`.**
    - `options.showTabsWithThumbnailsInManageGroups` and `Cache.setUseThumbnails`
      ([background.js:1309](/addon/src/background.js#L1309)) → a direct `Cache.setUseThumbnails(value)` from
      the data of the backup, and on a clearing without this key in the backup — from the data of a new install (decision 30).
    - `defaultGroupProps` ([background.js:1351](/addon/src/background.js#L1351)) →
      `Settings.get('defaultGroupProps')`.
    - The read of `hotkeys` for the merge with the hotkeys of the backup ([background.js:1328](/addon/src/background.js#L1328)) →
      `Settings.get('hotkeys')` instead of `Storage.get('hotkeys')`. The value is only laid out into a new
      list ([background.js:1398](/addon/src/background.js#L1398)), it is not edited in place.

    The flow ends with a reload of the add-on, it does not touch the mirror.

14. **The docs.**
    - A new `docs/DESIGN-SETTINGS.md`: the model (the keys and the defaults, the mirror, `Storage.on`, the delta, when
      an event is not raised), who writes and who is subscribed, the facts
      §1–§6, a write only into data of its own format (decision 19), the options page in an add-on that is not
      working (decision 20), turning the events of the storage off before a restore and a clearing (decision 1).
    - A new `docs/DESIGN-MODULES.md` is a module in a context: what is common to many modules and had no doc of its
      own. Three sections:
      - A context and the instances of a module. The background and every page have their own instances of the modules. An import with another
        query is one more instance in the same context, with variables of its own.
      - The shared state of the instances: `shared-state.js`, why there is a promise in it, who stands on it (decision 3)
        and why `settings.js` does not stand on it (decision 4).
      - A call of a module written as data: `module-runner.js`. A description of a call — the name of a module, a method and
        arguments — is ordinary data. It is kept in `storage.session` together with a menu item and with a notification
        and is executed on a click. What for (the developer): a click works after the background is unloaded too (MV3), and it is
        a convenient way to start any action from any place, under MV2 and MV3 alike, first of all
        on a click on an item of a context menu. The names of the modules are given by the map `module-runner-map.js`, the add-on and every
        plugin have their own: only a module from the map can be called, the map gives it through `import()` at the moment of the call.
        The map of the add-on imports the modules without a query and gets the same instances that already exist in the context.
        How it differs from a call of a module by name through a message to the background (`DESIGN-MESSAGES.md` §1).

      The change does not touch the code of `module-runner.js`, the doc is written by the code:
      [module-runner.js](/addon/src/js/module-runner.js),
      [module-runner-map.js](/addon/src/js/module-runner-map.js), the calls in
      [menus.js:44](/addon/src/js/menus.js#L44) and [notification.js:54](/addon/src/js/notification.js#L54).

      Rejected:
      - `DESIGN-LISTENERS.md`: it is the doc of a self-contained module, it has only what concerns
        `listeners.js` (the developer).
      - `DESIGN-SETTINGS.md`: the settings do not stand on `shared-state.js`.
      - `DESIGN-SHARED-STATE.md`: a whole doc for one small module, while the instances of a module and
        `module-runner.js` need a home anyway.
    - The tables of the events are not moved into the docs. They lie in the specs, one per module: `storage`, the scenario
      "Every event without skipEqual and with it", and `settings`, the scenario "Every event of a setting". There
      a test checks every row. `DESIGN-SETTINGS.md` and `DESIGN-MESSAGES.md` name these specs, and
      `DESIGN-SETTINGS.md` says in words what to choose: `Settings.on` for the settings, `Storage.on` for
      the keys that are not settings. The comparison and the pairs of examples from the section "New capabilities" stay
      in this document.
    - The header of `migration.js`: the comparison of versions lives in `version-utils.js`.
    - `DESIGN-MESSAGES.md` §6 is extended: the channels of the add-on — `broadcast.js`, `createEmitter`, the shape of a message
      `{action, ...fields}`, the rules of a name and the exception for objects (decision 11), `prefs` of a subscription and
      `skipEqual` (decisions 1 and 10), the list of the names of the events of a module (decision 10), a copy for every handler,
      the list of the channels and their events.
    - `BEHAVIOR-STORAGE.md`, "Conclusions for the add-on": `isChangedKey` is replaced by the module of the settings.
    - `DESIGN-EVENTS.md` §5: the event of the groups is called `updated.needBlockBeforeRequest`, and the background follows
      it only while its listeners stand (decision 15).
    - `DESIGN-QUEUES.md` §5: the guard of `queue-core.js` stands on `shared-state.js`, the module itself is described in
      `DESIGN-MODULES.md`.
    - `DESIGN-LOGGER.md` §5 and §8: the anonymizing (decision 17).
    - `DESIGN-CLOUD-UPLOAD.md` §7: the new names of the events of the channel `cloud` (decision 21). The rule of names in
      `AGENTS.md` already speaks of the stages of a process.
    - [addon/test/README.md](/addon/test/README.md): the test files of the modules (decision 22).

    What does not change:
    - `DESIGN-LISTENERS.md` §4 about the modules shared with the plugins and the universal ones stays in its place, it does not move
      into `DESIGN-MODULES.md` (the developer): `listeners.js` is self-contained but for now lives
      as a part of STG.
    - `DESIGN-PARAMS.md` §2 about `Cache.setUseThumbnails` stays true.
    - `DESIGN-MESSAGES.md` §1 and §3: `INTERNAL_MODULES` are described without a list of the methods of `BG`, the port of
      `global.mixin.js` stays.
    - The change does not touch the queues and the keys of `params`.

15. **The handler of requests: the groups tell whether it is needed, the background sets and removes it.**
    Each has its own:
    - The module of groups knows whether the interception of requests is needed. This is knowledge of the settings of the groups
      ([isNeedBlockBeforeRequest](/addon/src/js/groups.js#L1192)), and at the moment of a save it already has the array of groups
      in its hands, without a read and copies.
    - The background is the owner of the handler `onBeforeTabRequest`. Its "needed — set, otherwise remove" is a rule
      of the handler itself: it works only while it is needed. About the groups the background decides nothing.

    Between them there is a fact, not a command. [Groups.save](/addon/src/js/groups.js#L371) after the write sends the event
    `updated.needBlockBeforeRequest` with `{needBlockBeforeRequest}`. Today it is the event `saved` with the same
    field ([groups.js:390](/addon/src/js/groups.js#L390)). The background is subscribed to the new name instead of
    [Groups.on('saved')](/addon/src/background.js#L356). There are no other listeners of `saved` in the code.

    Why the name is another. `saved` says "the groups are saved" and carries a fact about the requests. The new name says
    what happened: the answer to the question "is the interception needed" was updated. The dot narrows the subject, as in
    `updated.all` (decision 11). The event `saved` in its pure form will stand next to it when it is needed.

    The event goes out on every save, not only when the answer has changed. The addition and the removal
    of the handler are idempotent, and the module has no need to remember the previous answer.

    The subscription is set in `addEvents` and removed in `removeEvents`, like the other listeners of the background:
    the handler of requests follows the saving of the groups while the add-on works.

    Why not in the body of `background.js`, where `Groups.on('saved')` stands today. The place in the body is a trace
    of a move, not a decision about the moment:
    - Before the commit `5ab68272` there was no subscriber at all. `Groups.save` itself called `addListenerOnBeforeRequest`
      and `removeListenerOnBeforeRequest` of the background on every save.
    - This commit removed the global functions of the background from `groups.js`: the direct call became the event `saved`, and
      the subscriber was put into the body so that everything stayed "on every save".
    - Nothing relies on "on every". Before `addEvents` `init` saves the groups when it arranges
      the sub-groups (`Groups.update` with the key `subGroups` in `sub-groups.js`): the verdict does not change by it.
      After `removeEvents` nobody saves the groups through `Groups.save`.

    The start is covered by the decision of `init` by the state: `Groups.isNeedBlockBeforeRequest(data.groups)`
    ([background.js:1707](/addon/src/background.js#L1707)), right after `addEvents`.

    Rejected:
    - A command "set" and "remove" from the module of groups. Then the module of groups knows of the handler of the background and
      manages its life: the handler has two owners. It was so before `5ab68272`, by a direct call of the functions
      of the background.
    - A subscription of the background to the write of the groups into the storage, `Storage.on(['added.groups', 'changed.groups'])`. The background
      itself would get all the groups and call the check itself: it would decide for the groups. What else is against it:
      - on every save this is two copies of all the groups with the tabs of the archived ones (decision 10)
      - the event of the storage comes for any write of the groups. The write of the migration
        ([migration.js:159](/addon/src/js/migration.js#L159)) or the write of the groups in `init`
        ([background.js:1656](/addon/src/background.js#L1656)) would turn the handler on at the beginning of `init`, and
        it would begin to move tabs by the rules of the groups while `init` is still arranging the groups by the windows
      - and while the listeners of the background stand, only `Groups.save` writes the groups: such a subscription would catch exactly
        the same saves as the event of the module

16. **`Groups.on('updated')` → `{groupId, changeInfo}`, like `Tabs.on('updated')` → `{tabId, changeInfo}`.**
    The one shape of an event about a change of one thing is its id and the changed fields, nothing third.
    The sender is `sendUpdated(groupId, changeInfo)`.

    Who sends:
    - [groups.js:821](/addon/src/js/groups.js#L821): `changeInfo` = `updateData`
    - [groups.js:1082](/addon/src/js/groups.js#L1082): `changeInfo` = the whole group, as today
    - [groups.js:1151](/addon/src/js/groups.js#L1151): three keys of the containers, but after the write (below)

    Who receives:
    - [tab-groups.mixin.js:168](/addon/src/js/mixins/tab-groups.mixin.js#L168) finds the group by
      `groupId` and does `Object.assign(group, changeInfo)`.
    - [external.js:98](/addon/src/js/external.js#L98), when `changeInfo` has a key from `EXTERNAL_GROUP_UPDATE_KEYS`,
      reads the group itself, `Groups.load(groupId)`, and sends it to the plugins in `group-updated`.

    A receiver that did not find the group skips the event. The event carries only an id, and the group could have been
    removed before the receiver got to it:
    - the mixin changes nothing. Today it fails on `Object.assign` for `undefined` (`BUGS.md` No. 16, the item
      about `tab-groups.mixin.js`)
    - `external.js` sends nothing to the plugins. Without this the read of the group would become a new place of failure: today
      the group comes to it in the event itself

    A person will not manage to cause this. The insurance costs one check in each of the two places.

    The price is one read of the storage per rare event: a change of the title or of the icon of a group. Today on
    every `updated` the whole group with its tabs is cloned.

    `Tabs.on('updated')` does not change.

    The event of a change goes out after the write: a handler that reads the storage sees the new.
    - Two senders already do so: [groups.js:819](/addon/src/js/groups.js#L819) → 821,
      [groups.js:1071](/addon/src/js/groups.js#L1071) → 1082.
    - The third, [normalizeContainersInGroups](/addon/src/js/groups.js#L1129), sends inside the loop
      ([groups.js:1151](/addon/src/js/groups.js#L1151)). The groups are written later by its caller, the handler of
      `Containers.onChanged` ([groups.js:317](/addon/src/js/groups.js#L317)). `newTabContainer` is in
      `EXTERNAL_GROUP_UPDATE_KEYS`, and a plugin would get the group with the old container.

    What changes:
    - `normalizeContainersInGroups` stops sending and returns the changed groups.
    - The handler of `Containers.onChanged` after `save` sends for each of them `updated` with `changeInfo` of
      three keys of the containers.
    - The undo of a removal of a group ([groups.js:752](/addon/src/js/groups.js#L752)) calls the function inside its
      turn of the queue. After `save` it sends `updated` for the changed groups in the same way.
    - `init` ([background.js:1639](/addon/src/background.js#L1639)) only looks whether there are changed ones.
    - The check of `mainStorage.inited` inside the function goes away together with the sending: `init` sends no events
      today either.

    The rule is written in the spec `events`.

17. **The anonymizing of keys of the settings in the debug file.**
    To `USER_DATA_KEYS` ([stg-debug.js:57](/addon/src/help/stg-debug.js#L57)) are added:
    - `autoBackupFilePath`: a path with the names of the folders of the user
    - `temporaryContainerTitle`: a title the user writes

    The debug file replaces their values by a word both in the section of the storage and in the log records.
    `DESIGN-LOGGER.md` §5 names both kinds of data. The list of keys in §8 gets
    both keys. The log of `Settings` does not write values at all (decision 2).

18. **The state of the module is its variables. The subscription is set before the read.**
    There is one instance of `settings.js` in a context (decision 4). Therefore the mirror, `pending` and the emitter
    are ordinary variables of the module, and there is one subscription to `Storage.on` per context: the body of the module sets it.

    The subscription is set before the read.
    - `Storage.on` is a list of `storage.js` itself. An event nobody is subscribed to yet it does not
      hold back.
    - An event that came between the beginning of `Storage.get` and the subscription would be lost. The mirror would hold
      the old value until the next write of that key.
    - An event that came during the read the handler puts into the mirror. What was read does not
      overwrite it then: the value from an event is newer than the one read (§6).

    The body of the module runs synchronously until the first `await`. The rule: in the body of `settings.js` there is not a single `await`
    above `Storage.on`.

    ```js
    // settings.js
    const emitter = createEmitter({
        logger,
        actions: ['changed', 'changed:keys', ...KEYS.map(key => 'changed.' + key)], // the names of the events of the module, on throws on another name (decision 10)
    });

    export const {on, off} = emitter;

    let values = {};  // the mirror
    let pending = {}; // the changes of the current write until its batch event (decision 2)

    // above the first await: the subscription before the read
    Storage.on(KEYS.flatMap(key => ['added.' + key, 'changed.' + key]), onKeyChanged, {skipEqual: true}); // real changes only (decision 1)
    Storage.on('changed:keys', onKeysChanged); // the signal "the write is over", without skipEqual

    // the read of the storage
    {
        const stored = await Storage.get(KEYS);

        values = {...stored, ...values}; // what came by an event during the read is newer than what was read
    }
    ```

    The module does not hold `version` and does not follow it: `save` reads it from the storage itself (decision 19).

    Rejected — a shared state through `shared-state.js` (decision 3). It is needed by a module with two
    instances in a context, while `settings.js` has one instance (decision 4).

19. **`save` writes only into data of its own format.**
    The format of the data is the major number of `version` (the header of [migration.js](/addon/src/js/migration.js#L1)).
    `save` writes only when the major number of `version` in the storage is equal to the major number of the manifest.
    It reads `version` from the storage right before the write:

    ```js
    // settings.js
    export async function save(changes) {
        // … the check of the argument and of unknown keys (decision 4)
        const {version} = await Storage.get('version'); // the format of the data — by what lies in the storage now

        if (!isDataVersionCurrent(version)) {
            logger.warn('save refused, data format', {version}); // an expected refusal
            return false;
        }
        // … the write of all the passed keys (decision 2)
        return true;
    }
    ```

    This covers both cases of decision 9 and two more:
    - Data newer than the add-on: the major number is greater, a refusal.
    - A migration is running: it writes `version` together with all the data by one write at the end
      ([migration.js:159](/addon/src/js/migration.js#L159)). Until that write `version` is old, a refusal.
    - A clean install: the first write of `initLocalData` puts in the data of a new install, `version` among it
      (decision 28). Before it there is no key, a refusal.
    - `version` is not a version number (`abc`): the major number is not equal, a refusal.

    The module keeps no copy of `version` of its own. `SyncStorage.set` writes in the same way: it reads the version of the area and
    only then writes ([sync-storage.js:54](/addon/src/js/sync/sync-storage.js#L54)). The write is decided
    by what lies in the storage now. A copy in memory would lag behind by the time of the delivery of the event (§5).

    `save` right after the write of the migration passes: a read after a write that has resolved gives what was written.
    No new fact of the browser is needed for this, the published version has relied on it for years: every
    turn of the queue of groups reads from the storage what the previous one wrote (`DESIGN-QUEUES.md` §1 and §2).

    The price is one read of one key per `save`. A measurement of the developer in the console of the background, one machine, three
    profiles (an empty one; a group of 2000 open tabs; the same group in the archive):
    - a read of `version` is 0.11–0.13 ms, a write of the key is about 0.6 ms
    - a read of `version` does not depend on the size of `groups`: with an archived group a read of `groups` is 1.9 ms, a read of
      `version` is the same 0.13 ms
    - a read right after a write never gave the old, 0 of 5000 in every profile

    `save` is called at the speed of a person: a click on a page, once per sync, once in `init`. The developer: stability
    matters more here than speed.

    A refusal is `warn`: it is a rule of the add-on, not a defect (`DESIGN-LOGGER.md` §7). On a page it does not
    come to that: the page is locked at that time (decision 20).

    `save` answers whether it wrote: it resolves with `true` when the keys are written, and with `false` when
    it refused. A refusal is not a mistake of the developer, so it is not a `throw`. But the caller must tell it from
    a write: without an answer "saved at a wrong time" would hide behind a line of the log. `true` means "written into
    the storage", not "the value has changed": a write of the same value is `true` too (decision 2).

    The comparison of versions lives in a new `version-utils.js` without imports. The version of the add-on it takes from
    `browser.runtime.getManifest()` itself.
    - `compareNumericVersions(a, b)` moves from [utils.js:553](/addon/src/js/utils.js#L553) as it is.
    - `isDataVersionNewer(version)` moves from [migration.js:63](/addon/src/js/migration.js#L63).
    - `isDataVersionCurrent(version)` is new: the major numbers are equal.

    All the calls move to the module: [migration.js](/addon/src/js/migration.js#L50),
    [host.js:85](/addon/src/js/host.js#L85), [background.js:1607](/addon/src/background.js#L1607),
    [sync-storage.js:56](/addon/src/js/sync/sync-storage.js#L56).

    Why a separate module: `settings.js` cannot import `migration.js`. Through
    `migrations-main.js` that one pulls `tabs.js` ([migrations-main.js:9](/addon/src/js/migrations-main.js#L9)), and
    `tabs.js` will pull `settings.js`. A cycle with an `await` at the root of `settings.js` may hang the load
    of the modules. The module does not pull `utils.js` either: a new import in `utils.js` must not lead
    the comparison of versions across the whole add-on behind it.

    Rejected — to hold `version` in a variable of the module and to lead it by the events of the storage, without a read in
    `save`. What is against it:
    - The copy lags. In the writing context the event comes after the write has resolved (§5):
      a `save` called right after the write of the migration would decide by the old version. So `init` could get
      a refusal when saving the backup location.
    - The module needs a variable, a subscription to a key that is not a setting, and an argument about the order of the events.
    - It saves 0.1 ms per save.

20. **A page of the add-on and data not of its format.**
    A page shows the settings only when the data in the storage is of the format of the add-on. Otherwise the mirror may lack
    keys the page stands on (decision 27): a new install before the first write of the start, old
    data before the write of the migration, data newer than the add-on.

    The sign "the add-on is working" is the mark `mainStorage.inited` and `version` of the storage of the same major as the
    add-on has. Both are read by [wait-background.js](/addon/src/js/wait-background.js), once.

    What the second sign is for. The mark `inited` of the previous run lives until the background gets to its body (Risks),
    and a page that managed to read it takes the add-on for a working one. With the defaults at a read this cost
    an unlocked page. Without them it would cost a page on a mirror without keys: it fails. The version in
    the storage does not lie: before the write of the migration it is old, before the write of a new install it does not exist. The price is a read
    of one key per opening of a page, about 0.1 ms (decision 19).

    The options page of an add-on that is not working is a separate small component. The user needs one thing on it:
    to bring the add-on back to a working state. A restore of a backup goes into an already cleared, working add-on,
    and so is never mixed with data newer than the add-on.
    - [options.js](/addon/src/options/options.js) creates `Options.vue` when the add-on is working, and the new
      [options-locked.vue](/addon/src/options/options-locked.vue) when it is not.
    - `options-locked.vue`: the button of the debug page, it is a broken add-on that needs it, and the clearing of the add-on.
      The component has no settings, no groups and no mixin of the settings.
    - The clearing is a new [clear-addon.vue](/addon/src/options/clear-addon.vue): the caption, the warning,
      the button, the confirmation window and the call of `BG.clearAddon`, as they are in `Options.vue`
      ([Options.vue:1431](/addon/src/options/Options.vue#L1431),
      [Options.vue:1656](/addon/src/options/Options.vue#L1656),
      [runClearAddonConfirm](/addon/src/options/Options.vue#L672)). The component stands on both pages.
    - The common setup of the page — the translation of the page (`lang.js?translate-page`), the log of the page, the handler of
      Vue errors and the global mixin — is done by `options.js` for both components. Today it is done by the module `Options.vue`, as `Popup.vue` and
      `Manage.vue` do for their pages; `options.js` imports both components statically, and in the module of each
      it would be doubled, while `options-locked.vue` would rest on the setup from the module `Options.vue`.
    - Gone from `Options.vue` are `isAddonReady`, both `<fieldset :disabled="!isAddonReady">`
      ([Options.vue:825](/addon/src/options/Options.vue#L825),
      [Options.vue:1096](/addon/src/options/Options.vue#L1096)) and `v-if="isAddonReady"` of the section "Backup"
      ([Options.vue:1172](/addon/src/options/Options.vue#L1172)): the page is created only in a working
      add-on.

    Why not closed fields. A closed field shows the value of a setting, and an add-on that is not working
    may have no value at all. On a mirror without keys fail the watcher of the draft of the hotkeys
    ([Options.vue:270](/addon/src/options/Options.vue#L270)) and the list of groups
    ([loadGroups](/addon/src/options/Options.vue#L319)). A check in every such place would cure the symptom:
    the page would still be built on data not of its format.

    The waiting for the background is done by [wait-background.js](/addon/src/js/wait-background.js): the options page imports it
    by the first line of [options.js](/addon/src/options/options.js), like the popup and the manager. It has a branch of its own:
    the page does not wait for the background but reloads as a whole when the add-on has started to work.

    ```js
    // wait-background.js
    export let isAddonReady = false; // is the add-on working when the page loads further

    async function reloadPageOnAddonReady() {
        const {version} = await Storage.get('version');

        isAddonReady = Boolean(mainStorage.inited) && isDataVersionCurrent(version);

        if (isAddonReady) {
            continueLoad();
        } else if (Constants.PAGES.isOptions) {
            // the options page works without the background too, and when the add-on has started to work it reloads
            Messages.connectToBackground(`[${location.pathname} wait connecting]`, 'i-am-back', () => location.reload());
            continueLoad();
        } else {
            Messages.connectToBackground(`[${location.pathname} wait connecting]`, 'i-am-back', () => {
                isAddonReady = true;
                continueLoad();
            });
        }
    }
    ```

    The sign is read once. `wait-background.js` gives what it has read, `isAddonReady`, and `options.js`
    chooses the component by this value, the page has no read of its own. Two reads could differ: the background
    erases the mark of the previous run, and a page locked by the second read would not wait for `i-am-back`.
    The value is constant for the life of the page: when it changes, the page reloads.

    The import of `wait-background.js` is mandatory, not a convenience. A page in a container has a
    `localStorage` of its own (`BEHAVIOR-CREATE-TABS.md` §19), `inited` will never appear there, and the page would stay
    locked forever. `wait-background.js` reopens such a page in the ordinary
    container ([wait-background.js:22](/addon/src/js/wait-background.js#L22)).

    Rejected:
    - A subscription to `i-am-back` in `created` of `Options.vue`. It is a second place with the same logic of waiting for the background, and
      without reopening from a container.
    - One page `Options.vue` with closed sections: "General" and "Hotkeys" in `<fieldset disabled>`,
      the content of "Backup" under `v-if`. So the page shows fields of settings an add-on that is not working
      may not have (above).

21. **The events of the channel `cloud` are the stages of the process of the sync.**
    An event about a thing says what happened to it, in the past tense (`added`, `updated.group`).
    The sync is a process, and its events are stages. A stage is called by the name of the stage, as the browser names
    the stages of a load (`loadstart`, `progress`, `loadend`). The dot narrows the subject, as in the other
    channels: the channel is the cloud, the subject inside it is the sync. A future area of the cloud will get its subject
    after the dot, no prefix at the beginning of the name is needed. The rule is in `AGENTS.md` and in the § of `DESIGN-MESSAGES.md`
    (decision 14).

    | now | becomes | when it comes |
    | - | - | - |
    | `sync-start` | `start.sync` | the sync has begun |
    | `sync-progress {progress}` | `progress.sync {progress}` | a step of the progress |
    | `sync-end` | `success.sync` | the sync passed successfully |
    | `sync-error` | `fail.sync` | the sync did not pass |
    | `sync-finish` | `finish.sync` | the sync is over, any outcome |
    | `sync-ui-request` | `request.sync.ui` | the background asks the pages whether any of them shows the sync |
    | `sync-ui-response` | `response.sync.ui` | a page answers "I show it" |

    A confusion goes away along with it: now `sync-end` means "successfully", and `sync-finish` — "is over anyhow".

    The fields of the messages do not change. The places:
    - the senders: [cloud.js:76](/addon/src/js/sync/cloud/cloud.js#L76), [81](/addon/src/js/sync/cloud/cloud.js#L81),
      [90](/addon/src/js/sync/cloud/cloud.js#L90), [99](/addon/src/js/sync/cloud/cloud.js#L99),
      [104](/addon/src/js/sync/cloud/cloud.js#L104), [1228](/addon/src/js/sync/cloud/cloud.js#L1228),
      [1243](/addon/src/js/sync/cloud/cloud.js#L1243), [1246](/addon/src/js/sync/cloud/cloud.js#L1246)
    - the receivers: [background.js:1540](/addon/src/background.js#L1540),
      [sync-cloud.mixin.js:27](/addon/src/js/mixins/sync-cloud.mixin.js#L27),
      [Popup.vue:225](/addon/src/popup/Popup.vue#L225), [Options.vue:235](/addon/src/options/Options.vue#L235),
      [tab-groups.mixin.js:190](/addon/src/js/mixins/tab-groups.mixin.js#L190)

    The Vue event `sync-finish` ([sync-cloud.mixin.js:59](/addon/src/js/mixins/sync-cloud.mixin.js#L59)) is
    the same event of the channel, only inside the components. [github-gist.vue:107](/addon/src/options/github-gist.vue#L107) listens to it.
    It gets the same name `finish.sync`. It is listened to only from the code (`this.$on`): in a template
    Vue would read `.sync` of `@finish.sync` as a modifier.

    The document where the events are named: `DESIGN-CLOUD-UPLOAD.md` §7.

    The alternatives:
    - `Cloud.on('start')` loses the subject: it is not clear what has started.
    - The past tense (`started.sync`, `succeeded.sync`) is one form with the events about things, but the stages
      of a process are remembered worse by it, and the form of the browser for the stages is another.

22. **The tests are by the scenarios of the specs, in Node on `browser-stub`, before the code.**
    A test loads the real modules of the add-on into the background and the pages of one profile, like
    [stub-coverage.test.js](/addon/test/stub-coverage.test.js): `launch` from
    [browser-stub.js](/browser-stub/browser-stub.js) with `?addonRoot=../addon/src/`.
    - For a scenario without `(manual)` — one test named by the name of the scenario. A scenario with a table — a test per
      row of the table.
    - The stub does not load the Vue pages and the content script. An action of the user on a page a test replaces by the
      call of a module the page makes: `Settings.save` in the context of a page, `BG.cloudSync`.
      The scenarios where only the screen is seen bear `(manual)` and stand in "The user's check" of the groups.
    - Another extension is `profile.extension(id)`.
    - A test without a scenario exists where a task names it: a promise of the inside that is not in the spec
      (one state for the instances of `queue-core.js` and `containers.js`, a write during the read at
      the load of `settings.js`).

    **The tests of a task are written before its code.** The steps are in `tasks.md`, "Common to the groups". Why so:
    - A test is written by the scenario of the spec while there is no code. A test written after the code repeats what the code
      does, not what is promised.
    - A run before the code shows that the test can fail. A test of a new behavior that is green before the code does not
      check what the task changes: it is dealt with before the code.

    **The tests of the sync check only that by which the sync is a part of this change.** There are four such things: what it writes
    locally after the merge (decision 8), what it brings in order in the browser and when it tells the pages about the groups
    (decision 35), how its stages are named (decision 21) and what it does with a cloud of an older format, with
    a damaged cloud and with the local-only settings (decisions 25, 31 and 38). The tests cover exactly this:
    - the scenarios of the requirement "The sync saves only the settings the merge changed" of the spec `cloud-sync`: what the sync
      wrote into the storage and what the subscribers of `Settings.on` got
    - the scenarios of the requirements "The open pages learn of the groups a sync changed" and "A sync goes through the tabs
      of the changed groups only" of the same spec: how many times a handler of `Groups.on('updated.all')` on a page
      got the event and through the tabs of which groups the sync went
    - the scenarios of four requirements of the same spec about the data of the cloud: the version, a record without tabs and the local-only
      settings in the gist after a sync, a refusal of a gist without a key of the data, and where a gist of an older format takes
      the settings and the keys of groups it did not hold
    - two scenarios of the stages of the sync of the spec `events`: the names and the order of the events of a successful and a failed sync
    - the scenario "Browser settings from the cloud" of the spec `settings`: a reaction to a setting the sync
      wrote

    The merge of the tabs and the containers, the memory of the sync, the retries and the alarms these tests do not check. Of the merge of the groups
    they look at one thing: a key of a group and of the default group a gist of an older format did not hold.

    **The states of the migration are a test file of their own, on training entries.** The add-on has one migration entry, "6", and there are no gists
    older than 6: what will happen to the data at the next majors cannot be seen on it. The new
    [migration.test.js](/addon/test/migration.test.js) runs three flows whole — a start on a storage,
    a restore of a file, a sync with a gist — on entries of the test that take the place of the entries of the add-on.
    - The entries and the data are given by a new prop [migration-entries-prop.js](/addon/test/migration-entries-prop.js).
      The manifest of the add-on is 6.x, so the three training entries are named "4", "5" and "6" and depict three next
      majors, and the data of the version `3.0` is the format before them.
    - The keys in them are real, of the format 6: the flows of the add-on work with their `DATA_KEYS` and would not take a key with a foreign
      name. The training history says which real key "appeared" in which entry and under which name it lived
      before. The data of an older format a test does not write by hand: the prop converts back the data the add-on itself
      created — the data of a new install, a backup file, an uploaded gist.
    - What the entries do with a key, one case per setting and per key of a group: the key was always there; appeared;
      appeared, and a later entry renamed it; appeared, and a later one changed the kind of its value;
      renamed; changed the kind of its value; removed; removed, and a later entry introduced the same name anew with
      another meaning.
    - The entries get into the flows by a replacement of the content of the list given by
      [migrations-main.js](/addon/src/js/migrations-main.js), in the context of a test before the start of the add-on. The third
      argument of `migrate` does not suit this: the start and the sync call `migrate` themselves.
    - The expectation of a test is derived from the rule, not from the code: the value of the storage is what the entry gave; the value
      of foreign data is what it held; of what it did not hold — the local value, and at a restore with
      the clearing — the value of a new install.

    The axes of the states:
    - the place: the storage, a file, the gist;
    - the version of the data: before all the entries, between them, of the format of the add-on, newer than the add-on, without a version;
    - what an entry does with a key (above), for a setting, a key of a group and a key of the default group;
    - for a restore: with the clearing and without, with groups and without them;
    - for a sync: trusting the cloud and the local data, a group on both sides, only in the gist, only
      local, a stub as the first record of the gist, a gist without groups, a second sync after the migration of the gist.

    **The storage in the tests.** A test that starts the background gives the add-on either an empty storage, this is a new
    install, or whole data: the data of a new install with the keys the test needs over it. It is given by
    the prop [fresh-data-prop.js](/addon/test/fresh-data-prop.js): it takes the data from `createFreshData`
    (decision 28). A storage with `version` alone and a couple of keys the start stops at the check of completeness. So
    today start the helpers of [cloud-sync.test.js](/addon/test/cloud-sync.test.js),
    [events.test.js](/addon/test/events.test.js) (`startAddonWithGist`) and the test "Browser settings from the
    cloud" in [settings.test.js](/addon/test/settings.test.js): they move to the prop. A test of a module
    that does not start the background still puts only its own keys into the storage: the module reads what lies there.

    How a test runs a sync:
    - GitHub is one helper, [github-gist-prop.js](/addon/test/github-gist-prop.js): `profile.network` on
      `https://api.github.com/` with one gist in the memory of the test. It answers the requests made by
      [githubgist.js](/addon/src/js/sync/cloud/githubgist.js): the list of gists, a gist, its commits, a creation
      and an edit. `events.test.js` and `cloud-sync.test.js` use it.
    - The content of the cloud a test does not write by hand. The first sync uploads the data of the add-on itself, the test changes the
      needed keys of the settings in what was uploaded and puts it back into the gist.
    - "The user toggled a setting during the sync" is `Settings.save` of a page called after
      the sync has read the local data and before it has written it. The moment matters:
      - Before the read. The merge sees the toggled setting as a difference from the cloud, and when the cloud is trusted
        the cloud wins. It is meant so, and after this change it will be the same (Risks).
      - After the read. The merge does not touch the setting, while the sync today writes all the keys of what was read and
        overwrites it. It is this that decision 8 cures.

      The test gets to the right moment from a handler of `progress.sync` in the background, at step 46: it is the first step
      after the read ([cloud.js:247](/addon/src/js/sync/cloud/cloud.js#L247)). The handler stands in the background
      so that the write of the page is called at that very step.

      The number 46 is the only foothold inside the window, and the test is tied to it. If the progress steps shift,
      the test will miss the window:
      - Before the read. The cloud will overwrite the setting by intent, and the test will turn red with correct code. This
        is visible at once.
      - After the write of the settings. The setting will survive with any code, even with the current one: the test would stay
        green and check nothing.

      Against the second miss the test is protected by a check of the order. By `profile.calls('storage.local.set')` the write of
      the page with `showArchivedGroups` stands before the write of the background with `colorScheme`. The background in this scenario
      always writes: the merge takes `colorScheme` from the cloud.

    Checked by the probe `sandbox/settings-module/sync-probe.test.js` on the current code:
    - The stub runs the whole sync: an upload, a sync that trusts the cloud, a sync with a wrong token. Not a single
      call was left without a model.
    - A setting toggled at step 1 and at step 46 is overwritten alike after the sync: the sync writes 36
      keys at once. On the current code the two moments cannot be told apart by the outcome, after decision 8 they will give
      different ones. A test that toggles before the read would stay red after the code too.

    The files in `addon/test/`:
    - [shared-state.test.js](/addon/test/shared-state.test.js),
      [version-utils.test.js](/addon/test/version-utils.test.js) and [json.test.js](/addon/test/json.test.js) —
      modules without a spec
    - [events.test.js](/addon/test/events.test.js) — the spec `events`
    - [storage.test.js](/addon/test/storage.test.js) — the spec `storage`
    - [settings.test.js](/addon/test/settings.test.js) — the spec `settings`
    - [cloud-sync.test.js](/addon/test/cloud-sync.test.js) — the spec `cloud-sync`
    - [addon-data.test.js](/addon/test/addon-data.test.js) — the spec `addon-data`
    - [migration.test.js](/addon/test/migration.test.js) — the states of the migration in the three places of the data on training
      entries, tests without a scenario
    - [migration-entries-prop.js](/addon/test/migration-entries-prop.js) — the training migration entries and the data
      of the older training formats, not a test
    - [github-gist-prop.js](/addon/test/github-gist-prop.js) — a gist for the tests with a run of the sync, not a test
    - [fresh-data-prop.js](/addon/test/fresh-data-prop.js) — the data of a new install for the tests that
      start the background, not a test

    The price is the tests of all the scenarios in this same change. The alternative is a separate session. Then the promises
    of the modules would be checked by hand in the console, and by the end of the groups, which go without a stop, a part of such
    checks is already wrong.

23. **The data of the add-on is gathered as one object by `addon-data.js`.**
    The backup and the sync begin with one and the same: the settings, the version of the format, the groups with their tabs and
    the containers of those groups as one object. Today these are two twins:
    [createBackup](/addon/src/background.js#L1216) and the snapshot of the sync
    ([cloud.js:236](/addon/src/js/sync/cloud/cloud.js#L236)). A new key of the data of the add-on would have to be
    added in both, and one forgotten in one place would silently not get into the backup or into the cloud.

    A new module [addon-data.js](/addon/src/js/addon-data.js) with one function, both move to it:

    ```js
    // addon-data.js
    export async function load(params) {
        const data = stampVersion(Settings.copy());
        const {groups} = await Groups.load(null, true, params);

        data.groups = groups;
        data.containers = Containers.getToExport(data);

        return data;
    }
    ```

    `params` are the flags of the read of the tabs, they go into [Groups.load](/addon/src/js/groups.js#L333) as they are
    (`DESIGN-PARAMS.md` §1).

    The module knows the add-on, the caller knows its carrier. What is left to the callers:
    - `createBackup`: the skip of an empty auto-backup, the pinned tabs, the sub-groups and
      [Tabs.prepareForSave](/addon/src/js/tabs.js#L2002) of the tabs of every group.
    - The sync: the conversion of the default container into `firefox-default`,
      [mapDefaultContainer](/addon/src/js/containers.js#L310). It is a rule of the cloud, like the rest of the
      conversion of the containers in `cloud.js`, and it has a pair: before the write the sync converts the data back
      ([cloud.js:270](/addon/src/js/sync/cloud/cloud.js#L270)).

    In a backup the containers are computed before `prepareForSave`, not after. The list comes out the same:
    [getToExport](/addon/src/js/containers.js#L284) drops the default container and the temporary ones, and
    `prepareForSave` does not change the other ids.

    What is in the data: the keys of the settings, `version` and `groups`. The other keys of the storage —
    `tabsToRestore`, the token and the file name of the gist — do not go into a backup and into the cloud, as today: they are not data
    of the add-on (decision 25). The local-only settings are in the data, the sync does not let them into the cloud (decision 31).

    The price is a file for one function. In a backup file `pinnedTabs` comes after `containers`.

    Rejected:
    - The conversion of the default container inside `load`, by a key of `params` or by a separate argument
      (the developer). The module would know a rule of one carrier, and the pair "there and back" in `cloud.js`
      would part into two files. The key of `params` would besides travel down the chain of the read of the tabs for nothing.
    - The data without the local-only settings for the sync (decision 25) inside `load`. This too is a rule of one carrier:
      `load` gives the data of the add-on whole, and what of it goes into the cloud is decided by `cloud.js` (decision 31).
    - `groups.js`: it needs [stampVersion](/addon/src/js/migration.js#L61), and `migration.js` through
      `migrations-main.js` and `tabs.js` pulls `groups.js`. It would make a cycle of imports, and the modules of the graph have an
      `await` at the root.
    - `migration.js`: there is no cycle, but a module about the format and the version would know live tabs and containers.
    - `storage.js` and `settings.js`: they cannot import the groups, the same cycle.
    - To read the keys `NON_OPTION_KEYS` from the storage additionally in `createBackup`, so that a new key that is not a setting
      gets into a backup by itself (the developer: leave as it is). It is an extra read of the groups, which are replaced
      right there, and a new key would travel into the file and back into the storage without a decision how to carry it.

24. **`json.js` is the native `JSON` except for cyclic references.**
    The intent of the module (the developer): to behave like the native `JSON` in everything but one. A cyclic reference
    drops out of the result instead of throwing. Today there are three differences:
    - `stringify(undefined)` gives the string `'null'`, `clone(undefined)` — `null`: the argument of both has
      the default `= null`. It appeared in `clone` (the commit `bcfd60ea`) and passed to `stringify` when that one
      was taken out of `clone` (the commit `c5d35dca`). The branch of the sync "there is no key of a setting"
      is written for the native behavior (decision 8), and it did not work.
    - The protection from cycles remembers every object it met and throws out any repeat, not only a cycle: of
      two references to one object the first one stays (`BUGS.md` No. 30).
    - The replacer of the caller is called without `this`.

    What it becomes:
    - `stringify(value, replacer, space)` without defaults gives the same as the native `JSON.stringify`.
    - `clone(value)` is a round trip through JSON text. A value that has no text (`undefined`, a function,
      a symbol) gives `undefined`: the native `JSON.parse(undefined)` would throw.
    - The protection remembers only the ancestors of the current value. An object drops out when it itself lies on the way from the root
      to itself. It recognizes the ancestors by `this` of the replacer: it is the object that holds the key.
    - The replacer of the caller is called first and with the native `this`, the protection looks at what it returned.
    - A replacer array, a list of allowed keys, throws a `TypeError`. Nobody passes it, and it must not be skipped
      silently: the result would differ from the native one.

    Who passes `undefined` today:
    - [logger.js:297](/addon/src/js/logger.js#L297): `JSON.clone(storage.errors) ?? []`. It works as before,
      `??` catches `undefined` too.
    - [cloud.js:1038](/addon/src/js/sync/cloud/cloud.js#L1038): the branch of the sync "there is no key of a setting". It
      is removed (decision 31).
    - [isEqual](/addon/src/js/sync/cloud/cloud.js#L1206) in `assignGroupKeys`: `null` against an absent
      key becomes a difference, like any other pair "a value against an absence". Today such a pair
      is taken for equal and is not synced.

    The other calls of the module pass objects, arrays and strings, nothing changes for them.

    What does not change: [prefixed-storage.js](/addon/src/js/prefixed-storage.js#L125) has a copy of its own of the protection from
    cycles, with the same disease. It is not a part of this change.

    The tests are [json.test.js](/addon/test/json.test.js), a module without a spec (decision 22).

25. **The data of the add-on holds all the keys of its format. The defaults are needed once.**
    The data of the add-on is `version`, `groups` and every setting (`ALL_OPTION_KEYS`). It lies in three
    places: in the storage, in the gist and in a backup file. There is one rule for all three: data of the format N has every
    key of the format N — in the gist every one but the local-only settings (below), — and nobody puts a default in for
    a key that is absent.

    **The gist carries the data without the local-only settings.** The settings of the auto-backup and of the sync itself — seven keys
    `autoBackup…` and five `sync…` — every device has its own: the schedule, the location and the path of the backup with the names of the folders
    of the user, the location of the sync settings. They take no part in the merge today either
    ([cloud.js:1023](/addon/src/js/sync/cloud/cloud.js#L1023)), and they go into the gist: the first sync uploads a copy
    of the local data whole. In the gist they lie forever as the values of the first device, not a single
    device reads them, and a gist restored as a backup brings the backup path and the sync settings of another device.
    Now they do not go into the cloud (the developer). These are the `local-only settings`, in the specs by the same name:
    like a local-only group, they do not go into the cloud and do not come from it. The list is the constant
    `LOCAL_ONLY_OPTION_KEYS` in [constants.js](/addon/src/js/constants.js), the keys of the data of the gist are
    `CLOUD_DATA_KEYS`: `DATA_KEYS` without them.
    The rule of completeness for a gist of the format of the add-on is every key of `CLOUD_DATA_KEYS` (decision 31). The list is explicit, not
    by the beginning of the name of a key: a new setting gets into it by a decision, not by a name.

    Besides the data every place has something of its own, and it does not belong to the data:
    - the gist and a backup file carry `containers`, a backup file also `pinnedTabs`
    - in the storage next to it lie `tabsToRestore` and, when the location of the sync settings is the storage, the token and the file name
      of the gist

    Who does what with a key of the data:
    - It is created by a new install and a restore with the clearing: the data of a new install, `DEFAULT_OPTIONS` with
      the version marker (decisions 28 and 30).
    - It is added, changed and removed only by a migration entry (decision 29). A major of the version is a migration
      of the data: a version without a migration is not a major, and a new key does not appear without a new major (the developer).
      A value for a key that is not in the data an entry gives only in the storage. To foreign data of an older format it
      adds no keys: a backup file is laid over whole data (decision 36), the gist gets them from the local
      data (decision 38).
    - It is read by the one who needs the value, and they get what lies there (decisions 26 and 27).

    A change of a default in `DEFAULT_OPTIONS` changes only the data of future new installs. For those who have already installed
    the add-on the value lies in the storage, and only a migration entry can change it. Before, such a change
    silently changed the setting for everyone who had never saved it.

    Today three places put a default in:
    - [initLocalData](/addon/src/js/migration.js#L126) puts `DEFAULT_OPTIONS` under the data of the storage
      ([migration.js:140](/addon/src/js/migration.js#L140)) and only then calls the migration entries.
    - A new install writes `version` alone into the storage
      ([migration.js:132](/addon/src/js/migration.js#L132)): the values of the settings are taken from the defaults at
      a read.
    - [Storage.get](/addon/src/js/storage.js#L32) and the mirror of `settings.js`
      ([settings.js:41](/addon/src/js/settings.js#L41)) put a default in for a key that is not in the
      storage.

    What comes of it:
    - The storage holds only the keys somebody wrote, while the gist and a backup hold all: they are gathered from the mirror.
      The format of the cloud and the format of the storage are never equal.
    - After a migration the mixture is written whole: one who updated has all the keys in the storage, a new install
      none. A default changed in the code later changes the setting only for the second ones.
    - A migration entry cannot tell a value of the user from a default of the new version.
    - The data of the gist goes through the same entries without the defaults. This difference was covered by the block "the key of a setting is not in the
      cloud" in `syncOptions` (decision 31).
    - The content script reads the hotkeys with a default of its own, an empty list
      ([content-script.js:20](/addon/src/web/content-script.js#L20)): on a new install there is no key `hotkeys` in
      the storage, and the default hotkeys do not work on the pages of sites until the list is saved.
    - In 5 `version` lay among the defaults in the same way: a storage without the marker looked like data of the current version, and
      migrations were skipped.

    The list of the keys of the data is a new constant `DATA_KEYS` in [constants.js](/addon/src/js/constants.js):
    `NON_OPTION_KEYS` and `ALL_OPTION_KEYS` together. By it the completeness of the storage is checked (decision 28), the keys
    of a backup are picked (decision 30) and a default at a read is refused (decision 26). The completeness of the gist is checked by
    `CLOUD_DATA_KEYS` (decision 31).

    Where `DEFAULT_OPTIONS` stays:
    - `createFreshData` in [migration.js](/addon/src/js/migration.js) — the data of a new install.
    - The field of the title of the temporary container: an empty input saves the default title
      ([Options.vue:316](/addon/src/options/Options.vue#L316)). It is a value that is written, not
      one put in at a read.
    - The lists of keys: `ALL_OPTION_KEYS`, `ONLY_BOOL_OPTION_KEYS`.

    The token and the file name of the gist are not data of the add-on: they live in the Firefox Sync area or in the storage, and this
    change does not touch their read with `DEFAULT_SYNC_OPTIONS` (Findings of `proposal.md`).

    Rejected:
    - To put the defaults under the data of the gist too, as under the storage. The mixing in would spread further.
    - To remove the mixing in from the migration and leave the read with the defaults (the developer: everything changes or
      nothing).

26. **`Storage.get` gives only what lies in the storage.**
    `get(keys)` passes `keys` to the browser as it is:
    - A string or an array of strings — the answer has only the keys that are in the storage.
    - Without an argument — the whole storage.
    - An object `{key: default}` — a default of the caller for a key that does not exist. Only for a key that is
      not data of the add-on: on a key from `DATA_KEYS` the call throws. A default cannot be put in for a key of the data
      through the module.

    ```js
    // storage.js
    export async function get(keys = null) {
        // … an object with a key from DATA_KEYS — throw
        return StorageUtils.nativeGet('local', keys, log);
    }
    ```

    Gone are the second argument `defaultData`, [getKeysData](/addon/src/js/storage-utils.js#L4) and
    [getRaw](/addon/src/js/storage.js#L42): `get()` without an argument gives the same.

    Who reads:
    - `settings.js` — an array of the keys of the settings at the load (decision 27) and `version` before a write
      (decision 19).
    - `initLocalData` — the whole storage: `Storage.get()` instead of `getRaw()`.
    - [Groups.load](/addon/src/js/groups.js#L333), [edit-group.vue](/addon/src/components/edit-group.vue),
      [open-in-container.js](/addon/src/help/open-in-container.js) and
      [loadGroups](/addon/src/options/Options.vue#L319) of the options page — `groups`. The key always exists: it is
      put in by the data of a new install. All four read in a working add-on.
    - [windows.js:702](/addon/src/js/windows.js#L702) — `tabsToRestore`. The key is not data: it does not exist when
      there is nothing to restore, and the caller takes an empty list itself.
    - The sync and the sync block of the options page — the token and the file name of the gist:
      `Storage.get(Constants.DEFAULT_SYNC_OPTIONS)`, the defaults are passed explicitly
      ([cloud.js:159](/addon/src/js/sync/cloud/cloud.js#L159),
      [github-gist.vue:126](/addon/src/options/github-gist.vue#L126)).
    - The content script reads `hotkeys` from the browser itself, by name. The key does not exist yet — the add-on is preparing the data:
      the read is repeated, as on an error ([loadHotkeys](/addon/src/web/content-script.js#L17)).

    The facts of the browser this stands on are decision 32.

27. **The mirror of the settings holds what lies in the storage.**
    `settings.js` at its load reads the keys of the settings and puts into the mirror those that exist. In a working add-on
    all exist (decision 25).

    While the add-on has not prepared the data, a setting has no value: `get(key)` gives `undefined`. It happens
    twice, both times only until the end of `initLocalData` (decision 28):
    - a new install, before the first write of the start
    - the first start after an update from old data, before the write of the migration: the mirror has what lay there

    The first write of a key is a change:
    - `storage.js`, `skipEqual`: the first write and a removal of a key are always a change (decision 1). There is nothing
      to compare with: there was no value before the first write. One comparison is left, for a write over a former
      value.
    - `settings.js` on `added.<key>` puts the value into the mirror and reports `changed.<key>` without an old
      value (decision 2). So the write of a new install and the write of the migration reach the mirror of every
      context and the subscribers.

    With the defaults it was otherwise: a first write equal to the default `storage.js` cut off as "not a change". Without
    the defaults at a read the mirror of a new install would not get a single value.

    Who reads a setting at the load of a module, before the start:
    - [containers.js:74](/addon/src/js/containers.js#L74) — the title of the temporary container
    - [tabs.js:43](/addon/src/js/tabs.js#L43) — whether the thumbnails are needed

    Both are subscribed to a change of their key at the load as well, and the first write puts them in order.
    The others read at the moment of use, after the start.

    Rejected — to throw on a key that is not in the mirror yet. A read at the load of a module would have to
    be replaced by a check "is there a value yet" in every such place. A mistake of the developer, a key forgotten in a migration
    entry, is loudly caught by the check of completeness at the start (decision 28).

28. **The start: read, migrated, saved.**
    [initLocalData](/addon/src/js/migration.js#L126):

    ```js
    // migration.js
    export function createFreshData() {
        return stampVersion(structuredClone(Constants.DEFAULT_OPTIONS));
    }

    export async function initLocalData() {
        const storageData = await Storage.get();

        // a storage without the marker: a new install or the data of the versions 5.2–5.3.1
        if (!storageData.version) {
            if (!Object.keys(storageData).length) {
                const data = createFreshData();

                // … the write of the data whole and the wait for its event
                return {data, error: null};
            }

            // a new install of 5.2–5.3.1 did not write the marker
            storageData.version = '0';
        }

        // only what lies in the storage
        const result = await migrate(storageData, Constants.DATA_PLACE.STORAGE);

        // … data newer than the add-on — an answer with an error, as now
        // … the data lacks a key of the format — throw

        if (result.migrated) {
            // … the write of the data with the marker and the wait for its event, then the removal of the old keys
        }

        return {data: result.data, error: null};
    }
    ```

    - **An empty storage is a new install.** The data is created from the defaults and is written whole, by one
      write. Today `version` alone is written.
    - **A non-empty one goes into the migration as it is.** The migration entries see only what the user kept.
    - **The check of completeness.** After the migration the data must have every key from `DATA_KEYS`. If at least
      one is absent, `initLocalData` throws before the write: the start stops, the button of the add-on offers
      to reload it, the log names the keys, the storage is not touched. It is a mistake of the developer, a migration
      entry forgot a key, or damaged data. The add-on does not work on it instead of completing it silently.
      Before, a missing key was covered by the default at a read, now nothing covers it.
    - **The write is heard.** `initLocalData` returns when the event of its write has reached this context.
      Before the write it subscribes to `added.version` and `changed.version` through `Storage.on`, after the write
      it waits for the event. The write of a new install and the write of the migration always change `version`. The event of its own write
      comes after its answer (§5): by its arrival the mirror of the settings of the background holds what was written, and the subscribers
      are told (decision 2). The handler of the event only resolves a promise. The continuation of `initLocalData` goes
      as a microtask, that is, after `storage.js` has synchronously handed out all the keys of this write and its batch
      events: the order of the key `version` among the keys of the write means nothing. Without the wait `init` would go
      on with a mirror without values: the alarms and the menus
      it sets by `Settings.get` ([background.js:1660](/addon/src/background.js#L1660)).

    - **A storage without the marker the start meets twice, once each per install.** The first question of the start to the storage is
      whether it has `version`. No, and the storage is empty — a new install. No, and there is data — a storage of a new
      install of the versions 5.2–5.3.1:
      - Before 5.1 the default of `version` was `'1.0'`: the first start recognized it, put the current version and wrote
        all the data. Since 5.2 the default became the version of the manifest: the start took the data for current and wrote nothing.
        The marker appeared only with the first write of all the data: by a migration at an update from a version that had written
        the marker, or by a restore of a backup with the clearing.
      - All the versions wrote the marker only together with all the data (the tags 2.2–5.3.1). A storage without it holds keys
        saved one at a time, and there is no list `groups` in it until the user has created a group. A storage with
        the marker is whole.
      - Such a storage gets `version` `'0'`, below any migration entry, and nothing more. The list of groups and
        the other keys that are absent are given to it by the entry "6": it looks at the shape of the data, not at the marker
        (decision 29). There is no separate constant for `'0'`: only this line needs the value.

      After the write of the migration the marker lies in the storage together with the data, and the start does not enter the branch any more. If it died before
      the write, the next start repeats it. An ordinary start asks the storage one question and does not get to the repair.
      After decision 30 a storage without the marker is left only by version 5.

      Rejected:
      - To repair in `migrate` by the place of the data. The rule of one state of the storage would live in a mechanism common to
        three places and would be checked at every sync and every import of a backup.
      - To repair by the install event, `runtime.onInstalled` with `previousVersion`. An add-on updated while disabled does not
        get the event at all, and the order of the event and of the first read of the storage is not guaranteed
        (`BEHAVIOR-LIFECYCLE.md` §1 and §2).
      - To leave the marker to the entry "6" too. The entry itself is chosen by `migrate` by the marker.

29. **The entry "6" itself adds the keys of the format 6.**
    A migration entry is the only place where old data gets a new key. The entry "6" explicitly
    sets only `hotkeys`, `defaultGroupProps`, `browserSettings` and, if the data has the old keys,
    `colorScheme`, `showArchivedGroups` and `autoBackupFilePath`. The other three dozen keys of the format 6 it
    gets from the mixing in of `initLocalData`, and on the data of a backup and of the gist it does not get them at all.

    The first step of the entry becomes a frozen list of the values of 6.0: every key of the format 6 that is not in the data
    gets its value from the list. So for the storage; to foreign data, a backup file and the cloud, the entry adds
    no keys (decisions 36 and 38). The list lies in the entry itself as literals, like `exampleGroup` for the groups
    ([migrations-main.js:188](/addon/src/js/migrations-main.js#L188)). The live `DEFAULT_OPTIONS` will go ahead in the next
    versions, while the entry "6" must give the format 6.

    Why by the first step. The rest of the entry then sees exactly what it sees today in `initLocalData`:
    the defaults of 6 under the data of the user. For the storage the behavior does not change: a user of 5 without the key
    `hotkeys` keeps the default hotkeys, `theme` moves into `colorScheme` over the value from the list.
    The `??=` lines for `hotkeys`, `defaultGroupProps` and `browserSettings`
    ([migrations-main.js:73](/addon/src/js/migrations-main.js#L73)) never fire after this and
    go away. `groups` is in the list too: a storage of an old version may have no list of groups (decision 28), and
    the entry goes over the groups and would fail without the key.

    A backup file of version 5 after the migration holds only what it held, in the names of the format 6 (decision 36).
    Restored without the clearing with the settings, it writes the settings that were in it; the settings new in 6
    stay locally as they were. The former decision "a file after the migration is whole, like the data of a device
    that updated to 6" is cancelled (the developer, a finding of `proposal.md`): it overwrote the choice
    of the user by values nobody had chosen.

    The major 6 is not published, the entry is edited in place (`AGENTS.md`, "Data format and migrations").

    An entry of the next major adds its key to the storage by one line, under a check of the place
    (`if (isStorage) data.newKey = value`), and a key in the storage has no other source.

    The place stands in three lines of the entry "6", not in every line that can create a key. A line of a conversion
    works only when the data holds the key, alike for any place. The keys that are absent the storage alone
    gets: the filling of the data with the list of the values of 6.0, the filling of a group with the list `exampleGroup` at the end of the loop
    over the groups and a random color of a group without `iconColor`, which is not in `exampleGroup`. There is no flag `addsKeys` in the entry
    (the developer: it is not clear). For the storage the result is the same: a key that a line of the conversion
    set before is set by the filling at the end of the loop, with the same value.

    A guard test, without a scenario: data with the marker of an old version and with groups alone after the migration has exactly
    the keys the data of a new install has, and the data of a new install the migration does not change. An entry that
    forgot a key is a red test. By the release of the next major the data of a new install of the previous one is kept in
    the tests as a sample, and the guard starts from it. The second guard is for foreign data (decisions 36 and 38): a file and the cloud
    that have only `version` and `groups` after the migration hold only them. The third is for the groups of the storage:
    after a start on a sample of old data a group holds exactly the keys of a group the add-on creates. The check
    of completeness at the start looks only at the keys of the top level (decision 28), and an entry that forgot a key of a group
    would go unnoticed without this guard.

30. **A restore of a backup writes only keys of the data.**
    [restoreBackup](/addon/src/background.js#L1246) takes `groups` and the keys of the settings from what was passed.
    The rest does not get into the storage, whatever lies in the file. Today foreign keys are sifted out only by
    the dialog ([getData](/addon/src/options/manage-addon-backup.vue#L116)), and `restoreBackup` itself writes everything
    it is given.

    - **Without the clearing** the groups and the settings that are in the backup are written. The other keys of the storage stay
      as they were: the storage was whole and stays whole.
    - **With the clearing** the data of a new install is written, `createFreshData` (decision 28), and over it the keys
      of the backup, by one write. The version marker is a part of the data of a new install: the next start does not take
      the storage for old data. Today there is no version in this write
      ([background.js:1424](/addon/src/background.js#L1424)): in 5 it lay in `DEFAULT_OPTIONS` and got
      there by itself. The next start runs all the migration entries over the restored data (the probe
      `sandbox/settings-module/restore-version-probe.test.js`).
    - **A setting that is not in the backup** gets the value of a new install with the clearing. For the hotkeys this is
      new: today a restore with the clearing without hotkeys in the backup leaves an empty list
      ([background.js:1300](/addon/src/background.js#L1300)), now — the hotkeys of a new install, as with
      the other settings. The merge of the lists of hotkeys stays with a restore without the clearing and runs only when
      the backup has hotkeys.
    - **The thumbnails** for the time of a restore with the clearing are taken from the same data of a new install, not from
      `DEFAULT_OPTIONS` ([background.js:1286](/addon/src/background.js#L1286)).

    The add-on writes a backup file whole (decision 23) but does not demand completeness of a foreign file: an import from other
    add-ons gives only groups, and a restore takes what there is. It is the storage that stays whole. A gist
    downloaded and imported as a backup does not carry the local-only settings (decision 25): without the clearing they stay
    as they were, with the clearing they get the values of a new install.

31. **The cloud: read, migrated, saved.**
    [syncData](/addon/src/js/sync/cloud/cloud.js#L388) migrates the data of the gist, but the upload is decided only by
    the merge. A cloud of a lower major stays old in the gist until something changes, and is migrated in
    memory at every sync (the probe `sandbox/settings-module/cloud-migration-probe.test.js`).

    - **The migrated cloud is uploaded by the same sync.** `changes.cloud` starts with
      `resultMigrate.migrated`. It is a duty of a major, not a price (the developer). From the first upload
      a device on the previous major gets "update the add-on" at a sync, until it is updated: so is built
      the refusal of data newer than the add-on (`DESIGN-CLOUD-UPLOAD.md` §7).
    - **The stubs do not reach the migration.** A stub `{id, uploadToCloud: false}` is a trait of the cloud, and
      its owner hides it. `cloud.js` takes the stubs out of `groups` of the data of the gist before the migration and after it
      puts each back into its place. What a stub is, is said by a new `isStub` in `cloud.js`, next to
      [createStub](/addon/src/js/sync/cloud/cloud.js#L842). A gist downloaded and imported as a backup
      goes through the migration on the page ([Options.vue:426](/addon/src/options/Options.vue#L426)): the stubs
      are dropped there as well, before the migration, by the same `isStub`. The branch of a stub in `restoreBackup`
      ([background.js:1250](/addon/src/background.js#L1250)) goes away, the refusal of a group without tabs stays.
      The rule "an entry that goes over the tabs skips a stub" leaves the header of `migration.js` and
      `DESIGN-CLOUD-UPLOAD.md` §6: today it rests on the memory of the author of an entry.
    - **The local-only settings do not go into the gist** (decision 25). The gist gets them by no way: the first
      gist is gathered from the keys of the cloud, `CLOUD_DATA_KEYS`, and `containers`; a migration entry adds no keys to the
      gist (decision 38); the merge goes over the keys of the cloud (decision 8). There is no block that took
      the local-only settings out of the data of the gist (the developer): there is nothing to take out. A key of a local-only
      setting written into the gist by hand the sync does not read, does not write locally and does not remove from the gist: against an edit
      by hand the add-on does not defend itself (`AGENTS.md`, Foreign data). A setting that becomes a local-only one in
      the next major is removed from the data of the gist by the entry of that major, for the place "the cloud": a key of the format is removed
      only by an entry. The sync does not touch the local values of the local-only settings.
    - **Damaged data of the gist stops the sync.** The data of a gist of the format of the add-on must have every
      key from `CLOUD_DATA_KEYS`. If at least one is absent, the sync fails with the error `githubInvalidGistContent`, the same one
      as on a gist that cannot be parsed as JSON
      ([githubgist.js:156](/addon/src/js/sync/cloud/githubgist.js#L156)). Nothing changes locally and in the
      gist. The add-on does not create such a gist: it was edited by hand. To complete it with a default means to write into
      the local settings what nobody chose. The check of completeness is a block in `syncData` itself, and it knows
      the format of the gist: of a gist of an older format, that is, a migrated one, it demands only `version`, `groups` and
      `defaultGroupProps`. A setting may have been unknown to its format, and in the merge it is given by the local data (decision 38):
      a setting erased from such a gist by hand cannot be told from a setting its format did not know, and it
      gets the local value. The default group is not taken so: a gist without it is damaged in any
      format.

      A gist without `version`, without a list `groups` or with a group without tabs that is not a stub is
      damaged too: without them the migration entries and the merge do not run. Today
      `migrate` on data without a version throws an error for the developer "data.version is not defined"
      ([migration.js:68](/addon/src/js/migration.js#L68)), which the user would see in the popup, on the page and
      in the notification of the auto-sync. This is decided by the migration itself (decision 34): to such a cloud it
      answers with the key `githubInvalidGistContent` in `error`, and the sync throws the same error
      as on a gist without another key. A storage without the marker, unlike the gist, is repaired by the start
      (decision 28): the versions 5.2–5.3.1 left it so. Only 6 writes the gist, always with the marker (a finding of
      `proposal.md`).
    - **The merge of the settings is a plain comparison.** The block "the key of a setting is not in the cloud" in
      [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1020) is removed: the values differ — it is written
      where the trust says (the developer). The block appeared in the commit `8e406f2f`, before the current migration, when
      nobody brought the cloud to the format. It also left the sides different: without `colorScheme` in the cloud and with
      the cloud trusted the sync passed, `dark` stayed locally, `auto` went into the cloud.

      The check "is the key in the data of the gist" in `syncOptions` does exist, but it is another one (decisions 8 and 38): it
      puts the local value into the gist, not the default, and only a gist of an older format gets to it. A gist
      of the format of the add-on without a setting is still stopped by the check of completeness.

    ```js
    // cloud.js, syncData
    // … the stubs are taken out of cloudData.groups and wait aside
    const resultMigrate = await Migration(cloudData, Constants.DATA_PLACE.CLOUD);
    // … data newer than the add-on, no version or no list groups — CloudError(resultMigrate.error)
    // … no key of its format — CloudError('githubInvalidGistContent'): for a gist of the format of the add-on it is any
    //   key of CLOUD_DATA_KEYS, for a gist of an older format — version, groups or defaultGroupProps
    // … the stubs are put back into their places
    // … the containers of both sides in common names
    // … the merge by subjects; what a gist of an older format did not hold each takes from the local data itself (decision 38)

    const changes = {
        // …
        cloud: resultMigrate.migrated, // the migrated cloud is uploaded by this same sync
    };
    ```

32. **The facts of the browser about reading the storage.**
    Decision 26 stands on what `storage.local.get` gives: for a string and an array — only the keys found,
    for an object — the default from it in place of what is not found, without an argument — the whole storage. So says MDN, and
    so answers the console of the developer. `BEHAVIOR-STORAGE.md` has no such facts: §1–§8 are about events. And
    the published version did not rely on a string and an array: `Storage.get` always passed the browser an object
    with defaults.

    A new round in [test-addon](/test-addon/README.md), `round-49.js`: every form of the argument on a key
    that exists and on a key that does not, for the three areas. `storage.local` and `storage.sync` are read by
    [nativeGet](/addon/src/js/storage-utils.js#L20). `storage.session` the add-on already reads by a string:
    [menus.js:49](/addon/src/js/menus.js#L49), [groups.js:726](/addon/src/js/groups.js#L726),
    [notification.js:107](/addon/src/js/notification.js#L107). The round is run by the developer. The facts go into
    `BEHAVIOR-STORAGE.md` under the next numbers, the expectations — into the test.

    The browser stub already models these forms, MDN is named as the source
    ([browser-stub.js](/browser-stub/browser-stub.js), the coverage table of its
    [README](/browser-stub/README.md)). After the round the model is compared with the facts, and the README names
    them as the source.

    The round goes as the first group of tasks: the code of decision 26 is written on what is measured. A fact that differs from
    the decision is a finding in `proposal.md`.

    The round was run on Firefox 162, the facts are `BEHAVIOR-STORAGE.md` §9 and §10:
    - They agree with decision 26. A string and an array give only the keys found, an object — the default in place of
      what is not found, a call without an argument — the whole area, and so in all three areas (§9).
    - New is the default `undefined` in an object (§10). A key that does not exist `storage.local` does not put into the answer,
      `storage.session` puts with the value `undefined`, `storage.sync` — with `null`, which nobody wrote.
      So [getKeysData](/addon/src/js/storage-utils.js#L4) asks for a key without a default today, and
      it works only because the area is `storage.local`. After decision 26 this form does not exist in the add-on:
      a key is asked for by name.
    - The model of the stub answered to this form alike in all three areas. It is brought to the fact.

33. **The docs: the data of the add-on.**
    - A new [docs/DESIGN-DATA.md](/docs/DESIGN-DATA.md) is the data of the add-on: what it is, the three places where it lies,
      and what each has besides the data; the rule of completeness and who creates, changes and reads a key; a new install;
      the start, the migration and the version marker; the check of completeness; a restore of a backup; what a migration entry must do.
      Today this is explained by the header of `migration.js`. The explanation moves into the doc, the header keeps a short
      label and a link: the doc explains, not the code (`AGENTS.md`).
    - `DESIGN-SETTINGS.md`:
      - §1 — the value of a setting lies in the storage, a default is not put in at a read
      - §2 and §3 — the first write of a key
      - §4 — a new install writes the data whole, `initLocalData` waits for the event of its write
      - §5 — the first write has no old value
      - §6 — the merge of the settings without the branch about a missing key, the local-only settings do not go into the cloud, a sync
        that changed only settings writes only them
      - §8 — the page of an add-on that is not working (decision 20)
    - `BEHAVIOR-STORAGE.md`: the facts about a read (decision 32); in "Conclusions for the add-on" — a new install
      writes all the keys, the first write of a key is a change.
    - `DESIGN-MESSAGES.md` §6: the exception for `skipEqual` without words about the default of a key.
    - `DESIGN-CLOUD-UPLOAD.md`: §6 — without the rule about the stubs for a migration entry, the local-only settings do not go into the
      gist; §7 — the migrated cloud is uploaded by the same sync, damaged data of the gist stops the sync, a sync
      that changed only settings writes only them.
    - `AGENTS.md`, the section "Data format and migrations", gets a rule: the data of the add-on holds every key
      of its format in the storage, in the cloud and in a backup; a key is added only by a migration entry, a default is not put in
      at a read; a version without a migration is not a major.
    - [addon/test/README.md](/addon/test/README.md): the new test file and the prop of the data of a new install
      (decision 22).

34. **The migration knows where the data lies.**
    Today a migration entry sees only the flag `applyToCurrentInstance`: the data of the storage or not. Whether
    the data is fit for the entries every caller checks itself and in its own way:
    - the start puts `LEGACY_VERSION` in for a storage without the marker ([initLocalData](/addon/src/js/migration.js#L112));
    - the sync checks `version` of the gist before the migration ([syncData](/addon/src/js/sync/cloud/cloud.js#L389));
    - the page checks `version` and the list of groups of a file ([openBackupToRestore](/addon/src/options/Options.vue#L392));
    - `restoreBackup` checks the tabs of the groups, though the dialog would break on a group without tabs earlier;
    - [migrate](/addon/src/js/migration.js#L52) itself throws an error for the developer on data without a version.

    An entry of the next major that needs a local-only setting will not find it in the data of the gist: they are not in the cloud
    (decision 25).

    `migrate(data, place)` gets a mandatory place of the data, and the entries get it instead of the flag:

    ```js
    // constants.js
    export const DATA_PLACE = Object.freeze({
        STORAGE: 'storage',
        FILE: 'file',
        CLOUD: 'cloud',
    });

    // migration.js
    export default async function migrate(data, place) {
        // … place not from DATA_PLACE — throw, a mistake of the developer
        // … data newer than the add-on — as now, by version alone and before the check of the shape
        // … a file and the cloud without version, without a list groups or with a group without a list tabs —
        //   result.error = the locale key of their place, return. There is no refusal for the storage
        // … the entries: await migration.migration?.(data, place)
    }
    ```

    - **The place is a mandatory argument.** Today the page and the sync call `migrate` without the second argument and silently
      get "not the storage". A place not from `DATA_PLACE` is a mistake of the developer, `migrate` throws.
    - **The entries see the place.** The entry "6" works with the live add-on when `place === STORAGE`, as before with
      `applyToCurrentInstance`. An entry that needs a local-only setting sees that the data is the cloud, and decides
      itself, without an invented value. By the place an entry also divides the data into its own and foreign: a key that is not in the
      data it gives to the storage only (decisions 36 and 38).
    - **Data newer than the add-on is recognized first, by `version` alone.** The check of the shape below describes the format
      this add-on knows, while the next major may hold the groups and the tabs otherwise. A published version
      stays with its order of checks forever: to a gist or a file of a higher major it must answer "update
      the add-on", whatever their shape. The answer "incorrect data" the user would understand as a damaged gist, though
      an update of the add-on cures it. Data without `version` is not taken for newer and goes into the check of the shape. The price: data
      where `version` is not a string and the shape is broken as well gives a `TypeError` of the comparison of versions instead of a refusal by the shape;
      with a whole shape it was there anyway. It is data corrupted by hand, the add-on does not defend itself against it.
    - **Foreign data `migrate` checks before the entries.** The cloud and a backup file without `version` or without a list
      `groups`, every group of which has a list `tabs`, do not go through the entries. The stubs of the cloud are put
      aside by this time (below). `migrate` puts into `error` the
      locale key of its place and answers in the same way as on data newer than the add-on. The cloud — `githubInvalidGistContent`, the
      same error as on a gist without another key (decision 31). A file — a new key `invalidBackupFile` with the text of
      the current message of the page "This is wrong backup!", in the locales en, ru and uk. A group without tabs in a file
      breaks the restore dialog today: it reads `group.tabs.length` of every group
      ([manage-addon-backup.vue:218](/addon/src/options/manage-addon-backup.vue#L218)); in the cloud it brings
      the merge of the groups down ([cloud.js:472](/addon/src/js/sync/cloud/cloud.js#L472)).
    - **The storage `migrate` does not refuse.** It is the add-on's own data: what old versions left in it
      is repaired and does not stop the start, and the user gets a working add-on with their data
      (the developer). The marker is given to a storage without `version` by the start (decision 28), the list of groups and the other keys
      that are absent — by the entry "6" (decision 29). The completeness after the migration is checked by the start (decision 28).
    - **The callers pass the place and read `error`.** The start — `STORAGE`, the sync — `CLOUD`, the page — `FILE`
      for a chosen file and for a backup from the host. The sync throws `CloudError(resultMigrate.error)` by its common
      branch, the page throws `resultMigrate.error`, the notification is shown by the one who called it. The check of
      `version` in the sync and the check of `version` and the groups on the page go away.

    What is left to the callers:
    - a storage without the marker — in `initLocalData` (decision 28): it is a trait of the storage of the versions 5.2–5.3.1, not
      of the migration;
    - the stubs, the keys of the cloud and where a gist of an older format takes the keys it did not hold — in `cloud.js`
      (decisions 31 and 38): these are traits of the cloud, not of the migration. The sync and
      the page take the stubs out before the migration, so `extractGroupStubs` accepts any value of `groups`:
      in what is not a list there are no stubs, and the refusal of such data is given by `migrate`;
    - the completeness after the migration — `getMissingDataKeys` of the start and of the sync: every place has a list of keys of its own, and
      completeness is not demanded of a backup file (decision 30).

    **Foreign data is checked where it enters the add-on, from there on it is trusted** (the developer). Today almost everyone
    on the way checks the shape of the data again: `restoreBackup` — the list of groups and the tabs of the groups, `mapDefaultContainer` —
    the list of groups. The add-on is one whole: a check at the entry gives a known shape, and the modules behind it do not check it.
    There are four places of entry:
    - the storage at the start — `initLocalData`: the marker for a storage without the marker, the migration `STORAGE` and the check of completeness.
      From there on the data is whole, all the keys of `DATA_KEYS`;
    - the gist — `syncData`: the stubs are put aside, the migration `CLOUD`, the check of completeness by the format of the gist (decision 31).
      From there on a gist of the format of the add-on is whole, and a gist of an older format lacks only what its format did not
      know: this the merge takes from the local data (decision 38). `groups` are groups with tabs and stubs. A stub is
      a lawful record of the cloud,
      so `?? []` of the tabs of a cloud group in the merge ([cloud.js:480](/addon/src/js/sync/cloud/cloud.js#L480),
      [cloud.js:550](/addon/src/js/sync/cloud/cloud.js#L550)) is the shape of the cloud, not distrust, and it stays;
    - a backup of STG, a chosen file or a backup of the host, — `openBackupToRestore`: the migration `FILE`. From there on it is "the data
      of a backup": `version` and `groups` — a list of groups, each with a list `tabs`; the other keys are optional;
    - the backups of other add-ons: their import functions build the same shape of "the data of a backup" themselves.

    **The contract of the restore dialog.** On the input — the data of a backup. On the output
    ([getData](/addon/src/options/manage-addon-backup.vue#L116)) `groups` always exists too: the chosen groups or
    an empty list. Today, when no groups are chosen, there is no key. The settings, the hotkeys, `containers` and `pinnedTabs` are
    optional: their presence is the choice of the user. The dialog offers the hotkeys when the backup has their list, even
    an empty one: the user removed them all, and a restore with the clearing must not bring back the hotkeys of a new install.
    - [restoreBackup](/addon/src/background.js#L1246) trusts the shape: `data.groups ?? []`, `data.groups ??= []` and
      the refusal of a group without tabs go away. The tabs of the groups are guaranteed by the place of entry.
    - [mapDefaultContainer](/addon/src/js/containers.js#L310): `storageData.groups?.forEach` becomes
      `forEach` without `?.`. All the callers give `groups`: the sync from whole data, `restoreBackup` from the dialog.
      The skip of an absent `defaultGroupProps` stays: in the data of a restore the settings are optional.

    The rule goes into `DESIGN-DATA.md` as a separate section and into `AGENTS.md` as a line, "Principles of the add-on",
    next to "Foreign data".

    Rejected — to fill the local-only settings in the data of the gist with defaults before the migration and to remove them after:
    - the defaults are of the current version, while an entry expects the format of the data: a renamed or a rebuilt setting they will not
      give;
    - a key of the cloud derived by an entry from a default is a value nobody chose. A sync that trusts the cloud
      would hand it out to all the devices, while without the filling such an entry fails loudly, at the developer's;
    - the rule "a default is not laid under the data" (decision 25) would get an exception;
    - the local-only settings would be removed at every sync, and the gist would be uploaded every time.

    The tests:
    - `addon-data.test.js`, without a scenario, the inside of `migrate`: a place not from `DATA_PLACE` throws; a file without
      `version`, a file whose `groups` is not a list, and a file with a group without a list `tabs` get `error`
      `invalidBackupFile`. The guard test passes the place. A restore without groups passes `groups: []`, like the dialog;
    - in the same place, without a scenario: a file and a cloud of a major above the add-on, whose `groups` is not a list, get `error`
      `updateAddonToLatestVersion`, not the error of the shape of their place;
    - in the same place, the scenarios of the spec `addon-data`: "Data without a version" — a storage without the marker, "Data without a version
      and without groups" — without the marker and without a list of groups, "Old data without groups" — with the marker of an old major and
      without a list of groups. In all three the add-on starts;
    - `cloud-sync.test.js`: the scenarios "The cloud lacks the version", "The cloud has no list of groups", "A group
      of the cloud without tabs" and "A newer cloud of another shape" of the spec `cloud-sync`.

35. **The sync marks what the merge changed, and does only what follows from it.**
    Today the flag `changes.local` is set by 17 places, and they record different things: the list of groups has changed, the record of a group,
    the tabs or the sub-groups of one group. By the flag the end of [sync](/addon/src/js/sync/cloud/cloud.js#L129) does everything
    at once: it writes the groups, goes through the tabs of every group that is not archived, rebuilds the menus, and the open pages
    reread the groups on `success.sync`, reading `changes.local` from the result of the sync. A sync that changed one
    group goes through the tabs of all: for every group [ensureSorted](/addon/src/js/tabs.js#L2278) reads every
    tab, for a loaded one [settleTabs](/addon/src/js/groups.js#L950) also requests all the tabs of the browser and
    applies the sub-groups, for an unloaded one it hides the tabs anew.

    The form of `changes` (the developer):

    ```js
    changes = {
        local: {
            settingKeys: new Set,     // the keys of the settings that took the value of the cloud (decision 8)
            groupIds: new Set,        // the ids of the groups in which the merge changed at least something
            groupsToRemove: new Set,  // the groups the cloud removes
            tabsToRemove: new Set,    // the tabs the sync closes
        },
        cloud: false,
    };
    ```

    - **Every collection is a `Set`, and the name says what is inside.** `…Ids` and `…Keys` are ids and keys, the rest are the
      objects themselves. `groupsToRemove` and `tabsToRemove` move into `local`. `groupsToRemove` becomes a `Set`
      of groups instead of a `Map`: the turn of the queue puts them into the storage as they are, `Groups.remove` gets their ids.
    - **A group gets into `groupIds` on any change inside it:** a key of the group, a sub-group, a tab, its address,
      a link between tabs, a new group from the cloud. Every place of the merge that changes a local group
      writes one line `changes.local.groupIds.add(id)` and does not tell trifles apart. Whether the list of tabs has changed is told by
      `syncTabs`, once, when the new list is gathered: a comparison of the numbers of the tabs in the course of the merge took for shifted
      the tabs after a new local one, which the merge puts back into its place later. A removed group is not changed: it
      lies only in `groupsToRemove`.
    - **The order of the groups is not held by `changes`, it is computed by `sync` in the turn of the queue of groups.** Right after
      `AddonData.load()` it takes a string of the ids of the local groups separated by commas, after `syncData` — the same string from
      the groups of the merge. Different strings mean a group was added, removed or moved. Strings, not arrays:
      [syncGroups](/addon/src/js/sync/cloud/cloud.js#L463) replaces the array of groups in the local data, and a snapshot
      as a string does not depend on references.
    - **The groups have changed** when `groupIds` is not empty or the strings differ. This sign `sync` computes in the turn
      of the queue and holds until the end of the sync, next to its result.
    - **`cloud` stays a `bool`:** the cloud has one action, and the path `changes.cloud` reads as "the cloud has
      changes".

    What is done at the end of the sync:

    ```txt
    in the turn of the queue of groups:
      local.settingKeys        --> Settings.save of these keys (decision 8)
      the groups have changed  --> the write of the groups; otherwise the turn answers null
    after the turn:
      groupsToRemove           --> Groups.remove by their ids
      tabsToRemove             --> Tabs.remove
      local.groupIds           --> the pass through the tabs of these groups, each whole; the archived ones are skipped
      the groups have changed  --> the rebuilding of the menus, Groups.sendUpdatedAll()
      cloud                    --> the upload
    ```

    - **The pass takes a group whole, as today:** it creates the missing tabs, puts the sub-groups into the sessions,
      sorts, applies the sub-groups and the links, hides the tabs of an unloaded group. A group in which only
      the name has changed goes through it too: it is the price of a simple rule. The order of the groups does not move the tabs: `ensureSorted`
      sorts the tabs inside a group.
    - The lines that set the flag "just in case" ([cloud.js:257](/addon/src/js/sync/cloud/cloud.js#L257))
      and the check of the order in `syncGroups` ([cloud.js:839](/addon/src/js/sync/cloud/cloud.js#L839)) go away.

    **The pages learn of a change of the groups from their owner** (the developer):
    - after the pass through the tabs the sync calls [Groups.sendUpdatedAll](/addon/src/js/groups.js#L308) when the groups
      have changed. The pages already listen to `updated.all`:
      [tab-groups.mixin.js:190](/addon/src/js/mixins/tab-groups.mixin.js#L190),
      [Options.vue:228](/addon/src/options/Options.vue#L228);
    - the handlers of `success.sync` that read `changes.local`
      ([tab-groups.mixin.js:195](/addon/src/js/mixins/tab-groups.mixin.js#L195),
      [Options.vue:240](/addon/src/options/Options.vue#L240)) go away, with them the hook `onGroupsSyncEnd`, which nobody
      defines, and the import of `cloud.js` in `tab-groups.mixin.js`;
    - `changes` does not leave `cloud.js`: `sync` gives the result without it, as without `localData` and `cloudData`.
      Today `success.sync` and `finish.sync` carry `groupsToRemove` to every page — the groups whole with their tabs.

    The price:
    - memory — two strings of ids;
    - speed — the sync goes through the tabs of the changed groups only; a sync that changed only settings or only
      the order of the groups does not go through the tabs;
    - code — 17 places of the merge, the end of `sync`, two handlers of the pages.

    Rejected:
    - **The record of a group apart from its tabs** (`groups: false` and `groupTabs: Set`). The division has traps.
      The branch of a change of the archive marks the tabs of an unarchived group as `new`, and the flag for it is set by `assignGroupKeys`
      by the key `isArchive`: with the division the group would go into "the record", the pass would skip it, and the tabs would not
      be created. The same with a new group from the cloud and with the options of a group by which its tabs are hidden. And the name
      `groupTabs` does not say whether there are tabs or groups in it.
    - **The removed groups in `groupIds`:** a removed group is not changed, and a reader of `changes.local.groupIds` expects
      the groups that stayed.
    - **A flag of the order in `changes` with a comparison of the common groups only:** it would hold nuances of the menus in the module of the cloud, while
      the order is a fact about the whole list, and `sync` sees both lists itself.
    - **A comparison of the arrays of groups through `isEqual`:** the array of groups is replaced inside the merge, and "before" and "after"
      could turn out to be one array.
    - **A comparison of the groups before and after the merge instead of the marks:** [withOffsets](/addon/src/js/tabs.js#L862)
      rebuilds the objects of the tabs, the comparison is noisy, and a copy of all the tabs before the merge is needed.

    The tests are `cloud-sync.test.js`, the requirements "The open pages learn of the groups a sync changed" and "A sync goes
    through the tabs of the changed groups only" of the spec `cloud-sync`. A test catches the event by a handler of
    `Groups.on('updated.all')` on the options page. Through the tabs of which groups the sync went a test sees by
    `profile.calls('tabs.get')`: the pass reads every tab of a group ([list](/addon/src/js/tabs.js#L1172) inside
    `ensureSorted`).

36. **The migration entries run in order, each gets the data of the previous one; to a backup file they add no keys.**
    What a migration is (the developer):
    - there is the data and the place where it lies;
    - the entries run in order, the function of each gets what the previous one left;
    - after the function of an entry its keys `remove` are removed from the data, and the next entry gets the data already without
      them;
    - only the function of an entry adds and changes keys: every version has nuances of its own here. `remove` is a list for
      convenience, there is no logic in it;
    - a published entry never changes.

    From the last one follows: everything an entry relies on outside must be unchangeable too. Therefore the loop
    around the entries does two things, calls the function and removes its `remove`, and decides nothing about the keys.

    ```js
    // migration.js
    export default async function migrate(data, place, migrations = mainMigrations) {
        // … the place, data newer than the add-on, the shape of foreign data (decision 34)
        const originalKeys = Object.keys(data); // the snapshot before the first entry

        for (const migration of migrations) {
            if (/* the major of the data is below the major of the entry */) {
                // without this: the function of an entry does not reach its own description
                await migration.migration?.call(null, data, place);

                migration.remove?.forEach(key => delete data[key]);
                // …
            }
        }
        // … the version marker
        result.keysToRemove = originalKeys.filter(key => !Object.hasOwn(data, key)); // the snapshot after: what is gone
    }
    ```

    **The keys `remove` are removed after every entry.** Today they are removed after all the entries, and only those
    that were in the data before the migration ([migration.js:99](/addon/src/js/migration.js#L99)). There is no reason: one list
    serves two things, to remove the keys from the data and to take them out of the storage, and the first was tied to the second, which
    must wait for the write of the data. What comes of it:
    - an entry gets the data with keys the previous one has already sent to removal;
    - a key an entry created itself and named in `remove` right there stays: a storage of 4.x with `enableDarkTheme`
      and without `theme` gets `theme`, and it lies in the storage forever (the probe
      `sandbox/settings-module/migration-review-probe.test.js`);
    - at a jump over several majors any key one entry added and a later one
      removed stays in the same way;
    - a name removed by one entry and introduced anew by a later one is erased at the end, and the start stops
      at the check of completeness.

    **What to take out of the storage is told by two snapshots of the keys.** `migrate` answers with the keys that were in the data before
    the first entry and are not there after the last one, in the field `keysToRemove`, as now. The start takes them out of
    the storage after the write of the data ([migration.js:170](/addon/src/js/migration.js#L170)), the order is the former one:
    a failure before the write leaves the old keys to a repeated run. The list is built from what happened to
    the data, not from what is written in `remove`: it covers both ways to remove a key, by the list and by the
    function itself. There are two snapshots for the whole loop, not a pair per entry: a snapshot of every pass would put into the list a key
    one entry removed and a later one introduced anew, and the start would erase it from the storage after the write.
    `migrate` answers with this field for any place, only the start reads it: the gist is rewritten whole, and
    from a file only the keys of the settings are taken.

    **The function of an entry is called without `this`.** The entry "6" appended a key to its own list:
    `this.remove.push('tabsToRestore')` ([migrations-main.js:589](/addon/src/js/migrations-main.js#L589)).
    `tabsToRestore` are the tabs of closed windows the add-on is yet to bring back. The entry converts them into the format 6 and
    leaves those whose group exists; if none is left, it removes the key from the data. A write of the data into the storage
    does not remove a key that is not in the data, and the start learned what to take out only from `remove`: therefore
    the function appended the key there. It is a hidden mutation (the developer): the list of an entry lives while the background lives, and
    a second pass over the storage in the same background, now with tabs that can be brought back, would remove them. With
    the snapshots the line is not needed: the function removed the key from the data, and it got into the list by itself. And the call
    `migration.migration.call(null, data, place)` does not let such a thing appear again: a use of `this` in the function
    of an entry throws.

    **To the data of a backup file an entry adds no keys.** The rule (the developer): a restore writes only what
    the file held; a setting that was not in the file stays locally as it was. A setting
    the file held under an older name (`theme` for `colorScheme`) counts as held. With the clearing a setting
    that was not in the file gets the value of a new install. So for any major, not only 5 → 6.
    To the cloud an entry adds no keys either: this is decision 38.

    An addition is the business of the function of an entry, and it knows the place. What an entry does with a key:

    | The key in the data | The storage | The cloud | A backup file of an old version |
    | - | - | - | - |
    | a setting under its own name | the value does not change | the value does not change | the value does not change |
    | a setting under an older name (`theme`) | is converted into the new name | is converted into the new name | is converted into the new name |
    | there is no setting under any name | is added with the value of 6.0 | is not added: the sync takes it from the storage (decision 38) | is not added |
    | an obsolete setting | is removed from the data after the function, from the storage after the write of the data | is removed from the data after the function | is removed from the data after the function |
    | a key of a group under its own name | the value does not change | the value does not change | the value does not change |
    | a key of a group under an older name | is converted into the new name | is converted into the new name | is converted into the new name |
    | there is no key of a group under any name (`uploadToCloud`) | is added with the value of 6.0 | is not added: the sync takes it from the same local group, and without one — as a new local group has it (decision 38) | is not added: at a restore the group takes it from the local default group |
    | an obsolete key of a group | is removed from the group | is removed from the group | is removed from the group |

    A file the add-on writes itself is whole: it has every setting, the local-only ones too (decision 23). This is
    about a file of an old version the add-on reads: it is whole for its version, and an entry does not add to it
    what its version did not know.

    What changes in the entry "6" while it is not published. For the storage every edit does nothing:
    the key is there or is added, as before. The cloud since decision 38 gets from an entry the same as a file.
    - Both fillings, of the data with the list of the values of 6.0 and of every group with the list `exampleGroup`, do not work
      for a file.
    - The lines that set a key of a group when it does not exist (`iconViewType`, `catchTabContainers`,
      `excludeContainersForReOpen`, `newTabContainer`, `ifDifferentContainerReOpen`, `iconColor`) work for a file
      only when the group holds this key.
    - The id of a group does not depend on the place of the data: it is computed from the title, the icon and the color of the group, and for a group of a file
      that has no `iconUrl` or `iconViewType` the values the storage and the cloud would have got by this
      moment go into the computation. Without this one and the same group of an old version would get in a file another id than in
      the storage, and the hotkeys of the file that refer to it would point past it.
    - The keys of a group that were common settings before 5.1 (`discardTabsAfterHide`, `discardExcludeAudioTabs`,
      `prependTitleToWindow`) are derived for a file only when the file holds the common setting: it is the same key
      under an older name.
    - The two loops over `hotkeys` go over the list when it exists.
    - The blocks of the default group work when `defaultGroupProps` exists. Files of 4.3–5.0.2 do not hold it: the default
      group lies in them as six old keys (`defaultGroupIconViewType`, `defaultGroupIconColor`,
      `discardTabsAfterHide`, `discardAfterHideExcludeAudioTabs`, `prependGroupTitleToWindowTitle`,
      `autoBackupGroupsToBookmarks`). When the data has at least one of them, the entry creates
      `defaultGroupProps` and gathers it from them, as before.
    - There are no lines with `this.remove.push`.
    - `exportGroupToMainBookmarkFolder` goes into `remove`. The key was among the defaults of the versions 3.3.8–5.0.2, since 5.1 nobody
      reads it, and not a single version removed it from the storage. It was found by a comparison of the defaults of all 108
      released versions with the keys of the format 6 and the list `remove`: there are no other such keys
      (`sandbox/settings-module/old-default-keys.mjs`).

    An entry of the next major gets from the entry "6" the data of a file without the keys new in 6, and must live with it:
    it converts what there is and does not count on a key the file might not have held. It is insured by the tests and
    not by the memory of the author (below).

    **The third argument of `migrate` is the list of the entries.** By default the real one. There is one real entry, and the rules
    "the next one gets the data without the keys of the previous one", "added by one, removed by another" and "removed by one, introduced
    anew by another" cannot be seen on it: the tests check them on training entries.

    **The twin.** [migrateSyncData](/addon/src/js/migration.js#L191), the entries of the Firefox Sync area, is built the same way
    as `migrate` (the developer: they must be as alike as possible):
    - the function of an entry without `this`, `remove` after every entry, the list for the area — by two snapshots;
    - the second argument is the list of the entries, by default the real one: the tests give their own;
    - the version marker is put on the result of the migration by itself, like `migrate`, and not by
      [SyncStorage.get](/addon/src/js/sync/sync-storage.js#L14), which calls it.

    There is one difference, and it has a reason. `migrate` chooses the entries by the version of the data, so "migrated" there
    means "an entry was run". The entries of the area are not chosen by the version: the browser gathers the area key by key from
    devices on different versions of the add-on, and a key of an old kind may come back with any marker
    (`DESIGN-DATA.md` §7). They all run, at every read of the area, and "migrated" here means "the entries
    changed the data": this is seen by a comparison of the data before and after. Otherwise every read of the area would write it
    back. The list of the entries is empty there, the behavior of the add-on does not change.

    The tests:
    - `addon-data.test.js`, the requirement "A migration gives a backup file no key it did not hold" of the spec
      `addon-data`: a file of 5.3.1 restored without the clearing and with the clearing, a group of a file without `uploadToCloud`, files
      of 5.0.2 and 4.7 with older names;
    - in the same place, the scenario "A key the migration made and retired" of the requirement "Data of an older format is migrated at
      the start and saved in one write": a storage of 4.7 with `enableDarkTheme`;
    - in the same place, the scenarios by the samples of old data: the storages of 5.3.1, 5.0.2 and 4.7 after the start hold exactly the keys
      of the data of a new install;
    - in the same place, without a scenario, the inside of `migrate` on training entries: the next entry gets the data without
      the keys of the previous one; a key added by one entry and removed by a later one does not get into the data; a key
      removed by one and introduced anew by a later one stays and does not get into the list for removal; a key
      the function removed itself gets into the list; the function of an entry is called without `this`;
    - in the same place, without a scenario, on the real entry: a file with only `version` and `groups` after the migration holds only
      them, a group with only `id`, `title` and `tabs` — only them; `tabsToRestore` with a tab of a group that exists
      stays in the data in the format 6, with tabs of groups that do not exist only — leaves the data and gets into
      the list for removal;
    - in the same place, without a scenario, the inside of `migrateSyncData` on training entries: the same five rules of the loop; the entries
      run on any version of the area; entries that changed nothing give no migration, and the version of the area
      stays; entries that changed the area give a migration with the marker of the version of the add-on; on an empty area and on
      an area newer than the add-on the entries do not run;
    - the samples of old data are a new prop [old-data-prop.js](/addon/test/old-data-prop.js) (decision 22):
      the data of the versions 5.3.1, 5.0.2 and 4.7 as the storage kept it and a backup wrote it into a file, by the defaults of these
      versions from the tags.

    That the storage and the cloud get from the entry "6" the same as before the edit is checked by a comparison: a copy of the sources
    before the edit and the sources after it were run over a set of old data, the results are equal
    (`sandbox/settings-module/migration-before-after-probe.test.js`). After decision 38 this comparison holds
    for the storage: to the cloud an entry adds no keys any more.

    Rejected:
    - **A list of the new keys as data in the description of an entry (`add`), which the loop itself adds**, to the storage and the cloud
      yes, to a file no. The addition would go from the function into the loop, and the loop is what published entries then work
      under: its logic could not be touched. The nuances of an addition are every version's own
      (the developer).
    - **To add everything to a file, as before, and to take the extra away after the migration.** A list "which key was got from
      which" would be needed, and an invented value would go through an entry of the next major as a real one.
    - **A snapshot of the keys for every pass** (above).

37. **A restore without the clearing leaves in the default group the keys the version of the backup did not know.**
    The default group, `defaultGroupProps`, is an object setting: it holds only the keys of a group
    the user changed for new groups, `{}` means "nothing was changed". A restore without the clearing writes it
    whole ([background.js:1265](/addon/src/background.js#L1265)), and a key the version of the backup did not know
    is lost. The rule of decision 36 is fulfilled for whole settings, and inside this one it is not.

    ```txt
    locally:              {uploadToCloud: false, iconColor: 'red'}
    in a file of 5.3.1:   {iconColor: 'blue'}          // there was no uploadToCloud in 5

    now:                  {iconColor: 'blue'}                          // new groups go into the cloud again
    must be:              {uploadToCloud: false, iconColor: 'blue'}
    ```

    The object holds only what was changed, so "there is no key" means both "in the backup it was at its default" and "the version
    of the backup did not know it". The first must be restored, the second left:

    ```txt
    locally:              {uploadToCloud: false, iconColor: 'red'}
    in a file of 5.3.1:   {}                            // the default group was not changed in 5

    must be:              {uploadToCloud: false}        // the color is reset, as in the backup; uploadToCloud stayed
    ```

    They are told apart by the backup itself. The groups in it are whole for their version: each holds all the keys of a group its
    version knew, and the keys new in later versions a migration entry does not add to a file (decision 36).
    So a key that a group of the backup does not have the version of the backup did not know.

    One group is looked at, the first (the developer). All the groups of one data hold the same keys: the migration
    on that device was bound to give the key to each. A check of all the groups would say that this data is not trusted,
    while after the entry into the add-on it is trusted (decision 34).

    The question "which keys of the default group the groups do not have" is knowledge of the groups, and it is one for the restore and
    for the sync (decision 38). It is answered by a function in [groups.js](/addon/src/js/groups.js). Whose these groups are and
    whose the default group is it does not know; one is laid over the other by the caller, and by the names of its data it is seen
    what goes over what:

    ```js
    // groups.js — the properties of the default group whose keys the groups do not have
    export function getMissingDefaultGroupProps(groups, defaultGroupProps) {
        // the groups of one data hold the same keys: the first is enough
        const group = groups[0] ?? {};
        const missingProps = {};

        for (const [key, value] of Object.entries(defaultGroupProps)) {
            if (!Object.hasOwn(group, key)) {
                missingProps[key] = structuredClone(value);
            }
        }

        return missingProps;
    }

    // background.js, restoreBackup, before the groups of the backup are completed to whole ones
    if (!clearAddonDataBeforeRestore && Object.hasOwn(result, 'defaultGroupProps')) {
        result.defaultGroupProps = {
            ...Groups.getMissingDefaultGroupProps(data.groups, Settings.get('defaultGroupProps')),
            ...result.defaultGroupProps,
        };
    }
    ```

    - **The groups of the backup here are those the user ticked in the dialog**: `restoreBackup` gets them
      ([getData](/addon/src/options/manage-addon-backup.vue#L116)). All the groups of one backup are of one version,
      the first is enough.
    - **Not a single group is ticked** — there is nothing to learn from, and not a single local key is thrown out: the default group
      of the backup is laid over the local one. The unknown is not overwritten, and a key that was at its default in the backup
      and is changed locally stays changed. There is no separate branch for this, it comes out of
      the same code.
    - **With the clearing** nothing changes: there the data of a new install is written with the settings of the backup over it
      (decision 30).
    - **For versions 7 and further** nothing has to be added: the groups of a backup of 6 will not have a key new in 7.

    The worst outcome of the way is to restore too little, not to overwrite. So it will be also with a key of a group that some day
    becomes optional, not in every group.

    Rejected:
    - **A list of the keys from the migration of the file.** The entry "6" is one for all the versions before 6 and does not know of which version the file is: a
      file of 4.7 has more unknown keys of a group than one of 5.3.1. And a list next to the function of every future entry
      would rest on the memory of its author and would be logic outside the function (decision 36).
    - **To look at all the groups: "none has the key"** (the developer). So it was in the first variant. All the groups
      of one data hold the same keys, and a pass over all confuses: it reads as distrust of data
      that has already entered the add-on.
    - **A function that itself lays the default group of the data that came over.** The third argument would carry no
      logic, and the function would have to know the roles, whose goes over whose. The laying over is one line at the caller.
    - **Simply to lay the group of the backup over the local one.** Then a key that was at its default in the backup
      would never be restored.

    The tests are `addon-data.test.js`, the requirement "A restore keeps the parts of the default group the backup did not
    know" of the spec `addon-data`.

38. **What a gist of an older format did not hold the sync takes from the local data.**
    A migration entry does two different things:
    - it converts what the data holds (`theme` → `colorScheme`). This depends only on the data and is the same for
      any place;
    - it gives a value to a key that is not in the data. This depends on whose the data is. The value of the entry suits the
      storage: there are no other values locally. About foreign data an entry does not know the main thing — what lies
      locally.

    For a backup file the second thing is already taken away from an entry (decision 36). The cloud stayed on the old scheme: an entry
    added keys to the gist with its own values.

    ```txt
    version 7 added the setting option3, the entry "7" gives it 3. Locally option3: 4. The gist is of the format 6.

    was:      migrate(the gist, CLOUD)  →  the data of the gist has option3: 3
              the merge, the cloud is trusted: 4 against 3  →  3 in the storage, 3 in the gist, the other devices will take it

    becomes:  migrate(the gist, CLOUD)  →  there is no key option3 in the data of the gist
              the sync takes the local value  →  the data of the gist has option3: 4
              the merge: 4 against 4  →  the storage is not touched, the gist goes out in the format 7 with option3: 4
    ```

    **There is one rule for all foreign data** (the developer): data of an older format changes locally only what
    it held. What its format did not know stays as it was locally. The one who applies the data answers for this:
    they have both the local data and rules of their own in their hands.

    | Step | The storage, the start | A file, a restore | The gist, a sync |
    | - | - | - | - |
    | the migration entries | the conversion, its own keys, the live add-on | the conversion only | the conversion only |
    | a key the data did not hold | the value of the entry | `restoreBackup`: is not written, and with the clearing the value of a new install stays | the merge of its subject in `cloud.js`: the local value |
    | is the data whole after this | yes, the start checks it | no, and it need not be: a file is laid over whole data | yes: what a gist of any format must hold the sync checks before the merge, the rest is given by the merge |

    **A file needs no filling in.** A file is migrated when the dialog opens, and is written later, and the clearing is chosen by
    the user between these steps. A local value put into the data of the file beforehand
    a restore with the clearing would write instead of the value of a new install. The absence of a key in the data of a file is
    the answer: without the clearing the key is not written, with the clearing the data of a new install lies under the file (decision 30).

    **The gist is answered by the local data, whatever is trusted and before the comparison.** Trust settles a dispute of two values, and
    the gist has no value.

    **The sync has one function per subject** (the developer): the settings, the default group, the groups, the containers.
    What a gist of an older format did not hold each takes from the local data itself, before its comparison. There are no small functions for
    one call: a step of a function with variables of its own is a bare block `{ … }` with a label above it. `syncData` reads
    from top to bottom: the preparation of the data of the gist and four functions in a row.

    ```js
    // cloud.js, syncData — after progressFunc?.(0)
    const stubByIndex = extractGroupStubs(cloudData.groups);
    const resultMigrate = await Migration(cloudData, Constants.DATA_PLACE.CLOUD);

    progressFunc?.(10);

    if (resultMigrate.error) {
        const isDataNewer = resultMigrate.error === 'updateAddonToLatestVersion'; // an expected refusal, warn; a damaged gist — error

        throw log.error('migrate data', new CloudError(resultMigrate.error, {expected: isDataNewer}));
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

    const changes = {/* … */, cloud: resultMigrate.migrated}; // decision 31

    await mapContainers(localData, cloudData);
    await syncOptions(localData, cloudData, sourceOfTruth, changes);
    syncDefaultGroup(localData, cloudData, sourceOfTruth, changes, resultMigrate.migrated);
    await syncGroups(localData, cloudData, sourceOfTruth, syncContext, changes);
    await syncContainers(localData, cloudData);

    // syncOptions — at the beginning of the loop over the settings of the cloud (decision 8)
    // only a gist of an older format lacks a setting: its format did not know it, the local data answers
    if (!Object.hasOwn(cloudData, key)) {
        cloudData[key] = structuredClone(localData[key]);
        changes.cloud = true;
        continue;
    }
    // … the comparison of the values

    // new, next to syncOptions: everything about the default group
    function syncDefaultGroup(localData, cloudData, sourceOfTruth, changes, isCloudMigrated) {
        // a gist of an older format: the keys its format did not know stay local (decision 37)
        if (isCloudMigrated) {
            const cloudGroups = cloudData.groups.filter(group => !isStub(group));

            cloudData.defaultGroupProps = {
                ...Groups.getMissingDefaultGroupProps(cloudGroups, localData.defaultGroupProps),
                ...cloudData.defaultGroupProps,
            };
            changes.cloud = true;
        }

        assignGroupKeys(localData.defaultGroupProps, cloudData.defaultGroupProps, sourceOfTruth, changes);
    }

    // syncGroups — the first block of the function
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
                    cloudGroup[key] = structuredClone(localGroup[key]);
                    changes.cloud = true;
                }
            }
        }
    }
    ```

    - **The settings** are taken in the same loop that compares them (decision 8): over the settings of the cloud without the default
      group. The local-only settings do not get into the gist this way. A default is not put in: the storage is whole,
      the start has checked it (decision 28).
    - **The default group itself is not taken among the settings.** A gist of any format holds the key `defaultGroupProps`,
      and `mapContainers` reads it of any gist: without it it fails. Therefore the key is checked before
      `mapContainers` and stands among the mandatory ones of a migrated gist. The local default group must not be taken before
      `mapContainers`: its value holds ids of containers, and a local copy would bring the conversion
      of the containers of the gist down. A gist without this key is damaged in any format, and the sync stops on it
      (decision 31).
    - **A key of a group** is taken from the local group with the same id. To a group that does not exist locally it is given
      as to a new local group, with the local default group (the developer): a group from
      a file gets it in the same way (decision 36). This value will go into the gist, and the device where the group was created will,
      when the cloud is trusted, take it for itself.
    - **`syncDefaultGroup` stands before `syncGroups`.** The default group looks at the groups of the gist while they have not
      got the missing keys yet: it is by them that one sees what the format of the gist did not know (decision 37).
    - **The flag "the gist is migrated" is given to `syncDefaultGroup` alone.** A setting and a key of a group are told by the
      absence of the key itself. For the default group the absence of a key means "was not changed" (decision 37): without the flag
      a gist of the format of the add-on without groups would leave locally a key another device has reset.
    - **The whole merge goes after `mapContainers`.** A key of a group may hold the id of a container, and before the conversion
      to common names they differ between the gist and the storage ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1148)).
      The block in `syncGroups` stands first in it: the code below reads keys of the groups of the gist — `uploadToCloud`,
      `subGroups`, `isArchive`.
    - **The stubs come back before the merge**, right after the check of completeness: `syncGroups` works with them itself.
      `syncDefaultGroup` and the block in `syncGroups` skip them through `isStub`: only groups with tabs get the missing keys,
      and the record `{id, uploadToCloud: false}` will not turn out to be the first group of the gist.
    - **A gist of the format of the add-on must be whole itself** (decision 31): without a setting it does not get to the merge.
      The records of its groups the check of completeness does not look at. If a key was erased from such a record by hand, the block in
      `syncGroups` will give it from the local data. There is no separate branch for this: it comes out of a key
      of a group being told by its absence itself.
    - **The one who puts a local value into the data of the gist marks `changes.cloud`**, next to the write: the branch
      in the loop of `syncOptions`, the block in `syncDefaultGroup` and the block in `syncGroups`. For a migrated gist the flag is raised
      from the very beginning (decision 31), and the mark does not affect its upload. It is needed by a gist of the format of the add-on from
      the record of a group of which a key was erased by hand: the record gets the local key, and the same sync
      uploads the gist. Without the mark the key came back into the gist by the next sync, and only because the comparison of the records
      by text saw another order of keys; the last key of a record never came back (a finding of
      `proposal.md`). The rule stands at the place of the write and knows no exceptions: the upload does not depend on a condition
      checked at the other end of the module.
    - **The copies in the sync are made by `structuredClone`** (the developer): a local value for the data of the gist, the first
      gist, a new local group from a record of the gist, the merged sub-groups, a record of the gist from a local group and all
      the data of the gist at the end of `syncData`. The values come from the storage, from a parsed gist and from
      `Groups.create`: they do not need a round trip through text by `json.js`, the result is the same (a finding of `proposal.md`).
      A record of the gist from a local group is copied whole, with the tabs (the developer), though the tabs of the record
      are gathered anew by the next lines. `JSON` from `json.js` stays in the module for the comparisons by text.
    - **A migrated gist is uploaded by the same sync** (decision 31), already with the local values. The next
      sync sees a gist of the format of the add-on, and it has nothing to take from the local data.

    **The boundary of the rule.** "The data did not hold" applies to what is merged and restored by a key of its own:
    a setting, a key of a group, a key of the default group. Inside a value — an item of the list `hotkeys`, a tab —
    a new field is given by an entry, for any place: the merge has nothing to match the items of the lists of foreign and local data
    by. When the cloud is trusted such a list from a gist of an older format replaces the local one whole, with the field by
    the value of the entry.

    **The first gist is gathered from the keys of the cloud**, not from a copy of all the local data:

    ```js
    // cloud.js, sync
    if (!cloudData) {
        cloudData = Object.fromEntries([...Constants.CLOUD_DATA_KEYS, 'containers'].map(key => [key, structuredClone(localData[key])]));
        cloudData.groups = cloudData.groups.filter(group => group.uploadToCloud);
    }
    ```

    So the local-only settings do not get into the gist from the first step, and they need not be removed from there (decision 31).

    What leaves `syncData`: the block that took `LOCAL_ONLY_OPTION_KEYS` out of the data of the gist, and its half in
    `changes.cloud`.

    The price:
    - speed — one pass over the groups of the gist at every sync: over the keys of the record of a group, without the tabs. For a gist
      of the format of the add-on it finds nothing. `Groups.create` is called only for a group of the gist that does not exist
      locally;
    - code — the function `syncDefaultGroup`, the block in `syncGroups` and the branch in the loop of `syncOptions` in `cloud.js`, one
      function in `groups.js`; the flag `addsKeys` leaves the entry "6";
    - a gist of an older format from which a setting was erased by hand gets its local value instead of
      stopping the sync;
    - the values of the new keys are put into the gist by the device that synced first after an update; the others,
      when they trust the cloud, take them. It is so in any way: a new key has no common value yet.

    Rejected:
    - **`migrate(data, place, storageData)` and a list of the added keys in the answer, `addedKeys`.** The core of the idea
      is right and is taken: the local value, after all the entries. The place is wrong:
      - for a file the filling in would have to be undone by the list: with the clearing — always, without the clearing the value has time
        to become outdated between the dialog and the write. The dialog would show "General" for a file that had no settings
        ([manage-addon-backup.vue:45](/addon/src/options/manage-addon-backup.vue#L45));
      - a flat list does not describe the keys of the groups and of the default group;
      - `migrate` would have to know the traits of the cloud: the local-only settings and the names of the containers before
        `mapContainers`;
      - the result of `migrate` would depend on the local data at the moment of the call, and the guards on the samples of old
        data would stop being a check of a function of the data.
    - **To take the local value in the comparison itself: in the branches of trust of `assignGroupKeys` and where the merge creates
      a group from the cloud.** The checks would spread over the branches of the merge. What is missing is taken at the beginning of the function of its
      subject, before the comparison, and a gist of the format of the add-on without a setting is stopped by the check of completeness
      (decision 31).
    - **Separate functions of preparation before the merge, each for one call from `syncData`:** the check of completeness,
      the settings, the keys of the groups. Task 17.4 did so. To read `syncData` one had to jump around the
      module, and the default group was not seen as a subject: its merge stood as the last line of
      `syncOptions`, and its local keys — inside the function of the keys of the groups (the developer, a finding of
      `proposal.md`).
    - **An entry names the keys it introduced by a list `adds`.** A second source of truth next to the function
      (decision 36). The absence of a key in the data after the entries says the same.
    - **To take the outcome of the example for lawful behavior of trust in the cloud** (the developer): the user did not choose
      the value of the entry.

    The tests:
    - `cloud-sync.test.js`, the requirement "What an older cloud did not hold comes from the local data" of the spec
      `cloud-sync` and the changed scenario "A cloud with a local-only setting". A test makes a gist of an older format
      from the one uploaded by the first sync: it sets `version` `5.3` and removes or renames keys;
    - `migration.test.js` — the states of the migration in the three places on training entries (decision 22);
    - `addon-data.test.js`: the guard of foreign data gets the cloud; the scenario "A group of old data".

39. **The manifest of the add-on under test is changed by the launch of a profile.**
    `launch(t, {manifest})` in [browser-stub.js](/browser-stub/browser-stub.js): the keys of `manifest.json` that
    differ from the file of the add-on under test. `launch` already has `browser` and `browserSettings` set in this way: only what
    differs.

    The manifest enters the stub in one place. [createAddon](/browser-stub/browser-stub.js#L1391) reads the file
    once, and everything else is derived from what was read: the id of the add-on, the locales, the version for `runtime.onInstalled`, and
    through [parseManifest](/browser-stub/browser-stub.js#L1339) and the check by the schema of Firefox — `runtime.getManifest()`,
    the names in `browser.*`, the host permissions, the button, the sidebar, the commands. The keys of a test are laid over the file that was read
    there as well, before all this:
    - a key of the top level replaces the key of the file whole. There is no deep merge: for the list `permissions` it is
      ambiguous, and what the add-on will get must be seen from the call;
    - a key with the value `null` leaves the manifest. The schema of Firefox reads `null` of an optional key as
      its absence anyway; the stub removes the key itself, so that its own reads of the file do not know two kinds of "there is no
      key";
    - a manifest the schema refuses throws at `launch` with the text of the browser, like an unfit file;
    - a value of the option that is not an object throws, like an unfit value of any option of `launch`;
    - the stub takes its own copy of what was passed. The file on the disk does not change, a profile without the option reads the file.

    One reader went past the manifest that was read: `fetch('/manifest.json')` of a page reads the file from the disk
    ([createFetch](/browser-stub/browser-stub.js#L751)). For a profile with a changed manifest it gives the changed one:
    otherwise the add-on would see two different manifests. It gives it as bytes of JSON, as a file comes from the disk: a string would come with
    a `Content-Type` of its own, and the answer would differ from the answer for an unchanged manifest. A profile without the option gets the bytes
    of the file, as before.

    The second way to the file, an import as a JSON module (`import manifest from '/manifest.json' with {type: 'json'}`), the stub
    does not model at all, for any file: the loader gives every file as a script. Before this decision such an import
    failed with a `SyntaxError` of parsing JSON as a script. Now an import with attributes throws `NotModeledError` with the address
    and the type, and it is named in the list of what is not modeled in the README. To model JSON modules is a separate decision: it needs
    a fact of the browser about how a page of an add-on gets a `.json` file as a module.

    The option stands at `launch`, not in the query of the stub: the query holds what is needed at the load of the module and is one per
    process, while the manifest is read at every `launch`, and the tests of one file take different ones.

    What this removes. An add-on with another manifest was a separate folder in `browser-stub/fixtures/` and a separate
    test file: there is one stub per process. The folders `host-addon` and `all-urls-addon` held only a manifest and
    an empty `background.js`. Their tests move into [browser-stub.test.js](/browser-stub/browser-stub.test.js) and
    set the permissions by the option, the folders and the test files are deleted.

    Two folders of the check of the locales go away in the same way. Their manifests differed from the neighboring ones by one key `default_locale`,
    and the test started the stub in a separate Node process and read its `stderr`. Now it is a `launch` in the process of the test,
    with the same text of the refusal:
    - the folder `no-default-locale-addon`, locales without `default_locale`: `manifest: {default_locale: null}` over
      `sample-addon`, in `browser-stub.test.js`;
    - the folder `no-locales-folder-addon`, `default_locale` without its folder: `manifest: {default_locale: 'en'}` over
      `bare-addon`, which has no `_locales`, in [bare-addon.test.js](/browser-stub/bare-addon.test.js).

    A folder stays where an add-on differs by its files: `plain-addon` with locales of its own, `bare-addon` without
    `_locales`, `empty-locales-addon` with a file instead of a locale folder in `_locales`.

    The stub is a universal module (`AGENTS.md`): the option knows nothing about STG and accepts any key of a manifest.

    Rejected:
    - a function `manifest => manifest`. It would be the only function among the options of `launch`, the others are data;
    - a deep merge (above);
    - a change of the manifest in the middle of the life of a profile, as at an update of an add-on. The stub takes the code of the modules from the same
      folder, only the manifest would change. A test sets an update by the launch: a storage of the former version and `installed`.

    The tests in `browser-stub.test.js`:
    - five scenarios of the requirement "A launch changes keys of the manifest" of the spec `test-browser`;
    - without a scenario: the stub does not hold the object of the test, and this is seen by the file `fetch` gives after an edit
      of the object; a key is replaced whole; a key passed as `null` is not in the given file; the next profile reads
      the file from the disk, and both answers of `fetch` come with the same headers;
    - without a scenario: a temporary add-on names the changed version in `previousVersion`, at the start and after
      a reload;
    - without a scenario: an import with attributes throws `NotModeledError`. The module for it is
      [imports-json.js](/browser-stub/fixtures/sample-addon/js/imports-json.js).

    The moved tests of the host permissions remove `content_scripts` from the manifest too: in `sample-addon` they stand on
    `<all_urls>`, and the deleted folders did not have them. The stub derives the access to a tab only from `permissions`, but
    whether Firefox counts the addresses of content scripts as host access is not measured: the scene stays the same as it was.

    This decision does not touch the tests of the add-on. The real entry "6" in one chain with the entries of the next majors
    (decision 22) is a separate task: with the manifest `8.0` the code of the add-on stays of the format 6, and the training entries "7" and
    "8" must leave the data with the keys of the format 6.

## New capabilities

What appears for the code of the add-on: what can be subscribed to, what will come to a handler and how similar
events differ. Why it is done so is in the decisions above.

### The events of the storage: `Storage.on`

`Storage.on(actions, func, {skipEqual})` in [storage.js](/addon/src/js/storage.js) tells about any key of
`storage.local`: `groups`, `version`, the keys of the settings.

| Event | Message | When it is raised |
| - | - | - |
| `added.<key>` | `{key, newValue}` | the first write of a key, it was not in the storage |
| `changed.<key>` | `{key, oldValue, newValue}` | a write over a former value. A scalar: only if the value has changed. An object and an array: on every write, even with the same content |
| `removed.<key>` | `{key, oldValue}` | the key is removed |
| `changed` | `{changes}` | once per write, after the events of its keys; `changes` has the keys for which an event of any of the three kinds was raised |
| `changed:keys` | `{keys}` | the same, but only the names of the keys |

With `{skipEqual: true}` an event is raised only if the value has changed: an object is compared by its
content, the first write and a removal of a key are always a change, the batch events carry only the changed
keys. The full table is in the spec `storage`, the scenario "Every event without skipEqual and with it".

### The events of the settings: `Settings.on`

`Settings.on(actions, func)` in [settings.js](/addon/src/js/settings.js) tells only about the keys of the settings.
If the value of a setting has not changed, no event is raised. It has no preferences of a subscription.

| Event | Message | When it is raised |
| - | - | - |
| `changed.<key>` | `{key, oldValue, newValue}` | the value of a setting has changed; an object and an array are compared by their content |
| `changed` | `{changes}` | once per write in which at least one setting has changed |
| `changed:keys` | `{keys}` | the same, but only the names of the keys |

The settings have no `added.<key>` and `removed.<key>`: the key of a setting appears together with the data of the add-on and is not
removed while the add-on works (decision 2). The first write of a key comes as `changed.<key>` without an old
value (decision 27). A subscription to a name not from these three throws (decision 10). The full table of what is raised on
which write is in the spec `settings`, the scenario "Every event of a setting".

### `Storage.on` or `Settings.on`

Both stand on one event of the browser. `Storage.on` says what was written into the storage, `Settings.on` — that
the value of a setting has changed.

| | `Storage.on` | `Settings.on` |
| - | - | - |
| Whose keys | any keys of the storage | only the settings |
| The first write of a key | `added.<key>` is raised, without `oldValue` | `changed.<key>` is raised, there is no `oldValue` |
| An object is written with the same content | `changed.<key>` is raised; with `skipEqual` it is not raised | the value has not changed, no event is raised |
| A key is removed | `removed.<key>` is raised | no event is raised, `Settings.get` gives the former value |
| Only the groups are written | `changed` and `changed:keys` are raised | no setting has changed, no event is raised |
| The name of an event | any | only `changed`, `changed:keys` and `changed.<key>` of a setting, another one throws |
| The preferences of a subscription | `skipEqual` | none, `{skipEqual: false}` throws too |

The pairs by examples:

- `Storage.on('changed')` and `Settings.on('changed')`:
  - The groups are written. With `Storage.on` the event is raised, the message has `changes.groups`. With `Settings.on` it is not
    raised: no setting has changed.
  - The list `hotkeys` is written with the same content it had. With `Storage.on` the event is raised: it
    tells about every write of an object. With `Settings.on` it is not raised: `hotkeys` is a setting, but its value
    has not changed.
  - `showArchivedGroups: true` is written over `true`. The event is raised with neither: the value has not
    changed.
  - The first write of `showArchivedGroups: true`, a new install writes so. The event is raised with both, and with
    both without `oldValue`: with `Storage.on` it is `added.showArchivedGroups`, with `Settings.on` —
    `changed.showArchivedGroups`.
- `Storage.on('changed.groups')` and `Settings.on('changed.groups')`:
  - With `Storage.on` the event is raised on every write of the groups over the former ones. `oldValue` and `newValue` are
    the groups as they lie in the storage, only the archived ones have tabs.
  - On a clean profile the first write of the groups raises `added.groups`, not `changed.groups`. The one who follows
    a key through `Storage.on` subscribes to the pair: `Storage.on(['added.groups', 'changed.groups'])`.
  - `Settings.on('changed.groups')` throws at the subscription: `groups` is not a setting.
  - Today nobody is subscribed to `groups` through `Storage.on`. About a save of the groups the background learns from the
    module of groups itself, by the event `Groups.on('updated.needBlockBeforeRequest')` with one flag (decision 15).
- `Storage.on('changed.hotkeys')` and `Settings.on('changed.hotkeys')`:
  - With `Storage.on` the event is not raised on the first write of the hotkeys: that one raises `added.hotkeys`. And
    it is raised on one more write of the same list.
  - With `Settings.on` the event is raised only if the list has changed. The first write of a key is a change.
- `Storage.on('changed:keys')` and `Settings.on('changed:keys')`: the difference is the same as with `changed`, the message has
  only the names.

What to choose:

- A setting is needed: `Settings.get(key)` at the moment of use, for a reaction — `Settings.on('changed.<key>')`
  (decision 7).
- A key that is not a setting is needed, for example `version`: `Storage.on`.
- It is better not to subscribe to `groups` through `Storage.on`: every save of the groups is a copy of the old and
  the new groups for the handler, and with `skipEqual` a comparison of all the groups as well. What has to be known about the groups
  is told by the module of groups by its own event (decision 15).
- `Storage.on('changed')` on a write of the groups also gives a handler a copy of the old and the new groups. The one who needs only
  the names of the keys takes `changed:keys`.

What both have in common:

- `on` returns the function that unsubscribes, `off(func, actions)` removes a handler.
- Every handler gets its own copy of the message (decision 10). `newValue` in a handler may be edited,
  a value from `Settings.get` may not: it is frozen.
- An event comes into every open context, the writing one too (§4).
- In the writing context `await Settings.save()` resolves before the event of its write (§5):
  `Settings.get` gives the new at once, the handlers are called a little later.
- By the moment of an event `Settings.get` already gives the new value of every key of the same write (decision 2).
- An event is got only by the one who is already subscribed: nobody holds it back for a latecomer (decision 1).
- A wrong call throws: the handler is not a function, a key of the preferences of a subscription is not from the list of the module, and with
  `Settings.on` also the name of an event is not from its list (decision 10).
- A handler that threw does not hinder the others. The error goes into the log of the module and into the debug file,
  there is no notification (decision 10).

### The events that change their shape or name

| Was | Becomes | Decision |
| - | - | - |
| `Groups.on('updated')` → `{group, fullGroup}` | `{groupId, changeInfo}` | 16 |
| `Groups.on('saved')` → `{needBlockBeforeRequest}` | `Groups.on('updated.needBlockBeforeRequest')`, the field is the same | 15 |
| `Cloud.on('sync-start')`, `sync-progress`, `sync-end`, `sync-error`, `sync-finish`, `sync-ui-request`, `sync-ui-response` | `start.sync`, `progress.sync`, `success.sync`, `fail.sync`, `finish.sync`, `request.sync.ui`, `response.sync.ui` | 21 |
| the broadcast `updated` of `Containers` → `{data: {containers, temporaryContainerTitle}}` | `{containers}` | 7 |
| the port message `options-updated` | none; the pages listen to `Settings.on('changed:keys')` | 12 |
| `Cloud.on('success.sync')`, `finish.sync` → the result of the sync with `changes` | the result without `changes`; of a change of the groups the pages learn from `Groups.on('updated.all')` | 35 |

### A sketch of the API

The new modules lie in `addon/src/js/`, the first line of a block says what the module is responsible for:

```js
// addon/src/js/shared-state.js — one state for all the instances of a module in a context
export default function sharedState(key, create)   // the object or the promise from create(), one for all the instances of a module in a context. create is called without arguments

// addon/src/js/channel-utils.js — the actions and the handlers of the channels. New is createEmitter, the assembly of on/off/dispatch
export function createEmitter({logger, prefs, actions}) // {on(actions, func, prefs), off, dispatch(message, accepts)}. on throws when func is not a function, on a key of prefs not from the list and, if the module has a list actions, on a name of an event not from it. A called handler gets structuredClone(message). The error of a handler goes into logger.error and does not hinder the others

// addon/src/js/storage.js — storage.local of the add-on. New are the events of the keys and a read without the defaults
export const {on, off} = createEmitter({logger, prefs: ['skipEqual']}); // 'added.<key>' {key, newValue}, 'changed.<key>' {key, oldValue, newValue}, 'removed.<key>' {key, oldValue}, 'changed' {changes}, 'changed:keys' {keys}. prefs: {skipEqual}
export function unsubscribe()                       // the context stops hearing the storage until its reload. The reads and the writes work
export async function get(keys)                     // a string or an array — only the keys that lie in the storage; without an argument — everything. An object {key: default} — only for a key that is not of the data of the add-on, for a key of the data throw

// addon/src/js/migration.js — the format of the data and the migrations. New is the data of a new install
export function createFreshData()                  // the data of a new install: DEFAULT_OPTIONS with the version marker. Nobody else takes the defaults

// addon/src/js/settings.js — the owner of the settings: the read, the write, the events
export const KEYS = Constants.ALL_OPTION_KEYS;
export function get(key)                           // synchronously. Without a key — the whole mirror. Frozen. A key not from KEYS — throw
export function copy(key)                          // the same, but an unfrozen deep copy
export async function save(changes)                // called by any code of the add-on. Not an object or an unknown key — throw. Data not of its format — warn, writes nothing, answers false. Otherwise writes all the passed keys, without a comparison, and answers true
export const {on, off} = emitter;                  // three events: changed, changed:keys, changed.<key> by the keys of the settings, always real changes only. Another name of an event — throw

// addon/src/js/version-utils.js — the comparison of the versions of the data and of the add-on, without imports
export function compareNumericVersions(a, b)
export function isDataVersionNewer(version)        // the major number is greater than the one of the manifest
export function isDataVersionCurrent(version)      // the major numbers are equal

// addon/src/js/addon-data.js — the data of the add-on as one object, for the backup and for the sync
export async function load(params)                 // the settings, version, groups with their tabs and containers of those groups. params — the flags of the read of the tabs

// addon/src/js/json.js — the native JSON, only a cyclic reference drops out instead of throwing
export function stringify(value, replacer, space)  // the same as JSON.stringify. replacer is a function, an array throws
export function clone(value)                       // a round trip through JSON text. undefined for a value that has no text
```

## Risks / Trade-offs

- [`get` in another context right after a foreign write gives the old for about 2 ms (§5)] → The readers take
  the value at the moment of use, the reactions go by the event. Its own `save` puts the value into the mirror
  at once.
- [a write of the key of a setting past `save`] → The mirror follows the storage (§4), no guard is needed. Such
  a write passes as a change.
- [the event of `storage.local.clear()` is not measured] → Before a clearing and a restore the background and the pages
  stop hearing the storage (`Storage.unsubscribe()`, decision 1). Only two service
  pages without `global.mixin.js` hear it, until the reload of the add-on.
- [an error in `restoreBackup` or `clearAddon` after `removeEvents`: there is no reload, and the background no longer hears
  the storage] → The add-on does not work in this state today either: its listeners are removed. A reload of the add-on
  brings it back.
- [two contexts write one key almost at the same time] → The last write wins. The events go in
  the order of the writes (§6), and the mirrors of all the contexts converge to it.
- [a page writes while the background is starting] → The page is locked at that time (decision 20). The module itself
  does not write into data the migration has not written yet, and into data newer than the add-on (decision 19).
- [a page is open while the add-on is not working, and the background never starts to work] → The page stays
  locked, except for the clearing of the add-on: by it the user brings the add-on back to a working state, and
  restores a backup into an already working add-on (decision 20).
- [the flag `inited` may lie to the options page] → The lock of the page is a convenience, not a protection of the data
  (the developer). Two rare cases, both stay as they are:
  - The page loaded at the start of the browser before the background erased the flag of the previous run
    ([background.js:51](/addon/src/background.js#L51)), and did not lock. For that the options tab must have
    been active when the browser was closed, and it must be at this very start that the add-on does not work. The page then behaves
    as today. `Settings.save` is protected by the check of the format in any case (decision 19). The data in
    the storage is of the format of the add-on at that: otherwise the version in the storage would have stopped the page (decision 20).
  - The page read the flag and connected for `i-am-back` an instant after the background had sent it out
    ([wait-background.js:11](/addon/src/js/wait-background.js#L11)). It stays locked until
    a reload of the page. The popup and the manager have the same mechanism today.
- [the options page is open in a container] → `wait-background.js` reopens it in the ordinary one, otherwise
  `inited` would never appear in its `localStorage` (decision 20).
- [the freeze breaks code that edited a value in place] → Such places are:
  - `Options.vue` edits `options.browserSettings`: the mixin holds `Settings.copy()`. The hotkeys it edits in
    its draft, this is a copy too (decision 12).
  - `restoreBackup` edits `data` of the backup, not the mirror.
  - `Groups.remove` removes a key from `defaultGroupProps`: it is given by `Groups.getDefaults`, and that one takes
    `Settings.copy` (decision 5).
- [the mirror of the background is loaded before the migration] → `init` takes the decisions of the start from `data` that
  `initLocalData` returned (decision 9). The write of the migration reaches the mirror by an event, and `initLocalData` waits for it
  (decision 28).
- [until the first write of the start a setting has no value: a new install, old data] → Before the start a
  setting is read in two places, both at the load of a module, and both are subscribed to its change: the first write of the key
  puts them in order (decision 27). The pages do not show the settings while the data in the storage is not of the format
  of the add-on (decision 20).
- [`initLocalData` waits for the event of its write: if it does not come, the start will hang] → The event of its own write always comes into
  the writing context, after the answer of the write (§5), and `version` is changed both by the write of a new install and by the write
  of the migration.
- [a migration entry forgot a key of the format] → A guard test compares the keys after the migration with the keys of a new
  install (decision 29), and the start stops on incomplete data and names the keys in the log (decision 28).
- [a profile with a build of 6 installed before this change: the storage does not have all the keys] → The start will stop at
  the check of completeness. A one-time script for the console of the add-on adds the missing keys (Migration Plan).
- [the local-only settings are not in the cloud: on a new device the schedule and the backup path are the values of a new
  install, not of the first device] → It is meant so: these are local-only settings. The sync does not touch them in
  either direction (decision 25).
- [an entry of the next major reads a local-only setting, and the data of the gist does not have them] → The entry gets the place
  of the data and sees that it is the cloud (decision 34). Nobody lays defaults under the data.
- [a gist of the format of the add-on edited by hand, without a key of the data] → The sync stops with an error and writes nothing,
  neither locally nor into the gist (decision 31). Its owner repairs it: edits the gist or deletes its file, and the next sync
  creates the gist anew.
- [a gist of an older format from which a setting was erased by hand] → It gets the local value, and the gist
  is uploaded whole: an erased setting cannot be told from a setting the format did not know (decision 38). Without
  the default group the sync stops, as on a gist of the format of the add-on.
- [the values of the keys new in a major are put into the gist by the device that synced first after an update] →
  The others, when they trust the cloud, take them. They are values of the user themselves from that device, not values
  of a migration entry (decision 38).
- [a new field inside the value of a setting, for example of an item of `hotkeys`: a gist of an older format, when the cloud is trusted,
  replaces the local list whole] → The rule "what was not held stays" works for a setting, a key
  of a group and a key of the default group. Inside a value the field is given by an entry (decision 38).
- [a key of a local-only setting written into the gist by hand stays in the gist] → The sync does not read it (decision 31).
  A gist downloaded and restored as a backup file will bring it: it is on the conscience of the one who edited the gist.
- [a read of `version` at every opening of a page] → One key, about 0.1 ms (decision 19). Without it a page
  could settle on a mirror without keys (decision 20).
- [the defaults that depend on the machine are written at the installation and do not change further] → The title
  of the temporary container stays in the language of the browser at the moment of the installation, the hotkeys — with `MacCtrl` or `Ctrl`, the location
  of the sync settings — by the browser of the installation. Before, they followed the code until the setting was saved. It is meant
  so: a value of the user does not change by itself. The title and the hotkeys the first device uploads into the gist;
  the location of the sync settings is a local-only setting, it does not go into the gist (decision 25).
- [the browser stub answers a read by its model] → The model of `get` is compared with the facts
  `BEHAVIOR-STORAGE.md` §9 and §10. A round of `test-addon` can be run on the stub before it is run in the browser,
  `launch` with `?addonRoot=../test-addon/`: so a mistake of the round itself is caught, and the answer of the stub is not
  taken for a fact (`sandbox/settings-module/round-49-dry-run.test.js`).
- [a sync that trusts the cloud still overwrites a key the user toggled during
  the sync, if the merge changed the same key] → It is meant so: the cloud wins for this key.
- [`keepAllPending` on `storage.local.onChanged` in every page] → The handler is set at the load of
  `storage.js`, the events do not pile up.
- [the echo of its own write on a page: the event brings the value the page itself saved] → The mixin
  writes the value that came, and the watcher of the field leaves when the screen shows what is saved: there is no repeated
  write. The draft of the hotkeys is guarded from the echo by the hotkeys editor (decision 12).
- [a copy of the message for every handler costs time on big objects] →
  - `settings.js` does not listen to `Storage.on('changed')` with the groups.
  - Nobody is subscribed to `changed.groups`: about a save of the groups the background learns from the module of groups by one flag
    (decision 15).
  - The handlers of `Tabs.on`/`Windows.on` do not stand in the background (`includeSelf: false`).
- [the comparison of objects with `skipEqual` is expensive on big keys] → It is computed only if somebody is
  subscribed to the key with `skipEqual`, and once per key per write (decision 1). Nobody is subscribed to `groups` with
  `skipEqual`.
- [`shared-state.js` in `queue-core.js` and `operations.js`: their object is built synchronously] →
  `getOrInsertComputed` returns the object as it is, no `await` is needed there. The behavior does not change.
- [the subscription of `settings.js` would come after an `await` and miss a write during the read] → `Storage.on`
  stands in the body of the module above the first `await` (decision 18).
- [`Storage.on('changed.<key>')` for an object without `skipEqual` comes with an equal content too] → It is
  written as an exception next to the rule (decision 11). A subscriber that needs the difference asks for it
  through `skipEqual`.
- [`Groups.on('updated')` without `fullGroup`: `external.js` reads the storage] → Only on a key from
  `EXTERNAL_GROUP_UPDATE_KEYS`, that is, rarely. And the clone of the whole group on every `updated` goes away.

## Migration Plan

There is no new migration entry, and the keys of the data are not renamed. What changes is the rule by which a key gets
into the data (decision 25), and the entry "6": its major is not published, and it is edited in place (decision 29).
A user of the published version 5 comes to 6 through this entry and gets whole data.

A build of 6 installed before this change does not hold all the keys in the storage: the defaults were put in at
a read. The entry "6" does not run over such data, its major is already 6, and the start will stop at the check of completeness
(decision 28). Only the developer and those to whom they gave the build have such profiles. For them there is a one-time script
for the console of the add-on: it adds the missing keys to the storage with the values of a new install. The gist of such a build
is whole: it was gathered from the mirror, where the defaults already were.

The change is laid down by groups of tasks: in a task the tests go before the code, a group ends with the point "The user's
check". The rollback is a return of the files of the group.
