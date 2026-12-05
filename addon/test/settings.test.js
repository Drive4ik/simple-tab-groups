// The spec `settings`: how the settings of the add-on are read, saved and kept in agreement between the contexts. A
// test is named by its scenario; the scenario with the table has a test per row of the table; the tests that stand on
// no scenario are the last groups.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';
import {serveGithubGist} from './github-gist-prop.js';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const ADDON_MAJOR = Number.parseInt(MANIFEST.version, 10);

const OPTIONS_PAGE = '/options/options.html';
const POPUP_PAGE = '/popup/popup.html';

// a profile whose storage holds `stored` and the version of the data; `version: null` is a storage without the key
function launchWithStorage(t, stored = {}, {version = MANIFEST.version} = {}) {
    return launch(t, {storage: {local: version === null ? stored : {version, ...stored}}});
}

// a prop of the test: the background takes the ports of the pages, as background.js does - the logger of a page writes
// its lines through its port
async function openBackground(profile) {
    const background = profile.addon.background();
    const Messages = await background.import('/js/messages.js');

    background.browser.runtime.onConnect.addListener(Messages.createListenerOnConnectedBackground(() => {}));

    return background;
}

// settings.js and storage.js of one context
async function importSettings(context) {
    const Settings = await context.import('/js/settings.js');
    const Storage = await context.import('/js/storage.js');

    return {Settings, Storage};
}

// the background with settings.js over a storage that holds `stored`
async function openSettings(t, stored, storageOptions) {
    const profile = launchWithStorage(t, stored, storageOptions);
    const background = await openBackground(profile);
    const {DEFAULT_OPTIONS} = await background.import('/js/constants.js');

    return {profile, background, DEFAULT_OPTIONS, ...await importSettings(background)};
}

// the add-on at work with the options page open; `PageSettings.save` is what the page does when the user changes a setting
async function startAddon(t, launchOptions) {
    const profile = launch(t, launchOptions);
    const page = profile.addon.open(OPTIONS_PAGE); // before the start: the add-on meets its tab as it reads the tabs
    const background = profile.addon.background();

    await background.import('/background.js');
    await profile.settled();

    return {profile, background, page, PageSettings: await page.import('/js/settings.js')};
}

// the port of a page to the background: what the buttons of the options page ask the background through
async function connectPage(page) {
    const Messages = await page.import('/js/messages.js');

    return Messages.connectToBackground('settings.test', []);
}

const BACKUP_ALARM_NAME = 'local-backup'; // the alarm of the auto backup, as background.js names it
const GIST_TOKEN = 'the-token-of-the-gist';
const MINUTE = 60_000;
const DAY_IN_MINUTES = 24 * 60;

// the probe of BEHAVIOR-MENUS.md: an item is registered when an update of it resolves
const isMenuRegistered = (browser, id) => browser.menus.update(id, {enabled: true}).then(() => true, () => false);

// what the add-on told the browser of a menu item last, at its creation or at an update
function lastToldOfMenu(profile, id) {
    const propertiesTold = profile.calls().flatMap(({name, args}) => {
        if (name === 'menus.create' && args[0].id === id) {
            return [args[0]];
        }

        return name === 'menus.update' && args[0] === id ? [args[1]] : [];
    });

    return propertiesTold.at(-1);
}

// everything the subscribers of a context are told, in the order it came: the events of every key and the batch events
function recordEvents(Settings) {
    const messages = [];

    Settings.on(['changed', 'changed:keys', ...Settings.KEYS.map(key => 'changed.' + key)], message => messages.push(message));

    return messages;
}

// what one write that changed these keys tells: an event per key, then the two batch events
function eventsOfWrite(...changes) {
    return [
        ...changes.map(change => ({action: 'changed.' + change.key, ...change})),
        {action: 'changed', changes: Object.fromEntries(changes.map(change => [change.key, change]))},
        {action: 'changed:keys', keys: changes.map(change => change.key)},
    ];
}

const HOTKEYS = [{value: 'Ctrl+1', action: 'load-next-group', groupId: null}, {value: 'Ctrl+2', action: 'load-prev-group', groupId: null}];

describe('Settings are readable at once after the module loads', () => {
    test('A stored value', async t => {
        const {Settings} = await openSettings(t, {showArchivedGroups: false});

        assert.equal(Settings.get('showArchivedGroups'), false);
    });

    test('The data is not prepared yet', async t => {
        const {Settings} = await openSettings(t, {}, {version: null});

        assert.equal(Settings.get('closePopupAfterChangeGroup'), undefined);
    });

    test('A value cannot be changed in place', async t => {
        const {Settings} = await openSettings(t, {hotkeys: HOTKEYS});

        assert.throws(() => Settings.get('hotkeys').push({value: 'Ctrl+3'}), TypeError);
        assert.throws(() => Settings.get('hotkeys')[0].value = 'Ctrl+3', TypeError);
        assert.throws(() => Settings.get().showArchivedGroups = false, TypeError);
        assert.deepEqual(Settings.get('hotkeys'), HOTKEYS);
    });
});

describe('The settings are complete once the start has prepared the data', () => {
    test('A new install', async t => {
        const profile = launch(t);
        const background = await openBackground(profile);
        // the page loads its settings before the background starts
        const {Settings: PageSettings} = await importSettings(profile.addon.open(OPTIONS_PAGE));

        await background.import('/background.js');
        await profile.settled();

        const {Settings} = await importSettings(background);
        const {version, groups, ...freshSettings} = await loadFreshData(t);

        assert.deepEqual([Settings.get(), PageSettings.get()], [freshSettings, freshSettings]);
    });

    test('The start reads a setting right after it prepared the data', async t => {
        const background = launch(t).addon.background();
        const {Settings} = await importSettings(background);
        const {initLocalData} = await background.import('/js/migration.js');

        await initLocalData();

        // in the same run as the answer: no event of the storage has had a moment to come after it
        assert.equal(Settings.get('showArchivedGroups'), true);
    });

    test('A subscriber at a new install', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {Settings} = await importSettings(background);
        const messages = [];

        Settings.on('changed.showArchivedGroups', message => messages.push(message));

        await background.import('/background.js');
        await profile.settled();

        assert.deepEqual(messages, [{action: 'changed.showArchivedGroups', key: 'showArchivedGroups', newValue: true}]);
    });
});

describe('An unfrozen copy is available', () => {
    test('Editing a copy leaves the module alone', async t => {
        const {Settings} = await openSettings(t, {hotkeys: HOTKEYS});
        const hotkeys = Settings.copy('hotkeys');

        hotkeys.push({value: 'Ctrl+3'});
        hotkeys[0].value = 'Ctrl+9';

        assert.deepEqual(Settings.get('hotkeys'), HOTKEYS);
    });

    test('A copy of everything carries the current values', async t => {
        const {version, groups, ...freshSettings} = await loadFreshData(t);
        const {Settings} = await openSettings(t, {...freshSettings, groups, showArchivedGroups: false}, {version});
        const copy = Settings.copy();

        assert.deepEqual(copy, {...freshSettings, showArchivedGroups: false});

        copy.fullPopupWidth = !copy.fullPopupWidth;

        assert.equal(Settings.get('fullPopupWidth'), freshSettings.fullPopupWidth);
    });
});

describe('Saving writes every passed key', () => {
    test('Two saves of one key in a row', async t => {
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: true});

        await Promise.all([Settings.save({showArchivedGroups: false}), Settings.save({showArchivedGroups: true})]);
        await profile.settled();

        assert.deepEqual(await Storage.get('showArchivedGroups'), {showArchivedGroups: true});
        assert.equal(Settings.get('showArchivedGroups'), true);
    });

    test('Another context wrote the key a moment before', async t => {
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: true});
        const {Settings: SettingsOfPageA} = await importSettings(profile.addon.open(OPTIONS_PAGE));
        const {Settings: SettingsOfPageB} = await importSettings(profile.addon.open(POPUP_PAGE));

        await Promise.all([SettingsOfPageB.save({showArchivedGroups: false}), SettingsOfPageA.save({showArchivedGroups: true})]);
        await profile.settled();

        assert.deepEqual(await Storage.get('showArchivedGroups'), {showArchivedGroups: true});
        assert.deepEqual([Settings, SettingsOfPageA, SettingsOfPageB].map(ContextSettings => ContextSettings.get('showArchivedGroups')), [true, true, true]);
    });

    test('A read right after save', async t => {
        const {Settings} = await openSettings(t, {fullPopupWidth: false});

        await Settings.save({fullPopupWidth: true});

        assert.equal(Settings.get('fullPopupWidth'), true);
    });
});

describe('Wrong arguments are refused', () => {
    test('A key that is not a setting', async t => {
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: true});

        await assert.rejects(Settings.save({groups: [], showArchivedGroups: false}), /groups/);
        await profile.settled();

        assert.deepEqual(await Storage.get(), {version: MANIFEST.version, showArchivedGroups: true});
    });

    test('The argument of save is not an object', async t => {
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: true});

        await assert.rejects(Settings.save());
        await assert.rejects(Settings.save(null));
        await assert.rejects(Settings.save([]));
        await assert.rejects(Settings.save('hotkeys'));
        await profile.settled();

        assert.deepEqual(await Storage.get(), {version: MANIFEST.version, showArchivedGroups: true});
        assert.deepEqual(profile.calls('storage.local.set'), []);
    });

    test('A read of a key that is not a setting', async t => {
        const {Settings} = await openSettings(t);

        assert.throws(() => Settings.get('groups'), /groups/);
        assert.throws(() => Settings.copy('groups'), /groups/);
    });
});

describe("Saving touches only data in the add-on's format", () => {
    // a save the module must refuse: it answers false, the storage and the module stay as they were, nobody is told
    async function assertSaveRefused(t, version) {
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: true}, {version});
        const events = recordEvents(Settings);
        const storedBefore = await Storage.get();

        assert.equal(await Settings.save({showArchivedGroups: false}), false);
        await profile.settled();

        assert.deepEqual(await Storage.get(), storedBefore);
        assert.equal(Settings.get('showArchivedGroups'), true);
        assert.deepEqual(events, []);

        return {profile, Settings, Storage};
    }

    test('Data newer than the add-on', async t => {
        await assertSaveRefused(t, `${ADDON_MAJOR + 1}.0`);
    });

    test('The migration has not written its data yet', async t => {
        const {profile, Settings, Storage} = await assertSaveRefused(t, `${ADDON_MAJOR - 1}.6`);

        // the write of the migration: the data and its version at once
        await Storage.set({version: MANIFEST.version, showArchivedGroups: true, fullPopupWidth: true});
        await profile.settled();

        assert.deepEqual(await Storage.get(['showArchivedGroups', 'fullPopupWidth']), {showArchivedGroups: true, fullPopupWidth: true});
        assert.deepEqual([Settings.get('showArchivedGroups'), Settings.get('fullPopupWidth')], [true, true]);
    });

    test("Data in the add-on's format", async t => {
        // the same major, another minor
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: true}, {version: `${ADDON_MAJOR}.7`});

        assert.equal(await Settings.save({showArchivedGroups: false}), true);
        await profile.settled();

        assert.deepEqual(await Storage.get('showArchivedGroups'), {showArchivedGroups: false});
    });

    test('The version was written a moment before', async t => {
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: true}, {version: `${ADDON_MAJOR - 1}.6`});

        // the write of the migration, and the save right after it, before its event has come
        await Storage.set({version: MANIFEST.version, showArchivedGroups: true});

        assert.equal(await Settings.save({showArchivedGroups: false}), true);
        await profile.settled();

        assert.deepEqual(await Storage.get('showArchivedGroups'), {showArchivedGroups: false});
    });

    test('No version yet', async t => {
        await assertSaveRefused(t, null);
    });

    test('A version that is not a version', async t => {
        await assertSaveRefused(t, 'abc');
    });
});

describe('The options page locks while the add-on is not working', () => {
    test('The data in the storage is not of the format of the add-on', async t => {
        const profile = launch(t, {
            storage: {local: {version: `${ADDON_MAJOR - 1}.3`, groups: []}},
            localStorage: {'Background/inited': 'true'},
        });

        await openBackground(profile);

        const {isAddonReady} = await profile.addon.open(OPTIONS_PAGE).import('/js/wait-background.js');
        let isPopupLoaded = false;

        // the popup waits for the add-on
        profile.addon.open(POPUP_PAGE).import('/js/wait-background.js').then(() => isPopupLoaded = true);
        await profile.settled();

        assert.equal(isAddonReady, false);
        assert.equal(isPopupLoaded, false);
    });
});

describe('A write past the module is a change too', () => {
    test('A direct write to storage', async t => {
        const {profile, background, Settings} = await openSettings(t, {showArchivedGroups: true});
        const events = recordEvents(Settings);

        await background.browser.storage.local.set({showArchivedGroups: false});
        await profile.settled();

        assert.equal(Settings.get('showArchivedGroups'), false);
        assert.deepEqual(events, eventsOfWrite({key: 'showArchivedGroups', oldValue: true, newValue: false}));
    });
});

describe('Only a real difference is a change', () => {
    test('One of two keys differs', async t => {
        const {profile, Settings} = await openSettings(t, {showArchivedGroups: true, fullPopupWidth: false});
        const events = recordEvents(Settings);

        await Settings.save({showArchivedGroups: true, fullPopupWidth: true});
        await profile.settled();

        assert.deepEqual(events, eventsOfWrite({key: 'fullPopupWidth', oldValue: false, newValue: true}));
    });

    test('The same value again', async t => {
        const {profile, Settings} = await openSettings(t, {showArchivedGroups: true});
        const events = recordEvents(Settings);

        await Settings.save({showArchivedGroups: true});
        await profile.settled();

        assert.deepEqual(events, []);
        assert.equal(Settings.get('showArchivedGroups'), true);
    });

    test('The first write of a key', async t => {
        const {profile, Settings, Storage} = await openSettings(t);
        const events = recordEvents(Settings);

        await Storage.set({showArchivedGroups: true});
        await profile.settled();

        assert.deepEqual(events, eventsOfWrite({key: 'showArchivedGroups', newValue: true}));
        assert.equal(Settings.get('showArchivedGroups'), true);
    });

    test('Objects are compared by content', async t => {
        const {profile, Settings, Storage} = await openSettings(t, {hotkeys: HOTKEYS});
        const events = recordEvents(Settings);

        await Storage.set({hotkeys: structuredClone(HOTKEYS)});
        await profile.settled();

        assert.deepEqual(events, []);
    });

    test('A removed key', async t => {
        const {profile, Settings, Storage} = await openSettings(t, {showArchivedGroups: false});
        const events = recordEvents(Settings);

        await Storage.remove('showArchivedGroups');
        await profile.settled();

        assert.deepEqual(events, []);
        assert.equal(Settings.get('showArchivedGroups'), false);
    });
});

describe('Subscribers are told by key and as a batch', () => {
    test('Two keys change at once', async t => {
        const {profile, Settings} = await openSettings(t, {showArchivedGroups: true, fullPopupWidth: false});
        const got = {changed: [], changedKeys: [], showArchivedGroups: [], colorScheme: []};

        Settings.on('changed', message => got.changed.push(message));
        Settings.on('changed:keys', message => got.changedKeys.push(message));
        Settings.on('changed.showArchivedGroups', message => got.showArchivedGroups.push(message));
        Settings.on('changed.colorScheme', message => got.colorScheme.push(message));

        await Settings.save({showArchivedGroups: false, fullPopupWidth: true});
        await profile.settled();

        const showArchivedGroups = {key: 'showArchivedGroups', oldValue: true, newValue: false};
        const fullPopupWidth = {key: 'fullPopupWidth', oldValue: false, newValue: true};

        assert.deepEqual(got, {
            changed: [{action: 'changed', changes: {showArchivedGroups, fullPopupWidth}}],
            changedKeys: [{action: 'changed:keys', keys: ['showArchivedGroups', 'fullPopupWidth']}],
            showArchivedGroups: [{action: 'changed.showArchivedGroups', ...showArchivedGroups}],
            colorScheme: [],
        });
    });

    test('Unsubscribed', async t => {
        const {profile, Settings} = await openSettings(t, {showArchivedGroups: true});
        const messages = [];
        const unsubscribe = Settings.on(['changed', 'changed.showArchivedGroups'], message => messages.push(message));

        unsubscribe();
        await Settings.save({showArchivedGroups: false});
        await profile.settled();

        assert.deepEqual(messages, []);
        assert.equal(Settings.get('showArchivedGroups'), false);
    });

    // a row of the table: what is in the storage, the write that reaches it, and the events of the settings it gives
    async function assertEventsOfWrite(t, stored, write, expectedEvents) {
        const {profile, Settings} = await openSettings(t, stored);
        const pageContext = profile.addon.open(OPTIONS_PAGE);
        const events = recordEvents(Settings);

        // whoever made the write: here a page, past the module
        await write(pageContext.browser.storage.local);
        await profile.settled();

        assert.deepEqual(events, expectedEvents);
    }

    test('Every event of a setting: a scalar setting with another value', async t => {
        await assertEventsOfWrite(t, {showArchivedGroups: true},
            storage => storage.set({showArchivedGroups: false}),
            eventsOfWrite({key: 'showArchivedGroups', oldValue: true, newValue: false}));
    });

    test('Every event of a setting: a scalar setting with the value it has', async t => {
        await assertEventsOfWrite(t, {showArchivedGroups: true},
            storage => storage.set({showArchivedGroups: true}),
            []);
    });

    test('Every event of a setting: an object or an array setting with another content', async t => {
        const newHotkeys = [HOTKEYS[0]];

        await assertEventsOfWrite(t, {hotkeys: HOTKEYS},
            storage => storage.set({hotkeys: newHotkeys}),
            eventsOfWrite({key: 'hotkeys', oldValue: HOTKEYS, newValue: newHotkeys}));
    });

    test('Every event of a setting: an object or an array setting with the content it has', async t => {
        await assertEventsOfWrite(t, {hotkeys: HOTKEYS},
            storage => storage.set({hotkeys: structuredClone(HOTKEYS)}),
            []);
    });

    test('Every event of a setting: the first write of the key of a setting', async t => {
        // 'auto' is the value of a new install: its first write is a change all the same
        await assertEventsOfWrite(t, {},
            storage => storage.set({colorScheme: 'auto'}),
            eventsOfWrite({key: 'colorScheme', newValue: 'auto'}));
    });

    test('Every event of a setting: a removal of the key of a setting', async t => {
        await assertEventsOfWrite(t, {colorScheme: 'dark'},
            storage => storage.remove('colorScheme'),
            []);
    });

    test('Every event of a setting: a key that is not a setting (`groups`, `version`)', async t => {
        await assertEventsOfWrite(t, {groups: []},
            storage => storage.set({groups: [{id: 'group1', title: 'First', isArchive: false, tabs: []}], version: `${ADDON_MAJOR}.7`}),
            []);
    });

    test('Every event of a setting: several settings in one write, a part of them changed', async t => {
        await assertEventsOfWrite(t, {showArchivedGroups: true, fullPopupWidth: false, colorScheme: 'dark', hotkeys: HOTKEYS},
            storage => storage.set({showArchivedGroups: false, fullPopupWidth: false, colorScheme: 'light', hotkeys: structuredClone(HOTKEYS)}),
            eventsOfWrite({key: 'showArchivedGroups', oldValue: true, newValue: false}, {key: 'colorScheme', oldValue: 'dark', newValue: 'light'}));
    });
});

describe('Every reader sees the latest value', () => {
    test('Restoring a backup after the default group was edited', async t => {
        const {profile, page, PageSettings} = await startAddon(t);
        const {sendMessageModule} = await connectPage(page);
        const backup = {groups: [{id: 'the-group-of-the-backup', title: 'Restored', tabs: []}]};

        await PageSettings.save({defaultGroupProps: {iconColor: 'rgb(1, 2, 3)'}});
        await profile.settled();

        // without clearing the data. No answer comes: the restore ends with a reload of the add-on
        sendMessageModule('BG.restoreBackup', backup, false);
        await profile.settled();

        const {groups} = await profile.addon.background().browser.storage.local.get('groups');

        assert.deepEqual(groups.map(group => [group.id, group.title, group.iconColor]), [['the-group-of-the-backup', 'Restored', 'rgb(1, 2, 3)']]);
    });

    test('Asking a name for a new group', async t => {
        const {profile, background, PageSettings} = await startAddon(t, {windows: [{tabs: [{name: 'site', url: 'https://example.com/', title: 'Example'}]}]});
        const Groups = await background.import('/js/groups.js');
        const namesAsked = [];

        // a prop of the test: the content script of the active tab keeps the name the dialog proposes and cancels the dialog
        profile.addon.contentScript(profile.tab('site')).browser.runtime.onMessage.addListener(message => {
            if (message.action === 'show-prompt') {
                namesAsked.push(message.value);

                return Promise.resolve(null);
            }
        });

        async function createGroupFromTabMenu() {
            const {menu} = await background.browser.storage.session.get('menu');
            const menuItemId = Object.keys(menu).find(id => menu[id].module?.join() === 'menus-tab,createNewGroup');

            profile.user.clickMenu(menuItemId, {pageUrl: 'https://example.com/'}, ['tab'], profile.tab('site'));
            await profile.settled();

            return (await Groups.load()).groups;
        }

        // the setting is on by default: the name is asked, and the cancelled dialog creates no group
        assert.deepEqual(await createGroupFromTabMenu(), []);
        assert.deepEqual(namesAsked, ['Example']);

        await PageSettings.save({alwaysAskNewGroupName: false});
        await profile.settled();

        const groups = await createGroupFromTabMenu();

        assert.deepEqual(groups.map(group => group.title), [`Group ${groups[0].id.slice(-4)}`]);
        assert.deepEqual(namesAsked, ['Example']);
        assert.deepEqual(await background.browser.notifications.getAll(), {});
        assert.deepEqual(background.uncaught, []);
    });

    test('A backup carries the current settings', async t => {
        const {profile, page, PageSettings} = await startAddon(t);
        const {postMessage} = await connectPage(page);

        await PageSettings.save({showArchivedGroups: false});

        // right away: the page asks for the backup before the event of its save has come to anybody. No answer is
        // waited for: it comes after the Save As dialog
        postMessage('create-backup', {includeFavIconUrl: false, includeThumbnail: false});

        await profile.settled();
        profile.user.answerSaveAs(true);
        await profile.settled();

        const [backupFile] = profile.downloadedFiles.values();
        const backup = JSON.parse(await backupFile.text());

        assert.equal(backup.showArchivedGroups, false);
    });
});

describe('A changed setting takes effect at once', () => {
    test('The backup interval', async t => {
        const startTime = Date.UTC(2026, 10, 1, 12);
        const lastBackupTime = startTime - 60 * MINUTE;
        const {profile, background, PageSettings} = await startAddon(t, {
            time: startTime,
            localStorage: {'Background/autoBackupLastTimeStamp': JSON.stringify(lastBackupTime)},
        });

        // the period of the alarm and the minute it is set to, counted from the last backup
        async function backupAlarm() {
            const {periodInMinutes, scheduledTime} = await background.browser.alarms.get(BACKUP_ALARM_NAME);

            return {periodInMinutes, minutesAfterLastBackup: Math.floor(scheduledTime / MINUTE) - Math.floor(lastBackupTime / MINUTE)};
        }

        // the default: a backup a day
        assert.deepEqual(await backupAlarm(), {periodInMinutes: DAY_IN_MINUTES, minutesAfterLastBackup: DAY_IN_MINUTES});

        await PageSettings.save({autoBackupIntervalValue: 3});
        await profile.settled();

        assert.deepEqual(await backupAlarm(), {periodInMinutes: 3 * DAY_IN_MINUTES, minutesAfterLastBackup: 3 * DAY_IN_MINUTES});
        assert.deepEqual(background.uncaught, []);
    });

    test('The sync schedule', async t => {
        const {profile, background, PageSettings} = await startAddon(t);
        const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
        const syncAlarm = () => background.browser.alarms.get(Cloud.ALARM_NAME);

        // the default: the sync is on, once a day
        assert.equal((await syncAlarm()).periodInMinutes, DAY_IN_MINUTES);

        await PageSettings.save({syncIntervalValue: 3});
        await profile.settled();

        assert.equal((await syncAlarm()).periodInMinutes, 3 * DAY_IN_MINUTES);

        await PageSettings.save({syncEnable: false});
        await profile.settled();

        assert.equal(await syncAlarm(), undefined);
        assert.deepEqual(background.uncaught, []);
    });

    test('Browser settings from the cloud', async t => {
        const {profile, background, page} = await startAddon(t, {
            permissions: ['browserSettings'],
            storage: {local: {...await loadFreshData(t), syncOptionsLocation: 'local', githubGistToken: GIST_TOKEN}},
        });
        const Constants = await background.import('/js/constants.js');
        const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
        const {sendMessageModule} = await connectPage(page);
        const gist = serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});
        const newTabPosition = () => background.browser.browserSettings.newTabPosition.get({}).then(setting => setting.value);

        // the first sync uploads the data of the add-on, then another device uploads another position of a new tab
        await sendMessageModule('BG.cloudSync', {});
        gist.write({...gist.read(), browserSettings: {newTabPosition: 'afterCurrent'}});

        assert.equal(await newTabPosition(), 'relatedAfterCurrent');

        const syncResult = await sendMessageModule('BG.cloudSync', {trust: Cloud.TRUST_CLOUD});
        await profile.settled();

        assert.equal(syncResult.ok, true);
        assert.equal(await newTabPosition(), 'afterCurrent');
    });

    test('The temporary container title', async t => {
        const {profile, background, page, PageSettings} = await startAddon(t, {permissions: ['bookmarks']});
        const Containers = await background.import('/js/containers.js');
        const PageContainers = await page.import('/js/containers.js');
        const numberOf = container => /\d+$/.exec(container.cookieStoreId)[0];
        const existingContainer = await Containers.createTemporary();

        // the titles of the "open in a temporary container" items of the menus of tabs, links and bookmarks
        async function titlesInMenus() {
            const {menu} = await background.browser.storage.session.get('menu');
            const menuItemIds = Object.keys(menu).filter(id => menu[id].module?.[1] === 'openInTemporaryContainer');

            return menuItemIds.map(id => lastToldOfMenu(profile, id).title);
        }

        await profile.settled();

        assert.deepEqual(await titlesInMenus(), Array(3).fill(Containers.TEMPORARY.name));

        await PageSettings.save({temporaryContainerTitle: 'Renamed'});
        await profile.settled();

        assert.deepEqual(await titlesInMenus(), ['Renamed', 'Renamed', 'Renamed']);

        const newContainer = await Containers.createTemporary();

        await profile.settled();

        const containersOfBrowser = await background.browser.contextualIdentities.query({});

        assert.deepEqual(containersOfBrowser.map(container => container.name), [`Renamed ${numberOf(existingContainer)}`, `Renamed ${numberOf(newContainer)}`]);

        for (const ContextContainers of [Containers, PageContainers]) {
            assert.equal(ContextContainers.TEMPORARY.name, 'Renamed');
            assert.deepEqual(containersOfBrowser.map(container => ContextContainers.isTemporary(container.cookieStoreId)), [true, true]);
        }

        assert.deepEqual([...background.uncaught, ...page.uncaught], []);
    });

    test('Context menus', async t => {
        const {profile, background, PageSettings} = await startAddon(t);
        const Menus = await background.import('/js/menus.js');
        const isTabMenuThere = () => isMenuRegistered(background.browser, Menus.ContextType.TAB);

        assert.equal(await isTabMenuThere(), true);

        await PageSettings.save({showContextMenuOnTabs: false});
        await profile.settled();

        assert.equal(await isTabMenuThere(), false);

        await PageSettings.save({showContextMenuOnTabs: true});
        await profile.settled();

        assert.equal(await isTabMenuThere(), true);
        assert.deepEqual(background.uncaught, []);
    });

    test('Archived groups in the menus', async t => {
        const {profile, background, PageSettings} = await startAddon(t, {permissions: ['bookmarks']});
        const Groups = await background.import('/js/groups.js');
        const Menus = await background.import('/js/menus.js');
        const group = await Groups.add(undefined, [], 'Open');
        const archivedGroup = await Groups.add(undefined, [], 'Archived');
        const menuContexts = [Menus.ContextType.TAB, Menus.ContextType.LINK, Menus.ContextType.BOOKMARK];

        await Groups.archiveToggle(archivedGroup.id);
        await profile.settled();

        const visibleInMenus = ({id}) => menuContexts.map(context => lastToldOfMenu(profile, Groups.getMenuId(id, context)).visible);

        assert.deepEqual([visibleInMenus(group), visibleInMenus(archivedGroup)], [[true, true, true], [true, true, true]]);

        await PageSettings.save({showArchivedGroups: false});
        await profile.settled();

        assert.deepEqual([visibleInMenus(group), visibleInMenus(archivedGroup)], [[true, true, true], [false, false, false]]);
        assert.deepEqual(background.uncaught, []);
    });
});

describe('The inside of settings.js', () => {
    test('a save in the background reaches a page as one `changed` event, and `get` of the page gives the new value', async t => {
        const {profile, Settings} = await openSettings(t, {showArchivedGroups: true});
        const {Settings: PageSettings} = await importSettings(profile.addon.open(OPTIONS_PAGE));
        const changedOnPage = [];

        PageSettings.on('changed', message => changedOnPage.push(message));

        await Settings.save({showArchivedGroups: false});
        await profile.settled();

        assert.deepEqual(changedOnPage, [{action: 'changed', changes: {showArchivedGroups: {key: 'showArchivedGroups', oldValue: true, newValue: false}}}]);
        assert.equal(PageSettings.get('showArchivedGroups'), false);
    });

    test('a handler of `changed.<key>` reads another key of the same write and gets its new value, in the context that wrote and in another one', async t => {
        const {profile, Settings} = await openSettings(t, {autoBackupEnable: false, autoBackupIntervalValue: 1});
        const {Settings: PageSettings} = await importSettings(profile.addon.open(OPTIONS_PAGE));
        const intervalsRead = {};

        Settings.on('changed.autoBackupEnable', () => intervalsRead.background = Settings.get('autoBackupIntervalValue'));
        PageSettings.on('changed.autoBackupEnable', () => intervalsRead.page = PageSettings.get('autoBackupIntervalValue'));

        await Settings.save({autoBackupEnable: true, autoBackupIntervalValue: 7});
        await profile.settled();

        assert.deepEqual(intervalsRead, {background: 7, page: 7});
    });

    test('a write that comes while the module reads the storage at its load is not lost', async t => {
        const profile = launchWithStorage(t, {showArchivedGroups: true});
        const background = await openBackground(profile);
        const page = profile.addon.open(OPTIONS_PAGE);

        // what settings.js imports is loaded: its own load is one run up to the read of the storage
        await page.import('/js/storage.js');
        await page.import('/js/version-utils.js');

        // the read takes long, and the write of the background comes in the middle of it
        profile.latency('storage.local.get', 20);
        background.setTimeout(() => background.browser.storage.local.set({showArchivedGroups: false}), 1);

        const Settings = await page.import('/js/settings.js');
        const [readOfSettings] = profile.calls('storage.local.get').filter(call => call.context === page);
        const [writeOfBackground] = profile.calls('storage.local.set');

        // the read was made before the write and answered after it, with the value from before the write
        assert.equal(readOfSettings.time < writeOfBackground.time, true);
        assert.equal(readOfSettings.result.showArchivedGroups, true);
        assert.equal(Settings.get('showArchivedGroups'), false);
    });

    test('the records of the log of `Settings` hold the names of the keys and no values', async t => {
        const {profile, background, Settings} = await openSettings(t);
        const {Logs} = await background.import('/js/logger.js');

        await Settings.save({temporaryContainerTitle: 'the-title-of-the-user', autoBackupFilePath: 'the-path-of-the-user'});
        await background.browser.storage.local.set({version: `${ADDON_MAJOR + 1}.0`});
        await Settings.save({temporaryContainerTitle: 'another-title-of-the-user'});
        await profile.settled();

        const records = Logs.get().filter(record => record.prefix.startsWith('Settings'));
        const text = JSON.stringify(records);

        assert.equal(text.includes('temporaryContainerTitle'), true);
        assert.equal(text.includes('-of-the-user'), false);
    });

    test('an edit of the object passed to `save`, made after the call, does not change what `get` gives', async t => {
        const {profile, Settings} = await openSettings(t);
        const browserSettings = {newTabPosition: 'afterCurrent'};

        await Settings.save({browserSettings});

        browserSettings.newTabPosition = 'atEnd';
        browserSettings.addedLater = true;
        await profile.settled();

        assert.deepEqual(Settings.get('browserSettings'), {newTabPosition: 'afterCurrent'});
    });
});

describe('The modules that read the settings', () => {
    test('the default group sends the tabs no rule caught to a group, and that group is removed: the removal passes without an error, and the default group names no group any more', async t => {
        const {profile, background, PageSettings} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const {Settings, Storage} = await importSettings(background);
        const {Errors} = await background.import('/js/logger.js');
        const group = await Groups.add(undefined, [], 'First');

        await PageSettings.save({defaultGroupProps: {moveToGroupIfNoneCatchTabRules: group.id, isSticky: true}});
        await profile.settled();

        await Groups.remove(group.id);
        await profile.settled();

        assert.deepEqual((await Groups.load()).groups, []);
        assert.deepEqual(await Storage.get('defaultGroupProps'), {defaultGroupProps: {isSticky: true}});
        assert.deepEqual(Settings.get('defaultGroupProps'), {isSticky: true});
        assert.deepEqual(Errors.get(), []);
        assert.deepEqual(background.uncaught, []);
    });

    // the default group names a container for new tabs and two excluded ones; the first of them goes
    const defaultGroupWith = (goneId, aliveId) => ({newTabContainer: goneId, excludeContainersForReOpen: [goneId, aliveId], isSticky: true});

    test('a container the default group names is removed: the default group loses it and keeps the rest, the container that is alive too', async t => {
        const {profile, background, PageSettings} = await startAddon(t);
        const addContainer = name => background.browser.contextualIdentities.create({name, icon: 'briefcase', color: 'orange'});
        const {cookieStoreId: goneId} = await addContainer('Gone');
        const {cookieStoreId: aliveId} = await addContainer('Alive');

        await PageSettings.save({defaultGroupProps: defaultGroupWith(goneId, aliveId)});
        await profile.settled();

        await background.browser.contextualIdentities.remove(goneId);
        await profile.settled();

        assert.deepEqual(PageSettings.get('defaultGroupProps'), {excludeContainersForReOpen: [aliveId], isSticky: true});
        assert.deepEqual(background.uncaught, []);
    });

    test('the add-on starts with a default group that names a container the browser has not: the default group loses it, and holds no key it did not have', async t => {
        const goneId = 'firefox-container-99';
        const {background, PageSettings} = await startAddon(t, {
            storage: {local: {...await loadFreshData(t), defaultGroupProps: {newTabContainer: goneId, excludeContainersForReOpen: [goneId], isSticky: true}}},
        });

        assert.deepEqual(PageSettings.get('defaultGroupProps'), {isSticky: true});
        assert.deepEqual(background.uncaught, []);
    });

    for (const isTurnedOff of [true, false]) {
        test(`an auto sync failed with a temporary error, ${isTurnedOff ? 'and the user turned the sync off: the retry asks the cloud for nothing' : 'and the sync stays on: the retry runs'}`, async t => {
            const {profile, background, PageSettings} = await startAddon(t, {
                storage: {local: {...await loadFreshData(t), syncOptionsLocation: 'local', githubGistToken: GIST_TOKEN}},
            });
            const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
            let requests = 0;

            profile.network('https://api.github.com/', () => {
                requests++;

                return Response.json({message: 'Service Unavailable'}, {status: 503});
            });

            const {scheduledTime} = await background.browser.alarms.get(Cloud.ALARM_NAME);

            await profile.wait(scheduledTime - profile.time + 1000);
            await profile.settled();

            const requestsOfAutoSync = requests;

            assert.equal(requestsOfAutoSync > 0, true);
            assert.notEqual(await background.browser.alarms.get(Cloud.ALARM_NAME_RETRY), undefined);

            if (isTurnedOff) {
                await PageSettings.save({syncEnable: false});
            }

            await profile.wait((Cloud.RETRY_DELAY_MINUTES + 1) * MINUTE);
            await profile.settled();

            assert.equal(requests > requestsOfAutoSync, !isTurnedOff);
        });
    }

    test('one write turns the context menus on and hides the archived groups: whichever of the keys the write names first, no error is raised, and the items of the archived group are hidden', async t => {
        const menusOn = {showContextMenuOnTabs: true, showContextMenuOnLinks: true};
        const archivedGroupsHidden = {showArchivedGroups: false};

        for (const write of [{...archivedGroupsHidden, ...menusOn}, {...menusOn, ...archivedGroupsHidden}]) {
            const {profile, background, PageSettings} = await startAddon(t);
            const Groups = await background.import('/js/groups.js');
            const Menus = await background.import('/js/menus.js');
            const {Errors} = await background.import('/js/logger.js');
            const archivedGroup = await Groups.add(undefined, [], 'Archived');

            await Groups.archiveToggle(archivedGroup.id);
            await PageSettings.save({showContextMenuOnTabs: false, showContextMenuOnLinks: false});
            await profile.settled();

            await PageSettings.save(write);
            await profile.settled();

            const visibleInMenus = [Menus.ContextType.TAB, Menus.ContextType.LINK].map(context => lastToldOfMenu(profile, Groups.getMenuId(archivedGroup.id, context)).visible);

            assert.deepEqual(visibleInMenus, [false, false]);
            assert.deepEqual(Errors.get(), []);
            assert.deepEqual(background.uncaught, []);
        }
    });
});
