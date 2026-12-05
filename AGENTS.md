# Simple Tab Groups

**Simple Tab Groups (STG)** is a Firefox extension: create, edit and quickly switch groups of tabs.
The features, the plugins, the build and the commands — `README.md`; for the Mozilla reviewers —
`addon/README.md`.

This file says what the project is, where things lie and by what rules work is done here. The
details are in the documentation and in the code. There are no method names and no exact details
here, so that an edit of the code does not touch this file.

## What lies where

```txt
addon/src/           the sources of the add-on: the background, the pages (popup, options, manage, help), the content script (web), the modules (js), the locales
addon/test/          the tests of the add-on's modules in Node, run by `npm run test` in the root
addon/debug-viewer/  the viewer of the users' logs, changed together with the logger
addon/dist*/         the build output, not in git
browser-stub/        a universal stub of the browser for tests in Node
test-addon/          the add-on for the tests of the real browser's behavior
docs/                the documentation
openspec/            the specs and the changes; the rules — `openspec/config.yaml`
plugins/             the companion plugins, separate small add-ons
host/                a Windows program that writes backups into any folder; has its own `CLAUDE.md`
sandbox/             temporary files of the assistant, not in git
translate/           not used, do not touch
```

A folder with a `README.md` of its own is described there.

The logic is plain JS, ES modules. The interface is Vue 2 from a local copy, no CDN (an AMO
requirement). The build is Webpack. The minimum Firefox version is in the manifest, Firefox-only
APIs are used freely. The add-on is on MV2, MV3 is ahead: new code is written with its traits in
mind.

## Documentation

- `docs/DESIGN-*.md` — how the add-on is built, a file per area: groups and windows, sub-groups,
  queues, events, the cache, addresses, messages, the logger, the cloud and so on.
- `docs/BEHAVIOR-*.md` — facts of the browser, measured by tests. The code cites them by `§`.
  `BEHAVIOR-NOTATION.md` — how a fact and a test are written, read before writing one.
- `openspec/specs/<capability>/spec.md` — what an area of the add-on promises: its requirements and
  their scenarios.

What to read at the start of every session, in full:

1. Always — `DESIGN-QUEUES`, `DESIGN-EVENTS`, `DESIGN-PARAMS`, `DESIGN-CACHE`: almost any edit
   touches them.
2. The docs of the task's area and of the adjacent areas, and the code they speak of.
3. The specs of the task's area and of the adjacent areas: what that code promises.
4. The facts of the browser this code relies on.

An agent launched for a task reads the same.

How the documentation is kept:

- **The documentation always matches the code. Edit the code — edit the doc in the same pass.**
  What matters is written in: a mechanism, an invariant, a contract between modules. Trivia is not.
- The code explains nothing, the doc does. A comment is a short label, "what this piece does", with
  a link to the doc. A couple of lines of "why" — only for a bug of the browser or a behavior that
  is not obvious.
- A doc names modules, methods and the keys that matter, but no local variables and no line numbers.
- Nothing unverified: about the browser — with a link to a fact, about the code — after reading the
  code.
- **The current state only. How it used to be is in git, not in the code and not in the docs.**

## Principles of the add-on

- **The add-on is one whole.** An edit in one place does not break another that relies on it. The
  result of a user action is explained by the rules of the add-on, not by the route it came by.
- **A group is one contiguous block of tabs.** Every operation keeps it. A loaded and an unloaded
  group behave the same, the options of the group set the state of its tabs.
- **Pinned tabs are outside the logic**, the private mode is not supported, the add-on works in
  normal windows only.
- **Sub-groups** are Firefox's own tab groups inside a group of STG.
- **The link of a tab to its opener** (`openerTabId`) is only carried by STG: never invented, never
  broken (`BEHAVIOR-OPENER.md`).
- **The address of an extension page** is kept inside the add-on by the id of the extension, not by
  the browser's uuid.
- **Events:** the add-on mutes its own actions and mirrors the user's by its own rules. The snapshot
  in a handler may be older than reality. The add-on obeys other add-ons, it does not fight them.
- **Trust:** only a sender from the add-on itself runs a module by name. The content script works in
  foreign pages and passes on nothing it got from the page.
- **Load:** there can be more than 1500 tabs. No extra passes over the tabs and no extra API calls;
  where the snapshot at hand is enough, the tabs are not read again.
- **Foreign data:** the add-on does not defend itself against data the user corrupted. But it never
  corrupts correct data itself.
- **The entry of data:** foreign data is checked where it enters the add-on; from there on modules
  trust its shape and do not check it again.

These decisions are deliberate and are not changed in passing.

## How to solve a task

- **The analysis first:** why it happens, which flows and events take part, what the user will see
  in the popup, in the tab strip, in the groups.
- **Fix the cause, not the symptom.** A whitelist, an extra check, a prop next to the old mechanism
  is a sign that the cause is one level up. State in one sentence what the mechanism must do, and
  rebuild it to that sentence. The right solution simplifies the code and removes a whole class of
  problems.
- **The logic is fundamentally bad** — do not patch it, stop and propose a rework.
- **A task becomes a part of the add-on:** the module that owns the area takes the new case, with no
  separate path around it.
- **All or nothing:** a new convention or mechanism is applied everywhere at once — the code, the
  tests, the docs.
- **The formats are one:** the same data, messages and events have one shape in all modules.
- **A refactoring** makes it better, more stable, clearer than it was.
- A contradiction between parts of the add-on is reported to the developer.

## Code

- Modern ECMAScript, `using` and `Map.prototype.getOrInsert()` included. Old code is not rewritten
  for the sake of style.
- Names are simple and say what is inside; the name of a method names the action and is clear
  without context. A constant is named by what it holds.
- One `const` / `let` — one variable.
- No duplication: what is common goes into one place. An export nobody calls is removed, except in
  universal modules.
- A call is convenient for the caller: for one item and for a batch.
- An action that cannot be done in parts lives in one method, with no convenient way around it.
- Methods that are the inverse of each other are symmetric: paired names, the same arguments, the
  same shape of the result.
- A step of a long function that stands apart goes into a bare block `{ … }` with a label above it,
  where that helps reading.
- **A developer's mistake breaks loudly:** a method checks its arguments and their relation to each
  other at its top and throws, it does not log and go on.
- A workaround of a bug carries the link to the bug itself in every place, for the browser —
  `// BUG <the Bugzilla address>`. The tags of work to do: `BUG`, `HACK`, `FIXME`, `TODO`, `[ ]`,
  `[x]`.

## Modules

- The logic of a module lives in the module. It hides the quirks of what it wraps: only what
  happened gets out — by the name of an event, its fields, the return value.
- Browser events are subscribed to only through `listeners.js`.
- Data that is read, changed and written back (the array of groups, for example) is changed only by
  the module that owns it: one change at a time, through a queue of its own. Otherwise two flows
  overwrite each other's changes. The rest of the code calls the functions of the owner, the queue
  itself is out of its reach (`DESIGN-QUEUES.md`).
- Flags along a chain of calls travel in the `params` object; a new key goes into its dictionary
  first.
- A lookup over data is built once by the owner of the data and then travels as an argument (`Map`,
  `Set`).
- An event of a module is named by what happened (`added`, `updated.group`) or by the stage of a
  process (`start.sync`). One name — the same fields (`DESIGN-MESSAGES.md`).

**Universal modules** — those shared with the plugins and the browser stub — keep their promise for
any add-on, not for STG alone. An edit is weighed against every permitted use.

**Modules shared with the plugins** lie as copies in `plugins/modules/`. Only the developer copies
them there; the assistant does not touch the copies and reports a change of a shared module. The
minimum Firefox of the plugins is lower than the add-on's: no `using` in these modules. More —
`DESIGN-LISTENERS.md`.

## Log

- `error` — a defect of the add-on or an unexpected refusal, it goes into the user's saved errors.
  `warn` — an expected refusal, the code goes on after it. What is thrown is `error`.
- One cause — one record, where it happened. An error object is passed whole, not as text.
- User data (titles, addresses, file names) — only in the form the debug page anonymizes: never as a
  bare argument and never inside a sentence.
- The viewer must show the logs of every version of the add-on: old things are never removed from
  it.

More — `DESIGN-LOGGER.md`.

## Browser behavior — facts only

Nothing is invented, "most likely" and "usually" are not accepted. No fact — prepare a test in
`test-addon/`: it builds the scene itself, acts and prints the result, the developer runs it. What
is verified is written into `BEHAVIOR-*.md`, and the expectation into the test, in one pass.

No new test is needed when a refactoring keeps a dependency that was already there, or when the
published version has relied on the fact for years (with a note saying so).

## Data format and migrations

The data of the add-on — its version, the groups and every setting — holds every key of its format
wherever it lies: in the storage, in a backup and in the cloud, where only the local-only settings
are absent. A key is added, changed or removed only by a migration entry, and no default is put in
place of a key at a read. So a new key needs a new major, and a version without a migration is not a
major.

Changing the data format — compare the major of the manifest with the published version:

```bash
curl -s https://addons.mozilla.org/api/v5/addons/addon/simple-tab-groups/ | jq -r ".current_version.version"
```

- The major of the manifest is above — the format is not frozen yet, changes go into the current
  migration entry.
- The majors are equal — a new major and a new entry are needed. Published entries are never edited.

A migration takes every previous state of the add-on's data into account. How the data and its
migration are built — `docs/DESIGN-DATA.md`.

## Locales

- The assistant translates at the developer's request.
- `en` is the reference: the order of the keys and the `description` are the same in every locale,
  `description` is in English.
- A new, changed, renamed or removed key — in every locale at once.
- A regional locale holds only its differences from the base one; when there is no base one, it is
  complete.

## Done means

1. The contract of a function changed (the name, the arguments, the result) — every use is found and
   reread.
2. The behavior inside changed — everyone who calls it and everything it calls is reread, the queues
   included.
3. The result is reread, not the diff: the functions whole, the imports and the exports. No
   leftovers of the old, the same logic is brought into one place.
4. The syntax and the editor diagnostics are checked after the last edit of the file.
5. A doubt is settled by reading the code or the doc, not by reasoning.
6. The docs and the tests match the code.
