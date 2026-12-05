import {isAddonReady} from '/js/wait-background.js';
import '/js/lang.js?translate-page';
import Vue from 'vue';
import * as Constants from '/js/constants.js';
import Logger from '/js/logger.js';
import globalMixin from '/js/mixins/global.mixin.js';
import Options from './Options.vue';
import OptionsLocked from './options-locked.vue';

window.logger = new Logger(Constants.PAGES.current);

Vue.config.errorHandler = (error, vm, info) => window.logger.handleError(error, info);
Vue.mixin(globalMixin);

// the settings in a working add-on only (docs/DESIGN-SETTINGS.md §8)
new Vue({
    el: '#stg-options',
    render: h => h(isAddonReady ? Options : OptionsLocked),
});
