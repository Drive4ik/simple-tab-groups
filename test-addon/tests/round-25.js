import {STORAGE_PAGE_URL} from '../constants.js';
import {until} from '../test.js';
import {openedWindows, sceneUrl} from '../tabs.js';
import {StorageTest, KEY, deliveredLine, shape} from '../storage.js';

export const note = `Round 25 — storage.onChanged: what the change object carries when a key of storage.local is
written for the FIRST time (no previous value), written again with the same value, changed, and
removed, and whether the two listeners the API offers, storage.onChanged (with areaName) and
storage.local.onChanged, report the same. In the event log every action is its own line and the
events under it are the ones it caused; no line under an action means no event. "absent" means the
property is not on the change object at all, a property present with the value undefined prints
as "undefined undefined". The facts behind Storage.isChangedKey in storage-utils.js. One test per value
type: boolean (R25.01), string (R25.02), number (R25.03), array (R25.04), object (R25.05).
Then the same event seen from a page of the add-on (storage-page.html in a window of its own; its
events stand in the log as "page storage.onChanged", stamped with the clock of the page): a write by
the background and a write by the page, delivered to both contexts (R25.06); the order of the two
events and of the resolve of storage.local.set in the context that writes — the background, then the
page — for the first write, a change and the same value again (R25.07); two writes of one key back to
back with no await between them — the order of the events in each context and the value
storage.local.get reads at the end: two writes of the background, two writes of the page, then one of
the background and one of the page right after it (R25.08). The page lines of the log stand in the
order their reports reached the background, with the clock of the page; the order inside the page is
the one the checks print. The expectations of R25.06–R25.08 are the facts of BEHAVIOR-STORAGE.md §4–§6,
the facts behind a settings module that mirrors the storage by its events. Then the sequence of R25.01
and of R25.05 for the two other areas, each with storage.onChanged and the onChanged of the area itself:
storage.session (R25.09) and storage.sync (R25.10); an event that carries no key at all is printed as
"no keys". Their expectations are the facts of BEHAVIOR-STORAGE.md §7 and §8.`;

const PAGE = 'page';
const SPECS = ['storage.onChanged', 'storage.local.onChanged'];
const WRITES = [['the first write', 'first'], ['a changed value', 'second'], ['the same value again', 'second']];

const shown = value => `${typeof value} ${JSON.stringify(value)}`;

// the two listeners of a storage area: the common one and the area's own
const specsOf = area => ['storage.onChanged', `storage.${area}.onChanged`];

// one delivery of each of the two listeners of an area; storage.onChanged names the area, the area's own listener names none
const deliveries = (area, change = {}) => specsOf(area).map(spec => deliveredLine({spec, area: spec === 'storage.onChanged' ? area : null, ...change}));

// the same change object from both listeners (BEHAVIOR-STORAGE.md §3)
function both(keys, oldValue, newValue, area = 'local') {
    return deliveries(area, {keys, oldValue, newValue});
}

// the storage page in a window of its own: its reports come by runtime.sendMessage - the events of
// the key with the clock of the page, and the answers to the actions the test asks of it
class StoragePageTest extends StorageTest {
    constructor(options) {
        super(options);
        this.page = null; // {win, ready, seen}; seen - the events the page reported since the last action
    }

    act(text) {
        super.act(text);

        if (this.page) {
            this.page.seen = [];
        }
    }

    async openPage() {
        const page = this.page = {win: null, ready: false, seen: []};

        const handler = message => {
            if (message?.storagePage !== PAGE) {
                return;
            }

            if (message.ready) {
                page.ready = true;
                return;
            }

            page.seen.push(message);
            this.bump();

            const tag = message.areaName ? `areaName:${message.areaName}  ` : '';

            this.record(`page ${message.event}`, `${KEY}  ${tag}keys:[${message.keys.join(', ')}]  oldValue: ${message.oldValue}  newValue: ${message.newValue}`, message.at - this.t0);
        };

        browser.runtime.onMessage.addListener(handler);
        this.listeners.push({target: browser.runtime.onMessage, handler});

        const win = await browser.windows.create({url: sceneUrl(PAGE, STORAGE_PAGE_URL)});

        page.win = win.id;
        openedWindows.add(win.id);

        this.require('the storage page reported ready', await until(() => page.ready), 'no report from the page');
    }

    // what the page delivered for the last action, in the shape of delivered()
    pageDelivered() {
        return this.page.seen.map(({event, areaName, keys, oldValue, newValue}) => deliveredLine({spec: event, area: areaName, keys, oldValue, newValue}));
    }

    // an action of the page; what comes back is what the page answered. Not `ask`: that is the 👁️ question of Test
    askPage(action, data = {}) {
        return browser.runtime.sendMessage({to: PAGE, action, ...data});
    }

    // a write of the page, settled once the page reported both events of it; the resolve of the write
    // stands in the order the page keeps, not in the event log: the log holds the page lines in the
    // order their reports arrived, and a reply and a report are not ordered against each other
    async pageSet(value) {
        await this.askPage('set', {value});
        await this.pageReported(2);
    }

    // the page reported that many events since the last action, or the settle timeout ran out
    pageReported(count) {
        return until(() => this.page.seen.length >= count);
    }

    async close() {
        if (this.page?.win) {
            await browser.windows.remove(this.page.win).catch(() => {});
            openedWindows.delete(this.page.win);
        }

        await super.close();
    }
}

export const testClass = StoragePageTest;

async function requireAbsent(t, area = 'local') {
    t.require('the key is absent before the test', !Object.hasOwn(await browser.storage[area].get(KEY), KEY), 'a previous run left it behind');
}

// the order of the events of the key and of the resolves of the writes in the background, the way the page keeps its own
function trackOrder(t) {
    const order = [];

    for (const [spec, event] of [['storage.onChanged', browser.storage.onChanged], ['storage.local.onChanged', browser.storage.local.onChanged]]) {
        const handler = changes => {
            if (Object.hasOwn(changes, KEY)) {
                order.push(`${spec} newValue: ${shape(changes[KEY], 'newValue')}`);
            }
        };

        event.addListener(handler);
        t.listeners.push({target: event, handler});
    }

    return order;
}

// a write of the background; its resolve is marked in the order and in the event log
async function backgroundSet(t, order, value) {
    await browser.storage.local.set({[KEY]: value});

    order.push(`set ${JSON.stringify(value)} resolved`);
    t.record(`storage.local.set ${JSON.stringify(value)}`, 'resolved');
}

// the two events of one write and the resolve of one write, as the orders print them
const events = value => [`storage.onChanged newValue: ${shown(value)}`, `storage.local.onChanged newValue: ${shown(value)}`];
const resolved = value => `set ${JSON.stringify(value)} resolved`;

// the facts of an area, one per step of the sequence, and the two things storage.sync does its own way:
// whether a removal of an absent key delivers an event with no keys, and whether the first write
// carries oldValue, present as undefined (BEHAVIOR-STORAGE.md §1, §2, §7, §8)
const FACTS = {
    local: {
        absentFires: false,
        firstOldValue: true,
        absent: 'a removal of an absent key fires nothing (BEHAVIOR-STORAGE.md §1)',
        first: 'the first write carries oldValue present as undefined (§1)',
        same: 'the same value again still fires, with equal oldValue and newValue (§2)',
        changed: 'a changed value carries both (§1)',
        removed: 'a removal carries no newValue at all (§1)',
    },
    session: {
        absentFires: false,
        firstOldValue: true,
        absent: 'storage.session: a removal of an absent key fires nothing (BEHAVIOR-STORAGE.md §7)',
        first: 'storage.session: the first write carries oldValue present as undefined (§7)',
        same: 'storage.session: the same value again still fires, with equal oldValue and newValue (§7)',
        changed: 'storage.session: a changed value carries both (§7)',
        removed: 'storage.session: a removal carries no newValue at all (§7)',
    },
    sync: {
        absentFires: true,
        firstOldValue: false,
        absent: 'storage.sync: a removal of an absent key fires an event with no keys (BEHAVIOR-STORAGE.md §8)',
        first: 'storage.sync: the first write carries no oldValue at all (§8)',
        same: 'storage.sync: the same value again still fires, with equal oldValue and newValue (§8)',
        changed: 'storage.sync: a changed value carries both (§8)',
        removed: 'storage.sync: a removal carries no newValue at all (§8)',
    },
};

async function sequence(t, first, second, area = 'local') {
    const storage = browser.storage[area];
    const specs = specsOf(area);
    const facts = FACTS[area];

    await requireAbsent(t, area);

    t.watch(specs);

    await t.step(`storage.${area}.remove(${KEY}) while the key is absent`, () => storage.remove(KEY));
    t.expect(facts.absent, t.delivered(), facts.absentFires ? deliveries(area) : []);

    await t.step(`storage.${area}.set({${KEY}: ${JSON.stringify(first)}}) - the first write`, () => storage.set({[KEY]: first}));
    t.expect(facts.first, t.delivered(), facts.firstOldValue ? both(['oldValue', 'newValue'], 'undefined undefined', shown(first), area) : both(['newValue'], 'absent', shown(first), area));

    await t.step(`storage.${area}.set({${KEY}: ${JSON.stringify(first)}}) - the same value again, a fresh copy`, () => storage.set({[KEY]: structuredClone(first)}));
    t.expect(facts.same, t.delivered(), both(['oldValue', 'newValue'], shown(first), shown(first), area));

    await t.step(`storage.${area}.set({${KEY}: ${JSON.stringify(second)}}) - a changed value`, () => storage.set({[KEY]: second}));
    t.expect(facts.changed, t.delivered(), both(['oldValue', 'newValue'], shown(first), shown(second), area));

    await t.step(`storage.${area}.remove(${KEY})`, () => storage.remove(KEY));
    t.expect(facts.removed, t.delivered(), both(['oldValue'], shown(second), 'absent', area));
}

// a boolean and an object, the two ends of R25.01-R25.05, for an area other than storage.local
async function areaSequences(t, area) {
    await sequence(t, true, false, area);
    t.stopWatching();
    await sequence(t, {a: 1}, {a: 2}, area);
}

export const tests = [

{
    id: 'R25.01',
    title: 'a boolean key: first write, the same value again, a change, removal - what storage.onChanged reports',
    run: t => sequence(t, true, false),
},

{
    id: 'R25.02',
    title: 'a string key: first write, the same value again, a change, removal',
    run: t => sequence(t, 'first', 'second'),
},

{
    id: 'R25.03',
    title: 'a number key: first write, the same value again, a change, removal',
    run: t => sequence(t, 1, 2),
},

{
    id: 'R25.04',
    title: 'an array key: first write, the same content in a NEW array again, a change, removal',
    run: t => sequence(t, [1, 2], [1, 2, 3]),
},

{
    id: 'R25.05',
    title: 'an object key: first write, the same content in a NEW object again, a change, removal',
    run: t => sequence(t, {a: 1}, {a: 2}),
},

{
    id: 'R25.06',
    title: 'a page of the add-on listens too: a write by the background and a write by the page, as storage.onChanged and storage.local.onChanged deliver them to the background and to the page',
    async run(t) {
        await requireAbsent(t);
        await t.openPage();

        t.watch(SPECS);

        // the page lines are compared sorted: the order of its two reports on the way to the background is not the subject here, R25.07 measures the order inside the page
        await t.step(`storage.local.set({${KEY}: "background"}) by the background - the first write`, async () => {
            await browser.storage.local.set({[KEY]: 'background'});
            await t.pageReported(2);
        });
        t.expect('the background gets the first write (§1)', t.delivered(), both(['oldValue', 'newValue'], 'undefined undefined', shown('background')));
        t.expect('the page gets the same change objects for the write of the background', t.pageDelivered().toSorted(), both(['oldValue', 'newValue'], 'undefined undefined', shown('background')).toSorted());

        await t.step(`storage.local.set({${KEY}: "page"}) by the page`, () => t.pageSet('page'));
        t.expect('the background gets the write of the page', t.delivered(), both(['oldValue', 'newValue'], shown('background'), shown('page')));
        t.expect('the page gets its own write', t.pageDelivered().toSorted(), both(['oldValue', 'newValue'], shown('background'), shown('page')).toSorted());
    },
},

{
    id: 'R25.07',
    title: 'the order of storage.onChanged, storage.local.onChanged and the resolve of storage.local.set in the context that writes - the background, then the page: the first write, a change, the same value again',
    async run(t) {
        await requireAbsent(t);
        await t.openPage();

        t.watch(SPECS);

        const order = trackOrder(t);

        for (const [what, value] of WRITES) {
            await t.step(`storage.local.set({${KEY}: ${JSON.stringify(value)}}) by the background - ${what}`, () => backgroundSet(t, order, value));
            t.expect(`background, ${what}: the resolve of set comes first, then storage.onChanged, then storage.local.onChanged (BEHAVIOR-STORAGE.md §5)`, order, [resolved(value), ...events(value)]);
            order.length = 0;
        }

        await t.step(`storage.local.remove(${KEY}) - the key is absent again for the first write of the page`, () => browser.storage.local.remove(KEY));
        await t.askPage('order'); // the page forgets the events of the writes of the background and of the removal

        for (const [what, value] of WRITES) {
            await t.step(`storage.local.set({${KEY}: ${JSON.stringify(value)}}) by the page - ${what}`, () => t.pageSet(value));
            t.expect(`page, ${what}: the resolve of set comes first, then the two events (§5)`, (await t.askPage('order')).order, [resolved(value), ...events(value)]);
        }
    },
},

{
    id: 'R25.08',
    title: 'two writes of one key back to back with no await between them: the order of the events in the background and in the page, and the value storage.local.get reads at the end - two writes of the background, two writes of the page, then one of the background and one of the page right after it',
    async run(t) {
        await requireAbsent(t);
        await t.openPage();

        t.watch(SPECS);

        const order = trackOrder(t);

        // the orders both contexts kept against the recorded ones, and what the storage holds against the last write
        const check = async (label, {background, page, last}) => {
            const pageOrder = (await t.askPage('order')).order;
            const {[KEY]: value} = await browser.storage.local.get(KEY);

            t.expect(`${label}: the order in the background (BEHAVIOR-STORAGE.md §6)`, order, background);
            t.expect(`${label}: the order in the page (§6)`, pageOrder, page);
            t.expect(`${label}: storage.local.get reads the last written value (§6)`, shown(value), shown(last));

            order.length = 0;
        };

        await t.step(`storage.local.set({${KEY}: 1}); storage.local.set({${KEY}: 2}) by the background, no await between`, () => Promise.all([
            backgroundSet(t, order, 1),
            backgroundSet(t, order, 2),
        ]));
        await check('two writes of the background', {
            background: [resolved(1), ...events(1), resolved(2), ...events(2)],
            page: [...events(1), ...events(2)],
            last: 2,
        });

        await t.step(`storage.local.set({${KEY}: 3}); storage.local.set({${KEY}: 4}) by the page, no await between`, () => t.askPage('setTwice', {values: [3, 4]}));
        await check('two writes of the page', {
            background: [...events(3), ...events(4)],
            page: [resolved(3), ...events(3), resolved(4), ...events(4)],
            last: 4,
        });

        // the write of the page starts once the message has reached it: the background is always first, one message apart
        await t.step(`storage.local.set({${KEY}: "background"}) by the background, and set({${KEY}: "page"}) by the page right after it`, () => Promise.all([
            backgroundSet(t, order, 'background'),
            t.pageSet('page'),
        ]));
        await check('a write of the background and a write of the page', {
            background: [resolved('background'), ...events('background'), ...events('page')],
            page: [...events('background'), resolved('page'), ...events('page')],
            last: 'page',
        });
    },
},

{
    id: 'R25.09',
    title: 'storage.session: a boolean key and an object key - first write, the same value again, a change, removal, as storage.onChanged and storage.session.onChanged report them',
    run: t => areaSequences(t, 'session'),
},

{
    id: 'R25.10',
    title: 'storage.sync: a boolean key and an object key - first write, the same value again, a change, removal, as storage.onChanged and storage.sync.onChanged report them',
    run: t => areaSequences(t, 'sync'),
},

];
