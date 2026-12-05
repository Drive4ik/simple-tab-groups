
import '/js/prefixed-storage.js';
import Lang from '/js/lang.js';
import JSON from '/js/json.js';
import * as Constants from '/js/constants.js';
import * as Extensions from '/js/extensions.js';
import * as Utils from '/js/utils.js';
import * as Cache from '/js/cache.js';
import * as Tabs from '/js/tabs.js';
import * as Windows from '/js/windows.js';
import * as Messages from '/js/messages.js';

const storage = localStorage.create(Constants.MODULES.BACKGROUND);

export default [{
    version: '6',
    remove: [
        'windowsGroup',
        'showGroupCircleInSearchedTab',
        'enableKeyboardShortcutLoadNextPrevGroup',
        'enableKeyboardShortcutLoadByIndexGroup',
        'enableFastGroupSwitching',
        'enableFavIconsForNotLoadedTabs',
        'createNewGroupAfterAttachTabToNewWindow',
        'individualWindowForEachGroup',
        'openNewWindowWhenCreateNewGroup',
        'showNotificationIfGroupsNotSyncedAtStartup',
        'showGroupIconWhenSearchATab',
        'showUrlTooltipOnTabHover',
        'browserActionIconColor',
        'createThumbnailsForTabs',
        'useTabsFavIconsFromGoogleS2Converter',
        'doRemoveSTGNewTabUrls',
        'thumbnails',
        'followToLoadedGroupInSideBar',
        'withoutSession',
        'reverseTabsOnCreate',
        'enableDarkTheme',
        'autoBackupBookmarksFolderName',
        'exportGroupToMainBookmarkFolder',
        'showNotificationAfterMoveTab',
        'defaultGroupIconViewType',
        'defaultGroupIconColor',
        'discardTabsAfterHide',
        'discardAfterHideExcludeAudioTabs',
        'prependGroupTitleToWindowTitle',
        'autoBackupGroupsToFile',
        'autoBackupGroupsToBookmarks',
        'leaveBookmarksOfClosedTabs',
        'autoBackupLastBackupTimeStamp',
        'lastCreatedGroupPosition',
        'autoBackupFolderName',
        'autoBackupByDayIndex',
        'theme',
    ],
    async migration(data, place) {
        const migratedAt = Date.now();
        // only the storage is given a key it does not hold (docs/DESIGN-DATA.md §4)
        const isStorage = place === Constants.DATA_PLACE.STORAGE;

        // every key of the format 6 the storage lacks gets its 6.0 value (docs/DESIGN-DATA.md §4); the values are frozen
        // here: the live ones of a new install will drift in future versions
        const format6Values = {
            groups: [],

            defaultGroupProps: {},

            closePopupAfterChangeGroup: true,
            closePopupAfterSelectTab: false,
            openGroupAfterChange: false,
            showArchivedGroups: true,
            alwaysAskNewGroupName: true,
            createNewGroupWhenOpenNewWindow: false,
            cloneSubGroupsWhenMovingTabs: false,
            openManageGroupsInTab: true,
            showConfirmDialogBeforeGroupArchiving: true,
            showConfirmDialogBeforeGroupDelete: true,
            showNotificationAfterGroupDelete: true,
            showContextMenuOnTabs: true,
            showContextMenuOnLinks: true,
            defaultBookmarksParent: 'toolbar_____',
            showExtendGroupsPopupWithActiveTabs: false,
            showTabsWithThumbnailsInManageGroups: false,
            fullPopupWidth: false,
            temporaryContainerTitle: browser.i18n.getMessage('temporaryContainerTitle'),

            contextMenuTab: [
                'open-in-new-window',
                'reload',
                'discard',
                'remove',
                'update-thumbnail',
                'set-group-icon',
                'move-tab-to-group',
            ],
            contextMenuGroup: [
                'open-in-new-window',
                'sort-asc',
                'sort-desc',
                'discard',
                'discard-other',
                'export-to-bookmarks',
                'unload',
                'archive',
                'rename',
                'reload-all-tabs',
            ],

            autoBackupEnable: true,
            autoBackupIntervalKey: 'days',
            autoBackupIntervalValue: 1,
            autoBackupLocation: 'downloads',
            autoBackupFilePath: 'STG-backups-FF-{ff-version}/STG-backup {date-full} {time-short}',
            autoBackupIncludeTabThumbnails: true,
            autoBackupIncludeTabFavIcons: true,

            syncEnable: true,
            syncOptionsLocation: Constants.IS_AVAILABLE_SYNC_STORAGE ? 'ff-sync' : 'local',
            syncIntervalKey: 'days',
            syncIntervalValue: 1,
            syncTabFavIcons: false,

            colorScheme: 'auto',

            browserSettings: {},

            hotkeys: [
                {
                    value: `${Constants.IS_MAC ? 'Mac' : ''}Ctrl+Backquote`,
                    action: 'load-next-group',
                    groupId: null,
                }, {
                    value: `${Constants.IS_MAC ? 'Mac' : ''}Ctrl+Shift+Backquote`,
                    action: 'load-prev-group',
                    groupId: null,
                },
            ],
        };

        if (isStorage) {
            for (const key in format6Values) {
                if (!Object.hasOwn(data, key)) {
                    data[key] = structuredClone(format6Values[key]);
                }
            }
        }

        // options, by data shape

        if (Object.hasOwn(data, 'enableDarkTheme')) {
            data.theme = data.enableDarkTheme ? 'dark' : 'auto';
        }

        if (Object.hasOwn(data, 'theme')) {
            data.colorScheme = data.theme;
        }

        if (data.autoBackupFolderName?.toLowerCase() === 'stg-backups') {
            data.autoBackupFolderName = '';
        }

        // hotkeys, by data shape

        const keysMap = new Map([
            [110, 'Decimal'],
            [109, 'Subtract'],
            [106, 'Multiply'],
            [111, 'Divide'],
            [222, 'Quote'],
            [192, 'Backquote'],
            [13, 'Enter'],
            [191, 'Slash'],
            [220, 'Backslash'],
            [61, 'Equal'],
            [173, 'Minus'],
            [32, 'Space'],
            [188, 'Comma'],
            [190, 'Period'],
            [59, 'Semicolon'],

            ...['Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'Enter'].map(value => [value, value]),
        ]);

        function normalizeHotkeyKey({key, keyCode}) {
            return keysMap.get(keyCode) || keysMap.get(key) || key?.toUpperCase();
        }

        for (const hotkey of data.hotkeys ?? []) {
            if (typeof hotkey.action === 'object' && hotkey.action !== null) {
                if (hotkey.action.groupId) {
                    hotkey.groupId = hotkey.action.groupId;
                }

                hotkey.action = hotkey.action.id;
            }

            if (hotkey.action === 'move-active-tab-to-custom-group') {
                hotkey.action = 'move-selected-tabs-to-custom-group';
            }

            if (Object.hasOwn(hotkey, 'key') || Object.hasOwn(hotkey, 'keyCode')) {
                if (!hotkey.value) {
                    const valueParts = [];

                    if (hotkey.ctrlKey) {
                        valueParts.push(Constants.IS_MAC ? 'MacCtrl' : 'Ctrl');
                    }

                    if (hotkey.metaKey) {
                        valueParts.push('Command');
                    }

                    if (hotkey.altKey) {
                        valueParts.push('Alt');
                    }

                    if (hotkey.shiftKey) {
                        valueParts.push('Shift');
                    }

                    valueParts.push(normalizeHotkeyKey(hotkey));

                    hotkey.value = valueParts.join('+');
                }

                delete hotkey.ctrlKey;
                delete hotkey.shiftKey;
                delete hotkey.altKey;
                delete hotkey.metaKey;
                delete hotkey.key;
                delete hotkey.keyCode;
            }
        }

        // saved tabs, by url shape

        const stubPath = new URL(Constants.PAGES.HELP.UNSUPPORTED_URL).pathname;

        // before 6 the stub page kept the url in the hash
        function getStubbedUrl(url) {
            if (Extensions.isExtensionUrl(url)) {
                const {pathname, hash} = new URL(url);

                if (pathname === stubPath && hash) {
                    return hash.slice(1);
                }
            }

            return null;
        }

        function migrateTabUrls(tabs) {
            for (const tab of tabs) {
                tab.url = getStubbedUrl(tab.url) ?? tab.url;
                Tabs.tabUrlToAddon(tab);
            }
        }

        // groups, by data shape

        const autoMovePropsRenames = [
            ['showTabAfterMovingItIntoThisGroup', 'afterAutoMoveShowTab'],
            ['showOnlyActiveTabAfterMovingItIntoThisGroup', 'afterAutoMoveShowOnlyActiveTab'],
            ['showNotificationAfterMovingTabIntoThisGroup', 'afterAutoMoveShowNotification'],
        ];

        function renameAutoMoveProps(obj) {
            for (const [oldKey, newKey] of autoMovePropsRenames) {
                if (Object.hasOwn(obj, oldKey)) {
                    obj[newKey] = obj[oldKey];
                    delete obj[oldKey];
                }
            }
        }

        // the 6.0-era group defaults, frozen: the live Groups.create defaults will drift in future versions
        const exampleGroup = {
            iconUrl: null,
            iconViewType: 'main-squares',
            isArchive: false,
            discardTabsAfterHide: false,
            discardExcludeAudioTabs: false,
            prependTitleToWindow: false,
            uploadToCloud: true,
            exportToBookmarks: true,
            newTabContainer: Constants.DEFAULT_COOKIE_STORE_ID,
            ifDifferentContainerReOpen: false,
            excludeContainersForReOpen: [],
            isSticky: false,
            catchTabContainers: [],
            catchTabRules: '',
            moveToGroupIfNoneCatchTabRules: null,
            muteTabsWhenGroupCloseAndRestoreWhenOpen: false,
            afterAutoMoveShowTab: false,
            afterAutoMoveShowOnlyActiveTab: false,
            afterAutoMoveShowNotification: true,
            subGroups: [],
        };

        const mainGroupId = data.groups.find(group => group.isMain)?.id;

        for (const group of data.groups) {
            delete group.windowId;
            delete group.classList;
            delete group.colorCircleHtml;
            delete group.isExpanded;

            group.title = String(group.title);

            if (Object.hasOwn(group, 'moveNewTabsToThisGroupByRegExp')) {
                group.catchTabRules = group.moveNewTabsToThisGroupByRegExp || '';
                delete group.moveNewTabsToThisGroupByRegExp;
            }

            if (Object.hasOwn(group, 'iconViewType')) {
                group.iconViewType ??= 'main-squares';
            }

            if (Object.hasOwn(group, 'catchTabContainers')) {
                group.catchTabContainers ??= [];
            }

            if (Object.hasOwn(group, 'ifNotDefaultContainerReOpenInNew')) {
                group.ifDifferentContainerReOpen = group.ifNotDefaultContainerReOpenInNew;
                delete group.ifNotDefaultContainerReOpenInNew;
            }

            if (!group.newTabContainer) {
                if (Object.hasOwn(group, 'newTabContainer')) {
                    group.newTabContainer = Constants.DEFAULT_COOKIE_STORE_ID;
                }

                if (Object.hasOwn(group, 'ifDifferentContainerReOpen')) {
                    group.ifDifferentContainerReOpen = false;
                }
            }

            if (Object.hasOwn(group, 'excludeContainersForReOpen')) {
                group.excludeContainersForReOpen ??= [];
            }

            if (Object.hasOwn(group, 'isMain') || Object.hasOwn(group, 'moveToMainIfNotInCatchTabRules')) {
                group.moveToGroupIfNoneCatchTabRules = (group.moveToMainIfNotInCatchTabRules && mainGroupId) ? mainGroupId : null;
                delete group.isMain;
                delete group.moveToMainIfNotInCatchTabRules;
            }

            // before 5.1 these three were common settings: a group gets them when the data holds the setting
            if (!Object.hasOwn(group, 'discardTabsAfterHide') && Object.hasOwn(data, 'discardTabsAfterHide')) {
                group.discardTabsAfterHide = !!data.discardTabsAfterHide && !group.dontDiscardTabsAfterHideThisGroup;
            }

            delete group.dontDiscardTabsAfterHideThisGroup;

            if (!Object.hasOwn(group, 'discardExcludeAudioTabs') && Object.hasOwn(data, 'discardAfterHideExcludeAudioTabs')) {
                group.discardExcludeAudioTabs = !!group.discardTabsAfterHide && !!data.discardAfterHideExcludeAudioTabs;
            }

            if (!Object.hasOwn(group, 'prependTitleToWindow') && Object.hasOwn(data, 'prependGroupTitleToWindowTitle')) {
                group.prependTitleToWindow = !!data.prependGroupTitleToWindowTitle;
            }

            if (Object.hasOwn(data, 'autoBackupGroupsToBookmarks') && !Object.hasOwn(group, 'exportToBookmarksWhenAutoBackup')) {
                group.exportToBookmarksWhenAutoBackup = !!data.autoBackupGroupsToBookmarks;
            }

            renameAutoMoveProps(group);

            if (Object.hasOwn(data, 'showNotificationAfterMoveTab') && !Object.hasOwn(group, 'afterAutoMoveShowNotification')) {
                group.afterAutoMoveShowNotification = data.showNotificationAfterMoveTab;
            }

            group.tabs = Tabs.withOffsets(group.tabs.filter(Boolean), undefined, {removeIds: true});

            for (const tab of group.tabs) {
                // the archives of 5.x carry no lastAccessed - DESIGN-CLOUD-UPLOAD.md §6
                if (group.isArchive) {
                    tab.lastAccessed ??= migratedAt;
                }

                if (tab.session) {
                    if (tab.session.favIconUrl) {
                        tab.favIconUrl = tab.session.favIconUrl;
                    }

                    if (tab.session.thumbnail) {
                        tab.thumbnail = tab.session.thumbnail;
                    }

                    delete tab.session;
                }
            }

            delete group.leaveBookmarksOfClosedTabs;
            delete group.bookmarkId;

            if (Object.hasOwn(group, 'exportToBookmarksWhenAutoBackup')) {
                group.exportToBookmarks = group.exportToBookmarksWhenAutoBackup;
                delete group.exportToBookmarksWhenAutoBackup;
            }

            migrateTabUrls(group.tabs);

            if (isStorage) {
                for (const key in exampleGroup) {
                    if (!Object.hasOwn(group, key)) {
                        group[key] = structuredClone(exampleGroup[key]);
                    }
                }
            }
        }

        for (const tab of data.pinnedTabs ?? []) {
            delete tab.id;
            delete tab.openerTabId;
        }

        migrateTabUrls(data.pinnedTabs ?? []);

        // defaultGroupProps, by data shape

        // before 5.1 the default group was kept by these settings
        const hasOldDefaultGroupKeys = [
            'defaultGroupIconViewType',
            'defaultGroupIconColor',
            'discardTabsAfterHide',
            'discardAfterHideExcludeAudioTabs',
            'prependGroupTitleToWindowTitle',
            'autoBackupGroupsToBookmarks',
        ].some(key => Object.hasOwn(data, key));

        if (!Object.hasOwn(data, 'defaultGroupProps') && hasOldDefaultGroupKeys) {
            data.defaultGroupProps = {};
        }

        if (Object.hasOwn(data, 'defaultGroupProps')) {
            renameAutoMoveProps(data.defaultGroupProps);

            if (data.defaultGroupIconViewType && data.defaultGroupIconViewType !== 'main-squares') {
                data.defaultGroupProps.iconViewType ??= data.defaultGroupIconViewType;
            }

            if (data.defaultGroupIconColor) {
                data.defaultGroupProps.iconColor ??= data.defaultGroupIconColor;
            }

            if (data.discardTabsAfterHide) {
                data.defaultGroupProps.discardTabsAfterHide ??= true;

                if (data.discardAfterHideExcludeAudioTabs) {
                    data.defaultGroupProps.discardExcludeAudioTabs ??= true;
                }
            }

            if (data.prependGroupTitleToWindowTitle) {
                data.defaultGroupProps.prependTitleToWindow ??= true;
            }

            if (data.autoBackupGroupsToBookmarks) {
                data.defaultGroupProps.exportToBookmarksWhenAutoBackup ??= true;
            }

            delete data.defaultGroupProps.leaveBookmarksOfClosedTabs;

            if (data.defaultGroupProps.exportToBookmarksWhenAutoBackup !== undefined) {
                data.defaultGroupProps.exportToBookmarks = data.defaultGroupProps.exportToBookmarksWhenAutoBackup;
            }

            delete data.defaultGroupProps.exportToBookmarksWhenAutoBackup;
        }

        if (isStorage) {
            // the key is consumed here; a repeated run after a crash must not force false
            if (localStorage.showArchivedGroupsInPopup !== undefined) {
                data.showArchivedGroups = localStorage.showArchivedGroupsInPopup === '1';
            }

            // a crashed earlier run has already consumed these source keys - a repeated run
            // must not overwrite the transferred values with emptiness
            // the 5.x stamp is in seconds, 1 is its default: no backup yet
            storage.autoBackupLastTimeStamp = data.autoBackupLastBackupTimeStamp > 1 ? data.autoBackupLastBackupTimeStamp * 1000 : storage.autoBackupLastTimeStamp;
            storage.mainBookmarksFolderId = localStorage.mainBookmarksFolderId ?? storage.mainBookmarksFolderId;
            storage.showTabsInThisWindowWereHidden = Number(localStorage.showTabsInThisWindowWereHidden) || storage.showTabsInThisWindowWereHidden || 0;

            delete localStorage.START_TIME;
            delete localStorage.autoBackupLastTimeStamp;
            delete localStorage.mainBookmarksFolderId;
            delete localStorage.showArchivedGroupsInPopup;
            delete localStorage.showTabsInThisWindowWereHidden;
            delete localStorage.optionsSection;
            delete localStorage.enableDebug;

            try {
                let errorLogs = localStorage.errorLogs;
                delete localStorage.errorLogs;
                errorLogs = JSON.parse(errorLogs);

                if (Array.isArray(errorLogs) && errorLogs.length) {
                    localStorage.create(Constants.MODULES.LOGGER).errors = errorLogs;
                }
            } catch {}

            // pre-3.0 stg-newtab pages: reopen with their target urls, the user must not lose these tabs
            const stgNewTabs = await browser.tabs.query({
                url: 'moz-extension://*/stg-newtab/newtab.html*',
            });

            if (stgNewTabs.length) {
                for (const tab of stgNewTabs) {
                    delete tab.groupId; // the browser's groupId conflicts with the STG groupId key
                    tab.url = new URL(tab.url).searchParams.get('url');
                }

                const savedTabs = Tabs.withOffsets(stgNewTabs);
                const {aligned} = await Tabs.createMultiple(stgNewTabs);

                await Tabs.applyOpeners(savedTabs, aligned);

                await Tabs.remove(stgNewTabs);
            }

            await Tabs.restoreOldExtensionUrls(tab => {
                const stubbedUrl = getStubbedUrl(tab.browserUrl);

                if (stubbedUrl) {
                    Tabs.wrapUnsupportedUrl(stubbedUrl);
                }

                return tab.browserUrl;
            });
        }

        // ! MIGRATE group ids from small int to UUID

        const groupIdsMap = new Map;

        async function createGroupUUID(group) {
            // the same id in every place: a backup file and the cloud lack the keys the storage has been given by now
            const similarityData = [
                group.title,
                group.iconUrl ?? null,
                group.iconColor,
                group.iconViewType ?? 'main-squares',
            ];

            let newGroupId = await Utils.dataToUUIDv8(similarityData);

            if (groupIdsMap.values().some(id => id === newGroupId)) {
                newGroupId = await Utils.dataToUUIDv8([group.id, ...similarityData]);
            }

            return newGroupId;
        }

        // an id that is already a UUID keeps its identity - a repeated run and UUID-era
        // pre-6 data must not re-mint ids the sessions already reference
        for (const group of data.groups) {
            if (Utils.isUUID(group.id)) {
                groupIdsMap.set(group.id, group.id);
            }
        }

        for (const group of data.groups) {
            if (!Utils.isUUID(group.id)) {
                const oldGroupId = String(group.id);
                const newGroupId = await createGroupUUID(group);

                groupIdsMap.set(oldGroupId, newGroupId);
                group.id = newGroupId;
            }

            if (isStorage || Object.hasOwn(group, 'iconColor')) {
                // only after the id: a random color inside the similarity data would break
                // the deterministic id on a repeated run
                if (group.iconColor === undefined || group.iconColor === 'undefined') { // fix missed group icons :)
                    group.iconColor = Utils.randomColor();
                }

                if (!group.iconColor?.trim()) {
                    group.iconColor = 'transparent';
                }
            }
        }

        function getNewGroupId(groupId) {
            if (!groupId) {
                return null;
            }

            return groupIdsMap.get(String(groupId)) || null;
        }

        for (const group of data.groups) {
            if (group.moveToGroupIfNoneCatchTabRules) {
                group.moveToGroupIfNoneCatchTabRules = getNewGroupId(group.moveToGroupIfNoneCatchTabRules);
            }
        }

        if (Object.hasOwn(data, 'defaultGroupProps')) {
            if (data.defaultGroupProps.moveToGroupIfNoneCatchTabRules) {
                data.defaultGroupProps.moveToGroupIfNoneCatchTabRules = getNewGroupId(data.defaultGroupProps.moveToGroupIfNoneCatchTabRules);
            }

            if (!data.defaultGroupProps.moveToGroupIfNoneCatchTabRules) {
                delete data.defaultGroupProps.moveToGroupIfNoneCatchTabRules;
            }
        }

        for (const hotkey of data.hotkeys ?? []) {
            hotkey.groupId = getNewGroupId(hotkey.groupId);
        }

        // the tabs of closed windows waiting to be restored: their groups get the new ids, their id/openerTabId become offsets
        if (data.tabsToRestore) {
            for (const tab of data.tabsToRestore) {
                tab.groupId = getNewGroupId(tab.groupId);
            }

            migrateTabUrls(data.tabsToRestore);

            data.tabsToRestore = Windows.rebuildTabsToRestore(data.tabsToRestore, tab => tab.groupId);

            // gone from the data, so from the storage too (docs/DESIGN-DATA.md §4)
            if (!data.tabsToRestore.length) {
                delete data.tabsToRestore;
            }
        }

        if (isStorage) {
            // pre-4.0 model: tabs of not loaded groups exist only in the saved data - adopt the
            // live tabs and create the missing ones, otherwise the commit strips them away forever
            if (data.groups.some(group => !group.isArchive && group.tabs.length)) {
                const preWindows = await Windows.load(true, {includeFavIconUrl: true, includeThumbnail: true});

                // Windows.load swallows API errors into an empty list; committing without the
                // materialization would strip these tabs away forever - abort instead, the
                // untouched data will retry on the next start
                if (!preWindows.length) {
                    throw Lang('notFoundWindowsAddonStoppedWorking');
                }

                await Promise.allSettled(preWindows.map(win => Tabs.createTempActiveTab(win.id, false, 'about:blank')));

                const allTabs = preWindows.flatMap(win => win.tabs);

                await Tabs.hide(allTabs);

                data.groups = await Tabs.reconcile(data.groups, allTabs);
            }

            // update group id for all windows
            const windows = await browser.windows.getAll({
                windowTypes: [browser.windows.WindowType.NORMAL],
            });

            await Promise.allSettled(windows.map(async win => {
                const groupId = await browser.sessions.getWindowValue(win.id, 'groupId');

                // already a UUID - an interrupted earlier run rewrote this window; the repeated
                // run has no int→UUID mapping for it and must not erase the binding
                if (Utils.isUUID(groupId)) {
                    return;
                }

                const newGroupId = getNewGroupId(groupId);

                if (newGroupId) {
                    await Cache.setWindowGroup(win.id, newGroupId);
                } else {
                    await Cache.removeWindowGroup(win.id);
                }
            }));

            // update group id for all tabs
            const tabs = await browser.tabs.query({
                pinned: false,
                windowType: browser.windows.WindowType.NORMAL,
            });

            await Promise.allSettled(tabs.map(async tab => {
                delete tab.groupId; // the browser's groupId conflicts with the STG groupId key
                const groupId = await browser.sessions.getTabValue(tab.id, 'groupId');

                // already a UUID - an interrupted earlier run rewrote this tab; the repeated
                // run has no int→UUID mapping for it and must not erase the membership
                if (Utils.isUUID(groupId)) {
                    return;
                }

                const newGroupId = getNewGroupId(groupId);

                if (groupId) {
                    if (newGroupId) {
                        await Cache.setTabGroup(tab.id, newGroupId);
                    } else {
                        await Cache.removeTabGroup(tab.id);
                    }
                }
            }));

            // adopt the live groups of each window as sub-groups: per-tab membership → sessions,
            // metadata → the STG group that OWNS the member tabs. Hidden tabs keep their live
            // membership (docs/BEHAVIOR-TABGROUPS.md §4) and pre-5.5 STG hid tabs without
            // ungrouping, so one live group can span several STG groups: visible members belong
            // to the window's active group, hidden ones to their unloaded groups. Every
            // (live group, owner) pair gets its OWN sub-group id - one id never lives in two STG
            // groups. The id minting is inlined - group identity must not depend on evolving
            // module code
            await Promise.allSettled(windows.map(async win => {
                const liveGroups = await browser.tabGroups.query({windowId: win.id});

                if (!liveGroups.length) {
                    return;
                }

                const liveGroupById = new Map(liveGroups.map(liveGroup => [liveGroup.id, liveGroup]));
                const activeStgGroupId = await browser.sessions.getWindowValue(win.id, 'groupId');

                const winTabs = await browser.tabs.query({
                    windowId: win.id,
                    pinned: false,
                });

                const subGroupIdByOwnerAndLiveId = new Map;

                for (const tab of winTabs) {
                    const liveGroup = liveGroupById.get(tab.groupId);

                    if (!liveGroup) {
                        continue;
                    }

                    const sessionGroupId = await browser.sessions.getTabValue(tab.id, 'groupId');
                    const ownerGroupId = sessionGroupId ?? (tab.hidden ? null : activeStgGroupId) ?? null;
                    const key = `${ownerGroupId}:${liveGroup.id}`;

                    let subGroupId = subGroupIdByOwnerAndLiveId.get(key);

                    if (!subGroupId) {
                        subGroupId = self.crypto.randomUUID().slice(0, 8);
                        subGroupIdByOwnerAndLiveId.set(key, subGroupId);

                        const ownerGroup = data.groups.find(gr => gr.id === ownerGroupId);

                        if (ownerGroup && !ownerGroup.isArchive) {
                            ownerGroup.subGroups.push({
                                id: subGroupId,
                                title: liveGroup.title,
                                collapsed: liveGroup.collapsed,
                                color: liveGroup.color,
                            });
                        }
                    }

                    await Cache.setTabSubGroupId(tab.id, subGroupId);
                }
            }));

            // migrate STG addons
            const STG_GROUP_NOTES_ID = 'stg-plugin-group-notes@drive4ik';
            const result = await Messages.sendExternalMessage(STG_GROUP_NOTES_ID, {
                action: 'get-backup',
            });

            if (result?.backup) {
                const backupData = {};
                const keyStart = 'group-';
                let hasOldKeys = false;

                for (const [key, value] of Object.entries(result.backup)) {
                    let groupId;

                    if (Number(key) == key) {
                        groupId = Number(key);
                    } else if (key.startsWith(keyStart)) {
                        const keyPart = key.slice(keyStart.length);

                        if (!Utils.isUUID(keyPart)) {
                            groupId = Number(keyPart);
                        }
                    }

                    // set-backup replaces the WHOLE plugin storage - unknown keys (plugin
                    // options, notes already keyed by UUID) must survive the round trip
                    if (groupId === undefined) {
                        backupData[key] = value;
                        continue;
                    }

                    hasOldKeys = true;

                    const newGroupId = getNewGroupId(groupId);

                    if (newGroupId) {
                        backupData[`${keyStart}${newGroupId}`] = value;
                    }
                }

                if (hasOldKeys) {
                    await Messages.sendExternalMessage(STG_GROUP_NOTES_ID, {
                        action: 'set-backup',
                        backup: backupData,
                    });
                }
            }
        }

        // migrate backup folder to file path
        if (Object.hasOwn(data, 'autoBackupFolderName') || Object.hasOwn(data, 'autoBackupByDayIndex')) {
            data.autoBackupFilePath = data.autoBackupFolderName || '';

            if (
                !data.autoBackupFolderName?.length ||
                /^STG\-backups\-FF\-[a-z\d\.]+$/.test(data.autoBackupFolderName) ||
                /^STG\-backups\-(win|linux|mac|openbsd)\-\d+$/.test(data.autoBackupFolderName)
            ) {
                data.autoBackupFilePath = `STG-backups-FF-{ff-version}/`;
            } else {
                data.autoBackupFilePath += '/';
            }

            if (data.autoBackupByDayIndex) {
                data.autoBackupFilePath += `auto-stg-backup-day-of-month-{day-2-digit}@drive4ik`;
            } else {
                data.autoBackupFilePath += `STG-backup {date-full} {time-short}@drive4ik`;
            }
        }
    },
}];
