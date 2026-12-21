# Proposal

## Why

A container that was removed in the browser leaves only the keys of a group. A tab of an archived group, a tab of a
group after its removal is undone, a backup and a sync go on naming a container that is not there: such a tab cannot
be created, and an empty description of a container goes into the backup and into the cloud. The cleaning is
subscribed in the body of the module and misses a container removed during the start.

The pages and the modules learn of the containers by one event without data, `Containers.onChanged`: a subscriber
does not know what exactly changed, so the button and the menus are not drawn anew when the container of a group was
renamed. A restore of a backup creates only the containers of the tabs: a container a key of a group or the default
group names stays a foreign id.

## What Changes

- **A container that is gone leaves the data, and the tab stays.** A key of a group and of the default group loses
  it. A tab gets its container by the settings of its group, as a tab of any other container does; where the
  settings keep the container of a tab, a temporary one stands in for the one that is gone. A tab of the user is
  never removed for its container, an open tab stays as it is:
  - one place knows where a group names a container:
    [Groups.replaceContainerIds](/addon/src/js/groups.js#L1148); the cleaning is
    [Groups.replaceGoneContainers](/addon/src/js/groups.js#L1186), for the default group and for the storage — two
    functions next to it;
  - the cleaning is called by everything that saves or opens a group that does not come from the storage: the
    archiving, the removal with the undo, the undo of a removal, the data for a backup and a sync
    ([AddonData.load](/addon/src/js/addon-data.js#L14)), the restore of a backup;
  - the storage is cleaned when a container is removed and once at the start, right before the background begins to
    hear the browser;
  - a read before the cleaning gives what the cleaning will leave: [Containers.get](/addon/src/js/containers.js#L270)
    takes a fallback container.
- **The events of the containers.** `Containers.on` on the channel `containers`: `added`, `updated`, `removed`,
  `updated.temporary`, each followed by `changed` and `changed:keys`. `Containers.onChanged` goes. **BREAKING** for
  the code of the add-on: the subscribers move to `Containers.on('changed')`.
- **The button and the menus follow the name of the container of a group**: they are drawn anew when the container
  was renamed and when the title of the temporary container changed.
- **A restore of a backup creates the containers the restored data names**: the tabs, the keys of a group and the
  default group. The restore dialog hands over the descriptions of the containers with the general settings too: the
  default group comes with them.
- **The passes over the containers of the data as a whole live in [addon-data.js](/addon/src/js/addon-data.js)** and
  go through the groups: what goes to a backup and to the cloud, the common names of a sync, the new ids of a restore.
- **The sync gives every temporary container one name before the merge**, not inside it.
- **The common id of a container for the time of the merge is a label without text of the user.** The containers of
  the two sides with the same name, color and icon get one label `mapped-container-N` in place of the string "name +
  color + icon": the merge hands the data to code that reads the value as the id of a container. The sync keeps the
  maps of the containers in its context, not on the data: the local data carries no key `containers` from its first
  line.
- **The temporary container is named by a color the browser has**: `gray` in place of the former name `toolbar`.
- **Facts of the browser**: a tab of a removed container stays open under its id, and outlives a restart of the
  browser (`BEHAVIOR-CREATE-TABS.md` §60 and §72, round 36 of `test-addon`).

The user will notice:
- removed a container — the tabs of the archive stayed, when opened they are in a temporary container or in the
  container of the group;
- renamed a container — the name on the button and in the menus changed at once;
- restored a backup in which a group opens its tabs in a container — the container appeared, even when the backup
  has no tab of it;
- a tab of a container with the word `default` in its name stays in its container after a sync, and is not created
  anew without it;
- the icon of the temporary container at a group is seen in the dark theme: it has the color of the text.

Out of the scope of the change:
- the open records of `BUGS.md` about the containers in a backup and in a restore (No. 53, 62, 66, 80, 82, 84, 85,
  86) and about IceCat (No. 89);
- two containers of a device with the same name, color and icon: to the sync they are one container. It is decided
  so, the record `BUGS.md` No. 60 is closed without a fix (the finding below).

## Capabilities

### New Capabilities

- `containers`: the containers of the browser as the add-on works with them — the events about them, the temporary
  container and its color, and what becomes of a group and of a tab when the container they name is gone.

### Modified Capabilities

- `addon-data`: three new requirements — the data that leaves the add-on names no container that is gone; a tab of
  an archived group outlives its container; a restore creates the containers the restored data names.
- `cloud-sync`: a new requirement — the sync tells a container by its name, color and icon, whatever the name is.

## Impact

- Code: [containers.js](/addon/src/js/containers.js), [groups.js](/addon/src/js/groups.js),
  [tabs.js](/addon/src/js/tabs.js), [addon-data.js](/addon/src/js/addon-data.js),
  [background.js](/addon/src/background.js), [cloud.js](/addon/src/js/sync/cloud/cloud.js).
- Pages: [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js),
  [edit-group.vue](/addon/src/components/edit-group.vue), [Popup.vue](/addon/src/popup/Popup.vue),
  [Manage.vue](/addon/src/manage/Manage.vue),
  [manage-addon-backup.vue](/addon/src/options/manage-addon-backup.vue).
- Tests: a new [containers.test.js](/addon/test/containers.test.js),
  [addon-data.test.js](/addon/test/addon-data.test.js), [cloud-sync.test.js](/addon/test/cloud-sync.test.js),
  [shared-state.test.js](/addon/test/shared-state.test.js), [addon/test/README.md](/addon/test/README.md).
- Facts of the browser: [round-36.js](/test-addon/tests/round-36.js), [test-addon/README.md](/test-addon/README.md),
  [BEHAVIOR-CREATE-TABS.md](/docs/BEHAVIOR-CREATE-TABS.md).
- Docs: [DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §7–§9, [DESIGN-MESSAGES.md](/docs/DESIGN-MESSAGES.md),
  [DESIGN-MODULES.md](/docs/DESIGN-MODULES.md), [DESIGN-SETTINGS.md](/docs/DESIGN-SETTINGS.md),
  [DESIGN-DATA.md](/docs/DESIGN-DATA.md), [DESIGN-EVENTS.md](/docs/DESIGN-EVENTS.md),
  [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §5 and §7.
- `BUGS.md`: the records No. 60, 87 and 88 go; from the record No. 53 — the paragraph about the color of the
  temporary container.
- The format of the data and the format of the gist do not change, there is no migration entry: the label of the
  common id lives for one sync and does not get out.

## Findings

<!-- For the assistant: before any work on this change, read openspec/config.yaml in full: its context and its rules are the user's rules. -->

- [x] ✅ The code and the tests of this change were written before its specs. The tests are named as tests without a
  scenario, while by the rule of [addon/test/README.md](/addon/test/README.md) a scenario of a spec has a test of
  its name.

  Choose a way:
  - [x] (recommended) The specs describe the promises to the user, with ordinary names of scenarios. A test that
    stands on a scenario gets another name, its block — the name of the requirement; the body of a test is not
    touched. The other tests stay tests without a scenario.
    - Decision: done (the developer chose this way). The tests of the scenarios and their blocks are named by the
      specs in the tasks 2.1, 3.1 and 4.1, the bodies of the tests did not change.
  - [ ] The scenarios are named word for word as the existing tests, the tests are not touched.
  - [ ] Every existing test becomes a scenario, all of them are renamed.
- [ ] The requirement "A restore makes the containers the restored data names" of the spec `addon-data` has no
  scenario for a malformed description of a container in a backup, though the rule of the specs asks for one. Such a
  description now breaks the restore: `BUGS.md` No. 66 (an empty description) and No. 86 (an icon or a color the
  browser does not know). The scenario will come together with their fix.
- [x] ✅ The section Purpose of the spec `events` lists the modules with `on` and does not name `Containers.on`. A
  delta cannot change the Purpose: the line in [openspec/specs/events/spec.md](/openspec/specs/events/spec.md) has
  to be added by hand.
  - Decision: `Containers.on` is added to the list of the Purpose by hand, after the archive (the developer).
- [x] ✅ A tab of a container with the word `default` in its name goes to the cloud without a container (`BUGS.md`
  No. 88).
  - For the time of the merge the sync replaced the id of a container by the string "name + color + icon". The
    record of a group for the cloud is prepared by [prepareForSaveTab](/addon/src/js/tabs.js#L2008), and it asks
    [Containers.isDefault](/addon/src/js/containers.js#L177). That one takes any string with `default` for the
    default container: the string of the container `my default` is such a one, and the key `cookieStoreId` falls out
    of the tab.
  - Then it gets worse: a tab of the cloud without a container does not match the local one
    ([matchTabs](/addon/src/js/sync/cloud/cloud.js#L548)), and the next sync that trusts the cloud closes the local
    tab and creates a copy without a container. The probe
    `sandbox/review-index/default-name-same-device-probe.test.js`.
  - The substring `default` in `isDefault` stands on purpose, it is not to be changed (the developer).
  - Decision: the common id is a label `mapped-container-N`, the string stays the key of a map inside
    [mapContainers](/addon/src/js/sync/cloud/cloud.js#L1190). Decision 10 of `design.md`, the requirement of the spec
    `cloud-sync`, task group 5. The record No. 88 is removed.
- [x] ✅ The line that puts a container the sync created into the descriptions of the containers
  ([cloud.js:1158](/addon/src/js/sync/cloud/cloud.js#L1158)) was guarded by no test. Without it a container the
  device lacks goes to the cloud without a name, a color and an icon, and the next sync fails. The probe
  `sandbox/review-index/new-cloud-container-probe.test.js`.
  - Decision: the scenario "A container the device lacks" of the spec `cloud-sync` and its test, task 5.1.
- [x] ✅ The maps of the containers of the sync lay on the data: `localData.containers.map` and
  `cloudData.containers.map` — a map among the ids of the containers, and the key `containers` of the local data was
  deleted at the end of `syncContainers`, so that it would not get into the storage.
  - Decision: the maps and the snapshot of the containers of the browser live in the context of the sync
    ([syncContext](/addon/src/js/sync/cloud/cloud.js#L222)); the key `containers` is taken off the local data at the
    read ([cloud.js:240](/addon/src/js/sync/cloud/cloud.js#L240)) and goes into the first gist only. Decision 11 of
    `design.md`, task 5.2 (the developer).
- [x] ✅ The icon of the temporary container at a group is black in the dark theme (`BUGS.md` No. 87).
  `Containers.TEMPORARY` held the color `toolbar`, the former name of the color `gray`. The containers API still
  takes it, but there is no class `identity-color-toolbar` in the styles of the browser, starting with Firefox 153:
  the icon does not get the color of the text.
  - Decision: `gray` ([containers.js:91](/addon/src/js/containers.js#L91)). Decision 12 of `design.md`, the
    requirement of the spec `containers`, task group 6. The developer checked it in both themes; the record No. 87
    is removed.
- [x] ✅ The sync swaps two containers of a device with the same name, color and icon for each other (`BUGS.md`
  No. 60): the reverse map of the common ids is built by turning the forward one over, and under one common id the
  last container is left. After a sync the keys of a group, a tab of an archived group and the default group that
  named the first one name the second, with its cookies. The probe
  `sandbox/review-index/twin-containers-probe.test.js`.

  Choose a way:
  - [ ] (recommended) A place of the data goes back to the container it named before the merge: the sync remembers
    it on the forward pass. The cost: about 25 lines and a new contract of `Groups.replaceContainerIds`, which has
    to tell where an id stands.
  - [ ] The reverse map prefers the one of the two the data names. It does not fix the case when the add-on uses
    both.
  - [x] Leave it as it is and record it as a limit (the developer): the user cannot tell such containers apart
    either, and the rework is out of proportion to the case.
    - Decision: the limit is recorded in [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §5 and in the
      requirement of the spec `cloud-sync`. The record No. 60 is removed.
- [ ] The branch about a temporary container in the second pass of `syncContainers`
  ([cloud.js:1172](/addon/src/js/sync/cloud/cloud.js#L1172)) does not fire in the ordinary scenarios: the temporary
  containers are replaced by one name before the merge. Remove it?
  - Decision: nothing is done. The branch fires when the sync creates a container from the cloud, and its name and
    its new number coincided with the name of a temporary container: then it gives the cloud `temporary-container`,
    and that is right. The probe `sandbox/review-index/temp-branch-probe.test.js`.
- [ ] A cloud that names a container and does not describe it stops the sync with a raw error `TypeError`, not with
  the error of a gist with incorrect data, as the other damage does (the requirement "Damaged cloud data stops the
  sync" of the spec `cloud-sync`). So the new requirement of the spec `cloud-sync` has no scenario for such a cloud.
  The probe `sandbox/review-index/undescribed-cloud-container-probe.test.js`. Recorded in `BUGS.md` No. 90.
