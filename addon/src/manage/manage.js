import '/js/wait-background.js';
import '/js/lang.js?translate-page';
import Vue from 'vue';
import * as Constants from '/js/constants.js';
import Logger from '/js/logger.js';
import globalMixin from '/js/mixins/global.mixin.js';
import Manage from './Manage.vue';

window.logger = new Logger(Constants.PAGES.current);

Vue.config.errorHandler = (error, vm, info) => window.logger.handleError(error, info);
Vue.mixin(globalMixin);

new Vue({
    el: '#stg-manage',
    render: h => h(Manage),
});
