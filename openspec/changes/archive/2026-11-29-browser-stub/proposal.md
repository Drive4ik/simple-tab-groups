# Proposal

## Why

The modules of the add-on cannot be checked in Node: they need a browser.
[addon/test](/addon/test/README.md) holds one test, [listeners.test.js](/addon/test/listeners.test.js), with
its own stub of events; it belongs to `listeners.js` and is not shared. The specs `storage`, `settings` and
`events` of the change `settings-module` are already written as scenarios of the kind "one scenario — one
test", and are checked by hand in the console of the browser. Entry 21 in [TODO.md](/TODO.md) waits for a
shared stub, and the test of `settings.js` cannot be started without it.

A `browser` object alone is not enough for this. The modules of the add-on do not load in Node as they are:

- the import `/js/lang.js` is read by Node from the root of the disk;
- [constants.js:144](/addon/src/js/constants.js#L144) does `fetch('/icons/…')` and reads `location.href` at
  its load;
- [prefixed-storage.js:18](/addon/src/js/prefixed-storage.js#L18) changes `Storage.prototype`, and Node has
  no `localStorage` without a flag;
- [logger.js:28](/addon/src/js/logger.js#L28) on a page opens a port to the background at once;
- the background and a page need different `self` and instances of the modules of their own.

## What Changes

The change is under the hood: the user of the add-on will see nothing. The code in `addon/src` changes in
two places, both by findings: one comment in [listeners.js](/addon/src/js/listeners.js) and two calls in
[formatUrl](/addon/src/js/utils.js#L205), where `window.encodeURIComponent` became `encodeURIComponent`.
[listeners.test.js](/addon/test/listeners.test.js) and its stub stay as they are.

- A new folder `browser-stub/` in the root of the repository — the stub of the browser. Its file
  [browser-stub.js](/browser-stub/browser-stub.js) has no dependencies and is shared by the tests of any
  add-on; the tests of STG lie in `addon/test`. It has three parts:
  - the loader: the real modules of the add-on under test load without edits, the query of the address of
    the stub names its folder; each context gets instances of the modules of its own and its own `self`,
    `location`, `browser`, `localStorage`;
  - the profile: one state of the browser for all the contexts — windows, tabs, native groups, storages,
    containers, bookmarks, downloads, alarms, menus, permissions, other add-ons;
  - the clock: time goes by itself, the test does not move it and does not really wait.
- The form of the arguments is checked once, at the entry:
  - the calls of `browser.*` are checked by a new module
    [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js) against the JSON schemas of Firefox.
    The files of the schemas lie as they are in `browser-stub/schema-browser/` and
    `browser-stub/schema-toolkit/`, a new version is put there by the script
    [download-schemas.js](/browser-stub/download-schemas.js), and the code does not change with it. A
    refusal comes with the text of the browser; what the schema accepted and the model does not know is "not
    modeled";
  - the tools of the test (`profile.*`, `profile.user.*` and others) are checked by one table of rules of
    their arguments.
- The coverage from the first day is all the `permissions` and `optional_permissions` of
  [manifest.json](/addon/src/manifest.json) and the namespaces without permissions that the add-on uses
  (`runtime`, `i18n`, `permissions`, `windows`, `browserAction`, `sidebarAction`, `commands`).
- The stub does not guess the browser. A method has three states:
  - "by the fact" — the rule stands on a `§` of `docs/BEHAVIOR-*.md`;
  - "by the contract of the API" — MDN describes the result unambiguously, or the published version of the
    add-on has relied on it for years;
  - "not modeled" — the name is in `browser`, the call throws an error with the name of the method and a
    hint: give the method a handler in the test or measure the fact in `test-addon`.
- The structure is taken from [listeners.js](/addon/src/js/listeners.js): the header of the file is the
  description of the use, one table of rules of the keys of a scheme, a scheme for each method and event,
  one engine, a check of all the schemes at the load.
- The list of the functions, events and enums of `browser.*` is not written from memory: the stub takes it
  from the schemas of Firefox by the rule of Firefox itself, for any manifest (decision 36 of `design.md`).
  A new round `round-42` in `test-addon` measures these names in the browser: by contexts (the background, a
  page of the add-on, a content script), together with the output of `runtime.getManifest()` and with what
  appears after an optional permission is granted. For this the manifest of the harness gets the keys and
  permissions STG has.
- Two new tests in `round-25`: the events of `storage.session` and `storage.sync`. The facts §1–§6 of
  [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) are measured for `storage.local` only.
- A new test in `round-41`: whether `storage.session` survives a reload of the add-on. MDN speaks only of a
  restart of the browser and of a disable of the add-on.
- A new [docs/BEHAVIOR-API.md](/docs/BEHAVIOR-API.md): the facts of the round `round-42`.
- A new round `round-43`: what the browser reports about the end of a notification of `notifications` —
  after a click, after the close button, when the add-on itself cleared the notification or created a new
  one with the same id. Its facts go into the new `docs/BEHAVIOR-NOTIFICATIONS.md`.
- New rounds `round-44` and `round-45`: what the tab strip does where there was no fact — a tab created
  pinned or muted, the focus after a tab with an opener tab is closed, the events of windows against the
  answer of a call, a tab that leaves its window. Their facts go into `BEHAVIOR-CREATE-TABS.md`,
  `BEHAVIOR-REMOVE-TABS.md`, `BEHAVIOR-OPENER.md` and `BEHAVIOR-MOVE-TABS.md`. Rounds 8 and 9 listen to
  `windows.onFocusChanged` as well, round 8 — to `tabs.onActivated` too.
- A new round `round-46`: native groups where the facts have no events of a call, their order or the place
  of the answer. Its facts go into `BEHAVIOR-TABGROUPS.md`.
- A new [browser-stub.test.js](/browser-stub/browser-stub.test.js): the test of the stub itself. It stays in
  the repository and runs with `npm run test`. Its tests stand on two kinds of source, and each names its
  own:
  - a table or a log of `docs/BEHAVIOR-*.md` with its `§`;
  - the [README](/browser-stub/README.md) of the stub, MDN or the Firefox sources — where the docs have no
    fact.

  A manifest that the main add-on of the test does not have is checked by a test file of its own with an
  add-on of its own in `browser-stub/fixtures/`.
- A new [browser-stub/README.md](/browser-stub/README.md): how to use the stub, how to add a method, what is
  not covered.
- [addon/test/README.md](/addon/test/README.md): running the tests, a link to the stub and a section about
  `listeners.test.js`. The phrase "a test of a module of STG brings a stub of its own" changes to "takes
  `browser-stub.js`".
- The stub becomes universal: a browser for the tests of any add-on in Node. STG is the first add-on that
  uses it. In the stub itself it is named once: the first line of its README says that the stub is
  self-contained and serves not STG alone. Now three places tie it to STG (decision 36 of `design.md`):
  - the add-on under test;
  - the names of `browser.*` written down for the manifest of STG;
  - the test of the stub on the modules of STG.

  How to remove the ties is decided by the findings of the universal stub in the section Findings. The
  [README](/browser-stub/README.md) of the stub and [CLAUDE.md](/CLAUDE.md) say that the stub is universal
  once all the ties are removed.
- Before the stub is declared ready, its test is extended with honest tests. They are thought up by the
  contract — the [README](/browser-stub/README.md) and the facts of `docs/BEHAVIOR-*.md` — without reading
  the stub. The stub and the README are corrected by those of them that failed (group 20 of `tasks.md`).
- Entry 21 in [TODO.md](/TODO.md) is rewritten when the stub is ready: only the test of `settings.js` and
  `storage.js` stays in it.
- If `round-42` shows that `runtime.getManifest()` gives `browser_action.default_popup`,
  `sidebar_action.default_panel` or `options_ui.page` not as a whole address, the comparison in
  [constants.js:78](/addon/src/js/constants.js#L78) is written into [BUGS.md](/BUGS.md). The code of the
  add-on itself is not edited in this change.

Outside the scope of the change:

- tests of `settings.js`, `storage.js` and other modules of the add-on: a separate session after this
  change;
- DOM: `document`, `DOMParser`, `Image`, Vue components, [translate](/addon/src/js/lang.js#L162), the
  content script [content-script.js](/addon/src/web/content-script.js) as a loadable module;
- the format of the stack and the fields `fileName`, `lineNumber` of an error that the code of the add-on
  itself creates: the engine in Node is V8, not SpiderMonkey;
- durations in milliseconds: the stub keeps the order of events, not the time;
- `proxy`, `history`, `webNavigation`, `devtools` and other namespaces that the manifest of STG does not
  have;
- edits of [listeners.test.js](/addon/test/listeners.test.js).

## Capabilities

### New Capabilities

- `test-browser`: the browser the tests of an add-on run in under Node — what it promises to a test: the
  load of modules by contexts, one state for all the contexts, the order of answers and events by the
  measured facts, a refusal where there is no fact, the passing of time, the actions of the user and of
  other add-ons.

### Modified Capabilities

None.

## Impact

- New: the folder `browser-stub/` in the root of the repository —
  [browser-stub/browser-stub.js](/browser-stub/browser-stub.js),
  [browser-stub/browser-stub.test.js](/browser-stub/browser-stub.test.js),
  [browser-stub/browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js) with the folders of schemas
  `browser-stub/schema-browser/` and `browser-stub/schema-toolkit/` and the script
  [browser-stub/download-schemas.js](/browser-stub/download-schemas.js),
  [browser-stub/README.md](/browser-stub/README.md); the test files of the stub with add-ons of their own in
  `browser-stub/fixtures/` — [plain-addon.test.js](/browser-stub/plain-addon.test.js),
  [bare-addon.test.js](/browser-stub/bare-addon.test.js),
  [host-addon.test.js](/browser-stub/host-addon.test.js),
  [all-urls-addon.test.js](/browser-stub/all-urls-addon.test.js);
  [addon/test/stub-coverage.test.js](/addon/test/stub-coverage.test.js) — the test that the stub covers STG;
  [docs/BEHAVIOR-API.md](/docs/BEHAVIOR-API.md),
  [test-addon/tests/round-42.js](/test-addon/tests/round-42.js), its page
  [surface.html](/test-addon/surface.html) with [surface.js](/test-addon/surface.js) and
  [permissions.js](/test-addon/permissions.js),
  [test-addon/tests/round-43.js](/test-addon/tests/round-43.js) with the class
  [notifications.js](/test-addon/notifications.js), `docs/BEHAVIOR-NOTIFICATIONS.md`,
  [test-addon/tests/round-44.js](/test-addon/tests/round-44.js) and
  [test-addon/tests/round-45.js](/test-addon/tests/round-45.js) with the class
  [strip.js](/test-addon/strip.js), [test-addon/tests/round-46.js](/test-addon/tests/round-46.js).
- Changed: [addon/test/README.md](/addon/test/README.md), [README.md](/README.md) (the section
  `npm run test`), [package.json](/package.json) (the script `test` takes `browser-stub/*.test.js` too),
  [eslint.config.js](/eslint.config.js) (`browser-stub/**/*.js` in the common block and in the block of
  Node), [test-addon/manifest.json](/test-addon/manifest.json),
  [test-addon/constants.js](/test-addon/constants.js), [test-addon/harness.js](/test-addon/harness.js) (the
  import of `permissions.js`), [test-addon/grant.js](/test-addon/grant.js),
  [test-addon/tests/round-25.js](/test-addon/tests/round-25.js),
  [test-addon/storage.js](/test-addon/storage.js),
  [test-addon/tests/round-41.js](/test-addon/tests/round-41.js),
  [test-addon/reload.js](/test-addon/reload.js), [test-addon/README.md](/test-addon/README.md),
  [docs/BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) (new facts at the end),
  [docs/BEHAVIOR-LIFECYCLE.md](/docs/BEHAVIOR-LIFECYCLE.md) (a new fact at the end),
  [docs/BEHAVIOR-NOTATION.md](/docs/BEHAVIOR-NOTATION.md) §6 (the list of the permissions of the harness),
  [CLAUDE.md](/CLAUDE.md) (the lines `addon/test` and `browser-stub/` in "Repository layout" and the section
  "A universal module keeps its promise for any add-on": it names the stub too), [TODO.md](/TODO.md) (entry
  21), [BUGS.md](/BUGS.md) (only if the fact of `round-42` differs from the code).
- Two places change in `addon/src`:
  - one comment in [listeners.js](/addon/src/js/listeners.js); in the copies of the module in the plugins it
    stays as it was until the developer copies the module;
  - two calls in [formatUrl](/addon/src/js/utils.js#L205): `window.encodeURIComponent` became
    `encodeURIComponent`. This module is not shared with the plugins.

  In `test-addon` these change as well: [round-08.js](/test-addon/tests/round-08.js),
  [round-09.js](/test-addon/tests/round-09.js), [test.js](/test-addon/test.js),
  [tabs.js](/test-addon/tabs.js), [downloads.js](/test-addon/downloads.js) and
  [errors.js](/test-addon/errors.js).
- Not changed: the rest of the code of `addon/src`, `plugins`.
- The environment: Node 26 (`module.registerHooks`, `using`, `Map.prototype.getOrInsertComputed`); the probe
  was made on 26.13.1.
- The harness `test-addon` gets a button on the toolbar and a sidebar: without the keys `browser_action` and
  `sidebar_action` the round will not see `browserAction` and `sidebarAction` the way STG sees them.

## Findings

<!-- For the assistant: before any work on this change, read openspec/config.yaml in full: its context and its rules are the user's rules. -->

- [x] ✅ Entry 21 in [TODO.md](/TODO.md) estimates the stub at 60–90 lines and describes it as a part of the
  test of `settings.js`. After this change only the test of `settings.js` and `storage.js` stays in the
  entry. Rewrite the entry when the stub is ready?
  - Decision: What Changes, task 14.4.
- [ ] The profile holds several add-ons, each with a root folder of its own. So STG and a real plugin from
  [plugins](/plugins) can be loaded into one profile and their exchange of messages checked
  ([external.js](/addon/src/js/external.js), `EXTENSIONS_WHITE_LIST`). In this change another add-on is only
  a scenario of the test. Take the load of a real plugin here or leave it for later?
- [ ] The coverage report (`node --test --experimental-test-coverage`) with modules loaded with the mark of
  the context in the address is not checked: one file of the add-on is loaded once per context. Check it in
  this change and write the result into the README?
- [x] ✅ [constants.js:78](/addon/src/js/constants.js#L78) compares `location.href` with
  `MANIFEST.browser_action.default_popup`, that is, it expects a whole address in the manifest; MDN does not
  describe this. The round `round-42` will measure it. If the fact turns out to be different, it is a defect
  of the add-on outside this change: write it into [BUGS.md](/BUGS.md)?
  - Decision: What Changes, task 2.4. The fact: the addresses are whole, `location.href` of the options page
    and of the sidebar equals the field of the manifest (R42.03). The popup was measured the same way in two
    runs before the step with the popup was removed from the test: the address equals the field. An entry in
    `BUGS.md` is not needed.
- [x] ✅ `runtime.getManifest()` of the stub gives the strings `__MSG_…__` as in the file. The add-on reads
  `browser_action.default_title` ([browser.js:19](/addon/src/js/browser.js#L19)) and `short_name`
  ([browser.js:146](/addon/src/js/browser.js#L146)) from the manifest and expects a translation there: the
  published version has worked that way for years. The round `round-42` did not measure it: the manifest of
  the harness has no `__MSG_…__`. Put the translation into the manifest in task 5.1 together with `i18n`,
  with the label "the published version", or first measure in `test-addon`?
  - Decision: task 5.1, with the label "the published version".
- [x] ✅ `window` of the stub is an `EventTarget` with `location`, `crypto` and `reportError` (decision 3 of
  `design.md`). In the browser `window` is the global object of the page, and
  [utils.js:213](/addon/src/js/utils.js#L213) calls `window.encodeURIComponent`: under the stub this
  function throws. Give `window` the built-in functions of the language in this change or leave it until a
  test that needs them?
  - Decision: done differently: the developer removed `window.` in [utils.js](/addon/src/js/utils.js),
    `window` of the stub stays as in decision 3. There are no other reads of the built-in functions through
    `window` or `self` in `addon/src/js`.
- [x] ✅ `NotModeledError` is thrown at the moment of the call, and the code of the add-on can catch it:
  `try/catch` with `warn`, `.catch(log.catchSilent(…))` in [browser.js:82](/addon/src/js/browser.js#L82).
  The test is then green although the stub does not know the browser. Record every `NotModeledError` into
  the profile and fail the test at its end, as with `context.uncaught`? A test that expects such an error
  takes it from the list `profile.notModeled`.
  - Decision: task 6.6, the scenario "A call without a model the add-on swallowed" of the spec
    `test-browser`.
- [x] ✅ The clock of the profile starts from one moment, but [utils.js](/addon/src/js/utils.js) formats a
  date in the time zone of the machine: the name of a backup file in a test depends on the zone. Should the
  stub set `process.env.TZ = 'UTC'` at its load, should `launch` get the key `timeZone`, or leave it to the
  test?
  - Decision: `process.env.TZ = 'UTC'` at the load of the stub, decision 5 of `design.md`.
- [x] ✅ `runtime.reload()` of an add-on that is not temporary: what its next background gets in
  `runtime.onInstalled` is not measured. `BEHAVIOR-LIFECYCLE.md` §1 knows the reload of a temporary add-on
  only. Now the call throws `NotModeledError`, and a test of a flow with a reload (`restoreBackup`) launches
  the profile with `temporary: true`, and then `logger.js` prints the log to the console. Measure on the
  harness from §6 or take it as "no event", as with a disable and an enable?
  - Decision: task 6.7. By the Firefox sources (`reload` in `XPIDatabase.sys.mjs`) an installed add-on is
    disabled and enabled on a reload, and this row in §1 is measured: no event. A temporary add-on is
    installed anew, hence its `update`.
- [x] ✅ The first load of a temporary add-on: a comment in
  [background.js:1596](/addon/src/background.js#L1596) knows the event
  `{reason: "install", temporary: true}`, and the table of `BEHAVIOR-LIFECYCLE.md` §1 has no such row. Now
  `launch({temporary: true, installed: {reason: 'install'}})` throws `NotModeledError`. Add a row to §1 by
  the observation of the developer or measure?
  - Decision: task 6.7. The stub gives `{reason: 'install', temporary: true}` by the Firefox sources
    (`onInstalled` in `ext-runtime.js`) and by the comment in `background.js`. No row was added to
    [BEHAVIOR-LIFECYCLE.md](/docs/BEHAVIOR-LIFECYCLE.md): only what is measured is there.
- [ ] ✅ `runtime.getURL` is modeled only for a path without `/` and `.` at its beginning: that is how the
  add-on calls it. What the browser answers to `getURL('/js/x.js')` is not measured, and the comment in
  [listeners.js:46](/addon/src/js/listeners.js#L46) says "joins as it is". Measure in `test-addon` or leave
  the branch "not modeled"?
  - Decision: not measured, the branch "not modeled" is removed, task 9.6. The model
    [runtime.getURL](/browser-stub/browser-stub.js#L1913) is written by `getURL` of `ExtensionChild.sys.mjs`
    of Firefox: the path goes after the root as it is, `./bg.html` too, and one slash at the beginning is
    dropped. The comment of `listeners.js` "joins as it is" is true for `./`, not for `/`; it does not get
    in the way of the code of `listeners.js`, which parses the address through `new URL`.
- [x] ✅ By the Firefox sources the button of the add-on, the commands, the menus and
  `cookies.getAllCookieStores` stand on the tab strip, and the profile has none until group 8: the value of
  the button by the tab is inherited from the window and is dropped by a navigation of the tab, a click on
  the button goes to the active tab of the window in focus, three events carry the object of the tab. Do it
  in group 7 without the strip or move it to group 8?
  - Decision: moved, task 8.7, decision 24 of `design.md`.
- [x] ✅ A notification of `notifications` is shown by the system, and the browser sources do not say two
  things: whether the system closes the notification after a click (then `onClosed` goes after `onClicked`)
  and whether `onClosed` comes when the add-on itself cleared the notification (`clear` or `create` with the
  same id). Now a click gives `onClicked` only, `clear` with a listener of `onClosed` records
  `NotModeledError`, and `create` with the id of a shown notification throws it at once. The add-on does not
  listen to `onClosed` and always calls `clear` before `create`. Measure with a round in `test-addon` (the
  click is MANUAL) or leave it so?
  - Decision: the round `round-43`, tasks 7.6 and 7.7, decision 25 of `design.md`. A review found that for
    Windows the copies of the sources do hold an answer (`ToastNotificationHandler.cpp`: a click and a clear
    by the add-on end the notification), but without two links of the chain.
- [x] ✅ The gesture `profile.user.clickMenu(id, info)` checks the contexts of the item only for a click on a
  bookmark (`info.bookmarkId`). For any other click `info` does not tell where the menu is opened: a click
  on a tab and a click on a page carry the same keys. So a test can click an item with the context `link`
  without a link, and the browser will not show such an item in the menu (`enabledForContext` in
  `ext-menus.js`). Give the gesture a third argument, the list of the contexts of the click (`['tab']`,
  `['link']`, without it — the page), and throw on an item that such a menu does not have?
  - Decision: `clickMenu(id, info, contexts)`, decision 12 of `design.md`, task 7.2.
- [x] ✅ By the sources (`getClickInfo` in `ext-menus.js`) a top-level menu item carries in `menus.onClicked`
  the key `parentMenuItemId` with a number — the id of the hidden item under which the browser keeps the
  items of the add-on. The stub gives `0` for the first such item of the profile. The add-on does not read
  the key. Check in the browser or leave it by the sources?
  - Decision: checked by the sources, the code of the stub does not change. In `ext-menus.js` the hidden
    item is created by `MenuItem` with `isRoot`, its id is the next number of the counter `gNextMenuItemID`:
    the counter starts from 0, is one for the browser and for the hidden items of all the add-ons.
    `menus.removeAll` removes the hidden item, the next one gets the next number.
    [menuRootOf](/browser-stub/browser-stub.js#L3069) does the same with the counter of the profile; that in
    the browser the counter is common to all the add-ons the README says in the list "answers simpler than
    the browser".
- [x] ✅ The file names of a download: the stub takes only what is measured (letters, digits, a space, `.`,
  `-`) and also `_` and `@`, the rest throws `NotModeledError`. Brackets, a comma, `!`, `+` and other things
  the user may write into the path of a backup are not measured. Add such forms to R33.04?
  - Decision: done differently: task 7.8, the names go through a port of `SanitizeFileName` of the Firefox
    sources; the forms of `BEHAVIOR-DOWNLOADS.md` §3 give the measured outcome.
- [ ] [logger.js:304](/addon/src/js/logger.js#L304) puts `window.clearLogs` with the note "for tests". With
  the stub the tests read and clear the log through `Logs` of the same module. Whether this global method is
  needed further is a question of intent, I do not touch it.

Findings of the review of group 7 (the models checked against the Firefox sources of the branch `beta`,
161):

- [x] ✅ Three findings outside group 7: the refusal of a method with `userGesture` outside a gesture goes
  through a trip, although the page makes the check; a call without a required argument falls with a
  `TypeError` from the code of the model in some models and throws `NotModeledError` in others;
  `profile.snapshot()` is promised by decision 14, there is no code.
  - Decision: task 8.8, decision 25 of `design.md`.
- [x] ✅ A context has no `XMLHttpRequest`, and the upload in
  [githubgist.js](/addon/src/js/sync/cloud/githubgist.js) goes through it: a test of the cloud upload falls
  with a `ReferenceError`.
  - Decision: task 11.5; until it, a line in the README "What differs from the browser".
- [x] ✅ The container icon `robot` is only in Firefox 162: in 161 `contextualIdentities.create` with it
  refuses with `Invalid icon robot for container`. The colors in the same model are taken from 161. Remove
  `robot`?
  - Decision: task 7.8, the icon is removed.
- [x] ✅ File names on Windows: the stub took `CON.json`, `nul`, `x.url`, `a.desktop`, `backup 1.2 final`.
  The browser compares a part of the path with its sanitized form (`DownloadPaths.sanitize`), and the
  sanitizing changes the reserved names, the extensions `.url`, `.lnk`, `.local`, `.scf`, `.desktop` and a
  space in the extension of the last part. Add these refusals by the sources or add the forms to R33.04?
  - Decision: task 7.8, [sanitizeFileName](/browser-stub/browser-stub.js#L3416) is a port of the code of the
    browser. The characters are the same on every OS, the device names are on Windows only.
- [x] ✅ `fetch` answered a page that was closed while the handler of `profile.network` was answering. This
  is against the rule "the code of a closed page does not run". Leave the promise hanging, as with a call of
  `browser.*`?
  - Decision: task 7.8, [forOpenPage](/browser-stub/browser-stub.js#L721).
- [x] ✅ The clock was held only by the reading of the body with six methods. `response.clone().json()`, a
  walk over `response.body` and `new Response(stream, response)` did not hold the clock, and `githubgist.js`
  reads a response exactly that way. Wrap the stream of the body itself instead of six methods?
  - Decision: task 7.8, [toPageResponse](/browser-stub/browser-stub.js#L729).
- [x] ✅ An answer of the host over 1 MiB was let through by the stub. Firefox breaks the connection with a
  text about the limit being exceeded (`NativeMessaging.sys.mjs`), and
  [getLastBackupPartByParts](/addon/src/js/host.js#L140) reads the backup in parts because of this limit.
  Refuse with this text or throw `NotModeledError`?
  - Decision: task 7.8, a refusal with the text of the browser by the length of the JSON of the answer; the
    port is broken.
- [x] ✅ A bookmark title longer than 4096 characters is cut by Firefox on a create and an update
  (`DB_TITLE_LENGTH_MAX` in `PlacesUtils.sys.mjs`), the stub kept it whole. Cut it in the model?
  - Decision: task 7.8.
- [x] ✅ A part of the branches named "not modeled" in the README answered silently: any path in `setIcon`;
  the values that the schema of `menus` rejects; the values of the keys of `notifications.create` and an id
  that is not a string; `bookmarks.search` by the stored name of a root folder; `dateGroupModified` of a
  folder and `mime` of a download. Which of them to make throwing?
  - Decision: task 7.8, the first four throw `NotModeledError`. `dateGroupModified`, `mime` and the address
    patterns of menu items stayed in the README list "answers in a simplified way": these are fields of an
    answer, the add-on does not read them.
- [x] ✅ Differences from the sources in `menus`: an item under a disabled parent was clickable; `viewType`
  of a click on a page was `undefined`; the groups of radio items were named only at the level of the
  clicked item.
  - Decision: task 7.8. By `nsContextMenu.sys.mjs` the menu of a page knows the tab, hence `'tab'`. An item
    under a disabled parent is "not modeled": the sources do not say whether its submenu opens.
- [x] ✅ Differences in `downloads`: `cancel` after the bytes came left them; a second download of the same
  name, while the first goes, silently overwrote the first; a download with the answer 404 stays
  `in_progress` for ever.
  - Decision: task 7.8, the first two are "not modeled" at the moment of the call. The third stayed: the
    answer of the handler is not known at the moment of the call, the error is recorded in
    `profile.notModeled`, the README says so.
- [ ] ✅ Two calls of `notifications.create` with one id in a row, while the first notification is not shown,
  leave on the screen a notification that is not in the list of the browser, and `clear` does not clear it
  (`BEHAVIOR-NOTIFICATIONS.md` §7). [notification.js](/addon/src/js/notification.js#L74) calls `clear`
  before `create`, so one call is safe; two calls with one id that interleave give this pair. The add-on has
  one constant id, `cloud-error`. Write it into [BUGS.md](/BUGS.md) or take it as unreachable?
  - Decision: nothing is done here, there is no entry in `BUGS.md`. The case is unreachable: `clear` before
    `create` in `notification.js` stands exactly so that there is no such pair.
- [x] ✅ The spec `test-browser` has no requirement about what lies outside the browser: `profile.network`,
  `profile.host`, `profile.downloadedFiles`. Add a requirement with scenarios or leave them as tools of the
  README?
  - Decision: the requirement "What lies outside the browser answers by the test" of the spec `test-browser`
    with four scenarios, each with a test of its name in
    [browser-stub.test.js](/browser-stub/browser-stub.test.js); task 9.8.
- [x] ✅ The models refer to sources that are not among the copies of `sandbox/browser-stub/firefox/`:
  `Bookmarks.sys.mjs`, `PlacesUtils.sys.mjs`, `ExtensionSettingsStore.sys.mjs`, `Schemas.sys.mjs`,
  `DownloadPaths.sys.mjs`; three files of the copies are empty. The folder stays in the sandbox (task 14.3).
  Download them for the sake of the next groups or leave the references to the names of the files?
  - Decision: downloaded from the branch `beta` (161), task 9.9: the five files named and, for groups 9 and
    10, `Extension.sys.mjs`, `XPIProvider.sys.mjs`, `Tabbrowser.sys.mjs`. The three empty copies are
    deleted: there are no files at these paths in the branch `beta`.

Findings of group 8 (the tab strip, decision 27 of `design.md`):

- [x] ✅ Four orders that are not in the facts were chosen by the Firefox sources, the README forbids a test
  to rely on them: the answer of `tabs.remove` against the events of the window it closed; the answer of
  `windows.create` against the first step of the load and what its tabs report at the answer;
  `windows.onFocusChanged` against the other events of a window; which window gets the focus when the window
  in focus is closed.
  - Decision: measured by the round `round-44`, R44.15–R44.20 (tasks 8.9, 8.10). The facts are
    `BEHAVIOR-REMOVE-TABS.md` §6, `BEHAVIOR-CREATE-TABS.md` §66, §67, the models are brought to them
    (decision 27 of `design.md`).
- [x] ✅ The active tab that has an opener tab is closed: where the focus goes is not measured.
  [CLAUDE.md](/CLAUDE.md) says that Firefox takes the focus to the opener tab, and the expectations of
  R23.04 and R13.04 know only "the next visible one on the right, else on the left". Now such a call is "not
  modeled".
  - Decision: measured by the round `round-44`, R44.07–R44.13, R44.21, R44.22 (tasks 8.9, 8.10). The facts
    are `BEHAVIOR-OPENER.md` §18, `BEHAVIOR-REMOVE-TABS.md` §5, the model is the field `owner` of a tab
    (decision 27 of `design.md`).
- [ ] The stub does not know pages: a tab without a title from the test reports its address as the title,
  there are no `tabs.onUpdated` events about the title and the icon. Does a test need a fixture "what a page
  at an address reports" (the title, the icon), on the model of `profile.network`?
- [x] ✅ Before group 9 the real [tabs.js](/addon/src/js/tabs.js) and [windows.js](/addon/src/js/windows.js)
  do not load under the stub: `listeners.js` at its load subscribes to `tabs.onDetached` and
  `tabs.onAttached`, and the models of these events come with `tabs.move` (task 9.1). This is how the order
  of the groups is meant; an end-to-end test on the real modules of the strip is possible after group 9.
  - Decision: nothing is done here: this is how the order of the groups is meant. The models of
    `tabs.onDetached` and `tabs.onAttached` came with task 9.1.
- [ ] `runtime.openOptionsPage` with the tab strip became "not modeled": where the browser puts the tab of
  the page and which events it sends is not measured. The add-on does not call this method. Not measure
  until the method is needed?
- [x] ✅ A tab created pinned (`tabs.create({pinned: true})`) or muted (`muted: true`) is "not modeled": its
  place in the strip and its events are not measured. The add-on creates pinned tabs
  ([tabs.js](/addon/src/js/tabs.js#L593)), a test of such a path will run into this branch.
  - Decision: measured by the round `round-44`, R44.01–R44.06 (tasks 8.9, 8.10). The facts are
    `BEHAVIOR-CREATE-TABS.md` §64, §65, the model of `tabs.create` is brought to them.
- [x] ✅ A second tab without an index of one opener tab under `relatedAfterCurrent` is "not modeled":
  `BEHAVIOR-CREATE-TABS.md` §14 measured the first one only.
  - Decision: measured in R44.14 of `round-44` (`BEHAVIOR-OPENER.md` §19), the model was made in task 8.10.

Findings of `round-44` (task 8.10):

- [ ] A link that the add-on restores through `tabs.update({openerTabId})` does not lead the focus: after
  such a tab is closed, the neighbour on the right becomes active, not the opener tab (`BEHAVIOR-OPENER.md`
  §18, R44.11, R44.22). A link from `tabs.create` leads the focus until the tab is left.
  [CLAUDE.md](/CLAUDE.md) writes "the focus goes to the opener on close" without this reservation. Make the
  phrase in `CLAUDE.md` precise? The former behavior cannot be brought back through the API.
- [ ] `sequence()` — the lines of the log since the last action, without the time — is now in two classes of
  the harness: [notifications.js](/test-addon/notifications.js) and
  [round-44.js](/test-addon/tests/round-44.js). Move it into the common [test.js](/test-addon/test.js)?
  - Decision: moved, task 9.15.
- [ ] Not measured and left "not modeled": a tab created muted and active or pinned at once; a pinned tab
  with an opener tab or without an index while the active one is pinned; a window created with
  `focused: false` or on a page of another add-on. The code of the add-on has neither `muted` in
  `tabs.create` nor `focused: false` in `windows.create`. Measure when a test of the add-on runs into it?
- [ ] The focus after a tab with a link from `tabs.create` is closed, and the place of the next tab of the
  same opener, are measured for a few paths only (`BEHAVIOR-OPENER.md` §18, §19). If between the link and
  the close another tab was created, closed or pinned in the window, the stub throws `NotModeledError`: what
  the browser does with the link after such actions is not measured. Is this a frequent case for the tests
  of the add-on? Then one more round on these paths is needed.
- [ ] A popup window under the stub opens, closes and takes the focus like a normal one: the events are
  measured on normal windows only (the README names it in the list "answers simpler than the browser"). The
  add-on opens the management page in a popup. Measure the popup separately?
- [x] ✅ Another add-on is disabled or removed while a loaded tab stands on its page: the gesture
  `profile.user.disableExtension` and `removeExtension` throws `NotModeledError`. The browser closes such a
  tab (`BEHAVIOR-CREATE-TABS.md` §48, §49), but the order of its `tabs.onRemoved` against the events of
  `management` is not seen in the log. Measure or choose the order by the sources?
  - Decision: the order is taken by the sources, task 9.7, decision 28 of `design.md`: the tabs are closed
    before the event of `management`, in the order in which their pages were opened. The pages of an add-on
    are closed by its shutdown (`shutdown` in `Extension.sys.mjs`, `page-shutdown` in `ext-browser.js`), and
    the browser reports `onDisabled` and `onUninstalled` after it (`updateAddonDisabledState` in
    `XPIDatabase.sys.mjs`, `uninstallAddon` in `XPIInstall.sys.mjs`). "Not modeled" stayed a loaded tab at
    an address of the add-on that is not a `.html` page, and several tabs one of which is active.
- [ ] The last window of the browser is not closed under the stub: a call that would close it throws
  `NotModeledError`. A test of the close of a window starts with two windows. Is this enough for the tests
  of [windows.js](/addon/src/js/windows.js)?

Findings of group 9 (a move, a hide, a discard, the opener tab, decision 28 of `design.md`):

- [x] ✅ Group 9 left "not modeled" what the facts have no order of events for. Write the round `round-45`
  and bring the models to its facts. What to measure:
  - Decision: the round [round-45.js](/test-addon/tests/round-45.js) is written (task 9.10) and run, task
    9.11 is done, with it task 9.4 is closed. What is ticked below was measured; what is not ticked stayed
    as it is. The facts are `BEHAVIOR-MOVE-TABS.md` §9, §10, `BEHAVIOR-CREATE-TABS.md` §69,
    `BEHAVIOR-OPENER.md` §20, §21; every test of the round has expectations; the models and their tests are
    brought to the facts (decision 28 of `design.md`).
  - [x] `tabs.move` takes the active tab of a window to another window: `tabs.onActivated` of the tab that
    takes the focus against `tabs.onDetached`, `tabs.onAttached` and the answer; a window left without a
    visible tab. In R14.07 and R14.16 such a tab left, but the round did not listen to `tabs.onActivated`.
    - Decision: the tests R45.01–R45.05: an ordinary active tab, a tab with a link from `tabs.create`, a
      list, the only tab of a window, the last visible one next to a hidden one. The model is made for a
      window in focus, `BEHAVIOR-MOVE-TABS.md` §9. "Not modeled" stayed what the round did not measure: a
      window not in focus, several tabs that leave the window without a visible tab, a tab that leaves for a
      window other than the one that was in focus before the closed one.
  - [x] `windows.create({tabId})`: the answer against the events, `windows.onFocusChanged`,
    `tabs.onActivated` in the new and in the old window, an active and an inactive tab.
    `BEHAVIOR-TABGROUPS.md` §17 knows only `tabs.onDetached`, `tabs.onAttached` and `windows.onCreated`.
    Because of this task 9.4 is not wholly closed.
    - Decision: the tests R45.06–R45.08: an inactive, an active and a hidden tab. The model is made,
      `BEHAVIOR-CREATE-TABS.md` §69; the hidden tab — after the repeated runs of R45.08 (the finding about
      R45.08 below).
  - [x] The user drags a tab out into a new window and drags an inactive tab inside the strip (MANUAL):
    rounds 8 and 9 did not listen to `windows.onFocusChanged`, round 8 — to `tabs.onActivated` either. Now
    the gesture `profile.user.moveTab` exists for the active tab only.
    - Decision: the tests R45.11–R45.14, MANUAL: an active and an inactive tab outwards, an inactive and an
      active tab inside the strip. The press activates the tab before the drag, `BEHAVIOR-MOVE-TABS.md` §10.
      The gesture `profile.user.moveTab` works for any visible tab, the new gesture `profile.user.detachTab`
      drags a tab out into a window of its own.
  - [ ] `tabs.discard`: `tabs.onUpdated` against the answer, the active tab, a tab already discarded, a tab
    that is loading. Now the first three are by the Firefox sources.
  - [ ] A pinned tab and a muted tab leave for another window through `tabs.move`; `tabs.move` with pinned
    tabs in the window. Inside a window it is now by the Firefox sources.
  - [x] `tabs.update(tab, {openerTabId: -1})` after the opener tab was closed or left for another window:
    whether `tabs.onUpdated` comes. Now it comes, by the Firefox sources.
    - Decision: the tests R45.09 and R45.10; the second one also measures whether the link comes back to
      life when the opener tab has returned to the window. The event comes, once, and the opener tab that
      returned does not bring the link back to life, `BEHAVIOR-OPENER.md` §20. The model did the same by the
      sources, now it stands on the fact.
- [x] ✅ The comment in [listeners.js:46](/addon/src/js/listeners.js#L46) says that `runtime.getURL` "joins
  as it is". By `getURL` in `ExtensionChild.sys.mjs` this is so for `./bg.html`, and one slash at the
  beginning of the path is dropped by the browser. The code next to it is right in both cases. Make the
  comment precise: `runtime.getURL` does not parse `./` and drops one `/` at the beginning of the path.
  - Decision: the comment is corrected, task 9.12. This is the only edit in `addon/src` in this change, the
    code of the module is not touched; What Changes and Impact are brought to it. In the copies of the
    module in the plugins the former comment stays until the developer copies the module.
- [x] ✅ Rounds 8 and 9 do not listen to all the events of the strip (`WATCH_ALL` in
  [round-08.js](/test-addon/tests/round-08.js) and [round-09.js](/test-addon/tests/round-09.js)): without
  `windows.onFocusChanged`, round 8 without `tabs.onActivated`. So their logs do not say that these events
  were absent. Add both events to `WATCH_ALL` and rerun the rounds together with `round-45`.
  - Decision: the events are added to `WATCH_ALL` of both rounds, task 9.13. The rounds are run, the new
    logs are added to `BEHAVIOR-TABGROUPS.md` §13, §16, §17, §18 (task 9.11): the press activates the tab
    before the drag; a tab the user dragged to another window arrives there active; a new and a restored
    window take the focus through "no window".

Findings of `round-45` and of the new logs of rounds 8 and 9 (task 9.11):

- [x] ✅ A move through `tabs.move` of the last visible tab of a window closes the window together with the
  hidden tabs, that is, with the tabs of unloaded groups, and the close comes after the answer of the call
  (`BEHAVIOR-MOVE-TABS.md` §9, R45.05). It is written down in "Implications for STG code"; whether any path
  of the add-on leads to such a move I did not check. Check the paths of `Tabs.move` between windows and, if
  there is a path, write it into [BUGS.md](/BUGS.md).
  - Decision: task 9.14. Only `Tabs.moveNative` with the key `windowId` moves tabs between windows: that is
    how `Tabs.move` and `Tabs.moveToWindow` call it. Paths are found, entry 54 in [BUGS.md](/BUGS.md):
    - `Tabs.move` calls [activateOutside](/addon/src/js/tabs.js#L1793) before the move: in a window the
      active tab leaves, another visible tab becomes active or a temporary one is created. There is one gap:
      two moves at the same time take one tab each of the two visible tabs of the window;
    - [Tabs.moveToWindow](/addon/src/js/tabs.js#L1443) has no check. Its calls in
      [Groups.apply](/addon/src/js/groups.js#L110), [runGrandRestore](/addon/src/js/windows.js#L336) and
      [initializeGroups](/addon/src/js/windows.js#L886) stand on the rule "a tab of an unloaded group is
      hidden, a tab of a loaded one lies in the window of its group" (`DESIGN-GROUPS.md` §3). A window
      closes where the rule is broken: a tab was dragged past the handler `onAttached`, one group is being
      loaded into two windows at once, the browser refused to hide the active tab;
    - entry 55 there: a window closed before `addEvents` does not get into `tabsToRestore`, and on the path
      through `initializeGroups` the tabs of such a window do not come back.
- [x] ✅ R45.08, a window out of a hidden tab: the only run reported, before "no window", one more
  `windows.onFocusChanged` of the window of the scene, which is not in R45.06 and R45.07. So a hidden tab in
  `windows.create({tabId})` stayed "not modeled", and the expectation of R45.08 does not compare the line of
  the focus. Run `T.start('round-45:R45.08')` two more times and bring the doc, the expectation and the
  model to what repeats.
  - Decision: run two more times, all three runs gave the same: before "no window" the window of the scene
    reports its focus once more. Written into `BEHAVIOR-CREATE-TABS.md` §69, the expectation of R45.08
    compares the whole log, `windows.create({tabId})` of a hidden tab is modeled, the branch "not modeled"
    is removed.
- [x] ✅ R45.10 in the first run did not listen to `windows.onFocusChanged` and `tabs.onActivated`, so it
  does not say that an inactive tab leaving for another window does not send these events. The stub does not
  send them. The test now listens to both events, its expectations wait for a log without them. Run
  `T.start('round-45:R45.10')` and write the fact into `BEHAVIOR-MOVE-TABS.md` §9.
  - Decision: run, there are no focus events. The fact is written into `BEHAVIOR-MOVE-TABS.md` §9, the model
    did not change.
- [x] ✅ The new facts of rounds 8 and 9 about the order of the events are written down without an
  expectation in the rounds themselves: their classes have no `sequence()`, the lines of the log since the
  last action. The same facts without native groups have expectations, in R45.11–R45.13. Move `sequence()`
  into `Test` ([test.js](/test-addon/test.js)), remove its copies from [strip.js](/test-addon/strip.js) and
  [notifications.js](/test-addon/notifications.js) and add expectations to R8.01–R8.03, R8.09 and
  R9.01–R9.05.
  - Decision: task 9.15:
    - `sequence()` lives in `Test`, the line is the same for all the classes: `<event>  <text>`, two spaces,
      as in the log of the report. So in the expectations of `round-43` a second space stands after the name
      of the line, the expectations themselves are the same. The expectations of rounds 8 and 9 compare the
      log without the lines of `windows.onFocusChanged` and, separately, the two lines with which a new
      window takes the focus;
    - a log of its test in the doc exists for R8.01, R8.09, R9.01, R9.03, R9.04 and R9.05: their
      expectations compare the log whole. R8.02, R8.03 and R9.02 have none, their expectations compare what
      §13 and §17 say about them: R8.02 and R8.03 — the events of the tabs, R9.02 — the window and the moves
      of the members in order, and `tabGroups.onMoved` and `tabs.onRemoved` of the first tab of the window
      without an order between them;
    - so that the log repeats, R8.09 asks to drop the tab after the tab `target`, the group in R9.01 and
      R9.02 gets the color `blue` explicitly, and the questions of the tests with an expectation on the log
      ask not to touch anything else: the log holds the events of all the windows;
    - the line of the action in the classes without a table (`downloads.js`, `errors.js`, `storage.js`,
      `notifications.js`, `round-42.js`) is written before the action, and `sequence()` of all of them
      starts after it.
- [ ] After `round-45` the move of a tab between windows still has "not modeled" parts: the active tab
  leaves a window not in focus; a window stays without a visible tab because of several tabs, or the tab
  leaves for a window other than the one that was in focus before it. Measure when a test of the add-on runs
  into it.

Findings of group 10 (native groups, decision 29 of `design.md`):

- [ ] ✅ Group 10 left "not modeled" or took by the Firefox sources what `BEHAVIOR-TABGROUPS.md` has no
  events for, or not their order. Write the round `round-46` and bring the models to its facts? What to
  measure:
  - Decision: the round [round-46.js](/test-addon/tests/round-46.js) is written (task 10.6) and run, task
    10.7 is done. The facts are `BEHAVIOR-TABGROUPS.md` §3, §13, §14, §17, §27–§37, each has an expectation
    in its test; the models of the stub stand on them. The logs R8.02, R8.04, R8.05, R8.06 and R9.02 were
    run anew by the developer, they are in §13, §14, §17; no new tests are needed for them. Not measured are
    a tab dropped onto the edge of a group, and a drag of a group that is collapsed, has a hidden tab or
    goes over hidden tabs: in the first case the place in pixels decides the outcome, the rest the add-on
    does not do — these are gestures of the user over a state foreign to the add-on; they stay "not
    modeled". Which test measures what:
    - `tabs.group` in a window not in focus — R46.09;
    - `tabs.create` with an opener tab in a group — R46.10, R46.11;
    - a window closed with a group — R46.19, R46.20, with two orders of the subscription;
    - the last tabs of a group — R46.14–R46.18, the user closed the last one — R46.26;
    - `tabs.ungroup` — R46.02, R46.03;
    - `tabGroups.update` and `tabGroups.move` — R46.05–R46.08;
    - the events against the answer — the line "resolved" in every test, separately R46.01;
    - a collapsed group — R46.12, R46.13;
    - `tabs.group` of a pinned tab, of tabs of another group, of a tab of another window — R46.21–R46.23;
    - several groups without tabs from one call — R46.04, R46.18;
    - a tab closed by the user that is still in the strip — R46.27;
    - a mixed move with the active tab — R46.24;
    - "Move Group to New Window" with the active tab — R46.28.
  - [ ] ✅ `tabs.group` with `groupId` without `createProperties`, when the group stands in a window not in
    focus and the call comes from the background. By `group` in `ext-tabs.js` the browser then sends every
    tab to the end of the group, the one right before the group too. That is how the add-on calls a join:
    [group](/addon/src/js/tabs.js#L1862) with `joinLiveGroupId` passes no window, and
    [DESIGN-SUB-GROUPS.md](/docs/DESIGN-SUB-GROUPS.md) §7 expects that such a tab joins the group in place
    (§23, R26.05 is measured in a window in focus).
    - Decision: measured, R46.09 (§29). A tab right before the group of a window not in focus goes to the
      end of the group; with `createProperties: {windowId}` next to `groupId` it joins in place. The model
      is [tabs.group](/browser-stub/browser-stub.js#L6285). The defect of the add-on is written into
      [BUGS.md](/BUGS.md), entry 56; the code of the add-on is not touched.
  - [ ] ✅ `tabs.create` with `openerTabId`, when the opener tab is in a group. By `addTab` and
    `#insertTabAtIndex` in `Tabbrowser.sys.mjs` the new tab joins the group of the opener at any index: if a
    tab of another group or a tab without a group stands at the index, the new one goes to the end of the
    group of the opener. The add-on creates tabs with `openerTabId` and with an index.
    - Decision: measured, R46.10 and R46.11 (§30), the model is
      [newTabPlaceOf](/browser-stub/browser-stub.js#L5799). There is no entry in `BUGS.md`. With
      `openerTabId` the add-on creates a tab in one place,
      [openInTemporaryContainer](/addon/src/js/menus-tab.js#L230), and without an index: the copy goes next
      to the original and into its group. `createMultiple` and `recreate` create a tab without an opener and
      set the link later, through `tabs.update`: the index is decided there by the rule of §7.
  - [ ] ✅ A window closes with a group: where `tabGroups.onRemoved` with `isWindowClosing` stands among
    `tabs.onRemoved` and `windows.onRemoved`. Now the profile records `NotModeledError` when the add-on
    listens to `tabGroups.onRemoved`, and [sub-groups.js](/addon/src/js/sub-groups.js) always listens to it:
    a test that closes a window with a group will get this error.
    - Decision: measured, R46.19 and R46.20 (§34): the event stands next to `windows.onRemoved`, on the side
      on which the add-on added its listener. The model is
      [closeWindow](/browser-stub/browser-stub.js#L5214) and
      [isGroupEndToldFirst](/browser-stub/browser-stub.js#L4736). The record of `NotModeledError` stayed for
      one case: the listeners of the two events are added alternately or in a different order in two pages.
  - [ ] ✅ The last tabs of a group: they leave for another window (`tabs.move`, `windows.create({tabId})`,
    dragged out by the user); they are closed together with other tabs or with the active tab of the window
    among them; the user closes the last tab of a group or drags it out of the group (R8.02 recorded the
    events of tabs only).
    - Decision: measured: R46.14, R46.15 (§32), R46.16–R46.18, R46.26 (§33), R8.02 (§13). The models are
      [adoptTab](/browser-stub/browser-stub.js#L5431), [detachTab](/browser-stub/browser-stub.js#L5662),
      [removeTabs](/browser-stub/browser-stub.js#L5290), [removeTab](/browser-stub/browser-stub.js#L5250).
      "Not modeled" stayed the combinations the round did not measure: the last tabs of a group leave a
      window together with its active tab; whole groups are closed in several windows, or together with an
      active tab of a window that is not in the only such group; the user dragged the last tab of a group
      out of the window.
  - [ ] ✅ `tabs.ungroup`: a list not in the order of the strip; the first tab of a group alone and together
    with a tab from the middle. Now by `ungroup` in `ext-tabs.js`.
    - Decision: measured, R46.02 and R46.03 (§3): the sources were confirmed, the model did not change.
  - [ ] ✅ `tabGroups.move` in its window and to another window; `tabGroups.update` of several properties at
    once: how many `tabGroups.onUpdated` and in what order. Now the move in its window and `update` are
    written by the sources, the move to another window is "not modeled".
    - Decision: measured, R46.05–R46.08 (§27, §28). The move to another window is modeled:
      [adoptTabGroup](/browser-stub/browser-stub.js#L6574) and
      [tabGroups.move](/browser-stub/browser-stub.js#L6591).
  - [ ] ✅ Where the events of `tabs.group`, `tabs.ungroup`, `tabGroups.update`, `tabGroups.move` stand
    against the answer of the call. Now before the answer.
    - Decision: measured: before the answer, in all the tests of the round (§27, §28). The line about it is
      removed from the simplifications of the README.
  - [ ] ✅ A tab is born in a collapsed group (`tabs.create` with an index inside it, a tab from another
    window): the group expands, by `#insertTabAtIndex`.
    - Decision: measured, R46.12 and R46.13 (§31): the group expands and reports it first.
  - [ ] ✅ `tabs.group` of a pinned tab, of a tab of another group, of a tab of another window.
    - Decision: measured, R46.21–R46.23 (§35), the model is
      [tabs.group](/browser-stub/browser-stub.js#L6285).
  - [ ] ✅ Gestures: a tab dropped onto the edge of a group; a drag of a collapsed group, of a group with a
    hidden tab or with the active tab of the window, of a group over hidden tabs; the order of
    `tabs.onMoved` of the tabs of a group on a drag (R8.04 did not record it, now by the sources); "Move
    Group to New Window" for a group with a hidden tab (R9.02 did not record the order) and with the active
    tab of the window.
    - Decision: the order of a drag of a group is recorded, R8.04 (§14). "Move Group to New Window" is
      modeled for a group with a hidden tab, R9.02, and with the active tab of the window, R46.28 (§17):
      [moveGroupToNewWindow](/browser-stub/browser-stub.js#L7535). The rest of the item stayed "not
      modeled", as decided above.
  - [ ] ✅ One call left two groups without tabs: the order of their `tabGroups.onRemoved`. Now by the order
    of the creation of the groups, by `nsDOMMutationObserver.cpp`.
    - Decision: measured, R46.04 and R46.18 (§27, §33): the order of the creation of the groups.
  - [ ] ✅ The user closed a tab of a group, and while it leaves the strip, the other tabs of the group left
    it: when the group reports `tabGroups.onRemoved`. Now the profile records `NotModeledError`.
    - Decision: measured, R46.27 (§33): when the closed tab has left the strip. The record of
      `NotModeledError` is removed, the group reports the event.
  - [ ] ✅ The active tab of a window moves to a window with a group in one call with a tab of that window
    which changes its group by that: what comes first.
    - Decision: measured, R46.24 (§36): first `tabs.onActivated` of the window without the active tab, then
      `tabs.onUpdated` with the group.
- [ ] ✅ [BEHAVIOR-TABGROUPS.md](/docs/BEHAVIOR-TABGROUPS.md) §3 says more about `tabs.ungroup` than R2.11
  measured: "the array order is preserved" and "moved to the position immediately after the group's last
  remaining member". The test gave a list in the order of the strip and tabs from the middle of a group. By
  `ungroup` in `ext-tabs.js` the tabs leave in the order of the strip, and the first tab of a group stays
  before the group, in place. The stub goes by the sources. Narrow the wording of §3 to what is measured now
  or after the round?
  - Decision: done after the round, task 10.7. §3 says "in the order of the strip" and "the first tab of a
    group stays before the group", with the tables and the logs of R46.02 and R46.03.
- [ ] ✅ There are facts, there are no gestures in `profile.user`: the items of the header menu "Ungroup" and
  "Delete group" (§13, R8.05, R8.06; the order of the tabs in their events is not recorded) and a drag of a
  tab to another window (§16, R8.09). Add the gestures when a test of the add-on asks for them?
  - Decision: the gestures of the two menu items are done, task 10.7:
    [ungroupTabs](/browser-stub/browser-stub.js#L7502) and
    [deleteGroup](/browser-stub/browser-stub.js#L7516), by the logs R8.05 and R8.06 (§13): the user can
    ungroup and delete a group at any moment, and the mirror of the add-on answers to it. There is no
    gesture "a tab was dragged to another window": in the log R8.09 the lines of the focus from the walk of
    the user between the windows cannot be told from the lines of the drag itself (decision 29 of
    `design.md`).
- [ ] ✅ `launch` has no key to seed a native group: a test makes a group with a call of `tabs.group`, like
  the harness. For a test of the start of the add-on with groups that survived a restart (§6) a key would be
  more convenient. Add the key `group` to a seeded tab together with `profile.restart()` in group 11?
  - Decision: added now, task 10.8: the key `group` of a tab, the key `groups` of a window and
    `profile.tabGroup(name)` (decision 13 of `design.md`).
- [ ] ✅ By the sources the browser sends `tabs.onUpdated` through a promise, and `tabs.onMoved` at once
  (decision 29). Then in one `tabs.update({muted: true, pinned: true})` the `tabs.onMoved` of the pin comes
  before `{mutedInfo}`, and [tabs.update](/browser-stub/browser-stub.js#L5970) sends the events in the order
  of the steps of `ext-tabs.js`: first the sound. There is no fact for such a call. Make it "not modeled" or
  measure it in the same round?
  - Decision: measured, R46.25 (`BEHAVIOR-TABGROUPS.md` §37), task 10.7: `tabs.onMoved` of the pin comes
    first. The model is [setPinned](/browser-stub/browser-stub.js#L5400). "Not modeled" stayed a tab of a
    group that such a call pins.
- [ ] ✅ The logs R46.16, R46.17 and R46.25 showed a line `windows.onFocusChanged` of the window of the
  scene. The window was in focus and stayed in focus, and its active tab was closed or changed by a call of
  `tabs.update`. The fact already knows the same event for a move of the active tab to another window
  (`BEHAVIOR-MOVE-TABS.md` §9), and there it comes now before `tabs.onActivated`, now after it. The stub
  reports it on a move only: [removeTabs](/browser-stub/browser-stub.js#L5290) and
  [tabs.update](/browser-stub/browser-stub.js#L6067) are silent about it. Rounds 23 and 44, by which these
  models are made, did not listen to `windows.onFocusChanged`. Measure with a small separate round and add
  the event to the models?
  - Decision: the round [round-47.js](/test-addon/tests/round-47.js) is run, tasks 10.9 and 10.10. A window
    does not report the focus on every change of the active tab: a listener that was just added gets the
    window in focus on the very first focus event in the browser, and after that only a real change of the
    focus (`onFocusChanged` in `ext-windows.js`: every listener has its own variable
    `lastOnFocusChangedWindowId`, empty at first). In a window in focus the line came on the first call and
    on the call after the new subscription, between them there is none; in a window not in focus there is
    none at all. The fact is `BEHAVIOR-CREATE-TABS.md` §70, with expectations in R47.01 and R47.02;
    corrected are `BEHAVIOR-MOVE-TABS.md` §9, `BEHAVIOR-CREATE-TABS.md` §69 and the introduction to §27 of
    `BEHAVIOR-TABGROUPS.md`. [moveTabs](/browser-stub/browser-stub.js#L5580) and
    [detachTab](/browser-stub/browser-stub.js#L5662) do not send the line any more. Tests for `tabs.create`
    and for a close of a tab by the user are not needed: the event does not depend on what changed the
    active tab.
- [ ] The one-time event of a fresh listener (`BEHAVIOR-CREATE-TABS.md` §70) is not sent by the stub. The
  add-on subscribes to `windows.onFocusChanged` at its start, in [windows.js](/addon/src/js/windows.js) and
  [menus-tab.js](/addon/src/js/menus-tab.js). In the browser each of its listeners gets the id of the window
  in focus once, at the first change of the active tab, although the focus did not change. Model it?
  - Proposal: not for now. The event carries a window that is in focus anyway, it tells the handler what the
    handler already knows. The model will need a memory for every listener, and the stub sends an event to
    all the listeners at once. Come back when a test of the add-on runs into this event; until then a line
    in the README of the stub, the section "What differs from the browser".

Findings of group 11 (requests, a restore, a restart, decision 30 of `design.md`):

- [ ] ✅ Task 11.1 names `BEHAVIOR-LISTENERS.md` §7, §8, §14 — `webRequest.onAuthRequired`. It is not done,
  and so task 11.1 is not ticked. A 401 challenge needs the answer of a server, and the stub does not know
  the page of a tab: its request always ends with `webRequest.onCompleted` with the status 200. For the same
  reason `webRequest.onHeadersReceived` and `onResponseStarted` have no model. The add-on listens to
  `webRequest.onBeforeRequest` only. The ways:
  - the request of a tab goes to the handler of `profile.network`, when there is one for the address: the
    status, the headers, the 401 challenge and a redirect of the server (`BEHAVIOR-CREATE-TABS.md` §25) are
    taken from its answer;
  - leave the three events "not modeled" and narrow the text of task 11.1 to §5, §6, §12.
    - Decision: done so, task 11.1 is narrowed and ticked. This is forced behavior: the stub does not know
      the page of a tab and the answer of a server, its request always ends with `webRequest.onCompleted`
      with the status 200, and there is nowhere to take a 401 challenge, the headers of an answer and the
      start of an answer from. The three events stand in the coverage table of the README as "not modeled"
      with this reason; decision 30 of `design.md`.
- [ ] ✅ What in `webRequest` is taken by the Firefox sources and not by a fact:
  - a cancelled load: the tab reports `{status: complete}` at its former address (`onStateChange` in
    `ext-tabs-base.js`). The test of the path of the add-on "the request is cancelled, the tab is recreated"
    stands on it;
  - `originUrl` of a request is the page of the add-on that called `tabs.create` or `tabs.update`; by it
    [onBeforeTabRequest](/addon/src/background.js#L104) recognises its own tabs and the tabs of another
    add-on;
  - the place of a request against `{status: loading}` in `tabs.update`, `windows.create`, a restored tab
    and a discarded tab that was activated: measured for `tabs.create` only (R21.01, R21.02);
  - `requestId` of a redirect a listener made; the requests of a page in reader mode.

  Write the round `round-48` for these four things?
  - Decision: there is no round, the models stay by the Firefox sources. A cancelled load (`onStateChange`
    in `ext-tabs-base.js`), `originUrl` (`GetOriginURI` in `ChannelWrapper.cpp`) and `requestId` of a
    redirect of a listener (the same channel, `WebRequest.sys.mjs`) are set by the sources without a choice.
    The place of a request against `{status: loading}` in the other loads stands as in the measured
    `tabs.create`: the README names it in the simplifications, no test stands on it. The requests of a page
    in reader mode are "not modeled".
- [ ] ✅ By the sources (`onDisable` in `ext-tabs.js`) a disable of an add-on shows all the tabs it hid. A
  reload of an installed add-on is a disable and an enable (`reload` in `XPIDatabase.sys.mjs`), so
  `runtime.reload()` of the user shows the hidden tabs too, and of a temporary add-on does not. The stub
  does so now. All the measured reloads (`BEHAVIOR-LIFECYCLE.md` §9, §10) are of a temporary add-on. The
  add-on calls `runtime.reload()` after a restore of a backup, and `initializeGroups` at the start must hide
  the tabs of the unloaded groups again. Measure on the harness from §6 (an installed add-on: hide a tab,
  `runtime.reload()`, disable and enable)?
  - Decision: the model stays by the sources, [showTabsHiddenBy](/browser-stub/browser-stub.js#L2257); the
    README names it in the simplifications. Checked by the word of the developer: STG installed in a profile
    showed all the hidden tabs after `runtime.reload()` from the console; a temporary add-on on a reload did
    not show them. There is no test, by the decision of the developer: the harness can be installed into a
    profile, as for R28.13, but the test is not needed.
- [ ] ✅ The add-on calls neither `sessions.getRecentlyClosed`, nor `sessions.restore`, nor
  `forgetClosedTab`, nor `forgetClosedWindow`: a restored window comes to it from the user only
  (Ctrl+Shift+N, `BEHAVIOR-TABGROUPS.md` §18, R9.04). The model of the window is ready,
  [reopenWindow](/browser-stub/browser-stub.js#L7353). Add the gesture `profile.user.restoreClosedWindow()`
  on it? For a tab (Ctrl+Shift+T) the gesture is not measured, only a call of the API is (R18.02).
  - Decision: the gesture is done, task 11.6: [restoreClosedWindow](/browser-stub/browser-stub.js#L8331) on
    [reopenWindow](/browser-stub/browser-stub.js#L7409), the test R9.04 repeats the log with the gesture.
    There is no gesture for a tab: the gesture is not measured, and there is no gesture without a fact
    (decision 12 of `design.md`).
- [ ] ✅ In `sessions.restore` these are not measured and are taken by the sources or carried over: the place
  of the answer against the events; the address with which one restored tab is born; whether the session
  store keeps a tab that has never loaded a page. After such a tab is closed, the methods of the list throw
  `NotModeledError`. The add-on creates discarded tabs all the time, but does not read the list. Measure
  when needed?
  - Decision: stays as it is. The place of the answer is by `createSession` in `ext-sessions.js`, the
    address of one tab at its birth is carried over from the active tab of a restored window
    (`BEHAVIOR-CREATE-TABS.md` §28); the README names both in the simplifications. A tab that has never
    loaded a page stays "not modeled": after it is closed the profile sets `sessionDoubt`, and the methods
    of the list throw `NotModeledError`; a test that does not read `sessions` does not see it.
- [ ] ✅ `profile.restart()`: not measured are the order of the close of the windows (one run of R19.01), a
  popup window, the sound of the tabs, the window in focus after the start. `runtime.onStartup` after a
  start of the browser is measured (`BEHAVIOR-CREATE-TABS.md` §55), but the event has no model: the add-on
  does not listen to it. Add a model of `runtime.onStartup` for completeness?
  - Decision: the model of `runtime.onStartup` is done, task 11.7: the event goes to the background that
    starts together with the browser — after `profile.restart()` and the first background of an installed
    add-on, when `launch` does not name `installed` ([background](/browser-stub/browser-stub.js#L1345)). The
    order of the close of the windows, the sound of the tabs and the window in focus after the start stay as
    they are, the README names them in the simplifications; a restart with a popup window is "not modeled".
- [ ] ✅ [githubgist.js](/addon/src/js/sync/cloud/githubgist.js#L409) after an upload itself creates
  `new Response(xhr.responseText, …)` and reads its `json()`. This is real asynchronous work outside the
  stub, the clock does not hold it: a timer of the add-on can fire before the add-on has read such an
  answer. `Response` is not among the names of a context. The test of the upload passes; the order "a timer
  against the reading" in this place is not guaranteed. Bring `Response` into the names of a context?
  - Decision: no, this is forced behavior. The clock holds only the work the stub itself gave to a context;
    to put every built-in object with an asynchronous reading (`Response`, `Blob`) on the clock is work
    without an end. In Node 26.13 the reading of a body that lies in memory (`new Response(text).json()`,
    `blob.text()`) ends on promises, before the next entry of the clock; Node does not promise it. A line in
    the README, the section "What differs from the browser".

Findings of the switch to the new `openspec/config.yaml`:

- [x] ✅ The rule of specs of the new config: every input a requirement reads has a scenario for its
  malformed form. In the spec `test-browser` only four inputs have such scenarios: an unknown key of
  `launch`, a name that is not of `browser` in `profile.handle`, an import into a closed context, `fetch`
  without a handler. The other malformed inputs are already refused by the stub, and the tests of the
  section "Beyond the scenarios" in [browser-stub.test.js](/browser-stub/browser-stub.test.js) check them,
  but they have no scenario in the spec:
  - `context.import` with an address without `/` at the beginning and with a fragment;
  - `addon.open` of a file that does not exist, and a second `addon.background()`;
  - a second model of the same name in `profile.handle`;
  - `profile.fail` for an event and with an unknown key;
  - `profile.wait` with an unknown part of a duration;
  - `profile.user.grantPermission` with a permission that is not of `optional_permissions`;
  - `profile.user.disableExtension` with an add-on that the profile does not have (`profile.extension(id)`
    refuses it the same way);
  - `profile.user.clickNotification` with an id under which there is no shown notification.

  `profile.calls(name)` has no check of the name: a name with a typo silently gives an empty list
  ([calls](/browser-stub/browser-stub.js#L8725)). Make it a new task of group 12: scenarios for malformed
  input in the requirements that read these inputs, a check of the name in `profile.calls` and a test with
  the name of each new scenario.
  - Decision: done differently: the form of an input is checked once, at the entry. The arguments of
    `browser.*` are checked by a module against the schemas of Firefox (group 12, decision 31 of
    `design.md`), the arguments of the tools by one table `TOOL_RULES` (group 13, decision 32), with it
    comes the check of the name in `profile.calls` too. The spec has the scenarios "An argument the schema
    refuses with no measured text", "An argument the browser accepts and the model does not know" and the
    table of the scenario "A tool called with arguments of a wrong form". Groups 12 and 13 do not only add:
    they remove the checks that the tasks of groups 7–11 gave. So the developer decided.
- [ ] By the new config these stayed in their former shape in the change:
  - the files of the repository (`BEHAVIOR-*.md` and others) are named in backticks in all the artifacts and
    not with a link;
  - `TODO.md` and `BUGS.md`, which git does not track, stand as links;
  - the findings carried out are marked `- [ ] ✅`, and the findings by which nothing was done — with ✅;
  - the checks of the developer at the end of groups 1–11 are written as a paragraph and not as a list item;
  - the steps of the developer in the finished tasks stand without the mark `(manual)`.

  Bring this to the new config.
  - Decision: nothing is done. The developer moves the change to the new config at a small cost, only what
    gets in the way of the archive; `openspec validate browser-stub --type change --strict` passes.
- [x] ✅ The model of `tabs.query` accepts the key `attention` (it is in `TAB_QUERY_KEYS` of
  [browser-stub.js](/browser-stub/browser-stub.js)), but does not filter by it:
  `tabs.query({attention: true})` gives all the tabs, like a query without the key. It was so before groups
  12–14 too. The add-on does not pass this key. Remove `attention` from `TAB_QUERY_KEYS`, so that such a
  query is "not modeled": the stub does not know what a tab reports about attention.
  - Decision: `attention` is removed from `TAB_QUERY_KEYS`, a query with it is "not modeled"; the check is
    in the test `tabs.query: the filters the add-on uses…` of
    [browser-stub.test.js](/browser-stub/browser-stub.test.js).

Findings of the review of the stub (the tasks of group 15, decision 33 of `design.md`); the test of each is
in [browser-stub.test.js](/browser-stub/browser-stub.test.js): a rule that became a scenario of the spec is
in the block of its requirement (task 15.11), the rest are in the section "Beyond the scenarios":

- [x] ✅ A rejected promise of a page without a handler went to Node and failed the test: the event
  `unhandledrejection` of the window did not come. [logger.js](/addon/src/js/logger.js#L343) listens to it,
  [listeners.js](/addon/src/js/listeners.js) counts on it (`DESIGN-LISTENERS.md` §2), and a test could not
  take such an error. Send the rejection to the window of the page?
  - Decision: task 15.1. The code of a context runs in its asynchronous context of Node, by it a rejection
    finds its window; a rejection nobody prevented lies in `context.uncaught`; a rejection of the test
    itself and a rejection of a context closed by that time go to `node:test`.
- [x] ✅ An event, a message and a port were got by a page opened after the sending: the stub took the
  receivers at the moment of the delivery. In the browser a page loads for tens of milliseconds and an event
  on its way for less than one, and a message without a receiver refuses with "Receiving end does not
  exist". Take the receivers at the moment of the sending?
  - Decision: task 15.2, as in `BroadcastChannel`; the label of the start `run` is removed as unneeded.
- [x] ✅ A repeated `addListener` of the same function changed its filter, and Firefox skips the second call
  (`ProxyAPIImplementation.addListener` in `ExtensionChild.sys.mjs`). Keep the arguments of the first one?
  - Decision: task 15.3.
- [x] ✅ An asynchronous method with a callback returned a promise and did not call the callback. Firefox
  returns `undefined` and calls the callback, on a refusal with `runtime.lastError` (`wrapPromise` in
  `ExtensionCommon.sys.mjs`). The add-on does not call that way. Repeat Firefox?
  - Decision: task 15.4, by the Firefox sources.
- [x] ✅ The schema read a getter property of an argument object, and Firefox does not see it:
  `ChromeUtils.shallowClone` takes only the properties with a value. `tabs.query({get active() {…}})` in the
  browser gives all the tabs. Skip a getter?
  - Decision: task 15.5; a `Proxy` in an argument is "not modeled": the text of the refusal of Firefox on a
    page is not recorded.
- [x] ✅ `menus.update` with `onclick` fell with a `DataCloneError` at the copy of the arguments, without
  reaching the branch of the model "not modeled". Make any value that the structured clone does not copy
  "not modeled"?
  - Decision: task 15.6: a page of the API can take such a value off itself (`child-ext-menus.js`),
    otherwise the copy refuses, and what the method does is not modeled.
- [x] ✅ `profile.calls` of a synchronous method kept a live object of the page, and the README promises the
  arguments as they were passed. Keep a copy?
  - Decision: task 15.6, a copy with the functions as they are.
- [x] ✅ The listeners of one end of a port got a copy of the message each, in Firefox all of them have one
  object (`Port.recvPortMessage` in `ExtensionChild.sys.mjs`). Give one?
  - Decision: task 15.7.
- [x] ✅ A content script got `storage.onChanged` of the area `session`, and Firefox does not send it there
  (`onChanged` in `parent/ext-storage.js`, "Session storage is not exposed to content scripts"). Not send
  it?
  - Decision: task 15.7.
- [x] ✅ `runtime.getManifest()` gives only the keys of the file, and `BEHAVIOR-API.md` §5 says: the answer
  has every key of the schema, `null` or the value of the schema where the file has none. The add-on reads
  only the keys that are in the file.
  - [ ] Normalize the manifest with the ported schemas, like `Extension.sys.mjs`: this needs the
    postprocessors of the manifest and a check of the keys of commands, which the port cannot do.
  - [x] (recommended) For now name it in the README, in the list "answers simpler than the browser".
    - Decision: task 15.9, a line of the README; the normalization is the next finding.
- [x] ✅ A pinned tab the user closed stayed in the strip for 110 ms. By `removeTab` in `Tabbrowser.sys.mjs`
  there is no close animation for a pinned tab, with vertical tabs and while three tabs of the window play
  theirs, and such a tab leaves at once; 110 ms are measured for an unpinned one. Take it away at once?
  - Decision: task 15.8; the last tab of a native group without the animation and "Delete group" without the
    animation are "not modeled": where `tabGroups.onRemoved` stands then is not measured.
- [x] ✅ `profile.user.moveTab` dropped a tab onto the place of a tab that is closing, and next to it: there
  is no fact. Make it "not modeled"?
  - Decision: task 15.8: the place of a closing tab is an error of the test, being next to it is "not
    modeled".
- [x] ✅ `windows.create({url: []})` fell with a `TypeError` from the code of the model: the schema accepts
  an empty list, there is no fact. Make it "not modeled"?
  - Decision: task 15.8.
- [x] ✅ A group of a window that was brought back with Ctrl+Shift+N counted as older than the groups made
  before the return, and one call that left it and another one without tabs reported about it first. A move
  of a group to another window and a restart count the group as new (every group has its own
  `MutationObserver`, `tabgroup.mjs`). Count it as new too?
  - Decision: task 15.8, one line in [reopenWindow](/browser-stub/browser-stub.js#L7461).
- [x] ✅ `profile.user.renameGroup` cut a name in the middle of a character: a group with the name `W😀` got
  `'W\ud83d'`. Type the name by the characters that a reader sees?
  - Decision: task 15.8, `Intl.Segmenter`.
- [x] ✅ Normalize `runtime.getManifest()` with the ported schemas, like the browser (`normalizeManifest` in
  `Extension.sys.mjs`): then both the whole addresses and the translation of `__MSG_…__` would be given by
  the schema itself, and not by the hand-made [readManifest](/browser-stub/browser-stub.js#L1434) and
  `localizeManifest`. For this the port must know the postprocessors of the manifest
  (`incognitoSplitUnsupportedAndFallback` and others) and the check of the keys of a command
  (`ShortcutUtils.validate`, whose source is not among the copies). Do it as a separate task?
  - Decision: task 15.10. The manifest is normalized by the schema, the edits of `parseManifest` are ported,
    the hand-made code is removed; `ShortcutUtils.sys.mjs` is taken from the tag `FIREFOX_160_0_RELEASE`
    into `sandbox/browser-stub/firefox/`.

Findings of the review of the code after group 15: crutches, doubles, weak places, optimizations. They do
not change the behavior of the browser in the models; where the code differs from its own source, the
finding says so.

The engine: the clock, the handlers of the test, the code of a page.

- [x] ✅ The answer of a handler of `profile.network` is parsed by three copies of the code, and each handles
  an error of the test in its own way. Bring them into one function `askNetwork` next to
  [askHost](/browser-stub/browser-stub.js#L5013).
  - The copies: [createFetch](/browser-stub/browser-stub.js#L847) with
    [toPageResponse](/browser-stub/browser-stub.js#L816), `send` in
    [createXMLHttpRequest](/browser-stub/browser-stub.js#L893),
    [downloadReaderOf](/browser-stub/browser-stub.js#L4309). Each has its own search for the handler, its
    own `NotModeledError` without a handler and its own `hold(answerOfTest(…))`.
  - A handler that returned not a `Response` is an error of the test, but the test is not sure to learn of
    it:
    - `fetch` rejects the promise into the code of the add-on, and the add-on can take the error for a
      refusal of the network;
    - `XMLHttpRequest` sends it to `reportError` of the window, and `toError` of the logger prevents the
      event: in a context with `logger.js` it does not get into `context.uncaught`;
    - a download reads `response.ok` of an object that is not an answer, and records `NotModeledError` "an
      answer with the status undefined".
  - How to fix: one function finds the handler, holds the clock, checks `instanceof Response` and records
    the error of the test into the list of the profile that
    [endProfile](/browser-stub/browser-stub.js#L2498) checks, like `profile.notModeled`: the test fails
    whatever the add-on does. The price: about −15 lines.
  - Decision: task 17.1. `askNetwork(profile, handler, request)` holds the clock, checks that the answer is
    a `Response`, and writes the error of the test into `profile.mistakes`; the handler is found by
    `networkHandlerOf`. It is called by `fetch`, `XMLHttpRequest` and a download; `XMLHttpRequest` gives
    `error` also when the body of the answer cannot be read.
- [x] ✅ The handler of another add-on does not hold the clock, and the handlers of `profile.network` and
  `profile.host` do. Move `hold` into [answerOfTest](/browser-stub/browser-stub.js#L615).
  - `hold(clock, answerOfTest(…))` is written four times: [865](/browser-stub/browser-stub.js#L865),
    [996](/browser-stub/browser-stub.js#L996), [4329](/browser-stub/browser-stub.js#L4329),
    [5014](/browser-stub/browser-stub.js#L5014). [answerOfExtension](/browser-stub/browser-stub.js#L2786)
    does not have it.
  - A scenario: `profile.extension(id).onMessage(async message => …)` with an `await` inside. While it
    answers, the timers and the answers of the add-on go on. A handler of `profile.host` with the same code
    does not allow it.
  - Decision 5 of `design.md` lists what holds the clock; the handler of another add-on is not there, and
    the reason is not named.
  - How to fix: `answerOfTest(clock, handler, ...args)` holds the clock itself, the four wrappers go away.
    The price: about −4 lines.
  - Decision: task 17.1. `answerOfTest` holds the clock itself, the four wrappers are gone; the handler of
    another add-on holds the clock like the others, decision 5 of `design.md` names it.
- [x] ✅ A handler of the test that waits for the clock hangs the test for ever and without a text of an
  error. Throw an error of the test when `profile.settled()` or `profile.wait()` is called from inside a
  handler of the test.
  - An example: `profile.network(url, async () => { await profile.wait(500); return new Response('x'); })`.
    The [README](/browser-stub/README.md) tells to wait through the profile only, so a test will write just
    that.
  - What happens: the handler holds the clock ([hold](/browser-stub/browser-stub.js#L1237)),
    [pump](/browser-stub/browser-stub.js#L1202) does not go, and the loop of
    [settled](/browser-stub/browser-stub.js#L1246) turns `setImmediate` endlessly. `STEP_LIMIT` does not
    work: the entries of the clock do not run, the counter of steps does not grow.
  - How to fix: [answerOfTest](/browser-stub/browser-stub.js#L615) marks the code of the handler with a
    second `AsyncLocalStorage`, and `settled` at its beginning records the error of the test into the
    profile and throws. The price: about 5 lines.
  - Decision: task 16.5, decision 34 of `design.md`. `settled` inside a handler of the test is rejected at
    once, the error lies in the new list `profile.mistakes`, and the end of the test fails with it. The rule
    is one for any handler of the test. The scenario "A handler of the test that waits for the clock".
- [x] ✅ "Run a handler of a page as its code, what is thrown goes to `reportError` of the window" is written
  four times. Bring it into one function `runAsPage(context, handler, thisArg, ...args)`.
  - The copies: `#wrap` in [ContextEventTarget](/browser-stub/browser-stub.js#L654), `fire` in
    [createXMLHttpRequest](/browser-stub/browser-stub.js#L893), `run` in
    [createTimers](/browser-stub/browser-stub.js#L1058), [runCallback](/browser-stub/browser-stub.js#L1941).
  - The copies differ: `#wrap` and `runCallback` enter `runningContext` themselves, and a timer and `fire`
    rely on the entry of the clock having entered it already. A fifth copy, written off from a timer and
    called outside an entry of the clock, will leave the rejections of promises without a context.
  - [callListeners](/browser-stub/browser-stub.js#L2222) stays separate: it needs the outcome of a listener.
    The price: about −10 lines.
  - Decision: task 17.1. `runAsPage(context, run)` runs the code of a page in its context, what is thrown
    goes to `reportError` of the window; it is called by `#wrap`, `fire`, the timers and `runCallback`, and
    each enters the context itself.
- [x] ✅ [nextRecord](/browser-stub/browser-stub.js#L1182) walks the whole list of the clock twice, although
  one pass is enough. Bring it into one pass.
  - The function is called up to three times per step of the clock: from `schedule` through `pump`, in the
    check of [pump](/browser-stub/browser-stub.js#L1202) and in its `setImmediate`.
  - One pass keeps the earliest entry of the calendar `C` and the earliest ordinary entry `N`. The answer is
    `C` when `C.moment <= N.moment`, otherwise `N`; without `N` — nothing. It is the same answer as now.
  - The check in `pump` needs only "there is an ordinary entry":
    `clock.records.some(record => !record.calendar)` leaves at the first such entry.
  - The price: about −5 lines; on a scene with hundreds of entries a step of the clock is twice as cheap.
  - Decision: task 17.1, one pass over the list of the clock.
- [x] ✅ The names of `needs` and `excludes` of the tables of rules are checked by
  [checkRules](/browser-stub/browser-stub.js#L232), which is called by hand after every table. Check them in
  [applyRules](/browser-stub/browser-stub.js#L244) itself.
  - There are seven calls: [228](/browser-stub/browser-stub.js#L228),
    [229](/browser-stub/browser-stub.js#L229), [7973](/browser-stub/browser-stub.js#L7973),
    [7974](/browser-stub/browser-stub.js#L7974), [8160–8162](/browser-stub/browser-stub.js#L8160).
  - A new table without this call will silently accept `needs` with a typo: `isOn(undefined)` equals `true`,
    and the rule is always met. `excludes` with a typo, on the contrary, throws on every call with an
    unclear text.
  - The price: about −15 lines. `METHOD_RULES` and `EVENT_RULES` still break at the load of the file through
    `define`, the other tables — at the first call, which the test of the stub makes at once.
  - Decision: task 17.1. `applyRules` checks the names of `needs` and `excludes` itself, `checkRules` and
    its calls are gone.
- [x] ✅ The list [CONTEXT_NAMES](/browser-stub/browser-stub.js#L517) and the fields of the context object in
  [openContext](/browser-stub/browser-stub.js#L1677) are not checked against each other by anything. Throw
  at the end of `openContext` on a name of the list without a value.
  - A name that was added to the list and not set in the context the modules will get as `undefined`. The
    error will come up far from the cause, as a `TypeError`, and in the browser such a name exists.
  - The price: 3 lines.
  - Decision: task 17.1, a check at the end of `openContext`.

Calls and events.

- [x] ✅ `sync` and `userGesture` of a method are written in the models by hand, although both facts are in
  the schema of Firefox. Take them from the schema.
  - In the schema: the mark `async` of a function
    ([FunctionType](/browser-stub/browser-stub-schemas.js#L1326) keeps `isAsync`,
    [FunctionEntry](/browser-stub/browser-stub-schemas.js#L1501) copies it, nobody reads it) and the key
    `requireUserInput`, which the port takes and drops. In Firefox both are taken by
    `FunctionEntry.getDescriptor` (`Schemas.sys.mjs`), and the second goes into `callAsyncFunction`
    (`ExtensionChild.sys.mjs`).
  - In the stub: the keys `sync` and `userGesture` in [METHOD_RULES](/browser-stub/browser-stub.js#L182),
    `sync: true` in nine models, `userGesture: true` in two;
    [callMethod](/browser-stub/browser-stub.js#L1986) reads them.
  - Now all the values agree with the schema, but nothing checks them:
    - a model of a test given as a function, `profile.handle('extension.getViews', () => [...])`, gets
      `sync: false` by default, and the page gets a promise where Firefox gives a list;
    - a new version of the schemas that changes `async` or `requireUserInput` will not reach the models.
  - The ways:
    - [x] (recommended) Port `requireUserInput` into `FunctionType` and `FunctionEntry`, as in Firefox;
      `checkCall` or a new export gives both marks; the keys `sync` and `userGesture` of a method leave
      `METHOD_RULES` and the models, and `define` and `profile.handle` check that a synchronous function has
      no `latency` and `sharedAnswer`. The price: about +5 lines in the port and −15 in the stub; decision 6
      of `design.md` changes.
    - [ ] Leave the keys, but `define` and `profile.handle` throw when a key differs from the schema. Loud,
      but the fact is written twice.
  - Decision: task 17.2, the first way. `FunctionType` and `FunctionEntry` keep `requireUserInput`, the
    ported schemas give `traitsOf(name)`; `toScheme` puts `sync` and `userGesture` into the scheme, there
    are no keys in `METHOD_RULES`; `latency` and `sharedAnswer` of a method without a trip throw at the
    parsing of the scheme. Decisions 6 and 31 of `design.md`.
- [x] ✅ [callMethod](/browser-stub/browser-stub.js#L1986) reports "no model" before an error of an argument.
  Check the arguments by the schema as the first step.
  - Now two checks stand before [checkCall](/browser-stub/browser-stub-schemas.js#L1921): there is no model,
    and "the browser is closing, there are no windows".
  - Decision 31 of `design.md`: the schema checks the arguments first, like the page in `callAsyncFunction`.
    [createEvent](/browser-stub/browser-stub.js#L2182) does so: `checkListenerArgs` goes before the check of
    the model.
  - A scenario: a defect of the add-on `browser.extension.getViews('x')` comes as "not modeled, measure the
    fact in test-addon", and Firefox throws an error of the schema at the moment of the call. The developer
    is sent to measure, and it is the call that has to be fixed.
  - How to fix: move `checkCall` up; every name of `SURFACE` has an entry. Decide whether `record` is
    written for a call without a model too. The price: a rearrangement of about 6 lines.
  - Decision: task 16.4, decision 34 of `design.md`. A call is written into the log first, a call without a
    model too, as the comment of `callRecords` promised; then the schema, "no model", "the browser is
    closing", an error of any check is in the record. The scenario "An argument the schema refuses for a
    method without a model".
- [x] ✅ A page of a disabled add-on is opened by a gesture of the user. Check whether the add-on is enabled
  in [openContext](/browser-stub/browser-stub.js#L1677) and not in three tools.
  - [assertEnabled](/browser-stub/browser-stub.js#L2591) stands in `background()`, `open()` and
    `contentScript()` of [createAddon](/browser-stub/browser-stub.js#L1506), and the path
    [openPanel](/browser-stub/browser-stub.js#L3411) → `openContext` does not pass it.
  - A scenario: `profile.addon.disable()`; [stopAddon](/browser-stub/browser-stub.js#L2612) ends with
    [startAddonRun](/browser-stub/browser-stub.js#L1657), which gives the button `enabled: true` and the
    popup of the manifest. Then `profile.user.clickButton()` through
    [triggerButton](/browser-stub/browser-stub.js#L3431) opens the popup, and its modules load and work. In
    the same way `profile.user.pressCommand('_execute_sidebar_action')` opens the sidebar. The test gets no
    error, and a disabled add-on has neither a button nor shortcuts in the browser.
  - By the way: `enable()` calls `startAddonRun` a second time, although `stopAddon` has called it already;
    after the edit the second call only recreates an empty state.
  - How to fix: one `assertEnabled` at the beginning of `openContext`; remove the three calls in the tools
    and `startAddonRun` in `enable()`. The price: about −3 lines.
  - Decision: task 16.2, decision 34 of `design.md`. The check stands in `openContext`; it left
    `background()` and `contentScript()` and stayed in `open()`: that one adds a tab of the scene before it
    opens the page, and without the early check the tab would stay in the strip. `startAddonRun` in
    `enable()` is removed.
- [x] ✅ The delivery of events to contexts is written by three functions, and the rule of the copies of the
  arguments depends on which of them works, not on the scheme of the event. Bring the delivery into one
  function.
  - [dispatch](/browser-stub/browser-stub.js#L2295) and [sendMessage](/browser-stub/browser-stub.js#L2308)
    are almost the same code: a walk over the contexts, a copy per context, `callListeners`. The key
    `sharedArgs` is read by `dispatch` only; `sendMessage` always gives one copy per context and does not
    take the arguments that `filter` showed. Decision 6 of `design.md` calls a key the engine does not read
    a silent error.
  - `dispatch` makes `copyArgs(args)` for every open context on every event and throws the copy away when
    there is no `sharedArgs`. All the `emit` events of the stub itself go that way: an extra
    `structuredClone` per context per event of the strip.
  - [ask](/browser-stub/browser-stub.js#L2338) builds a `Map` of one listener per call of
    [callListeners](/browser-stub/browser-stub.js#L2222) and itself repeats the check "the listener is still
    in place", which `callListeners` makes by the live list. The third argument `argsFor` (line
    [2236](/browser-stub/browser-stub.js#L2236)) is read by no caller: `ask` takes `listenerArgs` from the
    closure. `ask` takes the scheme through `EVENTS.get`, the others through `eventSchemeOf`.
  - How to fix:
    - `dispatch` gives the outcomes and takes an optional addition to the arguments of a listener; a copy
      per context is made under `sharedArgs` only; `sendMessage` calls `dispatch` with `sendResponse` in the
      addition;
    - `callListeners` takes an optional list of pairs to walk over and checks `has` by the live list; `ask`
      gives it one pair and reads the third argument `argsFor`.
  - The price: about −8 lines; the rule of the copies and `filter` are read in one place.
  - Decision: task 17.2. `dispatch(contexts, name, scheme, args, extraArgsOf)` gives the outcomes of the
    listeners, makes a copy per context under `sharedArgs` only; `sendMessage` calls it; `callListeners`
    takes a list of pairs `entries`, `ask` gives one pair and reads `argsFor`.
- [x] ✅ Four ways of sending an event check its scheme differently, and an error of a model comes up late
  and in the wrong place. One check `sentSchemeOf(profile, name, isAnswered)` for all four.
  - `addEvent` in [callMethod](/browser-stub/browser-stub.js#L2026) checks only that there is a scheme;
    [emit](/browser-stub/browser-stub.js#L2275) — that there is one and without `answer`;
    [sendMessage](/browser-stub/browser-stub.js#L2308) and [ask](/browser-stub/browser-stub.js#L2338) check
    nothing.
  - A scenario: a model calls `call.after('runtime.onMessage', …)`. `addEvent` accepts it, `emit` throws
    later, inside `answer()`:
    - with a model that answers at once the error goes into the code of the add-on, which can swallow it,
      the entry of the answer does not get onto the clock, and the promise of the page never settles;
    - with a model that waits it is a rejection inside `.then`, and it gets into `context.uncaught` of the
      page, as if the add-on had left it.
  - `sendMessage` or `ask` with an event without `answer` falls with a `TypeError` inside an entry of the
    clock. The text of `emit` says "goes by sendMessage", and the blocking events of `webRequest` go through
    `ask`.
  - How to fix: the check throws on a scheme that does not exist and on a mismatch of `answer`; `addEvent`
    and `emit` call it with `false`, `sendMessage` and `ask` with `true`. The price: about ±6 lines.
  - Decision: task 17.2. `sentSchemeOf(profile, name, isAnswered, sender)` is called by `addEvent`, `emit`,
    `sendMessage` and `ask`.
- [x] ✅ `profile.latency` for a method that answers at once is caught only on a call of the add-on and
  thrown into the code of the add-on. Check it in the tool itself.
  - The check stands in the synchronous branch of [callMethod](/browser-stub/browser-stub.js#L2048): an
    ordinary `Error` flies into the place of the call of the add-on. It is not a `NotModeledError`, the
    profile does not record it, and a `try/catch` of the add-on swallows it. The refusal of `profile.fail`
    of the same method stands earlier and skips the check.
  - [CLAUDE.md](/CLAUDE.md): a developer's mistake breaks loudly.
  - How to fix: [profile.latency](/browser-stub/browser-stub.js#L8807) looks at the scheme of the method and
    throws when there is no model or the method answers at once; the check leaves `callMethod`. The price:
    about ±3 lines; `latency` for a model of `profile.handle` is set after it.
  - Decision: task 17.2. The tool throws itself when the method has no model or no trip; the check is gone
    from `callMethod`.
- [x] ✅ `profile.calls(…).result` keeps the same object that the page got, and the record changes when the
  add-on edits the answer. Keep a copy, as of the arguments.
  - Task 15.6 made `args` a copy at the moment of the call. `result` is not copied: the synchronous branch
    of [callMethod](/browser-stub/browser-stub.js#L2060) and `answer` in it
    ([2102](/browser-stub/browser-stub.js#L2102)).
  - A scenario: the add-on brings the address of a tab of an answer to its form
    ([DESIGN-URLS.md](/docs/DESIGN-URLS.md) §1). After that `profile.calls('tabs.query')[0].result` shows
    the edited tabs and not the answer of the browser. The same with `runtime.getManifest()`.
  - The ways:
    - [x] (recommended) `record.result = copyAsPassed(result)` in both places; a port and other values that
      cannot be copied are given by [copyAsPassed](/browser-stub/browser-stub.js#L1896) as they are. The
      price: one more deep copy of the answer per call, noticeable for `tabs.query` on a scene with
      thousands of tabs.
    - [ ] Leave it as it is and write in the README that `result` is the object of the page.
  - Decision: task 17.2, the first way: `record.result = copyAsPassed(…)` in the synchronous branch and in
    `answer`; the README speaks of a copy.
- [x] ✅ The change of a permission and its event are made by three callers separately. Send the event inside
  [changePermissions](/browser-stub/browser-stub.js#L3012).
  - The copies: [permissions.request](/browser-stub/browser-stub.js#L3054),
    [permissions.remove](/browser-stub/browser-stub.js#L3095),
    [changePermissionByUser](/browser-stub/browser-stub.js#L8262). Each itself chooses the event by
    `isGranted` and wraps the list into `toPermissionsChange`.
  - [CLAUDE.md](/CLAUDE.md): an action that cannot be done in parts lives in one method.
  - How to fix: `changePermissions(addon, permissions, isGranted, tell)` sends the event when something has
    changed; the callers give `call.before` or `emit`, like
    [tellingOfUser](/browser-stub/browser-stub.js#L5180). The price: about −6 lines.
  - Decision: task 17.2, `changePermissions(addon, permissions, isGranted, tell)` sends the event itself.

The tab strip.

- [x] ✅ [setPinned](/browser-stub/browser-stub.js#L5962) is needed by one caller, and half of its code does
  not work there. Leave in it only the change of the state, and the events to the callers.
  - The only call is [tabs.update](/browser-stub/browser-stub.js#L6595), and only when the pin changes. So
    the check "the tab is already in this state" never works, the default `tellOthers = () => {}` is not
    used, and [checkPin](/browser-stub/browser-stub.js#L5913) goes a second time: `tabs.update` has called
    it before any changes.
  - The callback `tellOthers` is needed only so that `tabs.update` inserts its events between the move of
    the pin and `{pinned}`.
  - [tabs.group](/browser-stub/browser-stub.js#L6778) unpins tabs without `setPinned`, by hand:
    `tab.pinned = false; home.changes++`, the event `{pinned: false}` later.
  - How to fix: `setPinned(tab, isPinned, telling)` changes the state only — the pin, `changes`, and on a
    pin also the move and the leaving of the group with `tellMembership`. `tabs.update` writes the steps in
    a row: the pin, the activation, the sound, the event `{pinned}`. `tabs.group` calls the same
    `setPinned`. The order of the events of R46.25 ([BEHAVIOR-TABGROUPS.md](/docs/BEHAVIOR-TABGROUPS.md)
    §37) does not change. The price: about −8 lines, the nested function and the branch `else` go away.
  - Decision: task 17.3, `setPinned(tab, isPinned, telling)`; `tabs.group` unpins with it too, the order of
    R46.25 is the former one.
- [x] ✅ [adoptTab](/browser-stub/browser-stub.js#L5993) and
  [adoptTabGroup](/browser-stub/browser-stub.js#L7036) write the group of a tab in turn, and everything
  rests on the order of the lines, which nothing checks. Pass the group to `adoptTab` as an argument.
  - `adoptTab` gives the tab the group of the neighbour `joined`, and `adoptTabGroup` right after the call
    writes `tab.group = group` over it.
  - The check `left?.window === from` in `adoptTab` is false in exactly one case: `adoptTabGroup` has
    already moved `group.window`. The group of a tab is always in the window of the tab, there is no other
    reason for the check.
  - A scenario: the line `group.window = win` in `adoptTabGroup` is moved below the loop. The group leaves
    the profile and gets into `emptied`, there is no error.
  - The same step "a group is left without tabs — forget it" is also in
    [setTabGroup](/browser-stub/browser-stub.js#L5268).
  - How to fix: the last argument of `adoptTab` is the group, by default `win.tabs[toIndex]?.group ?? null`;
    the check becomes `left && left !== group && !membersOf(left).length`, better a function shared with
    `setTabGroup`; `adoptTabGroup` passes `group`, removes the line `tab.group = group`, and sets
    `group.window` after the loop. The price: the same number of lines; a hidden coupling and one copy of
    the logic go away.
  - Decision: task 17.3. The group is the last argument of `adoptTab`; `forgetGroupIfEmpty` is shared with
    `setTabGroup`; `adoptTabGroup` sets `group.window` after the loop.
- [x] ✅ [moveTabs](/browser-stub/browser-stub.js#L6142) rearranges the focus of windows by hand, although
  there is [focusWindow](/browser-stub/browser-stub.js#L5704). Call `focusWindow`.
  - The code: the window goes to the end of `profile.windowsByFocus`, then `windows.onFocusChanged` with the
    top window, then [closeWindow](/browser-stub/browser-stub.js#L5768).
  - The rearrangement does two things: the window of the destination becomes the top one, and `wasInFocus`
    in `closeWindow` becomes false, so that one does not send "no window" and the focus. The second work is
    not seen at the place of the call.
  - [checkMove](/browser-stub/browser-stub.js#L6061) has already checked that the window is in focus and
    that the second one by the focus is the window of the destination.
  - How to fix: `focusWindow(profile, destination, telling.tell)` instead of two lines: the same event, the
    same final `windowsByFocus` after `closeWindow`, the same `wasInFocus === false`. The price: −1 line.
  - Decision: task 17.3, `focusWindow(profile, destination, telling.tell)`.
- [x] ✅ The flag `isPreviousTold` of [activateTab](/browser-stub/browser-stub.js#L5679) repeats what the
  state knows. Derive it inside.
  - `false` is passed by four calls: [removeTab](/browser-stub/browser-stub.js#L5806),
    [moveTabs](/browser-stub/browser-stub.js#L6142), [detachTab](/browser-stub/browser-stub.js#L6224) and
    `moveGroupToNewWindow` in `profile.user`. In all of them the former active tab has already left
    `profile.tabs` (`forgetTab` forgot it, of a delayed closed tab too) or stands in another window. Three
    calls with the default are a tab of the same window.
  - A new caller that forgets `false` will silently send a wrong `previousTabId`. The caption of the flag
    ("false when the tab that was active is closing") says nothing about a move.
  - How to fix:
    `const isPreviousTold = previous.window === win && profile.tabs.get(previous.id) === previous;`, remove
    the parameter and the four `false`. The price: −1 parameter.
  - Decision: task 17.3, the flag is derived inside `activateTab`, the parameter and the four `false` are
    gone.
- [x] ✅ The checks of the strip "a window will be left without a visible tab" and "a normal window in focus"
  are rewritten in every model. Make one function for each.
  - "Without a visible tab when these leave" — six copies in four forms (a callback, a list, a group, one
    tab): [5856](/browser-stub/browser-stub.js#L5856) in `removeTabs`,
    [6083](/browser-stub/browser-stub.js#L6083) in `checkMove`, [6212](/browser-stub/browser-stub.js#L6212)
    in `checkDetach`, [7086](/browser-stub/browser-stub.js#L7086) in `tabGroups.move`,
    [8379](/browser-stub/browser-stub.js#L8379) in `closeTab`, [8607](/browser-stub/browser-stub.js#L8607)
    in `moveGroupToNewWindow`. In one copy the check decides the behavior (the window closes), in the others
    — "not modeled". To change the meaning of "visible" one has to change six places.
  - "A normal window in focus" — four copies: [6208](/browser-stub/browser-stub.js#L6208),
    [8234](/browser-stub/browser-stub.js#L8234), [8519](/browser-stub/browser-stub.js#L8519),
    [8599](/browser-stub/browser-stub.js#L8599). The gesture `detachTab` checks it twice, in `checkDragged`
    and in `checkDetach`; the second check never works.
  - The number of the pinned tabs of a window `win.tabs.filter(tab => tab.pinned).length` is written five
    times: [5964](/browser-stub/browser-stub.js#L5964), [6157](/browser-stub/browser-stub.js#L6157) (in the
    loop of `moveTabs`), [6290](/browser-stub/browser-stub.js#L6290),
    [7444](/browser-stub/browser-stub.js#L7444), [8431](/browser-stub/browser-stub.js#L8431).
  - The checks "a group leaves a window" of `tabGroups.move`
    ([7082–7090](/browser-stub/browser-stub.js#L7082)) and `moveGroupToNewWindow`
    ([8603–8611](/browser-stub/browser-stub.js#L8603)) are a copy: a collapsed group, a window without a
    visible tab, `checkLeavingTab` of every tab. For one tab the same thought is already one function.
  - How to fix: next to `isVisibleTab` — `hasVisibleTabBut(win, isLeaving)`, `isNormalInFocus(win)`,
    `pinnedCountOf(win)`, and for a group — `checkGroupLeaving(group, notModeled)`. The price: about +6
    lines, every place is a short call.
  - Decision: task 17.3: `hasVisibleTabBut`, `isNormalInFocus`, `pinnedCountOf`, `checkGroupLeaving`. The
    double check of the gesture `detachTab` stayed: `checkDetach` is called by the calls too, and the second
    check costs nothing.
- [x] ✅ [tabs.create](/browser-stub/browser-stub.js#L6383) and
  [windows.create](/browser-stub/browser-stub.js#L7156) count anew the delay of a load and the address of
  the page that [tellingOf](/browser-stub/browser-stub.js#L5170) sets. Take them from `tellingOf(call)`.
  - Both models write `call.latency + TRIP` and `call.caller.context.location.href`
    ([6488](/browser-stub/browser-stub.js#L6488), [7231](/browser-stub/browser-stub.js#L7231)). When the
    formula in `tellingOf` changes, the loads of these two methods will differ from the loads of
    `tabs.update` and `activateTab`.
  - The sound "muted by the add-on" `{muted, reason: 'extension', extensionId}` is built twice:
    [6456](/browser-stub/browser-stub.js#L6456) and [6641](/browser-stub/browser-stub.js#L6641).
  - How to fix: `telling.loadDelay` and `telling.originUrl`; for the sound — one function. The price: 0
    lines.
  - Decision: task 17.3: `telling.loadDelay`, `telling.originUrl`, `mutedByAddon(addon, muted)`.
- [x] ✅ "A window takes the focus through 'no window'" is one measured fact written with five pairs of
  lines. Make one function `tellFocusByWayOfNone(tell, win)` next to
  [focusWindow](/browser-stub/browser-stub.js#L5704).
  - The pairs: [7223](/browser-stub/browser-stub.js#L7223) in `windows.create`,
    [6232](/browser-stub/browser-stub.js#L6232) in `detachTab`, [7539](/browser-stub/browser-stub.js#L7539)
    in `reopenWindow`, [8619](/browser-stub/browser-stub.js#L8619) in `moveGroupToNewWindow`,
    [5797](/browser-stub/browser-stub.js#L5797) in `closeWindow`. In the first four `windows.onCreated` with
    `focused: false` also stands before the pair.
  - When the fact is made precise ([BEHAVIOR-CREATE-TABS.md](/docs/BEHAVIOR-CREATE-TABS.md) §27, §66, §69),
    five places are to be changed.
  - The price: about −5 lines.
  - Decision: task 17.3, `tellFocusByWayOfNone(tell, win)` in five places.
- [x] ✅ The postponed events of the membership in groups can be forgotten to be sent, and the test will not
  notice it. Check at the end of a call and of a gesture that nothing is left in `telling`.
  - [setTabGroup](/browser-stub/browser-stub.js#L5268), [adoptTab](/browser-stub/browser-stub.js#L5993) and
    [removeTabs](/browser-stub/browser-stub.js#L5852) put the events into `telling.regrouped` and
    `telling.emptied`, and only [tellMembership](/browser-stub/browser-stub.js#L5288) can send them. Every
    model and every gesture that change a group must end with it, and nothing checks it.
  - A scenario: a new model or gesture forgets `tellMembership`. The strip is right, but
    `tabs.onUpdated {groupId}` and `tabGroups.onRemoved` do not come,
    [sub-groups.js](/addon/src/js/sub-groups.js) differs from the strip, and the test is green.
  - The ways:
    - [x] (recommended) `tellingOf` remembers its object on the call, and
      [callMethod](/browser-stub/browser-stub.js#L1986) after `run` throws if events are left in it;
      gestures check the same way through a common wrapper over `tellingOfUser`. The price: 5–8 lines.
    - [ ] Leave it as it is.
  - Decision: task 17.3, the first way. `tellingOf` puts its object into `call.tellings`, `tellingOfUser`
    into `profile.tellings`; `assertToldAll` at the end of a model and of a gesture throws on an object with
    unsent events.
- [x] ✅ "A group is made anew" is written in three places, and the formula of its id in two. Make one
  function for each.
  - Anew: [adoptTabGroup](/browser-stub/browser-stub.js#L7036),
    [reopenWindow](/browser-stub/browser-stub.js#L7478) ([7507–7511](/browser-stub/browser-stub.js#L7507)),
    [restartBrowser](/browser-stub/browser-stub.js#L7621)
    ([7664–7668](/browser-stub/browser-stub.js#L7664)). The comment in `reopenWindow` says directly "as
    adoptTabGroup counts it".
  - The formula of the id `clock.time * 1000 + number % 1000` stands in
    [addTabGroup](/browser-stub/browser-stub.js#L5224) and in `restartBrowser`: it is the fact of
    `getExtTabGroupIdForInternalTabGroupId` (`ext-browser.js`).
  - The order of `tabGroups.onRemoved` in [tellMembership](/browser-stub/browser-stub.js#L5288) goes by
    `number`, that is, it rests on the three places counting alike.
  - How to fix: `tabGroupIdOf(profile, number)` for `addTabGroup` and `restartBrowser`;
    `remakeTabGroup(profile, group, win)` sets the window, the number and the entry in `profile.tabGroups`.
    The price: the same number of lines, one place per fact.
  - Decision: task 17.3: `tabGroupIdOf(profile, number)` and
    `remakeTabGroup(profile, group, win, {isIdNew})`.
- [x] ✅ [moveTabGroup](/browser-stub/browser-stub.js#L6999) counts a change of the strip when nothing moved.
  Count a real move only.
  - An example: a group at the end of the strip, `tabGroups.move(groupId, {index: -1})`. There is no
    neighbour, the early exit does not work, the indexes do not change, there are no events, and
    `win.changes++` goes through.
  - The comment of the function ("nothing when it stands there already") and its twin
    [moveTabInStrip](/browser-stub/browser-stub.js#L5927) say that a move to the same place changes nothing.
  - `win.changes` decides which path is modeled in [isFocusForOwner](/browser-stub/browser-stub.js#L5716),
    [relatedTabIndexOf](/browser-stub/browser-stub.js#L6256) and in `isBesideOpener` of the model of
    `tabs.create`: an empty move sends the next `tabs.create` or close of a tab along another branch,
    usually into "not modeled".
  - How to fix: count `moved` before `win.changes++` and leave when it is empty. The price: one line moves.
  - Decision: task 17.3, the move is counted before `win.changes++`.
- [x] ✅ The twins [reopenTab](/browser-stub/browser-stub.js#L7434) and
  [reopenWindow](/browser-stub/browser-stub.js#L7478) are built differently. Give `reopenTab` the same form
  of arguments.
  - `reopenWindow(profile, record, telling)` works both for a call and for the gesture
    `restoreClosedWindow`. `reopenTab(call, win, record)` is tied to `call`: the gesture Ctrl+Shift+T, when
    it comes with its fact (decision 12 of `design.md`), will first need the function to be redone.
  - Both end with the same lines: the title and the icon from the record, then `startLoad`.
  - How to fix: `reopenTab(profile, win, record, telling)` with `telling.notModeled` and `telling.tell`;
    [sessions.restore](/browser-stub/browser-stub.js#L7550) passes `tellingOf(call)`. The price: 0 lines.
  - Decision: task 17.3, `reopenTab(profile, win, record, telling)`; `sessions.restore` passes
    `tellingOf(call)`.

The tools of the test and the gestures.

- [x] ✅ After decision 32 the gestures still have hand-made checks of the form of the arguments that
  `TOOL_RULES` already makes. Remove them, and move the remaining checks of the form into `FORMS`.
  - Dead: `!isInteger(index)` in `moveTab` ([8417](/browser-stub/browser-stub.js#L8417)),
    `!isInteger(index, -1)` in `moveGroup` ([8511](/browser-stub/browser-stub.js#L8511)), `!isString(title)`
    in `renameGroup` ([8492](/browser-stub/browser-stub.js#L8492)), `!isPlainObject(info)` in
    `installExtension` ([8643](/browser-stub/browser-stub.js#L8643)), `!isPlainObject(info)` and
    `!Array.isArray(contexts)` in [clickMenuItem](/browser-stub/browser-stub.js#L3850).
    [withToolRules](/browser-stub/browser-stub.js#L1396) throws earlier, and makes `undefined` of a `null`
    of an optional argument, and the default works.
  - Live checks of the form hidden in checks of the state: the color in `recolorGroup` in
    [changeGroupByUser](/browser-stub/browser-stub.js#L8220) (one text for two causes: "it is such already
    or it is not a color"), an empty name in `renameGroup`, `id` in `installExtension`.
  - How to fix: remove the dead ones; add `color`, `title` (a non-empty string) and `extensionInfo` to
    `FORMS` and take them into the rules of the three gestures and into `LAUNCH_RULES.extensions`. The
    price: about +3 lines in `FORMS`, fewer in the gestures; the regular expressions of the tests that catch
    the former text change.
  - Decision: task 17.4. The dead checks are gone; `FORMS.color`, `FORMS.title` and `FORMS.extensionInfo`
    stand in the rules of `recolorGroup`, `renameGroup`, `installExtension` and in
    `LAUNCH_RULES.extensions`; the regular expressions of the tests are corrected.
- [x] ✅ A seeded group is checked by a "yes or no" function and not by a table of rules, and its error says
  nothing. Make `GROUP_SEED_RULES`.
  - A seeded tab with a typo `{titel: 'x'}` gets `Unknown key "titel" in a tab of launch`. A group with the
    same typo gets `Invalid value of "groups" in a window of launch: [object Object]`:
    [isGroupSeed](/browser-stub/browser-stub.js#L7958) answers only yes or no, and
    [applyRules](/browser-stub/browser-stub.js#L244) prints the object through `${value}`.
  - The defaults of a group stand in the destructuring of the object in `seedGroupOf`
    ([seedWindows](/browser-stub/browser-stub.js#L7977)) and not in a table.
  - How to fix: `GROUP_SEED_RULES = {title, color, collapsed}`; `seedGroupOf` takes the values through
    `applyRules`; `isPlainObject` for every value stays in `WINDOW_SEED_RULES.groups`. The price: about +4
    lines.
  - Decision: task 17.4, `GROUP_SEED_RULES`; tests of the key `titel` and of the color `gray`.
- [x] ✅ A `NotModeledError` thrown to the test names what is not modeled in three ways. Name the tool that
  the test called.
  - [notModeledByUser](/browser-stub/browser-stub.js#L5161) always writes `"profile.user" is not modeled`.
    It is called not by gestures only: [restartBrowser](/browser-stub/browser-stub.js#L7621)
    ([7633](/browser-stub/browser-stub.js#L7633), [7637](/browser-stub/browser-stub.js#L7637)) for
    `profile.restart()` and `open()` in [createAddon](/browser-stub/browser-stub.js#L1597). A test reads
    "profile.user", and it called `profile.restart()`.
  - One gesture has two forms: [clickMenuItem](/browser-stub/browser-stub.js#L3850) throws
    `new NotModeledError(null, 'menus', …)` ([3949](/browser-stub/browser-stub.js#L3949),
    [3961](/browser-stub/browser-stub.js#L3961)), and ten lines later — `notModeledByUser`
    ([3967](/browser-stub/browser-stub.js#L3967)). `clickNotification` writes `'notifications'`
    ([8312](/browser-stub/browser-stub.js#L8312)).
  - How to fix: the function throws with the name of the tool
    (`notModeledByUser(what, tool = 'profile.user')` or a separate one), the places above go over to it;
    check the regular expressions of the tests that catch these texts. The price: about 6 lines change.
  - Decision: task 17.4, `notModeledByUser(what, tool = 'profile.user')`: `profile.restart`,
    `profile.addon.open`; `clickMenuItem` and `clickNotification` throw through it.
- [x] ✅ In `launch` and `profile.user` the same steps are written two or three times. Bring each into a
  function next to [userGroupOf](/browser-stub/browser-stub.js#L8208).
  - The tab of a gesture: `profile.tabs.get(tabId)` with the check `!tab || tab.hidden` and one text — in
    `closeTab` ([8372](/browser-stub/browser-stub.js#L8372)), `moveTab`
    ([8414](/browser-stub/browser-stub.js#L8414)), `detachTab`
    ([8453](/browser-stub/browser-stub.js#L8453)). For a group there is `userGroupOf`, for a tab there is no
    pair.
  - Another add-on in the profile: the check "it is there already or it is the add-on itself" and
    `createExtension` — in [launch](/browser-stub/browser-stub.js#L8817) and in `installExtension`
    ([8642](/browser-stub/browser-stub.js#L8642)). A new reserved id is easy to add to one copy only.
  - How to fix: `userTabOf(gesture, tabId)`; `addExtension(info, action)` checks, creates and puts into the
    profile. The price: about −8 lines.
  - Decision: task 17.4: `userTabOf(gesture, tabId)` and `addExtension(info, action)`.

Namespaces.

- [x] ✅ `profile.user.closeNotification` outside Windows sends `notifications.onClosed`, and this fact is
  measured on Windows only. Make the branch "not modeled", as in `clickNotification`.
  - The header of the section `notifications` ([3182](/browser-stub/browser-stub.js#L3182)), decisions 12
    and 26 of `design.md`: on another OS what the system reports is not modeled. The
    [README](/browser-stub/README.md) (lines 238–240) says the opposite: with another `platform`
    `closeNotification` is the end of a notification, by the Firefox sources. The parts of the change
    differ.
  - [clickNotification](/browser-stub/browser-stub.js#L8308) keeps to it: outside Windows
    `notifications.onClosed` goes into `profile.notModeled` through
    [recordUnmeasuredAlertEvent](/browser-stub/browser-stub.js#L3197).
  - [closeNotification](/browser-stub/browser-stub.js#L8328) with `platform: 'linux'` silently removes the
    notification from the list and sends `onClosed` by the fact of Windows
    ([BEHAVIOR-NOTIFICATIONS.md](/docs/BEHAVIOR-NOTIFICATIONS.md) §10). A test of an add-on on mac or linux
    passes on unmeasured behavior. The test of the stub does not go this way: the linux block
    ([browser-stub.test.js:2883](/browser-stub/browser-stub.test.js#L2883)) does not call
    `closeNotification`.
  - How to fix: at the beginning of the gesture `if (!areAlertsMeasured(profile)) notModeledByUser(…)`, a
    line in the README and a test. The price: about 3 lines.
  - Decision: task 16.1, decision 34 of `design.md`. The round `round-43` on Linux Mint (R43.11) gave the
    log of Windows: the banner went away by itself — nothing, the removal of the entry from the notification
    center — `notifications.onClosed(id, true)`, and the notification left the list. The fact is written
    into [BEHAVIOR-NOTIFICATIONS.md](/docs/BEHAVIOR-NOTIFICATIONS.md) §12. On Linux the gesture
    `closeNotification` is the same as on Windows, on another OS it throws `NotModeledError`; the README and
    decisions 12, 26 are brought to it.
- [x] ✅ Three models check the keys of an object by hand and not through
  [checkModeledKeys](/browser-stub/browser-stub.js#L5437). Call it.
  - [notifications.create](/browser-stub/browser-stub.js#L3229)
    ([3235](/browser-stub/browser-stub.js#L3235)) and [queryDownloads](/browser-stub/browser-stub.js#L4446)
    are exact copies.
  - [downloads.download](/browser-stub/browser-stub.js#L4401) ([4406](/browser-stub/browser-stub.js#L4406))
    differs on purpose: the schema sets `incognito` and `allowHttpErrors` to `false`, and `value !== false`
    silently models both flags as `false`, and the text does not say which key worked.
  - How to fix: `checkModeledKeys(call, options, NOTIFICATION_MEASURED_KEYS)` and
    `checkModeledKeys(call, query, ['id'])`; in the download — `checkModeledKeys` with six keys and a
    separate check `options.incognito || options.allowHttpErrors`, as in `checkSettingDetails`. The price:
    about −3 lines; the texts "not modeled", the regular expressions of the tests and the lines of the
    README follow them.
  - Decision: task 17.5. `checkModeledKeys` in three models, in the download the flags `incognito` and
    `allowHttpErrors` are checked separately; the texts of the tests are corrected.
- [x] ✅ After decision 31 the models still have checks of types and defaults that the schema already
  guarantees. Remove them.
  - [menus.create](/browser-stub/browser-stub.js#L3737) ([3742](/browser-stub/browser-stub.js#L3742)): `id`
    that is not a string is "not modeled". The schema
    ([menus.json](/browser-stub/schema-browser/menus.json)) declares `id` a string and refuses before the
    model. The [README](/browser-stub/README.md) (line 964) names this branch, although it cannot be
    reached.
  - [downloads.download](/browser-stub/browser-stub.js#L4401): `!isString(url) || !URL.canParse(url)`
    ([4406](/browser-stub/browser-stub.js#L4406)) are dead, `url` is a required string with `format: "url"`;
    `new URL(url).href` ([4425](/browser-stub/browser-stub.js#L4425)) and `new URL(url)` in
    [downloadReaderOf](/browser-stub/browser-stub.js#L4322) repeat what the format has already given.
  - `!isString(id)` in [bookmarkOf](/browser-stub/browser-stub.js#L4615) and `isString(cookieStoreId) &&` in
    [containerOf](/browser-stub/browser-stub.js#L4090): for all the callers the schema declares these ids
    strings.
  - The defaults `= null` in the destructuring of arguments that do not work: the schema always gives the
    key, without a value — `null` ([ObjectType](/browser-stub/browser-stub-schemas.js#L912),
    [checkParameters](/browser-stub/browser-stub-schemas.js#L1431)). These are `browserAction.enable`
    ([3557](/browser-stub/browser-stub.js#L3557)), `bookmarks.create`
    ([4706](/browser-stub/browser-stub.js#L4706)), `bookmarks.update`
    ([4767](/browser-stub/browser-stub.js#L4767)), `bookmarks.move`
    ([4804](/browser-stub/browser-stub.js#L4804)), `downloads.download`
    ([4404](/browser-stub/browser-stub.js#L4404)), `queryDownloads`
    ([4447](/browser-stub/browser-stub.js#L4447)) and `options[key] ?? null`
    ([3244](/browser-stub/browser-stub.js#L3244)). The defaults of
    [actionValuesOf](/browser-stub/browser-stub.js#L3391) are live: `enable` and `isEnabled` build `{tabId}`
    themselves.
  - The price: about −10 lines and a line of the README.
  - Decision: task 17.5; the line of the README about `menus.create` is gone.
- [x] ✅ "The address is a file of the add-on" is decided in four places differently. Make one function
  `addonFileOf(addon, url)`.
  - The places: [openPanel](/browser-stub/browser-stub.js#L3416), `open()` in
    [createAddon](/browser-stub/browser-stub.js#L1586), [loadTargetOf](/browser-stub/browser-stub.js#L5511),
    [createFetch](/browser-stub/browser-stub.js#L858). Each translates an address into a file in its own
    way: a string or a `URL`, `root` or `addon.root`, `.href` or not.
  - When the rule changes (for example, the decoding of `%` in a path), the four places will differ.
  - How to fix: the function gives the address of the file or `null` when the address is outside the add-on
    or there is no file. The price: the same number of lines, one rule.
  - Decision: task 17.5, `addonFileOf(addon, href)`.
- [x] ✅ [runtime.connectNative](/browser-stub/browser-stub.js#L5046) rewrites `postMessage` of a ready port.
  Pass the delivery to [createPortEnd](/browser-stub/browser-stub.js#L2421) as a parameter.
  - The port is built as an ordinary one with `othersOf = () => []` only so that its `postMessage` does
    nothing, and then the method is rewritten. The check "the port is broken" is copied
    ([5068](/browser-stub/browser-stub.js#L5068) against [2439](/browser-stub/browser-stub.js#L2439)).
  - An edit of `postMessage` in `createPortEnd` (a check, a record) will silently pass by the port of the
    host.
  - How to fix: the last parameter of `createPortEnd` is the delivery, by default the present one "to the
    other ends"; `postMessage` keeps the check and calls the delivery; `connectNative` passes its own with
    `toJson` and `askHost`. The price: +1 parameter, the copy of the check and the rewriting go away.
  - Decision: task 17.5, the parameter `send` of `createPortEnd`.

The ported schemas and their script.

- [x] ✅ In the ported schemas a collection of warnings works that nobody reads. Remove the collection.
  - Decision 31 of `design.md`: "The module writes no warnings". But
    [Context](/browser-stub/browser-stub-schemas.js#L456) collects them: `suppressedWarnings`,
    `logNormalizedWarning`, `suppressWarnings`, the parameter `warning` of `error` and `makeError` (no call
    passes it), [checkDeprecated](/browser-stub/browser-stub-schemas.js#L626) and its six calls, the wrapper
    in [ChoiceType.normalize](/browser-stub/browser-stub-schemas.js#L724).
  - Every call still builds the texts of the deprecated properties (`JSON.stringify` of the value) and an
    array for every tried variant of a choice.
  - There too: `min_manifest_version` and `max_manifest_version` of
    [Namespace](/browser-stub/browser-stub-schemas.js#L1552) are read by nobody (`SURFACE` decides which
    names a context has), and [entryOf](/browser-stub/browser-stub-schemas.js#L1834) repeats the comparison
    of `matchManifestVersion` with its own line.
  - The ways:
    - [x] (recommended) Leave one empty `logWarning() {}`, so that the postprocessors and `checkProperty`
      keep the form of Firefox; delete the rest, and `ChoiceType.normalize` takes the first variant without
      an error. The comparison of versions is one function for `matchManifestVersion` and `entryOf`. The
      price: about −40 lines; three lines of `ChoiceType` differ from Firefox.
    - [ ] Leave it as it is: the port is closer to the original if the warnings are ever needed.
  - Decision: task 17.6, the first way; the versions are compared by `isOfManifestVersion`; decision 31 of
    `design.md`.
- [x] ✅ [download-schemas.js](/browser-stub/download-schemas.js) does not check the list that it reads from
  the text of the module. Throw on an empty list and on a folder that is not in `FOLDERS`.
  - The list is taken by a regular expression ([32](/browser-stub/download-schemas.js#L32)), the folder of
    the repository by `FOLDERS` ([39](/browser-stub/download-schemas.js#L39)).
  - A line of `SCHEMA_FILES` with a folder that is not of `FOLDERS` gives the address `…/undefined/x.json`,
    the answer 404, the file counts as "the version has none", and an existing file in such a folder is
    deleted ([69–75](/browser-stub/download-schemas.js#L69)).
  - A list in another kind of quotes is not found at all, and the script falls with the text "no file of the
    list, is there such a release?", which points at the wrong cause.
  - The price: 2–4 lines.
  - Decision: task 17.6, both checks stand before the download.

Doubles and leftovers of the transitions.

- [x] ✅ Small doubles of ready functions: one logic in two or three forms. Bring each group to one place.
  - `hasPermission` in [pageOf](/browser-stub/browser-stub.js#L1979) is word for word
    [hasPermission](/browser-stub/browser-stub.js#L3007).
  - `checkLoadURL` in [parseManifest](/browser-stub/browser-stub.js#L1453) and in
    [pageOf](/browser-stub/browser-stub.js#L1976) is one rule; the difference is only in `blob:`, and
    nothing names it.
  - [recordUnmeasuredAlertEvent](/browser-stub/browser-stub.js#L3197) writes
    [isHeard](/browser-stub/browser-stub.js#L2358) anew.
  - "The open background": `some` in `background()` ([1557](/browser-stub/browser-stub.js#L1557)) and `find`
    in [runtime.getBackgroundPage](/browser-stub/browser-stub.js#L2661).
  - "Clear all the alarms": [stopAddon](/browser-stub/browser-stub.js#L2634) and `alarms.clearAll`
    ([3170](/browser-stub/browser-stub.js#L3170)).
  - "A permission that is not of `optional_permissions`":
    [createAddon](/browser-stub/browser-stub.js#L1514),
    [permissions.request](/browser-stub/browser-stub.js#L3061),
    [changePermissionByUser](/browser-stub/browser-stub.js#L8265).
  - The key of a session value `extension:<id>:<key>`: [sessionKeyOf](/browser-stub/browser-stub.js#L7281)
    and `toValues` in [seedWindows](/browser-stub/browser-stub.js#L7979). When one copy changes, the values
    of the seed become invisible to the models, and there will be no error.
  - The menus: [menuItemOf](/browser-stub/browser-stub.js#L3659) refuses through `call.refuse`, and
    [moveMenuItem](/browser-stub/browser-stub.js#L3662) with the same text through `new Refusal`;
    `setMenuProperties` throws `new Refusal` too ([3704](/browser-stub/browser-stub.js#L3704)), although it
    has `call`.
  - How to fix: in each group — a call of an existing function or one new one (`checkLoadURL` with the
    protocols as an argument, `backgroundOf(addon)`, `isOptionalPermission`, `sessionKeyOf(addon, key)`,
    `moveMenuItem(call, …)` through `menuItemOf`). The price: about −15 lines.
  - Decision: task 17.5, one place per group.
- [x] ✅ Parameters that nobody reads or that are always given the same. Remove them.
  - `index` of [checkMove](/browser-stub/browser-stub.js#L6061): its body does not read it. Besides, the
    function is named a check and gives a plan: the windows that lose the active tab, and the tab that takes
    the focus there.
  - `clickInfo` of [triggerButton](/browser-stub/browser-stub.js#L3431): both calls pass one
    `{button: 0, modifiers: []}`. Next to it the check `Object.values(ACTION_COMMANDS).includes(…)` is
    written three times ([3966](/browser-stub/browser-stub.js#L3966),
    [3986](/browser-stub/browser-stub.js#L3986), [8348](/browser-stub/browser-stub.js#L8348)).
  - The price: several lines.
  - Decision: task 17.5. The parameter `index` of `checkMove` and `clickInfo` of `triggerButton` are gone,
    the commands of the button and of the panel are recognised by `isActionCommand`.

The tests of the stub, [browser-stub.test.js](/browser-stub/browser-stub.test.js).

- [x] ✅ The tests of the scenarios of `storage` fix an order between contexts that the README forbids to
  rely on, and it differs from the log of the fact. Compare the log of each context separately.
  - `listen` ([382](/browser-stub/browser-stub.test.js#L382)) writes the events of the background, the
    events of the page and the answer of the write into one list. It is used by the tests
    [401](/browser-stub/browser-stub.test.js#L401), [412](/browser-stub/browser-stub.test.js#L412),
    [422](/browser-stub/browser-stub.test.js#L422), [454](/browser-stub/browser-stub.test.js#L454),
    [465](/browser-stub/browser-stub.test.js#L465).
  - The [README](/browser-stub/README.md) (line 172): the order in which contexts get one event the browser
    does not promise, and a test does not rely on it.
  - [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) §6: in the common log `storage.local.set 2 resolved`
    stands before the event of the page about the first write — the opposite of what the test 465 expects.
    The order of each context separately is written there too, below the log.
  - A scenario: the stub changes the order of the delivery between contexts, and five tests of scenarios
    fail, although the fact did not change.
  - The test [443](/browser-stub/browser-stub.test.js#L443) compares `log[0]` only: an extra event or a
    wrong event of the page passes.
  - How to fix: `listen` keeps a list per context, the answer of the write goes into the list of the
    background; every test compares both lists, like the test R25.08 (`kept[name]`,
    [1786](/browser-stub/browser-stub.test.js#L1786)). The spec says "each context", the scenarios are
    covered whole. The price: the same number of lines.
  - Decision: task 16.3. `listen` keeps `heard` with the list of the background and the list of the page,
    the answer of the write is in the list of the background; seven tests of the requirement compare both
    lists whole, the test of `storage.sync` too.
- [x] ✅ The logs of R46 repeat old blocks of the test line for line, and the old blocks are still captioned
  "by the Firefox sources". Delete the old blocks, moving their unique checks into the blocks of R46.
  - The pairs:
    - the order of `tabs.ungroup`: [6433–6450](/browser-stub/browser-stub.test.js#L6433) and R46.02, R46.03
      ([7486–7504](/browser-stub/browser-stub.test.js#L7486)) — the same scene, the same call, the same
      logs;
    - the order of `tabGroups.onRemoved` of groups without tabs:
      [6452–6465](/browser-stub/browser-stub.test.js#L6452) and R46.04
      ([7519–7537](/browser-stub/browser-stub.test.js#L7519));
    - the events of `tabGroups.update`: [6609–6629](/browser-stub/browser-stub.test.js#L6609) and R46.05
      ([7539–7555](/browser-stub/browser-stub.test.js#L7539));
    - the log of `tabGroups.move`: [6654–6675](/browser-stub/browser-stub.test.js#L6654) and R46.06
      ([7557–7576](/browser-stub/browser-stub.test.js#L7557)).
  - The name of the test [6597](/browser-stub/browser-stub.test.js#L6597) says "the Firefox sources,
    ext-tabGroups.js", and the facts are measured by R46. The caption
    [7043–7044](/browser-stub/browser-stub.test.js#L7043) says that there is no fact for a pin next to an
    activation or a sound, and R46.25 measures it for a tab without a group; "not modeled" is a tab of a
    group only.
  - Decision 18 of `design.md`: a fact measured anew changes this test in one pass. Now R46.02, R46.04,
    R46.05 and R46.06 are edited in two places, and a copy without a number is easy to miss.
  - In the old blocks only: the answer of `tabGroups.update` and `update(groupId, {})`, the answer of
    `tabGroups.move` and an error of the schema — move them into the blocks of R46. The price: about −55
    lines.
  - Decision: task 17.8. The old blocks are gone; the answers of `tabGroups.update` and `tabGroups.move`,
    `update(groupId, {})`, a move with the window of the group and an error of the schema stand in R46.05
    and R46.06; the name of the test and the caption at the pin are corrected.
- [x] ✅ `throwsNotModeled` accepts any `NotModeledError`, and its second check is always true. Require the
  text of the branch and compare the thrown error with the recorded one.
  - [throwsNotModeled](/browser-stub/browser-stub.test.js#L17) by default takes `message = /./`, and 21
    calls do not set the text. An example: the test `tabs.update(created.id, {highlighted: true})`
    ([5106](/browser-stub/browser-stub.test.js#L5106)) will pass even if another branch "not modeled" works
    first.
  - The test of the scenario "An argument the browser accepts and the model does not know"
    ([667](/browser-stub/browser-stub.test.js#L667)) passes `/tabs\.update/`: every text "not modeled" of
    this method begins so.
  - `assert.equal(profile.notModeled.pop()?.name, 'NotModeledError')` is true for any element of the list:
    only a `NotModeledError` gets there.
  - For a promise there is no pair: `assert.rejects(…, {name: 'NotModeledError'})` and
    `assert.match(profile.notModeled.pop().message, …)` are written next to each other by hand about 11
    times, and nothing connects the rejection with the record.
  - How to fix: `message` is required; the error thrown by the call is compared with
    `profile.notModeled.pop()` as the same object; next to it `rejectsNotModeled(profile, promise, message)`
    with the same check. The price: about 22 regular expressions from the texts `notModeled(…)` of the stub
    and 5 lines of the helper.
  - Decision: task 17.8. `message` is required, `takeNotModeled` checks that the profile recorded exactly
    one error and its text is of the same branch; for a promise — `rejectsNotModeled`.
- [x] ✅ The polling loop in [logDownload](/browser-stub/browser-stub.test.js#L131) is not limited: a
  regression hangs the whole run instead of failing the test. Limit the number of turns.
  - The loop ([157–168](/browser-stub/browser-stub.test.js#L157)) waits for a timer of a context, every turn
    puts a new entry of the clock, and `STEP_LIMIT` works only inside `settled()` and `wait()`.
  - A scenario: a regression leaves the download of R33.01, R33.05 or R33.08 in `in_progress`, and
    `npm run test` turns without an end and without a message.
  - How to fix: a counter of turns and `assert.ok(turn < 1000, …)` before `nextTurn()`. The price: 2 lines.
  - Decision: task 16.6, the counter `turns` and a limit of a thousand turns.
- [x] ✅ The tests read fields of the add-on of the profile that are not among the tools. Name the needed
  fields tools, read the rest through the tools.
  - `profile.addon.contexts` ([2181](/browser-stub/browser-stub.test.js#L2181),
    [2204](/browser-stub/browser-stub.test.js#L2204), [8621](/browser-stub/browser-stub.test.js#L8621)),
    `profile.addon.storage.session` ([2024](/browser-stub/browser-stub.test.js#L2024)),
    `profile.addon.manifest.version` ([2061](/browser-stub/browser-stub.test.js#L2061)),
    `profile.addon.uuid` (18 places), `profile.addon.origin`. The header of
    [browser-stub.js](/browser-stub/browser-stub.js) and the README name for `profile.addon` only
    `background`, `open`, `contentScript`, `localStorage`, `reload`, `disable`, `enable`.
  - The test [2031](/browser-stub/browser-stub.test.js#L2031) compares the time of the write with
    `fresh.started + 1`: it is the number of trips of [listeners.js](/addon/src/js/listeners.js) before the
    write (one `storage.session.get`) with `TRIP = 1`. One more read in `listeners.js` will break the test
    of the stub, although the stub is right.
  - The ways:
    - [x] (recommended) Name `uuid`, `origin` and `contexts` (for reading) tools in the header and the
      README: otherwise a test will not find a popup that `browserAction.openPopup` opened. The rest through
      the tools: the value is `profile.snapshot().storage.session`, the time of the write is
      `profile.calls('storage.session.set')[0].time`, the version is from the file of the manifest, which
      the test reads already ([1995](/browser-stub/browser-stub.test.js#L1995)).
    - [ ] Name everything the tests read now tools.
  - Decision: task 17.8, the first way.
- [x] ✅ Two tests wait for the steps of the stub by a number and not by a state. Wait for the state the test
  speaks about.
  - [3512](/browser-stub/browser-stub.test.js#L3512): `background.setTimeout(resolve, 2)` before
    `downloads.cancel` — "2" is the number of trips of the stub until the bytes come, not a fact. When
    `TRIP` or the order of the steps of a download changes, the cancel will get into another branch with an
    unclear error. How to fix: wait for `downloads.search` where `bytesReceived === totalBytes`.
  - [8312](/browser-stub/browser-stub.test.js#L8312): an extra `tabs.get` as a pause of one trip before the
    check of `status: 'loading'`; it rests on `TRIP = 1` and on the delay of the start of a load
    `call.latency + TRIP`. How to fix: close the tab from the listener `onBeforeRequest` that holds the
    request — that is the very scene of the comment.
  - The price: about 6 lines.
  - Decision: task 17.8. The tab that `webRequest` holds is closed by the listener itself.
    `downloads.cancel` has nothing to wait for: the bytes come on the third trip, the end on the fourth, and
    `downloads.search` reads at the moment of the call. So the wait of two trips stayed, and the comment
    names the reason.
- [x] ✅ Two tests compare only a part of the result, and an extra event or a dropped link passes. Compare
  whole.
  - R9.04 ([8033](/browser-stub/browser-stub.test.js#L8033)): `events.take().slice(0, 12)` drops everything
    after the twelfth line, and `.replace(…)` does nothing: the line of a load in the first twelve would not
    match anyway. An extra `tabGroups.onCreated` or a focus after the twelfth line passes. The same 12 lines
    are written twice ([8005](/browser-stub/browser-stub.test.js#L8005)). How to fix: one constant and the
    whole log without the lines of loads, like `withoutLoads`
    ([4685](/browser-stub/browser-stub.test.js#L4685)).
  - [4660](/browser-stub/browser-stub.test.js#L4660): after the opener tab is closed one link is checked, by
    the index `[3]`; the links `c1→p`, `c3→p`, `c4→p` are not looked at, and a model that would drop them
    too passes. How to fix: `assert.deepEqual(await scene.links(), [...])`.
  - The price: about −13 lines.
  - Decision: task 17.8: a constant of the log R9.04 and the whole log without the lines of loads;
    `scene.links()` whole.
- [x] ✅ Steps that many tests need are written in every test anew, and the same names mean different things.
  Add them to the common helpers.
  - "A call, then the line `resolved`": three local functions with different behavior — `createLogged`
    ([4683](/browser-stub/browser-stub.test.js#L4683), through `.finally` writes the line after a refusal
    too), `moveLogged` ([5667](/browser-stub/browser-stub.test.js#L5667)), `linesOf`
    ([7465](/browser-stub/browser-stub.test.js#L7465)) — and about 15 places by hand
    ([5017](/browser-stub/browser-stub.test.js#L5017), [7102](/browser-stub/browser-stub.test.js#L7102) and
    others). In [logNotifications](/browser-stub/browser-stub.test.js#L92) it is `log.call`, in
    [watchStrip](/browser-stub/browser-stub.test.js#L247) there is no pair.
  - The lines of groups: `joins` and `leaves` with a hard-coded 🟥
    ([6390](/browser-stub/browser-stub.test.js#L6390), [6722](/browser-stub/browser-stub.test.js#L6722)) and
    `joins(square, …)` ([7461](/browser-stub/browser-stub.test.js#L7461)); `gone` as a constant
    ([6721](/browser-stub/browser-stub.test.js#L6721)) and as a function
    ([7156](/browser-stub/browser-stub.test.js#L7156)); `colored`
    ([6599](/browser-stub/browser-stub.test.js#L6599), [7283](/browser-stub/browser-stub.test.js#L7283) and
    once more in the line [7544](/browser-stub/browser-stub.test.js#L7544)).
  - The steps of a scene: `point` ([5465](/browser-stub/browser-stub.test.js#L5465) and
    [5987](/browser-stub/browser-stub.test.js#L5987), the second understands `null` as `-1`), `activate`
    ([5187](/browser-stub/browser-stub.test.js#L5187), [5988](/browser-stub/browser-stub.test.js#L5988)),
    one scene of an opener tab three times ([5179](/browser-stub/browser-stub.test.js#L5179),
    [5695](/browser-stub/browser-stub.test.js#L5695), [6235](/browser-stub/browser-stub.test.js#L6235)).
  - The end of the profile by hand (`afterHooks`) — three copies with one comment
    ([637](/browser-stub/browser-stub.test.js#L637), [978](/browser-stub/browser-stub.test.js#L978),
    [1025](/browser-stub/browser-stub.test.js#L1025)).
  - "Show a notification and reset the log" — a local `show`
    ([2759](/browser-stub/browser-stub.test.js#L2759)) and the same three lines by hand
    ([2718](/browser-stub/browser-stub.test.js#L2718), [2860](/browser-stub/browser-stub.test.js#L2860),
    [2873](/browser-stub/browser-stub.test.js#L2873)).
  - How to fix: `log.call(label, promise)` in `watchStrip` and the lines of groups next to it;
    `activate(name)` and `point(name, opener)` in [buildScene](/browser-stub/browser-stub.test.js#L191);
    `launchEndedByHand(options)`; `log.shown(id)` in `logNotifications`. The price: about −60 lines, every
    step has one behavior.
  - Decision: task 17.8. `log.call(label, promise)` of `watchStrip` and `logNotifications` writes the line
    of the answer and gives the answer: `createLogged` and `moveLogged` stand on it, `linesOf` and the
    hand-made lines are gone. The lines of groups `joins`, `leaves`, `gone`, `colored` are next to
    `watchStrip`; `activate` and `point` — in `buildScene`;
    `childScene(t, properties, {activeBefore, cells, others})`; `launchEndedByHand(options)`;
    `log.show(id)`.
- [x] ✅ The run of R43.11 on Linux showed the showing of a notification too: `notifications.onShown` came
  after the answer of `create`, as on Windows for a notification with an icon
  ([BEHAVIOR-NOTIFICATIONS.md](/docs/BEHAVIOR-NOTIFICATIONS.md) §12, §2). The model
  [notifications.create](/browser-stub/browser-stub.js#L3254) does not do it on Linux: the notification is
  in the list at once, and a listener of `notifications.onShown` gives a record in `profile.notModeled`.
  Show on Linux the first notification with an icon after the answer, as on Windows?
  - One case is measured: the first notification of an id with an icon. Without an icon, over a notification
    of the same id and `clear` are not measured on Linux and stay "not modeled".
  - The add-on does not listen to `notifications.onShown`, it does not get in the way of a test of the
    add-on.
  - Decision: task 17.7. Yes: on Linux the first notification of an id with an icon is shown after the
    answer (`isLeftAlertMeasured`), and `notifications.onShown` comes; without an icon, over a notification
    of the same id and `clear` are "not modeled".
- [x] ✅ Six places throw to the test a `NotModeledError` with the name of the subject and not of the tool
  that the test called. Name the tool, as after the finding about `notModeledByUser`.
  - The places:
    - `launch`: [parseManifest](/browser-stub/browser-stub.js#L1480) names `the manifest of the add-on`
      twice — the version of the manifest and a branch of the schema
      ([1493](/browser-stub/browser-stub.js#L1493)); [isNewerVersion](/browser-stub/browser-stub.js#L2632)
      names `runtime.onInstalled`, [listLocales](/browser-stub/browser-stub.js#L2918) — `i18n`;
    - `profile.addon.contentScript` ([1641](/browser-stub/browser-stub.js#L1641)) names
      `the content script`;
    - `profile.user.answerPermissionRequest`, an answer after the page that asked was closed
      ([3147](/browser-stub/browser-stub.js#L3147)), names `permissions.request`.
  - The test reads `"i18n" is not modeled`, and it called `launch`. The text looks like an error thrown into
    the code of the add-on, although the profile did not record it and the test does not take it.
  - The name [notModeledByUser](/browser-stub/browser-stub.js#L5218) speaks of the user, and
    `profile.restart` and `profile.addon.open` call it already too.
  - How to fix: the six places throw through this function with the name of the tool — `launch`,
    `profile.addon.contentScript`, `profile.user` — and the subject goes to the beginning of `what`:
    `the manifest of the add-on: a manifest of a version other than 2`. The README names the rule whole,
    without exceptions. The price: about 6 lines; check the regular expressions of the tests that catch
    these texts.
  - The name of the function:
    - [x] (recommended) `notModeledByTool(what, tool = 'profile.user')`: the name says who throws. About 40
      calls change mechanically.
    - [ ] Leave `notModeledByUser`: gestures are the majority of the calls.
  - Decision: the function is named [notModeledByTool](/browser-stub/browser-stub.js#L5216), 40 calls
    changed the name only. Six places throw through it:
    - `launch` — a manifest of another version and a branch of the schema of the manifest, the order of
      versions of `runtime.onInstalled`, the locale of `i18n`;
    - `profile.addon.contentScript` — a tab that is not on a web page;
    - `profile.user` — an answer to `permissions.request` after the page was closed.

    The subject stands at the beginning of the text of the branch. The README names the rule without
    exceptions, decision 35 of `design.md` too.

Findings of the check of what was done in groups 16 and 17.

- [x] ✅ On Linux a gesture acts on a notification that is not shown yet, and `notifications.onShown` comes
  after the end of the notification. Require the showing where the moment of the showing is modeled.
  - [assertListedAlertShown](/browser-stub/browser-stub.js#L3282) checks `isShown` on Windows only. Task
    17.7 added the showing after the answer on Linux
    ([notifications.create](/browser-stub/browser-stub.js#L3294),
    [showAlertLater](/browser-stub/browser-stub.js#L3269)), and did not touch the check of the gesture.
  - A scenario, checked by a run: `platform: 'linux'`, `await notifications.create('a', NOTIFICATION)` and
    at once `profile.user.closeNotification('a')`. The add-on hears `closed a true`, then `shown a`, and the
    list is empty: a notification is shown that is no more. With `clickNotification` — `clicked a` before
    `shown a`. On Windows both gestures throw `"a" is not a notification whose alert is shown`.
  - The [README](/browser-stub/README.md) says: both gestures act on a notification that is on the screen.
  - How to fix: the check requires the showing when it is modeled —
    `notification.shownStep && !notification.isShown`. On Windows it is the same condition: every
    notification there has either `isShown` or an entry of the showing. On Linux without an icon the moment
    of the showing is not modeled, and the check, as now, requires only an entry in the list. The price: 1
    line.
  - Decision: done as proposed. Decision 37 of `design.md`, task 20.5; two tests "notifications on Linux: …
    acts on an alert that is not shown yet".
- [x] ✅ On Linux `notifications.clear` before the showing silently cancels the showing, and what the system
  says then is not measured. Record "not modeled" for `notifications.onShown` too.
  - [notifications.clear](/browser-stub/browser-stub.js#L3380) cancels the entry of the showing, as on
    Windows (§4: the notification never appears), and outside Windows records `notifications.onClosed` only.
  - A scenario: on Linux the add-on listens to `notifications.onShown` only, creates a notification with an
    icon and clears it at once. `onShown` does not come, and `profile.notModeled` is empty: the fact of
    Windows is applied to Linux without a mark. The add-on does not listen to `notifications.onShown`, it
    does not get in the way of a test of the add-on now.
  - How to fix: outside Windows, when the showing is still ahead,
    `recordUnmeasuredAlertEvent(addon, 'notifications.onShown')`. The price: 2 lines.
  - Decision: done as proposed. Decision 37 of `design.md`, task 20.5; the test "notifications on Linux: a
    clear right at the answer of a create with an icon".
- [x] ✅ The events of the membership in groups that a stop of the add-on started are checked only at the end
  of the next gesture. Check them at the end of the stop itself.
  - [stopAddon](/browser-stub/browser-stub.js#L2684) closes the tabs of the pages of the add-on with
    `tellingOfUser(profile)` ([2695](/browser-stub/browser-stub.js#L2695)), and
    [tellingOfUser](/browser-stub/browser-stub.js#L5244) puts the object into `profile.tellings`. This list
    is checked by the wrapper of the gestures `profile.user` ([8930](/browser-stub/browser-stub.js#L8930)).
  - `stopAddon` is called not by gestures: `profile.addon.disable()`, a reload of the add-on
    (`profile.addon.reload()` and the entry of the clock of `runtime.reload()`) and `profile.restart()`. A
    forgotten event of a stop will come up at the end of another gesture with its name, and without a
    gesture — never. Now `removeTabs` always ends with `tellMembership`, and there is no error.
  - The same object gives the stop `notModeledByUser`: "not modeled" of a close of a tab on a reload names
    `profile.user`.
  - How to fix: the stop has a check of its own —
    `assertToldAll(profile, [telling], 'the stop of the add-on')` right after `removeTabs`, and the object
    does not go into the list of the gestures. Better one function "a step of the strip that the browser
    itself makes": it gives the object, runs the step and checks the object at its end; `closeLoadedTabsOf`
    and other steps outside a call would take it too. The price: 3–6 lines.
  - Decision: done. The stop tells with its own object and checks it at its end, "not modeled" of this step
    names `the stop of the add-on`. The common function "a step of the strip outside a call" is
    `tellingAtOnce`, a gesture of the user takes it too. Decision 37 of `design.md`, task 20.5. There is no
    test: it is an error of a model, a test does not reach it.
- [x] ✅ No test of the stub goes through the new branches of groups 16 and 17. Add a test per branch.
  - The branches:
    - the handler of `profile.network` gives not a `Response`: `fetch`, `XMLHttpRequest`, a download
      ([askNetwork](/browser-stub/browser-stub.js#L843));
    - `XMLHttpRequest` with an answer whose body cannot be read
      ([1046](/browser-stub/browser-stub.js#L1046));
    - a model or a gesture left an event of a group unsent
      ([assertToldAll](/browser-stub/browser-stub.js#L5255)): through a model of the test `profile.handle`
      that changes a group without `tellMembership`, if it can be reached without an edit of the stub;
    - a name of `CONTEXT_NAMES` without a value in the context
      ([1824](/browser-stub/browser-stub.js#L1824));
    - an event with an answer sent as an event without an answer, and the other way round
      ([sentSchemeOf](/browser-stub/browser-stub.js#L2333));
    - a `NotModeledError` of a tool with the name `profile.restart` and `profile.addon.open`.
  - The price: about 6 tests. A branch that a test does not reach without an edit of the stub is named by a
    decision of `design.md` and not by a test.
  - Decision: there are tests of the handler of `profile.network` without a `Response` (`fetch`,
    `XMLHttpRequest`, a download), of an answer with an unreadable body, of an event with an answer that a
    model of the test sends, of a `NotModeledError` of the tool `profile.restart`. Three branches that a
    test does not reach are named in decision 37 of `design.md`. Tasks 20.3 and 20.5.
- [x] ✅ [download-schemas.js](/browser-stub/download-schemas.js) silently skips a line of `SCHEMA_FILES` of
  another form. Compare the number of the lines of the list with the number of the read ones.
  - The list is read by a regular expression ([32](/browser-stub/download-schemas.js#L32)). The check of
    task 17.6 catches a list from which nothing is read, and a folder that is not of `FOLDERS`.
  - A scenario: a line in double quotes or with a path of another form was added to the list. The script
    does not see it: the file is not downloaded and not deleted, and the schema of this line silently stays
    old.
  - How to fix: take the text of the array between `const SCHEMA_FILES = [` and `];` and require that every
    non-empty line of it matches the expression. The price: about 4 lines.
  - Decision: done as proposed. Decision 37 of `design.md`, task 20.5. The run `160.0`: 66 files, nothing
    changed.

Findings of the universal stub (decision 36 of `design.md`, group 19 of `tasks.md`):

- [x] ✅ **The add-on under test.** It is always `addon/src`:
  [ADDON_ROOT](/browser-stub/browser-stub.js#L134), there is no key of `launch` for another root. How does a
  test name its add-on?
  - [ ] A key of `launch` with the root of the add-on, required: the tests of STG name `addon/src`
    themselves.
  - [ ] The same key with the default `addon/src`: a tie to STG stays in the stub.
  - [ ] A module of the tests of STG in `addon/test/` that calls `launch` with the root of STG.
  - Decision: none of the three ways, so the developer decided. The add-on is named by the query of the
    address of the stub, as in [listeners.js](/addon/src/js/listeners.js):
    `browser-stub.js?addonRoot=../addon/src/`.
    - The key is required, without a default.
    - The path is counted from the folder of the stub.
    - One instance of the stub per process.

    Decision 36 of `design.md`, task 19.2.
- [x] ✅ **The names of `browser.*`.** [SURFACE](/browser-stub/browser-stub.js#L292) is written by `round-42`
  for the manifest of STG: the keys `browser_action`, `sidebar_action`, `commands` and its permissions
  ([SURFACE_MANIFEST](/browser-stub/browser-stub.js#L431)); `proxy`, `test`, `experiments` are removed from
  `BACKGROUND`, `browserSettings` stands under an optional permission by the published version (decision
  22). Another manifest is not launched by [assertSurfaceManifest](/browser-stub/browser-stub.js#L1528). How
  does the stub get the names of any manifest?
  - The coverage goes from the needs of an add-on, so the developer decided (decision 36 of `design.md`):
    - the models are made by STG, to cover what STG needs, and the names of `browser.*` are given by the
      rule of Firefox (the decision below);
    - what STG does not have is "not modeled";
    - for another add-on the stub is extended to its needs, without cutting anything.
  - [ ] `round-42` measures what every permission and every key of the manifest adds separately, and
    `SURFACE` is assembled from the parts.
  - [x] (recommended) The names are taken from the schemas of Firefox (`permissions` and `allowedContexts`
    of the entries, decision 31), and `round-42` stays a check of the schemas against the browser.
    - Decision: the names are taken from the schemas of Firefox by the rule of Firefox, the rule lives in
      [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js). There is no check against
      `round-42`: the stub is separate from all the add-ons and from the harness, so the developer decided.
      - What the browser does the stub takes from the Firefox sources and from MDN.
      - `test-addon` is needed only for what the sources definitely do not say or what cannot be determined
        by them.
      - Where the browser differs from the sources, it is a fact: a `§` in `docs/BEHAVIOR-*.md` and a test
        in the test of the stub.
      - `SURFACE`, `SURFACE_MANIFEST` and `assertSurfaceManifest` go away.

      Decision 36 of `design.md`, task 19.3.
- [x] ✅ **The test of the stub.** [browser-stub.test.js](/browser-stub/browser-stub.test.js) loads the
  modules of STG ([constants.js](/addon/src/js/constants.js), [logger.js](/addon/src/js/logger.js),
  [background.js](/addon/src/background.js) and others) and compares `SURFACE` with
  [surface-names.js](/test-addon/surface-names.js). What is to be done with it?
  - [ ] The test stays on the modules of STG.
  - [x] A small add-on of the test's own next to the test, and the end-to-end tests of STG go to
    `addon/test/`.
    - Decision: the test of the stub is self-contained, so the developer decided.
      - Next to it is a small add-on of the test's own.
      - The test takes neither the modules of STG nor the files of `test-addon`.
      - The test that checks that the stub covers STG lies in `addon/test/`.
      - The comparison with [surface-names.js](/test-addon/surface-names.js) goes away together with
        `SURFACE` (the finding "The names of `browser.*`").

      Decision 36 of `design.md`, task 19.4.
- [x] ✅ **The rule of a universal module.** The section of [CLAUDE.md](/CLAUDE.md) "A universal module keeps
  its promise for any add-on" names [listeners.js](/addon/src/js/listeners.js),
  [lang.js](/addon/src/js/lang.js) and the modules of the plugins. Does it extend to the stub when it is
  universal?
  - Decision: yes, so the developer decided. The section names the stub too when it is ready: task 19.5,
    decision 36 of `design.md`.
- [x] ✅ **An add-on without `_locales`.** [listLocales](/browser-stub/browser-stub.js#L2809) always reads
  the folder `_locales/`, and `launch` of an add-on without it falls with `ENOENT`. Firefox loads such an
  add-on: without `default_locale` it has no locales, and `i18n.getMessage` gives an empty string (MDN). The
  add-ons of the test `fixtures/` keep `_locales` for now to go around it. Do it in group 19: an add-on
  without `default_locale` has no locales? The price is 2–3 lines and a test.
  - Decision: done. An add-on without `default_locale` has no locales; its test is the new add-on
    [fixtures/bare-addon/](/browser-stub/fixtures/bare-addon/manifest.json) and the file
    [bare-addon.test.js](/browser-stub/bare-addon.test.js). Decision 37 of `design.md`, task 20.5.

Findings of group 20 (decision 37 of `design.md`):

- [x] ✅ **The text `Illegal URL` for an address that changes when it is serialized.**
  `BEHAVIOR-CREATE-TABS.md` §16 says: the refusal names the address "as passed". By the sources
  (`ext-tabs.js`, `context.uri.resolve`) the text is built after the address is read relative to the page,
  that is, it names the whole address and in its serialized form. The measured rows of §16, §20 and §31 do
  not tell it apart: the address in them does not change when it is serialized.
  - The stub goes by the sources: the [README](/browser-stub/README.md), the section about what
    `tabs.create` takes as an address.
  - A scenario where the answers differ: `tabs.create({url: '../manage/manage.html'})` with an address the
    browser rejects, or an address with letters that are not ASCII, longer than the limit of §20.
  - [x] (recommended) Leave it by the sources: they say it without a choice, and the add-on does not read
    the text of the refusal.
    - Decision: left by the sources, nothing changes. The test "the length limit counts the serialized
      address" in [browser-stub.test.js](/browser-stub/browser-stub.test.js) checks the serialized address.
  - [ ] Measure with one line in `test-addon` and make the words of §16 precise.
- [x] ✅ **An error of a model inside a stop of the add-on throws in an entry of the clock.**
  [stopAddon](/browser-stub/browser-stub.js#L2623) checks its telling about the closed tabs at its end
  ([assertToldAll](/browser-stub/browser-stub.js#L5270)). When the stop goes from the entry of the clock of
  `runtime.reload()`, the throw is an unhandled error of the process of Node, and the rest of the stop does
  not run.
  - It happens only on an error of the model itself: `removeTabs` always ends with a telling about the
    groups, and a test does not reach this branch.
  - [x] (recommended) Leave it: an error of the author of a model is seen in the very first run, and seen
    loudly.
    - Decision: left, the code does not change.
  - [ ] Not throw in the stop, only record into `profile.mistakes`: the test will fail at its end, the
    profile will stop whole. The price: 3–4 lines.
