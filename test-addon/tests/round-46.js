import {CLOSE_ANIMATION_AT_LEAST} from '../constants.js';
import {StripTest} from '../strip.js';
import {isFocusChange} from '../tabs.js';

export const note = `Round 46 - native groups: the events of their calls, the order of these events and the place of the
resolve. Recorded in BEHAVIOR-TABGROUPS.md §3, §17, §27-§37; every test asserts the lines of its log and its rows.
The windows.onFocusChanged lines are left out of an expectation: the browser tells the focus of a window in focus next
to a change of its active tab, on either side of the resolve.

(A) The calls of a group against their resolve, R46.01-R46.08: tabs.group of a new group (R46.01); tabs.ungroup with a
list that is not in the order of the strip, and of the first tab of a group (R46.02, R46.03); three groups left without
a tab by one call (R46.04); tabGroups.update of several properties at once (R46.05); tabGroups.move inside the window
(R46.06), to an index the browser may refuse (R46.07) and to another window (R46.08).

(B) tabs.group with a groupId while the window of the group is NOT the window in focus, R46.09: the add-on joins a tab
to a live group without createProperties, and the browser then takes the window in focus as the window of the call.

(C) A tab created with an opener that is in a group, R46.10 and R46.11; a tab born in a collapsed group, by
tabs.create (R46.12) and by a move from another window (R46.13).

(D) The last tabs of a group: moved to another window (R46.14), made a window of (R46.15), closed with the active tab
among them (R46.16, R46.17), closed together with a tab outside the group, and three whole groups closed by one call
(R46.18).

(E) A window that closes with a group in it, R46.19 and R46.20: where tabGroups.onRemoved with isWindowClosing stands
among tabs.onRemoved, windows.onRemoved and the resolve. The two tests differ by the order the test adds its two
listeners in, the one of tabGroups.onRemoved first or the one of windows.onRemoved first.

(F) tabs.group of a pinned tab (R46.21), of tabs of another group (R46.22), of a tab of another window (R46.23); the
active tab of a window that arrives in a window together with a tab of that window which changes its group (R46.24);
tabs.update that pins a tab and mutes or activates it by the same call (R46.25).

(G) MANUAL, R46.26-R46.28, last: the user closes the last tab of a group (R46.26); the user closes a tab of a group
and the other tab leaves the group while the closed one is still leaving the strip (R46.27); "Move Group to New
Window" for a group that holds the active tab (R46.28).

The line "<call> resolved" in a log stands where the promise of the call settled, "<call> rejected" where it was
refused, "<call> threw" for a refusal thrown at the call. A tab of another window than the scene carries the name of
its window in brackets, and so does a group. Do not touch the mouse or the keyboard while R46.01-R46.25 run: the
window in focus is a part of several scenes.

R46.16, R46.18, R46.19 and R46.20 close every tab of a group in one call, or its window: the browser keeps such a
group as a SAVED one (BEHAVIOR-TABGROUPS.md §26). After the round delete the saved groups whose names start with
"R46" by hand, in the "List all tabs" menu.`;

const WATCH = [
    'tabs.onCreated', 'tabs.onMoved', 'tabs.onUpdated', 'tabs.onRemoved', 'tabs.onActivated', 'tabs.onDetached', 'tabs.onAttached',
    'tabGroups.onCreated', 'tabGroups.onUpdated', 'tabGroups.onMoved', 'tabGroups.onRemoved',
    'windows.onCreated', 'windows.onRemoved', 'windows.onFocusChanged',
];
const KEYS = ['groupId', 'hidden', 'pinned', 'mutedInfo'];
// the tabs of the window R46.19 and R46.20 close, as they tell it
const CLOSED_TABS = ['w1', 'g1', 'g2'].map(name => `tabs.onRemoved  ${name}  isWindowClosing:true  [second]`);

// the domain class of the round: a tab tells its group by the square of the group, a group tells its color and, when it
// is gone, whether its window was closing
class GroupsTest extends StripTest {
    groupOf(groupId) {
        return this.square(groupId) || groupId;
    }

    shown(key, value) {
        return key === 'groupId' ? this.groupOf(value) : super.shown(key, value);
    }

    describeTab(tab) {
        return `index:${tab.index} group:${this.groupOf(tab.groupId)} active:${tab.active} hidden:${tab.hidden} pinned:${tab.pinned}`;
    }

    describeGroup(group) {
        return `${this.square(group.id)}  title:${JSON.stringify(group.title ?? '')} color:${group.color} collapsed:${group.collapsed}${this.winTag(group.windowId)}`;
    }

    eventFormatters() {
        return {
            ...super.eventFormatters(),
            'tabGroups.': ([group, info]) => {
                return this.isWatched(group.windowId) ? () => `${this.describeGroup(group)}${info ? ` isWindowClosing:${info.isWindowClosing}` : ''}` : null;
            },
        };
    }

    // the tabs of an answer, each with its index and its group
    describeAnswer(tabs) {
        return tabs.map(tab => `${this.known(tab.id)} index:${tab.index} group:${this.groupOf(tab.groupId)}${this.winTag(tab.windowId)}`).join(' | ') || 'no tab in the answer';
    }

    // a window of the test other than the scene one is the one the test needs
    async requireWindow(windowId, cells) {
        await this.settled();

        const tabs = await browser.tabs.query({windowId});
        const actual = tabs.sort((a, b) => a.index - b.index).map(tab => this.cell(tab));

        this.require(`setup: the window ${this.windowName(windowId)} is the one the test needs`, actual.join(' | ') === cells.join(' | '), `wanted [${cells.join(' | ')}], got [${actual.join(' | ')}]`);
    }

    // the groups of the windows of the test once the browser is quiet
    async noteGroups(label) {
        const groups = (await browser.tabGroups.query({})).filter(group => this.isWatched(group.windowId));

        this.note(`${label}: the groups are ${groups.map(group => this.describeGroup(group)).join(' | ') || 'none'}`);
    }
}

export const testClass = GroupsTest;

// the text of a refusal without the id the browser puts into it: an id never reaches the report
const refusalOf = error => error.message.replace(/\b(id|ID): \d+/g, '$1: <id>');

// a call with its outcome in the log at the moment it came; tell(answer) - what the answer tells. The answer comes back,
// null for a call that was refused
async function logged(t, name, run, tell = () => '') {
    let promise;

    try {
        promise = run();
    } catch (error) {
        t.record(`${name} threw`, refusalOf(error));

        return null;
    }

    try {
        const answer = await promise;

        t.record(`${name} resolved`, tell(answer));

        return answer;
    } catch (error) {
        t.record(`${name} rejected`, refusalOf(error));

        return null;
    }
}

const tellTabs = t => tabs => t.describeAnswer(tabs);
const tellGroup = t => group => t.describeGroup(group);
const tellGroupId = t => groupId => `the group ${t.groupOf(groupId)}`;

// a step of one call in the scene window: the log, the row, the groups
async function call(t, label, name, run, tell, snap = 'after') {
    const answer = await t.step(label, () => logged(t, name, run, tell), {snap});

    await t.noteGroups(snap);

    return answer;
}

// the same for a test of several windows: a row of every window
async function callAcross(t, label, name, run, tell, snap = 'after') {
    const answer = await t.step(label, () => logged(t, name, run, tell), {snap: false});

    await t.snapAll(snap);
    await t.noteGroups(snap);

    return answer;
}

// a recorded fact: the lines of the log since the last action, and its rows. The windows.onFocusChanged lines are left out:
// the browser tells the focus of a window in focus next to a change of its active tab, on either side of the resolve
function expectStep(t, fact, lines, rows = {}) {
    t.expect(fact, t.sequence().filter(line => !isFocusChange(line)), lines);

    for (const [label, cells] of Object.entries(rows)) {
        t.expectRow(label, cells);
    }
}

// a second window next to the scene, named "second"; inFocus - the window that has the focus when the test starts
async function sceneAndSecond(t, names, secondNames, inFocus = 'scene') {
    await t.scene(names);

    const second = await t.buildWindow(secondNames);

    t.nameWindow(second, 'second');
    await t.focus(inFocus === 'scene' ? t.win : second);

    return second;
}

// a group of tabs of the window "second", with the square the next group of the test gets
async function groupInSecond(t, second, names, title) {
    const groupId = await browser.tabs.group({tabIds: t.ids(names), createProperties: {windowId: second}});

    t.square(groupId);
    await browser.tabGroups.update(groupId, {title});
    await t.settled();

    return groupId;
}

async function pin(t, name) {
    await browser.tabs.update(t.id(name), {pinned: true});
    await t.settled();
}

// a tab the user closes stays in the strip while its close is animated (BEHAVIOR-REMOVE-TABS.md §4); the browser skips
// the animation under reduced motion and in a vertical strip, and the tab then leaves at once
async function noteCloseAnimation(t) {
    const vertical = await browser.browserSettings.verticalTabs?.get({});

    t.note(`the close of a tab is animated unless one of these is true - prefers-reduced-motion: ${matchMedia('(prefers-reduced-motion: reduce)').matches}; vertical tabs: ${vertical?.value ?? 'no such setting'}`);
}

export const tests = [

{
    id: 'R46.01',
    title: 'tabs.group of a new group: tabGroups.onCreated, the moves, the tabs that tell their group - and where the resolve stands among them',
    async run(t) {
        await t.scene(['gr1', 'x1', 'gr2', 'x2', 'gr3']);
        await t.requireScene(['gr1*', 'x1', 'gr2', 'x2', 'gr3']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.group({tabIds: [gr3, gr1, gr2]})  // a new group, the list is not in the order of the strip', 'tabs.group', () => {
            return browser.tabs.group({tabIds: t.ids(['gr3', 'gr1', 'gr2']), createProperties: {windowId: t.win}});
        }, tellGroupId(t));
        expectStep(t, 'the events of a new group come before the resolve (BEHAVIOR-TABGROUPS.md §3, §27)', [
            'tabGroups.onCreated  🟥  title:"" color:blue collapsed:false',
            'tabs.onMoved  gr1  0 → 4',
            'tabs.onMoved  gr2  1 → 4',
            'tabs.onUpdated  gr3  {groupId: 🟥}',
            'tabs.onUpdated  gr1  {groupId: 🟥}',
            'tabs.onUpdated  gr2  {groupId: 🟥}',
            'tabs.group resolved  the group 🟥',
        ], {after: ['x1', 'x2', '🟥 gr3', '🟥 gr1*', '🟥 gr2']});
    },
},

{
    id: 'R46.02',
    title: 'tabs.ungroup with a list that is NOT in the order of the strip, then of the FIRST tab of the group alone: where the tabs land, which of them move',
    async run(t) {
        await t.scene(['x', 'gr1', 'gr2', 'gr3', 'gr4', 'y']);
        await t.group(['gr1', 'gr2', 'gr3', 'gr4'], {title: 'G'});
        await t.requireScene(['x*', '🟥 gr1', '🟥 gr2', '🟥 gr3', '🟥 gr4', 'y']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.ungroup([gr4, gr2])  // gr4 stands after gr2 in the strip and before it in the list', 'tabs.ungroup', () => browser.tabs.ungroup(t.ids(['gr4', 'gr2'])));
        expectStep(t, 'the tabs leave in the order of the strip and go after the last tab of the group (BEHAVIOR-TABGROUPS.md §3)', [
            'tabs.onMoved  gr2  2 → 4',
            'tabs.onMoved  gr4  3 → 4',
            'tabs.onUpdated  gr2  {groupId: -1}',
            'tabs.onUpdated  gr4  {groupId: -1}',
            'tabs.ungroup resolved',
        ], {after: ['x*', '🟥 gr1', '🟥 gr3', 'gr2', 'gr4', 'y']});

        await call(t, 'tabs.ungroup([gr1])  // the first tab of the group that is left', 'tabs.ungroup', () => browser.tabs.ungroup([t.id('gr1')]), undefined, 'after 2');
        expectStep(t, 'the first tab of a group leaves it in place (BEHAVIOR-TABGROUPS.md §3)', [
            'tabs.onUpdated  gr1  {groupId: -1}',
            'tabs.ungroup resolved',
        ], {'after 2': ['x*', 'gr1', '🟥 gr3', 'gr2', 'gr4', 'y']});
    },
},

{
    id: 'R46.03',
    title: 'tabs.ungroup of the first tab of a group together with its last one, the last one first in the list',
    async run(t) {
        await t.scene(['x', 'gr1', 'gr2', 'gr3', 'y']);
        await t.group(['gr1', 'gr2', 'gr3'], {title: 'G'});
        await t.requireScene(['x*', '🟥 gr1', '🟥 gr2', '🟥 gr3', 'y']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.ungroup([gr3, gr1])  // the last tab of the group and its first one', 'tabs.ungroup', () => browser.tabs.ungroup(t.ids(['gr3', 'gr1'])));
        expectStep(t, 'with the first tab of the group among them the tabs stay before the group, in the order of the strip (BEHAVIOR-TABGROUPS.md §3)', [
            'tabs.onMoved  gr3  3 → 2',
            'tabs.onUpdated  gr1  {groupId: -1}',
            'tabs.onUpdated  gr3  {groupId: -1}',
            'tabs.ungroup resolved',
        ], {after: ['x*', 'gr1', 'gr3', '🟥 gr2', 'y']});
    },
},

{
    id: 'R46.04',
    title: 'one tabs.ungroup leaves THREE groups without a tab: the order of their tabGroups.onRemoved - the order the groups were made in, the order of the list, or the order of the strip',
    async run(t) {
        await t.scene(['x', 'a', 'b', 'c']);
        await t.group(['c'], {title: 'made first'});
        await t.group(['a'], {title: 'made second'});
        await t.group(['b'], {title: 'made third'});
        await t.requireScene(['x*', '🟩 a', '🟦 b', '🟥 c']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.ungroup([b, c, a])  // each is the only tab of its group', 'tabs.ungroup', () => browser.tabs.ungroup(t.ids(['b', 'c', 'a'])));
        expectStep(t, 'the groups tell that they are gone in the order they were made in, then the tabs in the order of the list (BEHAVIOR-TABGROUPS.md §27)', [
            'tabGroups.onRemoved  🟥  title:"made first" color:blue collapsed:false isWindowClosing:false',
            'tabGroups.onRemoved  🟩  title:"made second" color:purple collapsed:false isWindowClosing:false',
            'tabGroups.onRemoved  🟦  title:"made third" color:cyan collapsed:false isWindowClosing:false',
            'tabs.onUpdated  b  {groupId: -1}',
            'tabs.onUpdated  c  {groupId: -1}',
            'tabs.onUpdated  a  {groupId: -1}',
            'tabs.ungroup resolved',
        ], {after: ['x*', 'a', 'b', 'c']});
    },
},

{
    id: 'R46.05',
    title: 'tabGroups.update of several properties by one call: how many tabGroups.onUpdated come, in which order, what each of them carries, and where the resolve stands',
    async run(t) {
        await t.scene(['x', 'gr1', 'gr2']);

        const groupId = await t.group(['gr1', 'gr2']);

        await t.requireScene(['x*', '🟥 gr1', '🟥 gr2']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');
        await t.noteGroups('before');

        await call(t, 'tabGroups.update(🟥, {title: "T", color: "red", collapsed: true})', 'tabGroups.update', () => {
            return browser.tabGroups.update(groupId, {title: 'T', color: 'red', collapsed: true});
        }, tellGroup(t));
        expectStep(t, 'an event for every property that changes, in the order collapsed, color, title (BEHAVIOR-TABGROUPS.md §27)', [
            'tabGroups.onUpdated  🟥  title:"" color:blue collapsed:true',
            'tabGroups.onUpdated  🟥  title:"" color:red collapsed:true',
            'tabGroups.onUpdated  🟥  title:"T" color:red collapsed:true',
            'tabGroups.update resolved  🟥  title:"T" color:red collapsed:true',
        ], {});

        await call(t, 'tabGroups.update(🟥, {title: "T", color: "red", collapsed: true})  // the same call again', 'tabGroups.update', () => {
            return browser.tabGroups.update(groupId, {title: 'T', color: 'red', collapsed: true});
        }, tellGroup(t), 'after 2');
        expectStep(t, 'the same call again tells nothing (BEHAVIOR-TABGROUPS.md §27)', [
            'tabGroups.update resolved  🟥  title:"T" color:red collapsed:true',
        ], {});
        await call(t, 'tabGroups.update(🟥, {collapsed: false})', 'tabGroups.update', () => browser.tabGroups.update(groupId, {collapsed: false}), tellGroup(t), 'after 3');
        expectStep(t, 'one property, one event (BEHAVIOR-TABGROUPS.md §27)', [
            'tabGroups.onUpdated  🟥  title:"T" color:red collapsed:false',
            'tabGroups.update resolved  🟥  title:"T" color:red collapsed:false',
        ], {});
    },
},

{
    id: 'R46.06',
    title: 'tabGroups.move inside the window: to the end, to the start, to an index in the middle, to the index it stands at - where the group lands, the tabs.onMoved of its tabs and their order, tabGroups.onMoved, the resolve',
    async run(t) {
        await t.scene(['a', 'g1', 'g2', 'b', 'c']);

        const groupId = await t.group(['g1', 'g2'], {title: 'G'});
        const move = index => browser.tabGroups.move(groupId, {index});

        await t.requireScene(['a*', '🟥 g1', '🟥 g2', 'b', 'c']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabGroups.move(🟥, {index: -1})', 'tabGroups.move', () => move(-1), tellGroup(t));
        expectStep(t, 'towards the end the last tab of the group tells its move first (BEHAVIOR-TABGROUPS.md §28)', [
            'tabs.onMoved  g2  2 → 4',
            'tabs.onMoved  g1  1 → 3',
            'tabGroups.onMoved  🟥  title:"G" color:blue collapsed:false',
            'tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false',
        ], {after: ['a*', 'b', 'c', '🟥 g1', '🟥 g2']});
        await call(t, 'tabGroups.move(🟥, {index: 0})', 'tabGroups.move', () => move(0), tellGroup(t), 'after 2');
        expectStep(t, 'towards the start the first tab tells its move first (BEHAVIOR-TABGROUPS.md §28)', [
            'tabs.onMoved  g1  3 → 0',
            'tabs.onMoved  g2  4 → 1',
            'tabGroups.onMoved  🟥  title:"G" color:blue collapsed:false',
            'tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false',
        ], {'after 2': ['🟥 g1', '🟥 g2', 'a*', 'b', 'c']});
        await call(t, 'tabGroups.move(🟥, {index: 2})', 'tabGroups.move', () => move(2), tellGroup(t), 'after 3');
        expectStep(t, 'the index is the one the first tab of the group is asked to stand at (BEHAVIOR-TABGROUPS.md §28)', [
            'tabs.onMoved  g2  1 → 3',
            'tabs.onMoved  g1  0 → 2',
            'tabGroups.onMoved  🟥  title:"G" color:blue collapsed:false',
            'tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false',
        ], {'after 3': ['a*', 'b', '🟥 g1', '🟥 g2', 'c']});
        await call(t, 'tabGroups.move(🟥, {index: 2})  // the index the group stands at', 'tabGroups.move', () => move(2), tellGroup(t), 'after 4');
        expectStep(t, 'a move to the index the group stands at tells nothing (BEHAVIOR-TABGROUPS.md §28)', [
            'tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false',
        ], {'after 4': ['a*', 'b', '🟥 g1', '🟥 g2', 'c']});
    },
},

{
    id: 'R46.07',
    title: 'tabGroups.move to an index between the tabs of another group, among the pinned tabs, and past another group: what is refused and with which text',
    async run(t) {
        await t.scene(['p', 'g1', 'g2', 'a', 'h1', 'h2']);
        await pin(t, 'p');

        const groupId = await t.group(['g1', 'g2'], {title: 'G'});
        const move = index => browser.tabGroups.move(groupId, {index});

        await t.group(['h1', 'h2'], {title: 'H'});
        await t.requireScene(['p*(p)', '🟥 g1', '🟥 g2', 'a', '🟩 h1', '🟩 h2']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabGroups.move(🟥, {index: 3})  // with the group taken out, index 3 is between h1 and h2', 'tabGroups.move', () => move(3), tellGroup(t));
        expectStep(t, 'an index between the tabs of another group is refused (BEHAVIOR-TABGROUPS.md §28)', [
            'tabGroups.move rejected  Cannot move the group to an index that is in the middle of another group.',
        ], {after: ['p*(p)', '🟥 g1', '🟥 g2', 'a', '🟩 h1', '🟩 h2']});
        await call(t, 'tabGroups.move(🟥, {index: 0})  // the index of the pinned tab', 'tabGroups.move', () => move(0), tellGroup(t), 'after 2');
        expectStep(t, 'an index among the pinned tabs is refused (BEHAVIOR-TABGROUPS.md §28)', [
            'tabGroups.move rejected  Cannot move the group to an index that is in the middle of pinned tabs.',
        ], {'after 2': ['p*(p)', '🟥 g1', '🟥 g2', 'a', '🟩 h1', '🟩 h2']});
        await call(t, 'tabGroups.move(🟥, {index: 4})  // past the other group', 'tabGroups.move', () => move(4), tellGroup(t), 'after 3');
        expectStep(t, 'a group steps over another group as a whole (BEHAVIOR-TABGROUPS.md §28)', [
            'tabs.onMoved  g2  2 → 5',
            'tabs.onMoved  g1  1 → 4',
            'tabGroups.onMoved  🟥  title:"G" color:blue collapsed:false',
            'tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false',
        ], {'after 3': ['p*(p)', 'a', '🟩 h1', '🟩 h2', '🟥 g1', '🟥 g2']});
    },
},

{
    id: 'R46.08',
    title: 'tabGroups.move to ANOTHER window: the events of the tabs and of the group in both windows, the id of the group on the other side, the resolve',
    async run(t) {
        const second = await sceneAndSecond(t, ['a', 'g1', 'g2', 'b'], ['s1', 's2']);
        const groupId = await t.group(['g1', 'g2'], {title: 'G'});

        await t.requireScene(['a*', '🟥 g1', '🟥 g2', 'b']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');

        const moved = await callAcross(t, 'tabGroups.move(🟥, {windowId: second, index: 1})  // the scene window is in focus, the active tab is not in the group', 'tabGroups.move', () => {
            return browser.tabGroups.move(groupId, {windowId: second, index: 1});
        }, tellGroup(t));

        expectStep(t, 'the group goes to another window with its tabs, which tell it once more there (BEHAVIOR-TABGROUPS.md §28)', [
            'tabs.onDetached  g1  from index:1',
            'tabs.onAttached  g1  to index:1  [second]',
            'tabs.onDetached  g2  from index:1',
            'tabs.onAttached  g2  to index:2  [second]',
            'tabGroups.onMoved  🟥  title:"G" color:blue collapsed:false  [second]',
            'tabs.onUpdated  g1  {groupId: 🟥}  [second]',
            'tabs.onUpdated  g2  {groupId: 🟥}  [second]',
            'tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false  [second]',
        ], {'after (scene)': ['a*', 'b'], 'after (second)': ['s1*', '🟥 g1', '🟥 g2', 's2']});
        t.expect('the group keeps its id, and the window in focus stays in focus (BEHAVIOR-TABGROUPS.md §28)', [moved?.id === groupId, await t.inFocusOnceQuiet()], [true, 'scene']);
    },
},

{
    id: 'R46.09',
    title: 'tabs.group with a groupId while the window of the group is NOT in focus: where a tab that stands right before the group lands - without createProperties, as the add-on calls it, and with the window named',
    async run(t) {
        const second = await sceneAndSecond(t, ['k', 'x', 'gr1', 'gr2', 'y'], ['s1'], 'second');
        const groupId = await t.group(['gr1', 'gr2'], {title: 'G'});

        await t.focus(second);
        await t.requireScene(['k*', 'x', '🟥 gr1', '🟥 gr2', 'y']);

        const inFocus = await t.inFocusOnceQuiet();

        t.require('setup: the other window is in focus when the calls are made', inFocus === 'second', `in focus: ${inFocus}`);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.group({tabIds: [x], groupId: 🟥})  // no createProperties; x stands right before the group, another window is in focus', 'tabs.group', () => {
            return browser.tabs.group({tabIds: [t.id('x')], groupId});
        }, tellGroupId(t));
        expectStep(t, 'without createProperties the window in focus is the window of the call: the tab goes to the end of the group (BEHAVIOR-TABGROUPS.md §29)', [
            'tabs.onMoved  x  1 → 3',
            'tabs.onUpdated  x  {groupId: 🟥}',
            'tabs.group resolved  the group 🟥',
        ], {after: ['k*', '🟥 gr1', '🟥 gr2', '🟥 x', 'y']});

        await call(t, 'tabs.group({tabIds: [k], groupId: 🟥, createProperties: {windowId: scene}})  // the window of the group named; k stands right before the group', 'tabs.group', () => {
            return browser.tabs.group({tabIds: [t.id('k')], groupId, createProperties: {windowId: t.win}});
        }, tellGroupId(t), 'after 2');
        expectStep(t, 'with the window of the group named the tab joins in place (BEHAVIOR-TABGROUPS.md §29)', [
            'tabs.onUpdated  k  {groupId: 🟥}',
            'tabs.group resolved  the group 🟥',
        ], {'after 2': ['🟥 k*', '🟥 gr1', '🟥 gr2', '🟥 x', 'y']});
    },
},

{
    id: 'R46.10',
    title: 'tabs.create with an INDEX and an opener that is in a group: does the tab land at the index and take the group of the tab that held it (BEHAVIOR-TABGROUPS.md §7), or go into the group of its opener',
    async run(t) {
        await t.scene(['x', 'p', 'g2', 'y', 'h1', 'h2', 'z']);
        await t.group(['p', 'g2'], {title: 'P'});
        await t.group(['h1', 'h2'], {title: 'H'});
        await t.requireScene(['x*', '🟥 p', '🟥 g2', 'y', '🟩 h1', '🟩 h2', 'z']);

        const indexOf = async name => (await browser.tabs.get(t.id(name))).index;
        const opener = {openerTabId: t.id('p')};

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await t.step('tabs.create(c1, {openerTabId: p, index: <the index of z>})  // z is in no group, far from the group of p', async () => {
            await t.createLogged('c1', {...opener, index: await indexOf('z')});
        });
        expectStep(t, 'an index held by a tab of no group: the tab is born at the end of the group of its opener (BEHAVIOR-TABGROUPS.md §30)', [
            'tabs.onCreated  c1  index:3 group:🟥 active:false hidden:false pinned:false',
            'tabs.create resolved  c1  index:3 group:🟥 active:false hidden:false pinned:false',
        ], {after: ['x*', '🟥 p', '🟥 g2', '🟥 ➕c1→p', 'y', '🟩 h1', '🟩 h2', 'z']});

        await t.step('tabs.create(c2, {openerTabId: p, index: <the index of h2>})  // h2 is the second tab of ANOTHER group', async () => {
            await t.createLogged('c2', {...opener, index: await indexOf('h2')});
        }, {snap: 'after 2'});
        expectStep(t, 'an index held by a tab of another group: the group of the opener wins (BEHAVIOR-TABGROUPS.md §30)', [
            'tabs.onCreated  c2  index:4 group:🟥 active:false hidden:false pinned:false',
            'tabs.create resolved  c2  index:4 group:🟥 active:false hidden:false pinned:false',
        ], {'after 2': ['x*', '🟥 p', '🟥 g2', '🟥 ➕c1→p', '🟥 ➕c2→p', 'y', '🟩 h1', '🟩 h2', 'z']});

        await t.step('tabs.create(c3, {openerTabId: p, index: <the index of p>})  // p is the first tab of its own group', async () => {
            await t.createLogged('c3', {...opener, index: await indexOf('p')});
        }, {snap: 'after 3'});
        expectStep(t, 'the index of the first tab of the group of the opener: the tab is born in the group there (BEHAVIOR-TABGROUPS.md §30)', [
            'tabs.onCreated  c3  index:1 group:🟥 active:false hidden:false pinned:false',
            'tabs.create resolved  c3  index:1 group:🟥 active:false hidden:false pinned:false',
        ], {'after 3': ['x*', '🟥 ➕c3→p', '🟥 p', '🟥 g2', '🟥 ➕c1→p', '🟥 ➕c2→p', 'y', '🟩 h1', '🟩 h2', 'z']});
        await t.noteGroups('after 3');
    },
},

{
    id: 'R46.11',
    title: 'tabs.create WITHOUT an index and with an opener that is in a group, under relatedAfterCurrent and under atEnd: where the tab lands and whether it is in the group of its opener',
    async run(t) {
        await t.scene(['x', 'p', 'g2', 'y']);
        await t.group(['p', 'g2'], {title: 'P'});
        await t.requireScene(['x*', '🟥 p', '🟥 g2', 'y']);

        const opener = {openerTabId: t.id('p')};

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        t.note(`newTabPosition.set(relatedAfterCurrent) → ${JSON.stringify(await t.setting('newTabPosition', 'relatedAfterCurrent'))}`);
        await t.step('tabs.create(c1, {openerTabId: p})  // relatedAfterCurrent; p is not the active tab', () => t.createLogged('c1', opener));
        expectStep(t, 'under relatedAfterCurrent the tab is born right after its opener, in its group (BEHAVIOR-TABGROUPS.md §30)', [
            'tabs.onCreated  c1  index:2 group:🟥 active:false hidden:false pinned:false',
            'tabs.create resolved  c1  index:2 group:🟥 active:false hidden:false pinned:false',
        ], {after: ['x*', '🟥 p', '🟥 ➕c1→p', '🟥 g2', 'y']});
        await t.step('tabs.create(c2, {openerTabId: p})  // the second tab of the same opener', () => t.createLogged('c2', opener), {snap: 'after 2'});
        expectStep(t, 'the next tab of the same opener is born right after the first (BEHAVIOR-TABGROUPS.md §30)', [
            'tabs.onCreated  c2  index:3 group:🟥 active:false hidden:false pinned:false',
            'tabs.create resolved  c2  index:3 group:🟥 active:false hidden:false pinned:false',
        ], {'after 2': ['x*', '🟥 p', '🟥 ➕c1→p', '🟥 ➕c2→p', '🟥 g2', 'y']});

        t.note(`newTabPosition.set(atEnd) → ${JSON.stringify(await t.setting('newTabPosition', 'atEnd'))}`);
        await t.step('tabs.create(c3, {openerTabId: p})  // atEnd', () => t.createLogged('c3', opener), {snap: 'after 3'});
        expectStep(t, 'under atEnd the tab is born at the end of the group of its opener (BEHAVIOR-TABGROUPS.md §30)', [
            'tabs.onCreated  c3  index:5 group:🟥 active:false hidden:false pinned:false',
            'tabs.create resolved  c3  index:5 group:🟥 active:false hidden:false pinned:false',
        ], {'after 3': ['x*', '🟥 p', '🟥 ➕c1→p', '🟥 ➕c2→p', '🟥 g2', '🟥 ➕c3→p', 'y']});
        await t.noteGroups('after 3');
    },
},

{
    id: 'R46.12',
    title: 'tabs.create at an index inside a COLLAPSED group: is the tab born in the group, does the group expand, which events tell it and where the resolve stands',
    async run(t) {
        await t.scene(['x', 'gr1', 'gr2', 'y']);

        const groupId = await t.group(['gr1', 'gr2'], {title: 'G'});

        await browser.tabGroups.update(groupId, {collapsed: true});
        await t.requireScene(['x*', '🟥 gr1', '🟥 gr2', 'y']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');
        await t.noteGroups('before');

        await t.step('tabs.create(n1, {index: 2})  // that index holds gr2, the second tab of the collapsed group', () => t.createLogged('n1', {index: 2}));
        await t.noteGroups('after');
        expectStep(t, 'the collapsed group expands, and tells that before the tab is born in it (BEHAVIOR-TABGROUPS.md §31)', [
            'tabGroups.onUpdated  🟥  title:"G" color:blue collapsed:false',
            'tabs.onCreated  n1  index:2 group:🟥 active:false hidden:false pinned:false',
            'tabs.create resolved  n1  index:2 group:🟥 active:false hidden:false pinned:false',
        ], {after: ['x*', '🟥 gr1', '🟥 ➕n1', '🟥 gr2', 'y']});
    },
},

{
    id: 'R46.13',
    title: 'tabs.move of a tab of ANOTHER window to an index inside a COLLAPSED group: does it join, does the group expand, which events',
    async run(t) {
        const second = await sceneAndSecond(t, ['x', 'gr1', 'gr2', 'y'], ['s1', 'm']);
        const groupId = await t.group(['gr1', 'gr2'], {title: 'G'});

        await browser.tabGroups.update(groupId, {collapsed: true});
        await t.requireScene(['x*', '🟥 gr1', '🟥 gr2', 'y']);
        t.note(`the other window is ${t.windowName(second)}`);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');
        await t.noteGroups('before');

        await callAcross(t, 'tabs.move(m, {windowId: scene, index: 2})  // that index holds gr2, the second tab of the collapsed group', 'tabs.move', () => {
            return browser.tabs.move(t.id('m'), {windowId: t.win, index: 2});
        }, tellTabs(t));
        expectStep(t, 'the collapsed group expands, and tells that before the tab leaves its window (BEHAVIOR-TABGROUPS.md §31)', [
            'tabGroups.onUpdated  🟥  title:"G" color:blue collapsed:false',
            'tabs.onDetached  m  from index:1  [second]',
            'tabs.onAttached  m  to index:2',
            'tabs.move resolved  m index:2 group:🟥',
        ], {'after (scene)': ['x*', '🟥 gr1', '🟥 m', '🟥 gr2', 'y'], 'after (second)': ['s1*']});
    },
},

{
    id: 'R46.14',
    title: 'tabs.move takes EVERY tab of a group to another window: do they arrive in a group, is tabGroups.onRemoved told, and where among tabs.onDetached, tabs.onAttached and the resolve',
    async run(t) {
        const second = await sceneAndSecond(t, ['a', 'g1', 'g2', 'b'], ['s1']);

        await t.group(['g1', 'g2'], {title: 'G'});
        await t.requireScene(['a*', '🟥 g1', '🟥 g2', 'b']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');

        await callAcross(t, 'tabs.move([g1, g2], {windowId: second, index: -1})  // the whole group; the active tab of the scene window is not in it', 'tabs.move', () => {
            return browser.tabs.move(t.ids(['g1', 'g2']), {windowId: second, index: -1});
        }, tellTabs(t));
        expectStep(t, 'the group is gone once its last tab has arrived, before the resolve (BEHAVIOR-TABGROUPS.md §32)', [
            'tabs.onDetached  g1  from index:1',
            'tabs.onAttached  g1  to index:1  [second]',
            'tabs.onDetached  g2  from index:1',
            'tabs.onAttached  g2  to index:2  [second]',
            'tabGroups.onRemoved  🟥  title:"G" color:blue collapsed:false isWindowClosing:false',
            'tabs.move resolved  g1 index:1 group:-1  [second] | g2 index:2 group:-1  [second]',
        ], {'after (scene)': ['a*', 'b'], 'after (second)': ['s1*', 'g1', 'g2']});
    },
},

{
    id: 'R46.15',
    title: 'windows.create({tabId}) with the ONLY tab of a group: the events of the new window and the tabGroups.onRemoved among them',
    async run(t) {
        await t.scene(['a', 'g1', 'b']);
        await t.group(['g1'], {title: 'G'});
        await t.requireScene(['a*', '🟥 g1', 'b']);
        await t.focus(t.win);

        t.watchesEveryWindow = true;
        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');
        t.row('before (born)', ['not created yet']);

        await t.step('windows.create({tabId: g1})  // g1 is the only tab of its group and not the active tab', async () => {
            const win = await logged(t, 'windows.create', () => browser.windows.create({tabId: t.id('g1')}), born => `type:${born.type} focused:${born.focused} tabs: ${t.describeAnswer(born.tabs ?? [])}`);

            if (win) {
                t.adoptWindow(win.id, 'born');
            }
        }, {snap: false});

        const told = t.sequence();

        await t.snapAll('after');
        await t.noteGroups('after');
        // the answer names the new window before the test has a name for it: its line is compared by its start
        t.expect('the group is gone right before the tabs.onActivated of the moved tab, the windows.onFocusChanged lines aside (BEHAVIOR-TABGROUPS.md §32)', told.filter(line => !isFocusChange(line)).map(line => line.replace(/^(windows\.create resolved).*$/, '$1')), [
            'tabs.onDetached  g1  from index:1',
            'tabs.onAttached  g1  to index:0  [born]',
            'windows.onCreated  born  type:normal focused:false',
            'tabGroups.onRemoved  🟥  title:"G" color:blue collapsed:false isWindowClosing:false',
            'tabs.onActivated  g1  previous:g1  [born]',
            'windows.create resolved',
        ]);
        t.expect('the new window took the focus before that (BEHAVIOR-TABGROUPS.md §32)', told.filter(line => isFocusChange(line) || line.startsWith('tabGroups.onRemoved')).map(line => line.split('  ').slice(0, 2).join('  ')).slice(-3), [
            'windows.onFocusChanged  none',
            'windows.onFocusChanged  born',
            'tabGroups.onRemoved  🟥',
        ]);
        t.expectRow('after (scene)', ['a*', 'b']);
        t.expectRow('after (born)', ['g1*']);
    },
},

{
    id: 'R46.16',
    title: 'tabs.remove of every tab of a group, the ACTIVE tab among them: the order of tabs.onRemoved, tabs.onActivated, tabGroups.onRemoved and the resolve',
    async run(t) {
        await t.scene(['keep', 'gr1', 'gr2', 'x']);
        await t.group(['gr1', 'gr2'], {title: 'R46.16'});
        await t.activate('gr1');
        await t.requireScene(['keep', '🟥 gr1*', '🟥 gr2', 'x']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.remove([gr1, gr2])  // the whole group, gr1 is the active tab', 'tabs.remove', () => browser.tabs.remove(t.ids(['gr1', 'gr2'])));
        expectStep(t, 'the active tab closes last, the next one is told, then the group is gone (BEHAVIOR-TABGROUPS.md §33)', [
            'tabs.onRemoved  gr2  isWindowClosing:false',
            'tabs.onRemoved  gr1  isWindowClosing:false',
            'tabs.onActivated  x  previous:-',
            'tabGroups.onRemoved  🟥  title:"R46.16" color:blue collapsed:false isWindowClosing:false',
            'tabs.remove resolved',
        ], {after: ['keep', 'x*']});
    },
},

{
    id: 'R46.17',
    title: 'tabs.remove of the ONLY tab of a group, which is the active tab: one tab, so the call takes another way through the browser than a list does',
    async run(t) {
        await t.scene(['keep', 'gr1', 'x']);
        await t.group(['gr1'], {title: 'R46.17'});
        await t.activate('gr1');
        await t.requireScene(['keep', '🟥 gr1*', 'x']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.remove(gr1)  // the only tab of its group, the active tab', 'tabs.remove', () => browser.tabs.remove(t.id('gr1')));
        expectStep(t, 'the only tab of a group closes like a whole group (BEHAVIOR-TABGROUPS.md §33)', [
            'tabs.onRemoved  gr1  isWindowClosing:false',
            'tabs.onActivated  x  previous:-',
            'tabGroups.onRemoved  🟥  title:"R46.17" color:blue collapsed:false isWindowClosing:false',
            'tabs.remove resolved',
        ], {after: ['keep', 'x*']});
    },
},

{
    id: 'R46.18',
    title: 'tabs.remove of every tab of a group together with a tab outside it, then of three whole groups by one call: the order of the tabs.onRemoved and the place and the order of the tabGroups.onRemoved',
    async run(t) {
        await t.scene(['keep', 'a1', 'a2', 'o1', 'd1', 'b1', 'c1', 'z']);
        await t.group(['a1', 'a2'], {title: 'R46.18 A'});
        await t.group(['b1'], {title: 'R46.18 B'});
        await t.group(['c1'], {title: 'R46.18 C'});
        await t.group(['d1'], {title: 'R46.18 D'});
        await t.requireScene(['keep*', '🟥 a1', '🟥 a2', 'o1', '🟨 d1', '🟩 b1', '🟦 c1', 'z']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.remove([a2, o1, a1])  // the whole group 🟥 and o1, a tab outside it that stands after it', 'tabs.remove', () => browser.tabs.remove(t.ids(['a2', 'o1', 'a1'])));
        expectStep(t, 'the tab outside the group closes first, then the tabs of the group in the order of the strip (BEHAVIOR-TABGROUPS.md §33)', [
            'tabs.onRemoved  o1  isWindowClosing:false',
            'tabs.onRemoved  a1  isWindowClosing:false',
            'tabs.onRemoved  a2  isWindowClosing:false',
            'tabGroups.onRemoved  🟥  title:"R46.18 A" color:blue collapsed:false isWindowClosing:false',
            'tabs.remove resolved',
        ], {after: ['keep*', '🟨 d1', '🟩 b1', '🟦 c1', 'z']});

        await call(t, 'tabs.remove([c1, d1, b1])  // three whole groups of one tab each', 'tabs.remove', () => browser.tabs.remove(t.ids(['c1', 'd1', 'b1'])), undefined, 'after 2');
        expectStep(t, 'whole groups close in the order of the list and tell that they are gone in the order they were made in (BEHAVIOR-TABGROUPS.md §33)', [
            'tabs.onRemoved  c1  isWindowClosing:false',
            'tabs.onRemoved  d1  isWindowClosing:false',
            'tabs.onRemoved  b1  isWindowClosing:false',
            'tabGroups.onRemoved  🟩  title:"R46.18 B" color:purple collapsed:false isWindowClosing:false',
            'tabGroups.onRemoved  🟦  title:"R46.18 C" color:cyan collapsed:false isWindowClosing:false',
            'tabGroups.onRemoved  🟨  title:"R46.18 D" color:orange collapsed:false isWindowClosing:false',
            'tabs.remove resolved',
        ], {'after 2': ['keep*', 'z']});
    },
},

{
    id: 'R46.19',
    title: 'windows.remove of a window with a group in it: where tabGroups.onRemoved with isWindowClosing stands among tabs.onRemoved, windows.onRemoved and the resolve - the listener of tabGroups.onRemoved is added BEFORE the one of windows.onRemoved',
    async run(t) {
        const second = await sceneAndSecond(t, ['keep'], ['w1', 'g1', 'g2']);

        await groupInSecond(t, second, ['g1', 'g2'], 'R46.19');
        await t.requireWindow(second, ['w1*', '🟥 g1', '🟥 g2']);

        // the lines of the log come from the listeners of t.watch, added in the order of WATCH: tabGroups.onRemoved first
        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');

        await callAcross(t, 'windows.remove(second)  // not the window in focus; a group of two tabs and a tab outside it', 'windows.remove', () => browser.windows.remove(second));
        expectStep(t, 'the listener of tabGroups.onRemoved was added first: the group is told before the window (BEHAVIOR-TABGROUPS.md §34)', [
            ...CLOSED_TABS,
            'tabGroups.onRemoved  🟥  title:"R46.19" color:blue collapsed:false  [second] isWindowClosing:true',
            'windows.onRemoved  second',
            'windows.remove resolved',
        ], {'after (scene)': ['keep*'], 'after (second)': ['closed']});
    },
},

{
    id: 'R46.20',
    title: 'the same windows.remove, the listener of windows.onRemoved is added BEFORE the one of tabGroups.onRemoved: does the order of the two events follow the order the add-on subscribed in',
    async run(t) {
        const second = await sceneAndSecond(t, ['keep'], ['w1', 'g1', 'g2']);

        await groupInSecond(t, second, ['g1', 'g2'], 'R46.20');
        await t.requireWindow(second, ['w1*', '🟥 g1', '🟥 g2']);

        t.watch(['windows.onRemoved', ...WATCH.filter(spec => spec !== 'windows.onRemoved')], {updatedKeys: KEYS});
        await t.snapAll('before');

        await callAcross(t, 'windows.remove(second)  // the same scene as R46.19', 'windows.remove', () => browser.windows.remove(second));
        expectStep(t, 'the listener of windows.onRemoved was added first: the window is told before the group (BEHAVIOR-TABGROUPS.md §34)', [
            ...CLOSED_TABS,
            'windows.onRemoved  second',
            'tabGroups.onRemoved  🟥  title:"R46.20" color:blue collapsed:false  [second] isWindowClosing:true',
            'windows.remove resolved',
        ], {'after (scene)': ['keep*'], 'after (second)': ['closed']});
    },
},

{
    id: 'R46.21',
    title: 'tabs.group of a PINNED tab with a tab that is not pinned: is the tab unpinned, where does it land, which events and in which order',
    async run(t) {
        await t.scene(['p', 'a', 'b']);
        await pin(t, 'p');
        await t.requireScene(['p*(p)', 'a', 'b']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        await call(t, 'tabs.group({tabIds: [p, a]})  // p is pinned', 'tabs.group', () => {
            return browser.tabs.group({tabIds: t.ids(['p', 'a']), createProperties: {windowId: t.win}});
        }, tellGroupId(t));
        expectStep(t, 'the pinned tab is unpinned and grouped (BEHAVIOR-TABGROUPS.md §35)', [
            'tabGroups.onCreated  🟥  title:"" color:blue collapsed:false',
            'tabs.onUpdated  p  {pinned: false}',
            'tabs.onUpdated  p  {groupId: 🟥}',
            'tabs.onUpdated  a  {groupId: 🟥}',
            'tabs.group resolved  the group 🟥',
        ], {after: ['🟥 p*', '🟥 a', 'b']});
    },
},

{
    id: 'R46.22',
    title: 'tabs.group of tabs that ARE in a group: a tab of a group and a tab outside it into a new group, a tab of one group into another, the last tab of a group into a new one',
    async run(t) {
        await t.scene(['x', 'a1', 'a2', 'a3', 'y']);
        await t.group(['a1', 'a2', 'a3'], {title: 'A'});
        await t.requireScene(['x*', '🟥 a1', '🟥 a2', '🟥 a3', 'y']);
        // the second call names no window: the window of the call is the one in focus (R46.09)
        await t.focus(t.win);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        const secondId = await call(t, 'tabs.group({tabIds: [a2, y]})  // a2 is the middle tab of 🟥, y is in no group', 'tabs.group', () => {
            return browser.tabs.group({tabIds: t.ids(['a2', 'y']), createProperties: {windowId: t.win}});
        }, tellGroupId(t));

        expectStep(t, 'the new group is made right after the group its first tab was in the middle of (BEHAVIOR-TABGROUPS.md §35)', [
            'tabGroups.onCreated  🟩  title:"" color:purple collapsed:false',
            'tabs.onMoved  a2  2 → 3',
            'tabs.onUpdated  a2  {groupId: 🟩}',
            'tabs.onUpdated  y  {groupId: 🟩}',
            'tabs.group resolved  the group 🟩',
        ], {after: ['x*', '🟥 a1', '🟥 a3', '🟩 a2', '🟩 y']});
        t.require('the call made a group for the next step to join', secondId !== null, 'tabs.group was refused');

        await call(t, 'tabs.group({tabIds: [a1], groupId: <the new group>})  // a tab of 🟥 joins the other group', 'tabs.group', () => {
            return browser.tabs.group({tabIds: [t.id('a1')], groupId: secondId});
        }, tellGroupId(t), 'after 2');
        expectStep(t, 'a tab of a group joins another group and tells the new one alone (BEHAVIOR-TABGROUPS.md §35)', [
            'tabs.onMoved  a1  1 → 2',
            'tabs.onUpdated  a1  {groupId: 🟩}',
            'tabs.group resolved  the group 🟩',
        ], {'after 2': ['x*', '🟥 a3', '🟩 a1', '🟩 a2', '🟩 y']});

        await call(t, 'tabs.group({tabIds: [a3]})  // the last tab of 🟥 into a new group', 'tabs.group', () => {
            return browser.tabs.group({tabIds: [t.id('a3')], createProperties: {windowId: t.win}});
        }, tellGroupId(t), 'after 3');
        expectStep(t, 'the group left without a tab is gone after the new one is made and before the tab tells it (BEHAVIOR-TABGROUPS.md §35)', [
            'tabGroups.onCreated  🟦  title:"" color:cyan collapsed:false',
            'tabGroups.onRemoved  🟥  title:"A" color:blue collapsed:false isWindowClosing:false',
            'tabs.onUpdated  a3  {groupId: 🟦}',
            'tabs.group resolved  the group 🟦',
        ], {'after 3': ['x*', '🟦 a3', '🟩 a1', '🟩 a2', '🟩 y']});
    },
},

{
    id: 'R46.23',
    title: 'tabs.group with a tab of ANOTHER window: a new group of a tab of the scene window and a tab of another one, then a tab of the other window joins it',
    async run(t) {
        const second = await sceneAndSecond(t, ['a', 'b'], ['s1', 'm', 'n']);

        await t.requireScene(['a*', 'b']);
        t.note(`the other window is ${t.windowName(second)}`);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');

        const groupId = await callAcross(t, 'tabs.group({tabIds: [b, m], createProperties: {windowId: scene}})  // m is a tab of the other window', 'tabs.group', () => {
            return browser.tabs.group({tabIds: t.ids(['b', 'm']), createProperties: {windowId: t.win}});
        }, tellGroupId(t));

        expectStep(t, 'a tab of another window comes to the end of the strip, then the tabs tell the new group (BEHAVIOR-TABGROUPS.md §35)', [
            'tabGroups.onCreated  🟥  title:"" color:blue collapsed:false',
            'tabs.onDetached  m  from index:1  [second]',
            'tabs.onAttached  m  to index:2',
            'tabs.onUpdated  b  {groupId: 🟥}',
            'tabs.onUpdated  m  {groupId: 🟥}',
            'tabs.group resolved  the group 🟥',
        ], {'after (scene)': ['a*', '🟥 b', '🟥 m'], 'after (second)': ['s1*', 'n']});
        t.require('the call made a group for the next step to join', groupId !== null, 'tabs.group was refused');

        await callAcross(t, 'tabs.group({tabIds: [n], groupId: 🟥})  // n is a tab of the other window, the scene window is in focus', 'tabs.group', () => {
            return browser.tabs.group({tabIds: [t.id('n')], groupId});
        }, tellGroupId(t), 'after 2');
        expectStep(t, 'a tab of another window joins a group the same way (BEHAVIOR-TABGROUPS.md §35)', [
            'tabs.onDetached  n  from index:1  [second]',
            'tabs.onAttached  n  to index:3',
            'tabs.onUpdated  n  {groupId: 🟥}',
            'tabs.group resolved  the group 🟥',
        ], {'after 2 (scene)': ['a*', '🟥 b', '🟥 m', '🟥 n'], 'after 2 (second)': ['s1*']});
    },
},

{
    id: 'R46.24',
    title: 'tabs.move takes the ACTIVE tab of the window in focus into a window with a group, together with a tab of that window which joins the group: the tabs.onUpdated of its group against the tabs.onActivated of the window that lost its active tab',
    async run(t) {
        const second = await sceneAndSecond(t, ['a', 'n'], ['k', 'g1', 'g2', 's']);

        await groupInSecond(t, second, ['g1', 'g2'], 'G');
        await t.requireWindow(second, ['k*', '🟥 g1', '🟥 g2', 's']);
        await t.focus(t.win);
        await t.requireScene(['a*', 'n']);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');

        await callAcross(t, 'tabs.move([a, s], {windowId: second, index: 2})  // a is the active tab of the scene window; index 2 of second holds g2; s is a tab of second', 'tabs.move', () => {
            return browser.tabs.move(t.ids(['a', 's']), {windowId: second, index: 2});
        }, tellTabs(t));
        expectStep(t, 'the window that lost its active tab tells the next one, then the tab tells its group (BEHAVIOR-TABGROUPS.md §36)', [
            'tabs.onDetached  a  from index:0',
            'tabs.onAttached  a  to index:2  [second]',
            'tabs.onMoved  s  4 → 3  [second]',
            'tabs.onActivated  n  previous:-',
            'tabs.onUpdated  s  {groupId: 🟥}  [second]',
            'tabs.move resolved  a index:2 group:🟥  [second] | s index:3 group:🟥  [second]',
        ], {'after (scene)': ['n*'], 'after (second)': ['k*', '🟥 g1', '🟥 a', '🟥 s', '🟥 g2']});
        t.expect('the scene window stays in focus', await t.inFocusOnceQuiet(), 'scene');
    },
},

{
    id: 'R46.25',
    title: 'tabs.update that pins a tab and mutes it, or activates it, by the same call: tabs.onMoved of the pin against the tabs.onUpdated of the sound and the tabs.onActivated',
    async run(t) {
        await t.scene(['a', 'b', 'c']);
        await t.requireScene(['a*', 'b', 'c']);

        const tellTab = tab => `${t.describeTab(tab)} mutedInfo:${JSON.stringify(tab.mutedInfo)}`;

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        const muted = JSON.stringify({muted: true, reason: 'extension', extensionId: browser.runtime.id});

        await call(t, 'tabs.update(c, {muted: true, pinned: true})', 'tabs.update', () => browser.tabs.update(t.id('c'), {muted: true, pinned: true}), tellTab);
        expectStep(t, 'the move of the pin is told before the sound (BEHAVIOR-TABGROUPS.md §37)', [
            'tabs.onMoved  c  2 → 0',
            `tabs.onUpdated  c  {mutedInfo: ${muted}}`,
            'tabs.onUpdated  c  {pinned: true}',
            `tabs.update resolved  index:0 group:-1 active:false hidden:false pinned:true mutedInfo:${muted}`,
        ], {after: ['c(p)', 'a*', 'b']});

        await call(t, 'tabs.update(b, {active: true, pinned: true})', 'tabs.update', () => browser.tabs.update(t.id('b'), {active: true, pinned: true}), tellTab, 'after 2');
        expectStep(t, 'the move of the pin is told before the activation (BEHAVIOR-TABGROUPS.md §37)', [
            'tabs.onMoved  b  2 → 1',
            'tabs.onActivated  b  previous:a',
            'tabs.onUpdated  b  {pinned: true}',
            'tabs.update resolved  index:1 group:-1 active:true hidden:false pinned:true mutedInfo:{"muted":false}',
        ], {'after 2': ['c(p)', 'b*(p)', 'a']});
    },
},

{
    id: 'R46.26',
    title: 'MANUAL: the user closes the ONLY tab of a group with its close button, the tab is not the active one: tabs.onRemoved, tabGroups.onRemoved and the time between them',
    async run(t) {
        await t.scene(['keep', 'gr1', 'x']);
        await t.group(['gr1'], {title: 'G'});
        await t.requireScene(['keep*', '🟥 gr1', 'x']);
        await noteCloseAnimation(t);

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');

        t.act('USER: closes gr1 with its close button');
        await t.ask('Close tab gr1 (the only tab of the group, NOT the active one) with the close button on the tab. Touch nothing else on the way. Then T.visualAnswer("done")');
        await t.settled();
        await t.snap('after');
        await t.noteGroups('after');
        expectStep(t, 'the tab is told as removed, then the group as gone (BEHAVIOR-TABGROUPS.md §33)', [
            'tabs.onRemoved  gr1  isWindowClosing:false',
            'tabGroups.onRemoved  🟥  title:"G" color:blue collapsed:false isWindowClosing:false',
        ], {after: ['keep*', 'x']});

        const at = spec => t.lines.find(line => line.spec === spec)?.at;

        t.expect(`the group is gone when the closed tab has left the strip, ${CLOSE_ANIMATION_AT_LEAST} ms or more after tabs.onRemoved (BEHAVIOR-TABGROUPS.md §33, BEHAVIOR-REMOVE-TABS.md §4)`, at('tabGroups.onRemoved') - at('tabs.onRemoved') >= CLOSE_ANIMATION_AT_LEAST, true);
    },
},

{
    id: 'R46.27',
    title: 'MANUAL: the user closes a tab of a group, and right at its tabs.onRemoved the other tab leaves the group by tabs.ungroup: is the group gone at once, or when the closed tab has left the strip',
    async run(t) {
        await t.scene(['keep', 'g1', 'g2', 'x']);

        const groupId = await t.group(['g1', 'g2'], {title: 'G'});

        await t.requireScene(['keep*', '🟥 g1', '🟥 g2', 'x']);
        await noteCloseAnimation(t);

        const readGroup = () => browser.tabGroups.get(groupId).then(() => 'the group is still there', () => 'no such group');
        const onRemoved = async tabId => {
            if (tabId !== t.id('g1')) {
                return;
            }

            browser.tabs.onRemoved.removeListener(onRemoved);

            // the read of the strip and the call leave together: the read tells whether g1 was still in the strip at the call
            const [tabs] = await Promise.all([browser.tabs.query({windowId: t.win}), browser.tabs.ungroup([t.id('g2')])]);

            t.record('tabs.ungroup(g2) resolved', `at the call g1 ${tabs.some(tab => tab.id === tabId) ? 'was still in the strip' : 'had left the strip'}; ${await readGroup()}`);
        };

        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snap('before');
        browser.tabs.onRemoved.addListener(onRemoved);

        try {
            t.act('USER: closes g1 with its close button; the test calls tabs.ungroup(g2) right at tabs.onRemoved of g1');
            await t.ask('Close tab g1 (NOT the active one) with the close button on the tab. Touch nothing else on the way. Then T.visualAnswer("done")');
        } finally {
            browser.tabs.onRemoved.removeListener(onRemoved);
        }

        await t.settled();
        await t.snap('after');
        t.note(`once quiet: ${await readGroup()}`);
        expectStep(t, 'the closed tab is a tab of its group until it has left the strip: the group outlives the resolve of tabs.ungroup (BEHAVIOR-TABGROUPS.md §33)', [
            'tabs.onRemoved  g1  isWindowClosing:false',
            'tabs.onUpdated  g2  {groupId: -1}',
            'tabs.ungroup(g2) resolved  at the call g1 was still in the strip; the group is still there',
            'tabGroups.onRemoved  🟥  title:"G" color:blue collapsed:false isWindowClosing:false',
        ], {after: ['keep*', 'g2', 'x']});
    },
},

{
    id: 'R46.28',
    title: 'MANUAL: "Move Group to New Window" for a group that holds the ACTIVE tab of its window: the events of both windows and which tab takes the focus in each',
    async run(t) {
        await t.scene(['keep1', 'gr1', 'gr2', 'keep2']);
        await t.group(['gr1', 'gr2'], {title: 'G', color: 'blue'});
        await t.activate('gr1');
        await t.requireScene(['keep1', '🟥 gr1*', '🟥 gr2', 'keep2']);

        t.watchesEveryWindow = true;
        t.watch(WATCH, {updatedKeys: KEYS});
        await t.snapAll('before');
        t.row('before (born)', ['not created yet']);

        t.act('USER: header context menu → move group to new window; gr1, a tab of the group, is the active tab');
        await t.ask('Right-click the group header and pick MOVE GROUP TO NEW WINDOW. Touch nothing else on the way. Wait for the new window to open and settle, then T.visualAnswer("done")');
        await t.settled();

        const movedTo = (await browser.tabs.get(t.id('gr1'))).windowId;

        if (movedTo !== t.win) {
            t.nameWindow(movedTo, 'born');
        }

        await t.snapAll('after');
        await t.noteGroups('after');
        t.note('a tab without a name in the log is the tab the new window was born with (BEHAVIOR-TABGROUPS.md §17)');
        expectStep(t, 'the active tab of the window goes with its group and is the active tab of the new window; then the window it left tells its next one (BEHAVIOR-TABGROUPS.md §17)', [
            'windows.onCreated  born  type:normal focused:false',
            'tabs.onDetached  gr1  from index:1',
            'tabs.onAttached  gr1  to index:0  [born]',
            'tabs.onDetached  gr2  from index:1',
            'tabs.onAttached  gr2  to index:1  [born]',
            'tabGroups.onMoved  🟥  title:"G" color:blue collapsed:false  [born]',
            'tabs.onRemoved  unknown1  isWindowClosing:false  [born]',
            'tabs.onActivated  gr1  previous:-  [born]',
            'tabs.onActivated  keep2  previous:-',
        ], {'after (scene)': ['keep1', 'keep2*'], 'after (born)': ['🟥 gr1*', '🟥 gr2']});
    },
},

];
