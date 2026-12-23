import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {basename} from 'node:path';

import {launch} from './browser-stub.js?addonRoot=./fixtures/sample-addon/';

// the add-on under test, fixtures/sample-addon/, and another extension of the profile
const ADDON_ID = 'sample-addon@browser-stub';
const OTHER_ID = 'other-addon@browser-stub';

// the refusal of a message nobody listens to (BEHAVIOR-ERRORS.md §2)
const NO_RECEIVER = 'Could not establish connection. Receiving end does not exist.';

const minutes = count => count * 60_000;

// the error the profile recorded for the call is the one the call met, of the branch the test names, and the test takes it
// out of the profile: it expected it
function takeNotModeled(profile, before, message) {
    assert.equal(profile.notModeled.length, before + 1, 'the profile recorded one NotModeledError');
    assert.match(profile.notModeled.pop().message, message);
}

// the call throws NotModeledError of the branch the text names
function throwsNotModeled(profile, call, message) {
    const before = profile.notModeled.length;

    assert.ok(message instanceof RegExp, 'throwsNotModeled names the text of the branch');
    assert.throws(call, {name: 'NotModeledError', message});
    takeNotModeled(profile, before, message);
}

// the promise rejects with NotModeledError of the branch the text names; before - how many the profile had recorded when
// the call was made
async function rejectsNotModeled(profile, promise, message, before = profile.notModeled.length) {
    assert.ok(message instanceof RegExp, 'rejectsNotModeled names the text of the branch');
    await assert.rejects(promise, {name: 'NotModeledError', message});
    takeNotModeled(profile, before, message);
}

// the call throws at once what the schemas of Firefox give it (browser-stub-schemas.js)
const throwsSchemaError = (call, message) => assert.throws(call, {name: 'Error', message});

// the name of this file, as a pattern: the place the stub names for a record of its clock
const THIS_FILE = RegExp.escape(basename(fileURLToPath(import.meta.url)));

const nextMessage = channel => new Promise(resolve => channel.addEventListener('message', resolve, {once: true}));

const messagesOf = locale => JSON.parse(readFileSync(new URL(`./fixtures/sample-addon/_locales/${locale}/messages.json`, import.meta.url), 'utf8'));
const EXTENSION_NAME = messagesOf('en').extensionName.message;
const {version: ADDON_VERSION} = JSON.parse(readFileSync(new URL('./fixtures/sample-addon/manifest.json', import.meta.url), 'utf8'));

// menus.create as a promise: the id once the callback ran, or runtime.lastError of the callback
const createMenu = (browser, properties) => new Promise((resolve, reject) => {
    const id = browser.menus.create(properties, () => browser.runtime.lastError ? reject(browser.runtime.lastError) : resolve(id));
});

// the probe of BEHAVIOR-MENUS.md: an item is registered when an update of it resolves
const isMenuRegistered = (browser, id) => browser.menus.update(id, {enabled: true}).then(() => true, () => false);

// a notification with an icon
const NOTIFICATION = {type: 'basic', title: 'a title', message: 'a message', iconUrl: 'icons/icon.svg'};

// the log of docs/BEHAVIOR-NOTIFICATIONS.md, a line without its time: the notifications events of the context, the resolves
// of the calls and the getAll() readings, in the order the page gets them
function logNotifications(profile, context) {
    const {notifications} = context.browser;
    const lines = [];

    for (const event of ['onShown', 'onClicked', 'onClosed']) {
        notifications[event].addListener((...args) => lines.push(`notifications.${event} ${args.map(arg => JSON.stringify(arg)).join(', ')}`));
    }

    const log = {
        take: () => lines.splice(0),
        // the line of the resolve with the answer; the answer of the call
        async call(label, promise) {
            const answer = await promise;

            lines.push(`${label} resolved ${JSON.stringify(answer)}`);

            return answer;
        },
        // a notification whose alert is shown, the log empty: the start of a round
        async show(id) {
            await notifications.create(id, NOTIFICATION);
            await profile.settled();
            log.take();
        },
        async listed(moment) {
            lines.push(`getAll() ${moment}: ${Object.keys(await notifications.getAll()).join(', ') || 'nothing'}`);
        },
        // the readings of the round: right at the resolve of the last call, once nothing moves, and 2000 ms later
        async readings() {
            await log.listed('at the resolve');
            await profile.settled();
            await log.listed('after quiet');
            await profile.wait(2000);
            await log.listed('2000 ms later');
        },
    };

    return log;
}

const DOWNLOADS_FOLDER = 'behavior-tests';

// a download as the logs of docs/BEHAVIOR-DOWNLOADS.md print it: the path from the folder of the round on
const shownDownload = item => item
    ? `state ${item.state}, error ${item.error ?? 'none'}, bytes ${item.bytesReceived}/${item.totalBytes}, exists ${item.exists}, file ${item.filename.slice(item.filename.lastIndexOf(DOWNLOADS_FOLDER)).replaceAll('\\', '/')}`
    : 'not found';

// what a downloads.onChanged tells, the id aside: 'state: "complete", exists: true'
const shownDelta = ({id, ...delta}) => Object.entries(delta).map(([key, {current}]) => `${key}: ${JSON.stringify(current)}`).join(', ');

// a download the way the tests of docs/BEHAVIOR-DOWNLOADS.md make it, with its log, a line without its time: the events,
// the resolve, a search right at it, afterResolve, then a search at every turn of the clock until the state leaves
// in_progress, written when it reads something new; searchAtEnd - a search issued at the event that takes the state out of
// in_progress
async function logDownload(profile, context, {label, filename, url = null, blob = null, afterResolve = null, searchAtEnd = false}) {
    const {downloads} = context.browser;
    const log = [];
    const search = async id => shownDownload((await downloads.search({id}))[0]);
    const nextTurn = () => new Promise(resolve => context.setTimeout(resolve, 0));

    downloads.onCreated.addListener(item => log.push(`downloads.onCreated  ${label}  ${shownDownload(item)}`));
    downloads.onChanged.addListener(async delta => {
        log.push(`downloads.onChanged  ${label}  ${shownDelta(delta)}`);

        if (searchAtEnd && delta.state) {
            log.push(`search at the end event  ${label}: ${await search(delta.id)}`);
        }
    });

    log.push(`action  downloads.download({${url ? `url: ${url}, ` : ''}filename: ${DOWNLOADS_FOLDER}/${JSON.stringify(filename)}, saveAs: false, conflictAction: overwrite})  // ${label}`);

    const id = await downloads.download({url: url ?? URL.createObjectURL(blob), filename: `${DOWNLOADS_FOLDER}/${filename}`, saveAs: false, conflictAction: 'overwrite'});

    log.push(`download() resolved  ${label}`);

    let seen = await search(id);

    log.push(`search at the resolve  ${label}: ${seen}`);
    await afterResolve?.(id, log);

    // a turn is a search, a trip of the clock: a download that never ends fails the test instead of the whole run
    let turns = 0;

    for (let read = await search(id); ; read = await search(id)) {
        if (read !== seen) {
            log.push(`search  ${label}: ${read}`);
            seen = read;
        }

        if (!read.startsWith('state in_progress')) {
            break;
        }

        assert.ok(++turns < 1000, `${label}: the download never leaves in_progress`);
        await nextTurn();
    }

    await profile.settled();

    return log;
}

const urlOf = name => `https://example.com/?tab=${name}`;
const SQUARES = ['🟥', '🟩', '🟦', '🟨', '🟪', '⬛']; // the native groups of a test in the rows of the docs, by the order they are met

// a window of launch out of the cells of a state row of docs/BEHAVIOR-NOTATION.md: 'a*', 'h1(h)', 'p(p)'
const toWindowSeed = cells => ({
    tabs: cells.map(cell => {
        const [, name, suffix] = /^([^*(]+)(.*)$/.exec(cell);

        return {name, url: urlOf(name), active: suffix.includes('*'), hidden: suffix.includes('(h)'), pinned: suffix.includes('(p)')};
    }),
});

// a profile whose end the test calls by hand, end(): the test the end of the profile fails is this one
function launchEndedByHand(options) {
    const afterHooks = [];
    const profile = launch({after: hook => afterHooks.push(hook)}, options);

    return {profile, end: () => afterHooks[0]()};
}

// the ids of the windows of a profile, in the order of launch
const windowIdsOf = profile => profile.snapshot().windows.map(win => win.id);

// a profile of launch with its background, as a scene of a test of the tab strip; the first window is the scene window.
// names - the id of a tab → its name; strip() - the row of a window in the notation of the docs, a tab of a native group
// with the square of its group, '🟥 gr1', the groups of launch taking their squares in the order the windows name them;
// create(name) - a tab in the scene window, inactive, on the page of its name; group(names, properties) - a native group
// of the scene window, its id; activate(name), point(name, opener) - tabs.update of the active tab and of the opener,
// null is no opener
function launchScene(t, options) {
    const profile = launch(t, options);
    const background = profile.addon.background();
    const {browser} = background;
    const seeds = options.windows.flatMap(win => win.tabs);
    const names = new Map(seeds.filter(tab => tab.name).map(tab => [profile.tab(tab.name), tab.name]));
    const windowIds = windowIdsOf(profile);
    const squares = new Map; // the id of a native group → its square
    const square = groupId => groupId === browser.tabGroups.TAB_GROUP_ID_NONE ? '' : squares.getOrInsertComputed(groupId, () => SQUARES[squares.size % SQUARES.length]);
    const id = name => [...names].find(([, known]) => known === name)?.[0] ?? profile.tab(name);

    for (const name of new Set(seeds.map(tab => tab.group).filter(Boolean))) {
        square(profile.tabGroup(name));
    }

    return {
        profile,
        background,
        browser,
        names,
        windowIds,
        windowId: windowIds[0],
        id,
        square,
        async strip(windowId = windowIds[0]) {
            const tabs = await browser.tabs.query({windowId});

            return tabs.map(tab => `${square(tab.groupId) && `${square(tab.groupId)} `}${names.get(tab.id) ?? '?'}${tab.active ? '*' : ''}${tab.hidden ? '(h)' : ''}${tab.pinned ? '(p)' : ''}`);
        },
        async group(tabNames, properties = null) {
            const groupId = await browser.tabs.group({tabIds: tabNames.map(id), createProperties: {windowId: windowIds[0]}});

            square(groupId);

            if (properties) {
                await browser.tabGroups.update(groupId, properties);
            }

            await profile.settled();

            return groupId;
        },
        // the same row with the opener of every tab, the cells of docs/BEHAVIOR-OPENER.md: 'c1→p*', 'p→g(p)'
        async links(windowId = windowIds[0]) {
            const tabs = await browser.tabs.query({windowId});

            return tabs.map(tab => `${names.get(tab.id) ?? '?'}${'openerTabId' in tab ? `→${names.get(tab.openerTabId)}` : ''}${tab.active ? '*' : ''}${tab.hidden ? '(h)' : ''}${tab.pinned ? '(p)' : ''}`);
        },
        async create(name, properties = {}) {
            const tab = await browser.tabs.create({windowId: windowIds[0], url: urlOf(name), active: false, ...properties});

            names.set(tab.id, name);

            return tab;
        },
        activate: name => browser.tabs.update(id(name), {active: true}),
        point: (name, opener) => browser.tabs.update(id(name), {openerTabId: opener === null ? -1 : id(opener)}),
    };
}

// the scene of a state row of the docs: the first window out of `cells`, in focus, the windows of `others` after it
const buildScene = (t, cells, {others = [], ...options} = {}) => launchScene(t, {...options, windows: [cells, ...others].map(toWindowSeed)});

// the scene of R44.07: [p, x, c→p, y], the tab c created at index 2 with the opener p while activeBefore is the active tab
async function childScene(t, properties, {activeBefore = 'x', cells = ['p*', 'x', 'y'], others = []} = {}) {
    const scene = buildScene(t, cells, {others});

    await scene.activate(activeBefore);
    await scene.create('c', {openerTabId: scene.id('p'), index: 2, ...properties});

    return scene;
}

// the changes of the pin and of the opener a scene tells, as the logs of docs/BEHAVIOR-OPENER.md print them
function watchLinks({browser, names}) {
    const lines = [];
    const shown = openerTabId => openerTabId === -1 ? 'none' : names.get(openerTabId);

    browser.tabs.onMoved.addListener((tabId, {fromIndex, toIndex}) => lines.push(`tabs.onMoved  ${names.get(tabId)}  ${fromIndex} → ${toIndex}`));
    browser.tabs.onRemoved.addListener(tabId => lines.push(`tabs.onRemoved  ${names.get(tabId)}`));
    browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
        if ('pinned' in changeInfo) {
            lines.push(`tabs.onUpdated  ${names.get(tabId)}  {pinned: ${changeInfo.pinned}}`);
        }

        if ('openerTabId' in changeInfo) {
            lines.push(`tabs.onUpdated  ${names.get(tabId)}  {${Object.keys(changeInfo)}: ${shown(changeInfo.openerTabId)}}  tab.opener=${shown(tab.openerTabId ?? -1)}`);
        }
    });

    return lines;
}

// the events of the strip as the logs of docs/BEHAVIOR-*.md print them, a line without its time; a tab is named when the
// lines are taken: a created tab gets its name after its tabs.onCreated. own - the formatters a test prints an event with
// instead
function watchStrip({browser, names, windowIds, square}, events, own = {}) {
    const entries = [];
    const name = tabId => names.get(tabId) ?? `tab ${tabId}`;
    const shown = value => Object(value) === value ? JSON.stringify(value) : value;
    const windowTag = windowId => windowId === windowIds[0] ? '' : '  [other window]'; // any window but the scene one
    const groupLine = group => `${square(group.id)}  title:${JSON.stringify(group.title)} collapsed:${group.collapsed}${windowTag(group.windowId)}`;
    const formatters = {
        'tabs.onDetached': (tabId, info) => `${name(tabId)}  from index:${info.oldPosition}${windowTag(info.oldWindowId)}`,
        'tabs.onAttached': (tabId, info) => `${name(tabId)}  to index:${info.newPosition}${windowTag(info.newWindowId)}`,
        'tabs.onCreated': tab => `${name(tab.id)}  index:${tab.index} active:${tab.active} url:${tab.url} status:${tab.status} discarded:${tab.discarded}`,
        'tabs.onUpdated': (tabId, changeInfo) => `${name(tabId)}  {${Object.entries(changeInfo).map(([key, value]) => `${key}: ${key === 'groupId' ? square(value) || value : shown(value)}`).join(', ')}}`,
        'tabGroups.onCreated': groupLine,
        'tabGroups.onUpdated': groupLine,
        'tabGroups.onMoved': groupLine,
        'tabGroups.onRemoved': groupLine,
        'tabs.onMoved': (tabId, info) => `${name(tabId)}  ${info.fromIndex} → ${info.toIndex}`,
        'tabs.onRemoved': (tabId, info) => `${name(tabId)}  isWindowClosing:${info.isWindowClosing}`,
        'tabs.onActivated': info => `${name(info.tabId)}  previous:${info.previousTabId ? name(info.previousTabId) : '-'}`,
        'windows.onCreated': win => `type:${win.type} focused:${win.focused}`,
        'windows.onRemoved': () => 'closed',
        'windows.onFocusChanged': windowId => windowId === browser.windows.WINDOW_ID_NONE ? 'none' : `window ${windowId}`,
        ...own,
    };

    for (const event of events) {
        const [namespace, key] = event.split('.');

        browser[namespace][key].addListener((...args) => entries.push(() => `${event}  ${formatters[event](...args)}`));
    }

    return {
        push: line => entries.push(() => line),
        take: () => entries.splice(0).map(entry => entry()),
        // the line '<label>  resolved' where the call answered; the answer of the call
        async call(label, promise) {
            const answer = await promise;

            entries.push(() => `${label}  resolved`);

            return answer;
        },
    };
}

// the lines of watchStrip for the native groups: tabs that join the group of a square or leave their group, a group that is
// gone; colored - a group with its color, for the events of a test that changes it
const joins = (square, ...tabNames) => tabNames.map(name => `tabs.onUpdated  ${name}  {groupId: ${square}}`);
const leaves = (...tabNames) => joins(-1, ...tabNames);
const gone = (square, title = '') => `tabGroups.onRemoved  ${square}  title:${JSON.stringify(title)} collapsed:false`;
const colored = group => `title:${JSON.stringify(group.title)} color:${group.color} collapsed:${group.collapsed}`;

const STUB_URL = new URL('./browser-stub.js', import.meta.url);

// the stub loaded with each of the queries in turn by a process of Node of its own, its exit code and its stderr;
// isLaunched - the first one launches a profile there
function loadStub(queries, {isLaunched = false} = {}) {
    const lines = queries.map((query, index) => `const stub${index} = await import(${JSON.stringify(STUB_URL.href + query)});`);

    if (isLaunched) {
        lines.push('stub0.launch({after() {}});');
    }

    const {status, stderr} = spawnSync(process.execPath, ['--input-type=module', '-e', lines.join(' ')], {
        cwd: fileURLToPath(new URL('.', STUB_URL)),
        encoding: 'utf8',
        timeout: 60_000,
    });

    return {status, stderr};
}

describe('The query of the stub names the add-on under test', () => {
    const SAMPLE_QUERY = '?addonRoot=./fixtures/sample-addon/';

    test('A test names its add-on', t => {
        const {browser} = launch(t).addon.background();

        assert.equal(browser.runtime.id, ADDON_ID);
        assert.equal(browser.runtime.getManifest().name, EXTENSION_NAME);
    });

    test('A query of a wrong form', () => {
        const valid = loadStub([SAMPLE_QUERY]);

        assert.equal(valid.status, 0, valid.stderr);

        for (const [query, cause] of [
            ['', /"addonRoot" is required/],
            [`${SAMPLE_QUERY}&x=1`, /Unknown key "x"/],
            [`${SAMPLE_QUERY}&addonRoot=./fixtures/sample-addon/`, /A key twice/],
            ['?addonRoot=./fixtures/sample-addon', /Invalid value of "addonRoot"/],
            ['?addonRoot=./fixtures/', /holds no manifest\.json/],
        ]) {
            const {status, stderr} = loadStub([query]);

            assert.notEqual(status, 0, query || 'no query');
            assert.match(stderr, cause);
        }
    });

    test('A second instance in one process', () => {
        const {status, stderr} = loadStub([SAMPLE_QUERY, '?addonRoot=./fixtures/plain-addon/']);

        assert.notEqual(status, 0);
        assert.match(stderr, /loaded a second time in one process/);
    });
});

describe('A context loads the modules of the add-on unchanged', () => {
    test('Two contexts get instances of their own', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        const BackgroundPage = await background.import('/js/page.js');
        const OptionsPage = await page.import('/js/page.js');

        assert.notEqual(BackgroundPage, OptionsPage);
        assert.equal(BackgroundPage.NAME, 'background');
        assert.equal(OptionsPage.NAME, 'options');
    });

    test('The same module twice in one context', async t => {
        const background = launch(t).addon.background();

        const first = await background.import('/js/channel.js?channel=cloud');
        const second = await background.import('/js/channel.js?channel=cloud');

        assert.equal(first, second);
        assert.equal(first.CHANNEL_NAME, 'cloud');
    });

    test('Another query is another instance', async t => {
        const background = launch(t).addon.background();

        const cloud = await background.import('/js/channel.js?channel=cloud');
        const notes = await background.import('/js/channel.js?channel=notes');

        assert.notEqual(cloud, notes);
        assert.equal(cloud.CHANNEL_NAME, 'cloud');
        assert.equal(notes.CHANNEL_NAME, 'notes');
    });

    test('A module that needs the page at its load', async t => {
        const {addon} = launch(t);
        const background = addon.background();

        const Startup = await background.import('/js/startup.js');

        assert.match(Startup.ICON, /<svg/);
        assert.deepEqual(Reflect.ownKeys(addon.localStorage), ['startup/page']);
        assert.equal(addon.localStorage['startup/page'], 'background');
    });
});

describe('Every context of a profile sees one state', () => {
    test('A page hears a broadcast of the background', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const message = {action: 'test', list: [1, 2]};
        const backgroundHeard = [];

        const backgroundChannel = new background.BroadcastChannel('test');
        const pageChannel = new page.BroadcastChannel('test');

        backgroundChannel.addEventListener('message', event => backgroundHeard.push(event.data));

        const heard = nextMessage(pageChannel);

        backgroundChannel.postMessage(message);

        const {data} = await heard;

        assert.deepEqual(data, message);
        assert.notEqual(data, message);
        assert.deepEqual(backgroundHeard, []);
    });

    test('Session storage of a page is its own', t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        page.sessionStorage.a = '1';

        assert.equal(page.sessionStorage.a, '1');
        assert.equal(background.sessionStorage.a, undefined);
    });

    test('A page reads what the background wrote', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        await background.browser.storage.local.set({testKey: 1});

        assert.deepEqual(await page.browser.storage.local.get('testKey'), {testKey: 1});
    });
});

describe('An answer and its events come in the recorded order', () => {
    // the background and a page listen to the onChanged of the area: what each context heard, in its own order, and in the
    // order of the background when its call settled (the browser promises no order between the contexts, README.md)
    function listen(profile, area = 'local') {
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = {background: [], page: []};
        const storage = background.browser.storage[area];

        background.browser.storage[area].onChanged.addListener(changes => heard.background.push(changes));
        page.browser.storage[area].onChanged.addListener(changes => heard.page.push(changes));

        return {heard, storage, settle: promise => promise.then(() => heard.background.push('settled'))};
    }

    test('The first write of a storage key', async t => {
        const profile = launch(t);
        const {heard, storage, settle} = listen(profile);
        const change = {testKey: {oldValue: undefined, newValue: true}};

        settle(storage.set({testKey: true}));
        await profile.settled();

        assert.deepEqual(heard, {background: ['settled', change], page: [change]});
        assert.deepEqual(Object.keys(heard.page[0].testKey), ['oldValue', 'newValue']);
    });

    test('The same value written again', async t => {
        const profile = launch(t, {storage: {local: {testKey: {a: 1}}}});
        const {heard, storage} = listen(profile);
        const change = {testKey: {oldValue: {a: 1}, newValue: {a: 1}}};

        await storage.set({testKey: {a: 1}});
        await profile.settled();

        assert.deepEqual(heard, {background: [change], page: [change]});
    });

    test('A removal of a key', async t => {
        const profile = launch(t, {storage: {local: {testKey: false}}});
        const {heard, storage} = listen(profile);
        const change = {testKey: {oldValue: false}};

        await storage.remove('testKey');
        await profile.settled();

        assert.deepEqual(heard, {background: [change], page: [change]});
        assert.equal('newValue' in heard.page[0].testKey, false);
    });

    test('A removal of an absent key', async t => {
        const profile = launch(t);
        const {heard, storage} = listen(profile);

        await storage.remove('testKey');
        await profile.settled();

        assert.deepEqual(heard, {background: [], page: []});
    });

    test('The first write of a key of storage.sync', async t => {
        const profile = launch(t);
        const {heard, storage} = listen(profile, 'sync');
        const change = {testKey: {newValue: true}};

        await storage.set({testKey: true});
        await profile.settled();

        assert.deepEqual(heard, {background: [change], page: [change]});
        assert.equal('oldValue' in heard.page[0].testKey, false);
    });

    test('A removal of an absent key of storage.sync', async t => {
        const profile = launch(t);
        const {heard, storage} = listen(profile, 'sync');

        await storage.remove('testKey');
        await profile.settled();

        assert.deepEqual(heard, {background: [{}], page: [{}]});
    });

    test('Two writes with no await between them', async t => {
        const profile = launch(t);
        const {heard, storage, settle} = listen(profile);
        const shown = entry => entry === 'settled' ? entry : entry.testKey.newValue;

        settle(storage.set({testKey: 1}));
        settle(storage.set({testKey: 2}));
        await profile.settled();

        assert.deepEqual([heard.background.map(shown), heard.page.map(shown)], [['settled', 1, 'settled', 2], [1, 2]]);
        assert.deepEqual(await storage.get('testKey'), {testKey: 2});
    });

    test('A page opened after an event was sent', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const changes = [];

        await background.browser.storage.local.set({testKey: 1}); // the answer came, the event is on its way (§4)

        const page = profile.addon.open('/options/options.html');

        page.browser.storage.local.onChanged.addListener(change => changes.push(change));
        await profile.settled();

        assert.deepEqual(changes, []);
    });
});

// the model answers a whole area in the order its keys were first written in, in every area, and the browser has an order
// of its own for each (docs/BEHAVIOR-STORAGE.md §12). Two things are not measured and wait with the model: the order of
// the names that differ in case, and whether a write of one key alone moves it in storage.sync
describe('The keys of a whole storage area come in the order of the area', () => {
    // three keys, a key a write, then the three by one write in another order: what get() of the area gives after each
    async function orderOfKeys(t, area) {
        const storage = launch(t).addon.background().browser.storage[area];

        for (const key of ['testOrderM', 'testOrderZ', 'testOrderA']) {
            await storage.set({[key]: 1});
        }

        const afterThreeWrites = Object.keys(await storage.get());

        await storage.set({testOrderZ: 2, testOrderM: 2, testOrderA: 2});

        return [afterThreeWrites, Object.keys(await storage.get())];
    }

    test('storage.local: by the names of the keys', {todo: 'the model answers in the order of the first writes'}, async t => {
        assert.deepEqual(await orderOfKeys(t, 'local'), [
            ['testOrderA', 'testOrderM', 'testOrderZ'],
            ['testOrderA', 'testOrderM', 'testOrderZ'],
        ]);
    });

    test('storage.session: in the order the keys were first written in', async t => {
        assert.deepEqual(await orderOfKeys(t, 'session'), [
            ['testOrderM', 'testOrderZ', 'testOrderA'],
            ['testOrderM', 'testOrderZ', 'testOrderA'],
        ]);
    });

    test('storage.sync: in the order of the last write of the keys', {todo: 'the model answers in the order of the first writes'}, async t => {
        assert.deepEqual(await orderOfKeys(t, 'sync'), [
            ['testOrderM', 'testOrderZ', 'testOrderA'],
            ['testOrderZ', 'testOrderM', 'testOrderA'],
        ]);
    });
});

describe('The names in browser follow the manifest and the context', () => {
    test('An optional permission that is not granted', t => {
        const background = launch(t).addon.background();

        assert.equal(background.browser.bookmarks, undefined);
    });

    test('An optional permission granted at launch', t => {
        const background = launch(t, {permissions: ['bookmarks']}).addon.background();

        assert.equal(typeof background.browser.bookmarks.create, 'function');
    });

    test('A permission granted while the contexts run', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = [];

        background.browser.permissions.onAdded.addListener(change => heard.push(change));
        profile.user.grantPermission('bookmarks');
        await profile.settled();

        assert.deepEqual(heard, [{permissions: ['bookmarks'], origins: [], data_collection: []}]);
        assert.equal(typeof background.browser.bookmarks.getTree, 'function');
        assert.equal(typeof page.browser.bookmarks.getTree, 'function');
    });

    test('A permission removed while the contexts run', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const {getTree} = background.browser.bookmarks;
        const order = [];

        background.browser.permissions.onRemoved.addListener(change => order.push(`onRemoved: ${change.permissions}`));

        const removed = await background.browser.permissions.remove({permissions: ['bookmarks']});

        order.push(`the answer: ${removed}`);

        assert.deepEqual(order, ['onRemoved: bookmarks', 'the answer: true']);
        assert.equal(background.browser.bookmarks, undefined);
        assert.equal(page.browser.bookmarks, undefined);
        await assert.rejects(async () => getTree(), {message: 'An exception was thrown'});
    });

    test('A content script', t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'web', url: 'https://example.org/'}]}]});
        const script = profile.addon.contentScript(profile.tab('web'));

        assert.equal(script.browser.tabs, undefined);
        assert.equal(script.browser.storage.session, undefined);
        assert.equal(typeof script.browser.runtime.sendMessage, 'function');
    });

    test('The manifest a module reads', async t => {
        const {addon} = launch(t);
        const {MANIFEST} = await addon.background().import('/js/page.js');

        assert.equal(MANIFEST.options_page, null);
        assert.equal(MANIFEST.background.persistent, true);
        assert.equal(MANIFEST.options_ui.page, `moz-extension://${addon.uuid}/options/options.html`);
    });
});

describe('Time goes by itself', () => {
    test('A promise of the add-on that waits inside', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const before = background.Date.now();

        await new Promise(resolve => background.setTimeout(resolve, 1000));

        assert.equal(background.Date.now() - before, 1000);
        assert.equal(profile.time - before, 1000);
    });

    test('Timers and answers keep their order', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const order = [];

        background.setTimeout(() => order.push('the timer of 70 ms'), 70);
        background.setTimeout(() => order.push('the timer of 50 ms'), 50);
        background.browser.storage.local.get('a').then(() => order.push('the answer'));

        await profile.settled();

        assert.deepEqual(order, ['the answer', 'the timer of 50 ms', 'the timer of 70 ms']);
    });

    test('The add-on is quiet', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const happened = [];

        background.browser.alarms.onAlarm.addListener(alarm => happened.push(alarm.name));
        background.setTimeout(() => happened.push('the timer'), 30_000);
        await background.browser.alarms.create('daily', {delayInMinutes: 1440});

        await profile.settled();

        assert.deepEqual(happened, ['the timer']);
    });

    test('A day passes', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const heard = [];

        background.browser.alarms.onAlarm.addListener(alarm => heard.push(alarm.name));
        await background.browser.alarms.create('daily', {delayInMinutes: 1440});

        await profile.wait({days: 1});

        assert.deepEqual(heard, ['daily']);
    });

    test('A chain of timers that never ends', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        (function again() {
            background.setTimeout(again, 50);
        })();

        await assert.rejects(profile.settled(), error => {
            assert.match(error.message, /setTimeout\(50\), in 50 ms/);
            assert.match(error.message, new RegExp(`again .*${THIS_FILE}`));

            return true;
        });
    });
});

describe('A method without a model refuses', () => {
    test('A call of a method without a model', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        throwsNotModeled(profile, () => browser.tabs.captureTab(1), /tabs\.captureTab/);
    });

    test('A call without a model the add-on swallowed', async () => {
        const {profile, end} = launchEndedByHand();
        const {browser} = profile.addon.background();

        // the code of an add-on that catches every error of the call
        try {
            browser.tabs.captureTab(1);
        } catch {}

        assert.throws(end, failure => failure instanceof AggregateError && /tabs\.captureTab/.test(failure.message) && failure.errors[0] === profile.notModeled[0]);
    });

    test('A model given by the test', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        profile.handle('tabs.captureTab', () => 'data:image/jpeg;base64,AAAA');

        assert.equal(await browser.tabs.captureTab(1), 'data:image/jpeg;base64,AAAA');
    });

    test('A model for a name the browser does not have', t => {
        assert.throws(() => launch(t).handle('tabs.captureTabs', () => {}), /"name" is not a name of browser\.\*: "tabs\.captureTabs"/);
    });

    test('An argument the browser accepts and the model does not know', t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://example.org/'}]}]});
        const {browser} = profile.addon.background();
        const before = profile.snapshot();

        throwsNotModeled(profile, () => browser.tabs.update(profile.tab('a'), {autoDiscardable: false}), /"tabs\.update" is not modeled: autoDiscardable, highlighted or successorTabId/);
        assert.deepEqual(profile.snapshot(), before);
    });
});

describe('The test makes the browser refuse', () => {
    test('A storage read that fails three times', async t => {
        const profile = launch(t, {storage: {local: {a: 1}}});
        const {browser} = profile.addon.background();
        const boom = new Error('boom');

        profile.fail('storage.local.get', boom, {times: 3});

        for (let attempt = 1; attempt <= 3; attempt++) {
            await assert.rejects(browser.storage.local.get('a'), error => error === boom);
        }

        assert.deepEqual(await browser.storage.local.get('a'), {a: 1});
    });
});

describe('The calls of the add-on are recorded', () => {
    test('The calls of one method', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        await background.browser.storage.local.set({a: 1});
        await page.browser.storage.local.set({b: 2});
        background.browser.runtime.getURL('');

        const calls = profile.calls('storage.local.set');

        assert.deepEqual(calls.map(call => call.args), [[{a: 1}], [{b: 2}]]);
        assert.equal(calls[0].context, background);
        assert.equal(calls[1].context, page);
        assert.equal(calls[1].time - calls[0].time, 1);
        assert.deepEqual(profile.calls().map(call => call.name), ['storage.local.set', 'storage.local.set', 'runtime.getURL']);
    });
});

describe('A refusal has the shape the browser gives', () => {
    test('A message nobody listens to', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        await assert.rejects(browser.runtime.sendMessage({}), {message: NO_RECEIVER});
    });

    test('An id no tab has', async t => {
        const {browser} = launch(t).addon.background();

        await assert.rejects(browser.tabs.get(2147483647), {
            name: 'Error',
            message: 'Invalid tab ID: 2147483647',
            fileName: 'undefined',
            lineNumber: 0,
            stack: '',
        });
    });

    test('An argument the schema refuses', t => {
        const {browser} = launch(t).addon.background();
        let isCaught = false;

        assert.throws(() => browser.tabs.get(-1).catch(() => isCaught = true), {message: 'Type error for parameter tabId (Integer -1 is too small (must be at least 0)) for tabs.get.'});
        assert.equal(isCaught, false);
    });

    test('An argument the schema refuses with no measured text', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://example.org/'}]}]});
        const {browser} = profile.addon.background();

        assert.throws(() => browser.tabs.update(profile.tab('a'), {pinned: 'yes'}), error => error.name === 'Error'
            && error.message.startsWith('Type error for parameter updateProperties')
            && error.message.endsWith('for tabs.update.'));
        assert.equal((await browser.tabs.get(profile.tab('a'))).pinned, false);
    });

    test('A refusal to a callback', async t => {
        const profile = launch(t);
        const {runtime, tabs} = profile.addon.background().browser;
        const calls = [];

        assert.equal(tabs.get(2147483647, (...args) => calls.push([args.length, runtime.lastError.message])), undefined);
        await profile.settled();

        assert.deepEqual(calls, [[0, 'Invalid tab ID: 2147483647']]);
        assert.equal(runtime.lastError, null);
    });

    test('An argument the schema refuses for a method without a model', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const message = 'Incorrect argument types for extension.getViews.';

        assert.throws(() => browser.extension.getViews('x'), {name: 'Error', message});
        assert.deepEqual(profile.notModeled, []);
        assert.equal(profile.calls('extension.getViews')[0]?.error.message, message);
    });
});

describe('The tab strip follows the recorded tables', () => {
    test('A tab moved onto the slot of a group member', async t => {
        const scene = buildScene(t, ['mover*', 'gr1', 'gr2', 'gr3', 'high1', 'high2']);

        await scene.group(['gr1', 'gr2', 'gr3']);

        const log = watchStrip(scene, ['tabs.onMoved', 'tabs.onUpdated']);

        await scene.browser.tabs.move(scene.id('mover'), {index: 3});

        // the table of R2.03
        assert.deepEqual(await scene.strip(), ['🟥 gr1', '🟥 gr2', '🟥 gr3', '🟥 mover*', 'high1', 'high2']);
        assert.deepEqual(log.take(), ['tabs.onMoved  mover  0 → 3', 'tabs.onUpdated  mover  {groupId: 🟥}']);
    });

    test('A tab moved onto the slot of a tab outside the group', async t => {
        const scene = buildScene(t, ['low1*', 'gr1', 'gr2', 'gr3', 'high1', 'mover']);

        await scene.group(['gr1', 'gr2', 'gr3']);

        const log = watchStrip(scene, ['tabs.onMoved', 'tabs.onUpdated']);

        await scene.browser.tabs.move(scene.id('mover'), {index: 4});

        // the table of R2.08
        assert.deepEqual(await scene.strip(), ['low1*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'mover', 'high1']);
        assert.deepEqual(log.take(), ['tabs.onMoved  mover  5 → 4']);
    });

    test('The last visible tab removed', async t => {
        const scene = buildScene(t, ['v1*', 'v2', 'h1(h)', 'h2(h)'], {others: [['other']]});
        const {browser} = scene;
        const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated', 'windows.onRemoved']);

        assert.equal(await browser.tabs.remove([scene.id('v1'), scene.id('v2')]), undefined);
        await scene.profile.settled();

        // the log of R13.01
        assert.deepEqual(log.take(), [
            'tabs.onRemoved  v2  isWindowClosing:false',
            'tabs.onRemoved  v1  isWindowClosing:true',
            'tabs.onRemoved  h1  isWindowClosing:true',
            'tabs.onRemoved  h2  isWindowClosing:true',
            'windows.onRemoved  closed',
        ]);
        await assert.rejects(browser.windows.get(scene.windowId), {message: `Invalid window ID: ${scene.windowId}`});
        await assert.rejects(browser.tabs.get(scene.id('h1')), {message: `Invalid tab ID: ${scene.id('h1')}`});
    });

    test('A hide of the active tab', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const log = watchStrip(scene, ['tabs.onUpdated']);

        const hidden = await log.call('tabs.hide', scene.browser.tabs.hide([scene.id('a'), scene.id('b')]));

        assert.deepEqual(hidden, [scene.id('b')]);
        assert.deepEqual(await scene.strip(), ['a*', 'b(h)']);
        assert.deepEqual(log.take(), ['tabs.onUpdated  b  {hidden: true}', 'tabs.hide  resolved']);
    });

    test('A created tab is born blank', async t => {
        const {browser} = launch(t).addon.background();

        const created = await browser.tabs.create({url: 'https://example.com/'});
        const read = await browser.tabs.get(created.id);

        assert.deepEqual([created.url, read.url], ['about:blank', 'about:blank']);
    });
});

describe('The user and other add-ons act in the same browser', () => {
    test('A click on a notification', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const heard = [];

        browser.notifications.onClicked.addListener(id => heard.push(id));
        await browser.notifications.create('n1', {type: 'basic', title: 'a title', message: 'a message'});
        profile.user.clickNotification('n1');
        await profile.settled();

        assert.deepEqual(heard, ['n1']);
    });

    test('A message of another add-on', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other add-on'}]});
        const {browser} = profile.addon.background();
        const heard = [];

        browser.runtime.onMessageExternal.addListener((message, sender) => {
            heard.push({message, sender});

            return Promise.resolve({ok: true});
        });

        const answer = await profile.extension(OTHER_ID).sendMessage({action: 'greet'});

        assert.deepEqual(heard, [{message: {action: 'greet'}, sender: {id: OTHER_ID}}]);
        assert.deepEqual(answer, {ok: true});
    });

    test('The user disables another add-on', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other add-on'}]});
        const {browser} = profile.addon.background();
        const heard = [];

        browser.management.onDisabled.addListener(info => heard.push(info));
        profile.user.disableExtension(OTHER_ID);
        await profile.settled();

        assert.deepEqual(heard.map(info => info.id), [OTHER_ID]);
        assert.equal((await browser.management.getAll()).find(info => info.id === OTHER_ID).enabled, false);
    });
});

describe('Several listeners of one event behave as in the browser', () => {
    test('A listener that throws', async t => {
        const background = launch(t).addon.background();
        const {browser} = background;
        const thrown = new Error('a listener throws');
        const log = [];

        background.self.addEventListener('error', event => {
            log.push(event.error);
            event.preventDefault();
        });
        browser.tabs.onCreated.addListener(() => {
            log.push('the first');

            throw thrown;
        });
        browser.tabs.onCreated.addListener(() => log.push('the second'));
        browser.tabs.onCreated.addListener(() => log.push('the third'));

        await browser.tabs.create({});

        assert.deepEqual(log, ['the first', thrown, 'the second', 'the third']);
        assert.equal(log[1], thrown);
    });

    test('A tab object of its own', async t => {
        const {browser} = launch(t).addon.background();
        const seen = [];

        browser.tabs.onCreated.addListener(tab => tab.touched = true);
        browser.tabs.onCreated.addListener(tab => seen.push(tab.touched));

        await browser.tabs.create({});

        assert.deepEqual(seen, [undefined]);
    });

    test('Two answers to one message', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        background.browser.runtime.onMessage.addListener(() => Promise.resolve('L1'));
        background.browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
            sendResponse('L2');
        });

        assert.equal(await page.browser.runtime.sendMessage({}), 'L2');
    });

    test('A message does not come back to its sender', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const called = [];

        background.browser.runtime.onMessage.addListener(() => {
            called.push('the background');
        });
        page.browser.runtime.onMessage.addListener(() => {
            called.push('the page');
        });

        await page.browser.runtime.sendMessage({});

        assert.deepEqual(called, ['the background']);
    });
});

describe('A context ends with its page', () => {
    test('A page closed with an open port', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = [];

        background.browser.runtime.onConnect.addListener(port => port.onDisconnect.addListener(() => heard.push('the port of the page is disconnected')));
        page.browser.runtime.connect();
        await profile.settled();

        page.close();
        await profile.settled();

        assert.deepEqual(heard, ['the port of the page is disconnected']);
    });

    test('A timer of a closed page', async t => {
        const profile = launch(t);
        const page = profile.addon.open('/options/options.html');
        const called = [];

        page.setTimeout(() => called.push('the timer'), 60_000);
        page.close();

        await profile.wait({minutes: 2});

        assert.deepEqual(called, []);
    });

    test('An error nobody handled', async () => {
        const {profile, end} = launchEndedByHand();
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const error = new Error('a listener throws');
        const called = [];

        const backgroundChannel = new background.BroadcastChannel('test');
        const pageChannel = new page.BroadcastChannel('test');

        backgroundChannel.addEventListener('message', () => {
            called.push('first');
            throw error;
        });
        backgroundChannel.addEventListener('message', () => called.push('second'));

        const heard = nextMessage(backgroundChannel);

        pageChannel.postMessage({});
        await heard;

        assert.deepEqual(called, ['first', 'second']);
        assert.deepEqual(background.uncaught, [error]);
        assert.deepEqual(page.uncaught, []);

        assert.throws(end, failure => failure instanceof AggregateError && failure.errors[0] === error);
        assert.equal(background.closed, true);
        assert.equal(page.closed, true);
    });

    test('A rejection a listener of the window prevented', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const reasons = [];

        background.self.addEventListener('unhandledrejection', event => {
            reasons.push(event.reason.message);
            event.preventDefault();
        });
        background.setTimeout(() => void Promise.reject(new Error('nobody waits for it')), 10);
        await profile.settled();

        assert.deepEqual(reasons, ['nobody waits for it']);
        assert.deepEqual(background.uncaught, []);
    });

    test('A rejection nobody handled', async () => {
        const {profile, end} = launchEndedByHand();
        const background = profile.addon.background();
        const error = new Error('nobody waits for it');

        background.setTimeout(() => void Promise.reject(error), 10);
        await profile.settled();

        assert.deepEqual(background.uncaught, [error]);
        assert.throws(end, failure => failure instanceof AggregateError && failure.errors[0] === error);
    });
});

describe('What lies outside the browser answers by the test', () => {
    test('A fetch of an address outside the add-on', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const requests = [];

        profile.network('https://api.example.com/', async request => {
            requests.push([request.method, request.url, await request.text()]);

            return Response.json({ok: true});
        });

        const response = await background.fetch('https://api.example.com/gists/1', {method: 'POST', body: '{"a":1}'});

        assert.deepEqual(await response.json(), {ok: true});
        assert.deepEqual(requests, [['POST', 'https://api.example.com/gists/1', '{"a":1}']]);
    });

    test('A fetch of an address without a handler', async t => {
        const profile = launch(t);

        await rejectsNotModeled(profile, profile.addon.background().fetch('https://example.org/'), /without a handler of profile\.network/);
    });

    test('A message to the native host', async t => {
        const profile = launch(t, {permissions: ['nativeMessaging']});
        const got = [];

        profile.host('sample_host', message => {
            got.push(message);

            return {ok: true, data: '1.0'};
        });

        assert.deepEqual(await profile.addon.background().browser.runtime.sendNativeMessage('sample_host', {action: 'get-version'}), {ok: true, data: '1.0'});
        assert.deepEqual(got, [{action: 'get-version'}]);
    });

    test('A file a download saved', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const ended = new Promise(resolve => downloads.onChanged.addListener(delta => delta.state?.current === 'complete' && resolve()));

        await downloads.download({url: URL.createObjectURL(new Blob(['{"groups":[]}'])), filename: 'backups/backup.json', saveAs: false, conflictAction: 'overwrite'});
        await ended;

        assert.equal(await profile.downloadedFiles.get('backups/backup.json').text(), '{"groups":[]}');
    });
});

describe('A restart keeps what the browser keeps', () => {
    test('Storage across a restart', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        await background.browser.storage.local.set({a: 1});
        background.localStorage.b = '2';
        await profile.restart();

        const next = profile.addon.background();

        assert.equal(background.closed, true);
        assert.deepEqual(await next.browser.storage.local.get('a'), {a: 1});
        assert.equal(next.localStorage.b, '2');
    });

    test('Session storage across a reload of the add-on', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        await background.browser.storage.session.set({a: 1});
        await background.browser.storage.local.set({b: 2});
        await profile.addon.reload();

        const next = profile.addon.background();

        assert.deepEqual(await next.browser.storage.session.get('a'), {});
        assert.deepEqual(await next.browser.storage.local.get('b'), {b: 2});
    });

    test('A page at a reload of the add-on', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const order = [];

        background.self.addEventListener('unload', () => order.push('the background'));
        page.self.addEventListener('unload', () => order.push('the page'));
        await profile.addon.reload();

        assert.deepEqual(order, ['the page', 'the background']);
    });
});

describe('A wrong use of the stub breaks at once', () => {
    test('An unknown option of launch', t => {
        assert.throws(() => launch(t, {storages: {}}), /"storages"/);
    });

    test('An import into a closed context', t => {
        const page = launch(t).addon.open('/options/options.html');

        page.close();

        assert.throws(() => page.import('/js/page.js'), /is closed/);
    });

    test('A tool called with arguments of a wrong form', t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other add-on'}]});
        const page = profile.addon.open('/options/options.html');
        const {user} = profile;
        const extension = profile.extension(OTHER_ID);

        // the rows of the table of the scenario: the tool, its call of a wrong form, the argument that is wrong
        for (const [tool, call, argument] of [
            ['launch', () => launch(t, 5), 'options'],
            ['profile.addon.open', () => profile.addon.open(5), 'path'],
            ['profile.addon.contentScript', () => profile.addon.contentScript('1'), 'tabId'],
            ['context.import', () => page.import('js/page.js'), 'specifier'],
            ['profile.wait', () => profile.wait({weeks: 1}), 'duration'],
            ['profile.calls', () => profile.calls('storage.local.sett'), 'name'],
            ['profile.fail', () => profile.fail('tabs.onZoomChange', new Error('boom')), 'name'],
            ['profile.handle', () => profile.handle('tabs.setZoom', 5), 'model'],
            ['profile.latency', () => profile.latency('tabs.getZoom', 1.5), 'ms'],
            ['profile.network', () => profile.network('example', () => {}), 'url'],
            ['profile.host', () => profile.host('sample_host', 'handler'), 'handler'],
            ['profile.tab', () => profile.tab(5), 'name'],
            ['profile.tabGroup', () => profile.tabGroup(5), 'name'],
            ['profile.extension', () => profile.extension(5), 'id'],
            ['profile.extension(id).sendMessage', () => extension.sendMessage(), 'message'],
            ['profile.extension(id).onMessage', () => extension.onMessage('handler'), 'handler'],
            ['profile.user.click', () => user.click(null, () => {}), 'context'],
            ['profile.user.answerPermissionRequest', () => user.answerPermissionRequest('yes'), 'isAllowed'],
            ['profile.user.grantPermission', () => user.grantPermission(5), 'permission'],
            ['profile.user.revokePermission', () => user.revokePermission(5), 'permission'],
            ['profile.user.disableExtension', () => user.disableExtension(5), 'id'],
            ['profile.user.enableExtension', () => user.enableExtension(5), 'id'],
            ['profile.user.removeExtension', () => user.removeExtension(5), 'id'],
            ['profile.user.installExtension', () => user.installExtension('id'), 'info'],
            ['profile.user.clickNotification', () => user.clickNotification(5), 'id'],
            ['profile.user.closeNotification', () => user.closeNotification(5), 'id'],
            ['profile.user.pressCommand', () => user.pressCommand(5), 'name'],
            ['profile.user.clickMenu', () => user.clickMenu('item', {}, 'tab'), 'contexts'],
            ['profile.user.closeTab', () => user.closeTab('1'), 'tabId'],
            ['profile.user.moveTab', () => user.moveTab(1, '2'), 'index'],
            ['profile.user.detachTab', () => user.detachTab('1'), 'tabId'],
            ['profile.user.collapseGroup', () => user.collapseGroup('1'), 'groupId'],
            ['profile.user.expandGroup', () => user.expandGroup('1'), 'groupId'],
            ['profile.user.recolorGroup', () => user.recolorGroup(1, 5), 'color'],
            ['profile.user.renameGroup', () => user.renameGroup(1, 5), 'title'],
            ['profile.user.moveGroup', () => user.moveGroup(1, '2'), 'index'],
            ['profile.user.moveGroupToNewWindow', () => user.moveGroupToNewWindow('1'), 'groupId'],
            ['profile.user.ungroupTabs', () => user.ungroupTabs('1'), 'groupId'],
            ['profile.user.deleteGroup', () => user.deleteGroup('1'), 'groupId'],
            ['profile.user.answerSaveAs', () => user.answerSaveAs('yes'), 'isSaved'],
        ]) {
            const before = profile.snapshot();

            assert.throws(call, error => error.message.startsWith(`${tool}(`) && error.message.includes(`"${argument}" is `), tool);
            assert.deepEqual(profile.snapshot(), before, tool);
        }
    });

    test('A handler of the test that waits for the clock', async () => {
        const {profile, end} = launchEndedByHand();
        const background = profile.addon.background();
        const seen = [];
        const cause = /a handler of the test waits for the clock/;

        profile.network('https://api.example.com/', async () => {
            // a timer of Node: the clock stands while this handler answers, and a wait that never ends must not hang the run
            seen.push(await Promise.race([
                profile.wait(500).then(() => 'the clock went on', error => error.message),
                new Promise(resolve => setTimeout(resolve, 100, 'the clock stood')),
            ]));

            return new Response('{}');
        });

        await background.fetch('https://api.example.com/gists/1');
        await profile.settled();

        assert.match(seen[0], cause);
        assert.throws(end, failure => failure instanceof AggregateError && cause.test(failure.message));
    });
});

describe('A launch changes keys of the manifest', () => {
    test('A key of the manifest changed at launch', async t => {
        const {addon} = launch(t, {manifest: {version: '8.0'}});
        const {MANIFEST} = await addon.background().import('/js/page.js');

        assert.equal(MANIFEST.version, '8.0');
        assert.equal(MANIFEST.short_name, 'Sample');
    });

    test('A key taken out of the manifest', t => {
        const {browser} = launch(t, {manifest: {browser_action: null}}).addon.background();

        assert.equal(browser.browserAction, undefined);
        assert.equal(browser.runtime.getManifest().browser_action, null);
    });

    test('The manifest a page fetches', async t => {
        const background = launch(t, {manifest: {version: '8.0'}}).addon.background();
        const response = await background.fetch('/manifest.json');
        const file = await response.json();

        assert.equal(file.version, '8.0');
        assert.equal(file.short_name, 'Sample');
    });

    test('A manifest the schemas refuse', t => {
        assert.throws(() => launch(t, {manifest: {version: 8}}), /version/);
    });

    test('A manifest option that is not an object', t => {
        assert.throws(() => launch(t, {manifest: 'manifest.json'}), /"manifest"/);
    });
});

describe('Beyond the scenarios', () => {
    // the example of README.md and of the header of browser-stub.js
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

    test('localStorage of the add-on is one for its contexts: the seed of launch, a write of one context read by another, clear', t => {
        const profile = launch(t, {localStorage: {seeded: '"kept"'}});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        background.localStorage.setItem('written', '{"a":1}');
        page.localStorage.direct = 'a property';

        assert.deepEqual(Reflect.ownKeys(profile.addon.localStorage), ['seeded', 'written', 'direct']);
        assert.deepEqual([page.localStorage.getItem('written'), background.localStorage.direct, page.localStorage.seeded], ['{"a":1}', 'a property', '"kept"']);

        page.localStorage.clear();

        assert.deepEqual([background.localStorage.length, background.localStorage.getItem('seeded'), profile.addon.localStorage.length], [0, null, 0]);
    });

    test('localStorage has the methods of Web Storage (MDN)', t => {
        const {localStorage} = launch(t, {localStorage: {first: '1'}}).addon.background();

        localStorage.setItem('second', 2);

        assert.equal(localStorage.length, 2);
        assert.equal(localStorage.key(1), 'second');
        assert.equal(localStorage.getItem('second'), '2');
        assert.equal(localStorage.getItem('third'), null);

        localStorage.removeItem('first');

        assert.deepEqual(Object.keys(localStorage), ['second']);

        localStorage.clear();

        assert.equal(localStorage.length, 0);
    });

    test('BroadcastChannel: only a channel open at postMessage and still open at the delivery hears it (HTML)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = [];
        const listen = (channel, title) => channel.addEventListener('message', () => heard.push(title));

        const sender = new background.BroadcastChannel('test');
        const open = new page.BroadcastChannel('test');
        const closedOnTheWay = new page.BroadcastChannel('test');
        const otherName = new page.BroadcastChannel('other');

        listen(open, 'open');
        listen(closedOnTheWay, 'closed on the way');
        listen(otherName, 'another name');

        const delivered = nextMessage(open);

        sender.postMessage(1);
        listen(new page.BroadcastChannel('test'), 'created after the call');
        closedOnTheWay.close();
        await delivered;

        assert.deepEqual(heard, ['open']);
        assert.throws(() => closedOnTheWay.postMessage(2), {name: 'InvalidStateError'});
    });

    test('browser of a page is built out of the schemas of Firefox, as Firefox builds it (Schemas.sys.mjs, Namespace.injectInto; ExtensionChild.sys.mjs, shouldInject; BEHAVIOR-API.md §3)', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const page = profile.addon.open('/options/options.html').browser;

        // a function of a permission of the manifest, an event, a constant, an enumeration, the properties of the implementation
        assert.equal(typeof browser.tabs.hide, 'function');
        assert.equal(typeof browser.tabs.onCreated.addListener, 'function');
        assert.equal(browser.windows.WINDOW_ID_NONE, -1);
        assert.deepEqual(browser.tabs.TabStatus, {COMPLETE: 'complete', LOADING: 'loading'});
        assert.deepEqual([browser.runtime.id, browser.runtime.lastError, browser.extension.inIncognitoContext], [ADDON_ID, null, false]);
        // the key browser_action of the manifest, "manifest:browser_action"
        assert.equal(typeof browser.browserAction.setTitle, 'function');
        // a namespace of types without an enumeration is an object; a namespace without permissions comes to any extension
        assert.deepEqual(browser.events, {});
        assert.equal(typeof browser.test.log, 'function');
        // a permission the manifest has not, an empty list of permissions, a namespace only of devtools pages
        assert.deepEqual([browser.history, browser.manifest, browser.devtools], [undefined, undefined, undefined]);
        // an optional permission that is not granted
        assert.equal(browser.bookmarks, undefined);
        // a page of the add-on gets what its background gets
        assert.deepEqual(Object.keys(page).sort(), Object.keys(browser).sort());
    });

    test('an optional permission granted at launch adds its names by the schemas: bookmarks, nativeMessaging, browserSettings (BEHAVIOR-API.md §6)', t => {
        const {browser} = launch(t, {permissions: ['bookmarks', 'nativeMessaging', 'browserSettings']}).addon.background();

        assert.equal(typeof browser.bookmarks.getTree, 'function');
        assert.deepEqual(browser.bookmarks.BookmarkTreeNodeType, {BOOKMARK: 'bookmark', FOLDER: 'folder', SEPARATOR: 'separator'});
        assert.deepEqual([typeof browser.runtime.connectNative, typeof browser.runtime.sendNativeMessage], ['function', 'function']);
        assert.equal(typeof browser.browserSettings.newTabPosition.get, 'function');
        assert.equal(typeof browser.browserSettings.colorManagement.mode.onChange.addListener, 'function');
    });

    test('a function taken before its permission was removed refuses after the permission came back, and browser has a new one (the Firefox sources: Schemas.sys.mjs, InjectionEntry.revoke, permissionsChanged)', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const {browser} = profile.addon.background();
        const {getTree} = browser.bookmarks;

        profile.user.revokePermission('bookmarks');
        profile.user.grantPermission('bookmarks');

        assert.throws(() => getTree(), {message: 'An exception was thrown'});
        assert.equal(Array.isArray(await browser.bookmarks.getTree()), true);
    });

    test('runtime.getManifest() gives whole addresses, and a page is at the address its field names (BEHAVIOR-API.md §5)', async t => {
        const {addon} = launch(t);
        const background = addon.background();
        const manifest = background.browser.runtime.getManifest();
        const root = background.browser.runtime.getURL('');

        assert.equal(root, `moz-extension://${addon.uuid}/`);
        assert.deepEqual(manifest.background.scripts, [`${root}background.js`]);
        assert.deepEqual(manifest.content_scripts[0].js, [`${root}web/content-script.js`]);
        assert.equal(manifest.options_ui.page, `${root}options/options.html`);
        assert.equal(manifest.browser_action.default_popup, `${root}popup/popup.html`);
        assert.equal(manifest.sidebar_action.default_panel, `${root}popup/popup.html#sidebar`);
        assert.notEqual(background.browser.runtime.getManifest(), manifest);

        // every key of the schema, null or the default of the schema where the file has none: the keys of R42.03; the
        // strings of localize translated (the Firefox sources: Extension.sys.mjs, _getNormalizedManifest, parseManifest)
        assert.deepEqual(Object.keys(manifest).sort(), [
            'applications', 'author', 'browser_specific_settings', 'description', 'developer', 'homepage_url', 'install_origins',
            'manifest_version', 'name', 'short_name', 'version', 'background', 'content_scripts', 'content_security_policy',
            'granted_host_permissions', 'hidden', 'icons', 'incognito', 'minimum_chrome_version', 'minimum_opera_version',
            'optional_permissions', 'options_page', 'options_ui', 'permissions', 'sandbox', 'web_accessible_resources',
            'browser_action', 'builtin_widget', 'chrome_settings_overrides', 'commands', 'devtools_page', 'omnibox', 'page_action',
            'sidebar_action', 'chrome_url_overrides', 'declarative_net_request', 'default_locale', 'l10n_resources',
            'protocol_handlers', 'theme_experiment', 'user_scripts', 'experiment_apis',
        ].sort());
        assert.deepEqual(manifest.applications, manifest.browser_specific_settings);
        assert.deepEqual([manifest.options_page, manifest.background.persistent, manifest.browser_action.theme_icons, manifest.hidden, manifest.granted_host_permissions], [null, true, null, false, false]);
        assert.deepEqual([manifest.name, manifest.browser_action.default_title], [EXTENSION_NAME, EXTENSION_NAME]);
        assert.equal(manifest.browser_action.default_icon, `${root}icons/icon.svg?nocache`);
        assert.equal(manifest.commands._execute_browser_action.suggested_key.default, 'F8');

        const pages = {
            popup: addon.open('/popup/popup.html'),
            sidebar: addon.open('/popup/popup.html#sidebar'),
            tab: addon.open('/options/options.html#about'),
        };
        const current = {};

        for (const [view, page] of Object.entries(pages)) {
            assert.equal(page.view, view);
            current[view] = (await page.import('/js/page.js')).NAME;
        }

        assert.equal(background.view, 'background');
        assert.deepEqual(current, {popup: 'popup', sidebar: 'sidebar', tab: 'options'});
    });

    test('a refusal has the shape the browser gives, what a model throws is thrown at the call (BEHAVIOR-ERRORS.md §1, §2)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const modelError = new Error('a model throws');

        // a prop of the test: a model that throws and a model that refuses
        profile.handle('tabs.getZoom', (call, tabId) => {
            if (tabId === 1) {
                throw modelError;
            }

            call.refuse(`Invalid tab ID: ${tabId}`);
        });

        assert.throws(() => browser.tabs.getZoom(1).catch(() => {}), error => error === modelError);

        await assert.rejects(browser.tabs.getZoom(2147483647), {
            name: 'Error',
            message: 'Invalid tab ID: 2147483647',
            fileName: 'undefined',
            lineNumber: 0,
            stack: '',
        });

        assert.deepEqual(profile.calls('tabs.getZoom').map(call => call.error?.message), [modelError.message, 'Invalid tab ID: 2147483647']);
    });

    test('the events of a call come before and after its answer, as the model named them; a model that waits answers later', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const order = [];
        const user = Promise.withResolvers();

        // props of the test
        profile.handle('theme.onUpdated');
        profile.handle('tabs.onZoomChange');
        profile.handle('theme.getCurrent', call => {
            call.after('tabs.onZoomChange', {tabId: 1});
            call.before('theme.onUpdated', {id: 1});

            return {id: 1};
        });
        profile.handle('tabs.duplicate', () => user.promise);

        browser.theme.onUpdated.addListener(update => order.push(`before ${update.id}`));
        browser.tabs.onZoomChange.addListener(({tabId}) => order.push(`after ${tabId}`));
        browser.theme.getCurrent().then(theme => order.push(`the answer ${theme.id}`));
        browser.tabs.duplicate(1).then(granted => order.push(`the user answered ${granted}`));

        await profile.settled();

        assert.deepEqual(order, ['before 1', 'the answer 1', 'after 1']);

        user.resolve(true);
        await profile.settled();

        assert.equal(order.at(-1), 'the user answered true');

        profile.handle('tabs.getZoom', call => call.before('tabs.onHighlighted', 1));

        assert.throws(() => browser.tabs.getZoom(), /"tabs\.onHighlighted", an event without a model/);
    });

    test('the listeners of an event: the order of adding, a copy for each, one that throws stops nothing, one that rejects is nothing (BEHAVIOR-LISTENERS.md §1, §2, §11)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const error = new Error('a listener throws');
        const log = [];

        // props of the test
        profile.handle('theme.onUpdated');
        profile.handle('theme.getCurrent', call => {
            call.before('theme.onUpdated', {id: 1});
        });

        background.browser.theme.onUpdated.addListener(update => {
            log.push('the first');
            update.touched = true;

            throw error;
        });
        background.browser.theme.onUpdated.addListener(update => {
            log.push(`the second, touched: ${update.touched}`);

            return Promise.reject(new Error('a listener rejects'));
        });
        background.browser.theme.onUpdated.addListener(() => log.push('the third'));
        page.browser.theme.onUpdated.addListener(update => log.push(`the page, touched: ${update.touched}`));

        await page.browser.theme.getCurrent();
        await profile.settled();

        assert.deepEqual(log, ['the first', 'the second, touched: undefined', 'the third', 'the page, touched: undefined']);
        assert.deepEqual(background.uncaught.splice(0), [error]);
        assert.deepEqual(page.uncaught, []);
    });

    test('an event: sharedArgs, a filter, the listeners of a closed context', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const log = [];
        const onPage = () => log.push('the page');

        // props of the test: a filter that says yes or no, and one that says what the listener gets instead; the arguments of
        // addListener are those the schema of the event takes
        const ALL = {urls: ['<all_urls>']};
        const PAGES = {...ALL, types: ['main_frame']};

        profile.handle('tabs.onZoomChange', {sharedArgs: true});
        profile.handle('webRequest.onHeadersReceived', {
            filter: ([filter, extraInfo], [details]) => (filter.types === null || filter.types.includes(details.type)) && (extraInfo === null ? [{type: details.type}] : true),
            checkFilter(check, filter) {
                if (filter.tabId !== null) {
                    check.notModeled('a filter by a tab');
                }
            },
        });
        profile.handle('tabs.setZoom', (call, tabId, zoomFactor) => {
            call.before('tabs.onZoomChange', {zoomFactor});
            call.before('webRequest.onHeadersReceived', {type: 'main_frame', tabId});
        });
        profile.handle('tabs.getZoom', call => call.before('tabs.setZoom'));

        assert.throws(() => background.browser.tabs.getZoom(1), /"tabs\.setZoom", an event without a model/);

        background.browser.tabs.onZoomChange.addListener(message => message.touched = true);
        background.browser.tabs.onZoomChange.addListener(message => log.push(`sharedArgs, touched: ${message.touched}`));
        page.browser.tabs.onZoomChange.addListener(message => log.push(`sharedArgs in another context, touched: ${message.touched}`));
        background.browser.webRequest.onHeadersReceived.addListener(() => log.push('every type'), ALL, ['responseHeaders']);
        background.browser.webRequest.onHeadersReceived.addListener(details => log.push(`the filter of the type, ${Object.keys(details).length} keys`), PAGES, ['responseHeaders']);
        background.browser.webRequest.onHeadersReceived.addListener(details => log.push(`the filter that trims, ${Object.keys(details).length} key`), PAGES);
        background.browser.webRequest.onHeadersReceived.addListener(() => log.push('the filter of another type'), {...ALL, types: ['image']}, ['responseHeaders']);
        page.browser.webRequest.onHeadersReceived.addListener(onPage, ALL, ['responseHeaders']);

        throwsSchemaError(() => background.browser.tabs.onZoomChange.addListener(() => {}, {}), 'Incorrect argument types for tabs.onZoomChange.');
        throwsNotModeled(profile, () => background.browser.webRequest.onHeadersReceived.addListener(() => {}, {...ALL, tabId: 1}), /a filter by a tab/);
        assert.equal(page.browser.webRequest.onHeadersReceived.hasListener(onPage), true);

        await background.browser.tabs.setZoom(1, 1.5);

        assert.deepEqual(log.splice(0), ['sharedArgs, touched: true', 'sharedArgs in another context, touched: undefined', 'every type', 'the filter of the type, 2 keys', 'the filter that trims, 1 key', 'the page']);
        assert.deepEqual(profile.calls('tabs.setZoom')[0].args, [1, 1.5]);

        page.close();
        await background.browser.tabs.setZoom(1, 2);

        assert.deepEqual(log, ['sharedArgs, touched: true', 'every type', 'the filter of the type, 2 keys', 'the filter that trims, 1 key']);
        assert.equal(page.browser.webRequest.onHeadersReceived.hasListener(onPage), false);
    });

    test('the latency of a scheme and profile.latency order the answers', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const order = [];
        const started = profile.time;

        // props of the test
        profile.handle('tabs.detectLanguage', {run: () => [], latency: 5});
        profile.handle('tabs.getZoom', () => ({}));

        browser.tabs.detectLanguage().then(() => order.push(`slow at ${profile.time - started}`));
        browser.tabs.getZoom(1).then(() => order.push(`quick at ${profile.time - started}`));
        await profile.settled();

        profile.latency('tabs.getZoom', 10);
        browser.tabs.detectLanguage().then(() => order.push(`slow at ${profile.time - started}`));
        browser.tabs.getZoom(1).then(() => order.push(`quick at ${profile.time - started}`));
        await profile.settled();

        assert.deepEqual(order, ['quick at 1', 'slow at 5', 'slow at 10', 'quick at 15']);
    });

    test('the clock stands while crypto.subtle works', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const order = [];

        background.setTimeout(() => order.push('the timer'), 0);
        await background.crypto.subtle.digest('SHA-256', new Uint8Array([1, 2, 3]));
        order.push('the digest');
        await profile.settled();

        assert.deepEqual(order, ['the digest', 'the timer']);
        assert.match(background.crypto.randomUUID(), /^[\da-f-]{36}$/);
    });

    test('Date of a context reads the clock, its objects are those of Date', async t => {
        const time = Date.UTC(2030, 0, 1);
        const profile = launch(t, {time});
        const background = profile.addon.background();

        assert.equal(background.Date.now(), time);
        assert.deepEqual(new background.Date(), new Date(time));
        assert.deepEqual(new background.Date(2030, 0, 1, 12), new Date(2030, 0, 1, 12));
        assert.equal(new background.Date() instanceof background.Date, true);
        assert.equal(background.Date(), new Date(time).toString());

        await profile.wait({seconds: 90});

        assert.equal(new background.Date().getTime(), time + 90_000);
    });

    test('setInterval is of the calendar: it runs while the clock goes and does not move it', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const started = profile.time;
        const ticks = [];

        const id = background.setInterval(() => ticks.push(profile.time - started), 1000);

        await profile.settled();

        assert.deepEqual(ticks, []);

        await profile.wait({seconds: 3});

        assert.deepEqual(ticks, [1000, 2000, 3000]);

        background.clearInterval(id);
        await profile.wait({seconds: 3});

        assert.equal(ticks.length, 3);
    });

    test('alarms: an alarm of the same name is replaced, a periodic one comes again (the Firefox sources, ext-alarms.js)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const started = profile.time;
        const heard = [];

        browser.alarms.onAlarm.addListener(alarm => heard.push({...alarm, at: profile.time - started}));

        browser.alarms.create('replaced', {delayInMinutes: 1});
        browser.alarms.create('replaced', {delayInMinutes: 2});
        browser.alarms.create('periodic', {periodInMinutes: 3});
        browser.alarms.create({when: started + minutes(4)});

        assert.deepEqual(await browser.alarms.get('replaced'), {name: 'replaced', scheduledTime: started + minutes(2), periodInMinutes: null});
        assert.deepEqual((await browser.alarms.getAll()).map(alarm => alarm.name), ['replaced', 'periodic', '']);
        assert.equal(await browser.alarms.get('absent'), undefined);

        await profile.wait({minutes: 7});

        assert.deepEqual(heard.splice(0), [
            {name: 'replaced', scheduledTime: started + minutes(2), periodInMinutes: null, at: minutes(2)},
            {name: 'periodic', scheduledTime: started + minutes(3), periodInMinutes: 3, at: minutes(3)},
            {name: '', scheduledTime: started + minutes(4), periodInMinutes: null, at: minutes(4)},
            {name: 'periodic', scheduledTime: started + minutes(6), periodInMinutes: 3, at: minutes(6)},
        ]);
        assert.deepEqual((await browser.alarms.getAll()).map(alarm => alarm.scheduledTime - started), [minutes(9)]);
        assert.equal(await browser.alarms.clear('periodic'), true);
        assert.equal(await browser.alarms.clear('periodic'), false);

        const past = profile.time - minutes(1);

        browser.alarms.create('past', {when: past});
        browser.alarms.create('at once', {});
        browser.alarms.create('cleared', {delayInMinutes: 1});

        assert.equal((await browser.alarms.get('past')).scheduledTime, past);

        await browser.alarms.clear('cleared');
        await profile.wait({minutes: 2});

        assert.deepEqual(heard.map(alarm => alarm.name), ['past', 'at once']);

        browser.alarms.create('one', {delayInMinutes: 1});
        browser.alarms.create('two', {delayInMinutes: 1});
        await browser.alarms.clearAll();

        assert.deepEqual(await browser.alarms.getAll(), []);
    });

    test('what is taken back does not come: clearTimeout, clearInterval from its own handler, removeListener on the way, an alarm cleared by a listener', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {browser} = background;
        const log = [];
        const second = () => log.push('the second listener');

        const timeoutId = background.setTimeout(() => log.push('the timeout'), 10);
        const intervalId = background.setInterval(() => {
            log.push('the interval');
            background.clearInterval(intervalId);
        }, 10);

        background.clearTimeout(timeoutId);
        background.setTimeout(() => log.push('a delay that is no long is 0'), Infinity);

        browser.alarms.onAlarm.addListener(alarm => {
            log.push(`the first listener, ${alarm.name}`);
            browser.alarms.onAlarm.removeListener(second);
            browser.alarms.clear('later');
        });
        browser.alarms.onAlarm.addListener(second);
        browser.alarms.create('sooner', {delayInMinutes: 1});
        browser.alarms.create('later', {delayInMinutes: 2});

        await profile.wait({minutes: 3});

        assert.deepEqual(log, ['a delay that is no long is 0', 'the interval', 'the first listener, sooner']);
        assert.equal(browser.alarms.onAlarm.hasListener(second), false);
    });

    test('a call fails and refuses by the kind of its method; an answer does not come to a closed page', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const boom = new Error('boom');
        const user = Promise.withResolvers();
        const log = [];

        // props of the test
        profile.handle('extension.getViews', {run: call => call.refuse('a sync method cannot refuse')}); // answers at once by its schema
        profile.handle('tabs.reload', async call => call.refuse('refused later'));
        profile.handle('tabs.duplicate', () => user.promise);

        profile.fail('runtime.getURL', boom);
        profile.fail('tabs.reload', boom);

        assert.throws(() => background.browser.runtime.getURL(''), error => error === boom);
        assert.equal(background.browser.runtime.getURL(''), `moz-extension://${profile.addon.uuid}/`);
        assert.throws(() => background.browser.extension.getViews(), /refuses, but the method answers at once/);

        profile.fail('tabs.captureVisibleTab', boom); // a method without a model: its failure has nothing to stand in for

        throwsNotModeled(profile, () => background.browser.tabs.captureVisibleTab(), /"tabs\.captureVisibleTab" is not modeled\./);

        await assert.rejects(background.browser.tabs.reload(1), error => error === boom);
        await assert.rejects(background.browser.tabs.reload(1), {message: 'refused later', fileName: 'undefined', stack: ''});

        assert.throws(() => profile.latency('runtime.getURL', 5), /answers at once and makes no trip/);

        page.browser.tabs.duplicate(1).then(() => log.push('the code of a closed page ran'));
        page.close();
        user.resolve(true);
        await profile.settled();

        assert.deepEqual(log, []);
    });

    test('the log of a storage key line by line: R25.01, R25.05, R25.09, R25.10 (BEHAVIOR-STORAGE.md §1-§3, §7, §8)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const shown = value => `${typeof value} ${value === undefined ? value : JSON.stringify(value)}`;

        // a line of the event log of BEHAVIOR-STORAGE.md, without its time
        function line(event, changes, areaName) {
            const area = areaName ? `areaName:${areaName}  ` : '';
            const [key] = Object.keys(changes);

            if (!key) {
                return `${event}  ${area}no keys`;
            }

            const change = changes[key];
            const value = name => name in change ? shown(change[name]) : 'absent';

            return `${event}  ${key}  ${area}keys:[${Object.keys(change).join(', ')}]  oldValue: ${value('oldValue')}  newValue: ${value('newValue')}`;
        }

        // the steps of the doc, the same for every area and every type of value
        const titlesOf = (area, first, changed) => [
            `storage.${area}.remove(testKey) while the key is absent`,
            `storage.${area}.set({testKey: ${JSON.stringify(first)}}) - the first write`,
            `storage.${area}.set({testKey: ${JSON.stringify(first)}}) - the same value again, a fresh copy`,
            `storage.${area}.set({testKey: ${JSON.stringify(changed)}}) - a changed value`,
            `storage.${area}.remove(testKey)`,
        ];

        // the lines of the doc for an area: the two places storage.sync differs in are its first write and its removal of an absent key
        function recorded(area, first, changed) {
            const events = text => [`storage.onChanged  ${text.replace('testKey  ', `testKey  areaName:${area}  `)}`, `storage.${area}.onChanged  ${text}`];
            const isSync = area === 'sync';
            const [removeAbsent, writeFirst, writeSame, writeChanged, remove] = titlesOf(area, first, changed).map(title => `action  ${title}`);

            return [
                removeAbsent,
                ...isSync ? [`storage.onChanged  areaName:sync  no keys`, `storage.sync.onChanged  no keys`] : [],
                writeFirst,
                ...events(isSync
                    ? `testKey  keys:[newValue]  oldValue: absent  newValue: ${shown(first)}`
                    : `testKey  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: ${shown(first)}`),
                writeSame,
                ...events(`testKey  keys:[oldValue, newValue]  oldValue: ${shown(first)}  newValue: ${shown(first)}`),
                writeChanged,
                ...events(`testKey  keys:[oldValue, newValue]  oldValue: ${shown(first)}  newValue: ${shown(changed)}`),
                remove,
                ...events(`testKey  keys:[oldValue]  oldValue: ${shown(changed)}  newValue: absent`),
            ];
        }

        // the text of two lines as the doc prints them, against what recorded() builds
        assert.equal(recorded('local', true, false)[2], 'storage.onChanged  testKey  areaName:local  keys:[oldValue, newValue]  oldValue: undefined undefined  newValue: boolean true');
        assert.equal(recorded('sync', {a: 1}, {a: 2}).at(-1), 'storage.sync.onChanged  testKey  keys:[oldValue]  oldValue: object {"a":2}  newValue: absent');

        for (const area of ['local', 'session', 'sync']) {
            const log = [];
            const storage = browser.storage[area];
            const onGlobal = (changes, areaName) => areaName === area && log.push(line('storage.onChanged', changes, areaName));

            browser.storage.onChanged.addListener(onGlobal);
            storage.onChanged.addListener(changes => log.push(line(`storage.${area}.onChanged`, changes)));

            for (const [first, changed] of [[true, false], [{a: 1}, {a: 2}]]) {
                const calls = [
                    () => storage.remove('testKey'),
                    () => storage.set({testKey: structuredClone(first)}),
                    () => storage.set({testKey: structuredClone(first)}),
                    () => storage.set({testKey: changed}),
                    () => storage.remove('testKey'),
                ];

                for (const [index, title] of titlesOf(area, first, changed).entries()) {
                    log.push(`action  ${title}`);
                    await calls[index]();
                    await profile.settled();
                }

                assert.deepEqual(log.splice(0), recorded(area, first, changed), `${area}, ${JSON.stringify(first)}`);
            }

            browser.storage.onChanged.removeListener(onGlobal);
        }
    });

    test('two writes back to back, the orders each context kept: R25.08 (BEHAVIOR-STORAGE.md §5, §6)', async t => {
        const profile = launch(t);
        const contexts = {background: profile.addon.background(), page: profile.addon.open('/options/options.html')};
        const kept = {background: [], page: []};
        const shown = value => JSON.stringify(value);
        const write = (name, value) => contexts[name].browser.storage.local.set({testKey: value}).then(() => kept[name].push(`set ${shown(value)} resolved`));
        const take = name => kept[name].splice(0).join(' → ');

        for (const [name, {browser}] of Object.entries(contexts)) {
            browser.storage.onChanged.addListener(changes => kept[name].push(`onChanged ${shown(changes.testKey.newValue)}`));
            browser.storage.local.onChanged.addListener(changes => kept[name].push(`local.onChanged ${shown(changes.testKey.newValue)}`));
        }

        write('background', 1);
        write('background', 2);
        await profile.settled();

        assert.equal(take('background'), 'set 1 resolved → onChanged 1 → local.onChanged 1 → set 2 resolved → onChanged 2 → local.onChanged 2');
        assert.equal(take('page'), 'onChanged 1 → local.onChanged 1 → onChanged 2 → local.onChanged 2');
        assert.deepEqual(await contexts.background.browser.storage.local.get('testKey'), {testKey: 2});

        write('page', 3);
        write('page', 4);
        await profile.settled();

        assert.deepEqual(await contexts.page.browser.storage.local.get('testKey'), {testKey: 4});

        assert.equal(take('background'), 'onChanged 3 → local.onChanged 3 → onChanged 4 → local.onChanged 4');
        assert.equal(take('page'), 'set 3 resolved → onChanged 3 → local.onChanged 3 → set 4 resolved → onChanged 4 → local.onChanged 4');

        write('background', 'background');
        write('page', 'page');
        await profile.settled();

        assert.equal(take('background'), 'set "background" resolved → onChanged "background" → local.onChanged "background" → onChanged "page" → local.onChanged "page"');
        assert.equal(take('page'), 'onChanged "background" → local.onChanged "background" → set "page" resolved → onChanged "page" → local.onChanged "page"');
        assert.deepEqual(await contexts.page.browser.storage.local.get('testKey'), {testKey: 'page'});
    });

    test('storage: the forms of get, several keys in one event, clear, the areas apart (MDN)', async t => {
        const profile = launch(t, {storage: {local: {a: 1, b: {deep: [1]}}, session: {a: 'session'}}});
        const {browser} = profile.addon.background();
        const {local} = browser.storage;
        const heard = [];

        local.onChanged.addListener(changes => heard.push(changes));

        assert.deepEqual(await local.get(), {a: 1, b: {deep: [1]}});
        assert.deepEqual(await local.get(null), {a: 1, b: {deep: [1]}});
        assert.deepEqual(await local.get('a'), {a: 1});
        assert.deepEqual(await local.get(['a', 'absent']), {a: 1});
        assert.deepEqual(await local.get({a: 0, absent: 'by default'}), {a: 1, absent: 'by default'});
        assert.deepEqual(await browser.storage.session.get(), {a: 'session'});
        assert.deepEqual(await browser.storage.sync.get(), {});

        const written = {deep: [2]};

        await local.set({b: written, c: 3});
        written.deep.push('changed after the call');
        (await local.get('b')).b.deep.push('changed in the answer');

        assert.deepEqual(await local.get('b'), {b: {deep: [2]}});

        await local.remove(['a', 'absent']);
        await local.clear();
        await profile.settled();

        assert.deepEqual(heard, [
            {b: {oldValue: {deep: [1]}, newValue: {deep: [2]}}, c: {oldValue: undefined, newValue: 3}},
            {a: {oldValue: 1}},
            {b: {oldValue: {deep: [2]}}, c: {oldValue: 3}},
        ]);
        assert.deepEqual(await local.get(), {});
        throwsNotModeled(profile, () => local.set({}), /a write without a key, or of undefined/);
        throwsNotModeled(profile, () => local.getBytesInUse(), /"storage\.local\.getBytesInUse" is not modeled\./);
        throwsNotModeled(profile, () => browser.storage.managed.get(), /"storage\.managed\.get" is not modeled\./);
    });

    test('i18n: the chain of the locales, placeholders and substitutions, the manifest (the Firefox sources, LocaleData)', t => {
        const messages = {en: messagesOf('en'), de: messagesOf('de'), deCH: messagesOf('de_CH')};
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const swiss = launch(t, {locale: 'de-CH'}).addon.background().browser;

        assert.equal(browser.i18n.getUILanguage(), 'en-US');
        assert.equal(browser.i18n.getMessage('openSettings'), messages.en.openSettings.message);
        assert.equal(browser.i18n.getMessage('OPENSETTINGS'), messages.en.openSettings.message);
        assert.equal(browser.i18n.getMessage('noSuchMessage'), '');
        assert.equal(browser.i18n.getMessage('tabMovedMessage', ['Group 2', 'a title']), 'Tab "a title" was moved to group "Group 2".\n\nClick here to show this tab.');
        assert.equal(browser.i18n.getMessage('tabMovedMessage', 'Group 2'), 'Tab "" was moved to group "Group 2".\n\nClick here to show this tab.');
        assert.equal(browser.i18n.getMessage('@@ui_locale'), 'en-US');
        assert.match(browser.i18n.getMessage('@@extension_id'), /^[\da-f-]{36}$/);
        throwsNotModeled(profile, () => browser.i18n.getMessage('@@bidi_dir'), /the @@bidi_ messages/);

        // a key of the region, a key only the language has, a key only the default locale has
        assert.equal(swiss.i18n.getUILanguage(), 'de-CH');
        assert.equal(swiss.i18n.getMessage('manageTitle'), messages.deCH.manageTitle.message);
        assert.notEqual(messages.deCH.manageTitle.message, messages.de.manageTitle.message);
        assert.equal('openSettings' in messages.deCH, false);
        assert.equal(swiss.i18n.getMessage('openSettings'), messages.de.openSettings.message);
        assert.equal('extensionName' in messages.de, false);
        assert.equal(swiss.i18n.getMessage('extensionName'), messages.en.extensionName.message);

        assert.equal(launch(t, {locale: 'fr-CA'}).addon.background().browser.i18n.getMessage('openSettings'), messagesOf('fr').openSettings.message);
        assert.throws(() => launch(t, {locale: 'pt-PT'}), {name: 'NotModeledError', message: /pt-PT/});

        const manifest = swiss.runtime.getManifest();

        assert.equal(manifest.name, messages.en.extensionName.message);
        assert.equal(manifest.browser_action.default_title, messages.en.extensionName.message);
        assert.equal(manifest.description, messages.deCH.extensionDescription.message);
        assert.equal(manifest.commands['open-manage'].description, messages.deCH.manageTitle.message);
    });

    test('permissions.request: a gesture of the user, his answer, what is granted already (the Firefox sources, ext-permissions.js)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const asked = {permissions: ['bookmarks', 'nativeMessaging']};
        const heard = [];
        const request = permissions => profile.user.click(page, () => page.browser.permissions.request(permissions));

        background.browser.permissions.onAdded.addListener(change => heard.push(`onAdded: ${change.permissions}`));
        background.browser.permissions.onRemoved.addListener(change => heard.push(`onRemoved: ${change.permissions}`));

        await assert.rejects(page.browser.permissions.request(asked), /permissions\.request may only be called from a user input handler/);
        await assert.rejects(request({permissions: ['history']}), {message: 'Cannot request permission history since it was not declared in optional_permissions', fileName: 'undefined'});
        assert.throws(() => profile.user.answerPermissionRequest(true), /no request/);

        const denied = request(asked);

        await profile.settled();
        profile.user.answerPermissionRequest(false);

        assert.equal(await denied, false);
        assert.equal(await page.browser.permissions.contains(asked), false);

        const allowed = request(asked).then(isAllowed => heard.push(`the answer: ${isAllowed}`));

        profile.user.answerPermissionRequest(true);
        await allowed;

        assert.deepEqual(heard.splice(0), ['onAdded: bookmarks,nativeMessaging', 'the answer: true']);
        assert.equal(typeof background.browser.runtime.connectNative, 'function');
        assert.equal(await page.browser.permissions.contains(asked), true);
        assert.equal(await page.browser.permissions.contains({permissions: ['tabs', 'bookmarks']}), true);
        assert.equal(await page.browser.permissions.contains({permissions: ['history']}), false);
        assert.equal(await request(asked), true);

        profile.user.revokePermission('nativeMessaging');
        profile.user.revokePermission('nativeMessaging');
        await profile.settled();

        assert.deepEqual(heard, ['onRemoved: nativeMessaging']);
        assert.equal(background.browser.runtime.connectNative, undefined);
        assert.equal(typeof background.browser.runtime.getURL, 'function');

        // what is not granted, a required permission and a name given twice change nothing more
        assert.equal(await page.browser.permissions.remove({permissions: ['nativeMessaging', 'tabs']}), true);
        assert.equal(await page.browser.permissions.remove({permissions: ['bookmarks', 'bookmarks']}), true);
        await profile.settled();

        assert.deepEqual(heard.splice(0), ['onRemoved: nativeMessaging', 'onRemoved: bookmarks']);
        assert.throws(() => profile.user.grantPermission('tabs'), /not an optional permission/);

        // the gesture is checked before the call leaves the page: a failure of the test waits for a call that does leave
        const boom = new Error('boom');

        profile.fail('permissions.request', boom);

        await assert.rejects(page.browser.permissions.request(asked), /user input handler/);
        await assert.rejects(request(asked), error => error === boom);

        // the page that asked is closed before the user answers
        request(asked);
        page.close();

        assert.throws(() => profile.user.answerPermissionRequest(true), {name: 'NotModeledError'});
        assert.equal(background.browser.bookmarks, undefined);
    });

    test('the listeners of an event leave with its permission (the Firefox sources, ExtensionChild.sys.mjs)', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const {browser} = profile.addon.background();
        const listener = () => {};

        browser.bookmarks.onCreated.addListener(listener);
        profile.user.revokePermission('bookmarks');
        profile.user.grantPermission('bookmarks');

        assert.equal(browser.bookmarks.onCreated.hasListener(listener), false);
    });

    test('runtime.onInstalled by the rows of BEHAVIOR-LIFECYCLE.md §1 a launch can set', async t => {
        async function heardAtStart(options) {
            const profile = launch(t, options);
            const heard = [];

            profile.addon.background().browser.runtime.onInstalled.addListener(details => heard.push(details));
            await profile.settled();

            return heard;
        }

        assert.deepEqual(await heardAtStart({installed: {reason: 'install'}}), [{reason: 'install', temporary: false}]);
        assert.deepEqual(await heardAtStart({installed: {reason: 'update', previousVersion: '5.3.2'}}), [{reason: 'update', previousVersion: '5.3.2', temporary: false}]);
        assert.deepEqual(await heardAtStart({}), []);
        assert.deepEqual(await heardAtStart({temporary: true}), [{reason: 'update', previousVersion: ADDON_VERSION, temporary: true}]);
        assert.deepEqual(await heardAtStart({temporary: true, installed: {reason: 'update', previousVersion: ADDON_VERSION}}), [{reason: 'update', previousVersion: ADDON_VERSION, temporary: true}]);
        assert.deepEqual(await heardAtStart({temporary: true, installed: {reason: 'install'}}), [{reason: 'install', temporary: true}]);
        assert.deepEqual(await heardAtStart({temporary: true, installed: {reason: 'update', previousVersion: '1.0'}}), [{reason: 'update', previousVersion: '1.0', temporary: true}]);
        assert.throws(() => launch(t, {installed: {reason: 'update', previousVersion: '999.0'}}), /a downgrade gives no runtime.onInstalled/);
        assert.throws(() => launch(t, {installed: {reason: 'update', previousVersion: `${ADDON_VERSION}.1`}}), /a downgrade/);
        assert.deepEqual(await heardAtStart({installed: {reason: 'update', previousVersion: `${ADDON_VERSION}.0`}}), [{reason: 'update', previousVersion: `${ADDON_VERSION}.0`, temporary: false}]);
        assert.deepEqual(await heardAtStart({installed: {reason: 'update', previousVersion: '5.10'}}), [{reason: 'update', previousVersion: '5.10', temporary: false}]);
        assert.throws(() => launch(t, {installed: {reason: 'update', previousVersion: `${ADDON_VERSION}a1`}}), {name: 'NotModeledError'});
        assert.throws(() => launch(t, {installed: {reason: 'browser_update'}}), /Invalid value of "installed"/);
        assert.throws(() => launch(t, {installed: {reason: 'install', previousVersion: '1.0'}}), /Invalid value of "installed"/);
    });

    test('runtime.reload: the pages close before the background, storage.session is emptied, the next background gets onInstalled (BEHAVIOR-LIFECYCLE.md §1, §9, §10)', async t => {
        const profile = launch(t, {temporary: true, storage: {local: {kept: 1}, session: {gone: 1}}});
        const {addon} = profile;
        const background = addon.background();
        const page = addon.open('/options/options.html');
        const log = [];

        background.self.addEventListener('unload', () => log.push('the background unloads'));
        page.self.addEventListener('unload', () => log.push('the page unloads'));
        background.browser.alarms.create('gone', {delayInMinutes: 1});

        assert.equal(background.browser.runtime.reload(), undefined);
        assert.equal(background.closed, false);

        await profile.settled();

        assert.deepEqual(log, ['the page unloads', 'the background unloads']);
        assert.equal(page.closed && background.closed, true);

        const next = addon.background();

        next.browser.runtime.onInstalled.addListener(details => log.push(details));
        next.browser.alarms.onAlarm.addListener(alarm => log.push(`the alarm ${alarm.name}`));
        await profile.wait({minutes: 2});

        assert.deepEqual(log.at(-1), {reason: 'update', previousVersion: ADDON_VERSION, temporary: true});
        assert.deepEqual(await next.browser.storage.session.get(), {});
        assert.deepEqual(await next.browser.storage.local.get(), {kept: 1});
        assert.deepEqual(await next.browser.alarms.getAll(), []);
    });

    test('runtime.reload of an installed add-on: its next background gets no runtime.onInstalled (BEHAVIOR-LIFECYCLE.md §1; the Firefox sources, XPIDatabase.sys.mjs)', async t => {
        const profile = launch(t, {storage: {session: {gone: 1}}});
        const heard = [];

        profile.addon.background().browser.runtime.reload();
        await profile.settled();

        const next = profile.addon.background();

        next.browser.runtime.onInstalled.addListener(details => heard.push(details));
        await profile.settled();

        assert.deepEqual(heard, []);
        assert.deepEqual(await next.browser.storage.session.get(), {});
    });

    test('profile.restart: every window closes for the add-on and a storage write started from that lands; the windows come back under new ids (BEHAVIOR-LIFECYCLE.md §1, §8; BEHAVIOR-OPENER.md §8; BEHAVIOR-TABGROUPS.md §6; BEHAVIOR-CREATE-TABS.md §58)', async t => {
        const scene = buildScene(t, ['x*', 'p', 'c1', 'c2', 'c3(h)'], {others: [['w*', 'v']], storage: {session: {gone: 1}}});
        const {profile, browser, id} = scene;
        const events = watchStrip(scene, ['tabs.onRemoved', 'windows.onRemoved']);
        const oldIds = ['x', 'p', 'c1', 'c2', 'c3', 'w', 'v'].map(id);

        await browser.tabs.update(id('c1'), {openerTabId: id('p')});
        await browser.tabs.update(id('c2'), {openerTabId: id('c1')});
        await browser.sessions.setTabValue(id('c2'), 'groupId', 7);
        await browser.sessions.setWindowValue(scene.windowId, 'groupId', 7);
        await browser.tabs.update(id('p'), {active: true});
        await browser.tabs.update(id('x'), {active: true});
        await scene.group(['c1', 'c2'], {title: 'first', color: 'red'});
        browser.alarms.create('gone', {delayInMinutes: 1});

        const [group] = await browser.tabGroups.query({});
        const stampOfP = (await browser.tabs.get(id('p'))).lastAccessed;

        // the path of tabsToRestore: the close events feed a list, windows.onRemoved reads the storage and writes the merge back
        browser.windows.onRemoved.addListener(async windowId => {
            const {closed = []} = await browser.storage.local.get('closed');

            await browser.storage.local.set({closed: [...closed, windowId]});
        });

        await profile.wait({seconds: 5});
        events.take();
        await profile.restart();

        assert.deepEqual(events.take(), [
            'tabs.onRemoved  x  isWindowClosing:true',
            'tabs.onRemoved  p  isWindowClosing:true',
            'tabs.onRemoved  c1  isWindowClosing:true',
            'tabs.onRemoved  c2  isWindowClosing:true',
            'tabs.onRemoved  c3  isWindowClosing:true',
            'windows.onRemoved  closed',
            'tabs.onRemoved  w  isWindowClosing:true',
            'tabs.onRemoved  v  isWindowClosing:true',
            'windows.onRemoved  closed',
        ]);
        assert.equal(scene.background.closed, true);

        const next = profile.addon.background();
        const heard = [];

        next.browser.runtime.onInstalled.addListener(details => heard.push(details));
        next.browser.alarms.onAlarm.addListener(alarm => heard.push(alarm.name));
        await profile.wait({minutes: 2});

        const windows = await next.browser.windows.getAll({populate: true});
        const [first, second] = windows.map(win => win.tabs);
        const [restoredGroup] = await next.browser.tabGroups.query({});

        assert.deepEqual(heard, []);
        assert.deepEqual((await next.browser.storage.local.get('closed')).closed, scene.windowIds);
        assert.deepEqual(await next.browser.storage.session.get(), {});
        assert.deepEqual(windows.map(win => [win.focused, scene.windowIds.includes(win.id)]), [[true, false], [false, false]]);
        assert.deepEqual(first.map(tab => `${tab.url}${tab.active ? '*' : ''}${tab.hidden ? '(h)' : ''}${tab.discarded ? ' discarded' : ''}`), [
            `${first[0].url}*`,
            `${first[1].url} discarded`,
            `${first[2].url} discarded`,
            `${first[3].url} discarded`,
            `${first[4].url}(h) discarded`,
        ]);
        assert.deepEqual(second.map(tab => [tab.active, tab.discarded]), [[true, false], [false, true]]);
        assert.deepEqual(['x', 'p', 'c1', 'c2', 'c3', 'w', 'v'].map(profile.tab), [...first, ...second].map(tab => tab.id));
        assert.equal([...first, ...second].some(tab => oldIds.includes(tab.id) || 'openerTabId' in tab), false);
        assert.equal(first[1].lastAccessed, stampOfP);
        assert.equal(await next.browser.sessions.getTabValue(profile.tab('c2'), 'groupId'), 7);
        assert.equal(await next.browser.sessions.getWindowValue(windows[0].id, 'groupId'), 7);
        assert.deepEqual([restoredGroup.title, restoredGroup.color, restoredGroup.id === group.id], ['first', 'red', false]);
        assert.deepEqual(first.map(tab => tab.groupId === restoredGroup.id), [false, false, true, true, false]);

        // a temporary add-on is gone at a restart
        await assert.rejects(launch(t, {temporary: true}).restart(), /does not live through a restart/);
    });

    test('the storages over a restart of the browser and over a disable and an enable of the add-on (BEHAVIOR-LIFECYCLE.md §3, §1)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}, sync: {b: 2}, session: {c: 3}}, localStorage: {d: '4'}});
        const {addon} = profile;

        // what the next background reads, and what its start tells it: runtime.onStartup at a start of the browser alone
        // (BEHAVIOR-CREATE-TABS.md §55; MDN)
        async function kept() {
            const {browser, localStorage} = addon.background();
            const heard = [];

            browser.runtime.onInstalled.addListener(details => heard.push(details));
            browser.runtime.onStartup.addListener(() => heard.push('onStartup'));
            await profile.settled();

            return [await browser.storage.local.get(), await browser.storage.sync.get(), await browser.storage.session.get(), localStorage.d, heard];
        }

        assert.deepEqual(await kept(), [{a: 1}, {b: 2}, {c: 3}, '4', ['onStartup']]);
        await profile.restart();
        assert.deepEqual(await kept(), [{a: 1}, {b: 2}, {}, '4', ['onStartup']]);

        const background = addon.contexts.at(-1);

        await background.browser.storage.session.set({c: 3});
        await addon.disable();

        assert.equal(background.closed, true);
        assert.throws(() => addon.background(), /the add-on is disabled/);
        addon.enable();
        assert.deepEqual(await kept(), [{a: 1}, {b: 2}, {}, '4', []]);
        assert.throws(() => addon.enable(), /enabled already/);
    });

    test('a disabled add-on opens no page: a click on its button and the shortcut of its sidebar throw', async t => {
        const profile = launch(t);

        await profile.addon.disable();

        assert.throws(() => profile.user.clickButton(), /the add-on is disabled/);
        assert.throws(() => profile.user.pressCommand('_execute_sidebar_action'), /the add-on is disabled/);
    });

    test('the tabs the add-on hid are shown when it is disabled, and when it reloads as an installed add-on; a temporary one keeps them hidden (the Firefox sources: ext-tabs.js, onDisable; XPIDatabase.sys.mjs, reload)', async t => {
        const hiddenOf = async profile => (await profile.addon.background().browser.tabs.query({})).map(tab => tab.hidden);
        const windows = [{tabs: [{name: 'a'}, {name: 'h', hidden: true}]}];
        const installed = launch(t, {windows});
        const temporary = launch(t, {windows, temporary: true});

        installed.addon.background();
        await installed.addon.disable();
        installed.addon.enable();
        assert.deepEqual(await hiddenOf(installed), [false, false]);

        const background = installed.addon.contexts.at(-1);

        await background.browser.tabs.hide(installed.tab('h'));
        await installed.addon.reload();
        assert.deepEqual(await hiddenOf(installed), [false, false]);

        temporary.addon.background();
        await temporary.addon.reload();
        assert.deepEqual(await hiddenOf(temporary), [false, true]);
    });

    test('runtime.getBackgroundPage gives the window of the background (MDN); where runtime.openOptionsPage opens its tab is not modeled', async t => {
        const profile = launch(t);
        const {addon} = profile;
        const background = addon.background();
        const popup = addon.open('/popup/popup.html');

        background.self.marker = {};

        assert.equal((await popup.browser.runtime.getBackgroundPage()).marker, background.self.marker);
        throwsNotModeled(profile, () => popup.browser.runtime.openOptionsPage(), /runtime\.openOptionsPage/);

        background.close();

        throwsNotModeled(profile, () => popup.browser.runtime.getBackgroundPage(), /no background is open/);
    });

    test('the time zone of the process is UTC: a date of the add-on does not depend on the machine', t => {
        const background = launch(t).addon.background();

        assert.equal(new background.Date(2026, 0, 1, 12).toISOString(), '2026-01-01T12:00:00.000Z');
        assert.equal(new Date().getTimezoneOffset(), 0);
    });

    test('runtime.onMessage, the cases of R39.02 and R39.08: the race of the answers, the error of a listener (BEHAVIOR-LISTENERS.md §3, §4, §10)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const later = (answer, value) => background.setTimeout(() => answer(value), 500);
        const thrown = [];
        const windowErrors = [];
        const called = [];

        function fail(text) {
            thrown.push(new Error(text));

            throw thrown.at(-1);
        }

        // what the listeners L1, L2, L3 of the background do in a case; a listener without an entry returns undefined
        const cases = {
            'sync-vs-promise': [(message, sender, sendResponse) => void sendResponse('L1'), () => Promise.resolve('L2')],
            'promise-vs-throw': [() => Promise.resolve('L1'), () => fail('L2 throws')],
            'true-vs-promise': [(message, sender, sendResponse) => Boolean(later(sendResponse, 'L1')), () => Promise.resolve('L2')],
            'promise-order': [() => new Promise(resolve => later(resolve, 'L1')), () => Promise.resolve('L2')],
            'undefined-promise': [() => Promise.resolve(undefined), () => new Promise(resolve => later(resolve, 'L2'))],
            'no-answer': [() => 'a string', () => ({an: 'object'}), () => false],
            'true-only': [(message, sender, sendResponse) => Boolean(later(sendResponse, 'L1'))],
            'throw-only': [() => fail('L1 throws')],
            'reject-only': [() => Promise.reject(new Error('L1 rejects'))],
            'promise-vs-sync': [() => Promise.resolve('L1'), (message, sender, sendResponse) => void sendResponse('L2')],
            'mutate': [message => void (message.touched = 'L1'), message => Promise.resolve(message.touched ?? 'nothing')],
        };

        const recorded = {
            'sync-vs-promise': {answer: 'L1'},
            'promise-vs-throw': {error: 'L2 throws'},
            'true-vs-promise': {answer: 'L2'},
            'promise-order': {answer: 'L2'},
            'undefined-promise': {answer: undefined},
            'no-answer': {answer: undefined},
            'true-only': {answer: 'L1'},
            'throw-only': {error: 'L1 throws'},
            'reject-only': {error: 'L1 rejects'},
            'promise-vs-sync': {answer: 'L2'},
            'mutate': {answer: 'L1'},
        };

        for (const index of [0, 1, 2]) {
            background.browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
                called.push(`L${index + 1}`);

                return cases[message.ask][index]?.(message, sender, sendResponse);
            });
        }

        background.self.addEventListener('error', event => {
            windowErrors.push(event);
            event.preventDefault();
        });

        for (const ask of Object.keys(cases)) {
            const sent = profile.time;
            const outcome = await page.browser.runtime.sendMessage({ask}).then(answer => ({answer}), error => ({error: error.message}));

            assert.deepEqual(outcome, recorded[ask], ask);
            assert.deepEqual(called.splice(0), ['L1', 'L2', 'L3'], ask);
            assert.equal(profile.time - sent >= 500, ask === 'true-only', ask);

            await profile.settled();
        }

        // a throw of a listener is an error event of the window with a copy of the error, a rejection is nothing (§4)
        assert.deepEqual(windowErrors.map(event => event.message), ['Error: L2 throws', 'Error: L1 throws']);
        assert.deepEqual(windowErrors.map(event => event.error.message), ['L2 throws', 'L1 throws']);
        assert.equal(windowErrors.some(event => thrown.includes(event.error)), false);
    });

    test('the sender of a message and of a port is the page that sent it (BEHAVIOR-CREATE-TABS.md §56)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html?tab=page');
        const popup = profile.addon.open('/popup/popup.html');
        const senders = [];
        const origin = `moz-extension://${profile.addon.uuid}`;
        const tab = await page.browser.tabs.getCurrent();
        const sender = {
            id: ADDON_ID,
            url: `${origin}/options/options.html?tab=page`,
            origin,
            envType: 'addon_child',
            tab,
            frameId: 0,
            windowId: tab.windowId,
        };

        background.browser.runtime.onMessage.addListener((message, messageSender) => {
            senders.push(messageSender);
        });
        background.browser.runtime.onConnect.addListener(port => senders.push(port.sender, port.name));
        page.browser.runtime.onMessage.addListener((message, messageSender) => {
            senders.push(messageSender);
        });

        await page.browser.runtime.sendMessage({});

        assert.equal(page.browser.runtime.connect({name: 'a name'}).sender, undefined);

        await profile.settled();

        assert.deepEqual(senders.splice(0), [sender, sender, 'a name']);

        // the popup lives in a window and in no tab, the background in neither (the Firefox sources, getSender)
        await popup.browser.runtime.sendMessage({});
        popup.close();
        await background.browser.runtime.sendMessage({});

        assert.deepEqual(senders, [
            {id: ADDON_ID, url: `${origin}/popup/popup.html`, origin, envType: 'addon_child', windowId: tab.windowId},
            {id: ADDON_ID, url: `${origin}/popup/popup.html`, origin, envType: 'addon_child', windowId: tab.windowId},
            {id: ADDON_ID, url: `${origin}/_generated_background_page.html`, origin, envType: 'addon_child'},
        ]);
    });

    test('a port and the end that is late to listen: R38.01-R38.04 (BEHAVIOR-CREATE-TABS.md §63)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const ports = new Map;
        const arrivals = new Map; // the name of a port → what resolves once the background has the port
        const arrivalOf = name => new Promise(resolve => arrivals.set(name, resolve));
        const log = [];
        const attempt = (title, port, message) => {
            try {
                port.postMessage(message);
                log.push(`${title}: ok`);
            } catch (error) {
                log.push(`${title}: throws: ${error.message}`);
            }
        };

        // the background gets the port and attaches its listeners 500 ms later
        function listenLate() {
            background.browser.runtime.onConnect.addListener(port => {
                log.push(`runtime.onConnect ${port.name}, port.error: ${port.error}`);
                ports.set(port.name, port);
                arrivals.get(port.name)?.();

                background.setTimeout(() => {
                    port.onMessage.addListener(message => log.push(`port.onMessage ${port.name}: ${JSON.stringify(message)}`));
                    port.onDisconnect.addListener(() => log.push(`port.onDisconnect ${port.name}, port.error: ${port.error}`));
                }, 500);
            });
        }

        // R38.04: nobody listens to runtime.onConnect
        {
            const page = profile.addon.open('/options/options.html');
            const port = page.browser.runtime.connect({name: 'unheard'});
            const connected = profile.time;

            port.onDisconnect.addListener(() => log.push(`page: port.onDisconnect - ${profile.time - connected} ms after the connect, port.error: ${port.error.message}`));
            attempt('page: port.postMessage right after the connect', port, {});
            await profile.wait(1000);
            attempt('page: port.postMessage later', port, {});

            assert.deepEqual(log.splice(0), [
                'page: port.postMessage right after the connect: ok',
                'page: port.onDisconnect - 2 ms after the connect, port.error: Could not establish connection. Receiving end does not exist.',
                'page: port.postMessage later: throws: Attempt to postMessage on disconnected port',
            ]);
        }

        listenLate();

        // R38.01: nothing queues a message
        {
            const page = profile.addon.open('/popup/popup.html');
            const port = page.browser.runtime.connect({name: 'page'});

            for (const n of [1, 2, 3]) {
                attempt(`page: port.postMessage n=${n} right after the connect`, port, {n});
            }

            await profile.wait(600);
            attempt('page: port.postMessage n=4', port, {n: 4});
            await profile.settled();

            assert.deepEqual(log.splice(0), [
                'page: port.postMessage n=1 right after the connect: ok',
                'page: port.postMessage n=2 right after the connect: ok',
                'page: port.postMessage n=3 right after the connect: ok',
                'runtime.onConnect page, port.error: null',
                'page: port.postMessage n=4: ok',
                'port.onMessage page: {"n":4}',
            ]);
        }

        // R38.02 and R38.03: before the listener and after it, a disconnect right after the connect and a page closed once the
        // background has its port
        for (const [title, leave] of [['disconnected', (page, port) => port.disconnect()], ['closed', (page, port, arrival) => arrival.then(() => page.close())]]) {
            const early = profile.addon.open('/manage/manage.html');

            await leave(early, early.browser.runtime.connect({name: 'early'}), arrivalOf('early'));
            await profile.wait(600);
            attempt('port.postMessage early', ports.get('early'), {});

            const late = profile.addon.open('/manage/manage.html');
            const latePort = late.browser.runtime.connect({name: 'late'});

            await profile.wait(600);
            attempt('port.postMessage late', ports.get('late'), {});
            await leave(late, latePort, Promise.resolve());
            await profile.settled();
            attempt('port.postMessage late', ports.get('late'), {});

            assert.deepEqual(log.splice(0), [
                'runtime.onConnect early, port.error: null',
                'port.postMessage early: throws: Attempt to postMessage on disconnected port',
                'runtime.onConnect late, port.error: null',
                'port.postMessage late: ok',
                'port.onDisconnect late, port.error: null',
                'port.postMessage late: throws: Attempt to postMessage on disconnected port',
            ], title);
        }
    });

    test('a port carries messages both ways, and the end that disconnects hears nothing (MDN)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const log = [];

        background.browser.runtime.onConnect.addListener(port => {
            port.onMessage.addListener((message, messagePort) => {
                log.push(`the background: ${message.text}, the second argument is the port: ${messagePort === port}`);
                port.postMessage({text: 'pong'});
            });
            port.onDisconnect.addListener(() => log.push('the background: disconnected'));
        });

        const port = page.browser.runtime.connect();
        const message = {text: 'ping'};

        port.onMessage.addListener(answer => log.push(`the page: ${answer.text}`));
        port.onDisconnect.addListener(() => log.push('the page: disconnected'));
        await profile.settled();

        port.postMessage(message);
        message.text = 'changed after the call';
        await profile.settled();

        port.disconnect();
        await profile.settled();

        assert.deepEqual(log, ['the background: ping, the second argument is the port: true', 'the page: pong', 'the background: disconnected']);
        assert.throws(() => port.postMessage({}), /Attempt to postMessage on disconnected port/);
    });

    test('management: the list, an extension switched off and on, removed and installed again (BEHAVIOR-CREATE-TABS.md §36, §43, §44, §48, §49, §57)', async t => {
        const OTHER_ID = 'other@example.com';
        const profile = launch(t, {temporary: true, extensions: [{id: OTHER_ID, name: 'Other'}, {id: 'disabled@example.com', name: 'Disabled', enabled: false}]});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const {management} = background.browser;
        const log = [];
        const shown = info => info ? `enabled:${info.enabled} installType:${info.installType} hostPermissions: ${info.hostPermissions?.join() ?? 'absent'}` : 'not in the list';
        const other = async browser => shown((await browser.management.getAll()).find(info => info.id === OTHER_ID));

        // every context reads the list right at the event
        for (const [title, {browser}] of Object.entries({background, page})) {
            for (const event of ['onDisabled', 'onEnabled', 'onUninstalled', 'onInstalled']) {
                browser.management[event].addListener(async info => {
                    log.push(`${title}: ${event} of ${info.id}, type ${info.type} - at the event: ${await other(browser).catch(error => `getAll rejected - ${error.message}`)}`);
                });
            }
        }

        const origin = `moz-extension://${profile.addon.uuid}/*`;
        const otherOrigin = 'moz-extension://00000000-0000-4000-8000-000000000002/*';

        assert.deepEqual((await management.getAll()).map(shown), [
            `enabled:true installType:development hostPermissions: ${origin}`,
            `enabled:true installType:normal hostPermissions: ${otherOrigin}`,
            'enabled:false installType:normal hostPermissions: absent',
        ]);
        assert.equal((await management.getSelf()).id, ADDON_ID);
        assert.equal((await management.get(OTHER_ID)).name, 'Other');

        // what both contexts logged for the action of the user, whichever got the event first
        async function logOf(act) {
            act();
            await profile.settled();

            return log.splice(0).sort();
        }

        const atEvent = (event, read) => ['background', 'page'].map(title => `${title}: ${event} of ${OTHER_ID}, type extension - at the event: ${read}`);

        assert.deepEqual(await logOf(() => profile.user.disableExtension(OTHER_ID)), atEvent('onDisabled', 'enabled:false installType:normal hostPermissions: absent'));
        assert.deepEqual(await logOf(() => profile.user.enableExtension(OTHER_ID)), atEvent('onEnabled', `enabled:true installType:normal hostPermissions: ${otherOrigin}`));
        assert.deepEqual(await logOf(() => profile.user.removeExtension(OTHER_ID)), atEvent('onUninstalled', 'not in the list'));
        assert.deepEqual(await logOf(() => profile.user.installExtension({id: OTHER_ID, name: 'Other'})), atEvent('onInstalled', 'getAll rejected - An unexpected error occurred'));

        throwsNotModeled(profile, () => management.getAll(), /after an install/);

        await profile.wait(50);

        assert.notEqual(await other(background.browser), `enabled:true installType:normal hostPermissions: ${otherOrigin}`);
        assert.match(await other(background.browser), /^enabled:true installType:normal hostPermissions: moz-extension:/);
        throwsNotModeled(profile, () => management.get('absent@example.com'), /an extension that is not installed/);
        assert.throws(() => profile.user.disableExtension('absent@example.com'), /not an extension of the profile/);
    });

    test('a message to another extension: its answer, an extension that listens to nothing, one that is disabled', async t => {
        const OTHER_ID = 'other@example.com';
        const profile = launch(t, {extensions: [{id: OTHER_ID}]});
        const {browser} = profile.addon.background();
        const heard = [];

        await assert.rejects(browser.runtime.sendMessage(OTHER_ID, {action: 'get-backup'}), {message: NO_RECEIVER});

        // a prop of the test: what the other extension answers
        profile.extension(OTHER_ID).onMessage((message, sender) => {
            heard.push({message, sender: sender.id});

            return {ok: true};
        });

        assert.deepEqual(await browser.runtime.sendMessage(OTHER_ID, {action: 'get-backup'}), {ok: true});
        assert.deepEqual(heard, [{message: {action: 'get-backup'}, sender: ADDON_ID}]);

        // the handler of the other extension throws a thing that is no error
        profile.extension(OTHER_ID).onMessage(() => {
            throw 'a string';
        });

        await assert.rejects(browser.runtime.sendMessage(OTHER_ID, {action: 'get-backup'}), {message: 'An unexpected error occurred'});

        profile.user.disableExtension(OTHER_ID);

        await assert.rejects(browser.runtime.sendMessage(OTHER_ID, {action: 'get-backup'}), {message: NO_RECEIVER});
        await assert.rejects(browser.runtime.sendMessage('absent@example.com', {action: 'get-backup'}), {message: NO_RECEIVER});
        assert.throws(() => profile.extension(OTHER_ID).sendMessage({}), /is disabled/);

        // an empty object in the second place is the options of the call
        throwsNotModeled(profile, () => browser.runtime.sendMessage(OTHER_ID, {}), /the arguments are not \(message\) or \(extensionId, message\)/);
    });

    test('what cannot be copied on the way of a message: the answer rejects the call, the thrown thing is recorded', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const answers = {
            'an answer with a function': () => Promise.resolve({run() {}}),
            'a thrown thing with a function': () => {
                throw {run() {}};
            },
            'a rejection with nothing': () => Promise.reject(),
        };
        const called = [];

        background.browser.runtime.onMessage.addListener(message => answers[message.ask]());
        background.browser.runtime.onMessage.addListener(() => void called.push('the second listener'));
        background.self.addEventListener('error', event => event.preventDefault());

        await assert.rejects(page.browser.runtime.sendMessage({ask: 'an answer with a function'}), {name: 'DataCloneError'});
        await assert.rejects(page.browser.runtime.sendMessage({ask: 'a thrown thing with a function'}), {message: 'An unexpected error occurred'});
        await assert.rejects(page.browser.runtime.sendMessage({ask: 'a rejection with nothing'}), {message: 'An unexpected error occurred'});

        assert.equal(called.length, 3);
        assert.match(profile.notModeled.pop().message, /the copy of a thrown thing that cannot be cloned/);
    });

    test('a rejected promise of a listener of a port is nothing; one of several receivers of a port that leaves is not modeled', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const options = profile.addon.open('/options/options.html');
        const popup = profile.addon.open('/popup/popup.html');
        const senders = [];

        for (const {browser} of [background, options]) {
            browser.runtime.onConnect.addListener(async port => {
                senders.push(port.sender);
                port.onMessage.addListener(() => Promise.reject(new Error('a listener of a port rejects')));

                throw new Error('a listener of runtime.onConnect rejects');
            });
        }

        const port = popup.browser.runtime.connect();

        port.postMessage({});
        await profile.settled();

        // the popup does not live in a tab: its sender has no frameId (the Firefox sources, getSender)
        assert.deepEqual(senders.map(sender => 'frameId' in sender), [false, false]);

        options.close();
        await profile.settled();

        assert.match(profile.notModeled.pop().message, /one of several receivers of a port disconnects/);
    });

    test('notifications, the log of R43.01: the ids, onShown against the resolve, what getAll() keeps, buttons (BEHAVIOR-NOTIFICATIONS.md §1, §2)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {notifications} = background.browser;
        const log = logNotifications(profile, background);
        const kept = {appIconMaskUrl: null, contextMessage: null, eventTime: null, iconUrl: 'icons/icon.svg', imageUrl: null, isClickable: null, items: null, message: 'a message', priority: null, progress: null, title: 'a title', type: 'basic'};

        async function create(...args) {
            await log.call('create()', notifications.create(...args));
            await profile.settled();

            return log.take();
        }

        // with an icon the resolve comes first, without one notifications.onShown does
        assert.deepEqual(await create(NOTIFICATION), ['create() resolved "0"', 'notifications.onShown "0"']);
        assert.deepEqual(await create('', NOTIFICATION), ['create() resolved "1"', 'notifications.onShown "1"']);
        assert.deepEqual(await create('named', NOTIFICATION), ['create() resolved "named"', 'notifications.onShown "named"']);
        assert.deepEqual(await create('no-icon', {type: 'basic', title: 'a title', message: 'a message'}), ['notifications.onShown "no-icon"', 'create() resolved "no-icon"']);

        // buttons are refused at the call, nothing is listed for them
        assert.throws(() => notifications.create('with-buttons', {...NOTIFICATION, buttons: [{title: 'a button'}]}), {message: 'Type error for parameter options (Property "buttons" is unsupported by Firefox) for notifications.create.'});

        const all = await notifications.getAll();

        assert.deepEqual(Object.keys(all), ['0', '1', 'named', 'no-icon']);
        assert.deepEqual(Object.entries(all.named), Object.entries(kept));
        assert.deepEqual(all['no-icon'], {...kept, iconUrl: null});

        // what the facts were not measured with
        throwsSchemaError(() => notifications.create({title: 'a title', message: 'a message'}), 'Type error for parameter options (Property "type" is required) for notifications.create.');
        throwsSchemaError(() => notifications.create({...NOTIFICATION, type: 'toast'}), 'Type error for parameter options (Error processing type: Invalid enumeration value "toast") for notifications.create.');
        throwsSchemaError(() => notifications.create(5, NOTIFICATION), 'Incorrect argument types for notifications.create.');
        throwsNotModeled(profile, () => notifications.create({...NOTIFICATION, priority: 2}), /the priority of the arguments/);
        throwsSchemaError(() => notifications.create({type: 'basic', message: 'a message', buttons: []}), 'Type error for parameter options (Property "title" is required) for notifications.create.');
        throwsSchemaError(() => notifications.clear(5), 'Incorrect argument types for notifications.clear.');
        throwsNotModeled(profile, () => notifications.onButtonClicked.addListener(() => {}), /"notifications\.onButtonClicked" is not modeled\./);

        // an empty address is no icon; a notification made again under its id is listed last (the Firefox sources)
        assert.deepEqual(await create('empty-icon', {...NOTIFICATION, iconUrl: ''}), ['notifications.onShown "empty-icon"', 'create() resolved "empty-icon"']);

        await notifications.create('named', NOTIFICATION);

        assert.deepEqual(Object.keys(await notifications.getAll()), ['0', '1', 'no-icon', 'empty-icon', 'named']);
    });

    test('notifications, the logs of R43.02 and R43.05: a clear of a shown alert and of one that is not shown yet (BEHAVIOR-NOTIFICATIONS.md §3, §4)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {notifications} = background.browser;
        const log = logNotifications(profile, background);

        // R43.02: the end of a shown alert is told before the resolve
        await log.show('cleared');
        await log.call('clear()', notifications.clear('cleared'));
        await log.readings();

        assert.deepEqual(log.take(), [
            'notifications.onClosed "cleared", true',
            'clear() resolved true',
            'getAll() at the resolve: nothing',
            'getAll() after quiet: nothing',
            'getAll() 2000 ms later: nothing',
        ]);

        await log.call('clear()', notifications.clear('cleared'));
        await profile.settled();

        assert.deepEqual(log.take(), ['clear() resolved false']);

        // R43.05: the end of an alert that is not shown yet is told after the resolve, and the alert never comes up
        await log.call('create()', notifications.create('early', NOTIFICATION));
        await log.call('clear()', notifications.clear('early'));
        await log.readings();

        assert.deepEqual(log.take(), [
            'create() resolved "early"',
            'clear() resolved true',
            'notifications.onClosed "early", true',
            'getAll() at the resolve: nothing',
            'getAll() after quiet: nothing',
            'getAll() 2000 ms later: nothing',
        ]);
        assert.throws(() => profile.user.clickNotification('early'), /is not a notification whose alert is shown/);
    });

    test('notifications, the logs of R43.03, R43.06, R43.04 and R43.07: two alerts under one id (BEHAVIOR-NOTIFICATIONS.md §5, §6, §7)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {notifications} = background.browser;
        const log = logNotifications(profile, background);

        // R43.03: clear, then create right at its resolve, the first alert shown
        await log.show('again');
        await log.call('clear()', notifications.clear('again'));
        await log.call('create()', notifications.create('again', NOTIFICATION));
        await log.readings();

        assert.deepEqual(log.take(), [
            'notifications.onClosed "again", true',
            'clear() resolved true',
            'create() resolved "again"',
            'getAll() at the resolve: again',
            'notifications.onShown "again"',
            'getAll() after quiet: again',
            'getAll() 2000 ms later: again',
        ]);

        // R43.06: create, clear, create back to back: the first alert is never shown
        await log.call('create()', notifications.create('twice', NOTIFICATION));
        await log.call('clear()', notifications.clear('twice'));
        await log.call('create()', notifications.create('twice', NOTIFICATION));
        await log.readings();

        assert.deepEqual(log.take(), [
            'create() resolved "twice"',
            'clear() resolved true',
            'notifications.onClosed "twice", true',
            'create() resolved "twice"',
            'getAll() at the resolve: again, twice',
            'notifications.onShown "twice"',
            'getAll() after quiet: again, twice',
            'getAll() 2000 ms later: again, twice',
        ]);

        // R43.04: a create over a shown notification ends the first alert before its resolve
        await log.show('replaced');
        await log.call('create()', notifications.create('replaced', NOTIFICATION));
        await log.readings();

        assert.deepEqual(log.take(), [
            'notifications.onClosed "replaced", true',
            'create() resolved "replaced"',
            'getAll() at the resolve: again, twice, replaced',
            'notifications.onShown "replaced"',
            'getAll() after quiet: again, twice, replaced',
            'getAll() 2000 ms later: again, twice, replaced',
        ]);

        // R43.07: a create over a notification that is not shown yet: the end of the first alert takes the second
        // notification off the list, though its alert comes up
        await log.call('create()', notifications.create('doubled', NOTIFICATION));
        await log.call('create()', notifications.create('doubled', NOTIFICATION));
        await log.readings();

        assert.deepEqual(log.take(), [
            'create() resolved "doubled"',
            'create() resolved "doubled"',
            'getAll() at the resolve: again, twice, replaced, doubled',
            'notifications.onClosed "doubled", true',
            'notifications.onShown "doubled"',
            'getAll() after quiet: again, twice, replaced',
            'getAll() 2000 ms later: again, twice, replaced',
        ]);

        // the alert the browser does not list cannot be cleared, and what else can be done with it is not modeled
        assert.equal(await notifications.clear('doubled'), false);
        assert.throws(() => profile.user.clickNotification('doubled'), {name: 'NotModeledError'});
        throwsNotModeled(profile, () => notifications.create('doubled', NOTIFICATION), /is on the screen and is not listed/);
        throwsNotModeled(profile, () => notifications.create('again', {type: 'basic', title: 'a title', message: 'a message'}), /without an icon over one of the same id/);

        // that alert is of the system: it stays over a reload of the add-on, which clears the notifications it lists
        background.browser.runtime.reload();
        await profile.settled();

        const next = profile.addon.background().browser.notifications;
        const closed = [];

        assert.deepEqual(await next.getAll(), {});
        throwsNotModeled(profile, () => next.create('doubled', NOTIFICATION), /is on the screen and is not listed/);

        // R43.07, its end: the user removes that alert from the notification center, and its end is still told (§11)
        next.onClosed.addListener((...args) => closed.push(args));
        profile.user.closeNotification('doubled');
        await profile.settled();

        assert.deepEqual([closed, await next.getAll()], [[['doubled', true]], {}]);
        assert.equal(await next.create('doubled', NOTIFICATION), 'doubled');
    });

    test('notifications: a click on the alert and its removal from the notification center; on Linux the removal as well, on another os only the list is known (BEHAVIOR-NOTIFICATIONS.md §8, §9, §10, §12)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {notifications} = background.browser;
        const log = logNotifications(profile, background);

        // R43.08, R43.09: a click is told, then the end of the alert, and the notification leaves the list
        await log.show('clicked');
        profile.user.clickNotification('clicked');
        await profile.settled();
        await log.listed('after the click');

        assert.deepEqual(log.take(), ['notifications.onClicked "clicked"', 'notifications.onClosed "clicked", true', 'getAll() after the click: nothing']);
        assert.equal(await notifications.clear('clicked'), false);
        assert.throws(() => profile.user.clickNotification('clicked'), /is not a notification whose alert is shown/);

        // R43.10, R43.11: a banner that is closed or goes away tells nothing, so there is no gesture for it; the removal
        // from the notification center is the end of the alert
        await log.show('left');
        profile.user.closeNotification('left');
        await profile.settled();
        await log.listed('after the removal');

        assert.deepEqual(log.take(), ['notifications.onClosed "left", true', 'getAll() after the removal: nothing']);

        // the facts are those of Windows: on another os the list is kept, and what the system tells is not modeled, but for
        // the scene of R43.11 on Linux - the first alert of an id with an icon, and its removal from the notification center
        const linux = launch(t, {platform: 'linux'});
        const linuxBackground = linux.addon.background();
        const linuxNotifications = linuxBackground.browser.notifications;
        const heard = [];

        assert.equal(await linuxNotifications.create('listed', NOTIFICATION), 'listed');
        throwsNotModeled(linux, () => linuxNotifications.create('listed', NOTIFICATION), /listed already, on linux/);

        // the alert with an icon is shown a moment after the answer (§12): the click acts on an alert that is on the screen
        await linux.settled();
        linuxNotifications.onClicked.addListener(id => heard.push(`clicked ${id}`));
        linux.user.clickNotification('listed');
        await linux.settled();

        assert.deepEqual([heard, Object.keys(await linuxNotifications.getAll())], [['clicked listed'], ['listed']]);

        linuxNotifications.onClosed.addListener(() => {});
        linuxNotifications.onShown.addListener(() => {});
        linux.user.clickNotification('listed');

        assert.match(linux.notModeled.pop().message, /"notifications\.onClosed" is not modeled: whether the system tells it on linux/);

        assert.equal(await linuxNotifications.clear('listed'), true);
        assert.match(linux.notModeled.pop().message, /"notifications\.onClosed" is not modeled: whether the system tells it on linux/);

        // R43.11 on Linux (§12): the alert with an icon comes up after the answer, its removal from the notification center
        // tells its end, and the notification leaves the list; an alert without an icon is not measured there
        linuxNotifications.onShown.addListener(id => heard.push(`shown ${id}`));
        linuxNotifications.onClosed.addListener((id, byUser) => heard.push(`closed ${id} ${byUser}`));
        await linuxNotifications.create('again', NOTIFICATION).then(id => heard.push(`resolved ${id}`));
        await linux.settled();
        linux.user.closeNotification('again');
        await linux.settled();

        assert.deepEqual([heard.slice(-3), Object.keys(await linuxNotifications.getAll())], [['resolved again', 'shown again', 'closed again true'], []]);

        await linuxNotifications.create('no-icon', {type: 'basic', title: 'a title', message: 'a message'});

        assert.match(linux.notModeled.pop().message, /"notifications\.onShown" is not modeled: whether the system tells it on linux/);

        // on mac the removal is not measured
        const mac = launch(t, {platform: 'mac'});

        await mac.addon.background().browser.notifications.create('listed', NOTIFICATION);

        assert.throws(() => mac.user.closeNotification('listed'), {name: 'NotModeledError', message: /notification center on mac/});
    });

    test('commands.onCommand: the user presses a shortcut, the listeners run as handlers of user input (the Firefox sources, ext-commands.js)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const heard = [];

        browser.commands.onCommand.addListener((...args) => {
            heard.push(args);
            browser.permissions.request({permissions: ['bookmarks']}).then(isAllowed => heard.push(`the request made in the listener: ${isAllowed}`));
        });

        profile.user.pressCommand('add-note');
        await profile.settled();
        profile.user.answerPermissionRequest(true);
        await profile.settled();

        // the event carries the active tab of the window in focus
        const [[name, tab], answer] = heard;

        assert.deepEqual([name, tab.id, tab.active, answer], ['add-note', (await browser.tabs.query({active: true}))[0].id, true, 'the request made in the listener: true']);
        await assert.rejects(browser.permissions.request({permissions: ['nativeMessaging']}), /user input handler/);
        assert.throws(() => profile.user.pressCommand('no-such-command'), /not a command of the manifest/);
        assert.deepEqual(profile.notModeled, []);
    });

    test('browserAction and sidebarAction: a value is global or of a window, null resets it; the values end with the run of the add-on (the Firefox sources, ExtensionActions.sys.mjs)', async t => {
        const profile = launch(t, {windows: [{tabs: [{}]}, {tabs: [{}]}]});
        const {addon} = profile;
        const background = addon.background();
        const {browserAction, sidebarAction} = background.browser;
        const root = `moz-extension://${addon.uuid}/`;
        const titles = async () => [await browserAction.getTitle({}), await browserAction.getTitle({windowId: 1}), await browserAction.getTitle({windowId: 2})];

        // what the manifest gives
        assert.deepEqual(await titles(), [EXTENSION_NAME, EXTENSION_NAME, EXTENSION_NAME]);
        assert.equal(await browserAction.getPopup({}), `${root}popup/popup.html`);
        assert.equal(await browserAction.getBadgeText({}), '');
        assert.deepEqual(await browserAction.getBadgeBackgroundColor({}), [217, 0, 0, 255]);
        assert.equal(await browserAction.isEnabled(), true);
        assert.equal(await sidebarAction.getTitle({}), EXTENSION_NAME);
        assert.equal(await sidebarAction.getPanel({}), `${root}popup/popup.html#sidebar`);

        // a window shows the global value until it has one of its own
        assert.equal(await browserAction.setTitle({title: 'global'}), undefined);
        await browserAction.setTitle({title: 'of the window 1', windowId: 1});
        await browserAction.setTitle({title: 'global again'});

        assert.deepEqual(await titles(), ['global again', 'of the window 1', 'global again']);

        await browserAction.setTitle({title: null, windowId: 1});
        await browserAction.setTitle({title: ''});

        assert.deepEqual(await titles(), ['', '', '']);

        await browserAction.setTitle({title: null});

        assert.deepEqual(await titles(), [EXTENSION_NAME, EXTENSION_NAME, EXTENSION_NAME]);

        // an address is resolved against the page that calls; an empty one is no popup, and it resets the panel
        await browserAction.setPopup({popup: 'options/options.html', windowId: 1});
        await browserAction.setPopup({popup: ''});

        assert.deepEqual([await browserAction.getPopup({windowId: 1}), await browserAction.getPopup({windowId: 2})], [`${root}options/options.html`, '']);

        await addon.open('/options/options.html').browser.browserAction.setPopup({popup: 'options.html#about'});

        assert.equal(await browserAction.getPopup({}), `${root}options/options.html#about`);

        await browserAction.setPopup({popup: null});
        await sidebarAction.setPanel({panel: '/manage/manage.html', windowId: 1});
        await sidebarAction.setTitle({title: 'a sidebar'});

        assert.equal(await browserAction.getPopup({}), `${root}popup/popup.html`);
        assert.deepEqual([await sidebarAction.getPanel({windowId: 1}), await sidebarAction.getPanel({})], [`${root}manage/manage.html`, `${root}popup/popup.html#sidebar`]);

        await sidebarAction.setPanel({panel: '', windowId: 1});

        assert.equal(await sidebarAction.getPanel({windowId: 1}), `${root}popup/popup.html#sidebar`);
        assert.equal(await sidebarAction.getTitle({windowId: 1}), 'a sidebar');

        // the badge
        await browserAction.setBadgeText({text: '⭐', windowId: 1});
        await browserAction.setBadgeBackgroundColor({color: 'transparent'});
        await browserAction.setBadgeBackgroundColor({color: '#f80', windowId: 1});

        assert.deepEqual([await browserAction.getBadgeText({windowId: 1}), await browserAction.getBadgeText({})], ['⭐', '']);
        assert.deepEqual([await browserAction.getBadgeBackgroundColor({}), await browserAction.getBadgeBackgroundColor({windowId: 1})], [[0, 0, 0, 0], [255, 136, 0, 255]]);

        await browserAction.setBadgeBackgroundColor({color: [1, 2, 3, 4]});
        await browserAction.setBadgeBackgroundColor({color: null, windowId: 1});

        assert.deepEqual(await browserAction.getBadgeBackgroundColor({windowId: 1}), [1, 2, 3, 4]);

        // the button is enabled or not for every window at once
        await browserAction.disable();

        assert.deepEqual([await browserAction.isEnabled(), await browserAction.isEnabled({windowId: 1})], [false, false]);

        await browserAction.enable();
        await browserAction.setIcon({path: 'icons/icon.svg', windowId: 1});
        await sidebarAction.setIcon({path: 'icons/icon.svg'});

        assert.equal(await browserAction.isEnabled({}), true);

        await assert.rejects(browserAction.getTitle({tabId: 1, windowId: 1}), {message: 'Only one of tabId and windowId can be specified.', fileName: 'undefined'});
        await assert.rejects(browserAction.getTitle({windowId: 3}), {message: 'Invalid window ID: 3', fileName: 'undefined'});
        await assert.rejects(sidebarAction.setTitle({title: 'a title', tabId: 99}), {message: 'Invalid tab ID: 99', fileName: 'undefined'});
        throwsSchemaError(() => browserAction.getTitle(), 'Incorrect argument types for browserAction.getTitle.');
        throwsNotModeled(profile, () => browserAction.setPopup({popup: 'https://example.com/'}), /an address outside the add-on/);

        // an icon is a path inside the add-on or a data: address, as the icons of the groups are
        await browserAction.setIcon({path: {16: 'icons/icon.svg', 32: 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E'}, windowId: 1});
        throwsNotModeled(profile, () => browserAction.setIcon({path: 'https://example.com/icon.png'}), /not a path inside the add-on or a data: address/);
        throwsNotModeled(profile, () => browserAction.setBadgeBackgroundColor({color: 'red'}), /a color that is not an array, a hex color or transparent/);
        throwsNotModeled(profile, () => browserAction.onUserSettingsChanged.addListener(() => {}), /"browserAction\.onUserSettingsChanged" is not modeled\./);

        // a reload of the add-on: the values, the notifications and the menus are those of a start
        await browserAction.setTitle({title: 'before the reload'});
        await background.browser.notifications.create('shown', {type: 'basic', title: 'a title', message: 'a message'});
        await createMenu(background.browser, {id: 'an item', title: 'an item'});
        background.browser.runtime.reload();
        await profile.settled();

        const next = addon.background().browser;

        assert.equal(await next.browserAction.getTitle({}), EXTENSION_NAME);
        assert.deepEqual(await next.notifications.getAll(), {});
        assert.equal(await isMenuRegistered(next, 'an item'), false);
    });

    test('menus: a duplicate id is refused, the existing item is untouched (BEHAVIOR-MENUS.md §1)', async t => {
        const {browser} = launch(t).addon.background();

        assert.equal(await createMenu(browser, {id: 'dup', title: 'the first'}), 'dup');
        await assert.rejects(createMenu(browser, {id: 'dup', title: 'the second'}), {message: 'ID already exists: dup', fileName: 'undefined'});
        assert.equal(browser.runtime.lastError, null);
        assert.equal(await isMenuRegistered(browser, 'dup'), true);
    });

    test('menus: removing a parent removes its whole subtree (BEHAVIOR-MENUS.md §2)', async t => {
        const {browser} = launch(t).addon.background();
        const ids = ['parent', 'child1', 'child2', 'grandchild'];
        const registered = () => Promise.all(ids.map(id => isMenuRegistered(browser, id)));

        await createMenu(browser, {id: 'parent', title: 'parent'});
        await createMenu(browser, {id: 'child1', title: 'child1', parentId: 'parent'});
        await createMenu(browser, {id: 'child2', title: 'child2', parentId: 'parent'});
        await createMenu(browser, {id: 'grandchild', title: 'grandchild', parentId: 'child1'});

        assert.deepEqual(await registered(), [true, true, true, true]);
        assert.equal(await browser.menus.remove('parent'), undefined);
        assert.deepEqual(await registered(), [false, false, false, false]);
    });

    test('menus: remove and update of an unknown id fail with the same error (BEHAVIOR-MENUS.md §3)', async t => {
        const {browser} = launch(t).addon.background();

        await assert.rejects(browser.menus.remove('nope'), {message: 'Cannot find menu item with id nope', fileName: 'undefined'});
        await assert.rejects(browser.menus.update('nope', {title: 'a title'}), {message: 'Cannot find menu item with id nope', fileName: 'undefined'});
    });

    test('menus: removeAll clears everything and tolerates empty (BEHAVIOR-MENUS.md §4)', async t => {
        const {browser} = launch(t).addon.background();
        const ids = ['top1', 'top2', 'nested'];

        await createMenu(browser, {id: 'top1', title: 'top1'});
        await createMenu(browser, {id: 'top2', title: 'top2'});
        await createMenu(browser, {id: 'nested', title: 'nested', parentId: 'top1'});

        assert.equal(await browser.menus.removeAll(), undefined);
        assert.deepEqual(await Promise.all(ids.map(id => isMenuRegistered(browser, id))), [false, false, false]);
        assert.equal(await browser.menus.removeAll(), undefined);
    });

    test('menus: the bookmarks permission gates only the display, never the registration (BEHAVIOR-MENUS.md §5)', async t => {
        const profile = launch(t, {bookmarks: {toolbar_____: [{title: 'a bookmark', url: 'https://example.com/'}]}});
        const {browser} = profile.addon.background();
        const onBookmark = {bookmarkId: 'bookmark0001'};
        const clicked = [];

        // the menu of a bookmark is opened on no tab
        browser.menus.onClicked.addListener((info, tab) => clicked.push(`${info.menuItemId} on ${info.bookmarkId}${tab ? ', with a tab' : ''}`));

        // without the permission ever granted (R11.05)
        await createMenu(browser, {id: 'bm', title: 'an item of a bookmark', contexts: ['bookmark']});
        await browser.menus.update('bm', {title: 'updated'});
        await browser.menus.remove('bm');

        // grant, revoke, grant again (R11.06): the display is the menu the user can click an item of
        profile.user.grantPermission('bookmarks');
        await createMenu(browser, {id: 'bm-parent', title: 'the parent', contexts: ['bookmark']});
        await createMenu(browser, {id: 'bm-child', title: 'the child, with the contexts of its parent', parentId: 'bm-parent'});
        profile.user.clickMenu('bm-child', onBookmark, ['bookmark']);
        assert.throws(() => profile.user.clickMenu('bm-child', {bookmarkId: 'bookmark9999'}, ['bookmark']), /is not a bookmark of the profile/);
        profile.user.revokePermission('bookmarks');

        assert.throws(() => profile.user.clickMenu('bm-child', onBookmark, ['bookmark']), /shows no item without the bookmarks permission/);
        await assert.rejects(createMenu(browser, {id: 'bm-parent', title: 'the parent again', contexts: ['bookmark']}), {message: 'ID already exists: bm-parent'});
        await browser.menus.update('bm-parent', {title: 'updated while revoked'});
        await browser.menus.remove('bm-child');

        profile.user.grantPermission('bookmarks');
        profile.user.clickMenu('bm-parent', onBookmark, ['bookmark']);
        await profile.settled();

        await assert.rejects(createMenu(browser, {id: 'bm-parent', title: 'the parent again', contexts: ['bookmark']}), {message: 'ID already exists: bm-parent'});
        assert.deepEqual(clicked, ['bm-child on bookmark0001', 'bm-parent on bookmark0001']);
    });

    test('menus.onClicked: what a click carries, a checkbox and the radio groups, the hidden parent of the top items, the items a menu shows (the Firefox sources, ext-menus.js)', async t => {
        const pageUrl = 'https://example.org/';
        const profile = launch(t, {windows: [{tabs: [{name: 'page', url: pageUrl}, {name: 'other', url: pageUrl}]}]});
        const {browser} = profile.addon.background();
        const clicks = [];
        const tabs = []; // the id of the tab every click carried
        const plain = {viewType: 'tab', editable: false, pageUrl, modifiers: [], button: 0};
        const onLink = {pageUrl, linkText: 'a link', linkUrl: 'https://example.com/'};

        // a click in the menu of a page that lives in a tab, unless the contexts say what the menu is opened on
        async function click(id, info = {pageUrl}, contexts = [], tabId = null) {
            profile.user.clickMenu(id, info, contexts, tabId);
            await profile.settled();

            return clicks.pop();
        }

        browser.menus.onClicked.addListener((info, tab) => {
            clicks.push([info]);
            tabs.push(tab?.id);
        });

        assert.equal(browser.menus.create({title: 'an item without an id'}), 1);
        await createMenu(browser, {id: 'top', title: 'top'});
        await createMenu(browser, {id: 'check', title: 'check', type: 'checkbox', parentId: 'top'});
        await createMenu(browser, {id: 'radio1', title: 'radio1', type: 'radio', parentId: 'top', checked: true});
        await createMenu(browser, {id: 'radio2', title: 'radio2', type: 'radio', parentId: 'top'});
        await createMenu(browser, {id: 'between', title: 'between', parentId: 'top'});
        await createMenu(browser, {id: 'radio3', title: 'radio3', type: 'radio', parentId: 'top'});

        // the hidden item of the top ones is the first the browser made for the profile
        assert.deepEqual(await click(1), [{...plain, menuItemId: 1, parentMenuItemId: 0}]);

        // the keys of a click come in the order the browser puts them, whatever the order the test names them in
        const [onLinkClick] = await click('check', {modifiers: ['Ctrl'], button: 1, ...onLink, frameId: 0}, ['link']);

        assert.deepEqual(Object.entries(onLinkClick), Object.entries({
            menuItemId: 'check',
            parentMenuItemId: 'top',
            viewType: 'tab',
            frameId: 0,
            editable: false,
            linkText: 'a link',
            linkUrl: 'https://example.com/',
            pageUrl: 'https://example.org/',
            checked: true,
            wasChecked: false,
            modifiers: ['Ctrl'],
            button: 1,
        }));
        assert.deepEqual((await click('check'))[0].checked, false);

        // radio1 and radio2 are one group, radio3 after a plain item is another
        assert.deepEqual(await click('radio2'), [{...plain, menuItemId: 'radio2', parentMenuItemId: 'top', checked: true, wasChecked: false}]);
        assert.equal((await click('radio1'))[0].wasChecked, false);
        assert.equal((await click('radio3'))[0].wasChecked, false);
        assert.equal((await click('radio1'))[0].wasChecked, true);

        // what cannot be clicked
        await browser.menus.update('between', {visible: false});

        assert.throws(() => profile.user.clickMenu('top', {pageUrl}), /items under it/);
        assert.throws(() => profile.user.clickMenu('between', {pageUrl}), /is not shown/);
        assert.throws(() => profile.user.clickMenu('absent', {pageUrl}), /no such item/);
        assert.throws(() => profile.user.clickMenu('check', {pageUrl, menuItemId: 'check'}), /the rest the browser fills in/);
        assert.throws(() => profile.user.clickMenu('check'), /info\.pageUrl is a string in a menu opened on a page/);
        assert.throws(() => profile.user.clickMenu('check', {pageUrl}, ['page']), /none of them is a page/);
        assert.throws(() => profile.user.clickMenu('check', {bookmarkId: 'bookmark0001'}, ['bookmark']), /without the bookmarks permission/);

        // a parent that is not there, a parent under the item itself; the item of a refused create is not there
        await assert.rejects(browser.menus.update('top', {parentId: 'check'}), {message: 'MenuItem cannot be an ancestor (or self) of its new parent.'});
        await assert.rejects(browser.menus.update('check', {parentId: 'absent'}), {message: 'Cannot find menu item with id absent'});
        await assert.rejects(createMenu(browser, {id: 'orphan', title: 'orphan', parentId: 'absent'}), {message: 'Cannot find menu item with id absent'});
        assert.equal(await isMenuRegistered(browser, 'orphan'), false);

        // an update moves the item to the end of its new parent
        await browser.menus.update('check', {parentId: 1});

        assert.equal((await click('check'))[0].parentMenuItemId, 1);

        // after removeAll the browser makes another hidden item
        await browser.menus.removeAll();
        await createMenu(browser, {id: 'top', title: 'top'});

        assert.deepEqual(await click('top'), [{...plain, menuItemId: 'top', parentMenuItemId: 1}]);

        // a menu shows the items of its contexts: the page and the link show those of "all", the tab does not
        await createMenu(browser, {id: 'on-link', title: 'on a link', contexts: ['link']});
        await createMenu(browser, {id: 'on-tab', title: 'on a tab', contexts: ['tab']});
        await createMenu(browser, {id: 'in-sidebar', title: 'in the sidebar', viewTypes: ['sidebar']});
        await createMenu(browser, {id: 'with-patterns', title: 'with patterns', documentUrlPatterns: ['https://example.org/*']});

        assert.throws(() => profile.user.clickMenu('on-link', {pageUrl}), /is not shown in this menu/);
        assert.throws(() => profile.user.clickMenu('on-tab', onLink, ['link']), /is not shown in this menu/);
        assert.throws(() => profile.user.clickMenu('top', {pageUrl}, ['tab']), /is not shown in this menu/);
        assert.throws(() => profile.user.clickMenu('in-sidebar', {pageUrl}), /is not shown in this menu/);
        assert.throws(() => profile.user.clickMenu('with-patterns', {pageUrl}), {name: 'NotModeledError'});
        assert.equal((await click('on-link', onLink, ['link']))[0].menuItemId, 'on-link');
        tabs.length = 0;
        assert.equal((await click('in-sidebar', {pageUrl, viewType: 'sidebar'}))[0].viewType, 'sidebar');

        // the menus of a tab and of the button are of that thing alone and tell no view; the one of the button shows the
        // items of "all"
        assert.deepEqual(await click('on-tab', {pageUrl}, ['tab']), [{...plain, viewType: undefined, menuItemId: 'on-tab', parentMenuItemId: 1}]);
        assert.deepEqual(await click('on-tab', {pageUrl}, ['tab'], profile.tab('other')), [{...plain, viewType: undefined, menuItemId: 'on-tab', parentMenuItemId: 1}]);
        assert.deepEqual(await click('top', {pageUrl}, ['browser_action']), [{...plain, viewType: undefined, menuItemId: 'top', parentMenuItemId: 1}]);

        // the click carries the tab the menu is opened on: none for a page in the sidebar, the tab of the menu of a tab,
        // the active tab for the button
        assert.deepEqual(tabs, [undefined, profile.tab('page'), profile.tab('other'), profile.tab('page')]);
        assert.throws(() => profile.user.clickMenu('top', {pageUrl}, [], profile.tab('other')), /its active tab unless the menu is the one of a tab/);
        assert.throws(() => profile.user.clickMenu('top', {pageUrl: 'https://example.com/'}), /info\.pageUrl is the address of the tab the menu is opened on, https:\/\/example\.org\//);
        assert.throws(() => profile.user.clickMenu('in-sidebar', {pageUrl, viewType: 'sidebar'}, [], profile.tab('page')), /a page in the popup or in the sidebar have none/);
        assert.throws(() => profile.user.clickMenu('on-tab', onLink, ['tab', 'link']), /the menu of tab is opened on nothing else/);
        assert.throws(() => profile.user.clickMenu('on-tab', {pageUrl, viewType: 'tab'}, ['tab']), /is not told in any other/);
        assert.throws(() => profile.user.clickMenu('top', {pageUrl}, ['page_action']), /none of them is a page/);
        assert.throws(() => profile.user.clickMenu('top', onLink), /info\.linkText is not told in a menu opened on a page/);
        assert.throws(() => profile.user.clickMenu('on-link', {pageUrl}, ['link']), /info\.linkText is a string in a menu opened on link/);

        // what the menu is opened on is told in the click: an editable field, the first of the media
        assert.deepEqual(await click('top', {pageUrl, srcUrl: 'https://example.org/image.png'}, ['image', 'editable']), [{
            ...plain,
            menuItemId: 'top',
            parentMenuItemId: 1,
            mediaType: 'image',
            editable: true,
            srcUrl: 'https://example.org/image.png',
        }]);

        // an item under a disabled one: whether its menu opens is not modeled
        await createMenu(browser, {id: 'off', title: 'off', enabled: false});
        await createMenu(browser, {id: 'under-off', title: 'under off', parentId: 'off'});

        assert.throws(() => profile.user.clickMenu('under-off', {pageUrl}), {name: 'NotModeledError', message: /is disabled/});

        // the radio groups are named at every level of the menu a click builds: two radios named by a click elsewhere are a
        // group, a radio made after it is a group of its own
        await createMenu(browser, {id: 'folder', title: 'folder'});
        await createMenu(browser, {id: 'deep1', title: 'deep1', type: 'radio', parentId: 'folder', checked: true});
        await createMenu(browser, {id: 'deep2', title: 'deep2', type: 'radio', parentId: 'folder'});
        await click('top');
        await createMenu(browser, {id: 'deep3', title: 'deep3', type: 'radio', parentId: 'folder'});
        await click('deep3');

        assert.equal((await click('deep1'))[0].wasChecked, true);

        // the values the schema refuses, onclick, the events that have no model
        throwsSchemaError(() => browser.menus.create({title: 'no contexts', contexts: []}), 'Type error for parameter createProperties (Error processing contexts: Array requires at least 1 items; you have 0) for menus.create.');
        throwsSchemaError(() => browser.menus.create({title: 'the button of Manifest V3', contexts: ['action']}), 'Type error for parameter createProperties (Error processing contexts.0: Value "action" must either: be one of ["all", "page", "frame", "selection", "link", "editable", "password", "image", "video", "audio", "launcher", "bookmark", "page_action", "tab", "tools_menu"], or be one of ["browser_action"]) for menus.create.');
        throwsSchemaError(() => browser.menus.create({title: 'a wrong type', type: 'toggle'}), 'Type error for parameter createProperties (Error processing type: Invalid enumeration value "toggle") for menus.create.');
        throwsSchemaError(() => browser.menus.update('absent', {contexts: []}), 'Type error for parameter updateProperties (Error processing contexts: Array requires at least 1 items; you have 0) for menus.update.');

        // an item with url patterns is in the way only of a click on it, under it, or where a radio group under it is to be named
        await createMenu(browser, {id: 'under-patterns', title: 'under patterns', parentId: 'with-patterns'});

        assert.equal((await click('top'))[0].menuItemId, 'top');
        assert.throws(() => profile.user.clickMenu('under-patterns', {pageUrl}), {name: 'NotModeledError', message: /has url patterns/});

        // what the menu of a tab does not tell, and what no click carries
        assert.throws(() => profile.user.clickMenu('on-tab', {pageUrl, frameId: 0}, ['tab']), /info\.frameId is an integer in the menu of a page/);
        assert.throws(() => profile.user.clickMenu('top', {pageUrl, modifiers: ['Control']}), /info\.modifiers is a list of/);

        // a command is an action of the browser only for the three it knows in Manifest V2: an item of the sidebar toggles
        // the sidebar and one of the button opens its popup, without menus.onClicked
        await createMenu(browser, {id: 'a-command', title: 'a command', command: '_execute_action'});
        await createMenu(browser, {id: 'the-sidebar', title: 'the sidebar', command: '_execute_sidebar_action'});
        await createMenu(browser, {id: 'the-button', title: 'the button', command: '_execute_browser_action'});
        await createMenu(browser, {id: 'the-page-action', title: 'the page action', command: '_execute_page_action'});

        assert.equal((await click('a-command'))[0].menuItemId, 'a-command');

        const sidebar = profile.user.clickMenu('the-sidebar', {pageUrl});
        const popup = profile.user.clickMenu('the-button', {pageUrl});

        await profile.settled();

        assert.deepEqual([sidebar.view, popup.view, clicks.length], ['sidebar', 'popup', 0]);
        assert.equal(await browser.sidebarAction.isOpen({}), true);
        assert.equal(profile.user.clickMenu('the-sidebar', {pageUrl}), null);
        assert.deepEqual([sidebar.closed, await browser.sidebarAction.isOpen({})], [true, false]);
        assert.throws(() => profile.user.clickMenu('the-page-action', {pageUrl}), {name: 'NotModeledError', message: /_execute_page_action/});
        throwsNotModeled(profile, () => browser.menus.create({title: 'with onclick', onclick() {}}), /"menus\.create" is not modeled: onclick/);
        throwsNotModeled(profile, () => browser.menus.onShown.addListener(() => {}), /"menus\.onShown" is not modeled\./);
    });

    test('contextualIdentities: the containers of the profile, their events before the answer, the names of the colors (the Firefox sources, ext-contextualIdentities.js)', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const {browser} = profile.addon.background();
        const {contextualIdentities} = browser;
        const iconUrl = icon => `resource://usercontext-content/${icon}.svg`;
        const work = {name: 'Work', icon: 'briefcase', iconUrl: iconUrl('briefcase'), color: 'orange', colorCode: '#f4682c', cookieStoreId: 'firefox-container-6'};
        const log = [];
        const answered = (title, promise) => promise.then(identity => {
            log.push(`the answer of ${title}`);

            return identity;
        });

        for (const event of ['onCreated', 'onUpdated', 'onRemoved']) {
            contextualIdentities[event].addListener(({contextualIdentity: {cookieStoreId, name, color}}) => log.push(`${event} ${cookieStoreId} ${name} ${color}`));
        }

        assert.deepEqual(await contextualIdentities.query({}), [work]);
        assert.deepEqual(await contextualIdentities.get('firefox-container-6'), work);

        // toolbar is the name the color gray had before
        const created = await answered('create', contextualIdentities.create({name: 'Temp', icon: 'chill', color: 'toolbar'}));
        const updated = await answered('update', contextualIdentities.update('firefox-container-7', {name: 'Temp 7'}));

        assert.deepEqual(created, {name: 'Temp', icon: 'chill', iconUrl: iconUrl('chill'), color: 'gray', colorCode: '#949297', cookieStoreId: 'firefox-container-7'});
        assert.deepEqual(updated, {...created, name: 'Temp 7'});
        assert.deepEqual(await contextualIdentities.query({name: 'Temp 7'}), [updated]);
        assert.deepEqual(await answered('remove', contextualIdentities.remove('firefox-container-7')), updated);
        assert.deepEqual(log, [
            'onCreated firefox-container-7 Temp gray',
            'the answer of create',
            'onUpdated firefox-container-7 Temp 7 gray',
            'the answer of update',
            'onRemoved firefox-container-7 Temp 7 gray',
            'the answer of remove',
        ]);

        for (const cookieStoreId of ['firefox-container-7', 'firefox-default', 'firefox-container-']) {
            await assert.rejects(contextualIdentities.get(cookieStoreId), {message: `Invalid contextual identity: ${cookieStoreId}`, fileName: 'undefined'});
        }

        await assert.rejects(contextualIdentities.create({name: 'x', icon: 'star', color: 'blue'}), {message: 'Invalid icon star for container'});
        await assert.rejects(contextualIdentities.create({name: 'x', icon: 'robot', color: 'blue'}), {message: 'Invalid icon robot for container'}, 'an icon Firefox has from 162 on');
        await assert.rejects(contextualIdentities.update('firefox-container-6', {color: 'magenta'}), {message: 'Invalid color name magenta for container'});
        await assert.rejects(contextualIdentities.remove('firefox-container-7'), {message: 'Invalid contextual identity: firefox-container-7'});

        // a name of whitespace is refused after the browser took an id for the container
        await assert.rejects(contextualIdentities.create({name: ' ', icon: 'chill', color: 'blue'}), {message: 'An unexpected error occurred'});
        assert.equal((await contextualIdentities.create({name: 'Next', icon: 'chill', color: 'turquoise'})).cookieStoreId, 'firefox-container-9');
        assert.deepEqual((await contextualIdentities.query({})).map(identity => identity.color), ['orange', 'cyan']);

        throwsNotModeled(profile, () => browser.cookies.getAll({}), /cookies\.getAll/);
        throwsNotModeled(profile, () => contextualIdentities.move('firefox-container-6', 0), /"contextualIdentities\.move" is not modeled\./);

        // details the schema refuses take no id
        throwsSchemaError(() => contextualIdentities.create({icon: 'chill', color: 'blue'}), 'Type error for parameter details (Property "name" is required) for contextualIdentities.create.');
        assert.equal((await contextualIdentities.create({name: 'After', icon: 'chill', color: 'blue'})).cookieStoreId, 'firefox-container-10');
        assert.throws(() => launch(t, {containers: [{name: 'x', icon: 'star', color: 'blue'}]}), /Invalid icon star for container/);
    });

    test('downloads, the log of R33.01: a small file from its start to its end (BEHAVIOR-DOWNLOADS.md §1)', async t => {
        const profile = launch(t);
        const blob = new Blob([JSON.stringify({test: 'x'.repeat(1024)})], {type: 'application/json'});

        assert.deepEqual(await logDownload(profile, profile.addon.background(), {label: 'small', filename: 'small.json', blob}), [
            'action  downloads.download({filename: behavior-tests/"small.json", saveAs: false, conflictAction: overwrite})  // small',
            'downloads.onCreated  small  state in_progress, error none, bytes 0/-1, exists false, file behavior-tests/small.json',
            'download() resolved  small',
            'search at the resolve  small: state in_progress, error none, bytes 0/-1, exists false, file behavior-tests/small.json',
            'search  small: state in_progress, error none, bytes 1035/1035, exists false, file behavior-tests/small.json',
            'downloads.onChanged  small  state: "complete", exists: true',
            'search  small: state complete, error none, bytes 1035/1035, exists true, file behavior-tests/small.json',
        ]);
    });

    test('downloads, the log of R33.05: a download canceled right after the resolve (BEHAVIOR-DOWNLOADS.md §4)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        async function afterResolve(id, log) {
            log.push('cancel()  large  // right after the search at the resolve');
            await background.browser.downloads.cancel(id);
            log.push('cancel() resolved  large');
        }

        assert.deepEqual(await logDownload(profile, background, {label: 'large', filename: 'large.bin', blob: new Blob([new Uint8Array(1024)]), afterResolve, searchAtEnd: true}), [
            'action  downloads.download({filename: behavior-tests/"large.bin", saveAs: false, conflictAction: overwrite})  // large',
            'downloads.onCreated  large  state in_progress, error none, bytes 0/-1, exists false, file behavior-tests/large.bin',
            'download() resolved  large',
            'search at the resolve  large: state in_progress, error none, bytes 0/-1, exists false, file behavior-tests/large.bin',
            'cancel()  large  // right after the search at the resolve',
            'downloads.onChanged  large  state: "interrupted"',
            'search at the end event  large: state interrupted, error none, bytes 0/-1, exists false, file behavior-tests/large.bin',
            'downloads.onChanged  large  error: "USER_CANCELED"',
            'cancel() resolved  large',
            'search  large: state interrupted, error USER_CANCELED, bytes 0/-1, exists false, file behavior-tests/large.bin',
        ]);
        assert.equal(profile.downloadedFiles.size, 0);
        assert.equal(await background.browser.downloads.cancel(1), undefined);
    });

    test('downloads, the log of R33.08: a download that fails on its own (BEHAVIOR-DOWNLOADS.md §7)', async t => {
        const profile = launch(t);
        const url = 'https://unreachable.invalid/unreachable.bin';

        // a prop of the test: no server answers for the host
        profile.network('https://unreachable.invalid/', () => {
            throw new TypeError('NetworkError when attempting to fetch resource.');
        });

        assert.deepEqual(await logDownload(profile, profile.addon.background(), {label: 'unreachable', filename: 'unreachable.bin', url, searchAtEnd: true}), [
            'action  downloads.download({url: https://unreachable.invalid/unreachable.bin, filename: behavior-tests/"unreachable.bin", saveAs: false, conflictAction: overwrite})  // unreachable',
            'downloads.onCreated  unreachable  state in_progress, error none, bytes 0/-1, exists false, file behavior-tests/unreachable.bin',
            'download() resolved  unreachable',
            'search at the resolve  unreachable: state in_progress, error none, bytes 0/-1, exists false, file behavior-tests/unreachable.bin',
            'downloads.onChanged  unreachable  state: "interrupted", error: "NETWORK_FAILED"',
            'search at the end event  unreachable: state interrupted, error NETWORK_FAILED, bytes 0/-1, exists false, file behavior-tests/unreachable.bin',
            'search  unreachable: state interrupted, error NETWORK_FAILED, bytes 0/-1, exists false, file behavior-tests/unreachable.bin',
        ]);
    });

    test('downloads: the file a download saved, the names the browser refuses, a Save As dialog, the file removed and the item erased (BEHAVIOR-DOWNLOADS.md §3, §5, §6; the Firefox sources, ext-downloads.js)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {downloads} = background.browser;
        const urls = [];
        const erased = [];

        function save(filename, options = {}) {
            urls.push(URL.createObjectURL(new Blob([`the content of ${filename}`])));

            return downloads.download({url: urls.at(-1), filename, saveAs: false, conflictAction: 'overwrite', ...options});
        }

        downloads.onErased.addListener(id => erased.push(id));

        // the file is the Blob of the address, though the address is revoked right at the resolve
        const startTime = new Date(profile.time).toISOString();
        const id = await save('backups/backup 100%.json');

        URL.revokeObjectURL(urls[0]);
        await profile.settled();

        assert.equal(await profile.downloadedFiles.get('backups/backup 100_.json').text(), 'the content of backups/backup 100%.json');
        assert.deepEqual(await downloads.search({id}), [{
            id: 1,
            url: urls[0],
            referrer: undefined,
            filename: 'C:\\Users\\user\\Downloads\\backups\\backup 100_.json',
            incognito: false,
            cookieStoreId: 'firefox-default',
            danger: 'safe',
            mime: null,
            startTime,
            endTime: null,
            estimatedEndTime: undefined,
            state: 'complete',
            paused: false,
            canResume: false,
            error: null,
            bytesReceived: 39,
            totalBytes: 39,
            fileSize: 39,
            exists: true,
            byExtensionId: ADDON_ID,
            byExtensionName: EXTENSION_NAME,
        }]);

        // the names of BEHAVIOR-DOWNLOADS.md §3, on Windows
        for (const filename of ['backup 10-31\u202FAM.json', 'backup 11.', 'name 10:31.json', 'name?.json', 'name|*.json', 'sub /backup.json']) {
            await assert.rejects(save(filename), {message: 'filename must not contain illegal characters', fileName: 'undefined'}, filename);
        }

        await assert.rejects(save('../backup.json'), {message: 'filename must not contain back-references (..)'});
        await assert.rejects(save(''), {message: 'filename must not be empty'});

        for (const filename of ['бэкап 11.10.2026.json', 'backup .json', 'sub/backup.json']) {
            await save(filename);
        }

        await profile.settled();

        assert.deepEqual([...profile.downloadedFiles.keys()], ['backups/backup 100_.json', 'бэкап 11.10.2026.json', 'backup .json', 'sub/backup.json']);

        // the names the browser would save under another name (the Firefox sources, SanitizeFileName): a device of Windows,
        // an extension it never saves under, a space in the extension of the file, a dot or a space at the start
        for (const filename of ['CON.json', 'nul', 'sub/Lpt1.tar.gz', 'link.url', 'App.Desktop', 'backup 1.2 final', '.hidden.json', ' padded.json', 'a<b>.json']) {
            await assert.rejects(save(filename), {message: 'filename must not contain illegal characters'}, filename);
        }

        // and the names it saves as they are
        for (const filename of ['a name (1), copy+2 [x] = y!.json', 'CONSOLE.json', 'sub folder.v 2/file name.tar.gz', '~backup.json']) {
            await save(filename);
        }

        await profile.settled();

        assert.deepEqual([...profile.downloadedFiles.keys()].slice(4), ['a name (1), copy+2 [x] = y!.json', 'CONSOLE.json', 'sub folder.v 2/file name.tar.gz', '~backup.json']);
        throwsNotModeled(profile, () => save('sub//backup.json'), /an empty part/);
        throwsNotModeled(profile, () => save('sub/backup.json', {conflictAction: 'uniquify'}), /there already/);

        // a file another download is writing, and a cancel after the bytes have come: neither was measured
        const writing = save('writing.json');

        throwsNotModeled(profile, () => save('writing.json'), /another download is writing/);

        const writingId = await writing;

        // the bytes come three trips after the start, the end a trip later: no reading of the state falls in between, so the
        // timer of two trips after the answer stands on the steps of the model of a download
        await new Promise(resolve => background.setTimeout(resolve, 2));
        throwsNotModeled(profile, () => downloads.cancel(writingId), /whose bytes have come/);
        await profile.settled();
        await assert.rejects(save('prompt.json', {conflictAction: 'prompt'}), {message: 'conflictAction prompt not yet implemented'});

        // the Save As dialog: Cancel refuses the call and makes no item, Save starts the download (§6)
        const count = (await downloads.search({})).length;
        const canceled = save('saveas.json', {saveAs: true});

        await profile.settled();
        profile.user.answerSaveAs(false);

        await assert.rejects(canceled, {message: 'Download canceled by the user', fileName: 'undefined'});
        assert.equal((await downloads.search({})).length, count);

        const saved = save('saveas.json', {saveAs: true});

        profile.user.answerSaveAs(true);

        const savedId = await saved;

        await profile.settled();

        assert.equal((await downloads.search({id: savedId}))[0].state, 'complete');
        assert.throws(() => profile.user.answerSaveAs(true), /no Save As dialog waits/);

        // the file of a download, and the download in the list
        assert.equal(await downloads.show(id), true);
        assert.equal(await downloads.removeFile(id), undefined);
        assert.equal(profile.downloadedFiles.has('backups/backup 100_.json'), false);
        assert.equal((await downloads.search({id}))[0].exists, true);
        await assert.rejects(downloads.removeFile(id), {message: `Could not remove download id ${id} because the file doesn't exist`});
        assert.deepEqual(await downloads.erase({id}), [id]);
        assert.deepEqual(erased, [id]);
        assert.deepEqual(await downloads.search({id}), []);
        await assert.rejects(downloads.show(id), {message: `Invalid download id ${id}`, fileName: 'undefined'});
        await assert.rejects(downloads.cancel(savedId), {message: `Download ${savedId} is already complete`});
        assert.equal(downloads.showDefaultFolder(), undefined);
        throwsNotModeled(profile, () => downloads.pause(savedId), /"downloads\.pause" is not modeled\./);

        // the characters are refused on every os (the Firefox sources), the names of the devices on Windows only
        const mac = launch(t, {platform: 'mac'});
        const macDownloads = mac.addon.background().browser.downloads;

        const macUrl = URL.createObjectURL(new Blob(['a file']));

        await assert.rejects(macDownloads.download({url: macUrl, filename: 'name?.json'}), {message: 'filename must not contain illegal characters'});
        await assert.rejects(macDownloads.download({url: macUrl, filename: 'sub\\name.json'}), {message: 'filename must not contain illegal characters'});
        throwsNotModeled(mac, () => macDownloads.download({url: macUrl, filename: '~backup.json'}), /may be an absolute path/);
        await assert.rejects(macDownloads.download({url: macUrl, filename: '../backup.json'}), {message: 'filename must not contain back-references (..)'});
        assert.equal(await macDownloads.download({url: macUrl, filename: 'sub/backup.json'}), 1);
        assert.equal(await macDownloads.download({url: macUrl, filename: 'CON.json'}), 2);
        await mac.settled();
        assert.equal((await macDownloads.search({id: 1}))[0].filename, '/Users/user/Downloads/sub/backup.json');
    });

    test('bookmarks: the root, its folders and what the profile starts with (the Firefox sources, ext-bookmarks.js)', async t => {
        const profile = launch(t, {
            permissions: ['bookmarks'],
            bookmarks: {toolbar_____: [{title: 'Example', url: 'https://example.com'}, {title: 'Folder', children: [{title: 'Inner', url: 'about:blank'}]}]},
        });
        const {bookmarks} = profile.addon.background().browser;
        const dateAdded = profile.time;
        const [root] = await bookmarks.getTree();
        const [toolbar] = await bookmarks.getSubTree('toolbar_____');
        const example = {id: 'bookmark0001', title: 'Example', index: 0, dateAdded, type: 'bookmark', url: 'https://example.com/', parentId: 'toolbar_____'};
        const folder = {id: 'bookmark0002', title: 'Folder', index: 1, dateAdded, type: 'folder', url: undefined, parentId: 'toolbar_____', dateGroupModified: dateAdded};
        const inner = {id: 'bookmark0003', title: 'Inner', index: 0, dateAdded, type: 'bookmark', url: 'about:blank', parentId: 'bookmark0002'};

        // the root has the key parentId, the folder of the tags takes the index 2 and is not told
        assert.deepEqual(Object.keys(root), ['id', 'title', 'index', 'dateAdded', 'type', 'url', 'dateGroupModified', 'children', 'parentId']);
        assert.deepEqual([root.id, root.title, root.index, root.parentId], ['root________', '', 0, undefined]);
        assert.deepEqual(root.children.map(({id, index, title, parentId}) => `${id} ${index} ${title}, in ${parentId}`), [
            'menu________ 0 Bookmarks Menu, in root________',
            'toolbar_____ 1 Bookmarks Toolbar, in root________',
            'unfiled_____ 3 Other Bookmarks, in root________',
            'mobile______ 4 Mobile Bookmarks, in root________',
        ]);
        assert.deepEqual(root.children[1], toolbar);
        assert.deepEqual(toolbar.children, [example, {...folder, children: [inner]}]);

        // only a tree has the children of a folder
        assert.deepEqual(await bookmarks.getChildren('toolbar_____'), [example, folder]);
        assert.deepEqual(await bookmarks.getChildren('bookmark0001'), []);
        assert.deepEqual(await bookmarks.get(['bookmark0003', 'bookmark0002']), [inner, folder]);
        assert.deepEqual(await bookmarks.get('root________'), [{id: 'root________', title: '', index: 0, dateAdded, type: 'folder', url: undefined, dateGroupModified: dateAdded}]);
        await assert.rejects(bookmarks.get(['bookmark0001', 'bookmark9999']), {message: 'Bookmark not found', fileName: 'undefined'});

        // a search by the exact title and by the address as the browser keeps it
        assert.deepEqual(await bookmarks.search({title: 'Folder'}), [folder]);
        assert.deepEqual(await bookmarks.search({url: 'https://example.com'}), [example]);
        assert.deepEqual(await bookmarks.search({title: 'Example', url: `${profile.addon.origin}/options/options.html`}), []);
        throwsNotModeled(profile, () => bookmarks.search({url: 'about:blank'}), /whether the page may load about:blank/);
        throwsSchemaError(() => bookmarks.search({url: 'nonsense'}), 'Type error for parameter query (Value must either: be a string value, or .url must match the format "url") for bookmarks.search.');
        assert.deepEqual(await bookmarks.search({title: 'Bookmarks Toolbar'}), []);
        throwsNotModeled(profile, () => bookmarks.search({title: 'toolbar'}), /the title the browser keeps for a folder under the root/);
        throwsNotModeled(profile, () => bookmarks.search({}), /without a title and a url/);
        throwsNotModeled(profile, () => bookmarks.search('example'), /by words/);
        throwsNotModeled(profile, () => bookmarks.getChildren('bookmark9999'), /an id no bookmark has in this method/);
        throwsNotModeled(profile, () => bookmarks.getRecent(1), /"bookmarks\.getRecent" is not modeled\./);

        // the titles of the folders under the root are known for an English browser
        const german = launch(t, {locale: 'de', permissions: ['bookmarks']});

        throwsNotModeled(german, () => german.addon.background().browser.bookmarks.getTree(), /in the locale de/);
        assert.throws(() => launch(t, {bookmarks: {root________: []}}), /is not a folder under the root/);
    });

    test('bookmarks: create, update, move and remove with their events before the answer; the address a bookmark holds (BEHAVIOR-CREATE-TABS.md §42; the Firefox sources, Bookmarks.sys.mjs)', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const {bookmarks} = profile.addon.background().browser;
        const dateAdded = profile.time;
        const log = [];
        const take = () => log.splice(0);

        for (const event of ['onCreated', 'onChanged', 'onMoved', 'onRemoved']) {
            bookmarks[event].addListener((id, info) => log.push([event, id, info]));
        }

        // a folder: no url and no type
        const folder = await bookmarks.create({title: 'Folder', parentId: 'toolbar_____'});

        log.push('the answer');

        assert.deepEqual(folder, {id: 'bookmark0001', title: 'Folder', index: 0, dateAdded, type: 'folder', url: undefined, parentId: 'toolbar_____', dateGroupModified: dateAdded});
        assert.deepEqual(take(), [
            ['onCreated', 'bookmark0001', {id: 'bookmark0001', parentId: 'toolbar_____', index: 0, title: 'Folder', dateAdded, type: 'folder', url: undefined, dateGroupModified: dateAdded}],
            'the answer',
        ]);

        // at the end without an index, an index past the end is the end; without a parent in the folder of other bookmarks
        const a = await bookmarks.create({title: 'A', url: 'https://example.com', parentId: folder.id});
        const b = await bookmarks.create({title: 'B', url: 'about:blank', parentId: folder.id});
        const c = await bookmarks.create({title: 'C', url: 'https://example.org/', parentId: folder.id, index: 0});
        const d = await bookmarks.create({url: 'https://example.net/', parentId: folder.id, index: 99});
        const children = async () => (await bookmarks.getChildren(folder.id)).map(node => `${node.index} ${node.title}`);

        assert.equal(a.url, 'https://example.com/');
        assert.deepEqual(await children(), ['0 C', '1 A', '2 B', '3 ']);
        assert.deepEqual(take().at(-1), ['onCreated', d.id, {id: d.id, parentId: folder.id, index: 3, title: '', dateAdded: d.dateAdded, type: 'bookmark', url: 'https://example.net/'}]);
        assert.equal((await bookmarks.create({title: 'no parent'})).parentId, 'unfiled_____');

        // a title longer than the browser keeps is cut, at a create and at an update
        const long = await bookmarks.create({title: 'x'.repeat(5000), url: 'https://example.com/long'});

        assert.equal(long.title, 'x'.repeat(4096));
        assert.equal((await bookmarks.update(long.id, {title: 'y'.repeat(5000)})).title, 'y'.repeat(4096));

        // the urls of BEHAVIOR-CREATE-TABS.md §42
        await assert.rejects(bookmarks.create({title: 'noscheme', url: 'example.com', parentId: folder.id}), {message: `Invalid bookmark: {"title":"noscheme","type":1,"url":"example.com","parentGuid":"${folder.id}"}`, fileName: 'undefined'});

        for (const url of ['about:reader?url=https%3A%2F%2Fexample.com%2F', 'about:config', 'file:///C:/behavior-tests.txt', 'data:text/plain,hello', 'javascript:void(0)', 'view-source:https://example.com/', `moz-extension://${profile.addon.uuid}/tab.html?tab=own`]) {
            assert.equal((await bookmarks.create({url})).url, url);
        }

        throwsNotModeled(profile, () => bookmarks.create({url: 'moz-extension://Some-Addon@Example.Com/page.html'}), /not named by a uuid/);
        await assert.rejects(bookmarks.create({title: 'in the root', parentId: 'root________'}), {message: 'The bookmark root cannot be modified'});
        await assert.rejects(bookmarks.create({title: 'nowhere', parentId: 'bookmark9999'}), {message: 'parentGuid must be valid'});
        await assert.rejects(bookmarks.create({title: 'in a bookmark', parentId: a.id}), {message: 'parentGuid must be a folder'});
        take();

        // the title and the address are an event each, a value that is the same is none
        assert.deepEqual(await bookmarks.update(a.id, {title: 'A2', url: 'https://example.com/2'}), {...a, index: 1, title: 'A2', url: 'https://example.com/2'});
        await bookmarks.update(a.id, {title: 'A2'});

        assert.deepEqual(take(), [['onChanged', a.id, {title: 'A2'}], ['onChanged', a.id, {url: 'https://example.com/2'}]]);
        await assert.rejects(bookmarks.update('bookmark9999', {title: 'x'}), {message: 'No bookmarks found for the provided GUID'});
        await assert.rejects(bookmarks.update(a.id, {}), {message: `Invalid bookmark: {"guid":"${a.id}"}`});
        await assert.rejects(bookmarks.update('root________', {title: 'x'}), {message: 'The bookmark root cannot be modified'});

        // in its own folder the index is the place the bookmark ends at, an index past the end is the last place
        assert.equal((await bookmarks.move(c.id, {index: 2})).index, 2);
        assert.deepEqual(await children(), ['0 A2', '1 B', '2 C', '3 ']);
        assert.deepEqual(take(), [['onMoved', c.id, {parentId: folder.id, index: 2, oldParentId: folder.id, oldIndex: 0}]]);

        await bookmarks.move(c.id, {index: 2});
        await bookmarks.move(a.id, {index: 99});

        assert.deepEqual(await children(), ['0 B', '1 C', '2 ', '3 A2']);
        assert.deepEqual(take(), [['onMoved', a.id, {parentId: folder.id, index: 3, oldParentId: folder.id, oldIndex: 0}]]);

        // into another folder without an index: at its end
        assert.deepEqual(await bookmarks.move(b.id, {parentId: 'menu________'}), {...b, index: 0, parentId: 'menu________'});
        assert.deepEqual(take(), [['onMoved', b.id, {parentId: 'menu________', index: 0, oldParentId: folder.id, oldIndex: 0}]]);
        await assert.rejects(bookmarks.move(folder.id, {parentId: folder.id}), {message: 'Cannot insert a folder into itself or one of its descendants'});
        await assert.rejects(bookmarks.move(folder.id, {parentId: a.id}), {message: 'parentGuid must be a folder'});
        await assert.rejects(bookmarks.move(a.id, {parentId: a.id}), {message: 'parentGuid must be a folder'});
        await assert.rejects(bookmarks.move(a.id, {parentId: c.id}), {message: 'parentGuid must be a folder'});
        await assert.rejects(bookmarks.move(a.id, {parentId: 'bookmark9999'}), {message: 'No bookmarks found for the provided parentGuid'});

        // a folder that is not empty goes only as a tree, and that is one event
        await assert.rejects(bookmarks.remove(folder.id), {message: 'Cannot remove a non-empty folder.'});
        assert.equal(await bookmarks.remove(d.id), undefined);
        assert.deepEqual(take(), [['onRemoved', d.id, {parentId: folder.id, index: 1, node: {id: d.id, parentId: folder.id, index: 1, type: 'bookmark', url: 'https://example.net/', title: ''}}]]);

        await bookmarks.removeTree(folder.id);

        assert.deepEqual(take().map(([event, id]) => `${event} ${id}`), [`onRemoved ${folder.id}`]);
        await assert.rejects(bookmarks.get(a.id), {message: 'Bookmark not found'});
        await assert.rejects(bookmarks.remove('menu________'), {message: 'Invalid bookmark: {"guid":"menu________"}'});
        await assert.rejects(bookmarks.remove('bookmark9999'), {message: 'No bookmarks found for the provided GUID.'});
        await assert.rejects(bookmarks.removeTree('root________'), {message: 'The bookmark root cannot be modified'});
        throwsNotModeled(profile, () => bookmarks.move('menu________', {index: 1}), /a move of a folder under the root/);
    });

    test('browserSettings: a value and who holds it, set, clear, onChange, the permission taken back (the Firefox sources, ExtensionPreferencesManager.sys.mjs)', async t => {
        const profile = launch(t, {permissions: ['browserSettings'], browserSettings: {verticalTabs: true}});
        const {browser} = profile.addon.background();
        const {newTabPosition, verticalTabs} = browser.browserSettings;
        const free = 'controllable_by_this_extension';
        const held = 'controlled_by_this_extension';
        const heard = [];

        newTabPosition.onChange.addListener(details => heard.push(details));

        assert.deepEqual(await newTabPosition.get({}), {levelOfControl: free, value: 'relatedAfterCurrent'});
        assert.deepEqual(await verticalTabs.get({}), {levelOfControl: free, value: true});
        assert.equal(await newTabPosition.clear({}), false);

        // any value is taken: what is not one of the two others is atEnd
        assert.equal(await newTabPosition.set({value: 'afterCurrent'}), true);
        assert.equal(await newTabPosition.set({value: 'afterCurrent'}), true);
        assert.equal(await newTabPosition.set({value: 'a typo'}), true);
        assert.deepEqual(await newTabPosition.get({}), {levelOfControl: held, value: 'atEnd'});
        assert.equal(await newTabPosition.clear({}), true);
        await profile.settled();

        assert.deepEqual(heard, [
            {levelOfControl: held, value: 'afterCurrent'},
            {levelOfControl: held, value: 'afterCurrent'},
            {levelOfControl: held, value: 'atEnd'},
            {levelOfControl: free, value: 'relatedAfterCurrent'},
        ]);
        await assert.rejects(verticalTabs.set({value: 'yes'}), {message: 'yes is not a valid value for verticalTabs.', fileName: 'undefined'});
        await assert.rejects(newTabPosition.set({value: 'atEnd', scope: 'incognito_persistent'}), {message: 'Firefox does not support the incognito_persistent settings scope.'});
        await assert.rejects(newTabPosition.clear({scope: 'incognito_persistent'}), {message: 'Firefox does not support the incognito_persistent settings scope.'});

        // the value of verticalTabs is checked before the scope; get takes no scope, set takes no details without a value
        await assert.rejects(verticalTabs.set({value: 'yes', scope: 'incognito_persistent'}), {message: 'yes is not a valid value for verticalTabs.'});
        throwsSchemaError(() => newTabPosition.get({scope: 'regular'}), 'Type error for parameter details (Unexpected property "scope") for types.Setting.get.');
        throwsSchemaError(() => newTabPosition.set({}), 'Type error for parameter details (Property "value" is required) for types.Setting.set.');

        // the browser has its own value again once the add-on lost the permission
        await verticalTabs.set({value: false});
        await browser.permissions.remove({permissions: ['browserSettings']});

        assert.equal(browser.browserSettings, undefined);

        profile.user.grantPermission('browserSettings');

        assert.deepEqual(await browser.browserSettings.verticalTabs.get({}), {levelOfControl: free, value: true});
        throwsNotModeled(profile, () => browser.browserSettings.cacheEnabled.get({}), /"browserSettings\.cacheEnabled\.get" is not modeled\./);
        throwsSchemaError(() => browser.browserSettings.verticalTabs.get(), 'Incorrect argument types for types.Setting.get.');
        assert.throws(() => launch(t, {browserSettings: {newTabPosition: 'first'}}), /Invalid value of "browserSettings"/);
    });

    test('the native host: sendNativeMessage and connectNative with profile.host (the Firefox sources, NativeMessaging.sys.mjs)', async t => {
        const HOST = 'sample_host';
        const profile = launch(t, {permissions: ['nativeMessaging']});
        const {runtime} = profile.addon.background().browser;
        const got = [];
        const heard = [];

        await assert.rejects(runtime.sendNativeMessage(HOST, {action: 'get-version'}), {message: `No such native application ${HOST}`, fileName: 'undefined'});

        // a prop of the test: what the host answers
        profile.host(HOST, message => {
            got.push(message);

            return message.action === 'get-version' ? {ok: true, data: '1.0', dropped: undefined} : undefined;
        });

        assert.deepEqual(await runtime.sendNativeMessage(HOST, {action: 'get-version', dropped: undefined}), {ok: true, data: '1.0'});
        assert.deepEqual(got.splice(0), [{action: 'get-version'}]);
        await rejectsNotModeled(profile, runtime.sendNativeMessage(HOST, {action: 'silent'}), /ends without an answer/);

        // what the add-on gets from a host that fails is not modeled
        profile.host('failing_host', () => {
            throw new Error('the host fails');
        });

        await rejectsNotModeled(profile, runtime.sendNativeMessage('failing_host', {}), /a host that fails/);

        // a port: every message goes to the host, what the host answers comes back
        const port = runtime.connectNative(HOST);

        port.onMessage.addListener((message, messagePort) => heard.push([message, messagePort === port]));
        port.onDisconnect.addListener(() => heard.push('the port that disconnects hears it'));
        port.postMessage({action: 'get-version'});
        port.postMessage({action: 'silent'});
        await profile.settled();

        assert.deepEqual(heard, [[{ok: true, data: '1.0'}, true]]);
        assert.deepEqual([port.name, port.sender, port.error], [HOST, undefined, null]);

        port.disconnect();
        await profile.settled();

        assert.equal(heard.length, 1);
        assert.throws(() => port.postMessage({}), /Attempt to postMessage on disconnected port/);

        // a port to an application that is not there
        const lost = runtime.connectNative('absent_host');

        lost.onDisconnect.addListener(disconnected => heard.push(disconnected.error.message));
        lost.postMessage({});
        await profile.settled();

        assert.equal(heard.at(-1), 'No such native application absent_host');

        // an answer longer than the browser reads from a host: the call is refused, a port is disconnected
        profile.host('big_host', () => ({data: 'x'.repeat(1024 * 1024)}));

        await assert.rejects(runtime.sendNativeMessage('big_host', {}), {message: 'Native application tried to send a message of 1048587 bytes, which exceeds the limit of 1048576 bytes.', fileName: 'undefined'});

        const flooded = runtime.connectNative('big_host');

        flooded.onDisconnect.addListener(disconnected => heard.push(disconnected.error.message));
        flooded.postMessage({});
        await profile.settled();

        assert.match(heard.at(-1), /exceeds the limit of 1048576 bytes/);
        assert.throws(() => flooded.postMessage({}), /Attempt to postMessage on disconnected port/);
        assert.throws(() => profile.host(HOST, () => ({})), /has a handler already/);
        throwsSchemaError(() => runtime.sendNativeMessage('not a name', {}), 'Type error for parameter application (String "not a name" must match /^\\w+(\\.\\w+)*$/) for runtime.sendNativeMessage.');
    });

    test('fetch of an address outside the add-on is answered by profile.network, an address without a handler is not modeled', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const requests = [];
        const order = [];

        // props of the test: the longest beginning of an address answers for it
        profile.network('https://api.example.com/', async request => {
            requests.push(`${request.method} ${request.url} ${await request.text()}`);

            return Response.json({ok: true});
        });
        profile.network('https://api.example.com/down/', () => {
            throw new TypeError('NetworkError when attempting to fetch resource.');
        });

        // a timer does not run past a request that is on its way, or past the read of its answer
        background.setTimeout(() => order.push('the timer'), 30_000);

        const response = await background.fetch('https://api.example.com/gists/1', {method: 'POST', body: '{"a":1}'});

        assert.deepEqual(await response.json(), {ok: true});
        order.push('the answer is read');
        await profile.settled();

        assert.deepEqual(order, ['the answer is read', 'the timer']);
        assert.deepEqual(requests, ['POST https://api.example.com/gists/1 {"a":1}']);
        await assert.rejects(background.fetch('https://api.example.com/down/now'), {name: 'TypeError'});
        await rejectsNotModeled(profile, background.fetch('https://example.org/'), /without a handler of profile\.network/);
        assert.throws(() => profile.network('https://api.example.com/', () => {}), /has a handler already/);
    });

    test('the clock stands while the body of a Response is read, whatever it is read with; a page that is closed gets no answer', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const encoder = new TextEncoder;
        const decoder = new TextDecoder;

        // a prop of the test: a body that comes in parts, a real task before each
        profile.network('https://slow.example.com/', () => {
            const parts = ['{"a":', '1,"b":', '2}'];

            return new Response(new ReadableStream({
                async pull(controller) {
                    await new Promise(resolve => setImmediate(resolve));

                    if (parts.length) {
                        controller.enqueue(encoder.encode(parts.shift()));
                    } else {
                        controller.close();
                    }
                },
            }));
        });

        // json(), a clone, a Response over the stream and the stream itself: the ways a page reads an answer
        for (const read of [
            response => response.json(),
            response => response.clone().json(),
            response => new Response(response.body, response).json(),
            async response => {
                let text = '';

                for await (const part of response.body) {
                    text += decoder.decode(part, {stream: true});
                }

                return JSON.parse(text);
            },
        ]) {
            const seen = [];

            background.setTimeout(() => seen.push('the timer'), 30_000);
            seen.push(await read(await background.fetch('https://slow.example.com/')));
            await profile.settled();

            assert.deepEqual(seen, [{a: 1, b: 2}, 'the timer']);
        }

        // a page closed while its request is on the way: nothing of it runs, the answer never comes
        const page = profile.addon.open('/options/options.html');
        const {promise: asked, resolve: ask} = Promise.withResolvers();
        const {promise: released, resolve: release} = Promise.withResolvers();
        const got = [];

        profile.network('https://held.example.com/', async () => {
            ask();
            await released;

            return Response.json({});
        });

        page.fetch('https://held.example.com/').then(() => got.push('an answer'), () => got.push('a rejection'));
        await asked;
        page.close();
        release();
        await profile.settled();

        assert.deepEqual(got, []);
    });

    test('XMLHttpRequest of a page goes to profile.network: the upload tells its body, the answer comes to onload, a handler that throws gives onerror', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {XMLHttpRequest} = background;
        const requests = [];

        // props of the test
        profile.network('https://api.example.com/', async request => {
            requests.push({method: request.method, url: request.url, accept: request.headers.get('accept'), contentType: request.headers.get('content-type'), body: await request.text()});

            return new Response('{"ok":true}', {status: 201, statusText: 'Created', headers: {'X-B': '2', 'Content-Length': '11', 'X-A': '1'}});
        });
        profile.network('https://api.example.com/down/', () => {
            throw new TypeError('NetworkError when attempting to fetch resource.');
        });

        // what the handlers of a request get, in the order they get it
        function send(method, url, body) {
            const xhr = new XMLHttpRequest;
            const seen = [];
            const {promise, resolve} = Promise.withResolvers();
            const tell = name => event => seen.push(`${name} ${event.type} ${event.loaded}/${event.total} computable:${event.lengthComputable} of the request:${event.target instanceof XMLHttpRequest}`);

            xhr.open(method, url, true);
            xhr.setRequestHeader('Accept', 'application/json');
            xhr.setRequestHeader('Content-Type', 'application/json');
            xhr.upload.onprogress = tell('upload');
            xhr.onprogress = tell('request');
            xhr.onload = event => resolve(tell('request')(event));
            xhr.onerror = xhr.onabort = event => resolve(tell('request')(event));
            xhr.send(body);

            return promise.then(() => ({xhr, seen}));
        }

        // a timer does not run past a request that is on its way
        const order = [];

        background.setTimeout(() => order.push('the timer'), 30_000);

        const {xhr, seen} = await send('POST', 'https://api.example.com/gists', '{"a":"é"}');

        order.push('the answer');
        await profile.settled();

        assert.deepEqual(order, ['the answer', 'the timer']);
        assert.deepEqual(requests, [{method: 'POST', url: 'https://api.example.com/gists', accept: 'application/json', contentType: 'application/json', body: '{"a":"é"}'}]);
        assert.deepEqual(seen, [
            'upload progress 10/10 computable:true of the request:false',
            'request progress 11/11 computable:true of the request:true',
            'request load 11/11 computable:true of the request:true',
        ]);
        assert.deepEqual([xhr.status, xhr.statusText, xhr.responseText], [201, 'Created', '{"ok":true}']);
        assert.equal(xhr.getAllResponseHeaders(), 'content-length: 11\r\ncontent-type: text/plain;charset=UTF-8\r\nx-a: 1\r\nx-b: 2\r\n');

        // a request without a body tells nothing of an upload; the network that fails is the error of the request
        const failed = await send('GET', 'https://api.example.com/down/now', null);

        assert.deepEqual(failed.seen, ['request error 0/0 computable:false of the request:true']);
        assert.deepEqual([failed.xhr.status, failed.xhr.responseText, failed.xhr.getAllResponseHeaders()], [0, '', '']);

        // what the add-on does not use is not modeled, and neither is an address without a handler
        const other = new XMLHttpRequest;

        throwsNotModeled(profile, () => other.readyState, /XMLHttpRequest\.readyState/);
        throwsNotModeled(profile, () => other.upload.onload = () => {}, /XMLHttpRequestUpload\.onload/);
        throwsNotModeled(profile, () => other.open('GET', 'https://example.org/', false), /synchronous/);
        other.open('GET', 'https://example.org/');
        throwsNotModeled(profile, () => other.send(), /without a handler of profile\.network/);
        assert.throws(() => new XMLHttpRequest().send(), {name: 'InvalidStateError'});

        // a page closed while its request is on the way gets no event
        const page = profile.addon.open('/options/options.html');
        const closed = new page.XMLHttpRequest;
        const got = [];

        closed.open('GET', 'https://api.example.com/gists');
        closed.onload = closed.onerror = () => got.push('an event');
        closed.send();
        page.close();
        await profile.settled();

        assert.deepEqual(got, []);
    });

    test('the windows and the tabs of launch: profile.tab, what a tab and a window tell of themselves, the scenes launch refuses (the Firefox sources, ext-tabs-base.js)', async t => {
        const profile = launch(t, {
            containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}],
            windows: [
                {
                    session: {groupId: 7},
                    tabs: [
                        {name: 'pinned', url: 'https://example.com/pinned', pinned: true},
                        {name: 'a', url: 'https://example.com/a', title: 'A', favIconUrl: 'https://example.com/a.png'},
                        {name: 'hidden', url: 'https://example.com/hidden', hidden: true, discarded: true, muted: true, cookieStoreId: 'firefox-container-6'},
                    ],
                },
                {type: 'popup', focused: true, tabs: [{name: 'page', url: '/manage/manage.html', session: {groupId: 1}}]},
            ],
        });
        const started = profile.time;
        const {browser} = profile.addon.background();
        const [first, second] = await browser.windows.getAll({populate: true});
        const [pinned, a, hidden] = first.tabs;

        // the place, the size and the title of a window are props of the stub
        assert.deepEqual(Object.keys(first), ['id', 'focused', 'top', 'left', 'width', 'height', 'incognito', 'type', 'state', 'alwaysOnTop', 'title', 'tabs']);
        assert.deepEqual([first.focused, first.incognito, first.type, first.state, first.alwaysOnTop], [false, false, 'normal', 'normal', false]);
        assert.deepEqual(first.tabs.map(tab => tab.id), ['pinned', 'a', 'hidden'].map(name => profile.tab(name)));
        assert.deepEqual(a, {
            id: profile.tab('a'),
            index: 1,
            windowId: first.id,
            highlighted: false,
            active: false,
            attention: false,
            pinned: false,
            status: 'complete',
            hidden: false,
            discarded: false,
            incognito: false,
            width: 1280,
            height: 640,
            lastAccessed: started,
            audible: false,
            autoDiscardable: true,
            mutedInfo: {muted: false},
            isArticle: undefined,
            isInReaderMode: false,
            sharingState: {camera: false, microphone: false, screen: undefined},
            successorTabId: -1,
            groupId: -1,
            splitViewId: -1,
            cookieStoreId: 'firefox-default',
            url: 'https://example.com/a',
            title: 'A',
            favIconUrl: 'https://example.com/a.png',
        });

        // the first tab that is visible and loaded is the active one
        assert.deepEqual([pinned.active, pinned.pinned, 'favIconUrl' in pinned], [true, true, false]);
        assert.deepEqual([hidden.hidden, hidden.discarded, hidden.cookieStoreId, hidden.mutedInfo], [true, true, 'firefox-container-6', {muted: true, reason: 'user'}]);
        assert.deepEqual([second.type, second.focused, second.tabs[0].url], ['popup', true, `moz-extension://${profile.addon.uuid}/manage/manage.html`]);

        // the values of the sessions of launch
        assert.equal(await browser.sessions.getWindowValue(first.id, 'groupId'), 7);
        assert.equal(await browser.sessions.getTabValue(profile.tab('page'), 'groupId'), 1);
        assert.throws(() => profile.tab('nobody'), /launch named no such tab/);

        // without windows: one normal window in focus with one tab on about:blank
        const [{type, focused, tabs: [{url, active}]}, ...others] = await launch(t).addon.background().browser.windows.getAll({populate: true});

        assert.deepEqual([type, focused, url, active, others.length], ['normal', true, 'about:blank', true, 0]);

        for (const [windows, message] of [
            [[{tabs: []}], /Invalid value of "tabs"/],
            [[{tabs: [{}, {pinned: true}]}], /the pinned tabs of a window come first/],
            [[{tabs: [{active: true}, {active: true}]}], /a window has one active tab/],
            [[{tabs: [{hidden: true}]}], /a tab that is visible and loaded/],
            [[{tabs: [{hidden: true, active: true}]}], /"hidden" excludes "active"/],
            [[{tabs: [{color: 'red'}]}], /Unknown key "color" in a tab of launch/],
            [[{tabs: [{name: 'twin'}, {name: 'twin'}]}], /two tabs are named "twin"/],
            [[{tabs: [{}], focused: true}, {tabs: [{}], focused: true}], /one window is in focus/],
            [[{tabs: [{cookieStoreId: 'firefox-container-9'}]}], /is not a container of the profile/],
        ]) {
            assert.throws(() => launch(t, {windows}), message);
        }
    });

    test('tabs.query: the filters the add-on uses, the windows of a query (BEHAVIOR-CREATE-TABS.md §61; the Firefox sources, ext-tabs-base.js)', async t => {
        const profile = launch(t, {
            windows: [
                {tabs: [{name: 'p', pinned: true}, {name: 'a', active: true}, {name: 'b'}, {name: 'h', hidden: true}, {name: 'lazy', url: 'https://example.com/', discarded: true}]},
                {type: 'popup', tabs: [{name: 'x'}]},
            ],
        });
        const background = profile.addon.background();
        const {browser} = background;
        const names = new Map(['p', 'a', 'b', 'h', 'lazy', 'x'].map(name => [profile.tab(name), name]));
        const query = async queryInfo => (await browser.tabs.query(queryInfo)).map(tab => names.get(tab.id)).join(' ');
        const {windowId} = await browser.tabs.get(profile.tab('a'));

        assert.equal(await query({}), 'p a b h lazy x');
        assert.equal(await query({windowType: 'normal'}), 'p a b h lazy');
        assert.equal(await query({windowId}), 'p a b h lazy');
        assert.equal(await query({windowId: browser.windows.WINDOW_ID_CURRENT}), 'p a b h lazy', 'for the background the current window is the one in focus');
        assert.equal(await query({currentWindow: true}), 'p a b h lazy');
        assert.equal(await query({lastFocusedWindow: false}), 'x');
        assert.equal(await query({windowId: 999}), '');
        assert.equal(await query({pinned: true}), 'p');
        assert.equal(await query({pinned: false, windowType: 'normal'}), 'a b h lazy');
        assert.equal(await query({windowId, pinned: false, hidden: false}), 'a b lazy');
        assert.equal(await query({windowId, hidden: true}), 'h');
        assert.equal(await query({active: true}), 'a x');
        assert.equal(await query({windowId, pinned: false, hidden: false, highlighted: true}), 'a');
        assert.equal(await query({discarded: false, windowType: 'normal'}), 'p a b h');
        assert.equal(await query({index: 0}), 'p x');
        assert.equal(await query({status: 'complete', muted: false, cookieStoreId: 'firefox-default', pinned: null}), 'p a b h lazy x');
        assert.equal(await query({cookieStoreId: ['firefox-container-6']}), '');

        throwsNotModeled(profile, () => browser.tabs.query({title: 'a*'}), /a query by title/);
        throwsNotModeled(profile, () => browser.tabs.query({attention: true}), /the attention of the arguments/);
        throwsSchemaError(() => browser.tabs.query({favIconUrl: 'x'}), 'Type error for parameter queryInfo (Unexpected property "favIconUrl") for tabs.query.');
        throwsSchemaError(() => browser.tabs.query(), 'Incorrect argument types for tabs.query.');
    });

    test('windows: the window of a page and the one in focus, a new window with its events before the answer and its loads after it, a window that closes: R22.01-R22.03, R44.16-R44.20 (BEHAVIOR-CREATE-TABS.md §6, §26, §27, §61, §66, §67; BEHAVIOR-REMOVE-TABS.md §6; BEHAVIOR-ERRORS.md §1; the Firefox sources, ext-windows.js)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['c*']]});
        const {profile, browser, names} = scene;
        const [first, second] = scene.windowIds;
        const page = profile.addon.open('/manage/manage.html');
        const log = watchStrip(scene, ['tabs.onCreated', 'tabs.onActivated', 'tabs.onUpdated', 'tabs.onRemoved', 'windows.onCreated', 'windows.onRemoved', 'windows.onFocusChanged']);
        const idOf = async promise => (await promise).id;

        // the window in focus is the current one of the background; a page has the window it is shown in
        assert.deepEqual([await idOf(browser.windows.getCurrent()), await idOf(browser.windows.getLastFocused())], [first, first]);

        // R44.18: a window that takes the focus tells it before the answer; one that has it, and focused: false, tell nothing
        assert.equal((await log.call('windows.update', browser.windows.update(second, {focused: true, titlePreface: 'Preface - '}))).title.startsWith('Preface - '), true);
        assert.deepEqual(log.take(), [`windows.onFocusChanged  window ${second}`, 'windows.update  resolved']);
        assert.deepEqual([await idOf(browser.windows.getCurrent()), await idOf(browser.windows.getLastFocused())], [second, second]);
        assert.deepEqual([await idOf(page.browser.windows.getCurrent()), await idOf(page.browser.windows.get(browser.windows.WINDOW_ID_CURRENT))], [first, first]);
        assert.equal((await browser.windows.get(first)).focused, false);
        await browser.windows.update(second, {focused: true});
        assert.equal((await browser.windows.update(second, {focused: false})).focused, true);
        await profile.settled();
        assert.deepEqual(log.take(), [], 'a window in focus already, and focused: false');

        // one url (R22.01): tabs.onCreated of the tab, on about:blank, tabs.onActivated, windows.onCreated, the focus, then
        // the answer and the load
        const oneUrl = await log.call('windows.create', browser.windows.create({url: urlOf('n')}));

        {
            names.set(oneUrl.tabs[0].id, 'n');

            assert.deepEqual([oneUrl.type, oneUrl.focused, oneUrl.tabs.map(tab => tab.url)], ['normal', true, ['about:blank']]);
            assert.deepEqual(log.take(), [
                'tabs.onCreated  n  index:0 active:true url:about:blank status:complete discarded:false',
                'tabs.onActivated  n  previous:-',
                'windows.onCreated  type:normal focused:false',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${oneUrl.id}`,
                'windows.create  resolved',
            ]);

            await profile.settled();

            assert.deepEqual(log.take(), [
                'tabs.onUpdated  n  {status: loading}',
                `tabs.onUpdated  n  {status: loading, url: ${urlOf('n')}}`,
                'tabs.onUpdated  n  {status: complete}',
            ]);
        }

        // without a url (R22.03) the page is the home page
        {
            const created = await browser.windows.create();

            await profile.settled();

            assert.deepEqual((await browser.tabs.get(created.tabs[0].id)).url, 'about:home');
            log.take();
            await browser.windows.update(oneUrl.id, {focused: true});
            log.take();
        }

        // two pages of the add-on, the log of R44.19: the focus comes before the second tab, everything before the answer;
        // while it loads, a tab of a new window on a page of the add-on tells about:blank once more
        {
            const pageOf = name => `moz-extension://${profile.addon.uuid}/manage/manage.html?tab=${name}`;
            const created = await log.call('windows.create', browser.windows.create({url: ['a2', 'b2'].map(pageOf)}));

            created.tabs.forEach((tab, index) => names.set(tab.id, ['a2', 'b2'][index]));

            assert.deepEqual(log.take(), [
                'tabs.onCreated  a2  index:0 active:true url:about:blank status:complete discarded:false',
                'tabs.onActivated  a2  previous:-',
                'windows.onCreated  type:normal focused:false',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${created.id}`,
                'tabs.onCreated  b2  index:1 active:false url:about:blank status:complete discarded:false',
                'windows.create  resolved',
            ]);

            await profile.settled();

            const loads = log.take();

            assert.deepEqual(loads.filter(line => line.includes('  a2  ')), [
                'tabs.onUpdated  a2  {status: loading}',
                'tabs.onUpdated  a2  {status: loading, url: about:blank}',
                `tabs.onUpdated  a2  {status: loading, url: ${pageOf('a2')}}`,
                'tabs.onUpdated  a2  {status: complete}',
            ]);
            assert.deepEqual(loads.filter(line => line.includes('  b2  ')), [
                'tabs.onUpdated  b2  {status: complete, url: about:blank}',
                'tabs.onUpdated  b2  {status: loading}',
                'tabs.onUpdated  b2  {status: loading, url: about:blank}',
                `tabs.onUpdated  b2  {status: loading, url: ${pageOf('b2')}}`,
                'tabs.onUpdated  b2  {status: complete}',
            ]);

            // R44.16: the window in focus closes - its events, the answer, then no window in focus and the window that
            // was in focus before it
            await log.call('windows.remove', browser.windows.remove(created.id));
            await profile.settled();

            assert.deepEqual(log.take(), [
                'tabs.onRemoved  a2  isWindowClosing:true',
                'tabs.onRemoved  b2  isWindowClosing:true',
                'windows.onRemoved  closed',
                'windows.remove  resolved',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${oneUrl.id}`,
            ]);
            assert.equal(await idOf(browser.windows.getLastFocused()), oneUrl.id);
        }

        // several urls (R22.02): the other tabs are born after windows.onCreated and tell about:blank before they load; any
        // type but normal is a popup window
        {
            const created = await browser.windows.create({url: ['t1', 't2', 't3'].map(urlOf), type: 'panel'});
            const [t1, t2, t3] = created.tabs;

            for (const [index, tab] of created.tabs.entries()) {
                names.set(tab.id, `t${index + 1}`);
            }

            assert.deepEqual([created.type, t1.active, t2.active, t3.index], ['popup', true, false, 2]);
            assert.deepEqual(log.take(), [
                'tabs.onCreated  t1  index:0 active:true url:about:blank status:complete discarded:false',
                'tabs.onActivated  t1  previous:-',
                'windows.onCreated  type:popup focused:false',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${created.id}`,
                'tabs.onCreated  t2  index:1 active:false url:about:blank status:complete discarded:false',
                'tabs.onCreated  t3  index:2 active:false url:about:blank status:complete discarded:false',
            ]);

            await profile.settled();

            const loads = log.take();

            assert.deepEqual(loads.filter(line => line.includes('  t1  ')), [
                'tabs.onUpdated  t1  {status: loading}',
                `tabs.onUpdated  t1  {status: loading, url: ${urlOf('t1')}}`,
                'tabs.onUpdated  t1  {status: complete}',
            ]);
            assert.deepEqual(loads.filter(line => line.includes('  t3  ')), [
                'tabs.onUpdated  t3  {status: complete, url: about:blank}',
                'tabs.onUpdated  t3  {status: loading}',
                `tabs.onUpdated  t3  {status: loading, url: ${urlOf('t3')}}`,
                'tabs.onUpdated  t3  {status: complete}',
            ]);

            // a popup window is left out by the type alone (§61)
            assert.equal((await browser.windows.getAll()).length, 5);
            assert.deepEqual((await browser.windows.getAll({windowTypes: ['normal']})).map(win => win.type), ['normal', 'normal', 'normal', 'normal']);
            assert.deepEqual((await browser.tabs.query({windowType: 'popup'})).map(tab => tab.id), [t1.id, t2.id, t3.id]);

            // the window closes: its tabs with isWindowClosing, then windows.onRemoved, all before the answer
            await log.call('windows.remove', browser.windows.remove(created.id));
            await profile.settled();

            assert.deepEqual(log.take(), [
                'tabs.onRemoved  t1  isWindowClosing:true',
                'tabs.onRemoved  t2  isWindowClosing:true',
                'tabs.onRemoved  t3  isWindowClosing:true',
                'windows.onRemoved  closed',
                'windows.remove  resolved',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${oneUrl.id}`,
            ]);
        }

        // what is refused, and what no fact covers
        await assert.rejects(browser.windows.get(2147483647), {message: 'Invalid window ID: 2147483647', fileName: 'undefined', lineNumber: 0, stack: ''});
        await assert.rejects(browser.windows.update(999, {focused: true}), {message: 'Invalid window ID: 999'});
        await assert.rejects(browser.windows.remove(999), {message: 'Invalid window ID: 999'});
        await assert.rejects(browser.windows.create({incognito: true}), {message: 'Extension does not have permission for incognito mode'});
        await assert.rejects(browser.windows.create({url: 'about:newtab'}), {message: 'Illegal URL: about:newtab'});
        await assert.rejects(browser.windows.create({url: [urlOf('ok'), 'about:config']}), {message: 'Illegal URL: about:config'});
        throwsNotModeled(profile, () => browser.windows.create({width: 100}), /the geometry of a window/);
        throwsNotModeled(profile, () => browser.windows.create({focused: false}), /without the focus/);
        await assert.rejects(browser.windows.create({width: 100, state: 'minimized'}), {message: '"state": "minimized" may not be combined with "left", "top", "width", or "height"'});
        await assert.rejects(browser.windows.update(first, {top: 0, state: 'maximized'}), {message: '"state": "maximized" may not be combined with "left", "top", "width", or "height"'});
        throwsNotModeled(profile, () => browser.windows.update(first, {state: 'minimized'}), /a state that is not normal/);
        throwsSchemaError(() => browser.windows.get(), 'Incorrect argument types for windows.get.');
        assert.equal((await browser.windows.getAll()).length, 4, 'a refused window is not there');

        // the page of a tab is gone with its window; a window that is not in focus closes without a word of the focus
        // (R44.17); the last window of the browser does not close here
        log.take();
        await log.call('windows.remove', browser.windows.remove(first));
        await profile.settled();

        assert.equal(page.closed, true);
        assert.deepEqual(log.take().filter(line => line.startsWith('windows.')), ['windows.onRemoved  closed', 'windows.remove  resolved']);

        for (const win of (await browser.windows.getAll()).slice(1)) {
            await browser.windows.remove(win.id);
        }

        throwsNotModeled(profile, () => browser.windows.remove(browser.windows.WINDOW_ID_CURRENT), /the browser quits/);
    });

    test('tabs.create, where a new tab lands: the tables of R5.06-R5.23, R5.35 and R5.38 (BEHAVIOR-CREATE-TABS.md §1, §2, §4, §5, §11)', async t => {
        const many = names => scene => Promise.all(names.map(name => typeof name === 'string' ? scene.create(name) : scene.create(...name)));
        const patterns = [
            {
                title: 'a parallel batch, no index',
                cells: ['w1', 'w2', 'w3*', 'w4'],
                run: many(['n0', 'n1', 'n2']),
                afterCurrent: ['w1', 'w2', 'w3*', 'n2', 'n1', 'n0', 'w4'],
                atEnd: ['w1', 'w2', 'w3*', 'w4', 'n0', 'n1', 'n2'],
            },
            {
                title: 'a sequential batch, no index',
                cells: ['w1', 'w2', 'w3*', 'w4'],
                async run(scene) {
                    for (const name of ['n0', 'n1', 'n2']) {
                        await scene.create(name);
                    }
                },
                afterCurrent: ['w1', 'w2', 'w3*', 'n2', 'n1', 'n0', 'w4'],
                atEnd: ['w1', 'w2', 'w3*', 'w4', 'n0', 'n1', 'n2'],
            },
            {
                title: 'a parallel batch, no index, n1 active',
                cells: ['w1', 'w2', 'w3*', 'w4'],
                run: many(['n0', ['n1', {active: true}], 'n2']),
                afterCurrent: ['w1', 'w2', 'w3', 'n1*', 'n2', 'n0', 'w4'],
                atEnd: ['w1', 'w2', 'w3', 'w4', 'n0', 'n1*', 'n2'],
            },
            {
                title: 'a parallel batch, an explicit index',
                cells: ['s0', 'w1', 'w2*', 'w3', 'w4'],
                run: many([['n0', {index: 5}], ['n1', {index: 6}], ['n2', {index: 7}]]),
                atEnd: ['s0', 'w1', 'w2*', 'w3', 'w4', 'n0', 'n1', 'n2'],
            },
            {
                title: 'a parallel batch, an explicit index, n1 active',
                cells: ['s0', 'w1', 'w2*', 'w3', 'w4'],
                run: many([['n0', {index: 5}], ['n1', {index: 6, active: true}], ['n2', {index: 7}]]),
                atEnd: ['s0', 'w1', 'w2', 'w3', 'w4', 'n0', 'n1*', 'n2'],
            },
            {
                title: 'an explicit index out of order, clamped',
                cells: ['a*', 'b'],
                async run(scene) {
                    await scene.create('i4', {index: 4});
                    await scene.create('i2', {index: 2});
                    await scene.create('i3', {index: 3});
                },
                atEnd: ['a*', 'b', 'i2', 'i3', 'i4'],
            },
            {
                title: 'five tabs, no index (R5.38)',
                cells: ['s0', 'w1', 'w2*', 'w3', 'w4'],
                run: many(['n0', 'n1', 'n2', 'n3', 'n4']),
                afterCurrent: ['s0', 'w1', 'w2*', 'n4', 'n3', 'n2', 'n1', 'n0', 'w3', 'w4'],
                atEnd: ['s0', 'w1', 'w2*', 'w3', 'w4', 'n0', 'n1', 'n2', 'n3', 'n4'],
            },
            {
                title: 'five tabs, no index, n2 active (R5.35)',
                cells: ['s0', 'w1', 'w2*', 'w3', 'w4'],
                run: many(['n0', 'n1', ['n2', {active: true}], 'n3', 'n4']),
                afterCurrent: ['s0', 'w1', 'w2', 'n2*', 'n4', 'n3', 'n1', 'n0', 'w3', 'w4'],
                atEnd: ['s0', 'w1', 'w2', 'w3', 'w4', 'n0', 'n1', 'n2*', 'n3', 'n4'],
            },
        ];

        for (const newTabPosition of ['atEnd', 'afterCurrent', 'relatedAfterCurrent']) {
            for (const pattern of patterns) {
                const scene = buildScene(t, pattern.cells, {browserSettings: {newTabPosition}});

                await pattern.run(scene);

                assert.deepEqual(await scene.strip(), pattern[newTabPosition] ?? pattern.atEnd, `${newTabPosition}: ${pattern.title}`);
            }
        }
    });

    test('tabs.create among hidden and pinned tabs, with an opener, in another window: R5.02, R5.24, R5.25, R5.41-R5.43, R10.04, R14.02 (BEHAVIOR-CREATE-TABS.md §3, §6, §9, §13, §14, §15; BEHAVIOR-OPENER.md §12, §13)', async t => {
        // R5.02: the hidden tabs take indexes
        {
            const scene = buildScene(t, ['t1*', 't2(h)', 't3(h)', 't4(h)', 't5', 't6']);

            await scene.create('inserted', {index: 2});

            assert.deepEqual(await scene.strip(), ['t1*', 't2(h)', 'inserted', 't3(h)', 't4(h)', 't5', 't6']);
        }

        // R5.41, R5.42: without an index a tab lands at the real end, past a hidden tail
        for (const newTabPosition of ['atEnd', 'relatedAfterCurrent']) {
            const scene = buildScene(t, ['v1*', 'v2', 'v3', 'h1(h)', 'h2(h)', 'h3(h)'], {browserSettings: {newTabPosition}});

            await scene.create('n1');
            assert.deepEqual(await scene.strip(), ['v1*', 'v2', 'v3', 'h1(h)', 'h2(h)', 'h3(h)', 'n1'], newTabPosition);
            await scene.create('n2');
            assert.deepEqual(await scene.strip(), ['v1*', 'v2', 'v3', 'h1(h)', 'h2(h)', 'h3(h)', 'n1', 'n2'], newTabPosition);
        }

        // R5.43: afterCurrent with the active tab right before the hidden tail; a visible tab beyond a hidden one is not measured
        {
            const scene = buildScene(t, ['v1', 'v2', 'v3*', 'h1(h)', 'h2(h)', 'h3(h)'], {browserSettings: {newTabPosition: 'afterCurrent'}});
            const unmeasured = buildScene(t, ['v1*', 'h1(h)', 'v2'], {browserSettings: {newTabPosition: 'afterCurrent'}});

            await scene.create('n1');

            assert.deepEqual(await scene.strip(), ['v1', 'v2', 'v3*', 'h1(h)', 'h2(h)', 'h3(h)', 'n1']);
            throwsNotModeled(unmeasured.profile, () => unmeasured.browser.tabs.create({windowId: unmeasured.windowId}), /a hidden tab right after the active one/);
        }

        // R10.04: an index among the pinned tabs is the first slot after them, in the answer and in tabs.onCreated, no move
        {
            const scene = buildScene(t, ['p1*(p)', 'p2(p)', 'a', 'b']);
            const log = watchStrip(scene, ['tabs.onCreated', 'tabs.onMoved']);
            const n0 = await scene.create('n0', {index: 0});

            assert.deepEqual(await scene.strip(), ['p1*(p)', 'p2(p)', 'n0', 'a', 'b']);

            const n1 = await scene.create('n1', {index: 1});

            assert.deepEqual(await scene.strip(), ['p1*(p)', 'p2(p)', 'n1', 'n0', 'a', 'b']);
            assert.deepEqual([n0.index, n0.pinned, n1.index, n1.pinned], [2, false, 2, false]);
            assert.deepEqual(log.take(), [
                'tabs.onCreated  n0  index:2 active:false url:about:blank status:complete discarded:false',
                'tabs.onCreated  n1  index:2 active:false url:about:blank status:complete discarded:false',
            ]);
        }

        // R14.02: under relatedAfterCurrent a tab with an opener lands right after it, an index wins; R16.02, R16.03: an opener
        // of another window or one that is closed refuses the tab
        {
            const scene = buildScene(t, ['p*', 'a', 'b'], {others: [['w*']]});
            const {browser} = scene;
            const opener = name => ({openerTabId: scene.id(name)});

            const c1 = await scene.create('c1', opener('p'));

            assert.deepEqual(await scene.strip(), ['p*', 'c1', 'a', 'b']);
            await scene.create('c2', opener('a'));
            assert.deepEqual(await scene.strip(), ['p*', 'c1', 'a', 'c2', 'b']);
            await scene.create('c3', {...opener('p'), index: 0});
            assert.deepEqual(await scene.strip(), ['c3', 'p*', 'c1', 'a', 'c2', 'b']);
            await scene.create('c4', {...opener('p'), index: 6});
            assert.deepEqual(await scene.strip(), ['c3', 'p*', 'c1', 'a', 'c2', 'b', 'c4']);
            assert.deepEqual([c1.openerTabId, (await browser.tabs.get(c1.id)).openerTabId, (await browser.tabs.query({openerTabId: scene.id('p')})).length], [scene.id('p'), scene.id('p'), 3]);

            throwsNotModeled(scene.profile, () => browser.tabs.create(opener('p')), /for an opener that has a tab of its own/);
            await assert.rejects(scene.create('c6', opener('w')), {message: 'Opener tab must be in the same window as the tab being created'});
            await assert.rejects(browser.tabs.create({windowId: scene.windowIds[1], ...opener('p')}), {message: 'Opener tab must be in the same window as the tab being created'});
            await browser.tabs.remove(scene.id('b'));
            await assert.rejects(scene.create('c7', {...opener('b'), index: 1}), {message: `Invalid tab ID: ${scene.id('b')}`});
            assert.deepEqual(await scene.strip(), ['c3', 'p*', 'c1', 'a', 'c2', 'c4']);

            // the link of a tab whose opener closed is gone (BEHAVIOR-OPENER.md §6)
            await browser.tabs.remove(scene.id('a'));
            assert.deepEqual(await scene.links(), ['c3→p', 'p*', 'c1→p', 'c2', 'c4→p']);
        }

        // R5.24, R5.25: without a windowId the tab goes to the window in focus; afterCurrent works in a window that is not
        {
            const scene = buildScene(t, ['w1', 'w2', 'w3*', 'w4'], {others: [['other*']], browserSettings: {newTabPosition: 'afterCurrent'}});
            const {browser} = scene;

            await browser.windows.update(scene.windowIds[1], {focused: true});

            const created = await browser.tabs.create({url: urlOf('nowin'), active: false});

            await scene.create('n0');

            assert.deepEqual([created.windowId, created.index], [scene.windowIds[1], 1]);
            assert.deepEqual(await scene.strip(), ['w1', 'w2', 'w3*', 'n0', 'w4']);
        }
    });

    test('tabs born pinned or muted, and the next tab of an opener: R44.01-R44.06, R44.14 (BEHAVIOR-CREATE-TABS.md §64, §65; BEHAVIOR-OPENER.md §19)', async t => {
        const watch = scene => watchStrip(scene, ['tabs.onCreated', 'tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated'], {
            'tabs.onCreated': tab => `${scene.names.get(tab.id)}  index:${tab.index} active:${tab.active} pinned:${tab.pinned} muted:${tab.mutedInfo.muted} discarded:${tab.discarded}`,
        });
        const createLogged = (scene, log, name, properties) => log.call(`tabs.create  ${name}`, scene.create(name, properties));
        const born = (name, state) => [`tabs.onCreated  ${name}  ${state}`, `tabs.onUpdated  ${name}  {pinned: true}`, `tabs.create  ${name}  resolved`];
        const withoutLoads = lines => lines.filter(line => !line.includes('{status: '));

        // R44.01-R44.03: without an index a pinned tab lands at the end of the pinned ones, whatever newTabPosition says, a
        // parallel batch in the order of its calls; tabs.onCreated tells the pin, tabs.onUpdated repeats it, no tabs.onMoved
        for (const newTabPosition of ['atEnd', 'afterCurrent', 'relatedAfterCurrent']) {
            const scene = buildScene(t, ['a', 'b*', 'c'], {browserSettings: {newTabPosition}});
            const log = watch(scene);

            await createLogged(scene, log, 'pin1', {pinned: true});
            await createLogged(scene, log, 'pin2', {pinned: true});
            await Promise.all(['pin3', 'pin4', 'pin5'].map(name => createLogged(scene, log, name, {pinned: true})));

            assert.deepEqual(await scene.strip(), ['pin1(p)', 'pin2(p)', 'pin3(p)', 'pin4(p)', 'pin5(p)', 'a', 'b*', 'c'], newTabPosition);
            assert.deepEqual(withoutLoads(log.take()), ['pin1', 'pin2', 'pin3', 'pin4', 'pin5'].flatMap((name, index) => born(name, `index:${index} active:false pinned:true muted:false discarded:false`)), newTabPosition);
        }

        // R44.04: an index among the pinned tabs is kept, one beyond them is the end of the pinned ones
        {
            const scene = buildScene(t, ['p1*(p)', 'p2(p)', 'a', 'b']);
            const log = watch(scene);
            const n0 = await createLogged(scene, log, 'n0', {pinned: true, index: 0});
            const n4 = await createLogged(scene, log, 'n4', {pinned: true, index: 4});
            const n1 = await createLogged(scene, log, 'n1', {pinned: true, index: 1});

            assert.deepEqual([n0.index, n4.index, n1.index], [0, 3, 1]);
            assert.deepEqual(await scene.strip(), ['n0(p)', 'n1(p)', 'p1*(p)', 'p2(p)', 'n4(p)', 'a', 'b']);
            assert.deepEqual(withoutLoads(log.take()), [['n0', 0], ['n4', 3], ['n1', 1]].flatMap(([name, index]) => born(name, `index:${index} active:false pinned:true muted:false discarded:false`)));
        }

        // R44.05, a tab born pinned and active: the pin is told before tabs.onActivated
        {
            const scene = buildScene(t, ['a*', 'b', 'h(h)']);
            const log = watch(scene);

            await createLogged(scene, log, 'temp', {url: 'about:blank', pinned: true, active: true, index: 0});

            assert.deepEqual(await scene.strip(), ['temp*(p)', 'a', 'b', 'h(h)']);
            assert.deepEqual(log.take(), [
                'tabs.onCreated  temp  index:0 active:true pinned:true muted:false discarded:false',
                'tabs.onUpdated  temp  {pinned: true}',
                'tabs.onActivated  temp  previous:a',
                'tabs.create  temp  resolved',
            ]);
        }

        // R44.06: a tab born muted tells it in tabs.onCreated, and tabs.onUpdated repeats it before the answer
        {
            const scene = buildScene(t, ['a*', 'b']);
            const log = watch(scene);
            const mutedInfo = {muted: true, reason: 'extension', extensionId: ADDON_ID};
            const m1 = await createLogged(scene, log, 'm1', {muted: true});
            const m2 = await createLogged(scene, log, 'm2', {muted: true, discarded: true, title: 'm2'});
            const m3 = await createLogged(scene, log, 'm3', {muted: false});

            assert.deepEqual([m1.mutedInfo, m2.mutedInfo, m3.mutedInfo], [mutedInfo, mutedInfo, {muted: false}]);
            assert.deepEqual(withoutLoads(log.take()), [
                'tabs.onCreated  m1  index:2 active:false pinned:false muted:true discarded:false',
                `tabs.onUpdated  m1  {mutedInfo: ${JSON.stringify(mutedInfo)}}`,
                'tabs.create  m1  resolved',
                'tabs.onCreated  m2  index:3 active:false pinned:false muted:true discarded:true',
                `tabs.onUpdated  m2  {mutedInfo: ${JSON.stringify(mutedInfo)}}`,
                'tabs.create  m2  resolved',
                'tabs.onCreated  m3  index:4 active:false pinned:false muted:false discarded:false',
                'tabs.create  m3  resolved',
            ]);
            await scene.profile.settled();
            assert.deepEqual((await scene.browser.tabs.get(m2.id)).mutedInfo, mutedInfo);
        }

        // R44.14: the next tab of an opener lands after the one before it, a tab without a link created at an index changes
        // nothing, and once the active tab left the opener and came back the next one stands right after the opener
        {
            const scene = buildScene(t, ['p*', 'a', 'b']);
            const {profile, browser} = scene;
            const child = name => scene.create(name, {openerTabId: scene.id('p')});

            await child('c1');
            await child('c2');
            assert.deepEqual(await scene.strip(), ['p*', 'c1', 'c2', 'a', 'b']);
            await scene.create('f', {index: 1});
            await child('c3');
            assert.deepEqual(await scene.strip(), ['p*', 'f', 'c1', 'c2', 'c3', 'a', 'b']);
            await browser.tabs.update(scene.id('a'), {active: true});
            await browser.tabs.update(scene.id('p'), {active: true});
            await child('c4');
            assert.deepEqual(await scene.strip(), ['p*', 'c4', 'f', 'c1', 'c2', 'c3', 'a', 'b']);

            // what was not measured: the active tab left the opener and did not come back; the last tab of the opener is gone
            const unmeasured = () => throwsNotModeled(profile, () => browser.tabs.create({windowId: scene.windowId, active: false, openerTabId: scene.id('p')}), /for an opener that has a tab of its own/);

            await browser.tabs.update(scene.id('a'), {active: true});
            unmeasured();
            await browser.tabs.update(scene.id('p'), {active: true});
            await browser.tabs.remove((await child('c5')).id);
            unmeasured();
        }

        // the same memory, where it was not measured: an opener that is not the active tab, a tab without a link created
        // anywhere but right after the opener, a tab pinned in between
        for (const [cells, disturb] of [
            [['p', 'x*', 'a'], () => {}],
            [['p*', 'a', 'b'], scene => scene.create('f', {index: 2})],
            [['p*', 'a', 'b'], async scene => {
                await scene.browser.tabs.update(scene.id('a'), {pinned: true});
                await scene.browser.tabs.update(scene.id('a'), {pinned: false});
            }],
        ]) {
            const scene = buildScene(t, cells);

            await scene.create('c1', {openerTabId: scene.id('p')});
            await disturb(scene);
            throwsNotModeled(scene.profile, () => scene.browser.tabs.create({windowId: scene.windowId, active: false, openerTabId: scene.id('p')}), /for an opener that has a tab of its own/);
        }

        // a pinned tab without an index while the active tab is pinned is not measured
        {
            const scene = buildScene(t, ['q*(p)', 'a']);

            throwsNotModeled(scene.profile, () => scene.browser.tabs.create({windowId: scene.windowId, pinned: true, active: false}), /while the active tab is pinned/);
        }
    });

    test('tabs.create, what is accepted and what is refused: R20.01, R20.02, R20.05, R36.01 (BEHAVIOR-CREATE-TABS.md §16, §17, §20, §60)', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const {browser} = profile.addon.background();
        const ownPage = `moz-extension://${profile.addon.uuid}/manage/manage.html?tab=own`;
        const accepted = {
            blank: 'about:blank',
            ftp: 'ftp://example.com/',
            view: 'view-source:https://example.com/',
            own: ownPage,
            http: 'https://example.com/',
            nourl: undefined,
        };
        const refused = [
            'about:newtab',
            'about:home',
            'about:config',
            'about:addons',
            'about:reader?url=https%3A%2F%2Fexample.com%2F',
            'data:text/plain,hello',
            'data:image/png;base64,AAAA',
            'file:///',
            'javascript:void(0)',
            'chrome://browser/content/browser.xhtml',
            'view-source:file:///',
        ];

        for (const cookieStoreId of ['firefox-default', 'firefox-container-6']) {
            const created = {};

            for (const [name, url] of Object.entries(accepted)) {
                created[name] = await browser.tabs.create({url, cookieStoreId, active: false});
            }

            for (const url of refused) {
                await assert.rejects(browser.tabs.create({url, cookieStoreId}), {message: `Illegal URL: ${url}`, fileName: 'undefined'});
            }

            await profile.settled();

            const settled = Object.fromEntries(await Promise.all(Object.entries(created).map(async ([name, {id}]) => [name, await browser.tabs.get(id)])));

            assert.deepEqual(Object.values(created).map(tab => tab.url), Array(6).fill('about:blank'));
            assert.deepEqual(Object.fromEntries(Object.entries(settled).map(([name, tab]) => [name, tab.url])), {...accepted, ftp: 'about:blank', nourl: 'about:newtab'});
            assert.deepEqual(Object.values(settled).map(tab => tab.cookieStoreId), Array(6).fill(cookieStoreId));
        }

        assert.equal((await browser.tabs.query({})).length, 13, 'a refused call creates no tab');

        // a container that is removed keeps its tabs and its store, and takes no new tab (R36.01)
        const contained = await browser.tabs.query({cookieStoreId: 'firefox-container-6'});

        await browser.contextualIdentities.remove('firefox-container-6');

        assert.deepEqual(await browser.tabs.query({cookieStoreId: 'firefox-container-6'}), contained);
        assert.deepEqual((await browser.cookies.getAllCookieStores()).map(store => [store.id, store.tabIds.length, store.incognito]), [['firefox-default', 7, false], ['firefox-container-6', 6, false]]);
        await assert.rejects(browser.tabs.create({cookieStoreId: 'firefox-container-6'}), {message: 'No cookie store exists with ID firefox-container-6'});
        throwsNotModeled(profile, () => browser.tabs.create({cookieStoreId: 'firefox-private'}), /a cookieStoreId that is not the default one or the one of a container/);

        // the longest address (R20.05): 1 048 572 characters as the browser serializes it
        const longest = `https://example.com/${'a'.repeat(1_048_572 - 'https://example.com/'.length)}`;

        assert.equal((await browser.tabs.create({url: longest, discarded: true, title: 'the longest'})).url.length, 1_048_572);
        await assert.rejects(browser.tabs.create({url: `${longest}a`}), {message: `Illegal URL: ${longest}a`});
        throwsNotModeled(profile, () => browser.tabs.create({url: `https://user@example.com/${'a'.repeat(1_048_573)}`}), /over the length limit/);

        // the checks of the Firefox sources
        await assert.rejects(browser.tabs.create({url: 'https://example.com/', discarded: true, active: true}), {message: 'Active tabs cannot be created and discarded.'});
        await assert.rejects(browser.tabs.create({url: 'https://example.com/', discarded: true, pinned: true, active: false}), {message: 'Pinned tabs cannot be created and discarded.'});
        await assert.rejects(browser.tabs.create({discarded: true}), {message: 'Cannot create a discarded new tab or "about" urls.'});
        await assert.rejects(browser.tabs.create({url: 'https://example.com/', title: 'a title'}), {message: 'Title may only be set for discarded tabs.'});
        await assert.rejects(browser.tabs.create({windowId: 999}), {message: 'Invalid window ID: 999'});
        throwsNotModeled(profile, () => browser.tabs.create({url: 'blob:https://example.com/1'}), /a kind that was not measured/);
        throwsSchemaError(() => browser.tabs.create({favIconUrl: 'x'}), 'Type error for parameter createProperties (Unexpected property "favIconUrl") for tabs.create.');
        throwsSchemaError(() => browser.tabs.create(), 'Incorrect argument types for tabs.create.');

        // a tab born muted and active, muted and pinned, or pinned with an opener is not measured
        throwsNotModeled(profile, () => browser.tabs.create({muted: true}), /muted and active/);
        throwsNotModeled(profile, () => browser.tabs.create({muted: true, pinned: true, active: false}), /muted and pinned/);
        throwsNotModeled(profile, () => browser.tabs.create({pinned: true, openerTabId: profile.snapshot().windows[0].tabs[0].id}), /pinned with an opener/);
    });

    test('tabs.create in reader mode: R27.01, R27.02, R27.04, R27.06 (BEHAVIOR-CREATE-TABS.md §30, §31)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const log = watchStrip(scene, ['tabs.onUpdated']);
        const readerUrl = 'about:reader?url=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FMain_Page';
        const article = {url: 'https://en.wikipedia.org/wiki/Main_Page', openInReaderMode: true, active: false};
        const reader = await browser.tabs.create(article);

        names.set(reader.id, 'reader');

        assert.deepEqual([reader.url, reader.isInReaderMode, reader.isArticle, reader.status], ['about:blank', false, undefined, 'complete']);

        await profile.settled();

        const loaded = await browser.tabs.get(reader.id);

        assert.deepEqual(log.take(), [
            'tabs.onUpdated  reader  {status: loading}',
            `tabs.onUpdated  reader  {status: loading, url: ${readerUrl}}`,
            'tabs.onUpdated  reader  {status: complete}',
        ]);
        assert.deepEqual([loaded.url, loaded.isInReaderMode, loaded.status], [readerUrl, true, 'complete']);

        // the flag cannot be born discarded, and leaves anything but a page of the web on about:blank for good
        await assert.rejects(browser.tabs.create({...article, discarded: true, title: 'lazy'}), {message: 'Cannot create a discarded new tab or "about" urls.'});

        const stays = await Promise.all(['view-source:https://example.com/', `moz-extension://${profile.addon.uuid}/manage/manage.html`, 'about:blank', undefined].map(url => browser.tabs.create({url, openInReaderMode: true, active: false})));

        await profile.settled();

        assert.deepEqual(await Promise.all(stays.map(async ({id}) => (await browser.tabs.get(id)).url)), ['about:blank', 'about:blank', 'about:blank', 'about:newtab']);

        // the address of reader mode is refused by tabs.update as by tabs.create
        for (const url of [readerUrl, 'about:reader?url=view-source%3Ahttps%3A%2F%2Fexample.com%2F']) {
            await assert.rejects(browser.tabs.update(scene.id('x'), {url}), {message: `Illegal URL: ${url}`});
            await assert.rejects(browser.tabs.create({url}), {message: `Illegal URL: ${url}`});
        }
    });

    test('a page of another extension in a tab: R27.10, R28.02, R28.07 (BEHAVIOR-CREATE-TABS.md §34, §37, §46)', async t => {
        const scene = buildScene(t, ['x*', 'y'], {extensions: [{id: 'other@example.com', name: 'Other'}, {id: 'off@example.com', name: 'Off', enabled: false}]});
        const {profile, browser, names} = scene;
        const [, other] = await browser.management.getAll();
        const page = other.hostPermissions[0].replace('*', 'manifest.json');
        const log = watchStrip(scene, ['tabs.onUpdated', 'tabs.onActivated']);

        // tabs.create and tabs.update open a page of an enabled extension
        const created = await browser.tabs.create({url: page, active: false});

        await browser.tabs.update(scene.id('y'), {url: page});
        await profile.settled();

        assert.deepEqual([(await browser.tabs.get(created.id)).url, (await browser.tabs.get(scene.id('y'))).url], [page, page]);

        // a uuid no extension has and an id where the uuid goes are accepted, and the tab stays on about:blank for good
        const dead = await Promise.all(['moz-extension://9a1b7c52-3f0e-4d8a-b6c1-2e5f7a9d0c34/tab.html', 'moz-extension://named-addon@browser-stub/tab.html'].map(url => browser.tabs.create({url, active: false})));

        await profile.settled();
        log.take();

        assert.deepEqual(await Promise.all(dead.map(async ({id}) => (await browser.tabs.get(id)).url)), ['about:blank', 'about:blank']);

        // born discarded, the tab tells the address at once, and loads the page when it is activated
        const lazy = await browser.tabs.create({url: page, discarded: true, title: 'lazy'});

        names.set(lazy.id, 'lazy');

        assert.deepEqual([lazy.url, lazy.title, lazy.status, lazy.discarded, lazy.active], [page, 'lazy', 'complete', true, false]);

        const activated = await browser.tabs.update(lazy.id, {active: true});

        await profile.settled();

        assert.deepEqual([activated.discarded, activated.active, (await browser.tabs.get(lazy.id)).url], [false, true, page]);
        assert.deepEqual(log.take(), [
            'tabs.onUpdated  lazy  {discarded: false}',
            'tabs.onActivated  lazy  previous:x',
            'tabs.onUpdated  lazy  {status: loading}',
            `tabs.onUpdated  lazy  {status: loading, url: ${page}}`,
            'tabs.onUpdated  lazy  {status: complete}',
        ]);
        assert.deepEqual(profile.notModeled, []);

        // the steps of the load of a new window on such a page are not measured
        throwsNotModeled(profile, () => browser.windows.create({url: page}), /a window created on a page of another extension/);

        // the extension is switched off or removed while a loaded tab is on a file of it that is not a page: whether the
        // browser closes such a tab is not measured
        for (const gesture of ['disableExtension', 'removeExtension']) {
            assert.throws(() => profile.user[gesture]('other@example.com'), {name: 'NotModeledError', message: /not an \.html page/});
        }

        assert.equal((await browser.management.get('other@example.com')).enabled, true);

        // R28.10: the loaded tabs on a page that runs the code of the extension close, the visible one and the hidden one, in
        // the order their pages were opened; the discarded ones stay on the same address. The tabs close before management
        // tells of the extension (the Firefox sources)
        await browser.tabs.remove([created.id, lazy.id, scene.id('y')]);

        const optionsPage = other.hostPermissions[0].replace('*', 'options/options.html');
        const heard = [];

        for (const [name, properties] of [['loaded', {}], ['lazy2', {discarded: true}], ['hidden', {}], ['hiddenlazy', {discarded: true}]]) {
            names.set((await browser.tabs.create({url: optionsPage, active: false, ...properties})).id, name);
        }

        await profile.settled();
        await browser.tabs.hide(['hidden', 'hiddenlazy'].map(scene.id));
        browser.tabs.onRemoved.addListener((tabId, {isWindowClosing}) => heard.push(`tabs.onRemoved  ${names.get(tabId)}  isWindowClosing:${isWindowClosing}`));
        browser.management.onDisabled.addListener(({id, enabled}) => heard.push(`management.onDisabled  ${id}  enabled:${enabled}`));
        profile.user.disableExtension('other@example.com');
        await profile.settled();

        assert.deepEqual(heard, ['tabs.onRemoved  loaded  isWindowClosing:false', 'tabs.onRemoved  hidden  isWindowClosing:false', 'management.onDisabled  other@example.com  enabled:false']);
        assert.deepEqual((await browser.tabs.query({discarded: true})).map(tab => [names.get(tab.id), tab.url, tab.hidden]), [['lazy2', optionsPage, false], ['hiddenlazy', optionsPage, true]]);
        assert.deepEqual(profile.notModeled, []);
    });

    test('the load of a tab, the log of R21.01; tabs.update: the address, a discarded tab, the pin, the sound; the filter of tabs.onUpdated (BEHAVIOR-CREATE-TABS.md §12, §23, §47, §53; BEHAVIOR-TABGROUPS.md §19; BEHAVIOR-OPENER.md §10, §17; BEHAVIOR-ERRORS.md §1, §2)', async t => {
        const scene = buildScene(t, ['x*', 'h(h)']);
        const {profile, browser} = scene;
        const log = watchStrip(scene, ['tabs.onCreated', 'tabs.onUpdated', 'tabs.onMoved']);
        const told = []; // the tab every tabs.onUpdated carries
        const statusOnly = [];
        const urlOnly = [];

        browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => told.push(`${tab.status} ${tab.url}`));

        // R21.01: tabs.onCreated on about:blank, the answer, then the three steps of the load
        const created = await log.call('tabs.create  new', scene.create('new'));

        await profile.settled();

        assert.deepEqual(log.take(), [
            'tabs.onCreated  new  index:2 active:false url:about:blank status:complete discarded:false',
            'tabs.create  new  resolved',
            'tabs.onUpdated  new  {status: loading}',
            `tabs.onUpdated  new  {status: loading, url: ${urlOf('new')}}`,
            'tabs.onUpdated  new  {status: complete}',
        ]);
        assert.deepEqual(told.splice(0), ['loading about:blank', `loading ${urlOf('new')}`, `complete ${urlOf('new')}`]);

        // a listener with a filter gets the changes of its tab, and of each only the properties it named
        browser.tabs.onUpdated.addListener((tabId, changeInfo) => statusOnly.push(changeInfo), {tabId: scene.id('h'), properties: ['status']});
        browser.tabs.onUpdated.addListener((tabId, changeInfo) => urlOnly.push(changeInfo), {windowId: browser.windows.WINDOW_ID_CURRENT, properties: ['url']});
        assert.throws(() => browser.tabs.onUpdated.addListener(() => {}, {properties: ['openerTabId']}), /^Error: Type error for parameter filter \(Error processing properties\.0: Invalid enumeration value "openerTabId"\) for tabs\.onUpdated/);
        throwsNotModeled(profile, () => browser.tabs.onUpdated.addListener(() => {}, {urls: ['<all_urls>']}), /a filter of urls/);

        // a loaded tab goes to another address in place, a hidden one stays hidden (R28.08)
        const updated = await browser.tabs.update(scene.id('h'), {url: urlOf('h2'), loadReplace: true});

        await profile.settled();

        assert.deepEqual([updated.url, updated.status, updated.hidden], [urlOf('h'), 'complete', true]);
        assert.deepEqual(log.take(), [
            'tabs.onUpdated  h  {status: loading}',
            `tabs.onUpdated  h  {status: loading, url: ${urlOf('h2')}}`,
            'tabs.onUpdated  h  {status: complete}',
        ]);
        assert.deepEqual(statusOnly, [{status: 'loading'}, {status: 'loading'}, {status: 'complete'}]);
        assert.deepEqual(urlOnly, [{url: urlOf('h2')}]);
        assert.deepEqual([(await browser.tabs.get(scene.id('h'))).hidden, (await browser.tabs.get(scene.id('h'))).url], [true, urlOf('h2')]);

        // R27.15: a tab born discarded is not discarded at the answer, where it is on about:blank, and loads after it
        const lazy = await scene.create('lazy', {discarded: true, title: 'lazy'});
        const sent = await browser.tabs.update(lazy.id, {url: urlOf('moved'), loadReplace: true});

        await profile.settled();

        assert.deepEqual([lazy.url, lazy.discarded, sent.url, sent.discarded, sent.status], [urlOf('lazy'), true, 'about:blank', false, 'complete']);
        assert.deepEqual(log.take(), [
            `tabs.onCreated  lazy  index:3 active:false url:${urlOf('lazy')} status:complete discarded:true`,
            'tabs.onUpdated  lazy  {discarded: false}',
            'tabs.onUpdated  lazy  {status: loading}',
            `tabs.onUpdated  lazy  {status: loading, url: ${urlOf('moved')}}`,
            'tabs.onUpdated  lazy  {status: complete}',
        ]);

        // R10.01, R14.17: the pin moves the tab to the end of the pinned ones, tabs.onMoved and then {pinned: true}; the
        // unpin moves nothing
        await browser.tabs.update(created.id, {pinned: true});
        await browser.tabs.update(created.id, {pinned: true});

        assert.deepEqual(await scene.strip(), ['new(p)', 'x*', 'h(h)', 'lazy']);

        await browser.tabs.update(created.id, {pinned: false});

        assert.deepEqual(await scene.strip(), ['new', 'x*', 'h(h)', 'lazy']);
        assert.deepEqual(log.take(), [
            'tabs.onMoved  new  2 → 0',
            'tabs.onUpdated  new  {pinned: true}',
            'tabs.onUpdated  new  {pinned: false}',
        ]);

        // the sound: the add-on is named as the one that switched it; without an id the tab is the active one of the window in focus
        const muted = await browser.tabs.update({muted: true});

        await browser.tabs.update(scene.id('x'), {muted: true});

        const unmuted = await browser.tabs.update(scene.id('x'), {muted: false, active: false});

        assert.deepEqual([muted.id, muted.mutedInfo, unmuted.mutedInfo], [scene.id('x'), {muted: true, reason: 'extension', extensionId: ADDON_ID}, {muted: false, reason: 'extension', extensionId: ADDON_ID}]);
        assert.deepEqual(log.take(), [
            `tabs.onUpdated  x  {mutedInfo: {"muted":true,"reason":"extension","extensionId":"${ADDON_ID}"}}`,
            `tabs.onUpdated  x  {mutedInfo: {"muted":false,"reason":"extension","extensionId":"${ADDON_ID}"}}`,
        ]);

        // what is refused, what the schema throws, and what no fact covers
        await assert.rejects(browser.tabs.update(2147483647, {active: true}), {message: 'Invalid tab ID: 2147483647', fileName: 'undefined', lineNumber: 0, stack: ''});
        assert.throws(() => browser.tabs.update(-1, {active: true}), {message: 'Type error for parameter tabId (Integer -1 is too small (must be at least 0)) for tabs.update.'});
        assert.throws(() => browser.tabs.get('x'), {message: 'Incorrect argument types for tabs.get.'});
        throwsNotModeled(profile, () => browser.tabs.update(scene.id('h'), {active: true}), /the activation of a hidden tab/);
        throwsNotModeled(profile, () => browser.tabs.update(scene.id('h'), {pinned: true}), /the pin of a hidden tab/);
        throwsNotModeled(profile, () => browser.tabs.update(created.id, {url: 'about:blank'}), /an address nothing is loaded for/);
        throwsNotModeled(profile, () => browser.tabs.update(created.id, {highlighted: true}), /autoDiscardable, highlighted or successorTabId/);
        throwsSchemaError(() => browser.tabs.update('x', {active: true}), 'Incorrect argument types for tabs.update.');
        assert.deepEqual(log.take(), []);

        // WINDOW_ID_CURRENT in a filter is the window in focus, for a page that lives in another window as well (ext-tabs.js)
        {
            const windows = buildScene(t, ['a*', 'b'], {others: [['c*', 'd']]});
            const page = windows.profile.addon.open('/manage/manage.html');
            const heard = [];

            await windows.browser.windows.update(windows.windowIds[1], {focused: true});
            page.browser.tabs.onUpdated.addListener(tabId => heard.push(windows.names.get(tabId)), {windowId: browser.windows.WINDOW_ID_CURRENT});
            await windows.browser.tabs.update(windows.id('b'), {muted: true});
            await windows.browser.tabs.update(windows.id('d'), {muted: true});
            await windows.profile.settled();

            assert.deepEqual([(await page.browser.windows.getCurrent()).id, heard], [windows.windowIds[0], ['d']]);
        }
    });

    test('tabs.remove and a tab the user closes: R13.04, R23.01, R23.04, R23.06, R23.07, R44.07-R44.13, R44.15, R44.21 (BEHAVIOR-REMOVE-TABS.md §2-§6; BEHAVIOR-OPENER.md §18)', async t => {
        // R23.01: the tab is out of tabs.query inside tabs.onRemoved and at the resolve
        {
            const scene = buildScene(t, ['a*', 'b', 'c', 'd']);
            const {browser} = scene;
            const inside = [];

            browser.tabs.onRemoved.addListener(async () => inside.push((await scene.strip()).join(' ')));
            await browser.tabs.remove(scene.id('b'));

            assert.deepEqual(await scene.strip(), ['a*', 'c', 'd']);
            await scene.profile.settled();
            assert.deepEqual(inside, ['a* c d']);

            // an id no tab has refuses the whole call
            await assert.rejects(browser.tabs.remove([scene.id('c'), scene.id('b')]), {message: `Invalid tab ID: ${scene.id('b')}`});
            assert.deepEqual(await scene.strip(), ['a*', 'c', 'd']);
        }

        // R23.04: the active tab closes, the next visible one to its right is activated after tabs.onRemoved
        {
            const scene = buildScene(t, ['a', 'b*', 'c', 'd']);
            const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

            await scene.browser.tabs.remove(scene.id('b'));

            assert.deepEqual(log.take(), ['tabs.onRemoved  b  isWindowClosing:false', 'tabs.onActivated  c  previous:-']);
            assert.deepEqual(await scene.strip(), ['a', 'c*', 'd']);

            // of a list the active tab leaves last
            await scene.browser.tabs.remove([scene.id('c'), scene.id('a')]);

            assert.deepEqual(log.take(), ['tabs.onRemoved  a  isWindowClosing:false', 'tabs.onRemoved  c  isWindowClosing:false', 'tabs.onActivated  d  previous:-']);

            // the last window of the browser does not close here
            throwsNotModeled(scene.profile, () => scene.browser.tabs.remove(scene.id('d')), /the browser quits/);
            assert.deepEqual(await scene.strip(), ['d*']);
        }

        // R13.04: a pinned tab keeps the window, and takes the focus
        {
            const scene = buildScene(t, ['p(p)', 'v1*', 'h1(h)']);
            const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated', 'windows.onRemoved']);

            await scene.browser.tabs.remove(scene.id('v1'));

            assert.deepEqual(log.take(), ['tabs.onRemoved  v1  isWindowClosing:false', 'tabs.onActivated  p  previous:-']);
            assert.deepEqual(await scene.strip(), ['p*(p)', 'h1(h)']);
        }

        // R44.07-R44.13, R44.21: the opener tabs.create linked a tab to takes the focus when the tab closes, until the tab
        // is switched away from. The scene is [p, x, c→p*, y]: c is created while `activeBefore` is the active tab
        {
            const stripAfter = async (scene, close) => {
                await close();
                await scene.profile.settled();

                return scene.strip();
            };
            const removeC = scene => stripAfter(scene, () => scene.browser.tabs.remove(scene.id('c')));

            // R44.07: created active while a third tab was active; the events are those of any active tab that closes
            {
                const scene = await childScene(t, {active: true});
                const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

                await log.call('tabs.remove', scene.browser.tabs.remove(scene.id('c')));

                assert.deepEqual(await scene.strip(), ['p*', 'x', 'y']);
                assert.deepEqual(log.take(), ['tabs.onRemoved  c  isWindowClosing:false', 'tabs.onActivated  p  previous:-', 'tabs.remove  resolved']);
            }

            // R44.08: created active while the opener was the active tab
            assert.deepEqual(await removeC(await childScene(t, {active: true}, {activeBefore: 'p'})), ['p*', 'x', 'y']);

            // R44.09: created inactive and activated later
            {
                const scene = await childScene(t, {active: false});

                await scene.activate('c');
                assert.deepEqual(await removeC(scene), ['p*', 'x', 'y']);
            }

            // R44.10: switched away from and back - the next visible tab to the right, as without an opener
            {
                const scene = await childScene(t, {active: true}, {activeBefore: 'p'});

                await scene.activate('x');
                await scene.activate('c');
                assert.deepEqual(await removeC(scene), ['p', 'x', 'y*']);
            }

            // R44.13: the opener closes in the same call - it is not activated on the way
            {
                const scene = await childScene(t, {active: true});
                const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

                assert.deepEqual(await stripAfter(scene, () => scene.browser.tabs.remove([scene.id('c'), scene.id('p')])), ['x', 'y*']);
                assert.deepEqual(log.take(), ['tabs.onRemoved  p  isWindowClosing:false', 'tabs.onRemoved  c  isWindowClosing:false', 'tabs.onActivated  y  previous:-']);
            }

            // R44.21: the same when the user closes the tab
            {
                const scene = await childScene(t, {active: true});

                assert.deepEqual(await stripAfter(scene, () => scene.profile.user.closeTab(scene.id('c'))), ['p*', 'x', 'y']);
            }

            // what was not measured: the strip changed since the link in any way but the measured ones - the active tab went
            // between other tabs, a tab was removed or created, the tab took the focus from a tab that closed, the opener
            // closed before it
            for (const [properties, disturb] of [
                [{active: false}, async scene => {
                    await scene.activate('y');
                    await scene.activate('c');
                }],
                [{active: true}, scene => scene.browser.tabs.remove(scene.id('y'))],
                [{active: true}, scene => scene.create('d')],
                [{active: false}, scene => scene.browser.tabs.remove(scene.id('x'))],
                [{active: true}, scene => scene.browser.tabs.remove(scene.id('p'))],
                [{active: true}, scene => scene.profile.user.closeTab(scene.id('p'))],
            ]) {
                const scene = await childScene(t, properties);

                await disturb(scene);
                assert.equal((await scene.browser.tabs.get(scene.id('c'))).active, true);
                throwsNotModeled(scene.profile, () => scene.browser.tabs.remove(scene.id('c')), /changed since in a way that was not measured/);
            }

            // a hidden opener never takes the focus, hidden before the link was made as well (Tabbrowser.sys.mjs,
            // _findTabToBlurTo); a pinned one was not measured
            {
                const hidden = await childScene(t, {active: true}, {cells: ['p(h)', 'x*', 'y']});
                const pinned = await childScene(t, {active: true}, {cells: ['p(p)', 'x*', 'y']});

                assert.deepEqual(await removeC(hidden), ['p(h)', 'x', 'y*']);
                throwsNotModeled(pinned.profile, () => pinned.browser.tabs.remove(pinned.id('c')), /pinned or discarded/);
            }
        }

        // R44.15: the last visible tab of the window in focus closes - the answer first, then the events of the window, no
        // window in focus, and the window that was in focus before it
        {
            const scene = buildScene(t, ['x*'], {others: [['s1*'], ['v*', 'h(h)']]});
            const {profile, browser} = scene;
            const [first, , third] = scene.windowIds;

            await browser.windows.update(third, {focused: true});

            const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated', 'windows.onRemoved', 'windows.onFocusChanged']);

            await log.call('tabs.remove', browser.tabs.remove(scene.id('v')));
            await profile.settled();

            assert.deepEqual(log.take(), [
                'tabs.remove  resolved',
                'tabs.onRemoved  v  isWindowClosing:true',
                'tabs.onRemoved  h  isWindowClosing:true',
                'windows.onRemoved  closed',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${first}`,
            ]);
            assert.equal((await browser.windows.getLastFocused()).id, first);
        }

        // R23.06: a tab the user closes stays in tabs.query, at its index, for a while after tabs.onRemoved, and a tab
        // created at the count without it lands before the last one
        {
            const scene = buildScene(t, ['a*', 'b', 'c', 'd']);
            const {profile, browser} = scene;
            const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

            browser.tabs.onRemoved.addListener(async tabId => {
                const tabs = await browser.tabs.query({windowId: scene.windowId});

                log.push(`tabs.query  count:${tabs.length}, b present at index ${tabs.find(tab => tab.id === tabId).index}`);

                const {index} = await scene.create('n1', {index: tabs.length - 1});

                log.push(`tabs.create resolved  n1 at index ${index}; count:${(await browser.tabs.query({windowId: scene.windowId})).length}`);
                log.push(await browser.tabs.get(tabId).then(() => 'tabs.get  resolved', error => `tabs.get  rejected: ${error.message}`));
            });

            const closedAt = profile.time;

            profile.user.closeTab(scene.id('b'));
            await profile.settled();

            assert.deepEqual(log.take(), [
                'tabs.onRemoved  b  isWindowClosing:false',
                'tabs.query  count:4, b present at index 1',
                'tabs.create resolved  n1 at index 3; count:5',
                `tabs.get  rejected: Invalid tab ID: ${scene.id('b')}`,
            ]);
            assert.deepEqual([profile.time - closedAt, await scene.strip()], [110, ['a*', 'c', 'n1', 'd']]);
            assert.throws(() => profile.user.closeTab(scene.id('b')), /not a tab the strip shows/);
        }

        // R23.07: the active tab the user closes
        {
            const scene = buildScene(t, ['a', 'b*', 'c', 'd']);
            const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

            scene.profile.user.closeTab(scene.id('b'));
            await scene.profile.settled();

            assert.deepEqual(log.take(), ['tabs.onRemoved  b  isWindowClosing:false', 'tabs.onActivated  c  previous:-']);
            assert.deepEqual(await scene.strip(), ['a', 'c*', 'd']);

            for (const name of ['a', 'd']) {
                scene.profile.user.closeTab(scene.id(name));
            }

            assert.throws(() => scene.profile.user.closeTab(scene.id('c')), {name: 'NotModeledError', message: /the last visible tab of a window/});
        }
    });

    test('tabs.move inside a window: R7.01, R15.01-R15.04, R34.05, the end of the strip (BEHAVIOR-MOVE-TABS.md §1, §2, §5, §8; BEHAVIOR-TABGROUPS.md §20, §21)', async t => {
        const nameOfCell = cell => /^[^*(]+/.exec(cell)[0];

        // the tables and the logs of R15.01-R15.04: a list lands as one block in its order, around its first tab; the events
        // come before the resolve, and the answer tells the real indexes
        for (const [cells, movers, index, after, events] of [
            [['g0*', 'g1', 'h0(h)', 'h1(h)', 'h2(h)', 'gnew'], ['g0', 'g1', 'gnew'], 0, ['g0*', 'g1', 'gnew', 'h0(h)', 'h1(h)', 'h2(h)'], ['tabs.onMoved  gnew  5 → 2']],
            [['x*', 'c', 'b', 'a', 'y'], ['a', 'b', 'c'], 1, ['x*', 'a', 'b', 'c', 'y'], ['tabs.onMoved  a  3 → 1', 'tabs.onMoved  b  3 → 2']],
            [['x*', 'a', 'b', 'y'], ['b', 'a'], 2, ['x*', 'b', 'a', 'y'], ['tabs.onMoved  a  1 → 2']],
            [['p*', 'x', 'q', 'y', 'r'], ['q', 'p', 'r'], 2, ['x', 'q', 'p*', 'r', 'y'], ['tabs.onMoved  p  0 → 2', 'tabs.onMoved  r  4 → 3']],
        ]) {
            const scene = buildScene(t, cells);
            const log = watchStrip(scene, ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated', 'tabs.onDetached', 'tabs.onAttached']);
            const moved = await log.call('tabs.move', scene.browser.tabs.move(movers.map(scene.id), {index}));

            assert.deepEqual(log.take(), [...events, 'tabs.move  resolved']);
            assert.deepEqual(await scene.strip(), after);
            assert.deepEqual(moved.map(tab => [scene.names.get(tab.id), tab.index]), movers.map(name => [name, after.map(nameOfCell).indexOf(name)]));
        }

        // R7.01: a hidden tab moved in its window stays hidden, and the answer says so
        {
            const scene = buildScene(t, ['a*', 'mover(h)', 'b']);
            const [moved] = await scene.browser.tabs.move(scene.id('mover'), {index: 0});

            assert.deepEqual([moved.hidden, moved.index, moved.groupId], [true, 0, -1]);
            assert.deepEqual(await scene.strip(), ['mover(h)', 'a*', 'b']);
        }

        // the end of the strip is -1 and an index past the last one (R1.14, R1.20, without a group). Tabs that stand at the
        // end already tell tabs.onMoved all the same, tabs that stand at the start tell nothing (R1.09, R1.10)
        {
            const scene = buildScene(t, ['m1*', 'm2', 'keep1', 'a', 'b', 'c']);
            const {browser} = scene;
            const log = watchStrip(scene, ['tabs.onMoved']);
            const tail = ['a', 'b', 'c'].map(scene.id);

            await browser.tabs.move([scene.id('m1'), scene.id('m2')], {index: 6});

            assert.deepEqual(await scene.strip(), ['keep1', 'a', 'b', 'c', 'm1*', 'm2']);
            assert.deepEqual(log.take(), ['tabs.onMoved  m1  0 → 5', 'tabs.onMoved  m2  0 → 5']);

            await browser.tabs.move(tail, {index: -1});

            assert.deepEqual(await scene.strip(), ['keep1', 'm1*', 'm2', 'a', 'b', 'c']);
            assert.deepEqual(log.take(), ['tabs.onMoved  a  1 → 5', 'tabs.onMoved  b  1 → 5', 'tabs.onMoved  c  1 → 5']);

            await browser.tabs.move(tail, {index: -1});

            assert.deepEqual(await scene.strip(), ['keep1', 'm1*', 'm2', 'a', 'b', 'c']);
            assert.deepEqual(log.take(), ['tabs.onMoved  a  3 → 5', 'tabs.onMoved  b  3 → 5', 'tabs.onMoved  c  3 → 5']);

            await browser.tabs.move(['keep1', 'm1', 'm2'].map(scene.id), {index: 0});

            assert.deepEqual(log.take(), []);
        }

        // R34.05: a move inside the window leaves lastAccessed as it is, of a loaded tab and of hidden discarded ones
        {
            const scene = buildScene(t, ['keep*', 'a', 'b(h)', 'c(h)']);
            const {browser, profile} = scene;
            const log = watchStrip(scene, ['tabs.onMoved']);
            const stamps = async () => (await Promise.all(['a', 'b', 'c'].map(name => browser.tabs.get(scene.id(name))))).map(tab => tab.lastAccessed);

            await browser.tabs.discard([scene.id('b'), scene.id('c')]);

            const before = await stamps();

            await profile.wait(500);
            await browser.tabs.move([scene.id('a')], {index: -1});

            assert.deepEqual(await scene.strip(), ['keep*', 'b(h)', 'c(h)', 'a']);

            await browser.tabs.move([scene.id('b'), scene.id('c')], {index: -1});

            assert.deepEqual(await scene.strip(), ['keep*', 'a', 'b(h)', 'c(h)']);
            assert.deepEqual(log.take(), ['tabs.onMoved  a  1 → 3', 'tabs.onMoved  b  1 → 3', 'tabs.onMoved  c  1 → 3']);

            await profile.wait(2000);

            assert.deepEqual(await stamps(), before);
        }

        // by the Firefox sources: the only tab of a window and a tab sent across the edge of the pinned ones stay where they
        // are and are not in the answer; a pinned tab moves among the pinned ones
        {
            const scene = buildScene(t, ['p(p)', 'q(p)', 'a*', 'b'], {others: [['only*']]});
            const {browser} = scene;
            const movedNames = async (name, index) => (await browser.tabs.move(scene.id(name), {index})).map(tab => scene.names.get(tab.id));

            assert.deepEqual([await movedNames('b', 0), await movedNames('p', 3), await movedNames('only', 0)], [[], [], []]);
            assert.deepEqual(await scene.strip(), ['p(p)', 'q(p)', 'a*', 'b']);
            assert.deepEqual([await movedNames('p', 2), await scene.strip()], [['p'], ['q(p)', 'p(p)', 'a*', 'b']]);
        }

        // what is refused, and what the schema does not take
        {
            const scene = buildScene(t, ['a*', 'b']);
            const {browser} = scene;

            await assert.rejects(browser.tabs.move([scene.id('b'), 2147483647], {index: 0}), {message: 'Invalid tab ID: 2147483647'});
            await assert.rejects(browser.tabs.move(scene.id('b'), {windowId: 2147483647, index: 0}), {message: 'Invalid window ID: 2147483647'});
            assert.deepEqual(await scene.strip(), ['a*', 'b']);
            throwsSchemaError(() => browser.tabs.move(scene.id('b'), {}), 'Type error for parameter moveProperties (Property "index" is required) for tabs.move.');
            assert.deepEqual(await browser.tabs.move([], {index: 0}), []);
            throwsSchemaError(() => browser.tabs.move(scene.id('b')), 'Incorrect argument types for tabs.move.');
        }
    });

    test('tabs.move to another window: R7.02, R12.01-R12.07, R14.07, R14.16, R32.01-R32.05, R34.06, R45.01-R45.05, R45.10 (BEHAVIOR-MOVE-TABS.md §1-§4, §7-§9; BEHAVIOR-OPENER.md §7, §9, §20, §21)', async t => {
        const MOVE_WATCH = ['tabs.onDetached', 'tabs.onAttached', 'tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated'];

        // R7.02: a hidden tab arrives shown, with no event of it, and the answer says so
        {
            const scene = buildScene(t, ['a*', 'mover(h)', 'vis'], {others: [['w2tab*']]});
            const [, target] = scene.windowIds;
            const log = watchStrip(scene, MOVE_WATCH);
            const moved = await log.call('tabs.move', scene.browser.tabs.move([scene.id('mover'), scene.id('vis')], {windowId: target, index: -1}));

            assert.deepEqual(log.take(), [
                'tabs.onDetached  mover  from index:1',
                'tabs.onAttached  mover  to index:1  [other window]',
                'tabs.onDetached  vis  from index:1',
                'tabs.onAttached  vis  to index:2  [other window]',
                'tabs.move  resolved',
            ]);
            assert.deepEqual(moved.map(tab => [tab.windowId, tab.index, tab.hidden]), [[target, 1, false], [target, 2, false]]);
            assert.deepEqual([await scene.strip(), await scene.strip(target)], [['a*'], ['w2tab*', 'mover', 'vis']]);
        }

        // R12.01-R12.07: a ping-pong between two windows - both events of every tab come before the resolve of its move:
        // paced and rapid, hidden tabs, hidden and discarded ones, with a tabs.show right at the resolve. Hidden tabs end
        // shown, hidden and discarded ones end hidden (R12.03 against R12.04)
        for (const {isHidden = false, isDiscarded = false, isShown = false, isRapid = false, after} of [
            {after: ['keepA*', 'm1', 'm2', 'm3']},
            {isRapid: true, after: ['keepA*', 'm1', 'm2', 'm3']},
            {isHidden: true, after: ['keepA*', 'm1', 'm2', 'm3']},
            {isHidden: true, isDiscarded: true, after: ['keepA*', 'm1(h)', 'm2(h)', 'm3(h)']},
            {isHidden: true, isShown: true, after: ['keepA*', 'm1', 'm2', 'm3']},
            {isHidden: true, isDiscarded: true, isShown: true, after: ['keepA*', 'm1', 'm2', 'm3']},
        ]) {
            const scene = buildScene(t, ['keepA*', 'm1', 'm2', 'm3'], {others: [['keepB*']]});
            const {browser} = scene;
            const [windowA, windowB] = scene.windowIds;
            const ids = ['m1', 'm2', 'm3'].map(scene.id);
            const lines = [];
            const trips = [];

            for (const event of ['onDetached', 'onAttached']) {
                browser.tabs[event].addListener(() => lines.push('event'));
            }

            async function trip(windowId) {
                if (isHidden) {
                    await browser.tabs.hide(ids);
                }

                if (isDiscarded) {
                    await browser.tabs.discard(ids);
                }

                await browser.tabs.move(ids, {windowId, index: -1});
                lines.push('resolved');

                if (isShown) {
                    await browser.tabs.show(ids);
                }
            }

            for (const windowId of [windowB, windowA, windowB, windowA]) {
                trips.push(isRapid ? trip(windowId) : await trip(windowId));
            }

            await Promise.all(trips);
            await scene.profile.settled();

            assert.deepEqual(lines, Array.from({length: 4}, () => [...Array(6).fill('event'), 'resolved']).flat());
            assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [after, ['keepB*']]);
        }

        // R32.01-R32.05: a discarded tab that goes to another window has lost its session values at the resolve; a loaded
        // tab and a move inside the window keep them; written again they stay, until the next move to another window
        {
            const scene = buildScene(t, ['keepA*', 'loaded', 'm1', 'm2', 'same'], {others: [['keepB*']]});
            const {browser, profile} = scene;
            const [windowA, windowB] = scene.windowIds;
            const write = name => browser.sessions.setTabValue(scene.id(name), 'key1', `${name}-key1`);
            const read = names => Promise.all(names.map(name => browser.sessions.getTabValue(scene.id(name), 'key1')));

            await Promise.all(['loaded', 'm1', 'm2', 'same'].map(write));
            await browser.tabs.hide(['m1', 'm2'].map(scene.id));
            await browser.tabs.discard(['m1', 'm2', 'same'].map(scene.id));
            await browser.tabs.move(scene.id('same'), {index: 1});
            await browser.tabs.move(scene.id('loaded'), {windowId: windowB, index: -1});

            assert.deepEqual(await read(['same', 'loaded']), ['same-key1', 'loaded-key1']);

            const log = watchStrip(scene, MOVE_WATCH);

            await browser.tabs.move(['m1', 'm2'].map(scene.id), {windowId: windowB, index: -1});

            assert.deepEqual(await read(['m1', 'm2']), [undefined, undefined]);
            assert.deepEqual(log.take(), [
                'tabs.onDetached  m1  from index:2',
                'tabs.onAttached  m1  to index:2  [other window]',
                'tabs.onDetached  m2  from index:2',
                'tabs.onAttached  m2  to index:3  [other window]',
            ]);

            await Promise.all(['m1', 'm2'].map(write));
            await profile.wait(2000);

            assert.deepEqual(await read(['m1', 'm2']), ['m1-key1', 'm2-key1']);
            assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [['keepA*', 'same'], ['keepB*', 'loaded', 'm1(h)', 'm2(h)']]);

            await browser.tabs.move(scene.id('m1'), {windowId: windowA, index: -1});

            assert.deepEqual(await read(['m1', 'm2']), [undefined, 'm2-key1']);
        }

        // R34.06: a loaded tab arrives with the moment of the move as its lastAccessed, a discarded one keeps its stamp
        {
            const scene = buildScene(t, ['keep*', 'a', 'b', 'c(h)', 'd(h)'], {others: [['keepB*']]});
            const {browser, profile} = scene;
            const [, windowB] = scene.windowIds;
            const stamps = async () => (await Promise.all(['a', 'b', 'c', 'd'].map(name => browser.tabs.get(scene.id(name))))).map(tab => tab.lastAccessed);

            await browser.tabs.discard(['b', 'c', 'd'].map(scene.id));
            await profile.wait(1000);

            const [, ...kept] = await stamps();
            const movedAt = profile.time;

            await browser.tabs.move(scene.id('a'), {windowId: windowB, index: -1});
            await browser.tabs.move(scene.id('b'), {windowId: windowB, index: -1});
            await browser.tabs.move(['c', 'd'].map(scene.id), {windowId: windowB, index: -1});

            const atResolve = await stamps();

            await profile.wait(2000);

            assert.deepEqual([atResolve, await stamps()], [[movedAt, ...kept], [movedAt, ...kept]]);
            assert.ok(kept.every(stamp => stamp < movedAt));
            assert.deepEqual((await browser.tabs.query({windowId: windowB})).slice(1).map(tab => [scene.names.get(tab.id), tab.index, tab.active, tab.discarded, tab.hidden, tab.status]), [
                ['a', 1, false, false, false, 'complete'],
                ['b', 2, false, true, false, 'complete'],
                ['c', 3, false, true, true, 'complete'],
                ['d', 4, false, true, true, 'complete'],
            ]);
        }

        // R14.07, with x and not the opener as the active tab: a move inside the window keeps the links, a move to another
        // window erases the link of the tab that moved, alone or with its opener, with no tabs.onUpdated; tabs.update
        // restores it once both are in one window and refuses an opener of another one
        {
            const scene = buildScene(t, ['x*', 'p', 'c1', 'c2'], {others: [['w*']]});
            const {browser} = scene;
            const [windowA, windowB] = scene.windowIds;

            await scene.point('c1', 'p');
            await scene.point('c2', 'p');

            const log = watchStrip(scene, MOVE_WATCH);

            await browser.tabs.move(scene.id('c2'), {index: 0});

            assert.deepEqual(await scene.links(), ['c2→p', 'x*', 'p', 'c1→p']);

            await browser.tabs.move([scene.id('p'), scene.id('c1')], {index: 0});

            assert.deepEqual(await scene.links(), ['p', 'c1→p', 'c2→p', 'x*']);
            assert.deepEqual(log.take(), ['tabs.onMoved  c2  3 → 0', 'tabs.onMoved  p  2 → 0', 'tabs.onMoved  c1  3 → 1']);

            await browser.tabs.move(scene.id('c1'), {windowId: windowB, index: -1});

            assert.deepEqual([await scene.links(), await scene.links(windowB)], [['p', 'c2→p', 'x*'], ['w*', 'c1']]);

            await browser.tabs.move(scene.id('c1'), {windowId: windowA, index: -1});

            assert.deepEqual(await scene.links(), ['p', 'c2→p', 'x*', 'c1']);

            await browser.tabs.move([scene.id('p'), scene.id('c2')], {windowId: windowB, index: -1});

            assert.deepEqual([await scene.links(), await scene.links(windowB)], [['x*', 'c1'], ['w*', 'p', 'c2']]);
            assert.deepEqual(log.take(), [
                'tabs.onDetached  c1  from index:1',
                'tabs.onAttached  c1  to index:1  [other window]',
                'tabs.onDetached  c1  from index:1  [other window]',
                'tabs.onAttached  c1  to index:3',
                'tabs.onDetached  p  from index:0',
                'tabs.onAttached  p  to index:1  [other window]',
                'tabs.onDetached  c2  from index:0',
                'tabs.onAttached  c2  to index:2  [other window]',
            ]);

            await scene.point('c2', 'p');

            assert.deepEqual(await scene.links(windowB), ['w*', 'p', 'c2→p']);
            await assert.rejects(scene.point('c1', 'p'), {message: 'Opener tab must be in the same window as the tab being updated'});
            assert.deepEqual(await scene.links(), ['x*', 'c1']);
            assert.deepEqual(log.take(), [`tabs.onUpdated  c2  {openerTabId: ${scene.id('p')}}`]);

        }

        // R45.01-R45.05: the active tab of the window in focus leaves it. The tab that takes the focus - the next visible
        // one to the right, or the opener tabs.create linked the tab to - is told once every tab has moved, with the focus
        // of the window next to it; a window left without a visible tab closes after the resolve
        {
            const WATCH = [...MOVE_WATCH, 'tabs.onRemoved', 'windows.onRemoved', 'windows.onFocusChanged'];
            // a move to the end of a window: its log - the events, the resolve, what comes after it - and its answer, a tab
            // as 'm index:1 active:false'
            const moveLogged = async (scene, log, names, windowId) => {
                const moved = await log.call('tabs.move', scene.browser.tabs.move(names.map(scene.id), {windowId, index: -1}));

                await scene.profile.settled();

                return [log.take(), moved.map(tab => `${scene.names.get(tab.id)} index:${tab.index} active:${tab.active}`)];
            };

            // the logs of R45.01-R45.03 have a windows.onFocusChanged of the window the tab left: a listener that was just
            // added is told the window in focus once (BEHAVIOR-CREATE-TABS.md §70), the profile does not tell it

            // R45.01: a plain active tab
            {
                const scene = buildScene(t, ['a', 'm*', 'b'], {others: [['s1*']]});
                const [, windowB] = scene.windowIds;

                assert.deepEqual(await moveLogged(scene, watchStrip(scene, WATCH), ['m'], windowB), [[
                    'tabs.onDetached  m  from index:1',
                    'tabs.onAttached  m  to index:1  [other window]',
                    'tabs.onActivated  b  previous:-',
                    'tabs.move  resolved',
                ], ['m index:1 active:false']]);
                assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [['a', 'b*'], ['s1*', 'm']]);
            }

            // R45.02: the opener tabs.create linked the tab to takes the focus, as when the tab closes
            {
                const scene = await childScene(t, {active: true}, {others: [['s1*']]});
                const [, windowB] = scene.windowIds;

                await scene.profile.settled();

                assert.deepEqual(await moveLogged(scene, watchStrip(scene, WATCH), ['c'], windowB), [[
                    'tabs.onDetached  c  from index:2',
                    'tabs.onAttached  c  to index:1  [other window]',
                    'tabs.onActivated  p  previous:-',
                    'tabs.move  resolved',
                ], ['c index:1 active:false']]);
                assert.deepEqual([await scene.links(), await scene.links(windowB)], [['p*', 'x', 'y'], ['s1*', 'c']]);
            }

            // R45.03: a list with the active tab in it
            {
                const scene = buildScene(t, ['m2', 'x', 'm1*', 'y'], {others: [['s1*']]});
                const [, windowB] = scene.windowIds;

                assert.deepEqual(await moveLogged(scene, watchStrip(scene, WATCH), ['m1', 'm2'], windowB), [[
                    'tabs.onDetached  m1  from index:2',
                    'tabs.onAttached  m1  to index:1  [other window]',
                    'tabs.onDetached  m2  from index:0',
                    'tabs.onAttached  m2  to index:2  [other window]',
                    'tabs.onActivated  y  previous:-',
                    'tabs.move  resolved',
                ], ['m1 index:1 active:false', 'm2 index:2 active:false']]);
                assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [['x', 'y*'], ['s1*', 'm1', 'm2']]);
            }

            // R45.04, R45.05: the only tab, and the last visible tab, of the window in focus; the scene window was in focus
            // before it
            for (const [third, mover, closing] of [
                [['t1*'], 't1', []],
                [['v*', 'h(h)'], 'v', ['tabs.onRemoved  h  isWindowClosing:true']],
            ]) {
                const scene = buildScene(t, ['x*'], {others: [['s1*'], third]});
                const {browser} = scene;
                const [windowA, windowB, windowC] = scene.windowIds;

                await browser.windows.update(windowC, {focused: true});

                // into a window that was not in focus before it: the window that takes the focus is not measured
                throwsNotModeled(scene.profile, () => browser.tabs.move(scene.id(mover), {windowId: windowB, index: -1}), /a move that leaves a window without a visible tab/);

                assert.deepEqual(await moveLogged(scene, watchStrip(scene, WATCH), [mover], windowA), [[
                    `tabs.onDetached  ${mover}  from index:0  [other window]`,
                    `tabs.onAttached  ${mover}  to index:1`,
                    `windows.onFocusChanged  window ${windowA}`,
                    'tabs.move  resolved',
                    ...closing,
                    'windows.onRemoved  closed',
                ], [`${mover} index:1 active:false`]]);
                assert.deepEqual(await scene.strip(), ['x*', mover]);
                await assert.rejects(browser.windows.get(windowC), {message: `Invalid window ID: ${windowC}`});
                assert.equal((await browser.windows.getLastFocused()).id, windowA);
            }

            // what was not measured: the active tab of a window that is not in focus
            {
                const scene = buildScene(t, ['a*', 'b'], {others: [['s1*', 's2']]});

                throwsNotModeled(scene.profile, () => scene.browser.tabs.move(scene.id('s1'), {windowId: scene.windowId, index: -1}), /a window that is not in focus/);
            }
        }

        // R14.16, the same way: the opener leaves alone and the tabs it leaves behind lose their links; a tab that follows it
        // arrives without one. A tabs.get inside tabs.onDetached and tabs.onAttached tells the new window and no opener
        {
            const scene = buildScene(t, ['x*', 'p', 'c1', 'c2'], {others: [['w*']]});
            const {browser, profile} = scene;
            const [, windowB] = scene.windowIds;
            const inside = [];

            await scene.point('c1', 'p');
            await scene.point('c2', 'p');

            for (const event of ['onDetached', 'onAttached']) {
                browser.tabs[event].addListener(async tabId => {
                    const tab = await browser.tabs.get(tabId);

                    inside.push(`tabs.${event}+get  ${scene.names.get(tabId)}  opener ${'openerTabId' in tab ? 'present' : 'absent'}${tab.windowId === windowB ? '  [other window]' : ''}`);
                });
            }

            await browser.tabs.move(scene.id('p'), {windowId: windowB, index: -1});
            await profile.settled();

            assert.deepEqual([await scene.links(), await scene.links(windowB)], [['x*', 'c1', 'c2'], ['w*', 'p']]);

            await browser.tabs.move(scene.id('c1'), {windowId: windowB, index: -1});
            await profile.settled();

            assert.deepEqual([await scene.links(), await scene.links(windowB)], [['x*', 'c2'], ['w*', 'p', 'c1']]);
            assert.deepEqual(inside, ['p', 'c1'].flatMap(name => ['onDetached', 'onAttached'].map(event => `tabs.${event}+get  ${name}  opener absent  [other window]`)));

            await scene.point('c1', 'p');

            assert.deepEqual(await scene.links(windowB), ['w*', 'p', 'c1→p']);

            // R45.10: the opener comes back, and the tab it left behind stays without a link; the browser still keeps
            // something of the old one - a -1 on that tab is told, once
            const cleared = [];

            await browser.tabs.move(scene.id('p'), {windowId: scene.windowId, index: -1});

            assert.deepEqual([await scene.links(), await scene.links(windowB)], [['x*', 'c2', 'p'], ['w*', 'c1']]);

            browser.tabs.onUpdated.addListener((tabId, changeInfo) => cleared.push([scene.names.get(tabId), changeInfo]));
            await browser.tabs.update(scene.id('c2'), {openerTabId: -1});
            await browser.tabs.update(scene.id('c2'), {openerTabId: -1});
            await profile.settled();

            assert.deepEqual(cleared, [['c2', {openerTabId: -1}]]);
        }

        // by the Firefox sources: the values the button has for a tab go with it to its new window
        {
            const scene = buildScene(t, ['a*', 'b'], {others: [['w*']]});
            const {browser} = scene;
            const [, windowB] = scene.windowIds;
            const badge = () => browser.browserAction.getBadgeText({tabId: scene.id('b')});

            await browser.browserAction.setBadgeText({tabId: scene.id('b'), text: 'of b'});
            await browser.browserAction.setBadgeText({windowId: windowB, text: 'of the window'});
            await browser.tabs.move(scene.id('b'), {windowId: windowB, index: -1});

            assert.equal(await badge(), 'of b');

            await browser.browserAction.setBadgeText({tabId: scene.id('b'), text: null});

            assert.equal(await badge(), 'of the window');
        }

        // what was not measured: a tab that leaves its window pinned or muted, a window that is not a normal one
        {
            const scene = buildScene(t, ['p(p)', 'a*', 'b'], {others: [['w*']]});
            const {browser, profile} = scene;
            const popup = await browser.windows.create({type: 'popup', url: 'about:blank'});

            await browser.tabs.update(scene.id('b'), {muted: true});

            throwsNotModeled(profile, () => browser.tabs.move(scene.id('p'), {windowId: scene.windowIds[1], index: 0}), /a pinned tab that leaves its window/);
            throwsNotModeled(profile, () => browser.tabs.move(scene.id('b'), {windowId: scene.windowIds[1], index: -1}), /a muted tab/);
            throwsNotModeled(profile, () => browser.tabs.move(scene.id('w'), {windowId: popup.id, index: 0}), /a window that is not a normal one/);
        }
    });

    test('tabs.hide, tabs.show and tabs.discard: R7.03, R26.09, R34.04, R37.01-R37.06 (BEHAVIOR-TABGROUPS.md §9, §24; BEHAVIOR-CREATE-TABS.md §58, §62)', async t => {
        // R7.03, without a group: the active tab is passed over with no error, and is hidden once another tab is the active one
        {
            const scene = buildScene(t, ['x', 'a*', 'b', 'c']);
            const {browser} = scene;
            const log = watchStrip(scene, ['tabs.onUpdated', 'tabs.onActivated']);
            const ids = ['a', 'b', 'c'].map(scene.id);

            assert.deepEqual(await browser.tabs.hide(ids), ids.slice(1));
            assert.deepEqual(await scene.strip(), ['x', 'a*', 'b(h)', 'c(h)']);

            await browser.tabs.update(scene.id('x'), {active: true});

            assert.deepEqual(await browser.tabs.hide([scene.id('a')]), [scene.id('a')]);
            assert.deepEqual(await scene.strip(), ['x*', 'a(h)', 'b(h)', 'c(h)']);
            assert.deepEqual(log.take(), [
                'tabs.onUpdated  b  {hidden: true}',
                'tabs.onUpdated  c  {hidden: true}',
                'tabs.onActivated  x  previous:a',
                'tabs.onUpdated  a  {hidden: true}',
            ]);
        }

        // R26.09: a tab that is hidden already is not hidden again. By the Firefox sources a pinned tab is passed over too,
        // and tabs.show leaves a tab that is not hidden as it is
        {
            const scene = buildScene(t, ['p(p)', 'a*', 'b(h)', 'c']);
            const {browser} = scene;
            const log = watchStrip(scene, ['tabs.onUpdated']);

            assert.deepEqual(await browser.tabs.hide([scene.id('b')]), []);
            assert.deepEqual(await browser.tabs.hide([scene.id('b'), scene.id('c')]), [scene.id('c')]);
            assert.deepEqual(await scene.strip(), ['p(p)', 'a*', 'b(h)', 'c(h)']);
            assert.deepEqual(log.take(), ['tabs.onUpdated  c  {hidden: true}']);

            assert.deepEqual(await browser.tabs.hide(scene.id('p')), []);
            assert.equal(await browser.tabs.show(['p', 'a', 'c'].map(scene.id)), undefined);
            assert.deepEqual(await scene.strip(), ['p(p)', 'a*', 'b(h)', 'c']);
            assert.deepEqual(log.take(), ['tabs.onUpdated  c  {hidden: false}']);
            await assert.rejects(browser.tabs.hide([scene.id('c'), 2147483647]), {message: 'Invalid tab ID: 2147483647'});
            assert.deepEqual(await scene.strip(), ['p(p)', 'a*', 'b(h)', 'c']);
        }

        // R37.01-R37.06: tabs.onUpdated {hidden} comes before the resolve of tabs.hide and of tabs.show - paced, rapid, with
        // a discard between the two, and for a tab hidden right at the resolve of its create, loaded or born discarded
        {
            const scene = buildScene(t, ['keep*', 'a', 'b', 'c']);
            const {browser, profile} = scene;
            const ids = ['a', 'b', 'c'].map(scene.id);
            const lines = [];
            const call = method => browser.tabs[method](ids).then(() => lines.push(`${method} resolved`));
            const hide = [...Array(3).fill('hidden:true'), 'hide resolved'];
            const show = [...Array(3).fill('hidden:false'), 'show resolved'];

            browser.tabs.onUpdated.addListener((tabId, changeInfo) => 'hidden' in changeInfo && lines.push(`hidden:${changeInfo.hidden}`));

            await call('hide');
            await call('show');
            await Promise.all([call('hide'), call('show'), call('hide'), call('show')]);
            await call('hide');
            await browser.tabs.discard(ids);
            await call('show');

            assert.deepEqual(lines.splice(0), [hide, show, hide, show, hide, show, hide, show].flat());

            for (const properties of [{}, {discarded: true}]) {
                const created = await browser.tabs.create({url: urlOf('n'), active: false, ...properties});

                await browser.tabs.hide(created.id).then(() => lines.push('hide resolved'));
                await profile.settled();

                assert.deepEqual([lines.splice(0), (await browser.tabs.get(created.id)).hidden], [['hidden:true', 'hide resolved'], true]);
            }
        }

        // R34.04: hide, discard and show leave lastAccessed as it is; a discarded tab keeps its address and loads it again
        // when it is activated
        {
            const scene = buildScene(t, ['keep*', 'a', 'b']);
            const {browser, profile} = scene;
            const ids = ['a', 'b'].map(scene.id);
            const log = watchStrip(scene, ['tabs.onUpdated', 'tabs.onActivated']);
            const read = async () => (await Promise.all(ids.map(id => browser.tabs.get(id)))).map(tab => [tab.lastAccessed, tab.url, tab.status]);
            const before = await read();

            for (const [method, row] of [['hide', ['keep*', 'a(h)', 'b(h)']], ['discard', ['keep*', 'a(h)', 'b(h)']], ['show', ['keep*', 'a', 'b']]]) {
                await profile.wait(250);
                await browser.tabs[method](ids);

                assert.deepEqual([await scene.strip(), await read()], [row, before]);
            }

            assert.deepEqual((await browser.tabs.query({discarded: true})).map(tab => tab.id), ids);

            await browser.tabs.update(ids[0], {active: true});

            assert.deepEqual(log.take(), [
                'tabs.onUpdated  a  {hidden: true}',
                'tabs.onUpdated  b  {hidden: true}',
                'tabs.onUpdated  a  {discarded: true}',
                'tabs.onUpdated  b  {discarded: true}',
                'tabs.onUpdated  a  {hidden: false}',
                'tabs.onUpdated  b  {hidden: false}',
                'tabs.onUpdated  a  {discarded: false}',
                'tabs.onActivated  a  previous:keep',
            ]);

            await profile.settled();

            assert.deepEqual(await scene.strip(), ['keep', 'a*', 'b']);
        }

        // tabs.discard by the Firefox sources: the active tab of a window and a discarded tab stay as they are, the event
        // comes before the answer, and the page of the tab is gone
        {
            const scene = buildScene(t, ['a*', 'b', 'c']);
            const {browser, profile} = scene;
            const log = watchStrip(scene, ['tabs.onUpdated']);
            const page = profile.addon.open('/manage/manage.html');
            const pageTab = await page.browser.tabs.getCurrent();

            await browser.tabs.discard(scene.id('c'));
            log.take();
            await log.call('tabs.discard', browser.tabs.discard(['a', 'b', 'c', 'b'].map(scene.id)));

            assert.deepEqual(log.take(), ['tabs.onUpdated  b  {discarded: true}', 'tabs.discard  resolved']);
            assert.deepEqual((await browser.tabs.query({windowId: scene.windowId})).map(tab => tab.discarded), [false, true, true, false]);

            await browser.tabs.discard(pageTab.id);

            assert.deepEqual([page.closed, (await browser.tabs.get(pageTab.id)).url], [true, pageTab.url]);
            await assert.rejects(browser.tabs.discard([scene.id('a'), 2147483647]), {message: 'Invalid tab ID: 2147483647'});

            // a tab that is loading: not measured
            const created = await scene.create('n');

            throwsNotModeled(profile, () => browser.tabs.discard(created.id), /the discard of a tab that is loading/);
        }
    });

    test('the opener of a tab: R14.01, R14.03-R14.06, R14.15, R14.17, R16.01, R16.04, R44.11, R44.12, R45.09 (BEHAVIOR-OPENER.md §1, §3-§6, §10, §11, §17, §18, §20)', async t => {
        // R14.01: the opener of tabs.create is on the answer, in tabs.get and in tabs.query at once, with no tabs.onUpdated
        {
            const scene = buildScene(t, ['p*', 'x']);
            const lines = watchLinks(scene);
            const created = await scene.create('c', {openerTabId: scene.id('p'), index: 2});

            await scene.profile.settled();

            assert.deepEqual([created.openerTabId, (await scene.browser.tabs.get(created.id)).openerTabId, await scene.links(), lines], [scene.id('p'), scene.id('p'), ['p*', 'x', 'c→p'], []]);
        }

        // R14.03, R14.15: tabs.update sets the opener, points it at another tab, clears it with -1, points the tab at itself;
        // one tabs.onUpdated each, with openerTabId as its only key, and none for a listener with a filter of properties
        {
            const scene = buildScene(t, ['p*', 'c', 'x']);
            const {browser, profile} = scene;
            const lines = watchLinks(scene);
            const filtered = [];

            browser.tabs.onUpdated.addListener(tabId => filtered.push(tabId), {properties: ['title', 'status', 'favIconUrl', 'hidden', 'pinned', 'discarded', 'audible', 'groupId']});

            const set = await scene.point('c', 'p');

            assert.deepEqual([set.openerTabId, await scene.links()], [scene.id('p'), ['p*', 'c→p', 'x']]);

            await scene.point('c', 'x');

            assert.deepEqual(await scene.links(), ['p*', 'c→x', 'x']);

            const cleared = await scene.point('c', null);

            assert.deepEqual(['openerTabId' in cleared, await scene.links()], [false, ['p*', 'c', 'x']]);

            await scene.point('c', 'c');
            await scene.point('c', 'c');
            await profile.settled();

            assert.deepEqual(await scene.links(), ['p*', 'c→c', 'x']);
            assert.deepEqual(lines.splice(0), [
                'tabs.onUpdated  c  {openerTabId: p}  tab.opener=p',
                'tabs.onUpdated  c  {openerTabId: x}  tab.opener=x',
                'tabs.onUpdated  c  {openerTabId: none}  tab.opener=none',
                'tabs.onUpdated  c  {openerTabId: c}  tab.opener=c',
            ]);
            assert.deepEqual(filtered, []);

            // by the Firefox sources: an id no tab has is refused, once the other changes of the call are made
            await assert.rejects(browser.tabs.update(scene.id('c'), {muted: true, openerTabId: 2147483647}), {message: 'Invalid tab ID: 2147483647'});
            assert.deepEqual([(await browser.tabs.get(scene.id('c'))).mutedInfo.muted, await scene.links()], [true, ['p*', 'c→c', 'x']]);
        }

        // R14.04: hide and show leave the links as they are; a hidden tab is pointed at a visible opener and at a hidden one
        {
            const scene = buildScene(t, ['x*', 'p', 'c1', 'c2']);
            const {browser} = scene;
            const hide = names => browser.tabs.hide(names.map(scene.id));

            await scene.point('c1', 'p');
            await scene.point('c2', 'p');
            await hide(['c1']);

            assert.deepEqual(await scene.links(), ['x*', 'p', 'c1→p(h)', 'c2→p']);

            await hide(['p']);

            assert.deepEqual(await scene.links(), ['x*', 'p(h)', 'c1→p(h)', 'c2→p']);

            await hide(['c2']);
            await scene.point('c2', 'x');

            assert.deepEqual(await scene.links(), ['x*', 'p(h)', 'c1→p(h)', 'c2→x(h)']);

            await scene.point('c2', 'p');

            assert.deepEqual(await scene.links(), ['x*', 'p(h)', 'c1→p(h)', 'c2→p(h)']);

            await browser.tabs.show(['p', 'c1', 'c2'].map(scene.id));

            assert.deepEqual(await scene.links(), ['x*', 'p', 'c1→p', 'c2→p']);
        }

        // R14.05: a discard leaves the links as they are, a discarded tab is pointed at a loaded opener and at a discarded
        // one, and the load of the tab keeps its link
        {
            const scene = buildScene(t, ['x*', 'p', 'c1', 'c2']);
            const {browser} = scene;

            await scene.point('c1', 'p');
            await scene.point('c2', 'p');
            await browser.tabs.discard(scene.id('c1'));
            await browser.tabs.discard(scene.id('p'));

            assert.deepEqual(await scene.links(), ['x*', 'p', 'c1→p', 'c2→p']);

            await browser.tabs.discard(scene.id('c2'));
            await scene.point('c2', 'x');

            assert.deepEqual(await scene.links(), ['x*', 'p', 'c1→p', 'c2→x']);

            await scene.point('c2', 'p');
            await scene.activate('c1');
            await scene.profile.settled();

            assert.deepEqual(await scene.links(), ['x', 'p', 'c1→p*', 'c2→p']);
            assert.deepEqual((await browser.tabs.query({discarded: true})).map(tab => scene.names.get(tab.id)), ['p', 'c2']);
        }

        // R14.06: the opener closes, and its tab is left without a link: it is not handed to the opener of the opener, and
        // no tabs.onUpdated tells the loss
        {
            const scene = buildScene(t, ['x*', 'g', 'p', 'c']);

            await scene.point('p', 'g');
            await scene.point('c', 'p');

            const lines = watchLinks(scene);

            await scene.browser.tabs.remove(scene.id('p'));
            await scene.profile.settled();

            assert.deepEqual([await scene.links(), lines.splice(0)], [['x*', 'g', 'c'], ['tabs.onRemoved  p']]);

            // R45.09: the browser still keeps something of the closed opener - a -1 after it is told, once
            await scene.point('c', null);
            await scene.point('c', null);
            await scene.profile.settled();

            assert.deepEqual(lines, ['tabs.onUpdated  c  {openerTabId: none}  tab.opener=none']);
        }

        // R16.01, R16.04: tabs.create takes a hidden opener, a hidden and discarded one, a discarded one; a tab born
        // discarded carries the link too
        {
            const scene = buildScene(t, ['x*', 'p', 'a']);
            const {browser} = scene;
            const child = (name, index, properties = {}) => scene.create(name, {openerTabId: scene.id('p'), index, ...properties});

            await browser.tabs.hide(scene.id('p'));
            await child('c1', 3);

            assert.deepEqual(await scene.links(), ['x*', 'p(h)', 'a', 'c1→p']);

            await browser.tabs.discard(scene.id('p'));
            await child('c2', 4);
            await browser.tabs.show(scene.id('p'));
            await child('c3', 5);

            const lazy = await child('c4', 6, {discarded: true, title: 'c4'});

            assert.deepEqual([await scene.links(), lazy.discarded, lazy.openerTabId], [['x*', 'p', 'a', 'c1→p', 'c2→p', 'c3→p', 'c4→p'], true, scene.id('p')]);
        }

        // R14.17: the pin keeps the links to the tab and from it; a pinned tab takes a link, is an opener for tabs.update and
        // for tabs.create, takes the -1; the unpin brings nothing back
        {
            const scene = buildScene(t, ['x*', 'g', 'p', 'c1', 'c2', 'y']);
            const {browser} = scene;

            await scene.point('p', 'g');
            await scene.point('c1', 'p');
            await scene.point('c2', 'c1');

            const lines = watchLinks(scene);

            await browser.tabs.update(scene.id('p'), {pinned: true});

            assert.deepEqual(await scene.links(), ['p→g(p)', 'x*', 'g', 'c1→p', 'c2→c1', 'y']);

            await scene.point('p', 'x');
            await scene.point('y', 'p');
            await scene.create('n', {openerTabId: scene.id('p'), index: 6});

            assert.deepEqual(await scene.links(), ['p→x(p)', 'x*', 'g', 'c1→p', 'c2→c1', 'y→p', 'n→p']);

            await scene.point('p', null);
            await scene.point('c1', null);

            assert.deepEqual(await scene.links(), ['p(p)', 'x*', 'g', 'c1', 'c2→c1', 'y→p', 'n→p']);

            await browser.tabs.update(scene.id('p'), {pinned: false});
            await scene.profile.settled();

            assert.deepEqual(await scene.links(), ['p', 'x*', 'g', 'c1', 'c2→c1', 'y→p', 'n→p']);
            assert.deepEqual(lines, [
                'tabs.onMoved  p  2 → 0',
                'tabs.onUpdated  p  {pinned: true}',
                'tabs.onUpdated  p  {openerTabId: x}  tab.opener=x',
                'tabs.onUpdated  y  {openerTabId: p}  tab.opener=p',
                'tabs.onUpdated  p  {openerTabId: none}  tab.opener=none',
                'tabs.onUpdated  c1  {openerTabId: none}  tab.opener=none',
                'tabs.onUpdated  p  {pinned: false}',
            ]);
        }

        // R44.11: a link tabs.update set does not bring the focus to the opener - set on the active tab, or before the tab
        // was activated: the next visible tab to the right takes it
        {
            const scene = buildScene(t, ['p*', 'x', 'c1', 'y', 'c2', 'z']);
            const {browser, profile} = scene;

            await scene.activate('x');
            await scene.activate('c1');
            await scene.point('c1', 'p');

            assert.deepEqual(await scene.links(), ['p', 'x', 'c1→p*', 'y', 'c2', 'z']);

            await browser.tabs.remove(scene.id('c1'));

            assert.deepEqual(await scene.links(), ['p', 'x', 'y*', 'c2', 'z']);

            await scene.activate('x');
            await scene.point('c2', 'p');
            await scene.activate('c2');

            assert.deepEqual(await scene.links(), ['p', 'x', 'y', 'c2→p*', 'z']);

            await browser.tabs.remove(scene.id('c2'));
            await profile.settled();

            assert.deepEqual(await scene.links(), ['p', 'x', 'y', 'z*']);
        }

        // R44.12: the opener tabs.create linked the tab to was hidden since - it is passed over and stays hidden. A link
        // tabs.update changed since is not measured
        {
            const hidden = await childScene(t, {active: true});
            const changed = await childScene(t, {active: true});
            const log = watchStrip(hidden, ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated']);

            await hidden.browser.tabs.hide([hidden.id('p')]);
            await hidden.profile.settled();

            assert.deepEqual(await hidden.links(), ['p(h)', 'x', 'c→p*', 'y']);
            log.take();

            await hidden.browser.tabs.remove(hidden.id('c'));

            assert.deepEqual(await hidden.links(), ['p(h)', 'x', 'y*']);
            assert.deepEqual(log.take(), ['tabs.onRemoved  c  isWindowClosing:false', 'tabs.onActivated  y  previous:-']);

            await changed.point('c', 'x');

            throwsNotModeled(changed.profile, () => changed.browser.tabs.remove(changed.id('c')), /tabs\.update changed its opener since/);
        }
    });

    test('a window made of a tab, and a tab the user drags: R45.06-R45.08, R45.11-R45.14 (BEHAVIOR-CREATE-TABS.md §69; BEHAVIOR-MOVE-TABS.md §10)', async t => {
        const WATCH = ['tabs.onDetached', 'tabs.onAttached', 'tabs.onActivated', 'tabs.onMoved', 'tabs.onCreated', 'tabs.onRemoved', 'tabs.onUpdated', 'windows.onCreated', 'windows.onRemoved', 'windows.onFocusChanged'];
        // the events of a window made of the tab `name`, which stood at `index`; next - the tab that takes the focus in the
        // window it left when it was the active one there
        const birthLines = (name, index, windowId, next = null) => [
            `tabs.onDetached  ${name}  from index:${index}`,
            `tabs.onAttached  ${name}  to index:0  [other window]`,
            'windows.onCreated  type:normal focused:false',
            'windows.onFocusChanged  none',
            `windows.onFocusChanged  window ${windowId}`,
            ...next ? [`tabs.onActivated  ${next}  previous:-`] : [],
            `tabs.onActivated  ${name}  previous:${name}`,
        ];

        // R45.06, R45.07: windows.create({tabId}) answers after every event of the new window; the tab keeps its id, the
        // window has no tab of its own
        for (const [cells, next, after] of [
            [['a*', 'm', 'b'], null, ['a*', 'b']],
            [['a', 'm*', 'b'], 'b', ['a', 'b*']],
        ]) {
            const scene = buildScene(t, cells);
            const {browser, profile} = scene;
            const log = watchStrip(scene, WATCH);
            const win = await log.call('windows.create', browser.windows.create({tabId: scene.id('m')}));

            await profile.settled();

            assert.deepEqual([log.take(), win.focused, win.tabs.map(tab => `${scene.names.get(tab.id)} index:${tab.index} active:${tab.active}`)], [[...birthLines('m', 1, win.id, next), 'windows.create  resolved'], true, ['m index:0 active:true']]);
            assert.deepEqual([await scene.strip(), await scene.strip(win.id), (await browser.windows.getLastFocused()).id], [after, ['m*'], win.id]);
        }

        // R45.08: a hidden tab arrives shown with no event of it. Its log has the focus of the window it left once more:
        // what a listener that was just added is told once (BEHAVIOR-CREATE-TABS.md §70), which the profile does not tell
        {
            const scene = buildScene(t, ['a*', 'h(h)', 'b']);
            const log = watchStrip(scene, WATCH);
            const win = await scene.browser.windows.create({tabId: scene.id('h')});

            await scene.profile.settled();

            assert.deepEqual(log.take(), birthLines('h', 1, win.id));
            assert.deepEqual([await scene.strip(), await scene.strip(win.id)], [['a*', 'b'], ['h*']]);
        }

        // what is refused (the Firefox sources: ext-windows.js), and what was not measured
        {
            const scene = buildScene(t, ['a*', 'h(h)', 'b'], {others: [['only*']], containers: [{name: 'Work', color: 'blue', icon: 'briefcase'}]});
            const {browser, profile} = scene;
            const create = createData => browser.windows.create(createData);

            await assert.rejects(create({tabId: scene.id('b'), url: urlOf('n')}), {message: '`tabId` may not be used in conjunction with `url`'});
            await assert.rejects(create({tabId: scene.id('b'), allowScriptsToClose: true}), {message: '`tabId` may not be used in conjunction with `allowScriptsToClose`'});
            await assert.rejects(create({tabId: scene.id('b'), cookieStoreId: 'firefox-container-6'}), {message: '`cookieStoreId` must match the tab\'s cookieStoreId'});
            await assert.rejects(create({tabId: 2147483647}), {message: 'Invalid tab ID: 2147483647'});
            throwsNotModeled(profile, () => create({tabId: scene.id('only')}), /not the normal window in focus/);
            throwsNotModeled(profile, () => create({tabId: scene.id('b'), type: 'popup'}), /a type that is not normal/);
            assert.deepEqual(await scene.strip(), ['a*', 'h(h)', 'b']);
        }

        // R45.11, R45.12: the user drops a tab on empty space - the events of windows.create({tabId}) for the active tab,
        // after the press that activates a tab which is not the active one
        for (const [cells, pressed] of [
            [['a', 'm*', 'b'], []],
            [['a*', 'm', 'b'], ['tabs.onActivated  m  previous:a']],
        ]) {
            const scene = buildScene(t, cells);
            const {profile} = scene;
            const log = watchStrip(scene, WATCH);
            const windowId = profile.user.detachTab(scene.id('m'));

            await profile.settled();

            assert.deepEqual(log.take(), [...pressed, ...birthLines('m', 1, windowId, 'b')]);
            assert.deepEqual([await scene.strip(), await scene.strip(windowId)], [['a', 'b*'], ['m*']]);
        }

        // R45.13, R45.14: inside its strip the dragged tab tells tabs.onMoved alone, after the press that activates it
        {
            const scene = buildScene(t, ['a*', 'b', 'c', 'd']);
            const {profile} = scene;
            const log = watchStrip(scene, WATCH);

            profile.user.moveTab(scene.id('d'), 1);
            await profile.settled();

            assert.deepEqual([await scene.strip(), log.take()], [['a', 'd*', 'b', 'c'], ['tabs.onActivated  d  previous:a', 'tabs.onMoved  d  3 → 1']]);

            profile.user.moveTab(scene.id('d'), 2);
            await profile.settled();

            assert.deepEqual([await scene.strip(), log.take()], [['a', 'b', 'd*', 'c'], ['tabs.onMoved  d  1 → 2']]);
        }

        // what was not measured, and a wrong use
        {
            const scene = buildScene(t, ['p(p)', 'a', 'b*', 'c', 'h(h)'], {others: [['only*']]});
            const {profile} = scene;

            assert.throws(() => profile.user.moveTab(scene.id('b'), 0), {name: 'NotModeledError', message: /across the edge of the pinned tabs/});
            assert.throws(() => profile.user.moveTab(scene.id('b'), 4), /the index of a tab it shows/);
            assert.throws(() => profile.user.moveTab(scene.id('b'), 5), /the index of a tab it shows/);
            assert.throws(() => profile.user.detachTab(scene.id('h')), /not a tab the strip shows/);
            assert.throws(() => profile.user.detachTab(scene.id('only')), {name: 'NotModeledError', message: /not the normal window in focus/});
            assert.throws(() => profile.user.moveTab(scene.id('only'), 0), {name: 'NotModeledError', message: /not the normal window in focus/});
            assert.throws(() => profile.user.detachTab(scene.id('p')), {name: 'NotModeledError', message: /a pinned tab that leaves its window/});
            assert.deepEqual([await scene.strip(), profile.notModeled], [['p(p)', 'a', 'b*', 'c', 'h(h)'], []]);
        }

        // a drag over hidden tabs, and the press on a tab tabs.create linked to an opener: nothing changes before the refusal
        {
            const scene = buildScene(t, ['a*', 'h(h)', 'b', 'c']);
            const {profile} = scene;

            await scene.create('linked', {openerTabId: scene.id('a'), index: 4});
            await profile.settled();

            assert.throws(() => profile.user.moveTab(scene.id('c'), 0), {name: 'NotModeledError', message: /over hidden tabs/});
            assert.throws(() => profile.user.detachTab(scene.id('linked')), {name: 'NotModeledError', message: /linked to an opener and drags it out/});
            assert.deepEqual(await scene.strip(), ['a*', 'h(h)', 'b', 'c', 'linked']);
        }
    });

    test('tabs.group and tabs.ungroup: R2.09-R2.12, R3.01, R7.03, R7.08, R26.01-R26.08, R26.13, R46.27 (BEHAVIOR-TABGROUPS.md §3, §5, §9, §12, §22, §23, §33)', async t => {
        const WATCH = ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onRemoved', 'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved'];
        const born = 'tabGroups.onCreated  🟥  title:"" collapsed:false';

        // the tables of R2.09, R2.10, R2.12: a new group forms around the first tab of the list, the others are pulled to
        // it in the order of the list; tabGroups.onCreated, the moves, then every tab tells its group
        for (const [cells, grouped, after, moves] of [
            [['gr1*', 'x1', 'gr2', 'x2', 'gr3'], ['gr1', 'gr2', 'gr3'], ['🟥 gr1*', '🟥 gr2', '🟥 gr3', 'x1', 'x2'], ['tabs.onMoved  gr2  2 → 1', 'tabs.onMoved  gr3  4 → 2']],
            [['gr1*', 'x1', 'gr2', 'x2', 'gr3'], ['gr3', 'gr1', 'gr2'], ['x1', 'x2', '🟥 gr3', '🟥 gr1*', '🟥 gr2'], ['tabs.onMoved  gr1  0 → 4', 'tabs.onMoved  gr2  1 → 4']],
            [['x1*', 'hid(h)', 'x2'], ['hid'], ['x1*', '🟥 hid(h)', 'x2'], []],
        ]) {
            const scene = buildScene(t, cells);
            const log = watchStrip(scene, WATCH);
            const groupId = await scene.group(grouped);

            assert.deepEqual(log.take(), [born, ...moves, ...joins('🟥', ...grouped)]);
            assert.deepEqual(await scene.strip(), after);
            assert.deepEqual(await scene.browser.tabGroups.get(groupId), {collapsed: false, color: 'blue', id: groupId, title: '', windowId: scene.windowId});
        }

        // the tables of R2.11, R7.03, R7.08, R26.01-R26.04: the tabs leave in the order of the strip to right after the
        // last tab of the group, or stay before it when the first of them is its first tab; a group left without a tab
        // tells that it is gone before its tabs tell that they left; a tab that is in no group is passed over
        for (const [cells, grouped, ungrouped, after, events] of [
            [['x1*', 'gr1', 'gr2', 'gr3', 'gr4', 'x2'], ['gr1', 'gr2', 'gr3', 'gr4'], ['gr2', 'gr3'], ['x1*', '🟥 gr1', '🟥 gr4', 'gr2', 'gr3', 'x2'], ['tabs.onMoved  gr2  2 → 4', 'tabs.onMoved  gr3  2 → 4', ...leaves('gr2', 'gr3')]],
            [['x', 'a*', 'b', 'c'], ['a', 'b', 'c'], ['a', 'b', 'c'], ['x', 'a*', 'b', 'c'], ['tabGroups.onRemoved  🟥  title:"G" collapsed:false', ...leaves('a', 'b', 'c')]],
            [['keep1*', 'gr1', 'gr2(h)', 'gr3'], ['gr1', 'gr2', 'gr3'], ['gr2'], ['keep1*', '🟥 gr1', '🟥 gr3', 'gr2(h)'], ['tabs.onMoved  gr2  2 → 3', ...leaves('gr2')]],
            [['a*', 'b', 'c'], [], ['b'], ['a*', 'b', 'c'], []],
            [['x*', 'gr1', 'gr2', 'y'], ['gr1', 'gr2'], ['gr2', 'y'], ['x*', '🟥 gr1', 'gr2', 'y'], leaves('gr2')],
            [['p1*(p)', 'a', 'b'], [], ['p1'], ['p1*(p)', 'a', 'b'], []],
            [['p1*(p)', 'x', 'gr1', 'gr2'], ['gr1', 'gr2'], ['gr2', 'p1'], ['p1*(p)', 'x', '🟥 gr1', 'gr2'], leaves('gr2')],
        ]) {
            const scene = buildScene(t, cells);

            if (grouped.length) {
                await scene.group(grouped, {title: 'G'});
            }

            const log = watchStrip(scene, WATCH);

            assert.equal(await scene.browser.tabs.ungroup(ungrouped.map(scene.id)), undefined);
            assert.deepEqual([log.take(), await scene.strip()], [events, after]);
        }

        // R46.27: a tab the user closed is a tab of its group until it has left the strip, and the group lives that long
        {
            const scene = buildScene(t, ['x*', 'g1', 'g2', 'y']);
            const {browser, profile} = scene;
            const groupId = await scene.group(['g1', 'g2']);
            const log = watchStrip(scene, WATCH);

            profile.user.closeTab(scene.id('g1'));
            await browser.tabs.ungroup(scene.id('g2'));

            assert.deepEqual([log.take(), (await browser.tabGroups.query({})).map(group => group.id)], [['tabs.onRemoved  g1  isWindowClosing:false', ...leaves('g2')], [groupId]]);

            await profile.settled();

            assert.deepEqual([log.take(), await browser.tabGroups.query({}), await scene.strip()], [['tabGroups.onRemoved  🟥  title:"" collapsed:false'], [], ['x*', 'g2', 'y']]);
        }

        // R7.08: a hidden tab that left its group is shown where it stands
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2(h)', 'gr3']);
            const {browser} = scene;

            await scene.group(['gr1', 'gr2', 'gr3']);
            await browser.tabs.ungroup([scene.id('gr2')]);

            const log = watchStrip(scene, WATCH);

            await browser.tabs.show(scene.id('gr2'));

            assert.deepEqual([log.take(), await scene.strip()], [['tabs.onUpdated  gr2  {hidden: false}'], ['keep1*', '🟥 gr1', '🟥 gr3', 'gr2']]);
        }

        // the tables of R26.05-R26.08 and R26.13: a tab joins a group at its start when it stands before it, at its end
        // otherwise, so a tab next to the group does not move; a tab of the group stays as it is, with no event
        for (const [cells, grouped, joined, after, events] of [
            [['k*', 'x', 'gr1', 'gr2', 'y'], ['gr1', 'gr2'], ['x'], ['k*', '🟥 x', '🟥 gr1', '🟥 gr2', 'y'], joins('🟥', 'x')],
            [['k*', 'gr1', 'gr2', 'y', 'z'], ['gr1', 'gr2'], ['y'], ['k*', '🟥 gr1', '🟥 gr2', '🟥 y', 'z'], joins('🟥', 'y')],
            [['x*', 'k1', 'k2', 'gr1', 'gr2', 'y'], ['gr1', 'gr2'], ['x'], ['k1', 'k2', '🟥 x*', '🟥 gr1', '🟥 gr2', 'y'], ['tabs.onMoved  x  0 → 2', ...joins('🟥', 'x')]],
            [['k*', 'gr1', 'gr2', 'gr3', 'y'], ['gr1', 'gr2', 'gr3'], ['gr1'], ['k*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'y'], []],
            [['k*', 'gr1', 'gr2', 'gr3', 'y'], ['gr1', 'gr2', 'gr3'], ['gr2'], ['k*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'y'], []],
            [['k*', 'x', 'gr1', 'gr2', 'y'], ['gr1', 'gr2'], ['y', 'x'], ['k*', '🟥 x', '🟥 gr1', '🟥 gr2', '🟥 y'], joins('🟥', 'x', 'y')],
            // by the Firefox sources (tabgroup.mjs, addTabs), no fact has it: a tab far after the group lands at its end
            [['k*', 'gr1', 'gr2', 'y', 'z'], ['gr1', 'gr2'], ['z'], ['k*', '🟥 gr1', '🟥 gr2', '🟥 z', 'y'], ['tabs.onMoved  z  4 → 3', ...joins('🟥', 'z')]],
        ]) {
            const scene = buildScene(t, cells);
            const groupId = await scene.group(grouped, {title: 'G'});
            const log = watchStrip(scene, WATCH);

            assert.equal(await scene.browser.tabs.group({tabIds: joined.map(scene.id), groupId}), groupId);
            assert.deepEqual([log.take(), await scene.strip()], [events, after]);
        }

        // R3.01: the id of a group cannot be changed, and the same tabs grouped again are another group
        {
            const scene = buildScene(t, ['x1*', 'gr1', 'gr2', 'x2']);
            const {browser} = scene;
            const firstId = await scene.group(['gr1', 'gr2']);

            assert.throws(() => browser.tabGroups.update(firstId, {id: firstId + 1000}), {message: 'Type error for parameter updateProperties (Unexpected property "id") for tabGroups.update.'});
            assert.equal((await browser.tabGroups.query({windowId: scene.windowId}))[0].id, firstId);

            await browser.tabs.ungroup(['gr1', 'gr2'].map(scene.id));

            assert.notEqual(await scene.group(['gr1', 'gr2']), firstId);
            await assert.rejects(browser.tabGroups.get(firstId), {message: `No group with id: ${firstId}`});
        }

        // what is refused (the Firefox sources: ext-tabs.js), and what was not measured
        {
            const scene = buildScene(t, ['p(p)', 'a*', 'gr1', 'gr2', 'h1', 'h2'], {others: [['far1*', 'far2']]});
            const {browser, profile} = scene;
            const groupId = await scene.group(['gr1', 'gr2']);
            const otherId = await scene.group(['h1', 'h2']);
            const farId = await browser.tabs.group({tabIds: scene.id('far2'), createProperties: {windowId: scene.windowIds[1]}});
            const group = options => browser.tabs.group(options);

            await assert.rejects(group({tabIds: [scene.id('a'), 2147483647]}), {message: 'Invalid tab ID: 2147483647'});
            await assert.rejects(group({tabIds: scene.id('a'), groupId: 5}), {message: 'No group with id: 5'});
            await assert.rejects(group({tabIds: scene.id('a'), createProperties: {windowId: 2147483647}}), {message: 'Invalid window ID: 2147483647'});
            await assert.rejects(browser.tabs.ungroup([scene.id('gr1'), 2147483647]), {message: 'Invalid tab ID: 2147483647'});
            throwsNotModeled(profile, () => group({tabIds: scene.id('p'), groupId}), /a pinned tab that joins a group/);
            throwsNotModeled(profile, () => group({tabIds: [scene.id('p'), scene.id('gr1')]}), /a pinned tab that joins a group, or is put into a new one with a tab of a group/);
            throwsNotModeled(profile, () => group({tabIds: scene.id('far1')}), /a tab of another window put into a group, which is the active tab of its window/);
            throwsSchemaError(() => group({}), 'Type error for parameter options (Property "tabIds" is required) for tabs.group.');
            throwsSchemaError(() => group({tabIds: []}), 'Type error for parameter options (Error processing tabIds: Value must either: be an integer value, or have at least 1 items) for tabs.group.');
            throwsSchemaError(() => browser.tabs.ungroup(), 'Incorrect argument types for tabs.ungroup.');
            throwsSchemaError(() => browser.tabs.ungroup([]), 'Type error for parameter tabIds (Value must either: be an integer value, or have at least 1 items) for tabs.ungroup.');
            assert.deepEqual(await scene.strip(), ['p(p)', 'a*', '🟥 gr1', '🟥 gr2', '🟩 h1', '🟩 h2']);
            assert.deepEqual((await browser.tabGroups.query({})).map(({id, color}) => [id, color]), [[groupId, 'blue'], [otherId, 'purple'], [farId, 'cyan']]);
        }
    });

    test('the native groups of launch: profile.tabGroup, what a group of the scene is like, the scenes launch refuses', async t => {
        const profile = launch(t, {
            windows: [
                {
                    tabs: [{name: 'x'}, {name: 'a1', group: 'A'}, {name: 'a2', group: 'A', hidden: true}, {name: 'b1', group: 'B'}],
                    groups: {B: {title: 'second', color: 'red', collapsed: true}},
                },
                {tabs: [{name: 'c1', group: 'C'}]},
            ],
        });
        const {browser} = profile.addon.background();
        const [first, second] = profile.snapshot().windows;
        const groupIds = ['A', 'B', 'C'].map(profile.tabGroup);

        assert.deepEqual(await browser.tabGroups.query({}), [
            {collapsed: false, color: 'blue', id: groupIds[0], title: '', windowId: first.id},
            {collapsed: true, color: 'red', id: groupIds[1], title: 'second', windowId: first.id},
            {collapsed: false, color: 'purple', id: groupIds[2], title: '', windowId: second.id},
        ]);
        assert.deepEqual((await browser.tabs.query({})).map(tab => tab.groupId), [-1, groupIds[0], groupIds[0], groupIds[1], groupIds[2]]);
        assert.deepEqual(first.tabGroups.map(group => group.id), groupIds.slice(0, 2));
        assert.equal(new Set(groupIds).size, 3);
        assert.throws(() => profile.tabGroup('D'), /launch named no such group/);

        // a group of the scene is a group of the browser: its tab leaves it like any other
        await browser.tabs.ungroup(profile.tab('b1'));

        assert.deepEqual((await browser.tabGroups.query({})).map(group => group.id), [groupIds[0], groupIds[2]]);

        const refused = (windows, message) => assert.throws(() => launch(t, {windows}), message);

        refused([{tabs: [{group: 'A'}, {}, {group: 'A'}]}], /the tabs of the group "A" stand next to each other/);
        refused([{tabs: [{group: 'A'}]}, {tabs: [{group: 'A'}]}], /the tabs of the group "A" stand next to each other/);
        refused([{tabs: [{}], groups: {A: {}}}], /no tab of the window is in the group "A"/);
        refused([{tabs: [{pinned: true, group: 'A'}, {}]}], /"group" excludes "pinned"/);
        refused([{tabs: [{group: 'A'}], groups: {A: {color: 'gray'}}}], /Invalid value of "color" in the group "A" of launch/);
        refused([{tabs: [{group: 'A'}], groups: {A: {titel: 'x'}}}], /Unknown key "titel" in the group "A" of launch/);
    });

    test('tabGroups.get, query, update and move: a collapsed group, the query, a group that steps over another, the color of a new group, what is refused: R1.01, R3.02, R3.03, R4.02, R46.07 (BEHAVIOR-TABGROUPS.md §5, §28; the Firefox sources: ext-tabGroups.js, tabgroup-menu.mjs)', async t => {
        const GROUP_WATCH = ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated', 'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved'];

        // R1.01: a tab without a group tells TAB_GROUP_ID_NONE, a window without groups has none
        {
            const {browser, windowId} = buildScene(t, ['a*', 'b']);

            assert.deepEqual([(await browser.tabs.query({}))[0].groupId, browser.tabGroups.TAB_GROUP_ID_NONE, await browser.tabGroups.query({windowId})], [-1, -1, []]);
        }

        // R3.02, R3.03, R4.02: collapsed is a flag of the group, its tabs are not hidden, and a tab activated in a collapsed
        // group tells tabs.onActivated alone
        {
            const scene = buildScene(t, ['x1*', 'gr1', 'gr2', 'gr3', 'x2', 'g1', 'g2']);
            const {browser, profile, windowId} = scene;
            const groupId = await scene.group(['gr1', 'gr2', 'gr3']);
            const secondId = await scene.group(['g1', 'g2']);

            await browser.tabGroups.update(groupId, {title: 'G', color: 'grey', collapsed: true});

            const log = watchStrip(scene, GROUP_WATCH);

            await browser.tabs.update(scene.id('gr2'), {active: true});

            assert.deepEqual(log.take(), ['tabs.onActivated  gr2  previous:x1']);
            assert.deepEqual(await scene.strip(), ['x1', '🟥 gr1', '🟥 gr2*', '🟥 gr3', 'x2', '🟩 g1', '🟩 g2']);
            assert.deepEqual((await browser.tabs.query({hidden: true})), []);

            // query: by the window, the color and the flag; the groups of a window in the order of its strip
            const ids = async queryInfo => (await browser.tabGroups.query(queryInfo)).map(group => group.id);

            assert.deepEqual([await ids({}), await ids({windowId}), await ids({windowId: browser.windows.WINDOW_ID_CURRENT}), await ids({windowId: 2147483647})], [[groupId, secondId], [groupId, secondId], [groupId, secondId], []]);
            assert.deepEqual([await ids({collapsed: true}), await ids({collapsed: false}), await ids({color: 'purple'}), await ids({color: 'grey', collapsed: false})], [[groupId], [secondId], [secondId], []]);
            assert.deepEqual((await browser.tabs.query({groupId: secondId})).map(tab => scene.names.get(tab.id)), ['g1', 'g2']);

            await assert.rejects(browser.tabGroups.update(5, {title: 'none'}), {message: 'No group with id: 5'});
            await assert.rejects(browser.tabGroups.get(5), {message: 'No group with id: 5'});
            throwsNotModeled(profile, () => browser.tabGroups.query({title: 'G'}), /whether a title matches a pattern/);
            throwsSchemaError(() => browser.tabGroups.query(), 'Incorrect argument types for tabGroups.query.');
            throwsSchemaError(() => browser.tabGroups.update(groupId, {color: 'gray'}), 'Type error for parameter updateProperties (Error processing color: Invalid enumeration value "gray") for tabGroups.update.');
            throwsSchemaError(() => browser.tabGroups.get(-1), 'Type error for parameter groupId (Integer -1 is too small (must be at least 0)) for tabGroups.get.');
        }

        // move, R46.07: a group steps over another group as a whole; an index between the tabs of another group or among the
        // pinned tabs is refused
        {
            const scene = buildScene(t, ['p(p)', 'g1', 'g2', 'a*', 'h1', 'h2'], {others: [['far*']]});
            const {browser} = scene;
            const groupId = await scene.group(['g1', 'g2']);

            await scene.group(['h1', 'h2']);

            await assert.rejects(browser.tabGroups.move(groupId, {index: 3}), {message: 'Cannot move the group to an index that is in the middle of another group.'});
            await assert.rejects(browser.tabGroups.move(groupId, {index: 0}), {message: 'Cannot move the group to an index that is in the middle of pinned tabs.'});
            await assert.rejects(browser.tabGroups.move(groupId, {index: 1, windowId: 2147483647}), {message: 'Invalid window ID: 2147483647'});
            assert.deepEqual(await scene.strip(), ['p(p)', '🟥 g1', '🟥 g2', 'a*', '🟩 h1', '🟩 h2']);

            await browser.tabGroups.move(groupId, {index: 4});

            assert.deepEqual(await scene.strip(), ['p(p)', 'a*', '🟩 h1', '🟩 h2', '🟥 g1', '🟥 g2']);

            await browser.tabGroups.move(groupId, {index: 2});

            assert.deepEqual(await scene.strip(), ['p(p)', 'a*', '🟥 g1', '🟥 g2', '🟩 h1', '🟩 h2']);
        }

        // a new group takes the first color no group has; a tenth group is not modeled
        {
            const cells = Array.from({length: 10}, (unused, index) => `t${index}${index ? '' : '*'}`);
            const scene = buildScene(t, cells);
            const {browser, profile} = scene;
            const colors = [];

            for (const name of cells.slice(0, 9)) {
                colors.push((await browser.tabGroups.get(await scene.group([name.replace('*', '')]))).color);
            }

            assert.deepEqual(colors, ['blue', 'purple', 'cyan', 'orange', 'yellow', 'pink', 'green', 'grey', 'red']);
            throwsNotModeled(profile, () => browser.tabs.group({tabIds: scene.id('t9')}), /its color is a random one/);
        }
    });

    test('tabs.move among the tabs of a native group: R1.02-R1.20, R2.01-R2.08, R2.14, R7.07, R46.13, R46.14, R46.24 (BEHAVIOR-TABGROUPS.md §1, §2, §4, §11, §20, §21, §31, §32, §36)', async t => {
        const WATCH = ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onDetached', 'tabs.onAttached', 'tabGroups.onCreated', 'tabGroups.onRemoved'];
        const GROUP = ['gr1', 'gr2', 'gr3'];
        const FROM_BELOW = ['mover*', 'gr1', 'gr2', 'gr3', 'high1', 'high2'];
        const FROM_ABOVE = ['low1*', 'gr1', 'gr2', 'gr3', 'high1', 'mover'];
        const isMove = line => line.startsWith('tabs.onMoved');

        // the tables of R2.01-R2.08: the tab lands at the index and takes the group of the tab that held it
        for (const [cells, index, after] of [
            [FROM_BELOW, 1, ['🟥 gr1', '🟥 mover*', '🟥 gr2', '🟥 gr3', 'high1', 'high2']],
            [FROM_BELOW, 2, ['🟥 gr1', '🟥 gr2', '🟥 mover*', '🟥 gr3', 'high1', 'high2']],
            [FROM_BELOW, 3, ['🟥 gr1', '🟥 gr2', '🟥 gr3', '🟥 mover*', 'high1', 'high2']],
            [FROM_BELOW, 4, ['🟥 gr1', '🟥 gr2', '🟥 gr3', 'high1', 'mover*', 'high2']],
            [FROM_ABOVE, 1, ['low1*', '🟥 mover', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'high1']],
            [FROM_ABOVE, 2, ['low1*', '🟥 gr1', '🟥 mover', '🟥 gr2', '🟥 gr3', 'high1']],
            [FROM_ABOVE, 3, ['low1*', '🟥 gr1', '🟥 gr2', '🟥 mover', '🟥 gr3', 'high1']],
            [FROM_ABOVE, 4, ['low1*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'mover', 'high1']],
        ]) {
            const scene = buildScene(t, cells);
            const groupId = await scene.group(GROUP);
            const [moved] = await scene.browser.tabs.move(scene.id('mover'), {index});

            assert.deepEqual([moved.index, moved.groupId, await scene.strip()], [index, after[index].startsWith('🟥') ? groupId : -1, after]);
        }

        // the tables of R1.02-R1.14, R1.19, R1.20: one tab and a list. The moves come first, then a group that is gone,
        // then the tabs that changed their group: the log of R1.19 has the moves before the tabs, and a group that is
        // gone stands between them by the logs of R7.03 and R10.02, not by a log of these runs. moves - the
        // tabs.onMoved lines where a fact has them
        for (const [cells, grouped, movers, index, after, told, moves = null] of [
            [['mover*', 'out1', 'gr1', 'gr2', 'out2', 'out3'], ['gr1', 'gr2'], ['mover'], 2, ['out1', '🟥 gr1', '🟥 mover*', '🟥 gr2', 'out2', 'out3'], joins('🟥', 'mover'), ['tabs.onMoved  mover  0 → 2']],
            [['out1*', 'gr1', 'gr2', 'gr3', 'out2'], GROUP, ['gr3'], 1, ['out1*', '🟥 gr3', '🟥 gr1', '🟥 gr2', 'out2'], [], ['tabs.onMoved  gr3  3 → 1']],
            [['mover*', 'out1', 'gr1', 'gr2', 'out2'], ['gr1', 'gr2'], ['mover'], 1, ['out1', 'mover*', '🟥 gr1', '🟥 gr2', 'out2'], []],
            [['mover*', 'out1', 'gr1', 'gr2', 'gr3', 'out2'], GROUP, ['mover'], 4, ['out1', '🟥 gr1', '🟥 gr2', '🟥 gr3', '🟥 mover*', 'out2'], joins('🟥', 'mover')],
            [['out1*', 'out2', 'gr1', 'gr2', 'gr3', 'out3'], GROUP, GROUP, -1, ['out1*', 'out2', 'out3', 'gr1', 'gr2', 'gr3'], [gone('🟥'), ...leaves(...GROUP)]],
            [['out1*', 'out2', 'gr1', 'gr2', 'gr3', 'out3'], GROUP, GROUP, 0, ['gr1', 'gr2', 'gr3', 'out1*', 'out2', 'out3'], [gone('🟥'), ...leaves(...GROUP)]],
            [['out1*', 'out2', 'out3', 'gr1', 'gr2', 'gr3'], GROUP, GROUP, -1, ['out1*', 'out2', 'out3', '🟥 gr1', '🟥 gr2', '🟥 gr3'], [], GROUP.map(name => `tabs.onMoved  ${name}  3 → 5`)],
            [['gr1*', 'gr2', 'gr3', 'out1', 'out2', 'out3'], GROUP, GROUP, 0, ['🟥 gr1*', '🟥 gr2', '🟥 gr3', 'out1', 'out2', 'out3'], [], []],
            [['gr1*', 'gr2', 'out1', 'out2'], ['gr1', 'gr2'], ['gr1', 'gr2', 'out1', 'out2'], -1, ['gr1*', 'gr2', 'out1', 'out2'], [gone('🟥'), ...leaves('gr1', 'gr2')]],
            [['out1*', 'gr1', 'gr2', 'out2'], ['gr1', 'gr2'], ['out1', 'gr1', 'gr2', 'out2'], -1, ['out1*', 'gr1', 'gr2', 'out2'], [gone('🟥'), ...leaves('gr1', 'gr2')]],
            // the bug of Firefox: every tab of the window to the end, where the group stands
            [['out1*', 'out2', 'out3', 'gr1', 'gr2', 'gr3'], GROUP, ['out1', 'out2', 'out3', 'gr1', 'gr2', 'gr3'], -1, ['🟥 out1*', '🟥 out2', '🟥 out3', '🟥 gr1', '🟥 gr2', '🟥 gr3'], joins('🟥', 'out1', 'out2', 'out3')],
            [['m1*', 'm2', 'keep1', 'gr1', 'gr2', 'gr3'], GROUP, ['m1', 'm2'], 6, ['keep1', '🟥 gr1', '🟥 gr2', '🟥 gr3', '🟥 m1*', '🟥 m2'], joins('🟥', 'm1', 'm2')],
            [['m1*', 'm2', 'keep1', 'gr1', 'gr2', 'gr3'], GROUP, ['m1', 'm2'], -1, ['keep1', '🟥 gr1', '🟥 gr2', '🟥 gr3', '🟥 m1*', '🟥 m2'], joins('🟥', 'm1', 'm2')],
            [['m1*', 's2', 'free1', 'free2'], ['m1', 's2'], ['m1', 'free1', 'free2'], 0, ['🟥 m1*', '🟥 free1', '🟥 free2', '🟥 s2'], joins('🟥', 'free1', 'free2'), ['tabs.onMoved  free1  2 → 1', 'tabs.onMoved  free2  3 → 2']],
        ]) {
            const scene = buildScene(t, cells);

            await scene.group(grouped);

            const log = watchStrip(scene, WATCH);

            await scene.browser.tabs.move(movers.map(scene.id), {index});

            const lines = log.take();
            const moveLines = lines.slice(0, lines.length - told.length);

            assert.deepEqual([lines.slice(moveLines.length), moveLines.every(isMove), await scene.strip()], [told, true, after], `${cells} → ${index}`);

            if (moves) {
                assert.deepEqual(moveLines, moves);
            }
        }

        // R1.06: a tab that leaves its group by a move, then the last one: the group is gone. The fact is the rows; where
        // tabGroups.onRemoved stands is the order of R10.02
        {
            const scene = buildScene(t, ['out1*', 'gr1', 'gr2', 'out2']);
            const {browser} = scene;

            await scene.group(['gr1', 'gr2']);

            const log = watchStrip(scene, WATCH);

            await browser.tabs.move(scene.id('gr2'), {index: -1});

            assert.deepEqual([await scene.strip(), log.take()], [['out1*', '🟥 gr1', 'out2', 'gr2'], ['tabs.onMoved  gr2  2 → 3', ...leaves('gr2')]]);

            await browser.tabs.move(scene.id('gr1'), {index: -1});

            assert.deepEqual([await scene.strip(), log.take()], [['out1*', 'out2', 'gr2', 'gr1'], ['tabs.onMoved  gr1  1 → 3', gone('🟥'), ...leaves('gr1')]]);
            assert.deepEqual(await browser.tabGroups.query({}), []);
        }

        // R2.14: a hidden tab takes the group of the index like a visible one, and stays hidden
        {
            const scene = buildScene(t, ['x1*', 'hid(h)', 'gr1', 'gr2', 'x2']);

            await scene.group(['gr1', 'gr2']);
            await scene.browser.tabs.move(scene.id('hid'), {index: 2});

            assert.deepEqual(await scene.strip(), ['x1*', '🟥 gr1', '🟥 hid(h)', '🟥 gr2', 'x2']);
        }

        // R7.07: a list joins at the index of a tab of the group, and leaves at the index of a tab outside it
        {
            const scene = buildScene(t, ['m1*', 'm2', 'keep1', 'gr1', 'gr2', 'gr3', 'keep2']);
            const {browser} = scene;
            const movers = [scene.id('m1'), scene.id('m2')];

            await scene.group(GROUP);

            const log = watchStrip(scene, WATCH);

            await browser.tabs.move(movers, {index: 4});

            assert.deepEqual([await scene.strip(), log.take().filter(line => !isMove(line))], [['keep1', '🟥 gr1', '🟥 gr2', '🟥 m1*', '🟥 m2', '🟥 gr3', 'keep2'], joins('🟥', 'm1', 'm2')]);

            await browser.tabs.move(movers, {index: 0});

            assert.deepEqual([await scene.strip(), log.take().filter(line => !isMove(line))], [['m1*', 'm2', 'keep1', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'keep2'], leaves('m1', 'm2')]);
        }

        // the tables of R1.15-R1.18 and the log of R1.16: the tabs of another window take the group of the tab that held
        // the index, without a word, and none past the end of the strip
        for (const [target, index, after] of [
            [['keep1*', 'gr1', 'gr2', 'gr3'], 4, ['keep1*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'm1', 'm2']],
            [['keep1*', 'gr1', 'gr2', 'gr3', 'keep2'], 2, ['keep1*', '🟥 gr1', '🟥 m1', '🟥 m2', '🟥 gr2', '🟥 gr3', 'keep2']],
            [['keep1*', 'gr1', 'gr2', 'gr3', 'keep2'], 4, ['keep1*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'm1', 'm2', 'keep2']],
            [['keep1*', 'gr1', 'gr2', 'gr3'], -1, ['keep1*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'm1', 'm2']],
            // by the Firefox sources (Tabbrowser.sys.mjs, adoptTab): at the index of the first tab of the group they join too
            [['keep1*', 'gr1', 'gr2', 'gr3'], 1, ['keep1*', '🟥 m1', '🟥 m2', '🟥 gr1', '🟥 gr2', '🟥 gr3']],
        ]) {
            const scene = buildScene(t, target, {others: [['src1*', 'm1', 'm2']]});

            await scene.group(GROUP);

            const log = watchStrip(scene, WATCH);

            await scene.browser.tabs.move([scene.id('m1'), scene.id('m2')], {windowId: scene.windowId, index});

            const toIndex = after.findIndex(cell => cell.endsWith('m1'));

            assert.deepEqual([await scene.strip(), await scene.strip(scene.windowIds[1])], [after, ['src1*']]);
            assert.deepEqual(log.take(), [
                'tabs.onDetached  m1  from index:1  [other window]',
                `tabs.onAttached  m1  to index:${toIndex}`,
                'tabs.onDetached  m2  from index:1  [other window]',
                `tabs.onAttached  m2  to index:${toIndex + 1}`,
            ]);
        }

        // a tab of a group that goes to another window leaves the group without a word (§16). R46.14: the group tells that
        // it is gone once its last tab has arrived. R46.13: a tab that arrives in a collapsed group expands it, which the
        // group tells before the tab leaves
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2', 'keep2'], {others: [['far*', 'c1', 'c2']]});
            const {browser, profile} = scene;
            const [, farWindowId] = scene.windowIds;
            const groupId = await scene.group(['gr1', 'gr2'], {title: 'G'});
            const collapsedId = await browser.tabs.group({tabIds: [scene.id('c1'), scene.id('c2')], createProperties: {windowId: farWindowId}});

            await browser.tabGroups.update(collapsedId, {collapsed: true});

            const log = watchStrip(scene, WATCH);
            const [moved] = await browser.tabs.move(scene.id('gr2'), {windowId: farWindowId, index: -1});

            assert.deepEqual([moved.groupId, await scene.strip(), log.take()], [-1, ['keep1*', '🟥 gr1', 'keep2'], ['tabs.onDetached  gr2  from index:2', 'tabs.onAttached  gr2  to index:3  [other window]']]);
            assert.deepEqual((await browser.tabGroups.query({windowId: scene.windowId})).map(group => group.id), [groupId]);

            const [last] = await browser.tabs.move(scene.id('gr1'), {windowId: farWindowId, index: -1});

            assert.deepEqual([last.groupId, await scene.strip(), await browser.tabGroups.query({windowId: scene.windowId}), log.take()], [-1, ['keep1*', 'keep2'], [], [
                'tabs.onDetached  gr1  from index:1',
                'tabs.onAttached  gr1  to index:4  [other window]',
                'tabGroups.onRemoved  🟥  title:"G" collapsed:false',
            ]]);

            const expanded = watchStrip(scene, ['tabGroups.onUpdated', 'tabs.onDetached', 'tabs.onAttached']);
            const [joined] = await browser.tabs.move(scene.id('keep2'), {windowId: farWindowId, index: 2});

            assert.deepEqual([joined.groupId, (await browser.tabGroups.get(collapsedId)).collapsed, await scene.strip(farWindowId), expanded.take()], [collapsedId, false, ['far*', '🟩 c1', '🟩 keep2', '🟩 c2', 'gr2', 'gr1'], [
                'tabGroups.onUpdated  🟩  title:"" collapsed:false  [other window]',
                'tabs.onDetached  keep2  from index:1',
                'tabs.onAttached  keep2  to index:2  [other window]',
            ]]);
            assert.deepEqual(profile.notModeled, []);
        }

        // the log of R46.14: every tab of a group goes to another window by one call
        {
            const scene = buildScene(t, ['a*', 'g1', 'g2', 'b'], {others: [['s1*']]});
            const {browser} = scene;
            const [, farWindowId] = scene.windowIds;

            await scene.group(['g1', 'g2'], {title: 'G'});

            const log = watchStrip(scene, WATCH);
            const moved = await log.call('tabs.move', browser.tabs.move(['g1', 'g2'].map(scene.id), {windowId: farWindowId, index: -1}));

            assert.deepEqual([moved.map(tab => tab.groupId), await scene.strip(), await scene.strip(farWindowId), log.take()], [[-1, -1], ['a*', 'b'], ['s1*', 'g1', 'g2'], [
                'tabs.onDetached  g1  from index:1',
                'tabs.onAttached  g1  to index:1  [other window]',
                'tabs.onDetached  g2  from index:1',
                'tabs.onAttached  g2  to index:2  [other window]',
                'tabGroups.onRemoved  🟥  title:"G" collapsed:false',
                'tabs.move  resolved',
            ]]);
        }

        // R46.24: the active tab of a window arrives together with a tab of the window it goes to, which changes its group
        // there: the window that lost its active tab tells the next one, then the tab tells its group
        {
            const scene = buildScene(t, ['a*', 'n'], {others: [['k*', 'g1', 'g2', 's']]});
            const {browser} = scene;
            const [, farWindowId] = scene.windowIds;

            await browser.tabs.group({tabIds: [scene.id('g1'), scene.id('g2')], createProperties: {windowId: farWindowId}});

            const log = watchStrip(scene, [...WATCH, 'tabs.onActivated', 'windows.onFocusChanged']);

            await log.call('tabs.move', browser.tabs.move([scene.id('a'), scene.id('s')], {windowId: farWindowId, index: 2}));

            assert.deepEqual([await scene.strip(), await scene.strip(farWindowId), log.take()], [['n*'], ['k*', '🟥 g1', '🟥 a', '🟥 s', '🟥 g2'], [
                'tabs.onDetached  a  from index:0',
                'tabs.onAttached  a  to index:2  [other window]',
                'tabs.onMoved  s  4 → 3',
                'tabs.onActivated  n  previous:-',
                'tabs.onUpdated  s  {groupId: 🟥}',
                'tabs.move  resolved',
            ]]);
        }
    });

    test('a tab created next to a native group, the pin and the hide of its tabs, a window made of one: R2.13, R2.15, R5.03, R7.04-R7.06, R7.12, R7.13, R9.05, R10.01, R10.02, R26.10 (BEHAVIOR-TABGROUPS.md §4, §7, §10, §17, §19, §25)', async t => {
        const WATCH = ['tabs.onCreated', 'tabs.onMoved', 'tabs.onUpdated', 'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onRemoved'];
        // tabs.onCreated as the logs of the docs print it, the load of the page aside
        const watchGroups = scene => watchStrip(scene, WATCH, {
            'tabs.onCreated': tab => `${scene.names.get(tab.id) ?? 'new'}  index:${tab.index} group:${scene.square(tab.groupId) || tab.groupId}`,
        });
        const settledLines = log => log.take().filter(line => !line.includes('status:'));

        // the tables of R5.03, R7.04, R7.12, R7.13, R26.10: with an index the tab is born in the group of the tab that held
        // it, unless that tab is the first one of its group, and in none past the end of the strip
        for (const [cells, grouped, index, after, group] of [
            [['a*', 'gr1', 'gr2', 'b'], ['gr1', 'gr2'], 2, ['a*', '🟥 gr1', '🟥 new1', '🟥 gr2', 'b'], '🟥'],
            [['a*', 'gr1', 'gr2', 'b'], ['gr1', 'gr2'], 3, ['a*', '🟥 gr1', '🟥 gr2', 'new1', 'b'], -1],
            [['keep1*', 'gr1', 'gr2'], ['gr1', 'gr2'], 3, ['keep1*', '🟥 gr1', '🟥 gr2', 'new1'], -1],
            [['keep1*', 'gr1', 'gr2'], ['gr1', 'gr2'], null, ['keep1*', '🟥 gr1', '🟥 gr2', 'new1'], -1],
            [['hid1(h)', 'hid2(h)', 'gr1*', 'gr2'], ['gr1', 'gr2'], 2, ['hid1(h)', 'hid2(h)', 'new1', '🟥 gr1*', '🟥 gr2'], -1],
            [['x1*', 'x2', 'gr1', 'gr2'], ['gr1', 'gr2'], 2, ['x1*', 'x2', 'new1', '🟥 gr1', '🟥 gr2'], -1],
            [['x*', 'gr1', 'y'], ['gr1'], 1, ['x*', 'new1', '🟥 gr1', 'y'], -1],
        ]) {
            const scene = buildScene(t, cells);

            await scene.group(grouped);

            const log = watchGroups(scene);

            await scene.create('new1', index === null ? {} : {index});
            await scene.profile.settled();

            // the tab is in its group from its birth: tabs.onCreated tells it, no tabs.onUpdated follows
            assert.deepEqual([settledLines(log), await scene.strip()], [[`tabs.onCreated  new1  index:${after.findIndex(cell => cell.endsWith('new1'))} group:${group}`], after]);
        }

        // R7.05, R7.06: under afterCurrent a tab without an index is born in the group of the active tab, at the end of
        // the strip too
        for (const [cells, after] of [
            [['keep1', 'gr1*', 'gr2'], ['keep1', '🟥 gr1*', '🟥 new1', '🟥 gr2']],
            [['keep1', 'gr1', 'gr2*'], ['keep1', '🟥 gr1', '🟥 gr2*', '🟥 new1']],
            // by the Firefox sources (Tabbrowser.sys.mjs, #insertTabAtIndex), no fact has it: an active tab outside the
            // group that follows it
            [['keep1*', 'gr1', 'gr2'], ['keep1*', 'new1', '🟥 gr1', '🟥 gr2']],
        ]) {
            const scene = buildScene(t, cells, {browserSettings: {newTabPosition: 'afterCurrent'}});

            await scene.group(['gr1', 'gr2']);
            await scene.create('new1');

            assert.deepEqual(await scene.strip(), after);
        }

        // what no fact has: a tab born in a collapsed group as the active one or without an index, an opener in a
        // collapsed group, a hidden tail
        {
            const scene = buildScene(t, ['keep1', 'gr1*', 'gr2', 'c1', 'c2', 'tail(h)'], {browserSettings: {newTabPosition: 'afterCurrent'}});
            const {browser, profile} = scene;
            const collapsedId = await scene.group(['c1', 'c2']);
            const create = properties => browser.tabs.create({windowId: scene.windowId, active: false, ...properties});

            await scene.group(['gr1', 'gr2']);
            await browser.tabGroups.update(collapsedId, {collapsed: true});

            throwsNotModeled(profile, () => create({index: 0, openerTabId: scene.id('c1')}), /an opener that is hidden, or in a collapsed group/);
            throwsNotModeled(profile, () => create({index: 4, active: true}), /created in a collapsed group without an index, or as the active tab/);

            await browser.tabs.update(scene.id('c2'), {active: true});

            throwsNotModeled(profile, () => create({}), /only hidden tabs after the active one/);
            assert.deepEqual(await scene.strip(), ['keep1', '🟩 gr1', '🟩 gr2', '🟥 c1', '🟥 c2*', 'tail(h)']);
        }

        // the logs of R10.01 and R10.02: the pin takes the tab out of its group between the move and the pin, and a group
        // it was the last tab of is gone before that; the unpin brings nothing back
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2', 'gr3', 'only']);
            const {browser} = scene;

            await scene.group(['gr1', 'gr2', 'gr3'], {title: 'G'});
            await scene.group(['only'], {title: 'G'});

            const log = watchGroups(scene);

            await browser.tabs.update(scene.id('gr2'), {pinned: true});

            assert.deepEqual([await scene.strip(), log.take()], [['gr2(p)', 'keep1*', '🟥 gr1', '🟥 gr3', '🟩 only'], ['tabs.onMoved  gr2  2 → 0', 'tabs.onUpdated  gr2  {groupId: -1}', 'tabs.onUpdated  gr2  {pinned: true}']]);

            await browser.tabs.update(scene.id('gr2'), {pinned: false});

            assert.deepEqual([await scene.strip(), log.take()], [['gr2', 'keep1*', '🟥 gr1', '🟥 gr3', '🟩 only'], ['tabs.onUpdated  gr2  {pinned: false}']]);

            await browser.tabs.update(scene.id('only'), {pinned: true});

            assert.deepEqual([await scene.strip(), log.take()], [['only(p)', 'gr2', 'keep1*', '🟥 gr1', '🟥 gr3'], [
                'tabs.onMoved  only  4 → 0',
                'tabGroups.onRemoved  🟩  title:"G" collapsed:false',
                'tabs.onUpdated  only  {groupId: -1}',
                'tabs.onUpdated  only  {pinned: true}',
            ]]);

            // a tab of a group pinned by the call that activates it or switches its sound has no fact for the order of the
            // events; a tab of no group has it, R46.25 (§37)
            throwsNotModeled(scene.profile, () => browser.tabs.update(scene.id('gr1'), {active: true, pinned: true}), /pinned by the call that activates it or switches its sound/);
            throwsNotModeled(scene.profile, () => browser.tabs.update(scene.id('gr1'), {muted: true, pinned: true}), /pinned by the call that activates it or switches its sound/);
            assert.deepEqual(await scene.strip(), ['only(p)', 'gr2', 'keep1*', '🟥 gr1', '🟥 gr3']);
        }

        // R2.13, R2.15: a hidden tab keeps its group, and a group whose every tab is hidden is still there
        {
            const scene = buildScene(t, ['x1*', 'gr1', 'gr2', 'x2']);
            const {browser} = scene;
            const groupId = await scene.group(['gr1', 'gr2']);
            const log = watchGroups(scene);

            await browser.tabs.hide(scene.id('gr2'));

            assert.deepEqual([await scene.strip(), log.take()], [['x1*', '🟥 gr1', '🟥 gr2(h)', 'x2'], ['tabs.onUpdated  gr2  {hidden: true}']]);

            await browser.tabs.show(scene.id('gr2'));
            await browser.tabs.hide([scene.id('gr1'), scene.id('gr2')]);

            assert.deepEqual([await scene.strip(), (await browser.tabGroups.query({})).map(group => group.id)], [['x1*', '🟥 gr1(h)', '🟥 gr2(h)', 'x2'], [groupId]]);
        }

        // R9.05, R9.03: a tab of a group that becomes a window of its own, by a call or by the user, arrives without its
        // group and tells nothing of it
        for (const detach of [
            async scene => (await scene.browser.windows.create({tabId: scene.id('gr2')})).id,
            scene => scene.profile.user.detachTab(scene.id('gr2')),
        ]) {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2', 'keep2', 'only']);
            const {browser, profile} = scene;
            const groupId = await scene.group(['gr1', 'gr2']);

            await scene.group(['only']);

            const log = watchGroups(scene);
            const windowId = await detach(scene);

            await profile.settled();

            assert.deepEqual([log.take(), (await browser.tabs.get(scene.id('gr2'))).groupId, await scene.strip(windowId)], [[], -1, ['gr2*']]);
            assert.deepEqual((await browser.tabGroups.query({windowId: scene.windowId}))[0].id, groupId);
        }
    });

    test('the last tabs of a native group close, and a window with a group in it: R26.11, R26.12, R26.14 (BEHAVIOR-TABGROUPS.md §26)', async t => {
        const WATCH = ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onRemoved', 'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved'];

        // the log of R26.11: the whole group in one call
        {
            const scene = buildScene(t, ['keep*', 'gr1', 'gr2']);
            const {browser} = scene;

            await scene.group(['gr1', 'gr2'], {title: 'SAVED-BY-ONE-REMOVE'});

            const log = watchStrip(scene, WATCH);

            await log.call('tabs.remove', browser.tabs.remove([scene.id('gr1'), scene.id('gr2')]));

            assert.deepEqual(log.take(), [
                'tabs.onRemoved  gr1  isWindowClosing:false',
                'tabs.onRemoved  gr2  isWindowClosing:false',
                'tabGroups.onRemoved  🟥  title:"SAVED-BY-ONE-REMOVE" collapsed:false',
                'tabs.remove  resolved',
            ]);
            assert.deepEqual([await scene.strip(), await browser.tabGroups.query({})], [['keep*'], []]);
        }

        // R26.14, R26.12: the tabs of a group closed one by one, and ungrouped first
        {
            const scene = buildScene(t, ['keep*', 'gr1', 'gr2', 'u1', 'u2']);
            const {browser} = scene;

            await scene.group(['gr1', 'gr2'], {title: 'G'});
            await scene.group(['u1', 'u2'], {title: 'U'});

            const log = watchStrip(scene, WATCH);

            await browser.tabs.remove([scene.id('gr1')]);

            assert.deepEqual([await scene.strip(), log.take()], [['keep*', '🟥 gr2', '🟩 u1', '🟩 u2'], ['tabs.onRemoved  gr1  isWindowClosing:false']]);

            await browser.tabs.remove([scene.id('gr2')]);

            assert.deepEqual([await scene.strip(), log.take()], [['keep*', '🟩 u1', '🟩 u2'], ['tabs.onRemoved  gr2  isWindowClosing:false', 'tabGroups.onRemoved  🟥  title:"G" collapsed:false']]);

            await browser.tabs.ungroup([scene.id('u1'), scene.id('u2')]);
            log.take();
            await browser.tabs.remove([scene.id('u1'), scene.id('u2')]);

            assert.deepEqual([await scene.strip(), log.take()], [['keep*'], ['tabs.onRemoved  u1  isWindowClosing:false', 'tabs.onRemoved  u2  isWindowClosing:false']]);
        }

        // what was not measured: whole groups closed with the active tab of the window, which is not a tab of the only
        // such group
        {
            const scene = buildScene(t, ['keep', 'gr1*', 'gr2', 'h1', 'x']);
            const {browser, profile} = scene;

            await scene.group(['gr1', 'gr2']);
            await scene.group(['h1']);

            throwsNotModeled(profile, () => browser.tabs.remove([scene.id('gr1'), scene.id('gr2'), scene.id('h1')]), /which is not a tab of the only such group/);
            throwsNotModeled(profile, () => browser.tabs.remove([scene.id('gr1'), scene.id('h1')]), /which is not a tab of the only such group/);
            assert.deepEqual(await scene.strip(), ['keep', '🟥 gr1*', '🟥 gr2', '🟩 h1', 'x']);
        }
    });

    test('whole native groups close, by a call and by the user, and a window with a group in it: R8.06, R46.16-R46.20, R46.26 (BEHAVIOR-TABGROUPS.md §13, §33, §34)', async t => {
        const WATCH = ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated', 'tabGroups.onRemoved'];
        const removed = (...names) => names.map(name => `tabs.onRemoved  ${name}  isWindowClosing:false`);

        // the logs of R46.16 and R46.17: the active tab of the window is a tab of the group, of two tabs and of one. Their
        // windows.onFocusChanged line is what a listener that was just added is told once (BEHAVIOR-CREATE-TABS.md §70)
        for (const [cells, grouped, after] of [
            [['keep', 'gr1*', 'gr2', 'x'], ['gr1', 'gr2'], ['keep', 'x*']],
            [['keep', 'gr1*', 'x'], ['gr1'], ['keep', 'x*']],
        ]) {
            const scene = buildScene(t, cells);
            const {browser} = scene;

            await scene.group(grouped, {title: 'G'});

            const log = watchStrip(scene, WATCH);

            await log.call('tabs.remove', browser.tabs.remove(grouped.map(scene.id)));

            assert.deepEqual([log.take(), await scene.strip()], [[...removed(...grouped.toReversed()), 'tabs.onActivated  x  previous:-', gone('🟥', 'G'), 'tabs.remove  resolved'], after]);
        }

        // the log of R46.18: a tab outside the group leaves first, then the tabs of the group in the order of the strip;
        // three whole groups leave in the order of the list and tell that they are gone in the order they were made in
        {
            const scene = buildScene(t, ['keep*', 'a1', 'a2', 'o1', 'd1', 'b1', 'c1', 'z']);
            const {browser} = scene;

            await scene.group(['a1', 'a2'], {title: 'A'});
            await scene.group(['b1'], {title: 'B'});
            await scene.group(['c1'], {title: 'C'});
            await scene.group(['d1'], {title: 'D'});

            const log = watchStrip(scene, WATCH);

            await log.call('tabs.remove', browser.tabs.remove(['a2', 'o1', 'a1'].map(scene.id)));
            await log.call('tabs.remove', browser.tabs.remove(['c1', 'd1', 'b1'].map(scene.id)));

            assert.deepEqual([log.take(), await scene.strip(), await browser.tabGroups.query({})], [[
                ...removed('o1', 'a1', 'a2'),
                gone('🟥', 'A'),
                'tabs.remove  resolved',
                ...removed('c1', 'd1', 'b1'),
                gone('🟩', 'B'),
                gone('🟦', 'C'),
                gone('🟨', 'D'),
                'tabs.remove  resolved',
            ], ['keep*', 'z'], []]);
        }

        // the logs of R46.19 and R46.20: a window that closes tells its groups before windows.onRemoved or after it, by
        // which of the two events was listened to first
        for (const isGroupFirst of [true, false]) {
            const scene = buildScene(t, ['keep*'], {others: [['w1*', 'g1', 'g2']]});
            const {browser, profile} = scene;
            const [, windowId] = scene.windowIds;
            const lines = [];
            const listen = {
                group: () => browser.tabGroups.onRemoved.addListener((group, removeInfo) => lines.push(`tabGroups.onRemoved  ${group.title}  isWindowClosing:${removeInfo.isWindowClosing}`)),
                window: () => browser.windows.onRemoved.addListener(() => lines.push('windows.onRemoved')),
            };

            await browser.tabGroups.update(await browser.tabs.group({tabIds: [scene.id('g1'), scene.id('g2')], createProperties: {windowId}}), {title: 'G'});
            browser.tabs.onRemoved.addListener((tabId, removeInfo) => lines.push(`tabs.onRemoved  ${scene.names.get(tabId)}  isWindowClosing:${removeInfo.isWindowClosing}`));
            (isGroupFirst ? ['group', 'window'] : ['window', 'group']).forEach(name => listen[name]());

            await browser.windows.remove(windowId);
            lines.push('windows.remove  resolved');

            const ends = ['tabGroups.onRemoved  G  isWindowClosing:true', 'windows.onRemoved'];

            assert.deepEqual([lines, await browser.tabGroups.query({}), profile.notModeled], [[
                'tabs.onRemoved  w1  isWindowClosing:true',
                'tabs.onRemoved  g1  isWindowClosing:true',
                'tabs.onRemoved  g2  isWindowClosing:true',
                ...isGroupFirst ? ends : ends.toReversed(),
                'windows.remove  resolved',
            ], [], []]);
        }

        // listeners of the two events added in turns would get them in turns: the profile records that it does not model it
        {
            const scene = buildScene(t, ['keep*'], {others: [['g1*', 'g2']]});
            const {browser, profile} = scene;
            const [, windowId] = scene.windowIds;

            await browser.tabs.group({tabIds: [scene.id('g1'), scene.id('g2')], createProperties: {windowId}});
            browser.tabGroups.onRemoved.addListener(() => {});
            browser.windows.onRemoved.addListener(() => {});
            browser.tabGroups.onRemoved.addListener(() => {});
            await browser.windows.remove(windowId);

            assert.match(profile.notModeled.pop().message, /"tabGroups\.onRemoved" is not modeled: a window that closes with a group in it, while the listeners/);
        }

        // the logs of R46.26 and R8.06: a group whose last tab the user closed tells that it is gone when the tab has
        // left the strip; "Delete Group" closes the tabs of the group the same way
        for (const [cells, grouped, close, lines] of [
            [['keep*', 'gr1', 'x'], ['gr1'], ({profile, id}) => profile.user.closeTab(id('gr1')), removed('gr1')],
            [['keep1*', 'gr1', 'gr2', 'gr3'], ['gr1', 'gr2', 'gr3'], ({profile}, groupId) => profile.user.deleteGroup(groupId), removed('gr1', 'gr2', 'gr3')],
        ]) {
            const scene = buildScene(t, cells);
            const {browser, profile} = scene;
            const groupId = await scene.group(grouped, {title: 'G'});
            const log = watchStrip(scene, WATCH);
            const times = [];

            browser.tabs.onRemoved.addListener(() => times.push(profile.time));
            browser.tabGroups.onRemoved.addListener(() => times.push(profile.time));
            close(scene, groupId);
            await profile.settled();

            assert.deepEqual([log.take(), times.at(-1) - times[0], await browser.tabGroups.query({}), await scene.strip()], [[...lines, gone('🟥', 'G')], 110, [], [cells[0], ...cells.slice(1).filter(cell => !grouped.includes(cell))]]);
        }

        // "Delete Group" for a group with the active tab of its window was not measured
        {
            const scene = buildScene(t, ['keep', 'gr1*', 'gr2']);
            const groupId = await scene.group(['gr1', 'gr2']);

            assert.throws(() => scene.profile.user.deleteGroup(groupId), {name: 'NotModeledError', message: /"Delete Group" for a group with a tab that is hidden/});
        }
    });

    test('the user and a native group: R8.01-R8.05, R8.07, R9.01, R9.02, R46.28 (BEHAVIOR-TABGROUPS.md §13-§17)', async t => {
        const WATCH = ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated', 'tabs.onDetached', 'tabs.onAttached', 'tabs.onCreated', 'tabs.onRemoved', 'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved', 'windows.onCreated', 'windows.onFocusChanged'];

        // the logs of R8.01-R8.03 (§13): the press activates the tab, the drag moves it, and it tells its group - none
        // with no tab of a group on either side, the group between two of its tabs; a group it was the last tab of tells
        // that it is gone before that
        for (const [cells, grouped, name, index, after, lines] of [
            [['keep1*', 'gr1', 'gr2', 'gr3', 'keep2'], ['gr1', 'gr2', 'gr3'], 'gr2', 4, ['keep1', '🟥 gr1', '🟥 gr3', 'keep2', 'gr2*'], ['tabs.onActivated  gr2  previous:keep1', 'tabs.onMoved  gr2  2 → 4', 'tabs.onUpdated  gr2  {groupId: -1}']],
            [['keep1*', 'gr1', 'keep2'], ['gr1'], 'gr1', 2, ['keep1', 'keep2', 'gr1*'], ['tabs.onActivated  gr1  previous:keep1', 'tabs.onMoved  gr1  1 → 2', 'tabGroups.onRemoved  🟥  title:"G" collapsed:false', 'tabs.onUpdated  gr1  {groupId: -1}']],
            [['keep1*', 'gr1', 'gr2', 'mover'], ['gr1', 'gr2'], 'mover', 2, ['keep1', '🟥 gr1', '🟥 mover*', '🟥 gr2'], ['tabs.onActivated  mover  previous:keep1', 'tabs.onMoved  mover  3 → 2', 'tabs.onUpdated  mover  {groupId: 🟥}']],
        ]) {
            const scene = buildScene(t, cells);
            const {profile} = scene;

            await scene.group(grouped, {title: 'G'});

            const log = watchStrip(scene, WATCH);

            profile.user.moveTab(scene.id(name), index);
            await profile.settled();

            assert.deepEqual([log.take(), await scene.strip()], [lines, after]);
        }

        // a drop at the edge of a group, and the last tab of a group dragged out of the window, are not modeled
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2', 'keep2', 'only', 'keep3']);
            const {profile} = scene;

            await scene.group(['gr1', 'gr2']);
            await scene.group(['only']);

            assert.throws(() => profile.user.moveTab(scene.id('keep2'), 1), {name: 'NotModeledError', message: /at the edge of a group/});
            assert.throws(() => profile.user.moveTab(scene.id('gr2'), 1), {name: 'NotModeledError', message: /at the edge of a group/});
            assert.throws(() => profile.user.detachTab(scene.id('only')), {name: 'NotModeledError', message: /drags the last tab of a group out of the window/});
            assert.deepEqual(await scene.strip(), ['keep1*', '🟥 gr1', '🟥 gr2', 'keep2', '🟩 only', 'keep3']);
        }

        // the log of R8.04 (§14): the browser collapses a group for the drag of its header and expands it at the drop; the
        // tabs move, the last one first on the way towards the end, and none of them tells its group
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2', 'keep2', 'keep3']);
            const {profile} = scene;
            const groupId = await scene.group(['gr1', 'gr2'], {title: 'G'});
            const log = watchStrip(scene, WATCH);

            profile.user.moveGroup(groupId, -1);
            await profile.settled();

            assert.deepEqual([await scene.strip(), log.take()], [['keep1*', 'keep2', 'keep3', '🟥 gr1', '🟥 gr2'], [
                'tabGroups.onUpdated  🟥  title:"G" collapsed:true',
                'tabs.onMoved  gr2  2 → 4',
                'tabs.onMoved  gr1  1 → 3',
                'tabGroups.onMoved  🟥  title:"G" collapsed:true',
                'tabGroups.onUpdated  🟥  title:"G" collapsed:false',
            ]]);
            assert.throws(() => profile.user.moveGroup(groupId, -1), {name: 'NotModeledError', message: /drops a group where it stands/});
            assert.throws(() => profile.user.moveGroup(5, 0), /not a group of the profile/);
            assert.deepEqual([await scene.strip(), log.take()], [['keep1*', 'keep2', 'keep3', '🟥 gr1', '🟥 gr2'], []]);
        }

        // what the drag of R8.04 did not have: the active tab in the group, a hidden tab in it or on its way
        {
            const scene = buildScene(t, ['keep1', 'a1*', 'a2', 'h(h)', 'b1', 'b2(h)', 'keep2']);
            const {profile} = scene;
            const activeId = await scene.group(['a1', 'a2']);
            const hiddenId = await scene.group(['b1', 'b2']);
            const dragged = {name: 'NotModeledError', message: /a hidden tab or the active tab of its window, or drags a group over hidden tabs/};

            assert.throws(() => profile.user.moveGroup(activeId, 0), dragged);
            assert.throws(() => profile.user.moveGroup(hiddenId, -1), dragged);

            await scene.browser.tabs.update(scene.id('keep1'), {active: true});

            assert.throws(() => profile.user.moveGroup(activeId, 2), dragged);
            profile.user.moveGroup(activeId, 0);
            assert.deepEqual(await scene.strip(), ['🟥 a1', '🟥 a2', 'keep1*', 'h(h)', '🟩 b1', '🟩 b2(h)', 'keep2']);
        }

        // R8.07 (§15): a click on the header collapses and expands, a new color - one tabGroups.onUpdated each; a new name
        // tells one at every key
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2']);
            const {browser, profile} = scene;
            const groupId = await scene.group(['gr1', 'gr2'], {title: 'G'});
            const log = watchStrip(scene, WATCH, {'tabGroups.onUpdated': colored});
            const {user} = profile;

            user.collapseGroup(groupId);
            user.expandGroup(groupId);
            user.renameGroup(groupId, 'Ren');
            user.recolorGroup(groupId, 'orange');
            await profile.settled();

            assert.deepEqual(log.take(), [
                'tabGroups.onUpdated  title:"G" color:blue collapsed:true',
                'tabGroups.onUpdated  title:"G" color:blue collapsed:false',
                'tabGroups.onUpdated  title:"R" color:blue collapsed:false',
                'tabGroups.onUpdated  title:"Re" color:blue collapsed:false',
                'tabGroups.onUpdated  title:"Ren" color:blue collapsed:false',
                'tabGroups.onUpdated  title:"Ren" color:orange collapsed:false',
            ]);
            assert.deepEqual(await browser.tabGroups.get(groupId), {collapsed: false, color: 'orange', id: groupId, title: 'Ren', windowId: scene.windowId});
            assert.throws(() => user.expandGroup(groupId), /the group is that way already/);
            assert.throws(() => user.recolorGroup(groupId, 'gray'), /"color" is not a color of a native group/);
            assert.throws(() => user.renameGroup(groupId, 'Ren'), /a name the group has not/);

            user.collapseGroup(groupId);

            assert.throws(() => user.moveGroup(groupId, 0), {name: 'NotModeledError', message: /drags a collapsed group/});
        }

        // the logs of R9.01, R9.02 and R46.28 (§16, §17): "Move Group to New Window". The window is born first and takes
        // the focus, the tabs go there in their order and keep the group with its id, the tab the window was born with
        // closes without ever being told as created, and the last tab of the group is the active one; a hidden tab of
        // the group arrives shown, without a word; a tab of the group that was the active tab of its window is the active
        // one of the new window, and the window it left tells its next one after that
        for (const [cells, grouped, activated, after, born] of [
            [['keep1*', 'gr1', 'gr2', 'gr3', 'keep2'], ['gr1', 'gr2', 'gr3'], ['gr3'], ['keep1*', 'keep2'], ['🟥 gr1', '🟥 gr2', '🟥 gr3*']],
            [['keep1*', 'gr1', 'hid1(h)', 'gr2', 'keep2'], ['gr1', 'hid1', 'gr2'], ['gr2'], ['keep1*', 'keep2'], ['🟥 gr1', '🟥 hid1', '🟥 gr2*']],
            [['keep1', 'gr1*', 'gr2', 'keep2'], ['gr1', 'gr2'], ['gr1', 'keep2'], ['keep1', 'keep2*'], ['🟥 gr1*', '🟥 gr2']],
        ]) {
            const scene = buildScene(t, cells);
            const {browser, profile} = scene;
            const groupId = await scene.group(grouped, {title: 'G'});
            const log = watchStrip(scene, WATCH);
            const windowId = profile.user.moveGroupToNewWindow(groupId);

            await profile.settled();

            const lines = log.take();
            const [initial] = /tab \d+/.exec(lines.find(line => line.startsWith('tabs.onRemoved')));

            assert.deepEqual(lines, [
                'windows.onCreated  type:normal focused:false',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${windowId}`,
                ...grouped.flatMap((name, index) => [`tabs.onDetached  ${name}  from index:1`, `tabs.onAttached  ${name}  to index:${index}  [other window]`]),
                'tabGroups.onMoved  🟥  title:"G" collapsed:false  [other window]',
                `tabs.onRemoved  ${initial}  isWindowClosing:false`,
                ...activated.map(name => `tabs.onActivated  ${name}  previous:-`),
            ]);
            assert.deepEqual([await scene.strip(), await scene.strip(windowId)], [after, born]);
            assert.deepEqual(await browser.tabGroups.get(groupId), {collapsed: false, color: 'blue', id: groupId, title: 'G', windowId});
        }

        // the logs of R8.05 (§13): "Ungroup Tabs" - the group is gone, then its tabs tell it, the last one first
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2', 'gr3']);
            const {browser, profile} = scene;
            const groupId = await scene.group(['gr1', 'gr2', 'gr3'], {title: 'G'});
            const log = watchStrip(scene, WATCH);

            profile.user.ungroupTabs(groupId);
            await profile.settled();

            assert.deepEqual([log.take(), await scene.strip(), await browser.tabGroups.query({})], [[
                'tabGroups.onRemoved  🟥  title:"G" collapsed:false',
                'tabs.onUpdated  gr3  {groupId: -1}',
                'tabs.onUpdated  gr2  {groupId: -1}',
                'tabs.onUpdated  gr1  {groupId: -1}',
            ], ['keep1*', 'gr1', 'gr2', 'gr3'], []]);
        }

        // what was not measured: a collapsed group moved to a new window
        {
            const scene = buildScene(t, ['keep1*', 'gr1', 'gr2']);
            const {profile} = scene;
            const groupId = await scene.group(['gr1', 'gr2']);

            profile.user.collapseGroup(groupId);

            assert.throws(() => profile.user.moveGroupToNewWindow(groupId), {name: 'NotModeledError', message: /a collapsed group, or one with a tab that is discarded/});
            assert.deepEqual([await scene.strip(), profile.notModeled], [['keep1*', '🟥 gr1', '🟥 gr2'], []]);
        }
    });

    test('the calls of a native group against their answers, a group and its tabs between windows, a tab born by an opener of a group: R46.01-R46.06, R46.08-R46.12, R46.15, R46.21-R46.23, R46.25 (BEHAVIOR-TABGROUPS.md §3, §27-§32, §35, §37)', async t => {
        const WATCH = ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onDetached', 'tabs.onAttached', 'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved'];

        // the log of R46.01 (§3, §27)
        {
            const scene = buildScene(t, ['gr1*', 'x1', 'gr2', 'x2', 'gr3']);
            const log = watchStrip(scene, WATCH);

            await log.call('tabs.group', scene.browser.tabs.group({tabIds: ['gr3', 'gr1', 'gr2'].map(scene.id)}));

            assert.deepEqual([log.take(), await scene.strip()], [[
                'tabGroups.onCreated  🟥  title:"" collapsed:false',
                'tabs.onMoved  gr1  0 → 4',
                'tabs.onMoved  gr2  1 → 4',
                ...joins('🟥', 'gr3', 'gr1', 'gr2'),
                'tabs.group  resolved',
            ], ['x1', 'x2', '🟥 gr3', '🟥 gr1*', '🟥 gr2']]);
        }

        // the logs of R46.02 and R46.03 (§3): the tabs leave a group in the order of the strip, whatever the list says, and
        // stay before the group when its first tab is among them
        {
            const scene = buildScene(t, ['x*', 'gr1', 'gr2', 'gr3', 'gr4', 'y']);
            const {browser} = scene;

            await scene.group(['gr1', 'gr2', 'gr3', 'gr4'], {title: 'G'});

            const log = watchStrip(scene, WATCH);

            await log.call('tabs.ungroup', browser.tabs.ungroup(['gr4', 'gr2'].map(scene.id)));

            assert.deepEqual([log.take(), await scene.strip()], [
                ['tabs.onMoved  gr2  2 → 4', 'tabs.onMoved  gr4  3 → 4', ...leaves('gr2', 'gr4'), 'tabs.ungroup  resolved'],
                ['x*', '🟥 gr1', '🟥 gr3', 'gr2', 'gr4', 'y'],
            ]);

            await log.call('tabs.ungroup', browser.tabs.ungroup([scene.id('gr1')]));

            assert.deepEqual([log.take(), await scene.strip()], [
                [...leaves('gr1'), 'tabs.ungroup  resolved'],
                ['x*', 'gr1', '🟥 gr3', 'gr2', 'gr4', 'y'],
            ]);
        }

        {
            const scene = buildScene(t, ['x*', 'gr1', 'gr2', 'gr3', 'y']);

            await scene.group(['gr1', 'gr2', 'gr3'], {title: 'G'});

            const log = watchStrip(scene, WATCH);

            await log.call('tabs.ungroup', scene.browser.tabs.ungroup(['gr3', 'gr1'].map(scene.id)));

            assert.deepEqual([log.take(), await scene.strip()], [
                ['tabs.onMoved  gr3  3 → 2', ...leaves('gr1', 'gr3'), 'tabs.ungroup  resolved'],
                ['x*', 'gr1', 'gr3', '🟥 gr2', 'y'],
            ]);
        }

        // the log of R46.04 (§27): three groups left without a tab tell that in the order they were made in, then the
        // tabs tell it in the order of the list
        {
            const scene = buildScene(t, ['x*', 'a', 'b', 'c']);

            await scene.group(['c'], {title: 'made first'});
            await scene.group(['a'], {title: 'made second'});
            await scene.group(['b'], {title: 'made third'});

            const log = watchStrip(scene, WATCH);

            await log.call('tabs.ungroup', scene.browser.tabs.ungroup(['b', 'c', 'a'].map(scene.id)));

            assert.deepEqual(log.take(), [
                'tabGroups.onRemoved  🟥  title:"made first" collapsed:false',
                'tabGroups.onRemoved  🟩  title:"made second" collapsed:false',
                'tabGroups.onRemoved  🟦  title:"made third" collapsed:false',
                ...leaves('b', 'c', 'a'),
                'tabs.ungroup  resolved',
            ]);
        }

        // the log of R46.05 (§27): an event for every property that changes, in the order collapsed, color, title; the
        // answer is the group
        {
            const scene = buildScene(t, ['x*', 'gr1', 'gr2']);
            const {browser, windowId} = scene;
            const groupId = await scene.group(['gr1', 'gr2']);
            const log = watchStrip(scene, WATCH, {'tabGroups.onUpdated': colored});
            const changes = {title: 'T', color: 'red', collapsed: true};

            assert.deepEqual(await log.call('tabGroups.update', browser.tabGroups.update(groupId, changes)), {collapsed: true, color: 'red', id: groupId, title: 'T', windowId});
            assert.deepEqual(log.take(), [
                'tabGroups.onUpdated  title:"" color:blue collapsed:true',
                'tabGroups.onUpdated  title:"" color:red collapsed:true',
                'tabGroups.onUpdated  title:"T" color:red collapsed:true',
                'tabGroups.update  resolved',
            ]);

            await log.call('tabGroups.update', browser.tabGroups.update(groupId, changes));
            await log.call('tabGroups.update', browser.tabGroups.update(groupId, {collapsed: false}));
            // not in the round: a call without a property
            await log.call('tabGroups.update', browser.tabGroups.update(groupId, {}));

            assert.deepEqual(log.take(), ['tabGroups.update  resolved', 'tabGroups.onUpdated  title:"T" color:red collapsed:false', 'tabGroups.update  resolved', 'tabGroups.update  resolved']);
        }

        // the log of R46.06 (§28): a group moved inside its window, the answer is the group
        {
            const scene = buildScene(t, ['a*', 'g1', 'g2', 'b', 'c']);
            const {browser, windowId} = scene;
            const groupId = await scene.group(['g1', 'g2'], {title: 'G'});
            const log = watchStrip(scene, WATCH);
            const moved = 'tabGroups.onMoved  🟥  title:"G" collapsed:false';
            const answers = [];

            for (const index of [-1, 0, 2, 2]) {
                answers.push(await log.call('tabGroups.move', browser.tabGroups.move(groupId, {index})));
            }

            assert.deepEqual([log.take(), await scene.strip(), answers], [[
                'tabs.onMoved  g2  2 → 4', 'tabs.onMoved  g1  1 → 3', moved, 'tabGroups.move  resolved',
                'tabs.onMoved  g1  3 → 0', 'tabs.onMoved  g2  4 → 1', moved, 'tabGroups.move  resolved',
                'tabs.onMoved  g2  1 → 3', 'tabs.onMoved  g1  0 → 2', moved, 'tabGroups.move  resolved',
                'tabGroups.move  resolved',
            ], ['a*', 'b', '🟥 g1', '🟥 g2', 'c'], Array(4).fill({collapsed: false, color: 'blue', id: groupId, title: 'G', windowId})]);

            // not in the round: the window of the group named by the call, and a call without the index
            await browser.tabGroups.move(groupId, {index: 0, windowId});

            assert.deepEqual([log.take(), await scene.strip()], [['tabs.onMoved  g1  2 → 0', 'tabs.onMoved  g2  3 → 1', moved], ['🟥 g1', '🟥 g2', 'a*', 'b', 'c']]);
            throwsSchemaError(() => browser.tabGroups.move(groupId, {}), 'Type error for parameter moveProperties (Property "index" is required) for tabGroups.move.');
        }

        // the log of R46.08 (§28): a group moved to another window keeps its id, and its tabs tell it once more there
        {
            const scene = buildScene(t, ['a*', 'g1', 'g2', 'b'], {others: [['s1*', 's2', 'h1', 'h2']]});
            const {browser, profile} = scene;
            const [, farWindowId] = scene.windowIds;
            const groupId = await scene.group(['g1', 'g2'], {title: 'G'});
            const otherId = await browser.tabs.group({tabIds: ['h1', 'h2'].map(scene.id), createProperties: {windowId: farWindowId}});

            // what is refused, and what was not measured: the group lands at the first tab of a group, or is collapsed
            await assert.rejects(browser.tabGroups.move(groupId, {windowId: farWindowId, index: 3}), {message: 'Cannot move the group to an index that is in the middle of another group.'});
            throwsNotModeled(profile, () => browser.tabGroups.move(groupId, {windowId: farWindowId, index: 2}), /lands at the first tab of a group/);
            await browser.tabGroups.update(otherId, {collapsed: true});
            throwsNotModeled(profile, () => browser.tabGroups.move(otherId, {windowId: scene.windowId, index: 0}), /a group moved to another window that is collapsed/);

            const log = watchStrip(scene, WATCH);
            const moved = await log.call('tabGroups.move', browser.tabGroups.move(groupId, {windowId: farWindowId, index: 1}));

            assert.deepEqual([log.take(), moved, await scene.strip(), await scene.strip(farWindowId), (await browser.windows.getLastFocused()).id], [[
                'tabs.onDetached  g1  from index:1',
                'tabs.onAttached  g1  to index:1  [other window]',
                'tabs.onDetached  g2  from index:1',
                'tabs.onAttached  g2  to index:2  [other window]',
                'tabGroups.onMoved  🟥  title:"G" collapsed:false  [other window]',
                ...joins('🟥', 'g1', 'g2'),
                'tabGroups.move  resolved',
            ], {collapsed: false, color: 'blue', id: groupId, title: 'G', windowId: farWindowId}, ['a*', 'b'], ['s1*', '🟥 g1', '🟥 g2', 's2', '🟩 h1', '🟩 h2'], scene.windowId]);
        }

        // the log of R46.09 (§29): a tab right before a group joins it at its end when the window of the call, the one in
        // focus, is another window, and in place when the call names the window of the group
        {
            const scene = buildScene(t, ['k*', 'x', 'gr1', 'gr2', 'y'], {others: [['s*', 'z']]});
            const {browser, profile} = scene;
            const groupId = await scene.group(['gr1', 'gr2'], {title: 'G'});

            await browser.windows.update(scene.windowIds[1], {focused: true});
            // by the Firefox sources (ext-tabs.js, group) the browser compares the index of a tab of the window of the call
            // with the index the first tab of the group has in its own window
            throwsNotModeled(profile, () => browser.tabs.group({tabIds: [scene.id('z')], groupId}), /from an index before the one of the first tab of the group/);

            const log = watchStrip(scene, WATCH);

            await log.call('tabs.group', browser.tabs.group({tabIds: [scene.id('x')], groupId}));

            assert.deepEqual([log.take(), await scene.strip()], [
                ['tabs.onMoved  x  1 → 3', ...joins('🟥', 'x'), 'tabs.group  resolved'],
                ['k*', '🟥 gr1', '🟥 gr2', '🟥 x', 'y'],
            ]);

            await log.call('tabs.group', browser.tabs.group({tabIds: [scene.id('k')], groupId, createProperties: {windowId: scene.windowId}}));

            assert.deepEqual([log.take(), await scene.strip()], [
                [...joins('🟥', 'k'), 'tabs.group  resolved'],
                ['🟥 k*', '🟥 gr1', '🟥 gr2', '🟥 x', 'y'],
            ]);
        }

        // the tables of R46.10 and R46.11 (§30): a tab with an opener that is in a group is born in that group, whatever
        // index is asked for
        {
            const scene = buildScene(t, ['x*', 'p', 'g2', 'y', 'h1', 'h2', 'z']);
            const groupId = await scene.group(['p', 'g2'], {title: 'P'});
            const born = [];
            const lines = [];

            await scene.group(['h1', 'h2'], {title: 'H'});

            const log = watchStrip(scene, ['tabs.onCreated', 'tabs.onMoved', 'tabs.onUpdated'], {'tabs.onCreated': tab => `index:${tab.index} group:${scene.square(tab.groupId)}`});

            for (const [name, index] of [['c1', 6], ['c2', 6], ['c3', 1]]) {
                const tab = await log.call('tabs.create', scene.create(name, {openerTabId: scene.id('p'), index}));

                lines.push(...log.take());
                born.push([tab.index, tab.groupId === groupId]);
                await scene.profile.settled();
                log.take();
            }

            assert.deepEqual([born, lines, await scene.strip()], [
                [[3, true], [4, true], [1, true]],
                [3, 4, 1].flatMap(index => [`tabs.onCreated  index:${index} group:🟥`, 'tabs.create  resolved']),
                ['x*', '🟥 c3', '🟥 p', '🟥 g2', '🟥 c1', '🟥 c2', 'y', '🟩 h1', '🟩 h2', 'z'],
            ]);
        }

        for (const [newTabPosition, cells, grouped, created, after] of [
            ['relatedAfterCurrent', ['x*', 'p', 'g2', 'y'], ['p', 'g2'], ['c1', 'c2'], ['x*', '🟥 p', '🟥 c1', '🟥 c2', '🟥 g2', 'y']],
            ['atEnd', ['x*', 'p', 'g1', 'g2', 'y'], ['p', 'g1', 'g2'], ['c3'], ['x*', '🟥 p', '🟥 g1', '🟥 g2', '🟥 c3', 'y']],
        ]) {
            const scene = buildScene(t, cells, {browserSettings: {newTabPosition}});

            await scene.group(grouped, {title: 'P'});

            for (const name of created) {
                await scene.create(name, {openerTabId: scene.id('p')});
                await scene.profile.settled();
            }

            assert.deepEqual(await scene.strip(), after);
        }

        // the log of R46.12 (§31): a tab born in a collapsed group expands it, which the group tells first
        {
            const scene = buildScene(t, ['x*', 'gr1', 'gr2', 'y']);
            const {browser} = scene;
            const groupId = await scene.group(['gr1', 'gr2'], {title: 'G', collapsed: true});
            const log = watchStrip(scene, ['tabGroups.onUpdated', 'tabs.onCreated'], {'tabs.onCreated': tab => `index:${tab.index} group:${scene.square(tab.groupId)}`});
            await log.call('tabs.create', scene.create('n1', {index: 2}));

            assert.deepEqual([log.take(), (await browser.tabGroups.get(groupId)).collapsed, await scene.strip()], [[
                'tabGroups.onUpdated  🟥  title:"G" collapsed:false',
                'tabs.onCreated  index:2 group:🟥',
                'tabs.create  resolved',
            ], false, ['x*', '🟥 gr1', '🟥 n1', '🟥 gr2', 'y']]);
        }

        // the log of R46.15 (§32): a window made of the last tab of a group
        {
            const scene = buildScene(t, ['a*', 'g1', 'b']);
            const {browser} = scene;

            await scene.group(['g1'], {title: 'G'});

            const log = watchStrip(scene, ['tabs.onDetached', 'tabs.onAttached', 'tabs.onActivated', 'tabGroups.onRemoved', 'windows.onCreated', 'windows.onFocusChanged']);
            const {id: windowId} = await log.call('windows.create', browser.windows.create({tabId: scene.id('g1')}));

            assert.deepEqual([log.take(), await scene.strip(), await scene.strip(windowId), await browser.tabGroups.query({})], [[
                'tabs.onDetached  g1  from index:1',
                'tabs.onAttached  g1  to index:0  [other window]',
                'windows.onCreated  type:normal focused:false',
                'windows.onFocusChanged  none',
                `windows.onFocusChanged  window ${windowId}`,
                'tabGroups.onRemoved  🟥  title:"G" collapsed:false',
                'tabs.onActivated  g1  previous:g1',
                'windows.create  resolved',
            ], ['a*', 'b'], ['g1*'], []]);
        }

        // the log of R46.21 (§35): a pinned tab put into a new group is unpinned
        {
            const scene = buildScene(t, ['p*(p)', 'a', 'b']);
            const log = watchStrip(scene, WATCH);

            await log.call('tabs.group', scene.browser.tabs.group({tabIds: ['p', 'a'].map(scene.id)}));

            assert.deepEqual([log.take(), await scene.strip()], [[
                'tabGroups.onCreated  🟥  title:"" collapsed:false',
                'tabs.onUpdated  p  {pinned: false}',
                ...joins('🟥', 'p', 'a'),
                'tabs.group  resolved',
            ], ['🟥 p*', '🟥 a', 'b']]);
        }

        // the log of R46.22 (§35): tabs of a group put into another group
        {
            const scene = buildScene(t, ['x*', 'a1', 'a2', 'a3', 'y']);
            const {browser} = scene;

            await scene.group(['a1', 'a2', 'a3'], {title: 'A'});

            const log = watchStrip(scene, WATCH);
            const group = options => log.call('tabs.group', browser.tabs.group({...options, createProperties: {windowId: scene.windowId}}));
            const madeId = await group({tabIds: ['a2', 'y'].map(scene.id)});

            assert.deepEqual([log.take(), await scene.strip()], [
                ['tabGroups.onCreated  🟩  title:"" collapsed:false', 'tabs.onMoved  a2  2 → 3', ...joins('🟩', 'a2', 'y'), 'tabs.group  resolved'],
                ['x*', '🟥 a1', '🟥 a3', '🟩 a2', '🟩 y'],
            ]);

            await group({tabIds: [scene.id('a1')], groupId: madeId});

            assert.deepEqual([log.take(), await scene.strip()], [
                ['tabs.onMoved  a1  1 → 2', ...joins('🟩', 'a1'), 'tabs.group  resolved'],
                ['x*', '🟥 a3', '🟩 a1', '🟩 a2', '🟩 y'],
            ]);

            await group({tabIds: [scene.id('a3')]});

            assert.deepEqual([log.take(), await scene.strip()], [
                ['tabGroups.onCreated  🟦  title:"" collapsed:false', 'tabGroups.onRemoved  🟥  title:"A" collapsed:false', ...joins('🟦', 'a3'), 'tabs.group  resolved'],
                ['x*', '🟦 a3', '🟩 a1', '🟩 a2', '🟩 y'],
            ]);
        }

        // the log of R46.23 (§35): a tab of another window put into a group comes to the end of the strip first
        {
            const scene = buildScene(t, ['a*', 'b'], {others: [['s1*', 'm', 'n']]});
            const {browser} = scene;
            const log = watchStrip(scene, WATCH);
            const madeId = await log.call('tabs.group', browser.tabs.group({tabIds: ['b', 'm'].map(scene.id), createProperties: {windowId: scene.windowId}}));

            assert.deepEqual(log.take(), [
                'tabGroups.onCreated  🟥  title:"" collapsed:false',
                'tabs.onDetached  m  from index:1  [other window]',
                'tabs.onAttached  m  to index:2',
                ...joins('🟥', 'b', 'm'),
                'tabs.group  resolved',
            ]);

            await log.call('tabs.group', browser.tabs.group({tabIds: [scene.id('n')], groupId: madeId}));

            assert.deepEqual([log.take(), await scene.strip(), await scene.strip(scene.windowIds[1])], [
                ['tabs.onDetached  n  from index:1  [other window]', 'tabs.onAttached  n  to index:3', ...joins('🟥', 'n'), 'tabs.group  resolved'],
                ['a*', '🟥 b', '🟥 m', '🟥 n'],
                ['s1*'],
            ]);
        }

        // the log of R46.25 (§37): the move of a pin is told at once, before what the call did to the tab before the pin
        {
            const scene = buildScene(t, ['a*', 'b', 'c']);
            const {browser} = scene;
            const log = watchStrip(scene, ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated'], {'tabs.onUpdated': (tabId, changeInfo) => `${scene.names.get(tabId)}  ${Object.keys(changeInfo)}`});

            await log.call('tabs.update', browser.tabs.update(scene.id('c'), {muted: true, pinned: true}));

            assert.deepEqual(log.take(), ['tabs.onMoved  c  2 → 0', 'tabs.onUpdated  c  mutedInfo', 'tabs.onUpdated  c  pinned', 'tabs.update  resolved']);

            await log.call('tabs.update', browser.tabs.update(scene.id('b'), {active: true, pinned: true}));

            assert.deepEqual([log.take(), await scene.strip()], [
                ['tabs.onMoved  b  2 → 1', 'tabs.onActivated  b  previous:a', 'tabs.onUpdated  b  pinned', 'tabs.update  resolved'],
                ['c(p)', 'b*(p)', 'a'],
            ]);
        }
    });

    test('tab.lastAccessed on the clock of the profile: R34.01, R34.02, R34.03 (BEHAVIOR-CREATE-TABS.md §58)', async t => {
        const scene = buildScene(t, ['keep*', 'other']);
        const {profile, browser} = scene;
        const started = profile.time;
        const lastAccessedOf = async tabId => (await browser.tabs.get(tabId)).lastAccessed;

        // a tab created in the background keeps the moment of its creation through its load
        await profile.wait(1000);

        const createdAt = profile.time;
        const born = await scene.create('born');

        await profile.wait(2000);

        assert.deepEqual([born.lastAccessed, await lastAccessedOf(born.id), await lastAccessedOf(scene.id('other'))], [createdAt, createdAt, started]);

        // the active tab tells the moment of the read
        for (const pause of [0, 500]) {
            await profile.wait(pause);

            const readAt = profile.time;

            assert.equal(await lastAccessedOf(scene.id('keep')), readAt);
        }

        // a switch stamps the tab that loses the focus with the moment of the switch
        const switchedAt = profile.time;

        await browser.tabs.update(born.id, {active: true});
        await profile.wait(500);

        const readAt = profile.time;

        assert.deepEqual([await lastAccessedOf(born.id), await lastAccessedOf(scene.id('keep'))], [readAt, switchedAt]);
    });

    test('sessions: the values of a tab and of a window, a tab and a window that are gone (BEHAVIOR-CREATE-TABS.md §29; the Firefox sources, ext-sessions.js)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['c*']]});
        const {profile, browser} = scene;
        const {sessions} = browser;
        const [first, second] = scene.windowIds;
        const value = {groupId: 7, list: [1, 2]};

        assert.equal(await sessions.getTabValue(scene.id('a'), 'group'), undefined);
        assert.equal(await sessions.setTabValue(scene.id('a'), 'group', value), undefined);
        value.groupId = 8;
        assert.deepEqual(await sessions.getTabValue(scene.id('a'), 'group'), {groupId: 7, list: [1, 2]});
        assert.equal(await sessions.getTabValue(scene.id('b'), 'group'), undefined);
        await sessions.setTabValue(scene.id('a'), 'empty', '');
        await sessions.setTabValue(scene.id('a'), 'no', null);
        assert.deepEqual([await sessions.getTabValue(scene.id('a'), 'empty'), await sessions.getTabValue(scene.id('a'), 'no')], ['', null]);
        assert.equal(await sessions.removeTabValue(scene.id('a'), 'group'), undefined);
        assert.equal(await sessions.getTabValue(scene.id('a'), 'group'), undefined);
        await sessions.removeTabValue(scene.id('a'), 'never set');

        await sessions.setWindowValue(first, 'groupId', 1);
        assert.deepEqual([await sessions.getWindowValue(browser.windows.WINDOW_ID_CURRENT, 'groupId'), await sessions.getWindowValue(second, 'groupId')], [1, undefined]);
        await sessions.removeWindowValue(first, 'groupId');
        assert.equal(await sessions.getWindowValue(first, 'groupId'), undefined);

        // the values are in the state of the profile
        await sessions.setTabValue(scene.id('b'), 'group', 5);
        assert.deepEqual(profile.snapshot().windows[0].tabs.map(tab => tab.session), [{[`extension:${ADDON_ID}:empty`]: '', [`extension:${ADDON_ID}:no`]: null}, {[`extension:${ADDON_ID}:group`]: 5}]);

        // a tab and a window that are gone refuse
        await browser.tabs.remove(scene.id('b'));
        await browser.windows.remove(second);

        for (const method of ['getTabValue', 'removeTabValue']) {
            await assert.rejects(sessions[method](scene.id('b'), 'group'), {message: `Invalid tab ID: ${scene.id('b')}`, fileName: 'undefined'});
        }

        await assert.rejects(sessions.setTabValue(scene.id('b'), 'group', 1), {message: `Invalid tab ID: ${scene.id('b')}`});
        await assert.rejects(sessions.getWindowValue(second, 'groupId'), {message: `Invalid window ID: ${second}`});
        await assert.rejects(sessions.setWindowValue(second, 'groupId', 1), {message: `Invalid window ID: ${second}`});
        throwsSchemaError(() => sessions.setTabValue(scene.id('a'), 'group'), 'Incorrect argument types for sessions.setTabValue.');
        throwsSchemaError(() => sessions.getTabValue(scene.id('a'), 1), 'Incorrect argument types for sessions.getTabValue.');
    });

    test('R24.01 and R18.02: a closed tab comes back by sessions.restore under a new id, at its index, active, with its value of sessions and without its opener (BEHAVIOR-CREATE-TABS.md §29, BEHAVIOR-OPENER.md §16)', async t => {
        const scene = buildScene(t, ['keep*', 'p', 'c', 'd']);
        const {profile, browser, id, names} = scene;
        const {sessions} = browser;
        const probes = [];
        const events = watchStrip(scene, ['tabs.onRemoved', 'tabs.onCreated', 'tabs.onActivated'], {
            'tabs.onCreated': tab => `${names.get(tab.id) ?? 'c'}  index:${tab.index} active:${tab.active} discarded:${tab.discarded} hidden:${tab.hidden} opener:${'openerTabId' in tab ? 'there' : 'absent'}`,
            'tabs.onActivated': info => `${names.get(info.tabId) ?? 'c'}  previous:${names.get(info.previousTabId)}`,
        });
        const closedId = id('c');
        const {url} = await browser.tabs.get(closedId);

        await browser.tabs.update(closedId, {openerTabId: id('p')});
        await browser.tabs.update(id('d'), {openerTabId: closedId});
        await sessions.setTabValue(closedId, 'key', 'value-c');
        browser.tabs.onCreated.addListener(async tab => probes.push(await sessions.getTabValue(tab.id, 'key')));
        await browser.tabs.remove(closedId);

        const [closed, ...rest] = await sessions.getRecentlyClosed();

        assert.deepEqual(rest, []);
        assert.deepEqual(closed, {
            lastModified: closed.lastModified,
            tab: {sessionId: '0', index: 2, windowId: scene.windowId, highlighted: false, active: false, pinned: false, hidden: false, incognito: false, lastAccessed: closed.tab.lastAccessed, url, title: url},
        });
        await assert.rejects(sessions.getTabValue(closedId, 'key'), {message: `Invalid tab ID: ${closedId}`});

        const restored = await sessions.restore(closed.tab.sessionId);

        assert.deepEqual(events.take(), [
            'tabs.onRemoved  c  isWindowClosing:false',
            'tabs.onCreated  c  index:2 active:true discarded:false hidden:false opener:absent',
            'tabs.onActivated  c  previous:keep',
        ]);
        assert.deepEqual([restored.tab.id === closedId, restored.tab.index, restored.tab.url, restored.tab.status], [false, 2, 'about:blank', 'complete']);
        await profile.settled();

        const tab = await browser.tabs.get(restored.tab.id);

        assert.deepEqual([tab.url, tab.status, tab.discarded, tab.hidden, 'openerTabId' in tab], [url, 'complete', false, false, false]);
        assert.deepEqual([probes, await sessions.getTabValue(tab.id, 'key')], [['value-c'], 'value-c']);
        assert.equal('openerTabId' in await browser.tabs.get(id('d')), false);
        assert.deepEqual(await sessions.getRecentlyClosed(), []);

        // what is refused (the Firefox sources: ext-sessions.js)
        await assert.rejects(sessions.restore(closed.tab.sessionId), {message: 'Could not restore object using sessionId 0.', fileName: 'undefined'});
        await assert.rejects(sessions.restore(), {message: 'Could not restore object using sessionId undefined.'});
        await assert.rejects(sessions.restore('x'), {message: 'Invalid sessionId: x.'});
        await assert.rejects(sessions.forgetClosedTab(scene.windowId, '7'), {message: 'Could not find closed tab using sessionId 7.'});
        await assert.rejects(sessions.forgetClosedWindow('7'), {message: 'Could not find closed window using sessionId 7.'});
    });

    test('R18.01: a closed window comes back by sessions.restore as a new window of new tabs, not one of them with an opener (BEHAVIOR-OPENER.md §15, BEHAVIOR-CREATE-TABS.md §27, §29)', async t => {
        const scene = buildScene(t, ['keep1*'], {others: [['p*', 'c1', 'c2', 'x', 'h1(h)']]});
        const {profile, browser, id, names} = scene;
        const {sessions} = browser;
        const [, second] = scene.windowIds;
        const cells = ['p', 'c1', 'c2', 'x', 'h1'];
        const urls = (await browser.tabs.query({windowId: second})).map(tab => tab.url);
        const events = watchStrip(scene, ['tabs.onRemoved', 'windows.onRemoved', 'tabs.onCreated', 'tabs.onActivated', 'windows.onCreated', 'tabs.onUpdated'], {
            'tabs.onRemoved': (tabId, info) => `${names.get(tabId)}  isWindowClosing:${info.isWindowClosing}`,
            'tabs.onCreated': tab => `${names.get(tab.id)}  index:${tab.index} opener:${'openerTabId' in tab ? 'there' : 'absent'}`,
            'windows.onCreated': win => `type:${win.type}`,
        });

        await browser.tabs.update(id('c1'), {openerTabId: id('p')});
        await browser.tabs.update(id('c2'), {openerTabId: id('c1')});
        await browser.tabs.update(id('h1'), {openerTabId: id('p')});
        await sessions.setTabValue(id('h1'), 'key', 'value-h1');
        await sessions.setWindowValue(second, 'key', 'value-window');
        events.take();
        await browser.windows.remove(second);
        await profile.settled();

        const [closed] = await sessions.getRecentlyClosed({maxResults: 1});

        assert.deepEqual({...closed.window, tabs: closed.window.tabs.map(tab => `${tab.index} ${tab.url}${tab.hidden ? '(h)' : ''} ${Object.keys(tab).sort()}`)}, {
            sessionId: '0',
            focused: false,
            incognito: false,
            type: 'normal',
            state: 'normal',
            alwaysOnTop: false,
            tabs: urls.map((url, index) => `0 ${url}${index === 4 ? '(h)' : ''} active,hidden,highlighted,incognito,index,lastAccessed,pinned,sessionId,title,url,windowId`),
        });

        const restored = await sessions.restore(closed.window.sessionId);

        restored.window.tabs.forEach((tab, index) => names.set(tab.id, cells[index]));

        assert.deepEqual(events.take(), [
            'tabs.onRemoved  p  isWindowClosing:true',
            'tabs.onRemoved  c1  isWindowClosing:true',
            'tabs.onRemoved  c2  isWindowClosing:true',
            'tabs.onRemoved  x  isWindowClosing:true',
            'tabs.onRemoved  h1  isWindowClosing:true',
            'windows.onRemoved  closed',
            'tabs.onCreated  p  index:0 opener:absent',
            'tabs.onActivated  p  previous:-',
            'windows.onCreated  type:normal',
            'tabs.onCreated  c1  index:1 opener:absent',
            'tabs.onCreated  c2  index:2 opener:absent',
            'tabs.onCreated  x  index:3 opener:absent',
            'tabs.onCreated  h1  index:4 opener:absent',
            'tabs.onUpdated  h1  {hidden: true}',
        ]);
        assert.equal(restored.window.id === second || restored.window.tabs.some(tab => 'openerTabId' in tab), false);
        await assert.rejects(sessions.getWindowValue(second, 'key'), {message: `Invalid window ID: ${second}`});
        await profile.settled();

        // the first tab loads its page, the others are discarded on theirs (§27)
        assert.deepEqual((await browser.tabs.query({windowId: restored.window.id})).map(tab => `${tab.url}${tab.active ? '*' : ''}${tab.hidden ? '(h)' : ''}${tab.discarded ? ' discarded' : ''}`), [
            `${urls[0]}*`,
            `${urls[1]} discarded`,
            `${urls[2]} discarded`,
            `${urls[3]} discarded`,
            `${urls[4]}(h) discarded`,
        ]);
        assert.deepEqual([await sessions.getTabValue(restored.window.tabs[4].id, 'key'), await sessions.getWindowValue(restored.window.id, 'key')], ['value-h1', 'value-window']);
    });

    test('R9.04: a restored window brings its native group back under the id it had, between its first tab and the others, and takes the focus last (BEHAVIOR-TABGROUPS.md §18)', async t => {
        const scene = buildScene(t, ['res1*', 'resGr1', 'resHid1', 'resGr2', 'resHid2'], {others: [['keep*']]});
        const {profile, browser, id, names} = scene;
        const cells = ['res1', 'resGr1', 'resHid1', 'resGr2', 'resHid2'];
        const groupId = await scene.group(['resGr1', 'resHid1', 'resGr2'], {title: 'R'});

        await browser.tabs.hide([id('resHid1'), id('resHid2')]);
        await browser.windows.remove(scene.windowId);
        await profile.settled();

        const events = watchStrip(scene, ['tabs.onCreated', 'tabs.onActivated', 'windows.onCreated', 'tabGroups.onCreated', 'tabs.onUpdated', 'windows.onFocusChanged'], {
            'tabs.onCreated': tab => `${names.get(tab.id)}  index:${tab.index} group:${scene.square(tab.groupId) || tab.groupId}`,
            'windows.onFocusChanged': windowId => windowId === browser.windows.WINDOW_ID_NONE ? 'none' : 'restored',
        });
        const restored = await browser.sessions.restore();

        restored.window.tabs.forEach((tab, index) => names.set(tab.id, cells[index]));

        const restoredLog = [
            'tabs.onCreated  res1  index:0 group:-1',
            'tabs.onActivated  res1  previous:-',
            'windows.onCreated  type:normal focused:false',
            'tabGroups.onCreated  🟥  title:"R" collapsed:false  [other window]',
            'tabs.onCreated  resGr1  index:1 group:🟥',
            'tabs.onCreated  resHid1  index:2 group:🟥',
            'tabs.onCreated  resGr2  index:3 group:🟥',
            'tabs.onCreated  resHid2  index:4 group:-1',
            'tabs.onUpdated  resHid1  {hidden: true}',
            'tabs.onUpdated  resHid2  {hidden: true}',
            'windows.onFocusChanged  none',
            'windows.onFocusChanged  restored',
        ];

        assert.deepEqual(events.take(), restoredLog);
        assert.deepEqual(await scene.strip(restored.window.id), ['res1*', '🟥 resGr1', '🟥 resHid1(h)', '🟥 resGr2', 'resHid2(h)']);
        assert.deepEqual((await browser.tabGroups.query({})).map(group => [group.id, group.windowId]), [[groupId, restored.window.id]]);

        // the gesture of R9.04 itself, Ctrl+Shift+N: the same window with the same events, told at once
        await profile.settled();
        await browser.windows.remove(restored.window.id);
        await profile.settled();
        events.take();

        const reopenedId = profile.user.restoreClosedWindow();

        await profile.settled();
        (await browser.tabs.query({windowId: reopenedId})).forEach((tab, index) => names.set(tab.id, cells[index]));

        // the page of the first tab loads after these events: the lines of its load are left out
        assert.deepEqual(events.take().filter(line => !line.startsWith('tabs.onUpdated  res1  {status: ')), restoredLog);
        assert.deepEqual(await scene.strip(reopenedId), ['res1*', '🟥 resGr1', '🟥 resHid1(h)', '🟥 resGr2', 'resHid2(h)']);
        assert.throws(() => profile.user.restoreClosedWindow(), /keeps no closed window/);
    });

    test('R39.03: two blocking listeners of webRequest.onBeforeRequest - the first redirect or cancel in the order of adding decides (BEHAVIOR-LISTENERS.md §5)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, background, browser, id} = scene;
        const SITE = 'https://example.com/';
        const REDIRECT_URL = `${SITE}?redirected=run`;
        const FRAMES = {urls: [`${SITE}*`], types: ['main_frame']};
        const short = url => url.replace(SITE, '<site>/');
        const caseOf = url => new URL(url).searchParams.get('case');
        const later = value => new Promise(resolve => background.setTimeout(() => resolve(value), 500));
        const log = [];
        const cases = {
            'redirect-then-cancel': {L1: ['returns {redirectUrl}', () => ({redirectUrl: REDIRECT_URL})], L2: ['returns {cancel: true}', () => ({cancel: true})]},
            'cancel-then-redirect': {L1: ['returns {cancel: true}', () => ({cancel: true})], L2: ['returns {redirectUrl}', () => ({redirectUrl: REDIRECT_URL})]},
            'reject-then-cancel': {L1: ['returns Promise.reject', () => Promise.reject(new Error('L1 rejects'))], L2: ['returns {cancel: true}', () => ({cancel: true})]},
            'throw-then-redirect': {L1: ['throws', () => {
                throw new Error('L1 throws');
            }], L2: ['returns {redirectUrl}', () => ({redirectUrl: REDIRECT_URL})]},
            'async-order': {L1: ['returns a promise of {cancel: true} settled 500 ms later', () => later({cancel: true})], L2: ['returns {redirectUrl} at once', () => ({redirectUrl: REDIRECT_URL})]},
        };
        const thrown = new Set;

        background.self.addEventListener('error', event => {
            log.push(`window error  ${event.error.message}, event.error is the thrown object: ${thrown.has(event.error)}`);
            event.preventDefault();
        });

        for (const name of ['L1', 'L2']) {
            browser.webRequest.onBeforeRequest.addListener(details => {
                const [says, run] = cases[caseOf(details.url)]?.[name] ?? [];

                if (!run) {
                    return;
                }

                log.push(`onBeforeRequest ${name}  ${caseOf(details.url)}: ${says}`);

                try {
                    return run();
                } catch (error) {
                    thrown.add(error);
                    throw error;
                }
            }, FRAMES, ['blocking']);
        }

        browser.webRequest.onBeforeRequest.addListener(details => void log.push(`webRequest.onBeforeRequest  ${short(details.url)}`), FRAMES);
        browser.webRequest.onBeforeRedirect.addListener(details => void log.push(`webRequest.onBeforeRedirect  ${short(details.url)} → ${short(details.redirectUrl)}`), FRAMES);
        browser.webRequest.onCompleted.addListener(details => void log.push(`webRequest.onCompleted  ${short(details.url)}  status ${details.statusCode}`), FRAMES);
        browser.webRequest.onErrorOccurred.addListener(details => void log.push(`webRequest.onErrorOccurred  ${short(details.url)}  ${details.error}`), FRAMES);

        const logs = {};
        const durations = {};

        for (const name of Object.keys(cases)) {
            const startedAt = profile.time;

            await browser.tabs.update(id('x'), {url: `${SITE}?case=${name}`});
            await profile.settled();
            logs[name] = log.splice(0);
            durations[name] = profile.time - startedAt;
        }

        const redirected = name => [
            `webRequest.onBeforeRequest  <site>/?case=${name}`,
            `webRequest.onBeforeRedirect  <site>/?case=${name} → <site>/?redirected=run`,
            'webRequest.onBeforeRequest  <site>/?redirected=run',
            'webRequest.onCompleted  <site>/?redirected=run  status 200',
        ];
        const canceled = name => [`webRequest.onBeforeRequest  <site>/?case=${name}`, `webRequest.onErrorOccurred  <site>/?case=${name}  NS_ERROR_ABORT`];

        assert.deepEqual(logs, {
            'redirect-then-cancel': ['onBeforeRequest L1  redirect-then-cancel: returns {redirectUrl}', 'onBeforeRequest L2  redirect-then-cancel: returns {cancel: true}', ...redirected('redirect-then-cancel')],
            'cancel-then-redirect': ['onBeforeRequest L1  cancel-then-redirect: returns {cancel: true}', 'onBeforeRequest L2  cancel-then-redirect: returns {redirectUrl}', ...canceled('cancel-then-redirect')],
            'reject-then-cancel': ['onBeforeRequest L1  reject-then-cancel: returns Promise.reject', 'onBeforeRequest L2  reject-then-cancel: returns {cancel: true}', ...canceled('reject-then-cancel')],
            'throw-then-redirect': ['onBeforeRequest L1  throw-then-redirect: throws', 'window error  L1 throws, event.error is the thrown object: false', 'onBeforeRequest L2  throw-then-redirect: returns {redirectUrl}', ...redirected('throw-then-redirect')],
            'async-order': ['onBeforeRequest L1  async-order: returns a promise of {cancel: true} settled 500 ms later', 'onBeforeRequest L2  async-order: returns {redirectUrl} at once', ...canceled('async-order')],
        });
        assert.equal(durations['async-order'] >= 500 && durations['cancel-then-redirect'] < 500, true);

        // the tab ends on the address of the redirect, and stays where it was after a cancel
        assert.equal((await browser.tabs.get(id('x'))).url, REDIRECT_URL);
    });

    test('R39.04 and R39.10: two blocking listeners of webRequest.onBeforeSendHeaders - each gets the headers of the request, what is sent is their changes against these (BEHAVIOR-LISTENERS.md §6, §12)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, id} = scene;
        const SITE = 'https://example.com/';
        const FRAMES = {urls: [`${SITE}*`], types: ['main_frame']};
        const caseOf = url => new URL(url).searchParams.get('case');
        const ours = headers => headers.filter(header => header.name.toLowerCase().startsWith('x-test-')).map(header => `${header.name}: ${header.value}`).join(', ') || 'none';
        const describe = headers => `Accept-Language ${headers.some(header => header.name.toLowerCase() === 'accept-language') ? 'present' : 'absent'}, X-Test-*: ${ours(headers)}`;
        const without = (headers, name) => headers.filter(header => header.name.toLowerCase() !== name);
        const cases = {
            'headers': {
                L1: ({requestHeaders}) => ({requestHeaders: [...requestHeaders, {name: 'X-Test-A', value: '1'}, {name: 'X-Test-B', value: '1'}]}),
                L2: ({requestHeaders}) => ({requestHeaders: [...without(requestHeaders, 'x-test-a'), {name: 'X-Test-A', value: '2'}]}),
            },
            'omit-second': {
                L1({requestHeaders}) {
                    requestHeaders.push({name: 'X-Test-Mut', value: '1'});

                    return {requestHeaders};
                },
                L2: ({requestHeaders}) => ({requestHeaders: without(requestHeaders, 'accept-language')}),
            },
            'omit-first': {L1: ({requestHeaders}) => ({requestHeaders: without(requestHeaders, 'accept-language')}), L2: ({requestHeaders}) => ({requestHeaders})},
            'omit-both': {L1: ({requestHeaders}) => ({requestHeaders: without(requestHeaders, 'accept-language')}), L2: ({requestHeaders}) => ({requestHeaders: without(requestHeaders, 'accept-language')})},
            'string-then-add': {L1: () => 'a string', L2: ({requestHeaders}) => ({requestHeaders: [...requestHeaders, {name: 'X-Test-C', value: '1'}]})},
        };
        const seen = {};
        const sent = {};

        for (const name of ['L1', 'L2']) {
            browser.webRequest.onBeforeSendHeaders.addListener(details => {
                (seen[caseOf(details.url)] ??= []).push(`${name} sees ${describe(details.requestHeaders)}`);

                return cases[caseOf(details.url)][name](details);
            }, FRAMES, ['blocking', 'requestHeaders']);
        }

        // the list of a listener that did not ask for the headers changes nothing (the Firefox sources: WebRequest.sys.mjs)
        browser.webRequest.onBeforeSendHeaders.addListener(() => ({requestHeaders: []}), FRAMES, ['blocking']);
        browser.webRequest.onSendHeaders.addListener(details => sent[caseOf(details.url)] = describe(details.requestHeaders), FRAMES, ['requestHeaders']);
        // a listener that did not ask for the headers gets none
        browser.webRequest.onSendHeaders.addListener(details => assert.equal('requestHeaders' in details, false), FRAMES);

        for (const name of Object.keys(cases)) {
            await browser.tabs.update(id('x'), {url: `${SITE}?case=${name}`});
            await profile.settled();
        }

        const original = ['L1 sees Accept-Language present, X-Test-*: none', 'L2 sees Accept-Language present, X-Test-*: none'];

        assert.deepEqual(seen, Object.fromEntries(Object.keys(cases).map(name => [name, original])));
        assert.deepEqual(sent, {
            'headers': 'Accept-Language present, X-Test-*: X-Test-A: 2, X-Test-B: 1',
            'omit-second': 'Accept-Language absent, X-Test-*: X-Test-Mut: 1',
            'omit-first': 'Accept-Language absent, X-Test-*: none',
            'omit-both': 'Accept-Language absent, X-Test-*: none',
            'string-then-add': 'Accept-Language present, X-Test-*: X-Test-C: 1',
        });
    });

    test('the request of the first load of a tab: after tabs.onCreated and the answer of tabs.create, the tab on about:blank while a listener holds it; which loads make a request (BEHAVIOR-CREATE-TABS.md §21, §23, §24)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, background, browser, names} = scene;
        const events = watchStrip(scene, ['tabs.onCreated', 'tabs.onUpdated'], {'tabs.onCreated': tab => `new  index:${tab.index} url:${tab.url} status:${tab.status}`});
        const requests = [];
        let hold = 0;

        browser.webRequest.onBeforeRequest.addListener(async details => {
            requests.push(details);
            events.push(`webRequest.onBeforeRequest  ${details.url}`);

            const tab = await browser.tabs.get(details.tabId);

            events.push(`probe tabs.get  url:${tab.url} index:${tab.index}`);
            await browser.sessions.setTabValue(details.tabId, 'probe', 'set from onBeforeRequest');
            await new Promise(resolve => background.setTimeout(resolve, hold));
            events.push('webRequest.onBeforeRequest  released');

            return {};
        }, {urls: ['<all_urls>'], types: ['main_frame']}, ['blocking']);

        // R21.02: the listener holds the request 500 ms after its probe
        hold = 500;

        const created = await events.call('tabs.create', browser.tabs.create({url: 'https://example.com/?tab=new', active: false}));

        names.set(created.id, 'new');
        await profile.settled();

        assert.deepEqual(events.take(), [
            'tabs.onCreated  new  index:1 url:about:blank status:complete',
            'tabs.create  resolved',
            'webRequest.onBeforeRequest  https://example.com/?tab=new',
            'tabs.onUpdated  new  {status: loading}',
            'probe tabs.get  url:about:blank index:1',
            'webRequest.onBeforeRequest  released',
            'tabs.onUpdated  new  {status: loading, url: https://example.com/?tab=new}',
            'tabs.onUpdated  new  {status: complete}',
        ]);
        assert.equal(await browser.sessions.getTabValue(created.id, 'probe'), 'set from onBeforeRequest');
        assert.deepEqual(requests[0], {
            requestId: requests[0].requestId,
            url: 'https://example.com/?tab=new',
            originUrl: background.location.href,
            method: 'GET',
            type: 'main_frame',
            timeStamp: requests[0].timeStamp,
            tabId: created.id,
            frameId: 0,
            parentFrameId: -1,
            incognito: false,
            cookieStoreId: 'firefox-default',
        });

        // R20.06: a page of the add-on and about:blank make no request, view-source: makes one of the address under it
        hold = 0;
        requests.length = 0;
        await browser.tabs.create({url: '/options/options.html'});
        await browser.tabs.create({url: 'about:blank'});
        await browser.tabs.create({url: 'view-source:https://example.com/'});
        await profile.settled();

        assert.deepEqual(requests.map(details => details.url), ['https://example.com/']);
        assert.equal((await browser.tabs.query({})).at(-1).url, 'view-source:https://example.com/');

        // what a listener is not added with
        throwsSchemaError(() => browser.webRequest.onBeforeRequest.addListener(() => {}), 'Incorrect argument types for webRequest.onBeforeRequest.');
        throwsNotModeled(profile, () => browser.webRequest.onBeforeRequest.addListener(() => {}, {urls: ['example.com']}), /match pattern/);
        throwsSchemaError(() => browser.webRequest.onCompleted.addListener(() => {}, {urls: ['<all_urls>']}, ['blocking']), 'Type error for parameter extraInfoSpec (Error processing 0: Invalid enumeration value "blocking") for webRequest.onCompleted.');
        throwsNotModeled(profile, () => browser.webRequest.onAuthRequired.addListener(() => {}, {urls: ['<all_urls>']}), /webRequest\.onAuthRequired/);
    });

    test('the listeners of a request of every page answer in the order they were added; a request stops with its load (the Firefox sources: WebRequest.sys.mjs)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, background, browser, id} = scene;
        const page = profile.addon.open('/options/options.html');
        const FRAMES = {urls: ['https://example.com/*']};
        const seen = [];

        // the page was opened after the background and added its listener before the background added its own
        page.browser.webRequest.onBeforeRequest.addListener(({url}) => url.includes('first') ? {cancel: true} : undefined, FRAMES, ['blocking']);
        browser.webRequest.onBeforeRequest.addListener(({url, tabId}) => {
            if (url.includes('first')) {
                return {redirectUrl: 'https://example.com/redirected'};
            }

            // the tab closes while this listener holds its request
            background.setTimeout(() => browser.tabs.remove(tabId));

            return new Promise(resolve => background.setTimeout(() => resolve({}), 500));
        }, FRAMES, ['blocking']);
        browser.webRequest.onBeforeSendHeaders.addListener(({url}) => void seen.push(`headers of ${url}`), FRAMES);
        browser.webRequest.onErrorOccurred.addListener(({url, error}) => void seen.push(`${error} of ${url}`), FRAMES);

        await browser.tabs.update(id('x'), {url: 'https://example.com/first'});
        await profile.settled();
        assert.deepEqual(seen.splice(0), ['NS_ERROR_ABORT of https://example.com/first']);

        // the tab closes while a listener holds its request: the request goes no further, and what it tells then is not measured
        await browser.tabs.create({url: 'https://example.com/held', active: false});
        await profile.settled();

        assert.deepEqual(seen, []);
        assert.match(profile.notModeled.pop().message, /a load that ends before its request does/);
    });

    test('a window that comes back has the tabs closed in it again, under new ids; what is told while the add-on is off does not come to its next background (the Firefox sources: SessionStore.sys.mjs)', async t => {
        const scene = buildScene(t, ['keep*'], {others: [['w*', 'a', 'b']]});
        const {profile, browser, id} = scene;
        const [, second] = scene.windowIds;
        const told = closed => closed.map(record => record.tab ? `tab ${record.tab.sessionId}` : `window ${record.window.sessionId}`);

        await browser.tabs.remove(id('a'));
        await browser.windows.remove(second);
        await profile.settled();
        assert.deepEqual(told(await browser.sessions.getRecentlyClosed()), ['window 1']);

        const restored = await browser.sessions.restore();
        const closed = await browser.sessions.getRecentlyClosed();

        assert.deepEqual([told(closed), closed[0].tab.windowId === restored.window.id], [['tab 2'], true]);
        await profile.settled();

        await profile.addon.disable();
        profile.user.closeTab(restored.window.tabs[1].id);
        profile.addon.enable();

        const heard = [];

        profile.addon.background().browser.tabs.onRemoved.addListener(tabId => heard.push(tabId));
        await profile.settled();
        assert.deepEqual(heard, []);
    });

    test('sessions: what was closed last comes first, a forgotten one is gone, an empty tab is not kept, and what is not measured is not told (the Firefox sources: ext-sessions.js, SessionStore.sys.mjs)', async t => {
        const scene = buildScene(t, ['keep*', 'a', 'b'], {others: [['w*', 'v']]});
        const {profile, browser, id} = scene;
        const {sessions} = browser;
        const [, second] = scene.windowIds;

        // a tab on an empty page is not worth keeping
        const blank = await browser.tabs.create({url: 'about:blank'});

        await browser.tabs.remove(blank.id);
        assert.deepEqual(await sessions.getRecentlyClosed(), []);

        await browser.tabs.remove(id('a'));
        await profile.wait(10);
        await browser.windows.remove(second);
        await profile.wait(10);
        await browser.tabs.remove(id('b'));
        await profile.settled();

        const closed = await sessions.getRecentlyClosed();

        assert.deepEqual(closed.map(record => record.tab ? `tab ${record.tab.sessionId}` : `window ${record.window.sessionId}`), ['tab 2', 'window 1', 'tab 0']);
        assert.deepEqual((await sessions.getRecentlyClosed({maxResults: 2})).length, 2);

        // without an id the last closed one comes back; a forgotten one does not
        await sessions.forgetClosedTab(scene.windowId, '2');
        await sessions.forgetClosedWindow('1');
        assert.equal((await sessions.restore()).tab.index, 1);
        await profile.settled();
        assert.deepEqual(await sessions.getRecentlyClosed(), []);

        // a tab closed before its first page loaded: what the store keeps of it is not measured
        const early = await browser.tabs.create({url: 'https://example.com/early'});

        await browser.tabs.remove(early.id);
        throwsNotModeled(profile, () => sessions.getRecentlyClosed(), /before its first page loaded/);
        throwsNotModeled(profile, () => sessions.restore(), /before its first page loaded/);
    });

    test('the page of a tab: a page the test opens, the tab the add-on opened, a page that is gone with its tab; the content script (BEHAVIOR-API.md §4, §5; BEHAVIOR-CREATE-TABS.md §22, §56)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'start'}, {name: 'options', url: '/options/options.html'}, {name: 'web', url: 'https://example.org/page'}]}]});
        const {addon} = profile;
        const background = addon.background();
        const {browser} = background;
        const root = `moz-extension://${addon.uuid}`;
        const born = [];

        browser.tabs.onCreated.addListener(tab => born.push(tab.id));

        // a page opened without a tab gets one: a prop of the scene at the end of the window in focus, with no event
        const manage = addon.open('/manage/manage.html');
        const manageTab = await manage.browser.tabs.getCurrent();

        assert.deepEqual([manageTab.index, manageTab.active, manageTab.url, manageTab.status, born], [3, false, `${root}/manage/manage.html`, 'complete', []]);

        // the page of a tab that is on it already; the background, the popup and the sidebar live in no tab
        const options = addon.open('/options/options.html', {tabId: profile.tab('options')});
        const popup = addon.open('/popup/popup.html');
        const sidebar = addon.open('/popup/popup.html#sidebar');

        assert.equal((await options.browser.tabs.getCurrent()).id, profile.tab('options'));
        assert.deepEqual([await browser.tabs.getCurrent(), await popup.browser.tabs.getCurrent(), await sidebar.browser.tabs.getCurrent()], [undefined, undefined, undefined]);
        assert.throws(() => addon.open('/options/options.html', {tabId: profile.tab('options')}), /has no page of the test yet/);
        assert.throws(() => addon.open('/manage/manage.html', {tabId: profile.tab('options')}), /is not an open tab that is loaded on/);
        assert.throws(() => addon.open('/popup/popup.html', {tabId: profile.tab('start')}), /does not live in a tab/);
        assert.throws(() => addon.open('/popup/popup.html'), /The popup of the window \d+ is open already/);
        assert.throws(() => addon.open('/options/options.html', {tab: 1}), /Unknown key "tab"/);

        // a tab the add-on created on a page of its own gets the page from the test once it is loaded
        const created = await browser.tabs.create({url: '/manage/manage.html#created', active: false});

        assert.throws(() => addon.open('/manage/manage.html#created', {tabId: created.id}), /is not an open tab that is loaded on/);
        await profile.settled();

        const createdPage = addon.open('/manage/manage.html#created', {tabId: created.id});

        // a message to a tab goes to the page it is on (R20.07)
        createdPage.browser.runtime.onMessage.addListener(message => Promise.resolve(`the page heard ${message.text}`));

        assert.equal(await browser.tabs.sendMessage(created.id, {text: 'hello'}), 'the page heard hello');
        await assert.rejects(browser.tabs.sendMessage(profile.tab('start'), {}), {message: NO_RECEIVER});

        // the page is gone with its tab, and when its tab goes to another address
        await browser.tabs.remove(profile.tab('options'));
        await browser.tabs.update(manageTab.id, {url: 'https://example.com/'});

        assert.deepEqual([options.closed, manage.closed], [true, false]);

        await profile.settled();

        assert.equal(manage.closed, true);

        // the content script of a web page: its names by the schemas, only of "content" (§4), its page, its sender (§56)
        const script = addon.contentScript(profile.tab('web'));
        const senders = [];

        assert.deepEqual(
            [typeof script.browser.menus.getTargetElement, script.browser.menus.create, script.browser.storage.session, script.browser.tabs, script.browser.runtime.id],
            ['function', undefined, undefined, undefined, ADDON_ID],
        );
        assert.deepEqual([script.view, script.location.href, script.location.origin], ['content', 'https://example.org/page', 'https://example.org']);

        browser.runtime.onMessage.addListener((message, sender) => {
            senders.push(sender);
        });
        await script.browser.runtime.sendMessage({});

        assert.deepEqual(senders, [{
            id: ADDON_ID,
            url: 'https://example.org/page',
            origin: 'https://example.org',
            envType: 'content_child',
            tab: await browser.tabs.get(profile.tab('web')),
            frameId: 0,
            windowId: manageTab.windowId,
        }]);

        // a message of a page does not come to it, a message to its tab does; its localStorage is the one of its page
        script.browser.runtime.onMessage.addListener(message => Promise.resolve(`the script heard ${message.text}`));
        script.localStorage.mark = '1';

        assert.equal(await popup.browser.runtime.sendMessage({text: 'from a page'}), 'the page heard from a page');
        assert.equal(await browser.tabs.sendMessage(profile.tab('web'), {text: 'hello'}), 'the script heard hello');
        assert.equal(background.localStorage.mark, undefined);

        // a permission that is granted adds no name to it, and it is gone when its tab goes to another page
        profile.user.grantPermission('bookmarks');
        await browser.tabs.update(profile.tab('web'), {url: 'https://example.org/next'});
        await profile.settled();

        assert.deepEqual([script.browser.bookmarks, typeof browser.bookmarks.getTree, script.closed], [undefined, 'function', true]);
        assert.throws(() => addon.contentScript(profile.tab('start')), {name: 'NotModeledError', message: /not on a web page/});
        assert.throws(() => addon.contentScript(profile.tab('options')), /is not an open tab/);
    });

    test('browserAction and sidebarAction: the values of a tab, their end at a navigation, the window in focus for WINDOW_ID_CURRENT (the Firefox sources, ExtensionActions.sys.mjs)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['c*']]});
        const {profile, browser} = scene;
        const {browserAction, sidebarAction} = browser;
        const [first, second] = scene.windowIds;
        const [a, b, c] = ['a', 'b', 'c'].map(scene.id);
        const titles = () => Promise.all([{}, {windowId: first}, {windowId: second}, {tabId: a}, {tabId: b}, {tabId: c}].map(details => browserAction.getTitle(details)));

        // a tab shows the value of its window until it has one of its own, a window the global one
        await browserAction.setTitle({title: 'of the tab a', tabId: a});
        await browserAction.setTitle({title: 'of the first window', windowId: first});

        assert.deepEqual(await titles(), [EXTENSION_NAME, 'of the first window', EXTENSION_NAME, 'of the tab a', 'of the first window', EXTENSION_NAME]);

        await browserAction.setTitle({title: 'global'});
        await browserAction.setTitle({title: null, windowId: first});

        assert.deepEqual(await titles(), ['global', 'global', 'global', 'of the tab a', 'global', 'global']);

        // WINDOW_ID_CURRENT is the window in focus
        await browserAction.setBadgeText({text: '1', windowId: browser.windows.WINDOW_ID_CURRENT});
        await browser.windows.update(second, {focused: true});

        assert.deepEqual([await browserAction.getBadgeText({windowId: first}), await browserAction.getBadgeText({windowId: browser.windows.WINDOW_ID_CURRENT}), await browserAction.getBadgeText({tabId: b})], ['1', '', '1']);

        // the button is disabled for a tab
        await browserAction.disable(b);

        assert.deepEqual([await browserAction.isEnabled(b), await browserAction.isEnabled({tabId: a}), await browserAction.isEnabled({})], [false, true, true]);

        await browserAction.enable(b);
        await sidebarAction.setTitle({title: 'the sidebar of the tab a', tabId: a});
        await sidebarAction.setPanel({panel: '/manage/manage.html', tabId: a});

        // a tab that goes to another page loses the values the button had for it, and keeps those of the sidebar
        await browser.tabs.update(a, {url: urlOf('next')});

        assert.equal(await browserAction.getTitle({tabId: a}), 'of the tab a', 'until the address of the new page is there');

        await profile.settled();

        assert.deepEqual([await browserAction.getTitle({tabId: a}), await sidebarAction.getTitle({tabId: a}), await sidebarAction.getTitle({tabId: b})], ['global', 'the sidebar of the tab a', EXTENSION_NAME]);
        assert.equal(await sidebarAction.getPanel({tabId: a}), `moz-extension://${profile.addon.uuid}/manage/manage.html`);

        // the values of the tabs and of the windows in the state of the profile
        const {browserAction: buttonValues, sidebarAction: sidebarValues} = profile.snapshot();

        assert.deepEqual(buttonValues, {globals: {title: 'global'}, windows: {[first]: {badgeText: '1'}}, tabs: {[b]: {enabled: true}}});
        assert.deepEqual(sidebarValues.tabs, {[a]: {title: 'the sidebar of the tab a', panel: `moz-extension://${profile.addon.uuid}/manage/manage.html`}});

        await assert.rejects(browserAction.getTitle({tabId: 999}), {message: 'Invalid tab ID: 999', fileName: 'undefined'});
        await assert.rejects(browserAction.enable(999), {message: 'Invalid tab ID: 999'});
        await assert.rejects(sidebarAction.getPanel({windowId: 999}), {message: 'Invalid window ID: 999'});
    });

    test('the button, the commands and the sidebar act in the window in focus: profile.user.clickButton, the tab of commands.onCommand, the commands of the button and of the sidebar, sidebarAction, browserAction.openPopup (the Firefox sources, ext-browserAction.js, ext-sidebarAction.js, ExtensionShortcuts.sys.mjs)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['c*']]});
        const {profile, browser, background} = scene;
        const {browserAction, sidebarAction} = browser;
        const {user} = profile;
        const [first, second] = scene.windowIds;
        const clicks = [];
        const inGesture = run => user.click(background, run);

        browserAction.onClicked.addListener((tab, clickInfo) => {
            clicks.push([tab.id, clickInfo]);
            sidebarAction.toggle().then(() => clicks.push('the sidebar toggled in the listener'));
        });

        // a tab with a popup: the popup opens, no click is told
        const popup = user.clickButton();

        await profile.settled();

        assert.deepEqual([popup.view, popup.location.pathname, (await popup.import('/js/page.js')).NAME, clicks], ['popup', '/popup/popup.html', 'popup', []]);
        assert.equal((await popup.browser.windows.getCurrent()).id, first);
        assert.throws(() => user.clickButton(), {name: 'NotModeledError', message: /while its popup is open/});
        popup.close();

        // a tab without a popup: browserAction.onClicked with the tab and the click, its listeners as handlers of user input
        await browserAction.setPopup({popup: '', tabId: scene.id('a')});

        assert.equal(user.clickButton(), null);
        await profile.settled();

        assert.deepEqual(clicks.splice(0), [[scene.id('a'), {button: 0, modifiers: []}], 'the sidebar toggled in the listener']);
        assert.equal(await sidebarAction.isOpen({windowId: first}), true);

        // where the button is disabled a click does nothing
        await browserAction.disable(scene.id('a'));

        assert.equal(user.clickButton(), null);
        await profile.settled();
        assert.deepEqual(clicks, []);

        // the command of the button opens the popup of the active tab and closes it; the one of the sidebar toggles it
        await browser.tabs.update(scene.id('b'), {active: true});

        const byCommand = user.pressCommand('_execute_browser_action');

        assert.deepEqual([byCommand.view, user.pressCommand('_execute_browser_action'), byCommand.closed], ['popup', null, true]);
        assert.deepEqual([user.pressCommand('_execute_sidebar_action'), await sidebarAction.isOpen({})], [null, false]);

        const sidebar = user.pressCommand('_execute_sidebar_action');

        assert.deepEqual([sidebar.view, (await sidebar.import('/js/page.js')).NAME, await sidebarAction.isOpen({windowId: first}), await sidebarAction.isOpen({windowId: second})], ['sidebar', 'sidebar', true, false]);

        // sidebarAction: a handler of user input, the window in focus
        await assert.rejects(sidebarAction.close(), /sidebarAction\.close may only be called from a user input handler/);
        await inGesture(() => sidebarAction.close());
        await inGesture(() => sidebarAction.close());

        assert.deepEqual([sidebar.closed, await sidebarAction.isOpen({})], [true, false]);

        await browser.windows.update(second, {focused: true});
        await inGesture(() => sidebarAction.open());
        await inGesture(() => sidebarAction.open());

        assert.deepEqual([await sidebarAction.isOpen({windowId: first}), await sidebarAction.isOpen({windowId: second}), await sidebarAction.isOpen({})], [false, true, true]);

        await inGesture(() => sidebarAction.toggle());

        assert.equal(await sidebarAction.isOpen({windowId: second}), false);

        // commands.onCommand carries the active tab of the window in focus
        const commands = [];

        browser.commands.onCommand.addListener((name, tab) => commands.push([name, tab.id]));
        user.pressCommand('add-note');
        await profile.settled();

        assert.deepEqual(commands, [['add-note', scene.id('c')]]);

        // browserAction.openPopup: the window in focus, in a handler of user input
        await assert.rejects(inGesture(() => browserAction.openPopup({windowId: first})), {message: 'Cannot show popup for an inactive window, only for the currently focused window.'});
        await inGesture(() => browserAction.openPopup());

        const opened = profile.addon.contexts.findLast(context => context.view === 'popup');

        assert.deepEqual([opened.closed, (await opened.browser.windows.getCurrent()).id, clicks], [false, second, []]);
        opened.close();

        await browserAction.setPopup({popup: ''});
        await assert.rejects(inGesture(() => browserAction.openPopup()), {message: 'No popup URL is set'});
        await browserAction.disable();
        await assert.rejects(inGesture(() => browserAction.openPopup()), {message: 'Popup is disabled'});
        throwsNotModeled(profile, () => browserAction.openPopup(), /outside a handler of user input/);
    });

    test('the engine: a refusal of a gesture comes at once, a call without a required argument throws the error of the schema, profile.snapshot, an event of a run that ended', async t => {
        const profile = launch(t, {permissions: ['bookmarks'], containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const {addon} = profile;
        const background = addon.background();
        const {browser} = background;
        const order = [];

        // the page refuses a call outside a handler of user input itself: no trip, the refusal comes before a timer of 0 ms
        background.setTimeout(() => order.push('the timer of 0 ms'), 0);
        browser.permissions.request({permissions: ['nativeMessaging']}).catch(() => order.push('the refusal'));
        await profile.settled();

        assert.deepEqual(order, ['the refusal', 'the timer of 0 ms']);
        assert.match(profile.calls('permissions.request')[0].error.message, /may only be called from a user input handler/);

        // a call without an argument the schema requires: the error of the schema of Firefox in every model, a gesture or not
        for (const call of [
            () => browser.permissions.request(),
            () => browser.downloads.download(),
            () => browser.downloads.search(),
            () => browser.downloads.erase(),
            () => browser.bookmarks.create(),
            () => browser.bookmarks.update('bookmark0001'),
            () => browser.bookmarks.move('bookmark0001'),
            () => browser.contextualIdentities.update('firefox-container-6'),
            () => browser.alarms.create(),
            () => browser.permissions.contains(),
            () => browser.storage.local.set(),
            () => browser.tabs.get(),
            () => browser.tabs.remove(),
            () => browser.sessions.getTabValue(1),
            () => browser.windows.update(1),
        ]) {
            throwsSchemaError(call, /^Incorrect argument types for [\w.]+\.$/);
        }

        // the callback of an async method gets the answer, and the call gives undefined (ExtensionCommon.sys.mjs,
        // wrapPromise); an address a format cannot parse has the text of Firefox (docs/BEHAVIOR-CREATE-TABS.md §20); the
        // permissions of data collection are not modeled
        const platforms = [];

        assert.equal(browser.runtime.getPlatformInfo(info => platforms.push(info)), undefined);
        await profile.settled();
        assert.deepEqual(platforms, [await browser.runtime.getPlatformInfo()]);
        throwsSchemaError(() => browser.downloads.download({url: 'nonsense'}), 'Type error for parameter options (Error processing url: TypeError: URL constructor: nonsense is not a valid URL) for downloads.download.');
        throwsNotModeled(profile, () => browser.permissions.contains({data_collection: ['healthInfo']}), /data collection/);

        // an optional argument of a tool left out as null takes its default
        assert.equal(profile.calls(null).length, profile.calls().length);

        // two snapshots with nothing done in between are equal, the clock moved or not; a write makes them differ
        const before = profile.snapshot();

        await profile.wait(1000);
        assert.deepEqual(profile.snapshot(), before);
        assert.deepEqual(Object.keys(before), ['windows', 'storage', 'localStorage', 'containerLocalStorage', 'containers', 'bookmarks', 'downloads', 'downloadedFiles', 'browserAction', 'sidebarAction']);
        assert.deepEqual([before.windows.length, before.windows[0].tabs[0].url, before.containers[0].name, before.bookmarks.children.length], [1, 'about:blank', 'Work', 5]);

        await browser.storage.local.set({written: true});

        const after = profile.snapshot();

        assert.notDeepEqual(after, before);
        assert.deepEqual(after.storage, {local: {written: true}, sync: {}, session: {}});

        // an event sent before the add-on reloads goes to the listeners of that run, not to the next background
        const heard = [];

        profile.latency('storage.local.set', 50);
        browser.storage.local.set({late: true});
        browser.runtime.reload();
        await profile.wait(10);

        const next = addon.background();

        next.browser.storage.local.onChanged.addListener(changes => heard.push(Object.keys(changes)));
        await profile.settled();
        await next.browser.storage.local.set({fresh: true});
        await profile.settled();

        assert.deepEqual(heard, [['fresh']]);
        assert.deepEqual(await next.browser.storage.local.get(), {written: true, late: true, fresh: true});
    });

    test('a wrong use of the tools of the profile', async t => {
        const profile = launch(t);

        profile.handle('tabs.getZoom', () => ({}));

        assert.throws(() => profile.handle('tabs.getZoom', () => ({})), /"tabs\.getZoom" already has a model/);
        assert.throws(() => profile.handle('runtime.getURL', () => ''), /"runtime\.getURL" already has a model/);
        assert.throws(() => profile.handle('tabs.onZoomChange', () => {}), /Unknown key "run"/);
        // what the schema of Firefox says of a call is not a key of a model: extension.getViews answers at once
        assert.throws(() => profile.handle('tabs.setZoom', {run: () => [], sync: true}), /Unknown key "sync"/);
        assert.throws(() => profile.handle('extension.getViews', {run: () => [], latency: 5}), /"latency" and "sharedAnswer" are for a method that makes a trip/);
        assert.throws(() => profile.latency('tabs.setZoom', 5), /the method has no model/);
        assert.throws(() => profile.handle('tabs.onHighlighted', {checkFilter() {}}), /"checkFilter" needs "filter"/);
        assert.throws(() => profile.fail('tabs.getZoom', new Error('boom'), {time: 2}), /Unknown key "time"/);
    });

    test('an event without a model, a second background, a context that is closed', t => {
        const profile = launch(t);
        const {addon} = profile;
        const background = addon.background();
        const {browser} = background;

        throwsNotModeled(profile, () => browser.tabs.onZoomChange.addListener(() => {}), /tabs\.onZoomChange/);
        throwsSchemaError(() => browser.runtime.getURL(), 'Incorrect argument types for runtime.getURL.');
        // one "/" at the start of the path is dropped, "./" stays, an address of the add-on comes back as it is (the Firefox
        // sources: ExtensionChild.sys.mjs, getURL)
        assert.deepEqual(['/js/storage.js', './js/storage.js', `moz-extension://${addon.uuid}/js/storage.js`].map(path => browser.runtime.getURL(path)), [
            `moz-extension://${addon.uuid}/js/storage.js`,
            `moz-extension://${addon.uuid}/./js/storage.js`,
            `moz-extension://${addon.uuid}/js/storage.js`,
        ]);
        assert.throws(() => addon.background(), /already open/);
        assert.throws(() => addon.open('/options/option.html'), /no such file/);
        assert.throws(() => background.import('/js/page.js#fresh'), /"specifier" is not a path from the root of the add-on without a fragment/);

        background.close();

        assert.throws(() => background.close(), /is closed/);
        assert.throws(() => browser.runtime.getURL(''), /is closed/);
        assert.throws(() => new background.BroadcastChannel('test'), /is closed/);
    });

    test('tabs.query by a match pattern of the url, a page of an extension too (MDN)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'web', url: 'https://example.org/a', active: true}, {name: 'other', url: 'https://example.com/'}]}]});
        const background = profile.addon.background();
        const {browser} = background;
        const manage = profile.addon.open('/manage/manage.html');
        const idsOf = tabs => tabs.map(tab => tab.id);

        assert.deepEqual(idsOf(await browser.tabs.query({url: 'https://example.org/*'})), [profile.tab('web')]);
        assert.deepEqual(idsOf(await browser.tabs.query({url: ['*://*.example.com/', 'https://example.org/a']})), [profile.tab('web'), profile.tab('other')]);
        assert.deepEqual(idsOf(await browser.tabs.query({url: 'moz-extension://*/manage/manage.html*'})), [manage.tab.id]);
        throwsNotModeled(profile, () => browser.tabs.query({url: 'example.org'}), /match pattern/);
        throwsNotModeled(profile, () => browser.tabs.query({url: '<all_urls>'}), /match pattern <all_urls>/);
    });

    test('a call of browser.* the page left unhandled, and a rejection a listener of an event left, are rejections of the page (the HTML standard)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const reasons = [];

        background.self.addEventListener('unhandledrejection', event => {
            reasons.push(event.reason.message);
            event.preventDefault();
        });
        background.setTimeout(() => void background.browser.tabs.get(2147483647), 10);
        await profile.settled();

        assert.deepEqual(reasons, ['Invalid tab ID: 2147483647']);

        background.browser.storage.onChanged.addListener(() => void Promise.reject(new Error('in a listener')));
        await background.browser.storage.local.set({a: 1});
        await profile.settled();

        assert.deepEqual(reasons, ['Invalid tab ID: 2147483647', 'in a listener']);
        assert.deepEqual(background.uncaught, []);
    });

    test('a listener added again keeps the arguments of its first addListener (the Firefox sources: ExtensionChild.sys.mjs, ProxyAPIImplementation.addListener)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://a.example/'}, {name: 'b', url: 'https://b.example/'}]}]});
        const background = profile.addon.background();
        const changes = [];
        const listener = (tabId, changeInfo) => changes.push(changeInfo);

        background.browser.tabs.onUpdated.addListener(listener, {properties: ['pinned']});
        background.browser.tabs.onUpdated.addListener(listener, {properties: ['mutedInfo']});
        await background.browser.tabs.update(profile.tab('b'), {pinned: true});
        await profile.settled();

        assert.deepEqual(changes, [{pinned: true}]);
    });

    test('a message and a port go to the pages open when they are sent: a page opened later gets neither, the sender finds no receiver', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const got = [];

        const answer = background.browser.runtime.sendMessage({action: 'hello'});
        const port = background.browser.runtime.connect({name: 'late'});
        const page = profile.addon.open('/options/options.html');

        page.browser.runtime.onMessage.addListener(message => void got.push(message));
        page.browser.runtime.onConnect.addListener(connected => void got.push(connected.name));
        port.onDisconnect.addListener(() => got.push(port.error.message));

        await assert.rejects(answer, {message: NO_RECEIVER});
        await profile.settled();

        assert.deepEqual(got, [NO_RECEIVER]);
    });

    test('an async method called with a callback: the call gives undefined, the callback gets the answer with no runtime.lastError (the Firefox sources: ExtensionCommon.sys.mjs, wrapPromise)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://a.example/'}, {name: 'b', url: 'https://b.example/'}]}]});
        const {runtime, tabs} = profile.addon.background().browser;
        const answers = [];

        assert.equal(tabs.query({}, found => answers.push([found.length, runtime.lastError])), undefined);
        await profile.settled();

        assert.deepEqual(answers, [[2, null]]);
    });

    test('the schema does not see a property of an argument that is a getter, and a Proxy argument is not modeled (Schemas.sys.mjs, ObjectType.extractProperties; ChromeUtils.shallowClone)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://a.example/'}, {name: 'b', url: 'https://b.example/'}]}]});
        const {browser} = profile.addon.background();

        assert.equal((await browser.tabs.query({get active() { return true; }})).length, 2);
        throwsNotModeled(profile, () => browser.tabs.query(new Proxy({}, {})), /Proxy/);
    });

    test('an argument a structured clone cannot copy is not modeled, and profile.calls keeps the arguments as they were passed, a method that answers at once too', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const properties = {id: 'x', title: 'X', contexts: ['tab']};
        const refused = {active: 'yes'};
        let reads = 0;

        browser.menus.create(properties);
        properties.title = 'changed by the page later';

        assert.equal(profile.calls('menus.create')[0].args[0].title, 'X');

        // a call the schema refuses is kept as it was passed too; a getter is kept, the record does not read it
        assert.throws(() => browser.tabs.query(refused), /^Error: Type error for parameter queryInfo/);
        refused.active = 'changed by the page later';
        await browser.tabs.query({get active() { return Boolean(++reads); }});

        assert.equal(profile.calls('tabs.query')[0].args[0].active, 'yes');
        assert.equal(reads, 0);

        // the page of menus takes onclick off before the call leaves (child-ext-menus.js), another API is refused by the clone
        throwsNotModeled(profile, () => browser.menus.update('x', {onclick() {}}), /structured clone/);
    });

    test('the listeners of one end of a port get one object of a message (the Firefox sources: ExtensionChild.sys.mjs, Port.recvPortMessage)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const seen = [];

        background.browser.runtime.onConnect.addListener(port => {
            port.onMessage.addListener(message => void (message.touched = 'L1'));
            port.onMessage.addListener(message => void seen.push(message.touched));
        });
        await profile.settled();
        page.browser.runtime.connect({name: 'p'}).postMessage({a: 1});
        await profile.settled();

        assert.deepEqual(seen, ['L1']);
    });

    test('a content script does not hear storage.onChanged of the session area (the Firefox sources: parent/ext-storage.js, onChanged)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'w', url: 'https://example.com/'}]}]});
        const background = profile.addon.background();
        const contentScript = profile.addon.contentScript(profile.tab('w'));
        const areas = [];

        contentScript.browser.storage.onChanged.addListener((changes, area) => areas.push(area));
        await background.browser.storage.session.set({s: 1});
        await background.browser.storage.local.set({l: 1});
        await profile.settled();

        assert.deepEqual(areas, ['local']);
    });

    test('a tab the user closes leaves the strip at once when its close is not animated: a pinned tab, vertical tabs, a fourth tab closed at once (the Firefox sources: Tabbrowser.sys.mjs, removeTab)', async t => {
        const profile = launch(t, {
            windows: [
                {tabs: ['p', 'a', 'b', 'c', 'd', 'e'].map((name, index) => ({name, url: `https://${name}.example/`, pinned: index === 0}))},
            ],
        });
        const background = profile.addon.background();
        const listed = [];
        const idsOf = names => names.map(profile.tab);

        background.browser.tabs.onRemoved.addListener(async () => listed.push((await background.browser.tabs.query({})).map(tab => tab.id)));
        profile.user.closeTab(profile.tab('p'));
        await profile.settled();

        assert.deepEqual(listed.splice(0), [idsOf(['a', 'b', 'c', 'd', 'e'])]);

        // three closes play their animations, the fourth does not
        ['b', 'c', 'd', 'e'].forEach(name => profile.user.closeTab(profile.tab(name)));
        await profile.settled();

        assert.deepEqual(listed.splice(0).at(-1), idsOf(['a', 'b', 'c', 'd']));
    });

    test('under vertical tabs a tab the user closes leaves the strip at once, and the last tab of a group so closed is not modeled (the Firefox sources: Tabbrowser.sys.mjs, removeTab)', async t => {
        const profile = launch(t, {
            browserSettings: {verticalTabs: true},
            windows: [{tabs: [{name: 'a', url: 'https://a.example/'}, {name: 'b', url: 'https://b.example/'}, {name: 'g', url: 'https://g.example/', group: 'work'}]}],
        });
        const background = profile.addon.background();
        const listed = [];

        background.browser.tabs.onRemoved.addListener(async () => listed.push((await background.browser.tabs.query({})).map(tab => tab.id)));
        profile.user.closeTab(profile.tab('b'));
        await profile.settled();

        assert.deepEqual(listed, [[profile.tab('a'), profile.tab('g')]]);
        assert.throws(() => profile.user.closeTab(profile.tab('g')), {name: 'NotModeledError', message: /last tab of a native group/});
        assert.throws(() => profile.user.deleteGroup(profile.tabGroup('work')), {name: 'NotModeledError', message: /no animation of the close/});
    });

    test('profile.user.moveTab drops a tab neither at the place of a tab that leaves the strip nor next to one; windows.create with no address is not modeled', async t => {
        const profile = launch(t, {windows: [{tabs: ['a', 'b', 'c', 'd'].map(name => ({name, url: `https://${name}.example/`}))}]});
        const {browser} = profile.addon.background();

        profile.user.closeTab(profile.tab('c'));

        assert.throws(() => profile.user.moveTab(profile.tab('a'), 2), /the index of a tab it shows/);
        assert.throws(() => profile.user.moveTab(profile.tab('a'), 3), {name: 'NotModeledError', message: /next to a tab that leaves the strip/});
        throwsNotModeled(profile, () => browser.windows.create({url: []}), /empty list of addresses/);
    });

    test('a group of a window that came back is made anew: younger than a group made before the window came back (tellMembership; tabgroup.mjs)', async t => {
        const profile = launch(t, {
            windows: [
                {tabs: [{name: 'x', url: 'https://x.example/'}, {name: 'b1', url: 'https://b.example/'}]},
                {tabs: [{name: 'w', url: 'https://w.example/'}, {name: 'a1', url: 'https://a.example/', group: 'A'}], groups: {A: {title: 'made first'}}},
            ],
        });
        const {browser} = profile.addon.background();
        const removed = [];

        await browser.windows.remove((await browser.tabs.get(profile.tab('w'))).windowId);
        await profile.settled();
        await browser.tabGroups.update(await browser.tabs.group({tabIds: [profile.tab('b1')]}), {title: 'made second'});

        const windowId = profile.user.restoreClosedWindow();

        await profile.settled();

        const restored = (await browser.tabs.query({windowId})).find(tab => tab.groupId !== -1);

        browser.tabGroups.onRemoved.addListener(group => removed.push(group.title));
        await browser.tabs.ungroup([restored.id, profile.tab('b1')]);

        assert.deepEqual(removed, ['made second', 'made first']);
    });

    test('a shortcut key is checked by the schema as Firefox checks it, F13-F19 only for a key the user sets (the Firefox sources: Schemas.sys.mjs, manifestShortcutKey; ShortcutUtils.sys.mjs, validate)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const keys = [];

        // a prop of the test: the schema checks the call before its model
        profile.handle('commands.update', (call, {shortcut}) => void keys.push(shortcut));

        for (const shortcut of ['Shift+Q', 'Ctrl+Ctrl+Q', 'Alt+Shift+Ctrl+Q', 'Win+Q', 'Ctrl+?']) {
            throwsSchemaError(() => browser.commands.update({name: 'open-manage', shortcut}), `Type error for parameter detail (Error processing shortcut: Error: Value "${shortcut}" must consist of either a combination of one or two modifiers, including a mandatory primary modifier and a key, separated by '+', or a media key. For details see: https://developer.mozilla.org/en-US/Add-ons/WebExtensions/manifest.json/commands#Key_combinations) for commands.update.`);
        }

        for (const shortcut of ['Ctrl+Shift+Q', 'Alt+Comma', 'F13', 'MediaPlayPause', '']) {
            await browser.commands.update({name: 'open-manage', shortcut});
        }

        assert.deepEqual(keys, ['Ctrl+Shift+Q', 'Alt+Comma', 'F13', 'MediaPlayPause', '']);
    });

    test('profile.user.renameGroup types a name with an emoji whole (docs/BEHAVIOR-TABGROUPS.md §15)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'x', url: 'https://x.example/'}, {name: 'a', url: 'https://a.example/', group: 'work'}], groups: {work: {title: 'old'}}}]});
        const {browser} = profile.addon.background();
        const titles = [];

        browser.tabGroups.onUpdated.addListener(group => titles.push(group.title));
        profile.user.renameGroup(profile.tabGroup('work'), 'W😀');
        await profile.settled();

        assert.deepEqual(titles, ['W', 'W😀']);
        assert.equal((await browser.tabGroups.get(profile.tabGroup('work'))).title, 'W😀');
    });
});

describe('Contexts and their globals', () => {
    test('an import with attributes, a JSON module, is not modeled: the import of the module that makes it rejects with NotModeledError (README, Contexts)', async t => {
        const profile = launch(t);
        const before = profile.notModeled.length;
        const loading = profile.addon.background().import('/js/imports-json.js');

        await rejectsNotModeled(profile, loading, /^"import" is not modeled: "\/data\/data\.json" with \{type: 'json'\}/, before);
    });

    // what the call throws, undefined when it throws nothing: for an error whose text is too long to print
    function thrownBy(call) {
        try {
            call();
        } catch (error) {
            return error;
        }

        return undefined;
    }

    // a value of browser by its path, 'runtime.PlatformOs.MAC'
    const valueAt = (browser, path) => path.split('.').reduce((object, key) => object?.[key], browser);

    // the names of browser of a context: every namespace and every key of it, 'tabs.hide'
    const namesOf = browser => Object.keys(browser).flatMap(namespace => [namespace, ...Object.keys(browser[namespace] ?? {}).map(key => `${namespace}.${key}`)]).sort();

    test('self.reportError is an error event of the window and an entry of uncaught, and the listener goes on (BEHAVIOR-LISTENERS.md §1, §2)', async () => {
        const {profile, end} = launchEndedByHand();
        const background = profile.addon.background();
        const {browser} = background;
        const reported = new Error('L1 reportError');
        const prevented = new Error('reported later');
        const log = [];
        const seen = [];

        browser.tabs.onCreated.addListener(() => {
            background.self.reportError(reported);
            log.push('after');
        });
        browser.tabs.onCreated.addListener(() => log.push('L2'));

        // no error listener of the window: the error is one nobody handled, and the listeners go on
        await browser.tabs.create({});
        await profile.settled();

        assert.deepEqual(log, ['after', 'L2']);
        assert.deepEqual(background.uncaught, [reported]);
        assert.equal(background.uncaught[0], reported);

        // a listener of the window that prevents the event: the event carries the object itself and its message
        background.self.addEventListener('error', event => {
            seen.push([event.error, event.message]);
            event.preventDefault();
        });
        background.setTimeout(() => background.self.reportError(prevented), 0);
        await profile.settled();

        assert.deepEqual(seen, [[prevented, 'Error: reported later']]);
        assert.equal(seen[0][0], prevented);
        assert.deepEqual(background.uncaught, [reported]);
        assert.throws(end, failure => failure instanceof AggregateError && failure.errors[0] === reported);
    });

    test('location of every kind of page is the address it was opened at, the query and the fragment included (README "Contexts"; BEHAVIOR-API.md §5)', t => {
        const profile = launch(t);
        const {origin} = profile.addon;
        const background = profile.addon.background();
        const manifest = background.browser.runtime.getManifest();
        const manage = profile.addon.open('/manage/manage.html?tab=page#about');
        const options = profile.addon.open('/options/options.html');
        const popup = profile.addon.open('/popup/popup.html');
        const sidebar = profile.addon.open('/popup/popup.html#sidebar');
        const parts = ({location}) => [location.href, location.origin, location.pathname, location.search, location.hash];

        assert.equal(origin, `moz-extension://${profile.addon.uuid}`);
        assert.deepEqual(parts(manage), [`${origin}/manage/manage.html?tab=page#about`, origin, '/manage/manage.html', '?tab=page', '#about']);
        assert.equal(options.location.href, manifest.options_ui.page);
        assert.equal(sidebar.location.href, manifest.sidebar_action.default_panel);
        assert.equal(sidebar.location.hash, '#sidebar');
        assert.equal(popup.location.href, manifest.browser_action.default_popup);
        assert.equal(background.location.href, `${origin}/_generated_background_page.html`);
    });

    test('navigator.platform follows the platform of launch, as runtime.getPlatformInfo does (README "launch"; MDN, Navigator.platform)', async t => {
        for (const [options, os, platform] of [[{}, 'win', 'Win32'], [{platform: 'mac'}, 'mac', 'MacIntel'], [{platform: 'linux'}, 'linux', 'Linux x86_64']]) {
            const background = launch(t, options).addon.background();

            assert.equal((await background.browser.runtime.getPlatformInfo()).os, os);
            assert.equal(background.navigator.platform, platform, os);
        }
    });

    test('runtime.getBrowserInfo by default and with the browser key of launch, the same for a page (README "launch"; MDN; the Firefox sources: parent-ext-runtime.js)', async t => {
        const plain = launch(t);
        const newer = launch(t, {browser: {version: '161.0'}});
        const known = ({name, vendor, version}) => ({name, vendor, version});
        const info = await plain.addon.background().browser.runtime.getBrowserInfo();
        const ofPage = await plain.addon.open('/options/options.html').browser.runtime.getBrowserInfo();

        assert.deepEqual(known(info), {name: 'Firefox', vendor: 'Mozilla', version: '160.0'});
        assert.deepEqual(known(await newer.addon.background().browser.runtime.getBrowserInfo()), {name: 'Firefox', vendor: 'Mozilla', version: '161.0'});
        assert.deepEqual(ofPage, info);
        // the Firefox sources: ext-runtime.js, getBrowserInfo
        assert.equal(typeof info.buildID, 'string');
    });

    test('fetch reads a file of the add-on by a path from the root, a whole address, a query and a relative address, and the clock stands while the body is read (README "Contexts", "The time"; the Fetch standard)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const order = [];

        for (const [context, address] of [
            [background, '/data/data.json'],
            [background, background.browser.runtime.getURL('data/data.json')],
            [background, '/data/data.json?nocache'],
            [page, '../data/data.json'],
        ]) {
            const response = await context.fetch(address);

            assert.deepEqual([response.ok, response.status], [true, 200], address);

            context.setTimeout(() => order.push(`the timer, ${address}`), 0);
            assert.deepEqual(await response.json(), {a: 1}, address);
            order.push(`the body, ${address}`);
            await profile.settled();
        }

        assert.deepEqual(order, [
            'the body, /data/data.json',
            'the timer, /data/data.json',
            `the body, ${profile.addon.origin}/data/data.json`,
            `the timer, ${profile.addon.origin}/data/data.json`,
            'the body, /data/data.json?nocache',
            'the timer, /data/data.json?nocache',
            'the body, ../data/data.json',
            'the timer, ../data/data.json',
        ]);

        // a file the add-on has not is not modeled, and the error names the path
        const recorded = profile.notModeled.length;

        await rejectsNotModeled(profile, background.fetch('/no/such.json'), /\/no\/such\.json is not a file of the add-on/, recorded);
    });

    test('import.meta.url carries the query as it is written, and another order of the query is another instance (README "Contexts")', async t => {
        const background = launch(t).addon.background();

        const reversed = await background.import('/js/meta.js?b=2&a=1');
        const ordered = await background.import('/js/meta.js?a=1&b=2');
        const bare = await background.import('/js/meta.js');

        assert.deepEqual([reversed.url, ordered.url, bare.url].map(url => new URL(url).search), ['?b=2&a=1', '?a=1&b=2', '']);
        assert.deepEqual([reversed.url, ordered.url, bare.url].map(url => new URL(url).pathname.endsWith('/js/meta.js')), [true, true, true]);
        assert.notEqual(reversed.made, ordered.made);
        assert.notEqual(ordered.made, bare.made);
        assert.notEqual(reversed.made, bare.made);
    });

    test('a module that declares a name of CONTEXT_NAMES at its top level does not load and names it; inside a function it loads (README "What differs from the browser")', async t => {
        const background = launch(t).addon.background();

        await assert.rejects(background.import('/js/shadows-api.js'), {message: /(?<![\w-])browser(?![\w-])/});
        await assert.rejects(background.import('/js/shadows-address.js'), {message: /(?<![\w-])location(?![\w-])/});
        assert.equal((await background.import('/js/inner-shadow.js')).inner(), 'inner');
        assert.equal(typeof (await background.import('/js/meta.js')).url, 'string');
    });

    test('context.close() leaves the tab of the page in the strip, with no event (README "Contexts")', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', active: true}, {name: 'o', url: '/options/options.html'}]}]});
        const background = profile.addon.background();
        const {browser} = background;
        const heard = [];

        browser.tabs.onRemoved.addListener(tabId => heard.push(`tabs.onRemoved ${tabId}`));
        browser.windows.onRemoved.addListener(windowId => heard.push(`windows.onRemoved ${windowId}`));

        const page = profile.addon.open('/options/options.html', {tabId: profile.tab('o')});

        page.close();
        await profile.settled();

        const tab = await browser.tabs.get(profile.tab('o'));

        assert.deepEqual(heard, []);
        assert.deepEqual([tab.id, tab.index, tab.url], [profile.tab('o'), 1, `${profile.addon.origin}/options/options.html`]);
        assert.deepEqual((await browser.tabs.query({})).map(each => each.id), [profile.tab('a'), profile.tab('o')]);
        assert.equal(page.closed, true);
    });

    test('profile.addon.contexts: the order of opening, the closed ones too, and only the pages the test or the browser opened (README "Contexts", "Windows and tabs")', async t => {
        const profile = launch(t);
        const {addon} = profile;
        const background = addon.background();
        const page = addon.open('/options/options.html');

        page.close();

        const popup = profile.user.clickButton();

        await background.browser.tabs.create({url: '/manage/manage.html', active: false});
        await profile.settled();

        assert.equal(addon.contexts.length, 3);
        assert.equal(addon.contexts[0], background);
        assert.equal(addon.contexts[1], page);
        assert.equal(addon.contexts[2], popup);
        assert.equal(addon.contexts[1].closed, true);
    });

    test('a page of the add-on in a tab of a container has a localStorage and a BroadcastChannel of its own, shares the storages and the messages, and gets null from runtime.getBackgroundPage (BEHAVIOR-CREATE-TABS.md §19)', async t => {
        const profile = launch(t, {
            containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}],
            windows: [{tabs: [{name: 'a', active: true}, {name: 'c', url: '/options/options.html', cookieStoreId: 'firefox-container-6'}]}],
        });
        const background = profile.addon.background();
        const {browser} = background;
        const heard = [];

        background.localStorage.token = 'x';
        await browser.storage.local.set({token: 'x'});
        await browser.storage.session.set({token: 'x'});
        browser.runtime.onMessage.addListener(message => {
            heard.push(`the background: ${message.text}`);
        });

        const page = profile.addon.open('/options/options.html', {tabId: profile.tab('c')});
        const backgroundChannel = new background.BroadcastChannel('t');
        const pageChannel = new page.BroadcastChannel('t');

        backgroundChannel.addEventListener('message', event => heard.push(`the channel of the background: ${event.data}`));
        pageChannel.addEventListener('message', event => heard.push(`the channel of the page: ${event.data}`));

        // the row "other container" of R20.09 and of R20.04, read whole
        page.localStorage.own = '1';

        const readings = {
            'localStorage key of the background': page.localStorage.token,
            'own localStorage key, read by the background': background.localStorage.own,
            'storage.local key': await page.browser.storage.local.get('token'),
            'storage.session key': await page.browser.storage.session.get('token'),
            'runtime.getBackgroundPage()': await page.browser.runtime.getBackgroundPage(),
        };

        pageChannel.postMessage('hello');
        backgroundChannel.postMessage('to the page');
        await page.browser.runtime.sendMessage({text: 'hello'});
        await profile.settled();

        assert.deepEqual({...readings, heard}, {
            'localStorage key of the background': undefined,
            'own localStorage key, read by the background': undefined,
            'storage.local key': {token: 'x'},
            'storage.session key': {token: 'x'},
            'runtime.getBackgroundPage()': null,
            'heard': ['the background: hello'],
        });
    });

    test('the localStorage of a container is in the snapshot, a second page of the container shares it, and it goes with the container (README, Contexts, profile.snapshot(); the Firefox sources: ContextualIdentityService.sys.mjs, remove)', async t => {
        const profile = launch(t, {
            containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}],
            windows: [{tabs: [
                {name: 'a', active: true},
                {name: 'c', url: '/options/options.html', cookieStoreId: 'firefox-container-6'},
                {name: 'd', url: '/manage/manage.html', cookieStoreId: 'firefox-container-6'},
            ]}],
        });
        const {browser} = profile.addon.background();
        const page = profile.addon.open('/options/options.html', {tabId: profile.tab('c')});
        const before = profile.snapshot();

        page.localStorage.own = '1';

        assert.deepEqual([before.containerLocalStorage, profile.snapshot().containerLocalStorage, profile.snapshot().localStorage], [{}, {'firefox-container-6': {own: '1'}}, {}]);
        assert.equal(profile.addon.open('/manage/manage.html', {tabId: profile.tab('d')}).localStorage.own, '1');

        await browser.contextualIdentities.remove('firefox-container-6');

        assert.deepEqual([page.localStorage.own, profile.snapshot().containerLocalStorage], [undefined, {}]);
    });

    test('a global one module sets on self is seen by the modules evaluated after it, in that context only (BEHAVIOR-LISTENERS.md §15)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        await background.import('/js/order.js');

        const early = await background.import('/js/probe.js?early');
        const first = await background.import('/js/probe.js?1');
        const second = await background.import('/js/probe.js?2');

        assert.deepEqual([early.seen, first.seen, second.seen, background.self.marker], [undefined, 'set', 'set', 'set']);
        assert.equal((await page.import('/js/probe.js?1')).seen, undefined);
    });

    test('a malformed value of a key of launch throws at launch and names the key, or the permission that is not an optional one (README "launch(t, options)")', t => {
        const NOT_OPTIONAL = /is not an optional permission of the add-on/;
        const cases = [
            ['time', '2026-11-01'],
            ['platform', 'android'],
            ['locale', 5],
            ['permissions', ['tabs'], NOT_OPTIONAL],
            ['permissions', ['history'], NOT_OPTIONAL],
            ['localStorage', {a: 1}],
            ['storage', {managed: {a: 1}}],
            ['extensions', [{name: 'no id'}]],
            ['temporary', 'yes'],
            ['browser', {name: 5}],
        ];
        const label = ([key, value]) => `${key}: ${JSON.stringify(value)}`;
        const outcomes = cases.map(([key, value, cause = new RegExp(`"${key}"`)]) => {
            const error = thrownBy(() => launch(t, {[key]: value}));

            return error === undefined ? 'no throw' : cause.test(error.message) ? 'names the cause' : `throws: ${error.message}`;
        });

        assert.deepEqual(Object.fromEntries(cases.map((entry, index) => [label(entry), outcomes[index]])), Object.fromEntries(cases.map(entry => [label(entry), 'names the cause'])));
    });

    test('the default time is 2026-11-01 12:00 UTC, for the profile and for every context (README "launch", "The time")', t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const start = Date.UTC(2026, 10, 1, 12);

        assert.deepEqual([profile.time, background.Date.now(), new page.Date().toISOString()], [start, start, '2026-11-01T12:00:00.000Z']);
    });

    test('a new timer of a closed context throws (README "Contexts")', t => {
        const page = launch(t).addon.open('/options/options.html');

        page.close();

        assert.throws(() => page.setTimeout(() => {}, 0), /is closed/);
        assert.throws(() => page.setInterval(() => {}, 10), /is closed/);
    });

    test('the window of a page gets unload once by every way its page ends (README "Contexts"; "Windows and tabs", tabs.discard)', async t => {
        const manage = number => ({name: `m${number}`, url: `/manage/manage.html#${number}`});
        const profile = launch(t, {
            windows: [
                {tabs: [{name: 'a', active: true}, ...[1, 2, 3, 4, 5].map(manage)]},
                {tabs: [{name: 'b', active: true}, manage(6)]},
            ],
        });
        const {browser} = profile.addon.background();
        const [, second] = windowIdsOf(profile);
        const ends = ['close', 'tabs.remove', 'navigation', 'tabs.discard', 'closeTab', 'windows.remove'];
        const pages = ends.map((end, index) => profile.addon.open(`/manage/manage.html#${index + 1}`, {tabId: profile.tab(`m${index + 1}`)}));
        const unloaded = [];

        pages.forEach((page, index) => page.self.addEventListener('unload', () => unloaded.push(ends[index])));

        pages[0].close();
        await browser.tabs.remove(profile.tab('m2'));
        await browser.tabs.update(profile.tab('m3'), {url: 'https://example.com/'});
        await browser.tabs.discard(profile.tab('m4'));
        profile.user.closeTab(profile.tab('m5'));
        await browser.windows.remove(second);
        await profile.settled();

        assert.deepEqual(unloaded.toSorted(), ends.toSorted());
        assert.deepEqual(pages.map(page => page.closed), ends.map(() => true));
    });

    test('the popup and the sidebar end with their window (README "Contexts")', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a'}]}, {tabs: [{name: 'b'}]}]});
        const {browser} = profile.addon.background();
        const [first, second] = windowIdsOf(profile);
        const unloaded = [];

        await browser.windows.update(second, {focused: true});

        const popup = profile.addon.open('/popup/popup.html');
        const sidebar = profile.addon.open('/popup/popup.html#sidebar');

        popup.self.addEventListener('unload', () => unloaded.push('popup'));
        sidebar.self.addEventListener('unload', () => unloaded.push('sidebar'));

        assert.equal((await popup.browser.windows.getCurrent()).id, second);

        await browser.windows.update(first, {focused: true});
        await browser.windows.remove(second);
        await profile.settled();

        assert.deepEqual([popup.closed, sidebar.closed, unloaded.toSorted()], [true, true, ['popup', 'sidebar']]);

        const next = profile.addon.open('/popup/popup.html');

        assert.equal((await next.browser.windows.getCurrent()).id, first);
    });

    test('one popup and one sidebar per window, in the window in focus (README "Contexts")', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a'}]}, {tabs: [{name: 'b'}]}]});
        const {browser} = profile.addon.background();
        const [, second] = windowIdsOf(profile);

        const firstSidebar = profile.addon.open('/popup/popup.html#sidebar');

        assert.throws(() => profile.addon.open('/popup/popup.html#sidebar'), /The sidebar of the window \d+ is open already/);

        const firstPopup = profile.addon.open('/popup/popup.html');

        await browser.windows.update(second, {focused: true});

        const secondPopup = profile.addon.open('/popup/popup.html');
        const secondSidebar = profile.addon.open('/popup/popup.html#sidebar');

        assert.deepEqual([(await secondPopup.browser.windows.getCurrent()).id, (await secondSidebar.browser.windows.getCurrent()).id], [second, second]);
        assert.deepEqual([firstPopup.closed, firstSidebar.closed], [false, false]);
    });

    test('a page opened without tabId gets its tab at the end of the normal window in focus, the second one, inactive and with no event (README "Contexts")', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a'}, {name: 'b'}]}, {tabs: [{name: 'c'}, {name: 'd'}]}]});
        const {browser} = profile.addon.background();
        const [, second] = windowIdsOf(profile);
        const heard = [];

        await browser.windows.update(second, {focused: true});
        await profile.settled();

        for (const event of ['tabs.onCreated', 'tabs.onActivated', 'tabs.onUpdated', 'tabs.onMoved', 'windows.onFocusChanged']) {
            const [namespace, key] = event.split('.');

            browser[namespace][key].addListener(() => heard.push(event));
        }

        const page = profile.addon.open('/manage/manage.html');

        await profile.settled();

        const tab = await page.browser.tabs.getCurrent();

        assert.deepEqual([tab.windowId, tab.index, tab.active], [second, 2, false]);
        assert.deepEqual(heard, []);
        assert.equal((await browser.tabs.query({windowId: second})).at(-1).id, tab.id);
    });

    test('tabId of a discarded tab on the page is refused, a hidden tab on the page gets it (README "Contexts")', async t => {
        const profile = launch(t, {
            windows: [{
                tabs: [
                    {name: 'a', active: true},
                    {name: 'd', url: '/options/options.html', discarded: true},
                    {name: 'h', url: '/options/options.html', hidden: true},
                ],
            }],
        });

        assert.throws(() => profile.addon.open('/options/options.html', {tabId: profile.tab('d')}), /is not an open tab that is loaded on/);

        const hidden = profile.addon.open('/options/options.html', {tabId: profile.tab('h')});
        const tab = await hidden.browser.tabs.getCurrent();

        assert.deepEqual([tab.id, tab.hidden], [profile.tab('h'), true]);
    });

    test('while the add-on is off, open() and contentScript() throw; after the enable a page opens (README "A reload, a disable, a restart")', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'w', url: 'https://example.org/'}]}]});
        const {addon} = profile;

        await addon.disable();

        assert.throws(() => addon.open('/options/options.html'), /the add-on is disabled/);
        assert.throws(() => addon.open('/popup/popup.html'), /the add-on is disabled/);
        assert.throws(() => addon.contentScript(profile.tab('w')), /the add-on is disabled/);

        addon.enable();

        assert.equal(addon.open('/options/options.html').closed, false);
    });

    test('a content script has the names of a content script and nothing else (BEHAVIOR-API.md §4)', t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'web', url: 'https://example.org/'}]}]});
        const {browser} = profile.addon.contentScript(profile.tab('web'));
        const kinds = paths => Object.fromEntries(paths.map(path => [path, typeof valueAt(browser, path)]));
        const storageFunctions = ['clear', 'get', 'getBytesInUse', 'getKeys', 'remove', 'set'];
        const functions = [
            'runtime.connect', 'runtime.getDocumentId', 'runtime.getFrameId', 'runtime.getManifest', 'runtime.getURL', 'runtime.getVersion', 'runtime.sendMessage',
            ...['local', 'managed', 'sync'].flatMap(area => storageFunctions.map(name => `storage.${area}.${name}`)),
            'i18n.detectLanguage', 'i18n.getAcceptLanguages', 'i18n.getMessage', 'i18n.getPreferredSystemLanguages', 'i18n.getUILanguage',
            'extension.getURL',
            'menus.getTargetElement',
            'test.assertDeepEq', 'test.assertEq', 'test.assertFalse', 'test.assertRejects', 'test.assertThrows', 'test.assertTrue', 'test.fail', 'test.log',
            'test.notifyFail', 'test.notifyPass', 'test.runTests', 'test.sendMessage', 'test.succeed', 'test.withHandlingUserInput',
        ];
        const events = ['runtime.onConnect', 'runtime.onMessage', 'storage.onChanged', 'storage.local.onChanged', 'storage.managed.onChanged', 'storage.sync.onChanged', 'test.onMessage'];
        const absent = [
            'runtime.reload', 'runtime.getBrowserInfo', 'runtime.getPlatformInfo', 'runtime.getBackgroundPage', 'runtime.openOptionsPage', 'runtime.onInstalled',
            'runtime.onMessageExternal', 'runtime.onStartup', 'runtime.getContexts', 'runtime.setUninstallURL', 'runtime.connectNative', 'runtime.sendNativeMessage',
            'runtime.onConnectExternal', 'runtime.onSuspend', 'runtime.onSuspendCanceled', 'runtime.onUpdateAvailable', 'runtime.onPerformanceWarning',
            'extension.getBackgroundPage', 'extension.getViews', 'extension.isAllowedFileSchemeAccess', 'extension.isAllowedIncognitoAccess', 'extension.ViewType',
            'storage.session', 'menus.create', 'tabs', 'windows', 'permissions', 'alarms', 'notifications',
        ];

        assert.deepEqual(Object.keys(browser).sort(), ['extension', 'i18n', 'menus', 'runtime', 'storage', 'test']);

        assert.deepEqual(kinds(functions), Object.fromEntries(functions.map(path => [path, 'function'])));
        assert.deepEqual(kinds(events.map(path => `${path}.addListener`)), Object.fromEntries(events.map(path => [`${path}.addListener`, 'function'])));
        assert.deepEqual(kinds(absent), Object.fromEntries(absent.map(path => [path, 'undefined'])));
        assert.deepEqual(
            [browser.extension.inIncognitoContext, browser.extension.lastError, browser.runtime.lastError, browser.runtime.id, browser.runtime.PlatformOs.MAC],
            [false, null, null, ADDON_ID, 'mac'],
        );
    });

    test('a content script ends with its tab, and its port tells the sender of a content script (README "Contexts"; BEHAVIOR-CREATE-TABS.md §56)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', active: true}, ...[1, 2, 3].map(number => ({name: `w${number}`, url: `https://example.org/${number}`}))]}]});
        const {browser} = profile.addon.background();
        const scripts = [1, 2, 3].map(number => profile.addon.contentScript(profile.tab(`w${number}`)));
        const senders = [];
        const disconnected = [];

        browser.runtime.onConnect.addListener(port => {
            senders.push(port.sender);
            port.onDisconnect.addListener(() => disconnected.push(port.name));
        });
        scripts[0].browser.runtime.connect({name: 'cs'});
        await profile.settled();

        const tab = await browser.tabs.get(profile.tab('w1'));

        assert.deepEqual(senders, [{
            id: ADDON_ID,
            url: 'https://example.org/1',
            origin: 'https://example.org',
            envType: 'content_child',
            tab,
            frameId: 0,
            windowId: tab.windowId,
        }]);

        await browser.tabs.remove(profile.tab('w1'));
        await browser.tabs.discard(profile.tab('w2'));
        profile.user.closeTab(profile.tab('w3'));
        await profile.settled();

        assert.deepEqual(disconnected, ['cs']);
        assert.deepEqual(scripts.map(script => script.closed), [true, true, true]);
    });

    test('an error and an unhandledrejection listener that do not prevent the event leave the error in uncaught (README "Contexts", context.uncaught)', async () => {
        const {profile, end} = launchEndedByHand();
        const background = profile.addon.background();
        const thrown = new Error('a timer throws');
        const rejected = new Error('nobody waits for it');
        const seen = [];

        background.self.addEventListener('error', event => seen.push(event.error));
        background.self.addEventListener('unhandledrejection', event => seen.push(event.reason));
        background.setTimeout(() => {
            throw thrown;
        }, 0);
        background.setTimeout(() => void Promise.reject(rejected), 10);
        await profile.settled();

        assert.deepEqual(seen, [thrown, rejected]);
        assert.deepEqual([seen[0] === thrown, seen[1] === rejected], [true, true]);
        assert.deepEqual(background.uncaught, [thrown, rejected]);
        assert.throws(end, failure => failure instanceof AggregateError && failure.errors.includes(thrown) && failure.errors.includes(rejected));
    });

    test('a rejected promise a listener of an event returns is no unhandledrejection (BEHAVIOR-LISTENERS.md §2)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const reasons = [];

        background.self.addEventListener('unhandledrejection', event => {
            reasons.push(event.reason);
            event.preventDefault();
        });
        background.browser.tabs.onCreated.addListener(() => Promise.reject(new Error('returned')));
        await background.browser.tabs.create({});
        await profile.settled();

        assert.deepEqual(reasons, []);
        assert.deepEqual(background.uncaught, []);
    });

    test('the error of a page closed before the end still fails the test (README "Contexts", context.uncaught)', async () => {
        const {profile, end} = launchEndedByHand();
        const page = profile.addon.open('/options/options.html');
        const thrown = new Error('before the close');

        page.setTimeout(() => {
            throw thrown;
        }, 0);
        await profile.settled();
        page.close();

        assert.deepEqual(page.uncaught, [thrown]);
        assert.throws(end, failure => failure instanceof AggregateError && failure.errors.includes(thrown));
    });

    test('a throw in a timer, in a callback of an async method and in a handler of profile.user.click is an error of the context (README "Contexts", context.uncaught)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const thrown = [new Error('in a timer'), new Error('in a callback'), new Error('in a click')];
        const seen = [];

        background.self.addEventListener('error', event => seen.push(event.error));

        background.setTimeout(() => {
            throw thrown[0];
        }, 0);
        await profile.settled();

        assert.equal(background.browser.tabs.query({}, () => {
            throw thrown[1];
        }), undefined);
        await profile.settled();

        const gesture = thrownBy(() => profile.user.click(background, () => {
            throw thrown[2];
        }));

        await profile.settled();

        const messages = errors => errors.map(error => error?.message);

        assert.deepEqual(
            {uncaught: messages(background.uncaught.splice(0)), 'the error event': messages(seen), 'the gesture throws': gesture?.message},
            {uncaught: messages(thrown), 'the error event': messages(thrown), 'the gesture throws': undefined},
        );
    });

    test('after the test closes the background a new one opens with fresh modules, and a message meanwhile has no receiver (README "Contexts", "Messages and ports")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        background.browser.runtime.onMessage.addListener(() => {});

        const before = await background.import('/js/meta.js');

        background.close();

        await assert.rejects(page.browser.runtime.sendMessage({}), {message: NO_RECEIVER});

        const next = profile.addon.background();
        const after = await next.import('/js/meta.js');

        assert.notEqual(next, background);
        assert.equal(next.closed, false);
        assert.notEqual(after.made, before.made);
    });

    test('the uuid of the add-on: its origin, @@extension_id, the same after a reload, a disable and a restart (README "Contexts"; MDN, i18n predefined messages; the Firefox sources: Extension.sys.mjs, UUIDMap)', async t => {
        const profile = launch(t);
        const {addon} = profile;
        const {uuid} = addon;
        const seen = [];
        const read = () => {
            const {browser} = addon.background();

            seen.push([addon.uuid, addon.origin, browser.i18n.getMessage('@@extension_id'), browser.runtime.getURL('')]);
        };

        read();
        await addon.reload();
        read();
        await addon.disable();
        addon.enable();
        read();
        await profile.restart();
        read();

        assert.equal(addon.origin, `moz-extension://${uuid}`);
        assert.deepEqual(seen, [0, 1, 2, 3].map(() => [uuid, `moz-extension://${uuid}`, uuid, `moz-extension://${uuid}/`]));
    });

    test('BroadcastChannel: another channel of the name in the sending context hears, a page that closes right after the post does not (README "Contexts")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = [];
        const sender = new background.BroadcastChannel('t');
        const other = new background.BroadcastChannel('t');
        const ofPage = new page.BroadcastChannel('t');

        sender.addEventListener('message', event => heard.push(`the sender ${event.data}`));
        other.addEventListener('message', event => heard.push(`the other channel of the background ${event.data}`));
        ofPage.addEventListener('message', event => heard.push(`the page ${event.data}`));

        sender.postMessage(1);
        page.close();
        await profile.settled();

        assert.deepEqual(heard, ['the other channel of the background 1']);
    });

    test('a module another module imports is the instance of the context; a module that throws at its load rejects every import (README "Contexts")', async t => {
        const background = launch(t).addon.background();

        const via = await background.import('/js/reexports-meta.js');
        const direct = await background.import('/js/meta.js');

        assert.equal(via.made, direct.made);

        await assert.rejects(background.import('/js/throws-at-load.js'), {message: 'at load'});
        await assert.rejects(background.import('/js/throws-at-load.js'), {message: 'at load'});
        assert.deepEqual(background.uncaught, []);
    });

    test('a page that sends its own tab to another address, or loads again, is not modeled: the tab and the page stay (README, not modeled; BEHAVIOR-CREATE-TABS.md §22)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', active: true}, {name: 'n', url: '/manage/manage.html'}]}]});
        const {browser} = profile.addon.background();
        const tabId = profile.tab('n');
        const page = profile.addon.open('/manage/manage.html', {tabId});
        const changes = [];

        browser.tabs.onUpdated.addListener((updatedId, changeInfo) => updatedId === tabId && changes.push(changeInfo));

        throwsNotModeled(profile, () => page.location.replace('https://example.com/'), /"location\.replace" is not modeled/);
        throwsNotModeled(profile, () => page.location.assign('https://example.com/'), /"location\.assign" is not modeled/);
        throwsNotModeled(profile, () => page.location.reload(), /"location\.reload" is not modeled/);
        throwsNotModeled(profile, () => {
            page.location.href = 'https://example.com/';
        }, /"location\.href" is not modeled/);
        throwsNotModeled(profile, () => {
            page.window.location = 'https://example.com/';
        }, /"location\.href" is not modeled/);
        throwsNotModeled(profile, () => {
            page.self.location.hash = '#part';
        }, /"location\.hash" is not modeled/);
        assert.throws(() => {
            page.location.origin = 'https://example.com';
        }, TypeError);
        await profile.settled();

        assert.deepEqual([(await browser.tabs.get(tabId)).url, String(page.window.location), page.location.hash, page.closed, changes], [`${profile.addon.origin}/manage/manage.html`, `${profile.addon.origin}/manage/manage.html`, '', false, []]);
    });

    test('the timers by the HTML standard: the arguments after the delay, an interval whose handler throws comes again (the HTML standard, timer initialization steps)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const got = [];
        let ticks = 0;

        background.self.addEventListener('error', event => event.preventDefault());
        background.setTimeout((first, second) => got.push(first, second), 10, 'x', 'y');

        const id = background.setInterval(() => {
            ticks++;

            throw new Error('tick');
        }, 1000);

        await profile.wait({seconds: 3});
        background.clearInterval(id);

        assert.deepEqual([got, ticks], [['x', 'y'], 3]);
    });

    test('there is no DOM: a page has no document, and a module that reads it does not load (README "What differs from the browser")', async t => {
        const page = launch(t).addon.open('/options/options.html');

        assert.equal(page.document, undefined);
        await assert.rejects(page.import('/js/dom.js'), {name: 'ReferenceError', message: /document/});
    });

    test('the popup and the sidebar get the names of the background, a granted permission too (BEHAVIOR-API.md §3; README "The names in browser")', t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const background = profile.addon.background();
        const popup = profile.addon.open('/popup/popup.html');
        const sidebar = profile.addon.open('/popup/popup.html#sidebar');

        assert.deepEqual(namesOf(popup.browser), namesOf(background.browser));
        assert.deepEqual(namesOf(sidebar.browser), namesOf(background.browser));
        assert.deepEqual([typeof popup.browser.bookmarks.getTree, typeof sidebar.browser.tabs.hide], ['function', 'function']);
    });

    test('the BroadcastChannel of a content script is the one of its page: it and the channels of the add-on do not hear each other (the HTML standard)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'web', url: 'https://example.org/'}]}]});
        const background = profile.addon.background();
        const script = profile.addon.contentScript(profile.tab('web'));
        const heard = [];
        const ofBackground = new background.BroadcastChannel('t');
        const ofScript = new script.BroadcastChannel('t');

        ofBackground.addEventListener('message', event => heard.push(`the background ${event.data}`));
        ofScript.addEventListener('message', event => heard.push(`the content script ${event.data}`));

        ofScript.postMessage(1);
        ofBackground.postMessage(2);
        await profile.settled();

        assert.deepEqual(heard, []);
    });

});

describe('The clock of a profile', () => {
    // a handler of the test that answers after a few turns of the real event loop of Node: the clock stands while it works
    const realTurns = async count => {
        for (let turn = 0; turn < count; turn++) {
            await new Promise(resolve => setImmediate(resolve));
        }
    };

    // timers of a context at 1..count ms, each a line with the moment it ran at
    function timersAhead(context, profile, log, count = 5) {
        const started = profile.time;

        for (let delay = 1; delay <= count; delay++) {
            context.setTimeout(() => log.push(`timer ${delay} at ${profile.time - started}`), delay);
        }

        return started;
    }

    test('alarms.clearAll resolves undefined, with alarms and without, in the callback form too (the Firefox sources: parent-ext-alarms.js, clearAll returns nothing)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const heard = [];

        browser.alarms.onAlarm.addListener(alarm => heard.push(alarm.name));
        browser.alarms.create('one', {delayInMinutes: 1});
        browser.alarms.create('two', {delayInMinutes: 1});

        assert.equal(await browser.alarms.clearAll(), undefined);
        assert.equal(await browser.alarms.clearAll(), undefined);

        browser.alarms.create('three', {delayInMinutes: 1});

        const viaCallback = await new Promise(resolve => {
            assert.equal(browser.alarms.clearAll(value => resolve({value, lastError: browser.runtime.lastError})), undefined);
        });

        assert.deepEqual(viaCallback, {value: undefined, lastError: null});
        assert.deepEqual(await browser.alarms.getAll(), []);

        await profile.wait({minutes: 2});

        assert.deepEqual(heard, []);
    });

    test('an alarm is of the extension: a page makes one, every open page hears it, it outlives its page (MDN: alarms)', async t => {
        // the page closes before the alarms come
        {
            const profile = launch(t);
            const background = profile.addon.background();
            const page = profile.addon.open('/options/options.html');
            const started = profile.time;
            const heard = [];

            background.browser.alarms.onAlarm.addListener(alarm => heard.push(`background ${alarm.name} at ${profile.time - started}`));
            page.browser.alarms.onAlarm.addListener(alarm => heard.push(`page ${alarm.name} at ${profile.time - started}`));

            background.browser.alarms.create('b', {delayInMinutes: 1});
            page.browser.alarms.create('p', {delayInMinutes: 2});

            assert.deepEqual((await background.browser.alarms.getAll()).map(alarm => alarm.name), ['b', 'p']);

            page.close();
            await profile.wait({minutes: 3});

            assert.deepEqual(heard, [`background b at ${minutes(1)}`, `background p at ${minutes(2)}`]);
            assert.deepEqual(page.uncaught, []);
        }

        // the page stays open: it hears the alarm of the background, and the background the alarm of the page
        {
            const profile = launch(t);
            const background = profile.addon.background();
            const page = profile.addon.open('/options/options.html');
            const heard = [];

            background.browser.alarms.onAlarm.addListener(alarm => heard.push(`background ${alarm.name}`));
            page.browser.alarms.onAlarm.addListener(alarm => heard.push(`page ${alarm.name}`));

            background.browser.alarms.create('b', {delayInMinutes: 1});
            page.browser.alarms.create('p', {delayInMinutes: 2});
            await profile.wait({minutes: 3});

            assert.deepEqual(heard.toSorted(), ['background b', 'background p', 'page b', 'page p']);
            assert.deepEqual(heard.map(line => line.split(' ')[1]), ['b', 'b', 'p', 'p']);
        }
    });

    test('the alarms are gone over a disable and do not come back with the enable (README: a reload, a disable, a restart)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const heard = [];

        background.browser.alarms.create('gone', {delayInMinutes: 1});
        background.browser.alarms.create('periodic', {periodInMinutes: 1});
        await profile.addon.disable();
        await profile.wait({minutes: 3});
        profile.addon.enable();

        const next = profile.addon.background();

        next.browser.alarms.onAlarm.addListener(alarm => heard.push(alarm.name));
        await profile.wait({minutes: 3});

        assert.deepEqual(await next.browser.alarms.getAll(), []);
        assert.deepEqual(heard, []);
    });

    test('settled() runs the calendar on its way to the last timer and stops at it (README: the time)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const started = profile.time;
        const log = [];

        background.browser.alarms.onAlarm.addListener(() => log.push(`alarm ${profile.time - started}`));
        background.setInterval(() => log.push(`tick ${profile.time - started}`), 1000);
        background.browser.alarms.create('a', {delayInMinutes: 0.04});
        background.setTimeout(() => log.push(`timer ${profile.time - started}`), 3500);

        await profile.settled();

        assert.deepEqual(log, ['tick 1000', 'tick 2000', 'alarm 2400', 'tick 3000', 'timer 3500']);
        assert.equal(profile.time - started, 3500);
    });

    test('wait(duration) settles after the duration: a timer past it runs, the work an alarm started ends (README: the time)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {browser} = background;
        const started = profile.time;
        const log = [];

        browser.alarms.onAlarm.addListener(async () => {
            await browser.storage.local.set({fired: background.Date.now()});
            background.setTimeout(() => log.push('after'), 10_000);
        });
        background.setTimeout(() => log.push('late'), 5000);
        browser.alarms.create('a', {delayInMinutes: 1});

        await profile.wait(1000);

        assert.deepEqual(log, ['late']);
        assert.equal(profile.time - started, 5000);

        await profile.wait({minutes: 1});

        assert.deepEqual(log, ['late', 'after']);
        assert.equal(profile.time - started, 70_001);
        assert.deepEqual(await browser.storage.local.get('fired'), {fired: started + minutes(1)});
    });

    test('the clock stands while an async handler of profile.host answers, for a message and for a port (README: the time, the host and the network)', async t => {
        const profile = launch(t, {permissions: ['nativeMessaging']});
        const background = profile.addon.background();
        const {runtime} = background.browser;
        const log = [];
        let started = profile.time;

        // a prop of the test: a host that answers after three real turns of Node
        profile.host('slow_host', async message => {
            log.push(`host in at ${profile.time - started}`);
            await realTurns(3);
            log.push(`host out at ${profile.time - started}`);

            return {ok: true, echo: message.n};
        });

        // a message: no timer runs between the start and the end of the handler, the clock has not moved
        started = timersAhead(background, profile, log);

        assert.deepEqual(await runtime.sendNativeMessage('slow_host', {n: 1}), {ok: true, echo: 1});
        await profile.settled();

        {
            const at = log.findIndex(line => line.startsWith('host in'));

            assert.equal(log[at + 1], log[at].replace('host in', 'host out'));
            assert.equal(log.filter(line => line.startsWith('timer')).length, 5);
        }

        // a port: the same
        log.splice(0);

        const port = runtime.connectNative('slow_host');

        port.onMessage.addListener(message => log.push(`port message ${message.echo}`));
        started = timersAhead(background, profile, log);
        port.postMessage({n: 2});
        await profile.settled();

        {
            const at = log.findIndex(line => line.startsWith('host in'));

            assert.equal(log[at + 1], log[at].replace('host in', 'host out'));
            assert.deepEqual(log.filter(line => line.startsWith('port message')), ['port message 2']);
        }
    });

    test('the clock stands while an async handler of another extension answers (README: the time)', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID}]});
        const background = profile.addon.background();
        const log = [];
        let started = profile.time;

        // a prop of the test: the other extension answers after three real turns of Node
        profile.extension(OTHER_ID).onMessage(async () => {
            log.push(`other in at ${profile.time - started}`);
            await realTurns(3);
            log.push(`other out at ${profile.time - started}`);

            return {ok: true};
        });

        started = timersAhead(background, profile, log);

        assert.deepEqual(await background.browser.runtime.sendMessage(OTHER_ID, {action: 'ping'}), {ok: true});
        await profile.settled();

        const at = log.findIndex(line => line.startsWith('other in'));

        assert.equal(log[at + 1], log[at].replace('other in', 'other out'));
        assert.equal(log.filter(line => line.startsWith('timer')).length, 5);
    });

    test('a handler of profile.host and of another extension that waits for the clock is a mistake of the test (README: the host and the network)', async () => {
        const {profile, end} = launchEndedByHand({permissions: ['nativeMessaging'], extensions: [{id: OTHER_ID}]});
        const {runtime} = profile.addon.background().browser;
        const seen = [];
        const cause = /a handler of the test waits for the clock/;

        // a timer of Node: the clock stands while these handlers answer, and a wait that never ends must not hang the run
        const raced = wait => Promise.race([
            wait.then(() => 'the clock went on', error => error.message),
            new Promise(resolve => setTimeout(resolve, 100, 'the clock stood')),
        ]);

        profile.host('waiting_host', async () => {
            seen.push(`host: ${await raced(profile.settled())}`);

            return {ok: true};
        });
        profile.extension(OTHER_ID).onMessage(async () => {
            seen.push(`extension: ${await raced(profile.wait(500))}`);

            return {ok: true};
        });

        await runtime.sendNativeMessage('waiting_host', {});
        await runtime.sendMessage(OTHER_ID, {action: 'ping'});
        await profile.settled();

        assert.equal(seen.length, 2);
        assert.match(seen[0], /^host: /);
        assert.match(seen[0], cause);
        assert.match(seen[1], /^extension: /);
        assert.match(seen[1], cause);
        assert.throws(end, failure => failure instanceof AggregateError && cause.test(failure.message) && failure.errors.length === 2);
    });

    test('settled() and wait() do not wait for a blocking listener that never answers; the tab stays on about:blank (README: requests; BEHAVIOR-CREATE-TABS.md §23, §24)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const events = watchStrip(scene, ['tabs.onCreated', 'tabs.onUpdated'], {'tabs.onCreated': tab => `new  index:${tab.index} url:${tab.url} status:${tab.status}`});

        browser.webRequest.onBeforeRequest.addListener(details => {
            events.push(`webRequest.onBeforeRequest  ${details.url}`);

            return new Promise(() => {});
        }, {urls: ['https://example.com/*'], types: ['main_frame']}, ['blocking']);

        const created = await events.call('tabs.create', browser.tabs.create({url: 'https://example.com/?tab=n', active: false}));

        names.set(created.id, 'new');
        await profile.settled();
        await profile.wait(1000);

        assert.equal((await browser.tabs.get(created.id)).url, 'about:blank');
        assert.deepEqual(events.take(), [
            'tabs.onCreated  new  index:1 url:about:blank status:complete',
            'tabs.create  resolved',
            'webRequest.onBeforeRequest  https://example.com/?tab=n',
            'tabs.onUpdated  new  {status: loading}',
        ]);
    });

    test('the timers and Date of a page and of a content script are on the clock of the profile and end with them (README: contexts, the time)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'web', url: 'https://example.org/', active: true}, {name: 'w2', url: 'https://example.net/'}]}]});
        const page = profile.addon.open('/options/options.html');
        const background = profile.addon.background();
        const web = profile.addon.contentScript(profile.tab('web'));
        const other = profile.addon.contentScript(profile.tab('w2'));
        const contexts = {page, web, other};
        const started = profile.time;
        const ticks = [];

        for (const [label, context] of Object.entries(contexts)) {
            context.setInterval(() => ticks.push(`${label} ${profile.time - started} ${context.Date.now() === profile.time}`), 1000);
        }

        assert.deepEqual(Object.values(contexts).map(context => context.Date.now()), [profile.time, profile.time, profile.time]);

        await profile.wait({seconds: 2});

        assert.deepEqual(ticks.splice(0).toSorted(), [
            'other 1000 true', 'other 2000 true',
            'page 1000 true', 'page 2000 true',
            'web 1000 true', 'web 2000 true',
        ]);
        assert.deepEqual(Object.values(contexts).map(context => context.Date.now() - started), [2000, 2000, 2000]);

        // the page closes, the tab of one script goes to another address, the tab of the other is removed
        page.close();
        await background.browser.tabs.update(profile.tab('web'), {url: 'https://example.com/'});
        await background.browser.tabs.remove(profile.tab('w2'));
        await profile.wait({seconds: 3});

        assert.deepEqual(ticks, []);
        assert.deepEqual([page.closed, web.closed, other.closed], [true, true, true]);
    });

    test('the unnamed alarm by get() and clear() without a name; clear of a one-shot alarm that fired (MDN: alarms.get, alarms.clear; the Firefox sources: parent-ext-alarms.js)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const started = profile.time;
        const unnamed = {name: '', scheduledTime: started + minutes(1), periodInMinutes: null};

        browser.alarms.create({delayInMinutes: 1});

        assert.deepEqual(await browser.alarms.get(), unnamed);
        assert.deepEqual(await browser.alarms.get(''), unnamed);
        assert.equal(await browser.alarms.clear(), true);
        assert.equal(await browser.alarms.get(), undefined);

        browser.alarms.create('once', {delayInMinutes: 1});
        await profile.wait({minutes: 2});

        assert.equal(await browser.alarms.clear('once'), false);
    });

    test('delayInMinutes with periodInMinutes, and when with periodInMinutes: the first moment, then every period (MDN: alarms.create; the Firefox sources: parent-ext-alarms.js)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const started = profile.time;
        const heard = [];

        browser.alarms.onAlarm.addListener(alarm => heard.push({...alarm, at: profile.time - started}));
        // the moments never meet: the README has no rule for a tie
        browser.alarms.create('d', {delayInMinutes: 1, periodInMinutes: 3});
        browser.alarms.create('w', {when: started + minutes(2.5), periodInMinutes: 2});

        await profile.wait({minutes: 8});

        assert.deepEqual(heard, [
            {name: 'd', scheduledTime: started + minutes(1), periodInMinutes: 3, at: minutes(1)},
            {name: 'w', scheduledTime: started + minutes(2.5), periodInMinutes: 2, at: minutes(2.5)},
            {name: 'd', scheduledTime: started + minutes(4), periodInMinutes: 3, at: minutes(4)},
            {name: 'w', scheduledTime: started + minutes(4.5), periodInMinutes: 2, at: minutes(4.5)},
            {name: 'w', scheduledTime: started + minutes(6.5), periodInMinutes: 2, at: minutes(6.5)},
            {name: 'd', scheduledTime: started + minutes(7), periodInMinutes: 3, at: minutes(7)},
        ]);
        assert.deepEqual(await browser.alarms.getAll(), [
            {name: 'd', scheduledTime: started + minutes(10), periodInMinutes: 3},
            {name: 'w', scheduledTime: started + minutes(8.5), periodInMinutes: 2},
        ]);
    });

    test('inside onAlarm a one-shot alarm is gone already, a periodic one tells its next moment (the Firefox sources: parent-ext-alarms.js, observe)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const started = profile.time;
        const seen = {};

        browser.alarms.onAlarm.addListener(async alarm => {
            seen[alarm.name] = await browser.alarms.get(alarm.name);
        });
        browser.alarms.create('once', {delayInMinutes: 1});
        browser.alarms.create('every', {periodInMinutes: 2});

        await profile.wait({minutes: 2});

        assert.deepEqual(Object.keys(seen), ['once', 'every']);
        assert.equal(seen.once, undefined);
        assert.deepEqual(seen.every, {name: 'every', scheduledTime: started + minutes(4), periodInMinutes: 2});
    });

    test('an alarm made again by its own listener stands; a periodic alarm its own listener clears comes once (MDN: alarms.create, alarms.clear; the Firefox sources: parent-ext-alarms.js)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const started = profile.time;
        const heard = [];
        let runs = 0;

        browser.alarms.onAlarm.addListener(alarm => {
            heard.push(`${alarm.name} at ${profile.time - started}`);

            if (alarm.name === 'once' && ++runs < 3) {
                browser.alarms.create('once', {delayInMinutes: 1});
            }

            if (alarm.name === 'every') {
                browser.alarms.clear('every');
            }
        });
        browser.alarms.create('once', {delayInMinutes: 1});
        browser.alarms.create('every', {periodInMinutes: 1, delayInMinutes: 0.5});

        await profile.wait({minutes: 5});

        assert.deepEqual(heard, [`every at ${minutes(0.5)}`, `once at ${minutes(1)}`, `once at ${minutes(2)}`, `once at ${minutes(3)}`]);
        assert.deepEqual(await browser.alarms.getAll(), []);
    });

    test('a chain of calls or of timers that never ends: settled and wait reject and name what is to come and its place (README: the time)', async t => {
        // a chain of calls, settled()
        {
            const profile = launch(t);
            const {browser} = profile.addon.background();

            (function again() {
                browser.storage.local.get('a').then(again);
            })();

            await assert.rejects(profile.settled(), error => {
                assert.match(error.message, /storage\.local\.get/);
                assert.match(error.message, new RegExp(THIS_FILE));

                return true;
            });
        }

        // a chain of timers, wait()
        {
            const profile = launch(t);
            const background = profile.addon.background();

            (function again() {
                background.setTimeout(again, 50);
            })();

            await assert.rejects(profile.wait(1000), error => {
                assert.match(error.message, /setTimeout\(50\), in 50 ms/);
                assert.match(error.message, new RegExp(`again .*${THIS_FILE}`));

                return true;
            });
        }
    });

    test('every form of a duration of profile.wait (README: the time)', async t => {
        const profile = launch(t);
        const moved = [];

        for (const duration of [{hours: 1}, {milliseconds: 250}, {minutes: 1, seconds: 30, milliseconds: 5}, {days: 1, hours: 1}, 0]) {
            const before = profile.time;

            await profile.wait(duration);
            moved.push(profile.time - before);
        }

        assert.deepEqual(moved, [3_600_000, 250, 90_005, 90_000_000, 0]);
    });

    test('profile.fail with profile.latency: the rejection comes after the long trip, the state does not change (README: the tools of a test)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}}});
        const background = profile.addon.background();
        const {browser} = background;
        const started = profile.time;
        const boom = new Error('boom');
        const order = [];
        const changes = [];

        browser.storage.onChanged.addListener(change => changes.push(change));
        profile.latency('storage.local.set', 30);
        profile.fail('storage.local.set', boom);
        background.setTimeout(() => order.push('timer 20'), 20);
        browser.storage.local.set({a: 2}).catch(error => order.push([`rejected at ${profile.time - started}`, error === boom]));

        await profile.settled();

        assert.deepEqual(order, ['timer 20', ['rejected at 30', true]]);
        assert.deepEqual(await browser.storage.local.get('a'), {a: 1});
        assert.deepEqual(changes, []);
        assert.equal(profile.calls('storage.local.set')[0].error, boom);
    });

    test('profile.latency of a modeled method keeps its events in their place against the answer (README: the tools of a test; windows and tabs)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const events = watchStrip(scene, ['tabs.onCreated', 'tabs.onUpdated'], {'tabs.onCreated': tab => `new  index:${tab.index} url:${tab.url}`});

        profile.latency('tabs.create', 50);

        const created = await events.call('tabs.create', browser.tabs.create({url: urlOf('n'), active: false}));

        names.set(created.id, 'new');
        await profile.settled();

        assert.deepEqual(events.take(), [
            'tabs.onCreated  new  index:1 url:about:blank',
            'tabs.create  resolved',
            'tabs.onUpdated  new  {status: loading}',
            `tabs.onUpdated  new  {status: loading, url: ${urlOf('n')}}`,
            'tabs.onUpdated  new  {status: complete}',
        ]);
    });

    test('a listener added while its event is on the way gets it; one removed while it is on the way does not (README: the time; BEHAVIOR-STORAGE.md §5)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const late = [];
        const gone = [];
        const onLate = (...args) => late.push(args);
        const onGone = (...args) => gone.push(args);

        // added after the answer of the write, before its event comes
        await browser.storage.local.set({k: 1});
        browser.storage.onChanged.addListener(onLate);
        await profile.settled();
        browser.storage.onChanged.removeListener(onLate);

        assert.deepEqual(late, [[{k: {oldValue: undefined, newValue: 1}}, 'local']]);

        // removed after the answer of the write, before its event comes
        browser.storage.onChanged.addListener(onGone);
        await browser.storage.local.set({k: 2});
        browser.storage.onChanged.removeListener(onGone);
        await profile.settled();

        assert.deepEqual(gone, []);
    });

    test('lastAccessed: the seed of launch, the active tab of a window without the focus, a tab born discarded, the switch and the switch back (BEHAVIOR-CREATE-TABS.md §58, R34.01-R34.04)', async t => {
        const time = Date.UTC(2030, 0, 1);
        const profile = launch(t, {time, windows: [
            {tabs: [{name: 'a', active: true}, {name: 'b', lastAccessed: Date.UTC(2029, 0, 1)}]},
            {focused: true, tabs: [{name: 'c'}]},
        ]});
        const {browser} = profile.addon.background();
        const lastAccessedOf = async tabId => (await browser.tabs.get(tabId)).lastAccessed;
        const [a, b] = ['a', 'b'].map(profile.tab);

        assert.equal(profile.time, time);

        const windowId = (await browser.tabs.get(a)).windowId;

        // R34.02: the seed of launch is kept; the active tab of the window without the focus tells the moment of the read
        assert.equal(await lastAccessedOf(b), Date.UTC(2029, 0, 1));

        for (const pause of [0, 500]) {
            await profile.wait(pause);

            const readAt = profile.time;

            assert.equal(await lastAccessedOf(a), readAt);
        }

        // R34.01: a tab born discarded keeps the moment of its creation
        const createdAt = profile.time;
        const lazy = await browser.tabs.create({windowId, url: urlOf('lazy'), active: false, discarded: true});

        await profile.wait(2000);

        assert.deepEqual([lazy.lastAccessed, await lastAccessedOf(lazy.id)], [createdAt, createdAt]);

        // R34.03: the switch to b stamps a, the switch back stamps b
        const switchedToB = profile.time;

        await browser.tabs.update(b, {active: true});
        await profile.wait(500);

        {
            const readAt = profile.time;

            assert.deepEqual([await lastAccessedOf(b), await lastAccessedOf(a)], [readAt, switchedToB]);
        }

        const switchedToA = profile.time;

        await browser.tabs.update(a, {active: true});
        await profile.wait(500);

        {
            const readAt = profile.time;

            assert.deepEqual([await lastAccessedOf(a), await lastAccessedOf(b)], [readAt, switchedToA]);
        }

        // R34.04: the discarded tab activated tells the moment of the read, and the moment of the switch once a is active again
        await browser.tabs.update(lazy.id, {active: true});
        await profile.wait(500);

        {
            const readAt = profile.time;

            assert.equal(await lastAccessedOf(lazy.id), readAt);
        }

        const switchedBack = profile.time;

        await browser.tabs.update(a, {active: true});
        await profile.wait(500);

        assert.equal(await lastAccessedOf(lazy.id), switchedBack);
    });

    test('a periodic alarm and an interval do not move the clock alone, and run all through a long wait (README: the time)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const started = profile.time;
        const counts = {alarm: 0, tick: 0};

        background.browser.alarms.onAlarm.addListener(() => counts.alarm++);
        background.browser.alarms.create('p', {periodInMinutes: 1});
        background.setInterval(() => counts.tick++, minutes(1));

        await profile.settled();

        assert.equal(profile.time, started + 1);

        await profile.wait({hours: 1});

        assert.deepEqual(counts, {alarm: 60, tick: 60});

        await profile.settled();

        assert.equal(profile.time, started + 1 + 3_600_000);
    });

    test('{delayInMinutes: 0, periodInMinutes} first fires after the period; when wins over delayInMinutes (the Firefox sources: parent-ext-alarms.js, the constructor of Alarm)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const started = profile.time;

        browser.alarms.create('zero', {delayInMinutes: 0, periodInMinutes: 5});
        browser.alarms.create('both', {when: started + minutes(1), delayInMinutes: 10});

        assert.deepEqual(await browser.alarms.get('zero'), {name: 'zero', scheduledTime: started + minutes(5), periodInMinutes: 5});
        assert.deepEqual(await browser.alarms.get('both'), {name: 'both', scheduledTime: started + minutes(1), periodInMinutes: null});
    });

    test('the alarms over a reload of an installed add-on and over a restart: getAll() is empty (README: a reload, a disable, a restart)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        background.browser.alarms.create('gone', {delayInMinutes: 1});
        background.browser.runtime.reload();
        await profile.settled();

        const afterReload = profile.addon.background();

        assert.deepEqual(await afterReload.browser.alarms.getAll(), []);

        afterReload.browser.alarms.create('gone', {delayInMinutes: 1});
        await profile.settled();
        await profile.restart();

        const afterRestart = profile.addon.background();

        assert.deepEqual(await afterRestart.browser.alarms.getAll(), []);
    });

    test('the clock stands while crypto.subtle imports a key and signs, in a page (README: the time)', async t => {
        const profile = launch(t);
        const page = profile.addon.open('/options/options.html');
        const order = [];

        page.setTimeout(() => order.push('timer'), 0);

        const key = await page.crypto.subtle.importKey('raw', new Uint8Array(32).fill(7), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);

        await page.crypto.subtle.sign('HMAC', key, new Uint8Array([1, 2, 3]));
        order.push('signed');
        await profile.settled();

        assert.deepEqual(order, ['signed', 'timer']);
    });

    test('between two records every promise of the pages has run (README: the time)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const state = {done: false, seen: null};

        background.setTimeout(async () => {
            for (let hop = 0; hop < 10_000; hop++) {
                await Promise.resolve();
            }

            state.done = true;
        }, 10);
        page.setTimeout(() => state.seen = state.done, 11);

        await profile.settled();

        assert.equal(state.seen, true);
    });

    test('setTimeout passes the extra arguments to its handler and takes a negative delay as 0 (the HTML standard)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const order = [];

        background.setTimeout((first, second) => order.push(first + second), 10, 'x', 'y');
        background.setTimeout(() => order.push('neg'), -5);
        background.browser.storage.local.get().then(() => order.push('answer'));

        await profile.settled();

        assert.deepEqual(order, ['neg', 'answer', 'xy']);
    });
});

describe('A call of browser.*: the schemas, the refusals, the names, the permissions, the tools of a test', () => {
    // an error a test makes the browser refuse with
    const boomError = () => new Error('boom');

    // the text the schemas of Firefox give tabs.get(-1) (docs/BEHAVIOR-ERRORS.md §2)
    const TAB_ID_TOO_SMALL = 'Type error for parameter tabId (Integer -1 is too small (must be at least 0)) for tabs.get.';

    test('profile.calls: the result comes with the outcome of the call, a copy made when the answer left the browser (README, The tools of a test)', async t => {
        const profile = launch(t, {storage: {local: {a: {n: 1}}}});
        const {browser} = profile.addon.background();

        const pending = browser.storage.local.get('a');
        const [record] = profile.calls('storage.local.get');

        // no outcome before the answer
        assert.equal('result' in record, false);
        assert.equal('error' in record, false);

        const answer = await pending;

        answer.a.n = 2;

        // the result is a copy the page does not reach
        assert.deepEqual(record.result, {a: {n: 1}});
        assert.notEqual(record.result, answer);
        assert.equal('error' in record, false);
    });

    test('the schema check comes before profile.fail: a refused call does not use up the failure (README, The schemas of Firefox)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://a.example/'}]}]});
        const {browser} = profile.addon.background();
        const boom = boomError();

        profile.fail('tabs.get', boom);

        throwsSchemaError(() => browser.tabs.get(-1), TAB_ID_TOO_SMALL);
        await assert.rejects(browser.tabs.get(profile.tab('a')), error => error === boom);
        assert.equal((await browser.tabs.get(profile.tab('a'))).id, profile.tab('a'));
        assert.deepEqual(profile.calls('tabs.get').map(call => call.error?.message), [TAB_ID_TOO_SMALL, 'boom', undefined]);
    });

    test('profile.fail: the model does not run, the state does not change, no event comes (README, The tools of a test)', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const {browser} = profile.addon.background();
        const boom = boomError();
        const heard = [];

        browser.storage.onChanged.addListener(changes => heard.push(`storage.onChanged ${Object.keys(changes)}`));
        browser.permissions.onRemoved.addListener(change => heard.push(`permissions.onRemoved ${change.permissions}`));
        profile.fail('storage.local.set', boom);
        profile.fail('permissions.remove', boom);

        const before = profile.snapshot();

        await assert.rejects(browser.storage.local.set({x: 1}), error => error === boom);
        await assert.rejects(browser.permissions.remove({permissions: ['bookmarks']}), error => error === boom);
        await profile.settled();

        assert.deepEqual(profile.snapshot(), before);
        assert.deepEqual(heard, []);
        assert.equal(typeof browser.bookmarks.getTree, 'function');
        assert.equal(await browser.permissions.contains({permissions: ['bookmarks']}), true);
    });

    test('an event scheme with userGesture: its listeners run as handlers of user input, the listeners of another event do not (README, How to add a method or an event)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const outcomes = {};
        const request = () => browser.permissions.request({permissions: ['bookmarks']}).then(isAllowed => isAllowed, error => error.message);

        // props of the test
        profile.handle('tabs.onZoomChange', {userGesture: true});
        profile.handle('theme.onUpdated');
        profile.handle('tabs.setZoom', call => {
            call.before('tabs.onZoomChange', {});
            call.before('theme.onUpdated', {});
        });

        browser.tabs.onZoomChange.addListener(() => outcomes.zoom = request());
        browser.theme.onUpdated.addListener(() => outcomes.theme = request());
        await browser.tabs.setZoom(1.5);
        await profile.settled();

        assert.match(await outcomes.theme, /permissions\.request may only be called from a user input handler/);

        profile.user.answerPermissionRequest(true);

        assert.equal(await outcomes.zoom, true);
    });

    test('the answer reaches the page as a copy, and with sharedAnswer as the object itself (README, Contexts; How to add a method or an event)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const held = {zoom: 1};
        const shared = {};

        // props of the test
        profile.handle('tabs.getZoom', () => held);
        profile.handle('tabs.getZoomSettings', {run: () => shared, sharedAnswer: true});

        const answer = await browser.tabs.getZoom(1);

        assert.notEqual(answer, held);
        assert.deepEqual(answer, {zoom: 1});

        answer.zoom = 5;

        assert.equal(held.zoom, 1);
        assert.equal(await browser.tabs.getZoomSettings(1), shared);
    });

    test('the model gets each argument in its place, an omitted optional one without a default as null, and profile.calls keeps the call as passed (README, The schemas of Firefox; Schemas.sys.mjs, checkParameters)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const seen = [];

        // a prop of the test; tabId of tabs.setZoom is optional and has no default (schemas-tabs.json)
        profile.handle('tabs.setZoom', (call, ...args) => void seen.push(args));

        await browser.tabs.setZoom(1.5);
        await browser.tabs.setZoom(2, 1.5);

        assert.deepEqual(seen, [[null, 1.5], [2, 1.5]]);
        assert.deepEqual(profile.calls('tabs.setZoom').map(call => call.args), [[1.5], [2, 1.5]]);
    });

    test('addListener, removeListener and hasListener refuse a listener that is not a function (the Firefox sources: Schemas.sys.mjs, Event.checkListener)', t => {
        const profile = launch(t);
        const {alarms} = profile.addon.background().browser;
        const message = 'Invalid listener for alarms.onAlarm.';

        throwsSchemaError(() => alarms.onAlarm.addListener('x'), message);
        throwsSchemaError(() => alarms.onAlarm.removeListener(), message);
        throwsSchemaError(() => alarms.onAlarm.hasListener(42), message);
        assert.equal(alarms.onAlarm.hasListener(() => {}), false);
    });

    test('profile.fail meets a callback: the callback gets no argument and runtime.lastError is the error (README, The schemas of Firefox; ExtensionCommon.sys.mjs, withLastError)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}}});
        const background = profile.addon.background();
        const {runtime, extension, storage} = background.browser;
        const seen = [];

        profile.fail('storage.local.get', boomError());

        assert.equal(storage.local.get('a', (...args) => seen.push([args.length, runtime.lastError?.message, extension.lastError?.message])), undefined);
        await profile.settled();

        assert.deepEqual(seen, [[0, 'boom', 'boom']]);
        assert.equal(runtime.lastError, null);
        assert.equal(extension.lastError, null);
        assert.deepEqual(background.uncaught, []);
    });

    test('extension.lastError is runtime.lastError while a callback runs, and only in the context of that callback (MDN, extension.lastError)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const seen = [];

        background.browser.tabs.get(2147483647, () => seen.push([background.browser.extension.lastError?.message, page.browser.runtime.lastError]));
        await profile.settled();

        assert.deepEqual(seen, [['Invalid tab ID: 2147483647', null]]);
        assert.equal(background.browser.extension.lastError, null);
        assert.equal(background.browser.runtime.lastError, null);
    });

    test('a call the schema refuses throws with a callback too, and the callback never runs (README, The schemas of Firefox)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        let ran = false;

        throwsSchemaError(() => browser.tabs.get(-1, () => ran = true), TAB_ID_TOO_SMALL);
        await profile.settled();

        assert.equal(ran, false);
    });

    test('profile.calls keeps a call of a method without a model, with its NotModeledError (README, The tools of a test)', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        throwsNotModeled(profile, () => browser.tabs.captureTab(1), /tabs\.captureTab/);

        const records = profile.calls('tabs.captureTab');

        assert.equal(records.length, 1);
        assert.deepEqual(records[0].args, [1]);
        assert.equal(records[0].error.name, 'NotModeledError');
    });

    test('a key the model does not know, given as undefined or null, is no value: the call works (README, The schemas of Firefox, checkModeledKeys)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://a.example/'}, {name: 'b', url: 'https://b.example/'}]}]});
        const {browser} = profile.addon.background();
        const b = profile.tab('b');

        await browser.tabs.update(b, {autoDiscardable: undefined, pinned: true});

        assert.equal((await browser.tabs.get(b)).pinned, true);

        await browser.tabs.update(b, {successorTabId: null, pinned: false});

        assert.equal((await browser.tabs.get(b)).pinned, false);
        assert.deepEqual(profile.notModeled, []);
    });

    test('the names of the background, the row of BEHAVIOR-API.md §1 by the manifest of the add-on (BEHAVIOR-API.md §1; README, The names in browser)', t => {
        const {browser} = launch(t).addon.background();

        // the namespaces of §1 but proxy, a permission the manifest has not, and browserSettings, an optional one not granted
        for (const namespace of [
            'alarms', 'browserAction', 'commands', 'contentScripts', 'contextualIdentities', 'cookies', 'downloads', 'events',
            'experiments', 'extension', 'extensionTypes', 'i18n', 'management', 'menus', 'notifications', 'permissions', 'runtime',
            'sessions', 'sidebarAction', 'storage', 'tabGroups', 'tabs', 'test', 'theme', 'types', 'webRequest', 'windows',
        ]) {
            assert.equal(typeof browser[namespace], 'object', namespace);
            assert.notEqual(browser[namespace], null, namespace);
        }

        assert.deepEqual([browser.proxy, browser.browserSettings, browser.bookmarks, browser.contextMenus], [undefined, undefined, undefined, undefined]);

        // the four areas of storage, each with its functions and an onChanged of its own
        for (const area of ['local', 'managed', 'session', 'sync']) {
            for (const name of ['clear', 'get', 'getBytesInUse', 'getKeys', 'remove', 'set']) {
                assert.equal(typeof browser.storage[area][name], 'function', `storage.${area}.${name}`);
            }

            assert.equal(typeof browser.storage[area].onChanged.addListener, 'function', `storage.${area}.onChanged`);
        }

        assert.equal(typeof browser.storage.onChanged.addListener, 'function');
        assert.deepEqual([browser.runtime.connectNative, browser.runtime.sendNativeMessage], [undefined, undefined]);
    });

    test('the names of the types of a schema read undefined (BEHAVIOR-API.md §2, §7)', t => {
        const {browser} = launch(t, {permissions: ['bookmarks']}).addon.background();

        assert.deepEqual([browser.tabs.Tab, browser.alarms.Alarm, browser.runtime.Port, browser.bookmarks.BookmarkTreeNode, browser.bookmarks.CreateDetails], [undefined, undefined, undefined, undefined, undefined]);
        assert.deepEqual(browser.bookmarks.BookmarkTreeNodeType, {BOOKMARK: 'bookmark', FOLDER: 'folder', SEPARATOR: 'separator'});
    });

    test('a page opened after a grant has the names the background has, and a removal takes them from every page (BEHAVIOR-API.md §6, §7)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        profile.user.grantPermission('bookmarks');

        const late = profile.addon.open('/options/options.html');

        assert.equal(typeof late.browser.bookmarks.getTree, 'function');
        assert.deepEqual(Object.keys(late.browser).sort(), Object.keys(background.browser).sort());

        await background.browser.permissions.remove({permissions: ['bookmarks']});

        const later = profile.addon.open('/manage/manage.html');

        assert.deepEqual([late.browser.bookmarks, later.browser.bookmarks, background.browser.bookmarks], [undefined, undefined, undefined]);
    });

    test('permissions.onAdded and onRemoved reach a page, and the names are there in the listener already (README, profile.user.grantPermission; the Firefox sources: ext-permissions.js)', async t => {
        const profile = launch(t);

        profile.addon.background();

        const page = profile.addon.open('/options/options.html');
        const log = [];

        page.browser.permissions.onAdded.addListener(change => log.push(`onAdded ${change.permissions} ${typeof page.browser.bookmarks}`));
        page.browser.permissions.onRemoved.addListener(change => log.push(`onRemoved ${change.permissions} ${typeof page.browser.bookmarks}`));

        profile.user.grantPermission('bookmarks');
        await profile.settled();
        profile.user.revokePermission('bookmarks');
        await profile.settled();

        assert.deepEqual(log, ['onAdded bookmarks object', 'onRemoved bookmarks undefined']);
    });

    test('a grant of what is granted tells nothing; a request of two, one granted, tells only the new one (the Firefox sources: ExtensionPermissions.sys.mjs, add)', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = [];

        background.browser.permissions.onAdded.addListener(change => heard.push(change));

        profile.user.grantPermission('bookmarks');
        await profile.settled();

        assert.deepEqual(heard, []);

        const asked = profile.user.click(page, () => page.browser.permissions.request({permissions: ['bookmarks', 'nativeMessaging']}));

        profile.user.answerPermissionRequest(true);

        assert.equal(await asked, true);
        await profile.settled();

        assert.deepEqual(heard, [{permissions: ['nativeMessaging'], origins: [], data_collection: []}]);
    });

    test('answerPermissionRequest answers the oldest of two waiting requests (README, profile.user.answerPermissionRequest)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const popup = profile.addon.open('/popup/popup.html');

        const first = profile.user.click(page, () => page.browser.permissions.request({permissions: ['bookmarks']}));
        const second = profile.user.click(popup, () => popup.browser.permissions.request({permissions: ['nativeMessaging']}));

        await profile.settled();
        profile.user.answerPermissionRequest(false);
        profile.user.answerPermissionRequest(true);

        assert.equal(await first, false);
        assert.equal(await second, true);
        assert.equal(typeof background.browser.runtime.connectNative, 'function');
        assert.equal(background.browser.bookmarks, undefined);
    });

    test('runtime.getURL in a content script gives the address of the add-on, not of the page (the Firefox sources: ExtensionChild.sys.mjs, getURL; BEHAVIOR-API.md §4)', t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'web', url: 'https://example.org/'}]}]});
        const script = profile.addon.contentScript(profile.tab('web'));

        assert.equal(script.browser.runtime.getURL('/icons/icon.svg'), `${profile.addon.origin}/icons/icon.svg`);
        assert.equal(script.location.origin, 'https://example.org');
    });

    test('runtime.getManifest() gives a deep copy: what a page changes in it does not come back (README, runtime.getManifest())', t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const changed = background.browser.runtime.getManifest();

        changed.permissions.push('history');
        changed.options_ui.page = 'x';

        for (const manifest of [background.browser.runtime.getManifest(), page.browser.runtime.getManifest()]) {
            assert.equal(manifest.permissions.includes('history'), false);
            assert.equal(manifest.options_ui.page, `${profile.addon.origin}/options/options.html`);
        }
    });

    test('the keys answer and errorCopy are of the models of the stub: a model of the test takes neither and sends no event the browser takes an answer from; the error event of its event carries the thrown object itself (BEHAVIOR-LISTENERS.md §2; README, How to add a method or an event)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {browser} = background;
        const zoomError = new Error('the zoom listener throws');
        const seen = [];

        assert.throws(() => profile.handle('theme.onUpdated', {errorCopy: true}), /"errorCopy" needs "answer"/);
        assert.throws(() => profile.handle('theme.onUpdated', {answer: () => null}), /"answer" is a key of the models of the stub/);

        // props of the test: an event of a model, and a model that sends an event the browser takes an answer from
        profile.handle('tabs.onZoomChange');
        profile.handle('theme.getCurrent', call => void call.before('tabs.onZoomChange', {}));
        profile.handle('tabs.getZoom', call => void call.before('runtime.onMessage', {}));

        background.self.addEventListener('error', event => {
            seen.push(event.error);
            event.preventDefault();
        });
        browser.tabs.onZoomChange.addListener(() => {
            throw zoomError;
        });

        await browser.theme.getCurrent();
        await profile.settled();

        assert.equal(seen.length, 1);
        assert.equal(seen[0], zoomError);
        assert.throws(() => browser.tabs.getZoom(1), /The model of "tabs\.getZoom" sends "runtime\.onMessage", which takes the answer of its listeners/);
        assert.deepEqual(background.uncaught, []);
    });

    test('call.caller names the context that made the call and its add-on (README, How to add a method or an event)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        // a prop of the test: the comparison is made inside the model, the answer is two booleans
        profile.handle('tabs.getZoom', call => [call.caller.context === page, call.caller.addon === profile.addon]);

        assert.deepEqual(await page.browser.tabs.getZoom(1), [true, true]);
        assert.deepEqual(await background.browser.tabs.getZoom(1), [false, true]);
    });

    test('call.notModeled(what) in a model of the test throws NotModeledError with the name, and the profile records it (README, How to add a method or an event)', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        // a prop of the test
        profile.handle('tabs.getZoom', call => call.notModeled('a zoom of a pinned tab'));

        throwsNotModeled(profile, () => browser.tabs.getZoom(1), /"tabs\.getZoom" is not modeled: a zoom of a pinned tab/);
    });

    test('the model gets a copy of an argument, not the object of the page (README, Contexts)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const properties = {index: 1};
        let kept = null;

        // a prop of the test
        profile.handle('tabs.duplicate', (call, tabId, duplicateProperties) => {
            kept = duplicateProperties;
        });

        await browser.tabs.duplicate(1, properties);
        properties.index = 9;

        assert.notEqual(kept, properties);
        assert.equal(kept.index, 1);
    });

    test('an optional argument of a tool given as undefined or null takes its default (README, The tools of a test)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}}});
        const {browser} = profile.addon.background();
        const boom = boomError();

        // times is 1 by default
        profile.fail('storage.local.get', boom, undefined);
        await assert.rejects(browser.storage.local.get('a'), error => error === boom);
        assert.deepEqual(await browser.storage.local.get('a'), {a: 1});

        profile.fail('storage.local.set', boom, null);
        await assert.rejects(browser.storage.local.set({b: 2}), error => error === boom);
        await browser.storage.local.set({b: 2});
        assert.deepEqual(await browser.storage.local.get('b'), {b: 2});

        // a page in a tab the stub adds
        assert.equal(profile.addon.open('/options/options.html', null).view, 'tab');

        // an event with no scheme
        profile.handle('theme.onUpdated', null);
        profile.handle('tabs.onZoomChange', undefined);
        browser.theme.onUpdated.addListener(() => {});
        browser.tabs.onZoomChange.addListener(() => {});

        assert.deepEqual(profile.notModeled, []);
    });

    test('a tool goes into map and forEach as it is (README, The tools of a test)', async t => {
        const profile = launch(t, {windows: [{tabs: ['a', 'b', 'c'].map(name => ({name, url: `https://${name}.example/`}))}]});
        const {browser} = profile.addon.background();

        // profile.calls
        await browser.tabs.get(profile.tab('a'));

        const lists = ['tabs.get', 'tabs.query'].map(profile.calls);

        assert.deepEqual(lists.map(calls => calls.map(call => call.name)), [['tabs.get'], []]);

        // profile.user.closeTab
        [profile.tab('b')].forEach(profile.user.closeTab);
        await profile.settled();

        assert.deepEqual((await browser.tabs.query({})).map(tab => tab.url), ['https://a.example/', 'https://c.example/']);

        // profile.addon.contentScript
        const [script] = [profile.tab('c')].map(profile.addon.contentScript);

        assert.equal(script.view, 'content');

        // profile.user.grantPermission, in a profile of its own
        const granting = launch(t);
        const background = granting.addon.background();

        ['bookmarks'].forEach(granting.user.grantPermission);

        assert.equal(typeof background.browser.bookmarks.getTree, 'function');
    });

    test('a tool that refused its arguments registers nothing (README, The tools of a test)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}}});
        const {browser} = profile.addon.background();

        // no failure
        assert.throws(() => profile.fail('storage.local.get', boomError(), {times: 'x'}), /profile\.fail.*"times"|"times".*profile\.fail/);
        assert.deepEqual(await browser.storage.local.get('a'), {a: 1});

        // no model
        assert.throws(() => profile.handle('tabs.setZoom', 5), /"model" is /);
        profile.handle('tabs.setZoom', () => {});

        // no latency
        assert.throws(() => profile.latency('storage.local.get', 1.5), /"ms" is /);

        const started = profile.time;

        await browser.storage.local.get('a');

        assert.equal(profile.time - started, 1);
    });

    test('a tool called without an argument it needs (README, The tools of a test)', t => {
        const profile = launch(t);
        const page = profile.addon.open('/options/options.html');
        const {user} = profile;
        const wrong = [];

        // the rows of the table of the scenario: the tool, its call without an argument, the argument that is missing
        for (const [tool, call, argument] of [
            ['profile.fail', () => profile.fail('storage.local.get'), 'error'],
            ['profile.user.click', () => user.click(page), 'handler'],
            ['profile.handle', () => profile.handle(), 'name'],
            ['profile.latency', () => profile.latency('tabs.getZoom'), 'ms'],
            ['profile.wait', () => profile.wait(), 'duration'],
            ['profile.network', () => profile.network('https://x.example/'), 'handler'],
            ['profile.host', () => profile.host('h'), 'handler'],
            ['launch', () => launch(t, 5), 'options'],
        ]) {
            const before = profile.snapshot();
            let message = 'nothing thrown';

            try {
                // a tool that answers with a promise rejects nothing here: it must throw at the call
                call()?.catch?.(() => {});
            } catch (error) {
                message = error.message;
            }

            // every row is told: the tools whose refusal is not the one of the contract
            if (!message.startsWith(`${tool}(`) || !message.includes(`"${argument}" is `)) {
                wrong.push(`${tool}: ${message}`);
            }

            assert.deepEqual(profile.snapshot(), before, tool);
        }

        assert.deepEqual(wrong, []);

        // a key of an options object of a wrong form
        const before = profile.snapshot();

        // the error names the key and the tool
        assert.throws(() => profile.addon.open('/options/options.html', {tabId: '1'}), /Invalid value of "tabId" in the options of profile\.addon\.open\(/);
        assert.deepEqual(profile.snapshot(), before);
    });

    test('a function of runtime taken before the nativeMessaging removal refuses at the call (README, A grant needs no reload; BEHAVIOR-API.md §7)', t => {
        const profile = launch(t, {permissions: ['nativeMessaging']});
        const {browser} = profile.addon.background();
        const {sendNativeMessage} = browser.runtime;

        profile.user.revokePermission('nativeMessaging');

        assert.throws(() => sendNativeMessage('h', {}), {message: 'An exception was thrown'});
        assert.equal(browser.runtime.getURL(''), `${profile.addon.origin}/`);
    });

    test('a listener of a revoked namespace is not called once the grant comes back (README, A grant needs no reload: the listeners leave with the namespace)', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const {browser} = profile.addon.background();
        const heard = [];

        browser.bookmarks.onCreated.addListener(() => heard.push('old'));
        profile.user.revokePermission('bookmarks');
        profile.user.grantPermission('bookmarks');
        browser.bookmarks.onCreated.addListener(() => heard.push('fresh'));

        await browser.bookmarks.create({title: 'x', url: 'https://x.example/'});
        await profile.settled();

        assert.deepEqual(heard, ['fresh']);
    });

    test('the origins of the permissions calls are not modeled (README, Coverage: the branches not modeled)', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        throwsNotModeled(profile, () => browser.permissions.contains({origins: ['https://example.com/*']}), /"permissions\.contains" is not modeled/);
        throwsNotModeled(profile, () => browser.permissions.remove({origins: ['<all_urls>']}), /"permissions\.remove" is not modeled/);
    });

    test('permissions.getAll is not modeled (README, Coverage)', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        throwsNotModeled(profile, () => browser.permissions.getAll(), /"permissions\.getAll" is not modeled\./);
    });

    test('runtime.getBackgroundPage called by the background gives its own window (MDN)', async t => {
        const background = launch(t).addon.background();

        assert.equal(await background.browser.runtime.getBackgroundPage(), background.self);
    });

    test('a model of profile.handle is for its profile only (README, profile.handle)', t => {
        const first = launch(t);
        const second = launch(t);
        const {browser} = second.addon.background();

        first.handle('tabs.captureTab', () => 'x');

        throwsNotModeled(second, () => browser.tabs.captureTab(1), /tabs\.captureTab/);
        second.handle('tabs.captureTab', () => 'y');
    });

    test('profile.latency overrides the latency of a scheme and holds for every later call (README, profile.latency; METHOD_RULES latency)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const trips = [];

        // a prop of the test
        profile.handle('tabs.detectLanguage', {run: () => 'en', latency: 5});
        profile.latency('tabs.detectLanguage', 20);

        for (let call = 1; call <= 2; call++) {
            const started = profile.time;

            await browser.tabs.detectLanguage();
            trips.push(profile.time - started);
        }

        assert.deepEqual(trips, [20, 20]);
    });

    test('a function inside an argument of an API other than menus is not modeled, and the state does not change (README, Contexts)', t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const before = profile.snapshot();

        throwsNotModeled(profile, () => browser.storage.local.set({f() {}}), /structured clone/);
        assert.deepEqual(profile.snapshot(), before);
    });
});

describe('Events, messages, ports, other extensions, the native host', () => {
    const OFF_ID = 'off-addon@browser-stub';
    const THIRD_ID = 'third-addon@browser-stub';

    // the scene of R28.10 and R28.11: four tabs on the options page of another extension - loaded, discarded, hidden, hidden
    // and discarded; origin - the origin of the extension as management tells it
    async function otherPagesScene(t) {
        const scene = buildScene(t, ['x*'], {extensions: [{id: OTHER_ID, name: 'Other'}]});
        const {browser, names, profile} = scene;
        const [origin] = (await browser.management.get(OTHER_ID)).hostPermissions;
        const url = origin.replace('*', 'options/options.html');

        for (const [name, properties] of [['loaded', {}], ['lazy', {discarded: true}], ['hidden', {}], ['hiddenlazy', {discarded: true}]]) {
            names.set((await browser.tabs.create({url, active: false, ...properties})).id, name);
        }

        await profile.settled();
        await browser.tabs.hide(['hidden', 'hiddenlazy'].map(scene.id));
        await profile.settled();

        return {...scene, origin, url};
    }

    // what the page in the tab of the scene sends at its unload, and what of it threw
    function sendAtUnload(page, port) {
        const thrown = [];

        page.self.addEventListener('unload', () => {
            for (const [what, send] of [
                ['runtime.sendMessage', () => void page.browser.runtime.sendMessage({at: 'unload'}).catch(() => {})],
                ['port.postMessage', () => port.postMessage({at: 'unload'})],
            ]) {
                try {
                    send();
                } catch (error) {
                    thrown.push(`${what}: ${error.message}`);
                }
            }
        });

        return thrown;
    }

    test('a page closed by tabs.remove while the background lives: what it sends at its unload arrives in order, then the disconnect (BEHAVIOR-LIFECYCLE.md §9, R41.01)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'x'}, {name: 'p', url: '/options/options.html'}]}]});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html', {tabId: profile.tab('p')});
        const log = [];

        background.browser.tabs.onRemoved.addListener(tabId => log.push(`tabs.onRemoved ${tabId === profile.tab('p') ? 'page' : tabId}`));
        background.browser.runtime.onMessage.addListener(message => void log.push(`runtime.onMessage ${message.at}`));
        background.browser.runtime.onConnect.addListener(port => {
            port.onMessage.addListener(message => log.push(`port.onMessage ${message.at}`));
            port.onDisconnect.addListener(() => log.push(`port.onDisconnect port.error: ${port.error}`));
        });

        const port = page.browser.runtime.connect({name: 'page'});

        port.onDisconnect.addListener(() => log.push('the page: port.onDisconnect'));
        await profile.settled();

        const thrown = sendAtUnload(page, port);

        await background.browser.tabs.remove(profile.tab('p'));
        await profile.settled();

        // the log of R41.01 without pagehide: nothing comes back to the page
        assert.deepEqual(thrown, []);
        assert.deepEqual(log, [
            'tabs.onRemoved page',
            'runtime.onMessage unload',
            'port.onMessage unload',
            'port.onDisconnect port.error: null',
        ]);
        assert.deepEqual(page.uncaught, []);
        assert.deepEqual(profile.notModeled, []);
    });

    test('a reload of the add-on: what a page sends at its unload reaches nobody, the old background hears no disconnect and no tabs.onRemoved (BEHAVIOR-LIFECYCLE.md §9, R41.02)', async t => {
        const profile = launch(t, {temporary: true});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const log = [];

        background.browser.tabs.onRemoved.addListener(() => log.push('old background: tabs.onRemoved'));
        background.browser.runtime.onMessage.addListener(message => void log.push(`old background: runtime.onMessage ${message.at}`));
        background.browser.runtime.onConnect.addListener(port => {
            port.onMessage.addListener(message => log.push(`old background: port.onMessage ${message.at}`));
            port.onDisconnect.addListener(() => log.push('old background: port.onDisconnect'));
        });

        const port = page.browser.runtime.connect({name: 'page'});

        await profile.settled();

        const thrown = sendAtUnload(page, port);

        background.browser.runtime.reload();
        await profile.settled();

        const next = profile.addon.background();

        next.browser.runtime.onMessage.addListener(message => void log.push(`new background: runtime.onMessage ${message.at}`));
        next.browser.runtime.onConnect.addListener(() => log.push('new background: runtime.onConnect'));
        await profile.settled();

        assert.deepEqual(thrown, []);
        assert.deepEqual(log, []);
        assert.deepEqual(page.uncaught, []);
        assert.deepEqual(profile.notModeled, []);
    });

    test('the sidebar and the popup as senders: they live in the normal window in focus, with windowId and with no tab (README "Messages and ports"; BEHAVIOR-CREATE-TABS.md §56)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a'}]}, {focused: true, tabs: [{name: 'b'}]}]});
        const background = profile.addon.background();
        const popup = profile.addon.open('/popup/popup.html');
        const sidebar = profile.addon.open('/popup/popup.html#sidebar');
        const {origin} = profile.addon;
        const {windowId} = await background.browser.tabs.get(profile.tab('b'));
        const senders = [];

        background.browser.runtime.onMessage.addListener((message, sender) => void senders.push(sender));
        background.browser.runtime.onConnect.addListener(port => senders.push(port.sender));

        await sidebar.browser.runtime.sendMessage({});
        await popup.browser.runtime.sendMessage({});
        sidebar.browser.runtime.connect({name: 'sidebar'});
        await profile.settled();

        const ofSidebar = {id: ADDON_ID, url: `${origin}/popup/popup.html#sidebar`, origin, envType: 'addon_child', windowId};

        assert.deepEqual(senders, [
            ofSidebar,
            {id: ADDON_ID, url: `${origin}/popup/popup.html`, origin, envType: 'addon_child', windowId},
            ofSidebar,
        ]);
    });

    test('a listener that returns true and never calls sendResponse leaves the sender waiting for good (README "Messages and ports")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        let state = 'pending';

        background.browser.runtime.onMessage.addListener(() => true);
        page.browser.runtime.sendMessage({}).then(() => state = 'resolved', () => state = 'rejected');

        await profile.wait({minutes: 10});

        assert.equal(state, 'pending');
    });

    test('runtime.onMessageExternal follows the rules of a message: several listeners, sendResponse against a promise, a throw, a rejection, nobody (README "Another extension"; BEHAVIOR-LISTENERS.md §3, §4)', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other'}]});
        const background = profile.addon.background();
        const other = profile.extension(OTHER_ID);
        const windowErrors = [];
        const thrown = [];
        const called = [];

        // nobody listens
        await assert.rejects(other.sendMessage({}), {message: NO_RECEIVER});

        const cases = {
            'sync-vs-promise': [(message, sender, sendResponse) => void sendResponse('L1'), () => Promise.resolve('L2')],
            'throw': [() => {
                thrown.push(new Error('L1 throws'));

                throw thrown.at(-1);
            }],
            'reject': [() => Promise.reject(new Error('L1 rejects'))],
        };

        for (const index of [0, 1]) {
            background.browser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
                called.push(`L${index + 1}`);

                return cases[message.ask][index]?.(message, sender, sendResponse);
            });
        }

        background.self.addEventListener('error', event => {
            windowErrors.push(event);
            event.preventDefault();
        });

        assert.equal(await other.sendMessage({ask: 'sync-vs-promise'}), 'L1');
        assert.deepEqual(called.splice(0), ['L1', 'L2']);
        await assert.rejects(other.sendMessage({ask: 'throw'}), {message: 'L1 throws'});
        assert.deepEqual(called.splice(0), ['L1', 'L2']);
        await assert.rejects(other.sendMessage({ask: 'reject'}), {message: 'L1 rejects'});
        assert.deepEqual(called.splice(0), ['L1', 'L2']);
        await profile.settled();

        // the throw is one error event of the window with a copy of the error, the rejection is none (§4)
        assert.deepEqual(windowErrors.map(event => event.message), ['Error: L1 throws']);
        assert.notEqual(windowErrors[0].error, thrown[0]);
    });

    test('a message of the add-on goes to runtime.onMessage only, a message of another extension to runtime.onMessageExternal only, of every context (README "Messages and ports", "Another extension")', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other'}]});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const log = [];

        for (const [title, {browser}] of Object.entries({background, page})) {
            browser.runtime.onMessage.addListener(message => void log.push(`${title} onMessage ${Object.keys(message)}`));
            browser.runtime.onMessageExternal.addListener(message => void log.push(`${title} onMessageExternal ${Object.keys(message)}`));
        }

        await page.browser.runtime.sendMessage({a: 1});
        await profile.extension(OTHER_ID).sendMessage({b: 1});
        await profile.settled();

        assert.deepEqual(log.sort(), ['background onMessage a', 'background onMessageExternal b', 'page onMessageExternal b']);
    });

    test('several receiving contexts: the first settled answer of any context wins, every context has a copy of the message of its own (README "Messages and ports"; BEHAVIOR-LISTENERS.md §3, §10)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const options = profile.addon.open('/options/options.html');
        const popup = profile.addon.open('/popup/popup.html');
        const called = [];

        background.browser.runtime.onMessage.addListener(message => {
            called.push('background');
            message.touched = 'background';

            return new Promise(resolve => background.setTimeout(() => resolve('background'), 500));
        });
        popup.browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
            called.push('popup');
            sendResponse(message.touched ?? 'nothing');
        });

        assert.equal(await options.browser.runtime.sendMessage({}), 'nothing');
        assert.deepEqual(called.sort(), ['background', 'popup']);
        await profile.settled();
    });

    test('a message is copied at the call and its answer on the way back (README "Contexts")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const kept = {n: 1};
        const seen = [];

        background.browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
            seen.push(message);
            sendResponse(kept);
        });

        const message = {n: 1};
        const answer = page.browser.runtime.sendMessage(message);

        message.n = 2;

        const got = await answer;

        kept.n = 'changed by the background after the answer';

        assert.deepEqual(seen, [{n: 1}]);
        assert.deepEqual(got, {n: 1});

        got.n = 'changed by the page';

        assert.equal(kept.n, 'changed by the background after the answer');
        assert.deepEqual(profile.calls('runtime.sendMessage')[0].args, [{n: 1}]);
    });

    test('a listener that throws or rejects a thing that is no error: the sender gets its message or "An unexpected error occurred" (the Firefox sources: ExtensionChild.sys.mjs, MessageEvent.unwrapOrSanitizeError; ExtensionCommon.sys.mjs, normalizeError)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const windowErrors = [];
        const answers = {
            'throws a string': () => {
                throw 'a string';
            },
            'rejects with a string': () => Promise.reject('a string'),
            'rejects with an object': () => Promise.reject({code: 1}),
            'rejects with a plain object with a message': () => Promise.reject({message: 'a plain message'}),
        };
        const outcomes = {};

        background.browser.runtime.onMessage.addListener(message => answers[message.ask]());
        background.self.addEventListener('error', event => {
            windowErrors.push(event.message);
            event.preventDefault();
        });

        for (const ask of Object.keys(answers)) {
            outcomes[ask] = await page.browser.runtime.sendMessage({ask}).then(() => 'resolved', error => error.message);
        }

        await profile.settled();

        assert.deepEqual(outcomes, {
            'throws a string': 'An unexpected error occurred',
            'rejects with a string': 'An unexpected error occurred',
            'rejects with an object': 'An unexpected error occurred',
            'rejects with a plain object with a message': 'a plain message',
        });
        // the throw is an error event of the window, a rejection is none (BEHAVIOR-LISTENERS.md §4)
        assert.equal(windowErrors.length, 1);
        assert.deepEqual(profile.notModeled, []);
    });

    test('a message listener that throws with no error listener that prevents it: the error is in context.uncaught and fails the test (README "Contexts")', async () => {
        const {profile, end} = launchEndedByHand();
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        background.browser.runtime.onMessage.addListener(message => {
            throw new Error(message.text);
        });

        await assert.rejects(page.browser.runtime.sendMessage({text: 'boom'}), {message: 'boom'});
        await profile.settled();

        assert.deepEqual(background.uncaught.map(error => error.message), ['boom']);
        assert.deepEqual(page.uncaught, []);

        // an error listener that does not prevent the event leaves the error uncaught
        background.self.addEventListener('error', () => {});

        await assert.rejects(page.browser.runtime.sendMessage({text: 'boom again'}), {message: 'boom again'});
        await profile.settled();

        assert.deepEqual(background.uncaught.map(error => error.message), ['boom', 'boom again']);
        assert.throws(end, failure => failure instanceof AggregateError && failure.errors.map(error => error.message).join() === 'boom,boom again');
    });

    test('tabs.sendMessage reaches the page of that tab alone, and its sender is the background (README "Messages and ports"; BEHAVIOR-CREATE-TABS.md §22, §56)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'x'}, {name: 'p', url: '/manage/manage.html'}]}]});
        const background = profile.addon.background();
        const popup = profile.addon.open('/popup/popup.html');
        const options = profile.addon.open('/options/options.html');
        const manage = profile.addon.open('/manage/manage.html', {tabId: profile.tab('p')});
        const {origin} = profile.addon;
        const called = [];

        for (const [title, {browser}] of Object.entries({background, popup, options})) {
            browser.runtime.onMessage.addListener(() => void called.push(title));
        }

        manage.browser.runtime.onMessage.addListener((message, sender) => {
            called.push(['manage', sender]);

            return Promise.resolve('manage');
        });

        assert.equal(await background.browser.tabs.sendMessage(profile.tab('p'), {}), 'manage');
        await profile.settled();

        assert.deepEqual(called, [['manage', {id: ADDON_ID, url: `${origin}/_generated_background_page.html`, origin, envType: 'addon_child'}]]);
    });

    test('tabs.sendMessage to a tab whose page is gone: closed, discarded, removed, sent to another address (README "Messages and ports"; the Firefox sources: ExtensionParent.sys.mjs, getTopBrowsingContextId)', async t => {
        const names = ['closed', 'discarded', 'removed', 'navigated'];
        const profile = launch(t, {windows: [{tabs: [{name: 'x'}, ...names.map(name => ({name, url: '/manage/manage.html'}))]}]});
        const background = profile.addon.background();
        const {tabs} = background.browser;
        const pages = new Map(names.map(name => [name, profile.addon.open('/manage/manage.html', {tabId: profile.tab(name)})]));
        const called = [];

        for (const [name, page] of pages) {
            page.browser.runtime.onMessage.addListener(() => {
                called.push(name);

                return Promise.resolve(name);
            });
        }

        pages.get('closed').close();
        await tabs.discard(profile.tab('discarded'));
        await tabs.remove(profile.tab('removed'));
        await tabs.update(profile.tab('navigated'), {url: 'https://example.com/'});
        await profile.settled();

        const outcomes = {};

        for (const name of names) {
            outcomes[name] = await tabs.sendMessage(profile.tab(name), {}).then(answer => `answered ${answer}`, error => error.message);
        }

        assert.deepEqual(outcomes, Object.fromEntries(names.map(name => [name, NO_RECEIVER])));
        assert.deepEqual(called, []);
    });

    test('a content script hears no message of a page of the add-on or of another content script (README "Messages and ports"; MDN runtime.sendMessage)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://example.org/a'}, {name: 'b', url: 'https://example.org/b'}]}]});
        const background = profile.addon.background();
        const scriptA = profile.addon.contentScript(profile.tab('a'));
        const scriptB = profile.addon.contentScript(profile.tab('b'));
        const called = [];

        for (const [title, script] of Object.entries({scriptA, scriptB})) {
            script.browser.runtime.onMessage.addListener(() => {
                called.push(title);

                return Promise.resolve(title);
            });
        }

        await assert.rejects(background.browser.runtime.sendMessage({}), {message: NO_RECEIVER});
        await assert.rejects(scriptA.browser.runtime.sendMessage({}), {message: NO_RECEIVER});
        await profile.settled();

        assert.deepEqual(called, []);
    });

    test('a port of the background does not reach a content script: nobody takes it, it is refused two trips later (README "Messages and ports"; MDN runtime.connect)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'web', url: 'https://example.org/'}]}]});
        const background = profile.addon.background();
        const script = profile.addon.contentScript(profile.tab('web'));
        const log = [];

        script.browser.runtime.onConnect.addListener(port => log.push(`the script: runtime.onConnect ${port.name}`));

        const port = background.browser.runtime.connect({name: 'x'});
        const connected = profile.time;

        port.onDisconnect.addListener(() => log.push(`the background: port.onDisconnect ${profile.time - connected} ms after the connect, port.error: ${port.error?.message}`));
        await profile.settled();

        assert.deepEqual(log, [`the background: port.onDisconnect 2 ms after the connect, port.error: ${NO_RECEIVER}`]);
    });

    test('a disconnect made by the end that took the port: told once to the other end, with port.error null, not to the end that made it (README "Messages and ports"; BEHAVIOR-CREATE-TABS.md §63)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const log = [];
        let backgroundPort = null;

        background.browser.runtime.onConnect.addListener(port => {
            backgroundPort = port;
            port.onDisconnect.addListener(() => log.push('the background: port.onDisconnect'));
        });

        const port = page.browser.runtime.connect({name: 'page'});

        port.onDisconnect.addListener(disconnected => log.push(`the page: port.onDisconnect, port.error: ${disconnected.error}`));
        await profile.settled();

        backgroundPort.disconnect();
        await profile.settled();

        assert.deepEqual(log, ['the page: port.onDisconnect, port.error: null']);
        assert.throws(() => port.postMessage({}), /Attempt to postMessage on disconnected port/);
        assert.throws(() => backgroundPort.postMessage({}), /Attempt to postMessage on disconnected port/);
    });

    test('a port two contexts took: a message reaches each end with a copy of its own, and each answers (README "Messages and ports")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const options = profile.addon.open('/options/options.html');
        const popup = profile.addon.open('/popup/popup.html');
        const got = [];

        for (const [title, {browser}] of Object.entries({background, options})) {
            browser.runtime.onConnect.addListener(port => port.onMessage.addListener(message => {
                const saw = message.touched ?? 'nothing';

                message.touched = title;
                port.postMessage({from: title, saw, n: message.n});
            }));
        }

        const port = popup.browser.runtime.connect({name: 'popup'});

        port.onMessage.addListener(message => void got.push(message));
        await profile.settled();

        port.postMessage({n: 1});
        await profile.settled();

        assert.deepEqual(got.sort((a, b) => a.from.localeCompare(b.from)), [{from: 'background', saw: 'nothing', n: 1}, {from: 'options', saw: 'nothing', n: 1}]);
    });

    test('addListener twice is one listener; removeListener removes it; added again after a removal it takes the new arguments (the Firefox sources: ExtensionChild.sys.mjs, ProxyAPIImplementation)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', url: 'https://a.example/'}, {name: 'b', url: 'https://b.example/'}]}]});
        const {tabs} = profile.addon.background().browser;
        const changes = [];
        let created = 0;
        const onCreated = () => created++;
        const onUpdated = (tabId, changeInfo) => changes.push(Object.keys(changeInfo));

        // twice is once
        tabs.onCreated.addListener(onCreated);
        tabs.onCreated.addListener(onCreated);
        await tabs.create({});
        await profile.settled();

        assert.equal(created, 1);

        // one removal removes it
        tabs.onCreated.removeListener(onCreated);
        await tabs.create({});
        await profile.settled();

        assert.equal(created, 1);
        assert.equal(tabs.onCreated.hasListener(onCreated), false);

        // added again after a removal: the arguments of the new addListener
        tabs.onUpdated.addListener(onUpdated, {properties: ['pinned']});
        tabs.onUpdated.removeListener(onUpdated);
        tabs.onUpdated.addListener(onUpdated, {properties: ['mutedInfo']});
        await tabs.update(profile.tab('b'), {pinned: true});
        await tabs.update(profile.tab('b'), {muted: true});
        await profile.settled();

        assert.deepEqual(changes, [['mutedInfo']]);
    });

    test('a listener added while its event is delivered does not get that event, and gets the next one (README "The time")', async t => {
        const profile = launch(t);
        const {tabs} = profile.addon.background().browser;
        const log = [];
        const second = () => log.push('L2');

        tabs.onCreated.addListener(() => {
            log.push('L1');
            tabs.onCreated.addListener(second);
        });

        await tabs.create({});
        await profile.settled();

        assert.deepEqual(log, ['L1']);

        await tabs.create({});
        await profile.settled();

        assert.deepEqual(log, ['L1', 'L1', 'L2']);
    });

    test('an event or a message on its way does not run a listener of a page closed meanwhile (README "Contexts")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const called = [];

        page.browser.tabs.onCreated.addListener(() => called.push('tabs.onCreated'));
        page.browser.runtime.onMessage.addListener(() => void called.push('runtime.onMessage'));

        const created = background.browser.tabs.create({});

        background.browser.runtime.sendMessage({}).catch(() => {});
        page.close();
        await created;
        await profile.settled();

        assert.deepEqual(called, []);
        assert.deepEqual(page.uncaught, []);
    });

    test('the limit of what the browser reads from a host is 1048576 bytes of its JSON, the edge passes, UTF-8 counts in bytes (the Firefox sources: NativeMessaging.sys.mjs, _startRead)', async t => {
        const profile = launch(t, {permissions: ['nativeMessaging']});
        const {runtime} = profile.addon.background().browser;
        const refused = 'Native application tried to send a message of 1048577 bytes, which exceeds the limit of 1048576 bytes.';
        const heard = [];

        // props of the test: {"data":"…"} is 11 bytes around the string
        profile.host('edge', () => ({data: 'x'.repeat(1048576 - 11)}));
        profile.host('over', () => ({data: 'x'.repeat(1048577 - 11)}));
        profile.host('utf8', () => ({data: 'я'.repeat((1048577 - 11) / 2)}));

        assert.equal((await runtime.sendNativeMessage('edge', {})).data.length, 1048576 - 11);
        await assert.rejects(runtime.sendNativeMessage('over', {}), {message: refused});
        await assert.rejects(runtime.sendNativeMessage('utf8', {}), {message: refused});

        const port = runtime.connectNative('edge');

        port.onMessage.addListener(message => heard.push(message.data.length));
        port.onDisconnect.addListener(() => heard.push('disconnected'));
        port.postMessage({});
        await profile.settled();
        port.postMessage({});
        await profile.settled();

        assert.deepEqual(heard, [1048576 - 11, 1048576 - 11]);
        assert.equal(port.error, null);
    });

    test('the message and the answer of a host travel as JSON both ways (README "The host and the network")', async t => {
        const profile = launch(t, {permissions: ['nativeMessaging']});
        const {runtime} = profile.addon.background().browser;
        const got = [];

        // a prop of the test: what the host answers
        profile.host('h', message => {
            got.push(message);

            return {d: new Date(0), n: NaN, list: [undefined], nested: {u: undefined}};
        });

        const answer = await runtime.sendNativeMessage('h', {d: new Date(0), n: Infinity, m: new Map([[1, 2]])});

        assert.deepEqual(got, [{d: '1970-01-01T00:00:00.000Z', n: null, m: {}}]);
        assert.deepEqual(answer, {d: '1970-01-01T00:00:00.000Z', n: null, list: [null], nested: {}});
    });

    test('another extension switched off and on again: no receiver while off, its handler answers again once on (README "Another extension")', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other'}, {id: OFF_ID, name: 'Off', enabled: false}]});
        const {runtime} = profile.addon.background().browser;

        // props of the test: what the extensions answer
        profile.extension(OTHER_ID).onMessage(() => 'other');
        profile.extension(OFF_ID).onMessage(() => 'off');

        // switched off from the start, then on
        await assert.rejects(runtime.sendMessage(OFF_ID, {a: 1}), {message: NO_RECEIVER});
        assert.throws(() => profile.extension(OFF_ID).sendMessage({}), /is disabled/);

        profile.user.enableExtension(OFF_ID);
        await profile.settled();

        assert.equal(await runtime.sendMessage(OFF_ID, {a: 1}), 'off');

        // switched off and on again
        profile.user.disableExtension(OTHER_ID);
        await profile.settled();

        await assert.rejects(runtime.sendMessage(OTHER_ID, {a: 1}), {message: NO_RECEIVER});

        profile.user.enableExtension(OTHER_ID);
        await profile.settled();

        assert.equal(await runtime.sendMessage(OTHER_ID, {a: 1}), 'other');
    });

    test('the user removes another extension: the loaded tabs on its pages close before onUninstalled, the discarded ones stay on the old uuid, installed again it has a new one (BEHAVIOR-CREATE-TABS.md §49, R28.11)', async t => {
        const scene = await otherPagesScene(t);
        const {profile, browser, names, origin, url} = scene;
        const heard = [];

        browser.tabs.onRemoved.addListener((tabId, {isWindowClosing}) => heard.push(`tabs.onRemoved  ${names.get(tabId)}  isWindowClosing:${isWindowClosing}`));
        browser.tabs.onCreated.addListener(tab => heard.push(`tabs.onCreated  ${tab.url}`));
        browser.management.onUninstalled.addListener(({id}) => heard.push(`management.onUninstalled  ${id}`));
        browser.management.onInstalled.addListener(({id}) => heard.push(`management.onInstalled  ${id}`));

        profile.user.removeExtension(OTHER_ID);
        await profile.settled();

        assert.deepEqual(heard.splice(0), [
            'tabs.onRemoved  loaded  isWindowClosing:false',
            'tabs.onRemoved  hidden  isWindowClosing:false',
            `management.onUninstalled  ${OTHER_ID}`,
        ]);

        const discarded = async () => (await browser.tabs.query({discarded: true})).map(tab => [names.get(tab.id), tab.url, tab.hidden]);

        assert.deepEqual(await discarded(), [['lazy', url, false], ['hiddenlazy', url, true]]);

        profile.user.installExtension({id: OTHER_ID, name: 'Other'});
        await profile.wait(50);

        const [newOrigin] = (await browser.management.get(OTHER_ID)).hostPermissions;

        assert.deepEqual(heard, [`management.onInstalled  ${OTHER_ID}`]);
        assert.match(newOrigin, /^moz-extension:\/\/[^/]+\/\*$/);
        assert.notEqual(newOrigin, origin);
        assert.deepEqual(await discarded(), [['lazy', url, false], ['hiddenlazy', url, true]]);
    });

    test('the user enables another extension after a disable: no closed tab comes back, the discarded ones stay, the uuid is the same (BEHAVIOR-CREATE-TABS.md §48, R28.10)', async t => {
        const scene = await otherPagesScene(t);
        const {profile, browser, names, origin, url} = scene;
        const heard = [];

        profile.user.disableExtension(OTHER_ID);
        await profile.settled();

        browser.tabs.onCreated.addListener(tab => heard.push(`tabs.onCreated  ${tab.url}`));
        browser.tabs.onRemoved.addListener(tabId => heard.push(`tabs.onRemoved  ${names.get(tabId)}`));
        browser.management.onEnabled.addListener(({id}) => heard.push(`management.onEnabled  ${id}`));

        profile.user.enableExtension(OTHER_ID);
        await profile.settled();

        assert.deepEqual(heard, [`management.onEnabled  ${OTHER_ID}`]);
        assert.deepEqual((await browser.tabs.query({windowId: scene.windowId})).map(tab => [names.get(tab.id), tab.url, tab.discarded, tab.hidden]), [
            ['x', urlOf('x'), false, false],
            ['lazy', url, true, false],
            ['hiddenlazy', url, true, true],
        ]);
        assert.deepEqual((await browser.management.get(OTHER_ID)).hostPermissions, [origin]);
    });

    test('the handler of another extension gets the sender of the background and of a page of the add-on (README "Another extension", "Messages and ports")', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other'}]});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const {origin} = profile.addon;
        const tab = await page.browser.tabs.getCurrent();
        const senders = [];

        // a prop of the test: the other extension records the sender
        profile.extension(OTHER_ID).onMessage((message, sender) => {
            senders.push(sender);

            return 'ok';
        });

        await background.browser.runtime.sendMessage(OTHER_ID, {from: 'background'});
        await page.browser.runtime.sendMessage(OTHER_ID, {from: 'page'});

        assert.deepEqual(senders, [
            {id: ADDON_ID, url: `${origin}/_generated_background_page.html`, origin, envType: 'addon_child'},
            {id: ADDON_ID, url: `${origin}/options/options.html`, origin, envType: 'addon_child', tab, frameId: 0, windowId: tab.windowId},
        ]);
    });

    test('the branches of messaging that are not modeled throw NotModeledError, or the profile records it (README "Coverage")', async t => {
        const profile = launch(t, {permissions: ['nativeMessaging'], extensions: [{id: OTHER_ID, name: 'Other'}], windows: [{tabs: [{name: 'web', url: 'https://example.org/'}]}]});
        const background = profile.addon.background();
        const {runtime, tabs} = background.browser;

        throwsNotModeled(profile, () => runtime.connect(OTHER_ID), /"runtime\.connect" is not modeled.*another extension/);
        throwsNotModeled(profile, () => tabs.sendMessage(profile.tab('web'), {}, {frameId: 0}), /"tabs\.sendMessage" is not modeled.*options/);
        throwsNotModeled(profile, () => runtime.onConnectExternal.addListener(() => {}), /runtime\.onConnectExternal/);

        // a port of a host that fails: there is no call of the add-on to throw into
        profile.host('failing_host', () => {
            throw new Error('the host fails');
        });

        const before = profile.notModeled.length;
        const port = runtime.connectNative('failing_host');

        port.postMessage({});
        await profile.settled();

        takeNotModeled(profile, before, /a host that fails/);
    });

    test('a message a structured clone cannot copy is not modeled, by runtime.sendMessage and by a port (README "Contexts")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const called = [];

        background.browser.runtime.onMessage.addListener(() => void called.push('runtime.onMessage'));
        background.browser.runtime.onConnect.addListener(port => port.onMessage.addListener(() => called.push('port.onMessage')));

        const port = page.browser.runtime.connect({name: 'page'});

        await profile.settled();

        throwsNotModeled(profile, () => page.browser.runtime.sendMessage({run() {}}), /structured clone/);
        throwsNotModeled(profile, () => port.postMessage({run() {}}), /structured clone/);
        await profile.settled();

        assert.deepEqual(called, []);
    });

    test('a message and its answer keep what a structured clone keeps: a Date, a Map, a key of undefined (README "Contexts")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const tagsOf = value => [
            Object.prototype.toString.call(value.d),
            value.d.getTime(),
            Object.prototype.toString.call(value.m),
            [...value.m],
            Object.hasOwn(value, 'u'),
            value.u,
        ];
        const seen = [];

        background.browser.runtime.onMessage.addListener(message => {
            seen.push(tagsOf(message));

            return Promise.resolve({d: new background.Date(0), m: new Map([[1, 2]]), u: undefined});
        });

        const answer = await page.browser.runtime.sendMessage({d: new Date(0), m: new Map([[1, 2]]), u: undefined});
        const kept = ['[object Date]', 0, '[object Map]', [[1, 2]], true, undefined];

        assert.deepEqual(seen, [kept]);
        assert.deepEqual(tagsOf(answer), kept);
    });

    test('runtime.sendMessage with a callback and no receiver: the callback gets no argument and runtime.lastError while it runs (README "The schemas of Firefox"; ExtensionCommon.sys.mjs, wrapPromise)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {runtime} = background.browser;
        const seen = [];

        assert.equal(runtime.sendMessage({}, (...args) => seen.push([args.length, runtime.lastError?.message])), undefined);
        await profile.settled();

        assert.deepEqual(seen, [[0, NO_RECEIVER]]);
        assert.equal(runtime.lastError, null);
        assert.deepEqual(background.uncaught, []);
    });

    test('profile.fail of runtime.sendNativeMessage does not run the host, and profile.calls keeps the error (README "The tools of a test")', async t => {
        const profile = launch(t, {permissions: ['nativeMessaging']});
        const {runtime} = profile.addon.background().browser;
        const boom = new Error('boom');
        const got = [];

        // a prop of the test: what the host answers
        profile.host('h', message => {
            got.push(message);

            return {ok: true};
        });
        profile.fail('runtime.sendNativeMessage', boom);

        await assert.rejects(runtime.sendNativeMessage('h', {n: 1}), error => error === boom);

        assert.deepEqual(got, []);
        assert.deepEqual(await runtime.sendNativeMessage('h', {n: 2}), {ok: true});
        assert.deepEqual(got, [{n: 2}]);

        const calls = profile.calls('runtime.sendNativeMessage');

        assert.equal(calls.length, 2);
        assert.equal(calls[0].error, boom);
        assert.deepEqual(calls[1].result, {ok: true});
    });

    test('sendResponse called twice gives its first value; sendResponse with no value is an answer of undefined (BEHAVIOR-LISTENERS.md §3)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const cases = {
            'twice': [(message, sender, sendResponse) => {
                sendResponse('a');
                sendResponse('b');
            }],
            'empty': [(message, sender, sendResponse) => void sendResponse(), () => Promise.resolve('L2')],
        };

        for (const index of [0, 1]) {
            background.browser.runtime.onMessage.addListener((message, sender, sendResponse) => cases[message.ask][index]?.(message, sender, sendResponse));
        }

        assert.equal(await page.browser.runtime.sendMessage({ask: 'twice'}), 'a');
        assert.equal(await page.browser.runtime.sendMessage({ask: 'empty'}), undefined);
    });

    test('the sender is one object for the listeners of a context, as the message is (BEHAVIOR-LISTENERS.md §10; README "How to add a method or an event", sharedArgs)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        background.browser.runtime.onMessage.addListener((message, sender) => void (sender.touched = 1));
        background.browser.runtime.onMessage.addListener((message, sender) => Promise.resolve(sender.touched ?? 'nothing'));

        assert.equal(await page.browser.runtime.sendMessage({}), 1);
    });

    test('the gestures of another extension: a new install, a removed extension as the target of a tool, management.get of a disabled one (README "The user", "The tools of a test"; MDN management.get)', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other'}, {id: THIRD_ID, name: 'Third'}]});
        const {management} = profile.addon.background().browser;
        const heard = [];

        management.onInstalled.addListener(info => heard.push(`onInstalled ${info.id} enabled:${info.enabled}`));

        // a new install: 50 ms later the list tells it, enabled with an origin of its own
        profile.user.installExtension({id: 'new@browser-stub', name: 'New'});
        await profile.wait(50);

        const installed = (await management.getAll()).find(info => info.id === 'new@browser-stub');

        assert.deepEqual(heard, ['onInstalled new@browser-stub enabled:true']);
        assert.equal(installed.enabled, true);
        assert.match(installed.hostPermissions[0], /^moz-extension:\/\/[^/]+\/\*$/);

        // a removed extension is not one of the profile for a tool
        profile.user.removeExtension(OTHER_ID);
        await profile.settled();

        assert.throws(() => profile.extension(OTHER_ID).sendMessage({}), new RegExp(RegExp.escape(OTHER_ID)));

        // a disabled one: no hostPermissions
        profile.user.disableExtension(THIRD_ID);
        await profile.settled();

        const disabled = await management.get(THIRD_ID);

        assert.deepEqual([disabled.enabled, disabled.hostPermissions], [false, undefined]);
    });
});

describe('Storage, i18n and the life of the add-on', () => {
    // the next background, with listeners of runtime.onInstalled and runtime.onStartup added at once: what its start told it once
    // the profile settled
    async function startOf(profile) {
        const background = profile.addon.background();
        const heard = [];

        background.browser.runtime.onInstalled.addListener(details => heard.push(details));
        background.browser.runtime.onStartup.addListener(() => heard.push('onStartup'));
        await profile.settled();

        return {background, heard};
    }

    test('localStorage lives through a reload, a write made at the unload of a page included (README "A reload, a disable, a restart"; BEHAVIOR-LIFECYCLE.md §3, §9)', async t => {
        const profile = launch(t, {temporary: true, localStorage: {seed: '1'}});
        const {addon} = profile;
        const background = addon.background();
        const page = addon.open('/options/options.html');
        const expected = {seed: '1', before: 'b', atUnload: 'yes'};

        page.self.addEventListener('unload', () => page.localStorage.setItem('atUnload', 'yes'));
        background.localStorage.before = 'b';
        await addon.reload();

        const next = addon.background();

        assert.deepEqual({...next.localStorage}, expected);
        assert.deepEqual(profile.snapshot().localStorage, expected);

        // the same through runtime.reload()
        const second = addon.open('/options/options.html');

        second.self.addEventListener('unload', () => second.localStorage.setItem('atSecondUnload', 'yes'));
        next.browser.runtime.reload();
        await profile.settled();

        const third = addon.background();

        assert.deepEqual({...third.localStorage}, {...expected, atSecondUnload: 'yes'});
        assert.deepEqual(profile.snapshot().localStorage, {...expected, atSecondUnload: 'yes'});
    });

    test('a listener of runtime.onInstalled added after an answer of the browser misses the event (README "runtime.onInstalled"; BEHAVIOR-LIFECYCLE.md §2)', async t => {
        const firstAnswers = {
            'storage.local.get': browser => browser.storage.local.get(),
            'runtime.getPlatformInfo': browser => browser.runtime.getPlatformInfo(),
        };

        for (const [label, firstAnswer] of Object.entries(firstAnswers)) {
            const profile = launch(t, {installed: {reason: 'install'}});
            const {browser} = profile.addon.background();
            const heard = [];

            await firstAnswer(browser);
            browser.runtime.onInstalled.addListener(details => heard.push(details));
            await profile.settled();

            assert.deepEqual(heard, [], label);
        }

        // the control: a listener added before the answer gets it
        const profile = launch(t, {installed: {reason: 'install'}});
        const {browser} = profile.addon.background();
        const heard = [];

        browser.runtime.onInstalled.addListener(details => heard.push(details));
        await browser.storage.local.get();
        await profile.settled();

        assert.deepEqual(heard, [{reason: 'install', temporary: false}]);
    });

    test('a module imported right after the background opens, which subscribes at its top level after an import of its own, gets runtime.onInstalled (README "runtime.onInstalled", "Contexts")', async t => {
        const profile = launch(t, {temporary: true});
        const background = profile.addon.background();

        await background.import('/js/probe-installed.js');
        await profile.settled();

        assert.deepEqual(structuredClone(background.self.heard), [{reason: 'update', previousVersion: ADDON_VERSION, temporary: true}]);
    });

    test('runtime.onStartup comes to the first background of a launch without installed and temporary alone, and to no background after a reload (README "runtime.onStartup"; MDN)', async t => {
        const rows = [
            [{installed: {reason: 'install'}}, [{reason: 'install', temporary: false}]],
            [{installed: {reason: 'update', previousVersion: '1.0'}}, [{reason: 'update', previousVersion: '1.0', temporary: false}]],
            [{temporary: true}, [{reason: 'update', previousVersion: ADDON_VERSION, temporary: true}]],
        ];

        for (const [options, expected] of rows) {
            assert.deepEqual((await startOf(launch(t, options))).heard, expected, JSON.stringify(options));
        }

        // an installed add-on started with the browser, then reloaded
        const installed = launch(t);

        assert.deepEqual((await startOf(installed)).heard, ['onStartup']);
        await installed.addon.reload();
        assert.deepEqual((await startOf(installed)).heard, [], 'the reload of an installed add-on');

        // a temporary add-on reloaded
        const temporary = launch(t, {temporary: true});

        await startOf(temporary);
        await temporary.addon.reload();
        assert.deepEqual((await startOf(temporary)).heard, [{reason: 'update', previousVersion: ADDON_VERSION, temporary: true}], 'the reload of a temporary add-on');
    });

    test('a reload closes the loaded tabs on the pages of the add-on, keeps the discarded one, and tells the old background nothing of them (README "A reload, a disable, a restart"; BEHAVIOR-LIFECYCLE.md §9)', async t => {
        const profile = launch(t, {
            temporary: true,
            windows: [{
                tabs: [
                    {name: 'x', active: true, url: 'https://example.com/'},
                    {name: 'opt', url: '/options/options.html'},
                    {name: 'man', url: '/manage/manage.html', hidden: true},
                    {name: 'disc', url: '/manage/manage.html', discarded: true},
                ],
            }],
        });
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html', {tabId: profile.tab('opt')});
        const removed = [];

        background.browser.tabs.onRemoved.addListener(tabId => removed.push(tabId));
        await profile.addon.reload();

        const next = profile.addon.background();
        const tabs = await next.browser.tabs.query({});

        assert.deepEqual(removed, [], 'the old background hears no tabs.onRemoved (§9)');
        assert.equal(page.closed, true);
        assert.deepEqual(tabs.map(tab => tab.id), [profile.tab('x'), profile.tab('disc')]);
        assert.deepEqual([tabs[1].discarded, tabs[1].url], [true, `${profile.addon.origin}/manage/manage.html`]);
    });

    test('disable and enable: the alarms, the notifications, the menus and the values of the button are gone, the loaded tab on a page of the add-on closes, the discarded one stays (README "A reload, a disable, a restart")', async t => {
        const profile = launch(t, {
            windows: [{
                tabs: [
                    {name: 'x', active: true, url: 'https://example.com/'},
                    {name: 'opt', url: '/options/options.html'},
                    {name: 'disc', url: '/manage/manage.html', discarded: true},
                ],
            }],
        });
        const {addon} = profile;
        const {browser} = addon.background();

        browser.alarms.create('a', {delayInMinutes: 1});
        await browser.notifications.create('n', NOTIFICATION);
        await createMenu(browser, {id: 'm', title: 'm'});
        await browser.browserAction.setTitle({title: 'x'});
        await browser.browserAction.setBadgeText({text: '1'});
        await profile.settled();

        await addon.disable();
        addon.enable();

        const next = addon.background();
        const fired = [];

        next.browser.alarms.onAlarm.addListener(alarm => fired.push(alarm.name));
        await profile.settled();

        assert.deepEqual(await next.browser.alarms.getAll(), []);
        assert.deepEqual(await next.browser.notifications.getAll(), {});
        assert.equal(await isMenuRegistered(next.browser, 'm'), false);
        assert.equal(await next.browser.browserAction.getTitle({}), EXTENSION_NAME);
        assert.equal(await next.browser.browserAction.getBadgeText({}), '');
        assert.deepEqual((await next.browser.tabs.query({})).map(tab => tab.id), [profile.tab('x'), profile.tab('disc')]);

        await profile.wait({minutes: 2});

        assert.deepEqual(fired, [], 'no alarm fires');
    });

    test('while the add-on is off, the shortcut of its button throws and changes nothing (README "profile.addon.disable()")', async t => {
        const profile = launch(t);

        await profile.addon.disable();

        const before = profile.snapshot();

        assert.throws(() => profile.user.pressCommand('_execute_browser_action'), /the add-on is disabled/);
        assert.deepEqual(profile.snapshot(), before);
    });

    test('at a restart every context of the add-on closes: the pages, the popup, the sidebar and the content script with the background (README "profile.restart()")', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'w', url: 'https://example.com/'}]}]});
        const {addon} = profile;
        const background = addon.background();
        const page = addon.open('/options/options.html');
        const order = [];

        addon.open('/popup/popup.html');
        addon.open('/popup/popup.html#sidebar');
        addon.contentScript(profile.tab('w'));
        background.self.addEventListener('unload', () => order.push('the background'));
        page.self.addEventListener('unload', () => order.push('the page'));
        await profile.settled();
        await profile.restart();

        assert.deepEqual(addon.contexts.map(context => context.closed), [true, true, true, true, true]);
        assert.throws(() => page.browser.storage.local.get(), /is closed/);
        assert.deepEqual(order, ['the page', 'the background']);
    });

    test('at a restart a window that closed is gone for the API, and after the last one windows.getAll throws NotModeledError (README "profile.restart()"; BEHAVIOR-LIFECYCLE.md §8)', async t => {
        const profile = launch(t, {windows: [{tabs: [{url: 'https://a.example/'}]}, {tabs: [{url: 'https://b.example/'}]}]});
        const {browser} = profile.addon.background();
        const read = [];

        browser.windows.onRemoved.addListener(async () => {
            try {
                read.push((await browser.windows.getAll()).length);
            } catch (error) {
                read.push(error.name);
            }
        });
        await profile.restart();

        assert.deepEqual(read, [1, 'NotModeledError']);
        takeNotModeled(profile, 0, /windows\.getAll/);
    });

    test('get of an empty list and of an empty object answers {} in every area, get(undefined) the whole area (BEHAVIOR-STORAGE.md §9)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}, sync: {b: 2}, session: {c: 3}}});
        const {storage} = profile.addon.background().browser;

        for (const [area, whole] of [['local', {a: 1}], ['sync', {b: 2}], ['session', {c: 3}]]) {
            assert.deepEqual(await storage[area].get([]), {}, `${area}: []`);
            assert.deepEqual(await storage[area].get({}), {}, `${area}: {}`);
            assert.deepEqual(await storage[area].get(undefined), whole, `${area}: undefined`);
        }
    });

    test('get by a name, by a list and by an object of defaults answers alike in every area: only the keys that are there, the default of the object for one that is not (BEHAVIOR-STORAGE.md §9)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}, sync: {a: 1}, session: {a: 1}}});
        const {storage} = profile.addon.background().browser;

        for (const area of ['local', 'sync', 'session']) {
            assert.deepEqual(await storage[area].get('a'), {a: 1}, `${area}: a name`);
            assert.deepEqual(await storage[area].get('absent'), {}, `${area}: a name that is not there`);
            assert.deepEqual(await storage[area].get(['a', 'absent']), {a: 1}, `${area}: a list`);
            assert.deepEqual(await storage[area].get({a: 0, absent: 'by default'}), {a: 1, absent: 'by default'}, `${area}: an object`);
        }
    });

    test('a default of undefined for a key that is not there: no key in storage.local, undefined in storage.session, null in storage.sync (BEHAVIOR-STORAGE.md §10)', async t => {
        const profile = launch(t, {storage: {local: {a: 1}, sync: {a: 1}, session: {a: 1}}});
        const {storage} = profile.addon.background().browser;
        const byUndefined = {a: undefined, absent: undefined};

        const local = await storage.local.get(byUndefined);
        const session = await storage.session.get(byUndefined);
        const sync = await storage.sync.get(byUndefined);

        assert.deepEqual(local, {a: 1});
        assert.equal(Object.hasOwn(local, 'absent'), false);
        assert.deepEqual(session, {a: 1, absent: undefined});
        assert.equal(Object.hasOwn(session, 'absent'), true);
        assert.deepEqual(sync, {a: 1, absent: null});
    });

    test('the onChanged of an area hears its own area alone, storage.onChanged every area (BEHAVIOR-STORAGE.md §3, §7, §8)', async t => {
        const profile = launch(t);
        const {storage} = profile.addon.background().browser;
        const heard = {local: [], sync: [], session: [], all: []};

        for (const area of ['local', 'sync', 'session']) {
            storage[area].onChanged.addListener(changes => heard[area].push(changes));
        }

        storage.onChanged.addListener((changes, areaName) => heard.all.push(areaName));

        for (const [area, value] of [['session', 1], ['sync', 2], ['local', 3]]) {
            await storage[area].set({k: value});
            await profile.settled();
        }

        assert.deepEqual(heard, {
            local: [{k: {oldValue: undefined, newValue: 3}}],
            sync: [{k: {newValue: 2}}],
            session: [{k: {oldValue: undefined, newValue: 1}}],
            all: ['session', 'sync', 'local'],
        });
    });

    test('a page of the add-on hears the events of storage.session, of its own write too, after the answer (README "browser.storage"; BEHAVIOR-STORAGE.md §4, §5, §7)', async t => {
        const profile = launch(t);
        const contexts = {background: profile.addon.background(), page: profile.addon.open('/options/options.html')};
        const kept = {background: [], page: []};
        const change = {s: {oldValue: undefined, newValue: 1}};

        for (const [name, {browser}] of Object.entries(contexts)) {
            browser.storage.onChanged.addListener((changes, areaName) => kept[name].push(['onChanged', changes, areaName]));
            browser.storage.session.onChanged.addListener(changes => kept[name].push(['session.onChanged', changes]));
        }

        contexts.page.browser.storage.session.set({s: 1}).then(() => kept.page.push('set resolved'));
        await profile.settled();

        assert.deepEqual(kept, {
            background: [['onChanged', change, 'session'], ['session.onChanged', change]],
            page: ['set resolved', ['onChanged', change, 'session'], ['session.onChanged', change]],
        });
    });

    test('a content script writes storage.local: its answer comes first, it hears its own events, and the background hears them (README "browser.storage", "Contexts")', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'w', url: 'https://example.com/'}]}]});
        const background = profile.addon.background();
        const script = profile.addon.contentScript(profile.tab('w'));
        const inScript = [];
        const inBackground = [];

        background.browser.storage.local.onChanged.addListener(changes => inBackground.push(changes));
        script.browser.storage.onChanged.addListener((changes, areaName) => inScript.push(`onChanged ${areaName}`));
        script.browser.storage.local.onChanged.addListener(() => inScript.push('local.onChanged'));
        script.browser.storage.local.set({c: 1}).then(() => inScript.push('set resolved'));
        await profile.settled();

        assert.deepEqual(inScript, ['set resolved', 'onChanged local', 'local.onChanged']);
        assert.deepEqual(inBackground, [{c: {oldValue: undefined, newValue: 1}}]);
        assert.deepEqual(await script.browser.storage.local.get('c'), {c: 1});
    });

    test('the answer of a write comes before its events: storage.session.set, storage.sync.set, storage.local.remove (README "browser.storage")', async t => {
        const profile = launch(t, {storage: {local: {r: 1}}});
        const {storage} = profile.addon.background().browser;
        const log = [];
        const writes = [
            ['session', () => storage.session.set({k: 1})],
            ['sync', () => storage.sync.set({k: 1})],
            ['local', () => storage.local.remove('r')],
        ];

        storage.onChanged.addListener((changes, areaName) => log.push(`onChanged ${areaName}`));

        for (const [area, write] of writes) {
            write().then(() => log.push('resolved'));
            await profile.settled();

            assert.deepEqual(log.splice(0), ['resolved', `onChanged ${area}`], area);
        }
    });

    test('clear of a storage area tells the removal of every key of it, clear of an empty area tells nothing (MDN; the Firefox sources: ExtensionStorage.sys.mjs, ExtensionStorageSync.sys.mjs)', async t => {
        const profile = launch(t, {storage: {session: {a: 1, b: 2}, sync: {c: 3}}});
        const {storage} = profile.addon.background().browser;
        const heard = [];

        storage.onChanged.addListener((changes, areaName) => heard.push([areaName, changes]));

        for (const area of ['session', 'sync', 'local']) {
            await storage[area].clear();
            await profile.settled();
        }

        assert.deepEqual(heard, [
            ['session', {a: {oldValue: 1}, b: {oldValue: 2}}],
            ['sync', {c: {oldValue: 3}}],
        ]);
        assert.deepEqual(await storage.session.get(), {});
        assert.deepEqual(await storage.sync.get(), {});
    });

    test('every listener of storage gets a copy of its own of the change (README "How to add a method or an event"; BEHAVIOR-LISTENERS.md §11)', async t => {
        const profile = launch(t);
        const {local} = profile.addon.background().browser.storage;
        const seen = [];

        local.onChanged.addListener(changes => void changes.k.newValue.list.push('x'));
        local.onChanged.addListener(changes => void seen.push(structuredClone(changes.k.newValue)));
        await local.set({k: {list: [1]}});
        await profile.settled();

        assert.deepEqual(seen, [{list: [1]}]);
        assert.deepEqual(await local.get('k'), {k: {list: [1]}});
    });

    test('a page that writes and closes before the answer still lands its write, and its call never settles (README "How to add a method or an event", "Contexts")', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = [];
        let outcome = 'pending';

        background.browser.storage.local.onChanged.addListener(changes => heard.push(changes));

        const write = page.browser.storage.local.set({k: 1});

        page.close();
        write.then(() => outcome = 'resolved', () => outcome = 'rejected');
        await profile.settled();

        assert.deepEqual(heard, [{k: {oldValue: undefined, newValue: 1}}]);
        assert.deepEqual(await background.browser.storage.local.get('k'), {k: 1});
        assert.equal(outcome, 'pending');
    });

    test('a background opened seconds after the launch still gets runtime.onInstalled (README "runtime.onInstalled"; BEHAVIOR-LIFECYCLE.md §2)', async t => {
        const profile = launch(t, {installed: {reason: 'update', previousVersion: '1.0'}});

        await profile.wait({seconds: 5});

        assert.deepEqual((await startOf(profile)).heard, [{reason: 'update', previousVersion: '1.0', temporary: false}]);
    });

    test('runtime.reload() called from a page acts as from the background (README "A reload, a disable, a restart"; BEHAVIOR-LIFECYCLE.md §1, §9, §10)', async t => {
        const profile = launch(t, {temporary: true, storage: {session: {s: 1}}});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const log = [];

        background.self.addEventListener('unload', () => log.push('the background unloads'));
        page.self.addEventListener('unload', () => log.push('the page unloads'));

        assert.equal(page.browser.runtime.reload(), undefined);

        await profile.settled();

        assert.deepEqual(log, ['the page unloads', 'the background unloads']);

        const {background: next, heard} = await startOf(profile);

        assert.deepEqual(heard, [{reason: 'update', previousVersion: ADDON_VERSION, temporary: true}]);
        assert.deepEqual(await next.browser.storage.session.get(), {});
    });

    test('a disable shows the hidden tabs with no event for anybody and closes the page before the background (README "profile.addon.disable()"; the Firefox sources: ext-tabs.js, onDisable)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a'}, {name: 'h', hidden: true}]}]});
        const {addon} = profile;
        const background = addon.background();
        const page = addon.open('/options/options.html');
        const log = [];

        for (const [name, context] of [['background', background], ['page', page]]) {
            context.browser.tabs.onUpdated.addListener((tabId, changeInfo) => log.push(`${name} tabs.onUpdated ${JSON.stringify(changeInfo)}`));
            context.self.addEventListener('unload', () => log.push(`${name} unloads`));
        }

        await addon.disable();
        addon.enable();

        const next = addon.background();

        next.browser.tabs.onUpdated.addListener((tabId, changeInfo) => log.push(`next tabs.onUpdated ${JSON.stringify(changeInfo)}`));
        await profile.settled();

        assert.deepEqual(log, ['page unloads', 'background unloads']);
        assert.deepEqual((await next.browser.tabs.query({})).map(tab => [tab.id, tab.hidden]), [[profile.tab('a'), false], [profile.tab('h'), false]]);
    });

    test('i18n.getMessage: the placeholders are replaced at the parse, case-insensitively, an unknown one by nothing; $1…$n at the call, past the substitutions by nothing; a run of $ loses its first one; a substitution that is no array is wrapped (the Firefox sources: ExtensionCommon.sys.mjs, LocaleData.addLocale, localizeMessage)', t => {
        const {i18n} = launch(t, {locale: 'eo'}).addon.background().browser;
        const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];

        assert.deepEqual([
            i18n.getMessage('ph'),
            i18n.getMessage('dollars'),
            i18n.getMessage('many', ['a']),
            i18n.getMessage('many', 'a'),
            i18n.getMessage('many', digits),
            i18n.getMessage('plain', ['x']),
        ], ['A cat and ', 'cost $5 and $$', 'a--', 'a--', '1-2-10', 'no subs']);
    });

    test('@@extension_id is the uuid of the add-on, and a page and a content script translate as the background does (the Firefox sources: LocaleData; README "Contexts")', async t => {
        const profile = launch(t, {locale: 'de', windows: [{tabs: [{name: 'w', url: 'https://example.com/'}]}]});
        const contexts = [
            profile.addon.background(),
            profile.addon.open('/options/options.html'),
            profile.addon.contentScript(profile.tab('w')),
        ];

        for (const {browser, view} of contexts) {
            assert.deepEqual(
                [browser.i18n.getMessage('@@extension_id'), browser.i18n.getMessage('openSettings'), browser.i18n.getUILanguage()],
                [profile.addon.uuid, messagesOf('de').openSettings.message, 'de'],
                view,
            );
        }
    });

    test('a browser locale the add-on has no language for falls to its default_locale (the Firefox sources: LocaleData.getAvailableLocales)', t => {
        // the add-on has en, de, de_CH, fr, pt_BR and eo: no ja
        const {browser} = launch(t, {locale: 'ja'}).addon.background();

        assert.deepEqual(
            [browser.i18n.getMessage('openSettings'), browser.i18n.getUILanguage(), browser.i18n.getMessage('@@ui_locale'), browser.runtime.getManifest().name],
            [messagesOf('en').openSettings.message, 'ja', 'ja', EXTENSION_NAME],
        );
    });

    test('a write of undefined is not modeled, in storage.local and in storage.sync, and changes nothing (README "not modeled")', t => {
        const profile = launch(t);
        const {storage} = profile.addon.background().browser;
        const before = profile.snapshot();

        throwsNotModeled(profile, () => storage.local.set({a: undefined}), /a write without a key, or of undefined/);
        throwsNotModeled(profile, () => storage.sync.set({a: undefined}), /a write without a key, or of undefined/);
        assert.deepEqual(profile.snapshot(), before);
    });

    test('get with keys of a form the schema refuses throws the error of the schema (README "The schemas of Firefox"; the Firefox sources: Schemas.sys.mjs, checkParameters, SubModuleType)', t => {
        const profile = launch(t);
        const {local} = profile.addon.background().browser.storage;

        throwsSchemaError(() => local.get(5), 'Incorrect argument types for storage.StorageArea.get.');
        throwsSchemaError(() => local.get([1]), /^Type error for parameter keys \(.+\) for storage\.StorageArea\.get\.$/);
        assert.deepEqual(profile.notModeled, []);
    });

    test('launch refuses a manifest the browser does not install, locales without default_locale; a file in _locales is no locale (README, launch; the Firefox sources: Extension.sys.mjs, _promiseLocaleMap, initLocale, initAllLocales)', t => {
        assert.throws(() => launch(t, {manifest: {default_locale: null}}), {
            name: 'Error',
            message: /the "default_locale" property is required when a "_locales\/" directory is present/,
        });

        const installed = loadStub(['?addonRoot=./fixtures/empty-locales-addon/'], {isLaunched: true});

        assert.equal(installed.status, 0, installed.stderr);
    });

    test('a restart refused for a temporary add-on leaves the profile as it was (README "profile.restart()", "The tools of a test")', async t => {
        const profile = launch(t, {temporary: true, storage: {session: {s: 1}}});
        const background = profile.addon.background();

        await profile.settled();

        const before = profile.snapshot();

        await assert.rejects(profile.restart(), /does not live through a restart/);

        assert.equal(background.closed, false);
        assert.deepEqual(profile.snapshot(), before);
        assert.deepEqual(await background.browser.storage.session.get(), {s: 1});
    });

    test('a restart with a popup window, or while a tab loads, is not modeled: the error goes to the test (README "profile.restart()", "The tools of a test")', async t => {
        const notModeled = {name: 'NotModeledError', message: /^"profile\.restart" is not modeled/};

        // a popup window
        {
            const profile = launch(t, {windows: [{tabs: [{url: 'https://example.com/'}]}, {type: 'popup', tabs: [{url: 'https://example.com/'}]}]});

            profile.addon.background();
            await profile.settled();
            await assert.rejects(profile.restart(), notModeled);
            assert.deepEqual(profile.notModeled, []);
        }

        // a tab that loads
        {
            const profile = launch(t);
            const {browser} = profile.addon.background();

            await browser.tabs.create({url: 'https://example.com/'});
            await assert.rejects(profile.restart(), notModeled);
            assert.deepEqual(profile.notModeled, []);
        }
    });

    test('every reload of a temporary add-on gives its next background runtime.onInstalled; a restart of an installed launch gives runtime.onStartup alone (BEHAVIOR-LIFECYCLE.md §1; README "runtime.onStartup")', async t => {
        const temporary = launch(t, {temporary: true});
        const update = {reason: 'update', previousVersion: ADDON_VERSION, temporary: true};

        assert.deepEqual((await startOf(temporary)).heard, [update]);

        for (const turn of ['the first reload', 'the second reload']) {
            await temporary.addon.reload();
            assert.deepEqual((await startOf(temporary)).heard, [update], turn);
        }

        const installed = launch(t, {installed: {reason: 'install'}});

        await startOf(installed);
        await installed.restart();
        assert.deepEqual((await startOf(installed)).heard, ['onStartup']);
    });
});

describe('Notifications, commands, the button, the sidebar, menus', () => {
    // a gesture the user cannot make: the tool throws a plain Error, not a branch that is not modeled
    const refusedGesture = error => error instanceof Error && error.name === 'Error';

    // a notification without an icon: its alert is on the screen at the answer of the create (BEHAVIOR-NOTIFICATIONS.md §2)
    const BARE_NOTIFICATION = {type: 'basic', title: 'a title', message: 'a message'};

    test('a gesture on an alert with an icon that is not on the screen yet throws; an alert without an icon is on the screen at the answer (BEHAVIOR-NOTIFICATIONS.md §2; README, The user)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {notifications} = background.browser;
        const log = logNotifications(profile, background);

        // right at the answer of a create with an icon the alert is not shown yet
        await notifications.create('soon', NOTIFICATION);

        assert.throws(() => profile.user.clickNotification('soon'), /is not a notification whose alert is shown/);
        assert.throws(() => profile.user.closeNotification('soon'), /is not a notification whose alert is shown/);

        await profile.settled();

        assert.deepEqual(log.take(), ['notifications.onShown "soon"']);
        assert.deepEqual(Object.keys(await notifications.getAll()), ['soon']);

        // without an icon onShown comes before the answer: the alert can be clicked right at it
        await notifications.create('bare', BARE_NOTIFICATION);

        assert.deepEqual(log.take(), ['notifications.onShown "bare"']);

        profile.user.clickNotification('bare');
        await profile.settled();

        assert.deepEqual(log.take(), ['notifications.onClicked "bare"', 'notifications.onClosed "bare", true']);
        assert.deepEqual(Object.keys(await notifications.getAll()), ['soon']);
    });

    test('menus.onClicked: the listeners run as handlers of user input (README, How to add a method: userGesture; MDN, User actions)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const heard = [];

        await createMenu(browser, {id: 'i', title: 'i'});
        browser.menus.onClicked.addListener(() => {
            browser.permissions.request({permissions: ['bookmarks']}).then(isAllowed => heard.push(`the request: ${isAllowed}`), error => heard.push(`the request: ${error.message}`));
            browser.sidebarAction.open().then(() => heard.push('the sidebar opened'), error => heard.push(`the sidebar: ${error.message}`));
        });

        profile.user.clickMenu('i', {pageUrl: 'about:blank'});
        await profile.settled();
        profile.user.answerPermissionRequest(true);
        await profile.settled();

        assert.deepEqual(heard, ['the sidebar opened', 'the request: true']);
        assert.equal(await browser.sidebarAction.isOpen({}), true);
        assert.equal(profile.calls('sidebarAction.open')[0].error, undefined);

        // outside the listener the same request is refused
        await assert.rejects(browser.permissions.request({permissions: ['nativeMessaging']}), /user input handler/);
    });

    test('menus: a disabled item and a separator cannot be clicked; an item enabled again can (README, clickMenu)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const clicks = [];

        browser.menus.onClicked.addListener(info => clicks.push(info.menuItemId));
        await createMenu(browser, {id: 'off-leaf', title: 'x', enabled: false});
        await createMenu(browser, {id: 'sep', type: 'separator'});

        assert.throws(() => profile.user.clickMenu('off-leaf', {pageUrl: 'about:blank'}), refusedGesture);
        assert.throws(() => profile.user.clickMenu('sep', {pageUrl: 'about:blank'}), refusedGesture);

        await profile.settled();

        assert.deepEqual(clicks, []);

        await browser.menus.update('off-leaf', {enabled: true});
        profile.user.clickMenu('off-leaf', {pageUrl: 'about:blank'});
        await profile.settled();

        assert.deepEqual(clicks, ['off-leaf']);
    });

    test('menus: the Tools menu and the menu of a bookmark: the tab of the click, no view, the items of "all" not shown (README, clickMenu; the Firefox sources, ext-menus.js, getMenuContexts, addMenuEventInfo)', async t => {
        const profile = launch(t, {
            permissions: ['bookmarks'],
            bookmarks: {toolbar_____: [{title: 'a bookmark', url: 'https://example.com/'}]},
            windows: [{tabs: [{name: 'a', url: 'https://example.org/', active: true}, {name: 'b', url: 'https://example.com/'}]}],
        });
        const {browser} = profile.addon.background();
        const pageUrl = 'https://example.org/';
        const clicks = [];

        browser.menus.onClicked.addListener((info, tab) => clicks.push([info, tab?.id]));
        await createMenu(browser, {id: 'plain', title: 'plain'});
        await createMenu(browser, {id: 'tools', title: 'tools', contexts: ['tools_menu']});
        await createMenu(browser, {id: 'bm', title: 'bm', contexts: ['bookmark']});

        // the Tools menu: the active tab, no view; the hidden item of the top ones is the first the browser made for the profile
        profile.user.clickMenu('tools', {pageUrl}, ['tools_menu']);
        await profile.settled();

        assert.deepEqual(clicks.splice(0), [[{menuItemId: 'tools', parentMenuItemId: 0, viewType: undefined, editable: false, pageUrl, modifiers: [], button: 0}, profile.tab('a')]]);

        // the Tools menu and the menu of a bookmark do not show the items of "all"
        assert.throws(() => profile.user.clickMenu('plain', {pageUrl}, ['tools_menu']), /is not shown in this menu/);
        assert.throws(() => profile.user.clickMenu('plain', {bookmarkId: 'bookmark0001'}, ['bookmark']), /is not shown in this menu/);

        // a bookmark is told by its id, never by a pageUrl
        profile.user.clickMenu('bm', {bookmarkId: 'bookmark0001'}, ['bookmark']);
        await profile.settled();

        assert.deepEqual(clicks.splice(0).map(([info, tabId]) => [info.menuItemId, info.bookmarkId, 'pageUrl' in info, tabId]), [['bm', 'bookmark0001', false, undefined]]);
        assert.throws(() => profile.user.clickMenu('bm', {bookmarkId: 'bookmark0001', pageUrl}, ['bookmark']), refusedGesture);

        // the pageUrl of the Tools menu is the address of the active tab
        assert.throws(() => profile.user.clickMenu('tools', {pageUrl: 'https://example.com/'}, ['tools_menu']), /info\.pageUrl is the address of the tab/);
    });

    test('the command of the button where the tab has no popup tells browserAction.onClicked as a click does, as a handler of user input; with the button disabled nothing (README, pressCommand, clickButton; the Firefox sources, ext-browserAction.js, triggerAction)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const clicks = [];
        const commands = [];

        await browser.browserAction.setPopup({popup: ''});
        browser.browserAction.onClicked.addListener((tab, clickInfo) => {
            clicks.push([tab.id, clickInfo]);
            browser.permissions.request({permissions: ['bookmarks']}).then(isAllowed => clicks.push(`the request: ${isAllowed}`), error => clicks.push(`the request: ${error.message}`));
        });
        browser.commands.onCommand.addListener(name => commands.push(name));

        const opened = profile.user.pressCommand('_execute_browser_action');

        await profile.settled();
        profile.user.answerPermissionRequest(true);
        await profile.settled();

        const [active] = await browser.tabs.query({active: true});

        assert.equal(opened, null);
        assert.deepEqual(clicks.splice(0), [[active.id, {button: 0, modifiers: []}], 'the request: true']);
        assert.deepEqual(commands, []);

        // the button disabled: the command does nothing
        await browser.browserAction.disable();

        assert.equal(profile.user.pressCommand('_execute_browser_action'), null);

        await profile.settled();

        assert.deepEqual([clicks, commands], [[], []]);
    });

    test('browserAction: a tab that goes to another page loses every value the button had for it (README, Windows and tabs; the Firefox sources, ExtensionActions.sys.mjs, handleLocationChange)', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const {profile, browser} = scene;
        const {browserAction} = browser;
        const a = scene.id('a');
        const root = `moz-extension://${profile.addon.uuid}/`;

        await browserAction.disable(a);
        await browserAction.setPopup({popup: '/manage/manage.html', tabId: a});
        await browserAction.setBadgeText({text: 'x', tabId: a});
        await browserAction.setBadgeBackgroundColor({color: '#f80', tabId: a});
        await browser.tabs.update(a, {url: urlOf('next')});
        await profile.settled();

        // the values of a start, the default color of the badge of ExtensionActions.sys.mjs
        assert.deepEqual([
            await browserAction.isEnabled({tabId: a}),
            await browserAction.getPopup({tabId: a}),
            await browserAction.getBadgeText({tabId: a}),
            await browserAction.getBadgeBackgroundColor({tabId: a}),
        ], [true, `${root}popup/popup.html`, '', [217, 0, 0, 255]]);
        assert.equal(Object.hasOwn(profile.snapshot().browserAction.tabs ?? {}, a), false);

        const popup = profile.user.clickButton();

        assert.equal(popup.location.pathname, '/popup/popup.html');
    });

    test('menus: a click in a frame, on a selection, in a password field, on a video and an audio tells what it is on; what does not fit the contexts throws (README, clickMenu; the Firefox sources, ext-menus.js, addMenuEventInfo)', async t => {
        const pageUrl = 'https://example.org/';
        const profile = launch(t, {windows: [{tabs: [{url: pageUrl, active: true}]}]});
        const {browser} = profile.addon.background();
        const plain = {menuItemId: 'all', parentMenuItemId: 0, viewType: 'tab', editable: false, pageUrl, modifiers: [], button: 0};
        const onLink = {pageUrl, linkText: 'a link', linkUrl: 'https://example.com/'};
        const clicks = [];

        async function click(info, contexts) {
            profile.user.clickMenu('all', info, contexts);
            await profile.settled();

            return clicks.pop();
        }

        browser.menus.onClicked.addListener(info => clicks.push(info));
        await createMenu(browser, {id: 'all', title: 'all', contexts: ['all']});

        // the frame and the selection, each with its context
        assert.deepEqual(await click({pageUrl, frameUrl: 'https://example.org/f.html'}, ['frame']), {...plain, frameUrl: 'https://example.org/f.html'});
        assert.deepEqual(await click({pageUrl, selectionText: 'abc'}, ['selection']), {...plain, selectionText: 'abc'});

        // a password field is editable as well
        assert.deepEqual(await click({pageUrl}, ['password', 'editable']), {...plain, editable: true});

        // the media
        assert.deepEqual(await click({pageUrl, srcUrl: 'https://example.org/v.webm'}, ['video']), {...plain, mediaType: 'video', srcUrl: 'https://example.org/v.webm'});
        assert.deepEqual(await click({pageUrl, srcUrl: 'https://example.org/a.ogg'}, ['audio']), {...plain, mediaType: 'audio', srcUrl: 'https://example.org/a.ogg'});

        // the misfits: a key without its context, a context without its key
        assert.throws(() => profile.user.clickMenu('all', {pageUrl, frameUrl: 'https://example.org/f.html'}, []), refusedGesture);
        assert.throws(() => profile.user.clickMenu('all', {pageUrl}, ['selection']), refusedGesture);
        assert.throws(() => profile.user.clickMenu('all', {...onLink, selectionText: 'x'}, ['link']), refusedGesture);

        await profile.settled();

        assert.deepEqual(clicks, []);
    });

    test('notifications: closeNotification of an id that has no alert and of an alert that has ended throws, and tells nothing (README, The tools of a test; BEHAVIOR-NOTIFICATIONS.md §8, §10)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {notifications} = background.browser;
        const log = logNotifications(profile, background);

        await log.show('gone');
        await notifications.clear('gone');
        await log.show('clicked');
        profile.user.clickNotification('clicked');
        await profile.settled();
        log.take();

        assert.throws(() => profile.user.closeNotification('never'), /is not a notification whose alert is shown/);
        assert.throws(() => profile.user.closeNotification('gone'), /is not a notification whose alert is shown/);
        assert.throws(() => profile.user.closeNotification('clicked'), /is not a notification whose alert is shown/);

        await profile.settled();

        assert.deepEqual(log.take(), []);
    });

    test('sidebarAction: the values of a tab go with it to another window, and without them it shows the value of its new window (README, Windows and tabs, a tab moved to another window)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['w*']]});
        const {profile, browser} = scene;
        const {sidebarAction} = browser;
        const [, second] = scene.windowIds;
        const b = scene.id('b');

        await sidebarAction.setTitle({title: 'of b', tabId: b});
        await sidebarAction.setPanel({panel: '/manage/manage.html', tabId: b});
        await sidebarAction.setTitle({title: 'of the window', windowId: second});
        await browser.tabs.move(b, {windowId: second, index: -1});
        await profile.settled();

        assert.deepEqual([await sidebarAction.getTitle({tabId: b}), await sidebarAction.getPanel({tabId: b})], ['of b', `moz-extension://${profile.addon.uuid}/manage/manage.html`]);

        await sidebarAction.setTitle({title: null, tabId: b});

        assert.equal(await sidebarAction.getTitle({tabId: b}), 'of the window');
    });

    test('sidebarAction.open and toggle outside a handler of user input reject, and open nothing (README, How to add a method: requireUserInput; MDN, sidebarAction.open, toggle)', async t => {
        const profile = launch(t);
        const {sidebarAction} = profile.addon.background().browser;

        await assert.rejects(sidebarAction.open(), /sidebarAction\.open may only be called from a user input handler/);
        await assert.rejects(sidebarAction.toggle(), /sidebarAction\.toggle may only be called from a user input handler/);

        assert.equal(await sidebarAction.isOpen({}), false);
        assert.equal(profile.addon.contexts.some(context => context.view === 'sidebar'), false);
    });

    test('sidebarAction.open shows the panel of the active tab, else the one of its window (README, The button and the sidebar; Contexts)', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const {profile, browser, background, windowId} = scene;
        const {sidebarAction} = browser;
        const inGesture = run => profile.user.click(background, run);
        const lastSidebar = () => profile.addon.contexts.findLast(context => context.view === 'sidebar');

        await sidebarAction.setPanel({panel: '/manage/manage.html', windowId});
        await sidebarAction.setPanel({panel: '/options/options.html', tabId: scene.id('b')});

        // the active tab a has no panel of its own: the one of the window
        await inGesture(() => sidebarAction.open());

        const first = lastSidebar();

        assert.equal(first?.location.pathname, '/manage/manage.html');
        assert.equal((await first.browser.windows.getCurrent()).id, windowId);

        await inGesture(() => sidebarAction.close());
        await scene.activate('b');
        await inGesture(() => sidebarAction.open());

        const second = lastSidebar();

        assert.notEqual(second, first);
        assert.equal(second.location.pathname, '/options/options.html');
        assert.equal((await second.browser.windows.getCurrent()).id, windowId);
    });

    test('a sidebar opened with profile.addon.open is the sidebar of its window for sidebarAction (README, Contexts)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {sidebarAction} = background.browser;
        const sidebar = profile.addon.open('/popup/popup.html#sidebar');

        assert.equal(sidebar.view, 'sidebar');
        assert.equal(await sidebarAction.isOpen({}), true);

        await profile.user.click(background, () => sidebarAction.close());

        assert.deepEqual([sidebar.closed, await sidebarAction.isOpen({})], [true, false]);

        const next = profile.user.pressCommand('_execute_sidebar_action');

        assert.deepEqual([next?.view, next === sidebar, next?.closed], ['sidebar', false, false]);
    });

    test('clickButton opens the popup the tab or its window has, not the one of the manifest (README, clickButton; The button and the sidebar)', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const {profile, browser, windowId} = scene;
        const {browserAction} = browser;

        await browserAction.setPopup({popup: '/manage/manage.html', tabId: scene.id('a')});
        await browserAction.setPopup({popup: '/options/options.html', windowId});

        const ofTab = profile.user.clickButton();

        assert.deepEqual([ofTab?.view, ofTab?.location.pathname], ['popup', '/manage/manage.html']);

        ofTab.close();
        await scene.activate('b');

        const ofWindow = profile.user.clickButton();

        assert.deepEqual([ofWindow?.view, ofWindow?.location.pathname], ['popup', '/options/options.html']);
    });

    test('clickButton and the command of the button act in the second window when it is in focus (README, clickButton, pressCommand)', async t => {
        const scene = buildScene(t, ['a*'], {others: [['c*']]});
        const {profile, browser} = scene;
        const {browserAction} = browser;
        const [first, second] = scene.windowIds;
        const clicks = [];

        await browserAction.setPopup({popup: '', windowId: second});
        browserAction.onClicked.addListener(tab => clicks.push(scene.names.get(tab.id)));
        await browser.windows.update(second, {focused: true});

        // the window in focus has no popup: a click is told with its active tab
        assert.equal(profile.user.clickButton(), null);
        await profile.settled();
        assert.equal(profile.user.pressCommand('_execute_browser_action'), null);
        await profile.settled();

        assert.deepEqual(clicks.splice(0), ['c', 'c']);

        // the first window has the popup of the manifest
        await browser.windows.update(first, {focused: true});

        const popup = profile.user.clickButton();

        await profile.settled();

        assert.equal(popup?.view, 'popup');
        assert.equal((await popup.browser.windows.getCurrent()).id, first);
        assert.deepEqual(clicks, []);
    });

    test('browserAction: a tab enabled over a disabled button can be clicked, a tab without a value of its own cannot (README, The button and the sidebar; clickButton)', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const {profile, browser} = scene;
        const {browserAction} = browser;

        await browserAction.disable();
        await browserAction.enable(scene.id('a'));

        assert.deepEqual([await browserAction.isEnabled({tabId: scene.id('a')}), await browserAction.isEnabled({tabId: scene.id('b')})], [true, false]);

        const popup = profile.user.clickButton();

        assert.equal(popup?.view, 'popup');

        popup.close();
        await scene.activate('b');

        assert.equal(profile.user.clickButton(), null);
        assert.equal(profile.addon.contexts.filter(context => context.view === 'popup' && !context.closed).length, 0);
    });

    test('notifications: the ids of a create without an id are counted from the start of the background (BEHAVIOR-NOTIFICATIONS.md §1)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        assert.deepEqual([await browser.notifications.create(NOTIFICATION), await browser.notifications.create(NOTIFICATION)], ['0', '1']);

        browser.runtime.reload();
        await profile.settled();

        const next = profile.addon.background().browser;

        assert.equal(await next.notifications.create(NOTIFICATION), '0');
    });

    test('notifications: the events reach every context that listens, the page that made the notification and the background (README, The time; MDN, notifications.onClicked)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const backgroundLog = logNotifications(profile, background);
        const pageLog = logNotifications(profile, page);

        await page.browser.notifications.create('p', NOTIFICATION);
        await profile.settled();

        assert.deepEqual(Object.keys(await background.browser.notifications.getAll()), ['p']);

        profile.user.clickNotification('p');
        await profile.settled();

        const lines = ['notifications.onShown "p"', 'notifications.onClicked "p"', 'notifications.onClosed "p", true'];

        assert.deepEqual([backgroundLog.take(), pageLog.take()], [lines, lines]);
    });

    test('menus: the menu of a tab is opened on a visible tab of the window in focus, and its pageUrl is the address of that tab (README, clickMenu)', async t => {
        const profile = launch(t, {
            windows: [
                {tabs: [{name: 'a', url: 'https://a.example/', active: true}, {name: 'b', url: 'https://b.example/'}, {name: 'h', url: 'https://h.example/', hidden: true}]},
                {tabs: [{name: 'c'}]},
            ],
        });
        const {browser} = profile.addon.background();
        const tabs = [];

        browser.menus.onClicked.addListener((info, tab) => tabs.push(tab?.id));
        await createMenu(browser, {id: 't', title: 't', contexts: ['tab']});

        profile.user.clickMenu('t', {pageUrl: 'https://b.example/'}, ['tab'], profile.tab('b'));
        await profile.settled();

        assert.deepEqual(tabs.splice(0), [profile.tab('b')]);

        // the address of another tab, a hidden tab, a tab of a window that is not in focus
        assert.throws(() => profile.user.clickMenu('t', {pageUrl: 'https://a.example/'}, ['tab'], profile.tab('b')), refusedGesture);
        assert.throws(() => profile.user.clickMenu('t', {pageUrl: 'https://h.example/'}, ['tab'], profile.tab('h')), refusedGesture);
        assert.throws(() => profile.user.clickMenu('t', {pageUrl: 'about:blank'}, ['tab'], profile.tab('c')), refusedGesture);

        await profile.settled();

        assert.deepEqual(tabs, []);
    });

    test('menus: an item under an invisible parent is not shown (README, clickMenu; the Firefox sources, ext-menus.js, enabledForContext)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const clicks = [];

        browser.menus.onClicked.addListener(info => clicks.push([info.menuItemId, info.parentMenuItemId]));
        await createMenu(browser, {id: 'p', title: 'p'});
        await createMenu(browser, {id: 'c', title: 'c', parentId: 'p'});
        await browser.menus.update('p', {visible: false});

        assert.throws(() => profile.user.clickMenu('c', {pageUrl: 'about:blank'}), /is not shown/);

        await browser.menus.update('p', {visible: true});
        profile.user.clickMenu('c', {pageUrl: 'about:blank'});
        await profile.settled();

        assert.deepEqual(clicks, [['c', 'p']]);
    });

    test('menus: an item of _execute_browser_action on a tab without a popup tells browserAction.onClicked with a plain click, and no menus.onClicked (README, clickMenu; the Firefox sources, ext-menus.js, ext-browserAction.js, triggerAction)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const buttonClicks = [];
        const menuClicks = [];

        await browser.browserAction.setPopup({popup: ''});
        await createMenu(browser, {id: 'btn', title: 'b', command: '_execute_browser_action'});
        browser.browserAction.onClicked.addListener((tab, clickInfo) => buttonClicks.push([tab.id, clickInfo]));
        browser.menus.onClicked.addListener(info => menuClicks.push(info.menuItemId));

        const opened = profile.user.clickMenu('btn', {pageUrl: 'about:blank'});

        await profile.settled();

        const [active] = await browser.tabs.query({active: true});

        assert.equal(opened, null);
        assert.deepEqual([buttonClicks, menuClicks], [[[active.id, {button: 0, modifiers: []}]], []]);
    });

    test('browserAction: WINDOW_ID_CURRENT of a page is the window in focus, not the window of the page (the Firefox sources, ext-browserAction.js, getWindow: windowTracker.getWindow without the context; ext-tabs-base.js, getCurrentWindow)', async t => {
        const scene = buildScene(t, ['a*'], {others: [['c*']]});
        const {profile, browser} = scene;
        const [first, second] = scene.windowIds;

        // the page lives in a tab of the first window, the second one is in focus
        const page = profile.addon.open('/options/options.html');

        assert.equal((await page.browser.windows.getCurrent()).id, first);

        await browser.windows.update(second, {focused: true});
        await page.browser.browserAction.setBadgeText({text: 'p', windowId: page.browser.windows.WINDOW_ID_CURRENT});

        assert.deepEqual([await browser.browserAction.getBadgeText({windowId: first}), await browser.browserAction.getBadgeText({windowId: second})], ['', 'p']);
    });

    test('commands.onCommand: in its listener sidebarAction.open and browserAction.openPopup work (README, pressCommand; Not modeled: openPopup outside a handler of user input)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const heard = [];
        const opened = () => profile.addon.contexts.filter(context => !context.closed).map(context => context.view).filter(view => view !== 'background').sort();

        browser.commands.onCommand.addListener(() => {
            browser.sidebarAction.open().then(() => heard.push('the sidebar opened'), error => heard.push(`the sidebar: ${error.message}`));
            browser.browserAction.openPopup().then(() => heard.push('the popup opened'), error => heard.push(`the popup: ${error.message}`));
        });

        profile.user.pressCommand('add-note');
        await profile.settled();

        assert.deepEqual(heard.sort(), ['the popup opened', 'the sidebar opened']);
        assert.equal(await browser.sidebarAction.isOpen({}), true);
        assert.deepEqual(opened(), ['popup', 'sidebar']);
        assert.deepEqual(profile.notModeled, []);
    });

    test('notifications on mac: an add-on that listens to onShown and onClosed gets a recorded error at a create, at a click and at a clear; the click is told and the list kept (README, Not modeled: notifications)', async t => {
        const profile = launch(t, {platform: 'mac'});
        const {notifications} = profile.addon.background().browser;
        const clicked = [];

        notifications.onShown.addListener(() => {});
        notifications.onClosed.addListener(() => {});
        notifications.onClicked.addListener(id => clicked.push(id));

        // the create
        let before = profile.notModeled.length;

        await notifications.create('m', NOTIFICATION);
        await profile.settled();
        takeNotModeled(profile, before, /"notifications\.onShown" is not modeled: whether the system tells it on mac/);

        // the click
        before = profile.notModeled.length;
        profile.user.clickNotification('m');
        await profile.settled();
        takeNotModeled(profile, before, /"notifications\.onClosed" is not modeled: whether the system tells it on mac/);

        assert.deepEqual([clicked, Object.keys(await notifications.getAll())], [['m'], ['m']]);

        // the clear
        before = profile.notModeled.length;
        await notifications.clear('m');
        await profile.settled();
        takeNotModeled(profile, before, /"notifications\.onClosed" is not modeled: whether the system tells it on mac/);
    });

    test('notifications on Linux: a click and a clear without a listener of onShown or onClosed record nothing (README, Not modeled: notifications)', async t => {
        const profile = launch(t, {platform: 'linux'});
        const {notifications} = profile.addon.background().browser;

        await notifications.create('l', NOTIFICATION);
        await profile.settled();
        profile.user.clickNotification('l');
        await profile.settled();

        assert.equal(await notifications.clear('l'), true);

        await profile.settled();

        assert.deepEqual(profile.notModeled, []);
    });

    test('the button and the sidebar: the sidebar of a popup window and openPopup with the popup open are not modeled (README, Not modeled: browserAction and sidebarAction)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {browser} = background;
        const [normal] = await browser.windows.getAll();

        // a handler of user input that catches what its call throws, and hands it to the test
        function inGesture(run) {
            let thrown = null;

            profile.user.click(background, () => {
                try {
                    run();
                } catch (error) {
                    thrown = error;
                }
            });

            if (thrown) {
                throw thrown;
            }
        }

        const popupWindow = await browser.windows.create({type: 'popup'});

        await profile.settled();

        // the sidebar of a window that is not a normal one, opened by the add-on: recorded
        throwsNotModeled(profile, () => inGesture(() => browser.sidebarAction.open()), /not a normal one/);

        // browserAction.openPopup with the popup open already
        await browser.windows.update(normal.id, {focused: true});

        const popup = profile.user.clickButton();

        assert.equal(popup?.view, 'popup');
        throwsNotModeled(profile, () => inGesture(() => browser.browserAction.openPopup()), /open already/);

        popup.close();

        // the sidebar of a window that is not a normal one, by the shortcut: the error of the gesture, not recorded
        await browser.windows.update(popupWindow.id, {focused: true});

        const before = profile.notModeled.length;

        assert.throws(() => profile.user.pressCommand('_execute_sidebar_action'), {name: 'NotModeledError', message: /the window in focus is not a normal one/});
        assert.equal(profile.notModeled.length, before);
    });

    test('commands.onCommand: a plain command gives null, and its event reaches a page as well, with the same tab (README, pressCommand; The time)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = {background: [], page: []};

        for (const [name, context] of Object.entries({background, page})) {
            context.browser.commands.onCommand.addListener((command, tab) => heard[name].push([command, tab.id]));
        }

        const opened = profile.user.pressCommand('open-manage');

        await profile.settled();

        const [active] = await background.browser.tabs.query({active: true});

        assert.equal(opened, null);
        assert.deepEqual(heard, {background: [['open-manage', active.id]], page: [['open-manage', active.id]]});
    });

    test('notifications: a create profile.fail refuses rejects with the error, lists and shows nothing (README, profile.fail)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {notifications} = background.browser;
        const log = logNotifications(profile, background);

        profile.fail('notifications.create', new Error('boom'));

        await assert.rejects(notifications.create('f', NOTIFICATION), {message: 'boom'});
        await profile.settled();

        assert.deepEqual([log.take(), await notifications.getAll()], [[], {}]);
        assert.throws(() => profile.user.clickNotification('f'), /is not a notification whose alert is shown/);
    });

    test('menus: a click in the menu of a page in the popup tells viewType popup and no tab (README, clickMenu)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const pageUrl = `${profile.addon.origin}/popup/popup.html`;
        const clicks = [];

        browser.menus.onClicked.addListener((info, tab) => clicks.push([info.viewType, tab]));
        await createMenu(browser, {id: 'pop', title: 'pop', viewTypes: ['popup']});
        profile.addon.open('/popup/popup.html');

        profile.user.clickMenu('pop', {pageUrl, viewType: 'popup'});
        await profile.settled();

        assert.deepEqual(clicks, [['popup', undefined]]);

        const [active] = await browser.tabs.query({active: true});

        assert.throws(() => profile.user.clickMenu('pop', {pageUrl, viewType: 'popup'}, [], active.id), /a page in the popup or in the sidebar have none/);
    });

    for (const gesture of ['closeNotification', 'clickNotification']) {
        test(`notifications on Linux: ${gesture} right at the answer of a create with an icon acts on an alert that is not shown yet, and throws as on Windows (README, The user; BEHAVIOR-NOTIFICATIONS.md §2, §12)`, async t => {
            const profile = launch(t, {platform: 'linux'});
            const background = profile.addon.background();
            const {notifications} = background.browser;
            const log = logNotifications(profile, background);

            await notifications.create('a', NOTIFICATION);

            assert.throws(() => profile.user[gesture]('a'), /is not a notification whose alert is shown/, gesture);

            await profile.settled();

            assert.deepEqual(log.take(), ['notifications.onShown "a"'], gesture);
            assert.deepEqual(Object.keys(await notifications.getAll()), ['a'], gesture);
        });
    }

    test('notifications on Linux: a clear right at the answer of a create with an icon: onShown does not come, and that it never comes is not modeled (BEHAVIOR-NOTIFICATIONS.md §4, §12)', async t => {
        const profile = launch(t, {platform: 'linux'});
        const {notifications} = profile.addon.background().browser;
        const shown = [];
        const before = profile.notModeled.length;

        notifications.onShown.addListener(id => shown.push(id));
        await notifications.create('a', NOTIFICATION);
        await notifications.clear('a');
        await profile.settled();

        assert.deepEqual(shown, []);
        takeNotModeled(profile, before, /"notifications\.onShown"/);
    });
});

describe('Containers, downloads, bookmarks, browser settings, the network', () => {
    // a download of a Blob with the options of the add-on, its text the name of the file
    const saveBlob = (downloads, filename, options = {}) => downloads.download({url: URL.createObjectURL(new Blob([`the content of ${filename}`])), filename, saveAs: false, conflictAction: 'overwrite', ...options});

    // the name of the file of a download item, its last part
    const leafOf = item => item.filename.split(/[\\/]/).at(-1);

    // an XMLHttpRequest of a context and what its handlers get, in the order they get it: '<who> <type> <loaded>/<total>
    // computable:<lengthComputable>'; uploadAfterSend - upload.onprogress is set right after send, not before it
    function sendXhr(context, method, url, {body = null, uploadAfterSend = false} = {}) {
        const xhr = new context.XMLHttpRequest;
        const seen = [];
        const {promise, resolve} = Promise.withResolvers();
        const tell = name => event => seen.push(`${name} ${event.type} ${event.loaded}/${event.total} computable:${event.lengthComputable}`);

        xhr.open(method, url);
        xhr.onprogress = tell('request');
        xhr.onload = xhr.onerror = event => resolve(tell('request')(event));

        if (!uploadAfterSend) {
            xhr.upload.onprogress = tell('upload');
        }

        xhr.send(body);

        if (uploadAfterSend) {
            xhr.upload.onprogress = tell('upload');
        }

        return promise.then(() => ({xhr, seen}));
    }

    test('downloads: a download of an address profile.network answers saves what the handler gives (README, Downloads; BEHAVIOR-DOWNLOADS.md §1)', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const seen = [];
        const log = [];

        // a prop of the test: the server of the file
        profile.network('https://files.example.com/', request => {
            seen.push(request.url);

            return new Response('payload');
        });
        downloads.onCreated.addListener(item => log.push(`onCreated ${item.id}`));
        downloads.onChanged.addListener(delta => log.push(`onChanged ${delta.id} ${shownDelta(delta)}`));

        const id = await downloads.download({url: 'https://files.example.com/b.json', filename: 'net/b.json', saveAs: false, conflictAction: 'overwrite'});

        log.push('answer');
        await profile.settled();

        assert.deepEqual(log, [`onCreated ${id}`, 'answer', `onChanged ${id} state: "complete", exists: true`]);
        assert.deepEqual(seen, ['https://files.example.com/b.json']);
        assert.equal(await profile.downloadedFiles.get('net/b.json')?.text(), 'payload');

        const [item] = await downloads.search({id});

        assert.deepEqual([item.url, item.state, item.totalBytes, item.exists], ['https://files.example.com/b.json', 'complete', 7, true]);
    });

    test('downloads: one list and one counter of ids for the profile, seen from the background and from a page (README, Downloads)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = {background: [], page: []};

        for (const [name, context] of Object.entries({background, page})) {
            context.browser.downloads.onCreated.addListener(item => heard[name].push(`created ${item.id}`));
            context.browser.downloads.onErased.addListener(id => heard[name].push(`erased ${id}`));
        }

        const first = await saveBlob(background.browser.downloads, 'a.json');
        const second = await saveBlob(page.browser.downloads, 'b.json');

        await profile.settled();

        assert.deepEqual([first, second], [1, 2]);

        const [item] = await page.browser.downloads.search({id: first});

        assert.deepEqual([leafOf(item), item.state, item.byExtensionId], ['a.json', 'complete', ADDON_ID]);
        assert.deepEqual(await background.browser.downloads.erase({id: second}), [second]);
        await profile.settled();

        assert.deepEqual(heard.background, ['created 1', 'created 2', 'erased 2']);
        assert.deepEqual(heard.page, ['created 1', 'created 2', 'erased 2']);
        assert.deepEqual([...profile.downloadedFiles.keys()], ['a.json', 'b.json']);
    });

    test('downloads, R33.03: two downloads started at once complete on their own, every event names its own id (BEHAVIOR-DOWNLOADS.md §1)', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const deltas = [];

        downloads.onChanged.addListener(delta => deltas.push([delta.id, shownDelta(delta)]));

        const small = downloads.download({url: URL.createObjectURL(new Blob(['x'.repeat(1024)])), filename: 'small.json', saveAs: false, conflictAction: 'overwrite'});
        const large = downloads.download({url: URL.createObjectURL(new Blob([new Uint8Array(64 * 1024)])), filename: 'large.bin', saveAs: false, conflictAction: 'overwrite'});
        const [smallId, largeId] = await Promise.all([small, large]);

        await profile.settled();

        assert.notEqual(smallId, largeId);
        assert.deepEqual(deltas.filter(([id]) => id === smallId), [[smallId, 'state: "complete", exists: true']]);
        assert.deepEqual(deltas.filter(([id]) => id === largeId), [[largeId, 'state: "complete", exists: true']]);
        assert.equal(deltas.length, 2);
        assert.deepEqual((await downloads.search({id: smallId})).map(item => item.state), ['complete']);
        assert.deepEqual((await downloads.search({id: largeId})).map(item => item.state), ['complete']);
        assert.equal(await profile.downloadedFiles.get('small.json')?.text(), 'x'.repeat(1024));
        assert.equal(profile.downloadedFiles.get('large.bin')?.size, 64 * 1024);
    });

    test('contextualIdentities, R36.01: a removed container keeps its pinned, plain and hidden tabs as they were, tells no tab event, and a tab of it still loads (BEHAVIOR-CREATE-TABS.md §60)', async t => {
        const container = 'firefox-container-6';
        const profile = launch(t, {
            containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}],
            windows: [{tabs: [
                {name: 'pinned', url: 'https://example.com/p', pinned: true, cookieStoreId: container},
                {name: 'x', active: true},
                {name: 'plain', url: 'https://example.com/a', cookieStoreId: container},
                {name: 'hid', url: 'https://example.com/h', hidden: true, cookieStoreId: container},
            ]}],
        });
        const {browser} = profile.addon.background();
        const log = [];
        const [pinned, plain, hid] = ['pinned', 'plain', 'hid'].map(profile.tab);
        const storeOf = async () => (await browser.cookies.getAllCookieStores()).find(store => store.id === container);

        for (const event of ['onUpdated', 'onRemoved', 'onMoved', 'onActivated']) {
            browser.tabs[event].addListener((...args) => log.push([`tabs.${event}`, ...args.slice(0, 2)]));
        }

        browser.contextualIdentities.onRemoved.addListener(({contextualIdentity}) => log.push(['contextualIdentities.onRemoved', contextualIdentity.cookieStoreId]));

        assert.deepEqual((await storeOf()).tabIds, [pinned, plain, hid]);

        await browser.contextualIdentities.remove(container);
        await profile.settled();

        // the only event is the one of the container
        assert.deepEqual(log.splice(0), [['contextualIdentities.onRemoved', container]]);

        for (const [tabId, hidden, isPinned] of [[pinned, false, true], [plain, false, false], [hid, true, false]]) {
            const tab = await browser.tabs.get(tabId);

            assert.deepEqual([tab.cookieStoreId, tab.hidden, tab.pinned, tab.status, tab.discarded], [container, hidden, isPinned, 'complete', false], `tab ${tabId}`);
        }

        assert.deepEqual((await browser.tabs.query({cookieStoreId: container})).map(tab => tab.id), [pinned, plain, hid]);
        assert.deepEqual((await storeOf()).tabIds, [pinned, plain, hid]);

        // a surviving tab navigates, still in the removed container
        const url = 'https://example.com/?tab=plain';

        await browser.tabs.update(plain, {url});
        await profile.settled();

        assert.deepEqual(log, [
            ['tabs.onUpdated', plain, {status: 'loading'}],
            ['tabs.onUpdated', plain, {status: 'loading', url}],
            ['tabs.onUpdated', plain, {status: 'complete'}],
        ]);

        const navigated = await browser.tabs.get(plain);

        assert.deepEqual([navigated.url, navigated.status, navigated.cookieStoreId], [url, 'complete', container]);
    });

    test('browserSettings: newTabPosition set by the add-on places the next tabs.create, clear brings the value of the profile back (README, Windows and tabs; the Firefox sources, ExtensionPreferencesManager.sys.mjs)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'c'], {permissions: ['browserSettings']});
        const {newTabPosition} = scene.browser.browserSettings;

        await newTabPosition.set({value: 'afterCurrent'});
        await scene.create('n1');
        await scene.profile.settled();

        assert.deepEqual(await scene.strip(), ['a*', 'n1', 'b', 'c']);

        await newTabPosition.clear({});
        await scene.create('n2');
        await scene.profile.settled();

        assert.deepEqual(await scene.strip(), ['a*', 'n1', 'b', 'c', 'n2']);
    });

    test('a handler of profile.network that gives no Response is a mistake of the test, and the fetch fails with it (README, The host and the network)', async () => {
        for (const answer of [{ok: true}, undefined]) {
            const {profile, end} = launchEndedByHand();
            const background = profile.addon.background();

            // a prop of the test: a handler that forgets the Response
            profile.network('https://api.example.com/', () => answer);

            const failure = await background.fetch('https://api.example.com/x').then(() => null, error => error);

            await profile.settled();

            assert.equal(profile.mistakes.length, 1, `the answer ${JSON.stringify(answer)}`);
            assert.equal(profile.mistakes[0], failure);
            assert.match(failure.message, /profile\.network/);
            assert.throws(end, failure => failure instanceof AggregateError && failure.errors.length === 1);
        }
    });

    test('downloads, Save As: two dialogs are answered oldest first; nothing is told until Save, Cancel tells nothing at all (BEHAVIOR-DOWNLOADS.md §6; README, The user)', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const log = [];
        const outcomes = () => profile.calls('downloads.download').map(call => Object.hasOwn(call, 'result') || Object.hasOwn(call, 'error'));

        downloads.onCreated.addListener(item => log.push(`created ${leafOf(item)}`));

        const first = saveBlob(downloads, 'first.json', {saveAs: true});
        const second = saveBlob(downloads, 'second.json', {saveAs: true});

        await profile.settled();

        // both dialogs wait: no item, no outcome of either call
        assert.deepEqual(log, []);
        assert.deepEqual(outcomes(), [false, false]);

        profile.user.answerSaveAs(false);

        await assert.rejects(first, {message: 'Download canceled by the user'});
        await profile.settled();

        assert.deepEqual(log, []);

        profile.user.answerSaveAs(true);
        await second;
        log.push('answer');
        await profile.settled();

        assert.deepEqual(log, ['created second.json', 'answer']);
        assert.equal(await profile.downloadedFiles.get('second.json')?.text(), 'the content of second.json');
        assert.equal(profile.downloadedFiles.has('first.json'), false);
    });

    test('downloads: the names the browser would save under another name, on Windows, are refused and tell no event (BEHAVIOR-DOWNLOADS.md §3; the Firefox sources, nsExternalHelperAppService.cpp SanitizeFileName, ext-downloads.js)', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const log = [];

        downloads.onCreated.addListener(item => log.push(item.id));

        // a quote, a control character, a no-break space, the extensions of a shortcut, a device, a dot and a space at the edge
        // of a folder
        for (const filename of ['a"b.json', 'a\u0007b.json', 'a\u00A0b.json', 'x.lnk', 'x.local', 'x.scf', 'COM1.json', 'sub./x.json', ' sub/x.json']) {
            await assert.rejects(saveBlob(downloads, filename), {message: 'filename must not contain illegal characters'}, JSON.stringify(filename));
        }

        await profile.settled();

        assert.deepEqual(log, []);
        assert.deepEqual(await downloads.search({id: 1}), []);
        assert.equal(profile.downloadedFiles.size, 0);
    });

    test('downloads: off Windows the extensions of a shortcut and the control characters are refused, the names of the devices are not (the Firefox sources, nsExternalHelperAppService.cpp SanitizeFileName)', async t => {
        for (const platform of ['linux', 'mac']) {
            const profile = launch(t, {platform});
            const {downloads} = profile.addon.background().browser;

            for (const filename of ['link.url', 'App.desktop', 'x.lnk', 'a\u0007b.json']) {
                await assert.rejects(saveBlob(downloads, filename), {message: 'filename must not contain illegal characters'}, `${platform} ${JSON.stringify(filename)}`);
            }

            const con = await saveBlob(downloads, 'CON.json');

            await saveBlob(downloads, 'nul');
            await profile.settled();

            assert.deepEqual([...profile.downloadedFiles.keys()], ['CON.json', 'nul'], platform);

            const [item] = await downloads.search({id: con});

            assert.ok(item.filename.startsWith('/') && item.filename.endsWith('/CON.json'), `${platform}: ${item.filename}`);
        }
    });

    test('downloads: removeFile of a download that is not complete, and cancel, removeFile, erase of an id no download has (the Firefox sources, ext-downloads.js)', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const erased = [];

        downloads.onErased.addListener(id => erased.push(id));

        // right at the answer the download is in progress
        const running = await saveBlob(downloads, 'running.json');

        await assert.rejects(downloads.removeFile(running), {message: `Cannot remove incomplete download id ${running}`});
        await profile.settled();

        assert.deepEqual((await downloads.search({id: running})).map(item => item.state), ['complete']);
        assert.equal(profile.downloadedFiles.has('running.json'), true);

        // a canceled download is interrupted
        const canceled = await saveBlob(downloads, 'canceled.json');

        await downloads.cancel(canceled);
        await assert.rejects(downloads.removeFile(canceled), {message: `Cannot remove incomplete download id ${canceled}`});

        // an id no download has
        await assert.rejects(downloads.cancel(99), {message: 'Invalid download id 99'});
        await assert.rejects(downloads.removeFile(99), {message: 'Invalid download id 99'});
        assert.deepEqual(await downloads.erase({id: 99}), []);
        await profile.settled();

        assert.deepEqual(erased, []);
    });

    test('contextualIdentities.update of the icon and the color, and of an id no container has (the Firefox sources, ext-contextualIdentities.js)', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const {contextualIdentities} = profile.addon.background().browser;
        const heard = [];

        contextualIdentities.onUpdated.addListener(({contextualIdentity}) => heard.push(contextualIdentity));

        const updated = await contextualIdentities.update('firefox-container-6', {icon: 'fingerprint', color: 'red'});
        const expected = {name: 'Work', icon: 'fingerprint', iconUrl: 'resource://usercontext-content/fingerprint.svg', color: 'red', colorCode: '#ed566e', cookieStoreId: 'firefox-container-6'};

        await profile.settled();

        assert.deepEqual(updated, expected);
        assert.deepEqual(heard, [expected]);
        assert.deepEqual(await contextualIdentities.query({}), [expected]);
        await assert.rejects(contextualIdentities.update('firefox-container-99', {name: 'x'}), {message: 'Invalid contextual identity: firefox-container-99'});
    });

    test('containers: several of launch, the stores getAllCookieStores lists by the tabs, a tab in a container made at run time (README, launch; the Firefox sources, ext-cookies.js)', async t => {
        const profile = launch(t, {
            containers: [{name: 'A', icon: 'briefcase', color: 'orange'}, {name: 'B', icon: 'dollar', color: 'red'}, {name: 'C', icon: 'cart', color: 'blue'}],
            windows: [{tabs: [
                {name: 'a', active: true},
                {name: 'b', url: 'https://example.com/b', hidden: true, cookieStoreId: 'firefox-container-7'},
                {name: 'c', url: 'https://example.com/c', cookieStoreId: 'firefox-container-6'},
            ]}],
        });
        const {browser} = profile.addon.background();
        const [a, b, c] = ['a', 'b', 'c'].map(profile.tab);
        const stores = async () => (await browser.cookies.getAllCookieStores()).map(store => [store.id, store.tabIds, store.incognito]);

        assert.deepEqual((await browser.contextualIdentities.query({})).map(identity => `${identity.cookieStoreId} ${identity.name}`), [
            'firefox-container-6 A',
            'firefox-container-7 B',
            'firefox-container-8 C',
        ]);

        // the stores in the order their first tab is met, none for a container without a tab
        assert.deepEqual(await stores(), [
            ['firefox-default', [a], false],
            ['firefox-container-7', [b], false],
            ['firefox-container-6', [c], false],
        ]);

        const d = await browser.contextualIdentities.create({name: 'D', icon: 'chill', color: 'blue'});

        assert.equal(d.cookieStoreId, 'firefox-container-9');

        const tab = await browser.tabs.create({cookieStoreId: d.cookieStoreId, url: 'https://example.com/'});

        await profile.settled();

        assert.equal((await browser.tabs.get(tab.id)).cookieStoreId, 'firefox-container-9');
        assert.deepEqual((await stores()).at(-1), ['firefox-container-9', [tab.id], false]);
    });

    test('bookmarks: the events of update, move, remove and removeTree come before the answer (the Firefox sources, Bookmarks.sys.mjs notifyListeners, ext-bookmarks.js fire.sync)', async t => {
        const profile = launch(t, {
            permissions: ['bookmarks'],
            bookmarks: {toolbar_____: [{title: 'F', children: [{title: 'A', url: 'https://example.com/a'}, {title: 'B', url: 'https://example.com/b'}]}]},
        });
        const {bookmarks} = profile.addon.background().browser;
        const [folder] = await bookmarks.getChildren('toolbar_____');
        const [a, b] = await bookmarks.getChildren(folder.id);
        const names = new Map([[folder.id, 'F'], [a.id, 'A'], [b.id, 'B']]);
        const log = [];

        for (const event of ['onCreated', 'onChanged', 'onMoved', 'onRemoved']) {
            bookmarks[event].addListener(id => log.push(`${event} ${names.get(id)}`));
        }

        for (const call of [
            () => bookmarks.update(a.id, {title: 'A2'}),
            () => bookmarks.move(a.id, {index: 1}),
            () => bookmarks.remove(b.id),
            () => bookmarks.removeTree(folder.id),
        ]) {
            await call();
            log.push('answer');
        }

        await profile.settled();

        assert.deepEqual(log, ['onChanged A', 'answer', 'onMoved A', 'answer', 'onRemoved B', 'answer', 'onRemoved F', 'answer']);
    });

    test('bookmarks: a move into another folder at an index, and the indexes of the siblings after a move out and after a remove (the Firefox sources, Bookmarks.sys.mjs)', async t => {
        const profile = launch(t, {
            permissions: ['bookmarks'],
            bookmarks: {toolbar_____: [
                {title: 'F', children: ['A', 'B', 'C'].map(title => ({title, url: `https://example.com/${title}`}))},
                {title: 'G', children: ['X', 'Y'].map(title => ({title, url: `https://example.com/${title}`}))},
            ]},
        });
        const {bookmarks} = profile.addon.background().browser;
        const [f, g] = await bookmarks.getChildren('toolbar_____');
        const [a, b] = await bookmarks.getChildren(f.id);
        const children = async id => (await bookmarks.getChildren(id)).map(node => `${node.index} ${node.title}`);
        const log = [];

        bookmarks.onMoved.addListener((id, info) => log.push(['onMoved', id, info]));
        bookmarks.onRemoved.addListener((id, {index}) => log.push(['onRemoved', id, index]));

        const moved = await bookmarks.move(a.id, {parentId: g.id, index: 1});

        assert.deepEqual([moved.parentId, moved.index], [g.id, 1]);
        assert.deepEqual(log.splice(0), [['onMoved', a.id, {parentId: g.id, index: 1, oldParentId: f.id, oldIndex: 0}]]);
        assert.deepEqual(await children(g.id), ['0 X', '1 A', '2 Y']);
        assert.deepEqual(await children(f.id), ['0 B', '1 C']);

        await bookmarks.remove(b.id);

        assert.deepEqual(log.splice(0), [['onRemoved', b.id, 0]]);
        assert.deepEqual(await children(f.id), ['0 C']);
    });

    test('browserSettings: verticalTabs set by the add-on is told to the background and to a page, and a tab the user closes then leaves the strip at once (README, The user, closeTab; the Firefox sources, ExtensionPreferencesManager.sys.mjs)', async t => {
        const profile = launch(t, {
            permissions: ['browserSettings'],
            windows: [{tabs: ['a', 'b', 'c'].map(name => ({name, url: urlOf(name)}))}],
        });
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = {background: [], page: []};
        const listedAtRemoval = [];
        const {verticalTabs} = background.browser.browserSettings;

        for (const [name, context] of Object.entries({background, page})) {
            context.browser.browserSettings.verticalTabs.onChange.addListener(details => heard[name].push(details));
        }

        background.browser.tabs.onRemoved.addListener(async tabId => {
            const tabs = await background.browser.tabs.query({});

            listedAtRemoval.push([tabId, tabs.some(tab => tab.id === tabId)]);
        });

        await verticalTabs.set({value: true});
        await profile.settled();
        profile.user.closeTab(profile.tab('b'));
        await profile.settled();
        await verticalTabs.clear({});
        await profile.settled();
        profile.user.closeTab(profile.tab('c'));
        await profile.settled();

        const told = [{levelOfControl: 'controlled_by_this_extension', value: true}, {levelOfControl: 'controllable_by_this_extension', value: false}];

        assert.deepEqual(heard.background, told);
        assert.deepEqual(heard.page, told);

        // under vertical tabs the closed tab is out of the query at once, without them it stays 110 ms (BEHAVIOR-REMOVE-TABS.md §4)
        assert.deepEqual(listedAtRemoval, [[profile.tab('b'), false], [profile.tab('c'), true]]);
    });

    test('browserSettings: the user takes the permission back while the add-on holds newTabPosition, and the tabs follow the value of the browser again (the Firefox sources, ExtensionPreferencesManager.sys.mjs removeSettingsForPermissions)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {permissions: ['browserSettings']});

        await scene.browser.browserSettings.newTabPosition.set({value: 'afterCurrent'});
        scene.profile.user.revokePermission('browserSettings');
        await scene.profile.settled();

        assert.equal(scene.browser.browserSettings, undefined);

        await scene.create('n1');
        await scene.profile.settled();

        // the value of the browser, relatedAfterCurrent: without an opener the end of the strip
        assert.deepEqual(await scene.strip(), ['a*', 'b', 'n1']);
    });

    test('fetch with a Request object and with headers: the handler of profile.network gets the method, the headers and the body (README, The host and the network)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const seen = [];

        // a prop of the test
        profile.network('https://api.example.com/', async request => {
            seen.push([request.method, request.url, request.headers.get('x-token'), await request.text()]);

            return new Response('ok');
        });

        // the headers of the init
        await background.fetch('https://api.example.com/b', {headers: {'X-Token': 't2'}});

        assert.deepEqual(seen.splice(0), [['GET', 'https://api.example.com/b', 't2', '']]);

        // a Request object, the standard input of fetch (MDN)
        await background.fetch(new Request('https://api.example.com/a', {method: 'PUT', headers: {'X-Token': 't1'}, body: 'b1'}));

        assert.deepEqual(seen, [['PUT', 'https://api.example.com/a', 't1', 'b1']]);
    });

    test('fetch: a status that is not a success resolves, and what the handler throws or rejects with reaches the page as it is (README, The host and the network; MDN, fetch)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const thrown = new RangeError('boom');
        const rejected = new SyntaxError('late');

        // props of the test
        profile.network('https://api.example.com/404', () => new Response('no', {status: 404, statusText: 'Not Found'}));
        profile.network('https://api.example.com/boom', () => {
            throw thrown;
        });
        profile.network('https://api.example.com/late', async () => {
            throw rejected;
        });

        const response = await background.fetch('https://api.example.com/404');

        assert.deepEqual([response.ok, response.status, response.statusText, await response.text()], [false, 404, 'Not Found', 'no']);
        await assert.rejects(background.fetch('https://api.example.com/boom'), error => error === thrown);
        await assert.rejects(background.fetch('https://api.example.com/late'), error => error === rejected);
        await profile.settled();

        assert.deepEqual(background.uncaught, []);
    });

    test('XMLHttpRequest: an answer without a Content-Length is not computable, and a status that is not a success comes to onload (README, The host and the network; MDN, XMLHttpRequest)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        // a prop of the test
        profile.network('https://api.example.com/', () => new Response('missing', {status: 404, statusText: 'Not Found'}));

        const {xhr, seen} = await sendXhr(background, 'GET', 'https://api.example.com/gone');

        assert.deepEqual(seen, ['request progress 7/0 computable:false', 'request load 7/0 computable:false']);
        assert.deepEqual([xhr.status, xhr.statusText, xhr.responseText], [404, 'Not Found', 'missing']);
    });

    test('XMLHttpRequest: upload.onprogress set after send tells nothing, and an answer whose body cannot be read gives error (README, The host and the network)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        // props of the test: an answer, and one whose body breaks while it is read
        profile.network('https://api.example.com/ok', () => Response.json({}));
        profile.network('https://api.example.com/cut', () => new Response(new ReadableStream({
            pull(controller) {
                controller.error(new TypeError('cut'));
            },
        })));

        const late = await sendXhr(background, 'POST', 'https://api.example.com/ok', {body: '{"a":1}', uploadAfterSend: true});

        assert.deepEqual(late.seen, ['request progress 2/0 computable:false', 'request load 2/0 computable:false']);

        const cut = await sendXhr(background, 'GET', 'https://api.example.com/cut');

        assert.deepEqual(cut.seen, ['request error 0/0 computable:false']);
        assert.equal(cut.xhr.status, 0);
    });

    test('XMLHttpRequest to a handler of profile.network that gives no Response: a mistake of the test, the request fails (README, The host and the network)', async () => {
        const {profile, end} = launchEndedByHand();
        const background = profile.addon.background();

        // a prop of the test: a handler that forgets the Response
        profile.network('https://api.example.com/', () => 'text');

        const {seen} = await sendXhr(background, 'GET', 'https://api.example.com/x');

        await profile.settled();

        assert.deepEqual(seen, ['request error 0/0 computable:false']);
        assert.equal(profile.mistakes.length, 1);
        assert.throws(end, failure => failure instanceof AggregateError && failure.errors.length === 1);
    });

    test('a download whose handler of profile.network gives no Response: a mistake of the test, the download fails as with a handler that throws (README, The host and the network; BEHAVIOR-DOWNLOADS.md §7)', async () => {
        const {profile, end} = launchEndedByHand();
        const {downloads} = profile.addon.background().browser;
        const deltas = [];

        // a prop of the test: a handler that forgets the Response
        profile.network('https://files.example.com/', () => 'text');
        downloads.onChanged.addListener(delta => deltas.push(delta));

        const id = await downloads.download({url: 'https://files.example.com/a.json', filename: 'a.json', saveAs: false, conflictAction: 'overwrite'});

        await profile.settled();

        const [item] = await downloads.search({id});

        // the state and the reason in one event (§7)
        assert.deepEqual([item.state, item.error], ['interrupted', 'NETWORK_FAILED']);
        assert.deepEqual(deltas.map(delta => [delta.id, delta.state?.current, delta.error?.current]), [[id, 'interrupted', 'NETWORK_FAILED']]);
        assert.equal(profile.downloadedFiles.has('a.json'), false);
        assert.equal(profile.mistakes.length, 1);
        assert.throws(end, failure => failure instanceof AggregateError && failure.errors.length === 1);
    });

    test('profile.network: the longest beginning answers whatever the order the handlers came in, and a beginning is a plain start of the address (README, The host and the network)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const answered = [];

        // props of the test: the longer beginning first, and one that does not end with a slash
        profile.network('https://api.example.com/down', request => (answered.push(`down ${request.url}`), new Response('')));
        profile.network('https://api.example.com/', request => (answered.push(`root ${request.url}`), new Response('')));

        for (const path of ['downtown', 'down/x', 'up']) {
            await background.fetch(`https://api.example.com/${path}`);
        }

        assert.deepEqual(answered, [
            'down https://api.example.com/downtown',
            'down https://api.example.com/down/x',
            'root https://api.example.com/up',
        ]);
    });

    test('downloads: the branches the README lists as not modeled throw NotModeledError (README, Coverage)', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const url = () => URL.createObjectURL(new Blob(['x']));

        throwsNotModeled(profile, () => downloads.download({url: url()}), /without a file name/);
        throwsNotModeled(profile, () => downloads.download({url: url(), filename: 'x.json', method: 'POST'}), /the method of the arguments/);
        throwsNotModeled(profile, () => downloads.download({url: url(), filename: '/abs.json'}), /absolute path/);
        throwsNotModeled(profile, () => downloads.download({url: url(), filename: 'C:/abs.json'}), /absolute path/);
        throwsNotModeled(profile, () => downloads.search({state: 'complete'}), /"downloads\.search" is not modeled: the state of the arguments/);
        throwsNotModeled(profile, () => downloads.erase({state: 'complete'}), /"downloads\.erase" is not modeled: the state of the arguments/);

        // the erase of a download in progress
        const running = await saveBlob(downloads, 'running.json');

        throwsNotModeled(profile, () => downloads.erase({id: running}), /in progress/);
        await profile.settled();

        // an answer of the network that is not a success: recorded, and the download stays in progress
        profile.network('https://files.example.com/', () => new Response('x', {status: 500}));

        const before = profile.notModeled.length;
        const failed = await downloads.download({url: 'https://files.example.com/x.bin', filename: 'x.bin', saveAs: false, conflictAction: 'overwrite'});

        await profile.settled();

        assert.deepEqual((await downloads.search({id: failed})).map(item => item.state), ['in_progress']);
        takeNotModeled(profile, before, /an answer with the status 500/);
    });

    test('XMLHttpRequest: the members the README names as not modeled throw NotModeledError (README, The host and the network)', async t => {
        const profile = launch(t);
        const {XMLHttpRequest} = profile.addon.background();

        // a prop of the test
        profile.network('https://api.example.com/', () => new Response(''));

        const xhr = new XMLHttpRequest;

        xhr.open('GET', 'https://api.example.com/x');

        throwsNotModeled(profile, () => xhr.abort(), /XMLHttpRequest\.abort/);
        throwsNotModeled(profile, () => xhr.addEventListener('load', () => {}), /XMLHttpRequest\.addEventListener/);
        throwsNotModeled(profile, () => xhr.responseType = 'json', /XMLHttpRequest\.responseType/);
        throwsNotModeled(profile, () => xhr.send(new Blob(['x'])), /a body that is not a string/);
    });

    test('the events of the containers and of the bookmarks come to a page too, and the page reads what the background made (README, The time)', async t => {
        const profile = launch(t, {permissions: ['bookmarks']});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');
        const heard = [];

        page.browser.contextualIdentities.onCreated.addListener(({contextualIdentity}) => heard.push(`container ${contextualIdentity.cookieStoreId}`));
        page.browser.bookmarks.onCreated.addListener(id => heard.push(`bookmark ${id}`));

        const container = await background.browser.contextualIdentities.create({name: 'Work', icon: 'briefcase', color: 'orange'});
        const bookmark = await background.browser.bookmarks.create({title: 'A', url: 'https://example.com/'});

        await profile.settled();

        assert.deepEqual(heard, [`container ${container.cookieStoreId}`, `bookmark ${bookmark.id}`]);
        assert.deepEqual(await page.browser.contextualIdentities.query({}), [container]);
        assert.deepEqual(await page.browser.bookmarks.get(bookmark.id), [bookmark]);
    });

    test('bookmarks: the folders under the root by getChildren and get, a bookmark by getSubTree (the Firefox sources, ext-bookmarks.js getTree, convertBookmarks)', async t => {
        const profile = launch(t, {permissions: ['bookmarks'], bookmarks: {toolbar_____: [{title: 'Example', url: 'https://example.com'}]}});
        const {bookmarks} = profile.addon.background().browser;
        const dateAdded = profile.time;
        const folderOf = (id, index, title) => ({id, title, index, dateAdded, type: 'folder', url: undefined, parentId: 'root________', dateGroupModified: dateAdded});

        // the folder of the tags takes the index 2 and is not told
        assert.deepEqual(await bookmarks.getChildren('root________'), [
            folderOf('menu________', 0, 'Bookmarks Menu'),
            folderOf('toolbar_____', 1, 'Bookmarks Toolbar'),
            folderOf('unfiled_____', 3, 'Other Bookmarks'),
            folderOf('mobile______', 4, 'Mobile Bookmarks'),
        ]);
        assert.deepEqual(await bookmarks.get('toolbar_____'), [folderOf('toolbar_____', 1, 'Bookmarks Toolbar')]);

        // a bookmark is a tree of itself, without children
        const [example] = await bookmarks.getChildren('toolbar_____');

        assert.deepEqual(await bookmarks.getSubTree(example.id), [{id: example.id, title: 'Example', index: 0, dateAdded, type: 'bookmark', url: 'https://example.com/', parentId: 'toolbar_____'}]);
    });

    test('downloads: a refused name and profile.fail leave the profile as it was (README, The tools of a test; BEHAVIOR-DOWNLOADS.md §3)', async t => {
        const profile = launch(t);
        const {downloads} = profile.addon.background().browser;
        const created = [];
        const failure = new Error('disk full');

        downloads.onCreated.addListener(item => created.push(item.id));

        const before = profile.snapshot();

        await assert.rejects(saveBlob(downloads, 'name?.json'), {message: 'filename must not contain illegal characters'});
        profile.fail('downloads.download', failure);
        await assert.rejects(saveBlob(downloads, 'valid.json'), error => error === failure);
        await profile.settled();

        assert.deepEqual(created, []);
        assert.deepEqual(profile.snapshot(), before);

        // a refused call took no id
        assert.equal(await saveBlob(downloads, 'valid.json'), 1);
    });
});

describe('Windows and tabs: the scenes of launch, reading, creating, updating', () => {
    // the window as ext-windows.js converts it without populate
    const WINDOW_KEYS = ['id', 'focused', 'top', 'left', 'width', 'height', 'incognito', 'type', 'state', 'alwaysOnTop', 'title'];

    test('a tab of launch with audible tells the sound and is found by it (README, Key of a tab; the Firefox sources, ext-tabs-base.js, matches)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', active: true}, {name: 's', url: 'https://example.com/', audible: true}]}]});
        const {browser} = profile.addon.background();
        const idsOf = tabs => tabs.map(tab => tab.id);

        assert.deepEqual([(await browser.tabs.get(profile.tab('s'))).audible, (await browser.tabs.get(profile.tab('a'))).audible], [true, false]);
        assert.deepEqual(idsOf(await browser.tabs.query({audible: true})), [profile.tab('s')]);
        assert.deepEqual(idsOf(await browser.tabs.query({audible: false})), [profile.tab('a')]);
    });

    test('a tab of launch with lastAccessed tells that moment until it is activated (BEHAVIOR-CREATE-TABS.md §58: R34.02, R34.03)', async t => {
        const started = Date.parse('2026-11-01T12:00:00Z');
        const profile = launch(t, {windows: [{tabs: [{name: 'a', active: true, lastAccessed: started - 5000}, {name: 'b', lastAccessed: started - 60000}]}]});
        const {browser} = profile.addon.background();
        const lastAccessedOf = async name => (await browser.tabs.get(profile.tab(name))).lastAccessed;

        assert.equal(profile.time, started);
        await profile.wait(1000);

        // the background tab keeps the moment of launch, the active one tells the moment of the read; the snapshot keeps both
        assert.equal(await lastAccessedOf('b'), started - 60000);

        const readAt = profile.time;

        assert.equal(await lastAccessedOf('a'), readAt);
        assert.deepEqual(profile.snapshot().windows[0].tabs.map(tab => tab.lastAccessed), [started - 5000, started - 60000]);

        // a switch stamps the tab that loses the focus with the moment of the switch
        const switchedAt = profile.time;

        await browser.tabs.update(profile.tab('b'), {active: true});
        await profile.wait(500);

        assert.equal(await lastAccessedOf('a'), switchedAt);

        const secondReadAt = profile.time;

        assert.equal(await lastAccessedOf('b'), secondReadAt);
    });

    test('windows.get, getAll, getCurrent, getLastFocused and update give the tabs only with populate (the Firefox sources: ext-windows.js, ext-tabs-base.js, convert)', async t => {
        const scene = buildScene(t, ['a*', 'b(h)'], {others: [['c*']]});
        const {browser} = scene;
        const [first, second] = scene.windowIds;

        assert.deepEqual(Object.keys(await browser.windows.get(first)), WINDOW_KEYS);

        const populated = await browser.windows.get(first, {populate: true});

        assert.deepEqual(Object.keys(populated), [...WINDOW_KEYS, 'tabs']);
        assert.deepEqual(populated.tabs.map(tab => [scene.names.get(tab.id), tab.hidden]), [['a', false], ['b', true]]);

        for (const win of await browser.windows.getAll()) {
            assert.deepEqual(Object.keys(win), WINDOW_KEYS, 'getAll()');
        }

        assert.deepEqual((await browser.windows.getCurrent({populate: true})).tabs.map(tab => scene.names.get(tab.id)), ['a', 'b']);
        assert.deepEqual(Object.keys(await browser.windows.getLastFocused()), WINDOW_KEYS);
        assert.deepEqual(Object.keys(await browser.windows.update(second, {focused: true})), WINDOW_KEYS);
    });

    test('tabs.create without a windowId while a popup window has the focus goes to the normal window (BEHAVIOR-CREATE-TABS.md §6; the Firefox sources: ext-tabs.js, getTopNormalWindow)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a'}]}, {type: 'popup', focused: true, tabs: [{name: 'p', url: '/manage/manage.html'}]}]});
        const {browser} = profile.addon.background();
        const normal = (await browser.tabs.get(profile.tab('a'))).windowId;
        const popup = (await browser.tabs.get(profile.tab('p'))).windowId;
        const created = await browser.tabs.create({url: 'https://example.com/', active: false});

        assert.deepEqual([created.windowId, created.index], [normal, 1]);
        assert.equal((await browser.tabs.query({windowId: popup})).length, 1);
    });

    test('tabs.query with lastFocusedWindow, and currentWindow of a page in a window that is not in focus (the Firefox sources: ext-tabs-base.js, query, isCurrentFor)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['c*', 'd']]});
        const {profile, browser} = scene;
        const page = profile.addon.open('/manage/manage.html');
        const named = tabs => tabs.map(tab => scene.names.get(tab.id) ?? '?').join(' ');

        await browser.windows.update(scene.windowIds[1], {focused: true});

        // the background: the current window is the one in focus
        assert.equal(named(await browser.tabs.query({active: true, lastFocusedWindow: true})), 'c');
        assert.equal(named(await browser.tabs.query({currentWindow: true})), 'c d');

        // a page: the current window is the one it is shown in
        assert.equal(named(await page.browser.tabs.query({currentWindow: true})), 'a b ?');
        assert.equal(named(await page.browser.tabs.query({windowId: page.browser.windows.WINDOW_ID_CURRENT})), 'a b ?');
        assert.equal(named(await page.browser.tabs.query({currentWindow: false, active: true})), 'c');
    });

    test('tabs.update refuses the addresses tabs.create refuses, with Illegal URL, and the tab stays as it was (BEHAVIOR-CREATE-TABS.md §16; the Firefox sources: ext-tabs.js, update)', async t => {
        const scene = buildScene(t, ['x*', 'y']);
        const {profile, browser} = scene;
        const log = watchStrip(scene, ['tabs.onUpdated']);

        for (const url of [
            'about:newtab',
            'about:home',
            'about:config',
            'data:text/plain,hello',
            'file:///',
            'javascript:void(0)',
            'chrome://browser/content/browser.xhtml',
            'view-source:file:///',
        ]) {
            await assert.rejects(browser.tabs.update(scene.id('y'), {url}), {message: `Illegal URL: ${url}`, fileName: 'undefined'}, url);
        }

        await profile.settled();

        assert.equal((await browser.tabs.get(scene.id('y'))).url, urlOf('y'));
        assert.deepEqual(log.take(), []);
    });

    test('the default active tab of launch is the first visible and loaded one; the scenes launch refuses (README, Key of a window, Key of a tab)', async t => {
        {
            const profile = launch(t, {windows: [{tabs: [{name: 'h', hidden: true}, {name: 'd', discarded: true, url: 'https://example.com/'}, {name: 'v'}]}]});
            const {browser} = profile.addon.background();

            assert.deepEqual((await browser.tabs.query({active: true})).map(tab => tab.id), [profile.tab('v')]);
        }

        for (const [windows, message] of [
            [[{tabs: [{discarded: true, active: true, url: 'https://example.com/'}, {}]}], /discarded/],
            [[{tabs: [{discarded: true, url: 'https://example.com/'}]}], /visible and loaded/],
            [[{tabs: [{}], colour: 'x'}], /colour/],
            [[{type: 'panel', tabs: [{}]}], /type/],
        ]) {
            assert.throws(() => launch(t, {windows}), message, JSON.stringify(windows));
        }
    });

    test('tabs.update with active: true in a window that is not in focus activates the tab there and moves no focus (README, tabs.update; the Firefox sources: ext-tabs.js, update)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['c*', 'd']]});
        const {profile, browser} = scene;
        const [first, second] = scene.windowIds;
        const log = watchStrip(scene, ['tabs.onActivated', 'windows.onFocusChanged'], {
            'tabs.onActivated': info => `${scene.names.get(info.tabId)}  previous:${scene.names.get(info.previousTabId)}  window:${info.windowId === second ? 'second' : info.windowId}`,
        });

        await log.call('tabs.update', browser.tabs.update(scene.id('d'), {active: true}));
        await profile.settled();

        assert.deepEqual(log.take(), ['tabs.onActivated  d  previous:c  window:second', 'tabs.update  resolved']);
        assert.equal((await browser.windows.getLastFocused()).id, first);
        assert.deepEqual([(await browser.tabs.get(scene.id('c'))).active, (await browser.tabs.get(scene.id('d'))).active], [false, true]);
    });

    test('a tab born discarded loads nothing while it stays discarded (BEHAVIOR-CREATE-TABS.md §46, §58: R34.01)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser} = scene;
        const log = watchStrip(scene, ['tabs.onUpdated']);
        const lazy = await scene.create('lazy', {discarded: true, title: 'lazy'});

        await profile.settled();
        await profile.wait(2000);

        const read = await browser.tabs.get(lazy.id);

        assert.deepEqual(log.take(), []);
        assert.deepEqual([read.url, read.title, read.discarded, read.status], [urlOf('lazy'), 'lazy', true, 'complete']);
    });

    test('an address that loads nothing tells no step of a load: about:blank, ftp, a page of an unknown extension, reader mode over a page of the add-on (BEHAVIOR-CREATE-TABS.md §16, §30: R27.04, §34)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const log = watchStrip(scene, ['tabs.onUpdated']);
        const created = [];

        for (const [name, properties] of [
            ['blank', {url: 'about:blank'}],
            ['ftp', {url: 'ftp://example.com/'}],
            ['dead', {url: 'moz-extension://9a1b7c52-3f0e-4d8a-b6c1-2e5f7a9d0c34/tab.html'}],
            ['ownreader', {url: `moz-extension://${profile.addon.uuid}/manage/manage.html`, openInReaderMode: true}],
        ]) {
            const tab = await browser.tabs.create({active: false, ...properties});

            names.set(tab.id, name);
            created.push(tab);
        }

        await profile.settled();

        // no step of a load
        assert.deepEqual(log.take(), []);

        for (const {id} of created) {
            const tab = await browser.tabs.get(id);

            assert.deepEqual([tab.url, tab.status, tab.isInReaderMode], ['about:blank', 'complete', false], names.get(id));
        }
    });

    test('the load of a page of the add-on, of view-source and of a create without a url: three steps each (README, A created tab is born on about:blank; BEHAVIOR-CREATE-TABS.md §16, §23)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const log = watchStrip(scene, ['tabs.onUpdated']);
        const ownPage = `moz-extension://${profile.addon.uuid}/manage/manage.html`;

        for (const [name, properties, url] of [
            ['own', {url: '/manage/manage.html'}, ownPage],
            ['view', {url: 'view-source:https://example.com/'}, 'view-source:https://example.com/'],
            ['nourl', {}, 'about:newtab'],
        ]) {
            names.set((await browser.tabs.create({active: false, ...properties})).id, name);
            await profile.settled();

            assert.deepEqual(log.take(), [
                `tabs.onUpdated  ${name}  {status: loading}`,
                `tabs.onUpdated  ${name}  {status: loading, url: ${url}}`,
                `tabs.onUpdated  ${name}  {status: complete}`,
            ], name);
        }
    });

    test('windows.create without a url: the log of R22.03, the home page after the answer (BEHAVIOR-CREATE-TABS.md §26, §66)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const log = watchStrip(scene, ['tabs.onCreated', 'tabs.onActivated', 'tabs.onUpdated', 'windows.onCreated', 'windows.onFocusChanged']);
        const created = await log.call('windows.create', browser.windows.create());

        names.set(created.tabs[0].id, 'tab0');

        assert.deepEqual(log.take(), [
            'tabs.onCreated  tab0  index:0 active:true url:about:blank status:complete discarded:false',
            'tabs.onActivated  tab0  previous:-',
            'windows.onCreated  type:normal focused:false',
            'windows.onFocusChanged  none',
            `windows.onFocusChanged  window ${created.id}`,
            'windows.create  resolved',
        ]);

        await profile.settled();

        assert.deepEqual(log.take(), [
            'tabs.onUpdated  tab0  {status: loading}',
            'tabs.onUpdated  tab0  {status: loading, url: about:home}',
            'tabs.onUpdated  tab0  {status: complete}',
        ]);
    });

    test('windows.create with a cookieStoreId and type popup: a popup window whose tab is in the container (BEHAVIOR-CREATE-TABS.md §60, §61: R36.01, R36.02)', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const {browser} = profile.addon.background();
        const cookieStoreId = 'firefox-container-6';
        const created = await browser.windows.create({url: 'https://example.com/', type: 'popup', cookieStoreId});

        await profile.settled();

        assert.deepEqual([created.type, created.tabs[0].cookieStoreId], ['popup', cookieStoreId]);
        assert.deepEqual((await browser.tabs.query({cookieStoreId})).map(tab => tab.id), [created.tabs[0].id]);
        assert.deepEqual(await browser.tabs.query({windowType: 'normal', cookieStoreId}), []);

        // a container that is removed takes no new window
        await browser.contextualIdentities.remove(cookieStoreId);
        await assert.rejects(browser.windows.create({url: 'https://example.com/', type: 'popup', cookieStoreId}), {message: `No cookie store exists with ID ${cookieStoreId}`});
    });

    test('a tabs.query from a listener of windows.onCreated reads every tab of the new window on about:blank (BEHAVIOR-CREATE-TABS.md §26, §27: R22.02)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser} = scene;
        const read = [];

        browser.windows.onCreated.addListener(async win => read.push(...await browser.tabs.query({windowId: win.id})));

        const created = await browser.windows.create({url: ['a', 'b', 'c'].map(urlOf)});

        await profile.settled();

        assert.deepEqual(read.map(tab => [tab.id, tab.url, tab.status, tab.discarded]), created.tabs.map(tab => [tab.id, 'about:blank', 'complete', false]));
    });

    test('the length limit counts the serialized address: two-byte letters, the page of the add-on (BEHAVIOR-CREATE-TABS.md §20: R20.05)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const LIMIT = 1_048_572;
        const base = 'https://example.com/';
        // 174 756 letters of 6 serialized characters each and 16 ascii ones after the 20 of the base: 1 048 572
        const letters = 'я'.repeat(174_756);
        const padded = `${base}${letters}${'a'.repeat(LIMIT - base.length - 6 * letters.length)}`;
        const tabsBefore = (await browser.tabs.query({})).length;

        // the refusal names the serialized address: ext-tabs.js builds the text after context.uri.resolve, and §20 printed
        // no text for two-byte letters
        for (const url of [`${base}${'я'.repeat(524_000)}`, `${padded}a`]) {
            await assert.rejects(browser.tabs.create({url, discarded: true, title: 't'}), {message: `Illegal URL: ${new URL(url).href}`});
        }

        assert.equal((await browser.tabs.query({})).length, tabsBefore, 'a refused call creates no tab');
        assert.equal((await browser.tabs.create({url: padded, discarded: true, title: 't'})).discarded, true);

        // the page of the add-on, a path with .html and a query, 1 048 572 characters
        const ownBase = `moz-extension://${profile.addon.uuid}/manage/manage.html?q=`;
        const own = `${ownBase}${'a'.repeat(LIMIT - ownBase.length)}`;
        const ownTab = await browser.tabs.create({url: own, active: false});

        await profile.settled();

        assert.equal((await browser.tabs.get(ownTab.id)).url, own);
    });

    test('tabs.update of a discarded and hidden tab on a page of an unknown uuid: it loads as the others and stays hidden (BEHAVIOR-CREATE-TABS.md §53: R27.15)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser} = scene;
        const log = watchStrip(scene, ['tabs.onUpdated']);
        const deadhidden = await scene.create('deadhidden', {url: 'moz-extension://9a1b7c52-3f0e-4d8a-b6c1-2e5f7a9d0c34/tab.html', discarded: true, title: 'dead'});
        const ownPage = `moz-extension://${profile.addon.uuid}/manage/manage.html?tab=deadhidden`;

        await browser.tabs.hide([deadhidden.id]);
        await profile.settled();
        log.take();

        const updated = await browser.tabs.update(deadhidden.id, {url: ownPage, loadReplace: true});

        assert.deepEqual([updated.url, updated.status, updated.discarded, updated.hidden], ['about:blank', 'complete', false, true]);

        await profile.settled();

        const settled = await browser.tabs.get(deadhidden.id);

        assert.deepEqual(log.take(), [
            'tabs.onUpdated  deadhidden  {discarded: false}',
            'tabs.onUpdated  deadhidden  {status: loading}',
            `tabs.onUpdated  deadhidden  {status: loading, url: ${ownPage}}`,
            'tabs.onUpdated  deadhidden  {status: complete}',
        ]);
        assert.deepEqual([settled.url, settled.status, settled.discarded, settled.hidden], [ownPage, 'complete', false, true]);
    });

    test('windows.remove of a window with a pinned and a hidden tab closes them all and the popup and the sidebar in it (README, Contexts, A window in focus that closes; BEHAVIOR-REMOVE-TABS.md §1, §6)', async t => {
        const scene = launchScene(t, {
            windows: [
                {tabs: [{name: 'a'}]},
                {focused: true, tabs: [{name: 'p', pinned: true, url: 'https://example.com/p'}, {name: 'v', active: true}, {name: 'h', hidden: true}]},
            ],
        });
        const {profile, browser} = scene;
        const [first, second] = scene.windowIds;

        // the first window was in focus before the second
        await browser.windows.update(first, {focused: true});
        await browser.windows.update(second, {focused: true});

        const sidebar = profile.addon.open('/popup/popup.html#sidebar');
        const popup = profile.addon.open('/popup/popup.html');
        const log = watchStrip(scene, ['tabs.onRemoved', 'windows.onRemoved', 'windows.onFocusChanged']);

        assert.deepEqual([sidebar.view, popup.view], ['sidebar', 'popup']);

        await log.call('windows.remove', browser.windows.remove(second));
        await profile.settled();

        assert.deepEqual(log.take(), [
            'tabs.onRemoved  p  isWindowClosing:true',
            'tabs.onRemoved  v  isWindowClosing:true',
            'tabs.onRemoved  h  isWindowClosing:true',
            'windows.onRemoved  closed',
            'windows.remove  resolved',
            'windows.onFocusChanged  none',
            `windows.onFocusChanged  window ${first}`,
        ]);
        assert.deepEqual([popup.closed, sidebar.closed], [true, true]);
        assert.equal(await browser.sidebarAction.isOpen({windowId: first}), false);
    });

    test('profile.fail on tabs.create, windows.create and tabs.update: no event, no change of the profile; profile.latency on tabs.create (README, The tools of a test)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const log = watchStrip(scene, ['tabs.onCreated', 'tabs.onUpdated', 'windows.onCreated']);
        const boom = new Error('boom');
        const before = profile.snapshot();

        for (const [name, call] of [
            ['tabs.create', () => browser.tabs.create({url: urlOf('n')})],
            ['windows.create', () => browser.windows.create({url: urlOf('w')})],
            ['tabs.update', () => browser.tabs.update(scene.id('x'), {url: urlOf('moved')})],
        ]) {
            profile.fail(name, boom);
            await assert.rejects(call(), error => error === boom, name);
            assert.equal(profile.calls(name).at(-1).error.message, 'boom', name);
        }

        await profile.settled();

        assert.deepEqual(log.take(), []);
        assert.deepEqual(profile.snapshot(), before);

        // the trip of a create takes 50 ms: tabs.onCreated before the answer, the load after it
        profile.latency('tabs.create', 50);

        const calledAt = profile.time;
        const created = await log.call('tabs.create', browser.tabs.create({url: urlOf('slow'), active: false}));

        names.set(created.id, 'slow');

        assert.equal(profile.time - calledAt, 50);

        await profile.settled();

        assert.deepEqual(log.take(), [
            'tabs.onCreated  slow  index:1 active:false url:about:blank status:complete discarded:false',
            'tabs.create  resolved',
            'tabs.onUpdated  slow  {status: loading}',
            `tabs.onUpdated  slow  {status: loading, url: ${urlOf('slow')}}`,
            'tabs.onUpdated  slow  {status: complete}',
        ]);
    });

    test('profile.snapshot() of the windows is a copy: a refused create changes nothing, a create adds its tab, time alone changes nothing (README, profile.snapshot)', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const {profile, browser} = scene;
        const first = profile.snapshot();

        first.windows[0].tabs[0].url = 'x';

        const copy = profile.snapshot();

        assert.equal(copy.windows[0].tabs[0].url, urlOf('a'));

        await assert.rejects(browser.tabs.create({url: 'about:config'}), {message: 'Illegal URL: about:config'});
        assert.deepEqual(profile.snapshot(), copy, 'a refused create');

        await scene.create('n');
        await profile.settled();

        const created = profile.snapshot();

        assert.deepEqual(created.windows[0].tabs.map(tab => tab.url), [urlOf('a'), urlOf('b'), urlOf('n')]);

        await profile.wait(1000);

        assert.deepEqual(profile.snapshot(), created, 'the active tab keeps its stamp in the snapshot');
    });

    test('a relative address of tabs.create is read against the page that calls (the Firefox sources: ext-tabs.js, create, context.uri.resolve)', async t => {
        const profile = launch(t);
        const popup = profile.addon.open('/popup/popup.html');
        const created = await popup.browser.tabs.create({url: '../manage/manage.html', active: false});

        await profile.settled();

        assert.equal((await popup.browser.tabs.get(created.id)).url, `moz-extension://${profile.addon.uuid}/manage/manage.html`);
    });

    test('muted on a tab the user muted: the same value changes nothing, the other one names the add-on (README, tabs.update; the Firefox sources: ext-tabs.js, update, toggleMuteAudio)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a', active: true}, {name: 'm', muted: true}]}]});
        const {browser} = profile.addon.background();
        const told = [];
        const id = profile.tab('m');

        browser.tabs.onUpdated.addListener((tabId, changeInfo) => told.push(changeInfo));

        assert.deepEqual((await browser.tabs.update(id, {muted: true})).mutedInfo, {muted: true, reason: 'user'});
        await profile.settled();
        assert.deepEqual(told.splice(0), [], 'the same value');

        assert.deepEqual((await browser.tabs.update(id, {muted: false})).mutedInfo, {muted: false, reason: 'extension', extensionId: ADDON_ID});
        await profile.settled();
        assert.deepEqual(told.splice(0), [{mutedInfo: {muted: false, reason: 'extension', extensionId: ADDON_ID}}]);

        await browser.tabs.update(id, {muted: false});
        await profile.settled();
        assert.deepEqual(told.splice(0), [], 'the same value again');
    });

    test('reader mode over a page that is not an article, in a container, and the flag of the tabs that stay blank: R27.03-R27.05 (BEHAVIOR-CREATE-TABS.md §30)', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const {browser} = profile.addon.background();
        const readerUrl = 'about:reader?url=https%3A%2F%2Fexample.com%2F';
        const plain = await browser.tabs.create({url: 'https://example.com/', openInReaderMode: true, active: false});
        const contained = await browser.tabs.create({url: 'https://example.com/', openInReaderMode: true, active: false, cookieStoreId: 'firefox-container-6'});
        const stays = await Promise.all(['view-source:https://example.com/', `moz-extension://${profile.addon.uuid}/manage/manage.html`, 'about:blank'].map(url => browser.tabs.create({url, openInReaderMode: true, active: false})));

        await profile.settled();

        const read = async ({id}) => {
            const tab = await browser.tabs.get(id);

            return [tab.url, tab.isInReaderMode, tab.status, tab.cookieStoreId];
        };

        assert.deepEqual(await read(plain), [readerUrl, true, 'complete', 'firefox-default']);
        assert.deepEqual(await read(contained), [readerUrl, true, 'complete', 'firefox-container-6']);
        assert.deepEqual(await Promise.all(stays.map(read)), Array(3).fill(['about:blank', false, 'complete', 'firefox-default']));
    });

    test('windows.getCurrent and getLastFocused of the background while a popup window is in focus give the popup window (the Firefox sources: ext-windows.js, topWindow)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'a'}]}, {type: 'popup', focused: true, tabs: [{name: 'p'}]}]});
        const {browser} = profile.addon.background();
        const popup = (await browser.tabs.get(profile.tab('p'))).windowId;

        assert.equal((await browser.windows.getCurrent()).id, popup);
        assert.equal((await browser.windows.getLastFocused()).id, popup);
        assert.equal((await browser.windows.getLastFocused({windowTypes: ['normal']})).id, popup);
        assert.deepEqual((await browser.tabs.query({currentWindow: true})).map(tab => tab.id), [profile.tab('p')]);
    });

    test('windows.create with titlePreface answers the window with the preface and its tabs; windows.update takes the preface away (the Firefox sources: ext-windows.js, create, update)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const preface = `${EXTENSION_NAME} - `;
        const created = await browser.windows.create({url: urlOf('n'), titlePreface: preface});

        await profile.settled();

        assert.deepEqual([created.title.startsWith(preface), created.tabs.length], [true, 1]);
        assert.equal((await browser.windows.get(created.id)).title.startsWith(preface), true);
        assert.equal((await browser.windows.update(created.id, {titlePreface: ''})).title.startsWith(preface), false);
    });

    test('the branches of tabs.create the README names as not modeled throw NotModeledError and create no tab (README, Coverage, not modeled: tabs.create)', async t => {
        const count = async browser => (await browser.tabs.query({})).length;

        // a page of the add-on that is not a file of it, an about: page §16 does not list, a window that is not a normal one
        {
            const profile = launch(t, {windows: [{tabs: [{name: 'a'}]}, {type: 'popup', tabs: [{name: 'p'}]}]});
            const {browser} = profile.addon.background();
            const popup = (await browser.tabs.get(profile.tab('p'))).windowId;
            const before = await count(browser);

            throwsNotModeled(profile, () => browser.tabs.create({url: '/nope.html', active: false}), /not a file of it/);
            throwsNotModeled(profile, () => browser.tabs.create({url: 'about:preferences', active: false}), /an address of a kind that was not measured, about:/);
            throwsNotModeled(profile, () => browser.tabs.create({windowId: popup, active: false}), /not a normal one/);
            assert.equal(await count(browser), before);
        }

        // a page of a disabled extension
        {
            const scene = buildScene(t, ['x*'], {extensions: [{id: OTHER_ID, name: 'Other'}]});
            const {profile, browser} = scene;
            const other = (await browser.management.getAll()).find(extension => extension.id === OTHER_ID);
            const page = other.hostPermissions[0].replace('*', 'options/options.html');

            profile.user.disableExtension(OTHER_ID);
            await profile.settled();

            throwsNotModeled(profile, () => browser.tabs.create({url: page, active: false}), /disabled extension/);
            assert.equal(await count(browser), 1);
        }

        // without an index: an opener under atEnd and afterCurrent, a hidden and a pinned opener under relatedAfterCurrent;
        // afterCurrent with the active tab among the pinned ones
        for (const [newTabPosition, cells, opener, message] of [
            ['atEnd', ['p*', 'a'], 'p', /without an index with an opener under (atEnd|afterCurrent)/],
            ['afterCurrent', ['p*', 'a'], 'p', /without an index with an opener under (atEnd|afterCurrent)/],
            ['relatedAfterCurrent', ['a*', 'h(h)'], 'h', /with a hidden opener or with a pinned one/],
            ['relatedAfterCurrent', ['q(p)', 'a*'], 'q', /with a hidden opener or with a pinned one/],
            ['afterCurrent', ['q*(p)', 'r(p)', 'a'], null, /the active tab among the pinned tabs/],
        ]) {
            const scene = buildScene(t, cells, {browserSettings: {newTabPosition}});
            const {profile, browser} = scene;
            const properties = opener ? {openerTabId: scene.id(opener)} : {};

            throwsNotModeled(profile, () => browser.tabs.create({windowId: scene.windowId, active: false, ...properties}), message);
            assert.equal(await count(browser), cells.length, `${newTabPosition} ${cells}`);
        }
    });

    test('the branches of tabs.update the README names as not modeled throw NotModeledError and leave the strip as it was (README, Coverage, not modeled: tabs.update)', async t => {
        const scene = buildScene(t, ['p1(p)', 'p2(p)', 'x*']);
        const {profile, browser} = scene;
        const dead = await scene.create('dead', {url: 'moz-extension://9a1b7c52-3f0e-4d8a-b6c1-2e5f7a9d0c34/tab.html', discarded: true, title: 'dead'});

        await profile.settled();

        const before = await scene.strip();

        throwsNotModeled(profile, () => browser.tabs.update(scene.id('x'), {url: 'ftp://example.com/'}), /an address nothing is loaded for/);
        throwsNotModeled(profile, () => browser.tabs.update(scene.id('x'), {url: 'moz-extension://9a1b7c52-3f0e-4d8a-b6c1-2e5f7a9d0c34/tab.html'}), /an address nothing is loaded for/);
        throwsNotModeled(profile, () => browser.tabs.update(dead.id, {active: true}), /discarded tab on an address nothing is loaded for/);
        throwsNotModeled(profile, () => browser.tabs.update(scene.id('p1'), {pinned: false}), /pinned tabs after it/);
        await profile.settled();

        assert.deepEqual(await scene.strip(), before);
        assert.equal((await browser.tabs.get(scene.id('x'))).url, urlOf('x'));
    });

    test('tabs.query by muted, and the window filters together: a windowId the current window drops, the last focused window of another type (the Firefox sources: ext-tabs-base.js, query, matches)', async t => {
        const profile = launch(t, {
            windows: [
                {tabs: [{name: 'a', active: true}, {name: 'm', muted: true}]},
                {type: 'popup', tabs: [{name: 'x'}]},
            ],
        });
        const {browser} = profile.addon.background();
        const popup = (await browser.tabs.get(profile.tab('x'))).windowId;

        assert.deepEqual((await browser.tabs.query({muted: true})).map(tab => tab.id), [profile.tab('m')]);
        assert.deepEqual(await browser.tabs.query({currentWindow: true, windowId: popup}), []);
        assert.deepEqual(await browser.tabs.query({lastFocusedWindow: true, windowType: 'popup'}), []);
    });

    test('a listener of tabs.onUpdated with a filter of pinned or of mutedInfo gets that change alone (README, The opener of a tab: the filter of properties; BEHAVIOR-CREATE-TABS.md §64, §65)', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const {profile, browser} = scene;
        const pinned = [];
        const muted = [];

        browser.tabs.onUpdated.addListener((tabId, changeInfo) => pinned.push([tabId, changeInfo]), {properties: ['pinned']});
        browser.tabs.onUpdated.addListener((tabId, changeInfo) => muted.push([tabId, changeInfo]), {properties: ['mutedInfo']});

        await browser.tabs.update(scene.id('b'), {pinned: true});
        await scene.create('m', {muted: true});
        await profile.settled();

        assert.deepEqual(pinned.map(([tabId, changeInfo]) => [scene.names.get(tabId), changeInfo]), [['b', {pinned: true}]]);
        assert.deepEqual(muted.map(([tabId, changeInfo]) => [scene.names.get(tabId), changeInfo]), [['m', {mutedInfo: {muted: true, reason: 'extension', extensionId: ADDON_ID}}]]);
    });

    test('tabs.update with active: false, and with active: true on the active tab, tells nothing (the Firefox sources: ext-tabs.js, update; Tabbrowser.sys.mjs, setSelectedTab)', async t => {
        const scene = buildScene(t, ['a*', 'b']);
        const {profile, browser} = scene;
        const log = watchStrip(scene, ['tabs.onActivated']);

        await browser.tabs.update(scene.id('a'), {active: false});
        await browser.tabs.update(scene.id('a'), {active: true});
        await profile.settled();

        assert.deepEqual(await scene.strip(), ['a*', 'b']);
        assert.deepEqual(log.take(), []);
    });

    test('a refused tabs.create tells no tabs.onCreated; its callback gets runtime.lastError (README, What tabs.create takes as a url; The schemas of Firefox: the callback)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const created = [];
        const answers = [];

        browser.tabs.onCreated.addListener(tab => created.push(tab.id));

        await assert.rejects(browser.tabs.create({url: 'about:config'}), {message: 'Illegal URL: about:config'});
        assert.equal(browser.tabs.create({url: 'about:config'}, (...args) => answers.push([args.length, browser.runtime.lastError?.message])), undefined);
        await profile.settled();

        assert.deepEqual(created, []);
        assert.deepEqual(answers, [[0, 'Illegal URL: about:config']]);
    });
});

describe('Tabs that close, move, hide and are discarded; the opener', () => {
    // the events as the listeners get them: [name, ...arguments]
    function recordEvents(browser, events) {
        const records = [];

        for (const event of events) {
            const [namespace, key] = event.split('.');

            browser[namespace][key].addListener((...args) => records.push([event, ...args]));
        }

        return records;
    }

    // activeInfo with the key previousTabId always there, so that an absent key and undefined read the same
    const activeInfoOf = info => ({...info, previousTabId: info.previousTabId});

    const STRIP_EVENTS = ['tabs.onCreated', 'tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated', 'tabs.onMoved', 'tabs.onDetached', 'tabs.onAttached', 'windows.onCreated', 'windows.onRemoved', 'windows.onFocusChanged'];

    test('the window fields of the tab events: onMoved, onRemoved, onActivated, onDetached, onAttached (MDN; the Firefox sources: parent-ext-tabs.js, parent-ext-browser.js)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'c'], {others: [['w*', 'w2'], ['z*']]});
        const {browser, profile, id} = scene;
        const [windowA, windowB, windowZ] = scene.windowIds;
        const records = recordEvents(browser, ['tabs.onMoved', 'tabs.onRemoved', 'tabs.onActivated', 'tabs.onDetached', 'tabs.onAttached']);

        await browser.tabs.move(id('c'), {index: 0});
        await browser.tabs.remove(id('w'));
        await browser.tabs.move(id('b'), {windowId: windowB, index: -1});
        await browser.windows.remove(windowZ);
        await profile.settled();

        assert.deepEqual(records.map(([event, ...args]) => event === 'tabs.onActivated' ? [event, activeInfoOf(args[0])] : [event, ...args]), [
            ['tabs.onMoved', id('c'), {windowId: windowA, fromIndex: 2, toIndex: 0}],
            ['tabs.onRemoved', id('w'), {windowId: windowB, isWindowClosing: false}],
            ['tabs.onActivated', {tabId: id('w2'), previousTabId: undefined, windowId: windowB}],
            ['tabs.onDetached', id('b'), {oldWindowId: windowA, oldPosition: 2}],
            ['tabs.onAttached', id('b'), {newWindowId: windowB, newPosition: 1}],
            ['tabs.onRemoved', id('z'), {windowId: windowZ, isWindowClosing: true}],
        ]);
    });

    test('the focus after a close passes over hidden tabs, to the right and to the left, by tabs.remove and by the user (BEHAVIOR-REMOVE-TABS.md §2, §3, §4)', async t => {
        for (const close of ['tabs.remove', 'closeTab']) {
            for (const [cells, next, after] of [
                [['a', 'b*', 'h(h)', 'c'], 'c', ['a', 'h(h)', 'c*']],
                [['a', 'h(h)', 'b*'], 'a', ['a*', 'h(h)']],
            ]) {
                const scene = buildScene(t, cells);
                const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated']);

                if (close === 'tabs.remove') {
                    await scene.browser.tabs.remove(scene.id('b'));
                } else {
                    scene.profile.user.closeTab(scene.id('b'));
                }

                await scene.profile.settled();

                assert.deepEqual(log.take(), ['tabs.onRemoved  b  isWindowClosing:false', `tabs.onActivated  ${next}  previous:-`], `${close} in ${cells}`);
                assert.deepEqual(await scene.strip(), after, `${close} in ${cells}`);
            }
        }
    });

    test('tabs.remove of a hidden tab that is not the last one: only its tabs.onRemoved, before the answer (BEHAVIOR-REMOVE-TABS.md §1, §3)', async t => {
        const scene = buildScene(t, ['a*', 'h(h)', 'b']);
        const {browser, profile, id} = scene;
        const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated', 'windows.onRemoved']);

        await log.call('tabs.remove', browser.tabs.remove(id('h')));
        await profile.settled();

        assert.deepEqual(log.take(), ['tabs.onRemoved  h  isWindowClosing:false', 'tabs.remove  resolved']);
        assert.deepEqual(await scene.strip(), ['a*', 'b']);
        await assert.rejects(browser.tabs.get(id('h')), {message: `Invalid tab ID: ${id('h')}`});
    });

    test('R13.03, R13.05: hidden tabs on both sides, and a discarded hidden tab, do not keep the window (BEHAVIOR-REMOVE-TABS.md §1)', async t => {
        const WATCH = ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated', 'windows.onRemoved'];
        // the lines of the close: the tabs.onRemoved of every tab in any order, then windows.onRemoved last
        const assertClosed = async (scene, log, tabNames) => {
            await scene.browser.tabs.remove(scene.profile.tab('v'));
            await scene.profile.settled();

            const lines = log.take();

            assert.equal(lines.at(-1), 'windows.onRemoved  closed');
            assert.deepEqual(lines.slice(0, -1).toSorted(), tabNames.map(name => `tabs.onRemoved  ${name}  isWindowClosing:true`).toSorted());
            await assert.rejects(scene.browser.windows.get(scene.windowIds[0]), {message: `Invalid window ID: ${scene.windowIds[0]}`});
        };

        // R13.03: hidden neighbours on both sides
        {
            const scene = buildScene(t, ['h1(h)', 'v*', 'h2(h)'], {others: [['other']]});

            await assertClosed(scene, watchStrip(scene, WATCH), ['h1', 'v', 'h2']);
        }

        // R13.05: a discarded hidden tab
        {
            const scene = launchScene(t, {
                windows: [
                    {tabs: [{name: 'v', url: urlOf('v'), active: true}, {name: 'h', url: urlOf('h'), hidden: true, discarded: true}]},
                    {tabs: [{name: 'other', url: urlOf('other')}]},
                ],
            });

            await assertClosed(scene, watchStrip(scene, WATCH), ['v', 'h']);
        }
    });

    test('R13.01 whole: the answer comes before the window closes, and the focus is told after it (BEHAVIOR-REMOVE-TABS.md §1, §6)', async t => {
        const scene = buildScene(t, ['v1*', 'v2', 'h1(h)', 'h2(h)'], {others: [['other']]});
        const {browser, profile, id} = scene;
        const [windowA, other] = scene.windowIds;

        // the window that was in focus before the scene window is `other`
        await browser.windows.update(other, {focused: true});
        await browser.windows.update(windowA, {focused: true});
        await profile.settled();

        const log = watchStrip(scene, ['tabs.onRemoved', 'windows.onRemoved', 'windows.onFocusChanged']);

        await log.call('tabs.remove', browser.tabs.remove([id('v1'), id('v2')]));
        await profile.settled();

        const lines = log.take();
        const v2 = 'tabs.onRemoved  v2  isWindowClosing:false';

        // where v2 stands against the answer is not asserted (README, "simpler way")
        assert.ok(lines.includes(v2));
        assert.deepEqual(lines.filter(line => line !== v2), [
            'tabs.remove  resolved',
            'tabs.onRemoved  v1  isWindowClosing:true',
            'tabs.onRemoved  h1  isWindowClosing:true',
            'tabs.onRemoved  h2  isWindowClosing:true',
            'windows.onRemoved  closed',
            'windows.onFocusChanged  none',
            `windows.onFocusChanged  window ${other}`,
        ]);
        assert.equal((await browser.windows.getLastFocused()).id, other);
    });

    test('the active tab closes together with its right neighbour: the next one takes the focus, once (BEHAVIOR-REMOVE-TABS.md §2; the Firefox sources: Tabbrowser.sys.mjs, removeTabs)', async t => {
        const scene = buildScene(t, ['a', 'b*', 'c', 'd']);
        const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

        await scene.browser.tabs.remove([scene.id('b'), scene.id('c')]);
        await scene.profile.settled();

        const lines = log.take();

        // the two tabs.onRemoved of a list in any order
        assert.deepEqual(lines.slice(0, 2).toSorted(), ['tabs.onRemoved  b  isWindowClosing:false', 'tabs.onRemoved  c  isWindowClosing:false']);
        assert.deepEqual(lines.slice(2), ['tabs.onActivated  d  previous:-']);
        assert.deepEqual(await scene.strip(), ['a', 'd*']);
    });

    test('the active tab of a window that is not in focus closes: its window gets a new active tab, the focus stays (BEHAVIOR-REMOVE-TABS.md §2, §6)', async t => {
        const scene = buildScene(t, ['a*'], {others: [['s1*', 's2']]});
        const {browser, profile, id} = scene;
        const [windowA, windowB] = scene.windowIds;
        const records = recordEvents(browser, ['tabs.onRemoved', 'tabs.onActivated', 'windows.onFocusChanged']);

        await browser.tabs.remove(id('s1'));
        await profile.settled();

        assert.deepEqual(records.map(([event, ...args]) => event === 'tabs.onActivated' ? [event, activeInfoOf(args[0])] : [event, ...args]), [
            ['tabs.onRemoved', id('s1'), {windowId: windowB, isWindowClosing: false}],
            ['tabs.onActivated', {tabId: id('s2'), previousTabId: undefined, windowId: windowB}],
        ]);
        assert.equal((await browser.windows.getLastFocused()).id, windowA);
        assert.deepEqual((await browser.tabs.query({active: true, windowId: windowA})).map(tab => tab.id), [id('a')]);
        assert.deepEqual(await scene.strip(windowB), ['s2*']);
    });

    test('R23.02: a tabs.create at the count, made inside tabs.onRemoved of tabs.remove, appends (BEHAVIOR-REMOVE-TABS.md §3)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'c', 'd']);
        const {browser, profile} = scene;
        const inside = [];

        browser.tabs.onRemoved.addListener(async () => {
            const tabs = await browser.tabs.query({windowId: scene.windowId});
            const {index} = await scene.create('n1', {index: tabs.length});

            inside.push(`count:${tabs.length}, n1 at index ${index}`);
        });

        await browser.tabs.remove(scene.id('b'));
        await profile.settled();

        assert.deepEqual(inside, ['count:3, n1 at index 3']);
        assert.deepEqual(await scene.strip(), ['a*', 'c', 'd', 'n1']);
    });

    test('the three animations of a close are counted per window (the Firefox sources: Tabbrowser.sys.mjs, removeTab, _removingTabs of each window)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'c', 'd', 'e'], {others: [['w*', 'x']]});
        const {browser, profile, id, names} = scene;
        const inside = [];
        const removedAt = [];

        browser.tabs.onRemoved.addListener(async (tabId, {windowId}) => {
            removedAt.push(profile.time);

            if (tabId === id('x') || tabId === id('e')) {
                const tabs = await browser.tabs.query({windowId});

                inside.push(`${names.get(tabId)}: ${tabs.map(tab => `${names.get(tab.id)}@${tab.index}`).join(' ')}`);
            }
        });

        for (const name of ['b', 'c', 'd', 'x', 'e']) {
            profile.user.closeTab(id(name));
        }

        await profile.settled();

        // x is the first close of its window: it plays its animation; e is the fourth of its window: it leaves at once
        assert.deepEqual(inside, ['x: w@0 x@1', 'e: a@0 b@1 c@2 d@3']);
        assert.equal(removedAt.length, 5);
        assert.equal(profile.time - Math.max(...removedAt), 110);
        assert.deepEqual([await scene.strip(), await scene.strip(scene.windowIds[1])], [['a*'], ['w*']]);
    });

    test('the user closes the opener: the link goes with no event, and a -1 after it is told once (BEHAVIOR-OPENER.md §6, §20)', async t => {
        const scene = buildScene(t, ['x*', 'g', 'p', 'c']);
        const {profile} = scene;

        await scene.point('c', 'p');

        const lines = watchLinks(scene);

        profile.user.closeTab(scene.id('p'));
        await profile.settled();

        assert.deepEqual([await scene.links(), lines.splice(0)], [['x*', 'g', 'c'], ['tabs.onRemoved  p']]);

        await scene.point('c', null);
        await scene.point('c', null);
        await profile.settled();

        assert.deepEqual(lines, ['tabs.onUpdated  c  {openerTabId: none}  tab.opener=none']);
    });

    test('R44.22: the user closes a tab whose link tabs.update set: the right neighbour takes the focus (BEHAVIOR-OPENER.md §18)', async t => {
        const scene = buildScene(t, ['p*', 'x', 'c', 'y']);

        await scene.activate('x');
        await scene.activate('c');
        await scene.point('c', 'p');
        await scene.profile.settled();

        const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

        scene.profile.user.closeTab(scene.id('c'));
        await scene.profile.settled();

        assert.deepEqual(log.take(), ['tabs.onRemoved  c  isWindowClosing:false', 'tabs.onActivated  y  previous:-']);
        assert.deepEqual(await scene.strip(), ['p', 'x', 'y*']);
    });

    test('a hidden opener makes a change of the strip since the link harmless: the right neighbour takes the focus (README, the not-modeled list; BEHAVIOR-OPENER.md §18)', async t => {
        const scene = await childScene(t, {active: true});
        const {browser, profile} = scene;

        await browser.tabs.hide(scene.id('p'));
        await scene.create('d');
        await profile.settled();

        const log = watchStrip(scene, ['tabs.onRemoved', 'tabs.onActivated']);

        await browser.tabs.remove(scene.id('c'));
        await profile.settled();

        assert.deepEqual(log.take(), ['tabs.onRemoved  c  isWindowClosing:false', 'tabs.onActivated  y  previous:-']);
        assert.deepEqual(await scene.strip(), ['p(h)', 'x', 'y*', 'd']);
    });

    test('a write that does not change the opener tells nothing; a -1 while the opener is in another window is told once (BEHAVIOR-OPENER.md §10, §20, T5)', async t => {
        // a -1 on a tab that never had a link, and the opener a tab has already
        {
            const scene = buildScene(t, ['p*', 'c', 'x']);
            const {browser, profile} = scene;
            const lines = watchLinks(scene);

            await scene.point('c', null);

            const created = await scene.create('n', {openerTabId: scene.id('p'), index: 3});

            await browser.tabs.update(created.id, {openerTabId: scene.id('p')});
            await profile.settled();

            assert.deepEqual(lines, []);
            assert.equal((await browser.tabs.get(created.id)).openerTabId, scene.id('p'));
        }

        // the opener is away in another window: the first -1 is told, the second is not
        {
            const scene = buildScene(t, ['x*', 'p', 'c1', 'c2'], {others: [['s1*']]});
            const {browser, profile} = scene;

            await scene.point('c1', 'p');
            await scene.point('c2', 'p');
            await browser.tabs.move(scene.id('p'), {windowId: scene.windowIds[1], index: -1});
            await profile.settled();

            const lines = watchLinks(scene);

            await scene.point('c1', null);
            await scene.point('c1', null);
            await profile.settled();

            assert.deepEqual(lines, ['tabs.onUpdated  c1  {openerTabId: none}  tab.opener=none']);
        }
    });

    test('tabs.move to another window at an explicit index: the block, an index past the end, a hidden and a hidden discarded tab (README, tabs.move; BEHAVIOR-MOVE-TABS.md §1, §3)', async t => {
        const scene = buildScene(t, ['keepA*', 'm1', 'm2', 'h(h)', 'hd(h)'], {others: [['w*']]});
        const {browser, profile, id} = scene;
        const [, windowB] = scene.windowIds;

        await browser.tabs.discard(id('hd'));
        await profile.settled();

        const log = watchStrip(scene, ['tabs.onDetached', 'tabs.onAttached', 'tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated']);
        const moved = await log.call('tabs.move', browser.tabs.move([id('m1'), id('m2')], {windowId: windowB, index: 0}));

        assert.deepEqual(log.take(), [
            'tabs.onDetached  m1  from index:1',
            'tabs.onAttached  m1  to index:0  [other window]',
            'tabs.onDetached  m2  from index:1',
            'tabs.onAttached  m2  to index:1  [other window]',
            'tabs.move  resolved',
        ]);
        assert.deepEqual(moved.map(tab => [scene.names.get(tab.id), tab.index]), [['m1', 0], ['m2', 1]]);

        // an index past the end is the end
        const [hidden] = await browser.tabs.move(id('h'), {windowId: windowB, index: 99});

        assert.deepEqual([hidden.index, hidden.hidden], [3, false]);

        const [hiddenDiscarded] = await browser.tabs.move(id('hd'), {windowId: windowB, index: 1});

        assert.deepEqual([hiddenDiscarded.index, hiddenDiscarded.hidden], [1, true]);
        await profile.settled();
        assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [['keepA*'], ['m1', 'hd(h)', 'm2', 'w*', 'h']]);
    });

    test('R32.02, R32.06: the sessions values a discarded tab lost on a move stay lost after its load, and a tab born discarded loses them too (BEHAVIOR-MOVE-TABS.md §7)', async t => {
        const scene = buildScene(t, ['keepA*', 'd'], {others: [['keepB*']]});
        const {browser, profile, id} = scene;
        const [, windowB] = scene.windowIds;

        await browser.tabs.discard(id('d'));

        const lazy = await scene.create('lazy', {discarded: true, title: 'lazy'});

        await browser.sessions.setTabValue(id('d'), 'k', 'v');
        await browser.sessions.setTabValue(lazy.id, 'k', 'v');
        await browser.tabs.move([id('d'), lazy.id], {windowId: windowB, index: -1});

        assert.deepEqual([await browser.sessions.getTabValue(id('d'), 'k'), await browser.sessions.getTabValue(lazy.id, 'k')], [undefined, undefined]);

        await browser.tabs.update(id('d'), {active: true});
        await profile.settled();

        assert.deepEqual([(await browser.tabs.get(id('d'))).discarded, await browser.sessions.getTabValue(id('d'), 'k')], [false, undefined]);
    });

    test('tabs.move with the windowId of the own window is a move inside it: onMoved alone, the links, the sessions values and lastAccessed stay (README, tabs.move; BEHAVIOR-MOVE-TABS.md §4, §7, §8; the Firefox sources: parent-ext-tabs.js, isSameWindow)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'c']);
        const {browser, profile, id} = scene;
        const stamps = async () => (await Promise.all(['b', 'c'].map(name => browser.tabs.get(id(name))))).map(tab => tab.lastAccessed);

        await scene.point('c', 'a');
        await browser.tabs.discard(id('b'));
        await browser.sessions.setTabValue(id('b'), 'k', 'v');
        await profile.settled();

        const before = await stamps();

        await profile.wait(500);

        const log = watchStrip(scene, ['tabs.onMoved', 'tabs.onDetached', 'tabs.onAttached', 'tabs.onUpdated']);

        await browser.tabs.move([id('c'), id('b')], {windowId: scene.windowId, index: 0});
        await profile.settled();

        assert.deepEqual(log.take(), ['tabs.onMoved  c  2 → 0', 'tabs.onMoved  b  2 → 1']);
        assert.deepEqual(await scene.links(), ['c→a', 'b', 'a*']);
        assert.equal(await browser.sessions.getTabValue(id('b'), 'k'), 'v');
        assert.deepEqual(await stamps(), before);
    });

    test('tabs.hide and tabs.discard pass over the active tab of a window that is not in focus (README, tabs.hide, tabs.discard; BEHAVIOR-TABGROUPS.md §9)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['s1*', 's2']]});
        const {browser, profile, id} = scene;
        const [, windowB] = scene.windowIds;
        const log = watchStrip(scene, ['tabs.onUpdated', 'tabs.onActivated']);

        assert.deepEqual(await browser.tabs.hide([id('s1'), id('s2')]), [id('s2')]);
        assert.deepEqual(log.take(), ['tabs.onUpdated  s2  {hidden: true}']);

        await browser.tabs.discard([id('s1'), id('s2')]);
        await profile.settled();

        assert.deepEqual(log.take(), ['tabs.onUpdated  s2  {discarded: true}']);

        const s1 = await browser.tabs.get(id('s1'));

        assert.deepEqual([s1.active, s1.hidden, s1.discarded], [true, false, false]);
        assert.deepEqual(await scene.strip(windowB), ['s1*', 's2(h)']);
    });

    test('profile.user.moveTab of a pinned tab among the pinned ones: the press, then tabs.onMoved (README, moveTab; BEHAVIOR-MOVE-TABS.md §10)', async t => {
        const scene = buildScene(t, ['p(p)', 'q(p)', 'a*']);
        const log = watchStrip(scene, ['tabs.onActivated', 'tabs.onMoved', 'tabs.onUpdated']);

        scene.profile.user.moveTab(scene.id('q'), 0);
        await scene.profile.settled();

        assert.deepEqual(log.take(), ['tabs.onActivated  q  previous:a', 'tabs.onMoved  q  1 → 0']);
        assert.deepEqual(await scene.strip(), ['q*(p)', 'p(p)', 'a']);
    });

    test('the active tab moved out leaves a pinned tab behind, which keeps the window and takes the focus (README, the active tab moved to another window; BEHAVIOR-REMOVE-TABS.md §2; BEHAVIOR-MOVE-TABS.md §9)', async t => {
        const scene = buildScene(t, ['p(p)', 'm*'], {others: [['s1*']]});
        const {browser, profile, id} = scene;
        const [, windowB] = scene.windowIds;
        const log = watchStrip(scene, ['tabs.onDetached', 'tabs.onAttached', 'tabs.onMoved', 'tabs.onActivated', 'tabs.onRemoved', 'windows.onRemoved']);

        await log.call('tabs.move', browser.tabs.move(id('m'), {windowId: windowB, index: -1}));
        await profile.settled();

        assert.deepEqual(log.take(), [
            'tabs.onDetached  m  from index:1',
            'tabs.onAttached  m  to index:1  [other window]',
            'tabs.onActivated  p  previous:-',
            'tabs.move  resolved',
        ]);
        assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [['p*(p)'], ['s1*', 'm']]);
    });

    test('the pinned edge inside a window: -1 for a pinned tab is past the edge, the first unpinned slot is not (the Firefox sources: parent-ext-tabs.js, move)', async t => {
        const scene = buildScene(t, ['p(p)', 'q(p)', 'a*', 'b']);
        const {browser, id} = scene;
        const log = watchStrip(scene, ['tabs.onMoved']);

        assert.deepEqual(await browser.tabs.move(id('p'), {index: -1}), []);
        assert.deepEqual([log.take(), await scene.strip()], [[], ['p(p)', 'q(p)', 'a*', 'b']]);

        const moved = await browser.tabs.move(id('b'), {index: 2});

        assert.deepEqual(moved.map(tab => [scene.names.get(tab.id), tab.index]), [['b', 2]]);
        assert.deepEqual([log.take(), await scene.strip()], [['tabs.onMoved  b  3 → 2'], ['p(p)', 'q(p)', 'b', 'a*']]);
    });

    test('a move into another window before its pinned tabs is passed over: no event, the tab stays (the Firefox sources: parent-ext-tabs.js, move, pinnedTabCount of the destination window)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['w(p)', 'w2*']]});
        const {browser, profile, id} = scene;
        const [, windowB] = scene.windowIds;
        const log = watchStrip(scene, ['tabs.onDetached', 'tabs.onAttached', 'tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated']);

        assert.deepEqual(await browser.tabs.move(id('b'), {windowId: windowB, index: 0}), []);
        await profile.settled();

        assert.deepEqual(log.take(), []);
        assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [['a*', 'b'], ['w(p)', 'w2*']]);
    });

    test('the not-modeled branches of a move to another window throw, and the strips stay (README, the not-modeled list: tabs.move to another window)', async t => {
        // the active tab together with the tab that would take the focus
        {
            const scene = buildScene(t, ['a', 'm*', 'b'], {others: [['s1*']]});
            const [, windowB] = scene.windowIds;

            throwsNotModeled(scene.profile, () => scene.browser.tabs.move([scene.id('m'), scene.id('b')], {windowId: windowB, index: -1}), /the tab that would take the focus/);
            assert.deepEqual([await scene.strip(), await scene.strip(windowB)], [['a', 'm*', 'b'], ['s1*']]);
        }

        // a tab tabs.create linked to an opener together with other tabs of its window
        {
            const scene = await childScene(t, {active: true}, {others: [['s1*']]});
            const [, windowB] = scene.windowIds;

            await scene.profile.settled();

            throwsNotModeled(scene.profile, () => scene.browser.tabs.move([scene.id('c'), scene.id('x')], {windowId: windowB, index: -1}), /linked to an opener moved to another window with other tabs of its window/);
            assert.deepEqual([await scene.links(), await scene.strip(windowB)], [['p', 'x', 'c→p*', 'y'], ['s1*']]);
        }

        // a window left without a visible tab by several tabs
        {
            const scene = buildScene(t, ['x*'], {others: [['s1*'], ['v1*', 'v2', 'h(h)']]});
            const {browser, profile} = scene;
            const [windowA, , windowC] = scene.windowIds;

            await browser.windows.update(windowC, {focused: true});

            throwsNotModeled(profile, () => browser.tabs.move([scene.id('v1'), scene.id('v2')], {windowId: windowA, index: -1}), /leaves a window without a visible tab, of several tabs/);
            assert.deepEqual([await scene.strip(), await scene.strip(windowC)], [['x*'], ['v1*', 'v2', 'h(h)']]);
        }

        // a tab of a window that is not a normal one
        {
            const scene = buildScene(t, ['a*', 'b']);
            const {browser, profile} = scene;
            const popup = await browser.windows.create({type: 'popup', url: [urlOf('u1'), urlOf('u2')]});

            await profile.settled();

            const [, second] = await browser.tabs.query({windowId: popup.id});

            throwsNotModeled(profile, () => browser.tabs.move(second.id, {windowId: scene.windowId, index: -1}), /a window that is not a normal one/);
            assert.deepEqual([await scene.strip(), (await browser.tabs.query({windowId: popup.id})).length], [['a*', 'b'], 2]);
        }
    });

    test('tabs.discard of a tab that plays a sound and of an about: page is not modeled; a tab on about:blank is discarded and keeps its address (README, tabs.discard and the not-modeled list)', async t => {
        const scene = launchScene(t, {
            windows: [{tabs: [
                {name: 'k', url: urlOf('k'), active: true},
                {name: 's', url: 'https://s.example/', audible: true},
                {name: 'h', url: 'about:home'},
                {name: 'z'},
            ]}],
        });
        const {profile, browser} = scene;

        for (const name of ['s', 'h']) {
            throwsNotModeled(profile, () => browser.tabs.discard(profile.tab(name)), /the discard of a tab that is loading, that plays a sound or that is on an about: page/);
        }

        const log = watchStrip(scene, ['tabs.onUpdated']);

        await browser.tabs.discard(profile.tab('z'));
        await profile.settled();

        const z = await browser.tabs.get(profile.tab('z'));

        assert.deepEqual(log.take(), ['tabs.onUpdated  z  {discarded: true}']);
        assert.deepEqual([z.discarded, z.url], [true, 'about:blank']);
    });

    test('windows.create({tabId}) of a tab that is pinned, discarded, playing a sound or the last visible one, and detachTab of the last visible one, are not modeled (README, the not-modeled list)', async t => {
        {
            const profile = launch(t, {
                windows: [
                    {tabs: [
                        {name: 'p', url: urlOf('p'), pinned: true},
                        {name: 'a', url: urlOf('a'), active: true},
                        {name: 'd', url: urlOf('d'), discarded: true},
                        {name: 's', url: urlOf('s'), audible: true},
                    ]},
                    {tabs: [{name: 'only', url: urlOf('only')}]},
                ],
            });
            const {browser} = profile.addon.background();
            const windowsBefore = profile.snapshot().windows.length;

            throwsNotModeled(profile, () => browser.windows.create({tabId: profile.tab('p')}), /a pinned tab that leaves its window/);
            throwsNotModeled(profile, () => browser.windows.create({tabId: profile.tab('d')}), /a window made of a tab that is discarded/);
            throwsNotModeled(profile, () => browser.windows.create({tabId: profile.tab('s')}), /one that plays a sound, that leaves its window/);
            await profile.settled();
            assert.equal(profile.snapshot().windows.length, windowsBefore);
        }

        {
            const profile = launch(t, {
                windows: [
                    {tabs: [{name: 'v', url: urlOf('v'), active: true}, {name: 'h', url: urlOf('h'), hidden: true}]},
                    {tabs: [{name: 'other', url: urlOf('other')}]},
                ],
            });
            const {browser} = profile.addon.background();
            const windowsBefore = profile.snapshot().windows.length;

            throwsNotModeled(profile, () => browser.windows.create({tabId: profile.tab('v')}), /last visible/);
            assert.throws(() => profile.user.detachTab(profile.tab('v')), {name: 'NotModeledError', message: /last visible/});
            assert.deepEqual(profile.notModeled, []);
            await profile.settled();
            assert.equal(profile.snapshot().windows.length, windowsBefore);
        }
    });

    test('the other changes of the strip since the link of an opener, before the linked active tab closes, are not modeled (README, the not-modeled list: the active tab that closes)', async t => {
        for (const [disturb, message] of [
            [scene => scene.browser.tabs.update(scene.id('y'), {pinned: true}), /changed since in a way that was not measured/],
            [scene => scene.browser.tabs.move(scene.id('y'), {index: 0}), /changed since in a way that was not measured/],
            [scene => scene.browser.tabs.hide(scene.id('y')), /changed since in a way that was not measured/],
            [async scene => {
                await scene.browser.tabs.hide(scene.id('y'));
                await scene.browser.tabs.show(scene.id('y'));
            }, /changed since in a way that was not measured/],
            [scene => scene.browser.tabs.discard(scene.id('y')), /changed since in a way that was not measured/],
            [scene => scene.browser.tabs.discard(scene.id('p')), /changed since in a way that was not measured/],
        ]) {
            const scene = await childScene(t, {active: true});

            await disturb(scene);
            await scene.profile.settled();

            assert.equal((await scene.browser.tabs.get(scene.id('c'))).active, true);
            throwsNotModeled(scene.profile, () => scene.browser.tabs.remove(scene.id('c')), message);
            assert.equal((await scene.browser.tabs.get(scene.id('c'))).active, true);
        }

        // an opener discarded before the link, so that the strip did not change since
        {
            const scene = buildScene(t, ['p*', 'x', 'y']);

            await scene.activate('x');
            await scene.browser.tabs.discard(scene.id('p'));
            await scene.create('c', {openerTabId: scene.id('p'), index: 2, active: true});
            await scene.profile.settled();

            throwsNotModeled(scene.profile, () => scene.browser.tabs.remove(scene.id('c')), /pinned or discarded/);
        }

        // the same by the user: the error goes to the test, the profile records none
        {
            const scene = await childScene(t, {active: true});

            await scene.create('d');
            await scene.profile.settled();

            assert.throws(() => scene.profile.user.closeTab(scene.id('c')), {name: 'NotModeledError', message: /changed since in a way that was not measured/});
            assert.deepEqual(scene.profile.notModeled, []);
            assert.equal((await scene.browser.tabs.get(scene.id('c'))).active, true);
        }
    });

    test('two removes of one tab with no await between them: the first closes it, the second is refused (README, how to add a method: run at the call; tabs.remove refuses a gone id)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'c']);
        const {browser, profile, id} = scene;
        const log = watchStrip(scene, ['tabs.onRemoved']);
        const [first, second] = await Promise.allSettled([browser.tabs.remove(id('b')), browser.tabs.remove(id('b'))]);

        await profile.settled();

        assert.equal(first.status, 'fulfilled');
        assert.deepEqual([second.status, second.reason?.message], ['rejected', `Invalid tab ID: ${id('b')}`]);
        assert.deepEqual(log.take(), ['tabs.onRemoved  b  isWindowClosing:false']);
        assert.deepEqual(await scene.strip(), ['a*', 'c']);
    });

    test('profile.fail on a call of the strip: the call rejects with the error as it is, no event, the profile does not change (README, profile.fail)', async t => {
        const scene = buildScene(t, ['a', 'b*', 'c'], {others: [['w*']]});
        const {browser, profile, id} = scene;
        const [, windowW] = scene.windowIds;

        await profile.settled();

        const log = watchStrip(scene, STRIP_EVENTS);
        const before = profile.snapshot();
        const boom = new Error('boom');

        profile.fail('tabs.remove', boom);
        await assert.rejects(browser.tabs.remove(id('b')), error => error === boom);
        profile.fail('tabs.move', boom);
        await assert.rejects(browser.tabs.move(id('b'), {windowId: windowW, index: -1}), error => error === boom);
        await profile.settled();

        assert.deepEqual(log.take(), []);
        assert.deepEqual(profile.snapshot(), before);
        assert.equal(profile.calls('tabs.remove').at(-1).error, boom);
        assert.equal(profile.calls('tabs.move').at(-1).error, boom);
    });

    test('lastAccessed of the active tab moved out, of a hidden loaded tab moved out, and of the tab the press of a drag switches from (BEHAVIOR-MOVE-TABS.md §8; BEHAVIOR-CREATE-TABS.md §58; README, moveTab)', async t => {
        // the moved tabs: the moment of the move, between the call and its answer
        {
            const scene = buildScene(t, ['a', 'm*', 'b', 'h(h)'], {others: [['s1*']]});
            const {browser, profile, id} = scene;
            const [, windowB] = scene.windowIds;

            for (const name of ['m', 'h']) {
                await profile.wait(500);

                const movedAt = profile.time;

                await browser.tabs.move(id(name), {windowId: windowB, index: -1});

                const answeredAt = profile.time;
                const {lastAccessed} = await browser.tabs.get(id(name));

                // h is loaded too, though hidden: §8 measured a visible tab
                assert.ok(lastAccessed >= movedAt && lastAccessed <= answeredAt, `${name}: ${lastAccessed} in ${movedAt}..${answeredAt}`);
            }
        }

        // the press of a drag activates d: a keeps the moment of the switch
        {
            const scene = buildScene(t, ['a*', 'b', 'c', 'd']);
            const {browser, profile, id} = scene;
            let activatedAt = null;

            await profile.wait(500);
            browser.tabs.onActivated.addListener(() => activatedAt ??= profile.time);

            const pressedAt = profile.time;

            profile.user.moveTab(id('d'), 1);
            await profile.settled();
            await profile.wait(500);

            const {lastAccessed} = await browser.tabs.get(id('a'));

            assert.ok(lastAccessed >= pressedAt && lastAccessed <= activatedAt, `a: ${lastAccessed} in ${pressedAt}..${activatedAt}`);
        }
    });
});

describe('The native tab groups', () => {
    // a tab of launch on the page of its name
    const tabOf = (name, properties = {}) => ({name, url: urlOf(name), ...properties});

    // tabs.onUpdated with groupId together with its third argument, the tab: '<name>  {groupId: 🟥}  tab index:2 groupId:🟥'
    function watchGroupTabs({browser, names, square}) {
        const lines = [];
        const shown = groupId => square(groupId) || groupId;

        browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            if ('groupId' in changeInfo) {
                lines.push(`${names.get(tabId)}  {groupId: ${shown(changeInfo.groupId)}}  tab index:${tab.index} groupId:${shown(tab.groupId)}`);
            }
        });

        return {take: () => lines.splice(0)};
    }

    const GROUP_WATCH = ['tabs.onMoved', 'tabs.onUpdated', 'tabs.onDetached', 'tabs.onAttached', 'tabs.onRemoved', 'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved'];
    const isMove = line => line.startsWith('tabs.onMoved');

    test('tabs.onUpdated with groupId carries the tab as it is once the call is done: R46.01, R46.02 (README "What a change of the membership tells comes last"; BEHAVIOR-TABGROUPS.md §3, §27)', async t => {
        // R46.01: gr3 tells its group after gr1 and gr2 have moved, and its tab stands at its final index
        {
            const scene = buildScene(t, ['gr1*', 'x1', 'gr2', 'x2', 'gr3']);
            const log = watchGroupTabs(scene);

            await scene.browser.tabs.group({tabIds: ['gr3', 'gr1', 'gr2'].map(scene.id)});

            assert.deepEqual(log.take(), [
                'gr3  {groupId: 🟥}  tab index:2 groupId:🟥',
                'gr1  {groupId: 🟥}  tab index:3 groupId:🟥',
                'gr2  {groupId: 🟥}  tab index:4 groupId:🟥',
            ]);
        }

        // R46.02: the tabs that left tell it with the index they were moved to
        {
            const scene = buildScene(t, ['x*', 'gr1', 'gr2', 'gr3', 'gr4', 'y']);

            await scene.group(['gr1', 'gr2', 'gr3', 'gr4'], {title: 'G'});

            const log = watchGroupTabs(scene);

            await scene.browser.tabs.ungroup(['gr4', 'gr2'].map(scene.id));

            assert.deepEqual(log.take(), [
                'gr2  {groupId: -1}  tab index:3 groupId:-1',
                'gr4  {groupId: -1}  tab index:4 groupId:-1',
            ]);
        }
    });

    test('a window that closes with two groups tells them in the order of the strip, not in the order they were made in (README Coverage, tabGroups.*: the Firefox sources; BEHAVIOR-TABGROUPS.md §34)', async t => {
        const scene = buildScene(t, ['keep*'], {others: [['w1*', 'a1', 'b1']]});
        const {browser, profile} = scene;
        const [, windowId] = scene.windowIds;
        const lines = [];

        await browser.tabGroups.update(await browser.tabs.group({tabIds: [scene.id('b1')], createProperties: {windowId}}), {title: 'B'});
        await browser.tabGroups.update(await browser.tabs.group({tabIds: [scene.id('a1')], createProperties: {windowId}}), {title: 'A'});
        await profile.settled();

        browser.tabs.onRemoved.addListener((tabId, removeInfo) => lines.push(`tabs.onRemoved  ${scene.names.get(tabId)}  isWindowClosing:${removeInfo.isWindowClosing}`));
        browser.tabGroups.onRemoved.addListener((group, removeInfo) => lines.push(`tabGroups.onRemoved  ${group.title}  isWindowClosing:${removeInfo.isWindowClosing}`));
        browser.windows.onRemoved.addListener(() => lines.push('windows.onRemoved'));

        await browser.windows.remove(windowId);
        lines.push('windows.remove  resolved');

        assert.deepEqual([lines, profile.notModeled], [[
            'tabs.onRemoved  w1  isWindowClosing:true',
            'tabs.onRemoved  a1  isWindowClosing:true',
            'tabs.onRemoved  b1  isWindowClosing:true',
            'tabGroups.onRemoved  A  isWindowClosing:true',
            'tabGroups.onRemoved  B  isWindowClosing:true',
            'windows.onRemoved',
            'windows.remove  resolved',
        ], []]);
    });

    test('profile.restart tells tabGroups.onRemoved with isWindowClosing: true of every group, window by window, on the side its listener was added on (README "A reload, a disable, a restart"; BEHAVIOR-TABGROUPS.md §34)', async t => {
        for (const isGroupFirst of [true, false]) {
            const profile = launch(t, {
                windows: [
                    {tabs: [tabOf('x'), tabOf('a1', {group: 'A'})], groups: {A: {title: 'A'}}},
                    {tabs: [tabOf('w'), tabOf('b1', {group: 'B'})], groups: {B: {title: 'B'}}},
                ],
            });
            const {browser} = profile.addon.background();
            const names = new Map(['x', 'a1', 'w', 'b1'].map(name => [profile.tab(name), name]));
            const lines = [];
            const listen = {
                group: () => browser.tabGroups.onRemoved.addListener((group, removeInfo) => lines.push(`tabGroups.onRemoved  ${group.title}  isWindowClosing:${removeInfo.isWindowClosing}`)),
                window: () => browser.windows.onRemoved.addListener(() => lines.push('windows.onRemoved')),
            };

            (isGroupFirst ? ['group', 'window'] : ['window', 'group']).forEach(name => listen[name]());
            browser.tabs.onRemoved.addListener((tabId, removeInfo) => lines.push(`tabs.onRemoved  ${names.get(tabId)}  isWindowClosing:${removeInfo.isWindowClosing}`));

            await profile.restart();

            const ends = group => isGroupFirst
                ? [`tabGroups.onRemoved  ${group}  isWindowClosing:true`, 'windows.onRemoved']
                : ['windows.onRemoved', `tabGroups.onRemoved  ${group}  isWindowClosing:true`];

            assert.deepEqual([lines, profile.notModeled], [[
                'tabs.onRemoved  x  isWindowClosing:true',
                'tabs.onRemoved  a1  isWindowClosing:true',
                ...ends('A'),
                'tabs.onRemoved  w  isWindowClosing:true',
                'tabs.onRemoved  b1  isWindowClosing:true',
                ...ends('B'),
            ], []], `the listener of ${isGroupFirst ? 'tabGroups.onRemoved' : 'windows.onRemoved'} added first`);
        }
    });

    test('the window of a join from a page in a tab is the window of the page, from the background the window in focus (README tabs.group; BEHAVIOR-TABGROUPS.md §29)', async t => {
        const windows = [
            {tabs: [tabOf('k')]},
            {tabs: [tabOf('x'), tabOf('gr1', {group: 'G'}), tabOf('gr2', {group: 'G'}), {name: 'opt', url: '/options/options.html'}]},
        ];

        // from the options page in a tab of the window of the group, which is not in focus: x right before the group joins
        // in place
        {
            const scene = launchScene(t, {windows});
            const {profile} = scene;
            const [, windowId] = scene.windowIds;
            const page = profile.addon.open('/options/options.html', {tabId: scene.id('opt')});
            const groupId = profile.tabGroup('G');
            const log = watchStrip({...scene, windowIds: [windowId]}, GROUP_WATCH);

            assert.equal(await log.call('tabs.group', page.browser.tabs.group({tabIds: [scene.id('x')], groupId})), groupId);
            assert.deepEqual([log.take(), await scene.strip(windowId)], [
                [...joins('🟥', 'x'), 'tabs.group  resolved'],
                ['🟥 x*', '🟥 gr1', '🟥 gr2', 'opt'],
            ]);
        }

        // the same call from the background: the window of the call is the one in focus, and x goes to the end of the group
        {
            const scene = launchScene(t, {windows});
            const {browser, profile} = scene;
            const [, windowId] = scene.windowIds;
            const log = watchStrip({...scene, windowIds: [windowId]}, GROUP_WATCH);

            await log.call('tabs.group', browser.tabs.group({tabIds: [scene.id('x')], groupId: profile.tabGroup('G')}));

            assert.deepEqual([log.take(), await scene.strip(windowId)], [
                ['tabs.onMoved  x  0 → 2', ...joins('🟥', 'x'), 'tabs.group  resolved'],
                ['🟥 gr1', '🟥 gr2', '🟥 x*', 'opt'],
            ]);
        }
    });

    test('a group that came to another window is made anew there: it is the youngest for the order they were made in (README "What a change of the membership tells comes last"; the Firefox sources: tabgroup.mjs)', async t => {
        // by tabGroups.move to another window and back
        {
            const scene = buildScene(t, ['x*', 'a', 'b', 'c'], {others: [['s*']]});
            const {browser} = scene;
            const [first, second] = scene.windowIds;
            const ids = [];
            const removed = [];

            for (const [name, title] of [['a', 'A'], ['b', 'B'], ['c', 'C']]) {
                ids.push(await scene.group([name], {title}));
            }

            const [groupA] = ids;

            assert.equal((await browser.tabGroups.move(groupA, {windowId: second, index: -1})).id, groupA);
            assert.equal((await browser.tabGroups.move(groupA, {windowId: first, index: 0})).id, groupA);
            assert.deepEqual(await scene.strip(), ['🟥 a', 'x*', '🟩 b', '🟦 c']);

            browser.tabGroups.onRemoved.addListener(group => removed.push(group.title));
            await browser.tabs.ungroup(['a', 'b', 'c'].map(scene.id));

            assert.deepEqual(removed, ['B', 'C', 'A']);
        }

        // by "Move Group to New Window" of the menu of the header
        {
            const scene = buildScene(t, ['x*', 'a', 'b', 'c']);
            const {browser, profile} = scene;
            const ids = [];
            const removed = [];

            for (const [name, title] of [['a', 'A'], ['b', 'B'], ['c', 'C']]) {
                ids.push(await scene.group([name], {title}));
            }

            const windowId = profile.user.moveGroupToNewWindow(ids[0]);

            await profile.settled();

            assert.deepEqual(await scene.strip(windowId), ['🟥 a*']);

            browser.tabGroups.onRemoved.addListener(group => removed.push(group.title));
            await browser.tabs.ungroup(['a', 'b', 'c'].map(scene.id));

            assert.deepEqual(removed, ['B', 'C', 'A']);
        }
    });

    test('tabGroups.onRemoved tells isWindowClosing: false when no window closes (BEHAVIOR-TABGROUPS.md §27, §32, §33, §19)', async t => {
        for (const [label, act] of [
            ['tabs.ungroup of the only tab', ({browser, id}) => browser.tabs.ungroup(id('gr1'))],
            ['tabs.remove of the whole group', ({browser, id}) => browser.tabs.remove([id('gr1'), id('gr2')])],
            ['tabs.move of the whole group to another window', ({browser, id, windowIds}) => browser.tabs.move([id('gr1'), id('gr2')], {windowId: windowIds[1], index: -1})],
            ['tabs.update with pinned of the only tab', ({browser, id}) => browser.tabs.update(id('gr1'), {pinned: true})],
        ]) {
            const scene = buildScene(t, ['keep*', 'gr1', 'gr2', 'y'], {others: [['s*']]});
            const removeInfos = [];

            await scene.group(label.includes('only') ? ['gr1'] : ['gr1', 'gr2'], {title: 'G'});
            scene.browser.tabGroups.onRemoved.addListener((group, removeInfo) => removeInfos.push(removeInfo));
            await act(scene);
            await scene.profile.settled();

            assert.deepEqual(removeInfos, [{isWindowClosing: false}], label);
        }
    });

    test('several groups one tabs.move or one tabs.group leaves without a tab tell it in the order they were made in (README "What a change of the membership tells comes last"; BEHAVIOR-TABGROUPS.md §27, §35)', async t => {
        // tabs.move to the end of the strip: the moves, the groups that are gone, then the tabs
        {
            const scene = buildScene(t, ['x*', 'a', 'b', 'y']);

            await scene.group(['b'], {title: 'B'});
            await scene.group(['a'], {title: 'A'});

            const log = watchStrip(scene, GROUP_WATCH);

            await log.call('tabs.move', scene.browser.tabs.move(['a', 'b'].map(scene.id), {index: -1}));

            const lines = log.take();
            const moves = lines.filter(isMove);

            assert.deepEqual([lines.slice(0, moves.length).every(isMove), lines.slice(moves.length), await scene.strip()], [true, [
                gone('🟥', 'B'),
                gone('🟩', 'A'),
                ...leaves('a', 'b'),
                'tabs.move  resolved',
            ], ['x*', 'y', 'a', 'b']]);
        }

        // tabs.group of the two tabs into a new group: the new group, then the groups that are gone, then the tabs
        {
            const scene = buildScene(t, ['x*', 'a', 'b', 'y']);

            await scene.group(['b'], {title: 'B'});
            await scene.group(['a'], {title: 'A'});

            const log = watchStrip(scene, GROUP_WATCH);

            await log.call('tabs.group', scene.browser.tabs.group({tabIds: ['a', 'b'].map(scene.id), createProperties: {windowId: scene.windowId}}));

            assert.deepEqual([log.take(), await scene.strip()], [[
                'tabGroups.onCreated  🟦  title:"" collapsed:false',
                gone('🟥', 'B'),
                gone('🟩', 'A'),
                ...joins('🟦', 'a', 'b'),
                'tabs.group  resolved',
            ], ['x*', '🟦 a', '🟦 b', 'y']]);
        }
    });

    test('after a restart the native groups come back whole: collapsed, with a hidden tab, several in a window, in both windows, under new ids: R3.05, R4.03 (README "A reload, a disable, a restart"; BEHAVIOR-TABGROUPS.md §6)', async t => {
        const profile = launch(t, {
            windows: [
                {
                    tabs: [tabOf('x1'), tabOf('gr1', {group: 'A'}), tabOf('hid1', {group: 'A', hidden: true}), tabOf('gr2', {group: 'A'}), tabOf('x2'), tabOf('gr3', {group: 'B'}), tabOf('gr4', {group: 'B'})],
                    groups: {A: {title: 'first', collapsed: true}, B: {title: 'second', color: 'green'}},
                },
                {tabs: [tabOf('w'), tabOf('c1', {group: 'C'})]},
            ],
        });
        const NAMES = ['x1', 'gr1', 'hid1', 'gr2', 'x2', 'gr3', 'gr4', 'w', 'c1'];
        // a group as the add-on reads it, without its id: its window by its place, its looks, its tabs by their names
        const read = async browser => {
            const windowIds = (await browser.windows.getAll()).map(win => win.id);
            const names = new Map(NAMES.map(name => [profile.tab(name), name]));
            const groups = await browser.tabGroups.query({});

            return Promise.all(groups.map(async ({id, windowId, ...group}) => ({
                ...group,
                window: windowIds.indexOf(windowId),
                tabs: (await browser.tabs.query({groupId: id})).map(tab => `${names.get(tab.id)}${tab.hidden ? '(h)' : ''}`),
            })));
        };
        const before = profile.addon.background();
        const shown = await read(before.browser);
        const oldIds = ['A', 'B', 'C'].map(profile.tabGroup);

        assert.deepEqual(shown.map(group => group.tabs), [['gr1', 'hid1(h)', 'gr2'], ['gr3', 'gr4'], ['c1']]);

        await profile.restart();

        const {browser} = profile.addon.background();
        const newIds = (await browser.tabGroups.query({})).map(group => group.id);

        assert.deepEqual(await read(browser), shown);
        assert.equal(new Set([...oldIds, ...newIds]).size, 6);
    });

    test('the color of a new group is the first one no group of the browser has: after launch, after a group is gone, after a recolor (README "A group is its tabs"; the Firefox sources: tabgroup-menu.mjs, nextUnusedColor)', async t => {
        const scene = launchScene(t, {windows: [{tabs: [tabOf('k'), tabOf('x'), tabOf('y'), tabOf('z'), tabOf('a', {group: 'A'})], groups: {A: {color: 'blue'}}}]});
        const {browser, profile} = scene;
        const groupAt = async name => (await browser.tabGroups.get(await browser.tabs.group({tabIds: scene.id(name)}))).color;

        assert.equal(await groupAt('x'), 'purple');

        await browser.tabs.ungroup(scene.id('a'));

        const second = await browser.tabs.group({tabIds: scene.id('y')});

        assert.equal((await browser.tabGroups.get(second)).color, 'blue');

        await browser.tabGroups.update(second, {color: 'red'});

        assert.equal(await groupAt('z'), 'blue');
        assert.deepEqual(profile.notModeled, []);
    });

    test('two tabs.group calls with no await between them: two groups, two colors, the events of each before its answer (README tabs.group, "A group is its tabs"; BEHAVIOR-TABGROUPS.md §27)', async t => {
        const scene = buildScene(t, ['x*', 'a', 'b']);
        const {browser} = scene;
        const log = watchStrip(scene, GROUP_WATCH);
        const first = log.call('first', browser.tabs.group({tabIds: [scene.id('a')]}));
        const second = log.call('second', browser.tabs.group({tabIds: [scene.id('b')]}));
        const ids = await Promise.all([first, second]);
        const lines = log.take();
        const at = line => lines.indexOf(line);

        assert.notEqual(ids[0], ids[1]);
        assert.deepEqual((await browser.tabGroups.query({})).map(group => [group.id, group.color]), [[ids[0], 'blue'], [ids[1], 'purple']]);
        assert.deepEqual(lines.filter(line => !line.endsWith('resolved')), [
            'tabGroups.onCreated  🟥  title:"" collapsed:false',
            ...joins('🟥', 'a'),
            'tabGroups.onCreated  🟩  title:"" collapsed:false',
            ...joins('🟩', 'b'),
        ]);
        // each answer after the events of its own call, wherever it stands against those of the other
        assert.ok(at('first  resolved') > at('tabs.onUpdated  a  {groupId: 🟥}') && at('second  resolved') > at('tabs.onUpdated  b  {groupId: 🟩}'), lines.join('\n'));
    });

    test('a tab that leaves its group by tabs.move in one window, and by the pin: the events before the answer, the answer as the tab is then (README tabs.move, "What a change of the membership tells comes last"; BEHAVIOR-TABGROUPS.md §19, §27)', async t => {
        const scene = buildScene(t, ['keep1*', 'gr1', 'x', 'only']);
        const {browser} = scene;

        await scene.group(['gr1'], {title: 'G'});
        await scene.group(['only'], {title: 'O'});

        const log = watchStrip(scene, GROUP_WATCH);

        // gr1 to the index of x, a tab of no group: its group is gone
        {
            const [moved] = await log.call('tabs.move', browser.tabs.move(scene.id('gr1'), {index: 2}));

            assert.deepEqual([log.take(), moved.index, moved.groupId, await scene.strip()], [[
                'tabs.onMoved  gr1  1 → 2',
                gone('🟥', 'G'),
                ...leaves('gr1'),
                'tabs.move  resolved',
            ], 2, -1, ['keep1*', 'x', 'gr1', '🟩 only']]);
        }

        // the pin of the only tab of a group
        {
            const pinned = await log.call('tabs.update', browser.tabs.update(scene.id('only'), {pinned: true}));

            assert.deepEqual([log.take(), pinned.index, pinned.pinned, pinned.groupId, await scene.strip()], [[
                'tabs.onMoved  only  3 → 0',
                gone('🟩', 'O'),
                ...leaves('only'),
                'tabs.onUpdated  only  {pinned: true}',
                'tabs.update  resolved',
            ], 0, true, -1, ['only(p)', 'keep1*', 'x', 'gr1']]);
        }
    });

    test('tabs.group of the last pinned tab tells pinned: false after the moves (README tabs.group; BEHAVIOR-TABGROUPS.md §35)', async t => {
        const scene = buildScene(t, ['p*(p)', 'a', 'b']);
        const log = watchStrip(scene, GROUP_WATCH);

        await log.call('tabs.group', scene.browser.tabs.group({tabIds: ['p', 'b'].map(scene.id)}));

        assert.deepEqual([log.take(), await scene.strip()], [[
            'tabGroups.onCreated  🟥  title:"" collapsed:false',
            'tabs.onMoved  b  2 → 1',
            'tabs.onUpdated  p  {pinned: false}',
            ...joins('🟥', 'p', 'b'),
            'tabs.group  resolved',
        ], ['🟥 p*', '🟥 b', 'a']]);
    });

    test('a tab of another window joins a group that does not end the strip: it comes to the end of the strip, then to the end of the group (README tabs.group; the Firefox sources: ext-tabs.js, group; tabgroup.mjs, addTabs)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'm', 'c'], {others: [['s1*', 'n']]});
        const {browser} = scene;
        const groupId = await scene.group(['b', 'm']);
        const log = watchStrip(scene, GROUP_WATCH);

        assert.equal(await log.call('tabs.group', browser.tabs.group({tabIds: [scene.id('n')], groupId})), groupId);
        assert.deepEqual([log.take(), await scene.strip(), await scene.strip(scene.windowIds[1])], [[
            'tabs.onDetached  n  from index:1  [other window]',
            'tabs.onAttached  n  to index:4',
            'tabs.onMoved  n  4 → 3',
            ...joins('🟥', 'n'),
            'tabs.group  resolved',
        ], ['a*', '🟥 b', '🟥 m', '🟥 n', 'c'], ['s1*']]);
    });

    test('a new group without createProperties, from the background with another window in focus, is made in the window in focus (the Firefox sources: ext-tabs.js, group; Tabbrowser.sys.mjs, addTabGroup; tabgroup.mjs, addTabs)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['s*']]});
        const {browser} = scene;
        const [, windowId] = scene.windowIds;

        await browser.windows.update(windowId, {focused: true});

        const log = watchStrip(scene, GROUP_WATCH);
        const groupId = await log.call('tabs.group', browser.tabs.group({tabIds: [scene.id('b')]}));

        assert.deepEqual([log.take(), (await browser.tabGroups.get(groupId)).windowId, await scene.strip(), await scene.strip(windowId)], [[
            'tabGroups.onCreated  🟥  title:"" collapsed:false  [other window]',
            'tabs.onDetached  b  from index:1',
            'tabs.onAttached  b  to index:1  [other window]',
            ...joins('🟥', 'b'),
            'tabs.group  resolved',
        ], windowId, ['a*'], ['s*', '🟥 b']]);
    });

    test('tabGroups.query: the groups of a window in the order of its strip, WINDOW_ID_CURRENT of a page is the window in focus (the Firefox sources: ext-tabGroups.js, queryGroups; ext-tabs-base.js, getWindow)', async t => {
        const scene = launchScene(t, {windows: [{tabs: [tabOf('x'), tabOf('a'), tabOf('b')]}, {tabs: [tabOf('s'), tabOf('g'), {name: 'opt', url: '/options/options.html'}]}]});
        const {browser, profile} = scene;
        const [first, second] = scene.windowIds;
        const madeB = await browser.tabs.group({tabIds: scene.id('b'), createProperties: {windowId: first}});
        const madeA = await browser.tabs.group({tabIds: scene.id('a'), createProperties: {windowId: first}});
        const madeG = await browser.tabs.group({tabIds: scene.id('g'), createProperties: {windowId: second}});
        const page = profile.addon.open('/options/options.html', {tabId: scene.id('opt')});
        const ids = async (context, queryInfo) => (await context.browser.tabGroups.query(queryInfo)).map(group => group.id);

        assert.deepEqual(await ids(scene.background, {}), [madeA, madeB, madeG]);
        assert.deepEqual(await ids(scene.background, {windowId: first}), [madeA, madeB]);
        // the query takes WINDOW_ID_CURRENT without the context of the page (queryGroups: getWindow(windowId, null, false))
        assert.deepEqual(await ids(page, {windowId: browser.windows.WINDOW_ID_CURRENT}), [madeA, madeB]);
        assert.deepEqual(await ids(page, {windowId: second}), [madeG]);
    });

    test('tabGroups.update collapses a group that holds the active tab: one tabGroups.onUpdated, the tab stays active and shown: R4.01 (README tabGroups.update; BEHAVIOR-TABGROUPS.md §5)', async t => {
        const scene = buildScene(t, ['x1', 'gr1', 'gr2*', 'gr3', 'x2']);
        const {browser} = scene;
        const groupId = await scene.group(['gr1', 'gr2', 'gr3']);
        const log = watchStrip(scene, [...GROUP_WATCH, 'tabs.onActivated']);

        await log.call('tabGroups.update', browser.tabGroups.update(groupId, {collapsed: true}));

        assert.deepEqual([log.take(), await scene.strip(), await browser.tabs.query({hidden: true})], [
            ['tabGroups.onUpdated  🟥  title:"" collapsed:true', 'tabGroups.update  resolved'],
            ['x1', '🟥 gr1', '🟥 gr2*', '🟥 gr3', 'x2'],
            [],
        ]);
    });

    test('the user drags the only tab of a group between two tabs of another group, and a tab inside its own group (README profile.user.moveTab; BEHAVIOR-TABGROUPS.md §13)', async t => {
        const scene = buildScene(t, ['keep1*', 'o', 'g1', 'g2', 'g3']);
        const {profile} = scene;

        await scene.group(['o'], {title: 'O'});
        await scene.group(['g1', 'g2', 'g3'], {title: 'G'});

        const log = watchStrip(scene, [...GROUP_WATCH, 'tabs.onActivated']);

        // o lands between g1 and g2: its group is gone, then it tells the other one
        profile.user.moveTab(scene.id('o'), 2);
        await profile.settled();

        assert.deepEqual([log.take(), await scene.strip()], [[
            'tabs.onActivated  o  previous:keep1',
            'tabs.onMoved  o  1 → 2',
            gone('🟥', 'O'),
            'tabs.onUpdated  o  {groupId: 🟩}',
        ], ['keep1', '🟩 g1', '🟩 o*', '🟩 g2', '🟩 g3']]);

        // g1 lands between o and g2, inside its own group: no word of the group
        profile.user.moveTab(scene.id('g1'), 2);
        await profile.settled();

        assert.deepEqual([log.take(), await scene.strip()], [[
            'tabs.onActivated  g1  previous:o',
            'tabs.onMoved  g1  1 → 2',
        ], ['keep1', '🟩 o', '🟩 g1*', '🟩 g2', '🟩 g3']]);
    });

    test('a listener of tabs.onUpdated with properties gets the changes of the group by its filter: groupId and pinned (README "How to add a method", filter; BEHAVIOR-TABGROUPS.md §35)', async t => {
        const scene = buildScene(t, ['p*(p)', 'a', 'b']);
        const {browser} = scene;
        const heard = {groupId: [], pinned: []};

        for (const property of ['groupId', 'pinned']) {
            browser.tabs.onUpdated.addListener((tabId, changeInfo) => heard[property].push(`${scene.names.get(tabId)} ${Object.keys(changeInfo)}`), {properties: [property]});
        }

        await browser.tabs.group({tabIds: ['p', 'a'].map(scene.id)});
        await scene.profile.settled();

        assert.deepEqual(heard, {groupId: ['p groupId', 'a groupId'], pinned: ['p pinned']});
    });

    test('a failed and a refused call of a group change nothing: profile.fail, profile.snapshot, profile.calls (README "The tools of a test")', async t => {
        const scene = buildScene(t, ['x*', 'a', 'b', 'c1', 'c2']);
        const {browser, profile} = scene;
        const groupId = await scene.group(['a'], {title: 'A'});

        await scene.group(['c1', 'c2']);

        const log = watchStrip(scene, GROUP_WATCH);
        const before = profile.snapshot();
        const boom = new Error('boom');

        profile.fail('tabs.group', boom);
        await assert.rejects(browser.tabs.group({tabIds: [scene.id('b')]}), error => error === boom);
        await assert.rejects(browser.tabGroups.move(groupId, {index: 3}), {message: 'Cannot move the group to an index that is in the middle of another group.'});
        await profile.settled();

        assert.deepEqual([log.take(), profile.snapshot()], [[], before]);
        assert.equal(profile.calls('tabs.group').at(-1).error.message, 'boom');

        await browser.tabGroups.update(groupId, {title: 'T'});

        const expected = structuredClone(before);

        expected.windows[0].tabGroups.find(group => group.id === groupId).title = 'T';

        assert.deepEqual(profile.snapshot(), expected);
    });

    test('a window closes by tabs.remove of its last visible tab while a hidden tab of a group stays in it: the group is told gone before the window (README tabs.remove, "A window that closes"; BEHAVIOR-REMOVE-TABS.md §1; BEHAVIOR-TABGROUPS.md §34)', async t => {
        const scene = launchScene(t, {windows: [{tabs: [tabOf('keep')]}, {tabs: [tabOf('v'), tabOf('h', {group: 'A', hidden: true})], groups: {A: {title: 'A'}}}]});
        const {browser, profile} = scene;
        const lines = [];

        browser.tabGroups.onRemoved.addListener((group, removeInfo) => lines.push(`tabGroups.onRemoved  ${group.title}  isWindowClosing:${removeInfo.isWindowClosing}`));
        browser.windows.onRemoved.addListener(() => lines.push('windows.onRemoved'));
        browser.tabs.onRemoved.addListener((tabId, removeInfo) => lines.push(`tabs.onRemoved  ${scene.names.get(tabId)}  isWindowClosing:${removeInfo.isWindowClosing}`));

        // the window is not the one in focus: where the answer stands against its close is not measured
        await browser.tabs.remove(scene.id('v'));
        await profile.settled();

        assert.deepEqual([lines, await browser.tabGroups.query({}), profile.notModeled], [[
            'tabs.onRemoved  v  isWindowClosing:true',
            'tabs.onRemoved  h  isWindowClosing:true',
            'tabGroups.onRemoved  A  isWindowClosing:true',
            'windows.onRemoved',
        ], [], []]);
    });

    test('the branches of the group gestures and of tabs.group the README lists as not modeled throw NotModeledError and change nothing (README Coverage, the native groups)', async t => {
        const gesture = async (options, act, message) => {
            const scene = launchScene(t, options);
            const before = scene.profile.snapshot();

            assert.throws(() => act(scene), {name: 'NotModeledError', message});
            assert.deepEqual([scene.profile.snapshot(), scene.profile.notModeled], [before, []]);
        };
        const groupOf = (...tabs) => tabs.map(name => tabOf(name, {group: 'G'}));

        // moveGroupToNewWindow: a discarded tab, a window that is not the one in focus, a window left without a visible tab
        await gesture({windows: [{tabs: [tabOf('k'), ...groupOf('g1'), tabOf('g2', {group: 'G', discarded: true})]}]}, ({profile}) => profile.user.moveGroupToNewWindow(profile.tabGroup('G')), /discarded/);
        await gesture({windows: [{tabs: [tabOf('k')]}, {tabs: [tabOf('s'), ...groupOf('g1', 'g2')]}]}, ({profile}) => profile.user.moveGroupToNewWindow(profile.tabGroup('G')), /window in focus/);
        await gesture({windows: [{tabs: groupOf('g1', 'g2')}, {tabs: [tabOf('s')]}]}, ({profile}) => profile.user.moveGroupToNewWindow(profile.tabGroup('G')), /without a visible tab/);

        // moveGroup of a group of a window that is not the one in focus
        await gesture({windows: [{tabs: [tabOf('k')]}, {tabs: [tabOf('s'), ...groupOf('g1', 'g2')]}]}, ({profile}) => profile.user.moveGroup(profile.tabGroup('G'), 0), /window in focus/);

        // deleteGroup of a group with a hidden tab
        await gesture({windows: [{tabs: [tabOf('k'), ...groupOf('g1'), tabOf('g2', {group: 'G', hidden: true})]}]}, ({profile}) => profile.user.deleteGroup(profile.tabGroup('G')), /"Delete Group" for a group with a tab that is hidden/);

        // tabs.group in a window that is not a normal one
        {
            const scene = launchScene(t, {windows: [{tabs: [tabOf('k')]}, {type: 'popup', tabs: [tabOf('u1'), tabOf('u2')]}]});
            const {browser, profile} = scene;
            const before = profile.snapshot();

            throwsNotModeled(profile, () => browser.tabs.group({tabIds: [scene.id('u2')], createProperties: {windowId: scene.windowIds[1]}}), /not a normal one/);
            assert.deepEqual(profile.snapshot(), before);
        }
    });

    test('profile.user.collapseGroup of a group that is collapsed already throws (README "The tools of a test")', async t => {
        const scene = buildScene(t, ['keep1*', 'gr1', 'gr2']);
        const {profile} = scene;
        const groupId = await scene.group(['gr1', 'gr2'], {title: 'G'});
        const log = watchStrip(scene, GROUP_WATCH);

        profile.user.collapseGroup(groupId);
        assert.throws(() => profile.user.collapseGroup(groupId), /the group is that way already/);
        await profile.settled();

        assert.deepEqual(log.take(), ['tabGroups.onUpdated  🟥  title:"G" collapsed:true']);
    });

    test('tabs.ungroup of a part of two groups by one call: each tab to right after the last tab of its group (README tabs.ungroup; BEHAVIOR-TABGROUPS.md §3, §27; the Firefox sources: ext-tabs.js, ungroup)', async t => {
        const scene = buildScene(t, ['x*', 'a1', 'a2', 'a3', 'b1', 'b2', 'b3']);
        const {browser} = scene;

        await scene.group(['a1', 'a2', 'a3'], {title: 'A'});
        await scene.group(['b1', 'b2', 'b3'], {title: 'B'});

        const log = watchStrip(scene, GROUP_WATCH);

        await log.call('tabs.ungroup', browser.tabs.ungroup(['b2', 'a2'].map(scene.id)));

        const lines = log.take();
        const moves = lines.filter(isMove);

        assert.deepEqual([moves.toSorted(), lines.slice(0, moves.length).every(isMove), await scene.strip(), (await browser.tabGroups.query({})).length], [
            ['tabs.onMoved  a2  2 → 3', 'tabs.onMoved  b2  5 → 6'],
            true,
            ['x*', '🟥 a1', '🟥 a3', 'a2', '🟩 b1', '🟩 b3', 'b2'],
            2,
        ]);
        // the tabs of two groups in the order of the list, as R46.04 tells for groups of one tab each
        assert.deepEqual(lines.slice(moves.length), [...leaves('b2', 'a2'), 'tabs.ungroup  resolved']);
    });

    test('tabs.group with the groupId of a group takes a hidden tab that stands away from it to its end, and the tab stays hidden: R26.07, R2.12 (README tabs.group, tabs.hide; BEHAVIOR-TABGROUPS.md §4, §23)', async t => {
        const scene = buildScene(t, ['k*', 'gr1', 'gr2', 'y', 'h(h)']);
        const groupId = await scene.group(['gr1', 'gr2']);
        const log = watchStrip(scene, GROUP_WATCH);

        await log.call('tabs.group', scene.browser.tabs.group({tabIds: [scene.id('h')], groupId}));

        assert.deepEqual([log.take(), await scene.strip()], [
            ['tabs.onMoved  h  4 → 3', ...joins('🟥', 'h'), 'tabs.group  resolved'],
            ['k*', '🟥 gr1', '🟥 gr2', '🟥 h(h)', 'y'],
        ]);
    });

    test('a tab that arrives past the end of a strip that ends with a collapsed group joins nothing and does not expand it: R1.15, R46.13 (README "A tab that arrives from another window"; BEHAVIOR-TABGROUPS.md §20, §31)', async t => {
        const scene = buildScene(t, ['x*', 'gr1', 'gr2'], {others: [['s*', 'm']]});
        const {browser} = scene;
        const groupId = await scene.group(['gr1', 'gr2'], {title: 'G', collapsed: true});
        const log = watchStrip(scene, GROUP_WATCH);
        const [moved] = await browser.tabs.move(scene.id('m'), {windowId: scene.windowId, index: -1});

        assert.deepEqual([log.take(), moved.groupId, (await browser.tabGroups.get(groupId)).collapsed, await scene.strip()], [[
            'tabs.onDetached  m  from index:1  [other window]',
            'tabs.onAttached  m  to index:3',
        ], -1, true, ['x*', '🟥 gr1', '🟥 gr2', 'm']]);
    });

    test('launch takes a group of hidden tabs alone and a collapsed group with the active tab in it (README groups, group of launch; BEHAVIOR-TABGROUPS.md §4, §5)', async t => {
        const scene = launchScene(t, {
            windows: [{
                tabs: [tabOf('x'), tabOf('h1', {group: 'A', hidden: true}), tabOf('h2', {group: 'A', hidden: true}), tabOf('b1', {group: 'B', active: true})],
                groups: {B: {collapsed: true}},
            }],
        });
        const {browser, profile} = scene;

        assert.deepEqual((await browser.tabGroups.query({})).map(group => [group.id, group.collapsed]), [[profile.tabGroup('A'), false], [profile.tabGroup('B'), true]]);
        assert.deepEqual(await scene.strip(), ['x', '🟥 h1(h)', '🟥 h2(h)', '🟩 b1*']);
    });

    test('tabs.create with an opener in a group at the index of an inner tab of that group: born there, in the group, told by tabs.onCreated alone (README tabs.create with an opener; BEHAVIOR-TABGROUPS.md §7, §30)', async t => {
        const scene = buildScene(t, ['x*', 'p', 'g2', 'g3', 'y']);
        const {profile} = scene;

        await scene.group(['p', 'g2', 'g3'], {title: 'P'});

        const log = watchStrip(scene, GROUP_WATCH.concat('tabs.onCreated'), {'tabs.onCreated': tab => `index:${tab.index} group:${scene.square(tab.groupId) || tab.groupId}`});
        const tab = await log.call('tabs.create', scene.create('c', {openerTabId: scene.id('p'), index: 3}));

        await profile.settled();

        assert.deepEqual([tab.index, log.take().filter(line => !line.includes('{status')), await scene.strip()], [3, [
            'tabs.onCreated  index:3 group:🟥',
            'tabs.create  resolved',
        ], ['x*', '🟥 p', '🟥 g2', '🟥 c', '🟥 g3', 'y']]);
    });
});

describe('Sessions, the closed tabs and windows, a restart, webRequest', () => {
    // the records of sessions.getRecentlyClosed, one line each: the kind and the address of a tab, the addresses of a window
    const toldClosed = closed => closed.map(record => record.tab ? `tab ${record.tab.url}` : `window ${record.window.tabs.map(tab => tab.url).join(' ')}`);

    test('a closed tab of a window that is not in focus comes back into that window, at its index, active (README: sessions.restore; BEHAVIOR-OPENER.md §16)', async t => {
        const scene = buildScene(t, ['keep*'], {others: [['w*', 'a', 'b']]});
        const {profile, browser, id, names} = scene;
        const [first, second] = scene.windowIds;
        const events = watchStrip(scene, ['tabs.onCreated', 'tabs.onActivated'], {
            'tabs.onCreated': tab => `${names.get(tab.id) ?? 'a′'}  index:${tab.index} active:${tab.active}${tab.windowId === second ? '  [second]' : ''}`,
            'tabs.onActivated': info => `${names.get(info.tabId) ?? 'a′'}  previous:${names.get(info.previousTabId)}${info.windowId === second ? '  [second]' : ''}`,
        });

        await browser.tabs.remove(id('a'));
        await profile.settled();

        const [record] = await browser.sessions.getRecentlyClosed();

        assert.equal(record.tab.windowId, second);

        const restored = await browser.sessions.restore(record.tab.sessionId);

        names.set(restored.tab.id, 'a′');
        assert.deepEqual([restored.tab.windowId, restored.tab.index, restored.tab.active], [second, 1, true]);
        assert.deepEqual(events.take(), [
            'tabs.onCreated  a′  index:1 active:true  [second]',
            'tabs.onActivated  a′  previous:w  [second]',
        ]);
        await profile.settled();
        assert.deepEqual(await scene.strip(first), ['keep*']);
        assert.deepEqual(await scene.strip(second), ['w', 'a′*', 'b']);
    });

    test('R24.03: a value written inside tabs.onCreated of a restored tab is what the tab holds once the restore has settled (BEHAVIOR-CREATE-TABS.md §29)', async t => {
        const scene = buildScene(t, ['keep*', 'c']);
        const {profile, browser, id} = scene;
        const {sessions} = browser;
        const probes = [];

        await sessions.setTabValue(id('c'), 'key', 'value-c');
        browser.tabs.onCreated.addListener(async tab => {
            probes.push(await sessions.getTabValue(tab.id, 'key'));
            await sessions.setTabValue(tab.id, 'key', 'written-inside-onCreated');
            probes.push('written');
        });
        await browser.tabs.remove(id('c'));

        const [record] = await sessions.getRecentlyClosed();
        const restored = await sessions.restore(record.tab.sessionId);

        await profile.settled();

        assert.deepEqual(probes, ['value-c', 'written']);
        assert.equal(await sessions.getTabValue(restored.tab.id, 'key'), 'written-inside-onCreated');
        assert.deepEqual(profile.snapshot().windows[0].tabs[1].session, {[`extension:${ADDON_ID}:key`]: 'written-inside-onCreated'});
    });

    test('R24.02 and R24.04: the values of a restored window and of its tabs are read inside their tabs.onCreated and windows.onCreated (BEHAVIOR-CREATE-TABS.md §29)', async t => {
        const scene = buildScene(t, ['keep*'], {others: [['p*', 'q', 'h1(h)']]});
        const {profile, browser, id} = scene;
        const {sessions} = browser;
        const [, second] = scene.windowIds;
        const cells = ['p', 'q', 'h1'];
        const probes = {};
        let windowCreated = false;

        for (const name of cells) {
            await sessions.setTabValue(id(name), 'key', `value-${name}`);
        }

        await sessions.setWindowValue(second, 'key', 'value-window');
        await browser.windows.remove(second);
        await profile.settled();

        browser.tabs.onCreated.addListener(async tab => {
            const before = !windowCreated;
            const [tabValue, windowValue] = await Promise.all([sessions.getTabValue(tab.id, 'key'), sessions.getWindowValue(tab.windowId, 'key')]);

            probes[cells[tab.index]] = {before, tabValue, windowValue};
        });
        browser.windows.onCreated.addListener(async win => {
            windowCreated = true;
            probes.window = await sessions.getWindowValue(win.id, 'key');
        });
        await sessions.restore();
        await profile.settled();

        assert.deepEqual(probes, {
            p: {before: true, tabValue: 'value-p', windowValue: 'value-window'},
            window: 'value-window',
            q: {before: false, tabValue: 'value-q', windowValue: 'value-window'},
            h1: {before: false, tabValue: 'value-h1', windowValue: 'value-window'},
        });
    });

    test('the session store keeps 25 closed tabs of a window that stays open (README: the closed tabs and windows; the Firefox sources: firefox.js, browser.sessionstore.max_tabs_undo)', async t => {
        const cells = Array.from({length: 26}, (_, index) => `t${index}`);
        const scene = buildScene(t, ['keep*', ...cells]);
        const {profile, browser, id} = scene;
        const {sessions} = browser;

        for (const name of cells) {
            await browser.tabs.remove(id(name));
        }

        await profile.settled();

        const closed = await sessions.getRecentlyClosed();

        assert.deepEqual(toldClosed(closed), cells.slice(1).reverse().map(name => `tab ${urlOf(name)}`));

        for (let index = 0; index < 25; index++) {
            await sessions.restore();
        }

        await assert.rejects(sessions.restore(), {message: 'Could not restore object using sessionId undefined.'});
        await profile.settled();
    });

    test('the session store keeps 5 closed windows, the last closed first (README: the closed tabs and windows; the Firefox sources: firefox.js, browser.sessionstore.max_windows_undo)', async t => {
        const cells = ['w1*', 'w2*', 'w3*', 'w4*', 'w5*', 'w6*'];
        const scene = buildScene(t, ['keep*'], {others: cells.map(cell => [cell])});
        const {profile, browser} = scene;
        const {sessions} = browser;
        const windowIds = scene.windowIds.slice(1);
        let firstSessionId;

        for (const windowId of windowIds) {
            await browser.windows.remove(windowId);
            await profile.settled();
            firstSessionId ??= (await sessions.getRecentlyClosed())[0].window.sessionId;
        }

        const closed = await sessions.getRecentlyClosed();

        assert.deepEqual(toldClosed(closed), ['w6', 'w5', 'w4', 'w3', 'w2'].map(name => `window ${urlOf(name)}`));
        await assert.rejects(sessions.forgetClosedWindow(firstSessionId), {message: `Could not find closed window using sessionId ${firstSessionId}.`});
    });

    test('a tab on about:newtab or about:home is not kept, nor a window of such tabs alone (README: the closed tabs and windows; the Firefox sources: SessionStore.sys.mjs, shouldSaveTabState)', async t => {
        const scene = buildScene(t, ['keep*']);
        const {profile, browser} = scene;
        const {sessions} = browser;

        // tabs.create without a url opens about:newtab (BEHAVIOR-CREATE-TABS.md §16)
        const newTab = await browser.tabs.create({});

        await profile.settled();
        assert.equal((await browser.tabs.get(newTab.id)).url, 'about:newtab');
        await browser.tabs.remove(newTab.id);
        await profile.settled();
        assert.deepEqual(await sessions.getRecentlyClosed(), []);

        // windows.create without a url opens about:home (§26)
        for (const properties of [{}, {url: 'about:blank'}]) {
            const win = await browser.windows.create(properties);

            await profile.settled();
            await browser.windows.remove(win.id);
            await profile.settled();
            assert.deepEqual(await sessions.getRecentlyClosed(), []);
        }

        assert.throws(() => profile.user.restoreClosedWindow(), /keeps no closed window/);
        await assert.rejects(sessions.restore(), {message: 'Could not restore object using sessionId undefined.'});
    });

    test('a pinned tab comes back pinned and loaded after a restart, every other tab but the active one discarded (README: a restart; BEHAVIOR-CREATE-TABS.md §59)', async t => {
        const scene = buildScene(t, ['p1(p)', 'p2(p)', 'x*', 'y']);
        const {profile} = scene;

        await profile.restart();

        const next = profile.addon.background();
        const tabs = await next.browser.tabs.query({});

        assert.deepEqual(tabs.map(tab => `${tab.url}${tab.active ? '*' : ''}${tab.pinned ? '(p)' : ''}${tab.discarded ? ' discarded' : ''}`), [
            `${urlOf('p1')}(p)`,
            `${urlOf('p2')}(p)`,
            `${urlOf('x')}*`,
            `${urlOf('y')} discarded`,
        ]);
        assert.deepEqual(['p1', 'p2', 'x', 'y'].map(profile.tab), tabs.map(tab => tab.id));
    });

    test('a listener of webRequest gets the requests its urls match, and one whose urls do not match decides nothing (README: Requests; the Firefox sources: WebRequest.sys.mjs, ChannelWrapper.cpp)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, id} = scene;
        const seen = {example: [], other: [], all: []};

        browser.webRequest.onBeforeRequest.addListener(({url}) => void seen.example.push(url), {urls: ['https://example.com/*']});
        browser.webRequest.onBeforeRequest.addListener(({url}) => void seen.other.push(url), {urls: ['https://other.example/*']});
        browser.webRequest.onBeforeRequest.addListener(({url}) => void seen.all.push(url), {urls: ['<all_urls>']});
        browser.webRequest.onBeforeRequest.addListener(() => ({cancel: true}), {urls: ['https://nothing.example/*']}, ['blocking']);

        await browser.tabs.update(id('x'), {url: 'https://example.com/a'});
        await profile.settled();
        assert.equal((await browser.tabs.get(id('x'))).url, 'https://example.com/a');
        await browser.tabs.update(id('x'), {url: 'https://other.example/b'});
        await profile.settled();

        assert.deepEqual(seen, {
            example: ['https://example.com/a'],
            other: ['https://other.example/b'],
            all: ['https://example.com/a', 'https://other.example/b'],
        });
        assert.equal((await browser.tabs.get(id('x'))).url, 'https://other.example/b');
    });

    test('the filter of a listener of webRequest by tabId and by windowId (README: Requests; the Firefox sources: WebRequest.sys.mjs, runChannelListener)', async t => {
        const scene = buildScene(t, ['a*', 'b'], {others: [['c*']]});
        const {profile, browser, id, names} = scene;
        const [, second] = scene.windowIds;
        const byTab = [];
        const byWindow = [];

        browser.webRequest.onBeforeRequest.addListener(({tabId}) => void byTab.push(names.get(tabId)), {urls: ['<all_urls>'], tabId: id('a')});
        browser.webRequest.onBeforeRequest.addListener(({tabId}) => void byWindow.push(names.get(tabId)), {urls: ['<all_urls>'], windowId: second});

        for (const name of ['a', 'b', 'c']) {
            await browser.tabs.update(id(name), {url: `https://example.com/?load=${name}`});
            await profile.settled();
        }

        assert.deepEqual([byTab, byWindow], [['a'], ['c']]);
    });

    test('what a listener of webRequest added without blocking returns is not taken (the Firefox sources: WebRequest.sys.mjs, runChannelListener)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, id} = scene;
        const FRAMES = {urls: ['<all_urls>']};
        const log = [];

        browser.webRequest.onBeforeRequest.addListener(() => ({cancel: true}), FRAMES);
        browser.webRequest.onBeforeRequest.addListener(() => ({redirectUrl: 'https://example.com/r'}), FRAMES);
        browser.webRequest.onBeforeSendHeaders.addListener(() => ({requestHeaders: []}), FRAMES, ['requestHeaders']);
        browser.webRequest.onSendHeaders.addListener(({requestHeaders}) => void log.push(`onSendHeaders  Accept-Language ${requestHeaders.some(header => header.name.toLowerCase() === 'accept-language') ? 'present' : 'absent'}`), FRAMES, ['requestHeaders']);
        browser.webRequest.onBeforeRedirect.addListener(({url}) => void log.push(`onBeforeRedirect  ${url}`), FRAMES);
        browser.webRequest.onErrorOccurred.addListener(({url, error}) => void log.push(`onErrorOccurred  ${url}  ${error}`), FRAMES);
        browser.webRequest.onCompleted.addListener(({url, statusCode}) => void log.push(`onCompleted  ${url}  status ${statusCode}`), FRAMES);

        await browser.tabs.update(id('x'), {url: 'https://example.com/a'});
        await profile.settled();

        assert.deepEqual(log, ['onSendHeaders  Accept-Language present', 'onCompleted  https://example.com/a  status 200']);
        assert.equal((await browser.tabs.get(id('x'))).url, 'https://example.com/a');
    });

    test('every event of a request tells one requestId, every hop of a redirect too, and the next load another one (README: Requests; BEHAVIOR-CREATE-TABS.md §25)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, id} = scene;
        const FRAMES = {urls: ['https://example.com/*']};
        const log = [];

        browser.webRequest.onBeforeRequest.addListener(({url}) => url.endsWith('?hop=1') ? {redirectUrl: 'https://example.com/?hop=2'} : undefined, FRAMES, ['blocking']);

        for (const event of ['onBeforeRequest', 'onBeforeRedirect', 'onBeforeSendHeaders', 'onSendHeaders', 'onCompleted', 'onErrorOccurred']) {
            browser.webRequest[event].addListener(({requestId}) => void log.push([event, requestId]), FRAMES);
        }

        await browser.tabs.update(id('x'), {url: 'https://example.com/?hop=1'});
        await profile.settled();

        const first = log.splice(0);

        await browser.tabs.update(id('x'), {url: 'https://example.com/?plain'});
        await profile.settled();

        const second = log.splice(0);

        assert.deepEqual(first.map(([event]) => event), ['onBeforeRequest', 'onBeforeRedirect', 'onBeforeRequest', 'onBeforeSendHeaders', 'onSendHeaders', 'onCompleted']);
        assert.equal(new Set(first.map(([, requestId]) => requestId)).size, 1);
        assert.deepEqual(second.map(([event]) => event), ['onBeforeRequest', 'onBeforeSendHeaders', 'onSendHeaders', 'onCompleted']);
        assert.equal(new Set(second.map(([, requestId]) => requestId)).size, 1);
        assert.notEqual(second[0][1], first[0][1]);
    });

    test('originUrl of a request is the page of the add-on that asked for the load, and is not there for a load of the browser itself (README: Requests; the Firefox sources: WebRequest.sys.mjs)', async t => {
        const profile = launch(t, {
            windows: [{tabs: [
                {name: 'x', url: urlOf('x'), active: true},
                {name: 'd', url: urlOf('d'), discarded: true},
                {name: 'c', url: urlOf('c')},
            ]}],
        });
        const page = profile.addon.open('/options/options.html');
        const {browser} = profile.addon.background();
        const requests = [];

        browser.webRequest.onBeforeRequest.addListener(details => void requests.push(details), {urls: ['<all_urls>']});

        await page.browser.tabs.create({url: 'https://example.com/p'});
        await profile.settled();
        await browser.tabs.update(profile.tab('d'), {active: true});
        await profile.settled();
        await browser.tabs.remove(profile.tab('c'));

        const [record] = await browser.sessions.getRecentlyClosed();

        await browser.sessions.restore(record.tab.sessionId);
        await profile.settled();

        // the value alone: the browser writes the key with undefined (the Firefox sources: WebRequest.sys.mjs,
        // serializeRequestData)
        assert.deepEqual(requests.map(details => [details.url, details.originUrl]), [
            ['https://example.com/p', page.location.href],
            [urlOf('d'), undefined],
            [urlOf('c'), undefined],
        ]);
        assert.deepEqual(requests.slice(1).map(details => Object.keys(details).filter(key => key !== 'originUrl').sort()), Array(2).fill(['cookieStoreId', 'frameId', 'incognito', 'method', 'parentFrameId', 'requestId', 'tabId', 'timeStamp', 'type', 'url']));
    });

    test('a canceled load, by browser.* alone: onErrorOccurred with NS_ERROR_ABORT, and the tab tells {status: complete} on the address it was on (README: Requests; the Firefox sources: WebRequest.sys.mjs)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, id, names} = scene;
        const events = watchStrip(scene, ['tabs.onUpdated']);
        const errors = [];

        browser.webRequest.onBeforeRequest.addListener(({url}) => url.endsWith('/blocked') ? {cancel: true} : undefined, {urls: ['<all_urls>']}, ['blocking']);
        browser.webRequest.onErrorOccurred.addListener(({tabId, error}) => void errors.push(`${names.get(tabId)}  ${error}`), {urls: ['<all_urls>']});

        // a new tab stays on about:blank
        const created = await browser.tabs.create({url: 'https://example.com/blocked', active: false});

        names.set(created.id, 'new');
        await profile.settled();
        assert.deepEqual(events.take(), ['tabs.onUpdated  new  {status: loading}', 'tabs.onUpdated  new  {status: complete}']);
        assert.equal((await browser.tabs.get(created.id)).url, 'about:blank');

        // a loaded tab stays on its page
        await browser.tabs.update(id('x'), {url: 'https://example.com/blocked'});
        await profile.settled();
        assert.deepEqual(events.take(), ['tabs.onUpdated  x  {status: loading}', 'tabs.onUpdated  x  {status: complete}']);
        assert.equal((await browser.tabs.get(id('x'))).url, urlOf('x'));
        assert.deepEqual(errors, ['new  NS_ERROR_ABORT', 'x  NS_ERROR_ABORT']);
    });

    test('a restart: what the add-on starts from the close of a window, a read of storage.local and its write, ends before the next window starts to close (README: a restart; BEHAVIOR-LIFECYCLE.md §8)', async t => {
        const scene = buildScene(t, ['x*'], {others: [['w*']]});
        const {profile, browser} = scene;
        const events = watchStrip(scene, ['tabs.onRemoved', 'windows.onRemoved']);

        browser.windows.onRemoved.addListener(async windowId => {
            const {closed = []} = await browser.storage.local.get('closed');

            events.push('get resolved');
            await browser.storage.local.set({closed: [...closed, windowId]});
            events.push('set resolved');
        });

        await profile.restart();

        assert.deepEqual(events.take(), [
            'tabs.onRemoved  x  isWindowClosing:true',
            'windows.onRemoved  closed',
            'get resolved',
            'set resolved',
            'tabs.onRemoved  w  isWindowClosing:true',
            'windows.onRemoved  closed',
            'get resolved',
            'set resolved',
        ]);
    });

    test('a tab on a page of the add-on comes back after a restart, discarded, on its address (README: a restart)', async t => {
        const profile = launch(t, {windows: [{tabs: [{name: 'x', url: urlOf('x'), active: true}, {name: 'opt', url: '/options/options.html'}]}]});

        profile.addon.background();
        await profile.restart();

        const {browser} = profile.addon.background();
        const tab = await browser.tabs.get(profile.tab('opt'));

        assert.deepEqual([tab.url, tab.discarded], [`${profile.addon.origin}/options/options.html`, true]);
    });

    test('R34.07: over a restart a tab active once keeps the moment of the switch, a tab never active its creation, and the active tab reads the moment of the read (BEHAVIOR-CREATE-TABS.md §58)', async t => {
        const scene = buildScene(t, ['a*', 'b', 'c']);
        const {profile, browser, id} = scene;

        await scene.activate('b');
        await scene.activate('a');

        const stamps = {};

        for (const name of ['b', 'c']) {
            stamps[name] = (await browser.tabs.get(id(name))).lastAccessed;
        }

        await profile.wait({seconds: 30});
        await profile.restart();

        const next = profile.addon.background();
        const read = async name => (await next.browser.tabs.get(profile.tab(name))).lastAccessed;

        assert.deepEqual([await read('b'), await read('c')], [stamps.b, stamps.c]);

        const readAt = profile.time;

        assert.equal(await read('a'), readAt);
    });

    test('the values of sessions over a restart: of every window, of a hidden discarded tab, those of launch and those the add-on wrote (README: a restart)', async t => {
        const profile = launch(t, {
            windows: [
                {session: {kind: 'first'}, tabs: [{name: 'a', url: urlOf('a'), active: true, session: {kind: 'a'}}, {name: 'h', url: urlOf('h'), hidden: true, discarded: true, session: {kind: 'h'}}]},
                {tabs: [{name: 'w', url: urlOf('w'), active: true}]},
            ],
        });
        const {browser} = profile.addon.background();
        const [, second] = windowIdsOf(profile);

        await browser.sessions.setWindowValue(second, 'kind', 'second');
        await browser.sessions.setTabValue(profile.tab('w'), 'kind', 'w');

        const sessionsOf = snapshot => snapshot.windows.map(win => [win.session, win.tabs.map(tab => tab.session)]);
        const before = sessionsOf(profile.snapshot());

        await profile.restart();

        const next = profile.addon.background();
        const windows = await next.browser.windows.getAll();
        const {sessions} = next.browser;

        assert.deepEqual(await Promise.all(windows.map(win => sessions.getWindowValue(win.id, 'kind'))), ['first', 'second']);
        assert.deepEqual(await Promise.all(['a', 'h', 'w'].map(name => sessions.getTabValue(profile.tab(name), 'kind'))), ['a', 'h', 'w']);
        assert.deepEqual(sessionsOf(profile.snapshot()), before);
    });

    test('sessions.getRecentlyClosed tells the closed tabs of every window, the last closed first, and without maxResults every record (the Firefox sources: ext-sessions.js, getRecentlyClosed)', async t => {
        const fillers = Array.from({length: 23}, (_, index) => `f${index}`);
        const scene = buildScene(t, ['keep*', 'a1', 'a2', ...fillers], {others: [['w*', 'b1'], ['z*']]});
        const {profile, browser, id} = scene;
        const {sessions} = browser;
        const [first, second, third] = scene.windowIds;

        for (const name of ['a1', 'b1', 'a2']) {
            await browser.tabs.remove(id(name));
            await profile.wait(10);
        }

        assert.deepEqual((await sessions.getRecentlyClosed()).map(record => [record.tab.url, record.tab.windowId]), [
            [urlOf('a2'), first],
            [urlOf('b1'), second],
            [urlOf('a1'), first],
        ]);

        for (const name of fillers) {
            await browser.tabs.remove(id(name));
        }

        await browser.windows.remove(third);
        await profile.settled();

        // BUG https://bugzilla.mozilla.org/show_bug.cgi?id=1764376
        // the schema says the maximum, MAX_SESSION_RESULTS; the implementation takes every record
        const closed = await sessions.getRecentlyClosed();

        assert.equal(closed.length, 27);
        assert.deepEqual(toldClosed(closed).slice(0, 2), [`window ${urlOf('z')}`, `tab ${urlOf('f22')}`]);
        assert.equal((await sessions.getRecentlyClosed({maxResults: 25})).length, 25);
    });

    test('the closed tabs of a tabs.remove of a list and of a tab the user closes, the last closed first (README: the closed tabs and windows; the Firefox sources: ext-sessions.js)', async t => {
        const scene = buildScene(t, ['keep*', 'a', 'b', 'c']);
        const {profile, browser, id} = scene;

        await browser.tabs.remove([id('a'), id('b')]);
        profile.user.closeTab(id('c'));
        await profile.settled();

        const closed = await browser.sessions.getRecentlyClosed();

        // the tabs of one tabs.remove close at one moment, and a closed tab goes after those of the same closedAt
        // (the Firefox sources: SessionStore.sys.mjs, saveClosedTabData): the list keeps the order of the call
        assert.deepEqual(toldClosed(closed), ['c', 'a', 'b'].map(name => `tab ${urlOf(name)}`));
        assert.deepEqual(closed.map(record => record.tab.windowId), Array(3).fill(scene.windowId));
    });

    test('the record of a closed window flags none of its pinned tabs, and its restore is not modeled (BEHAVIOR-CREATE-TABS.md §59; README: not modeled)', async t => {
        const scene = buildScene(t, ['keep*'], {others: [['p(p)', 'a*', 'b']]});
        const {profile, browser} = scene;
        const [, second] = scene.windowIds;

        await browser.windows.remove(second);
        await profile.settled();

        const [record] = await browser.sessions.getRecentlyClosed();

        assert.deepEqual(record.window.tabs.map(tab => tab.pinned), [false, false, false]);
        throwsNotModeled(profile, () => browser.sessions.restore(record.window.sessionId), /pinned/);
        await profile.settled();
        assert.equal((await browser.windows.getAll()).length, 1);
    });

    test('profile.user.restoreClosedWindow reopens the window closed last and passes over the closed tabs (README: the user)', async t => {
        const scene = buildScene(t, ['keep*', 'a'], {others: [['w*']]});
        const {profile, browser, id} = scene;
        const {sessions} = browser;
        const [, second] = scene.windowIds;

        // a closed tab alone: no window to reopen
        await browser.tabs.remove(id('a'));
        assert.throws(() => profile.user.restoreClosedWindow(), /keeps no closed window/);
        assert.deepEqual(toldClosed(await sessions.getRecentlyClosed()), [`tab ${urlOf('a')}`]);

        // a window, then a tab closed after it
        await browser.windows.remove(second);
        await profile.settled();

        const later = await scene.create('n');

        await profile.settled();
        await browser.tabs.remove(later.id);

        const reopenedId = profile.user.restoreClosedWindow();

        await profile.settled();
        assert.deepEqual((await browser.tabs.query({windowId: reopenedId})).map(tab => tab.url), [urlOf('w')]);
        assert.deepEqual(toldClosed(await sessions.getRecentlyClosed()), [`tab ${urlOf('n')}`, `tab ${urlOf('a')}`]);
    });

    test('a restored tab loads after the answer of sessions.restore and makes its request (README: sessions.restore, Requests; the Firefox sources: ext-sessions.js, createSession)', async t => {
        const scene = buildScene(t, ['keep*', 'c']);
        const {profile, browser, id, names} = scene;
        const events = watchStrip(scene, ['tabs.onCreated', 'tabs.onActivated', 'tabs.onUpdated'], {
            'tabs.onCreated': tab => `${names.get(tab.id) ?? 'c′'}  url:${tab.url}`,
            'tabs.onActivated': info => `${names.get(info.tabId) ?? 'c′'}  previous:${names.get(info.previousTabId)}`,
        });

        browser.webRequest.onBeforeRequest.addListener(({url}) => void events.push(`webRequest.onBeforeRequest  ${url}`), {urls: ['<all_urls>']});
        await browser.tabs.remove(id('c'));

        const [record] = await browser.sessions.getRecentlyClosed();
        const calledAt = profile.time;
        const answer = await events.call('sessions.restore', browser.sessions.restore(record.tab.sessionId));
        const answeredAt = profile.time;

        names.set(answer.tab.id, 'c′');
        await profile.settled();

        const lines = events.take();
        const isRequest = line => line.startsWith('webRequest.');

        assert.deepEqual(lines.filter(line => !isRequest(line)), [
            'tabs.onCreated  c′  url:about:blank',
            'tabs.onActivated  c′  previous:keep',
            'sessions.restore  resolved',
            'tabs.onUpdated  c′  {status: loading}',
            `tabs.onUpdated  c′  {status: loading, url: ${urlOf('c')}}`,
            'tabs.onUpdated  c′  {status: complete}',
        ]);
        // where the request stands against the steps of the load is measured for tabs.create alone
        assert.deepEqual(lines.filter(isRequest), [`webRequest.onBeforeRequest  ${urlOf('c')}`]);
        // the answer is stamped with the moment of the restore, not of the close (createSession: Date.now())
        assert.ok(answer.lastModified >= calledAt && answer.lastModified <= answeredAt, `${answer.lastModified} in ${calledAt}..${answeredAt}`);
    });

    test('a restored window makes the request of its first tab alone, a discarded tab of it one when it is activated (README: sessions.restore, Requests; BEHAVIOR-CREATE-TABS.md §27)', async t => {
        const scene = buildScene(t, ['keep*'], {others: [['p*', 'a', 'b']]});
        const {profile, browser} = scene;
        const [, second] = scene.windowIds;
        const requests = [];

        browser.webRequest.onBeforeRequest.addListener(details => void requests.push(details), {urls: ['<all_urls>']});
        await browser.windows.remove(second);
        await profile.settled();

        const restored = await browser.sessions.restore();

        await profile.settled();
        assert.deepEqual(requests.map(details => details.url), [urlOf('p')]);

        await browser.tabs.update(restored.window.tabs[1].id, {active: true});
        await profile.settled();
        assert.deepEqual(requests.map(details => [details.url, details.tabId, details.originUrl]), [
            [urlOf('p'), restored.window.tabs[0].id, undefined],
            [urlOf('a'), restored.window.tabs[1].id, undefined],
        ]);
    });

    test('the filter of a listener of webRequest by types: main_frame is the only type of a request (README: Requests)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, id} = scene;
        const seen = {any: [], frames: [], others: []};

        browser.webRequest.onBeforeRequest.addListener(({type}) => void seen.any.push(type), {urls: ['<all_urls>']});
        browser.webRequest.onBeforeRequest.addListener(({type}) => void seen.frames.push(type), {urls: ['<all_urls>'], types: ['main_frame']});
        browser.webRequest.onBeforeRequest.addListener(({type}) => void seen.others.push(type), {urls: ['<all_urls>'], types: ['image', 'script']});

        await browser.tabs.update(id('x'), {url: 'https://example.com/'});
        await profile.settled();

        assert.deepEqual(seen, {any: ['main_frame'], frames: ['main_frame'], others: []});
    });

    test('windows.create with several urls: every tab makes its request after the answer, from the page that asked (README: Requests, windows.create; BEHAVIOR-CREATE-TABS.md §27)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, background, browser} = scene;
        const log = [];

        browser.webRequest.onBeforeRequest.addListener(details => void log.push(details), {urls: ['<all_urls>']});

        const win = await browser.windows.create({url: ['https://example.com/1', 'https://example.com/2']});

        log.push('windows.create resolved');
        await profile.settled();

        assert.equal(log[0], 'windows.create resolved');
        assert.deepEqual(log.slice(1).map(details => [details.url, details.tabId, details.originUrl]).sort(), [
            ['https://example.com/1', win.tabs[0].id, background.location.href],
            ['https://example.com/2', win.tabs[1].id, background.location.href],
        ]);
        assert.equal(new Set(log.slice(1).map(details => details.requestId)).size, 2);
    });

    test('a request of a tab in a container tells its cookieStoreId (README: Requests)', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'blue'}]});
        const {browser} = profile.addon.background();
        const requests = [];

        browser.webRequest.onBeforeRequest.addListener(details => void requests.push(details), {urls: ['<all_urls>']});
        await browser.tabs.create({url: 'https://example.com/', cookieStoreId: 'firefox-container-6'});
        await profile.settled();

        assert.deepEqual(requests.map(details => [details.cookieStoreId, details.incognito]), [['firefox-container-6', false]]);
    });

    test('a listener of webRequest that was removed, and one of a page that closed, hold no request (README: Contexts, context.close)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, id} = scene;
        const page = profile.addon.open('/options/options.html');
        const FRAMES = {urls: ['<all_urls>']};
        const cancel = () => ({cancel: true});
        const errors = [];

        page.browser.webRequest.onBeforeRequest.addListener(() => ({cancel: true}), FRAMES, ['blocking']);
        browser.webRequest.onBeforeRequest.addListener(cancel, FRAMES, ['blocking']);
        browser.webRequest.onErrorOccurred.addListener(({error}) => void errors.push(error), FRAMES);
        page.close();
        browser.webRequest.onBeforeRequest.removeListener(cancel);
        assert.equal(browser.webRequest.onBeforeRequest.hasListener(cancel), false);

        await browser.tabs.update(id('x'), {url: 'https://example.com/'});
        await profile.settled();

        assert.deepEqual([(await browser.tabs.get(id('x'))).url, errors], ['https://example.com/', []]);
    });

    test('a redirect of two hops by a listener: one requestId, the tab on about:blank in every hop, its address once, after the last one (README: Requests; BEHAVIOR-CREATE-TABS.md §25)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, browser, names} = scene;
        const SITE = 'https://example.com/';
        const FRAMES = {urls: [`${SITE}*`]};
        const short = url => url.replace(SITE, '<site>/');
        const events = watchStrip(scene, ['tabs.onUpdated']);
        const requestIds = new Set;

        browser.webRequest.onBeforeRequest.addListener(async ({url, tabId, requestId}) => {
            requestIds.add(requestId);
            events.push(`webRequest.onBeforeRequest  ${short(url)}`);
            events.push(`probe tabs.get  url:${(await browser.tabs.get(tabId)).url}`);

            const hop = Number(new URL(url).searchParams.get('hop'));

            return hop < 3 ? {redirectUrl: `${SITE}?hop=${hop + 1}`} : {};
        }, FRAMES, ['blocking']);
        browser.webRequest.onBeforeRedirect.addListener(({url, redirectUrl, requestId}) => {
            requestIds.add(requestId);
            events.push(`webRequest.onBeforeRedirect  ${short(url)} → ${short(redirectUrl)}`);
        }, FRAMES);
        browser.webRequest.onCompleted.addListener(({url, statusCode, requestId}) => {
            requestIds.add(requestId);
            events.push(`webRequest.onCompleted  ${short(url)}  status ${statusCode}`);
        }, FRAMES);

        const created = await browser.tabs.create({url: `${SITE}?hop=1`, active: false});

        names.set(created.id, 'new');
        await profile.settled();

        const log = events.take();
        // where the steps of the load stand against the requests is not in the contract but for the address
        const steps = new Set(['tabs.onUpdated  new  {status: loading}', 'tabs.onUpdated  new  {status: complete}']);

        assert.deepEqual(log.filter(line => !steps.has(line)), [
            'webRequest.onBeforeRequest  <site>/?hop=1',
            'probe tabs.get  url:about:blank',
            'webRequest.onBeforeRedirect  <site>/?hop=1 → <site>/?hop=2',
            'webRequest.onBeforeRequest  <site>/?hop=2',
            'probe tabs.get  url:about:blank',
            'webRequest.onBeforeRedirect  <site>/?hop=2 → <site>/?hop=3',
            'webRequest.onBeforeRequest  <site>/?hop=3',
            'probe tabs.get  url:about:blank',
            `tabs.onUpdated  new  {status: loading, url: ${SITE}?hop=3}`,
            'webRequest.onCompleted  <site>/?hop=3  status 200',
        ]);
        assert.deepEqual(log.filter(line => line.startsWith('tabs.onUpdated')), [
            'tabs.onUpdated  new  {status: loading}',
            `tabs.onUpdated  new  {status: loading, url: ${SITE}?hop=3}`,
            'tabs.onUpdated  new  {status: complete}',
        ]);
        assert.equal(requestIds.size, 1);
    });

    test('a value of sessions is copied on its way back too, and a window that is gone refuses removeWindowValue (README: Contexts, sessions)', async t => {
        const scene = buildScene(t, ['a*'], {others: [['b*']]});
        const {browser} = scene;
        const {sessions} = browser;
        const [first, second] = scene.windowIds;

        await sessions.setWindowValue(first, 'k', {list: [1]});

        const got = await sessions.getWindowValue(first, 'k');

        got.list.push(2);
        assert.deepEqual(await sessions.getWindowValue(first, 'k'), {list: [1]});

        await browser.windows.remove(second);
        await assert.rejects(sessions.removeWindowValue(second, 'k'), {message: `Invalid window ID: ${second}`});
    });

    test('a value of sessions is kept as JSON: a Date comes back as its string, undefined leaves, NaN is null (the Firefox sources: ext-sessions.js, setTabValue, getTabValue)', async t => {
        const scene = buildScene(t, ['a*']);
        const {browser, id} = scene;
        const {sessions} = browser;

        await sessions.setTabValue(id('a'), 'd', new Date(0));
        await sessions.setTabValue(id('a'), 'o', {x: undefined, n: NaN});
        await sessions.setWindowValue(scene.windowId, 'd', new Date(0));

        assert.equal(await sessions.getTabValue(id('a'), 'd'), '1970-01-01T00:00:00.000Z');
        assert.deepEqual(await sessions.getTabValue(id('a'), 'o'), {n: null});
        assert.equal(await sessions.getWindowValue(scene.windowId, 'd'), '1970-01-01T00:00:00.000Z');
    });

    test('an http: load makes a request, a page of another extension makes none (README: Requests; BEHAVIOR-CREATE-TABS.md §21)', async t => {
        const profile = launch(t, {extensions: [{id: OTHER_ID, name: 'Other add-on'}]});
        const {browser} = profile.addon.background();
        const requests = [];
        const [otherOrigin] = (await browser.management.get(OTHER_ID)).hostPermissions;

        browser.webRequest.onBeforeRequest.addListener(({url}) => void requests.push(url), {urls: ['<all_urls>']});
        await browser.tabs.create({url: 'http://example.com/'});
        await browser.tabs.create({url: otherOrigin.replace('/*', '/page.html')});
        await profile.settled();

        assert.deepEqual(requests, ['http://example.com/']);
    });

    test('the closed tabs and windows sessions.restore does not model, and the closed list after a tab closed before its first page loaded (README: not modeled)', async t => {
        // the restore of a closed tab that was hidden, pinned or in a native group
        for (const [cells, name, branch] of [[['keep*', 'h(h)'], 'h', /hidden/], [['p(p)', 'keep*'], 'p', /pinned/]]) {
            const scene = buildScene(t, cells);
            const {profile, browser, id} = scene;

            await browser.tabs.remove(id(name));

            const [record] = await browser.sessions.getRecentlyClosed();

            throwsNotModeled(profile, () => browser.sessions.restore(record.tab.sessionId), branch);
        }

        {
            const profile = launch(t, {windows: [{tabs: [{name: 'keep', url: urlOf('keep'), active: true}, {name: 'g1', url: urlOf('g1'), group: 'work'}, {name: 'g2', url: urlOf('g2'), group: 'work'}]}]});
            const {browser} = profile.addon.background();

            await browser.tabs.remove(profile.tab('g1'));

            const [record] = await browser.sessions.getRecentlyClosed();

            throwsNotModeled(profile, () => browser.sessions.restore(record.tab.sessionId), /the restore of a closed tab that was hidden, pinned or in a native group/);
        }

        // the restore of a closed window: a popup one, one whose first tab is not the active one or is in a native group,
        // one with an inactive tab on an about: page
        const keep = {name: 'keep', url: urlOf('keep'), active: true};
        const ORDER_OF_EVENTS = /the restore of a closed window that is not a normal one, has a pinned tab, or whose first tab is not its active one or is in a native group/;

        for (const [second, branch] of [
            [{type: 'popup', tabs: [{url: urlOf('pop')}]}, ORDER_OF_EVENTS],
            [{tabs: [{url: urlOf('f')}, {url: urlOf('a'), active: true}]}, ORDER_OF_EVENTS],
            [{tabs: [{url: urlOf('g1'), group: 'work', active: true}, {url: urlOf('x')}]}, ORDER_OF_EVENTS],
            [{tabs: [{url: urlOf('p'), active: true}, {url: 'about:newtab'}]}, /the restore of a closed window with an inactive tab on an about: page/],
        ]) {
            const profile = launch(t, {windows: [{tabs: [keep]}, second]});
            const {browser} = profile.addon.background();
            const windowId = profile.snapshot().windows[1].id;

            await browser.windows.remove(windowId);
            await profile.settled();

            const [record] = await browser.sessions.getRecentlyClosed();

            throwsNotModeled(profile, () => browser.sessions.restore(record.window.sessionId), branch);
        }

        // a closed tab born discarded, and a discarded tab of launch: the closed list is not modeled from then on
        {
            const scene = buildScene(t, ['keep*']);
            const {profile, browser} = scene;
            const born = await browser.tabs.create({url: urlOf('lazy'), discarded: true, active: false});

            await browser.tabs.remove(born.id);
            throwsNotModeled(profile, () => browser.sessions.getRecentlyClosed(), /before its first page loaded/);
        }

        {
            const profile = launch(t, {windows: [{tabs: [keep, {name: 'd', url: urlOf('d'), discarded: true}]}]});
            const {browser} = profile.addon.background();
            const before = profile.notModeled.length;

            await browser.tabs.remove(profile.tab('d'));
            throwsNotModeled(profile, () => browser.sessions.getRecentlyClosed(), /before its first page loaded/);
            throwsNotModeled(profile, () => browser.sessions.forgetClosedTab(profile.snapshot().windows[0].id, '0'), /before its first page loaded/);
            throwsNotModeled(profile, () => browser.sessions.forgetClosedWindow('0'), /before its first page loaded/);
            // a gesture throws to the test itself, and the profile does not record it
            assert.throws(() => profile.user.restoreClosedWindow(), {name: 'NotModeledError'});
            assert.equal(profile.notModeled.length, before);
        }
    });

    test('the closed tabs and windows after a restart of the browser are not modeled (README: not modeled)', async t => {
        const scene = buildScene(t, ['x*', 'a']);
        const {profile, browser, id} = scene;

        await browser.tabs.remove(id('a'));
        await profile.restart();

        const next = profile.addon.background();
        const {sessions} = next.browser;
        const [win] = await next.browser.windows.getAll();
        const before = profile.notModeled.length;

        throwsNotModeled(profile, () => sessions.getRecentlyClosed(), /restart/);
        throwsNotModeled(profile, () => sessions.restore(), /restart/);
        throwsNotModeled(profile, () => sessions.forgetClosedTab(win.id, '0'), /restart/);
        throwsNotModeled(profile, () => sessions.forgetClosedWindow('0'), /restart/);
        assert.throws(() => profile.user.restoreClosedWindow(), {name: 'NotModeledError', message: /restart/});
        assert.equal(profile.notModeled.length, before);
    });

    test('the branches of webRequest that are not modeled (README: not modeled)', async t => {
        const FRAMES = {urls: ['<all_urls>']};

        // what a listener is added with
        {
            const {profile, browser} = buildScene(t, ['x*']);

            throwsNotModeled(profile, () => browser.webRequest.onBeforeRequest.addListener(() => {}, {...FRAMES, incognito: false}), /incognito/);
            throwsNotModeled(profile, () => browser.webRequest.onBeforeRequest.addListener(() => {}, FRAMES, ['requestBody']), /the body of a request/);
            throwsNotModeled(profile, () => browser.webRequest.onCompleted.addListener(() => {}, FRAMES, ['responseHeaders']), /the headers of an answer/);
        }

        // what a request meets once the call that started its load has answered: the profile records it
        const recorded = async (branch, listen, load) => {
            const scene = buildScene(t, ['x*']);
            const {profile, browser} = scene;
            const before = profile.notModeled.length;

            listen(browser);
            await load(browser, scene);
            await profile.settled();
            takeNotModeled(profile, before, branch);
        };

        await recorded(/reader/, browser => browser.webRequest.onBeforeRequest.addListener(() => {}, FRAMES), browser => browser.tabs.create({url: 'https://example.com/article', openInReaderMode: true}));
        await recorded(/redirect/, browser => browser.webRequest.onBeforeRequest.addListener(({url}) => url.includes('article') ? {redirectUrl: 'data:text/plain,hello'} : undefined, FRAMES, ['blocking']), browser => browser.tabs.create({url: 'https://example.com/article'}));
        await recorded(/redirect/, browser => browser.webRequest.onBeforeRequest.addListener(({url}) => url.includes('article') ? {redirectUrl: 'https://example.com/other'} : undefined, FRAMES, ['blocking']), browser => browser.tabs.create({url: 'view-source:https://example.com/article'}));
        await recorded(/redirect/, browser => browser.webRequest.onBeforeSendHeaders.addListener(() => ({redirectUrl: 'https://example.com/other'}), FRAMES, ['blocking']), browser => browser.tabs.create({url: 'https://example.com/article'}));
        await recorded(/a load that ends before its request does/, browser => {
            browser.webRequest.onBeforeRequest.addListener(({url}) => url.includes('held') ? new Promise(() => {}) : undefined, FRAMES, ['blocking']);
            browser.webRequest.onErrorOccurred.addListener(() => {}, FRAMES);
        }, async (browser, {id, profile}) => {
            await browser.tabs.update(id('x'), {url: 'https://example.com/held'});
            // the listener holds the request by now
            await profile.settled();
            await browser.tabs.update(id('x'), {url: 'https://example.com/next'});
        });
    });

    test('maxResults of sessions.getRecentlyClosed is checked by the schema, at most 25, and 0 gives nothing (schemas-sessions.json; the Firefox sources: ext-sessions.js)', async t => {
        const scene = buildScene(t, ['keep*', 'a']);
        const {browser, id} = scene;

        await browser.tabs.remove(id('a'));

        throwsSchemaError(() => browser.sessions.getRecentlyClosed({maxResults: 26}), 'Type error for parameter filter (Error processing maxResults: Integer 26 is too big (must be at most 25)) for sessions.getRecentlyClosed.');
        assert.deepEqual(await browser.sessions.getRecentlyClosed({maxResults: 0}), []);
        assert.equal((await browser.sessions.getRecentlyClosed()).length, 1);
    });

    test('the answers of blocking listeners that are no object are passed over, and a listener that throws with no error listener leaves the copy of its error in context.uncaught (README: Requests, Contexts; BEHAVIOR-LISTENERS.md §5)', async t => {
        const scene = buildScene(t, ['x*']);
        const {profile, background, browser, id} = scene;
        const FRAMES = {urls: ['<all_urls>']};
        const error = new Error('L3 throws');
        const log = [];

        browser.webRequest.onBeforeRequest.addListener(() => 'cancel', FRAMES, ['blocking']);
        browser.webRequest.onBeforeRequest.addListener(() => true, FRAMES, ['blocking']);
        browser.webRequest.onBeforeRequest.addListener(() => {
            throw error;
        }, FRAMES, ['blocking']);
        browser.webRequest.onBeforeRequest.addListener(() => ({cancel: true}), FRAMES, ['blocking']);
        browser.webRequest.onErrorOccurred.addListener(({error: reason}) => void log.push(reason), FRAMES);

        await browser.tabs.update(id('x'), {url: 'https://example.com/'});
        await profile.settled();

        assert.deepEqual([log, (await browser.tabs.get(id('x'))).url], [['NS_ERROR_ABORT'], urlOf('x')]);

        const uncaught = background.uncaught.splice(0);

        assert.deepEqual(uncaught.map(thrown => [thrown.message, thrown === error]), [['L3 throws', false]]);
    });
});

describe('The manifest a launch changes', () => {
    test('the profile keeps no object of the test, a given key replaces the key of the file whole, a key given as null is not in the file a page fetches, and the next profile has the file of the disk, which a page gets the same way (README, launch, Contexts)', async t => {
        const manifest = {version: '8.0', commands: {'open-manage': {description: 'Changed'}}, browser_action: null};
        const background = launch(t, {manifest}).addon.background();

        manifest.version = '9.0';
        manifest.commands['open-manage'].description = 'Changed again';

        const changed = background.browser.runtime.getManifest();
        const response = await background.fetch('/manifest.json');
        const file = await response.json();

        assert.deepEqual([changed.version, changed.commands['open-manage'].description], ['8.0', 'Changed']);
        assert.deepEqual(Object.keys(changed.commands), ['open-manage']);
        // the file a page fetches is what the launch gave, not what the test made of its object since
        assert.deepEqual([file.version, file.commands], ['8.0', {'open-manage': {description: 'Changed'}}]);
        assert.equal(Object.hasOwn(file, 'browser_action'), false);

        const plain = launch(t).addon.background();
        const plainResponse = await plain.fetch('/manifest.json');
        const plainFile = await plainResponse.json();

        assert.deepEqual([plain.browser.runtime.getManifest().version, plainFile.version], [ADDON_VERSION, ADDON_VERSION]);
        assert.deepEqual([...response.headers], [...plainResponse.headers]);
    });

    test('a temporary add-on tells the version the launch gave as its previous one, at its start and after a reload (README, launch; BEHAVIOR-LIFECYCLE.md §1)', async t => {
        const profile = launch(t, {temporary: true, manifest: {version: '8.0'}});
        const previousVersions = [];

        function listen(background) {
            background.browser.runtime.onInstalled.addListener(details => previousVersions.push(details.previousVersion));
        }

        listen(profile.addon.background());
        await profile.settled();
        await profile.addon.reload();
        listen(profile.addon.background());
        await profile.settled();

        assert.deepEqual(previousVersions, ['8.0', '8.0']);
    });
});

// what a tab tells only to an add-on that may read it (ext-tabs.js, restricted)
const PAGE_KEYS = ['url', 'title', 'favIconUrl'];
const pageKeysOf = tab => PAGE_KEYS.filter(key => key in tab);

describe('A host permission of the manifest', () => {
    // the add-on under test has no tabs permission, one host permission, https://example.com/only/this/path, and no
    // content script: the addresses of a content script are no host permission here
    const MANIFEST = {permissions: ['https://example.com/only/this/path', 'sessions'], content_scripts: null};

    test('a tab of the host tells its page whatever its path, a tab of another host tells none; tabs.query, tabs.onUpdated and the title of the window follow (the Firefox sources: Extension.sys.mjs, ignorePath; ext-tabs-base.js, hasTabPermission, WindowBase.title; ext-tabs.js, sanitize)', async t => {
        const profile = launch(t, {
            manifest: MANIFEST,
            windows: [{
                tabs: [
                    {name: 'own', url: 'https://example.com/another/path?x=1', title: 'Own', favIconUrl: 'https://example.com/i.png', active: true},
                    {name: 'sub', url: 'https://sub.example.com/only/this/path'},
                    {name: 'other', url: 'https://example.org/only/this/path', title: 'Other'},
                ],
            }],
        });
        const {browser} = profile.addon.background();
        const names = new Map(['own', 'sub', 'other'].map(name => [profile.tab(name), name]));
        const read = async name => pageKeysOf(await browser.tabs.get(profile.tab(name)));
        const changes = [];

        assert.deepEqual([await read('own'), await read('sub'), await read('other')], [PAGE_KEYS, [], []]);
        assert.deepEqual((await browser.tabs.query({url: 'https://example.com/*'})).map(tab => tab.id), [profile.tab('own')]);
        assert.deepEqual(await browser.tabs.query({url: 'https://example.org/*'}), []);

        // the title of a window is the one of its active tab
        assert.equal((await browser.windows.getCurrent()).title, 'Own');
        await browser.tabs.update(profile.tab('other'), {active: true});

        const win = await browser.windows.getCurrent();

        assert.deepEqual([Object.hasOwn(win, 'title'), win.title], [true, undefined]);

        // a load: the address is told of the tab that ends on the host, not of the one that leaves it
        browser.tabs.onUpdated.addListener((tabId, changeInfo) => changes.push([names.get(tabId), changeInfo]));
        await browser.tabs.update(profile.tab('other'), {url: 'https://example.com/next'});
        await profile.settled();
        await browser.tabs.update(profile.tab('own'), {url: 'https://example.org/next'});
        await profile.settled();

        assert.deepEqual(changes, [
            ['other', {status: 'loading'}],
            ['other', {status: 'loading', url: 'https://example.com/next'}],
            ['other', {status: 'complete'}],
            ['own', {status: 'loading'}],
            ['own', {status: 'loading'}],
            ['own', {status: 'complete'}],
        ]);
        assert.deepEqual([await read('own'), await read('other')], [[], ['url', 'title']]);
    });

    test('a closed tab tells its page only to an add-on that may read it (the Firefox sources: ext-browser.js, convertFromSessionStoreClosedData)', async t => {
        const profile = launch(t, {
            manifest: MANIFEST,
            windows: [{
                tabs: [
                    {name: 'keep', active: true},
                    {name: 'own', url: 'https://example.com/a', title: 'Own', favIconUrl: 'https://example.com/i.png'},
                    {name: 'other', url: 'https://example.org/b', title: 'Other', favIconUrl: 'https://example.org/i.png'},
                ],
            }],
        });
        const {browser} = profile.addon.background();

        for (const name of ['own', 'other']) {
            await browser.tabs.remove(profile.tab(name));
            await profile.settled();
        }

        // the last closed first
        const closed = await browser.sessions.getRecentlyClosed();

        assert.deepEqual(closed.map(({tab}) => [tab.url, tab.title, tab.favIconUrl]), [
            [undefined, undefined, undefined],
            ['https://example.com/a', 'Own', 'https://example.com/i.png'],
        ]);
        assert.deepEqual(closed.map(({tab}) => pageKeysOf(tab)), [[], PAGE_KEYS]);
    });

    test('profile.snapshot() has every tab and every window whole, whatever the add-on may read (README, profile.snapshot())', t => {
        const profile = launch(t, {
            manifest: MANIFEST,
            windows: [{
                tabs: [
                    {name: 'other', url: 'https://example.org/b', title: 'Other', favIconUrl: 'https://example.org/i.png', active: true},
                    {name: 'blank'},
                ],
            }],
        });
        const [win] = profile.snapshot().windows;

        assert.equal(win.title, 'Other');
        assert.deepEqual(win.tabs.map(tab => [tab.url, tab.title, tab.favIconUrl]), [
            ['https://example.org/b', 'Other', 'https://example.org/i.png'],
            ['about:blank', 'about:blank', undefined],
        ]);
    });
});

describe('The host permission <all_urls>', () => {
    // the add-on under test has no tabs permission, the host permission <all_urls> and no content script; its optional
    // permissions are a host permission, activeTab and bookmarks
    const MANIFEST = {
        permissions: ['<all_urls>'],
        optional_permissions: ['https://example.org/*', 'activeTab', 'bookmarks'],
        content_scripts: null,
    };

    test('<all_urls> lets the add-on read the tabs of the web, not an about: page; its own page it reads always (the Firefox sources: MatchPattern.cpp, PermittedSchemes; ext-tabs-base.js, matchesHostPermission)', async t => {
        const profile = launch(t, {
            manifest: MANIFEST,
            windows: [{
                tabs: [
                    {name: 'web', url: 'https://example.com/', active: true},
                    {name: 'blank'},
                    {name: 'home', url: 'about:home'},
                    {name: 'own', url: '/background.js'},
                ],
            }],
        });
        const {browser} = profile.addon.background();
        const read = async name => pageKeysOf(await browser.tabs.get(profile.tab(name)));

        assert.deepEqual([await read('web'), await read('blank'), await read('home'), await read('own')], [['url', 'title'], [], [], ['url', 'title']]);
    });

    test('the grant of an optional host permission or of an optional activeTab is not modeled, by launch, by the user and by permissions.request; another optional permission is granted (README, the not-modeled list)', async t => {
        const granted = /the grant of the optional permission (https:\/\/example\.org\/\*|activeTab): a host permission or activeTab/;

        for (const permission of ['https://example.org/*', 'activeTab']) {
            assert.throws(() => launch(t, {manifest: MANIFEST, permissions: [permission]}), {name: 'NotModeledError', message: granted}, permission);
        }

        const profile = launch(t, {manifest: MANIFEST, permissions: ['bookmarks']});
        const background = profile.addon.background();
        const {browser} = background;

        assert.equal(typeof browser.bookmarks.getTree, 'function');

        for (const permission of ['https://example.org/*', 'activeTab']) {
            assert.throws(() => profile.user.grantPermission(permission), {name: 'NotModeledError', message: granted}, permission);
        }

        // the request of the page: the error comes to the call, and the profile records it
        const outcome = await new Promise(resolve => {
            profile.user.click(background, () => {
                try {
                    resolve(browser.permissions.request({permissions: ['activeTab']}).then(() => 'resolved', error => error));
                } catch (error) {
                    resolve(error);
                }
            });
        });

        await profile.settled();

        assert.equal(outcome?.name, 'NotModeledError');
        assert.match(outcome.message, granted);
        assert.deepEqual(profile.notModeled.splice(0), [outcome]);
        assert.equal(await browser.permissions.contains({permissions: ['activeTab']}), false);
    });
});
