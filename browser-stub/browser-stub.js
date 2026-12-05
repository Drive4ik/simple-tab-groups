/*
A browser for the tests of an add-on in Node: the real modules of the add-on under test, unchanged, loaded into contexts
(the background, a page of the add-on, a content script) that share one profile. Any add-on of manifest version 2 can be
the add-on under test. A model of a method stands on a fact of docs/BEHAVIOR-*.md, on the sources of Firefox, on the
contract of the API (MDN) or on what a published add-on has relied on for years; a method without a model throws
NotModeledError. What is covered and what is not - README.md of this folder.

The query of this module names the add-on under test: addonRoot - its folder from the folder of this module, ending with
"/". The key is required; an unknown key, a key twice and a folder without manifest.json throw while the stub loads. One
instance of the stub in a process: another query is another instance, and it throws while it loads. node --test runs
every file of tests in a process of its own, so one file of tests is one add-on under test.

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

launch(t, options) gives a profile: one browser with one state. t is the context of the test (node:test): at its end the
profile closes its contexts and fails the test with the errors nobody handled. The options are the keys of LAUNCH_RULES.

profile.addon                the add-on under test: the folder addonRoot of the query, with its manifest.json and the
                             keys of `manifest` of the launch laid over that file
profile.addon.background()   opens the background, one at a time
profile.addon.open(path, {tabId})  opens a page of the add-on: '/options/options.html', '/popup/popup.html#sidebar'. The
                             popup and the sidebar open in the normal window in focus; any other page lives in a tab: the
                             tab of tabId, which is on that page already, or without it a tab the stub adds at the end of
                             that window with no event, a prop of the scene
profile.addon.contentScript(tabId)  the content script of the manifest in the web page of a tab
profile.addon.localStorage   localStorage of the add-on, one for its contexts
profile.addon.uuid, origin   the uuid of the add-on in this profile and the origin of its pages, 'moz-extension://<uuid>'
profile.addon.contexts       every context of the add-on in the order of opening, the closed ones too, for reading: a page
                             the browser opened, as the popup of browserAction.openPopup
await profile.addon.reload() the add-on reloads as runtime.reload() makes it: its pages close before its background,
                             storage.session is emptied; the test opens the next background
await profile.addon.disable(), profile.addon.enable()  the user switches the add-on off and on in the manager of add-ons
await profile.restart()      the browser quits and starts again with its windows: every context is closed, the tabs come
                             back under new ids; the test opens the next background

context.import(specifier)    a module of the add-on by its address from the root, '/js/channel.js?channel=cloud': the
                             instance of this context; the same address again is the same instance
context.close()              the page is gone: unload, its channels, listeners, timers and the answers on their way to it
                             go with it; a call of browser.*, an import, a new timer or channel after it throws. The tab
                             of the page stays in the strip; a tab that closes or goes to another page closes its page
context.uncaught             the errors nobody in the context handled; a test that expects one takes it out of the list
context.view                 where the page lives: 'background', 'popup', 'sidebar', 'tab' or 'content'
context.browser, self, window, location, localStorage, sessionStorage, BroadcastChannel, fetch, XMLHttpRequest, navigator,
crypto, setTimeout, clearTimeout, setInterval, clearInterval, Date: what the modules of the context see under these names

The time goes by itself. Every answer, event and timer is a record on the clock of the profile; the stub runs them one by
one, the earliest first, a real task between two, and sets the clock to the moment of each. A test does not move the time
and does not wait for real: a trip to the browser costs 1 ms of the clock, a unit of order and not a measured duration.
The intervals and the alarms are the calendar: they run when the clock passes their moment and never move it themselves.

profile.time                 the moment of the clock, ms
await profile.settled()      nothing but the calendar is to come: no answer on its way, no event, no timer
await profile.wait(duration) the clock goes that far, the calendar runs on the way, then the profile settles;
                             a number of ms or {days, hours, minutes, seconds, milliseconds}
profile.calls(name)          the calls of the method, in the order of the calls: {name, context, args, time, result | error};
                             without a name the calls of every method
profile.fail(name, error, {times})  the next calls of a method that has a model reject with the error as it is, the
                             model is not run
profile.handle(name, model)  a model of the test for a name without one, for this profile: run(call, ...args) or a scheme
                             for a method, a scheme (none: {}) for an event. It is a prop of the test, not a fact of the browser
profile.latency(name, ms)    the trip of the method takes that long
profile.notModeled           every NotModeledError thrown into the code of the add-on, which may swallow it: any of them
                             fails the test at its end; a test that expects one takes it out of the list
profile.mistakes             the slips the stub met where the add-on may swallow the error: of the test - a handler that
                             waits for the clock, a handler of profile.network that gives no Response - or of a model of
                             the stub, a change of a native group left untold. Any of them fails the test at its end
profile.network(url, handler)  the answer of the addresses that begin with url, to fetch of a page and to a download:
                             handler(request) gives the Response or throws what the network fails with. A prop of the test
profile.host(name, handler)  the native application of a name: handler(message) gives what the host answers. A prop of the test
profile.downloadedFiles      the files the downloads saved: the path from the downloads folder, with "/" → its Blob
profile.tab(name)            the id of a tab launch named in its windows
profile.tabGroup(name)       the id of a native group launch named in the `group` of its tabs
profile.snapshot()           a copy of the state of the profile, to compare two moments: the windows with their tabs and
                             their native groups, the storages, the containers, the bookmarks, the downloads, the values of
                             the button and of the sidebar

profile.user                 the user of the browser, a gesture where its events are measured or follow from the event itself
profile.user.click(context, handler)  handler runs as the handler of an event the user caused on the page
profile.user.answerPermissionRequest(isAllowed)  the answer to the oldest permissions.request that waits
profile.user.grantPermission(permission), revokePermission(permission)  an optional permission, in the manager of add-ons
profile.user.disableExtension(id), enableExtension(id), removeExtension(id), installExtension(info)  another extension
profile.user.clickNotification(id), closeNotification(id)  a click on the alert of a notification, its removal from the
                             notification center
profile.user.pressCommand(name)  the shortcut of a command of the manifest, pressed in the window in focus; a command of
                             the button or of the sidebar gives the popup or the sidebar it opens
profile.user.clickMenu(id, info, contexts, tabId)  a click on a menu item; contexts - what the menu is opened on, none
                             for a page; info - what the browser tells of that thing and of the click: {pageUrl},
                             {bookmarkId}, {pageUrl, linkText, linkUrl} on a link; tabId - the tab the menu of a tab is
                             opened on, without it the active one
profile.user.clickButton()   a click on the button of the add-on in the window in focus: gives the popup it opens
profile.user.closeTab(tabId)  the user closes a tab of the strip
profile.user.restoreClosedWindow()  the user reopens the window that was closed last: gives the id of the window
profile.user.moveTab(tabId, index)  the user drags a tab to the index of another tab its strip shows
profile.user.detachTab(tabId)  the user drags a tab out of its window to empty space: gives the id of the window it becomes
profile.user.collapseGroup(groupId), expandGroup(groupId), recolorGroup(groupId, color), renameGroup(groupId, title)  the
                             user changes a native group at its header
profile.user.moveGroup(groupId, index)  the user drags a native group by its header to where tabGroups.move puts it
profile.user.moveGroupToNewWindow(groupId)  "Move Group to New Window" of the header: gives the id of the window
profile.user.ungroupTabs(groupId), deleteGroup(groupId)  "Ungroup Tabs" and "Delete Group" of the header
profile.user.answerSaveAs(isSaved)  the answer to the oldest Save As dialog of a download that waits

profile.extension(id)        another extension of the profile, a prop of the test: sendMessage(message) sends to the add-on
                             under test, onMessage(handler) answers what the add-on sends it

A method or an event gets its model by one entry, defineMethod(name, scheme) or defineEvent(name, scheme), with the keys
of METHOD_RULES or EVENT_RULES; the name is one the schemas of Firefox have. A slip in an entry
throws while this file loads. Over a model stands the label of its source: a § of docs/BEHAVIOR-*.md, (MDN), (the Firefox
sources) or (a published add-on relies on it). The arguments of every call and of addListener are checked first by
the schemas of Firefox, browser-stub-schemas.js, and the model gets them as the implementation of the API gets them; a
key the schemas take and a model does not know is not modeled, checkModeledKeys. Every tool above checks the form of its
arguments by TOOL_RULES at the call, before it does anything.

What differs from the browser on purpose: there is no DOM; the engine is V8, so the stack, fileName and lineNumber of an
error the add-on creates are not those of Firefox; Storage.prototype is one for the process, so a method a module of the
add-on puts on it is there for every context once a context loaded that module; window holds what the modules of the
add-on take from it, not the built-ins of the language; a module that declares at its top level one of the names of
CONTEXT_NAMES does not load, context.import says which name.
*/

import {AsyncLocalStorage} from 'node:async_hooks';
import {registerHooks} from 'node:module';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {resolveObjectURL} from 'node:buffer';
import {checkCall, checkListener, checkListenerArgs, kindOf, namesOf, normalizeManifest, traitsOf, valueOf} from './browser-stub-schemas.js';

const GENERATED_BACKGROUND_PAGE = '/_generated_background_page.html'; // the page the browser makes for background.scripts
const {setImmediate} = globalThis; // taken at load: a test that replaces the timers of Node does not stop the stub
const RealDate = Date;

process.env.TZ = 'UTC'; // one time zone for every machine: a date the add-on formats is the same everywhere


const STEP_LIMIT = 100_000; // the records of the clock one settled() or wait() may see run
const START_TIME = RealDate.UTC(2026, 10, 1, 12); // the moment a profile starts at, the same at every run
const TRIP = 1; // ms of the clock a trip to the browser takes: a unit of order, not a measured duration

const DURATION_UNITS = Object.freeze({
    milliseconds: 1,
    seconds: 1000,
    minutes: 60_000,
    hours: 3_600_000,
    days: 86_400_000,
});

const VIEW = Object.freeze({
    BACKGROUND: 'background',
    POPUP: 'popup',
    SIDEBAR: 'sidebar',
    TAB: 'tab',
    CONTENT_SCRIPT: 'content',
});

// runtime.PlatformOs → navigator.platform (MDN)
const NAVIGATOR_PLATFORMS = Object.freeze({
    win: 'Win32',
    mac: 'MacIntel',
    linux: 'Linux x86_64',
});

// runtime.getBrowserInfo() (MDN); the version is the one of the schemas (README)
const BROWSER_INFO = Object.freeze({
    name: 'Firefox',
    vendor: 'Mozilla',
    version: '160.0',
    buildID: '20261101000000',
});

const isBoolean = value => typeof value === 'boolean';
const isFunction = value => typeof value === 'function';
const isString = value => typeof value === 'string';
const isPlainObject = value => Object.prototype.toString.call(value) === '[object Object]';
const isPromise = value => value instanceof Promise;
const isInteger = (value, min = 0) => Number.isInteger(value) && value >= min;
const isOn = value => value !== false && value !== null; // a boolean key is on when true, a nullable key when it holds a value

// ───────────────────────────────────────── the rules of the keys and their check ─────────────────────────────────────────

// the keys of the scheme of a method
const METHOD_RULES = {
    // run(call, ...args): the model of the method, run at the call; what it returns is the answer, a promise - the answer
    // comes once it settles. What it throws is thrown at the call, as the browser throws an error of the schema.
    // call.profile - the state of the browser; call.caller - {addon, context} of the call; call.latency - ms the trip of
    // this call takes; call.before(event, ...args), call.after(event, ...args) - an event that comes before the answer, after it;
    // call.refuse(message) - the browser refuses, the call rejects; call.notModeled(what) - a branch no fact covers
    run: {default: null, isValid: isFunction, required: true},
    // ms of the clock the trip takes
    latency: {default: TRIP, isValid: isInteger},
    // the answer is an object of the browser itself, a window, and reaches the page as it is; false: the page gets a copy
    sharedAnswer: {default: false, isValid: isBoolean},
};

// the keys of the scheme of an event
const EVENT_RULES = {
    // filter(listenerArgs, eventArgs, context): whether a listener added with these arguments of addListener after it gets
    // the event: true, false, or the arguments it gets instead; without the key such arguments are not modeled
    filter: {default: null, isValid: isFunction},
    // checkFilter(check, ...listenerArgs): the arguments of addListener after the listener the schemas of Firefox took, as
    // they gave them (browser-stub-schemas.js): check.notModeled(what) for those no fact covers; check.context - the page
    // that listens
    checkFilter: {default: null, isValid: isFunction, needs: ['filter']},
    // the listeners of a context get one copy of the arguments for all of them (a message); false: every listener gets a copy
    // of its own
    sharedArgs: {default: false, isValid: isBoolean},
    // answer(outcomes, eventArgs): the browser takes an answer from the listeners, this makes one out of what each of them
    // did, {result, threw, error} with the response of a message or the listenerArgs of a request; such an event goes by
    // sendMessage or by ask, not by emit
    answer: {default: null, isValid: isFunction},
    // the error event of a listener that throws carries a copy of the error, not the thrown object
    errorCopy: {default: false, isValid: isBoolean, needs: ['answer']},
    // the user causes the event: its listeners run as handlers of user input, a method with userGesture works in them
    userGesture: {default: false, isValid: isBoolean},
};

// an event of a port has no scheme of its own: the listeners get what comes
const PORT_EVENT_SCHEME = Object.freeze({});

const NO_RECEIVER_MESSAGE = 'Could not establish connection. Receiving end does not exist.'; // docs/BEHAVIOR-ERRORS.md §2
const PORT_DISCONNECTED_MESSAGE = 'Attempt to postMessage on disconnected port'; // docs/BEHAVIOR-CREATE-TABS.md §63
const INSTALL_SETTLES_AFTER = 50; // ms after an install of an extension management.getAll() answers again (docs/BEHAVIOR-CREATE-TABS.md §49)

// the values over the defaults of their rules; a name a rule needs or excludes that is not a key of the rules, an unknown
// key, a required key that is not there, a value that is not valid and keys that do not fit each other throw
function applyRules(rules, values, title) {
    for (const [key, {needs = [], excludes = []}] of Object.entries(rules)) {
        for (const other of [...needs, ...excludes]) {
            if (!Object.hasOwn(rules, other)) {
                throw new Error(`Unknown key "${other}" in the rule of "${key}"`);
            }
        }
    }

    for (const key of Object.keys(values)) {
        if (!Object.hasOwn(rules, key)) {
            throw new Error(`Unknown key "${key}" in ${title}`);
        }
    }

    const result = {};

    for (const [key, rule] of Object.entries(rules)) {
        result[key] = values[key] === undefined ? rule.default : values[key];
    }

    for (const [key, {default: defaultValue, isValid, required = false, needs = [], excludes = []}] of Object.entries(rules)) {
        const value = result[key];

        if (value === defaultValue) {
            if (required) {
                throw new Error(`"${key}" is required in ${title}`);
            }

            continue;
        }

        if (!isValid(value)) {
            throw new Error(`Invalid value of "${key}" in ${title}: ${value}`);
        }

        if (!isOn(value)) {
            continue;
        }

        for (const other of needs) {
            if (!isOn(result[other])) {
                throw new Error(`"${key}" needs "${other}" in ${title}`);
            }
        }

        for (const other of excludes) {
            if (isOn(result[other])) {
                throw new Error(`"${key}" excludes "${other}" in ${title}`);
            }
        }
    }

    return result;
}

// the keys of the query of this module: what is fixed for the whole instance of the stub and is needed while it loads
const QUERY_RULES = {
    // the folder of the add-on under test, from the folder of this module: '../addon/src/'
    addonRoot: {default: null, isValid: value => isString(value) && value.endsWith('/'), required: true},
};

// the query of this module; a key twice throws
const QUERY = (() => {
    const params = new URL(import.meta.url).searchParams;

    if (new Set(params.keys()).size !== params.size) {
        throw new Error(`A key twice in the query of browser-stub.js: "${params}"`);
    }

    return applyRules(QUERY_RULES, Object.fromEntries(params), 'the query of browser-stub.js');
})();

const ADDON_ROOT = new URL(QUERY.addonRoot, import.meta.url); // the add-on under test

if (!existsSync(new URL('manifest.json', ADDON_ROOT))) {
    throw new Error(`The addonRoot of browser-stub.js holds no manifest.json: ${ADDON_ROOT.href}`);
}

const FUNCTION = 'a function';
const EVENT = 'an event';

// what a name of browser.* is by the schemas of Firefox, in any kind of page: FUNCTION, EVENT, null without an entry
const kindOfName = name => ({function: FUNCTION, event: EVENT})[kindOf(name)] ?? null;

const METHODS = new Map; // the name of a function of browser.* → its scheme; a function without one throws NotModeledError
const EVENTS = new Map; // the name of an event of browser.* → its scheme; addListener of an event without one throws the same

function defineMethod(name, scheme) {
    define(METHODS, FUNCTION, name, scheme);
}

function defineEvent(name, scheme) {
    define(EVENTS, EVENT, name, scheme);
}

function define(schemes, kind, name, scheme) {
    if (kindOfName(name) !== kind) {
        throw new Error(`"${name}" is not ${kind} of browser.*`);
    }

    if (schemes.has(name)) {
        throw new Error(`The scheme of "${name}" is already there`);
    }

    schemes.set(name, toScheme(kind, name, scheme, `the scheme of "${name}"`));
}

// the scheme of a function or of an event of browser.*, the values over the defaults of its rules. How a function is
// called is what the schema of Firefox says of it (Schemas.sys.mjs, FunctionEntry.getDescriptor): sync - it answers at
// once, without a trip to the browser; userGesture - it works only in the handler of an event the user caused,
// profile.user.click, and outside one the call rejects. A trip of its own and an answer of the browser itself are for a
// function that makes a trip
function toScheme(kind, name, values, title) {
    if (kind === EVENT) {
        return applyRules(EVENT_RULES, values, title);
    }

    const {isAsync, requireUserInput} = traitsOf(name);

    if (!isAsync && (Object.hasOwn(values, 'latency') || values.sharedAnswer)) {
        throw new Error(`"latency" and "sharedAnswer" are for a method that makes a trip, and ${name} answers at once: ${title}`);
    }

    return {...applyRules(METHOD_RULES, values, title), sync: !isAsync, userGesture: requireUserInput};
}

// profile - the profile that records the error: it is thrown into the code of the add-on, which may swallow it, and the
// end of the test fails with what the test did not take out of profile.notModeled; null - it is thrown to the test itself
class NotModeledError extends Error {
    name = 'NotModeledError';

    constructor(profile, name, what = null) {
        super(`"${name}" is not modeled${what ? `: ${what}` : ''}. Give it a model in browser-stub.js by the sources of Firefox, or by a fact test-addon measures where they do not tell`);
        profile?.notModeled.push(this);
    }
}

// ──────────────────────────────────────────────── the loader of the modules ────────────────────────────────────────────────

// the names a module of the add-on sees as the globals of its page: one import in front of its text takes them from the
// module of its context
const CONTEXT_NAMES = [
    'self',
    'window',
    'browser',
    'location',
    'localStorage',
    'sessionStorage',
    'BroadcastChannel',
    'fetch',
    'XMLHttpRequest',
    'navigator',
    'crypto',
    'setTimeout',
    'clearTimeout',
    'setInterval',
    'clearInterval',
    'Date',
    'PromiseRejectionEvent',
];

const CONTEXTS_SYMBOL = Symbol.for('__browser_stub_contexts__');

// one instance of the stub in a process: another query is another instance of this module, with hooks of its own and the
// same marks of the contexts
if (globalThis[CONTEXTS_SYMBOL]) {
    throw new Error(`browser-stub.js is loaded a second time in one process, ${import.meta.url}: one file of tests is one add-on under test`);
}

const CONTEXTS = globalThis[CONTEXTS_SYMBOL] = new Map; // the mark of a context → the context, a closed one too: a late import says why it fails
const MARK_REGEXP = /#(c\d+)$/; // the mark rides in the fragment of the address of a module, the query stays as the module wrote it
const REDECLARED_REGEXP = /^Identifier '(.+)' has already been declared$/; // the SyntaxError of a module that declares a name of CONTEXT_NAMES itself
const CONTEXT_MODULE = 'browser-stub:context'; // the module that exports the globals of a context, the mark in its fragment

const contextOfUrl = url => CONTEXTS.get(MARK_REGEXP.exec(url)?.[1]);

registerHooks({
    // an import that starts with "/" is read from the root of the add-on, a relative one from its module; the mark goes from
    // the importing module to the imported one. An import with attributes, a JSON module, is not modeled: load gives
    // every file as a script
    resolve(specifier, hookContext, nextResolve) {
        if (specifier.startsWith(CONTEXT_MODULE)) {
            return {url: specifier, format: 'module', shortCircuit: true};
        }

        const parentContext = contextOfUrl(hookContext.parentURL);
        const context = parentContext ?? contextOfUrl(specifier);

        if (!context) {
            return nextResolve(specifier, hookContext);
        }

        assertOpen(context, `import of "${specifier}"`);

        const moduleType = hookContext.importAttributes?.type;

        if (moduleType !== undefined) {
            throw new NotModeledError(context.addon.profile, 'import', `"${specifier}" with {type: '${moduleType}'}, a module that is no script`);
        }

        const {root} = context.addon;
        let url;

        if (!parentContext) {
            url = new URL(specifier); // the entry of context.import: a whole address with the mark
        } else if (specifier.startsWith('/')) {
            url = new URL(`.${specifier}`, root);
        } else if (specifier.startsWith('.')) {
            url = new URL(specifier, hookContext.parentURL);
        } else {
            return nextResolve(specifier, hookContext);
        }

        url.hash = context.mark;

        if (!url.href.startsWith(root.href)) {
            throw new Error(`import of "${specifier}" leaves the root of the add-on`);
        }

        return {url: url.href, format: 'module', shortCircuit: true};
    },
    // the import stands in the first line of the module, no line number moves. An import, not a declaration: the module of
    // the context imports nothing, so it is evaluated before every module of the graph, and a function of a module whose body
    // has not run yet, called through a cycle of imports, still reads the names
    load(url, hookContext, nextLoad) {
        const context = contextOfUrl(url);

        if (!context) {
            return nextLoad(url, hookContext);
        }

        const names = CONTEXT_NAMES.join(', ');

        if (url.startsWith(CONTEXT_MODULE)) {
            return {format: 'module', source: `export const {${names}} = globalThis[Symbol.for('${CONTEXTS_SYMBOL.description}')].get('${context.mark}');`, shortCircuit: true};
        }

        const file = new URL(url);

        file.search = '';
        file.hash = '';

        return {format: 'module', source: `import {${names}} from '${CONTEXT_MODULE}#${context.mark}';${readFileSync(file, 'utf8')}`, shortCircuit: true};
    },
});

// ──────────────────────────────────────────── the code of a context runs ────────────────────────────────────────────

// the context whose code runs now: the stub starts the code of a context in it - a module, a timer, a listener, a callback -
// and what that code starts goes on in it (node:async_hooks), so a promise the code leaves rejected is known to be its own
const runningContext = new AsyncLocalStorage;

// whether the code that runs now is of a handler of the test (profile.network, profile.host, another extension): settled
// refuses it
const runningTestHandler = new AsyncLocalStorage;

// a handler of the test answers outside every context, and the clock stands until it has: what it leaves rejected is the
// test's own
const answerOfTest = (clock, handler, ...args) => hold(clock, runningContext.exit(() => runningTestHandler.run(true, () => Promise.try(handler, ...args))));

// a slip of the test or of a model of the stub, met where the add-on may swallow the error: the profile keeps it, and the
// end of the test fails with it
function mistakeOf(profile, message) {
    const error = new Error(message);

    profile.mistakes.push(error);

    return error;
}

const testRejectionListeners = new Set; // the listeners of unhandledRejection the process had, those of node:test

// Node tells a rejection nobody handled in the async context of the code that rejected it: a rejection of an open context
// goes to its window; one of the test, and one of a context closed by the time Node tells it (the end of the test closes
// the contexts first), to the listeners the process had, so it is not lost
function onUnhandledRejection(reason, promise) {
    const context = runningContext.getStore();

    if (context && !context.closed) {
        context.reportRejection(reason, promise);
    } else if (testRejectionListeners.size) {
        testRejectionListeners.forEach(listener => listener.call(process, reason, promise));
    } else {
        throw reason;
    }
}

// the rejections nobody handled come to onUnhandledRejection first: the listeners of the process hear those of the test
// alone. Called by launch, inside a test, once node:test has added its own
function takeUnhandledRejections() {
    for (const listener of process.rawListeners('unhandledRejection')) {
        if (listener !== onUnhandledRejection) {
            testRejectionListeners.add(listener);
            process.off('unhandledRejection', listener);
        }
    }

    if (!process.listenerCount('unhandledRejection')) {
        process.on('unhandledRejection', onUnhandledRejection);
    }
}

// ──────────────────────────────────────────────── the globals of a context ────────────────────────────────────────────────

// a handler of the page - a listener, a timer, a callback - runs as the code of its context; what it throws is reported to
// the window of the context (the HTML standard: "report an exception"), what it gives comes back
function runAsPage(context, run) {
    try {
        return runningContext.run(context, run);
    } catch (error) {
        context.self.reportError(error);
    }
}

// a listener that throws does not stop the others, and what a listener returns is nothing (the HTML standard); EventTarget
// of Node would make a returned promise that rejects an uncaught exception of the process
class ContextEventTarget extends EventTarget {
    #context;
    #wrappers = new WeakMap; // a listener → the function the target holds for it

    constructor(context) {
        super();
        this.#context = context;
    }

    addEventListener(type, listener, options) {
        super.addEventListener(type, listener && this.#wrappers.getOrInsertComputed(listener, () => this.#wrap(listener)), options);
    }

    removeEventListener(type, listener, options) {
        const wrapper = listener && this.#wrappers.get(listener);

        if (wrapper) {
            super.removeEventListener(type, wrapper, options);
        }
    }

    #wrap(listener) {
        return event => void runAsPage(this.#context, () => isFunction(listener) ? listener.call(this, event) : listener.handleEvent(event));
    }
}

// Node has no such event; a page tells an unhandled rejection by it
class PromiseRejectionEvent extends Event {
    constructor(type, {promise, reason, ...options}) {
        super(type, options);
        this.promise = promise;
        this.reason = reason;
    }
}

// localStorage and sessionStorage: the keys are the properties Reflect.ownKeys sees, every value is a string, the methods are
// those of Web Storage (MDN). The object stands under Storage.prototype of Node: a method a module of the add-on puts
// there is a method of it
function createWebStorage(seed = {}) {
    const items = new Map(Object.entries(seed));

    const methods = {
        getItem: name => items.get(String(name)) ?? null,
        setItem: (name, value) => void items.set(String(name), String(value)),
        removeItem: name => void items.delete(String(name)),
        clear: () => items.clear(),
        key: index => [...items.keys()][index] ?? null,
    };

    return new Proxy(Object.create(Storage.prototype), {
        get(target, name) {
            if (name === 'length') {
                return items.size;
            }

            if (Object.hasOwn(methods, name)) {
                return methods[name];
            }

            return items.has(name) ? items.get(name) : Reflect.get(target, name);
        },
        set(target, name, value) {
            items.set(name, String(value));

            return true;
        },
        has: (target, name) => items.has(name),
        ownKeys: () => [...items.keys()],
        getOwnPropertyDescriptor: (target, name) => items.has(name) ? {value: items.get(name), writable: true, enumerable: true, configurable: true} : undefined,
        deleteProperty(target, name) {
            items.delete(name);

            return true;
        },
    });
}

// the address of a page: the origin is the one the browser gives a page of an extension, where URL of Node says "null"
// for a scheme it does not know. A page that changes its own address, or loads again, is not modeled: the events of such
// a load are not measured (docs/BEHAVIOR-CREATE-TABS.md §22 has where the tab ends alone)
function createLocation(url, profile) {
    const {href, protocol, host, hostname, port, pathname, search, hash} = url;
    const notModeled = member => () => {
        throw new NotModeledError(profile, `location.${member}`, 'a page that changes its address or loads again');
    };
    const location = {
        toString: () => href,
        assign: notModeled('assign'),
        replace: notModeled('replace'),
        reload: notModeled('reload'),
    };

    // the parts of the address: an assignment of any of them changes the address; origin has no setter in the browser either
    for (const [member, value] of Object.entries({href, protocol, host, hostname, port, pathname, search, hash})) {
        Object.defineProperty(location, member, {get: () => value, set: notModeled(member), enumerable: true});
    }

    Object.defineProperty(location, 'origin', {get: () => `${protocol}//${host}`, enumerable: true});

    return Object.freeze(location);
}

// a message goes to the other channels of the same name that are open in the contexts of the same store at the call, a
// copy for each; a channel closed on the way gets nothing, and neither does the channel that sent it (the HTML standard)
function createBroadcastChannel(context) {
    const {channels, addon: {profile: {clock}}} = context;

    return class BroadcastChannel extends ContextEventTarget {
        #closed = false;

        constructor(name) {
            assertOpen(context, 'new BroadcastChannel');
            super(context);
            this.name = String(name);
            channels.add(this);
            context.resources.defer(() => this.close());
        }

        postMessage(message) {
            if (this.#closed) {
                throw new DOMException('The channel is closed', 'InvalidStateError');
            }

            const data = structuredClone(message); // what cannot be cloned throws at the call
            const destinations = [...channels].filter(channel => channel !== this && channel.name === this.name);

            schedule(clock, 0, `a message of BroadcastChannel "${this.name}"`, () => {
                for (const channel of destinations) {
                    if (channels.has(channel)) {
                        channel.dispatchEvent(new MessageEvent('message', {data: structuredClone(data)}));
                    }
                }
            });
        }

        close() {
            this.#closed = true;
            channels.delete(this);
        }
    };
}

// the handler of profile.network that answers for an address: the one with the longest beginning of it. An address without
// one is not modeled: a test never goes to the network; name - the method or the global that asks
function networkHandlerOf(profile, name, href) {
    const beginnings = [...profile.networkHandlers.keys()].filter(beginning => href.startsWith(beginning));
    const handler = profile.networkHandlers.get(beginnings.sort((beginning, other) => other.length - beginning.length)[0]);

    if (!handler) {
        throw new NotModeledError(profile, name, `an address without a handler of profile.network, ${new URL(href).origin}`);
    }

    return handler;
}

// what the handler of profile.network gives for a request, the clock standing while it answers. Something other than a
// Response is a mistake of the test; what the handler throws is what the network fails with
function askNetwork(profile, handler, request) {
    return answerOfTest(profile.clock, handler, request).then(response => {
        if (!(response instanceof Response)) {
            throw mistakeOf(profile, `A handler of profile.network gives a Response, not ${shownValue(response)}: ${request.url}`);
        }

        return response;
    });
}

// what the browser was asked for comes to an open page only: nothing of a closed page runs, so for it the promise stays
// pending for good
const forOpenPage = (context, promise) => promise.then(
    value => context.closed ? new Promise(() => {}) : value,
    error => context.closed ? new Promise(() => {}) : Promise.reject(error),
);

// the Response as the page gets it: its body is a stream of the stub's own, and the clock stands while a part of it is
// read - by json(), by a clone, by the stream itself, whatever the page reads it with. A page that is closed gets no more
// of it
function toPageResponse(context, response) {
    const {clock} = context.addon.profile;

    if (!response.body) {
        return response;
    }

    const reader = response.body.getReader();
    const body = new ReadableStream({
        async pull(controller) {
            const {done, value} = await forOpenPage(context, hold(clock, reader.read()));

            if (done) {
                controller.close();
            } else {
                controller.enqueue(value);
            }
        },
        cancel: reason => reader.cancel(reason),
    }, {highWaterMark: 0}); // a part is read when the page asks for it, not ahead

    return new Response(body, response);
}

// a file of the add-on is read from the disk, and manifest.json of a launch that changed the manifest is that manifest; any
// other address is answered by its handler of profile.network, which gets the Request and gives the Response, and the
// clock stands while it answers. An address without a handler, and what the browser answers for a file that is not
// there, is not modeled: a test never goes to the network
function createFetch(context) {
    const {addon} = context;
    const {clock} = addon.profile;

    return async function fetch(resource, options) {
        assertOpen(context, 'fetch');

        // the address of a Request, or an address read against the page (the Fetch standard)
        const isRequest = resource instanceof Request;
        const url = new URL(isRequest ? resource.url : String(resource), context.location.href);

        await new Promise(resolve => schedule(clock, TRIP, 'the answer of fetch', resolve, {owner: context}));

        if (!url.href.startsWith(`${addon.origin}/`)) {
            const handler = networkHandlerOf(addon.profile, 'fetch', url.href);

            return toPageResponse(context, await forOpenPage(context, askNetwork(addon.profile, handler, new Request(isRequest ? resource : url, options))));
        }

        if (options !== undefined || (isRequest && resource.method !== 'GET')) {
            throw new NotModeledError(addon.profile, 'fetch', 'the options of a request to a file of the add-on');
        }

        const file = addonFileOf(addon, url.href);

        if (!file) {
            throw new NotModeledError(addon.profile, 'fetch', `${url.pathname} is not a file of the add-on`);
        }

        // the manifest the launch changed is the one the add-on has: a page reads it, not the file of the disk. Its bytes, as
        // a file comes: a text would come with a Content-Type of its own
        if (addon.changedManifestFile && url.pathname === '/manifest.json') {
            return toPageResponse(context, new Response(new TextEncoder().encode(JSON.stringify(addon.changedManifestFile, null, 4))));
        }

        return toPageResponse(context, new Response(readFileSync(file)));
    };
}

// the file of the add-on an address names; null for an address outside the add-on, or one of a file that is not there
function addonFileOf(addon, href) {
    if (!href.startsWith(`${addon.origin}/`)) {
        return null;
    }

    const file = new URL(`.${new URL(href).pathname}`, addon.root);

    return existsSync(file) ? file : null;
}

// the members of XMLHttpRequest and of its upload that have no model
const XHR_OTHER_MEMBERS = ['readyState', 'response', 'responseType', 'responseURL', 'responseXML', 'timeout', 'withCredentials', 'abort', 'getResponseHeader', 'overrideMimeType', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'onreadystatechange', 'onloadstart', 'onloadend', 'ontimeout'];
const XHR_UPLOAD_OTHER_MEMBERS = ['addEventListener', 'removeEventListener', 'dispatchEvent', 'onloadstart', 'onload', 'onloadend', 'onerror', 'onabort', 'ontimeout'];
const XHR_NORMALIZED_METHODS = ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'POST', 'PUT']; // the methods written in any case (the Fetch standard)

// XMLHttpRequest of a page over profile.network: what an upload with a progress uses of it, by the XMLHttpRequest
// standard (MDN) - open, setRequestHeader, send of a string or of nothing, the handlers upload.onprogress,
// onprogress, onload, onerror and onabort, status, statusText, responseText, getAllResponseHeaders. A handler gets what the
// standard promises whatever the pace of the network: the body is sent - one progress of the upload, with all of it; the
// answer is read - one progress, then load; the handler of profile.network throws, or the body of its answer cannot be
// read - error. The clock stands while that handler answers and while its answer is read; a page that is closed meanwhile
// gets no event
function createXMLHttpRequest(context) {
    const {addon} = context;
    const {profile} = addon;
    const {clock} = profile;

    function notModeled(what) {
        throw new NotModeledError(profile, 'XMLHttpRequest', what);
    }

    // the handler of an event of the request or of its upload gets a progress event; one that throws is reported to the window
    function fire(target, type, loaded = 0, total = 0) {
        const handler = target[`on${type}`];

        if (isFunction(handler)) {
            runAsPage(context, () => handler.call(target, {type, target, lengthComputable: total > 0, loaded, total}));
        }
    }

    class XMLHttpRequestUpload {
        onprogress = null;
    }

    class XMLHttpRequest {
        #request = null; // {method, url, headers} of open()
        #isSent = false;
        #response = null; // {status, statusText, headers, text} once the answer is read

        upload = new XMLHttpRequestUpload;
        onprogress = null;
        onload = null;
        onerror = null;
        onabort = null;

        get status() {
            return this.#response?.status ?? 0;
        }

        get statusText() {
            return this.#response?.statusText ?? '';
        }

        get responseText() {
            return this.#response?.text ?? '';
        }

        open(method, url, isAsync = true, ...credentials) {
            assertOpen(context, 'XMLHttpRequest.open');

            if (!isString(method) || isAsync !== true || credentials.length) {
                notModeled('open() of a synchronous request, or with a user name');
            }

            this.#request = {
                method: XHR_NORMALIZED_METHODS.includes(method.toUpperCase()) ? method.toUpperCase() : method,
                url: new URL(String(url), context.location.href),
                headers: new Headers,
            };
            this.#isSent = false;
            this.#response = null;
        }

        // a header named twice has both values, joined
        setRequestHeader(name, value) {
            this.#assertNotSent();
            this.#request.headers.append(name, value);
        }

        send(body = null) {
            assertOpen(context, 'XMLHttpRequest.send');
            this.#assertNotSent();

            const {method, url, headers} = this.#request;

            if (body !== null && !isString(body)) {
                notModeled('a body that is not a string');
            }

            if (url.href.startsWith(`${addon.origin}/`)) {
                notModeled('a request to a file of the add-on');
            }

            const handler = networkHandlerOf(profile, 'XMLHttpRequest', url.href);
            const sent = ['GET', 'HEAD'].includes(method) ? null : body; // such a request has no body
            const sentLength = sent === null ? 0 : new TextEncoder().encode(sent).length;
            const request = new Request(url, {method, headers, body: sent});
            const isUploadTold = isFunction(this.upload.onprogress); // the upload tells its events when it was listened to at send()

            this.#isSent = true;

            schedule(clock, TRIP, 'the request of XMLHttpRequest', async () => {
                if (sent !== null && isUploadTold) {
                    fire(this.upload, 'progress', sentLength, sentLength);
                }

                // the network fails, or the body of its answer cannot be read: a network error (the XMLHttpRequest standard)
                let response;
                let text;

                try {
                    response = await forOpenPage(context, askNetwork(profile, handler, request));
                    text = await forOpenPage(context, hold(clock, response.text()));
                } catch {
                    fire(this, 'error');

                    return;
                }

                const received = new TextEncoder().encode(text).length;
                const length = Number(response.headers.get('content-length'));
                const total = isInteger(length) ? length : 0;

                this.#response = {status: response.status, statusText: response.statusText, headers: response.headers, text};
                fire(this, 'progress', received, total);
                fire(this, 'load', received, total);
            }, {owner: context});
        }

        // the headers by their names, in lower case, a line each
        getAllResponseHeaders() {
            return [...this.#response?.headers ?? []]
                .sort(([name], [other]) => name.toUpperCase() < other.toUpperCase() ? -1 : 1)
                .map(([name, value]) => `${name}: ${value}\r\n`)
                .join('');
        }

        #assertNotSent() {
            if (!this.#request || this.#isSent) {
                throw new DOMException('XMLHttpRequest state must be OPENED.', 'InvalidStateError');
            }
        }
    }

    for (const [holder, members] of [[XMLHttpRequest, XHR_OTHER_MEMBERS], [XMLHttpRequestUpload, XHR_UPLOAD_OTHER_MEMBERS]]) {
        for (const member of members) {
            const refuse = () => notModeled(`${holder.name}.${member}`);

            Object.defineProperty(holder.prototype, member, {get: refuse, set: refuse});
        }
    }

    return XMLHttpRequest;
}

// setTimeout and setInterval of a page on the clock of the profile; the delay is a long, so what does not fit one is 0, and a
// handler that throws is reported to the window (the HTML standard). An interval is of the calendar, and its period is 1 ms
// at the least: the step of the clock
function createTimers(context) {
    const {clock} = context.addon.profile;
    const records = new Map; // the id of a timer → its record on the clock
    let lastId = 0;

    function setTimer(isInterval, handler, delay = 0, ...args) {
        const name = isInterval ? 'setInterval' : 'setTimeout';

        assertOpen(context, name);

        if (!isFunction(handler)) {
            throw new NotModeledError(context.addon.profile, name, 'a handler that is not a function');
        }

        const id = ++lastId;
        const ms = Math.max(delay | 0, isInterval ? 1 : 0);

        function run() {
            if (!isInterval) {
                records.delete(id);
            }

            runAsPage(context, () => handler(...args));
        }

        records.set(id, schedule(clock, ms, `${name}(${ms})`, run, {owner: context, calendar: isInterval, period: isInterval ? ms : null}));

        return id;
    }

    function clearTimer(id) {
        cancel(clock, records.get(id));
        records.delete(id);
    }

    return {
        setTimeout: (...args) => setTimer(false, ...args),
        clearTimeout: clearTimer,
        setInterval: (...args) => setTimer(true, ...args),
        clearInterval: clearTimer,
    };
}

// Date of a page: new Date() and Date.now() read the clock of the profile, the objects are those of the real Date
function createDate(clock) {
    function Date(...args) {
        if (!new.target) {
            return new RealDate(clock.time).toString();
        }

        return args.length ? new RealDate(...args) : new RealDate(clock.time);
    }

    Date.prototype = RealDate.prototype;
    Date.now = () => clock.time;
    Date.parse = RealDate.parse;
    Date.UTC = RealDate.UTC;

    return Date;
}

// crypto of a page is the real one; the methods of subtle work in the threads of Node, and the clock stands until they settle
function createCrypto(clock) {
    return Object.freeze({
        randomUUID: () => crypto.randomUUID(),
        getRandomValues: array => crypto.getRandomValues(array),
        subtle: new Proxy(crypto.subtle, {
            get: (subtle, name) => isFunction(subtle[name]) ? (...args) => hold(clock, subtle[name](...args)) : subtle[name],
        }),
    });
}

// ─────────────────────────────────────────── the clock and what is to come ───────────────────────────────────────────

function createClock(time) {
    return {
        time,
        records: [], // what is to come: the records of schedule
        lastOrder: 0,
        steps: 0, // the records that ran
        holds: 0, // the real asynchronous work the stub gave a context
        isPumping: false,
    };
}

// a record of what is to come: an answer, an event, a timer. owner - the context it leaves with; calendar - an interval or an
// alarm: it runs when the clock passes its moment and never moves the clock itself; period - it comes again that much later
function schedule(clock, delay, title, run, {owner = null, calendar = false, period = null} = {}) {
    const record = {
        moment: clock.time + delay,
        order: ++clock.lastOrder,
        title,
        run,
        owner,
        calendar,
        period,
        origin: new Error, // the place that scheduled it, for the list of a profile that does not settle
    };

    // nothing of a closed page runs: what comes for it later, the answer of a model that waited, is not kept
    if (!owner?.closed) {
        clock.records.push(record);
        pump(clock);
    }

    return record;
}

function cancel(clock, record) {
    const index = clock.records.indexOf(record);

    if (index >= 0) {
        clock.records.splice(index, 1);
    }
}

const isEarlier = (record, other) => record.moment < other.moment || (record.moment === other.moment && record.order < other.order);
const isQuiet = clock => !clock.holds && clock.records.every(record => record.calendar);

// the earliest record that is not of the calendar, or the earliest of the calendar when the clock reaches its moment on its
// way there; none without a record that is not of the calendar
function nextRecord(clock) {
    let next = null;
    let due = null;

    for (const record of clock.records) {
        if (record.calendar) {
            due = !due || isEarlier(record, due) ? record : due;
        } else {
            next = !next || isEarlier(record, next) ? record : next;
        }
    }

    return next && due?.moment <= next.moment ? due : next;
}

// one record per real task: between two records every promise of the pages has run
function pump(clock) {
    if (clock.isPumping || clock.holds || isQuiet(clock)) {
        return;
    }

    clock.isPumping = true;

    setImmediate(() => {
        clock.isPumping = false;

        const record = clock.holds ? null : nextRecord(clock);

        if (record) {
            clock.time = Math.max(clock.time, record.moment);
            clock.steps++;

            if (record.period === null) {
                cancel(clock, record);
            }

            // a record of a context - its timer, an answer to it - runs as its code; any other runs outside every context
            runningContext.run(record.owner ?? undefined, record.run);

            // not cleared by its own run
            if (record.period !== null && clock.records.includes(record)) {
                record.moment = clock.time + record.period;
                record.order = ++clock.lastOrder;
            }
        }

        pump(clock);
    });
}

// the clock stands while the promise is pending: real work must not be overtaken by the records
function hold(clock, promise) {
    clock.holds++;

    return promise.finally(() => {
        clock.holds--;
        pump(clock);
    });
}

// the clock runs until nothing but the calendar is to come. A handler of the test that waits for it would wait for good:
// the clock stands until that handler answers. That is a mistake of the test, and the add-on may swallow the error the
// handler passes on, so the profile keeps it and the end of the test fails with it
async function settled(profile) {
    const {clock} = profile;

    if (runningTestHandler.getStore()) {
        throw mistakeOf(profile, 'The profile cannot settle: a handler of the test waits for the clock, and the clock stands until that handler answers');
    }

    const limit = clock.steps + STEP_LIMIT;

    do {
        await new Promise(resolve => setImmediate(resolve)); // the promises of the pages run: what they schedule is seen

        if (clock.steps > limit) {
            throw new Error(describeUnsettled(clock));
        }
    } while (!isQuiet(clock));
}

function describeUnsettled(clock) {
    const SHOWN = 20;
    const isForeignFrame = line => !line.includes('browser-stub.js') && !line.includes('node:');
    const waiting = clock.records.toSorted((record, other) => isEarlier(record, other) ? -1 : 1);

    const lines = waiting.slice(0, SHOWN).map(record => {
        const place = record.origin.stack.split('\n').slice(1).filter(isForeignFrame).slice(0, 2).map(line => line.trim()).join(' ◁ ');

        return `    ${record.title}${record.calendar ? ' (of the calendar)' : ''}, in ${record.moment - clock.time} ms, scheduled ${place || 'by the stub'}`;
    });

    return `The profile has not settled after ${STEP_LIMIT} records of its clock: a chain of timers or of calls that never ends, or a calendar too dense for the wait. ${waiting.length} still to come:\n${lines.join('\n')}`;
}

function toMilliseconds(duration) {
    return isInteger(duration) ? duration : Object.entries(duration).reduce((ms, [unit, count]) => ms + count * DURATION_UNITS[unit], 0);
}

// ───────────────────────────────────────────── the profile, add-ons, contexts ─────────────────────────────────────────────

// an argument of a tool of the test: its name, its form - the check and its words - and whether it may be left out, as
// undefined or null
const required = (name, [isValid, form]) => ({name, isValid, form, isOptional: false});
const optional = (name, [isValid, form]) => ({name, isValid, form, isOptional: true});

// the forms of the arguments of the tools
const FORMS = Object.freeze({
    string: [isString, 'a string'],
    function: [isFunction, 'a function'],
    object: [isPlainObject, 'an object'],
    boolean: [isBoolean, 'a boolean'],
    id: [isInteger, 'a whole number'],
    index: [index => isInteger(index, -1), 'a whole number, -1 for the end'],
    anything: [value => value !== undefined, 'something'],
    methodName: [name => kindOfName(name) === FUNCTION, 'a name of a function of browser.*'],
    browserName: [name => kindOfName(name) !== null, 'a name of browser.*'],
    model: [model => isFunction(model) || isPlainObject(model), 'a function or an object'],
    address: [address => isString(address) && URL.canParse(address), 'an address'],
    pagePath: [path => isString(path) && path.startsWith('/'), 'a path from the root of the add-on'],
    // the mark of the context rides in the fragment
    moduleSpecifier: [specifier => isString(specifier) && specifier.startsWith('/') && !specifier.includes('#'), 'a path from the root of the add-on without a fragment'],
    applicationName: [name => isString(name) && NATIVE_APPLICATION_REGEXP.test(name), 'a name of a native application'],
    context: [context => isPlainObject(context) && Boolean(context.addon?.contexts.includes(context)), 'a context of the profile'],
    duration: [duration => isInteger(duration) || (isPlainObject(duration) && Object.entries(duration).every(([unit, count]) => Object.hasOwn(DURATION_UNITS, unit) && isInteger(count))), `ms or an object of ${Object.keys(DURATION_UNITS).join(', ')}`],
    menuItemId: [id => isString(id) || isInteger(id), 'a string or a whole number'],
    strings: [values => isListOf(values, isString), 'a list of strings'],
    color: [color => TAB_GROUP_COLORS.includes(color), 'a color of a native group'],
    title: [title => isString(title) && title.length > 0, 'a string of a character at least'],
    extensionInfo: [info => isPlainObject(info) && isString(info.id), 'an object with the id of an extension'],
});

// the tools of a test, by their owner: the arguments of each in their places. A tool checks their form at the call, before
// it does anything; what is wrong with the state of the profile the tool itself finds. Arguments over them are not looked
// at: a tool goes into map and forEach as it is
const TOOL_RULES = {
    'profile': {
        restart: [],
        tab: [required('name', FORMS.string)],
        tabGroup: [required('name', FORMS.string)],
        snapshot: [],
        network: [required('url', FORMS.address), required('handler', FORMS.function)],
        host: [required('name', FORMS.applicationName), required('handler', FORMS.function)],
        extension: [required('id', FORMS.string)],
        settled: [],
        wait: [required('duration', FORMS.duration)],
        calls: [optional('name', FORMS.methodName)],
        fail: [required('name', FORMS.methodName), required('error', FORMS.anything), optional('options', FORMS.object)],
        handle: [required('name', FORMS.browserName), optional('model', FORMS.model)],
        latency: [required('name', FORMS.methodName), required('ms', FORMS.id)],
    },
    'profile.addon': {
        background: [],
        open: [required('path', FORMS.pagePath), optional('options', FORMS.object)],
        contentScript: [required('tabId', FORMS.id)],
        reload: [],
        disable: [],
        enable: [],
    },
    'profile.extension(id)': {
        onMessage: [required('handler', FORMS.function)],
        sendMessage: [required('message', FORMS.anything)],
    },
    'profile.user': {
        click: [required('context', FORMS.context), required('handler', FORMS.function)],
        answerPermissionRequest: [required('isAllowed', FORMS.boolean)],
        grantPermission: [required('permission', FORMS.string)],
        revokePermission: [required('permission', FORMS.string)],
        clickNotification: [required('id', FORMS.string)],
        closeNotification: [required('id', FORMS.string)],
        pressCommand: [required('name', FORMS.string)],
        clickMenu: [required('id', FORMS.menuItemId), optional('info', FORMS.object), optional('contexts', FORMS.strings), optional('tabId', FORMS.id)],
        clickButton: [],
        closeTab: [required('tabId', FORMS.id)],
        restoreClosedWindow: [],
        moveTab: [required('tabId', FORMS.id), required('index', FORMS.id)],
        detachTab: [required('tabId', FORMS.id)],
        collapseGroup: [required('groupId', FORMS.id)],
        expandGroup: [required('groupId', FORMS.id)],
        recolorGroup: [required('groupId', FORMS.id), required('color', FORMS.color)],
        renameGroup: [required('groupId', FORMS.id), required('title', FORMS.title)],
        moveGroup: [required('groupId', FORMS.id), required('index', FORMS.index)],
        ungroupTabs: [required('groupId', FORMS.id)],
        deleteGroup: [required('groupId', FORMS.id)],
        moveGroupToNewWindow: [required('groupId', FORMS.id)],
        answerSaveAs: [required('isSaved', FORMS.boolean)],
        enableExtension: [required('id', FORMS.string)],
        disableExtension: [required('id', FORMS.string)],
        installExtension: [required('info', FORMS.extensionInfo)],
        removeExtension: [required('id', FORMS.string)],
    },
    'context': {
        import: [required('specifier', FORMS.moduleSpecifier)],
        close: [],
    },
};

// what a value of a call of the test is, in the text of an error
function shownValue(value) {
    try {
        return isString(value) || isPlainObject(value) || Array.isArray(value) ? JSON.stringify(value) : String(value);
    } catch {
        return String(value);
    }
}

// the arguments of a tool of the test against its rules: a missing one and one of another form throw
function checkToolArgs(tool, rules, args) {
    for (const [index, {name, isValid, form, isOptional}] of rules.entries()) {
        const value = args[index];
        const isLeftOut = value === undefined || (isOptional && value === null);

        if (isLeftOut ? !isOptional : !isValid(value)) {
            const problem = isLeftOut ? `is missing, ${form}` : `is not ${form}: ${shownValue(value)}`;

            throw new Error(`${tool}(${rules.map(rule => rule.name).join(', ')}): "${name}" ${problem}`);
        }
    }
}

// every tool of the object, a function of its own, checks its arguments by TOOL_RULES first; a tool without a rule and a
// rule without a tool throw while the object is made
function withToolRules(owner, object) {
    const rules = TOOL_RULES[owner];
    const tools = Object.entries(Object.getOwnPropertyDescriptors(object)).filter(([, {value}]) => isFunction(value)).map(([name]) => name);

    for (const name of tools) {
        if (!Object.hasOwn(rules, name)) {
            throw new Error(`The tool ${owner}.${name} has no rule in TOOL_RULES`);
        }
    }

    for (const name of Object.keys(rules)) {
        if (!tools.includes(name)) {
            throw new Error(`TOOL_RULES has a rule of ${owner}.${name}, a tool that is not there`);
        }
    }

    for (const name of tools) {
        const tool = object[name];

        // an optional argument left out as null goes to the tool as undefined: its default applies
        object[name] = (...args) => {
            checkToolArgs(`${owner}.${name}`, rules[name], args);

            return tool.apply(object, args.map((arg, index) => arg === null && rules[name][index]?.isOptional ? undefined : arg));
        };
    }

    return object;
}

function assertOpen(context, action) {
    if (context.closed) {
        throw new Error(`${action}: the context ${context.location.pathname} is closed`);
    }
}

// the manifest.json of the add-on: the file, with the keys the launch gives laid over it, each in place of the whole key of
// the file. A key given as null leaves the manifest, as the schema reads the null of an optional key (the Firefox sources:
// Schemas.sys.mjs, ObjectType.checkProperty)
function readManifestFile(root, changes) {
    const file = {...JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8')), ...structuredClone(changes)};

    for (const [key, value] of Object.entries(changes)) {
        if (value === null) {
            delete file[key];
        }
    }

    return file;
}

// the manifest as the browser keeps it and runtime.getManifest() gives it (docs/BEHAVIOR-API.md §5): the file normalized by
// the schema - every key of it, the addresses resolved against the root, the fragment kept, the strings of localize
// translated (the Firefox sources: Extension.sys.mjs, _getNormalizedManifest; ExtensionCommon.sys.mjs, LocaleData.localize)
// - then what parseManifest of Extension.sys.mjs changes in the manifest of an extension of MV2 on the desktop
function parseManifest(addon, file) {
    const {origin} = addon;

    if (file.manifest_version !== 2) {
        notModeledByTool('the manifest of the add-on: a manifest of a version other than 2', 'launch');
    }

    const manifest = normalizeManifest(file, {
        url: `${origin}/`,
        manifestVersion: file.manifest_version,
        preprocessors: {
            localize: value => value.replace(MANIFEST_MESSAGE_REGEXP, (match, name) => localizeMessage(addon, name, [], match)),
        },
        // the pages of the add-on and of the web, which its manifest names
        checkLoadURL: checkLoadURLOf(origin, ['http:', 'https:']),
        hasPermission: permission => file.permissions?.includes(permission) ?? false,
        notModeled: what => notModeledByTool(`the manifest of the add-on: ${what}`, 'launch'),
    });

    // browser_specific_settings is the key of the manifest, applications the one the code of the browser reads
    if (manifest.browser_specific_settings?.gecko) {
        manifest.applications = manifest.browser_specific_settings;
    }

    manifest.name = manifest.name.slice(0, 75); // EXT_NAME_MAX_LEN

    // browser_style of MV2, its default where the manifest has none (#parseBrowserStyleInManifest)
    if (manifest.options_ui?.open_in_tab) {
        manifest.options_ui.browser_style = false;
    } else if (manifest.options_ui) {
        manifest.options_ui.browser_style ??= true;
    }

    for (const [key, byDefault] of [['browser_action', false], ['page_action', false], ['sidebar_action', true]]) {
        if (manifest[key]) {
            manifest[key].browser_style ??= byDefault;
        }
    }

    // an add-on that is not privileged and not temporary has its host permissions granted by the user
    if (!addon.isTemporary) {
        manifest.granted_host_permissions = false;
    }

    manifest.optional_permissions = manifest.optional_permissions.filter(permission => permission !== 'userScripts'); // PERMS_NOT_IN_MV2

    return manifest;
}

// the uuid of the next extension of the profile: the same at every run
const createUuid = profile => `00000000-0000-4000-8000-${String(++profile.lastUuidNumber).padStart(12, '0')}`;

function createAddon(profile, root, {permissions, localStorage, storage, installed, temporary, manifest}) {
    const uuid = createUuid(profile);
    const origin = `moz-extension://${uuid}`;
    const file = readManifestFile(root, manifest);
    const addon = {
        profile,
        root,
        uuid,
        origin,
        manifest: null, // the manifest as the browser keeps it, parseManifest: it translates with the locales of the add-on
        changedManifestFile: Object.keys(manifest).length ? file : null, // manifest.json as a page reads it, when the launch changed it; null - the file of the disk
        // the id the browser makes up for a manifest without one is not modeled
        id: file.browser_specific_settings?.gecko?.id ?? notModeledByTool('the manifest of the add-on: no browser_specific_settings.gecko.id', 'launch'),
        permissions: new Set(permissions), // the optional ones that are granted
        hostMatchers: [], // the host permissions of the manifest: whether an address fits each
        localStorage: createWebStorage(localStorage),
        storage: { // the areas of browser.storage, a key → its value
            local: new Map(Object.entries(structuredClone(storage.local ?? {}))),
            sync: new Map(Object.entries(structuredClone(storage.sync ?? {}))),
            session: new Map(Object.entries(structuredClone(storage.session ?? {}))),
        },
        channels: new Set, // the open BroadcastChannel objects of its contexts
        containerStores: new Map, // the store of a container → {localStorage, channels} of its pages in the tabs of that container
        alarms: new Map, // the name of an alarm → {name, periodInMinutes, scheduledTime, record}
        contexts: [], // every context it opened, in the order of opening, the closed ones too
        locales: listLocales(root, file.default_locale, profile.locale),
        messages: new Map, // a locale → its messages, read at the first need
        isTemporary: temporary,
        isEnabled: true, // false while the user has it switched off
        // what the browser keeps only while the add-on runs, startAddonRun
        notifications: null, // the notifications the browser lists: an id → {id, options, isShown, shownStep, isReplacing}
        unlistedAlerts: new Set, // the ids of the alerts that are on the screen though the browser does not list them: of the system, they stay over a reload of the add-on
        nextNotificationNumber: 0, // the id of the next notification created without one
        browserAction: null, // the values of the button: {globals, windows: a window → its values, tabs: a tab → its values}
        sidebarAction: null, // the values of the sidebar, the same
        menus: null, // {items: the id of a menu item → the item, root: the hidden item the top ones hang under}
        lastMenuAutoId: 0, // the id the browser gave last to a menu item created without one
        installed: toInstalledDetails(installed, temporary, file.version), // runtime.onInstalled of the background that starts next
        // the background that starts next starts with the browser, and gets runtime.onStartup: an installed add-on the launch
        // names no install or update of, and any add-on after profile.restart()
        isBrowserStart: !installed && !temporary,
        // the event comes a trip after the background opens (docs/BEHAVIOR-LIFECYCLE.md §2): to a listener the first run of
        // its modules added, not to one added after an answer of the browser
        background() {
            if (backgroundOf(addon)) {
                throw new Error('The background is already open');
            }

            const background = openContext(addon, new URL(origin + GENERATED_BACKGROUND_PAGE), VIEW.BACKGROUND);

            if (addon.installed) {
                emit(addon, 'runtime.onInstalled', [addon.installed], TRIP);
                addon.installed = null;
            }

            // a background that starts with the browser (docs/BEHAVIOR-CREATE-TABS.md §55; MDN)
            if (addon.isBrowserStart) {
                emit(addon, 'runtime.onStartup', [], TRIP);
                addon.isBrowserStart = false;
            }

            return background;
        },
        // where the page lives is told by the manifest (docs/BEHAVIOR-API.md §5): the popup and the sidebar in the normal
        // window in focus, any other page in a tab. tabId - the tab that is on the page already; without
        // it the tab is a prop of the scene, added at the end of the normal window in focus with no event
        open(path, options = {}) {
            const {tabId} = applyRules(OPEN_RULES, options, `the options of profile.addon.open("${path}")`);

            // before the tab of the scene is added: openContext checks it once the tab is there
            assertEnabled(addon, `profile.addon.open("${path}")`);

            const url = new URL(origin + path);

            if (!addonFileOf(addon, url.href)) {
                throw new Error(`profile.addon.open("${path}"): no such file in the add-on`);
            }

            const view = PANEL_VIEWS.find(([, namespace, key]) => url.href === addon.manifest[namespace]?.[key])?.[0] ?? VIEW.TAB;

            if (view !== VIEW.TAB) {
                if (tabId !== null) {
                    throw new Error(`profile.addon.open("${path}"): the ${view} does not live in a tab`);
                }

                return openPanel(addon, sceneWindowOf(profile, `profile.addon.open("${path}")`), view, url, what => notModeledByTool(what, 'profile.addon.open'));
            }

            const tab = tabId === null
                ? addTab(profile, sceneWindowOf(profile, `profile.addon.open("${path}")`), {url: url.href})
                : pageTabOf(profile, tabId, url.href, `profile.addon.open("${path}")`);

            return openContext(addon, url, VIEW.TAB, {tab});
        },
        // the content script of the manifest in the page of a tab, its main frame: the tab is loaded on a web page
        contentScript(tabId) {
            const tab = pageTabOf(profile, tabId, null, `profile.addon.contentScript(${tabId})`);

            if (!/^https?:/.test(tab.url)) {
                notModeledByTool(`the content script: a tab on ${new URL(tab.url).protocol}, not on a web page`, 'profile.addon.contentScript');
            }

            return openContext(addon, new URL(tab.url), VIEW.CONTENT_SCRIPT, {tab});
        },
        // the reload runtime.reload() makes; resolves once the profile has settled
        reload() {
            assertEnabled(addon, 'profile.addon.reload()');
            reloadAddon(addon);

            return settled(profile);
        },
        // the user switches the add-on off in the manager of add-ons; resolves once the profile has settled
        disable() {
            assertEnabled(addon, 'profile.addon.disable()');
            showTabsHiddenBy(addon);
            stopAddon(addon);
            addon.isEnabled = false;

            return settled(profile);
        },
        // the user switches it on again: its next background gets no runtime.onInstalled (docs/BEHAVIOR-LIFECYCLE.md §1).
        // What lives only while the add-on runs is new already: stopAddon made it, and nothing touches it while the add-on
        // is off
        enable() {
            if (addon.isEnabled) {
                throw new Error('profile.addon.enable(): the add-on is enabled already');
            }

            addon.isEnabled = true;
            addon.installed = null;
        },
    };

    withToolRules('profile.addon', addon);
    addon.manifest = parseManifest(addon, file);

    // the host permissions of the manifest: the addresses whose tabs the add-on may read without the tabs permission, their
    // path left out (Extension.sys.mjs: ignorePath). Which tabs a gesture of the user opens to an add-on with activeTab is
    // not modeled
    {
        if (addon.manifest.permissions.includes('activeTab') && !addon.manifest.permissions.includes('tabs')) {
            notModeledByTool('the manifest of the add-on: the activeTab permission without the tabs one', 'launch');
        }

        addon.hostMatchers = addon.manifest.permissions.filter(isHostPermission).map(pattern => matcherOf(pattern, {ignorePath: true}) ?? notModeledByTool(`the manifest of the add-on: the host permission ${pattern}, a match pattern of another form than <all_urls> or scheme://host/path`, 'launch'));
    }

    for (const permission of permissions) {
        if (!isOptionalPermission(addon, permission)) {
            throw new Error(`"${permission}" is not an optional permission of the add-on`);
        }
    }

    checkGrantModeled(permissions, what => notModeledByTool(what, 'launch'));

    startAddonRun(addon);
    profile.addons.push(addon);

    return addon;
}

// what the browser keeps for an add-on only while it runs, new at every start: its notifications (ext-notifications.js,
// onShutdown), the values of its button and of its sidebar (ExtensionActions.sys.mjs, ext-sidebarAction.js), null for a
// manifest without its key, its menus (ext-menus.js, onShutdown; ExtensionMenus.sys.mjs, shouldPersistMenus: a persistent
// background keeps none)
function startAddonRun(addon) {
    const {name, browser_action: button, sidebar_action: sidebar} = addon.manifest;

    addon.notifications = new Map;
    addon.nextNotificationNumber = 0;
    addon.browserAction = button && createActionValues({
        enabled: true,
        title: button.default_title || name,
        popup: button.default_popup || '',
        badgeText: '',
        badgeBackgroundColor: [0xd9, 0, 0, 255],
    });
    addon.sidebarAction = sidebar && createActionValues({
        title: sidebar.default_title || name,
        panel: sidebar.default_panel || '',
    });
    addon.menus = {items: new Map, root: null};
}

// whether a page lives in a tab of a container
const isInContainer = tab => Boolean(tab) && tab.cookieStoreId !== DEFAULT_COOKIE_STORE;

// where the localStorage and the BroadcastChannel of a page live. A page of the add-on: those of the add-on. A content
// script: those of the page it runs in, not of the add-on (the HTML standard: they are of the origin). A page of the add-on
// in a tab of a container: those of that container, apart from the add-on's (docs/BEHAVIOR-CREATE-TABS.md §19)
function pageStoreOf(addon, view, tab) {
    const createStore = () => ({localStorage: createWebStorage(), channels: new Set});

    if (view === VIEW.CONTENT_SCRIPT) {
        return createStore();
    }

    return isInContainer(tab) ? addon.containerStores.getOrInsertComputed(tab.cookieStoreId, createStore) : addon;
}

// tab - the tab a page or a content script lives in; window - the window of a popup or of a sidebar. A disabled add-on
// has no page, whatever route opens one: a tool of the test, a click on its button, a shortcut
function openContext(addon, url, view, {tab = null, window = null} = {}) {
    assertEnabled(addon, `the ${view} ${url.pathname}`);

    const mark = `c${CONTEXTS.size + 1}`;
    const resources = new DisposableStack; // what ends with the page
    const location = createLocation(url, addon.profile);
    const uncaught = [];
    let reporting = false;

    // an error nobody caught is an error event of the window with the object itself (docs/BEHAVIOR-LISTENERS.md §2); a
    // handler that throws is not asked about its own error; an event nobody prevented is an error nobody handled
    function reportError(error) {
        const event = new ErrorEvent('error', {error, message: String(error), cancelable: true});

        if (!reporting) {
            reporting = true;
            self.dispatchEvent(event);
            reporting = false;
        }

        if (!event.defaultPrevented) {
            uncaught.push(error);
        }
    }

    // a promise the code of the context left rejected with no handler is an unhandledrejection event of the window (the HTML
    // standard, "notify about rejected promises"); an event nobody prevented is an error nobody handled
    function reportRejection(reason, promise) {
        const event = new PromiseRejectionEvent('unhandledrejection', {promise, reason, cancelable: true});

        self.dispatchEvent(event);

        if (!event.defaultPrevented) {
            uncaught.push(reason);
        }
    }

    const {clock} = addon.profile;
    const store = pageStoreOf(addon, view, tab);

    const context = {
        mark,
        addon,
        view,
        tab,
        // the window of the browser the page is shown in, none for the background
        get browserWindow() {
            return tab?.window ?? window;
        },
        uncaught,
        reportRejection,
        resources,
        listeners: new Map, // the name of an event of browser.* → its listeners in this context
        isHandlingUserInput: false, // inside profile.user.click
        location,
        crypto: createCrypto(clock),
        navigator: Object.freeze({platform: NAVIGATOR_PLATFORMS[addon.profile.platformInfo.os]}),
        localStorage: store.localStorage,
        channels: store.channels, // the open BroadcastChannel objects that hear each other
        sessionStorage: createWebStorage(),
        Date: createDate(clock),
        PromiseRejectionEvent,
        get closed() {
            return resources.disposed;
        },
        ...withToolRules('context', {
            import(specifier) {
                assertOpen(context, `import("${specifier}")`);

                const url = new URL(`.${specifier}`, addon.root);

                url.hash = mark;

                return runningContext.run(context, () => import(url.href)).catch(error => {
                    const [, name] = REDECLARED_REGEXP.exec(error?.message) ?? [];

                    if (CONTEXT_NAMES.includes(name)) {
                        throw new Error(`import("${specifier}"): a module of its graph declares "${name}" at its top level, a name of CONTEXT_NAMES: such a module does not load here`, {cause: error});
                    }

                    throw error;
                });
            },
            close() {
                assertOpen(context, 'close');
                self.dispatchEvent(new Event('unload'));
                resources.dispose();
            },
        }),
    };

    // the global of the page, self and window alike
    const self = new ContextEventTarget(context);

    context.self = context.window = self;
    Object.assign(context, createTimers(context));

    context.browser = createBrowser(context);
    context.BroadcastChannel = createBroadcastChannel(context);
    context.fetch = createFetch(context);
    context.XMLHttpRequest = createXMLHttpRequest(context);

    // of the globals a module of the add-on takes these from self and window too
    for (const name of ['crypto', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']) {
        self[name] = context[name];
    }

    // window.location = address is an assignment of location.href (the HTML standard)
    Object.defineProperty(self, 'location', {get: () => location, set: address => location.href = address, enumerable: true});

    self.reportError = reportError;

    // every name the modules take from the context has a value: a name of the list left without one would reach them as
    // undefined
    for (const name of CONTEXT_NAMES) {
        if (context[name] === undefined) {
            throw new Error(`The context has no "${name}" of CONTEXT_NAMES`);
        }
    }

    // nothing of a closed page runs: its timers and the answers on their way to it leave the clock
    resources.defer(() => clock.records = clock.records.filter(record => record.owner !== context));
    resources.defer(() => context.listeners.forEach(listeners => listeners.clear()));
    CONTEXTS.set(mark, context);
    addon.contexts.push(context);

    // the page of a tab: one at a time, gone with the tab
    if (tab) {
        tab.context = context;
        resources.defer(() => tab.context = null);
    }

    return context;
}

const isContentScript = context => context.view === VIEW.CONTENT_SCRIPT;

// the values the implementation gives the properties of the schemas that are not constants (MDN); lastError holds the
// refusal of a call while its callback runs (runCallback)
const PROPERTY_VALUES = Object.freeze({
    'runtime.id': context => context.addon.id,
    'runtime.lastError': () => null,
    'extension.lastError': () => null,
    // the stub has no private window
    'extension.inIncognitoContext': () => false,
});

// browser of a context: the names Firefox gives its kind of page under the manifest and the granted permissions of the
// add-on, out of the schemas (browser-stub-schemas.js, namesOf; docs/BEHAVIOR-API.md §1, §3, §4)
function createBrowser(context) {
    const browser = {};

    context.names = namesOf(pageOf(context, 'browser'));
    context.revoked = new WeakSet; // the functions whose names left browser: they refuse
    addNames(browser, context, context.names);

    return browser;
}

// names into browser of the context: a function calls its model, an event is the object of its listeners, a constant and
// an enumeration are their values, a property is the value of the implementation
function addNames(browser, context, names) {
    for (const [path, {functions, events, values, properties}] of Object.entries(names)) {
        const target = path.split('.').reduce((parent, part) => parent[part] ??= {}, browser);

        for (const name of functions) {
            const methodName = `${path}.${name}`;
            const method = (...args) => {
                // a function taken before its permission was removed refuses (docs/BEHAVIOR-API.md §7), at the call (the
                // Firefox sources: ExtensionChild.sys.mjs, revoke)
                if (context.revoked.has(method)) {
                    throw new Error('An exception was thrown');
                }

                return callMethod(context, methodName, args);
            };

            target[name] = method;
        }

        for (const name of events) {
            target[name] = createEvent(context, `${path}.${name}`);
        }

        Object.assign(target, values);

        for (const name of properties) {
            const valueOfProperty = PROPERTY_VALUES[`${path}.${name}`];

            if (valueOfProperty) {
                target[name] = valueOfProperty(context);
            } else {
                Object.defineProperty(target, name, {
                    configurable: true,
                    enumerable: true,
                    get() {
                        throw new NotModeledError(context.addon.profile, `${path}.${name}`, 'the value of the property');
                    },
                });
            }
        }
    }
}

// names leave browser of the context: their functions refuse from now on, the listeners of their events are gone, and the
// object of a path next has not leaves too (the Firefox sources: ExtensionChild.sys.mjs, revoke)
function removeNames(context, gone, next) {
    const deepestFirst = Object.entries(gone).sort(([path], [other]) => other.split('.').length - path.split('.').length);

    for (const [path, {functions, events, values, properties}] of deepestFirst) {
        const parts = path.split('.');
        const parent = parts.slice(0, -1).reduce((holder, part) => holder[part], context.browser);
        const target = parent[parts.at(-1)];

        for (const name of functions) {
            context.revoked.add(target[name]);
        }

        for (const name of [...functions, ...events, ...Object.keys(values), ...properties]) {
            delete target[name];
        }

        for (const name of events) {
            context.listeners.delete(`${path}.${name}`);
        }

        if (!Object.hasOwn(next, path)) {
            delete parent[parts.at(-1)];
        }
    }
}

// the names of names that other has not, by path; a path other has not at all is there whole, an empty one too: the
// names a change of the permissions brings to a page, or takes away
function subtractNames(names, other) {
    const rest = {};

    for (const [path, {functions, events, values, properties}] of Object.entries(names)) {
        const known = other[path];

        if (!known) {
            rest[path] = {functions, events, values, properties};
            continue;
        }

        const node = {
            functions: functions.filter(name => !known.functions.includes(name)),
            events: events.filter(name => !known.events.includes(name)),
            values: Object.fromEntries(Object.entries(values).filter(([name]) => !Object.hasOwn(known.values, name))),
            properties: properties.filter(name => !known.properties.includes(name)),
        };

        if (node.functions.length || node.events.length || Object.keys(node.values).length || node.properties.length) {
            rest[path] = node;
        }
    }

    return rest;
}

// what call.refuse throws out of a model
class Refusal {
    constructor(message) {
        this.message = message;
    }
}

// a refusal the browser answers from its parent process: the message alone, nothing of the place of the call
// (docs/BEHAVIOR-ERRORS.md §1)
function createRefusalError(message) {
    const error = new Error(message);

    error.fileName = 'undefined';
    error.lineNumber = 0;
    error.stack = '';

    return error;
}

// the arguments that cross between a page and the browser: a copy of each one, a function (a callback, sendResponse) as
// it is
const copyArgs = args => args.map(arg => isFunction(arg) ? arg : structuredClone(arg));

// what a page hands to the browser crosses as a structured clone, copy(). A value it cannot copy, a function inside an
// object, the page of an API may take off first (child-ext-menus.js, onclick of menus.update), any other call is refused
// by the clone: which of the two a method does is not modeled
function copyForBrowser(profile, name, copy) {
    try {
        return copy();
    } catch (error) {
        throw error?.name === 'DataCloneError' ? new NotModeledError(profile, name, 'a value a structured clone cannot copy') : error;
    }
}

// a value as the page passed it, for profile.calls: a copy of its arrays and plain objects with the functions and the getters
// in them as they are, which a structured clone does not take, a getter not read; anything else a structured clone, or the
// value itself when it cannot be one
function copyAsPassed(value, copies = new Map) {
    if (value === null || typeof value !== 'object') {
        return value;
    }

    if (copies.has(value)) {
        return copies.get(value);
    }

    if (Array.isArray(value) || isPlainObject(value)) {
        const copy = Array.isArray(value) ? [] : {};

        copies.set(value, copy);

        for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
            if (!descriptor.enumerable) {
                continue;
            }

            if (Object.hasOwn(descriptor, 'value')) {
                descriptor.value = copyAsPassed(descriptor.value, copies);
            }

            Object.defineProperty(copy, key, descriptor);
        }

        return copy;
    }

    try {
        return structuredClone(value);
    } catch {
        return value;
    }
}

// the answer of an async method called with a callback goes to the callback, and the call gives undefined: the result, or
// no argument with runtime.lastError set while the callback runs (the Firefox sources: Schemas.sys.mjs, getDescriptor;
// ExtensionCommon.sys.mjs, wrapPromise, withLastError)
function answerByCallback(context, callback, promise) {
    promise.then(result => runCallback(context, callback, null, [result]), error => runCallback(context, callback, error, []));
}

// a callback of the page runs as its code, with runtime.lastError set to the refusal of its call, null without one; a
// callback that throws is an error of its window
function runCallback(context, callback, lastError, args) {
    const {runtime, extension} = context.browser;

    runtime.lastError = extension.lastError = lastError;

    try {
        runAsPage(context, () => callback(...args));
    } finally {
        runtime.lastError = extension.lastError = null;
    }
}

// the error profile.fail prepared for the next call of the method
function takeFailure(profile, name) {
    const failure = profile.failures.get(name)?.[0];

    if (failure && --failure.times === 0) {
        profile.failures.get(name).shift();
    }

    return failure;
}

// whether a page may load an address, for the check of the schemas of Firefox: an address of these protocols and a page of
// the add-on itself; null for any other - whether the page may load it is not known
const checkLoadURLOf = (origin, protocols) => url => protocols.includes(new URL(url).protocol) || url.startsWith(`${origin}/`) || null;

// the page of a context as the check of the schemas of Firefox sees it (browser-stub-schemas.js); name - the method or the
// event a branch it cannot run is not modeled for
function pageOf(context, name) {
    const {addon} = context;

    return {
        url: context.location.href,
        envType: isContentScript(context) ? 'content_child' : 'addon_child',
        manifestVersion: addon.manifest.manifest_version,
        // http, https and blob addresses and the pages of the add-on itself: a published add-on relies on them (a
        // download of a blob:, the bookmarks of a site)
        checkLoadURL: checkLoadURLOf(addon.origin, ['http:', 'https:', 'blob:']),
        hasPermission: permission => hasPermission(addon, permission),
        notModeled(what) {
            throw new NotModeledError(addon.profile, name, what);
        },
    };
}

function callMethod(context, name, args) {
    assertOpen(context, `browser.${name}`);

    const {addon} = context;
    const {profile} = addon;
    const {clock} = profile;
    const scheme = METHODS.get(name) ?? profile.methodHandlers.get(name);
    // a method that goes to the browser hands it copies of the arguments, and the answer crosses back as a copy: the model
    // never holds an object of the page and the page never an object of the profile. Every call is recorded, one without a
    // model too
    const record = {name, context, args: args.map(arg => copyAsPassed(arg)), time: clock.time};

    profile.callRecords.push(record);

    // the page checks the arguments by the schemas of Firefox first, then the gesture, before the call leaves for the
    // browser (the Firefox sources: Schemas.sys.mjs, ExtensionChild.sys.mjs, callAsyncFunction): an argument of a wrong
    // form is told before a method without a model, and a failure of the test is not spent on such a call. The model gets
    // the arguments as the implementation of the API gets them
    let actuals;
    let callback;

    try {
        ({actuals, callback} = checkCall(name, args, pageOf(context, name)));

        if (!scheme) {
            throw new NotModeledError(profile, name);
        }

        // the browser quits and its last window is closed: what a call about its tabs and windows gives then is not
        // measured (docs/BEHAVIOR-LIFECYCLE.md §8)
        if (profile.isQuitting && !profile.windows.size && /^(tabs|windows|tabGroups|sessions)\./.test(name)) {
            throw new NotModeledError(profile, name, 'a call after the last window of a browser that quits has closed');
        }
    } catch (error) {
        record.error = error;
        throw error;
    }

    const events = {before: [], after: []};
    const latency = scheme.sync ? 0 : profile.latencies.get(name) ?? scheme.latency;

    // an event of the call goes by emit: one the browser takes an answer from is a slip of the model, met at once
    function addEvent(list, eventName, eventArgs) {
        sentSchemeOf(profile, eventName, false, `The model of "${name}"`);
        list.push([eventName, copyArgs(eventArgs)]); // as the model named them: what it changes later is not sent
    }

    const call = {
        profile,
        caller: {addon, context},
        latency,
        before: (eventName, ...eventArgs) => addEvent(events.before, eventName, eventArgs),
        after: (eventName, ...eventArgs) => addEvent(events.after, eventName, eventArgs),
        refuse(message) {
            throw new Refusal(message);
        },
        notModeled(what) {
            throw new NotModeledError(profile, name, what);
        },
        tellings: [], // the tellings of the strip of the call, tellingOf
    };

    // the model runs; what it changed of the native groups it has told by its end
    function runModel(args) {
        try {
            return scheme.run(call, ...args);
        } finally {
            assertToldAll(profile, call.tellings, `The model of "${name}"`);
        }
    }

    if (scheme.sync) {
        const failure = takeFailure(profile, name);

        try {
            if (failure) {
                throw failure.error;
            }

            const result = runModel(actuals);

            // the journal keeps the answer as it was given: the page may change the object it got
            record.result = copyAsPassed(result);

            return result;
        } catch (error) {
            record.error = error instanceof Refusal ? new Error(`The model of "${name}" refuses, but the method answers at once: such a method throws`) : error;
            throw record.error;
        }
    }

    const toCaller = promise => callback ? void answerByCallback(context, callback, promise) : promise;

    // the page itself refuses the call, at once and without a trip to the browser
    if (scheme.userGesture && !context.isHandlingUserInput) {
        record.error = new Error(`${name} may only be called from a user input handler`);

        return toCaller(Promise.reject(record.error));
    }

    let copies;

    try {
        copies = copyForBrowser(profile, name, () => copyArgs(actuals));
    } catch (error) {
        throw record.error = error;
    }

    const failure = takeFailure(profile, name);
    const {promise, resolve, reject} = Promise.withResolvers();
    const callerContext = runningContext.getStore(); // the code that called: the page, or the test itself

    // the events of the call and its answer, in the order the model named them. The answer settles as the code that called,
    // so a refusal that code leaves unhandled is its own: of the page, or of the test
    function answer(key, value) {
        const settle = key === 'result' ? resolve : reject;

        events.before.forEach(([eventName, eventArgs]) => emit(addon, eventName, eventArgs, latency));

        // the journal keeps the answer as it was given: the page may change the object it got
        schedule(clock, latency, `the answer of ${name}`, () => runningContext.run(callerContext, () => {
            record[key] = key === 'result' ? copyAsPassed(value) : value;
            settle(value);
        }), {owner: context});

        events.after.forEach(([eventName, eventArgs]) => emit(addon, eventName, eventArgs, latency));
    }

    const refuse = error => answer('error', error instanceof Refusal ? createRefusalError(error.message) : error);
    const copyAnswer = scheme.sharedAnswer ? value => value : structuredClone;

    if (failure) {
        answer('error', failure.error);

        return toCaller(promise);
    }

    let result;

    try {
        result = runModel(copies);
    } catch (error) {
        if (!(error instanceof Refusal)) {
            record.error = error;
            throw error;
        }

        refuse(error);

        return toCaller(promise);
    }

    // a model that waits, for the user or for work of its own, answers once its promise settles
    if (isPromise(result)) {
        result.then(copyAnswer).then(value => answer('result', value), refuse);
    } else {
        answer('result', copyAnswer(result));
    }

    return toCaller(promise);
}

// the order the listeners of all events were added in: the listeners of an event → a listener → its number
const LISTENER_NUMBERS = new WeakMap;
let lastListenerNumber = 0;

// the three methods of an event over its listeners, a listener → the arguments of addListener after it;
// checkListener(listener) throws for a listener the event does not take, listenerArgsOf(args) gives the arguments of
// addListener the listener is kept with, or throws when it cannot be added
function createEventApi(listeners, {checkListener = () => {}, listenerArgsOf = args => args} = {}) {
    const numbers = LISTENER_NUMBERS.getOrInsertComputed(listeners, () => new Map);

    return {
        // a listener added again keeps the arguments of its first add (the Firefox sources: ExtensionChild.sys.mjs,
        // ProxyAPIImplementation.addListener; ExtensionCommon.sys.mjs, EventManager.addListener)
        addListener(listener, ...args) {
            checkListener(listener);

            const listenerArgs = listenerArgsOf(args);

            if (!listeners.has(listener)) {
                numbers.set(listener, ++lastListenerNumber);
                listeners.set(listener, listenerArgs);
            }
        },
        removeListener(listener) {
            checkListener(listener);
            listeners.delete(listener);
            numbers.delete(listener);
        },
        hasListener(listener) {
            checkListener(listener);

            return listeners.has(listener);
        },
    };
}

// the listeners of an event of browser.* belong to the context and leave with it; the page checks the listener and the
// arguments of addListener by the schemas of Firefox (the Firefox sources: Schemas.sys.mjs, Event)
function createEvent(context, name) {
    const {profile} = context.addon;
    const listeners = context.listeners.getOrInsertComputed(name, () => new Map);

    return createEventApi(listeners, {
        checkListener: listener => checkListener(name, listener, pageOf(context, name)),
        listenerArgsOf(args) {
            assertOpen(context, `browser.${name}.addListener`);

            const listenerArgs = checkListenerArgs(name, args, pageOf(context, name));
            const scheme = eventSchemeOf(profile, name);

            if (!scheme) {
                throw new NotModeledError(profile, name);
            }

            if (listenerArgs.some(arg => arg !== null) && !scheme.filter) {
                throw new NotModeledError(profile, name, 'the arguments of addListener after the listener');
            }

            scheme.checkFilter?.({
                context,
                notModeled(what) {
                    throw new NotModeledError(profile, name, what);
                },
            }, ...listenerArgs);

            return listenerArgs;
        },
    });
}

const eventSchemeOf = (profile, name) => EVENTS.get(name) ?? profile.eventHandlers.get(name);

// the listeners of a context are called in the order they were added; a listener that throws stops nothing and is an error
// event of its window (docs/BEHAVIOR-LISTENERS.md §1, §2), with a copy of the error for an event with errorCopy (§4); a
// rejected promise a listener returns is nothing (§2), unless the browser takes the answer of the listeners. A listener
// removed on the way, or with its context, is not called. argsFor(outcome, shownArgs, listenerArgs) gives a listener its
// arguments, shownArgs - those of the event as the filter of the listener shows them, listenerArgs - those it was added
// with; entries - the listeners to call, all of them by default; what each listener did comes back: {result, threw,
// error} and what argsFor put into the outcome
function callListeners(context, listeners, scheme, eventArgs, argsFor, entries = [...listeners]) {
    const outcomes = [];

    for (const [listener, listenerArgs] of context.closed ? [] : entries) {
        const shown = listeners.has(listener) && (!scheme.filter || scheme.filter(listenerArgs, eventArgs, context));

        if (!shown) {
            continue;
        }

        const outcome = {result: undefined, threw: false, error: undefined};
        const wasHandlingUserInput = context.isHandlingUserInput;

        try {
            const args = argsFor(outcome, shown === true ? eventArgs : shown, listenerArgs);

            context.isHandlingUserInput ||= Boolean(scheme.userGesture);
            outcome.result = runningContext.run(context, () => listener(...args));

            if (!scheme.answer) {
                Promise.resolve(outcome.result).catch(() => {});
            }
        } catch (error) {
            outcome.threw = true;
            outcome.error = error;
            context.self.reportError(scheme.errorCopy ? copyThrown(context, error) : error);
        } finally {
            context.isHandlingUserInput = wasHandlingUserInput;
        }

        outcomes.push(outcome);
    }

    return outcomes;
}

// the copy of what a listener threw; what the browser puts into the error event for a thing that cannot be copied is not
// modeled, and the profile records that
function copyThrown(context, error) {
    try {
        return structuredClone(error);
    } catch {
        return new NotModeledError(context.addon.profile, 'the error event', 'the copy of a thrown thing that cannot be cloned');
    }
}

// what the sender of a message gets when a listener throws or rejects: an error with the message of the thrown one (the
// Firefox sources: ExtensionChild.sys.mjs, MessageEvent)
const toSenderError = error => new Error(error?.message ?? 'An unexpected error occurred');

// the scheme of an event that is sent; answered - the browser takes an answer from its listeners, and such an event goes by
// sendMessage or by ask, any other by emit; sender - who sends it, for the error
function sentSchemeOf(profile, name, isAnswered, sender = 'The browser') {
    const scheme = eventSchemeOf(profile, name);

    if (!scheme) {
        throw new Error(`${sender} sends "${name}", an event without a model`);
    }

    if (Boolean(scheme.answer) !== isAnswered) {
        throw new Error(`${sender} sends "${name}", which ${scheme.answer ? 'takes the answer of its listeners: it goes by sendMessage or by ask' : 'takes no answer: it goes by emit'}`);
    }

    return scheme;
}

// an event on its way to the contexts of the add-on: it leaves the browser now, with the arguments as they are now, to the
// contexts open now, and comes as a record of the clock. A page opened after it had no listener in the browser when it
// was sent: in the browser a page loads for many ms, and an event is on its way for less than one
function emit(addon, name, args, delay = 0) {
    const {profile} = addon;
    const scheme = sentSchemeOf(profile, name, false);
    const sentArgs = copyArgs(args);
    const contexts = openContextsOf(addon);

    schedule(profile.clock, delay, `the event ${name}`, () => dispatch(contexts, name, scheme, sentArgs));
}

// the event comes to the contexts, in the order they were opened, which the browser does not promise. Every listener gets a
// copy of the arguments of its own (docs/BEHAVIOR-LISTENERS.md §11), or the listeners of a context one copy for all of
// them, sharedArgs (§10); what a filter shows a listener instead of the arguments is its own. extraArgsOf(outcome) - what a
// listener gets after them; what each listener did comes back
function dispatch(contexts, name, scheme, args, extraArgsOf = () => []) {
    return contexts.flatMap(context => {
        const contextArgs = scheme.sharedArgs ? copyArgs(args) : null;

        return callListeners(context, context.listeners.get(name) ?? new Map, scheme, args, (outcome, shownArgs) => [
            ...contextArgs && shownArgs === args ? contextArgs : copyArgs(shownArgs),
            ...extraArgsOf(outcome),
        ]);
    });
}

// a message on its way to the listeners of the event in the contexts it is sent to, the ones open at the send (emit): each
// listener gets the arguments and a sendResponse of its own. The promise settles with what the answer of the scheme makes
// of their outcomes; nobody listens - the refusal of docs/BEHAVIOR-ERRORS.md §2. An error of a listener reaches the sender
// as its message
function sendMessage(addon, name, args, contexts) {
    const {profile} = addon;
    const scheme = sentSchemeOf(profile, name, true);
    const sentArgs = copyArgs(args);
    const {promise, resolve, reject} = Promise.withResolvers();

    schedule(profile.clock, TRIP, `the message of ${name}`, () => {
        const outcomes = dispatch(contexts, name, scheme, sentArgs, outcome => [(outcome.response = createResponse()).send]);

        if (outcomes.length) {
            Promise.resolve(scheme.answer(outcomes)).then(resolve, error => reject(toSenderError(error)));
        } else {
            reject(new Error(NO_RECEIVER_MESSAGE));
        }
    });

    return promise;
}

// an event the browser takes an answer from is told, now, to the open contexts of the add-on: every listener gets a copy of
// the arguments of its own (docs/BEHAVIOR-LISTENERS.md §12), and what comes back is what the answer of the scheme makes
// of what the listeners did, each with the arguments it was added with
function ask(addon, name, args) {
    const scheme = sentSchemeOf(addon.profile, name, true);
    const added = openContextsOf(addon).flatMap(context => {
        const listeners = context.listeners.get(name) ?? new Map;

        return Array.from(listeners, entry => ({context, listeners, entry, number: LISTENER_NUMBERS.get(listeners).get(entry[0])}));
    });
    // the browser keeps the listeners of such an event in one list, whatever page added each (WebRequest.sys.mjs)
    const outcomes = added.sort((one, other) => one.number - other.number).flatMap(({context, listeners, entry}) => {
        return callListeners(context, listeners, scheme, args, (outcome, shownArgs, listenerArgs) => {
            outcome.listenerArgs = listenerArgs;

            return copyArgs(shownArgs);
        }, [entry]);
    });

    return scheme.answer(outcomes, args);
}

// whether an open context of the add-on listens to the event
const isHeard = (addon, name) => openContextsOf(addon).some(context => context.listeners.get(name)?.size > 0);

// sendResponse of one listener of a message
function createResponse() {
    const {promise, resolve} = Promise.withResolvers();

    const response = {
        called: false,
        promise,
        send(value) {
            response.called = true;
            resolve(value);
        },
    };

    return response;
}

// the answers of the listeners of a message race, the first settled wins: a throw, a returned promise, true with a
// sendResponse later, a sendResponse called in the listener. A returned promise, and the sendResponse of a listener that
// returned true, settle a turn later than a throw and a sendResponse called at once. A string, an object, false are no
// answer; no answer at all is undefined (docs/BEHAVIOR-LISTENERS.md §3, §10)
function combineMessageAnswers(outcomes) {
    const settledLater = promise => new Promise((resolve, reject) => promise.then(resolve, reject));
    const answers = [];

    for (const {result, threw, error, response} of outcomes) {
        if (threw) {
            answers.push(Promise.reject(error));
        } else if (isPromise(result)) {
            answers.push(settledLater(result));
        } else if (result === true) {
            answers.push(settledLater(response.promise));
        } else if (response.called) {
            answers.push(response.promise);
        }
    }

    return answers.length ? Promise.race(answers) : undefined;
}

// the sender of a message and of a port: a page of the add-on or its content script, the main frame of its page
// (docs/BEHAVIOR-CREATE-TABS.md §56). Only a sender in a tab has tab and frameId, only one shown in a window of the
// browser has windowId (the Firefox sources: ExtensionParent.sys.mjs, getSender). contextId and documentId are not
// there: their values are not recorded
const createSender = context => ({
    id: context.addon.id,
    url: context.location.href,
    origin: context.location.origin,
    envType: isContentScript(context) ? 'content_child' : 'addon_child',
    ...context.tab && {tab: toTab(context.tab), frameId: 0},
    ...context.browserWindow && {windowId: context.browserWindow.id},
});

const openContextsOf = addon => addon.contexts.filter(context => !context.closed);
// the background of the add-on that is open, none without one
const backgroundOf = addon => addon.contexts.find(context => !context.closed && context.view === VIEW.BACKGROUND) ?? null;
// the pages of the add-on: its background and what lives in a tab, in the popup or in the sidebar
const openPagesOf = addon => openContextsOf(addon).filter(context => !isContentScript(context));
// who gets a message or a port of a context: the other pages of the add-on, never a content script
const openPagesBut = (addon, context) => openPagesOf(addon).filter(other => other !== context);

// one end of a port; othersOf() - the ends on its other side; send(message) - where a message of it goes, to those ends by
// default. Nothing queues a message: it goes to the listeners the other end has when it comes. A disconnect is told once,
// to the listeners port.onDisconnect has then, and never to the end that made it; a page that is closed disconnects its
// ports (docs/BEHAVIOR-CREATE-TABS.md §63, docs/BEHAVIOR-LIFECYCLE.md §9)
function createPortEnd(context, name, sender, othersOf, send = null) {
    const {clock} = context.addon.profile;

    // the listeners of an end get one copy of the message (the Firefox sources: ExtensionChild.sys.mjs,
    // Port.recvPortMessage, SimpleEventAPI.emit)
    function sendToOthers(message) {
        const data = copyForBrowser(context.addon.profile, 'port.postMessage', () => structuredClone(message));

        schedule(clock, TRIP, 'a message of a port', () => {
            for (const other of othersOf()) {
                if (!other.isDisconnected) {
                    const copy = structuredClone(data);

                    callListeners(other.context, other.onMessage, PORT_EVENT_SCHEME, [], () => [copy, other.port]);
                }
            }
        });
    }

    const end = {
        context,
        othersOf,
        isDisconnected: false,
        onMessage: new Map,
        onDisconnect: new Map,
        port: null,
    };

    end.port = {
        name,
        error: null,
        onMessage: createEventApi(end.onMessage),
        onDisconnect: createEventApi(end.onDisconnect),
        postMessage(message) {
            if (end.isDisconnected) {
                throw new Error(PORT_DISCONNECTED_MESSAGE);
            }

            (send ?? sendToOthers)(message);
        },
        disconnect() {
            if (end.isDisconnected) {
                return;
            }

            end.isDisconnected = true;

            schedule(clock, TRIP, 'the disconnect of a port', () => {
                for (const other of othersOf()) {
                    if (other.isDisconnected) {
                        continue;
                    }

                    // one of several ends that took the port leaves: what the end that connected and the ends that stay
                    // hear is not measured, the profile records that
                    if (other.othersOf().length > 1) {
                        new NotModeledError(context.addon.profile, 'runtime.connect', 'one of several receivers of a port disconnects');
                    } else {
                        hearPortDisconnect(other, null);
                    }
                }
            });
        },
    };

    if (sender) {
        end.port.sender = sender;
    }

    context.resources.defer(() => end.port.disconnect());

    return end;
}

function hearPortDisconnect(end, error) {
    end.isDisconnected = true;
    end.port.error = error;
    callListeners(end.context, end.onDisconnect, PORT_EVENT_SCHEME, [], () => [end.port]);
}

// the end of the test: the contexts are closed, the clock is empty, and the mistakes of the test and the errors nobody
// handled fail the test
function endProfile(profile) {
    const contexts = profile.addons.flatMap(addon => addon.contexts);

    for (const context of contexts) {
        if (!context.closed) {
            context.close();
        }
    }

    profile.clock.records.length = 0;

    const uncaught = contexts.flatMap(context => context.uncaught);
    const failures = [];

    if (profile.mistakes.length) {
        failures.push(`The test used the stub wrong where the add-on could swallow the error: ${profile.mistakes.join('; ')}`);
    }

    if (uncaught.length) {
        failures.push(`Nobody handled in the contexts of the profile: ${uncaught.join('; ')}`);
    }

    if (profile.notModeled.length) {
        failures.push(`The add-on asked the browser for what is not modeled, and the test did not expect it: ${profile.notModeled.join('; ')}`);
    }

    if (failures.length) {
        throw new AggregateError([...profile.mistakes, ...uncaught, ...profile.notModeled], failures.join('\n'));
    }
}

// ──────────────────────────────────────────────────────── runtime ────────────────────────────────────────────────────────

// (docs/BEHAVIOR-API.md §5)
defineMethod('runtime.getManifest', {
    run: call => structuredClone(call.caller.addon.manifest),
});

// the path goes after the root of the add-on as it is, "./" at its start included; one "/" at its start is dropped, and
// an address that begins with the root comes back as it is (the Firefox sources: ExtensionChild.sys.mjs, getURL)
defineMethod('runtime.getURL', {
    run(call, path) {
        const root = `${call.caller.addon.origin}/`;

        return path.startsWith(root) ? path : root + path.replace(/^\//, '');
    },
});

// (MDN)
defineMethod('runtime.getBrowserInfo', {
    run: call => call.profile.browserInfo,
});

// (MDN)
defineMethod('runtime.getPlatformInfo', {
    run: call => call.profile.platformInfo,
});

defineEvent('runtime.onInstalled', {});
// comes to the background that starts with the browser, after its first line (docs/BEHAVIOR-CREATE-TABS.md §55), and not
// to one that starts by an install, an update, a reload or an enable of the add-on (MDN)
defineEvent('runtime.onStartup', {});

// versions of dotted numbers, a part that is not there is 0; how the browser orders any other version is not modeled
function isNewerVersion(version, other) {
    const [parts, otherParts] = [version, other].map(text => text.split('.').map(Number));

    if (![...parts, ...otherParts].every(part => isInteger(part))) {
        notModeledByTool(`runtime.onInstalled: the order of the versions ${version} and ${other}`, 'launch');
    }

    for (let index = 0; index < Math.max(parts.length, otherParts.length); index++) {
        const difference = (parts[index] ?? 0) - (otherParts[index] ?? 0);

        if (difference) {
            return difference > 0;
        }
    }

    return false;
}

// what the background that starts gets in runtime.onInstalled; null - no event (docs/BEHAVIOR-LIFECYCLE.md §1; the Firefox
// sources: parent/ext-runtime.js). installed - what the launch says of the start; without it an installed add-on starts with
// the browser, no event, and a temporary one by its reload: it does not live through a restart of the browser
function toInstalledDetails(installed, isTemporary, version) {
    const details = installed ?? (isTemporary ? {reason: 'update', previousVersion: version} : null);

    if (details?.reason === 'update' && isNewerVersion(details.previousVersion, version)) {
        throw new Error(`launch: installed.previousVersion ${details.previousVersion} is newer than the add-on, a downgrade gives no runtime.onInstalled`);
    }

    return details && {...details, temporary: isTemporary};
}

function assertEnabled(addon, action) {
    if (!addon.isEnabled) {
        throw new Error(`${action}: the add-on is disabled`);
    }
}

// the tabs the add-on hid are shown when it is disabled (the Firefox sources: ext-tabs.js, onDisable; ExtensionParent.sys.mjs,
// shutdownExtension). Every hidden tab of a profile is one the add-on under test hid: no other extension acts here. The
// add-on goes down right after, nobody is told
function showTabsHiddenBy(addon) {
    for (const tab of addon.profile.tabs.values()) {
        if (tab.hidden) {
            tab.hidden = false;
            tab.window.changes++;
        }
    }
}

// the add-on stops: its pages close before its background (docs/BEHAVIOR-LIFECYCLE.md §9), storage.session is emptied (§10;
// MDN for a disable and for a restart of the browser), the alarms are gone (the Firefox sources: ext-alarms.js,
// onShutdown), and so is what lives only while the add-on runs
function stopAddon(addon) {
    const {profile} = addon;
    const open = openContextsOf(addon);
    const isBackground = context => context.view === VIEW.BACKGROUND;
    const pageTabs = [...profile.tabs.values()].filter(tab => !tab.discarded && tab.url.startsWith(`${addon.origin}/`));

    [...open.filter(context => !isBackground(context)), ...open.filter(isBackground)].forEach(context => context.close());

    // the browser closes the loaded tabs on the pages of the add-on, the discarded ones stay (docs/BEHAVIOR-CREATE-TABS.md
    // §48). The stop is no gesture of the user: what it leaves untold of a native group is met at its own end
    if (pageTabs.length) {
        const STOP = 'the stop of the add-on';
        const telling = tellingAtOnce(profile, what => notModeledByTool(what, STOP));

        try {
            removeTabs(profile, pageTabs, telling);
        } catch (error) {
            if (!(error instanceof NotModeledError)) {
                throw error;
            }

            profile.notModeled.push(error);
        }

        assertToldAll(profile, [telling], STOP);
    }

    addon.storage.session.clear();
    clearAlarms(addon);
    addon.isBrowserStart = false;
    startAddonRun(addon);
}

// a temporary add-on is installed anew, and its next background gets runtime.onInstalled of an update; an installed one is
// disabled and enabled: no event, and the tabs it hid are shown (docs/BEHAVIOR-LIFECYCLE.md §1; the Firefox sources:
// XPIDatabase.sys.mjs, reload)
function reloadAddon(addon) {
    if (!addon.isTemporary) {
        showTabsHiddenBy(addon);
    }

    stopAddon(addon);
    addon.installed = toInstalledDetails(null, addon.isTemporary, addon.manifest.version);
}

defineMethod('runtime.reload', {
    run(call) {
        const {addon} = call.caller;

        schedule(call.profile.clock, TRIP, 'the reload of the add-on', () => reloadAddon(addon));
    },
});

// the window of the background (MDN); none for a page in a tab of a container (docs/BEHAVIOR-CREATE-TABS.md §19)
defineMethod('runtime.getBackgroundPage', {
    sharedAnswer: true,
    run(call) {
        const background = backgroundOf(call.caller.addon);

        if (isInContainer(call.caller.context.tab)) {
            return null;
        }

        if (!background) {
            call.notModeled('no background is open');
        }

        return background.self;
    },
});

// a message goes to the listeners of the other contexts of the add-on, not to its own context (MDN); the first settled
// answer of all of them wins (docs/BEHAVIOR-LISTENERS.md §3, §10), a listener that throws gives its window a copy of the
// error (§4). With the id of another extension the message goes to that extension
for (const name of ['runtime.onMessage', 'runtime.onMessageExternal']) {
    defineEvent(name, {
        sharedArgs: true,
        answer: combineMessageAnswers,
        errorCopy: true,
    });
}

defineMethod('runtime.sendMessage', {
    run(call, ...args) {
        const {addon, context} = call.caller;
        // an empty object in the second place is read as the options, not as a message (the Firefox sources:
        // child/ext-runtime.js): such a call is not modeled
        const isToExtension = args.length === 2 && isString(args[0]) && isPlainObject(args[1]) && Object.keys(args[1]).length > 0;

        if (args.length !== 1 && !isToExtension) {
            call.notModeled('the arguments are not (message) or (extensionId, message)');
        }

        if (!isToExtension || args[0] === addon.id) {
            return sendMessage(addon, 'runtime.onMessage', [args.at(-1), createSender(context)], openPagesBut(addon, context));
        }

        return answerOfExtension(call.profile, call.profile.extensions.get(args[0]), args[1], createSender(context));
    },
});

// a port goes to runtime.onConnect of the other contexts of the add-on, each that listens gets an end of its own with the
// sender (docs/BEHAVIOR-CREATE-TABS.md §56). Nobody listens - the port is refused on the page a trip later: its
// port.onDisconnect with port.error (§63)
defineEvent('runtime.onConnect', {});

defineMethod('runtime.connect', {
    run(call, extensionId, connectInfo) {
        const {addon, context} = call.caller;
        const {clock} = call.profile;

        if (extensionId !== null) {
            call.notModeled('a port to another extension');
        }

        const name = connectInfo?.name ?? '';
        const receivers = [];
        const connector = createPortEnd(context, name, null, () => receivers);
        const pages = openPagesBut(addon, context); // the pages open at the call, as for a message (sendMessage)

        schedule(clock, TRIP, 'a port comes to runtime.onConnect', () => {
            for (const receiver of pages) {
                const listeners = receiver.listeners.get('runtime.onConnect');

                if (listeners?.size) {
                    const end = createPortEnd(receiver, name, createSender(context), () => [connector]);

                    receivers.push(end);
                    callListeners(receiver, listeners, EVENTS.get('runtime.onConnect'), [], () => [end.port]);
                }
            }

            if (!receivers.length) {
                schedule(clock, TRIP, 'a port nobody took is refused', () => {
                    if (!connector.isDisconnected) {
                        hearPortDisconnect(connector, new Error(NO_RECEIVER_MESSAGE));
                    }
                });
            }
        });

        return connector.port;
    },
});

// ─────────────────────────────────────────────────────── management ───────────────────────────────────────────────────────

for (const name of ['management.onInstalled', 'management.onUninstalled', 'management.onEnabled', 'management.onDisabled']) {
    defineEvent(name, {});
}

// another extension of the profile, a prop of the test: what the test says of it, its uuid, and the handler that answers
// the messages the add-on under test sends it
function createExtension(profile, {enabled = true, ...info}) {
    return {
        info: {type: 'extension', installType: 'normal', ...info},
        isEnabled: enabled,
        uuid: createUuid(profile),
        handler: null,
    };
}

// an extension as management tells it: only an enabled one has hostPermissions, with its own origin, so its uuid can be
// read only while it is enabled (docs/BEHAVIOR-CREATE-TABS.md §36)
const toExtensionInfo = extension => ({
    ...extension.info,
    enabled: extension.isEnabled,
    ...extension.isEnabled && {hostPermissions: [`moz-extension://${extension.uuid}/*`]},
});

// the add-on itself as management tells it: a temporary one is of the development type (docs/BEHAVIOR-CREATE-TABS.md §43)
const toOwnInfo = addon => ({
    id: addon.id,
    name: addon.manifest.name,
    type: 'extension',
    enabled: true,
    installType: addon.isTemporary ? 'development' : 'normal',
    hostPermissions: [`${addon.origin}/*`],
});

// the answer of another extension to a message of the add-on under test. An extension that is not installed, is disabled
// or listens to nothing is no receiver (docs/BEHAVIOR-ERRORS.md §2; the Firefox sources: ExtensionParent.sys.mjs)
function answerOfExtension(profile, extension, message, sender) {
    const {promise, resolve, reject} = Promise.withResolvers();

    schedule(profile.clock, TRIP, 'a message comes to another extension', () => {
        if (extension?.isEnabled && extension.handler) {
            answerOfTest(profile.clock, extension.handler, message, sender).then(resolve, error => reject(toSenderError(error)));
        } else {
            reject(new Error(NO_RECEIVER_MESSAGE));
        }
    });

    return promise;
}

// the list has the add-on itself (docs/BEHAVIOR-CREATE-TABS.md §43) and is true at once at a management event (§44, §55).
// Right at an install the call is refused, 50 ms later it answers (§49, §57); what it does in between is not measured
defineMethod('management.getAll', {
    run(call) {
        const sinceInstall = call.profile.clock.time - call.profile.lastInstallTime;

        if (sinceInstall === 0) {
            call.refuse('An unexpected error occurred');
        }

        if (sinceInstall < INSTALL_SETTLES_AFTER) {
            call.notModeled(`a call ${sinceInstall} ms after an install of an extension`);
        }

        return [toOwnInfo(call.caller.addon), ...Array.from(call.profile.extensions.values(), toExtensionInfo)];
    },
});

// (MDN)
defineMethod('management.getSelf', {
    run: call => toOwnInfo(call.caller.addon),
});

// (MDN)
defineMethod('management.get', {
    run(call, id) {
        const {addon} = call.caller;
        const extension = call.profile.extensions.get(id);

        if (id !== addon.id && !extension) {
            call.notModeled('an extension that is not installed');
        }

        return extension ? toExtensionInfo(extension) : toOwnInfo(addon);
    },
});

// ────────────────────────────────────────────────────────── i18n ──────────────────────────────────────────────────────────

// the Firefox sources: ExtensionCommon.sys.mjs (LocaleData), Extension.sys.mjs (initLocale), parent/ext-i18n.js

const MESSAGE_PLACEHOLDER_REGEXP = /\$([A-Za-z0-9@_]+)\$/g;
const MESSAGE_SUBSTITUTION_REGEXP = /\$(?:([1-9]\d*)|(\$+))/g;
const MANIFEST_MESSAGE_REGEXP = /__MSG_([A-Za-z0-9@_]+?)__/g;

// the locales whose messages the add-on reads, the nearest first: the folders of _locales the locale of the browser names,
// "de-CH" then "de", then the default one. Which folder the browser picks when the add-on has only another region of the
// language is not modeled. A locale is a folder of _locales, a file there is none. An add-on without default_locale has
// no locales, and the browser installs neither an add-on that has locales without default_locale nor one whose
// default_locale has no folder (the Firefox sources: Extension.sys.mjs, _promiseLocaleMap, initLocale, initAllLocales)
function listLocales(root, defaultLocale, uiLocale) {
    const localesRoot = new URL('_locales/', root);
    const entries = existsSync(localesRoot) ? readdirSync(localesRoot, {withFileTypes: true}) : [];
    const folders = new Set(entries.filter(entry => entry.isDirectory()).map(entry => entry.name.replaceAll('_', '-')));

    if (defaultLocale === undefined) {
        if (folders.size) {
            throw new Error('The manifest of the add-on: the "default_locale" property is required when a "_locales/" directory is present');
        }

        return [];
    }

    if (!folders.has(defaultLocale.replaceAll('_', '-'))) {
        throw new Error(`The manifest of the add-on: "default_locale" must correspond to a directory in "_locales/", not found: _locales/${defaultLocale}/`);
    }

    const parts = uiLocale.split('-');
    const variations = parts.map((part, index) => parts.slice(0, parts.length - index).join('-')).filter(locale => folders.has(locale));

    if (!variations.length && [...folders].some(folder => folder.split('-')[0] === parts[0])) {
        notModeledByTool(`i18n: the locale ${uiLocale}, of which the add-on has only another region`, 'launch');
    }

    return [...new Set([...variations, defaultLocale])];
}

// the messages of a locale: the name in lower case → the text with the content of its placeholders put in
function readMessages(root, locale) {
    const file = JSON.parse(readFileSync(new URL(`_locales/${locale.replaceAll('-', '_')}/messages.json`, root), 'utf8'));
    const messages = new Map;

    for (const [name, {message, placeholders = {}}] of Object.entries(file)) {
        const contents = new Map(Object.entries(placeholders).map(([key, placeholder]) => [key.toLowerCase(), placeholder.content]));

        messages.set(name.toLowerCase(), message.replace(MESSAGE_PLACEHOLDER_REGEXP, (match, key) => contents.get(key.toLowerCase()) ?? ''));
    }

    return messages;
}

// the message of the nearest locale that has it, $1 and the like replaced by the substitutions, $$ by $; the name is taken
// in any case; a name no locale has is defaultValue
function localizeMessage(addon, name, substitutions = [], defaultValue = '') {
    const key = name.toLowerCase();
    const values = Array.isArray(substitutions) ? substitutions : [substitutions];

    if (key === '@@extension_id') {
        return addon.uuid;
    }

    if (key.startsWith('@@bidi_')) {
        throw new NotModeledError(addon.profile, 'i18n.getMessage', 'the @@bidi_ messages');
    }

    for (const locale of addon.locales) {
        const message = addon.messages.getOrInsertComputed(locale, () => readMessages(addon.root, locale)).get(key);

        if (message !== undefined) {
            return message.replace(MESSAGE_SUBSTITUTION_REGEXP, (match, index, dollarSigns) => {
                if (!index) {
                    return dollarSigns;
                }

                return index - 1 in values ? values[index - 1] : '';
            });
        }
    }

    return key === '@@ui_locale' ? addon.profile.locale : defaultValue;
}

defineMethod('i18n.getMessage', {
    run: (call, name, substitutions) => localizeMessage(call.caller.addon, name, substitutions),
});

defineMethod('i18n.getUILanguage', {
    run: call => call.profile.locale,
});

// ──────────────────────────────────────────────────────── storage ────────────────────────────────────────────────────────

// a content script does not hear the session area (the Firefox sources: parent/ext-storage.js, onChanged: "Session
// storage is not exposed to content scripts")
defineEvent('storage.onChanged', {
    filter: (listenerArgs, [, area], context) => area !== 'session' || !isContentScript(context),
});

// the change of every key goes in one event after the answer, to storage.onChanged with the name of the area and then to
// the onChanged of the area (docs/BEHAVIOR-STORAGE.md §3, §5)
function sendStorageChanges(call, area, changes) {
    call.after('storage.onChanged', changes, area);
    call.after(`storage.${area}.onChanged`, changes);
}

// what a default of undefined gives for a key that is not there: no key in storage.local, the key with undefined in
// storage.session, the key with null in storage.sync (docs/BEHAVIOR-STORAGE.md §10)
const storageUndefinedDefaults = {
    local: () => [],
    session: key => [[key, undefined]],
    sync: key => [[key, null]],
};

for (const area of ['local', 'sync', 'session']) {
    const isSync = area === 'sync';
    const itemsOf = call => call.caller.addon.storage[area];

    defineEvent(`storage.${area}.onChanged`, {});

    // a string and a list give only the keys that are there, an object puts its default in place of a key that is not,
    // no argument gives the whole area (§9)
    defineMethod(`storage.${area}.get`, {
        run(call, keys) {
            const items = itemsOf(call);

            if (keys === null) {
                return Object.fromEntries(items);
            }

            if (isString(keys) || Array.isArray(keys)) {
                return Object.fromEntries([keys].flat().filter(key => items.has(key)).map(key => [key, items.get(key)]));
            }

            return Object.fromEntries(Object.entries(keys).flatMap(([key, byDefault]) => {
                if (items.has(key)) {
                    return [[key, items.get(key)]];
                }

                return byDefault === undefined ? storageUndefinedDefaults[area](key) : [[key, byDefault]];
            }));
        },
    });

    // every write is a change, of the same value too; the first write of a key has oldValue present and undefined (§1, §2,
    // §7), in storage.sync it has no oldValue at all (§8)
    defineMethod(`storage.${area}.set`, {
        run(call, values) {
            const items = itemsOf(call);
            const changes = {};

            if (!Object.keys(values).length || Object.values(values).includes(undefined)) {
                call.notModeled('a write without a key, or of undefined');
            }

            for (const [key, newValue] of Object.entries(values)) {
                changes[key] = isSync && !items.has(key) ? {newValue} : {oldValue: items.get(key), newValue};
                items.set(key, newValue);
            }

            sendStorageChanges(call, area, changes);
        },
    });

    // a removal has no newValue; a key that is not there is no change, and with no change there is no event (§1, §7), in
    // storage.sync there is an event without a key (§8)
    function removeItems(call, keys) {
        const items = itemsOf(call);
        const changes = {};

        for (const key of keys) {
            if (items.has(key)) {
                changes[key] = {oldValue: items.get(key)};
                items.delete(key);
            }
        }

        if (isSync || Object.keys(changes).length) {
            sendStorageChanges(call, area, changes);
        }
    }

    defineMethod(`storage.${area}.remove`, {
        run: (call, keys) => removeItems(call, [keys].flat()),
    });

    // the removal of every key (MDN); its event is not measured
    defineMethod(`storage.${area}.clear`, {
        run: call => removeItems(call, [...itemsOf(call).keys()]),
    });
}

// ────────────────────────────────────────────────────── permissions ──────────────────────────────────────────────────────
// the Firefox sources: parent/ext-permissions.js, ExtensionPermissions.sys.mjs

defineEvent('permissions.onAdded', {});
defineEvent('permissions.onRemoved', {});

// a permission of the manifest or a granted one; "manifest:<key>" is there when the manifest has that key, a nested one
// "manifest:<key>.<key>" too (the Firefox sources: Extension.sys.mjs, hasPermission)
function hasPermission(addon, permission) {
    const MANIFEST_KEY = 'manifest:';

    if (permission.startsWith(MANIFEST_KEY)) {
        return permission.slice(MANIFEST_KEY.length).split('.').reduce((value, key) => value?.[key], addon.manifest) != null;
    }

    return addon.manifest.permissions.includes(permission) || addon.permissions.has(permission);
}

const isOptionalPermission = (addon, permission) => addon.manifest.optional_permissions.includes(permission);
const isHostPermission = permission => permission === '<all_urls>' || permission.includes('://');
const toPermissionsChange = permissions => ({permissions, origins: [], data_collection: []});

// an optional host permission and an optional activeTab change which tabs the add-on reads (hasTabPermission): their
// grant is not modeled
function checkGrantModeled(permissions, notModeled) {
    const unmodeled = permissions.find(permission => isHostPermission(permission) || permission === 'activeTab');

    if (unmodeled !== undefined) {
        notModeled(`the grant of the optional permission ${unmodeled}: a host permission or activeTab`);
    }
}

// the optional permissions that really change hands; their names come to every open context of the add-on, or leave it,
// at once (docs/BEHAVIOR-API.md §6, §7; the Firefox sources: Schemas.sys.mjs, InjectionContext.permissionsChanged), and
// the change is told when there is one: tell(event, ...args) - how
function changePermissions(addon, permissions, isGranted, tell) {
    const changed = [...new Set(permissions)].filter(permission => addon.permissions.has(permission) !== isGranted);

    for (const permission of changed) {
        if (isGranted) {
            addon.permissions.add(permission);
        } else {
            addon.permissions.delete(permission);
        }

        if (!isGranted && permission === 'browserSettings') {
            giveBrowserSettingsBack(addon.profile);
        }
    }

    for (const context of openContextsOf(addon)) {
        const names = namesOf(pageOf(context, 'browser'));

        addNames(context.browser, context, subtractNames(names, context.names));
        removeNames(context, subtractNames(context.names, names), names);
        context.names = names;
    }

    if (changed.length) {
        tell(isGranted ? 'permissions.onAdded' : 'permissions.onRemoved', toPermissionsChange(changed));
    }
}

// the permissions a call names; origins and the permissions of data collection are not modeled
function namedPermissionsOf(call, {permissions, origins, data_collection: dataCollection}) {
    if (origins?.length || dataCollection?.length) {
        call.notModeled('origins and the permissions of data collection');
    }

    return permissions ?? [];
}

defineMethod('permissions.contains', {
    run(call, details) {
        return namedPermissionsOf(call, details).every(permission => hasPermission(call.caller.addon, permission));
    },
});

// what is granted already is not asked again; the rest waits for the answer of the user, profile.user.answerPermissionRequest
defineMethod('permissions.request', {
    run(call, details) {
        const {addon} = call.caller;
        const permissions = namedPermissionsOf(call, details);

        for (const permission of permissions) {
            if (!isOptionalPermission(addon, permission)) {
                call.refuse(`Cannot request permission ${permission} since it was not declared in optional_permissions`);
            }
        }

        const asked = permissions.filter(permission => !hasPermission(addon, permission));

        if (!asked.length) {
            return true;
        }

        checkGrantModeled(asked, call.notModeled);

        const {context} = call.caller;
        const {promise, resolve} = Promise.withResolvers();

        call.profile.permissionRequests.push(isAllowed => {
            if (context.closed) {
                notModeledByTool('permissions.request: the answer of the user after the page that asked was closed');
            }

            if (isAllowed) {
                changePermissions(addon, asked, true, call.before);
            }

            resolve(isAllowed);
        });

        return promise;
    },
});

// permissions.onRemoved comes before the answer, the answer is true (docs/BEHAVIOR-API.md §7); a permission that is not
// granted changes nothing
defineMethod('permissions.remove', {
    run(call, details) {
        changePermissions(call.caller.addon, namedPermissionsOf(call, details), false, call.before);

        return true;
    },
});

// ───────────────────────────────────────────────────────── alarms ─────────────────────────────────────────────────────────
// the Firefox sources: toolkit/components/extensions/parent/ext-alarms.js and schemas/alarms.json. An alarm is of the calendar

defineEvent('alarms.onAlarm', {});

const alarmData = ({name, scheduledTime, periodInMinutes}) => ({name, scheduledTime, periodInMinutes});

function clearAlarm(addon, name) {
    const alarm = addon.alarms.get(name);

    if (alarm) {
        cancel(addon.profile.clock, alarm.record);
        addon.alarms.delete(name);
    }

    return Boolean(alarm);
}

// an alarm of the same name is replaced. It first comes at "when", else delayInMinutes from now, else periodInMinutes from
// now, else at once; scheduledTime is "when" even when that is past. A property of alarmInfo that is not given is null: the
// schema fills it in (Schemas.sys.mjs)
defineMethod('alarms.create', {
    run(call, alarmName, alarmInfo) {
        const {addon} = call.caller;
        const {clock} = call.profile;
        const name = alarmName || '';
        const {when, delayInMinutes, periodInMinutes} = alarmInfo;
        const period = periodInMinutes ? periodInMinutes * DURATION_UNITS.minutes : null;
        const delay = when ? when - clock.time : (delayInMinutes || periodInMinutes) * DURATION_UNITS.minutes;
        const alarm = {name, periodInMinutes, scheduledTime: when || clock.time + delay, record: null};

        function run() {
            emit(addon, 'alarms.onAlarm', [alarmData(alarm)]);

            if (period) {
                alarm.scheduledTime = clock.time + period;
            } else {
                addon.alarms.delete(name);
            }
        }

        clearAlarm(addon, name);
        alarm.record = schedule(clock, Math.max(delay, 0), `the alarm "${name}"`, run, {calendar: true, period});
        addon.alarms.set(name, alarm);
    },
});

defineMethod('alarms.get', {
    run(call, name) {
        const alarm = call.caller.addon.alarms.get(name || '');

        return alarm && alarmData(alarm);
    },
});

defineMethod('alarms.getAll', {
    run: call => Array.from(call.caller.addon.alarms.values(), alarmData),
});

defineMethod('alarms.clear', {
    run: (call, name) => clearAlarm(call.caller.addon, name || ''),
});

const clearAlarms = addon => [...addon.alarms.keys()].forEach(name => clearAlarm(addon, name));

defineMethod('alarms.clearAll', {
    run: call => clearAlarms(call.caller.addon),
});

// ───────────────────────────────────────────────────── notifications ─────────────────────────────────────────────────────
// docs/BEHAVIOR-NOTIFICATIONS.md §1-§12; the list of the browser and the ids: the Firefox sources, parent/ext-notifications.js.
// The alert of a notification is of the system, and the facts of when it is shown and how it ends are those of Windows:
// on another os the list is kept the same way, and what the system tells there is not modeled, but for the scene of R43.11
// on Linux (§12): the first alert of an id with an icon is shown after the answer, and its removal from the notification
// center is its end

// the options of a notification as getAll() gives them: every key, one that is not given is null (§1)
const NOTIFICATION_OPTION_KEYS = ['appIconMaskUrl', 'contextMessage', 'eventTime', 'iconUrl', 'imageUrl', 'isClickable', 'items', 'message', 'priority', 'progress', 'title', 'type'];
// the options the facts were measured with
const NOTIFICATION_MEASURED_KEYS = ['type', 'title', 'message', 'iconUrl'];

for (const name of ['notifications.onShown', 'notifications.onClicked', 'notifications.onClosed']) {
    defineEvent(name, {});
}

const areAlertsMeasured = profile => profile.platformInfo.os === 'win';
// the systems the scene of R43.11 was measured on: the first alert of an id with an icon comes up after the answer (§2),
// and the user removes it from the notification center (§10, §12)
const isLeftAlertMeasured = profile => ['win', 'linux'].includes(profile.platformInfo.os);

// the add-on listens to an event of an alert on a system that was not measured to tell it: the profile records that
function recordUnmeasuredAlertEvent(addon, name) {
    if (isHeard(addon, name)) {
        new NotModeledError(addon.profile, name, `whether the system tells it on ${addon.profile.platformInfo.os}`);
    }
}

// the alert of the notification comes up on the screen that much later, unless the notification is cleared first
function showAlertLater(addon, notification, delay) {
    const list = addon.notifications;

    notification.shownStep = schedule(addon.profile.clock, delay, `the alert of the notification "${notification.id}" is shown`, () => {
        if (addon.notifications === list) { // the same run of the add-on
            notification.isShown = true;
            emit(addon, 'notifications.onShown', [notification.id]);
        }
    });
}

// the alert of the notification is still to come up: the record of the clock that shows it has not run
const isAlertAhead = notification => Boolean(notification.shownStep) && !notification.isShown;

// a gesture of the user acts on an alert that is on the screen or in the notification center: one of a notification the
// browser lists, shown where the moment of the show is modeled
function assertListedAlertShown(profile, id) {
    const notification = profile.addon.notifications.get(id);

    if (!notification || isAlertAhead(notification)) {
        throw new Error(`"${id}" is not a notification whose alert is shown`);
    }
}

// an id that is not given, or is empty, is the next number of the add-on; buttons are refused at the call (§1). The alert
// comes up before the answer without an icon and after it with one: the browser reads the icon first (§2). Over a
// notification that is shown the first alert ends before the answer (§6); over one that is not shown yet the end of the
// first alert comes after the answer and takes the new notification off the list, though its alert comes up (§7)
defineMethod('notifications.create', {
    run(call, givenId, options) {
        const {addon} = call.caller;
        const {profile} = call;
        const {clock} = profile;

        checkModeledKeys(call, options, NOTIFICATION_MEASURED_KEYS);

        const id = givenId || String(addon.nextNotificationNumber++);
        const list = addon.notifications;
        const previous = list.get(id);
        const notification = {
            id,
            options: Object.fromEntries(NOTIFICATION_OPTION_KEYS.map(key => [key, options[key]])),
            isShown: false,
            shownStep: null, // the record of the clock that shows its alert
            isReplacing: false, // the alert it replaced has not ended yet
        };
        const hasIcon = Boolean(notification.options.iconUrl); // an empty address is no icon (the Firefox sources)

        if (addon.unlistedAlerts.has(id)) {
            call.notModeled('a notification of an id whose alert is on the screen and is not listed');
        }

        if (previous?.isReplacing) {
            call.notModeled('a notification over one whose first alert has not ended yet');
        }

        // on another os the first notification of an id with an icon was measured on Linux alone, and it comes up as on
        // Windows (docs/BEHAVIOR-NOTIFICATIONS.md §12)
        if (!areAlertsMeasured(profile)) {
            if (previous) {
                call.notModeled(`a notification of an id that is listed already, on ${profile.platformInfo.os}`);
            }

            list.set(id, notification);

            if (isLeftAlertMeasured(profile) && hasIcon) {
                showAlertLater(addon, notification, call.latency + TRIP);
            } else {
                recordUnmeasuredAlertEvent(addon, 'notifications.onShown');
            }

            return id;
        }

        if (previous && !hasIcon) {
            call.notModeled('a notification without an icon over one of the same id');
        }

        // the browser clears the one that was there and lists the new one last (the Firefox sources)
        list.delete(id);
        list.set(id, notification);

        if (!previous) {
            if (hasIcon) {
                showAlertLater(addon, notification, call.latency + TRIP);
            } else {
                notification.isShown = true;
                call.before('notifications.onShown', id);
            }
        } else if (previous.isShown) {
            call.before('notifications.onClosed', id, true);
            showAlertLater(addon, notification, call.latency + TRIP);
        } else {
            cancel(clock, previous.shownStep);
            notification.isReplacing = true;

            // the answer, a call made right at it, then the end of the first alert and the second alert on the screen
            schedule(clock, call.latency + 2 * TRIP, `the end of the first alert of the notification "${id}"`, () => {
                if (addon.notifications === list) {
                    notification.isReplacing = false;
                    list.delete(id);
                    addon.unlistedAlerts.add(id);
                    emit(addon, 'notifications.onClosed', [id, true]);
                }
            });
            showAlertLater(addon, notification, call.latency + 3 * TRIP);
        }

        return id;
    },
});

// whether the notification was listed. The end of a shown alert is told before the answer (§3), of one that is not shown
// yet after it, and that alert never comes up (§4)
defineMethod('notifications.clear', {
    run(call, id) {
        const {addon} = call.caller;
        const {profile} = call;
        const notification = addon.notifications.get(id);

        if (!notification) {
            return false;
        }

        if (notification.isReplacing) {
            call.notModeled('the clear of a notification whose first alert has not ended yet');
        }

        const wasAlertAhead = isAlertAhead(notification);

        cancel(profile.clock, notification.shownStep);
        addon.notifications.delete(id);

        if (!areAlertsMeasured(profile)) {
            // that an alert cleared before it came up never does is measured on Windows alone (§4)
            if (wasAlertAhead) {
                recordUnmeasuredAlertEvent(addon, 'notifications.onShown');
            }

            recordUnmeasuredAlertEvent(addon, 'notifications.onClosed');
        } else if (notification.isShown) {
            call.before('notifications.onClosed', id, true);
        } else {
            call.after('notifications.onClosed', id, true);
        }

        return true;
    },
});

// (§1)
defineMethod('notifications.getAll', {
    run: call => Object.fromEntries(Array.from(call.caller.addon.notifications.values(), notification => [notification.id, notification.options])),
});

// ──────────────────────────────────────────────────────── commands ────────────────────────────────────────────────────────
// the Firefox sources: browser/components/extensions/parent/ext-commands.js, ExtensionShortcuts.sys.mjs. The event carries
// the name of the command and the active tab of the window in focus

defineEvent('commands.onCommand', {userGesture: true});

// the commands that act on the button of the add-on and on its sidebar instead of telling commands.onCommand; a menu item
// of such a command acts the same way
const ACTION_COMMANDS = Object.freeze({browser: '_execute_browser_action', sidebar: '_execute_sidebar_action'});
const isActionCommand = name => Object.values(ACTION_COMMANDS).includes(name);

// the user runs a command of the add-on in a window, by its shortcut or by its menu item: the popup of the button or the
// sidebar that opens by it, null when none does
function runActionCommand(addon, win, command, notModeled) {
    if (command === ACTION_COMMANDS.sidebar) {
        return toggleSidebar(addon, win, notModeled);
    }

    // the command closes the popup it opened (ext-browserAction.js, triggerAction)
    if (win.panels[VIEW.POPUP]) {
        win.panels[VIEW.POPUP].close();

        return null;
    }

    return triggerButton(addon, win, notModeled);
}

// ────────────────────────────────────────────── browserAction, sidebarAction ──────────────────────────────────────────────
// the Firefox sources: ExtensionActions.sys.mjs (PanelActionBase, BrowserActionBase), browser/components/extensions/parent/
// ext-browserAction.js and ext-sidebarAction.js. A value is global, of a window or of a tab: a tab that has none of its own
// shows the one of its window, a window the global one, and the global one that is reset shows what the manifest gives

// the pages of the manifest that live in a panel of a window: [where the page lives, the key of the manifest, its key of the address]
const PANEL_VIEWS = Object.freeze([
    [VIEW.POPUP, 'browser_action', 'default_popup'],
    [VIEW.SIDEBAR, 'sidebar_action', 'default_panel'],
]);

// the values of an action: the global ones over what the manifest gives, those of a window over the global ones, those of a
// tab over the ones of its window
const createActionValues = defaults => ({globals: Object.create(defaults), windows: new WeakMap, tabs: new WeakMap});
const windowActionValues = (action, win) => action.windows.getOrInsertComputed(win, () => Object.create(action.globals));
const tabActionValues = (action, tab) => action.tabs.getOrInsertComputed(tab, () => Object.create(windowActionValues(action, tab.window)));
// what the action shows for a tab
const shownActionValues = (action, tab) => action.tabs.get(tab) ?? action.windows.get(tab.window) ?? action.globals;

// the values the details of a call name: of a tab, of a window - the one in focus for WINDOW_ID_CURRENT - or the global ones
function actionValuesOf(call, action, details) {
    const {tabId = null, windowId = null} = details;

    if (tabId !== null && windowId !== null) {
        call.refuse('Only one of tabId and windowId can be specified.');
    }

    if (tabId !== null) {
        return tabActionValues(action, tabOf(call, tabId));
    }

    if (windowId !== null) {
        return windowActionValues(action, windowOf(call, windowId, topWindowOf(call.profile)));
    }

    return action.globals;
}

// a page of the add-on in a panel of a window, the popup of the button or the sidebar: one of each at a time;
// notModeled(what) - a branch no fact covers
function openPanel(addon, win, view, url, notModeled) {
    if (win.panels[view]) {
        throw new Error(`The ${view} of the window ${win.id} is open already`);
    }

    if (!addonFileOf(addon, url.href)) {
        notModeled(`the ${view} on a page that is not a file of the add-on`);
    }

    const context = openContext(addon, url, view, {window: win});

    win.panels[view] = context;
    context.resources.defer(() => win.panels[view] = null);

    return context;
}

// the button of the add-on is triggered in a window, for its active tab, by a plain left click: nothing where it is
// disabled; the popup opens where the tab has one, and it is what comes back; else browserAction.onClicked tells the tab
// and the click (ExtensionActions.sys.mjs, triggerClickOrPopup)
function triggerButton(addon, win, notModeled) {
    if (!addon.browserAction) {
        throw new Error('The add-on has no button: its manifest has no browser_action');
    }

    const clickInfo = {button: 0, modifiers: []};
    const {enabled, popup} = shownActionValues(addon.browserAction, win.active);

    if (!enabled) {
        return null;
    }

    if (popup) {
        return openPanel(addon, win, VIEW.POPUP, new URL(popup), notModeled);
    }

    emit(addon, 'browserAction.onClicked', [toTab(win.active), clickInfo]);

    return null;
}

// the sidebar of the add-on opens in a window on the panel its active tab shows, or closes: what opened comes back
function toggleSidebar(addon, win, notModeled) {
    if (!addon.sidebarAction) {
        throw new Error('The add-on has no sidebar: its manifest has no sidebar_action');
    }

    if (win.panels[VIEW.SIDEBAR]) {
        win.panels[VIEW.SIDEBAR].close();

        return null;
    }

    return openPanel(addon, win, VIEW.SIDEBAR, new URL(shownActionValues(addon.sidebarAction, win.active).panel), notModeled);
}

// an address of the add-on, resolved against the page that calls
function toActionAddress(call, address) {
    const {addon, context} = call.caller;
    const url = new URL(address, context.location.href).href;

    if (!url.startsWith(`${addon.origin}/`)) {
        call.notModeled('an address outside the add-on');
    }

    return url;
}

// a color of the badge as the browser keeps it, [red, green, blue, alpha] of 0-255: an array as it is, a hex color and
// transparent by the rules of CSS; what the browser makes of any other string is not modeled
function toBadgeColor(call, color) {
    if (Array.isArray(color)) {
        return color;
    }

    if (color === 'transparent') {
        return [0, 0, 0, 0];
    }

    const [, hex] = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(color) ?? [];

    if (!hex) {
        call.notModeled('a color that is not an array, a hex color or transparent');
    }

    const digits = hex.length < 6 ? [...hex].map(digit => digit + digit) : hex.match(/../g);
    const [red, green, blue, alpha = 255] = digits.map(pair => Number.parseInt(pair, 16));

    return [red, green, blue, alpha];
}

const keptAsGiven = (call, value) => value;

// [the getter, the setter, the key of the value, the key of the details that gives it, the value as it is kept]. null resets
// a value; an empty address is no popup, and it resets the panel
const ACTION_VALUES = {
    browserAction: [
        ['getTitle', 'setTitle', 'title', 'title', keptAsGiven],
        ['getPopup', 'setPopup', 'popup', 'popup', (call, popup) => popup && toActionAddress(call, popup)],
        ['getBadgeText', 'setBadgeText', 'badgeText', 'text', keptAsGiven],
        ['getBadgeBackgroundColor', 'setBadgeBackgroundColor', 'badgeBackgroundColor', 'color', toBadgeColor],
    ],
    sidebarAction: [
        ['getTitle', 'setTitle', 'title', 'title', keptAsGiven],
        ['getPanel', 'setPanel', 'panel', 'panel', (call, panel) => panel ? toActionAddress(call, panel) : null],
    ],
};

for (const [namespace, actionValues] of Object.entries(ACTION_VALUES)) {
    const actionOf = call => call.caller.addon[namespace];

    for (const [getter, setter, key, detailsKey, toKept] of actionValues) {
        defineMethod(`${namespace}.${getter}`, {
            run: (call, details) => actionValuesOf(call, actionOf(call), details)[key],
        });

        defineMethod(`${namespace}.${setter}`, {
            run(call, details) {
                const given = details[detailsKey];

                const value = given === null ? null : toKept(call, given);
                const values = actionValuesOf(call, actionOf(call), details);

                if (value === null) {
                    delete values[key];
                } else {
                    values[key] = value;
                }
            },
        });
    }

    // the stub has nothing to read an icon with: it is not kept. A path is taken when it is inside the add-on, resolved
    // against the page that calls (the Firefox sources: ExtensionParent.sys.mjs, IconDetails), or a data: address (a
    // published add-on relies on it); which other address the browser lets an add-on load is not modeled
    defineMethod(`${namespace}.setIcon`, {
        run(call, details) {
            const {addon, context} = call.caller;

            actionValuesOf(call, actionOf(call), details);

            for (const path of isPlainObject(details.path) ? Object.values(details.path) : [details.path ?? null]) {
                const address = isString(path) && URL.canParse(path, context.location.href) ? new URL(path, context.location.href).href : '';

                if (path !== null && !address.startsWith('data:') && !address.startsWith(`${addon.origin}/`)) {
                    call.notModeled('an icon that is not a path inside the add-on or a data: address');
                }
            }
        },
    });
}

for (const [name, isEnabled] of [['enable', true], ['disable', false]]) {
    defineMethod(`browserAction.${name}`, {
        run(call, tabId) {
            actionValuesOf(call, call.caller.addon.browserAction, {tabId}).enabled = isEnabled;
        },
    });
}

// the details are a tabId as well
defineMethod('browserAction.isEnabled', {
    run: (call, details) => actionValuesOf(call, call.caller.addon.browserAction, typeof details === 'number' ? {tabId: details} : details ?? {}).enabled,
});

// the click on the button where the active tab has no popup: the tab and {button, modifiers} of the click
// (ext-browserAction.js); the click is profile.user.clickButton
defineEvent('browserAction.onClicked', {userGesture: true});

// the details of a call that names a window and nothing else
const WINDOW_DETAILS_KEYS = Object.freeze(['windowId']);

// the popup opens in the window in focus, as a click opens it, without telling a click. Outside a handler of user input
// the browser asks a preference whose value is not in the sources
defineMethod('browserAction.openPopup', {
    run(call, options) {
        const {profile} = call;
        const {addon, context} = call.caller;

        checkModeledKeys(call, options, WINDOW_DETAILS_KEYS);

        if (!context.isHandlingUserInput) {
            call.notModeled('a call outside a handler of user input');
        }

        const win = options?.windowId == null ? topNormalWindowOf(profile) : windowOf(call, options.windowId);

        if (win !== topWindowOf(profile)) {
            call.refuse('Cannot show popup for an inactive window, only for the currently focused window.');
        }

        const {enabled, popup} = shownActionValues(addon.browserAction, win.active);

        if (!enabled) {
            call.refuse('Popup is disabled');
        }

        if (!popup) {
            call.refuse('No popup URL is set');
        }

        if (win.panels[VIEW.POPUP]) {
            call.notModeled('the popup is open already');
        }

        openPanel(addon, win, VIEW.POPUP, new URL(popup), call.notModeled);
    },
});

// the sidebar of the window in focus, in a handler of user input (ext-sidebarAction.js)
for (const [name, isWanted] of [['open', () => true], ['close', () => false], ['toggle', isOpen => !isOpen]]) {
    defineMethod(`sidebarAction.${name}`, {
        run(call) {
            const win = topWindowOf(call.profile);
            const isOpen = Boolean(win.panels[VIEW.SIDEBAR]);

            if (win.type !== 'normal') {
                call.notModeled('the sidebar of a window that is not a normal one');
            }

            if (isWanted(isOpen) !== isOpen) {
                toggleSidebar(call.caller.addon, win, call.notModeled);
            }
        },
    });
}

defineMethod('sidebarAction.isOpen', {
    run(call, details) {
        checkModeledKeys(call, details, WINDOW_DETAILS_KEYS);

        return Boolean(windowOf(call, details.windowId ?? WINDOW_ID_CURRENT).panels[VIEW.SIDEBAR]);
    },
});

// ───────────────────────────────────────────────────────── menus ─────────────────────────────────────────────────────────
// docs/BEHAVIOR-MENUS.md §1-§5; the rest: the Firefox sources, browser/components/extensions/parent/ext-menus.js and
// child/ext-menus.js, ExtensionMenus.sys.mjs, schemas/menus.json

// the properties of an item in the order of the schema, the order they go onto the item in
const MENU_CREATE_KEYS = ['type', 'id', 'icons', 'title', 'checked', 'contexts', 'viewTypes', 'visible', 'onclick', 'parentId', 'documentUrlPatterns', 'targetUrlPatterns', 'enabled', 'command'];
const MENU_UPDATE_KEYS = MENU_CREATE_KEYS.filter(key => key !== 'id' && key !== 'command');
const MENU_VIEW_TYPES = Object.values(valueOf('extension.ViewType'));
const isListOf = (values, isValid, minLength = 0) => Array.isArray(values) && values.length >= minLength && values.every(isValid);


defineEvent('menus.onClicked', {userGesture: true});

// the hidden item the top items of the add-on hang under, made at the first need; its id is of a counter the browser keeps
// for the items it makes itself
function menuRootOf(addon) {
    return addon.menus.root ??= {id: addon.profile.menuRootCount++, parent: null, children: []};
}

// (docs/BEHAVIOR-MENUS.md §3)
const menuItemOf = (call, id) => call.caller.addon.menus.items.get(id) ?? call.refuse(`Cannot find menu item with id ${id}`);

// the item goes to the end of the children of its new parent; the parent is there and is not the item or one under it
function moveMenuItem(call, item, parentId) {
    const parent = menuItemOf(call, parentId);

    for (let ancestor = parent; ancestor; ancestor = ancestor.parent) {
        if (ancestor === item) {
            call.refuse('MenuItem cannot be an ancestor (or self) of its new parent.');
        }
    }

    item.parent?.children.splice(item.parent.children.indexOf(item), 1);
    parent.children.push(item);
    item.parent = parent;
}

// the properties of a call the schemas of Firefox took: what of them no fact covers
function checkMenuProperties(call, properties, keys) {
    checkModeledKeys(call, properties, keys);

    if (properties.onclick != null) {
        call.notModeled('onclick');
    }
}

// the properties go onto the item one by one: one that is not given is skipped, and one that is refused leaves the ones
// before it in place. An id that is taken is refused (docs/BEHAVIOR-MENUS.md §1); an item that names a parent and no contexts
// takes the contexts of the parent
function setMenuProperties(call, item, properties, keys) {
    const {addon} = call.caller;

    for (const key of keys) {
        const value = properties[key];

        if (value === undefined || value === null) {
            continue;
        }

        if (key === 'id') {
            if (addon.menus.items.has(value)) {
                call.refuse(`ID already exists: ${value}`);
            }

            item.id = value;
        } else if (key === 'parentId') {
            moveMenuItem(call, item, value);
        } else {
            item[key] = value;
        }
    }

    if (properties.icons === null) {
        item.icons = null;
    }

    if (properties.parentId && !properties.contexts) {
        item.contexts = item.parent.contexts;
    }
}

function removeMenuItem(addon, item) {
    item.parent?.children.splice(item.parent.children.indexOf(item), 1);
    [...item.children].forEach(child => removeMenuItem(addon, child));

    if (item === addon.menus.root) {
        addon.menus.root = null;
    } else {
        addon.menus.items.delete(item.id);
    }
}

// the id comes back at once: the one given, a string, or the next number of the add-on. The callback runs a trip later, once
// the browser has made the item or refused it; a refusal is runtime.lastError while the callback runs (docs/BEHAVIOR-MENUS.md §1)
defineMethod('menus.create', {
    run(call, createProperties, callback) {
        const {addon, context} = call.caller;

        checkMenuProperties(call, createProperties, MENU_CREATE_KEYS);

        const item = {id: undefined, parent: null, children: [], groupName: null, type: 'normal', checked: false, contexts: ['all'], enabled: true, visible: true};
        const id = createProperties.id ?? ++addon.lastMenuAutoId;
        let refusal = null;

        try {
            setMenuProperties(call, item, {...structuredClone(createProperties), id}, MENU_CREATE_KEYS);

            if (!item.parent) {
                const root = menuRootOf(addon);

                root.children.push(item);
                item.parent = root;
            }

            addon.menus.items.set(id, item);
        } catch (error) {
            if (!(error instanceof Refusal)) {
                throw error;
            }

            refusal = createRefusalError(error.message);
        }

        if (callback) {
            schedule(call.profile.clock, TRIP, 'the callback of menus.create', () => runCallback(context, callback, refusal, []), {owner: context});
        }

        return id;
    },
});

defineMethod('menus.update', {
    run(call, id, updateProperties) {
        checkMenuProperties(call, updateProperties, MENU_UPDATE_KEYS);
        setMenuProperties(call, menuItemOf(call, id), updateProperties, MENU_UPDATE_KEYS);
    },
});

// the item goes with everything under it (docs/BEHAVIOR-MENUS.md §2)
defineMethod('menus.remove', {
    run(call, id) {
        removeMenuItem(call.caller.addon, menuItemOf(call, id));
    },
});

// (docs/BEHAVIOR-MENUS.md §4)
defineMethod('menus.removeAll', {
    run(call) {
        const {addon} = call.caller;

        if (addon.menus.root) {
            removeMenuItem(addon, addon.menus.root);
        }
    },
});

// the menus of the browser that are of one thing alone: such a context comes with no other
const MENU_OWN_CONTEXTS = ['bookmark', 'browser_action', 'tab', 'tools_menu'];
// what the menu of a page can be opened on; a menu opened on none of them is of the page itself
const MENU_PAGE_CONTEXTS = ['audio', 'editable', 'frame', 'image', 'link', 'password', 'selection', 'video'];
// the menus that do not show the items of the context "all"
const MENU_CONTEXTS_OUTSIDE_ALL = ['bookmark', 'tab', 'tools_menu'];
// the media a menu is opened on, the first of them is the mediaType of the click
const MENU_MEDIA_CONTEXTS = ['video', 'audio', 'image'];
// what the test tells of the thing the menu is opened on and of the click, in the order the browser puts it into the info
const MENU_CLICK_INFO_KEYS = ['viewType', 'frameId', 'bookmarkId', 'targetElementId', 'linkText', 'linkUrl', 'srcUrl', 'pageUrl', 'frameUrl', 'selectionText', 'modifiers', 'button'];
// the keys the browser held while the item was clicked, as the schema names them
const MENU_CLICK_MODIFIERS = ['Shift', 'Alt', 'Command', 'Ctrl', 'MacCtrl'];

const hasUnnamedRadioItems = item => item.children.some(child => (child.type === 'radio' && !child.groupName) || hasUnnamedRadioItems(child));

// the menu is built: at every level it shows, the browser names the groups of the radio items that have none yet, a run of
// such items at a time. Whether an item is shown is asked only where there is a group to name under it
function nameRadioGroups(parent, isShown) {
    let groupName = null;

    for (const child of parent.children) {
        if (child.type === 'radio' && !child.groupName) {
            child.groupName = groupName ??= Symbol('a radio group');
        } else {
            groupName = null;
        }

        if (hasUnnamedRadioItems(child) && isShown(child)) {
            nameRadioGroups(child, isShown);
        }
    }
}

// the user clicks an item of the menu the browser built for the thing under the pointer (the Firefox sources: ext-menus.js,
// getClickInfo, addMenuEventInfo, enabledForContext; nsContextMenu.sys.mjs for what the menu of a page knows).
// contexts - what the menu is opened on: one of MENU_OWN_CONTEXTS alone, or those of MENU_PAGE_CONTEXTS the place under the
// pointer is, none for the page itself. info - what the browser tells of that thing and of the click: bookmarkId for a
// bookmark, pageUrl for anything else; linkText and linkUrl on a link, srcUrl on a media, frameUrl in a frame, selectionText
// on a selection; viewType for the menu of a page that lives in the popup or in the sidebar, 'tab' without it; modifiers and
// button, without them a plain left click. The menu shows an item when the item and every item over it are visible, of a
// context of the menu and of its view; a bookmark shows none without the bookmarks permission (docs/BEHAVIOR-MENUS.md §5).
// Before the event the browser flips a checkbox and picks a radio of its group. The menu is the one of the window in
// focus. After info the event carries the tab the menu is opened on: the tab of tabId for the menu of a tab, the active
// tab for the menus of a page in a tab, of the Tools menu and of the button, none for a bookmark and for a page in the
// popup or in the sidebar; info.pageUrl is the address of that tab. An item of a command of the button or of the sidebar
// acts on it instead of the event, and what opens comes back
function clickMenuItem(addon, id, info, contexts, tabId) {
    const {profile} = addon;
    const win = topWindowOf(profile);
    const item = addon.menus.items.get(id);

    function fail(reason) {
        throw new Error(`profile.user.clickMenu(${JSON.stringify(id)}): ${reason}`);
    }

    if (!item) {
        fail('the add-on has no such item');
    }

    if (!isPlainObject(info) || !Object.keys(info).every(key => MENU_CLICK_INFO_KEYS.includes(key))) {
        fail(`info is an object of ${MENU_CLICK_INFO_KEYS.join(', ')}: the rest the browser fills in`);
    }

    if (!Array.isArray(contexts) || !contexts.every(context => MENU_OWN_CONTEXTS.includes(context) || MENU_PAGE_CONTEXTS.includes(context))) {
        fail(`the contexts are what the menu is opened on: one of ${MENU_OWN_CONTEXTS.join(', ')}, or those of ${MENU_PAGE_CONTEXTS.join(', ')}; none of them is a page`);
    }

    const isPageMenu = !contexts.some(context => MENU_OWN_CONTEXTS.includes(context));
    const isOnBookmark = contexts.includes('bookmark');
    const mediaType = MENU_MEDIA_CONTEXTS.find(context => contexts.includes(context));
    const viewType = isPageMenu ? info.viewType ?? 'tab' : undefined;
    const menuContexts = new Set(contexts.length ? contexts : ['page']);

    if (!isPageMenu && contexts.length > 1) {
        fail(`the menu of ${contexts.find(context => MENU_OWN_CONTEXTS.includes(context))} is opened on nothing else`);
    }

    if (!contexts.some(context => MENU_CONTEXTS_OUTSIDE_ALL.includes(context))) {
        menuContexts.add('all');
    }

    // what the browser tells of the thing under the pointer, and only of it
    {
        const toldOf = {
            bookmarkId: isOnBookmark,
            pageUrl: !isOnBookmark,
            linkText: contexts.includes('link'),
            linkUrl: contexts.includes('link'),
            srcUrl: Boolean(mediaType),
            frameUrl: contexts.includes('frame'),
            selectionText: contexts.includes('selection'),
        };

        for (const [key, isTold] of Object.entries(toldOf)) {
            if (isTold ? !isString(info[key]) : key in info) {
                fail(`info.${key} is ${isTold ? 'a string in' : 'not told in'} a menu opened on ${contexts.join(', ') || 'a page'}`);
            }
        }

        if (isPageMenu ? !MENU_VIEW_TYPES.includes(viewType) : 'viewType' in info) {
            fail(`info.viewType is one of ${MENU_VIEW_TYPES.join(', ')} for the menu of a page, and is not told in any other`);
        }

        // the frame and the element under the pointer are known to the menu of a page alone
        for (const key of ['frameId', 'targetElementId']) {
            if (key in info && !(isPageMenu && Number.isInteger(info[key]))) {
                fail(`info.${key} is an integer in the menu of a page, and is not told in any other`);
            }
        }

        if (!isListOf(info.modifiers ?? [], modifier => MENU_CLICK_MODIFIERS.includes(modifier)) || !isInteger(info.button ?? 0)) {
            fail(`info.modifiers is a list of ${MENU_CLICK_MODIFIERS.join(', ')}, info.button is the number of a button of the mouse`);
        }
    }

    const hasTab = !isOnBookmark && (!isPageMenu || viewType === 'tab');
    const tab = hasTab ? profile.tabs.get(tabId ?? win.active.id) : null;

    if (hasTab ? !tab || tab.window !== win || tab.hidden || (tab !== win.active && !contexts.includes('tab')) : tabId !== null) {
        fail('the tab is one the window in focus shows, its active tab unless the menu is the one of a tab; a bookmark and a page in the popup or in the sidebar have none');
    }

    if (hasTab && info.pageUrl !== tab.url) {
        fail(`info.pageUrl is the address of the tab the menu is opened on, ${tab.url}`);
    }

    if (item.type === 'separator' || item.children.length || !item.enabled) {
        fail('a separator, an item with items under it and a disabled item cannot be clicked');
    }

    if (isOnBookmark && !hasPermission(addon, 'bookmarks')) {
        fail('the menu of a bookmark shows no item without the bookmarks permission');
    }

    if (isOnBookmark && !addon.profile.bookmarks.nodes.has(info.bookmarkId)) {
        fail(`"${info.bookmarkId}" is not a bookmark of the profile`);
    }

    // the url patterns of an item are looked at last, and not at all in the menu of a bookmark
    function isShown(shown) {
        if (!shown.visible || !shown.contexts.some(context => menuContexts.has(context)) || (shown.viewTypes && !shown.viewTypes.includes(viewType))) {
            return false;
        }

        if (!isOnBookmark && (shown.documentUrlPatterns || shown.targetUrlPatterns)) {
            notModeledByTool(`the item ${JSON.stringify(shown.id)} has url patterns: whether an address matches them`);
        }

        return true;
    }

    for (let shown = item; shown.parent; shown = shown.parent) {
        if (!isShown(shown)) {
            fail(`the item ${JSON.stringify(shown.id)} is not shown in this menu`);
        }

        if (shown !== item && !shown.enabled) {
            notModeledByTool(`the item ${JSON.stringify(shown.id)} over the clicked one is disabled: whether its menu opens`);
        }
    }

    // the manifest of the add-on has no page action
    if (item.command === '_execute_page_action' || (isActionCommand(item.command) && win.type !== 'normal')) {
        notModeledByTool(`an item of the command ${item.command} in this menu`);
    }

    nameRadioGroups(addon.menus.root, isShown);

    const wasChecked = item.checked;

    if (item.type === 'checkbox') {
        item.checked = !item.checked;
    } else if (item.type === 'radio') {
        for (const child of item.parent.children) {
            if (child.type === 'radio' && child.groupName === item.groupName) {
                child.checked = false;
            }
        }

        item.checked = true;
    }

    if (isActionCommand(item.command)) {
        return runActionCommand(addon, win, item.command, notModeledByTool);
    }

    const told = key => key in info && {[key]: info[key]};

    emit(addon, 'menus.onClicked', [{
        menuItemId: item.id,
        parentMenuItemId: item.parent.id,
        viewType,
        ...mediaType && {mediaType},
        ...told('frameId'),
        ...told('bookmarkId'),
        editable: contexts.includes('editable'),
        ...told('targetElementId'),
        ...told('linkText'),
        ...told('linkUrl'),
        ...told('srcUrl'),
        ...told('pageUrl'),
        ...told('frameUrl'),
        ...told('selectionText'),
        ...(item.type === 'checkbox' || item.type === 'radio') && {checked: item.checked, wasChecked},
        modifiers: info.modifiers ?? [],
        button: info.button ?? 0,
    }, tab ? toTab(tab) : undefined]);

    return null;
}

// ────────────────────────────────────────────────── contextualIdentities ──────────────────────────────────────────────────
// the Firefox sources: parent/ext-contextualIdentities.js, parent/ext-toolkit.js, ContextualIdentityService.sys.mjs. The
// containers are of the browser, one list for the profile. Their events come before the answer: the browser tells them
// inside the call

// the name of a color → its code, as Firefox 160 shows it (ContextualIdentityService.sys.mjs: codeNova; firefox.js:
// browser.nova.enabled)
const CONTAINER_COLORS = Object.freeze({
    gray: '#949297',
    yellow: '#db820e',
    orange: '#f4682c',
    red: '#ed566e',
    pink: '#db54bf',
    purple: '#b864ee',
    violet: '#9871ff',
    blue: '#5a87fd',
    cyan: '#10a4ca',
    green: '#11ae84',
});
// the names two colors had before, which the API still takes
const CONTAINER_COLOR_ALIASES = Object.freeze({turquoise: 'cyan', toolbar: 'gray'});
// the icons of Firefox 160, like the colors
const CONTAINER_ICONS = Object.freeze(['fingerprint', 'briefcase', 'dollar', 'cart', 'vacation', 'gift', 'food', 'fruit', 'pet', 'tree', 'chill', 'circle', 'fence']);
const CONTAINER_STORE = 'firefox-container-';
// a new profile of Firefox has five containers of its own, four for the user and one of the browser, with the ids 1-5: the
// stub leaves them out, and the first container of a profile gets the id that follows
const LAST_OWN_CONTAINER_ID = 5;

for (const name of ['contextualIdentities.onCreated', 'contextualIdentities.onUpdated', 'contextualIdentities.onRemoved']) {
    defineEvent(name, {});
}

// an icon the browser has; refuse(message) - what a wrong one does
function checkContainerIcon(icon, refuse) {
    if (!CONTAINER_ICONS.includes(icon)) {
        refuse(`Invalid icon ${icon} for container`);
    }
}

// the name of a color as the browser keeps it
function toContainerColor(color, refuse) {
    const name = CONTAINER_COLOR_ALIASES[color] ?? color;

    if (!Object.hasOwn(CONTAINER_COLORS, name)) {
        refuse(`Invalid color name ${name} for container`);
    }

    return name;
}

// the containers of a profile at its start
function createContainers(seed) {
    const containers = {identities: [], lastId: LAST_OWN_CONTAINER_ID};

    function refuse(message) {
        throw new Error(`launch: a container of the profile: ${message}`);
    }

    for (const {name, icon, color} of seed) {
        checkContainerIcon(icon, refuse);
        containers.identities.push({id: ++containers.lastId, name, icon, color: toContainerColor(color, refuse)});
    }

    return containers;
}

const toContextualIdentity = ({id, name, icon, color}) => ({
    name,
    icon,
    iconUrl: `resource://usercontext-content/${icon}.svg`,
    color,
    colorCode: CONTAINER_COLORS[color],
    cookieStoreId: CONTAINER_STORE + id,
});

function containerOf(call, cookieStoreId) {
    const number = cookieStoreId.startsWith(CONTAINER_STORE) ? Number(cookieStoreId.slice(CONTAINER_STORE.length)) : NaN;

    return call.profile.containers.identities.find(identity => identity.id === number) ?? call.refuse(`Invalid contextual identity: ${cookieStoreId}`);
}

// a name of whitespace alone is an error of the browser's own, whose text does not reach the page
function checkContainerName(call, name) {
    if (!name.trim()) {
        call.refuse('An unexpected error occurred');
    }
}

defineMethod('contextualIdentities.get', {
    run: (call, cookieStoreId) => toContextualIdentity(containerOf(call, cookieStoreId)),
});

defineMethod('contextualIdentities.query', {
    run: (call, details) => call.profile.containers.identities.filter(identity => !details.name || identity.name === details.name).map(toContextualIdentity),
});

// the id is taken before the name is checked
defineMethod('contextualIdentities.create', {
    run(call, details) {
        const {containers} = call.profile;
        const {name, icon, color} = details;

        checkContainerIcon(icon, call.refuse);

        const identity = {id: containers.lastId + 1, name, icon, color: toContainerColor(color, call.refuse)};

        containers.lastId++;
        checkContainerName(call, name);
        containers.identities.push(identity);
        call.before('contextualIdentities.onCreated', {contextualIdentity: toContextualIdentity(identity)});

        return toContextualIdentity(identity);
    },
});

// what is not given stays; the event comes even when nothing changed
defineMethod('contextualIdentities.update', {
    run(call, cookieStoreId, {name, icon, color}) {
        const identity = containerOf(call, cookieStoreId);
        const changed = {...name !== null && {name}};

        if (color !== null) {
            changed.color = toContainerColor(color, call.refuse);
        }

        if (icon !== null) {
            checkContainerIcon(icon, call.refuse);
            changed.icon = icon;
        }

        checkContainerName(call, name ?? identity.name);
        Object.assign(identity, changed);
        call.before('contextualIdentities.onUpdated', {contextualIdentity: toContextualIdentity(identity)});

        return toContextualIdentity(identity);
    },
});

defineMethod('contextualIdentities.remove', {
    run(call, cookieStoreId) {
        const {identities} = call.profile.containers;
        const identity = containerOf(call, cookieStoreId);

        identities.splice(identities.indexOf(identity), 1);

        // the data of the container goes with it (ContextualIdentityService.sys.mjs, remove)
        for (const addon of call.profile.addons) {
            addon.containerStores.get(cookieStoreId)?.localStorage.clear();
        }

        call.before('contextualIdentities.onRemoved', {contextualIdentity: toContextualIdentity(identity)});

        return toContextualIdentity(identity);
    },
});

// ──────────────────────────────────────────────────────── downloads ────────────────────────────────────────────────────────
// docs/BEHAVIOR-DOWNLOADS.md §1-§7; the fields of an item, the checks of a call and its refusals: the Firefox sources,
// parent/ext-downloads.js. The downloads are of the browser: one list and one counter of ids for the profile. What a download
// ends with, the test says: a blob: address gives its Blob, any other address what its handler of profile.network gives, a
// Save As dialog what profile.user.answerSaveAs says. The file lands in profile.downloadedFiles

// a prop: the folder the browser of the profile saves into, by the os
const DOWNLOAD_FOLDERS = Object.freeze({win: 'C:\\Users\\user\\Downloads', mac: '/Users/user/Downloads', linux: '/home/user/Downloads'});
// the fields of an item whose change downloads.onChanged tells
const DOWNLOAD_CHANGE_KEYS = ['endTime', 'state', 'paused', 'canResume', 'error', 'exists'];
// the options of downloads.download the model knows
const DOWNLOAD_OPTION_KEYS = Object.freeze(['url', 'filename', 'saveAs', 'conflictAction', 'incognito', 'allowHttpErrors']);
// ms after the call the bytes of a download are there and the download ends, units of order: a search made right at the answer
// of the call has answered by then, and it still read no bytes (docs/BEHAVIOR-DOWNLOADS.md §1, §4)
const DOWNLOAD_BYTES_AFTER = 3 * TRIP;
const DOWNLOAD_ENDS_AFTER = 4 * TRIP;

for (const name of ['downloads.onCreated', 'downloads.onChanged', 'downloads.onErased']) {
    defineEvent(name, {});
}

// a download as the browser tells it, DownloadItem: every key is there. mime, which the browser reads from the answer of the
// address, is not modeled
const toDownloadItem = download => ({
    id: download.id,
    url: download.url,
    referrer: undefined,
    filename: download.filename,
    incognito: false,
    cookieStoreId: 'firefox-default',
    danger: 'safe',
    mime: null,
    startTime: download.startTime,
    endTime: null,
    estimatedEndTime: undefined,
    state: download.state,
    paused: false,
    canResume: false,
    error: download.error,
    bytesReceived: download.bytesReceived,
    totalBytes: download.totalBytes,
    fileSize: download.fileSize,
    exists: download.exists,
    byExtensionId: download.addon.id,
    byExtensionName: download.addon.manifest.name,
});

const downloadOf = (call, id) => call.profile.downloads.items.get(id) ?? call.refuse(`Invalid download id ${id}`);

// one event with every field that changed since the last one: {previous, current} of each, then the id
function tellDownloadChanges(profile, download, delay = 0) {
    const item = toDownloadItem(download);
    const changes = {};

    for (const key of DOWNLOAD_CHANGE_KEYS) {
        if (item[key] !== download.told[key]) {
            changes[key] = {previous: download.told[key], current: item[key]};
            download.told[key] = item[key];
        }
    }

    if (Object.keys(changes).length) {
        emit(profile.addon, 'downloads.onChanged', [{...changes, id: download.id}], delay);
    }
}

// the characters the browser puts "_" for in a part of a path: the path separators, the control characters, "%" and what
// the most restrictive file system refuses, the same on every os
const FILE_NAME_INVALID_REGEXP = /[\\/:*?"<>|%\u0001-\u001F\u007F-\u009F]/;
// the names Windows keeps for its devices: such a name alone, or before a dot
const WINDOWS_RESERVED_NAME_REGEXP = /^(COM[1-9]|LPT[1-9]|CON|PRN|AUX|NUL|CLOCK\$)(\.|$)/i;
// the extensions the browser never saves under: it puts ".download" after them
const UNSAFE_FILE_EXTENSION_REGEXP = /^\.(lnk|local|url|scf|desktop)$/i;

// a part of a path as the browser would save it; isFolder - a part that is not the last one (the Firefox sources:
// DownloadPaths.sanitize with the flags downloads.download gives it, nsExternalHelperAppService::SanitizeFileName,
// nsLocalFile::CheckForReservedFileName). The length of a name is not cut there
function sanitizeFileName(name, isFolder, os) {
    let sanitized = '';

    for (const char of name) {
        if (FILE_NAME_INVALID_REGEXP.test(char)) {
            sanitized += '_';
        } else if (/^[\uD800-\uDFFF]$/.test(char)) {
            sanitized += '\uFFFD';
        } else if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(char)) {
            continue;
        } else if (/\p{Zs}/u.test(char) || char === '\uFEFF') {
            // a space of any kind is a plain one, the ideographic one aside; none at the start of the name
            sanitized += sanitized && (char === '\u3000' ? char : ' ');
        } else if (char === '.' || char === '\u180E') {
            sanitized += sanitized && char;
        } else {
            sanitized += /\p{Cf}/u.test(char) ? '_' : char;
        }
    }

    sanitized = sanitized.replace(/[ \u3000.\u180E]+$/, '');

    const dotIndex = sanitized.lastIndexOf('.');
    const extension = dotIndex === -1 ? '' : sanitized.slice(dotIndex).replaceAll(' ', isFolder ? ' ' : '');
    const base = dotIndex === -1 ? sanitized : sanitized.slice(0, dotIndex);
    const suffix = UNSAFE_FILE_EXTENSION_REGEXP.test(extension) ? '.download' : '';

    return (os === 'win' && WINDOWS_RESERVED_NAME_REGEXP.test(base) ? 'Untitled' : base) + extension + suffix;
}

// the path of the file from the downloads folder, its parts joined with "/". The checks come in the order of the browser
// (the Firefox sources: parent/ext-downloads.js): "%" becomes "_", a ".." part is refused, and so is a part the browser
// would save under another name; the names of docs/BEHAVIOR-DOWNLOADS.md §3 come out as they were measured
function toDownloadPath(call, filename) {
    const {os} = call.profile.platformInfo;

    if (!isString(filename)) {
        call.notModeled('a download without a file name');
    }

    if (!filename.length) {
        call.refuse('filename must not be empty');
    }

    // a drive or a slash at the start, and off Windows a "~", the home folder
    if (/^([\\/]|[a-z]:)/i.test(filename) || (os !== 'win' && filename.startsWith('~'))) {
        call.notModeled('a file name that may be an absolute path');
    }

    const parts = filename.replaceAll('%', '_').split(os === 'win' ? /[\\/]/ : '/');

    if (parts.includes('..')) {
        call.refuse('filename must not contain back-references (..)');
    }

    if (parts.some((part, index) => part !== sanitizeFileName(part, index < parts.length - 1, os))) {
        call.refuse('filename must not contain illegal characters');
    }

    if (parts.includes('')) {
        call.notModeled('a file name with an empty part');
    }

    return parts.join('/');
}

// the reader of the address of a download: it gives a promise of the Blob. The Blob of a blob: address is taken at the call,
// so a revoke after it changes nothing (docs/BEHAVIOR-DOWNLOADS.md §5); any other address is answered by its handler of
// profile.network, and the clock stands while it answers
function downloadReaderOf(call, url) {
    const {profile} = call;

    if (url.startsWith('blob:')) {
        const blob = resolveObjectURL(url);

        if (!blob) {
            call.notModeled('a blob: address that is not there');
        }

        return () => Promise.resolve(blob);
    }

    const handler = networkHandlerOf(profile, 'downloads.download', url);

    return () => askNetwork(profile, handler, new Request(url)).then(response => {
        if (!response.ok || response.status === 204 || response.status === 205) {
            throw new NotModeledError(profile, 'downloads.download', `an answer with the status ${response.status}`);
        }

        return hold(profile.clock, response.blob());
    });
}

// the download is in the list and starts: downloads.onCreated comes before the answer, the id, and the item it carries has
// not started yet; the bytes are there after the answer, the end comes later still (docs/BEHAVIOR-DOWNLOADS.md §1). An
// address that fails ends the download with its state and its reason in one event (§7)
function startDownload(call, {url, path, read}) {
    const {profile} = call;
    const {clock, downloads} = profile;
    const {os} = profile.platformInfo;
    const download = {
        id: ++downloads.lastId,
        url,
        path,
        filename: [DOWNLOAD_FOLDERS[os], ...path.split('/')].join(os === 'win' ? '\\' : '/'),
        startTime: null,
        state: 'in_progress',
        error: null,
        bytesReceived: 0,
        totalBytes: -1,
        fileSize: -1,
        exists: false,
        addon: call.caller.addon,
        told: null, // the fields of DOWNLOAD_CHANGE_KEYS as the last event left them
        steps: [], // its records on the clock: a cancel takes them off
        content: null, // {blob} or {failure}, once the address has answered
    };
    const created = toDownloadItem(download);

    downloads.items.set(download.id, download);
    download.told = Object.fromEntries(DOWNLOAD_CHANGE_KEYS.map(key => [key, created[key]]));
    call.before('downloads.onCreated', created);
    download.startTime = new RealDate(clock.time).toISOString();
    read().then(blob => download.content = {blob}, failure => download.content = {failure});

    download.steps.push(schedule(clock, DOWNLOAD_BYTES_AFTER, `the bytes of the download ${download.id}`, () => {
        if (download.content.blob) {
            download.bytesReceived = download.totalBytes = download.content.blob.size;
        }
    }));

    download.steps.push(schedule(clock, DOWNLOAD_ENDS_AFTER, `the end of the download ${download.id}`, () => {
        const {blob, failure} = download.content;

        if (failure instanceof NotModeledError) {
            return;
        }

        if (blob) {
            download.state = 'complete';
            download.fileSize = blob.size;
            download.exists = true;
            profile.downloadedFiles.set(path, blob);
        } else {
            download.state = 'interrupted';
            download.error = 'NETWORK_FAILED';
        }

        tellDownloadChanges(profile, download);
    }));

    return download.id;
}

// the checks come in the order of the browser; a Save As dialog waits for the user, a Cancel in it refuses the call and
// makes no item (docs/BEHAVIOR-DOWNLOADS.md §6)
defineMethod('downloads.download', {
    run(call, options) {
        const {profile} = call;
        const {url, filename, saveAs, conflictAction, incognito, allowHttpErrors} = options;

        // the schema gives incognito and allowHttpErrors as false when they are not named
        checkModeledKeys(call, options, DOWNLOAD_OPTION_KEYS);

        if (incognito || allowHttpErrors) {
            call.notModeled('incognito or allowHttpErrors');
        }

        const path = toDownloadPath(call, filename);

        if (conflictAction === 'prompt') {
            call.refuse('conflictAction prompt not yet implemented');
        }

        if (profile.downloadedFiles.has(path) && conflictAction !== 'overwrite') {
            call.notModeled('a file that is there already, without conflictAction "overwrite"');
        }

        if ([...profile.downloads.items.values()].some(download => download.path === path && download.state === 'in_progress')) {
            call.notModeled('a file another download is writing');
        }

        const read = downloadReaderOf(call, url);
        const start = () => startDownload(call, {url, path, read});

        if (saveAs !== true) {
            return start();
        }

        const {promise, resolve, reject} = Promise.withResolvers();

        profile.saveAsRequests.push(isSaved => {
            if (isSaved) {
                resolve(start());
            } else {
                reject(new Refusal('Download canceled by the user'));
            }
        });

        return promise;
    },
});

// the downloads of a query, in the order of their ids: {id} or all of them
function queryDownloads(call, query) {
    const {id} = query;

    checkModeledKeys(call, query, ['id']);

    return [...call.profile.downloads.items.values()].filter(download => id === null || download.id === id);
}

defineMethod('downloads.search', {
    run: (call, query) => queryDownloads(call, query).map(toDownloadItem),
});

// a download in progress ends with two events: its state first, the reason in an event of its own a trip later, and both
// before the answer (docs/BEHAVIOR-DOWNLOADS.md §4). One that has stopped already is left as it is. The cancel was measured
// before any byte had come: what the item tells of the bytes it had is not modeled
defineMethod('downloads.cancel', {
    run(call, id) {
        const {profile} = call;
        const {clock} = profile;
        const download = downloadOf(call, id);

        if (download.state === 'complete') {
            call.refuse(`Download ${id} is already complete`);
        }

        if (download.state !== 'in_progress') {
            return undefined;
        }

        if (download.bytesReceived > 0) {
            call.notModeled('the cancel of a download whose bytes have come');
        }

        download.steps.forEach(step => cancel(clock, step));
        download.state = 'interrupted';
        tellDownloadChanges(profile, download, TRIP);

        return new Promise(resolve => schedule(clock, 2 * TRIP, `the reason of the canceled download ${id}`, () => {
            download.error = 'USER_CANCELED';
            tellDownloadChanges(profile, download);
            resolve();
        }));
    },
});

// the downloads leave the list, their files stay; the ids come back
defineMethod('downloads.erase', {
    run(call, query) {
        const {items} = call.profile.downloads;
        const erased = queryDownloads(call, query);

        if (erased.some(download => download.state === 'in_progress')) {
            call.notModeled('the erase of a download in progress');
        }

        for (const {id} of erased) {
            items.delete(id);
            call.before('downloads.onErased', id);
        }

        return erased.map(download => download.id);
    },
});

// the file goes, the item still says it exists
defineMethod('downloads.removeFile', {
    run(call, id) {
        const {downloadedFiles} = call.profile;
        const download = downloadOf(call, id);

        if (download.state !== 'complete') {
            call.refuse(`Cannot remove incomplete download id ${id}`);
        }

        if (!downloadedFiles.delete(download.path)) {
            call.refuse(`Could not remove download id ${id} because the file doesn't exist`);
        }
    },
});

defineMethod('downloads.show', {
    run: (call, id) => Boolean(downloadOf(call, id)),
});

// the folder opens in the file manager of the system: nothing for the add-on to see
defineMethod('downloads.showDefaultFolder', {
    run() {},
});

// ──────────────────────────────────────────────────────── bookmarks ────────────────────────────────────────────────────────
// the Firefox sources: browser/components/extensions/parent/ext-bookmarks.js, toolkit/components/places/Bookmarks.sys.mjs and
// PlacesUtils.sys.mjs; what a url is taken as: docs/BEHAVIOR-CREATE-TABS.md §42. The bookmarks are of the browser, one tree
// for the profile. Their events come before the answer: the browser tells them inside the call

const BOOKMARK_ROOT_ID = 'root________';
const BOOKMARK_TAGS_ID = 'tags________';
// the folders a new profile has under the root, in their places, with the titles of an English browser. The folder of the
// tags is there and is never told, so the indexes of the folders after it skip one
const BOOKMARK_TOP_FOLDERS = Object.freeze([
    ['menu________', 'Bookmarks Menu'],
    ['toolbar_____', 'Bookmarks Toolbar'],
    [BOOKMARK_TAGS_ID, ''],
    ['unfiled_____', 'Other Bookmarks'],
    ['mobile______', 'Mobile Bookmarks'],
]);
const BOOKMARK_ID_REGEXP = /^[a-zA-Z0-9\-_]{12}$/;
// the numbers of the types in the text of a refusal
const BOOKMARK_TYPE_CODES = Object.freeze({bookmark: 1, folder: 2, separator: 3});
// the longest title the browser keeps: a longer one is cut (PlacesUtils.sys.mjs, DB_TITLE_LENGTH_MAX)
const BOOKMARK_TITLE_MAX_LENGTH = 4096;
// the titles the browser keeps for the folders under the root, not the ones it shows (Database.cpp)
const BOOKMARK_TOP_FOLDER_KEPT_TITLES = Object.freeze(['menu', 'toolbar', 'tags', 'unfiled', 'mobile']);

for (const name of ['bookmarks.onCreated', 'bookmarks.onRemoved', 'bookmarks.onChanged', 'bookmarks.onMoved']) {
    defineEvent(name, {});
}

const isTopBookmarkFolder = node => node.parent?.id === BOOKMARK_ROOT_ID;
const indexOfBookmark = node => node.parent ? node.parent.children.indexOf(node) : 0;
const shownBookmarksOf = node => (node.children ?? []).filter(child => child.id !== BOOKMARK_TAGS_ID);

// a node of the tree: a folder has children and no url
function addBookmark(bookmarks, parent, index, {id = `bookmark${String(++bookmarks.lastNumber).padStart(4, '0')}`, title, url, dateAdded}) {
    const node = {id, parent, title, url, dateAdded, type: url === undefined ? 'folder' : 'bookmark', children: url === undefined ? [] : undefined};

    parent?.children.splice(index, 0, node);
    bookmarks.nodes.set(id, node);

    return node;
}

// the bookmarks of a profile at its start: the root, its folders and what the test puts into them, {the id of a folder under
// the root: [{title, url} or {title, children}]}
function createBookmarks(time, seed) {
    const bookmarks = {nodes: new Map, lastNumber: 0, root: null};

    function addSeeded(parent, items) {
        for (const {title = '', url, children} of items) {
            const node = addBookmark(bookmarks, parent, parent.children.length, {title, url: children ? undefined : new URL(url).href, dateAdded: time});

            if (children) {
                addSeeded(node, children);
            }
        }
    }

    bookmarks.root = addBookmark(bookmarks, null, 0, {id: BOOKMARK_ROOT_ID, title: '', dateAdded: time});

    for (const [id, title] of BOOKMARK_TOP_FOLDERS) {
        addBookmark(bookmarks, bookmarks.root, bookmarks.root.children.length, {id, title, dateAdded: time});
    }

    for (const [folderId, items] of Object.entries(seed)) {
        const folder = bookmarks.nodes.get(folderId);

        if (!folder || !isTopBookmarkFolder(folder) || folderId === BOOKMARK_TAGS_ID) {
            throw new Error(`launch: bookmarks: "${folderId}" is not a folder under the root of the bookmarks`);
        }

        addSeeded(folder, items);
    }

    return bookmarks;
}

// the node of an id, the folder of the tags aside; notFound - the text the method refuses an id with that no bookmark has
function bookmarkOf(call, id, notFound = null) {
    const node = call.profile.bookmarks.nodes.get(id);

    if (!BOOKMARK_ID_REGEXP.test(id) || id === BOOKMARK_TAGS_ID || (!node && !notFound)) {
        call.notModeled('an id that is not of the form of an id, the folder of the tags, or an id no bookmark has in this method');
    }

    return node ?? call.refuse(notFound);
}

// a node as the browser tells it; withChildren - a folder with everything under it. A folder has the key url, undefined; the
// title of a folder under the root is of the language of the browser, and the stub knows the English ones
function toBookmarkNode(call, node, withChildren = false) {
    const isFolder = node.type === 'folder';

    if (isTopBookmarkFolder(node) && !call.profile.locale.startsWith('en')) {
        call.notModeled(`the title of a folder under the root of the bookmarks in the locale ${call.profile.locale}`);
    }

    return {
        id: node.id,
        title: node.title,
        index: indexOfBookmark(node),
        dateAdded: node.dateAdded,
        type: node.type,
        url: node.url,
        ...node.parent && {parentId: node.parent.id},
        ...isFolder && {dateGroupModified: node.dateAdded},
        ...isFolder && withChildren && {children: shownBookmarksOf(node).map(child => toBookmarkNode(call, child, true))},
    };
}

// the address of a bookmark as the browser keeps it (docs/BEHAVIOR-CREATE-TABS.md §42): what the URL constructor gives. For
// a page of an extension named by anything but a uuid the constructor of Node gives another form than the one of Firefox
function toBookmarkUrl(call, url) {
    if (url.startsWith('moz-extension:') && !/^moz-extension:\/\/[a-z\d-]+(\/|$)/.test(url)) {
        call.notModeled('the form the browser gives the address of a page of an extension that is not named by a uuid');
    }

    return new URL(url).href;
}

defineMethod('bookmarks.get', {
    run: (call, idOrIdList) => [idOrIdList].flat().map(id => toBookmarkNode(call, bookmarkOf(call, id, 'Bookmark not found'))),
});

// the root has the key parentId, undefined
defineMethod('bookmarks.getTree', {
    run: call => [{...toBookmarkNode(call, call.profile.bookmarks.root, true), parentId: undefined}],
});

defineMethod('bookmarks.getSubTree', {
    run(call, id) {
        const node = bookmarkOf(call, id);

        return [{...toBookmarkNode(call, node, true), parentId: node.parent?.id}];
    },
});

defineMethod('bookmarks.getChildren', {
    run: (call, id) => shownBookmarksOf(bookmarkOf(call, id)).map(child => toBookmarkNode(call, child)),
});

// by the exact title and the exact address; the order of the browser is not in the sources, here it is the order of the tree.
// The title the browser keeps for a folder under the root is not the one it shows: a search by a shown title does not find
// such a folder, and a search by a kept one finds it under its shown title, which is not modeled
defineMethod('bookmarks.search', {
    run(call, query) {
        const {root} = call.profile.bookmarks;

        if (!isPlainObject(query) || query.query != null || (!query.title && !query.url)) {
            call.notModeled('a search by words, or without a title and a url');
        }

        if (BOOKMARK_TOP_FOLDER_KEPT_TITLES.includes(query.title)) {
            call.notModeled(`a search by "${query.title}", the title the browser keeps for a folder under the root`);
        }

        const title = query.title || null;
        const url = query.url ? toBookmarkUrl(call, query.url) : null;
        const isFound = node => (title === null || (node.title === title && !isTopBookmarkFolder(node))) && (url === null || node.url === url);
        const under = node => shownBookmarksOf(node).flatMap(child => [child, ...under(child)]);

        return under(root).filter(isFound).map(node => toBookmarkNode(call, node));
    },
});

// a folder when there is no url and no type; into the folder of other bookmarks when no parent is named; at the end when
// there is no index, an index past the end is the end; a title longer than the browser keeps is cut. A url the URL
// constructor does not take is refused with the bookmark as the browser took it (docs/BEHAVIOR-CREATE-TABS.md §42)
defineMethod('bookmarks.create', {
    run(call, {title, url, type, index, parentId}) {
        const {bookmarks, clock} = call.profile;
        const info = {title: title || '', type: BOOKMARK_TYPE_CODES[type] ?? (url === null ? BOOKMARK_TYPE_CODES.folder : BOOKMARK_TYPE_CODES.bookmark)};
        const isFolder = info.type === BOOKMARK_TYPE_CODES.folder;

        if (!isFolder) {
            info.url = url || '';
        }

        if (index !== null) {
            info.index = index;
        }

        if (parentId === BOOKMARK_ROOT_ID) {
            call.refuse('The bookmark root cannot be modified');
        }

        info.parentGuid = parentId ?? 'unfiled_____';

        if (info.type === BOOKMARK_TYPE_CODES.separator) {
            call.notModeled('a separator');
        }

        if ((!isFolder && !URL.canParse(info.url)) || !BOOKMARK_ID_REGEXP.test(info.parentGuid)) {
            call.refuse(`Invalid bookmark: ${JSON.stringify(info)}`);
        }

        const parent = info.parentGuid === BOOKMARK_TAGS_ID ? call.notModeled('the folder of the tags') : bookmarks.nodes.get(info.parentGuid);

        if (!parent) {
            call.refuse('parentGuid must be valid');
        }

        if (parent.type !== 'folder') {
            call.refuse('parentGuid must be a folder');
        }

        const node = addBookmark(bookmarks, parent, Math.min(index ?? Infinity, parent.children.length), {
            title: info.title.slice(0, BOOKMARK_TITLE_MAX_LENGTH),
            url: isFolder ? undefined : toBookmarkUrl(call, info.url),
            dateAdded: clock.time,
        });

        call.before('bookmarks.onCreated', node.id, {
            id: node.id,
            parentId: parent.id,
            index: indexOfBookmark(node),
            title: node.title,
            dateAdded: node.dateAdded,
            type: node.type,
            url: node.url,
            ...isFolder && {dateGroupModified: node.dateAdded},
        });

        return toBookmarkNode(call, node);
    },
});

// a value that is the same changes nothing and tells nothing; the title, cut as at a create, and the address are told in an
// event each
defineMethod('bookmarks.update', {
    run(call, id, {title, url}) {
        const info = {guid: id, ...title !== null && {title}, ...url !== null && {url}};

        if (id === BOOKMARK_ROOT_ID) {
            call.refuse('The bookmark root cannot be modified');
        }

        if ((title === null && url === null) || (url !== null && !URL.canParse(url))) {
            call.refuse(`Invalid bookmark: ${JSON.stringify(info)}`);
        }

        const node = bookmarkOf(call, id, 'No bookmarks found for the provided GUID');

        if (isTopBookmarkFolder(node) || (url !== null && node.type !== 'bookmark')) {
            call.notModeled('a folder under the root, or the url of a folder');
        }

        const address = url === null ? node.url : toBookmarkUrl(call, url);
        const keptTitle = title === null ? node.title : title.slice(0, BOOKMARK_TITLE_MAX_LENGTH);

        if (keptTitle !== node.title) {
            node.title = keptTitle;
            call.before('bookmarks.onChanged', id, {title: keptTitle});
        }

        if (address !== node.url) {
            node.url = address;
            call.before('bookmarks.onChanged', id, {url: address});
        }

        return toBookmarkNode(call, node);
    },
});

// the index is the place the bookmark ends at. In its own folder no index, or one past the end, is the last place; in another
// folder it is the end. A move that changes nothing tells nothing
defineMethod('bookmarks.move', {
    run(call, id, {parentId, index}) {
        if (id === BOOKMARK_ROOT_ID || parentId === BOOKMARK_ROOT_ID) {
            call.refuse('The bookmark root cannot be modified');
        }

        const node = bookmarkOf(call, id, 'No bookmarks found for the provided GUID');
        const oldParent = node.parent;
        const oldIndex = indexOfBookmark(node);
        const isSameFolder = parentId === null || parentId === oldParent.id;

        if (isTopBookmarkFolder(node)) {
            call.notModeled('a move of a folder under the root');
        }

        // a folder does not go into itself or into a folder under it
        if (!isSameFolder && node.type === 'folder') {
            const target = call.profile.bookmarks.nodes.get(parentId);

            for (let ancestor = target?.type === 'folder' ? target : null; ancestor; ancestor = ancestor.parent) {
                if (ancestor === node) {
                    call.refuse('Cannot insert a folder into itself or one of its descendants');
                }
            }
        }

        const parent = isSameFolder ? oldParent : bookmarkOf(call, parentId, 'No bookmarks found for the provided parentGuid');

        if (parent.type !== 'folder') {
            call.refuse('parentGuid must be a folder');
        }

        const end = parent.children.length - (isSameFolder ? 1 : 0);
        const newIndex = index === null || index > end ? end : index;

        if (!isSameFolder || newIndex !== oldIndex) {
            oldParent.children.splice(oldIndex, 1);
            parent.children.splice(newIndex, 0, node);
            node.parent = parent;
            call.before('bookmarks.onMoved', id, {parentId: parent.id, index: newIndex, oldParentId: oldParent.id, oldIndex});
        }

        return toBookmarkNode(call, node);
    },
});

// one event, for the node itself: what goes with a folder is not told
for (const [name, isWithContents] of [['remove', false], ['removeTree', true]]) {
    defineMethod(`bookmarks.${name}`, {
        run(call, id) {
            const {nodes} = call.profile.bookmarks;

            if (id === BOOKMARK_ROOT_ID) {
                call.refuse('The bookmark root cannot be modified');
            }

            if (BOOKMARK_TOP_FOLDERS.some(([folderId]) => folderId === id)) {
                call.refuse(`Invalid bookmark: ${JSON.stringify({guid: id})}`);
            }

            const node = bookmarkOf(call, id, 'No bookmarks found for the provided GUID.');
            const index = indexOfBookmark(node);
            const parentId = node.parent.id;
            const forget = removed => {
                nodes.delete(removed.id);
                removed.children?.forEach(forget);
            };

            if (!isWithContents && node.children?.length) {
                call.refuse('Cannot remove a non-empty folder.');
            }

            node.parent.children.splice(index, 1);
            forget(node);
            call.before('bookmarks.onRemoved', id, {parentId, index, node: {id, parentId, index, type: node.type, url: node.url, title: node.title}});
        },
    });
}

// ───────────────────────────────────────────────────── browserSettings ─────────────────────────────────────────────────────
// the Firefox sources: parent/ext-browserSettings.js, ExtensionPreferencesManager.sys.mjs, ExtensionSettingsStore.sys.mjs; what
// a new profile has: browser/app/profile/firefox.js. The add-on under test is the only extension that sets them. Whether
// onChange comes before the answer of a set or after it is not in the sources: here it comes after

// the settings the stub knows: what a new profile has, the values a profile may start with, and the value the browser ends
// with for a value that is set. newTabPosition is two preferences, so anything but its two other values is atEnd
const BROWSER_SETTINGS = Object.freeze({
    newTabPosition: {
        initial: 'relatedAfterCurrent',
        isValue: value => ['afterCurrent', 'relatedAfterCurrent', 'atEnd'].includes(value),
        toValue: (call, value) => ['afterCurrent', 'relatedAfterCurrent'].includes(value) ? value : 'atEnd',
    },
    verticalTabs: {
        initial: false,
        isValue: isBoolean,
        toValue: (call, value) => isBoolean(value) ? value : call.refuse(`${value} is not a valid value for verticalTabs.`),
    },
});

// the settings of a profile: values - what the browser has now; ownValues - what it had before the add-on set a value, for
// the settings the add-on holds
function createBrowserSettings(seed) {
    return {
        values: {...Object.fromEntries(Object.entries(BROWSER_SETTINGS).map(([name, {initial}]) => [name, initial])), ...seed},
        ownValues: new Map,
    };
}

const toSettingDetails = ({values, ownValues}, name) => ({
    levelOfControl: ownValues.has(name) ? 'controlled_by_this_extension' : 'controllable_by_this_extension',
    value: values[name],
});

// the add-on lost the permission: the browser has its own values again
function giveBrowserSettingsBack({browserSettings: {values, ownValues}}) {
    ownValues.forEach((value, name) => values[name] = value);
    ownValues.clear();
}

// the details of a call the schemas of Firefox took: what of them no fact covers
function checkSettingDetails(call, details, keys) {
    checkModeledKeys(call, details, keys);

    if (details.incognito) {
        call.notModeled('the private windows');
    }
}

// the only scope the browser has
function checkSettingScope(call, {scope}) {
    if (scope && scope !== 'regular') {
        call.refuse(`Firefox does not support the ${scope} settings scope.`);
    }
}

for (const [name, {toValue}] of Object.entries(BROWSER_SETTINGS)) {
    const path = `browserSettings.${name}`;

    defineEvent(`${path}.onChange`, {});

    defineMethod(`${path}.get`, {
        run(call, details) {
            checkSettingDetails(call, details, ['incognito']);

            return toSettingDetails(call.profile.browserSettings, name);
        },
    });

    // the value is checked before the scope; the event comes for a value that is the same as well
    defineMethod(`${path}.set`, {
        run(call, details) {
            const {browserSettings} = call.profile;
            const {values, ownValues} = browserSettings;

            checkSettingDetails(call, details, ['value', 'scope']);

            if (details.value === undefined) {
                call.notModeled('details without a value');
            }

            const value = toValue(call, details.value);

            checkSettingScope(call, details);

            ownValues.getOrInsert(name, values[name]);
            values[name] = value;
            call.after(`${path}.onChange`, toSettingDetails(browserSettings, name));

            return true;
        },
    });

    // false when the add-on does not hold the setting
    defineMethod(`${path}.clear`, {
        run(call, details) {
            const {browserSettings} = call.profile;
            const {values, ownValues} = browserSettings;

            checkSettingDetails(call, details, ['scope']);
            checkSettingScope(call, details);

            if (!ownValues.has(name)) {
                return false;
            }

            values[name] = ownValues.get(name);
            ownValues.delete(name);
            call.after(`${path}.onChange`, toSettingDetails(browserSettings, name));

            return true;
        },
    });
}

// ──────────────────────────────────────────────────── native messaging ────────────────────────────────────────────────────
// the Firefox sources: NativeMessaging.sys.mjs, ExtensionChild.sys.mjs, child/ext-runtime.js. The host is a prop of the test,
// profile.host(name, handler): handler(message) gives what the host answers, as JSON carries it. A name without a host is
// refused as the browser refuses an application it does not find

const NATIVE_APPLICATION_REGEXP = /^\w+(\.\w+)*$/;
const NATIVE_MESSAGE_MAX_BYTES = 1024 * 1024; // the longest message the browser reads from a native application
const toJson = value => JSON.parse(JSON.stringify(value));

function hostHandlerOf(call, application) {
    return call.profile.hosts.get(application);
}

// what the handler of a host gives for a message, as JSON carries it; the clock stands while the handler answers. An answer
// longer than the browser reads is refused: its length is that of its JSON in UTF-8, the bytes a host writes. What the
// add-on gets from a host that fails or ends without an answer is not modeled: name - the method that records it
function askHost(profile, name, handler, message) {
    return answerOfTest(profile.clock, handler, toJson(message)).then(answer => {
        const bytes = Buffer.byteLength(JSON.stringify(answer) ?? '');

        if (bytes > NATIVE_MESSAGE_MAX_BYTES) {
            throw new Refusal(`Native application tried to send a message of ${bytes} bytes, which exceeds the limit of ${NATIVE_MESSAGE_MAX_BYTES} bytes.`);
        }

        return answer === undefined ? undefined : toJson(answer);
    }, () => {
        throw new NotModeledError(profile, name, 'a host that fails');
    });
}

// a process of the host for every message: its first answer is the answer of the call
defineMethod('runtime.sendNativeMessage', {
    run(call, application, message) {
        const {profile} = call;
        const handler = hostHandlerOf(call, application) ?? call.refuse(`No such native application ${application}`);

        return askHost(profile, 'runtime.sendNativeMessage', handler, message).then(answer => {
            if (answer === undefined) {
                throw new NotModeledError(profile, 'runtime.sendNativeMessage', 'a host that ends without an answer');
            }

            return answer;
        });
    },
});

// one process of the host for the port: every message goes to the handler, what the handler gives comes back as a message.
// Without the host, and after an answer longer than the browser reads, the port is disconnected a trip later, port.error
// says why; the end that disconnects hears nothing
defineMethod('runtime.connectNative', {
    run(call, application) {
        const {profile} = call;
        const {clock} = profile;
        const {context} = call.caller;
        const handler = hostHandlerOf(call, application);

        // a message of the port goes to the host, and its answer comes back to the end
        function sendToHost(message) {
            const data = toJson(message);

            schedule(clock, TRIP, 'a message to the native host', () => handler && askHost(profile, 'runtime.connectNative', handler, data).then(answer => {
                if (answer !== undefined) {
                    schedule(clock, TRIP, 'a message of the native host', () => {
                        if (!end.isDisconnected) {
                            callListeners(context, end.onMessage, PORT_EVENT_SCHEME, [], () => [answer, end.port]);
                        }
                    });
                }
            }, error => {
                if (error instanceof Refusal) {
                    disconnectLater(error.message);
                }
            }));
        }

        const end = createPortEnd(context, application, null, () => [], sendToHost);

        function disconnectLater(message) {
            schedule(clock, TRIP, 'a native port is disconnected by the browser', () => {
                if (!end.isDisconnected) {
                    hearPortDisconnect(end, new Error(message));
                }
            });
        }

        if (!handler) {
            disconnectLater(`No such native application ${application}`);
        }

        return end.port;
    },
});

// ───────────────────────────────────────────── windows and tabs: the tab strip ─────────────────────────────────────────────
// docs/BEHAVIOR-CREATE-TABS.md, docs/BEHAVIOR-MOVE-TABS.md, docs/BEHAVIOR-REMOVE-TABS.md, docs/BEHAVIOR-OPENER.md,
// docs/BEHAVIOR-TABGROUPS.md, docs/BEHAVIOR-ERRORS.md §1, §2; what a tab and a window tell of themselves, the checks of a
// call and its refusals: the Firefox sources, browser/components/extensions/parent/ext-tabs.js, ext-windows.js,
// ext-browser.js, toolkit/components/extensions/parent/ext-tabs-base.js, browser/components/tabbrowser/Tabbrowser.sys.mjs.
// The windows and the tabs are of the browser: a strip per window, one counter of ids for the tabs of the profile and one
// for its windows. An event the browser tells inside a call comes before the answer of the call; the load of a page comes
// after it

const WINDOW_ID_CURRENT = valueOf('windows.WINDOW_ID_CURRENT');
const WINDOW_ID_NONE = valueOf('windows.WINDOW_ID_NONE');
const DEFAULT_COOKIE_STORE = 'firefox-default';
const BLANK_PAGE = 'about:blank';
const NEW_TAB_PAGE = 'about:newtab'; // what a tab created without a url opens (docs/BEHAVIOR-CREATE-TABS.md §16)
const HOME_PAGE = 'about:home'; // what a window created without a url opens (§26)
const READER_PAGE = 'about:reader?url='; // a page in reader mode, its address encoded after it (§30)
const VIEW_SOURCE_PROTOCOL = 'view-source:';
const MAX_URL_LENGTH = 1_048_572; // the longest address of an ordinary scheme the browser parses (§20)
// ms a tab the user closed stays in the strip after tabs.onRemoved (docs/BEHAVIOR-REMOVE-TABS.md §4)
const CLOSING_TAB_LINGERS = 110;
// props: where a window stands and how large it and the page of a tab are
const WINDOW_GEOMETRY = Object.freeze({top: 0, left: 0, width: 1280, height: 720});
const TAB_SIZE = Object.freeze({width: 1280, height: 640});
// the addresses docs/BEHAVIOR-CREATE-TABS.md §16 saw refused: the schemes, and the about: pages
const REFUSED_PROTOCOLS = ['data:', 'file:', 'javascript:', 'chrome:'];
const REFUSED_ABOUT_PAGES = ['about:newtab', 'about:home', 'about:config', 'about:addons', 'about:reader'];

for (const name of ['tabs.onCreated', 'tabs.onRemoved', 'tabs.onActivated', 'tabs.onMoved', 'tabs.onDetached', 'tabs.onAttached', 'windows.onCreated', 'windows.onRemoved', 'windows.onFocusChanged']) {
    defineEvent(name, {});
}

const TAB_UPDATE_FILTER_KEYS = Object.freeze(['urls', 'properties', 'tabId', 'windowId', 'cookieStoreId']);

// the id of a tab, what changed of it and the tab as it is now. A listener with a filter gets the changes of its tab, of
// its window - the one in focus for WINDOW_ID_CURRENT - and of its container, and of a change only the properties it
// named (ext-tabs.js, onUpdated; docs/BEHAVIOR-OPENER.md §10); a property the schema has not is refused by the schemas
// of Firefox when the listener is added
defineEvent('tabs.onUpdated', {
    filter([filter = null], [tabId, changeInfo, tab], context) {
        const {tabId: ofTab = null, windowId = null, cookieStoreId = null, properties = null} = filter ?? {};
        const ofWindow = windowId === WINDOW_ID_CURRENT ? topWindowOf(context.addon.profile).id : windowId;

        if ((ofTab !== null && ofTab !== tabId) || (ofWindow !== null && ofWindow !== tab.windowId) || (cookieStoreId !== null && cookieStoreId !== tab.cookieStoreId)) {
            return false;
        }

        // a change of the address, of the title or of the icon is told only of a tab the add-on may read, toTab (ext-tabs.js,
        // sanitize); of the others, the properties the filter names
        const isReadable = Object.hasOwn(tab, 'url');
        const shown = Object.entries(changeInfo).filter(([key]) => (isReadable || !TAB_PERMISSION_KEYS.includes(key)) && (properties?.includes(key) ?? true));

        return shown.length > 0 && (shown.length === Object.keys(changeInfo).length || [tabId, Object.fromEntries(shown), tab]);
    },
    checkFilter(check, filter) {
        checkModeledKeys(check, filter, TAB_UPDATE_FILTER_KEYS);

        if (filter?.urls != null) {
            check.notModeled('a filter of urls: whether an address matches a pattern');
        }
    },
});

// a tool of the test meets a branch no fact covers: the error goes to the test, the profile does not record it; tool - the
// tool the test called
function notModeledByTool(what, tool = 'profile.user') {
    throw new NotModeledError(null, tool, what);
}

// how a change of the strip is told. tell(event, ...args) - an event of it; tellLater - an event of what the browser does
// once the call has answered; loadDelay - ms until a load the change starts takes its first step; notModeled(what) - a
// branch no fact covers; regrouped and emptied - the changes of the native groups that wait for tellMembership; originUrl -
// the address of the page that asks for a load, which the request of that load tells. A call tells its events before its
// answer, a gesture of the user at once. The call and the profile keep the tellings until the call or the gesture ends
// (assertToldAll)
function tellingOf(call) {
    const telling = {
        tell: call.before,
        tellLater: call.after,
        loadDelay: call.latency + TRIP,
        notModeled: call.notModeled,
        originUrl: call.caller.context.location.href,
        regrouped: [],
        emptied: [],
    };

    call.tellings.push(telling);

    return telling;
}

// a change of the strip outside a call tells its events at once; notModeled(what) - a branch no fact covers
function tellingAtOnce(profile, notModeled) {
    const tell = (name, ...args) => emit(profile.addon, name, args);

    return {tell, tellLater: tell, loadDelay: TRIP, notModeled, originUrl: undefined, regrouped: [], emptied: []};
}

function tellingOfUser(profile) {
    const telling = tellingAtOnce(profile, notModeledByTool);

    profile.tellings.push(telling);

    return telling;
}

// a call or a gesture that changed a native group has told it by its end: a change left in one of its tellings without
// tellMembership is a slip of the model, which the add-on would never hear of; who - the model or the gesture
function assertToldAll(profile, tellings, who) {
    const isUntold = tellings.some(telling => telling.regrouped.length || telling.emptied.length);

    tellings.length = 0;

    if (isUntold) {
        throw mistakeOf(profile, `${who} left a change of a native group untold: a change of the strip ends with tellMembership`);
    }
}

const topWindowOf = profile => profile.windowsByFocus[0]; // the window that was in focus last: the one in focus
const topNormalWindowOf = profile => profile.windowsByFocus.find(win => win.type === 'normal');
// the window of the browser a page is shown in, for the background the one in focus
const currentWindowOf = context => context.browserWindow ?? topWindowOf(context.addon.profile);
const isVisibleTab = tab => !tab.hidden && !tab.isClosing;
// whether the window keeps a visible tab once the tabs isLeaving(tab) names have left it
const hasVisibleTabBut = (win, isLeaving) => win.tabs.some(tab => isVisibleTab(tab) && !isLeaving(tab));
// the normal window in focus, where the gestures of the user were measured
const isNormalInFocus = win => win.type === 'normal' && topWindowOf(win.profile) === win;
const pinnedCountOf = win => win.tabs.filter(tab => tab.pinned).length;
// the sound of a tab the add-on switched (ext-tabs.js, update)
const mutedByAddon = (addon, muted) => ({muted, reason: 'extension', extensionId: addon.id});
const titleOf = tab => tab.title ?? tab.url; // the title of a page is not known here: a tab without one tells its address
// the opener a tab tells: one that is still open in its window (ext-browser.js, openerTabId; docs/BEHAVIOR-OPENER.md §6)
const openerOf = tab => tab.opener && tab.window.profile.tabs.get(tab.opener.id) === tab.opener && tab.opener.window === tab.window ? tab.opener : null;
// the opener of a tab whose opener went to another window: the browser still keeps the tab the opener was in the old
// window, which no tab is any more, so the opener that comes back brings no link back (docs/BEHAVIOR-OPENER.md §9, §20)
const LEFT_OPENER = Object.freeze({id: -1, window: null});

// the native groups (docs/BEHAVIOR-TABGROUPS.md). A group is its tabs, one block of the strip of its window; a pinned tab
// is in none. In the browser a group is an element of the strip that holds its tabs, and what a change of the membership
// tells is late: once the browser has done everything it was asked for, a group left without a tab is gone and tells
// tabGroups.onRemoved, and then every tab that changed its group tells tabs.onUpdated, as it is by then (R7.03 of §9,
// R10.02 of §19, R1.19 of §21; the Firefox sources: tabgroup.mjs, the MutationObserver of a group; tab.mjs, TabGrouped
// and TabUngrouped; ext-tabs.js, onUpdated)
const TAB_GROUP_ID_NONE = valueOf('tabGroups.TAB_GROUP_ID_NONE');
// the colors in the order a new group takes the first one no group has (tabgroup-menu.mjs, COLORS), "gray" as the API
// spells it (ext-tabGroups.js, convert)
const TAB_GROUP_COLORS = Object.freeze(['blue', 'purple', 'cyan', 'orange', 'yellow', 'pink', 'green', 'grey', 'red']);

for (const name of ['tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved']) {
    defineEvent(name, {});
}

// the tabs of a group in the order of the strip. A tab the user closed is one of them until it has left the strip, and
// the group lives that long (tabgroup.mjs, tabs)
const membersOf = group => group.window.tabs.filter(tab => tab.group === group);
// the groups of a window in the order of its strip
const groupsOf = win => [...new Set(win.tabs.filter(tab => tab.group).map(tab => tab.group))];
// a group as the browser tells it (ext-tabGroups.js, convert)
const toTabGroup = group => ({collapsed: group.collapsed, color: group.color, id: group.id, title: group.title, windowId: group.window.id});

// the id the browser gives the group of a number: the moment and the number (Tabbrowser.sys.mjs, addTabGroup;
// ext-browser.js, getExtTabGroupIdForInternalTabGroupId)
const tabGroupIdOf = (profile, number) => profile.clock.time * 1000 + number % 1000;

// a new group of the window, without a tab yet: expanded, without a title, of the color given or of the first one no
// group of the browser has (tabgroup-menu.mjs, nextUnusedColor)
function addTabGroup(profile, win, notModeled, color = null) {
    const taken = Array.from(profile.tabGroups.values(), group => group.color);
    const number = profile.lastTabGroupNumber++;
    const group = {
        id: tabGroupIdOf(profile, number),
        window: win,
        title: '',
        color: color ?? TAB_GROUP_COLORS.find(free => !taken.includes(free)) ?? notModeled('a group made while every color has a group: its color is a random one'),
        collapsed: false,
        number, // grows with every group the browser makes: the order the groups were made in
    };

    profile.tabGroups.set(group.id, group);

    return group;
}

// the group is made anew in the window `win`, the youngest group of the browser: the browser makes a group anew when it
// moves to another window, when its closed window comes back and when the browser starts again (tabgroup.mjs, a
// MutationObserver of its own); isIdNew - it gets a new id too, as after a start of the browser (docs/BEHAVIOR-TABGROUPS.md §6)
function remakeTabGroup(profile, group, win, {isIdNew = false} = {}) {
    group.window = win;
    group.number = profile.lastTabGroupNumber++;

    if (isIdNew) {
        group.id = tabGroupIdOf(profile, group.number);
    }

    profile.tabGroups.set(group.id, group);
}

// a group a tab left is gone when it has no tab now, and waits in `telling` to tell that
function forgetGroupIfEmpty(group, telling) {
    if (group && !membersOf(group).length) {
        group.window.profile.tabGroups.delete(group.id);
        telling.emptied.push(group);
    }
}

// the groups all of whose tabs are among the tabs given, in the order these tabs name them
const wholeGroupsOf = tabs => [...new Set(tabs.map(tab => tab.group))].filter(group => group && membersOf(group).every(tab => tabs.includes(tab)));

// whether a window that closes tells its groups before windows.onRemoved: the browser calls the listeners of the two events
// in the order they were added (R46.19, R46.20 of §34; ext-tabs-base.js, the close listeners of a window). Here an event
// goes to all its listeners at once: listeners of the two added in turns, or in another order in another page, are not
// modeled, and the profile records that
function isGroupEndToldFirst(profile) {
    const orders = openContextsOf(profile.addon).flatMap(context => {
        const [ofGroups, ofWindows] = ['tabGroups.onRemoved', 'windows.onRemoved'].map(name => [...LISTENER_NUMBERS.get(context.listeners.get(name))?.values() ?? []]);

        if (!ofGroups.length || !ofWindows.length) {
            return [];
        }

        return [Math.max(...ofGroups) < Math.min(...ofWindows) ? 'first' : Math.min(...ofGroups) > Math.max(...ofWindows) ? 'last' : 'in turns'];
    });

    if (new Set(orders).size > 1 || orders.includes('in turns')) {
        new NotModeledError(profile, 'tabGroups.onRemoved', 'a window that closes with a group in it, while the listeners of tabGroups.onRemoved and of windows.onRemoved were added in turns, or in another order in another page: the order a listener gets the two events in');
    }

    return orders[0] !== 'last';
}

// the tab becomes a tab of the group, of none for null: a tab that goes from a group to another one tells the new one
// alone (ext-tabs.js, onUpdated). What the change tells waits in `telling` for tellMembership
function setTabGroup(tab, group, telling) {
    const left = tab.group;

    if (left === group) {
        return;
    }

    tab.group = group;
    tab.window.changes++;
    telling.regrouped.push({tab, groupId: group?.id ?? TAB_GROUP_ID_NONE});
    forgetGroupIfEmpty(left, telling);
}

// the browser is done with a change of the strip: the groups it left without a tab tell that they are gone, in the order
// they were made in (nsDOMMutationObserver.cpp, RescheduleForRun), then the tabs that changed their group tell it, each
// as it is now
function tellMembership(telling) {
    for (const group of telling.emptied.splice(0).sort((group, other) => group.number - other.number)) {
        telling.tell('tabGroups.onRemoved', toTabGroup(group), {isWindowClosing: false});
    }

    for (const {tab, groupId} of telling.regrouped.splice(0)) {
        telling.tell('tabs.onUpdated', tab.id, {groupId}, toTab(tab));
    }
}

// a window of the browser, in focus from its start (docs/BEHAVIOR-CREATE-TABS.md §6)
function addWindow(profile, type) {
    const win = {
        id: ++profile.lastWindowId,
        profile,
        type,
        tabs: [], // the strip, a tab the user closed stays in it while it leaves
        active: null,
        // how many times its strip changed - a tab came, left, was pinned or unpinned, another tab became the active one -
        // and how many of these were a change of the active tab. What the browser remembers of a tab is measured for a
        // few routes only: a model compares these two with what they were, and any other route is not modeled
        changes: 0,
        activations: 0,
        // the last tab created without an index for an opener, which the next one of that opener lands after
        // (docs/BEHAVIOR-OPENER.md §19): {opener, tab, changes, activations, wasOpenerActive}, as they were once it was
        // created
        lastRelated: null,
        titlePreface: '',
        sessionValues: new Map, // the key of sessions.setWindowValue as the browser keeps it → the JSON of its value
        closedTabs: [], // the tabs closed in it that the session store keeps, the last closed first: {closedId, closedAt, pos, state}
        panels: {[VIEW.POPUP]: null, [VIEW.SIDEBAR]: null}, // the pages of the add-on open in its panels
    };

    profile.windows.set(win.id, win);
    profile.windowsByFocus.unshift(win);

    return win;
}

// a tab in the strip of a window, at the end when no index is named; the first tab of a window is its active one
function addTab(profile, win, {index = win.tabs.length, url = BLANK_PAGE, title = null, favIconUrl = null, pinned = false, hidden = false, discarded = false, cookieStoreId = DEFAULT_COOKIE_STORE, group = null, opener = null, audible = false, mutedInfo = {muted: false}, lastAccessed = profile.clock.time} = {}) {
    const tab = {
        id: ++profile.lastTabId,
        window: win,
        url,
        title,
        favIconUrl,
        status: 'complete',
        pinned,
        hidden,
        discarded,
        wasLoaded: !discarded, // a page was loaded into it: a tab born discarded has none yet
        pageNumber: ++profile.lastPageNumber, // grows with every page the tabs open: the order the pages were opened in
        cookieStoreId,
        group, // the native group it is a tab of, null for none
        opener,
        // the opener tabs.create linked the tab to, which takes the focus when the tab closes (docs/BEHAVIOR-OPENER.md
        // §18): {tab, changes, activations, isActivated}. The counts are those of the window when the tab was last known
        // to be the active one with the link whole; isActivated - false for a tab born inactive until tabs.update
        // activates it
        owner: null,
        audible,
        mutedInfo,
        lastAccessed,
        isClosing: false, // the user closed it, and it has not left the strip yet
        sessionValues: new Map, // the key of sessions.setTabValue as the browser keeps it → the JSON of its value
        context: null, // the page of the add-on or the content script the test opened in it
        loadSteps: [], // the records of the clock of its load
    };

    win.tabs.splice(index, 0, tab);
    win.active ??= tab;
    win.changes++;
    profile.tabs.set(tab.id, tab);

    return tab;
}

// what a tab tells only to an add-on that may read it (ext-tabs.js, restricted)
const TAB_PERMISSION_KEYS = Object.freeze(['url', 'title', 'favIconUrl']);

// whether the add-on may read the address, the title and the icon of a page: it has the tabs permission, or a host
// permission that takes the address, and its own pages it reads always (the Firefox sources: ext-tabs-base.js,
// hasTabPermission; Extension.sys.mjs: "an extension always gets permission to its own url")
function hasPagePermission(addon, url) {
    return hasPermission(addon, 'tabs') || url.startsWith(`${addon.origin}/`) || addon.hostMatchers.some(matches => matches(url));
}

const hasTabPermission = tab => hasPagePermission(tab.window.profile.addon, tab.url);

// what a tab tells of its page, the keys of TAB_PERMISSION_KEYS
const pageKeysOf = tab => ({url: tab.url, title: titleOf(tab), ...tab.favIconUrl && {favIconUrl: tab.favIconUrl}});

// the title of a window: the one of its active tab after the preface
const windowTitleOf = win => win.titlePreface + titleOf(win.active);

// a tab as the browser tells it (ext-tabs-base.js, convert): the active tab tells the moment of the read as its
// lastAccessed (docs/BEHAVIOR-CREATE-TABS.md §58). isArticle is never told: no page is known here
function toTab(tab) {
    const win = tab.window;
    const isActive = win.active === tab;
    const opener = openerOf(tab);

    return {
        id: tab.id,
        index: win.tabs.indexOf(tab),
        windowId: win.id,
        highlighted: isActive,
        active: isActive,
        attention: false,
        pinned: tab.pinned,
        status: tab.status,
        hidden: tab.hidden,
        discarded: tab.discarded,
        incognito: false,
        ...TAB_SIZE,
        lastAccessed: isActive ? win.profile.clock.time : tab.lastAccessed,
        audible: tab.audible,
        autoDiscardable: true,
        mutedInfo: {...tab.mutedInfo},
        isArticle: undefined,
        isInReaderMode: tab.url.startsWith(READER_PAGE),
        sharingState: {camera: false, microphone: false, screen: undefined},
        successorTabId: -1,
        groupId: tab.group?.id ?? TAB_GROUP_ID_NONE,
        splitViewId: -1,
        cookieStoreId: tab.cookieStoreId,
        ...opener && {openerTabId: opener.id},
        ...hasTabPermission(tab) && pageKeysOf(tab),
    };
}

// a window as the browser tells it (ext-tabs-base.js, WindowBase.convert): its title only to an add-on that may read its
// active tab; getInfo.populate - with its tabs
function toWindow(win, getInfo = null) {
    return {
        id: win.id,
        focused: topWindowOf(win.profile) === win,
        ...WINDOW_GEOMETRY,
        incognito: false,
        type: win.type,
        state: 'normal',
        alwaysOnTop: false,
        title: hasTabPermission(win.active) ? windowTitleOf(win) : undefined,
        ...getInfo?.populate && {tabs: win.tabs.map(toTab)},
    };
}

// the tab of an id a call names: an id no tab has is refused (docs/BEHAVIOR-ERRORS.md §1), and so is the id of a tab the
// user closed (ext-browser.js, _handleTabDestroyed)
function tabOf(call, tabId) {
    return call.profile.tabs.get(tabId) ?? call.refuse(`Invalid tab ID: ${tabId}`);
}

// the window of an id a call names; current - the window WINDOW_ID_CURRENT stands for. An id no window has is refused
// (docs/BEHAVIOR-ERRORS.md §1)
function windowOf(call, windowId, current = currentWindowOf(call.caller.context)) {
    if (windowId === WINDOW_ID_NONE) {
        call.notModeled('the window WINDOW_ID_NONE');
    }

    return windowId === WINDOW_ID_CURRENT ? current : call.profile.windows.get(windowId) ?? call.refuse(`Invalid window ID: ${windowId}`);
}

// the keys of an object of a call the model models, after the schemas of Firefox took the object: a key with a value
// outside them is a branch no fact covers - a key a new version of Firefox adds among them
function checkModeledKeys(call, object, keys) {
    const unknown = Object.keys(object ?? {}).filter(key => object[key] !== null && !keys.includes(key));

    if (unknown.length) {
        call.notModeled(`the ${unknown.join(', ')} of the arguments`);
    }
}

// the details of a call that reads a window
const GET_INFO_KEYS = Object.freeze(['populate', 'windowTypes']);

// the address a call names, resolved against the page that calls, when the add-on may load it into a tab; any other is
// refused, and one of a kind that was not measured is not modeled (docs/BEHAVIOR-CREATE-TABS.md §16, §20, §31).
// isAnyExtensionAllowed - a page of another extension passes too: it does for one tab (§34, §37), not for the list of a
// new window (ext-windows.js)
function loadableUrlOf(call, given, isAnyExtensionAllowed = true) {
    const {addon, context} = call.caller;

    if (!URL.canParse(given, context.location.href)) {
        call.notModeled('a url that is no address');
    }

    const {href: url, protocol, username} = new URL(given, context.location.href);
    const refuse = () => call.refuse(`Illegal URL: ${url}`);
    const isOwn = url.startsWith(`${addon.origin}/`);
    const isWeb = ['http:', 'https:', 'ftp:'].includes(protocol);

    if (url.length > MAX_URL_LENGTH) {
        if (username || !(isWeb || protocol === 'moz-extension:')) {
            call.notModeled('an address over the length limit that has a user name or is not of an ordinary scheme');
        }

        refuse();
    }

    if (isOwn || isWeb || url === BLANK_PAGE) {
        return url;
    }

    if (protocol === 'moz-extension:') {
        return isAnyExtensionAllowed ? url : refuse();
    }

    if (protocol === VIEW_SOURCE_PROTOCOL) {
        const viewed = url.slice(VIEW_SOURCE_PROTOCOL.length);

        if (/^https?:/.test(viewed)) {
            return url;
        }

        return viewed.startsWith('file:') ? refuse() : call.notModeled('the source of an address that is not http, https or file');
    }

    if (REFUSED_PROTOCOLS.includes(protocol) || REFUSED_ABOUT_PAGES.some(page => new RegExp(`^${RegExp.escape(page)}([?#]|$)`).test(url))) {
        refuse();
    }

    call.notModeled(`an address of a kind that was not measured, ${protocol}`);
}

// the address a tab sent to `url` ends on; null - nothing is loaded and the tab stays where it is: about:blank, ftp, a
// page of an extension the browser does not know, reader mode over a page that is not of the web
// (docs/BEHAVIOR-CREATE-TABS.md §16, §30, §34, §37)
function loadTargetOf(profile, url, notModeled) {
    const {addon} = profile;

    if (url === BLANK_PAGE || url.startsWith('ftp:')) {
        return null;
    }

    if (url.startsWith(READER_PAGE)) {
        return /^https?:/.test(decodeURIComponent(url.slice(READER_PAGE.length))) ? url : null;
    }

    if (url.startsWith(`${addon.origin}/`)) {
        return addonFileOf(addon, url) ? url : notModeled('a page of the add-on that is not a file of it');
    }

    if (url.startsWith('moz-extension:')) {
        const extension = [...profile.extensions.values()].find(({uuid}) => url.startsWith(`moz-extension://${uuid}/`));

        if (extension && !extension.isEnabled) {
            notModeled('a page of a disabled extension');
        }

        return extension ? url : null;
    }

    return url;
}

// the container a call names for a new tab: the default one or one the profile has; a container that is not there is
// refused (docs/BEHAVIOR-CREATE-TABS.md §17, §60)
function cookieStoreOf(call, cookieStoreId) {
    if (cookieStoreId === null || cookieStoreId === DEFAULT_COOKIE_STORE) {
        return DEFAULT_COOKIE_STORE;
    }

    if (!cookieStoreId.startsWith(CONTAINER_STORE)) {
        call.notModeled('a cookieStoreId that is not the default one or the one of a container');
    }

    if (!call.profile.containers.identities.some(identity => CONTAINER_STORE + identity.id === cookieStoreId)) {
        call.refuse(`No cookie store exists with ID ${cookieStoreId}`);
    }

    return cookieStoreId;
}

// the load of the tab is over before its end: the tab closes or goes elsewhere. What the request of such a load tells
// then is not measured: with a listener of its end, the profile records that
function cancelLoad(profile, tab) {
    const {addon} = profile;

    if (tab.loadSteps.request && (isHeard(addon, 'webRequest.onErrorOccurred') || isHeard(addon, 'webRequest.onCompleted'))) {
        new NotModeledError(profile, 'webRequest', 'a load that ends before its request does, its tab closed or sent elsewhere: what the request tells');
    }

    tab.loadSteps.forEach(step => cancel(profile.clock, step));
    tab.loadSteps = [];
}

// the tab goes to an address `delay` ms from now: it tells that it loads, then the address, then that it is complete, a
// step of the clock each (docs/BEHAVIOR-CREATE-TABS.md §23, §26, §30, §47). At the second step the page the tab was on is
// gone, and with it the values the button of the add-on had for the tab (ExtensionActions.sys.mjs, handleLocationChange).
// shownFirst - the address the tab tells before the load: its own of before a discard (§30, §53), about:blank of a
// background tab of a new window (§27). tellsBlank - the tab tells about:blank once more while it loads: a tab of a new
// window on a page of the add-on (§66). originUrl - the address of the page that asked for the load, none for a load of
// the browser itself. The load of a page of the web is a request: webRequest.onBeforeRequest comes at the first step,
// before the tab tells that it loads (R21.01, R21.02 of §23), the tab stays on its address while the listeners of the
// request hold it, and goes on a step after they let it go; a request they cancel ends the load, and the tab tells that it
// is complete where it was (the Firefox sources: ext-tabs-base.js, onStateChange)
function startLoad(profile, tab, url, delay, {shownFirst = null, tellsBlank = false, originUrl = undefined} = {}) {
    const {clock, addon} = profile;
    const steps = []; // the records of the clock of this load; the load is over once the tab has other ones
    const start = delay + (shownFirst === null ? 0 : TRIP);
    const isCurrent = () => tab.loadSteps === steps;
    const tellUpdated = changeInfo => emit(addon, 'tabs.onUpdated', [tab.id, changeInfo, toTab(tab)]);

    function step(ms, run) {
        const record = schedule(clock, ms, `a step of the load of the tab ${tab.id}`, run);

        steps.push(record);

        return record;
    }

    // the tab goes to the page, a step after `from` ms: request - what was asked of the network for it, null for nothing.
    // The records of these steps come back
    function commit(request, from) {
        return [
            ...tellsBlank ? [step(from + TRIP, () => tellUpdated({status: 'loading', url: tab.url}))] : [],
            step(from + (tellsBlank ? 2 : 1) * TRIP, () => {
                tab.context?.close();
                addon.browserAction?.tabs.delete(tab);
                tab.url = request?.pageUrl ?? url;
                tab.pageNumber = ++profile.lastPageNumber;
                tellUpdated({status: 'loading', url: tab.url});
            }),
            step(from + (tellsBlank ? 3 : 2) * TRIP, () => {
                tab.status = 'complete';
                tab.wasLoaded = true;
                tab.loadSteps = [];
                tellUpdated({status: 'complete'});
                request?.complete();
            }),
        ];
    }

    function begin() {
        const request = createTabRequest(profile, tab, url, originUrl);
        const answer = request?.send(isCurrent); // the listeners of the request are called before the tab tells that it loads

        tab.status = 'loading';
        tellUpdated({status: 'loading'});

        if (!answer) {
            return;
        }

        // the load waits for the listeners of its request, with no record of the clock
        planned.forEach(record => cancel(clock, record));
        steps.request = request;
        answer.then(isAllowed => {
            if (!isCurrent()) {
                return;
            }

            if (isAllowed) {
                commit(request, 0);
            } else {
                tab.status = 'complete';
                tab.loadSteps = [];
                tellUpdated({status: 'complete'});
            }
        });
    }

    cancelLoad(profile, tab);
    tab.loadSteps = steps;

    if (shownFirst !== null) {
        step(delay, () => {
            tab.url = shownFirst;
            tellUpdated({status: 'complete', url: shownFirst});
        });
    }

    step(start, begin);

    // the steps of a load nobody asks the network about, in their places among the records from the start
    const planned = commit(null, start);
}

// the tab becomes the active one of its window: the tab that was active keeps the moment as its lastAccessed
// (docs/BEHAVIOR-CREATE-TABS.md §58), and is what comes back
function selectTab(profile, tab) {
    const win = tab.window;
    const previous = win.active;

    previous.lastAccessed = profile.clock.time;
    win.active = tab;
    win.activations++;
    win.changes++;

    return previous;
}

// the address a discarded tab loads when it is activated, null for a loaded one; the activation of a hidden tab, and of a
// discarded one on an address nothing is loaded for, is not measured
function activationTargetOf(profile, tab, notModeled) {
    if (tab.hidden) {
        notModeled('the activation of a hidden tab');
    }

    return tab.discarded ? loadTargetOf(profile, tab.url, notModeled) ?? notModeled('the activation of a discarded tab on an address nothing is loaded for') : null;
}

// the tab is activated: a discarded one tells that it is not discarded any more and loads its page (§30, §35, §58), then
// tabs.onActivated, with the tab that was active as the previous one while it is a tab of the window still; one that has
// closed or left for another window is not told (ext-browser.js, emitActivated). A tab born inactive with an opener keeps
// that link whole when its activation is the first change of the strip since its birth (R44.09 of
// docs/BEHAVIOR-OPENER.md §18)
function activateTab(profile, tab, telling) {
    const win = tab.window;

    if (win.active === tab) {
        return;
    }

    const target = activationTargetOf(profile, tab, telling.notModeled);
    const isLinkWhole = tab.owner?.isActivated === false && tab.owner.changes === win.changes;
    const previous = selectTab(profile, tab);
    const isPreviousTold = previous.window === win && profile.tabs.get(previous.id) === previous;

    if (isLinkWhole) {
        Object.assign(tab.owner, {changes: win.changes, activations: win.activations, isActivated: true});
    }

    if (target) {
        tab.discarded = false;
        telling.tell('tabs.onUpdated', tab.id, {discarded: false}, toTab(tab));
        startLoad(profile, tab, target, telling.loadDelay, {shownFirst: tab.wasLoaded ? tab.url : null});
    }

    telling.tell('tabs.onActivated', {tabId: tab.id, previousTabId: isPreviousTold ? previous.id : undefined, windowId: win.id});
}

// the window comes to the front and takes the focus
function focusWindow(profile, win, tell) {
    if (topWindowOf(profile) !== win) {
        profile.windowsByFocus.splice(profile.windowsByFocus.indexOf(win), 1);
        profile.windowsByFocus.unshift(win);
        tell('windows.onFocusChanged', win.id);
    }
}

// the window takes the focus by way of no window: first no window is in focus, then it is (docs/BEHAVIOR-CREATE-TABS.md
// §6, §27)
function tellFocusByWayOfNone(tell, win) {
    tell('windows.onFocusChanged', WINDOW_ID_NONE);
    tell('windows.onFocusChanged', win.id);
}

// whether the opener tabs.create linked a closing active tab to takes the focus (docs/BEHAVIOR-OPENER.md §18): it does
// while the strip did not change since the tab was known to be active with the link whole, and it does not once the
// active tab went to another tab and came back (R44.10). An opener that closes in the same call is passed over (R44.13).
// A hidden opener never takes the focus, whatever happened to the strip (R44.12; Tabbrowser.sys.mjs, _findTabToBlurTo)
function isFocusForOwner(tab, isStaying, notModeled) {
    const win = tab.window;
    const {owner} = tab;
    const changes = win.changes - owner.changes;
    const isSwitchedBack = changes === 2 && win.activations - owner.activations === 2;

    if (owner.tab.hidden) {
        return false;
    }

    if (!owner.isActivated || (changes !== 0 && !isSwitchedBack)) {
        notModeled('the active tab that closes was linked to its opener by tabs.create, and the strip of its window changed since in a way that was not measured: which tab takes the focus');
    }

    if (tab.opener !== owner.tab) {
        notModeled('the active tab that closes was linked to its opener by tabs.create, and tabs.update changed its opener since: which tab takes the focus');
    }

    if (owner.tab.pinned || owner.tab.discarded) {
        notModeled('the active tab that closes was linked by tabs.create to an opener that is pinned or discarded: which tab takes the focus');
    }

    return !isSwitchedBack && isStaying(owner.tab);
}

// the tab that takes the focus when the active tab of a window closes: the opener tabs.create linked it to
// (docs/BEHAVIOR-OPENER.md §18); else the next visible tab to its right, else the nearest to its left (R23.04 and R23.07
// of docs/BEHAVIOR-REMOVE-TABS.md §3, §4, R13.04 of §2). isStaying(tab) - the tab does not close in the same call
function nextActiveOf(profile, tab, notModeled, isStaying = () => true) {
    const {tabs} = tab.window;
    const index = tabs.indexOf(tab);
    const canTakeFocus = other => isVisibleTab(other) && isStaying(other);
    const next = tab.owner && isFocusForOwner(tab, isStaying, notModeled) ? tab.owner.tab : tabs.slice(index + 1).find(canTakeFocus) ?? tabs.slice(0, index).findLast(canTakeFocus);

    activationTargetOf(profile, next, notModeled);

    return next;
}

// what goes with a tab that leaves the strip: its load, its id, its page. The page ends once the removal is told: what it
// sends at its unload reaches the add-on after tabs.onRemoved (R41.01 of docs/BEHAVIOR-LIFECYCLE.md §9)
function forgetTab(profile, tab) {
    const {context} = tab;

    cancelLoad(profile, tab);
    profile.tabs.delete(tab.id);

    if (context) {
        schedule(profile.clock, 0, `the page of the tab ${tab.id} ends`, () => {
            if (!context.closed) {
                context.close();
            }
        });
    }
}

// the window closes with every tab it has, the hidden ones too: tabs.onRemoved of each in the order of the strip, then
// windows.onRemoved (docs/BEHAVIOR-REMOVE-TABS.md §1). Its groups are gone with it: tabGroups.onRemoved of each with
// isWindowClosing, in the order of the strip, before windows.onRemoved or after it, by which of the two was listened to
// first (R46.19, R46.20 of docs/BEHAVIOR-TABGROUPS.md §34; ext-tabGroups.js, onRemoved). A window that was in focus tells
// that no window is, and then the window that was in focus before it takes the focus (§6); tellFocus - how these two
// are told, null for a browser that quits. The session store keeps the window (rememberClosedWindow)
function closeWindow(profile, win, tell, tellFocus) {
    const wasInFocus = topWindowOf(profile) === win;

    rememberClosedWindow(profile, win);
    const groups = groupsOf(win);
    const isGroupEndFirst = groups.length > 0 && isGroupEndToldFirst(profile);
    const tellGroups = () => groups.forEach(group => tell('tabGroups.onRemoved', toTabGroup(group), {isWindowClosing: true}));

    for (const tab of win.tabs.filter(tab => !tab.isClosing)) {
        forgetTab(profile, tab);
        tell('tabs.onRemoved', tab.id, {windowId: win.id, isWindowClosing: true});
    }

    groups.forEach(group => profile.tabGroups.delete(group.id));
    Object.values(win.panels).forEach(panel => panel?.close());
    profile.windows.delete(win.id);
    profile.windowsByFocus.splice(profile.windowsByFocus.indexOf(win), 1);

    if (isGroupEndFirst) {
        tellGroups();
    }

    tell('windows.onRemoved', win.id);

    if (!isGroupEndFirst) {
        tellGroups();
    }

    if (wasInFocus && tellFocus) {
        tellFocusByWayOfNone(tellFocus, topWindowOf(profile));
    }
}

// the tab leaves a window that stays open: gone from the strip when tabs.onRemoved comes (docs/BEHAVIOR-REMOVE-TABS.md
// §3), and when it was the active one `next` is activated after that event (§2). isLingering - the user closed it: it
// stays in the strip, at its index, for a while after the event (§4), a tab of its group that long: a group it was the
// last tab of is gone, and tells that, when the tab has left the strip (R46.26, R46.27 of docs/BEHAVIOR-TABGROUPS.md §33)
function removeTab(profile, tab, telling, {next = null, isLingering = false} = {}) {
    const win = tab.window;
    const leave = () => void win.tabs.splice(win.tabs.indexOf(tab), 1);

    rememberClosedTab(profile, tab);
    win.changes++;

    if (isLingering) {
        tab.isClosing = true;
        schedule(profile.clock, CLOSING_TAB_LINGERS, `the tab ${tab.id} the user closed leaves the strip`, () => {
            const {group} = tab;

            if (!win.tabs.includes(tab)) {
                return;
            }

            leave();

            if (group && profile.tabGroups.get(group.id) === group && !membersOf(group).length) {
                profile.tabGroups.delete(group.id);
                emit(profile.addon, 'tabGroups.onRemoved', [toTabGroup(group), {isWindowClosing: false}]);
            }
        });
    } else {
        leave();
    }

    forgetTab(profile, tab);
    telling.tell('tabs.onRemoved', tab.id, {windowId: win.id, isWindowClosing: false});

    if (next) {
        activateTab(profile, next, telling);
    }
}

// whether a tab the user closes stays in the strip while the browser plays the animation of the close: not a pinned tab,
// not under vertical tabs, not while three tabs of the window play theirs (the Firefox sources: Tabbrowser.sys.mjs,
// removeTab). How long it stays is measured for an unpinned tab (docs/BEHAVIOR-REMOVE-TABS.md §4)
const isCloseAnimated = (profile, tab) => !tab.pinned && !profile.browserSettings.values.verticalTabs && tab.window.tabs.filter(other => other.isClosing).length < 3;

// the tabs leave as gBrowser.removeTabs takes them: window by window, the active tab of a window last. A window that loses
// its last visible tab closes with the tabs it still has, the hidden ones too (docs/BEHAVIOR-REMOVE-TABS.md §1); a pinned
// tab is a visible one (§2). The window closes once the call has answered (§6). The groups all of whose tabs are listed
// leave a window that stays open after the other tabs, group by group in the order the list names them, the tabs of each
// in the order of the strip, and are gone once every tab has left (docs/BEHAVIOR-TABGROUPS.md §26, §33;
// Tabbrowser.sys.mjs, removeTabs, removeTabGroup)
function removeTabs(profile, tabs, telling) {
    // what happens to every window, known before anything leaves
    const plans = Array.from(Map.groupBy(new Set(tabs), tab => tab.window), ([win, listed]) => {
        const isStaying = tab => !listed.includes(tab);
        const isClosing = !hasVisibleTabBut(win, tab => listed.includes(tab));

        return {
            win,
            listed,
            isClosing,
            groups: isClosing ? [] : wholeGroupsOf(listed),
            next: !isClosing && listed.includes(win.active) ? nextActiveOf(profile, win.active, telling.notModeled, isStaying) : null,
        };
    });
    const groups = plans.flatMap(plan => plan.groups);

    if (plans.filter(plan => plan.isClosing).length === profile.windows.size) {
        telling.notModeled('the last window of the browser closes: the browser quits');
    }

    if (plans.some(plan => plan.isClosing && plan.listed.length > 1 && groupsOf(plan.win).length)) {
        telling.notModeled('several tabs closed by one call, which closes their window with a group in it');
    }

    // measured: one window; the active tab is not listed (R26.11, R46.18), or it is a tab of the only whole group
    // (R46.16, R46.17)
    if (groups.length && (plans.length > 1 || (plans[0].next && (groups.length > 1 || plans[0].win.active.group !== groups[0])))) {
        telling.notModeled('whole groups closed in several windows, or with the active tab of the window, which is not a tab of the only such group: where tabGroups.onRemoved stands among the events');
    }

    for (const {win, listed, isClosing, groups, next} of plans) {
        const {active} = win;
        const others = listed.filter(tab => !groups.includes(tab.group));

        others.filter(tab => tab !== active).forEach(tab => removeTab(profile, tab, telling));

        for (const group of groups) {
            const members = membersOf(group);

            members.filter(tab => tab !== active).forEach(tab => removeTab(profile, tab, telling));

            if (members.includes(active)) {
                removeTab(profile, active, telling, {next});
            }

            profile.tabGroups.delete(group.id);
            telling.emptied.push(group);
        }

        if (isClosing) {
            closeWindow(profile, win, telling.tellLater, telling.tellLater);
        } else if (next && others.includes(active)) {
            removeTab(profile, active, telling, {next});
        }
    }

    tellMembership(telling);
}

// what of a pin or of an unpin is not measured: the pin of a hidden tab, and where an unpinned tab that has pinned tabs
// after it goes
function checkPin(tab, isPinned, notModeled) {
    const {tabs} = tab.window;

    if (isPinned && !tab.pinned && tab.hidden) {
        notModeled('the pin of a hidden tab');
    }

    if (!isPinned && tab.pinned && tabs[tabs.indexOf(tab) + 1]?.pinned) {
        notModeled('the unpin of a tab that has pinned tabs after it');
    }
}

// the tab goes to another index of its strip: tabs.onMoved, and nothing when it stands there already
// (docs/BEHAVIOR-MOVE-TABS.md §5)
function moveTabInStrip(tab, toIndex, telling) {
    const win = tab.window;
    const fromIndex = win.tabs.indexOf(tab);

    if (fromIndex === toIndex) {
        return;
    }

    win.tabs.splice(fromIndex, 1);
    win.tabs.splice(toIndex, 0, tab);
    win.changes++;
    telling.tell('tabs.onMoved', tab.id, {windowId: win.id, fromIndex, toIndex});
}

// the tab goes right before another tab of its strip, right after it
function moveTabBefore(tab, other, telling) {
    const {tabs} = tab.window;
    const index = tabs.indexOf(other);

    moveTabInStrip(tab, tabs.indexOf(tab) < index ? index - 1 : index, telling);
}

function moveTabAfter(tab, other, telling) {
    const {tabs} = tab.window;
    const index = tabs.indexOf(other);

    moveTabInStrip(tab, tabs.indexOf(tab) < index ? index : index + 1, telling);
}

// the tab is pinned or unpinned, a change checkPin passed: a pinned tab moves to the end of the pinned ones, tabs.onMoved
// when that is another index; the last pinned tab is unpinned where it stands (docs/BEHAVIOR-TABGROUPS.md §19,
// docs/BEHAVIOR-OPENER.md §17). The pin takes the tab out of its group, told right after the move: tabGroups.onRemoved of
// a group it was the last tab of, then the tab without a group (R10.01, R10.02 of §19). The tabs.onUpdated of the pin
// itself is the caller's to tell, the last of what its call tells of the tab (R46.25 of §37)
function setPinned(tab, isPinned, telling) {
    const win = tab.window;
    const pinnedCount = pinnedCountOf(win);

    tab.pinned = isPinned;
    win.changes++;

    if (isPinned) {
        moveTabInStrip(tab, pinnedCount, telling);
        setTabGroup(tab, null, telling);
        tellMembership(telling);
    }
}

// the tab leaves its window for another one: tabs.onDetached and tabs.onAttached, no other event
// (docs/BEHAVIOR-MOVE-TABS.md §2, §4). In the new window it is a tab without an opener, and the tabs it was the opener of
// lose that link (docs/BEHAVIOR-OPENER.md §7, §9). A hidden tab arrives shown unless it is discarded
// (docs/BEHAVIOR-MOVE-TABS.md §1, §3); a discarded tab loses its session values (§7), a loaded one gets the moment as its
// lastAccessed (§8). The values the button and the sidebar had for the tab go with it, over those of its new window
// (ext-browser.js, tabAdopted). It leaves its group without a word and is born in the group of the tab that holds its new
// index, of none past the end of the strip, without a word as well (docs/BEHAVIOR-TABGROUPS.md §16, §20;
// Tabbrowser.sys.mjs, adoptTab); a collapsed group it is born in expands, which the group tells before the tab leaves
// (R46.13 of §31). A group it was the last tab of is gone and waits in `telling` for tellMembership (§32). group - the group
// it goes in with when its group goes along (adoptTabGroup)
function adoptTab(profile, tab, win, toIndex, telling, group = win.tabs[toIndex]?.group ?? null) {
    const {addon} = profile;
    const from = tab.window;
    const fromIndex = from.tabs.indexOf(tab);
    const left = tab.group;

    if (group?.collapsed) {
        group.collapsed = false;
        telling.tell('tabGroups.onUpdated', toTabGroup(group));
    }

    tab.group = group;
    from.tabs.splice(fromIndex, 1);
    win.tabs.splice(toIndex, 0, tab);
    from.changes++;
    win.changes++;
    tab.window = win;
    tab.opener = null;
    tab.owner = null;

    if (left !== group) {
        forgetGroupIfEmpty(left, telling);
    }

    for (const action of [addon.browserAction, addon.sidebarAction]) {
        const values = action?.tabs.get(tab);

        if (values) {
            action.tabs.delete(tab);
            Object.assign(tabActionValues(action, tab), values);
        }
    }

    for (const other of from.tabs.filter(other => other.opener === tab)) {
        other.opener = LEFT_OPENER;
    }

    if (tab.discarded) {
        tab.sessionValues.clear();
    } else {
        tab.hidden = false;
        tab.lastAccessed = profile.clock.time;
    }

    telling.tell('tabs.onDetached', tab.id, {oldWindowId: from.id, oldPosition: fromIndex});
    telling.tell('tabs.onAttached', tab.id, {newWindowId: win.id, newPosition: toIndex});
}

// a tab that leaves its window in a state no fact covers: pinned, or muted or playing a sound - after tabs.onAttached the
// browser tells the sound of such a tab once more (Tabbrowser.sys.mjs, swapBrowsersAndCloseOther), and where that event
// stands is not measured
function checkLeavingTab(tab, notModeled) {
    if (tab.pinned) {
        notModeled('a pinned tab that leaves its window');
    }

    if (tab.mutedInfo.muted || tab.audible) {
        notModeled('a muted tab, or one that plays a sound, that leaves its window: the tabs.onUpdated of its sound that follows');
    }
}

// what of a move no fact covers, met before a tab moves; what comes back is the windows that lose their active tab, each
// with the tab that takes the focus there, null for a window that is left without a visible tab and closes
// (docs/BEHAVIOR-MOVE-TABS.md §9). Measured: the window is the one in focus; one tab leaves a window that closes, and it
// goes to the window that was in focus before; the last tabs of a group leave without the active tab of a window (R46.14
// of docs/BEHAVIOR-TABGROUPS.md §32); tabs of another window alone arrive in a collapsed group (R46.13 of §31)
function checkMove(profile, movers, destination, notModeled) {
    const leaving = destination ? movers.filter(tab => tab.window !== destination) : [];
    const nextActives = new Map;

    if ([...movers.map(tab => tab.window), ...destination ? [destination] : []].some(win => win.type !== 'normal')) {
        notModeled('a move of a tab from or into a window that is not a normal one');
    }

    for (const tab of leaving) {
        checkLeavingTab(tab, notModeled);
    }

    if (wholeGroupsOf(leaving).length && leaving.some(tab => tab.window.active === tab)) {
        notModeled('the last tabs of a group moved to another window together with the active tab of a window: where tabGroups.onRemoved stands against tabs.onActivated');
    }

    if (leaving.length && leaving.length < movers.length && groupsOf(destination).some(group => group.collapsed)) {
        notModeled('a move into a window with a collapsed group of tabs of that window and of another one');
    }

    for (const [win, left] of Map.groupBy(leaving, tab => tab.window)) {
        const {active} = win;
        const isClosing = !hasVisibleTabBut(win, tab => left.includes(tab));

        if (!left.includes(active)) {
            continue;
        }

        if (topWindowOf(profile) !== win) {
            notModeled('the active tab of a window that is not in focus moved to another window');
        }

        if (isClosing && (left.length > 1 || profile.windowsByFocus[1] !== destination)) {
            notModeled('a move that leaves a window without a visible tab, of several tabs or into a window that was not in focus before it: its events and the window that takes the focus');
        }

        if (isClosing && leaving.length < movers.length && groupsOf(destination).length) {
            notModeled('a move that leaves a window without a visible tab, into a window with a group, together with tabs of that window: where a tab tells its group');
        }

        if (!isClosing && active.owner && left.length > 1) {
            notModeled('the active tab tabs.create linked to an opener moved to another window with other tabs of its window: which tab takes the focus');
        }

        const next = isClosing ? null : nextActiveOf(profile, active, notModeled);

        if (left.includes(next)) {
            notModeled('a move of the active tab of a window to another window with the tab that would take the focus');
        }

        nextActives.set(win, next);
    }

    return nextActives;
}

// the index a tab of a moved list lands at in the window `win`. The first tab that lands there: the index asked for, -1
// and an index past the end being the end. Every next one: right after the tab that landed there before it, which stands
// at lastIndex and steps back by one when the mover is taken from before it (ext-tabs.js, move)
function moveIndexOf(tab, win, index, lastIndex) {
    const isSameWindow = win === tab.window;
    const maxIndex = win.tabs.length - (isSameWindow ? 1 : 0);

    if (lastIndex === null) {
        return index === -1 ? maxIndex : Math.min(index, maxIndex);
    }

    return isSameWindow && win.tabs.indexOf(tab) <= lastIndex ? lastIndex : lastIndex + 1;
}

// the tabs move one by one, as ext-tabs.js moves them, so a list lands as one block in its order, around its first tab
// (docs/BEHAVIOR-MOVE-TABS.md §5, docs/BEHAVIOR-TABGROUPS.md §20, §21). The only tab of its window and a tab sent across
// the edge of the pinned ones stay where they are and are not among the moved ones, which come back. A tab that moves
// takes the group of the tab that holds its new index when it starts to move, and no group when that tab has none: so
// the end of a strip that ends with a group joins the group for a tab of the window, and not for a tab of another one
// (docs/BEHAVIOR-TABGROUPS.md §1, §2, §4, §11, §20, §21). A window that lost its active tab tells the tab that takes the
// focus once every tab has moved; the windows.onFocusChanged of that window next to it in the logs is what a listener
// that was just added is told once (docs/BEHAVIOR-CREATE-TABS.md §70), and is not told here. A window left
// without a visible tab tells the focus of the window that takes it and closes once the call has answered, with the
// hidden tabs it still has (docs/BEHAVIOR-MOVE-TABS.md §9). The tabs tell their groups after that (R46.24 of
// docs/BEHAVIOR-TABGROUPS.md §36). destination - the window the tabs go to, null for the one each is in
function moveTabs(profile, movers, destination, index, telling) {
    const lastIndexes = new Map; // a window → the index of the tab that landed in it last
    const moved = [];
    const nextActives = checkMove(profile, movers, destination, telling.notModeled);

    for (const tab of movers) {
        const win = destination ?? tab.window;
        const isSameWindow = win === tab.window;

        if (isSameWindow && win.tabs.length === 1) {
            lastIndexes.set(win, 0);
            continue;
        }

        const toIndex = moveIndexOf(tab, win, index, lastIndexes.get(win) ?? null);
        const pinnedCount = pinnedCountOf(win);

        if (tab.pinned ? toIndex > pinnedCount : toIndex < pinnedCount) {
            continue;
        }

        if (isSameWindow) {
            const ownIndex = tab.pinned ? Math.min(toIndex, pinnedCount - 1) : toIndex;
            const {group} = win.tabs[ownIndex];

            moveTabInStrip(tab, ownIndex, telling);
            setTabGroup(tab, group, telling);
        } else {
            adoptTab(profile, tab, win, toIndex, telling);
        }

        lastIndexes.set(win, win.tabs.indexOf(tab));
        moved.push(tab);
    }

    for (const [win, next] of nextActives) {
        if (win.active.window === win) {
            continue;
        }

        // a window left without a visible tab: checkMove made sure the destination was in focus before it, and the
        // destination takes the focus now, so the window that closes is not the one in focus
        if (next) {
            activateTab(profile, next, telling);
        } else {
            focusWindow(profile, destination, telling.tell);
            closeWindow(profile, win, telling.tellLater, telling.tellLater);
        }
    }

    tellMembership(telling);

    return moved;
}

// what of a window made of a tab no fact covers, met before the tab moves. Measured: a loaded tab of the normal window in
// focus, visible or hidden, that leaves another visible tab behind; the last tab of a group that is not the active tab of
// its window (R46.15 of docs/BEHAVIOR-TABGROUPS.md §32)
function checkDetach(profile, tab, notModeled) {
    const from = tab.window;

    checkLeavingTab(tab, notModeled);

    if (wholeGroupsOf([tab]).length && from.active === tab) {
        notModeled('a window made of the active tab of a window, which is the last tab of its group: where tabGroups.onRemoved stands against tabs.onActivated');
    }

    if (!isNormalInFocus(from)) {
        notModeled('a window made of a tab of a window that is not the normal window in focus');
    }

    if (tab.discarded || !hasVisibleTabBut(from, other => other === tab)) {
        notModeled('a window made of a tab that is discarded or the last visible one of its window');
    }
}

// the tab becomes the only tab of a new window, which takes the focus by way of no window: tabs.onDetached,
// tabs.onAttached, windows.onCreated that tells the window as not in focus yet, the focus, tabs.onActivated of the tab
// that takes the focus in the window it left when it was the active one there, and tabs.onActivated of the tab itself,
// with itself as the previous one (docs/BEHAVIOR-CREATE-TABS.md §69, docs/BEHAVIOR-MOVE-TABS.md §10). A hidden tab
// arrives shown; the focus of the window it left, which the log of R45.08 has before the focus goes, is what a listener
// that was just added is told once (§70), and is not told here. A group it was the last tab of tells that it is gone
// right before the last of these events (R46.15 of docs/BEHAVIOR-TABGROUPS.md §32). The new window comes back
function detachTab(profile, tab, telling) {
    const from = tab.window;
    const next = from.active === tab ? nextActiveOf(profile, tab, telling.notModeled) : null;
    const win = addWindow(profile, 'normal');

    adoptTab(profile, tab, win, 0, telling);
    win.active = tab;
    telling.tell('windows.onCreated', {...toWindow(win), focused: false});
    tellFocusByWayOfNone(telling.tell, win);

    if (next) {
        activateTab(profile, next, telling);
    }

    tellMembership(telling);
    telling.tell('tabs.onActivated', {tabId: tab.id, previousTabId: tab.id, windowId: win.id});

    return win;
}

// the tab is hidden or shown: one tabs.onUpdated, before the answer of the call (docs/BEHAVIOR-CREATE-TABS.md §62)
function setHidden(tab, isHidden, telling) {
    tab.hidden = isHidden;
    tab.window.changes++;
    telling.tell('tabs.onUpdated', tab.id, {hidden: isHidden}, toTab(tab));
}

// the index a tab without one lands at by its opener under relatedAfterCurrent. The first tab of an opener: right after
// it (docs/BEHAVIOR-CREATE-TABS.md §14). The next one: right after the one before it while the strip did not change, the
// opener being the active tab (docs/BEHAVIOR-OPENER.md §19) or a tab of a group (R46.11 of docs/BEHAVIOR-TABGROUPS.md
// §30); and right after the opener again once the active tab went from the opener to another tab and came back (§19)
function relatedTabIndexOf(call, win, opener) {
    const {tabs, lastRelated} = win;
    const {newTabPosition} = call.profile.browserSettings.values;
    const afterOpener = tabs.indexOf(opener) + 1;

    if (newTabPosition !== 'relatedAfterCurrent' || opener.hidden || opener.pinned) {
        call.notModeled(`a tab created without an index with an opener under ${newTabPosition}, with a hidden opener or with a pinned one`);
    }

    if (!tabs.some(tab => tab.opener === opener)) {
        return afterOpener;
    }

    const changes = win.changes - lastRelated?.changes;

    if (lastRelated?.opener === opener && (win.active === opener || opener.group) && changes === 0) {
        return tabs.indexOf(lastRelated.tab) + 1;
    }

    if (lastRelated?.opener === opener && win.active === opener && lastRelated.wasOpenerActive && changes === 2 && win.activations - lastRelated.activations === 2) {
        return afterOpener;
    }

    return call.notModeled('a tab created without an index for an opener that has a tab of its own, after anything but a tab created the same way for the active opener, a tab without a link created right after the opener, or the active tab going to another tab and back');
}

// the index a new tab lands at. A pinned tab: the end of the pinned ones, or its index when that is among them
// (docs/BEHAVIOR-CREATE-TABS.md §64). Another tab: an explicit index wins over newTabPosition, clamped to the tabs that are
// not pinned and to the end of the strip (§2, §11, §13); the hidden tabs take indexes like the others (§3). Without one:
// afterCurrent - right after the active tab (§4, §5, §9), at the real end when only hidden tabs follow it (§15);
// relatedAfterCurrent with an opener - by the opener; else the real end of the strip (§1, §15)
function newTabIndexOf(call, win, {index, opener, isPinned}) {
    const {tabs} = win;
    const {newTabPosition} = call.profile.browserSettings.values;
    const pinnedCount = pinnedCountOf(win);
    const activeIndex = tabs.indexOf(win.active);
    const afterActive = tabs.slice(activeIndex + 1);

    if (isPinned) {
        return index === null && win.active.pinned ? call.notModeled('a tab created pinned without an index while the active tab is pinned') : Math.min(index ?? pinnedCount, pinnedCount);
    }

    if (index !== null) {
        return Math.min(Math.max(index, pinnedCount), tabs.length);
    }

    if (opener) {
        return relatedTabIndexOf(call, win, opener);
    }

    if (newTabPosition !== 'afterCurrent') {
        return tabs.length;
    }

    if (afterActive[0]?.hidden) {
        return afterActive.every(tab => tab.hidden) ? tabs.length : call.notModeled('afterCurrent with a hidden tab right after the active one and a visible one beyond it');
    }

    return activeIndex + 1 < pinnedCount ? call.notModeled('afterCurrent with the active tab among the pinned tabs') : activeIndex + 1;
}

// the group a new tab is born in, which tabs.onCreated tells already (docs/BEHAVIOR-TABGROUPS.md §7); toIndex - where the
// tab lands. With an index: the group of the tab that holds the index, unless that tab is the first one of its group -
// the new tab lands before the group then (§7, §25) - and none past the end of the strip (§10). Without an index: the
// group of the active tab under afterCurrent (§10), else none. The opener of the tab is in no group here
function newTabGroupOf(call, win, toIndex, {index, opener, isPinned}) {
    const {tabs, active, lastRelated} = win;
    const {newTabPosition} = call.profile.browserSettings.values;
    const occupant = tabs[toIndex] ?? null;

    if (isPinned) {
        return null;
    }

    if (opener && index === null && lastRelated?.opener === opener && lastRelated.tab.group) {
        call.notModeled('a tab created without an index after a tab of its opener that is in a group, the opener in none');
    }

    if (index !== null) {
        return occupant?.group && membersOf(occupant.group)[0] !== occupant ? occupant.group : null;
    }

    if (newTabPosition !== 'afterCurrent' || opener) {
        return null;
    }

    const tail = tabs.slice(tabs.indexOf(active) + 1);

    if (toIndex === tabs.length && tail.length && (active.group || tail.some(tab => tab.group))) {
        call.notModeled('afterCurrent with only hidden tabs after the active one, the active tab or one of them in a group');
    }

    return active.group;
}

// where a new tab lands and the group it is born in: {index, group}. A tab with an opener that is in a group is born in
// that group, whatever index is asked for: before the tab that holds the index when that is a tab of the group, else
// right after its last tab; without an index it is asked to the place its opener gives it, under atEnd to the end of the
// strip (R46.10, R46.11 of docs/BEHAVIOR-TABGROUPS.md §30; Tabbrowser.sys.mjs, addTab, #insertTabAtIndex)
function newTabPlaceOf(call, win, place) {
    const {tabs} = win;
    const {index, opener, isPinned} = place;
    const group = isPinned ? null : opener?.group ?? null;

    if (!group) {
        const toIndex = newTabIndexOf(call, win, place);

        return {index: toIndex, group: newTabGroupOf(call, win, toIndex, place)};
    }

    if (opener.hidden || group.collapsed) {
        call.notModeled('a tab created with an opener that is hidden, or in a collapsed group');
    }

    const asked = index === null && call.profile.browserSettings.values.newTabPosition === 'atEnd' ? tabs.length : newTabIndexOf(call, win, place);

    return {index: tabs[asked]?.group === group ? asked : tabs.indexOf(membersOf(group).at(-1)) + 1, group};
}

const TAB_CREATE_KEYS = Object.freeze(['windowId', 'index', 'url', 'active', 'pinned', 'openerTabId', 'cookieStoreId', 'openInReaderMode', 'discarded', 'title', 'muted']);

// the tab is born on about:blank, tabs.onCreated comes before the answer and carries it that way, and the page loads
// after the answer (docs/BEHAVIOR-CREATE-TABS.md §12, §23); a tab born discarded tells its address at once and loads
// nothing (§46, §53). A tab born pinned or muted is that way in tabs.onCreated already, and a tabs.onUpdated of the pin or
// of the sound follows it, before tabs.onActivated (§64, §65). What is refused and with which text: §16, §17, §20, §30,
// §60, docs/BEHAVIOR-OPENER.md §12, §13, and the Firefox sources, in the order of ext-tabs.js. Without a windowId the tab
// goes to the normal window in focus (§6)
defineMethod('tabs.create', {
    run(call, createProperties) {
        const {profile} = call;

        checkModeledKeys(call, createProperties, TAB_CREATE_KEYS);

        const {windowId = null, index = null, url = null, active = null, pinned = null, openerTabId = null, cookieStoreId = null, openInReaderMode = null, discarded = null, title = null, muted = null} = createProperties;
        const win = windowId === null ? topNormalWindowOf(profile) : windowOf(call, windowId);

        if (win?.type !== 'normal') {
            call.notModeled('a tab created where no normal window is in focus, or in a window that is not a normal one');
        }

        const store = cookieStoreOf(call, cookieStoreId);
        const page = url === null ? NEW_TAB_PAGE : loadableUrlOf(call, url);
        const address = url !== null && openInReaderMode ? READER_PAGE + encodeURIComponent(page) : page;
        const opener = openerTabId === null ? null : profile.tabs.get(openerTabId) ?? call.refuse(`Invalid tab ID: ${openerTabId}`);
        const isActive = active ?? !discarded;

        if (opener && opener.window !== win) {
            call.refuse('Opener tab must be in the same window as the tab being created');
        }

        if (discarded && isActive) {
            call.refuse('Active tabs cannot be created and discarded.');
        }

        if (discarded && pinned) {
            call.refuse('Pinned tabs cannot be created and discarded.');
        }

        if (discarded && address.startsWith('about:')) {
            call.refuse('Cannot create a discarded new tab or "about" urls.');
        }

        if (!discarded && title) {
            call.refuse('Title may only be set for discarded tabs.');
        }

        if (muted && (pinned || isActive)) {
            call.notModeled('a tab created muted and pinned, or muted and active: the order of its events');
        }

        if (pinned && opener) {
            call.notModeled('a tab created pinned with an opener');
        }

        const target = discarded ? null : loadTargetOf(profile, address, call.notModeled);
        const {lastRelated} = win;
        // a tab without a link born inactive right after the opener of the last related tab: that tab stays remembered
        const isBesideOpener = !opener && !pinned && !isActive && lastRelated?.changes === win.changes && index === win.tabs.indexOf(lastRelated.opener) + 1;
        const {index: toIndex, group} = newTabPlaceOf(call, win, {index, opener, isPinned: Boolean(pinned)});

        // a tab born in a collapsed group expands it, which the group tells before tabs.onCreated (R46.12 of
        // docs/BEHAVIOR-TABGROUPS.md §31; Tabbrowser.sys.mjs, #insertTabAtIndex)
        if (group?.collapsed) {
            if (index === null || isActive) {
                call.notModeled('a tab created in a collapsed group without an index, or as the active tab');
            }

            group.collapsed = false;
            call.before('tabGroups.onUpdated', toTabGroup(group));
        }

        const tab = addTab(profile, win, {
            index: toIndex,
            url: discarded ? address : BLANK_PAGE,
            title: discarded ? title : null,
            pinned: Boolean(pinned),
            discarded: Boolean(discarded),
            cookieStoreId: store,
            group,
            opener,
            ...muted && {mutedInfo: mutedByAddon(call.caller.addon, true)},
        });
        const previous = isActive ? selectTab(profile, tab) : null;

        // what the window remembers of the tab (docs/BEHAVIOR-OPENER.md §18, §19)
        {
            const {changes, activations} = win;

            tab.owner = opener && {tab: opener, changes, activations, isActivated: isActive};

            if (opener && index === null) {
                win.lastRelated = {opener, tab, changes, activations, wasOpenerActive: win.active === opener};
            } else if (isBesideOpener) {
                lastRelated.changes = changes;
            }
        }

        call.before('tabs.onCreated', toTab(tab));

        if (pinned) {
            call.before('tabs.onUpdated', tab.id, {pinned: true}, toTab(tab));
        }

        if (muted) {
            call.before('tabs.onUpdated', tab.id, {mutedInfo: {...tab.mutedInfo}}, toTab(tab));
        }

        if (previous) {
            call.before('tabs.onActivated', {tabId: tab.id, previousTabId: previous.id, windowId: win.id});
        }

        if (target) {
            const {loadDelay, originUrl} = tellingOf(call);

            startLoad(profile, tab, target, loadDelay, {originUrl});
        }

        return toTab(tab);
    },
});

// (docs/BEHAVIOR-ERRORS.md §1, §2)
defineMethod('tabs.get', {
    run(call, tabId) {
        return toTab(tabOf(call, tabId));
    },
});

// the tab the page lives in; a page that lives in none gets nothing (docs/BEHAVIOR-API.md §5)
defineMethod('tabs.getCurrent', {
    run: call => call.caller.context.tab ? toTab(call.caller.context.tab) : undefined,
});

// the keys of a query that are compared with what a tab tells of itself (ext-tabs-base.js, TabBase.matches)
const TAB_QUERY_TAB_KEYS = ['active', 'audible', 'autoDiscardable', 'discarded', 'hidden', 'highlighted', 'index', 'openerTabId', 'pinned', 'status', 'groupId', 'splitViewId'];
const TAB_QUERY_KEYS = Object.freeze([
    'active', 'pinned', 'audible', 'autoDiscardable', 'muted', 'highlighted', 'currentWindow', 'lastFocusedWindow', 'discarded', 'hidden', 'camera', 'microphone',
    'status', 'title', 'url', 'windowId', 'windowType', 'index', 'cookieStoreId', 'openerTabId', 'groupId', 'splitViewId', 'screen',
]);

// the tabs of the windows the query names, window by window in the order the windows were opened, by their indexes; a key
// that is not given or is null does not count (ext-tabs-base.js: TabManagerBase.query, WindowBase.matches,
// TabBase.matches). The url is a match pattern or a list of them (MDN), a page of an extension too: a published add-on
// looks for its own pages so. A tab the user closed is there while it leaves the strip
// (docs/BEHAVIOR-REMOVE-TABS.md §4); a popup window is left out by windowType alone (docs/BEHAVIOR-CREATE-TABS.md §61)
defineMethod('tabs.query', {
    run(call, queryInfo) {
        const {profile} = call;
        const current = currentWindowOf(call.caller.context);

        checkModeledKeys(call, queryInfo, TAB_QUERY_KEYS);

        const query = Object.fromEntries(Object.entries(queryInfo).filter(([, value]) => value != null));
        const is = (key, value) => !Object.hasOwn(query, key) || query[key] === value;

        if (Object.hasOwn(query, 'title')) {
            call.notModeled('a query by title: whether a title matches a pattern');
        }

        // which pages <all_urls> covers in a query of tabs is not measured
        const urlMatchers = Object.hasOwn(query, 'url') ? [query.url].flat().map(pattern => pattern === '<all_urls>' ? null : matcherOf(pattern, {schemes: QUERY_PATTERN_SCHEMES})) : null;

        if (urlMatchers?.includes(null)) {
            call.notModeled('a match pattern <all_urls>, or of another form than scheme://host/path');
        }

        return [...profile.windows.values()]
            .filter(win => is('lastFocusedWindow', win === topWindowOf(profile)) && is('windowType', win.type) && is('currentWindow', win === current) && is('windowId', query.windowId === WINDOW_ID_CURRENT && win === current ? WINDOW_ID_CURRENT : win.id))
            .flatMap(win => win.tabs.map(toTab))
            .filter(tab => TAB_QUERY_TAB_KEYS.every(key => is(key, tab[key]))
                && is('muted', tab.mutedInfo.muted)
                && is('camera', tab.sharingState.camera)
                && is('microphone', tab.sharingState.microphone)
                && (!Object.hasOwn(query, 'screen') || query.screen === false)
                && (!Object.hasOwn(query, 'cookieStoreId') || [query.cookieStoreId].flat().includes(tab.cookieStoreId))
                // a tab the add-on may not read fits no address (ext-tabs-base.js, matches)
                && (urlMatchers === null || (Object.hasOwn(tab, 'url') && urlMatchers.some(matches => matches(tab.url)))));
    },
});

const TAB_UPDATE_KEYS = Object.freeze(['url', 'active', 'autoDiscardable', 'highlighted', 'pinned', 'muted', 'openerTabId', 'loadReplace', 'successorTabId']);

// the tab goes to the address a load ends on: a loaded tab loads it in place (docs/BEHAVIOR-CREATE-TABS.md §37, §47); a
// discarded one tells first that it is not discarded any more, is on about:blank at the answer, and loads after it (§53)
function navigateTab(profile, tab, target, telling) {
    const {originUrl} = telling;

    if (!tab.discarded) {
        startLoad(profile, tab, target, telling.loadDelay, {originUrl});

        return;
    }

    const shownFirst = tab.wasLoaded ? tab.url : null;

    tab.discarded = false;
    tab.url = BLANK_PAGE;
    telling.tell('tabs.onUpdated', tab.id, {discarded: false}, toTab(tab));
    startLoad(profile, tab, target, telling.loadDelay, {shownFirst, originUrl});
}

// the tab is pointed at an opener of its window, itself too, or with -1 at none: one tabs.onUpdated with the id that was
// given, and none when that is the opener the browser keeps for it; an opener of another window is refused
// (docs/BEHAVIOR-OPENER.md §3, §7, §10). The browser keeps an opener that closed or left the window, so a -1 after that
// is told as well (§20). The link tabs.create makes for the focus is another one and stays as it is (§18)
function setOpener(call, tab, openerTabId) {
    const opener = openerTabId === -1 ? null : tabOf(call, openerTabId);

    if (opener && opener.window !== tab.window) {
        call.refuse('Opener tab must be in the same window as the tab being updated');
    }

    if (tab.opener !== opener) {
        tab.opener = opener;
        call.before('tabs.onUpdated', tab.id, {openerTabId}, toTab(tab));
    }
}

// the changes come in the order of ext-tabs.js: the address, the active tab, the sound, the pin, the opener; their events
// before the answer, the tab as it is then. An opener the browser refuses rejects the call once the other changes are
// made. Without an id it is the active tab of the window in focus. A sound the add-on switches is marked with its id
// (ext-browser.js, mutedInfo); active: false changes nothing
defineMethod('tabs.update', {
    run(call, tabId, updateProperties) {
        const {profile} = call;
        const telling = tellingOf(call);

        checkModeledKeys(call, updateProperties, TAB_UPDATE_KEYS);

        const {url = null, active = null, autoDiscardable = null, highlighted = null, pinned = null, muted = null, openerTabId = null, successorTabId = null} = updateProperties;
        const tab = tabId == null ? topWindowOf(profile).active : tabOf(call, tabId);

        if (autoDiscardable !== null || highlighted !== null || successorTabId !== null) {
            call.notModeled('autoDiscardable, highlighted or successorTabId');
        }

        // what no fact covers is met before the tab changes: a discarded tab that gets an address is loaded by it, so only
        // a hidden one stands in the way of its activation
        const target = url === null ? null : loadTargetOf(profile, loadableUrlOf(call, url), call.notModeled) ?? call.notModeled('a tab sent to an address nothing is loaded for');

        if (active && (url === null || tab.hidden)) {
            activationTargetOf(profile, tab, call.notModeled);
        }

        if (pinned !== null) {
            checkPin(tab, pinned, call.notModeled);
        }

        const isPinChanged = pinned !== null && pinned !== tab.pinned;
        const isMuteChanged = muted !== null && muted !== tab.mutedInfo.muted;

        // measured: a tab of no group pinned by the call that activates it or switches its sound (R46.25 of
        // docs/BEHAVIOR-TABGROUPS.md §37)
        if (isPinChanged && pinned && tab.group && ((active && tab.window.active !== tab) || isMuteChanged)) {
            call.notModeled('a tab of a group pinned by the call that activates it or switches its sound: the order of the events');
        }

        if (target) {
            navigateTab(profile, tab, target, telling);
        }

        // the pin moves the tab at once, the active tab and the sound come next, and the pin itself is told last (R46.25 of
        // docs/BEHAVIOR-TABGROUPS.md §37)
        if (isPinChanged) {
            setPinned(tab, pinned, telling);
        }

        if (active) {
            activateTab(profile, tab, telling);
        }

        if (isMuteChanged) {
            tab.mutedInfo = mutedByAddon(call.caller.addon, muted);
            telling.tell('tabs.onUpdated', tab.id, {mutedInfo: tab.mutedInfo}, toTab(tab));
        }

        if (isPinChanged) {
            telling.tell('tabs.onUpdated', tab.id, {pinned}, toTab(tab));
        }

        if (openerTabId !== null) {
            setOpener(call, tab, openerTabId);
        }

        return toTab(tab);
    },
});

// the tabs of one id or of a list of them, in its order: an id no tab has refuses the whole call, nothing is done
// (ext-tabs.js, getNativeTabsFromIDArray)
function tabsOf(call, tabIds) {
    return [tabIds].flat().map(tabId => tabOf(call, tabId));
}

defineMethod('tabs.remove', {
    run(call, tabIds) {
        removeTabs(call.profile, tabsOf(call, tabIds), tellingOf(call));
    },
});

const TAB_MOVE_KEYS = Object.freeze(['windowId', 'index']);

// the events of a move come before its answer (docs/BEHAVIOR-MOVE-TABS.md §2), and the answer is the tabs that moved, as
// they are then (§1). A window no id has is refused before a tab is looked at (ext-tabs.js)
defineMethod('tabs.move', {
    run(call, tabIds, moveProperties) {
        checkModeledKeys(call, moveProperties, TAB_MOVE_KEYS);

        const {windowId, index} = moveProperties;
        const destination = windowId === null ? null : windowOf(call, windowId);

        return moveTabs(call.profile, tabsOf(call, tabIds), destination, index, tellingOf(call)).map(toTab);
    },
});

// the ids of the tabs the call hid come back: the active tab of a window is passed over (docs/BEHAVIOR-TABGROUPS.md §9),
// and so is a tab that is hidden already (§24) or pinned (Tabbrowser.sys.mjs, hideTab)
defineMethod('tabs.hide', {
    run(call, tabIds) {
        const telling = tellingOf(call);
        const hidden = [];

        for (const tab of tabsOf(call, tabIds)) {
            if (!tab.hidden && !tab.pinned && tab.window.active !== tab) {
                setHidden(tab, true, telling);
                hidden.push(tab.id);
            }
        }

        return hidden;
    },
});

// a hidden tab is shown, any other stays as it is (Tabbrowser.sys.mjs, showTab)
defineMethod('tabs.show', {
    run(call, tabIds) {
        const telling = tellingOf(call);

        for (const tab of tabsOf(call, tabIds)) {
            if (tab.hidden) {
                setHidden(tab, false, telling);
            }
        }
    },
});

// a loaded tab is unloaded: tabs.onUpdated {discarded: true}, and the tab keeps its address, its place, its opener and
// its lastAccessed (R34.04 of docs/BEHAVIOR-CREATE-TABS.md §58, §30, docs/BEHAVIOR-OPENER.md §5); the page the test opened
// in it is gone. The active tab of a window and a discarded tab stay as they are, and the event comes before the answer
// (the Firefox sources: ext-tabs.js, discard; Tabbrowser.sys.mjs, discardBrowser)
defineMethod('tabs.discard', {
    run(call, tabIds) {
        const tabs = [...new Set(tabsOf(call, tabIds))].filter(tab => !tab.discarded && tab.window.active !== tab);

        if (tabs.some(tab => tab.loadSteps.length || tab.audible || (tab.url.startsWith('about:') && tab.url !== BLANK_PAGE && !tab.url.startsWith(READER_PAGE)))) {
            call.notModeled('the discard of a tab that is loading, that plays a sound or that is on an about: page');
        }

        for (const tab of tabs) {
            tab.discarded = true;
            tab.window.changes++;
            tab.context?.close();
            call.before('tabs.onUpdated', tab.id, {discarded: true}, toTab(tab));
        }
    },
});

// a message goes to the page the tab is on: a page of the add-on or its content script, when the test opened one there
// (docs/BEHAVIOR-CREATE-TABS.md §22, §56); nobody listens there - the refusal of docs/BEHAVIOR-ERRORS.md §2, for an id no
// tab has too (the Firefox sources: ExtensionParent.sys.mjs, getTopBrowsingContextId)
defineMethod('tabs.sendMessage', {
    run(call, tabId, message, options = null) {
        const {addon, context} = call.caller;
        const receiver = call.profile.tabs.get(tabId)?.context;

        if (options !== null) {
            call.notModeled('the options of a message to a tab');
        }

        return sendMessage(addon, 'runtime.onMessage', [message, createSender(context)], receiver ? [receiver] : []);
    },
});

// ─────────────────────────────────────────────────────── tabGroups ───────────────────────────────────────────────────────
// docs/BEHAVIOR-TABGROUPS.md §3, §5, §9, §12, §22, §23, §27-§29, §35; what the facts do not have: the Firefox sources,
// browser/components/extensions/parent/ext-tabs.js (group, ungroup), ext-tabGroups.js, schemas/tabGroups.json,
// browser/components/tabbrowser/content/tabgroup.mjs

const TAB_GROUP_OPTION_KEYS = Object.freeze(['tabIds', 'groupId', 'createProperties']);

// the group of an id a call names: an id no group has is refused (ext-tabGroups.js, get)
function tabGroupOf(call, groupId) {
    return call.profile.tabGroups.get(groupId) ?? call.refuse(`No group with id: ${groupId}`);
}

// the tabs become one group, whose id comes back; the events come before the answer (R46.01 of §27). A new group is made
// in the window of the call, at the first tab of the list that is in that window: tabGroups.onCreated, the tabs land in
// it in the order of the list with tabs.onMoved of each that moves, then tabs.onUpdated of every tab (§3); a hidden tab
// is grouped like a visible one (R2.12). The group cannot stand inside another one: when that first tab is a tab of a
// group and not the first one, the new group stands right after that group (R46.22 of §35). With the id of a group the
// tabs join it: the tabs of the window of the call that stand before the group land at its start, the others at its end,
// so a tab next to the group does not move (§23), and a tab of the group stays as it is, with no event (R26.08). Without
// createProperties the window of the call is the one of the page, for the background the one in focus: a tab that
// stands before a group of another window than that one goes to the end of the group (R46.09 of §29). A tab of a group
// leaves it for the new one and tells the new one alone (R46.22); a tab of another window comes to the end of the strip
// first, with tabs.onDetached and tabs.onAttached (R46.23 of §35); a pinned tab is unpinned and tells that after the
// moves (R46.21 of §35; ext-tabs.js, group; tabgroup.mjs, addTabs)
defineMethod('tabs.group', {
    run(call, options) {
        const {profile} = call;
        const telling = tellingOf(call);

        checkModeledKeys(call, options, TAB_GROUP_OPTION_KEYS);
        checkModeledKeys(call, options.createProperties, WINDOW_DETAILS_KEYS);

        const {tabIds, groupId, createProperties} = options;
        const tabs = [...new Set(tabsOf(call, tabIds))];
        const win = windowOf(call, createProperties?.windowId ?? WINDOW_ID_CURRENT);
        const joined = groupId === null ? null : tabGroupOf(call, groupId);
        const home = joined?.window ?? win; // the window of the group
        const indexOf = tab => tab.window.tabs.indexOf(tab);
        const joining = tabs.filter(tab => tab.group !== joined);
        const before = joined ? joining.filter(tab => tab.window === win && indexOf(tab) < indexOf(membersOf(joined)[0])) : [];
        const pinned = tabs.filter(tab => tab.pinned);

        // what no fact covers, met before a tab changes
        {
            if (win.type !== 'normal') {
                call.notModeled('a group in a window that is not a normal one');
            }

            if (home !== win && before.length) {
                call.notModeled('a tab of the window of the call joins a group of another window, from an index before the one of the first tab of the group');
            }

            // measured: the last pinned tab of the window with a tab that is not pinned, into a new group (R46.21)
            if (pinned.length && (joined || tabs.some(tab => tab.group || tab.window !== home))) {
                call.notModeled('a pinned tab that joins a group, or is put into a new one with a tab of a group or of another window');
            }

            pinned.forEach(tab => checkPin(tab, false, call.notModeled));

            // measured: a tab of no group that is not the active tab of its window (R46.23)
            for (const tab of tabs.filter(tab => tab.window !== home)) {
                checkLeavingTab(tab, call.notModeled);

                if (tab.window.type !== 'normal' || tab.window.active === tab || tab.group) {
                    call.notModeled('a tab of another window put into a group, which is the active tab of its window, a tab of a group or a tab of a window that is not a normal one');
                }
            }
        }

        const group = joined ?? addTabGroup(profile, home, call.notModeled);

        function arrive(tab) {
            if (tab.window !== home) {
                adoptTab(profile, tab, home, home.tabs.length, telling);
            }
        }

        if (joined) {
            const [first] = membersOf(group);

            for (const [index, tab] of before.entries()) {
                index ? moveTabAfter(tab, before[index - 1], telling) : moveTabBefore(tab, first, telling);
                setTabGroup(tab, group, telling);
            }

            for (const tab of joining.filter(tab => !before.includes(tab))) {
                arrive(tab);
                moveTabAfter(tab, membersOf(group).at(-1), telling);
                setTabGroup(tab, group, telling);
            }
        } else {
            const anchor = tabs.find(tab => tab.window === home) ?? null;
            const passed = anchor?.group && membersOf(anchor.group)[0] !== anchor ? membersOf(anchor.group).at(-1) : null;

            call.before('tabGroups.onCreated', toTabGroup(group));

            pinned.forEach(tab => setPinned(tab, false, telling));

            for (const [index, tab] of tabs.entries()) {
                arrive(tab);

                if (index) {
                    moveTabAfter(tab, tabs[index - 1], telling);
                } else if (passed && tab !== passed) {
                    moveTabAfter(tab, passed, telling);
                } else if (!passed && anchor && tab !== anchor) {
                    moveTabBefore(tab, anchor, telling);
                }

                setTabGroup(tab, group, telling);
            }

            pinned.forEach(tab => call.before('tabs.onUpdated', tab.id, {pinned: false}, toTab(tab)));
        }

        tellMembership(telling);

        return group.id;
    },
});

// the tabs leave their groups, a tab that is in none is passed over (§22). Of each group its tabs leave in the order of
// the strip: when the first of them is the first tab of the group they stay before it, where they are, else they go
// right after its last tab, with tabs.onMoved of each that moves (§3, §9, §12; ext-tabs.js, ungroup). Then
// tabGroups.onRemoved of a group left without a tab, then tabs.onUpdated of every tab that left (R7.03 of §9, R46.04 of
// §27), all before the answer
defineMethod('tabs.ungroup', {
    run(call, tabIds) {
        const telling = tellingOf(call);

        for (const [group, listed] of Map.groupBy(tabsOf(call, tabIds).filter(tab => tab.group), tab => tab.group)) {
            const members = membersOf(group);
            const leaving = members.filter(tab => listed.includes(tab));

            for (const [index, tab] of leaving.entries()) {
                if (index) {
                    moveTabAfter(tab, leaving[index - 1], telling);
                } else if (tab !== members[0]) {
                    moveTabAfter(tab, members.findLast(member => member !== tab), telling);
                }

                setTabGroup(tab, null, telling);
            }
        }

        tellMembership(telling);
    },
});

defineMethod('tabGroups.get', {
    run: (call, groupId) => toTabGroup(tabGroupOf(call, groupId)),
});

const TAB_GROUP_QUERY_KEYS = Object.freeze(['collapsed', 'color', 'title', 'windowId']);

// the groups of every window, or of the one named, window by window in the order the windows were opened, by the order
// of the strip (R1.01; ext-tabGroups.js, queryGroups). WINDOW_ID_CURRENT is the window in focus, for a page of another
// window too; an id no window has gives nothing. The title is a pattern
defineMethod('tabGroups.query', {
    run(call, queryInfo) {
        const {profile} = call;

        checkModeledKeys(call, queryInfo, TAB_GROUP_QUERY_KEYS);

        const {collapsed = null, color = null, title = null, windowId = null} = queryInfo;
        const ofWindow = windowId === WINDOW_ID_CURRENT ? topWindowOf(profile).id : windowId;

        if (title !== null) {
            call.notModeled('a query by title: whether a title matches a pattern');
        }

        return [...profile.windows.values()]
            .filter(win => ofWindow === null || win.id === ofWindow)
            .flatMap(groupsOf)
            .filter(group => (collapsed === null || group.collapsed === collapsed) && (color === null || group.color === color))
            .map(toTabGroup);
    },
});

const TAB_GROUP_UPDATE_KEYS = Object.freeze(['collapsed', 'color', 'title']);

// the group is collapsed or expanded, gets a color, a title, in that order: a tabGroups.onUpdated for each that changes,
// the group as it is by then, before the answer (R46.05 of §27; ext-tabGroups.js, update). Collapsed is a flag of the
// group alone: its tabs
// stay as they are (§5). A property the schema has not is refused by the schemas of Firefox: the id of a group cannot be
// changed (R3.01 of §5)
defineMethod('tabGroups.update', {
    run(call, groupId, updateProperties) {
        checkModeledKeys(call, updateProperties, TAB_GROUP_UPDATE_KEYS);

        const group = tabGroupOf(call, groupId);

        for (const key of TAB_GROUP_UPDATE_KEYS) {
            const value = updateProperties[key] ?? null;

            if (value !== null && value !== group[key]) {
                group[key] = value;
                call.before('tabGroups.onUpdated', toTabGroup(group));
            }
        }

        return toTabGroup(group);
    },
});

// where a group goes in the window `win` for an index, the one its first tab is asked to stand at, -1 for the end of the
// strip: asked - the index, isForwards - the group goes towards the end of its own strip, and its tabs then leave their
// places before the tabs after it shift (ext-tabGroups.js, move, validateTabIndexForMove)
function tabGroupMoveOf(group, win, index) {
    const {tabs} = win;
    const asked = index === -1 ? tabs.length : Math.min(index, tabs.length);

    return {asked, isForwards: win === group.window && asked > tabs.indexOf(membersOf(group)[0])};
}

// the browser refuses an index among the pinned tabs or between the tabs of another group (R46.07 of §28; ext-tabGroups.js,
// validateTabIndexForMove); refuse(message) - how the refusal is told. What a group tells of a tab of it the user closed,
// which has not left the strip yet, is not measured
function checkTabGroupMove(group, win, index, refuse, notModeled) {
    const {tabs} = win;
    const {asked, isForwards} = tabGroupMoveOf(group, win, index);
    // the slot the group is asked into: the tabs that stand before it and after it once the group has left its place
    const slot = Math.min(isForwards ? asked + membersOf(group).length : asked, tabs.length);
    const before = tabs[slot - 1] ?? null;
    const after = tabs[slot] ?? null;

    if (membersOf(group).some(tab => tab.isClosing)) {
        notModeled('a move of a group with a tab the user closed that has not left the strip yet');
    }

    if (after?.pinned) {
        refuse('Cannot move the group to an index that is in the middle of pinned tabs.');
    }

    if (before && after?.group && before.group === after.group) {
        refuse('Cannot move the group to an index that is in the middle of another group.');
    }
}

// the group goes to an index of its strip checkTabGroupMove passed: tabs.onMoved of every tab of it, the last one first
// when the group goes towards the end, then tabGroups.onMoved; nothing when it stands there already (R46.06, R46.07 of
// §28; ext-tabGroups.js, move; Tabbrowser.sys.mjs, moveTabTo, #handleTabMove)
function moveTabGroup(group, index, telling) {
    const win = group.window;
    const {tabs} = win;
    const members = membersOf(group);
    const fromIndexes = members.map(tab => tabs.indexOf(tab));
    const {asked, isForwards} = tabGroupMoveOf(group, win, index);
    // the tab the group lands next to, with the whole group of that tab when it has one: after it on the way towards the
    // end, before it on the way towards the start; without such a tab the group goes to the end of the strip
    const neighbor = tabs[isForwards ? asked + members.length - 1 : asked] ?? null;

    if (neighbor?.group === group) {
        return;
    }

    const others = tabs.filter(tab => tab.group !== group);
    const block = neighbor?.group ? membersOf(neighbor.group) : [neighbor];
    const toIndex = neighbor ? others.indexOf(isForwards ? block.at(-1) : block[0]) + (isForwards ? 1 : 0) : others.length;

    tabs.splice(0, tabs.length, ...others.slice(0, toIndex), ...members, ...others.slice(toIndex));

    const moved = members.map((tab, order) => ({tab, fromIndex: fromIndexes[order], toIndex: tabs.indexOf(tab)})).filter(({fromIndex, toIndex}) => fromIndex !== toIndex);

    if (!moved.length) {
        return;
    }

    win.changes++;

    for (const {tab, fromIndex, toIndex} of isForwards ? moved.toReversed() : moved) {
        telling.tell('tabs.onMoved', tab.id, {windowId: win.id, fromIndex, toIndex});
    }

    telling.tell('tabGroups.onMoved', toTabGroup(group));
}

// what of a group that leaves its window no fact covers: its window left without a visible tab, a tab of it that leaves in
// a state no fact covers (checkLeavingTab)
function checkGroupLeaving(group, notModeled) {
    if (!hasVisibleTabBut(group.window, tab => tab.group === group)) {
        notModeled('a group that leaves its window without a visible tab');
    }

    membersOf(group).forEach(tab => checkLeavingTab(tab, notModeled));
}

const TAB_GROUP_MOVE_KEYS = Object.freeze(['index', 'windowId']);

// the group goes to the window `win`, where it is made anew with the id it had, its first tab at toIndex: tabs.onDetached
// and tabs.onAttached of every tab of it, in its order, then tabGroups.onMoved (§16, §17, R46.08 of §28;
// Tabbrowser.sys.mjs, adoptTabGroup)
function adoptTabGroup(profile, group, win, toIndex, telling) {
    for (const [order, tab] of membersOf(group).entries()) {
        adoptTab(profile, tab, win, toIndex + order, telling, group);
    }

    remakeTabGroup(profile, group, win);
    telling.tell('tabGroups.onMoved', toTabGroup(group));
}

// the events of a move come before its answer, which is the group where it stands then (R46.06 of §28). In another window
// every tab of the group tells the group once more, after tabGroups.onMoved, and the window in focus stays in focus
// (R46.08 of §28). What is refused: R46.07, ext-tabGroups.js, move
defineMethod('tabGroups.move', {
    run(call, groupId, moveProperties) {
        const {profile} = call;
        const telling = tellingOf(call);

        checkModeledKeys(call, moveProperties, TAB_GROUP_MOVE_KEYS);

        const {index, windowId} = moveProperties;
        const group = tabGroupOf(call, groupId);
        const from = group.window;
        const win = windowId === null ? from : windowOf(call, windowId);

        if (win !== from && win.type !== 'normal') {
            call.refuse('Groups can only be moved to normal windows.');
        }

        checkTabGroupMove(group, win, index, call.refuse, call.notModeled);

        if (win === from) {
            moveTabGroup(group, index, telling);

            return toTabGroup(group);
        }

        const members = membersOf(group);
        const {asked} = tabGroupMoveOf(group, win, index);

        // measured: an expanded group without the active tab of its window, which lands between tabs of no group (R46.08)
        {
            if (group.collapsed || members.includes(from.active) || win.tabs[asked]?.group) {
                call.notModeled('a group moved to another window that is collapsed, has the active tab of its window, or lands at the first tab of a group');
            }

            checkGroupLeaving(group, call.notModeled);
        }

        adoptTabGroup(profile, group, win, asked, telling);
        members.forEach(tab => call.before('tabs.onUpdated', tab.id, {groupId: group.id}, toTab(tab)));

        return toTabGroup(group);
    },
});

// ──────────────────────────────────────────────────────── windows ────────────────────────────────────────────────────────

// (docs/BEHAVIOR-ERRORS.md §1)
defineMethod('windows.get', {
    run(call, windowId, getInfo) {
        checkModeledKeys(call, getInfo, GET_INFO_KEYS);

        return toWindow(windowOf(call, windowId), getInfo);
    },
});

// the window the page is shown in, for the background the one in focus; the window in focus (ext-windows.js)
for (const [name, windowOfContext] of [['getCurrent', currentWindowOf], ['getLastFocused', context => topWindowOf(context.addon.profile)]]) {
    defineMethod(`windows.${name}`, {
        run(call, getInfo) {
            checkModeledKeys(call, getInfo, GET_INFO_KEYS);

            return toWindow(windowOfContext(call.caller.context), getInfo);
        },
    });
}

// the windows in the order they were opened, of the types named: a popup window is left out by windowTypes alone
// (docs/BEHAVIOR-CREATE-TABS.md §61)
defineMethod('windows.getAll', {
    run(call, getInfo) {
        checkModeledKeys(call, getInfo, GET_INFO_KEYS);

        return [...call.profile.windows.values()].filter(win => getInfo?.windowTypes == null || getInfo.windowTypes.includes(win.type)).map(win => toWindow(win, getInfo));
    },
});

const WINDOW_GEOMETRY_KEYS = ['left', 'top', 'width', 'height'];

// where a window stands, how large it is and its state, in what a call gives: a geometry with a state that is not normal
// is refused (ext-windows.js); a geometry, and such a state alone, are not modeled
function checkWindowLayout(call, {state = null, ...properties}) {
    const hasGeometry = WINDOW_GEOMETRY_KEYS.some(key => properties[key] != null);
    const isOtherState = state !== null && state !== 'normal';

    if (hasGeometry && isOtherState) {
        call.refuse(`"state": "${state}" may not be combined with "left", "top", "width", or "height"`);
    }

    if (hasGeometry || isOtherState) {
        call.notModeled('the geometry of a window, or a state that is not normal');
    }
}

const WINDOW_CREATE_KEYS = Object.freeze(['url', 'tabId', 'left', 'top', 'width', 'height', 'focused', 'incognito', 'type', 'state', 'allowScriptsToClose', 'cookieStoreId', 'titlePreface']);

// the window is born with a tab for every url, each on about:blank, and takes the focus (docs/BEHAVIOR-CREATE-TABS.md §6,
// §8); without a url its page is the home page (§26). tabs.onCreated of the first tab, tabs.onActivated and
// windows.onCreated, which tells the window as not in focus yet, come in that order (§26); then the focus, by way of no
// window, and the other tabs (§27), all before the answer; the pages load after it (§66). Any type but normal is a popup
// window (§61). What is refused: the Firefox sources, in the order of ext-windows.js
defineMethod('windows.create', {
    run(call, createData) {
        const {profile} = call;
        const {origin} = call.caller.addon;

        checkModeledKeys(call, createData ?? {}, WINDOW_CREATE_KEYS);

        const {url = null, tabId = null, focused = null, incognito = null, type = null, allowScriptsToClose = null, cookieStoreId = null, titlePreface = null} = createData ?? {};

        if (incognito) {
            call.refuse('Extension does not have permission for incognito mode');
        }

        checkWindowLayout(call, createData ?? {});

        if (focused === false) {
            call.notModeled('a window created without the focus');
        }

        // a window made of a tab that is open already (docs/BEHAVIOR-CREATE-TABS.md §69); what is refused: ext-windows.js
        if (tabId !== null) {
            if (url !== null) {
                call.refuse('`tabId` may not be used in conjunction with `url`');
            }

            if (allowScriptsToClose) {
                call.refuse('`tabId` may not be used in conjunction with `allowScriptsToClose`');
            }

            const tab = tabOf(call, tabId);

            if (cookieStoreId !== null && cookieStoreId !== tab.cookieStoreId) {
                call.refuse('`cookieStoreId` must match the tab\'s cookieStoreId');
            }

            if (type !== null && type !== 'normal') {
                call.notModeled('a window made of a tab with a type that is not normal');
            }

            checkDetach(profile, tab, call.notModeled);

            const win = detachTab(profile, tab, tellingOf(call));

            win.titlePreface = titlePreface ?? '';

            return toWindow(win, {populate: true});
        }

        if (Array.isArray(url) && !url.length) {
            call.notModeled('a window created with an empty list of addresses: what it opens');
        }

        const urls = Array.isArray(url) ? url.map(address => loadableUrlOf(call, address, false)) : [url === null ? HOME_PAGE : loadableUrlOf(call, url)];
        const store = cookieStoreOf(call, cookieStoreId);
        const targets = urls.map(address => loadTargetOf(profile, address, call.notModeled));

        if (targets.some(target => target?.startsWith('moz-extension:') && !target.startsWith(`${origin}/`))) {
            call.notModeled('a window created on a page of another extension: the steps of its load');
        }

        const telling = tellingOf(call);
        const win = addWindow(profile, type === null || type === 'normal' ? 'normal' : 'popup');
        const [first, ...others] = urls.map(() => addTab(profile, win, {cookieStoreId: store}));

        win.titlePreface = titlePreface ?? '';
        telling.tell('tabs.onCreated', toTab(first));
        telling.tell('tabs.onActivated', {tabId: first.id, previousTabId: undefined, windowId: win.id});
        telling.tell('windows.onCreated', {...toWindow(win), focused: false});
        tellFocusByWayOfNone(telling.tell, win);
        others.forEach(tab => telling.tell('tabs.onCreated', toTab(tab)));

        for (const [index, tab] of win.tabs.entries()) {
            const target = targets[index];

            if (target) {
                startLoad(profile, tab, target, telling.loadDelay, {shownFirst: tab === first ? null : BLANK_PAGE, tellsBlank: target.startsWith(`${origin}/`), originUrl: telling.originUrl});
            }
        }

        return toWindow(win, {populate: true});
    },
});

const WINDOW_UPDATE_KEYS = Object.freeze(['left', 'top', 'width', 'height', 'focused', 'drawAttention', 'state', 'titlePreface']);

// the window takes the focus, its title gets a preface; focused: false changes nothing (ext-windows.js)
defineMethod('windows.update', {
    run(call, windowId, updateInfo) {
        checkModeledKeys(call, updateInfo, WINDOW_UPDATE_KEYS);

        const {focused = null, titlePreface = null} = updateInfo;

        checkWindowLayout(call, updateInfo);

        const win = windowOf(call, windowId);

        if (focused) {
            focusWindow(call.profile, win, call.before);
        }

        win.titlePreface = titlePreface ?? win.titlePreface;

        return toWindow(win);
    },
});

// the events of the window that closes come before the answer, the change of the focus after it
// (docs/BEHAVIOR-REMOVE-TABS.md §6)
defineMethod('windows.remove', {
    run(call, windowId) {
        const {profile} = call;
        const win = windowOf(call, windowId);

        if (profile.windows.size === 1) {
            call.notModeled('the last window of the browser closes: the browser quits');
        }

        closeWindow(profile, win, call.before, call.after);
    },
});

// ──────────────────────────────────────────────────────── sessions ────────────────────────────────────────────────────────
// the Firefox sources: browser/components/extensions/parent/ext-sessions.js. A value is kept with its tab or its window as
// JSON, under a key of the add-on; a tab or a window that is gone refuses (docs/BEHAVIOR-CREATE-TABS.md §29)

// the key a value of sessions of the add-on is kept under, as the browser keeps it
const sessionKeyOf = (addon, key) => `extension:${addon.id}:${key}`;

for (const [kind, holderOf] of [['Tab', tabOf], ['Window', windowOf]]) {
    defineMethod(`sessions.set${kind}Value`, {
        run(call, id, key, value) {
            holderOf(call, id).sessionValues.set(sessionKeyOf(call.caller.addon, key), JSON.stringify(value));
        },
    });

    defineMethod(`sessions.get${kind}Value`, {
        run(call, id, key) {
            const json = holderOf(call, id).sessionValues.get(sessionKeyOf(call.caller.addon, key));

            return json === undefined ? undefined : JSON.parse(json);
        },
    });

    defineMethod(`sessions.remove${kind}Value`, {
        run(call, id, key) {
            holderOf(call, id).sessionValues.delete(sessionKeyOf(call.caller.addon, key));
        },
    });
}

// the closed tabs and windows the session store keeps (the Firefox sources: browser/components/sessionstore/
// SessionStore.sys.mjs; what the API tells of them: ext-sessions.js, ext-browser.js, convertFromSessionStoreClosedData).
// A tab closed in a window that stays open is kept with that window, a tab that closes with its window is kept in the
// record of the window; one counter gives both their ids. The store keeps no tab whose only page is an empty one, and no
// window without a tab worth keeping. The stub knows no history of a tab: its address is its only page
const MAX_TABS_UNDO = 25; // browser.sessionstore.max_tabs_undo (firefox.js): the closed tabs kept for a window
const MAX_WINDOWS_UNDO = 5; // browser.sessionstore.max_windows_undo: the closed windows kept
const UNSAVED_PAGES = [BLANK_PAGE, HOME_PAGE, NEW_TAB_PAGE];

// what the store keeps of a tab; a tab that never loaded a page, or closes on its way to its first one, may have nothing
// to keep: whether it has is not measured, and the lists of the profile are not told from then on
function toClosedTabState(profile, tab) {
    if (!tab.wasLoaded || (tab.loadSteps.length > 0 && UNSAVED_PAGES.includes(tab.url))) {
        profile.sessionDoubt ??= 'a tab was closed before its first page loaded: whether the session store keeps it';
    }

    return {
        url: tab.url,
        title: tab.title,
        favIconUrl: tab.favIconUrl,
        pinned: tab.pinned,
        hidden: tab.hidden,
        cookieStoreId: tab.cookieStoreId,
        lastAccessed: toTab(tab).lastAccessed,
        mutedInfo: {...tab.mutedInfo},
        sessionValues: new Map(tab.sessionValues),
        group: tab.group,
        isActive: tab.window.active === tab,
    };
}

// a record goes before the records closed earlier than it (SessionStore.sys.mjs, #saveClosedTabData)
function insertClosed(list, record, limit) {
    const index = list.findIndex(other => other.closedAt < record.closedAt);

    list.splice(index === -1 ? list.length : index, 0, record);
    list.splice(limit);
}

function rememberClosedTab(profile, tab) {
    const win = tab.window;
    const state = toClosedTabState(profile, tab);

    if (!UNSAVED_PAGES.includes(tab.url)) {
        insertClosed(win.closedTabs, {closedId: profile.nextClosedId++, closedAt: profile.clock.time, pos: win.tabs.indexOf(tab), state}, MAX_TABS_UNDO);
    }
}

// the tabs closed in the window earlier go with it, out of reach until it comes back. A browser that quits keeps its windows
// as open ones
function rememberClosedWindow(profile, win) {
    if (profile.isQuitting) {
        return;
    }

    const tabs = win.tabs.filter(tab => !tab.isClosing).map(tab => toClosedTabState(profile, tab));

    if (tabs.some(state => !UNSAVED_PAGES.includes(state.url))) {
        insertClosed(profile.closedWindows, {closedId: profile.nextClosedId++, closedAt: profile.clock.time, type: win.type, titlePreface: win.titlePreface, sessionValues: new Map(win.sessionValues), closedTabs: win.closedTabs, tabs}, MAX_WINDOWS_UNDO);
    }
}

// a closed tab as the API tells it to the add-on, its page only when the add-on may read it; win - the window it was
// closed in, none for a tab of a closed window, which tells the index 0 (ext-browser.js: the keys in its order;
// docs/BEHAVIOR-OPENER.md §15: the keys, no opener among them; docs/BEHAVIOR-CREATE-TABS.md §59: a pinned tab is not told
// as one)
const toSessionTab = (addon, state, closedId = undefined, pos = 0, win = null) => ({
    sessionId: String(closedId),
    index: pos,
    windowId: win && win.id,
    highlighted: false,
    active: false,
    pinned: false,
    hidden: state.hidden,
    incognito: false,
    lastAccessed: state.lastAccessed,
    ...hasPagePermission(addon, state.url) && {url: state.url, title: state.title ?? state.url, ...state.favIconUrl && {favIconUrl: state.favIconUrl}},
});

const toSessionWindow = (addon, record) => ({
    sessionId: String(record.closedId),
    focused: false,
    incognito: false,
    type: 'normal',
    state: 'normal',
    alwaysOnTop: false,
    tabs: record.tabs.map(state => toSessionTab(addon, state)),
});

function assertSessionKnown(call) {
    if (call.profile.sessionDoubt) {
        call.notModeled(call.profile.sessionDoubt);
    }
}

// the id the store gave a closed tab or window, out of the sessionId of the API (ext-sessions.js, getClosedIdFromSessionId)
function closedIdOf(call, sessionId) {
    const closedId = parseInt(sessionId, 10);

    return Number.isInteger(closedId) ? closedId : call.refuse(`Invalid sessionId: ${sessionId}.`);
}

// the closed tabs of the open windows, each with its window
const closedTabsOf = profile => [...profile.windows.values()].flatMap(win => win.closedTabs.map(record => ({win, record})));

// the closed windows, then the tabs closed in the open windows, the last closed first (ext-sessions.js)
defineMethod('sessions.getRecentlyClosed', {
    run(call, filter = null) {
        const {profile} = call;
        const {addon} = call.caller;

        checkModeledKeys(call, filter, ['maxResults']);

        assertSessionKnown(call);

        return [
            ...profile.closedWindows.map(record => ({lastModified: record.closedAt, window: toSessionWindow(addon, record)})),
            ...closedTabsOf(profile).map(({win, record}) => ({lastModified: record.closedAt, tab: toSessionTab(addon, record.state, record.closedId, record.pos, win)})),
        ]
            .sort((closed, other) => other.lastModified - closed.lastModified)
            .slice(0, filter?.maxResults ?? Infinity);
    },
});

// a closed tab comes back into the window it was closed in, at its index, as a new tab that is the active one: born on
// about:blank, tabs.onCreated and tabs.onActivated before the answer, its page loads after it. It has the values of
// sessions it had and no opener (R24.01 of docs/BEHAVIOR-CREATE-TABS.md §29, R18.02 of docs/BEHAVIOR-OPENER.md §16;
// SessionStore.sys.mjs, undoCloseTab). The address the event of its birth tells is the one the active tab of a restored
// window tells (§28): for a single tab it is not measured
function reopenTab(profile, win, record, telling) {
    const {state} = record;
    const {notModeled} = telling;

    if (state.hidden || state.pinned || state.group) {
        notModeled('the restore of a closed tab that was hidden, pinned or in a native group');
    }

    const target = loadTargetOf(profile, state.url, notModeled) ?? notModeled('the restore of a closed tab on an address nothing is loaded for');
    const index = Math.min(Math.max(record.pos, pinnedCountOf(win)), win.tabs.length);

    if (win.tabs[index]?.group && win.tabs[index].group === win.tabs[index - 1]?.group) {
        notModeled('the restore of a closed tab whose index is now between two tabs of a native group');
    }

    win.closedTabs.splice(win.closedTabs.indexOf(record), 1);

    const tab = addTab(profile, win, {
        index,
        cookieStoreId: state.cookieStoreId,
        mutedInfo: state.mutedInfo,
        lastAccessed: state.lastAccessed,
    });
    const previous = selectTab(profile, tab);

    tab.sessionValues = state.sessionValues;
    telling.tell('tabs.onCreated', toTab(tab));
    telling.tell('tabs.onActivated', {tabId: tab.id, previousTabId: previous.id, windowId: win.id});
    Object.assign(tab, {title: state.title, favIconUrl: state.favIconUrl});
    startLoad(profile, tab, target, telling.loadDelay);

    return {lastModified: profile.clock.time, tab: toTab(tab)};
}

// a closed window comes back as a new window with new tabs, none of them with an opener (docs/BEHAVIOR-OPENER.md §15),
// each with the values of sessions it had, and the window with its own (docs/BEHAVIOR-CREATE-TABS.md §29). Its first tab
// is born on about:blank and is the active one, tabs.onCreated and tabs.onActivated, then windows.onCreated; a native
// group comes back with the id it had, tabGroups.onCreated; the other tabs are born discarded on their addresses, in
// their groups and hidden as they were, a tabs.onUpdated of every hidden one after the last tabs.onCreated; then the
// window takes the focus by way of no window (§27, docs/BEHAVIOR-TABGROUPS.md §18). The page of the first tab loads after
// that (§28). Where the answer stands is not measured: here after the events and before the load, as with
// windows.create (§66)
function reopenWindow(profile, record, telling) {
    const {notModeled} = telling;
    const [firstState, ...otherStates] = record.tabs;

    // measured: a normal window whose first tab is the active one, in no group; no pinned tab (§59 has one window of them)
    if (record.type !== 'normal' || !firstState.isActive || firstState.group || record.tabs.some(state => state.pinned)) {
        notModeled('the restore of a closed window that is not a normal one, has a pinned tab, or whose first tab is not its active one or is in a native group: the order of its events');
    }

    if (otherStates.some(state => state.url.startsWith('about:') && !state.url.startsWith(READER_PAGE))) {
        notModeled('the restore of a closed window with an inactive tab on an about: page');
    }

    const target = loadTargetOf(profile, firstState.url, notModeled) ?? notModeled('the restore of a closed window whose active tab is on an address nothing is loaded for');

    profile.closedWindows.splice(profile.closedWindows.indexOf(record), 1);

    const win = addWindow(profile, 'normal');
    const groups = [...new Set(otherStates.map(state => state.group).filter(Boolean))];

    Object.assign(win, {
        titlePreface: record.titlePreface,
        sessionValues: record.sessionValues,
        // the tabs closed in it before it closed are its closed tabs again, under new ids (SessionStore.sys.mjs, #resetClosedTabIds)
        closedTabs: record.closedTabs.map(closed => ({...closed, closedId: profile.nextClosedId++})),
    });

    // a group comes back made anew, under the id it had
    groups.forEach(group => remakeTabGroup(profile, group, win));

    const [first, ...others] = record.tabs.map((state, index) => {
        const isFirst = index === 0;
        const tab = addTab(profile, win, {
            url: isFirst ? BLANK_PAGE : state.url,
            title: isFirst ? null : state.title,
            favIconUrl: isFirst ? null : state.favIconUrl,
            hidden: state.hidden,
            discarded: !isFirst,
            cookieStoreId: state.cookieStoreId,
            group: state.group,
            mutedInfo: state.mutedInfo,
            lastAccessed: state.lastAccessed,
        });

        tab.sessionValues = state.sessionValues;
        tab.wasLoaded = true;

        return tab;
    });

    telling.tell('tabs.onCreated', toTab(first));
    telling.tell('tabs.onActivated', {tabId: first.id, previousTabId: undefined, windowId: win.id});
    telling.tell('windows.onCreated', {...toWindow(win), focused: false});
    groups.forEach(group => telling.tell('tabGroups.onCreated', toTabGroup(group)));
    others.forEach(tab => telling.tell('tabs.onCreated', toTab(tab)));
    others.filter(tab => tab.hidden).forEach(tab => telling.tell('tabs.onUpdated', tab.id, {hidden: true}, toTab(tab)));
    tellFocusByWayOfNone(telling.tell, win);
    Object.assign(first, {title: firstState.title, favIconUrl: firstState.favIconUrl});
    startLoad(profile, first, target, telling.loadDelay);

    return {lastModified: profile.clock.time, window: toWindow(win, {populate: true})};
}

// with a sessionId: the closed window of that id, else the tab of that id closed in an open window. Without one: what was
// closed last, a window when no tab was closed after it (ext-sessions.js, restore; SessionStore.sys.mjs,
// lastClosedObjectType, undoCloseById)
defineMethod('sessions.restore', {
    run(call, sessionId = null) {
        const {profile} = call;
        const closedTabs = closedTabsOf(profile).sort((closed, other) => other.record.closedAt - closed.record.closedAt);
        let closedId;
        let windowRecord;

        assertSessionKnown(call);

        if (sessionId) {
            closedId = closedIdOf(call, sessionId);
            windowRecord = profile.closedWindows.find(record => record.closedId === closedId);
        } else if (profile.closedWindows.length && !(closedTabs[0]?.record.closedAt >= profile.closedWindows[0].closedAt)) {
            [windowRecord] = profile.closedWindows;
        } else {
            closedId = closedTabs[0]?.record.closedId;
        }

        if (windowRecord) {
            return reopenWindow(profile, windowRecord, tellingOf(call));
        }

        const closedTab = closedTabs.find(({record}) => record.closedId === closedId) ?? call.refuse(`Could not restore object using sessionId ${closedId}.`);

        return reopenTab(profile, closedTab.win, closedTab.record, tellingOf(call));
    },
});

// (ext-sessions.js)
defineMethod('sessions.forgetClosedTab', {
    run(call, windowId, sessionId) {
        assertSessionKnown(call);

        const {closedTabs} = windowOf(call, windowId);
        const closedId = closedIdOf(call, sessionId);
        const index = closedTabs.findIndex(record => record.closedId === closedId);

        if (index === -1) {
            call.refuse(`Could not find closed tab using sessionId ${sessionId}.`);
        }

        closedTabs.splice(index, 1);
    },
});

// (ext-sessions.js)
defineMethod('sessions.forgetClosedWindow', {
    run(call, sessionId) {
        assertSessionKnown(call);

        const {closedWindows} = call.profile;
        const closedId = closedIdOf(call, sessionId);
        const index = closedWindows.findIndex(record => record.closedId === closedId);

        if (index === -1) {
            call.refuse(`Could not find closed window using sessionId ${sessionId}.`);
        }

        closedWindows.splice(index, 1);
    },
});

// the browser quits and starts again with the session it had. Every window closes as a window the user closes:
// tabs.onRemoved of every tab, then windows.onRemoved, window by window, and what the add-on starts from these events
// runs to its end (docs/BEHAVIOR-LIFECYCLE.md §8); the windows close in the order they were opened, which one run
// measured. Then every context is gone, with storage.session and the alarms (MDN). The windows come back with their
// tabs in their order, the hidden ones hidden (docs/BEHAVIOR-OPENER.md §8, docs/BEHAVIOR-TABGROUPS.md §6): under new ids;
// without an opener (§8); every tab but the active one of a window discarded (§8, docs/BEHAVIOR-CREATE-TABS.md §33), a
// pinned one loaded (§59 measured that for a restored window); with their lastAccessed (§58) and their values of
// sessions; the native groups whole, under new ids (docs/BEHAVIOR-TABGROUPS.md §6). The next background gets no
// runtime.onInstalled (docs/BEHAVIOR-LIFECYCLE.md §1)
async function restartBrowser(profile) {
    const {addon} = profile;
    const windows = [...profile.windows.values()];
    const windowsByFocus = [...profile.windowsByFocus];
    const tabs = windows.flatMap(win => win.tabs);
    const tell = (name, ...args) => emit(addon, name, args);

    if (addon.isTemporary) {
        throw new Error('profile.restart(): a temporary add-on does not live through a restart of the browser');
    }

    if (windows.some(win => win.type !== 'normal')) {
        notModeledByTool('a restart of the browser with a window that is not a normal one: whether it comes back', 'profile.restart');
    }

    if (tabs.some(tab => tab.isClosing || tab.loadSteps.length)) {
        notModeledByTool('a restart of the browser while a tab loads or leaves the strip', 'profile.restart');
    }

    if ([...windows.flatMap(win => win.closedTabs), ...profile.closedWindows].length) {
        profile.sessionDoubt ??= 'the closed tabs and windows of the session after a restart of the browser';
    }

    profile.isQuitting = true;

    // the windows go down one by one, 75 ms apart in the run measured: the add-on is done with one when the next closes
    for (const win of windows) {
        closeWindow(profile, win, tell, null);
        await settled(profile);
    }

    stopAddon(addon);
    addon.installed = null;
    addon.isBrowserStart = addon.isEnabled;
    profile.isQuitting = false;
    profile.closedWindows = [];
    profile.windowsByFocus = windowsByFocus;

    for (const win of windows) {
        win.id = ++profile.lastWindowId;
        Object.assign(win, {changes: 0, activations: 0, lastRelated: null, closedTabs: []});
        profile.windows.set(win.id, win);

        groupsOf(win).forEach(group => remakeTabGroup(profile, group, win, {isIdNew: true}));

        for (const tab of win.tabs) {
            tab.id = ++profile.lastTabId;
            Object.assign(tab, {opener: null, owner: null, audible: false, discarded: win.active !== tab && !tab.pinned});
            profile.tabs.set(tab.id, tab);
        }
    }
}

// ──────────────────────────────────────────────────────── webRequest ────────────────────────────────────────────────────────
// docs/BEHAVIOR-LISTENERS.md §5, §6, §12, docs/BEHAVIOR-CREATE-TABS.md §21, §23-§25; what the facts do not have: the Firefox
// sources, toolkit/components/extensions/webrequest/WebRequest.sys.mjs, ChannelWrapper.cpp. The requests are those of the
// pages the tabs load, the main frame of each. The stub knows no server: the page of a tab is there, its request completes
// with the status 200, and the events that tell the answer of a server have no model

const BLOCKING_REQUEST_EVENTS = Object.freeze(['webRequest.onBeforeRequest', 'webRequest.onBeforeSendHeaders']);
const REQUEST_EVENTS = Object.freeze([...BLOCKING_REQUEST_EVENTS, 'webRequest.onSendHeaders', 'webRequest.onBeforeRedirect', 'webRequest.onCompleted', 'webRequest.onErrorOccurred']);
const REQUEST_FILTER_KEYS = Object.freeze(['urls', 'types', 'tabId', 'windowId', 'incognito']);

// the schemes a match pattern names, "*" for those of the web aside (MDN, Match patterns); a query of tabs takes the pages
// of the extensions too (tabs.query)
const PATTERN_SCHEMES = Object.freeze(['http', 'https', 'ws', 'wss', 'ftp', 'file', 'data']);
const QUERY_PATTERN_SCHEMES = Object.freeze([...PATTERN_SCHEMES, 'moz-extension']);

// whether an address fits a match pattern: <all_urls>, every address of schemes, or a scheme of schemes, a host and a
// path, "*" for any scheme of the web, for any host or for the hosts under one, and for any run of characters of the path
// (MDN, Match patterns; MatchPattern.cpp); ignorePath - any path fits, as for a host permission; null - the pattern has
// another form
function matcherOf(pattern, {schemes = PATTERN_SCHEMES, ignorePath = false} = {}) {
    if (pattern === '<all_urls>') {
        return address => schemes.includes(new URL(address).protocol.slice(0, -1));
    }

    const [, scheme, host, path] = /^(\*|[a-z][a-z-]*):\/\/(\*|(?:\*\.)?[^/*]+|)(\/.*)$/.exec(pattern) ?? [];

    if (!path || (scheme !== '*' && !schemes.includes(scheme))) {
        return null;
    }

    const pathRegExp = new RegExp(`^${(ignorePath ? '/*' : path).split('*').map(RegExp.escape).join('.*')}$`);

    return address => {
        const {protocol, hostname, pathname, search} = new URL(address);
        const isScheme = scheme === '*' ? ['http:', 'https:', 'ws:', 'wss:'].includes(protocol) : protocol === `${scheme}:`;
        const isHost = host === '*' || (host.startsWith('*.') ? hostname === host.slice(2) || hostname.endsWith(host.slice(1)) : hostname === host);

        return isScheme && isHost && pathRegExp.test(pathname + search);
    };
}

// a listener gets the requests of the addresses, the types, the tab and the window its filter names, with the headers of
// the request only when it asked for them (WebRequest.sys.mjs; ChannelWrapper.cpp, Matches)
function showRequest([filter, extraInfo], [details], context) {
    const {urls, types = null, tabId = null, windowId = null} = filter;
    const {requestHeaders, ...rest} = details;
    const isShown = urls.some(pattern => matcherOf(pattern)(details.url))
        && (types === null || types.includes(details.type))
        && (tabId === null || tabId === details.tabId)
        && (windowId === null || windowId === context.addon.profile.tabs.get(details.tabId)?.window.id);

    return isShown && [extraInfo?.includes('requestHeaders') ? details : rest];
}

// the filter and the options after it the schemas of Firefox took: what of them no fact covers
function checkRequestListener(check, filter, extraInfo) {
    checkModeledKeys(check, filter, REQUEST_FILTER_KEYS);

    if (!filter.urls.every(pattern => matcherOf(pattern))) {
        check.notModeled('a match pattern of another form than <all_urls> or scheme://host/path');
    }

    if (filter.incognito != null || extraInfo?.includes('requestBody') || extraInfo?.includes('responseHeaders')) {
        check.notModeled('a filter by incognito, the body of a request, the headers of an answer');
    }
}

// the answers of the blocking listeners are taken in the order the listeners were added, each awaited in its turn: the
// first cancel or redirectUrl decides, a later one settled sooner does not; a throw, a rejection and what is no object are
// passed over (docs/BEHAVIOR-LISTENERS.md §5). A list of headers is the changes of its listener against the headers the
// request had: a header of the request that is not in the list is removed, whoever else returned it, a header with another
// value or a new one is set, the last change of a header wins (§6, §12). What comes back: {cancel}, {redirectUrl} or
// {requestHeaders}
async function combineRequestAnswers(outcomes, [{requestHeaders: original = []}]) {
    const nameOf = header => header.name.toLowerCase();
    const headers = new Map(original.map(header => [nameOf(header), header]));

    outcomes.forEach(({result}) => Promise.resolve(result).catch(() => {})); // a rejection nobody waits for is nothing

    for (const {result, threw, listenerArgs} of outcomes) {
        if (threw || !listenerArgs[1]?.includes('blocking')) {
            continue;
        }

        const answer = await Promise.resolve(result).catch(() => null);

        if (Object(answer) !== answer) {
            continue;
        }

        if (answer.cancel) {
            return {cancel: true};
        }

        if (answer.redirectUrl) {
            return {redirectUrl: answer.redirectUrl};
        }

        // the list of a listener that asked for the headers, each header a name with a value or with the bytes of one
        // (WebRequest.sys.mjs: applyChanges, validateHeaders)
        if (listenerArgs[1].includes('requestHeaders') && isListOf(answer.requestHeaders, header => Object(header) === header && isString(header.name) && (isString(header.value) || Array.isArray(header.binaryValue)))) {
            const listed = new Map(answer.requestHeaders.map(({name, value, binaryValue}) => [name.toLowerCase(), {name, value: binaryValue ? String.fromCharCode(...binaryValue) : value}]));

            original.filter(header => !listed.has(nameOf(header))).forEach(header => headers.delete(nameOf(header)));

            for (const [name, header] of listed) {
                if (original.find(was => nameOf(was) === name)?.value !== header.value) {
                    headers.set(name, {name: header.name, value: header.value});
                }
            }
        }
    }

    return {requestHeaders: [...headers.values()]};
}

for (const name of REQUEST_EVENTS) {
    defineEvent(name, {
        filter: showRequest,
        checkFilter: checkRequestListener,
        ...BLOCKING_REQUEST_EVENTS.includes(name) && {answer: combineRequestAnswers, errorCopy: true},
    });
}

// the request of the page a tab loads; null - the load makes no request an add-on sees, or nobody listens to the requests.
// An add-on sees the loads of http and https, and the one of view-source: as the address under it; a page of an extension,
// about:blank and the like make none (docs/BEHAVIOR-CREATE-TABS.md §21). Every hop of a redirect is a
// webRequest.onBeforeRequest with the id of the first (§25), a redirect a listener makes too (WebRequest.sys.mjs: the
// channel is the same). Of what a request tells, here are the keys whose values follow from the load: originUrl is the
// page that asked for it, none for a load of the browser itself (ChannelWrapper.cpp, GetOriginURI; ext-tabs.js). The
// headers a request starts with are props, of which the facts know Accept-Language alone (docs/BEHAVIOR-LISTENERS.md §12).
// send() tells the request and resolves with whether its listeners let it go; pageUrl - the address the tab ends on;
// complete() - the page is there
function createTabRequest(profile, tab, url, originUrl) {
    const {addon, clock} = profile;
    const isSource = url.startsWith(VIEW_SOURCE_PROTOCOL);
    const firstUrl = isSource ? url.slice(VIEW_SOURCE_PROTOCOL.length) : url;
    const tell = (name, details) => emit(addon, name, [{...details, timeStamp: clock.time}]);
    const notModeled = what => void new NotModeledError(profile, 'webRequest', what);

    if (!REQUEST_EVENTS.some(name => isHeard(addon, name))) {
        return null;
    }

    if (url.startsWith(READER_PAGE)) {
        notModeled('the requests of a page that loads in reader mode');
    }

    if (!/^https?:/.test(firstUrl)) {
        return null;
    }

    const request = {
        pageUrl: url,
        details: {
            requestId: String(++profile.lastRequestId),
            url: firstUrl,
            originUrl,
            method: 'GET',
            type: 'main_frame',
            timeStamp: clock.time,
            tabId: tab.id,
            frameId: 0,
            parentFrameId: -1,
            incognito: false,
            cookieStoreId: tab.cookieStoreId,
        },
        async send(isCurrent) {
            for (;;) {
                const {details} = request;
                const {cancel, redirectUrl} = await ask(addon, 'webRequest.onBeforeRequest', [{...details, timeStamp: clock.time}]);

                if (!isCurrent()) {
                    return false;
                }

                if (cancel) {
                    tell('webRequest.onErrorOccurred', {...details, error: 'NS_ERROR_ABORT'});

                    return false;
                }

                if (!redirectUrl) {
                    break;
                }

                if (isSource || !isString(redirectUrl) || !/^https?:/.test(redirectUrl)) {
                    notModeled('a redirect of the source of a page, or to an address that is not http or https');

                    return false;
                }

                tell('webRequest.onBeforeRedirect', {...details, redirectUrl});
                request.details = {...details, url: redirectUrl};
                request.pageUrl = redirectUrl;
                await new Promise(resolve => schedule(clock, 0, 'the next hop of a request', resolve)); // once the redirect is told

                if (!isCurrent()) {
                    return false;
                }
            }

            const requestHeaders = [{name: 'Host', value: new URL(request.details.url).host}, {name: 'Accept-Language', value: profile.locale}];
            const sent = await ask(addon, 'webRequest.onBeforeSendHeaders', [{...request.details, timeStamp: clock.time, requestHeaders}]);

            if (!isCurrent()) {
                return false;
            }

            if (sent.cancel) {
                tell('webRequest.onErrorOccurred', {...request.details, error: 'NS_ERROR_ABORT'});

                return false;
            }

            if (sent.redirectUrl) {
                notModeled('a redirect a listener of webRequest.onBeforeSendHeaders makes');

                return false;
            }

            tell('webRequest.onSendHeaders', {...request.details, requestHeaders: sent.requestHeaders});

            return true;
        },
        complete() {
            tell('webRequest.onCompleted', {...request.details, statusCode: 200});
        },
    };

    return request;
}

// ───────────────────────────────────────────────────────── cookies ─────────────────────────────────────────────────────────

// the stores are those of the tabs that are open, each with the ids of its tabs: a store of a container that was removed
// is there while a tab of it is (docs/BEHAVIOR-CREATE-TABS.md §60; the Firefox sources: ext-cookies.js)
defineMethod('cookies.getAllCookieStores', {
    run(call) {
        const stores = new Map;

        for (const win of call.profile.windows.values()) {
            for (const tab of win.tabs) {
                stores.getOrInsertComputed(tab.cookieStoreId, () => []).push(tab.id);
            }
        }

        return Array.from(stores, ([id, tabIds]) => ({id, tabIds, incognito: false}));
    },
});

// ─────────────────────────────────────────────── the scene of a profile ───────────────────────────────────────────────

// a tab of the scene, a prop of the test: a seeded tab of launch
const TAB_SEED_RULES = {
    // the name profile.tab(name) gives the id by
    name: {default: null, isValid: isString},
    // a whole address, or the address of a page of the add-on from its root, "/options/options.html"
    url: {default: BLANK_PAGE, isValid: url => isString(url) && (url.startsWith('/') || URL.canParse(url))},
    title: {default: null, isValid: isString},
    favIconUrl: {default: null, isValid: isString},
    // the active tab of its window; without one it is the first tab that is visible and loaded
    active: {default: false, isValid: isBoolean},
    pinned: {default: false, isValid: isBoolean, excludes: ['hidden']},
    hidden: {default: false, isValid: isBoolean, excludes: ['active']},
    discarded: {default: false, isValid: isBoolean, excludes: ['active']},
    // the user muted it
    muted: {default: false, isValid: isBoolean},
    audible: {default: false, isValid: isBoolean},
    // the default store or the one of a container of the profile, "firefox-container-6"
    cookieStoreId: {default: DEFAULT_COOKIE_STORE, isValid: isString},
    // the moment of its lastAccessed, ms; without it the moment the profile starts at
    lastAccessed: {default: null, isValid: isInteger},
    // the values sessions.setTabValue of the add-on kept with it: a key → its value
    session: {default: Object.freeze({}), isValid: isPlainObject},
    // the name of the native group it is a tab of, which profile.tabGroup(name) gives the id by; the tabs of a group stand
    // next to each other in one window
    group: {default: null, isValid: isString, excludes: ['pinned']},
};

// a native group of the scene; without a key it is as tabs.group makes one
const GROUP_SEED_RULES = {
    title: {default: '', isValid: isString},
    // without it the first color no group of the browser has
    color: {default: null, isValid: color => TAB_GROUP_COLORS.includes(color)},
    collapsed: {default: false, isValid: isBoolean},
};

// a window of the scene
const WINDOW_SEED_RULES = {
    // its tabs in the order of the strip, the pinned ones first
    tabs: {default: null, isValid: tabs => isListOf(tabs, isPlainObject, 1), required: true},
    type: {default: 'normal', isValid: type => ['normal', 'popup'].includes(type)},
    // the window in focus; without one it is the first window
    focused: {default: false, isValid: isBoolean},
    // the values sessions.setWindowValue of the add-on kept with it
    session: {default: Object.freeze({}), isValid: isPlainObject},
    // what its native groups are like: the name its tabs give in `group` → {title, color, collapsed}
    groups: {default: Object.freeze({}), isValid: groups => isPlainObject(groups) && Object.values(groups).every(isPlainObject)},
};

// the windows and the tabs a profile starts with, props of the test
function seedWindows(profile, seeds) {
    const {addon} = profile;
    const toValues = session => new Map(Object.entries(session).map(([key, value]) => [sessionKeyOf(addon, key), JSON.stringify(value)]));

    function fail(reason) {
        throw new Error(`launch: windows: ${reason}`);
    }

    const inFocus = [];

    for (const seed of seeds) {
        const {tabs, type, focused, session, groups} = applyRules(WINDOW_SEED_RULES, seed, 'a window of launch');
        const groupSeeds = new Map(Object.entries(groups).map(([name, groupSeed]) => [name, applyRules(GROUP_SEED_RULES, groupSeed, `the group "${name}" of launch`)]));
        const win = addWindow(profile, type);
        const actives = [];

        win.sessionValues = toValues(session);

        if (focused) {
            inFocus.push(win);
        }

        // the group of a name, made at its first tab; a tab of it that comes later stands right after a tab of it
        function seedGroupOf(groupName) {
            const isKnown = profile.tabGroupNames.has(groupName);
            const group = profile.tabGroupNames.getOrInsertComputed(groupName, () => {
                const {color, ...state} = groupSeeds.get(groupName) ?? applyRules(GROUP_SEED_RULES, {}, `the group "${groupName}" of launch`);

                return Object.assign(addTabGroup(profile, win, () => fail('more groups than colors: name the color of a group'), color), state);
            });

            if (isKnown && win.tabs.at(-1)?.group !== group) {
                fail(`the tabs of the group "${groupName}" stand next to each other in one window`);
            }

            return group;
        }

        for (const tabSeed of tabs) {
            const {name, url, active, muted, lastAccessed, session: tabSession, group: groupName, ...state} = applyRules(TAB_SEED_RULES, tabSeed, 'a tab of launch');

            if (state.cookieStoreId !== DEFAULT_COOKIE_STORE && !profile.containers.identities.some(identity => CONTAINER_STORE + identity.id === state.cookieStoreId)) {
                fail(`"${state.cookieStoreId}" is not a container of the profile`);
            }

            if (state.pinned && win.tabs.some(tab => !tab.pinned)) {
                fail('the pinned tabs of a window come first');
            }

            if (profile.tabNames.has(name)) {
                fail(`two tabs are named "${name}"`);
            }

            const tab = addTab(profile, win, {
                ...state,
                url: url.startsWith('/') ? addon.origin + url : new URL(url).href,
                mutedInfo: muted ? {muted: true, reason: 'user'} : {muted: false},
                lastAccessed: lastAccessed ?? profile.clock.time,
                group: groupName === null ? null : seedGroupOf(groupName),
            });

            tab.sessionValues = toValues(tabSession);

            if (active) {
                actives.push(tab);
            }

            if (name !== null) {
                profile.tabNames.set(name, tab);
            }
        }

        if (actives.length > 1) {
            fail('a window has one active tab');
        }

        for (const groupName of Object.keys(groups)) {
            if (profile.tabGroupNames.get(groupName)?.window !== win) {
                fail(`no tab of the window is in the group "${groupName}"`);
            }
        }

        // without a tab named active, the first one that can be
        win.active = actives[0] ?? win.tabs.find(tab => !tab.hidden && !tab.discarded) ?? fail('a window has a tab that is visible and loaded, its active tab');
    }

    if (inFocus.length > 1) {
        fail('one window is in focus');
    }

    // without a window named focused, the first one
    profile.windowsByFocus = [...new Set([...inFocus, ...profile.windows.values()])];
}

// the tab a page of the test lives in: open, loaded, and on the address when one is named, with no page opened in it yet
function pageTabOf(profile, tabId, url, action) {
    const tab = profile.tabs.get(tabId);

    if (!tab || tab.discarded || tab.status !== 'complete' || tab.context || (url !== null && tab.url !== url)) {
        throw new Error(`${action}: the tab ${tabId} is not an open tab that is loaded${url === null ? '' : ` on ${url}`} and has no page of the test yet`);
    }

    return tab;
}

// the normal window in focus, where a page the test opens goes
function sceneWindowOf(profile, action) {
    const win = topWindowOf(profile);

    if (win.type !== 'normal') {
        throw new Error(`${action}: the window in focus is not a normal one`);
    }

    return win;
}

// ───────────────────────────────────────────────────────── launch ─────────────────────────────────────────────────────────

// {reason: 'install'} or {reason: 'update', previousVersion}, and nothing else
function isInstalledOption(installed) {
    if (!isPlainObject(installed)) {
        return false;
    }

    const {reason, previousVersion, ...rest} = installed;

    if (Object.keys(rest).length) {
        return false;
    }

    return reason === 'install' ? previousVersion === undefined : reason === 'update' && isString(previousVersion);
}

// the options of launch
const LAUNCH_RULES = {
    // the moment the clock starts at, ms
    time: {default: START_TIME, isValid: isInteger},
    // the os of runtime.getPlatformInfo(), a value of runtime.PlatformOs; navigator.platform follows it
    platform: {default: 'win', isValid: os => Object.hasOwn(NAVIGATOR_PLATFORMS, os)},
    // the fields of runtime.getBrowserInfo() that are not those of BROWSER_INFO
    browser: {default: Object.freeze({}), isValid: info => isPlainObject(info) && Object.entries(info).every(([key, value]) => Object.hasOwn(BROWSER_INFO, key) && isString(value))},
    // the optional permissions of the add-on that are granted from the start
    permissions: {default: Object.freeze([]), isValid: permissions => Array.isArray(permissions) && permissions.every(isString)},
    // localStorage of the add-on at the start: a key → its string
    localStorage: {default: Object.freeze({}), isValid: items => isPlainObject(items) && Object.values(items).every(isString)},
    // the locale of the browser, i18n.getUILanguage(): "en-US", "ru", "de-CH"
    locale: {default: 'en-US', isValid: locale => isString(locale) && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(locale)},
    // browser.storage of the add-on at the start: {local, sync, session}, a key → its value in each
    storage: {default: Object.freeze({}), isValid: areas => isPlainObject(areas) && Object.entries(areas).every(([area, items]) => ['local', 'sync', 'session'].includes(area) && isPlainObject(items))},
    // what the start is for runtime.onInstalled: {reason: 'install'} or {reason: 'update', previousVersion}; null - a restart
    // of the browser, no event
    installed: {default: null, isValid: isInstalledOption},
    // the add-on is loaded as a temporary one
    temporary: {default: false, isValid: isBoolean},
    // the keys of manifest.json that are not those of the file of the add-on, readManifestFile
    manifest: {default: Object.freeze({}), isValid: isPlainObject},
    // the other extensions of the profile: {id, name, enabled: true, ...what management tells of it}
    extensions: {default: Object.freeze([]), isValid: extensions => Array.isArray(extensions) && extensions.every(FORMS.extensionInfo[0])},
    // the containers of the profile: {name, icon, color} of each
    containers: {default: Object.freeze([]), isValid: containers => Array.isArray(containers) && containers.every(container => isPlainObject(container) && ['name', 'icon', 'color'].every(key => isString(container[key])))},
    // the bookmarks of the profile: {the id of a folder under the root: [{title, url} or {title, children}]}
    bookmarks: {default: Object.freeze({}), isValid: folders => isPlainObject(folders) && Object.values(folders).every(isBookmarkList)},
    // the settings of the browser that are not those of a new profile, the keys of BROWSER_SETTINGS
    browserSettings: {default: Object.freeze({}), isValid: settings => isPlainObject(settings) && Object.entries(settings).every(([name, value]) => BROWSER_SETTINGS[name]?.isValue(value))},
    // the windows of the browser with their tabs, the keys of WINDOW_SEED_RULES and of TAB_SEED_RULES; without them one
    // normal window in focus with one tab on about:blank
    windows: {default: Object.freeze([{tabs: [{}]}]), isValid: windows => isListOf(windows, isPlainObject, 1)},
};

// the options of addon.open
const OPEN_RULES = {
    // the id of the tab that is on the page already
    tabId: {default: null, isValid: isInteger},
};

// the bookmarks of a folder in the options of launch: a bookmark has a url the browser takes, a folder has children
function isBookmarkList(items) {
    return Array.isArray(items) && items.every(item => isPlainObject(item) && (item.children ? isBookmarkList(item.children) : isString(item.url) && URL.canParse(item.url)));
}

// the options of profile.fail
const FAIL_RULES = {
    // the calls that reject
    times: {default: 1, isValid: value => isInteger(value, 1)},
};

// the arguments of launch: the profile ends in the after() of the context of the test
const LAUNCH_ARGS = [required('t', [t => isFunction(t?.after), 'the context of the test']), optional('options', FORMS.object)];

export function launch(t, options) {
    checkToolArgs('launch', LAUNCH_ARGS, [t, options]);
    takeUnhandledRejections();

    const {time, platform, browser, locale, extensions, containers, bookmarks, browserSettings, windows, ...addonOptions} = applyRules(LAUNCH_RULES, options ?? {}, 'the options of launch');
    const clock = createClock(time);

    function extensionOf(id) {
        const extension = profile.extensions.get(id);

        if (!extension) {
            throw new Error(`"${id}" is not an extension of the profile`);
        }

        return extension;
    }

    // an extension that is switched off or removed takes along the loaded tabs on its pages that run its code, visible
    // and hidden; a discarded tab stays (docs/BEHAVIOR-CREATE-TABS.md §48, §49). Each closes as tabs.remove closes one, in
    // the order the pages were opened, before management is told of the extension (the Firefox sources:
    // Extension.sys.mjs, shutdown; ExtensionParent.sys.mjs, shutdownExtension; ext-browser.js, page-shutdown;
    // XPIDatabase.sys.mjs, updateAddonDisabledState). The stub knows no page: an .html page is one that runs the code
    function closeLoadedTabsOf(extension) {
        const loaded = [...profile.tabs.values()]
            .filter(tab => !tab.discarded && tab.url.startsWith(`moz-extension://${extension.uuid}/`))
            .sort((tab, other) => tab.pageNumber - other.pageNumber);

        if (loaded.some(tab => !new URL(tab.url).pathname.endsWith('.html'))) {
            notModeledByTool('an extension is disabled or removed while a loaded tab is on an address of it that is not an .html page: whether the browser closes it');
        }

        if (loaded.length > 1 && loaded.some(tab => tab.window.active === tab)) {
            notModeledByTool('an extension is disabled or removed while several loaded tabs are on its pages, one of them the active tab of its window: which tab takes the focus');
        }

        for (const tab of loaded) {
            removeTabs(profile, [tab], tellingOfUser(profile));
        }
    }

    // the group of an id a gesture of the test names
    function userGroupOf(gesture, groupId) {
        const group = profile.tabGroups.get(groupId);

        if (!group) {
            throw new Error(`profile.user.${gesture}(${groupId}): not a group of the profile`);
        }

        return group;
    }

    // the tab of an id a gesture of the test names: one the strip shows
    function userTabOf(gesture, tabId) {
        const tab = profile.tabs.get(tabId);

        if (!tab || tab.hidden) {
            throw new Error(`profile.user.${gesture}(${tabId}): not a tab the strip shows`);
        }

        return tab;
    }

    // another extension comes into the profile, at the launch or by an install; action - the tool, for the error
    function addExtension(info, action) {
        if (profile.extensions.has(info.id) || info.id === profile.addon.id) {
            throw new Error(`${action}: the extension "${info.id}" is in the profile already`);
        }

        const extension = createExtension(profile, info);

        profile.extensions.set(info.id, extension);

        return extension;
    }

    // the user changes a group at its header, its color or whether it is collapsed: one tabGroups.onUpdated
    // (docs/BEHAVIOR-TABGROUPS.md §15)
    function changeGroupByUser(gesture, groupId, key, value) {
        const group = userGroupOf(gesture, groupId);

        if (group[key] === value) {
            throw new Error(`profile.user.${gesture}(${groupId}): the group is that way already`);
        }

        group[key] = value;
        emit(profile.addon, 'tabGroups.onUpdated', [toTabGroup(group)]);
    }

    // a tab the user is about to drag, checked before the press changes anything: the drags were measured in the normal
    // window in focus (docs/BEHAVIOR-MOVE-TABS.md §10), and the press activates the tab
    function checkDragged(tab) {
        if (!isNormalInFocus(tab.window)) {
            notModeledByTool('the user drags a tab of a window that is not the normal window in focus');
        }

        if (tab.window.active !== tab) {
            activationTargetOf(profile, tab, notModeledByTool);
        }
    }

    // the user switches another extension on or off in the manager of add-ons: every context of the add-on gets the event,
    // management tells the new state at once, the extension keeps its uuid (docs/BEHAVIOR-CREATE-TABS.md §44, §48)
    function enableExtensionByUser(id, isEnabled) {
        const extension = extensionOf(id);

        if (extension.isEnabled === isEnabled) {
            throw new Error(`"${id}" is ${isEnabled ? 'enabled' : 'disabled'} already`);
        }

        if (!isEnabled) {
            closeLoadedTabsOf(extension);
        }

        extension.isEnabled = isEnabled;
        emit(profile.addon, isEnabled ? 'management.onEnabled' : 'management.onDisabled', [toExtensionInfo(extension)]);
    }

    // the user changes an optional permission of the add-on in the manager of add-ons: the same change and the same event as
    // permissions.request and permissions.remove give (the Firefox sources: ExtensionPermissions.sys.mjs)
    function changePermissionByUser(permission, isGranted) {
        const {addon} = profile;

        if (!isOptionalPermission(addon, permission)) {
            throw new Error(`"${permission}" is not an optional permission of the add-on`);
        }

        if (isGranted) {
            checkGrantModeled([permission], notModeledByTool);
        }

        changePermissions(addon, [permission], isGranted, (name, ...args) => emit(addon, name, args));
    }

    const profile = {
        clock,
        locale,
        platformInfo: Object.freeze({os: platform, arch: 'x86-64'}),
        browserInfo: Object.freeze({...BROWSER_INFO, ...browser}),
        addons: [],
        addon: null,
        notModeled: [], // every NotModeledError thrown into the code of the add-on; a test that expects one takes it out
        mistakes: [], // the mistakes of the test the stub met where the add-on may swallow the error: a handler of the test that waits for the clock
        tellings: [], // the tellings of the strip of the gesture of the user that runs now, checked at its end (assertToldAll)
        permissionRequests: [], // the answers the user owes to permissions.request, the oldest first: isAllowed => {}
        user: {
            // the handler of an event the user caused on the page runs as the code of the page: a call made in it comes from
            // a user input handler, and what it throws is an error of its window, not of the test
            click(context, handler) {
                assertOpen(context, 'profile.user.click');
                context.isHandlingUserInput = true;

                try {
                    return runAsPage(context, handler);
                } finally {
                    context.isHandlingUserInput = false;
                }
            },
            answerPermissionRequest(isAllowed) {
                if (!profile.permissionRequests.length) {
                    throw new Error('profile.user.answerPermissionRequest: no request for a permission waits for the user');
                }

                profile.permissionRequests.shift()(isAllowed);
            },
            grantPermission: permission => changePermissionByUser(permission, true),
            revokePermission: permission => changePermissionByUser(permission, false),
            // the user clicks the body of the alert of a notification, on its banner or in the notification center: the click
            // is told, then the end of the alert, and the notification leaves the list (docs/BEHAVIOR-NOTIFICATIONS.md §8).
            // On an os other than Windows only the click is told: what the system does with the alert then is not measured
            clickNotification(id) {
                const {addon} = profile;

                if (addon.unlistedAlerts.has(id)) {
                    notModeledByTool(`a click on the alert "${id}", which the browser does not list`);
                }

                assertListedAlertShown(profile, id);
                emit(addon, 'notifications.onClicked', [id]);

                if (areAlertsMeasured(profile)) {
                    addon.notifications.delete(id);
                    emit(addon, 'notifications.onClosed', [id, true]);
                } else {
                    recordUnmeasuredAlertEvent(addon, 'notifications.onClosed');
                }
            },
            // the user removes the alert of a notification from the notification center: its end is told as closed by the
            // user, and the notification leaves the list (§10). The end of an alert the browser does not list any more is
            // told the same way (§11). The close button of a banner and a banner that goes away by itself tell nothing (§9).
            // Linux tells the removal the same way (§12); on another os what the system tells of it is not measured
            closeNotification(id) {
                const {addon} = profile;

                if (!isLeftAlertMeasured(profile)) {
                    notModeledByTool(`the removal of an alert from the notification center on ${profile.platformInfo.os}`);
                }

                if (!addon.unlistedAlerts.delete(id)) {
                    assertListedAlertShown(profile, id);
                    addon.notifications.delete(id);
                }

                emit(addon, 'notifications.onClosed', [id, true]);
            },
            // the user presses the shortcut of a command of the manifest in the window in focus: commands.onCommand with the
            // name and the active tab of that window. A command of the button or of the sidebar acts on it instead, and the
            // popup or the sidebar that opens comes back (ExtensionShortcuts.sys.mjs)
            pressCommand(name) {
                const {addon} = profile;

                if (!Object.hasOwn(addon.manifest.commands ?? {}, name)) {
                    throw new Error(`profile.user.pressCommand("${name}"): not a command of the manifest`);
                }

                if (isActionCommand(name)) {
                    const win = topWindowOf(profile);

                    // a shortcut works in every window: what the button and the sidebar do in one that is not normal is not
                    // measured
                    if (win.type !== 'normal') {
                        notModeledByTool(`the command ${name} while the window in focus is not a normal one`);
                    }

                    return runActionCommand(addon, win, name, notModeledByTool);
                }

                emit(addon, 'commands.onCommand', [name, toTab(topWindowOf(profile).active)]);

                return null;
            },
            clickMenu: (id, info = {}, contexts = [], tabId = null) => clickMenuItem(profile.addon, id, info, contexts, tabId),
            // the user clicks the button of the add-on in the window in focus, a plain left click: nothing where the button
            // is disabled for the active tab; the popup of that tab opens, and it is what comes back; a tab without a popup
            // gets browserAction.onClicked (ExtensionActions.sys.mjs, triggerClickOrPopup)
            clickButton() {
                const win = sceneWindowOf(profile, 'profile.user.clickButton()');

                if (win.panels[VIEW.POPUP]) {
                    notModeledByTool('a click on the button while its popup is open');
                }

                return triggerButton(profile.addon, win, notModeledByTool);
            },
            // the user closes a tab of the strip: it is gone for tabs.get at once, and stays in tabs.query, at its index,
            // for a while after tabs.onRemoved while its close is animated (docs/BEHAVIOR-REMOVE-TABS.md §4)
            closeTab(tabId) {
                const tab = userTabOf('closeTab', tabId);
                const isLingering = isCloseAnimated(profile, tab);

                if (!hasVisibleTabBut(tab.window, other => other === tab)) {
                    notModeledByTool('the user closes the last visible tab of a window');
                }

                if (!isLingering && tab.group && membersOf(tab.group).every(member => member === tab)) {
                    notModeledByTool('the user closes the last tab of a native group with no animation of the close: where tabGroups.onRemoved stands');
                }

                removeTab(profile, tab, tellingOfUser(profile), {
                    next: tab.window.active === tab ? nextActiveOf(profile, tab, notModeledByTool) : null,
                    isLingering,
                });
            },
            // the user reopens the window that was closed last, Ctrl+Shift+N: it comes back as sessions.restore brings a
            // window back (R9.04 of docs/BEHAVIOR-TABGROUPS.md §18, docs/BEHAVIOR-OPENER.md §15); its id comes back
            restoreClosedWindow() {
                const [record] = profile.closedWindows;

                if (profile.sessionDoubt) {
                    notModeledByTool(profile.sessionDoubt);
                }

                if (!record) {
                    throw new Error('profile.user.restoreClosedWindow(): the session store keeps no closed window');
                }

                return reopenWindow(profile, record, tellingOfUser(profile)).window.id;
            },
            // the user drags a tab to the index of another tab its strip shows: the press activates a tab that is not the
            // active one, then tabs.onMoved, as a call tells it (docs/BEHAVIOR-MOVE-TABS.md §10). A drop across the edge
            // of the pinned tabs pins or unpins, which is not measured. The user drops the tab on a place, not on an
            // index: between two tabs of a group it joins the group, with no tab of a group on either side it is in no
            // group, and then a group it was the last tab of tells that it is gone, and the tab tells its group
            // (docs/BEHAVIOR-TABGROUPS.md §13); at the edge of a group the place decides, which an index does not tell
            moveTab(tabId, index) {
                const tab = userTabOf('moveTab', tabId);
                const telling = tellingOfUser(profile);

                if (!tab.window.tabs[index] || !isVisibleTab(tab.window.tabs[index])) {
                    throw new Error(`profile.user.moveTab(${tabId}, ${index}): the index of a tab it shows`);
                }

                const {tabs} = tab.window;
                const fromIndex = tabs.indexOf(tab);
                const others = tabs.filter(other => other !== tab);
                const sides = [others[index - 1]?.group ?? null, others[index]?.group ?? null];
                const group = sides[0] === sides[1] ? sides[0] : null;

                // what no fact covers, met before the press changes anything
                {
                    checkDragged(tab);

                    if (tab.pinned !== index < pinnedCountOf(tab.window)) {
                        notModeledByTool('the user drags a tab across the edge of the pinned tabs');
                    }

                    if (tabs.slice(Math.min(fromIndex, index), Math.max(fromIndex, index)).some(other => !isVisibleTab(other)) || [others[index - 1], others[index]].some(other => other?.isClosing)) {
                        notModeledByTool('the user drags a tab over hidden tabs or next to a tab that leaves the strip: the index it lands at');
                    }

                    if (sides[0] !== sides[1] || group?.collapsed) {
                        notModeledByTool('the user drops a tab at the edge of a group or into a collapsed one: whether it is in the group');
                    }
                }

                activateTab(profile, tab, telling);
                moveTabInStrip(tab, index, telling);
                setTabGroup(tab, group, telling);
                tellMembership(telling);
            },
            // the user drags a tab out of its window and drops it on empty space: the press activates a tab that is not
            // the active one, then the tab becomes a window of its own, whose id comes back, with the events of
            // windows.create({tabId}) (docs/BEHAVIOR-MOVE-TABS.md §10)
            detachTab(tabId) {
                const tab = userTabOf('detachTab', tabId);
                const telling = tellingOfUser(profile);

                // what no fact covers, met before the press changes anything
                checkDragged(tab);
                checkDetach(profile, tab, notModeledByTool);

                if (wholeGroupsOf([tab]).length) {
                    notModeledByTool('the user drags the last tab of a group out of the window: where tabGroups.onRemoved stands among the events');
                }

                if (tab.window.active !== tab) {
                    if (tab.owner) {
                        notModeledByTool('the user presses a tab tabs.create linked to an opener and drags it out of the window: which tab takes the focus');
                    }

                    nextActiveOf(profile, tab, notModeledByTool);
                }

                activateTab(profile, tab, telling);

                return detachTab(profile, tab, telling).id;
            },
            // the user clicks the header of a group: the group is collapsed, expanded, one tabGroups.onUpdated
            // (docs/BEHAVIOR-TABGROUPS.md §15)
            collapseGroup: groupId => changeGroupByUser('collapseGroup', groupId, 'collapsed', true),
            expandGroup: groupId => changeGroupByUser('expandGroup', groupId, 'collapsed', false),
            // the user picks another color in the menu of the header: one tabGroups.onUpdated (§15)
            recolorGroup: (groupId, color) => changeGroupByUser('recolorGroup', groupId, 'color', color),
            // the user opens the editor of the group, where its name is selected, and types a new one: a
            // tabGroups.onUpdated at every key, with what is typed by then (§15); a key types a whole character as the
            // reader sees it, an emoji too
            renameGroup(groupId, title) {
                const group = userGroupOf('renameGroup', groupId);

                if (title === group.title) {
                    throw new Error(`profile.user.renameGroup(${groupId}, ${JSON.stringify(title)}): a name the group has not`);
                }

                const keys = Array.from(new Intl.Segmenter(undefined, {granularity: 'grapheme'}).segment(title), ({segment}) => segment);

                for (const typed of keys.map((key, index) => keys.slice(0, index + 1).join(''))) {
                    if (typed !== group.title) {
                        group.title = typed;
                        emit(profile.addon, 'tabGroups.onUpdated', [toTabGroup(group)]);
                    }
                }
            },
            // the user drags a group by its header to where tabGroups.move with the index puts it: the browser collapses
            // the group for the drag, moves it, and expands it at the drop (§14)
            moveGroup(groupId, index) {
                const group = userGroupOf('moveGroup', groupId);
                const telling = tellingOfUser(profile);

                if (group.collapsed) {
                    notModeledByTool('the user drags a collapsed group: what it tells');
                }

                if (!isNormalInFocus(group.window)) {
                    notModeledByTool('the user drags a group of a window that is not the normal window in focus');
                }

                checkTabGroupMove(group, group.window, index, message => {
                    throw new Error(`profile.user.moveGroup(${groupId}, ${index}): ${message}`);
                }, notModeledByTool);

                // measured: a group of visible tabs, none of them the active one, dragged over visible tabs (R8.04)
                {
                    const {tabs, active} = group.window;
                    const members = membersOf(group);
                    const firstIndex = tabs.indexOf(members[0]);
                    const {asked, isForwards} = tabGroupMoveOf(group, group.window, index);
                    const passed = isForwards ? tabs.slice(firstIndex + members.length, asked + members.length) : tabs.slice(asked, firstIndex);

                    if ([...members, ...passed].some(tab => tab.hidden) || members.includes(active)) {
                        notModeledByTool('the user drags a group that has a hidden tab or the active tab of its window, or drags a group over hidden tabs');
                    }
                }

                const events = [];

                group.collapsed = true;
                events.push(['tabGroups.onUpdated', toTabGroup(group)]);
                moveTabGroup(group, index, {...telling, tell: (...event) => events.push(event)});
                group.collapsed = false;

                if (events.length === 1) {
                    notModeledByTool('the user drops a group where it stands: what the drag tells');
                }

                events.push(['tabGroups.onUpdated', toTabGroup(group)]);
                events.forEach(event => telling.tell(...event));
            },
            // "Ungroup Tabs" of the menu of the header: the group tells that it is gone, then every tab of it that it has
            // no group, the last one first; no tab moves (R8.05 of docs/BEHAVIOR-TABGROUPS.md §13; tabgroup.mjs,
            // ungroupTabs)
            ungroupTabs(groupId) {
                const group = userGroupOf('ungroupTabs', groupId);
                const telling = tellingOfUser(profile);
                const members = membersOf(group);

                if (members.some(tab => tab.isClosing)) {
                    notModeledByTool('"Ungroup Tabs" for a group with a tab the user closed that has not left the strip yet');
                }

                members.toReversed().forEach(tab => setTabGroup(tab, null, telling));
                tellMembership(telling);
            },
            // "Delete Group" of the menu of the header: the tabs of the group close, in their order, as tabs the user
            // closes, and the group tells that it is gone once they have left the strip (R8.06 of §13)
            deleteGroup(groupId) {
                const group = userGroupOf('deleteGroup', groupId);
                const telling = tellingOfUser(profile);
                const members = membersOf(group);

                // measured: visible tabs, none of them the active tab of the window, whose closes are animated
                if (members.some(tab => tab.isClosing || tab.hidden) || members.includes(group.window.active) || !isCloseAnimated(profile, members[0])) {
                    notModeledByTool('"Delete Group" for a group with a tab that is hidden, closed by the user already, or the active tab of its window, or with no animation of the close');
                }

                members.forEach(tab => removeTab(profile, tab, telling, {isLingering: isCloseAnimated(profile, tab)}));
            },
            // the user picks "Move Group to New Window" in the menu of the header: a window with a tab of its own is born
            // and takes the focus by way of no window; the tabs of the group go there in their order, each with
            // tabs.onDetached and tabs.onAttached, a hidden one too, and keep the group, which tells tabGroups.onMoved
            // with the id it had; the tab the window was born with closes, with no tabs.onCreated before it, and the
            // last tab of the group is the active one (R9.01, R9.02 of docs/BEHAVIOR-TABGROUPS.md §16, §17). A tab of
            // the group that was the active tab of its window is the active one of the new window, and after it the
            // window it left tells the tab that takes the focus there (R46.28 of §17). The id of the window comes back
            moveGroupToNewWindow(groupId) {
                const group = userGroupOf('moveGroupToNewWindow', groupId);
                const telling = tellingOfUser(profile);
                const from = group.window;
                const members = membersOf(group);
                const active = members.includes(from.active) ? from.active : null;

                // what no fact covers, met before anything moves
                {
                    if (!isNormalInFocus(from)) {
                        notModeledByTool('a group of a window that is not the normal window in focus moved to a new window');
                    }

                    if (group.collapsed || members.some(tab => tab.discarded || tab.isClosing) || active?.owner) {
                        notModeledByTool('a collapsed group, or one with a tab that is discarded, closed by the user, or the active tab of its window that tabs.create linked to an opener, moved to a new window: the order of its events');
                    }

                    checkGroupLeaving(group, notModeledByTool);
                }

                const next = active && nextActiveOf(profile, active, notModeledByTool, tab => tab.group !== group);
                const win = addWindow(profile, 'normal');
                const initial = addTab(profile, win);

                telling.tell('windows.onCreated', {...toWindow(win), focused: false});
                tellFocusByWayOfNone(telling.tell, win);
                adoptTabGroup(profile, group, win, 0, telling);
                removeTab(profile, initial, telling, {next: active ?? members.at(-1)});

                if (next) {
                    activateTab(profile, next, telling);
                }

                return win.id;
            },
            // the answer to the oldest Save As dialog that waits: Save, with the name and the folder the dialog suggests, or Cancel
            answerSaveAs(isSaved) {
                if (!profile.saveAsRequests.length) {
                    throw new Error('profile.user.answerSaveAs: no Save As dialog waits for the user');
                }

                profile.saveAsRequests.shift()(isSaved);
            },
            enableExtension: id => enableExtensionByUser(id, true),
            disableExtension: id => enableExtensionByUser(id, false),
            // an extension installed again has another uuid; right at the event management.getAll() is refused
            // (docs/BEHAVIOR-CREATE-TABS.md §49, §57)
            installExtension(info) {
                const extension = addExtension(info, 'profile.user.installExtension');

                profile.lastInstallTime = clock.time;
                emit(profile.addon, 'management.onInstalled', [toExtensionInfo(extension)]);
            },
            // management does not list the extension from the event on (docs/BEHAVIOR-CREATE-TABS.md §49, §57); of what the
            // event tells of it only the id and the type are measured
            removeExtension(id) {
                const extension = extensionOf(id);

                closeLoadedTabsOf(extension);
                profile.extensions.delete(id);
                extension.isEnabled = false;
                emit(profile.addon, 'management.onUninstalled', [toExtensionInfo(extension)]);
            },
        },
        extensions: new Map, // the id of another extension → the extension, in the order of the installs
        lastUuidNumber: 0,
        lastInstallTime: -Infinity, // the moment of the last install of an extension
        containers: createContainers(containers), // the containers of the browser: {identities, lastId}
        bookmarks: createBookmarks(time, bookmarks), // the bookmarks of the browser: {root, nodes: an id → its node}
        browserSettings: createBrowserSettings(browserSettings), // {values, ownValues}
        downloads: {items: new Map, lastId: 0}, // the id of a download → the download, in the order of the ids
        downloadedFiles: new Map, // the path of a file from the downloads folder, with "/" → the Blob a download saved there
        saveAsRequests: [], // the answers the user owes to the Save As dialogs, the oldest first: isSaved => {}
        networkHandlers: new Map, // the beginning of an address → the handler that answers for it
        hosts: new Map, // the name of a native application → the handler that answers for it
        menuRootCount: 0, // the hidden menu items the browser has made for the top items of an add-on
        windows: new Map, // the id of a window → the window, in the order they were opened
        windowsByFocus: [], // the windows, the one in focus first, the others by how lately each was in focus
        tabs: new Map, // the id of a tab → the tab; a tab the user closed is out of it while it leaves the strip
        tabNames: new Map, // the name of a tab of launch → the tab
        tabGroups: new Map, // the id of a native group → the group, in the order they were made
        tabGroupNames: new Map, // the name of a native group of launch → the group
        lastWindowId: 0,
        lastTabId: 0,
        lastPageNumber: 0,
        lastTabGroupNumber: 0,
        lastRequestId: 0, // the id of the last request of a tab
        closedWindows: [], // the closed windows the session store keeps, the last closed first: {closedId, closedAt, type, titlePreface, sessionValues, tabs}
        nextClosedId: 0, // the id the session store gives the next closed tab or window it keeps
        sessionDoubt: null, // why the closed tabs and windows are not told any more: what the store kept of one is not measured
        isQuitting: false, // inside profile.restart(), while the windows close
        restart: () => restartBrowser(profile),
        // the id of a tab launch named
        tab(name) {
            const tab = profile.tabNames.get(name);

            if (!tab) {
                throw new Error(`profile.tab("${name}"): launch named no such tab`);
            }

            return tab.id;
        },
        // the id of a native group launch named
        tabGroup(name) {
            const group = profile.tabGroupNames.get(name);

            if (!group) {
                throw new Error(`profile.tabGroup("${name}"): launch named no such group`);
            }

            return group.id;
        },
        // a copy of the state of the profile, to compare two moments: the windows with their tabs and their native
        // groups, the storages, the containers, the bookmarks, the downloads, the values of the button and of the sidebar.
        // A tab and a window are whole, whatever the add-on may read of them; lastAccessed of a tab is the moment the
        // browser keeps for it, not the moment of the read an active tab tells
        snapshot() {
            const {addon} = profile;
            const windowList = [...profile.windows.values()];
            const tabList = windowList.flatMap(win => win.tabs);
            const itemsOf = storage => Object.fromEntries(Reflect.ownKeys(storage).map(key => [key, storage[key]]));
            const sessionOf = holder => Object.fromEntries(Array.from(holder.sessionValues, ([key, json]) => [key, JSON.parse(json)]));
            const bookmarkOf = ({id, title, url, type, children}) => ({id, title, url, type, children: children?.map(bookmarkOf)});
            // the values a window or a tab has of its own; one that was only read has none
            const ownValuesOf = (values, holders) => Object.fromEntries(holders.map(holder => [holder.id, {...values.get(holder)}]).filter(([, own]) => Object.keys(own).length));
            const actionOf = action => ({globals: {...action.globals}, windows: ownValuesOf(action.windows, windowList), tabs: ownValuesOf(action.tabs, tabList)});

            return structuredClone({
                windows: windowList.map(win => ({...toWindow(win), title: windowTitleOf(win), session: sessionOf(win), tabGroups: groupsOf(win).map(toTabGroup), tabs: win.tabs.map(tab => ({...toTab(tab), ...pageKeysOf(tab), lastAccessed: tab.lastAccessed, session: sessionOf(tab)}))})),
                storage: Object.fromEntries(Object.entries(addon.storage).map(([area, items]) => [area, Object.fromEntries(items)])),
                localStorage: itemsOf(addon.localStorage),
                containerLocalStorage: Object.fromEntries(Array.from(addon.containerStores, ([cookieStoreId, store]) => [cookieStoreId, itemsOf(store.localStorage)]).filter(([, items]) => Object.keys(items).length)),
                containers: profile.containers.identities.map(toContextualIdentity),
                bookmarks: bookmarkOf(profile.bookmarks.root),
                downloads: Array.from(profile.downloads.items.values(), toDownloadItem),
                downloadedFiles: [...profile.downloadedFiles.keys()],
                browserAction: addon.browserAction && actionOf(addon.browserAction),
                sidebarAction: addon.sidebarAction && actionOf(addon.sidebarAction),
            });
        },
        // the answer of the addresses that begin with url, to fetch of a page and to a download: handler(request) gives the
        // Response, or throws what the network fails with
        network(url, handler) {
            if (profile.networkHandlers.has(url)) {
                throw new Error(`profile.network("${url}", handler): the address has a handler already`);
            }

            profile.networkHandlers.set(url, handler);
        },
        // the native application of a name: handler(message) gives what the host answers
        host(name, handler) {
            if (profile.hosts.has(name)) {
                throw new Error(`profile.host("${name}", handler): the application has a handler already`);
            }

            profile.hosts.set(name, handler);
        },
        // another extension of the profile: what it does is written by the test
        extension(id) {
            const extension = extensionOf(id);

            return withToolRules('profile.extension(id)', {
                id,
                // the answer of the extension to runtime.sendMessage(id, message) of the add-on under test: handler(message, sender)
                onMessage(handler) {
                    extension.handler = handler;
                },
                // a message of the extension to the add-on under test, runtime.onMessageExternal; resolves with its answer
                sendMessage(message) {
                    if (!extension.isEnabled) {
                        throw new Error(`"${id}" is disabled, it sends nothing`);
                    }

                    const {addon} = profile;

                    return sendMessage(addon, 'runtime.onMessageExternal', [message, {id}], openPagesOf(addon)).then(structuredClone);
                },
            });
        },
        callRecords: [], // every call of browser.*, in the order of the calls
        methodHandlers: new Map, // the name of a method → the scheme the test gave it
        eventHandlers: new Map, // the name of an event → the scheme the test gave it
        failures: new Map, // the name of a method → the errors of its next calls, {error, times}
        latencies: new Map, // the name of a method → ms of its trip, set by the test
        get time() {
            return clock.time;
        },
        settled: () => settled(profile),
        wait(duration) {
            // the clock goes to the moment by this record, the calendar runs on the way
            schedule(clock, toMilliseconds(duration), 'profile.wait', () => {});

            return settled(profile);
        },
        calls: (name = null) => profile.callRecords.filter(record => name === null || record.name === name),
        fail(name, error, options = {}) {
            profile.failures.getOrInsert(name, []).push({error, ...applyRules(FAIL_RULES, options, `the options of profile.fail("${name}")`)});
        },
        handle(name, model = {}) {
            const kind = kindOfName(name);
            const [schemes, handlers] = kind === FUNCTION ? [METHODS, profile.methodHandlers] : [EVENTS, profile.eventHandlers];

            if (schemes.has(name) || handlers.has(name)) {
                throw new Error(`"${name}" already has a model`);
            }

            const scheme = toScheme(kind, name, isFunction(model) ? {run: model} : model, `the model of "${name}"`);

            // a model of the test sends its events by call.before and call.after, which take no answer of the listeners
            if (scheme.answer) {
                throw new Error(`profile.handle("${name}"): "answer" is a key of the models of the stub, an event of a model of the test takes no answer`);
            }

            handlers.set(name, scheme);
        },
        // a method that answers at once makes no trip, and one without a model has none to change
        latency(name, ms) {
            const scheme = METHODS.get(name) ?? profile.methodHandlers.get(name);

            if (!scheme || scheme.sync) {
                throw new Error(`profile.latency("${name}", ${ms}): the method has no model, or it answers at once and makes no trip`);
            }

            profile.latencies.set(name, ms);
        },
    };

    withToolRules('profile', profile);
    withToolRules('profile.user', profile.user);

    // a gesture tells by its end what it changed of the native groups
    for (const [name, gesture] of Object.entries(profile.user)) {
        profile.user[name] = (...args) => {
            try {
                return gesture(...args);
            } finally {
                assertToldAll(profile, profile.tellings, `profile.user.${name}`);
            }
        };
    }

    profile.addon = createAddon(profile, ADDON_ROOT, addonOptions);
    seedWindows(profile, windows);

    extensions.forEach(info => addExtension(info, 'launch'));

    t.after(() => endProfile(profile));

    return profile;
}
