
import {defineConfig} from 'eslint/config';
import pluginVue from 'eslint-plugin-vue';
import globals from 'globals';

// https://eslint.org/docs/latest/use/configure/

export default defineConfig([
    // not the code of this repository: the build output, the libraries, the sandbox of the assistant
    {
        ignores: [
            'addon/dist/',
            'addon/src/js/vue.runtime.esm.js',
            'plugins/stg-plugin-group-notes/easymde/',
            'sandbox/',
        ],
    },

    ...pluginVue.configs['flat/vue2-essential'],

    {
        files: [
            'addon/**/*.js',
            'addon/**/*.vue',

            'browser-stub/**/*.js',
            'plugins/**/*.js',
            'translate/**/*.js',
        ],
        languageOptions: {
            sourceType: 'module',
            globals: {
                ...globals.browser,
                ...globals.webextensions,
            },
        },
        rules: {
            'no-const-assign': 'error',
            'no-unreachable': 'error',
            'no-mixed-spaces-and-tabs': 'error',
            'valid-typeof': 'error',
            // 'no-redeclare': 'error',
            'no-undef': 'error',
            'no-unused-vars': ['warn', {ignoreUsingDeclarations: true, ignoreRestSiblings: true}],
            // 'no-extra-semi': 'warn',
            // 'semi': 'warn',
        },
    },

    {
        files: ['addon/test/**/*.js', 'browser-stub/**/*.js'], // the tests run in Node, as ES modules: process and the like, no require
        languageOptions: {
            globals: globals.nodeBuiltin,
        },
    },

    {
        files: ['plugins/stg-plugin-group-notes/popup/popup.js'], // its import of the EasyMDE library gives the global
        languageOptions: {
            globals: {
                EasyMDE: 'readonly',
            },
        },
    },
]);
