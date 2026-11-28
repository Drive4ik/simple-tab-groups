# Design

## Context

The motivation is in `proposal.md`, the section Why. What there is now and what is checked.

- [addon/test](/addon/test/README.md) holds one test, [listeners.test.js](/addon/test/listeners.test.js).
  Its stub `createBrowser` gives events and `storage.session`, puts `browser`, `self` and `location` into
  `globalThis` and loads one module anew through a fragment of the address. It belongs to `listeners.js` and
  does not change.
- `npm run test` is `node --test "addon/test/*.test.js"` ([package.json](/package.json)): every test file
  runs in its own process.
- What the modules of the add-on need at their load, by the code:
  - [constants.js](/addon/src/js/constants.js): `browser.runtime.getManifest`, `getURL`, `getBrowserInfo`,
    `getPlatformInfo`, `browser.i18n.getMessage`, `location.href`, `fetch('/icons/…')`, a top-level `await`;
  - [prefixed-storage.js](/addon/src/js/prefixed-storage.js): `Storage.prototype` and a `localStorage` whose
    keys are read through `Reflect.ownKeys`;
  - [logger.js](/addon/src/js/logger.js): `localStorage.create`, `self.addEventListener`, `window`, two
    `BroadcastChannel`, and outside the background the port
    [connectToBackground](/addon/src/js/messages.js#L49);
  - [logger-utils.js](/addon/src/js/logger-utils.js): `Event`, `PromiseRejectionEvent`, `Response`;
  - [listeners.js](/addon/src/js/listeners.js): `self.location`, `self.setTimeout`, `self.reportError`, the
    query in `import.meta.url`.
- `addon/src/js` has no `setInterval`, no `performance` and no top-level declarations with the names of the
  global objects of a page. A dynamic `import()` is in [browser.js:89](/addon/src/js/browser.js#L89) and
  [module-runner-map.js](/addon/src/js/module-runner-map.js). `crypto.subtle` is called only by
  [utils.js:150](/addon/src/js/utils.js#L150).
- A probe on Node 26.13.1, run from the console without files:
  - `module.registerHooks` loaded the real `storage.js`, `constants.js`, `logger.js` and `broadcast.js` into
    two contexts without edits;
  - the first context loaded in 90 ms, the second in 7 ms;
  - `Constants.PAGES.current` gave `Background` and `Options`;
  - an error of the logger of the page reached `Errors.get()` of the background through the common
    `localStorage`;
  - a clock that goes by itself: 35 thousand events in 15 minutes by the clock took 28 ms of real time, the
    order of timers and answers is kept;
  - `mock.timers` of `node:test` can do only `tick`, `runAll` and `setTime`, and `runAll` ran the second
    timer before the promise of the first.
- Node 26 has `Storage` (the class), `EventTarget`, `Event`, `MessageEvent`, `ErrorEvent`, `Response`,
  `Blob`, `URL.createObjectURL`, `structuredClone`, `using`. It has no `self`, `window`, `location`,
  `localStorage` (without a flag), `reportError`, `PromiseRejectionEvent`, `document`.

The facts of the browser the decision stands on:

- `BEHAVIOR-STORAGE.md` §1–§6: the form of a change, the order of the answer and of the events, the delivery
  into a page.
- `BEHAVIOR-ERRORS.md` §1, §2: the form of a refusal and an error of the schema thrown at the moment of the
  call.
- `BEHAVIOR-LISTENERS.md` §1–§8, §10–§12, §14–§16: several listeners of one event, the order in which
  modules run.
- `BEHAVIOR-CREATE-TABS.md` §56, §63: the sender of a message, a port and a late listener.
- `BEHAVIOR-LIFECYCLE.md` §1, §3, §9: `runtime.onInstalled`, what survives a restart, the order of closing
  on a reload of the add-on.
- The tab strip: `BEHAVIOR-TABGROUPS.md`, `BEHAVIOR-CREATE-TABS.md`, `BEHAVIOR-MOVE-TABS.md`,
  `BEHAVIOR-REMOVE-TABS.md`, `BEHAVIOR-OPENER.md` whole.

The change touches not a single queue, not a single key of `params`, not a single event of the add-on and
not a single `docs/DESIGN-*.md`. Two places are edited in `addon/src`, the behavior of the add-on in the
browser does not change from them:
- one comment in [listeners.js](/addon/src/js/listeners.js), about `runtime.getURL` (decision 28);
- two calls in [formatUrl](/addon/src/js/utils.js#L205): `window.encodeURIComponent` became
  `encodeURIComponent`. `window` of the stub holds only what the modules of the add-on take from it
  themselves, without the built-in functions of the language, and a call through `window.` would throw under
  it; so the developer decided by a finding.

## Goals / Non-Goals

**Goals:**

- The folder `browser-stub/` in the root of the repository: the file
  [browser-stub.js](/browser-stub/browser-stub.js) and next to it the module of the check against the
  schemas of Firefox, only built-in modules of Node (decision 1).
- The stub is universal: a browser for the tests of any add-on in Node; STG is the first add-on that uses it
  (decision 36).
- A new version of Firefox comes into the stub as new files of schemas, without an edit of the code
  (decision 31).
- The real modules of the add-on without edits, a set of instances of their own per context.
- No invented behavior of the browser: every model is signed with its source.
- A new method or event is added with one entry of a scheme.
- A test does not move the time and does not really wait.
- An error of the author of a test and an error in a scheme break the very first run.

**Non-Goals:**

- DOM and everything that stands on `document`.
- The format of the SpiderMonkey stack and the fields `fileName`, `lineNumber` of errors that the code of
  the add-on creates.
- Durations: the stub keeps the order, not milliseconds.
- A replacement of `test-addon`: it still measures the facts.
- Moving `listeners.test.js` to the common stub.

## Decisions

1. **The file of the stub, its parts in the order of reading.**
   - The header: how to use it, an example of a test, what differs from the browser on purpose.
   - The tables of rules and their check.
   - The loader of modules.
   - The global objects of a context.
   - The clock and the list of events.
   - The profile, add-ons, contexts.
   - The namespaces, a block for each: the state, the methods, the events, the gestures of the user.
   - `launch`.

   There is one export: `launch`. Everything else is taken from the profile. The alternative is a folder of
   modules by namespaces. Rejected by the developer: one file, so as not to get confused.

   Next to the file are the module of the check of arguments against the schemas of Firefox and the folders
   of the schemas themselves (decision 31). They are changed by a new version of the browser and not by work
   on the stub, so they live separately.

   The folder of the stub is `browser-stub/` in the root of the repository, next to the harness
   `test-addon/`: the harness measures the browser, `docs/BEHAVIOR-*.md` keep the facts, the stub repeats
   them. The stub is a browser for the tests of an add-on and not a part of STG (decision 36), so it lies
   outside `addon/`.

   In the folder: the file of the stub, its test (decision 18), the module of the schemas, the folders of
   the schemas and the script (decision 31), the README. The tests of the modules of STG lie in
   `addon/test/` and take the stub as `../../browser-stub/browser-stub.js`. `npm run test` goes by two
   patterns, `addon/test/*.test.js` and `browser-stub/*.test.js`; [eslint.config.js](/eslint.config.js)
   takes `browser-stub/**/*.js` into the common block and into the block of Node.

   The alternative is the folder `addon/test/browser-stub/`. Rejected by the developer: the stub is not a
   part of the add-on.

2. **Modules are loaded by `module.registerHooks`.**
   - `resolve`: an import with `/` is read from the root of the add-on to which the importing module
     belongs; a relative import — from the module itself. The mark of the context stands in the fragment of
     the address (`#c3`) and passes from the importing module to the imported one. The query is not touched:
     `listeners.js`, `broadcast.js`, `lang.js` read their keys from it.
   - `load`: one import `import {self, window, browser, …} from 'browser-stub:context#c3';` is added at the
     beginning of the text of the module, into the same first line. The line numbers do not change. The
     module `browser-stub:context` is given by the same hooks: it exports the names of the context and
     imports nothing itself, so it runs before any module of the graph.
   - An import and not a `const`: in a cycle of imports the body of one module calls a function of another
     whose body has not run yet. With `const` such a function falls at the reading of `browser`: "Cannot
     access before initialization". In the browser these names are global, and the call goes through. The
     probe is in `sandbox/browser-stub/check-load.mjs`.
   - The names of the declaration: `self`, `window`, `browser`, `location`, `localStorage`,
     `sessionStorage`, `BroadcastChannel`, `fetch`, `XMLHttpRequest`, `navigator`, `crypto`, `setTimeout`,
     `clearTimeout`, `setInterval`, `clearInterval`, `Date`, `PromiseRejectionEvent`.
   - A module that itself declares one of these names at its top level does not load. The engine itself
     refuses: `SyntaxError: Identifier '<name>' has already been declared`, without the address of the
     module. `context.import` wraps this error into its own: the name and the address of the entry. The stub
     does not parse the text of a module: Node has no built-in parsing of modules without a flag, and a
     search over the text finds a declaration in a comment too. There are no such modules now.
   - The timers and `Date` enter the declaration together with the clock (decision 5).
   - `document` is not declared: code that touches it gets a `ReferenceError` of Node.
   - `context.import(specifier)` is an `import()` of the address with the mark of the context.

   Why so. The global objects of a page belong to a module by the place where it is written and not by who
   called it: a function of the background called from the test must see `browser` of the background.

   The alternatives:
   - Properties of `globalThis`, as in `listeners.test.js`: one context per process, the connection of the
     background with a page cannot be checked.
   - Getters of `globalThis` on `AsyncLocalStorage`: the caller would decide the context, a test would have
     to wrap every call.
   - `node:vm` with `SourceTextModule`: the flag `--experimental-vm-modules` is needed, and the objects from
     another context have their own `Object.prototype`, and `assert.deepStrictEqual` falls on them.

3. **The global objects of a context.**
   - `self` and `window` are one `EventTarget` with `location`, `crypto`, timers and `reportError`.
     `reportError(error)` sends an event `error` with this object (`BEHAVIOR-LISTENERS.md` §2).
   - `location` is the `URL` of the page at `moz-extension://<uuid>/…`. The path of the background is
     `/_generated_background_page.html`: by it the background is recognised by `listeners.js` and
     [constants.js:12](/addon/src/js/constants.js#L12).
   - `localStorage` is one for the pages of the add-on in the profile; a page in a tab of a container and a
     content script have their own (decision 37). `sessionStorage` is a context's own. Both are an object
     with the prototype `Storage.prototype` of Node whose keys are visible to `Reflect.ownKeys` and are
     written through `Reflect.set`: that is how `prefixed-storage.js` works with it. The methods of Web
     Storage (`getItem`, `setItem`, `removeItem`, `clear`, `key`, `length`) are its own, by MDN:
     [background.js:1494](/addon/src/background.js#L1494) calls `localStorage.clear()`.
   - `Storage.prototype` is one per process, and a page of the browser has its own. A class `Storage` of its
     own cannot be given to a context: the modules of the add-on themselves declare this name
     (`import * as Storage from './storage.js'`), and it cannot stand in the declaration of a context. The
     consequence is written in the README: all the contexts have `localStorage.create` as soon as one of
     them has loaded `prefixed-storage.js`.
   - A listener of a window or of a channel that threw does not stop the others, its error goes into
     `reportError` of the context (the HTML standard). A handler of the event `error` that itself threw is
     not asked about its error again. What a listener returned is not read: `EventTarget` of Node would make
     a rejected promise of a listener an error of the process.
   - An error is "handled by nobody" when nobody prevented the event `error` of the window
     (`preventDefault`). [toError](/addon/src/js/logger-utils.js#L145) of the logger prevents the event: in
     a context with `logger.js` the error is handled.
   - `BroadcastChannel` is a class of its own. A message is got by the other channels with the same name in
     the pages of the same add-on, each its own copy; the channel that sent it does not get it. The channels
     of the pages of one container and the channels of a content script hear only each other (decision 37).
     The receivers are the channels open at the moment of `postMessage`; a channel closed before the
     delivery does not get it (the HTML standard).
   - `fetch`. An address of the add-on itself is read from the disk. The other addresses are answered by a
     handler of the test, `profile.network(url, handler)`. An address without a handler is rejected with
     `NotModeledError`: a test does not go to the network.
   - `XMLHttpRequest` is a context's own class over the same `profile.network`, by the XHR standard (MDN),
     [createXMLHttpRequest](/browser-stub/browser-stub.js#L836). It has only what the upload of
     [githubgist.js](/addon/src/js/sync/cloud/githubgist.js) calls: `open`, `setRequestHeader`, `send` of a
     string or without a body, the handlers `upload.onprogress`, `onprogress`, `onload`, `onerror`,
     `onabort`, `status`, `statusText`, `responseText`, `getAllResponseHeaders`. A handler gets what the
     standard promises at any pace of the network: the body is gone — one `progress` of the upload with the
     whole length; the answer is read — one `progress` and `load`; the handler of `profile.network` threw —
     `error`. The other members of the class throw `NotModeledError`.
   - `setTimeout`, `setInterval`, `Date` stand on the clock of the profile (decision 5). `Date` is a wrapper
     of the real class: `new Date()` and `Date.now()` read the clock, the objects stay real `Date` objects.
   - `crypto` is real, its asynchronous methods hold the clock (decision 5).
   - `navigator.platform` follows `platform` of the profile.

4. **The profile holds add-ons, an add-on holds contexts.**
   - An add-on: the id, the uuid, the manifest, the root folder, the granted permissions, whether it is
     enabled, its `localStorage`.
   - `profile.addon` is the add-on under test: its root is named by the query of the address of the stub
     (decision 36), the manifest is from the disk.
   - Another add-on (`profile.extension(id)`) in this change is without a root folder and without contexts:
     its actions are written by the test. `sendMessage(message)` sends a message to the add-on under test,
     `onMessage(handler)` answers what the add-on under test sends to it. About the add-on itself
     `management` says what the test wrote in `extensions`, plus what is measured: `enabled`,
     `hostPermissions` of an enabled one only (`BEHAVIOR-CREATE-TABS.md` §36), its own uuid.
   - A context is opened by `addon.background()`, `addon.open(path, options)` and
     `addon.contentScript(tabId)`. Where a page lives is decided by `open` from the manifest: the address
     `browser_action.default_popup` is a popup, `sidebar_action.default_panel` is a sidebar, the rest is a
     tab in the window in focus. The decision lies in `context.view`. The popup and the sidebar open in the
     normal window in focus, one per window.
   - There is one key of `options`, `tabId`: a tab that already stands on this page — a tab of the seed or a
     tab that the add-on itself created, once it has loaded. Without `tabId` the stub adds a tab itself, at
     the end of the normal window in focus, inactive and without events: it is a fixture of the scene, like
     a tab of the seed. A page and a tab are connected one way: the tab was closed, the window was closed or
     the tab went to another address — the context of the page is closed; `context.close()` does not touch
     the tab.
   - `addon.contentScript(tabId)` is the content script of the manifest in the web page of the tab, the main
     frame: `context.view` is `'content'`, `location` is that of the page, `localStorage` is its own, the
     names of `browser` by `BEHAVIOR-API.md` §4.
   - Every call has a `caller`: the add-on and the context, or the user. A model of a method gets it and the
     state of the profile. A call of the add-on under test, a call of another add-on and a gesture of the
     user go through one engine.

5. **The clock goes by itself, one list of events.**
   - The list holds the answers of calls, the events of the browser, one-shot timers, and also the calendar:
     intervals and alarms. An entry is a moment by the clock and the number of its placing.
   - The stub takes the earliest entry, moves the clock to its moment and runs it. Between two entries there
     is one real `setImmediate`, so that all the promises run. The stub takes `setImmediate` at its load.
   - A trip to the browser costs 1 ms of the clock. It is a unit of order and not a measured duration. The
     scheme key `latency` and `profile.latency(name, ms)` change it for a method.
   - Answers, events and one-shot timers the stub goes through itself, always. The calendar does not move
     the clock itself: it fires when the clock passes its moment.
   - `profile.settled()`: there is no call on its way, no undelivered event and no one-shot timer.
   - `profile.wait(duration)`: the clock reaches the given moment, the calendar fires on the way.
   - The limit of steps of one `settled` or `wait`: when it is exceeded, the promise is rejected with an
     error that lists the waiting entries and the stack of the place where each was set.
   - The holding of the clock: while real asynchronous work that the stub gave to a context goes on, the
     list does not move. These are the methods of `crypto.subtle`, the handlers of the test — of
     `profile.network`, `profile.host` and of another add-on — while they answer (`answerOfTest` holds the
     clock itself), and the reading of the body of a `Response` that `fetch` gave, in whatever way the page
     reads it: otherwise a timer of the add-on would fire before the add-on has read the answer.
     `XMLHttpRequest` holds the clock the same way: while the handler answers and while its answer is read.
     A `Response` and a `Blob` that a module created itself do not hold the clock — this is forced, decision 30.
   - A dynamic `import()` needs no holding. The probe `sandbox/browser-stub/probe-import.mjs`, ten runs: an
     `import()` of a module from synchronous hooks — of a fresh chain of three modules, of a module with a
     top-level `await`, of a module already loaded — ends in zero real tasks, in microtasks alone. Between
     two entries there is one `setImmediate`, and an entry of the clock will not overtake a load.
   - An entry of the calendar fires before an entry with the same or a later moment: the clock has reached
     its moment.
   - `profile.wait(duration)` is an entry mark at the needed moment and `settled()` after it: an event of an
     alarm that fired at the very moment of the mark is got by its listener before `wait` resolves.
   - A closed context loses its timers and the answers that were going to it: the code of a closed page does
     not run.
   - The end of the test clears the list whole.
   - The initial time of the profile is constant, `launch` takes `time`. The name of a backup file with a
     date in a test does not depend on the day of the run.
   - The time zone of the process is UTC: the stub sets `process.env.TZ` at its load. A date that the add-on
     formats does not depend on the machine.

   The alternatives:
   - `mock.timers` of `node:test`: it moves by hand only, `runAll` breaks the order, the replacement is for
     the whole process.
   - Real timers: a test with the waits of `tabs.js` and `windows.js` would take seconds.
   - The clock stands until the test moves it: rejected by the developer, a test must not remember about the
     time.

6. **The tables of rules are like `PREF_RULES` of `listeners.js`.**
   - `METHOD_RULES` — the keys of a method scheme: `run`, `latency`, `sharedAnswer`. Every key has a
     default, a check of the value, `required`, `needs`, `excludes`. The names in `needs` and `excludes` are
     checked by `applyRules` itself: a table with a typo breaks at the first parsing.
   - How a method is called is not a key of the scheme but a fact of the schema of Firefox: `toScheme` takes
     it through `traitsOf(name)` of the ported schemas (decision 31) and puts `sync` and `userGesture` into
     the scheme. So it is in Firefox: `FunctionEntry.getDescriptor` reads `async` and `requireUserInput`
     (`Schemas.sys.mjs`). `latency` and `sharedAnswer` of a method that answers at once throw at the parsing
     of the scheme: it has no trip. A model of the test `profile.handle` gets the same marks.
   - `EVENT_RULES` — the keys of an event scheme: `filter`, `checkFilter`, `sharedArgs`, `answer`,
     `errorCopy`, `userGesture`.
   - A key enters a table together with the code of the engine that carries it out: a key that the table
     takes and the engine does not read would be a silent error.
   - The scheme of a method does not describe the arguments of a call: they are checked by the schema of
     Firefox (decision 31).
   - `userGesture` of an event is the pair of `userGesture` of a method: the event is caused by the user,
     and its listeners run as handlers of user input, a method with `requireUserInput` works in them. So
     `commands.onCommand`, `menus.onClicked` and `browserAction.onClicked` are marked in Firefox
     (`inputHandling` of `EventManager`, `withHandlingUserInput` in `child/ext-menus.js`).
   - `userGesture` of a method: the method works only in a handler of an event caused by the user
     (`profile.user.click`). Outside it the call is refused with the text
     `<name> may only be called from a user input handler` — by the Firefox sources (`callAsyncFunction` in
     `ExtensionChild.sys.mjs`). The check is made by the page itself: the refusal comes at once, without a
     trip to the browser.
   - `sharedAnswer`: the answer is an object of the browser itself and reaches the page as it is, without a
     copy: the window of the background in `runtime.getBackgroundPage`.
   - There are no keys `permission` and `contexts`. Which names a kind of context has and what a permission
     adds is said by the schemas of Firefox by the rule of Firefox (decision 36): a name without a model
     appears and goes with the permission too.
   - `LAUNCH_RULES` — the keys of `launch`, the same rules and the same check.
   - `METHODS` and `EVENTS` are a `Map` of a name to a scheme. A new method is one entry:
     `defineMethod(name, scheme)`, an event — `defineEvent(name, scheme)`.
   - At the load of the file everything is checked, entry by entry:
     - a name of a key that is not in the rules;
     - a required key that is missing;
     - a value that did not pass the check;
     - keys that do not fit each other;
     - a name that has no entry in the schemas of Firefox, a function instead of an event and the other way
       round ([kindOf](/browser-stub/browser-stub-schemas.js#L2046), decision 31);
     - a second scheme of the same name.
   - A function that the schemas give to a context, without an entry in `METHODS`, exists and throws
     `NotModeledError`. An event without an entry in `EVENTS` exists, its `addListener` throws the same way:
     an event that will never come would be a silent error.
   - `sync` — the method is not `async` in the schema of Firefox and answers at once, without a trip to the
     browser (`runtime.getURL`, `getManifest`, `i18n.getMessage`).

7. **A model of a method is one function `run(call, …args)`.**
   - `call.profile` is the state, `call.caller` is who called, `call.latency` is how long the trip of this
     call takes: a model puts its entry of the clock relative to the answer.
   - `run` runs at the moment of the call, the answer comes as an entry of the clock through `latency`. So
     calls change the state in the order in which they were made, whatever their `latency`: the browser
     takes calls in turn. And what `run` threw is thrown at the moment of the call: so the browser throws an
     error of the schema (decision 9).
   - `run` returned a promise — the answer goes when the promise has settled: a request that waits for the
     user. Such a call does not stand in the list of the clock, `settled()` does not wait for it.
   - A call with a trip to the browser copies the arguments at the moment of the call, the answer on the way
     back: a model does not hold an object of the page, a page does not hold an object of the profile. A
     `sync` method copies its answer itself: a port of `runtime.connect` cannot be copied.
   - An event that a model sends through `call.before` or `call.after` must have a scheme: otherwise the
     call throws.
   - `call.before(event, …args)` — the event comes before the answer. `call.after(event, …args)` — after the
     answer. The order stands at every event next to its `§`: `tabs.move` sends its events before the answer
     (`BEHAVIOR-MOVE-TABS.md` §2), `storage.local.set` after it (`BEHAVIOR-STORAGE.md` §5),
     `downloads.download` sends `onCreated` before the answer and `onChanged` after it
     (`BEHAVIOR-DOWNLOADS.md` §1).
   - `call.refuse(message)` is a refusal of the browser (decision 9).
   - `call.notModeled(what)` is a branch without a fact.
   - Above a model stands the label of the source, as in the code of the add-on:
     `// <what it does> (docs/BEHAVIOR-….md §N)`, `(MDN)`, `(the Firefox sources: <file>)` or
     `(the published add-on relies on it)`. The Firefox sources are the same "contract of the API":
     `browser.alarms` is written by `ext-alarms.js` and `alarms.json`.
   - The order of the delivery of one event to different contexts is not measured (`BEHAVIOR-LIFECYCLE.md`
     §9: lines of one millisecond from different sources). The stub delivers in the order in which the
     contexts were opened, and the README forbids a test to rely on it.

8. **Three states of a method.**
   - "By the fact", "by the contract of the API", "not modeled" — `proposal.md`, What Changes.
   - `NotModeledError` names the method or the branch and how to give it a model: in the stub, by the
     Firefox sources or by a fact of `test-addon` where the sources are silent. A method without a model can
     be closed by a test with its own model, `profile.handle(name, run)`.
   - The error is thrown into the code of the add-on, and that can catch and swallow it
     (`.catch(log.catchSilent(…))`, `.catch(() => {})`). So every such error is recorded in
     `profile.notModeled`, and the end of the test fails the test with what is left in the list, as with
     `context.uncaught`. A test that expects the error takes it from the list. An error thrown to the test
     itself (`launch`, `profile.user`) is not recorded.
   - `profile.handle` gives a model for the time of the profile. The name must have an entry in the schemas
     of Firefox. A second model for the same name in one profile throws, and a model for a name that already
     has a model in the stub too: when a method gets a real model, the fixtures of tests are removed and do
     not silently override it.
   - A model of a method is given by a function `run` or a scheme, of an event — by a scheme (empty by
     default).
   - A model of `handle` is a fixture of the test and not a fact of the browser. The README requires it to
     be named in the test.

9. **Refusals have the form of the browser.**
   - An error of the schema of the arguments is thrown at the moment of the call (`BEHAVIOR-ERRORS.md` §2).
     The arguments are checked by the schema of Firefox, the text of the error is built by the ported code
     of the browser (decision 31); three texts of §2 are compared by the test of the stub word for word.
   - A refusal of the browser is an `Error` with the text, `fileName` `'undefined'`, `lineNumber` `0`, an
     empty `stack` (§1). [normalizeError](/addon/src/js/logger-utils.js#L119) looks at this form.
   - A message without a receiver is refused with the text of §2.
   - `profile.fail(name, error, {times})` rejects the next calls with the error of the test as it is. The
     method must have a model: by its scheme it is seen whether the method answers at once (then the error
     is thrown) or with a promise.
   - A model of a `sync` method cannot call `call.refuse`: such a method throws.

10. **Events.**
    - An event object is `addListener(listener, …args)`, `removeListener`, `hasListener`. The listeners
      belong to a context and go away with it.
    - The listeners of one context are called in the order of adding. One that threw does not stop the
      others, its error goes as an event `error` into the window of the context. A rejected promise of a
      listener of an ordinary event is nothing (`BEHAVIOR-LISTENERS.md` §1, §2).
    - Every listener gets its own copy of the arguments (§11). `sharedArgs` — one object for all: messages
      (§10) and ports.
    - `filter` — the extra arguments of `addListener`: `tabs.onUpdated` with `properties`
      (`BEHAVIOR-OPENER.md` §10), `webRequest` with a filter of addresses and types.
      `filter(listenerArgs, eventArgs, context)` decides whether the listener gets the event, and can give
      the arguments that the listener gets instead of the common ones: a listener of `tabs.onUpdated` with
      `properties` gets only the named properties of the change (the Firefox sources, `ext-tabs.js`). The
      form of the extra arguments of `addListener` is checked by the schema of Firefox (decision 31), and
      `checkFilter` answers "not modeled" to those that the schema accepted and the model does not know. For
      an event without `filter` the extra arguments of `addListener` are "not modeled".
    - An event is an entry of the clock. It is got by the listeners that exist at the moment of the
      delivery. An event of a call and of an alarm goes to the contexts of the add-on that called; other
      add-ons get contexts of their own in task 6.3.
    - An event goes to the contexts open at the moment of the sending (decision 33): after a reload of the
      add-on it does not reach the contexts of the next start, in the browser it went to the listeners of
      the old one.
    - The arguments of an event are copied at the moment of the sending: what the model changes later does
      not go out. `sharedArgs` gives one copy per context, common to its listeners (§10 is measured in one
      context, and every page has its own objects). A function of the browser (`sendResponse`) goes as it
      is.
    - A listener removed during the delivery of an event and a listener of a context closed during the
      delivery are not called. The first is not measured, the README forbids a test to rely on it.
    - `answer` — the browser takes the answer of the listeners. `runtime.onMessage` and `onMessageExternal`:
      the race by §3 and §10, the error of a listener that threw goes into the event `error` as a copy
      (`errorCopy`, §4). A blocking `webRequest`: §5, §6, §12; `onAuthRequired` (§7, §8, §14) is "not
      modeled" (decision 30).
    - Such an event is sent not by `emit` but by `sendMessage`: every listener gets its own `sendResponse`
      as the last argument, and `answer(outcomes, eventArgs)` makes one answer of what each did:
      `{result, threw, error, response}`. The same form of outcomes is in `combineAnswers` of
      `listeners.js`. A blocking request is sent by `ask` (decision 30): it has no `sendResponse`, every
      listener has its own copy of the arguments, an outcome carries `listenerArgs` — the arguments with
      which the listener was added, and `eventArgs` are the arguments of the request against which the edits
      of the headers are merged.
    - The listeners of a context are called by one function, `callListeners`: it is taken by an ordinary
      event, a message and the events of a port.

11. **Messages and ports.**
    - `runtime.sendMessage` reaches the listeners of the other contexts of the add-on, not its own (MDN). A
      message takes one trip, the answer one more. The answers of the listeners of all the contexts race by
      the rules of §3 and §10; between contexts it is not measured.
    - The sender is by `BEHAVIOR-CREATE-TABS.md` §56: `id`, `url`, `origin`, `envType`, `tab`, `frameId`,
      `windowId`. `contextId` and `documentId` are not modeled: their values are not recorded. §56 is
      measured for a page in a tab and for a content script. By the Firefox sources (`getSender` in
      `ExtensionParent.sys.mjs`) `tab` and `frameId` are only of a sender in a tab, `windowId` — of the one
      that is shown in a window of the browser: a popup and a sidebar have it, the background does not.
    - A message of a page does not reach a content script: the receivers of `runtime.sendMessage` and
      `runtime.connect` are the other pages of the add-on.
    - An error of a listener reaches the sender as an error with the same text; what is not an error — as
      the text `An unexpected error occurred` (the Firefox sources, `MessageEvent` in
      `ExtensionChild.sys.mjs`).
    - A message to an add-on that is not installed, is disabled or does not listen is refused as a message
      without a receiver.
    - A port that several contexts took: what the others hear when one of them broke it is not measured —
      the profile records `NotModeledError`.
    - A port of `runtime.connect` is by §63: a message sent before the other side put `port.onMessage` is
      lost. Every context that listens to `runtime.onConnect` has its own end of the port. The disconnect is
      heard by the listeners of `port.onDisconnect` that exist at the moment of its coming, and is not heard
      by the side that broke it. A port that nobody took gets a refusal on the page after two trips:
      `port.onDisconnect` with `port.error`.
    - The events of a port (`port.onMessage`, `port.onDisconnect`) are not names of `browser.*`: they have
      no scheme, the listeners get what came.
    - `tabs.sendMessage` reaches the page the tab stands on: the content script opened by
      `addon.contentScript(tabId)`, or a page of the add-on opened by `addon.open(path, {tabId})`
      (`BEHAVIOR-CREATE-TABS.md` §22). Without it the call is refused as a message without a receiver.
    - `runtime.sendMessage(id, …)` and `profile.extension(id).sendMessage(…)` go through `onMessageExternal`
      of the other side.
    - The native messaging host answers with a handler of the test, `profile.host(name, handler)`.

12. **The gestures of the user are `profile.user`.**
    - A gesture exists when its events follow from the event itself: `clickNotification`,
      `closeNotification`, `clickMenu(id, info, contexts, tabId)`, `pressCommand(name)`, `clickButton()`, an
      answer to a request of a permission, `grantPermission`, `revokePermission`, `answerSaveAs(isSaved)`.
    - `moveTab(tabId, index)` — the user drags a tab to another index of its strip: the press activates the
      tab that is not active, then `tabs.onMoved`, as of `tabs.move`. `detachTab(tabId)` — the user drags a
      tab out of a window onto an empty place: after the press the tab becomes a window of its own with the
      events of `windows.create({tabId})`, the gesture gives the id of the window (`BEHAVIOR-MOVE-TABS.md`
      §10, decision 28). The native group of a dragged tab goes by its new neighbours and not by the rule of
      `tabs.move` (decision 29).
    - The gestures over a native group (`BEHAVIOR-TABGROUPS.md` §13–§17, decision 29):
      `collapseGroup(groupId)`, `expandGroup(groupId)`, `recolorGroup(groupId, color)`,
      `renameGroup(groupId, title)`, `moveGroup(groupId, index)`, `moveGroupToNewWindow(groupId)`,
      `ungroupTabs(groupId)`, `deleteGroup(groupId)`.
    - `clickMenu(id, info, contexts, tabId)`: `contexts` is what the menu is opened on (`['tab']`,
      `['link']`, empty — the page), `info` is what the browser reports about this thing and about the
      click. By `info` alone it cannot be told where the menu is opened: a click on a tab and a click on a
      page carry the same keys. The gesture throws on an item that the browser will not show in such a menu
      (`enabledForContext` in `ext-menus.js`), and itself sets `editable` and `mediaType` by the contexts.
      The menu is opened in the window in focus. The event carries a tab: for the menu of a tab — the tab
      `tabId` (without it the active one), for the menu of a page in a tab, the "Tools" menu and the menu of
      the button — the active one; a bookmark and a page in a popup or a sidebar have no tab
      (`ext-menus.js`, `nsContextMenu.sys.mjs`). `info.pageUrl` must be the address of this tab.
    - `pressCommand(name)` presses a shortcut in the window in focus: `commands.onCommand(name, tab)` with
      the active tab of this window. The commands `_execute_browser_action` and `_execute_sidebar_action`,
      and menu items with them, do not send the event: the first works as a click on the button and closes
      the popup that it opened, the second toggles the sidebar (`ExtensionShortcuts.sys.mjs`,
      `ext-menus.js`). The gesture gives the context of the popup or of the panel that opened.
    - `clickButton()` — an ordinary left click on the button of the add-on in the window in focus, for its
      active tab: the button is disabled for the tab — nothing; the tab has a popup — it opens, the gesture
      gives its context; otherwise `browserAction.onClicked(tab, {button: 0, modifiers: []})`
      (`triggerClickOrPopup` in `ExtensionActions.sys.mjs`).
    - `closeTab(tabId)` — the user closes a tab: `tabs.onRemoved` at once, for `tabs.get` there is no tab
      any more, and in `tabs.query` it stands at its index for another 110 ms (`BEHAVIOR-REMOVE-TABS.md`
      §4).
    - `clickNotification(id)` — a click on the body of a notification, on the banner or on the entry in the
      notification center: `notifications.onClicked`, after it `notifications.onClosed`, the notification
      leaves the list (`BEHAVIOR-NOTIFICATIONS.md` §8). `closeNotification(id)` — the user removed the entry
      from the notification center: `notifications.onClosed`, the notification leaves the list (§10); a
      notification that is no longer in the list ends the same way (§11). There is no gesture for the cross
      of the banner and for a banner that went away by itself: they report nothing to the browser (§9). The
      facts are measured on Windows: with another `platform` a click gives `notifications.onClicked` only
      (the Firefox sources), the rest is "not modeled" (decision 26). The removal of the entry from the
      notification center is measured on Linux too (`BEHAVIOR-NOTIFICATIONS.md` §12): there
      `closeNotification` is the same as on Windows.
    - Or when they are measured: gestures over the tabs and groups of the same window give the same events
      as the API (`BEHAVIOR-TABGROUPS.md` §13–§15), a close of a tab by the user differs from `tabs.remove`
      (`BEHAVIOR-REMOVE-TABS.md` §3, §4), an enable and a removal of another add-on
      (`BEHAVIOR-CREATE-TABS.md` §44, §48, §49, §57).
    - `restoreClosedWindow()` — the user opens the last closed window (Ctrl+Shift+N): the window comes back
      with the same events as of `sessions.restore` (`BEHAVIOR-TABGROUPS.md` §18, R9.04; decision 30), the
      gesture gives the id of the window. There is no gesture for a closed tab (Ctrl+Shift+T): it is not
      measured, only a call of the API is (R18.02).
    - A gesture without a fact is not in `profile.user`: it is added together with the fact.
    - `profile.user.click(context, handler)`: `handler` runs as a handler of an event caused by the user.
      The mark of the gesture stands while `handler` runs synchronously; how long it lives after an `await`
      in the browser is not measured.
    - `profile.user.answerPermissionRequest(isAllowed)` answers the oldest `permissions.request` that waits.
      Until the answer the call of the add-on is not finished, and `profile.settled()` does not wait for it.
    - `disableExtension`, `enableExtension`, `removeExtension`, `installExtension` are the user over another
      add-on. `management.getAll()` says the new state right at the event (§44). Right at the install the
      call is refused, after 50 ms it answers (§49, §57); what it does in between is not measured — "not
      modeled". A disable and an enable keep the uuid (§48), a removal and an install give a new one (§49).
      The loaded tabs on the pages of an add-on that is disabled or removed are closed by the browser before
      the event of `management` (decision 28).

13. **`launch(t, options)`.**
    - `t` is the context of a test of `node:test`. `launch` sets `t.after`: close the contexts, remove the
      timers, fail the test with an unhandled error of a context.
    - The keys of `options`: `time`, `locale`, `platform`, `browser`, `storage` (`local`, `sync`,
      `session`), `localStorage`, `windows` (windows with tabs), `containers`, `bookmarks`, `permissions`
      (the granted optional ones), `browserSettings`, `extensions` (other add-ons), `installed` (what the
      start began with, for `runtime.onInstalled`), `temporary`.
    - An unknown key throws. A key enters `LAUNCH_RULES` together with the state that it seeds. After group
      8 these are `time`, `platform`, `browser`, `locale`, `permissions`, `localStorage`, `storage`,
      `installed`, `temporary`, `extensions`, `containers`, `bookmarks`, `browserSettings`, `windows`.
    - `windows` are windows with tabs. The keys of a window (`WINDOW_SEED_RULES`): `tabs`, `type`,
      `focused`, `session`, `groups`. The keys of a tab (`TAB_SEED_RULES`): `name`, `url`, `title`,
      `favIconUrl`, `active`, `pinned`, `hidden`, `discarded`, `muted`, `audible`, `cookieStoreId`,
      `lastAccessed`, `session`, `group`. A scene that does not happen in the browser throws: a pinned tab
      after an ordinary one, two active tabs in a window, a window without a visible loaded tab, two windows
      in focus, a container that the profile does not have, tabs of one native group not in a row or in
      different windows, a pinned tab in a group.
    - `group` of a tab is the name of its native group; `groups` of a window — what the group with this name
      is: `{title, color, collapsed}`, without an entry the group is such as `tabs.group` makes it.
      `profile.tabGroup(name)` gives the id of the group.
    - `containers` is empty by default, and a new profile of Firefox has four containers for the user with
      names in the language of the browser. The stub does not know the names in other languages, so the
      containers are named by the test. The id of the first container is `firefox-container-6`: five ids are
      taken by a new profile itself.
    - `installed` is `{reason: 'install'}` or `{reason: 'update', previousVersion}`, without it a start of
      an installed add-on is a start of the browser: there is no `runtime.onInstalled`, the background gets
      `runtime.onStartup` (`BEHAVIOR-CREATE-TABS.md` §55; decision 30). `previousVersion` newer than the
      version of the add-on is an error of the test: a downgrade gives no event (`BEHAVIOR-LIFECYCLE.md`
      §1).
    - `temporary: true` is a temporary add-on. It does not survive a restart of the browser, so without
      `installed` its start is its reload:
      `{reason: 'update', previousVersion: <its version>, temporary: true}` (§1). With `installed` the event
      carries what the test said and `temporary: true`: the first load is `{reason: 'install'}`. This is by
      the Firefox sources (`onInstalled` in `ext-runtime.js`: the reason of the start `ADDON_INSTALL` or
      `ADDON_UPGRADE` and the mark of a temporary install), §1 has no such row.
    - `launch` answers at once, without a promise.
    - Without `windows` the profile starts with one normal window in focus with one tab: the background of
      STG does not begin its work without a normal window ([DESIGN-GROUPS.md](/docs/DESIGN-GROUPS.md) §5).
    - The tabs and windows of the seed are a fixture of the test: the test names the tabs, the profile gives
      them ids, `profile.tab(name)` gives the id.

14. **The tools of the test.**
    - `profile.calls(name)` is the log of the calls.
    - `profile.fail`, `profile.handle`, `profile.latency`, `profile.network`, `profile.host`.
    - `profile.snapshot()` is a copy of the state for a comparison: windows with tabs, native groups and the
      values of `sessions`, `browser.storage` and `localStorage`, containers, bookmarks, downloads and their
      files, the values of the button and of the sidebar. A tab in a snapshot carries the `lastAccessed`
      that the profile keeps and not the moment of the reading, as the active tab has in an answer of the
      API (`BEHAVIOR-CREATE-TABS.md` §58): two snapshots are equal when nothing was done between them,
      however much time passed.
    - `profile.tab(name)` is the id of a tab that the seed named; `profile.tabGroup(name)` is the id of a
      native group.
    - `profile.time` is the present moment of the clock.
    - `context.uncaught` are the errors that nobody in the context handled.

15. **The end of a context and of a test.**
    - `context.close()`: an event `unload` to the window, the listeners of events are removed, the timers
      and channels are closed, the ports are broken, the other side gets `onDisconnect`. The page does not
      get an `onDisconnect` of its own (`BEHAVIOR-LIFECYCLE.md` §9).
    - An action on a closed context throws.
    - An unhandled rejection of a promise stays with the process: Node reports it without a context, and
      `node:test` fails the test. A handler of `unhandledrejection` of a module is checked by the test
      itself, with an event `PromiseRejectionEvent` in `context.self`.

16. **A restart and a reload.**
    - `profile.restart()`: all the contexts are closed, `storage.local`, `storage.sync` and `localStorage`
      stay (`BEHAVIOR-LIFECYCLE.md` §3), the links to an opener tab are lost (`BEHAVIOR-OPENER.md` §8),
      native groups get new ids (`BEHAVIOR-TABGROUPS.md` §6).
    - `profile.addon.reload()` and a call of `runtime.reload()` from the code: the pages close before the
      background (§9), the tabs on the pages of the add-on are closed.
    - `storage.session` is cleared on a restart of the browser and on a disable of the add-on (MDN) and on a
      reload of the add-on through `runtime.reload()` (`BEHAVIOR-LIFECYCLE.md` §10).
    - The new background is opened by the test itself. `runtime.onInstalled` comes to it by `installed` and
      `temporary` of `launch` and by the table of §1, `runtime.onStartup` — when the background starts
      together with the browser (decision 30).
    - Both events go out at once, as soon as the background is open, and come as an entry of the clock after
      1 ms. They are got by the listeners that the first pass of the modules of the background set (§2): the
      test calls `background.import` in the same step as `background()`. A listener set after an `await`
      misses the event, as in the browser.
    - A branch that is not in §1 and §3 throws `NotModeledError`.
    - `runtime.reload()` of an installed add-on: by the Firefox sources (`reload` in `XPIDatabase.sys.mjs`)
      the add-on is disabled and enabled, and the row "disable → enable" in §1 is measured: the next
      background does not get the event. A temporary add-on is installed anew on a reload: its background
      gets `update` (§1).
    - A reload removes the alarms of the add-on (the Firefox sources, `onShutdown` in `ext-alarms.js`).
    - What is done and what of it is by the sources is decision 30: `profile.addon.disable()` and
      `enable()`, the events of the close of windows when the browser quits (§8), the new ids of tabs and
      windows, the tabs that the add-on hid.

17. **`i18n` reads the real `_locales`.**
    - The model is written by the Firefox sources: `LocaleData` in `ExtensionCommon.sys.mjs`, `initLocale`
      in `Extension.sys.mjs`, `ext-i18n.js`.
    - A message is looked up by its key: the variations of the language of the browser that have a folder
      (`de-CH`, then `de`), then `default_locale`. The name of a message and the name of a placeholder are
      compared without regard to case.
    - A placeholder `$name$` is replaced with its `content` when the file is read, `$1` with a substitution
      at the call, `$$` with the sign `$`. The name is in no locale — an empty string.
    - `locale` of `launch` is the language of the browser as `i18n.getUILanguage()` gives it; the default is
      `en-US`.
    - Firefox chooses the locale of an add-on by a negotiation of languages (`negotiateLanguages`). The stub
      does not repeat it: a language of the browser for which the add-on has another region only (`pt-PT`
      with `pt_BR`) throws `NotModeledError` in `launch`.
    - The strings `__MSG_name__` of the manifest that the schema marks `localize` are replaced with messages
      (`LocaleData.localize`, decision 33).
    - `@@extension_id` is the uuid of the add-on, `@@ui_locale` is the language of the browser; `@@bidi_…`
      is "not modeled".

18. **The test of the stub is [browser-stub.test.js](/browser-stub/browser-stub.test.js).**
    - A `describe` per requirement of the spec `test-browser`, a test per scenario, the name of the test is
      the name of the scenario.
    - Beyond the scenarios are the tests of namespaces: each repeats a table or a log of events of its `§`
      and names it in its name.
    - A fact was measured anew — `BEHAVIOR-*.md`, the test of `test-addon`, the model and this test change,
      in one pass.

19. **The round `round-42` and the harness.**
    - The walk over `browser.*` is one file without `import` and `export` that puts a function into
      `globalThis`. It is taken by the background, a page and a content script: a content script cannot be a
      module.
    - The round is not in `ROUNDS` and is run by its name. R42.01, R42.02 and R42.04 require a background
      that has had no optional permission: what a grant leaves in `browser.*` after a removal is measured by
      R42.04 itself. The count is kept by [permissions.js](/test-addon/permissions.js), an import of
      `harness.js`: the permissions at the start of the background and every `permissions.onAdded`.
    - The page of the harness answers a request of the names only when the test opened it in a tab with the
      name `?tab=`. The sidebar and the options page set no listener: an open sidebar must not become a
      receiver of `runtime.sendMessage` for other rounds (R40.01).
    - R42.01: the tree in the background without optional permissions, two walks in a row. A line per
      object: functions, events, values and names that read as `undefined`. The walk reads every name, and
      such a name disappears from the object after the reading, so R42.01 must be the first walk of its
      background.
    - R42.02: the first walk of a page of the add-on in a tab and of a content script at
      `CONTENT_SCRIPT_URL` against the names written for the background.
    - The written names are [surface-names.js](/test-addon/surface-names.js): the expectations of
      `round-42`. The file is built by a script from the report of the round, it is not written by hand. The
      stub takes the names not from here but from the schemas of Firefox (decision 36).
    - R42.03, MANUAL: `runtime.getManifest()` whole with a mask of the uuid, and `location.href` of the
      sidebar and of the options page next to the fields of the manifest. The sidebar is opened by the
      developer. The button of the harness has no popup: the developer will use it for running the tests.
      The address of a popup is not measured, the comparison `PAGES.isPopup` in
      [constants.js:78](/addon/src/js/constants.js#L78) stands on the published version.
    - R42.04, MANUAL: the tree before a grant of `bookmarks` and `nativeMessaging`, after the grant and
      after `permissions.remove` — in a working background and on a page opened before the grant.
    - The manifest of the harness gets `notifications`, `alarms`, `unlimitedStorage`, the optional
      `nativeMessaging`, the keys `browser_action`, `sidebar_action`, `options_ui`, `commands`.
    - `browserSettings` of the harness stays required: `t.setting` of the other rounds stands on it. That
      `browser.browserSettings` appears after a grant of the permission is accepted by the published
      version: [browser-settings.js](/addon/src/js/browser-settings.js) has worked that way for years.
    - R25.09 and R25.10: the log of R25.01 for `storage.session` and `storage.sync`, with `areaName` and an
      `onChanged` of the area.
    - R41.04: a key of `storage.session` written before `browser.runtime.reload()`, and what the new
      background reads with its first line. It goes on the ready mechanism of R41.02.
    - The facts of `round-42` go into the new [BEHAVIOR-API.md](/docs/BEHAVIOR-API.md), the facts of
      `round-25` — at the end of [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md), the fact of R41.04 — as a
      new § at the end of [BEHAVIOR-LIFECYCLE.md](/docs/BEHAVIOR-LIFECYCLE.md).

20. **The coverage by namespaces.**

    | Namespace | The source of the model |
    | - | - |
    | `runtime`, `extension` | `BEHAVIOR-LISTENERS.md` §3, §4, §10; `BEHAVIOR-CREATE-TABS.md` §55, §56, §63; `BEHAVIOR-ERRORS.md` §2; `BEHAVIOR-LIFECYCLE.md` §1; `BEHAVIOR-API.md` |
    | `i18n`, `permissions`, `alarms` | the Firefox sources; `BEHAVIOR-API.md` |
    | `commands`, `browserAction`, `sidebarAction` | the Firefox sources: `ext-commands.js`, `ExtensionActions.sys.mjs`, `ext-sidebarAction.js` |
    | `storage` | `BEHAVIOR-STORAGE.md` §1–§6 and new facts |
    | `management` | `BEHAVIOR-CREATE-TABS.md` §36, §43, §44, §48, §49, §55, §57 |
    | `notifications` | `BEHAVIOR-NOTIFICATIONS.md` §1–§12 (Windows, the removal of the entry from the notification center — Linux too); the list on another OS — the Firefox sources: `ext-notifications.js` |
    | `menus` | `BEHAVIOR-MENUS.md` §1–§5; the Firefox sources: `ext-menus.js`, `ExtensionMenus.sys.mjs` |
    | `contextualIdentities`, `cookies` | the Firefox sources: `ext-contextualIdentities.js`, `ContextualIdentityService.sys.mjs`; `BEHAVIOR-CREATE-TABS.md` §60, §61 |
    | `downloads` | `BEHAVIOR-DOWNLOADS.md` §1–§7; the Firefox sources: `ext-downloads.js`, the file names — `nsExternalHelperAppService.cpp` |
    | `bookmarks` | the Firefox sources: `ext-bookmarks.js`, `Bookmarks.sys.mjs`; `BEHAVIOR-CREATE-TABS.md` §42 |
    | `browserSettings` | the Firefox sources: `ext-browserSettings.js`, `ExtensionPreferencesManager.sys.mjs`; `newTabPosition` — `BEHAVIOR-CREATE-TABS.md` §1–§5, §9, §14, §15 |
    | `windows`, `tabs`, hiding | `BEHAVIOR-CREATE-TABS.md`, `BEHAVIOR-MOVE-TABS.md`, `BEHAVIOR-REMOVE-TABS.md`, `BEHAVIOR-OPENER.md` |
    | `tabGroups`, `tabs.group`, `tabs.ungroup` | `BEHAVIOR-TABGROUPS.md`; the Firefox sources: `ext-tabGroups.js`, `ext-tabs.js`, `tabgroup.mjs` |
    | `sessions` | `BEHAVIOR-CREATE-TABS.md` §24, §27–§29, §33; `BEHAVIOR-MOVE-TABS.md` §7; `BEHAVIOR-OPENER.md` §15, §16; `BEHAVIOR-TABGROUPS.md` §18; the Firefox sources: `ext-sessions.js`, `SessionStore.sys.mjs` |
    | `webRequest` | `BEHAVIOR-LISTENERS.md` §5, §6, §12; `BEHAVIOR-CREATE-TABS.md` §21, §23–§25; the Firefox sources: `WebRequest.sys.mjs`, `ChannelWrapper.cpp`, `ext-tabs-base.js` |

    What of every namespace stays "not modeled" is written by the table of the README at the end of a group
    of tasks.

    The sequence of `tabs.onUpdated` on a load of a page is recorded, no new round is needed (decision 27):
    `{status: loading}`, `{status: loading, url}`, `{status: complete}` — `BEHAVIOR-CREATE-TABS.md` §23
    (`tabs.create`, R21.01), §26 and §27 (`windows.create`), §30 (reader mode), §47 (`tabs.update`), §53
    (`tabs.update` of a discarded tab).

21. **`listeners.test.js` does not change.** The section of [README.md](/addon/test/README.md) about it
    stays, one point changes: a test of a module of STG takes `browser-stub.js`.

22. **What is measured in groups 1–2 and what of it the stub takes.**
    - The names. The stub takes them from the schemas of Firefox by the rule of Firefox (decision 36): the
      background and a page of the add-on get the same names (`BEHAVIOR-API.md` §1, §3), a content script —
      the entries with `content` (§4), a permission adds the entries that it opens (§6). For the manifest of
      the harness the rule gives exactly what `round-42` wrote into
      [surface-names.js](/test-addon/surface-names.js): the background, a content script and what
      `bookmarks` and `nativeMessaging` add; checked by the probe `sandbox/browser-stub/check-names.mjs`.
    - A name that a context cannot use reads as `undefined` (§2). In the stub there is simply no such name,
      the reading gives `undefined`. The list of the names of an object for such names is not repeated by
      the stub: in the browser it changes after the first reading and from run to run.
    - Constants and enums (`tabs.TabStatus`, `runtime.PlatformOs`, `windows.WINDOW_ID_NONE`) are values of
      the schemas, `runtime.id` is the id of the add-on itself.
    - The manifest (§5). `runtime.getManifest()` of the stub is the manifest that the browser keeps: the
      file normalized by the schema, with the edits of `parseManifest` (decision 33). Every key of the
      schema is in place, `null` or the value of the schema where the file has no key; `background.scripts`,
      `content_scripts[].js`, `options_ui.page`, `browser_action.default_popup` and
      `sidebar_action.default_panel` are whole addresses `moz-extension://<uuid>/…`, the fragment is kept;
      `web_accessible_resources` stays as in the file. The field `default_popup` as a whole address is
      measured in two runs while the harness had a popup; there is no test for it now.
    - A page knows where it lives: `tabs.getCurrent()` gives a tab to a page in a tab and nothing to a
      sidebar (§5). For a popup the same by the published version.
    - Permissions (§6, §7). A grant at once adds the names to all the open contexts of the add-on and sends
      `permissions.onAdded`. A removal at once takes them away, sends `permissions.onRemoved` before the
      answer of `permissions.remove`, the answer is `true`. A function taken before the removal refuses
      after it with the text `An exception was thrown`. The fact does not tell "threw" from "rejected"; by
      the Firefox sources (`revoke` in `ExtensionChild.sys.mjs`) it throws at the moment of the call, and
      the listeners of the events of the removed namespace are removed.
    - The rest about permissions is by the Firefox sources (`ext-permissions.js`,
      `ExtensionPermissions.sys.mjs`): what is already granted is not asked again, a removal of what is not
      granted changes nothing and sends no event, a name given twice counts once, the check of the gesture
      stands on the side of the page and goes before the trip to the browser. The answer of the user to a
      request of a page that has already been closed is "not modeled".
    - Storages (`BEHAVIOR-STORAGE.md` §7, §8). `storage.session` is the model of `storage.local`.
      `storage.sync`: the first write of a key without the property `oldValue`; a removal of an absent key
      sends an event with an empty object of changes to both listeners.
    - A content script has no `storage.session` (`BEHAVIOR-API.md` §4).
    - A reload of the add-on clears `storage.session` (`BEHAVIOR-LIFECYCLE.md` §10): a new background with
      `listeners.js?extension.onStart` gets `onStart`.
    - The sender of a message carries `windowId` (`BEHAVIOR-CREATE-TABS.md` §56, Firefox 161).
    - The conclusions for the author of a test from these facts go into
      [browser-stub/README.md](/browser-stub/README.md) with links to the `§`, in task 3.5: the README
      describes the stub, and there is none yet.

23. **Notes for the implementer.**
    - The probe of the loader lies in `sandbox/browser-stub/spike-load.mjs`: the hooks, the line of the
      declaration, `localStorage` over `Storage.prototype`, two contexts, the real `storage.js` and
      `logger.js`. Tasks 3.2 and 3.3 begin with it.
    - `localStorage` of the stub is `new Proxy(Object.create(Storage.prototype), …)` with the traps `get`,
      `set`, `has`, `deleteProperty`, `ownKeys`, `getOwnPropertyDescriptor`. `prefixed-storage.js` writes
      through `Reflect.set(target, key, value, receiver)` with the proxy in `receiver`: the write comes to
      the trap `set`, the trap `defineProperty` is not needed. This is held by the test
      `prefixed-storage.js over localStorage` in [browser-stub.test.js](/browser-stub/browser-stub.test.js).
    - `sandbox/browser-stub/check-load.mjs` are the checks of tasks 3.1 and 3.2 that do not lie as tests in
      the repository: an error in a scheme fails the load of the file, a module with a taken name does not
      load, another manifest is not launched.
    - Node has no `PromiseRejectionEvent`, it has `ErrorEvent` and `MessageEvent`.
    - Commands with a long text do not go through into the console of the assistant: an insertion of a
      script through a here-doc breaks off at about 8 thousand characters, and `\\` turns into `\`. The
      scripts of probes are written as files in `sandbox/browser-stub/`.
    - Logs are inserted into `docs/BEHAVIOR-*.md` by `sandbox/browser-stub/splice-log.mjs` from a report of
      the harness; `surface-names.js` is built by `make-surface-names.mjs`. The reports are saved by the
      developer into the root as `behavior-test*.txt` and deleted after the change: these files must not be
      referred to anywhere, neither in the docs, nor in the code, nor in the artifacts.
    - The round `round-42` is run only right after a Reload of the harness and first. A repeated run without
      a Reload stops by itself.
    - The check of a written test is made by one reading agent; its findings are rechecked by the code.

24. **What group 7 left to the tab strip.**
    - Group 7 is written by the Firefox sources of the branch `main` (162.0a1; `beta` has 161, the version
      of the measurements). The copies of the files lie in `sandbox/browser-stub/firefox/`.
    - By these sources a part of the namespaces of group 7 stands on the tab strip, and the profile has none
      until group 8. This part is done in task 8.7 (decision 27):
      - the value of `browserAction` and `sidebarAction` by tab: a tab without a value of its own shows the
        value of the window, and the values of a tab of the button are dropped by its navigation to another
        page;
      - a click on the button: the active tab of the window in focus, a popup or
        `browserAction.onClicked(tab, …)`;
      - the argument `tab` of `commands.onCommand` and `menus.onClicked`;
      - `cookies.getAllCookieStores`: the list of stores is collected from the tabs;
      - `sidebarAction.open`, `close`, `toggle`, `isOpen` and `browserAction.openPopup`: the window in
        focus.
    - The values by window work already in group 7.
    - An event that the browser sends inside a call (`contextualIdentities.*`, `bookmarks.*`,
      `downloads.onCreated`, `downloads.onErased`) comes before the answer, as measured for
      `permissions.onRemoved`, `downloads.onCreated` and the events of `tabs.move`. For
      `browserSettings.*.onChange` the order does not follow from the sources: the stub sends it after the
      answer, the README forbids a test to rely on it.
    - The colors of containers in Firefox 160 and newer are different: `toolbar` and `turquoise` are old
      names, the API accepts them and gives `gray` and `cyan`.

25. **What the review of group 7 gave.**
    - Notifications. `ext-notifications.js` is silent about the end of a notification after a click, but the
      copy of `ToastNotificationHandler.cpp` (the handler of Windows) says: after the signal of a click it
      also sends the end of the notification, and the end comes when the add-on itself clears the
      notification. Two links of this chain are not among the copies: how the signal of the system becomes a
      topic of the observer, and which setting turns this handler on. So the round `round-43` measures (task
      7.6): `create` and `notifications.onShown`, `clear` of a shown notification, two notifications under
      one id — cleared and created anew, replaced, cleared before the showing — a click, the close button, a
      notification without actions. The notifications of the round carry an icon, as of the add-on:
      `showAlert` in `ext-notifications.js` waits for the icon, and the end of a notification removes the
      entry from the list by the id and not by the object, so a late end of an old notification can remove a
      new one with the same id. The model of `notifications` and the gestures are brought to its facts in
      task 7.7 (decision 26).
    - The engine, task 8.8: the refusal of a method with `userGesture` outside a handler of input comes at
      once, without a trip (decision 22: the check stands on the side of the page); a call without a
      required argument has one form in all the models — an error of the schema of Firefox (decision 31),
      and is checked before the gesture; `profile.snapshot()` — decision 14; an event sent before a reload
      of the add-on does not reach the contexts of the next start (decision 10).
    - `XMLHttpRequest`, task 11.5: the upload in `githubgist.js` goes through it, a context does not have
      it.
    - The other findings of the review are closed by task 7.8 (decision 26); what stayed a question stands
      in Findings of `proposal.md`.

26. **Notifications by the facts and the edits by the findings of the review.**
    - `round-43` gave `BEHAVIOR-NOTIFICATIONS.md` §1–§11, the facts of Windows with the system
      notifications; a second run confirmed every line of the logs. The model of `notifications` stands on
      them:
      - an entry of the list has the mark "the notification is shown". Without an icon it is shown before
        the answer of `create`, with an icon — after it: `notifications.onShown` comes as an entry of the
        clock a trip after the answer (§2). A call made right at the answer of `create` finds the
        notification not shown, as in the browser;
      - `clear` of a shown one sends `notifications.onClosed` before the answer (§3), of one not shown —
        after it, and the notification does not appear (§4);
      - `create` over a shown one sends `notifications.onClosed` before the answer (§6). Over one not shown:
        the end of the first notification comes after the answer and removes the second from the list,
        although it appears on the screen (§7). Such a notification the profile keeps apart from the list:
        `clear` does not find it, `closeNotification` reports its end (§11), a click on it and a new
        `create` with its id are "not modeled";
      - the order of the entries repeats the log: the answer, a call right at the answer, the end of the
        first notification, the showing of the second. For this the model knows the length of its trip,
        `call.latency`;
      - on another OS the list is kept the same way (the Firefox sources), and an event of a notification
        with a listener records `NotModeledError`. The removal of the entry from the notification center on
        Linux is measured (§12) and goes as on Windows; on another OS the gesture `closeNotification` throws
        `NotModeledError`.
    - The file names of a download: a port of `SanitizeFileName` of `nsExternalHelperAppService.cpp` with
      the flags that `downloads.download` gives. The set of the invalid characters is one on every OS, the
      device names are on Windows only. The forms of `BEHAVIOR-DOWNLOADS.md` §3 give the measured outcome,
      and the former "a name outside the measured characters is not modeled" is gone.
    - `fetch`: the body of an answer is a stream of the stub that holds the clock at every read, whatever
      the page reads it with; the list of six methods is gone. Neither the answer nor a part of the body
      comes to a closed page.
    - A click on a menu item: what the browser reports about the thing under the pointer is taken from
      `ext-menus.js` (`addMenuEventInfo`, `getMenuContexts`) and `nsContextMenu.sys.mjs`: the menu of a tab,
      of a bookmark, the "Tools" menu and the menu of the button of the add-on are opened on their own thing
      only; the menu of a page has `viewType`, `'tab'` for a page in a tab; the keys go in the order of the
      browser. The gesture throws when `info` does not fit the contexts.
    - The rest is by the list of task 7.8: the icon `robot`, the limit of an answer of the host, the length
      of a bookmark title, the path of the icon of the button, the values of the schema of `menus`, the
      branches of `downloads` without a fact.

27. **The tab strip: windows, tabs, session values.**
    - The Firefox sources of the branch `beta` (161) by which what `BEHAVIOR-*.md` does not have is written:
      `ext-tabs.js`, `ext-windows.js`, `ext-browser.js`, `ext-tabs-base.js`, `ext-sessions.js`,
      `nsContextMenu.sys.mjs`, the schemas `tabs.json`, `windows.json`, `sessions.json`. The copies lie in
      `sandbox/browser-stub/firefox/`.
    - The state: `profile.windows` (windows in the order of opening), `profile.windowsByFocus` (the window
      in focus first), `profile.tabs` (a tab by its id). A window has the strip `tabs`, the active tab,
      session values, an open popup and sidebar. The counter of the ids of tabs is one per profile, the
      counter of the ids of windows is its own.
    - An event that the browser sends inside a call comes before the answer (decision 24): so with
      `tabs.onCreated` (`BEHAVIOR-CREATE-TABS.md` §23), `tabs.onRemoved` (`BEHAVIOR-REMOVE-TABS.md` §3), the
      events of `tabs.update` and the events of a window in `windows.create` and `windows.remove`. The load
      of a page goes after the answer, with three entries of the clock a trip from each other, the first — a
      trip after the answer: `tabs.get` right at the answer of `tabs.create` reads `about:blank` (§12).
    - A change of the strip is told by the same functions for a call of the add-on and for a gesture of the
      user: a call sends the events through `call.before`, a gesture at once.
    - What of a tab and a window is invented because the stub does not know pages: the title of a tab
      without a title from the test is its address; there are no `tabs.onUpdated` events about the title and
      the icon; `isArticle` is not reported; the sizes of a tab and of a window, the position of a window
      are a fixture; the title of a window is the title of the active tab after a prefix.
    - The events of a window against the answer of a call are by the facts of `round-44` (tasks 8.9, 8.10):
      - `tabs.remove` that closed a window answers before the events of this window; `windows.remove`
        answers after `tabs.onRemoved` and `windows.onRemoved` (`BEHAVIOR-REMOVE-TABS.md` §6);
      - a window in focus that closed reports the focus last, after the answer: first "no window", then the
        window that was in focus before it (§6);
      - `windows.create` answers after all the events of the new window and before the first step of the
        load; `windows.onCreated` carries `focused: false`, the focus comes through "no window" before
        `tabs.onCreated` of the second tab; a tab of a new window on a page of the add-on reports
        `about:blank` once more on the load (`BEHAVIOR-CREATE-TABS.md` §66);
      - `windows.update` with `focused: true` sends one `windows.onFocusChanged` before the answer (§67).
    - What of the orders stayed by the sources, and the README forbids a test to rely on it: in
      `tabs.remove` of several tabs that closed a window, the events of the tabs that left before the close
      come before the answer; the steps of the load of the tabs of a new window against each other.
    - The last window of the browser is not closed: the browser would quit, and the add-on with it. A call
      that would close it is "not modeled".
    - The tab that gets the focus when the active one is closed: the next visible one on the right, else the
      nearest on the left (the expectations of R23.04, R23.07, R13.04). A tab that `tabs.create` linked with
      an opener tab gives the focus to it (`BEHAVIOR-OPENER.md` §18). The stub keeps this link apart from
      `openerTabId`, in the field `owner` of a tab:
      - `tabs.create` with `openerTabId` sets it; `tabs.update` with `openerTabId` does not set it: by
        R44.11 such a link does not lead the focus;
      - three paths from the link to the close are measured, and the model answers to them only: the tab is
        created active and closed (R44.07, R44.08); created inactive, activated through `tabs.update` and
        closed (R44.09); the active tab left for another one and came back — then the neighbour takes the
        focus (R44.10);
      - a window counts the changes of its strip, the field `changes`: a tab came, left, was pinned or
        unpinned, the active one changed; separately — the changes of the active one, the field
        `activations`. The link remembers both counters. If between the link and the close the strip changed
        otherwise than in the three paths above, it is "not modeled": what the browser does with the link
        when another tab was created, closed or pinned nearby is not measured;
      - an opener tab closed by the same call is skipped (R44.13);
      - a hidden opener tab is skipped (R44.12), and what was with the strip before that does not matter:
        Firefox gives the focus to the opener tab only while it is visible (`_findTabToBlurTo` in
        `Tabbrowser.sys.mjs`);
      - "not modeled" are also an opener tab that is pinned or discarded, and a tab whose link `openerTabId`
        was changed by `tabs.update` after the link.
    - A tab created pinned or muted (`BEHAVIOR-CREATE-TABS.md` §64, §65): the place is by the block of the
      pinned ones and not by the setting; `tabs.onCreated` already carries the pin or the mute,
      `tabs.onUpdated` goes after it, and it is before `tabs.onActivated`. "Not modeled": a muted tab that
      is active or pinned at once (the order of the events), a pinned one with an opener tab.
    - The next tab without an index of the same opener tab (`BEHAVIOR-OPENER.md` §19): a window remembers
      one last such tab, the field `lastRelated`, with the same counters of the strip. Three cases are
      measured, the opener tab is active in them: the first — right after the opener tab; the next, while
      the strip did not change — after the previous one; after the active tab left for another one and came
      back — again right after the opener tab. A tab without a link created inactive right after the opener
      tab does not touch the memory. Any other change of the strip between two such tabs is "not modeled".
      The models of `tabs.move`, `tabs.hide`, `tabs.show` and `tabs.discard` raise `changes`: what the
      browser remembers after them is not measured.
    - The values of the button and of the sidebar by tab are kept by the object of the tab, as in Firefox
      (`TabContext`): the tab is gone — they are gone too. The values of the button by tab are dropped by
      the step of a load at which the tab reports a new address; it does not touch the values of the sidebar
      (only the button has `handleLocationChange`).
    - A reload of the add-on closes the loaded tabs on its pages, discarded ones stay:
      `BEHAVIOR-CREATE-TABS.md` §48 measured it for a disable of an add-on, and a reload of an installed
      add-on is a disable and an enable (decision 16).
    - The branches of the strip without a fact are "not modeled" and not an answer at random:
      - `runtime.openOptionsPage`: where the browser puts the tab of the page and which events it sends is
        not measured, and the add-on does not call this method;
      - a window created with `focused: false` or on a page of another add-on;
      - another add-on is disabled or removed while a loaded tab stands at its address that is not a `.html`
        page, or while there are several such tabs and one of them is active (decision 28);
      - the geometry of a window and a state other than `normal`; together they are refused with the text of
        `ext-windows.js`.
    - `WINDOW_ID_CURRENT` in a filter of `tabs.onUpdated` is the window in focus, for a page from another
      window too (`getTopWindow` in `ext-tabs.js`).
    - The round `round-44` (task 8.9) gave the facts of this decision: a tab created pinned or muted
      (R44.01–R44.06); the focus after the active tab with an opener tab is closed (R44.07–R44.13, a gesture
      of the user — R44.21, R44.22); a second tab without an index of one opener tab (R44.14); the events of
      windows against the answer and the window that gets the focus (R44.15–R44.20). In the scenes of a
      close the opener tab, the tab active before the closed one and the neighbour on the right are three
      different tabs: otherwise "the link leads" cannot be told from "the former active one leads".

28. **The tab strip: moving, hiding, discarding, the opener tab.**
    - The Firefox sources of the branch `beta` (161) beyond decision 27: `Tabbrowser.sys.mjs`,
      `Extension.sys.mjs`, `XPIProvider.sys.mjs`. The copies lie in `sandbox/browser-stub/firefox/`.
    - `tabs.move` goes by the steps of `move` of `ext-tabs.js`,
      [moveTabs](/browser-stub/browser-stub.js#L5336):
      - the first tab of the list goes to the named index, `-1` and an index past the end are the end of the
        strip;
      - each next one goes right after the one that went into its window before it;
      - a tab that already stands at its place sends no event;
      - these steps give the tables of `BEHAVIOR-MOVE-TABS.md` §5 and `BEHAVIOR-TABGROUPS.md` §20, §21 line
        for line: a block in the order of the list around the first tab;
      - the only tab of a window and a tab that the index would send over the edge of the pinned ones stay
        in place and are not in the answer (the sources, there are no facts with pinned ones).
    - A tab that left for another window, [adoptTab](/browser-stub/browser-stub.js#L5217):
      - sends `tabs.onDetached` and `tabs.onAttached`, nothing more (`BEHAVIOR-MOVE-TABS.md` §2, §4);
      - comes without an opener tab, and the tabs whose opener it was lose the link (`BEHAVIOR-OPENER.md`
        §7, §9);
      - a hidden one comes visible, a hidden and discarded one — hidden (`BEHAVIOR-MOVE-TABS.md` §1, §3);
      - a discarded one loses the values of `sessions` (§7), a loaded one gets the moment of the move as its
        `lastAccessed` (§8);
      - the values of the button and of the sidebar by tab leave with it and lie over the values of the new
        window (`tabAdopted` in `ext-browser.js`).
    - An opener tab that was closed or left for another window is still kept by the browser and only not
      reported (`BEHAVIOR-OPENER.md` §20). The stub keeps it the same way: a tab whose opener left has
      `LEFT_OPENER` in the field `opener`. So an opener tab that returned does not bring the link back to
      life.
    - The active tab of a window in focus leaves for another window (`BEHAVIOR-MOVE-TABS.md` §9),
      [moveTabs](/browser-stub/browser-stub.js#L5336):
      - it comes inactive;
      - when all the tabs of the call are moved, the window it left sends `tabs.onActivated` of the tab that
        takes the focus, before the answer. The focus is taken by the same tab as on a close: the neighbour
        on the right or the opener tab with a link from `tabs.create` (`BEHAVIOR-OPENER.md` §21);
      - the line `windows.onFocusChanged` of this window, which is in the logs of §9, is not sent by the
        stub. It is not an event of the move: a listener that was just added gets the window in focus once,
        at the first change of the active tab of this window (`BEHAVIOR-CREATE-TABS.md` §70, decision 29);
      - a window left without a visible tab sends the focus of the window that takes it, and closes after
        the answer, together with the hidden tabs.
    - "Not modeled" in `tabs.move`, [checkMove](/browser-stub/browser-stub.js#L5271):
      - the active tab leaves a window that is not in focus;
      - together with the active tab leaves the tab that would take the focus, or the active tab has a link
        from `tabs.create` and other tabs of its window leave with it;
      - the window is left without a visible tab because of several tabs, or the tab leaves for a window
        other than the one that was in focus before it: one tab and such a window are measured (R45.04,
        R45.05);
      - a pinned tab leaves for another window;
      - a tab that is muted or plays a sound leaves for another window: after `tabs.onAttached` Firefox
        reports its sound once more (`swapBrowsersAndCloseOther` in `Tabbrowser.sys.mjs`), the place of this
        event is not measured;
      - a window that is not `normal`.
    - `windows.create({tabId})` and the gesture `profile.user.detachTab` are one function,
      [detachTab](/browser-stub/browser-stub.js#L5406) (`BEHAVIOR-CREATE-TABS.md` §69,
      `BEHAVIOR-MOVE-TABS.md` §10):
      - the new window has no tab of its own: the moved one goes to the index 0 and keeps its id;
      - the events before the answer: `tabs.onDetached`, `tabs.onAttached`, `windows.onCreated` with
        `focused: false`, the focus through "no window", `tabs.onActivated` of the tab that takes the focus
        in the old window when the moved one was active there, and `tabs.onActivated` of the moved tab with
        itself as the previous one;
      - before the gesture the press activates a tab that is not active;
      - "not modeled": a tab that is pinned, plays a sound or is muted, is discarded, is the last visible
        one in the window, a tab of a window not in focus, a type of the window that is not `normal`;
      - a hidden tab comes visible, without an event about it. The line of the focus of the left window from
        the log R45.08 is not sent by the stub: it is the same one-time event of a fresh listener (§70).
    - `tabs.hide` and `tabs.show`, [setHidden](/browser-stub/browser-stub.js#L5427): the event is before the
      answer (`BEHAVIOR-CREATE-TABS.md` §62). `tabs.hide` skips the active tab of a window
      (`BEHAVIOR-TABGROUPS.md` §9), one already hidden (§24) and a pinned one (`hideTab` in
      `Tabbrowser.sys.mjs`); `tabs.show` does not touch a visible one (`showTab`).
    - `tabs.discard` is written by the sources (`discard` in `ext-tabs.js`, `discardBrowser` in
      `Tabbrowser.sys.mjs`): the active tab of a window and one already discarded stay as they are, the
      event `{discarded: true}` comes before the answer. The facts give only what a discarded tab keeps: the
      address, the place, the opener tab, `lastAccessed` (`BEHAVIOR-CREATE-TABS.md` §30, §58,
      `BEHAVIOR-OPENER.md` §5). "Not modeled": a tab that is loading, plays a sound or stands on an `about:`
      page, except `about:blank` and reader mode.
    - `openerTabId` in `tabs.update`, [setOpener](/browser-stub/browser-stub.js#L5715):
      - it is the last step of the call, as in `ext-tabs.js`: a refusal on an opener tab from another window
        (`BEHAVIOR-OPENER.md` §7) or on an id without a tab comes after the other changes of the call are
        made and their events are sent;
      - there is one event, with the key `openerTabId` and the value that the call gave; without an event
        when the opener tab is the same that the browser keeps (§3, §10; `setOpener` in `ext-browser.js`).
        So `-1` after the opener tab was closed or left sends an event, once (§20);
      - the link `openerTabId` and the focus link `owner` are different things: `tabs.update` changes the
        first only (decision 27).
    - The gesture `profile.user.moveTab`: the press activates a tab that is not active, then `tabs.onMoved`
      (`BEHAVIOR-MOVE-TABS.md` §10, decision 12).
    - Both gestures check what the facts do not have before the press, while nothing has changed: a window
      that is not `normal` or not in focus; a drag over the edge of the pinned ones and over hidden tabs; a
      press on an inactive tab with a link from `tabs.create` that is dragged out of the window.
    - Another add-on is disabled or removed while loaded tabs stand on its pages:
      - the browser closes each the way `tabs.remove` closes it (`page-shutdown` in `ext-browser.js` calls
        `gBrowser.removeTab`), a visible and a hidden one (`BEHAVIOR-CREATE-TABS.md` §48);
      - it happens inside the stop of the add-on (`shutdown` in `Extension.sys.mjs`), and the browser
        reports `management.onDisabled` and `onUninstalled` after it (`updateAddonDisabledState` in
        `XPIDatabase.sys.mjs`, `uninstallAddon` in `XPIInstall.sys.mjs`): `tabs.onRemoved` comes first;
      - the tabs are closed in the order in which their pages were opened (`shutdownExtension` in
        `ExtensionParent.sys.mjs` goes over the pages in the order of their appearance). The profile keeps
        this order in the field `pageNumber` of a tab;
      - the browser closes a tab on a page that runs the code of the add-on. The stub does not know pages: a
        `.html` page counts as such. A loaded tab at another address of the add-on is "not modeled", as are
        several tabs one of which is active.
    - `runtime.getURL` is written by `getURL` of `ExtensionChild.sys.mjs`: the path goes after the root of
      the add-on as it is, `./` at the beginning too; one slash at the beginning is dropped; an address that
      already begins with the root comes back as it is.
    - What group 9 lacked of the facts was measured by the round `round-45` (tasks 9.10, 9.11). The facts
      are `BEHAVIOR-MOVE-TABS.md` §9, §10, `BEHAVIOR-CREATE-TABS.md` §69, `BEHAVIOR-OPENER.md` §20, §21:
      - R45.01–R45.05 — `tabs.move` takes the active tab of a window to another window: an ordinary one,
        with a link from `tabs.create`, in a list, the only one in the window, the last visible one next to
        a hidden one;
      - R45.06–R45.08 — `windows.create({tabId})`: an inactive, an active and a hidden tab;
      - R45.09, R45.10 — `tabs.update` with `openerTabId: -1` after the opener tab was closed or left for
        another window and came back;
      - R45.11–R45.14, MANUAL — the user drags a tab out into a new window and drags it inside the strip, an
        active and an inactive one.
    - The class of rounds 44 and 45 is [strip.js](/test-addon/strip.js): the windows of a test by names, the
      events of tabs and windows. `StripTest` moved there from `round-44.js` with two new formatters,
      `tabs.onDetached` and `tabs.onAttached`.
    - The lines of the log since the last action, `sequence()`, are given by the common `Test`
      ([test.js](/test-addon/test.js)): a line is `<event>  <text>`, as the report shows it, without the
      time. An expectation for the order of events compares them with the log of the fact. In a test of a
      gesture the user walks from the console to the window and back, and every walk is a line
      `windows.onFocusChanged`: such lines are skipped by the expectation (`isFocusChange` in
      [tabs.js](/test-addon/tabs.js)), and the two lines with which a new window takes the focus are
      compared separately.
    - Rounds 8 and 9 listen to `windows.onFocusChanged` as well, round 8 — to `tabs.onActivated` too: their
      logs before that did not say that these events were absent. The new logs are added to
      `BEHAVIOR-TABGROUPS.md` §13, §16, §17, §18: the press activates the tab before the drag; a tab the
      user dragged to another window arrives there active; a new and a restored window take the focus
      through "no window".

29. **Native groups.**
    - The Firefox sources of the branch `beta` (161) beyond decisions 27 and 28: `ext-tabGroups.js`,
      `tabGroups.json`, `tabgroup.mjs`, `tab.mjs`, `tabs.mjs`, `tabgroup-menu.mjs`,
      `nsDOMMutationObserver.cpp`. The copies lie in `sandbox/browser-stub/firefox/`.
    - The state: `profile.tabGroups` (a group by its id) and the field `group` of a tab. A group is
      `{id, window, title, color, collapsed}`. Its tabs are the tabs of the strip with this field, one block
      of indexes. A pinned tab is never in a group. A group left without tabs leaves the profile.
    - The id of a group is a moment of the clock and a number,
      [addTabGroup](/browser-stub/browser-stub.js#L4712): so the browser builds it (`addTabGroup` in
      `Tabbrowser.sys.mjs`, `getExtTabGroupIdForInternalTabGroupId` in `ext-browser.js`). The color is the
      first of the list of `tabgroup-menu.mjs` that no group of the browser has. When all nine are taken,
      the browser takes a random one: "not modeled".
    - The order of the events of one action, [setTabGroup](/browser-stub/browser-stub.js#L4756) and
      [tellMembership](/browser-stub/browser-stub.js#L4776):
      - `tabs.onMoved` and the events of the group itself (`tabGroups.onCreated`, `onUpdated`, `onMoved`) go
        at once, in the course of the action;
      - when the browser has done everything it was asked for, a group without tabs reports
        `tabGroups.onRemoved`;
      - after that every tab that changed its group reports `tabs.onUpdated` with `groupId`, and carries the
        tab such as it is by that moment.

      The support is the logs of R7.03 (§9), R10.02 (§19), R1.19 (§21), R2.11 (§3), the round `round-46`
      (§27–§37) and the structure of the browser: the listener of `tabs.onUpdated` in `ext-tabs.js` sends
      the event through a promise (`maybeWaitForTabOpen`), the listeners of `tabs.onMoved` and `tabGroups.*`
      — directly from the event of the strip, and `TabGroupRemoved` is sent by the `MutationObserver` of the
      group in `tabgroup.mjs`. The functions of the strip accumulate a change of a group in `telling`
      (`regrouped`, `emptied`) and report it at the end of their action. All the events of a call come
      before its answer (§27, §28).
    - Several groups that one action left without tabs report `tabGroups.onRemoved` in the order in which
      the groups were created (§27, §33): the browser wakes the observers in the order of their creation
      (`RescheduleForRun` in `nsDOMMutationObserver.cpp`). The number of the creation is the field `number`
      of a group; a group that moved to another window gets a new number: its element is created anew there
      (`adoptTabGroup`).
    - A tab that the user closed stays a tab of its group until it has left the strip, and the group lives
      until then (§33). When such a tab was the last one in the group, the group reports
      `tabGroups.onRemoved` at the moment when the tab left the strip,
      [removeTab](/browser-stub/browser-stub.js#L5250).
    - `tabs.move` in its window, [moveTabs](/browser-stub/browser-stub.js#L5580): a tab takes the group of
      the tab that stood at the new index before the move, and stays without a group when that tab has no
      group (§1). It is the same step as in `moveTabTo`: the tab goes next to the neighbour, inside its
      group. The list goes one tab at a time, hence §2, §11, §20, §21 without separate rules.
    - A tab from another window, [adoptTab](/browser-stub/browser-stub.js#L5431): leaves its group and joins
      the group of the tab that stood at its index, without events about the group (§16, §20). At the index
      of the first tab of a group it joins the group too: this is by `adoptTab` in `Tabbrowser.sys.mjs`, the
      fact is measured at the second tab of a group. A collapsed group into which a tab came expands and
      reports it before `tabs.onDetached` (§31). A group whose last tab left reports `tabGroups.onRemoved`:
      after the last `tabs.onAttached` in `tabs.move`, right before `tabs.onActivated` of the moved tab in
      `windows.create({tabId})` (§32). A window left without an active tab names the next one before the
      tabs report about the group (§36).
    - `tabs.create`, [newTabPlaceOf](/browser-stub/browser-stub.js#L5799) and
      [newTabGroupOf](/browser-stub/browser-stub.js#L5765): with an index — the group of the tab at this
      index, except the first tab of a group (§7, §25), past the end of the strip there is no group (§10);
      without an index under `afterCurrent` — the group of the active tab (§10). `tabs.onCreated` already
      carries the group. When the opener tab is in a group, the new one is born in this group at any index:
      before the tab at the index if that is of this group, otherwise right after the last tab of the group;
      without an index — after the opener, under `atEnd` at the end of the group (§30). A collapsed group in
      which a tab was born expands and reports it before `tabs.onCreated` (§31).
    - `tabs.group`, [tabs.group](/browser-stub/browser-stub.js#L6285): §3, §23, §27, §29, §35.
      - A new group goes to the first tab of the list that stands in the window of the call. If this tab is
        in a group and is not the first one in it, the new group goes right after that group (R46.22). The
        cases "the first tab of its group" and "a tab of another window is the first in the list" are taken
        by `group` in `ext-tabs.js`.
      - A join divides the tabs by the window of the call: the tabs of this window that stand before the
        group go to its beginning, the rest to its end. Without `createProperties` the window of the call is
        the window of the page, for the background the window in focus, so a tab before a group of another
        window goes to its end (§29).
      - A tab of another group leaves it and reports the new group only. A tab of another window first comes
        to the end of the strip (`addTabs` in `tabgroup.mjs`). The last pinned tab of a window is unpinned
        and reports it after the moves (§35).
    - `tabs.ungroup`, [tabs.ungroup](/browser-stub/browser-stub.js#L6395): §3, §9, §12, §22, §27. The tabs
      of one group leave in the order of the strip and not of the list; when the first of them is the first
      tab of the group, they stay before the group.
    - `tabGroups.get`, `query`, `update` are by `ext-tabGroups.js`: what a group reports about itself, the
      text of the refusal `No group with id: <id>`. `update` sends one `tabGroups.onUpdated` per property
      that changed, in the order `collapsed`, `color`, `title` (§27). An unknown property throws the text of
      §5 (R3.01).
    - `tabGroups.move`, [checkTabGroupMove](/browser-stub/browser-stub.js#L6510),
      [moveTabGroup](/browser-stub/browser-stub.js#L6534) and
      [adoptTabGroup](/browser-stub/browser-stub.js#L6574): §28. A group goes so that its first tab is at
      the named index. In its window the `tabs.onMoved` of its tabs go from the last one when the group goes
      towards the end of the strip, then `tabGroups.onMoved`. In another window the group keeps its id:
      `tabs.onDetached` and `tabs.onAttached` of every tab, `tabGroups.onMoved`, then `tabs.onUpdated` with
      `groupId` of every tab. The refusal for a window that is not a normal one is taken by
      `ext-tabGroups.js`.
    - A pin of a tab of a group, [setPinned](/browser-stub/browser-stub.js#L5400): the tab leaves the group
      between the move and the pin (§19). The move of the pin is reported before the activation and the
      change of the sound that the same `tabs.update` made before the pin (§37).
    - `tabs.remove`, [removeTabs](/browser-stub/browser-stub.js#L5290): a group all of whose tabs are closed
      reports `tabGroups.onRemoved` after their `tabs.onRemoved` (§26). The tabs of such a group are closed
      after the other tabs of the list, in the order of the strip, the active one last; several such groups
      — in the order in which the list names them (§33). It is the order of `removeTabs` and
      `removeTabGroup` in `Tabbrowser.sys.mjs`: a group is closed by a separate asynchronous step. The stub
      does not keep saved groups: they have no API.
    - A window closes with a group, [closeWindow](/browser-stub/browser-stub.js#L5214):
      `tabGroups.onRemoved` with `isWindowClosing` of every group of the window stands next to
      `windows.onRemoved`, on the side on which the add-on added its listener (§34). The browser calls the
      listeners of the two events in the order in which they were added. The stub sends an event to all its
      listeners at once, so it compares the numbers of the listeners of the two events,
      [isGroupEndToldFirst](/browser-stub/browser-stub.js#L4736); the number is given to a listener by
      [createEventApi](/browser-stub/browser-stub.js#L1595). Listeners added alternately, or a different
      order in two pages, are a record of `NotModeledError` in the profile.
    - The gestures `profile.user`:
      - `moveTab`: the user drops a tab at a place and not at an index. Between two tabs of one group the
        tab joins the group, without tabs of groups on both sides it leaves (§13, R8.01–R8.03). At the edge
        of a group the place decides that the index does not name: "not modeled";
      - `collapseGroup`, `expandGroup`, `recolorGroup`: one `tabGroups.onUpdated`; `renameGroup`: an event
        per key (§15);
      - `moveGroup(groupId, index)`: the browser collapses a group for the time of a drag and expands it at
        the release (§14); the move itself is the function of `tabGroups.move`;
      - `moveGroupToNewWindow(groupId)`: the logs of R9.01, R9.02, R46.28 (§16, §17). A window is born with
        a tab of its own about which `tabs.onCreated` does not come; the group arrives with its former id
        and reports `tabGroups.onMoved`; the tab of the window is closed. A hidden tab of the group arrives
        visible. A tab of the group that was active in its window is active in the new one too;
      - `ungroupTabs(groupId)` and `deleteGroup(groupId)`: the items of the header menu "Ungroup" and
        "Delete group", the logs of R8.05 and R8.06 (§13). The tabs of a deleted group are closed as closed
        by the user, and the group reports `tabGroups.onRemoved` when they have left the strip.
    - "Not modeled" are the combinations the round did not measure; the full list is the README of the stub,
      the section "Coverage". The main ones:
      - `tabs.group`: a pinned tab in a join and together with a tab of a group or of another window; a tab
        of another window that is active in its window or stands in a group;
      - a join of a tab of the window of the call into a group of another window when the index of the tab
        is less than the index of the first tab of the group in its window: by `group` in `ext-tabs.js` the
        browser compares the indexes of different windows;
      - whole groups are closed by a call in several windows, or together with an active tab of a window
        that is not in the only such group: a group is closed by an asynchronous step, and the place of
        `tabGroups.onRemoved` cannot be determined by the sources here;
      - the last tabs of a group leave a window together with the active tab of the window;
      - `tabGroups.move` to another window for a group that is collapsed, has the active tab of the window,
        or to the index of the first tab of another group; `tabGroups.query` by `title`;
      - the gesture `moveGroup` for a group with a hidden tab, with the active tab of the window and over
        hidden tabs: R8.04 measured a group of visible inactive tabs.
    - The seed of a native group is the key `group` of a tab and `groups` of a window (decision 13): a test
      of the start of the add-on needs a profile in which there are groups already, as after a restart of
      the browser (`BEHAVIOR-TABGROUPS.md` §6).
    - There is no gesture "a tab was dragged to another window": in the log R8.09 the lines of the focus
      from the walk of the user between the windows cannot be told from the lines of the drag itself.
    - A line `windows.onFocusChanged` of a window that was in focus and stayed in focus stands in the logs
      of rounds 45 and 46 next to a change of the active tab. The round `round-47` showed the cause
      (`BEHAVIOR-CREATE-TABS.md` §70): a listener that was just added gets the window in focus once, at the
      first change of the active tab of this window. Then it gets only real changes of the focus, and a
      window not in focus reports nothing. The harness adds listeners in every test, so the line was in
      every such log. So the source reads too: `onFocusChanged` in `ext-windows.js` remembers for every
      listener the window that it reported last.
      - The stub does not send this one-time event: it sends an event to all the listeners at once, and the
        memory here is every listener's own. It is written in the README of the stub as a simplification.
      - The line is removed from [moveTabs](/browser-stub/browser-stub.js#L5580) and
        [detachTab](/browser-stub/browser-stub.js#L5662): a listener of the add-on lives long, and on a move
        of a tab it will not get it.

30. **Requests, a restore, a restart.**
    - The Firefox sources of the branch `beta` (161) beyond decisions 27–29: `SessionStore.sys.mjs`,
      `WebRequest.sys.mjs`, `ext-webRequest.js`, `ChannelWrapper.cpp`. The copies lie in
      `sandbox/browser-stub/firefox/`.
    - `webRequest` is the requests of the pages that tabs load, the main frame of each. The model of a load
      [startLoad](/browser-stub/browser-stub.js#L5327) got the request by an addition: without a listener of
      `webRequest` of the add-on a load goes with the former steps at the former moments.
      - A request is made only by a load of `http:` and `https:`, and by `view-source:` — of the address
        under it (`BEHAVIOR-CREATE-TABS.md` §21), [createTabRequest](/browser-stub/browser-stub.js#L7692).
      - `webRequest.onBeforeRequest` comes at the first step of a load, before `{status: loading}`: after
        `tabs.onCreated` and after the answer of `tabs.create` (§23, R21.01, R21.02). While a blocking
        listener holds the request, the tab stands at its former address (§24); the address comes a trip
        after the listeners let the request go. The wait for the answer of a listener is not an entry of the
        clock: `profile.settled()` does not wait for a listener that does not answer.
      - An event with the answer of the listeners is sent by [ask](/browser-stub/browser-stub.js#L1975):
        every listener gets its own copy of the arguments (`BEHAVIOR-LISTENERS.md` §12) and the arguments
        with which it was added. The rule `answer` in `EVENT_RULES` does not require `sharedArgs` any more:
        the object of a message is common, of a request its own.
      - The answers are combined by [combineRequestAnswers](/browser-stub/browser-stub.js#L7634): the
        blocking listeners in the order of adding, each is awaited in its turn, the first `cancel` or
        `redirectUrl` decides; one that threw, rejected or returned not an object is skipped (§5). The list
        of the headers is the edits of a listener against the headers of the request (§6, §12); it counts
        only for a listener that asked for `requestHeaders`, and only when every header is a name with a
        value (`applyChanges` and `validateHeaders` in `WebRequest.sys.mjs`).
      - The listeners of a request of all the pages of the add-on go in one order of adding: the browser
        keeps them in one list (`WebRequest.sys.mjs`). An ordinary event is delivered by the stub context by
        context (decision 7).
      - A load ended before the request — the tab was closed or sent to another address: the request goes no
        further. What it reports at that is not measured: with a listener of `webRequest.onErrorOccurred` or
        `onCompleted` the profile records `NotModeledError`.
      - A cancel: `webRequest.onErrorOccurred` with `NS_ERROR_ABORT`, the load ends, the tab reports
        `{status: complete}` at its former address. The last is by the sources (`onStateChange` in
        `ext-tabs-base.js`), there is no fact. A redirect: `webRequest.onBeforeRedirect` and a new
        `webRequest.onBeforeRequest` with the same `requestId` (§25 measured a chain of a server; for a
        redirect of a listener — by `WebRequest.sys.mjs`: the channel is the same), the tab comes to the new
        address.
      - The filter of a listener, [showRequest](/browser-stub/browser-stub.js#L7601): `urls` (patterns by
        MDN, [matcherOf](/browser-stub/browser-stub.js#L7577)), `types`, `tabId`, `windowId`; the headers of
        the request are got only by a listener with `requestHeaders`.
      - About a request the stub reports the keys whose values follow from the load itself: `requestId`,
        `url`, `originUrl`, `method`, `type`, `timeStamp`, `tabId`, `frameId`, `parentFrameId`, `incognito`,
        `cookieStoreId`. `originUrl` is the page of the add-on that asked for the load (`GetOriginURI` in
        `ChannelWrapper.cpp`, `triggeringPrincipal: context.principal` in `ext-tabs.js`); a load of the
        browser itself has none. The headers with which a request begins are a fixture: `Host` and
        `Accept-Language`.
      - The stub does not know the server: the page of a tab "is there", the request ends with
        `webRequest.onCompleted` with the status 200. So `webRequest.onAuthRequired`
        (`BEHAVIOR-LISTENERS.md` §7, §8, §14), `onHeadersReceived` and `onResponseStarted` stayed without a
        model: they need the answer of a server — a 401 challenge, the headers of an answer. This is forced
        behavior, task 11.1 is narrowed to §5, §6, §12 (a finding of group 11 in `proposal.md`).
      - There is no round for what is taken by the sources: a cancelled load, `originUrl` and `requestId` of
        a redirect of a listener are set by the sources without a choice. The place of a request against
        `{status: loading}` in `tabs.update`, `windows.create`, a restored tab and a discarded tab that was
        activated stands as in the measured `tabs.create`; the README names it in the simplifications, no
        test stands on it.
    - Closed tabs and windows are what the session store keeps, by `SessionStore.sys.mjs`:
      - a tab closed in a window that stayed lies with the window (`closedTabs`, up to 25); a tab closed
        together with its window — in the record of the window (`profile.closedWindows`, up to 5); the ids
        are given to them by one counter, from zero; a record goes before the records closed earlier;
      - the closed tabs of a window go into its record and come back with the window under new ids
        (`#resetClosedTabIds`);
      - a tab at `about:blank`, `about:newtab` and `about:home` is not kept, a window of such ones alone —
        neither (`#shouldSaveTabState`). The stub does not know the history of a tab: the address of a tab
        is its only page;
      - what is kept about a tab that has never loaded a page (born discarded, closed on its way from
        `about:blank`) is not measured. After such a close the profile sets `sessionDoubt`, and the methods
        of the list throw `NotModeledError`: a test that does not read `sessions` does not see it;
      - `sessions.getRecentlyClosed` is by `ext-sessions.js` and `convertFromSessionStoreClosedData` in
        `ext-browser.js`: the keys of a closed tab are those that `BEHAVIOR-OPENER.md` §15 wrote down; a tab
        from a record of a window reports the index 0, so it is in the sources.
    - `sessions.restore`:
      - a tab, [reopenTab](/browser-stub/browser-stub.js#L7314): a new tab in the window where it was
        closed, at its former index, active, without an opener tab, with the values of `sessions`
        (`BEHAVIOR-CREATE-TABS.md` §29, `BEHAVIOR-OPENER.md` §16). It is born at `about:blank`, the page
        loads after the answer: so the active tab of a restored window is measured (§28), for one tab it is
        carried over;
      - a window, [reopenWindow](/browser-stub/browser-stub.js#L7353): `tabs.onCreated` and
        `tabs.onActivated` of the first tab, `windows.onCreated`, `tabGroups.onCreated` of a native group
        with its former id, the other tabs — discarded, with their addresses, in groups, `{hidden: true}` of
        the hidden ones after the last `tabs.onCreated`, then the focus through "no window" (§27,
        `BEHAVIOR-OPENER.md` §15, `BEHAVIOR-TABGROUPS.md` §18);
      - the answer stands after the events and before the load, as of `windows.create` (§66): for `restore`
        it is not measured, by `createSession` in `ext-sessions.js` the answer of a window waits for the end
        of its restore;
      - "not modeled": a tab that is hidden, pinned or of a native group; a window with a pinned tab (§59
        measured one window of a thousand tabs), not a normal one, with a first tab that is not active or is
        in a group.
    - The gesture `profile.user.restoreClosedWindow()`,
      [restoreClosedWindow](/browser-stub/browser-stub.js#L8331): Ctrl+Shift+N of the user brings the last
      closed window back with the same [reopenWindow](/browser-stub/browser-stub.js#L7409), the events are
      reported as an action of the user (`BEHAVIOR-TABGROUPS.md` §18, R9.04). There is no gesture for a tab
      (decision 12).
    - The stop of an add-on is one function, [stopAddon](/browser-stub/browser-stub.js#L2240): the pages
      before the background, the loaded tabs on its pages are closed, `storage.session` and the alarms are
      removed. It is called by a reload, a disable and a restart of the browser.
    - `profile.addon.reload()` is the same reload that `runtime.reload()` makes,
      [reloadAddon](/browser-stub/browser-stub.js#L2269). `profile.addon.disable()` and `enable()` — the
      user disabled and enabled the add-on: the next background gets no event (`BEHAVIOR-LIFECYCLE.md` §1),
      the storages are in place (§3).
    - A disable of the add-on shows the tabs that it hid,
      [showTabsHiddenBy](/browser-stub/browser-stub.js#L2228): `onDisable` in `ext-tabs.js`,
      `shutdownExtension` in `ExtensionParent.sys.mjs`. A reload of an installed add-on is a disable and an
      enable (decision 16), so it shows them too. A temporary add-on is installed anew and leaves the tabs
      hidden. Both cases are by the word of the developer: STG installed in a profile showed all the hidden
      tabs after `runtime.reload()` from the console, and a temporary STG did not show them. There is no
      test, by the decision of the developer.
    - `profile.restart()`, [restartBrowser](/browser-stub/browser-stub.js#L7493):
      - the browser quits: every window closes for the add-on as a window that the user closed, the windows
        one by one, in the order of opening; between the windows the clock settles — the chain "a read of
        the storage, a write" begun in `windows.onRemoved` reaches its end (`BEHAVIOR-LIFECYCLE.md` §8);
      - a closed window is gone for the API; after the last one a call of `tabs`, `windows`, `tabGroups` and
        `sessions` is "not modeled" (in §8 such a call left neither an answer nor a refusal);
      - then all the contexts are closed, `storage.session` and the alarms are removed (MDN);
      - the windows come back as the same objects of the profile under new ids: the tabs in the former
        order, the hidden ones hidden, without an opener tab, all except the active one and the pinned ones
        discarded, `lastAccessed` and the values of `sessions` in place, native groups under new ids
        (`BEHAVIOR-OPENER.md` §8, `BEHAVIOR-CREATE-TABS.md` §33, §58, `BEHAVIOR-TABGROUPS.md` §6). The
        pinned ones are loaded: so it is measured of a restored window (§59);
      - a temporary add-on does not survive a restart: the call throws. A popup window and a tab that is
        loading are "not modeled";
      - the order of the close of the windows (one run of R19.01), the sound of the tabs and the window in
        focus after the start are not measured: the stub closes the windows in the order of opening and
        leaves the sound and the focus as they were, the README names it in the simplifications.
    - `runtime.onStartup` is got by the background that starts together with the browser
      (`BEHAVIOR-CREATE-TABS.md` §55; MDN): after `profile.restart()` and the first background of an
      installed add-on, when `launch` does not name `installed` (`addon.isBrowserStart`,
      [background](/browser-stub/browser-stub.js#L1345)). A reload, a disable and an enable of the add-on
      give no event (MDN). It comes, like `runtime.onInstalled`, as an entry of the clock 1 ms after
      `background()` (decision 16).
    - The reading of the body of a `Response` or a `Blob` that a module of the add-on created itself
      ([githubgist.js](/addon/src/js/sync/cloud/githubgist.js#L409):
      `new Response(xhr.responseText, …).json()`) is not held by the clock. This is forced: the clock holds
      only the work that the stub itself gave to a context (decision 5), and to put every built-in object
      with an asynchronous reading on the clock is work without an end. In Node 26.13 the reading of a body
      that lies in memory ends on promises, before the next entry of the clock; Node does not promise it. A
      line in the README, "What differs from the browser".

31. **The arguments of `browser.*` are by the schemas of Firefox.**
    - The files:
      - [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js) is the module of the check of
        arguments against the schemas of Firefox. Only `browser-stub.js` takes it, with a static import: the
        module loads before the stub sets `module.registerHooks`;
      - `browser-stub/schema-browser/` and `browser-stub/schema-toolkit/` are the JSON schemas of Firefox as
        they are, from `browser/components/extensions/schemas/` and `toolkit/components/extensions/schemas/`
        of the repository `mozilla-firefox/firefox`, under the same names. They are not edited by hand;
      - [download-schemas.js](/browser-stub/download-schemas.js) is the script of the update of the schemas.
    - The module loads every file by a line of the list `SCHEMA_FILES`. It is the only list of the files:
      the script reads it from the text of the module. The list has the files of all the versions that the
      stub has known: on a rise of the version nothing is added. A file that the downloaded version does not
      have is not in the folders either, and the load skips it. A file that is needed and absent fails the
      load with what was lacking: a model of a name without an entry, a `$ref` or an `$extend` without a
      target. The files are those that Firefox loads for desktop: the schemas of the API modules of
      `ext-toolkit.json` and `ext-browser.json` and the five common ones, `events`, `experiments`,
      `manifest`, `native_manifest`, `types` (the copies of the lists are in
      `sandbox/browser-stub/firefox/`).
    - The module ports from `Schemas.sys.mjs` of Firefox (the copy is `sandbox/browser-stub/firefox/`) the
      part that builds `browser` of a page (decision 36) and checks a call:
      - the parsing of namespaces with `$import` and `$extend` (`Namespace`);
      - the kinds of values: `Type` and the descendants `AnyType`, `ChoiceType`, `RefType`, `StringType`
        with the formats `FORMATS`, `NullType`, `ObjectType` with `checkProperty`, `NumberType`,
        `IntegerType`, `BooleanType`, `ArrayType`, `FunctionType`;
      - `CallEntry.checkParameters`: the skipping of optional arguments, the defaults,
        `allowAmbiguousOptionalArguments`, the texts `Incorrect argument types for <name>.` and
        `Type error for parameter <parameter> (<reason>) for <name>.`;
      - the extra arguments of `addListener` — the same `checkParameters` by `extraParameters` of the event.
    - The answer of the browser is not checked by the schema: in Firefox only its own tests do it.
    - The export of the module:
      - `checkCall(name, args, page)` — the arguments of a call of the method `name`: gives them such as the
        implementation of the API gets them in Firefox, or throws an error with the text of the browser;
      - `checkListener(name, listener, page)` — the listener of `addListener`, `removeListener` and
        `hasListener`: not a function — `Invalid listener for <name>.`;
      - `checkListenerArgs(name, args, page)` — the extra arguments of `addListener`, as in `checkCall`;
      - `namesOf(page)` — the names that `browser` gives to a page, by the rule of decision 36;
      - `kindOf(name)` — a function or an event of the name in the schemas, in any kind of a page; `null`
        without an entry;
      - `valueOf(name)` — a constant or an enum of the schemas: `windows.WINDOW_ID_NONE`,
        `extension.ViewType`;
      - `traitsOf(name)` — how a function is called, `{isAsync, requireUserInput}` of its entry:
        `FunctionType` and `FunctionEntry` keep both marks, as in Firefox (`FunctionEntry.getDescriptor` in
        `Schemas.sys.mjs`). By them the stub decides whether the method answers at once and whether it works
        only in a handler of user input (decision 6).

      `page` is the place of the call:
      `{url, envType, manifestVersion, checkLoadURL(url), hasPermission(permission), notModeled(what)}` and
      the translators that it gives, `preprocessors` (`localize` of the manifest, decision 33). By the
      address relative addresses are checked, by `manifestVersion` — the properties of another version of
      the manifest. `notModeled` throws: a branch of the schemas that the port cannot carry out (the parsing
      of CSS, a canvas, a setting of the browser whose value is absent). The methods are common by the name:
      a schema is data, and a method per namespace would repeat the same call.
    - `checkLoadURL` of the stub (`pageOf`) answers only for the addresses that the published version loads:
      `http`, `https`, `blob` and the pages of the add-on itself. To the others, `data:` and `about:blank`
      too, it answers `null`, and the format of the schema is "not modeled": whether Firefox allows them is
      not measured.
    - An address that the format of the schema did not parse gives the text of Firefox
      `URL constructor: <address> is not a valid URL` (`BEHAVIOR-CREATE-TABS.md` §20) and not the text of
      Node.
    - At its load the module throws on a key of a schema that no kind takes, on a kind, a format, a pre- and
      a postprocessor without an implementation, on an `$import` and an `$extend` without a target and on a
      `$ref` without a target where a check can go: from the parameters of functions and the extra
      parameters of events. A check does not go into the parameters of an event, into an answer, into a
      callback and into an `unsupported` property, and Firefox keeps references without a target there
      (`runtime.PlatformInfo.nacl_arch`). A new structure of the schemas of Firefox is not checked silently
      by half: the port is extended by `Schemas.sys.mjs` of the same version.
    - A warning of a schema (`deprecated`, `onError: "warn"`) Firefox only prints (`logWarning` in
      `Schemas.sys.mjs`), and the call goes through. The module does not collect warnings: `logWarning` is
      empty, so that the postprocessors and `checkProperty` keep the form of Firefox, and
      `ChoiceType.normalize` takes the first variant without an error. Deprecated properties are not
      checked, the texts of warnings are not built.
    - The version of the manifest of an entry and of a namespace is compared by one function,
      `isOfManifestVersion`: it is called by `matchManifestVersion` of the context, `entryOf` and the rule
      of the names.
    - In `callMethod` the check by the schema goes first: before the gesture of the user and before a
      refusal of the test (`profile.fail`). So it is in the browser: the page checks the arguments before
      the trip (`callAsyncFunction` in `ExtensionChild.sys.mjs`). The error is an `Error` with the text of
      the browser, thrown at the moment of the call (`BEHAVIOR-ERRORS.md` §2), and not `NotModeledError`.
    - `run` of a model gets the arguments after `checkCall`: each in its place, a skipped optional argument
      and a skipped property as the default of the schema. So they are got by the implementation of the API
      in Firefox, from whose code the models are written. `profile.calls` keeps the arguments such as the
      page passed them, and the answer such as the browser gave it: copies made at the moment of the call
      and at the moment of the answer.
    - What the browser accepts and what a model can do are different things. The first is decided by the
      schema, the second by the model: it names the keys of an object that it models through
      `checkModeledKeys(call, object, keys)`, and a key with a value outside the list is
      `call.notModeled(…)`. A property that a new version of Firefox adds the schema will accept, and the
      model will answer "not modeled" until it is taught it.
    - Gone are: the key `requiredArgs`, `checkObjectOfSchema` and the tables of kinds `*_KINDS` (their keys
      go into the lists `*_KEYS` for `checkModeledKeys`), `checkTabIdOfSchema`, the constant
      `SCHEMA_REFUSES` and its branches, the parts of `checkFilter` that check the form of the arguments of
      `addListener`. What stays in the models are the checks of the state: an id that does not exist
      (`BEHAVIOR-ERRORS.md` §1), and the refusals from the code of the implementation (`ext-*.js`).
    - The version. All the files are of one tag `FIREFOX_<version>_RELEASE` of the repository
      `mozilla-firefox/firefox`. Now it is 160.0, the last release of Firefox as of November 2026, the tag
      `FIREFOX_160_0_RELEASE`; of the same version are `runtime.getBrowserInfo()` and the colors of
      containers of the stub. The version of the schemas is named by the README.
    - The script: `node browser-stub/download-schemas.js 160.0`. The tag is built from the version: the dots
      become `_`. Every file of the list `SCHEMA_FILES` is downloaded from `raw.githubusercontent.com` by
      this tag and goes over the former one. A file that the version does not have (the answer 404) leaves
      the folders. First everything is downloaded: another refusal of the network, or not a single file of
      the version — and nothing is written. The script reads the list from the text of the module and not by
      an import: the module loads the schemas that the script replaces. A list from which not a line is
      read, and a folder of the list that is not in `FOLDERS`, stop the script before the download. The
      script prints which files changed and which the version does not have. A new version of Firefox is a
      run of the script. A file that the version has and the list does not is one line of `SCHEMA_FILES` and
      the same run.
    - `SCHEMA_FILES` has all the files of both folders of Firefox 153.0, 160.0 and 161.0b5: the permissions
      of every namespace are choices of `manifest.OptionalPermission` and the neighbouring types that the
      file of this namespace extends (`$extend`), and without them `permissions.request` would refuse a
      permission that the browser accepts.
    - A file of Firefox can begin with a comment of the license, so the module reads it from the disk and,
      like `readJSON` in `Schemas.sys.mjs`, takes the JSON from the first `[`.

32. **The arguments of the tools of the test are one table.**
    - The tools are what the test itself calls: the methods of `profile`, `profile.addon`, `profile.user`,
      of the object `profile.extension(id)` and of a context. Their arguments are checked by one table
      `TOOL_RULES`: an owner → a tool → its arguments by place. An argument is a name, a form of `FORMS` (a
      check and its words for the text of the error) and whether it may be omitted; an omitted one is
      `undefined` and, of an optional one, `null`. The keys of an object of options are still checked by the
      table of the tool itself (`OPEN_RULES`, `FAIL_RULES`).
    - An object of tools is marked by one function, `withToolRules(owner, object)`: every function of the
      object first checks the arguments by the table, then works. A function without a rule and a rule
      without a function fail the creation of the object: a tool without a description of its input cannot
      be added. The functions of the page of a context (`setTimeout`, `fetch`) are not tools, so a separate
      object of `import` and `close` is marked.
    - Extra arguments are not checked: a tool can be given to `map` and `forEach` as it is
      (`names.map(profile.tab)`).
    - The error names the tool with its arguments and the argument:
      `profile.handle(name, model): "name" is not a name of browser.*: "tabs.captureTabs"`. The check goes
      before the work of the tool, and the profile does not change.
    - The form of the input is in the table, the state is in the tool. What stays in the tools are the
      checks of the state: the add-on is not in the profile (`extensionOf`), the notification is not shown,
      a second model of a name, a second handler of a host or of an address. The hand-made checks of the
      form leave `host`, `network`, `latency`, `fail`, `handle`, `wait` and `context.import`.
      `profile.calls` gets a check of the name.
    - `launch` checks `options` by `LAUNCH_RULES`, as before.
    - In the spec it is the table of the scenario "A tool called with arguments of a wrong form" of the
      requirement "A wrong use of the stub breaks at once", a row per tool that has arguments. The test goes
      by the rows of this table and compares `profile.snapshot()` before and after the call.
    - The border is the same as in decision 31: the form of the input is checked once at the entry, the
      state — in the code that works with it.

33. **What the review of the stub gave.** Every edit stands on a source named above its code in
    [browser-stub.js](/browser-stub/browser-stub.js) and
    [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js); the test of each is in
    [browser-stub.test.js](/browser-stub/browser-stub.test.js). The rules that a test of the add-on relies
    on stand as scenarios in the spec `test-browser`, and their tests are in the blocks of their
    requirements: an event goes to the contexts open at the sending, the manifest of the browser, a refusal
    to a callback, a rejected promise without a handler. The rest are in the section "Beyond the scenarios".
    - The code of a context. The stub runs the code of a context in its asynchronous context of Node
      ([runningContext](/browser-stub/browser-stub.js#L612), `AsyncLocalStorage` of `node:async_hooks`): a
      module at `context.import`, an entry of the clock of its context (a timer, an answer), a listener of
      an event, a listener of a window and of a channel, a callback, a handler of `profile.user.click`. What
      this code started goes in the same context. The handlers of the test (`profile.network`,
      `profile.host`, another add-on) run outside the contexts,
      [answerOfTest](/browser-stub/browser-stub.js#L615).
    - A rejected promise without a handler. Node reports it in the asynchronous context of the code that
      left it: `launch` takes the listeners of `unhandledRejection` of the process to itself
      ([takeUnhandledRejections](/browser-stub/browser-stub.js#L636)), and a rejection of a context goes as
      an event `unhandledrejection` into its window (the HTML standard), and an event that nobody prevented
      — into `context.uncaught` ([onUnhandledRejection](/browser-stub/browser-stub.js#L622)). Node takes the
      context of the code that rejected the promise, so the answer of a call of `browser.*` comes in the
      context of the one who called: a rejection that a page left is its own, and one left by the test is
      the test's. A rejection of the test itself and a rejection of a context closed by the moment when Node
      reports it (the end of the test closes the contexts earlier) go to the former listeners of the
      process, `node:test`: so a rejection is not lost. So `logger.js` (`errorEventHandler`) gets a
      rejection of the page, as in the browser.
    - The receivers of an event, a message and a port are the contexts open at the moment of the sending
      ([emit](/browser-stub/browser-stub.js#L2246), [sendMessage](/browser-stub/browser-stub.js#L2279),
      [runtime.connect](/browser-stub/browser-stub.js#L2680)), as of `BroadcastChannel`. A page opened later
      does not get them: in the browser it had no listener yet then, a page loads for tens of milliseconds,
      and an event on its way takes less than one. The listeners of a context the stub takes at the moment
      of the delivery, as before. The label of the start of the add-on (`run`) became unneeded by this and
      is removed: a context of the former start is closed.
    - A repeated `addListener` of the same function changes nothing, the listener keeps the arguments of the
      first one ([createEventApi](/browser-stub/browser-stub.js#L2122); `ProxyAPIImplementation.addListener`
      in `ExtensionChild.sys.mjs`, `EventManager.addListener` in `ExtensionCommon.sys.mjs`).
    - A callback of an asynchronous method. [checkCall](/browser-stub/browser-stub-schemas.js#L1783) gives
      it separately, `{actuals, callback}`; a call with a callback returns `undefined`, the callback gets
      the answer, and on a refusal — nothing, with `runtime.lastError` for the time of its call
      ([answerByCallback](/browser-stub/browser-stub.js#L1906); `getDescriptor` in `Schemas.sys.mjs`,
      `wrapPromise` and `withLastError` in `ExtensionCommon.sys.mjs`). The callback of `menus.create` now
      has the same [runCallback](/browser-stub/browser-stub.js#L1912).
    - The schema reads an argument object like `ChromeUtils.shallowClone`
      ([extractProperties](/browser-stub/browser-stub-schemas.js#L887)): own enumerable properties with a
      value, a getter is skipped; a `Proxy` is "not modeled".
    - The arguments of an asynchronous call go as a structured clone
      ([callMethod](/browser-stub/browser-stub.js#L1957)). A value that it does not copy (a function inside
      an object) is "not modeled": a page of the API can take it off itself (`onclick` of `menus.update`,
      `child-ext-menus.js`), otherwise the copy refuses. `profile.calls` keeps a copy of the arguments at
      the moment of the call of a synchronous method too
      ([copyAsPassed](/browser-stub/browser-stub.js#L1867): functions as they are).
    - The listeners of one end of a port get one object of the message
      ([createPortEnd](/browser-stub/browser-stub.js#L2392); `Port.recvPortMessage` in
      `ExtensionChild.sys.mjs`); a content script does not get `storage.onChanged` of the area `session`
      (`onChanged` in `parent/ext-storage.js`), it is the `filter` of the event
      ([storage.onChanged](/browser-stub/browser-stub.js#L2902)).
    - The gestures of the user. A closed tab lingers in the strip only with a close animation: a pinned tab,
      with vertical tabs and while three tabs of the window play theirs, has no animation (`removeTab` in
      `Tabbrowser.sys.mjs`, [isCloseAnimated](/browser-stub/browser-stub.js#L5827)); the last tab of a
      native group without the animation and "Delete group" without it are "not modeled". `moveTab` does not
      drop a tab onto the place of a closing one and next to it. `renameGroup` types a name by the
      characters that a reader sees (`Intl.Segmenter`).
    - A group of a window that was brought back is made anew
      ([reopenWindow](/browser-stub/browser-stub.js#L7461)): it is younger than the groups made before the
      return, as it already was in [adoptTabGroup](/browser-stub/browser-stub.js#L7019) and in a restart.
      `windows.create` with an empty list of addresses is "not modeled".
    - The manifest is the one that the browser keeps (`BEHAVIOR-API.md` §5), and it is assembled the same
      way as in Firefox. [parseManifest](/browser-stub/browser-stub.js#L1439) takes the file
      ([readManifestFile](/browser-stub/browser-stub.js#L1433)) and normalizes it by the schema of the type
      `manifest.WebExtensionManifest` ([normalizeManifest](/browser-stub/browser-stub-schemas.js#L1911);
      `_getNormalizedManifest` in `Extension.sys.mjs`, `SchemaRoot.normalize` in `Schemas.sys.mjs`): every
      key of the schema, whole addresses against the root of the add-on, the translation of `__MSG_…__` only
      of strings with `preprocess: "localize"` — the translator is given by the page of the check, like the
      context of Firefox (`Context` in `Schemas.sys.mjs`). Then `parseManifest` repeats the edits of the
      function of the same name of `Extension.sys.mjs` for MV2 on desktop: `applications`, the length of the
      name, `browser_style` by default, `granted_host_permissions`, the permissions not for MV2. For this
      the ported schemas got four postprocessors of the manifest (`Schemas.sys.mjs`, lines 296–373; a
      `background` of a `service_worker` alone is "not modeled": it depends on a setting of the browser) and
      the format of the keys of a command ([validateShortcut](/browser-stub/browser-stub-schemas.js#L189) is
      a port of `ShortcutUtils.validate` from the tag `FIREFOX_160_0_RELEASE`, the copy is in
      `sandbox/browser-stub/firefox/`). `assertSurfaceManifest` checks the keys and the permissions of the
      file: the normalized manifest has all the keys.

34. **What the review of the code gave.** The findings of the review of the code after group 15 in
    `proposal.md`, the tasks of group 16. The test of every edit is in
    [browser-stub.test.js](/browser-stub/browser-stub.test.js); the rules that a test of the add-on relies
    on stand as scenarios in the spec `test-browser`.
    - The order of the checks of a call. [callMethod](/browser-stub/browser-stub.js#L2033) first writes the
      call into the log `profile.calls`, then checks the arguments by the schema of Firefox, then whether
      there is a model, then whether the browser has closed with the last window; an error of any check goes
      into the record of the call. So the schema goes first, as decision 31 requires and as it already was
      in `addListener` ([createEvent](/browser-stub/browser-stub.js#L2240)): a defect of a call of the
      add-on comes as an error of the schema and not as "not modeled". The log holds every call of
      `browser.*`, a call without a model too. The scenario "An argument the schema refuses for a method
      without a model".
    - A disabled add-on. A disabled add-on has no pages, whichever way they are opened: the check is made by
      [openContext](/browser-stub/browser-stub.js#L1714), and a click on the button with a popup and the
      shortcuts of the button and of the sidebar throw through it. `open()` checks the same even before it
      adds a tab of the scene: otherwise the tab would stay in the strip. `enable()` does not begin a new
      start of the add-on: its state is already new after [stopAddon](/browser-stub/browser-stub.js#L2684),
      and while the add-on is disabled nobody touches it.
    - A handler of the test that waits for the clock. A handler of `profile.network`, `profile.host` and of
      another add-on holds the clock while it answers, and a `profile.wait()` inside it would wait for ever.
      [answerOfTest](/browser-stub/browser-stub.js#L635) runs the code of the handler in its own
      `AsyncLocalStorage`, `runningTestHandler`, and [settled](/browser-stub/browser-stub.js#L1274) inside
      it is rejected at once. The add-on can swallow the error that the handler passes on, so it is an error
      of the test: it lies in `profile.mistakes`, and [endProfile](/browser-stub/browser-stub.js#L2568)
      fails the test with this list first, like `profile.notModeled`. The rule is one for any handler of the
      test. The scenario "A handler of the test that waits for the clock".
    - The removal of a notification from the notification center outside Windows. `closeNotification` sent
      `notifications.onClosed` on any OS, and the fact was for Windows only; the README called it the end of
      a notification by the Firefox sources, decision 12 — "not modeled". The round `round-43` on Linux Mint
      gave the log of Windows (R43.11, [BEHAVIOR-NOTIFICATIONS.md](/docs/BEHAVIOR-NOTIFICATIONS.md) §12): on
      Linux the gesture is the same as on Windows, on another OS it throws `NotModeledError`
      (`isLeftAlertMeasured`). The same run showed the showing too: the first notification of an id with an
      icon on Linux is shown after the answer, as on Windows (§2), and `notifications.onShown` comes there;
      the rest on Linux is "not modeled".
    - The test of the stub. The tests of the requirement "An answer and its events come in the recorded
      order" compare the log of each context separately: the browser does not promise the order of the
      delivery of one event to different contexts (decision 7), and
      [BEHAVIOR-STORAGE.md](/docs/BEHAVIOR-STORAGE.md) §6 writes down the order of each context separately.
      The polling of a download in `logDownload` is limited to a thousand turns: a download that does not
      end fails the test and not the whole run.

35. **The other findings of the review of the code.** The tasks of group 17. The behavior of the browser in
    the models does not change: every fact has one place in the code, and a rule that used to rest on the
    order of lines or on the memory of the author is checked by the code.
    - The engine.
      - A handler of `profile.network` is asked by one function,
        [askNetwork](/browser-stub/browser-stub.js#L843): it is called by `fetch`, `XMLHttpRequest` and a
        download. The handler is found by `networkHandlerOf` — the one with the longest beginning of the
        address, without a handler "not modeled"; an answer that is not a `Response` is an error of the test
        in `profile.mistakes`. `XMLHttpRequest` gives `error` also when the body of the answer cannot be
        read.
      - [answerOfTest](/browser-stub/browser-stub.js#L635) holds the clock itself, for any handler of the
        test; the handler of another add-on holds it the same way as `profile.network` and `profile.host`
        (decision 5).
      - The code of a page whose throw goes into `reportError` of its window is run by one
        [runAsPage](/browser-stub/browser-stub.js#L683): the listeners of a window and of a channel,
        `XMLHttpRequest`, timers, callbacks. Each of them enters the context of the page itself and does not
        rely on an entry of the clock around it.
      - [nextRecord](/browser-stub/browser-stub.js#L1211) goes over the list of the clock once.
      - [applyRules](/browser-stub/browser-stub.js#L232) itself checks the names of `needs` and `excludes`;
        there are no hand-made calls of the check after every table.
      - `openContext` throws on a name of `CONTEXT_NAMES` to which the context gave no value: a module will
        not get `undefined` where the browser has the name.
    - Calls and events.
      - How a method is called is taken from the schema of Firefox (decisions 6, 31).
      - The delivery of an event to contexts is made by [dispatch](/browser-stub/browser-stub.js#L2363): it
        gives the outcomes of the listeners, takes an addition to their arguments (`sendResponse` of a
        message), makes a copy per context under `sharedArgs` only. `sendMessage` calls it too.
        [callListeners](/browser-stub/browser-stub.js#L2281) takes a list of pairs to walk over and checks a
        listener by the live list; `ask` gives it one pair.
      - The scheme of a sent event is checked by one [sentSchemeOf](/browser-stub/browser-stub.js#L2333) for
        all the ways: `call.before` and `call.after` of a model, `emit`, `sendMessage`, `ask`. An event
        without a scheme or with an answer of the wrong kind breaks the model at once, at the moment when it
        named it.
      - `profile.latency` throws in the tool itself: the method has no model, or it answers at once.
      - `profile.calls(…).result` is a copy of the answer at the moment of the answer (decision 31).
      - [changePermissions](/browser-stub/browser-stub.js#L3081) itself sends `permissions.onAdded` or
        `permissions.onRemoved` when something has changed: the event cannot be forgotten.
    - The tab strip.
      - `setPinned(tab, isPinned, telling)` changes the state only: the pin, the move, the leaving of the
        group. The events are sent by the caller; `tabs.update` writes the steps in a row, `tabs.group`
        unpins with the same `setPinned`. The order of R46.25 (`BEHAVIOR-TABGROUPS.md` §37) is the former
        one.
      - `adoptTab` takes the group of the tab as an argument, by default the group of the tab at the place
        `toIndex`; a group without tabs is forgotten in
        [forgetGroupIfEmpty](/browser-stub/browser-stub.js#L5345), shared with `setTabGroup`.
        `adoptTabGroup` sets the window of the group after the move of the tabs.
      - `moveTabs` calls `focusWindow`. `activateTab` itself decides whether to name the former active tab:
        it is named when it stands in the same window and is still in the profile.
      - The checks of the strip are a function each: `hasVisibleTabBut`, `isNormalInFocus`, `pinnedCountOf`,
        [checkGroupLeaving](/browser-stub/browser-stub.js#L7141). The gesture `detachTab` checks "a normal
        window in focus" twice, in `checkDragged` and in `checkDetach`: the second is called by the calls
        too, and the second check costs nothing.
      - The delay of a load and the address of the page that began it are given by `tellingOf` (`loadDelay`,
        `originUrl`); the sound "muted by the add-on" is built by `mutedByAddon`. The focus through "no
        window" is [tellFocusByWayOfNone](/browser-stub/browser-stub.js#L5823), one function per measured
        fact.
      - The events of the membership in groups cannot be forgotten: `tellingOf` and `tellingOfUser` keep a
        list of their objects (`call.tellings`, `profile.tellings`), and
        [assertToldAll](/browser-stub/browser-stub.js#L5255) at the end of a call and of a gesture throws on
        an object where unsent events are left.
      - A group made anew is [remakeTabGroup](/browser-stub/browser-stub.js#L5333), the id of a group is
        `tabGroupIdOf` (`ext-browser.js`, `getExtTabGroupIdForInternalTabGroupId`).
      - `moveTabGroup` changes the counter of changes of a window only on a real move.
      - `reopenTab(profile, win, record, telling)` is built like `reopenWindow`: a gesture of the restore of
        a tab will come without a rework.
    - The tools of the test and the gestures.
      - The hand-made checks of the form of the arguments that `TOOL_RULES` makes are gone from the
        gestures; `FORMS` got `color`, `title` and `extensionInfo`. A seeded group is parsed by the table
        `GROUP_SEED_RULES`: a key with a typo and a color that native groups do not have are named in the
        text of the error.
      - A `NotModeledError` thrown to the test names the tool that the test called: `launch`,
        `profile.user`, `profile.restart`, `profile.addon.open`, `profile.addon.contentScript`. It is thrown
        by one function, [notModeledByTool](/browser-stub/browser-stub.js#L5216); the subject of the branch
        stands at the beginning of its text.
      - The tab of a gesture is taken by `userTabOf`, another add-on is put into the profile by
        `addExtension`: both `launch` and `installExtension`.
    - Namespaces.
      - The keys of an object are checked by `checkModeledKeys` in `notifications.create`, `queryDownloads`,
        `downloads.download` too; in the download the flags `incognito` and `allowHttpErrors` are checked
        separately.
      - The checks that the schema already guarantees are gone: the id of `menus.create`, the address of
        `downloads.download`, the id in `bookmarkOf` and `containerOf`, the defaults `= null` of the
        destructuring of arguments.
      - The address of a file of the add-on is decided by one
        [addonFileOf](/browser-stub/browser-stub.js#L922).
      - The delivery of a message of a port is set by a parameter of
        [createPortEnd](/browser-stub/browser-stub.js#L2486): `runtime.connectNative` passes its own, and
        `postMessage` of a port of the host goes through the common check.
    - Doubles: `hasPermission`, `checkLoadURLOf(origin, protocols)`, `isHeard`, `backgroundOf`,
      `clearAlarms`, `isOptionalPermission`, `sessionKeyOf(addon, key)` and `moveMenuItem` through
      `menuItemOf` — one place each. `checkMove` has no parameter `index`, `triggerButton` has no
      `clickInfo`; the commands of the button and of the panel are recognised by `isActionCommand`.
    - The tests of the stub.
      - `throwsNotModeled` requires the text of the branch and checks that the profile recorded exactly one
        error and its text is of the same branch; for a promise — `rejectsNotModeled`.
      - The logs of R46 stand in one place: the old blocks by the Firefox sources are gone, their answers of
        `tabGroups.update` and `tabGroups.move`, `update(groupId, {})`, a move with the window of the group
        and an error of the schema are in the blocks of R46.05 and R46.06.
      - A test reads the tools only: `profile.addon.uuid`, `origin` and `contexts` are named tools,
        `storage.session` — through `profile.snapshot()`, the time of a write — from `profile.calls`, the
        version — from the file of the manifest.
      - A test waits for a state and not for a number of steps where there is a state: the tab that
        `webRequest` holds is closed by the listener itself. The cancel of a download `downloads.cancel` has
        no state — the bytes come on the third trip, the end on the fourth, and the search reads at the
        moment of the call — and the test waits for two trips; the comment names the reason.
      - R9.04 and the close of an opener tab compare the log and the links whole.
      - The common steps are in helpers: `log.call(label, promise)` of `watchStrip` and `logNotifications`
        (the line of the answer, the answer of the call), `log.show(id)` of `logNotifications`, the lines of
        groups `joins`, `leaves`, `gone`, `colored`, `activate` and `point` of `buildScene`, the scene of an
        opener tab `childScene`, `launchEndedByHand`.

36. **The universal stub.** The stub is a browser for the tests of any add-on in Node; STG is the first
    add-on that uses it. Four places tied it to STG, and each is removed by its task of group 19:
    - the add-on under test was always `addon/src`, there was no key of `launch` for another root. Now it is
      named by the query, [ADDON_ROOT](/browser-stub/browser-stub.js#L310) (task 19.2);
    - the names of `browser.*` were a copy of the record of `round-42` for the manifest of STG, without the
      names that STG supposedly does not have (decision 22), and another manifest was not launched by
      `launch`. Now they are given by the rule of Firefox by the schemas (task 19.3);
    - the values of the button and of the sidebar were set by the stub for any add-on, and it fell on a
      manifest without `browser_action`. Now they exist only with a manifest with the key, and a gesture, a
      command and a menu item that would open the button or the sidebar without the key throw (task 19.3);
    - the test of the stub [browser-stub.test.js](/browser-stub/browser-stub.test.js) loads the modules of
      STG (task 19.4).

    The coverage goes from the needs of the add-ons that use the stub, so the developer decided. The first
    of them is STG: the models are written for what it needs; the names of `browser.*` are given by the rule
    of Firefox, below. Everything that STG does not call is "not modeled", and another add-on gets the same
    error with the name of the method. So models written by what STG calls do not count as a tie. If another
    add-on needs what is not there, the stub is extended to the needs of this add-on, without cutting
    anything of what it already covers: neither names, nor models, nor their tests.

    In the stub itself STG is named once, a decision of the developer: the first line of its
    [README](/browser-stub/README.md) says that the stub is self-contained and serves not STG alone ("not
    only STG"). It is nowhere else: neither in the code, nor in the rest of the README, nor in the tests of
    the stub and their data.
    - A model that stands on the years of work of a published add-on is signed
      `(a published add-on relies on it)`.
    - That the tests of STG run in the stub is said by [addon/test/README.md](/addon/test/README.md) and the
      root [README.md](/README.md); there too is the time of the load of the graph of `background.js`.

    The add-on under test is named by the query of the address of the stub, as in
    [listeners.js](/addon/src/js/listeners.js) — a decision of the developer:
    `import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/'`.
    - In the query is what is constant for the whole instance of the stub and is needed by it at its load:
      which add-on. In [launch](/browser-stub/browser-stub.js#L8261) is the state of the browser of one
      profile.
    - The keys of the query are the table `QUERY_RULES` through
      [applyRules](/browser-stub/browser-stub.js#L232): an unknown key throws. `addonRoot` is required and
      has no default: a default `addon/src` would leave a tie to STG.
    - The path `addonRoot` is counted from the folder of the stub: the stub does not know who imported it,
      and a static `import` does not compute a path. Without the key, with a path without `/` at the end and
      with a folder without `manifest.json` the stub throws at its load.
    - One instance of the stub per process. Another query, even `src` instead of `src/`, is a second
      instance of the module: a second `registerHooks` and the same numbers of contexts, the loader would
      confuse the roots. The second instance throws at its load. `node --test` runs every test file in its
      own process: one test file is one add-on under test.
    - From the folder of the add-on the stub reads `manifest.json`, `_locales`, the files of the modules and
      the files that a page takes through `fetch`. The facts of the browser — the schemas of Firefox and the
      models — lie in `browser-stub/`.

    The test of the stub is self-contained, a decision of the developer: it does not load the modules of STG
    and takes no files of `addon/` and `test-addon/`. Next to it are small add-ons of the test's own: a
    manifest, `_locales`, modules and pages that the scenarios need. The test that checks that the stub
    covers STG (the whole [background.js](/addon/src/background.js), the real modules on the models) lies in
    `addon/test/`.
    - An add-on of the test lies in `browser-stub/fixtures/<name>/`, its tests in
      `browser-stub/<name>.test.js`: one test file is one add-on under test. A new add-on of the test is a
      new folder and a new file, the former ones are not renamed.
    - The exception is an add-on that is needed for the sake of one start of `launch`: a manifest that the
      browser does not install, or a folder `_locales` without locales. It has no test file of its own: the
      main test runs it in a separate process of Node and looks at how the start ended (decision 37).
    - [fixtures/plain-addon/](/browser-stub/fixtures/plain-addon/manifest.json) and
      [plain-addon.test.js](/browser-stub/plain-addon.test.js) are a manifest like that of a plugin:
      `notifications`, `alarms`, `storage` and `commands`, without `browser_action` (task 19.3).
    - `fixtures/sample-addon/` is the add-on of the main test,
      [browser-stub.test.js](/browser-stub/browser-stub.test.js) (task 19.4).

    The stub is separate from all the add-ons and from the harness, a decision of the developer. What the
    browser does it takes from the Firefox sources and from MDN. `test-addon` is needed only for what the
    sources definitely do not say or what cannot be determined by them. So it is said at the beginning of
    the [README](/browser-stub/README.md) of the stub.

    The names of `browser.*` of a context the stub takes from the schemas of Firefox by the rule of Firefox
    itself, a decision of the developer:
    - a name is set when its entry fits the version of the manifest, the kind of the context is allowed by
      it and the add-on has one of its permissions (`InjectionEntry` and `Namespace.injectInto` in
      `Schemas.sys.mjs`);
    - an entry without `allowedContexts` of its own takes `defaultContexts` of its namespace; a content
      script gets only the entries with `content` (`shouldInject` in `ExtensionChild.sys.mjs`);
    - the permission `manifest:<key>` exists when the manifest has this key (`hasPermission` in
      `Extension.sys.mjs`);
    - the object of a namespace exists when the namespace has a key of this version of the manifest, even
      one that the page does not read: `browser.events`, a namespace of types alone, is an empty object
      (`Namespace.getDescriptor`); `manifest` has an empty list of permissions, and its object does not
      exist;
    - an enum of the schema (`tabs.TabStatus`) is set as an object of values, a constant
      (`windows.WINDOW_ID_NONE`) as a value; a property that is not a constant — as a value of the
      implementation: `runtime.id`, `runtime.lastError`, `extension.lastError`,
      `extension.inIncognitoContext`, and another such property throws `NotModeledError` when read;
    - a grant and a removal of a permission set and take away the names in all the open contexts of the
      add-on, in content scripts too (`permissionsChanged` in `Schemas.sys.mjs`; `BEHAVIOR-API.md` §6, §7);
      a function taken before the removal refuses also after the permission has come back: `browser` gets a
      new one (`InjectionEntry.revoke`).

    The rule lives in [browser-stub-schemas.js](/browser-stub/browser-stub-schemas.js), a decision of the
    developer: it is a port of the same `Schemas.sys.mjs`, and the tree of the schemas already lies in the
    module. The module keeps `permissions`, `allowedContexts` and `defaultContexts` of namespaces and
    entries; [addNamespace](/browser-stub/browser-stub-schemas.js#L1948) walks the tree, `namesOf(page)`
    gives the names of a context through the same `page` as
    [checkCall](/browser-stub/browser-stub-schemas.js#L2019) has, with `envType` (decision 31). `kindOf` and
    `valueOf` replaced `hasEntry`. In [browser-stub.js](/browser-stub/browser-stub.js)
    [hasPermission](/browser-stub/browser-stub.js#L2968) understands `manifest:<key>`, `browser` of a
    context is built by these names, a grant and a removal of a permission are the difference of the names
    before and after.

    There is no comparison with the record of `round-42` in the stub. Where the browser differs from the
    sources, it is a fact, a `§` in `docs/BEHAVIOR-*.md` with a test in the test of the stub. The port was
    compared once, by the probe `sandbox/browser-stub/check-names.mjs`: for the manifest of the harness the
    rule gives exactly the names of `round-42`. For STG it also gives `browser.test` and
    `browser.experiments`: they have no permissions, and the trimming of decision 22 removed them in vain.

    The rule of [CLAUDE.md](/CLAUDE.md) about a universal module concerns the stub too, a decision of the
    developer: its promises hold for any add-on, and the section names it when it is ready (task 19.5).

    The [README](/browser-stub/README.md) of the stub and [CLAUDE.md](/CLAUDE.md) say about the stub what it
    is: that it is universal they say when all the ties are removed (task 19.5).

37. **What the honest tests gave.** The tasks of group 20. The test of the stub is extended with tests
    thought up by the contract — the [README](/browser-stub/README.md) and the facts of `docs/BEHAVIOR-*.md`
    — without reading the stub. There are 346 of them:
    - eleven blocks `describe` by areas in [browser-stub.test.js](/browser-stub/browser-stub.test.js);
    - five tests in [plain-addon.test.js](/browser-stub/plain-addon.test.js);
    - the new [bare-addon.test.js](/browser-stub/bare-addon.test.js) with the add-on
      [fixtures/bare-addon/](/browser-stub/fixtures/bare-addon/manifest.json): a manifest without
      `default_locale`, without permissions, without commands, without a button.

    Eighteen tests failed. The edits below stand on a source named above their code.

    The stub differed from a fact or from the Firefox sources:
    - the page of a removed tab ended before the removal was told about, and its messages from `unload` came
      before `tabs.onRemoved`. Now the page is closed by an entry of the clock after the telling:
      [forgetTab](/browser-stub/browser-stub.js#L5905), `BEHAVIOR-LIFECYCLE.md` §9, R41.01;
    - `tabs.sendMessage` to a tab that does not exist refused with the text `Invalid tab ID`. Now the
      refusal is the same as "nobody listens": [tabs.sendMessage](/browser-stub/browser-stub.js#L6893),
      `ExtensionParent.sys.mjs`, `getTopBrowsingContextId`;
    - `fetch` with a `Request` object was read as a path of a file of the add-on:
      [createFetch](/browser-stub/browser-stub.js#L750);
    - `launch(t, 5)` silently accepted the number. Now `launch` checks its arguments like any tool:
      [LAUNCH_ARGS](/browser-stub/browser-stub.js#L8307);
    - `BroadcastChannel` of a content script heard the channels of the add-on. Now `localStorage` and the
      channels of a content script are its own, as of the page in which it works:
      [pageStoreOf](/browser-stub/browser-stub.js#L1579);
    - on Linux a gesture acted on a notification before its showing, and `notifications.clear` before the
      showing silently cancelled the showing (the findings of the review of groups 16 and 17):
      [isAlertAhead](/browser-stub/browser-stub.js#L3271),
      [assertListedAlertShown](/browser-stub/browser-stub.js#L3275),
      [notifications.clear](/browser-stub/browser-stub.js#L3373);
    - an add-on without `default_locale` failed `launch`:
      [listLocales](/browser-stub/browser-stub.js#L2869). A manifest without `permissions`, without
      `commands` and without a button failed `launch`, `profile.user.pressCommand` and `profile.addon.open`.
      A manifest that the browser does not install — a folder of a locale in `_locales` without
      `default_locale`, and a `default_locale` without its folder — `launch` rejects with the reason. A
      locale is a folder: a file in `_locales` does not count as a locale (`Extension.sys.mjs`,
      `_promiseLocaleMap`, `initLocale`, `initAllLocales`).

    The stub answered silently where there was no model:
    - a page of the add-on in a tab of a container behaved as an ordinary one. Now it has `localStorage` and
      the channels of its container, and `runtime.getBackgroundPage()` gives `null`:
      [pageStoreOf](/browser-stub/browser-stub.js#L1579), `BEHAVIOR-CREATE-TABS.md` §19. This `localStorage`
      is seen in `profile.snapshot()` and goes away together with the container:
      [contextualIdentities.remove](/browser-stub/browser-stub.js#L4223),
      `ContextualIdentityService.sys.mjs`. What a page open at that moment reads is not measured; the stub
      gives it an empty storage;
    - a tab gave `url`, `title` and `favIconUrl` to any add-on. Now only to an add-on with the permission
      `tabs`, with a right to the host of this address, and to any add-on about its own pages:
      [hasPagePermission](/browser-stub/browser-stub.js#L5494),
      [toTab](/browser-stub/browser-stub.js#L5508); `ext-tabs-base.js`, `ext-tabs.js`. After the tab go all
      who tell about a page:
      - `tabs.onUpdated` does not tell about a change of these keys, `tabs.query` by `url` does not find
        such a tab: [tabs.onUpdated](/browser-stub/browser-stub.js#L5200);
      - a window does not name `title` when the add-on does not read its active tab:
        [toWindow](/browser-stub/browser-stub.js#L5544), `WindowBase.title`;
      - a closed tab of `sessions.getRecentlyClosed` is without the three keys:
        [toSessionTab](/browser-stub/browser-stub.js#L7525), `convertFromSessionStoreClosedData`;
      - a right to a host takes an address by the scheme and the host, it does not look at the path, and
        `<all_urls>` — only addresses of the schemes `http`, `https`, `ws`, `wss`, `file`, `ftp`, `data`:
        [matcherOf](/browser-stub/browser-stub.js#L7839), `Extension.sys.mjs` (`ignorePath`),
        `MatchPattern.cpp` (`PermittedSchemes`);
      - `profile.snapshot()` is the state of the profile and not what the add-on reads: a tab and a window
        in it are whole ([snapshot](/browser-stub/browser-stub.js#L8877)).

      `activeTab` without `tabs` and a right to a host of another kind are "not modeled" in `launch`. A
      grant of an optional right to a host and of an optional `activeTab` is "not modeled" on all three
      paths, in `launch`, of the user and in `permissions.request`:
      [checkGrantModeled](/browser-stub/browser-stub.js#L3058);
    - `location.assign`, `replace`, `reload` and an assignment of an address or of its part —
      `location.href`, `location.hash`, `window.location` — are "not modeled":
      [createLocation](/browser-stub/browser-stub.js#L626). `BEHAVIOR-CREATE-TABS.md` §22 measured where the
      tab ends up, and the fact has no events of such a load;
    - a value that the structured clone does not copy gave `NotModeledError` in a call and `DataCloneError`
      in a message of a port. Now the outcome is one, `NotModeledError`:
      [copyForBrowser](/browser-stub/browser-stub.js#L1877);
    - the commands of the button and of the sidebar when a window that is not a normal one is in focus are
      "not modeled" of the gesture: [pressCommand](/browser-stub/browser-stub.js#L8516);
    - a manifest without `browser_specific_settings.gecko.id` is "not modeled" in `launch`.

    The contract and the stub said different things, brought to one:
    - a throw in a handler of `profile.user.click` is an error of the window of the context
      (`context.uncaught`) and not of the gesture: the handler is code of the page
      ([click](/browser-stub/browser-stub.js#L8456));
    - the keys `answer` and `errorCopy` of an event scheme are keys of the models of the stub itself. A
      model of the test sends events through `call.before` and `call.after`, and these do not take the
      answer of the listeners, so `profile.handle` with the key `answer` throws;
    - `fetch` takes a `Request` only with a whole address: `Request` of a page is a class of Node, it does
      not read an address relative to the page;
    - the texts of the errors of the tools of the add-on name the tool whole: `profile.addon.open(…)`,
      `profile.addon.reload()`.

    The findings of the review of groups 16 and 17 that have no test:
    - a stop of the add-on tells about the closed tabs with its own object
      ([tellingAtOnce](/browser-stub/browser-stub.js#L5254)) and checks it at its end
      ([assertToldAll](/browser-stub/browser-stub.js#L5270)); "not modeled" of this step names
      `the stop of the add-on` ([stopAddon](/browser-stub/browser-stub.js#L2623));
    - [download-schemas.js](/browser-stub/download-schemas.js) compares the number of the lines of
      `SCHEMA_FILES` with the number of the read ones: a line of another form stops the script before the
      download.

    A test does not reach three branches without an edit of the stub:
    - a name of `CONTEXT_NAMES` without a value in the context;
    - an event without an answer sent through `sendMessage` or `ask`
      ([sentSchemeOf](/browser-stub/browser-stub.js#L2272));
    - an event of a group that a model of the stub itself left unsent.

    These are checks of errors of the stub itself: the first works at the opening of any context, the second
    and the third — in the very first run of the test after a wrong edit.

    The [README](/browser-stub/README.md) is extended where it was silent or spoke imprecisely, and the stub
    was right: that the opening of a context does not run the code of the add-on, the address of the
    background, the values of `navigator.platform`, the kind of the error of an argument and of a key of
    options, what `profile.settled()` does not wait for, the adding up of the keys of a duration, the
    contract of the timers, that `error` of a record of a call is the error itself, the address in
    `Illegal URL`, `import.meta.url`, an absent file of `fetch`, an empty query of `downloads.search`, the
    clarifications of the list "not modeled".

    How the tests are thought up: the agent of an area reads only the README, the test, the facts and the
    Firefox sources and lists what the test does not check; a second agent, which does not read the stub
    either, writes the tests of the accepted proposals and leaves red a test where the stub differs from the
    contract. The working files are `sandbox/browser-stub/honest-tests/`.

    The edits of the stub were read by one more agent, by the diff and the Firefox sources. By its findings,
    checked against the sources, what is said above was done about a window, a closed tab, the path of a
    right to a host, the schemes of `<all_urls>`, the snapshot, a grant of optional rights, the parts of
    `location`, the storage of a container and a manifest without `default_locale`. Their tests are in
    [browser-stub.test.js](/browser-stub/browser-stub.test.js) and in two new files with add-ons of their
    own:
    - [host-addon.test.js](/browser-stub/host-addon.test.js),
      [fixtures/host-addon/](/browser-stub/fixtures/host-addon/manifest.json): a right to one host and
      `sessions`, without `tabs`;
    - [all-urls-addon.test.js](/browser-stub/all-urls-addon.test.js),
      [fixtures/all-urls-addon/](/browser-stub/fixtures/all-urls-addon/manifest.json): `<all_urls>` without
      `tabs`, an optional right to a host and `activeTab`.

    Two add-ons that the browser does not install — `fixtures/no-default-locale-addon/` and
    `fixtures/no-locales-folder-addon/` — and the add-on `fixtures/empty-locales-addon/`, whose `_locales`
    holds only a file, are run by the test of the stub in a separate process of Node.

    After these edits an agent read the diff a second time. It found one thing: `listLocales` counted a file
    as a locale too. Fixed.

    The tests after the red run are cleaned (task 20.6):
    - the helpers of a scene are brought to one: [launchScene](/browser-stub/browser-stub.test.js#L199)
      builds a scene by the windows of `launch`, `buildScene` — by a line of a state from the docs;
    - the patterns of the errors "not modeled" name the branch and not a word of the name of the method;
    - the notes about what the README did not say are removed: the phrase is added to the README or replaced
      by a reference to the source.

## Risks / Trade-offs

- [A file of several thousand lines] → the parts in the order of decision 1, a block per namespace, a scheme
  per method. It can be split into files later without a change of the contract: there is one export.
- [The stub lags behind the browser after a new version of Firefox] → every model is signed with a `§`, the
  test of the stub repeats the table of the `§`. A round was rerun and gave something else — the edit goes
  along the chain of decision 18.
- [A test passed on the stub, and the behavior in the browser is different] → this can be only in a model
  "by the contract of the API". The table of the README names such methods. The check in the browser by the
  tasks of the changes stays.
- [A model of `profile.handle` invents the browser] → the README: it is a fixture of the test, and a fact of
  the browser goes into `test-addon`. A test that for the sake of passing gives a model to a method of the
  tab strip is a reason to measure the fact.
- [Every context loads its own graph of modules] → for `settings.js` it is milliseconds, for the whole
  `background.js` about 80 ms (Open Questions 3).
- [The engine is V8, not SpiderMonkey] → the stack and the fields of an error that the code of the add-on
  created are not compared in tests. The refusals of the stub itself carry the fields of
  `BEHAVIOR-ERRORS.md` §1.
- [`module.registerHooks` and the class `Storage` in Node can change] → the minimum version of Node is
  written in the README. The test of the stub first checks the load of a module and `localStorage`.
- [Real asynchrony in the test itself does not hold the clock] → the README: wait through the profile only.
- [A chain of timers without an end] → the limit of steps and an error with a list, decision 5.
- [Firefox changes the structure of the schemas: a new keyword or format] → the module throws at its load,
  and the port is extended by `Schemas.sys.mjs` of the same version (decision 31).
- [The harness `test-addon` gets a button and a sidebar] → `open_at_install: false`, the other rounds do not
  touch them. The line of the README of the harness about R31.01 is corrected.

## Open Questions

Every question is closed by a measurement, it stands as the first task of its group. A model is not written
before the measurement. The names of `browser.*`, the events of `storage.session` and `storage.sync` and
`storage.session` on a reload are already measured, their facts are in decision 22.

1. Removed: a dynamic `import()` needs no holding, the probe and the conclusion are in decision 5.
2. Removed: the sequence of `tabs.onUpdated` on a load is recorded, the paragraphs are in decision 20.
3. Removed: the whole graph of `background.js` loads into one context in about 80 ms of real time on Node
   26.13 (task 14.1), the number is in [addon/test/README.md](/addon/test/README.md). Its start in a profile
   with one window meets nothing "not modeled": the only such branch, `tabs.query` by a pattern of an
   address of a page of the add-on, got a model by the published version (`restoreOldExtensionUrls`).
