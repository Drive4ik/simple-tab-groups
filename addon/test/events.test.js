// The spec `events`: what a handler of `on` of a module gets and what the name of an event says. A test is named by
// its scenario; the tests that stand on no scenario come last in their group.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';
import {serveGithubGist} from './github-gist-prop.js';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));

// the add-on at work: the background has loaded and finished its start
async function startAddon(t, options) {
    const profile = launch(t, options);
    const background = profile.addon.background();

    await background.import('/background.js');
    await profile.settled();

    return {profile, background};
}

// a plugin of EXTENSIONS_WHITE_LIST the add-on posts `group-updated` to
const PLUGIN_ID = 'stg-plugin-load-custom-group@drive4ik';

// the add-on at work next to the plugin; a prop of the test: the plugin keeps what the add-on posts to it
async function startAddonWithPlugin(t) {
    const {profile, background} = await startAddon(t, {extensions: [{id: PLUGIN_ID, name: 'Load custom group'}]});
    const pluginMessages = [];

    profile.extension(PLUGIN_ID).onMessage(message => void pluginMessages.push(message));

    return {profile, background, pluginMessages};
}

const GIST_TOKEN = 'the-token-of-the-gist';
const SYNC_STAGES = ['start.sync', 'progress.sync', 'success.sync', 'fail.sync', 'finish.sync'];

// the add-on at work with the sync set up, GitHub is the gist of the prop, the options page is open and shows the
// sync; `startSync` is the call the sync button of the page makes, `stages` are the stage events each context got
async function startAddonWithGist(t, githubGistToken) {
    const profile = launch(t, {storage: {local: {...await loadFreshData(t), syncOptionsLocation: 'local', githubGistToken}}});
    const page = profile.addon.open('/options/options.html'); // before the start: the add-on meets its tab as it reads the tabs
    const background = profile.addon.background();

    await background.import('/background.js');
    await profile.settled();

    const Constants = await background.import('/js/constants.js');
    const BackgroundCloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
    const PageCloud = await page.import('/js/sync/cloud/cloud.js');
    const PageMessages = await page.import('/js/messages.js');
    const {sendMessageModule} = PageMessages.connectToBackground('events.test', []);
    const stages = {background: [], page: []};

    serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});

    PageCloud.onSyncUiRequestListener();
    BackgroundCloud.on(SYNC_STAGES, ({action}) => stages.background.push(action));
    PageCloud.on(SYNC_STAGES, ({action}) => stages.page.push(action));

    return {profile, stages, startSync: () => sendMessageModule('BG.cloudSync', {})};
}

describe('A handler gets its own copy of the message', () => {
    test('Two handlers in the context that raised the event', async t => {
        const {background} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const seenGroups = [];

        Groups.on('added', ({group}) => {
            group.writtenByHandler = true;
            seenGroups.push(group);
        });
        Groups.on('added', ({group}) => seenGroups.push(group));

        const addedGroup = await Groups.add(undefined, [], 'First');

        assert.deepEqual(seenGroups.map(group => [group.id, group.writtenByHandler]), [[addedGroup.id, true], [addedGroup.id, undefined]]);
        assert.equal(Object.hasOwn(addedGroup, 'writtenByHandler'), false);
    });

    test('Two handlers of a storage key', async t => {
        const profile = launch(t, {storage: {local: {hotkeys: [{value: 'Ctrl+1', action: 'load-next-group'}]}}});
        const Storage = await profile.addon.background().import('/js/storage.js');
        const seenLengths = [];

        Storage.on('changed.hotkeys', ({newValue}) => {
            newValue.push({value: 'Ctrl+9', action: 'added-by-the-handler'});
            seenLengths.push(newValue.length);
        });
        Storage.on('changed.hotkeys', ({newValue}) => seenLengths.push(newValue.length));

        await Storage.set({hotkeys: [{value: 'Ctrl+2', action: 'load-next-group'}]});
        await profile.settled();

        assert.deepEqual(seenLengths, [2, 1]);
    });

    test('A handler of a frozen value', async t => {
        const profile = launch(t, {storage: {local: {version: MANIFEST.version, hotkeys: [{value: 'Ctrl+1', action: 'load-next-group'}]}}});
        const Settings = await profile.addon.background().import('/js/settings.js');
        const seenLengths = [];

        Settings.on('changed.hotkeys', ({newValue}) => {
            newValue.push({value: 'Ctrl+9', action: 'added-by-the-handler'});
            seenLengths.push(newValue.length);
        });
        Settings.on('changed.hotkeys', ({newValue}) => seenLengths.push(newValue.length));

        await Settings.save({hotkeys: [{value: 'Ctrl+2', action: 'load-next-group'}]});
        await profile.settled();

        assert.deepEqual(seenLengths, [2, 1]);
        assert.deepEqual(Settings.get('hotkeys'), [{value: 'Ctrl+2', action: 'load-next-group'}]);
    });
});

describe('A handler that throws does not stop the others', () => {
    test('A settings handler throws', async t => {
        const {profile, background} = await startAddon(t);
        const Settings = await background.import('/js/settings.js');
        const {Errors} = await background.import('/js/logger.js');
        const handlerError = new Error('the handler of showArchivedGroups throws');
        const got = {fullPopupWidth: [], changed: []};

        Settings.on('changed.showArchivedGroups', () => {
            throw handlerError;
        });
        Settings.on('changed.fullPopupWidth', ({newValue}) => got.fullPopupWidth.push(newValue));
        Settings.on('changed', ({changes}) => got.changed.push(Object.keys(changes)));

        // both differ from the values of a new install; past the module, so its mirror gets them from the events alone
        await background.browser.storage.local.set({showArchivedGroups: false, fullPopupWidth: true});
        await profile.settled();

        assert.deepEqual(got, {fullPopupWidth: [true], changed: [['showArchivedGroups', 'fullPopupWidth']]});
        assert.deepEqual([Settings.get('showArchivedGroups'), Settings.get('fullPopupWidth')], [false, true]);

        // the error is among the saved errors, and the user is shown nothing
        assert.equal(Errors.get().length, 1);
        assert.match(JSON.stringify(Errors.get()), /the handler of showArchivedGroups throws/);
        assert.deepEqual(await background.browser.notifications.getAll(), {});
        assert.deepEqual(background.uncaught, []);
    });

    test('A channel handler throws', async t => {
        const {background} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const consoleError = t.mock.method(console, 'error', () => {});
        const handlerError = new Error('the first handler throws');
        let secondHandlerCalls = 0;

        Groups.on('added', () => {
            throw handlerError;
        });
        Groups.on('added', () => secondHandlerCalls++);

        const addedGroup = await Groups.add(undefined, [], 'First');

        assert.equal(secondHandlerCalls, 1);
        assert.equal(addedGroup.title, 'First');

        // a channel writes the error into the console: with the name of the event, without its message
        const errorLines = consoleError.mock.calls.map(call => call.arguments).filter(args => args.includes(handlerError));

        assert.equal(errorLines.length, 1);
        assert.equal(errorLines[0].includes('added'), true);
        assert.equal(errorLines[0].some(arg => arg?.group), false);
        assert.deepEqual(background.uncaught, []);
    });
});

describe('The name of an event says what its message carries', () => {
    test('One write, three names', async t => {
        const profile = launch(t, {storage: {local: {showArchivedGroups: true, fullPopupWidth: false}}});
        const Storage = await profile.addon.background().import('/js/storage.js');
        const messages = [];

        Storage.on(['changed', 'changed:keys', 'changed.showArchivedGroups', 'changed.fullPopupWidth'], message => messages.push(message));

        await Storage.set({showArchivedGroups: false, fullPopupWidth: true});
        await profile.settled();

        const showArchivedGroups = {key: 'showArchivedGroups', oldValue: true, newValue: false};
        const fullPopupWidth = {key: 'fullPopupWidth', oldValue: false, newValue: true};

        assert.deepEqual(messages, [
            {action: 'changed.showArchivedGroups', ...showArchivedGroups},
            {action: 'changed.fullPopupWidth', ...fullPopupWidth},
            {action: 'changed', changes: {showArchivedGroups, fullPopupWidth}},
            {action: 'changed:keys', keys: ['showArchivedGroups', 'fullPopupWidth']},
        ]);
    });

    test('The same names in the settings module', async t => {
        const profile = launch(t, {storage: {local: {version: MANIFEST.version, showArchivedGroups: true, fullPopupWidth: false}}});
        const background = profile.addon.background();
        const Settings = await background.import('/js/settings.js');
        const Storage = await background.import('/js/storage.js');
        const names = ['changed', 'changed:keys', 'changed.showArchivedGroups', 'changed.fullPopupWidth'];
        const messagesOfStorage = {};
        const messagesOfSettings = {};

        Storage.on(names, message => messagesOfStorage[message.action] = message);
        Settings.on(names, message => messagesOfSettings[message.action] = message);

        await Settings.save({showArchivedGroups: false, fullPopupWidth: true});
        await profile.settled();

        assert.deepEqual(Object.keys(messagesOfSettings).toSorted(), names.toSorted());
        assert.deepEqual(messagesOfSettings, messagesOfStorage);
    });
});

describe('The stages of a sync come as stage events of the cloud', () => {
    test('A successful sync', async t => {
        const {profile, stages, startSync} = await startAddonWithGist(t, GIST_TOKEN);

        const syncResult = await startSync();
        await profile.settled();

        assert.equal(syncResult.ok, true);

        for (const contextStages of [stages.background, stages.page]) {
            const withProgressOnce = contextStages.filter((stage, index) => stage !== 'progress.sync' || contextStages[index - 1] !== stage);

            assert.deepEqual(withProgressOnce, ['start.sync', 'progress.sync', 'success.sync', 'finish.sync']);
        }
    });

    test('A failed sync', async t => {
        const {profile, stages, startSync} = await startAddonWithGist(t, 'a-wrong-token');

        const syncResult = await startSync();
        await profile.settled();

        assert.equal(syncResult.ok, false);

        for (const contextStages of [stages.background, stages.page]) {
            assert.deepEqual(contextStages.filter(stage => stage !== 'progress.sync'), ['start.sync', 'fail.sync', 'finish.sync']);
        }
    });
});

describe('An updated event carries the id and the changed fields', () => {
    test('A plugin is told of a group update', async t => {
        const {profile, background, pluginMessages} = await startAddonWithPlugin(t);
        const Groups = await background.import('/js/groups.js');
        const addedGroup = await Groups.add(undefined, [], 'First');

        await Groups.update(addedGroup.id, {iconColor: 'red'});
        await profile.settled();

        const updatedGroups = pluginMessages.filter(message => message.action === 'group-updated').map(message => message.group);
        const {group: storedGroup} = await Groups.load(addedGroup.id);

        assert.equal(storedGroup.iconColor, 'red');
        assert.deepEqual(updatedGroups, [Groups.mapForExternalExtension(storedGroup)]);
        assert.notEqual(updatedGroups[0].iconUrl, Groups.getIconUrl(addedGroup));
    });

    test('The group is gone by the time it is read', async t => {
        const {profile, background, pluginMessages} = await startAddonWithPlugin(t);
        const Groups = await background.import('/js/groups.js');
        const {Errors} = await background.import('/js/logger.js');
        const addedGroup = await Groups.add(undefined, [], 'First');

        // the plugin is told of a group of the storage, and of the one that is gone it is not
        Groups.sendUpdated(addedGroup.id, {title: addedGroup.title});
        Groups.sendUpdated('the-id-of-a-group-that-is-gone', {title: 'Gone'});
        await profile.settled();

        assert.deepEqual(pluginMessages.filter(message => message.action === 'group-updated').map(message => message.group.id), [addedGroup.id]);
        assert.deepEqual(Errors.get(), []);
        assert.deepEqual(background.uncaught, []);
    });
});

describe('An event about a change goes out after the change is stored', () => {
    test('A handler reads the group it is told about', async t => {
        const {profile, background} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const addedGroup = await Groups.add(undefined, [], 'First');
        const titlesRead = [];

        Groups.on('updated', async ({groupId}) => {
            const {group} = await Groups.load(groupId);

            titlesRead.push(group.title);
        });

        await Groups.update(addedGroup.id, {title: 'Renamed'});
        await profile.settled();

        assert.deepEqual(titlesRead, ['Renamed']);
    });

    test('The containers of groups are put in order', async t => {
        const {profile, background} = await startAddon(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const Constants = await background.import('/js/constants.js');
        const Containers = await background.import('/js/containers.js');
        const Groups = await background.import('/js/groups.js');
        const [cookieStoreId] = Object.keys(Containers.query());
        const addedGroup = await Groups.add(undefined, [], 'First');
        const updates = [];

        await Groups.update(addedGroup.id, {newTabContainer: cookieStoreId, catchTabContainers: [cookieStoreId]});

        Groups.on('updated', async ({groupId, changeInfo}) => {
            const {group} = await Groups.load(groupId);

            updates.push({groupId, changeInfo, readContainers: [group.newTabContainer, group.catchTabContainers]});
        });

        await background.browser.contextualIdentities.remove(cookieStoreId);
        await profile.settled();

        assert.deepEqual(updates, [{
            groupId: addedGroup.id,
            changeInfo: {newTabContainer: Constants.DEFAULT_COOKIE_STORE_ID, catchTabContainers: [], excludeContainersForReOpen: []},
            readContainers: [Constants.DEFAULT_COOKIE_STORE_ID, []],
        }]);
    });
});

describe('A subscription refuses wrong arguments', () => {
    test('A storage subscription with a mistyped pref', async t => {
        const Storage = await launch(t).addon.background().import('/js/storage.js');
        const handler = () => {};

        assert.throws(() => Storage.on('changed.hotkeys', handler, {skipEquals: true}), /skipEquals/);
        assert.equal(Storage.off(handler), 0);
    });

    test('A settings subscription with skipEqual', async t => {
        const Settings = await launch(t).addon.background().import('/js/settings.js');
        const handler = () => {};

        assert.throws(() => Settings.on('changed.hotkeys', handler, {skipEqual: false}), /skipEqual/);
        assert.equal(Settings.off(handler), 0);
    });

    test('A settings subscription with an unknown event name', async t => {
        const Settings = await launch(t).addon.background().import('/js/settings.js');
        const handler = () => {};

        assert.throws(() => Settings.on('changed.groups', handler), /changed\.groups/);
        assert.throws(() => Settings.on('changed.hotkey', handler), /changed\.hotkey/);
        assert.throws(() => Settings.on('added.hotkeys', handler), /added\.hotkeys/);
        assert.equal(Settings.off(handler), 0);
    });

    test('A handler that is not a function', async t => {
        const background = launch(t).addon.background();
        const Storage = await background.import('/js/storage.js');

        assert.throws(() => Storage.on('changed.hotkeys', undefined), TypeError);

        // nothing is subscribed: there is no handler to take off. The storage is asked before groups.js is loaded:
        // with it comes settings.js, a subscriber of the storage itself
        assert.equal(Storage.off(), 0);

        const Groups = await background.import('/js/groups.js');

        assert.throws(() => Groups.on('updated', {}), TypeError);
        assert.equal(Groups.off(), 0);
    });

    test("Groups.on('updated', handler, {skipEqual: true}) throws and subscribes nothing: a channel declares no prefs of a subscription", async t => {
        const Groups = await launch(t).addon.background().import('/js/groups.js');
        const handler = () => {};

        assert.throws(() => Groups.on('updated', handler, {skipEqual: true}), /skipEqual/);
        assert.equal(Groups.off(handler), 0);
    });

    test("createEmitter({actions: ['changed']}): on('changed', handler) subscribes, on('change', handler) and on('*', handler) throw and subscribe nothing", async t => {
        const {createEmitter} = await launch(t).addon.background().import('/js/channel-utils.js');
        const emitter = createEmitter({actions: ['changed']});
        const messages = [];
        const refusedHandler = message => messages.push(['refused', message]);

        assert.throws(() => emitter.on('change', refusedHandler), /change/);
        assert.throws(() => emitter.on('*', refusedHandler), /\*/);
        assert.throws(() => emitter.on(['changed', 'change'], refusedHandler), /change/);

        emitter.on('changed', message => messages.push(['subscribed', message]));
        emitter.dispatch({action: 'changed', value: 1});

        assert.deepEqual(messages, [['subscribed', {action: 'changed', value: 1}]]);
    });
});
