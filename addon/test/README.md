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

## `listeners.test.js` stays on its own

`listeners.test.js` tests `addon/src/js/listeners.js`. The module is universal and self-contained: it
is shared with the plugins and lives outside this repository as well, and it promises its behavior
to any add-on that imports it, not to STG alone (`CLAUDE.md`, "A universal module keeps its promise
for any add-on"). Its test belongs to it in the same way:

- The test is never changed for the needs of STG or of another test. It changes only together with
  `listeners.js`, when the promise of the module changes.
- Its stub of the browser (`createBrowser`) is its own. It is not shared, not moved into a common
  module and not extended for other tests.
- A test of a module of STG takes `browser-stub/browser-stub.js?addonRoot=../addon/src/` and imports nothing from
  `listeners.test.js`.
