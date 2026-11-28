import {SETTLE_TIMEOUT} from './constants.js';
import {until} from './test.js';
import {nameFromUrl, openedWindows} from './tabs.js';
import {OpenerTest} from './opener.js';

const ADDON_ORIGIN = browser.runtime.getURL('');
export const BLANK_URL = 'about:blank';

const byIndex = (a, b) => a.index - b.index;

// the domain class of the rounds about the tab strip and its windows (round-44, round-45): the windows of a test by
// their names, the events of the tabs and of the windows of the test
export class StripTest extends OpenerTest {
    constructor(options) {
        super(options);

        this.windowNames = new Map();
        this.watchesEveryWindow = false; // a test whose action opens a window: at its first events the window has no name yet
    }

    // an event of a window counts against the quiet window like an event of a tab
    onEvent(spec, args, updatedKeys) {
        if (spec.startsWith('windows.')) {
            this.bump();
        }

        super.onEvent(spec, args, updatedKeys);
    }

    // the lines a create leaves in the log: tabs.onCreated, the events that follow it, the resolve
    createLines(name, state, events = []) {
        const told = this.describeTab({active: false, pinned: false, mutedInfo: {muted: false}, discarded: false, url: BLANK_URL, status: 'complete', ...state});

        return [`tabs.onCreated  ${name}  ${told}`, ...events, `tabs.create resolved  ${name}  ${told}`];
    }

    isWatched(windowId) {
        return this.watchesEveryWindow || windowId === this.win || this.windowNames.has(windowId);
    }

    nameWindow(windowId, name) {
        this.windowNames.set(windowId, name);
        this.trackWindow(windowId);
    }

    // a window the action itself opened: the harness closes it when the test ends
    adoptWindow(windowId, name) {
        openedWindows.add(windowId);
        this.nameWindow(windowId, name);
    }

    windowName(windowId) {
        if (windowId === browser.windows.WINDOW_ID_NONE) {
            return 'none';
        }

        return windowId === this.win ? 'scene' : this.windowNames.get(windowId) ?? 'a window outside the test';
    }

    winTag(windowId) {
        return windowId === undefined || windowId === this.win ? '' : `  [${this.windowName(windowId)}]`;
    }

    // the page a tab is on, by the name of its tab: the address of a page of the add-on never reaches the report
    pageOf(url) {
        const name = nameFromUrl(url);

        return name === null ? url.replace(ADDON_ORIGIN, 'moz-extension://<harness>/') : `the page of ${name}`;
    }

    describeTab(tab) {
        return `index:${tab.index} active:${tab.active} pinned:${tab.pinned} mutedInfo:${JSON.stringify(tab.mutedInfo)} discarded:${tab.discarded} url:${this.pageOf(tab.url)} status:${tab.status}`;
    }

    describeTabs(tabs) {
        return tabs.toSorted(byIndex).map(tab => `${this.known(tab.id)}${tab.active ? '*' : ''} url:${this.pageOf(tab.url)} status:${tab.status}`).join(' | ') || 'none';
    }

    shown(key, value) {
        if (key === 'url') {
            return this.pageOf(value);
        }

        if (key === 'openerTabId') {
            return value === -1 ? 'none' : this.known(value);
        }

        return Object(value) === value ? JSON.stringify(value) : value;
    }

    // the events of the windows of the test; every line is built when the report is written: a tab the action created has
    // its name by then
    eventFormatters() {
        const ofTest = (windowId, text) => this.isWatched(windowId) ? text : null;

        return {
            ...super.eventFormatters(),
            'tabs.onCreated': ([tab]) => ofTest(tab.windowId, () => `${this.known(tab.id)}  ${this.describeTab(tab)}${this.winTag(tab.windowId)}`),
            'tabs.onMoved': ([tabId, info]) => ofTest(info.windowId, () => `${this.known(tabId)}  ${info.fromIndex} → ${info.toIndex}${this.winTag(info.windowId)}`),
            'tabs.onDetached': ([tabId, info]) => () => `${this.known(tabId)}  from index:${info.oldPosition}${this.winTag(info.oldWindowId)}`,
            'tabs.onAttached': ([tabId, info]) => () => `${this.known(tabId)}  to index:${info.newPosition}${this.winTag(info.newWindowId)}`,
            'tabs.onRemoved': ([tabId, info]) => ofTest(info.windowId, () => `${this.known(tabId)}  isWindowClosing:${info.isWindowClosing}${this.winTag(info.windowId)}`),
            'tabs.onActivated': ([info]) => ofTest(info.windowId, () => `${this.known(info.tabId)}  previous:${info.previousTabId ? this.known(info.previousTabId) : '-'}${this.winTag(info.windowId)}`),
            'tabs.onUpdated': ([tabId, changeInfo, tab], {updatedKeys}) => {
                const keys = Object.keys(changeInfo).filter(key => updatedKeys.includes(key));

                if (!this.isWatched(tab.windowId)) {
                    return null;
                }

                if (!keys.length) {
                    this.data.dropped++;
                    return null;
                }

                return () => `${this.known(tabId)}  {${keys.map(key => `${key}: ${this.shown(key, changeInfo[key])}`).join(', ')}}${this.winTag(tab.windowId)}`;
            },
            'windows.onCreated': ([win]) => () => `${this.windowName(win.id)}  type:${win.type} focused:${win.focused}`,
            'windows.onRemoved': ([windowId]) => () => this.windowName(windowId),
            'windows.onFocusChanged': ([windowId]) => () => this.windowName(windowId),
        };
    }

    // a tab of the scene: named and waited for like the tabs of t.scene, not marked as made by the action
    async addToScene(name, properties = {}) {
        const tab = await browser.tabs.create(this.createProperties(name, properties));

        this.bind(tab.id, name);
        this.expected.set(tab.id, name);

        return tab;
    }

    async requireScene(cells) {
        await this.settled();

        const actual = (await this.query()).map(tab => this.cell(tab));

        this.require('setup: the scene is the one the test needs', actual.join(' | ') === cells.join(' | '), `wanted [${cells.join(' | ')}], got [${actual.join(' | ')}]`);
    }

    // tabs.create of a tab the action makes; what the answer tells goes into the log at the moment it came
    async createLogged(name, properties) {
        const tab = await this.create(name, properties);

        this.record('tabs.create resolved', `${name}  ${this.describeTab(tab)}`);

        return tab;
    }

    // what the tabs tell once the browser is quiet, next to what their answers told
    async noteFresh(names) {
        for (const name of names) {
            this.note(`${name} once quiet: ${this.describeTab(await browser.tabs.get(this.id(name)))}`);
        }
    }

    async activeName() {
        const [tab] = await browser.tabs.query({windowId: this.win, active: true});

        return tab ? this.nameOf(tab) : 'none';
    }

    // tabs.remove with its resolve in the log, then the tab that is active. next - the tab the recorded fact gives the
    // focus to; removed - the order the tabs leave in
    async removeLogged(names, label, {snap = 'after', next, removed = names}) {
        await this.step(label, async () => {
            await browser.tabs.remove(this.ids(names));
            this.record('tabs.remove resolved', '');
        }, {snap});

        this.note(`${label}: the active tab is ${await this.activeName()}`);
        this.expect(`${next} takes the focus: tabs.onRemoved, its tabs.onActivated, then the resolve (BEHAVIOR-OPENER.md §18)`, this.sequence(), [
            ...removed.map(name => `tabs.onRemoved  ${name}  isWindowClosing:false`),
            `tabs.onActivated  ${next}  previous:-`,
            'tabs.remove resolved',
        ]);
    }

    // the window in focus right now, as windows.getLastFocused tells it
    async inFocus() {
        const win = await browser.windows.getLastFocused();

        return `${this.windowName(win.id)}${win.focused ? '' : ', which tells focused:false'}`;
    }

    // the window in focus once the focus has come to rest: no event of a tab or of a window for the quiet window, and
    // two readings in a row that tell the same
    async inFocusOnceQuiet() {
        let previous = null;

        const rested = await until(async () => {
            await this.settled();

            const current = await this.inFocus();
            const isSame = current === previous;

            previous = current;

            return isSame && current;
        });

        return rested || `the focus did not come to rest in ${SETTLE_TIMEOUT} ms, the last reading: ${previous}`;
    }

    async focus(windowId) {
        await browser.windows.update(windowId, {focused: true});

        const focused = await until(async () => {
            const last = await browser.windows.getLastFocused();

            return last.id === windowId && last.focused;
        });

        this.require(`setup: the window ${this.windowName(windowId)} took the focus`, Boolean(focused), `in focus: ${await this.inFocus()}`);
    }

    // a state row of the scene window and of every named window, a closed one as "closed"
    async snapAll(label) {
        await this.snap(`${label} (scene)`);

        for (const [windowId, name] of this.windowNames) {
            const isOpen = await browser.windows.get(windowId).then(() => true, () => false);

            if (isOpen) {
                await this.snapWindow(`${label} (${name})`, windowId);
            } else {
                this.row(`${label} (${name})`, ['closed']);
            }
        }
    }

    // the user closes the active tab c of the scene window, the test goes on at the answer. next - the tab the recorded
    // fact gives the focus to
    async userCloses(gesture, next) {
        this.act(`USER: ${gesture}`);
        await this.ask(`${gesture}. Then T.visualAnswer("done")`);
        await this.settled();
        await this.snap('after');
        this.note(`the active tab is ${await this.activeName()}`);
        this.expect(`${next} takes the focus (BEHAVIOR-OPENER.md §18)`, this.sequence(), ['tabs.onRemoved  c  isWindowClosing:false', `tabs.onActivated  ${next}  previous:-`]);
    }
}

// three windows that were in focus in another order than they were opened in: third is in focus, scene was before it,
// second before that
export async function threeWindows(t, thirdTabs = ['t1']) {
    await t.scene(['x']);

    const second = await t.buildWindow(['s1']);

    t.nameWindow(second, 'second');

    const third = await t.buildWindow(thirdTabs);

    t.nameWindow(third, 'third');

    await t.focus(t.win);
    await t.focus(third);
    await t.settled();

    return {second, third};
}
