import {isFocusChange} from '../tabs.js';
import {OPENER_KEYS} from '../opener.js';
import {StripTest, threeWindows} from '../strip.js';

export const note = `Round 45 - a tab that leaves its window, where the recorded runs did not listen to every event, four subjects.

(A) tabs.move takes the ACTIVE tab of a window to another window, R45.01-R45.05. R14.07 and R14.16 moved such a tab
and recorded the tab that became the active one, the right neighbour, but did not listen to tabs.onActivated: where
that event stands among tabs.onDetached, tabs.onAttached and the resolve of tabs.move is the subject here. A plain
active tab (R45.01); one tabs.create linked to an opener, in the scene of round-44, [p, x, c→p*, y], where the
opener, the tab that was active before and the right neighbour are three tabs (R45.02); a list with the active tab
in it (R45.03); the only tab of a window (R45.04) and the last VISIBLE tab of a window that keeps a hidden one
(R45.05) - does the window close, with which events, and where the resolve stands among them.

(B) windows.create({tabId}), R45.06-R45.08: BEHAVIOR-TABGROUPS.md §17 recorded tabs.onDetached, tabs.onAttached and
windows.onCreated for it, without windows.onFocusChanged and without the resolve. A tab that is not the active one
(R45.06), the active one (R45.07), a hidden one (R45.08).

(C) tabs.update({openerTabId: -1}) on a tab that tells no opener any more, R45.09 and R45.10: its opener was closed
(R45.09), or went to another window and came back (R45.10) - is a tabs.onUpdated told, and does the opener that came
back bring the link back.

(D) MANUAL, R45.11-R45.14, the gestures of the user that round-08 and round-09 recorded without tabs.onActivated and
windows.onFocusChanged: the active tab dragged out of the window to empty space (R45.11), a tab that is NOT the active
one dragged out the same way (R45.12), such a tab dragged to another place of its strip (R45.13), the active tab
dragged to another place of its strip (R45.14).

The line "<call> resolved" in a log stands where the promise of the call settled. windows.onFocusChanged prints the
window by its name in the test, "none" for WINDOW_ID_NONE and "a window outside the test" for any other window of
the browser; a tab of another window than the scene carries the name of its window in brackets. In R45.06-R45.08
and R45.11-R45.14 the events of every window of the browser are in the log: the window the action makes has no name
at its first events. Do not touch the mouse or the keyboard while R45.01-R45.10 run: the focus of the windows is
their subject. In the MANUAL tests the user goes from the console to the scene window and back, and every such trip
is a windows.onFocusChanged line: their expectations compare the other lines, and the two lines of the focus that
follow windows.onCreated. Every test asserts the recorded facts: BEHAVIOR-MOVE-TABS.md §9 and §10,
BEHAVIOR-CREATE-TABS.md §69, BEHAVIOR-OPENER.md §20 and §21.`;

export const testClass = StripTest;

const LEAVE_WATCH = ['tabs.onDetached', 'tabs.onAttached', 'tabs.onActivated', 'tabs.onMoved', 'tabs.onCreated', 'tabs.onRemoved', 'tabs.onUpdated', 'windows.onCreated', 'windows.onRemoved', 'windows.onFocusChanged'];
const LEAVE_KEYS = ['hidden', 'discarded', 'pinned', 'mutedInfo', 'openerTabId'];
const LINK_WATCH = ['tabs.onUpdated', 'tabs.onRemoved', 'tabs.onDetached', 'tabs.onAttached', 'tabs.onActivated', 'windows.onFocusChanged'];
const FOCUS_SPECS = ['tabs.onActivated', 'windows.onFocusChanged'];

const FOCUS_AFTER_LEAVE = 'the tab that takes the focus in the window the active tab left: the next visible tab to its right, as when it closes (BEHAVIOR-REMOVE-TABS.md §3), or another one';

// what a tab tells in the answer of a call that moved it
const describeMoved = (t, tab) => `${t.known(tab.id)} index:${tab.index} active:${tab.active} hidden:${tab.hidden} discarded:${tab.discarded}${t.winTag(tab.windowId)}`;

// the lines of a log with tabs.onActivated and windows.onFocusChanged sorted among themselves, each kept where one of
// them stood: the two stand next to each other in an order that differs from run to run (BEHAVIOR-MOVE-TABS.md §9)
function focusSorted(lines) {
    const isOfFocus = line => FOCUS_SPECS.some(spec => line.startsWith(spec));
    const sorted = lines.filter(isOfFocus).toSorted();

    return lines.map(line => isOfFocus(line) ? sorted.shift() : line);
}

// the window in focus and the active tab of the scene window once the browser is quiet
async function noteFocus(t) {
    const inFocus = await t.inFocusOnceQuiet();

    t.note(`in focus once quiet: ${inFocus}; the active tab of the scene window: ${await t.activeName()}`);

    return inFocus;
}

// tabs.move with its resolve in the log, then every window of the test and the focus. lines - the log the recorded fact
// gives, of - the § it is recorded in
async function moveLogged(t, label, names, moveProperties, {snap = 'after', lines, of}) {
    await t.step(label, async () => {
        const moved = await browser.tabs.move(t.ids(names), moveProperties);

        t.record('tabs.move resolved', moved.map(tab => describeMoved(t, tab)).join(' | ') || 'no tab in the answer');
    }, {snap: false});

    const told = t.sequence();

    await t.snapAll(snap);

    const inFocus = await noteFocus(t);

    t.expect(`${snap}: the events and the resolve, the scene window in focus (${of})`, [...focusSorted(told), inFocus], [...focusSorted(lines), 'scene']);
}

// the scene window in focus, with a second window to move a tab into
async function sceneAndSecond(t, names) {
    await t.scene(names);

    const second = await t.buildWindow(['s1']);

    t.nameWindow(second, 'second');
    await t.focus(t.win);

    return second;
}

// the rows before an action that may make a window of a tab: the scene, and the window that is not there yet
async function snapBeforeBirth(t) {
    await t.snapAll('before');
    t.row('before (born)', ['not created yet']);
}

// windows.create({tabId}) with its resolve in the log, then every window of the test and the focus; what the log told
// comes back
async function windowOfTabLogged(t, name, what) {
    await t.focus(t.win);

    t.watchesEveryWindow = true;
    t.watch(LEAVE_WATCH, {updatedKeys: LEAVE_KEYS});
    await snapBeforeBirth(t);

    await t.step(`windows.create({tabId: ${name}})  // ${what}`, async () => {
        const win = await browser.windows.create({tabId: t.id(name)});

        t.adoptWindow(win.id, 'born');
        t.record('windows.create resolved', `the answer tells type:${win.type} focused:${win.focused} tabs: ${(win.tabs ?? []).map(tab => describeMoved(t, tab)).join(' | ') || 'none'}`);
    }, {snap: false});

    const told = t.sequence();

    await t.snapAll('after');

    const inFocus = await noteFocus(t);

    t.note(`${name} once quiet: ${describeMoved(t, await browser.tabs.get(t.id(name)))}`);
    t.expect('the new window is in focus once quiet (BEHAVIOR-CREATE-TABS.md §69)', inFocus, 'born');

    return told;
}

// the lines of a window made of the tab `name`: its events, the tabs.onActivated of `next`, the tab that takes the focus
// in the window it left when it was the active one, and the resolve
const birthLines = (name, {index, next = null, focus = true}) => [
    `tabs.onDetached  ${name}  from index:${index}`,
    `tabs.onAttached  ${name}  to index:0  [born]`,
    'windows.onCreated  born  type:normal focused:false',
    ...focus ? ['windows.onFocusChanged  none', 'windows.onFocusChanged  born'] : [],
    ...next ? [`tabs.onActivated  ${next}  previous:-`] : [],
    `tabs.onActivated  ${name}  previous:${name}  [born]`,
];

const birthAnswer = name => `windows.create resolved  the answer tells type:normal focused:true tabs: ${name} index:0 active:true hidden:false discarded:false  [born]`;

// a gesture of the user over the tabs of the scene window, the test goes on at the answer. A window the gesture made
// is found by the tab that went into it and only named: the harness closes a window of nothing but tabs of a test by
// itself, and a window of the user the tab was dropped into by mistake must stay open. lines - the log the recorded
// fact gives, the windows.onFocusChanged lines aside
async function userDrags(t, name, gesture, {makesWindow = false, lines}) {
    t.watchesEveryWindow = true;
    t.watch(LEAVE_WATCH, {updatedKeys: LEAVE_KEYS});
    await (makesWindow ? snapBeforeBirth(t) : t.snapAll('before'));

    t.act(`USER: ${gesture}`);
    await t.ask(`${gesture}. Touch nothing else on the way. Then T.visualAnswer("done")`);
    await t.settled();

    const tab = await browser.tabs.get(t.id(name));

    if (tab.windowId !== t.win) {
        t.nameWindow(tab.windowId, 'born');
    }

    const told = t.sequence();
    const born = told.findIndex(line => line.startsWith('windows.onCreated'));

    await t.snapAll('after');
    await noteFocus(t);
    t.note(`${name} once quiet: ${describeMoved(t, tab)}`);
    t.expect('the events of the gesture, the windows.onFocusChanged lines aside (BEHAVIOR-MOVE-TABS.md §10)', told.filter(line => !isFocusChange(line)), lines);

    if (makesWindow) {
        t.expect('the new window takes the focus by way of no window, right after windows.onCreated (BEHAVIOR-MOVE-TABS.md §10)', told.slice(born + 1, born + 3), ['windows.onFocusChanged  none', 'windows.onFocusChanged  born']);
    }
}

// tabs.update with an opener, its resolve in the log: null - the -1 that clears the link. isTold - the recorded fact
// gives a tabs.onUpdated before the resolve
async function pointLogged(t, name, opener, what, snap, isTold) {
    await t.step(`tabs.update(${name}, {openerTabId: ${opener ?? -1}})  // ${what}`, async () => {
        const tab = await t.setOpener(name, opener);

        t.record('tabs.update resolved', `${name}  the answer tells opener ${t.describeOpener(tab)}`);
    }, {snap});

    t.expect(`${snap}: ${isTold ? 'one tabs.onUpdated before the resolve' : 'no event'} (BEHAVIOR-OPENER.md §20)`, t.sequence(), [
        ...isTold ? [`tabs.onUpdated  ${name}  {openerTabId: ${opener ?? 'none'}}`] : [],
        `tabs.update resolved  ${name}  the answer tells opener ${opener ?? 'absent'}`,
    ]);
}

export const tests = [

{
    id: 'R45.01',
    title: 'tabs.move takes the ACTIVE tab of the window in focus to another window: tabs.onActivated of the tab that takes the focus against tabs.onDetached, tabs.onAttached and the resolve',
    async run(t) {
        const second = await sceneAndSecond(t, ['a', 'm', 'b']);

        await t.activate('m');
        await t.requireScene(['a', 'm*', 'b']);

        t.watch(LEAVE_WATCH, {updatedKeys: LEAVE_KEYS});
        await t.snapAll('before');

        await moveLogged(t, 'tabs.move(m, {windowId: second, index: -1})  // m is the active tab of the scene window, the window in focus', ['m'], {windowId: second, index: -1}, {
            of: 'BEHAVIOR-MOVE-TABS.md §9',
            lines: [
                'tabs.onDetached  m  from index:1',
                'tabs.onAttached  m  to index:1  [second]',
                'tabs.onActivated  b  previous:-',
                'windows.onFocusChanged  scene',
                'tabs.move resolved  m index:1 active:false hidden:false discarded:false  [second]',
            ],
        });
        t.note(FOCUS_AFTER_LEAVE);
        t.expectRow('after (scene)', ['a', 'b*']);
        t.expectRow('after (second)', ['s1*', 'm']);
    },
},

{
    id: 'R45.02',
    title: 'tabs.move takes to another window the ACTIVE tab that tabs.create linked to an opener: which tab takes the focus - the opener, as when such a tab closes, the tab that was active before, or the right neighbour',
    async run(t) {
        const second = await sceneAndSecond(t, ['p', 'x', 'y']);

        await t.activate('x');
        await t.addToScene('c', {openerTabId: t.id('p'), index: 2, active: true});
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(LEAVE_WATCH, {updatedKeys: LEAVE_KEYS});
        await t.snapAll('before');

        await moveLogged(t, 'tabs.move(c, {windowId: second, index: -1})  // c was created active with openerTabId: p while x was active', ['c'], {windowId: second, index: -1}, {
            of: 'BEHAVIOR-OPENER.md §21',
            lines: [
                'tabs.onDetached  c  from index:2',
                'tabs.onAttached  c  to index:1  [second]',
                'tabs.onActivated  p  previous:-',
                'windows.onFocusChanged  scene',
                'tabs.move resolved  c index:1 active:false hidden:false discarded:false  [second]',
            ],
        });
        t.note('p - the opener takes the focus, as when c closes (BEHAVIOR-OPENER.md §18); x - the tab that was active before c; y - the next visible tab to the right');
        t.expectRow('after (scene)', ['p*', 'x', 'y']);
        t.expectRow('after (second)', ['s1*', 'c']);
    },
},

{
    id: 'R45.03',
    title: 'tabs.move takes a LIST with the active tab in it to another window: the events of every tab and the tabs.onActivated among them',
    async run(t) {
        const second = await sceneAndSecond(t, ['m2', 'x', 'm1', 'y']);

        await t.activate('m1');
        await t.requireScene(['m2', 'x', 'm1*', 'y']);

        t.watch(LEAVE_WATCH, {updatedKeys: LEAVE_KEYS});
        await t.snapAll('before');

        await moveLogged(t, 'tabs.move([m1, m2], {windowId: second, index: -1})  // m1 is the active tab, m2 stands before it', ['m1', 'm2'], {windowId: second, index: -1}, {
            of: 'BEHAVIOR-MOVE-TABS.md §9',
            lines: [
                'tabs.onDetached  m1  from index:2',
                'tabs.onAttached  m1  to index:1  [second]',
                'tabs.onDetached  m2  from index:0',
                'tabs.onAttached  m2  to index:2  [second]',
                'tabs.onActivated  y  previous:-',
                'windows.onFocusChanged  scene',
                'tabs.move resolved  m1 index:1 active:false hidden:false discarded:false  [second] | m2 index:2 active:false hidden:false discarded:false  [second]',
            ],
        });
        t.note(FOCUS_AFTER_LEAVE);
        t.expectRow('after (scene)', ['x', 'y*']);
        t.expectRow('after (second)', ['s1*', 'm1', 'm2']);
    },
},

{
    id: 'R45.04',
    title: 'tabs.move takes the ONLY tab of the window in focus to another window: does the window close, with which events, where the resolve stands, and which window takes the focus',
    async run(t) {
        await threeWindows(t);

        t.watch(LEAVE_WATCH, {updatedKeys: LEAVE_KEYS});
        await t.snapAll('before');

        await moveLogged(t, 'tabs.move(t1, {windowId: scene, index: -1})  // t1 is the only tab of third, the window in focus', ['t1'], {windowId: t.win, index: -1}, {
            of: 'BEHAVIOR-MOVE-TABS.md §9',
            lines: [
                'tabs.onDetached  t1  from index:0  [third]',
                'tabs.onAttached  t1  to index:1',
                'windows.onFocusChanged  scene',
                'tabs.move resolved  t1 index:1 active:false hidden:false discarded:false',
                'windows.onRemoved  third',
            ],
        });
        t.note('third closed - a window whose last tab is moved out closes; scene was in focus before third, second is the newest window left');
        t.expectRow('after (scene)', ['x*', 't1']);
        t.expectRow('after (third)', ['closed']);
    },
},

{
    id: 'R45.05',
    title: 'tabs.move takes the last VISIBLE tab of the window in focus to another window, a hidden tab stays behind: does the window close with it, is the hidden tab shown, which events',
    async run(t) {
        await threeWindows(t, ['v', 'h']);

        await browser.tabs.hide(t.id('h'));
        t.require('setup: h is hidden', (await browser.tabs.get(t.id('h'))).hidden, 'tabs.hide left h visible');

        t.watch(LEAVE_WATCH, {updatedKeys: LEAVE_KEYS});
        await t.snapAll('before');

        await moveLogged(t, 'tabs.move(v, {windowId: scene, index: -1})  // v is the last visible tab of third, the window in focus; h is hidden there', ['v'], {windowId: t.win, index: -1}, {
            of: 'BEHAVIOR-MOVE-TABS.md §9',
            lines: [
                'tabs.onDetached  v  from index:0  [third]',
                'tabs.onAttached  v  to index:1',
                'windows.onFocusChanged  scene',
                'tabs.move resolved  v index:1 active:false hidden:false discarded:false',
                'tabs.onRemoved  h  isWindowClosing:true  [third]',
                'windows.onRemoved  third',
            ],
        });
        t.note('third closed with h - as when its last visible tab is removed (BEHAVIOR-REMOVE-TABS.md §1); third open with h shown and active - the browser revealed it; third open with h hidden - a window without a visible tab');
        t.expectRow('after (scene)', ['x*', 'v']);
        t.expectRow('after (third)', ['closed']);
    },
},

{
    id: 'R45.06',
    title: 'windows.create({tabId}) with a tab that is NOT the active one: the resolve against tabs.onDetached, tabs.onAttached, windows.onCreated, windows.onFocusChanged and tabs.onActivated',
    async run(t) {
        await t.scene(['a', 'm', 'b']);
        await t.requireScene(['a*', 'm', 'b']);

        const told = await windowOfTabLogged(t, 'm', 'm is not the active tab of the scene window');

        t.expect('the events of the new window, then the resolve (BEHAVIOR-CREATE-TABS.md §69)', told, [...birthLines('m', {index: 1}), birthAnswer('m')]);
        t.expectRow('after (scene)', ['a*', 'b']);
        t.expectRow('after (born)', ['m*']);
    },
},

{
    id: 'R45.07',
    title: 'windows.create({tabId}) with the ACTIVE tab of its window: the same events, and the tab that takes the focus in the window it left',
    async run(t) {
        await t.scene(['a', 'm', 'b']);
        await t.activate('m');
        await t.requireScene(['a', 'm*', 'b']);

        const told = await windowOfTabLogged(t, 'm', 'm is the active tab of the scene window');

        t.note(FOCUS_AFTER_LEAVE);
        t.expect('the events of the new window, the tab that takes the focus in the old one, then the resolve (BEHAVIOR-CREATE-TABS.md §69)', told, [...birthLines('m', {index: 1, next: 'b'}), birthAnswer('m')]);
        t.expectRow('after (scene)', ['a', 'b*']);
        t.expectRow('after (born)', ['m*']);
    },
},

{
    id: 'R45.08',
    title: 'windows.create({tabId}) with a HIDDEN tab: does it arrive shown, and is a tabs.onUpdated {hidden} told',
    async run(t) {
        await t.scene(['a', 'h', 'b']);
        await t.hide(['h']);
        await t.requireScene(['a*', 'h(h)', 'b']);

        const told = await windowOfTabLogged(t, 'h', 'h is hidden');

        const [detached, attached, created, ...rest] = birthLines('h', {index: 1});

        t.expect('the tab arrives shown with no {hidden} event, and the scene window tells its own focus before the focus goes (BEHAVIOR-CREATE-TABS.md §69)', told, [detached, attached, created, 'windows.onFocusChanged  scene', ...rest, birthAnswer('h')]);
        t.expectRow('after (scene)', ['a*', 'b']);
        t.expectRow('after (born)', ['h*']);
    },
},

{
    id: 'R45.09',
    title: 'tabs.update({openerTabId: -1}) on a tab whose opener was CLOSED: is a tabs.onUpdated told for a tab that tells no opener already',
    async run(t) {
        await t.scene(['x', 'p', 'c1', 'c2']);
        await t.setOpeners([['c1', 'p'], ['c2', 'p']]);

        t.watch(LINK_WATCH, {updatedKeys: OPENER_KEYS});
        await t.snap('before');

        await t.step('tabs.remove(p)  // the opener of c1 and of c2', () => browser.tabs.remove(t.id('p')), {snap: 'opener closed'});
        await pointLogged(t, 'c1', null, 'c1 tells no opener since p closed', 'c1 cleared', true);
        await pointLogged(t, 'c1', null, 'the same call again, the control', 'c1 cleared again', false);
        await pointLogged(t, 'c2', 'x', 'c2 tells no opener either and is pointed at another tab, the control with an event', 'c2 pointed at x', true);
        t.note('a tabs.onUpdated {openerTabId: none} before the first "tabs.update resolved" - the browser still kept the closed opener of c1; no such line - it did not');

        t.expectRow('opener closed', ['x*', 'c1', 'c2']);
        t.expectRow('c1 cleared', ['x*', 'c1', 'c2']);
        t.expectRow('c2 pointed at x', ['x*', 'c1', 'c2→x']);
    },
},

{
    id: 'R45.10',
    title: 'tabs.update({openerTabId: -1}) on a tab whose opener went to ANOTHER WINDOW, and the opener coming back: is a tabs.onUpdated told, and does the tab that stayed tell its opener again',
    async run(t) {
        const second = await sceneAndSecond(t, ['x', 'p', 'c1', 'c2']);

        await t.setOpeners([['c1', 'p'], ['c2', 'p']]);

        t.watch(LINK_WATCH, {updatedKeys: OPENER_KEYS});
        await t.snapAll('before');

        await moveLogged(t, 'tabs.move(p, {windowId: second, index: -1})  // the opener of c1 and of c2 leaves, it is not the active tab', ['p'], {windowId: second, index: -1}, {
            snap: 'opener moved out',
            of: 'BEHAVIOR-OPENER.md §9',
            lines: [
                'tabs.onDetached  p  from index:1',
                'tabs.onAttached  p  to index:1  [second]',
                'tabs.move resolved  p index:1 active:false hidden:false discarded:false  [second]',
            ],
        });
        await pointLogged(t, 'c1', null, 'c1 tells no opener since p left', 'c1 cleared', true);
        await moveLogged(t, 'tabs.move(p, {windowId: scene, index: -1})  // the opener comes back, c2 was never touched', ['p'], {windowId: t.win, index: -1}, {
            snap: 'opener came back',
            of: 'BEHAVIOR-OPENER.md §20',
            lines: [
                'tabs.onDetached  p  from index:1  [second]',
                'tabs.onAttached  p  to index:3',
                'tabs.move resolved  p index:3 active:false hidden:false discarded:false',
            ],
        });

        const opener = await t.opener('c2');

        t.note(`c2 once the opener is back: opener ${opener}`);
        t.expect('the tab the opener left behind tells no opener once the opener is back (BEHAVIOR-OPENER.md §20)', opener, 'absent');
        await pointLogged(t, 'c2', null, 'c2, whose opener left and came back', 'c2 cleared', true);
        t.note('a tabs.onUpdated {openerTabId: none} before a "tabs.update resolved" - the browser still kept the opener that left; c2→p in the row "opener came back (scene)" - the link came back with the opener');

        t.expectRow('opener moved out (scene)', ['x*', 'c1', 'c2']);
        t.expectRow('opener moved out (second)', ['s1*', 'p']);
        t.expectRow('opener came back (scene)', ['x*', 'c1', 'c2', 'p']);
        t.expectRow('c2 cleared', ['x*', 'c1', 'c2', 'p']);
    },
},

{
    id: 'R45.11',
    title: 'MANUAL: the user drags the ACTIVE tab out of the window to empty space - a new window of one tab: every event of the tabs and of the windows, the focus among them',
    async run(t) {
        await t.scene(['a', 'm', 'b']);
        await t.activate('m');
        await t.requireScene(['a', 'm*', 'b']);

        await userDrags(t, 'm', 'Drag tab m (the active one) with the mouse OUT of the scene window and drop it on empty desktop space, so the browser makes a new window of it', {
            makesWindow: true,
            lines: birthLines('m', {index: 1, next: 'b', focus: false}),
        });
        t.note(FOCUS_AFTER_LEAVE);
        t.expectRow('after (scene)', ['a', 'b*']);
        t.expectRow('after (born)', ['m*']);
    },
},

{
    id: 'R45.12',
    title: 'MANUAL: the user drags a tab that is NOT the active one out of the window to empty space: is it activated by the press before it leaves, and the same events',
    async run(t) {
        await t.scene(['a', 'm', 'b']);
        await t.requireScene(['a*', 'm', 'b']);

        await userDrags(t, 'm', 'Press tab m (NOT the active one) with the mouse and drag it OUT of the scene window without letting the button go, drop it on empty desktop space, so the browser makes a new window of it', {
            makesWindow: true,
            lines: ['tabs.onActivated  m  previous:a', ...birthLines('m', {index: 1, next: 'b', focus: false})],
        });
        t.note('a tabs.onActivated of m in the scene window before tabs.onDetached - the press activated it first');
        t.expectRow('after (scene)', ['a', 'b*']);
        t.expectRow('after (born)', ['m*']);
    },
},

{
    id: 'R45.13',
    title: 'MANUAL: the user drags a tab that is NOT the active one to another place of its strip: tabs.onMoved, and whether the press activates it',
    async run(t) {
        await t.scene(['a', 'b', 'c', 'd']);
        await t.requireScene(['a*', 'b', 'c', 'd']);

        await userDrags(t, 'd', 'Press tab d (NOT the active one) with the mouse and drag it to the left without letting the button go, drop it between a and b', {
            lines: ['tabs.onActivated  d  previous:a', 'tabs.onMoved  d  3 → 1'],
        });
        t.note('a tabs.onActivated of d - the press activated it; the row "after (scene)" tells which tab is active once the drag is over');
        t.expectRow('after (scene)', ['a', 'd*', 'b', 'c']);
    },
},

{
    id: 'R45.14',
    title: 'MANUAL: the user drags the ACTIVE tab to another place of its strip: tabs.onMoved and nothing else',
    async run(t) {
        await t.scene(['a', 'b', 'c', 'd']);
        await t.requireScene(['a*', 'b', 'c', 'd']);

        await userDrags(t, 'a', 'Drag tab a (the active one) with the mouse to the right and drop it between c and d', {
            lines: ['tabs.onMoved  a  0 → 2'],
        });
        t.expectRow('after (scene)', ['b', 'c', 'a*', 'd']);
    },
},

];
