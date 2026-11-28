import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from './browser-stub.js?addonRoot=./fixtures/host-addon/';

// what a tab tells only to an add-on that may read it (ext-tabs.js, restricted)
const PAGE_KEYS = ['url', 'title', 'favIconUrl'];
const pageKeysOf = tab => PAGE_KEYS.filter(key => key in tab);

// the add-on under test has no tabs permission and one host permission, https://example.com/only/this/path
describe('A host permission of the manifest', () => {
    test('a tab of the host tells its page whatever its path, a tab of another host tells none; tabs.query, tabs.onUpdated and the title of the window follow (the Firefox sources: Extension.sys.mjs, ignorePath; ext-tabs-base.js, hasTabPermission, WindowBase.title; ext-tabs.js, sanitize)', async t => {
        const profile = launch(t, {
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
