import {StripTest} from '../strip.js';
import {isFocusChange} from '../tabs.js';

export const note = `Round 47 - why a windows.onFocusChanged line with the id of the window in focus comes next to
tabs.onActivated, though no window gains or loses the focus. The logs of round-46 have such a line (BEHAVIOR-TABGROUPS.md
§33, §36, §37), and BEHAVIOR-MOVE-TABS.md §9 has it for the active tab moved to another window. Recorded in
BEHAVIOR-CREATE-TABS.md §70; every test asserts its lines and its rows.

Two causes fit those logs, each of which has one change of the active tab after the test added its listeners. (1) The
window tells its focus whenever its active tab changes. (2) A listener that was just added is told the window in focus
once, at the first change of the active tab of that window, and after that only a real change of the focus.

Both tests make the same five calls on the scene window: two that give the active tab to another tab, one that moves a
tab and keeps the active one, one that closes the active tab, and, after the test removed its listeners and added them
again, one more that gives the active tab to another tab. Under (1) the line comes at each of the four calls that change
the active tab; under (2), the recorded one, at the first call and at the last one alone. In R47.01 the scene window is
the window in focus, in R47.02 another window is. Nobody touches the mouse or the keyboard while the round runs: a trip
of the user to another window is a windows.onFocusChanged line too, with "none" before it.

The line "<call> resolved" in a log stands where the promise of the call settled.`;

export const testClass = StripTest;

const WATCH = ['tabs.onActivated', 'tabs.onMoved', 'tabs.onRemoved', 'windows.onFocusChanged'];

const FOCUS_OF_SCENE = 'windows.onFocusChanged  scene';

// a step of one call, with its resolve in the log at the moment it came, against the recorded fact: the lines of its
// tabs and its resolve, its row, and toldFocus - the windows.onFocusChanged lines, which stand before the resolve or
// after it
async function call(t, {label, name, run, snap, lines, cells, toldFocus}) {
    await t.step(label, async () => {
        await run();
        t.record(`${name} resolved`, '');
    }, {snap});

    const told = t.sequence();

    t.expect(`${snap}: the events of the tabs and the resolve (BEHAVIOR-CREATE-TABS.md §70)`, told.filter(line => !isFocusChange(line)), [...lines, `${name} resolved`]);
    t.expect(`${snap}: ${toldFocus.length ? 'the window in focus is told once to the listener that was just added' : 'no focus is told'} (§70)`, told.filter(isFocusChange), toldFocus);
    t.expectRow(snap, cells);
}

// the five calls of both tests, on the scene a* | b | c | d. toldOnce - what a listener of windows.onFocusChanged that
// was just added is told at the first change of the active tab
async function changeActiveTab(t, toldOnce) {
    const activate = name => () => browser.tabs.update(t.id(name), {active: true});

    await call(t, {
        label: 'tabs.update(b, {active: true})  // the first change of the active tab since the listeners were added',
        name: 'tabs.update',
        run: activate('b'),
        snap: 'after',
        lines: ['tabs.onActivated  b  previous:a'],
        cells: ['a', 'b*', 'c', 'd'],
        toldFocus: toldOnce,
    });
    await call(t, {
        label: 'tabs.update(c, {active: true})  // the same once more',
        name: 'tabs.update',
        run: activate('c'),
        snap: 'after 2',
        lines: ['tabs.onActivated  c  previous:b'],
        cells: ['a', 'b', 'c*', 'd'],
        toldFocus: [],
    });
    await call(t, {
        label: 'tabs.move(a, {index: -1})  // the active tab stays the active one',
        name: 'tabs.move',
        run: () => browser.tabs.move(t.id('a'), {index: -1}),
        snap: 'after 3',
        lines: ['tabs.onMoved  a  0 → 3'],
        cells: ['b', 'c*', 'd', 'a'],
        toldFocus: [],
    });
    await call(t, {
        label: 'tabs.remove(c)  // c is the active tab',
        name: 'tabs.remove',
        run: () => browser.tabs.remove(t.id('c')),
        snap: 'after 4',
        lines: ['tabs.onRemoved  c  isWindowClosing:false', 'tabs.onActivated  d  previous:-'],
        cells: ['b', 'd*', 'a'],
        toldFocus: [],
    });

    t.stopWatching();
    t.watch(WATCH, {updatedKeys: []});
    await call(t, {
        label: 'tabs.update(b, {active: true})  // the test removed its listeners and added them again before this call',
        name: 'tabs.update',
        run: activate('b'),
        snap: 'after 5',
        lines: ['tabs.onActivated  b  previous:d'],
        cells: ['b*', 'd', 'a'],
        toldFocus: toldOnce,
    });
}

// the window in focus when the calls are made, which a test requires, is the one in focus after them
async function expectSameFocus(t, name) {
    t.expect('no window gained or lost the focus (§70)', await t.inFocusOnceQuiet(), name);
}

export const tests = [

{
    id: 'R47.01',
    title: 'the active tab of the window IN FOCUS changes, by tabs.update and by tabs.remove: at which of the calls windows.onFocusChanged is told - at every one, or only at the first one after the listener was added',
    async run(t) {
        await t.scene(['a', 'b', 'c', 'd']);
        await t.focus(t.win);
        await t.requireScene(['a*', 'b', 'c', 'd']);

        const inFocus = await t.inFocusOnceQuiet();

        t.require('setup: the scene window is in focus when the calls are made', inFocus === 'scene', `in focus: ${inFocus}`);

        t.watch(WATCH, {updatedKeys: []});
        await t.snap('before');
        await changeActiveTab(t, [FOCUS_OF_SCENE]);
        await expectSameFocus(t, 'scene');
    },
},

{
    id: 'R47.02',
    title: 'the same calls while ANOTHER window is in focus: is windows.onFocusChanged told when the active tab of a window without the focus changes, and which window it names',
    async run(t) {
        await t.scene(['a', 'b', 'c', 'd']);

        const second = await t.buildWindow(['s1']);

        t.nameWindow(second, 'second');
        await t.focus(second);
        await t.requireScene(['a*', 'b', 'c', 'd']);

        const inFocus = await t.inFocusOnceQuiet();

        t.require('setup: the other window is in focus when the calls are made', inFocus === 'second', `in focus: ${inFocus}`);

        t.watch(WATCH, {updatedKeys: []});
        await t.snap('before');
        await changeActiveTab(t, []);
        await expectSameFocus(t, 'second');
    },
},

];
