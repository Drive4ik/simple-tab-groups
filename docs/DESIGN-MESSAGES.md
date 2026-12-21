# Messages — whom the background trusts

Who may ask the background to run a module by name, what the content script is allowed to send,
how a page talks to the background through its port, and the events of the modules: who raises
them, how they are named and what a handler gets (§6). The code is `addon/src/background.js`
(`isStgSender`), `addon/src/js/messages.js` and `addon/src/web/content-script.js`, for the events
`addon/src/js/broadcast.js` and `channel-utils.js`; the browser facts are
`BEHAVIOR-CREATE-TABS.md` §56 and §63.

## 1. The own sender

The own sender is `isStgSender` in `background.js`: the background itself, or a message with our
`sender.id`. That covers a page of the add-on and the content script (`web/content-script.js`):
its `id` is ours too (§56). Only for the own sender does the background run a module by name
(`INTERNAL_MODULES`, `Messages.sendMessageModule`). Another extension gets none of that, and
when a group is removed at its request the user gets a notification.

## 2. The content script runs inside foreign pages

- It sends to the background only what it got from the background or from `storage`, and only an
  `action` and a `groupId`: a hotkey from its own list and the action of the groups popup.
  Nothing from the page — neither a `window` `message` nor data from the DOM — goes into a
  message to the background: any frame of the page can `postMessage` the window.
- It takes a key press and a click from the user only (`event.isTrusted`): an event made by a
  script of the page starts no hotkey and picks no group in the popup.

The background asks the user through the content script of the active tab of the window in
focus: `Tabs.prompt` — a text (`show-prompt`), answered in the reply, `null` when the user
cancelled or a dialog is already open; `Tabs.showGroupsPopup` — a choice of a group
(`show-groups-popup`), answered later by a new message with the action of the popup and the
`groupId`. A tab that cannot take the content script (`DESIGN-URLS.md` §5), or one that does not
answer — no content script in it yet — shows no dialog: the user gets the notification with the
link to the doc, unless `showNotification` is off, and the caller gets its text as `error`.
`Groups.addByUser` creates a group that way while `alwaysAskNewGroupName` is on, and answers
`{group}` or `{error}`: a cancelled dialog creates nothing, a tab that cannot ask gets the group
under the proposed name and the notification, without a normal window in focus nothing is
created; with the option off the group gets the default name, the proposal is not used. The
menus and the actions do nothing more on an `error`.

## 3. The port of a page

A page of the add-on talks to the background through a port, `Messages.connectToBackground`,
opened by the module that needs it (`logger.js`, `global.mixin.js`, `stg-debug.js`,
`wait-background.js`). `sendMessage` and `sendMessageModule` wait for the reply: the message
carries a `postId`, and the background answers it with the result or the error
(`createListenerOnConnectedBackground`), two minutes at most. `postMessage` waits for nothing:
the message carries no `postId`, the background sends nothing back, and an error of such a
message goes into the log of the background only. The log lines of a page (`save-log`) go that
way. A port opened while the background
is still loading its modules waits in `listeners.js` and is handed to the handler once it is added
(`DESIGN-LISTENERS.md` §2); what the page posted into it before that is lost, and a port whose page
left before that never reports its disconnect — a `postMessage` into it throws
(`BEHAVIOR-CREATE-TABS.md` §63), so `sendMessageFromBackground` takes the throw as the disconnect
and forgets the port.

The size of a message is not a limit for the add-on. Read from the Firefox sources, not measured: a
message of a port travels as a structured clone, a clone over 64 KB goes through shared memory and
not inside the IPC message (`ipc_message_utils.h`, `kMessageBufferShmemThreshold`), inline only
when the shared memory could not be made, and then a message of 256 MiB or more closes the
channel with an error (`ipc_channel.h`, `kMaximumMessageSize`); one clone over 4 GB is refused
(`SerializedStructuredCloneBuffer.cpp`). So the whole log of the background, up to 10000 records,
reaches the debug page by its port (`DESIGN-LOGGER.md` §5); the price is the copies on the way,
seen only as the time of saving the file.

## 4. External extensions

The plugins and the other extensions the add-on talks to are `Constants.EXTENSIONS_WHITE_LIST`,
two lists of actions per extension; the code is `addon/src/js/external.js`.

- `getActions` — what the extension may ask of the background. `onMessageExternal`
  (`background.js`) takes `ignore-ext-for-reopen-container` from any sender, refuses everything
  while the background is not inited, checks the rest by `External.isAllowedRequest` — the
  refusal carries the rules of the sender — and hands the request to `onBackgroundMessage`.
- `postActions` — what the background posts to the extension. `External.send(action, data)` goes
  to every enabled extension of the list whose `postActions` name the action; nothing goes out
  before the add-on is inited, the plugins take `i-am-back` as the start, sent by `init` right
  after the pages get theirs. The events of the `groups` channel go out that way as
  `group-added`, `group-updated` (only for a change of a key the extensions show,
  `EXTERNAL_GROUP_UPDATE_KEYS`), `group-removed`, `group-loaded` and `group-unloaded`, the group
  mapped by `Groups.mapForExternalExtension`; the subscription lives with the other events of the
  background (`addEvents` / `removeEvents`).
- `Messages.sendExternalMessage(id, message)` is the call of one extension with an answer, past
  the white list: the migration asks the notes plugin for its backup and gives it back.

## 5. The answer to an action

`onBackgroundMessage` answers an action — of an own page, of a command, of an external
extension — in one shape: `{ok: true}` with the data of the action next to it, or
`{ok: false, error}` with the text of the refusal. Never both, never neither: an error thrown
inside becomes `{ok: false, error}` with its text, and a module that refused with a bare `false`
(`Groups.apply`, `Groups.applyByHistory`, `Groups.unload`, `Bookmarks.removeGroup`: a warn, and a
notification where the module had something to tell the user) gets the text
`the action "…" was not done` after the switch. The plugins show `error` as a notification when
`ok` is false, so the string is what the user sees. A failed assert at the end marks a branch
that broke the shape. A module called by name (`INTERNAL_MODULES`, §1) answers differently: with
the value of the method, and its error rejects the promise of the sender.

## 6. The events of the modules

A module raises events of its own for its subscribers. `on(actions, handler, prefs)` of the module
subscribes a function to one event or to several and gives back the function that unsubscribes
it; `off(handler, actions)` unsubscribes too. The handler is called with the message of the event.
The same function subscribed to the same event twice is one handler: the second call adds nothing,
and its prefs are not applied.

### Who raises

The list of the handlers, `on`, `off` and the dispatch are built in one place, `createEmitter` of
`channel-utils.js`; a module that raises events takes one for itself.

A channel is `broadcast.js`. The query of the import names it (`broadcast.js?channel=groups`),
and every distinct name is a `BroadcastChannel` of that name with the handlers of its context
(`DESIGN-MODULES.md` §1). An event sent on a channel reaches the handlers of every open context
of the add-on; the sender's own context gets it too, unless the sender leaves itself out, as the
channels of tabs and windows do. The channels and their events:

- `stg`, the main channel, the one of an import without a query — what belongs to no module of its
  own: `show-error-notification`, a document asks the background for the notification of an error
  (`DESIGN-LOGGER.md` §3); `add-restore-tab-on-removed-window {tabId}`, `tabs.js` tells `windows.js`
  of a tab that closes with its window;
- `groups` — `added {group, windowId}`, `updated {groupId, changeInfo}`,
  `removed {groupId, windowId}`, `loaded {groupId, windowId, addTabs}`,
  `unloaded {groupId, windowId}`, `updated.all`,
  `updated.needBlockBeforeRequest {needBlockBeforeRequest}` (`DESIGN-EVENTS.md` §5);
- `tabs` — `updated {tabId, changeInfo}`, `updated.group {groupId}`, `updated.unsync {windowId}`,
  `removed {tabId, groupId}`, `removed.unsync {tabId}`;
- `windows` — `opened {windowIds}`, `closed {windowIds}`;
- `cloud` — the stages of a sync: `start.sync`, `progress.sync {progress}`, then `success.sync` or
  `fail.sync`, and `finish.sync`, the last three with the result of the sync; `request.sync.ui`
  and `response.sync.ui`, the question of the background whether a page shows the sync and the
  answer of such a page (`DESIGN-CLOUD-UPLOAD.md` §7);
- `containers` — the events of `Containers.on`, the table below;
- `debug` — `changed {mode}`.

The events of the containers. The background hears the browser and raises them, every context
hears them, the background too. They tell of the ordinary containers and of the temporary
container as the add-on describes it (`Containers.TEMPORARY`); a temporary container of the browser
comes and goes with no event, and one whose color or icon was changed by hand gives `changed`
alone: a page draws its tabs anew.

| Event | Fields | When |
| - | - | - |
| `added` | `{container}` | an ordinary container appeared |
| `updated` | `{cookieStoreId, changeInfo}` | the name, the color or the icon of an ordinary container changed |
| `removed` | `{cookieStoreId}` | an ordinary container is gone |
| `updated.temporary` | `{temporary}` | the title of the temporary container changed; the whole `Containers.TEMPORARY` |
| `changed` | `{containers}` | after each of the events above: the ordinary containers, what `Containers.query()` gives |
| `changed:keys` | `{keys}` | the same, the ids alone |

A container renamed into a temporary one is `removed`, a temporary one renamed out of it is `added`.
By the time a handler is called, `Containers.get` and `Containers.query` of its context give the new
state: the background sends the other contexts the containers themselves, the temporary ones too,
ahead of an event and at every change of a temporary one — the message `synced` of the same channel,
which is the module's own.

Two modules raise events that are no channel: the add-on sends nothing between the contexts for
them. The browser tells every context of a write of the storage itself (`BEHAVIOR-STORAGE.md`
§4), and `storage.js` and `settings.js` of a context tell the subscribers of that context
(`DESIGN-SETTINGS.md`):

- `Storage.on` — the keys of `storage.local`: `added.<key>`, `changed.<key>` or `removed.<key>`
  for every key of a write, then `changed` and `changed:keys` for the write as a whole;
- `Settings.on` — the settings, and real changes alone: `changed.<key>`, then `changed` and
  `changed:keys`.

When each of them comes is told by the spec of its module, `storage` and `settings`.

### The message and the name

- The message is `{action, …fields}`: `action` is the name of the event, the fields lie next to
  it.
- An event about a thing says what happened to it, in the past tense: `added`, `removed`.
- An event of a change of one thing carries its id and the changed fields, and nothing more:
  `updated` of a group is `{groupId, changeInfo}`, of a tab `{tabId, changeInfo}`. It goes out
  after the change is stored, so a handler that reads the thing by the id gets the new state; a
  handler that does not find the thing by then skips the event.
- A stage of a process is named by the stage, as the browser names the stages of a load
  (`loadstart`, `progress`, `loadend`): `start`, `progress`, `success`, `fail`, `finish`.
- A dot narrows the subject: `updated.group`, `removed.unsync`, `changed.<key>`. For a stage the
  subject is the process: `start.sync` is the sync of the cloud, and another process of the cloud
  gets a subject of its own, not a prefix.
- A colon gives another composition of the data of the same event: `changed:keys` is the same
  change, only the names.
- An event about a key of the storage carries the kind of the change in its name: `added.<key>`
  with `{key, newValue}` — the key was not there; `changed.<key>` with
  `{key, oldValue, newValue}` — written over a former value; `removed.<key>` with
  `{key, oldValue}`.
- The same name in two modules carries the same fields.

The exception to the rule that a name says what happened. `changed.<key>` says the value is
another one, and `Storage.on` keeps that word for a scalar only: an object and an array come on
every write over a former value, with an equal content too. Comparing big values on every write
of the groups is expensive, and a subscriber may not need it. A subscriber that needs the
difference asks for it by the pref `skipEqual` of its subscription. It is then called only when
the value of the key really changed — an object is compared by its content, the first write of a
key and its removal are always a change — and a batch event brings it the changed keys alone. The
comparison is made only for a subscriber that asked. The whole table, every event without
`skipEqual` and with it, is in the spec `storage`, the scenario "Every event without skipEqual and
with it". `Settings.on` has no such exception: it tells of real changes alone.

### What a subscription takes

A wrong subscription is a mistake of the developer: `on` throws and subscribes nothing.

- The handler is a function.
- The prefs of a subscription are the third argument of `on`, an object. A module declares the
  keys it takes, and a key it has not declared throws. What a key means is decided by the module
  that raises the events, the builder only keeps the prefs next to the handler. `Storage.on`
  declares one key, `skipEqual`; `Settings.on` and the channels declare none.
- A module may declare the names of its events; then a subscription to any other name throws,
  `*` — every event — as well. `Settings.on` declares its names: `changed`, `changed:keys` and
  `changed.<key>` of every setting. The channels declare none, there a name is any: a mistyped
  one subscribes a handler that is never called.

### What a handler gets

- Every handler that is called gets a copy of the message of its own (`structuredClone`). What a
  handler changes in it reaches neither the next handler nor the data of the module that raised
  the event — in the context that raised the event as in any other.
- A handler that throws stops neither the other handlers of the event nor the module that raised
  it. The error goes to the logger the module gave the builder, with the name of the event and
  without the message: a message may carry the data of the user. `storage.js` and `settings.js`
  give their own logger: the error is among the saved errors, and the user is shown nothing. A
  channel gives none, and its errors go to the console: `logger.js` itself imports
  `broadcast.js`, so neither `broadcast.js` nor `channel-utils.js` can import it.
- An error inside an `async` handler passes the dispatch by: it is an unhandled rejection of its
  page, and the logger treats it as any error nobody caught (`DESIGN-LOGGER.md` §3).
