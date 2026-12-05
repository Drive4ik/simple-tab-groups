<script>
import clearAddon from './clear-addon.vue';

import Lang from '/js/lang.js';

// the options page of an add-on that is not working (docs/DESIGN-SETTINGS.md §8)
export default {
    name: 'options-locked',
    components: {
        'clear-addon': clearAddon,
    },
    methods: {
        lang: Lang,
    },
}
</script>

<template>
<div id="stg-options" class="container is-max-desktop mt-3 mb-6">
    <div class="field">
        <button class="button is-warning is-soft" @click="openDebugPage" v-text="lang('helpPageStgDebugTitle')"></button>
    </div>

    <hr/>

    <clear-addon></clear-addon>
</div>
</template>
