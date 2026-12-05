import * as Messages from '/js/messages.js';
import Logger from '/js/logger.js';
import * as Constants from '/js/constants.js';
import * as Storage from '/js/storage.js';

const MODULE_NAME = 'global.mixin';
const logger = new Logger(MODULE_NAME, {prefixes: [Constants.PAGES.current]});

let rootInstance = null;

const {
    sendMessage,
    sendMessageModule,
    disconnect,
} = Messages.connectToBackground(MODULE_NAME, ['lock-addon'], (message) => {
    logger.info('got message', message.action, message);

    // a reload of the add-on follows: the page stops hearing the storage as well (docs/DESIGN-SETTINGS.md §2)
    if (message.action === 'lock-addon') {
        disconnect();
        Storage.unsubscribe();
    }

    rootInstance?.$emit(message.action, message);
});

export default {
    created() {
        rootInstance ??= this.$root;
    },
    methods: {
        sendMessage,
        sendMessageModule,

        openDebugPage() {
            this.sendMessage('open-debug-page');
        },
        openManageGroups() {
            this.sendMessage('open-manage-groups');
            this.closeWindow?.();
        },
        openOptionsPage(section) {
            this.sendMessage('open-options-page', {section});
            this.closeWindow?.();
        },
    },
};
