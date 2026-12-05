# Spec Delta

## ADDED Requirements

### Requirement: A launch changes keys of the manifest

`launch(t, {manifest})` SHALL give the add-on under test the manifest of its folder with the given keys laid over
it: a given key replaces the key of the file whole, and a key given as `null` leaves the manifest. The result is
treated as a file is: the schemas check it, and the names in `browser`, `runtime.getManifest()` and a `fetch` of
`/manifest.json` follow it. The file on the disk stays as it is.

#### Scenario: A key of the manifest changed at launch

- **WHEN** the profile is launched with `manifest: {version: '8.0'}`, and the background imports `/js/page.js` and
  reads its `MANIFEST`
- **THEN** `MANIFEST.version` is `8.0`, and `MANIFEST.short_name` is the one of the file, `Sample`

#### Scenario: A key taken out of the manifest

- **WHEN** the profile is launched with `manifest: {browser_action: null}`, and the background reads
  `browser.browserAction` and `browser.runtime.getManifest().browser_action`
- **THEN** the first is `undefined`, the second is `null`

#### Scenario: The manifest a page fetches

- **WHEN** the profile is launched with `manifest: {version: '8.0'}`, and the background calls
  `fetch('/manifest.json')` and reads the answer as JSON
- **THEN** its `version` is `8.0`, and its `short_name` is the one of the file, `Sample`

#### Scenario: A manifest the schemas refuse

- **WHEN** the test calls `launch(t, {manifest: {version: 8}})`
- **THEN** the call throws an error that names the key `version`

#### Scenario: A manifest option that is not an object

- **WHEN** the test calls `launch(t, {manifest: 'manifest.json'})`
- **THEN** the call throws an error with the name of the key `manifest`
