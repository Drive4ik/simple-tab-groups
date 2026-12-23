# Design

## Context

The motivation is in `proposal.md`, the section Why. How it is built now:

- A sync that trusts the cloud merges the record of a group with the local group by the keys
  ([assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1034)) and by the tabs, a pair of tabs is one address and one
  container ([matchTabs](/addon/src/js/sync/cloud/cloud.js#L533)). To a pair the cloud gives the sub-group and the
  `lastAccessed` of the archive ([syncTabs](/addon/src/js/sync/cloud/cloud.js#L677)), nobody looks at the title and the
  icon.
- A sync that trusts the local data builds the records anew
  ([prepareCloudGroup](/addon/src/js/sync/cloud/cloud.js#L571)) and compares them with the records of the gist as one
  string of JSON ([cloud.js:624](/addon/src/js/sync/cloud/cloud.js#L624)). Nothing else compares the tabs in this branch.
- The lists of containers of a group, `catchTabContainers` and `excludeContainersForReOpen`, the first branch compares as
  sorted copies, the second one — by the text of the record, in the order they lie in.
- The trust is chosen by itself: the gist changed after the last sync — the cloud, did not change — the local data. So an
  extra upload of one device makes the other one trust the cloud.

The facts about the order of the keys in the storage are `BEHAVIOR-STORAGE.md` §11–§14. The decisions do not rely on them.

## Goals / Non-Goals

**Goals:**

- The gist is uploaded only when something it holds has changed on the device.
- The same data gives the same text, in the gist and in the backup file.
- The comparison of the records with the local data trusted stays the last line of defence: it sees any difference the
  other branches of the merge have forgotten about.

**Non-Goals:**

- The same titles of live tabs on all devices. The title is given by the page, the browser has no API for it, and a reload
  of the tab will not help: on one device the user has signed in to the site, on the other they have not.
- The order of the keys in the storage.
- To sync `syncTabFavIcons`: this is a setting of the device, `LOCAL_ONLY_OPTION_KEYS`. The icons on on one device and off
  on another is an ordinary state (`BUGS.md` No. 61).

## Decisions

1. **A sync compares data by content. The order of the keys is put by the one who gives the data out.**
   A sync that trusts the local data decides "to upload the gist or not" by comparing
   the text of JSON: the records built of the local groups against the records of the gist
   ([cloud.js:623](/addon/src/js/sync/cloud/cloud.js#L623)). A record is built as a copy of the local group
   ([prepareCloudGroup](/addon/src/js/sync/cloud/cloud.js#L571)), so the gist gets the order of the keys that lies in the
   storage of the device that uploaded it. A sync that trusts the cloud compares a group and a record by the
   values of the keys ([assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1034)) and does not touch the order of the keys
   of the local group. What comes of it:
   - two devices hold one group with equal values and a different order of the keys — each one uploads the whole
     gist every other sync, without end (the probe `sandbox/settings-module/key-order-ping-pong-probe.test.js`, uploads
     `1 → 2 → 3 → 4` in three rounds);
   - the sync after the one that migrated the gist with the cloud trusted uploads the gist once more: the records after the
     migration hold the keys in another order (the probe `sandbox/settings-module/second-sync-upload-probe.test.js`);
   - a different order of one group appears already in 6: the entry "6" appends the new keys to the end of a group
     ([migrations-main.js:404](/addon/src/js/migrations-main.js#L404)) and gives one group one id on all
     devices ([createGroupUUID](/addon/src/js/migrations-main.js#L537)), while a restore of a backup builds a group
     through `Groups.create` and keeps the id ([restoreBackup](/addon/src/background.js#L1246)).

   **Two rules** (the developer):
   1. The order of the keys is not data, and a comparison does not see it. A sync compares values by content, by a
      new function `Utils.isDeepEqual(value, other)` in [utils.js](/addon/src/js/utils.js): values are equal as data —
      the keys of an object in any order, a key without a value is no key, an array by the order of its elements. All
      the comparisons of the merge go through it: the comparison of the records with the local data trusted, the keys of a
      group, the sub-groups, the settings, the links of the tabs. The own `isEqual` in `cloud.js`, a comparison by text,
      goes away. The function lies in the utilities because it is needed not by the sync alone (decision 6).
   2. When data leaves the add-on, its keys stand in one order. There are two ways out: the gist and the backup file, into
      the downloads or through the host. The order of the keys is a property of the text, and it is put by the one who
      gives the data out.

   Why two rules and not one:
   - the comparison cannot break because of the order of the keys, and the sorting cannot break the comparison: only the
     look of the text depends on it;
   - the same data gives the same text, whatever device wrote it: the backup file and the diff of the gist on GitHub are
     readable;
   - a key that stands out of its place gets into its place by itself, at the very first upload or backup.

   **The comparison of the records stays in its place.** It is the last line of defence of the branch that trusts the local
   data in [syncGroups](/addon/src/js/sync/cloud/cloud.js#L484): when no mark of the merge has worked, it decides
   whether to upload the gist. The way changes: `changes.cloud = !Utils.isDeepEqual(…)` instead of a comparison of two
   strings. The left operand is given by decision 2.

   **There is no need to sort the storage.** Neither the comparisons nor the ways out depend on the order of its keys. A
   group of old data or of the gist lies in the storage the way it came. What the add-on creates itself is built in order at
   once: a group — in [Groups.create](/addon/src/js/groups.js#L413), a saved tab — in
   [prepareForSaveTab](/addon/src/js/tabs.js#L2008). That is why a way out always sorts, whatever it has got.

   **The order.** Four lists:
   - the data: `DATA_KEYS` of [constants.js](/addon/src/js/constants.js) and `containers` after them;
   - a group and the default group: the keys of a new constant `NEW_GROUP` in
     [constants.js](/addon/src/js/constants.js). It is the literal that lay in `Groups.create`: the function starts
     a group from its copy. The list is the code, a new key of a group is put into one place (the developer);
   - a tab: `TAB_KEYS` in [addon-data.js](/addon/src/js/addon-data.js) — the keys in the order in which
     `prepareForSaveTab` puts them: `url`, `title`, `cookieStoreId`, `groupId`, `subGroupId`, `favIconUrl`, `thumbnail`,
     `lastAccessed`, `openerOffset`;
   - an item of `hotkeys`: the keys of the first hotkey of the defaults, `Object.keys(Constants.DEFAULT_OPTIONS.hotkeys[0])`
     — `value`, `action`, `groupId` ([constants.js:578](/addon/src/js/constants.js#L578)). The list is the code, no new
     constant is needed (the developer).

   The value of `browserSettings` has no list: the order of its keys matters to nobody, and they stand by their names
   (the developer).

   A key that is not in the list stays and stands after the known ones, by its name. There are such keys: `pinnedTabs` in
   the backup file and a key written into the gist by hand. `pinnedTabs` is not put into the list (the developer): it gets
   to the end by itself. The function throws nothing away and does not throw on an unknown key.

   **Where the sorting lives** — in [addon-data.js](/addon/src/js/addon-data.js) (the developer). The module holds the data
   of the add-on as one object, a backup and a sync start from it, and the passes over this object already lie in it: the
   sorting of the keys is one more such pass, and the same two call it. The lists of the keys lie there too. One function is
   given out, `AddonData.sortKeys(data)` — the whole data: the top level, the default group, the value of `browserSettings`,
   each item of `hotkeys`, the own keys of each group and each of its tabs. A stub record of the gist
   `{id, uploadToCloud: false}` goes as a group without tabs. Nobody sorts a tab and a group separately, so
   their steps are not given out.

   The function expects data with already saved tabs, after `Tabs.prepareForSave`. It is not called right after
   [AddonData.load](/addon/src/js/addon-data.js#L14): it would move the keys of every live tab.

   The sorting goes in place and returns the same object, as `Array.prototype.sort` does: the caller holds the object and
   passes it on itself. An object whose keys already stand in order the function does not touch at all: it only reads
   the names of the keys.

   **Where it is called.** Two places, and nowhere else:
   1. The end of [syncData](/addon/src/js/sync/cloud/cloud.js#L410), after `syncContainers`:
      `AddonData.sortKeys(cloudData)`, without a condition. The contract of the function: it always gives the data of the
      cloud in order. It owns the result of the merge as a whole, and `sync` does not touch the data: it only uploads it.
      The condition "if the gist is changed" will not do here: the mark `changes.cloud` for the first gist and for a restore
      of a revision is put by `sync`, already after `syncData`. From here the gist goes in order with any trust, the first
      one and a migrated one too. The local side is not sorted: it goes into the storage and into the browser, not out.
   2. [createBackup](/addon/src/background.js#L1209): `AddonData.sortKeys(data)`, once, after the loop over
      the groups and before `if (isAutoBackup)`. A manual backup, an auto backup into the downloads and an auto backup
      through the host get one object ([File.saveBackup](/addon/src/js/file.js#L124),
      [Host.saveBackup](/addon/src/js/host.js#L177)). By this place `pinnedTabs` are appended,
      and the tabs of the groups have gone through `Tabs.prepareForSave`. The host appends its own `id` to the end of the
      file ([HandleSaveBackup](/host/Pipe.pas#L354)).

   The creation of a group and of a tab, the write of the groups and the settings into the storage, the migration and
   [AddonData.load](/addon/src/js/addon-data.js#L13) know nothing about the sorting.

   **What comes of it.**
   - A gist with the same data in another order of the keys a sync does not upload: the comparison does not see the order.
     Such a gist gets into order with the very first upload that has a reason.
   - The sync after the migrating one uploads nothing: the records after the migration differ from the local ones only in
     the order of the keys.
   - A setting that has the same values in the gist in another order of the keys (an item of `hotkeys`), and such a
     sub-group, is no difference: neither an upload nor a write into the storage.
   - The backup file: `version`, `groups`, the settings, `containers`, `pinnedTabs`; a group — in the order of
     `Groups.create`, whatever order the storage holds.
   - The hotkeys after an update from 5.x: in the gist and in the backup file each has `value`, `action`, `groupId`,
     whatever order the storage holds.

   **An item of `hotkeys` is sorted because the order of its keys diverges in practice** (a finding of `proposal.md`).
   A new install and the settings page ([createHotkey](/addon/src/options/Options.vue#L632)) give `value`, `action`,
   `groupId`. The migration entry "6" deletes the keys of the former format and appends `value` at the end
   ([migrations-main.js:201](/addon/src/js/migrations-main.js#L201)): it comes out as `action`, `groupId`, `value`. After
   an update from 5.x the storage holds hotkeys in both orders, and without the sorting they would go like that into the
   gist and into the backup file.

   What is not sorted: a sub-group and a value of `containers`. The order of their keys is one without the sorting too:
   - a sub-group the code of the add-on builds in two places, and in both as `id`, `title`, `collapsed`, `color`:
     [toSubGroup](/addon/src/js/sub-groups.js#L201) and the migration entry "6"
     ([migrations-main.js:746](/addon/src/js/migrations-main.js#L746)). The rest of the code only copies it. What comes from
     the browser is the values and the order of the sub-groups in the list, not the order of the keys;
   - a value of `containers` is a copy of an object of the browser.

   Another order comes only from an edit of the gist by hand. It does not get in the way of the comparison, and in the text
   such an object stands the way the one who uploaded it holds it.

   The price:
   - code — the sorting with the lists, some fifty lines in `addon-data.js`, a function of some twenty lines in `utils.js`
     and one to three lines each in `cloud.js` and `background.js`; the literal of a group moves from `Groups.create` into
     `constants.js`;
   - speed, not measured — one pass over the names of the keys of the data of the cloud per sync; a write happens only when
     the order is not the right one. Next to it `syncData` copies the data of the cloud whole anyway. The comparison by
     content does not build two strings and stops at the first difference. A backup — one pass over the data of the file;
   - the list `TAB_KEYS` lies apart from the code that saves a tab: a new key of a tab is put into two places.
     The divergence is caught by a guard test;
   - the list of the keys of a hotkey rests on the first hotkey of the defaults: without it `addon-data.js` throws at
     loading.

   Rejected:
   - **To sort both operands of the comparison and compare the text** — the former plan. The decision "to upload or not"
     would depend on the lists of the keys, and the sorting would stand in three places, in two of them only for the sake of
     the comparison.
   - **To compare by content and sort nothing** — the first proposal of the assistant. It removes the circle of uploads,
     but the gist stays in the order of the device that uploaded it: the same data gives a different text
     (the developer). Rule 2 closes this.
   - **To sort in `sync`, right before the upload.** The data would be touched by code that only passes it on
     (the developer).
   - **Every function of the merge sorts its own part when it has changed it** (the developer, rejected by themselves). The
     gist goes whole, and the mark `changes.cloud` is one for all and is put not by these functions alone: a part its
     function did not change would go as it was.
   - **To keep the data in order from the very entry**: to sort the storage or the record of the gist at the read. The
     order would have to be kept by everybody who writes a group and by every future migration entry.
   - **The list of the keys of a tab by a call of `prepareForSaveTab` with a stub of a tab.** The keys of a tab are
     conditional: the stub has to pass every condition, and a new key with a new condition would silently not get into the
     list.
   - **A separate list of the keys of a group next to the sorting** — the former plan. A duplicate of the literal of
     `Groups.create` (the developer).
   - **The list of the keys of a group by a call of `Groups.create`.** A group would be created for the sake of the names of
     the keys: a title and a random color would be computed.
   - **A separate module of the sorting, `sort-keys.js`** — the former plan: a module with a function for every part of the
     data, a group, a tab, the settings. One function for the whole data was left to give out, and there is no point in
     keeping a module for it: the passes over the data of the add-on already live in `addon-data.js` (the developer).
   - **The comparison function in `json.js`** — the first place the assistant chose. That module promises to be the native
     `JSON` with one difference, and the call would read as a native method the language does not have (the developer).
   - **A private comparison function in `cloud.js`.** Three more modules compare by the text of JSON, and it has somebody to
     serve (decision 6).
   - **A sorting by a copy**, `Object.fromEntries`. The caller would pass on the unsorted object.
   - **To throw on a key that is not in the list.** The sorting goes over foreign data too, the gist, and the add-on does
     not defend itself against data the user corrupted.
   - **To sort everything nested by the names of the keys** — the recommendation of the assistant. The order in the gist
     would not be the one in the code: `action`, `groupId`, `value` of a hotkey. One order in the code and in the text is
     half of the point of the change (the developer).
   - **A new constant with the keys of a hotkey** — the proposal of the assistant. The list is already there in the defaults
     (the developer).
   - **To sort a sub-group and a value of `containers`.** The order of their keys is one as it is.

   Checked by a prototype, `sandbox/stable-cloud-upload/src-content-equal/`, it has only the comparison, without the
   sorting: the probes `key-order-probe.test.js` and `list-order-probe.test.js` give uploads `1 -> 1 -> 1 -> 1` in three
   rounds, after a real edit — one. The tests of the add-on were not run on the prototype.

   The tests, before the code (decision 4):
   - `addon-data.test.js` — the requirement "A backup file holds its keys in one order" of the spec `addon-data`; a scenario
     with a table is a test per row of the table; the host for the scenario "A backup through the host" is `profile.host`
     of the browser stub;
   - `cloud-sync.test.js` — the requirement "The cloud is uploaded only when its data differs" of the spec `cloud-sync`.
     The scenarios with a gist `5.3` go on the teaching entries
     [migration-entries-prop.js](/addon/test/migration-entries-prop.js), on data of their format `5.0` with the version
     `5.3`;
   - a new [utils.test.js](/addon/test/utils.test.js) — `Utils.isDeepEqual`, without scenarios: primitives; objects with
     the keys in another order are equal, at any depth; a key with the value `undefined` is equal to the absence of the key;
     arrays with the same elements in another order are not equal; an array and an object are not equal; `null` is equal
     only to `null`;
   - at the end of `addon-data.test.js`, without scenarios, the tests of `AddonData.sortKeys`: the function returns the same
     object; the known keys stand by the list, the unknown ones after them by the name; an object in the right order gets
     not a single write, a frozen one too; what is sorted is the top level, the default group, the groups and their tabs;
     a stub record without tabs; a guard test: a frozen tab from `Tabs.prepareForSaveTab` with all the fields
     goes through without a single write, that is, already stands in the order of the list. The source of the tab gives a
     value for any key, and a key `!` is appended at its end: a new key of the function that is not in the list makes the
     test fail; an item of `hotkeys` with the keys in the reverse order gets into the order of the list, an unknown key
     after them by its name; the keys of `browserSettings` stand by their names.

2. **The title and the icon of a tab are taken from the gist for the comparison.**
   A live tab is its own on every device: "Mail" and "(3) Mail", an icon with a counter and without one. Such values cannot
   come together, and a comparison with them gives an upload in a circle (the probe
   `sandbox/sort-review/title-circle-probe.test.js`, `1 -> 2 -> 3 -> 4` in three rounds).

   The comparison stays, its left operand changes. It is a copy of the records, where a tab got the title and the icon of
   the tab of the gist with the same number, if it has them:

   ```js
   // cloud.js, syncGroups, the TRUST_LOCAL branch; a bare block, not a function: there would be one call
   if (!changes.cloud) {
       // the title and the icon are each device's own: for the comparison — the ones of the gist
       const comparedGroups = resultCloudGroups.map((group, groupIndex) => ({
           ...group,
           tabs: group.tabs?.map((tab, tabIndex) => {
               const cloudTab = cloudGroups[groupIndex].tabs?.[tabIndex];

               return {
                   ...tab,
                   title: cloudTab?.title || tab.title,
                   favIconUrl: cloudTab?.favIconUrl || tab.favIconUrl,
               };
           }),
       }));

       changes.cloud = !Utils.isDeepEqual(comparedGroups, cloudGroups);
   }
   ```

   - **There is no need to determine that only the title has changed.** In the copy it is already the one of the gist. The
     operands diverge only when something else differs: the address, the container, the order, the sub-group, the link of
     the tabs, a key of the group.
   - **A pair of tabs is by the number, not through `matchTabs`.** If the tabs are moved, added or have changed the address,
     the operands are different anyway, whoever's title stands there. The number of the records is checked a line above.
   - **What is uploaded is `resultCloudGroups`, not the copy.** With a real edit the gist gets the own, fresh titles.
   - **The gist has no icon or title and the local side has one — this is a difference.** The user turned on "the icons of
     tabs", pressed the sync and left: the icons are in the gist at once (the developer).
   - **A key without a value is no key for the comparison** (decision 1): `title: undefined` in the copy is equal to the
     absence of a title. A stub record has no tabs, its `tabs: undefined` — too.
   - **The rule is one for live and archived groups.** The values of an archive come together by themselves (decision 3),
     but its own record may have no icons: they are off here and on on another device.
   - A manual "trust the local data" goes by the same branch and by the same rule.

   The price:
   - a title or an icon that changed alone gets into the gist with the next real edit. The title of the gist is
     seen only while the tab on the other device is not loaded, and in the archive;
   - "the icons of tabs" were turned off — they leave the gist at the same moment;
   - a copy of the records and their tabs for every sync with the local data trusted that has reached the comparison. The
     addresses and the icons are strings, they are copied by reference.

   Checked by a prototype, `sandbox/sort-review/src-borrow/`: `title-circle-2-probe.test.js` gives `1 -> 1 -> 1 -> 1` for
   the titles, the archive, different icons and the icons on one device; the present tests of the sync, the migration, the
   events and the data are green on it.

   Rejected:
   - **Not to look at the title and the icon in the comparison at all** — the first proposal of the assistant. "The icons
     of tabs" turned on would not go into the gist by themselves.
   - **With the cloud trusted, to write the title and the icon of the gist into the object of the local tab** (the first
     variant of the developer). It does not help a live tab: the comparison of the records stands in the other branch, and
     the next sync reads the tabs from the browser anew. The probe on `src-in-place/`: `1 -> 2 -> 3 -> 4`. It helps an
     archive, this is decision 3.
   - **To keep the first title in the record of the gist as long as the address is the same.** There is no circle, but the
     gist would never get a fresh one.
   - **`tabs.reload`**, so that the browser fetches the title itself (the developer, rejected by themselves): the difference
     does not go away.

3. **A tab of an archived group takes the title and the icon of the cloud.**
   The archive lies in the storage, its tabs are data of the add-on, and anything can be written into them (the developer).
   In [syncTabs](/addon/src/js/sync/cloud/cloud.js#L677), next to `lastAccessed`, which has the same rule: the record of
   the group in the gist is archived, its tab has a title or an icon and it differs — the local tab takes it, and the group
   is marked in `changes.local.groupIds`. Without the mark the group would not be written into the storage, and the next
   sync would read the former one.

   What the tab of the gist does not have stays locally: the icons in the gist may be off, and the archive keeps its own.

   **A group the cloud archives.** When a group is archived in the cloud and not archived locally, the local tabs are built
   anew after the merge ([cloud.js:781](/addon/src/js/sync/cloud/cloud.js#L781)), and the icon stays
   only when `syncTabFavIcons` is on on the device. So the icon of the cloud, just taken, would be lost, and already
   now the own icons of the tabs that go into the archive are lost. The setting speaks of what goes into the cloud, not of
   what the device keeps: an archiving on the device always keeps the icons
   ([groups.js:1082](/addon/src/js/groups.js#L1082)). That is why the local side is always built with the icon, and
   the setting decides only about the record of the cloud. The local side is built in one place, by a direct call of
   [Tabs.prepareForSave](/addon/src/js/tabs.js#L2000); the tabs of the record of the cloud are built by a function of their
   own, [prepareCloudTabs](/addon/src/js/sync/cloud/cloud.js#L573), and it knows nothing about the local side.

   **The thumbnail — by the same rule** (the developer). An archiving on the device saves the thumbnail of a tab too, while
   the local side of the merge threw it away: the parameter of the saving was not passed. Now it is passed, alone, for
   the local side. A tab carries a thumbnail when the thumbnails are on and the cache already holds it: the snapshot of the
   sync does not read the thumbnails from the sessions. Reading them is expensive: the start does not read them, so the
   first sync after every start would read the thumbnail of every tab, and then every sync would carry them all in the
   snapshot (the developer, a finding of `proposal.md`). The thumbnail does not get into the gist: `prepareCloudTabs` builds
   the tabs of the record of the cloud without this parameter.

   **An archiving on the device reads the icons and the thumbnails from the sessions** (the developer):
   [archiveToggle](/addon/src/js/groups.js#L1014) takes the group through `load` with the parameters `includeFavIconUrl` and
   `includeThumbnail`. Before, it put into the archive only what the cache already held, and lost the icons of the tabs of a
   window opened again and the thumbnails after a restart of the browser. This is one action of the user, the price of the
   read is nothing to fear here. The test is a new [groups.test.js](/addon/test/groups.test.js), without a scenario: the
   spec has no requirement about an archiving on the device.

   The same line builds the tabs of a group the cloud unarchives. They are created with the icon and the thumbnail of
   the archive, as with an unarchiving on the device: [Tabs.create](/addon/src/js/tabs.js#L563) puts them into the session
   of the tab.

   The price: an archive that came from the cloud takes as much room in the storage as an archive made on the device — with
   the icons and the thumbnails.

   After one round the archive is the same on all devices.

4. **The tests go by the scenarios of the specs, before the code, and must fail.**
   The tests run in Node on [browser-stub](/browser-stub/README.md), a scenario is a test with its name, a scenario with a
   table is a test per row. A test of a new behaviour is red before the code, and red because the behaviour is not there yet
   (the developer: otherwise there is no sense in it).

   A group created by the add-on already holds the keys in order, and a test on it is green without the sorting. That is
   why the test puts a group and the default group into the storage with the keys in the reverse order.

   Green before the code too, they guard what is already right:
   - the row of the table about a saved tab: `prepareForSaveTab` builds it in order;
   - "A record whose keys stand in another order" with the cloud trusted: there the keys are compared one by one;
   - "The icons are turned on", "A tab of the cloud without a title", "A real change carries the titles", "Another
     address under the same title": the difference is there now too. They catch an edit that would hide too much;
   - "An archived tab without an icon in the cloud" and "A live tab keeps its title".

   The other device is played by the test itself: it edits the data of the gist through
   [github-gist-prop.js](/addon/test/github-gist-prop.js).

5. **The list of containers of a group is synced together with its order.**
   The lists `catchTabContainers` and `excludeContainersForReOpen` the add-on reads as sets, and the order in them is the
   one in which the user put the ticks. The merge judges one list in two ways:
   - [assignGroupKeys](/addon/src/js/sync/cloud/cloud.js#L1036) compares sorted copies: equal sets in a
     different order are no difference, and the local order stays. For the groups it is called only with the cloud trusted,
     for the default group — with any trust;
   - the comparison of the records by text with the local data trusted
     ([cloud.js:639](/addon/src/js/sync/cloud/cloud.js#L639))
     sees the order: the same set in another order is a difference, and the gist is uploaded.

   What comes of it:
   - two devices with one set in a different order upload the gist in a circle (the probe
     `sandbox/settings-module/list-order-ping-pong-probe.test.js`, uploads `1 -> 2 -> 3 -> 4` in three rounds);
   - the sets are different, the cloud is trusted — the local group gets not the list of the gist, but its sorted copy. The
     copy is sorted by the labels `mapped-container-N`, and the number of a label is the place of the container among the
     containers of this device ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1190)). The local order is again not the
     one in the gist, and the next sync uploads the gist without an edit of the user (the probe
     `sandbox/stable-cloud-upload/list-order-probe.test.js`).

   **The rule:** the list is a value of a key like any other. Another order is another value, and it is taken whole, in
   the order of the trusted side. Both sortings go away in `assignGroupKeys`: the values are compared as they are. The list
   is taken as a copy, so that the sides do not share one array. The rest of the function does not change: it already marks a
   group in `changes.local.groupIds`, the default group in `changes.local.settingKeys` and the gist in `changes.cloud`.

   What comes out by the rule:
   - the cloud is trusted, a group: the local group takes the list of the gist in its order. After one sync the order on the
     devices is one, and the comparison of the records matches;
   - the default group, any trust: the side that is not trusted takes the list of the trusted one in its order;
   - the local data is trusted, a group: as now, the record of the gist is a copy of the local group, the list in the local
     order.

   The intent of the sorting — another order gives no extra upload — is kept in another way: the order comes together in
   one sync.

   The order in the storage changes only together with the set. The window of a group compares the lists sorted when it
   saves ([triggerChanges](/addon/src/components/edit-group.vue#L287)): turned a tick off and on — there is
   nothing to save. This stays. The window of the default group compares the list with an empty one and saves it in the order
   of the window: such a move is one upload, after it the sides come together.

   The price:
   - a group whose order is another one is written into the storage once, and the sync goes over its tabs once,
     as with any group with a changed key;
   - the local order of the list changes without an edit of the user. The user does not see it: the ticks in the window of a
     group stand in the order of the containers of the browser.

   Checked by a prototype, `sandbox/stable-cloud-upload/src-list-as-is/`: `list-order-probe.test.js` gives uploads
   `1 -> 1 -> 1 -> 1` in three rounds, no extra upload after a tick of the other device. The tests of the add-on were not
   run on the prototype.

   Rejected:
   - **To keep the list in the gist sorted and to sort it in both operands of the comparison.** The labels
     `mapped-container-N` are each device's own, so an order by the name, the color and the icon of a container is needed: a
     new rule and code that gets the description of a container by its label. By the rule above the code only goes away.
   - **To sort the list in the record of the gist alone, in `prepareCloudGroup`** — the former recommendation of the
     assistant. It relied on the order by the common names of the containers, and the label no longer depends on the name.

   The tests, before the code (decision 4): `cloud-sync.test.js` — the requirement "A list of containers is synced with its
   order" of the spec `cloud-sync`. All red. In the scenario "One more container in the cloud" the container the local
   list does not have is created by the test on the device first: then the copy sorted by the labels does not match the order
   of the gist, and the test is red before the code.

6. **The other comparisons by the text of JSON go through `Utils.isDeepEqual`.**
   It is not the sync alone that compares values by the text of JSON. The function is common, and these places move to it
   (the developer):
   - [isValueChanged](/addon/src/js/storage.js#L138) of the storage — whether there was a change for a subscriber with
     `skipEqual`. There is one such subscriber, the mirror of the settings
     ([settings.js:37](/addon/src/js/settings.js#L37));
   - [optionsWatch](/addon/src/js/mixins/options.mixin.js#L42) of the pages — whether the screen shows something other than
     what is saved;
   - two watchers of the hotkeys of the settings page ([Options.vue:252](/addon/src/options/Options.vue#L252)) — the draft
     against the saved list.

   All three compared the text, and the text throws away a key without a value just as the function does. One thing changes:
   the order of the keys is no longer a difference.
   - The storage: a value written with the same content in another order of the keys is no change for a subscriber with
     `skipEqual`. The spec `storage` already promises a comparison by content, a new scenario names the order of the keys.
     In the context that wrote it the mirror of the settings takes the new value at once, in the others it stays with the
     former order of the keys: the value is the same.
   - The pages: on the left stands a reactive object of Vue. Its service field is not enumerable, the pass sees only the
     data. `toSavedHotkeys` returns `null` while the line of a hotkey is not finished: `null` and a list are not equal, as in
     the text.

   What stays on the text:
   - [migration.js:216](/addon/src/js/migration.js#L216) — a snapshot of the same data before the migration entries and after
     them. A comparison by content would need a copy of all the data;
   - [isEqualPrimitiveArrays](/addon/src/js/utils.js#L83) — it compares without the order of the elements, this is another
     contract. The window of a group rests on it (decision 5).

   The price: `storage.js` and `options.mixin.js` get an import of `utils.js`. There is no circle of imports: `utils.js`
   pulls in only `constants.js` and `json.js`. The comparison of big values gets cheaper: without two strings and up to the
   first difference.

   The tests, before the code (decision 4): `storage.test.js` — the scenario "An object written again with its keys in
   another order is skipped" of the spec `storage`, red. The pages have no tests.

7. **A live tab without an icon of its own takes the icon of the cloud.**
   The developer's example: turned on "the icons of tabs" at work, synced and went home. The gist has the icons, and at home
   only the new tabs get them: the icon lies in the data of a tab at its creation. Of a matched tab
   [syncTabs](/addon/src/js/sync/cloud/cloud.js#L690) takes the sub-group and the `lastAccessed` of the archive, and does
   not look at the icon.

   The browser does not let the icon of the tab itself be changed. But the add-on keeps its own icon of a tab in its session
   and shows it in the popup and the manager until the browser has loaded the tab: when the tab loads, the icon of the
   browser comes and replaces the taken one, and if the browser gave no icon, the add-on removes its own
   ([tabs.js:352](/addon/src/js/tabs.js#L352)).

   **The rule.** The cloud is trusted, a matched tab, the record of the group in the gist is not archived: the tab on the
   device has no icon the add-on can show, the browser has not loaded it, and the gist has an icon — the tab takes it. An own
   icon is not overwritten. The setting `syncTabFavIcons` of the device is not asked here: it decides what goes into the
   gist, and a new tab from the cloud is created with the icon now too with any value of it. A record archived in the gist
   has another rule: decision 3.

   **A loaded tab does not take the icon of the cloud.** There the browser has the say: the add-on itself removes its icon of
   a loaded tab the browser gave no icon to. A tab that took the icon of the cloud would lose it at its first
   event and take it anew at the next sync. The condition is one for both places (the developer): a new function
   `Tabs.keepsSavedFavIcon` in [tabs.js](/addon/src/js/tabs.js) says whether a tab keeps the icon the add-on saved
   — until the browser has loaded it. It is called by the handler of the tab events and by the merge.

   **The sync knows which tab has an icon of its own.** The snapshot of the sync reads the tabs together with the icons. The
   cache goes into the session only for a value it has not read yet. The icons of the tabs that were there at the start it
   holds: the background reads them at the start ([background.js:1654](/addon/src/background.js#L1654)). The extra read is
   one per tab that appeared later with an icon in its session: a window was closed and opened again.

   **The path is the usual one, without a mark of its own.** A tab took an icon — its group is marked in
   `changes.local.groupIds`, as with any edit of a tab. From there works what is already there: the sync brings such a group
   into the browser whole and in the same place where it writes the sub-groups into the sessions
   ([cloud.js:338](/addon/src/js/sync/cloud/cloud.js#L338)) writes the icon to a tab whose icon the cache does not hold yet.
   For this comparison the cache gets a read of the icon, `Cache.getTabFavIcon`, next to
   [getTabSubGroupId](/addon/src/js/cache.js#L264). The open pages learn about the group by the event `updated.all` and
   read its tabs again together with the icons (the developer).

   What comes of it:
   - the write is a one-time one: after it the cache holds the icon, and the next sync does not touch the tab;
   - the next sync with the local data trusted uploads nothing: the icons are on — the own record carries the same
     icon, they are off — the comparison takes it from the gist (decision 2).

   The price: the sync goes once over the tabs of every group where icons appeared. In the developer's example these are all
   the groups at once; the first sync on a new device costs the same.

   Rejected:
   - **A mark of its own for the icons in `changes.local` and a write into the session past the path of a group** — the
     first proposal of the assistant. The requirement "A sync goes through the tabs of the changed groups only" takes an edit
     of a tab for an edit of the group, and the pages learn about changes only through `updated.all`: an open popup would not
     show the icon.
   - **To judge about the icon by the cache, without reading the icons in the snapshot** — the former plan. The cache holds
     the icons only of the tabs that were there at the start: the own icon of a tab of a window opened again was overwritten
     by the icon of the cloud (a finding of `proposal.md`).
   - **To give the icon of the cloud to a loaded tab too** — the former plan (a finding of `proposal.md`).

   The tests, before the code (decision 4): `cloud-sync.test.js` — the requirement "A tab without an icon takes the icon of
   the cloud" of the spec `cloud-sync`. "A tab with an icon of its own" is green before the code too: it guards that the own
   icon is not overwritten. A tab the browser has not loaded the test creates with `discarded: true`. "A loaded tab without
   an icon" and "An icon the add-on has not read yet" were added after the check of the group; an icon the cache has not
   read the test gets through `Cache.forgetTab`.

8. **A sync that was asked to trust the cloud does not go without a gist.**
   The trust is given by hand: by the buttons of the settings page and by a restore of a revision. The page shows the
   buttons only as long as it holds the gist ([showTrustSyncButtons](/addon/src/options/github-gist.vue#L84)), and the
   design proceeded from a manual trust in the cloud coming only when there is a gist. But by the moment of the sync the
   gist may already be gone:
   - it was deleted on GitHub while the page was open;
   - the user changed the file name or the token in the fields to ones that have no gist, and pressed "trust the cloud"
     without saving. The buttons look at the loaded gist, not at the fields, and
     [startCloudSync](/addon/src/options/github-gist.vue#L210) saves the fields and starts the sync.

   What comes out then (`BUGS.md` No. 92):
   - [sync](/addon/src/js/sync/cloud/cloud.js#L129) swallows the error "the gist is not found", because it means the first
     sync ([cloud.js:192](/addon/src/js/sync/cloud/cloud.js#L192));
   - the rule "there is no gist — trust the local data" stands only in the branch without a given trust
     ([cloud.js:208](/addon/src/js/sync/cloud/cloud.js#L208)), and the sync goes with the cloud trusted;
   - the data of the cloud is built as a copy of the local data, together with the live tabs
     ([cloud.js:260](/addon/src/js/sync/cloud/cloud.js#L260)), the merge leaves them as they are, and raw tabs of the
     browser go into the gist: `id`, `windowId`, `index`, `status` and the other fields, the icon with "the icons of
     tabs" off, the thumbnail.

   **The rule** (the developer): the cloud was asked for and it is not there — this is a mistake of the user, and the add-on
   does not hide it and does not choose another source for them. The sync answers with the error "the gist is not found",
   `githubNotFound`, uploads nothing and writes nothing locally. The rule stands where the state enters: in `sync`, right
   after the read of the gist. The error "the gist is not found" stops meaning "the first sync" when the trust is the cloud:

   ```js
   // cloud.js, sync
   } catch (error) {
       if (error.lang !== 'githubNotFound' || isRestoring || trust === TRUST_CLOUD) {
           throw log.error('get GithubGist content', error);
       }
   }
   ```

   - **The condition names both cases: a restore of a revision and a trust in the cloud** (the developer). A restore itself
     sets the trust in the cloud at the beginning of `sync`, and `trust` alone would be enough, but at this place it must be
     seen under what conditions the error is not swallowed, without looking back at the code above.
   - **A sync without a given trust and with the local data trusted** go without a gist as before: the first gist is built
     of the local data by the branch that trusts the local data, the records — through `prepareCloudGroup`.
   - **Without a gist raw tabs no longer get into the gist:** when there is no gist, the data of the cloud is built as a copy
     of the local data only with the local data trusted, and that builds the records anew. A gist whose file was replaced by
     hand with `null` still goes by the same copy with the cloud trusted: for the sync it is "there is no data", and so it is
     meant (the developer, [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7).
   - The refusal is a permanent one: the sync does not repeat by itself, the settings page shows the error in its block.

   **A revision without the file of the sync** is the same refusal. The history of the revisions on the settings page is the
   history of the whole gist, and a revision made before the file of the sync appeared in the gist does not have the file.
   [getContent](/addon/src/js/sync/cloud/githubgist.js#L135) read `truncated` of such a file, and the user saw
   a raw `TypeError`. The file is checked where it is read: no file — the error `githubNotFound`, its text describes
   exactly this. A sync that was not asked about a trust swallows such an error as any "the gist is not found"; a restore of
   a revision stops on it.

   **The text of the error.** The locales did not have the key `githubNotFound`: the page would show
   `html:__MSG_githubNotFound__`, and this is already how a restore of a revision without a gist answered. The new key stands
   before `githubInvalidGistContent`, in `en`, `ru` and `uk` (the developer): "GitHub Gist backup not found", a pair to the
   text of the neighbouring key.

   The price: one condition in `cloud.js` and a key in three locales.

   Rejected:
   - **There is no gist — trust the local data, whatever was asked** — the recommendation of the assistant. The add-on would
     silently do the reverse of what was asked and hide the mistake of the user (the developer).
   - **To clean the copy of the local data at the step "the first gist".** A duplicate of the building of a record, and the
     merge of a side with its own copy goes on anyway.
   - **To hide the buttons on the page.** The race stays, and the message of the sync accepts a trust from any page.
   - **To catch `TypeError` next to `SyntaxError`** for a revision without the file. It would catch a defect of the add-on
     itself too and pass it off as incorrect data of the gist.
   - **A new key of an error for a revision without the file.** Three locales for a meaning that already exists.

   The tests, before the code (decision 4): `cloud-sync.test.js` — the requirement "A sync that is asked to trust the cloud
   needs the cloud" of the spec `cloud-sync`. "The cloud is trusted and there is no gist" and "A revision without the file
   of the sync" are red. "The local data is trusted and there is no gist" is green before the code too: it guards that the
   first gist holds saved tabs. A revision without the file the test gives itself, by its own answer to the request of the
   revision.

9. **An outcome that is normal for the add-on does not get into the saved errors.**
   `CloudError` writes itself into the log in its constructor: a temporary one and one marked as expected, `expected`, at the
   level `warn`, the others at `error`, and such a record goes into the saved errors, those 50 that the user sends to the
   developer ([error.js:30](/addon/src/js/sync/cloud/error.js#L30)). The design proceeded from every such error being a
   refusal. But `GithubGist` creates an error for an outcome its caller considers normal too:
   - the first sync without a gist: `githubNotFound`, `sync` swallows it;
   - the settings page with a token, but without a gist yet: the same error at every opening of the sync block, the page
     swallows it ([github-gist.vue:147](/addon/src/options/github-gist.vue#L147));
   - an auto sync with an empty token: `githubInvalidToken` every period. The sync is on by default, the token is empty by
     default, and the notification about such an error is already not shown: "the sync is on, but not set up";
   - a check of a valid token: GitHub answers an empty gist with the status 422,
     [checkToken](/addon/src/js/sync/cloud/githubgist.js#L72) considers it a success, but the error is already created and
     written.

   The probe `sandbox/stable-cloud-upload/expected-refusal-errors-probe.test.js`: the first three cases leave a record
   among the saved errors; the fourth — by the code.

   **The rule** (the developer): only what repeats without end and says nothing about what was going on is marked as
   expected.
   - **An empty token** is `expected`: the one who creates the error knows that the token is empty. The record goes at the
     level `warn`, the sync still does not pass, and the page shows the same text.
   - **A check of the token** does not create an error: the request gets the status that is an answer for the caller. It is
     checked where otherwise a general error would be built, after the checks of the access: a token without the right to
     gists still answers with its own error.
   - **"There is no gist with such a file name"** is `expected` (the developer): this is how the search of a gist answers,
     and before the first sync it is the usual state. At first this record stayed an error, so that a log that was sent
     showed that there was no gist. But the settings page reads the gist of both places the settings of the sync are kept in
     that have a token, at every opening of the sync block: a place with a token but without a gist would give a record
     every time, even when the sync goes through the other one, and the settings are opened often.
   - **A refusal to a specific request stays an error.** The answer 404 of GitHub and a revision without the file of the sync
     carry the same key `githubNotFound`, but it is not the usual state: by such a record in a log that was sent it is seen
     what was going on. A record of the level `warn` lives in the memory of the background until a restart, and the saved
     errors stay.

   The price: a word in three places and one condition in `githubgist.js`.

   Rejected:
   - **To leave "there is no gist" an error** — the first decision of the developer. Every opening of the settings would give
     a record.
   - **To mark any `githubNotFound` as expected.** By a refusal to a specific request the developer sees in a log that was
     sent what was going on.
   - **To remove the record from the constructor of `CloudError`.** It also picks `warn` for the temporary refusals, and the
     errors of the settings page would no longer be written at all.
   - **A separate method "is there a gist".** A wider edit: it changes the condition of decision 8 and the code of the
     settings page.

   The tests, before the code (decision 4), in `cloud-sync.test.js`, without scenarios: a sync with an empty token does not
   pass and leaves no saved error; a check of the token that GitHub answers with 422 passes and leaves none; the first
   sync without a gist passes and leaves none; a page that reads the gist of a token without a gist gets
   `githubNotFound` and leaves none. All red. Green before the code too: a restore of a revision without the file of the sync
   leaves `githubNotFound` among the saved errors — it guards that a refusal to a specific request stays an
   error.

10. **A group the cloud archives lets go of its window.**
    A group is loaded in a window, the same window has hidden tabs without a group, and in the gist the record of the group
    is archived (`BUGS.md` No. 91). The sync writes the groups into the storage and after the turn of the queue takes a step
    of its own: it only unties the window from the group ([cloud.js:295](/addon/src/js/sync/cloud/cloud.js#L295)). Then it
    closes the tabs of the group. What comes of it:
    - the hidden tabs without a group stay hidden: only
      [unload](/addon/src/js/groups.js#L958) shows them;
    - no visible tabs are left in the window, and `Tabs.remove` opens an empty one so that the window does not close;
    - the event `unloaded` does not go out. The pages read the groups again by `updated.all`, and to the plugins
      [external.js](/addon/src/js/external.js) passes on only `unloaded`: the button of the window in the plugins stays from
      the former group.

    An archiving on the device ([archiveToggle](/addon/src/js/groups.js#L1012)) calls `unload` first, and nothing of
    this happens.

    **The rule:** a window that lets go of its group shows its hidden tabs without a group. This is what the
    start of the add-on already does: it takes an archived group off a window and shows such tabs
    ([windows.js:811](/addon/src/js/windows.js#L811)). The rule is held by the owner, `groups.js`: the first half of `unload`
    becomes a function `Groups.releaseWindow(windowId)` — take the group off the window and show its hidden tabs without
    a group. It is called by `unload` itself and by the sync, in the place of its own step, after the turn of the queue;
    right after it the sync sends the event `unloaded` by the same `Groups.sendUnloaded`.

    There is a third place that takes a group off a window itself and does not show such tabs: the restore of a closed
    window whose group is loaded in another window ([windows.js:310](/addon/src/js/windows.js#L310)). This decision does not
    touch it: a finding of `proposal.md`.

    - **The tabs of the group are closed by the same step of the sync as before.** The order matters: first the window lets
      go of the group, then the tabs are closed. `Tabs.remove` then sees live tabs in the window and does not create an empty
      one.
    - **The window had only the tabs of the group** — one new tab appears, as with an archiving on the device.
    - **The menus, the button of the add-on and the pages** are updated by what is already there: the menus are rebuilt after
      the pass over the groups, the button is drawn at the end of the sync, `updated.all` goes to the pages.
    - **A group the cloud removes** does not have this bug: the sync gives it to `Groups.remove`, and that one calls
      `unload` itself.

    What stays different from the device: the neighbouring tab chosen by the browser becomes active, not the last
    used one; a tab with a microphone or a camera the sync closes, and the device pins it (`BUGS.md` No. 93).

    The price: some ten lines; one query of the tabs and one showing per window that lets go of a group.

    Rejected:
    - **To call `Groups.unload` inside the turn of the groups queue, before the write of the groups** — the first
      recommendation of the assistant. Today nobody in its chain takes the groups queue. But if somebody does, the sync will
      hang in its own turn: each next one will answer "a sync is already going", all the writes of the groups will stand
      behind it, and the test of this scenario will not fail, it will hang
      (the developer, checked by an agent in the stub).
    - **To hide the tabs about to be closed through `Groups.hideTabs` with the active state passed on** (the developer). The
      active state is passed only to a visible tab, and without one a temporary tab is created: the hidden tabs without a
      group are not shown. In the place of the step with the window it would come out worse: the temporary tab would take
      the group of the window, already archived.
    - **To let `unload` take an archived group.** The tabs of such a group are saved ones, without an id: the function would
      change its meaning for everybody who calls it.

    The tests, before the code (decision 4): `cloud-sync.test.js` — the requirement "A group the cloud archives lets go of
    its window" of the spec `cloud-sync`. "The cloud archives a group loaded in a window" is red. "The window holds the tabs
    of the group alone" is green before the code too: it guards a window that has nothing to show.

11. **The pinned tabs of a backup are a place where the data names a container.**
    The pass over the containers of the data knows three places: the keys of a group, the tabs of a group and the default
    group ([replaceContainerIds](/addon/src/js/addon-data.js#L33), [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §8). The
    backup file has a fourth one, `pinnedTabs`, and it goes past the pass at both ends (`BUGS.md` No. 85):
    - [createBackup](/addon/src/background.js#L1209) appends `pinnedTabs` after
      [AddonData.load](/addon/src/js/addon-data.js#L16), when the removed containers are already cleaned and `containers`
      are already built. The container of a pinned tab that no group names is not described in the file, and
      a pinned tab of a removed container goes with its id;
    - [restoreBackup](/addon/src/background.js#L1254) collects the needed containers and changes the ids by the same pass,
      and creates the pinned tabs later, with the old id. [Tabs.create](/addon/src/js/tabs.js#L563) opens such a
      tab in a temporary container when the profile has no such id;
    - the restore dialog passes `containers` only when the groups or the general settings are picked
      ([getData](/addon/src/options/manage-addon-backup.vue#L116));
    - "such a pinned tab is already open" is decided by the address alone
      ([background.js:1395](/addon/src/background.js#L1395)).

    **The rule:** `pinnedTabs` is a part of the data of a backup, and its tabs name a container as the tabs of a group do.
    This is known by the owner of the data as a whole, [addon-data.js](/addon/src/js/addon-data.js), and nobody else teaches
    their own place separately.

    **The pass.** `AddonData.replaceContainerIds` takes `pinnedTabs` from the data too and gives them to
    [Groups.replaceContainerIds](/addon/src/js/groups.js#L1133) as a group without keys, `{tabs: pinnedTabs}`: the function
    reads the keys of a group and its tabs separately as it is, the default group it passes without tabs. All
    the passes over the containers of the data go through this one, so `getContainerIds`,
    `useBrowserDefaultContainer` and the description of the containers get the pinned tabs by themselves.

    **The building.** Data with containers cannot be built in parts: the cleaning and the description go over everything the
    data names. That is why the pinned tabs are taken by `AddonData.load` itself when a backup asks it to:

    ```js
    // addon-data.js
    export async function load(params = {}) {
        const withPinnedTabs = params.withPinnedTabs ?? false;

        // the settings and the groups, as before

        if (withPinnedTabs) {
            const pinnedTabs = await Tabs.query({pinned: true}, {withSession: false});

            if (pinnedTabs.length) {
                data.pinnedTabs = pinnedTabs;
            }
        }

        // the cleaning of the removed containers: the default group, the groups and the pinned tabs
        // data.containers
    }
    ```

    - **The flag is the key `withPinnedTabs` of the object `params`** (the developer), by the rules of
      [DESIGN-PARAMS.md](/docs/DESIGN-PARAMS.md): the function reads it at the top as one constant with the default
      `false`, the key is put into the dictionary.
    - **`createBackup` calls `AddonData.load({...params, withPinnedTabs: true})`** and brings `pinnedTabs` to the look of the
      file in the same place as the tabs of the groups. The file has no key `pinnedTabs` when there are no pinned tabs, as
      before.
    - **The sync does not give the key:** neither the pinned tabs nor the description of their container get into the cloud.
      A key `pinnedTabs` written into the gist by hand does not reach the pass: decision 12.
    - **A pinned tab of a removed container goes into the file as a tab of the temporary one.** It has no group,
      so there are no settings that would decide otherwise: this is the row "the group leaves its tabs their containers" of
      the table of [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §9. This is how `Tabs.create` opens it now too. The open
      tab is not touched by the cleaning.

    **The restore.** The needed containers and the change of the ids are counted by one object — by what the restore
    brings and what names containers by the ids of the backup:

    ```js
    // background.js, restoreBackup
    const restored = {groups: restoredGroups, defaultGroupProps: result.defaultGroupProps, pinnedTabs: data.pinnedTabs};
    const neededIds = AddonData.getContainerIds(restored);
    // ...
    AddonData.replaceContainerIds(restored, id => containersStorageMap.get(id) ?? id);
    ```

    - **The current groups of the profile no longer get into the change of the ids.** Before, the change went over
      everything that is written into the storage, together with the groups the profile already had. Their ids are ids of
      this profile, and the map of the change is built by the ids of the backup: the same number does not mean one container.
      Only an id the profile does not have gets into the map, so it could affect one thing: a tab of a current group open in
      a removed container whose id matched one described in the backup. Such a tab got the container of the backup in an
      object that does not reach the storage. Now the pass goes only over what is restored.
    - **The container the backup does not describe** is given to a pinned tab by `Tabs.create`, as before: the temporary one
      when the profile has no such id.
    - **Another container lies in the profile under an id from the backup** — the restore takes it without comparing the name
      ([findExistOrCreateSimilar](/addon/src/js/containers.js#L230)), both for a group and for a pinned tab. This is
      `BUGS.md` No. 80, the decision does not touch it.

    **The restore dialog passes `containers` always when the file has them.** The condition "the groups or the
    general settings are picked" repeated the knowledge of who names a container, and the third place was forgotten in it.
    Nothing extra is created because of this: `restoreBackup` takes of the described containers only the ones named by what
    is restored.

    **A pinned tab is already open when the address and the container match.** Of both tabs the container is taken in
    which the tab would open ([getContainerToOpenIn](/addon/src/js/tabs.js#L2083)), by the same rule by which
    `Tabs.create` will open it later:
    - a tab without a container is without one, under any name of the default container;
    - a removed container and a container the backup does not describe is the temporary one;
    - all the temporary containers are one.

    Otherwise a backup restored in its own profile would add a copy of a pinned tab of a temporary or a removed container
    every time, and a backup made before the edit — a copy of a tab of a container it does not describe. A comparison by the
    look of a saved tab, `prepareForSaveTab`, will not do here (a finding of the check of the group): it leaves a removed id
    as it is, and it does not match the temporary one.

    The price:
    - one query for the pinned tabs per an auto backup that is skipped as empty: the query comes before the
      check;
    - some fifteen lines in `addon-data.js`, minus five in `createBackup`, two or three each in `restoreBackup` and in the
      dialog;
    - a backup made before the edit holds no description of the container of a pinned tab and is restored as
      before.

    Rejected:
    - **To count `containers` anew in `createBackup` after the pinned tabs.** A second pass over the tabs of all the
      groups, and the cleaning and the restore still do not see the pinned tabs.
    - **To give the description of the containers to the caller and leave `load` without `containers`.** A backup then needs
      three steps in the right order: append the tabs, clean, describe. An action that cannot be done in parts
      lives in one method.
    - **A positional argument `withPinnedTabs` before `params`** — the first variant of the assistant, as `withTabs` of
      [Groups.load](/addon/src/js/groups.js#L332). The flags go into `params` (the developer).
    - **To append the third place to the condition of the dialog.** The dialog would have to know every place that names
      a container.

    The tests, before the code (decision 4): `addon-data.test.js` — the requirements "A backup carries the containers of its
    pinned tabs" and "A restore opens the pinned tabs the profile has not" and the new scenarios of the requirement "A
    restore makes the containers the restored data names" of the spec `addon-data`. Green before the code too: "A sync with a
    pinned tab in a container" — it guards that the pinned tabs do not get into the cloud; "A pinned tab of a container the
    backup does not describe" and "A pinned tab the profile has already" — they guard what is already right. The rest are
    red. The scenario marked `(manual)` is a dialog of a page, the pages have no tests. "A pinned tab open in a container
    that is gone" and "A backup that does not describe a container, restored twice" were added after the check of the group:
    they are red on the comparison by the look of a saved tab, and before the whole edit, on the comparison by the address
    alone, they would be green.

12. **A key of the gist that the cloud does not have takes no part in a sync.**
    The cloud holds the keys of the data without the settings of the device, `CLOUD_DATA_KEYS`, and `containers`: together
    they are `CLOUD_KEYS`. Any other key was written into the
    gist by hand, and the add-on promises not to touch it ([DESIGN-DATA.md](/docs/DESIGN-DATA.md) §9). The design
    proceeded from nobody reading such a key: the merge takes keys of the data of the gist by its own list. But the
    object of the gist goes whole through common code too, which reads keys by their names from any data:
    - the pass over the containers in [addon-data.js](/addon/src/js/addon-data.js): after decision 11 it knows `pinnedTabs`.
      A gist with such a key — a backup file was pasted into the file of the gist by hand — made the sync fail when the
      container of the tab is not described in the gist: `Cannot destructure property 'name' of 'undefined'`
      ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1219)). When it is described, the sync rewrote the id inside the
      `pinnedTabs` of the gist and uploaded a description of the container without a name, a color and an icon. The probe
      `sandbox/stable-cloud-upload/gist-pinned-tabs-probe.test.js`;
    - the migration entries: they read `pinnedTabs` in the data of any place
      ([migrations-main.js:413](/addon/src/js/migrations-main.js#L413));
    - `AddonData.sortKeys`: an unknown key it only moves.

    **The rule** (the developer): one, at the entry of the gist, and not in the place that stumbled. After the migration and
    the check of the keys of the format, everything that is not a key of the cloud waits aside and comes back into the data
    of the gist before the upload, as it was. This is how the stub records of the groups already wait. The merge and
    everything it calls see only the data of the cloud: the next common code that reads a key by its name will not meet a
    foreign key.

    ```js
    // cloud.js, syncData
    const foreignData = extractForeignData(cloudData); // after the check of the keys of the format

    // ... the merge ...

    cloudData = {...structuredClone(cloudData), ...foreignData};
    AddonData.sortKeys(cloudData);
    ```

    - **What the gist holds is known by the constants** (the developer): a new constant `CLOUD_KEYS` in
      [constants.js](/addon/src/js/constants.js) — the keys of the data of the cloud, `CLOUD_DATA_KEYS`, and `containers`.
      The first gist is built the same way ([cloud.js:261](/addon/src/js/sync/cloud/cloud.js#L261)).
    - **A gist without `containers` is a damaged gist** (the developer): since the add-on always writes `containers`, as an
      empty object too, the key must be there. The check of the keys of the format takes the same list `CLOUD_KEYS`
      ([cloud.js:440](/addon/src/js/sync/cloud/cloud.js#L440)), and such a gist stops the sync with the error of incorrect
      data. Before, it passed as long as no group named a container, and otherwise made the sync fail with a raw
      `TypeError`. The key is asked of a gist of any format, as the default group is: it is in each of them, and there is no
      point in taking it from the local data. The putting of an empty object in its place in
      [mapContainers](/addon/src/js/sync/cloud/cloud.js#L1235) goes away.
    - **After the migration, not before it.** A gist of an old format has keys of its format, and they can be told from
      foreign ones only after the entries: what an entry took off is no longer in the data. That is why the migration entries
      still see a foreign key.
    - **A setting of the device written into the gist by hand** goes by the same rule. The requirement "The local-only
      settings stay local" promised it "is not read and stays": the merge did not read it, now it is not in the data
      the merge sees.
    - **The decision "to upload or not" does not depend on a foreign key:** it waits aside while the merge puts its
      marks, and comes back without a mark.
    - **The description of a container that only a foreign key names** leaves the `containers` of the gist at the first
      upload: `containers` is a key of the cloud, and the sync builds it by what the groups and the default group
      name. It was so before decision 11 too.

    What the rule does not close: a value inside a key of the cloud corrupted by hand — a container is named but not
    described (there was entry 90 of `BUGS.md`), a setting of a wrong type. This is another class: a check of the shape of
    the values at the entry, and the add-on does not defend itself against such data. Entry 90 is removed for this reason
    (the developer): the gist was extended by the user, and the add-on has the right not to work on it.

    The price: some ten lines in `cloud.js` and one pass over the top-level keys of the data of the gist per sync.

    Rejected:
    - **To give the pass only the groups and the default group, in `mapDataContainers`** — the first recommendation
      of the assistant. It closes one place of several: the next code that reads a key by its name will stumble the
      same way (the developer).
    - **To throw a foreign key out of the gist.** What the user has put there is theirs.
    - **To stop the sync with the error of incorrect data on a foreign key.** An extra key breaks nothing, and the sync would
      stand still for ever.
    - **The list of the keys of the cloud in `cloud.js`, `CLOUD_DATA_KEYS` with `containers` appended** — the first variant
      of the assistant. What the gist holds would be determined by the sync itself (the developer).
    - **To write `containers` into `CLOUD_DATA_KEYS`** (the developer, rejected after working it out). The constant is the
      keys of the data in the cloud, and `containers` is not a part of the data: so say
      [DESIGN-DATA.md](/docs/DESIGN-DATA.md) §1 and the spec `addon-data`. The first gist would take this key from the local
      data, which does not have it.

    The tests, before the code (decision 4): `cloud-sync.test.js` — the requirement "A key that is not of the cloud takes no
    part in a sync" of the spec `cloud-sync`. Both scenarios with `pinnedTabs` are red. "A key of no meaning through an
    upload" and "A local-only setting through an upload" are green before the code too: they guard that a key that waited
    aside came back into the gist. The gist is edited by the test itself, the upload it causes by a new local group. The
    requirement "The cloud holds its containers": "The cloud lacks the containers" and "An older cloud lacks the containers"
    are red, "The first gist of data that names no container" is green before the code too — it guards that the first gist
    holds an empty object.

13. **The default container has one name in the cloud, and the merge knows only it.**
    The add-on was conceived for Firefox, then the support was extended to other browsers, and only after that
    it turned out that IceCat calls the default container another way, `icecat-default` (the developer). The sync takes this
    into account by half (`BUGS.md` No. 89):
    - before the merge it translates the local data to the name of the cloud, then `firefox-default`
      ([cloud.js:243](/addon/src/js/sync/cloud/cloud.js#L243)), and after it — back to the name of the browser
      ([cloud.js:276](/addon/src/js/sync/cloud/cloud.js#L276)): the gist is one and the same for Firefox and for IceCat;
    - but two places inside the merge ask the browser for the name, `Constants.DEFAULT_COOKIE_STORE_ID`, though the data
      is already translated: the map of the containers in [mapDataContainers](/addon/src/js/sync/cloud/cloud.js#L1244) and
      the matching of the tabs in [matchTabs](/addon/src/js/sync/cloud/cloud.js#L537).

    What comes out in IceCat:
    - `icecat-default` lies in the map of the containers, `firefox-default` stands in the data, and the sync calls for it
      the function of an unknown id, and there is none for the local data: every sync fails with `mapMissingCookieStoreIdFunc
      is not a function`. The probe `sandbox/stable-cloud-upload/icecat-sync-probe.test.js`;
    - a tab of the gist without a container would not match the same local one: one is taken for a tab of
      `icecat-default`, the other has `firefox-default`. By the code, was not run: the sync fails before that.

    The design proceeded from the browser and the cloud having one name of the default container. In IceCat they are
    different.

    **The rule** (the developer): what "the default container" means for the cloud is said explicitly and in one place —
    the constant `CLOUD_DEFAULT_COOKIE_STORE_ID` in [cloud.js](/addon/src/js/sync/cloud/cloud.js). The name of the browser
    the sync itself does not read at all: after the merge the data is translated back by a function of `addon-data.js` that
    was called [mapDefaultContainer](/addon/src/js/addon-data.js#L74). Its second argument goes away (the developer): both
    of its calls, this one and the beginning of a restore of a backup, passed one and the same thing, the name of the
    browser. Together with this it gets a name by what it does — `AddonData.useBrowserDefaultContainer` (the developer): the
    former one did not say what it translates to.

    **The cloud has a name of its own, `cloud-container-default`** (the developer), and not the name of Firefox.
    - As long as the cloud took the name of Firefox, a place of the merge that mixes up the name of the browser with the name
      of the cloud passed all the tests: in Firefox the names were the same. This is how No. 89 hid. Now the names are the
      same in no browser, and such a place fails in the tests.
    - A name that got into the wrong data says itself where it came from.
    - `-default` stands at the end, as in the names of the browsers: the add-on recognises the default container by the
      function [Containers.isDefault](/addon/src/js/containers.js#L177), and its definition may still change
      (the developer). The sync does not start a check of the name of its own.

    **Any name of the default container becomes the name of the cloud in one place** —
    [mapDataContainers](/addon/src/js/sync/cloud/cloud.js#L1261), through which all the passes over the containers of the
    sync go, of the local data and of the gist alike: an id that `Containers.isDefault` considers the default container
    gets the name of the cloud. The intent was such from the very beginning — any name that fits the check is considered
    the default container (the developer) — but in the sync it got lost: the map of the containers knew the default
    container by an exact name, and another name from the gist it took for an ordinary container. What comes of it:
    - the separate translation of the local data to the name of the cloud before the merge
      ([cloud.js:246](/addon/src/js/sync/cloud/cloud.js#L246)) goes away: the same pass does it itself. Minus one
      pass over all the tabs per sync;
    - a gist with `firefox-default`, `icecat-default` or any other name of the default container the sync accepts
      and rewrites to the name of the cloud at the first upload;
    - a gist that was downloaded and restored as a backup works as before: the restore recognises the default container by
      the same `Containers.isDefault`.

    The price: a constant and one condition in `cloud.js`. In the gist a group without a container has
    `newTabContainer: 'cloud-container-default'` instead of `firefox-default`; format 6 is not published, there is no
    migration entry.

    Rejected:
    - **To replace `DEFAULT_COOKIE_STORE_ID` with `DEFAULT_COOKIE_STORE_ID_FIREFOX` in the two places** — the first
      proposal of the assistant. The name speaks of the browser and not of the role: the next place in the merge would again
      take the name of the browser (the developer).
    - **To leave the cloud the name of Firefox.** A mix-up of the names is not seen in Firefox.
    - **The name `cloud-stub-container`** (the developer, the first proposal). Without the substring `default` the add-on
      does not recognise the default container in it, and the word "stub" is taken by the record of a group
      `{id, uploadToCloud: false}`.
    - **To translate the data of the gist to the name of the cloud by a separate pass at the entry.** An extra pass over the
      tabs of the gist.

    The names of IceCat are measured (the developer ran a new round [round-51.js](/test-addon/tests/round-51.js) in IceCat
    153.9.0), the fact is [BEHAVIOR-CREATE-TABS.md](/docs/BEHAVIOR-CREATE-TABS.md) §73:
    - the browser calls itself `IceCat` and `GNU`: by this pair [constants.js](/addon/src/js/constants.js) picks
      the name of the default container;
    - a tab without a container is in `icecat-default`;
    - the containers are called `icecat-container-N`, and not `firefox-container-N`. The add-on neither builds nor parses the
      id of a container by its prefix, the code does not depend on this;
    - `tabs.create` with `firefox-default` is rejected by IceCat. A foreign name does not reach `tabs.create`:
      [Tabs.create](/addon/src/js/tabs.js#L563) brings any name of the default container to the name of the browser.

    The tests, before the code (decision 4): `cloud-sync.test.js` — four scenarios of the requirement "The default container
    has one name in the cloud" of the spec `cloud-sync`. Red — "The name of the default container in the cloud", "A browser
    with another name of the default container" and "A cloud that names the default container another way".
    Green before the code too — "A tab without a container stays through a sync": it guards the matching of the tabs, which
    with the name of the browser instead of the name of the cloud will now not come together in Firefox either. The browser
    is called IceCat by the test through the setting `browser` of the stub; the group in it is without tabs: the stub gives a
    tab `firefox-default` in any browser, and the add-on, which considers `icecat-default` the default name, tries to open
    such a tab anew.

    **A group the cloud removes gets its containers back** (a finding of the check of the group).
    Before the merge the containers of all the local groups are translated to the names of the merge. A group the cloud
    removed the merge puts separately, into `changes.local.groupsToRemove`
    ([cloud.js:900](/addon/src/js/sync/cloud/cloud.js#L900)), and the translation back went only over the groups that are
    left. It was written into the storage with the names of the merge
    ([cloud.js:291](/addon/src/js/sync/cloud/cloud.js#L291)) and got like that into the record of the undo of the removal.
    After "Undo the removal":
    - a group with a container lost it: `mapped-container-N` is not known by the browser, and the cleaning of the removed
      containers took it off. It was so before this change too;
    - a group without a container came back with `cloud-container-default` — new, from the cloud's own name: the former
      `firefox-default` was right in Firefox by chance.

    The probe `sandbox/stable-cloud-upload/removed-group-containers-probe.test.js`. The design proceeded from all
    the local groups the sync saves lying in `localData.groups`.

    The rule: the translation back goes over all the groups the turn saves — the ones that are left and the ones being
    removed. [syncContainers](/addon/src/js/sync/cloud/cloud.js#L1190) gets `changes` whole and takes
    the groups being removed from it itself (the developer). The tests — the requirement "A group the cloud removes keeps its
    containers" of the spec `cloud-sync`, both scenarios are red before the code.

## Risks / Trade-offs

- [the lists of the keys in `addon-data.js` may diverge between versions of the add-on: two devices give a different text of
  the same data] → There is no circle of uploads then: the comparison goes by content and does not see the order of the
  keys (decision 1). Only the order of the keys in the gist changes, from upload to upload, while the devices are on
  different versions.
- [a key was added to `prepareForSaveTab`, and not to the list of `addon-data.js`] → The key stands after the known ones, by
  its name: the order is still one on all devices. The divergence is caught by a guard test (decision 1). A group has no such
  divergence: its list is the keys of `NEW_GROUP`.
- [all the hotkeys were removed from the defaults, and the list of the keys of a hotkey has nowhere to come from] →
  `addon-data.js` throws at loading: the background does not start, and this is seen in the very first test (decision 1).
- [the sorting in place deletes and assigns anew the keys of an object] → Only when the order is not the right one, and only
  in the data of the cloud and in the data of a backup: nobody sorts the local side of a sync and the live tabs (decision
  1).
- [the own comparison function will diverge from what the text of JSON considers equal] → It holds one difference from the
  text: the order of the keys. The rest — an array by the order, a key without a value — is as in the text, and
  `utils.test.js` guards this.
- [a subscriber of the storage with `skipEqual` does not learn about a write that changed only the order of the keys] → The
  value is the same for it. There is one such subscriber, the mirror of the settings: in the contexts that did not write, it
  stays with the former order of the keys, and no comparison of the add-on sees this (decision 6).
- [the browser stub gives the whole area of `storage.local` in the order of the write, and the browser — by the names
  (`BEHAVIOR-STORAGE.md` §12)] → The tests of the sorting look at the backup file and at the gist, not at the storage. The
  divergence is written down as postponed tests of the stub, outside this change (a finding of `proposal.md`).
- [the comparison will not see a difference that was worth uploading] → Two keys of a tab are substituted, and only when the
  gist has them. Everything else is still compared whole (decision 2).
- [the icon on the site has changed, and the gist has the old one for long] → It goes with the first real edit. The old icon
  of the same site is seen only at a tab that is not loaded.
- [the title of an archive is taken from the cloud, and on this device it was more exact] → A trust in the cloud: the one who
  uploaded last is right, as with the other keys of an archive (decision 3).
- [the local list of containers changes its order without an edit of the user, and the group is written into the storage] →
  Once per divergence of the order. The add-on reads the list as a set, and the window of a group shows the ticks in the
  order of the containers of the browser (decision 5).

## Migration Plan

The data format does not change, no migration entry and no script are needed. The gist gets into order at the first upload
that has a reason, the backup file — at the next backup. The name of the default container in the gist changes at the same
moment: a gist with the former name the sync reads (decision 13). A rollback is a return of the files of the group.
