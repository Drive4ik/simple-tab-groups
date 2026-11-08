# Proposal

## Why

The selection of a range of tabs by Shift was written twice, almost word for word:
[clickOnTab](/addon/src/popup/Popup.vue) in [Popup.vue](/addon/src/popup/Popup.vue) and
[clickOnTab](/addon/src/manage/Manage.vue) in [Manage.vue](/addon/src/manage/Manage.vue). Only
the list of tabs the range runs over differed. Next to it the toggle of one tab by Ctrl/Cmd was
repeated the same way. Two copies of one logic drift apart under edits and read badly
([CLAUDE.md](/CLAUDE.md), "No duplicated code or logic"). Entry 13 of [TODO.md](/TODO.md).

## What Changes

- The Shift range block and the Ctrl/Cmd toggle block move into two methods of the mixin
  [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js), next to
  [multipleTabIds](/addon/src/js/mixins/tab-groups.mixin.js).
- The popup and the manager call these methods; each passes its own list for the range.
- The outer branch "nothing selected, add the clicked tab" goes away: the method gives the same
  result itself, without an anchor it adds the clicked tab.
- The range list in the search section of the popup no longer includes the tabs of archived
  groups: they can be neither clicked nor selected, they have no place in a range (finding 1).
- The anchor rule, after Firefox: the anchor is the last tab added by a Ctrl-click, while it
  stays selected. Deselecting does not move the anchor, but a deselected anchor stops being one.
  No anchor in the list of the clicked tab: the active tab of the list serves as the anchor (in
  the search the active tab of the current window), and without one a Shift-click selects only
  the clicked tab and makes it the anchor. A Shift-click adds the range from the anchor to the
  clicked tab, both ends included, and does not move the anchor. The anchor is kept apart from
  the list of selected tabs and is cleared together with the selection (findings 2 and 3).
- Two things change for the user: the anchor rule and the archived tabs in a search range.
  Everything else stays as it is, and that is written in the spec `tab-selection`.

Out of scope:

- A plain click and Enter on a tab, that is opening the tab, do not change.

## Capabilities

### New Capabilities

- `tab-selection`: selecting several tabs in the popup, the sidebar and the manager with Ctrl
  and Shift, to act on them at once (move, close, discard, reload). This change describes the
  Ctrl/Cmd toggle and the Shift range.

### Modified Capabilities

None.

## Impact

- [tab-groups.mixin.js](/addon/src/js/mixins/tab-groups.mixin.js): three new methods and the
  anchor field.
- [Popup.vue](/addon/src/popup/Popup.vue), [Manage.vue](/addon/src/manage/Manage.vue):
  `clickOnTab` calls the methods and drops its own blocks; the seven places that clear the
  selection, the templates included, go through `clearTabSelection()`.
- `docs/DESIGN-*.md` do not describe the selection of tabs, no edits in the docs.
- [TODO.md](/TODO.md): entry 13 is removed after the developer's confirmation.

## Findings

- [x] A Shift range in the search section of the popup puts the tabs of archived groups into the
  selection: the list comes from all of [filteredGroups](/addon/src/popup/Popup.vue), and with
  the option "show archived groups" on, it holds the archived groups too, whose tabs cannot be
  clicked. Cure: leave the tabs of archived groups out of the range list. Take it into this
  change?
  → taken: What Changes, the spec `The list a range runs over`, task 1.1.
- [x] After a range upward the ids land in `multipleTabIds` in reverse order (4, 3, 2, 5), after
  a range downward in direct order (2, 3, 4, 5). While the anchor stays, no difference shows. But
  when the anchor is deselected by Ctrl, the next anchor after a range upward is the upper tab,
  after a range downward the lower one. Intent or accident? The spec does not pin this case.
  The developer: an accident, and a bad one; the tabs would be moved back to front, which is
  ugly and breaks the user's order of tabs. Must be fixed.
  → taken: the anchor rule after Firefox, What Changes, the spec `The anchor of a range`, task
  3.1. The order of the ids does not affect a move: [move](/addon/src/js/tabs.js) reads the tabs
  with `sortByIndex: true`; the fix is about the anchor only.
- [x] Deselecting by Ctrl does not move the anchor: the anchor is taken from the selected tabs,
  so after a deselection the range runs from the last remaining selected tab and brings the
  deselected tabs back. Found while checking group 2.
  → taken: the anchor rule after Firefox (`Tabbrowser.sys.mjs`, `lastMultiSelectedTab`, revision
  ac7b5e4b), What Changes, the spec `The anchor of a range`, task 3.1.
