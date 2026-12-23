import {Test} from '../test.js';

export const note = `Round 51 - the name the browser gives its default container, the cookieStoreId of a tab
that is in no container. Firefox names it firefox-default; a browser built on Firefox may name it its own way,
and STG keeps the name per browser (DEFAULT_COOKIE_STORE_ID of constants.js, by the name and the vendor of
runtime.getBrowserInfo()). What the browser tells of itself, the cookieStoreId of a tab created without one -
on the resolved object of tabs.create, by tabs.get and by tabs.query -, the stores cookies.getAllCookieStores()
lists and the shape of the ids of the containers there are (R51.01). tabs.create with the name of a default
container given by the call: the one this browser gave in R51.01, firefox-default and icecat-default - is the
tab created, and under which cookieStoreId (R51.02). A container the test creates: the shape of its id and the
cookieStoreId of a tab created in it (R51.03). The facts are those of the browser of the run, named in the
header of the report: the round is meant to be run in every browser STG supports. No window scene; every call
is a line of the log, with what it resolved or was refused with. The id of a container is printed without its
number, which depends on the profile. The tabs of a test live in a window the test opens and closes; the
container it makes is removed when it ends. Needs the cookies and contextualIdentities permissions.`;

const NAME_PREFIX = 'stg-test-51 ';
const LOOK = {color: 'blue', icon: 'fingerprint'};
const KNOWN_DEFAULT_NAMES = ['firefox-default', 'icecat-default'];

// the facts of BEHAVIOR-CREATE-TABS.md 73, by the name and the vendor the browser tells of itself. A browser
// without a record only prints: its facts are written down after its first run
const RECORDED = {
    'IceCat GNU': {defaultName: 'icecat-default', containerShape: 'icecat-container-N'},
};

const isOwn = identity => identity.name.startsWith(NAME_PREFIX);

async function recordedFacts(t) {
    const {name, vendor} = await browser.runtime.getBrowserInfo();
    const recorded = RECORDED[`${name} ${vendor}`];

    if (!recorded) {
        t.note(`no facts are recorded for ${name} ${vendor}: the test only prints`);
    }

    return recorded;
}

// the id of a container without its number: the number depends on the profile
const withoutNumber = cookieStoreId => String(cookieStoreId).replace(/\d+$/, 'N');

class DefaultContainerTest extends Test {
    // there is no state table: the action goes into the event log as its own line, so what the calls gave is
    // read under the action; the line is written ahead of the action, so sequence() starts after it
    act(text) {
        this.record('action', text, 0);
        super.act(text);
    }

    // the window of the test: its tabs never land in a window of the user
    async openWindow() {
        const win = await browser.windows.create({url: 'about:blank'});

        this.windowId = win.id;
    }

    // a call as a line of the log: what it resolved with, printed by `print`, or the message it was refused with.
    // Gives the value, null for a refused call
    async call(label, run, print) {
        try {
            const value = await run();

            this.record(label, `resolved  ${print(value)}`);

            return value;
        } catch (error) {
            this.record(label, `rejected  ${error.message}`);

            return null;
        }
    }

    createTab(label, createProperties = {}) {
        return this.call(label, () => browser.tabs.create({windowId: this.windowId, url: 'about:blank', active: false, ...createProperties}), tab => `cookieStoreId ${tab.cookieStoreId}`);
    }

    async removeOwnContainers() {
        const own = (await browser.contextualIdentities.query({})).filter(isOwn);

        for (const identity of own) {
            await browser.contextualIdentities.remove(identity.cookieStoreId).catch(() => {});
        }

        return own.length;
    }

    async close() {
        if (this.windowId) {
            await browser.windows.remove(this.windowId).catch(() => {});
        }

        await this.removeOwnContainers();
    }
}

export const testClass = DefaultContainerTest;

async function begin(t) {
    t.require('cookies and contextualIdentities API present', Boolean(browser.cookies && browser.contextualIdentities), 'the cookies and contextualIdentities permissions are missing from the manifest');

    const left = await t.removeOwnContainers();

    if (left) {
        t.note(`cleaned up before the test - ${left} container(s) an earlier run left behind`);
    }

    await t.openWindow();
}

export const tests = [

{
    id: 'R51.01',
    title: 'the default container as the browser names it - what a tab created without a cookieStoreId reports, and what the cookies and the containers API list',
    async run(t) {
        await begin(t);

        let tab;

        await t.step('runtime.getBrowserInfo(), then tabs.create without a cookieStoreId, read three ways', async () => {
            await t.call('runtime.getBrowserInfo', () => browser.runtime.getBrowserInfo(), info => `name ${JSON.stringify(info.name)}, vendor ${JSON.stringify(info.vendor)}`);

            tab = await t.createTab('tabs.create({})');

            await t.call('tabs.get', () => browser.tabs.get(tab.id), read => `cookieStoreId ${read.cookieStoreId}`);
            await t.call('tabs.query({windowId})', () => browser.tabs.query({windowId: t.windowId}), tabs => `cookieStoreId of every tab of the window: ${tabs.map(read => read.cookieStoreId).join(', ')}`);
        }, {snap: false});

        const [atGet, atQuery] = await Promise.all([browser.tabs.get(tab.id), browser.tabs.query({windowId: t.windowId})]);

        t.expect('the three reads of the created tab agree', [atGet.cookieStoreId, atQuery.find(read => read.id === tab.id).cookieStoreId], [tab.cookieStoreId, tab.cookieStoreId]);
        t.expect('the tab the window was opened with is in the same store', atQuery.every(read => read.cookieStoreId === tab.cookieStoreId), true);

        let stores;
        let identities;

        await t.step('cookies.getAllCookieStores(), contextualIdentities.query({})', async () => {
            stores = await t.call('cookies.getAllCookieStores', () => browser.cookies.getAllCookieStores(), listed => `store ids: ${listed.map(store => withoutNumber(store.id)).join(', ')}; the store of the created tab: ${withoutNumber(listed.find(store => store.tabIds.includes(tab.id))?.id)}`);
            identities = await t.call('contextualIdentities.query({})', () => browser.contextualIdentities.query({}), listed => `${listed.length} container(s), the shapes of their ids: ${[...new Set(listed.map(identity => withoutNumber(identity.cookieStoreId)))].join(', ') || 'none'}`);
        }, {snap: false});

        const recorded = await recordedFacts(t);

        if (recorded) {
            t.expect('a tab created without a cookieStoreId is in the default container of this browser (BEHAVIOR-CREATE-TABS.md §73)', tab.cookieStoreId, recorded.defaultName);
            t.expect('the cookies API lists the store of that tab under the same name (§73)', stores.find(store => store.tabIds.includes(tab.id))?.id, recorded.defaultName);
            t.expect('every container has an id of the shape of this browser (§73)', identities.every(identity => withoutNumber(identity.cookieStoreId) === recorded.containerShape), true);
        }
    },
},

{
    id: 'R51.02',
    title: 'tabs.create with the name of a default container given by the call - the name this browser gives, firefox-default and icecat-default: is the tab created, and under which cookieStoreId',
    async run(t) {
        await begin(t);

        let ownName;

        await t.step('tabs.create without a cookieStoreId - the name this browser gives', async () => {
            ownName = (await t.createTab('tabs.create({})'))?.cookieStoreId;
        }, {snap: false});

        t.require('the browser created a tab without a cookieStoreId', Boolean(ownName));

        const recorded = await recordedFacts(t);

        for (const name of new Set([ownName, ...KNOWN_DEFAULT_NAMES])) {
            const isOwnName = name === ownName;

            await t.step(`tabs.create({cookieStoreId: '${name}'}) - ${isOwnName ? 'the name of this browser' : 'a name of another browser'}`, () => t.createTab('tabs.create', {cookieStoreId: name}), {snap: false});

            if (recorded) {
                t.expect(
                    isOwnName ? 'the name of this browser is taken (BEHAVIOR-CREATE-TABS.md §73)' : `${name}, the name of another browser, is refused (§73)`,
                    t.sequence(),
                    [isOwnName ? `tabs.create  resolved  cookieStoreId ${name}` : `tabs.create  rejected  Illegal cookieStoreId: ${name}`],
                );
            }
        }
    },
},

{
    id: 'R51.03',
    title: 'a container the test creates - the shape of its cookieStoreId, and the cookieStoreId of a tab created in it',
    async run(t) {
        await begin(t);

        let identity;
        let tab;

        await t.step('contextualIdentities.create, then tabs.create in that container', async () => {
            identity = await t.call('contextualIdentities.create', () => browser.contextualIdentities.create({name: `${NAME_PREFIX}a`, ...LOOK}), created => `cookieStoreId ${withoutNumber(created.cookieStoreId)}`);

            t.require('the container was created', Boolean(identity));

            tab = await t.call('tabs.create({cookieStoreId: the container})', () => browser.tabs.create({windowId: t.windowId, url: 'about:blank', active: false, cookieStoreId: identity.cookieStoreId}), created => `cookieStoreId ${withoutNumber(created.cookieStoreId)}`);
        }, {snap: false});

        t.expect('the tab reports the id of its container', tab?.cookieStoreId, identity.cookieStoreId);

        const recorded = await recordedFacts(t);

        if (recorded) {
            t.expect('a new container gets an id of the shape of this browser (BEHAVIOR-CREATE-TABS.md §73)', withoutNumber(identity.cookieStoreId), recorded.containerShape);
        }
    },
},

];
