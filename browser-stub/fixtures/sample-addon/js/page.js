// which page of the add-on the module is loaded into, by the addresses of the manifest

export const MANIFEST = browser.runtime.getManifest();

const ADDRESSES = {
    background: browser.runtime.getURL('_generated_background_page.html'),
    popup: MANIFEST.browser_action.default_popup,
    sidebar: MANIFEST.sidebar_action.default_panel,
    options: MANIFEST.options_ui.page,
};

const nameOf = address => Object.keys(ADDRESSES).find(name => ADDRESSES[name] === address);

// the page with its fragment first: the sidebar is the popup page with a fragment
export const NAME = nameOf(location.href) ?? nameOf(location.origin + location.pathname) ?? 'page';

export const IS_MAC = navigator.platform.startsWith('Mac');
