// A prop of the tests, not a test: the data released versions of the add-on kept in their storage and wrote, the same,
// into a backup file. A sample holds every key of the defaults of its version, as the tags v5.3.1, v5.0.2 and v4.7 have
// them, and one group as that version created it. A test puts its own values over a sample.

const CONTEXT_MENU_TAB = ['open-in-new-window', 'reload', 'discard', 'remove', 'update-thumbnail', 'set-group-icon', 'move-tab-to-group'];
const CONTEXT_MENU_GROUP = ['open-in-new-window', 'sort-asc', 'sort-desc', 'discard', 'discard-other', 'export-to-bookmarks', 'unload', 'archive', 'rename', 'reload-all-tabs'];

// the hotkeys as the versions before 5.1 kept them: by the code of the key
const HOTKEYS_BY_KEY_CODE = [
    {ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, key: '`', keyCode: 192, action: 'load-next-group', groupId: 0},
    {ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, key: '`', keyCode: 192, action: 'load-prev-group', groupId: 0},
];

const OLD_DATA = {
    '5.3.1': {
        version: '5.3.1',
        groups: [{
            id: 1,
            title: 'Group of 5.3.1',
            iconColor: '#ff0000',
            iconUrl: null,
            iconViewType: 'main-squares',
            tabs: [],
            isArchive: false,
            discardTabsAfterHide: false,
            discardExcludeAudioTabs: false,
            prependTitleToWindow: false,
            exportToBookmarksWhenAutoBackup: true,
            leaveBookmarksOfClosedTabs: false,
            newTabContainer: 'firefox-default',
            ifDifferentContainerReOpen: false,
            excludeContainersForReOpen: [],
            isSticky: false,
            catchTabContainers: [],
            catchTabRules: '',
            moveToGroupIfNoneCatchTabRules: null,
            muteTabsWhenGroupCloseAndRestoreWhenOpen: false,
            showTabAfterMovingItIntoThisGroup: false,
            showOnlyActiveTabAfterMovingItIntoThisGroup: false,
            showNotificationAfterMovingTabIntoThisGroup: true,
            bookmarkId: null,
        }],
        lastCreatedGroupPosition: 1,

        defaultGroupProps: {},

        closePopupAfterChangeGroup: true,
        closePopupAfterSelectTab: false,
        openGroupAfterChange: false,
        alwaysAskNewGroupName: true,
        createNewGroupWhenOpenNewWindow: false,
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
        temporaryContainerTitle: 'Temporary container',

        contextMenuTab: CONTEXT_MENU_TAB,
        contextMenuGroup: CONTEXT_MENU_GROUP,

        autoBackupEnable: true,
        autoBackupLastBackupTimeStamp: 1,
        autoBackupIntervalKey: 'days',
        autoBackupIntervalValue: 1,
        autoBackupIncludeTabThumbnails: true,
        autoBackupIncludeTabFavIcons: true,
        autoBackupFolderName: '',
        autoBackupByDayIndex: true,

        theme: 'auto',

        hotkeys: [
            {value: 'Ctrl+Backquote', action: 'load-next-group', groupId: 0},
            {value: 'Ctrl+Shift+Backquote', action: 'load-prev-group', groupId: 0},
        ],
    },

    // before 5.1: the default group is kept by six settings of its own
    '5.0.2': {
        version: '5.0.2',
        groups: [{
            id: 1,
            title: 'Group of 5.0.2',
            iconColor: '#ff0000',
            iconUrl: null,
            iconViewType: 'main-squares',
            tabs: [],
            isArchive: false,
            newTabContainer: 'firefox-default',
            ifDifferentContainerReOpen: false,
            excludeContainersForReOpen: [],
            isMain: false,
            isSticky: false,
            catchTabContainers: [],
            catchTabRules: '',
            moveToMainIfNotInCatchTabRules: false,
            muteTabsWhenGroupCloseAndRestoreWhenOpen: false,
            showTabAfterMovingItIntoThisGroup: false,
            showOnlyActiveTabAfterMovingItIntoThisGroup: false,
            showNotificationAfterMovingTabIntoThisGroup: true,
            dontDiscardTabsAfterHideThisGroup: false,
            bookmarkId: null,
        }],
        lastCreatedGroupPosition: 1,

        discardTabsAfterHide: false,
        discardAfterHideExcludeAudioTabs: false,
        closePopupAfterChangeGroup: true,
        closePopupAfterSelectTab: false,
        openGroupAfterChange: false,
        alwaysAskNewGroupName: true,
        prependGroupTitleToWindowTitle: false,
        createNewGroupWhenOpenNewWindow: false,
        openManageGroupsInTab: true,
        showConfirmDialogBeforeGroupArchiving: true,
        showConfirmDialogBeforeGroupDelete: true,
        showNotificationAfterGroupDelete: true,
        showContextMenuOnTabs: true,
        showContextMenuOnLinks: true,
        exportGroupToMainBookmarkFolder: true,
        defaultBookmarksParent: 'toolbar_____',
        leaveBookmarksOfClosedTabs: false,
        showExtendGroupsPopupWithActiveTabs: false,
        showTabsWithThumbnailsInManageGroups: false,
        fullPopupWidth: false,
        temporaryContainerTitle: 'Temporary container',

        contextMenuTab: CONTEXT_MENU_TAB,
        contextMenuGroup: CONTEXT_MENU_GROUP,

        defaultGroupIconViewType: 'main-squares',
        defaultGroupIconColor: '',

        autoBackupEnable: true,
        autoBackupLastBackupTimeStamp: 1,
        autoBackupIntervalKey: 'days',
        autoBackupIntervalValue: 1,
        autoBackupIncludeTabThumbnails: true,
        autoBackupIncludeTabFavIcons: true,
        autoBackupGroupsToBookmarks: true,
        autoBackupGroupsToFile: true,
        autoBackupFolderName: '',
        autoBackupByDayIndex: true,

        theme: 'auto',

        hotkeys: HOTKEYS_BY_KEY_CODE,
    },

    // before 5.0: the dark theme is a switch of its own, there are no lists of the context menus
    '4.7': {
        version: '4.7',
        groups: [{
            id: 1,
            title: 'Group of 4.7',
            iconColor: '#ff0000',
            iconUrl: null,
            iconViewType: 'main-squares',
            tabs: [],
            isArchive: false,
            newTabContainer: 'firefox-default',
            ifDifferentContainerReOpen: false,
            excludeContainersForReOpen: [],
            isMain: false,
            isSticky: false,
            catchTabContainers: [],
            catchTabRules: '',
            moveToMainIfNotInCatchTabRules: false,
            muteTabsWhenGroupCloseAndRestoreWhenOpen: false,
            showTabAfterMovingItIntoThisGroup: false,
            dontDiscardTabsAfterHideThisGroup: false,
        }],
        lastCreatedGroupPosition: 1,

        discardTabsAfterHide: false,
        closePopupAfterChangeGroup: true,
        openGroupAfterChange: false,
        alwaysAskNewGroupName: true,
        prependGroupTitleToWindowTitle: false,
        createNewGroupWhenOpenNewWindow: false,
        showNotificationAfterMoveTab: true,
        openManageGroupsInTab: true,
        showConfirmDialogBeforeGroupArchiving: true,
        showConfirmDialogBeforeGroupDelete: true,
        showNotificationAfterGroupDelete: true,
        showContextMenuOnTabs: true,
        showContextMenuOnLinks: true,
        exportGroupToMainBookmarkFolder: true,
        defaultBookmarksParent: 'toolbar_____',
        leaveBookmarksOfClosedTabs: false,
        showExtendGroupsPopupWithActiveTabs: false,
        showTabsWithThumbnailsInManageGroups: false,
        fullPopupWidth: false,
        temporaryContainerTitle: 'Temporary container',

        defaultGroupIconViewType: 'main-squares',
        defaultGroupIconColor: '',

        autoBackupEnable: true,
        autoBackupLastBackupTimeStamp: 1,
        autoBackupIntervalKey: 'days',
        autoBackupIntervalValue: 1,
        autoBackupIncludeTabThumbnails: true,
        autoBackupIncludeTabFavIcons: true,
        autoBackupGroupsToBookmarks: true,
        autoBackupGroupsToFile: true,
        autoBackupFolderName: '',
        autoBackupBookmarksFolderName: 'STG bookmarks',

        enableDarkTheme: false,

        hotkeys: HOTKEYS_BY_KEY_CODE,
    },
};

// the settings of the format 6 a version holds under no name, an older one included
const SETTINGS_NEW_IN_6 = [
    'showArchivedGroups',
    'cloneSubGroupsWhenMovingTabs',
    'browserSettings',
    'autoBackupLocation',
    'syncEnable',
    'syncOptionsLocation',
    'syncIntervalKey',
    'syncIntervalValue',
    'syncTabFavIcons',
];

const SETTINGS_NOT_HELD = {
    '5.3.1': SETTINGS_NEW_IN_6,
    '5.0.2': SETTINGS_NEW_IN_6,
    '4.7': [...SETTINGS_NEW_IN_6, 'closePopupAfterSelectTab', 'contextMenuTab', 'contextMenuGroup'],
};

export const OLD_VERSIONS = Object.keys(OLD_DATA);

// the data of `version`, a copy of its own for every call
export function loadOldData(version) {
    return structuredClone(OLD_DATA[version]);
}

// the keys of the settings of the format 6 the data of `version` does not hold
export function loadSettingsNotHeld(version) {
    return SETTINGS_NOT_HELD[version].slice();
}
