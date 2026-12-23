# Proposal

## Why

The gist is uploaded when there is nothing to change in it. A sync that trusts the local data decides "to upload or not"
by comparing the text of the records ([cloud.js:624](/addon/src/js/sync/cloud/cloud.js#L624)), and the text of two
devices differs without any edit of the user too: one group has another order of the keys, one tab is "Mail" and
"(3) Mail", one list of containers has another order of the ticks. Each device uploads its own text over the other's, and
so on in a circle.

The extra uploads are the lesser trouble. The sync after somebody else's upload goes with the cloud trusted, and an edit
made locally between the syncs is rolled back, though all that changed on the other device was the title of one tab.

Now, because the cloud appears in version 6, and it is not published yet.

## What Changes

- **A sync compares data by content.** A new function `Utils.isDeepEqual` in [utils.js](/addon/src/js/utils.js):
  values are equal as data — the keys of an object in any order, a key without a value is no key, an array by the order
  of its elements. All the comparisons of the merge in `cloud.js` go through it: the comparison of the records with the
  local data trusted, the keys of a group, the sub-groups, the settings. The comparison by text goes away, and the order
  of the keys is no longer a difference.
- **The other comparisons by the text of JSON go through the same function:** whether there was a change for a subscriber
  of the storage with `skipEqual`, whether a page shows something other than what is saved, and the draft of the hotkeys
  against the saved list. A value written with the same content in another order of the keys is no longer a change for a
  subscriber with `skipEqual`.
- **What leaves the add-on is sorted.** The gist and the backup file, into the downloads and through the host, hold the
  keys in one order: the top level, the default group, a group, a saved tab, an item of `hotkeys` and the value of
  `browserSettings`. The same data gives the same text, whatever device wrote it, and the backup file and the diff of the
  gist on GitHub are readable:
  - the sorting is done by a new function `AddonData.sortKeys` in [addon-data.js](/addon/src/js/addon-data.js): the module
    already holds the data of the add-on as one object and the passes over it. The list of the keys of a tab it holds
    itself, the keys of a group it takes from a new constant `NEW_GROUP`: `Groups.create` starts a group from its copy.
    The keys of a hotkey are the keys of the first hotkey of the defaults, the keys of `browserSettings` stand by their
    names. A key that is not in the list stays and stands after the known ones, by its name;
  - two places sort, and nobody else: the end of `syncData` — the data of the cloud — and `createBackup`;
  - the local side of a sync and the storage are not sorted: nothing depends on the order of their keys. The creation of a
    group, the write of the groups and the settings and the migration know nothing about the sorting.
- **The title and the icon of a tab are no change of the cloud.** The comparison of the records stays the last line of
  defence. Before it the tabs of the local records take, in a copy, the title and the icon of the same tab of the gist,
  if it has them. What is uploaded is the own records, with their own titles: with the very first real edit the gist gets
  the fresh ones.
- **A tab of an archived group takes the title and the icon of the gist when the cloud is trusted**, as it already takes
  `lastAccessed`: the archive is the same on all devices. A group the cloud archives is saved with the icons, whether "the
  icons of tabs" are on or off on the device: the setting decides only what goes into the gist. The thumbnails of its tabs
  such a group saves too, the ones the add-on already holds; they do not go into the gist.
- **An archiving on the device reads the icons and the thumbnails of the tabs from the sessions.** Before, only what the
  cache had already read went into the archive: the icons of the tabs of a window opened again were lost, and so were the
  thumbnails after a restart of the browser.
- **A live tab without an icon of its own takes the icon of the cloud.** With the cloud trusted, a tab that already is on
  the device, has no icon and is not loaded by the browser gets the icon of the gist into its session: the add-on shows
  it until the browser has loaded the tab. Its group counts as changed, as with any edit of a tab. The own icons the sync
  reads from the sessions together with the snapshot of the tabs.
- **The list of containers of a group is synced together with its order.** `catchTabContainers` and
  `excludeContainersForReOpen` of a group and of the default group are compared and taken as they are: the sorting in
  `assignGroupKeys` goes away. The same set in another order is another value, the side that is not trusted takes the
  order of the trusted one, and after one sync the order on the devices is one.
- **A sync that was asked to trust the cloud does not go without a gist.** It answers with the error "the gist is not
  found", as a restore of a revision already does, uploads nothing and writes nothing locally. Before, such a sync built
  the data of the cloud as a copy of the local data and uploaded raw tabs of the browser into the gist (`BUGS.md` No. 92).
  The error gets a text: a new locale key `githubNotFound`. The same error answers a restore of a revision that has no
  file of the sync: before, the user saw a raw `TypeError`.
- **An outcome that is normal for the add-on does not get into the saved errors.** A sync with an empty token — the sync
  is on, but not set up — writes its refusal at the level `warn`, and a check of a valid token does not create an error at
  all. Before, each such sync and each such check left a record among the saved errors, of which there are only 50. The
  same with the answer "there is no gist with such a file name": before the first sync it is the usual state, and the
  record appeared at the first sync and at every opening of the sync block on the settings page. A refusal to a specific
  request — the answer 404 of GitHub, a revision without the file of the sync — stays an error: by it the developer sees
  in a log sent to them what was going on.
- **A group the cloud archives lets go of its window as with an archiving on the device.** The hidden tabs of the window
  without a group are shown, an empty tab does not appear as long as the window has something to show, and the plugins
  learn about the unloading of the group. Before, the sync only untied the window from the group (`BUGS.md` No. 91). A new
  function `Groups.releaseWindow` in [groups.js](/addon/src/js/groups.js): it is called by `Groups.unload` and by the
  sync.
- **The container of a pinned tab reaches the backup file and comes back** (`BUGS.md` No. 85). The pinned tabs of a backup
  are one more place where the data names a container, and the pass over the containers of the data in
  [addon-data.js](/addon/src/js/addon-data.js) now knows it:
  - the backup file describes in `containers` the container of every pinned tab, whether some group names it or not. A
    pinned tab of a removed container goes into the file as a tab of the temporary one;
  - a restore finds or creates the described container for a pinned tab too and opens the tab in it;
  - the restore dialog passes `containers` always when the file has them, and also when only the pinned tabs are picked;
  - "such a pinned tab is already open" the restore decides by the address and the container, and not by the address
    alone;
  - the data of a backup is built by one call: `AddonData.load` takes the pinned tabs itself when a backup asks it to,
    before the cleaning of the removed containers and before the description of the containers. The pinned tabs do not go
    into the cloud, as before.
- **A key of the gist that the cloud does not have takes no part in a sync.** The cloud holds the keys of the data without
  the settings of the device, and `containers`. Any other key written into the gist by hand waits aside after the entry of
  the gist and comes back before the upload, as it was: the merge and the common code it calls do not see it. Before, only
  the merge itself did not read it, while the pass over the containers of the data, after the edit about the pinned tabs,
  read the key `pinnedTabs` of the gist and made the sync fail on it. What the gist holds is named by a new constant
  `CLOUD_KEYS` in [constants.js](/addon/src/js/constants.js).
- **A gist of the format of the add-on without `containers` is a damaged gist.** The add-on writes `containers` into every
  gist, as an empty object too, so a gist without it was edited by hand: the sync stops with the error of incorrect data
  and writes nothing. Before, such a gist passed as long as no group named a container, and otherwise made the sync fail
  with a raw `TypeError`. The key is asked of a gist of any format: `containers` is in each of them.
- **A sync passes in a browser that calls the default container another way** (`BUGS.md` No. 89). In the cloud it had the
  name of Firefox, `firefox-default`; IceCat calls its own one `icecat-default`. The sync translated the local data to the
  name of the cloud, but two places of the merge asked the browser for the name, and in IceCat every sync failed. Now the
  cloud has a name of its own, `cloud-container-default`, named explicitly by the constant
  `CLOUD_DEFAULT_COOKIE_STORE_ID` in [cloud.js](/addon/src/js/sync/cloud/cloud.js), and the merge knows only it. Any name
  of the default container, in the local data and in the gist, the sync takes for that one.
- **A group the cloud removes comes back from the undo of the removal with its containers.** The sync saved such a group
  with the container names of the merge, and after "Undo the removal" the group lost its container and the lists of
  containers. Now the containers get their ids on the device in all the groups the sync saves.

The user will notice:
- a repeated sync without changes uploads nothing, and their local edits between the syncs are not rolled back because of
  the title of a tab or the order of the ticks of the containers on another device;
- turned on "the icons of tabs" and pressed the sync — the icons went into the gist at once, as they do now;
- on the other device after a sync the icons are there for the tabs that are not loaded and already were there too, and
  not only for the new ones;
- a title or an icon that changed alone gets into the gist with the next real edit. Turned off "the icons of tabs" — they
  leave the gist at the same moment;
- in the backup file and in the gist the keys always stand the same way;
- the gist is deleted, and on the settings page "trust the cloud" was pressed — the page shows the error "GitHub Gist
  backup not found", no gist is created;
- a pinned tab restored from a backup on another computer opens in its container, and not in a temporary one;
- a pinned tab of the same address in another container is restored, and does not count as already open.

Out of the scope of the change:
- `BUGS.md` No. 80: under an id from the backup the profile has another container. The restore takes it without comparing
  the name, both for a group and for a pinned tab; this does not change;
- `BUGS.md` No. 61, `syncTabFavIcons`: the circle of uploads when the icons are on on one device goes away here. The key
  itself is a setting of the device and is not synced (`LOCAL_ONLY_OPTION_KEYS`), this does not change. Whose icons are to
  count as the right ones stays in that entry;
- sorting the storage. It is not needed for the future rework either, where a closed group keeps its tabs in `storage`:
  a tab is given out by `prepareForSaveTab`, and it builds it anew in one order.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `addon-data`: three new requirements — in what order a backup file holds its keys; a backup file carries the containers
  of its pinned tabs; which pinned tabs a restore opens. The requirement "A restore makes the containers the restored data
  names" — the pinned tabs among what names a container, four new scenarios.
- `cloud-sync`: twelve new requirements — the cloud is uploaded only when its data differs; the title and the icon of a
  tab do not count as a difference; a tab of an archived group takes them from the cloud; a live tab without an icon of
  its own takes the icon of the cloud; a group the cloud archives keeps the icons and the thumbnails of its tabs; a list
  of containers is synced together with its order; a sync that was asked to trust the cloud needs a gist; a group the
  cloud archives lets go of its window; a key of the gist that the cloud does not have takes no part in a sync; the gist
  holds `containers`; the default container has one name in the cloud; a group the cloud removes keeps its containers.
- `storage`: the requirement "A skip-equal subscriber gets only real changes" — the order of the keys of an object is no
  content, a new scenario.

## Impact

- New: the tests [utils.test.js](/addon/test/utils.test.js) and [groups.test.js](/addon/test/groups.test.js).
- Changed: [cloud.js](/addon/src/js/sync/cloud/cloud.js), [githubgist.js](/addon/src/js/sync/cloud/githubgist.js),
  [addon-data.js](/addon/src/js/addon-data.js),
  [cache.js](/addon/src/js/cache.js),
  [utils.js](/addon/src/js/utils.js), [constants.js](/addon/src/js/constants.js),
  [groups.js](/addon/src/js/groups.js),
  [storage.js](/addon/src/js/storage.js), [options.mixin.js](/addon/src/js/mixins/options.mixin.js),
  [Options.vue](/addon/src/options/Options.vue), [background.js](/addon/src/background.js),
  [tabs.js](/addon/src/js/tabs.js): comments and a new function `keepsSavedFavIcon`,
  [manage-addon-backup.vue](/addon/src/options/manage-addon-backup.vue).
- Tests: [addon-data.test.js](/addon/test/addon-data.test.js), [cloud-sync.test.js](/addon/test/cloud-sync.test.js),
  [storage.test.js](/addon/test/storage.test.js).
- Docs: [DESIGN-DATA.md](/docs/DESIGN-DATA.md), [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §1 and §5–§7,
  [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §2 and §7, [DESIGN-LOGGER.md](/docs/DESIGN-LOGGER.md) §3,
  [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §4,
  [addon/test/README.md](/addon/test/README.md).
  For the pinned tabs: [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §7 and §8,
  [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1, §6 and §8, [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6,
  [DESIGN-PARAMS.md](/docs/DESIGN-PARAMS.md) §2.
  For the key of the gist that the cloud does not have: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §6 and §7,
  [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1 and §8, [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §8.
  In [DESIGN-LISTENERS.md](/docs/DESIGN-LISTENERS.md) §4 an edit in passing: `constants.js` is not a module shared with
  the plugins.
- The host does not change: it parses the data and writes it in the same order of the keys, `id` it appends last.
- The locales `en`, `ru` and `uk`: a new key `githubNotFound`.
- `BUGS.md`: the part about the circle of uploads is gone from entry 61; entry 92 — a sync with a manual trust in the
  cloud and without a gist uploads raw tabs of the browser — was found and closed by this change, removed; entry 91 — the
  cloud archives a loaded group — closed by this change, removed; new entries: 93 — a sync closes a tab with a microphone
  or a camera when the cloud archives its group; 94 — a closed window that is opened again loses its group and does not
  show its tabs without a group; entry 85 — the container of a pinned tab does not get into the `containers` of a backup —
  closed by this change, removed; entry 80 names the pinned tabs too; entry 90 — the gist names a container it does not
  describe — removed without an edit: the gist was extended by the user (the developer); entry 89 — in IceCat the sync
  fails — closed by this change, removed.
- The data format does not change, there is no migration entry. One value changes in the gist, the name of the default
  container: a gist with the former name the sync reads and rewrites at the first upload.

## Findings

<!-- For the assistant: before any work on this change, read openspec/config.yaml in full: its context and its rules are the user's rules. -->

- [x] ✅ Two devices on which one and the same tab is called differently ("Mail" and "(3) Mail") upload the gist in a
  circle. The sorting of the keys (decision 1 of `design.md`) does not close this: here it is the value that differs.
  - With the cloud trusted, the title of a tab that is on both sides is neither taken nor compared
    ([syncTabs](/addon/src/js/sync/cloud/cloud.js#L677)): locally the own one stays.
  - With the local data trusted, the records are compared by text, together with the titles
    ([cloud.js:624](/addon/src/js/sync/cloud/cloud.js#L624)): the own title is not equal to the title of the gist, and the
    gist is uploaded. The other device sees a new gist and answers with the same.
  - The same with an archived group: its titles do not change by themselves, and the circle never ends.
  - The same with the icon of a tab, `favIconUrl`, when the icons are synced.
  - The price is not in the uploads alone. The sync after somebody else's upload goes with the cloud trusted, and an edit
    made locally between the syncs is rolled back, though on the other device only one title changed.
  - The probe `sandbox/sort-review/title-circle-probe.test.js`: uploads `1 -> 2 -> 3 -> 4` in three rounds, with an
    ordinary and with an archived group; a renaming of the group and `showArchivedGroups: false`, made between the syncs,
    were rolled back.

  Choose the way:
  - [x] (recommended) The comparison of the records stays. Before it the records built of the local groups get a copy of
    the tabs, where the title and the icon are taken from the tab of the gist with the same number, if it has them.
    Everything else is compared whole. What is uploaded is the own records, not the copy.
    - A tab of the gist without an icon while the local one has it is a change: turned on "the icons of tabs" and pressed
      the sync — the icons went at once.
    - A tab of an archived group with the cloud trusted takes the title and the icon of the gist for good, with the group
      marked as changed, as it already takes `lastAccessed`.
    - The price: only the title or the icon of a live tab changed — it gets into the gist with the next real edit. Turned
      off "the icons of tabs" — they leave the gist at the same moment.
    - The exception is named by a requirement of its own of the spec `cloud-sync`, "The title and the icon of a tab are no
      difference", with scenarios and tests.
    - The probe `sandbox/sort-review/title-circle-2-probe.test.js` on a copy of the sources with this edit, `src-borrow/`:
      uploads `1 -> 1 -> 1 -> 1` for the titles, for the archive, for different icons and when the icons are on on one
      device of two (`BUGS.md` No. 61, the circle of uploads).
    - Decision: taken into the plan (the developer: something between their variant and the recommended one, the main thing
      is that it works). What Changes, `design.md` decisions 2 and 3, the spec `cloud-sync`, task group 2.
  - [ ] The record of the gist keeps the title the gist already has as long as the tab has the same address. There is no
    circle either, but the first title would stay in the gist for ever.
  - [ ] With the cloud trusted, write the title and the icon of the gist into the object of the local tab, without marks
    (the developer). The circle stays, the same probe on `src-in-place/`: `1 -> 2 -> 3 -> 4`. The object lives until the
    end of the sync, and the next sync reads the tabs from the browser anew, and the archive from the storage, where
    nothing was written without a mark.
  - [ ] Leave as is.
- [x] ✅ Two devices with one group and one set of containers in a different order upload the gist in a circle: each one
  every other sync, without end. The sorting of the keys (decision 1 of `design.md`) does not close this: here it is the
  order of the elements of a list.
  - The lists of a group `catchTabContainers` and `excludeContainersForReOpen` the add-on reads as sets. The order in them
    is the one in which the user put the ticks: its own on every device.
  - With the cloud trusted, the lists are compared as sorted copies
    ([assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1053)): the sets are equal — the local list stays in its own
    order.
  - With the local data trusted, this function is not called for the groups. The record of the gist is built as a copy of
    the local group ([prepareCloudGroup](/addon/src/js/sync/cloud/cloud.js#L571)), the list goes as is, and the text of
    the record does not match the text of the gist ([cloud.js:623](/addon/src/js/sync/cloud/cloud.js#L623)).
  - The sets are different, the cloud is trusted — the local group gets not the list of the gist, but its sorted copy. The
    copy is sorted by the labels `mapped-container-N`, and the number of a label is the place of the container among the
    containers of this device ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1190)). The local order is again not the
    one in the gist: the next sync uploads the gist, though the user changed nothing.
  - The probe `sandbox/settings-module/list-order-ping-pong-probe.test.js`, the other device has the same list in the
    reverse order: uploads `1 -> 2 -> 3 -> 4` in three rounds.
  - The probe `sandbox/stable-cloud-upload/list-order-probe.test.js`: the other device put one more tick, the gist holds
    `Work, Home, Bank` — locally it came out as `Bank, Work, Home`, and the next sync without edits uploaded the gist.

  Choose the way:
  - [x] (recommended) The list is synced together with its order, as any other key of a group: `assignGroupKeys` compares
    and takes the lists as they are, two sortings go away.
    - With the cloud trusted, the local group takes the list of the gist in its order and is marked as changed. After one
      sync the order on the devices is one, and the text of the records matches.
    - The default group goes through the same function and by the same rule, with any trust.
    - There is no new rule and no new code: two ways to compare one list diverged, one is left.
    - The user does not see the order: the ticks in the window of a group stand in the order of the containers of the
      browser.
    - The price: a group whose order is another one is written into the storage once, and the sync goes over its tabs once,
      as with any group with a changed key.
    - The probe on a copy of the sources with this edit, `sandbox/stable-cloud-upload/src-list-as-is/`: uploads
      `1 -> 1 -> 1 -> 1` in three rounds, no extra upload after a tick of the other device.
    - Where to: a requirement of the spec `cloud-sync` with scenarios and tests, a decision in `design.md`, tasks into
      group 1.
    - Decision: taken into the plan (the developer). What Changes, `design.md` decision 5, a new requirement "A list of
      containers is synced with its order" of the spec `cloud-sync`, the tasks of group 1. The requirement is separate: the
      rule has a subject of its own, and the description of the requirement "The cloud is uploaded only when its data
      differs" would not hold it.
  - [ ] The list in the gist is always sorted, and the comparison of the records by text sorts it in both operands. The
    local list stays in the order of the user. Sorting by the labels `mapped-container-N` will not do: every device has its
    own ones. An order by the name, the color and the icon of a container is needed: a new rule and code that gets the
    description of a container by its label.
  - [ ] Leave as is.
- [x] ✅ The sorting of the local side at the end of `syncData` (decision 1 of `design.md`, task 1.2) gives nothing:
  - the tabs of the groups that are not archived do not get into the storage: they are cut out by
    [Storage.set](/addon/src/js/storage.js#L52);
  - the other side goes into the gist, `cloudData`, and a backup builds and sorts its data itself;
  - the order of the keys of the groups themselves means nothing in the storage, the same decision says so;
  - the price — at every sync the keys of every live tab of the groups that are not archived are moved: the browser gives
    them not in the order of the list.

  Choose the way:
  - [x] (recommended) At the end of `syncData` sort `cloudData` alone. The contract of the function: it always gives the
    data of the gist sorted. Decision 1 and Risks, tasks 1.2 and 1.3 are edited.
    - Decision: taken into the plan (the developer), and wider. The sorting of the operands before the comparison of the
      records rested on the same order of the keys, so it went away too: a sync compares data by content,
      `Utils.isDeepEqual`, and the sorting is left in two places — the data of the cloud at the end of `syncData` and
      `createBackup`. The other comparisons by the text of JSON move to the same function: the storage and the pages. What
      Changes, `design.md` decisions 1, 2 and 6 and Risks, a new scenario "A setting whose value holds its keys in another
      order" of the spec `cloud-sync`, a requirement of the spec `storage`, tasks 1.1–1.3, 2.2 and group 3.
  - [ ] Leave as is: both sides, the local one together with the tabs.
- [x] ✅ The icons of the gist do not reach the tabs that already are on the device. With the cloud trusted, only a new tab
  gets the icon: it lies in its data at the creation. Of a matched tab the sync takes the sub-group and the `lastAccessed`
  of the archive, and not the icon ([syncTabs](/addon/src/js/sync/cloud/cloud.js#L677)).
  - The developer's example: turned on "the icons of tabs" at work, synced and went home. The gist has the icons, and at
    home only the new tabs will get them.
  - The browser does not let the icon of the tab itself be changed. But the add-on keeps its own icon of a tab in the
    session of the tab ([Cache.setTabFavIcon](/addon/src/js/cache.js#L273)) and shows it in the popup and the manager until
    the browser has given its own.
  - The probe `sandbox/sort-review/title-circle-2-probe.test.js`, the line "icons from the cloud": the tab that was there
    has the icon `undefined`, the new one has the icon of the gist.

  Choose the way:
  - [x] (recommended) With the cloud trusted, a matched tab that has no icon of its own gets the icon of the gist into its
    session. An own icon is not overwritten. The price: a write into the session for every such tab, once. A new
    requirement of the spec `cloud-sync`, a task into group 2.
    - Decision: taken into the plan (the developer), by the usual path: the group of a tab that took an icon is marked as
      changed, and the sync brings it into the browser whole once; the pages read it again with the icons. The price is
      wider than named: a pass over the tabs of every such group, once. What Changes, `design.md` decision 7, a new
      requirement "A tab without an icon takes the icon of the cloud" of the spec `cloud-sync`, tasks 2.1–2.3.
  - [ ] Not in this change: write it into `BUGS.md`.
  - [ ] Leave as is.
- [x] ✅ The model of the browser stub diverges from the fact `BEHAVIOR-STORAGE.md` §12. The round `round-50` does not pass
  five checks on the stub:
  - `storage.local.get()` of the whole area the stub gives in the order the keys were written, the browser — by the names;
  - `storage.sync.get()` after the keys were rewritten in another order the stub gives in the order of the first write, the
    browser — of the last one.

  Bring the model of `get` in [browser-stub.js](/browser-stub/browser-stub.js) to the facts §11–§14, the line about the
  storage in the coverage table of [browser-stub/README.md](/browser-stub/README.md) — too; the tests in
  [browser-stub.test.js](/browser-stub/browser-stub.test.js). The add-on and the tests of this change do not rely on this
  order.
  - Decision: taken out of the change (the developer): neither it nor the code of the add-on needs this order. The model
    of the stub was not changed. The divergence is written down as postponed tests in
    [browser-stub.test.js](/browser-stub/browser-stub.test.js), the group "The keys of a whole storage area come in the
    order of the area": two tests marked `todo`, for `storage.local` and `storage.sync`, and an ordinary test for
    `storage.session`. Before the model is edited two facts are needed that §12 does not give: the order of names that
    differ in case, and whether a write of a key alone moves it in `storage.sync`.
- [x] ✅ The icon of a tab from the cloud does not reach the archive when the group was archived on another device and "the
  icons of tabs" are off on this one. The requirement "An archived tab takes the title and the icon of the cloud" and
  decision 3 of `design.md` promise the icon to a tab of any group archived in the cloud.
  - The group is archived in the cloud and not archived locally — after the merge the local tabs are built anew
    ([cloud.js:781](/addon/src/js/sync/cloud/cloud.js#L781)), and the icon stays only when `syncTabFavIcons` is on on this
    device.
  - Example: on A the icons are synced, on B they are not. A archives a common group and syncs, the gist has the archive
    with the icons. B syncs with the cloud trusted — the storage of B has the archive without the icons. The title gets
    there.
  - By the same path the own icons of the tabs of B that go into the archive are lost already now. An archiving on the
    device itself always keeps the icons ([groups.js:1082](/addon/src/js/groups.js#L1082)).
  - There is no circle of uploads: the comparison of the records takes the icon from the gist (decision 2).
  - Found by a check of the plan against the code, was not run.

  Choose the way:
  - [x] (recommended) The tabs of a group the cloud archives are saved locally with the icon with any `syncTabFavIcons`, as
    with an archiving on the device. A scenario into the requirement, a test, a line into task 2.2. The phrase of decision
    3 "the archive is the same on all devices" becomes true.
    - Decision: taken into the plan (the developer). The local side of the merge is always built with the icon, the setting
      decides only about the record of the cloud. The same line serves a group the cloud unarchives: its tabs are created
      with the icon from the archive. The thumbnail goes by the same rule (the developer). What Changes, `design.md`
      decision 3, the description and a scenario of the requirement "An archived tab takes the title and the icon of the
      cloud" and a new requirement "A group the cloud archives keeps what the device holds of its tabs" of the spec
      `cloud-sync`, tasks 2.1–2.3.
  - [ ] Narrow the requirement and decision 3 to a group archived on both sides. The icon of the cloud is not promised here,
    the own icons are lost as they are now: write it into `BUGS.md`.
  - [ ] Leave as is.
- [x] ✅ The guard test of the sorting lists does not catch every divergence of a list from the code, while decision 1 and
  Risks of `design.md` say "the divergence is caught by a guard test". Found by the check of group 1.
  - It catches: a key in [Groups.create](/addon/src/js/groups.js#L413) or in
    [prepareForSaveTab](/addon/src/js/tabs.js#L2008) was moved or inserted between the others and was not put into the
    list.
  - It does not catch: a new key was added to the end of `Groups.create` and not put into the list. The order is then the
    same as in the code: an unknown key stands last anyway.
  - It does not catch: a new key was added to `prepareForSaveTab`. The test builds the tab itself, of its own nine keys,
    and the new key is not in it. In the backup file and in the gist it will stand last, and not where the function puts
    it.
  - There is no circle of uploads from this: the comparison does not see the order of the keys. Only the look of the text
    suffers.
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §9 already says what exactly the test guards.

  Choose the way:
  - [x] (recommended) Strengthen the test, among the tests of the sorting in
    [addon-data.test.js](/addon/test/addon-data.test.js):
    - to the group from `Groups.create` append a key `!` at the end: by its name it is before any key, so a key of a group
      that is not in the list will turn out to be out of place, and the frozen group will throw;
    - build the tab from a source that gives a value for any key, with the same key `!` at the end of the result: a new key
      of `prepareForSaveTab` will get into the tab by itself.
    The phrase of `design.md` is then true.
    - Decision: done for the tab, as written. For the group no guard was needed (the developer): there is no separate list
      of the keys of a group any more. The literal from `Groups.create` moved into the constant `NEW_GROUP` in
      [constants.js](/addon/src/js/constants.js), the function starts a group from its copy, and the sorting takes the keys
      from the same place. What Changes and Impact, `design.md` decision 1 and Risks, tasks 1.1 and 1.2,
      [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §9.
  - [ ] Leave the test and correct the phrase in decision 1 and in Risks of `design.md`: the test guards the order of the
    keys the lists hold.
- [x] ✅ The sync judges about the icon and the thumbnail of a tab by the cache, and the cache might not have read them from
  the session of the tab yet. Found by the check of group 2.
  - Decision 7 of `design.md` proceeds from the cache holding the icon of every tab since the start. This is true for the
    tabs that were there at the start: the start reads the icons once
    ([background.js:1658](/addon/src/background.js#L1658)). Of a tab that appeared later with an icon in its session — a
    window was closed and opened again — the cache has not read the icon until the popup or the manager is opened.
  - The snapshot of the sync reads the tabs without the icons and the thumbnails:
    [AddonData.load](/addon/src/js/addon-data.js#L14) is called without parameters. So it carries only what the cache
    already holds.
  - What comes of it:
    - the cloud is trusted, the group is live. The sync does not see the own icon of such a tab, takes the icon of the
      cloud and writes it into the session over the own one. This is against the scenario "A tab with an icon of its own".
      The probe `sandbox/stable-cloud-upload/unread-icon-probe.test.js`: the session had an own icon, after the sync — the
      icon of the cloud;
    - the cloud archives the group, the cloud has no icon of this tab. The archive is saved without the icon, the tab is
      closed, the icon is lost. By the code, was not run;
    - the thumbnails the start does not read at all. After a restart of the browser a group the cloud archives is saved
      without the thumbnails until the manager has read them. The requirement "A group the cloud archives keeps what the
      device holds of its tabs" promises the thumbnail without this reservation, decision 3 names the reservation. Checked
      by an agent on the stub.
  - An archiving on the device ([archiveToggle](/addon/src/js/groups.js#L1014)) reads the tabs the same way and loses the
    same.

  Choose the way:
  - [x] (recommended) The snapshot of the sync reads the icons: `AddonData.load({includeFavIconUrl: true})` in
    [sync](/addon/src/js/sync/cloud/cloud.js#L130). The thumbnails stay as with an archiving on the device, and the
    requirement and [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §5 get the reservation: the thumbnail the cache
    already holds.
    - The cache goes into the session only for a value it has not read yet: the extra read is one per tab that appeared
      after the start.
    - Reading the thumbnails this way is expensive. The start does not read them, so the first sync after every start would
      read the thumbnail of every tab, and then every sync would carry them all in the snapshot.
    - What is edited: one line in `cloud.js`, a test, decision 7 with its "Rejected" about the read from the session, the
      description and a scenario of the requirement about the thumbnail, §5 and §7 of the doc.
    - Decision: done (the developer). The snapshot of the sync reads the icons. A new scenario "An icon the add-on has not
      read yet" of the requirement "A tab without an icon takes the icon of the cloud" and its test. The description and a
      scenario of the requirement "A group the cloud archives keeps what the device holds of its tabs" speak of the
      thumbnail the add-on already holds. What Changes, `design.md` decisions 3 and 7, tasks 2.1–2.3,
      [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §5 and §7. The archiving on the device is corrected too (the
      developer): `archiveToggle` reads the group with the icons and the thumbnails, the price of a one-time action is
      nothing to fear. The probe `sandbox/stable-cloud-upload/archive-toggle-unread-probe.test.js`: the archive has both
      the icon and the thumbnail the cache had not read.
  - [ ] The snapshot reads both the icons and the thumbnails. The requirement about the thumbnail is true without a
    reservation. The price is named above.
  - [ ] Leave the code and correct the texts: decision 7, the requirements and the doc speak of the icon and the thumbnail
    the cache already holds.
- [x] ✅ A loaded tab the browser gave no icon to takes the icon of the cloud anew at every sync with the cloud trusted.
  Found by the check of group 2.
  - The rule of the add-on: the icon from the session of a loaded tab without an icon of the browser is removed at any
    event of the tab ([tabs.js:357](/addon/src/js/tabs.js#L357)).
  - The rule of decision 7 gives the icon of the cloud to any tab without an icon, a loaded one too. One rule puts the
    icon, the other removes it.
  - What comes of it. The taken icon goes away at the first event of the tab: the title, the sound, the status. The next
    sync with the cloud trusted takes it again, marks the group, writes `groups`, goes over its tabs and sends
    `updated.all`. Checked by an agent on the stub: three rounds of three.
  - There is no endless circle: both a new sync with the cloud trusted and an event of the tab are needed. But the phrases
    of decision 7 "the write is a one-time one" and "the next sync does not touch the tab" are not true for such a tab.
  - The developer's example is not affected: the tabs without icons at home are not loaded.

  Choose the way:
  - [x] (recommended) The icon of the cloud is taken only by a tab that is not loaded: a condition that is the reverse of
    the one by which the add-on removes the icon itself. What is edited: the condition in `syncTabs`, a test, decision 7,
    the description of the requirement "A tab without an icon takes the icon of the cloud" and §7 of the doc.
    - Decision: done (the developer), the condition is taken out into one place. A new function `Tabs.keepsSavedFavIcon` in
      [tabs.js](/addon/src/js/tabs.js) says whether a tab keeps the icon the add-on saved: until the browser has loaded it.
      It is called by the handler of the tab events, which removes the icon, and by the merge, which decides whether to
      take the icon of the cloud. A new scenario "A loaded tab without an icon" and its test. What Changes and Impact,
      `design.md` decision 7, tasks 2.1–2.3, [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7.
  - [ ] Leave the code and correct the phrases in decision 7 and in §7 of the doc.
- [x] ✅ The objects inside the values go into the gist and into the backup file unsorted, and for an item of `hotkeys` the
  order of the keys diverges in practice. Decision 1 of `design.md` left them as they are: "they have no list of keys".
  Found by a check of the sorting against the code, after three task groups.
  - An item of `hotkeys`:
    - a new install and the settings page ([createHotkey](/addon/src/options/Options.vue#L632)) give `value`, `action`,
      `groupId`;
    - the migration entry "6" deletes the keys of the former format and appends `value` at the end
      ([migrations-main.js:201](/addon/src/js/migrations-main.js#L201)): it comes out as `action`, `groupId`, `value`;
    - after an update from 5.x the storage, the gist and the backup file hold hotkeys in both orders, mixed.
  - A sub-group: the code of the add-on builds it in two places, [toSubGroup](/addon/src/js/sub-groups.js#L201) and the
    migration entry "6" ([migrations-main.js:746](/addon/src/js/migrations-main.js#L746)), and in both as `id`, `title`,
    `collapsed`, `color`.
  - A value of `containers` is a copy of an object of the browser.
  - `browserSettings`: the keys are put by the settings page, in the order of its schema.
  - There is no circle of uploads from this: the comparison does not see the order of the keys. What suffers is the look
    of the text, the second goal of the change.

  Choose the way:
  - [ ] (recommended) One rule for everything nested: an object inside a value is sorted by the names of the keys. The
    exception "what is not sorted" goes away whole. A hotkey is then `action`, `groupId`, `value`, a sub-group —
    `collapsed`, `color`, `id`, `title`.
  - [x] Lists, as with a group: the order in the text is the same as in the code.
    - Decision: done (the developer), with the developer's corrections:
      - the keys of a hotkey are the keys of the first hotkey of the defaults, `Constants.DEFAULT_OPTIONS.hotkeys[0]`,
        without a new constant;
      - the keys of `browserSettings` stand by their names: their order matters to nobody;
      - a sub-group and a value of `containers` are not sorted: the order of their keys is one as it is.

      What Changes, `design.md` decision 1 and Risks, the description and the scenario "The order of the keys" of the
      requirement of the spec `addon-data`, the scenario "What a sync uploads" of the spec `cloud-sync`, task group 4.
  - [ ] Leave as is.
- [x] ✅ The sorting of the keys lives in a separate module, `addon/src/js/sort-keys.js`, and gives out one function (the
  developer). Found after four task groups.
  - The module was conceived with a function for every part of the data: a group, a tab, the settings. In the end nobody
    sorts a tab and a group separately, and one function for the whole data was left, `SortKeys.addonDataWithTabs`.
  - Two call it, `syncData` and `createBackup`, and both already import [addon-data.js](/addon/src/js/addon-data.js): the
    module that holds the data of the add-on as one object and the passes over it.
  - The move gives no circle of imports: `addon-data.js` is imported only by these two, and it gets one new import,
    `constants.js`, which imports nothing.

  Choose the way:
  - [x] Move the sorting and its lists into `addon-data.js`, delete the module `sort-keys.js`. The call is
    `AddonData.sortKeys(data)`; the name `sort` would read as a sorting of groups or tabs.
    - Decision: done (the developer). The plan is rewritten as if the sorting had lived in `addon-data.js` from the start: a
      task does not move what an earlier one delivered. What Changes and Impact, `design.md` decision 1 and Risks, tasks
      1.1–1.3 and the texts of tasks 1.4, 4.1–4.3. The tests of the sorting moved to the end of
      [addon-data.test.js](/addon/test/addon-data.test.js), the file `sort-keys.test.js` went away. Before the move of the
      code these tests were red: `AddonData.sortKeys is not a function`.
  - [ ] Leave the separate module.
- [x] ✅ A sync with a manual trust in the cloud, when there is no gist, uploads raw tabs of the browser into the gist
  (`BUGS.md` No. 92). Found by the check of group 2, worked out after four task groups.
  - The settings page shows the buttons of trust only as long as it holds the gist
    ([showTrustSyncButtons](/addon/src/options/github-gist.vue#L84)). The gist is deleted on GitHub while the page is open,
    the user presses "trust the cloud". The second path is simpler: change the file name or the token in the fields to ones
    that have no gist and press "trust the cloud" without saving — the buttons look at the loaded gist, while
    [startCloudSync](/addon/src/options/github-gist.vue#L210) saves the fields and starts the sync.
  - [sync](/addon/src/js/sync/cloud/cloud.js#L129) reads the gist, gets "not found" and swallows this error: it means the
    first sync ([cloud.js:192](/addon/src/js/sync/cloud/cloud.js#L192)).
  - The trust is given, and the rule "there is no gist — trust the local data" does not work: it stands only in the branch
    without a given trust ([cloud.js:208](/addon/src/js/sync/cloud/cloud.js#L208)).
  - The data of the cloud is built as a copy of the local data, the groups together with their live tabs
    ([cloud.js:260](/addon/src/js/sync/cloud/cloud.js#L260)). The merge with the cloud trusted sees every tab "on both
    sides" and leaves the tabs of the record as they are. There was no data of the cloud, so the gist is uploaded.
  - The probe `sandbox/stable-cloud-upload/no-gist-trust-cloud-probe.test.js`: with an ordinary first sync the keys of a tab
    in the gist are `url title`, with the cloud trusted — all the fields of a tab of the browser.
  - The design proceeded from a manual trust in the cloud coming only when there is a gist. Now it is possible that by the
    moment of the sync the gist is already gone.
  - The error "the gist is not found" has no text: the key `githubNotFound` is in no locale, and the page would show
    `html:__MSG_githubNotFound__`. This is already how a restore of a revision without a gist answers.

  Choose the way:
  - [ ] (recommended) There is no gist — trust the local data, whatever was asked: the first gist always goes by one
    branch.
  - [x] There is no gist, and the cloud was asked for — the error "the gist is not found", as with a restore of a revision.
    - Decision: done (the developer): the add-on does not choose for the user and does not hide their mistake. The locale
      key `githubNotFound` stands before `githubInvalidGistContent`, only in `en`, `ru` and `uk` (the developer). What
      Changes, Capabilities and Impact, `design.md` decision 8, a new requirement "A sync that is asked to trust the cloud
      needs the cloud" of the spec `cloud-sync`, task group 5.
  - [ ] Clean the copy of the local data at the step "the first gist". A duplicate of the building of a record, and the
    merge of a side with its own copy goes on anyway.
  - [ ] Hide the buttons on the page. The race stays, and the message of the sync accepts a trust from any page.
- [ ] A gist whose file was replaced by hand with an empty JSON value — `null`, `false`, `0`, `""` — the sync takes for
  "there is no data": it builds the data of the cloud as a copy of the local data and uploads it. The gist exists all the
  same, so the sync may go with the cloud trusted, and then tabs with the fields of the browser go into the gist. Found by
  the check of group 5.
  - Decision: not fixed (the developer). The user wiped their data themselves, so that is what they wanted; the common
    condition "there is no data of the cloud" stands there so that the add-on does not break on such a gist. An object,
    even an empty one, and a text that is not JSON do not go by this branch: they stop the sync with the error of incorrect
    data. Written down in [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7.
- [x] ✅ A restore of a revision that has no file of the sync shows a raw `TypeError`.
  [getContent](/addon/src/js/sync/cloud/githubgist.js#L135) reads `truncated` of a file that is not in the revision. Found
  by the check of group 5. This happens when the gist was edited on GitHub by hand: the history of the revisions on the
  settings page is the history of the whole gist, not of the file.

  Choose the way:
  - [x] (recommended) Check the file where it is read, and answer with the error `githubNotFound`: its text, "the backup is
    not found", describes exactly this.
    - Decision: done (the developer). The description and a new scenario "A revision without the file of the sync" of the
      requirement "A sync that is asked to trust the cloud needs the cloud" of the spec `cloud-sync`, What Changes,
      `design.md` decision 8, task group 6.
  - [ ] Catch `TypeError` next to `SyntaxError`. It would catch a defect of the add-on itself too and pass it off as
    incorrect data of the gist.
  - [ ] A new key of an error. Three locales for a meaning that already exists.
- [x] ✅ An outcome the caller considers normal gets into the saved errors: `GithubGist` creates an error for it, and
  `CloudError` writes itself into the log in its constructor, at the level `error`
  ([error.js:30](/addon/src/js/sync/cloud/error.js#L30)). Found while working out No. 92.
  - The first sync without a gist: the sync passes, and the record `githubNotFound` stays.
  - The settings page with a token, but without a gist yet: the same record at every opening of the sync block
    ([github-gist.vue:147](/addon/src/options/github-gist.vue#L147)).
  - An auto sync with an empty token: a record `githubInvalidToken` every period. The sync is on by default, the token is
    empty by default — this is every install where the sync was not set up.
  - "Check the token" with a valid token: GitHub answers 422, [checkToken](/addon/src/js/sync/cloud/githubgist.js#L72)
    considers it a success, but the error is already created and written.
  - There are only 50 saved errors: this noise pushes out the real ones. The user sees no notifications.
  - The probe `sandbox/stable-cloud-upload/expected-refusal-errors-probe.test.js`: the first three cases leave a record; the
    fourth — by the code.

  Choose the way:
  - [x] (recommended) Mark each of these outcomes as expected, `expected`: the record goes at the level `warn`.
    - Decision: taken into the plan (the developer), in two goes. At first "the gist is not found" stayed an error, so that
      a log that was sent showed that there was no gist. Then the developer marked it too: the settings page reads the gist
      of both places the settings of the sync are kept in at every opening of the block, and a place with a token but
      without a gist would give a record every time. What is marked as expected is the answer of the search "there is no
      gist with such a file name"; a refusal to a specific request — the answer 404 of GitHub and a revision without the
      file of the sync — stays an error. A check of a valid token does not create an error. What Changes and Impact,
      `design.md` decision 9, task group 6.
  - [ ] Mark the empty token as expected and create no error at a check of a valid token; leave "the gist is not found" an
    error.
  - [ ] Remove the record from the constructor of `CloudError`. It also picks `warn` for the temporary refusals, and the
    errors of the settings page would no longer be written at all.
- [x] ✅ The cloud archives a group loaded in a window — the hidden tabs of the window without a group stay hidden, and an
  empty tab appears in the window (`BUGS.md` No. 91). Found by a check of the plan, worked out after six task groups.
  - The sync takes a step of its own after the write of the groups: it only unties the window from the group
    ([cloud.js:295](/addon/src/js/sync/cloud/cloud.js#L295)). [unload](/addon/src/js/groups.js#L958) does more: it shows
    the hidden tabs of the window without a group, hides the tabs of the group, updates the menus and tells about the
    unloading.
  - Then the sync closes the tabs of the group. No visible tabs are left in the window, and `Tabs.remove` opens an empty
    one so that the window does not close.
  - The event `unloaded` is not sent by the sync. For the pages `updated.all` is enough, for the plugins it is not:
    [external.js](/addon/src/js/external.js) passes only `unloaded` on to them, and the button of the window in the plugins
    stays from the former group.
  - `unload` cannot be called at this step: the group is already archived in the storage, and `unload` refuses an archived
    group, and it would not find the live tabs of such a group.
  - The probe `sandbox/stable-cloud-upload/sync-vs-archive-toggle-probe.test.js`: after an archiving from the cloud the
    window has a new `about:newtab`, the tabs without a group are hidden; after an archiving on the device they are shown,
    there is no extra tab.

  Choose the way:
  - [ ] Call `Groups.unload` inside the turn of the groups queue, after the merge and before the write of the groups — the
    first recommendation of the assistant. Today it is safe, but if `unload` ever takes the groups queue, the sync will hang
    in its own turn, and the test of this scenario will not fail, it will hang (the developer).
  - [ ] Hide the tabs about to be closed through `Groups.hideTabs` with the active state passed on (the developer). The
    hidden tabs without a group are not shown this way: the active state is passed only to a visible tab, and without one a
    temporary tab is created.
  - [x] (recommended) The first half of `unload` — "the window lets go of the group" — becomes a function of `groups.js`. It
    is called by `unload` itself and by the sync, after the turn of the queue, and the sync sends the event `unloaded`.
    - Decision: done (the developer). What Changes, Capabilities and Impact, `design.md` decision 10, a new requirement "A
      group the cloud archives lets go of its window" of the spec `cloud-sync`, task group 7.
- [x] ✅ The restore of a closed window takes the group off the window itself and does not show its hidden tabs without a
  group: the same symptoms as No. 91, by another path. Found by the check of group 7.
  - Window 2 holds a loaded group and hidden tabs without a group. The user closes window 2, loads the same group in window
    1 and opens the closed window again.
  - [runGrandRestore](/addon/src/js/windows.js#L310) sees that the group is already loaded in another window: it takes it
    off the restored window and creates an empty tab in it. The rule `Groups.releaseWindow` is not called.
  - What the user sees: the restored window has one `about:newtab`, and its tabs without a group are hidden until the next
    start of the add-on. An agent ran this in the stub, confirmed by the code.

  Choose the way:
  - [x] (recommended) Write it into `BUGS.md` and do not touch it in this change: this is the restore of windows, not the
    cloud. After the tabs are shown, the empty tab is created there without a condition, and this has to be solved together,
    with scenarios of its own.
    - Decision: written into `BUGS.md`, No. 94 (the developer). This change does not touch the code of the restore of
      windows.
  - [ ] Call `Groups.releaseWindow` in `runGrandRestore` in this change.
- [x] ✅ The container of a pinned tab does not get into the `containers` of the backup file and is not restored (`BUGS.md`
  No. 85). Worked out after seven task groups.
  - Example: a pinned tab is open in the container Work, no group and not the default group names it.
  - [createBackup](/addon/src/background.js#L1209) appends `pinnedTabs` after
    [AddonData.load](/addon/src/js/addon-data.js#L16), and by that time it has already cleaned the removed containers and
    built `containers`. The pass over the containers of the data,
    [replaceContainerIds](/addon/src/js/addon-data.js#L33), knows only the groups and the default group.
  - There are four symptoms, the condition is one:
    - the file has no description of Work. The probe `sandbox/containers-fixes/probe.test.js`, lines 2: `containers {}`;
    - [restoreBackup](/addon/src/background.js#L1254) collects the needed containers and changes the ids by the same pass,
      without `pinnedTabs`: a description in the file would not have helped. The tab is created with the old id — in a
      temporary container when the profile has no such id, and in somebody else's when another container lies under this
      id;
    - the restore dialog passes `containers` only when the groups or the general settings are picked
      ([getData](/addon/src/options/manage-addon-backup.vue#L116)): with the pinned tabs alone the descriptions do not
      reach the background;
    - a pinned tab open in a removed container goes into the file with its id: the cleaning does not see it. By the code,
      was not run.
  - The fifth symptom of the same assumption, found while working it out: "such a pinned tab is already open" the restore
    decides by the address alone ([background.js:1395](/addon/src/background.js#L1395)). The profile has a pinned tab of
    an address in Work, the backup has it in Work and in Personal — the tab of Personal will not be restored.
  - The design proceeded from three places naming a container: the keys of a group, the tabs of a group and the default
    group. The backup file has a fourth one, `pinnedTabs`.
  - What stays: when another container lies in the profile under an id from the backup, the restore takes it without
    comparing the name ([findExistOrCreateSimilar](/addon/src/js/containers.js#L230)). This is `BUGS.md` No. 80, both for a
    group and for a pinned tab.

  Choose the way:
  - [x] (recommended) One rule: `pinnedTabs` is a part of the data of a backup, and its tabs name a container as the tabs of
    a group do.
    - The pass over the containers of the data in `addon-data.js` knows `pinnedTabs`: the pinned tabs go as a group without
      keys that has only tabs.
    - `AddonData.load` takes the pinned tabs itself when a backup asks it to, before the cleaning and before `containers`.
      The query for the pinned tabs goes away from `createBackup`. The sync does not ask for them. The request is the key
      `withPinnedTabs` of the object `params` (the developer).
    - `restoreBackup` counts the needed containers and changes the ids by one object: the restored groups, the restored
      default group and the pinned tabs of the backup.
    - The dialog passes `containers` always when the file has them: `restoreBackup` creates nothing extra, it takes only
      the ones named by what is restored.
    - A pinned tab is already open when the address and the container match.
    - The price: one query for the pinned tabs per an auto backup that is skipped as empty; the data format does not
      change; a backup made before the edit holds no description and is restored as before.
    - Decision: done (the developer). What Changes, Capabilities and Impact, `design.md` decision 11, two new requirements
      and a changed requirement of the spec `addon-data`, task group 8. After the check of the group the comparison
      "already open" takes the container the tab would open in: a removed container and one the backup does not describe is
      a temporary one. Otherwise the restore added a copy of such a tab.
  - [ ] Count `containers` anew in `createBackup` after the pinned tabs are appended. A second pass over the tabs of all the
    groups, and the cleaning of the removed containers and the restore still do not see the pinned tabs.
  - [ ] Leave as is.
- [x] ✅ A gist with a key `pinnedTabs` written into it by hand is now read by the sync: the pass over the containers of the
  data is common, and after decision 11 it knows `pinnedTabs` in any data, in the data of the cloud too. Found by the check
  of group 8.
  - The add-on does not write such a gist: the pinned tabs do not go into the cloud. It comes out so when a backup file was
    pasted into the file of the gist by hand.
  - The container of such a tab is not described in the gist — every sync fails with `Cannot destructure property 'name' of
    'undefined'`, with any trust ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1219)). A backup made before decision
    11 is exactly one that does not describe the container of a pinned tab.
  - The container is described, and the device does not have it — the sync passes, but rewrites the id inside the
    `pinnedTabs` of the gist and uploads a description of the container without a name, a color and an icon:
    `{"cloud-container-1": {"cookieStoreId": "cloud-container-1"}}`.
  - Before decision 11 the sync did not read the key `pinnedTabs` of the gist and left it as is.
    [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §9 promises this to a key written into the gist by hand, and §1 — to a setting of
    the device written into the gist: "is not read and stays".
  - The probe `sandbox/stable-cloud-upload/gist-pinned-tabs-probe.test.js`: both cases on the stub.

  Choose the way:
  - [ ] The sync gives the pass only what the cloud holds: the groups and the default group. One place,
    [mapDataContainers](/addon/src/js/sync/cloud/cloud.js#L1244): all four passes of the sync go through it. The first
    recommendation of the assistant. The edit is a spot one: the object of the gist goes whole through the migration entries
    and the sorting of the keys as well, and the next code that reads a key by its name will stumble the same way (the
    developer).
  - [x] A rule at the entry of the gist: after the migration and the check of the keys of the format, everything that is not
    a key of the cloud waits aside and comes back before the upload, as the stub records of the groups do. The merge and
    everything it calls see only the data of the cloud.
    - Decision: done (the developer). What Changes, Capabilities and Impact, `design.md` decision 12, a new requirement "A
      key that is not of the cloud takes no part in a sync" of the spec `cloud-sync`, task group 9.
  - [ ] Leave as is: the gist was edited by hand, and the add-on does not defend itself against data the user corrupted. The
    same raw `TypeError` was given by entry 90 of `BUGS.md`, now removed. Add the case to that entry.
- [x] ✅ What the gist holds was determined by the sync itself: the list of the keys of the cloud stood in `cloud.js`, as
  `CLOUD_DATA_KEYS` with `containers` appended (the developer). Found after nine task groups.
  - By this list the rule of decision 12 tells a key of the cloud from a foreign one.
  - `containers` the add-on writes into every gist, as an empty object too: in the first gist
    ([cloud.js:263](/addon/src/js/sync/cloud/cloud.js#L263)) and at the end of every merge
    ([syncContainers](/addon/src/js/sync/cloud/cloud.js#L1173)).
  - The check of the keys of the format did not ask for `containers`. A gist of the format of the add-on without it passed
    as long as no group named a container ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1219) puts an empty object in
    its place), and otherwise made the sync fail with a raw `TypeError`.

  Choose the way:
  - [ ] Write `containers` into `CLOUD_DATA_KEYS` (the developer, rejected after working it out). The constant is the keys
    of the data in the cloud, and `containers` is not a part of the data ([DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1, the
    spec `addon-data`); the first gist would take this key from the local data, which does not have it.
  - [x] A new constant `CLOUD_KEYS` in [constants.js](/addon/src/js/constants.js): `CLOUD_DATA_KEYS` and `containers`. It is
    taken both by the rule of decision 12 and by the check of the keys of the format: a gist of the format of the add-on
    without `containers` stops the sync with the error of incorrect data.
    - Decision: done (the developer): since `containers` is always written, it must always be there. What Changes and
      Capabilities, `design.md` decision 12, a new requirement "The cloud holds its containers" of the spec `cloud-sync`,
      the tasks of group 9. The key is asked of a gist of any format (the developer): the putting of an empty object in its
      place in `mapContainers` went away.
- [x] ✅ In IceCat every sync fails: the merge asks the browser for the name of the default container, while the data is
  already translated to the name of the cloud (`BUGS.md` No. 89). Worked out after nine task groups.
  - In the cloud the default container is called `firefox-default`. The sync translates the local data to this name before
    the merge ([cloud.js:243](/addon/src/js/sync/cloud/cloud.js#L243)) and back after it.
  - The map of the containers in [mapDataContainers](/addon/src/js/sync/cloud/cloud.js#L1244) holds the name of the browser,
    in IceCat it is `icecat-default`. The id `firefox-default` of the data is not found in the map, and the sync fails with
    `mapMissingCookieStoreIdFunc is not a function`. The probe `sandbox/stable-cloud-upload/icecat-sync-probe.test.js`.
  - The second place with the same condition, found while working it out: the matching of the tabs,
    [matchTabs](/addon/src/js/sync/cloud/cloud.js#L537), takes a tab without a container for a tab of `icecat-default`. A
    tab of the gist would not match the same local one. By the code, was not run.
  - The design proceeded from the browser and the cloud having one name of the default container. In IceCat they are
    different.

  Choose the way:
  - [ ] Replace the name of the browser with `Constants.DEFAULT_COOKIE_STORE_ID_FIREFOX` in the two places — the first
    proposal of the assistant. The name speaks of the browser and not of the role, and the next place in the merge would
    make the same mistake.
  - [x] Say explicitly what the default container means for the cloud: a constant of the module
    `CLOUD_DEFAULT_COOKIE_STORE_ID` in [cloud.js](/addon/src/js/sync/cloud/cloud.js), and the merge takes only it.
    - Decision: done (the developer), and wider. The cloud has a name of its own for the default container,
      `cloud-container-default`: with the name of Firefox a mix-up of the names is not seen in the tests under Firefox. Any
      name of the default container becomes the name of the cloud in one place, `mapDataContainers`, for the local data and
      for the gist; the separate translation of the local data before the merge went away. What Changes and Capabilities,
      `design.md` decision 13, a new requirement "The default container has one name in the cloud" of the spec `cloud-sync`,
      task group 10. The names of IceCat are measured by a new round [round-51.js](/test-addon/tests/round-51.js) in IceCat
      153.9.0: a tab without a container is in `icecat-default`, the containers are `icecat-container-N`, `tabs.create` with
      `firefox-default` is rejected ([BEHAVIOR-CREATE-TABS.md](/docs/BEHAVIOR-CREATE-TABS.md) §73).
- [x] ✅ A group the cloud removes is saved with the container names of the merge and after the undo of the removal comes
  back without its container. Found by the check of group 10.
  - Before the merge the containers of all the local groups are translated to the names of the merge: an ordinary container —
    to `mapped-container-N`, the default container — to the name of the cloud.
  - The group being removed the merge puts separately, into `changes.local.groupsToRemove`
    ([cloud.js:900](/addon/src/js/sync/cloud/cloud.js#L900)). The translation back went only over the groups that are left
    ([syncContainers](/addon/src/js/sync/cloud/cloud.js#L1190)).
  - The group was written into the storage with the names of the merge
    ([cloud.js:291](/addon/src/js/sync/cloud/cloud.js#L291)), from there `Groups.remove` took it and put it into the record
    of the undo.
  - After "Undo the removal": a group with a container was left without it and with empty lists of containers — it was so
    before this change too; a group without a container came back with `cloud-container-default` — new, from the cloud's own
    name.
  - The probe `sandbox/stable-cloud-upload/removed-group-containers-probe.test.js`.
  - The design proceeded from all the local groups the sync saves lying in `localData.groups`.

  Choose the way:
  - [x] (recommended) The translation back goes over all the groups the sync saves: the ones that are left and the ones
    being removed.
    - Decision: done (the developer): `syncContainers` gets `changes` whole and takes the groups being removed from it
      itself. What Changes and Capabilities, `design.md` decision 13, a new requirement "A group the cloud removes keeps its
      containers" of the spec `cloud-sync`, task 10.4.
  - [ ] Leave as is.
