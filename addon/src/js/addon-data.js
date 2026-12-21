/*
The data of the add-on as one object (docs/DESIGN-SETTINGS.md §6): the settings, the version of
their format, the groups with their tabs and the containers of those groups and of the default
group. A backup and a sync both start from it. The passes over the containers that whole object
names are here too (docs/DESIGN-GROUPS.md §8).
*/

import * as Settings from './settings.js';
import * as Groups from './groups.js';
import * as Containers from './containers.js';
import {stampVersion} from './migration.js';

// params - the flags of the read of the tabs (docs/DESIGN-PARAMS.md §1)
export async function load(params) {
    const data = stampVersion(Settings.copy());
    const {groups} = await Groups.load(null, true, params);

    Groups.replaceGoneContainersInDefaultGroup(data.defaultGroupProps);

    for (const group of groups) {
        Groups.replaceGoneContainers(group);
    }

    data.groups = groups;
    data.containers = getContainersToExport(data);

    return data;
}

// replaceCookieStoreIdFunc - of Groups.replaceContainerIds
export function replaceContainerIds({groups, defaultGroupProps}, replaceCookieStoreIdFunc) {
    for (const group of groups) {
        Groups.replaceContainerIds(group, replaceCookieStoreIdFunc);
    }

    if (defaultGroupProps) {
        Groups.replaceContainerIds(defaultGroupProps, replaceCookieStoreIdFunc);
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

// normalize default cookie store id: icecat-default => firefox-default
export function mapDefaultContainer(data, defaultCookieStoreId) {
    replaceContainerIds(data, cookieStoreId => Containers.isDefault(cookieStoreId) ? defaultCookieStoreId : cookieStoreId);
}

function getContainersToExport(data) {
    const cookieStoreIds = Array.from(getContainerIds(data)).filter(cookieStoreId => {
        return !Containers.isDefault(cookieStoreId) && !Containers.isTemporary(cookieStoreId);
    });

    return Object.fromEntries(cookieStoreIds.map(cookieStoreId => [cookieStoreId, Containers.get(cookieStoreId)]));
}
