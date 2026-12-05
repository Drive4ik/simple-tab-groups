// The states of the migration in the three places of the data - the storage, a backup file, the gist - on entries of the
// test that stand for the majors to come (migration-entries-prop.js): what becomes of a setting and of a key of a group
// an entry brings in, renames, reshapes or retires, in data of every format before the entries. The start, the restore
// and the sync run whole, with the entries of the test in place of the entries of the add-on.
//
// What a test expects follows from the rule (docs/DESIGN-DATA.md §4), not from the code: the storage gets the value of
// the entry for a key it lacked; foreign data, a file and the gist, changes locally only what it held; what it did not
// hold stays as it is locally, and with the clearing takes the value of a new install.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';
import {serveGithubGist} from './github-gist-prop.js';
import {OLD_FORMATS, createEntries, installEntries, toOldFormat, loadNewGroup} from './migration-entries-prop.js';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const ADDON_MAJOR = Number.parseInt(MANIFEST.version, 10);

const OPTIONS_PAGE = '/options/options.html';
const GIST_TOKEN = 'the-token-of-the-gist';

// The values of the keys of the made-up history, in the format of the add-on. A key has a value of its own for each
// side, where the kind of the value has that many: a value tells where it was taken from.

// what the user has locally
const LOCAL_SETTINGS = Object.freeze({
    closePopupAfterChangeGroup: true,
    colorScheme: 'light',
    defaultBookmarksParent: 'unfiled_____',
    contextMenuGroup: ['rename'],
    contextMenuTab: ['remove'],
    closePopupAfterSelectTab: false,
    openGroupAfterChange: false,
    fullPopupWidth: false,
});

// what the data of an older format holds: the storage before the update, a backup file, the gist of another device
const HELD_SETTINGS = Object.freeze({
    closePopupAfterChangeGroup: false,
    colorScheme: 'auto',
    defaultBookmarksParent: 'mobile______',
    contextMenuGroup: ['archive', 'unload'],
    contextMenuTab: ['discard'],
    closePopupAfterSelectTab: true,
    openGroupAfterChange: true,
    fullPopupWidth: true,
});

// what the entries give the storage for a key it lacks, as the format of the add-on keeps it
const ENTRY_SETTINGS = Object.freeze({
    colorScheme: 'dark',
    defaultBookmarksParent: 'menu________',
    contextMenuGroup: ['sort-asc', 'sort-desc'],
    contextMenuTab: ['reload'],
    fullPopupWidth: true,
});

const LOCAL_GROUP_PROPS = Object.freeze({iconViewType: 'squares', isSticky: true, prependTitleToWindow: false, muteTabsWhenGroupCloseAndRestoreWhenOpen: false});
const HELD_GROUP_PROPS = Object.freeze({iconViewType: 'old-tab-groups', isSticky: false, prependTitleToWindow: true, muteTabsWhenGroupCloseAndRestoreWhenOpen: true});
const ENTRY_GROUP_PROPS = Object.freeze({iconViewType: 'circle', isSticky: false});

// the default group holds only the keys the user changed for new groups
const LOCAL_DEFAULT_GROUP = Object.freeze({iconViewType: 'title', isSticky: true, muteTabsWhenGroupCloseAndRestoreWhenOpen: true});
const HELD_DEFAULT_GROUP = Object.freeze({prependTitleToWindow: true});

const HISTORY_SETTINGS = Object.keys(LOCAL_SETTINGS);
const HISTORY_GROUP_KEYS = Object.keys(LOCAL_GROUP_PROPS);

// what the data of each format of the test does not hold under any name: the keys later entries bring in.
// `fullPopupWidth` is among them in every format: what the formats up to 4.0 kept under that name is another setting, a
// width in pixels, which "5" retired
const SETTINGS_NOT_HELD = Object.freeze({
    '3.0': ['colorScheme', 'defaultBookmarksParent', 'contextMenuGroup', 'contextMenuTab', 'fullPopupWidth'],
    '4.0': ['contextMenuTab', 'fullPopupWidth'],
    '5.0': ['contextMenuTab', 'fullPopupWidth'],
});

const GROUP_KEYS_NOT_HELD = Object.freeze({
    '3.0': ['iconViewType', 'isSticky'],
    '4.0': ['iconViewType'],
    '5.0': ['iconViewType'],
});

// the names the formats of the test kept and the format of the add-on has not
const RETIRED_KEYS = ['legacyOption', 'closePopupAfterSelect', 'bookmarksParent'];
const RETIRED_GROUP_KEYS = ['legacyGroupKey', 'prependTitle', 'sticky'];

const pick = (object, keys) => Object.fromEntries(keys.filter(key => Object.hasOwn(object, key)).map(key => [key, object[key]]));
const without = (keys, absentKeys) => keys.filter(key => !absentKeys.includes(key)).toSorted();
const heldKeysOf = (object, keys) => keys.filter(key => Object.hasOwn(object, key));

// the settings of the history by where each comes from: a key the data of `version` held - from `held`, a key it did
// not hold - from `notHeld`
function settingsBySource(version, held, notHeld) {
    return Object.fromEntries(HISTORY_SETTINGS.map(key => [key, (SETTINGS_NOT_HELD[version].includes(key) ? notHeld : held)[key]]));
}

// the same for the keys of a group
function groupPropsBySource(version, held, notHeld) {
    return Object.fromEntries(HISTORY_GROUP_KEYS.map(key => [key, (GROUP_KEYS_NOT_HELD[version].includes(key) ? notHeld : held)[key]]));
}

// the add-on works once its start has finished: the mark the background keeps of it (docs/DESIGN-SETTINGS.md §8)
const isAddonWorking = profile => profile.addon.localStorage['Background/inited'] === 'true';

// the debug mode the logger turns on for an error prints the error and the lines after it, which the test does not show
function muteConsole(t) {
    for (const level of ['error', 'info', 'log']) {
        t.mock.method(console, level, () => {});
    }
}

// the background of the add-on with the entries of the test in place of its own, loaded and through with its start
async function startBackground(profile, entriesOptions) {
    const background = profile.addon.background();

    await installEntries(background, entriesOptions);
    await background.import('/background.js');
    await profile.settled();

    return background;
}

describe('The entries of the test in `migrate`', () => {
    // `migrate` with the entries of the test, in a background that has not started, and data of the format of the
    // add-on with what an older format held: one group, a default group and the settings of the history
    async function loadMigration(t) {
        const background = launch(t).addon.background();
        const {default: migrate, createFreshData} = await background.import('/js/migration.js');
        const {DATA_PLACE} = await background.import('/js/constants.js');

        const currentData = {
            ...createFreshData(),
            ...structuredClone(HELD_SETTINGS),
            defaultGroupProps: structuredClone(HELD_DEFAULT_GROUP),
            groups: [await loadNewGroup(t, 'Group', HELD_GROUP_PROPS)],
        };

        return {
            migrate: (data, place) => migrate(data, place, createEntries(DATA_PLACE)),
            currentData,
            DATA_PLACE,
        };
    }

    const FOREIGN_PLACES = [['a backup file', 'FILE'], ['the cloud', 'CLOUD']];
    const ALL_PLACES = [['the storage', 'STORAGE'], ...FOREIGN_PLACES];

    for (const version of OLD_FORMATS) {
        test(`a backup file and the cloud of the format ${version} leave \`migrate\` the same`, async t => {
            const {migrate, currentData, DATA_PLACE} = await loadMigration(t);

            const file = await migrate(toOldFormat(currentData, version), DATA_PLACE.FILE);
            const cloud = await migrate(toOldFormat(currentData, version), DATA_PLACE.CLOUD);

            assert.deepEqual(file.data, cloud.data);
        });

        for (const [placeName, place] of FOREIGN_PLACES) {
            test(`${placeName} of the format ${version}: after \`migrate\` it holds what it held, in the names of the format of the add-on, and no key more`, async t => {
                const {migrate, currentData, DATA_PLACE} = await loadMigration(t);
                const [currentGroup] = currentData.groups;

                const {data, migrated, error} = await migrate(toOldFormat(currentData, version), DATA_PLACE[place]);
                const [group] = data.groups;

                assert.deepEqual([migrated, error, data.version], [true, null, MANIFEST.version]);
                assert.deepEqual(Object.keys(data).toSorted(), without(Object.keys(currentData), SETTINGS_NOT_HELD[version]));
                assert.deepEqual(pick(data, HISTORY_SETTINGS), pick(HELD_SETTINGS, without(HISTORY_SETTINGS, SETTINGS_NOT_HELD[version])));
                assert.deepEqual(Object.keys(group).toSorted(), without(Object.keys(currentGroup), GROUP_KEYS_NOT_HELD[version]));
                assert.deepEqual(pick(group, HISTORY_GROUP_KEYS), pick(HELD_GROUP_PROPS, without(HISTORY_GROUP_KEYS, GROUP_KEYS_NOT_HELD[version])));
                assert.deepEqual(data.defaultGroupProps, HELD_DEFAULT_GROUP);
            });
        }
    }

    // the keys the storage held before the entries and holds no more after them
    const KEYS_TO_REMOVE = {
        '3.0': ['closePopupAfterSelect', 'legacyOption'],
        '4.0': ['bookmarksParent', 'closePopupAfterSelect', 'legacyOption'],
        '5.0': ['bookmarksParent'],
    };

    for (const version of OLD_FORMATS) {
        test(`the storage of the format ${version}: after \`migrate\` it holds every key of the format of the add-on, a key it lacked with the value of the entry`, async t => {
            const {migrate, currentData, DATA_PLACE} = await loadMigration(t);
            const [currentGroup] = currentData.groups;

            const {data, migrated, keysToRemove} = await migrate(toOldFormat(currentData, version), DATA_PLACE.STORAGE);
            const [group] = data.groups;

            assert.deepEqual([migrated, data.version], [true, MANIFEST.version]);
            assert.deepEqual(Object.keys(data).toSorted(), Object.keys(currentData).toSorted());
            assert.deepEqual(pick(data, HISTORY_SETTINGS), settingsBySource(version, HELD_SETTINGS, ENTRY_SETTINGS));
            assert.deepEqual(Object.keys(group).toSorted(), Object.keys(currentGroup).toSorted());
            assert.deepEqual(pick(group, HISTORY_GROUP_KEYS), groupPropsBySource(version, HELD_GROUP_PROPS, ENTRY_GROUP_PROPS));
            // the default group is given no key: it holds what the user changed
            assert.deepEqual(data.defaultGroupProps, HELD_DEFAULT_GROUP);
            assert.deepEqual(keysToRemove.toSorted(), KEYS_TO_REMOVE[version]);
        });
    }

    for (const [placeName, place] of ALL_PLACES) {
        test(`${placeName} of the format of the add-on: no entry runs, the data is as it was`, async t => {
            const {migrate, currentData, DATA_PLACE} = await loadMigration(t);

            const {data, migrated, error} = await migrate(structuredClone(currentData), DATA_PLACE[place]);

            assert.deepEqual([migrated, error], [false, null]);
            assert.deepEqual(data, currentData);
        });

        test(`${placeName} newer than the add-on: no entry runs, and the answer asks to update the add-on`, async t => {
            const {migrate, currentData, DATA_PLACE} = await loadMigration(t);
            const newerData = {...toOldFormat(currentData, '3.0'), version: `${ADDON_MAJOR + 1}.0`};

            const {data, migrated, error} = await migrate(structuredClone(newerData), DATA_PLACE[place]);

            assert.deepEqual([migrated, error], [false, 'updateAddonToLatestVersion']);
            assert.deepEqual(data, newerData);
        });
    }

    for (const [placeName, place, error] of [['a backup file', 'FILE', 'invalidBackupFile'], ['the cloud', 'CLOUD', 'githubInvalidGistContent']]) {
        test(`${placeName} of an older format without \`version\`: no entry runs, and the answer is the error of its place`, async t => {
            const {migrate, currentData, DATA_PLACE} = await loadMigration(t);
            const {version, ...dataWithoutVersion} = toOldFormat(currentData, '3.0');

            const result = await migrate(structuredClone(dataWithoutVersion), DATA_PLACE[place]);

            assert.deepEqual([result.migrated, result.error], [false, error]);
            assert.deepEqual(result.data, dataWithoutVersion);
        });
    }
});

describe('The start on a storage of an older format', () => {
    // the data of the storage in the format of the add-on: what the user had, one group and a default group
    async function createCurrentData(t) {
        return {
            ...await loadFreshData(t),
            ...structuredClone(HELD_SETTINGS),
            defaultGroupProps: structuredClone(HELD_DEFAULT_GROUP),
            groups: [await loadNewGroup(t, 'Group', HELD_GROUP_PROPS)],
        };
    }

    // the add-on after its start on a storage that holds `stored`
    async function startOn(t, stored, entriesOptions) {
        const profile = launch(t, {storage: {local: stored}});

        return {profile, background: await startBackground(profile, entriesOptions)};
    }

    // the storage after the start on the data of `version`: every key of the format of the add-on and no other, the
    // values of the user kept, the keys the data lacked with the values of the entries
    async function assertMigrated(t, profile, version) {
        const stored = profile.snapshot().storage.local;
        const [group] = stored.groups;

        assert.equal(isAddonWorking(profile), true);
        assert.deepEqual(Object.keys(stored).toSorted(), Object.keys(await loadFreshData(t)).toSorted());
        assert.equal(stored.version, MANIFEST.version);
        assert.deepEqual(pick(stored, HISTORY_SETTINGS), settingsBySource(version, HELD_SETTINGS, ENTRY_SETTINGS));
        assert.deepEqual(Object.keys(group).toSorted(), Object.keys(await loadNewGroup(t, 'Group')).toSorted());
        assert.deepEqual(pick(group, HISTORY_GROUP_KEYS), groupPropsBySource(version, HELD_GROUP_PROPS, ENTRY_GROUP_PROPS));
        assert.deepEqual(stored.defaultGroupProps, HELD_DEFAULT_GROUP);
    }

    for (const version of OLD_FORMATS) {
        test(`a storage of the format ${version}: the add-on works, the storage holds exactly the keys of the fresh data, what the user had is kept, and a key the storage lacked has the value of the entry`, async t => {
            const {profile} = await startOn(t, toOldFormat(await createCurrentData(t), version));

            await assertMigrated(t, profile, version);
        });
    }

    test('a storage of the oldest format without the mark of the version is migrated as the oldest format', async t => {
        const {version, ...storedWithoutVersion} = toOldFormat(await createCurrentData(t), '3.0');
        const {profile} = await startOn(t, storedWithoutVersion);

        await assertMigrated(t, profile, '3.0');
    });

    test('a storage of the format 4.0: one write of the whole data, and only after it the retired keys leave the storage', async t => {
        const {profile} = await startOn(t, toOldFormat(await createCurrentData(t), '4.0'));
        const changesOfStorage = profile.calls().filter(call => ['storage.local.set', 'storage.local.remove'].includes(call.name));

        assert.deepEqual(changesOfStorage.map(call => call.name), ['storage.local.set', 'storage.local.remove']);
        assert.deepEqual(Object.keys(changesOfStorage[0].args[0]).toSorted(), Object.keys(await loadFreshData(t)).toSorted());
        assert.deepEqual(changesOfStorage[1].args[0].toSorted(), RETIRED_KEYS.toSorted());
        assert.deepEqual(heldKeysOf(profile.snapshot().storage.local, RETIRED_KEYS), []);
        assert.deepEqual(heldKeysOf(profile.snapshot().storage.local.groups[0], RETIRED_GROUP_KEYS), []);
    });

    test('the next start after a migration writes nothing into the storage', async t => {
        const {profile} = await startOn(t, toOldFormat(await createCurrentData(t), '3.0'));
        const storedAfterMigration = profile.snapshot().storage.local;
        const writesOfFirstStart = profile.calls('storage.local.set').length;

        await profile.restart();
        await startBackground(profile);

        assert.equal(isAddonWorking(profile), true);
        assert.equal(profile.calls('storage.local.set').length, writesOfFirstStart);
        assert.deepEqual(profile.snapshot().storage.local, storedAfterMigration);
    });

    test('an entry that forgot a key of its format: the add-on does not start, and the storage is as it was', async t => {
        const stored = toOldFormat(await createCurrentData(t), '3.0');

        muteConsole(t);

        const {profile} = await startOn(t, stored, {forgetsKey: true});

        assert.equal(isAddonWorking(profile), false);
        assert.deepEqual(profile.snapshot().storage.local, stored);
        assert.deepEqual(profile.calls('storage.local.set'), []);
    });
});

describe('The restore of a backup file of an older format', () => {
    // the add-on at work with its local data: its settings, one group and its default group; the options page is open, as the
    // user restores a backup on it. `restoreFile` is what the page does with a picked file: it migrates the file as a
    // backup file and hands the background what the restore dialog does - the groups when they are ticked, the settings
    // and the hotkeys the file holds when the settings are ticked; it waits until the restore has ended, with a reload
    // of the add-on, and gives the keys the restore wrote into the storage
    async function startAddon(t) {
        const stored = {
            ...await loadFreshData(t),
            ...structuredClone(LOCAL_SETTINGS),
            defaultGroupProps: structuredClone(LOCAL_DEFAULT_GROUP),
            groups: [await loadNewGroup(t, 'The local group', LOCAL_GROUP_PROPS)],
        };

        const profile = launch(t, {storage: {local: stored}});
        const page = profile.addon.open(OPTIONS_PAGE); // before the start: the add-on meets its tab as it reads the tabs

        await startBackground(profile);
        await installEntries(page);

        const {default: migrate} = await page.import('/js/migration.js');
        const {DATA_PLACE, ALL_OPTION_KEYS} = await page.import('/js/constants.js');
        const PageMessages = await page.import('/js/messages.js');
        const {sendMessageModule} = PageMessages.connectToBackground('migration.test', []);

        async function restoreFile(file, clearAddonData, {groups: withGroups = true, settings: withSettings = true} = {}) {
            const {data, error} = await migrate(structuredClone(file), DATA_PLACE.FILE);

            assert.equal(error, null);

            const chosenKeys = Object.keys(data).filter(key => withSettings && ALL_OPTION_KEYS.includes(key));

            const chosen = {groups: withGroups ? data.groups : [], ...Object.fromEntries(chosenKeys.map(key => [key, data[key]]))};
            const writesBeforeRestore = profile.calls('storage.local.set').length;

            sendMessageModule('BG.restoreBackup', structuredClone(chosen), clearAddonData); // no answer comes: the add-on reloads
            await profile.settled();

            return profile.calls('storage.local.set').slice(writesBeforeRestore).flatMap(call => Object.keys(call.args[0]));
        }

        return {profile, restoreFile};
    }

    // a backup file of the format of the add-on: what another install held, one group and a default group
    async function createCurrentFile(t) {
        return {
            ...await loadFreshData(t),
            ...structuredClone(HELD_SETTINGS),
            defaultGroupProps: structuredClone(HELD_DEFAULT_GROUP),
            groups: [await loadNewGroup(t, 'Of the file', HELD_GROUP_PROPS)],
        };
    }

    const restoredGroupOf = stored => stored.groups.find(group => group.title === 'Of the file');

    // the default group after a restore without the clearing, with the group of the file ticked: of the local keys
    // stay those the group of the file does not hold
    const DEFAULT_GROUP_AFTER_RESTORE = {
        '3.0': {iconViewType: 'title', isSticky: true, prependTitleToWindow: true},
        '4.0': {iconViewType: 'title', prependTitleToWindow: true},
        '5.0': {iconViewType: 'title', prependTitleToWindow: true},
    };

    for (const version of OLD_FORMATS) {
        test(`a file of the format ${version} without the clearing: a setting the file held is restored, under its older name and in its older form too; a setting it did not hold stays as it is locally and is not written`, async t => {
            const {profile, restoreFile} = await startAddon(t);

            const writtenKeys = await restoreFile(toOldFormat(await createCurrentFile(t), version), false);

            assert.deepEqual(pick(profile.snapshot().storage.local, HISTORY_SETTINGS), settingsBySource(version, HELD_SETTINGS, LOCAL_SETTINGS));
            assert.deepEqual(writtenKeys.filter(key => SETTINGS_NOT_HELD[version].includes(key)), []);
        });

        test(`a file of the format ${version} without the clearing: the restored group takes a key the file did not hold from the local default group, and holds exactly the keys of a group the add-on creates`, async t => {
            const {profile, restoreFile} = await startAddon(t);

            await restoreFile(toOldFormat(await createCurrentFile(t), version), false);

            const restoredGroup = restoredGroupOf(profile.snapshot().storage.local);

            assert.deepEqual(pick(restoredGroup, HISTORY_GROUP_KEYS), groupPropsBySource(version, HELD_GROUP_PROPS, LOCAL_DEFAULT_GROUP));
            assert.deepEqual(Object.keys(restoredGroup).toSorted(), Object.keys(await loadNewGroup(t, 'Group')).toSorted());
        });

        test(`a file of the format ${version} without the clearing: of the local default group stay the keys the group of the file does not hold, the rest is the default group of the file`, async t => {
            const {profile, restoreFile} = await startAddon(t);

            await restoreFile(toOldFormat(await createCurrentFile(t), version), false);

            assert.deepEqual(profile.snapshot().storage.local.defaultGroupProps, DEFAULT_GROUP_AFTER_RESTORE[version]);
        });

        test(`a file of the format ${version} with the clearing: a setting the file held is restored, a setting it did not hold has its value of the fresh data`, async t => {
            const {profile, restoreFile} = await startAddon(t);
            const freshData = await loadFreshData(t);

            await restoreFile(toOldFormat(await createCurrentFile(t), version), true);

            const stored = profile.snapshot().storage.local;

            assert.deepEqual(pick(stored, HISTORY_SETTINGS), settingsBySource(version, HELD_SETTINGS, freshData));
            assert.deepEqual(Object.keys(stored).toSorted(), Object.keys(freshData).toSorted());
            assert.equal(stored.version, MANIFEST.version);
        });

        test(`a file of the format ${version} with the clearing: the restored group takes a key the file did not hold as a new group does, and the default group is the one of the file`, async t => {
            const {profile, restoreFile} = await startAddon(t);
            const newGroup = await loadNewGroup(t, 'Group');

            await restoreFile(toOldFormat(await createCurrentFile(t), version), true);

            const stored = profile.snapshot().storage.local;

            assert.deepEqual(stored.groups.map(group => group.title), ['Of the file']);
            assert.deepEqual(pick(stored.groups[0], HISTORY_GROUP_KEYS), groupPropsBySource(version, HELD_GROUP_PROPS, newGroup));
            assert.deepEqual(stored.defaultGroupProps, HELD_DEFAULT_GROUP);
        });
    }

    test('a file of the oldest format without the clearing and with none of its groups: the default group of the file is laid over the local one', async t => {
        const {profile, restoreFile} = await startAddon(t);

        await restoreFile(toOldFormat(await createCurrentFile(t), '3.0'), false, {groups: false});

        const stored = profile.snapshot().storage.local;

        assert.deepEqual(stored.defaultGroupProps, {...LOCAL_DEFAULT_GROUP, ...HELD_DEFAULT_GROUP});
        assert.deepEqual(stored.groups.map(group => group.title), ['The local group']);
        assert.deepEqual(pick(stored, HISTORY_SETTINGS), settingsBySource('3.0', HELD_SETTINGS, LOCAL_SETTINGS));
    });

    test('a file of the oldest format without the clearing and with its groups alone: no setting is written, and the restored group takes a key the file did not hold from the local default group', async t => {
        const {profile, restoreFile} = await startAddon(t);

        const writtenKeys = await restoreFile(toOldFormat(await createCurrentFile(t), '3.0'), false, {settings: false});
        const stored = profile.snapshot().storage.local;

        assert.deepEqual(writtenKeys, ['groups']);
        assert.deepEqual(pick(stored, HISTORY_SETTINGS), LOCAL_SETTINGS);
        assert.deepEqual(stored.defaultGroupProps, LOCAL_DEFAULT_GROUP);
        assert.deepEqual(pick(restoredGroupOf(stored), HISTORY_GROUP_KEYS), groupPropsBySource('3.0', HELD_GROUP_PROPS, LOCAL_DEFAULT_GROUP));
    });

    test('a file of the oldest format with the clearing and with its groups alone: every setting has its value of the fresh data, and the restored group takes a key the file did not hold as a new group does, not from the local default group there was', async t => {
        const {profile, restoreFile} = await startAddon(t);
        const freshData = await loadFreshData(t);
        const newGroup = await loadNewGroup(t, 'Group');

        await restoreFile(toOldFormat(await createCurrentFile(t), '3.0'), true, {settings: false});

        const stored = profile.snapshot().storage.local;

        assert.deepEqual(pick(stored, HISTORY_SETTINGS), pick(freshData, HISTORY_SETTINGS));
        assert.deepEqual(stored.defaultGroupProps, freshData.defaultGroupProps);
        assert.deepEqual(pick(restoredGroupOf(stored), HISTORY_GROUP_KEYS), groupPropsBySource('3.0', HELD_GROUP_PROPS, newGroup));
    });

    test('a file of the format of the add-on without the clearing: every setting and every key of its group is restored, and the default group is the one of the file', async t => {
        const {profile, restoreFile} = await startAddon(t);

        await restoreFile(await createCurrentFile(t), false);

        const stored = profile.snapshot().storage.local;

        assert.deepEqual(pick(stored, HISTORY_SETTINGS), HELD_SETTINGS);
        assert.deepEqual(pick(restoredGroupOf(stored), HISTORY_GROUP_KEYS), HELD_GROUP_PROPS);
        assert.deepEqual(stored.defaultGroupProps, HELD_DEFAULT_GROUP);
    });
});

describe('The sync with a gist of an older format', () => {
    const STUB = Object.freeze({id: 'a-local-only-group-of-another-device', uploadToCloud: false});

    // the add-on at work with the sync set up and the options page open; its local data: its settings, its default group
    // and `groups`; GitHub is the gist of the prop. `sync` is the call a sync button of the page makes, for a sync that
    // must pass. `putOlderGist` makes the upload of another device on an older major: the gist the add-on uploaded
    // itself, changed by `change` and brought back to the format `version`
    async function startAddon(t, groups) {
        const stored = {
            ...await loadFreshData(t),
            ...structuredClone(LOCAL_SETTINGS),
            defaultGroupProps: structuredClone(LOCAL_DEFAULT_GROUP),
            groups,
            syncOptionsLocation: 'local',
            githubGistToken: GIST_TOKEN,
        };

        const profile = launch(t, {storage: {local: stored}});
        const page = profile.addon.open(OPTIONS_PAGE); // before the start: the add-on meets its tab as it reads the tabs
        const background = await startBackground(profile);

        const Constants = await background.import('/js/constants.js');
        const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
        const PageMessages = await page.import('/js/messages.js');
        const {sendMessageModule} = PageMessages.connectToBackground('migration.test', []);
        const gist = serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});
        let writesBeforeSync = 0;

        async function sync(trust) {
            writesBeforeSync = profile.calls('storage.local.set').length;

            const syncResult = await sendMessageModule('BG.cloudSync', {trust});
            await profile.settled();

            assert.equal(syncResult.ok, true, syncResult.error?.message);
        }

        // the keys of the data the last sync wrote into the storage
        function writtenKeys() {
            return profile.calls('storage.local.set').slice(writesBeforeSync).flatMap(call => Object.keys(call.args[0]));
        }

        function putOlderGist(version, change = () => {}) {
            const cloudData = gist.read();

            change(cloudData);
            gist.write(toOldFormat(cloudData, version));
        }

        return {profile, gist, Cloud, Constants, sync, writtenKeys, putOlderGist};
    }

    // the add-on with two local groups, both uploaded by its first sync; `putGistOfAnotherDevice` is the upload of
    // another device on an older major: its settings, its default group, its values of the group both sides have, a
    // group of its own, and no record of the group it has removed, which is left only locally
    async function startAddonWithGroup(t) {
        const groupOnBothSides = await loadNewGroup(t, 'On both sides', LOCAL_GROUP_PROPS);
        const groupOnlyLocal = await loadNewGroup(t, 'Only local', LOCAL_GROUP_PROPS);
        const addon = await startAddon(t, [groupOnBothSides, groupOnlyLocal]);

        function putGistOfAnotherDevice(version, change = () => {}) {
            addon.putOlderGist(version, cloudData => {
                const record = cloudData.groups.find(group => group.id === groupOnBothSides.id);

                Object.assign(cloudData, structuredClone(HELD_SETTINGS));
                cloudData.defaultGroupProps = structuredClone(HELD_DEFAULT_GROUP);
                Object.assign(record, HELD_GROUP_PROPS);
                cloudData.groups = [record, {...structuredClone(record), id: crypto.randomUUID(), title: 'Only in the gist'}];

                change(cloudData);
            });
        }

        const groupOf = (data, title) => data.groups.find(group => group.title === title);

        return {...addon, putGistOfAnotherDevice, groupOf};
    }

    // the default group after a trust-cloud sync: of the local keys stay those the first group of the gist does not
    // hold, the rest is the default group of the gist
    const DEFAULT_GROUP_AFTER_SYNC = {
        '3.0': {iconViewType: 'title', isSticky: true, prependTitleToWindow: true},
        '4.0': {iconViewType: 'title', prependTitleToWindow: true},
        '5.0': {iconViewType: 'title', prependTitleToWindow: true},
    };

    for (const version of OLD_FORMATS) {
        test(`a gist of the format ${version}, the cloud trusted: a setting the gist held comes from it, a setting it did not hold stays as it is locally and goes to the gist`, async t => {
            const {profile, gist, Cloud, sync, putGistOfAnotherDevice} = await startAddonWithGroup(t);

            await sync();
            putGistOfAnotherDevice(version);
            await sync(Cloud.TRUST_CLOUD);

            const expectedSettings = settingsBySource(version, HELD_SETTINGS, LOCAL_SETTINGS);

            assert.deepEqual(pick(profile.snapshot().storage.local, HISTORY_SETTINGS), expectedSettings);
            assert.deepEqual(pick(gist.read(), HISTORY_SETTINGS), expectedSettings);
        });

        test(`a gist of the format ${version}, the cloud trusted: the group both sides have keeps locally a key the gist did not hold, and its record in the gist gets it`, async t => {
            const {profile, gist, Cloud, sync, putGistOfAnotherDevice, groupOf} = await startAddonWithGroup(t);

            await sync();
            putGistOfAnotherDevice(version);
            await sync(Cloud.TRUST_CLOUD);

            const expectedProps = groupPropsBySource(version, HELD_GROUP_PROPS, LOCAL_GROUP_PROPS);

            assert.deepEqual(pick(groupOf(profile.snapshot().storage.local, 'On both sides'), HISTORY_GROUP_KEYS), expectedProps);
            assert.deepEqual(pick(groupOf(gist.read(), 'On both sides'), HISTORY_GROUP_KEYS), expectedProps);
        });

        test(`a gist of the format ${version}, the cloud trusted: a group the local data does not have takes a key the gist did not hold as a new local group does, locally and in the gist`, async t => {
            const {profile, gist, Cloud, sync, putGistOfAnotherDevice, groupOf} = await startAddonWithGroup(t);

            await sync();
            putGistOfAnotherDevice(version);
            await sync(Cloud.TRUST_CLOUD);

            const expectedProps = groupPropsBySource(version, HELD_GROUP_PROPS, LOCAL_DEFAULT_GROUP);
            const createdGroup = groupOf(profile.snapshot().storage.local, 'Only in the gist');

            assert.deepEqual(pick(createdGroup, HISTORY_GROUP_KEYS), expectedProps);
            assert.deepEqual(Object.keys(createdGroup).toSorted(), Object.keys(await loadNewGroup(t, 'Group')).toSorted());
            assert.deepEqual(pick(groupOf(gist.read(), 'Only in the gist'), HISTORY_GROUP_KEYS), expectedProps);
        });

        test(`a gist of the format ${version}, the cloud trusted: of the local default group stay the keys the first group of the gist does not hold, locally and in the gist`, async t => {
            const {profile, gist, Cloud, sync, putGistOfAnotherDevice} = await startAddonWithGroup(t);

            await sync();
            putGistOfAnotherDevice(version);
            await sync(Cloud.TRUST_CLOUD);

            assert.deepEqual(profile.snapshot().storage.local.defaultGroupProps, DEFAULT_GROUP_AFTER_SYNC[version]);
            assert.deepEqual(gist.read().defaultGroupProps, DEFAULT_GROUP_AFTER_SYNC[version]);
        });

        test(`a gist of the format ${version}: after the sync the gist is of the format of the add-on, without the retired keys and the local-only settings, and the next sync changes nothing locally and in the gist`, async t => {
            const {gist, Cloud, Constants, sync, writtenKeys, putGistOfAnotherDevice, groupOf} = await startAddonWithGroup(t);

            await sync();
            putGistOfAnotherDevice(version);
            await sync(Cloud.TRUST_CLOUD);

            const cloudData = gist.read();

            assert.equal(cloudData.version, MANIFEST.version);
            assert.deepEqual(heldKeysOf(cloudData, RETIRED_KEYS), []);
            assert.deepEqual(heldKeysOf(groupOf(cloudData, 'On both sides'), RETIRED_GROUP_KEYS), []);
            assert.deepEqual(heldKeysOf(cloudData, Constants.LOCAL_ONLY_OPTION_KEYS), []);

            await sync();

            // the data of the gist, whatever the order of its keys: whether the sync writes the same data again is not a
            // matter of the migration
            assert.deepEqual(writtenKeys(), []);
            assert.deepEqual(gist.read(), cloudData);
        });

        test(`a gist of the format ${version}, the local data trusted: the sync passes, nothing of the history changes locally, and the gist holds it as the local data has it`, async t => {
            const {profile, gist, Cloud, sync, writtenKeys, putGistOfAnotherDevice, groupOf} = await startAddonWithGroup(t);

            await sync();
            putGistOfAnotherDevice(version);
            await sync(Cloud.TRUST_LOCAL);

            const stored = profile.snapshot().storage.local;
            const cloudData = gist.read();

            assert.deepEqual(writtenKeys().filter(key => key !== 'groups'), []);
            assert.deepEqual(pick(stored, HISTORY_SETTINGS), LOCAL_SETTINGS);
            assert.deepEqual(stored.defaultGroupProps, LOCAL_DEFAULT_GROUP);
            assert.deepEqual(pick(groupOf(stored, 'On both sides'), HISTORY_GROUP_KEYS), LOCAL_GROUP_PROPS);
            assert.deepEqual([cloudData.version, heldKeysOf(cloudData, RETIRED_KEYS)], [MANIFEST.version, []]);
            assert.deepEqual(pick(cloudData, HISTORY_SETTINGS), LOCAL_SETTINGS);
            assert.deepEqual(cloudData.defaultGroupProps, LOCAL_DEFAULT_GROUP);
            assert.deepEqual(pick(groupOf(cloudData, 'On both sides'), HISTORY_GROUP_KEYS), LOCAL_GROUP_PROPS);
        });
    }

    test('a gist of the oldest format whose first record is a record without tabs: the record stays first as it was, and it is no group to tell the keys of the default group by', async t => {
        const {profile, gist, Cloud, sync, putGistOfAnotherDevice} = await startAddonWithGroup(t);

        await sync();
        putGistOfAnotherDevice('3.0', cloudData => {
            cloudData.groups.unshift({...STUB});
        });
        await sync(Cloud.TRUST_CLOUD);

        assert.deepEqual(gist.read().groups[0], STUB);
        // a key the groups of the gist hold and its default group does not, `muteTabsWhenGroupCloseAndRestoreWhenOpen`,
        // is at its default there: by the record without tabs it would have stayed as it is locally
        assert.deepEqual(profile.snapshot().storage.local.defaultGroupProps, DEFAULT_GROUP_AFTER_SYNC['3.0']);
    });

    test('a gist of the oldest format without groups, and no local group: the default group of the gist is laid over the local one', async t => {
        const {profile, gist, Cloud, sync, putOlderGist} = await startAddon(t, []);

        await sync();
        putOlderGist('3.0', cloudData => {
            cloudData.defaultGroupProps = structuredClone(HELD_DEFAULT_GROUP);
        });
        await sync(Cloud.TRUST_CLOUD);

        assert.deepEqual(profile.snapshot().storage.local.defaultGroupProps, {...LOCAL_DEFAULT_GROUP, ...HELD_DEFAULT_GROUP});
        assert.deepEqual(gist.read().defaultGroupProps, {...LOCAL_DEFAULT_GROUP, ...HELD_DEFAULT_GROUP});
    });

    test('a gist of the oldest format with nothing but a record without tabs, and no local group: the sync passes, and the record stays as it was', async t => {
        const {gist, Cloud, sync, putOlderGist} = await startAddon(t, []);

        await sync();
        putOlderGist('3.0', cloudData => {
            cloudData.groups = [{...STUB}];
        });
        await sync(Cloud.TRUST_CLOUD);

        assert.deepEqual(gist.read().groups, [STUB]);
    });

    test('a gist of the oldest format without a group the local data has, the cloud trusted: the group is removed locally, as one removed on another device, and the gist does not get it', async t => {
        const {profile, gist, Cloud, sync, putGistOfAnotherDevice, groupOf} = await startAddonWithGroup(t);

        await sync();
        assert.notEqual(groupOf(gist.read(), 'Only local'), undefined); // the first sync uploaded it
        putGistOfAnotherDevice('3.0');
        await sync(Cloud.TRUST_CLOUD);

        assert.equal(groupOf(profile.snapshot().storage.local, 'Only local'), undefined);
        assert.equal(groupOf(gist.read(), 'Only local'), undefined);
    });

    test('a gist of the oldest format without a group the local data has, the local data trusted: the group stays locally and goes to the gist', async t => {
        const {profile, gist, Cloud, sync, putGistOfAnotherDevice, groupOf} = await startAddonWithGroup(t);

        await sync();
        putGistOfAnotherDevice('3.0');
        await sync(Cloud.TRUST_LOCAL);

        assert.deepEqual(pick(groupOf(profile.snapshot().storage.local, 'Only local'), HISTORY_GROUP_KEYS), LOCAL_GROUP_PROPS);
        assert.deepEqual(pick(groupOf(gist.read(), 'Only local'), HISTORY_GROUP_KEYS), LOCAL_GROUP_PROPS);
    });

    test('a gist of the oldest format that differs from the local data only in what it did not hold, the cloud trusted: nothing is written locally, and the gist gets the local values', async t => {
        const {profile, gist, Cloud, sync, writtenKeys, putOlderGist, groupOf} = await startAddonWithGroup(t);

        await sync();

        const storedBefore = profile.snapshot().storage.local;

        // the gist of this very device, as an older major kept it
        putOlderGist('3.0');
        await sync(Cloud.TRUST_CLOUD);

        const cloudData = gist.read();

        assert.deepEqual(writtenKeys(), []);
        assert.deepEqual(profile.snapshot().storage.local, storedBefore);
        assert.equal(cloudData.version, MANIFEST.version);
        assert.deepEqual(pick(cloudData, HISTORY_SETTINGS), LOCAL_SETTINGS);
        assert.deepEqual(cloudData.defaultGroupProps, LOCAL_DEFAULT_GROUP);
        assert.deepEqual(pick(groupOf(cloudData, 'On both sides'), HISTORY_GROUP_KEYS), LOCAL_GROUP_PROPS);
    });

    test('a gist of the oldest format with a local-only setting written into it: the sync does not read it, and it stays in the gist as it was', async t => {
        const {profile, gist, Cloud, sync, putGistOfAnotherDevice} = await startAddonWithGroup(t);
        const {autoBackupFilePath} = profile.snapshot().storage.local;

        await sync();
        putGistOfAnotherDevice('3.0', cloudData => {
            cloudData.autoBackupFilePath = 'the-path-of-another-device';
        });
        await sync(Cloud.TRUST_CLOUD);

        assert.equal(profile.snapshot().storage.local.autoBackupFilePath, autoBackupFilePath);
        assert.equal(gist.read().autoBackupFilePath, 'the-path-of-another-device');
    });
});
