/*
The data of the add-on as one object (docs/DESIGN-SETTINGS.md §6): the settings, the version of
their format, the groups with their tabs and the containers the data names. A backup and a sync
both start from it, a backup with the pinned tabs. The passes over the containers that whole
object names are here too (docs/DESIGN-GROUPS.md §8), and the order of its keys when it leaves
the add-on (docs/DESIGN-DATA.md §9).
*/

import * as Constants from './constants.js';
import * as Settings from './settings.js';
import * as Groups from './groups.js';
import * as Tabs from './tabs.js';
import * as Containers from './containers.js';
import {stampVersion} from './migration.js';

// params - the flags of the read of the tabs (docs/DESIGN-PARAMS.md §1)
export async function load(params = {}) {
    const withPinnedTabs = params.withPinnedTabs ?? false;

    const data = stampVersion(Settings.copy());
    const {groups} = await Groups.load(null, true, params);

    if (withPinnedTabs) {
        const pinnedTabs = await Tabs.query({pinned: true}, {withSession: false});

        if (pinnedTabs.length) {
            data.pinnedTabs = pinnedTabs;
        }
    }

    if (data.pinnedTabs) {
        Groups.replaceGoneContainers({tabs: data.pinnedTabs});
    }

    Groups.replaceGoneContainersInDefaultGroup(data.defaultGroupProps);

    for (const group of groups) {
        Groups.replaceGoneContainers(group);
    }

    data.groups = groups;
    data.containers = getContainersToExport(data);

    return data;
}

// replaceCookieStoreIdFunc - of Groups.replaceContainerIds
export function replaceContainerIds({groups, defaultGroupProps, pinnedTabs}, replaceCookieStoreIdFunc) {
    for (const group of groups) {
        Groups.replaceContainerIds(group, replaceCookieStoreIdFunc);
    }

    if (defaultGroupProps) {
        Groups.replaceContainerIds(defaultGroupProps, replaceCookieStoreIdFunc);
    }

    if (pinnedTabs) {
        Groups.replaceContainerIds({tabs: pinnedTabs}, replaceCookieStoreIdFunc);
    }
}

export function getContainerIds(data) {
    const cookieStoreIds = new Set;

    replaceContainerIds(data, cookieStoreId => {
        cookieStoreIds.add(cookieStoreId);
        return cookieStoreId;
    });

    return cookieStoreIds;
}

export function useBrowserDefaultContainer(data) {
    replaceContainerIds(data, cookieStoreId => {
        if (Containers.isDefault(cookieStoreId)) {
            return Constants.DEFAULT_COOKIE_STORE_ID;
        }

        return cookieStoreId;
    });
}

function getContainersToExport(data) {
    const cookieStoreIds = Array.from(getContainerIds(data)).filter(cookieStoreId => {
        return !Containers.isDefault(cookieStoreId) && !Containers.isTemporary(cookieStoreId);
    });

    return Object.fromEntries(cookieStoreIds.map(cookieStoreId => [cookieStoreId, Containers.get(cookieStoreId)]));
}

const DATA_KEYS = [...Constants.DATA_KEYS, 'containers'];

const GROUP_KEYS = Object.keys(Constants.NEW_GROUP);

// as Tabs.prepareForSaveTab sets them
const TAB_KEYS = [
    'url',
    'title',
    'cookieStoreId',
    'groupId',
    'subGroupId',
    'favIconUrl',
    'thumbnail',
    'lastAccessed',
    'openerOffset',
];

const HOTKEY_KEYS = Object.keys(Constants.DEFAULT_OPTIONS.hotkeys[0]);

// in place; an unknown key goes after the known ones, by name
function sortObjectKeys(object, knownKeys = []) {
    const placeOf = key => knownKeys.includes(key) ? knownKeys.indexOf(key) : Infinity;

    function compareKeys(key, otherKey) {
        const place = placeOf(key);
        const otherPlace = placeOf(otherKey);

        if (place !== otherPlace) {
            return place - otherPlace;
        }

        return key < otherKey ? -1 : 1;
    }

    const keys = Object.keys(object);
    const isSorted = keys.every((key, index) => index === 0 || compareKeys(keys[index - 1], key) < 0);

    if (isSorted) {
        return;
    }

    // delete + set puts a key last
    for (const key of keys.toSorted(compareKeys)) {
        const value = object[key];

        delete object[key];
        object[key] = value;
    }
}

// the order of the keys of the data that leaves the add-on, with its tabs saved (docs/DESIGN-DATA.md §9)
export function sortKeys(data) {
    sortObjectKeys(data, DATA_KEYS);
    sortObjectKeys(data.defaultGroupProps, GROUP_KEYS);
    sortObjectKeys(data.browserSettings);

    for (const hotkey of data.hotkeys) {
        sortObjectKeys(hotkey, HOTKEY_KEYS);
    }

    for (const group of data.groups) {
        sortObjectKeys(group, GROUP_KEYS);

        // a stub has no tabs
        for (const tab of group.tabs ?? []) {
            sortObjectKeys(tab, TAB_KEYS);
        }
    }

    return data;
}
