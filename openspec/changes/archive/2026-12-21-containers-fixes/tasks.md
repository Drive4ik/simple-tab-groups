# Tasks

Common to the groups:

- The code, the tests and the docs of this change were written before its artifacts (the first finding of
  `proposal.md`). A task is ticked when its work already lies in the working tree and agrees with what the task says.
- A test of a scenario is named by the name of the scenario, a scenario with a table has a test per row:
  `<scenario>: <the first cell of the row>`. A `describe` block is named by the name of the requirement. A test
  without a scenario is named in lower case and says what happens and what is expected.
- `npm run test` is green by the end of every group.

## 1. A fact of the browser: a tab of a removed container after a restart

- [x] 1.1 [round-36.js](/test-addon/tests/round-36.js): the check R36.03 — the tabs of a removed container, a plain
  and a hidden one, after a restart of the browser: under which id they come back, what the containers and the
  cookies API answer, which numbers the containers created afterwards get.
  [test-addon/README.md](/test-addon/README.md): R36.03 in the list of the checks with a restart and in the row of the
  round. Check: the round needs no run on the stub, the developer runs it in the browser.
- [x] 1.2 [BEHAVIOR-CREATE-TABS.md](/docs/BEHAVIOR-CREATE-TABS.md): a new fact §72 by the run of R36.03, a link to it
  in §60. Check: the expectations of R36.03 in the round are the same as in §72.

- The user's check: the round `round-36` in `test-addon`, with a restart of the browser at R36.03, — every check
  agrees with the expectations.

## 2. A container that is gone

Decisions 1–5 of `design.md`.

- [x] 2.1 Tests:
  - a new [containers.test.js](/addon/test/containers.test.js), the spec `containers`:
    - the block "A container that is gone leaves the groups" — the scenarios "The container of a group is removed"
      and "A container is removed while the add-on starts";
    - the block "A read of a container that is gone gives what the cleaning will leave" — the scenarios "The title
      of the group", "A new tab of the group" and "A tab is created under a container that is gone", a test per row
      of the table. Without a scenario: what `Containers.isTemporary` and `Containers.get` answer for an id that is
      not there; the fallback container; the group for a plugin; the exclusion from the reopening;
    - a block without a requirement — a tab of a closed window waits for a window, and its container is not there:
      with both variants of the settings of the group;
  - [addon-data.test.js](/addon/test/addon-data.test.js), the spec `addon-data`:
    - the block "The data that leaves the add-on names no container that is gone" — the scenarios "An open tab of a
      container that is gone", a test per row of the table, and "The default group names a container that is gone".
      Without a scenario: a sync with such a tab; the archiving and the removal with the undo of a group with such a
      tab;
    - the block "A tab of an archived group outlives its container" — the scenarios "The container is removed while
      the add-on works" and "The removal of an archived group is undone". Without a scenario: the start finds the
      container gone and a backup does not describe it, by five variants of the settings of the group; a backup
      describes the container, and the profile has it under another id; a sync and a tab taken out of the archive.

  Check: `node --test addon/test/containers.test.js addon/test/addon-data.test.js` is green; every scenario of the
  two specs, the manual ones aside, has a test of its name. The header of `containers.test.js` and
  [addon/test/README.md](/addon/test/README.md) say that the file has a spec.
- [x] 2.2 Code:
  - [groups.js](/addon/src/js/groups.js): [DEFAULT_NEW_TAB_CONTAINER](/addon/src/js/groups.js#L31);
    [replaceContainerIds](/addon/src/js/groups.js#L1148);
    [replaceGoneContainers](/addon/src/js/groups.js#L1186),
    [replaceGoneContainersInDefaultGroup](/addon/src/js/groups.js#L1205) and
    [replaceGoneContainersInStorage](/addon/src/js/groups.js#L1223) in place of `normalizeContainersInGroups` and
    `normalizeContainersInDefaultGroup`; the cleaning is called by [addUndoRemove](/addon/src/js/groups.js#L695),
    [restore](/addon/src/js/groups.js#L733) and [archiveToggle](/addon/src/js/groups.js#L1035);
    [addListeners](/addon/src/js/groups.js#L315) and `removeListeners` in place of the subscription in the body of
    the module; [getTitle](/addon/src/js/groups.js#L1424) and
    [mapForExternalExtension](/addon/src/js/groups.js#L1106) name a fallback container;
  - [tabs.js](/addon/src/js/tabs.js): [getNewTabContainer](/addon/src/js/tabs.js#L2064) reads the container of the
    group with a fallback and does not hold an exclusion of a removed container; a new
    [getContainerToOpenIn](/addon/src/js/tabs.js#L2084), called by [create](/addon/src/js/tabs.js#L563);
  - [containers.js](/addon/src/js/containers.js): [get](/addon/src/js/containers.js#L270) takes a fallback
    container;
  - [addon-data.js](/addon/src/js/addon-data.js): [load](/addon/src/js/addon-data.js#L14) cleans the groups and the
    default group before it describes the containers;
  - [background.js](/addon/src/background.js): [init](/addon/src/background.js#L1552) cleans the storage right
    before [addEvents](/addon/src/background.js#L393) and decides about the blocking handler by the groups after the
    cleaning; `Groups.addListeners` and `Groups.removeListeners` among the listeners of the background;
  - the pages: [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js),
    [edit-group.vue](/addon/src/components/edit-group.vue), [Popup.vue](/addon/src/popup/Popup.vue) and
    [Manage.vue](/addon/src/manage/Manage.vue) compare the container of a group with
    `Groups.DEFAULT_NEW_TAB_CONTAINER`; the popup reads the container of a tab with a fallback.

  Check: `npm run test`; `rg "normalizeContainers" addon/src` finds nothing.
- [x] 2.3 Docs: [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) — the new §8 "the containers the data names" and §9 "the
  container of a tab in a group" with the tables of the rule; [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6 — the
  default group is cleaned together with the groups; [DESIGN-EVENTS.md](/docs/DESIGN-EVENTS.md) §5 — the decision
  about the blocking handler is taken after the cleaning. Check: the docs have no names of local variables and no
  line numbers.

- The user's check:
  - `npm run test` — all the tests are green;
  - give a group a container, remove it in the settings of the browser — the name of the group on the button and in
    the menu of a tab is without a container, in the settings of the group the container is "no container";
  - archive a group with a tab of a container, remove the container, take the group out of the archive — the tab is
    in its place, in a temporary container;
  - turn the add-on off, remove the container of a group, turn it on — the group has no container, there are no
    errors on the debug page.

## 3. The events of the containers

Decision 6 of `design.md`.

- [x] 3.1 Tests:
  - [containers.test.js](/addon/test/containers.test.js), the spec `containers`:
    - the block "The add-on tells of the containers by events" — the scenarios "A container is created, renamed and
      removed", "A temporary container comes and goes", "A container is renamed into a temporary one and back" and
      "The title of the temporary container is changed". Without a scenario: a temporary container got another
      color;
    - the block "The title of a group follows the name of its container" — the scenarios "A container is renamed"
      and "The temporary container gets another title";
  - [shared-state.test.js](/addon/test/shared-state.test.js): the two tests about the two instances of
    `containers.js` in the background speak of the events of the channel, not of `Containers.onChanged`.

  Check: `node --test addon/test/containers.test.js addon/test/shared-state.test.js` is green.
- [x] 3.2 Code:
  - [containers.js](/addon/src/js/containers.js): `on` and `off` of the channel `containers`;
    [send](/addon/src/js/containers.js#L59), [sendSynced](/addon/src/js/containers.js#L49) and
    [sendChanged](/addon/src/js/containers.js#L67); [onCreated](/addon/src/js/containers.js#L117),
    [onUpdated](/addon/src/js/containers.js#L133) and [onRemoved](/addon/src/js/containers.js#L165) raise `added`,
    `updated`, `removed`; [updateTemporaryContainerTitle](/addon/src/js/containers.js#L328) — `updated.temporary`;
    `onChanged` and its list of subscribers in the shared state go;
  - the subscribers: [groups.js](/addon/src/js/groups.js) —
    [redrawGroupsOfContainer](/addon/src/js/groups.js#L1256) on `updated` with a new name and on
    `updated.temporary`; [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js) and
    [edit-group.vue](/addon/src/components/edit-group.vue) — `Containers.on('changed')`.

  Check: `npm run test`; `rg "onChanged\(" addon/src/js/containers.js` finds nothing.
- [x] 3.3 Docs: [DESIGN-MESSAGES.md](/docs/DESIGN-MESSAGES.md) §6 — the channel `containers` and the table of its
  events; [DESIGN-MODULES.md](/docs/DESIGN-MODULES.md) §1 and §2 — the shared state of `containers.js` without a
  list of subscribers; [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) — the title of the temporary container and
  `updated.temporary`. Check: the table of the events in the doc and the requirement of the spec `containers` name
  the same events and fields.

- The user's check:
  - `npm run test` — all the tests are green;
  - open the popup and the window of the settings of a group, create a container in the settings of the browser — it
    appeared in the list of the containers of the group without a reload of the page;
  - rename the container of a group that has one — the name on the button and in the menu of a tab is the new one;
  - for a group with "new tabs — in a temporary container" change the title of the temporary container in the
    settings of the add-on — the name on the button is the new one.

## 4. A backup, a restore and a sync

Decisions 1, 7 and 8 of `design.md`.

- [x] 4.1 Tests in [addon-data.test.js](/addon/test/addon-data.test.js), the spec `addon-data`: the block "A restore
  makes the containers the restored data names" — the scenarios "A backup describes containers no tab is in" and
  "The settings of a backup are restored without its groups".

  Check: `node --test addon/test/addon-data.test.js` is green.
- [x] 4.2 Code:
  - [addon-data.js](/addon/src/js/addon-data.js): [replaceContainerIds](/addon/src/js/addon-data.js#L31),
    [getContainerIds](/addon/src/js/addon-data.js#L41), [mapDefaultContainer](/addon/src/js/addon-data.js#L53) and
    the description of the containers of the data; `getToExport` and `mapDefaultContainer` leave
    [containers.js](/addon/src/js/containers.js);
  - [background.js](/addon/src/background.js), [restoreBackup](/addon/src/background.js#L1251): the needed
    containers — by the ids of the restored groups and of the default group; the replacement of the ids in one
    pass; the cleaning of the restored groups;
  - [manage-addon-backup.vue](/addon/src/options/manage-addon-backup.vue): `containers` go into a restore with the
    groups or with the general settings; the pinned tabs are a choice of their own, and it alone is enough for the
    restore to be available;
  - [cloud.js](/addon/src/js/sync/cloud/cloud.js): the passes over the containers go through `AddonData`; the
    temporary containers get one name right after the read of the local data
    ([sync](/addon/src/js/sync/cloud/cloud.js#L129)).

  Check: `npm run test`; `rg "eachGroupContainerKeyMap|getToExport" addon/src` finds nothing.
- [x] 4.3 Docs: [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §7 — a restore and the containers;
  [DESIGN-DATA.md](/docs/DESIGN-DATA.md) — `containers` go with the groups or with the settings, the pinned tabs are
  a choice of their own; [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md) §6 — the passes over the containers of the
  data live in `addon-data.js`. Check: the docs have no names of local variables and no line numbers.

- The user's check:
  - `npm run test` — all the tests are green;
  - save a backup with a group that opens its tabs in a container, remove the container, restore the backup — the
    container is created, the group names it;
  - in the settings give the default group a container, save a backup, remove the container, restore only the
    general settings from the backup — the container is created, a new group opens its tabs in it;
  - a sync of two profiles with a group that has a tab in a temporary container passes, as before.

## 5. The common id of a container in a sync

Decisions 10 and 11 of `design.md`. The group grew out of the findings of `proposal.md`.

- [x] 5.1 Tests in [cloud-sync.test.js](/addon/test/cloud-sync.test.js), the spec `cloud-sync`: the block "The sync
  tells a container by its name, color and icon" — the scenarios "A container the device lacks", "A container with
  `default` in its name" and "A tab stays in its container through a sync". Without a scenario, in the same block: a
  group with such a tab was archived on another device — the storage holds the tab with its container.

  Check: the tests are red before the code. "A container with `default` in its name": the tab has no container in
  the cloud. "A tab stays in its container through a sync": the tab is closed, a copy without a container is in its
  place. The archive: the tab has no container in the storage. "A container the device lacks" is red on a copy of the
  sources without the line that puts the created container into the descriptions: the cloud holds a description
  without a name, a color and an icon.
- [x] 5.2 Code in [cloud.js](/addon/src/js/sync/cloud/cloud.js):
  - [mapContainers](/addon/src/js/sync/cloud/cloud.js#L1190): the common id is a label `mapped-container-N`, one for
    a string "name + color + icon"; the string is the key of a map inside the function;
  - [syncContext](/addon/src/js/sync/cloud/cloud.js#L222): the keys `localContainers`, `localContainersMap` and
    `cloudContainersMap`; `mapContainers` and [syncContainers](/addon/src/js/sync/cloud/cloud.js#L1144) get the
    context as the third argument and read the maps and the descriptions from it;
  - [sync](/addon/src/js/sync/cloud/cloud.js#L129): the key `containers` is taken off the local data at the read and
    goes into the first gist only; `delete localData.containers` at the end of `syncContainers` goes;
  - [mapDataContainers](/addon/src/js/sync/cloud/cloud.js#L1215): the argument is named by what it does —
    `mapMissingCookieStoreIdFunc`.

  Check: the tests of task 5.1 are green; `npm run test`; `rg "localData\.containers|containers\.map\b" addon/src`
  finds nothing; the probes `sandbox/review-index/default-name-same-device-probe.test.js` and
  `sandbox/review-index/new-cloud-container-probe.test.js` print for the container `my default` the same as for
  `Work`.
- [x] 5.3 Docs: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §7 — the step "the containers of the two
  sides get common ids": that it is a label without text of the user, and why; §5 — two containers that look the
  same are one to the sync; [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §8 — the common ids of a sync in the list of
  the passes. `BUGS.md`: the records No. 60 and No. 88 are removed (the developer confirmed). Check: the docs have no
  names of local variables and no line numbers.

- The user's check:
  - `npm run test` — all the tests are green;
  - create a container `my default`, open a tab in it in a group, run a sync — in the gist the tab has
    `cookieStoreId` of the form `cloud-container-N`, `containers` has a record with the name `my default`;
  - change the title of that group in the gist and run a sync once more — the tab is the same and in the same
    container, the title of the group is the new one;
  - a sync on a profile that has no container a group of the gist names — the container is created, the gist holds
    its description with the name, the color and the icon.

## 6. The color of the temporary container

Decision 12 of `design.md`. The group grew out of a finding of `proposal.md`.

- [x] 6.1 A test in [containers.test.js](/addon/test/containers.test.js), the spec `containers`: the block "The
  temporary container has a color the browser has" — the scenario "The color of a temporary container". Check: the
  test is red before the code, `toolbar` against `gray`.
- [x] 6.2 Code: [containers.js](/addon/src/js/containers.js) — `color: 'gray'` of the temporary container
  ([containers.js:91](/addon/src/js/containers.js#L91)). `BUGS.md`: the record No. 87 is removed, the paragraph about
  this color is taken out of the record No. 53 (the developer confirmed). Check: the test of task 6.1 is green;
  `npm run test`.

- The user's check:
  - `npm run test` — all the tests are green;
  - the dark theme, a group with "new tabs — in a temporary container": the icon of the container at the group in
    the popup, the manager and the window of the settings of the group has the color of the text;
  - in the console of the popup `getComputedStyle(document.querySelector('.identity-color-gray'))`: `fill` and
    `color` are the same.
