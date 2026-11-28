import {NETWORK_URL, SCENE_URL} from '../constants.js';
import {sceneUrl, openedWindows} from '../tabs.js';
import {StripTest, BLANK_URL, threeWindows} from '../strip.js';

export const note = `Round 44 - what the tab strip does where no fact was recorded yet, three subjects.

(A) A tab BORN pinned or muted, R44.01-R44.06. STG creates pinned tabs: the temp tab that keeps a window alive
(Tabs.createTempActiveTab: about:blank, pinned, active, index 0) and the pinned tabs of a restored backup
(Tabs.createMultiple: no index, in parallel). Where such a tab lands - without an index under every newTabPosition,
one by one and as a parallel batch (R44.01-R44.03), with an explicit index inside and beyond the pinned block
(R44.04) - what tabs.onCreated carries, whether tabs.onMoved or tabs.onUpdated {pinned} follow, and where the
resolve of tabs.create stands among them. R44.05 is the temp tab of STG. R44.06 is a tab created with muted: true,
loaded and born discarded: what mutedInfo tells at the resolve and later, and which event announces it.

(B) The ACTIVE tab that closes while it has an opener, R44.07-R44.13 and the MANUAL R44.21, R44.22: which tab takes
the focus. Without an opener it is the next visible tab to the right (BEHAVIOR-REMOVE-TABS.md §3, R23.04). The scene
is [p, x, c→p*, y]: the opener p is not a neighbour of c, and x is the tab that was active before c, so "the opener
takes the focus", "the tab that was active before does" and "the right neighbour does" name three tabs. The link is
made in every way STG and the user make it: by tabs.create of an active tab (R44.07), the same while the opener
itself is the active tab, the shape of a link opened in a new tab in front (R44.08), by tabs.create of an inactive
tab that is activated later (R44.09), with a switch to another tab and back before the close (R44.10), by
tabs.update on an existing tab, after and before its activation (R44.11); then a hidden opener (R44.12) and the
opener closed by the same call (R44.13). R44.14 is the placement half of the same link: a SECOND tab created
without an index for one opener under relatedAfterCurrent (BEHAVIOR-OPENER.md §2 measured the first one) - right
after the opener or after the tab the opener opened before, after a tab without a link was created right after the
opener, and after a switch of the active tab. R44.21 and R44.22 are the user's Ctrl+W on such a tab.

(C) The events of WINDOWS against the resolve of the call that caused them, R44.15-R44.20. tabs.remove of the last
visible tab of the window in focus (R44.15), windows.remove of the window in focus (R44.16) and of a window that is
not (R44.17): where the resolve stands among tabs.onRemoved, windows.onRemoved and windows.onFocusChanged, and which
window takes the focus. The three windows of these tests were in focus in another order than they were opened in:
third is in focus, scene was before it, second before that - "the window that was in focus before" names scene, "the
newest window left" names second. windows.update with focused (R44.18): the events of a window that takes the
focus, of one that has it already, and of focused: false. windows.create with two urls (R44.19 pages of the add-on,
R44.20 pages of the network): the resolve against tabs.onCreated, windows.onCreated, windows.onFocusChanged and the
first tabs.onUpdated of the load, and what the tabs tell in the answer and in a tabs.query made right at it.

The line "<call> resolved" in a log stands where the promise of the call settled. windows.onFocusChanged prints the
window by its name in the test, "none" for WINDOW_ID_NONE and "a window outside the test" for any other window of
the browser. A tab of another window than the scene carries the name of its window in brackets; the events of the
tabs of a window outside the test are left out, except in R44.19 and R44.20, where the new window has no name at
its first events. Do not touch the mouse or the keyboard while R44.15-R44.20 run: the focus of the windows is their
subject. R44.20 needs the network. Every test asserts the recorded facts: BEHAVIOR-CREATE-TABS.md §64-§68,
BEHAVIOR-OPENER.md §18 and §19, BEHAVIOR-REMOVE-TABS.md §5 and §6. sequence() gives the lines of the log since the
last action without their time, the shape the expectations compare.`;

const CREATE_WATCH = ['tabs.onCreated', 'tabs.onMoved', 'tabs.onUpdated', 'tabs.onActivated'];
const CREATE_KEYS = ['pinned', 'mutedInfo', 'hidden', 'discarded'];
const CLOSE_WATCH = ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated'];
const CLOSE_KEYS = ['openerTabId', 'hidden', 'discarded'];
const WINDOW_WATCH = ['tabs.onRemoved', 'tabs.onActivated', 'tabs.onUpdated', 'windows.onRemoved', 'windows.onFocusChanged'];
const WINDOW_KEYS = ['hidden', 'discarded'];
const BIRTH_WATCH = ['tabs.onCreated', 'tabs.onUpdated', 'tabs.onActivated', 'windows.onCreated', 'windows.onFocusChanged'];
const LOAD_KEYS = ['url', 'status'];

const PINNED_PLACE = 'a pinned tab can land: at the end of the pinned block, at the index the setting gives a plain tab (after the active one, at the end of the strip), or where its index says';
const FOCUS_AFTER_CLOSE = 'p - the opener takes the focus; x - the tab that was active before c does; y - the next visible tab to the right does, as for a tab without an opener (BEHAVIOR-REMOVE-TABS.md §3)';
const FOCUS_AFTER_WINDOW = 'scene - the window that was in focus before third; second - the newest window left; a window outside the test - the window the run was started from; none - no window of the browser';

export const testClass = StripTest;

async function withSetting(t, setting) {
    const applied = await t.setting('newTabPosition', setting);

    t.note(`newTabPosition: ${JSON.stringify(applied)}`);
    t.require(`newTabPosition set to ${setting}`, applied.ok, JSON.stringify(applied));
}

// the setting a test did not set itself, next to its table
async function noteSetting(t) {
    t.note(`newTabPosition of the profile: ${(await browser.browserSettings.newTabPosition.get({})).value}`);
}

// the scene of the closes, [p, x, c→p, y]: the opener p is not a neighbour of c, y stands to its right. activeBefore - the
// tab that is active while c is created: with x there the opener, the tab that was active before c and the right
// neighbour are three tabs
async function childScene(t, properties, activeBefore = 'x') {
    await t.scene(['p', 'x', 'y']);
    await t.activate(activeBefore);
    await t.addToScene('c', {openerTabId: t.id('p'), index: 2, ...properties});
}

// a call that closes a window of the test: its resolve in the log, the window in focus once quiet, and the lines and
// the window the recorded fact gives
async function closeWindowLogged(t, {label, windowId, close, resolved, lines, inFocus}) {
    await t.step(label, async () => {
        openedWindows.delete(windowId);
        await close();
        t.record(resolved, '');
    }, {snap: false});

    const focused = await t.inFocusOnceQuiet();

    t.note(`in focus once quiet: ${focused}`);
    t.expect('the events of the window against the resolve, the focus after them (BEHAVIOR-REMOVE-TABS.md §6)', t.sequence(), lines);
    t.expect('the window in focus (§6)', focused, inFocus);
    await t.snapAll('after');
}

const pinnedWithoutIndex = (id, setting) => ({
    id,
    title: `${setting} - tabs created PINNED without an index, one by one and as a parallel batch: where they land, the events and the resolve`,
    async run(t) {
        await withSetting(t, setting);
        await t.scene(['a', 'b', 'c']);
        await t.activate('b');

        t.watch(CREATE_WATCH, {updatedKeys: CREATE_KEYS});
        await t.snap('before');

        const pinnedLines = (name, index) => t.createLines(name, {index, pinned: true}, [`tabs.onUpdated  ${name}  {pinned: true}`]);

        await t.step('tabs.create(pin1, {pinned: true})  // no index, the window has no pinned tab', () => t.createLogged('pin1', {pinned: true}), {snap: 'first pinned'});
        t.expect('pin1: tabs.onCreated tells the pin, tabs.onUpdated repeats it, then the resolve; no tabs.onMoved (BEHAVIOR-CREATE-TABS.md §64)', t.sequence(), pinnedLines('pin1', 0));

        await t.step('tabs.create(pin2, {pinned: true})  // no index, one pinned tab is there', () => t.createLogged('pin2', {pinned: true}), {snap: 'second pinned'});
        t.expect('pin2: the same, at the end of the pinned block (§64)', t.sequence(), pinnedLines('pin2', 1));

        await t.step('Promise.all([create(pin3), create(pin4), create(pin5)])  // pinned, no index', () => {
            return Promise.all(['pin3', 'pin4', 'pin5'].map(name => t.createLogged(name, {pinned: true})));
        }, {snap: 'parallel batch'});
        t.expect('the batch: every tab with its own three lines, in the order of the calls (§64)', t.sequence(), ['pin3', 'pin4', 'pin5'].flatMap((name, index) => pinnedLines(name, index + 2)));

        await t.noteFresh(['pin1', 'pin2', 'pin3', 'pin4', 'pin5']);
        t.note(`where ${PINNED_PLACE}`);

        t.expectRow('first pinned', ['➕pin1(p)', 'a', 'b*', 'c']);
        t.expectRow('second pinned', ['➕pin1(p)', '➕pin2(p)', 'a', 'b*', 'c']);
        t.expectRow('parallel batch', ['➕pin1(p)', '➕pin2(p)', '➕pin3(p)', '➕pin4(p)', '➕pin5(p)', 'a', 'b*', 'c']);
    },
});

// blankStep - what a tab tells between {status: loading} and its address: a page of the add-on tells about:blank once more
const windowBirth = (id, base, where, blankStep) => ({
    id,
    title: `windows.create with two urls, ${where}: the resolve against the events of the window and of its tabs, what the tabs tell at the resolve, the first steps of the load`,
    async run(t) {
        const names = ['a', 'b'];

        await t.scene(['x']);

        t.watchesEveryWindow = true;
        t.watch(BIRTH_WATCH, {updatedKeys: LOAD_KEYS});
        await t.snap('before (scene)');
        t.row('before (born)', ['not created yet']);

        await t.step(`windows.create({url: [a, b]})  // ${where}`, async () => {
            const win = await browser.windows.create({url: names.map(name => sceneUrl(name, base))});
            const at = t.ms();

            t.adoptWindow(win.id, 'born');
            t.record('windows.create resolved', () => `focused:${win.focused}, the tabs of the answer: ${t.describeTabs(win.tabs ?? [])}`, at);

            const queried = await browser.tabs.query({windowId: win.id});

            t.record('tabs.query at the resolve', () => t.describeTabs(queried));

            const loaded = await t.waitWindowLoaded(win.id, names) ?? [];

            t.bindFresh(loaded);
            loaded.forEach(tab => t.createdByAction.add(tab.id));
        }, {snap: false});

        const inFocus = await t.inFocusOnceQuiet();
        const lines = t.sequence();
        const resolvedAt = lines.findIndex(line => line.startsWith('windows.create resolved'));
        const updatesOf = name => lines.filter(line => line.startsWith(`tabs.onUpdated  ${name}  `)).map(line => line.slice(line.indexOf('{'), line.indexOf('}') + 1));

        await t.snapAll('after');
        t.note(`in focus once quiet: ${inFocus}`);

        t.expect('before the resolve: the first tab, windows.onCreated with focused:false, the focus by way of no window, the second tab (BEHAVIOR-CREATE-TABS.md §66)', lines.slice(0, resolvedAt + 1), [
            `tabs.onCreated  a  ${t.describeTab({index: 0, active: true, pinned: false, mutedInfo: {muted: false}, discarded: false, url: BLANK_URL, status: 'complete'})}  [born]`,
            'tabs.onActivated  a  previous:-  [born]',
            'windows.onCreated  born  type:normal focused:false',
            'windows.onFocusChanged  none',
            'windows.onFocusChanged  born',
            `tabs.onCreated  b  ${t.describeTab({index: 1, active: false, pinned: false, mutedInfo: {muted: false}, discarded: false, url: BLANK_URL, status: 'complete'})}  [born]`,
            'windows.create resolved  focused:true, the tabs of the answer: a* url:about:blank status:complete | b url:about:blank status:complete',
        ]);
        t.expect('after the resolve: the load and nothing else (§66)', lines.slice(resolvedAt + 1).filter(line => !line.startsWith('tabs.onUpdated  ') && !line.startsWith('tabs.query at the resolve  ')), []);
        t.expect('the steps of the active tab (§26, §66)', updatesOf('a'), ['{status: loading}', ...blankStep, '{status: loading, url: the page of a}', '{status: complete}']);
        t.expect('the steps of the second tab (§27, §66)', updatesOf('b'), ['{status: complete, url: about:blank}', '{status: loading}', ...blankStep, '{status: loading, url: the page of b}', '{status: complete}']);
        t.expect('the new window is in focus', inFocus, 'born');
        t.expectRow('after (born)', ['➕a*', '➕b']);
    },
});

export const tests = [

pinnedWithoutIndex('R44.01', 'atEnd'),
pinnedWithoutIndex('R44.02', 'afterCurrent'),
pinnedWithoutIndex('R44.03', 'relatedAfterCurrent'),

{
    id: 'R44.04',
    title: 'tabs created PINNED with an explicit index: inside the pinned block, beyond it, in its middle',
    async run(t) {
        await t.scene(['p1', 'p2', 'a', 'b']);
        await browser.tabs.update(t.id('p1'), {pinned: true});
        await browser.tabs.update(t.id('p2'), {pinned: true});
        await t.requireScene(['p1*(p)', 'p2(p)', 'a', 'b']);
        await noteSetting(t);

        t.watch(CREATE_WATCH, {updatedKeys: CREATE_KEYS});
        await t.snap('before');

        const pinnedLines = (name, index) => t.createLines(name, {index, pinned: true}, [`tabs.onUpdated  ${name}  {pinned: true}`]);

        await t.step('tabs.create(n0, {pinned: true, index: 0})  // the slot of pinned p1', () => t.createLogged('n0', {pinned: true, index: 0}), {snap: 'index 0'});
        t.expect('n0: born at its index among the pinned tabs (BEHAVIOR-CREATE-TABS.md §64)', t.sequence(), pinnedLines('n0', 0));

        await t.step('tabs.create(n4, {pinned: true, index: 4})  // a slot beyond the pinned block', () => t.createLogged('n4', {pinned: true, index: 4}), {snap: 'index beyond the block'});
        t.expect('n4: clamped to the end of the pinned block, index 3 (§64)', t.sequence(), pinnedLines('n4', 3));

        await t.step('tabs.create(n1, {pinned: true, index: 1})  // a slot in the middle of the pinned block', () => t.createLogged('n1', {pinned: true, index: 1}), {snap: 'index in the middle'});
        t.expect('n1: born at its index among the pinned tabs (§64)', t.sequence(), pinnedLines('n1', 1));

        await t.noteFresh(['n0', 'n4', 'n1']);
        t.note(`where ${PINNED_PLACE}`);

        t.expectRow('index 0', ['➕n0(p)', 'p1*(p)', 'p2(p)', 'a', 'b']);
        t.expectRow('index beyond the block', ['➕n0(p)', 'p1*(p)', 'p2(p)', '➕n4(p)', 'a', 'b']);
        t.expectRow('index in the middle', ['➕n0(p)', '➕n1(p)', 'p1*(p)', 'p2(p)', '➕n4(p)', 'a', 'b']);
    },
},

{
    id: 'R44.05',
    title: 'the temp tab of STG: tabs.create({url: about:blank, pinned: true, active: true, index: 0}) in a window with a hidden tab and no pinned one',
    async run(t) {
        await t.scene(['a', 'b', 'h']);
        await t.hide(['h']);
        await t.requireScene(['a*', 'b', 'h(h)']);
        await noteSetting(t);

        t.watch(CREATE_WATCH, {updatedKeys: CREATE_KEYS});
        await t.snap('before');

        await t.step('tabs.create(temp, {url: about:blank, pinned: true, active: true, index: 0})', () => {
            return t.createLogged('temp', {url: BLANK_URL, pinned: true, active: true, index: 0});
        });

        t.expect('the pin is told before tabs.onActivated, both before the resolve (BEHAVIOR-CREATE-TABS.md §64)', t.sequence(), t.createLines('temp', {index: 0, active: true, pinned: true}, [
            'tabs.onUpdated  temp  {pinned: true}',
            'tabs.onActivated  temp  previous:a',
        ]));
        await t.noteFresh(['temp']);
        t.expectRow('after', ['➕temp*(p)', 'a', 'b', 'h(h)']);
    },
},

{
    id: 'R44.06',
    title: 'tabs created with muted: true, a loaded one and one born discarded: mutedInfo at the resolve and later, the event that announces it',
    async run(t) {
        await withSetting(t, 'relatedAfterCurrent');
        await t.scene(['a', 'b']);

        t.watch(CREATE_WATCH, {updatedKeys: CREATE_KEYS});
        await t.snap('before');

        const mutedInfo = {muted: true, reason: 'extension', extensionId: browser.runtime.id};
        const mutedLines = (name, state) => t.createLines(name, {...state, mutedInfo}, [`tabs.onUpdated  ${name}  {mutedInfo: ${JSON.stringify(mutedInfo)}}`]);
        const mutedOnceQuiet = async name => (await browser.tabs.get(t.id(name))).mutedInfo;

        await t.step('tabs.create(m1, {muted: true})', () => t.createLogged('m1', {muted: true}), {snap: 'muted'});
        t.expect('m1: tabs.onCreated tells the sound, tabs.onUpdated repeats it, then the resolve (BEHAVIOR-CREATE-TABS.md §65)', t.sequence(), mutedLines('m1', {index: 2}));

        await t.step('tabs.create(m2, {muted: true, discarded: true})', () => t.createLogged('m2', {muted: true, discarded: true}), {snap: 'muted and discarded'});
        t.expect('m2: the same for a tab born discarded (§65)', t.sequence(), mutedLines('m2', {index: 3, discarded: true, url: t.tabUrl('m2')}));

        await t.step('tabs.create(m3, {muted: false})  // the control', () => t.createLogged('m3', {muted: false}), {snap: 'not muted'});
        t.expect('m3: no update of the sound (§65)', t.sequence(), t.createLines('m3', {index: 4}));

        await t.noteFresh(['m1', 'm2', 'm3']);
        t.expect('the sound once quiet (§65)', [await mutedOnceQuiet('m1'), await mutedOnceQuiet('m2'), await mutedOnceQuiet('m3')], [mutedInfo, mutedInfo, {muted: false}]);
        t.expectRow('not muted', ['a*', 'b', '➕m1', '➕m2', '➕m3']);
    },
},

{
    id: 'R44.07',
    title: 'the active tab closes, its opener set by tabs.create of an ACTIVE tab while a third tab was active: which tab takes the focus',
    async run(t) {
        await childScene(t, {active: true});
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.removeLogged(['c'], 'tabs.remove(c)  // created active with openerTabId: p while x was active, closed right away', {next: 'p'});
        t.note(FOCUS_AFTER_CLOSE);
        t.expectRow('after', ['p*', 'x', 'y']);
    },
},

{
    id: 'R44.08',
    title: 'the active tab closes, created active by tabs.create while its opener was the active tab, the shape of a link opened in a new tab in front: which tab takes the focus',
    async run(t) {
        await childScene(t, {active: true}, 'p');
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.removeLogged(['c'], 'tabs.remove(c)  // created active with openerTabId: p while p was active, closed right away', {next: 'p'});
        t.note('p - the opener, which is the tab that was active before c as well: R44.07 tells the two apart; y - the next visible tab to the right');
        t.expectRow('after', ['p*', 'x', 'y']);
    },
},

{
    id: 'R44.09',
    title: 'the active tab closes, its opener set by tabs.create of an INACTIVE tab that was activated later from a third tab: which tab takes the focus',
    async run(t) {
        await childScene(t, {active: false});
        await t.activate('c');
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.removeLogged(['c'], 'tabs.remove(c)  // created inactive with openerTabId: p while x was active, then activated', {next: 'p'});
        t.note(FOCUS_AFTER_CLOSE);
        t.expectRow('after', ['p*', 'x', 'y']);
    },
},

{
    id: 'R44.10',
    title: 'the active tab closes, created active while its opener was the active tab, after a switch to another tab and back: which tab takes the focus',
    async run(t) {
        await childScene(t, {active: true}, 'p');
        await t.activate('x');
        await t.activate('c');
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.removeLogged(['c'], 'tabs.remove(c)  // created active with openerTabId: p while p was active; x was activated, then c again', {next: 'y'});
        t.note(`${FOCUS_AFTER_CLOSE}. With p in R44.08 and another tab here, the switch made the browser forget the tab c came from`);
        t.expectRow('before', ['p', 'x', 'c→p*', 'y']);
        t.expectRow('after', ['p', 'x', 'y*']);
    },
},

{
    id: 'R44.11',
    title: 'the active tab closes, its opener set by tabs.update: on a tab that was active already, and on a tab activated after it - which tab takes the focus',
    async run(t) {
        await t.scene(['p', 'x', 'c1', 'y', 'c2', 'z']);
        await t.activate('x');
        await t.activate('c1');
        await t.setOpeners([['c1', 'p']]);
        await t.requireScene(['p', 'x', 'c1→p*', 'y', 'c2', 'z']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.removeLogged(['c1'], 'tabs.remove(c1)  // c1 was activated from x, then tabs.update set c1 → p', {snap: 'c1 closed', next: 'y'});

        await t.step('tabs.update(x, {active: true}); tabs.update(c2, {openerTabId: p}); tabs.update(c2, {active: true})', async () => {
            await t.activate('x', {settle: false});
            await t.setOpener('c2', 'p');
            await t.activate('c2', {settle: false});
        }, {snap: 'x active, c2 → p set, then c2 activated'});

        await t.removeLogged(['c2'], 'tabs.remove(c2)  // c2 → p was set while x was active, then c2 was activated', {snap: 'c2 closed', next: 'z'});
        t.note('after c1: p - the opener takes the focus, x - the tab that was active before c1, y - the right neighbour; after c2: p - the opener, x - the tab that was active before c2, z - the right neighbour');

        t.expectRow('c1 closed', ['p', 'x', 'y*', 'c2', 'z']);
        t.expectRow('x active, c2 → p set, then c2 activated', ['p', 'x', 'y', 'c2→p*', 'z']);
        t.expectRow('c2 closed', ['p', 'x', 'y', 'z*']);
    },
},

{
    id: 'R44.12',
    title: 'the active tab closes while its opener is HIDDEN: which tab takes the focus',
    async run(t) {
        await childScene(t, {active: true});
        await t.hide(['p']);
        await t.requireScene(['p(h)', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.removeLogged(['c'], 'tabs.remove(c)  // its opener p is hidden', {next: 'y'});
        t.note('p - the hidden opener is activated, with or without {hidden: false}; y - the next visible tab to the right; x - the tab that was active before c, the nearest visible one to the left as well: R44.07 tells which of the two it is');
        t.expectRow('after', ['p(h)', 'x', 'y*']);
    },
},

{
    id: 'R44.13',
    title: 'the active tab and its opener close in ONE tabs.remove: which tab takes the focus, and is the opener activated on the way',
    async run(t) {
        await childScene(t, {active: true});
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.removeLogged(['c', 'p'], 'tabs.remove([c, p])  // the active tab first, its opener second', {next: 'y', removed: ['p', 'c']});
        t.note('a tabs.onActivated of p in the log - the opener took the focus before it closed; y - the right neighbour of c; x - the tab that was active before c');
        t.expectRow('after', ['x', 'y*']);
    },
},

{
    id: 'R44.14',
    title: 'relatedAfterCurrent - a SECOND tab created without an index for one opener: right after the opener or after the tab it opened before; after a tab without a link was created right after the opener, and after a switch of the active tab',
    async run(t) {
        await withSetting(t, 'relatedAfterCurrent');
        await t.scene(['p', 'a', 'b']);

        t.watch(['tabs.onCreated', 'tabs.onMoved', 'tabs.onActivated'], {updatedKeys: []});
        await t.snap('before');

        const child = name => t.createLogged(name, {openerTabId: t.id('p')});

        await t.step('tabs.create(c1, {openerTabId: p})  // no index, the first tab of p', () => child('c1'), {snap: 'first'});
        await t.step('tabs.create(c2, {openerTabId: p})  // no index, the second tab of p', () => child('c2'), {snap: 'second'});
        await t.step('tabs.create(f, {index: 1})  // a tab without an opener, created right after p', () => t.createLogged('f', {index: 1}), {snap: 'a tab without a link after the opener'});
        await t.step('tabs.create(c3, {openerTabId: p})  // no index, the third tab of p', () => child('c3'), {snap: 'third'});
        await t.step('tabs.update(a, {active: true}); tabs.update(p, {active: true})  // the active tab changed and came back', async () => {
            await t.activate('a', {settle: false});
            await t.activate('p', {settle: false});
        }, {snap: 'after a switch'});
        await t.step('tabs.create(c4, {openerTabId: p})  // no index, the first tab of p since the switch', () => child('c4'), {snap: 'fourth'});

        t.note('a new tab of p right after p - the opener alone places it; after the last tab p opened - the browser remembers that tab; the row after the switch tells whether a switch of the active tab makes it forget');
        t.note('c3 comes after f was created: its row tells what such a create does to the place of the next tab of p, and not whether f does it by standing after p or by having been created');

        t.expectRow('first', ['p*', '➕c1→p', 'a', 'b']);
        t.expectRow('second', ['p*', '➕c1→p', '➕c2→p', 'a', 'b']);
        t.expectRow('a tab without a link after the opener', ['p*', '➕f', '➕c1→p', '➕c2→p', 'a', 'b']);
        t.expectRow('third', ['p*', '➕f', '➕c1→p', '➕c2→p', '➕c3→p', 'a', 'b']);
        t.expectRow('fourth', ['p*', '➕c4→p', '➕f', '➕c1→p', '➕c2→p', '➕c3→p', 'a', 'b']);
    },
},

{
    id: 'R44.15',
    title: 'tabs.remove of the last VISIBLE tab of the window in focus, a hidden tab is left: the resolve against the events of the window that closes, and the window that takes the focus',
    async run(t) {
        const {third} = await threeWindows(t, ['v', 'h']);

        await browser.tabs.hide(t.id('h'));
        t.require('setup: h is hidden', (await browser.tabs.get(t.id('h'))).hidden, 'tabs.hide left h visible');

        t.watch(WINDOW_WATCH, {updatedKeys: WINDOW_KEYS});
        await t.snapAll('before');

        await closeWindowLogged(t, {
            label: 'tabs.remove(v)  // the last visible tab of third, the window in focus',
            windowId: third,
            close: () => browser.tabs.remove(t.id('v')),
            resolved: 'tabs.remove resolved',
            lines: [
                'tabs.remove resolved',
                'tabs.onRemoved  v  isWindowClosing:true  [third]',
                'tabs.onRemoved  h  isWindowClosing:true  [third]',
                'windows.onRemoved  third',
                'windows.onFocusChanged  none',
                'windows.onFocusChanged  scene',
            ],
            inFocus: 'scene',
        });
        t.note(FOCUS_AFTER_WINDOW);
        t.expectRow('after (third)', ['closed']);
    },
},

{
    id: 'R44.16',
    title: 'windows.remove of the window in focus: the resolve against tabs.onRemoved, windows.onRemoved and windows.onFocusChanged, and the window that takes the focus',
    async run(t) {
        const {third} = await threeWindows(t);

        t.watch(WINDOW_WATCH, {updatedKeys: WINDOW_KEYS});
        await t.snapAll('before');

        await closeWindowLogged(t, {
            label: 'windows.remove(third)  // the window in focus',
            windowId: third,
            close: () => browser.windows.remove(third),
            resolved: 'windows.remove resolved',
            lines: [
                'tabs.onRemoved  t1  isWindowClosing:true  [third]',
                'windows.onRemoved  third',
                'windows.remove resolved',
                'windows.onFocusChanged  none',
                'windows.onFocusChanged  scene',
            ],
            inFocus: 'scene',
        });
        t.note(FOCUS_AFTER_WINDOW);
        t.expectRow('after (third)', ['closed']);
    },
},

{
    id: 'R44.17',
    title: 'windows.remove of a window that is NOT in focus: the resolve against its events, and whether the focus is told at all',
    async run(t) {
        const {second} = await threeWindows(t);

        t.watch(WINDOW_WATCH, {updatedKeys: WINDOW_KEYS});
        await t.snapAll('before');

        await closeWindowLogged(t, {
            label: 'windows.remove(second)  // third is in focus',
            windowId: second,
            close: () => browser.windows.remove(second),
            resolved: 'windows.remove resolved',
            lines: [
                'tabs.onRemoved  s1  isWindowClosing:true  [second]',
                'windows.onRemoved  second',
                'windows.remove resolved',
            ],
            inFocus: 'third',
        });
        t.expectRow('after (second)', ['closed']);
    },
},

{
    id: 'R44.18',
    title: 'windows.update with focused: a window that takes the focus, one that has it already, and focused: false - windows.onFocusChanged against the resolve',
    async run(t) {
        const {second} = await threeWindows(t);

        t.watch(['windows.onFocusChanged'], {updatedKeys: []});
        await t.snapAll('before');

        const answered = 'windows.update resolved  the answer tells focused:true';

        // events - the windows.onFocusChanged the recorded fact gives before the resolve
        const update = async (label, focused, what, events) => {
            await t.step(label, async () => {
                const win = await browser.windows.update(second, {focused});

                t.record('windows.update resolved', `the answer tells focused:${win.focused}`);
            }, {snap: false});

            const inFocus = await t.inFocusOnceQuiet();

            t.note(`${what} - in focus once quiet: ${inFocus}`);
            t.expect(`${what}: the events, the resolve and the window in focus (BEHAVIOR-CREATE-TABS.md §67)`, [...t.sequence(), inFocus], [...events, answered, 'second']);
        };

        await update('windows.update(second, {focused: true})  // third is in focus', true, 'after focused: true', ['windows.onFocusChanged  second']);
        await update('windows.update(second, {focused: true})  // the same call again', true, 'after the same call again', []);
        await update('windows.update(second, {focused: false})  // after the two calls above', false, 'after focused: false', []);
    },
},

windowBirth('R44.19', SCENE_URL, 'pages of the add-on', ['{status: loading, url: about:blank}']),
windowBirth('R44.20', NETWORK_URL, 'pages of the network', []),

{
    id: 'R44.21',
    title: 'MANUAL: the user closes the ACTIVE tab with Ctrl+W, its opener set by tabs.create while a third tab was active - which tab takes the focus',
    async run(t) {
        await childScene(t, {active: true});
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.userCloses('Click into the scene window so tab c (the active one) has focus and press Ctrl+W', 'p');
        t.note(FOCUS_AFTER_CLOSE);
        t.expectRow('after', ['p*', 'x', 'y']);
    },
},

{
    id: 'R44.22',
    title: 'MANUAL: the user closes the ACTIVE tab with Ctrl+W, its opener set by tabs.update after it was activated from a third tab - which tab takes the focus',
    async run(t) {
        await t.scene(['p', 'x', 'c', 'y']);
        await t.activate('x');
        await t.activate('c');
        await t.setOpeners([['c', 'p']]);
        await t.requireScene(['p', 'x', 'c→p*', 'y']);

        t.watch(CLOSE_WATCH, {updatedKeys: CLOSE_KEYS});
        await t.snap('before');

        await t.userCloses('Click into the scene window so tab c (the active one) has focus and press Ctrl+W', 'y');
        t.note(FOCUS_AFTER_CLOSE);
        t.expectRow('after', ['p', 'x', 'y*']);
    },
},

];
