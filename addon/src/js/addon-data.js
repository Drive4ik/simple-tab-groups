/*
The data of the add-on as one object (docs/DESIGN-SETTINGS.md §6): the settings, the version of
their format, the groups with their tabs and the containers of those groups and of the default
group. A backup and a sync both start from it.
*/

import * as Settings from './settings.js';
import * as Groups from './groups.js';
import * as Containers from './containers.js';
import {stampVersion} from './migration.js';

// params - the flags of the read of the tabs (docs/DESIGN-PARAMS.md §1)
export async function load(params) {
    const data = stampVersion(Settings.copy());
    const {groups} = await Groups.load(null, true, params);

    data.groups = groups;
    data.containers = Containers.getToExport(data);

    return data;
}
