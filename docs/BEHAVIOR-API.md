# The names `browser.*` gives an extension, context by context

Which names of `browser.*` the background, a page of the add-on and a content script can use with
the manifest keys and the permissions of STG; what `runtime.getManifest()` gives; what a grant and a
removal of an optional permission do to the names. The facts come from
`test-addon/tests/round-42.js`, run in November 2026 on Firefox 161, a temporary load in a clean
profile; the notation is `BEHAVIOR-NOTATION.md`. There is no state table: every action is its own
line of the event log, and the lines under it are what it found. An object of `browser.*` is one
line with its `functions`, its `events` (an object with `addListener`, `removeListener` and
`hasListener`), its `values` and the names that read `undefined`. A comparison is a line per name,
`-` for a name only the first side has and `+` for a name only the second has. The own uuid is
never printed.

The names themselves are not copied here: the record is `test-addon/surface-names.js`, written by
a script out of the report of the round, and the tests of the round expect it.

The harness is not STG in two things. It has the `proxy` permission, so the output has a `proxy`
namespace STG has not. And it has `browserSettings` as a required permission, where STG asks for
it at run time: for `browserSettings` only §6 and §7 tell what a grant does, by the two
permissions measured there.

**A new fact is appended as the next number. Numbers are never renumbered or reused.**

## 1. The names the background can use

With the optional permissions not granted the background can use 29 namespaces: `alarms`,
`browserAction`, `browserSettings`, `commands`, `contentScripts`, `contextualIdentities`,
`cookies`, `downloads`, `events`, `experiments`, `extension`, `extensionTypes`, `i18n`,
`management`, `menus`, `notifications`, `permissions`, `proxy`, `runtime`, `sessions`,
`sidebarAction`, `storage`, `tabGroups`, `tabs`, `test`, `theme`, `types`, `webRequest` and
`windows`. Every function, event and value of them, the nested objects included
(`storage.local`, `tabs.TabStatus`, `browserSettings.newTabPosition`), is `BACKGROUND` of
`surface-names.js`. R42.01.

- `storage` has four areas, `local`, `managed`, `session` and `sync`, each with `clear`, `get`,
  `getBytesInUse`, `getKeys`, `remove`, `set` and an `onChanged` of its own, next to
  `storage.onChanged`.
- `browser.contextMenus` is not there: with the `menus` permission the namespace is `menus` only.
- `runtime.connectNative` and `runtime.sendNativeMessage` are not usable before the
  `nativeMessaging` permission is granted, `browser.bookmarks` not before `bookmarks` (§6).

## 2. A name the context cannot use is listed, reads `undefined`, and is not listed again once it was read

`browser` and its namespaces list more names than a context can use: namespaces it has no
permission for (`browser.bookmarks`, `browser.history`), functions and events of another context
(`runtime.onInstalled` in a content script), the names of the types of the schema (`tabs.Tab`,
`alarms.Alarm`). Such a name is a property of the object, and it reads `undefined`.

A walk reads every name. A second walk of the same background lists none of the names that read
`undefined` in the first, and every other name: once read, such a name is gone from the object.
R42.01, in every run.

Which names are listed that way is not the same from run to run. The background listed 116 of
them in two runs and 119 in two later ones: `browser.backgroundPage`, `browser.menusChild` and
`browser.menusInternal` were the three more. The two later runs were made after the popup of the
toolbar button was taken out of the manifest of the harness; whether that is the cause was not
measured. The names a context can use were the same in every run.

```text
    0ms  action                                                          surfaceOf(browser) in the background, a second walk
    0ms  the second walk against the first                               119 name(s) differ
```

So the list of the names of `browser` tells nothing about what a context can use: `bookmarks` is
in it before the first read and not after it, with the permission not granted at both moments.
The value is what tells.

## 3. A page of the add-on can use the names the background can

A page of the add-on in a tab, at its first walk, can use exactly the names of §1: nothing more
and nothing less. R42.02.

## 4. The names a content script can use

The content script the manifest declares, in the main frame of `https://example.org/`, at its
first walk. `CONTENT_SCRIPT` of `surface-names.js`. R42.02.

- `runtime`: `connect`, `getDocumentId`, `getFrameId`, `getManifest`, `getURL`, `getVersion`,
  `sendMessage`, the events `onConnect` and `onMessage`, `id`, `lastError`, and five of the enums.
  No `reload`, `getBrowserInfo`, `getPlatformInfo`, `getBackgroundPage`, `openOptionsPage`,
  `onInstalled`, `onMessageExternal`.
- `storage`: `local`, `managed` and `sync` with all their functions and events, and
  `storage.onChanged`. No `storage.session`.
- `i18n` whole, `extension.getURL` with `inIncognitoContext` and `lastError`,
  `menus.getTargetElement`, `test`.
- Nothing else: no `tabs`, no `windows`, no `permissions`.

```text
    0ms  action                                                 surfaceOf(browser) in the content script of https://example.org/
    0ms  browser                                                undefined: manifest, trial, userScripts
    0ms  browser.extension                                      functions: getURL; values: inIncognitoContext=boolean false, lastError=null; undefined: ViewType, getBackgroundPage, getViews, isAllowedFileSchemeAccess, isAllowedIncognitoAccess
    0ms  browser.i18n                                           functions: detectLanguage, getAcceptLanguages, getMessage, getPreferredSystemLanguages, getUILanguage; undefined: LanguageCode
    0ms  browser.menus                                          functions: getTargetElement
    0ms  browser.runtime                                        functions: connect, getDocumentId, getFrameId, getManifest, getURL, getVersion, sendMessage; events: onConnect, onMessage; values: id=string "stg-behavior-tests@drive4ik", lastError=null; undefined: BrowserInfo, ContextType, ExtensionContext, MessageSender, OnPerformanceWarningCategory, OnPerformanceWarningSeverity, PlatformInfo, Port, connectNative, getBackgroundPage, getBrowserInfo, getContexts, getPlatformInfo, onConnectExternal, onInstalled, onMessageExternal, onPerformanceWarning, onStartup, onSuspend, onSuspendCanceled, onUpdateAvailable, onUserScriptConnect, onUserScriptMessage, openOptionsPage, reload, sendNativeMessage, setUninstallURL
    0ms  browser.runtime.OnInstalledReason                      values: BROWSER_UPDATE=string "browser_update", INSTALL=string "install", UPDATE=string "update"
    0ms  browser.runtime.OnRestartRequiredReason                values: APP_UPDATE=string "app_update", OS_UPDATE=string "os_update", PERIODIC=string "periodic"
    0ms  browser.runtime.PlatformArch                           values: ARM=string "arm", ARM64=string "arm64", NOARCH=string "noarch", PPC64=string "ppc64", RISCV64=string "riscv64", S390X=string "s390x", SPARC64=string "sparc64", X86-32=string "x86-32", X86-64=string "x86-64"
    0ms  browser.runtime.PlatformOs                             values: ANDROID=string "android", CROS=string "cros", LINUX=string "linux", MAC=string "mac", OPENBSD=string "openbsd", WIN=string "win"
    0ms  browser.runtime.RequestUpdateCheckStatus               values: NO_UPDATE=string "no_update", THROTTLED=string "throttled", UPDATE_AVAILABLE=string "update_available"
    0ms  browser.storage                                        events: onChanged; undefined: StorageArea, StorageChange, session
    0ms  browser.storage.local                                  functions: clear, get, getBytesInUse, getKeys, remove, set; events: onChanged
    0ms  browser.storage.managed                                functions: clear, get, getBytesInUse, getKeys, remove, set; events: onChanged
    0ms  browser.storage.sync                                   functions: clear, get, getBytesInUse, getKeys, remove, set; events: onChanged
    0ms  browser.test                                           functions: assertDeepEq, assertEq, assertFalse, assertRejects, assertThrows, assertTrue, fail, log, notifyFail, notifyPass, runTests, sendMessage, succeed, withHandlingUserInput; events: onMessage; undefined: ExpectedError, Promise
```

## 5. `runtime.getManifest()` gives full addresses, and a page is at the address its manifest field names

The manifest the background gets is not the file: every key of the schema is there, `null` where
the file has none, and the addresses are resolved against the origin of the add-on. R42.03.

- `background.scripts` and `content_scripts[].js` are full addresses,
  `moz-extension://<uuid>/harness.js`.
- `options_ui.page` and `sidebar_action.default_panel` are full addresses, the panel with its
  fragment: `moz-extension://<uuid>/surface.html#sidebar`. `sidebarAction.getPanel({})` gives the
  same address.
- `web_accessible_resources` stays as it is written in the file, `tab.html`.
- The options page opened by `runtime.openOptionsPage()` lives in a tab, and its `location.href`
  equals `options_ui.page`.
- The sidebar does not live in a tab (`tabs.getCurrent()` gives nothing), and its `location.href`
  equals `sidebar_action.default_panel`, the fragment included.

Not measured: the popup of the toolbar button, the harness has none.

```text
    0ms  action                     runtime.getManifest() in the background
    0ms  applications               {"gecko":{"admin_install_only":null,"data_collection_permissions":null,"id":"stg-behavior-tests@drive4ik","strict_max_version":null,"strict_min_version":"140.0","update_url":null},"gecko_android":null}
    0ms  author                     null
    0ms  browser_specific_settings  {"gecko":{"admin_install_only":null,"data_collection_permissions":null,"id":"stg-behavior-tests@drive4ik","strict_max_version":null,"strict_min_version":"140.0","update_url":null},"gecko_android":null}
    0ms  description                "Throwaway harness for verifying Firefox tab/tabGroups behavior. Not for publishing."
    0ms  developer                  null
    0ms  homepage_url               null
    0ms  install_origins            null
    0ms  manifest_version           2
    0ms  name                       "STG behavior tests"
    0ms  short_name                 null
    0ms  version                    "1.0"
    0ms  background                 {"page":null,"persistent":true,"preferred_environment":null,"scripts":["<own page>/harness.js"],"service_worker":null,"type":"module"}
    0ms  content_scripts            [{"all_frames":true,"css":null,"css_origin":"author","exclude_globs":null,"exclude_matches":null,"include_globs":null,"js":["<own page>/surface.js","<own page>/sender.js"],"match_about_blank":true,"match_origin_as_fallback":null,"matches":["https://example.org/*"],"run_at":"document_end","world":"ISOLATED"}]
    0ms  content_security_policy    null
    0ms  granted_host_permissions   false
    0ms  hidden                     false
    0ms  icons                      null
    0ms  incognito                  "not_allowed"
    0ms  minimum_chrome_version     null
    0ms  minimum_opera_version      null
    0ms  optional_permissions       ["bookmarks","nativeMessaging"]
    0ms  options_page               null
    0ms  options_ui                 {"browser_style":false,"chrome_style":null,"open_in_tab":true,"page":"<own page>/surface.html"}
    0ms  permissions                ["tabs","tabGroups","tabHide","notifications","sessions","alarms","storage","unlimitedStorage","browserSettings","menus","cookies","contextualIdentities","webRequest","webRequestBlocking","management","downloads","proxy","<all_urls>"]
    0ms  sandbox                    null
    0ms  web_accessible_resources   ["tab.html"]
    0ms  browser_action             {"browser_style":false,"default_area":"navbar","default_icon":null,"default_popup":null,"default_title":"STG behavior tests","theme_icons":null}
    0ms  builtin_widget             null
    0ms  chrome_settings_overrides  null
    0ms  commands                   {"harness-command":{"description":"A command of the harness, bound to no key","suggested_key":null}}
    0ms  devtools_page              null
    0ms  omnibox                    null
    0ms  page_action                null
    0ms  sidebar_action             {"browser_style":false,"default_icon":null,"default_panel":"<own page>/surface.html#sidebar","default_title":"STG behavior tests","open_at_install":false}
    0ms  chrome_url_overrides       null
    0ms  declarative_net_request    null
    0ms  default_locale             null
    0ms  l10n_resources             null
    0ms  protocol_handlers          null
    0ms  theme_experiment           null
    0ms  user_scripts               null
    0ms  experiment_apis            null
    0ms  action                     sidebarAction.getPanel({})
    0ms  sidebarAction.getPanel     string "<own page>/surface.html#sidebar"
    0ms  action                     runtime.openOptionsPage()
    0ms  location.href              <own page>/surface.html
    0ms  in a tab                   true
    0ms  manifest.options_ui.page   string "<own page>/surface.html"
    0ms  location.href against it   equal: true; starts with it: true
```

The sidebar, opened by hand:

```text
    0ms  action                                 the sidebar, opened by hand
    0ms  location.href                          <own page>/surface.html#sidebar
    0ms  in a tab                               false
    0ms  manifest.sidebar_action.default_panel  string "<own page>/surface.html#sidebar"
    0ms  location.href against it               equal: true; starts with it: true
```

## 6. A grant of an optional permission adds its names at once, to the background that runs and to the pages that are open

`permissions.request` for `bookmarks` and `nativeMessaging`, made by a click on a page of the
add-on. R42.04.

- The background that was running gets `browser.bookmarks` whole, with its functions, its four
  events and its two enums, and the functions `runtime.connectNative` and
  `runtime.sendNativeMessage`: `GRANTED` of `surface-names.js`, 24 names. No reload of the add-on
  is needed.
- A page of the add-on loaded before the grant gets the same names.
- A page loaded after the grant can use exactly what the background can.
- `permissions.onAdded` comes to the background with both permissions in one event.
- A function of the granted namespace answers: `bookmarks.getTree()` resolves.

## 7. A removal of an optional permission takes its names away at once, and a function taken before it refuses

`permissions.remove` for the same two permissions, called by the background. R42.04.

- The same 24 names are gone from the background, from the page loaded before the grant and from
  the page loaded after it.
- `browser.bookmarks` is not listed at all afterwards, not as a name that reads `undefined` (§2)
  either.
- `permissions.onRemoved` comes before `permissions.remove` resolves, and the call resolves with
  `true`.
- `bookmarks.getTree`, taken from `browser.bookmarks` while the permission was granted and called
  after the removal, refuses with `An exception was thrown`.

```text
    0ms  action                permissions.request({permissions: [bookmarks, nativeMessaging]}) on the grant page
 4826ms  permissions.onAdded                                     [{"permissions":["bookmarks","nativeMessaging"],"origins":[],"data_collection":[]}]
    0ms  the names the grant added that read undefined           browser.bookmarks.BookmarkTreeNode = undefined, browser.bookmarks.CreateDetails = undefined
    0ms  the background after the grant                          24 name(s) differ
    0ms  the page loaded before the grant                        24 name(s) differ
15049ms  bookmarks.getTree taken now, the control                resolves
    0ms  action                                                  tabs.create({url: surface.html}) - a page loaded after the grant
    0ms  the page loaded after the grant against the background  no difference
    0ms  action                                                  permissions.remove({permissions: [bookmarks, nativeMessaging]})
    5ms  permissions.onRemoved                                   [{"permissions":["bookmarks","nativeMessaging"],"origins":[],"data_collection":[]}]
    6ms  permissions.remove                                      resolved with true
    0ms  the background after the removal                        24 name(s) differ
    0ms  the page loaded before the grant, after the removal     24 name(s) differ
    0ms  the page loaded after the grant, after the removal      24 name(s) differ
    0ms  what the background lists of browser.bookmarks          nothing
   21ms  bookmarks.getTree taken before the removal              refuses: An exception was thrown
```

## Conclusions for the add-on

- **A page is told by its address against a manifest field** (§5): `PAGES.isSidebar` of
  `addon/src/js/constants.js` asks whether `location.href` equals `sidebar_action.default_panel`,
  `PAGES.isOptions` whether it starts with `options_ui.page`, both as `runtime.getManifest()` gives
  them, and both hold. `PAGES.isPopup` asks the same of `browser_action.default_popup`; that one
  stands on the published version of the add-on, not on a fact here.
- **A namespace of an optional permission is told by its value, never by whether it is listed**
  (§2): `browser.bookmarks` reads `undefined` without the permission, and `browser.tabs` in a
  content script (§4), which is why `constants.js` reads `browser.tabs?.UpdatePropertyName`.
- **A grant needs no reload of the add-on** (§6): the code that asks for `bookmarks` or
  `nativeMessaging` can call the API right after the grant, in the background and in a page that
  was open. `browserSettings` was not measured.
- **A function kept from a namespace does not outlive the permission** (§7): after a removal it
  refuses with a text that names nothing. The check of the permission comes before the call.
- **A content script has no `storage.session`** (§4): what the background keeps there, a content
  script cannot read.
