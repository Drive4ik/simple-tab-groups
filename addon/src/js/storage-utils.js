
import * as Constants from './constants.js';

export async function nativeGet(area, keys, log, errorCounter = 0) {
    try {
        return await browser.storage[area].get(keys);
    } catch (e) {
        if (errorCounter++ > 100) {
            browser.tabs.create({
                url: Constants.PAGES.HELP.REINSTALL,
                active: true,
            });
            throw log.error('db-error-reinstall', e);
        }

        log.warn("can't read keys", {area, errorCounter});

        await new Promise(resolve => setTimeout(resolve, 200));

        return nativeGet(area, keys, log, errorCounter);
    }
}
