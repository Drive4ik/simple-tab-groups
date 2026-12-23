# Spec Delta

## MODIFIED Requirements

### Requirement: A skip-equal subscriber gets only real changes

A skip-equal subscriber SHALL be called only when the value of the key really changed. For a scalar, when the new
value differs from the former one. For an object and an array, when the content differs: the order of the keys of an
object is no content. The first write of a key and its removal are always a change: the key had no value before, or
has none after.

#### Scenario: Every event without skipEqual and with it
🔒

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
🔒

- **WHEN** the key `hotkeys` holds an array of two combinations, a subscriber of `changed.hotkeys` is subscribed with
  `skipEqual`, and a new array with the same content is written
- **THEN** the subscriber is not called

#### Scenario: An object written again with its keys in another order is skipped

- **WHEN** the key `hotkeys` holds an array of two combinations, a subscriber of `changed.hotkeys` is subscribed with
  `skipEqual`, and an array of the same combinations, the keys of each in another order, is written
- **THEN** the subscriber is not called

#### Scenario: An object with another content
🔒

- **WHEN** the key `hotkeys` holds an array of two combinations, a subscriber of `changed.hotkeys` is subscribed with
  `skipEqual`, and an array where one combination is another is written
- **THEN** the subscriber gets `{key: 'hotkeys', oldValue, newValue}` with the old and the new array

#### Scenario: The first write of a key for a skip-equal subscriber
🔒

- **WHEN** the storage has no key `showArchivedGroups`, a subscriber of `added.showArchivedGroups` is subscribed with
  `skipEqual`, and `showArchivedGroups: true`, the value a new install starts with, is written
- **THEN** the subscriber gets `{key: 'showArchivedGroups', newValue: true}`

#### Scenario: A removal of a key for a skip-equal subscriber
🔒

- **WHEN** the key `showArchivedGroups` holds `true`, a subscriber of `removed.showArchivedGroups` is subscribed with
  `skipEqual`, and the key is removed
- **THEN** the subscriber gets `{key: 'showArchivedGroups', oldValue: true}`
