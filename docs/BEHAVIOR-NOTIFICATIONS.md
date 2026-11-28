# Reference: `browser.notifications` as the add-on uses it

Verified live on Firefox 161 (November 2026), Windows, with the throwaway test add-on
(`test-addon/`, round-43), in a clean profile with no other add-ons. Every fact here is one browser
build on one machine; a claim is as strong as the runs cited next to it, and no stronger. The round
was run twice, a day apart: the second run reproduced every line of every log below but its times,
and the logs are those of the first run unless one says otherwise.

The alert of a notification is the system's: the browser only asks for it. So the facts about the
END of an alert (§3–§11) are those of Windows with the alerts of the system (👁️ R43.08: the alerts
are notifications of Windows, with an entry in its notification center), the notifications of the
browser allowed and no "do not disturb" mode on. On Linux one test is measured, R43.11 (§12);
another system, or the alerts of the browser itself, is not measured.

Only facts confirmed by an actual test run belong in "Verified facts" — never assumptions about how
the browser "probably" works. State tables, markers, confirmation rules and how the tests are
written — BEHAVIOR-NOTATION.md. There is no state table for notifications: the event log carries
every action as its own line, and the lines under it are the events, the resolves of the calls and
the `notifications.getAll()` samples that action caused, in the order the page got them.

Every notification of the round is of the type `basic` with a title, a message and an icon, the way
`notification.js` of the add-on makes them; the one without an icon is named so.

**A new fact is appended as the next number at the end of "Verified facts". Numbers are never
renumbered or reused** — code comments reference them by number
(`docs/BEHAVIOR-NOTIFICATIONS.md §1`).

---

## Verified facts

### 1. `notifications.create` resolves with the id it was given, and without one, or with an empty one, with the next number as a string; `getAll()` keeps every option of the schema, one that was not given as `null`; `buttons` are refused at the call (R43.01)

- The two creates without an id resolved with `"0"` and `"1"`: decimal numbers that follow each
  other, counted from the start of the background.
- `getAll()` gives an object of id → options, in the order of the creates. The options carry every
  key in the order of the alphabet, and a key that was not given is `null`; `iconUrl` is the path as
  it was given, not a whole address:

  ```text
  named:   appIconMaskUrl: null, contextMessage: null, eventTime: null, iconUrl: "notification-icon.svg", imageUrl: null, isClickable: null, items: null, message: "STG behavior tests", priority: null, progress: null, title: "R43.01: a name", type: "basic"
  no-icon: appIconMaskUrl: null, contextMessage: null, eventTime: null, iconUrl: null, imageUrl: null, isClickable: null, items: null, message: "STG behavior tests", priority: null, progress: null, title: "R43.01: no icon", type: "basic"
  ```

- A create with `buttons` throws at the call, it does not reject:
  `Type error for parameter options (Property "buttons" is unsupported by Firefox) for notifications.create.`
  Nothing is listed for it.

```text
    0ms  action                 notifications.create(options)  // no id
    0ms  create()               resolved "0"
   18ms  notifications.onShown  "0"
    0ms  action                 notifications.create("", options)  // an empty id
    1ms  create()               resolved "1"
    8ms  notifications.onShown  "1"
    0ms  action                 notifications.create("named", options)
    2ms  create()               resolved "named"
   10ms  notifications.onShown  "named"
    0ms  action                 notifications.create("no-icon", {type, title, message})  // no iconUrl
    5ms  notifications.onShown  "no-icon"
    6ms  create()               resolved "no-icon"
    0ms  action                 notifications.create("with-buttons", {...options, buttons: [{title: "a button"}]})
    0ms  create()               threw: Type error for parameter options (Property "buttons" is unsupported by Firefox) for notifications.create.
  252ms  getAll()               after quiet: 0, 1, named, no-icon
```

### 2. `notifications.onShown(id)` comes after the resolve of `create` when the notification has an icon, and before it when it has none (R43.01; the scene of R43.02–R43.04 and R43.08–R43.11)

With an icon the resolve came first and `onShown` 5–18 ms after it, in every create of the two
runs whose alert was shown, twenty-eight of them; without an icon `onShown` came first, at 5 ms
with the resolve at 6 ms, and in the second run both at 7 ms in that order (one create a run, the
log of §1). The browser reads the icon before it asks the system
for the alert: until `onShown` the alert is not on the screen, and a call made right at the resolve
of the create finds it so (§4, §7).

### 3. `notifications.clear` of a shown notification: `notifications.onClosed(id, true)` comes before the resolve of `clear()`, which resolves `true`; `getAll()` right at the resolve does not list it; a second clear resolves `false` and tells nothing (R43.02)

The second argument of `onClosed` is `true` here and in every other fact of this document, whoever
ended the alert.

```text
    0ms  action                  notifications.create("cleared", options)
    1ms  create()                resolved "cleared"
    7ms  notifications.onShown   "cleared"
  504ms  getAll()                after quiet: cleared
    0ms  action                  notifications.clear("cleared")
    7ms  notifications.onClosed  "cleared", true
    7ms  clear()                 resolved true
    7ms  getAll()                at the resolve: nothing
  260ms  getAll()                after quiet: nothing
 2263ms  getAll()                2000 ms later: nothing
    0ms  action                  notifications.clear("cleared")  // again
    1ms  clear()                 resolved false
```

### 4. `notifications.clear` right at the resolve of `create`, before the alert is shown: `clear()` resolves `true`, `notifications.onClosed(id, true)` comes after that resolve, `notifications.onShown` never comes and no alert comes up (R43.05, 👁️)

The order of the resolve and of `onClosed` is the reverse of §3. 👁️: no banner, nothing in the
notification center.

```text
    0ms  action                  await notifications.create("early", options); await notifications.clear("early")  // nothing else awaited in between
    1ms  create()                resolved "early"
    3ms  clear()                 resolved true
    3ms  notifications.onClosed  "early", true
    4ms  getAll()                at the resolve: nothing
  257ms  getAll()                after quiet: nothing
 2259ms  getAll()                2000 ms later: nothing
34797ms  getAll()              after the answer: nothing
```

### 5. `clear(id)` awaited and `create(id)` with the same id right at its resolve: one `notifications.onClosed`, of the first alert; the second alert is shown, stays listed and is the only one on the screen — whether the first alert was shown (R43.03) or not yet (R43.06) (👁️)

The first alert shown, the shape of `notification.js` (R43.03). 👁️: the banner of the first went
away right before the banner of the second came up; only "the second" is in the notification
center; still listed 116 s later.

```text
    0ms  action                  notifications.create("again", options)
    1ms  create()                resolved "again"
    8ms  notifications.onShown   "again"
  503ms  getAll()                after quiet: again
    0ms  action                  await notifications.clear("again"); await notifications.create("again", options)  // nothing else awaited in between
    9ms  notifications.onClosed  "again", true
   10ms  clear()                 resolved true
   11ms  create()                resolved "again"
   12ms  getAll()                at the resolve: again
   18ms  notifications.onShown   "again"
  220ms  getAll()                after quiet: again
 2222ms  getAll()                2000 ms later: again
116557ms  getAll()              after the answer: again
```

The first alert not shown yet — create, clear, create back to back (R43.06). The first alert ends
as in §4, its `onClosed` after the resolve of `clear()` and before the resolve of the second
create; one `onShown`, of the second. 👁️: only "the second" is in the notification center, the
first never came up; in the second run no banner was seen for the second either, it was found in
the notification center.

```text
    0ms  action                  await notifications.create("twice", options); await notifications.clear("twice"); await notifications.create("twice", options)  // nothing else awaited in between
    1ms  create()                resolved "twice"
    3ms  clear()                 resolved true
    3ms  notifications.onClosed  "twice", true
    3ms  create()                resolved "twice"
    4ms  getAll()                at the resolve: twice
   10ms  notifications.onShown   "twice"
  210ms  getAll()                after quiet: twice
 2213ms  getAll()                2000 ms later: twice
28098ms  getAll()              after the answer: twice
```

### 6. `create(id)` over a notification that is shown, no clear before it: `notifications.onClosed(id, true)` of the first alert comes before the resolve of the create; the second alert is shown, stays listed and is the only one on the screen (R43.04, 👁️)

👁️: both came up as banners, the first in the scene and the second after the call; only "the
second" is in the notification center.

```text
    0ms  action                  notifications.create("replaced", options)
    2ms  create()                resolved "replaced"
   10ms  notifications.onShown   "replaced"
  504ms  getAll()                after quiet: replaced
    0ms  action                  notifications.create("replaced", options)  // over the shown one
    8ms  notifications.onClosed  "replaced", true
    8ms  create()                resolved "replaced"
    9ms  getAll()                at the resolve: replaced
   15ms  notifications.onShown   "replaced"
  218ms  getAll()                after quiet: replaced
 2220ms  getAll()                2000 ms later: replaced
23215ms  getAll()              after the answer: replaced
```

### 7. `create(id)` over a notification whose alert is not shown yet — two creates back to back: both resolve and `getAll()` right at the second resolve lists the id; then `notifications.onClosed(id, true)` comes and the id leaves the list, though `notifications.onShown(id)` of the second alert follows and that alert is on the screen (R43.07, 👁️)

👁️: only "the second" came up as a banner and is in the notification center. The browser does not
list it: `getAll()` gives nothing for the id from 214 ms on, so `clear(id)` cannot take that alert
down. The end of the FIRST alert, which was never shown, took the SECOND notification off the list.
What the browser still tells of that alert — §11.

```text
    0ms  action                  await notifications.create("doubled", options); await notifications.create("doubled", options)  // nothing else awaited in between
    1ms  create()                resolved "doubled"
    3ms  create()                resolved "doubled"
    5ms  getAll()                at the resolve: doubled
    7ms  notifications.onClosed  "doubled", true
   13ms  notifications.onShown   "doubled"
  214ms  getAll()                after quiet: nothing
 2217ms  getAll()                2000 ms later: nothing
27645ms  getAll()              after the answer: nothing
```

### 8. A click on the body of the alert, on its banner (R43.08) or on its entry in the notification center (R43.09): `notifications.onClicked(id)` and then `notifications.onClosed(id, true)`, in the same ms; the notification leaves the list and the alert leaves the screen and the notification center (👁️)

The clear at the end resolves `false`: the browser does not list the notification any more.

```text
    0ms  action                 notifications.create("clicked-banner", options)
    0ms  create()               resolved "clicked-banner"
    6ms  notifications.onShown  "clicked-banner"
  501ms  getAll()               after quiet: clicked-banner
    0ms  action                 the user clicks the body of the banner of "clicked-banner"
 1442ms  notifications.onClicked  "clicked-banner"
 1442ms  notifications.onClosed   "clicked-banner", true
83414ms  getAll()              after the answer: nothing
85416ms  getAll()              2000 ms later: nothing
    0ms  action                notifications.clear("clicked-banner")  // true: the browser still listed it
    2ms  clear()               resolved false
```

```text
    0ms  action                 notifications.create("clicked-center", options)
    1ms  create()               resolved "clicked-center"
   10ms  notifications.onShown  "clicked-center"
  502ms  getAll()               after quiet: clicked-center
    0ms  action                 the banner of "clicked-center" goes away by itself, then the user clicks the body of its entry in the notification center
29472ms  notifications.onClicked  "clicked-center"
29472ms  notifications.onClosed   "clicked-center", true
43912ms  getAll()                 after the answer: nothing
45914ms  getAll()                 2000 ms later: nothing
    0ms  action                   notifications.clear("clicked-center")  // true: the browser still listed it
    1ms  clear()                  resolved false
```

### 9. The close button of the banner (R43.10) and the banner going away by itself (R43.11) tell the browser nothing: no event comes, the alert sits in the notification center and the notification stays listed (👁️)

A `clear` after that ends the alert the usual way (§3): `onClosed`, then the resolve with `true`.

```text
    0ms  action                  notifications.create("closed-banner", options)
    0ms  create()                resolved "closed-banner"
    6ms  notifications.onShown   "closed-banner"
  503ms  getAll()                after quiet: closed-banner
    0ms  action                  the user closes the banner of "closed-banner" with its close button
22166ms  getAll()                after the answer: closed-banner
24167ms  getAll()                2000 ms later: closed-banner
    0ms  action                  notifications.clear("closed-banner")  // true: the browser still listed it
    3ms  notifications.onClosed  "closed-banner", true
    3ms  clear()                 resolved true
```

```text
    0ms  action                 notifications.create("left", options)
    1ms  create()               resolved "left"
   11ms  notifications.onShown  "left"
  504ms  getAll()               after quiet: left
    0ms  action                 the alert "left" is left alone until its banner is gone
27199ms  getAll()              after the answer: left
```

### 10. The user removes the entry of the alert from the notification center: `notifications.onClosed(id, true)`, and the notification leaves the list (R43.11)

```text
    0ms  action                the user removes the alert "left" from the notification center
27493ms  notifications.onClosed  "left", true
39111ms  getAll()                after the answer: nothing
41111ms  getAll()                2000 ms later: nothing
    0ms  action                  notifications.clear("left")  // true: the browser still listed it
    1ms  clear()                 resolved false
```

### 11. The alert the browser does not list any more (§7) still tells its end: the user removes its entry from the notification center, and `notifications.onClosed(id, true)` comes; the list stays as it was, without the id (R43.07, the second run)

The scene is the one of §7, in the same test.

```text
    0ms  action                the user removes the alert the browser does not list from the notification center
19327ms  notifications.onClosed  "doubled", true
27715ms  getAll()                after the answer: nothing
```

### 12. On Linux the alert left alone and then removed from the notification center tells what it tells on Windows: `notifications.onShown` after the resolve of `create` (§2), nothing while its banner goes away by itself (§9), `notifications.onClosed(id, true)` at the removal, and the notification leaves the list (§10) (R43.11 on Linux, 👁️)

Firefox 160.0.1 on Linux Mint, one run of R43.11 alone; the expectations of the test, those of §9 and §10, held. 👁️:
the banner gone, the alert was in the notification center of the system, and the user removed it there. No other
test of the round ran on Linux.

```text
    0ms  action                 notifications.create("left", options)
    1ms  create()               resolved "left"
   10ms  notifications.onShown  "left"
  627ms  getAll()               after quiet: left
    0ms  action                 the alert "left" is left alone until its banner is gone
43978ms  getAll()              after the answer: left
    0ms  action                the user removes the alert "left" from the notification center
15385ms  notifications.onClosed  "left", true
18058ms  getAll()                after the answer: nothing
20060ms  getAll()                2000 ms later: nothing
    0ms  action                  notifications.clear("left")  // true: the browser still listed it
    1ms  clear()                 resolved false
```

## Conclusions for the add-on

1. **`clear(id)` before `create(id)`, the shape of `notification.js`, is safe** (§5): the new
   notification stays listed and is the only alert, whether the old alert was on the screen or
   still on its way to it.
2. **Two creates of one id with no clear between them can leave an alert nobody can take down**
   (§7): the end of the first alert takes the second notification off the browser's list, and the
   second alert stays on the screen until the user removes it; the add-on then gets an `onClosed`
   for an id it does not hold (§11). `notification.js` clears before it
   creates, so one call is safe; two calls with one id that interleave — clear, clear, create,
   create — make exactly this pair of creates.
3. **A click ends the notification by itself** (§8): after `notifications.onClicked` there is
   nothing to clear, a later `clear` resolves `false`.
4. **A notification the user did not click is still there after its banner is gone** (§9): it sits
   in the notification center and in the browser's list until the add-on clears it or the user
   removes it (§10). The alarm of `notification.js` that clears a notification after its time is
   what takes it out of the notification center.
5. **`notifications.onClosed` does not tell who ended the alert**: its second argument is `true`
   for a clear by the add-on (§3), for a click (§8) and for a removal by the user (§10) alike.
