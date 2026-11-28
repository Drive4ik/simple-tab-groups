import {SURFACE_URL, CONTENT_SCRIPT_URL} from '../constants.js';
import {Test, until} from '../test.js';
import {openedWindows, closeHarnessWindows, sceneUrl} from '../tabs.js';
import {GRANT_URL} from '../menus.js';
import * as Permissions from '../permissions.js';
import {BACKGROUND, CONTENT_SCRIPT, GRANTED} from '../surface-names.js';
import '../surface.js';

export const note = `Round 42 - the names browser.* gives an extension with the manifest keys and the permissions of
STG, context by context: every namespace with its functions, its events and its values (the constants and
the enums), the nested objects under their own path, and the names that are listed and read undefined.
The background with the optional permissions not granted, walked twice: a walk reads every name, and the
second one shows what a read does to a name that read undefined (R42.01); a page of the add-on in a tab
against the names recorded for the background, and the content script the manifest declares against
its own record (R42.02); runtime.getManifest() as the background gets it, and the address of the options page and of the
sidebar next to the manifest fields that name them, the comparison Constants.PAGES of STG makes; the popup
of the toolbar button is not measured, the button of the harness has none (R42.03, MANUAL: the sidebar is
opened by hand); what the
optional permissions bookmarks and nativeMessaging add to the background that runs and to a page loaded
before the grant, what a page loaded after the grant gets, and what permissions.remove takes away (R42.04,
MANUAL: the grant is a click on the page the test opens). In the event log every action is its own line
and the lines under it are what it found: a line per object, "functions", "events", "values" and
"undefined" in it; an event is an object with addListener, removeListener and hasListener, printed with
its methods only when they are not exactly these three. A comparison prints a line per name: "-" for a
name only the first side has, "+" for a name only the second has. Which names a context lists and reads
undefined differs from run to run, so a comparison with the recorded names takes only the names the
context can use. Two things in the output are the
harness's and not STG's: the proxy namespace, STG has no such permission, and browserSettings from the
start, which STG has as an optional permission and the harness as a required one. R42.01, R42.02 and
R42.04 need a background that never held an optional permission, and R42.01 one that was never walked,
so the round is not a part of T.start(): run it by name right after a load or a reload of the add-on,
and reload again before a second run. The expectations are the facts of BEHAVIOR-API.md; the recorded
names are surface-names.js. The own uuid is never printed. R42.02 needs the network: the content script
runs in a real page.`;

const {surfaceOf} = globalThis; // put there by surface.js, a classic script the content script shares

const OWN_ORIGIN = browser.runtime.getURL('');
const OWN_UUID = new URL(OWN_ORIGIN).host;
const {OPTIONAL} = Permissions;
const UNUSABLE = 'undefined'; // how surfaceOf prints a name the context lists and cannot use
const UNUSABLE_SUFFIX = ` = ${UNUSABLE}`;
const SAME_ADDRESS = 'equal: true; starts with it: true';
const NO_BOOKMARKS = 'browser.bookmarks did not appear in this background';
const GRANT_QUESTION = 'A grant page opened. Click its button and ALLOW the prompt. Then T.visualAnswer("granted")';

const mask = text => text.replaceAll(OWN_ORIGIN, '<own page>/').replaceAll(OWN_UUID, '<uuid>');
const shown = value => value === undefined ? 'undefined' : `${typeof value} ${JSON.stringify(value)}`;
const part = (title, items) => items.length ? `${title}: ${items.join(', ')}` : null;
const isUsable = name => !name.endsWith(UNUSABLE_SUFFIX);

// one object of a tree in one line
function nodeLine({functions, events, values}) {
    const pairs = Object.entries(values);
    const usable = pairs.filter(([, value]) => value !== UNUSABLE).map(([name, value]) => `${name}=${value}`);
    const unusable = pairs.filter(([, value]) => value === UNUSABLE).map(([name]) => name);

    return [part('functions', functions), part('events', events), part('values', usable), part('undefined', unusable)].filter(Boolean).join('; ') || 'empty';
}

// every name of a tree as a line of its own, for a comparison of two trees
function namesOf(tree) {
    return Object.entries(tree).flatMap(([path, {functions, events, values}]) => [
        `${path} (object)`,
        ...functions.map(name => `${path}.${name}()`),
        ...events.map(name => `${path}.${name} (event)`),
        ...Object.entries(values).map(([name, value]) => `${path}.${name} = ${value}`),
    ]);
}

// the names a context can use: a later walk of one context is compared by them, the names that read
// undefined are gone from it (BEHAVIOR-API.md §2)
const usableOf = tree => namesOf(tree).filter(isUsable);

// what the second list of names has not ("-") and what only it has ("+")
function changes(base, other) {
    const baseNames = new Set(base);
    const otherNames = new Set(other);

    return [
        ...base.filter(name => !otherNames.has(name)).map(name => `- ${name}`),
        ...other.filter(name => !baseNames.has(name)).map(name => `+ ${name}`),
    ];
}

// what a call gives: it resolves, or the message of its refusal, thrown or rejected alike
async function outcome(call) {
    try {
        await call();
        return 'resolves';
    } catch (error) {
        return `refuses: ${error.message}`;
    }
}

// a walk reads every name, so the first walk of a background is not like the later ones (BEHAVIOR-API.md §2)
function walkBackground() {
    const first = !globalThis.surfaceWalked;

    globalThis.surfaceWalked = true;

    return {tree: surfaceOf(browser), first};
}

class SurfaceTest extends Test {
    constructor(options) {
        super(options);
        this.mask = mask;
        this.reports = []; // what the pages of the add-on reported at their load, in the order of arrival
    }

    // there is no state table for names: the action goes into the event log as its own line, written ahead of the
    // action, so sequence() starts after it
    act(text) {
        this.record('action', text, 0);
        super.act(text);
    }

    listen() {
        const handler = message => {
            if (message?.surface) {
                this.reports.push(message.surface);
            }
        };

        browser.runtime.onMessage.addListener(handler);
        this.listeners.push({target: browser.runtime.onMessage, handler});
    }

    // the report of the page with that address at its load, or the settle timeout ran out
    reported(href) {
        return until(() => this.reports.findLast(report => report.href === href));
    }

    // the last report that came since the previous take, or null
    takeReport() {
        return this.reports.splice(0).at(-1) ?? null;
    }

    // the tree of a page that is open, read now
    async treeOf(href) {
        const answer = await browser.runtime.sendMessage({action: 'surface', href});

        this.require('the page answered', Boolean(answer?.tree), 'no page of the add-on with that address answered');

        return answer.tree;
    }

    async openWindow(url) {
        const win = await browser.windows.create({url});

        openedWindows.add(win.id);

        return win;
    }

    printTree(tree) {
        for (const [path, node] of Object.entries(tree)) {
            this.record(path, nodeLine(node), 0);
        }
    }

    // a comparison in the log: how many names differ, then a line per name; what comes back is the list
    printChanges(label, base, other) {
        const list = changes(base, other);

        this.record(label, list.length ? `${list.length} name(s) differ` : 'no difference', 0);

        for (const name of list) {
            this.record('', name, 0);
        }

        return list;
    }

    // where a page is, against the field of the manifest that names it; what comes back is the comparison
    printAddress(report, field, value) {
        const against = `equal: ${report.href === value}; starts with it: ${typeof value === 'string' && report.href.startsWith(value)}`;

        this.record('location.href', report.href, 0);
        this.record('in a tab', String(report.inTab), 0);
        this.record(field, shown(value), 0);
        this.record('location.href against it', against, 0);

        return against;
    }

    async close() {
        await closeHarnessWindows();
    }
}

export const testClass = SurfaceTest;

const granted = async () => (await browser.permissions.getAll()).permissions.filter(name => OPTIONAL.includes(name));

// a background that never held an optional permission: a later walk of it is compared with what
// R42.01 recorded for such a background. What is granted now is revoked, for the run after the reload
async function requireFreshBackground(t) {
    await Permissions.ready;

    const now = await granted();

    if (now.length) {
        await browser.permissions.remove({permissions: now});
    }

    t.require(
        'this background never held an optional permission',
        !Permissions.held.size,
        `it held ${[...Permissions.held].join(', ')}${now.length ? `, ${now.join(', ')} revoked now` : ''}: reload the add-on in about:debugging and run the test again`,
    );
}

// the windows the sidebar of the harness is open in
async function sidebarWindows() {
    const open = [];

    for (const win of await browser.windows.getAll({windowTypes: ['normal']})) {
        if (await browser.sidebarAction.isOpen({windowId: win.id})) {
            open.push(win.id);
        }
    }

    return open;
}

// the content script answers once its page has loaded
function askContentScript(tabId) {
    return until(() => browser.tabs.sendMessage(tabId, {action: 'surface'}).catch(() => null));
}

export const tests = [

{
    id: 'R42.01',
    title: 'the background: every name of browser.* with the manifest keys and the permissions of STG, the optional permissions not granted, and what a second walk of the same background lists',
    async run(t) {
        await requireFreshBackground(t);

        const {tree, first} = walkBackground();

        t.require('this is the first walk of this background', first, 'a walk reads every name, and a name that read undefined is not listed again: reload the add-on in about:debugging and run the test again');

        await t.step('surfaceOf(browser) in the background, the first walk', () => t.printTree(tree), {wait: 0});
        t.expect('the background can use exactly the recorded names (BEHAVIOR-API.md §1)', changes(namesOf(BACKGROUND), usableOf(tree)), []);

        await t.step('surfaceOf(browser) in the background, a second walk', () => {
            const lost = t.printChanges('the second walk against the first', namesOf(tree), namesOf(walkBackground().tree));

            t.expect('a name that read undefined is not listed by the second walk, every other name is (§2)', lost, namesOf(tree).filter(name => !isUsable(name)).map(name => `- ${name}`));
        }, {wait: 0});
    },
},

{
    id: 'R42.02',
    title: 'a page of the add-on in a tab and the content script the manifest declares, each at its first walk: the names the page can use against the names recorded for the background, the names the content script can use against its own record',
    async run(t) {
        await requireFreshBackground(t);
        t.listen();

        const pageUrl = sceneUrl('page', SURFACE_URL);
        const win = await t.openWindow(pageUrl);
        const page = await t.reported(pageUrl);

        t.require('the page of the add-on reported', Boolean(page), 'no report from surface.html');

        await t.step('surfaceOf(browser) in a page of the add-on in a tab', () => {
            t.record('location.href', page.href, 0);
            t.record('in a tab', String(page.inTab), 0);

            t.record('the names that read undefined', String(namesOf(page.tree).filter(name => !isUsable(name)).length), 0);
            t.expect('a page of the add-on can use exactly the names the background can (BEHAVIOR-API.md §3)', t.printChanges('the names the page can use against the recorded names of the background', namesOf(BACKGROUND), usableOf(page.tree)), []);
        }, {wait: 0});

        const tab = await browser.tabs.create({windowId: win.id, url: CONTENT_SCRIPT_URL, active: false});
        const script = await askContentScript(tab.id);

        t.require('the content script answered', Boolean(script), 'no answer from the content script: the page did not load, the test needs the network');

        await t.step(`surfaceOf(browser) in the content script of ${CONTENT_SCRIPT_URL}`, () => {
            t.printTree(script.tree);
            t.expect('the content script can use exactly the recorded names (§4)', changes(namesOf(CONTENT_SCRIPT), usableOf(script.tree)), []);
        }, {wait: 0});
    },
},

{
    id: 'R42.03',
    title: 'MANUAL - runtime.getManifest() as the background gets it, and the address of the options page and of the sidebar against the manifest fields that name them',
    async run(t) {
        t.require('the sidebar of the harness is closed in every window', !(await sidebarWindows()).length, 'close it and run the test again');
        t.listen();

        const manifest = browser.runtime.getManifest();

        await t.step('runtime.getManifest() in the background', () => {
            for (const [key, value] of Object.entries(manifest)) {
                t.record(key, JSON.stringify(value), 0);
            }

            t.expect(
                'the scripts of the background and of the content script come as full addresses (BEHAVIOR-API.md §5)',
                [manifest.background.scripts, manifest.content_scripts[0].js].map(scripts => mask(JSON.stringify(scripts))),
                ['["<own page>/harness.js"]', '["<own page>/surface.js","<own page>/sender.js"]'],
            );
            t.expect(
                'a key the file has not is there as null, and web_accessible_resources stays as the file has it (§5)',
                [manifest.page_action, manifest.background.page, manifest.web_accessible_resources],
                [null, null, ['tab.html']],
            );
        }, {wait: 0});

        await t.step('sidebarAction.getPanel({})', async () => {
            const panel = await browser.sidebarAction.getPanel({});

            t.record('sidebarAction.getPanel', shown(panel), 0);
            t.expect('getPanel gives the address the manifest gives (§5)', panel, manifest.sidebar_action.default_panel);
        }, {wait: 0});

        await t.step('runtime.openOptionsPage()', async () => {
            const before = new Set((await browser.tabs.query({})).map(tab => tab.id));

            await browser.runtime.openOptionsPage();

            const report = await until(() => t.takeReport());

            // the tab is closed whatever came back: it stands in a window that is not the harness's
            for (const tab of await browser.tabs.query({})) {
                if (!before.has(tab.id) && tab.url.startsWith(OWN_ORIGIN)) {
                    await browser.tabs.remove(tab.id);
                }
            }

            t.require('the options page reported', Boolean(report), 'no report from surface.html');
            t.expect('the options page is at manifest.options_ui.page, in a tab (§5)', [t.printAddress(report, 'manifest.options_ui.page', manifest.options_ui.page), report.inTab], [SAME_ADDRESS, true]);
        }, {wait: 0});

        await t.ask('Open the SIDEBAR of the harness, not its toolbar button, which opens nothing: menu View > Sidebar > "STG behavior tests". Then T.visualAnswer("done")');

        await t.step('the sidebar, opened by hand', () => {
            const report = t.takeReport();

            t.require('the sidebar reported', Boolean(report), 'no report since the question: the sidebar was not opened');
            t.require('the page that reported is not in a tab', report.inTab === false, 'a page in a tab reported instead');
            t.expect('the sidebar is at manifest.sidebar_action.default_panel, the fragment included (§5)', t.printAddress(report, 'manifest.sidebar_action.default_panel', manifest.sidebar_action.default_panel), SAME_ADDRESS);
        }, {wait: 0});

        await t.ask('Close the sidebar again. Then T.visualAnswer("done")');

        t.require('the sidebar of the harness is closed again', !(await sidebarWindows()).length, 'it is still open: close it by hand, a page of the add-on left open disturbs other rounds');
    },
},

{
    id: 'R42.04',
    title: 'MANUAL - the optional permissions bookmarks and nativeMessaging: what the grant adds to the background that runs and to a page loaded before it, what a page loaded after it gets, what permissions.remove takes away, and whether a function taken before the removal still answers',
    async run(t) {
        await requireFreshBackground(t);
        t.listen();
        t.watch(['permissions.onAdded', 'permissions.onRemoved']);

        // the events of the permissions and the resolve of the removal, in the order they came
        const heard = [];

        for (const name of ['onAdded', 'onRemoved']) {
            const handler = ({permissions}) => heard.push(`${name}: ${permissions.join(', ')}`);

            browser.permissions[name].addListener(handler);
            t.listeners.push({target: browser.permissions[name], handler});
        }

        const earlyUrl = sceneUrl('early', SURFACE_URL);
        const lateUrl = sceneUrl('late', SURFACE_URL);
        const added = GRANTED.map(name => `+ ${name}`);
        const removed = GRANTED.map(name => `- ${name}`);
        const win = await t.openWindow(earlyUrl);
        const early = await t.reported(earlyUrl);

        t.require('the page loaded before the grant reported', Boolean(early), 'no report from surface.html');

        const refused = {background: usableOf(walkBackground().tree), early: usableOf(early.tree)};
        const allowed = {};
        let getTree;

        await t.step(`permissions.request({permissions: [${OPTIONAL.join(', ')}]}) on the grant page`, async () => {
            const tab = await browser.tabs.create({windowId: win.id, url: `${GRANT_URL}?permissions=${OPTIONAL.join()}`, active: true});

            await t.ask(GRANT_QUESTION);
            await browser.tabs.remove(tab.id).catch(() => {});

            t.require('both permissions are granted', (await granted()).length === OPTIONAL.length, 'the prompt was not allowed');

            const background = walkBackground().tree;

            allowed.background = usableOf(background);
            allowed.early = usableOf(await t.treeOf(earlyUrl));
            getTree = browser.bookmarks?.getTree;

            t.record('the names the grant added that read undefined', namesOf(background).filter(name => !isUsable(name)).join(', ') || 'none', 0);
            t.expect('the grant adds the recorded names to the background that runs (BEHAVIOR-API.md §6)', t.printChanges('the background after the grant', refused.background, allowed.background), added);
            t.expect('and the same names to a page loaded before the grant (§6)', t.printChanges('the page loaded before the grant', refused.early, allowed.early), added);

            const control = getTree ? await outcome(getTree) : NO_BOOKMARKS;

            t.record('bookmarks.getTree taken now, the control', control);
            t.expect('a function of the granted namespace answers (§6)', control, 'resolves');
            t.expect('permissions.onAdded comes once, with both permissions (§6)', heard.splice(0), [`onAdded: ${OPTIONAL.join(', ')}`]);
        });

        await t.step('tabs.create({url: surface.html}) - a page loaded after the grant', async () => {
            await browser.tabs.create({windowId: win.id, url: lateUrl, active: false});

            const late = await t.reported(lateUrl);

            t.require('the page loaded after the grant reported', Boolean(late), 'no report from surface.html');

            allowed.late = usableOf(late.tree);

            t.expect('a page loaded after the grant has the names the background has (§6)', t.printChanges('the page loaded after the grant against the background', allowed.background, allowed.late), []);
        });

        await t.step(`permissions.remove({permissions: [${OPTIONAL.join(', ')}]})`, async () => {
            const resolved = await browser.permissions.remove({permissions: OPTIONAL});

            heard.push(`remove resolved with ${resolved}`);
            t.record('permissions.remove', `resolved with ${resolved}`);
            t.expect('permissions.onRemoved comes before permissions.remove resolves, with true (BEHAVIOR-API.md §7)', heard.splice(0), [`onRemoved: ${OPTIONAL.join(', ')}`, 'remove resolved with true']);

            const background = walkBackground().tree;
            const left = namesOf(background).filter(name => name.startsWith('browser.bookmarks'));

            t.expect('the removal takes the same names away from the background (BEHAVIOR-API.md §7)', t.printChanges('the background after the removal', allowed.background, usableOf(background)), removed);
            t.expect('from the page loaded before the grant (§7)', t.printChanges('the page loaded before the grant, after the removal', allowed.early, usableOf(await t.treeOf(earlyUrl))), removed);
            t.expect('and from the page loaded after it (§7)', t.printChanges('the page loaded after the grant, after the removal', allowed.late, usableOf(await t.treeOf(lateUrl))), removed);

            t.record('what the background lists of browser.bookmarks', left.join(', ') || 'nothing', 0);
            t.expect('browser.bookmarks is not listed at all after the removal, not as a name that reads undefined either (§7)', left, []);

            const taken = getTree ? await outcome(getTree) : NO_BOOKMARKS;

            t.record('bookmarks.getTree taken before the removal', taken);
            t.expect('a function taken before the removal refuses (§7)', taken, 'refuses: An exception was thrown');
        });
    },
},

];
