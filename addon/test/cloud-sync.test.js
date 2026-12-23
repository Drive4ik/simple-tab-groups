// The spec `cloud-sync`: which settings a sync writes locally after the merge, when it tells the open pages of the
// groups, and what it does with cloud data of an older format, with what that format did not hold, with damaged cloud
// data, with the local-only settings and with a key that is not of the cloud. A test is named by its scenario and
// looks at that alone: what was written into the storage and by whom, what the subscribers of the settings and of the
// groups were told, whether the sync uploaded, and which keys of the data the cloud holds after it and in which order.
// Of the merge of the groups two
// things are checked: a key of a group and of the default group an older cloud did not hold, and a list of containers
// of a group and of the default group; of the merge of the tabs, whether the list of the tabs of a group changed, and
// what becomes of the title, the icon and the thumbnail of a tab. Of the merge of the containers three things are
// checked: the first gist describes the containers of the default group, a tab keeps a container that has `default`
// in its name, and a container the device lacks is created and stays described in the cloud. The last groups: what a
// sync asked to trust the cloud does without a gist or without the file of the sync in a revision, and what is left
// in the window of a loaded group the cloud archives, with the `unloaded` event of the groups.
// A test that stands on no scenario says what happens, in lower case; most of them are the group `The inside of the
// sync`.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';
import {serveGithubGist} from './github-gist-prop.js';
import {installEntries, toOldFormat, loadNewGroup} from './migration-entries-prop.js';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const MESSAGES = JSON.parse(readFileSync(new URL('../src/_locales/en/messages.json', import.meta.url), 'utf8'));
const ADDON_MAJOR = Number.parseInt(MANIFEST.version, 10);

const GIST_TOKEN = 'the-token-of-the-gist';
const OLDER_VERSION = '5.3'; // the version of the data of an older major

const TRUSTS = [['the cloud trusted', 'TRUST_CLOUD'], ['the local data trusted', 'TRUST_LOCAL']];

const groupOf = (groups, groupId) => groups.find(group => group.id === groupId);
const reversed = object => Object.fromEntries(Object.entries(object).reverse());

// the add-on at work with the sync set up and the options page open, GitHub is the gist of the prop. `runSync` is the call
// a sync button of the page makes, and gives the result of the sync; `sync` is the same for a sync that must pass. A
// test takes the cloud from the add-on itself: the first sync uploads its data, and the test puts it back changed, as an
// upload of another device. `withEntriesOfTest`: the entries of migration-entries-prop.js, the add-on's own convert
// nothing in a gist
async function startAddon(t, stored = {}, {withEntriesOfTest = false, browser = {}} = {}) {
    const profile = launch(t, {browser, storage: {local: {...await loadFreshData(t), syncOptionsLocation: 'local', githubGistToken: GIST_TOKEN, ...stored}}});
    const page = profile.addon.open('/options/options.html'); // before the start: the add-on meets its tab as it reads the tabs
    const background = profile.addon.background();

    if (withEntriesOfTest) {
        await installEntries(background);
    }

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

    async function runSync(trust, revision) {
        writesBeforeSync = profile.calls('storage.local.set').length;

        const syncResult = await sendMessageModule('BG.cloudSync', {trust, revision});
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

// the answer to a request of a revision of the gist of the prop: a revision made before the gist had the file of the sync
function serveRevisionWithoutFile(profile) {
    profile.network('https://api.github.com/gists/gist1/', () => Response.json({
        id: 'gist1',
        public: false,
        updated_at: new Date(profile.time).toISOString(),
        files: {'another-file.json': {raw_url: `https://gist.githubusercontent.com/user/gist1/raw/${'1'.repeat(40)}/another-file.json`, content: '{}', truncated: false}},
        history: [{version: 'commit0'}],
    }));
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

    for (const [trustName, trust] of TRUSTS) {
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

describe('The cloud holds its containers', () => {
    for (const [cloudTitle, version] of [['The cloud', null], ['An older cloud', OLDER_VERSION]]) {
        test(`${cloudTitle} lacks the containers`, async t => {
            const {gist, runSync, sync, storageWrites} = await startAddon(t);

            await sync();

            const {containers, ...cloudData} = gist.read();

            gist.write({...cloudData, version: version ?? cloudData.version});

            const uploadsBefore = gist.uploads;
            const syncResult = await runSync();

            assert.deepEqual([syncResult.ok, syncResult.error?.lang], [false, 'githubInvalidGistContent']);
            assert.deepEqual(storageWrites(), []);
            assert.equal(gist.uploads, uploadsBefore);
        });
    }

    test('The first gist of data that names no container', async t => {
        const {gist, sync} = await startAddon(t);

        await sync();

        assert.deepEqual(gist.read().containers, {});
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

describe('A key that is not of the cloud takes no part in a sync', () => {
    const PINNED_TABS = [{url: 'https://example.com/pinned', title: 'Pinned', cookieStoreId: 'cloud-container-9'}];

    // the cloud after a sync that uploads: its first sync uploaded it, `changeCloud` wrote into it by hand, and a group
    // was created locally
    async function syncAfterChangeByHand(addon, changeCloud) {
        const {background, gist, Cloud, sync} = addon;
        const Groups = await background.import('/js/groups.js');

        await sync();

        const cloudData = gist.read();

        changeCloud(cloudData);
        gist.write(cloudData);

        await Groups.add(undefined, [], 'Created locally');

        const uploadsBefore = gist.uploads;

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(gist.uploads, uploadsBefore + 1);

        return gist.read();
    }

    test('Pinned tabs of a container the gist does not describe', async t => {
        const cloudData = await syncAfterChangeByHand(await startAddon(t), cloudData => {
            cloudData.pinnedTabs = structuredClone(PINNED_TABS);
        });

        assert.deepEqual(cloudData.pinnedTabs, PINNED_TABS);
    });

    test('Pinned tabs of a container the gist describes', async t => {
        const cloudData = await syncAfterChangeByHand(await startAddon(t), cloudData => {
            cloudData.pinnedTabs = structuredClone(PINNED_TABS);
            cloudData.containers['cloud-container-9'] = {name: 'Work', icon: 'briefcase', color: 'orange', cookieStoreId: 'cloud-container-9'};
        });

        assert.deepEqual(cloudData.pinnedTabs, PINNED_TABS);
    });

    test('A key of no meaning through an upload', async t => {
        const cloudData = await syncAfterChangeByHand(await startAddon(t), cloudData => {
            cloudData.testKey = {groups: [1], version: null};
        });

        assert.deepEqual(cloudData.testKey, {groups: [1], version: null});
    });

    test('A local-only setting through an upload', async t => {
        const addon = await startAddon(t);
        const localPath = await addon.background.browser.storage.local.get('autoBackupFilePath');

        const cloudData = await syncAfterChangeByHand(addon, cloudData => {
            cloudData.autoBackupFilePath = 'the-path-of-another-device';
        });

        assert.equal(cloudData.autoBackupFilePath, 'the-path-of-another-device');
        assert.deepEqual(await addon.background.browser.storage.local.get('autoBackupFilePath'), localPath);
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

    // the key, given back, leaves the record equal to the local group: a comparison of the records sees no difference
    for (const [trustName, trust] of TRUSTS) {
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

    test('a sync with an empty token: the sync fails and leaves no saved error, the sync is on and not set up', async t => {
        const {background, runSync} = await startAddon(t, {githubGistToken: ''});
        const {Errors} = await background.import('/js/logger.js');
        const errorsBefore = Errors.get().length;

        const syncResult = await runSync();

        assert.deepEqual([syncResult.ok, syncResult.error.lang], [false, 'githubInvalidToken']);
        assert.deepEqual(Errors.get().slice(errorsBefore), []);
    });

    test('a check of a token GitHub takes: the check passes and leaves no saved error', async t => {
        const {profile, background, page} = await startAddon(t);
        const {Errors} = await background.import('/js/logger.js');
        const {default: GithubGist} = await page.import('/js/sync/cloud/githubgist.js');

        // a gist without files: 422 is the answer of GitHub to a token it takes
        profile.network('https://api.github.com/gists', () => Response.json({message: 'Validation Failed'}, {status: 422}));

        const errorsBefore = Errors.get().length;

        await new GithubGist(GIST_TOKEN, 'check-token').checkToken();
        await profile.settled();

        assert.deepEqual(Errors.get().slice(errorsBefore), []);
    });

    test('the first sync without a gist: the sync passes and leaves no saved error', async t => {
        const {background, sync} = await startAddon(t);
        const {Errors} = await background.import('/js/logger.js');
        const errorsBefore = Errors.get().length;

        await sync();

        assert.deepEqual(Errors.get().slice(errorsBefore), []);
    });

    test('a page reads the gist of a token that has no gist: it gets `githubNotFound`, and no error is saved', async t => {
        const {profile, background, page} = await startAddon(t);
        const {Errors} = await background.import('/js/logger.js');
        const {default: GithubGist} = await page.import('/js/sync/cloud/githubgist.js');
        const errorsBefore = Errors.get().length;

        const error = await new GithubGist(GIST_TOKEN, 'a-file-no-gist-has.json').getInfo().catch(error => error);
        await profile.settled();

        assert.equal(error.lang, 'githubNotFound');
        assert.deepEqual(Errors.get().slice(errorsBefore), []);
    });

    // a refusal of what was asked for: the developer reads it in the saved errors
    test('a restore of a revision without the file of the sync: `githubNotFound` stays among the saved errors', async t => {
        const {profile, background, Cloud, runSync, sync} = await startAddon(t);
        const {Errors} = await background.import('/js/logger.js');

        await sync();
        serveRevisionWithoutFile(profile);

        const errorsBefore = Errors.get().length;

        await runSync(Cloud.TRUST_CLOUD, 'the-revision-without-the-file');

        const savedErrors = Errors.get().slice(errorsBefore);

        assert.deepEqual([savedErrors.length, JSON.stringify(savedErrors).includes('githubNotFound')], [1, true]);
    });
});

describe('The default container has one name in the cloud', () => {
    // the stub names the default container of a tab `firefox-default` in any browser: the group has no tab
    test('A browser with another name of the default container', async t => {
        const {profile, background, gist, sync} = await startAddon(t, {}, {browser: {name: 'IceCat', vendor: 'GNU'}});
        const Constants = await background.import('/js/constants.js');
        const Groups = await background.import('/js/groups.js');

        assert.equal(Constants.DEFAULT_COOKIE_STORE_ID, 'icecat-default');

        const {id: groupId} = await Groups.add(undefined, [], 'Without a container');

        await sync();

        const uploadsBefore = gist.uploads;

        await sync();

        assert.equal(groupOf(gist.read().groups, groupId).newTabContainer, 'cloud-container-default');
        assert.equal(groupOf(profile.snapshot().storage.local.groups, groupId).newTabContainer, 'icecat-default');
        assert.equal(gist.uploads, uploadsBefore);
    });

    test('The name of the default container in the cloud', async t => {
        const {profile, background, gist, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const {id: groupId} = await Groups.add(undefined, [], 'Without a container');

        await sync();

        assert.equal(groupOf(gist.read().groups, groupId).newTabContainer, 'cloud-container-default');
        assert.equal(groupOf(profile.snapshot().storage.local.groups, groupId).newTabContainer, 'firefox-default');
    });

    test('A cloud that names the default container another way', async t => {
        const {background, gist, Cloud, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const {id: groupId} = await Groups.add(undefined, [], 'Without a container');

        await sync();

        const cloudData = gist.read();

        groupOf(cloudData.groups, groupId).newTabContainer = 'icecat-default';
        gist.write(cloudData);

        await Groups.add(undefined, [], 'Created locally');

        const uploadsBefore = gist.uploads;

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(gist.uploads, uploadsBefore + 1);
        assert.equal(groupOf(gist.read().groups, groupId).newTabContainer, 'cloud-container-default');
    });

    test('A tab without a container stays through a sync', async t => {
        const {profile, background, gist, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const tab = await background.browser.tabs.create({url: 'https://example.com/a', active: false});

        await profile.settled();

        const {id: groupId} = await Groups.add(undefined, [tab.id], 'On both sides');

        await sync();

        const cloudData = gist.read();

        groupOf(cloudData.groups, groupId).title = 'Renamed on another device';
        gist.write(cloudData);

        const createsBefore = profile.calls('tabs.create').length;

        await sync();

        const openTabs = await background.browser.tabs.query({url: 'https://example.com/*'});

        assert.deepEqual(openTabs.map(({id}) => id), [tab.id]);
        assert.equal(profile.calls('tabs.create').length, createsBefore);
    });
});

describe('A group the cloud removes keeps its containers', () => {
    // the group in the storage after the cloud removed it, a trust-cloud sync ran and the removal was undone
    async function removeByCloudAndUndo(addon, groupId) {
        const {profile, background, gist, Cloud, sync} = addon;
        const Groups = await background.import('/js/groups.js');

        await sync();

        const cloudData = gist.read();

        cloudData.groups = cloudData.groups.filter(group => group.id !== groupId);
        gist.write(cloudData);

        await sync(Cloud.TRUST_CLOUD);

        assert.equal(groupOf(profile.snapshot().storage.local.groups, groupId), undefined);

        await Groups.restore(groupId);
        await profile.settled();

        return groupOf(profile.snapshot().storage.local.groups, groupId);
    }

    test('The removal of a group with a container is undone', async t => {
        const addon = await startAddon(t);
        const {profile, background} = addon;
        const Groups = await background.import('/js/groups.js');
        const {cookieStoreId: workId} = await background.browser.contextualIdentities.create({name: 'Work', icon: 'briefcase', color: 'orange'});

        await profile.settled();

        const {id: groupId} = await Groups.add(undefined, [], 'In Work');

        await Groups.add(undefined, [], 'Kept');
        await Groups.update(groupId, {newTabContainer: workId, catchTabContainers: [workId]});

        const group = await removeByCloudAndUndo(addon, groupId);

        assert.deepEqual([group.newTabContainer, group.catchTabContainers], [workId, [workId]]);
    });

    test('The removal of a group without a container is undone', async t => {
        const addon = await startAddon(t);
        const Groups = await addon.background.import('/js/groups.js');
        const {id: groupId} = await Groups.add(undefined, [], 'Without a container');

        await Groups.add(undefined, [], 'Kept');

        const group = await removeByCloudAndUndo(addon, groupId);

        assert.equal(group.newTabContainer, 'firefox-default');
    });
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

describe('The cloud is uploaded only when its data differs', () => {
    const TAB_KEYS = ['url', 'title', 'cookieStoreId', 'groupId', 'subGroupId', 'favIconUrl', 'thumbnail', 'lastAccessed', 'openerOffset'];

    // the cloud put back as an upload of a device on an older major: the format `5.0` of the entries of the test
    function putOlderCloud(gist, changeCloud = () => {}) {
        const cloudData = {...toOldFormat(gist.read(), '5.0'), version: OLDER_VERSION};

        changeCloud(cloudData);
        gist.write(cloudData);
    }

    // the order of the spec `addon-data`, "A backup file holds its keys in one order"
    async function assertKeysInOrder(t, cloudData) {
        const settingKeys = Object.keys(await loadFreshData(t)).filter(key => key !== 'version' && key !== 'groups');
        const groupKeys = Object.keys(await loadNewGroup(t, 'A new group'));
        const inOrder = (object, keys) => keys.filter(key => Object.hasOwn(object, key));
        const tabs = cloudData.groups.flatMap(group => group.tabs);

        // the scene is whole
        assert.equal(Object.keys(cloudData.defaultGroupProps).length > 1 && tabs.length > 1, true);

        assert.deepEqual(Object.keys(cloudData), inOrder(cloudData, ['version', 'groups', ...settingKeys, 'containers']));
        assert.deepEqual(Object.keys(cloudData.defaultGroupProps), inOrder(cloudData.defaultGroupProps, groupKeys));

        for (const group of cloudData.groups) {
            assert.deepEqual(Object.keys(group), inOrder(group, groupKeys));
        }

        for (const tab of tabs) {
            assert.deepEqual(Object.keys(tab), inOrder(tab, TAB_KEYS));
        }
    }

    for (const [trustName, trust] of TRUSTS) {
        test(`A record whose keys stand in another order: ${trustName}`, async t => {
            const {background, gist, Cloud, sync} = await startAddon(t);
            const Groups = await background.import('/js/groups.js');

            await Groups.add(undefined, [], 'On both sides');
            await sync();

            const cloudData = gist.read();

            cloudData.groups = cloudData.groups.map(reversed);
            gist.write(cloudData);

            const uploadsBefore = gist.uploads;

            await sync(Cloud[trust]);

            assert.equal(gist.uploads, uploadsBefore);
        });

        test(`A setting whose value holds its keys in another order: ${trustName}`, async t => {
            const {gist, Cloud, sync, settingsWrites} = await startAddon(t);

            await sync();

            const cloudData = gist.read();

            assert.equal(Object.keys(cloudData.hotkeys[0]).length > 1, true);

            cloudData.hotkeys = cloudData.hotkeys.map(reversed);
            gist.write(cloudData);

            const uploadsBefore = gist.uploads;

            await sync(Cloud[trust]);

            assert.equal(gist.uploads, uploadsBefore);
            assert.deepEqual(settingsWrites(), []);
        });
    }

    test('The sync after the one that migrated the cloud', async t => {
        const {background, gist, Cloud, sync} = await startAddon(t, {}, {withEntriesOfTest: true});
        const Groups = await background.import('/js/groups.js');

        await Groups.add(undefined, [], 'On both sides');
        await sync();
        putOlderCloud(gist);

        await sync(Cloud.TRUST_CLOUD);

        const uploadsBefore = gist.uploads;

        assert.equal(gist.read().version, MANIFEST.version);

        await sync();

        assert.equal(gist.uploads, uploadsBefore);
    });

    test('What a sync uploads', async t => {
        // an archived group keeps its tabs in the storage
        const group = await loadNewGroup(t, 'Reversed', {isArchive: true, tabs: [
            reversed({url: 'https://example.com/a', title: 'A', lastAccessed: 5}),
            reversed({url: 'https://example.com/b', title: 'B', lastAccessed: 6, openerOffset: -1}),
        ]});
        const {hotkeys} = await loadFreshData(t);
        const {gist, sync} = await startAddon(t, {
            defaultGroupProps: {isSticky: true, prependTitleToWindow: true, iconViewType: 'title'},
            groups: [reversed(group)],
            hotkeys: hotkeys.map(reversed),
            browserSettings: {verticalTabs: true, newTabPosition: 'atEnd'},
        });

        await sync();

        const cloudData = gist.read();

        await assertKeysInOrder(t, cloudData);

        assert.deepEqual(cloudData.hotkeys, hotkeys);
        assert.equal(cloudData.hotkeys.length > 0, true);

        for (const hotkey of cloudData.hotkeys) {
            assert.deepEqual(Object.keys(hotkey), ['value', 'action', 'groupId']);
        }

        assert.deepEqual(cloudData.browserSettings, {newTabPosition: 'atEnd', verticalTabs: true});
        assert.deepEqual(Object.keys(cloudData.browserSettings), ['newTabPosition', 'verticalTabs']);
    });

    test('What a trust-cloud sync uploads', async t => {
        // the entry that renames `sticky` leaves `isSticky` last in the default group
        const defaultGroupProps = {isSticky: true, muteTabsWhenGroupCloseAndRestoreWhenOpen: true};
        const {profile, background, gist, Cloud, sync} = await startAddon(t, {defaultGroupProps}, {withEntriesOfTest: true});
        const Groups = await background.import('/js/groups.js');
        const tabs = await Promise.all(['a', 'b'].map(name => background.browser.tabs.create({url: `https://example.com/${name}`, active: false})));

        await profile.settled();
        await Groups.add(undefined, tabs.map(tab => tab.id), 'On both sides');
        await sync();

        putOlderCloud(gist, cloudData => {
            for (const group of cloudData.groups) {
                group.tabs = group.tabs.map(reversed);
            }
        });

        await sync(Cloud.TRUST_CLOUD);

        await assertKeysInOrder(t, gist.read());
    });

    test('A key the merge added', async t => {
        const {gist, Cloud, sync} = await startAddon(t, {defaultGroupProps: {iconViewType: 'title', isSticky: true}});

        await sync();
        gist.write({...gist.read(), defaultGroupProps: {isSticky: true}});

        await sync(Cloud.TRUST_LOCAL);

        assert.deepEqual(Object.keys(gist.read().defaultGroupProps), ['iconViewType', 'isSticky']);
    });
});

const ICON = 'data:image/png;base64,AAAA';
const OTHER_ICON = 'data:image/png;base64,BBBB';

// a group of two open tabs after its first sync. The first tab has `localIcon` and `thumbnail` when given; with
// `isArchive` the group is archived before the sync, with `discarded` the browser has not loaded the tabs. `putCloud`
// puts the cloud back after `change` changed the record of the first tab and of the group
async function syncGroupOfTwoTabs(t, {stored = {}, isArchive = false, discarded = false, localIcon = null, thumbnail = null} = {}) {
    const addon = await startAddon(t, stored);
    const {profile, background, gist, sync} = addon;
    const Groups = await background.import('/js/groups.js');
    const Cache = await background.import('/js/cache.js');
    const tabs = await Promise.all(['a', 'b'].map(name => background.browser.tabs.create({url: `https://example.com/${name}`, active: false, discarded})));

    await profile.settled();

    const {id: groupId} = await Groups.add(undefined, tabs.map(tab => tab.id), 'On both sides');

    if (localIcon) {
        await Cache.setTabFavIcon(tabs[0].id, localIcon);
    }

    if (thumbnail) {
        await Cache.setTabThumbnail(tabs[0].id, thumbnail);
    }

    if (isArchive) {
        await Groups.archiveToggle(groupId);
        await profile.settled();
    }

    await sync();

    return {
        ...addon,
        Groups,
        Cache,
        groupId,
        tabIds: tabs.map(tab => tab.id),
        putCloud(change) {
            const cloudData = gist.read();
            const record = groupOf(cloudData.groups, groupId);

            change(record.tabs[0], record);
            gist.write(cloudData);
        },
        cloudRecord: () => groupOf(gist.read().groups, groupId),
        storedGroup: () => groupOf(profile.snapshot().storage.local.groups, groupId),
        loadOpenTab: async () => (await Groups.load(groupId, true, {includeFavIconUrl: true})).group.tabs[0],
    };
}

describe('The title and the icon of a tab are no difference', () => {
    for (const isArchive of [false, true]) {
        test(`Another title of a tab: ${isArchive ? 'an archived group' : 'a group that is not archived'}`, async t => {
            const {gist, Cloud, sync, putCloud} = await syncGroupOfTwoTabs(t, {isArchive});

            putCloud(cloudTab => {
                cloudTab.title = 'The title on another device';
            });

            const uploadsBefore = gist.uploads;

            await sync(Cloud.TRUST_LOCAL);

            assert.equal(gist.uploads, uploadsBefore);
        });
    }

    test('Another icon of a tab', async t => {
        const {gist, Cloud, sync, putCloud, cloudRecord} = await syncGroupOfTwoTabs(t, {stored: {syncTabFavIcons: true}, localIcon: ICON});

        assert.equal(cloudRecord().tabs[0].favIconUrl, ICON);

        putCloud(cloudTab => {
            cloudTab.favIconUrl = OTHER_ICON;
        });

        const uploadsBefore = gist.uploads;

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(gist.uploads, uploadsBefore);
    });

    test('The icons are synced on another device only', async t => {
        const {gist, Cloud, sync, putCloud} = await syncGroupOfTwoTabs(t, {stored: {syncTabFavIcons: false}});

        putCloud(cloudTab => {
            cloudTab.favIconUrl = ICON;
        });

        const uploadsBefore = gist.uploads;

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(gist.uploads, uploadsBefore);
    });

    test('The icons are turned on', async t => {
        const {profile, Cloud, PageSettings, sync, cloudRecord} = await syncGroupOfTwoTabs(t, {stored: {syncTabFavIcons: false}, localIcon: ICON});

        assert.equal(cloudRecord().tabs[0].favIconUrl, undefined);

        await PageSettings.save({syncTabFavIcons: true});
        await profile.settled();

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(cloudRecord().tabs[0].favIconUrl, ICON);
    });

    test('A tab of the cloud without a title', async t => {
        const {Cloud, sync, putCloud, cloudRecord} = await syncGroupOfTwoTabs(t);
        const localTitle = cloudRecord().tabs[0].title;

        assert.equal(typeof localTitle, 'string');

        putCloud(cloudTab => {
            delete cloudTab.title;
        });

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(cloudRecord().tabs[0].title, localTitle);
    });

    test('A real change carries the titles', async t => {
        const {Groups, Cloud, sync, groupId, putCloud, cloudRecord} = await syncGroupOfTwoTabs(t);
        const localTitle = cloudRecord().tabs[0].title;

        putCloud(cloudTab => {
            cloudTab.title = 'The title on another device';
        });
        await Groups.update(groupId, {title: 'Renamed here'});

        await sync(Cloud.TRUST_LOCAL);

        const record = cloudRecord();

        assert.deepEqual([record.title, record.tabs[0].title], ['Renamed here', localTitle]);
    });

    test('Another address under the same title', async t => {
        const {Cloud, sync, putCloud, cloudRecord} = await syncGroupOfTwoTabs(t);

        putCloud(cloudTab => {
            cloudTab.url = 'https://example.com/on-another-device';
        });

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(cloudRecord().tabs[0].url, 'https://example.com/a');
    });
});

describe('An archived tab takes the title and the icon of the cloud', () => {
    test('The title of an archived tab', async t => {
        const {Cloud, sync, putCloud, storedGroup} = await syncGroupOfTwoTabs(t, {isArchive: true, localIcon: OTHER_ICON});

        putCloud(cloudTab => {
            cloudTab.title = 'The title of the cloud';
            cloudTab.favIconUrl = ICON;
        });

        await sync(Cloud.TRUST_CLOUD);

        const [tab] = storedGroup().tabs;

        assert.deepEqual([tab.title, tab.favIconUrl], ['The title of the cloud', ICON]);
    });

    test('An archived tab without an icon in the cloud', async t => {
        const {Cloud, sync, cloudRecord, storedGroup} = await syncGroupOfTwoTabs(t, {isArchive: true, localIcon: ICON});

        assert.equal(cloudRecord().tabs[0].favIconUrl, undefined);

        await sync(Cloud.TRUST_CLOUD);

        assert.equal(storedGroup().tabs[0].favIconUrl, ICON);
    });

    test('A group the cloud archives takes the icon of the cloud', async t => {
        const {Cloud, sync, putCloud, storedGroup} = await syncGroupOfTwoTabs(t, {stored: {syncTabFavIcons: false}});

        putCloud((cloudTab, record) => {
            record.isArchive = true;
            cloudTab.favIconUrl = ICON;
        });

        await sync(Cloud.TRUST_CLOUD);

        const group = storedGroup();

        assert.deepEqual([group.isArchive, group.tabs[0].favIconUrl], [true, ICON]);
    });

    test('A live tab keeps its title', async t => {
        const {profile, Cloud, sync, tabIds, putCloud, storageWrites} = await syncGroupOfTwoTabs(t);

        putCloud(cloudTab => {
            cloudTab.title = 'The title of the cloud';
        });

        const readsBefore = profile.calls('tabs.get').length;

        await sync(Cloud.TRUST_CLOUD);

        // the pass over the tabs of a changed group reads every one of them
        const readTabIds = profile.calls('tabs.get').slice(readsBefore).map(call => call.args[0]);

        assert.deepEqual(storageWrites(), []);
        assert.deepEqual(readTabIds.filter(tabId => tabIds.includes(tabId)), []);
    });
});

describe('A tab without an icon takes the icon of the cloud', () => {
    test('A tab without an icon', async t => {
        const {page, Cloud, sync, putCloud, loadOpenTab} = await syncGroupOfTwoTabs(t, {stored: {syncTabFavIcons: false}, discarded: true});
        const PageGroups = await page.import('/js/groups.js');
        let toldTimes = 0;

        putCloud(cloudTab => {
            cloudTab.favIconUrl = ICON;
        });
        PageGroups.on('updated.all', () => toldTimes++);

        await sync(Cloud.TRUST_CLOUD);

        assert.deepEqual([(await loadOpenTab()).favIconUrl, toldTimes], [ICON, 1]);
    });

    test('A loaded tab without an icon', async t => {
        const {Cloud, sync, putCloud, loadOpenTab, storageWrites} = await syncGroupOfTwoTabs(t);

        putCloud(cloudTab => {
            cloudTab.favIconUrl = ICON;
        });

        await sync(Cloud.TRUST_CLOUD);

        assert.equal((await loadOpenTab()).favIconUrl, undefined);
        assert.deepEqual(storageWrites(), []);
    });

    test('A tab with an icon of its own', async t => {
        const {Cloud, sync, putCloud, loadOpenTab, storageWrites} = await syncGroupOfTwoTabs(t, {discarded: true, localIcon: OTHER_ICON});

        putCloud(cloudTab => {
            cloudTab.favIconUrl = ICON;
        });

        await sync(Cloud.TRUST_CLOUD);

        assert.equal((await loadOpenTab()).favIconUrl, OTHER_ICON);
        assert.deepEqual(storageWrites(), []);
    });

    test('An icon the add-on has not read yet', async t => {
        const {Cache, Cloud, sync, tabIds, putCloud, loadOpenTab} = await syncGroupOfTwoTabs(t, {discarded: true, localIcon: OTHER_ICON});

        // as a tab of a window opened anew: the icon is in the session, the cache has not read it
        Cache.forgetTab(tabIds[0]);
        putCloud(cloudTab => {
            cloudTab.favIconUrl = ICON;
        });

        await sync(Cloud.TRUST_CLOUD);

        assert.equal((await loadOpenTab()).favIconUrl, OTHER_ICON);
    });

    test('The sync after the icon is taken', async t => {
        const {gist, Cloud, sync, putCloud, storageWrites} = await syncGroupOfTwoTabs(t, {discarded: true});

        putCloud(cloudTab => {
            cloudTab.favIconUrl = ICON;
        });

        await sync(Cloud.TRUST_CLOUD);

        const uploadsBefore = gist.uploads;

        await sync();

        assert.equal(gist.uploads, uploadsBefore);
        assert.deepEqual(storageWrites(), []);
    });
});

describe('A group the cloud archives keeps what the device holds of its tabs', () => {
    test('A group the cloud archives keeps the icons of its tabs', async t => {
        const {Cloud, sync, putCloud, storedGroup} = await syncGroupOfTwoTabs(t, {stored: {syncTabFavIcons: false}, localIcon: ICON});

        putCloud((cloudTab, record) => {
            record.isArchive = true;
        });

        await sync(Cloud.TRUST_CLOUD);

        const group = storedGroup();

        assert.deepEqual([group.isArchive, group.tabs[0].favIconUrl], [true, ICON]);
    });

    test('A group the cloud archives keeps the thumbnails of its tabs', async t => {
        const {Cloud, sync, putCloud, cloudRecord, storedGroup} = await syncGroupOfTwoTabs(t, {
            stored: {showTabsWithThumbnailsInManageGroups: true},
            thumbnail: ICON,
        });

        putCloud((cloudTab, record) => {
            record.isArchive = true;
        });

        await sync(Cloud.TRUST_CLOUD);

        const group = storedGroup();

        assert.deepEqual([group.isArchive, group.tabs[0].thumbnail], [true, ICON]);
        assert.deepEqual(cloudRecord().tabs.filter(tab => Object.hasOwn(tab, 'thumbnail')), []);
    });
});

describe('A list of containers is synced with its order', () => {
    // the containers of `names` are created in that order
    async function startAddonWithContainers(t, names) {
        const addon = await startAddon(t);
        const {profile, background} = addon;
        const idByName = new Map;

        for (const name of names) {
            const {cookieStoreId} = await background.browser.contextualIdentities.create({name, icon: 'briefcase', color: 'orange'});

            idByName.set(name, cookieStoreId);
        }

        await profile.settled();

        const nameById = new Map(Array.from(idByName, ([name, cookieStoreId]) => [cookieStoreId, name]));

        return {
            ...addon,
            idOf: name => idByName.get(name),
            localNames: cookieStoreIds => cookieStoreIds.map(cookieStoreId => nameById.get(cookieStoreId)),
            cloudNames: (cloudData, cookieStoreIds) => cookieStoreIds.map(cookieStoreId => cloudData.containers[cookieStoreId].name),
        };
    }

    // a group that catches the tabs of Work and Home, ticked in that order, after its first sync
    async function syncGroupWithCatchContainers(t, containerNames) {
        const addon = await startAddonWithContainers(t, containerNames);
        const {profile, background, sync, idOf, localNames} = addon;
        const Groups = await background.import('/js/groups.js');
        const {id: groupId} = await Groups.add(undefined, [], 'On both sides');

        await Groups.update(groupId, {catchTabContainers: [idOf('Work'), idOf('Home')]});
        await sync();

        return {
            ...addon,
            groupId,
            localList: () => localNames(groupOf(profile.snapshot().storage.local.groups, groupId).catchTabContainers),
        };
    }

    test('The same containers in another order', async t => {
        const {gist, Cloud, sync, groupId, localList} = await syncGroupWithCatchContainers(t, ['Work', 'Home']);
        const cloudData = gist.read();

        groupOf(cloudData.groups, groupId).catchTabContainers.reverse();
        gist.write(cloudData);

        const uploadsBefore = gist.uploads;

        await sync(Cloud.TRUST_CLOUD);
        await sync();

        assert.deepEqual(localList(), ['Home', 'Work']);
        assert.equal(gist.uploads, uploadsBefore);
    });

    test('One more container in the cloud', async t => {
        // Bank is the first container of the device and the last of the list
        const {gist, Cloud, sync, groupId, localList} = await syncGroupWithCatchContainers(t, ['Bank', 'Work', 'Home']);
        const cloudData = gist.read();
        const record = groupOf(cloudData.groups, groupId);
        const bankId = 'the-id-the-cloud-names-bank-by';

        // another device ticked Bank
        cloudData.containers[bankId] = {...cloudData.containers[record.catchTabContainers[0]], name: 'Bank', cookieStoreId: bankId};
        record.catchTabContainers.push(bankId);
        gist.write(cloudData);

        const uploadsBefore = gist.uploads;

        await sync(Cloud.TRUST_CLOUD);
        await sync();

        assert.deepEqual(localList(), ['Work', 'Home', 'Bank']);
        assert.equal(gist.uploads, uploadsBefore);
    });

    for (const [trustName, trust] of TRUSTS) {
        test(`The list of the default group in another order: ${trustName}`, async t => {
            const {profile, gist, Cloud, PageSettings, sync, idOf, localNames, cloudNames} = await startAddonWithContainers(t, ['Work', 'Home']);

            await PageSettings.save({defaultGroupProps: {excludeContainersForReOpen: [idOf('Work'), idOf('Home')]}});
            await profile.settled();
            await sync();

            const cloudData = gist.read();

            cloudData.defaultGroupProps.excludeContainersForReOpen.reverse();
            gist.write(cloudData);

            await sync(Cloud[trust]);

            const cloudDataAfter = gist.read();
            const localList = localNames(profile.snapshot().storage.local.defaultGroupProps.excludeContainersForReOpen);
            const cloudList = cloudNames(cloudDataAfter, cloudDataAfter.defaultGroupProps.excludeContainersForReOpen);
            const trustedList = trust === 'TRUST_CLOUD' ? ['Home', 'Work'] : ['Work', 'Home'];

            assert.deepEqual([localList, cloudList], [trustedList, trustedList]);
        });
    }
});

describe('A sync that is asked to trust the cloud needs the cloud', () => {
    test('The cloud is trusted and there is no gist', async t => {
        const {gist, Cloud, runSync, storageWrites} = await startAddon(t);

        const syncResult = await runSync(Cloud.TRUST_CLOUD);

        assert.deepEqual(
            [syncResult.ok, syncResult.error?.lang, syncResult.error?.message],
            [false, 'githubNotFound', MESSAGES.githubNotFound?.message],
        );
        assert.equal(typeof syncResult.error.message, 'string');
        assert.equal(gist.uploads, 0);
        assert.deepEqual(storageWrites(), []);
    });

    test('A revision without the file of the sync', async t => {
        const {profile, gist, Cloud, runSync, sync, storageWrites} = await startAddon(t);

        await sync();
        serveRevisionWithoutFile(profile);

        const uploadsBefore = gist.uploads;

        const syncResult = await runSync(Cloud.TRUST_CLOUD, 'the-revision-without-the-file');

        assert.deepEqual([syncResult.ok, syncResult.error?.lang], [false, 'githubNotFound']);
        assert.equal(gist.uploads, uploadsBefore);
        assert.deepEqual(storageWrites(), []);
    });

    test('The local data is trusted and there is no gist', async t => {
        const {profile, background, gist, Cloud, sync} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const tabs = await Promise.all(['a', 'b'].map(name => background.browser.tabs.create({url: `https://example.com/${name}`, active: false})));

        await profile.settled();
        await Groups.add(undefined, tabs.map(tab => tab.id), 'With open tabs');

        await sync(Cloud.TRUST_LOCAL);

        assert.equal(gist.uploads, 1);
        assert.deepEqual(gist.read().groups.map(group => group.tabs.map(tab => Object.keys(tab))), [[['url', 'title'], ['url', 'title']]]);
    });
});

describe('A group the cloud archives lets go of its window', () => {
    // another device archived the group
    function archiveInCloud(gist, groupId) {
        const cloudData = gist.read();

        groupOf(cloudData.groups, groupId).isArchive = true;
        gist.write(cloudData);
    }

    test('The cloud archives a group loaded in a window', async t => {
        const {profile, background, gist, Cloud, sync} = await startAddon(t);
        const {browser} = background;
        const Groups = await background.import('/js/groups.js');
        const Cache = await background.import('/js/cache.js');
        const groupTabs = await Promise.all(['a', 'b'].map(name => browser.tabs.create({url: `https://example.com/${name}`, active: false})));

        await profile.settled();

        const group = await Groups.add(undefined, groupTabs.map(tab => tab.id), 'Loaded in a window');
        const [win] = await browser.windows.getAll({windowTypes: ['normal']});

        await sync();

        // the tabs of the window without a group get hidden
        await Groups.apply(win.id, group.id);
        await profile.settled();

        const tabIdsWithoutGroup = (await browser.tabs.query({windowId: win.id, hidden: true})).map(tab => tab.id).toSorted();

        assert.equal(tabIdsWithoutGroup.length > 0, true);

        archiveInCloud(gist, group.id);

        const unloaded = [];
        const createsBefore = profile.calls('tabs.create').length;

        Groups.on('unloaded', ({groupId, windowId}) => unloaded.push({groupId, windowId}));

        await sync(Cloud.TRUST_CLOUD);

        const tabsAfter = await browser.tabs.query({windowId: win.id});

        assert.deepEqual(tabsAfter.filter(tab => !tab.hidden).map(tab => tab.id).toSorted(), tabIdsWithoutGroup);
        assert.equal(tabsAfter.length, tabIdsWithoutGroup.length);
        assert.equal(profile.calls('tabs.create').length, createsBefore);
        assert.equal(Cache.getWindowGroup(win.id), undefined);
        assert.deepEqual(unloaded, [{groupId: group.id, windowId: win.id}]);
    });

    test('The window holds the tabs of the group alone', async t => {
        const {profile, background, gist, Cloud, sync} = await startAddon(t);
        const {browser} = background;
        const Groups = await background.import('/js/groups.js');
        const win = await browser.windows.create({url: 'https://example.com/a'});

        await profile.settled();

        // every tab of the window joins the group, and the window loads it
        const groupTabIds = new Set((await browser.tabs.query({windowId: win.id})).map(tab => tab.id));
        const group = await Groups.add(undefined, Array.from(groupTabIds), 'Alone in its window');

        await profile.settled();
        await Groups.apply(win.id, group.id);
        await profile.settled();

        await sync();
        archiveInCloud(gist, group.id);

        await sync(Cloud.TRUST_CLOUD);

        const tabsAfter = await browser.tabs.query({windowId: win.id});

        assert.deepEqual(tabsAfter.map(tab => [groupTabIds.has(tab.id), tab.hidden]), [[false, false]]);
    });
});
