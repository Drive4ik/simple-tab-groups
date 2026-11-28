// the names browser.* gives a context, with the address of the context: the background of the harness,
// a page of the add-on (in a tab, the sidebar, the options page) and
// the content script the manifest declares. A classic script on purpose: a content script cannot be
// a module. The background takes it by import and calls surfaceOf itself; a page reports at its
// load; the content script and a page a test opened in a tab answer {action: 'surface'}. The block,
// in strict mode, keeps the names out of the scope the content scripts of a frame share, round-42
'use strict';

{
    const EVENT_METHODS = ['addListener', 'hasListener', 'removeListener'];
    const MAX_DEPTH = 5;
    const BACKGROUND_PATH = '/_generated_background_page.html'; // the page the browser makes for background.scripts

    const ownPage = location.protocol === 'moz-extension:';
    const isBackground = ownPage && location.pathname === BACKGROUND_PATH;

    const isFunction = value => typeof value === 'function';
    const isWalked = value => value !== null && typeof value === 'object' && !Array.isArray(value);

    // a value as the report prints it: its type and its JSON
    function shown(value) {
        if (value === null || value === undefined) {
            return String(value);
        }

        return `${typeof value} ${JSON.stringify(value)}`;
    }

    // own and inherited names alike: nothing the context can reach is left out
    function namesOf(object) {
        const names = new Set(Object.getOwnPropertyNames(object));

        for (const name in object) {
            names.add(name);
        }

        return [...names].sort();
    }

    // a getter of the API may throw instead of answering
    function read(object, name) {
        try {
            return {value: object[name]};
        } catch (error) {
            return {refusal: `throws ${error.name}: ${error.message}`};
        }
    }

    function isEvent(value) {
        try {
            return EVENT_METHODS.every(method => isFunction(value[method]));
        } catch {
            return false;
        }
    }

    // an event by its name; with its methods when they are not exactly the three of events.Event
    function eventName(name, event) {
        const methods = namesOf(event).filter(method => isFunction(read(event, method).value));

        return methods.join() === EVENT_METHODS.join() ? name : `${name}(${methods.join(', ')})`;
    }

    // path → {functions, events, values} for the root and every object under it; an object two names
    // lead to is walked under both, only an object that holds itself is not walked again
    function surfaceOf(root, path = 'browser', tree = {}, above = new Map) {
        const node = tree[path] = {functions: [], events: [], values: {}};
        const seen = new Map(above).set(root, path);

        for (const name of namesOf(root)) {
            const {value, refusal} = read(root, name);

            if (refusal) {
                node.values[name] = refusal;
            } else if (isFunction(value)) {
                node.functions.push(name);
            } else if (!isWalked(value)) {
                node.values[name] = shown(value);
            } else if (isEvent(value)) {
                node.events.push(eventName(name, value));
            } else if (seen.has(value)) {
                node.values[name] = `the object of ${seen.get(value)}`;
            } else if (seen.size >= MAX_DEPTH) {
                node.values[name] = 'an object, not walked';
            } else {
                surfaceOf(value, `${path}.${name}`, tree, seen);
            }
        }

        return tree;
    }

    // a content script has no browser.tabs: only a page of the add-on tells whether it lives in a tab
    async function describe() {
        return {
            context: ownPage ? 'page of the add-on' : 'content script',
            href: location.href,
            inTab: ownPage ? Boolean(await browser.tabs.getCurrent()) : null,
            tree: surfaceOf(browser),
        };
    }

    function answer() {
        browser.runtime.onMessage.addListener(message => {
            if (message?.action === 'surface' && (!message.href || message.href === location.href)) {
                return describe();
            }
        });
    }

    globalThis.surfaceOf = surfaceOf;

    // only a page a test opened in a tab answers, by its ?tab= name: the sidebar and the options
    // page listen to nothing, so a sidebar left open is no receiver of runtime.sendMessage
    if (ownPage && !isBackground) {
        const name = new URL(location.href).searchParams.get('tab');

        document.title = name ?? 'surface';
        describe().then(surface => browser.runtime.sendMessage({surface})).catch(() => {});

        if (name) {
            answer();
        }
    } else if (!ownPage && window === window.top) {
        answer();
    }
}
