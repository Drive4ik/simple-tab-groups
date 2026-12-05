// A prop of the tests, not a test: three entries of the migration that stand for the majors to come, and the data of
// the formats before them. The add-on has one entry and no gist older than its format, so what becomes of the data at
// the next majors is seen on these entries: a test puts them in place of the entries of the add-on.
//
// The manifest is 6.x, so the entries are named "4", "5" and "6", and the data of `3.0` is the format before them all.
// The keys are real keys of the format 6: the start, the restore and the sync work with the keys of the add-on and
// would not take a key under another name. The history is made up, a case per row:
//
//   the case                              the setting                                   the key of a group
//   was there always                      closePopupAfterChangeGroup                    title
//   brought in by "4"                     colorScheme
//   brought in by "4", renamed by "6"     bookmarksParent -> defaultBookmarksParent     sticky -> isSticky
//   brought in by "4" as a string,
//     made a list by "5"                  contextMenuGroup
//   brought in by "6"                     contextMenuTab                                iconViewType
//   renamed by "5"                        closePopupAfterSelect ->                      prependTitle ->
//                                           closePopupAfterSelectTab                      prependTitleToWindow
//   reshaped by "5", 'yes'/'no' to
//     true/false                          openGroupAfterChange                          muteTabsWhenGroupCloseAndRestoreWhenOpen
//   retired by "5"                        legacyOption                                  legacyGroupKey
//   retired by "5", a width in pixels,
//     brought in anew by "6", a switch    fullPopupWidth

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';

export const OLD_FORMATS = Object.freeze(['3.0', '4.0', '5.0']);

// what an entry gives the storage for a key the data does not hold, as the entry writes it. A test gives the local
// data and the older data other values where the kind of the value has that many - a switch has two -, so for each
// pair of sides some key tells them apart
export const ENTRY_VALUES = Object.freeze({
    colorScheme: 'dark', // "4"
    bookmarksParent: 'menu________', // "4"; `defaultBookmarksParent` since "6"
    contextMenuGroup: 'sort-asc,sort-desc', // "4", a string; a list since "5"
    contextMenuTab: Object.freeze(['reload']), // "6"
    fullPopupWidth: true, // "6", a switch; up to "5" the same name kept a width in pixels
    group: Object.freeze({
        sticky: false, // "4"; `isSticky` since "6"
        iconViewType: 'circle', // "6"
    }),
});

const has = Object.hasOwn;

function rename(object, oldKey, newKey) {
    if (has(object, oldKey)) {
        object[newKey] = object[oldKey];
        delete object[oldKey];
    }
}

function reshape(object, key, convert) {
    if (has(object, key)) {
        object[key] = convert(object[key]);
    }
}

// the groups an entry converts: the groups of the data and its default group, when the data holds one
function groupsOf(data) {
    return has(data, 'defaultGroupProps') ? [...data.groups, data.defaultGroupProps] : data.groups;
}

// the width in pixels the formats up to "4" kept under `fullPopupWidth`
export const OLD_POPUP_WIDTH = 480;

// DATA_PLACE - the places of the data, of the context the entries will run in
// forgetsKey - an entry that forgot a key of its format: "6" does not bring `contextMenuTab` in
export function createEntries(DATA_PLACE, {forgetsKey = false} = {}) {
    const isStorage = place => place === DATA_PLACE.STORAGE;

    return [{
        version: '4',
        migration(data, place) {
            // "4" brings keys in and converts nothing: only the storage gets a key the data does not hold
            if (!isStorage(place)) {
                return;
            }

            for (const key of ['colorScheme', 'bookmarksParent', 'contextMenuGroup']) {
                if (!has(data, key)) {
                    data[key] = structuredClone(ENTRY_VALUES[key]);
                }
            }

            for (const group of data.groups) {
                if (!has(group, 'sticky')) {
                    group.sticky = ENTRY_VALUES.group.sticky;
                }
            }
        },
    }, {
        version: '5',
        remove: ['legacyOption', 'fullPopupWidth'],
        migration(data) {
            rename(data, 'closePopupAfterSelect', 'closePopupAfterSelectTab');

            // by the shape of the value: the entry can run again over what it has changed
            reshape(data, 'openGroupAfterChange', value => typeof value === 'string' ? value === 'yes' : value);
            reshape(data, 'contextMenuGroup', value => typeof value === 'string' ? value.split(',') : value);

            for (const group of groupsOf(data)) {
                rename(group, 'prependTitle', 'prependTitleToWindow');
                reshape(group, 'muteTabsWhenGroupCloseAndRestoreWhenOpen', value => typeof value === 'string' ? value === 'yes' : value);

                delete group.legacyGroupKey;
            }
        },
    }, {
        version: '6',
        migration(data, place) {
            rename(data, 'bookmarksParent', 'defaultBookmarksParent');

            for (const group of groupsOf(data)) {
                rename(group, 'sticky', 'isSticky');
            }

            // "6" brings keys in: only the storage gets a key the data does not hold
            if (!isStorage(place)) {
                return;
            }

            if (!forgetsKey && !has(data, 'contextMenuTab')) {
                data.contextMenuTab = structuredClone(ENTRY_VALUES.contextMenuTab);
            }

            if (!has(data, 'fullPopupWidth')) {
                data.fullPopupWidth = ENTRY_VALUES.fullPopupWidth;
            }

            for (const group of data.groups) {
                if (!has(group, 'iconViewType')) {
                    group.iconViewType = ENTRY_VALUES.group.iconViewType;
                }
            }
        },
    }];
}

// puts the entries of the test in place of the entries of the add-on in `context`, before its modules migrate anything
export async function installEntries(context, options) {
    const {DATA_PLACE} = await context.import('/js/constants.js');
    const {default: entries} = await context.import('/js/migrations-main.js');

    entries.splice(0, entries.length, ...createEntries(DATA_PLACE, options));
}

// `data` of the format of the add-on as the format `version` kept it: what the entries above do, backwards. `data` is
// what the add-on made itself: the data of a new install, a backup file, the gist it uploaded; a record of the cloud
// without tabs is no group and stays as it is
export function toOldFormat(data, version) {
    if (!OLD_FORMATS.includes(version)) {
        throw new Error(`unknown format of the test: ${version}`);
    }

    const oldData = structuredClone(data);
    const groups = oldData.groups.filter(group => Array.isArray(group.tabs));
    const groupsAndDefaultGroup = has(oldData, 'defaultGroupProps') ? [...groups, oldData.defaultGroupProps] : groups;

    oldData.version = version;

    // before "6"
    rename(oldData, 'defaultBookmarksParent', 'bookmarksParent');
    delete oldData.contextMenuTab;
    delete oldData.fullPopupWidth;

    for (const group of groupsAndDefaultGroup) {
        rename(group, 'isSticky', 'sticky');
        delete group.iconViewType;
    }

    if (version === '5.0') {
        return oldData;
    }

    // before "5"
    rename(oldData, 'closePopupAfterSelectTab', 'closePopupAfterSelect');
    reshape(oldData, 'openGroupAfterChange', value => value ? 'yes' : 'no');
    reshape(oldData, 'contextMenuGroup', value => value.join(','));
    oldData.legacyOption = 'kept by the format 4';
    oldData.fullPopupWidth = OLD_POPUP_WIDTH;

    for (const group of groupsAndDefaultGroup) {
        rename(group, 'prependTitleToWindow', 'prependTitle');
        reshape(group, 'muteTabsWhenGroupCloseAndRestoreWhenOpen', value => value ? 'yes' : 'no');
    }

    for (const group of groups) {
        group.legacyGroupKey = 'kept by the format 4';
    }

    if (version === '4.0') {
        return oldData;
    }

    // before "4"
    delete oldData.colorScheme;
    delete oldData.bookmarksParent;
    delete oldData.contextMenuGroup;

    for (const group of groupsAndDefaultGroup) {
        delete group.sticky;
    }

    return oldData;
}

// a group as the add-on creates it, with `props` over it; the add-on makes it itself, in a profile of its own
export async function loadNewGroup(t, title, props = {}) {
    const Groups = await launch(t).addon.background().import('/js/groups.js');

    return {...Groups.create(Groups.createId(), title), ...structuredClone(props)};
}
