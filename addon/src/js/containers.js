
import Listeners from './listeners.js\
?contextualIdentities.onCreated\
&contextualIdentities.onUpdated\
&contextualIdentities.onRemoved\
';
import * as Constants from './constants.js';
import * as ConstantsBrowser from './constants-browser.js';
import Logger from './logger.js';
import Notification from './notification.js';
import Lang from './lang.js';
import * as ContainersBroadcast from './broadcast.js?channel=containers';
import * as Settings from './settings.js';
import sharedState from './shared-state.js';

const logger = new Logger('Containers');

export const DEFAULT = {
    cookieStoreId: Constants.DEFAULT_COOKIE_STORE_ID,
    name: Lang('noContainerTitle'),
};
const TEMPORARY_SUFIX = '\u229E\u200D\u23F3'; // ⊞ + glue + ⏳

export {on, off} from './broadcast.js?channel=containers';

// one state for the instances of the module, the one with the listeners and the ones without (docs/DESIGN-MODULES.md §2)
const shared = await sharedState('containers', load);

export const TEMPORARY = shared.TEMPORARY;
const containers = shared.containers;
const contextParams = new URL(import.meta.url).searchParams;

if (contextParams.has('add-listeners')) {
    addListeners();

    Settings.on('changed.temporaryContainerTitle', ({newValue, oldValue}) => updateTemporaryContainerTitle(newValue, oldValue));
} else {
    Settings.on('changed.temporaryContainerTitle', ({newValue}) => TEMPORARY.name = newValue);

    ContainersBroadcast.on('synced', ({containers: syncedContainers, temporary}) => {
        Object.keys(containers).forEach(cookieStoreId => delete containers[cookieStoreId]);
        Object.assign(containers, syncedContainers);
        Object.assign(TEMPORARY, temporary);
        logger.log('containers synced');
    });
}

// the containers for the other contexts (docs/DESIGN-MESSAGES.md §6)
function sendSynced() {
    ContainersBroadcast.send({
        action: 'synced',
        containers,
        temporary: TEMPORARY,
    }, {
        includeSelf: false,
    });
}

function send(action, data) {
    sendSynced();

    ContainersBroadcast.send({action, ...data});

    sendChanged();
}

function sendChanged() {
    const ordinaryContainers = query();

    ContainersBroadcast.send({action: 'changed', containers: ordinaryContainers});
    ContainersBroadcast.send({action: 'changed:keys', keys: Object.keys(ordinaryContainers)});
}

function addListeners() {
    Listeners.contextualIdentities.onCreated.add(onCreated);
    Listeners.contextualIdentities.onUpdated.add(onUpdated);
    Listeners.contextualIdentities.onRemoved.add(onRemoved);
}

export function removeListeners() {
    Listeners.contextualIdentities.onCreated.remove(onCreated);
    Listeners.contextualIdentities.onUpdated.remove(onUpdated);
    Listeners.contextualIdentities.onRemoved.remove(onRemoved);
}

// the shared state of the module
async function load() {
    return {
        containers: await loadContainers(),
        TEMPORARY: {
            color: 'gray',
            colorCode: false,
            cookieStoreId: Constants.TEMPORARY_CONTAINER,
            icon: Constants.TEMPORARY_CONTAINER_ICON,
            iconUrl: ConstantsBrowser.getContainerIconUrl(Constants.TEMPORARY_CONTAINER_ICON),
            name: Settings.get('temporaryContainerTitle'),
        },
    };
}

async function loadContainers() {
    using log = logger.start(loadContainers);

    let result = {};

    try {
        const containersArray = await browser.contextualIdentities.query({});
        result = Object.fromEntries(containersArray.map(container => [container.cookieStoreId, container]));
    } catch (e) {
        log.error("can't load containers", e);
    }

    return result;
}

// a temporary container gives no event
function onCreated({contextualIdentity}) {
    const {cookieStoreId} = contextualIdentity;

    containers[cookieStoreId] = contextualIdentity;

    if (contextualIdentity.name === TEMPORARY.name + TEMPORARY_SUFIX) {
        return;
    }

    if (isTemporary(cookieStoreId)) {
        sendSynced();
    } else {
        send('added', {container: contextualIdentity});
    }
}

function onUpdated({contextualIdentity}) {
    const {cookieStoreId} = contextualIdentity;
    const oldContainer = containers[cookieStoreId];
    const isOldNameWasIntermediate = oldContainer.name === TEMPORARY.name + TEMPORARY_SUFIX;
    const wasTemporary = isTemporary(cookieStoreId);

    containers[cookieStoreId] = contextualIdentity;

    if (isOldNameWasIntermediate) {
        return;
    }

    const isNowTemporary = isTemporary(cookieStoreId);

    if (wasTemporary && isNowTemporary) {
        sendSynced();
        sendChanged();
    } else if (wasTemporary) {
        Notification(['thisContainerIsNotTemporary', contextualIdentity.name]);
        send('added', {container: contextualIdentity});
    } else if (isNowTemporary) {
        Notification(['thisContainerNowIsTemporary', contextualIdentity.name]);
        send('removed', {cookieStoreId});
    } else {
        const changeInfo = Object.fromEntries(Object.entries(contextualIdentity).filter(([key, value]) => value !== oldContainer[key]));

        if (Object.keys(changeInfo).length) {
            send('updated', {cookieStoreId, changeInfo});
        }
    }
}

function onRemoved({contextualIdentity}) {
    const {cookieStoreId} = contextualIdentity;

    delete containers[cookieStoreId];

    if (isTemporary(cookieStoreId, contextualIdentity)) {
        sendSynced();
    } else {
        send('removed', {cookieStoreId});
    }
}

export function isDefault(cookieStoreId) {
    return !cookieStoreId || DEFAULT.cookieStoreId === cookieStoreId || cookieStoreId.includes('default');
}

export function isTemporary(cookieStoreId, contextualIdentity = containers[cookieStoreId]) {
    if (cookieStoreId === TEMPORARY.cookieStoreId) {
        return true;
    }

    return contextualIdentity?.name === createTemporaryName(contextualIdentity?.cookieStoreId);
}

export async function createTemporary() {
    using log = logger.start(createTemporary);

    const {cookieStoreId} = await create({
        name: TEMPORARY.name + TEMPORARY_SUFIX,
        color: TEMPORARY.color,
        icon: TEMPORARY.icon,
    }).catch(log.catch("can't create"));

    const contextualIdentity = await update(cookieStoreId, {
        name: createTemporaryName(cookieStoreId),
    }).catch(log.catch("can't update"));

    sendSynced();

    log.log(cookieStoreId);

    return contextualIdentity;
}

export async function create(details) {
    const contextualIdentity = await browser.contextualIdentities.create(details);
    containers[contextualIdentity.cookieStoreId] = contextualIdentity;
    return contextualIdentity;
}

// the new name goes into the memory at the resolve, never ahead of the call: onUpdated comes before the resolve
// and tells an own new temporary container by the old, intermediate name (docs/BEHAVIOR-CREATE-TABS.md §71)
async function update(cookieStoreId, details) {
    const contextualIdentity = await browser.contextualIdentities.update(cookieStoreId, details);
    containers[cookieStoreId] = contextualIdentity;
    return contextualIdentity;
}

async function remove(cookieStoreIds) {
    for (const cookieStoreId of cookieStoreIds) {
        await browser.contextualIdentities.remove(cookieStoreId);
        delete containers[cookieStoreId];
    }
}

export async function findExistOrCreateSimilar(cookieStoreId, containerData = null, storageMap = new Map) {
    if (isDefault(cookieStoreId)) {
        return DEFAULT.cookieStoreId;
    }

    if (containers[cookieStoreId]) {
        return cookieStoreId;
    }

    if (!storageMap.has(cookieStoreId)) {
        if (containerData) {
            for (const csId in containers) {
                if (
                    !isTemporary(csId) &&
                    containerData.name === containers[csId].name &&
                    containerData.color === containers[csId].color &&
                    containerData.icon === containers[csId].icon
                ) {
                    storageMap.set(cookieStoreId, csId);
                    break;
                }
            }

            if (!storageMap.has(cookieStoreId)) {
                const {cookieStoreId: csId} = await create({
                    name: containerData.name,
                    color: containerData.color,
                    icon: containerData.icon,
                });
                storageMap.set(cookieStoreId, csId);
            }
        } else {
            storageMap.set(cookieStoreId, (await createTemporary()).cookieStoreId);
        }
    }

    return storageMap.get(cookieStoreId);
}

// fallbackCookieStoreId - the container to give when the browser has no cookieStoreId (docs/DESIGN-GROUPS.md §8)
export function get(cookieStoreId, fallbackCookieStoreId = null) {
    if (containers[cookieStoreId]) {
        return {...containers[cookieStoreId]};
    } else if (isDefault(cookieStoreId)) {
        return {...DEFAULT};
    } else if (isTemporary(cookieStoreId)) {
        return {...TEMPORARY};
    }

    if (fallbackCookieStoreId) {
        return get(fallbackCookieStoreId);
    }

    return null;
}

export function query(params = {}) {
    params.defaultContainer ??= false;
    params.temporaryContainers ??= false;
    params.temporaryContainer ??= false;

    const result = {};

    if (params.defaultContainer) {
        // add default container to start of obj
        result[DEFAULT.cookieStoreId] = {...DEFAULT};
    }

    for (const cookieStoreId in containers) {
        if (params.temporaryContainers || !isTemporary(cookieStoreId)) {
            result[cookieStoreId] = {...containers[cookieStoreId]};
        }
    }

    if (params.temporaryContainer) {
        // add temporary container to end of obj
        result[TEMPORARY.cookieStoreId] = {...TEMPORARY};
    }

    return result;
}

export async function removeTemporaryUnusedBy(tabs) {
    using log = logger.start(removeTemporaryUnusedBy);

    const tabContainers = new Set(tabs.map(tab => tab.cookieStoreId));

    const tempContainersToRemove = Object.keys(containers)
        .filter(cookieStoreId => isTemporary(cookieStoreId) && !tabContainers.has(cookieStoreId));

    await remove(tempContainersToRemove).catch(log.catch("can't remove"));

    sendSynced();

    log.log('removed count:', tempContainersToRemove.length);
}

// by the old title, the memory may hold the new one already (docs/DESIGN-SETTINGS.md §6)
export async function updateTemporaryContainerTitle(title, oldTitle) {
    using log = logger.start(updateTemporaryContainerTitle, {temporaryContainerTitle: title});

    const cookieStoreIds = oldTitle === undefined
        ? []
        : Object.keys(containers).filter(cookieStoreId => containers[cookieStoreId].name === createTemporaryName(cookieStoreId, oldTitle));

    TEMPORARY.name = title;

    if (contextParams.has('add-listeners')) {
        Listeners.contextualIdentities.onUpdated.remove(onUpdated);
    }

    for (const cookieStoreId of cookieStoreIds) {
        await update(cookieStoreId, {
            name: createTemporaryName(cookieStoreId),
        }).catch(log.catch("can't update", cookieStoreId));
    }

    if (contextParams.has('add-listeners')) {
        Listeners.contextualIdentities.onUpdated.add(onUpdated, {waitListener: false});
    }

    if (title !== oldTitle) {
        send('updated.temporary', {temporary: TEMPORARY});
    }

    log.log('updated count:', cookieStoreIds.length);
}

function createTemporaryName(cookieStoreId, title = TEMPORARY.name) {
    const [containerId = cookieStoreId] = /\d+$/.exec(cookieStoreId) ?? [];
    return `${title} ${containerId}`;
}
