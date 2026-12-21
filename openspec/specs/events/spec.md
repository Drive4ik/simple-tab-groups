# events Specification

## Purpose

The events the modules of the add-on raise for each other and for the pages through `on` (`Groups.on`, `Tabs.on`,
`Windows.on`, `Containers.on`, `Cloud.on`, `Storage.on`, `Settings.on`): what a handler gets and what the name of an
event says.

### Terms

| Term | Meaning |
| - | - |
| handler | a function passed to `on` of a module; it is called on every event it is subscribed to |
| subscriber | code that asked a module, through its `on`, to tell it of the events of one or several kinds |
| message | the object of an event: `action` is the name of the event, the other fields are its data and lie next to `action` |

## Requirements

### Requirement: A handler gets its own copy of the message

Every handler SHALL get its own copy of the message: an edit of the fields of the message in one handler is not seen
by another handler of the same event and does not change the data of the module that raised the event. This holds in
the context (as in the spec `settings`) that raised the event as in any other.

#### Scenario: Two handlers in the context that raised the event

- **WHEN** the background has two handlers of `Groups.on('added')`, a group is created, and the first handler writes
  a new field into the group object it got
- **THEN** the second handler gets the group object without this field, and the group that `Groups.add`
  ([groups.js](/addon/src/js/groups.js)) returned does not have it

#### Scenario: Two handlers of a storage key

- **WHEN** there are two handlers of `Storage.on('changed.hotkeys')`, and the first adds an item to `newValue`
- **THEN** the second gets `newValue` without this item

#### Scenario: A handler of a frozen value

- **WHEN** there are two handlers of `Settings.on('changed.hotkeys')`, and the first adds an item to `newValue`
- **THEN** the adding passes without an error, the second handler gets the array without this item,
  `Settings.get('hotkeys')` gives the array without it

### Requirement: A handler that throws does not stop the others

A handler that throws SHALL not keep the other handlers of the event from being called, nor the module that raised
the event from finishing its work. The error goes to the log of that module, for the storage and the settings into
the saved errors of the add-on, and the user is shown nothing.

#### Scenario: A settings handler throws

- **WHEN** one write changes `showArchivedGroups` and `fullPopupWidth`, and a handler of
  `Settings.on('changed.showArchivedGroups')` throws
- **THEN** the handler of `Settings.on('changed.fullPopupWidth')` is called, `Settings.get` gives both new values, a
  handler of `Settings.on('changed')` gets both keys, the error is among the saved errors of the add-on, and no
  notification is shown

#### Scenario: A channel handler throws

- **WHEN** the background has two handlers of `Groups.on('added')`, a group is created, and the first handler throws
- **THEN** the second handler is called, and `Groups.add` returns the group

### Requirement: The name of an event says what its message carries

The name of an event SHALL say what happened and what lies in the message: a dot narrows the subject of the event
(`updated.group`, `changed.<key>`: an event of one subject), a colon gives another composition of the data of the same
event (`changed:keys`: the same changes, but only the names of the keys). The same name in two modules carries the
same fields.

#### Scenario: One write, three names

- **WHEN** one write changes two keys of the storage, both had a former value
- **THEN** a handler of `Storage.on('changed')` gets `changes` with both keys and their old and new value; a handler
  of `Storage.on('changed:keys')` gets `keys` of two names and nothing more; a handler of `Storage.on('changed.<key>')`
  of each of the keys gets `{key, oldValue, newValue}` of its key

#### Scenario: The same names in the settings module

- **WHEN** one write changes two settings
- **THEN** `Settings.on('changed')`, `Settings.on('changed:keys')` and `Settings.on('changed.<key>')` carry the same
  fields as the events of the same names of `Storage.on`

### Requirement: The stages of a sync come as stage events of the cloud

The sync SHALL tell of itself on the channel of the cloud with the events of its stages, the subject `sync` after the
dot: `start.sync`, the sync began; `progress.sync` with `{progress}`, a step of the progress; `success.sync`, the sync
passed; `fail.sync`, the sync did not pass; `finish.sync`, the sync ended, whatever the outcome. The question of the
background to the pages whether one of them shows the sync is `request.sync.ui`, the answer of a page is
`response.sync.ui`.

#### Scenario: A successful sync

- **WHEN** the user starts the sync with the button on the options page, and the sync passes
- **THEN** the handlers of `Cloud.on` get, in this order, `start.sync`, one or several `progress.sync`,
  `success.sync`, `finish.sync`; `fail.sync` does not come

#### Scenario: A failed sync

- **WHEN** the user starts the sync with the button on the options page with a wrong token
- **THEN** the handlers of `Cloud.on` get `start.sync`, then `fail.sync`, then `finish.sync`; `success.sync` does not
  come

#### Scenario: A page that shows the sync answers the background (manual)

- **WHEN** the options page is open, the user starts the sync with the button, and the sync does not pass
- **THEN** the background sends `request.sync.ui`, the page answers `response.sync.ui`, and the error is shown by the
  page, not by a notification

### Requirement: An updated event carries the id and the changed fields

An event of a change of one thing SHALL carry its id and the changed fields and nothing more: `Groups.on('updated')` →
`{groupId, changeInfo}`, `Tabs.on('updated')` → `{tabId, changeInfo}`.

#### Scenario: A group renamed (manual)

- **WHEN** the user renamed a group in the popup
- **THEN** a handler of `Groups.on('updated')` on the options page gets `{groupId, changeInfo: {title}}`, and the list
  of groups of the page shows the new name

#### Scenario: A plugin is told of a group update

- **WHEN** the icon of a group changed, and a plugin of `EXTENSIONS_WHITE_LIST` is subscribed to `group-updated`
- **THEN** the plugin gets `group-updated` with the whole group, read by the add-on anew

#### Scenario: The group is gone by the time it is read

- **WHEN** an `updated` event names a group that is no longer in the storage, and a plugin of
  `EXTENSIONS_WHITE_LIST` is subscribed to `group-updated`
- **THEN** the plugin gets no `group-updated`, and no error is raised

### Requirement: An event about a change goes out after the change is stored

An event of a change SHALL go out after the change is written into the storage: a handler that reads the storage by
the id from the event gets the new state.

#### Scenario: A handler reads the group it is told about

- **WHEN** the user renamed a group in the popup, and a handler of `Groups.on('updated')` reads the group from the
  storage by `groupId`
- **THEN** it reads the new name

#### Scenario: The containers of groups are put in order

- **WHEN** the add-on removed from the groups a container that is no longer there, and a handler of
  `Groups.on('updated')` reads the group from the storage by `groupId`
- **THEN** it reads the group without that container

### Requirement: A subscription refuses wrong arguments

A subscription SHALL take only a function as the handler, only the prefs of a subscription the module has declared
and, where the module has declared the names of its events, only those names. `Storage.on` declares the pref
`skipEqual` and no names; `Settings.on` declares no prefs and the names `changed`, `changed:keys` and `changed.<key>`
of every setting; the channels (`Groups.on`, `Tabs.on` and the like) declare neither. Anything else fails with an
error and subscribes nothing.

#### Scenario: A storage subscription with a mistyped pref

- **WHEN** code subscribes with `Storage.on('changed.hotkeys', handler, {skipEquals: true})`
- **THEN** the call fails with an error, `handler` is not subscribed

#### Scenario: A settings subscription with skipEqual

- **WHEN** code subscribes with `Settings.on('changed.hotkeys', handler, {skipEqual: false})`
- **THEN** the call fails with an error: `Settings.on` always gives real changes only

#### Scenario: A settings subscription with an unknown event name

- **WHEN** code subscribes with `Settings.on('changed.groups', handler)`, with
  `Settings.on('changed.hotkey', handler)` or with `Settings.on('added.hotkeys', handler)`
- **THEN** each call fails with an error, `handler` is not subscribed

#### Scenario: A handler that is not a function

- **WHEN** code subscribes with `Storage.on('changed.hotkeys', undefined)` or `Groups.on('updated', {})`
- **THEN** the call fails with an error, nothing is subscribed
