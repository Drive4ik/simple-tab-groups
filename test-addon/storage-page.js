// a page of the add-on that listens to storage.onChanged and storage.local.onChanged for the test
// key as soon as its script runs, and keeps the order in which the events of the key and the
// resolves of its own writes came. It acts on a message of the background addressed to it by its
// ?tab= name: writes the key (set), writes it twice back to back with no await between (setTwice),
// or hands the order over and starts a new one (order). Every event of the key goes to the
// background by runtime.sendMessage as well, stamped with the clock of the page, round-25
import {KEY, shape} from './storage.js';

const params = new URL(location.href).searchParams;
const name = params.get('tab') ?? '';

document.title = name;
document.getElementById('name').textContent = name;

let order = []; // the events of the key and the resolves of the page's own writes, as they came

function listen(spec, event) {
    event.addListener((changes, areaName) => {
        if (!Object.hasOwn(changes, KEY)) {
            return;
        }

        const change = changes[KEY];
        const oldValue = shape(change, 'oldValue');
        const newValue = shape(change, 'newValue');

        order.push(`${spec} newValue: ${newValue}`);

        browser.runtime.sendMessage({
            storagePage: name,
            event: spec,
            areaName: areaName ?? null,
            keys: Object.keys(change),
            oldValue,
            newValue,
            at: Date.now(),
        }).catch(() => {});
    });
}

// the listeners come before anything else: the background may write as soon as the page is ready
listen('storage.onChanged', browser.storage.onChanged);
listen('storage.local.onChanged', browser.storage.local.onChanged);

// the write, the resolve marked in the order, and the clock of the page at the resolve
async function set(value) {
    await browser.storage.local.set({[KEY]: value});

    order.push(`set ${JSON.stringify(value)} resolved`);

    return Date.now();
}

browser.runtime.onMessage.addListener(message => {
    if (message?.to !== name) {
        return;
    }

    switch (message.action) {
        case 'set':
            return set(message.value).then(at => ({at}));

        case 'setTwice': {
            const [first, second] = message.values;

            return Promise.all([set(first), set(second)]).then(ats => ({ats}));
        }

        case 'order': {
            const taken = order;

            order = [];

            return Promise.resolve({order: taken});
        }

        default:
            return Promise.reject(new Error(`unknown action ${message.action}`));
    }
});

browser.runtime.sendMessage({storagePage: name, ready: true}).catch(() => {});
