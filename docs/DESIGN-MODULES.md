# Modules — a module in a context

What is common to many modules and has no document of its own: the instances a module has in a
context (§1), the state such instances share (§2), and a call of a module written down as data
(§3). The code is `addon/src/js/shared-state.js`, `module-runner.js` and
`module-runner-map.js`.

## 1. A context and the instances of a module

A context is the background of the add-on or one of its pages: the popup, the sidebar, the
manager, the options page, a help page. Every context loads its own graph of modules. A module is
evaluated there once, and its variables belong to that context: the background and a page share
nothing in memory. What they have in common goes through the storage, the messages and the
events of the modules (`DESIGN-MESSAGES.md`). So the cache is the background's
(`DESIGN-CACHE.md` §4), and the queue of the host is one per page (`DESIGN-QUEUES.md` §2).

Inside one context a module is told apart by the address of its import, the query included.
`containers.js` and `containers.js?add-listeners` are two instances of the module: each is
evaluated on its own and has variables of its own. The same address imported by two modules is
one instance.

The query tells an instance what it is in this graph:

- `listeners.js?tabs.onCreated` — the events of the browser the instance subscribes to
  (`DESIGN-LISTENERS.md` §1);
- `broadcast.js?channel=groups` — the channel of the instance (`DESIGN-MESSAGES.md` §6);
- `containers.js?add-listeners`, `notification.js?add-listeners` — this instance handles the
  events of the browser. The background imports it so, the other modules of the background and
  the pages import the module without the query;
- `cloud.js?can-do-synchronization` — this instance may run a sync. Only the background imports
  it so.

What follows: a variable of a module is not shared by its instances. The containers kept in a
variable of `containers.js` would be one list in the instance the background imports and another
one in the instance `groups.js` imports, and the second would never hold what the first learned
from the browser. What the instances of one context must have in common is kept as §2
says. A module with one instance in a context needs none of that: its variables are its state.

## 2. The state the instances share: `shared-state.js`

`sharedState(key, create)` gives one state per key in a context, the same to every instance that
asks. The first call runs `create()`, with no arguments, and keeps what it gave; every later call
with that key, from this instance or from another one, gets the kept value and runs nothing. The
key is the name of the module.

The states live in a `Map` on the global object of the context, under one symbol for the whole
add-on. The global object is the context's own, so this is not a state between contexts: the
background has one, and every page has another.

`create` gives the state itself or a promise of it, and a promise is kept as it is. That is the
point of the module. The modules of one graph that `await` at their top level start one after
another before any of them has finished. An instance that checks whether the state is there,
then loads it with an `await` and only then stores it lets the next instance pass the same check,
and each ends with a state of its own. Here the promise is in the `Map` before the first `await`,
synchronously, and every instance waits for the same load: `await sharedState(key, load)`. A
state that needs no load is given as an object and needs no `await`.

Who stands on it:

- `queue-core.js` — the list of the running turns and operations and the names of the queues
  (`DESIGN-QUEUES.md` §5);
- `operations.js` — the count of the running operations and the handlers of the idle moment
  (`DESIGN-QUEUES.md` §4);
- `containers.js` — the containers of the browser and the temporary container. The state is
  loaded, so it is a promise. The background has two instances of the module: the one with the
  listeners of the browser events and the one the other modules import. Both read the same
  containers, so what the first learns the second holds. The subscribers of `Containers.on` need no
  shared state: they are the handlers of the channel `containers`, and both instances import that
  channel by one address (§1, `DESIGN-MESSAGES.md` §6).

`listeners.js` keeps what its instances share under symbols of its own: it is shared with the
plugins and imports no module of the add-on (`DESIGN-LISTENERS.md` §4). `settings.js` does not
stand on it either: every module imports it without a query, a context has one instance of it,
and its mirror and its subscribers are its variables (`DESIGN-SETTINGS.md` §1).

## 3. A call of a module written down as data: `module-runner.js`

A call can be described without making it: the name of a module, the name of its method and the
arguments. Such a description is plain data, in one of three forms:

- an array, `['groups', 'restore', groupId]`: the module, the method, then the arguments;
- an object with the keys `name`, `method` and `args`;
- a string, `'module@method'`, for a call without arguments.

The method may be a path through dots (`'tabs.create'` of the module `browser`), and without a
method the default export of the module is called. `runModule(description, …extraArguments)`
makes the call: it takes the module by its name, finds the method — among the exports of the
module, then in its default export — and calls it with the arguments of the description followed
by the extra ones. It answers with what the method answered.

Why a call is kept as data. A menu item and a notification live longer than the code that made
them, and what a click on them does has to be remembered somewhere. A function cannot be stored,
a description can:

- `menus.js` keeps the description of an item (its `module`) with the item in the map of the
  menus in `storage.session`. On a click it reads the item from the map and runs the description,
  adding the data of the click and the tab the menu was opened on.
- `notification.js` saves a notification in `storage.session` with its description. On a click
  it reads the notification, forgets it and runs the description.

So the click works whenever it comes, after the background was unloaded and loaded again as well
(MV3), and any action of the add-on can be started from any place that can keep a few words, in
the same way under MV2 and MV3 — first of all by a click on an item of a context menu.

The names of the modules come from a map, `module-runner-map.js`: a name and the function that
gives the module. Only a module of the map can be called. `module-runner.js` is shared with the
plugins (`DESIGN-LISTENERS.md` §4), and the map is each add-on's own: the map of STG names
`browser` — the API of the browser itself — `tabs`, `windows`, `groups` and the menu modules; the
map of a plugin names `browser` alone. The map gives a module through `import()` at the moment of
the call. The map of STG imports the modules without a query, so a call gets the instance its
context already has (§1), with its state.

This is not the call of a module by name a page asks of the background (`DESIGN-MESSAGES.md`
§1):

- There a page sends a message, and the background runs a method for an own sender only, at
  once, and answers the page with the result. The names are those the background lists itself.
- Here nobody sends anything and there is no sender to trust: the description is written by the
  code of the add-on when it makes the item or the notification, waits in the storage, and is
  run later, in the context that listens to the clicks, the background. The names are those of
  the map.
