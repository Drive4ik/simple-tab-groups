# storage Specification

## Purpose

The storage of the add-on (`storage.local`) as the modules of the add-on see it
([storage.js](/addon/src/js/storage.js)): what a read gives, what the event of a write of a key says, and how a
subscriber asks for real changes only.

### Terms

| Term | Meaning |
| - | - |
| value of a key | what the storage holds under the key; a key the storage does not have has no value |
| skip-equal subscriber | a subscriber (as in the spec `events`) that asked at its subscription to skip the events where the new value of the key equals the former one (`skipEqual: true`) |
| batch events | `changed` with `{changes}` and `changed:keys` with `{keys}`: one write as a whole, after the events of its keys |

## Requirements

### Requirement: A read gives only what the storage holds

A read of the storage SHALL give, of the keys it was asked for, those the storage holds: a key the storage does not
have is absent from the answer. A read without keys gives the whole storage. A caller may give a default of its own
for a key that is not a key of the data (as in the spec `addon-data`); a default for a key of the data is refused
with an error.

#### Scenario: A key the storage holds

- **WHEN** the storage holds `testKey: true`, and code reads `testKey`
- **THEN** the answer has `testKey: true`

#### Scenario: A key the storage does not hold

- **WHEN** the storage has no key `showArchivedGroups`, and code reads `showArchivedGroups`
- **THEN** the answer has no `showArchivedGroups`

#### Scenario: Several keys, one of them absent

- **WHEN** the storage holds `fullPopupWidth: true` and no `showArchivedGroups`, and code reads both keys
- **THEN** the answer has `fullPopupWidth: true` and no `showArchivedGroups`

#### Scenario: The whole storage

- **WHEN** the storage holds `version` and `testKey`, and code reads without keys
- **THEN** the answer has both keys and nothing else

#### Scenario: A default of the caller for a key that is not data

- **WHEN** the storage has no key `tabsToRestore`, and code reads it with a default of its own, an empty list
- **THEN** the answer has `tabsToRestore` as an empty list

#### Scenario: A default for a key of the data

- **WHEN** code reads `showArchivedGroups`, `groups` or `version` with a default of its own
- **THEN** the call fails with an error, and nothing is read

### Requirement: A storage key reports the kind of its change

The event of a storage key SHALL name the kind of the change: `added.<key>` with `{key, newValue}` when the key was
not there; `removed.<key>` with `{key, oldValue}` when the key is removed; `changed.<key>` with
`{key, oldValue, newValue}` when it is written over a former value. The same scalar written again is an event for no
subscriber. A subscriber without `skipEqual` gets an object and an array in `changed.<key>` on every write, whether or
not the content is equal.

#### Scenario: The first write of a key

- **WHEN** the storage has no key `testKey`, and `testKey: true` is written
- **THEN** a subscriber of `added.testKey` gets `{key: 'testKey', newValue: true}`, the subscribers of
  `changed.testKey` and `removed.testKey` are not called

#### Scenario: The same scalar written again

- **WHEN** the key `testKey` holds `true`, and `testKey: true` is written
- **THEN** no subscriber is called, neither with `skipEqual` nor without

#### Scenario: A scalar changed

- **WHEN** the key `testKey` holds `true`, and `testKey: false` is written
- **THEN** a subscriber of `changed.testKey` gets `{key: 'testKey', oldValue: true, newValue: false}`

#### Scenario: A key removed

- **WHEN** the key `testKey` holds `false`, and it is removed from the storage
- **THEN** a subscriber of `removed.testKey` gets `{key: 'testKey', oldValue: false}`, a subscriber of
  `changed.testKey` is not called

#### Scenario: A removal of an absent key

- **WHEN** the storage has no key `testKey`, and it is removed from the storage
- **THEN** no subscriber is called

#### Scenario: An object written again with the same content

- **WHEN** the key `groups` holds a list of groups, a subscriber of `changed.groups` is subscribed without
  `skipEqual`, and a new list with the same content is written
- **THEN** the subscriber is called, `oldValue` and `newValue` are equal by content

### Requirement: A skip-equal subscriber gets only real changes

A skip-equal subscriber SHALL be called only when the value of the key really changed. For a scalar, when the new
value differs from the former one. For an object and an array, when the content differs: the order of the keys of an
object is no content. The first write of a key and its removal are always a change: the key had no value before, or
has none after.

#### Scenario: Every event without skipEqual and with it

- **WHEN** a key of the storage is written or removed, one subscriber of the event of a row of the table below is
  subscribed without `skipEqual`, another with it
- **THEN** each of them is called when its column of the row says so

| Event and message | Value | Without `skipEqual` | With `skipEqual` |
| - | - | - | - |
| `added.<key>` `{key, newValue}` | a scalar | on every first write of the key | the same |
| `added.<key>` `{key, newValue}` | an object, an array | on every first write of the key | the same |
| `changed.<key>` `{key, oldValue, newValue}` | a scalar | when `newValue` differs from `oldValue` | the same |
| `changed.<key>` `{key, oldValue, newValue}` | an object, an array | on every write over a former value | when `newValue` differs from `oldValue` by content |
| `removed.<key>` `{key, oldValue}` | a scalar | on every removal of the key | the same |
| `removed.<key>` `{key, oldValue}` | an object, an array | on every removal of the key | the same |
| `changed` `{changes}` | — | once per write, with all the keys an event of the key went out for without `skipEqual` | only with the keys the event of the key would come for with `skipEqual`; does not come when there are none |
| `changed:keys` `{keys}` | — | the same, the names of the keys only | the same, the names of the keys only |

#### Scenario: An object written again with the same content is skipped

- **WHEN** the key `hotkeys` holds an array of two combinations, a subscriber of `changed.hotkeys` is subscribed with
  `skipEqual`, and a new array with the same content is written
- **THEN** the subscriber is not called

#### Scenario: An object written again with its keys in another order is skipped

- **WHEN** the key `hotkeys` holds an array of two combinations, a subscriber of `changed.hotkeys` is subscribed with
  `skipEqual`, and an array of the same combinations, the keys of each in another order, is written
- **THEN** the subscriber is not called

#### Scenario: An object with another content

- **WHEN** the key `hotkeys` holds an array of two combinations, a subscriber of `changed.hotkeys` is subscribed with
  `skipEqual`, and an array where one combination is another is written
- **THEN** the subscriber gets `{key: 'hotkeys', oldValue, newValue}` with the old and the new array

#### Scenario: The first write of a key for a skip-equal subscriber

- **WHEN** the storage has no key `showArchivedGroups`, a subscriber of `added.showArchivedGroups` is subscribed with
  `skipEqual`, and `showArchivedGroups: true`, the value a new install starts with, is written
- **THEN** the subscriber gets `{key: 'showArchivedGroups', newValue: true}`

#### Scenario: A removal of a key for a skip-equal subscriber

- **WHEN** the key `showArchivedGroups` holds `true`, a subscriber of `removed.showArchivedGroups` is subscribed with
  `skipEqual`, and the key is removed
- **THEN** the subscriber gets `{key: 'showArchivedGroups', oldValue: true}`

### Requirement: Batch events carry the keys of one write

The batch events SHALL come once per write, after the events of its keys. A subscriber without `skipEqual` gets in
them every key an event of the key of any kind went out for. A skip-equal subscriber gets only the keys whose value
really changed, and is not called when there are none.

#### Scenario: One write of two keys, one of them unchanged

- **WHEN** the key `hotkeys` holds an array, the key `showArchivedGroups` holds `true`, and one write writes an array
  `hotkeys` of the same content and `showArchivedGroups: false`
- **THEN** a subscriber of `changed:keys` without `skipEqual` gets `keys` with `hotkeys` and `showArchivedGroups`; a
  subscriber of `changed:keys` with `skipEqual` gets `keys` with `showArchivedGroups` only; a subscriber of `changed`
  with `skipEqual` gets `changes` with `showArchivedGroups` only

#### Scenario: A write with no real change

- **WHEN** the key `hotkeys` holds an array, and an array of the same content is written
- **THEN** the subscribers of `changed` and `changed:keys` without `skipEqual` are called with `hotkeys`; the
  subscribers of `changed` and `changed:keys` with `skipEqual` are not called

#### Scenario: A write of only the same scalars

- **WHEN** the key `showArchivedGroups` holds `true`, and `showArchivedGroups: true` is written
- **THEN** no batch event comes, neither with `skipEqual` nor without

### Requirement: A context can stop hearing the storage

After `unsubscribe` no subscriber of the context (as in the spec `settings`) SHALL be called for any write or removal,
until the context is loaded anew. Reads and writes of the storage go on working there, and the other contexts hear
the storage as before. There is no way back: the context hears the storage again only once it is loaded anew. The
add-on unsubscribes before it restores a backup or clears its data: a reload of the add-on always follows.

#### Scenario: A write after the context unsubscribed

- **WHEN** the background called `unsubscribe`, and a page writes `testKey: true`
- **THEN** no subscriber of the background is called, a subscriber of `added.testKey` on the page gets
  `{key: 'testKey', newValue: true}`

#### Scenario: Reads and writes go on

- **WHEN** a context called `unsubscribe`, then writes `testKey: true` and reads `testKey`
- **THEN** it reads `true`

#### Scenario: A context unsubscribes twice

- **WHEN** a context calls `unsubscribe` a second time
- **THEN** the call passes without an error

#### Scenario: The data is cleared after the contexts unsubscribed

- **WHEN** the background and an open page called `unsubscribe`, and the storage is cleared
- **THEN** no subscriber is called in either of them

#### Scenario: A page stops hearing the storage when the add-on locks it (manual)

- **WHEN** the options page is open, and the user starts the clearing of the add-on on it
- **THEN** the page shows no error, and the add-on reloads
