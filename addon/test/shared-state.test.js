// shared-state.js: one state for all the instances of a module in a context (docs/DESIGN-MODULES.md §2), and the modules
// that stand on it.

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';

describe('shared-state.js: one state for all the instances of a module in a context', () => {
    test('two calls with one key, create gives a promise: create is called once and with no arguments, both calls wait for one object', async t => {
        const {default: sharedState} = await launch(t).addon.background().import('/js/shared-state.js');
        const state = {};
        const createCalls = [];

        async function create(...args) {
            createCalls.push(args);

            return state;
        }

        const first = sharedState('test', create);
        const second = sharedState('test', create);

        assert.deepEqual(createCalls, [[]]);
        assert.equal(await first, state);
        assert.equal(await second, state);
    });

    test('in the background a second queue "Groups" throws: the state of queue-core.js is one for every instance of the module, as before', async t => {
        const profile = launch(t);
        const background = profile.addon.background();

        await background.import('/background.js');
        await profile.settled();

        const {default: Queue} = await background.import('/js/queue.js');
        const AnotherQueueCore = await background.import('/js/queue-core.js?another-instance');

        assert.throws(() => new Queue('Groups'), /queue "Groups" already exists/);
        assert.throws(() => AnotherQueueCore.registerQueue('Groups'), /queue "Groups" already exists/);
    });

    test('the background imports containers.js and containers.js?add-listeners at once, a container is removed: the handler of Containers.onChanged set through the first instance is called', async t => {
        const profile = launch(t, {containers: [{name: 'Work', icon: 'briefcase', color: 'orange'}]});
        const background = profile.addon.background();
        const [Containers] = await Promise.all([
            background.import('/js/containers.js'),
            background.import('/js/containers.js?add-listeners'),
        ]);
        const [cookieStoreId] = Object.keys(Containers.query());
        let changedCalls = 0;

        Containers.onChanged(() => changedCalls++);

        await background.browser.contextualIdentities.remove(cookieStoreId);
        await profile.settled();

        assert.equal(changedCalls, 1);
        assert.deepEqual(background.uncaught, []);
    });

    // the event of a container comes before the answer of the call that made it (docs/BEHAVIOR-CREATE-TABS.md §71): the
    // rename of a new temporary container meets its intermediate name still in the memory of the add-on
    test('the background has both instances of containers.js, a temporary container is created: no subscriber of Containers.onChanged is called', async t => {
        const profile = launch(t);
        const background = profile.addon.background();
        const [Containers] = await Promise.all([
            background.import('/js/containers.js'),
            background.import('/js/containers.js?add-listeners'),
        ]);
        let changedCalls = 0;

        Containers.onChanged(() => changedCalls++);

        const temporary = await Containers.createTemporary();

        await profile.settled();

        assert.equal(Containers.isTemporary(temporary.cookieStoreId), true);
        assert.equal(changedCalls, 0);
        assert.deepEqual(background.uncaught, []);
    });
});
