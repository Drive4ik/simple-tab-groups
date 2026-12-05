# settings Specification

## Purpose

The settings of the add-on ([settings.js](/addon/src/js/settings.js)): how they are read, saved and kept in agreement
between the background and the pages, and what follows a change of each of them.

### Terms

| Term | Meaning |
| - | - |
| setting | the value under one of the keys of the settings of the add-on; the list of the keys and their defaults, the values a new install starts with, are set by the add-on, the user changes the settings on the options page and in the settings menu of the popup and the sidebar |
| context | the background of the add-on or one of its pages: the popup, the sidebar, the manager, the options page; each has its own instances of the modules |

## Requirements

### Requirement: Settings are readable at once after the module loads

The settings module SHALL give the value of any setting synchronously, right after it has loaded: the value the
storage holds. It puts no default in place of a key the storage does not have: until the add-on has prepared its data
(as in the spec `addon-data`) such a setting has no value, and `get` gives nothing for it. The given value is frozen:
it cannot be changed in place.

#### Scenario: A stored value

- **WHEN** the storage holds `showArchivedGroups: false`, and the module has loaded
- **THEN** `get('showArchivedGroups')` gives `false`

#### Scenario: The data is not prepared yet

- **WHEN** the storage is empty, and the module has loaded
- **THEN** `get('closePopupAfterChangeGroup')` gives `undefined`

#### Scenario: A value cannot be changed in place

- **WHEN** code got `get('hotkeys')` and tries to add an item to the array
- **THEN** the attempt fails with an error, the value in the module does not change

### Requirement: The settings are complete once the start has prepared the data

When the start of the add-on writes the data it prepared, the fresh data of a new install or the result of a
migration (as in the spec `addon-data`), every context SHALL get the written settings: `get` gives them, and the
subscribers are told of every setting that got a value or another one. In the background the start goes on only
after its settings module holds what was written.

#### Scenario: A new install

- **WHEN** the add-on starts on an empty storage
- **THEN** after the start `get` gives every setting its default, in the background and on a page that was open

#### Scenario: The start reads a setting right after it prepared the data

- **WHEN** the start of the add-on has written the fresh data, and right after that, without waiting, the background
  reads `get('showArchivedGroups')`
- **THEN** it reads `true`

#### Scenario: A subscriber at a new install

- **WHEN** a subscriber of `changed.showArchivedGroups` is subscribed before the start, and the add-on starts on an
  empty storage
- **THEN** it is called once, with the new value `true` and no old value

### Requirement: An unfrozen copy is available

The module SHALL give, on request, a deep copy of a setting that can be edited without touching the module:
`copy(key)` for one setting, `copy()` for all of them. The copy carries the same values as `get` at the same moment.

#### Scenario: Editing a copy leaves the module alone

- **WHEN** code got `copy('hotkeys')` and added an item to the array
- **THEN** the adding passed without an error, `get('hotkeys')` gives the former array

#### Scenario: A copy of everything carries the current values

- **WHEN** the current value is `showArchivedGroups: false`, and code got `copy()`
- **THEN** the copy has `showArchivedGroups: false` and all the other settings with their current values

### Requirement: Saving writes every passed key

`save` SHALL write every passed key into the storage, without comparing it with its current value. Right after `save`,
`get` gives the new value, without waiting for the event of the storage. The last `save` of a key wins, whatever
context the previous one was in.

#### Scenario: Two saves of one key in a row

- **WHEN** the current value is `showArchivedGroups: true`, and code calls `save({showArchivedGroups: false})` and
  right away, without waiting, `save({showArchivedGroups: true})`
- **THEN** after both calls the storage and `get('showArchivedGroups')` have `true`

#### Scenario: Another context wrote the key a moment before

- **WHEN** the current value is `showArchivedGroups: true`, page B saves `showArchivedGroups: false`, and right after
  that page A, which has not got the event yet, saves `showArchivedGroups: true`
- **THEN** `showArchivedGroups` is `true` in the storage and in every context

#### Scenario: A read right after save

- **WHEN** code calls `await save({fullPopupWidth: true})` and right away reads `get('fullPopupWidth')`
- **THEN** it reads `true`

### Requirement: Wrong arguments are refused

`save` SHALL refuse with an error an argument that is not an object of settings, or that has a key that is not a
setting, and write no key of that call. `get` and `copy` refuse a key that is not a setting with an error.

#### Scenario: A key that is not a setting

- **WHEN** code calls `save({groups: [], showArchivedGroups: false})`
- **THEN** the call fails with an error, `showArchivedGroups` in the storage does not change

#### Scenario: The argument of save is not an object

- **WHEN** code makes one of the calls `save()`, `save(null)`, `save([])`, `save('hotkeys')`
- **THEN** the call fails with an error, the storage does not change

#### Scenario: A read of a key that is not a setting

- **WHEN** code calls `get('groups')` or `copy('groups')`
- **THEN** the call fails with an error

### Requirement: A change in one context reaches every context

A change of a setting saved in one context SHALL become visible in every other open context without a message between
them: `get` there gives the new value, the subscribers (as in the spec `events`) get the event.

#### Scenario: The popup menu and the options page (manual)

- **WHEN** the options page is open, and the user unticks "Show archived groups" in the settings menu of the popup
- **THEN** the checkbox of this setting on the options page goes off without a reload of the page, the archived groups
  in the popup are hidden

#### Scenario: The options page and the sidebar (manual)

- **WHEN** the sidebar is open, and the user ticks "Show archived groups" on the options page
- **THEN** the archived groups appear in the sidebar without a reload

#### Scenario: Hotkeys between two options pages (manual)

- **WHEN** two options pages are open, and the user changes the combination of a hotkey on the first
- **THEN** the second page shows the new combination without a reload

#### Scenario: Hotkeys from the sync reach the options page (manual)

- **WHEN** the options page is open, and a trust-cloud sync changes only the hotkeys
- **THEN** the page shows the hotkeys from the cloud without a reload

### Requirement: A duplicate hotkey stays on the options page until the user fixes it

While two hotkeys on the options page have one combination, the page SHALL show both rows and save the list without
the repeat. Edits of other hotkeys are saved meanwhile, and the row with the repeat does not leave the screen.

#### Scenario: A duplicate is entered (manual)

- **WHEN** the user on the options page gives a hotkey a combination another hotkey already has
- **THEN** both rows stay on the screen and are highlighted, the storage has the list without the repeat

#### Scenario: Another hotkey is edited while the duplicate is on the page (manual)

- **WHEN** the options page has two hotkeys with one combination, and the user changes the combination of a third
  hotkey
- **THEN** the new combination of the third hotkey is saved, both rows with the repeat stay on the screen

#### Scenario: An unfinished hotkey (manual)

- **WHEN** the user on the options page adds a hotkey and has not given it an action or a whole combination yet
- **THEN** the row stays on the screen, the list of the hotkeys in the storage does not change

### Requirement: A field of the options page shows the saved value

After the user changes a field of the options page, the field SHALL show what is saved: the value as the page
corrected it, or the former value when the page refused the input. A value that came from another context is shown as
it is; the page does not check or save it again.

#### Scenario: An input corrected to the saved value (manual)

- **WHEN** the interval of the auto backup is saved as `50`, and the user enters `99` into its field on the options
  page
- **THEN** the field shows `50`

#### Scenario: A refused backup path (manual)

- **WHEN** the user enters a backup path the add-on cannot write to, and then another such path
- **THEN** each time a notification is shown and the field shows the saved path again, the path in the storage does
  not change

#### Scenario: An emptied title of the temporary container (manual)

- **WHEN** the title of the temporary container is saved as `Tmp`, and the user clears its field on the options page
- **THEN** the default title is saved, and the field shows it

### Requirement: Saving touches only data in the add-on's format

`save` SHALL write only when the major number of `version` in the storage equals the major number of the version of
the add-on. Otherwise the call writes nothing, the subscribers get nothing, `get` gives the former value. The call
answers whether it wrote: it resolves with `true` when the keys are written, with `false` when it refused.

#### Scenario: Data newer than the add-on

- **WHEN** the storage has `version` `7.0`, the add-on is of version `6.x`, and code calls
  `save({showArchivedGroups: false})`
- **THEN** the call resolves with `false`, the storage does not change, `get('showArchivedGroups')` gives the former
  value

#### Scenario: The migration has not written its data yet

- **WHEN** the storage has `version` `5.6`, the add-on of version `6.x` is still migrating the data, and code calls
  `save({showArchivedGroups: false})`
- **THEN** the call resolves with `false`, the storage does not change, after the write of the migration
  `showArchivedGroups` is the value the migration wrote

#### Scenario: Data in the add-on's format

- **WHEN** the storage has `version` `6.0`, the add-on is of version `6.1`, and code calls
  `save({showArchivedGroups: false})`
- **THEN** the value is written, the call resolves with `true`

#### Scenario: The version was written a moment before

- **WHEN** the storage had `version` `5.6`, the migration of the add-on of version `6.x` writes its data with
  `version` `6.0`, and right after that write, without waiting for the event of the storage, code calls
  `save({showArchivedGroups: false})`
- **THEN** the value is written, the call resolves with `true`

#### Scenario: No version yet

- **WHEN** the storage has no key `version`, and code calls `save({showArchivedGroups: false})`
- **THEN** the call resolves with `false`, the storage does not change

#### Scenario: A version that is not a version

- **WHEN** the storage has `version` `abc`, and code calls `save({showArchivedGroups: false})`
- **THEN** the call resolves with `false`, the storage does not change

### Requirement: The options page locks while the add-on is not working

While the add-on is not working (the background is starting, the migration is running, the data is newer than the
add-on, the start failed), the options page SHALL show no setting and not let the user change the data: it has only
the button of the debug page and the clearing of the add-on. The clearing brings the add-on back to work, and a
backup is restored into the working add-on. Once the add-on works, the page reloads by itself.

#### Scenario: The page of an add-on that is not working (manual)

- **WHEN** the add-on is not working, and the user opens the options page
- **THEN** the page has the button of the debug page and the clearing of the add-on, and nothing else: no settings,
  hotkeys, export, auto backup, sync, restore or import from other add-ons

#### Scenario: The data in the storage is not of the format of the add-on

- **WHEN** the mark of a working add-on is left from the last run, and the storage holds data with `version` `5.3`
  that the add-on of version `6.x` has not migrated yet
- **THEN** a page of the add-on takes the add-on as not working: the options page is locked, the popup and the
  manager wait for the add-on

#### Scenario: The page is opened in a container (manual)

- **WHEN** the add-on works, and the user opens the options page in a tab of a container
- **THEN** the page is reopened in an ordinary tab, and all the sections are available

#### Scenario: The add-on starts working (manual)

- **WHEN** the options page is open while the add-on is not working, and the add-on finishes its start
- **THEN** the page reloads, and all the sections are available

### Requirement: A write past the module is a change too

A write of the key of a setting into the storage past the module (a migration of the data) SHALL be reflected the same
way as `save`: `get` gives the new value, the subscribers get the event.

#### Scenario: A direct write to storage

- **WHEN** the current value is `showArchivedGroups: true`, and code writes
  `storage.local.set({showArchivedGroups: false})` directly
- **THEN** `get('showArchivedGroups')` gives `false`, the subscribers of `showArchivedGroups` are called once

### Requirement: Only a real difference is a change

An event of a change SHALL come only when the new value differs from the old one. The first write of a key the
storage did not have is a change with no old value. The same value again and a removal of the key from the storage
are not a change.

#### Scenario: One of two keys differs

- **WHEN** the current values are `showArchivedGroups: true` and `fullPopupWidth: false`, and code calls
  `save({showArchivedGroups: true, fullPopupWidth: true})`
- **THEN** the subscribers are told of one key, `fullPopupWidth`

#### Scenario: The same value again

- **WHEN** the current value is `showArchivedGroups: true`, and code calls `save({showArchivedGroups: true})`
- **THEN** the subscribers get nothing, `get('showArchivedGroups')` gives `true`

#### Scenario: The first write of a key

- **WHEN** the storage has no key `showArchivedGroups`, and `showArchivedGroups: true` is written into the storage
- **THEN** the subscribers of `showArchivedGroups` are called once, with the new value `true` and no old value, and
  `get` gives `true`

#### Scenario: Objects are compared by content

- **WHEN** the current `hotkeys` is an array of two combinations, and a new array with the same content is written
  into the storage
- **THEN** the subscribers get nothing

#### Scenario: A removed key

- **WHEN** the add-on removes the key `showArchivedGroups` from the storage while it clears its data before a reload
- **THEN** the subscribers get nothing, `get` gives the former value until the reload

### Requirement: Subscribers are told by key and as a batch

The module SHALL tell of a change with three events of one write: `changed` with the object `changes`, where every
changed key has `{key, oldValue, newValue}`; `changed:keys` with the names of the changed keys only, `keys`;
`changed.<key>` for every changed key with `{key, oldValue, newValue}`. A subscription returns a way to unsubscribe.

#### Scenario: Two keys change at once

- **WHEN** one write changes `showArchivedGroups` and `fullPopupWidth`
- **THEN** a subscriber of `changed` gets one event, its `changes` has both keys with the old and the new value; a
  subscriber of `changed:keys` gets one event with `keys` of two names and no values; a subscriber of
  `changed.showArchivedGroups` gets one event with the old and the new value of that key; a subscriber of
  `changed.colorScheme` is not called

#### Scenario: Unsubscribed

- **WHEN** a subscriber has unsubscribed, and the setting changes
- **THEN** it is not called

#### Scenario: Every event of a setting

- **WHEN** a write of a row of the table below reaches the storage, whoever made it
- **THEN** the subscribers of the events are called as the row says

| What is written into the storage | `changed.<key>` `{key, oldValue, newValue}` | `changed` `{changes}`, `changed:keys` `{keys}` |
| - | - | - |
| a scalar setting with another value | called | called once, with this key |
| a scalar setting with the value it has | not called | not called |
| an object or an array setting with another content | called | called once, with this key |
| an object or an array setting with the content it has | not called | not called |
| the first write of the key of a setting | called, without `oldValue` | called once, with this key |
| a removal of the key of a setting | not called | not called |
| a key that is not a setting (`groups`, `version`) | not called | not called |
| several settings in one write, a part of them changed | called for every changed one | called once, with the changed ones only |

### Requirement: Every reader sees the latest value

Code that needs a setting SHALL read it at the moment of use and get the last written value, whoever wrote it and in
whatever context.

#### Scenario: Restoring a backup after the default group was edited

- **WHEN** the user changed the color of the default group on the options page, then restores a backup without
  clearing the data, and a group in the backup has no color
- **THEN** the restored group gets the new default color

#### Scenario: Asking a name for a new group

- **WHEN** the user turned off "Always ask for a new group name" and creates a group from the context menu of a tab
- **THEN** the group is created with the default name, no dialog is shown

#### Scenario: A backup carries the current settings

- **WHEN** the user changed a setting on the options page and right away saves a backup
- **THEN** the backup file has this setting with the new value

### Requirement: A changed setting takes effect at once

The reaction to a change of a setting SHALL happen right at the change, wherever it came from: the page itself,
another context, the sync.

#### Scenario: Hotkeys (manual)

- **WHEN** the user changes a key combination on the options page
- **THEN** in an open tab of a site that is not discarded from memory the new combination works without a reload of
  the tab

#### Scenario: The backup interval

- **WHEN** the user changes the interval of the auto backup
- **THEN** the alarm of the backup is set to the new period, counted from the last backup

#### Scenario: The sync schedule

- **WHEN** the user turns the sync off or changes its interval
- **THEN** the alarm of the sync is removed or set anew

#### Scenario: Browser settings from the cloud

- **WHEN** the add-on has the permission for the browser settings, and a trust-cloud sync brings another position of
  a new tab
- **THEN** the position of a new tab in the settings of the browser changes right after the sync, without a restart of
  the add-on

#### Scenario: Browser settings on the options page (manual)

- **WHEN** the add-on has the permission for the browser settings, and the user changes the position of a new tab on
  the options page
- **THEN** the position in the settings of the browser changes, the page shows the value the browser has set

#### Scenario: The temporary container title

- **WHEN** the user changes the title of the temporary container
- **THEN** the existing temporary containers are renamed, a new temporary container is created with the new title, and
  the item of the temporary container in the context menus of tabs, links and bookmarks carries the new title

#### Scenario: The temporary container title in an open popup (manual)

- **WHEN** the popup is open, and the title of the temporary container changes
- **THEN** the popup shows the new title without a reload

#### Scenario: Thumbnails (manual)

- **WHEN** the user turns on the thumbnails of tabs in the manager
- **THEN** a thumbnail is taken of every tab that finishes loading from then on, and the manager shows it

#### Scenario: Context menus

- **WHEN** the user turns off "Show context menu on tabs"
- **THEN** the menu item on tabs disappears; turned on again, it appears

#### Scenario: Archived groups in the menus

- **WHEN** the user turns off "Show archived groups"
- **THEN** the archived groups leave the context menus of tabs, links and bookmarks
