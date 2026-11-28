import {ACTION_WAIT, LOAD_WAIT, POLL_WAIT, SETTLE_TIMEOUT} from './constants.js';
import {wait} from './test.js';

const KEY = 'reloadProbe';
const ARMED = 'armed';
const ARMED_WITH_STORAGE = 'armed with storage'; // the probe reads the storage key of the test as well
const MARKS = [ARMED, ARMED_WITH_STORAGE];
export const PAGE_PATH = '/unload.html'; // the page of the add-on a test of round-41 leaves open across the reload
export const STORAGE_KEY = 'reloadProbeKey'; // the key a test writes into the storage areas before the reload
export const STORAGE_AREAS = ['session', 'local']; // storage.local is the control: its read has to find the key

export const arm = ({storage = false} = {}) => localStorage.setItem(KEY, storage ? ARMED_WITH_STORAGE : ARMED);

// settles once the probe has dropped its listeners
export let finished = Promise.resolve();

// the record of the one start the probe ran at, null when it never ran; a mark nobody used is dropped too
export function take() {
    const stored = localStorage.getItem(KEY);

    localStorage.removeItem(KEY);

    return stored === null || MARKS.includes(stored) ? null : JSON.parse(stored);
}

// armed by a test before a reload of the add-on, and the first thing the background does at its next
// start: the moment of its first line, every message and port that reaches it, runtime.onInstalled,
// and the tabs left on the page of the add-on - at the first line, ACTION_WAIT and LOAD_WAIT later;
// armed with storage, the key of the test in every area of STORAGE_AREAS at the same moments.
// It runs once: the record takes the place of the mark, round-41
const mark = localStorage.getItem(KEY);

if (MARKS.includes(mark)) {
    const record = {startedAt: Date.now(), events: []};
    const save = () => localStorage.setItem(KEY, JSON.stringify(record));
    const event = (name, detail, instance = null) => {
        record.events.push({at: Date.now(), event: name, detail, instance});
        save();
    };

    const onMessage = message => message?.report ? event('runtime.onMessage', message.event, message.instance) : event('runtime.onMessage', JSON.stringify(message));
    const onConnect = port => event('runtime.onConnect', port.name);
    const onInstalled = details => event('runtime.onInstalled', JSON.stringify(details));

    browser.runtime.onMessage.addListener(onMessage);
    browser.runtime.onConnect.addListener(onConnect);
    browser.runtime.onInstalled.addListener(onInstalled);

    // the tabs on the page of the add-on, by the path of the page: a uuid that changed must not read as "closed"
    const pages = async label => {
        const tabs = await browser.tabs.query({});
        const found = tabs.filter(tab => tab.url.startsWith('moz-extension:') && new URL(tab.url).pathname === PAGE_PATH);
        const states = found.map(tab => `${tab.status}${tab.discarded ? ' discarded' : ''}`);

        event(`tabs.query ${label}`, `${PAGE_PATH}: ${found.length} tab(s)${states.length ? ` (${states.join(', ')})` : ''}`);
    };

    // the key of the test in every area: all the reads are called before the first of them answers
    const storage = async label => {
        if (mark !== ARMED_WITH_STORAGE) {
            return;
        }

        const reads = STORAGE_AREAS.map(area => browser.storage[area].get(STORAGE_KEY).then(
            stored => Object.hasOwn(stored, STORAGE_KEY) ? `${typeof stored[STORAGE_KEY]} ${JSON.stringify(stored[STORAGE_KEY])}` : 'absent',
            error => `rejects: ${error.message}`,
        ));

        for (const [index, area] of STORAGE_AREAS.entries()) {
            event(`storage.${area}.get ${label}`, await reads[index]);
        }
    };

    event('extension.getViews at the first line', `${browser.extension.getViews({type: 'tab'}).length} view(s) of type tab`);

    // the first reads are called here, in the same turn the module runs in
    finished = (async () => {
        const stored = storage('at the first line');

        await pages('at the first line');
        await stored;
        await wait(ACTION_WAIT);
        await pages(`${ACTION_WAIT} ms later`);
        await storage(`${ACTION_WAIT} ms later`);
        await wait(LOAD_WAIT);
        await pages(`${ACTION_WAIT + LOAD_WAIT} ms later`);

        while (Date.now() - record.startedAt < SETTLE_TIMEOUT) {
            await wait(POLL_WAIT);
        }

        browser.runtime.onMessage.removeListener(onMessage);
        browser.runtime.onConnect.removeListener(onConnect);
        browser.runtime.onInstalled.removeListener(onInstalled);
    })();

    save();
}
