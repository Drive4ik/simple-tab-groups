/*
The schemas of the WebExtensions API of Firefox, as the page of an extension uses them: which names browser gives the page,
and the check of the arguments of a call of browser.* before the call leaves for the browser - the parts of Schemas.sys.mjs
of Firefox that build browser and check a call, with its texts. The schemas lie as they are in schema-browser/ and schema-toolkit/, the files of
browser/components/extensions/schemas/ and toolkit/components/extensions/schemas/ of the repository mozilla-firefox/firefox
under the same names; a new version of Firefox comes in by download-schemas.js, without a change of this code. A file is
one line of SCHEMA_FILES, the files of every version the stub has known: a file the version in the folders has not, the
script removes, and the load passes over it.

checkCall(name, args, page)         {actuals, callback} of a call of the method name: the arguments as the implementation
                                    of the API gets them, each in its place, an omitted optional one and an omitted
                                    optional property as the default of the schema (null without one); the callback of an
                                    async method apart, null without one. An argument the schema refuses throws the Error
                                    the browser throws
checkListener(name, listener, page) the listener of addListener, removeListener and hasListener of the event name
checkListenerArgs(name, args, page) the arguments of addListener after the listener, as checkCall gives them
namesOf(page)                       the names browser gives the page: path → {functions, events, values, properties}, the
                                    path without "browser.", values - the constants and the enumerations, properties - the
                                    names whose value the implementation gives (runtime.id). A name is there when its
                                    entry is of the manifest version of the page, allows its kind of page, and the page
                                    has one of its permissions, "manifest:<key>" too; the object of a namespace is there
                                    when the namespace has a key of that manifest version, one the page cannot read too
kindOf(name)                        'function' or 'event': a name of the schemas, in any page; null without an entry
valueOf(name)                       a constant or an enumeration: windows.WINDOW_ID_NONE, extension.ViewType
traitsOf(name)                      {isAsync, requireUserInput} of the function name: it answers by a promise, it works only
                                    in a handler of user input
normalizeManifest(manifest, page)   the manifest of an extension as the browser keeps it, normalized by the schema: every
                                    key of it, the addresses resolved against page.url, the strings of localize translated

page is the place of the call: {url, envType, manifestVersion, checkLoadURL(url), hasPermission(permission),
notModeled(what)}, and the preprocessors it gives, {localize} of a manifest; envType - the kind of the page as the browser
names it, 'addon_child' for a page of the extension and its background, 'content_child' for a content script; checkLoadURL gives true, false or null when the stub does not know;
notModeled throws, for a branch of the schemas this port cannot run (a CSS parser, a canvas, a load check the stub does not
know, a setting of the browser whose value is not known).

The load throws on what the port does not know, as Firefox does in its debug builds: a key of a schema no type takes, a
type, a format, a preprocessor or a postprocessor without an implementation, an $import or an $extend without a target,
and a $ref without a target where a check may follow it - from the parameters of a function and the extra parameters of
an event; Firefox keeps such $refs in what no check reads (runtime.PlatformInfo.nacl_arch). A warning of a schema
(deprecated, onError: "warn") Firefox only prints, the call goes on; the port prints nothing.
*/

import {existsSync, readFileSync} from 'node:fs';
import {types} from 'node:util';

const MIN_MANIFEST_VERSION = 2;
const MAX_MANIFEST_VERSION = 3;

// the schemas the stub checks the calls by, every one of the two folders of Firefox: a permission of one namespace is a
// choice of the manifest another one extends. The files of every version the stub has known: one a version has not is not
// in the folders. A file the stub needs and has not fails the load by what it misses: a model of a name, a $ref, an $extend
const SCHEMA_FILES = [
    './schema-toolkit/activity_log.json',
    './schema-toolkit/alarms.json',
    './schema-toolkit/browser_action.json',
    './schema-toolkit/browser_settings.json',
    './schema-toolkit/browsing_data.json',
    './schema-toolkit/builtin_widget.json',
    './schema-toolkit/captive_portal.json',
    './schema-toolkit/clipboard.json',
    './schema-toolkit/content_scripts.json',
    './schema-toolkit/contextual_identities.json',
    './schema-toolkit/cookies.json',
    './schema-toolkit/declarative_net_request.json',
    './schema-toolkit/dns.json',
    './schema-toolkit/downloads.json',
    './schema-toolkit/events.json',
    './schema-toolkit/experiments.json',
    './schema-toolkit/extension.json',
    './schema-toolkit/extension_protocol_handlers.json',
    './schema-toolkit/extension_types.json',
    './schema-toolkit/geckoProfiler.json',
    './schema-toolkit/i18n.json',
    './schema-toolkit/identity.json',
    './schema-toolkit/idle.json',
    './schema-toolkit/management.json',
    './schema-toolkit/manifest.json',
    './schema-toolkit/native_manifest.json',
    './schema-toolkit/network_status.json',
    './schema-toolkit/notifications.json',
    './schema-toolkit/page_action.json',
    './schema-toolkit/permissions.json',
    './schema-toolkit/privacy.json',
    './schema-toolkit/proxy.json',
    './schema-toolkit/public_suffix.json',
    './schema-toolkit/runtime.json',
    './schema-toolkit/scripting.json',
    './schema-toolkit/storage.json',
    './schema-toolkit/telemetry.json',
    './schema-toolkit/test.json',
    './schema-toolkit/theme.json',
    './schema-toolkit/trial_ml.json',
    './schema-toolkit/types.json',
    './schema-toolkit/user_scripts.json',
    './schema-toolkit/user_scripts_content.json',
    './schema-toolkit/web_navigation.json',
    './schema-toolkit/web_request.json',
    './schema-browser/bookmarks.json',
    './schema-browser/chrome_settings_overrides.json',
    './schema-browser/commands.json',
    './schema-browser/devtools.json',
    './schema-browser/devtools_inspected_window.json',
    './schema-browser/devtools_network.json',
    './schema-browser/devtools_panels.json',
    './schema-browser/find.json',
    './schema-browser/history.json',
    './schema-browser/menus.json',
    './schema-browser/menus_child.json',
    './schema-browser/normandyAddonStudy.json',
    './schema-browser/omnibox.json',
    './schema-browser/pkcs11.json',
    './schema-browser/search.json',
    './schema-browser/sessions.json',
    './schema-browser/sidebar_action.json',
    './schema-browser/tabGroups.json',
    './schema-browser/tabs.json',
    './schema-browser/top_sites.json',
    './schema-browser/url_overrides.json',
    './schema-browser/windows.json',
];

// the keys a namespace of a schema may have; description and nocompile Firefox does not read
const NAMESPACE_KEYS = new Set([
    'namespace',
    '$import',
    'description',
    'nocompile',
    'permissions',
    'allowedContexts',
    'defaultContexts',
    'min_manifest_version',
    'max_manifest_version',
    'types',
    'properties',
    'functions',
    'events',
]);

// a branch the port cannot run; it leaves the check whole and goes to page.notModeled
class NotPorted extends Error {
    constructor(what) {
        super(what);
        this.what = what;
    }
}

const isFunction = value => typeof value === 'function';
const forceString = message => isFunction(message) ? message() : message;
const classNameOf = value => Object.prototype.toString.call(value).slice(8, -1); // ChromeUtils.getClassName of a value of the page

// a regular expression of a schema, with the flags of the Python form (?im) at its start
function parsePattern(pattern) {
    const match = /^\(\?([im]*)\)(.*)/.exec(pattern);

    return match ? new RegExp(match[2], match[1]) : new RegExp(pattern);
}

function getValueBaseType(value) {
    if (value === null) {
        return 'null';
    }

    if (Array.isArray(value)) {
        return 'array';
    }

    if (typeof value === 'number' && value % 1 === 0) {
        return 'integer';
    }

    return typeof value;
}

// the URL class of a page: an address it cannot parse throws the text of Firefox (docs/BEHAVIOR-CREATE-TABS.md §20)
function parseURL(string, base) {
    const url = URL.parse(string, base);

    if (!url) {
        throw new TypeError(`URL constructor: ${string} is not a valid URL`);
    }

    return url;
}

// the outcomes of the check of a shortcut key and the modifiers it knows (ShortcutUtils.sys.mjs)
const SHORTCUT = Object.freeze({
    IS_VALID: 'valid',
    INVALID_KEY: 'invalid_key',
    INVALID_KEY_IN_EXTENSION_MANIFEST: 'invalid_key_in_extension_manifest',
    INVALID_MODIFIER: 'invalid_modifier',
    INVALID_COMBINATION: 'invalid_combination',
    DUPLICATE_MODIFIER: 'duplicate_modifier',
    MODIFIER_REQUIRED: 'modifier_required',
});
const SHORTCUT_MODIFIERS = Object.freeze({Alt: 'alt', Command: 'accel', Ctrl: 'accel', MacCtrl: 'control', Shift: 'shift'});

// whether a string is a shortcut key, the code of the outcome: a media key alone, or one or two modifiers - one of them a
// primary one - and a key; F13-F19 only for the shortcuts the user sets (ShortcutUtils.sys.mjs, validate)
function validateShortcut(string, {extensionManifest = false} = {}) {
    const MEDIA_KEYS = /^(MediaNextTrack|MediaPlayPause|MediaPrevTrack|MediaStop)$/;
    const BASIC_KEYS = /^([A-Z0-9]|Comma|Period|Home|End|PageUp|PageDown|Space|Insert|Delete|Up|Down|Left|Right)$/;
    const FUNCTION_KEYS_BASIC = /^(F[1-9]|F1[0-2])$/;
    const FUNCTION_KEYS_EXTENDED = /^(F[1-9]|F1[0-9])$/;
    const FUNCTION_KEYS = extensionManifest ? FUNCTION_KEYS_BASIC : FUNCTION_KEYS_EXTENDED;

    if (MEDIA_KEYS.test(string.trim())) {
        return SHORTCUT.IS_VALID;
    }

    const modifiers = string.split('+').map(part => part.trim());
    const key = modifiers.pop();
    const chromeModifiers = modifiers.map(modifier => SHORTCUT_MODIFIERS[modifier]);

    if (chromeModifiers.some(modifier => !modifier)) {
        return SHORTCUT.INVALID_MODIFIER;
    }

    if (FUNCTION_KEYS === FUNCTION_KEYS_BASIC && !FUNCTION_KEYS_BASIC.test(key) && FUNCTION_KEYS_EXTENDED.test(key)) {
        return SHORTCUT.INVALID_KEY_IN_EXTENSION_MANIFEST;
    }

    switch (modifiers.length) {
        case 0:
            if (!FUNCTION_KEYS.test(key)) {
                return SHORTCUT.MODIFIER_REQUIRED;
            }

            break;
        case 1:
            if (chromeModifiers[0] === 'shift' && !FUNCTION_KEYS.test(key)) {
                return SHORTCUT.MODIFIER_REQUIRED;
            }

            break;
        case 2:
            if (chromeModifiers[0] === chromeModifiers[1]) {
                return SHORTCUT.DUPLICATE_MODIFIER;
            }

            break;
        default:
            return SHORTCUT.INVALID_COMBINATION;
    }

    if (!BASIC_KEYS.test(key) && !FUNCTION_KEYS.test(key)) {
        return SHORTCUT.INVALID_KEY;
    }

    return SHORTCUT.IS_VALID;
}

// what a value of a schema becomes before its check; a context may give its own (Schemas.sys.mjs, Context)
const PREPROCESSORS = Object.freeze({
    localize: value => value,
    stringToLowerCase: value => value.toLowerCase(),
});

// what a value of a schema becomes after its check; one the port cannot run is not modeled
const POSTPROCESSORS = Object.freeze({
    validCSSGradient(value, context) {
        context.notModeled('the check of a CSS gradient of a theme');
    },
    convertImageDataToURL(value, context) {
        context.notModeled('an ImageData, the stub has no canvas');
    },
    mutuallyExclusiveBlockingOrAsyncBlocking(value) {
        if (Array.isArray(value) && value.includes('blocking') && value.includes('asyncBlocking')) {
            throw new Error('\'blocking\' and \'asyncBlocking\' are mutually exclusive');
        }

        return value;
    },
    webRequestBlockingPermissionRequired(string, context) {
        if (string === 'blocking' && !context.hasPermission('webRequestBlocking')) {
            throw new Error('Using webRequest.addListener with the blocking option requires the \'webRequestBlocking\' permission.');
        }

        return string;
    },
    webRequestBlockingOrAuthProviderPermissionRequired(string, context) {
        if (string === 'blocking' && !(context.hasPermission('webRequestBlocking') || context.hasPermission('webRequestAuthProvider'))) {
            throw new Error('Using webRequest.onAuthRequired.addListener with the blocking option requires either the \'webRequestBlocking\' or \'webRequestAuthProvider\' permission.');
        }

        return string;
    },
    // a background of service_worker alone hangs on a setting of the browser, backgroundServiceWorkerEnabled, whose value
    // is not known
    checkRequiredManifestBackgroundKeys(value, context) {
        if (value.scripts) {
            if (value.scripts.length === 0) {
                context.logWarning('background.scripts is empty.');
            }

            return value;
        }

        if (value.page) {
            return value;
        }

        if (value.service_worker) {
            context.notModeled('a background of background.service_worker alone');
        }

        context.logWarning('background requires at least one of "scripts" or "page".');

        return null;
    },
    checkValidRequiredDataCollection(value, context) {
        if (value.length > 1 && value.includes('none')) {
            context.logWarning('Data collection permission "none" is ignored because other data collection permissions have been specified. Either remove "none" from the required list, or do not include other required data collection permissions.');

            return value.filter(permission => permission !== 'none');
        }

        return value;
    },
    webAccessibleMatching(value) {
        if (value.some(item => !item.matches && !item.extension_ids)) {
            throw new Error('web_accessible_resources requires one of "matches" or "extension_ids"');
        }

        return value;
    },
    incognitoSplitUnsupportedAndFallback(value, context) {
        if (value === 'split') {
            context.logWarning('incognito "split" is unsupported. Falling back to incognito "not_allowed".');

            return 'not_allowed';
        }

        return value;
    },
});

// the formats of a string; a function throws what the value breaks, its name goes into the text of a choice
const FORMATS = Object.freeze({
    hostname(string) {
        if (URL.parse(`http://${string}`)?.host !== string) {
            throw new Error(`Invalid hostname ${string}`);
        }

        return string;
    },
    canonicalDomain(string) {
        if (URL.parse(`http://${string}`)?.hostname !== string) {
            throw new Error(`Invalid domain ${string}`);
        }

        return string;
    },
    url(string, context) {
        const url = parseURL(string).href;

        if (!context.checkLoadURL(url)) {
            throw new Error(`Access denied for URL ${url}`);
        }

        return url;
    },
    origin(string, context) {
        const url = URL.parse(string);

        if (!url) {
            throw new Error(`Invalid origin: ${string}`);
        }

        if (!/^https?:/.test(url.protocol)) {
            throw new Error(`Invalid origin must be http or https for URL ${string}`);
        }

        if (url.hostname.includes('*')) {
            throw new Error(`Invalid origin must not contain a wildcard: ${string}`);
        }

        if (string.endsWith('/') || url.href !== new URL(url.origin).href) {
            throw new Error(`Invalid origin for URL ${string}, replace with origin ${url.origin}`);
        }

        if (!context.checkLoadURL(url.origin)) {
            throw new Error(`Access denied for URL ${url}`);
        }

        return url.origin;
    },
    relativeUrl(string, context) {
        if (!context.url && !URL.canParse(string)) {
            return string;
        }

        const url = parseURL(string, context.url).href;

        if (!context.checkLoadURL(url)) {
            throw new Error(`Access denied for URL ${url}`);
        }

        return url;
    },
    strictRelativeUrl(string, context) {
        FORMATS.unresolvedRelativeUrl(string);

        return FORMATS.relativeUrl(string, context);
    },
    unresolvedRelativeUrl(string) {
        if (!string.startsWith('//') && !URL.canParse(string)) {
            return string;
        }

        throw new SyntaxError(`String ${JSON.stringify(string)} must be a relative URL`);
    },
    homepageUrl(string, context) {
        return FORMATS.relativeUrl(string.replaceAll('|', '%7C'), context);
    },
    imageDataOrStrictRelativeUrl(string, context) {
        if (string.startsWith('data:image/png;base64,') || string.startsWith('data:image/jpeg;base64,')) {
            return string;
        }

        try {
            return FORMATS.strictRelativeUrl(string, context);
        } catch {
            throw new SyntaxError(`String ${JSON.stringify(string)} must be a relative or PNG or JPG data:image URL`);
        }
    },
    contentSecurityPolicy(string, context) {
        context.notModeled('the check of a content security policy');
    },
    contentSecurityPolicySandbox(string, context) {
        context.notModeled('the check of a content security policy');
    },
    date(string) {
        const PATTERN = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{3})?(Z|([-+]\d{2}:?\d{2})))?$/;

        if (!PATTERN.test(string) || Number.isNaN(Date.parse(string))) {
            throw new Error(`Invalid date string ${string}`);
        }

        return string;
    },
    manifestShortcutKey(string, context, {extensionManifest = true} = {}) {
        const result = validateShortcut(string, {extensionManifest});
        const SEE_DETAILS = 'For details see: https://developer.mozilla.org/en-US/Add-ons/WebExtensions/manifest.json/commands#Key_combinations';

        if (result === SHORTCUT.IS_VALID) {
            return string;
        }

        if (result === SHORTCUT.INVALID_KEY_IN_EXTENSION_MANIFEST) {
            throw new Error(`Value "${string}" must not include extended F13-F19 keys. F13-F19 keys can only be used for user-defined keyboard shortcuts in about:addons "Manage Extension Shortcuts". ${SEE_DETAILS}`);
        }

        throw new Error(`Value "${string}" must consist of either a combination of one or two modifiers, including a mandatory primary modifier and a key, separated by '+', or a media key. ${SEE_DETAILS}`);
    },
    // the format of commands.update; manifestShortcutKey is that of the manifest
    manifestShortcutKeyOrEmpty(string, context) {
        return string === '' ? '' : FORMATS.manifestShortcutKey(string, context, {extensionManifest: false});
    },
    versionString(string) {
        return string;
    },
});

// ─────────────────────────────────────────────── the context of one check ───────────────────────────────────────────────

class Context {
    path = [];
    currentChoices = new Set;
    choicePathIndex = 0;

    constructor(page) {
        this.page = page;
        this.preprocessors = {...PREPROCESSORS, ...page.preprocessors}; // the page may give its own: localize of a manifest
    }

    get url() {
        return this.page.url;
    }

    get manifestVersion() {
        return this.page.manifestVersion;
    }

    get choicePath() {
        return this.path.slice(this.choicePathIndex).join('.');
    }

    get currentTarget() {
        return this.path.join('.');
    }

    // whether the page may load the address; null - the stub does not know
    checkLoadURL(url) {
        const isAllowed = this.page.checkLoadURL(url);

        if (isAllowed === null) {
            this.notModeled(`whether the page may load ${url}`);
        }

        return isAllowed;
    }

    hasPermission(permission) {
        return this.page.hasPermission(permission);
    }

    notModeled(what) {
        throw new NotPorted(what);
    }

    // the result of a failed check: the message with the place of the value, and the choice it adds
    error(errorMessage, choicesMessage = undefined) {
        if (choicesMessage !== null) {
            const {choicePath} = this;

            if (choicePath) {
                choicesMessage = `.${choicePath} must ${choicesMessage}`;
            }

            this.currentChoices.add(choicesMessage);
        }

        if (this.currentTarget) {
            const {currentTarget} = this;

            return {error: () => `Error processing ${currentTarget}: ${forceString(errorMessage)}`};
        }

        return {error: errorMessage};
    }

    makeError(message) {
        return new Error(forceString(this.error(message, null).error));
    }

    // the browser prints a warning and the call goes on; the port prints none (Schemas.sys.mjs, logWarning)
    logWarning() {}

    withChoices(callback) {
        const {currentChoices, choicePathIndex} = this;
        const choices = new Set;

        this.currentChoices = choices;
        this.choicePathIndex = this.path.length;

        try {
            return {result: callback(), choices};
        } finally {
            this.currentChoices = currentChoices;
            this.choicePathIndex = choicePathIndex;

            if (choices.size === 1) {
                for (const choice of choices) {
                    currentChoices.add(choice);
                }
            } else if (choices.size) {
                this.error(null, () => {
                    const array = Array.from(choices, forceString);

                    array[array.length - 1] = `or ${array.at(-1)}`;

                    return `must either [${array.join(', ')}]`;
                });
            }
        }
    }

    withPath(component, callback) {
        this.path.push(component);

        try {
            return callback();
        } finally {
            this.path.pop();
        }
    }

    matchManifestVersion(entry) {
        return isOfManifestVersion(entry, this.manifestVersion);
    }
}

// whether an entry of the schemas is there for a manifest of the version
const isOfManifestVersion = (entry, manifestVersion) => manifestVersion >= entry.min_manifest_version && manifestVersion <= entry.max_manifest_version;

// ─────────────────────────────────────────────────── the entries ───────────────────────────────────────────────────────

class Entry {
    fallbackEntry = null;

    constructor(schema = {}) {
        this.preprocessor = schema.preprocess ?? null;
        this.postprocessor = schema.postprocess ?? null;
        this.min_manifest_version = schema.min_manifest_version ?? MIN_MANIFEST_VERSION;
        this.max_manifest_version = schema.max_manifest_version ?? MAX_MANIFEST_VERSION;
        // the kinds of pages the entry goes into, none - those of its namespace; the permissions one of which the page needs
        this.allowedContexts = schema.allowedContexts ?? [];
        this.permissions = schema.permissions ?? null;

        if (this.preprocessor && !Object.hasOwn(PREPROCESSORS, this.preprocessor)) {
            throw new Error(`Unknown preprocessor "${this.preprocessor}" of a schema`);
        }

        if (this.postprocessor && !Object.hasOwn(POSTPROCESSORS, this.postprocessor)) {
            throw new Error(`Unknown postprocessor "${this.postprocessor}" of a schema`);
        }
    }

    preprocess(value, context) {
        return this.preprocessor ? context.preprocessors[this.preprocessor](value, context) : value;
    }

    postprocess(result, context) {
        if (result.error || !this.postprocessor) {
            return result;
        }

        return {value: POSTPROCESSORS[this.postprocessor](result.value, context)};
    }
}

class Type extends Entry {
    static get EXTRA_PROPERTIES() {
        return ['description', 'deprecated', 'preprocess', 'postprocess', 'privileged', 'allowedContexts', 'min_manifest_version', 'max_manifest_version'];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        return new this(schema);
    }

    // a key of the schema this type does not take fails the load (the debug build of Firefox does the same)
    static checkSchemaProperties(schema, path, extra = []) {
        const allowed = new Set([...this.EXTRA_PROPERTIES, ...extra]);

        for (const prop of Object.keys(schema)) {
            if (!allowed.has(prop)) {
                throw new Error(`Internal error: Namespace ${path.join('.')} has invalid type property "${prop}" in type "${schema.id || JSON.stringify(schema)}"`);
            }
        }
    }

    normalize(value, context) {
        return context.error('invalid type');
    }

    checkBaseType() {
        return false;
    }

    normalizeBase(type, value, context) {
        if (this.checkBaseType(getValueBaseType(value))) {
            return {value: this.preprocess(value, context)};
        }

        const choice = 'aeiou'.includes(type[0]) ? `be an ${type} value` : `be a ${type} value`;

        return context.error(() => `Expected ${type} instead of ${JSON.stringify(value)}`, choice);
    }
}

class AnyType extends Type {
    normalize(value, context) {
        return this.postprocess({value}, context);
    }

    checkBaseType() {
        return true;
    }
}

class ChoiceType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['choices', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        return new this(schema, schema.choices.map(choice => root.parseSchema(choice, path)));
    }

    constructor(schema, choices) {
        super(schema);
        this.choices = choices;
    }

    extend(type) {
        this.choices.push(...type.choices);

        return this;
    }

    normalize(value, context) {
        let error;

        const {choices, result} = context.withChoices(() => {
            for (const choice of this.choices) {
                if (!context.matchManifestVersion(choice)) {
                    continue;
                }

                const r = choice.normalize(value, context);

                if (!r.error) {
                    return r;
                }

                error = r;
            }
        });

        if (result) {
            return result;
        }

        if (choices.size <= 1) {
            return error;
        }

        const array = Array.from(choices, forceString);

        array[array.length - 1] = `or ${array.at(-1)}`;

        const message = typeof value === 'object'
            ? () => `Value must either: ${array.join(', ')}`
            : () => `Value ${JSON.stringify(value)} must either: ${array.join(', ')}`;

        return context.error(message, null);
    }

    checkBaseType(baseType) {
        return this.choices.some(type => type.checkBaseType(baseType));
    }
}

// a typedef: the type of that name in that namespace, found when it is needed
class RefType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['$ref', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        let ref = schema.$ref;
        let ns = path.join('.');

        if (ref.includes('.')) {
            [, ns, ref] = /^(.*)\.(.*?)$/.exec(ref);
        }

        return new this(root, schema, ns, ref);
    }

    constructor(root, schema, namespaceName, reference) {
        super(schema);
        this.root = root;
        this.namespaceName = namespaceName;
        this.reference = reference;
    }

    get targetType() {
        const type = this.root.getNamespace(this.namespaceName)?.get(this.reference);

        if (!type) {
            throw new Error(`Internal error: Type ${this.namespaceName}.${this.reference} not found`);
        }

        return type;
    }

    normalize(value, context) {
        return this.targetType.normalize(value, context);
    }

    checkBaseType(baseType) {
        return this.targetType.checkBaseType(baseType);
    }
}

class StringType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['enum', 'minLength', 'maxLength', 'pattern', 'format', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        const enumeration = schema.enum?.map(item => typeof item === 'object' ? item.name : item) ?? null;

        if (schema.format && !Object.hasOwn(FORMATS, schema.format)) {
            throw new Error(`Internal error: Invalid string format ${schema.format}`);
        }

        return new this(
            schema,
            enumeration,
            schema.minLength || 0,
            schema.maxLength || Infinity,
            schema.pattern ? parsePattern(schema.pattern) : null,
            schema.format ? FORMATS[schema.format] : null,
        );
    }

    constructor(schema, enumeration, minLength, maxLength, pattern, format) {
        super(schema);
        this.enumeration = enumeration;
        this.minLength = minLength;
        this.maxLength = maxLength;
        this.pattern = pattern;
        this.format = format;
    }

    normalize(value, context) {
        const r = this.normalizeBase('string', value, context);

        if (r.error) {
            return r;
        }

        value = r.value;

        if (this.enumeration) {
            if (this.enumeration.includes(value)) {
                return this.postprocess({value}, context);
            }

            const choices = this.enumeration.map(item => JSON.stringify(item)).join(', ');

            return context.error(() => `Invalid enumeration value ${JSON.stringify(value)}`, `be one of [${choices}]`);
        }

        if (value.length < this.minLength) {
            return context.error(() => `String ${JSON.stringify(value)} is too short (must be ${this.minLength})`, `be longer than ${this.minLength}`);
        }

        if (value.length > this.maxLength) {
            return context.error(() => `String ${JSON.stringify(value)} is too long (must be ${this.maxLength})`, `be shorter than ${this.maxLength}`);
        }

        if (this.pattern && !this.pattern.test(value)) {
            return context.error(() => `String ${JSON.stringify(value)} must match ${this.pattern}`, `match the pattern ${this.pattern}`);
        }

        if (this.format) {
            try {
                r.value = this.format(r.value, context);
            } catch (error) {
                if (error instanceof NotPorted) {
                    throw error;
                }

                return context.error(String(error), `match the format "${this.format.name}"`);
            }
        }

        return r;
    }

    checkBaseType(baseType) {
        return baseType === 'string';
    }
}

class NullType extends Type {
    normalize(value, context) {
        return this.normalizeBase('null', value, context);
    }

    checkBaseType(baseType) {
        return baseType === 'null';
    }
}

class ObjectType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['properties', 'patternProperties', '$import', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        if ('functions' in schema) {
            return SubModuleType.parseSchema(root, schema, path, extraProperties);
        }

        if (!('$extend' in schema)) {
            extraProperties = ['additionalProperties', 'isInstanceOf', ...extraProperties];
        }

        this.checkSchemaProperties(schema, path, extraProperties);

        let imported = null;

        if ('$import' in schema) {
            const index = schema.$import.indexOf('.');

            imported = index === -1 ? [path[0], schema.$import] : [schema.$import.slice(0, index), schema.$import.slice(index + 1)];
        }

        const parseProperty = (propertySchema, extraProps = []) => ({
            type: root.parseSchema(propertySchema, path, ['unsupported', 'onError', 'permissions', 'default', ...extraProps]),
            optional: propertySchema.optional || false,
            unsupported: propertySchema.unsupported || false,
            onError: propertySchema.onError || null,
            default: propertySchema.default === undefined ? null : propertySchema.default,
        });

        const properties = Object.create(null);

        for (const name of Object.keys(schema.properties || {})) {
            properties[name] = parseProperty(schema.properties[name], ['optional']);
        }

        const patternProperties = Object.keys(schema.patternProperties || {}).map(name => ({
            pattern: parsePattern(name),
            type: parseProperty(schema.patternProperties[name]),
        }));

        let additionalProperties = null;

        if (schema.additionalProperties) {
            additionalProperties = root.parseSchema(schema.additionalProperties === true ? {type: 'any'} : schema.additionalProperties, path);
        }

        return new this(root, schema, properties, additionalProperties, patternProperties, schema.isInstanceOf || null, imported);
    }

    constructor(root, schema, properties, additionalProperties, patternProperties, isInstanceOf, imported) {
        super(schema);
        this.properties = properties;
        this.additionalProperties = additionalProperties;
        this.patternProperties = patternProperties;
        this.isInstanceOf = isInstanceOf;

        if (imported) {
            const [ns, name] = imported;
            const importedType = root.getNamespace(ns).get(name);

            if (!importedType) {
                throw new Error(`Internal error: imported type ${name} not found`);
            }

            if (!(importedType instanceof ObjectType)) {
                throw new Error(`Internal error: cannot import non-object type ${name}`);
            }

            this.properties = Object.assign({}, importedType.properties, this.properties);
            this.patternProperties = [...importedType.patternProperties, ...this.patternProperties];
            this.additionalProperties = importedType.additionalProperties || this.additionalProperties;
        }
    }

    extend(type) {
        for (const key of Object.keys(type.properties)) {
            if (key in this.properties) {
                throw new Error(`InternalError: Attempt to extend an object with conflicting property "${key}"`);
            }

            this.properties[key] = type.properties[key];
        }

        this.patternProperties.push(...type.patternProperties);

        return this;
    }

    checkBaseType(baseType) {
        return baseType === 'object';
    }

    extractProperties(value, context) {
        const klass = classNameOf(value);

        if (klass !== 'Object') {
            throw context.error(`Expected a plain JavaScript object, got a ${klass}`, 'be a plain JavaScript object');
        }

        // ChromeUtils.shallowClone (dom/base/ChromeUtils.cpp): the own enumerable properties that hold a value, a getter
        // is passed over; a Proxy it refuses, with a text the browser shows on the page not recorded
        if (types.isProxy(value)) {
            context.notModeled('a Proxy object as an argument');
        }

        const properties = Object.entries(Object.getOwnPropertyDescriptors(value)).filter(([, descriptor]) => descriptor.enumerable && Object.hasOwn(descriptor, 'value'));

        return Object.fromEntries(properties.map(([key, descriptor]) => [key, descriptor.value]));
    }

    checkProperty(context, prop, propType, result, properties, remainingProps) {
        const {type, optional, unsupported, onError} = propType;

        let error = null;

        if (!context.matchManifestVersion(type)) {
            if (prop in properties) {
                error = context.error(`Property "${prop}" is unsupported in Manifest Version ${context.manifestVersion}`, `not contain an unsupported "${prop}" property`);
                context.logWarning(forceString(error.error));

                if (this.additionalProperties) {
                    remainingProps.delete(prop);
                }

                return;
            }
        } else if (unsupported) {
            if (prop in properties) {
                error = context.error(`Property "${prop}" is unsupported by Firefox`, `not contain an unsupported "${prop}" property`);
            }
        } else if (prop in properties) {
            if (optional && (properties[prop] === null || properties[prop] === undefined)) {
                result[prop] = propType.default;
            } else {
                const r = context.withPath(prop, () => type.normalize(properties[prop], context));

                if (r.error) {
                    error = r;
                } else {
                    result[prop] = r.value;
                    properties[prop] = r.value;
                }
            }

            remainingProps.delete(prop);
        } else if (!optional) {
            error = context.error(`Property "${prop}" is required`, `contain the required "${prop}" property`);
        } else if (optional !== 'omit-key-if-missing') {
            result[prop] = propType.default;
        }

        if (error) {
            if (onError === 'warn') {
                context.logWarning(forceString(error.error));
            } else if (onError !== 'ignore') {
                throw error;
            }

            result[prop] = propType.default;
        }
    }

    normalize(value, context) {
        try {
            const v = this.normalizeBase('object', value, context);

            if (v.error) {
                return v;
            }

            value = v.value;

            if (this.isInstanceOf) {
                if (classNameOf(value) !== this.isInstanceOf && (this.isInstanceOf !== 'Element' || value.nodeType !== 1)) {
                    return context.error(`Object must be an instance of ${this.isInstanceOf}`, `be an instance of ${this.isInstanceOf}`);
                }

                return this.postprocess({value}, context);
            }

            const properties = this.extractProperties(value, context);
            const remainingProps = new Set(Object.keys(properties));
            const result = {};

            for (const prop of Object.keys(this.properties)) {
                this.checkProperty(context, prop, this.properties[prop], result, properties, remainingProps);
            }

            for (const prop of Object.keys(properties)) {
                for (const {pattern, type} of this.patternProperties) {
                    if (pattern.test(prop)) {
                        this.checkProperty(context, prop, type, result, properties, remainingProps);
                    }
                }
            }

            if (this.additionalProperties) {
                for (const prop of remainingProps) {
                    const r = context.withPath(prop, () => this.additionalProperties.normalize(properties[prop], context));

                    if (r.error) {
                        return r;
                    }

                    result[prop] = r.value;
                }
            } else if (remainingProps.size === 1) {
                return context.error(`Unexpected property "${[...remainingProps]}"`, `not contain an unexpected "${[...remainingProps]}" property`);
            } else if (remainingProps.size) {
                const props = [...remainingProps].sort().join(', ');

                return context.error(`Unexpected properties: ${props}`, `not contain the unexpected properties [${props}]`);
            }

            return this.postprocess({value: result}, context);
        } catch (error) {
            if (error.error) {
                return error;
            }

            throw error;
        }
    }
}

// the type of a property of a namespace that holds functions and events of its own: storage.local, a setting
class SubModuleType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['functions', 'events', 'properties', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        const subPath = [...path, schema.id]; // for the texts of the errors only
        const functions = schema.functions.filter(fn => !fn.unsupported).map(fn => FunctionEntry.parseSchema(root, fn, subPath));
        const events = (schema.events ?? []).filter(event => !event.unsupported).map(event => EventEntry.parseSchema(root, event, subPath));

        return new this(schema, functions, events);
    }

    constructor(schema, functions, events) {
        super(schema);
        this.functions = functions;
        this.events = events;
    }
}

class NumberType extends Type {
    normalize(value, context) {
        const r = this.normalizeBase('number', value, context);

        if (r.error) {
            return r;
        }

        if (!Number.isFinite(r.value)) {
            return context.error('NaN and infinity are not valid', 'be a finite number');
        }

        return r;
    }

    checkBaseType(baseType) {
        return baseType === 'number' || baseType === 'integer';
    }
}

class IntegerType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['minimum', 'maximum', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        return new this(schema, schema.minimum ?? -Infinity, schema.maximum ?? Infinity);
    }

    constructor(schema, minimum, maximum) {
        super(schema);
        this.minimum = minimum;
        this.maximum = maximum;
    }

    normalize(value, context) {
        const r = this.normalizeBase('integer', value, context);

        if (r.error) {
            return r;
        }

        value = r.value;

        if (!Number.isSafeInteger(value)) {
            return context.error('Integer is out of range', 'be a valid 32 bit signed integer');
        }

        if (value < this.minimum) {
            return context.error(`Integer ${value} is too small (must be at least ${this.minimum})`, `be at least ${this.minimum}`);
        }

        if (value > this.maximum) {
            return context.error(`Integer ${value} is too big (must be at most ${this.maximum})`, `be no greater than ${this.maximum}`);
        }

        return this.postprocess(r, context);
    }

    checkBaseType(baseType) {
        return baseType === 'integer';
    }
}

class BooleanType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['enum', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        return new this(schema, schema.enum || null);
    }

    constructor(schema, enumeration) {
        super(schema);
        this.enumeration = enumeration;
    }

    normalize(value, context) {
        if (!this.checkBaseType(getValueBaseType(value))) {
            return context.error(() => `Expected boolean instead of ${JSON.stringify(value)}`, 'be a boolean');
        }

        value = this.preprocess(value, context);

        if (this.enumeration && !this.enumeration.includes(value)) {
            return context.error(() => `Invalid value ${JSON.stringify(value)}`, `be ${this.enumeration}`);
        }

        return {value};
    }

    checkBaseType(baseType) {
        return baseType === 'boolean';
    }
}

class ArrayType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['items', 'minItems', 'maxItems', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        return new this(schema, root.parseSchema(schema.items, path, ['onError']), schema.minItems || 0, schema.maxItems || Infinity);
    }

    constructor(schema, itemType, minItems, maxItems) {
        super(schema);
        this.itemType = itemType;
        this.minItems = minItems;
        this.maxItems = maxItems;
        this.onError = schema.items.onError || null;
    }

    normalize(value, context) {
        const v = this.normalizeBase('array', value, context);

        if (v.error) {
            return v;
        }

        const result = [];

        for (const [index, item] of v.value.entries()) {
            const element = context.withPath(String(index), () => this.itemType.normalize(item, context));

            if (element.error) {
                if (this.onError === 'warn') {
                    context.logWarning(forceString(element.error));
                } else if (this.onError !== 'ignore') {
                    return element;
                }

                continue;
            }

            result.push(element.value);
        }

        if (result.length < this.minItems) {
            return context.error(`Array requires at least ${this.minItems} items; you have ${result.length}`, `have at least ${this.minItems} items`);
        }

        if (result.length > this.maxItems) {
            return context.error(`Array requires at most ${this.maxItems} items; you have ${result.length}`, `have at most ${this.maxItems} items`);
        }

        return this.postprocess({value: result}, context);
    }

    checkBaseType(baseType) {
        return baseType === 'array';
    }
}

class FunctionType extends Type {
    static get EXTRA_PROPERTIES() {
        return ['parameters', 'async', 'returns', 'requireUserInput', ...super.EXTRA_PROPERTIES];
    }

    static parseSchema(root, schema, path, extraProperties = []) {
        this.checkSchemaProperties(schema, path, extraProperties);

        const isAsync = !!schema.async;

        let parameters = null;

        if ('parameters' in schema) {
            parameters = schema.parameters.map(param => {
                const isCallback = isAsync && param.name === schema.async; // a callback is optional: the promise takes its place

                return {
                    type: root.parseSchema(param, path, ['name', 'optional', 'default']),
                    name: param.name,
                    optional: param.optional ?? isCallback,
                    default: param.default ?? null,
                };
            });
        }

        const hasAsyncCallback = isAsync && !!parameters?.length && parameters.at(-1).name === schema.async;

        return new this(schema, parameters, isAsync, hasAsyncCallback, !!schema.requireUserInput);
    }

    constructor(schema, parameters, isAsync, hasAsyncCallback, requireUserInput) {
        super(schema);
        this.parameters = parameters;
        this.isAsync = isAsync;
        this.hasAsyncCallback = hasAsyncCallback;
        this.requireUserInput = requireUserInput;
    }

    normalize(value, context) {
        return this.normalizeBase('function', value, context);
    }

    checkBaseType(baseType) {
        return baseType === 'function';
    }
}

const TYPES = Object.freeze({
    any: AnyType,
    array: ArrayType,
    boolean: BooleanType,
    function: FunctionType,
    integer: IntegerType,
    null: NullType,
    number: NumberType,
    object: ObjectType,
    string: StringType,
});

// a constant of a namespace
// a constant of a namespace: windows.WINDOW_ID_NONE
class ValueProperty extends Entry {
    constructor(schema) {
        super(schema);
        this.value = schema.value;
    }
}

// a property of a namespace that is not a constant: runtime.lastError
class TypeProperty extends Entry {
    constructor(schema, type) {
        super(schema);
        this.type = type;
    }
}

// a property of a namespace whose type holds functions and events: storage.local, browserSettings.newTabPosition
class SubModuleProperty extends Entry {
    constructor(root, schema, path, reference) {
        super(schema);
        this.root = root;
        this.namespaceName = path.join('.');
        this.reference = reference;
    }

    get targetType() {
        const type = this.root.getNamespace(this.namespaceName).get(this.reference);

        if (type || !this.reference.includes('.')) {
            return type;
        }

        const [namespaceName, reference] = this.reference.split('.');

        return this.root.getNamespace(namespaceName).get(reference);
    }
}

// a function or an event: the check of a list of arguments, with the optional ones that may be omitted
class CallEntry extends Entry {
    constructor(schema, path, name, parameters, allowAmbiguousOptionalArguments) {
        super(schema);
        this.path = path;
        this.name = name;
        this.parameters = parameters;
        this.allowAmbiguousOptionalArguments = allowAmbiguousOptionalArguments;
    }

    throwError(context, message) {
        throw context.makeError(`${message} for ${this.path.join('.')}.${this.name}.`);
    }

    checkParameters(args, context) {
        let fixedArgs = [];

        // the arguments in the places of the parameters, an omitted optional one as its default
        const check = (parameterIndex, argIndex) => {
            if (parameterIndex === this.parameters.length) {
                return argIndex === args.length;
            }

            const parameter = this.parameters[parameterIndex];

            if (parameter.optional) {
                fixedArgs[parameterIndex] = parameter.default;

                if (check(parameterIndex + 1, argIndex)) {
                    return true;
                }
            }

            if (argIndex === args.length) {
                return false;
            }

            const arg = args[argIndex];

            if (!parameter.type.checkBaseType(getValueBaseType(arg))) {
                if (parameter.optional && (arg === null || arg === undefined)) {
                    fixedArgs[parameterIndex] = structuredClone(parameter.default);
                } else {
                    return false;
                }
            } else {
                fixedArgs[parameterIndex] = arg;
            }

            return check(parameterIndex + 1, argIndex + 1);
        };

        // runtime.sendMessage parses its arguments itself; the last argument of an async one is a function or null
        if (this.allowAmbiguousOptionalArguments) {
            if (this.hasAsyncCallback && !isFunction(args.at(-1))) {
                args.push(null);
            }

            return args;
        }

        if (!check(0, 0)) {
            this.throwError(context, 'Incorrect argument types');
        }

        fixedArgs = fixedArgs.map((arg, parameterIndex) => {
            if (arg === null) {
                return null;
            }

            const parameter = this.parameters[parameterIndex];
            const r = parameter.type.normalize(arg, context);

            if (r.error) {
                this.throwError(context, `Type error for parameter ${parameter.name} (${forceString(r.error)})`);
            }

            return r.value;
        });

        return fixedArgs;
    }
}

class FunctionEntry extends CallEntry {
    static parseSchema(root, schema, path) {
        const type = root.parseSchema(schema, path, ['name', 'unsupported', 'returns', 'permissions', 'allowAmbiguousOptionalArguments', 'allowCrossOriginArguments']);

        return new this(schema, path, schema.name, type, schema.allowAmbiguousOptionalArguments || false);
    }

    constructor(schema, path, name, type, allowAmbiguousOptionalArguments) {
        super(schema, path, name, type.parameters, allowAmbiguousOptionalArguments);
        this.isAsync = type.isAsync;
        this.hasAsyncCallback = type.hasAsyncCallback;
        this.requireUserInput = type.requireUserInput;
    }
}

class EventEntry extends CallEntry {
    static parseSchema(root, schema, path) {
        const extraParameters = (schema.extraParameters ?? []).map(param => ({
            type: root.parseSchema(param, path, ['name', 'optional', 'default']),
            name: param.name,
            optional: param.optional || false,
            default: param.default ?? null,
        }));

        const type = root.parseSchema(schema, path, ['name', 'unsupported', 'permissions', 'extraParameters', 'returns', 'filters']);

        return new this(schema, path, schema.name, type, extraParameters);
    }

    constructor(schema, path, name, type, extraParameters) {
        super(schema, path, name, extraParameters, false);
        this.type = type;
    }

    checkListener(listener, context) {
        if (this.type.normalize(listener, context).error) {
            this.throwError(context, 'Invalid listener');
        }
    }
}

// ─────────────────────────────────────────────────── the namespaces ────────────────────────────────────────────────────

// the loader of each kind of key of a namespace
const LOADERS = Object.freeze({
    events: 'loadEvent',
    functions: 'loadFunction',
    properties: 'loadProperty',
    types: 'loadType',
});

// the keys of a namespace, each parsed when it is first read; a sub-namespace is a key too
class Namespace extends Map {
    lazySchemas = [];
    initialized = false;
    superNamespace = null;
    // what the namespace allows, from the schemas that name it: the permissions one of which the page needs for the object
    // of the namespace, the kinds of pages it goes into, those of its keys without their own, its manifest versions
    permissions = null;
    allowedContexts = [];
    defaultContexts = [];
    min_manifest_version = MIN_MANIFEST_VERSION;
    max_manifest_version = MAX_MANIFEST_VERSION;

    constructor(root, name, path) {
        super();
        this.root = root ?? this;
        this.name = name;
        this.path = name ? [...path, name] : [...path];
    }

    addSchema(schema) {
        for (const key of Object.keys(schema)) {
            if (!NAMESPACE_KEYS.has(key)) {
                throw new Error(`Internal error: Namespace ${this.path.join('.')} has invalid property "${key}"`);
            }
        }

        this.lazySchemas.push(schema);

        for (const key of ['permissions', 'allowedContexts', 'defaultContexts', 'min_manifest_version', 'max_manifest_version']) {
            if (schema[key]) {
                this[key] = schema[key];
            }
        }

        if (schema.$import) {
            this.superNamespace = this.root.getNamespace(schema.$import);
        }
    }

    init() {
        if (this.initialized) {
            return;
        }

        if (this.superNamespace) {
            if (!this.superNamespace.lazySchemas.length) {
                throw new Error(`Internal error: Namespace ${this.path.join('.')} imports the namespace ${this.superNamespace.path.join('.')}, which no schema has`);
            }

            this.lazySchemas.unshift(...this.superNamespace.lazySchemas);
        }

        this.types = new Map;
        this.properties = new Map;
        this.functions = new Map;
        this.events = new Map;

        for (const schema of this.lazySchemas) {
            for (const type of schema.types ?? []) {
                if (!type.unsupported) {
                    this.types.getOrInsert(type.$extend || type.id, []).push(type);
                }
            }

            for (const [name, prop] of Object.entries(schema.properties ?? {})) {
                if (!prop.unsupported) {
                    this.properties.getOrInsert(name, []).push(prop);
                }
            }

            for (const fn of schema.functions ?? []) {
                if (!fn.unsupported) {
                    this.functions.getOrInsert(fn.name, []).push(fn);
                }
            }

            for (const event of schema.events ?? []) {
                if (!event.unsupported) {
                    this.events.getOrInsert(event.name, []).push(event);
                }
            }
        }

        for (const kind of Object.keys(LOADERS)) {
            for (const key of this[kind].keys()) {
                this.set(key, kind);
            }
        }

        this.initialized = true;
    }

    // the base type first: an $extend of another file may come before it
    initKey(key, kind) {
        const schemas = this[kind].get(key).toSorted((a, b) => ('$extend' in a) - ('$extend' in b));

        let entry = null;

        for (const schema of schemas) {
            entry = this[LOADERS[kind]](key, schema, entry);
            this.set(key, entry);
        }

        return entry;
    }

    loadType(name, type) {
        return '$extend' in type ? this.extendType(type) : this.root.parseSchema(type, this.path, ['id']);
    }

    extendType(type) {
        const targetType = this.get(type.$extend);

        if (!targetType) {
            throw new Error(`Internal error: Attempt to extend a nonexistent type ${type.$extend}`);
        }

        if (targetType instanceof ObjectType) {
            type.type = 'object';
        } else if (!(targetType instanceof ChoiceType)) {
            throw new Error(`Internal error: Attempt to extend a non-extensible type ${type.$extend}`);
        }

        const parsed = this.root.parseSchema(type, this.path, ['$extend']);

        if (parsed.constructor !== targetType.constructor) {
            throw new Error(`Internal error: Bad attempt to extend ${type.$extend}`);
        }

        return targetType.extend(parsed);
    }

    loadProperty(name, prop) {
        if ('$ref' in prop) {
            return new SubModuleProperty(this.root, prop, this.path, prop.$ref);
        }

        if ('value' in prop) {
            return new ValueProperty(prop);
        }

        return new TypeProperty(prop, this.root.parseSchema(prop, [this.name], ['optional', 'permissions', 'writable']));
    }

    loadFunction(name, fn, fallbackEntry) {
        const entry = FunctionEntry.parseSchema(this.root, fn, this.path);

        entry.fallbackEntry = fallbackEntry;

        return entry;
    }

    loadEvent(name, event, fallbackEntry) {
        const entry = EventEntry.parseSchema(this.root, event, this.path);

        entry.fallbackEntry = fallbackEntry;

        return entry;
    }

    get(key) {
        this.init();

        const value = super.get(key);

        return typeof value === 'string' ? this.initKey(key, value) : value;
    }

    getNamespace(name) {
        const index = name.indexOf('.');
        const ownName = index > 0 ? name.slice(0, index) : name;

        let ns = super.get(ownName);

        if (!ns) {
            ns = new Namespace(this.root, ownName, this.path);
            this.set(ownName, ns);
        } else if (!(ns instanceof Namespace)) {
            return null; // a key of this namespace, not a namespace: the path of a sub-module in a text of an error
        }

        return index > 0 ? ns.getNamespace(name.slice(index + 1)) : ns;
    }

    // every key parsed, the sub-namespaces with them
    initAll() {
        this.forEachNamespace(() => {});
    }

    forEachNamespace(callback) {
        this.init();

        for (const key of this.keys()) {
            const value = this.get(key);

            if (value instanceof Namespace) {
                value.forEachNamespace(callback);
            }
        }

        callback(this);
    }
}

class SchemaRoot extends Namespace {
    constructor() {
        super(null, '', []);
    }

    parseSchema(schema, path, extraProperties = []) {
        if ('choices' in schema) {
            return ChoiceType.parseSchema(this, schema, path, extraProperties);
        }

        if ('$ref' in schema) {
            return RefType.parseSchema(this, schema, path, extraProperties);
        }

        const type = Object.hasOwn(TYPES, schema.type ?? '') ? TYPES[schema.type] : null;

        if (!type) {
            throw new Error(`Unexpected type ${schema.type} in ${JSON.stringify(schema)}`);
        }

        return type.parseSchema(this, schema, path, [...extraProperties, 'type']);
    }

    loadSchema(json) {
        for (const namespace of json) {
            this.getNamespace(namespace.namespace).addSchema(namespace);
        }
    }

    // every $ref a check may follow has its target: from the parameters of a function and the extra parameters of an
    // event, not into a callback, the parameters of an event, an answer or an unsupported property, which no check reads
    checkReferences() {
        const visited = new Set;

        const visit = type => {
            if (visited.has(type)) {
                return;
            }

            visited.add(type);

            if (type instanceof RefType) {
                visit(type.targetType);
            } else if (type instanceof ChoiceType) {
                type.choices.forEach(visit);
            } else if (type instanceof ObjectType) {
                [...Object.values(type.properties), ...type.patternProperties.map(({type: property}) => property)]
                    .filter(property => !property.unsupported)
                    .forEach(property => visit(property.type));

                if (type.additionalProperties) {
                    visit(type.additionalProperties);
                }
            } else if (type instanceof ArrayType) {
                visit(type.itemType);
            }
        };

        const visitCalls = holder => {
            for (const entry of [...holder.functions, ...holder.events]) {
                for (let definition = entry; definition; definition = definition.fallbackEntry) {
                    definition.parameters?.forEach(parameter => visit(parameter.type));
                }
            }
        };

        this.forEachNamespace(ns => {
            visitCalls({
                functions: [...ns.functions.keys()].map(key => ns.get(key)),
                events: [...ns.events.keys()].map(key => ns.get(key)),
            });

            for (const key of ns.properties.keys()) {
                const property = ns.get(key);

                if (property instanceof SubModuleProperty) {
                    if (!(property.targetType instanceof SubModuleType)) {
                        throw new Error(`Internal error: ${property.namespaceName}.${property.reference} is not a sub-module`);
                    }

                    visitCalls(property.targetType);
                }
            }
        });
    }

    // the entry of a full name, as a page under this manifest version sees it: a function, an event, a constant, a type
    entryOf(name, manifestVersion = null) {
        const parts = name.split('.');
        const last = parts.pop();

        let holder = this;

        for (const part of parts) {
            const item = holder instanceof Namespace ? holder.get(part) : null;

            if (item instanceof Namespace) {
                holder = item;
            } else if (item instanceof SubModuleProperty && item.targetType instanceof SubModuleType) {
                holder = item.targetType;
            } else {
                return null;
            }
        }

        let entry = holder instanceof Namespace
            ? holder.get(last)
            : holder.functions.find(fn => fn.name === last) ?? holder.events.find(event => event.name === last);

        while (entry && manifestVersion !== null && !isOfManifestVersion(entry, manifestVersion)) {
            entry = entry.fallbackEntry;
        }

        return entry ?? null;
    }
}

const root = new SchemaRoot;

// a file may open with a comment of its license: the JSON starts at the first "[" (Schemas.sys.mjs, readJSON)
for (const file of SCHEMA_FILES) {
    const url = new URL(file, import.meta.url);

    // a file of another version
    if (!existsSync(url)) {
        continue;
    }

    const text = readFileSync(url, 'utf8');

    root.loadSchema(JSON.parse(text.slice(text.indexOf('['))));
}

root.initAll();
root.checkReferences();

// one check of a page by the entry of this name: a branch the port cannot run goes to page.notModeled; a name without an
// entry is a slip of the stub, not of the page
function check(name, page, kind, callback) {
    const entry = root.entryOf(name, page.manifestVersion);

    if (!(entry instanceof kind)) {
        throw new Error(`"${name}" has no ${kind === FunctionEntry ? 'function' : 'event'} in the schemas of Firefox`);
    }

    return checkByPort(page, context => callback(entry, context));
}

// a check in a context of the page: a branch the port cannot run goes to page.notModeled
function checkByPort(page, callback) {
    try {
        return callback(new Context(page));
    } catch (error) {
        if (error instanceof NotPorted) {
            page.notModeled(error.what);
        }

        throw error;
    }
}

// ───────────────────────────────────────────────── the names of a page ─────────────────────────────────────────────────
// the Firefox sources: Schemas.sys.mjs, Namespace.injectInto, InjectionEntry.getDescriptor and getDescriptor of the entries;
// ExtensionChild.sys.mjs, ChildAPIManager.shouldInject

// whether an entry goes into a page of this kind by the contexts it allows: a content script takes only those of "content"
function isOfContext(envType, allowedContexts) {
    if (envType === 'content_child' && !allowedContexts.includes('content')) {
        return false;
    }

    if (envType === 'devtools_child' && !allowedContexts.includes('devtools')) {
        return false;
    }

    if (envType !== 'devtools_child' && allowedContexts.includes('devtools_only')) {
        return false;
    }

    return envType === 'content_child' || !allowedContexts.includes('content_only');
}

// the definition of a key for the manifest version of the page, null without one (Namespace.#getMatchingDefinitionForContext)
function definitionOf(entry, page) {
    for (let definition = entry; definition; definition = definition.fallbackEntry) {
        if (isOfManifestVersion(definition, page.manifestVersion)) {
            return definition;
        }
    }

    return null;
}

// whether the page reads an entry of the namespace parent: a page of a kind it allows, with one of its permissions
// (InjectionEntry.allowedContexts, shouldInject, hasPermission)
function isReadBy(page, entry, parent) {
    const allowedContexts = entry.allowedContexts.length ? entry.allowedContexts : parent.defaultContexts;

    return isOfContext(page.envType, allowedContexts) && (!entry.permissions || entry.permissions.some(permission => page.hasPermission(permission)));
}

// what browser gives for a type: an enumeration is an object of its values, {UPPER: 'value'}, a type of choices that all
// are enumerations is the values of those of the manifest version; any other type is nothing
// (StringType.getDescriptor, ChoiceType.getDescriptor)
function enumerationOf(type, manifestVersion) {
    if (type instanceof StringType) {
        return type.enumeration ? Object.fromEntries(type.enumeration.map(value => [value.toUpperCase(), value])) : null;
    }

    if (type instanceof ChoiceType && type.choices.length && type.choices.every(choice => choice instanceof StringType && choice.enumeration)) {
        return Object.assign({}, ...type.choices.filter(choice => isOfManifestVersion(choice, manifestVersion)).map(choice => enumerationOf(choice, manifestVersion)));
    }

    return null;
}

const namesAt = (names, path) => names[path.join('.')] ??= {functions: [], events: [], values: {}, properties: []};

// the names of the namespace ns at path the page reads, into names. Whether browser gives the page the object of the
// namespace: it does when the namespace has a key of the manifest version of the page, one the page cannot read too
// (Namespace.injectInto, Namespace.getDescriptor)
function addNamespace(names, page, ns, path) {
    let hasKey = false;

    for (const key of ns.keys()) {
        const entry = definitionOf(ns.get(key), page);

        if (!entry) {
            continue;
        }

        hasKey = true;

        if (isReadBy(page, entry, ns)) {
            addEntry(names, page, ns, entry, [...path, key]);
        }
    }

    return hasKey;
}

// one key the page reads, at its path; a key that gives nothing is left out
function addEntry(names, page, ns, entry, path) {
    const name = path.at(-1);
    const holder = () => namesAt(names, path.slice(0, -1));

    if (entry instanceof Namespace) {
        if (addNamespace(names, page, entry, path)) {
            namesAt(names, path);
        }
    } else if (entry instanceof FunctionEntry) {
        holder().functions.push(name);
    } else if (entry instanceof EventEntry) {
        holder().events.push(name);
    } else if (entry instanceof ValueProperty) {
        holder().values[name] = entry.value;
    } else if (entry instanceof TypeProperty) {
        holder().properties.push(name);
    } else if (entry instanceof SubModuleProperty) {
        // an object of the functions and the events of its type, each read as a key of the namespace of the property
        // (SubModuleProperty.getDescriptor)
        const {targetType} = entry;

        if (isOfManifestVersion(targetType, page.manifestVersion)) {
            const own = namesAt(names, path);

            for (const [list, calls] of [[own.functions, targetType.functions], [own.events, targetType.events]]) {
                list.push(...calls.filter(call => isOfManifestVersion(call, page.manifestVersion) && isReadBy(page, call, ns)).map(call => call.name));
            }
        }
    } else {
        const values = enumerationOf(entry, page.manifestVersion);

        if (values) {
            namesAt(names, path).values = values;
        }
    }
}

// the manifest of an extension as the browser keeps it: the file normalized by its type, the addresses resolved against
// page.url, the strings of localize given to page.preprocessors (Schemas.sys.mjs, SchemaRoot.normalize; Extension.sys.mjs,
// _getNormalizedManifest). A manifest the schema refuses throws the text of the browser
export function normalizeManifest(manifest, page) {
    const result = checkByPort(page, context => root.get('manifest').get('WebExtensionManifest').normalize(manifest, context));

    if (result.error) {
        throw new Error(forceString(result.error));
    }

    return result.value;
}

export function checkCall(name, args, page) {
    return check(name, page, FunctionEntry, (entry, context) => {
        const actuals = entry.checkParameters([...args], context);
        const callback = entry.hasAsyncCallback ? actuals.pop() : null;

        return {actuals, callback};
    });
}

export function checkListener(name, listener, page) {
    check(name, page, EventEntry, (entry, context) => entry.checkListener(listener, context));
}

export function checkListenerArgs(name, args, page) {
    return check(name, page, EventEntry, (entry, context) => entry.checkParameters([...args], context));
}

// the names browser gives the page, as Firefox builds it out of the schemas
export function namesOf(page) {
    const names = {};

    addNamespace(names, page, root, []);

    return names;
}

// what a name of the schemas is, in any kind of page and any manifest version: 'function', 'event', null without one
export function kindOf(name) {
    const entry = root.entryOf(name);

    if (entry instanceof FunctionEntry) {
        return 'function';
    }

    return entry instanceof EventEntry ? 'event' : null;
}

// the value browser gives a constant or an enumeration of the schemas: windows.WINDOW_ID_NONE, extension.ViewType
export function valueOf(name, manifestVersion = MIN_MANIFEST_VERSION) {
    const entry = root.entryOf(name, manifestVersion);
    const value = entry instanceof ValueProperty ? entry.value : enumerationOf(entry, manifestVersion);

    if (value === null || value === undefined) {
        throw new Error(`"${name}" is neither a constant nor an enumeration of the schemas of Firefox`);
    }

    return value;
}

// how a function is called, by its schema (Schemas.sys.mjs, FunctionEntry.getDescriptor): isAsync - it answers by a
// promise; requireUserInput - it works only in a handler of user input
export function traitsOf(name) {
    const entry = root.entryOf(name);

    if (!(entry instanceof FunctionEntry)) {
        throw new Error(`"${name}" has no function in the schemas of Firefox`);
    }

    return {isAsync: entry.isAsync, requireUserInput: entry.requireUserInput};
}
