import '/js/prefixed-storage.js';
import Lang from '/js/lang.js?translate-page';
import {getExtensionStartTime} from '/js/listeners.js';
import * as Messages from '/js/messages.js';
import {setDebug} from '/js/logger.js';
import * as Constants from '/js/constants.js';
import * as File from '/js/file.js';
import * as Cache from '/js/cache.js';
import * as SubGroups from '/js/sub-groups.js';

const mainStorage = localStorage.create(Constants.MODULES.BACKGROUND);

const $ = document.querySelector.bind(document),
    wasAutoDebug = isAutoDebug(),
    debugStatus = $('#debugStatus'),
    enableDebugButton = $('#enableDebug'),
    disableDebugButton = $('#disableDebug');

reloadState();

const {sendMessageModule} = Messages.connectToBackground('stg-debug', 'show-error-notification', () => {
    reloadState();
    browser.windows.update(browser.windows.WINDOW_ID_CURRENT, {focused: true});
});

function reloadState() {
    enableDebugButton.classList.toggle('hidden', !!mainStorage.debugMode);
    disableDebugButton.classList.toggle('hidden', !mainStorage.debugMode);

    if (wasAutoDebug || isAutoDebug()) {
        debugStatus.classList = 'auto-enabled';
        $('#mainTitle').innerText = Lang('helpPageStgDebugAutoDebugMainTitle');
    } else if (mainStorage.debugMode) {
        debugStatus.classList = 'enabled';
    }
}

function isAutoDebug() {
    return mainStorage.debugMode === Constants.DEBUG.AUTO;
}

function enableDebug() {
    setDebug(Constants.DEBUG.MANUAL);
    debugStatus.classList = 'enabled';
    enableDebugButton.classList.add('hidden');
    disableDebugButton.classList.remove('hidden');
}

async function disableDebug() {
    setDebug(null);
    debugStatus.classList = '';
    enableDebugButton.classList.remove('hidden');
    disableDebugButton.classList.add('hidden');
    await saveConsoleLogs();
}

const USER_DATA_KEYS = new Set(['title', 'proposalTitle', 'linkText', 'selectionText', 'icon', 'icons', 'iconUrl', 'favIconUrl', 'thumbnail', 'filename', 'catchTabRules', 'autoBackupFilePath', 'temporaryContainerTitle']);
const urls = new Map; // url → URL_n / FILE_n / VIEW_SOURCE_n / URL_CONTAINS_URL_n
let urlIndex = 1;

function normalizeAndClear(obj, objKey) {
    if (mainStorage.IS_TEMPORARY) {
        return obj;
    }

    if (Array.isArray(obj)) {
        return obj.map(normalizeAndClear);
    } else if (typeof obj === 'object') {
        for (const key in obj) {
            if (USER_DATA_KEYS.has(key)) {
                obj[key] = obj[key] ? ('some ' + key) : obj[key];
            } else {
                obj[key] = normalizeAndClear(obj[key], key);
            }
        }

        return obj;
    } else if (String(obj).startsWith('data:image')) {
        return urls.getOrInsertComputed(obj, () => 'DATA_IMAGE_' + urlIndex++);
    } else if (String(obj).startsWith('http')) {
        return urls.getOrInsertComputed(obj, () => 'URL_' + urlIndex++);
    } else if (String(obj).startsWith('file:')) {
        return urls.getOrInsertComputed(obj, () => 'FILE_' + urlIndex++);
    } else if (String(obj).startsWith('view-source:')) {
        return urls.getOrInsertComputed(obj, () => 'VIEW_SOURCE_' + urlIndex++);
    } else if (String(obj).includes('url=')) { // about:reader, the wrapper pages
        return urls.getOrInsertComputed(obj, () => 'URL_CONTAINS_URL_' + urlIndex++);
    } else if (typeof obj === 'string' && obj.includes(Constants.STG_BASE_URL) && objKey !== 'UUID') {
        return obj.replaceAll(Constants.STG_BASE_URL, '');
    }

    return obj;
}

const CRITICAL_ERRORS = [];
function onCatch(message, resultObjType, ...args) {
    return nativeError => {
        const ERROR = {
            error: {
                message: `can't load ${message}: ` + nativeError?.message,
                errorFileName: nativeError?.fileName,
                lineNumber: nativeError?.lineNumber,
                columnNumber: nativeError?.columnNumber,
                stack: nativeError?.stack?.split?.('\n'),
            },
            args,
        };

        CRITICAL_ERRORS.push(ERROR);

        if (resultObjType === Array) {
            return [ERROR];
        }

        return ERROR;
    }
}

async function getUpTime() {
    const EXTENSION_START_TIME = await getExtensionStartTime();
    return Math.ceil((Date.now() - EXTENSION_START_TIME) / 1000);
}

async function saveConsoleLogs() {
    const [
            UP_TIME,
            platformInfo,
            extensions,
            storage,
            permissionBookmarks,
            permissionNativeMessaging,
            permissionBrowserSettings,
            windows,
            tabs,
            logs,
            errorLogs,
        ] = await Promise.all([
            getUpTime(),
            browser.runtime.getPlatformInfo().catch(onCatch('getPlatformInfo', Object)),
            browser.management.getAll().catch(onCatch('management', Array)),
            browser.storage.local.get().catch(onCatch('storage', Object)),
            browser.permissions.contains(Constants.PERMISSIONS.BOOKMARKS).catch(onCatch('permissions BOOKMARKS', Object)),
            browser.permissions.contains(Constants.PERMISSIONS.NATIVE_MESSAGING).catch(onCatch('permissions NATIVE_MESSAGING', Object)),
            browser.permissions.contains(Constants.PERMISSIONS.BROWSER_SETTINGS).catch(onCatch('permissions BROWSER_SETTINGS', Object)),
            browser.windows.getAll({
                windowTypes: [browser.windows.WindowType.NORMAL],
            }).catch(onCatch('windows', Array)),
            browser.tabs.query({}).catch(onCatch('tabs', Array)),
            sendMessageModule('Logs.get').catch(onCatch('logs', Array)),
            sendMessageModule('Errors.get').catch(onCatch('errorLogs', Array)),
        ]);

    let loadedWindows = await Promise.all(windows.map(Cache.loadWindowSession));
    loadedWindows = loadedWindows.filter(Boolean);

    tabs.forEach(SubGroups.detachTabGroupId);
    let loadedTabs = await Promise.all(tabs.map(tab => Cache.loadTabSession(tab)));
    loadedTabs = loadedTabs.filter(Boolean);

    const filteredExtensions = (() => {
        try {
            return extensions
                .filter(({id, enabled, type}) => !id.endsWith('@search.mozilla.org') && enabled && type === browser.management.ExtensionType.EXTENSION)
                .map(({id, name, version, hostPermissions}) => ({id, name, version, hostPermissions}))
        } catch (e) {
            return onCatch('filter extensions', Array, extensions)(e);
        }
    })();

    const LOGS_OBJ = normalizeAndClear({
        CRITICAL_ERRORS,
        addon: {
            version: Constants.MANIFEST.version,
            upTime: UP_TIME + ' sec',
            UUID: Constants.STG_BASE_URL,
            permissions: {
                bookmarks: permissionBookmarks,
                nativeMessaging: permissionNativeMessaging,
                browserSettings: permissionBrowserSettings,
            },
            storage,
        },
        browserInfo: {
            browserAndOS: {
                ...platformInfo,
                ...Constants.BROWSER,
            },
            extensions: filteredExtensions,
        },
        windows: loadedWindows,
        tabs: loadedTabs,
        logs,
        errorLogs,
    });

    const savedId = await File.save(LOGS_OBJ, 'STG-debug-logs.json');

    if (savedId) {
        await Promise.all([
            sendMessageModule('Logs.clear'),
            sendMessageModule('Errors.clear'),
        ]);
    }
}

function onClosePage() {
    if (wasAutoDebug || isAutoDebug()) {
        setDebug(null);
        Messages.sendMessage('safe-reload-addon');
    }
}

async function closePage() {
    onClosePage();
    const tab = await browser.tabs.getCurrent();
    await browser.tabs.remove(tab.id);
}

enableDebugButton.addEventListener('click', enableDebug);
disableDebugButton.addEventListener('click', disableDebug);
$('#closePage').addEventListener('click', closePage);

window.addEventListener('unload', onClosePage);
