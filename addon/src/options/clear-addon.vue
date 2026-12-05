<script>
import popup from '../components/popup.vue';

import Lang from '/js/lang.js';

// on both options pages (docs/DESIGN-SETTINGS.md §8)
export default {
    data() {
        return {
            showConfirmPopup: false,
            showLoadingMessage: false,
        };
    },
    components: {
        popup: popup,
    },
    methods: {
        lang: Lang,

        clearAddon() {
            this.showConfirmPopup = false;
            this.showLoadingMessage = true;
            this.sendMessageModule('BG.clearAddon');
        },
    },
}
</script>

<template>
<div>
    <label class="label" v-text="lang('deleteAllAddonDataAndSettings')"></label>
    <div class="field has-text-weight-bold has-text-danger white-space-pre-line" v-html="lang('eraseAddonSettingsWarningTitle')"></div>
    <div class="field is-grouped is-align-items-center">
        <div class="control">
            <button @click="showConfirmPopup = true" class="button is-danger">
                <span class="icon">
                    <figure class="image is-16x16">
                        <img src="/icons/close.svg" data-theme="light" />
                    </figure>
                </span>
                <span v-text="lang('clear')"></span>
            </button>
        </div>
    </div>

    <popup v-if="showConfirmPopup"
        :title="lang('deleteAllAddonDataAndSettings')"
        @clear="clearAddon"
        @close-popup="showConfirmPopup = false"
        :buttons="
            [{
                event: 'clear',
                lang: 'ok',
                classList: 'is-danger',
            }, {
                event: 'close-popup',
                lang: 'cancel',
                focused: true,
            }]
        ">
        <span v-text="lang('warningAllDataWillRemove')"></span>
    </popup>

    <popup v-if="showLoadingMessage" :buttons="
            [{
                event: 'null',
                lang: 'ok',
                classList: 'is-success',
            }]
        ">
        <span v-text="lang('loading')"></span>
    </popup>
</div>
</template>
