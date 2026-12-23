# Uploading a group to the cloud — `uploadToCloud`

The group option "Upload to the cloud" (`group.uploadToCloud`, `true` by default). Unchecked, the
group becomes **local**: its content and settings neither go to the cloud nor come from it — on
this device and on every other one, because by `id` it is one and the same group. This document
describes how the cloud sync (`addon/src/js/sync/cloud/cloud.js`, function `syncGroupUpload`)
treats such a group, and how an attempt of the sync runs, is retried and reported (§7).

## 1. Terms

| Term | Meaning |
| - | - |
| Full record | The group in the gist as it is: every key, the tabs, `uploadToCloud: true` |
| Stub | The group in the gist as `{id, uploadToCloud: false}` — nothing else. The group keeps its place in the `groups` array, the content is gone |
| Local copy | A group on a device with `uploadToCloud: false`. The copies of one group on different devices live independently and drift apart |
| Sync memory | After a successful sync, `storage.lastSync` keeps the gist (`gist.id`, `fileName`, `contentSha`, `updatedAt` — the clock of GitHub, shown as the last update of the cloud), three lists of ids: `uploadedGroupIds` — my groups that were uploaded; `localOnlyGroupIds` — my local copies; `stubGroupIds` — the stubs in the cloud; and `time` — the moment of the sync in the clock of this device, taken after the tabs from the cloud are created and before the upload, also the anchor of the auto-sync alarm (`getLastSyncTime`). The memory of another gist or file name is not used |
| Keep local tabs since | Trust cloud: a local tab absent in the cloud record of its group is kept and uploaded when its `lastAccessed` is later than this moment, else it was removed on another device. `lastAccessed` is the moment the tab was created or last lost the focus, and the active tab of a window reads as now (BEHAVIOR-CREATE-TABS.md §58). The moment is `time` of the sync memory, in the clock of this device like `lastAccessed`; a manual trust cloud (the button, a restore of a revision) takes now instead — no local tab absent in the cloud survives, the active tab of each window aside; no memory, or `time` still in the future at the sync (the clock was set back) — nothing is removed. The gaps — §5 |
| NewCloudGroups mark | "The cloud has not seen this group yet" (`sync/new-cloud-groups.js`): the group is uploaded instead of being removed as "removed on another device". Set on creation, undo-remove, backup restore and when the checkbox is turned on; cleared only after the group went to the cloud as a full record |
| Trust local / trust cloud | The sync branch: the cloud has not changed since my last sync (the file blob sha of the gist equals `contentSha` of the sync memory — the content, not a clock) → local wins; it has → the cloud wins; no gist yet → local, the first gist is made of the local data. A manual sync picks the branch explicitly, and a manual trust in the cloud without a gist is a failure (§7) |
| Local | What belongs to the device the code runs on, in a sync and in a restore of a backup: the local data, a local group, the local default group, a local value — as the code names it (`localData`, `localGroup`, `TRUST_LOCAL`). "Device" is said only where one of several devices is meant: another device, each device, this device and the others. What never goes to the cloud is local-only: a local-only group (the local copy above), a local-only setting (`LOCAL_ONLY_OPTION_KEYS`, `DESIGN-DATA.md` §1) |

## 2. The rules per group

`Copy` is the local group, `cloud` is its record in the gist, "last sync" is the sync memory.
"The regular path" is the existing sync: merging settings and tabs (trust cloud) or uploading
(trust local), creating and removing groups as for any group.

The principle: the sync tells **my** checkbox change from **another device's** by the memory
about my own groups. Last sync the group was my local copy and now the checkbox is on → I turned
it on. It was uploaded and now the checkbox is off → I turned it off. Nothing remembered (a new
gist, a group that came from a backup or an undo-remove) → the cloud wins.

### Trust cloud

| Row | Copy | Cloud | What the sync does |
| - | - | - | - |
| C1 | `uploadToCloud: true` | full | the regular merge; a copy that **was local last sync** merges by union (§3) |
| C2 | `uploadToCloud: true` | stub | last sync it **was my local copy** → I turned the upload on: the full record replaces the stub. Otherwise → another device turned it off: the copy gets `uploadToCloud: false`, its content is left alone |
| C3 | `uploadToCloud: true` | none | as before: new to the cloud (mark, first sync) → upload; otherwise remove locally — "removed on another device" |
| C4 | `uploadToCloud: false` | full | last sync it **was uploaded** → I turned the upload off: a stub replaces the record. Otherwise → another device turned it on: the regular merge, `uploadToCloud: true` comes from the cloud with the other settings, the tabs merge by union (§3) |
| C5 | `uploadToCloud: false` | stub | nothing |
| C6 | `uploadToCloud: false` | none | last sync **the stub was there** → another device removed its copy together with the stub and my copy is alive: restore the stub. Otherwise → the cloud holds no record and I never replaced it by a stub (the group is new or was removed the regular way): the copy stays local, nothing goes to the cloud |
| C7 | none | full | as before: create the group from the cloud |
| C8 | none | stub | last sync **I had** a local copy → I removed it: drop the stub. Otherwise → a stub of another device, keep it |

### Trust local

| Row | Copy | Cloud | What the sync does |
| - | - | - | - |
| L1 | `uploadToCloud: true` | any | upload the full record (as before) |
| L2 | `uploadToCloud: false` | full or stub | a stub in the cloud |
| L3 | `uploadToCloud: false` | none | last sync the stub was there → restore it; otherwise nothing |
| L4 | none | full | drop from the cloud (as before — the removal reaches the other devices) |
| L5 | none | stub | I had a local copy → drop it; otherwise keep it in its place |

Stubs bypass the merge of tabs, settings and sub-groups; a stub never enters the local
list of groups. When the gist does not exist yet, the cloud is built from the local data without
the local copies — for them the cloud is "none".

After the merge one sub-group id lives in one group only (`SubGroups.reissueSubGroupIds`,
`DESIGN-SUB-GROUPS.md` §8): the
merge is per group and can leave one id in two of them, the first group of the list keeps it, the
others get fresh ids, written into the local and the cloud record alike — a change in one record
only would be undone by the next merge. A group holds the ids its tabs carry; a metadata entry
without member tabs is dropped from the local record before that pass.

## 3. Merging a copy that returns to the cloud

While a copy is local, its tabs never reach the cloud. So when it returns (C1 with a copy that
was local last sync, C4 when another device turned the upload on), the absence of a tab in the
cloud does not mean "removed on another device", and the usual rule "keep local tabs since" does
not apply. The copy and the cloud record merge by union: a tab present on both sides (by URL and
container) is taken once, a tab present on one side only is kept — the cloud tabs are created
locally, the local tabs go to the cloud. The group settings come from the cloud as in any merge.
From the next sync on the group is a regular one.

## 4. What the user sees

Computer A and laptop B, the group G is synced.

**The upload is turned off on A.** Sync A: last sync G was uploaded → a stub replaces it in the
cloud, the content disappears from the new gist revisions. Sync B: a stub, and G was uploaded →
the checkbox of the copy on B goes off, the tabs and settings of B are left alone. From now on G
on A and G on B live their own lives, the stub stays in the cloud.

**The upload is turned on on A.** Sync A: G was my local copy → the full record goes up. Sync B:
the copy on B has the checkbox off, the cloud holds a full record, and B did not turn anything
on → another device brought the group back: the settings come from the cloud, the checkbox goes
on, the tabs merge by union. The group is regular again.

**The local G is removed on A.** Sync A: no copy, a stub in the cloud, and last sync the copy was
there → the stub is dropped. Sync B: the copy on B is alive, last sync the stub was there and
now it is gone → B restores the stub. The user sees that G is still on B: it is local, a removal
on A does not touch it. Removed on B → sync B drops the stub. The last holder drops it for good;
the gist collects no garbage.

**A new group is created with the checkbox off.** There was no stub in the cloud — no stub is
created. Checkbox on → the group is uploaded as a new one.

One sync is enough: the checkbox reaches the cloud whether or not another device changed the
cloud meanwhile — the sync memory tells "I switched it" from "another device switched it".

## 5. Limits

- **Gist history.** GitHub keeps the revisions: content that has been in the cloud stays in the
  old revisions. The sync only stops putting it into the new ones.
- **A copy becomes local only by a sync.** Until B has synced after the switch-off on A, the copy
  on B is a regular group: if A removed its local copy and synced meanwhile, the stub is gone and
  B removes G on its next sync as "removed on another device". One rule: sync first, then
  change, then sync.
- **A change of the gist or of the file name** empties the sync memory: on the first sync with
  the new gist the cloud wins — an unchecked copy is raised from the full record, a checked one
  goes off because of a stub. Switch the checkboxes after the first sync.
- **A manual trust local** behaves as for any group: a local copy with the checkbox on replaces
  the cloud record as a whole, without a merge.
- **A failed upload.** The memory is updated only after a successful sync. When the sync itself
  switched the checkbox of a copy (adopted a foreign stub or a foreign full record) and the upload
  failed, the memory lags behind the copy until the first successful sync: a checkbox switched on
  another device in that window is attributed to this device, and a copy that returned by union
  keeps merging by union (a tab removed on another device in that window comes back). The sync
  shows an error meanwhile — fix the sync first, change things after.
- **A holder restores the stub by its memory, not by the reason the stub vanished.** If B saw the
  stub last sync and then, while B stayed unsynced, the group was brought back to the cloud on A
  and removed the regular way, B still restores the stub, and a third device C adopts G as local
  instead of removing it. Without extra state "a holder dropped the stub" and "the record was
  removed the regular way" cannot be told apart; the copy on B is the user's will too.
- **A backup restore and an undo-remove** set the NewCloudGroups mark: a restored regular group is
  uploaded, not removed. The memory about a group lives until the next successful sync: a group
  removed and restored with no sync in between is still "mine" for the memory, its checkbox
  counts as my switch; a group the memory does not know (a sync happened between the removal and
  the restore, or the gist changed) is foreign — the cloud wins.
- **"Keep local tabs since" is a moment, not a memory of the tabs.** A tab opened in the background
  during the local phase of a sync (between the snapshot and `time`: the removals, the
  creation of the tabs from the cloud) is not uploaded and lies before the moment: the next trust
  cloud closes it unless it was activated since. A clock set back by X makes the touches within X
  after the last sync look earlier than it; the memory is dropped only while `time` still
  lies in the future. A loaded tab moved to another window gets the moment of the move as its
  `lastAccessed`, a discarded one keeps its own (BEHAVIOR-MOVE-TABS.md §8): the tabs of a loaded
  group moved to another window since the last sync count as touched, their removal on another
  device is undone; an unloaded group moves without a trace. Hide, show, discard, a sort inside
  the window and a browser restart leave the stamp as it is (BEHAVIOR-CREATE-TABS.md §58,
  BEHAVIOR-MOVE-TABS.md §8).
  An archived tab carries `lastAccessed` into the cloud, and a matched archived tab takes the stamp
  of the cloud record (`syncTabs`): after one round every device holds the same stamps and a
  trust local upload sees no difference in them, while for an archive the comparison crosses the
  clocks of two devices. A restore of a backup stamps its archived tabs with the moment of the
  restore (`restoreBackup`): the tabs the user brought back count as touched, like the live tabs of
  the same backup that are created anew.
- **An archive is the same on every device after one round.** An archive lies in the storage, its
  tabs are data of the add-on. Under trust in the cloud a tab both sides have, in a group the
  cloud holds archived, takes from the record of the cloud its stamp (above), its title and its
  icon; what the record lacks stays as it is locally, since the icons may be off on the device
  that uploaded. The group is marked as changed, so the storage keeps what was taken. The title
  the device held is gone: who uploaded last is right, as for any key of the archive.

  A group the cloud archives, or takes out of the archive, is built anew locally with the icon
  the device holds of each tab and the thumbnail the cache holds of it. An archiving on the
  device, `Groups.archiveToggle`, reads both from the sessions of the tabs: it is one action of
  the user. The sync reads the icons and not the thumbnails: the start of the add-on does not
  read them, so a sync would read one per tab and carry them all through every merge. A
  thumbnail nothing has read since the start is not kept by a sync. The setting of
  the icons of tabs, `syncTabFavIcons`, says what goes to the gist, not what the device keeps,
  and a thumbnail never goes to the gist. So an archive that came from the cloud takes as much of
  the storage as one made on the device.
- **The active tab of every window is always kept.** Its `lastAccessed` reads as now, in a window
  without the focus too (BEHAVIOR-CREATE-TABS.md §58), so a trust cloud uploads it as new even
  after a removal on another device. To drop it from the cloud: close it locally and sync at once
  — the other device has nothing left to remove.
- **Containers that look the same are one container.** To the sync a container is its name, color
  and icon. Two containers of a device that share all three are one: after a sync a group, the
  default group or a tab of an archived group that named one of them may name the other, with its
  own cookies. This is deliberate and no bug: the user cannot tell such containers apart either.

## 6. Data format

- Every group carries the key `uploadToCloud` (`true`/`false`); the default group settings
  (`defaultGroupProps`) carry it only when the user changed the default. Migration entry "6"
  fills the groups of the storage with `true` - the cloud appeared in 6, the pre-6 data has
  nothing to carry over. A full record of a gist carries the key always: no gist is older than
  the format that brought the key in.
- Every archived tab carries `lastAccessed`, the moment it was last used before the archiving.
  The archives of 5.x carry none: migration entry "6" gives them the moment of the migration.
- In the gist: a full record or a stub `{id, uploadToCloud: false}`. A stub never reaches an
  entry of the migration: the sync takes the stubs out of the groups of the gist before the
  migration and puts each back in its place after it (`extractGroupStubs`, `insertGroupStubs`),
  and the options page takes them out of a gist imported as a backup before its migration, for
  good (`DESIGN-DATA.md` §6). An entry gets groups with tabs alone. The sync memory — `storage.lastSync`: `gist`, `uploadedGroupIds`,
  `localOnlyGroupIds`, `stubGroupIds`, `time`.
- The gist holds the data of the add-on without the local-only settings, `LOCAL_ONLY_OPTION_KEYS`:
  the auto backup and the sync itself are set on each device for that device, so they neither go
  to the cloud nor come from it (`DESIGN-DATA.md` §1). The first gist is made of the keys of the
  cloud alone, and nothing gives the gist one of them later. A local-only setting somebody
  wrote into the gist by hand is not read by the sync and stays in the gist, as any key that is
  not of the cloud does (§7).
- A gist of an older format lacks the keys its format did not know: a migration entry gives the
  gist none. The merge takes them from the local data (§7).
- The gist holds its keys in one order, the order of everything that leaves the add-on
  (`DESIGN-DATA.md` §9): the keys of the data, of the default group, of a group, of a stub, of a
  saved tab, of an item of `hotkeys` and of `browserSettings`; the keys of a sub-group and of a
  value of `containers` are not sorted, the add-on builds them in one order as it is. A gist
  whose keys stand in another order is the same data to the sync (§7) and gets into the order
  with the next upload.

## 7. A sync attempt and its failure

How an attempt runs, what it does with the data of the gist, how a failure is
retried and reported, and what the user sees. The code is `cloudSync`, `resetSyncAlarm` and
`onAlarm` in `background.js`; `synchronization`, `syncData`, `shouldShowSyncErrorNotification`,
`getSyncRetryDelayInMinutes` and `isTemporaryError` in `cloud.js`; the classification of the GitHub
responses in `githubgist.js`; `CloudError` in `error.js`.

```txt
trigger ──▶ cloudSync ──▶ Cloud.synchronization ──▶ the events of the `cloud` channel ──▶ the button, the popup, the options page
                                    │
                                    └─ failure ──▶ temporary? ──▶ a retry in 3, 6, 9 minutes, quietly
                                                         └─ no ──▶ a notification at once (auto) / the page (manual)
```

- **Three triggers.** The alarm `cloud` on the schedule of the options (`TRIGGER_AUTO`); the
  alarm `cloud-retry` (`TRIGGER_RETRY`); by hand — the button of the options page or of the popup
  (`BG.cloudSync`) and the command `start-cloud-sync` (`TRIGGER_MANUAL`).
- **The schedule.** `resetSyncAlarm` sets a repeating alarm with the period of the options; the
  first run is counted from the last successful sync (`storage.lastSync.time`), half a minute at
  the least. It is set at the start of the background, on a change of the sync options, and after
  a manual sync when the last successful one was before the start: the manual sync then counts as
  the run, so the auto sync does not follow it at once. The retry counter is cleared at the start
  of the add-on.
- **The attempt.** `synchronization` sends the stages of the sync on the `cloud` channel:
  `start.sync`, `progress.sync` with the percent, then `success.sync` or `fail.sync`, and
  `finish.sync` whatever the outcome (how a stage is named — `DESIGN-MESSAGES.md` §6). The
  background draws the ring of progress on the button of the add-on: green at the end, red on a
  failure, the ordinary button five seconds later. The popup shows the progress on its sync
  button and, on a failure, the warning icon with the text in the title; the options page shows
  the same in its block. The result of a failed attempt carries the error as an object,
  `syncResult.error` (`nativeErrorToObject`), next to `temporary` and `retryAfter`; the text of
  the failure goes into `storage.lastError`, the page reads it every 30 seconds.
- **The data of the gist.** Before the merge the sync brings the data of the gist to the shape of
  the add-on (`DESIGN-DATA.md` §1), as the start does with the storage — read, migrate, save:
  1. the stubs wait aside (§6);
  2. the migration takes the data as the data of the cloud (`DESIGN-DATA.md` §4). Data newer than
     the add-on stops the sync with the request to update the add-on: it is told by `version`
     alone, before anything else in the data is looked at. Data that is not newer must have
     `version` and a list of groups, each with a list of its tabs; data of an older major is
     migrated: an entry converts what the gist holds and gives it no key;
  3. the keys of the format of the gist must be there: in a gist of the format of the add-on every
     key a gist holds, `CLOUD_KEYS` — the keys of the data of the cloud and `containers`, which the
     add-on writes into every gist, an empty object when no container is named; in a migrated gist
     `version`, the groups, the default group and `containers`, which every format of the gist has —
     a setting its format did not know is no damage;
  4. every key that is not of the cloud waits aside. The cloud holds the keys of `CLOUD_KEYS`;
     anything else somebody wrote into the gist by hand: a
     local-only setting, the `pinnedTabs` of a backup pasted into the file, a key of no meaning.
     From here on the merge and all the code it calls hold the data of the cloud alone, so code
     that reads a key by its name in any data — the pass over the containers
     (`DESIGN-GROUPS.md` §8) is such — never meets a key of the user. It goes after the migration:
     a gist of an older format has keys of its own format, and only the entries tell them from
     foreign ones. The keys go back into the data of the gist as they were when the merge is
     over, before the order of the keys is set (§6): an upload leaves them in the gist;
  5. the stubs go back, each in its place among the groups;
  6. the containers of both sides get mapped ids (`mapContainers`): the containers with the same
     name, color and icon get one on both sides, `mapped-container-N`, in place of their ids. A
     mapped id holds no text of the user: the merge hands the groups and the tabs to code that
     reads the value as the id of a container (`Tabs.prepareForSave`), and a name of the user
     could read there as the default container.

  Then the merge goes subject by subject, one function for each: the settings, the default group,
  the groups, the containers. What the format of an older gist did not know, a subject takes from
  the local data itself, before it compares:
  - a setting the gist lacks takes the local value, and nothing is compared for it. The merge
    walks the settings of the cloud without the default group;
  - the default group of a migrated gist keeps the keys of the local default group its first
    group that is no stub does not hold (`DESIGN-DATA.md` §6). It goes before the groups: it
    reads them as the gist holds them, before they are given what they lack;
  - a group of the gist, a stub aside, takes every key it lacks from the local group with the
    same id, and a group the local data has not takes it as a new local group gets it, with the
    local default group.

  A key of a group may hold the id of a container, so all of it goes after the mapped ids. Only
  the default group asks whether the gist was migrated: a key absent from it in a gist of the
  format of the add-on says "at its default". A setting and a key of a group are told by their
  absence alone: a gist of the format of the add-on without a setting never gets to the merge
  (step 3).

  A place that gives the data of the gist a local value marks the gist as changed right there, so
  that same sync uploads it. A migrated gist is uploaded anyway (below); the mark makes the
  upload follow the write itself, not a condition checked elsewhere. So a record of a group that
  lost a key by hand in a gist of the format of the add-on gets the local value of the key and
  goes back into the gist with it at once.

  What the format of an older gist did not know stays as it is locally, whatever is trusted:
  trust settles which of two values wins, and the gist has none. A group both sides have keeps
  such a key as the local group has it; a group that comes from the gist gets it as any new local
  group does.

  A gist without `version`, without the default group, without `containers`, without a list of
  groups, with a group that has no tabs and is no stub, or, being of the format of the add-on,
  without another key of the data was edited by hand: the add-on writes no such gist. The sync
  stops on it with the error of a gist with incorrect data, `githubInvalidGistContent`, the one
  of a gist that is no JSON, before it writes anything locally or into the gist. No default fills
  the absent key in: a value nobody chose would become a setting of the user. The default group
  is asked of a gist of any format: every format has it, and its value holds ids of containers,
  which are named another way locally until step 6.

  A key the cloud does not have is no damage, whatever it holds: it waits aside (step 4). What
  is not checked is the value of a key of the cloud: a gist where such a value was spoilt by
  hand — a container that is named and not described, a setting of another type — is data the
  user corrupted, and the sync does not defend itself against it.

  A gist whose file holds an empty JSON value — `null`, `false`, `0`, `""` — is not damaged data,
  it is no data: the sync builds the data of the cloud from the local data, as it does for the
  first gist, and uploads it. This is deliberate. The user emptied the gist, so the user wanted it
  empty, and one condition, "the gist gave no data", covers whatever empty value stands there: its
  purpose is that the add-on does not break on it. The gist itself exists, so such a sync may run
  under trust in the cloud; the records it uploads then hold the tabs as the browser gives them,
  not saved tabs, and the next sync under trust in the local data uploads the records built anew.

  A gist that was migrated is uploaded by this same sync, even when the merge changed nothing:
  after the sync the cloud holds data of the format of the add-on, with the local values for
  what the older format did not know. The device that syncs first after the update of the
  add-on puts its values there, and the others take them when the cloud is trusted. The
  migration is the duty of a major (`DESIGN-DATA.md` §4), not a cost: from the first such upload
  a device on the previous major gets the request to update the add-on at its sync, until it is
  updated.
- **What is a difference.** The merge compares values by their content (`Utils.isDeepEqual`).
  Two objects are equal when they hold the same keys with equal values, in whatever order the
  keys stand, and a key without a value is no key; two lists are equal when they hold equal items
  in the same order. So a record of a group, a sub-group or the value of a setting — an item of
  the hotkeys — that differs from the local one in the order of its keys alone is no difference:
  nothing is written locally, and nothing is uploaded.

  A list of containers of a group and of the default group, `catchTabContainers` and
  `excludeContainersForReOpen`, is the value of its key like any other: the same containers in
  another order are another value, and the side that is not trusted takes the list of the trusted
  side whole, in its order, as a copy of its own. The add-on reads such a list as a set, and its
  order is the order the user ticked the containers in, on each device its own. A merge that took
  two orders of one set for one value would leave each device with its order, and the comparison
  of the records (below) would upload the gist from each of them in turn, for ever. Taken with
  its order, the list is the same on every device after one sync.
- **The default container has one name in the cloud**, `cloud-container-default`
  (`CLOUD_DEFAULT_COOKIE_STORE_ID` of `cloud.js`). It is a name of the cloud's own on purpose:
  the browsers call their default container each its own way — Firefox `firefox-default`, IceCat
  `icecat-default` —, and while the cloud borrowed the name of Firefox, a place of the merge that
  took the name of the browser for the name of the cloud passed every test in Firefox. Now the two
  never coincide, and such a place fails in any browser; a name that got into the wrong data tells
  where it came from. The mapping of the containers (step 6 above and its way back) gives that
  name to every id `Containers.isDefault` takes for a default container, in the local data and in
  the data of the gist alike, so a gist that names it another way is read all the same and gets
  the name of the cloud at its next upload. The merge knows the default container by that name
  alone: a tab without a container is matched by it. The local data gets the name of the browser
  back before the local save, by `AddonData.useBrowserDefaultContainer`, which gives every name of
  a default container the name of this browser; a restore of a backup begins with the same call.
  The sync itself never reads the name of the browser. The names of IceCat are a measured fact
  (`BEHAVIOR-CREATE-TABS.md` §73).
- **The local save.** The read of the local data, the merge and the save of its result are one
  turn of the queue of the groups (`DESIGN-QUEUES.md` §2): an edit of the groups made meanwhile
  waits for the turn and lands on the merged groups. The settings have no queue, so of them the
  sync saves only the keys the merge changed: a setting the user changed after that read, and
  the merge did not, is not overwritten by what the sync read (`DESIGN-SETTINGS.md` §6). The
  default container is named back the local way before the settings are saved: the default group
  names it too. The containers get their ids of the device back in every group the turn saves,
  the groups the cloud removes too: such a group lies apart from the merged ones
  (`groupsToRemove`) and stays in the storage until `Groups.remove` closes its tabs, and from
  there it goes into the undo of the removal. Left with the names of the merge, it would come
  back from the undo without its container.
- **What the merge changed.** The merge marks what it changed locally in `changes.local`, by the
  kind of data, each a `Set`: `settingKeys`, the settings that took the value of the cloud;
  `groupIds`, the groups in which anything changed — a key of the group, a sub-group, a tab, a
  link between tabs, a new group from the cloud; `groupsToRemove`, the groups the cloud removes;
  `tabsToRemove`, the tabs the sync closes. A place of the merge that changes a local group adds
  its id and tells no details. Whether the list of the tabs of a group changed is told once, when
  the merged list is whole: a local tab the cloud has not is put back last, and until then the tabs
  after it look shifted though nothing moved. The order of the groups is no mark: the sync compares the ids of
  the groups in a row, taken as a string right after the read and again after the merge — a
  string, since the merge replaces the array of the groups. The groups changed when `groupIds` is
  not empty or the two rows differ; then the merged groups are saved after the settings, else
  nothing more: a sync that changed the settings alone saves them, writes no groups and does not
  walk the tabs. After the turn a group loaded in a window that the merge archived lets go of its
  window: `Groups.releaseWindow` takes the group off the window and shows the hidden tabs of that
  window without a group (`DESIGN-GROUPS.md` §4), and the sync tells the group as unloaded, the
  event the plugins get. Only then the tabs of the group are closed, so the window has tabs to
  show and gets no extra one; a window that held the tabs of the group alone gets one new tab, as
  after an archiving on the device. `Groups.unload` itself is out of reach there: the storage
  holds the group as archived already, and it refuses such a group. Inside the turn it is not
  called on purpose: a function that takes the queue of the groups would hang the sync in its own
  turn. Then, when the groups changed, the sync brings into the browser only
  the groups of `groupIds` that are not archived, each whole: it creates their missing tabs, puts
  the sub-groups into the sessions, sorts the tabs, applies the sub-groups and the links, and hides
  the tabs of a group that is not loaded. The tabs of a group the merge did not change are not
  touched, and a new order of the groups alone moves no tab: the sort is inside a group. Then the
  sync rebuilds the menus and tells the open pages with `updated.all` of the groups. The marks
  stay inside the module: the result of the sync, which the events of its stages carry, has none.
- **When the gist is uploaded.** A place of the merge that changes the data of the gist marks the
  gist as changed (`changes.cloud`), and a marked gist is uploaded. A migrated gist is marked from
  the start (above); the first gist and a restore of a revision are marked by `sync`, after the
  merge. Under trust in the local data a group is not merged key by key: its record is built anew
  from the local group, and no place tells what in it differs from the record of the gist. So
  that branch ends with its last line: when no mark is set, the records built from the local
  groups are compared with the records of the gist, by content, and a difference marks the gist.
  It sees whatever the marks did not tell of. A gist that holds the same data with its keys in
  another order is therefore not uploaded.

  At its end `syncData` puts the keys of the data of the cloud in their order (`DESIGN-DATA.md`
  §9), with no condition: the mark is not final there, and the data it gives must not depend on
  who sets the mark later. So whatever a sync uploads is in the order. The local side is not
  sorted: it does not leave the add-on.
- **The title and the icon of a tab.** They are what each device was shown: `Mail` on one and
  `(3) Mail` on another, an icon with a counter and without. The browser gives no way to set
  them, so the devices cannot be brought to one value, and a comparison that saw them would
  upload the gist from each device in turn. So the comparison of the records under trust in the
  local data (above) compares a copy of the records, in which every tab has the title and the
  icon of the tab that stands at the same place in the gist, when the gist has them. A title or
  an icon the gist lacks is a difference: the user turns the icons of tabs on, and that sync
  uploads them. What is uploaded is the records themselves, with the local titles and icons. So
  a title or an icon that changed alone gets into the gist with the next upload made for another
  reason, and icons that were turned off leave the gist then too.

  Under trust in the cloud a tab both sides have, in a group the cloud does not hold archived,
  keeps its title, and takes the icon of the cloud only when the device has no icon it can show
  for the tab and the browser has not loaded the tab. The add-on keeps an icon of its own in the
  session of a tab and shows it until the browser has loaded the tab: from then on the icon of
  the browser, or none, is the word of the browser, and the add-on drops its own. One function
  says whether a tab keeps the saved icon, `Tabs.keepsSavedFavIcon`, for the handler of the tab
  events that drops it and for the merge that takes it: a loaded tab that took an icon of the
  cloud would lose it at its next event and take it again at the next sync.

  The sync knows which tab has an icon from its snapshot of the tabs, read with the icons. The
  cache goes to a session only for a value it has not read, and the start of the add-on reads the
  icons of the tabs there are: the read costs one session per tab that came later, as with a
  window opened anew, whose icon lies in its session alone. The group of a tab that took an icon
  is marked as changed, as for any change of a tab: the sync brings the group into the browser
  (above), writes the icon into the session of each tab the cache holds no icon for, and the open
  pages read the group anew, with the icons. `syncTabFavIcons` is not asked: a new tab from the
  cloud is created with its icon whatever the setting says. A tab of a group the cloud holds
  archived — §5.
- **Two kinds of failure.** Temporary: the network, a GitHub 5xx, the rate limit with its
  `retry-after`, the gist changed from another device during the sync. Permanent: a bad token,
  no gist, a gist with incorrect data, data newer than the add-on. "No gist" is a failure only
  when the cloud is what was asked for, by a manual trust in the cloud or by a restore of a
  revision: the sync fails with the error of a gist that is not found, uploads nothing and writes
  nothing locally. A revision that holds no file of the sync is the same failure: the history the
  options page shows is the history of the whole gist, and a revision made before the gist got
  the file has none. The add-on does not pick another source in place of the one the user named,
  and a first gist made of the local data would hide the mistake. A sync that is not told whom
  to trust, or is asked to trust the local data, makes the first gist instead. A temporary one is
  retried by `cloud-retry` in 3, 6 and 9 minutes, or at the moment GitHub names, three times at
  most (`MAX_RETRY_ATTEMPTS`); a permanent one is not retried. Turning the sync off leaves the alarm
  `cloud-retry` as it is: whether the sync is on is asked when the alarm runs, and a retry of a
  sync that is off does nothing. So an attempt that fails after the sync was turned off is not
  retried either, and a sync turned off and on again keeps its retry.
- **The notification `cloud-error`.** One at a time, a new one replaces the old. Auto and a
  permanent failure: at once. A retry: only after the third failed one. Manual: the pages are
  asked first whether one of them shows the sync (`request.sync.ui`); a page that does answers
  `response.sync.ui` and shows the error itself; without a page — a hotkey — the notification.
  It lives 3 minutes after an auto or a retry and 45 seconds after a manual one; a click opens
  the options page at the sync section. An empty token is never notified: the sync is on but
  not set up.
- **The period is not touched.** A failure of any kind leaves the alarm `cloud` as it is: the
  next period tries again.

The intent: transient trouble does not bother the user — three quiet retries, then a voice. A
permanent failure needs the user's hand, so it is told at once and again every period until it
is fixed, a bad token and data newer than the add-on alike. An open page owns the error. The
button of the add-on shows that a sync runs and how it ended. In the log a temporary failure and
an expected one are `warn`, the rest `error` (`DESIGN-LOGGER.md` §3). Expected, `expected` of
`CloudError`, are: data newer than the add-on; an empty token — the sync is on and not set up,
every period; no gist of the file name — the usual state before the first sync, and the options
page asks for the gist of each of its two places of the sync options that has a token at every
opening of its sync block. A refusal of what was asked for by name stays `error` under the same
`githubNotFound`: a 404 of GitHub, a revision without the file of the sync. The saved errors
outlive a restart, and there the developer reads what happened. A check of a token builds no
error for the answer that means GitHub takes the token.
