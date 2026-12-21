// The spec `cloud-sync`: which settings a sync writes locally after the merge, when it tells the open pages of the
// groups, and what it does with cloud data of an older format, with what that format did not hold, with damaged cloud
// data and with the local-only settings. A test is named by its scenario and looks at that alone: what was written
// into the storage and by whom, what the subscribers of the settings and of the groups were told, whether the sync
// uploaded and which keys of the data the cloud holds after it. Of the merge of the groups one thing is checked: a key
// of a group and of the default group an older cloud did not hold; of the merge of the tabs, whether the list of the
// tabs of a group changed. Of the merge of the containers three things are checked: the first gist describes the
// containers of the default group, a tab keeps a container that has `default` in its name, and a container the device
// lacks is created and stays described in the cloud.
// A test that stands on no scenario says what happens, in lower case; most of them are the group `The inside of the
// sync`.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';
import {serveGithubGist} from './github-gist-prop.js';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const ADDON_MAJOR = Number.parseInt(MANIFEST.version, 10);

const GIST_TOKEN = 'the-token-of-the-gist';
const OLDER_VERSION = '5.3'; // the version of the data of an older major

const groupOf = (groups, groupId) => groups.find(group => group.id === groupId);

// the add-on at work with the sync set up and the options page open, GitHub is the gist of the prop. `runSync` is the call
// a sync button of the page makes, and gives the result of the sync; `sync` is the same for a sync that must pass. A
// test takes the cloud from the add-on itself: the first sync uploads its data, and the test puts it back changed, as an
// upload of another device
async function startAddon(t, stored = {}) {
    const profile = launch(t, {storage: {local: {...await loadFreshData(t), syncOptionsLocation: 'local', githubGistToken: GIST_TOKEN, ...stored}}});
    const page = profile.addon.open('/options/options.html'); // before the start: the add-on meets its tab as it reads the tabs
    const background = profile.addon.background();

    await background.import('/background.js');
    await profile.settled();

    const Constants = await background.import('/js/constants.js');
    const Cloud = await background.import('/js/sync/cloud/cloud.js?can-do-synchronization');
    const Settings = await background.import('/js/settings.js');
    const PageSettings = await page.import('/js/settings.js');
    const PageMessages = await page.import('/js/messages.js');
    const {sendMessageModule} = PageMessages.connectToBackground('cloud-sync.test', []);
    const gist = serveGithubGist(profile, {fileName: Constants.DEFAULT_SYNC_OPTIONS.githubGistFileName, token: GIST_TOKEN});
    const toldKeys = {background: [], page: []}; // the keys each `changed:keys` of the settings named, per context
    let writesBeforeSync = 0;

    Settings.on('changed:keys', ({keys}) => toldKeys.background.push(keys));
    PageSettings.on('changed:keys', ({keys}) => toldKeys.page.push(keys));

    async function runSync(trust) {
        writesBeforeSync = profile.calls('storage.local.set').length;

        const syncResult = await sendMessageModule('BG.cloudSync', {trust});
        await profile.settled();

        return syncResult;
    }

    async function sync(trust) {
        const syncResult = await runSync(trust);

        assert.equal(syncResult.ok, true, syncResult.error?.message);
    }

    // who wrote which keys into the storage since the last sync began, in the order of the writes
    function storageWrites() {
        return profile.calls('storage.local.set').slice(writesBeforeSync).map(call => ({
            by: call.context === background ? 'background' : 'page',
            keys: Object.keys(call.args[0]),
        }));
    }

    // the same without the groups: the writes of the settings
    function settingsWrites() {
        return storageWrites()
            .map(({by, keys}) => ({by, keys: keys.filter(key => key !== 'groups')}))
            .filter(({keys}) => keys.length);
    }

    function localOnlySettingsOf(data) {
        return Constants.LOCAL_ONLY_OPTION_KEYS.filter(key => Object.hasOwn(data, key));
    }

    return {profile, background, page, gist, Cloud, PageSettings, toldKeys, runSync, sync, storageWrites, settingsWrites, localOnlySettingsOf};
}

describe('The sync saves only the settings the merge changed', () => {
    test('A setting toggled during the sync survives', async t => {
        const {background, gist, Cloud, PageSettings, toldKeys, sync, settingsWrites} = await startAddon(t);

        await sync();
        gist.write({...gist.read(), colorScheme: 'dark'});

        // the user toggles on the page once the sync has read the local data: 46 is its first step after that read
        let pageSave;
        const stopWaitingForStep = Cloud.on('progress.sync', ({progress}) => {
            if (progress === 46) {
                stopWaitingForStep();
                pageSave = PageSettings.save({showArchivedGroups: false});
            }
        });

        await sync(Cloud.TRUST_CLOUD);

        assert.equal(await pageSave, true);
        assert.deepEqual(await background.browser.storage.local.get(['colorScheme', 'showArchivedGroups']), {colorScheme: 'dark', showArchivedGroups: false});
        // the page wrote before the sync did: a toggle made after the write of the sync would survive whatever the sync writes
        assert.deepEqual(settingsWrites(), [
            {by: 'page', keys: ['showArchivedGroups']},
            {by: 'background', keys: ['colorScheme']},
        ]);
        assert.deepEqual(toldKeys, {
            background: [['showArchivedGroups'], ['colorScheme']],
            page: [['showArchivedGroups'], ['colorScheme']],
        });
    });

    test('The merge changed nothing', async t => {
        const {background, gist, Cloud, toldKeys, sync, storageWrites, settingsWrites} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');

        // the merge changes a group and no setting: a sync with nothing at all to change writes nothing whatever it does with the settings
        await Groups.add(undefined, [], 'First');
        await sync();

        const cloudData = gist.read();

        cloudData.groups[0].title = 'Renamed on another device';
        gist.write(cloudData);

        await sync(Cloud.TRUST_CLOUD);

        assert.notDeepEqual(storageWrites(), []);
        assert.deepEqual(settingsWrites(), []);
        assert.deepEqual(toldKeys, {background: [], page: []});
    });

    test('The cloud holds a key that is not a setting', async t => {
        const {background, gist, Cloud, sync, settingsWrites} = await startAddon(t);

        await sync();
        gist.write({...gist.read(), colorScheme: 'dark', testKey: true});

        await sync(Cloud.TRUST_CLOUD);

        assert.deepEqual(await background.browser.storage.local.get(['colorScheme', 'testKey']), {colorScheme: 'dark'});
        assert.deepEqual(settingsWrites(), [{by: 'background', keys: ['colorScheme']}]);
    });

    test('Only settings differ', async t => {
        const {gist, Cloud, sync, storageWrites} = await startAddon(t);

        await sync();
        gist.write({...gist.read(), colorScheme: 'dark'});

        await sync(Cloud.TRUST_CLOUD);

        assert.deepEqual(storageWrites(), [{by: 'background', keys: ['colorScheme']}]);
    });
});

describe('The open pages learn of the groups a sync changed', () => {
    // how many times a handler of `Groups.on('updated.all')` on the options page is called by a trust-cloud sync of the
    // cloud the first sync uploaded with two groups, after `changeCloud` changed it
    async function countToldPage(t, changeCloud) {
        const {background, page, gist, Cloud, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const PageGroups = await page.import('/js/groups.js');

        await Groups.add(undefined, [], 'First');
        await Groups.add(undefined, [], 'Second');
        await sync();

        const cloudData = gist.read();

        changeCloud(cloudData);
        gist.write(cloudData);

        let toldTimes = 0;

        PageGroups.on('updated.all', () => toldTimes++);

        await sync(Cloud.TRUST_CLOUD);

        return toldTimes;
    }

    test('A changed group is told to the pages', async t => {
        const toldTimes = await countToldPage(t, cloudData => {
            cloudData.groups[0].title = 'Renamed on another device';
        });

        assert.equal(toldTimes, 1);
    });

    test('A new order of groups is told to the pages', async t => {
        const toldTimes = await countToldPage(t, cloudData => {
            cloudData.groups.reverse();
        });

        assert.equal(toldTimes, 1);
    });

    test('Nothing is told without a change of the groups', async t => {
        const toldTimes = await countToldPage(t, cloudData => {
            cloudData.colorScheme = 'dark';
        });

        assert.equal(toldTimes, 0);
    });
});

describe('A sync goes through the tabs of the changed groups only', () => {
    // whether a trust-cloud sync of the cloud the first sync uploaded, after `changeCloud` changed it, reads each tab of two
    // groups of two tabs each, per group: the pass over the tabs of a group reads every one of them (`Tabs.list` in
    // `ensureSorted`). With `openNewTab` the user opens a tab, first in the first group, after the first sync, and the
    // sync picks the cloud itself: one that is told to trust it keeps no such tab (DESIGN-CLOUD-UPLOAD.md §1)
    async function tabsReadBySync(t, changeCloud, {openNewTab = false} = {}) {
        const {profile, background, gist, Cloud, sync, storageWrites} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const Tabs = await background.import('/js/tabs.js');
        const tabIdsOfGroups = [];
        const groupIds = [];

        for (const title of ['First', 'Second']) {
            const tabs = await Promise.all(['a', 'b'].map(name => {
                return background.browser.tabs.create({url: `https://example.com/${title}/${name}`, active: false});
            }));
            const tabIds = tabs.map(tab => tab.id);

            // the add-on judges a new tab a while after its creation (DESIGN-EVENTS.md §1): only then the group takes it
            await profile.settled();
            groupIds.push((await Groups.add(undefined, tabIds, title)).id);
            tabIdsOfGroups.push(tabIds);
        }

        const loadUrlsOfFirstGroup = async () => (await Groups.load(groupIds[0], true)).group.tabs.map(tab => tab.url);

        await sync();

        if (openNewTab) {
            const newTab = await background.browser.tabs.create({url: 'https://example.com/First/new', active: false});

            await profile.settled();
            await Tabs.move([newTab.id], groupIds[0], {newTabIndex: 0});
            await profile.settled();
        }

        const urlsBefore = await loadUrlsOfFirstGroup();

        const cloudData = gist.read();

        changeCloud(cloudData);
        gist.write(cloudData);

        const readsBefore = profile.calls('tabs.get').length;

        await sync(openNewTab ? null : Cloud.TRUST_CLOUD);

        const readTabIds = new Set(profile.calls('tabs.get').slice(readsBefore).map(call => call.args[0]));

        return {
            tabsRead: tabIdsOfGroups.map(tabIds => tabIds.map(tabId => readTabIds.has(tabId))),
            writtenKeys: storageWrites().flatMap(({keys}) => keys),
            urlsBefore,
            urlsAfter: await loadUrlsOfFirstGroup(),
            cloudUrls: gist.read().groups.find(group => group.id === groupIds[0]).tabs.map(tab => tab.url),
        };
    }

    test('The tabs of an untouched group', async t => {
        const {tabsRead} = await tabsReadBySync(t, cloudData => {
            const [firstGroup] = cloudData.groups;

            firstGroup.tabs.push({...firstGroup.tabs[0], url: 'https://example.com/First/c'});
        });

        assert.deepEqual(tabsRead, [[true, true], [false, false]]);
    });

    test('The tabs when only the order of the groups changed', async t => {
        const {tabsRead} = await tabsReadBySync(t, cloudData => {
            cloudData.groups.reverse();
        });

        assert.deepEqual(tabsRead, [[false, false], [false, false]]);
    });

    test('A new local tab before the tabs both sides have', async t => {
        const {tabsRead, writtenKeys, urlsBefore, urlsAfter, cloudUrls} = await tabsReadBySync(t, cloudData => {
            cloudData.colorScheme = 'dark';
        }, {openNewTab: true});

        // the tab stays in its place and goes to the cloud, so the sync did meet it
        assert.deepEqual(urlsBefore, ['new', 'a', 'b'].map(name => `https://example.com/First/${name}`));
        assert.deepEqual([urlsAfter, cloudUrls], [urlsBefore, urlsBefore]);
        assert.deepEqual(writtenKeys, ['colorScheme']);
        assert.deepEqual(tabsRead, [[false, false], [false, false]]);
    });

    // whatever changes the list of the tabs changes the group
    for (const [change, changeTabs, expectedTabsRead] of [
        ['moved', tabs => tabs.reverse(), [true, true]],
        ['removed', tabs => tabs.pop(), [true, false]],
    ]) {
        test(`a tab ${change} on another device: the sync goes through the tabs of its group`, async t => {
            const {tabsRead} = await tabsReadBySync(t, cloudData => changeTabs(cloudData.groups[0].tabs));

            assert.deepEqual(tabsRead, [expectedTabsRead, [false, false]]);
        });

        test(`a tab of an archived group ${change} on another device: the storage holds the list of the cloud`, async t => {
            const {profile, background, gist, Cloud, sync} = await startAddon(t);
            const Groups = await background.import('/js/groups.js');
            const tabs = await Promise.all(['a', 'b'].map(name => background.browser.tabs.create({url: `https://example.com/${name}`, active: false})));

            await profile.settled();
            const {id: groupId} = await Groups.add(undefined, tabs.map(tab => tab.id), 'Archive');
            await Groups.archiveToggle(groupId);
            await profile.settled();
            await sync();

            const cloudData = gist.read();

            changeTabs(cloudData.groups[0].tabs);
            gist.write(cloudData);

            await sync(Cloud.TRUST_CLOUD);

            const urlsOf = group => group.tabs.map(tab => tab.url);

            assert.equal(cloudData.groups[0].isArchive, true);
            assert.deepEqual(urlsOf(profile.snapshot().storage.local.groups[0]), urlsOf(cloudData.groups[0]));
        });
    }
});

describe('Cloud data of an older format is migrated and uploaded by the same sync', () => {
    test('An older cloud and nothing else differs: the cloud trusted', async t => {
        const {gist, Cloud, sync} = await startAddon(t);

        await sync();
        gist.write({...gist.read(), version: OLDER_VERSION});

        await sync(Cloud.TRUST_CLOUD);

        assert.equal(gist.read().version, MANIFEST.version);
    });

    test('An older cloud and nothing else differs: the local data trusted', async t => {
        const {gist, Cloud, sync} = await startAddon(t);

        await sync();
        gist.write({...gist.read(), version: OLDER_VERSION});

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(gist.read().version, MANIFEST.version);
    });

    test("A cloud of the add-on's format and nothing differs", async t => {
        const {gist, sync} = await startAddon(t);

        await sync();

        const uploadsBefore = gist.uploads;

        await sync();

        assert.equal(gist.uploads, uploadsBefore);
    });

    test('A record without tabs in an older cloud', async t => {
        const {background, gist, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const stub = {id: 'a-local-only-group-of-another-device', uploadToCloud: false};

        await Groups.add(undefined, [], 'First');
        await Groups.add(undefined, [], 'Second');
        await sync();

        const cloudData = gist.read();
        const [firstGroup, secondGroup] = cloudData.groups;

        cloudData.version = OLDER_VERSION;
        cloudData.groups = [firstGroup, stub, secondGroup];
        gist.write(cloudData);

        await sync();

        const {groups} = gist.read();

        assert.deepEqual(groups.map(group => group.id), [firstGroup.id, stub.id, secondGroup.id]);
        assert.deepEqual(groups[1], stub);
    });

    test('A cloud newer than the add-on', async t => {
        const {gist, runSync, sync, storageWrites} = await startAddon(t);

        await sync();
        gist.write({...gist.read(), version: `${ADDON_MAJOR + 1}.0`});

        const uploadsBefore = gist.uploads;
        const syncResult = await runSync();

        assert.deepEqual([syncResult.ok, syncResult.error.lang], [false, 'updateAddonToLatestVersion']);
        assert.deepEqual(storageWrites(), []);
        assert.equal(gist.uploads, uploadsBefore);
    });

    test('A newer cloud of another shape', async t => {
        const {gist, runSync, sync, storageWrites} = await startAddon(t);

        await sync();
        gist.write({...gist.read(), version: `${ADDON_MAJOR + 1}.0`, groups: {}});

        const uploadsBefore = gist.uploads;
        const syncResult = await runSync();

        assert.deepEqual([syncResult.ok, syncResult.error.lang], [false, 'updateAddonToLatestVersion']);
        assert.deepEqual(storageWrites(), []);
        assert.equal(gist.uploads, uploadsBefore);
    });
});

describe('What an older cloud did not hold comes from the local data', () => {
    // the cloud the first sync of the add-on uploaded, put back as an upload of a device on an older major after
    // `changeCloud` changed it
    function putOlderCloud(gist, changeCloud) {
        const cloudData = gist.read();

        cloudData.version = OLDER_VERSION;
        changeCloud(cloudData);
        gist.write(cloudData);
    }

    const storedOf = profile => profile.snapshot().storage.local;

    for (const [trustName, trust] of [['the cloud trusted', 'TRUST_CLOUD'], ['the local data trusted', 'TRUST_LOCAL']]) {
        test(`A setting an older cloud did not hold: ${trustName}`, async t => {
            const {profile, gist, Cloud, sync} = await startAddon(t, {showArchivedGroups: false});

            await sync();
            putOlderCloud(gist, cloudData => {
                delete cloudData.showArchivedGroups;
            });

            await sync(Cloud[trust]);

            assert.equal(storedOf(profile).showArchivedGroups, false);
            assert.equal(gist.read().showArchivedGroups, false);
        });
    }

    test('A setting an older cloud held', async t => {
        const {profile, gist, Cloud, sync} = await startAddon(t, {closePopupAfterChangeGroup: true});

        await sync();
        putOlderCloud(gist, cloudData => {
            cloudData.closePopupAfterChangeGroup = false;
        });

        await sync(Cloud.TRUST_CLOUD);

        assert.equal(storedOf(profile).closePopupAfterChangeGroup, false);
    });

    // `theme` is the name the format 5 kept the color scheme under
    test('A setting an older cloud held under an older name', async t => {
        const {profile, gist, Cloud, sync} = await startAddon(t, {colorScheme: 'light'});

        await sync();
        putOlderCloud(gist, cloudData => {
            delete cloudData.colorScheme;
            cloudData.theme = 'dark';
        });

        await sync(Cloud.TRUST_CLOUD);

        const cloudData = gist.read();

        assert.equal(storedOf(profile).colorScheme, 'dark');
        assert.deepEqual([cloudData.colorScheme, Object.hasOwn(cloudData, 'theme')], ['dark', false]);
    });

    test('A key of a group an older cloud did not hold', async t => {
        const {profile, background, gist, Cloud, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const {id: groupId} = await Groups.add(undefined, [], 'On both sides');

        await Groups.update(groupId, {isSticky: true});
        await sync();
        putOlderCloud(gist, cloudData => {
            delete cloudData.groups.find(group => group.id === groupId).isSticky;
        });

        await sync(Cloud.TRUST_CLOUD);

        assert.equal(storedOf(profile).groups.find(group => group.id === groupId).isSticky, true);
        assert.equal(gist.read().groups.find(group => group.id === groupId).isSticky, true);
    });

    test('A group of an older cloud the local data does not have', async t => {
        const {profile, background, gist, Cloud, sync} = await startAddon(t, {defaultGroupProps: {isSticky: true}});
        const Groups = await background.import('/js/groups.js');
        const cloudGroupId = crypto.randomUUID();

        // the local group is not sticky: the key can come from the local default group alone
        const {id: localGroupId} = await Groups.add(undefined, [], 'On both sides');

        await Groups.update(localGroupId, {isSticky: false});
        await sync();
        putOlderCloud(gist, cloudData => {
            const {isSticky, ...recordWithoutKey} = structuredClone(cloudData.groups[0]);

            cloudData.groups.push({...recordWithoutKey, id: cloudGroupId, title: 'Only in the cloud'});
        });

        await sync(Cloud.TRUST_CLOUD);

        assert.equal(storedOf(profile).groups.find(group => group.id === cloudGroupId).isSticky, true);
        assert.equal(gist.read().groups.find(group => group.id === cloudGroupId).isSticky, true);
    });

    // the local default group and the one of the cloud after a trust-cloud sync with an older cloud: locally there was
    // `localDefaultGroup`, the cloud has `cloudDefaultGroup`, and, with `withGroup`, a group whose record has no
    // key `isSticky`
    async function syncDefaultGroup(t, localDefaultGroup, cloudDefaultGroup, withGroup = true) {
        const {profile, background, gist, Cloud, sync} = await startAddon(t, {defaultGroupProps: localDefaultGroup});

        if (withGroup) {
            const Groups = await background.import('/js/groups.js');

            await Groups.add(undefined, [], 'On both sides');
        }

        await sync();
        putOlderCloud(gist, cloudData => {
            cloudData.defaultGroupProps = cloudDefaultGroup;

            for (const group of cloudData.groups) {
                delete group.isSticky;
            }
        });

        await sync(Cloud.TRUST_CLOUD);

        return {local: storedOf(profile).defaultGroupProps, cloud: gist.read().defaultGroupProps};
    }

    test('A key of the default group an older cloud did not know', async t => {
        const defaultGroup = await syncDefaultGroup(t, {isSticky: true, iconColor: 'red'}, {iconColor: 'blue'});

        assert.deepEqual(defaultGroup.local, {isSticky: true, iconColor: 'blue'});
        assert.deepEqual(defaultGroup.cloud, {isSticky: true, iconColor: 'blue'});
    });

    test('A key of the default group an older cloud had at its default', async t => {
        const defaultGroup = await syncDefaultGroup(t, {isSticky: true, iconColor: 'red'}, {});

        assert.deepEqual(defaultGroup.local, {isSticky: true});
    });

    test('The default group when an older cloud has no group', async t => {
        const defaultGroup = await syncDefaultGroup(t, {isSticky: true, iconColor: 'red'}, {iconColor: 'blue'}, false);

        assert.deepEqual(defaultGroup.local, {isSticky: true, iconColor: 'blue'});
    });
});

describe('Damaged cloud data stops the sync', () => {
    // a sync of `addon` with the cloud its first sync uploaded, put back after `damageCloud` changed it: the sync fails
    // with the error of a gist that has incorrect data, and nothing is written locally or into the cloud
    async function syncWithDamagedCloud(addon, damageCloud, trust = null) {
        const {gist, runSync, sync, storageWrites} = addon;

        await sync();

        const cloudData = gist.read();

        damageCloud(cloudData);
        gist.write(cloudData);

        const uploadsBefore = gist.uploads;
        const syncResult = await runSync(trust);

        assert.deepEqual([syncResult.ok, syncResult.error.lang], [false, 'githubInvalidGistContent']);
        assert.deepEqual(storageWrites(), []);
        assert.equal(gist.uploads, uploadsBefore);
    }

    // the same for a cloud put back without the key `absentKey`
    async function syncWithoutCloudKey(addon, absentKey, trust = null) {
        await syncWithDamagedCloud(addon, cloudData => {
            delete cloudData[absentKey];
        }, trust);
    }

    test('The cloud lacks a setting: the cloud trusted', async t => {
        const addon = await startAddon(t, {colorScheme: 'dark'});

        await syncWithoutCloudKey(addon, 'colorScheme', addon.Cloud.TRUST_CLOUD);

        assert.deepEqual(await addon.background.browser.storage.local.get('colorScheme'), {colorScheme: 'dark'});
    });

    test('The cloud lacks a setting: the local data trusted', async t => {
        const addon = await startAddon(t, {colorScheme: 'dark'});

        await syncWithoutCloudKey(addon, 'colorScheme', addon.Cloud.TRUST_LOCAL);

        assert.deepEqual(await addon.background.browser.storage.local.get('colorScheme'), {colorScheme: 'dark'});
    });

    test('The cloud lacks the default group', async t => {
        await syncWithoutCloudKey(await startAddon(t), 'defaultGroupProps');
    });

    test('An older cloud lacks the default group', async t => {
        await syncWithDamagedCloud(await startAddon(t), cloudData => {
            cloudData.version = OLDER_VERSION;
            delete cloudData.defaultGroupProps;
        });
    });

    test('The cloud lacks the version', async t => {
        await syncWithoutCloudKey(await startAddon(t), 'version');
    });

    test('The cloud has no list of groups', async t => {
        await syncWithDamagedCloud(await startAddon(t), cloudData => {
            cloudData.groups = {};
        });
    });

    test('A group of the cloud without tabs', async t => {
        const addon = await startAddon(t);
        const Groups = await addon.background.import('/js/groups.js');

        await Groups.add(undefined, [], 'First');

        await syncWithDamagedCloud(addon, cloudData => {
            const [group] = cloudData.groups;

            // a group that is uploaded, not the record of a local-only group of another device
            assert.equal(group.uploadToCloud, true);

            delete group.tabs;
        });
    });
});

describe('The local-only settings stay local', () => {
    test('The first sync', async t => {
        const {gist, sync, localOnlySettingsOf} = await startAddon(t);

        await sync();

        assert.deepEqual(localOnlySettingsOf(gist.read()), []);
    });

    test('A cloud with a local-only setting', async t => {
        const {background, gist, Cloud, sync} = await startAddon(t);
        const localPath = await background.browser.storage.local.get('autoBackupFilePath');

        await sync();
        gist.write({...gist.read(), autoBackupFilePath: 'the-path-of-another-device'});

        const uploadsBefore = gist.uploads;

        await sync(Cloud.TRUST_CLOUD);

        assert.deepEqual(await background.browser.storage.local.get('autoBackupFilePath'), localPath);
        assert.equal(gist.uploads, uploadsBefore);
    });

    test('An older cloud', async t => {
        const {gist, sync, localOnlySettingsOf} = await startAddon(t);

        await sync();

        const cloudData = gist.read();

        for (const key of localOnlySettingsOf(cloudData)) {
            delete cloudData[key];
        }

        gist.write({...cloudData, version: OLDER_VERSION});

        await sync();

        assert.deepEqual(localOnlySettingsOf(gist.read()), []);
    });
});

describe('The inside of the sync', () => {
    const SUB_GROUP = {id: 'abcd1234', title: 'Sub', collapsed: false, color: 'blue'};

    // a sticky group both sides have, and the cloud of the format of the add-on put back after the key `pickKey` names
    // was taken out of the record of that group, as a hand does it. Gives the key and what the next sync left
    async function syncWithErasedKey(t, pickKey, trust) {
        const {profile, background, gist, Cloud, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const {id: groupId} = await Groups.add(undefined, [], 'On both sides');

        await Groups.update(groupId, {isSticky: true});
        await sync();

        const cloudData = gist.read();
        const record = groupOf(cloudData.groups, groupId);
        const key = pickKey(record);

        delete record[key];
        gist.write(cloudData);

        const uploadsBefore = gist.uploads;

        await sync(Cloud[trust]);

        return {
            key,
            uploads: gist.uploads - uploadsBefore,
            localGroup: groupOf(profile.snapshot().storage.local.groups, groupId),
            cloudRecord: groupOf(gist.read().groups, groupId),
        };
    }

    test('a record of a group that lost a key by hand in a cloud of the format of the add-on, the cloud trusted: the local group keeps its value, and that same sync uploads the record with it', async t => {
        const {uploads, localGroup, cloudRecord} = await syncWithErasedKey(t, () => 'isSticky', 'TRUST_CLOUD');

        assert.deepEqual([localGroup.isSticky, cloudRecord.isSticky, uploads], [true, true, 1]);
    });

    // the last key, given back, stands where it stood: a comparison of the records as texts sees no difference
    for (const [trustName, trust] of [['the cloud trusted', 'TRUST_CLOUD'], ['the local data trusted', 'TRUST_LOCAL']]) {
        test(`a record of a group that lost its last key by hand in a cloud of the format of the add-on, ${trustName}: that same sync uploads the record with the key`, async t => {
            const {key, uploads, cloudRecord} = await syncWithErasedKey(t, record => Object.keys(record).at(-1), trust);

            assert.deepEqual([Object.hasOwn(cloudRecord, key), uploads], [true, 1]);
        });
    }

    // a group of two tabs both sides have, the first tab in a sub-group when `inSubGroup`, and a trust-cloud sync of the
    // cloud put back after `changeTab` changed the record of that tab. Gives the same tab as it is locally after the sync
    async function syncMatchedTab(t, {isArchive, inSubGroup = false}, changeTab) {
        const {profile, background, gist, Cloud, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const Cache = await background.import('/js/cache.js');
        const tabs = await Promise.all(['a', 'b'].map(name => background.browser.tabs.create({url: `https://example.com/${name}`, active: false})));

        await profile.settled();

        const {id: groupId} = await Groups.add(undefined, tabs.map(tab => tab.id), 'On both sides');

        if (inSubGroup) {
            await Cache.setTabSubGroupId(tabs[0].id, SUB_GROUP.id);
            await Groups.update(groupId, {subGroups: [SUB_GROUP]});
        }

        if (isArchive) {
            await Groups.archiveToggle(groupId);
        }

        await sync();

        const cloudData = gist.read();
        const record = groupOf(cloudData.groups, groupId);

        assert.deepEqual([record.isArchive, record.tabs[0].subGroupId], [isArchive, inSubGroup ? SUB_GROUP.id : undefined]);

        changeTab(record.tabs[0], record);
        gist.write(cloudData);

        await sync(Cloud.TRUST_CLOUD);

        return (await Groups.load(groupId, true)).group.tabs[0];
    }

    for (const isArchive of [false, true]) {
        const group = isArchive ? 'an archived group' : 'a group';

        test(`a tab of ${group} both sides have, put into a sub-group on another device: the local tab is in that sub-group`, async t => {
            const tab = await syncMatchedTab(t, {isArchive}, (cloudTab, record) => {
                cloudTab.subGroupId = SUB_GROUP.id;
                record.subGroups = [SUB_GROUP];
            });

            assert.equal(tab.subGroupId, SUB_GROUP.id);
        });

        test(`a tab of ${group} both sides have, taken out of its sub-group on another device: the local tab is in no sub-group`, async t => {
            const tab = await syncMatchedTab(t, {isArchive, inSubGroup: true}, (cloudTab, record) => {
                delete cloudTab.subGroupId;
                record.subGroups = [];
            });

            assert.equal(tab.subGroupId, undefined);
        });
    }

    test('a tab of an archived group both sides have, with another time of its last use in the cloud: the storage holds the time of the cloud', async t => {
        const tab = await syncMatchedTab(t, {isArchive: true}, cloudTab => {
            cloudTab.lastAccessed = 1_700_000_000_000;
        });

        assert.equal(tab.lastAccessed, 1_700_000_000_000);
    });

    test('the default group names containers no group and no tab uses: the first sync passes, and the cloud describes them', async t => {
        const {profile, background, gist, PageSettings, sync} = await startAddon(t);
        const addContainer = name => background.browser.contextualIdentities.create({name, icon: 'briefcase', color: 'orange'});
        const forNewTabs = await addContainer('For new tabs');
        const excluded = await addContainer('Excluded');

        await PageSettings.save({defaultGroupProps: {
            newTabContainer: forNewTabs.cookieStoreId,
            excludeContainersForReOpen: [excluded.cookieStoreId],
        }});
        await profile.settled();

        await sync();

        const {containers, defaultGroupProps} = gist.read();
        const describedNames = [defaultGroupProps.newTabContainer, ...defaultGroupProps.excludeContainersForReOpen].map(id => containers[id].name);

        assert.deepEqual(describedNames, ['For new tabs', 'Excluded']);
    });

    // the saved errors are what the user sends to the developer: a cause that stopped the sync for good is there
    for (const [cloud, changeCloud, expectedErrors] of [
        ['a cloud without the version', cloudData => delete cloudData.version, ['githubInvalidGistContent']],
        ['a cloud whose groups are no list', cloudData => cloudData.groups = {}, ['githubInvalidGistContent']],
        ['a cloud without a setting', cloudData => delete cloudData.colorScheme, ['githubInvalidGistContent']],
        ['a cloud newer than the add-on', cloudData => cloudData.version = `${ADDON_MAJOR + 1}.0`, []],
    ]) {
        test(`${cloud}: the sync leaves ${expectedErrors.length ? 'its error among the saved errors' : 'no saved error, the refusal is expected'}`, async t => {
            const {background, gist, runSync, sync} = await startAddon(t);
            const {Errors} = await background.import('/js/logger.js');

            await sync();

            const cloudData = gist.read();

            changeCloud(cloudData);
            gist.write(cloudData);

            const errorsBefore = Errors.get().length;

            assert.equal((await runSync()).ok, false);

            const savedErrors = JSON.stringify(Errors.get().slice(errorsBefore));

            assert.deepEqual(['githubInvalidGistContent', 'updateAddonToLatestVersion'].filter(key => savedErrors.includes(key)), expectedErrors);
        });
    }
});

describe('The sync tells a container by its name, color and icon', () => {
    test('A container the device lacks', async t => {
        const {profile, background, gist, Cloud, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const container = await background.browser.contextualIdentities.create({name: 'From the cloud', icon: 'briefcase', color: 'orange'});

        await profile.settled();

        const {id: groupId} = await Groups.add(undefined, [], 'On both sides');

        await Groups.update(groupId, {newTabContainer: container.cookieStoreId});
        await sync();

        await background.browser.contextualIdentities.remove(container.cookieStoreId);
        await profile.settled();

        // a key lost by hand makes that same sync upload
        const cloudData = gist.read();

        delete groupOf(cloudData.groups, groupId).isSticky;
        gist.write(cloudData);

        await sync(Cloud.TRUST_CLOUD);

        const createdContainers = (await background.browser.contextualIdentities.query({})).filter(({name}) => name === 'From the cloud');
        const localGroup = groupOf(profile.snapshot().storage.local.groups, groupId);
        const {groups, containers} = gist.read();
        const describedContainer = containers[groupOf(groups, groupId).newTabContainer];

        assert.deepEqual(
            [createdContainers.map(({cookieStoreId}) => cookieStoreId), [describedContainer.name, describedContainer.color, describedContainer.icon]],
            [[localGroup.newTabContainer], ['From the cloud', 'orange', 'briefcase']]
        );
    });

    // a group with one open tab of a container that has `default` in its name, after its first sync
    async function syncTabOfDefaultNamedContainer(t) {
        const addon = await startAddon(t);
        const {profile, background, sync} = addon;
        const Groups = await background.import('/js/groups.js');
        const container = await background.browser.contextualIdentities.create({name: 'my default', icon: 'briefcase', color: 'orange'});
        const tab = await background.browser.tabs.create({url: 'https://example.com/a', cookieStoreId: container.cookieStoreId, active: false});

        await profile.settled();

        const {id: groupId} = await Groups.add(undefined, [tab.id], 'On both sides');

        await sync();

        return {...addon, container, tab, groupId};
    }

    test('A container with `default` in its name', async t => {
        const {gist, groupId} = await syncTabOfDefaultNamedContainer(t);
        const {groups, containers} = gist.read();
        const [cloudTab] = groupOf(groups, groupId).tabs;

        assert.equal(containers[cloudTab.cookieStoreId]?.name, 'my default');
    });

    test('A tab stays in its container through a sync', async t => {
        const {background, gist, sync, container, tab, groupId} = await syncTabOfDefaultNamedContainer(t);
        const cloudData = gist.read();

        groupOf(cloudData.groups, groupId).title = 'Renamed on another device';
        gist.write(cloudData);

        await sync();

        const openTabs = await background.browser.tabs.query({url: 'https://example.com/*'});

        assert.deepEqual(openTabs.map(({id, cookieStoreId}) => ({id, cookieStoreId})), [{id: tab.id, cookieStoreId: container.cookieStoreId}]);
    });

    test('a tab of a container with `default` in its name, its group archived on another device: the storage holds the tab with its container', async t => {
        const {profile, gist, sync, container, groupId} = await syncTabOfDefaultNamedContainer(t);
        const cloudData = gist.read();

        groupOf(cloudData.groups, groupId).isArchive = true;
        gist.write(cloudData);

        await sync();

        const savedGroup = groupOf(profile.snapshot().storage.local.groups, groupId);

        assert.deepEqual([savedGroup.isArchive, savedGroup.tabs.map(tab => tab.cookieStoreId)], [true, [container.cookieStoreId]]);
    });
});
