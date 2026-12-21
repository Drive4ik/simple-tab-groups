# cloud-sync Specification

## Purpose

The cloud sync of groups and settings through GitHub Gist: what goes to the cloud, what comes from it, what the sync
writes locally after the merge, which groups it brings into the browser and when it tells the open pages of them, what
it does with cloud data of an older format and where the keys that format did not hold come from, what it does with
damaged cloud data, and when it uploads the cloud.

## Requirements

### Requirement: The sync saves only the settings the merge changed

After the merge the sync SHALL write locally only the settings whose values the merge changed; a setting the merge did
not touch is not overwritten by the snapshot of the start of the sync. A merge that changed settings alone writes
nothing else locally.

#### Scenario: A setting toggled during the sync survives

- **WHEN** a trust-cloud sync is running, the cloud differs from the local data in the key `colorScheme` only, and the
  user toggled `showArchivedGroups` after the sync has read the local data
- **THEN** after the sync `colorScheme` is taken from the cloud, `showArchivedGroups` stays as the user toggled it

#### Scenario: The merge changed nothing

- **WHEN** the merge changed no setting
- **THEN** the sync writes no settings, the subscribers (as in the spec `events`) of the settings get nothing

#### Scenario: The cloud holds a key that is not a setting

- **WHEN** a trust-cloud sync is running, and the cloud data has a key `testKey` that is not a setting next to a
  changed `colorScheme`
- **THEN** the sync passes, `colorScheme` is taken from the cloud, the key `testKey` is not written locally

#### Scenario: Only settings differ

- **WHEN** a trust-cloud sync is running, and the cloud differs from the local data in the key `colorScheme` only
- **THEN** the sync writes `colorScheme` locally and no other key: the groups are not written

### Requirement: The open pages learn of the groups a sync changed

When the merge changed a group, or added, removed or moved one, the sync SHALL tell the open pages of it once, with the
event `updated.all` of the groups, after the groups are in the browser. A sync whose merge changed no group and the
order of none tells the pages nothing.

#### Scenario: A changed group is told to the pages

- **WHEN** a trust-cloud sync is running, and the cloud differs from the local data in the title of a group only
- **THEN** a handler of `Groups.on('updated.all')` on the options page is called once

#### Scenario: A new order of groups is told to the pages

- **WHEN** a trust-cloud sync is running, and the cloud differs from the local data in the order of two groups only
- **THEN** a handler of `Groups.on('updated.all')` on the options page is called once

#### Scenario: Nothing is told without a change of the groups

- **WHEN** a trust-cloud sync is running, and the cloud differs from the local data in the key `colorScheme` only
- **THEN** a handler of `Groups.on('updated.all')` on the options page is not called

### Requirement: A sync goes through the tabs of the changed groups only

After the merge the sync SHALL bring into the browser only the groups in which the merge changed anything — a key of
the group, a sub-group, a tab, a link between tabs — each of them whole. The sync does not touch the tabs of a group
the merge did not change; a change of the order of the groups alone touches no tab.

#### Scenario: The tabs of an untouched group

- **WHEN** two groups have tabs, a trust-cloud sync is running, and the cloud differs from the local data in one more
  tab of the first group only
- **THEN** the sync goes through the tabs of the first group and does not touch the tabs of the second

#### Scenario: The tabs when only the order of the groups changed

- **WHEN** two groups have tabs, a trust-cloud sync is running, and the cloud differs from the local data in the order
  of the groups only
- **THEN** the sync touches the tabs of no group

#### Scenario: A new local tab before the tabs both sides have

- **WHEN** two groups have tabs, the user opened a tab after the last sync and put it first in the first group, the
  cloud differs from the data of that sync in the key `colorScheme` only, and a sync that trusts the cloud by itself runs
- **THEN** the tab stays first and is in the cloud after the sync, the sync writes `colorScheme` locally and no other
  key, and touches the tabs of no group

### Requirement: The local-only settings stay local

The sync SHALL not upload the local-only settings (as in the spec `addon-data`) nor take them from the cloud: each
device keeps its own. The first gist is made of the keys of the cloud alone, and the sync gives the gist none later. A
local-only setting written into the gist by hand is not read by the sync and stays in the gist as it is.

#### Scenario: The first sync

- **WHEN** the add-on makes its first sync into an empty gist
- **THEN** the cloud holds no local-only setting

#### Scenario: A cloud with a local-only setting

- **WHEN** the cloud data has `autoBackupFilePath` of another device and differs from the local data in nothing else,
  and a trust-cloud sync runs
- **THEN** the local `autoBackupFilePath` does not change, and the sync uploads nothing

#### Scenario: An older cloud

- **WHEN** the cloud data has `version` `5.3` and no local-only setting, and a sync runs
- **THEN** after the sync the cloud holds no local-only setting

### Requirement: Cloud data of an older format is migrated and uploaded by the same sync

When the data in the cloud is of a format (as in the spec `addon-data`) older than the add-on's, the sync SHALL
migrate it, merge it and upload the result in that same sync, even when the merge changed nothing: after the sync the
cloud holds data of the format of the add-on. A local-only group of another device, kept in the cloud as a record
without tabs, passes the migration as it is.

#### Scenario: An older cloud and nothing else differs

- **WHEN** the cloud data has `version` `5.3` and differs from the local data in nothing else, and a sync runs, with
  the cloud trusted or with the local data trusted
- **THEN** after the sync the cloud holds `version` of the add-on

#### Scenario: A cloud of the add-on's format and nothing differs

- **WHEN** the cloud data is of the format of the add-on and equal to the local data, and a sync runs
- **THEN** the sync uploads nothing

#### Scenario: A record without tabs in an older cloud

- **WHEN** the cloud data has `version` `5.3` and, among its groups, the record `{id, uploadToCloud: false}` of a
  group this device does not have, and a sync runs
- **THEN** the sync passes, and the cloud holds that record as it was, in its place among the groups

#### Scenario: A cloud newer than the add-on

- **WHEN** the cloud data has `version` `7.0`, the add-on is of version `6.x`, and a sync runs
- **THEN** the sync fails with the request to update the add-on, and nothing is written locally or into the cloud

#### Scenario: A newer cloud of another shape

- **WHEN** the cloud data has `version` `7.0` and a key `groups` that is not a list, the add-on is of version `6.x`,
  and a sync runs
- **THEN** the sync fails with the request to update the add-on, not with the error of a gist that has incorrect data,
  and nothing is written locally or into the cloud

### Requirement: What an older cloud did not hold comes from the local data

The migration gives cloud data of an older format no key it did not hold, as it gives none to a backup file (as in the
spec `addon-data`). Before the merge the sync SHALL give that cloud data, from the local data, every setting but the
default group and every key of a group it lacks, whatever is trusted, and upload them with the migrated cloud. Its
default group keeps the local keys its groups do not hold. A sync never replaces a local value with one the cloud did
not hold.

#### Scenario: A setting an older cloud did not hold

- **WHEN** the local `showArchivedGroups` is `false`, the cloud data has `version` `5.3` and no key
  `showArchivedGroups`, and a sync runs, with the cloud trusted or with the local data trusted
- **THEN** the local `showArchivedGroups` stays `false`, and after the sync the cloud holds `showArchivedGroups: false`

#### Scenario: A setting an older cloud held

- **WHEN** the local `closePopupAfterChangeGroup` is `true`, the cloud data has `version` `5.3` and
  `closePopupAfterChangeGroup: false`, and a trust-cloud sync runs
- **THEN** the local `closePopupAfterChangeGroup` is `false`

#### Scenario: A setting an older cloud held under an older name

- **WHEN** the local `colorScheme` is `light`, the cloud data has `version` `5.3`, `theme: 'dark'` and no key
  `colorScheme`, and a trust-cloud sync runs
- **THEN** the local `colorScheme` is `dark`, and after the sync the cloud holds `colorScheme: 'dark'` and no `theme`

#### Scenario: A key of a group an older cloud did not hold

- **WHEN** a group both sides have is `isSticky: true` locally, the cloud data has `version` `5.3` and its record of
  that group has no key `isSticky`, and a trust-cloud sync runs
- **THEN** the local group stays `isSticky: true`, and after the sync its record in the cloud holds `isSticky: true`

#### Scenario: A group of an older cloud the local data does not have

- **WHEN** the local default group has `isSticky: true`, the cloud data has `version` `5.3` and a group the local data
  does not have, whose record has no key `isSticky`, and a trust-cloud sync runs
- **THEN** the group the sync creates locally and its record in the cloud after the sync hold `isSticky: true`

#### Scenario: A key of the default group an older cloud did not know

- **WHEN** the local default group has `isSticky: true` and `iconColor: 'red'`, the cloud data has `version` `5.3`, a
  default group with `iconColor: 'blue'` and a group whose record has no key `isSticky`, and a trust-cloud sync runs
- **THEN** the local default group has `isSticky: true` and `iconColor: 'blue'`, and the default group in the cloud
  after the sync is the same

#### Scenario: A key of the default group an older cloud had at its default

- **WHEN** the local default group has `isSticky: true` and `iconColor: 'red'`, the cloud data has `version` `5.3`, a
  default group that changes nothing and a group whose record has no key `isSticky`, and a trust-cloud sync runs
- **THEN** the local default group has `isSticky: true` and no `iconColor`

#### Scenario: The default group when an older cloud has no group

- **WHEN** the local data has no group, the local default group has `isSticky: true` and `iconColor: 'red'`, the cloud
  data has `version` `5.3`, no group and a default group with `iconColor: 'blue'`, and a trust-cloud sync runs
- **THEN** the local default group has `isSticky: true` and `iconColor: 'blue'`

### Requirement: Damaged cloud data stops the sync

Cloud data not newer than the add-on that lacks `version`, the default group or a list of `groups` with the tabs of
each group, a stub aside, or that is of the format of the add-on and lacks another key of the data (as in the spec
`addon-data`) other than a local-only setting, SHALL stop the sync with the error of a gist that has incorrect
data: nothing is written locally or into the cloud. No absent key is filled with a default. The add-on writes no such
cloud: it was edited by hand.

#### Scenario: The cloud lacks a setting

- **WHEN** the cloud data, of the format of the add-on, has no key `colorScheme`, and a sync runs, with the cloud
  trusted or with the local data trusted
- **THEN** the sync fails with that error, the local `colorScheme` does not change, and the cloud is as it was

#### Scenario: The cloud lacks the default group

- **WHEN** the cloud data, of the format of the add-on, has no key `defaultGroupProps`, and a sync runs
- **THEN** the sync fails with that error, and nothing is written locally or into the cloud

#### Scenario: An older cloud lacks the default group

- **WHEN** the cloud data has `version` `5.3` and no key `defaultGroupProps`, and a sync runs
- **THEN** the sync fails with that error, and nothing is written locally or into the cloud

#### Scenario: The cloud lacks the version

- **WHEN** the cloud data has no key `version`, and a sync runs
- **THEN** the sync fails with that error, and nothing is written locally or into the cloud

#### Scenario: The cloud has no list of groups

- **WHEN** the cloud data has a key `groups` that is not a list, and a sync runs
- **THEN** the sync fails with that error, and nothing is written locally or into the cloud

#### Scenario: A group of the cloud without tabs

- **WHEN** the cloud data has a group with `uploadToCloud: true` and no key `tabs`, and a sync runs
- **THEN** the sync fails with that error, and nothing is written locally or into the cloud

### Requirement: The sync tells a container by its name, color and icon

The sync SHALL take a container of the cloud and a container of the device for one when their name, color and icon
are the same, whatever the name is. A container the cloud names and the device lacks is created on the device, and
the cloud describes every container its data names. Two containers of one device that share all three are one
container to the sync: it does not keep apart which of them a group or a saved tab named.

#### Scenario: A container the device lacks

- **WHEN** the cloud describes a container a group opens its new tabs in, the device has no container with that
  name, color and icon, and a trust-cloud sync runs
- **THEN** the device gets one such container, the local group names it, and the cloud describes it by the same
  name, color and icon

#### Scenario: A container with `default` in its name

- **WHEN** a group has an open tab of a container named `my default`, and the first sync runs
- **THEN** the cloud names the tab by a container and describes that container as `my default`

#### Scenario: A tab stays in its container through a sync

- **WHEN** a group with an open tab of the container `my default` is synced, the title of the group is changed on
  another device, and the next sync runs
- **THEN** the tab is the same tab, open in the same container
