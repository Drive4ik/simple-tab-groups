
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

// one state for the instances of the module, the one with the listeners and the ones without (docs/DESIGN-MODULES.md §2)
const shared = await sharedState('containers', load);

export const TEMPORARY = shared.TEMPORARY;
const containers = shared.containers;
const onChangedListeners = shared.onChangedListeners;
const contextParams = new URL(import.meta.url).searchParams;

if (contextParams.has('add-listeners')) {
    addListeners();

    Settings.on('changed.temporaryContainerTitle', ({newValue, oldValue}) => updateTemporaryContainerTitle(newValue, oldValue));
} else {
    Settings.on('changed.temporaryContainerTitle', ({newValue}) => TEMPORARY.name = newValue);

    ContainersBroadcast.on('updated', ({containers: updatedContainers}) => {
        Object.keys(containers).forEach(cookieStoreId => delete containers[cookieStoreId]);
        Object.assign(containers, updatedContainers);
        logger.log('containers updated from broadcast');
        processOnChangedListeners();
    });
}

function broadcastUpdate() {
    ContainersBroadcast.send({action: 'updated', containers}, {includeSelf: false});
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
        onChangedListeners: new Set(),
        TEMPORARY: {
            color: 'toolbar',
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

function onCreated({contextualIdentity}) {
    containers[contextualIdentity.cookieStoreId] = contextualIdentity;

    if (contextualIdentity.name === TEMPORARY.name + TEMPORARY_SUFIX) {
        return;
    }

    broadcastUpdate();
    processOnChangedListeners();
}

function onUpdated({contextualIdentity}) {
    const {cookieStoreId} = contextualIdentity;
    const isOldNameWasIntermediate = containers[cookieStoreId].name === TEMPORARY.name + TEMPORARY_SUFIX;

    if (!isOldNameWasIntermediate && containers[cookieStoreId].name !== contextualIdentity.name) {
        if (isTemporary(cookieStoreId) && !isTemporary(null, contextualIdentity)) {
            Notification(['thisContainerIsNotTemporary', contextualIdentity.name]);
        } else if (!isTemporary(cookieStoreId) && isTemporary(null, contextualIdentity)) {
            Notification(['thisContainerNowIsTemporary', contextualIdentity.name]);
        }
    }

    containers[cookieStoreId] = contextualIdentity;

    if (isOldNameWasIntermediate) {
        return;
    }

    broadcastUpdate();
    processOnChangedListeners();
}

async function onRemoved({contextualIdentity}) {
    delete containers[contextualIdentity.cookieStoreId];

    if (isTemporary(contextualIdentity.cookieStoreId, contextualIdentity)) {
        return;
    }

    broadcastUpdate();
    processOnChangedListeners();
}

export function onChanged(listener) {
    onChangedListeners.add(listener);
    return () => onChangedListeners.delete(listener);
}

function processOnChangedListeners() {
    for (const listener of onChangedListeners) {
        try {
            listener();
        } catch (e) {
            logger.error('onChangedListener:', listener.name, e);
        }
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

    broadcastUpdate();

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
                broadcastUpdate();
            }
        } else {
            storageMap.set(cookieStoreId, (await createTemporary()).cookieStoreId);
        }
    }

    return storageMap.get(cookieStoreId);
}

export function get(cookieStoreId) {
    if (containers[cookieStoreId]) {
        return {...containers[cookieStoreId]};
    } else if (isDefault(cookieStoreId)) {
        return {...DEFAULT};
    } else if (isTemporary(cookieStoreId)) {
        return {...TEMPORARY};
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

export function getToExport(storageData) {
    const containersToExport = new Set;

    // the default group names containers too; it holds only the keys the user changed
    for (const group of [...storageData.groups, storageData.defaultGroupProps]) {
        group.tabs?.forEach(tab => containersToExport.add(tab.cookieStoreId));
        containersToExport.add(group.newTabContainer);
        group.catchTabContainers?.forEach(cookieStoreId => containersToExport.add(cookieStoreId));
        group.excludeContainersForReOpen?.forEach(cookieStoreId => containersToExport.add(cookieStoreId));
    }

    for (const cookieStoreId of containersToExport) {
        if (isDefault(cookieStoreId) || isTemporary(cookieStoreId)) {
            containersToExport.delete(cookieStoreId);
        }
    }

    const result = {};

    for (const cookieStoreId of containersToExport) {
        result[cookieStoreId] = {...containers[cookieStoreId]};
    }

    return result;
}

// normalize default cookie store id: icecat-default => firefox-default
export function mapDefaultContainer(storageData, defaultCookieStoreId) {
    function normalize(group) {
        if (!group) {
            return;
        }

        group.tabs?.forEach(tab => {
            if (tab.cookieStoreId && isDefault(tab.cookieStoreId)) {
                tab.cookieStoreId = defaultCookieStoreId;
            }
        });

        if (group.newTabContainer && isDefault(group.newTabContainer)) {
            group.newTabContainer = defaultCookieStoreId;
        }

        if (group.catchTabContainers) {
            group.catchTabContainers = group.catchTabContainers.map(cookieStoreId => {
                return isDefault(cookieStoreId) ? defaultCookieStoreId : cookieStoreId;
            });
        }

        if (group.excludeContainersForReOpen) {
            group.excludeContainersForReOpen = group.excludeContainersForReOpen.map(cookieStoreId => {
                return isDefault(cookieStoreId) ? defaultCookieStoreId : cookieStoreId;
            });
        }
    }

    storageData.groups.forEach(normalize);

    normalize(storageData.defaultGroupProps);
}

export async function removeTemporaryUnusedBy(tabs) {
    using log = logger.start(removeTemporaryUnusedBy);

    const tabContainers = new Set(tabs.map(tab => tab.cookieStoreId));

    const tempContainersToRemove = Object.keys(containers)
        .filter(cookieStoreId => isTemporary(cookieStoreId) && !tabContainers.has(cookieStoreId));

    await remove(tempContainersToRemove).catch(log.catch("can't remove"));

    broadcastUpdate();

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

    if (cookieStoreIds.length) {
        broadcastUpdate();
    }

    log.log('updated count:', cookieStoreIds.length);
}

function createTemporaryName(cookieStoreId, title = TEMPORARY.name) {
    const [containerId = cookieStoreId] = /\d+$/.exec(cookieStoreId) ?? [];
    return `${title} ${containerId}`;
}
