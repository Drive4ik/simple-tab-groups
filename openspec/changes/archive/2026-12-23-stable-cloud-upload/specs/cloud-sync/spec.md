# Spec Delta

## ADDED Requirements

### Requirement: The cloud is uploaded only when its data differs

Data that differs in the order of its keys alone is the same data: a sync SHALL upload the cloud only when the merge
changed its data; a migrated cloud, the first sync into an empty gist and a restore of a revision aside. What a sync
uploads, with the cloud trusted or with the local data trusted, holds its keys in the order of the keys (as in the
spec `addon-data`, "A backup file holds its keys in one order"), a key the merge has added included.

#### Scenario: A record whose keys stand in another order

- **WHEN** the record of a group in the cloud holds the keys of the local group, with the same values, in another
  order, and a sync runs, with the cloud trusted or with the local data trusted
- **THEN** the sync uploads nothing

#### Scenario: A setting whose value holds its keys in another order

- **WHEN** an item of `hotkeys` in the cloud holds the keys of the local item, with the same values, in another order,
  and a sync runs, with the cloud trusted or with the local data trusted
- **THEN** the sync uploads nothing and writes no setting locally

#### Scenario: The sync after the one that migrated the cloud

- **WHEN** a trust-cloud sync has migrated cloud data of `version` `5.3` and uploaded it, nothing changes locally or in
  the cloud, and the next sync runs
- **THEN** the next sync uploads nothing

#### Scenario: What a sync uploads

- **WHEN** the storage holds the default group, a group, an item of `hotkeys` and `browserSettings` with their keys in
  the reverse order, the group has tabs, and the add-on makes its first sync into an empty gist
- **THEN** the cloud, its default group, each of its groups, each of their tabs, each item of its `hotkeys` and its
  `browserSettings` hold their keys in the order of the keys

#### Scenario: What a trust-cloud sync uploads

- **WHEN** the cloud data has `version` `5.3` and a group with tabs, and a trust-cloud sync runs
- **THEN** after the sync the cloud, its default group, each of its groups and each of their tabs hold their keys in
  the order of the keys

#### Scenario: A key the merge added

- **WHEN** the local default group has `iconViewType: 'title'` and `isSticky: true`, the default group in the cloud
  has `isSticky: true` alone, and a trust-local sync runs
- **THEN** the default group in the cloud holds `iconViewType` before `isSticky`

### Requirement: The title and the icon of a tab are no difference

The title and the icon of a tab are what each device was shown: a sync that trusts the local data SHALL NOT upload the
cloud for another title or icon of a tab the cloud has a title or an icon for. A title or an icon the cloud lacks is a
difference. An upload made for any other difference carries the local titles and icons.

#### Scenario: Another title of a tab

- **WHEN** the record of a group in the cloud differs from the local group in the title of one tab only, the group is
  archived or not, and a trust-local sync runs
- **THEN** the sync uploads nothing

#### Scenario: Another icon of a tab

- **WHEN** the icons of tabs are synced, the record of a group in the cloud differs from the local group in the icon of
  one tab only, and a trust-local sync runs
- **THEN** the sync uploads nothing

#### Scenario: The icons are synced on another device only

- **WHEN** the icons of tabs are not synced locally, the record of a group in the cloud has an icon of a tab and differs
  in nothing else, and a trust-local sync runs
- **THEN** the sync uploads nothing

#### Scenario: The icons are turned on

- **WHEN** the cloud has no icon of a tab, the local tab has one, the user turns the sync of the icons on, and a
  trust-local sync runs
- **THEN** after that sync the cloud holds the icon

#### Scenario: A tab of the cloud without a title

- **WHEN** the tab of a group in the cloud has no title, the local tab has one, and a trust-local sync runs
- **THEN** after that sync the cloud holds the title of the local tab

#### Scenario: A real change carries the titles

- **WHEN** the record of a group in the cloud differs from the local group in the title of a tab, the user renames the
  group, and a trust-local sync runs
- **THEN** after that sync the cloud holds the new name of the group and the local title of the tab

#### Scenario: Another address under the same title

- **WHEN** the record of a group in the cloud differs from the local group in the address of one tab only, and a
  trust-local sync runs
- **THEN** after that sync the cloud holds the address of the local tab

### Requirement: An archived tab takes the title and the icon of the cloud

A sync that trusts the cloud SHALL give a tab of a group archived in the cloud, which both sides have, the title and the
icon the cloud holds for it, and keep them in the storage, whether or not the icons are synced on the device. A title
or an icon the cloud lacks leaves the local one as it is. A tab of a group that is not archived keeps its own: the
browser shows them, and no one can set them.

#### Scenario: The title of an archived tab

- **WHEN** both sides have an archived group, the cloud holds another title and another icon of its tab, and a
  trust-cloud sync runs
- **THEN** the storage holds the title and the icon of the cloud for that tab

#### Scenario: An archived tab without an icon in the cloud

- **WHEN** both sides have an archived group, its local tab has an icon, the tab in the cloud has none and differs in
  nothing else, and a trust-cloud sync runs
- **THEN** the local tab keeps its icon

#### Scenario: A group the cloud archives takes the icon of the cloud

- **WHEN** a group is archived in the cloud and not archived locally, the icons of tabs are not synced locally, the
  cloud holds an icon of a tab both sides have, and a trust-cloud sync runs
- **THEN** the storage holds the group archived, and that tab with the icon of the cloud

#### Scenario: A live tab keeps its title

- **WHEN** both sides have a group that is not archived, the cloud holds another title of its tab and differs in nothing
  else, and a trust-cloud sync runs
- **THEN** the sync writes nothing locally and does not touch the tab

### Requirement: A tab without an icon takes the icon of the cloud

A sync that trusts the cloud SHALL give a tab both sides have, in a group the cloud does not hold archived, the icon
the cloud holds for it when the device has no icon of that tab and the browser has not loaded the tab, whether or not
the icons are synced on the device. The add-on shows that icon until the browser loads the tab. A tab that has an icon
keeps it. The group of a tab that took an icon counts as changed by the merge.

#### Scenario: A tab without an icon

- **WHEN** both sides have a group that is not archived, the icons of tabs are not synced locally, a local tab the
  browser has not loaded has no icon, the cloud holds an icon of that tab and differs in nothing else, and a
  trust-cloud sync runs
- **THEN** the device holds the icon of the cloud for that tab, and a handler of `Groups.on('updated.all')` on the
  options page is called once

#### Scenario: A loaded tab without an icon

- **WHEN** both sides have a group that is not archived, the browser has loaded a local tab and gave it no icon, the
  cloud holds an icon of that tab and differs in nothing else, and a trust-cloud sync runs
- **THEN** the tab takes no icon, and the sync writes nothing locally

#### Scenario: A tab with an icon of its own

- **WHEN** both sides have a group that is not archived, a local tab has an icon, the cloud holds another icon of that
  tab and differs in nothing else, and a trust-cloud sync runs
- **THEN** the tab keeps its icon, and the sync writes nothing locally

#### Scenario: An icon the add-on has not read yet

- **WHEN** both sides have a group that is not archived, a local tab the browser has not loaded has an icon the add-on
  saved for it and has not read since the tab appeared, the cloud holds another icon of that tab, and a trust-cloud
  sync runs
- **THEN** the tab keeps its icon

#### Scenario: The sync after the icon is taken

- **WHEN** a trust-cloud sync has given a tab the icon of the cloud, nothing changes locally or in the cloud, and the
  next sync runs
- **THEN** the next sync uploads nothing and writes nothing locally

### Requirement: A group the cloud archives keeps what the device holds of its tabs

A sync that trusts the cloud and archives a group of the device SHALL keep in the storage what the device holds of each
of its tabs: the icon, whether or not the icons are synced on the device, and the thumbnail the add-on has taken or
read since its start. A thumbnail never goes to the cloud.

#### Scenario: A group the cloud archives keeps the icons of its tabs

- **WHEN** a group is archived in the cloud and not archived locally, the icons of tabs are not synced locally, a
  local tab has an icon, the tab in the cloud has none, and a trust-cloud sync runs
- **THEN** the storage holds the group archived, and that tab with its own icon

#### Scenario: A group the cloud archives keeps the thumbnails of its tabs

- **WHEN** a group is archived in the cloud and not archived locally, the thumbnails of tabs are on, a local tab the
  cloud has too holds a thumbnail the add-on has taken since its start, and a trust-cloud sync runs
- **THEN** the storage holds the group archived, and that tab with its thumbnail; the record of the group in the
  cloud holds no thumbnail

### Requirement: A list of containers is synced with its order

The lists of containers of a group and of the default group, `catchTabContainers` and `excludeContainersForReOpen`, are
synced as they stand: a sync SHALL take a list that names the same containers in another order for another list, and
give the side that is not trusted the list of the trusted side, in its order. After one sync both sides hold one order.

#### Scenario: The same containers in another order

- **WHEN** the record of a group in the cloud names in `catchTabContainers` the containers of the local group in
  another order and differs in nothing else, a trust-cloud sync runs, and then the next sync runs
- **THEN** the local group holds the list in the order of the cloud, and neither sync uploads anything

#### Scenario: One more container in the cloud

- **WHEN** the record of a group in the cloud names in `catchTabContainers` the containers of the local group and one
  more after them, a trust-cloud sync runs, and then the next sync runs
- **THEN** the local group holds the list of the cloud in its order, and neither sync uploads anything

#### Scenario: The list of the default group in another order

- **WHEN** the default group in the cloud names in `excludeContainersForReOpen` the containers of the local default
  group in another order, and a sync runs, with the cloud trusted or with the local data trusted
- **THEN** the side that is not trusted holds the list in the order of the trusted side

### Requirement: A sync that is asked to trust the cloud needs the cloud

A sync the user asks to trust the cloud SHALL fail with the error of a gist that is not found when there is no gist,
or when the revision to restore holds no file of the sync, and upload nothing and write nothing locally: the add-on
does not pick another source in place of the one the user named. A sync that is not told whom to trust, or is asked
to trust the local data, makes the first gist of the local data.

#### Scenario: The cloud is trusted and there is no gist

- **WHEN** there is no gist, and a sync the user asked to trust the cloud runs
- **THEN** the sync fails with the error `githubNotFound` and its text of the locale, makes no gist and writes
  nothing locally

#### Scenario: A revision without the file of the sync

- **WHEN** the gist has a revision that holds no file of the sync, and the user restores that revision
- **THEN** the sync fails with the error `githubNotFound`, uploads nothing and writes nothing locally

#### Scenario: The local data is trusted and there is no gist

- **WHEN** there is no gist, a group has open tabs, and a sync the user asked to trust the local data runs
- **THEN** the sync passes and makes the first gist of the local data: each tab of the group holds the keys of a
  saved tab alone

### Requirement: A group the cloud archives lets go of its window

A sync that trusts the cloud and archives a group loaded in a window SHALL leave the window as an archiving on the
device leaves it: the window holds no group, its hidden tabs without a group are shown, the tabs of the group are
closed, and a tab is created only when the window has no other tab to show. The unloading is told to the subscribers
of the groups as any unloading is.

#### Scenario: The cloud archives a group loaded in a window

- **WHEN** a group is loaded in a window that holds hidden tabs without a group, the cloud holds the group archived,
  and a trust-cloud sync runs
- **THEN** the tabs without a group are shown, the tabs of the group are closed, no tab is created, the window holds
  no group, and a handler of `Groups.on('unloaded')` is called once, with the group and the window

#### Scenario: The window holds the tabs of the group alone

- **WHEN** a group is loaded in a window that holds no other tab, the cloud holds the group archived, and a
  trust-cloud sync runs
- **THEN** the tabs of the group are closed, and the window stays open with one new tab

### Requirement: A key that is not of the cloud takes no part in a sync

The cloud holds the keys of the data but the local-only settings, and `containers`. Any other key somebody wrote into
the gist by hand is no part of a sync, whatever its name and its value: the sync SHALL neither read nor change it, and
an upload leaves it in the gist as it was. A sync does not fail on such a key.

#### Scenario: Pinned tabs of a container the gist does not describe

- **WHEN** the gist holds a key `pinnedTabs` with a tab that names a container the gist does not describe, a group is
  created locally, and a sync runs
- **THEN** the sync passes and uploads, and the gist holds `pinnedTabs` as it was

#### Scenario: Pinned tabs of a container the gist describes

- **WHEN** the gist holds a key `pinnedTabs` with a tab that names a container the gist describes and no group names,
  a group is created locally, and a sync runs
- **THEN** the sync passes and uploads, and the gist holds `pinnedTabs` as it was

#### Scenario: A key of no meaning through an upload

- **WHEN** the gist holds a key `testKey` with an object, a group is created locally, and a sync runs
- **THEN** after the upload the gist holds `testKey` with that object

#### Scenario: A local-only setting through an upload

- **WHEN** the gist holds `autoBackupFilePath` of another device, a group is created locally, and a sync runs
- **THEN** the local `autoBackupFilePath` does not change, and after the upload the gist holds the one of the other
  device

### Requirement: The cloud holds its containers

The add-on writes `containers` into every gist: the description of each container the groups, their tabs and the
default group of the cloud name, an empty object when they name none. Cloud data of any format that lacks
`containers` SHALL stop the sync as damaged cloud data does (as in "Damaged cloud data stops the sync"): it was
edited by hand. Every format of the cloud has that key, so it is not taken from the local data.

#### Scenario: The cloud lacks the containers

- **WHEN** the cloud data, of the format of the add-on, has no key `containers`, and a sync runs
- **THEN** the sync fails with the error of a gist that has incorrect data, and nothing is written locally or into
  the cloud

#### Scenario: An older cloud lacks the containers

- **WHEN** the cloud data has `version` `5.3` and no key `containers`, and a sync runs
- **THEN** the sync fails with that error, and nothing is written locally or into the cloud

#### Scenario: The first gist of data that names no container

- **WHEN** no group and not the default group names a container, and the add-on makes its first sync into an empty
  gist
- **THEN** the cloud holds `containers` as an empty object

### Requirement: The default container has one name in the cloud

The cloud names the default container `cloud-container-default`, a name of its own that no browser gives. A sync
SHALL take every name of a default container, in the local data and in the cloud alike, for that one, merge under it,
and give the local data the name of the browser back after the merge. So a sync passes in a browser with any name of
the default container, and a group and a tab without a container are the same on both sides.

#### Scenario: The name of the default container in the cloud

- **WHEN** there is a group without a container, and the first sync runs
- **THEN** the cloud names the container of the group `cloud-container-default`, and the local group names it
  `firefox-default`

#### Scenario: A browser with another name of the default container

- **WHEN** the browser is IceCat, whose default container is `icecat-default`, there is a group without a container,
  the first sync runs, and then the next sync runs
- **THEN** both syncs pass, the cloud names the container of the group `cloud-container-default`, the local group
  names it `icecat-default`, and the second sync uploads nothing

#### Scenario: A cloud that names the default container another way

- **WHEN** the record of a group in the cloud names its container `icecat-default`, a group is created locally, and a
  trust-local sync runs
- **THEN** the sync passes, and after the upload the record names the container `cloud-container-default`

#### Scenario: A tab without a container stays through a sync

- **WHEN** a group with an open tab without a container is synced, the title of the group is changed on another
  device, and the next sync runs
- **THEN** the tab is the same tab, and no tab is created

### Requirement: A group the cloud removes keeps its containers

A sync that removes a group the cloud removed SHALL leave it, for the undo of the removal, with the containers it
named on the device: the container of the group and its lists of containers by their ids on this device, the
default container by the name of the browser.

#### Scenario: The removal of a group with a container is undone

- **WHEN** a group opens its new tabs in the container `Work` and catches the tabs of `Work`, the cloud removed the
  group, a trust-cloud sync runs, and the removal is undone
- **THEN** the group opens its new tabs in `Work` and catches its tabs, by the id `Work` has on the device

#### Scenario: The removal of a group without a container is undone

- **WHEN** a group has no container, the cloud removed the group, a trust-cloud sync runs, and the removal is undone
- **THEN** the group names the default container `firefox-default`
