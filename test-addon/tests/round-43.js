import {LOAD_WAIT, SETTLE_TIMEOUT} from '../constants.js';
import {wait, until} from '../test.js';
import {NotificationsTest, SPECS, ICON} from '../notifications.js';

export const note = `Round 43 - browser.notifications the way the add-on uses it (notification.js): type basic, a
title, a message and an icon. The alert is the system's, the browser only asks for it, so what the
browser tells of the END of an alert is the question of every test. Every notification of the round
carries an icon, as the add-on's do: the browser reads the icon before it asks the system for the
alert, and that wait is where an alert can be cleared or replaced before it is shown.
notifications.create (R43.01): the id it resolves with - without an id, with an empty one, with a
name; notifications.onShown against the resolve, with the icon and without one; what getAll() keeps
of the options; a create with buttons. The ids of a create without one count from the start of the
background, so the test checks that they follow each other, not which they are.
notifications.clear of a shown notification (R43.02): does notifications.onClosed come, before the
resolve of clear() or after it, with which arguments; what a second clear resolves with.
R43.03-R43.07 put two alerts under one id and end with a look at the screen: the events carry the
id alone, so only the titles tell which of the two alerts is left. clear(id) awaited and create(id)
right at its resolve, the first alert shown - the shape of notification.js (R43.03); create(id) over
a shown notification, no clear before it (R43.04); create(id) and clear(id) right at its resolve,
before the alert is shown (R43.05); create, clear, create with one id, nothing awaited in between
but the resolves - notification.js called twice at once (R43.06); two creates with one id back to
back, which leave an alert the browser does not list, removed by the user at the end of the test
(R43.07). R43.08-R43.11 are MANUAL, the user acts on the alert: a click on the body of its banner
(R43.08) and of its entry in the notification center (R43.09) - is notifications.onClicked followed
by notifications.onClosed, is the notification still listed; the close button of the banner
(R43.10); the alert left alone until its banner is gone, then removed from the notification center
(R43.11). The log keeps the order in which the page got the events and the resolves of its calls,
and an expectation compares that order. getAll() is read right at the resolve of the call under
test, once nothing moves and LOAD_WAIT later; a test with a look reads it once more after the
answer, when the banner time of the system has passed; R43.02 reads no later than LOAD_WAIT. A test
of R43.08-R43.11 ends with a clear of its notification, whose result says whether the browser still
listed it. The expectations are the facts of BEHAVIOR-NOTIFICATIONS.md 1-11: those of Windows with
the alerts of the system, the notifications of the browser allowed there and no "do not disturb"
mode on; R43.08 asks which alerts the browser shows. Every notification the browser still lists is
cleared when a test ends. Needs the notifications permission.`;

export const testClass = NotificationsTest;

const withoutIcon = title => ({type: 'basic', title, message: 'STG behavior tests'});
const options = (title, extra = {}) => ({...withoutIcon(title), iconUrl: ICON, ...extra});

// the options of a notification as getAll() gives them: every key that is there, undefined told from null
const shownOptions = kept => kept
    ? Object.entries(kept).map(([key, value]) => `${key}: ${value === undefined ? 'undefined' : JSON.stringify(value)}`).join(', ')
    : 'not listed';

// what getAll() keeps for a notification made with type, title, message and maybe an icon (BEHAVIOR-NOTIFICATIONS.md §1)
const keptOptions = (title, iconUrl) => `appIconMaskUrl: null, contextMessage: null, eventTime: null, iconUrl: ${JSON.stringify(iconUrl)}, imageUrl: null, isClickable: null, items: null, message: "STG behavior tests", priority: null, progress: null, title: ${JSON.stringify(title)}, type: "basic"`;

const later = `${LOAD_WAIT} ms later`;

// what a run that crashed left listed is cleared and told, then the events are watched
async function begin(t) {
    const left = await t.clearListed();

    if (left.length) {
        t.note(`cleaned up before the test - ${left.length} notification(s) an earlier run left listed`);
        await t.settled();
    }

    t.watch(SPECS);
}

// notifications.onShown of the id has come and nothing moves; a system that never tells it is told in a note
async function waitShown(t, id) {
    if (!await until(() => t.shown.has(id))) {
        t.note(`no notifications.onShown for "${id}" within ${SETTLE_TIMEOUT} ms`);
    }

    await t.settled();
}

// a notification on the screen, the scene of a test: its create is an action with its events, and
// the test goes on only once the alert is shown and the browser lists it
async function show(t, id, title) {
    t.act(`notifications.create(${JSON.stringify(id)}, options)`);
    await t.call('create()', () => browser.notifications.create(id, options(title)));
    await waitShown(t, id);

    const ids = await t.listed('after quiet');

    t.require(`"${id}" is listed once it is shown`, ids.includes(id), `listed: ${ids.join(', ') || 'nothing'}`);
    t.expect(`"${id}": create() resolves, then notifications.onShown comes (BEHAVIOR-NOTIFICATIONS.md §2)`, t.sequence(), [
        `create()  resolved "${id}"`,
        `notifications.onShown  "${id}"`,
        `getAll()  after quiet: ${id}`,
    ]);
}

// the list right at the resolve of the last call, once nothing moves, and LOAD_WAIT later
async function readings(t) {
    await t.listed('at the resolve');
    await t.settled();
    await t.listed('after quiet');
    await wait(LOAD_WAIT);
    await t.listed(later);
}

// a look at what is left of the two alerts asked for under one id, once the banner time of the system has
// passed, and the list at that moment
async function lookAtTwo(t, first, second) {
    await t.ask(`Two alerts were asked for, "${first}" and then "${second}". Wait until no banner is on the screen, then open the notification center of the system. Which of the two came up as a banner at any moment of the test, and which are in the notification center now? E.g. T.visualAnswer('banner: both; center: the second') - name "none", "the first", "the second" or "both" for each`);

    return t.listed('after the answer');
}

// the end of a test of a gesture: the list once nothing moves and LOAD_WAIT later, then a clear of the
// notification - true when the browser still listed it; told - what the browser told of the gesture,
// isListed - whether the notification is still listed after it
async function readAfterGesture(t, id, {told, isListed, fact}) {
    const shown = isListed ? id : 'nothing';

    await t.settled();
    await t.listed('after the answer');
    await wait(LOAD_WAIT);
    await t.listed(later);

    t.expect(`"${id}": what the browser tells of the gesture, and the list after it (${fact})`, t.sequence(), [
        ...told,
        `getAll()  after the answer: ${shown}`,
        `getAll()  ${later}: ${shown}`,
    ]);

    t.act(`notifications.clear(${JSON.stringify(id)})  // true: the browser still listed it`);
    await t.call('clear()', () => browser.notifications.clear(id));
    await t.settled();

    t.expect(`"${id}": the clear at the end (${fact})`, t.sequence(), isListed
        ? [`notifications.onClosed  "${id}", true`, 'clear()  resolved true']
        : ['clear()  resolved false']);
}

export const tests = [

{
    id: 'R43.01',
    title: 'notifications.create - the id it resolves with: without one, with an empty one, with a name; notifications.onShown against the resolve, with an icon and without; what getAll() keeps of the options; a create with buttons',
    async run(t) {
        await begin(t);

        t.act('notifications.create(options)  // no id');
        const {value: first} = await t.call('create()', () => browser.notifications.create(options('R43.01: no id')));
        await waitShown(t, first);
        t.expect('no id: create() resolves with an id, then notifications.onShown comes (BEHAVIOR-NOTIFICATIONS.md §1, §2)', t.sequence(), [`create()  resolved "${first}"`, `notifications.onShown  "${first}"`]);

        t.act('notifications.create("", options)  // an empty id');
        const {value: second} = await t.call('create()', () => browser.notifications.create('', options('R43.01: an empty id')));
        await waitShown(t, second);
        t.expect('an empty id: the same (§1, §2)', t.sequence(), [`create()  resolved "${second}"`, `notifications.onShown  "${second}"`]);
        t.expect('the ids of the two creates without one are decimal numbers that follow each other (§1)', [first, second].every(id => /^\d+$/.test(id)) && Number(second) === Number(first) + 1, true);

        t.act('notifications.create("named", options)');
        await t.call('create()', () => browser.notifications.create('named', options('R43.01: a name')));
        await waitShown(t, 'named');
        t.expect('a name: create() resolves with it, then notifications.onShown comes (§1, §2)', t.sequence(), ['create()  resolved "named"', 'notifications.onShown  "named"']);

        t.act('notifications.create("no-icon", {type, title, message})  // no iconUrl');
        await t.call('create()', () => browser.notifications.create('no-icon', withoutIcon('R43.01: no icon')));
        await waitShown(t, 'no-icon');
        t.expect('no icon: notifications.onShown comes before the resolve of create() (§2)', t.sequence(), ['notifications.onShown  "no-icon"', 'create()  resolved "no-icon"']);

        t.act('notifications.create("with-buttons", {...options, buttons: [{title: "a button"}]})');
        await t.call('create()', () => browser.notifications.create('with-buttons', options('R43.01: with buttons', {buttons: [{title: 'a button'}]})));
        await t.settled();
        await t.listed('after quiet');
        t.expect('buttons: the call throws, nothing is listed for it (§1)', t.sequence(), [
            'create()  threw: Type error for parameter options (Property "buttons" is unsupported by Firefox) for notifications.create.',
            `getAll()  after quiet: ${first}, ${second}, named, no-icon`,
        ]);

        const all = await browser.notifications.getAll();

        for (const id of ['named', 'no-icon', 'with-buttons']) {
            t.note(`the options getAll() keeps for "${id}": ${shownOptions(all[id])}`);
        }

        t.expect('the options getAll() keeps: every key, one that was not given is null (§1)', [shownOptions(all.named), shownOptions(all['no-icon'])], [
            keptOptions('R43.01: a name', ICON),
            keptOptions('R43.01: no icon', null),
        ]);
    },
},

{
    id: 'R43.02',
    title: 'notifications.clear of a shown notification - does notifications.onClosed come, before the resolve of clear() or after it, with which arguments; what getAll() lists at the resolve, after quiet and later; what a second clear resolves with',
    async run(t) {
        await begin(t);
        await show(t, 'cleared', 'R43.02: cleared by the add-on');

        t.act('notifications.clear("cleared")');
        await t.call('clear()', () => browser.notifications.clear('cleared'));
        await readings(t);
        t.expect('notifications.onClosed comes before the resolve of clear(), the list is empty at the resolve (BEHAVIOR-NOTIFICATIONS.md §3)', t.sequence(), [
            'notifications.onClosed  "cleared", true',
            'clear()  resolved true',
            'getAll()  at the resolve: nothing',
            'getAll()  after quiet: nothing',
            `getAll()  ${later}: nothing`,
        ]);

        t.act('notifications.clear("cleared")  // again');
        await t.call('clear()', () => browser.notifications.clear('cleared'));
        await t.settled();
        t.expect('a second clear resolves false and tells nothing (§3)', t.sequence(), ['clear()  resolved false']);
    },
},

{
    id: 'R43.03',
    title: 'MANUAL (a look): the first alert shown, clear(id) awaited, then create(id) with the same id right at its resolve, the shape of notification.js - which events come, whether the id stays listed, and which of the two alerts is left on the screen',
    async run(t) {
        await begin(t);
        await show(t, 'again', 'R43.03: the first');

        t.act('await notifications.clear("again"); await notifications.create("again", options)  // nothing else awaited in between');
        await t.call('clear()', () => browser.notifications.clear('again'));
        await t.call('create()', () => browser.notifications.create('again', options('R43.03: the second')));
        await readings(t);
        t.expect('one notifications.onClosed, of the first alert; the second is shown and stays listed (BEHAVIOR-NOTIFICATIONS.md §5)', t.sequence(), [
            'notifications.onClosed  "again", true',
            'clear()  resolved true',
            'create()  resolved "again"',
            'getAll()  at the resolve: again',
            'notifications.onShown  "again"',
            'getAll()  after quiet: again',
            `getAll()  ${later}: again`,
        ]);

        t.expect('still listed once the banner time has passed (§5)', await lookAtTwo(t, 'R43.03: the first', 'R43.03: the second'), ['again']);
    },
},

{
    id: 'R43.04',
    title: 'MANUAL (a look): create(id) over a notification that is shown, no clear before it - is the end of the first alert told, is the second one shown, whether the id stays listed, and which of the two alerts is left on the screen',
    async run(t) {
        await begin(t);
        await show(t, 'replaced', 'R43.04: the first');

        t.act('notifications.create("replaced", options)  // over the shown one');
        await t.call('create()', () => browser.notifications.create('replaced', options('R43.04: the second')));
        await readings(t);
        t.expect('notifications.onClosed of the first alert comes before the resolve of the create; the second is shown and stays listed (BEHAVIOR-NOTIFICATIONS.md §6)', t.sequence(), [
            'notifications.onClosed  "replaced", true',
            'create()  resolved "replaced"',
            'getAll()  at the resolve: replaced',
            'notifications.onShown  "replaced"',
            'getAll()  after quiet: replaced',
            `getAll()  ${later}: replaced`,
        ]);

        t.expect('still listed once the banner time has passed (§6)', await lookAtTwo(t, 'R43.04: the first', 'R43.04: the second'), ['replaced']);
    },
},

{
    id: 'R43.05',
    title: 'MANUAL (a look): create(id), then clear(id) right at its resolve, before the alert is shown - what clear resolves with, whether notifications.onShown and notifications.onClosed still come, and whether the cleared alert comes up on the screen all the same',
    async run(t) {
        await begin(t);

        t.act('await notifications.create("early", options); await notifications.clear("early")  // nothing else awaited in between');
        await t.call('create()', () => browser.notifications.create('early', options('R43.05: cleared before it was shown')));
        await t.call('clear()', () => browser.notifications.clear('early'));
        await readings(t);
        t.expect('clear() resolves true, notifications.onClosed comes after it, notifications.onShown never (BEHAVIOR-NOTIFICATIONS.md §4)', t.sequence(), [
            'create()  resolved "early"',
            'clear()  resolved true',
            'notifications.onClosed  "early", true',
            'getAll()  at the resolve: nothing',
            'getAll()  after quiet: nothing',
            `getAll()  ${later}: nothing`,
        ]);

        await t.ask('One alert was asked for and cleared at once, "R43.05: cleared before it was shown". Wait until no banner is on the screen, then open the notification center of the system. Did it come up as a banner, and is it in the notification center now? E.g. T.visualAnswer(\'banner: no; center: no\')');
        t.expect('nothing is listed once the banner time has passed (§4)', await t.listed('after the answer'), []);
    },
},

{
    id: 'R43.06',
    title: 'MANUAL (a look): create(id), clear(id), create(id) with one id, each right at the resolve of the one before - notification.js called twice at once: which events come, whether the id stays listed, and which of the two alerts is left on the screen',
    async run(t) {
        await begin(t);

        t.act('await notifications.create("twice", options); await notifications.clear("twice"); await notifications.create("twice", options)  // nothing else awaited in between');
        await t.call('create()', () => browser.notifications.create('twice', options('R43.06: the first')));
        await t.call('clear()', () => browser.notifications.clear('twice'));
        await t.call('create()', () => browser.notifications.create('twice', options('R43.06: the second')));
        await readings(t);
        t.expect('the first alert is never shown, its notifications.onClosed comes after the resolve of clear(); the second is shown and stays listed (BEHAVIOR-NOTIFICATIONS.md §4, §5)', t.sequence(), [
            'create()  resolved "twice"',
            'clear()  resolved true',
            'notifications.onClosed  "twice", true',
            'create()  resolved "twice"',
            'getAll()  at the resolve: twice',
            'notifications.onShown  "twice"',
            'getAll()  after quiet: twice',
            `getAll()  ${later}: twice`,
        ]);

        t.expect('still listed once the banner time has passed (§5)', await lookAtTwo(t, 'R43.06: the first', 'R43.06: the second'), ['twice']);
    },
},

{
    id: 'R43.07',
    title: 'MANUAL (a look): two creates with one id back to back, the second right at the resolve of the first, before the first alert is shown - which events come, whether the id stays listed, which of the two alerts is left on the screen, and what the browser tells when the user removes it',
    async run(t) {
        await begin(t);

        t.act('await notifications.create("doubled", options); await notifications.create("doubled", options)  // nothing else awaited in between');
        await t.call('create()', () => browser.notifications.create('doubled', options('R43.07: the first')));
        await t.call('create()', () => browser.notifications.create('doubled', options('R43.07: the second')));
        await readings(t);
        t.expect('the id is listed at the resolve; then notifications.onClosed comes and the id leaves the list, though notifications.onShown of the second alert follows (BEHAVIOR-NOTIFICATIONS.md §7)', t.sequence(), [
            'create()  resolved "doubled"',
            'create()  resolved "doubled"',
            'getAll()  at the resolve: doubled',
            'notifications.onClosed  "doubled", true',
            'notifications.onShown  "doubled"',
            'getAll()  after quiet: nothing',
            `getAll()  ${later}: nothing`,
        ]);

        t.expect('nothing is listed once the banner time has passed (§7)', await lookAtTwo(t, 'R43.07: the first', 'R43.07: the second'), []);

        t.act('the user removes the alert the browser does not list from the notification center');
        await t.ask('Remove the entry "R43.07: the second" from the notification center of the system with its close button, do not click its body. If there is no such entry, do nothing. Then answer what you did: T.visualAnswer(\'removed\') or T.visualAnswer(\'nothing to remove\')');
        await t.settled();
        await t.listed('after the answer');
        t.expect('the end of the alert the browser does not list is still told (BEHAVIOR-NOTIFICATIONS.md §11)', t.sequence(), [
            'notifications.onClosed  "doubled", true',
            'getAll()  after the answer: nothing',
        ]);
    },
},

{
    id: 'R43.08',
    title: 'MANUAL: the user clicks the body of the BANNER of the alert - is notifications.onClicked followed by notifications.onClosed, is the notification still listed after the click; and which alerts the browser shows, those of the system or its own',
    async run(t) {
        await begin(t);

        await t.ask('When you answer, an alert "R43.08: CLICK this banner" comes up. Wait a second once it is there, then click the BODY of its banner while it is on the screen, not its close button. Answer with anything to start, e.g. T.visualAnswer(\'ok\')');
        await show(t, 'clicked-banner', 'R43.08: CLICK this banner');

        t.act('the user clicks the body of the banner of "clicked-banner"');
        await t.ask('After the click, open the notification center of the system. Is the alert "R43.08: CLICK this banner" there? T.visualAnswer(\'gone\') or T.visualAnswer(\'still in the notification center\'); T.visualAnswer(\'missed the banner\') when it went away before the click');
        await t.ask('What do the alerts of this round look like: notifications of the system, with an entry in its notification center, or small windows of the browser itself? T.visualAnswer(\'system\') or T.visualAnswer(\'browser\')');

        await readAfterGesture(t, 'clicked-banner', {
            told: ['notifications.onClicked  "clicked-banner"', 'notifications.onClosed  "clicked-banner", true'],
            isListed: false,
            fact: 'BEHAVIOR-NOTIFICATIONS.md §8',
        });
    },
},

{
    id: 'R43.09',
    title: 'MANUAL: the user clicks the body of the entry of the alert in the NOTIFICATION CENTER, the banner gone by itself - is notifications.onClicked followed by notifications.onClosed, is the notification still listed after the click',
    async run(t) {
        await begin(t);
        await show(t, 'clicked-center', 'R43.09: click me in the notification center');

        t.act('the banner of "clicked-center" goes away by itself, then the user clicks the body of its entry in the notification center');
        await t.ask('Do NOT touch the banner "R43.09: click me in the notification center". When it is gone, open the notification center of the system and click the BODY of its entry there, not its close button. Then answer what became of the entry: T.visualAnswer(\'gone\') or T.visualAnswer(\'still there\'); T.visualAnswer(\'never came\') when the notification center had no such entry');

        await readAfterGesture(t, 'clicked-center', {
            told: ['notifications.onClicked  "clicked-center"', 'notifications.onClosed  "clicked-center", true'],
            isListed: false,
            fact: 'BEHAVIOR-NOTIFICATIONS.md §8',
        });
    },
},

{
    id: 'R43.10',
    title: 'MANUAL: the user closes the BANNER of the alert with its close button - does notifications.onClosed come and with which arguments, is the notification still listed, and whether the alert went to the notification center',
    async run(t) {
        await begin(t);

        await t.ask('When you answer, an alert "R43.10: CLOSE this banner" comes up. Wait a second once it is there, then close its banner with its CLOSE BUTTON while it is on the screen, do not click its body. Answer with anything to start, e.g. T.visualAnswer(\'ok\')');
        await show(t, 'closed-banner', 'R43.10: CLOSE this banner');

        t.act('the user closes the banner of "closed-banner" with its close button');
        await t.ask('After the close, open the notification center of the system. Is the alert "R43.10: CLOSE this banner" there? T.visualAnswer(\'gone\') or T.visualAnswer(\'in the notification center\'); T.visualAnswer(\'missed the banner\') when it went away before the close');

        await readAfterGesture(t, 'closed-banner', {told: [], isListed: true, fact: 'BEHAVIOR-NOTIFICATIONS.md §9'});
    },
},

{
    id: 'R43.11',
    title: 'MANUAL: the alert left alone until its banner is gone, then removed from the notification center - what the browser tells when the system takes the banner away by itself, and what when the user removes the entry',
    async run(t) {
        await begin(t);
        await show(t, 'left', 'R43.11: do NOT touch this alert');

        t.act('the alert "left" is left alone until its banner is gone');
        await t.ask('Do NOT touch the alert "R43.11: do NOT touch this alert". Wait until its banner goes away by itself, then open the notification center of the system and answer where the alert is now: T.visualAnswer(\'in the notification center\') or T.visualAnswer(\'nowhere\')');
        await t.settled();
        await t.listed('after the answer');
        t.expect('the banner gone by itself: nothing is told, the notification stays listed (BEHAVIOR-NOTIFICATIONS.md §9)', t.sequence(), ['getAll()  after the answer: left']);

        t.act('the user removes the alert "left" from the notification center');
        await t.ask('If the alert is in the notification center, remove it there with its close button, do not click its body; if it is nowhere, do nothing. Then answer what you did: T.visualAnswer(\'removed\') or T.visualAnswer(\'nothing to remove\')');

        await readAfterGesture(t, 'left', {told: ['notifications.onClosed  "left", true'], isListed: false, fact: 'BEHAVIOR-NOTIFICATIONS.md §10'});
    },
},

];
