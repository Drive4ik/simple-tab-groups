// The spec `addon-data`: what the data of the add-on consists of, who creates it, how the data of an older format is
// brought to the format of the add-on, what a restore of a backup writes, in which order a backup holds its keys, and
// which containers a backup and a restore carry for the pinned tabs.
// A test is named by its scenario; the scenario with the table has a test per row of the table; a test that stands on
// no scenario says what happens, in lower case, and most of them are the last groups.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';
import {serveGithubGist} from './github-gist-prop.js';
import {OLD_VERSIONS, loadOldData, loadSettingsNotHeld} from './old-data-prop.js';
import {loadNewGroup} from './migration-entries-prop.js';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const MESSAGES = JSON.parse(readFileSync(new URL('../src/_locales/en/messages.json', import.meta.url), 'utf8'));
const ADDON_MAJOR = Number.parseInt(MANIFEST.version, 10);

const OPTIONS_PAGE = '/options/options.html';
const GIST_TOKEN = 'the-token-of-the-gist';
const TAB_KEYS = ['url', 'title', 'cookieStoreId', 'groupId', 'subGroupId', 'favIconUrl', 'thumbnail', 'lastAccessed', 'openerOffset'];
const ICON = 'data:image/png;base64,AAAA';

const reversed = object => Object.fromEntries(Object.entries(object).reverse());

// the background of the add-on, loaded and through with its start: the start has passed or has stopped
async function startBackground(profile) {
    const background = profile.addon.background();

    await background.import('/background.js');
    await profile.settled();

    return background;
}

// the add-on after its start on a storage that holds `stored`
async function startAddon(t, stored = {}) {
    const profile = launch(t, {storage: {local: stored}});

    return {profile, background: await startBackground(profile)};
}

// the add-on works once its start has finished: the mark the background keeps of it (docs/DESIGN-SETTINGS.md §8)
const isAddonWorking = profile => profile.addon.localStorage['Background/inited'] === 'true';

// the debug mode the logger turns on for an error prints the error and the lines after it, which the test does not show
function muteConsole(t) {
    for (const level of ['error', 'info', 'log']) {
        t.mock.method(console, level, () => {});
    }
}

// the keys of the data: `version`, `groups` and the key of every setting
async function loadDataKeys(context) {
    const {KEYS} = await context.import('/js/settings.js');

    return ['version', 'groups', ...KEYS];
}

// the keys of the data the add-on wrote into the storage, the first `writesToSkip` writes of the profile left out
function writtenDataKeys(profile, dataKeys, writesToSkip = 0) {
    const writtenKeys = profile.calls('storage.local.set').slice(writesToSkip).flatMap(call => Object.keys(call.args[0]));

    return writtenKeys.filter(key => dataKeys.includes(key));
}

// the scene of "What each place carries": the add-on has started on an empty storage, the user has set the sync up on
// the options page, saved a backup and made the first sync. GitHub is the gist of the prop
async function startAddonWithBackupAndSync(t) {
    // a pinned tab: a backup carries the pinned tabs there are
    const profile = launch(t, {windows: [{tabs: [{url: 'https://example.com/', pinned: true}, {}]}]});
    const page = profile.addon.open(OPTIONS_PAGE); // before the start: the add-on meets its tab as it reads the tabs
    const background = await startBackground(profile);

    const Constants = await background.import('/js/constants.js');
    const PageSettings = await page.import('/js/settings.js');
    const PageStorage = await page.import('/js/storage.js');
    const PageMessages = await page.import('/js/messages.js');
    const {postMessage, sendMessageModule} = PageMessages.connectToBackground('addon-data.test', []);
    const gist = serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});

    // the block of the sync of the page: the place of the options of the sync, then the token and the file name in it
    await PageSettings.save({syncOptionsLocation: Constants.SYNC_STORAGE_LOCAL});
    await PageStorage.set({...Constants.DEFAULT_SYNC_OPTIONS, githubGistToken: GIST_TOKEN});

    // the export button of the page. No answer is waited for: it comes after the Save As dialog
    postMessage('create-backup', {includeFavIconUrl: false, includeThumbnail: false});
    await profile.settled();
    profile.user.answerSaveAs(true);
    await profile.settled();

    const syncResult = await sendMessageModule('BG.cloudSync', {});
    await profile.settled();

    assert.equal(syncResult.ok, true, syncResult.error?.message);

    const [backupFile] = profile.downloadedFiles.values();

    return {
        dataKeys: await loadDataKeys(background),
        localOnlySettingKeys: Constants.LOCAL_ONLY_OPTION_KEYS,
        stored: await background.browser.storage.local.get(),
        cloud: gist.read(),
        backup: JSON.parse(await backupFile.text()),
    };
}

describe('The data of the add-on holds every key of its format', () => {
    test('What each place carries: the storage', async t => {
        const {dataKeys, stored} = await startAddonWithBackupAndSync(t);

        assert.deepEqual(Object.keys(stored).toSorted(), [...dataKeys, 'githubGistToken', 'githubGistFileName'].toSorted());
    });

    test('What each place carries: the cloud', async t => {
        const {dataKeys, localOnlySettingKeys, cloud} = await startAddonWithBackupAndSync(t);
        const cloudDataKeys = dataKeys.filter(key => !localOnlySettingKeys.includes(key));

        assert.deepEqual(Object.keys(cloud).toSorted(), [...cloudDataKeys, 'containers'].toSorted());
    });

    test('What each place carries: a backup file', async t => {
        const {dataKeys, backup} = await startAddonWithBackupAndSync(t);

        assert.deepEqual(Object.keys(backup).toSorted(), [...dataKeys, 'containers', 'pinnedTabs'].toSorted());
    });

    test('A setting nobody has changed', async t => {
        const {background} = await startAddon(t);
        const {DEFAULT_OPTIONS} = await background.import('/js/constants.js');
        const {KEYS} = await background.import('/js/settings.js');

        assert.deepEqual(await background.browser.storage.local.get(KEYS), Object.fromEntries(KEYS.map(key => [key, DEFAULT_OPTIONS[key]])));
    });
});

describe('A new install creates the whole data', () => {
    test('The first start', async t => {
        const {profile, background} = await startAddon(t);
        const dataKeys = await loadDataKeys(background);
        const writes = profile.calls('storage.local.set').map(call => call.args[0]);

        assert.equal(writes.length, 1);
        assert.deepEqual(Object.keys(writes[0]).toSorted(), dataKeys.toSorted());
        assert.deepEqual([writes[0].version, writes[0].groups], [MANIFEST.version, []]);
        assert.equal(isAddonWorking(profile), true);
    });

    test('The next start', async t => {
        const {profile, background} = await startAddon(t);
        const dataKeys = await loadDataKeys(background);
        const writesOfFirstStart = profile.calls('storage.local.set').length;

        await profile.restart();
        await startBackground(profile);

        assert.equal(isAddonWorking(profile), true);
        assert.deepEqual(writtenDataKeys(profile, dataKeys, writesOfFirstStart), []);
    });
});

describe('Data of an older format is migrated at the start and saved in one write', () => {
    // `theme` is a key of the format 5: the format of the add-on keeps the color scheme under `colorScheme`
    test('Data of an older major', async t => {
        const {profile, background} = await startAddon(t, {version: '5.3', groups: [], theme: 'dark'});
        const dataKeys = await loadDataKeys(background);
        const stored = await background.browser.storage.local.get();
        const changesOfStorage = profile.calls().filter(call => ['storage.local.set', 'storage.local.remove'].includes(call.name));

        assert.deepEqual(Object.keys(stored).toSorted(), dataKeys.toSorted());
        assert.deepEqual([stored.version, stored.colorScheme], [MANIFEST.version, 'dark']);
        // one write of the whole data, and only after it the key the migration retired leaves the storage
        assert.deepEqual(changesOfStorage.map(call => [call.name, call.args[0]]), [['storage.local.set', stored], ['storage.local.remove', ['theme']]]);
    });

    test('Data without a version', async t => {
        const {background} = await startAddon(t, {groups: [], theme: 'dark'});

        assert.deepEqual(await background.browser.storage.local.get(['version', 'colorScheme']), {version: MANIFEST.version, colorScheme: 'dark'});
    });

    test('Data without a version and without groups', async t => {
        const {profile, background} = await startAddon(t, {closePopupAfterChangeGroup: false});

        assert.equal(isAddonWorking(profile), true);
        assert.deepEqual(
            await background.browser.storage.local.get(['version', 'groups', 'closePopupAfterChangeGroup']),
            {version: MANIFEST.version, groups: [], closePopupAfterChangeGroup: false}
        );
    });

    test("Data of the add-on's format", async t => {
        const version = `${ADDON_MAJOR}.7`; // the same major, another minor
        const {profile, background} = await startAddon(t, {...await loadFreshData(t), version});

        assert.equal(isAddonWorking(profile), true);
        assert.deepEqual(writtenDataKeys(profile, await loadDataKeys(background)), []);
        assert.deepEqual(await background.browser.storage.local.get('version'), {version});
    });

    test('Data newer than the add-on', async t => {
        const stored = {...await loadFreshData(t), version: `${ADDON_MAJOR + 1}.0`};
        const {profile, background} = await startAddon(t, stored);
        const notifications = Object.values(await background.browser.notifications.getAll());

        assert.equal(isAddonWorking(profile), false);
        assert.deepEqual(notifications.map(notification => notification.message), [MESSAGES.updateAddonToLatestVersion.message]);
        assert.deepEqual(await background.browser.storage.local.get(), stored);
    });

    // `theme` is a key the migration makes of `enableDarkTheme` on its way to `colorScheme`, and retires itself
    test('A key the migration made and retired', async t => {
        const {background} = await startAddon(t, {version: '4.7', groups: [], enableDarkTheme: true});
        const stored = await background.browser.storage.local.get();

        assert.equal(stored.colorScheme, 'dark');
        assert.deepEqual([Object.hasOwn(stored, 'enableDarkTheme'), Object.hasOwn(stored, 'theme')], [false, false]);
    });
});

describe('A key of the data is added only by a migration', () => {
    test('Old data without a setting', async t => {
        const {background} = await startAddon(t, {version: '5.3', groups: [], closePopupAfterChangeGroup: true});
        const {syncEnable} = await loadFreshData(t);

        assert.deepEqual(await background.browser.storage.local.get('syncEnable'), {syncEnable});
    });

    test('Old data without groups', async t => {
        const {profile, background} = await startAddon(t, {version: '5.3', closePopupAfterChangeGroup: false});

        assert.equal(isAddonWorking(profile), true);
        assert.deepEqual(
            await background.browser.storage.local.get(['version', 'groups', 'closePopupAfterChangeGroup']),
            {version: MANIFEST.version, groups: [], closePopupAfterChangeGroup: false}
        );
    });

    test('Old data with nothing but groups', async t => {
        const {background} = await startAddon(t, {version: '5.3', groups: []});

        assert.deepEqual(Object.keys(await background.browser.storage.local.get()).toSorted(), Object.keys(await loadFreshData(t)).toSorted());
    });

    test('A value of the user survives', async t => {
        const {background} = await startAddon(t, {version: '5.3', groups: [], closePopupAfterChangeGroup: false});

        assert.deepEqual(await background.browser.storage.local.get('closePopupAfterChangeGroup'), {closePopupAfterChangeGroup: false});
    });

    for (const version of OLD_VERSIONS) {
        test(`The data of a released version: ${version}`, async t => {
            const {profile, background} = await startAddon(t, loadOldData(version));

            assert.equal(isAddonWorking(profile), true);
            assert.deepEqual(Object.keys(await background.browser.storage.local.get()).toSorted(), (await loadDataKeys(background)).toSorted());
        });
    }

    for (const version of OLD_VERSIONS) {
        test(`A group of old data: ${version}`, async t => {
            const {background} = await startAddon(t, loadOldData(version));
            const Groups = await background.import('/js/groups.js');
            const {groups: [group]} = await background.browser.storage.local.get('groups');

            assert.deepEqual(Object.keys(group).toSorted(), Object.keys(Groups.create(Groups.createId(), 'Group')).toSorted());
        });
    }
});

describe('Incomplete data stops the start', () => {
    // the add-on after its start on the data of a new install without the key `absentKey`
    async function startAddonWithoutKey(t, absentKey) {
        const {[absentKey]: absentValue, ...stored} = await loadFreshData(t);

        muteConsole(t);

        const {profile, background} = await startAddon(t, stored);
        const {Errors} = await background.import('/js/logger.js');

        assert.equal(isAddonWorking(profile), false);
        assert.deepEqual(await background.browser.storage.local.get(), stored);
        assert.deepEqual(profile.calls('storage.local.set'), []);

        return Errors.get();
    }

    test('A setting is absent', async t => {
        const savedErrors = await startAddonWithoutKey(t, 'showArchivedGroups');

        assert.match(JSON.stringify(savedErrors), /showArchivedGroups/);
    });

    test('The groups are absent', async t => {
        await startAddonWithoutKey(t, 'groups');
    });
});

// the add-on at work with the options page open, as the user restores a backup on it; `stored` is what its storage held
// at the start, an empty one is a new install. `restoreBackup` is the call the restore dialog of the page makes: it
// waits until the restore has ended, with a reload of the add-on, and no background is open after it
async function startAddonWithOptionsPage(t, stored = {}) {
    const profile = launch(t, {storage: {local: stored}});
    const page = profile.addon.open(OPTIONS_PAGE); // before the start: the add-on meets its tab as it reads the tabs
    const background = await startBackground(profile);
    const PageMessages = await page.import('/js/messages.js');
    const {sendMessageModule} = PageMessages.connectToBackground('addon-data.test', []);

    async function restoreBackup(backup, clearAddonData) {
        sendMessageModule('BG.restoreBackup', backup, clearAddonData); // no answer comes: the add-on reloads
        await profile.settled();
    }

    // a picked backup file as the page restores it: migrated as a file, its settings and hotkeys ticked in the dialog,
    // and its groups too unless `withGroups` is false
    async function restoreBackupFile(file, clearAddonData, withGroups = true) {
        const {default: migrate} = await page.import('/js/migration.js');
        const {DATA_PLACE, ALL_OPTION_KEYS} = await page.import('/js/constants.js');
        const {data, error} = await migrate(structuredClone(file), DATA_PLACE.FILE);

        assert.equal(error, null);

        const chosenKeys = Object.keys(data).filter(key => ALL_OPTION_KEYS.includes(key));

        const chosen = {groups: withGroups ? data.groups : [], ...Object.fromEntries(chosenKeys.map(key => [key, data[key]]))};

        await restoreBackup(structuredClone(chosen), clearAddonData);
    }

    return {profile, background, restoreBackup, restoreBackupFile};
}

const GROUP_OF_BACKUP = {id: 'the-group-of-the-backup', title: 'Restored', tabs: []};

describe('A restore of a backup writes only keys of the data', () => {
    test('A backup with a key that is not data', async t => {
        const {profile, restoreBackup} = await startAddonWithOptionsPage(t);

        // the restore dialog hands the groups over always, an empty list when none is chosen
        await restoreBackup({groups: [], colorScheme: 'dark', testKey: true}, false);

        const stored = profile.snapshot().storage.local;

        assert.equal(stored.colorScheme, 'dark');
        assert.equal(Object.hasOwn(stored, 'testKey'), false);
    });

    test('A restore without the clearing', async t => {
        const version = `${ADDON_MAJOR}.7`; // the same major, another minor: the restore does not put the version of the add-on in its place
        const {profile, restoreBackup} = await startAddonWithOptionsPage(t, {...await loadFreshData(t), version, fullPopupWidth: true});
        const {groups: groupsBefore, colorScheme: colorSchemeBefore, ...otherKeysBefore} = profile.snapshot().storage.local;

        await restoreBackup({groups: [structuredClone(GROUP_OF_BACKUP)], colorScheme: 'dark'}, false);

        const {groups, colorScheme, ...otherKeys} = profile.snapshot().storage.local;

        assert.deepEqual([colorSchemeBefore, colorScheme], ['auto', 'dark']);
        assert.deepEqual(groups.map(group => group.id), [GROUP_OF_BACKUP.id]);
        assert.deepEqual([otherKeys.fullPopupWidth, otherKeys.version], [true, version]);
        // every other key of the storage is as it was, and the restore did not write it
        assert.deepEqual(otherKeys, otherKeysBefore);
        assert.deepEqual(Object.keys(profile.calls('storage.local.set').at(-1).args[0]).toSorted(), ['colorScheme', 'groups']);
    });
});

describe('A restore with the clearing leaves the whole data', () => {
    test('The storage after a restore with the clearing', async t => {
        // a setting and a version the clearing takes away
        const {profile, background, restoreBackup} = await startAddonWithOptionsPage(t, {...await loadFreshData(t), version: `${ADDON_MAJOR}.7`, fullPopupWidth: true});
        const {DEFAULT_OPTIONS} = await background.import('/js/constants.js');
        const {KEYS} = await background.import('/js/settings.js');
        const defaultSettings = Object.fromEntries(KEYS.map(key => [key, DEFAULT_OPTIONS[key]]));

        await restoreBackup({groups: [structuredClone(GROUP_OF_BACKUP)], colorScheme: 'dark'}, true);

        const {version, groups, ...settings} = profile.snapshot().storage.local;

        assert.equal(version, MANIFEST.version);
        assert.deepEqual(groups.map(group => [group.id, group.title]), [[GROUP_OF_BACKUP.id, GROUP_OF_BACKUP.title]]);
        assert.deepEqual(settings, {...defaultSettings, colorScheme: 'dark'});
        assert.equal(profile.calls('storage.local.set').at(-1).args[0].version, MANIFEST.version); // in the one write of the restore
    });

    test('The next start after a restore with the clearing', async t => {
        const {profile, restoreBackup} = await startAddonWithOptionsPage(t);

        await restoreBackup({groups: [structuredClone(GROUP_OF_BACKUP)], colorScheme: 'dark'}, true);

        const writesBeforeStart = profile.calls('storage.local.set').length;
        const background = await startBackground(profile);

        assert.equal(isAddonWorking(profile), true);
        assert.deepEqual(writtenDataKeys(profile, await loadDataKeys(background), writesBeforeStart), []);
    });

    test('A backup without hotkeys', async t => {
        const freshData = await loadFreshData(t);
        const {profile, restoreBackup} = await startAddonWithOptionsPage(t, {...freshData, hotkeys: [{value: 'Ctrl+1', action: 'load-next-group', groupId: null}]});

        await restoreBackup({groups: [structuredClone(GROUP_OF_BACKUP)]}, true);

        assert.deepEqual(profile.snapshot().storage.local.hotkeys, freshData.hotkeys);
    });
});

describe('A migration gives a backup file no key it did not hold', () => {
    // the add-on at work on the data of a new install with `stored` over it, the options page open
    async function startAddonOn(t, stored = {}) {
        return startAddonWithOptionsPage(t, {...await loadFreshData(t), ...stored});
    }

    test('A setting the backup never held', async t => {
        const version = '5.3.1';
        const {profile, restoreBackupFile} = await startAddonOn(t, {showArchivedGroups: false, syncOptionsLocation: 'local'});
        const settingsNotHeld = loadSettingsNotHeld(version);
        const valuesOf = stored => settingsNotHeld.map(key => [key, stored[key]]);
        const valuesBefore = valuesOf(profile.snapshot().storage.local);

        await restoreBackupFile(loadOldData(version), false);

        const stored = profile.snapshot().storage.local;

        assert.deepEqual([stored.showArchivedGroups, stored.syncOptionsLocation], [false, 'local']);
        assert.deepEqual(valuesOf(stored), valuesBefore); // and every other setting that version did not have
    });

    test('A setting the backup held', async t => {
        const {profile, restoreBackupFile} = await startAddonOn(t, {closePopupAfterChangeGroup: true});

        await restoreBackupFile({...loadOldData('5.3.1'), closePopupAfterChangeGroup: false}, false);

        assert.equal(profile.snapshot().storage.local.closePopupAfterChangeGroup, false);
    });

    test('A setting the backup held under an older name: 5.3.1', async t => {
        const {profile, restoreBackupFile} = await startAddonOn(t, {colorScheme: 'light'});

        await restoreBackupFile({...loadOldData('5.3.1'), theme: 'dark'}, false);

        assert.equal(profile.snapshot().storage.local.colorScheme, 'dark');
    });

    test('A setting the backup held under an older name: 5.0.2', async t => {
        const {profile, restoreBackupFile} = await startAddonOn(t);
        const backup = {...loadOldData('5.0.2'), defaultGroupIconColor: '#ff0000'};

        assert.equal(Object.hasOwn(backup, 'defaultGroupProps'), false);

        await restoreBackupFile(backup, false);

        assert.equal(profile.snapshot().storage.local.defaultGroupProps.iconColor, '#ff0000');
    });

    test('A setting the backup held under an older name: 4.7', async t => {
        const {profile, restoreBackupFile} = await startAddonOn(t, {colorScheme: 'light'});

        await restoreBackupFile({...loadOldData('4.7'), enableDarkTheme: true}, false);

        assert.equal(profile.snapshot().storage.local.colorScheme, 'dark');
    });

    test('A group of the backup lacks a key', async t => {
        const {profile, restoreBackupFile} = await startAddonOn(t, {defaultGroupProps: {uploadToCloud: false}});
        const backup = loadOldData('5.3.1');
        const [groupOfBackup] = backup.groups;

        assert.equal(Object.hasOwn(groupOfBackup, 'uploadToCloud'), false);

        await restoreBackupFile(backup, false);

        const restoredGroup = profile.snapshot().storage.local.groups.find(group => group.title === groupOfBackup.title);

        assert.equal(restoredGroup.uploadToCloud, false);
    });

    test('A backup of an older format with the clearing', async t => {
        const {showArchivedGroups, syncOptionsLocation} = await loadFreshData(t);
        const localSettings = {showArchivedGroups: !showArchivedGroups, syncOptionsLocation: 'local'};
        const {profile, restoreBackupFile} = await startAddonOn(t, localSettings);

        assert.notEqual(localSettings.syncOptionsLocation, syncOptionsLocation);

        await restoreBackupFile({...loadOldData('5.3.1'), closePopupAfterChangeGroup: false}, true);

        const stored = profile.snapshot().storage.local;

        assert.equal(stored.closePopupAfterChangeGroup, false);
        assert.deepEqual([stored.showArchivedGroups, stored.syncOptionsLocation], [showArchivedGroups, syncOptionsLocation]);
    });
});

describe('A restore keeps the parts of the default group the backup did not know', () => {
    // the add-on at work with `localDefaultGroup`, then a backup of 5.3.1 with `backupDefaultGroup` is restored;
    // gives the default group the storage holds after it. 5.3.1 had no `uploadToCloud`, and its groups have `iconColor`
    async function restoreDefaultGroup(t, localDefaultGroup, backupDefaultGroup, clearAddonData, withGroups) {
        const {profile, restoreBackupFile} = await startAddonWithOptionsPage(t, {...await loadFreshData(t), defaultGroupProps: localDefaultGroup});

        await restoreBackupFile({...loadOldData('5.3.1'), defaultGroupProps: backupDefaultGroup}, clearAddonData, withGroups);

        return profile.snapshot().storage.local.defaultGroupProps;
    }

    test('A key of the default group the backup did not know', async t => {
        const defaultGroup = await restoreDefaultGroup(t, {uploadToCloud: false, iconColor: 'red'}, {iconColor: 'blue'}, false);

        assert.deepEqual(defaultGroup, {uploadToCloud: false, iconColor: 'blue'});
    });

    test('A key of the default group the backup had at its default', async t => {
        const defaultGroup = await restoreDefaultGroup(t, {uploadToCloud: false, iconColor: 'red'}, {}, false);

        assert.deepEqual(defaultGroup, {uploadToCloud: false});
    });

    test('The default group when no group is restored', async t => {
        const defaultGroup = await restoreDefaultGroup(t, {uploadToCloud: false, iconColor: 'red'}, {isSticky: true}, false, false);

        assert.deepEqual(defaultGroup, {uploadToCloud: false, iconColor: 'red', isSticky: true});
    });

    test('The default group with the clearing', async t => {
        const defaultGroup = await restoreDefaultGroup(t, {uploadToCloud: false}, {iconColor: 'blue'}, true);

        assert.deepEqual(defaultGroup, {iconColor: 'blue'});
    });
});

describe('The inside of a restore', () => {
    for (const clearAddonData of [false, true]) {
        test(`a backup of another profile names a container by an id this profile has not, ${clearAddonData ? 'with' : 'without'} the clearing: the default group names the container made for the group, by its id here`, async t => {
            const {profile, background, restoreBackup} = await startAddonWithOptionsPage(t);
            const idInBackup = 'firefox-container-99';
            const containerIds = async () => (await background.browser.contextualIdentities.query({})).map(container => container.cookieStoreId);

            assert.deepEqual(await containerIds(), []);

            await restoreBackup({
                groups: [{
                    ...structuredClone(GROUP_OF_BACKUP),
                    isArchive: true,
                    newTabContainer: idInBackup,
                    tabs: [{url: 'https://example.com/', title: 'Example', cookieStoreId: idInBackup}],
                }],
                defaultGroupProps: {newTabContainer: idInBackup, excludeContainersForReOpen: [idInBackup], isSticky: true},
                containers: {[idInBackup]: {name: 'Work', icon: 'briefcase', color: 'orange', cookieStoreId: idInBackup}},
            }, clearAddonData);

            const {groups: [group], defaultGroupProps} = profile.snapshot().storage.local;

            assert.notEqual(group.newTabContainer, idInBackup);
            // and no key the backup did not have
            assert.deepEqual(defaultGroupProps, {newTabContainer: group.newTabContainer, excludeContainersForReOpen: [group.newTabContainer], isSticky: true});
        });
    }
});

const WORK = {name: 'Work', icon: 'briefcase', color: 'orange'};
const PERSONAL = {name: 'Personal', icon: 'fingerprint', color: 'blue'};
const PINNED_URL = 'https://example.com/pinned';
const ID_IN_BACKUP = 'firefox-container-99';

// a restore reloads the add-on, which closes the page and the background: `startAgain` opens them anew
async function startAddonWithPinnedTabs(t, containers = [], stored = {}) {
    const profile = launch(t, {containers, storage: {local: {...await loadFreshData(t), ...stored}}});

    async function start() {
        const page = profile.addon.open(OPTIONS_PAGE); // before the start: the add-on meets its tab as it reads the tabs
        const background = await startBackground(profile);
        const {postMessage, sendMessageModule} = (await page.import('/js/messages.js')).connectToBackground('addon-data.test', []);
        const containerIds = (await background.browser.contextualIdentities.query({})).map(container => container.cookieStoreId);

        async function pin(url, cookieStoreId) {
            const tab = await background.browser.tabs.create({url, pinned: true, active: false, ...cookieStoreId && {cookieStoreId}});

            await profile.settled();

            return tab;
        }

        async function saveBackup() {
            postMessage('create-backup', {includeFavIconUrl: false, includeThumbnail: false}); // no answer is waited for: it comes after the Save As dialog
            await profile.settled();
            profile.user.answerSaveAs(true);
            await profile.settled();

            return JSON.parse(await Array.from(profile.downloadedFiles.values()).at(-1).text());
        }

        async function restoreBackup(backup) {
            const reloadsBefore = profile.calls('runtime.reload').length;

            sendMessageModule('BG.restoreBackup', structuredClone(backup), false); // no answer comes: the add-on reloads
            await profile.settled();

            assert.equal(profile.calls('runtime.reload').length, reloadsBefore + 1);
        }

        return {background, containerIds, pin, saveBackup, restoreBackup};
    }

    const pinnedTabs = () => profile.snapshot().windows.flatMap(win => win.tabs).filter(tab => tab.pinned);

    return {profile, pinnedTabs, startAgain: start, ...await start()};
}

describe('A restore makes the containers the restored data names', () => {
    test('A backup describes containers no tab is in', async t => {
        const {profile, restoreBackup} = await startAddonWithOptionsPage(t);
        const describeContainer = (cookieStoreId, name) => ({[cookieStoreId]: {name, icon: 'briefcase', color: 'orange', cookieStoreId}});

        await restoreBackup({
            groups: [{...structuredClone(GROUP_OF_BACKUP), newTabContainer: 'firefox-container-91', catchTabContainers: ['firefox-container-92']}],
            defaultGroupProps: {newTabContainer: 'firefox-container-93'},
            containers: {
                ...describeContainer('firefox-container-91', 'For new tabs'),
                ...describeContainer('firefox-container-92', 'Caught'),
                ...describeContainer('firefox-container-93', 'Of the default group'),
                ...describeContainer('firefox-container-94', 'Not needed'),
            },
        }, false);

        const {groups: [group], defaultGroupProps} = profile.snapshot().storage.local;
        const containers = await profile.addon.background().browser.contextualIdentities.query({}); // the one before the reload is closed
        const nameOf = id => containers.find(container => container.cookieStoreId === id)?.name;

        assert.deepEqual(
            [nameOf(group.newTabContainer), group.catchTabContainers.map(nameOf), nameOf(defaultGroupProps.newTabContainer)],
            ['For new tabs', ['Caught'], 'Of the default group'],
        );
        assert.deepEqual(containers.map(container => container.name).toSorted(), ['Caught', 'For new tabs', 'Of the default group']);
    });

    test('The settings of a backup are restored without its groups', async t => {
        const {profile, restoreBackup} = await startAddonWithOptionsPage(t);
        const idInBackup = 'firefox-container-93';

        await restoreBackup({
            groups: [],
            defaultGroupProps: {newTabContainer: idInBackup},
            containers: {[idInBackup]: {name: 'Of the default group', icon: 'briefcase', color: 'orange', cookieStoreId: idInBackup}},
        }, false);

        const {defaultGroupProps} = profile.snapshot().storage.local;
        const containers = await profile.addon.background().browser.contextualIdentities.query({}); // the one before the reload is closed

        assert.deepEqual(containers.map(container => [container.name, container.cookieStoreId]), [['Of the default group', defaultGroupProps.newTabContainer]]);
    });

    test('The pinned tabs of a backup are restored alone', async t => {
        const {profile, restoreBackup, pinnedTabs} = await startAddonWithPinnedTabs(t);

        await restoreBackup({
            groups: [],
            containers: {[ID_IN_BACKUP]: {...WORK, cookieStoreId: ID_IN_BACKUP}},
            pinnedTabs: [{url: PINNED_URL, title: 'Pinned', cookieStoreId: ID_IN_BACKUP}],
        });

        const [pinnedTab] = pinnedTabs();

        assert.equal(pinnedTab.url, PINNED_URL);
        assert.deepEqual(profile.snapshot().containers.map(container => [container.name, container.cookieStoreId]), [['Work', pinnedTab.cookieStoreId]]);
    });

    test('A pinned tab of a container the profile has by another id', async t => {
        const {profile, restoreBackup, pinnedTabs, containerIds: [idHere]} = await startAddonWithPinnedTabs(t, [WORK]);

        await restoreBackup({
            groups: [],
            containers: {[ID_IN_BACKUP]: {...WORK, cookieStoreId: ID_IN_BACKUP}},
            pinnedTabs: [{url: PINNED_URL, title: 'Pinned', cookieStoreId: ID_IN_BACKUP}],
        });

        assert.notEqual(idHere, ID_IN_BACKUP);
        assert.deepEqual(pinnedTabs().map(tab => [tab.url, tab.cookieStoreId]), [[PINNED_URL, idHere]]);
        assert.deepEqual(profile.snapshot().containers.map(container => container.name), ['Work']);
    });

    test('A pinned tab of a container the backup does not describe', async t => {
        const {profile, restoreBackup, pinnedTabs} = await startAddonWithPinnedTabs(t);
        const {temporaryContainerTitle} = await loadFreshData(t);

        await restoreBackup({groups: [], pinnedTabs: [{url: PINNED_URL, title: 'Pinned', cookieStoreId: ID_IN_BACKUP}]});

        const [pinnedTab] = pinnedTabs();
        const [container] = profile.snapshot().containers;

        assert.equal(pinnedTab.url, PINNED_URL);
        assert.equal(pinnedTab.cookieStoreId, container.cookieStoreId);
        assert.equal(container.name.startsWith(temporaryContainerTitle), true, container.name);
    });
});

describe('A backup carries the containers of its pinned tabs', () => {
    test('A pinned tab in a container no group names', async t => {
        const {pin, saveBackup, containerIds: [workId]} = await startAddonWithPinnedTabs(t, [WORK]);

        await pin(PINNED_URL, workId);

        const backup = await saveBackup();

        assert.deepEqual(backup.pinnedTabs.map(tab => [tab.url, tab.cookieStoreId]), [[PINNED_URL, workId]]);
        assert.deepEqual(Object.entries(backup.containers).map(([cookieStoreId, container]) => [cookieStoreId, container.name]), [[workId, 'Work']]);
    });

    test('A pinned tab of a container that is gone', async t => {
        const {profile, background, pin, saveBackup, containerIds: [goneId]} = await startAddonWithPinnedTabs(t, [WORK]);
        const Constants = await background.import('/js/constants.js');
        const pinnedTab = await pin(PINNED_URL, goneId);

        await background.browser.contextualIdentities.remove(goneId);
        await profile.settled();

        const backup = await saveBackup();

        assert.deepEqual(backup.pinnedTabs.map(tab => [tab.url, tab.cookieStoreId]), [[PINNED_URL, Constants.TEMPORARY_CONTAINER]]);
        assert.deepEqual(backup.containers, {});
        assert.equal((await background.browser.tabs.get(pinnedTab.id)).cookieStoreId, goneId);
    });

    test('A sync with a pinned tab in a container', async t => {
        const {profile, background, pin, containerIds: [workId]} = await startAddonWithPinnedTabs(t, [WORK], {
            syncOptionsLocation: 'local',
            githubGistToken: GIST_TOKEN,
        });
        const Constants = await background.import('/js/constants.js');
        const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
        const gist = serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});

        await pin(PINNED_URL, workId);

        const syncResult = await Cloud.synchronization();

        assert.equal(syncResult.ok, true, syncResult.error?.message);

        const cloud = gist.read();

        assert.equal(Object.hasOwn(cloud, 'pinnedTabs'), false);
        assert.deepEqual(cloud.containers, {});
    });
});

describe('A restore opens the pinned tabs the profile has not', () => {
    const onlyPinnedTabsOf = ({containers, pinnedTabs}) => ({groups: [], containers, pinnedTabs});

    test('The same address in another container', async t => {
        const {profile, background, pin, saveBackup, restoreBackup, pinnedTabs, containerIds: [workId, personalId]} = await startAddonWithPinnedTabs(t, [WORK, PERSONAL]);

        await pin(PINNED_URL, workId);

        const tabInPersonal = await pin(PINNED_URL, personalId);
        const backup = await saveBackup();

        await background.browser.tabs.remove(tabInPersonal.id);
        await profile.settled();

        await restoreBackup(onlyPinnedTabsOf(backup));

        assert.deepEqual(pinnedTabs().map(tab => [tab.url, tab.cookieStoreId]).toSorted(), [[PINNED_URL, workId], [PINNED_URL, personalId]].toSorted());
    });

    test('A pinned tab the profile has already', async t => {
        const {profile, background, pin, saveBackup, restoreBackup, pinnedTabs} = await startAddonWithPinnedTabs(t);
        const Constants = await background.import('/js/constants.js');
        const Tabs = await background.import('/js/tabs.js');

        await pin(PINNED_URL);
        await Tabs.create({url: 'https://example.com/pinned-in-temporary', pinned: true, cookieStoreId: Constants.TEMPORARY_CONTAINER});
        await profile.settled();

        const backup = await saveBackup();
        const pinnedTabsBefore = pinnedTabs();

        assert.deepEqual(backup.pinnedTabs.map(tab => tab.cookieStoreId), [undefined, Constants.TEMPORARY_CONTAINER]);

        await restoreBackup(onlyPinnedTabsOf(backup));

        assert.deepEqual(pinnedTabs().map(tab => tab.id), pinnedTabsBefore.map(tab => tab.id));
    });

    test('A pinned tab open in a container that is gone', async t => {
        const {profile, background, pin, saveBackup, restoreBackup, pinnedTabs, containerIds: [goneId]} = await startAddonWithPinnedTabs(t, [WORK]);
        const pinnedTab = await pin(PINNED_URL, goneId);

        await background.browser.contextualIdentities.remove(goneId);
        await profile.settled();

        const backup = await saveBackup();

        await restoreBackup(onlyPinnedTabsOf(backup));

        assert.deepEqual(pinnedTabs().map(tab => tab.id), [pinnedTab.id]);
    });

    test('A backup that does not describe a container, restored twice', async t => {
        const {profile, restoreBackup, startAgain, pinnedTabs} = await startAddonWithPinnedTabs(t);
        const {temporaryContainerTitle} = await loadFreshData(t);
        const backup = {groups: [], pinnedTabs: [{url: PINNED_URL, title: 'Pinned', cookieStoreId: ID_IN_BACKUP}]};

        await restoreBackup(backup);

        const {restoreBackup: restoreBackupAgain} = await startAgain();

        await restoreBackupAgain(backup);

        const [container] = profile.snapshot().containers;

        assert.deepEqual(pinnedTabs().map(tab => [tab.url, tab.cookieStoreId]), [[PINNED_URL, container.cookieStoreId]]);
        assert.equal(container.name.startsWith(temporaryContainerTitle), true, container.name);
    });
});

describe('A tab of an archived group outlives its container', () => {
    // the data of a new install with one archived group of two tabs, the first of them in the container `cookieStoreId`
    async function loadDataWithArchive(t, cookieStoreId) {
        const {create} = await launch(t).addon.background().import('/js/groups.js');
        const tabs = [{url: 'https://example.com/in-container', title: 'In', cookieStoreId}, {url: 'https://example.com/plain', title: 'Plain'}];

        return {...await loadFreshData(t), groups: [{...create('the-archive', 'Archive'), isArchive: true, tabs}]};
    }

    const containersOfArchive = profile => profile.snapshot().storage.local.groups[0].tabs.map(tab => tab.cookieStoreId);

    test('The container is removed while the add-on works', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const page = profile.addon.open(OPTIONS_PAGE); // before the start: the add-on meets its tab as it reads the tabs
        const [{cookieStoreId}] = await page.browser.contextualIdentities.query({});
        const Constants = await page.import('/js/constants.js');

        await page.browser.storage.local.set(await loadDataWithArchive(t, cookieStoreId));

        const background = await startBackground(profile);
        const PageTabs = await page.import('/js/tabs.js');
        const toldGroupIds = [];

        PageTabs.on('updated.group', ({groupId}) => toldGroupIds.push(groupId));

        assert.deepEqual(containersOfArchive(profile), [cookieStoreId, undefined]);

        await background.browser.contextualIdentities.remove(cookieStoreId);
        await profile.settled();

        assert.deepEqual(containersOfArchive(profile), [Constants.TEMPORARY_CONTAINER, undefined]);
        assert.deepEqual(toldGroupIds, ['the-archive']);
        assert.deepEqual(background.uncaught, []);
    });

    const GONE_ID = 'firefox-container-99';

    // the settings of the group decide, as for a tab of any other container: a group that reopens tabs in its container
    // takes the tab into it, and where the group keeps the container of a tab, a temporary one stands in for the gone one
    for (const [groupSettings, getGroupKeys, containerTitle, getExpectedId] of [
        ['the group reopens tabs in its container', aliveId => ({newTabContainer: aliveId, ifDifferentContainerReOpen: true}), 'the container of the group', aliveId => aliveId],
        ['the group has no container and reopens tabs', () => ({ifDifferentContainerReOpen: true}), 'no container', () => undefined],
        ['the group has a container and keeps the containers of tabs', aliveId => ({newTabContainer: aliveId}), 'a temporary container', (aliveId, Constants) => Constants.TEMPORARY_CONTAINER],
        ['the group has no container and keeps the containers of tabs', () => ({}), 'a temporary container', (aliveId, Constants) => Constants.TEMPORARY_CONTAINER],
        ['the container of the group is gone too', () => ({newTabContainer: GONE_ID}), 'a temporary container', (aliveId, Constants) => Constants.TEMPORARY_CONTAINER],
    ]) {
        for (const isRestore of [false, true]) {
            test(`${isRestore ? 'a restored backup does not describe the container' : 'the start finds the container gone'}, ${groupSettings}: the tab stays in the archive, in ${containerTitle}`, async t => {
                const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
                const page = profile.addon.open(OPTIONS_PAGE);
                const [{cookieStoreId: aliveId}] = await page.browser.contextualIdentities.query({});
                const Constants = await page.import('/js/constants.js');
                const data = await loadDataWithArchive(t, GONE_ID);

                Object.assign(data.groups[0], getGroupKeys(aliveId));

                await page.browser.storage.local.set(isRestore ? await loadFreshData(t) : data);
                await startBackground(profile);

                if (isRestore) {
                    const {sendMessageModule} = (await page.import('/js/messages.js')).connectToBackground('addon-data.test', []);

                    sendMessageModule('BG.restoreBackup', {groups: data.groups}, false); // no answer comes: the add-on reloads
                    await profile.settled();
                }

                const [tabInContainer, plainTab] = profile.snapshot().storage.local.groups[0].tabs;

                assert.deepEqual([tabInContainer.cookieStoreId, plainTab.cookieStoreId], [getExpectedId(aliveId, Constants), undefined]);
            });
        }
    }

    test('a restored backup describes the container, and the profile has the same one by another id: the tab of the archive names it by its id here', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const page = profile.addon.open(OPTIONS_PAGE);
        const [{cookieStoreId: idHere}] = await page.browser.contextualIdentities.query({});

        await startBackground(profile);

        const {groups} = await loadDataWithArchive(t, GONE_ID);
        const {sendMessageModule} = (await page.import('/js/messages.js')).connectToBackground('addon-data.test', []);

        // no answer comes: the add-on reloads
        sendMessageModule('BG.restoreBackup', {groups, containers: {[GONE_ID]: {name: 'Work', icon: 'briefcase', color: 'orange', cookieStoreId: GONE_ID}}}, false);
        await profile.settled();

        assert.deepEqual(profile.snapshot().storage.local.groups[0].tabs.map(tab => tab.cookieStoreId), [idHere, undefined]);
    });

    test('The removal of an archived group is undone', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const page = profile.addon.open(OPTIONS_PAGE);
        const [{cookieStoreId}] = await page.browser.contextualIdentities.query({});
        const Constants = await page.import('/js/constants.js');

        await page.browser.storage.local.set(await loadDataWithArchive(t, cookieStoreId));

        const background = await startBackground(profile);
        const Groups = await background.import('/js/groups.js');

        await Groups.remove('the-archive');
        await background.browser.contextualIdentities.remove(cookieStoreId);
        await profile.settled();

        await Groups.restore('the-archive');
        await profile.settled();

        assert.deepEqual(profile.snapshot().storage.local.groups[0].tabs.map(tab => tab.cookieStoreId), [Constants.TEMPORARY_CONTAINER, undefined]);
        assert.deepEqual(background.uncaught, []);
    });

    test('the start finds the container gone: the sync passes, and the tab taken out of the archive opens in a temporary container', async t => {
        const stored = {...await loadDataWithArchive(t, GONE_ID), syncOptionsLocation: 'local', githubGistToken: GIST_TOKEN};
        const {profile, background} = await startAddon(t, stored);
        const Constants = await background.import('/js/constants.js');
        const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');

        serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});

        const syncResult = await Cloud.synchronization();

        assert.equal(syncResult.ok, true, syncResult.error?.message);

        const Groups = await background.import('/js/groups.js');
        const Containers = await background.import('/js/containers.js');

        await Groups.archiveToggle('the-archive');
        await profile.settled();

        const {group} = await Groups.load('the-archive', true);

        assert.deepEqual(group.tabs.map(tab => [tab.url, Containers.isTemporary(tab.cookieStoreId)]), [
            ['https://example.com/in-container', true],
            ['https://example.com/plain', false],
        ]);
    });
});

describe('The data that leaves the add-on names no container that is gone', () => {
    const IN_CONTAINER_URL = 'https://example.com/in-container';
    const PLAIN_URL = 'https://example.com/plain';
    const urlsWithContainers = tabs => tabs.map(tab => [tab.url, tab.cookieStoreId]);

    // the add-on at work with a group of two open tabs, the first of them in a container an extension then removes: the
    // browser leaves such a tab open, under the id of the removed container (docs/BEHAVIOR-CREATE-TABS.md §60)
    async function startAddonWithTabOfGoneContainer(t, stored = {}) {
        const profile = launch(t, {
            containers: [{name: 'Gone', icon: 'briefcase', color: 'orange'}, {name: 'Alive', icon: 'fruit', color: 'red'}],
            storage: {local: {...await loadFreshData(t), ...stored}},
        });
        const background = await startBackground(profile);
        const Constants = await background.import('/js/constants.js');
        const Groups = await background.import('/js/groups.js');
        const [{cookieStoreId: goneId}, {cookieStoreId: aliveId}] = await background.browser.contextualIdentities.query({});
        const tabInContainer = await background.browser.tabs.create({url: IN_CONTAINER_URL, cookieStoreId: goneId, active: false});
        const plainTab = await background.browser.tabs.create({url: PLAIN_URL, active: false});

        await profile.settled();

        const group = await Groups.add(undefined, [tabInContainer.id, plainTab.id], 'Open');

        await background.browser.contextualIdentities.remove(goneId);
        await profile.settled();

        const containerOfOpenTab = async () => (await background.browser.tabs.get(tabInContainer.id)).cookieStoreId;

        return {profile, background, Constants, Groups, group, goneId, aliveId, containerOfOpenTab};
    }

    // the two ends of the settings of a group: the tab is taken into the container of the group, or its own one is kept
    const groupTitleOf = groupReopens => `the group ${groupReopens ? 'that reopens tabs in its container' : 'that keeps the containers of tabs'}`;
    const containerTitleOf = groupReopens => groupReopens ? 'the container of the group' : 'a temporary container';
    const reopenIn = cookieStoreId => ({newTabContainer: cookieStoreId, ifDifferentContainerReOpen: true});

    for (const groupReopens of [false, true]) {
        const groupTitle = groupTitleOf(groupReopens);
        const containerTitle = containerTitleOf(groupReopens);

        test(`${groupTitle}, a sync: it passes, the cloud names the tab by ${containerTitle} and describes no container that is gone, and the tab itself stays as it is`, async t => {
            const {profile, background, Constants, Groups, group, goneId, aliveId, containerOfOpenTab} = await startAddonWithTabOfGoneContainer(t, {syncOptionsLocation: 'local', githubGistToken: GIST_TOKEN});
            const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
            const gist = serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});

            if (groupReopens) {
                await Groups.update(group.id, reopenIn(aliveId));
            }

            const syncResult = await Cloud.synchronization();

            assert.equal(syncResult.ok, true, syncResult.error?.message);

            const {groups: [groupInCloud], containers} = gist.read();
            // the cloud names a container by an id of its own: the name it describes it by
            const containerOfTabInCloud = containers[groupInCloud.tabs[0].cookieStoreId]?.name ?? groupInCloud.tabs[0].cookieStoreId;

            assert.deepEqual(groupInCloud.tabs.map(tab => tab.url), [IN_CONTAINER_URL, PLAIN_URL]);
            assert.equal(containerOfTabInCloud, groupReopens ? 'Alive' : Constants.TEMPORARY_CONTAINER);
            assert.deepEqual(Object.values(containers).map(container => container.name), groupReopens ? ['Alive'] : []);
            assert.equal(await containerOfOpenTab(), goneId);
        });

        test(`An open tab of a container that is gone: ${groupReopens ? 'reopens tabs in its container' : 'keeps the containers of tabs'}`, async t => {
            const {background, Constants, Groups, group, aliveId} = await startAddonWithTabOfGoneContainer(t);
            const AddonData = await background.import('/js/addon-data.js');

            if (groupReopens) {
                await Groups.update(group.id, reopenIn(aliveId));
            }

            const {groups: [groupOfBackup], containers} = await AddonData.load({withPinnedTabs: true});

            assert.equal(groupOfBackup.tabs[0].cookieStoreId, groupReopens ? aliveId : Constants.TEMPORARY_CONTAINER);
            assert.deepEqual(Object.values(containers).map(container => container.name), groupReopens ? ['Alive'] : []);
        });
    }

    for (const groupReopens of [false, true]) {
        test(`${groupTitleOf(groupReopens)} is archived, then another container is created: the tab stays in the archive, in ${containerTitleOf(groupReopens)}`, async t => {
            const {profile, background, Constants, Groups, group, aliveId} = await startAddonWithTabOfGoneContainer(t);

            if (groupReopens) {
                await Groups.update(group.id, reopenIn(aliveId));
            }

            await Groups.archiveToggle(group.id);
            await profile.settled();

            await background.browser.contextualIdentities.create({name: 'Another', icon: 'tree', color: 'green'});
            await profile.settled();

            const [archivedGroup] = profile.snapshot().storage.local.groups;

            assert.deepEqual(urlsWithContainers(archivedGroup.tabs), [
                [IN_CONTAINER_URL, groupReopens ? aliveId : Constants.TEMPORARY_CONTAINER],
                [PLAIN_URL, undefined],
            ]);
            assert.deepEqual(background.uncaught, []);
        });

        test(`${groupTitleOf(groupReopens)} is removed, and the removal is undone: the tab comes back, in ${containerTitleOf(groupReopens)}`, async t => {
            const {profile, background, Groups, group, aliveId} = await startAddonWithTabOfGoneContainer(t);
            const Containers = await background.import('/js/containers.js');

            if (groupReopens) {
                await Groups.update(group.id, reopenIn(aliveId));
            }

            await Groups.remove(group.id);
            await profile.settled();

            await Groups.restore(group.id);
            await profile.settled();

            const {group: restoredGroup} = await Groups.load(group.id, true);
            const {cookieStoreId} = restoredGroup.tabs.find(tab => tab.url === IN_CONTAINER_URL);

            assert.deepEqual(restoredGroup.tabs.map(tab => tab.url).toSorted(), [IN_CONTAINER_URL, PLAIN_URL]);
            assert.equal(groupReopens ? cookieStoreId === aliveId : Containers.isTemporary(cookieStoreId), true);
            assert.deepEqual(background.uncaught, []);
        });
    }

    test('The default group names a container that is gone', async t => {
        const {profile, background} = await startAddon(t, {...await loadFreshData(t), syncOptionsLocation: 'local', githubGistToken: GIST_TOKEN});
        const Constants = await background.import('/js/constants.js');
        const Settings = await background.import('/js/settings.js');
        const AddonData = await background.import('/js/addon-data.js');
        const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
        const gist = serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});
        const goneId = 'firefox-container-99';

        // the setting before the cleaning has had its turn: it names a container that is gone
        await Settings.save({defaultGroupProps: {newTabContainer: goneId, excludeContainersForReOpen: [goneId], isSticky: true}});
        await profile.settled();

        const {defaultGroupProps, containers} = await AddonData.load({withPinnedTabs: true});

        assert.deepEqual(defaultGroupProps, {isSticky: true});
        assert.deepEqual(containers, {});

        const syncResult = await Cloud.synchronization();

        assert.equal(syncResult.ok, true, syncResult.error?.message);
        assert.deepEqual(gist.read().defaultGroupProps, {isSticky: true});
    });
});

describe('A backup file holds its keys in one order', () => {
    const SUB_GROUP = {id: 'abcd1234', title: 'Sub', collapsed: false, color: 'blue'};

    const loadGroupKeys = async t => Object.keys(await loadNewGroup(t, 'A new group'));

    // the file the export button of the options page saves: the fresh data with `stored` over it, and a pinned tab
    async function saveBackup(t, stored) {
        const profile = launch(t, {
            storage: {local: {...await loadFreshData(t), ...stored}},
            windows: [{tabs: [{url: 'https://example.com/pinned', pinned: true}, {}]}],
        });
        const page = profile.addon.open(OPTIONS_PAGE);

        await startBackground(profile);

        const {postMessage} = (await page.import('/js/messages.js')).connectToBackground('addon-data.test', []);

        postMessage('create-backup', {includeFavIconUrl: true, includeThumbnail: true});
        await profile.settled();
        profile.user.answerSaveAs(true);
        await profile.settled();

        const [backupFile] = profile.downloadedFiles.values();

        return JSON.parse(await backupFile.text());
    }

    // an archived group keeps its tabs in the storage
    async function saveBackupOfReversedData(t) {
        const group = await loadNewGroup(t, 'Reversed', {isArchive: true, subGroups: [SUB_GROUP], tabs: [
            reversed({url: 'https://example.com/a', title: 'A', subGroupId: SUB_GROUP.id, favIconUrl: ICON, thumbnail: ICON, lastAccessed: 5}),
            reversed({url: 'https://example.com/b', title: 'B', favIconUrl: ICON, lastAccessed: 6, openerOffset: -1}),
        ]});

        const {hotkeys} = await loadFreshData(t);

        return saveBackup(t, {
            defaultGroupProps: {isSticky: true, prependTitleToWindow: true, iconViewType: 'title'},
            groups: [reversed(group)],
            hotkeys: hotkeys.map(reversed),
            browserSettings: {verticalTabs: true, newTabPosition: 'atEnd'},
        });
    }

    test('The order of the keys: the data', async t => {
        const backup = await saveBackupOfReversedData(t);
        const settingKeys = Object.keys(await loadFreshData(t)).filter(key => key !== 'version' && key !== 'groups');

        assert.deepEqual(Object.keys(backup), ['version', 'groups', ...settingKeys, 'containers', 'pinnedTabs']);
    });

    test('The order of the keys: a group, the default group', async t => {
        const backup = await saveBackupOfReversedData(t);
        const groupKeys = await loadGroupKeys(t);

        assert.deepEqual(backup.groups.map(group => Object.keys(group)), [groupKeys]);
        assert.deepEqual(Object.keys(backup.defaultGroupProps), ['iconViewType', 'prependTitleToWindow', 'isSticky']);
    });

    test('The order of the keys: a saved tab', async t => {
        const backup = await saveBackupOfReversedData(t);
        const tabs = [...backup.groups[0].tabs, ...backup.pinnedTabs];

        assert.deepEqual(Object.keys(backup.groups[0].tabs[0]), ['url', 'title', 'subGroupId', 'favIconUrl', 'thumbnail', 'lastAccessed']);
        assert.deepEqual(Object.keys(backup.groups[0].tabs[1]), ['url', 'title', 'favIconUrl', 'lastAccessed', 'openerOffset']);

        for (const tab of tabs) {
            assert.deepEqual(Object.keys(tab), TAB_KEYS.filter(key => Object.hasOwn(tab, key)));
        }
    });

    test('The order of the keys: an item of `hotkeys`', async t => {
        const backup = await saveBackupOfReversedData(t);

        assert.deepEqual(backup.hotkeys, (await loadFreshData(t)).hotkeys);
        assert.equal(backup.hotkeys.length > 0, true);

        for (const hotkey of backup.hotkeys) {
            assert.deepEqual(Object.keys(hotkey), ['value', 'action', 'groupId']);
        }
    });

    test('The order of the keys: `browserSettings`', async t => {
        const backup = await saveBackupOfReversedData(t);

        assert.deepEqual(backup.browserSettings, {newTabPosition: 'atEnd', verticalTabs: true});
        assert.deepEqual(Object.keys(backup.browserSettings), ['newTabPosition', 'verticalTabs']);
    });

    test('A group of the storage in another order', async t => {
        const backup = await saveBackup(t, {groups: [reversed(await loadNewGroup(t, 'Reversed'))]});

        assert.deepEqual(Object.keys(backup.groups[0]), await loadGroupKeys(t));
    });

    test('A key that is not of the format', async t => {
        const backup = await saveBackup(t, {groups: [{testKey: true, ...await loadNewGroup(t, 'With a key of its own')}]});

        assert.deepEqual(Object.keys(backup.groups[0]), [...await loadGroupKeys(t), 'testKey']);
    });

    test('A backup through the host', async t => {
        const group = await loadNewGroup(t, 'Reversed');
        const startTime = Date.UTC(2026, 10, 1, 12);
        const profile = launch(t, {
            time: startTime,
            permissions: ['nativeMessaging'], // without it the start moves the backup to the downloads
            storage: {local: {...await loadFreshData(t), groups: [reversed(group)], autoBackupLocation: 'host'}},
            // two days ago: the alarm of the auto backup runs at the start
            localStorage: {'Background/autoBackupLastTimeStamp': JSON.stringify(startTime - 2 * 24 * 60 * 60 * 1000)},
            // an auto backup without an open tab of a group is skipped
            windows: [{tabs: [{url: 'https://example.com/a', session: {groupId: group.id}}]}],
        });
        const background = profile.addon.background();
        const Constants = await background.import('/js/constants.js');
        const savedByHost = [];

        profile.host(Constants.HOST.NAME, message => {
            if (message.action === 'get-version') {
                return {ok: true, data: Constants.HOST.VERSION};
            }

            if (message.action === 'save-backup') {
                savedByHost.push(message.data);
            }

            return {ok: true};
        });

        await background.import('/background.js');
        await profile.settled();
        await profile.wait(10 * 60 * 1000);

        assert.equal(savedByHost.length, 1);

        const [data] = savedByHost;
        const settingKeys = Object.keys(await loadFreshData(t)).filter(key => key !== 'version' && key !== 'groups');

        assert.deepEqual(Object.keys(data), ['version', 'groups', ...settingKeys, 'containers']);
        assert.deepEqual(Object.keys(data.groups[0]), await loadGroupKeys(t));
        assert.deepEqual(data.groups[0].tabs.map(tab => tab.url), ['https://example.com/a']);
    });
});

describe('The inside of the migration', () => {
    // `migrate` with the places of the data it takes, in a background that has not started
    async function loadMigration(t) {
        const background = launch(t).addon.background();
        const {default: migrate, createFreshData} = await background.import('/js/migration.js');
        const {DATA_PLACE} = await background.import('/js/constants.js');

        return {migrate, createFreshData, DATA_PLACE};
    }

    test('the guard of the migration: data of an older format with nothing but groups has, after `migrate`, exactly the keys of the fresh data, and `migrate` leaves the fresh data as it is', async t => {
        const {migrate, createFreshData, DATA_PLACE} = await loadMigration(t);

        const {data: migratedData} = await migrate({version: '5.3', groups: []}, DATA_PLACE.STORAGE);
        const freshResult = await migrate(createFreshData(), DATA_PLACE.STORAGE);

        // an entry of the migration that forgot a key of its format fails here
        assert.deepEqual(Object.keys(migratedData).toSorted(), Object.keys(createFreshData()).toSorted());
        assert.deepEqual([freshResult.migrated, freshResult.data], [false, createFreshData()]);
    });

    test('a place that is not a place of the data: `migrate` throws', async t => {
        const {migrate, createFreshData} = await loadMigration(t);

        muteConsole(t);

        await assert.rejects(migrate(createFreshData(), 'nowhere'));
        await assert.rejects(migrate(createFreshData()));
    });

    test('a backup file without `version`, with `groups` that is no list or with a group without a list of tabs: `migrate` answers with the error of a wrong backup and runs no entry', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);
        const group = {id: 'the-group-of-the-file', title: 'Group', tabs: []};
        const {tabs, ...groupWithoutTabs} = group;

        const wrongFiles = {
            'no version': {groups: [group]},
            'groups that is no list': {version: '5.3', groups: {}},
            'a group without a list of tabs': {version: '5.3', groups: [groupWithoutTabs]},
        };

        for (const [name, data] of Object.entries(wrongFiles)) {
            const result = await migrate(structuredClone(data), DATA_PLACE.FILE);

            assert.deepEqual([result.error, result.migrated, result.data], ['invalidBackupFile', false, data], name);
        }

        // a file that has all of it is taken
        const result = await migrate({version: '5.3', groups: [structuredClone(group)]}, DATA_PLACE.FILE);

        assert.deepEqual([result.error, result.migrated, result.data.version], [null, true, MANIFEST.version]);
    });

    test('data newer than the add-on with `groups` that is no list, in a backup file and in the cloud: `migrate` asks to update the add-on, not that the data is wrong, and runs no entry', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);
        const data = {version: `${ADDON_MAJOR + 1}.0`, groups: {}};

        for (const place of [DATA_PLACE.FILE, DATA_PLACE.CLOUD]) {
            const result = await migrate(structuredClone(data), place);

            assert.deepEqual([result.error, result.migrated, result.data], ['updateAddonToLatestVersion', false, data], place);
        }
    });

    // the add-on has one entry, so the rules of several are seen on entries of the test: data of the major 3, entries to 4 and 5
    test('an entry gets the data the previous entry left, without the keys the previous entry retired', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);
        let dataOfSecondEntry = null;

        const entries = [
            {version: '4', remove: ['a'], migration(data) { data.b = data.a; }},
            {version: '5', migration(data) { dataOfSecondEntry = structuredClone(data); }},
        ];

        await migrate({version: '3.0', groups: [], a: 1}, DATA_PLACE.STORAGE, entries);

        assert.deepEqual([Object.hasOwn(dataOfSecondEntry, 'a'), dataOfSecondEntry.b], [false, 1]);
    });

    test('a key one entry adds and a later entry retires is not in the migrated data', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);
        let valueForSecondEntry = null;

        const entries = [
            {version: '4', migration(data) { data.b = 1; }},
            {version: '5', remove: ['b'], migration(data) { valueForSecondEntry = data.b; }},
        ];

        const result = await migrate({version: '3.0', groups: []}, DATA_PLACE.STORAGE, entries);

        assert.equal(valueForSecondEntry, 1); // the later entry still gets the key: it is the one that retires it
        // the storage never held it, so there is nothing to remove there
        assert.deepEqual([Object.hasOwn(result.data, 'b'), result.keysToRemove], [false, []]);
    });

    test('a key one entry retires and a later entry adds anew stays in the migrated data and is not named for the removal from the storage', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);

        const entries = [
            {version: '4', remove: ['c']},
            {version: '5', migration(data) { data.c = 'new'; }},
        ];

        const result = await migrate({version: '3.0', groups: [], c: 'old'}, DATA_PLACE.STORAGE, entries);

        assert.deepEqual([result.data.c, result.keysToRemove], ['new', []]);
    });

    test('a key the function of an entry deleted itself is named for the removal from the storage', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);

        const entries = [
            {version: '4', migration(data) { delete data.d; }},
        ];

        const result = await migrate({version: '3.0', groups: [], d: 1}, DATA_PLACE.STORAGE, entries);

        assert.deepEqual(result.keysToRemove, ['d']);
    });

    test('the function of an entry is called without `this`: it cannot reach its own description', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);
        let thisOfFunction = 'the function was not called';

        const entries = [
            {version: '4', remove: [], migration() { thisOfFunction = this; }},
        ];

        await migrate({version: '3.0', groups: []}, DATA_PLACE.STORAGE, entries);

        assert.equal(thisOfFunction, null);
    });

    test('a backup file with nothing but `version` and `groups` holds nothing else after `migrate`', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);

        const {data} = await migrate({version: '5.3', groups: []}, DATA_PLACE.FILE);

        assert.deepEqual(Object.keys(data).toSorted(), ['groups', 'version']);
    });

    test('a group of a backup file with nothing but `id`, `title` and `tabs` holds nothing else after `migrate`', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);

        const {data} = await migrate({version: '5.3', groups: [{id: 1, title: 'Group', tabs: []}]}, DATA_PLACE.FILE);

        assert.deepEqual(Object.keys(data.groups[0]).toSorted(), ['id', 'tabs', 'title']);
    });

    for (const version of OLD_VERSIONS) {
        test(`a backup file of ${version} holds, after \`migrate\`, every setting but those its version did not have, and its group no key of the cloud`, async t => {
            const {migrate, createFreshData, DATA_PLACE} = await loadMigration(t);
            const settingsNotHeld = loadSettingsNotHeld(version);
            const keysOfFreshData = Object.keys(createFreshData());

            const {data} = await migrate(loadOldData(version), DATA_PLACE.FILE);

            assert.deepEqual(Object.keys(data).toSorted(), keysOfFreshData.filter(key => !settingsNotHeld.includes(key)).toSorted());
            assert.deepEqual([Object.hasOwn(data.groups[0], 'uploadToCloud'), Object.hasOwn(data.groups[0], 'subGroups')], [false, false]);
        });
    }

    test('the cloud with nothing but `version` and `groups` holds nothing else after `migrate`', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);

        const {data} = await migrate({version: '5.3', groups: []}, DATA_PLACE.CLOUD);

        assert.deepEqual(Object.keys(data).toSorted(), ['groups', 'version']);
    });

    test('a group of the cloud with nothing but `id`, `title` and `tabs` holds nothing else after `migrate`', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);

        const {data} = await migrate({version: '5.3', groups: [{id: 1, title: 'Group', tabs: []}]}, DATA_PLACE.CLOUD);

        assert.deepEqual(Object.keys(data.groups[0]).toSorted(), ['id', 'tabs', 'title']);
    });

    for (const version of OLD_VERSIONS) {
        test(`the cloud of ${version} holds, after \`migrate\`, what a backup file of ${version} holds`, async t => {
            const {migrate, DATA_PLACE} = await loadMigration(t);

            const {data: file} = await migrate(loadOldData(version), DATA_PLACE.FILE);
            const {data: cloud} = await migrate(loadOldData(version), DATA_PLACE.CLOUD);

            assert.deepEqual(cloud, file);
        });
    }

    // `tabsToRestore`: the tabs of closed windows the add-on is still to bring back; `1` is the id the group had before 6
    const GROUP_OF_STORAGE = {id: 1, title: 'Group', iconColor: '#ff0000', tabs: []};
    const tabToRestoreOf = groupId => ({id: 10, url: 'https://example.com/', title: 'Example', groupId});

    test('`tabsToRestore` with a tab of a group that exists stays in the migrated data, in the format of the add-on', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);
        const stored = {version: '5.3', groups: [structuredClone(GROUP_OF_STORAGE)], tabsToRestore: [tabToRestoreOf(GROUP_OF_STORAGE.id)]};

        const {data, keysToRemove} = await migrate(stored, DATA_PLACE.STORAGE);
        const [tabToRestore] = data.tabsToRestore;

        assert.equal(data.tabsToRestore.length, 1);
        assert.deepEqual([tabToRestore.url, tabToRestore.groupId, Object.hasOwn(tabToRestore, 'id')], ['https://example.com/', data.groups[0].id, false]);
        assert.equal(keysToRemove.includes('tabsToRestore'), false);
    });

    test('`tabsToRestore` with tabs of groups that are gone leaves the migrated data and is named for the removal from the storage', async t => {
        const {migrate, DATA_PLACE} = await loadMigration(t);
        const stored = {version: '5.3', groups: [structuredClone(GROUP_OF_STORAGE)], tabsToRestore: [tabToRestoreOf(7)]};

        const {data, keysToRemove} = await migrate(stored, DATA_PLACE.STORAGE);

        assert.deepEqual([Object.hasOwn(data, 'tabsToRestore'), keysToRemove.includes('tabsToRestore')], [false, true]);
    });
});

// the area keeps the token and the file name of the gist; its list of entries is empty, so every test gives its own
describe('The inside of the migration of the area of Firefox Sync', () => {
    async function loadSyncMigration(t) {
        const {migrateSyncData} = await launch(t).addon.background().import('/js/migration.js');

        return migrateSyncData;
    }

    const OLDER_VERSION = '5.0';
    const areaOf = (version, more = {}) => ({version, githubGistToken: 'the-token', ...more});

    test('an entry gets the data the previous entry left, without the keys the previous entry retired', async t => {
        const migrateSyncData = await loadSyncMigration(t);
        let dataOfSecondEntry = null;

        const entries = [
            {version: '4', remove: ['a'], migration(data) { data.b = data.a; }},
            {version: '5', migration(data) { dataOfSecondEntry = structuredClone(data); }},
        ];

        await migrateSyncData(areaOf(OLDER_VERSION, {a: 1}), entries);

        assert.deepEqual([Object.hasOwn(dataOfSecondEntry, 'a'), dataOfSecondEntry.b], [false, 1]);
    });

    test('a key one entry adds and a later entry retires is not in the migrated data', async t => {
        const migrateSyncData = await loadSyncMigration(t);
        let valueForSecondEntry = null;

        const entries = [
            {version: '4', migration(data) { data.b = 1; }},
            {version: '5', remove: ['b'], migration(data) { valueForSecondEntry = data.b; }},
        ];

        const result = await migrateSyncData(areaOf(OLDER_VERSION), entries);

        assert.equal(valueForSecondEntry, 1);
        assert.deepEqual([Object.hasOwn(result.data, 'b'), result.keysToRemove], [false, []]);
    });

    test('a key one entry retires and a later entry adds anew stays in the migrated data and is not named for the removal from the area', async t => {
        const migrateSyncData = await loadSyncMigration(t);

        const entries = [
            {version: '4', remove: ['c']},
            {version: '5', migration(data) { data.c = 'new'; }},
        ];

        const result = await migrateSyncData(areaOf(OLDER_VERSION, {c: 'old'}), entries);

        assert.deepEqual([result.data.c, result.keysToRemove], ['new', []]);
    });

    test('a key the function of an entry deleted itself is named for the removal from the area', async t => {
        const migrateSyncData = await loadSyncMigration(t);

        const entries = [
            {version: '4', migration(data) { delete data.d; }},
        ];

        const result = await migrateSyncData(areaOf(OLDER_VERSION, {d: 1}), entries);

        assert.deepEqual(result.keysToRemove, ['d']);
    });

    test('the function of an entry is called without `this`: it cannot reach its own description', async t => {
        const migrateSyncData = await loadSyncMigration(t);
        let thisOfFunction = 'the function was not called';

        const entries = [
            {version: '4', remove: [], migration() { thisOfFunction = this; }},
        ];

        await migrateSyncData(areaOf(OLDER_VERSION), entries);

        assert.equal(thisOfFunction, null);
    });

    // a key of an older form may come back from another device whatever `version` says (docs/DESIGN-DATA.md §7)
    test('the entries run whatever the version of the area says', async t => {
        const migrateSyncData = await loadSyncMigration(t);

        const entries = [
            {version: '4', remove: ['oldToken'], migration(data) { data.githubGistToken = data.oldToken; }},
        ];

        const result = await migrateSyncData(areaOf(MANIFEST.version, {oldToken: 'the-old-token'}), entries);

        assert.deepEqual([result.migrated, result.data.githubGistToken, result.keysToRemove], [true, 'the-old-token', ['oldToken']]);
    });

    test('entries that change nothing: the area is not migrated, and its version stays', async t => {
        const migrateSyncData = await loadSyncMigration(t);
        let hasRun = false;

        const entries = [
            {version: '4', remove: ['absentKey'], migration() { hasRun = true; }},
        ];

        const result = await migrateSyncData(areaOf(OLDER_VERSION), entries);

        assert.deepEqual([hasRun, result.migrated, result.data, result.keysToRemove], [true, false, areaOf(OLDER_VERSION), []]);
    });

    test('entries that change the area: it is migrated and marked with the version of the add-on', async t => {
        const migrateSyncData = await loadSyncMigration(t);

        const entries = [
            {version: '4', migration(data) { data.githubGistFileName = 'file.json'; }},
        ];

        const result = await migrateSyncData(areaOf(OLDER_VERSION), entries);

        assert.deepEqual([result.migrated, result.data], [true, areaOf(MANIFEST.version, {githubGistFileName: 'file.json'})]);
    });

    test('an empty area: no entry runs', async t => {
        const migrateSyncData = await loadSyncMigration(t);
        let hasRun = false;

        const result = await migrateSyncData({}, [{version: '4', migration(data) { hasRun = true; data.b = 1; }}]);

        assert.deepEqual([hasRun, result.migrated, result.error, result.data], [false, false, null, {}]);
    });

    test('an area newer than the add-on: no entry runs, and the answer asks to update the add-on', async t => {
        const migrateSyncData = await loadSyncMigration(t);
        const area = areaOf(`${ADDON_MAJOR + 1}.0`);
        let hasRun = false;

        const result = await migrateSyncData(structuredClone(area), [{version: '4', migration() { hasRun = true; }}]);

        assert.deepEqual([hasRun, result.error, result.migrated, result.data], [false, 'updateAddonToLatestVersion', false, area]);
    });
});

describe('`AddonData.sortKeys`: the order of the keys of the data that leaves the add-on', () => {
    const importAddonData = t => launch(t).addon.background().import('/js/addon-data.js');

    // a write into a frozen object throws
    function deepFreeze(value) {
        if (value === Object(value)) {
            Object.values(value).forEach(deepFreeze);
            Object.freeze(value);
        }

        return value;
    }

    const createTab = () => Object.fromEntries(TAB_KEYS.map(key => [key, `the value of ${key}`]));

    test('the data is sorted in place: `sortKeys` gives the object it got', async t => {
        const AddonData = await importAddonData(t);
        const data = reversed({...await loadFreshData(t), containers: {}});

        assert.equal(AddonData.sortKeys(data), data);
    });

    test('the keys a list knows stand in its order, the others after them, by their names', async t => {
        const AddonData = await importAddonData(t);
        const freshData = await loadFreshData(t);
        const settingKeys = Object.keys(freshData).filter(key => key !== 'version' && key !== 'groups');
        const data = {zebra: 1, pinnedTabs: [], ...reversed({...freshData, containers: {}}), apple: 2};

        AddonData.sortKeys(data);

        assert.deepEqual(Object.keys(data), ['version', 'groups', ...settingKeys, 'containers', 'apple', 'pinnedTabs', 'zebra']);
    });

    test('data whose keys stand in the order gets no write: frozen data passes, and so does data without a key of a list', async t => {
        const AddonData = await importAddonData(t);
        const group = {...await loadNewGroup(t, 'In the order'), tabs: [createTab(), {url: 'https://example.com/', lastAccessed: 5}], testKey: true};
        const {iconColor, ...groupWithoutKey} = group;
        const data = {
            version: '6.0',
            groups: [group, groupWithoutKey],
            defaultGroupProps: {iconViewType: 'title', isSticky: true},
            browserSettings: {newTabPosition: 'atEnd', verticalTabs: true},
            hotkeys: [{value: 'Ctrl+Backquote', action: 'load-next-group', groupId: null, testKey: true}, {value: 'F2', groupId: null}],
            containers: {},
            pinnedTabs: [],
        };

        AddonData.sortKeys(deepFreeze(data));
    });

    test('an item of `hotkeys` is sorted by the keys of a default hotkey, the others after them, by their names; `browserSettings` by the names of its keys', async t => {
        const AddonData = await importAddonData(t);
        const freshData = await loadFreshData(t);
        const hotkeyKeys = Object.keys(freshData.hotkeys[0]);
        const sortedHotkeys = [{...freshData.hotkeys[0], apple: 1, zebra: 2}, freshData.hotkeys[1]];
        const data = {
            ...freshData,
            hotkeys: [{zebra: 2, ...reversed(freshData.hotkeys[0]), apple: 1}, reversed(freshData.hotkeys[1])],
            browserSettings: {verticalTabs: true, newTabPosition: 'atEnd'},
            containers: {},
        };

        AddonData.sortKeys(data);

        assert.deepEqual(hotkeyKeys, ['value', 'action', 'groupId']);
        assert.deepEqual(data.hotkeys.map(hotkey => Object.keys(hotkey)), [[...hotkeyKeys, 'apple', 'zebra'], hotkeyKeys]);
        assert.deepEqual(data.hotkeys, sortedHotkeys);
        assert.deepEqual(Object.keys(data.browserSettings), ['newTabPosition', 'verticalTabs']);
        assert.deepEqual(data.browserSettings, {newTabPosition: 'atEnd', verticalTabs: true});
    });

    test('the top level, the default group, each group and each of its tabs are sorted, and every value stays', async t => {
        const AddonData = await importAddonData(t);
        const freshData = await loadFreshData(t);
        const groups = [
            await loadNewGroup(t, 'First', {tabs: [createTab(), createTab()]}),
            await loadNewGroup(t, 'Second', {isArchive: true, tabs: [createTab()]}),
        ];
        const sortedData = {...freshData, groups, defaultGroupProps: {iconViewType: 'title', isSticky: true}, containers: {}};
        const data = reversed({
            ...sortedData,
            groups: groups.map(group => reversed({...group, tabs: group.tabs.map(reversed)})),
            defaultGroupProps: reversed(sortedData.defaultGroupProps),
        });

        AddonData.sortKeys(data);

        const settingKeys = Object.keys(freshData).filter(key => key !== 'version' && key !== 'groups');
        const groupKeys = Object.keys(groups[0]);

        assert.deepEqual(Object.keys(data), ['version', 'groups', ...settingKeys, 'containers']);
        assert.deepEqual(Object.keys(data.defaultGroupProps), ['iconViewType', 'isSticky']);
        assert.deepEqual(data.groups.map(group => Object.keys(group)), [groupKeys, groupKeys]);
        assert.deepEqual(data.groups.flatMap(group => group.tabs.map(tab => Object.keys(tab))), [TAB_KEYS, TAB_KEYS, TAB_KEYS]);
        assert.deepEqual(data, sortedData);
    });

    test('a record of the cloud without tabs, `{id, uploadToCloud: false}`, is sorted as a group', async t => {
        const AddonData = await importAddonData(t);
        const data = {
            version: '6.0',
            groups: [{uploadToCloud: false, id: 'a-local-only-group-of-another-device'}],
            defaultGroupProps: {},
            browserSettings: {},
            hotkeys: [],
        };

        AddonData.sortKeys(data);

        assert.deepEqual(data.groups, [{id: 'a-local-only-group-of-another-device', uploadToCloud: false}]);
        assert.deepEqual(Object.keys(data.groups[0]), ['id', 'uploadToCloud']);
    });

    test('the guard of the list of a tab: a frozen tab the add-on saves with every key gets no write, so the list holds the order of `Tabs.prepareForSaveTab`', async t => {
        const background = launch(t).addon.background();
        const AddonData = await background.import('/js/addon-data.js');
        const Tabs = await background.import('/js/tabs.js');

        // any key has a value: a new key of a saved tab gets into the tab by itself
        const sourceTab = new Proxy({}, {get: () => ICON});
        const tab = Tabs.prepareForSaveTab(sourceTab, {includeGroupId: true, includeFavIconUrl: true, includeThumbnail: true});

        assert.deepEqual(Object.keys(tab).toSorted(), TAB_KEYS.toSorted());

        // `!` is before any key by name: with it a key the list does not know stands out of its place
        const group = {...await loadNewGroup(t, 'With the tab'), tabs: [{...tab, '!': true}]};

        AddonData.sortKeys(deepFreeze({version: '6.0', groups: [group], defaultGroupProps: {}, browserSettings: {}, hotkeys: []}));
    });
});
