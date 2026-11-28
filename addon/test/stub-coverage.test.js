// The browser stub covers what STG needs: the real modules of addon/src run on its models, and the whole background.js
// loads with nothing "not modeled" on its way. A test of one module of STG has a file of its own.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';

const messagesOf = locale => JSON.parse(readFileSync(new URL(`../src/_locales/${locale}/messages.json`, import.meta.url), 'utf8'));
const EXTENSION_NAME = messagesOf('en').extensionName.message;

// the probe of BEHAVIOR-MENUS.md: an item is registered when an update of it resolves
const isMenuRegistered = (browser, id) => browser.menus.update(id, {enabled: true}).then(() => true, () => false);

describe('The modules of STG run in the browser stub', () => {
    test('constants.js tells the page it is loaded into, by the addresses of the manifest', async t => {
        const {addon} = launch(t, {platform: 'mac'});
        const pages = {
            Background: addon.background(),
            Popup: addon.open('/popup/popup.html'),
            Sidebar: addon.open('/popup/popup.html#sidebar'),
            Options: addon.open('/options/options.html#about'),
        };
        const constants = {};

        for (const [name, page] of Object.entries(pages)) {
            constants[name] = await page.import('/js/constants.js');

            assert.deepEqual([constants[name].PAGES.current, constants[name].IS_MAC], [name, true]);
        }

        assert.deepEqual([constants.Popup.PAGES.isPopup, constants.Sidebar.PAGES.isSidebar, constants.Options.PAGES.isOptions], [true, true, true]);
        assert.deepEqual([constants.Background.PAGES.isPopup, constants.Popup.PAGES.isSidebar, constants.Sidebar.PAGES.isPopup], [false, false, false]);
        assert.equal(constants.Background.MANIFEST.options_ui.page, `moz-extension://${addon.uuid}/options/options.html`);
    });

    test('constants.js and logger.js load in a background that was just opened: the icons through fetch, the storage of the logger', async t => {
        const {addon} = launch(t);
        const background = addon.background();

        const {default: Logger, Errors} = await background.import('/js/logger.js');
        const Constants = await background.import('/js/constants.js');

        assert.match(Constants.GROUP_ICON_VIEW_TYPES[Constants.DEFAULT_GROUP_ICON_VIEW_TYPE], /<svg/);

        new Logger('Test').error('the storage of the logger is there');

        assert.equal(Errors.get().length, 1);
        assert.deepEqual(Reflect.ownKeys(addon.localStorage), ['Logger/errors']);
    });

    test('prefixed-storage.js over localStorage: a write through create, a read from another context, clear', async t => {
        const profile = launch(t, {localStorage: {'Other/key': '"kept"'}});
        const background = profile.addon.background();
        const page = profile.addon.open('/options/options.html');

        await background.import('/js/prefixed-storage.js');
        await page.import('/js/prefixed-storage.js');

        const backgroundStorage = background.localStorage.create('Test');
        const pageStorage = page.localStorage.create('Test');

        backgroundStorage.key = {a: 1};
        backgroundStorage.key.b = 2;

        assert.equal(profile.addon.localStorage['Test/key'], '{"a":1,"b":2}');
        assert.deepEqual(pageStorage.key, {a: 1, b: 2});
        assert.deepEqual(Object.keys(pageStorage), ['key']);

        pageStorage.clear();

        assert.equal(backgroundStorage.key, undefined);
        assert.deepEqual(Reflect.ownKeys(profile.addon.localStorage), ['Other/key']);
        assert.equal(page.localStorage.create('Other').key, 'kept');
    });

    test('Lang of lang.js, loaded into a context, gives the translation', async t => {
        const {default: Lang} = await launch(t, {locale: 'de'}).addon.background().import('/js/lang.js');
        const {openSettings} = messagesOf('de');

        assert.equal(Lang('openSettings'), openSettings.message);
        assert.equal(Lang('noSuchMessage'), 'html:__MSG_noSuchMessage__');
    });

    test('listeners.js in the background: extension.onStart on an empty storage.session, extension.onWake on a seeded one', async t => {
        async function startEvents(options) {
            const profile = launch(t, options);
            const {default: Listeners} = await profile.addon.background().import('/js/listeners.js?extension.onStart&extension.onWake');
            const fired = [];

            Listeners.extension.onStart.add(() => fired.push('onStart'));
            Listeners.extension.onWake.add(() => fired.push('onWake'));
            await profile.settled();

            return {fired, session: profile.snapshot().storage.session, writes: profile.calls('storage.session.set')};
        }

        const fresh = await startEvents({});
        const woken = await startEvents({storage: {session: {__ext_start_time: 1}}});

        // a fresh start writes the moment of its write
        assert.deepEqual([fresh.fired, fresh.writes.length, fresh.session], [['onStart'], 1, {__ext_start_time: fresh.writes[0].time}]);
        assert.deepEqual([woken.fired, woken.writes, woken.session], [['onWake'], [], {__ext_start_time: 1}]);
    });

    test('listeners.js with a blocking webRequest.onBeforeRequest in the background cancels the load of a tab: the tab stays on about:blank', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {browser} = background;
        const {default: Listeners} = await background.import('/js/listeners.js?webRequest.onBeforeRequest=[{"urls":["<all_urls>"],"types":["main_frame"]},["blocking"]]');
        const seen = [];
        const updates = [];

        Listeners.webRequest.onBeforeRequest.add(async ({tabId, url}) => {
            seen.push(`${url} on ${(await browser.tabs.get(tabId)).url}`);

            return {cancel: url.includes('blocked')};
        });
        browser.tabs.onUpdated.addListener((tabId, changeInfo) => updates.push([tabId, changeInfo]));

        const blocked = await browser.tabs.create({url: 'https://example.com/blocked', active: false});

        await browser.tabs.create({url: 'https://example.com/passed', active: false});
        await profile.settled();

        assert.deepEqual(seen, ['https://example.com/blocked on about:blank', 'https://example.com/passed on about:blank']);
        assert.deepEqual(updates.filter(([tabId]) => tabId === blocked.id).map(([, changeInfo]) => changeInfo), [{status: 'loading'}, {status: 'complete'}]);
        assert.deepEqual((await browser.tabs.query({})).map(tab => `${tab.url} ${tab.status}`).slice(1), ['about:blank complete', 'https://example.com/passed complete']);
        assert.deepEqual(background.uncaught, []);
    });

    test('storage.js and logger.js in the background and in a page: a write, an error, the port of the logger', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const BackgroundMessages = await background.import('/js/messages.js');
        const {Errors} = await background.import('/js/logger.js');
        const changes = [];
        const saved = [];

        background.browser.storage.local.onChanged.addListener(change => changes.push(change));
        background.browser.runtime.onConnect.addListener(BackgroundMessages.createListenerOnConnectedBackground(data => {
            saved.push(data);
        }));

        const page = profile.addon.open('/options/options.html');
        const {default: PageLogger} = await page.import('/js/logger.js');
        const PageStorage = await page.import('/js/storage.js');

        await PageStorage.set({showArchivedGroups: false});
        new PageLogger('Test').error('an error of the page');
        await profile.settled();

        assert.deepEqual(changes, [{showArchivedGroups: {oldValue: undefined, newValue: false}}]);
        assert.deepEqual(await (await background.import('/js/storage.js')).get('showArchivedGroups'), {showArchivedGroups: false});
        assert.deepEqual(Errors.get().map(record => `${record.prefix}: ${record.args.join(' ')}`), ['Test: an error of the page']);
        assert.deepEqual(saved.filter(data => data.log.level === 'error').map(data => `${data.action}: ${data.log.prefix}`), ['save-log: Test']);
        assert.deepEqual([...background.uncaught, ...page.uncaught], []);
    });

    test('logger.js saves a rejection a listener of an event left (logger.js, errorEventHandler)', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const {Errors} = await background.import('/js/logger.js');

        // the debug mode the logger turns on for an error prints the error, which the test does not show
        t.mock.method(console, 'error', () => {});

        background.browser.storage.onChanged.addListener(() => void Promise.reject(new Error('in a listener')));
        await background.browser.storage.local.set({a: 1});
        await profile.settled();

        assert.equal(Errors.get().length, 1);
        assert.match(JSON.stringify(Errors.get()), /in a listener/);
        assert.deepEqual(background.uncaught, []);
    });

    test('sync/cloud/githubgist.js uploads a gist through XMLHttpRequest into the handler of the test', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const requests = [];
        const uploads = [];
        const gist = {
            id: 'gist1',
            updated_at: '2026-11-01T12:00:00Z',
            files: {'STG.json': {raw_url: `https://gist.githubusercontent.com/user/gist1/raw/${'a'.repeat(40)}/STG.json`, content: '{"a":1}', truncated: false}},
            history: [{version: 'commit1'}],
        };

        // a prop of the test: GitHub without a gist of the file, which takes the upload and then tells the gist
        profile.network('https://api.github.com/', async request => {
            const {pathname} = new URL(request.url);

            requests.push(`${request.method} ${pathname}`);

            if (request.method === 'GET') {
                return Response.json(pathname === '/gists' ? [] : gist);
            }

            uploads.push({authorization: request.headers.get('authorization'), contentType: request.headers.get('content-type'), body: await request.json()});

            return Response.json(gist, {status: 201});
        });

        const {default: GithubGist} = await background.import('/js/sync/cloud/githubgist.js');
        const progress = [];
        const info = await new GithubGist('token1', 'STG.json').setContent({a: 1}, 'the description', percent => progress.push(percent));

        assert.deepEqual(requests, ['GET /gists', 'POST /gists', 'GET /gists/gist1']);
        assert.deepEqual(uploads, [{
            authorization: 'Bearer token1',
            contentType: 'application/json',
            body: {public: false, description: 'the description', files: {'STG.json': {content: '{\n  "a": 1\n}'}}},
        }]);
        assert.deepEqual([info.id, info.contentSha, info.commitSha], ['gist1', 'a'.repeat(40), 'commit1']);
        assert.equal(progress[0], 49); // the upload told its whole body: 70% of the 70% the module gives the upload
        assert.deepEqual(background.uncaught, []);
    });

    test('the modules over the namespaces of the browser: notification.js, menus.js, downloads.js, containers.js, browser-settings.js, host.js, browser.js, bookmarks.js', async t => {
        const profile = launch(t, {permissions: ['bookmarks', 'nativeMessaging', 'browserSettings'], containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const background = profile.addon.background();
        const {browser} = background;

        // two notifications: one is clicked and ends by that, the other is taken down by its alarm
        {
            const {default: Notification} = await background.import('/js/notification.js?add-listeners');

            assert.equal(await Notification('openSettings', {id: 'clicked'}), 'clicked');
            assert.equal(await Notification('openSettings', {id: 'left'}), 'left');
            assert.equal((await browser.notifications.getAll())['notification-clicked'].message, messagesOf('en').openSettings.message);

            profile.user.clickNotification('notification-clicked');
            await profile.settled();

            assert.deepEqual(await browser.storage.session.get('notification-clicked'), {});
            assert.deepEqual(Object.keys(await browser.notifications.getAll()), ['notification-left']);

            await profile.wait({seconds: 45});

            assert.deepEqual(await browser.notifications.getAll(), {});
        }

        // the menus: the map of menus.js follows the browser, a click reaches its listener
        {
            const Menus = await background.import('/js/menus.js?addListeners');
            const clicked = [];

            browser.menus.onClicked.addListener(info => clicked.push([info.menuItemId, info.parentMenuItemId, info.checked]));

            await Menus.create({id: 'parent', title: 'parent', context: Menus.ContextType.TAB});
            await Menus.create({id: 'child', title: 'child', parentId: 'parent', type: Menus.ItemType.CHECKBOX});
            await Menus.update('child', {title: 'renamed'});
            profile.user.clickMenu('child', {pageUrl: 'about:blank'}, ['tab']);
            await profile.settled();
            await Menus.remove('parent');

            assert.deepEqual(clicked, [['child', 'parent', true]]);
            assert.equal(await Menus.has('child'), false);
            assert.equal(await isMenuRegistered(browser, 'child'), false);
        }

        // a download from its start to its end
        {
            const Downloads = await background.import('/js/downloads.js');
            const item = await Downloads.download(new Blob(['{"groups":[]}']), {filename: 'STG-backups/backup.json', saveAs: false, conflictAction: Downloads.FilenameConflictAction.OVERWRITE});

            assert.deepEqual([item.state, item.exists], [Downloads.State.COMPLETE, true]);
            assert.equal(await profile.downloadedFiles.get('STG-backups/backup.json').text(), '{"groups":[]}');
        }

        // the containers: the one of the profile, a temporary one made and renamed
        {
            const Containers = await background.import('/js/containers.js?add-listeners');
            const temporary = await Containers.createTemporary();

            await profile.settled();

            assert.deepEqual(Object.keys(Containers.query({temporaryContainers: true})), ['firefox-container-6', temporary.cookieStoreId]);
            assert.equal(Containers.isTemporary(temporary.cookieStoreId), true);
            assert.equal(temporary.name, `${Containers.TEMPORARY.name} 7`);
        }

        // the settings of the browser
        {
            const BrowserSettings = await background.import('/js/browser-settings.js');
            const {newTabPosition, verticalTabs} = await BrowserSettings.set({newTabPosition: 'afterCurrent', verticalTabs: true});

            assert.deepEqual([newTabPosition.value, verticalTabs.value], ['afterCurrent', true]);
        }

        // the host: the version check, then a message
        {
            const Host = await background.import('/js/host.js');

            // a prop of the test: what the host answers
            profile.host('simple_tab_groups_host', ({action}) => ({ok: true, data: action === 'get-version' ? '1.0' : 'C:\\backups'}));

            await Host.checkVersion();

            assert.equal(await Host.getBackupFolder(), 'C:\\backups');
        }

        // the button of a window
        {
            const Browser = await background.import('/js/browser.js');

            await Browser.action({title: 'a title', windowId: 1, isSticky: true, badgeBackgroundColor: 'transparent'});

            assert.deepEqual([await browser.browserAction.getTitle({windowId: 1}), await browser.browserAction.getBadgeBackgroundColor({windowId: 1})], ['a title', [0, 0, 0, 0]]);
            assert.equal(await browser.browserAction.getTitle({}), EXTENSION_NAME);
        }

        // the bookmarks of a group: exported, exported again in another order, renamed
        {
            const Bookmarks = await background.import('/js/bookmarks.js');
            const Storage = await background.import('/js/storage.js');
            const group = {id: 1, title: 'Group 1', tabs: [{url: 'https://example.com/', title: 'Example'}, {url: 'about:blank', title: 'Blank'}]};

            await Storage.set({defaultBookmarksParent: 'toolbar_____'});
            await Bookmarks.exportGroup(group);
            group.tabs.reverse();
            await Bookmarks.exportGroup(group);
            await Bookmarks.updateGroupTitle({...group, title: 'Renamed'});

            const [{children: [folder]}] = await browser.bookmarks.getSubTree('toolbar_____');

            assert.deepEqual([folder.title, folder.children.map(node => node.title)], [EXTENSION_NAME, ['Renamed']]);
            assert.deepEqual(folder.children[0].children.map(node => `${node.index} ${node.title} ${node.url}`), ['0 Blank about:blank', '1 Example https://example.com/']);
        }

        assert.deepEqual([...background.uncaught, ...profile.notModeled], []);
    });

    test('the whole background.js loads in a profile with one window, and nothing it meets is not modeled', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        await background.import('/background.js');
        await profile.settled();

        assert.deepEqual(profile.notModeled, []);
        assert.deepEqual(background.uncaught, []);
    });
});
