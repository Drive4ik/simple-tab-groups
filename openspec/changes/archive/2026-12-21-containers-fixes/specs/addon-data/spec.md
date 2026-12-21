# Spec Delta

## ADDED Requirements

### Requirement: The data that leaves the add-on names no container that is gone

The data a backup and a sync start from SHALL name no container that is gone (as in the spec `containers`) and
describe none. Before the data leaves, a key of a group and of the default group loses such a container, and a tab
gets its container as the spec `containers` says of a tab of a container that is gone. The tab that is open in the
browser is not touched.

#### Scenario: An open tab of a container that is gone

- **WHEN** a group has an open tab of a container that was removed, the group is one of the table, and the add-on
  builds the data a backup starts from
- **THEN** the data names the tab by the container of its row and describes no container that is gone

| The group | The tab is named by |
| - | - |
| keeps the containers of tabs | the temporary container |
| reopens tabs in its container | the container of the group |

#### Scenario: The default group names a container that is gone

- **WHEN** the default group names a container that is gone as the container of new tabs and among the excluded
  ones, next to `isSticky: true`, the add-on builds the data a backup starts from, and then a sync runs
- **THEN** the default group of that data and of the cloud holds `isSticky: true` alone, no container is described
  for it, and the sync passes

### Requirement: A tab of an archived group outlives its container

A tab of an archived group whose container is gone SHALL stay in the archive, whenever the container was found gone:
it was removed just now, the start found it gone, a restored backup does not describe it, or the removal of the group
is undone. The tab gets its container as the spec `containers` says of a tab of a container that is gone, and the
open pages are told of the group.

#### Scenario: The container is removed while the add-on works

- **WHEN** an archived group holds a tab of a container and a tab without one, and the container is removed
- **THEN** both tabs are in the archive, the first is named by the temporary container, and a handler of
  `Tabs.on('updated.group')` on an open page gets the id of the group

#### Scenario: The removal of an archived group is undone

- **WHEN** an archived group with a tab of a container is removed, the container is removed, and the removal of the
  group is undone
- **THEN** the tab is back in the archive, named by the temporary container

### Requirement: A restore makes the containers the restored data names

A restore SHALL bring into the profile every container the backup describes and the restored groups, their tabs or
the restored default group name: a container of the profile with the same name, color and icon is taken, otherwise
one is created, and the restored data names it by its id in this profile. A container the backup describes and
nothing restored names is not created.

#### Scenario: A backup describes containers no tab is in

- **WHEN** a backup describes four containers — the one its group opens new tabs in, one the group catches, the one
  the default group opens new tabs in, and one nothing names — and it is restored
- **THEN** the profile has the first three, the group and the default group name them by their ids in this profile,
  and the fourth is not created

#### Scenario: The settings of a backup are restored without its groups

- **WHEN** a backup holds no group, its default group opens new tabs in a container the backup describes, and it is
  restored
- **THEN** the container is created, and the default group names it by its id in this profile
