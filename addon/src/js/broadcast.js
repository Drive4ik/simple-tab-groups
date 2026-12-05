import {normalizeMessage, createEmitter} from './channel-utils.js';

export {ANY_ACTION} from './channel-utils.js';

export const CHANNEL_NAME = new URL(import.meta.url).searchParams.get('channel') || 'stg';

// the handlers of this context: of what it sends itself and of what the other contexts send (docs/DESIGN-MESSAGES.md §6)
const emitter = createEmitter();
const messageErrorHandlers = new Set;

const channel = new BroadcastChannel(CHANNEL_NAME);

channel.addEventListener('message', handleMessage, false);
channel.addEventListener('messageerror', handleMessageError, false);

function handleMessage(event) {
    emitter.dispatch(event.data);
}

function handleMessageError(event) {
    if (!messageErrorHandlers.size) {
        console.error(BroadcastChannel.name, CHANNEL_NAME, 'error', event, 'remote');
        return;
    }

    for (const func of messageErrorHandlers) {
        try {
            func(event, 'remote');
        } catch (error) {
            console.error(error, CHANNEL_NAME, 'event:', event);
        }
    }
}

export const {on, off} = emitter;

export function offActions(actions = null) {
    return off(null, actions);
}

export function onMessageError(func) {
    messageErrorHandlers.add(func);
    return () => offMessageError(func);
}

export function offMessageError(func) {
    return messageErrorHandlers.delete(func);
}

export function send(action, {localOnly = false, includeSelf = true} = {}) {
    const message = normalizeMessage(action);

    if (!localOnly) {
        channel.postMessage(message);
    }

    if (includeSelf) {
        emitter.dispatch(message);
    }

    return message;
}
