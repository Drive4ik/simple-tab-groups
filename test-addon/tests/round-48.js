import {Test} from '../test.js';

export const note = `Round 48 - the events of a container against the resolve of the call that caused them:
contextualIdentities.onCreated against the resolve of create(), onUpdated against the resolve of
update(), onRemoved against the resolve of remove(). The log keeps the order in which the background
got the events and the resolves of its own calls: a call is a line of the log, written right at its
resolve. Each call alone, with a pause between them (R48.01). The two calls
Containers.createTemporary of STG makes for a temporary container - a container with an intermediate
name, renamed right at the resolve of its creation, nothing awaited in between: one container
(R48.02), five in a row with no pause (R48.03), three at once (R48.04). The facts behind onUpdated of
containers.js of STG: it tells its own new temporary container by the intermediate name the
container still has in the memory of the add-on when the event comes, so the question is whether
onUpdated comes before update() resolves and writes the final name there, and whether onCreated
comes before update() is called. A container is printed by the name the test gave it and never by
its cookieStoreId; a container of somebody else is not printed. The expectations are the facts of
BEHAVIOR-CREATE-TABS.md 71. Every container a test made is removed when it ends. Needs the cookies
and contextualIdentities permissions.`;

const NAME_PREFIX = 'stg-test-48 ';
const SPECS = ['contextualIdentities.onCreated', 'contextualIdentities.onUpdated', 'contextualIdentities.onRemoved'];
const LOOK = {color: 'blue', icon: 'fingerprint'};

const CREATE = 'contextualIdentities.create';
const UPDATE = 'contextualIdentities.update';
const REMOVE = 'contextualIdentities.remove';

const fullName = name => NAME_PREFIX + name;
const isOwn = identity => identity.name.startsWith(NAME_PREFIX);

class ContainerEventsTest extends Test {
    // a container event counts against the quiet window, the way tab events do in TabsTest
    onEvent(spec, args, updatedKeys) {
        this.bump();
        super.onEvent(spec, args, updatedKeys);
    }

    eventFormatters() {
        return {
            'contextualIdentities.': ([{contextualIdentity}]) => isOwn(contextualIdentity) ? contextualIdentity.name.slice(NAME_PREFIX.length) : null,
        };
    }

    // there is no state table for containers: the action goes into the event log as its own line, so the
    // events and the resolves that follow are read under the action that caused them; the line is written
    // ahead of the action, so sequence() starts after it
    act(text) {
        this.record('action', text, 0);
        super.act(text);
    }

    // a call as a line of the log, written right at its resolve; name - the container as the call leaves it
    async call(spec, name, run) {
        const result = await run();

        this.record(spec, `${name}  resolved`);

        return result;
    }

    // every container of the round the browser still has; the names of the removed ones
    async removeOwn() {
        const own = (await browser.contextualIdentities.query({})).filter(isOwn);

        for (const identity of own) {
            await browser.contextualIdentities.remove(identity.cookieStoreId).catch(() => {});
        }

        return own.map(identity => identity.name);
    }

    async close() {
        await this.removeOwn();
    }
}

export const testClass = ContainerEventsTest;

// what a run that crashed left behind is removed and told, then the events are watched
async function begin(t) {
    t.require('contextualIdentities API present', Boolean(browser.contextualIdentities), 'the cookies and contextualIdentities permissions are missing from the manifest');

    const left = await t.removeOwn();

    if (left.length) {
        t.note(`cleaned up before the test - ${left.length} container(s) an earlier run left behind`);
        await t.settled();
    }

    t.watch(SPECS);
}

// the two lines of a call as sequence() gives them, in the order of the fact: the event of the container, then the resolve
const linesOfCall = (event, call, name) => [`contextualIdentities.${event}  ${name}`, `${call}  ${name}  resolved`];

// the two calls Containers.createTemporary of STG makes: a container with an intermediate name, renamed right
// at the resolve of its creation, nothing awaited in between
async function makeTemporary(t, role) {
    const identity = await t.call(CREATE, `${role} intermediate`, () => browser.contextualIdentities.create({name: fullName(`${role} intermediate`), ...LOOK}));

    return t.call(UPDATE, `${role} final`, () => browser.contextualIdentities.update(identity.cookieStoreId, {name: fullName(`${role} final`)}));
}

// the four lines of a container made by makeTemporary. update() is called in the same run as the resolve of
// create(), so onCreated ahead of that resolve is onCreated ahead of the call of update()
const linesOfTemporary = role => [
    ...linesOfCall('onCreated', CREATE, `${role} intermediate`),
    ...linesOfCall('onUpdated', UPDATE, `${role} final`),
];

export const tests = [

{
    id: 'R48.01',
    title: 'contextualIdentities.create, update and remove, each alone and with a pause between them - where the event of the call stands against its resolve',
    async run(t) {
        await begin(t);

        const identity = await t.step('contextualIdentities.create({name: a})', () => t.call(CREATE, 'a', () => browser.contextualIdentities.create({name: fullName('a'), ...LOOK})), {snap: false});

        t.expect('onCreated comes before create() resolves (BEHAVIOR-CREATE-TABS.md §71)', t.sequence(), linesOfCall('onCreated', CREATE, 'a'));

        await t.step('contextualIdentities.update(a, {name: b})', () => t.call(UPDATE, 'b', () => browser.contextualIdentities.update(identity.cookieStoreId, {name: fullName('b')})), {snap: false});

        t.expect('onUpdated comes before update() resolves (§71)', t.sequence(), linesOfCall('onUpdated', UPDATE, 'b'));

        await t.step('contextualIdentities.remove(b)', () => t.call(REMOVE, 'b', () => browser.contextualIdentities.remove(identity.cookieStoreId)), {snap: false});

        t.expect('onRemoved comes before remove() resolves (§71)', t.sequence(), linesOfCall('onRemoved', REMOVE, 'b'));
    },
},

{
    id: 'R48.02',
    title: 'the two calls of Containers.createTemporary of STG - create with an intermediate name, update to the final one right at the resolve of create: one container',
    async run(t) {
        await begin(t);

        await t.step('create({name: t1 intermediate}), then update(t1, {name: t1 final}) right at its resolve', () => makeTemporary(t, 't1'), {snap: false});

        t.expect('onCreated comes before create() resolves, so before update() is called, and onUpdated before update() resolves (BEHAVIOR-CREATE-TABS.md §71)', t.sequence(), linesOfTemporary('t1'));
    },
},

{
    id: 'R48.03',
    title: 'the same two calls for five containers in a row, no pause between them - the shape of tabs created one by one in temporary containers',
    async run(t) {
        const roles = ['r1', 'r2', 'r3', 'r4', 'r5'];

        await begin(t);

        await t.step('five times in a row: create({name: rN intermediate}), then update(rN, {name: rN final}) right at its resolve', async () => {
            for (const role of roles) {
                await makeTemporary(t, role);
            }
        }, {snap: false});

        t.expect('the four lines of every container, pair by pair (BEHAVIOR-CREATE-TABS.md §71)', t.sequence(), roles.flatMap(linesOfTemporary));
    },
},

{
    id: 'R48.04',
    title: 'the same two calls for three containers at once - the calls of one container interleave with those of the others',
    async run(t) {
        const roles = ['p1', 'p2', 'p3'];

        await begin(t);

        await t.step('three at once: create({name: pN intermediate}), then update(pN, {name: pN final}) right at its resolve', () => Promise.all(roles.map(role => makeTemporary(t, role))), {snap: false});

        const lines = t.sequence();

        // how the containers interleave is not the fact: every container keeps the order of its own four lines
        for (const role of roles) {
            const own = linesOfTemporary(role);

            t.expect(`${role} keeps the order of its own four lines (BEHAVIOR-CREATE-TABS.md §71)`, lines.filter(line => own.includes(line)), own);
        }

        t.expect('no line but those of the three containers', lines.length, roles.length * 4);
    },
},

];
