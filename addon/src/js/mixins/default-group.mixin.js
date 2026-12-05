
import * as Groups from '/js/groups.js';
import * as Settings from '/js/settings.js';

export default {
    data() {
        return {
            openEditDefaultGroup: false,
        };
    },
    methods: {
        openDefaultGroup() {
            ({defaultGroup: this.defaultGroup} = Groups.getDefaults());

            this.openEditDefaultGroup = true;
        },

        saveDefaultGroup(changes) {
            this.openEditDefaultGroup = false;
            Settings.save({defaultGroupProps: changes});
        },
    },
}
