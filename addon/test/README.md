# Tests in Node

`npm run test` in the root of the repository runs every `*.test.js` of this folder with `node --test`.

## `listeners.test.js` stays on its own

`listeners.test.js` tests `addon/src/js/listeners.js`. The module is universal and self-contained: it
is shared with the plugins and lives outside this repository as well, and it promises its behavior
to any add-on that imports it, not to STG alone (`CLAUDE.md`, "A universal module keeps its promise
for any add-on"). Its test belongs to it in the same way:

- The test is never changed for the needs of STG or of another test. It changes only together with
  `listeners.js`, when the promise of the module changes.
- Its stub of the browser (`createBrowser`) is its own. It is not shared, not moved into a common
  module and not extended for other tests.
- A test of a module of STG brings a stub of its own and imports nothing from `listeners.test.js`.
