# `browser-stub.js`: a browser for the tests of an add-on in Node

`browser-stub.js` is a standalone stub of Firefox for the tests of a WebExtension (not only STG). It loads the real modules of the add-on under
test, unchanged, into contexts — the background, a page of the add-on, a content script — that share one profile: one
browser with one state. Any add-on of manifest version 2 can be the add-on under test. Its models cover a part of the
WebExtensions API, the table of "Coverage"; whatever has no model says so.

Its own tests are `browser-stub.test.js`, with `fixtures/sample-addon/` under test, and a file for another folder of
`fixtures/` whose add-on differs in its files: `plain-addon.test.js`, `bare-addon.test.js`.
`fixtures/empty-locales-addon/` has no file of its own: `browser-stub.test.js` launches it in a process of Node it
starts. An add-on that differs only in its manifest needs no folder: the test gives `launch` the keys that differ,
`manifest`. `npm run test` in the root of the repository runs them. It needs Node 26
(`module.registerHooks`, `using`, `Map.prototype.getOrInsertComputed`, `RegExp.escape`).

What the browser does, the stub takes from the sources of Firefox and from MDN. `test-addon` is there only for what they
do not tell for sure or what cannot be found out from them: it measures that in the real browser, and the facts it
measured are `docs/BEHAVIOR-*.md`.

It does not guess the browser. A method of `browser.*` is in one of three states:

- **by a fact** — its model stands on a `§` of `docs/BEHAVIOR-*.md`;
- **by the contract of the API** — MDN or the sources of Firefox describe the result without a choice, or a
  published add-on has relied on it for years;
- **not modeled** — the name is there, as in the browser, and the call throws `NotModeledError` with the name of the
  method. The same for `addListener` of an event without a model: an event that never comes would be a silent error. The
  model is written from the sources, or from a fact `test-addon` measured where they do not tell.

## The schemas of Firefox

Before a call leaves for the browser, the page checks its arguments by the schemas of the WebExtensions API, and so does
the stub: `browser-stub-schemas.js` is the part of `Schemas.sys.mjs` of Firefox that checks a call, over the schema
files of Firefox as they are, in `schema-browser/` and `schema-toolkit/` — every file of
`browser/components/extensions/schemas/` and `toolkit/components/extensions/schemas/`, one line of `SCHEMA_FILES` each.

- The schemas are of Firefox **160.0**. A new version comes in without a change of the code:
  `node browser-stub/download-schemas.js 161.0` downloads every file of `SCHEMA_FILES` of that release and prints which
  changed. `SCHEMA_FILES` keeps the files of every version the stub has known: a file the release has not leaves the
  folders, the script names it, and the load passes over it; a file the stub needs and has not fails the load — a
  model of a name without an entry, a `$ref` without a target. A file the release has and the list has not is one more
  line of `SCHEMA_FILES` and the same run. A list the script reads no line of, a line of it of another form than
  `'./schema-<folder>/<name>.json',`, or a folder of the list the script does not know, stops it before it downloads
  anything.
- Every call of `browser.*` and every `addListener`, `removeListener`, `hasListener` is checked first, before the gesture
  of the user and before `profile.fail`. An argument the schema refuses throws at the call the error the browser throws,
  with its text: `Incorrect argument types for tabs.get.`, `Type error for parameter tabId (Integer -1 is too small (must
  be at least 0)) for tabs.get.` (`docs/BEHAVIOR-ERRORS.md` §2 measured these; the rest the ported code writes as the
  browser does).
- The model gets the arguments as the implementation of the API gets them: each in its place, an omitted optional one
  and an omitted optional property as the default of the schema, `null` without one; a property that is a getter the
  schema does not see (`ChromeUtils.shallowClone`), and a `Proxy` as an argument is not modeled. `profile.calls` keeps
  the arguments as the page passed them, a copy made at the call.
- The callback of an async method gets the answer in place of a promise: the call gives `undefined`, the callback gets
  the result, or no argument with `runtime.lastError` set while it runs (the Firefox sources: `ExtensionCommon.sys.mjs`,
  `wrapPromise`, `withLastError`).
- What the browser takes is not what a model knows. A model names the keys of an object it models,
  `checkModeledKeys(call, object, keys)`: a key with a value outside them throws `NotModeledError` — a property a new
  version of Firefox adds is not modeled until a model learns it.
- A branch of the schemas the port cannot run is not modeled: a CSS gradient of a theme, an `ImageData`, a content
  security policy, a background of `service_worker` alone; whether a page may load an address other than `http`,
  `https`, `blob` and its own pages. A shortcut key is checked as Firefox checks it (`ShortcutUtils.validate`, of
  Firefox 160 like the schemas). A schema the port does not know — a key no type takes, a type, a format or a
  processor without an implementation, a `$ref`, `$import` or `$extend` without a target — fails the load of the stub.
- An address a format of a schema cannot parse gives the text of Firefox, `URL constructor: <the url> is not a valid
  URL` (`docs/BEHAVIOR-CREATE-TABS.md` §20).

## A test

The query of the stub names the add-on under test: `addonRoot`, its folder from the folder of the stub, ending with
`/`. A test in `addon/test/` of an add-on whose sources are `addon/src/`, both next to the folder of the stub, imports
`'../../browser-stub/browser-stub.js?addonRoot=../addon/src/'`.

- The key is required. An unknown key, a key twice, a path without `/` at its end and a folder without `manifest.json`
  throw while the stub loads.
- The path is read from the folder of the stub: the stub does not know who imported it, and a static `import` computes no
  path.
- One instance of the stub in a process. Another query, `src` for `src/` too, is another instance of the module, and it
  throws while it loads. `node --test` runs every file of tests in a process of its own: one file of tests is one add-on
  under test.

The example is a test of `browser-stub.test.js`, next to the stub. Its add-on under test is `fixtures/sample-addon/`, a
small add-on of the stub's own: a manifest, `_locales`, a few pages and the modules the tests load.

```js
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {launch} from './browser-stub.js?addonRoot=./fixtures/sample-addon/';

test('a page knows where it lives', async t => {
    const profile = launch(t, {platform: 'mac'});
    const background = profile.addon.background();
    const page = profile.addon.open('/options/options.html');

    const BackgroundPage = await background.import('/js/page.js');
    const OptionsPage = await page.import('/js/page.js');

    assert.equal(BackgroundPage.NAME, 'background');
    assert.equal(OptionsPage.NAME, 'options');
    assert.equal(OptionsPage.IS_MAC, true);
});
```

## `launch(t, options)`

`launch` gives a profile. `t` is the context of the test: at the end of the test the profile closes its contexts and
fails the test with the errors nobody handled. `launch` checks its arguments as every tool does ("The tools of a
test"). A key `launch` does not know throws, and so does a value of another form than the table gives, with the name of
its key: `Invalid value of "platform" in the options of launch: android`.

| Key | Default | What it sets |
| - | - | - |
| `time` | 2026-11-01 12:00 UTC | the moment the clock of the profile starts at, ms: the same at every run |
| `platform` | `'win'` | the `os` of `runtime.getPlatformInfo()`: `'win'`, `'mac'` or `'linux'`; `navigator.platform` follows it: `'Win32'`, `'MacIntel'`, `'Linux x86_64'` |
| `browser` | `{}` | the fields of `runtime.getBrowserInfo()` that differ from `{name: 'Firefox', vendor: 'Mozilla', version: '160.0'}` |
| `locale` | `'en-US'` | the locale of the browser, `i18n.getUILanguage()`: `'ru'`, `'de-CH'`. The add-on answers with the messages of the nearest folder of `_locales`: `de_CH`, then `de`, then `default_locale`; an add-on without `default_locale` has no messages of its own. A manifest the browser does not install throws: a folder of `_locales` without `default_locale`, a `default_locale` without its folder |
| `permissions` | `[]` | the optional permissions of the manifest that are granted from the start; a name that is not one of them throws |
| `localStorage` | `{}` | `localStorage` of the add-on at the start: a key and its string, as the storage keeps it |
| `storage` | `{}` | `browser.storage` of the add-on at the start: `{local, sync, session}`, a key and its value in each |
| `installed` | `null` | what the start is for `runtime.onInstalled`: `{reason: 'install'}` or `{reason: 'update', previousVersion}`; `null` is a start of the browser, which gives no `runtime.onInstalled` and gives `runtime.onStartup` |
| `extensions` | `[]` | the other extensions of the profile: `{id, name, enabled: true}` and whatever else `management` tells of each |
| `containers` | `[]` | the containers of the profile: `{name, icon, color}` of each. The first one is `firefox-container-6`: a new profile of Firefox takes the ids 1–5 itself, for the four containers of the user and one of its own, which the stub leaves out |
| `bookmarks` | `{}` | the bookmarks of the profile, by the id of a folder under the root: `{toolbar_____: [{title, url}, {title, children: […]}]}`. The root and its four folders are always there |
| `browserSettings` | `{}` | the settings of the browser that differ from those of a new profile, `{newTabPosition: 'relatedAfterCurrent', verticalTabs: false}` |
| `temporary` | `false` | the add-on is loaded as a temporary one. It does not live through a restart of the browser, so without `installed` its start is its reload: `runtime.onInstalled` with `{reason: 'update', previousVersion: <its version>, temporary: true}`; its first load is `installed: {reason: 'install'}` |
| `manifest` | `{}` | the keys of `manifest.json` that differ from the file of the add-on: `{version: '8.0'}`, `{permissions: ['sessions']}`. A given key stands in place of the whole key of the file, a key given as `null` leaves the manifest. The stub treats the result as it treats a file: the schemas check it, and a manifest they refuse throws with the text of the browser; `runtime.getManifest()`, the names in `browser` and the `permissions` of this table follow it. The file on the disk is not touched |
| `windows` | one normal window in focus with one tab on `about:blank` | the windows of the browser with their tabs, see "Windows and tabs" |

## Contexts

`profile.addon` is the add-on under test: the folder `addonRoot` of the query, with its `manifest.json` and the keys
of `manifest` of the launch laid over that file. Opening a
context runs no code of the add-on — not the scripts of the background, of a page or of `content_scripts`: the test
loads what it needs with `context.import`.

- `profile.addon.background()` opens the background, a page at `moz-extension://<uuid>/_generated_background_page.html`.
  One at a time.
- `profile.addon.open(path, {tabId})` opens a page by its address from the root of the add-on, the query and the
  fragment included: `'/options/options.html'`, `'/popup/popup.html#sidebar'`. Where the page lives, `context.view`, is
  told by the manifest: the address of `browser_action.default_popup` is `'popup'`, of `sidebar_action.default_panel` is
  `'sidebar'`, any other page is `'tab'`. A page the browser opens itself as the popup or as the sidebar — the popup
  `browserAction.setPopup` gave, the panel `sidebarAction.setPanel` gave — has that view whatever its address. The
  popup and the sidebar open in the normal window in focus, one of each per window. A page in a tab needs a tab: `tabId` names the tab that is on that page already — a tab of `launch`, or one
  the add-on created, once it has loaded; without `tabId` the stub adds the tab itself, at the end of the normal window
  in focus, inactive, with no event. Such a tab is a prop of the scene: a test whose add-on follows the tabs opens the
  page before the add-on starts, or names the tab.
- `profile.addon.contentScript(tabId)` opens the content script of the manifest in the web page of a tab, its main
  frame: `context.view` is `'content'`, `location` is the one of the page, `localStorage` and `BroadcastChannel` are the
  page's and not the add-on's, and `browser` has the names of a content script, the entries of the schemas that allow
  `content` (`BEHAVIOR-API.md` §4): no `tabs`, no `storage.session`,
  and `storage.onChanged` tells it nothing of the session area (the Firefox sources: `parent/ext-storage.js`).
- A page of the add-on in a tab of a container (the `cookieStoreId` of the tab) has the `localStorage` and the
  `BroadcastChannel` of that container, apart from those of the add-on, and `runtime.getBackgroundPage()` gives it
  `null`; `browser.storage` and the messages it shares with the other pages (`BEHAVIOR-CREATE-TABS.md` §19). A
  container that is removed loses that `localStorage` (the Firefox sources: `ContextualIdentityService.sys.mjs`,
  `remove`); what a page that is open in a tab of it reads then is not measured, here the empty storage.
- `context.import(specifier)` loads a module by its address from the root, `'/js/channel.js?channel=cloud'`, with
  everything it imports. Every context has instances of its own; the same address with the same query in one context is
  one instance. The query reaches `import.meta.url` as it is written. An import with attributes, a JSON module
  (`import data from '/data.json' with {type: 'json'}`), is not modeled: the import that makes it rejects with
  `NotModeledError`.
- A module sees the globals of its context: `self`, `window`, `browser`, `location`, `localStorage`, `sessionStorage`,
  `BroadcastChannel`, `fetch`, `XMLHttpRequest`, `navigator`, `crypto`, `setTimeout`, `clearTimeout`, `setInterval`,
  `clearInterval`, `Date`. The test reaches them as `context.browser`, `context.setTimeout` and so on. `location` is
  for reading: `assign`, `replace`, `reload` and an assignment of the address or of a part of it — `location.href`,
  `location.hash`, `window.location` — are not modeled. The timers are those of the
  HTML standard: the arguments after the delay go to the handler, a delay below 0 is 0. `Request`, `Response`, `URL`
  and the other names of the language and of the web platform are those of Node.
- `context.closed` tells whether the page has ended; `context.tab.id` is the id of the tab a page or a content script
  lives in.
- `profile.addon.uuid` is the uuid of the add-on in the profile, the same at every run and over a reload, a disable and
  a restart; `profile.addon.origin` is the origin of its pages, `moz-extension://<uuid>`. `profile.addon.contexts` is every context of the add-on in the order of opening, the closed
  ones too, for reading: a page the browser opened itself, as the popup of `browserAction.openPopup`, is found there.
- `localStorage` (`profile.addon.localStorage`) and `BroadcastChannel` are shared by the contexts of the add-on.
  `sessionStorage` is the context's own. A message of a channel goes to the channels that were open when it was
  posted, and comes after the call that posted it has returned.
- A call of `browser.*` that goes to the browser copies its arguments at the call and its answer on the way back: a
  model never holds an object of the page. A value a structured clone cannot copy, a function inside an object, is
  not modeled, in the arguments of a call and in a message of a port alike: `NotModeledError` at the call. In the
  browser the page of an API may take such a value off first (`onclick` of `menus.update`), and any other call is
  refused by the clone.
- `fetch` reads a file of the add-on from the disk: by its path from the root, by its whole address or by an address
  read against the page; a `Request` names it by its whole address, since `Request` is the one of Node, which reads no
  address against a page. A file the add-on has not, options and a `Request` that is no `GET` for such a file are not
  modeled. `/manifest.json` of a profile whose launch changed the manifest is the changed manifest, as JSON: the
  add-on has one manifest, whichever way it reads it. Any other address is answered by the test, `profile.network` ("The host and
  the network"); without a handler it rejects with `NotModeledError`: a test never goes to the network.
- `context.close()` ends the page: its window gets `unload`; its channels, its listeners, its timers and the answers
  on their way to it go with it, so nothing of a closed page runs. A call of `browser.*`, an import, a new timer or
  a new channel of a closed context throws. The tab of the page stays in the strip: the page is gone, as when the
  browser unloads it. The other way round a page ends with its tab: a tab that is removed, a window that closes and a
  tab that goes to another address close the page that was open in it. The page of a removed tab ends once the removal
  is told: what it sends at its `unload`, a message or a message of a port, reaches the add-on after `tabs.onRemoved`,
  in the order it was sent, and then its ports disconnect. At a reload of the add-on nothing a page sends at its
  `unload` arrives, and the background that stops hears neither the disconnect nor `tabs.onRemoved`
  (`BEHAVIOR-LIFECYCLE.md` §9).
- `context.uncaught` holds the errors nobody in the context handled: a listener that threw, `self.reportError(error)`,
  with no `error` listener of the window that prevented the event (`BEHAVIOR-LISTENERS.md` §2), and a promise the code
  of the context left rejected with no handler, with no `unhandledrejection` listener of the window that prevented the
  event (the HTML standard). A rejected promise a listener of an event returns is neither (§2). Any of them fails the
  test at its end. A test that expects such
  an error takes it out of the list. The code of the context is what the stub starts in it — a module, a timer, a
  listener, a callback, the handler of `profile.user.click` — and all that code starts, the answers of its calls of
  `browser.*` included. A module that throws while it loads rejects its `context.import` and is no error of the window. A rejection of the test itself — a call the test made, a handler of `profile.network` — fails
  the test as Node fails it, and so does a rejection of a context that is closed by the time Node tells it.

## The time

The time of a profile goes by itself: a test does not move it and does not wait for real.

- Every answer of `browser.*`, every event and every timer is a record on the clock of the profile. The stub runs the
  records one by one, the earliest first, and sets the clock to the moment of each; between two records every promise
  of the pages has run. `Date.now()` and `new Date()` of a context read that clock, `profile.time` is its moment.
- A trip to the browser costs 1 ms of the clock. That is a unit of order, not a measured duration: the stub keeps the
  order of the answers, the events and the timers, never the milliseconds of the browser.
- `setInterval` and the alarms of `browser.alarms` are the calendar: they run when the clock passes their moment and
  never move the clock themselves. A profile with nothing but an interval or an alarm ahead stands still.
- `await profile.settled()` resolves when nothing but the calendar is to come: no answer on its way, no event, no
  timer. A timer of 30 seconds has run by then, an alarm set a day ahead has not; the calendar runs on the way to that
  timer. It does not wait for an answer that waits for somebody: for the user (`permissions.request`, a Save As
  dialog), for a blocking listener of a request that never answers, for a listener of a message that returned `true`
  and never calls `sendResponse`.
- `await profile.wait(duration)` takes the clock that far, the calendar runs on the way, and then the profile settles.
  A duration is a number of ms or `{days, hours, minutes, seconds, milliseconds}`, whose keys add up.
- A chain of timers or of calls that never ends makes `settled` and `wait` reject after 100 000 records, with the list
  of what is still to come and the place that scheduled each.
- **Wait through the profile only**: `await` a promise of the add-on, `profile.settled()` or `profile.wait()`. A real
  wait of the test itself — a timer of Node, a read of a file — does not hold the clock, and the records run past it.
  The stub holds the clock only for the real work it gave a context itself: the methods of `crypto.subtle`, a handler
  of `profile.network`, of `profile.host` or of another extension while it answers, and the read of the body of a
  `Response` that `fetch` gave or that `XMLHttpRequest` reads.
- An event, a message and a port go to the contexts that are open when they leave the browser, as a message of a channel
  does: a page opened after that gets none of them, since in the browser a page loads for many ms and an event is on
  its way for less than one. The listeners are those a context has when the event comes.
- The order in which the contexts get one event is the order they were opened in. The browser does not promise it: a
  test does not rely on it. Neither is it measured whether a listener removed while its event is being delivered is
  still called: here it is not. A listener added again keeps the arguments of its first `addListener` (the Firefox
  sources: `ExtensionChild.sys.mjs`, `ProxyAPIImplementation.addListener`).

## The tools of a test

- `profile.calls(name)` — the calls of the method in the order they were made: `{name, context, args, time}` with
  `result` or `error` once the call has its outcome. The arguments and the result are copies, made when they left the
  page and when the answer left the browser: what the page changes later in its objects is not there; `error` is the
  error itself. Without a name,
  the calls of every method. Every call of `browser.*` is there, one the schema refused and one of a method without a
  model too, with its `error`.
- `profile.fail(name, error, {times})` — the next `times` calls (one by default) reject with `error` as it is, after
  the trip; the model is not run, the state of the profile does not change. A method that answers at once throws it.
  The method has a model: without one the call throws `NotModeledError` as before.
- `profile.latency(name, ms)` — the trip of the method takes that long. A method without a model, or one that answers
  at once and makes no trip, throws at the tool.
- `profile.notModeled` — every `NotModeledError` thrown into the code of the add-on. The add-on may catch such an
  error and go on (`.catch(() => {})`), so any of them left in the list fails the test
  at its end. A test that expects one takes it out of the list.
- `profile.mistakes` — the slips the stub meets where the add-on may swallow the error. Of the test: a handler that
  waits for the clock, a handler of `profile.network` that gives no `Response` ("The host and the network"). Of a model
  of the stub: a call or a gesture that changed a native group and left the change untold. Any of them fails the test
  at its end.
- `profile.handle(name, model)` — a model for a name that has none, for this profile. For a method the model is
  `run(call, ...args)` or a scheme with the keys of `METHOD_RULES`; for an event a scheme with the keys of
  `EVENT_RULES`, none by default, but `answer` and `errorCopy`: a model of the test sends its events by `call.before`
  and `call.after`, which take no answer of the listeners. A name that already has a model, of the stub or of the
  test, throws. Such a model is
  **a prop of the test, not a fact of the browser**: the test names it as one, and a test that needs a prop for a
  method of the tab strip is a reason to measure the fact in `test-addon`.
- `profile.tab(name)` — the id of a tab `launch` named in its `windows`.
- `profile.tabGroup(name)` — the id of a native group `launch` named in the `group` of its tabs.
- `profile.snapshot()` — a copy of the state of the profile, to compare two moments with `assert.deepEqual`: the
  windows with their tabs, their native groups and the values of `sessions`, `browser.storage` and `localStorage`, that
  of the pages in a container too, the containers, the bookmarks, the downloads and their files, the values of the
  button and of the sidebar. A tab and a window are there whole, with the address and the title an add-on without the
  permission of the tab does not read. A tab tells the `lastAccessed` the profile keeps for it, not the moment of the
  read: two snapshots are equal when nothing was done between them, whatever time passed.

Every tool of a test — `launch`, and the tools of `profile`, `profile.addon`, `profile.user`, `profile.extension(id)`
and of a context — checks the form of its arguments at the call, by its row of `TOOL_RULES` (`launch` by
`LAUNCH_ARGS`), before it does anything: a missing
one or one of another form throws an error that names the tool and the argument,
`profile.handle(name, model): "name" is not a name of browser.*: "tabs.captureTabs"`, and the profile does not change.
A key of an options object is told the same way by its own rules: `Unknown key "time" in the options of
profile.fail("tabs.getZoom")`, `Invalid value of "tabId" in the options of profile.addon.open("/options/options.html"):
1`. An optional argument may be left out as `undefined` or `null`; arguments over them are not looked at, so a tool of
one argument goes into `map` and `forEach` as it is (`names.map(profile.tab)`). What is wrong with the state of the profile — an extension it
has not, a notification whose alert is not shown, a second model of one name — the tool itself finds. A new tool gets its
row in `TOOL_RULES`: a tool without one, or a row without its tool, throws when the profile is made. A branch of a tool
no fact covers throws `NotModeledError` to the test itself, and the profile does not record it. The error names the tool
the test called — `launch`, `profile.user` for a gesture, `profile.restart`, `profile.addon.open`,
`profile.addon.contentScript` — and what is not modeled comes after it:
`"launch" is not modeled: i18n: the locale pt-PT, of which the add-on has only another region. …`.

## The user

`profile.user` is the user of the browser. A gesture is there only where its events are measured or follow from the
event itself.

- `profile.user.click(context, handler)` — the user caused an event on the page, and `handler` is its handler: a call
  made in it comes from a user input handler. `permissions.request` outside one rejects, as in the browser. The gesture
  gives what the handler returns; what the handler throws is an error of its window (`context.uncaught`), not of the
  gesture.
- `profile.user.answerPermissionRequest(isAllowed)` — the answer to the oldest `permissions.request` that waits. The
  call of the add-on is pending until then, and `profile.settled()` does not wait for it.
- `profile.user.grantPermission(permission)`, `revokePermission(permission)` — the user switches an optional
  permission in the manager of add-ons. The names of the permission come to every open context, or leave it, at once,
  and the add-on gets `permissions.onAdded` or `permissions.onRemoved`.
- `profile.user.disableExtension(id)`, `enableExtension(id)`, `removeExtension(id)`, `installExtension({id, …})` —
  the user acts on another extension. Every context of the add-on gets the `management` event, and
  `management.getAll()` tells the new state right at it. A disabled extension has no `hostPermissions`; switched on
  again it has the same uuid, installed again another one. Right at an install `management.getAll()` is refused, 50 ms
  later it answers; a call in between is not modeled. An extension that is switched off or removed takes the loaded
  tabs on its pages along, visible and hidden: each closes as `tabs.remove` closes one, in the order the pages were
  opened, before the `management` event; a discarded tab on such a page stays (`BEHAVIOR-CREATE-TABS.md` §48, §49).
- `profile.user.clickNotification(id)` — a click on the body of the alert of a notification, on its banner or in the
  notification center: `notifications.onClicked`, then `notifications.onClosed` with `byUser: true`, and the
  notification leaves the list (`BEHAVIOR-NOTIFICATIONS.md` §8).
- `profile.user.closeNotification(id)` — the user removes the alert from the notification center:
  `notifications.onClosed` with `byUser: true`, the notification leaves the list (§10). It also ends an alert the
  browser does not list any more, the one two creates of one id leave (§7): its end is told the same way (§11). There
  is no gesture for the close button of a banner or for a banner that goes away by itself: they tell the browser
  nothing, the notification stays listed (§9).
- Both act on an alert that is on the screen: a notification with an icon is shown a moment after
  `notifications.create` resolves (§2). The facts are those of Windows. On Linux the first alert of an id with an icon
  and its removal from the notification center are measured as well (§12): the alert is shown after the answer, and
  `closeNotification` acts there as on Windows; on another `platform` it throws `NotModeledError`. With a `platform` other than `'win'` a click tells `notifications.onClicked`, by the sources of
  the browser, and leaves the notification listed; what the system does with the alert after a click is not modeled:
  with a listener of `notifications.onClosed` there, the click records a `NotModeledError`.
- `profile.user.pressCommand(name)` — the shortcut of a command of the manifest, pressed in the window in focus:
  `commands.onCommand` with the name and the active tab of that window. The listeners run as handlers of user input,
  so `permissions.request` works in them. The commands `_execute_browser_action` and `_execute_sidebar_action` tell
  no event: the first triggers the button as a click does, and closes the popup it opened; the second toggles the
  sidebar. The gesture gives the popup or the sidebar that opened, or `null`. While the window in focus is not a normal
  one these two commands are not modeled.
- `profile.user.clickButton()` — a plain left click on the button of the add-on in the window in focus, for its active
  tab. Where the button is disabled for the tab, nothing. Where the tab has a popup, the popup opens, and the gesture
  gives its context. A tab without a popup gets `browserAction.onClicked` with the tab and
  `{button: 0, modifiers: []}`; its listeners run as handlers of user input.
- `profile.user.closeTab(tabId)` — the user closes a tab of the strip. The tab is gone for `tabs.get` at once; in
  `tabs.query` it stays, at its index, for 110 ms after `tabs.onRemoved`, and a tab created meanwhile counts it
  (`BEHAVIOR-REMOVE-TABS.md` §4). `profile.settled()` waits until it has left. It stays while the browser plays the
  animation of the close, which a pinned tab, vertical tabs and a tab closed while three tabs of the window play theirs
  have not: such a tab leaves the strip at once (the Firefox sources: `Tabbrowser.sys.mjs`, `removeTab`; the 110 ms are
  measured for an unpinned tab), and the last tab of a native group so closed is not modeled.
- `profile.user.restoreClosedWindow()` — the user reopens the window that was closed last, Ctrl+Shift+N: it comes back
  with the events `sessions.restore` tells for it (`BEHAVIOR-TABGROUPS.md` §18), and the gesture gives the id of the
  window. With no closed window the gesture throws. There is no gesture for a closed tab, Ctrl+Shift+T: it is not
  measured.
- `profile.user.moveTab(tabId, index)` — the user drags a tab to the index of another tab the strip shows. The press
  activates a tab that is not the active one, `tabs.onActivated`; then `tabs.onMoved`, as `tabs.move` tells it
  (`BEHAVIOR-MOVE-TABS.md` §10). A drop across the edge of the pinned tabs is not modeled. The user drops the tab on
  a place, not on an index, so its native group follows its new neighbours and not the rule of `tabs.move`: between
  two tabs of a group it joins the group, with no tab of a group on either side it is in none, and then it tells
  `tabs.onUpdated` with `groupId`, after the `tabGroups.onRemoved` of a group it was the last tab of
  (`BEHAVIOR-TABGROUPS.md` §13). A drop at the edge of a group is not modeled: there the place decides, and an index
  does not tell it. Neither is a drag over a hidden tab or a drop next to a tab the user closed that has not left the
  strip yet.
- `profile.user.detachTab(tabId)` — the user drags a tab out of its window and drops it on empty space. After the
  press the tab becomes a window of its own, with the events of `windows.create({tabId})` for the active tab (§10);
  the gesture gives the id of the new window. A tab of a native group arrives without its group and tells nothing of
  it (`BEHAVIOR-TABGROUPS.md` §17); the last tab of a group is not modeled.
- `profile.user.collapseGroup(groupId)`, `expandGroup(groupId)` — a click on the header of a native group;
  `recolorGroup(groupId, color)` — another color in the menu of the header. One `tabGroups.onUpdated` each
  (`BEHAVIOR-TABGROUPS.md` §15).
- `profile.user.renameGroup(groupId, title)` — the user opens the editor of the group, where its name is selected,
  and types a new one: a `tabGroups.onUpdated` at every key, with what is typed by then (§15). A key types a whole
  character as the reader sees it, an emoji too.
- `profile.user.moveGroup(groupId, index)` — the user drags a group by its header to where `tabGroups.move` with that
  index puts it. The browser collapses the group for the drag and expands it at the drop:
  `tabGroups.onUpdated` with `collapsed: true`, `tabs.onMoved` of every tab of the group, `tabGroups.onMoved`,
  `tabGroups.onUpdated` with `collapsed: false`; no tab tells its group (§14). A collapsed group and a drop where the
  group stands are not modeled, nor a group with a hidden tab or with the active tab of its window, nor a drag over
  hidden tabs.
- `profile.user.moveGroupToNewWindow(groupId)` — "Move Group to New Window" of the menu of the header; the gesture
  gives the id of the window. The window is born first, with a tab of its own, and takes the focus by way of no
  window; the tabs of the group go there in their order, `tabs.onDetached` and `tabs.onAttached` of each, and keep
  the group, which tells `tabGroups.onMoved` with the id it had; then the tab the window was born with closes —
  `tabs.onRemoved`, with no `tabs.onCreated` ever told of it — and the last tab of the group is the active one
  (`BEHAVIOR-TABGROUPS.md` §16, §17). A hidden tab of the group arrives shown, without a word. A tab of the group that
  was the active tab of its window is the active one of the new window, and the window it left tells its next
  active tab after that (§17). A group that is collapsed, or has a discarded tab, is not modeled.
- `profile.user.ungroupTabs(groupId)` — "Ungroup Tabs" of the menu of the header: `tabGroups.onRemoved`, then
  `tabs.onUpdated` with `groupId: -1` of every tab of the group, the last one first; no tab moves (§13).
- `profile.user.deleteGroup(groupId)` — "Delete Group" of the menu of the header: the tabs of the group close as tabs
  the user closes, `tabs.onRemoved` of each in their order, and `tabGroups.onRemoved` comes once they have left the
  strip (§13, §33). A group with a hidden tab or with the active tab of its window is not modeled, nor one whose
  first tab closes with no animation (`closeTab`).
- `profile.user.clickMenu(id, info, contexts, tabId)` — a click on an item of a menu of the window in focus. The
  arguments after `id` may be left out; without `contexts` the menu is the one of the page itself.
  - `contexts` is what the menu is opened on, by the names the contexts of an item have. A menu of the browser that
    is of one thing comes alone: `['tab']`, `['bookmark']`, `['tools_menu']`, `['browser_action']`, the menu of the
    button of the add-on. The menu of a page names what is under the pointer: `['link']`, `['image', 'link']`,
    `['selection']`, `['editable']`; none of them is the page itself.
  - `info` is what the browser tells of that thing and of the click, and the gesture throws when it does not fit the
    contexts: `bookmarkId` for a bookmark and `pageUrl` for anything else; `linkText` and `linkUrl` on a link, `srcUrl`
    on a media, `frameUrl` in a frame, `selectionText` on a selection, each there with its context and never without
    it; `modifiers` (`Shift`, `Alt`, `Command`, `Ctrl`, `MacCtrl`) and `button`, without them a plain left click;
    `frameId` and `targetElementId` in the menu of a page, when the test needs them. The bookmark is one of the
    profile.
  - `viewType` is told for the menu of a page: `'tab'` unless `info.viewType` says `'popup'` or `'sidebar'`, where
    the page lives. The other menus tell none.
  - The stub fills in `menuItemId`, `parentMenuItemId`, `editable` and `mediaType` by the contexts, and `checked` and
    `wasChecked` of a checkbox or a radio item, which it switches before the event as the browser does. The keys of
    the click come in the order the browser puts them.
  - After `info` the event carries the tab the menu is opened on. For the menu of a tab it is the tab of `tabId`, a
    visible tab of the window in focus, the active one without it. For the menu of a page in a tab, of the Tools menu
    and of the button it is the active tab. A bookmark and a page in the popup or in the sidebar have no tab.
    `info.pageUrl` is the address of that tab: the gesture throws on another one.
  - An item of the command `_execute_browser_action` or `_execute_sidebar_action` acts like its shortcut, with no
    `menus.onClicked`, and the gesture gives what opened.
  - The gesture throws for an item the menu does not show, as the browser decides it (`enabledForContext`): the item
    and every item over it are visible, of a context of the menu and of its `viewTypes`. The menus of a tab, of a
    bookmark and of the Tools menu do not show the items of `all`; a bookmark shows none without the `bookmarks`
    permission (`BEHAVIOR-MENUS.md` §5). A disabled item, a separator and an item with items under it cannot be
    clicked.
- `profile.user.answerSaveAs(isSaved)` — the answer to the oldest Save As dialog of a `downloads.download` with
  `saveAs: true`: Save, with the name and the folder the dialog suggests, or Cancel (`BEHAVIOR-DOWNLOADS.md` §6).

## Another extension

The other extensions of a profile are props of the test: `launch(t, {extensions: [{id, name}]})`. What such an
extension does, the test writes.

- `profile.extension(id).sendMessage(message)` — the extension sends a message to the add-on under test. Its
  `runtime.onMessageExternal` listeners get it with the sender `{id}`, and the call resolves with their answer.
- `profile.extension(id).onMessage(handler)` — `handler(message, sender)` answers what the add-on under test sends
  with `runtime.sendMessage(id, message)`; the sender is the one of "Messages and ports". An extension without a handler, a disabled one and one that is not
  installed are no receivers: the call of the add-on rejects as a message nobody listens to.

## Messages and ports

- `runtime.sendMessage(message)` goes to the `runtime.onMessage` listeners of the other contexts of the add-on, never
  to the context that sent it. The first settled answer wins (`BEHAVIOR-LISTENERS.md` §3, §10). Nobody listens — the
  call rejects with `Could not establish connection. Receiving end does not exist.` (`BEHAVIOR-ERRORS.md` §2).
- A listener that throws or rejects gives the sender an error with the same message; a thrown thing without a
  `message` gives `An unexpected error occurred` (the Firefox sources: `ExtensionCommon.sys.mjs`, `normalizeError`). A
  listener that returns `true` and never calls `sendResponse` leaves the sender waiting for good, and
  `profile.settled()` does not wait for it.
- The sender is `{id, url, origin, envType}`: `envType` is `'addon_child'` for a page of the add-on and
  `'content_child'` for its content script, whose `url` and `origin` are those of the web page
  (`BEHAVIOR-CREATE-TABS.md` §56). The `url` is the whole address of the page, its query and its fragment too. A sender in a tab has `tab` and `frameId: 0`; a page in a tab, in the popup or in
  the sidebar has `windowId`, the background has none of the three (the Firefox sources). There is no `contextId` and
  no `documentId`: their values are not recorded.
- A message of a page never comes to a content script, nor does one of another content script.
  `tabs.sendMessage(tabId, message)` goes to the page the tab is on, a page of the add-on or its content script, when
  the test opened one there; without one the call rejects as a message nobody listens to, and so it does for a tab
  that is gone (the Firefox sources: `ExtensionParent.sys.mjs`).
- `runtime.connect({name})` gives a port; every other page of the add-on that listens to `runtime.onConnect` gets an
  end of its own, a content script gets none. Nothing queues a message of a port: it goes to the `port.onMessage` listeners the other end has when it comes,
  one object for all of them, as for a message (the Firefox sources: `ExtensionChild.sys.mjs`, `Port.recvPortMessage`).
  A disconnect is told once, to the listeners there then, and not to the end that made it; a closed page disconnects
  its ports (§63). A port nobody took is refused on the page two trips later: `port.onDisconnect` with `port.error`,
  an `Error`.

## The host and the network

Nothing outside the browser is real: what a native application or a server answers, the test writes.

- `profile.host(name, handler)` — the native application of that name. `runtime.sendNativeMessage(name, message)`
  resolves with what `handler(message)` gives; the message and the answer travel as JSON. Without the host the call
  rejects with `No such native application <name>`, as the browser refuses an application it does not find. A port of
  `runtime.connectNative(name)` hands every message to the handler, and what the handler gives comes back as a
  message of the port; without the host the port is disconnected a trip later with that text in `port.error`. An
  answer whose JSON is longer than 1 MiB is more than the browser reads from a host: the call rejects with
  `Native application tried to send a message of <n> bytes, which exceeds the limit of 1048576 bytes.`, a port is
  disconnected with that text.
- `profile.network(url, handler)` — the addresses that begin with `url`; of two handlers the one with the longer
  beginning answers. `fetch` of a page calls `handler(request)` with the `Request` and resolves with the `Response`
  the handler gives, or rejects with what it throws. The clock stands while the page reads the body, by `json()`, by
  a clone or by the stream itself. A page that is closed meanwhile gets no answer: its `fetch` stays pending. A
  download of such an address takes its file from the same handler.
- `XMLHttpRequest` of a page goes to the same handler, by the XMLHttpRequest standard (MDN). It has what an upload
  with a progress needs: `open(method, url)`, `setRequestHeader`, `send` of a string or of nothing, the
  handlers `upload.onprogress`, `onprogress`, `onload`, `onerror` and `onabort`, `status`, `statusText`,
  `responseText` and `getAllResponseHeaders`. A handler gets what the standard promises whatever the pace of the
  network: once the body is sent, one `progress` of the upload with the whole of it, when `upload.onprogress` was
  set before `send`; once the answer is read, one `progress` and then `load`, with `lengthComputable` when the answer
  has a `Content-Length`; a handler of `profile.network` that throws, or an answer whose body cannot be read, gives
  `error`. Any other member — `readyState`,
  `abort`, `addEventListener`, `responseType`, a synchronous request, a body that is not a string — throws
  `NotModeledError`, and so does `send` to an address without a handler. A page that is closed meanwhile gets no
  event.

Both are props of the test, like a model of `profile.handle`: the test names them as such. The clock stands while a
handler answers, so a handler that never answers hangs the test. A handler of the test that waits for the clock
itself — `profile.wait()`, `profile.settled()` or a tool that resolves once the profile has settled — would wait for
good: the call is rejected at once, and since the add-on may swallow the error the handler passes on, it is a mistake
of the test in `profile.mistakes`, and the test fails at its end. That holds for every handler of the test: of
`profile.network`, of `profile.host` and of another extension. A handler of `profile.network` gives a `Response`: anything
else is a mistake of the test of the same kind, and the request fails with it — `fetch` rejects, `XMLHttpRequest` gets
`error`, a download ends `interrupted` with `NETWORK_FAILED`.

## Downloads

The downloads are of the browser: one list and one counter of ids for the profile. A download runs by
`BEHAVIOR-DOWNLOADS.md`:

- `downloads.onCreated` comes before the answer of `downloads.download`, the id; a `downloads.search({id})` made
  right at the answer finds the item `in_progress` with no bytes yet; the end comes later, as
  `downloads.onChanged {state, exists}` (§1). `profile.settled()` waits for the end.
- What the download ends with, the test says. A `blob:` address gives its `Blob`, which the stub takes at the call:
  a revoke right after the answer changes nothing (§5). Any other address gives what its handler of `profile.network`
  gives; a handler that throws ends the download `interrupted` with `NETWORK_FAILED`, the state and the reason in one
  event (§7). `downloads.cancel` gives two events, the state and then the reason `USER_CANCELED`, both before its
  answer (§4).
- The file lands in `profile.downloadedFiles`, a `Map` of the path from the downloads folder, written with `/`, to
  the `Blob`: `await profile.downloadedFiles.get('backups/backup.json').text()`. `downloads.removeFile` takes it
  out. The `filename` of an item is a whole path under a folder the stub made up for the os of the profile.
- An empty name and a name with a `..` part are refused. So is a name with a part the browser would save under
  another name, by its own code (`SanitizeFileName`): one of `/ : * ? " < > |` or a control character, a space or a
  dot at the start or at the end, a space of another kind than the plain one, a space in the extension of the file,
  the extensions `.lnk`, `.local`, `.url`, `.scf` and `.desktop`, and, with the `platform` `'win'`, a name of a device
  (`CON`, `NUL`, `COM1`…). The names measured on Windows come out the same (§3). `%` becomes `_`.
- `saveAs: true` waits for `profile.user.answerSaveAs` (§6).

## A reload, a disable, a restart

After each of them the test opens the next background itself, `profile.addon.background()`; the modules load anew.

- `await profile.addon.reload()` — the reload `runtime.reload()` makes, and the same code runs for both. The pages
  close before the background (`BEHAVIOR-LIFECYCLE.md` §9); `storage.session` is emptied (§10); the alarms, the
  notifications, the menus and the values of the button and of the sidebar are gone; the loaded tabs on the pages of
  the add-on close, the hidden ones too, and the discarded ones stay. A temporary add-on is installed anew: its next background gets `runtime.onInstalled` of an
  update (§1). An installed one is disabled and enabled (the Firefox sources): no event, and the tabs it hid are shown,
  which the developer saw by hand with an installed add-on in a profile; no test of `test-addon` recorded it.
- `await profile.addon.disable()` — the user switches the add-on off: all of the above, and every tab the add-on hid
  is shown (the Firefox sources: `ext-tabs.js`, `onDisable`), with no event for anybody — the add-on is going down.
  While it is off, no page of it opens, whatever the route: `background()`, `open()` and `contentScript()` throw, and
  so do the click on its button and the shortcuts of its button and of its sidebar where they would open the popup or
  the sidebar. `profile.addon.enable()` switches it on: the
  next background gets neither `runtime.onInstalled` (§1) nor `runtime.onStartup` (MDN), `storage.local`,
  `storage.sync` and `localStorage` are as they were (§3). Every hidden tab of a profile counts as hidden by the add-on under test: nobody else hides tabs here.
- `await profile.restart()` — the browser quits and starts again with the session it had.
  - Every window closes for the add-on as a window the user closes: `tabs.onRemoved` with `isWindowClosing: true`
    of every tab, the hidden ones too, then `windows.onRemoved`, window by window in the order they were opened; what
    the add-on starts from these events — a read of `storage.local` and the write that follows — runs to its end
    before the next window closes and before the add-on is gone (§8). A window that has closed is gone for the API,
    and after the last one a call of `tabs`, `windows`, `tabGroups` or `sessions` throws `NotModeledError`.
  - Then every context is closed, the pages before the background; `storage.session` and the alarms are gone (MDN),
    and so is what lives only while the add-on runs — the notifications, the menus, the values of the button and of
    the sidebar; `storage.local`, `storage.sync` and `localStorage` stay (§3). The next background gets no `runtime.onInstalled` (§1) and gets
    `runtime.onStartup` (`BEHAVIOR-CREATE-TABS.md` §55).
  - The windows come back with their tabs in their order, the hidden ones hidden, **under new ids** — a test asks
    `profile.tab(name)` again; without an opener (`BEHAVIOR-OPENER.md` §8); every tab but the active one of a window
    discarded, a pinned one loaded; with their `lastAccessed` (`BEHAVIOR-CREATE-TABS.md` §58) and their values of
    `sessions`; the native groups whole, under new ids (`BEHAVIOR-TABGROUPS.md` §6).
  - A temporary add-on does not live through a restart: the call rejects. A restart with a popup window, or while a
    tab loads, is not modeled.

## Requests

A tab that loads a page of the web makes a request, which `webRequest` tells to the listeners whose filter it fits:
the `urls` (match patterns), the `types` (`main_frame` is the only type here), `tabId`, `windowId`.

- `webRequest.onBeforeRequest` comes after `tabs.onCreated` and after the answer of `tabs.create`, right before the
  tab tells `{status: 'loading'}` (`BEHAVIOR-CREATE-TABS.md` §23). While a blocking listener holds the request the
  tab stays on `about:blank`, `tabs.get` and `sessions.setTabValue` work in the listener (§24), and the address
  comes a step after the listeners let the request go. `profile.settled()` does not wait for a listener that never
  answers.
- Only `http:` and `https:` make a request, and `view-source:` by the address under it; a page of an extension and
  `about:blank` make none (§21).
- The answers of the blocking listeners are taken in the order the listeners were added, each awaited in its turn:
  the first `cancel` or `redirectUrl` decides; a throw, a rejection and what is no object are passed over
  (`BEHAVIOR-LISTENERS.md` §5). A listener that throws gives its window an `error` event with a copy of the error.
  The listeners of every page of the add-on are one list, in the order they were added (the Firefox sources).
- A canceled request tells `webRequest.onErrorOccurred` with `NS_ERROR_ABORT`, and the tab tells
  `{status: 'complete'}` on the address it was on (the Firefox sources). A redirected one tells
  `webRequest.onBeforeRedirect` and a new `webRequest.onBeforeRequest` with the same `requestId` (§25), and the tab
  ends on the new address.
- `webRequest.onBeforeSendHeaders` gives every listener the headers of the request, a copy for each; a list a
  listener returns is its changes against them, and `webRequest.onSendHeaders` tells what is sent (§6, §12). The
  list counts for a listener added with `requestHeaders` alone (the Firefox sources). Then the page is there:
  `webRequest.onCompleted` with the status 200.
- A request tells `requestId`, `url`, `originUrl`, `method`, `type`, `timeStamp`, `tabId`, `frameId`,
  `parentFrameId`, `incognito` and `cookieStoreId`. `originUrl` is the page of the add-on that asked for the load, and
  is not there for a load of the browser itself: a restored tab, a discarded tab that is activated.
- With no listener of `webRequest` in the add-on a load makes no request at all: nothing changes for a test that
  does not listen.

## Windows and tabs

The windows and the tabs are of the browser: a strip per window, one counter of ids for the tabs of the profile and
one for its windows. A test never writes an id: it names its tabs in `launch` and asks `profile.tab(name)`, or takes
the id from an answer of `browser.*`.

```js
const profile = launch(t, {
    windows: [
        {tabs: [{name: 'pinned', url: 'https://example.com/', pinned: true}, {name: 'a', active: true}, {name: 'h', hidden: true}]},
        {type: 'popup', tabs: [{name: 'manage', url: '/manage/manage.html'}]},
    ],
});

await background.browser.tabs.update(profile.tab('a'), {pinned: true});
```

| Key of a window | Default | What it sets |
| - | - | - |
| `tabs` | required | its tabs in the order of the strip, the pinned ones first |
| `type` | `'normal'` | `'normal'` or `'popup'` |
| `focused` | the first window | the window in focus; the others count as in focus before it, the earlier in the list the more lately: when it closes, the focus goes to the first of them |
| `session` | `{}` | the values `sessions.setWindowValue` of the add-on kept with it |
| `groups` | `{}` | what its native groups are like: the name its tabs give in `group` → `{title, color, collapsed}`, the keys of `GROUP_SEED_RULES`; a key left out, and a group without an entry, are as `tabs.group` makes one; an unknown key or a color no native group has throws |

| Key of a tab | Default | What it sets |
| - | - | - |
| `name` | none | the name `profile.tab(name)` gives the id by |
| `url` | `'about:blank'` | a whole address, or a page of the add-on from its root, `'/options/options.html'` |
| `title`, `favIconUrl` | none | what the tab tells of its page |
| `active` | the first tab that is visible and loaded | the active tab of its window |
| `pinned`, `hidden`, `discarded`, `audible` | `false` | the state of the tab; a hidden or a discarded tab is not the active one |
| `muted` | `false` | the user muted it |
| `cookieStoreId` | `'firefox-default'` | the store of a container of the profile, `'firefox-container-6'` for the first |
| `lastAccessed` | the moment the profile starts at | the moment of its `lastAccessed`, ms |
| `session` | `{}` | the values `sessions.setTabValue` of the add-on kept with it |
| `group` | none | the name of the native group it is a tab of, which `profile.tabGroup(name)` gives the id by; the tabs of a group stand next to each other in one window, none of them pinned |

What the strip does, by the facts:

- **What a tab tells of its page** — `url`, `title`, `favIconUrl` — it tells an add-on that may read the tab: one with
  the `tabs` permission or with a host permission of the manifest that takes the address, and any add-on of its own
  pages. A host permission takes an address by its scheme and its host, whatever the path; `<all_urls>` takes the
  addresses of `http`, `https`, `ws`, `wss`, `file`, `ftp` and `data` (the Firefox sources: `Extension.sys.mjs`,
  `MatchPattern.cpp`). For another add-on a tab has none of the three keys, `tabs.onUpdated` tells no change of them,
  `tabs.query` by `url` finds no such tab, a window whose active tab it is tells no `title`, and a closed tab of
  `sessions.getRecentlyClosed` has none of the three either (the Firefox sources: `ext-tabs-base.js`,
  `hasTabPermission`, `matches`, `WindowBase.title`; `ext-tabs.js`, `sanitize`; `ext-browser.js`,
  `convertFromSessionStoreClosedData`).
- **A created tab is born on `about:blank`** (`BEHAVIOR-CREATE-TABS.md` §12, §23). `tabs.onCreated` comes before the
  answer of `tabs.create` and carries the tab that way; the page loads after the answer, as three `tabs.onUpdated`:
  `{status: 'loading'}`, `{status: 'loading', url}`, `{status: 'complete'}`. A `tabs.get` made right at the answer
  still reads `about:blank`. `profile.settled()` waits for the load. A tab born `discarded` tells its address at once
  and loads nothing until it is activated (§46).
- **Where a new tab lands**: an explicit `index` wins, clamped to the end of the strip and to the first slot after
  the pinned tabs (§2, §11, §13); the hidden tabs take indexes like the others (§3). Without an index it follows
  `browserSettings.newTabPosition` of the profile: `afterCurrent` — right after the active tab of the window, so a
  batch comes out reversed (§4, §5, §9); `relatedAfterCurrent` with an `openerTabId` — right after the opener (§14),
  the next tab of the same opener after the one before it, and right after the opener again once the active tab left
  the opener and came back (`BEHAVIOR-OPENER.md` §19); otherwise the real end of the strip, past a hidden tail (§1,
  §15). Without a `windowId` the tab goes to the normal window in focus (§6).
- **A tab born pinned or muted** (§64, §65): a pinned tab lands at the end of the pinned ones whatever the setting
  says, a batch in the order of its calls; its index is kept among the pinned tabs and is their end beyond them.
  `tabs.onCreated` tells the pin or the sound already, a `tabs.onUpdated` repeats it before the answer, and before
  `tabs.onActivated` when the tab is born active — the temp tab of the add-on.
- **What `tabs.create` and `tabs.update` take as a url** is the list of §16, §17, §20, §30, §31, §34, §37: a refused
  one rejects with `Illegal URL: <the url>` and creates nothing. The address is read against the page that calls,
  `'../manage/manage.html'` of the popup too, and the refusal names it as it is then (the Firefox sources:
  `ext-tabs.js`, `context.uri.resolve`). `about:blank`, `ftp:`, a page of an extension the
  browser does not know and reader mode over anything but a page of the web load nothing: the tab stays on
  `about:blank`. A page of the add-on under test has no context by itself: the test opens it with
  `profile.addon.open(path, {tabId})` once the tab has loaded.
- **`tabs.update`**: a new address loads in place, with the same three events; a discarded tab tells
  `{discarded: false}` first, is on `about:blank` at the answer and loads after it (§53). `active: true` tells
  `tabs.onActivated` before the answer — in a window that is not in focus too, and the focus stays where it is (the
  Firefox sources: `ext-tabs.js`, `update`) — and the tab that was active keeps the moment as its `lastAccessed`; the active tab of a window
  tells the moment of the read (§58). `pinned: true` moves the tab to the end of the pinned ones: `tabs.onMoved`,
  then `{pinned: true}` (`BEHAVIOR-TABGROUPS.md` §19). `muted` is marked with the id of the add-on.
- **The opener of a tab** (`BEHAVIOR-OPENER.md`): `tabs.create` with `openerTabId` carries the link at once, with no
  `tabs.onUpdated` (§1), on a hidden or a discarded opener too (§11). `tabs.update` sets it, points it at another tab
  or at the tab itself, and clears it with `-1`: one `tabs.onUpdated` with `openerTabId` alone, which a listener with
  a filter of `properties` never gets (§3, §10). An opener of another window is refused (§7). Hide, show, discard and
  the pin leave the links as they are (§4, §5, §17); a tab whose opener closes is left without a link, with no event
  (§6). The browser still keeps that opener: a `-1` on such a tab is told all the same, once, and an opener that
  left the window and came back brings no link back (§20).
- **`tabs.move`** (`BEHAVIOR-MOVE-TABS.md`): the events come before the answer, and the answer is the tabs that
  moved, as they are then (§1, §2). Inside a window a tab that changes its index tells `tabs.onMoved`, one that
  stands at its place already tells nothing. A list lands as one block in its order: the first tab goes to the index
  asked for, `-1` and an index past the end being the end, and every next one right after the tab before it — so
  the block forms around its first tab and starts earlier when other tabs of the list stood before it (§5,
  `BEHAVIOR-TABGROUPS.md` §21). The links to the openers stay (§4).
- **A tab moved to another window** tells `tabs.onDetached` and `tabs.onAttached`, nothing else. It arrives without
  its opener, the tabs it was the opener of lose their links, and no `tabs.onUpdated` tells it (§4,
  `BEHAVIOR-OPENER.md` §7, §9). A hidden tab arrives shown, a hidden and discarded one arrives hidden (§1, §3). A
  discarded tab has lost its `sessions` values at the answer (§7); a loaded one gets the moment of the move as its
  `lastAccessed` (§8). The values the button and the sidebar have for the tab go with it (the Firefox sources).
- **The active tab of the window in focus, moved to another window**, arrives inactive. Once every tab of the call
  has moved, the window it left tells `tabs.onActivated` of the tab that takes the focus — the one a close would
  pick, the opener `tabs.create` linked the tab to included; then the answer. A window left without a visible tab tells the focus of the window that takes it
  and closes after the answer, with the hidden tabs it still has: `tabs.onRemoved` with `isWindowClosing: true`,
  `windows.onRemoved` (§9, `BEHAVIOR-OPENER.md` §21).
- **`windows.create({tabId})`** makes a window of a tab that is open: no tab is created, the tab keeps its id.
  `tabs.onDetached`, `tabs.onAttached` at index 0, `windows.onCreated` with `focused: false`, the focus — no window,
  then the new one — `tabs.onActivated` of the tab that takes the focus in the window it left, when it was the
  active one there, and `tabs.onActivated` of the tab itself, with itself as the previous one; then the answer. A
  hidden tab arrives shown, with no event of it, and the window it left tells its own focus once more before the
  focus goes (`BEHAVIOR-CREATE-TABS.md` §69).
- **`tabs.hide` and `tabs.show`**: `tabs.onUpdated` with `hidden` comes before the answer (`BEHAVIOR-CREATE-TABS.md`
  §62). `tabs.hide` answers with the ids it hid: the active tab of a window is passed over with no error
  (`BEHAVIOR-TABGROUPS.md` §9), and so is a tab that is hidden already (§24) or pinned.
- **`tabs.discard`** unloads a loaded tab: `tabs.onUpdated` with `discarded: true`, and the tab keeps its address, its
  place, its opener and its `lastAccessed` (`BEHAVIOR-CREATE-TABS.md` §58). The active tab of a window and a
  discarded tab stay as they are. The page the test opened in the tab is closed.
- **`tabs.remove`**: the tab is out of `tabs.query` when `tabs.onRemoved` comes (`BEHAVIOR-REMOVE-TABS.md` §3). When
  the active tab leaves, the next visible tab to its right takes the focus, else the nearest to its left, with
  `tabs.onActivated` after `tabs.onRemoved` (§2). A tab that `tabs.create` linked to an opener hands the focus to
  that opener instead, until the tab is switched away from; an opener that closes in the same call and a hidden
  opener are passed over (§5, `BEHAVIOR-OPENER.md` §18). A window that loses its last visible tab closes with the hidden tabs it
  still has: `tabs.onRemoved` with `isWindowClosing: true` for each, then `windows.onRemoved` (§1) — after the answer
  of `tabs.remove` (§6).
- **A window in focus that closes** tells `windows.onFocusChanged` twice once everything else is told, the answer of
  `windows.remove` included: no window, then the window that was in focus before it. A window that is not in focus
  closes without a word of the focus (§6).
- **`windows.create`** gives a window in focus with a tab for every url, each born on `about:blank`:
  `tabs.onCreated`, `tabs.onActivated`, `windows.onCreated` with `focused: false`, the focus — no window, then the
  new one — and the other tabs, all before the answer; then the loads (§26, §27, §66). A tab of a new window on a
  page of the add-on tells `about:blank` once more while it loads. Without a url the page is `about:home`. Any type
  but `normal` is a popup window, which `windowType` and `windowTypes` leave out (§61).
- **`windows.update`** with `focused: true` tells `windows.onFocusChanged` of the window before the answer; on the
  window in focus, and with `focused: false`, it tells nothing (§67).
- **`windows.getCurrent` and `windows.getLastFocused`** of the background give the window in focus, a popup window
  too: `getLastFocused` does not look at `windowTypes`, and `currentWindow` of `tabs.query` is that window (the
  Firefox sources: `ext-windows.js`, `ext-tabs-base.js`).
- **`WINDOW_ID_CURRENT`** is the window of the page that calls, for the background the window in focus: in
  `windows.get`, `tabs.query`, `tabs.group`, `sidebarAction.isOpen`. In `tabGroups.query`, in a filter of
  `tabs.onUpdated` and in the details of a value of the button or of the sidebar it is the window in focus, whatever
  page calls (the Firefox sources).
- **The last window of the browser does not close**: the browser would quit, and the add-on with it. A call that
  would close it throws `NotModeledError`. A test of a window that closes starts with two windows.
- **`sessions`**: the values of a tab and of a window go with them; a tab or a window that is gone rejects with
  `Invalid tab ID` or `Invalid window ID` (§29).
- **The closed tabs and windows** are those of the session store: a tab closed in a window that stays open is kept
  with that window, 25 of them at most; a tab that closes with its window is kept in the record of the window, 5
  windows at most; a tab on `about:blank`, `about:newtab` or `about:home` is not kept, nor a window of such tabs
  alone. `sessions.getRecentlyClosed` tells them, the last closed first, `{lastModified, tab}` or
  `{lastModified, window}` with the `sessionId` of each, every record without `maxResults` (the Firefox sources:
  `ext-sessions.js`); a closed tab tells neither its opener nor its pin (`BEHAVIOR-OPENER.md` §15, §59).
- **`sessions.restore(sessionId)`** brings a closed tab back into its window, at its index, as a new tab that is the
  active one: `tabs.onCreated` on `about:blank`, `tabs.onActivated`, then the answer `{lastModified, tab}`, then its
  page loads. It has its values of `sessions` — a read inside `tabs.onCreated` gets them — and no opener (§29,
  `BEHAVIOR-OPENER.md` §16). A closed window comes back as a new window of new tabs: `tabs.onCreated` and
  `tabs.onActivated` of its first tab, `windows.onCreated`, `tabGroups.onCreated` of a native group, which has the
  id it had, the other tabs — born discarded on their addresses, in their groups, `{hidden: true}` of the hidden
  ones after the last `tabs.onCreated` — and the focus by way of no window; only the first tab loads (§27,
  `BEHAVIOR-OPENER.md` §15, `BEHAVIOR-TABGROUPS.md` §18). Without an id it is what was closed last.
- **The button and the sidebar** keep a value for a tab, for a window or for all of them: a tab without a value of
  its own shows the one of its window. A tab that goes to another page loses the values the button had for it, and
  keeps those of the sidebar (the Firefox sources).

The native groups, by `BEHAVIOR-TABGROUPS.md`. A test starts with them by the `group` of its tabs in `launch`, or
makes one the way the add-on does, with `tabs.group`.

```js
const profile = launch(t, {
    windows: [{
        tabs: [{name: 'x'}, {name: 'a1', group: 'work'}, {name: 'a2', group: 'work', hidden: true}],
        groups: {work: {title: 'Work', color: 'red'}},
    }],
});

await background.browser.tabGroups.update(profile.tabGroup('work'), {collapsed: true});
```

- **A group is its tabs**, one block of the strip of its window; a pinned tab is in none. A group left without a tab
  is gone. Its id is a large number made of the moment it was made at, never the id of a group before it (§5); its
  color is the first one no group of the browser has, `blue` for the first.
- **What a change of the membership tells comes last**: once the browser has done everything the call asked for, a
  group left without a tab tells `tabGroups.onRemoved`, and then every tab that changed its group tells
  `tabs.onUpdated` with `groupId`, the tab as it is by then. So the `tabs.onMoved` of a call all come before them
  (§9, §19, §21), and all of it before the answer of the call (§27). Several groups one call leaves without a tab
  tell it in the order they were made in (§27, §33). A group that came to another window or came back with a restored
  window is made anew there, under the id it had, and a group after a restart under a new id (the Firefox sources:
  `tabgroup.mjs`, a `MutationObserver` of every group).
- **A tab the user closed is a tab of its group until it has left the strip**, 110 ms later, and the group lives that
  long: a group it was the last tab of tells `tabGroups.onRemoved` then (§33).
- **`tabs.move` gives a tab the group of the tab that held its new index** when the tab started to move, and no group
  when that tab had none (§1): the same final order can mean a tab of the group or a tab outside it. A list moves
  tab by tab, so the tabs of a group moved to the end or to the start of the strip leave it, and the group is gone,
  unless they stand there already (§2); a list that lands on a tab of a group joins it whole (§11, §21). The end of
  a strip that ends with a group joins the group for the tabs of the window (§20) — every tab of the window moved
  there ends in the group, the bug of §2. A hidden tab follows the same rule (§4).
- **A tab that arrives from another window** takes the group of the tab that held its index, and none past the end
  of the strip, with no `tabs.onUpdated` (§20); a collapsed group it arrives in expands, `tabGroups.onUpdated` before
  the tab leaves its window (§31). A tab of a group that leaves its window leaves the group without a word too, by
  `tabs.move`, `windows.create({tabId})` and `profile.user.detachTab` alike (§16, §17). A group whose last tabs
  leave tells `tabGroups.onRemoved`: after the last `tabs.onAttached` of a `tabs.move`, right before the
  `tabs.onActivated` of the tab `windows.create({tabId})` made a window of (§32). The active tab of a window that
  leaves with tabs which change their group: the window it left tells its next active tab first (§36).
- **`tabs.create` with an index** puts the tab into the group of the tab that held the index, unless that tab is the
  first one of its group: then the new tab lands before the group, in none (§7, §25). Past the end of the strip it
  is in no group (§10). Without an index under `afterCurrent` it is born in the group of the active tab (§10).
  `tabs.onCreated` tells the group already, no `tabs.onUpdated` follows (§7). **With an opener that is in a group**
  the tab is born in that group, whatever the index: before the tab that holds the index when that is a tab of the
  group, else right after its last tab; without an index right after its opener, under `atEnd` at the end of the
  group (§30). A collapsed group the tab is born in expands, `tabGroups.onUpdated` before `tabs.onCreated` (§31).
- **`tabs.group`** makes a group around the first tab of its list: `tabGroups.onCreated`, the other tabs are pulled
  to it in the order of the list, `tabs.onMoved` of each that moves, then `tabs.onUpdated` of every tab (§3). With a
  `groupId` the tabs join that group: a tab that stands before it lands at its start, any other at its end, so a tab
  next to the group does not move; a tab of the group stays as it is, with no event (§23). **The window of a join is
  the window of the call**: without `createProperties` that is the window of the page, for the background the one
  in focus, and a tab that stands before a group of another window goes to its end (§29). A tab of another group
  leaves it and tells the new one alone; a new group whose first tab stands in the middle of a group is made right
  after that group. A tab of another window comes to the end of the strip first, `tabs.onDetached` and
  `tabs.onAttached`. The last pinned tab of the window is unpinned, `tabs.onUpdated` with `pinned: false` after the
  moves (§35).
- **`tabs.ungroup`** takes the tabs out in the order of the strip, to right after the last tab of their group; when
  the first of them is the first tab of the group they stay where they are, before it. A tab that is in no group, a
  pinned one too, is passed over (§3, §9, §12, §22).
- **The pin of a tab of a group** takes it out of the group: `tabs.onMoved`, `tabGroups.onRemoved` when it was the
  last tab, `tabs.onUpdated` with `groupId: -1`, then with `pinned: true`. The unpin brings nothing back (§19).
  `tabs.hide` and `tabs.show` leave the group as it is, and a group whose every tab is hidden is still there (§4).
- **`tabGroups.update`** tells a `tabGroups.onUpdated` for each property that changes, `collapsed` first, then
  `color`, then `title`, the group as it is by then. `collapsed` is a flag of the group: its tabs are not hidden, and
  a tab activated in a collapsed group tells `tabs.onActivated` alone (§5). The id of a group cannot be changed:
  the call throws.
- **`tabGroups.move`** puts the first tab of the group at the index, `-1` for the end of the strip: `tabs.onMoved` of
  every tab, the last one first on the way towards the end, then `tabGroups.onMoved`. An index between the tabs of
  another group or among the pinned tabs is refused. In another window the group keeps its id: `tabs.onDetached`
  and `tabs.onAttached` of every tab, `tabGroups.onMoved`, then `tabs.onUpdated` with `groupId` of every tab (§28).
- **`tabs.remove` of every tab of a group** tells `tabGroups.onRemoved` after the `tabs.onRemoved` of the tabs, in
  one call and one by one alike (§26). The tabs of such a group close after the other tabs of the list, in the
  order of the strip, the active tab last; several such groups close in the order the list names them (§33). The
  browser keeps a group closed in one call as a saved one, which no API shows: the stub keeps none.
- **A window that closes** tells `tabGroups.onRemoved` with `isWindowClosing: true` of every group it has, before
  `windows.onRemoved` when the first listener of `tabGroups.onRemoved` was added before the first one of
  `windows.onRemoved`, after it otherwise (§34).

## How to add a method or an event

One entry in the block of its namespace in `browser-stub.js`, under the label of its source:

```js
// the path goes after the root of the add-on as it is, "./" at its start included; one "/" at its start is dropped, and
// an address that begins with the root comes back as it is (the Firefox sources: ExtensionChild.sys.mjs, getURL)
defineMethod('runtime.getURL', {
    run(call, path) {
        const root = `${call.caller.addon.origin}/`;

        return path.startsWith(root) ? path : root + path.replace(/^\//, '');
    },
});
```

- The schemas of Firefox have an entry of the name, of that kind. An unknown name, an unknown key of the scheme, a value
  that is not valid or a second entry of one name throws while the file loads.
- The arguments come checked by the schemas of Firefox (above): the model does not check their form, only what of them
  it does not model.
- The label is the `§` of `docs/BEHAVIOR-*.md` the model stands on, read whole before the model is written; or `(MDN)`,
  `(the Firefox sources: <file>)`, `(a published add-on relies on it)`. A branch no fact covers is
  `call.notModeled(what)`, never a guess.
- `run(call, ...args)` runs at the call, on a copy of the arguments the schemas gave; what it returns is the answer, which comes after
  the trip. What it throws is thrown at the call, as the browser throws an error of the schema
  (`BEHAVIOR-ERRORS.md` §2). `call.refuse(message)` makes the call reject as the browser refuses: an `Error` with the
  message, `fileName` `'undefined'`, `lineNumber` `0`, an empty stack (§1). A model that returns a promise answers once
  it settles: a request that waits for the user.
- `call.profile` is the state of the browser, `call.caller` is `{addon, context}`.
- `call.before(event, ...args)` sends an event that comes before the answer, `call.after(event, ...args)` one that
  comes after it; which one is written in the `§` of the event.
- How a method is called is what its schema says, not a key of the scheme: a method that is not `async` in the schema
  answers at once, without a trip (`runtime.getURL`); one with `requireUserInput` works only in a user input handler
  (`permissions.request`), outside one the page itself rejects the call at once. The keys of a scheme, `METHOD_RULES`:
  `run`; `latency` — ms of its trip; `sharedAnswer` — the answer is an object of the browser itself and reaches the
  page as it is (the window of `runtime.getBackgroundPage`). The last two are for a method that makes a trip: on one
  that answers at once they throw while the file loads. Of an event, `defineEvent(name, scheme)`:
  `filter(listenerArgs, eventArgs, context)` — whether a listener added with these arguments of `addListener` gets the
  event, or the arguments it gets instead (`tabs.onUpdated` with `properties`); `checkFilter(check, ...listenerArgs)` —
  `check.notModeled(what)` for such arguments the schemas took and the model does not know; `sharedArgs` — the
  listeners of a context get one copy of the arguments for all of them (a message, `BEHAVIOR-LISTENERS.md` §10), where
  by default every listener gets a copy of its own (§11); `userGesture` — the user causes the event, and its listeners
  run as handlers of user input (`commands.onCommand`, `menus.onClicked`, `browserAction.onClicked`). Two keys are of
  the models of the stub alone, `profile.handle` takes neither: `answer(outcomes, eventArgs)` — the browser takes an
  answer from the listeners, and this makes one out of what each did, `{result, threw, error}` with the `response` of
  a message or the `listenerArgs` of a request, against the arguments of the event; such an event goes by the
  functions `sendMessage` or `ask` of the stub, not by `call.before` and `call.after`; and, with `answer`, `errorCopy` —
  the `error` event of a listener that throws carries a copy of the error (§4).
- Its row goes into the table of the coverage below, its test into `browser-stub.test.js`: the test repeats the table
  or the log of the `§` and names it.

## What the measured facts mean for a test

- **The names in `browser`** come out of the schemas of Firefox, as Firefox builds `browser` out of them
  (`browser-stub-schemas.js`, `namesOf`). A name is there when its entry is of the manifest version of the add-on,
  allows the kind of the page and the page has one of its permissions: a permission of the manifest or a granted one,
  `manifest:<key>` when the manifest has that key. The object of a namespace is there when the namespace has a key of
  that manifest version: `browser.events`, a namespace of types only, is an empty object. An enumeration of a schema
  is an object of its values, `{UPPER: 'value'}`; a constant is its value; `runtime.id`, `runtime.lastError`,
  `extension.lastError` and `extension.inIncognitoContext` have the values of the implementation, and another property
  that is not a constant throws `NotModeledError` when it is read. So any manifest gets the names Firefox gives it, and
  the background and a page get the same names (`BEHAVIOR-API.md` §1, §3).
- **A name the context cannot use reads `undefined`** (§2): `browser.bookmarks` without its permission. In the stub
  such a name is simply not there. A test asks for the value, never for whether the name is listed: in the browser the
  list changes after the first read.
- **`runtime.getManifest()`** gives the manifest as the browser keeps it (§5): every key of the schema, `null` or the
  default of the schema where the file has none, the addresses whole, the fragment kept. The stub makes it as Firefox
  does: the file normalized by the schemas of Firefox, the strings the schema marks `localize` translated, then what
  `parseManifest` of `Extension.sys.mjs` changes in it — `applications`, the name cut to 75 characters, the defaults of
  `browser_style`, `granted_host_permissions`, the optional permissions not of MV2 left out. So a module that compares
  `location.href` with a field of the manifest tells its page as it does in the browser, and
  `browser_action.default_icon` is a whole address too (the Firefox sources; §5 had no icon). Every call gives a copy.
- **An optional permission** adds its names (§6), the ones the schemas put under it: `bookmarks` the whole
  `browser.bookmarks`, `nativeMessaging` the functions `runtime.connectNative` and `runtime.sendNativeMessage`,
  `browserSettings` the whole `browser.browserSettings`.
- **A grant needs no reload** (§6): the names come to the background that runs and to the pages that are open, with
  `permissions.onAdded`, which names only what was not granted before (the Firefox sources:
  `ExtensionPermissions.sys.mjs`, `add`). **A removal takes them away at once** (§7), `permissions.onRemoved` comes before
  `permissions.remove` resolves, and a function taken from the namespace before the removal refuses with
  `An exception was thrown`. The fact does not tell a throw from a rejection; by the Firefox sources it is thrown at
  the call, and so the stub throws. It keeps refusing when the permission comes back: `browser` then has a new one.
  The listeners of the events of the namespace leave with it. Every open context of the add-on gets the change, a
  content script too (the Firefox sources: `Schemas.sys.mjs`, `permissionsChanged`). A setting of `browserSettings`
  the add-on holds goes with the permission: the browser has its own value again (the Firefox sources:
  `ExtensionPreferencesManager.sys.mjs`, `removeSettingsForPermissions`).
- **`runtime.onInstalled`** comes by the rows of `BEHAVIOR-LIFECYCLE.md` §1: an install, an update, a reload of a
  temporary add-on; a restart of the browser gives no event. It comes one trip after the background opens (§2): a
  listener the first run of the modules adds gets it, a listener added after an answer of the browser misses it. A
  module the test imports right after `background()` subscribes in time, whatever it imports before it does.
- **`runtime.onStartup`** comes to the background that starts with the browser, at the same time
  (`BEHAVIOR-CREATE-TABS.md` §55): the first background of a `launch` without `installed` and `temporary`, and the one
  after `profile.restart()`. A reload, a disable and an enable of the add-on give none (MDN).
- **`runtime.reload()`** closes the pages before the background (§9) and empties `storage.session` (§10);
  `storage.local`, `storage.sync` and `localStorage` stay. The test opens the next background itself. That
  background gets `runtime.onInstalled` of an update when the add-on is temporary, and no event when it is installed.
  What else a reload, a disable and a restart of the browser do — "A reload, a disable, a restart".
- **`browser.storage`**: the answer of a write comes before its events, every context of the add-on gets them, the
  writer too (`BEHAVIOR-STORAGE.md` §4, §5). `storage.sync` differs from `storage.local` and `storage.session` in the
  first write of a key and in the removal of an absent one (§8). A read answers with the keys the area holds (§9); a
  default of `undefined` for a key that is not there is the one form every area answers its own way (§10).
- **A manifest without `browser_action` or `sidebar_action`** has no button or no sidebar: `browser` has no
  `browserAction` or `sidebarAction`, and `profile.user.clickButton()`, a command or a menu item that would open them
  throw.

## Coverage

A namespace that is not in the table is not modeled at all. The constants and the enums of every namespace
(`runtime.PlatformOs`, `tabs.TabStatus`, `windows.WINDOW_ID_NONE`) are the values of the schemas. Three
permissions of the manifest have no namespace of their own: `tabHide` gives `tabs.hide` and `tabs.show`,
`webRequestBlocking` the blocking listeners of `webRequest`, and `unlimitedStorage` no name at all — the stub limits no
storage.

| Name | State | Source |
| - | - | - |
| `runtime.getManifest` | by a fact | `BEHAVIOR-API.md` §5; the file normalized by the schema and the `__MSG_…__` strings of `localize` translated, the Firefox sources (`_getNormalizedManifest` and `parseManifest` of `Extension.sys.mjs`, `LocaleData.localize`) |
| `runtime.id`, `runtime.lastError` | by the contract of the API | MDN: the id of the add-on, `null` |
| `runtime.getURL` | by the contract of the API | the Firefox sources: `ExtensionChild.sys.mjs`, `getURL` — the path goes after the root of the add-on as it is, `./` at its start too; one `/` at its start is dropped, and an address that begins with the root comes back as it is |
| `runtime.getBrowserInfo`, `runtime.getPlatformInfo` | by the contract of the API | MDN |
| `runtime.onInstalled` | by a fact | `BEHAVIOR-LIFECYCLE.md` §1, §2; the first load of a temporary add-on by the Firefox sources: `ext-runtime.js` |
| `runtime.onStartup` | by a fact | `BEHAVIOR-CREATE-TABS.md` §55; MDN: no event at a reload, a disable or an enable of the add-on |
| `runtime.reload` | by a fact | `BEHAVIOR-LIFECYCLE.md` §1, §9, §10; an installed add-on is disabled and enabled, no `runtime.onInstalled`, by the Firefox sources: `XPIDatabase.sys.mjs`; that it shows the tabs the add-on hid, by the words of the developer, who saw it by hand |
| `runtime.getBackgroundPage` | by the contract of the API | MDN: the window of the background; `null` for a page in a container by `BEHAVIOR-CREATE-TABS.md` §19 |
| `runtime.sendMessage`, `runtime.onMessage`, `runtime.onMessageExternal` | by a fact | `BEHAVIOR-LISTENERS.md` §3, §4, §10; `BEHAVIOR-CREATE-TABS.md` §56; `BEHAVIOR-ERRORS.md` §2; the answers of `onMessageExternal` and of several contexts by the same rules, not measured |
| `runtime.connect`, `runtime.onConnect`, the port | by a fact | `BEHAVIOR-CREATE-TABS.md` §56, §63; `BEHAVIOR-LIFECYCLE.md` §9 |
| `runtime.sendNativeMessage`, `runtime.connectNative` | by the contract of the API | the Firefox sources: `NativeMessaging.sys.mjs`, `ExtensionChild.sys.mjs`, `child/ext-runtime.js`; the host is `profile.host` |
| `runtime.openOptionsPage`, `getContexts`, `getDocumentId`, `getFrameId`, `getVersion`, `setUninstallURL`; `runtime.onConnectExternal`, `onPerformanceWarning`, `onSuspend`, `onSuspendCanceled`, `onUpdateAvailable` | not modeled | |
| `management.getAll`, `management.onEnabled`, `onDisabled`, `onInstalled`, `onUninstalled` | by a fact | `BEHAVIOR-CREATE-TABS.md` §36, §43, §44, §48, §49, §55, §57 |
| `management.get`, `management.getSelf` | by the contract of the API | MDN |
| `management.install`, `setEnabled`, `uninstallSelf` | not modeled | |
| `i18n.getMessage`, `i18n.getUILanguage` | by the contract of the API | the Firefox sources: `LocaleData` of `ExtensionCommon.sys.mjs`, `ext-i18n.js` |
| `i18n.detectLanguage`, `getAcceptLanguages`, `getPreferredSystemLanguages` | not modeled | |
| `storage.local`, `storage.session`: `get`, `set`, `remove`, `onChanged`; `storage.onChanged` | by a fact | `BEHAVIOR-STORAGE.md` §1–§7; the forms of `get` §9, §10 |
| `storage.sync`: `get`, `set`, `remove`, `onChanged` | by a fact | `BEHAVIOR-STORAGE.md` §8; the forms of `get` §9, §10 |
| `storage.local`, `storage.session`, `storage.sync`: `clear` | by the contract of the API | MDN: every key is removed; its event is the one of a removal, not measured |
| `getBytesInUse`, `getKeys` of every area; `storage.managed` | not modeled | |
| `permissions.contains`, `request`, `remove`, `permissions.onAdded`, `onRemoved` | by a fact | `BEHAVIOR-API.md` §6, §7; the rest by the Firefox sources: `ext-permissions.js`, `ExtensionPermissions.sys.mjs`, `ExtensionCommon.sys.mjs` |
| `permissions.getAll` | not modeled | |
| `alarms.create`, `get`, `getAll`, `clear`, `clearAll`, `alarms.onAlarm` | by the contract of the API | the Firefox sources: `ext-alarms.js`, `alarms.json` |
| `notifications.create`, `clear`, `getAll`, `notifications.onShown`, `onClicked`, `onClosed` | by a fact | `BEHAVIOR-NOTIFICATIONS.md` §1–§12, the facts of Windows, and of Linux for the first alert of an id with an icon and its removal from the notification center; the list on another os by the Firefox sources: `ext-notifications.js` |
| `notifications.onButtonClicked` | not modeled | |
| `commands.onCommand` | by the contract of the API | the Firefox sources: `ext-commands.js`, `ExtensionShortcuts.sys.mjs` |
| `commands.getAll`, `update`, `reset`, `openShortcutSettings`, `commands.onChanged` | not modeled | |
| `browserAction.getTitle`, `setTitle`, `getPopup`, `setPopup`, `getBadgeText`, `setBadgeText`, `getBadgeBackgroundColor`, `setBadgeBackgroundColor`, `setIcon`, `enable`, `disable`, `isEnabled` | by the contract of the API | the Firefox sources: `ExtensionActions.sys.mjs`, `ext-browserAction.js`; the global values, those of a window and those of a tab |
| `browserAction.onClicked`, `browserAction.openPopup` | by the contract of the API | the Firefox sources: `ExtensionActions.sys.mjs`, `ext-browserAction.js`; the click is `profile.user.clickButton` |
| `browserAction.getBadgeTextColor`, `setBadgeTextColor`, `getUserSettings`; `browserAction.onUserSettingsChanged` | not modeled | |
| `sidebarAction.getTitle`, `setTitle`, `getPanel`, `setPanel`, `setIcon`, `open`, `close`, `toggle`, `isOpen` | by the contract of the API | the Firefox sources: `ext-sidebarAction.js`; the global values, those of a window and those of a tab |
| `menus.create`, `update`, `remove`, `removeAll` | by a fact | `BEHAVIOR-MENUS.md` §1–§5; the rest by the Firefox sources: `ext-menus.js`, `ExtensionMenus.sys.mjs`, `menus.json` |
| `menus.onClicked` | by the contract of the API | the Firefox sources: `ext-menus.js`; the click is `profile.user.clickMenu` |
| `menus.refresh`, `getTargetElement`, `menus.onShown`, `onHidden` | not modeled | |
| `contextualIdentities.get`, `query`, `create`, `update`, `remove`, `contextualIdentities.onCreated`, `onUpdated`, `onRemoved` | by a fact | `BEHAVIOR-CREATE-TABS.md` §71: the event of `create`, `update` and `remove` comes before the answer of the call; the rest by the Firefox sources: `ext-contextualIdentities.js`, `ContextualIdentityService.sys.mjs` |
| `contextualIdentities.move`, `getSupportedColors`, `getSupportedIcons`, `getSiteAssociation`, `setSiteAssociation`, `removeSiteAssociation`, `querySiteAssociations`, `contextualIdentities.onSiteAssociationChanged` | not modeled | |
| `cookies.getAllCookieStores` | by a fact | `BEHAVIOR-CREATE-TABS.md` §60; the Firefox sources: `ext-cookies.js` |
| `cookies.get`, `getAll`, `remove`, `set`, `cookies.onChanged` | not modeled | |
| `downloads.download`, `search`, `cancel`, `downloads.onCreated`, `onChanged` | by a fact | `BEHAVIOR-DOWNLOADS.md` §1–§7; the fields of an item and the refusals the doc does not have by the Firefox sources: `ext-downloads.js`, and the names of the files by `nsExternalHelperAppService.cpp` (`SanitizeFileName`) |
| `downloads.erase`, `removeFile`, `show`, `showDefaultFolder`, `downloads.onErased` | by the contract of the API | the Firefox sources: `ext-downloads.js` |
| `downloads.pause`, `resume`, `getFileIcon` | not modeled | |
| `bookmarks.get`, `getTree`, `getSubTree`, `getChildren`, `search`, `create`, `update`, `move`, `remove`, `removeTree`, `bookmarks.onCreated`, `onChanged`, `onMoved`, `onRemoved` | by the contract of the API | the Firefox sources: `ext-bookmarks.js`, `Bookmarks.sys.mjs`, `PlacesUtils.sys.mjs`; the url of a bookmark by `BEHAVIOR-CREATE-TABS.md` §42 |
| `bookmarks.getRecent` | not modeled | |
| `browserSettings.newTabPosition`, `browserSettings.verticalTabs`: `get`, `set`, `clear`, `onChange` | by the contract of the API | the Firefox sources: `ext-browserSettings.js`, `ExtensionPreferencesManager.sys.mjs`, `ExtensionSettingsStore.sys.mjs`, `firefox.js` |
| every other setting of `browserSettings` | not modeled | |
| `tabs.create`, `tabs.onCreated` | by a fact | `BEHAVIOR-CREATE-TABS.md` §1–§6, §9, §11–§17, §20, §23, §30, §34, §37, §46, §60, §64, §65; `BEHAVIOR-OPENER.md` §1, §2, §12, §13, §19; `BEHAVIOR-TABGROUPS.md` §7, §10, §25, §30, §31; the checks the docs do not have by the Firefox sources: `ext-tabs.js` |
| `tabs.get`, `tabs.getCurrent` | by a fact | `BEHAVIOR-ERRORS.md` §1, §2; `BEHAVIOR-API.md` §5; what a tab tells of itself by the Firefox sources: `ext-tabs-base.js`, `ext-browser.js` |
| `tabs.query` | by the contract of the API | the Firefox sources: `ext-tabs-base.js`; `BEHAVIOR-CREATE-TABS.md` §61, `BEHAVIOR-REMOVE-TABS.md` §4; a `url` by the match patterns of MDN, a page of an extension too: a published add-on looks for its own pages so |
| `tabs.update`, `tabs.onUpdated`, `tabs.onActivated`, `tabs.onMoved` | by a fact | `BEHAVIOR-CREATE-TABS.md` §23, §31, §37, §47, §53, §58; `BEHAVIOR-TABGROUPS.md` §19, §37; `BEHAVIOR-OPENER.md` §3, §7, §10, §17, §20; `BEHAVIOR-ERRORS.md` §1, §2; the sound by the Firefox sources: `ext-tabs.js`, `ext-browser.js` |
| `tabs.move`, `tabs.onDetached`, `tabs.onAttached` | by a fact | `BEHAVIOR-MOVE-TABS.md` §1–§5, §7–§9; `BEHAVIOR-TABGROUPS.md` §1, §2, §4, §11, §16, §20, §21, §31, §32, §36; `BEHAVIOR-OPENER.md` §7, §9, §21; the steps of a list, the only tab of a window and the edge of the pinned tabs by the Firefox sources: `ext-tabs.js`; a tab of another window at the index of the first tab of a group by `Tabbrowser.sys.mjs`, `adoptTab` |
| `tabs.hide`, `tabs.show` | by a fact | `BEHAVIOR-TABGROUPS.md` §9, §24; `BEHAVIOR-CREATE-TABS.md` §62; `BEHAVIOR-OPENER.md` §4; a pinned tab and a tab that is not hidden by the Firefox sources: `Tabbrowser.sys.mjs` |
| `tabs.discard` | by the contract of the API | the Firefox sources: `ext-tabs.js`, `Tabbrowser.sys.mjs`; what a discarded tab keeps by `BEHAVIOR-CREATE-TABS.md` §30, §58, `BEHAVIOR-OPENER.md` §5 |
| `tabs.remove`, `tabs.onRemoved` | by a fact | `BEHAVIOR-REMOVE-TABS.md` §1–§6; `BEHAVIOR-OPENER.md` §18; `BEHAVIOR-TABGROUPS.md` §26, §33; the order of a list by the Firefox sources: `removeTabs`, `removeTabGroup` |
| `tabs.sendMessage` | by a fact | `BEHAVIOR-CREATE-TABS.md` §22, §56; `BEHAVIOR-ERRORS.md` §2 |
| `tabs.group`, `tabs.ungroup` | by a fact | `BEHAVIOR-TABGROUPS.md` §3, §9, §12, §22, §23, §27, §29, §35; where a new group stands when its first tab is the first or the last tab of a group, a tab of another window that is first in the list, and what is refused by the Firefox sources: `ext-tabs.js`, `tabgroup.mjs` |
| `tabGroups.get`, `query`, `update`, `tabGroups.onCreated`, `onUpdated`, `onRemoved` | by a fact | `BEHAVIOR-TABGROUPS.md` §3, §5, §9, §15, §19, §26, §27, §31–§34; what a group tells of itself, its id, its color, the groups of a window that closes in the order of the strip and the refusals by the Firefox sources: `ext-tabGroups.js`, `tabgroup.mjs`, `tabgroup-menu.mjs`, `tabGroups.json` |
| `tabGroups.move`, `tabGroups.onMoved` | by a fact | `BEHAVIOR-TABGROUPS.md` §28; the events of a group the user drags or moves to a new window: §14, §16, §17; a window that is not a normal one, refused by the Firefox sources: `ext-tabGroups.js` |
| `tabs.reload`, `duplicate`, `highlight`, `moveInSuccession`, `warmup`, `connect`, `executeScript`, `insertCSS`, `removeCSS`, `detectLanguage`, `toggleReaderMode`, `captureTab`, `captureVisibleTab`, `getZoom`, `setZoom`, `getZoomSettings`, `setZoomSettings`, `goBack`, `goForward`, `print`, `printPreview`, `saveAsPDF`; `tabs.onHighlighted`, `onReplaced`, `onZoomChange` | not modeled | |
| `windows.get`, `getCurrent`, `getLastFocused`, `getAll` | by a fact | `BEHAVIOR-ERRORS.md` §1; `BEHAVIOR-CREATE-TABS.md` §61; what a window tells of itself by the Firefox sources: `ext-windows.js`, `ext-tabs-base.js` |
| `windows.create`, `windows.onCreated` | by a fact | `BEHAVIOR-CREATE-TABS.md` §6, §8, §26, §27, §61, §66, §69; what is refused by the Firefox sources: `ext-windows.js` |
| `windows.update`, `windows.remove`, `windows.onRemoved`, `windows.onFocusChanged` | by a fact | `BEHAVIOR-CREATE-TABS.md` §66, §67; `BEHAVIOR-REMOVE-TABS.md` §1, §6; the title preface and what is refused by the Firefox sources: `ext-windows.js` |
| `sessions.setTabValue`, `getTabValue`, `removeTabValue`, `setWindowValue`, `getWindowValue`, `removeWindowValue` | by the contract of the API | the Firefox sources: `ext-sessions.js`; a tab and a window that are gone by `BEHAVIOR-CREATE-TABS.md` §29 |
| `sessions.restore` | by a fact | `BEHAVIOR-CREATE-TABS.md` §27–§29, §33; `BEHAVIOR-OPENER.md` §15, §16; `BEHAVIOR-TABGROUPS.md` §18; which closed thing an id or no id names, the index of a tab, what is refused, and the answer against the events by the Firefox sources: `ext-sessions.js`, `SessionStore.sys.mjs` |
| `sessions.getRecentlyClosed`, `forgetClosedTab`, `forgetClosedWindow` | by the contract of the API | the Firefox sources: `ext-sessions.js`, `ext-browser.js` (`convertFromSessionStoreClosedData`), `SessionStore.sys.mjs`, `firefox.js`; the keys of a closed tab by `BEHAVIOR-OPENER.md` §15, `BEHAVIOR-CREATE-TABS.md` §59 |
| `sessions.onChanged` | not modeled | |
| `webRequest.onBeforeRequest`, `onBeforeSendHeaders`, `onSendHeaders`, `onBeforeRedirect`, `onCompleted`, `onErrorOccurred` | by a fact | `BEHAVIOR-LISTENERS.md` §5, §6, §12; `BEHAVIOR-CREATE-TABS.md` §21, §23–§25; the filter of a listener, what a request tells of itself and what a canceled load does to its tab by the Firefox sources: `WebRequest.sys.mjs`, `ChannelWrapper.cpp`, `ext-tabs-base.js`; the match patterns by MDN |
| `webRequest.onAuthRequired`, `onHeadersReceived`, `onResponseStarted`; `webRequest.filterResponseData`, `getSecurityInfo`, `handlerBehaviorChanged` | not modeled | the stub knows no answer of a server for the page of a tab |

Of the names that have a model, these branches are not modeled: the call throws `NotModeledError`, and where there
is no call of the add-on to throw into, the profile records one.

- a key with a value the schemas of Firefox take and the model does not know, and a branch of the schemas the port
  does not run (The schemas of Firefox, above);
- the manifest of the add-on, at `launch`: a manifest version other than 2; a manifest without
  `browser_specific_settings.gecko.id`; the `activeTab` permission without `tabs`; a host permission of another form
  than `<all_urls>` or `scheme://host/path`;
- a page that changes its own address or loads again: `location.assign`, `replace`, `reload`, an assignment of
  `location`, of `location.href` or of another part of the address (`BEHAVIOR-CREATE-TABS.md` §22 has where the tab
  ends, not the events of the load); `fetch` of a file
  the add-on has not, or with options for a file of it;
- an import with attributes in a module of the add-on, a JSON module (`with {type: 'json'}`): the loader gives every
  file as a script;
- `sessions.restore`: a closed tab that was hidden, pinned or in a native group, or on an address nothing is loaded
  for; a closed window that is not a normal one, has a pinned tab (§59 measured one window of them), whose first tab
  is not its active one or is in a native group, or with an inactive tab on an `about:` page. The closed tabs and
  windows after a tab was closed before its first page loaded — a tab born discarded, a discarded tab of `launch`, a
  tab closed on its way from `about:blank` — and after a restart of the browser: what the session store keeps then
  is not measured, and `getRecentlyClosed`, `restore`, the two `forget` methods and
  `profile.user.restoreClosedWindow` throw from then on;
- `webRequest`: a match pattern of another form than `<all_urls>` or `scheme://host/path`; a filter by `incognito`;
  `requestBody` and `responseHeaders`; the requests of a page that loads in reader mode; a redirect of a
  `view-source:` load, a redirect to an address that is not `http` or `https`, and one a listener of
  `onBeforeSendHeaders` makes; what a request tells when its load ends before it does, the tab closed or sent
  elsewhere — recorded when the add-on listens to `onErrorOccurred` or `onCompleted`;
- `tabs.create`: an address of a kind `BEHAVIOR-CREATE-TABS.md` §16 has not (`blob:`, `resource:`, an `about:` page it
  does not list); an address over the length limit that has a user name; a page of the add-on that is not a file of
  it; a page of a disabled extension; a `cookieStoreId` that is neither the default one nor the one of a container; a
  tab in a window that is not a normal one; a tab born muted and active, or muted and pinned: the order of its
  events; a tab born pinned with an opener, or pinned without an index while the active tab is pinned. Without an
  index: with an opener under `afterCurrent` or `atEnd`, with a hidden or a pinned opener; with an opener that has a
  tab of its own already, unless the opener is the active tab and since its last tab was created that way the strip
  of the window did not change, got a tab without a link right after the opener, or saw the active tab go to another
  tab and back. Under `afterCurrent` with a hidden tab right after the active one and a visible one beyond it, or
  with the active tab among the pinned ones and another pinned tab after it;
- `tabs.update`: `autoDiscardable`, `highlighted`, `successorTabId`; an address nothing is loaded for (`about:blank`,
  `ftp:`, a page of an extension the browser does not know); the activation of a hidden tab, and of a discarded tab
  on an address nothing is loaded for; the pin of a hidden tab; the unpin of a tab that has pinned tabs after it; a
  tab of a group pinned by the call that activates it or switches its sound;
- `tabs.move` to another window: the active tab of a window that is not in focus; the active tab together with
  the tab that would take the focus, or one `tabs.create` linked to an opener together with other tabs of its
  window; a window left without a visible tab by several tabs, or by a tab that goes to a window which was not in
  focus before it; a pinned tab; a muted tab, or one that plays a sound — the `tabs.onUpdated` of its sound that
  follows; a window that is not a normal one;
- `tabs.discard` of a tab that is loading, that plays a sound or that is on an `about:` page other than
  `about:blank` and the reader;
- the native groups, where no fact has the events or their order:
  - `tabs.group` in a window that is not a normal one; of a pinned tab that joins a group, that has pinned tabs after
    it, or that goes into a new group with a tab of a group or of another window; of a tab of another window that is
    the active tab of its window, a tab of a group, pinned, muted or playing a sound, or a tab of a window that is
    not a normal one; a tenth group, whose color is a random one;
  - `tabs.group` with a `groupId` of a group of another window than the one of the call, for a tab of the window of
    the call whose index is less than the index the first tab of the group has in its own window;
  - `tabs.create` with an opener that is hidden, or in a collapsed group; without an index after a tab of its opener
    that is in a group while the opener is in none; a tab born in a collapsed group as the active tab or without an
    index; `afterCurrent` with only hidden tabs after the active one, the active tab or one of them in a group;
  - the last tabs of a group that leave their window together with the active tab of a window, by `tabs.move`,
    `windows.create({tabId})` or `profile.user.detachTab`; a move into a window with a collapsed group of tabs of
    that window and of another one; a move that leaves a window without a visible tab, into a window with a group,
    together with tabs of that window;
  - `tabs.remove` of whole groups in several windows, or with the active tab of the window, which is not a tab of the
    only such group; of several tabs, which closes their window with a group in it;
  - a window that closes with a group in it, while the listeners of `tabGroups.onRemoved` and of `windows.onRemoved`
    were added in turns, or in another order in another page: the browser tells every listener in the order it was
    added, the stub an event to all its listeners at once, and the profile records the error;
  - `tabGroups.move` to another window of a group that is collapsed, has the active tab of its window or a tab that
    is muted or playing a sound, lands at the first tab of a group, or leaves its window without a visible tab;
    `tabGroups.query` by `title`, which is a pattern;
  - `profile.user.moveTab` to the edge of a group or into a collapsed one; `profile.user.moveGroup` of a collapsed
    group, of a group with a hidden tab or with the active tab of its window, over hidden tabs, of a group of a
    window that is not the normal window in focus, and to where the group stands;
    `profile.user.moveGroupToNewWindow` of a group that is collapsed, has a tab that is discarded, muted or playing
    a sound, has the active tab of its window that `tabs.create` linked to an opener, stands in a window that is not
    the normal window in focus, or leaves its window without a visible tab; `profile.user.deleteGroup` of a group with a hidden tab or with the active tab of its window; a
    move, an ungroup or a delete of a group with a tab the user closed that has not left the strip yet;
- the active tab that closes, by `tabs.remove` or by `profile.user.closeTab`, linked to an opener by `tabs.create`:
  which tab takes the focus when the strip of the window changed since the link in any way but the measured ones —
  the activation of the tab by `tabs.update`, the active tab going to another tab and back — so after a tab was
  created, removed, pinned, moved, hidden, shown or discarded, unless the opener is hidden; when `tabs.update`
  changed the opener of the tab; when the opener is pinned or discarded. The same changes of the strip between two
  tabs created without an index for one opener. The user closing the last visible tab of a window; anything that
  would close the last window of the browser;
- `profile.user.moveTab` and `profile.user.detachTab` in a window that is not the normal window in focus;
  `moveTab` across the edge of the pinned tabs and over hidden tabs; `detachTab` of a tab `windows.create` does not
  take, and of a tab `tabs.create` linked to an opener that is not the active one;
- `tabs.query` by `title`, by `<all_urls>` and by a `url` pattern of another form than `scheme://host/path`, a
  `tabs.onUpdated` listener with a filter of `urls`: whether an address or a title matches a pattern;
  `tabs.sendMessage` with options;
- `windows.create` with the `tabId` of a tab that is pinned, muted or playing a sound, discarded, the last visible
  one of its window or a tab of a window that is not the normal window in focus; with a `tabId` and a type
  that is not `normal`. `windows.create` with a geometry or with a state that is not `normal`, with
  `focused: false`, on a page of another extension; `windows.update` with a geometry or such a state;
- the content script of a tab that is not on a web page;
- `browserAction` and `sidebarAction`: a popup or a panel outside the add-on, and one on a page that is not a file of
  the add-on once it is to open; an icon that is not a path inside the add-on or a `data:` address; a badge color
  that is not an array, a hex color or `transparent`; `browserAction.openPopup` outside a handler of user input,
  where the browser asks a preference whose value is not in the sources, and with the popup open already; a click on
  the button while its popup is open; the sidebar of a window that is not a normal one, and the commands
  `_execute_browser_action` and `_execute_sidebar_action` while such a window is in focus;
- a menu item of the command `_execute_page_action`: the stub has no page action;
- `notifications`: an option other than `type`, `title`, `message` and `iconUrl`: the facts were measured with these
  four. A `create` or a `clear` of
  an id whose first alert has not ended yet (`BEHAVIOR-NOTIFICATIONS.md` §7), a `create` with the id of an alert the
  browser does not list any more, a `create` without an icon over a notification of the same id, a click on an alert
  the browser does not list. With a `platform` other than `'win'`: a `create` with an id that is listed; and where
  the add-on listens to `notifications.onShown` or `notifications.onClosed`, the profile records the error at a
  `create`, at a `clear` and at a click — but for `notifications.onShown` of a `create` with an icon on `'linux'`,
  which comes after the answer as on Windows (§12); a `clear` before that alert came up records it for
  `notifications.onShown` too, since that such an alert never comes is measured on Windows alone (§4). With a `platform` other than `'win'` and `'linux'`: the removal of
  an alert from the notification center, `profile.user.closeNotification`;
- `menus.create` and `menus.update` with `onclick`; a click on an
  item with `documentUrlPatterns` or `targetUrlPatterns`, or under one, in any menu but the one of a bookmark, and a
  click that has a radio group to name under such an item: whether an address matches a pattern; a click on an item
  under a disabled one: whether its menu opens;
- `downloads.download` without `filename`, with options other than `url`, `filename`, `saveAs` and `conflictAction`,
  with a file that is there already and no `conflictAction: 'overwrite'`, with a file another download is still
  writing, with a name that has an empty part or may be an absolute path — a slash or a drive at its start, and off
  Windows a `~`; `downloads.cancel` once the bytes of the
  download have come; `downloads.search` by anything but the id, an empty query aside, which gives every download, and `erase` by anything but the id; the erase of a download in progress. An
  answer of the network whose status is not a success: the profile records the error, and the download stays in
  progress for good, which `profile.settled()` does not wait for;
- `bookmarks`: a separator; a search by words, one that names neither a title nor a url, and one by `menu`,
  `toolbar`, `unfiled`, `mobile` or `tags`, the titles the browser keeps for the folders under the root; an id that
  is not of the form of an id; `getChildren` and `getSubTree` of an id no bookmark has; an update or a move of a
  folder under the root; the address of a page of an extension that is not named by a uuid; the titles of the folders
  under the root in a browser that is not English;
- `browserSettings`: a call for the private windows;
- a native host that ends without an answer or fails;
- `runtime.getBackgroundPage` while no background is open;
- `runtime.sendMessage` with arguments other than `(message)` and `(extensionId, message)`; an empty object in the
  second place is the options of the call, not a message; `runtime.connect` to another extension;
- a port several contexts took, when one of them disconnects: what the others hear;
- the `error` event of a message listener that threw a thing which cannot be copied;
- `management.getAll` less than 50 ms after an install of an extension, the moment of the install aside;
  `management.get` of an extension that is not installed; an extension the user disables or removes while a loaded
  tab is on an address of it that is not an `.html` page, or while several loaded tabs are on its pages and one of
  them is the active tab of its window;
- a `@@bidi_…` message, in `i18n.getMessage` and in the manifest; a locale of the browser of which the add-on has
  only another region (`pt-PT` with `pt_BR`): `launch` throws;
- `storage.*.get` with keys that are not `null`, a string, an array or an object;
- the answer of the user to `permissions.request` after the page that asked was closed;
- `storage.*.set` without a key or of `undefined`;
- the origins in `permissions.contains`, `request` and `remove`; the grant of an optional host permission or of an
  optional `activeTab`, by `launch`, by the user or by `permissions.request`.

And these the stub answers in a simpler way than the browser, without an error. A test does not rely on them:

- a tab: its title is the one the test gave it, in `launch` or with `title` of a tab born discarded. Any other tab
  tells its address as its title, and no `tabs.onUpdated` comes for a title or an icon: the stub knows no page.
  `isArticle` is never told; `audible`, `attention` and `sharingState` never change. The size of a tab and the place
  and the size of a window are made up; the title of a window is the one of its active tab after the preface;
- the delays are units of order: the steps of a load come one trip apart, the first a trip after the answer, and the
  two `windows.onFocusChanged` of a window that closes come together, where the browser tells the second some 10 ms
  after the first. In the browser a read made right at the answer can already tell `status: 'loading'`
  (`BEHAVIOR-CREATE-TABS.md` §23, §66), here it tells `complete`;
- the orders the facts do not have. In a `tabs.remove` of several tabs that closes a window, the `tabs.onRemoved` of
  the tabs that leave before the window starts to close against the answer: here before it, by the Firefox sources.
  The tabs of a new window against each other while they load: in the browser it differs from run to run.
  `tabs.onUpdated` with `discarded: true` against the answer of `tabs.discard`, and the `tabs.onRemoved` of a tab on
  a page of an extension the user switches off or removes against the `management` event: here before it both, by
  the Firefox sources;
- the native groups: the tab the window of `profile.user.moveGroupToNewWindow` is born with is on `about:blank`. A
  group the browser would keep as a saved one is just gone (`BEHAVIOR-TABGROUPS.md` §26);
- a listener of `windows.onFocusChanged` that was just added is told the window in focus once, at the first change of
  the active tab of that window, though the focus did not change (`BEHAVIOR-CREATE-TABS.md` §70): the stub tells a
  listener the changes of the focus alone. The logs of `BEHAVIOR-MOVE-TABS.md` §9, `BEHAVIOR-CREATE-TABS.md` §69 and
  `BEHAVIOR-TABGROUPS.md` §33, §36, §37 have that line, the stub does not repeat it;
- what was measured with normal windows in focus holds here for every window: a popup window opens, closes and takes
  the focus like a normal one, and a `tabs.remove` that closes a window which is not in focus answers first and tells
  nothing of the focus;
- a discarded tab that is activated tells its address all the while it loads again; a loaded tab sent to another
  address tells its old one, with `status: 'complete'`, at the answer of `tabs.update`. A discarded tab of `launch`
  is one that was never loaded, like a tab born discarded;
- a reload of the add-on closes the loaded tabs on its pages; `BEHAVIOR-CREATE-TABS.md` §48 measured that for an
  extension the user disables. The browser closes the tabs on a page that runs the code of the extension; here
  every `.html` page of another extension is such a page;
- `browserAction` and `sidebarAction`: an icon is not kept, there is nothing to read it with. An open sidebar stays on
  the page it opened on when the panel of its tab or of its window changes. The popup of the button stays open until
  the test closes it or the command of the button does;
- `notifications`: the delays are units of order, like every delay here: an alert with an icon is shown one trip
  after the answer of its `create`;
- `menus`: the match patterns of an item are kept as they are given, a wrong one is not refused. The radio groups are
  named when an item is clicked, at every level of that menu; the browser names them every time it shows a menu,
  clicked or not. The hidden item the top items hang under takes its id from a counter of the profile, where the
  browser has one for the items of every extension;
- `sessions`: the stub knows no history of a tab, its address is its only page. The answer of `sessions.restore`
  stands after the events of the restore and before the load by the Firefox sources: that place is not measured. The address of the active tab
  of a restored window does not dip back to `about:blank` while it loads (`BEHAVIOR-CREATE-TABS.md` §28). A restored
  tab tells `about:blank` at its birth as the active tab of a restored window does: for a single tab that is not
  measured. A closed tab of a window record tells the index 0, as the sources have it;
- `webRequest`: a request has only the keys named in "Requests": no `documentUrl`, `thirdParty`, `proxyInfo`, `ip`,
  `urlClassification`, sizes. The headers a request starts with are props, `Host` and `Accept-Language`: a browser
  sends more. `webRequest.onBeforeRedirect` tells no status. Where the request stands against `{status: 'loading'}`
  is measured for `tabs.create` alone and differs from run to run for a tab the user opens: here it is always
  first. What a canceled load tells of its tab, and `originUrl`, are by the Firefox sources, not measured;
- a restart of the browser: the windows close in the order they were opened, which one run measured; the window in
  focus stays the one in focus; the muted tabs stay muted, and everything else of the profile — the bookmarks, the
  containers, the settings, the permissions, the downloads, the other extensions — is as it was: none of that is
  measured;
- a profile has not the four containers a new profile of Firefox has for the user;
- `downloads`: `mime` of an item is always `null`; the bytes of a download are the size of its file, where those of
  a large one can stay below the total in the browser (`BEHAVIOR-DOWNLOADS.md` §2);
- `bookmarks.search` goes by the exact `title` and `url`, leaves the folders under the root out of a search by
  title, and gives the results in the order of the tree, which is not the browser's promise. `dateGroupModified` of a
  folder stays the moment the folder was made;
- `browserSettings`: no setting is held by another extension or locked by the browser. Whether `onChange` comes
  before the answer of `set` and `clear` or after it is not in the sources: here it comes after;
- of what `management` tells of an extension only `id`, `type`, `enabled`, `installType` and `hostPermissions` are
  measured: the rest is what the test wrote.

## What differs from the browser

- There is no DOM: `document`, `DOMParser`, `Image`, the Vue components.
- The engine is V8, not SpiderMonkey: the stack and the fields `fileName` and `lineNumber` of an error the add-on
  creates are not those of Firefox, a test does not compare them.
- `Storage.prototype` is one for the whole process, where every page of the browser has its own. Once a module of a
  context added a method to it, the method is there for every context of every test of the file: a module that
  forgot to import the first one still works here.
- `import.meta.url` of a module is its address on the disk, `file:///…`, with the query as it is written and a fragment
  of the stub's own, where the browser gives `moz-extension://<uuid>/…`.
- `window` holds what the modules of the add-on take from it (`location`, `crypto`, the timers, `reportError`, the
  events), not the built-ins of the language: `window.parseInt` is not there.
- The durations are not those of the browser: the clock keeps the order, see "The time".
- The time zone of the process is UTC: the stub sets `process.env.TZ` when it loads, so a date the add-on formats is
  the same on every machine. The dates of the test itself are in UTC as well.
- A module that declares at its top level a name the stub declares for it (`CONTEXT_NAMES`) does not load:
  `context.import` rejects and says which name.
- A profile starts without containers, where a new profile of Firefox has four for the user, named in the language of
  the browser. A test names the containers it needs in `launch`.
- The downloads folder is a made-up one, `C:\Users\user\Downloads` on Windows: only the path from it on means
  something.
- `URL.createObjectURL` is the one of Node: the address of a `Blob` is known to every context of every profile of
  the process and does not end with its page, where in the browser it ends with the page that made it.
- A `Response` or a `Blob` a module makes itself is the one of Node, and the clock does not stand while its body is
  read (`new Response(text).json()`, `blob.text()`): the clock holds only the work the stub gave the context ("The
  time"). In Node 26.13 a body that lies in memory is read by promises alone, before the next record of the clock;
  Node does not promise it.
