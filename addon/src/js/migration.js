/*
The format of the data of the add-on (docs/DESIGN-DATA.md): the owner of the `version` mark, the
data of a new install, the start on the data of the storage, the run of the migration entries, and
the rules of the area of Firefox Sync.
*/

import Logger from './logger.js';
import JSON from './json.js';
import * as Constants from './constants.js';
import {compareNumericVersions, isDataVersionNewer} from './version-utils.js';
import * as Storage from './storage.js';
import mainMigrations from './migrations-main.js';
import syncMigrations from './migrations-sync.js';

const logger = new Logger('Migration');

const CURRENT_VERSION = Constants.MANIFEST.version;

for (const migrations of [mainMigrations, syncMigrations]) {
    let prevVersion = null;

    for (const {version} of migrations) {
        if (typeof version !== 'string' || version.split('.').length > 1) {
            throw logger.error(`migration version "${version}" must be a major version string, like "6"`);
        }

        if (prevVersion !== null && compareNumericVersions(prevVersion, version) !== -1) {
            throw logger.error(`migration versions must be unique and ascending: "${prevVersion}" -> "${version}"`);
        }

        prevVersion = version;
    }
}

export function stampVersion(data) {
    data.version = CURRENT_VERSION;
    return data;
}

// the data a new install starts with (docs/DESIGN-DATA.md §3)
export function createFreshData() {
    return stampVersion(structuredClone(Constants.DEFAULT_OPTIONS));
}

// the keys of the data that `data` lacks (docs/DESIGN-DATA.md §5)
export function getMissingDataKeys(data, keys = Constants.DATA_KEYS) {
    return [keys].flat().filter(key => !Object.hasOwn(data, key));
}

// migrations - for the tests: the entries to run in place of the entries of the add-on
export default async function migrate(data, place, migrations = mainMigrations) {
    if (!Object.values(Constants.DATA_PLACE).includes(place)) {
        throw logger.error('unknown place of the data to migrate:', place);
    }

    const DATA_VERSION = data?.version;

    using log = logger.start('migrate',
        'place:', place,
        'DATA_VERSION:', DATA_VERSION,
        'CURRENT_VERSION:', CURRENT_VERSION
    );

    const result = {
        data,
        migrated: false,
        error: null,
        keysToRemove: [],
    };

    // before the shape check (docs/DESIGN-DATA.md §4)
    if (isDataVersionNewer(DATA_VERSION)) {
        result.error = 'updateAddonToLatestVersion';
        log.warn(result.error);
        return result;
    }

    const hasMinimalDataStructure = Boolean(data?.version) &&
        Array.isArray(data.groups) &&
        data.groups.every(group => Array.isArray(group?.tabs));

    // the storage is never refused: the entry "6" repairs what the older versions left (docs/DESIGN-DATA.md §4)
    if (!hasMinimalDataStructure && place !== Constants.DATA_PLACE.STORAGE) {
        result.error = {
            [Constants.DATA_PLACE.FILE]: 'invalidBackupFile',
            [Constants.DATA_PLACE.CLOUD]: 'githubInvalidGistContent',
        }[place];
        log.warn(result.error);
        return result;
    }

    const originalKeys = Object.keys(data);

    for (const migration of migrations) {
        if (compareNumericVersions(DATA_VERSION, migration.version) === -1) {
            using mlog = log.start('', 'apply version:', migration.version, '...');

            // without `this`: an entry cannot change its own description (docs/DESIGN-DATA.md §4)
            await migration.migration?.call(null, data, place);

            migration.remove?.forEach(key => delete data[key]);

            result.migrated = true;
        }
    }

    if (!result.migrated) {
        log.log('data format is actual', DATA_VERSION);
        return result;
    }

    stampVersion(data);

    // the caller removes them from the storage after the write: a crash before it leaves them to the repeated run
    result.keysToRemove = originalKeys.filter(key => !Object.hasOwn(data, key));

    log.log('migration from', DATA_VERSION, 'to', CURRENT_VERSION, 'has been finished');
    return result;
}

export async function initLocalData() {
    using log = logger.start('initLocalData');

    const data = await Storage.get();

    if (!data.version) {
        if (!Object.keys(data).length) {
            const freshData = createFreshData();

            await writeAndWaitForEvent(freshData);

            log.log('fresh install');

            return {
                data: freshData,
                error: null,
            };
        }

        // BUG of the versions 5.2 to 5.3.1: a new install never wrote the mark (docs/DESIGN-DATA.md §4)
        log.warn('no version mark in the storage: the data of a new install of 5.2 - 5.3.1');
        data.version = '0';
    }

    const result = await migrate(data, Constants.DATA_PLACE.STORAGE);

    if (result.error) {
        log.log(result.error);
        return {
            data: null,
            error: result.error,
        };
    }

    const missingKeys = getMissingDataKeys(result.data);

    if (missingKeys.length) {
        throw log.error('the data lacks keys of its format:', missingKeys);
    }

    if (result.migrated) {
        await writeAndWaitForEvent(result.data);

        // only after the migrated data is committed - a crash before this point leaves the
        // legacy keys in place for the repeated migration run
        if (result.keysToRemove.length) {
            log.log('removing migrated keys from storage:', result.keysToRemove);
            await Storage.remove(result.keysToRemove);
        }
    }

    return {data: result.data, error: null};
}

// the write of the start is heard by the settings module before the start goes on (docs/DESIGN-DATA.md §4)
async function writeAndWaitForEvent(data) {
    const {promise: eventCame, resolve} = Promise.withResolvers();
    const off = Storage.on(['added.version', 'changed.version'], () => resolve());

    try {
        await Storage.set(data);
        await eventCame;
    } finally {
        off();
    }
}

// migrations - for the tests: the entries to run in place of the entries of the add-on
export async function migrateSyncData(data, migrations = syncMigrations) {
    const DATA_VERSION = data.version;

    using log = logger.start('migrateSyncData',
        'DATA_VERSION:', DATA_VERSION,
        'CURRENT_VERSION:', CURRENT_VERSION
    );

    const result = {
        data,
        migrated: false,
        error: null,
        keysToRemove: [],
    };

    if (!Object.keys(data).length) {
        log.log('sync area is empty');
        return result;
    }

    if (isDataVersionNewer(DATA_VERSION)) {
        result.error = 'updateAddonToLatestVersion';
        log.warn(result.error);
        return result;
    }

    const originalKeys = Object.keys(data);
    const dataBefore = JSON.stringify(data);

    // every entry at every read, whatever the version says: migrated means the data changed (docs/DESIGN-DATA.md §7)
    for (const migration of migrations) {
        await migration.migration?.call(null, data);

        migration.remove?.forEach(key => delete data[key]);
    }

    result.migrated = JSON.stringify(data) !== dataBefore;

    if (!result.migrated) {
        log.log('data format is actual', DATA_VERSION);
        return result;
    }

    stampVersion(data);

    result.keysToRemove = originalKeys.filter(key => !Object.hasOwn(data, key));

    log.log('migration from', DATA_VERSION, 'to', CURRENT_VERSION, 'has been finished');
    return result;
}
