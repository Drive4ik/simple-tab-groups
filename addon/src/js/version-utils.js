/*
The version of the data against the version of the add-on. The format of the data is the major
number of its version (docs/DESIGN-DATA.md §2). The module imports nothing: any module may
take it.
*/

const ADDON_VERSION = browser.runtime.getManifest().version;

const MAJOR_INDEX = 1; // what compareNumericVersions gives for versions that differ in the major number

/* a < b : - index of version type (major=-1, minor=-2...)
   a > b : + index of version type (major=1, minor=2...)
   a = b : 0 */
export function compareNumericVersions(a, b) {
    const partsA = a.split('.');
    const partsB = b.split('.');

    const maxLen = Math.max(partsA.length, partsB.length);

    for (let i = 0; i < maxLen; i++) {
        const nA = parseInt(partsA[i], 10) || 0;
        const nB = parseInt(partsB[i], 10) || 0;

        if (nA < nB) return -(i + 1);
        if (nA > nB) return (i + 1);
    }

    return 0;
}

// the data is of a format newer than the add-on knows
export function isDataVersionNewer(version) {
    return Boolean(version) && compareNumericVersions(version, ADDON_VERSION) === MAJOR_INDEX;
}

// the data is of the format of the add-on
export function isDataVersionCurrent(version) {
    return Boolean(version) && Math.abs(compareNumericVersions(version, ADDON_VERSION)) !== MAJOR_INDEX;
}
