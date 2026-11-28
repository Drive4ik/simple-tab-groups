# Tasks

The order of the groups is the order of the dependencies. After group 6 the test of `settings.js` can be
written in another session: the engine, `runtime`, `i18n`, `storage` and the messages are enough for it.

Common to groups 3–14:

- A model is written only after the `§` it stands on has been read whole. Above the model is the label of
  the source (decision 7 of `design.md`).
- A branch without a fact is not guessed: `call.notModeled(…)`, a line in the table of the README.
- Every group adds its tests to [browser-stub.test.js](/browser-stub/browser-stub.test.js) and its lines to
  [browser-stub/README.md](/browser-stub/README.md).
- Probes are written in `sandbox/browser-stub/`.
- The reports of the harness are saved by the developer into the root as `behavior-test*.txt` and deleted
  after the change. These files must not be referred to anywhere: neither in the docs, nor in the code, nor
  in the artifacts. A log from a report is moved into a doc by the script
  `sandbox/browser-stub/splice-log.mjs`, after that the report is not needed.
- What is already measured and what of it the stub takes is decision 22 of `design.md`; the notes for the
  implementer are decision 23.

## 1. Tests of the measurements in `test-addon`

- [x] 1.1 [test-addon/manifest.json](/test-addon/manifest.json): the permissions `notifications`, `alarms`,
  `unlimitedStorage`; the optional `nativeMessaging`; the keys `browser_action` (without a popup: the
  developer will use the button for running the tests), `sidebar_action` (`open_at_install: false`),
  `options_ui`, `commands` with one command (decision 19 of `design.md`). The pages of the sidebar and of
  the options are one new page of the harness that reports its `location.href` to the background.
  [BEHAVIOR-NOTATION.md](/docs/BEHAVIOR-NOTATION.md) §6: the list of the permissions and keys of the
  harness. [test-addon/README.md](/test-addon/README.md): the line about R31.01 ("neither a popup nor a
  sidebar") and the table of files. Check:
  `node -e "JSON.parse(require('fs').readFileSync('test-addon/manifest.json'))"` passes; the names of the
  permissions and of the manifest keys are checked against MDN through context7.
- [x] 1.2 A new round [round-42.js](/test-addon/tests/round-42.js) and a file of the walk over `browser.*`
  without `import` and `export`: the background, a page and a content script take it (it is added to
  `content_scripts` before `sender.js`). The tests R42.01–R42.04 by decision 19. The round is not in
  `ROUNDS` ([constants.js:43](/test-addon/constants.js#L43)) and is run by its name, like `round-28`: it
  needs a background that has had no optional permission ([permissions.js](/test-addon/permissions.js)). A
  line in the table of rounds of [test-addon/README.md](/test-addon/README.md). The uuid does not get into
  the report (`t.mask`). The tests only print: there are no expectations yet. Check: `node --check` of every
  new file; the rules of `BEHAVIOR-NOTATION.md` §6 are gone through point by point.
- [x] 1.3 [round-25.js](/test-addon/tests/round-25.js): R25.09 (`storage.session`) and R25.10
  (`storage.sync`) are the log of R25.01 for another area: a removal of an absent key, the first write, the
  same value, a change, a removal; listeners of `storage.onChanged` and of `onChanged` of the area itself.
  [storage.js](/test-addon/storage.js): formatters of the two new events. The line of the round in the
  README of the harness. Check: `node --check`; R25.01–R25.08 have the same actions, the same lines of the
  log and the same expectations: `sequence` got the area as a parameter and not a copy.
- [x] 1.4 [round-41.js](/test-addon/tests/round-41.js): R41.04 — a key of `storage.session` is written
  before `browser.runtime.reload()`, the new background reads it with its first line; the write goes through
  the probe [reload.js](/test-addon/reload.js). The line of the round in the README of the harness. Check:
  `node --check`; R41.01–R41.03 have the same actions, the same lines of the log and the same expectations.

The user's check, in a clean profile:

- load the harness: the line `STG behavior test harness ready`, the button of the harness has appeared on
  the toolbar;
- first, right after the load of the harness: `T.start('round-42')` — a report; in R42.03 and R42.04 the
  round asks to open the sidebar and to grant permissions. A repeated run of the round — only after a Reload
  of the harness;
- `T.start('round-25:R25.09:R25.10')` — a report;
- `T.start('round-41:R41.04')`, after the reload `T.continue()` — a report;
- `T.start('round-31')` — the former result: the new manifest keys did not affect the old round.

## 2. The facts into the docs

- [x] 2.1 A new [docs/BEHAVIOR-API.md](/docs/BEHAVIOR-API.md) by the reports of `round-42`, facts only: §1 —
  the names of the background; §2 — a name that reads as `undefined`; §3 — a page of the add-on; §4 — a
  content script; §5 — `runtime.getManifest()` and the addresses of the pages; §6 — a grant of an optional
  permission; §7 — its removal. The list of the names itself is not copied into the doc: it lies as data in
  [surface-names.js](/test-addon/surface-names.js). The conclusions for the author of a test go into
  [browser-stub/README.md](/browser-stub/README.md) with links to the `§` (task 3.5). The document is named
  in the header of [test-addon/README.md](/test-addon/README.md). Check: every statement carries a marker
  `R42.xx`; there is no uuid in the text.
- [x] 2.2 [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md): new facts under the next numbers by the reports
  R25.09 and R25.10. [BEHAVIOR-LIFECYCLE.md](/docs/BEHAVIOR-LIFECYCLE.md): a new fact by R41.04. Check: the
  former numbers and texts are not touched.
- [x] 2.5 [BEHAVIOR-CREATE-TABS.md](/docs/BEHAVIOR-CREATE-TABS.md) §56 and the expectation of R31.01
  ([round-31.js](/test-addon/tests/round-31.js)): the sender of a message has the key `windowId` on Firefox
  161, in the run of October 2026 it did not. The stub builds the sender by §56 (task 6.1). Check:
  `T.start('round-31')` — `OK`.
- [x] 2.3 Expectations in the tests: `t.expect` in R42.01–R42.04, R25.09, R25.10, R41.04 by the written
  facts (`BEHAVIOR-NOTATION.md` §6). The comparison with the written names goes only by the names a context
  can use: the set of the names that read as `undefined` differs from run to run (`BEHAVIOR-API.md` §2).
  Check: `node --check`; every fact of 2.1 and 2.2 has an expectation.
- [x] 2.4 `design.md` of this change: what is measured is brought into decision 22, the questions about the
  names, about the events of `storage.session` and `storage.sync` and about the reload are removed;
  decisions 16 and 19 and the scenarios of the spec `test-browser` are brought to them in the same pass. If
  R42.03 showed that the fields of the manifest come not as a whole address — an entry in
  [BUGS.md](/BUGS.md) by its rules: the comparison in [constants.js:78](/addon/src/js/constants.js#L78) and
  the neighbouring lines, what the user sees, the `§` of the fact. The code of the add-on is not edited.
  Check: `design.md` has no question that the reports have already answered; the entry in `BUGS.md` exists
  if and only if the fact differs from the code.

The user's check, only `OK` in the reports, not a single `MISMATCH`:

- after a Reload of the harness, first: `T.start('round-42')`;
- `T.start('round-25')` — the whole round: the expectations of R25.01–R25.10 now check `areaName` too;
- `T.start('round-40')` and `T.start('round-41:R41.01:R41.02')` — a control that the new manifest and the
  edit of the reload probe did not affect the old tests.

R41.04 and `round-31` have already passed clean on the expectations that stand now.

## 3. The engine: rules, the loader, contexts

- [x] 3.1 A new [browser-stub.js](/browser-stub/browser-stub.js): the header description, `METHOD_RULES`,
  `EVENT_RULES`, a check of the rules and schemes at the load, `SURFACE` — a copy of the data of
  [surface-names.js](/test-addon/surface-names.js) by decision 22, `NotModeledError`, the assembly of
  `browser` for the kind of a context, the manifest and the granted permissions (decisions 1, 6, 8). Check:
  `node --check`; in `sandbox/browser-stub/` a scheme with an unknown key and a scheme with a name that is
  not of `SURFACE` fail the load of the file.
- [x] 3.2 The loader: `module.registerHooks`, a root per add-on, the mark of the context in the fragment,
  the import of the names of the context at the beginning of a module, a refusal on a module with a taken
  name (decision 2). Check: the tests of the scenarios "Two contexts get instances of their own", "The same
  module twice in one context", "Another query is another instance"; a cycle of imports and a module with a
  taken name — the probe `sandbox/browser-stub/check-load.mjs`.
- [x] 3.3 The global objects of a context: `self`, `window`, `location`, `localStorage`, `sessionStorage`,
  `BroadcastChannel`, `fetch` for the addresses of the add-on, `navigator`, `PromiseRejectionEvent`,
  `reportError` (decision 3). Check: the tests of the scenarios "A module that needs the page at its load",
  "A page hears a broadcast of the background", "Session storage of a page is its own"; a separate test:
  `prefixed-storage.js` over `localStorage` — a write through `create`, a read from another context,
  `clear`.
- [x] 3.4 `launch(t, options)`, the profile, `profile.addon`, `background()`, `open(path)`,
  `context.import`, `context.close`, `t.after`, `context.uncaught` (decisions 4, 13, 15). The methods
  `runtime.getManifest`, `getURL`, `id`, `getBrowserInfo`, `getPlatformInfo` and `i18n.getMessage`:
  `constants.js` does not load without them. Check: the tests of the scenarios "An unknown option of
  launch", "An import into a closed context", "An error nobody handled".
- [x] 3.5 [browser-stub/README.md](/browser-stub/README.md): about `browser-stub.js` — the minimum version
  of Node, an example of a test, `launch` and its keys, contexts, what is not covered; the conclusions from
  the measured facts for the author of a test with links to the `§` (decision 22 of `design.md`: which names
  a context has, that an unavailable name reads as `undefined`, the form of the manifest, a grant and a
  removal of a permission). In [addon/test/README.md](/addon/test/README.md) the point "A test of a module
  of STG brings a stub of its own" changes to "takes `browser-stub.js`". [CLAUDE.md](/CLAUDE.md),
  "Repository layout": `addon/test` in the description of `addon/`. Check: the example of the README lies as
  a test in `browser-stub.test.js` and passes.

The user's check: `npm run test` — `listeners.test.js` passes as before, `browser-stub.test.js` passes; the
process ends by itself, without a wait.

## 4. The engine: the clock, calls, events

- [x] 4.1 A probe in `sandbox/browser-stub/`: holding the clock for the time of a dynamic `import()` in the
  code of the add-on (Open Questions 1 of `design.md`). The result and the chosen way — into decision 5 of
  `design.md`. Check: the probe shows the same order "a timer against the end of the load of a module" in
  ten runs in a row.
- [x] 4.2 The clock and the list of events: entries, the order, `latency`, `setTimeout`, `setInterval`,
  `Date` of a context, the holding, `profile.settled()`, `profile.wait(duration)`, `profile.time`, the limit
  of steps (decision 5). `browser.alarms` whole, by the Firefox sources (`ext-alarms.js`, `alarms.json`): an
  alarm is the second half of the calendar, without it the scenarios "The add-on is quiet" and "A day
  passes" cannot be written. Check: the tests of all the scenarios of the requirement "Time goes by itself".
- [x] 4.3 A call of a method: `sync`, `run(call, …args)` with `call.before`, `call.after`, `call.refuse`,
  `call.notModeled`; the form of a refusal and an error of the schema (decisions 7, 9). `profile.calls`,
  `profile.fail`, `profile.handle`, `profile.latency` (decision 14). Check: the tests of the requirements "A
  method without a model refuses", "The test makes the browser refuse", "The calls of the add-on are
  recorded".
- [x] 4.4 Events: the event object, listeners by contexts, the order, a copy of the arguments, `sharedArgs`,
  `filter`, a listener that throws and the event `error`, `addListener` of an event without a scheme
  (decision 10). Check: tests on a test event that the test itself sends through `profile.handle`: the order
  of the listeners, a copy of its own, one that throws does not stop the others, the removal of the
  listeners at `close`.
- [x] 4.5 README: the clock (`settled`, `wait`, "wait through the profile only"), `calls`, `fail`, `handle`,
  `latency`, the section "how to add a method or an event" with one entry of a scheme as an example. Check:
  the example of an entry of a scheme in the README equals the real entry in the file.

The user's check: `npm run test` passes; the test "A day passes" in the report takes milliseconds.

## 5. `runtime`, `i18n`, `storage`, `permissions`

- [x] 5.1 `i18n`: the real `_locales`, the chain of languages, the substitutions `$1` and `$name$`,
  `getUILanguage` (decision 17). The strings `__MSG_…__` of the manifest in `runtime.getManifest()` are
  replaced with the translation, with the label "the published version":
  [browser.js:19](/addon/src/js/browser.js#L19) reads `browser_action.default_title` from there (a finding
  of `proposal.md`). Check: the test reads a key with a substitution from
  [en/messages.json](/addon/src/_locales/en/messages.json) and a key that a regional locale does not have;
  `Lang` of [lang.js](/addon/src/js/lang.js), loaded into a context, gives the translation;
  `getManifest().browser_action.default_title` is the translation of `extensionName`.
- [x] 5.2 `storage.local`, `storage.sync`, `storage.session`: `get`, `set`, `remove`, `clear`,
  `storage.onChanged` and `onChanged` of the areas by `BEHAVIOR-STORAGE.md` §1–§6 and the new facts of group 2.
  Check: the tests of all the scenarios of the requirements "An answer and its events come in the recorded
  order" and "Every context of a profile sees one state"; the logs of R25.01 and R25.08 are repeated by a
  test line for line.
- [x] 5.3 `permissions`: `contains`, `getAll`, `request` with the answer of the user, `remove`, `onAdded`,
  `onRemoved`; `profile.user.grantPermission`, `revokePermission`, `click`, `answerPermissionRequest`; the
  names in `browser` by `BEHAVIOR-API.md` §6, §7. The scheme key `userGesture` together with its engine:
  `permissions.request` is the first method that needs a gesture of the user. `getAll` is "not modeled": the
  content of `origins` is not measured. Check: the tests of the scenarios of the requirement "The names in
  browser follow the manifest and the context", except "A content script" (task 8.2: a content script needs
  a tab); `permissions.request` outside a gesture of the user is refused with the text of the Firefox
  sources.
- [x] 5.4 `runtime.onInstalled` by `installed` and `temporary` (`BEHAVIOR-LIFECYCLE.md` §1),
  `runtime.reload`, `getBackgroundPage`, `lastError`; `openOptionsPage` is "not modeled": where the browser
  puts the tab of the page is not measured (decision 27). Check: a test per row of the table of §1 that can
  be set through `launch`; the real `listeners.js?extension.onStart&extension.onWake` in the background
  gives `onStart` on an empty `storage.session` and `onWake` on a seeded one.
- [x] 5.5 README: the rows of the coverage table for the four namespaces, with the source and the list "not
  modeled". Check: every name of `SURFACE` of these namespaces is in the table.

The user's check: `npm run test` passes.

## 6. Messages, ports, other add-ons

- [x] 6.1 `runtime.sendMessage`, `runtime.onMessage`: the delivery to the other contexts, the sender by
  `BEHAVIOR-CREATE-TABS.md` §56, the answer of several listeners by `BEHAVIOR-LISTENERS.md` §3, §4, §10, a
  refusal without a receiver (decisions 10, 11). Check: the tests of the scenarios "Two answers to one
  message", "A message does not come back to its sender", "A message nobody listens to"; the table of the
  cases of R39.02 is repeated by a test.
- [x] 6.2 Ports: `runtime.connect`, `runtime.onConnect`, `port.onMessage`, `port.onDisconnect`,
  `port.postMessage`, `port.disconnect` by §63. Check: the test of the scenario "A page closed with an open
  port"; the cases R38.01–R38.04 are repeated by tests.
- [x] 6.3 Other add-ons: the seed `extensions`, `profile.extension(id)` with `sendMessage` and
  `onMessage(handler)` (another add-on is a fixture of the test without contexts),
  `runtime.onMessageExternal`, `runtime.sendMessage(id, …)`, `management.getAll`, `get`, `getSelf`, the
  events `management.*`, the gestures `installExtension`, `enableExtension`, `disableExtension`,
  `removeExtension` by `BEHAVIOR-CREATE-TABS.md` §36, §43, §44, §49, §55, §57 (decisions 4, 12). Check: the
  tests of the scenarios of the requirement "The user and other add-ons act in the same browser".
- [x] 6.4 An end-to-end test on the real modules: the background and a page load `/js/storage.js` and
  `/js/logger.js`; a write of the page comes to the background as an event; an error of `Logger` of the page
  is seen in `Errors.get()` of the background; the port of the logger of the page reaches
  `runtime.onConnect` of the background. Check: the test passes, `context.uncaught` of both contexts is
  empty.
- [x] 6.5 README: the rows of the coverage table; the section "another add-on and the user". Check: as in
  5.5.
- [x] 6.6 `profile.notModeled`: every `NotModeledError` thrown into the code of the add-on is recorded in
  the profile, and the end of the test fails the test with what the test did not take from the list (a
  finding of `proposal.md`). Check: the test of the scenario "A call without a model the add-on swallowed";
  the former tests that expect `NotModeledError` take it from the list.
- [x] 6.7 `runtime.onInstalled` by the Firefox sources (`ext-runtime.js`, `XPIDatabase.sys.mjs`) where
  `BEHAVIOR-LIFECYCLE.md` §1 has no row: a reload of an installed add-on is a disable and an enable, no
  event; the first load of a temporary add-on is `{reason: 'install', temporary: true}` (findings of
  `proposal.md`). Check: a test of a reload of an installed add-on; the rows of the test of
  `runtime.onInstalled` for `temporary`.

The user's check: `npm run test` passes. From here the test of `settings.js` can be started.

## 7. Namespaces with a simple state

What in this group rests on the tab strip is taken out into task 8.7 (decision 24 of `design.md`).

- [x] 7.1 `notifications` with the gestures `clickNotification` and `closeNotification`, `commands` with the
  gesture `pressCommand`, `browserAction` and `sidebarAction`: common values and by window. The event scheme
  key `userGesture` together with its engine: `commands.onCommand` is the first event whose listeners run as
  handlers of user input. Check: the test of the scenario "A click on a notification"; a test of the values
  of the button, common and by window.
- [x] 7.2 `menus` by `BEHAVIOR-MENUS.md` §1–§5, the gesture `clickMenu(id, info, contexts)`. Check: each of
  the five `§` is repeated by a test; the gesture throws on an item that a menu with such contexts will not
  show.
- [x] 7.3 `contextualIdentities`; the methods of `cookies` are "not modeled" until a test asks for them.
  Check: a test of the events of containers; a call of `cookies.getAll` throws `NotModeledError`.
- [x] 7.4 `downloads` by `BEHAVIOR-DOWNLOADS.md` §1–§7: the outcome of a download is set by the test, the
  content by a `blob:` address is read from the `Blob`. `bookmarks`: the tree, the root folders, the events,
  `BEHAVIOR-CREATE-TABS.md` §42. `browserSettings`: `get`, `set`, `clear`, `onChange`. The host:
  `runtime.sendNativeMessage`, `connectNative`, `profile.host(name, handler)`. `fetch` of foreign addresses:
  `profile.network(url, handler)`. Check: the logs of R33.01, R33.05 and R33.08 are repeated by tests; a
  test reads the content of a "downloaded" file; `fetch` of an address without a handler is rejected with
  `NotModeledError`; the real `notification.js`, `menus.js`, `downloads.js`, `containers.js`,
  `browser-settings.js`, `host.js`, `browser.js` and `bookmarks.js` in the background work on the models of
  the group, `context.uncaught` and `profile.notModeled` are empty.
- [x] 7.5 README: the rows of the coverage table; the sections about the host, the network and the
  downloads. Check: as in 5.5.
- [x] 7.6 A new round [round-43.js](/test-addon/tests/round-43.js) and its class
  [notifications.js](/test-addon/notifications.js): what the browser reports about the end of a notification
  (decision 25 of `design.md`). The notifications of the round carry an icon, as in
  [notification.js](/addon/src/js/notification.js): the browser reads the icon before the showing, and
  during this wait a notification can be cleared or replaced. R43.01 — the id, `notifications.onShown` with
  an icon and without, what `getAll()` keeps, `create` with `buttons`; R43.02 — `clear` of a shown
  notification; R43.03–R43.07, MANUAL by sight — two notifications under one id: `clear(id)` and at once
  `create(id)`, `create(id)` over a shown one, `create(id)` and at once `clear(id)`, three calls in a row,
  two `create` in a row; R43.08–R43.11, MANUAL — a click on the banner and on the entry in the notification
  center, the close button, a notification without actions. The round is in `ROUNDS`
  ([constants.js](/test-addon/constants.js)); the lines of the round and of the files in
  [test-addon/README.md](/test-addon/README.md). The tests only print: there are no expectations yet. Check:
  `node --check` of both files; the rules of `BEHAVIOR-NOTATION.md` §6 are gone through point by point; the
  round is read by an agent, its remarks are brought in.
- [x] 7.7 The facts of `round-43`: a new [docs/BEHAVIOR-NOTIFICATIONS.md](/docs/BEHAVIOR-NOTIFICATIONS.md)
  §1–§11, named in the header of [test-addon/README.md](/test-addon/README.md); expectations `t.expect` in
  R43.01–R43.11, they compare the order of the lines of the log (`sequence` in
  [notifications.js](/test-addon/notifications.js)); the model of `notifications` with
  `notifications.onShown`, the gestures `clickNotification` and `closeNotification`, their tests, the lines
  of the README and the header of [browser-stub.js](/browser-stub/browser-stub.js) are brought to the facts
  in the same pass; decisions 12 and 26 of `design.md`. Check: every fact has an expectation; the logs of
  R43.01–R43.07 are repeated by tests of the stub line for line; the stub, the README and `design.md` have
  no words "the sources do not say it" where the fact is measured; `npm run test` passes.
- [x] 7.8 The findings of the review of group 7 by the Firefox sources of the branch `beta` (decision 26 of
  `design.md`):
  - the container icon `robot` is removed: it appeared in 162;
  - the file names of a download go through a port of `SanitizeFileName`
    ([sanitizeFileName](/browser-stub/browser-stub.js#L3416)): characters, spaces, extensions, the device
    names of Windows; the forms of `BEHAVIOR-DOWNLOADS.md` §3 give the measured outcome;
  - `fetch`: the body of an answer is a stream of its own, the clock stands while the page reads it in any
    way ([toPageResponse](/browser-stub/browser-stub.js#L729)); no answer comes to a closed page;
  - an answer of the host longer than 1 MiB is refused with the text of the browser, the port is broken;
  - a bookmark title is cut to 4096 characters; a search by the stored name of a root folder is "not
    modeled";
  - `setIcon` takes a path inside the add-on and a `data:` address, the rest is "not modeled";
  - `menus`: the values the schema rejects are "not modeled"; the gesture `clickMenu` checks that `info`
    fits the contexts, gives `viewType: 'tab'` for the menu of a page and the keys in the order of the
    browser, names the groups of radio items at all the levels of the menu; an item under a disabled parent
    is "not modeled";
  - `downloads`: `cancel` after the bytes came and a file that another download is writing are "not
    modeled".

  Check: a test per edit in [browser-stub.test.js](/browser-stub/browser-stub.test.js); the README separates
  the branches that throw and the branches that answer in a simplified way; `npm run test` passes.

The user's check: `npm run test` passes; `T.start('round-43')` — only `OK` in the report. R43.03–R43.07 wait
for a look at the screen, R43.07 at its end asks to remove the entry from the notification center,
R43.08–R43.11 wait for actions with the notification.

## 8. Windows and tabs: creating, reading, closing

- [x] 8.1 A check of the sequence of `tabs.onUpdated` on a load of a page against `BEHAVIOR-CREATE-TABS.md`
  §12, §23, §26–§28 (Open Questions 2 of `design.md`). If there is no recorded sequence — a test in
  `test-addon`, the developer runs it, the fact goes into `BEHAVIOR-CREATE-TABS.md` with an expectation in
  the test, and only then 8.3 is written. Check: the `§` of the sequence is written into decision 20 of
  `design.md`.
- [x] 8.2 The state of the strip: windows, indexes, the active tab, pinned ones, hidden ones take indexes
  (§3); the seed `windows` and `profile.tab(name)`; `windows.get`, `getAll`, `getCurrent`, `getLastFocused`,
  `create`, `update`, `remove`, the events of windows; `tabs.query`, `get`, `getCurrent`.
  `addon.contentScript(tabId)`: the context of a content script in a tab, the names by `BEHAVIOR-API.md` §4.
  The refusals by `BEHAVIOR-ERRORS.md` §1, §2. Check: the tests of the scenarios "An id no tab has", "An
  argument the schema refuses" and "A content script"; a test of the filters of `tabs.query` that the add-on
  uses.
- [x] 8.3 `tabs.create`: the place by `newTabPosition` (§1–§5, §9, §14, §15), an explicit index (§2, §11,
  §13), the default window (§6), `about:blank` and the load (§12, 8.1), what is accepted and what is refused
  (§16, §17, §20), reader mode (§30, §31), pages of other add-ons (§34, §37, §46). `tabs.update`: the
  address, the active tab, the pin, the sound, `loadReplace` (§53). Check: the test of the scenario "A
  created tab is born blank"; the tables R5.09–R5.17 and R10.04 are repeated by tests.
- [x] 8.4 `tabs.remove` by `BEHAVIOR-REMOVE-TABS.md` §1–§3; the gesture `profile.user.closeTab` by §4;
  `tabs.onActivated`; `tab.lastAccessed` on the clock of the profile (§58). Check: the test of the scenario
  "The last visible tab removed"; the tables R13.01 and R13.04 are repeated by tests.
- [x] 8.5 `sessions.setTabValue`, `getTabValue`, `removeTabValue` and the same three for a window. Check: a
  test of a write, a read and a removal; a value of a closed tab refuses like `tabs.get` (§1 of the errors),
  or `NotModeledError` if there is no fact.
- [x] 8.6 README: the rows of the coverage table; the section "windows and tabs in a test". Check: as in
  5.5.
- [x] 8.7 What group 7 left to the tab strip (decision 24 of `design.md`), by the Firefox sources
  (`ExtensionActions.sys.mjs`, `ext-browserAction.js`, `ext-sidebarAction.js`, `ext-commands.js`,
  `ext-menus.js`, `ext-cookies.js`):
  - the values of `browserAction` and `sidebarAction` by tab: a tab without a value of its own shows the
    value of its window; the values of a tab of the button are dropped by a navigation of the tab to another
    page; `enable(tabId)`, `disable(tabId)`; a check of the id of a window and of a tab, `windowId: -2`;
  - the gesture `profile.user.clickButton()`: the active tab of the window in focus; the button is disabled
    — nothing; a popup is set — the popup opens; otherwise
    `browserAction.onClicked(tab, {modifiers, button})`, the listeners run as handlers of input
    (`userGesture`);
  - the argument `tab` of `commands.onCommand` and `menus.onClicked`; the commands and menu items
    `_execute_browser_action` and `_execute_sidebar_action`;
  - `cookies.getAllCookieStores`: the stores are collected from the tabs (`BEHAVIOR-CREATE-TABS.md` §60);
  - `sidebarAction.open`, `close`, `toggle`, `isOpen` and `browserAction.openPopup`: the window in focus,
    the key `userGesture`.

  Check: a test of the values of the button by tab and of their drop; a test of the gesture `clickButton`
  with a popup and without; `tab` comes to the listeners of the three events; the lines of the README "not
  modeled" of group 7 about the tab strip are removed.
- [x] 8.8 The findings of the review of group 7 outside its area (decision 25 of `design.md`):
  - the refusal of a method with `userGesture` outside a handler of input comes at once, without a trip to
    the browser: the page makes the check (the Firefox sources, `callAsyncFunction` in
    `ExtensionChild.sys.mjs`). Now [callMethod](/browser-stub/browser-stub.js#L1392) sends the refusal as an
    entry of the clock through `latency`;
  - a call without a required argument: one form in all the models, `call.notModeled(…)` with the text
    "arguments the schema refuses" (decision 9: the text of an error of the schema is not measured for every
    method). Now a part of the models falls with a `TypeError` from its code: `downloads.download()`,
    `downloads.search()`, `downloads.erase()`, `bookmarks.create()`, `bookmarks.update(id)`,
    `bookmarks.move(id)`, `contextualIdentities.update(id)`, `alarms.create()`, `permissions.contains()`;
  - `profile.snapshot()` of decision 14: a copy of the state of the profile for a comparison in a test —
    windows and tabs, storages, containers, bookmarks, downloads, the values of the button;
  - an event of a call (`call.before`, `call.after`) sent before a reload of the add-on must not reach the
    contexts of the next start: in the browser it goes to the listeners of the old one. Now
    [dispatch](/browser-stub/browser-stub.js#L1624) takes the contexts at the moment of the delivery; with a
    trip of 1 ms it cannot be reached, with a longer `profile.latency` it can.

  Check: the refusal of `permissions.request` outside a gesture comes before a timer of 0 ms set before the
  call; every named call without an argument throws `NotModeledError`; two `profile.snapshot()` without
  actions between them are equal by `assert.deepEqual`, after `storage.local.set` they are not; an event of
  a call with a `profile.latency` of 50 ms followed by `runtime.reload()` is not got by a listener of the
  new background.
- [x] 8.9 A new round [round-44.js](/test-addon/tests/round-44.js): what group 8 left without a fact
  (decision 27 of `design.md`, the findings of group 8 in `proposal.md`). R44.01–R44.06 — a tab created
  pinned or muted: the place without an index under every `newTabPosition`, one by one and in a batch, an
  explicit index, a temporary tab of the add-on ([createTempActiveTab](/addon/src/js/tabs.js#L1199)), the
  events and the place of the answer among them. R44.07–R44.13 and MANUAL R44.21, R44.22 — which tab gets
  the focus when the active tab with an opener tab is closed: the link is set through `tabs.create` and
  through `tabs.update`, the opener tab is hidden or closed by the same call, a gesture of the user; in the
  scene the opener tab, the tab active before the closed one and the neighbour on the right are three
  different tabs. R44.14 — a second tab without an index of one opener tab. R44.15–R44.20 — the events of
  windows against the answer of a call: `tabs.remove` of the last visible tab, `windows.remove`,
  `windows.update` with `focused`, `windows.create`; which window gets the focus. The round is in `ROUNDS`
  ([constants.js](/test-addon/constants.js)); the line of the round in
  [test-addon/README.md](/test-addon/README.md). The tests only print: there are no expectations yet. Check:
  `node --check` of the file; the rules of `BEHAVIOR-NOTATION.md` §6 are gone through point by point; the
  round is read by an agent, its remarks are brought in.
- [x] 8.10 The facts of `round-44`: `BEHAVIOR-CREATE-TABS.md` §64–§68, `BEHAVIOR-REMOVE-TABS.md` §5, §6 and
  `BEHAVIOR-OPENER.md` §18, §19; expectations `t.expect` and `t.expectRow` in R44.01–R44.22; the models of
  [browser-stub.js](/browser-stub/browser-stub.js) are brought to the facts in the same pass: `tabs.create`
  with `pinned` and `muted`, the tab that gets the focus after the active one with an opener tab is closed
  (`tabs.remove` and `profile.user.closeTab`), a second tab of an opener tab, the order of the events of a
  window against the answer, the window that gets the focus; their tests, the README lists "not modeled" and
  "answers simpler than the browser", decision 27 of `design.md`. Check: every fact has an expectation; the
  logs of the round are repeated by tests of the stub; the branches of `NotModeledError` that a fact closed
  are removed; `npm run test` passes.

The user's check: `npm run test` passes; `T.start('round-44')` in the harness and a report.

## 9. Tabs: moving, hiding, discarding, the opener tab

- [x] 9.1 `tabs.move` without native groups: one and an array, a block and an index (`BEHAVIOR-MOVE-TABS.md`
  §5, `BEHAVIOR-TABGROUPS.md` §20, §21), hidden ones (§1, §3), between windows, the events `onMoved`,
  `onDetached`, `onAttached` before the answer (§2), the session values of a discarded tab (§7),
  `lastAccessed` (§8). Check: the tables R15.01–R15.04 and the logs of the round `round-12` are repeated by
  tests.
- [x] 9.2 `tabs.hide`, `tabs.show`: the active tab (`BEHAVIOR-TABGROUPS.md` §9), one already hidden (§24),
  the event before the answer (`BEHAVIOR-CREATE-TABS.md` §62). `tabs.discard`. Check: the test of the
  scenario "A hide of the active tab"; R26.09 and R37.01 are repeated by tests.
- [x] 9.3 `openerTabId` by `BEHAVIOR-OPENER.md` §1–§19, without the section about TST. `tabs.update` with
  `openerTabId` does not set the focus link `owner` (§18, R44.11, R44.22); the models of `tabs.move`,
  `tabs.hide`, `tabs.show` and `tabs.discard` raise the counter `changes` of the window (decision 27 of
  `design.md`), except a hide of the opener tab after the link: R44.12 measured it. Check: a test per `§`;
  `tabs.onUpdated` with a filter `properties` does not get a change of the link (§10); R44.11 and R44.12 are
  repeated by tests.
- [x] 9.4 The gestures of the user over tabs that have a fact (`BEHAVIOR-TABGROUPS.md` §13), a window out of
  a moved tab (§17). A gesture without a fact is not added to `profile.user`. Check: a test per added
  gesture, its `§` in the name of the test.
- [x] 9.5 README: the rows of the coverage table. Check: as in 5.5.
- [x] 9.6 `runtime.getURL` by `getURL` of `ExtensionChild.sys.mjs` of Firefox: the path goes after the root
  of the add-on as it is, `./` at the beginning too, one slash at the beginning is dropped, an address with
  the root of the add-on comes back as it is; the branch "not modeled" is removed (a finding of
  `proposal.md`). Check: the test reads `getURL('/js/storage.js')`, `getURL('./js/storage.js')` and a whole
  address; a call without an argument throws `NotModeledError`.
- [x] 9.7 Another add-on is disabled or removed while loaded tabs stand on its pages: each is closed the way
  `tabs.remove` closes it, in the order in which the pages were opened and before the event of `management`;
  discarded ones stay (`BEHAVIOR-CREATE-TABS.md` §48, §49; the order by the Firefox sources, decision 28 of
  `design.md`, a finding of `proposal.md`). A loaded tab at an address that is not a `.html` page, and
  several tabs with the active one among them, are "not modeled". Check: the test repeats the scene of
  R28.10 — `tabs.onRemoved` of a loaded and a hidden tab before `management.onDisabled`, both discarded ones
  stayed.
- [x] 9.8 The spec `test-browser`: the requirement "What lies outside the browser answers by the test" about
  `profile.network`, `profile.host` and `profile.downloadedFiles` (a finding of `proposal.md`). Check: each
  of the four scenarios has a test with its name.
- [x] 9.9 The copies of the Firefox sources of the branch `beta` (161) in `sandbox/browser-stub/firefox/`:
  downloaded are `Bookmarks.sys.mjs`, `PlacesUtils.sys.mjs`, `ExtensionSettingsStore.sys.mjs`,
  `Schemas.sys.mjs`, `DownloadPaths.sys.mjs`, `Extension.sys.mjs`, `XPIProvider.sys.mjs`,
  `Tabbrowser.sys.mjs`; three empty copies are deleted (a finding of `proposal.md`). Check: the folder has
  no file of zero length.
- [x] 9.10 A new round [round-45.js](/test-addon/tests/round-45.js): what group 9 left without a fact
  (decision 28 of `design.md`, the findings of group 9 in `proposal.md`). R45.01–R45.05 — `tabs.move` takes
  the active tab of a window to another window; R45.06–R45.08 — `windows.create({tabId})`; R45.09, R45.10 —
  `openerTabId: -1` after the opener tab left; R45.11–R45.14, MANUAL — a drag of a tab by the user. The
  class `StripTest` and `threeWindows` move from `round-44.js` into a new [strip.js](/test-addon/strip.js),
  round 44 takes them from there. The round is in `ROUNDS` ([constants.js](/test-addon/constants.js)); the
  lines of the round and of the file in [test-addon/README.md](/test-addon/README.md). The tests only print:
  there are no expectations yet. Check: `node --check` of the files; the rules of `BEHAVIOR-NOTATION.md` §6
  are gone through point by point; the round is read by an agent, its remarks are brought in.
- [x] 9.11 The facts of `round-45` and of the new logs of rounds 8 and 9: new `§` in
  `BEHAVIOR-MOVE-TABS.md`, `BEHAVIOR-OPENER.md` and `BEHAVIOR-TABGROUPS.md`, edits of §13–§18 where the new
  events change what is said; expectations `t.expect` and `t.expectRow` in R45.01–R45.14; the models of
  [browser-stub.js](/browser-stub/browser-stub.js) are brought to the facts in the same pass: the active tab
  leaves for another window, `windows.create({tabId})`, the gestures `profile.user`, `openerTabId: -1` after
  the opener tab left; their tests, the lists of the README, decision 28 of `design.md`; task 9.4 is closed.
  Check: every fact has an expectation; the logs of the round are repeated by tests of the stub; the
  branches of `NotModeledError` that a fact closed are removed; `npm run test` passes.
- [x] 9.12 The comment in [listeners.js:46](/addon/src/js/listeners.js#L46): `runtime.getURL` does not parse
  the path and drops one slash at its beginning (a finding of `proposal.md`). Check: `node --check` of the
  file; `npm run test` passes.
- [x] 9.13 Rounds 8 and 9: `windows.onFocusChanged` in `WATCH_ALL` of both, `tabs.onActivated` in round 8,
  the formatters of these events (a finding of `proposal.md`). Check: `node --check` of both files.
- [x] 9.14 The paths of the add-on that move tabs between windows ([tabs.js](/addon/src/js/tabs.js),
  `Tabs.move` and those who call it): whether a move can take the last visible tab of a window that has
  hidden tabs (`BEHAVIOR-MOVE-TABS.md` §9, R45.05; a finding of `proposal.md`). The code of the add-on is
  not edited. Check: a path is found — an entry in [BUGS.md](/BUGS.md) by its rules; there is no path — the
  decision of the finding names what closes it.
- [x] 9.15 `sequence()`, the lines of the log since the last action, moves into `Test`
  ([test.js](/test-addon/test.js)); its copies leave [strip.js](/test-addon/strip.js) and
  [notifications.js](/test-addon/notifications.js). Expectations for the order of events in R8.01–R8.03,
  R8.09 and R9.01–R9.05 by the logs of `BEHAVIOR-TABGROUPS.md` §13, §16, §17, §18, the lines of
  `windows.onFocusChanged` from the walks of the user to the console are not in the comparison (a finding of
  `proposal.md`). Check: `node --check` of the files; rounds 43, 44 and 45 have the same actions and the
  same expectations; the round is read by an agent. Then the developer runs
  `T.start('round-08', 'round-09')` and one test each of rounds 43, 44 and 45.

The user's check: `npm run test` passes; `T.start('round-45')`, then `T.start('round-08', 'round-09')` in
the harness and three reports.

## 10. Native groups

- [x] 10.1 `tabs.group`, `tabs.ungroup`, `tabGroups.get`, `query`, `update`, `move`, the events
  `tabGroups.*` by `BEHAVIOR-TABGROUPS.md` §3, §5, §9, §12, §22, §23, §26. What the facts do not have is
  taken from the Firefox sources (`ext-tabGroups.js`, `ext-tabs.js`, `tabgroup.mjs`; decision 29 of
  `design.md`): `tabGroups.move` in its window, the order of the tabs in `tabs.ungroup`, the refusals.
  Check: the tables R26.01–R26.08 and R26.13 are repeated by tests.
- [x] 10.2 The membership on a move and a create: §1, §2, §7, §10, §11, §20, §21, §25; a pin of a member
  (§19); hidden members (§4); groups between windows (§16, §17). The models of 8.3 and 9.1 get these rules
  by an addition, their former tests do not change. Check: the tests of the scenarios "A tab moved onto the
  slot of a group member" and "A tab moved onto the slot of a tab outside the group"; the tables R2.01–R2.08
  are repeated by tests.
- [x] 10.3 The gestures of the user over groups where the events are recorded: a tab is dragged into a group
  and out of it (§13), a group is dragged by its header (§14), collapsed, expanded, renamed, recolored
  (§15), sent to a new window (§16, §17). Check: as in 9.4.
- [x] 10.4 README: the rows of the coverage table; the rules of native groups in the section "Windows and
  tabs", the gestures in the section "The user", the branches "not modeled". Check: as in 5.5.
- [x] 10.5 The copies of the Firefox sources of the branch `beta` (161) in `sandbox/browser-stub/firefox/`:
  downloaded are `ext-tabGroups.js`, `tabGroups.json`, `tabgroup.mjs`, `tab.mjs`, `tabs.mjs`,
  `tabgroup-menu.mjs`, `nsDOMMutationObserver.cpp`. Check: the folder has no file of zero length.
- [x] 10.6 A new round [round-46.js](/test-addon/tests/round-46.js) with the class `GroupsTest`: what group
  10 left without a fact (decision 29 of `design.md`, the findings of group 10 in `proposal.md`).
  R46.01–R46.08 — the calls of a group against the answer: `tabs.group`, `tabs.ungroup` with a list not in
  the order of the strip and with the first tab of a group, three groups without tabs from one call,
  `tabGroups.update` of several properties, `tabGroups.move` in the window, to an index that is refused and
  to another window. R46.09 — `tabs.group` with `groupId` when the window of the group is not in focus.
  R46.10–R46.13 — `tabs.create` with an opener tab in a group, a tab is born in a collapsed group.
  R46.14–R46.18 — the last tabs of a group leave the window and are closed. R46.19, R46.20 — a window is
  closed with a group, two orders of the subscription. R46.21–R46.25 — `tabs.group` of a pinned tab, of tabs
  of another group, of a tab of another window; a mixed move with the active tab; `tabs.update` with a pin
  and a sound or an activation. R46.26–R46.28, MANUAL — the user closed the last tab of a group; closed a
  tab of a group while the test takes a second one out of the group; "Move Group to New Window" for a group
  with the active tab. The round is in `ROUNDS` ([constants.js](/test-addon/constants.js)); the lines of the
  round and of the file in [test-addon/README.md](/test-addon/README.md). The tests only print: there are no
  expectations yet. Check: `node --check` of the file; the rules of `BEHAVIOR-NOTATION.md` §6 are gone
  through point by point; the round is read by an agent, its remarks are brought in.
- [x] 10.7 The facts of `round-46` and of the new logs of R8.02, R8.04, R8.05, R8.06, R9.02: new `§` in
  `BEHAVIOR-TABGROUPS.md`, an edit of §3 about `tabs.ungroup` and of §13, §14, §17 where the logs change
  what is said; expectations `t.expect` and `t.expectRow` in R46.01–R46.28 and in the five tests of rounds 8
  and 9; the models of [browser-stub.js](/browser-stub/browser-stub.js) are brought to the facts in the same
  pass; the gestures `profile.user` for the header menu items "Ungroup" and "Delete group"; their tests, the
  lists of the README, decision 29 of `design.md`. If R46.09 or R46.10 show that the browser behaves not as
  the code of the add-on expects ([group](/addon/src/js/tabs.js#L1862) without a window,
  [create](/addon/src/js/tabs.js#L575) with `openerTabId`) — an entry in [BUGS.md](/BUGS.md) by its rules;
  the code of the add-on is not edited. Check: every fact has an expectation; the logs of the round are
  repeated by tests of the stub; the branches of `NotModeledError` that a fact closed are removed;
  `npm run test` passes.
- [x] 10.8 The decisions by the findings of group 10 without a round: the seed key `group` of a tab, the key
  `groups` of a window and `profile.tabGroup(name)` (decision 13 of `design.md`); `tabs.update` that pins a
  tab and by the same call activates it or changes its sound is "not modeled". Check: a test of a seed with
  groups and with scenes that `launch` rejects; both calls of `tabs.update` throw `NotModeledError`;
  `npm run test` passes.

- [x] 10.9 A mini round [round-47.js](/test-addon/tests/round-47.js): why a line `windows.onFocusChanged`
  with the id of the window in focus stands next to `tabs.onActivated`, although the focus of windows did
  not change (a finding of group 10 in `proposal.md`). Two causes: a window reports the focus on every
  change of the active tab, or a listener that was just added gets the window in focus on the first focus
  event (`onFocusChanged` in `ext-windows.js`). R47.01 — the window of the scene is in focus, R47.02 —
  another window is in focus; the calls are the same: `tabs.update({active: true})` twice, `tabs.move`
  without a change of the active tab, `tabs.remove` of the active tab, and one more
  `tabs.update({active: true})` after a new subscription of the test. The round is in `ROUNDS`
  ([constants.js](/test-addon/constants.js)), a line in [test-addon/README.md](/test-addon/README.md). The
  tests only print. Check: `node --check` of the file; the round is read by an agent, its remarks are
  brought in.
- [x] 10.10 The report of `round-47`: the fact in `BEHAVIOR-*.md` with expectations in R47.01 and R47.02.
  The cause "every change of the active tab": a decision of the developer about the model and about tests
  for `tabs.create` and for a close of a tab by the user. The cause "the first event after the
  subscription": an edit of `BEHAVIOR-MOVE-TABS.md` §9 and of the introduction to §27 of
  `BEHAVIOR-TABGROUPS.md` with their expectations; [moveTabs](/browser-stub/browser-stub.js#L5580) does not
  report `windows.onFocusChanged` of a window that stayed in focus, its tests are edited. If there is no
  line: the line about the simplification is removed from [browser-stub/README.md](/browser-stub/README.md)
  and from decision 29 of `design.md`. Check: the fact has an expectation; `npm run test` passes.

The user's check: `npm run test` passes. After a Reload of the harness `T.start('round-46')`,
`T.start('round-08:R8.02:R8.04:R8.05:R8.06')` and `T.start('round-09:R9.02')` give three reports without
`MISMATCH`: the expectations stand on the facts of these very runs. R46.26–R46.28 and the tests of rounds 8
and 9 wait for actions with tabs; after round 46 the saved groups with names starting with `R46` are deleted
by hand in the menu "List all tabs". `T.start('round-47')` gives a report without `MISMATCH` too; the round
goes by itself, do not touch the mouse and the keyboard.

## 11. Requests, a restore, a restart

- [x] 11.1 `webRequest`: the events of a request of a tab with a filter of addresses and types, the blocking
  answer of several listeners by `BEHAVIOR-LISTENERS.md` §5, §6, §12, the order against `tabs.onCreated` and
  what is seen from a listener (`BEHAVIOR-CREATE-TABS.md` §21, §23–§25). The model of a load of 8.3 gets a
  cancel and a redirect by an addition. `webRequest.onAuthRequired` (§7, §8, §14), `onHeadersReceived` and
  `onResponseStarted` are "not modeled": they need the answer of a server to the request of a tab, and the
  stub does not know it (a finding of group 11 in `proposal.md`). Check: the cases R39.03, R39.04 and R39.10
  are repeated by tests; the real `listeners.js?webRequest.onBeforeRequest=[…]` in the background cancels
  the load of a tab.
- [x] 11.2 `sessions.getRecentlyClosed`, `restore`, `forgetClosedTab`, `forgetClosedWindow` by
  `BEHAVIOR-CREATE-TABS.md` §27–§29, §33, `BEHAVIOR-OPENER.md` §15, §16, `BEHAVIOR-TABGROUPS.md` §18. Check:
  R24.01 and R18.01 are repeated by tests.
- [x] 11.3 `profile.restart()`, `profile.addon.reload()`, `disable()`, `enable()`, `runtime.reload()` from
  the code, `storage.session` by the facts of group 2 (decision 16). Check: the tests of the scenarios of
  the requirement "A restart keeps what the browser keeps"; the rows of the table of `BEHAVIOR-LIFECYCLE.md`
  §3 are repeated by tests.
- [x] 11.4 README: the rows of the coverage table; the section "a restart and a reload". Check: as in 5.5.
- [x] 11.5 `XMLHttpRequest` of a context over `profile.network` (decision 25 of `design.md`): the upload in
  [githubgist.js](/addon/src/js/sync/cloud/githubgist.js) (`#progressFetch`, POST and PATCH) goes through
  it, under the stub it is a `ReferenceError`. Only what the add-on calls: `open`, `setRequestHeader`,
  `send`, `upload.onprogress`, `onprogress`, `onload`, `onerror`, `onabort`, `status`, `statusText`,
  `responseText`, `getAllResponseHeaders`, by the XHR standard (MDN); the rest is `NotModeledError`. The
  name is in the declaration of a context (decision 2), the clock stands while the handler answers (decision
  5). The line of the README "What differs from the browser" about `XMLHttpRequest` is removed. Check: a
  POST request reaches the handler of `profile.network` with the method, the headers and the body, `onload`
  comes with its answer; a handler that threw gives `onerror`; the real `githubgist.js` uploads a gist into
  the handler of the test.
- [x] 11.6 The gesture `profile.user.restoreClosedWindow()` by a finding of group 11: the user opens the
  last closed window (Ctrl+Shift+N), the window comes back the way `sessions.restore` brings it back,
  [reopenWindow](/browser-stub/browser-stub.js#L7409) (`BEHAVIOR-TABGROUPS.md` §18, R9.04); the gesture
  gives the id of the window. There is no gesture for a tab (Ctrl+Shift+T): it is not measured (decision 12
  of `design.md`). Lines in the header of [browser-stub.js](/browser-stub/browser-stub.js) and in the README
  section "The user". Check: the test "R9.04: a restored window…" repeats the log of R9.04 with the gesture;
  without a closed window the gesture throws.
- [x] 11.7 The model of `runtime.onStartup` by a finding of group 11: the event comes to the background that
  starts together with the browser — of an installed add-on, when `launch` does not name `installed`, and
  after `profile.restart()`; a reload, a disable and an enable of the add-on do not give it
  (`BEHAVIOR-CREATE-TABS.md` §55; MDN). Lines of the coverage table, of the key `installed` and of the
  README section "A reload, a disable, a restart". Check: the test "the storages over a restart…" hears
  `runtime.onStartup` on the first start and after a restart and does not hear it after `enable()`.

The user's check: `npm run test` passes.

## 12. The arguments of `browser.*` by the schemas of Firefox

- [x] 12.1 A new module [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js): the header
  description and the list of schemas `SCHEMA_FILES` (decision 31 of `design.md`). A new script
  [download-schemas.js](/browser-stub/download-schemas.js): the argument is the version of Firefox, the tag
  `FIREFOX_<version>_RELEASE`, the list of files is `SCHEMA_FILES` of the module; the script prints which
  files changed. The script downloaded the schemas of the version `160.0` into
  `browser-stub/schema-browser/` and `browser-stub/schema-toolkit/`: all the files of both folders of
  Firefox, 66 (decision 31). Check: every file parses as JSON; a second run with the same version prints
  that nothing changed.
- [x] 12.2 The check in the module, a port from `Schemas.sys.mjs` by decision 31: the parsing of namespaces,
  the kinds of values, `checkParameters`, the texts of errors; the export `checkCall`, `checkListener`,
  `checkListenerArgs`, `hasEntry`; at its load the module throws on an unknown keyword, on an unknown format
  and on a reference without a target. Check: `node --check`; the module loads with all the schemas of 12.1;
  a probe in `sandbox/browser-stub/`: a schema with an unknown word and a schema with a `$ref` without a
  target fail the load; `tabs.get(-1)`, `tabs.update(-1, {active: true})` and `tabs.get('x')` give the texts
  of `BEHAVIOR-ERRORS.md` §2 word for word.
- [x] 12.3 The stub on the module (decision 31): `callMethod` and `addListener` check the arguments by the
  module first; `run` gets the arguments after `checkCall`, and every model is reread for them; at the load
  every function and event of `SURFACE` has an entry in the schemas. Gone are `requiredArgs`,
  `checkObjectOfSchema`, the tables `*_KINDS` (their keys go into the lists `*_KEYS` for
  `checkModeledKeys`), `checkTabIdOfSchema`, `SCHEMA_REFUSES` with its branches and the parts of
  `checkFilter` that check the form of the arguments. Check: the tests of the scenarios "An argument the
  schema refuses", "An argument the schema refuses with no measured text" and "An argument the browser
  accepts and the model does not know"; the tests that expected `NotModeledError` with the text "arguments
  the schema refuses" expect an error of the schema with the text of the browser; the other tests of the
  stub do not change; `npm run test` passes.
- [x] 12.4 [browser-stub/README.md](/browser-stub/README.md) and the header of
  [browser-stub.js](/browser-stub/browser-stub.js): where the schemas are from, of which version they are
  and how to update them; what the schema checks and what the model does; the places about `requiredArgs`
  and "arguments the schema refuses" are brought to decision 31. Check: the README and the header have no
  `requiredArgs` and `SCHEMA_REFUSES`; the version of the schemas in the README is that of the downloaded
  files.

- The user's check: `npm run test` passes; `node browser-stub/download-schemas.js 160.0` prints that not a
  single file changed.

## 13. The arguments of the tools of the test

- [x] 13.1 The table `TOOL_RULES` and the assembly of the tools through `withToolRules(owner, object)` by
  decision 32 of `design.md`: the tools of `profile`, `profile.addon`, `profile.user`, of the object
  `profile.extension(id)` and of a context. The hand-made checks of the form leave `host`, `network`,
  `latency`, `fail`, `handle`, `wait` and `context.import`; the checks of the state stay. Check: the test of
  the scenario "A tool called with arguments of a wrong form" repeats the rows of the table of the spec and
  compares `profile.snapshot()` before and after the call; the checks of the test "a wrong use of the tools
  of the profile" that became rows of the table leave it; a method of a tool without a rule fails the load —
  a probe in `sandbox/browser-stub/`; `npm run test` passes.
- [x] 13.2 The README and the header of [browser-stub.js](/browser-stub/browser-stub.js): the check of the
  arguments of the tools. Check: every row of the table of the spec has a tool in the header, and the other
  way round.

- The user's check: `npm run test` passes.

## 14. The assembly

- [x] 14.1 An end-to-end test: the background loads [background.js](/addon/src/background.js) whole in a
  profile with one window. The test prints every name on which the load met `NotModeledError`. A name with a
  fact gets a model in its block, a name without a fact stays in the table of the README. The time of the
  load of the graph goes into the README (Open Questions 3 of `design.md`). Check: the module is loaded, or
  the list of the missing names is handed to the developer with the fact that each of them lacks.
- [x] 14.2 A check of the coverage: every permission of `permissions` and `optional_permissions` of
  [manifest.json](/addon/src/manifest.json) and every name of `browser.*` that `addon/src` calls stands in
  the table of the README in one of the three states. Check: a script in `sandbox/browser-stub/` lists the
  calls of `browser.*` in `addon/src` and checks them against `METHODS`, `EVENTS` and the table.
- [x] 14.3 A check of the spec: every scenario of `test-browser` has a test with its name.
  `sandbox/browser-stub/` stays: so the developer decided. Check:
  `rg "Scenario:" openspec/changes/browser-stub/specs` against the names of the tests in
  `browser-stub.test.js` — no differences; `npm run test` passes.
- [x] 14.4 [TODO.md](/TODO.md), entry 21: by the rules of the file it is rewritten for what is left — the
  test of `settings.js` and `storage.js` by the scenarios of the specs on the ready `browser-stub.js`; the
  estimate of the stub and its description go away. Check: the entry has no words about a stub that is yet
  to be written.

- The user's check: `npm run test` passes; the coverage table in
  [browser-stub/README.md](/browser-stub/README.md) reads without the code of the stub.

## 15. The findings of the review of the stub

- [x] 15.1 The code of a context runs in its asynchronous context of Node,
  [runningContext](/browser-stub/browser-stub.js#L612), and a rejected promise without a handler goes as an
  event `unhandledrejection` into the window of the context and, if it was not prevented, into
  `context.uncaught` ([onUnhandledRejection](/browser-stub/browser-stub.js#L622),
  [takeUnhandledRejections](/browser-stub/browser-stub.js#L636); decision 33 of `design.md`). The answer of
  a call of `browser.*` comes in the context of the one who called. The handlers of the test run outside the
  contexts; a rejection of the test and a rejection of a closed context go to `node:test`. Check: the tests
  of the scenarios "A rejection a listener of the window prevented" and "A rejection nobody handled" (task
  15.11), the test "a call of browser.* the page left unhandled is a rejection of the page…" with the real
  `logger.js`; a probe: a call of the test left without a handler fails the test, and a rejection of the
  last step of the test is named by `node:test`, as before.
- [x] 15.2 An event, a message and a port go to the contexts open at the moment of the sending
  ([emit](/browser-stub/browser-stub.js#L2246), [sendMessage](/browser-stub/browser-stub.js#L2279),
  [runtime.connect](/browser-stub/browser-stub.js#L2680)); the label of the start `run` is removed. Check:
  the test of the scenario "A page opened after an event was sent" (task 15.11) and the test "a message and
  a port go to the pages open when they are sent…".
- [x] 15.3 A repeated `addListener` keeps the arguments of the first one
  ([createEventApi](/browser-stub/browser-stub.js#L2122)). Check: the test "a listener added again keeps the
  arguments of its first addListener…".
- [x] 15.4 A callback of an asynchronous method gets the answer, the call returns `undefined`
  ([checkCall](/browser-stub/browser-stub-schemas.js#L1783),
  [answerByCallback](/browser-stub/browser-stub.js#L1906)); the callback of `menus.create` goes through the
  same [runCallback](/browser-stub/browser-stub.js#L1912). Check: the test of the scenario "A refusal to a
  callback" (task 15.11), the test "an async method called with a callback…"; the test "the engine: …" waits
  for the answer in the callback.
- [x] 15.5 The schema does not see a getter property, a `Proxy` in an argument is "not modeled"
  ([extractProperties](/browser-stub/browser-stub-schemas.js#L887)). Check: the test "the schema does not
  see a property of an argument that is a getter…".
- [x] 15.6 A value of the arguments that the structured clone does not copy is "not modeled";
  `profile.calls` keeps a copy of the arguments both of a synchronous method and of a call that the schema
  refused, without reading a getter ([copyAsPassed](/browser-stub/browser-stub.js#L1867)). Check: the test
  "an argument a structured clone cannot copy is not modeled…".
- [x] 15.7 The listeners of one end of a port get one object of the message; a content script does not get
  `storage.onChanged` of the area `session`. Check: the tests "the listeners of one end of a port…" and "a
  content script does not hear storage.onChanged of the session area…".
- [x] 15.8 Gestures and branches without a fact: a tab closed by the user without the close animation leaves
  the strip at once ([isCloseAnimated](/browser-stub/browser-stub.js#L5827)), the last tab of a group that
  way and "Delete group" without the animation are "not modeled"; `moveTab` does not drop a tab next to a
  closing one; `renameGroup` types by characters; a group of a window that came back is made anew
  ([reopenWindow](/browser-stub/browser-stub.js#L7461)); `windows.create` with an empty list of addresses is
  "not modeled". Check: the tests "a tab the user closes leaves the strip at once…", "under vertical tabs…",
  "profile.user.moveTab drops a tab neither…", "a group of a window that came back…",
  "profile.user.renameGroup types a name with an emoji whole…".
- [x] 15.9 [browser-stub/README.md](/browser-stub/README.md): the rules of 15.1–15.8 and a line about
  `runtime.getManifest()` in the list "answers simpler than the browser". Check: the README names every
  rule.
- [x] 15.10 The manifest is assembled as in Firefox (decision 33 of `design.md`):
  [parseManifest](/browser-stub/browser-stub.js#L1439) normalizes the file by the schema,
  [normalizeManifest](/browser-stub/browser-stub-schemas.js#L1911), with the translator of the page, and
  repeats the edits of `parseManifest` of `Extension.sys.mjs`. The ported schemas got four postprocessors of
  the manifest and the format of keys, [validateShortcut](/browser-stub/browser-stub-schemas.js#L189).
  `readManifest` and `localizeManifest` are removed. README: the point about `runtime.getManifest()` and a
  row of the coverage table; gone from the list "answers simpler than the browser" are the lines about the
  manifest keys and about `default_icon`, `icons`, `css`, from "not modeled" of the schema — the keys.
  Check: the test "runtime.getManifest() gives whole addresses…" compares the keys with the log of R42.03;
  the test "a shortcut key is checked by the schema as Firefox checks it…"; the end-to-end test of
  `background.js` does not meet "not modeled".
- [x] 15.11 The spec `test-browser`: the rules of 15.1, 15.2, 15.4 and 15.10 that a test of the add-on
  relies on.
  - "An answer and its events come in the recorded order": an event goes to the contexts open at the moment
    of the sending; the scenario "A page opened after an event was sent".
  - "The names in browser follow the manifest and the context": `runtime.getManifest()` gives the manifest
    the browser keeps; the scenario "The manifest a module reads".
  - "A refusal has the shape the browser gives": the scenario "A refusal to a callback".
  - "A context ends with its page": a rejected promise without a handler; the scenarios "A rejection a
    listener of the window prevented" and "A rejection nobody handled".

  The tests of these scenarios stand in the blocks of their requirements in
  [browser-stub.test.js](/browser-stub/browser-stub.test.js): the parts that the scenarios now check left
  the tests "Beyond the scenarios" of tasks 15.1, 15.2 and 15.4. Check:
  `openspec validate browser-stub --type change --strict` passes; every scenario of the spec has a test with
  its name; `npm run test` passes.

- The user's check: `npm run test` passes.

## 16. The findings of the review of the code

Six findings of the review of the code after group 15, the section `## Findings` in `proposal.md`. First the
tests: four of them are red until the code is corrected. Then the code of
[browser-stub.js](/browser-stub/browser-stub.js).

- [x] 16.1 The gesture `closeNotification` on an OS where a removal of the entry from the notification
  center is not measured is "not modeled". The round `round-43` is run on Linux Mint (R43.11): Linux reports
  the removal like Windows, the fact is [BEHAVIOR-NOTIFICATIONS.md](/docs/BEHAVIOR-NOTIFICATIONS.md) §12. At
  the beginning of [closeNotification](/browser-stub/browser-stub.js#L8450) the check `isLeftAlertMeasured`:
  Windows and Linux. Check: the test "notifications: a click on the alert and its removal from the
  notification center…" of [browser-stub.test.js](/browser-stub/browser-stub.test.js) — on Linux the gesture
  sends `notifications.onClosed(id, true)` and removes the notification from the list, on mac it throws
  `NotModeledError`.
- [x] 16.2 A page of a disabled add-on does not open: [assertEnabled](/browser-stub/browser-stub.js#L2663)
  stands at the beginning of [openContext](/browser-stub/browser-stub.js#L1714), the calls in `background()`
  and `contentScript()` go away; `open()` checks even before it adds a tab of the scene. The second
  `startAddonRun` in `enable()` goes away. Check: the test "a disabled add-on opens no page…" —
  `clickButton()` and `pressCommand('_execute_sidebar_action')` throw `the add-on is disabled`.
- [x] 16.3 The tests of the scenarios of `storage` compare the log of each context separately: the browser
  does not promise an order between contexts. Check: seven tests of the requirement "An answer and its
  events come in the recorded order" are green.
- [x] 16.4 [callMethod](/browser-stub/browser-stub.js#L2033) first writes the call into the log, then checks
  the arguments by the schema, then whether there is a model and whether the browser has closed; an error of
  any check goes into the record of the call. Check: the test of the scenario "An argument the schema
  refuses for a method without a model".
- [x] 16.5 A handler of the test that waits for the clock gets an error of the test: `answerOfTest` runs the
  handler in its own `AsyncLocalStorage`, `settled` inside it records the error into `profile.mistakes` and
  is rejected with it, [endProfile](/browser-stub/browser-stub.js#L2568) fails the test with this list.
  Check: the test of the scenario "A handler of the test that waits for the clock".
- [x] 16.6 The polling in `logDownload` of the test is limited to a thousand turns: a download that does not
  end fails the test and does not hang the run. Check: the tests R33 are green.
- [x] 16.7 [README.md](/browser-stub/README.md): `closeNotification` on Linux and on another OS, the pages
  of a disabled add-on, a handler of the test that waits for the clock, `profile.mistakes`, `profile.calls`
  with a call without a model; decision 34 of `design.md`, decisions 12, 20 and 26 — about the removal of
  the entry on Linux.

- The user's check: `npm run test` — before tasks 16.1, 16.2, 16.4 and 16.5 exactly four tests are red:
  "notifications: a click on the alert and its removal from the notification center…" (the linux lines), "a
  disabled add-on opens no page…", "An argument the schema refuses for a method without a model" and "A
  handler of the test that waits for the clock"; the run does not hang. After the tasks everything passes.

## 17. The other findings of the review of the code

The other findings of the review of the code after group 15, the section `## Findings` in `proposal.md`, and
the finding of the run of R43.11 on Linux. The behavior of the browser in the models does not change; every
edit is decision 35 of `design.md`.

- [x] 17.1 The engine: `askNetwork` for `fetch`, `XMLHttpRequest` and a download; `answerOfTest` holds the
  clock itself; `runAsPage`; one pass of `nextRecord`; `applyRules` checks `needs` and `excludes`;
  `openContext` checks `CONTEXT_NAMES`. Check: the tests of the sections "What lies outside the browser
  answers by the test" and "A wrong use of the stub breaks at once".
- [x] 17.2 Calls and events: `sync` and `userGesture` from the schema (`traitsOf`, `requireUserInput` in the
  ported schemas); one delivery `dispatch`; one check `sentSchemeOf`; `profile.latency` checks the method
  itself; `profile.calls(…).result` is a copy; `changePermissions` sends the event. Check: the tests of
  `profile.handle`, `profile.latency`, of permissions.
- [x] 17.3 The tab strip: `setPinned` only changes the state; `adoptTab` with the group as an argument and
  `forgetGroupIfEmpty`; `focusWindow` in `moveTabs`; `activateTab` without the flag; `hasVisibleTabBut`,
  `isNormalInFocus`, `pinnedCountOf`, `checkGroupLeaving`; `loadDelay`, `originUrl`, `mutedByAddon`;
  `tellFocusByWayOfNone`; `assertToldAll`; `remakeTabGroup`, `tabGroupIdOf`; `moveTabGroup` without an empty
  change; `reopenTab` in the form of `reopenWindow`. Check: the tests of the strip and of native groups with
  the former logs.
- [x] 17.4 The tools and the gestures: the dead checks of the form are gone, `FORMS` with `color`, `title`,
  `extensionInfo`; `GROUP_SEED_RULES`; `notModeledByUser(what, tool)`; `userTabOf`, `addExtension`. Check:
  the test "the native groups of launch…" (the key `titel`, the color `gray`), the table of the scenario "A
  tool called with arguments of a wrong form".
- [x] 17.5 Namespaces: `checkModeledKeys` in `notifications.create`, `queryDownloads`, `downloads.download`;
  the checks that the schema guarantees are gone; `addonFileOf`; the delivery of a port is a parameter of
  `createPortEnd`. The doubles and the parameters that nobody reads are brought together. Check: the tests
  of notifications, downloads, bookmarks, menus and the host.
- [x] 17.6 The ported schemas and the script: the collection of warnings is removed, the version of the
  manifest is compared by one function; `download-schemas.js` throws on an empty list and on a folder that
  is not of `FOLDERS` before the download.
- [x] 17.7 A notification on Linux: the first notification of an id with an icon is shown after the answer,
  as on Windows ([BEHAVIOR-NOTIFICATIONS.md](/docs/BEHAVIOR-NOTIFICATIONS.md) §12); `notifications.onShown`
  comes, the rest on Linux is "not modeled". Check: the test "notifications: a click on the alert and its
  removal…", the linux lines.
- [x] 17.8 The tests of the stub: `throwsNotModeled` with the text of the branch and `rejectsNotModeled`;
  the logs of R46 in one place; a test reads the tools only; a wait for a state instead of a number of steps
  where there is a state; R9.04 and the links whole; the common helpers `log.call`, `log.show`, the lines of
  groups, `activate`, `point`, `childScene`, `launchEndedByHand`.
- [x] 17.9 [README.md](/browser-stub/README.md): the marks of a method from the schema and the keys of
  `METHOD_RULES`, `profile.latency`, the copy of the answer in `profile.calls`, `profile.mistakes` for an
  answer that is not a `Response`, `error` of `XMLHttpRequest`, the clock of the handler of another add-on,
  `uuid`, `origin`, `contexts`, `GROUP_SEED_RULES`, `NotModeledError` of a tool, the script of the schemas,
  notifications on Linux; decisions 5, 6, 31, 34 and 35 of `design.md`.

- The user's check: `npm run test` — everything passes.

## 18. The folder of the stub in the root

The stub moves from `addon/test/` into `browser-stub/` in the root of the repository (decision 1 of
`design.md`), the names of the files are the same. The files are moved by an ordinary move, the developer
updates the git index themselves.

- [x] 18.1 The move: [browser-stub.js](/browser-stub/browser-stub.js),
  [browser-stub.test.js](/browser-stub/browser-stub.test.js),
  [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js),
  [download-schemas.js](/browser-stub/download-schemas.js), `schema-browser/`, `schema-toolkit/`.
  [listeners.test.js](/addon/test/listeners.test.js) and [README.md](/addon/test/README.md) stay in
  `addon/test/`. The paths:
  - [ADDON_ROOT](/browser-stub/browser-stub.js#L134) — `new URL('../addon/src/', import.meta.url)`;
  - in the test of the stub `../src/` → `../addon/src/`, `../../test-addon/` → `../test-addon/`;
  - the command in the header of the script of the schemas — `node browser-stub/download-schemas.js 160.0`;
  - [package.json](/package.json): `node --test "addon/test/*.test.js" "browser-stub/*.test.js"`;
  - [eslint.config.js](/eslint.config.js): `browser-stub/**/*.js` into the common block and into the block
    of Node.

  Check: `node --check` of every `.js` file; `npm run test` goes over both tests and passes.
- [x] 18.2 The README is split. The new [browser-stub/README.md](/browser-stub/README.md) is the section
  about the stub of [addon/test/README.md](/addon/test/README.md): the headings one level up, the command of
  the script of the schemas with the new path, before the example of a test — from where a test of STG in
  `addon/test/` imports it. In [addon/test/README.md](/addon/test/README.md) stay the run, a link to the
  stub and the section about [listeners.test.js](/addon/test/listeners.test.js). Check: the section is moved
  without losses; the example of the README equals the test in
  [browser-stub.test.js](/browser-stub/browser-stub.test.js).
- [x] 18.3 The rest of the repository: [CLAUDE.md](/CLAUDE.md), "Repository layout" — the line
  `browser-stub/` between `addon/` and `docs/`, the line `test/` — the tests of the modules of STG;
  [README.md](/README.md), the section `npm run test` — both patterns; [TODO.md](/TODO.md), entry 21 — the
  new paths; the probes of `sandbox/browser-stub/` — the new paths. Check:
  `rg "addon/test/(browser-stub[.-]|download-schemas|schema-)"` outside `sandbox/` finds nothing.

- The user's check: `npm run test` — both test files, everything passes;
  `node browser-stub/download-schemas.js 160.0` — not a single file changed; after `git add -A` `git status`
  shows renames.

## 19. The universal stub

The stub becomes a browser for the tests of any add-on (decision 36 of `design.md`). First the developer
decides the findings of the universal stub in `proposal.md`; the decisions go into decision 36, and tasks
19.2–19.4 are made precise by them.

- [x] 19.1 The findings of the universal stub are decided. Decision 36 of `design.md` and the spec
  `test-browser` are brought to them: the requirements of how a test names the add-on under test and which
  names of `browser.*` another manifest gets, with scenarios; the scenarios that name the modules and pages
  of STG go over to the add-on of the test (task 19.4). Check:
  `openspec validate browser-stub --type change --strict` passes.
- [x] 19.2 The add-on under test is named by the query (decision 36 of `design.md`): `QUERY_RULES` with the
  key `addonRoot` through [applyRules](/browser-stub/browser-stub.js#L232),
  [ADDON_ROOT](/browser-stub/browser-stub.js#L134) from it. A refusal at the load:
  - without the key;
  - with a path without `/` at the end;
  - with a folder without `manifest.json`;
  - of a second instance of the stub in the process.

  The import of the stub with `?addonRoot=` — in its test, in the examples of the README and of the header,
  in the tests of `addon/test/`, in the probes of `sandbox/`. Check: the refusals at the load — a probe;
  `npm run test` passes.
- [x] 19.3 The names of `browser.*` of any manifest are from the schemas of Firefox by the rule of Firefox
  (decision 36 of `design.md`).
  - In [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js): `permissions`, `allowedContexts`
    and `defaultContexts` of namespaces and entries; the walk of the tree of `Schemas.sys.mjs` and
    `shouldInject` of `ExtensionChild.sys.mjs`; one new export function — the names of a context by `page`;
    the header of the module.
  - In [browser-stub.js](/browser-stub/browser-stub.js):
    [hasPermission](/browser-stub/browser-stub.js#L3075) with the permissions `manifest:` by
    `Extension.sys.mjs`; `browser` of a context by the names of the module; a grant and a removal of a
    permission.
  - Which files of schemas Firefox loads is to be checked by its lists of API modules (`ext-toolkit.json`,
    `ext-browser.json`, to be downloaded into `sandbox/browser-stub/firefox/`).
  - Gone are [SURFACE](/browser-stub/browser-stub.js#L292),
    [SURFACE_MANIFEST](/browser-stub/browser-stub.js#L431),
    [assertSurfaceManifest](/browser-stub/browser-stub.js#L1528), the trimming of decision 22 and the script
    of the copy.
  - Decisions 6, 22 and 31 and the README section "What the measured facts mean for a test" are brought to
    the new rule.
  - The values of the button and of the sidebar exist only with a manifest with the key `browser_action` and
    `sidebar_action`; a gesture, a command and a menu item that would open them without the key throw.
  - The add-on of the test [fixtures/plain-addon/](/browser-stub/fixtures/plain-addon/manifest.json) with a
    manifest like that of a plugin, and its test file
    [plain-addon.test.js](/browser-stub/plain-addon.test.js).
  - The tests of the stub on the record of `round-42` go away; the tests of the rule stand on the stub
    itself.

  Check: the test of the scenario of the spec on the manifest of a plugin without `menus`, `tabHide` and
  `browser_action`; `npm run test` passes.
- [x] 19.4 The test of the stub is self-contained (decision 36 of `design.md`): an add-on of the test's own
  next to [browser-stub.test.js](/browser-stub/browser-stub.test.js), its manifest by the decision of task
  19.3.
  - The tests that check the stub go over to the add-on of the test.
  - The test that checks that the stub covers STG (the whole [background.js](/addon/src/background.js), the
    real modules on the models) goes to `addon/test/`.
  - The comparison with [surface-names.js](/test-addon/surface-names.js) goes away together with `SURFACE`.
  - The example of the README and of the header is on the add-on of the test.

  Check: [browser-stub.test.js](/browser-stub/browser-stub.test.js) imports and reads no files of `addon/`
  and `test-addon/`; `npm run test` passes.
- [x] 19.5 The stub is ready: the beginning of [browser-stub/README.md](/browser-stub/README.md), the header
  of [browser-stub.js](/browser-stub/browser-stub.js), [CLAUDE.md](/CLAUDE.md) ("Repository layout" and, by
  the finding "The rule of a universal module", the section about a universal module),
  [addon/test/README.md](/addon/test/README.md) and [README.md](/README.md) say that the stub is a browser
  for the tests of any add-on. In the stub itself STG is named once: the first line of its README says "not
  only STG". The code, the rest of the README, the tests and their data do not have it; that the tests of
  STG run in it is said by the docs of STG. Check: these files have no words about what the stub used to be;
  a search for `STG`, `Simple Tab Groups` and `drive4ik` over `browser-stub/` finds one line — the first
  line of the README.

- The user's check: `npm run test` passes.

## 20. Honest tests and polishing

The stub is brought to its end: its test checks the contract — the [README](/browser-stub/README.md) and the
facts of `docs/BEHAVIOR-*.md` — and not how it is written. The group goes after task 19.4: the new tests are
written into a file that already takes no modules of STG. Tasks 19.1 and 19.5 are closed after this group:
the spec and the docs say about the stub what it has become. Inside the group first the tests, then the
code: the developer sees the red tests before the first edit of the stub.

- [x] 20.1 The tests are thought up without reading the stub. Eleven agents, each with an area of its own:
  - contexts and the loader;
  - the clock;
  - a call of `browser.*`: schemas, refusals, names, permissions, the tools of the test;
  - events, messages, ports, other add-ons, the host;
  - storages, `i18n`, the life of the add-on;
  - notifications, commands, the button, the sidebar, menus;
  - containers, downloads, bookmarks, browser settings, the network;
  - windows and tabs: scenes, reading, creating, updating;
  - tabs: closing, moving, hiding, discarding, the opener tab;
  - native groups;
  - `sessions`, a restore, `webRequest`.

  An agent reads only the [README](/browser-stub/README.md), the test of the stub, `docs/BEHAVIOR-*.md`, MDN
  and the Firefox sources. It writes what the test does not check, and where the contract itself is silent
  or contradicts a fact. The proposals are `sandbox/browser-stub/honest-tests/proposals/`. Check: 11 files,
  every proposal has a source in the contract and the nearest test that lacks it.
- [x] 20.2 The selection. Every proposal is checked against the README, the `§` and the Firefox sources in
  `sandbox/browser-stub/firefox/`: whether an add-on calls the browser so and whether the browser answers
  that. The accepted and the rejected ones with the reason are in
  `sandbox/browser-stub/honest-tests/ACCEPTED.md`. No model is added for "not modeled". Check: every
  proposal has a decision.
- [x] 20.3 The tests of the accepted proposals are in
  [browser-stub.test.js](/browser-stub/browser-stub.test.js) and
  [plain-addon.test.js](/browser-stub/plain-addon.test.js), through `browser.*` and the tools of the
  profile. Here too are the tests of the findings of the review of groups 16 and 17 and of the finding "An
  add-on without `_locales`". The new tests are read by one reviewer agent. Check: `node --check` of both
  files; every red test is red because of the stub or the README and not because of the test itself; the
  list of the red ones is in the report to the developer.
- [x] 20.4 (manual) The developer runs `npm run test` and sees the red tests. The edits of the stub start
  after their word.
- [x] 20.5 The edits by the red tests:
  - the stub;
  - the [README](/browser-stub/README.md) where it was silent or contradicted a fact;
  - the findings of the review of groups 16 and 17 and the finding "An add-on without `_locales`";
  - decision 37 of `design.md`: what changed in the behavior of the stub;
  - the spec `test-browser` where an edit changes a promise.

  Check: `npm run test` passes.
- [x] 20.6 A mini refactoring of the stub and of its tests after the edits: doubles, helpers of a single
  call, what the edits made unneeded. The edits of the stub are read by a reviewer agent by the diff and the
  Firefox sources; the confirmed findings are fixed with a test (decision 37 of `design.md`). Check:
  `npm run test` passes; `node --check` of every `.js` file of the stub.

- The user's check: `npm run test` — after task 20.3 the red tests of the report, after tasks 20.5 and 20.6
  everything passes.
