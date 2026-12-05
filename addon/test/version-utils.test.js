// version-utils.js: the version of the data against the version of the add-on (the header of addon/src/js/migration.js).

import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const ADDON_MAJOR = Number.parseInt(MANIFEST.version, 10);

describe('version-utils.js: the version of the data against the version of the add-on', () => {
    test('isDataVersionCurrent: true for the major of the manifest, false for a newer major, an older one, a text that is no version and no version at all', async t => {
        const {isDataVersionCurrent} = await launch(t).addon.background().import('/js/version-utils.js');

        // with the manifest of 6.x: 6.0, 7.0, 5.6, abc, undefined
        const versions = [`${ADDON_MAJOR}.0`, `${ADDON_MAJOR + 1}.0`, `${ADDON_MAJOR - 1}.6`, 'abc', undefined];

        assert.deepEqual(versions.map(isDataVersionCurrent), [true, false, false, false, false]);
    });
});
