/*
storage.local of the add-on: the reads of what it holds, the writes, and the events of the keys
(docs/DESIGN-SETTINGS.md §2; how an event is named - docs/DESIGN-MESSAGES.md §6).

on(actions, handler, {skipEqual}) tells of a write: 'added.<key>', 'changed.<key>' or
'removed.<key>' for each of its keys, then 'changed' and 'changed:keys' for the write as a whole.
When each of them comes, without skipEqual and with it, is in the spec `storage`, the scenario
"Every event without skipEqual and with it".
*/

import Listeners from './listeners.js?storage.local.onChanged={"keepAllPending":true,"sharedArgs":true}';
import * as Constants from './constants.js';
import * as StorageUtils from './storage-utils.js';
import Logger from './logger.js';
import {createEmitter} from './channel-utils.js';

export * from './storage-utils.js';

const logger = new Logger('Storage');

const emitter = createEmitter({logger, prefs: ['skipEqual']});

export const {on, off} = emitter;

Listeners.storage.local.onChanged.add(onChanged);

// the context stops hearing the storage until it is loaded anew; the reads and the writes go on
export function unsubscribe() {
    Listeners.storage.local.onChanged.unsubscribe();
}

// what the storage holds; an object of defaults - only for keys that are not data (docs/DESIGN-DATA.md §1)
export async function get(keys = null) {
    const isDefaults = keys !== null && typeof keys === 'object' && !Array.isArray(keys);
    const keyNames = isDefaults ? Object.keys(keys) : keys; // the defaults are not logged: they may be data of the user

    using log = logger.start('get', keyNames);

    if (isDefaults) {
        const dataKeys = keyNames.filter(key => Constants.DATA_KEYS.includes(key));

        if (dataKeys.length) {
            throw log.error('a key of the data has no default:', dataKeys);
        }
    }

    const result = await StorageUtils.nativeGet('local', keys, log);

    return result;
}

export async function set(data) {
    using log = logger.start('set', Object.keys(data));

    // the tabs of non-archived groups live in the browser, not in storage - strip them
    // from the persisted copy only, never by mutating the caller's objects
    if (data.groups) {
        data = {
            ...data,
            groups: data.groups.map(group => group.isArchive ? group : {...group, tabs: []}),
        };
    }

    const result = await browser.storage.local.set(data);

    return result;
}

export function remove(...args) {
    logger.log('remove', args);
    return browser.storage.local.remove(args.flat());
}

export function clear() {
    logger.log('clear');
    return browser.storage.local.clear();
}

// one write, as the browser tells it: the events of its keys, then the batch events
function onChanged(browserChanges) {
    const changes = {}; // key → {key, oldValue, newValue}, the keys an event goes out for
    const realChanges = new Map; // key → whether its value really changed: counted when first asked, kept for this write only

    const isRealChange = key => realChanges.getOrInsertComputed(key, () => isValueChanged(changes[key]));

    for (const [key, browserChange] of Object.entries(browserChanges)) {
        const keyChange = describeKeyChange(key, browserChange);

        if (!keyChange) {
            continue;
        }

        changes[key] = keyChange.change;

        emitter.dispatch({
            action: `${keyChange.kind}.${key}`,
            ...keyChange.change,
        }, handler => !handler.prefs.skipEqual || isRealChange(key));
    }

    const keys = Object.keys(changes);

    if (!keys.length) {
        return;
    }

    dispatchBatch(keys, isRealChange, batchKeys => ({
        action: 'changed',
        changes: Object.fromEntries(batchKeys.map(key => [key, changes[key]])),
    }));
    dispatchBatch(keys, isRealChange, batchKeys => ({
        action: 'changed:keys',
        keys: batchKeys,
    }));
}

// what happened to a key in a write (docs/BEHAVIOR-STORAGE.md §1, §2); nothing for a scalar written again as it was
function describeKeyChange(key, browserChange) {
    const {oldValue, newValue} = browserChange;

    if (!Object.hasOwn(browserChange, 'newValue')) {
        return {kind: 'removed', change: {key, oldValue}};
    }

    if (oldValue === undefined) {
        return {kind: 'added', change: {key, newValue}};
    }

    // an object and an array are never the same one: they come on every write
    if (oldValue === newValue) {
        return null;
    }

    return {kind: 'changed', change: {key, oldValue, newValue}};
}

// for a subscriber with skipEqual (docs/DESIGN-SETTINGS.md §2)
function isValueChanged(change) {
    if (!Object.hasOwn(change, 'oldValue') || !Object.hasOwn(change, 'newValue')) {
        return true;
    }

    return change.oldValue !== change.newValue && JSON.stringify(change.oldValue) !== JSON.stringify(change.newValue);
}

// a batch event: the subscribers without skipEqual get every key of the write, those with it - the keys that really changed
function dispatchBatch(keys, isRealChange, toMessage) {
    let hasSkipEqualHandler = false;

    emitter.dispatch(toMessage(keys), handler => {
        hasSkipEqualHandler ||= Boolean(handler.prefs.skipEqual);

        return !handler.prefs.skipEqual;
    });

    // nobody asked: nothing is compared
    if (!hasSkipEqualHandler) {
        return;
    }

    const changedKeys = keys.filter(isRealChange);

    if (changedKeys.length) {
        emitter.dispatch(toMessage(changedKeys), handler => handler.prefs.skipEqual);
    }
}
