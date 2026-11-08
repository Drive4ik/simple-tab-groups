# Tasks

## 1. The shared methods and the popup

- [x] 1.1 In [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js) add two methods:
  `toggleTabSelection(tab)`, the body of the Ctrl/Cmd block, and `selectTabRange(tabs, tab)`: the
  ids through `Tabs.extractId`, a check at the top that `tab` is in `tabs`, otherwise throw; the
  anchor is the last selected tab of the list, without an anchor add the clicked tab, otherwise
  append to `multipleTabIds` every tab not yet selected from the anchor to the clicked tab. In
  [Popup.vue](/addon/src/popup/Popup.vue) the branches `ctrlKey`/`metaKey` and `shiftKey` call the
  methods, the range with its own list; the blocks and the outer branch "nothing selected" are
  removed. There too the computed property `filteredNonArchiveGroups`, the search results without
  the archived groups; the range list of the search section and `selectFirstItemOnSearch` take it.
  Check in the browser: the popup, a Ctrl-click selects a tab, a second Ctrl-click deselects it; a
  Ctrl-click on a tab and a Shift-click below, every tab between them is selected; a Shift-click
  without a selection selects one tab; the anchor of a range upward: Ctrl on tab 5, Shift on 2,
  deselect 3 by Ctrl, Shift on 4, tabs 2 to 5 are selected; in the search section the range runs
  across groups, and with archived groups shown it does not select their tabs, and a move of the
  selection runs without an error; the tabs without a group are selected by Ctrl and by a range
  too.

## 2. The manager

- [x] 2.1 In [Manage.vue](/addon/src/manage/Manage.vue) the branches `ctrlKey`/`metaKey` and
  `shiftKey` call `toggleTabSelection` and `selectTabRange` with their own list, the blocks and the
  outer branch are removed. Check in the browser: the manager, a Ctrl-click selects and deselects;
  with a search query a Shift-click selects only the shown tabs between the anchor and the clicked
  tab; a Shift-click on a tab of another group adds only that tab; the tabs without a group are
  selected by Ctrl and by a range.

## 3. The anchor

- [x] 3.1 In [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js) the field
  `tabSelectionAnchorId: null`. `toggleTabSelection` writes the id of the added tab into the
  anchor, and leaves the anchor alone on a deselection. `selectTabRange` picks the anchor so: the
  stored id, when it is in the list and selected; otherwise the active tab of the list, with
  several active ones the tab whose `windowId` equals `currentWindow.id`; otherwise add the
  clicked tab, make it the anchor and return. With an anchor append to `multipleTabIds` the tabs
  not yet selected from the lower index to the higher one, and do not change the anchor. The new
  method `clearTabSelection()`: `multipleTabIds = []` and `tabSelectionAnchorId = null`; all seven
  clearings go through it: [Popup.vue](/addon/src/popup/Popup.vue) three times, one in the
  template, [Manage.vue](/addon/src/manage/Manage.vue) twice, one in the template,
  [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js) twice. Check in the browser, by
  the spec scenarios: "Deselected anchor in a list without an active tab", "A range does not move
  the anchor", "Deselected anchor yields to the active tab", "The first Shift-click in a loaded
  group starts from the active tab", "Shift-click after the selection was cleared"; in the popup
  and in the manager a click past the tabs clears the selection, and so does a move of the
  selection.

## 4. The check against the spec

- [x] 4.1 Walk through the scenarios of the spec `tab-selection` in the popup and in the manager,
  the anchor scenarios with tab numbers included. Check: every scenario gives its THEN.
  [TODO.md](/TODO.md): remove entry 13 after the developer's confirmation.
