# Spec Delta

## ADDED Requirements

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
