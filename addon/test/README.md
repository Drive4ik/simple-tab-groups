# Tests in Node

`npm run test` in the root of the repository runs every `*.test.js` of this folder with `node --test`, and the tests of
the browser stub, `browser-stub/*.test.js`.

The tests of STG run in `browser-stub/browser-stub.js` in the root of the repository: a browser for the tests of any
add-on in Node. A test names STG as its add-on under test by the query of the import,
`browser-stub.js?addonRoot=../addon/src/`; how to use the stub — `browser-stub/README.md`.

## `stub-coverage.test.js`: the stub covers STG

`stub-coverage.test.js` loads the real modules of `addon/src` into the stub and checks that its models are enough for
them: the modules that talk to the browser run on the models, and the whole `background.js` starts with nothing "not
modeled" on its way; its graph of modules loads in about 80 ms of real time on Node 26.13. A call of `browser.*` the
add-on gains and the stub has no model for fails this test by the name of the method. A test of one module of STG is a
file of its own.

## The tests of the modules

A test of a module loads the real modules of `addon/src` into the background and the pages of one profile, as
`stub-coverage.test.js` does. A page of Vue and the content script are not loaded: where a scenario has the user act on
a page, the test makes the call of a module that the page makes.

- A spec (`openspec/specs/<capability>/spec.md`) has the file named after it: `events.test.js` is the spec `events`.
  Every scenario of the spec that is not `(manual)` has one test, named by the scenario word for word; a scenario with
  a table has a test per row of the table.
- A module without a spec has the file named after the module: `shared-state.test.js`, `version-utils.test.js`,
  `json.test.js`, `utils.test.js`, `groups.test.js`.
- A test that stands on no scenario checks a promise of the inside of a module, which a spec does not make. Its name
  says what happens and what is expected.

`addon-data.test.js`, the spec `addon-data`, ends with the tests of the inside of the migration. The first of them is
the guard of the migration: data of an older format that has nothing but groups must come out of the migration with
exactly the keys of the data of a new install. An entry of the migration that forgot a key of its format fails there.
The others check what `migrate` answers to a place of the data it does not know and to data it cannot take, what a
backup file and the cloud hold after it, and the rules of the entries: each gets the data the previous one left
(`docs/DESIGN-DATA.md` §4). The add-on has one entry, so the rules of several entries are checked on entries of the
test, which `migrate` takes in place of its own. The next group does the same for the migration of the area of
Firefox Sync, `migrateSyncData` (`docs/DESIGN-DATA.md` §7).

Its last group is `AddonData.sortKeys`, the order of the keys of the data that leaves the add-on
(`docs/DESIGN-DATA.md` §9). The last test of it is the guard of the list of a saved tab: a frozen tab the add-on saves
with every key must pass without a write, so a key moved or added in `Tabs.prepareForSaveTab` and not in the list fails
there.

`migration.test.js` stands on no scenario: it is the states of the migration in the three places of the data at the
majors to come. The add-on has one entry and no gist older than its format, so the start on a storage, the restore of
a file and the sync with a gist run whole on three entries of the test, put in place of the entries of the add-on.
A test expects what the rule gives (`docs/DESIGN-DATA.md` §4), not what the code does: the storage has the value of the
entry for a key it lacked; a file and the gist change locally only what they held; what they did not hold stays as it
is locally, and with the clearing has the value of a new install.

`utils.test.js` is `Utils.isDeepEqual` alone, whether two values are equal as data: the merge of the sync, the
storage and the pages compare by it.

`groups.test.js` is one promise of `groups.js` so far: an archiving of a group on the device keeps the icon and the
thumbnail of a tab that lie in its session alone, which the cache has not read (`docs/DESIGN-CLOUD-UPLOAD.md` §5).

`migration-entries-prop.js` is not a test: it is those entries and the data of the formats before them. The manifest is
6.x, so the entries are "4", "5" and "6", and `3.0` is the format before them all. Their keys are real keys of the
format 6 with a made-up history, a case per key: a key that was there always, one an entry brings in, one a later
entry renames or reshapes after that, one that is renamed, reshaped, retired, and one that is retired and brought in
anew under the same name. `installEntries(context)` puts the entries in place of the entries of the add-on in a
context, before its modules migrate anything; `createEntries` gives them to `migrate` itself. `toOldFormat(data,
version)` brings data the add-on made itself — the data of a new install, a backup file, the gist it uploaded — back to
a format of the test, so a test writes no old data by hand. `loadNewGroup(t, title, props)` is a group as the add-on
creates it.

`github-gist-prop.js` is not a test: it is the GitHub of the tests that run a cloud sync, `events.test.js` among them.
`serveGithubGist(profile, {fileName, token})` answers the requests of `sync/cloud/githubgist.js` to
`https://api.github.com/` with one private gist of one file, kept in the memory of the test: the list of the gists, the
gist, its commits, the creation of the gist and its edit. A request with another token gets the answer of GitHub to a
wrong token, so a sync that must fail is a sync with a wrong token in the storage; a sync asked to trust the cloud
before the first upload fails too, there is no gist yet. The test never writes the data of
the cloud by hand: the first sync uploads the data of the add-on itself, `read()` gives it, and `write(data)` puts it
back changed, as an upload of another device. `uploads` counts the writes of the file the add-on has made, so a test
sees whether a sync uploaded; a write of another device does not count.

`fresh-data-prop.js` is not a test either: it is the storage of the tests that start the background. The start of the
add-on stops on a storage that lacks a key of the data (`docs/DESIGN-DATA.md` §5), so such a test gives the add-on
either an empty storage, which is a new install, or the whole data: `await loadFreshData(t)`, the data a new install
starts with, as the add-on itself makes it, with the keys of the test over it. A test of a module that does not start
the background puts only its own keys into the storage: the module reads what is there.

`old-data-prop.js` is not a test either: it is the data released versions of the add-on kept in their storage and wrote,
the same, into a backup file. `loadOldData(version)` gives the whole data of 5.3.1, 5.0.2 or 4.7: every key of the
defaults of that version, as its tag has them, and one group as that version created it. `loadSettingsNotHeld(version)`
names the settings of the format of the add-on that version did not have under any name. A test puts its own values
over a sample. When a major is published, its data joins the samples (`docs/DESIGN-DATA.md` §4).

## `listeners.test.js` stays on its own

`listeners.test.js` tests `addon/src/js/listeners.js`. The module is universal and self-contained: it
is shared with the plugins and lives outside this repository as well, and it promises its behavior
to any add-on that imports it, not to STG alone (`docs/DESIGN-LISTENERS.md` §4). Its test belongs to it in the same way:

- The test is never changed for the needs of STG or of another test. It changes only together with
  `listeners.js`, when the promise of the module changes.
- Its stub of the browser (`createBrowser`) is its own. It is not shared, not moved into a common
  module and not extended for other tests.
- A test of a module of STG takes `browser-stub/browser-stub.js?addonRoot=../addon/src/` and imports nothing from
  `listeners.test.js`.
