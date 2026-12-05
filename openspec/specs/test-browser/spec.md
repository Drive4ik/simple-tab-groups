# test-browser Specification

## Purpose

The browser that the tests of an add-on run in under Node ([browser-stub.js](/browser-stub/browser-stub.js)): what
it promises to a test that loads the real modules of the add-on under test into the pages of a profile and checks
them against the browser: the facts measured in `docs/BEHAVIOR-*.md`, the sources of Firefox and MDN. Any add-on of
manifest version 2 can be the add-on under test.

### Terms

| Term | Meaning |
| - | - |
| profile | what `launch(t, options)` returns: one browser with one state — windows, tabs, storages, permissions, add-ons, the clock |
| context | one loaded page of the add-on: the background, the popup, the sidebar, a page in a tab or a content script; a context has its own `self`, `location`, `browser` and its own instances of the modules |
| add-on under test | `profile.addon`: the add-on whose modules the test loads; the query of the stub names its folder, `?addonRoot=<folder>/` |
| sample add-on | [fixtures/sample-addon/](/browser-stub/fixtures/sample-addon/manifest.json): the add-on under test of the scenarios, unless a scenario names another. Its module `/js/page.js` exports the manifest it read (`MANIFEST`) and the name of the page that loaded it (`NAME`), `/js/channel.js` the name its query gives (`CHANNEL_NAME`), `/js/startup.js` reads an icon through `fetch` and writes `localStorage` while it loads |
| other add-on | `profile.extension(id)`: an add-on of the same profile whose actions the test writes |
| model | the code of the stub that runs a method of `browser.*` over the state of the profile; it rests on a `§` of `docs/BEHAVIOR-*.md`, on the sources of Firefox, on the contract of MDN or on what a published add-on has relied on for years |
| clock | the time of the profile in milliseconds: `Date.now()` of the contexts and the browser read it (`tab.lastAccessed`, alarms) |
| one-shot timer | `setTimeout` of a context |
| calendar | `setInterval` of the contexts and the alarms of `browser.alarms`: what fires as the clock goes and does not move the clock by itself |

## Requirements

### Requirement: The query of the stub names the add-on under test

The stub SHALL take the add-on under test from the query of its own address: `addonRoot`, the folder of the add-on
from the folder of the stub, ending with `/`. The key has no default. A query of a wrong form fails the load of the
stub and names the cause. One process holds one instance of the stub: a second query fails its load.

#### Scenario: A test names its add-on

- **WHEN** a test imports `./browser-stub.js?addonRoot=./fixtures/sample-addon/`, launches a profile and opens the
  background
- **THEN** `browser.runtime.id` of the background is `sample-addon@browser-stub`, the id of the manifest of that
  folder, and `browser.runtime.getManifest().name` is the name of that manifest

#### Scenario: A query of a wrong form

- **WHEN** a process of Node imports the stub with one of the queries of the table below
- **THEN** the import fails, and the error names the cause of the row

| Query | The cause the error names |
| - | - |
| no query | `"addonRoot" is required` |
| `?addonRoot=./fixtures/sample-addon/&x=1` | `Unknown key "x"` |
| `?addonRoot=./fixtures/sample-addon/&addonRoot=./fixtures/sample-addon/` | `A key twice` |
| `?addonRoot=./fixtures/sample-addon` | `Invalid value of "addonRoot"` |
| `?addonRoot=./fixtures/` | `holds no manifest.json` |

#### Scenario: A second instance in one process

- **WHEN** a process of Node imports the stub with `?addonRoot=./fixtures/sample-addon/` and then with
  `?addonRoot=./fixtures/plain-addon/`
- **THEN** the second import fails with an error that says the stub is loaded a second time in one process

### Requirement: A context loads the modules of the add-on unchanged

A context SHALL load the modules of the add-on under test from disk as they are, through
`context.import(specifier)`. An import that starts with `/` is read from the root of the add-on. Each context gets
instances of the modules of its own. The same address with the same query in one context is one instance. The query
of a module reaches `import.meta.url` with nothing added.

#### Scenario: Two contexts get instances of their own

- **WHEN** the test opens the background and the page `/options/options.html` and calls
  `context.import('/js/page.js')` in each
- **THEN** the two results are different objects; `NAME` of the first is `background`, of the second `options`

#### Scenario: The same module twice in one context

- **WHEN** the test calls `background.import('/js/channel.js?channel=cloud')` twice
- **THEN** both calls give one object, its `CHANNEL_NAME` is `cloud`

#### Scenario: Another query is another instance

- **WHEN** the test calls `import('/js/channel.js?channel=cloud')` and `import('/js/channel.js?channel=notes')`
  in one context
- **THEN** the results are different objects with `CHANNEL_NAME` `cloud` and `notes`

#### Scenario: A module that needs the page at its load

- **WHEN** the test calls `background.import('/js/startup.js')` in a background that was just opened
- **THEN** the module loads without an error: it read its icon through `fetch` and wrote the key `startup/page` into
  `localStorage` of the add-on with the value `background`

### Requirement: Every context of a profile sees one state

The contexts of one profile SHALL work with one state of the browser. What one context writes, another context
reads. `localStorage` and `BroadcastChannel` are shared by the pages of one add-on; each context has its own
`sessionStorage`. A page of the add-on in a tab of a container shares the two only with the pages of that container
(`BEHAVIOR-CREATE-TABS.md` §19), and a content script has those of its web page, not of the add-on.

#### Scenario: A page reads what the background wrote

- **WHEN** the background calls `browser.storage.local.set({testKey: 1})`, and after the answer the page calls
  `browser.storage.local.get('testKey')`
- **THEN** the page gets `{testKey: 1}`

#### Scenario: A page hears a broadcast of the background

- **WHEN** the background and the page created a `BroadcastChannel` with one name, and the background posts a
  message to it
- **THEN** the page gets a `message` event with a copy of the message; the background does not get its own message

#### Scenario: Session storage of a page is its own

- **WHEN** the page writes `sessionStorage.a = '1'`, and the background reads `sessionStorage.a`
- **THEN** the background gets `undefined`

### Requirement: An answer and its events come in the recorded order

The answer of a call and its events SHALL come in the order and in the shape recorded in the `§` of the model of the
method. An event goes to the contexts open when it is sent, and each of them that has a listener when it comes gets
it; a page opened later gets none of it.

#### Scenario: The first write of a storage key

- **WHEN** `storage.local` has no key `testKey`, the background and the page listen to `storage.local.onChanged`, and
  the background calls `browser.storage.local.set({testKey: true})`
- **THEN** first `set` resolves, then both contexts get a change where `testKey` has both properties, `oldValue` is
  `undefined` and `newValue` is `true` (`BEHAVIOR-STORAGE.md` §1, §4, §5)

#### Scenario: The same value written again

- **WHEN** the key `testKey` holds `{a: 1}`, and the background writes a new object `{a: 1}`
- **THEN** the listeners get an event whose `oldValue` and `newValue` are equal by content (§2)

#### Scenario: A removal of a key

- **WHEN** the key `testKey` holds `false`, and the background calls `browser.storage.local.remove('testKey')`
- **THEN** the listeners get a change that has `oldValue` and no property `newValue` (§1)

#### Scenario: A removal of an absent key

- **WHEN** `storage.local` has no key `testKey`, and the background calls `browser.storage.local.remove('testKey')`
- **THEN** no listener is called (§1)

#### Scenario: The first write of a key of storage.sync

- **WHEN** `storage.sync` has no key `testKey`, the background listens to `storage.sync.onChanged`, and the
  background calls `browser.storage.sync.set({testKey: true})`
- **THEN** the listener gets a change that has `newValue` and no property `oldValue` (`BEHAVIOR-STORAGE.md` §8)

#### Scenario: A removal of an absent key of storage.sync

- **WHEN** `storage.sync` has no key `testKey`, the background listens to `storage.sync.onChanged`, and the
  background calls `browser.storage.sync.remove('testKey')`
- **THEN** the listener is called with an empty object of changes (`BEHAVIOR-STORAGE.md` §8)

#### Scenario: Two writes with no await between them

- **WHEN** the background calls `set({testKey: 1})` and right away `set({testKey: 2})`, without waiting for the first
- **THEN** each context gets the event of the first write before the event of the second, the second `set` resolves
  after the events of the first write, and `get('testKey')` after that gives `2` (§6)

#### Scenario: A page opened after an event was sent

- **WHEN** the background calls `browser.storage.local.set({testKey: 1})`, and after its answer the test opens the page
  `/options/options.html`, which listens to `storage.local.onChanged`
- **THEN** the listener of the page is not called

### Requirement: A method without a model refuses

A call of a method without a model SHALL throw `NotModeledError` with the name of the method. A subscription to an
event without a model and a branch of a method that has no fact throw the same way. The error is recorded in
`profile.notModeled`; an error the test did not take from the list fails the test at its end. The test gives a
model of its own through `profile.handle(name, run)`, for the lifetime of the profile.

#### Scenario: A call of a method without a model

- **WHEN** the method `tabs.captureTab` has no model, and the background calls `browser.tabs.captureTab(1)`
- **THEN** the call throws `NotModeledError`, its text has `tabs.captureTab`

#### Scenario: A call without a model the add-on swallowed

- **WHEN** the method `tabs.captureTab` has no model, the code of a context calls `browser.tabs.captureTab(1)` inside
  a `try` with an empty `catch`, and the test ends
- **THEN** the test fails, its report has this error with the name `tabs.captureTab`

#### Scenario: A model given by the test

- **WHEN** the test called `profile.handle('tabs.captureTab', () => 'data:image/jpeg;base64,AAAA')`, and the
  background calls `browser.tabs.captureTab(1)`
- **THEN** the call resolves with the string `data:image/jpeg;base64,AAAA`

#### Scenario: A model for a name the browser does not have

- **WHEN** the test calls `profile.handle('tabs.captureTabs', () => {})`
- **THEN** the call throws an error: `browser` has no such name

#### Scenario: An argument the browser accepts and the model does not know

- **WHEN** the background calls `browser.tabs.update(tabId, {autoDiscardable: false})` for a tab of the profile
- **THEN** the call throws `NotModeledError` at the moment of the call, its text has `tabs.update`, and the tab does
  not change

### Requirement: The names in browser follow the manifest and the context

The `browser` object of a context SHALL carry only the names that Firefox gives this kind of context under this
manifest and these granted permissions: the stub applies the rule of Firefox to the schemas of Firefox, for any
manifest. `runtime.getManifest()` gives the manifest as the browser keeps it: every key of the schema, `null` or its
default where the file has none. [BEHAVIOR-API.md](/docs/BEHAVIOR-API.md) records what is measured of both.

#### Scenario: An optional permission that is not granted

- **WHEN** the profile is launched without the permission `bookmarks` granted, and the background reads
  `browser.bookmarks`
- **THEN** the background gets `undefined`

#### Scenario: An optional permission granted at launch

- **WHEN** the profile is launched with `permissions: ['bookmarks']`, and the background reads
  `browser.bookmarks.create`
- **THEN** the background gets a function

#### Scenario: A content script

- **WHEN** the test opens a content script in a tab and reads `browser.tabs`, `browser.storage.session` and
  `browser.runtime.sendMessage`
- **THEN** the first two are `undefined`, the third is a function (`BEHAVIOR-API.md` §4)

#### Scenario: A permission granted while the contexts run

- **WHEN** the background and a page are open, the permission `bookmarks` is not granted, the background listens to
  `permissions.onAdded`, and the test calls `profile.user.grantPermission('bookmarks')`
- **THEN** the listener gets an event with `permissions: ['bookmarks']`, and `browser.bookmarks.getTree` is a
  function both in the background and in the page, without a reload of either (`BEHAVIOR-API.md` §6)

#### Scenario: A permission removed while the contexts run

- **WHEN** the permission `bookmarks` is granted, the background took `const {getTree} = browser.bookmarks`, and the
  background calls `browser.permissions.remove({permissions: ['bookmarks']})`
- **THEN** the call resolves with `true`, `browser.bookmarks` reads as `undefined` in the background and in the page,
  and the call `getTree()` refuses with the text `An exception was thrown` (`BEHAVIOR-API.md` §7)

#### Scenario: The manifest a module reads

- **WHEN** the background imports `/js/page.js` and reads its `MANIFEST`
- **THEN** `MANIFEST.options_page` is `null`, `MANIFEST.background.persistent` is `true`, and `MANIFEST.options_ui.page`
  is the whole address of the page, `moz-extension://<uuid>/options/options.html` (`BEHAVIOR-API.md` §5)

#### Scenario: A manifest without a permission and a key

- **WHEN** the add-on under test is `fixtures/plain-addon/`, whose manifest has the key `commands` and has neither
  the permissions `menus` and `tabHide` nor the key `browser_action`, and the background reads `browser.menus`,
  `browser.tabs.hide`, `browser.browserAction` and `browser.commands.getAll`
- **THEN** the first three are `undefined`, the fourth is a function

### Requirement: Time goes by itself

The clock SHALL run by itself, with no action of the test and no real wait. The stub runs answers, events and
one-shot timers in the order of their moments and moves the clock to the moment of each. The calendar fires when the
clock passes its moment. `profile.settled()` resolves when no call is on its way and no event or one-shot timer is
pending. `profile.wait(duration)` lets the given time pass.

#### Scenario: A promise of the add-on that waits inside

- **WHEN** the code of a context waits for `new Promise(resolve => setTimeout(resolve, 1000))`, and the test waits for
  this promise with `await`
- **THEN** the promise resolves, the test did not move the clock; `Date.now()` of the context has grown by 1000

#### Scenario: Timers and answers keep their order

- **WHEN** a context sets a timer of 70 ms, then a timer of 50 ms, then calls `browser.storage.local.get('a')`
- **THEN** first the answer of `get` comes, then the timer of 50 ms fires, then the timer of 70 ms

#### Scenario: The add-on is quiet

- **WHEN** a context set a timer of 30 seconds and an alarm of `browser.alarms` a day ahead, and the test calls
  `await profile.settled()`
- **THEN** by the time it resolves the timer has fired and the alarm has not

#### Scenario: A day passes

- **WHEN** the background created an alarm with `delayInMinutes: 1440` and listens to `alarms.onAlarm`, and the test
  calls `await profile.wait({days: 1})`
- **THEN** the listener is called once with the name of the alarm

#### Scenario: A chain of timers that never ends

- **WHEN** the code of a context waits for a `setTimeout` of 50 ms in an endless loop, and the test calls
  `await profile.settled()`
- **THEN** `settled` rejects with an error that lists the waiting timers and the place where each was set

### Requirement: A refusal has the shape the browser gives

A refusal of a call SHALL have the shape that the browser gives. The arguments of every call are checked by the
schemas of Firefox: an argument they refuse throws at the moment of the call with the text of the browser and does
not reject the promise. A refusal that the browser itself answers rejects
the promise with an error that has the text of the refusal, `fileName` equal to the string `undefined`,
`lineNumber` `0` and an empty stack.

#### Scenario: An id no tab has

- **WHEN** the background calls `browser.tabs.get(2147483647)`, and the profile has no tab with that id
- **THEN** the promise is rejected with an error with `message` `Invalid tab ID: 2147483647`, `fileName`
  `'undefined'`, `lineNumber` `0` and an empty `stack` (`BEHAVIOR-ERRORS.md` §1)

#### Scenario: An argument the schema refuses

- **WHEN** the background calls `browser.tabs.get(-1)`
- **THEN** the error is thrown at the moment of the call, a `.catch` chain on the result does not run (§2)

#### Scenario: An argument the schema refuses with no measured text

- **WHEN** the window holds the unpinned tab `a`, and the background calls `browser.tabs.update(a, {pinned: 'yes'})`
- **THEN** the call throws at the moment of the call an `Error` whose text begins with
  `Type error for parameter updateProperties` and ends with `for tabs.update.`, and the tab `a` stays unpinned

#### Scenario: A message nobody listens to

- **WHEN** the profile has only the background open, without a listener of `runtime.onMessage`, and the background
  calls `browser.runtime.sendMessage({})`
- **THEN** the promise is rejected with the error `Could not establish connection. Receiving end does not exist.` (§2)

#### Scenario: A refusal to a callback

- **WHEN** the background calls `browser.tabs.get(2147483647, callback)`, and the profile has no tab with that id
- **THEN** the call gives `undefined`, and `callback` is called with no argument while `browser.runtime.lastError` is
  an error with `message` `Invalid tab ID: 2147483647`, `null` again after it (the Firefox sources:
  `ExtensionCommon.sys.mjs`)

#### Scenario: An argument the schema refuses for a method without a model

- **WHEN** the method `extension.getViews` has no model, and the background calls `browser.extension.getViews('x')`
- **THEN** the call throws at the moment of the call the error `Incorrect argument types for extension.getViews.`,
  not `NotModeledError`, and `profile.notModeled` stays empty

### Requirement: The test makes the browser refuse

`profile.fail(name, error, {times})` SHALL make the next `times` calls of the method `name` reject with the error
`error`. After them the method works by its model. A refused call does not change the state of the profile.

#### Scenario: A storage read that fails three times

- **WHEN** the test called `profile.fail('storage.local.get', new Error('boom'), {times: 3})`, and the code of a
  context calls `browser.storage.local.get('a')` four times in a row, waiting for each
- **THEN** the first three calls are rejected with the error `boom`, the fourth resolves

### Requirement: The calls of the add-on are recorded

`profile.calls(name)` SHALL give the calls of the method `name` in the order of the calls: the context, the
arguments, the result or the error, and the moment by the clock. Without a name it gives the calls of all the
methods.

#### Scenario: The calls of one method

- **WHEN** the background called `browser.storage.local.set({a: 1})`, then the page called
  `browser.storage.local.set({b: 2})`, and the test calls `profile.calls('storage.local.set')`
- **THEN** the test gets two records in this order, the first with the context of the background and the arguments
  `[{a: 1}]`, the second with the context of the page and `[{b: 2}]`

### Requirement: The user and other add-ons act in the same browser

An action of the user (`profile.user.*`) and a call of another add-on (`profile.extension(id)`) SHALL change the
same state of the profile and send the same events as a call of the add-on under test. A gesture of the user exists
only where its events are measured or follow from the event itself.

#### Scenario: A click on a notification

- **WHEN** the background created a notification with the id `n1` and listens to `notifications.onClicked`, and the
  test calls `profile.user.clickNotification('n1')`
- **THEN** the listener of the background is called with `n1`

#### Scenario: A message of another add-on

- **WHEN** the profile has the enabled other add-on `other-addon@browser-stub`, the background listens
  to `runtime.onMessageExternal`, and the test calls
  `profile.extension('other-addon@browser-stub').sendMessage({action: 'greet'})`
- **THEN** the listener of the background gets the message and a sender with the `id` of that add-on, and the call
  of the test resolves with the answer of the listener

#### Scenario: The user disables another add-on

- **WHEN** the background listens to `management.onDisabled`, and the test calls
  `profile.user.disableExtension('other-addon@browser-stub')`
- **THEN** the listener gets the record of that add-on, and `browser.management.getAll()` of the background gives it
  with `enabled: false` after that

### Requirement: What lies outside the browser answers by the test

The network, the native messaging host and the downloads folder SHALL be fixtures of the test: the test reaches no
network and runs no program. A `fetch` of a context or a download of an address outside the add-on is answered by
`profile.network(url, handler)`, a message to the host by `profile.host(name, handler)`. An address without a
handler is rejected with `NotModeledError`. A file a download saved lies in `profile.downloadedFiles` under its path
from the downloads folder.

#### Scenario: A fetch of an address outside the add-on

- **WHEN** the test called `profile.network('https://api.example.com/', handler)`, and the background calls
  `fetch('https://api.example.com/gists/1', {method: 'POST', body: '{"a":1}'})`
- **THEN** `handler` got a request with this address, method and body, and the background reads from the answer
  what `handler` returned

#### Scenario: A fetch of an address without a handler

- **WHEN** the address `https://example.org/` has no handler of `profile.network`, and the background calls
  `fetch('https://example.org/')`
- **THEN** the promise is rejected with `NotModeledError`, and the error is recorded in `profile.notModeled`

#### Scenario: A message to the native host

- **WHEN** the profile is launched with `permissions: ['nativeMessaging']`, the test called
  `profile.host('sample_host', handler)`, and the background calls
  `browser.runtime.sendNativeMessage('sample_host', {action: 'get-version'})`
- **THEN** `handler` got the message, and the call resolves with what `handler` returned

#### Scenario: A file a download saved

- **WHEN** the background calls `browser.downloads.download` with a `Blob` address and
  `filename: 'backups/backup.json'`, and the download completed
- **THEN** `profile.downloadedFiles.get('backups/backup.json')` is a `Blob` with the same content

### Requirement: Several listeners of one event behave as in the browser

The listeners of one event in one context SHALL be called in the order they were added, and a listener that throws
does not stop the others. Each listener of an ordinary event gets its own copy of the arguments; the listeners of a
message get one object. The answers of several listeners of a message and of a blocking request are combined by
`BEHAVIOR-LISTENERS.md`.

#### Scenario: A listener that throws

- **WHEN** the background has three listeners of `tabs.onCreated`, the first throws an error, and a tab appears in
  the profile
- **THEN** all three are called in order, and the window of the background gets an `error` event with the thrown
  object (`BEHAVIOR-LISTENERS.md` §1, §2)

#### Scenario: A tab object of its own

- **WHEN** the background has two listeners of `tabs.onCreated`, the first writes a field into the tab it got, and a
  tab appears in the profile
- **THEN** the second listener does not see that field (§11)

#### Scenario: Two answers to one message

- **WHEN** the background has two listeners of `runtime.onMessage`, the first returns `Promise.resolve('L1')`, the
  second calls `sendResponse('L2')` right away, and the page calls `browser.runtime.sendMessage({})`
- **THEN** the page gets `L2` (§10)

#### Scenario: A message does not come back to its sender

- **WHEN** the background and the page listen to `runtime.onMessage`, and the page calls
  `browser.runtime.sendMessage({})`
- **THEN** the listener of the background is called, the listener of the page is not

### Requirement: The tab strip follows the recorded tables

Windows, tabs, hiding and native groups SHALL change by the tables of `BEHAVIOR-TABGROUPS.md`,
`BEHAVIOR-CREATE-TABS.md`, `BEHAVIOR-MOVE-TABS.md`, `BEHAVIOR-REMOVE-TABS.md` and `BEHAVIOR-OPENER.md`. An action on
a scene gives the same state and the same events that the table of its `§` records.

#### Scenario: A tab moved onto the slot of a group member

- **WHEN** the window holds the active `mover`, a group of `gr1`, `gr2`, `gr3`, then `high1` and `high2`, and the
  background calls `browser.tabs.move(mover, {index: 3})`
- **THEN** the order of the window is `gr1`, `gr2`, `gr3`, `mover`, `high1`, `high2`, `mover` became a member of the
  group, and the listeners got `tabs.onMoved`, then `tabs.onUpdated` with the new `groupId`
  (`BEHAVIOR-TABGROUPS.md` §1, R2.03)

#### Scenario: A tab moved onto the slot of a tab outside the group

- **WHEN** the window holds the active `low1`, a group of `gr1`, `gr2`, `gr3`, then `high1` and `mover`, and the
  background calls `browser.tabs.move(mover, {index: 4})`
- **THEN** the order of the window is `low1`, `gr1`, `gr2`, `gr3`, `mover`, `high1`, and `mover` is not in the group
  (`BEHAVIOR-TABGROUPS.md` §1, R2.08)

#### Scenario: The last visible tab removed

- **WHEN** the window holds the visible `v1` (active) and `v2` and the hidden `h1` and `h2`, and the background calls
  `browser.tabs.remove([v1, v2])`
- **THEN** the window is closed together with the hidden tabs; the listeners got `tabs.onRemoved` for `v2` with
  `isWindowClosing: false`, for `v1`, `h1`, `h2` with `isWindowClosing: true`, then `windows.onRemoved`; the call
  resolved (`BEHAVIOR-REMOVE-TABS.md` §1, R13.01)

#### Scenario: A hide of the active tab

- **WHEN** the window holds the active tab `a` and the tab `b`, and the background calls `browser.tabs.hide([a, b])`
- **THEN** the call resolves with a list of `b` only, without an error, the tab `a` stays visible, and the event
  `tabs.onUpdated` with `hidden: true` for `b` came before the call resolved
  (`BEHAVIOR-TABGROUPS.md` §9, `BEHAVIOR-CREATE-TABS.md` §62)

#### Scenario: A created tab is born blank

- **WHEN** the background calls `browser.tabs.create({url: 'https://example.com/'})` and, right after the answer,
  `browser.tabs.get` for the new tab
- **THEN** both answers carry a tab with the `url` `about:blank` (`BEHAVIOR-CREATE-TABS.md` §12)

### Requirement: A context ends with its page

`context.close()` SHALL remove the listeners of the context, its timers and its channels, and break its ports: the
other side of a port gets `onDisconnect`. The end of the test closes all the contexts of the profile. An error that
nobody in a context handled fails the test. A promise the code of a context leaves rejected with no handler is an
`unhandledrejection` event of its window; one no listener prevented is an error nobody handled.

#### Scenario: A page closed with an open port

- **WHEN** the page opened a port `browser.runtime.connect()`, the background took it in `runtime.onConnect` and
  listens to `port.onDisconnect`, and the test calls `page.close()`
- **THEN** the listener of `port.onDisconnect` of the background is called

#### Scenario: A timer of a closed page

- **WHEN** the page set a timer of 60 seconds, the test calls `page.close()` and then
  `await profile.wait({minutes: 2})`
- **THEN** the function of the timer is not called

#### Scenario: An error nobody handled

- **WHEN** a listener of an event in a context throws an error, the context has no handler of the `error` event,
  and the test ends
- **THEN** the test fails, its report has this error

#### Scenario: A rejection a listener of the window prevented

- **WHEN** a timer of the background leaves a promise rejected with no handler, and the window of the background
  listens to `unhandledrejection` and prevents the event
- **THEN** the listener gets the event with the reason of the rejection, and the test does not fail

#### Scenario: A rejection nobody handled

- **WHEN** a timer of the background leaves a promise rejected with no handler, the window of the background has no
  listener of `unhandledrejection` that prevents the event, and the test ends
- **THEN** the test fails, its report has this error

### Requirement: A restart keeps what the browser keeps

`profile.restart()` SHALL close all the contexts and keep what survives a restart of the browser: `storage.local`,
`storage.sync` and the `localStorage` of the add-on. A reload of the add-on (`profile.addon.reload()`) closes the
pages of the add-on before the background.

#### Scenario: Storage across a restart

- **WHEN** the background wrote `storage.local.set({a: 1})` and `localStorage.b = '2'`, the test calls
  `await profile.restart()` and opens the background again
- **THEN** the new background reads `{a: 1}` from `storage.local` and `'2'` from `localStorage.b`
  (`BEHAVIOR-LIFECYCLE.md` §3)

#### Scenario: Session storage across a reload of the add-on

- **WHEN** the background wrote `storage.session.set({a: 1})` and `storage.local.set({b: 2})`, the test calls
  `await profile.addon.reload()` and opens the background again
- **THEN** the new background does not find `a` in `storage.session` and reads `{b: 2}` from `storage.local`
  (`BEHAVIOR-LIFECYCLE.md` §10)

#### Scenario: A page at a reload of the add-on

- **WHEN** the background and a page are open, both listen to the `unload` event of their window, and the test calls
  `await profile.addon.reload()`
- **THEN** the page got `unload` before the background (`BEHAVIOR-LIFECYCLE.md` §9)

### Requirement: A wrong use of the stub breaks at once

A mistake of the author of a test SHALL break the test at once and name the cause: an unknown key of `launch`, a
name of a method that `browser` does not have, an action on a closed context, a second model for the same name in
one profile. Each tool of the stub checks the form of its arguments when it is called, before it changes anything.

#### Scenario: An unknown option of launch

- **WHEN** the test calls `launch(t, {storages: {}})`
- **THEN** the call throws an error with the name of the key `storages`

#### Scenario: An import into a closed context

- **WHEN** the test closed the page and calls `page.import('/js/storage.js')`
- **THEN** the call throws an error: the context is closed

#### Scenario: A tool called with arguments of a wrong form

- **WHEN** the test makes one of the calls of the table below
- **THEN** the call throws at once an error with the name of the tool and of its argument, and
  `profile.snapshot()` after it equals `profile.snapshot()` before it

| Tool | A call of a wrong form |
| - | - |
| `launch(t, options)` | `launch(t, 5)` |
| `profile.addon.open(path, options)` | `profile.addon.open(5)` |
| `profile.addon.contentScript(tabId)` | `profile.addon.contentScript('1')` |
| `context.import(specifier)` | `page.import('js/page.js')` |
| `profile.wait(duration)` | `profile.wait({weeks: 1})` |
| `profile.calls(name)` | `profile.calls('storage.local.sett')` |
| `profile.fail(name, error, options)` | `profile.fail('tabs.onZoomChange', new Error('boom'))` |
| `profile.handle(name, model)` | `profile.handle('tabs.setZoom', 5)` |
| `profile.latency(name, ms)` | `profile.latency('tabs.getZoom', 1.5)` |
| `profile.network(url, handler)` | `profile.network('example', () => {})` |
| `profile.host(name, handler)` | `profile.host('sample_host', 'handler')` |
| `profile.tab(name)` | `profile.tab(5)` |
| `profile.tabGroup(name)` | `profile.tabGroup(5)` |
| `profile.extension(id)` | `profile.extension(5)` |
| `profile.extension(id).sendMessage(message)` | `profile.extension(id).sendMessage()` |
| `profile.extension(id).onMessage(handler)` | `profile.extension(id).onMessage('handler')` |
| `profile.user.click(context, handler)` | `profile.user.click(null, () => {})` |
| `profile.user.answerPermissionRequest(isAllowed)` | `profile.user.answerPermissionRequest('yes')` |
| `profile.user.grantPermission(permission)` | `profile.user.grantPermission(5)` |
| `profile.user.revokePermission(permission)` | `profile.user.revokePermission(5)` |
| `profile.user.disableExtension(id)` | `profile.user.disableExtension(5)` |
| `profile.user.enableExtension(id)` | `profile.user.enableExtension(5)` |
| `profile.user.removeExtension(id)` | `profile.user.removeExtension(5)` |
| `profile.user.installExtension(info)` | `profile.user.installExtension('id')` |
| `profile.user.clickNotification(id)` | `profile.user.clickNotification(5)` |
| `profile.user.closeNotification(id)` | `profile.user.closeNotification(5)` |
| `profile.user.pressCommand(name)` | `profile.user.pressCommand(5)` |
| `profile.user.clickMenu(id, info, contexts, tabId)` | `profile.user.clickMenu('item', {}, 'tab')` |
| `profile.user.closeTab(tabId)` | `profile.user.closeTab('1')` |
| `profile.user.moveTab(tabId, index)` | `profile.user.moveTab(1, '2')` |
| `profile.user.detachTab(tabId)` | `profile.user.detachTab('1')` |
| `profile.user.collapseGroup(groupId)` | `profile.user.collapseGroup('1')` |
| `profile.user.expandGroup(groupId)` | `profile.user.expandGroup('1')` |
| `profile.user.recolorGroup(groupId, color)` | `profile.user.recolorGroup(1, 5)` |
| `profile.user.renameGroup(groupId, title)` | `profile.user.renameGroup(1, 5)` |
| `profile.user.moveGroup(groupId, index)` | `profile.user.moveGroup(1, '2')` |
| `profile.user.moveGroupToNewWindow(groupId)` | `profile.user.moveGroupToNewWindow('1')` |
| `profile.user.ungroupTabs(groupId)` | `profile.user.ungroupTabs('1')` |
| `profile.user.deleteGroup(groupId)` | `profile.user.deleteGroup('1')` |
| `profile.user.answerSaveAs(isSaved)` | `profile.user.answerSaveAs('yes')` |

#### Scenario: A handler of the test that waits for the clock

- **WHEN** the test called `profile.network('https://api.example.com/', handler)`, and `handler` calls
  `profile.wait(500)` while it answers a `fetch` of the background
- **THEN** the promise of `profile.wait` is rejected at once with an error that says a handler of the test waits for
  the clock, and the end of the test fails with this error

### Requirement: A launch changes keys of the manifest

`launch(t, {manifest})` SHALL give the add-on under test the manifest of its folder with the given keys laid over
it: a given key replaces the key of the file whole, and a key given as `null` leaves the manifest. The result is
treated as a file is: the schemas check it, and the names in `browser`, `runtime.getManifest()` and a `fetch` of
`/manifest.json` follow it. The file on the disk stays as it is.

#### Scenario: A key of the manifest changed at launch

- **WHEN** the profile is launched with `manifest: {version: '8.0'}`, and the background imports `/js/page.js` and
  reads its `MANIFEST`
- **THEN** `MANIFEST.version` is `8.0`, and `MANIFEST.short_name` is the one of the file, `Sample`

#### Scenario: A key taken out of the manifest

- **WHEN** the profile is launched with `manifest: {browser_action: null}`, and the background reads
  `browser.browserAction` and `browser.runtime.getManifest().browser_action`
- **THEN** the first is `undefined`, the second is `null`

#### Scenario: The manifest a page fetches

- **WHEN** the profile is launched with `manifest: {version: '8.0'}`, and the background calls
  `fetch('/manifest.json')` and reads the answer as JSON
- **THEN** its `version` is `8.0`, and its `short_name` is the one of the file, `Sample`

#### Scenario: A manifest the schemas refuse

- **WHEN** the test calls `launch(t, {manifest: {version: 8}})`
- **THEN** the call throws an error that names the key `version`

#### Scenario: A manifest option that is not an object

- **WHEN** the test calls `launch(t, {manifest: 'manifest.json'})`
- **THEN** the call throws an error with the name of the key `manifest`
