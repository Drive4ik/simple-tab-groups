import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from './browser-stub.js?addonRoot=./fixtures/all-urls-addon/';

// what a tab tells only to an add-on that may read it (ext-tabs.js, restricted)
const pageKeysOf = tab => ['url', 'title', 'favIconUrl'].filter(key => key in tab);

// the add-on under test has no tabs permission and the host permission <all_urls>; its optional permissions are a host
// permission, activeTab and bookmarks
describe('The host permission <all_urls>', () => {
    test('<all_urls> lets the add-on read the tabs of the web, not an about: page; its own page it reads always (the Firefox sources: MatchPattern.cpp, PermittedSchemes; ext-tabs-base.js, matchesHostPermission)', async t => {
        const profile = launch(t, {
            windows: [{
                tabs: [
                    {name: 'web', url: 'https://example.com/', active: true},
                    {name: 'blank'},
                    {name: 'home', url: 'about:home'},
                    {name: 'own', url: '/background.js'},
                ],
            }],
        });
        const {browser} = profile.addon.background();
        const read = async name => pageKeysOf(await browser.tabs.get(profile.tab(name)));

        assert.deepEqual([await read('web'), await read('blank'), await read('home'), await read('own')], [['url', 'title'], [], [], ['url', 'title']]);
    });

    test('the grant of an optional host permission or of an optional activeTab is not modeled, by launch, by the user and by permissions.request; another optional permission is granted (README, the not-modeled list)', async t => {
        const granted = /the grant of the optional permission (https:\/\/example\.org\/\*|activeTab): a host permission or activeTab/;

        for (const permission of ['https://example.org/*', 'activeTab']) {
            assert.throws(() => launch(t, {permissions: [permission]}), {name: 'NotModeledError', message: granted}, permission);
        }

        const profile = launch(t, {permissions: ['bookmarks']});
        const background = profile.addon.background();
        const {browser} = background;

        assert.equal(typeof browser.bookmarks.getTree, 'function');

        for (const permission of ['https://example.org/*', 'activeTab']) {
            assert.throws(() => profile.user.grantPermission(permission), {name: 'NotModeledError', message: granted}, permission);
        }

        // the request of the page: the error comes to the call, and the profile records it
        const outcome = await new Promise(resolve => {
            profile.user.click(background, () => {
                try {
                    resolve(browser.permissions.request({permissions: ['activeTab']}).then(() => 'resolved', error => error));
                } catch (error) {
                    resolve(error);
                }
            });
        });

        await profile.settled();

        assert.equal(outcome?.name, 'NotModeledError');
        assert.match(outcome.message, granted);
        assert.deepEqual(profile.notModeled.splice(0), [outcome]);
        assert.equal(await browser.permissions.contains({permissions: ['activeTab']}), false);
    });
});
