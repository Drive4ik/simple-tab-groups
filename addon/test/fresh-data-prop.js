// A prop of the tests that start the background, not a test: the data a new install of the add-on starts with. The
// start stops on a storage that lacks a key of the data (docs/DESIGN-DATA.md §5), so the storage such a test gives the
// add-on is either empty, a new install, or whole: this data with the keys of the test over it.

import {launch} from '../../browser-stub/browser-stub.js?addonRoot=../addon/src/';

// the add-on makes the data itself, in a profile of its own that `launch` gives by default
export async function loadFreshData(t) {
    const {createFreshData} = await launch(t).addon.background().import('/js/migration.js');

    return createFreshData();
}
