import {StorageTest, KEY, shape} from '../storage.js';

export const note = `Round 49 — storage.<area>.get: what the answer holds for every form of its argument, for a key the
area has and for a key it has not. The forms: a string, an array of strings, an object of default values, an object
whose defaults are undefined, no argument at all, null and undefined, the empty array and the empty object. One test
per area: storage.local (R49.01), storage.session (R49.02), storage.sync (R49.03). There is no window scene. In the
event log every call is its own line, and the line under it is the answer by the two keys of the test: a key the
answer has is printed with the type and the value it came with, a key the answer does not have as "absent", a key
present with the value undefined as "undefined undefined". An area may hold keys of other tests, so the answer to a
call without an argument is judged by the two keys of the test alone. The scene, one key written and one that is not
there, is asserted by the event of the write (BEHAVIOR-STORAGE.md §1, §7, §8), not by a read: the reads are the
subject. The expectations are the facts of BEHAVIOR-STORAGE.md §9, the forms the three areas answer alike, and §10,
the default of undefined, which each area answers its own way. The facts behind Storage.get of storage.js, which
hands its argument to the browser as it is.`;

export const testClass = StorageTest;

const ABSENT_KEY = 'testKeyAbsent'; // no test writes it
const STORED = 'stored';
const BY_DEFAULT = 'by default';

// what an object whose default is undefined is answered with, area by area (BEHAVIOR-STORAGE.md §10)
const UNDEFINED_DEFAULT = {
    local: {fact: 'the key that is not there is left out of the answer', answer: {[KEY]: STORED}},
    session: {fact: 'the key that is not there comes with the value undefined', answer: {[KEY]: STORED, [ABSENT_KEY]: undefined}},
    sync: {fact: 'the key that is not there comes with null', answer: {[KEY]: STORED, [ABSENT_KEY]: null}},
};

// an answer by the two keys of the test, in the shape an expectation compares
const describe = answer => [KEY, ABSENT_KEY].map(key => `${key}: ${shape(answer, key)}`);

// one call of get: a line of the log, the answer under it
function read(t, area, argumentText, ...args) {
    return t.step(`storage.${area}.get(${argumentText})`, async () => {
        const answer = await browser.storage[area].get(...args);

        t.record('answer', describe(answer).join('; '));

        return answer;
    });
}

// the scene: KEY holds a value, ABSENT_KEY is not in the area
async function buildScene(t, area) {
    const storage = browser.storage[area];

    t.watch([`storage.${area}.onChanged`]); // the area's own event: the other areas stay out of the log

    await t.step(`storage.${area}.remove([${KEY}, ${ABSENT_KEY}]), then storage.${area}.set({${KEY}: ${JSON.stringify(STORED)}}) - the scene`, async () => {
        await storage.remove([KEY, ABSENT_KEY]);
        await storage.set({[KEY]: STORED});
    });

    const isWritten = t.seen.some(change => change.key === KEY && change.newValue === shape({[KEY]: STORED}, KEY));

    t.require('the key of the scene is written', isWritten, 'no event of the write');
    t.stopWatching();
}

async function forms(t, area) {
    const held = describe({[KEY]: STORED}); // the key that is there with its value, the other one absent
    const none = describe({}); // neither key

    await buildScene(t, area);

    // a string
    t.expect(`${area}: a string - the key that is there comes with its value (BEHAVIOR-STORAGE.md §9)`,
        describe(await read(t, area, JSON.stringify(KEY), KEY)), held);
    t.expect(`${area}: a string - a key that is not there is absent from the answer (§9)`,
        describe(await read(t, area, JSON.stringify(ABSENT_KEY), ABSENT_KEY)), none);

    // an array of strings
    t.expect(`${area}: an array - only the key that is there (§9)`,
        describe(await read(t, area, JSON.stringify([KEY, ABSENT_KEY]), [KEY, ABSENT_KEY])), held);
    t.expect(`${area}: an array of a key that is not there - neither key (§9)`,
        describe(await read(t, area, JSON.stringify([ABSENT_KEY]), [ABSENT_KEY])), none);

    // an object of default values
    {
        const defaults = {[KEY]: BY_DEFAULT, [ABSENT_KEY]: BY_DEFAULT};

        t.expect(`${area}: an object - the key that is there comes with its value, the one that is not with the default of the object (§9)`,
            describe(await read(t, area, JSON.stringify(defaults), defaults)), describe({[KEY]: STORED, [ABSENT_KEY]: BY_DEFAULT}));
    }

    // an object whose defaults are undefined
    {
        const {fact, answer} = UNDEFINED_DEFAULT[area];

        t.expect(`${area}: an object with undefined as the default - ${fact} (§10)`,
            describe(await read(t, area, `{${KEY}: undefined, ${ABSENT_KEY}: undefined}`, {[KEY]: undefined, [ABSENT_KEY]: undefined})), describe(answer));
    }

    // the whole area
    {
        const withoutArgument = await read(t, area, '');
        const withNull = await read(t, area, 'null', null);
        const withUndefined = await read(t, area, 'undefined', undefined);
        const keysOf = answer => Object.keys(answer).toSorted();

        t.expect(`${area}: no argument - the whole area: the key that is there, not the one that is not (§9)`, describe(withoutArgument), held);
        t.expect(`${area}: null - the same (§9)`, describe(withNull), held);
        t.expect(`${area}: undefined - the same (§9)`, describe(withUndefined), held);
        t.expect(`${area}: get(), get(null) and get(undefined) answer with the same keys (§9)`,
            [keysOf(withNull), keysOf(withUndefined)], [keysOf(withoutArgument), keysOf(withoutArgument)]);
    }

    // nothing asked
    t.expect(`${area}: an empty array - an answer with no key at all (§9)`, Object.keys(await read(t, area, '[]', [])), []);
    t.expect(`${area}: an empty object - an answer with no key at all (§9)`, Object.keys(await read(t, area, '{}', {})), []);
}

export const tests = [

{
    id: 'R49.01',
    title: 'storage.local.get: a string, an array, an object of defaults, no argument - what the answer holds for a key that is there and for one that is not',
    run: t => forms(t, 'local'),
},

{
    id: 'R49.02',
    title: 'storage.session.get: the same forms of the argument',
    run: t => forms(t, 'session'),
},

{
    id: 'R49.03',
    title: 'storage.sync.get: the same forms of the argument',
    run: t => forms(t, 'sync'),
},

];
