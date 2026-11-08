# Design

## Context

The motivation is in `proposal.md`, section Why.

How it was built before the change:

- `multipleTabIds` lives in the mixin [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js)
  ([multipleTabIds](/addon/src/js/mixins/tab-groups.mixin.js)); it is read by
  [getTabIdsForMove](/addon/src/js/mixins/tab-groups.mixin.js), from where the ids go to
  [move](/addon/src/js/tabs.js), [remove](/addon/src/js/tabs.js), [discard](/addon/src/js/tabs.js)
  and [reload](/addon/src/js/tabs.js) of the module [tabs.js](/addon/src/js/tabs.js).
- The Ctrl/Cmd block in [clickOnTab](/addon/src/popup/Popup.vue) of the popup and
  [clickOnTab](/addon/src/manage/Manage.vue) of the manager is the same: the id of the clicked
  tab is added to `multipleTabIds` or removed from it.
- The Shift block of both pages is the same too: find the anchor (`findLast` over
  `multipleTabIds` among the ids of the list), with an anchor add the tabs between it and the
  clicked one, otherwise add the clicked tab. Outside it stands the branch "`multipleTabIds` is
  empty, add the clicked tab". It is redundant: with an empty selection `findLast` gives
  `undefined`, `indexOf` gives `-1`, and the inner branch adds the clicked tab itself.
- The anchor has no field of its own, it is computed from `multipleTabIds`. So deselecting the
  anchor moves it to the last remaining selected tab, and the next range brings the deselected
  tabs back.
- The clearing of the selection is written seven times as `multipleTabIds = []`:
  [Popup.vue](/addon/src/popup/Popup.vue) three times, one of them in the template,
  [Manage.vue](/addon/src/manage/Manage.vue) twice, one of them in the template,
  [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js) twice.
- The list for the range differs per page. [Popup.vue](/addon/src/popup/Popup.vue): in the search
  section `filteredGroups.flatMap(group => group.filteredTabs)`
  ([filteredGroups](/addon/src/popup/Popup.vue)), otherwise `group.tabs` or `unSyncTabs`.
  [Manage.vue](/addon/src/manage/Manage.vue): `group.filteredTabs`
  ([filteredGroups](/addon/src/manage/Manage.vue)) or
  [filteredUnSyncTabs](/addon/src/manage/Manage.vue).
- With the option `showArchivedGroups` on, `filteredGroups` of the popup holds the archived groups
  too ([filteredGroups](/addon/src/popup/Popup.vue)), and their tabs are rendered without click
  handlers. The filter `filteredGroups.filter(group => !group.isArchive)` already exists in
  [selectFirstItemOnSearch](/addon/src/popup/Popup.vue).
- The order of the ids in `multipleTabIds` does not affect a move: `Tabs.move` reads the tabs
  with `sortByIndex: true`.
- The tab objects of the lists carry `active` and `windowId` (`defaultAvailableTabKeys` of the
  mixin), and `currentWindow` of the mixin is the window of the page. Only a loaded group has an
  active tab, one per window.
- The change touches no fact of the browser. `docs/DESIGN-*.md` do not describe the selection of
  tabs, no edits in the docs. Queues, `params` keys and events are not touched.

The model: the selection of tabs in Firefox itself, `browser/components/tabbrowser/Tabbrowser.sys.mjs`
and `browser/components/tabbrowser/content/tab.mjs`, revision
[ac7b5e4b](https://github.com/mozilla-firefox/firefox/blob/ac7b5e4bc10b65142541a54b0ef23462647f7da1/browser/components/tabbrowser/Tabbrowser.sys.mjs):

- `lastMultiSelectedTab`: the stored tab while it is selected and alive, otherwise the active
  tab.
- A Ctrl-click on an unselected tab adds it and writes the anchor; on a selected tab it removes
  the selection and leaves the anchor alone. Clearing the selection nulls the anchor.
- A Shift-click takes `addRangeToMultiSelectedTabs(anchor, clicked)`: both ends included, visible
  tabs only, in ascending index order. A range does not write the anchor.
- What is not taken: Shift without Ctrl replaces the selection and makes the anchor the active
  tab, and the active tab is always part of the selection.

## Goals / Non-Goals

**Goals:**

- One copy of the Ctrl/Cmd logic and one copy of the range logic, in the mixin next to
  `multipleTabIds`.
- Each page passes its own list and knows nothing else about the selection.
- The anchor by the rule of Firefox, with one difference for lists without an active tab.

**Non-Goals:**

- Do not change a plain click and Enter on a tab (`proposal.md`, Out of scope).
- Shift does not replace the selection and does not change the active tab: a selection in STG is
  gathered across several groups for a move, and a change of the active tab is a change of the
  group for us.
- The active tab does not join the selection by itself: a move of the selection would take the
  current tab away.

## Decisions

1. **Two methods and the anchor field in [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js).**
   The field `tabSelectionAnchorId`, `null` without an anchor. `toggleTabSelection(tab)` for
   Ctrl/Cmd: adds the tab to `multipleTabIds` and writes its id into the anchor, or removes the
   tab and leaves the anchor alone. `selectTabRange(tabs, tab)` for Shift: takes the list of tab
   objects and the clicked tab, extracts the ids itself ([extractId](/addon/src/js/tabs.js)).
   The anchor is picked so: the stored id, when it is in the list and selected; otherwise the
   active tab of the list, with several active ones the tab whose `windowId` equals
   `currentWindow.id`; otherwise there is no anchor, the clicked tab is added to the selection,
   becomes the anchor, and the method returns. With an anchor the method appends to
   `multipleTabIds` every tab not yet selected from the lower index to the higher one, both ends
   included, and does not change the anchor. The names name the action. Alternatives: pass ids
   instead of objects, then every call grows its own `map(Tabs.extractId)`; one method for both
   modifiers (`selectTabsByClick(event, tab, tabs)`), then the page computes the list on every
   click, and what a plain click does is decided by the page anyway.
2. **The outer branch "nothing selected" is removed** on both pages: the method gives the same
   result. The spec scenario "Nothing selected, the clicked tab becomes the anchor" pins it.
3. **The argument check at the top of `selectTabRange`.** The clicked tab must be in the list:
   otherwise `indexOf` gives `-1`, and the range would start at `tabIds[-1]`, that is quietly put
   `undefined` into `multipleTabIds`. The method throws ([CLAUDE.md](/CLAUDE.md), "A developer's
   mistake breaks loudly": an item and the list it must belong to). Today every call passes the
   list the tab was rendered from, so the check costs one `indexOf` that is made anyway.
4. **The lists stay on the pages.** The popup decides by its section, the manager by the search
   filter; the methods know nothing of sections and filters.
5. **The computed property `filteredNonArchiveGroups` in [Popup.vue](/addon/src/popup/Popup.vue):**
   the search results without the archived groups. The range list of the search section and
   `selectFirstItemOnSearch` take it, so the filter is not repeated. The name is open.
6. **`clearTabSelection()` in the mixin:** `multipleTabIds = []` and `tabSelectionAnchorId = null`.
   The seven clearing places go through it, in the templates `@click="clearTabSelection()"`;
   `getTabIdsForMove` and `loadGroups` call it themselves. Otherwise an anchor would outlive the
   selection cleared by a reset.

## Risks / Trade-offs

- [An exception in the click handler on a foreign list] → shows at the first click during
  development; the calls pass the rendered lists.
- [One anchor for every list, where Firefox has one per window] → an anchor not from the list of
  the clicked tab is ignored, and the fallback rule works: the active tab of the list or the
  clicked tab.
- [The anchor tab is closed or has left the list] → its id is not in the list, the same fallback
  rule.
- [The first Shift in a loaded group now starts from the active tab, before it selected one tab]
  → this is the behavior of Firefox, the user knows it from the tabs of the browser; the spec has
  a scenario for it.
- [Two copies of the blocks exist until the second page is moved over] → the change goes in two
  steps, each checked in the browser on its own.
