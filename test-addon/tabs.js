import {SCENE_URL, SQUARES, TAB_GROUP_ID_NONE, NOISY_UPDATE_KEYS, POLL_WAIT, SETTLE_TIMEOUT} from './constants.js';
import {Test, wait} from './test.js';

export const sceneUrl = (name, base = SCENE_URL) => `${base}?tab=${encodeURIComponent(name)}`;
export const nameFromUrl = url => {
    try {
        return new URL(url).searchParams.get('tab');
    } catch {
        return null;
    }
};

// a windows.onFocusChanged line of sequence(): in a test of a gesture the user goes from the console to the window of the
// gesture and back, and every such trip is such a line
export const isFocusChange = line => line.startsWith('windows.onFocusChanged');

export const openedWindows = new Set();

const WATCHED = [
    'tabs.onCreated', 'tabs.onUpdated', 'tabs.onMoved', 'tabs.onRemoved',
    'tabs.onActivated', 'tabs.onAttached', 'tabs.onDetached',
    'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved',
];

const windowOf = args => {
    for (const arg of args) {
        if (arg?.windowId !== undefined) {
            return arg.windowId;
        }
    }

    return undefined;
};

// closing a window with live groups makes the browser save them into its global saved-groups
// list ("Recent tab groups") with no way for an extension to remove them; ungroup leaves no
// record anywhere, so every harness window is ungrouped before it is closed
export async function ungroupWindow(windowId) {
    const tabs = await browser.tabs.query({windowId}).catch(() => []);
    const grouped = tabs.filter(tab => tab.groupId !== TAB_GROUP_ID_NONE).map(tab => tab.id);

    if (grouped.length) {
        await browser.tabs.ungroup(grouped).catch(() => {});
    }
}

export async function closeHarnessWindows() {
    const closed = [];

    for (const win of await browser.windows.getAll({windowTypes: ['normal', 'popup'], populate: false})) {
        const tabs = await browser.tabs.query({windowId: win.id});
        const ours = openedWindows.has(win.id) || (tabs.length > 0 && tabs.every(tab => nameFromUrl(tab.url)));

        if (ours) {
            await ungroupWindow(win.id);
            await browser.windows.remove(win.id).catch(() => {});
            openedWindows.delete(win.id);
            closed.push(win.id);
        }
    }

    return closed;
}

// a container that exists for one test only: created before `run`, removed after it, whatever happened inside - unless the test removed it itself
export async function withContainer(t, run) {
    t.require('contextualIdentities API present', Boolean(browser.contextualIdentities), 'the cookies and contextualIdentities permissions are missing from the manifest');

    const identity = await browser.contextualIdentities.create({name: 'stg-test', color: 'blue', icon: 'fingerprint'});

    t.note(`container created for the test: ${identity.cookieStoreId} (${identity.name}); removed at the end`);

    try {
        await run(identity.cookieStoreId);
    } finally {
        const alive = await browser.contextualIdentities.get(identity.cookieStoreId).then(() => true, () => false);

        if (alive) {
            await browser.contextualIdentities.remove(identity.cookieStoreId).catch(error => t.note(`container removal failed: ${error.message}`));
        }
    }
}

export class TabsTest extends Test {
    constructor(options) {
        super(options);

        this.page = options.url ?? SCENE_URL;
        this.win = null;
        this.idByName = new Map();
        this.nameById = new Map();
        this.expected = new Map();
        this.createdByAction = new Set();
        this.squareByGroupId = new Map();
        this.unknownCount = 0;
        this.internal = [];
        this.tracked = new Set();

        this.listenInternally();
    }

    listenInternally() {
        for (const spec of WATCHED) {
            const [namespace, event] = spec.split('.');
            const target = browser[namespace]?.[event];

            if (!target?.addListener) {
                continue;
            }

            const handler = (...args) => {
                const windowId = windowOf(args);

                if (this.win === null || windowId === undefined || windowId === this.win || this.tracked.has(windowId)) {
                    this.bump();
                }
            };

            target.addListener(handler);
            this.internal.push({target, handler});
        }
    }

    trackWindow(windowId) {
        this.tracked.add(windowId);
    }

    bind(tabId, name) {
        this.idByName.set(name, tabId);
        this.nameById.set(tabId, name);
    }

    id(name) {
        const tabId = this.idByName.get(name);

        if (tabId === undefined) {
            throw new Error(`unknown tab name "${name}"`);
        }

        return tabId;
    }

    ids(names) {
        return names.map(name => this.id(name));
    }

    known(tabId) {
        if (!this.nameById.has(tabId)) {
            this.unknownCount++;
            this.bind(tabId, `unknown${this.unknownCount}`);
        }

        return this.nameById.get(tabId);
    }

    nameOf(tab) {
        return this.known(tab.id);
    }

    square(groupId) {
        if (groupId === TAB_GROUP_ID_NONE || groupId === undefined || groupId === null) {
            return '';
        }

        if (!this.squareByGroupId.has(groupId)) {
            this.squareByGroupId.set(groupId, SQUARES[this.squareByGroupId.size % SQUARES.length]);
        }

        return this.squareByGroupId.get(groupId);
    }

    suffix(tab) {
        let text = '';

        if (tab.active) {
            text += '*';
        }

        if (tab.hidden) {
            text += '(h)';
        }

        if (tab.pinned) {
            text += '(p)';
        }

        return text;
    }

    cell(tab) {
        const square = this.square(tab.groupId);
        const prefix = this.createdByAction.has(tab.id) ? '➕' : '';

        return (square ? `${square} ` : '') + prefix + this.nameOf(tab) + this.suffix(tab);
    }

    async query() {
        const tabs = await browser.tabs.query({windowId: this.win});
        return tabs.sort((a, b) => a.index - b.index);
    }

    async groupsInfo() {
        if (!browser.tabGroups || this.win === null) {
            return [];
        }

        const groups = await browser.tabGroups.query({windowId: this.win});

        return groups.map(group => {
            const parts = [`${this.square(group.id)} title:${JSON.stringify(group.title ?? '')}`];

            if (group.color !== undefined) {
                parts.push(`color:${group.color}`);
            }

            if (group.collapsed !== undefined) {
                parts.push(`collapsed:${group.collapsed}`);
            }

            return parts.join(' ');
        });
    }

    async state() {
        if (this.win === null) {
            return {tabs: [], groups: []};
        }

        const tabs = await this.query();

        for (const windowId of this.tracked) {
            if (windowId !== this.win) {
                const extra = await browser.tabs.query({windowId}).catch(() => []);
                tabs.push(...extra.sort((a, b) => a.index - b.index));
            }
        }

        const groups = browser.tabGroups ? await browser.tabGroups.query({windowId: this.win}) : [];

        return {tabs, groups};
    }

    fingerprint({tabs, groups}) {
        const tabPart = tabs.map(tab => `${tab.id}:${tab.index}:${tab.groupId}:${tab.hidden ? 1 : 0}:${tab.active ? 1 : 0}:${tab.pinned ? 1 : 0}`);
        const groupPart = groups.map(group => `${group.id}:${group.title}:${group.color}:${group.collapsed}`);

        return `${tabPart.join(',')}|${groupPart.join(',')}`;
    }

    pending({tabs}) {
        return tabs
            .filter(tab => this.expected.has(tab.id) && !tab.discarded && nameFromUrl(tab.url) !== this.expected.get(tab.id))
            .map(tab => this.expected.get(tab.id));
    }

    async snap(label) {
        const tabs = await this.query();
        this.row(label, tabs.map(tab => this.cell(tab)), {groups: await this.groupsInfo()});
    }

    async describe() {
        const tabs = await this.query();
        const groups = await this.groupsInfo();
        const lines = [`window: ${tabs.map(tab => this.cell(tab)).join(' | ')}`];

        if (groups.length) {
            lines.push(`groups: ${groups.join(' | ')}`);
        }

        return lines;
    }

    async hiddenFlags() {
        const tabs = await this.query();
        return tabs.map(tab => `${this.cell(tab)}=${tab.hidden}`).join(', ');
    }

    async scene(names) {
        const win = await browser.windows.create({url: this.tabUrl(names[0])});

        this.win = win.id;
        openedWindows.add(win.id);
        this.data.scene = [...names];

        const first = win.tabs?.length ? win.tabs : await browser.tabs.query({windowId: this.win});

        this.bind(first[0].id, names[0]);
        this.expected.set(first[0].id, names[0]);

        for (let index = 1; index < names.length; index++) {
            const tab = await browser.tabs.create({
                windowId: this.win,
                url: this.tabUrl(names[index]),
                index,
                active: false,
            });

            this.bind(tab.id, names[index]);
            this.expected.set(tab.id, names[index]);
        }

        const settled = await this.settled({until: state => state.tabs.length === names.length});
        const actual = (await this.query()).map(tab => this.nameOf(tab));

        this.require(
            'scene built as requested',
            actual.join(',') === names.join(','),
            `requested [${names.join(', ')}], got [${actual.join(', ')}] after ${settled.ms} ms`,
        );

        return this;
    }

    async buildWindow(names) {
        const win = await browser.windows.create({url: this.tabUrl(names[0])});

        openedWindows.add(win.id);

        const first = win.tabs?.length ? win.tabs : await browser.tabs.query({windowId: win.id});

        this.bind(first[0].id, names[0]);

        for (let index = 1; index < names.length; index++) {
            const tab = await browser.tabs.create({
                windowId: win.id,
                url: this.tabUrl(names[index]),
                index,
                active: false,
            });

            this.bind(tab.id, names[index]);
        }

        const tabs = await this.waitWindowLoaded(win.id, names);
        const actual = (tabs ?? []).map(tab => nameFromUrl(tab.url) ?? '?');

        this.require(
            'extra window built as requested',
            actual.join(',') === names.join(','),
            `requested [${names.join(', ')}], got [${actual.join(', ')}]`,
        );

        return win.id;
    }

    async waitWindowLoaded(windowId, names) {
        const started = Date.now();

        while (Date.now() - started < SETTLE_TIMEOUT) {
            const tabs = await browser.tabs.query({windowId}).catch(() => []);
            const loaded = names.filter(name => tabs.some(tab => nameFromUrl(tab.url) === name));

            if (loaded.length === names.length) {
                return tabs.sort((a, b) => a.index - b.index);
            }

            await wait(POLL_WAIT);
        }

        this.note(`window [${names.join(', ')}]: not all tabs loaded after ${SETTLE_TIMEOUT} ms`);
        return null;
    }

    // a window repopulated by sessions.restore: wait for the named tabs, then for quiet, and read
    // the window again - the list waitWindowLoaded saw is the transient state of the arrival
    async settleRestored(windowId, names) {
        this.trackWindow(windowId);

        const loaded = await this.waitWindowLoaded(windowId, names);
        const settled = await this.settled();
        const action = this.data.rows.findLast(row => row.kind === 'action');

        if (action && !action.timing) {
            action.timing = `settled ${settled.ms} ms`;
        }

        if (loaded === null) {
            return null;
        }

        return (await browser.tabs.query({windowId})).sort((a, b) => a.index - b.index);
    }

    async snapWindow(label, windowId) {
        const tabs = (await browser.tabs.query({windowId})).sort((a, b) => a.index - b.index);
        this.row(label, tabs.map(tab => this.cell(tab)));
    }

    bindFresh(tabs) {
        for (const tab of tabs) {
            const name = nameFromUrl(tab.url);
            name && this.bind(tab.id, name);
        }
    }

    bindAsOld(tabs) {
        for (const tab of tabs) {
            const name = nameFromUrl(tab.url);
            name && this.bind(tab.id, `old-${name}`);
        }
    }

    async reattach() {
        const names = this.data.scene;
        let best = null;

        for (const win of await browser.windows.getAll({windowTypes: ['normal']})) {
            const tabs = (await browser.tabs.query({windowId: win.id})).sort((a, b) => a.index - b.index);
            const found = tabs.filter(tab => names.includes(nameFromUrl(tab.url) ?? ''));

            if (!best || found.length > best.found.length) {
                best = {win, tabs, found};
            }
        }

        this.require(
            'scene window found after the restart',
            best !== null && best.found.length > 0,
            `looked for [${names.join(', ')}]`,
        );

        this.win = best.win.id;
        openedWindows.add(this.win);

        for (const tab of best.tabs) {
            const name = nameFromUrl(tab.url);

            if (name) {
                this.bind(tab.id, name);
                this.expected.set(tab.id, name);
            }
        }

        this.note(`reattached to the scene window, ${best.found.length} of ${names.length} tabs found by name`);
    }

    async activate(name, {settle = true} = {}) {
        await browser.tabs.update(this.id(name), {active: true});

        if (settle) {
            await this.settled();
        }
    }

    async group(names, properties, {settle = true} = {}) {
        const groupId = await browser.tabs.group({
            tabIds: this.ids(names),
            createProperties: {windowId: this.win},
        });

        this.square(groupId);

        if (properties) {
            await browser.tabGroups.update(groupId, properties);
        }

        if (settle) {
            await this.settled();
        }

        return groupId;
    }

    async joinGroup(names, groupId, {settle = true} = {}) {
        const joinedGroupId = await browser.tabs.group({tabIds: this.ids(names), groupId});

        if (settle) {
            await this.settled();
        }

        return joinedGroupId;
    }

    async ungroup(names, {settle = true} = {}) {
        await browser.tabs.ungroup(this.ids(names));

        if (settle) {
            await this.settled();
        }
    }

    async hide(names, {settle = true} = {}) {
        const hidden = await browser.tabs.hide(this.ids(names));

        if (settle) {
            await this.settled();
        }

        return hidden;
    }

    async show(names, {settle = true} = {}) {
        await browser.tabs.show(this.ids(names));

        if (settle) {
            await this.settled();
        }
    }

    tabUrl(name) {
        return sceneUrl(name, this.page);
    }

    createProperties(name, properties) {
        return {
            windowId: this.win,
            url: this.tabUrl(name),
            active: false,
            ...(properties.discarded ? {title: name} : {}),
            ...properties,
        };
    }

    remember(tab, name, properties) {
        this.bind(tab.id, name);
        this.createdByAction.add(tab.id);

        if (!properties.url) {
            this.expected.set(tab.id, name);
        }
    }

    async create(name, properties = {}) {
        const tab = await browser.tabs.create(this.createProperties(name, properties));

        this.remember(tab, name, properties);

        return tab;
    }

    async createMany(entries) {
        const created = await Promise.all(entries.map(({name, ...properties}) => {
            return browser.tabs.create(this.createProperties(name, properties)).then(tab => ({tab, name, properties}));
        }));

        for (const {tab, name, properties} of created) {
            this.remember(tab, name, properties);
        }

        return created.map(({tab}) => tab);
    }

    winTag(windowId) {
        return windowId === undefined || windowId === this.win ? '' : '  [other window]';
    }

    eventFormatters() {
        return {
            'tabs.onMoved': ([tabId, info]) => {
                return info.windowId === this.win ? `${this.known(tabId)}  ${info.fromIndex} → ${info.toIndex}` : null;
            },
            'tabs.onDetached': ([tabId, info]) => {
                return `${this.known(tabId)}  from index:${info.oldPosition}${this.winTag(info.oldWindowId)}`;
            },
            'tabs.onAttached': ([tabId, info]) => {
                return `${this.known(tabId)}  to index:${info.newPosition}${this.winTag(info.newWindowId)}`;
            },
            'tabs.onUpdated': ([tabId, changeInfo, tab], {updatedKeys}) => {
                if (tab.windowId !== this.win) {
                    return null;
                }

                const keys = Object.keys(changeInfo).filter(key => {
                    return updatedKeys ? updatedKeys.includes(key) : !NOISY_UPDATE_KEYS.includes(key);
                });

                if (!keys.length) {
                    this.data.dropped++;
                    return null;
                }

                const shown = keys.map(key => {
                    const value = changeInfo[key];

                    if (key === 'groupId') {
                        return `groupId: ${this.square(value) || value}`;
                    }

                    return `${key}: ${Object(value) === value ? JSON.stringify(value) : value}`;
                });

                return `${this.known(tabId)}  {${shown.join(', ')}}`;
            },
            'tabs.onCreated': ([tab]) => {
                if (tab.windowId !== this.win) {
                    return null;
                }

                return () => `${this.known(tab.id)}  index:${tab.index} group:${this.square(tab.groupId) || tab.groupId}`;
            },
            'tabs.onRemoved': ([tabId, info]) => {
                return info.windowId === this.win ? `${this.known(tabId)}  isWindowClosing:${info.isWindowClosing}` : null;
            },
            'tabs.onActivated': ([info]) => {
                if (info.windowId !== this.win) {
                    return null;
                }

                return `${this.known(info.tabId)}  previous:${info.previousTabId ? this.known(info.previousTabId) : '-'}`;
            },
            'tabGroups.': ([group]) => {
                if (group.windowId !== undefined && group.windowId !== this.win) {
                    return null;
                }

                return `${this.square(group.id)}  title:${JSON.stringify(group.title ?? '')} collapsed:${group.collapsed}`;
            },
        };
    }

    async finish() {
        for (const {target, handler} of this.internal) {
            try {
                target.removeListener(handler);
            } catch {}
        }

        this.internal = [];

        await super.finish();
    }

    async close() {
        await closeHarnessWindows();
        this.win = null;
    }
}
