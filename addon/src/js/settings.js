/*
The owner of the settings of the add-on (docs/DESIGN-SETTINGS.md): a mirror of their keys in the
storage, the one way to save them, and the events of their changes.

get(key) is synchronous and frozen, copy(key) is its deep copy for the code that edits a value in
place. save(changes) is for any code of the add-on, in the background and on a page. on() tells
of real changes only, 'changed.<key>', 'changed' and 'changed:keys': when each of them comes is in
the spec `settings`, the scenario "Every event of a setting".

One instance in a context: the module is imported without a query, and its state is its
variables. Nothing here is awaited above the subscription to the storage.
*/

import * as Constants from './constants.js';
import * as Storage from './storage.js';
import Logger from './logger.js';
import {createEmitter} from './channel-utils.js';
import {isDataVersionCurrent} from './version-utils.js';

const logger = new Logger('Settings'); // writes the names of the keys only, never a value

export const KEYS = Constants.ALL_OPTION_KEYS;

const settingKeys = new Set(KEYS);

const emitter = createEmitter({
    logger,
    actions: ['changed', 'changed:keys', ...KEYS.map(key => 'changed.' + key)],
});

export const {on, off} = emitter;

let values = {}; // the mirror: the settings the storage holds, frozen
let pending = {}; // the changes of the write being told, until its batch event

// the subscription stands before the read: a write that comes during the read is not lost
Storage.on(KEYS.flatMap(key => ['added.' + key, 'changed.' + key]), onKeyChanged, {skipEqual: true});
Storage.on('changed:keys', onKeysChanged);

// what an event brought meanwhile is newer than what was read (docs/BEHAVIOR-STORAGE.md §6)
await Storage.get(KEYS).then(setOlderValues);

// without a key - all the settings
export function get(key) {
    if (key === undefined) {
        return values;
    }

    assertSettingKey(key);

    return values[key];
}

export function copy(key) {
    return structuredClone(get(key));
}

// answers whether it wrote: false - the data in the storage is not of the format of the add-on (docs/DESIGN-SETTINGS.md §4)
export async function save(changes) {
    if (changes === null || typeof changes !== 'object' || Array.isArray(changes)) {
        throw logger.error('save: the changes are not an object of settings');
    }

    Object.keys(changes).forEach(assertSettingKey);

    using log = logger.start('save', Object.keys(changes));

    changes = structuredClone(changes); // a copy of its own: the objects of the caller do not get into the mirror

    const {version} = await Storage.get('version');

    if (!isDataVersionCurrent(version)) {
        log.warn('refused: the data in the storage is not of the format of the add-on', {version});
        return false;
    }

    await Storage.set(changes);

    setNewerValues(changes); // at once: the event of this write comes later (docs/BEHAVIOR-STORAGE.md §5)

    return true;
}

function assertSettingKey(key) {
    if (!settingKeys.has(key)) {
        throw logger.error(`"${key}" is not a setting`);
    }
}

// older than the mirror: they fill only the keys the mirror has not got yet
function setOlderValues(olderValues) {
    values = Object.freeze({
        ...deepFreeze(olderValues),
        ...values,
    });
}

// newer than the mirror: they replace its keys
function setNewerValues(newerValues) {
    values = Object.freeze({
        ...values,
        ...deepFreeze(newerValues),
    });
}

function deepFreeze(value) {
    if (value !== null && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

// the value of a setting changed in the storage: the mirror follows, the change waits for the end of the write
function onKeyChanged({action, ...change}) {
    setNewerValues({[change.key]: change.newValue});

    pending[change.key] = change;
}

// the batch event of the storage is the end of a write: the mirror holds the whole write by now, and the subscribers
// are told - of every key, then of the write as one (docs/DESIGN-SETTINGS.md §3)
function onKeysChanged() {
    const changes = pending;
    const keys = Object.keys(changes);

    if (!keys.length) {
        return;
    }

    pending = {};

    logger.log('changed', keys);

    for (const change of Object.values(changes)) {
        emitter.dispatch({
            action: 'changed.' + change.key,
            ...change,
        });
    }

    emitter.dispatch({action: 'changed', changes});
    emitter.dispatch({action: 'changed:keys', keys});
}
