// json.js: the native JSON, but a circular reference is left out instead of a throw (the header of addon/src/js/json.js).

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';

// the module under the name `Json`: `JSON` here stays the native one, the tests compare the two
const importJson = t => launch(t).addon.background().import('/js/json.js');

describe('json.js: the native JSON, but a circular reference is left out', () => {
    test('a value without a cycle gives what the native JSON gives: undefined, a function and a symbol at the top and inside, toJSON, space', async t => {
        const Json = await importJson(t);
        const values = [
            undefined, null, 0, '', 'text', true, () => {}, Symbol('symbol'),
            {}, [], [undefined, () => {}, Symbol('symbol'), null],
            {a: undefined, b: () => {}, c: Symbol('symbol'), d: null},
            {date: new Date(0), nested: {list: [1, {deep: true}]}},
            {toJSON: () => ({viaToJSON: true})},
            {toJSON: () => undefined},
        ];

        for (const value of values) {
            assert.equal(Json.stringify(value), JSON.stringify(value));
            assert.equal(Json.stringify(value, null, 4), JSON.stringify(value, null, 4));
        }
    });

    test('an object met twice without a cycle stays in both places', async t => {
        const Json = await importJson(t);
        const shared = {a: 1};
        const value = {first: shared, second: shared, list: [shared, shared]};

        assert.equal(Json.stringify(value), JSON.stringify(value));
        assert.deepEqual(Json.clone(value), {first: {a: 1}, second: {a: 1}, list: [{a: 1}, {a: 1}]});
    });

    test('a circular reference is left out where the native JSON throws: the key of an object goes, the item of an array becomes null', async t => {
        const Json = await importJson(t);
        const loop = {name: 'loop'};
        const parent = {name: 'parent', children: []};
        const child = {name: 'child', parent};
        const list = [1];

        loop.itself = loop;
        parent.children.push(child, child);
        list.push(list);

        assert.throws(() => JSON.stringify(loop), TypeError);
        assert.equal(Json.stringify(loop), '{"name":"loop"}');
        assert.equal(Json.stringify(parent), '{"name":"parent","children":[{"name":"child"},{"name":"child"}]}');
        assert.equal(Json.stringify(list), '[1,null]');
        assert.equal(Json.stringify({first: loop, second: loop}), '{"first":{"name":"loop"},"second":{"name":"loop"}}');
    });

    test('a replacer function gets the same this, keys and values as with the native JSON, and what it gives is what is written', async t => {
        const Json = await importJson(t);
        const value = {a: [1, {b: 2}], c: 'text'};

        // a replacer that doubles the numbers and keeps every call of it: what held the key, the key, the value
        function doubleNumbers(calls) {
            return function (key, keyValue) {
                calls.push({holder: this, key, keyValue});

                return typeof keyValue === 'number' ? keyValue * 2 : keyValue;
            };
        }

        const nativeCalls = [];
        const moduleCalls = [];

        assert.equal(Json.stringify(value, doubleNumbers(moduleCalls)), JSON.stringify(value, doubleNumbers(nativeCalls)));
        assert.equal(moduleCalls.length, nativeCalls.length);

        for (const [index, moduleCall] of moduleCalls.entries()) {
            const nativeCall = nativeCalls[index];

            assert.equal(moduleCall.key, nativeCall.key);
            assert.equal(moduleCall.keyValue, nativeCall.keyValue);

            // the first holder is an object JSON makes around the value, a new one at every call
            if (index === 0) {
                assert.deepEqual(moduleCall.holder, nativeCall.holder);
            } else {
                assert.equal(moduleCall.holder, nativeCall.holder);
            }
        }
    });

    test('a replacer that is an array is refused with an error that names it', async t => {
        const Json = await importJson(t);

        assert.throws(() => Json.stringify({a: 1, b: 2}, ['a']), {name: 'TypeError', message: /replacer.*array/});
    });

    test('clone: a value JSON has no text for gives undefined, a copy shares no object with the value', async t => {
        const Json = await importJson(t);
        const value = {list: [{a: 1}]};
        const copy = Json.clone(value);

        assert.equal(Json.clone(undefined), undefined);
        assert.equal(Json.clone(() => {}), undefined);
        assert.equal(Json.clone(Symbol('symbol')), undefined);
        assert.equal(Json.clone(null), null);
        assert.deepEqual(copy, value);
        assert.notEqual(copy.list[0], value.list[0]);
    });
});
