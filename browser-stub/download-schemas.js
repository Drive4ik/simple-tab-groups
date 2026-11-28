/*
Downloads the schemas of the WebExtensions API of one version of Firefox, the files SCHEMA_FILES of browser-stub-schemas.js
names, over the ones in schema-browser/ and schema-toolkit/; a file of the list this version has not leaves the folders.
Prints which files changed and which this version has not:

node browser-stub/download-schemas.js 160.0

The version is the one of a release tag of mozilla-firefox/firefox: 160.0 is FIREFOX_160_0_RELEASE, 161.0b5 is
FIREFOX_161_0b5_RELEASE. A file a version has and the list has not is one more line of SCHEMA_FILES. A list of which no
line is read, a line of another form than './schema-<folder>/<name>.json', and a folder the script does not know stop
it before it downloads anything.
*/

import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';

const SCHEMAS_MODULE = new URL('browser-stub-schemas.js', import.meta.url);
const REPOSITORY = 'https://raw.githubusercontent.com/mozilla-firefox/firefox';
const VERSION_REGEXP = /^\d+\.\d+(\.\d+)?(b\d+)?$/;

// the folder of the stub → the folder of the repository
const FOLDERS = Object.freeze({
    'schema-browser': 'browser/components/extensions/schemas',
    'schema-toolkit': 'toolkit/components/extensions/schemas',
});

const [version] = process.argv.slice(2);

if (!VERSION_REGEXP.test(version ?? '')) {
    throw new Error(`The version of Firefox, as 161.0b5 or 160.0.1, not ${version}`);
}

const tag = `FIREFOX_${version.replaceAll('.', '_')}_RELEASE`;
const LINE_REGEXP = /^'\.\/(schema-\w+)\/([\w-]+\.json)',$/;

// the list is read from the text of the module, not imported: the module loads the schemas, which may be the stale ones
// the script is to replace. Its lines are those between the brackets of SCHEMA_FILES
const [, list = ''] = /const SCHEMA_FILES = \[\n([\s\S]*?)\n\];/.exec(readFileSync(SCHEMAS_MODULE, 'utf8')) ?? [];
const lines = list.split('\n').map(line => line.trim()).filter(Boolean);
const files = lines.filter(line => LINE_REGEXP.test(line)).map(line => {
    const [, folder, name] = LINE_REGEXP.exec(line);

    return {folder, name};
});
const changed = [];

// a list of which no line is read would download nothing; a line of another form would be passed over, its file neither
// downloaded nor removed; a file of a folder the script does not know would go as "not there" and be removed
if (!files.length) {
    throw new Error(`browser-stub-schemas.js: no line of SCHEMA_FILES is read, './schema-<folder>/<name>.json', each; nothing is written`);
}

if (files.length !== lines.length) {
    throw new Error(`browser-stub-schemas.js: a line of SCHEMA_FILES is not './schema-<folder>/<name>.json', - ${lines.find(line => !LINE_REGEXP.test(line))}; nothing is written`);
}

for (const {folder, name} of files) {
    if (!Object.hasOwn(FOLDERS, folder)) {
        throw new Error(`${folder}/${name} of SCHEMA_FILES: a folder this script does not know, add it to FOLDERS; nothing is written`);
    }
}
const downloaded = [];
const absent = [];

// every file first: a failure of the network leaves the folders as they were, not half of one version
for (const {folder, name} of files) {
    const url = `${REPOSITORY}/${tag}/${FOLDERS[folder]}/${name}`;
    const response = await fetch(url);

    if (response.status === 404) {
        absent.push(`${folder}/${name}`);
        continue;
    }

    if (!response.ok) {
        throw new Error(`${url}: ${response.status} ${response.statusText}; nothing is written`);
    }

    downloaded.push({folder, name, text: await response.text()});
}

// no file at all: the release is not there
if (!downloaded.length) {
    throw new Error(`${tag}: no file of the list, is there such a release? Nothing is written`);
}

for (const {folder, name, text} of downloaded) {
    const file = new URL(`${folder}/${name}`, import.meta.url);

    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
        mkdirSync(new URL(`${folder}/`, import.meta.url), {recursive: true});
        writeFileSync(file, text);
        changed.push(`${folder}/${name}`);
    }
}

for (const path of absent) {
    const file = new URL(path, import.meta.url);

    if (existsSync(file)) {
        rmSync(file);
        changed.push(`${path} (removed)`);
    }
}

console.log(`${tag}: ${downloaded.length} files, ${changed.length ? `changed: ${changed.join(', ')}` : 'nothing changed'}${absent.length ? `; this version has not: ${absent.join(', ')}` : ''}`);
