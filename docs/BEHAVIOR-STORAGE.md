# Reference: `browser.storage` events (`storage.onChanged`)

Verified live on Firefox 156 (September 2026), §4–§6 on Firefox 160.0b5 and §7–§8 on Firefox 161 (November 2026), with the
throwaway test add-on (`test-addon/`), in a clean profile with no other add-ons. Every fact here is one browser build on one machine; a claim
is as strong as the runs cited next to it, and no stronger.

Only facts confirmed by an actual test run belong in "Verified facts" — never assumptions about how
the browser "probably" works. State tables, markers, confirmation rules and how the tests are
written — BEHAVIOR-NOTATION.md. There is no state table for storage: the event log carries every
action as its own line, and the lines under it are the events that action caused; nothing under
an action means no event. A line `page …` is the event as a page of the add-on got it, stamped with
the clock of the page (§4); a line `storage.local.set … resolved` is the moment the promise of the
write resolved in the background. An event whose changes object holds no key at all is printed as
`no keys` (§8).

**A new fact is appended as the next number at the end of "Verified facts". Numbers are never
renumbered or reused** — code comments reference them by number (`docs/BEHAVIOR-STORAGE.md §1`).

---

## Verified facts

### 1. The first write of a key delivers `oldValue` PRESENT with the value `undefined`, a removal delivers no `newValue` at all, and a removal of an absent key delivers nothing (R25.01–R25.05)

The change object of `storage.local.set` on a key that had no value has both properties
(`keys:[oldValue, newValue]`), and `oldValue` is `undefined` — present, not absent. The change
object of `storage.local.remove` has only `oldValue` (`keys:[oldValue]`); `newValue` is not on the
object. `storage.local.remove` of a key that is not there fires no event. The same for every value
type tried: boolean, string, number, array, object.

### 2. Writing the same value again fires the event, with equal `oldValue` and `newValue` — arrays and objects included (R25.01–R25.05)

The browser does not compare: a `set` with the value the key already holds delivers a change with
`oldValue` equal to `newValue`. For an array and an object the second write was a fresh copy with
the same content, and the event came just the same. A listener that wants "changed" has to
compare the two itself.

### 3. `storage.onChanged` and `storage.local.onChanged` report the same change objects (R25.01–R25.05)

Every action delivered one event to each listener with identical `keys`, `oldValue` and
`newValue`; the global one adds `areaName: "local"`.

R25.01, a boolean key:

```text
    0ms  action                   storage.local.remove(testKey) while the key is absent
    0ms  action                   storage.local.set({testKey: true}) - the first write
   14ms  storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: boolean true
   14ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: boolean true
    0ms  action                   storage.local.set({testKey: true}) - the same value again, a fresh copy
    1ms  storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean true
    1ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean true
    0ms  action                   storage.local.set({testKey: false}) - a changed value
    3ms  storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean false
    4ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean false
    0ms  action                   storage.local.remove(testKey)
    1ms  storage.onChanged        testKey  areaName:local  keys:[oldValue]  oldValue: boolean false  newValue: absent
    1ms  storage.local.onChanged  testKey  keys:[oldValue]  oldValue: boolean false  newValue: absent
```

R25.05, an object key (R25.02 string, R25.03 number and R25.04 array differ only in the values):

```text
    0ms  action                   storage.local.remove(testKey) while the key is absent
    0ms  action                   storage.local.set({testKey: {"a":1}}) - the first write
    3ms  storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: object {"a":1}
    3ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: object {"a":1}
    0ms  action                   storage.local.set({testKey: {"a":1}}) - the same value again, a fresh copy
    1ms  storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":1}
    1ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":1}
    0ms  action                   storage.local.set({testKey: {"a":2}}) - a changed value
    3ms  storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":2}
    4ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":2}
    0ms  action                   storage.local.remove(testKey)
    5ms  storage.onChanged        testKey  areaName:local  keys:[oldValue]  oldValue: object {"a":2}  newValue: absent
    5ms  storage.local.onChanged  testKey  keys:[oldValue]  oldValue: object {"a":2}  newValue: absent
```

### 4. A page of the add-on gets `storage.onChanged` and `storage.local.onChanged` too, for a write of the background and for a write of its own, with the same change object the background gets (R25.06)

A page of the add-on in a tab (`storage-page.html`, in a window of its own, listening from the first
line of its script) gets both events for a write the background made and for a write the page made
itself. The change object is the one the background gets: the same `keys`, `oldValue`, `newValue`,
and `areaName: "local"` on `storage.onChanged`. The page lines carry the clock of the page; both
contexts have the events at the same millisecond.

```text
    0ms  action                        storage.local.set({testKey: "background"}) by the background - the first write
    3ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "background"
    3ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "background"
    3ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "background"
    3ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "background"
    0ms  action                        storage.local.set({testKey: "page"}) by the page
    8ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
    8ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
    8ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
    8ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
```

### 5. In the context that writes, `await storage.local.set()` resolves BEFORE the events of that write arrive: the first write, a change and the same value again alike, in the background and in a page (R25.07)

The order inside the writer's own context is always: the resolve of `set`, then `storage.onChanged`,
then `storage.local.onChanged`, about 2 ms after the resolve. It does not depend on what the write
is — the first write of the key, a changed value, the same value again — and it is the same in the
background and in a page of the add-on. The other context gets the events at the same millisecond
as the writer.

```text
    0ms  action                        storage.local.set({testKey: "first"}) by the background - the first write
   12ms  storage.local.set "first"     resolved
   14ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
   14ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
   13ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
   14ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
    0ms  action                        storage.local.set({testKey: "second"}) by the background - a changed value
    4ms  storage.local.set "second"    resolved
    6ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    6ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    5ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    5ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    0ms  action                        storage.local.set({testKey: "second"}) by the background - the same value again
    2ms  storage.local.set "second"    resolved
    4ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
    4ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
    3ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
    3ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
    0ms  action                        storage.local.remove(testKey) - the key is absent again for the first write of the page
    2ms  storage.onChanged             testKey  areaName:local  keys:[oldValue]  oldValue: string "second"  newValue: absent
    2ms  storage.local.onChanged       testKey  keys:[oldValue]  oldValue: string "second"  newValue: absent
    2ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue]  oldValue: string "second"  newValue: absent
    2ms  page storage.local.onChanged  testKey  keys:[oldValue]  oldValue: string "second"  newValue: absent
    0ms  action                        storage.local.set({testKey: "first"}) by the page - the first write
    6ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
    7ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
    6ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
    6ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "first"
    0ms  action                        storage.local.set({testKey: "second"}) by the page - a changed value
    3ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    3ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    3ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    3ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: string "first"  newValue: string "second"
    0ms  action                        storage.local.set({testKey: "second"}) by the page - the same value again
    2ms  storage.onChanged             testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
    2ms  storage.local.onChanged       testKey  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
    2ms  page storage.onChanged        testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
    2ms  page storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: string "second"  newValue: string "second"
```

The order inside the writer, kept by the writer itself (the page's resolve is not in the log above:
the reply of the page and its reports are not ordered against each other on the way to the
background):

```text
background, the first write:         set "first" resolved  → storage.onChanged "first"  → storage.local.onChanged "first"
background, a changed value:         set "second" resolved → storage.onChanged "second" → storage.local.onChanged "second"
background, the same value again:    set "second" resolved → storage.onChanged "second" → storage.local.onChanged "second"
page, the first write:               set "first" resolved  → storage.onChanged "first"  → storage.local.onChanged "first"
page, a changed value:               set "second" resolved → storage.onChanged "second" → storage.local.onChanged "second"
page, the same value again:          set "second" resolved → storage.onChanged "second" → storage.local.onChanged "second"
```

### 6. Two writes of one key back to back with no await between them: every context gets the events in the order of the writes, each resolve comes after the events of the previous write and before the events of its own, and the last event names the value `storage.local.get` reads (R25.08)

Two writes of the background, two writes of a page, then a write of the background and a write of
the page right after it (the page writes once the message of the background has reached it): in
every case both contexts get the events of the first write and then the events of the second, and
`storage.local.get` reads the value of the second write. In the writer, the resolve of the second
write comes after the events of the first and before its own events (§5). An event never arrives
out of the order of the writes.

```text
    0ms  action                          storage.local.set({testKey: 1}); storage.local.set({testKey: 2}) by the background, no await between
    1ms  storage.local.set 1             resolved
    2ms  storage.onChanged               testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    2ms  storage.local.onChanged         testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    2ms  page storage.onChanged          testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    2ms  storage.local.set 2             resolved
    2ms  page storage.local.onChanged    testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    3ms  storage.onChanged               testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 1  newValue: number 2
    3ms  storage.local.onChanged         testKey  keys:[oldValue, newValue]  oldValue: number 1  newValue: number 2
    3ms  page storage.onChanged          testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 1  newValue: number 2
    3ms  page storage.local.onChanged    testKey  keys:[oldValue, newValue]  oldValue: number 1  newValue: number 2
    0ms  action                          storage.local.set({testKey: 3}); storage.local.set({testKey: 4}) by the page, no await between
    5ms  storage.onChanged               testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 2  newValue: number 3
    5ms  storage.local.onChanged         testKey  keys:[oldValue, newValue]  oldValue: number 2  newValue: number 3
    5ms  page storage.onChanged          testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 2  newValue: number 3
    5ms  page storage.local.onChanged    testKey  keys:[oldValue, newValue]  oldValue: number 2  newValue: number 3
    6ms  storage.onChanged               testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 3  newValue: number 4
    6ms  storage.local.onChanged         testKey  keys:[oldValue, newValue]  oldValue: number 3  newValue: number 4
    5ms  page storage.onChanged          testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 3  newValue: number 4
    6ms  page storage.local.onChanged    testKey  keys:[oldValue, newValue]  oldValue: number 3  newValue: number 4
    0ms  action                          storage.local.set({testKey: "background"}) by the background, and set({testKey: "page"}) by the page right after it
    0ms  storage.local.set "background"  resolved
    1ms  storage.onChanged               testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 4  newValue: string "background"
    1ms  storage.local.onChanged         testKey  keys:[oldValue, newValue]  oldValue: number 4  newValue: string "background"
    1ms  page storage.onChanged          testKey  areaName:local  keys:[oldValue, newValue]  oldValue: number 4  newValue: string "background"
    1ms  page storage.local.onChanged    testKey  keys:[oldValue, newValue]  oldValue: number 4  newValue: string "background"
    2ms  storage.onChanged               testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
    2ms  storage.local.onChanged         testKey  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
    1ms  page storage.onChanged          testKey  areaName:local  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
    1ms  page storage.local.onChanged    testKey  keys:[oldValue, newValue]  oldValue: string "background"  newValue: string "page"
```

The orders each context kept, and what `storage.local.get` read at the end:

```text
two writes of the background, background:  set 1 resolved → onChanged 1 → local.onChanged 1 → set 2 resolved → onChanged 2 → local.onChanged 2
two writes of the background, page:        onChanged 1 → local.onChanged 1 → onChanged 2 → local.onChanged 2
two writes of the background, get:         number 2
two writes of the page, background:        onChanged 3 → local.onChanged 3 → onChanged 4 → local.onChanged 4
two writes of the page, page:              set 3 resolved → onChanged 3 → local.onChanged 3 → set 4 resolved → onChanged 4 → local.onChanged 4
two writes of the page, get:               number 4
background then page, background:          set "background" resolved → onChanged "background" → local.onChanged "background" → onChanged "page" → local.onChanged "page"
background then page, page:                onChanged "background" → local.onChanged "background" → set "page" resolved → onChanged "page" → local.onChanged "page"
background then page, get:                 string "page"
```

### 7. `storage.session` reports a change the way `storage.local` does: the first write with `oldValue` present as `undefined`, the same value again as an event, a removal without `newValue`, and no event for a removal of an absent key (R25.09)

The sequence of §1 and §2 on a key of `storage.session`, a boolean and then an object: every step
gives what it gives for `storage.local`. `storage.onChanged` names the area, `areaName: "session"`,
and `storage.session.onChanged` delivers the same change objects.

```text
    0ms  action                     storage.session.remove(testKey) while the key is absent
    0ms  action                     storage.session.set({testKey: true}) - the first write
    3ms  storage.onChanged          testKey  areaName:session  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: boolean true
    3ms  storage.session.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: boolean true
    0ms  action                     storage.session.set({testKey: true}) - the same value again, a fresh copy
    3ms  storage.onChanged          testKey  areaName:session  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean true
    4ms  storage.session.onChanged  testKey  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean true
    0ms  action                     storage.session.set({testKey: false}) - a changed value
    2ms  storage.onChanged          testKey  areaName:session  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean false
    4ms  storage.session.onChanged  testKey  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean false
    0ms  action                     storage.session.remove(testKey)
    1ms  storage.onChanged          testKey  areaName:session  keys:[oldValue]  oldValue: boolean false  newValue: absent
    1ms  storage.session.onChanged  testKey  keys:[oldValue]  oldValue: boolean false  newValue: absent
    0ms  action                     storage.session.remove(testKey) while the key is absent
    0ms  action                     storage.session.set({testKey: {"a":1}}) - the first write
    3ms  storage.onChanged          testKey  areaName:session  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: object {"a":1}
    4ms  storage.session.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: object {"a":1}
    0ms  action                     storage.session.set({testKey: {"a":1}}) - the same value again, a fresh copy
    3ms  storage.onChanged          testKey  areaName:session  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":1}
    3ms  storage.session.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":1}
    0ms  action                     storage.session.set({testKey: {"a":2}}) - a changed value
    1ms  storage.onChanged          testKey  areaName:session  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":2}
    1ms  storage.session.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":2}
    0ms  action                     storage.session.remove(testKey)
    2ms  storage.onChanged          testKey  areaName:session  keys:[oldValue]  oldValue: object {"a":2}  newValue: absent
    3ms  storage.session.onChanged  testKey  keys:[oldValue]  oldValue: object {"a":2}  newValue: absent
```

### 8. `storage.sync` differs in two places: the first write of a key carries no `oldValue` at all, and a removal of an absent key still fires an event, with a changes object that holds no key (R25.10)

The same sequence on a key of `storage.sync`, in a clean profile; whether a Firefox account signed
in changes it was not tested.

- **The first write has only `newValue`** (`keys:[newValue]`): `oldValue` is not on the change
  object, where `storage.local` and `storage.session` have it present with the value `undefined`
  (§1, §7).
- **A removal of a key that is not there fires both events**, `storage.onChanged` with
  `areaName: "sync"` and `storage.sync.onChanged`, and the changes object is empty.
- The rest is as in §1 and §2: the same value again fires with equal `oldValue` and `newValue`, a
  change carries both, a removal carries no `newValue`.

Most events came 13–23 ms after the call, against 1–4 ms for `storage.session` in §7: a figure of
one machine, not a rule.

```text
    0ms  action                  storage.sync.remove(testKey) while the key is absent
    1ms  storage.onChanged       areaName:sync  no keys
    2ms  storage.sync.onChanged  no keys
    0ms  action                  storage.sync.set({testKey: true}) - the first write
   20ms  storage.onChanged       testKey  areaName:sync  keys:[newValue]  oldValue: absent  newValue: boolean true
   21ms  storage.sync.onChanged  testKey  keys:[newValue]  oldValue: absent  newValue: boolean true
    0ms  action                  storage.sync.set({testKey: true}) - the same value again, a fresh copy
   14ms  storage.onChanged       testKey  areaName:sync  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean true
   14ms  storage.sync.onChanged  testKey  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean true
    0ms  action                  storage.sync.set({testKey: false}) - a changed value
   13ms  storage.onChanged       testKey  areaName:sync  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean false
   14ms  storage.sync.onChanged  testKey  keys:[oldValue, newValue]  oldValue: boolean true  newValue: boolean false
    0ms  action                  storage.sync.remove(testKey)
   13ms  storage.onChanged       testKey  areaName:sync  keys:[oldValue]  oldValue: boolean false  newValue: absent
   13ms  storage.sync.onChanged  testKey  keys:[oldValue]  oldValue: boolean false  newValue: absent
    0ms  action                  storage.sync.remove(testKey) while the key is absent
    1ms  storage.onChanged       areaName:sync  no keys
    1ms  storage.sync.onChanged  no keys
    0ms  action                  storage.sync.set({testKey: {"a":1}}) - the first write
    5ms  storage.onChanged       testKey  areaName:sync  keys:[newValue]  oldValue: absent  newValue: object {"a":1}
    5ms  storage.sync.onChanged  testKey  keys:[newValue]  oldValue: absent  newValue: object {"a":1}
    0ms  action                  storage.sync.set({testKey: {"a":1}}) - the same value again, a fresh copy
   23ms  storage.onChanged       testKey  areaName:sync  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":1}
   23ms  storage.sync.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":1}
    0ms  action                  storage.sync.set({testKey: {"a":2}}) - a changed value
   14ms  storage.onChanged       testKey  areaName:sync  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":2}
   15ms  storage.sync.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"a":1}  newValue: object {"a":2}
    0ms  action                  storage.sync.remove(testKey)
   18ms  storage.onChanged       testKey  areaName:sync  keys:[oldValue]  oldValue: object {"a":2}  newValue: absent
   20ms  storage.sync.onChanged  testKey  keys:[oldValue]  oldValue: object {"a":2}  newValue: absent
```

---

## Conclusions for the add-on

- **The first write of an option is a change with `oldValue: undefined`** (§1). On a fresh
  install the storage holds only `version` until the user saves something, so the first switch-on
  of a subscribed option (thumbnails, `cloneSubGroupsWhenMovingTabs`, `showContextMenuOnLinks`, …)
  arrives exactly like that. `Storage.isChangedKey` (`storage-utils.js`) counts an absent old
  value as a change; a demand for the old value to be of the key's type would drop the first
  switch-on until an add-on restart.
- **An unchanged write still fires** (§2): the comparison in `isChangedKey` is what filters it,
  and for arrays and objects it compares by content, not by reference.
- **A removal has no `newValue`** (§1): `isChangedKey` reports no change for it, the module
  keeps its value. The add-on removes only the legacy keys of a migration, which nobody
  subscribes to.
- **The first write reaches every subscriber at once**: a cloud sync saves all option keys
  through `saveOptions`, so on a fresh profile every subscriber sees its key's first write in
  one event. A handler must act on the real state (is the menu there), not on the delta, or it
  re-creates what the defaults already created.
- **A page of the add-on hears the storage** (§4): a module that keeps a mirror of the settings by
  the storage events alone works the same in the background and in every page of the add-on; no
  message of the background is needed to tell a page that a setting changed.
- **A write is not in an event-driven mirror yet when `set` resolves** (§5): the event comes about
  2 ms after the resolve, in the writer's own context too. A module that writes and may read right
  after puts the value into its mirror at the write itself; the event then brings the same value
  again, so the change is judged by the event's own `oldValue` and `newValue`, never by comparing
  the event against the mirror.
- **The events keep the order of the writes, and the last one is the truth** (§6): a mirror that
  follows the events ends equal to what `storage.local.get` reads, in every context, with no queue
  around the writes of single keys; two writers of one key end in last-write-wins, and the events
  report the writes in that order.
- **The rules of `storage.local` hold for `storage.session` and not for `storage.sync`** (§7, §8):
  the add-on listens to the events of `storage.local` only. A module that would listen to
  `storage.sync` tells a first write by the absence of `oldValue`, where `storage.local` gives it
  present as `undefined`, and has to take an event with no key in it.

## Open questions

None. Add new facts and test results to the end of "Verified facts" under the next free number.
