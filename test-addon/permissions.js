// the optional permissions this background has ever held, granted at its start or later. An import of
// harness.js, so the watch starts with the background: what a grant leaves in browser.* after a
// removal is a subject of round-42, and a background that held a permission proves nothing there
export const OPTIONAL = ['bookmarks', 'nativeMessaging'];
export const held = new Set;

const hold = ({permissions}) => permissions.filter(name => OPTIONAL.includes(name)).forEach(name => held.add(name));

browser.permissions.onAdded.addListener(hold);

// settles once the permissions granted at the start are in
export const ready = browser.permissions.getAll().then(hold);
