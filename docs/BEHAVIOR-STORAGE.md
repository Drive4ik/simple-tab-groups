# Reference: `browser.storage` — the events (`storage.onChanged`) and the reads (`get`)

Verified live on Firefox 156 (September 2026), §4–§6 on Firefox 160.0b5, §7–§8 on Firefox 161 (November 2026),
§9–§10 on Firefox 162 (December 2026) and §11–§14 on Firefox 163 (December 2026), with the
throwaway test add-on (`test-addon/`), in a clean profile with no other add-ons. Every fact here is one browser build on one machine; a claim
is as strong as the runs cited next to it, and no stronger.

Only facts confirmed by an actual test run belong in "Verified facts" — never assumptions about how
the browser "probably" works. State tables, markers, confirmation rules and how the tests are
written — BEHAVIOR-NOTATION.md. There is no state table for storage: the event log carries every
action as its own line, and the lines under it are the events that action caused; nothing under
an action means no event. A line `page …` is the event as a page of the add-on got it, stamped with
the clock of the page (§4); a line `storage.local.set … resolved` is the moment the promise of the
write resolved in the background. An event whose changes object holds no key at all is printed as
`no keys` (§8). A line `answer …` is what a read answered, by the two keys of its test: a key the
answer has is printed with its type and value, a key the answer does not have as `absent` (§9).
In §11–§14 the subject is the order of the keys: a line `written …` is a value as the test hands it
to the storage and a line `answer …` is what a read gave, every object by the path to it with the
names of its keys in the order the object gives them; for a whole area the line names the keys of
the test alone, in the order of the answer.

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

### 9. `get` answers with what the area holds: a string and a list give only the keys that are there, an object puts its default in place of a key that is not, no argument, `null` and `undefined` give the whole area, an empty list and an empty object give no key — the same in `storage.local`, `storage.session` and `storage.sync` (R49.01–R49.03)

The scene of each test is one key the area holds, `testKey: "stored"`, and one it does not,
`testKeyAbsent`; it is asserted by the event of the write (§1, §7, §8), not by a read. Every form of
the argument gave the same answer in the three areas:

- **A string.** The key that is there comes with its value. A key that is not there is absent from
  the answer: the answer is an object without it, not the key with `undefined`.
- **A list of strings.** Only the keys that are there; a list of a key that is not there answers
  with no key.
- **An object of defaults.** The key that is there comes with its value, whatever its default; the
  key that is not there comes with the default of the object.
- **No argument, `null`, `undefined`.** The whole area, and the three answers have the same keys.
- **An empty list and an empty object.** An answer with no key at all.

R49.01, `storage.local` (R49.02 `storage.session` and R49.03 `storage.sync` differ in one line, the
default of `undefined`, §10):

```text
    0ms  action                   storage.local.remove([testKey, testKeyAbsent]), then storage.local.set({testKey: "stored"}) - the scene
   18ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: string "stored"
    0ms  action                   storage.local.get("testKey")
    1ms  answer                   testKey: string "stored"; testKeyAbsent: absent
    0ms  action                   storage.local.get("testKeyAbsent")
    1ms  answer                   testKey: absent; testKeyAbsent: absent
    0ms  action                   storage.local.get(["testKey","testKeyAbsent"])
    2ms  answer                   testKey: string "stored"; testKeyAbsent: absent
    0ms  action                   storage.local.get(["testKeyAbsent"])
    1ms  answer                   testKey: absent; testKeyAbsent: absent
    0ms  action                   storage.local.get({"testKey":"by default","testKeyAbsent":"by default"})
    2ms  answer                   testKey: string "stored"; testKeyAbsent: string "by default"
    0ms  action                   storage.local.get({testKey: undefined, testKeyAbsent: undefined})
    3ms  answer                   testKey: string "stored"; testKeyAbsent: absent
    0ms  action                   storage.local.get()
    3ms  answer                   testKey: string "stored"; testKeyAbsent: absent
    0ms  action                   storage.local.get(null)
    1ms  answer                   testKey: string "stored"; testKeyAbsent: absent
    0ms  action                   storage.local.get(undefined)
    2ms  answer                   testKey: string "stored"; testKeyAbsent: absent
    0ms  action                   storage.local.get([])
    1ms  answer                   testKey: absent; testKeyAbsent: absent
    0ms  action                   storage.local.get({})
    2ms  answer                   testKey: absent; testKeyAbsent: absent
```

### 10. An object whose default is `undefined`: for a key that is not there every area answers its own way — `storage.local` leaves the key out, `storage.session` gives it with the value `undefined`, `storage.sync` gives it with `null` (R49.01–R49.03)

The same call, `get({testKey: undefined, testKeyAbsent: undefined})`, in the three areas. The key
that is there comes with its value in each of them. The key that is not there:

```text
storage.local    answer  testKey: string "stored"; testKeyAbsent: absent
storage.session  answer  testKey: string "stored"; testKeyAbsent: undefined undefined
storage.sync     answer  testKey: string "stored"; testKeyAbsent: object null
```

So `storage.local` answers an object of `undefined` defaults the way it answers a list of the names
(§9), `storage.session` gives an own property whose value is `undefined`, and `storage.sync` turns
the default into `null`, a value nobody wrote.

### 11. A stored value comes back with the keys of every object in the order it was written with: in `newValue` of the event of the write and in the answer of `get`, in `storage.local`, `storage.session` and `storage.sync`, and in `storage.local` after a browser restart (R50.01, R50.03, R50.05, R50.07)

The value of one key is written and read back, case after case, each write over the previous
value. In every case the event of the write carries `newValue` with the keys in the order the value
had at the write, and `get` answers with the same order; from the second write on the event carries
`oldValue` too, with the keys in the order of the write before it:

- **A flat object** comes back in the order of the write, which was neither the order of the names
  nor its reverse.
- **The same keys written over it in the reverse order** come back reversed: the order is that of
  the last write, nothing is kept of the write before it.
- **A key added to the object that was read back** is the last one.
- **A key deleted and assigned again** is the last one: the storage keeps the order the object has
  at the write, and that is the order of the assignments.
- **Names that are whole numbers** come first, ascending, before the names that are words. The
  object gives them so before the write already: that is the order of the language, not of the
  storage.
- **A list of objects that hold a list of objects**, the groups of STG with their tabs in small:
  every object of every level comes back in its own order of the write.
- **An object of 40 keys** comes back in the order of the write.

The three areas gave the same lines; `storage.sync` differs only in what §8 tells, the first write
without `oldValue` and an event with no key for the removal of the scene.

R50.01, `storage.local`, without the case of 40 keys, whose lines are as long as its 40 names:

```text
    0ms  action                   storage.local.remove(testKey) - the scene: the key is not there
    0ms  action                   storage.local.set({testKey: …}) - a flat object
    0ms  written                  testKey: title, id, uploadToCloud, iconColor, tabs
   16ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: object {"title":0,"id":1,"uploadToCloud":2,"iconColor":3,"tabs":4}
    0ms  action                   storage.local.get("testKey")
    2ms  answer                   testKey: title, id, uploadToCloud, iconColor, tabs
    0ms  action                   storage.local.set({testKey: …}) - the same keys written over it in the reverse order
    0ms  written                  testKey: tabs, iconColor, uploadToCloud, id, title
    4ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"title":0,"id":1,"uploadToCloud":2,"iconColor":3,"tabs":4}  newValue: object {"tabs":0,"iconColor":1,"uploadToCloud":2,"id":3,"title":4}
    0ms  action                   storage.local.get("testKey")
    1ms  answer                   testKey: tabs, iconColor, uploadToCloud, id, title
    0ms  action                   storage.local.set({testKey: …}) - a key added to the object that was read back
    0ms  written                  testKey: tabs, iconColor, uploadToCloud, id, title, addedLater
    3ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"tabs":0,"iconColor":1,"uploadToCloud":2,"id":3,"title":4}  newValue: object {"tabs":0,"iconColor":1,"uploadToCloud":2,"id":3,"title":4,"addedLater":0}
    0ms  action                   storage.local.get("testKey")
    3ms  answer                   testKey: tabs, iconColor, uploadToCloud, id, title, addedLater
    0ms  action                   storage.local.set({testKey: …}) - a key of the object that was read back deleted and assigned again
    0ms  written                  testKey: tabs, iconColor, uploadToCloud, title, addedLater, id
    6ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"tabs":0,"iconColor":1,"uploadToCloud":2,"id":3,"title":4,"addedLater":0}  newValue: object {"tabs":0,"iconColor":1,"uploadToCloud":2,"title":4,"addedLater":0,"id":3}
    0ms  action                   storage.local.get("testKey")
    2ms  answer                   testKey: tabs, iconColor, uploadToCloud, title, addedLater, id
    0ms  action                   storage.local.set({testKey: …}) - names that are whole numbers, among words
    0ms  written                  testKey: 1, 2, b, a
    6ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"tabs":0,"iconColor":1,"uploadToCloud":2,"title":4,"addedLater":0,"id":3}  newValue: object {"1":3,"2":1,"b":0,"a":2}
    0ms  action                   storage.local.get("testKey")
    2ms  answer                   testKey: 1, 2, b, a
    0ms  action                   storage.local.set({testKey: …}) - a list of objects that hold a list of objects
    0ms  written                  testKey[0]: title, id, tabs, isArchive; testKey[0].tabs[0]: url, title, cookieStoreId; testKey[0].tabs[1]: title, url; testKey[1]: id, tabs, title
    2ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: object {"1":3,"2":1,"b":0,"a":2}  newValue: object [{"title":"first","id":1,"tabs":[{"url":"url1","title":"tab1","cookieStoreId":"container1"},{"title":"tab2","url":"url2"}],"isArchive":false},{"id":2,"tabs":[],"title":"second"}]
    0ms  action                   storage.local.get("testKey")
    1ms  answer                   testKey[0]: title, id, tabs, isArchive; testKey[0].tabs[0]: url, title, cookieStoreId; testKey[0].tabs[1]: title, url; testKey[1]: id, tabs, title
```

**After a browser restart** `storage.local` gives the value with the same keys in the same order.
R50.07 writes the list of objects, reads it, stops for the restart of the browser and reads it
again; the harness is a temporary add-on, loaded again after the restart:

```text
    0ms  action                   storage.local.remove([testKey, testOrderM, testOrderZ, testOrderA]) - the scene: the keys are not there
    0ms  action                   storage.local.set({testKey: …}), then a key a write: testOrderM, testOrderZ, testOrderA
    0ms  written                  testKey[0]: title, id, tabs, isArchive; testKey[0].tabs[0]: url, title, cookieStoreId; testKey[0].tabs[1]: title, url; testKey[1]: id, tabs, title
   13ms  storage.local.onChanged  testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: object [{"title":"first","id":1,"tabs":[{"url":"url1","title":"tab1","cookieStoreId":"container1"},{"title":"tab2","url":"url2"}],"isArchive":false},{"id":2,"tabs":[],"title":"second"}]
   16ms  storage.local.onChanged  testOrderM  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
   17ms  storage.local.onChanged  testOrderZ  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
   18ms  storage.local.onChanged  testOrderA  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    0ms  action                   storage.local.get("testKey") - before the restart
    1ms  answer                   testKey[0]: title, id, tabs, isArchive; testKey[0].tabs[0]: url, title, cookieStoreId; testKey[0].tabs[1]: title, url; testKey[1]: id, tabs, title
    0ms  action                   storage.local.get() - before the restart
    2ms  answer                   the keys of the test: testOrderA, testOrderM, testOrderZ
    0ms  action                storage.local.get("testKey") - after the restart
   17ms  answer                testKey[0]: title, id, tabs, isArchive; testKey[0].tabs[0]: url, title, cookieStoreId; testKey[0].tabs[1]: title, url; testKey[1]: id, tabs, title
    0ms  action                storage.local.get() - after the restart
    4ms  answer                the keys of the test: testOrderA, testOrderM, testOrderZ
```

### 12. The keys of a whole area in the answer of `get()` come each area's own way: `storage.local` gives them by their names, `storage.session` in the order they were first written in, `storage.sync` in the order of their last write (R50.02, R50.04, R50.06, R50.07)

Three keys are written one after another, a key a write, in the order `testOrderM`, `testOrderZ`,
`testOrderA`, and the whole area is read. Then the three are written by one write in another order,
`testOrderZ`, `testOrderM`, `testOrderA`, and the area is read again. The area may hold keys of
other tests, so the answer is judged by the three keys of the test.

- **`storage.local`** answers `testOrderA`, `testOrderM`, `testOrderZ` both times: by the names of
  the keys, whatever the order of the writes. After a browser restart the answer is the same
  (R50.07, the log under §11). The names tried differ in one capital letter, so the round does not
  tell which order of names it is, the one of the code units or the one of a locale.
- **`storage.session`** answers `testOrderM`, `testOrderZ`, `testOrderA` both times: the order the
  keys were first written in, and the later write of the three in another order left it as it was.
- **`storage.sync`** answers `testOrderM`, `testOrderZ`, `testOrderA` after the three writes and
  `testOrderZ`, `testOrderM`, `testOrderA` after the one write: the order of the last write of the
  keys. Whether a write of one key alone moves that key was not tried.

```text
storage.local    get() after three writes, a key a write   the keys of the test: testOrderA, testOrderM, testOrderZ
storage.local    get() after one write of the three keys   the keys of the test: testOrderA, testOrderM, testOrderZ
storage.session  get() after three writes, a key a write   the keys of the test: testOrderM, testOrderZ, testOrderA
storage.session  get() after one write of the three keys   the keys of the test: testOrderM, testOrderZ, testOrderA
storage.sync     get() after three writes, a key a write   the keys of the test: testOrderM, testOrderZ, testOrderA
storage.sync     get() after one write of the three keys   the keys of the test: testOrderZ, testOrderM, testOrderA
```

R50.02, `storage.local` (R50.04 `storage.session` and R50.06 `storage.sync` differ in the two
answers of `get()` above and in what §8 tells of the events of `storage.sync`):

```text
    0ms  action                   storage.local.remove([testOrderM, testOrderZ, testOrderA]) - the scene: the keys are not there
    0ms  action                   storage.local.set, a key a write: testOrderM, testOrderZ, testOrderA
    5ms  storage.local.onChanged  testOrderM  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    7ms  storage.local.onChanged  testOrderZ  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    8ms  storage.local.onChanged  testOrderA  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: number 1
    0ms  action                   storage.local.get()
    5ms  answer                   the keys of the test: testOrderA, testOrderM, testOrderZ
    0ms  action                   storage.local.get([testOrderZ, testOrderA, testOrderM])
    0ms  answer                   the keys: testOrderZ, testOrderA, testOrderM
    0ms  action                   storage.local.get({testOrderA: 0, testOrderZ: 0, testOrderM: 0})
    5ms  answer                   the keys: testOrderA, testOrderZ, testOrderM
    0ms  action                   storage.local.set({testOrderZ: 2, testOrderM: 2, testOrderA: 2}) - one write of the three keys
    6ms  storage.local.onChanged  testOrderZ  keys:[oldValue, newValue]  oldValue: number 1  newValue: number 2; testOrderM  keys:[oldValue, newValue]  oldValue: number 1  newValue: number 2; testOrderA  keys:[oldValue, newValue]  oldValue: number 1  newValue: number 2
    0ms  action                   storage.local.get()
    3ms  answer                   the keys of the test: testOrderA, testOrderM, testOrderZ
    0ms  action                   storage.local.remove([testOrderM, testOrderA, testOrderZ]) - one removal of the three keys
    5ms  storage.local.onChanged  testOrderM  keys:[oldValue]  oldValue: number 2  newValue: absent; testOrderA  keys:[oldValue]  oldValue: number 2  newValue: absent; testOrderZ  keys:[oldValue]  oldValue: number 2  newValue: absent
```

### 13. An answer of `get` to a list of names and to an object of defaults has its keys in the order of the question, in the three areas (R50.02, R50.04, R50.06)

The three keys of §12 are asked for by a list in the order `testOrderZ`, `testOrderA`, `testOrderM`
and by an object of defaults in the order `testOrderA`, `testOrderZ`, `testOrderM`: neither is the
order of the writes or of the names. Every area answered each question in the order of the
question (the log of R50.02 under §12). So the order of an answer by names says nothing of the
storage: only the answer for a whole area does (§12).

### 14. One write of several keys is one event, and its changes object has the keys in the order of the written object; one removal of a list of keys is one event with the keys in the order of the list — in the three areas (R50.02, R50.04, R50.06)

`set({testOrderZ, testOrderM, testOrderA})` delivers one event, and `Object.keys` of its changes
object gives `testOrderZ`, `testOrderM`, `testOrderA`: the order of the object that was written,
not the order the keys were first written in and not the order of their names.
`remove([testOrderM, testOrderA, testOrderZ])` delivers one event with the keys in the order of
the list. In the log a line of one event names its keys in that order, separated by `;` (the log
of R50.02 under §12).

---

## Conclusions for the add-on

- **The first write of a key is a change with `oldValue: undefined`** (§1). A new install writes
  every key of the data of the add-on in one write, and a migration writes the keys it adds, so the
  first write of a setting arrives exactly like that. `storage.js` tells it as `added.<key>`, a
  change for every subscriber — the key had no value before it — and the settings module
  (`settings.js`) tells it as a change of the setting without an old value; a demand for an old
  value in the event would drop the first write of every key until an add-on restart.
- **An unchanged write still fires** (§2): `storage.js` is what filters it. A scalar written again
  as it was is told to nobody; an array and an object are compared, by content and not by
  reference, for a subscriber that asked for real changes only, as the settings module does
  (`DESIGN-SETTINGS.md` §2).
- **A removal has no `newValue`** (§1): `storage.js` tells it as `removed.<key>`, which the
  settings module does not listen to, so it keeps its value. The add-on removes the legacy keys
  of a migration, which nobody subscribes to, and every key when it clears its data, after it has
  stopped hearing the storage.
- **One write can be the first write of many keys**: the write of a new install is, and so is the
  write of a migration that adds keys. The settings module tells of each of them, and the handlers
  of several keys run for that one write. A handler must act on the real state (is the menu there),
  not on the delta, or it re-creates what is there already.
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
- **A read by name gives only what the area holds** (§9): `storage.js` passes the keys to the
  browser as they are, and a key the storage has not is absent from the answer; no default is put
  in its place. A default is a tool of the caller for a key that is not data of the add-on, and
  `storage.js` refuses one for a key of the data (`DESIGN-DATA.md` §1).
- **A default of `undefined` is no way to ask for a key** (§10): `storage.local` leaves such a key
  out, but `storage.session` gives it as `undefined` and `storage.sync` as `null`, a value nobody
  wrote. A key is asked for by its name.
- **A value keeps the order of its keys, a whole area does not keep the order of its writes** (§11,
  §12): a group, its tabs and the default group come back from the storage with their keys in the
  order they were written with, after a restart of the browser too — the storage adds no order of
  its own and loses none. The top level is another matter: a read of the whole of `storage.local`
  gives the keys by their names, so the object such a read returns says nothing of the order the
  keys of the data were written in.
- **The rules of `storage.local` hold for `storage.session` and not for `storage.sync`** (§7, §8):
  the add-on listens to the events of `storage.local` only. A module that would listen to
  `storage.sync` tells a first write by the absence of `oldValue`, where `storage.local` gives it
  present as `undefined`, and has to take an event with no key in it.

## Open questions

None. Add new facts and test results to the end of "Verified facts" under the next free number.
