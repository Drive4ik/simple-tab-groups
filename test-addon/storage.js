import {Test} from './test.js';

export const KEY = 'testKey';
export const AREAS = ['local', 'session', 'sync'];
export const NO_KEYS = 'no keys'; // an event whose changes object is empty

// the change object property as the browser delivered it: absent, or its type and value -
// a property present with the value undefined prints as "undefined undefined"; shared with the
// storage page of round-25, so a page and the background print a change the same way
export const shape = (change, prop) => prop in change ? `${typeof change[prop]} ${JSON.stringify(change[prop])}` : 'absent';

// one delivery in the shape an expectation compares: the listener, the area storage.onChanged named
// (null for the onChanged of an area, which names none), and the change, or "no keys"
export function deliveredLine({spec, area = null, keys = null, oldValue, newValue}) {
    const change = keys ? `keys:[${keys.join(', ')}] oldValue: ${oldValue} newValue: ${newValue}` : NO_KEYS;

    return `${spec}: ${area ? `areaName:${area} ` : ''}${change}`;
}

export class StorageTest extends Test {
    constructor(options) {
        super(options);
        this.seen = []; // the change objects delivered since the last action, as printed
    }

    // a storage event counts against the quiet window, the way tab events do in TabsTest
    onEvent(spec, args, updatedKeys) {
        this.bump();
        super.onEvent(spec, args, updatedKeys);
    }

    eventFormatters() {
        const formatters = {
            'storage.onChanged': ([changes, areaName]) => this.formatChanges('storage.onChanged', changes, areaName),
        };

        for (const area of AREAS) {
            const spec = `storage.${area}.onChanged`;

            formatters[spec] = ([changes]) => this.formatChanges(spec, changes);
        }

        return formatters;
    }

    // area - what storage.onChanged named as its second argument. An event may come with no key in it
    // at all: it is a delivery as well, printed and kept as "no keys"
    formatChanges(spec, changes, area = null) {
        const tag = area === null ? '' : `areaName:${area}  `;

        if (!Object.keys(changes).length) {
            this.seen.push({spec, area});

            return `${tag}${NO_KEYS}`;
        }

        return Object.entries(changes).map(([key, change]) => {
            const seen = {spec, area, key, keys: Object.keys(change), oldValue: shape(change, 'oldValue'), newValue: shape(change, 'newValue')};

            this.seen.push(seen);

            return `${seen.key}  ${tag}keys:[${seen.keys.join(', ')}]  oldValue: ${seen.oldValue}  newValue: ${seen.newValue}`;
        }).join('; ');
    }

    // there is no state table for storage: the action goes into the event log as its own line,
    // so the events that follow are read under the action that caused them; the line is written ahead of
    // the action, so sequence() starts after it
    act(text) {
        this.record('action', text, 0);
        super.act(text);
        this.seen = [];
    }

    // what both listeners delivered for the last action, in one shape for expect
    delivered() {
        return this.seen.map(deliveredLine);
    }

    async close() {
        for (const area of AREAS) {
            await browser.storage[area].remove(KEY).catch(() => {});
        }
    }
}
