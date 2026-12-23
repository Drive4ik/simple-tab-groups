// The spec `storage`: what a read gives, what the event of a write of a key says, and how a subscriber asks for real
// changes only. A test is named by its scenario; the scenario with the table has a test per row of the table. The last
// test stands on no scenario: it checks who calls `unsubscribe`.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';

// the background with storage.js over a storage that holds `stored`
async function openStorage(t, stored = {}) {
    const profile = launch(t, {storage: {local: stored}});
    const background = profile.addon.background();
    const Storage = await background.import('/js/storage.js');
    const {DEFAULT_OPTIONS} = await background.import('/js/constants.js');

    return {profile, background, Storage, DEFAULT_OPTIONS};
}

// two subscribers of the same events, one without skipEqual and one with it; gives what each of them got
function subscribe(Storage, actions) {
    const got = {withoutSkipEqual: [], withSkipEqual: []};

    Storage.on(actions, message => got.withoutSkipEqual.push(message));
    Storage.on(actions, message => got.withSkipEqual.push(message), {skipEqual: true});

    return got;
}

const keysOf = messages => messages.map(message => message.key);

describe('A read gives only what the storage holds', () => {
    test('A key the storage holds', async t => {
        const {Storage} = await openStorage(t, {testKey: true});

        assert.deepEqual(await Storage.get('testKey'), {testKey: true});
    });

    test('A key the storage does not hold', async t => {
        const {Storage} = await openStorage(t);

        assert.deepEqual(await Storage.get('showArchivedGroups'), {});
    });

    test('Several keys, one of them absent', async t => {
        const {Storage} = await openStorage(t, {fullPopupWidth: true});

        assert.deepEqual(await Storage.get(['fullPopupWidth', 'showArchivedGroups']), {fullPopupWidth: true});
    });

    test('The whole storage', async t => {
        const {Storage} = await openStorage(t, {version: '6.0', testKey: true});

        assert.deepEqual(await Storage.get(), {version: '6.0', testKey: true});
    });

    test('A default of the caller for a key that is not data', async t => {
        const {Storage} = await openStorage(t);

        assert.deepEqual(await Storage.get({tabsToRestore: []}), {tabsToRestore: []});
    });

    test('A default for a key of the data', async t => {
        const {profile, Storage} = await openStorage(t);
        const readsBefore = profile.calls('storage.local.get').length;

        // the debug mode the logger turns on for an error prints the error and the lines after it, which the test does not show
        for (const level of ['error', 'info', 'log']) {
            t.mock.method(console, level, () => {});
        }

        for (const key of ['showArchivedGroups', 'groups', 'version']) {
            await assert.rejects(Storage.get({[key]: null}), new RegExp(key));
        }

        assert.equal(profile.calls('storage.local.get').length, readsBefore);
    });
});

describe('A storage key reports the kind of its change', () => {
    test('The first write of a key', async t => {
        const {profile, Storage} = await openStorage(t);
        const added = subscribe(Storage, 'added.testKey');
        const others = subscribe(Storage, ['changed.testKey', 'removed.testKey']);

        await Storage.set({testKey: true});
        await profile.settled();

        const message = {action: 'added.testKey', key: 'testKey', newValue: true};

        // the key had no value: its first write is a change for the subscriber with skipEqual too
        assert.deepEqual(added, {withoutSkipEqual: [message], withSkipEqual: [message]});
        assert.deepEqual(others, {withoutSkipEqual: [], withSkipEqual: []});
    });

    test('The same scalar written again', async t => {
        const {profile, Storage} = await openStorage(t, {testKey: true});
        const everything = subscribe(Storage, '*');

        await Storage.set({testKey: true});
        await profile.settled();

        assert.deepEqual(everything, {withoutSkipEqual: [], withSkipEqual: []});
    });

    test('A scalar changed', async t => {
        const {profile, Storage} = await openStorage(t, {testKey: true});
        const changed = subscribe(Storage, 'changed.testKey');

        await Storage.set({testKey: false});
        await profile.settled();

        assert.deepEqual(changed.withoutSkipEqual, [{action: 'changed.testKey', key: 'testKey', oldValue: true, newValue: false}]);
    });

    test('A key removed', async t => {
        const {profile, Storage} = await openStorage(t, {testKey: false});
        const removed = subscribe(Storage, 'removed.testKey');
        const changed = subscribe(Storage, 'changed.testKey');

        await Storage.remove('testKey');
        await profile.settled();

        const message = {action: 'removed.testKey', key: 'testKey', oldValue: false};

        // the key has no value after it: its removal is a change for the subscriber with skipEqual too
        assert.deepEqual(removed, {withoutSkipEqual: [message], withSkipEqual: [message]});
        assert.deepEqual(changed, {withoutSkipEqual: [], withSkipEqual: []});
    });

    test('A removal of an absent key', async t => {
        const {profile, Storage} = await openStorage(t);
        const everything = subscribe(Storage, '*');

        await Storage.remove('testKey');
        await profile.settled();

        assert.deepEqual(everything, {withoutSkipEqual: [], withSkipEqual: []});
    });

    test('An object written again with the same content', async t => {
        const groups = [{id: 'group1', title: 'First', isArchive: false, tabs: []}];
        const {profile, Storage} = await openStorage(t, {groups});
        const changed = subscribe(Storage, 'changed.groups');

        await Storage.set({groups: structuredClone(groups)});
        await profile.settled();

        assert.deepEqual(changed.withoutSkipEqual, [{action: 'changed.groups', key: 'groups', oldValue: groups, newValue: groups}]);
    });
});

describe('A skip-equal subscriber gets only real changes', () => {
    // a key of these rows is written with the value of a new install and with another one: a change either way

    test('Every event without skipEqual and with it: `added.<key>` with a scalar', async t => {
        const {profile, Storage, DEFAULT_OPTIONS} = await openStorage(t);
        const added = subscribe(Storage, ['added.showArchivedGroups', 'added.fullPopupWidth']);

        await Storage.set({showArchivedGroups: DEFAULT_OPTIONS.showArchivedGroups, fullPopupWidth: !DEFAULT_OPTIONS.fullPopupWidth});
        await profile.settled();

        assert.deepEqual(keysOf(added.withoutSkipEqual), ['showArchivedGroups', 'fullPopupWidth']);
        assert.deepEqual(keysOf(added.withSkipEqual), ['showArchivedGroups', 'fullPopupWidth']);
    });

    test('Every event without skipEqual and with it: `added.<key>` with an object or an array', async t => {
        const {profile, Storage, DEFAULT_OPTIONS} = await openStorage(t);
        const added = subscribe(Storage, ['added.hotkeys', 'added.contextMenuTab']);

        await Storage.set({hotkeys: structuredClone(DEFAULT_OPTIONS.hotkeys), contextMenuTab: []});
        await profile.settled();

        assert.deepEqual(keysOf(added.withoutSkipEqual), ['hotkeys', 'contextMenuTab']);
        assert.deepEqual(keysOf(added.withSkipEqual), ['hotkeys', 'contextMenuTab']);
    });

    test('Every event without skipEqual and with it: `changed.<key>` with a scalar', async t => {
        const {profile, Storage} = await openStorage(t, {testKey: 1, otherKey: 1});
        const changed = subscribe(Storage, ['changed.testKey', 'changed.otherKey']);

        await Storage.set({testKey: 1, otherKey: 2});
        await profile.settled();

        assert.deepEqual(keysOf(changed.withoutSkipEqual), ['otherKey']);
        assert.deepEqual(keysOf(changed.withSkipEqual), ['otherKey']);
    });

    test('Every event without skipEqual and with it: `changed.<key>` with an object or an array', async t => {
        const {profile, Storage} = await openStorage(t, {testKey: {a: 1}, otherKey: [1]});
        const changed = subscribe(Storage, ['changed.testKey', 'changed.otherKey']);

        await Storage.set({testKey: {a: 1}, otherKey: [2]});
        await profile.settled();

        assert.deepEqual(keysOf(changed.withoutSkipEqual), ['testKey', 'otherKey']);
        assert.deepEqual(keysOf(changed.withSkipEqual), ['otherKey']);
    });

    test('Every event without skipEqual and with it: `removed.<key>` with a scalar', async t => {
        const {profile, Storage, DEFAULT_OPTIONS} = await openStorage(t);
        const removed = subscribe(Storage, ['removed.showArchivedGroups', 'removed.fullPopupWidth']);

        await Storage.set({showArchivedGroups: DEFAULT_OPTIONS.showArchivedGroups, fullPopupWidth: !DEFAULT_OPTIONS.fullPopupWidth});
        await Storage.remove(['showArchivedGroups', 'fullPopupWidth']);
        await profile.settled();

        assert.deepEqual(keysOf(removed.withoutSkipEqual), ['showArchivedGroups', 'fullPopupWidth']);
        assert.deepEqual(keysOf(removed.withSkipEqual), ['showArchivedGroups', 'fullPopupWidth']);
    });

    test('Every event without skipEqual and with it: `removed.<key>` with an object or an array', async t => {
        const {profile, Storage, DEFAULT_OPTIONS} = await openStorage(t);
        const removed = subscribe(Storage, ['removed.hotkeys', 'removed.contextMenuTab']);

        await Storage.set({hotkeys: structuredClone(DEFAULT_OPTIONS.hotkeys), contextMenuTab: []});
        await Storage.remove(['hotkeys', 'contextMenuTab']);
        await profile.settled();

        assert.deepEqual(keysOf(removed.withoutSkipEqual), ['hotkeys', 'contextMenuTab']);
        assert.deepEqual(keysOf(removed.withSkipEqual), ['hotkeys', 'contextMenuTab']);
    });

    // three writes for the two rows of the batch events: keys of every kind, with a real change and without one
    async function writeEveryKind(profile, Storage, DEFAULT_OPTIONS) {
        // changed keys - a scalar and an object as they were, another scalar; added keys - one with the value of a new install, one with another value
        await Storage.set({
            sameScalar: 1,
            sameObject: {a: 1},
            otherScalar: 2,
            showArchivedGroups: DEFAULT_OPTIONS.showArchivedGroups,
            fullPopupWidth: !DEFAULT_OPTIONS.fullPopupWidth,
        });
        await profile.settled();

        // removed keys - the same two
        await Storage.remove(['showArchivedGroups', 'fullPopupWidth']);
        await profile.settled();

        // a write with no real change
        await Storage.set({sameObject: {a: 1}});
        await profile.settled();
    }

    test('Every event without skipEqual and with it: `changed` with the changes', async t => {
        const {profile, Storage, DEFAULT_OPTIONS} = await openStorage(t, {sameScalar: 1, sameObject: {a: 1}, otherScalar: 1});
        const changed = subscribe(Storage, 'changed');

        await writeEveryKind(profile, Storage, DEFAULT_OPTIONS);

        const sameObject = {key: 'sameObject', oldValue: {a: 1}, newValue: {a: 1}};
        const otherScalar = {key: 'otherScalar', oldValue: 1, newValue: 2};
        const freshValue = DEFAULT_OPTIONS.showArchivedGroups;
        const otherValue = !DEFAULT_OPTIONS.fullPopupWidth;
        const added = {showArchivedGroups: {key: 'showArchivedGroups', newValue: freshValue}, fullPopupWidth: {key: 'fullPopupWidth', newValue: otherValue}};
        const removed = {showArchivedGroups: {key: 'showArchivedGroups', oldValue: freshValue}, fullPopupWidth: {key: 'fullPopupWidth', oldValue: otherValue}};

        // a change of a key has only the sides the browser gave: an added key no old value, a removed key no new one
        assert.deepEqual(changed.withoutSkipEqual, [
            {action: 'changed', changes: {sameObject, otherScalar, ...added}},
            {action: 'changed', changes: removed},
            {action: 'changed', changes: {sameObject}},
        ]);
        assert.deepEqual(changed.withSkipEqual, [
            {action: 'changed', changes: {otherScalar, ...added}},
            {action: 'changed', changes: removed},
        ]);
    });

    test('Every event without skipEqual and with it: `changed:keys` with the names of the keys', async t => {
        const {profile, Storage, DEFAULT_OPTIONS} = await openStorage(t, {sameScalar: 1, sameObject: {a: 1}, otherScalar: 1});
        const changedKeys = subscribe(Storage, 'changed:keys');

        await writeEveryKind(profile, Storage, DEFAULT_OPTIONS);

        assert.deepEqual(changedKeys.withoutSkipEqual, [
            {action: 'changed:keys', keys: ['sameObject', 'otherScalar', 'showArchivedGroups', 'fullPopupWidth']},
            {action: 'changed:keys', keys: ['showArchivedGroups', 'fullPopupWidth']},
            {action: 'changed:keys', keys: ['sameObject']},
        ]);
        assert.deepEqual(changedKeys.withSkipEqual, [
            {action: 'changed:keys', keys: ['otherScalar', 'showArchivedGroups', 'fullPopupWidth']},
            {action: 'changed:keys', keys: ['showArchivedGroups', 'fullPopupWidth']},
        ]);
    });

    test('An object written again with the same content is skipped', async t => {
        const hotkeys = [{value: 'Ctrl+1', action: 'load-next-group'}, {value: 'Ctrl+2', action: 'load-prev-group'}];
        const {profile, Storage} = await openStorage(t, {hotkeys});
        const changed = subscribe(Storage, 'changed.hotkeys');

        await Storage.set({hotkeys: structuredClone(hotkeys)});
        await profile.settled();

        assert.deepEqual(changed.withSkipEqual, []);
    });

    test('An object written again with its keys in another order is skipped', async t => {
        const hotkeys = [{value: 'Ctrl+1', action: 'load-next-group'}, {value: 'Ctrl+2', action: 'load-prev-group'}];
        const {profile, Storage} = await openStorage(t, {hotkeys});
        const changed = subscribe(Storage, 'changed.hotkeys');

        await Storage.set({hotkeys: hotkeys.map(({value, action}) => ({action, value}))});
        await profile.settled();

        assert.deepEqual(changed.withSkipEqual, []);
    });

    test('An object with another content', async t => {
        const hotkeys = [{value: 'Ctrl+1', action: 'load-next-group'}, {value: 'Ctrl+2', action: 'load-prev-group'}];
        const newHotkeys = [hotkeys[0], {value: 'Ctrl+3', action: 'load-prev-group'}];
        const {profile, Storage} = await openStorage(t, {hotkeys});
        const changed = subscribe(Storage, 'changed.hotkeys');

        await Storage.set({hotkeys: newHotkeys});
        await profile.settled();

        assert.deepEqual(changed.withSkipEqual, [{action: 'changed.hotkeys', key: 'hotkeys', oldValue: hotkeys, newValue: newHotkeys}]);
    });

    test('The first write of a key for a skip-equal subscriber', async t => {
        const {profile, Storage, DEFAULT_OPTIONS} = await openStorage(t);
        const added = subscribe(Storage, 'added.showArchivedGroups');

        assert.equal(DEFAULT_OPTIONS.showArchivedGroups, true); // the value a new install starts with

        await Storage.set({showArchivedGroups: true});
        await profile.settled();

        assert.deepEqual(added.withSkipEqual, [{action: 'added.showArchivedGroups', key: 'showArchivedGroups', newValue: true}]);
    });

    test('A removal of a key for a skip-equal subscriber', async t => {
        const {profile, Storage} = await openStorage(t, {showArchivedGroups: true});
        const removed = subscribe(Storage, 'removed.showArchivedGroups');

        await Storage.remove('showArchivedGroups');
        await profile.settled();

        assert.deepEqual(removed.withSkipEqual, [{action: 'removed.showArchivedGroups', key: 'showArchivedGroups', oldValue: true}]);
    });
});

describe('Batch events carry the keys of one write', () => {
    const hotkeys = [{value: 'Ctrl+1', action: 'load-next-group'}];

    test('One write of two keys, one of them unchanged', async t => {
        const {profile, Storage} = await openStorage(t, {hotkeys, showArchivedGroups: true});
        const changedKeys = subscribe(Storage, 'changed:keys');
        const changed = subscribe(Storage, 'changed');

        await Storage.set({hotkeys: structuredClone(hotkeys), showArchivedGroups: false});
        await profile.settled();

        assert.deepEqual(changedKeys.withoutSkipEqual, [{action: 'changed:keys', keys: ['hotkeys', 'showArchivedGroups']}]);
        assert.deepEqual(changedKeys.withSkipEqual, [{action: 'changed:keys', keys: ['showArchivedGroups']}]);
        assert.deepEqual(changed.withSkipEqual, [{
            action: 'changed',
            changes: {showArchivedGroups: {key: 'showArchivedGroups', oldValue: true, newValue: false}},
        }]);
    });

    test('A write with no real change', async t => {
        const {profile, Storage} = await openStorage(t, {hotkeys});
        const batch = subscribe(Storage, ['changed', 'changed:keys']);

        await Storage.set({hotkeys: structuredClone(hotkeys)});
        await profile.settled();

        assert.deepEqual(batch.withoutSkipEqual, [
            {action: 'changed', changes: {hotkeys: {key: 'hotkeys', oldValue: hotkeys, newValue: hotkeys}}},
            {action: 'changed:keys', keys: ['hotkeys']},
        ]);
        assert.deepEqual(batch.withSkipEqual, []);
    });

    test('A write of only the same scalars', async t => {
        const {profile, Storage} = await openStorage(t, {showArchivedGroups: true});
        const batch = subscribe(Storage, ['changed', 'changed:keys']);

        await Storage.set({showArchivedGroups: true});
        await profile.settled();

        assert.deepEqual(batch, {withoutSkipEqual: [], withSkipEqual: []});
    });
});

describe('A context can stop hearing the storage', () => {
    // the background and a page, each with its own storage.js. A prop of the test: the background takes the port of the
    // page, as background.js does - the logger of a page writes its lines through its port
    async function openStorageInTwoContexts(t) {
        const {profile, background, Storage} = await openStorage(t);
        const Messages = await background.import('/js/messages.js');

        background.browser.runtime.onConnect.addListener(Messages.createListenerOnConnectedBackground(() => {}));

        const PageStorage = await profile.addon.open('/options/options.html').import('/js/storage.js');

        return {profile, Storage, PageStorage};
    }

    test('A write after the context unsubscribed', async t => {
        const {profile, Storage, PageStorage} = await openStorageInTwoContexts(t);
        const inBackground = subscribe(Storage, '*');
        const onPage = subscribe(PageStorage, 'added.testKey');

        Storage.unsubscribe();
        await PageStorage.set({testKey: true});
        await profile.settled();

        assert.deepEqual(inBackground, {withoutSkipEqual: [], withSkipEqual: []});
        assert.deepEqual(onPage.withoutSkipEqual, [{action: 'added.testKey', key: 'testKey', newValue: true}]);
    });

    test('Reads and writes go on', async t => {
        const {profile, Storage} = await openStorage(t);

        Storage.unsubscribe();
        await Storage.set({testKey: true});
        await profile.settled();

        assert.deepEqual(await Storage.get(), {testKey: true});
    });

    test('A context unsubscribes twice', async t => {
        const {Storage} = await openStorage(t);

        Storage.unsubscribe();

        assert.doesNotThrow(() => Storage.unsubscribe());
    });

    test('The data is cleared after the contexts unsubscribed', async t => {
        const {profile, Storage, PageStorage} = await openStorageInTwoContexts(t);

        await Storage.set({testKey: true, showArchivedGroups: false});
        await profile.settled();

        const inBackground = subscribe(Storage, '*');
        const onPage = subscribe(PageStorage, '*');

        Storage.unsubscribe();
        PageStorage.unsubscribe();
        await Storage.clear();
        await profile.settled();

        assert.deepEqual(await Storage.get(), {});
        assert.deepEqual([inBackground, onPage], [{withoutSkipEqual: [], withSkipEqual: []}, {withoutSkipEqual: [], withSkipEqual: []}]);
    });

    for (const [flow, method, ...args] of [
        ['the clearing of the add-on', 'BG.clearAddon'],
        ['the restore of a backup', 'BG.restoreBackup', {groups: [], colorScheme: 'dark'}, false],
    ]) {
        test(`${flow}: the background hears nothing of what it does to the storage`, async t => {
            const profile = launch(t, {storage: {local: await loadFreshData(t)}});
            const page = profile.addon.open('/options/options.html'); // before the start: the add-on meets its tab as it reads the tabs
            const background = profile.addon.background();

            await background.import('/background.js');
            await profile.settled();

            const storedBefore = profile.snapshot().storage.local;
            const inBackground = subscribe(await background.import('/js/storage.js'), '*');
            const {sendMessageModule} = (await page.import('/js/messages.js')).connectToBackground('storage.test', []);

            sendMessageModule(method, ...args); // no answer comes: the add-on reloads
            await profile.settled();

            assert.notDeepEqual(profile.snapshot().storage.local, storedBefore);
            assert.deepEqual(inBackground, {withoutSkipEqual: [], withSkipEqual: []});
        });
    }
});
