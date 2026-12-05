
import * as Constants from '/js/constants.js';
import * as Menus from '/js/menus.js';
import * as Containers from '/js/containers.js';
import * as Tabs from '/js/tabs.js';
import * as Groups from '/js/groups.js';
import * as Settings from '/js/settings.js';
import Logger from '/js/logger.js';
import Lang from '/js/lang.js';

const CONTEXT = Menus.ContextType.LINK;
const PARENT_ID = CONTEXT;

const MODULE_NAME = 'menus-link';

const logger = new Logger(MODULE_NAME, {debugOnly: true});

export async function create(withExtra = true) {
    using log = logger.start(create, {withExtra});
    const showContextMenuOnLinks = Settings.get('showContextMenuOnLinks');

    if (showContextMenuOnLinks) {
        await createMenus();
    }

    if (withExtra) {
        // there are no extra menus
    }

    log.log({showContextMenuOnLinks});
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
        title: Lang('openLinkInGroupTitle'),
        context: CONTEXT,
    });

    for (const group of groups) {
        const groupProperties = await Groups.getMenuProperties(group, CONTEXT);

        await Menus.create({
            ...groupProperties,
            parentId: PARENT_ID,
            module: [MODULE_NAME, 'openInGroup', group.id],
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
}

async function removeMenus() {
    await Menus.remove(PARENT_ID);
}

export async function updateGroup(group) {
    if (!Settings.get('showContextMenuOnLinks')) {
        return;
    }

    const groupProperties = await Groups.getMenuProperties(group, CONTEXT);
    await Menus.update(groupProperties.id, groupProperties);
}

export async function groupLoaded(group, windowId) {
    await updateGroup(group);
}

export async function groupUnloaded(group, windowId) {
    await updateGroup(group);
}

export async function groupAdded(group, windowId = null) {
    await remove(false);
    await create(false);
}

export async function groupRemoved(group) {
    if (!Settings.get('showContextMenuOnLinks')) {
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
    Settings.on('changed.showContextMenuOnLinks', onShowContextMenuOnLinksChanged);
    Settings.on('changed.showArchivedGroups', onShowArchivedGroupsChanged);
}

export function removeListeners() {
    Settings.off(onShowContextMenuOnLinksChanged);
    Settings.off(onShowArchivedGroupsChanged);
}

async function onShowContextMenuOnLinksChanged({newValue: showContextMenuOnLinks}) {
    using transaction = await Menus.transaction('link-settings-changed-context-menu');

    logger.log('onShowContextMenuOnLinksChanged', {showContextMenuOnLinks});

    const exists = await Menus.has(PARENT_ID);

    if (showContextMenuOnLinks) {
        exists || await createMenus();
    } else {
        exists && await removeMenus();
    }
}

async function onShowArchivedGroupsChanged({newValue: showArchivedGroups}) {
    using transaction = await Menus.transaction('link-settings-changed-archived-groups');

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

// actions
export async function openInTemporaryContainer(info) {
    using log = logger.start(openInTemporaryContainer, info);

    await Tabs.create({
        url: info.linkUrl,
        title: info.linkText,
        active: info.button.RIGHT,
        cookieStoreId: Constants.TEMPORARY_CONTAINER,
    }, {skipTrackingCreated: false});
}

export async function openInGroup(groupId, info, tab) {
    using log = logger.start(openInGroup, groupId, info);

    const newTab = await Tabs.add(groupId, undefined, info.linkUrl, info.linkText);

    if (info.button.RIGHT) {
        await Groups.apply(tab?.windowId, groupId, newTab.id); // the window of the click; a link in the sidebar has no tab, then the window in focus
    }
}

export async function createNewGroup(info, tab) {
    using log = logger.start(createNewGroup, info);

    const {group} = await Groups.addByUser(undefined, undefined, info.linkText);

    if (group) {
        const newTab = await Tabs.add(group.id, undefined, info.linkUrl, info.linkText);

        if (info.button.RIGHT) {
            await Groups.apply(tab?.windowId, group.id, newTab.id);
        }
    }

    log.log(group?.id);
}
