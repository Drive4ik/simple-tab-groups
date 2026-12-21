// The spec `containers`: the events of the containers, and what becomes of a group and of a tab when the container
// they name is gone (docs/DESIGN-GROUPS.md §8). A test is named by its scenario; the scenario with the table has a test
// per row of the table; a test that stands on no scenario says what happens, in lower case. What goes to a backup and
// to the cloud is in `addon-data.test.js`.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';
import {loadFreshData} from './fresh-data-prop.js';

const WORK = {name: 'Work', icon: 'briefcase', color: 'orange'};
const GONE_ID = 'firefox-container-99';

// the add-on at work in a profile with the container Work, on a storage that holds `stored` over the data of a new install
async function startAddon(t, stored = {}) {
    const profile = launch(t, {containers: [WORK], storage: {local: {...await loadFreshData(t), ...stored}}});
    const background = profile.addon.background();

    await background.import('/background.js');
    await profile.settled();

    const [{cookieStoreId: workId}] = await background.browser.contextualIdentities.query({});

    return {profile, background, workId};
}

describe('The add-on tells of the containers by events', () => {
    const EVENTS = ['added', 'updated', 'removed', 'updated.temporary', 'changed', 'changed:keys'];
    const namesOf = containers => Object.values(containers).map(container => container.name);

    // the add-on at work with a page that was open before its start; `events` gets every event of the containers each of
    // the two contexts hears: its name, what it carries, and the names of the containers the context holds by then
    async function startAddonWithPage(t) {
        const profile = launch(t, {containers: [WORK], storage: {local: await loadFreshData(t)}});
        const page = profile.addon.open('/options/options.html');
        const background = profile.addon.background();

        await background.import('/background.js');
        await profile.settled();

        const Containers = await background.import('/js/containers.js');
        const PageContainers = await page.import('/js/containers.js');
        const events = {background: [], page: []};

        for (const [context, ContextContainers] of [['background', Containers], ['page', PageContainers]]) {
            ContextContainers.on(EVENTS, ({action, container, cookieStoreId, changeInfo, temporary, containers, keys}) => {
                const carried = container?.name ?? changeInfo ?? cookieStoreId ?? temporary?.name ?? keys ?? namesOf(containers);

                events[context].push([action, carried, namesOf(ContextContainers.query())]);
            });
        }

        const [workId] = Object.keys(Containers.query());

        return {profile, background, Containers, PageContainers, events, workId};
    }

    test('A container is created, renamed and removed', async t => {
        const {profile, background, events, workId} = await startAddonWithPage(t);

        const {cookieStoreId: shopId} = await background.browser.contextualIdentities.create({name: 'Shop', icon: 'cart', color: 'blue'});
        await profile.settled();

        await background.browser.contextualIdentities.update(shopId, {name: 'Store'});
        await profile.settled();

        await background.browser.contextualIdentities.remove(shopId);
        await profile.settled();

        const expectedEvents = [
            ['added', 'Shop', ['Work', 'Shop']],
            ['changed', ['Work', 'Shop'], ['Work', 'Shop']],
            ['changed:keys', [workId, shopId], ['Work', 'Shop']],
            ['updated', {name: 'Store'}, ['Work', 'Store']],
            ['changed', ['Work', 'Store'], ['Work', 'Store']],
            ['changed:keys', [workId, shopId], ['Work', 'Store']],
            ['removed', shopId, ['Work']],
            ['changed', ['Work'], ['Work']],
            ['changed:keys', [workId], ['Work']],
        ];

        assert.deepEqual(events.background, expectedEvents);
        assert.deepEqual(events.page, expectedEvents);
        assert.deepEqual(background.uncaught, []);
    });

    test('A temporary container comes and goes', async t => {
        const {profile, background, Containers, PageContainers, events} = await startAddonWithPage(t);

        const {cookieStoreId} = await Containers.createTemporary();
        await profile.settled();

        const isTemporaryOnPage = PageContainers.isTemporary(cookieStoreId);

        await background.browser.contextualIdentities.remove(cookieStoreId);
        await profile.settled();

        assert.equal(isTemporaryOnPage, true);
        assert.equal(PageContainers.get(cookieStoreId), null);
        assert.deepEqual(events, {background: [], page: []});
        assert.deepEqual(background.uncaught, []);
    });

    test('a temporary container gets another color: no event of one container comes, the background and a page get changed and changed:keys', async t => {
        const {profile, background, Containers, events, workId} = await startAddonWithPage(t);

        const {cookieStoreId} = await Containers.createTemporary();
        await profile.settled();

        await background.browser.contextualIdentities.update(cookieStoreId, {color: 'red'});
        await profile.settled();

        const expectedEvents = [
            ['changed', ['Work'], ['Work']],
            ['changed:keys', [workId], ['Work']],
        ];

        assert.deepEqual(events.background, expectedEvents);
        assert.deepEqual(events.page, expectedEvents);
    });

    test('A container is renamed into a temporary one and back', async t => {
        const {profile, background, Containers, events, workId} = await startAddonWithPage(t);
        const [numberOfContainer] = /\d+$/.exec(workId);

        await background.browser.contextualIdentities.update(workId, {name: `${Containers.TEMPORARY.name} ${numberOfContainer}`});
        await profile.settled();

        await background.browser.contextualIdentities.update(workId, {name: 'Work'});
        await profile.settled();

        const expectedEvents = [
            ['removed', workId, []],
            ['changed', [], []],
            ['changed:keys', [], []],
            ['added', 'Work', ['Work']],
            ['changed', ['Work'], ['Work']],
            ['changed:keys', [workId], ['Work']],
        ];

        assert.deepEqual(events.background, expectedEvents);
        assert.deepEqual(events.page, expectedEvents);
    });

    test('The title of the temporary container is changed', async t => {
        const {profile, background, PageContainers, events, workId} = await startAddonWithPage(t);
        const Constants = await background.import('/js/constants.js');
        const Settings = await background.import('/js/settings.js');

        await Settings.save({temporaryContainerTitle: 'Tmp'});
        await profile.settled();

        const expectedEvents = [
            ['updated.temporary', 'Tmp', ['Work']],
            ['changed', ['Work'], ['Work']],
            ['changed:keys', [workId], ['Work']],
        ];

        assert.deepEqual(events.background, expectedEvents);
        assert.deepEqual(events.page, expectedEvents);
        assert.equal(PageContainers.query({temporaryContainer: true})[Constants.TEMPORARY_CONTAINER].name, 'Tmp');
        assert.deepEqual(background.uncaught, []);
    });
});

describe('The temporary container has a color the browser has', () => {
    test('The color of a temporary container', async t => {
        const {background} = await startAddon(t);
        const Containers = await background.import('/js/containers.js');

        const {color} = await Containers.createTemporary();

        assert.equal(Containers.TEMPORARY.color, color);
    });
});

describe('A read of a container that is gone gives what the cleaning will leave', () => {
    test('a container the browser has not is not a temporary one, and there is no container to get for it', async t => {
        const {background, workId} = await startAddon(t);
        const Constants = await background.import('/js/constants.js');
        const Containers = await background.import('/js/containers.js');
        const ids = [GONE_ID, Constants.TEMPORARY_CONTAINER, workId, Constants.DEFAULT_COOKIE_STORE_ID, undefined];

        assert.deepEqual(ids.map(id => Containers.isTemporary(id)), [false, true, false, false, false]);
        assert.deepEqual(ids.map(id => Containers.get(id)?.cookieStoreId), [
            undefined,
            Constants.TEMPORARY_CONTAINER,
            workId,
            Constants.DEFAULT_COOKIE_STORE_ID,
            Constants.DEFAULT_COOKIE_STORE_ID,
        ]);
        assert.equal(Containers.get(GONE_ID), null);
    });

    test('a fallback is given for a container the browser has not: the container of the fallback, and none when the browser has not that one either', async t => {
        const {background, workId} = await startAddon(t);
        const Constants = await background.import('/js/constants.js');
        const Containers = await background.import('/js/containers.js');
        const idOf = (...args) => Containers.get(...args)?.cookieStoreId;

        assert.deepEqual(
            [idOf(GONE_ID, workId), idOf(workId, Constants.TEMPORARY_CONTAINER), idOf(GONE_ID, Constants.DEFAULT_COOKIE_STORE_ID), idOf(GONE_ID, 'firefox-container-98')],
            [workId, workId, Constants.DEFAULT_COOKIE_STORE_ID, undefined],
        );
    });

    test('The title of the group', async t => {
        const {background, workId} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const titleWith = newTabContainer => Groups.getTitle({...Groups.create('the-group', 'Group'), newTabContainer}, 'withContainer');

        assert.deepEqual([titleWith(workId), titleWith(GONE_ID)], ['[Work] Group', 'Group']);
    });

    test('a group names a container that is gone, and the groups are not cleaned yet: a plugin is told of the group as of one without a container', async t => {
        const {background} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const {contextualIdentity} = Groups.mapForExternalExtension({...Groups.create('the-group', 'Group'), newTabContainer: GONE_ID});

        assert.equal(contextualIdentity?.cookieStoreId, Groups.DEFAULT_NEW_TAB_CONTAINER);
    });

    test('A new tab of the group', async t => {
        const {background, workId} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const Tabs = await background.import('/js/tabs.js');
        const containerIn = newTabContainer => Tabs.getNewTabContainer({cookieStoreId: Groups.DEFAULT_NEW_TAB_CONTAINER}, {newTabContainer});

        assert.deepEqual([containerIn(workId), containerIn(GONE_ID)], [workId, Groups.DEFAULT_NEW_TAB_CONTAINER]);
    });

    test('a group excludes a container that is gone from the reopening, and the groups are not cleaned yet: its tab goes to the container of the group, a tab of an excluded container the browser has stays', async t => {
        const {background, workId} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const Tabs = await background.import('/js/tabs.js');
        const containerOf = cookieStoreId => Tabs.getNewTabContainer({cookieStoreId}, {
            newTabContainer: workId,
            ifDifferentContainerReOpen: true,
            excludeContainersForReOpen: [GONE_ID, Groups.DEFAULT_NEW_TAB_CONTAINER],
        });

        assert.deepEqual([containerOf(GONE_ID), containerOf(Groups.DEFAULT_NEW_TAB_CONTAINER)], [workId, Groups.DEFAULT_NEW_TAB_CONTAINER]);
    });

    // the table of docs/DESIGN-GROUPS.md §9: the settings of the group decide, as for a tab of any other container
    for (const [groupSettings, groupHasContainer, ifDifferentContainerReOpen] of [
        ['has a container and reopens tabs in it', true, true],
        ['has no container and reopens tabs', false, true],
        ['has a container and keeps the containers of tabs', true, false],
        ['has no container and keeps the containers of tabs', false, false],
    ]) {
        test(`A tab is created under a container that is gone: ${groupSettings}`, async t => {
            const {background, workId} = await startAddon(t);
            const Containers = await background.import('/js/containers.js');
            const Groups = await background.import('/js/groups.js');
            const Tabs = await background.import('/js/tabs.js');
            const newTabContainer = groupHasContainer ? workId : Groups.DEFAULT_NEW_TAB_CONTAINER;

            const tab = await Tabs.create({
                url: 'https://example.com/',
                cookieStoreId: GONE_ID,
                newTabContainer,
                ifDifferentContainerReOpen,
            });

            assert.equal(ifDifferentContainerReOpen ? tab.cookieStoreId === newTabContainer : Containers.isTemporary(tab.cookieStoreId), true);
        });
    }
});

describe('A tab of a closed window waits for a window, and its container is gone', () => {
    const IN_CONTAINER_URL = 'https://example.com/in-container';
    const PLAIN_URL = 'https://example.com/plain';

    for (const groupReopens of [false, true]) {
        test(`its group ${groupReopens ? 'reopens tabs in its container' : 'keeps the containers of tabs'}: the tab comes back, in ${groupReopens ? 'the container of the group' : 'a temporary container'}`, async t => {
            const {create} = await launch(t).addon.background().import('/js/groups.js');
            const {profile, background, workId} = await startAddon(t, {
                groups: [{...create('the-group', 'Group'), ...groupReopens && {newTabContainer: 'firefox-container-6', ifDifferentContainerReOpen: true}}],
                tabsToRestore: [
                    {url: IN_CONTAINER_URL, title: 'In', groupId: 'the-group', cookieStoreId: GONE_ID},
                    {url: PLAIN_URL, title: 'Plain', groupId: 'the-group'},
                ],
            });
            const Containers = await background.import('/js/containers.js');
            const restoredTabs = profile.snapshot().windows.flatMap(win => win.tabs).filter(tab => tab.url?.startsWith('https://example.com/'));
            const {cookieStoreId} = restoredTabs.find(tab => tab.url === IN_CONTAINER_URL) ?? {};

            assert.equal(workId, 'firefox-container-6'); // the id the stored group names

            assert.deepEqual(restoredTabs.map(tab => tab.url).toSorted(), [IN_CONTAINER_URL, PLAIN_URL]);
            assert.equal(groupReopens ? cookieStoreId === workId : Containers.isTemporary(cookieStoreId), true);
            assert.equal(Object.hasOwn(profile.snapshot().storage.local, 'tabsToRestore'), false);
        });
    }
});

describe('The title of a group follows the name of its container', () => {
    test('A container is renamed', async t => {
        const {profile, background, workId} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const Menus = await background.import('/js/menus.js');
        const group = await Groups.add(undefined, [], 'Group');
        const menuItemId = Groups.getMenuId(group.id, Menus.ContextType.TAB);
        // what the add-on told the browser of the item last
        const titleInMenu = () => profile.calls('menus.update').findLast(call => call.args[0] === menuItemId).args[1].title;

        await Groups.update(group.id, {newTabContainer: workId});
        await profile.settled();

        await background.browser.contextualIdentities.update(workId, {name: 'Job'});
        await profile.settled();

        assert.equal(titleInMenu(), '[Job] Group');
        assert.deepEqual(background.uncaught, []);
    });

    test('The temporary container gets another title', async t => {
        const {profile, background} = await startAddon(t);
        const Constants = await background.import('/js/constants.js');
        const Groups = await background.import('/js/groups.js');
        const Settings = await background.import('/js/settings.js');
        const [{id: windowId}] = await background.browser.windows.getAll();
        const group = await Groups.add(windowId, [], 'Group');
        // what the add-on told the browser of the button of the window last
        const titleOfButton = () => profile.calls('browserAction.setTitle').findLast(call => call.args[0].windowId === windowId).args[0].title;

        await Groups.update(group.id, {newTabContainer: Constants.TEMPORARY_CONTAINER});
        await profile.settled();

        await Settings.save({temporaryContainerTitle: 'Tmp'});
        await profile.settled();

        assert.equal(titleOfButton().startsWith('[Tmp] Group'), true, titleOfButton());
        assert.deepEqual(background.uncaught, []);
    });
});

describe('A container that is gone leaves the groups', () => {
    test('The container of a group is removed', async t => {
        const {profile, background, workId} = await startAddon(t);
        const Groups = await background.import('/js/groups.js');
        const Menus = await background.import('/js/menus.js');
        const group = await Groups.add(undefined, [], 'Group');
        const menuItemId = Groups.getMenuId(group.id, Menus.ContextType.TAB);
        // what the add-on told the browser of the item last
        const titleInMenu = () => profile.calls('menus.update').findLast(call => call.args[0] === menuItemId).args[1].title;

        await Groups.update(group.id, {newTabContainer: workId});
        await profile.settled();

        assert.equal(titleInMenu(), '[Work] Group');

        await background.browser.contextualIdentities.remove(workId);
        await profile.settled();

        assert.equal(titleInMenu(), 'Group');
        assert.deepEqual(background.uncaught, []);
    });

    test('A container is removed while the add-on starts', async t => {
        const {create, DEFAULT_NEW_TAB_CONTAINER} = await launch(t).addon.background().import('/js/groups.js');
        const profile = launch(t, {
            containers: [WORK],
            storage: {local: {...await loadFreshData(t), groups: [{...create('the-group', 'Group'), newTabContainer: 'firefox-container-6'}]}},
        });
        const background = profile.addon.background();
        const containerOfGroup = () => profile.snapshot().storage.local.groups[0].newTabContainer;

        await background.import('/background.js');

        // the start builds the menus before it puts its listeners on
        for (let turn = 0; !profile.calls('menus.create').length; turn++) {
            assert.ok(turn < 10_000, 'the start has built no menus');
            await new Promise(resolve => setImmediate(resolve));
        }

        assert.equal(containerOfGroup(), 'firefox-container-6');

        await background.browser.contextualIdentities.remove('firefox-container-6');
        await profile.settled();

        assert.equal(containerOfGroup(), DEFAULT_NEW_TAB_CONTAINER);
        assert.deepEqual(background.uncaught, []);
    });
});
