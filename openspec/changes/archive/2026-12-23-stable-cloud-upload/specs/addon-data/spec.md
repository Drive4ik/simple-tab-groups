# Spec Delta

## ADDED Requirements

### Requirement: A backup file holds its keys in one order

A backup the add-on saves SHALL hold its keys in the order of the keys, the one order for what leaves the add-on: a
file of the downloads, the data handed to the host application and the cloud alike. The order is of the data, of the
default group, of a group, of a saved tab, of an item of `hotkeys` and of `browserSettings`. The storage has no order
to keep, and the backup does not depend on it. A key that is not of the format is kept and stands after the keys of
the format, by its name.

#### Scenario: The order of the keys

- **WHEN** the storage holds the default group, a group, an item of `hotkeys` and `browserSettings` with their keys in
  the reverse order, the group has tabs, there is a pinned tab, and a backup is saved
- **THEN** the backup, its default group, each of its groups, each of their tabs, each item of its `hotkeys` and its
  `browserSettings` hold the keys they have in the order of their row

| Object | The order of its keys |
| - | - |
| the data | `version`, `groups`, the settings in the order the fresh data has them, `containers`, `pinnedTabs` |
| a group, the default group | the order of a group the add-on creates |
| a saved tab | `url`, `title`, `cookieStoreId`, `groupId`, `subGroupId`, `favIconUrl`, `thumbnail`, `lastAccessed`, `openerOffset` |
| an item of `hotkeys` | `value`, `action`, `groupId` |
| `browserSettings` | by the names of its keys |

#### Scenario: A group of the storage in another order

- **WHEN** the storage holds a group whose keys stand in the reverse order of a group the add-on creates, and a backup
  is saved
- **THEN** the group in the backup holds its keys in the order of a group the add-on creates

#### Scenario: A key that is not of the format

- **WHEN** the storage holds a group with a key `testKey` before its other keys, and a backup is saved
- **THEN** the group in the backup holds the keys of the format in their order and `testKey` after them

#### Scenario: A backup through the host

- **WHEN** the storage holds a group whose keys stand in the reverse order of a group the add-on creates, and an auto
  backup goes to the host application
- **THEN** the data the host gets holds its keys in the order of the keys, that group included

### Requirement: A backup carries the containers of its pinned tabs

A pinned tab names a container as a tab of a group does. A backup SHALL describe the container of each pinned tab it
holds, whether or not a group names that container, and name a pinned tab of a temporary container or of a container
that is gone (as in the spec `containers`) by the temporary container. The pinned tabs are of a backup alone: the
cloud holds none and describes no container for one.

#### Scenario: A pinned tab in a container no group names

- **WHEN** a pinned tab is open in the container `Work`, neither a group nor the default group names that container,
  and a backup is saved
- **THEN** the backup names the pinned tab by the id of `Work` and describes `Work` under that id

#### Scenario: A pinned tab of a container that is gone

- **WHEN** a pinned tab is open in a container that was removed, and a backup is saved
- **THEN** the backup names the pinned tab by the temporary container and describes no container, and the tab that
  is open in the browser is not touched

#### Scenario: A sync with a pinned tab in a container

- **WHEN** a pinned tab is open in the container `Work`, neither a group nor the default group names that container,
  and the add-on makes its first sync
- **THEN** the cloud holds no pinned tab and describes no container

### Requirement: A restore opens the pinned tabs the profile has not

A restore SHALL create each pinned tab of the backup the profile has not yet. The profile has it when one of its
pinned tabs shows the same address in the container the tab of the backup would open in; for that the temporary
containers are one container, a container that is gone is a temporary one, and a tab without a container is such
under any name of the default one.

#### Scenario: The same address in another container

- **WHEN** the profile has the containers `Work` and `Personal` and a pinned tab of an address in `Work`, a backup
  saved in this profile holds pinned tabs of that address in `Work` and in `Personal`, and it is restored
- **THEN** one pinned tab is created, in `Personal`

#### Scenario: A pinned tab the profile has already

- **WHEN** the profile has a pinned tab without a container and a pinned tab in a temporary container, and a backup
  saved in this profile is restored
- **THEN** no pinned tab is created

#### Scenario: A pinned tab open in a container that is gone

- **WHEN** the profile has a pinned tab open in a container that was removed, and a backup saved in this profile is
  restored
- **THEN** no pinned tab is created

#### Scenario: A backup that does not describe a container, restored twice

- **WHEN** a backup holds a pinned tab that names a container the backup does not describe and the profile has not,
  and it is restored twice
- **THEN** the profile has one pinned tab of that address, in a temporary container

## MODIFIED Requirements

### Requirement: A restore makes the containers the restored data names

A restore SHALL bring into the profile every container the backup describes and the restored groups, their tabs, the
restored pinned tabs or the restored default group name: a container of the profile with the same name, color and icon
is taken, otherwise one is created, and the restored data names it by its id in this profile. A container the backup
describes and nothing restored names is not created.

#### Scenario: A backup describes containers no tab is in
🔒

- **WHEN** a backup describes four containers — the one its group opens new tabs in, one the group catches, the one
  the default group opens new tabs in, and one nothing names — and it is restored
- **THEN** the profile has the first three, the group and the default group name them by their ids in this profile,
  and the fourth is not created

#### Scenario: The settings of a backup are restored without its groups
🔒

- **WHEN** a backup holds no group, its default group opens new tabs in a container the backup describes, and it is
  restored
- **THEN** the container is created, and the default group names it by its id in this profile

#### Scenario: The pinned tabs of a backup are restored alone

- **WHEN** a backup holds a pinned tab of a container it describes, the profile has no such container, and the pinned
  tabs are restored without the groups and the settings
- **THEN** the container is created, and the pinned tab opens in it

#### Scenario: A pinned tab of a container the profile has by another id

- **WHEN** a backup holds a pinned tab of a container it describes under an id the profile has not, the profile has a
  container of the same name, color and icon, and the backup is restored
- **THEN** no container is created, and the pinned tab opens in that container of the profile

#### Scenario: A pinned tab of a container the backup does not describe

- **WHEN** a backup holds a pinned tab that names a container the backup does not describe and the profile has not,
  and it is restored
- **THEN** the pinned tab opens in a temporary container

#### Scenario: The restore dialog with the pinned tabs alone (manual)

- **WHEN** the user picks a backup with a pinned tab of a container the profile has not, leaves only the pinned tabs
  ticked in the restore dialog, and restores
- **THEN** the pinned tab opens in a container with the name, the color and the icon it had
