import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from './browser-stub.js?addonRoot=./fixtures/plain-addon/';

// a gesture the user cannot make: the tool throws a plain Error that names the cause, not a branch that is not modeled
const NO_BUTTON = /The add-on has no button/;

// the keys of a tab ext-tabs-base.js gives only with the permission of the tab
const PROTECTED_KEYS = ['url', 'title', 'favIconUrl'];

// the add-on under test asks for little, as a plugin does: the names of browser come out of the schemas of Firefox for
// its manifest too
describe('The names in browser follow the manifest and the context', () => {
    test('A manifest without a permission and a key', t => {
        const {browser} = launch(t).addon.background();

        assert.deepEqual([browser.menus, browser.tabs.hide, browser.browserAction], [undefined, undefined, undefined]);
        assert.equal(typeof browser.commands.getAll, 'function');
    });
});

describe('Beyond the scenarios', () => {
    test('the names of the plain add-on are only what its manifest asks for (README, The names in browser; the schemas of Firefox)', t => {
        const {browser} = launch(t).addon.background();

        // a namespace of a permission or of a manifest key the add-on has not, a function of an optional permission it has not
        for (const name of ['sidebarAction', 'tabGroups', 'sessions', 'downloads', 'webRequest', 'bookmarks', 'contextualIdentities']) {
            assert.equal(browser[name], undefined, name);
        }

        assert.equal(browser.runtime.connectNative, undefined);
        // management has no permission of its namespace, its functions have one each (management.json)
        assert.deepEqual([browser.management?.getAll, browser.management?.get], [undefined, undefined]);

        // the permissions of the manifest, the key commands, and tabs and runtime that need no permission (tabs.json,
        // runtime.json)
        for (const [name, value] of Object.entries({
            'notifications.create': browser.notifications.create,
            'alarms.create': browser.alarms.create,
            'storage.local.get': browser.storage.local.get,
            'commands.getAll': browser.commands.getAll,
            'tabs.query': browser.tabs.query,
            'runtime.getManifest': browser.runtime.getManifest,
        })) {
            assert.equal(typeof value, 'function', name);
        }
    });

    test('without the tabGroups permission browser.tabGroups reads undefined, tabs.group and tabs.ungroup are there: their entries name no permission (README, The names in browser; the schemas of Firefox: tabGroups.json, tabs.json)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();

        assert.equal(browser.tabGroups, undefined);
        assert.deepEqual([typeof browser.tabs.group, typeof browser.tabs.ungroup], ['function', 'function']);

        // the tab tells no group, and a group it makes is a group of the browser
        const [tab] = await browser.tabs.query({});
        const groupId = await browser.tabs.group({tabIds: tab.id});

        assert.deepEqual([tab.groupId, (await browser.tabs.get(tab.id)).groupId], [-1, groupId]);
    });

    test('no button, no sidebar: their gestures and their commands of the manifest throw; its own command tells commands.onCommand with the active tab (README, What the measured facts mean: a manifest without browser_action or sidebar_action; pressCommand)', async t => {
        const profile = launch(t);
        const {browser} = profile.addon.background();
        const heard = [];

        browser.commands.onCommand.addListener((name, tab) => heard.push([name, tab.id, tab.active]));

        assert.equal(browser.sidebarAction, undefined);
        assert.throws(() => profile.user.clickButton(), {name: 'Error', message: NO_BUTTON});
        assert.throws(() => profile.user.pressCommand('_execute_browser_action'), {name: 'Error', message: NO_BUTTON});
        assert.throws(() => profile.user.pressCommand('_execute_sidebar_action'), {name: 'Error', message: /The add-on has no sidebar/});

        const opened = profile.user.pressCommand('open');

        await profile.settled();

        const [active] = await browser.tabs.query({active: true});

        assert.equal(opened, null);
        assert.deepEqual(heard, [['open', active.id, true]]);
    });

    test('notifications work with their permission alone: a click is told and ends the notification (README, clickNotification; BEHAVIOR-NOTIFICATIONS.md §2, §8)', async t => {
        const profile = launch(t);
        const {notifications} = profile.addon.background().browser;
        const clicked = [];

        notifications.onClicked.addListener(id => clicked.push(id));
        await notifications.create('x', {type: 'basic', title: 'a title', message: 'a message'});
        profile.user.clickNotification('x');
        await profile.settled();

        assert.deepEqual([clicked, await notifications.getAll()], [['x'], {}]);
    });

    test('without the tabs permission a tab tells no url, title or favIconUrl, and a query by url finds nothing; a tab on a page of the add-on tells its url (the Firefox sources: ext-tabs-base.js, convert, matches, hasTabPermission; Extension.sys.mjs: an extension always gets permission to its own url)', async t => {
        const profile = launch(t, {
            windows: [{
                tabs: [
                    {name: 'w', url: 'https://example.com/', title: 'W', favIconUrl: 'https://example.com/i.png', active: true},
                    {name: 'own', url: '/background.js'},
                ],
            }],
        });
        const {browser} = profile.addon.background();
        const keysOf = tab => PROTECTED_KEYS.filter(key => key in tab);

        // a tab of the web
        const web = await browser.tabs.get(profile.tab('w'));

        assert.deepEqual(keysOf(web), []);
        assert.deepEqual([web.id, web.index, web.active, web.status], [profile.tab('w'), 0, true, 'complete']);
        assert.deepEqual((await browser.tabs.query({})).map(tab => tab.id), [profile.tab('w'), profile.tab('own')]);
        assert.deepEqual(await browser.tabs.query({url: 'https://example.com/*'}), []);

        const [win] = await browser.windows.getAll({populate: true});

        assert.deepEqual(keysOf(win.tabs[0]), []);

        // a tab on a page of the add-on itself: its own origin is a permission of every extension
        const own = await browser.tabs.get(profile.tab('own'));

        assert.equal(own.url, `moz-extension://${profile.addon.uuid}/background.js`);
    });
});
