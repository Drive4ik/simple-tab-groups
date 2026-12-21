# Design

## Context

The motivation is in `proposal.md`, the section Why. What shapes the decisions:

- The data names a container by its id in three places: the keys of a group (`newTabContainer`, `catchTabContainers`,
  `excludeContainersForReOpen`), the tabs of a group and the default group, which has the same keys.
- The browser leaves a tab open in a container that was removed, under its former id, and after a restart too
  (`BEHAVIOR-CREATE-TABS.md` §60 and §72). It refuses to create a tab in such a container.
- The groups are changed by their module alone, through its queue (`DESIGN-QUEUES.md`). The settings have no queue:
  the default group is read right before its write (`DESIGN-SETTINGS.md` §6).
- The start of the add-on first puts the data in order, then begins to hear the browser.

## Goals / Non-Goals

**Goals:**

- Neither the storage, nor a backup, nor the cloud names a container that is gone.
- A tab of the user is not lost for its container.
- A tab that was saved and opened later lands where a tab opened at once does.
- A subscriber of an event about the containers knows what changed.

**Non-Goals:**

- To touch an open tab of a removed container: what becomes of it is decided by the settings of the group at a move
  and at a request.
- To check the descriptions of the containers in a backup (`BUGS.md` No. 66, 86) and foreign ids of containers
  (No. 80).
- The entries of the migration: they are frozen and do not use the common pass over the containers.
- To tell apart in a sync two containers of a device with the same name, color and icon: to the sync they are one
  container (a finding of `proposal.md`).

## Decisions

1. **One place knows where a group names a container.**
   [Groups.replaceContainerIds](/addon/src/js/groups.js#L1148) walks the keys and the tabs of one group or the keys
   of the default group and asks the caller which id to hold instead of each. The answer `null` means "no
   container": a key of the group becomes [DEFAULT_NEW_TAB_CONTAINER](/addon/src/js/groups.js#L31), the id leaves a
   list, the key of a tab is deleted. The tabs go after the keys of the group: the keys decide the container of a
   tab.

   The data as a whole is known to [addon-data.js](/addon/src/js/addon-data.js):
   [replaceContainerIds](/addon/src/js/addon-data.js#L31), [getContainerIds](/addon/src/js/addon-data.js#L41),
   [mapDefaultContainer](/addon/src/js/addon-data.js#L53) go over the groups and the default group through the
   groups module. `containers.js` knows the containers of the browser and nothing of the data:
   `Containers.getToExport` and `Containers.mapDefaultContainer` leave it.

   So every pass — what goes to a backup and to the cloud, the common names of a sync and the way back, the new ids
   of a restore, the cleaning — goes one way, and a new place added to `Groups.replaceContainerIds` is got by all of
   them. Before, the cleaning, the export, the default container, the sync and the restore each had a walk of its
   own, and not every one of them saw the tabs.

2. **The cleaning is three functions, each with its own subject.**
   - [Groups.replaceGoneContainers](/addon/src/js/groups.js#L1186) — one group. It changes the object it was handed
     and tells whether it changed it. It is called by the code that saves or opens a group that does not come clean
     from the storage: the archiving ([archiveToggle](/addon/src/js/groups.js#L1035)), the removal with the undo
     ([addUndoRemove](/addon/src/js/groups.js#L695)), the undo of a removal
     ([restore](/addon/src/js/groups.js#L733)), [AddonData.load](/addon/src/js/addon-data.js#L14),
     [restoreBackup](/addon/src/background.js#L1251).
   - [Groups.replaceGoneContainersInDefaultGroup](/addon/src/js/groups.js#L1205) — the value of the default group
     setting. A key that became the same as a clean group has it leaves the value: the setting holds only the
     differences.
   - [Groups.replaceGoneContainersInStorage](/addon/src/js/groups.js#L1223) — what the add-on stores. It alone
     saves, in its turn of the queue of the groups, and gives the groups as it left them. After the write — the
     events about the changed groups, for an archived one the event of its tabs as well, and the redraw of the
     button and the menus.

   A tab is not removed: another add-on may have removed the container, it may be gone for years, as in an archive
   of an old version, and if the list of the containers could not be read, every archive would lose its tabs for
   good.

3. **The container of a tab is decided by the settings of the group, by one rule.**
   The rule "which container a tab of a group lives in" is [Tabs.getNewTabContainer](/addon/src/js/tabs.js#L2064).
   A tab of a removed container is to it a tab of another container; an exclusion from the reopening that names the
   removed container does not hold. A tab that is saved or created cannot stay in a container that is not there:
   [Tabs.getContainerToOpenIn](/addon/src/js/tabs.js#L2084) puts a temporary one in its place. Both the cleaning and
   [Tabs.create](/addon/src/js/tabs.js#L563) ask it, so a saved tab and a tab opened at once land in one place. In
   the data a temporary container is `TEMPORARY_CONTAINER`, the container itself is created when the tab opens.

   The alternative is a tab without a container. Declined: a tab that lived in a container would end up with the
   cookies of the ordinary profile.

4. **A read before the cleaning gives what the cleaning will leave.**
   A group names a removed container until the cleaning has run, a tab of a closed window may wait for a window for
   long, and an open tab names it for as long as it lives. A reader names a fallback container:
   [Containers.get](/addon/src/js/containers.js#L270) gives it when the browser has not the one asked for. The
   fallback repeats the rule of the cleaning: for the container of a group it is "no container", for a tab — a
   temporary one, after the settings of the group. So the title of a group
   ([getTitle](/addon/src/js/groups.js#L1424)), the group for a plugin
   ([mapForExternalExtension](/addon/src/js/groups.js#L1106)) and the container of a new tab are the same before the
   cleaning and after it. Without a fallback `Containers.get` gives nothing for such an id: a backup and a sync need
   the container as it is.

5. **The storage is cleaned when a container is removed and once at the start.**
   The groups module subscribes not in the body of the module but in
   [Groups.addListeners](/addon/src/js/groups.js#L315), which the background calls together with the other listeners
   ([addEvents](/addon/src/background.js#L393)). Right before them the start calls the cleaning of the storage itself
   ([background.js:1629](/addon/src/background.js#L1629)): for the containers removed while the add-on was off or
   starting. No listener of the background hears that write. Before it the start reads the groups as they are: the
   readers of decision 4 give what the cleaning will leave. The decision about the blocking request handler is taken
   by the groups as the cleaning left them.

6. **The events of the containers are the events of one channel.**
   The background hears the browser and raises them, every context hears them, the background too:
   `added {container}`, `updated {cookieStoreId, changeInfo}`, `removed {cookieStoreId}`,
   `updated.temporary {temporary}`; after each — `changed {containers}` and `changed:keys {keys}`
   ([send](/addon/src/js/containers.js#L59), [sendChanged](/addon/src/js/containers.js#L67)). Ahead of an event the
   background sends the other contexts the containers themselves, the temporary ones too, by the message `synced` of
   the same channel ([sendSynced](/addon/src/js/containers.js#L49)): by the call of a handler `Containers.get` and
   `Containers.query` of its context give the new state.

   A temporary container of the browser comes and goes without an event: the subscribers need the list of the
   ordinary ones. A container renamed into a temporary one is `removed`, back — `added`. A temporary one whose color
   or icon was changed by hand gives `changed` alone: a page draws its tabs anew.

   On `updated` with a new name and on `updated.temporary` the groups module draws anew the button and the menus of
   the groups of that container ([redrawGroupsOfContainer](/addon/src/js/groups.js#L1256)).

7. **A restore creates the containers by what the restored data names.**
   [restoreBackup](/addon/src/background.js#L1251) takes the ids from the restored groups and the restored default
   group (`AddonData.getContainerIds`), for each one the backup describes finds the same container of the profile or
   creates it ([Containers.findExistOrCreateSimilar](/addon/src/js/containers.js#L230)) and replaces the ids in every
   place at once (`AddonData.replaceContainerIds`). After that the restored groups go through the cleaning: a
   container the backup does not describe leaves by decisions 2 and 3. The restore dialog hands over `containers`
   with the general settings too: the default group comes with them.

8. **The sync gives the temporary containers one name before the merge.**
   Right after the read of the local data every temporary container is replaced by `TEMPORARY_CONTAINER`
   ([sync](/addon/src/js/sync/cloud/cloud.js#L129)): the merge and the map of the containers see no temporary ones
   any more, and the map is built over the ordinary containers.

9. **The tests.** The promises of the requirements of the specs stand on tests with the names of the scenarios; the
   rest is tests without a scenario in the same files. Which scenarios are in which block is told by the tasks 2.1,
   3.1, 4.1, 5.1 and 6.1.

10. **The common id of a container for the time of the merge is a label, not the name.**
    So that the merge sees one and the same container alike on the two sides, the sync replaces the ids of the
    containers by common ones for its time and gives each side its ids back after the merge
    ([mapContainers](/addon/src/js/sync/cloud/cloud.js#L1190),
    [syncContainers](/addon/src/js/sync/cloud/cloud.js#L1144)). The common id was the string "name + color + icon".
    It lay in `cookieStoreId` and went out of the cloud module into code that reads the value as an id:
    [prepareForSaveTab](/addon/src/js/tabs.js#L2008) asks `Containers.isDefault`, and a name with the word `default`
    read as "no container".

    Now the common id is a label `mapped-container-N`: one for the containers of both sides with one string. The
    string stays the key of a map inside `mapContainers` and does not get out. The format of the gist is as before:
    the gist holds, as it did, `cloud-container-N`.

    The alternatives:
    - an exact comparison in `Containers.isDefault` — declined: the substring stands on purpose, and the text of the
      user would stay in the field of an id;
    - the local ids as the common ones, without a third namespace — declined: the twins (below) would become a
      difference to the merge that is not there now.

    Two containers of a device with one string get one label, and the way back picks one of them. It is a recorded
    limit, not a defect: [DESIGN-CLOUD-UPLOAD.md](/docs/DESIGN-CLOUD-UPLOAD.md) §5.

11. **The maps of the containers of the sync live in its context.**
    [syncContext](/addon/src/js/sync/cloud/cloud.js#L222) already carries through `syncData` what lives for one
    sync. It has three keys: `localContainers` — the snapshot of the ordinary containers of the browser, taken in
    `mapContainers`, where the local data gets the common ids; `localContainersMap` and `cloudContainersMap` — the
    maps "id → common id" of the two sides, empty from the birth of the context. `syncContainers` builds the reverse
    maps out of them, as before.

    The key `containers` that `AddonData.load` puts is taken off the local data at the read
    ([cloud.js:240](/addon/src/js/sync/cloud/cloud.js#L240)) and goes into the first gist only: it is the description
    of the containers the data names, not of every container of the browser. So the local data carries no key that
    has no place in the storage, and there is nothing to delete at the end.

    The snapshot is not taken when the context is created: it is created before the turn of the queue of the groups,
    and a container created and given to a group while the sync waited for the turn would be in the data and not in
    the snapshot.

    The alternatives: a `Symbol` key, a non-enumerable property or a `Proxy` on the data — declined: the key would
    stay on the object of the data, only hidden. One common map "common id → local id and description" — declined:
    a record would hold now the local description, now that of the cloud, and an edit of one side would change the
    behavior of the other (the developer). The descriptions from `Containers.get` in place of the snapshot —
    declined: the memory of the module is changed by events during a sync (the developer).

12. **The color of the temporary container is a name the browser knows.**
    The pages of the add-on color the icon of a container by the class `identity-color-<color>` of the styles of the
    browser. There is no class `identity-color-toolbar` there, starting with Firefox 153, the minimum version of the
    add-on; `gray` gives the icon the color of the text. `Containers.TEMPORARY` holds `gray`
    ([containers.js:91](/addon/src/js/containers.js#L91)): the icon of the item "temporary container" at a group
    looks the same as the icon of a tab in a real temporary container, which the browser gives with `gray` anyway.
    In a menu of the browser the icon goes by the address of the picture, and the browser gives it its color: there
    was no mistake there.

    The alternative is a class of its own or a fallback value in the styles of the add-on. Declined: it would cure
    the consequence, and the constant would stay with a name the browser has not.

## Risks / Trade-offs

- [A container was removed between the cleaning of the start and the subscription] → it waits for the next removal
  or the next start; the readers of decision 4 give the right answer until then.
- [The cleaning is called from many places] → it is cheap: one pass over the keys and the saved tabs, without calls
  of the browser.
- [`Containers.onChanged` is removed] → the add-on has three subscribers, all moved; the plugins do not use this
  module.
- [A tab in a temporary container loses the cookies of the one that is gone] → the browser removed the cookies
  together with the container, there is nothing to bring them back with.
- [Two containers with the same name, color and icon: after a sync a place of the data may name the other of them,
  with its cookies] → accepted: the user does not tell such containers apart, it is enough to change one thing in
  one of them.
- [A gist damaged before the fix of the label holds a tab without a container] → it heals itself when the next sync
  trusts the local data; if a foreign edit comes first, the tab is created anew without a container once, as before
  the fix.
- [With the setting of the browser `browser.nova.enabled` the color `gray` is a shade of gray, not the color of the
  text] → all the colors of the containers and the real temporary containers change the same way; not checked in a
  browser with this setting.
