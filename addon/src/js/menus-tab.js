
import Listeners from '/js/listeners.js?windows.onFocusChanged';
import * as Constants from '/js/constants.js';
import * as Menus from '/js/menus.js';
import * as Containers from '/js/containers.js';
import * as Tabs from '/js/tabs.js';
import * as Groups from '/js/groups.js';
import * as SubGroups from '/js/sub-groups.js';
import * as Windows from '/js/windows.js';
import * as Settings from '/js/settings.js';
import Logger from '/js/logger.js';
import Lang from '/js/lang.js';

const CONTEXT = Menus.ContextType.TAB;
const PARENT_ID = CONTEXT;
const SET_ICON_TO_GROUP_ID = 'set-tab-icon-as-group-icon';

const MODULE_NAME = 'menus-tab';

const logger = new Logger(MODULE_NAME, {debugOnly: true});

export async function create(withExtra = true) {
    using log = logger.start(create, {withExtra});
    const showContextMenuOnTabs = Settings.get('showContextMenuOnTabs');

    if (showContextMenuOnTabs) {
        await createMenus();
    }

    if (withExtra) {
        // there are no extra menus
    }

    log.log({showContextMenuOnTabs});
}

export async function remove(withExtra = true) {
    using log = logger.start(remove, {withExtra});

    if (await Menus.has(PARENT_ID)) {
        await removeMenus();
    }

    if (withExtra) {
        // there are no extra menus
    }
}

async function createMenus() {
    const {groups} = await Groups.load();

    await Menus.create({
        id: PARENT_ID,
        title: Lang('moveTabToGroupTitle'),
        context: CONTEXT,
    });

    for (const group of groups) {
        const groupProperties = await Groups.getMenuProperties(group, CONTEXT);

        await Menus.create({
            ...groupProperties,
            parentId: PARENT_ID,
            module: [MODULE_NAME, 'moveToGroup', group.id],
        });
    }

    await Menus.create({
        parentId: PARENT_ID,
        title: Lang('createNewGroup'),
        icon: 'icons/group-new.svg',
        module: [MODULE_NAME, 'createNewGroup'],
    });

    await Menus.createSeparator(PARENT_ID);

    await Menus.create({
        parentId: PARENT_ID,
        title: Containers.TEMPORARY.name,
        icon: Containers.TEMPORARY.iconUrl,
        module: [MODULE_NAME, 'openInTemporaryContainer'],
    });

    const currentWindow = await Windows.getFocusedNormalWindow({withSession: true});

    await Menus.create({
        id: SET_ICON_TO_GROUP_ID,
        parentId: PARENT_ID,
        title: Lang('setTabIconAsGroupIcon'),
        icon: 'icons/image.svg',
        enabled: Boolean(currentWindow?.groupId),
        module: [MODULE_NAME, 'setIconAsGroupIcon'],
    });
}

async function removeMenus() {
    await Menus.remove(PARENT_ID);
}

export async function updateGroup(group) {
    if (!Settings.get('showContextMenuOnTabs')) {
        return;
    }

    const groupProperties = await Groups.getMenuProperties(group, CONTEXT);
    await Menus.update(groupProperties.id, groupProperties);
}

export async function groupLoaded(group, windowId) {
    await updateGroup(group);
    await updateIconToGroup(windowId, true);
}

export async function groupUnloaded(group, windowId) {
    await updateGroup(group);
    await updateIconToGroup(windowId, false);
}

async function updateIconToGroup(windowId, enabled) {
    if (!Settings.get('showContextMenuOnTabs')) {
        return;
    }

    if ((await Windows.getFocusedNormalWindow())?.id === windowId) {
        await Menus.update(SET_ICON_TO_GROUP_ID, {
            enabled,
        });
    }
}

export async function groupAdded(group, windowId = null) {
    await remove(false);
    await create(false);
}

export async function groupRemoved(group) {
    if (!Settings.get('showContextMenuOnTabs')) {
        return;
    }

    const groupMenuId = await Groups.getMenuId(group.id, CONTEXT);
    await Menus.remove(groupMenuId);
}

export async function groupsUpdated(groups) {
    await remove(false);
    await create(false);
}

// listeners
export function addListeners() {
    Settings.on('changed.showContextMenuOnTabs', onShowContextMenuOnTabsChanged);
    Settings.on('changed.showArchivedGroups', onShowArchivedGroupsChanged);
    Listeners.windows.onFocusChanged.add(onWindowFocusChanged, {waitListener: false});
}

export function removeListeners() {
    Settings.off(onShowContextMenuOnTabsChanged);
    Settings.off(onShowArchivedGroupsChanged);
    Listeners.windows.onFocusChanged.remove(onWindowFocusChanged);
}

async function onShowContextMenuOnTabsChanged({newValue: showContextMenuOnTabs}) {
    using transaction = await Menus.transaction('tab-settings-changed-context-menu');

    logger.log('onShowContextMenuOnTabsChanged', {showContextMenuOnTabs});

    const exists = await Menus.has(PARENT_ID);

    if (showContextMenuOnTabs) {
        exists || await createMenus();
    } else {
        exists && await removeMenus();
    }
}

async function onShowArchivedGroupsChanged({newValue: showArchivedGroups}) {
    using transaction = await Menus.transaction('tab-settings-changed-archived-groups');

    // by the menu, not by its setting (docs/DESIGN-SETTINGS.md §6)
    if (!await Menus.has(PARENT_ID)) {
        return;
    }

    logger.log('onShowArchivedGroupsChanged', {showArchivedGroups});

    const {groups} = await Groups.load();

    for (const group of groups) {
        await updateGroup(group);
    }
}

async function onWindowFocusChanged(windowId) {
    if (windowId === browser.windows.WINDOW_ID_NONE) {
        return;
    }

    const isNormalWindow = await Windows.isNormalId(windowId);

    if (!isNormalWindow) {
        return;
    }

    if (!Settings.get('showContextMenuOnTabs')) {
        return;
    }

    const groupId = await browser.sessions.getWindowValue(windowId, 'groupId');

    await Menus.update(SET_ICON_TO_GROUP_ID, {
        enabled: Boolean(groupId),
    }).catch(logger.catchSilent('cant update', SET_ICON_TO_GROUP_ID));
}

// actions
export async function openInTemporaryContainer(info, tab) {
    using log = logger.start(openInTemporaryContainer, info, tab);

    await Tabs.create({
        ...SubGroups.detachTabGroupId(tab),
        index: null,
        active: info.button.RIGHT,
        // the original opens its copy: relatedAfterCurrent puts it right after (docs/BEHAVIOR-CREATE-TABS.md §14), a tree makes it a child
        openerTabId: tab.id,
        cookieStoreId: Constants.TEMPORARY_CONTAINER,
    }, {skipTrackingCreated: false});
}

export async function setIconAsGroupIcon(info, tab) {
    using log = logger.start(setIconAsGroupIcon, info, tab);

    const groupId = await browser.sessions.getWindowValue(tab.windowId, 'groupId');

    if (!groupId) {
        await Menus.update(info.menuItemId, {enabled: false})
            .catch(log.catchSilent('cant update', info.menuItemId));
        log.warn('no group found');
        return;
    }

    tab = Tabs.normalizeFavIcon(tab);
    await Groups.setIconUrl(groupId, tab.favIconUrl);
}

export async function moveToGroup(groupId, info, tab) {
    using log = logger.start(moveToGroup, info, tab);

    const tabIds = await Tabs.getHighlightedIds(tab.windowId, tab);

    await Tabs.move(tabIds, groupId, {
        showTab: info.button.RIGHT,
    });

    if (!info.button.RIGHT && Menus.isControlPressed(info)) {
        await Tabs.discard(tabIds);
    }
}

export async function createNewGroup(info, tab) {
    using log = logger.start(createNewGroup, info, tab);

    const tabIds = await Tabs.getHighlightedIds(tab.windowId, tab);

    await Groups.addByUser(info.button.RIGHT ? tab.windowId : undefined, tabIds, tab.title);
}
