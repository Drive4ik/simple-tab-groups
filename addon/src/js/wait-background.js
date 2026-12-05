
import './prefixed-storage.js';
import * as Constants from './constants.js';
import * as Messages from './messages.js';
import * as Storage from './storage.js';
import {isDataVersionCurrent} from './version-utils.js';

const mainStorage = localStorage.create(Constants.MODULES.BACKGROUND);

const {promise: waitBackgroundPromise, resolve: continueLoad} = Promise.withResolvers();

// the mark of a finished start and the data of the format of the add-on, read once (docs/DESIGN-SETTINGS.md §8)
export let isAddonReady = false;

async function reloadPageOnAddonReady() {
    const {version} = await Storage.get('version');

    isAddonReady = Boolean(mainStorage.inited) && isDataVersionCurrent(version);

    if (isAddonReady) {
        continueLoad();
    } else if (Constants.PAGES.isOptions) {
        // the options page loads at once, locked, and reloads once the add-on works (docs/DESIGN-SETTINGS.md §8)
        Messages.connectToBackground(`[${location.pathname} wait connecting]`, 'i-am-back', () => location.reload());
        continueLoad();
    } else {
        Messages.connectToBackground(`[${location.pathname} wait connecting]`, 'i-am-back', () => {
            isAddonReady = true;
            continueLoad();
        });
    }
}

// a page in another container is reopened in the default one: there it has a localStorage and a BroadcastChannel of its own, not the add-on's (docs/BEHAVIOR-CREATE-TABS.md §19)
if (Constants.PAGES.isPopup || Constants.PAGES.isSidebar) {
    await reloadPageOnAddonReady();
} else {
    const currentTab = await browser.tabs.getCurrent();

    if (currentTab.cookieStoreId === Constants.DEFAULT_COOKIE_STORE_ID) {
        await reloadPageOnAddonReady();
    } else {
        await browser.tabs.create({
            url: currentTab.url,
            active: currentTab.active,
            index: currentTab.index,
            windowId: currentTab.windowId,
            cookieStoreId: Constants.DEFAULT_COOKIE_STORE_ID,
        });

        await browser.tabs.remove(currentTab.id);
    }
}

await waitBackgroundPromise;
