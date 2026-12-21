# containers Specification

## Purpose

The containers of the browser as the add-on works with them ([containers.js](/addon/src/js/containers.js)): the
events it raises about them, the temporary container, and what becomes of a group and of a tab when the container
they name is gone.

### Terms

| Term | Meaning |
| - | - |
| ordinary container | a container of the browser that is not a temporary one |
| temporary container | a container the add-on creates for a tab and removes when no tab is left in it; it is told by its name: the title the setting `temporaryContainerTitle` holds and the number of the container |
| the temporary container | the entry `temporary-container` the add-on holds in place of every temporary container: in a key of a group, in a saved tab, in the list of the containers a page shows |
| container that is gone | an id of a container the data of the add-on names, while the browser has no container with it |
| container of a group | the container a group opens its new tabs in, the key `newTabContainer`; a group may have none |

## Requirements

### Requirement: The add-on tells of the containers by events

The background SHALL raise the events of `Containers.on` for every context (as in the spec `settings`), its own too:
`added` with the container, `updated` with its id and the changed fields and `removed` with its id, each of an
ordinary container, and `updated.temporary` with the temporary container when its title changes. Each is followed by
`changed` with the ordinary containers and `changed:keys` with their ids. A handler finds the new state in its context.

#### Scenario: A container is created, renamed and removed

- **WHEN** an ordinary container is created, then renamed, then removed
- **THEN** the handlers of the background and of an open page get `added` with the container, `updated` with its id
  and the new name, `removed` with its id, in this order, each followed by `changed` and `changed:keys`; when a handler
  is called, the containers its context gives are those the event has left

#### Scenario: A temporary container comes and goes

- **WHEN** the add-on creates a temporary container, and it is removed
- **THEN** no event comes, and a page knows the container as a temporary one while it is there

#### Scenario: A container is renamed into a temporary one and back

- **WHEN** an ordinary container gets the name of a temporary container, and then its former name
- **THEN** the handlers get `removed`, then `added`, each followed by `changed` and `changed:keys`

#### Scenario: The title of the temporary container is changed

- **WHEN** the setting `temporaryContainerTitle` is saved as `Tmp`, and the browser has no temporary container
- **THEN** the handlers get `updated.temporary` with the temporary container named `Tmp`, then `changed` and
  `changed:keys`, and a page gives the temporary container by the name `Tmp`

### Requirement: A container that is gone leaves the groups

A key of a group or of the default group that names a container that is gone SHALL lose it: the group is left without
a container, and its lists of the caught and of the excluded containers hold that container no more. The add-on does
it when a container is removed, and once at its start, for the containers removed while it was off or starting. The
button of the add-on and the menus are drawn anew for the groups that changed.

#### Scenario: The container of a group is removed

- **WHEN** a group opens its new tabs in the container `Work`, and that container is removed
- **THEN** the item of the group in the menu of a tab, which named the group as `[Work] Group`, names it as `Group`

#### Scenario: A container is removed while the add-on starts

- **WHEN** the storage holds a group that opens its new tabs in a container, and the container is removed during the
  start of the add-on, before the add-on hears the containers
- **THEN** once the start is over the group in the storage has no container

### Requirement: A read of a container that is gone gives what the cleaning will leave

Until the data is cleaned, a reader SHALL get what the cleaning will leave. A group that names a container that is
gone reads as a group without a container. A tab of such a container gets its container by the settings of its group,
as a tab of any other container does; where they keep the container of a tab, a temporary one stands in. A tab is
never removed for its container, and a tab that is open stays as it is.

#### Scenario: The title of the group

- **WHEN** a group names a container that is gone as the container of the group, and its title is built with the
  container
- **THEN** the title names no container, while the title of a group whose container the browser has names it

#### Scenario: A new tab of the group

- **WHEN** a tab without a container opens in a group that names a container that is gone as the container of the group
- **THEN** the tab gets no container

#### Scenario: A tab is created under a container that is gone

- **WHEN** a tab that names a container that is gone is created in a group of a row of the table
- **THEN** the tab opens in the container the row names

| The group | The tab opens in |
| - | - |
| has a container and reopens tabs in it | the container of the group |
| has no container and reopens tabs | no container |
| has a container and keeps the containers of tabs | a new temporary container |
| has no container and keeps the containers of tabs | a new temporary container |

### Requirement: The title of a group follows the name of its container

The button of the add-on and the menus name a group together with the container of the group. When that container
gets another name, and when the title of the temporary container changes for a group that opens its new tabs in a
temporary container, they SHALL be drawn anew with the new name.

#### Scenario: A container is renamed

- **WHEN** a group opens its new tabs in the container `Work`, and that container is renamed to `Job`
- **THEN** the item of the group in the menu of a tab names the group as `[Job] Group`

#### Scenario: The temporary container gets another title

- **WHEN** a group loaded in a window opens its new tabs in a temporary container, and the setting
  `temporaryContainerTitle` is saved as `Tmp`
- **THEN** the title of the button of that window begins with `[Tmp] Group`

### Requirement: The temporary container has a color the browser has

The temporary container SHALL carry the name of a color the browser gives a container, so that the pages of the
add-on draw its icon as they draw the icon of a temporary container of the browser.

#### Scenario: The color of a temporary container

- **WHEN** the add-on creates a temporary container
- **THEN** the browser names its color as the temporary container names its own

#### Scenario: The icon in the dark theme (manual)

- **WHEN** the dark theme of the add-on is on, and a group opens its new tabs in a temporary container
- **THEN** the icon of the container at the group in the popup has the color of the text
