# tab-selection Specification

## Purpose

Selecting several tabs in the popup, the sidebar and the manager with Ctrl and Shift, to act on
them at once: move them to a group, close, discard from memory, reload.

### Terms

| Term | Meaning |
| - | - |
| selected, selection | a tab clicked with Ctrl (Cmd on macOS), or a tab taken into a Shift range; the selected tabs are highlighted in the list and go into an action all together |
| list | the tabs shown together with the clicked tab, in the order shown; what the list is on each page is in the requirement The list a range runs over |
| anchor | the tab a Shift range is counted from: the last tab added by a Ctrl-click while it stays selected, otherwise the active tab of the list, otherwise there is no anchor; the details are in the requirement The anchor of a range |

## Requirements

### Requirement: Ctrl-click toggles the selection of a tab

A click with Ctrl (Cmd on macOS) on an unselected tab SHALL add it to the selection, on a
selected tab remove it from the selection. The other selected tabs do not change.

#### Scenario: Ctrl-click selects a tab

- **WHEN** in the popup, in the tab list of an unloaded group, tab 2 is selected by Ctrl, and
  the user Ctrl-clicks the unselected tab 5
- **THEN** tabs 2 and 5 are selected

#### Scenario: Ctrl-click deselects a tab

- **WHEN** in the popup, in the tab list of an unloaded group, tabs 2 and 5 are selected by
  Ctrl, and the user Ctrl-clicks tab 5
- **THEN** only tab 2 is selected

### Requirement: Shift-click selects the range up to the anchor

A click with Shift on a tab SHALL add to the selection every tab of the list between the anchor
and the clicked tab, both included. The tabs already selected stay selected; no tab loses its
selection.

#### Scenario: Range downward

- **WHEN** in the popup, in the tab list of an unloaded group, tab 2 is selected by Ctrl, and
  the user Shift-clicks tab 5
- **THEN** tabs 2 to 5 are selected

#### Scenario: Range upward

- **WHEN** in the popup, in the tab list of an unloaded group, tab 5 is selected by Ctrl, and
  the user Shift-clicks tab 2
- **THEN** tabs 2 to 5 are selected

#### Scenario: Selected tabs inside and outside the range stay selected

- **WHEN** in the popup, in the tab list of an unloaded group, the user:
  - Ctrl-clicks tabs 1, 3 and 4
  - Shift-clicks tab 7
- **THEN** tabs 1, 3, 4, 5, 6 and 7 are selected

#### Scenario: Shift-click on the anchor itself

- **WHEN** in the popup, in the tab list of an unloaded group, tab 2 is selected by Ctrl, and
  the user Shift-clicks tab 2
- **THEN** only tab 2 is selected

### Requirement: Shift-click without an anchor selects the clicked tab

When the list of the clicked tab has no anchor, that is neither a tab added by a Ctrl-click and
still selected nor an active tab, a click with Shift SHALL add only the clicked tab to the
selection, and it becomes the anchor.

#### Scenario: Nothing selected, the clicked tab becomes the anchor

- **WHEN** in the popup, in the tab list of an unloaded group, nothing is selected, and the user:
  - Shift-clicks tab 3
  - Shift-clicks tab 5
- **THEN** tabs 3, 4 and 5 are selected: the first Shift selected only tab 3 and made it the
  anchor

#### Scenario: Selection only in another list

- **WHEN** in the manager a tab of group A is selected by Ctrl, and the user Shift-clicks a tab
  of the unloaded group B, where no tab is selected
- **THEN** only the clicked tab of group B is added to the selection, the selection in group A
  stays

#### Scenario: Deselected anchor in a list without an active tab

- **WHEN** in the popup, in the tab list of an unloaded group, nothing is selected, and the user:
  - Shift-clicks tab 2
  - Shift-clicks tab 10
  - Ctrl-clicks tabs 9, 5, 3 and 2, deselecting them
  - Shift-clicks tab 1
- **THEN** tabs 1, 4, 6, 7, 8 and 10 are selected: after tab 2 was deselected there is no anchor,
  an unloaded group has no active tab either, and Shift selects only tab 1

### Requirement: The anchor of a range

The anchor SHALL be the last tab added to the selection by a Ctrl-click, while it stays selected.
Otherwise the anchor is the active tab of the list, in the search section the active tab of the
current window. A Shift range does not move the anchor, nor does deselecting other tabs.

#### Scenario: Anchor is the tab added last by Ctrl

- **WHEN** in the popup, in the tab list of an unloaded group, the user:
  - Ctrl-clicks tab 2
  - Ctrl-clicks tab 6
  - Shift-clicks tab 4
- **THEN** tabs 2, 4, 5 and 6 are selected: the range runs from tab 6, added last, to tab 4

#### Scenario: A range does not move the anchor

- **WHEN** in the popup, in the tab list of an unloaded group, the user:
  - Ctrl-clicks tab 2
  - Shift-clicks tab 5
  - Ctrl-clicks tab 4, deselecting it
  - Shift-clicks tab 3
- **THEN** tabs 2, 3 and 5 are selected: the range runs from the anchor 2 to tab 3, and tab 4
  does not become selected

#### Scenario: Deselected anchor yields to the active tab

- **WHEN** in the popup, in the tab list of a loaded group whose active tab is 6, nothing is
  selected, and the user:
  - Ctrl-clicks tab 2
  - Shift-clicks tab 4
  - Ctrl-clicks tab 2, deselecting it
  - Shift-clicks tab 8
- **THEN** tabs 3, 4, 6, 7 and 8 are selected: after tab 2 was deselected the anchor became the
  active tab 6, tabs 2 and 5 are not selected

#### Scenario: The first Shift-click in a loaded group starts from the active tab

- **WHEN** in the popup, in the tab list of a loaded group whose active tab is 6, nothing is
  selected, and the user Shift-clicks tab 3
- **THEN** tabs 3 to 6 are selected

### Requirement: Clearing the selection clears the anchor

Clearing the selection, that is a click past the tabs, an action on the selected tabs or a reload
of the group list, SHALL clear the anchor too.

#### Scenario: Shift-click after the selection was cleared

- **WHEN** in the popup, in the tab list of an unloaded group, the user:
  - Ctrl-clicks tabs 2 and 3
  - clicks an empty place of the popup, the selection is cleared
  - Shift-clicks tab 7
- **THEN** only tab 7 is selected

### Requirement: The list a range runs over

The range SHALL run over the list the clicked tab is shown in, in the order shown. In the popup
that is the tabs of its group or the tabs without a group, and in the search section all the
search results in a row, across the borders of the groups, except the tabs of archived groups. In
the manager that is the tabs of its group shown after the search filter, or the shown tabs without
a group.

#### Scenario: Popup search results across groups

- **WHEN** in the search section of the popup a tab of group A is selected by Ctrl, and the user
  Shift-clicks a tab of group C shown below
- **THEN** every search result between them is selected, the tabs of group B between A and C too

#### Scenario: Popup search range without an anchor starts from the active tab of the current window

- **WHEN** in the search section of the popup nothing is selected, the results include the active
  tab of the current window and the active tab of a group loaded in another window, and the user
  Shift-clicks a result shown below the active tab of the current window
- **THEN** the results from the active tab of the current window to the clicked one are selected

#### Scenario: Popup search range skips archived groups

- **WHEN** the option to show archived groups is on, in the search section of the popup a tab of
  group A is selected by Ctrl, and the user Shift-clicks a tab of group C shown below, with the
  archived group B shown between them
- **THEN** the search results of groups A and C between them are selected, the tabs of the
  archived group B are not

#### Scenario: Manager range over the filtered tabs of one group

- **WHEN** in the manager a search query is entered, in one group a shown tab is selected by
  Ctrl, and the user Shift-clicks another shown tab of the same group
- **THEN** the shown tabs between them are selected, and the tabs of the group hidden by the
  filter are not
