# Tasks

Common for the groups:

- The work goes one group at a time: the assistant does the tasks of one group and stops, the next group it starts
  after the word of the developer. This is stronger than the instruction of `operations.apply.guidance` in
  [config.yaml](/openspec/config.yaml) to go through the groups without stopping.
- In a task with tests the tests by the scenarios of the specs are written first, then the code (decision 4 of
  `design.md`). A test of a new behaviour fails before the code, and fails because the behaviour is not there yet. One that
  is green before the code is worked out before the code. Under the task it is written which tests were red. A test is
  edited after the code only if the test itself was wrong.
- `npm run test` is green by the end of each group.
- Before the start of a group the findings of `proposal.md` that change its tasks are decided.

## 1. The comparison by content, the order of the keys at the ways out

Decisions 1 and 5 of `design.md`.

- [x] 1.1 Tests, before the code:
  - [addon-data.test.js](/addon/test/addon-data.test.js) — four scenarios of the requirement "A backup file holds its keys
    in one order" of the spec `addon-data`; a scenario with a table is a test per row of the table. The default group, of at
    least two keys, a group and a group with the key `testKey` the test puts into the storage before the start of the
    background, with the keys in the reverse order: one created by the add-on already stands in order, and a test on it is
    green without the sorting. The host for the scenario "A backup through the host" is `profile.host` of the browser stub,
    the auto backup is started by the alarm. Without these conditions there will be no message to the host:
    - a start with the permission `nativeMessaging`: without it the start switches the place of the backup to the downloads;
    - the handler `profile.host` stands before the start of the background and answers with the version of the host to
      `get-version` and `{ok: true}` to `save-backup`;
    - a group that is not archived has a live tab: an auto backup without such tabs is skipped;
    - the time of the last auto backup is in the past, so that the alarm works;
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js) — six scenarios of the requirement "The cloud is uploaded only when
    its data differs" of the spec `cloud-sync`; "A setting whose value holds its keys in another order" — a test each for
    the cloud trusted and for the local data trusted. Another order of the keys of a record and of an item of `hotkeys` the
    test makes itself, by a write into the gist from [github-gist-prop.js](/addon/test/github-gist-prop.js); the scenarios
    with a gist `5.3` go on the teaching entries [migration-entries-prop.js](/addon/test/migration-entries-prop.js):
    `toOldFormat` knows the formats `3.0`, `4.0` and `5.0`, so the test takes data of the format `5.0` and puts
    `version: '5.3'` on it itself;
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js) — three scenarios of the requirement "A list of containers is
    synced with its order" of the spec `cloud-sync`; "The list of the default group in another order" — a test each for the
    cloud trusted and for the local data trusted. Another order and one more container in the list the test makes itself, by
    a write into the gist. In "One more container in the cloud" the container the local list does not have is created on the
    device first: otherwise the test is green without the edit;
  - a new [utils.test.js](/addon/test/utils.test.js) — `Utils.isDeepEqual`, without scenarios: primitives; objects with the
    keys in another order are equal, at any depth; a key with the value `undefined` is equal to the absence of the key;
    arrays with the same elements in another order are not equal; an array and an object are not equal; `null` is equal only
    to `null`;
  - at the end of [addon-data.test.js](/addon/test/addon-data.test.js), without scenarios, the tests of `AddonData.sortKeys`:
    the function returns the same object; the known keys stand by the list, the unknown ones after them by the name; an
    object in the right order gets not a single write, a frozen one does not throw; what is sorted is the top level, the
    default group, the groups and their tabs; a record of the gist without tabs, `{id, uploadToCloud: false}`; a guard test:
    a frozen tab from `Tabs.prepareForSaveTab` with all the fields goes through without a single write; its source gives a
    value for any key, and a key `!` is appended at its end.

  [addon/test/README.md](/addon/test/README.md): the new test file `utils.test.js` and the tests of the sorting at the end
  of `addon-data.test.js`. Check: a run before the code. Green are only the row of the table about a saved tab and "A record
  whose keys stand in another order" with the cloud trusted, the rest are red.

  The run before the code:
  - [addon-data.test.js](/addon/test/addon-data.test.js), red: "The order of the keys: the data", "The order of
    the keys: a group, the default group", "A group of the storage in another order", "A key that is not of the
    format", "A backup through the host". Green: "The order of the keys: a saved tab";
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js), red: "A record whose keys stand in another order: the
    local data trusted", "A setting whose value holds its keys in another order", both tests, "The sync after the one
    that migrated the cloud", "What a sync uploads", "What a trust-cloud sync uploads", "A key the merge added", "The
    same containers in another order", "One more container in the cloud", "The list of the default group in another
    order", both tests. Green: "A record whose keys stand in another order: the cloud trusted";
  - [utils.test.js](/addon/test/utils.test.js) and the tests of `AddonData.sortKeys`: all red, the functions are not there
    yet.
- [x] 1.2 Code:
  - [addon-data.js](/addon/src/js/addon-data.js): a new function `sortKeys` and its lists — `DATA_KEYS` with
    `containers`, the keys of the constant `NEW_GROUP`, `TAB_KEYS` in the order of the
    assignments of [prepareForSaveTab](/addon/src/js/tabs.js#L2010). The function sorts in place and returns the same
    object, an unknown key it puts after the known ones by its name, an object in the right order it does not touch. The
    header of the module names the sorting and `DESIGN-DATA.md`;
  - [constants.js](/addon/src/js/constants.js): a new constant `NEW_GROUP` — the literal of a group from
    [Groups.create](/addon/src/js/groups.js#L414), the keys in the same order;
    [groups.js](/addon/src/js/groups.js): `Groups.create` starts a group from a copy of the constant;
  - [utils.js](/addon/src/js/utils.js): a new function `isDeepEqual` — equality of values as data: the keys of an object
    in any order, a key without a value is no key, an array by the order of its elements. It stands next to
    [isEqualPrimitiveArrays](/addon/src/js/utils.js#L83);
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js): all the comparisons of the merge go through `Utils.isDeepEqual` — the
    comparison of the records in
    [syncGroups](/addon/src/js/sync/cloud/cloud.js#L484) ([cloud.js:639](/addon/src/js/sync/cloud/cloud.js#L639)),
    the settings in [syncOptions](/addon/src/js/sync/cloud/cloud.js#L1095), the keys of a group, the sub-groups and the links
    of the tabs. The own `isEqual` of the module goes away;
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js): the comment above the tests "a record of a group that lost its
    last key by hand…" no longer speaks of a comparison of the records by text; the tests themselves do not change;
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js): at the end of [syncData](/addon/src/js/sync/cloud/cloud.js#L410), after
    `syncContainers`, — `AddonData.sortKeys(cloudData)`, without a condition. The local side is not sorted;
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js): in [assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1036)
    both sortings of the lists go away — the values are compared as they are, a list is taken as a copy (decision 5);
  - [background.js](/addon/src/background.js): in [createBackup](/addon/src/background.js#L1204) after the loop over the
    groups and before `if (isAutoBackup)` — `AddonData.sortKeys(data)`;
  - [tabs.js](/addon/src/js/tabs.js): only the comments about the place of `openerOffset` at
    [prepareForSaveTab](/addon/src/js/tabs.js#L2010) and at [withOffsets](/addon/src/js/tabs.js#L862) — they name the list
    `TAB_KEYS` in `addon-data.js`, and not the comparison of the cloud.

  Check: `node --check`; the tests of task 1.1 are green; `npm run test`; the probes
  `sandbox/settings-module/key-order-ping-pong-probe.test.js` and
  `sandbox/settings-module/second-sync-upload-probe.test.js` print uploads `1 → 1 → 1 → 1` and `1 → 2 → 2 → 2`;
  `SRC=../addon/src/ node --test sandbox/stable-cloud-upload/list-order-probe.test.js` prints `uploads 1` in every
  line; `SRC=../addon/src/ node --test sandbox/stable-cloud-upload/key-order-probe.test.js` prints `uploads 1` in
  all the lines but the last one, in the last one — `uploads 2` and the first key of the record `id`;
  `rg "AddonData\.sortKeys" addon/src` finds calls only in `cloud.js` and `background.js`;
  `rg "sort-keys|SortKeys" addon docs` and `rg "JSON.stringify" addon/src/js/sync/cloud/cloud.js` find nothing.
- [x] 1.3 Docs:
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md): what leaves the add-on is sorted — the rule and what it is for, the three lists
    and a key that is not in a list, in which module the sorting lives, the two places of the call, why the storage and the
    local side of a sync are not sorted, what is not sorted;
  - [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §6 and §7: the gist holds the keys in one order; the merge
    compares values by content, the order of the keys is no difference for it; the comparison of the records with the local
    data trusted is the last line of defence, when no mark has worked; `syncData` always gives the data of the cloud in order
    and why without a condition; a gist with the same data in another
    order is not uploaded; the list of containers of a group and of the default group is a value of a key: another order is
    another value, the side that is not trusted takes the list of the trusted one in its order, and why after one sync the
    order on the devices is one.

  Check: the docs have no names of local variables and no line numbers.
- [x] 1.4 The check of the group by an agent, read-only: the code, the tests and the docs against decisions 1 and 5 and the
  specs. Every finding the assistant checks again against the code and edits itself. Check: under the task it is written
  what was confirmed.

  The outcome of the check. No findings in the code. Three were confirmed, all in the texts, corrected:
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §9 said "nothing in the add-on tells data apart by the order of the keys". The
    storage and the pages still compare by text, this is group 3. The phrase is narrowed to the merge of a sync;
  - [addon/test/README.md](/addon/test/README.md) said that the sync, the storage and the pages compare through
    `Utils.isDeepEqual`. Now only `cloud.js` calls it. Corrected;
  - the guard test of the lists does not catch every divergence: a key that is not in the list and stands last in the code,
    and a new key of a saved tab that is not in the tab of the test itself, it does not see. §9 now says what exactly
    it guards. The same phrase of decision 1 and Risks of `design.md` is a finding of `proposal.md`.

  Made more exact in passing: "the same data gives the same text" does not apply to the objects inside a value (an item of
  `hotkeys`, a sub-group) — the reservation is added in §9 and in §6 of
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md).

  Not confirmed: [utils.js](/addon/src/js/utils.js) is not a module shared with the plugins — `plugins/modules/utils.js` is
  the plugins' own module with the same name ([DESIGN-LISTENERS.md](/docs/DESIGN-LISTENERS.md) §4).

  Checked and matched: the contract of `isDeepEqual` and the same answers the text gave, for the data at the places of the
  call; the list `TAB_KEYS` against `prepareForSaveTab`; both places of the sorting do not touch objects shared with the
  local side; `assignGroupKeys` with both trusts; there are no leftovers of the comparison by text in `cloud.js`;
  every scenario of the three requirements has a test with its name, and without the code these tests fail.

- The user's check:
  - `npm run test` — all the tests are green;
  - an ordinary sync of two profiles passes, as before;
  - in the gist move two keys of the record of a group by hand, run a sync on the profile — the gist is not uploaded: the
    network panel of the background has no `PATCH` request to `api.github.com`, the gist has no new revision. Change the
    title of the group on the profile and run a sync — in the gist the keys of the record stand as those of a new group;
  - two profiles after a sync, a group has two containers ticked for catching tabs. On the first profile untick one
    and save, tick it back and save: the order of the list is another one. A sync on the first — the gist has a new
    revision. A sync on the second, then one more sync on each — there are no new revisions;
  - save a backup: in the file `version` and `groups` go first, the keys of a group stand as those of a new group, the first
    key of a tab is `url`;
  - an auto backup through the host: the same order in the file, `id` stands last.

## 2. The title and the icon of a tab

Decisions 2, 3 and 7 of `design.md`.

- [x] 2.1 Tests, before the code, in [cloud-sync.test.js](/addon/test/cloud-sync.test.js): the scenarios of the
  requirements "The title and the icon of a tab are no difference", "An archived tab takes the title and the icon of the
  cloud", "A tab without an icon takes the icon of the cloud" and "A group the cloud archives keeps what the device holds of
  its tabs" of the spec `cloud-sync`.
  "Another title of a tab" — a test each for a live and for an archived group. The other device is played by the test: it
  edits the title or the icon of a tab in the gist. A sync that trusts the local data the test calls explicitly,
  `sync(Cloud.TRUST_LOCAL)`, right after the edit of the gist: a sync that trusts the cloud before it would remove the
  difference itself — it would create a tab with the address of the cloud, and to an archived tab give the title of the
  cloud. Whether there was an upload is told by the counter of [github-gist-prop.js](/addon/test/github-gist-prop.js).
  The icon to a live tab the test gives through `Cache.setTabFavIcon`. In the three scenarios "A group the cloud archives…"
  the group is live locally, "the icons of tabs" are off, and the record in the gist the test makes archived itself. For the
  thumbnail the test turns on the setting `showTabsWithThumbnailsInManageGroups` and gives the tab a thumbnail through
  `Cache.setTabThumbnail`. What icon the device holds of a live tab the test reads through `Groups.load` with
  `includeFavIconUrl`.

  Check: a run before the code. Red — "Another title of a tab", both tests, "Another icon of a tab", "The icons are synced
  on another device only", "The title of an archived tab", the three scenarios "A group the cloud archives…": takes the icon
  of the cloud, keeps the icons of its tabs, keeps the thumbnails of its tabs, and also "A tab without an icon" and "The
  sync after the icon is taken". The rest are green: they guard that a real difference does not hide and that the own icon
  of a tab is not overwritten.

  The run before the code: the red and the green ones — exactly as named above. Ten red, seven green: "The icons are turned
  on", "A tab of the cloud without a title", "A real change carries the titles", "Another address under the same
  title", "An archived tab without an icon in the cloud", "A live tab keeps its title", "A tab with an icon of its
  own".

  After the check of the group, by two findings of `proposal.md`: the tests "A loaded tab without an icon" and "An icon the
  add-on has not read yet". A tab the browser has not loaded the test creates with `discarded: true`; an icon the cache has
  not read it gets through `Cache.forgetTab`. They were written together with the edit, before it they were not run as
  tests: the first behaviour before the edit was shown by the former green "A tab without an icon" on a loaded tab, the
  second — by the probe `sandbox/stable-cloud-upload/unread-icon-probe.test.js`.
- [x] 2.2 Code in [cloud.js](/addon/src/js/sync/cloud/cloud.js):
  - [syncGroups](/addon/src/js/sync/cloud/cloud.js#L469), the branch that trusts the local data: the left operand of the
    comparison ([cloud.js:624](/addon/src/js/sync/cloud/cloud.js#L624)) is a copy of the records, where a tab got the title
    and the icon of the tab of the gist with the same number, if it has them; the copy is compared with the records of the
    gist. The records themselves are uploaded;
  - [syncTabs](/addon/src/js/sync/cloud/cloud.js#L677), next to the `lastAccessed` of a matched tab: the record of the group
    in the gist is archived — the local tab takes its title and icon when they are there and differ, the group is marked in
    `changes.local.groupIds`;
  - `prepareForSaveTabs` in [syncGroups](/addon/src/js/sync/cloud/cloud.js#L484): the local side is built with the
    icon always and with the thumbnail, `syncTabFavIcons` decides only about the record of the cloud, the thumbnail does not
    go into it. The comment above the condition calls the setting a setting of the device: at present it says that the
    setting is synced and equal to the cloud;
  - [syncTabs](/addon/src/js/sync/cloud/cloud.js#L690), in the same place: the record of the group in the gist is not
    archived, a matched tab has no icon the add-on can show, the browser has not loaded it, and the gist has an icon — the
    tab takes it, the group is marked in `changes.local.groupIds` (decision 7);
  - [tabs.js](/addon/src/js/tabs.js): a new function `keepsSavedFavIcon` — whether a tab keeps the icon the add-on
    saved. It is called by the handler of the tab events ([tabs.js:357](/addon/src/js/tabs.js#L357)) and by `syncTabs`;
  - [sync](/addon/src/js/sync/cloud/cloud.js#L129): the snapshot reads the tabs together with the icons,
    `AddonData.load({includeFavIconUrl: true})`;
  - [groups.js](/addon/src/js/groups.js): [archiveToggle](/addon/src/js/groups.js#L1014) takes the group through `load` with
    the parameters `includeFavIconUrl` and `includeThumbnail`. The test is a new
    [groups.test.js](/addon/test/groups.test.js), without a scenario: the icon and the thumbnail the cache has not read
    lie in the storage after the archiving. Without the edit it is red;
  - [sync](/addon/src/js/sync/cloud/cloud.js#L129), where the sub-groups are written into the sessions of the tabs
    ([cloud.js:338](/addon/src/js/sync/cloud/cloud.js#L338)): the icon is written to a tab whose icon the cache does not hold
    yet;
  - [cache.js](/addon/src/js/cache.js): a new read of the icon of a tab, `getTabFavIcon`, next to
    [getTabSubGroupId](/addon/src/js/cache.js#L264).

  Check: `node --check`; the tests of task 2.1 are green; `npm run test`;
  `SRC=../addon/src/ node --test sandbox/sort-review/title-circle-2-probe.test.js` prints `1 -> 1 -> 1 -> 1` in the first
  four lines, and in the line "icons from the cloud" the tab that is not loaded and was there has the icon of the gist.
- [x] 2.3 Docs: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §5 — an archived tab takes from the cloud, besides
  `lastAccessed`, the title and the icon; a group the cloud archives or unarchives is built locally with the
  icons and the thumbnails the cache already holds, and "the icons of tabs" decide only what goes into the gist; §7 —
  the title and the icon of a tab do not change the cloud, why, and when they get into the gist; a tab that is not loaded and
  has no icon of its own takes the icon of the cloud, its group counts as changed, and how the sync knows that there is no
  own icon. `BUGS.md`: the part of entry 61 about the circle of uploads goes away after the confirmation of the developer.
  Check: the doc has no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 2.4 The check of the group by an agent, read-only: the code, the tests and the docs against decisions 2, 3 and 7 and
  the spec. Every finding the assistant checks again against the code and edits itself. Check: under the task it is written
  what was confirmed.

  The outcome of the check. Two findings were confirmed, both changed decision 7. The developer chose the way in
  `proposal.md`, done:
  - the sync judged about the icon and the thumbnail by the cache, and the cache might not have read them from the session:
    the own icon of a tab of a window opened again was overwritten by the icon of the cloud. The snapshot of the sync now
    reads the icons; about the thumbnail the requirement and the doc speak with a reservation;
  - a loaded tab without an icon of the browser took the icon of the cloud anew at every sync with the cloud trusted. Now
    the icon of the cloud is taken only by a tab that is not loaded, the condition is one for the handler of the events and
    for the merge.

  Corrected at once: a line of the header of [cloud-sync.test.js](/addon/test/cloud-sync.test.js) longer than 120
  characters.

  Checked and matched: the pair of tabs by the number in the copy for the comparison, the stubs and the groups without tabs
  do not make it fail, the records themselves are uploaded; the four combinations of the archive in `syncTabs`, the group is
  marked only when something is taken; the icon and the thumbnail do not get into the record of the cloud with "the icons of
  tabs" off; the write of the icon in `sync` does not touch a tab whose icon the cache holds; the next sync after a taken
  icon uploads nothing with "the icons of tabs" on and off; every scenario of the four requirements has a test with its
  name.

- The user's check:
  - `npm run test` — all the tests are green;
  - two profiles, one group with a tab of a site where one profile is signed in and the other is not: the titles are
    different. A sync on each in turn, two or three rounds, — the gist has no new revisions;
  - between the syncs rename the group on one profile — the name was not rolled back and reached the second one;
  - turn on "the icons of tabs" and press the sync at once — the icons are in the gist;
  - after that a sync on the second profile, where the same tabs are not loaded and have no icons, — in the popup of the
    second profile the icons appeared for them, and an open popup showed them without a restart;
  - archive a group with such a tab on one profile, a sync on both — both have one title in the archive;
  - on the first profile "the icons of tabs" are on, on the second they are off. Archive the group on the first, a sync on
    both — in the manager of the second profile the tabs of the archive have icons;
  - on the second profile the thumbnails are on in the manager, the tabs of the group have them. Archive this group on the
    first profile, a sync on both — in the archive of the second profile the thumbnails of the tabs are in place, the gist
    does not have them.

## 3. The other comparisons by content

Decision 6 of `design.md`. The function `Utils.isDeepEqual` and its tests are delivered by group 1.

- [x] 3.1 A test, before the code, in [storage.test.js](/addon/test/storage.test.js): the scenario "An object written again
  with its keys in another order is skipped" of the requirement "A skip-equal subscriber gets only real changes" of the spec
  `storage`. Check: a run before the code, the test is red: the subscriber with `skipEqual` is called.

  The run before the code: the test is red, the subscriber with `skipEqual` got `changed.hotkeys`.
- [x] 3.2 Code:
  - [storage.js](/addon/src/js/storage.js): [isValueChanged](/addon/src/js/storage.js#L138) compares the former and
    the new value through `Utils.isDeepEqual`;
  - [options.mixin.js](/addon/src/js/mixins/options.mixin.js): [optionsWatch](/addon/src/js/mixins/options.mixin.js#L42)
    compares the shown and the saved value through it too, by one call;
  - [Options.vue](/addon/src/options/Options.vue): both watchers of the hotkeys
    ([Options.vue:252](/addon/src/options/Options.vue#L252)) compare the draft and the saved list through it too.

  Check: `node --check` for the `.js` files; the test of task 3.1 is green; `npm run test`;
  `rg "JSON.stringify" addon/src/js/storage.js addon/src/js/mixins/options.mixin.js addon/src/options/Options.vue` finds
  nothing.
- [x] 3.3 Docs: [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §2 — an object is compared by content, the order of its
  keys is no content. Check: the doc has no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 3.4 The check of the group by an agent, read-only: the code, the test and the doc against decision 6 and the spec
  `storage`. Every finding the assistant checks again against the code and edits itself. Check: under the task it is written
  what was confirmed.

  The outcome of the check. There are no findings in the group.

  Checked and matched: there are no values in the three places for which `Utils.isDeepEqual` answers otherwise than the
  text — `NaN`, `undefined` inside an array and `Date` do not get there; the import of `utils.js` in `storage.js` gives no
  circle; `added` and `removed` are always a change, the batch events with `skipEqual` carry only the changed keys; nobody
  relies on a write that only moved the keys: there is one subscriber with `skipEqual`, the mirror of the settings;
  the watchers of the pages give no new circle, no missed and no double save; the test is named by the scenario and fails
  without the code; the pages were checked by reading, they were not run in the browser.

- The user's check:
  - `npm run test` — all the tests are green;
  - on the settings page change a hotkey and add a new one — both were saved, they are in place after a reload of the page;
  - start a new hotkey and do not finish the line — nothing was saved, the others are in place;
  - open two settings pages, on one change the theme and any tick — the second one showed the same.

## 4. The order of the keys inside the values

Decision 1 of `design.md`, the finding of `proposal.md` about the objects inside the values.

- [x] 4.1 Tests, before the code:
  - the tests of `AddonData.sortKeys` at the end of [addon-data.test.js](/addon/test/addon-data.test.js), without scenarios:
    an item of `hotkeys` with the keys in the reverse order becomes `value`, `action`, `groupId`, an unknown key after them
    by its name; the keys of `browserSettings` stand by their names; data where they already stand in order, frozen, goes
    through without a write. The tests that build the data themselves, without the settings, get `hotkeys` and
    `browserSettings`: the function expects them as it expects `defaultGroupProps`;
  - [addon-data.test.js](/addon/test/addon-data.test.js) — two new rows of the table of the scenario "The order of the keys"
    of the requirement "A backup file holds its keys in one order" of the spec `addon-data`, a test per row: an item of
    `hotkeys` and `browserSettings`. Both values the test puts into the storage before the start of the background, with the
    keys in the reverse order; `browserSettings` has at least two keys;
  - [cloud-sync.test.js](/addon/test/cloud-sync.test.js) — the scenario "What a sync uploads" of the requirement "The cloud
    is uploaded only when its data differs" of the spec `cloud-sync`: the storage also holds an item of `hotkeys` and
    `browserSettings` with the keys in the reverse order, the test looks at them in the gist.

  Check: a run before the code. Red — the new test of the sorting, the two new tests of the rows of the table and "What a
  sync uploads". The tests of the sorting to which two keys of the data were added are green before the code too.

  The run before the code: red — exactly these four, and at the check of the order of the keys: the hotkey came as
  `groupId`, `action`, `value`, and `browserSettings` — as `verticalTabs`, `newTabPosition`. The other tests are green.
- [x] 4.2 Code in [addon-data.js](/addon/src/js/addon-data.js): the list of the keys of a hotkey, `HOTKEY_KEYS`, — the keys
  of `Constants.DEFAULT_OPTIONS.hotkeys[0]`; `sortKeys` sorts each item of `data.hotkeys` by this list and
  `data.browserSettings` by the names of the keys: the inner function that sorts one object sorts by the names when there is
  no list.

  Check: `node --check`; the tests of task 4.1 are green; `npm run test`.
- [x] 4.3 Docs:
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §9: the fourth list — the keys of an item of `hotkeys` and where it comes from;
    the keys of `browserSettings` stand by their names; "what is not sorted" — a sub-group and a value of `containers`, and
    why the order of their keys is one as it is;
  - [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §6: the line about the order of the keys of the gist names an
    item of `hotkeys` and `browserSettings` among what stands in order, and as unsorted — a sub-group and a value of
    `containers`;
  - [addon/test/README.md](/addon/test/README.md), if the line about the tests of the sorting lists what they check.
    Was not needed: the line names the order of the keys and the guard test of a tab.

  Check: the docs have no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 4.4 The check of the group by an agent, read-only: the code, the tests and the docs against decision 1 and the specs.
  Every finding the assistant checks again against the code and edits itself. Check: under the task it is written what was
  confirmed.

  The outcome of the check. No findings in the code and in the tests. One was confirmed, in the text, corrected:
  [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §9 named the mirror of a window as the place where a sub-group is built, while the
  function that builds it is also called by the move of tabs between groups. Now the doc names one function of
  `sub-groups.js`; the order of the keys is the same, the conclusion "there is no need to sort" stays.

  Checked and matched: `hotkeys` and `browserSettings` are in the data at every call of the sorting — the first gist, a gist
  of the format of the add-on, a migrated gist, a restore of a revision, a backup; the sorting in place does not affect the
  mirror of the settings and the local side of a sync; the order of the keys of a hotkey after the migration entry "6" is
  indeed another one; a sub-group is built by one function and the migration entry, the rest of the code copies it; a value
  of `containers` is a copy of an object of the browser; every new row of the table has a test with its name, and without the
  code these tests fail.

- The user's check:
  - `npm run test` — all the tests are green;
  - on a profile updated from 5.x, or after a move of the keys of a hotkey in the storage through the console of the add-on
    and a reload of the add-on (without it the background keeps the former order: a write with the same content is no change
    for it), save a backup — in the file the keys of every hotkey stand as `value`, `action`, `groupId`;
  - change any setting and run a sync — in the gist the hotkeys have the same order, and the keys of `browserSettings` stand
    by their names.

## 5. A trust in the cloud without a gist

Decision 8 of `design.md`, the finding of `proposal.md` about a sync with a manual trust in the cloud without a gist.

- [x] 5.1 Tests, before the code, in [cloud-sync.test.js](/addon/test/cloud-sync.test.js): two scenarios of the requirement
  "A sync that is asked to trust the cloud needs the cloud" of the spec `cloud-sync`. The sync the test calls right after the
  start, there is no gist yet. The error the test reads in the result of the sync: its key and text, the text it compares
  with the locale `en`. That nothing was uploaded is told by the counter of
  [github-gist-prop.js](/addon/test/github-gist-prop.js), that nothing was written locally — by the writes into the storage
  since the beginning of the sync. To the group of the second scenario the test gives two open tabs.

  Check: a run before the code. Red — "The cloud is trusted and there is no gist": the sync passes and creates a gist.
  Green — "The local data is trusted and there is no gist".

  The run before the code: the red and the green one — as named. The red one got the result of the sync `ok: true` without
  an error.
- [x] 5.2 Code:
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js), [sync](/addon/src/js/sync/cloud/cloud.js#L129): the error "the gist is
    not found" at the read of the gist is swallowed only when the trust is not the cloud
    ([cloud.js:192](/addon/src/js/sync/cloud/cloud.js#L192)); the condition names both cases explicitly, a restore of a
    revision and a trust in the cloud;
  - the locales [en](/addon/src/_locales/en/messages.json), [ru](/addon/src/_locales/ru/messages.json) and
    [uk](/addon/src/_locales/uk/messages.json): a new key `githubNotFound` before `githubInvalidGistContent`.

  Check: `node --check`; the tests of task 5.1 are green; `npm run test`;
  `node --test sandbox/stable-cloud-upload/no-gist-trust-cloud-probe.test.js` with the cloud trusted prints that the sync
  did not pass.
- [x] 5.3 Docs: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §1, the line about the trust, — a manual trust in the
  cloud without a gist answers with an error; §7, the kinds of a refusal, — when "there is no gist" happens; §7, the data of
  the gist, — a gist whose file holds an empty JSON value is "there is no data" for the sync (the developer). `BUGS.md`:
  entry 92 is removed after the confirmation of the developer. Check: the doc has no names of local variables and no line
  numbers; `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 5.4 The check of the group by an agent, read-only: the code, the tests and the docs against decision 8 and the spec.
  Every finding the assistant checks again against the code and edits itself. Check: under the task it is written what was
  confirmed.

  The outcome of the check. No findings in the code, the locales and the tests. Three were confirmed, all in the texts,
  corrected:
  - decision 8 of `design.md` said that the branch with raw tabs can no longer be reached. This is true only when there is
    no gist: a gist whose file was replaced by hand with `null` goes by the same copy of the local data with the cloud
    trusted. The phrase is narrowed; the case itself is a damaged gist, given to the developer separately;
  - decision 8 and the finding of `proposal.md` named one path to a trust in the cloud without a gist. There is a second one,
    a simpler one: change the file name or the token in the fields and press "trust the cloud" without saving. Added to both
    texts and to the user's check;
  - [addon/test/README.md](/addon/test/README.md) said that a sync that must fail is a sync with a wrong
    token. The second way is added.

  Checked and matched: a trust in the cloud comes only from the button of the page and from a restore of a revision, both
  are manual; the refusal happens before any write and upload; all three sources of `githubNotFound` with the cloud trusted
  now stop the sync, without it they are swallowed as before; the refusal is not a temporary one, there is no repeat, the
  notification is shown only when no page has answered; the locale key stands in the three locales before
  `githubInvalidGistContent`; the names of the tests match the scenarios, the first one fails without the edit.

- The user's check:
  - `npm run test` — all the tests are green;
  - on the settings page the sync block is open with a gist this profile has not synced yet (the buttons of trust are seen).
    Change the file name in the field to one that has no gist and, without saving, press "trust the cloud" — the page
    shows "GitHub Gist backup not found", there is no new gist on GitHub. The same if the gist is deleted on
    GitHub while the page is open;
  - press the ordinary sync — the gist is created, the tabs of the groups in it have only `url` and `title`.

## 6. A revision without the file of the sync and the level of the records in the log

Decisions 8 and 9 of `design.md`, two findings of `proposal.md`: about a revision without the file of the sync and about the
outcomes that get into the saved errors.

- [x] 6.1 Tests, before the code, in [cloud-sync.test.js](/addon/test/cloud-sync.test.js):
  - the scenario "A revision without the file of the sync" of the requirement "A sync that is asked to trust the cloud needs
    the cloud" of the spec `cloud-sync`. After the first sync the test itself answers the request of the revision with a gist
    without the file of the sync: a network handler with an address longer than that of
    [github-gist-prop.js](/addon/test/github-gist-prop.js). The sync with a revision the test calls by the same call as the
    page;
  - without scenarios, in the group "The inside of the sync": a sync with an empty token does not pass and leaves no saved
    error; a check of the token that GitHub answers with 422 passes and leaves none — the check the test calls from the
    page, the request to create a gist it answers itself; the first sync without a gist passes and leaves none; a page
    that reads the gist of a token without a gist gets `githubNotFound` and leaves none; a restore of a revision without the
    file of the sync leaves `githubNotFound` among the saved errors.

  Check: a run before the code. Red — the revision without the file, the empty token, the check of the token, the first sync
  without a gist and the page without a gist. Green — the record about the error after a restore of a revision without the
  file, when the error itself is already there.

  The run before the code, in two goes. The first: red — the revision without the file (an error without a locale key), the
  empty token and the check of the token (a record of the level `error` from `CloudError` each). The second, after the
  decision of the developer about "there is no gist": red — the first sync without a gist and the page without a gist, each
  left a record `githubNotFound`; the record after a restore of a revision without the file is green.
- [x] 6.2 Code in [githubgist.js](/addon/src/js/sync/cloud/githubgist.js):
  - [getContent](/addon/src/js/sync/cloud/githubgist.js#L135): a revision without the file of the sync is the error
    `githubNotFound`;
  - the constructor: the error of an empty token is marked `expected`;
  - the answer of the search "there is no gist with such a file name" is marked `expected`, in both places where it is built;
    the answer 404 of GitHub and a revision without the file of the sync are not;
  - [checkToken](/addon/src/js/sync/cloud/githubgist.js#L72) does not catch an error: the request gets the status that
    is an answer for the caller, and does not create an error for it.

  Check: `node --check`; the tests of task 6.1 are green; `npm run test`;
  `node --test sandbox/stable-cloud-upload/expected-refusal-errors-probe.test.js` prints an empty list of the saved
  errors in all three lines.
- [x] 6.3 Docs: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7 — a revision without the file of the sync among the
  refusals "there is no gist"; which refusals are written at the level `warn`. [DESIGN-LOGGER.md](/docs/DESIGN-LOGGER.md) §3
  — an empty token among the expected `CloudError`. Check: the docs have no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 6.4 The check of the group by an agent, read-only: the code, the tests and the docs against decisions 8 and 9 and the
  spec. Every finding the assistant checks again against the code and edits itself. Check: under the task it is written what
  was confirmed.

  The outcome of the check. No findings in the code and in the tests. Three were confirmed, all in the texts, corrected:
  - the last step of the user's check could not be done: the add-on looks for a gist by the presence of the file of the sync
    and does not add its file to a gist created by hand with another file, it creates a new gist. The recipe is rewritten;
  - [DESIGN-LOGGER.md](/docs/DESIGN-LOGGER.md) §3 said that an outcome the caller considers an answer is not
    created as an error at all. The first sync without a gist is such an outcome, and the error is created and saved, by
    decision 9. The phrase is narrowed to the check of the token;
  - decision 9 and [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7 said that `githubNotFound` is written
    only before the first gist. The settings page reads the gist of both places the settings of the sync are kept in, and a
    place with a token but without a gist gives a record at every opening of the block. Both texts now say so.

  Checked and matched: the only caller of `getContent` is `sync`; without a revision the file may be absent only if
  it disappeared between two requests, and an ordinary sync then appends the file to the same gist; the error of an empty
  token is still thrown, carries the key and the sign of an empty token, the notification is not shown, there is no repeat;
  both callers of `checkToken` do not read its answer, the checks of the access go before the new condition and in the former
  order, the status of the answer does not reach any other request; the three red tests fail without the code.

  After the check the developer marked as expected the answer of the search "there is no gist with such a file name" too. The
  tests, the code and the texts are brought to this, the check by an agent was not repeated.

- The user's check:
  - `npm run test` — all the tests are green;
  - a profile where the sync is on and the token is empty: press the sync in the popup — the sync did not pass, the text
    about a wrong token is the same, and on the debug page there is no new record among the saved errors;
  - on the settings page press "check the token" with a valid token — a tick of success, there is no new record among the
    saved errors;
  - there is a token, there is no gist yet: open the sync block on the settings page several times, then press the sync — the
    gist is created, there are no new records among the saved errors;
  - a gist whose history has a revision without the file of the sync. Create a secret gist on GitHub with any other file,
    then add to it by hand a file with the name from the settings of the sync (by default `STG-backup.json`) with the content
    `null`, run an ordinary sync. Restore the oldest revision — the page shows "GitHub Gist backup not
    found".

## 7. A group the cloud archives lets go of the window

Decision 10 of `design.md`, the finding of `proposal.md` about the archiving of a loaded group from the cloud.

- [x] 7.1 Tests, before the code, in [cloud-sync.test.js](/addon/test/cloud-sync.test.js): two scenarios of the requirement
  "A group the cloud archives lets go of its window" of the spec `cloud-sync`. The group the test loads into the window
  itself, `Groups.apply`: the tabs of the window without a group are hidden by this. For the second scenario the test opens a
  new window, creates a group of all its tabs and loads it into this window. The record of the group in the gist the test
  makes archived itself. That no tab was created is told by the counter of the calls of `tabs.create`; the event `unloaded`
  the test listens to in the background.

  Check: a run before the code. Red — "The cloud archives a group loaded in a window". Green — "The window holds
  the tabs of the group alone".

  The run before the code: the red and the green one — as named. In the red one after the sync one new tab is seen in the
  window instead of two tabs without a group.
- [x] 7.2 Code:
  - [groups.js](/addon/src/js/groups.js): a new function `releaseWindow` — take the group off the window and show its
    hidden tabs without a group; [unload](/addon/src/js/groups.js#L958) calls it in the place of its own lines;
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js), [sync](/addon/src/js/sync/cloud/cloud.js#L129), the step after the turn of
    the queue ([cloud.js:295](/addon/src/js/sync/cloud/cloud.js#L295)): `Groups.releaseWindow` instead of taking
    the group off the window directly, right after it `Groups.sendUnloaded`.

  Check: `node --check`; the tests of task 7.1 are green; `npm run test`;
  `SRC=../addon/src/ node --test sandbox/stable-cloud-upload/sync-vs-archive-toggle-probe.test.js` — after
  an archiving from the cloud the tabs without a group are not hidden and there is no `about:newtab` in the window.
- [x] 7.3 Docs: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, what the sync does after the turn of the queue, —
  the window of a group the cloud archives; [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §4 — the rule of a window that lets go
  of a group, and who calls it. `BUGS.md`: entry 91 is removed after the confirmation of the developer, new entries 93
  and 94. Check: the docs have no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 7.4 The check of the group by an agent, read-only: the code, the tests and the docs against decision 10 and the spec.
  Every finding the assistant checks again against the code and edits itself. Check: under the task it is written what was
  confirmed.

  The outcome of the check. No findings in the changed code and in the tests. Two were confirmed, corrected in the texts:
  - [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §4 and decision 10 called the rule of the window common for the add-on. There
    is a third place that takes a group off a window itself and does not show the hidden tabs without a group: the restore of
    a closed window. Both texts name it; the case itself is a new finding of `proposal.md`, the developer decides;
  - the header of [cloud-sync.test.js](/addon/test/cloud-sync.test.js) did not name what the last groups of tests check.

  The links to the lines of `unload` and `archiveToggle` in the texts of this group point to the place before the edit: a
  link is a snapshot, by the rule of a change it is not updated.

  Checked and matched: `unload` after the taking out does the same and in the same order; the event `unloaded` goes out no
  more than once per group per sync; the pages and the plugins get it when the group is already taken off the window; after
  the taking off `Tabs.remove` does not create a tab if the window has visible ones, and creates one without a group if there
  are none; every "THEN" of both scenarios is checked by a test, the first one fails without the edit, the second passes.

- The user's check:
  - `npm run test` — all the tests are green;
  - two profiles after a sync. On the second load a group into a window that has tabs without a group (they will hide). On
    the first archive this group and sync, then a sync on the second — the tabs without a group are seen again, there is no
    extra empty tab, the tabs of the group are closed, the group is in the archive;
  - the same with the plugin `create-new-tab` or `group-notes` on the second profile — the button of the plugin in this
    window was reset.

## 8. The container of a pinned tab in a backup

Decision 11 of `design.md`, the finding of `proposal.md` about the container of a pinned tab.

- [x] 8.1 Tests, before the code, in [addon-data.test.js](/addon/test/addon-data.test.js): three scenarios of the
  requirement "A backup carries the containers of its pinned tabs", the scenarios of the requirement "A restore opens the
  pinned tabs the profile has not" and three new scenarios of the requirement "A restore makes the containers the restored
  data names" of the spec `addon-data`; the scenario marked `(manual)` has no test.
  - A pinned tab in a container the test creates itself, after the start of the background. The backup file is the one the
    export button of the settings page saves.
  - A removed container: the test removes the container when a tab is already open in it.
  - The restore the test calls by the same call as the dialog; for "The pinned tabs of a backup are restored alone"
    it passes `groups: []`, `containers` and `pinnedTabs`.
  - For "The same address in another container" the test saves a backup in a profile with two pinned tabs of
    one address, closes the one in `Personal`, and restores this backup.
  - Two calls of `AddonData.load()` in the tests of the requirement "The data that leaves the add-on names no container that
    is gone" get the key `withPinnedTabs`: the data a backup starts from.

  Check: a run before the code. Green — "A sync with a pinned tab in a container", "A pinned tab of a container the
  backup does not describe" and "A pinned tab the profile has already", the other five are red.

  The run before the code: the red and the green ones — as named. In the red ones: the `containers` of the file is empty; a
  pinned tab of a removed container went into the file with its id; the restored tab opened in a temporary container instead
  of the described Work and instead of Work of the profile; the tab of the same address in `Personal` was not created.

  After the check of the group: the tests of the scenarios "A pinned tab open in a container that is gone" and "A backup that
  does not describe a container, restored twice" of the requirement "A restore opens the pinned tabs the profile has not".
  The second one restores one backup twice: after the first restore the test opens the page and the background anew. Before
  the correction of the comparison both are red: the profile has two pinned tabs of one address instead of one. The helper
  of the test now checks that the restore reached the reload of the add-on.
- [x] 8.2 Code:
  - [addon-data.js](/addon/src/js/addon-data.js): `replaceContainerIds` goes over the `pinnedTabs` of the data too, as a
    group without keys; [load](/addon/src/js/addon-data.js#L16) reads the key `withPinnedTabs` of `params` and with it takes
    the pinned tabs before the cleaning of the removed containers and before `containers`; the cleaning goes over them too.
    The header of the module names the pinned tabs;
  - [background.js](/addon/src/background.js): [createBackup](/addon/src/background.js#L1209) calls
    `AddonData.load({...params, withPinnedTabs: true})`, the query for the pinned tabs goes away from it, `pinnedTabs`
    are brought to the look of the file next to the tabs of the groups. The sync does not give the key, its call does not
    change;
  - [background.js](/addon/src/background.js), [restoreBackup](/addon/src/background.js#L1254): the needed containers
    and the change of the ids — by one object of the restored groups, the restored default group and the pinned
    tabs of the backup; a pinned tab is already open when the address and the container in which the tab would open
    match;
  - [manage-addon-backup.vue](/addon/src/options/manage-addon-backup.vue),
    [getData](/addon/src/options/manage-addon-backup.vue#L116): `containers` are always passed when the file has
    them.

  Check: `node --check` for the `.js` files; the tests of task 8.1 are green; `npm run test`;
  `node --test sandbox/containers-fixes/probe.test.js` in lines 2 prints the description of Work in `containers`, and in
  an empty profile — a pinned tab in a container with the name Work.
- [x] 8.3 Docs:
  - [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §8 — the pinned tabs of a backup among the places where the data names a
    container, and who goes over them; a pinned tab of a removed container; §7 — the containers of the pinned tabs
    at a restore and when a pinned tab counts as already open;
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1 — what the `containers` of a backup file describe; §6 and §8 — the dialog
    passes `containers` always when the file has them;
  - [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6 — the data of the add-on as one object: the pinned tabs
    are gathered by the same call when a backup asks it to;
  - [DESIGN-PARAMS.md](/docs/DESIGN-PARAMS.md) §2 — the key `withPinnedTabs` in the dictionary.

  `BUGS.md`: entry 85 is removed after the confirmation of the developer, entry 80 names the pinned tabs too.
  Check: the docs have no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 8.4 The check of the group by an agent, read-only: the code, the tests and the docs against decision 11 and the spec.
  Every finding the assistant checks again against the code and edits itself. Check: under the task it is written what was
  confirmed.

  The outcome of the check. Three findings were confirmed.
  - Corrected: a restore added a copy of a pinned tab when its container is removed or not described
    by the backup. The comparison "already open" took the container in the look of a saved tab, and that leaves a removed id
    as it is. Two cases: a backup of the own profile with a pinned tab open in a removed container, and a backup
    made before the edit, restored twice. Now of both tabs the container is taken in which the tab
    would open. Two new scenarios of the spec and their tests, decision 11, [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §7.
  - Corrected: the test "A pinned tab the profile has already" would pass even when the restore failed at
    the beginning. The helper of the test checks the reload of the add-on after every restore.
  - Given to the developer, a finding of `proposal.md`: a gist with a key `pinnedTabs` written into it by hand is now
    read by the sync. The probe `sandbox/stable-cloud-upload/gist-pinned-tabs-probe.test.js`.

  Checked and matched: the order of the steps of `load`, the objects of the pinned tabs are fresh and do not reach the cache;
  the look of the file and the absence of the key `pinnedTabs` without pinned tabs; the change of the ids over what is
  restored changes the same objects that go into the storage, and the pass without the current groups loses nothing; a
  restore with a cleaning and without one, with pinned tabs alone and with a group, with `firefox-default`, with
  `temporary-container` and with a described container; neither the pinned tabs nor their containers get into the cloud from
  the local data; the dialog with `containers` always creates nothing extra; the docs match the code. The test "A sync with a
  pinned tab in a container" checks its "THEN", but it would stay green with a call of `AddonData.load` with the key
  `withPinnedTabs` from the sync too: the first gist is built of the keys of the cloud, and `containers` the sync builds anew
  itself.

  After the check, by the words of the developer: `withPinnedTabs` is a key of `params`, and not a positional argument; the
  key is put into the dictionary of [DESIGN-PARAMS.md](/docs/DESIGN-PARAMS.md) §2. The check by an agent was not repeated.

- The user's check:
  - `npm run test` — all the tests are green;
  - pin a tab in a container no group names, and save a backup — the file has this container in `containers`;
  - restore this backup in another profile that has no such container, leaving one tick in the dialog,
    "the pinned tabs", — a container with the same name, color and icon is created, the tab is open in it;
  - the profile has two pinned tabs of one address in different containers. Save a backup, close one of them and
    restore the backup — the closed tab came back into its container, the second one was not doubled.

## 9. A key of the gist that the cloud does not have

Decision 12 of `design.md`, the finding of `proposal.md` about a gist with the key `pinnedTabs`.

- [x] 9.1 Tests, before the code, in [cloud-sync.test.js](/addon/test/cloud-sync.test.js): four scenarios of the requirement
  "A key that is not of the cloud takes no part in a sync" of the spec `cloud-sync`. The key the test writes into the gist
  itself after the first sync, the upload it causes by a new local group. Whether there was an upload is told by the counter
  of [github-gist-prop.js](/addon/test/github-gist-prop.js).

  Check: a run before the code. Red — "Pinned tabs of a container the gist does not describe" and "Pinned tabs of a
  container the gist describes". Green — "A key of no meaning through an upload" and "A local-only setting through
  an upload".

  The run before the code: the red and the green ones — as named. The first red one: the sync did not pass, `Cannot
  destructure property 'name' of 'undefined'`. The second: in the `pinnedTabs` of the gist the id of the container was
  rewritten to `cloud-container-1`.

  In the same place three scenarios of the requirement "The cloud holds its containers". A gist without `containers` the test
  puts itself, after the first sync; for an old format it puts `version` `5.3` on it. The run before the code: red — "The
  cloud lacks the containers" and "An older cloud lacks the containers", the sync passed; green — "The first gist of data
  that names no container".
- [x] 9.2 Code:
  - [constants.js](/addon/src/js/constants.js): a new constant `CLOUD_KEYS` — what the gist holds: `CLOUD_DATA_KEYS`
    and `containers`;
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js), [syncData](/addon/src/js/sync/cloud/cloud.js#L417): the check
    of the keys of the format takes `CLOUD_KEYS` for a gist of the format of the add-on, of a gist of an old format it asks
    for `containers` too; the putting of an empty object in its place in
    [mapContainers](/addon/src/js/sync/cloud/cloud.js#L1235) goes away; after the
    check the keys that are not in this list go out of the data of the gist aside and come back before the sorting of the
    keys. A new function `extractForeignData` next to
    [extractGroupStubs](/addon/src/js/sync/cloud/cloud.js#L937).

  Check: `node --check`; the tests of task 9.1 are green; `npm run test`;
  `node --test sandbox/stable-cloud-upload/gist-pinned-tabs-probe.test.js` prints `sync ok=true` in both
  cases, and the `pinnedTabs` of the gist — as written.
- [x] 9.3 Docs:
  - [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, the data of the gist, — a new step: a key that is not of the
    cloud waits aside, why after the migration and when it comes back; a gist of the format of the add-on without
    `containers` is a damaged one; §6 — the same rule for a setting of the device written by hand;
  - [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1 and §8 — what the gist holds, `CLOUD_KEYS`; the entry of the gist: after it
    the merge holds only the data of the cloud;
  - [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §8 — the key `pinnedTabs` of the gist does not reach the pass over the
    containers.

  Check: the docs have no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 9.4 The check of the group by an agent, read-only: the code, the tests and the docs against decision 12 and the spec.
  Every finding the assistant checks again against the code and edits itself. Check: under the task it is written what was
  confirmed.

  The outcome of the check. There are no findings.

  Checked and matched: after the entry the merge reads from the data of the gist only the keys of the cloud and `containers`,
  a foreign key does not overlap with them and overwrites nothing when it comes back; for a gist of an old format the taking
  out goes after the migration entries and the keys they took off, what is uploaded is the same as before; the first gist, a
  restore of a revision, a refusal in the middle of the merge and a sync without an upload neither lose nor double foreign
  keys; after `syncData` the caller reads only its result; the values of foreign keys are not shared with the local side, the
  sorting does not go inside them; the settings page and the read of the gist do not rely on a foreign key; each of the four
  tests checks its "THEN", both green before the code are real guards: an upload replaces the file of the gist whole; the
  steps of the entry of the gist in [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7 go in the order of the code.

  After the check, by the words of the developer: the list of the keys of the cloud is the constant `CLOUD_KEYS` in
  `constants.js`, and the check of the keys of the format takes it too: a gist of the format of the add-on without
  `containers` stops the sync. A new requirement of the spec and its tests. The check by an agent was not repeated.

- The user's check:
  - `npm run test` — all the tests are green;
  - append by hand to the file of the gist the key `"pinnedTabs": [{"url": "https://example.com/", "cookieStoreId":
    "cloud-container-9"}]`, change the title of a group on the profile and run a sync — the sync passed, in the new revision
    of the gist `pinnedTabs` holds the same value and stands after the keys of the cloud;
  - delete the key `containers` from the file of the gist and run a sync — the sync did not pass, the settings page shows
    the error about incorrect data of the gist; put `"containers": {}` back — the sync passes.

## 10. The name of the default container in the cloud

Decision 13 of `design.md`, the finding of `proposal.md` about the sync in IceCat.

- [x] 10.1 Tests, before the code, in [cloud-sync.test.js](/addon/test/cloud-sync.test.js): four scenarios of the
  requirement "The default container has one name in the cloud" of the spec `cloud-sync`. The test calls the browser IceCat by
  the setting `browser` of the stub, the group in it is without tabs: the stub gives a tab `firefox-default` in any browser.
  Another name of the default container the test writes into the record of a group of the gist itself.

  Check: a run before the code. Red — "The name of the default container in the cloud", "A browser with another
  name of the default container" and "A cloud that names the default container another way". Green — "A tab
  without a container stays through a sync".

  The run before the code, in two goes. The first, while the cloud called the default container by the name of Firefox: the
  IceCat test is red, the first sync did not pass — `mapMissingCookieStoreIdFunc is not a function`. The second, after the
  decision of the developer about the cloud's own name: the red and the green ones — as named; the gist had
  `firefox-default`, and a gist with `icecat-default` made the sync fail on `Cannot destructure property 'name' of
  'undefined'`.
- [x] 10.2 Code in [cloud.js](/addon/src/js/sync/cloud/cloud.js):
  - a new constant of the module `CLOUD_DEFAULT_COOKIE_STORE_ID`, the value `cloud-container-default`;
  - [mapDataContainers](/addon/src/js/sync/cloud/cloud.js#L1244): an id that `Containers.isDefault` considers
    the default container gets the name of the cloud;
  - the separate translation of the local data to the name of the cloud in [sync](/addon/src/js/sync/cloud/cloud.js#L243)
    goes away;
  - the matching of the tabs in [matchTabs](/addon/src/js/sync/cloud/cloud.js#L537) takes the name of the cloud;
  - [addon-data.js](/addon/src/js/addon-data.js): the second argument of
    [mapDefaultContainer](/addon/src/js/addon-data.js#L74) goes away — it always translates to the name of
    this browser — and the name changes: `useBrowserDefaultContainer`; both calls, after the merge and at the beginning of
    a restore of a backup, no longer pass the argument.

  Check: `node --check`; the tests of task 10.1 are green; `npm run test`;
  `rg "Constants.DEFAULT_COOKIE_STORE_ID" addon/src/js/sync/cloud/cloud.js` finds nothing.
- [x] 10.3 Docs: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7 — the default container has a name of its own in
  the cloud and why, where any name of the default container becomes the name of the cloud, and that the merge knows only
  it. `BUGS.md`: entry 89 is removed after the confirmation of the developer. A new round
  [round-51.js](/test-addon/tests/round-51.js) — the name of the default container as the browser calls it; a line in
  [test-addon/README.md](/test-addon/README.md); by the report of the developer from IceCat 153.9.0 — the fact §73 and the
  conclusion for the add-on in [BEHAVIOR-CREATE-TABS.md](/docs/BEHAVIOR-CREATE-TABS.md), the expectations in the round.
  Check: the doc has no names of local variables and no line numbers;
  `openspec validate stable-cloud-upload --type change --strict` prints one line.
- [x] 10.4 The check of the group by an agent, read-only: the code, the tests and the docs against decision 13 and the spec.
  Every finding the assistant checks again against the code and edits itself. Check: under the task it is written what was
  confirmed.

  The outcome of the check. One finding was confirmed, corrected: a group the cloud removes was saved with the
  container names of the merge and got like that into the record of the undo of the removal. After the undo a group with a
  container lost it (it was so before too), and a group without a container came back with `cloud-container-default` (new).
  - Tests, before the code: two scenarios of a new requirement "A group the cloud removes keeps its containers" of the spec
    `cloud-sync`, both red — the group with a container has `firefox-default` and an empty list, the group without a
    container has `cloud-container-default`.
  - Code: [syncContainers](/addon/src/js/sync/cloud/cloud.js#L1190) gets `changes` and does the translation back
    over the groups that are left and over the ones being removed.
  - Doc: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7, the local saving.
  - The probe `sandbox/stable-cloud-upload/removed-group-containers-probe.test.js`: after the undo both groups
    keep their containers.

  Checked and matched: the maps of the containers and the reverse maps — the name of the cloud does not get into the
  `containers` of the gist, the name of the browser does not get into the gist; a gist with `firefox-default` or
  `icecat-default` in a key of a group, in a list and at a tab is read with any trust; the tabs the sync creates already have
  the name of the browser; both calls of `useBrowserDefaultContainer` are right, a restore of a downloaded gist as a backup
  too; the four tests check their "THEN", the guard of the matching of the tabs is a real one.

- The user's check:
  - `npm run test` — all the tests are green;
  - in Firefox an ordinary sync of two profiles passes, as before; in the gist a group without a container has
    `"newTabContainer": "cloud-container-default"`, in the storage — `firefox-default`;
  - a gist made before the edit, with `firefox-default` in the records of the groups: the sync passes, after the first upload
    it has the name of the cloud;
  - two profiles after a sync, a group has a container picked for new tabs. Remove the group on the first and sync,
    a sync on the second — the group is removed; press "Undo the removal" — the group came back with its container;
  - (manual) in IceCat: the sync passes; a group with an open tab without a container is synced, on another device
    the title of the group was changed, the next sync — the tab is the same, no new one appeared.
