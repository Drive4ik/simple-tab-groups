import {describe, test} from 'node:test';
import assert from 'node:assert/strict';

import {launch} from './browser-stub.js?addonRoot=./fixtures/bare-addon/';

// the add-on under test has neither default_locale nor _locales: Firefox loads such an add-on, and it has no messages of
// its own
describe('An add-on without locales', () => {
    test('launch works, i18n.getMessage gives an empty string for a key of the add-on, the predefined messages are there (MDN; the Firefox sources: ExtensionCommon.sys.mjs, LocaleData)', t => {
        const profile = launch(t, {locale: 'de'});
        const {browser} = profile.addon.background();

        assert.equal(browser.i18n.getMessage('extensionName'), '');
        assert.equal(browser.i18n.getMessage('extensionName', ['a substitution']), '');
        assert.equal(browser.i18n.getUILanguage(), 'de');
        assert.equal(browser.i18n.getMessage('@@ui_locale'), 'de');
        assert.equal(browser.i18n.getMessage('@@extension_id'), profile.addon.uuid);
        assert.equal(browser.runtime.getManifest().name, 'Bare add-on');
        assert.deepEqual(profile.notModeled, []);
    });

    test('a manifest without commands, a button and a sidebar: no shortcut is a command of it, its button cannot be clicked, a file of it opens as a page in a tab', t => {
        const profile = launch(t);
        const page = profile.addon.open('/background.js');

        assert.equal(page.view, 'tab');
        assert.equal(page.browser.commands, undefined);
        assert.throws(() => profile.user.pressCommand('open'), /not a command of the manifest/);
        assert.throws(() => profile.user.clickButton(), {name: 'Error', message: /The add-on has no button/});
    });

    test('launch refuses a manifest the browser does not install, a default_locale without its folder (README, launch; the Firefox sources: Extension.sys.mjs, _promiseLocaleMap, initLocale, initAllLocales)', t => {
        assert.throws(() => launch(t, {manifest: {default_locale: 'en'}}), {
            name: 'Error',
            message: /"default_locale" must correspond to a directory in "_locales\/", not found: _locales\/en\//,
        });
    });
});
