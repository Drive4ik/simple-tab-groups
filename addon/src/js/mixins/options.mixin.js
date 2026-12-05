
import * as Settings from '/js/settings.js';

let colorSchemeMediaListenerAdded = false;

export default {
    data() {
        return {
            options: Settings.copy(),
        };
    },
    created() {
        if (!colorSchemeMediaListenerAdded) {
            colorSchemeMediaListenerAdded = true;
            window.matchMedia('(prefers-color-scheme: dark)')
                .addEventListener('change', () => this.optionsUpdateColorScheme());
        }

        this.optionsOff = Settings.on('changed:keys', ({keys}) => {
            for (const key of keys) {
                this.options[key] = Settings.copy(key);
            }
        });

        for (const key of this.optionsWatchKeys ?? []) {
            this.optionsWatch(key, value => value);
        }

        this.addCustomWatchers?.();
    },
    watch: {
        'options.colorScheme': {
            handler: 'optionsUpdateColorScheme',
            immediate: true,
        },
    },
    beforeDestroy() {
        this.optionsOff();
    },
    methods: {
        // the watcher of a field works only while the screen shows something else than what is saved (docs/DESIGN-SETTINGS.md §7)
        optionsWatch(key, func, watchOptions) {
            if (key.includes('.')) {
                throw new Error('only root level option keys supported');
            }

            this.$watch(`options.${key}`, async (...args) => {
                const shownValue = this.options[key];
                const savedValue = Settings.get(key);

                if (shownValue === savedValue || JSON.stringify(shownValue) === JSON.stringify(savedValue)) {
                    return;
                }

                const value = await func.call(this, ...args);

                // the function of the watcher refused to save
                if (value === undefined) {
                    return;
                }

                await this.optionsSave(key, value);

                this.options[key] = Settings.copy(key);
            }, watchOptions);
        },
        optionsSave(key, value) {
            return Settings.save({[key]: value});
        },
        optionsUpdateColorScheme() {
            if (this.options.colorScheme === 'auto') {
                document.documentElement.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches
                    ? 'dark'
                    : 'light';
            } else {
                document.documentElement.dataset.theme = this.options.colorScheme;
            }
        },
    },
}
