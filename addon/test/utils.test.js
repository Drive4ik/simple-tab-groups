// utils.js: `isDeepEqual`, whether two values are equal as data (the comment of the function in addon/src/js/utils.js).

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';

const importUtils = t => launch(t).addon.background().import('/js/utils.js');

describe('utils.js: `isDeepEqual`, two values are equal as data', () => {
    test('primitives are equal when they are one value: a number is not its text, zero is not false, an empty text is not null', async t => {
        const {isDeepEqual} = await importUtils(t);

        for (const value of [0, 1, '', 'text', true, false, null, undefined]) {
            assert.equal(isDeepEqual(value, value), true);
        }

        assert.equal(isDeepEqual(1, '1'), false);
        assert.equal(isDeepEqual(0, false), false);
        assert.equal(isDeepEqual('', null), false);
        assert.equal(isDeepEqual('a', 'b'), false);
    });

    test('objects with the same keys in another order are equal, at any depth', async t => {
        const {isDeepEqual} = await importUtils(t);

        assert.equal(isDeepEqual({a: 1, b: 2}, {b: 2, a: 1}), true);
        assert.equal(isDeepEqual({list: [{a: 1, b: {c: 3, d: 4}}]}, {list: [{b: {d: 4, c: 3}, a: 1}]}), true);
        assert.equal(isDeepEqual({a: 1, b: 2}, {b: 2, a: 3}), false);
        assert.equal(isDeepEqual({list: [{a: 1, b: {c: 3, d: 4}}]}, {list: [{b: {d: 5, c: 3}, a: 1}]}), false);
        assert.equal(isDeepEqual({a: 1}, {a: 1, b: 2}), false);
    });

    test('a key whose value is undefined equals the absence of the key', async t => {
        const {isDeepEqual} = await importUtils(t);

        assert.equal(isDeepEqual({a: 1, b: undefined}, {a: 1}), true);
        assert.equal(isDeepEqual({a: 1}, {a: 1, b: undefined}), true);
        assert.equal(isDeepEqual({a: {b: undefined}}, {a: {}}), true);
        assert.equal(isDeepEqual({a: undefined, b: 2}, {c: undefined, b: 2}), true);
        assert.equal(isDeepEqual({a: 1, b: null}, {a: 1}), false);
        assert.equal(isDeepEqual({a: undefined}, {b: 1}), false);
    });

    test('arrays are equal by the order of their items: the same items in another order are not equal', async t => {
        const {isDeepEqual} = await importUtils(t);

        assert.equal(isDeepEqual([1, 2, 3], [1, 2, 3]), true);
        assert.equal(isDeepEqual([{a: 1, b: 2}, 'text'], [{b: 2, a: 1}, 'text']), true);
        assert.equal(isDeepEqual([1, 2, 3], [3, 2, 1]), false);
        assert.equal(isDeepEqual([1, 2], [1, 2, 3]), false);
        assert.equal(isDeepEqual([], []), true);
    });

    test('an array and an object are not equal, with the same keys too', async t => {
        const {isDeepEqual} = await importUtils(t);

        assert.equal(isDeepEqual([], {}), false);
        assert.equal(isDeepEqual({}, []), false);
        assert.equal(isDeepEqual(['a'], {0: 'a'}), false);
    });

    test('null equals only null: not undefined, not an empty object, not an empty array', async t => {
        const {isDeepEqual} = await importUtils(t);

        assert.equal(isDeepEqual(null, null), true);
        assert.equal(isDeepEqual(null, undefined), false);
        assert.equal(isDeepEqual(null, {}), false);
        assert.equal(isDeepEqual({}, null), false);
        assert.equal(isDeepEqual([], null), false);
    });
});
