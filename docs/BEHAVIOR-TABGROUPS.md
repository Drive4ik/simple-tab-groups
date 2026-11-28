# Reference: Firefox behavior with native tab groups (tabGroups)

Verified live on Firefox 154 (August 2026) with a throwaway test add-on, in a clean profile with no
other add-ons; §27–§37 and the runs of R8.02, R8.04–R8.06, R9.02 and R46 quoted in §3, §13, §14 and
§17 — on Firefox 161 (November 2026). All tests — without pinned tabs; the exceptions are §19, §28,
§35 and §37, whose subject is pinning.
Every fact here is one browser build on one machine; a claim is as strong as the runs cited next to
it, and no stronger.

Only facts confirmed by an actual test run belong here — never assumptions about how the browser
"probably" works. Tab-creation facts (`tabs.create`, `index`, newTabPosition) live in
BEHAVIOR-CREATE-TABS.md; plain `tabs.move` facts with no groups involved — in
BEHAVIOR-MOVE-TABS.md. Anything involving a native group lives here; a copy goes into those
documents only when groups make creation or movement deviate from what they themselves state.

State tables, markers, confirmation rules and how the tests are written — BEHAVIOR-NOTATION.md.

**A new fact is appended as the next number at the end of the numbered sections, right before
"Implications for STG code". Numbers are never renumbered or reused** — code comments reference
them by number (`docs/BEHAVIOR-TABGROUPS.md §2`, `§4`, `§5`).

`browser.tabGroups.TAB_GROUP_ID_NONE` is `-1`, and an ungrouped tab really does report that as its
`groupId`. `tabGroups.query` on a window without groups returns `[]`. (R1.01)

---

## 1. Moving a single visible tab (`tabs.move`)

**A moved tab takes the group of whichever tab occupied the target index at the moment of the
call.** Not the final adjacency, not the neighbours it ends up between — the previous occupant of
that index. The tab always lands at exactly the requested index. (R2.01–R2.08)

| test | mover started at | called with | who held that index before | joined |
| - | - | - | - | - |
| R2.01 | 0 | `{index: 1}` | 🟥 gr1 | yes |
| R2.02 | 0 | `{index: 2}` | 🟥 gr2 | yes |
| R2.03 | 0 | `{index: 3}` | 🟥 gr3 | yes |
| R2.04 | 0 | `{index: 4}` | high1 | no |
| R2.05 | 5 | `{index: 1}` | 🟥 gr1 | yes |
| R2.06 | 5 | `{index: 2}` | 🟥 gr2 | yes |
| R2.07 | 5 | `{index: 3}` | 🟥 gr3 | yes |
| R2.08 | 5 | `{index: 4}` | high1 | no |

R2.03 and R2.08 are the pair that settles it. In both, the tab ends up immediately **after** the
group's last member — identical final arrangement, opposite membership:

| tab index | 0 | 1 | 2 | 3 | 4 | 5 |
| - | - | - | - | - | - | - |
| before | mover* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | high1 | high2 |
| `tabs.move(mover, {index: 3})` | | | | | | |
| after | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | 🟥 mover* | high1 | high2 |

| tab index | 0 | 1 | 2 | 3 | 4 | 5 |
| - | - | - | - | - | - | - |
| before | low1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | high1 | mover |
| `tabs.move(mover, {index: 4})` | | | | | | |
| after | low1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | mover | high1 |

R2.03 also pins down **when** the occupant is read: before the move, not after the tab is lifted
out. Remove `mover` from index 0 first and index 3 would hold `high1`, a non-member — yet the tab
joined 🟥. The browser looks at the window as it was when `tabs.move` was called.

- **A member moved within the span stays a member** and may become the group's first tab. No
  `tabs.onUpdated` fires — membership never changed. (R1.03)
- **A member that lands on a slot held by a non-member leaves the group.** If it was the last
  member, the group is destroyed and `tabGroups.onRemoved` fires. A group with a single tab is
  perfectly valid and survives. (R1.06)
- Events for a move that changes membership: `tabs.onMoved`, then `tabs.onUpdated` with the new
  `groupId`. (R1.02, R2.01–R2.08)

## 2. Moving an array of tabs (`tabs.move([ids], …)`)

- **Members moved as an array to `{index: -1}` or `{index: 0}` lose their group, and the group is
  destroyed** — whenever the tabs actually change position. (R1.07, R1.08)

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before | out1* | out2 | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | out3 |
  | `tabs.move([gr1, gr2, gr3], {index: -1})` | | | | | | |
  | after | out1* | out2 | out3 | gr1 | gr2 | gr3 |

- **If the tabs end up exactly where they already were, the group survives.** Note the wording: it
  is the *final position* that matters, not whether the browser did any work. With `{index: -1}` on
  a group already at the end, `tabs.onMoved` still fires for every member (each reported as
  `3 → 5`) and the group lives. With `{index: 0}` on a group already at the start, no event fires
  at all. (R1.09, R1.10)

  Compare with the case above: same final layout — members contiguous at 3,4,5 — but there the
  group died, because it had started at 2,3,4 and genuinely moved.

- **ALL window tabs → `{index: -1}`, group at the start or in the middle → the group is destroyed**
  and every tab is left ungrouped. Tab order is unchanged. (R1.11, R1.12)

- **Firefox BUG. ALL window tabs → `{index: -1}`, group at the END of the list → the group is
  assigned to every tab in the window.** (R1.13)

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before | out1* | out2 | out3 | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 |
  | `tabs.move(allWindowTabs, {index: -1})` | | | | | | |
  | after | 🟥 out1* | 🟥 out2 | 🟥 out3 | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 |

  `tabs.onUpdated {groupId: 🟥}` fires for the three tabs that were dragged in. A bug will be filed
  in Bugzilla; until it is fixed, the behavior must be accounted for in code.

## 3. Creating and ungrouping (`tabs.group` / `tabs.ungroup`)

- **The first tab of `tabIds` does not move; the rest are pulled to it in `tabIds` order.** Its
  *index* can still shift, because members taken from before it leave gaps. The resulting block
  order is always the `tabIds` order, whatever the tabs' original positions were. (R2.09, R2.10)

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before | gr1* | x1 | gr2 | x2 | gr3 |
  | `tabs.group({tabIds: [gr3, gr1, gr2]})` | | | | | |
  | after | x1 | x2 | 🟥 gr3 | 🟥 gr1* | 🟥 gr2 |

  `gr3` never moved — it was the first of `tabIds`. It slid from index 4 to index 2 only because
  `gr1` and `gr2` were lifted out from before it. Saying the group "forms at the position of the
  first tab" is therefore misleading: it forms *around* that tab.

  Events: `tabGroups.onCreated` first, then `tabs.onMoved` for each pulled tab, then
  `tabs.onUpdated {groupId}` for every member including the anchor — all before the resolve
  (R46.01, its log: §27).

- `tabs.group` on a **hidden** tab: the group is created and the tab stays hidden (R2.12), and
  **its header appears in the tab bar — expanded, with an empty title, showing no tabs at all**
  (R3.04 + 👁️) → group only visible tabs.
- `tabs.ungroup([ids])` for **part** of a group: the tabs leave **in the order of the strip,
  whatever the order of the array** (R46.02, R46.03). When the first of them is not the first tab of
  the group, they **are moved** to the position immediately after the group's last remaining member
  (R2.11, R46.02). When it IS the first tab of the group, they stay **before** the group: that tab
  does not move, the others are pulled right after it (R46.02, R46.03). Events: `tabs.onMoved` for
  each moved tab, then `tabs.onUpdated` with `{groupId: -1}` for each, then the resolve.

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before | x1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | 🟥 gr4 | x2 |
  | `tabs.ungroup([gr2, gr3])` | | | | | | |
  | after | x1* | 🟥 gr1 | 🟥 gr4 | gr2 | gr3 | x2 |

R46.02 — the array names `gr4` before `gr2`, the strip has them the other way; then the first tab of
the group leaves alone:

| tab index | 0 | 1 | 2 | 3 | 4 | 5 |
| - | - | - | - | - | - | - |
| before | x* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | 🟥 gr4 | y |
| `tabs.ungroup([gr4, gr2])  // gr4 stands after gr2 in the strip and before it in the list` — settled 258 ms | | | | | | |
| after | x* | 🟥 gr1 | 🟥 gr3 | gr2 | gr4 | y |
| `tabs.ungroup([gr1])  // the first tab of the group that is left` — settled 259 ms | | | | | | |
| after 2 | x* | gr1 | 🟥 gr3 | gr2 | gr4 | y |

```text
    4ms  tabs.onMoved           gr2  2 → 4
    5ms  tabs.onMoved           gr4  3 → 4
    6ms  tabs.onUpdated         gr2  {groupId: -1}
    7ms  tabs.onUpdated         gr4  {groupId: -1}
    7ms  tabs.ungroup resolved
    3ms  tabs.onUpdated         gr1  {groupId: -1}
    3ms  tabs.ungroup resolved
```

R46.03 — the last tab of the group and its first one, the last one first in the array: both end up
before the group, in the order of the strip.

| tab index | 0 | 1 | 2 | 3 | 4 |
| - | - | - | - | - | - |
| before | x* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | y |
| `tabs.ungroup([gr3, gr1])  // the last tab of the group and its first one` — settled 267 ms | | | | | |
| after | x* | gr1 | gr3 | 🟥 gr2 | y |

```text
    5ms  tabs.onMoved           gr3  3 → 2
    6ms  tabs.onUpdated         gr1  {groupId: -1}
    7ms  tabs.onUpdated         gr3  {groupId: -1}
    7ms  tabs.ungroup resolved
```

## 4. Hidden tabs (tabHide) and groups

- `tabs.hide()` **preserves** the tab's `groupId`; `tabs.show()` brings the membership back in
  place. Only `tabs.onUpdated {hidden}` fires — the group is never touched. `tabGroups.query` keeps
  seeing a group whose tabs are hidden. (R2.13)
- **A group whose every tab is hidden still exists**, and **its header stays in the tab bar** —
  with an empty title, still collapsible, showing no tabs at all (R2.15 + 👁️). The header cannot be
  removed (only userChrome.css — not an option for users). That is exactly why STG must ungroup
  tabs before hiding them.
- Moving a **hidden** tab onto a slot held by a group member → it **gets the `groupId`** and stays
  hidden. The membership rule of §1 does not care whether the tab is visible. (R2.14)

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before | x1* | hid(h) | 🟥 gr1 | 🟥 gr2 | x2 |
  | `tabs.move(hid, {index: 2})` | | | | | |
  | after | x1* | 🟥 gr1 | 🟥 hid(h) | 🟥 gr2 | x2 |

## 5. Collapsed

- **A native group id cannot be changed.** `tabGroups.update` rejects the property outright:
  `Type error for parameter updateProperties (Unexpected property "id")`. Grouping the same tabs
  again after an ungroup produces a **different** id — native ids are unfit as stable identifiers.
  (R3.01)
- **Collapsing is not `tabHide`.** Every tab of a collapsed group still reports `hidden: false`,
  whether the active tab is inside the group or outside it. (R3.02, R3.03)
- **Collapsing hides only the group's inactive tabs.** The active tab stays in the tab bar, drawn
  outside the collapsed header:

  ```text
  x1 | [🟥 collapsed header] | gr2* | x2        gr1 and gr3 are gone from the bar
  ```

  It works from either direction — collapsing a group whose active tab is inside it (R4.01 + 👁️),
  or activating a tab inside an already collapsed group (R4.02 + 👁️) — and both end in exactly the
  same picture. Activating something outside the group takes that last tab away too (R3.02 + 👁️).
- With the active tab **outside** the group, a collapsed group shows **none of its tabs**, while
  **its header stays in the tab bar** (R3.03 + 👁️). Only the tabs go — the group does not vanish
  from the bar.
- **The `collapsed` flag does not describe what is drawn.** `tabGroups.query` keeps reporting
  `collapsed: true` while one of the group's tabs sits visible in the bar, and activating a tab
  inside a collapsed group fires only `tabs.onActivated` — no `tabGroups.onUpdated`. (R4.02)

## 6. Browser restart

- **A native group survives a browser restart intact** — tab order, membership, titles and
  collapsed state all come back. (R3.05)

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before restart | x1* | 🟥 gr1 | 🟥 gr2 | x2 | 🟩 gr3 | 🟩 gr4 |
  | *browser restarted* | | | | | | |
  | after restart | x1* | 🟥 gr1 | 🟥 gr2 | x2 | 🟩 gr3 | 🟩 gr4 |

  🟥 kept `title:"first"`, 🟩 kept `title:"second"`. Live group ids are of course new (§5).

- **Hidden tabs come back hidden, and keep their group.** (R4.03)

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before restart | x1* | 🟥 gr1 | 🟥 hid1(h) | 🟥 gr2 | hid2(h) | x2 |
  | *browser restarted* | | | | | | |
  | after restart | x1* | 🟥 gr1 | 🟥 hid1(h) | 🟥 gr2 | hid2(h) | x2 |

  This holds **even though the add-on that hid them was a temporary one, gone at startup**: the
  browser does not reveal tabs whose hider disappeared. Hidden state and membership are properties
  of the browser session, not of the add-on — the same session that keeps `sessions.setTabValue`
  values. `hid1` came back inside 🟥, `hid2` came back hidden and ungrouped.

## 7. Creating a tab inside a group's span (`tabs.create`)

- **`tabs.create` with an explicit `index` obeys exactly the membership rule of §1**: the new tab
  takes the group of whichever tab held that index. Both halves in one run — index 2 belonged to a
  member, index 4 to an outsider. (R5.03)

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before | a* | 🟥 gr1 | 🟥 gr2 | b | | |
  | `tabs.create({index: 2})` — that slot held 🟥 gr2 | | | | | | |
  | after | a* | 🟥 gr1 | 🟥 ➕onMember | 🟥 gr2 | b | |
  | `tabs.create({index: 4})` — that slot held b | | | | | | |
  | after | a* | 🟥 gr1 | 🟥 ➕onMember | 🟥 gr2 | ➕onOutsider | b |

- **The tab is grouped from birth.** `tabs.onCreated` already reports the group (`group:🟥`); there
  is no follow-up `tabs.onUpdated {groupId}` the way a `tabs.move` produces one. (R5.03)

- **The FIRST member's slot is the boundary, not the inside**: a tab created at the index of the
  group's first member lands BEFORE the span and joins nothing — even though a member held that
  index. Holds with visible neighbours (R7.13) and with hidden tabs before the span (R7.12);
  R5.03's joining slot was an inside one (the second member). For creation the occupant rule
  reaches only INSIDE the span — unlike `tabs.move`, which joins at the first member's slot
  (§1, R2.01, R2.05).

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before | x1* | x2 | 🟥 gr1 | 🟥 gr2 | |
  | `tabs.create({index: 2})` — that slot held 🟥 gr1, the first member | | | | | |
  | after | x1* | x2 | ➕new1 | 🟥 gr1 | 🟥 gr2 |

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before | hid1(h) | hid2(h) | 🟥 gr1* | 🟥 gr2 | |
  | `tabs.create({index: 2})` — the same call with hidden tabs before the span | | | | | |
  | after | hid1(h) | hid2(h) | ➕new1 | 🟥 gr1* | 🟥 gr2 |

## 9. `tabs.ungroup` and `tabs.hide` vs the active tab

- **`tabs.ungroup` treats the active tab like any other member**: it leaves the group
  (`groupId: -1`), and when that empties the group, the group is destroyed and
  `tabGroups.onRemoved` fires. (R7.03)
- **`tabs.hide` silently skips the window's active tab**: no error, the call resolves with only
  the ids it actually hid, and the active tab stays visible and ungrouped. After another tab is
  activated, a second `tabs.hide` on the former active tab hides it normally. (R7.03)

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before | x | 🟥 a* | 🟥 b | 🟥 c |
  | `tabs.ungroup([a, b, c])  — a is active` | | | | |
  | after ungroup | x | a* | b | c |
  | `tabs.hide([a, b, c])  — a is active` | | | | |
  | after hide | x | a* | b(h) | c(h) |
  | `activate(x), then tabs.hide([a])` | | | | |
  | after activate x + hide a | x* | a(h) | b(h) | c(h) |

  events:

  ```text
   2841ms  tabGroups.onRemoved   🟥  title:"G" collapsed:false
   2841ms  tabs.onUpdated        a  {groupId: -1}
   2841ms  tabs.onUpdated        b  {groupId: -1}
   2842ms  tabs.onUpdated        c  {groupId: -1}
   3357ms  tabs.onUpdated        b  {hidden: true}
   3357ms  tabs.onUpdated        c  {hidden: true}
   4204ms  tabs.onUpdated        a  {hidden: true}
  ```

  `tabs.hide([a, b, c])` resolved with `[b, c]`; the later `tabs.hide([a])` resolved with `[a]`.

## 10. Creating a tab next to a group span

- **Appending past the end of a strip that ends with a group span → the tab does NOT join.** Both
  with an explicit `index` equal to the strip length and with no index under `atEnd`.
  `tabs.onCreated` already reports `group:-1`. (R7.04)

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before | keep1* | 🟥 gr1 | 🟥 gr2 | | |
  | `tabs.create(new1, {index: 3})` | | | | | |
  | after | keep1* | 🟥 gr1 | 🟥 gr2 | ➕new1 | |
  | `tabs.create(new2)  — no index, atEnd` | | | | | |
  | after | keep1* | 🟥 gr1 | 🟥 gr2 | ➕new1 | ➕new2 |

- **`afterCurrent` without an index, active tab is a member → the new tab JOINS the group**, born
  inside it (`tabs.onCreated` reports the group, no follow-up `onUpdated`). Holds both for a middle
  member (R7.05) and for the last member of a span at the very end of the strip (R7.06) — in the
  latter case the tab is effectively appended past the end and still joins, unlike the
  explicit-index append above.

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before | keep1 | 🟥 gr1 | 🟥 gr2* | |
  | `tabs.create(new1)  — no index, afterCurrent` | | | | |
  | after | keep1 | 🟥 gr1 | 🟥 gr2* | 🟥 ➕new1 |

## 11. Moving an ARRAY onto a member's slot

- **The §1 occupant rule applies to arrays: every moved tab joins.** `tabs.move([m1, m2],
  {index: 4})` where index 4 was held by a member → both tabs join, in array order. Moving the
  array back onto a slot held by an outsider → both leave; the group survives while it keeps other
  members. Events per tab: `tabs.onMoved`, then `tabs.onUpdated {groupId}`. (R7.07)

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
  | - | - | - | - | - | - | - | - |
  | before | m1* | m2 | keep1 | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | keep2 |
  | `tabs.move([m1, m2], {index: 4})  — that slot held 🟥 gr2` | | | | | | | |
  | after | keep1 | 🟥 gr1 | 🟥 gr2 | 🟥 m1* | 🟥 m2 | 🟥 gr3 | keep2 |
  | `tabs.move([m1, m2], {index: 0})` | | | | | | | |
  | after | m1* | m2 | keep1 | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | keep2 |

## 12. `tabs.ungroup` of a hidden member

- **Works like on a visible member**: the call resolves, the tab loses the group and is MOVED to
  the position after the group's last remaining member (the §3 partial-ungroup relocation applies
  to hidden tabs too), staying hidden. `tabs.show` afterwards reveals it in place — no further
  move. Events: `tabs.onMoved`, `tabs.onUpdated {groupId: -1}`. (R7.08)

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before | keep1* | 🟥 gr1 | 🟥 gr2(h) | 🟥 gr3 |
  | `tabs.ungroup([gr2])` | | | | |
  | after | keep1* | 🟥 gr1 | 🟥 gr3 | gr2(h) |

## 13. User gestures in the same window emit the same events as the API

Every fact above this section came from API calls; these are the mouse/menu counterparts.

- **Dragging a member out of the span** → `tabs.onMoved`, `tabs.onUpdated {groupId: -1}` (R8.01);
  dragging the LAST member out additionally fires `tabGroups.onRemoved`, between the two (R8.02) —
  same as §1/R1.06.
- **Dragging an outsider into the span** → `tabs.onMoved`, `tabs.onUpdated {groupId}` (R8.03).
- **The ungroup item of the header context menu** → `tabGroups.onRemoved` first, then
  `tabs.onUpdated {groupId: -1}` per member, **the last member first**; the tabs do NOT move
  (R8.05) — the full-ungroup behavior of §9, not the partial-ungroup relocation of §3.
- **The delete item of the header context menu closes the tabs**: `tabs.onRemoved` per member, in
  the order of the strip, then `tabGroups.onRemoved` some 100 ms later — when the closed tabs have
  left the strip (§33). No confirmation prompt. (R8.06)
- **The press on a tab that is not the active one activates it before the drag**: in the three
  drags above `tabs.onActivated` of the dragged tab, with the tab that was active as the previous
  one, comes first, one to three seconds before `tabs.onMoved` — the time the drag took by hand
  (R8.01–R8.03, re-run in November 2026 on Firefox 161 with `tabs.onActivated` and
  `windows.onFocusChanged` watched; the same without a group: BEHAVIOR-MOVE-TABS.md §10).

  ```text
  35578ms  tabs.onActivated        gr2  previous:keep1
  38197ms  tabs.onMoved            gr2  2 → 4
  38198ms  tabs.onUpdated          gr2  {groupId: -1}
  ```

The logs of R8.02, R8.05 and R8.06, re-run in November 2026 on Firefox 161 (the clock counts from
the moment the harness asked for the gesture). R8.02, `keep1* | 🟥 gr1 | keep2`, the only member
dragged after `keep2`:

```text
20619ms  tabs.onActivated        gr1  previous:keep1
22144ms  tabs.onMoved            gr1  1 → 2
22144ms  tabGroups.onRemoved     🟥  title:"G" color:blue collapsed:false
22145ms  tabs.onUpdated          gr1  {groupId: -1}
```

R8.05, `keep1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3`, the ungroup item:

```text
16626ms  tabGroups.onRemoved     🟥  title:"G" color:blue collapsed:false
16627ms  tabs.onUpdated          gr3  {groupId: -1}
16627ms  tabs.onUpdated          gr2  {groupId: -1}
16627ms  tabs.onUpdated          gr1  {groupId: -1}
```

R8.06, the same scene, the delete item:

```text
17506ms  tabs.onRemoved          gr1  isWindowClosing:false
17506ms  tabs.onRemoved          gr2  isWindowClosing:false
17507ms  tabs.onRemoved          gr3  isWindowClosing:false
17607ms  tabGroups.onRemoved     🟥  title:"G" color:blue collapsed:false
```

## 14. Dragging a whole group by its header

- **The browser collapses the group for the duration of the drag and re-expands it on drop**:
  `tabGroups.onUpdated {collapsed: true}`, then `tabs.onMoved` per member and
  `tabGroups.onMoved`, then `tabGroups.onUpdated {collapsed: false}`. **Membership never
  flaps** — no `{groupId}` updates at all. (R8.04)
- **On the way towards the end the last member tells its move first, and `tabGroups.onMoved`
  carries the group as collapsed** — the order `tabGroups.move` gives (§28). (R8.04, re-run in
  November 2026 on Firefox 161; `keep1* | 🟥 gr1 | 🟥 gr2 | keep2 | keep3`, the group dragged to the
  end of the strip)

  ```text
  12425ms  tabGroups.onUpdated     🟥  title:"G" color:blue collapsed:true
  13720ms  tabs.onMoved            gr2  2 → 4
  13720ms  tabs.onMoved            gr1  1 → 3
  13721ms  tabGroups.onMoved       🟥  title:"G" color:blue collapsed:true
  13721ms  tabGroups.onUpdated     🟥  title:"G" color:blue collapsed:false
  ```

## 15. UI edits of the group header

- **Renaming types per keystroke**: every keystroke fires its own `tabGroups.onUpdated` with the
  partial title (`"R"`, `"Re"`, `"Ren"`, …). Collapse, expand and recolor fire one
  `tabGroups.onUpdated` each. (R8.07)

## 16. Native groups across windows

- **"Move group to new window" (header menu) keeps the group alive**: the SAME live group id
  arrives in the new window, every member keeps its membership. Events: `tabs.onDetached` +
  `tabs.onAttached` per member, then `tabGroups.onMoved` (in the new window). **No membership
  events fire** — nothing ever reports `groupId: -1`. (R8.08)
- **A single member dragged into another window arrives UNGROUPED** — and no `tabs.onUpdated
  {groupId: -1}` fires anywhere: only `tabs.onDetached` + `tabs.onAttached`. The source group
  survives with the remaining members. The membership is dropped silently — the only signal is
  the arrived tab's own `groupId`. (R8.09)
- **A tab the user drags into another window arrives ACTIVE there** — unlike a tab `tabs.move`
  brings, which arrives inactive (BEHAVIOR-MOVE-TABS.md §9). After the attach come
  `tabs.onActivated` of the tab that takes the focus in the window it left, with no previous tab,
  and `tabs.onActivated` of the dragged tab in the target window, with the tab that was active
  there as the previous one. The press had activated the dragged tab in its own window before
  that (§13). (R8.09, re-run in November 2026 on Firefox 161; `unknown1` is the tab of the target
  window, the `windows.onFocusChanged` lines are the user going from one window to the other)

  ```text
  20567ms  windows.onFocusChanged  scene
  20575ms  tabs.onActivated        gr2  previous:keep1
  22614ms  windows.onFocusChanged  none
  22617ms  windows.onFocusChanged  another window
  24643ms  tabs.onDetached         gr2  from index:2
  24643ms  tabs.onAttached         gr2  to index:1  [other window]
  24644ms  tabs.onActivated        keep2  previous:-
  24645ms  tabs.onActivated        gr2  previous:unknown1  [other window]
  ```

## 17. Windows born from moved tabs

How a window created by moving existing tabs announces itself. Three paths, two different orders.

- **"Move group to new window" (header menu): `windows.onCreated` is delivered FIRST**, tens of
  milliseconds before the first tab event; then `tabs.onDetached` + `tabs.onAttached` per member
  in group order, then `tabGroups.onMoved` — same live id, membership intact, as §16/R8.08.
  (R9.01, R9.02)
- **The initial tab of that window never fires `tabs.onCreated`.** The window is born with a
  regular initial tab, but the only event it ever emits is `tabs.onRemoved`
  (`isWindowClosing:false`), right after the attaches, when the browser closes it itself.
  (R9.01, R9.02)

  ```text
  21361ms  windows.onCreated     winA  type:normal
  21437ms  tabs.onDetached       gr1  from index:1
  21437ms  tabs.onAttached       gr1  to index:0  [winA]
  21437ms  tabs.onDetached       gr2  from index:1
  21437ms  tabs.onAttached       gr2  to index:1  [winA]
  21437ms  tabs.onDetached       gr3  from index:1
  21437ms  tabs.onAttached       gr3  to index:2  [winA]
  21437ms  tabGroups.onMoved     🟥  title:"G" color:blue collapsed:false  [winA]
  21438ms  tabs.onRemoved        initial  isWindowClosing:false  [winA]
  21439ms  tabs.onActivated      gr3  previous:-  [winA]
  ```

- **The new window takes the focus between `windows.onCreated` and the first attach**:
  `windows.onFocusChanged` to no window, then to the new one, some 10 ms after
  `windows.onCreated` and 60 ms before the attaches. (R9.01, R9.02, re-run in November 2026 on
  Firefox 161 with `windows.onFocusChanged` watched; `unknown1` is the initial tab of the new
  window)

  ```text
  15110ms  windows.onCreated       winA  type:normal
  15123ms  windows.onFocusChanged  none
  15126ms  windows.onFocusChanged  winA
  15183ms  tabs.onDetached         gr1  from index:1
  15184ms  tabs.onAttached         gr1  to index:0  [winA]
  15184ms  tabs.onDetached         gr2  from index:1
  15184ms  tabs.onAttached         gr2  to index:1  [winA]
  15184ms  tabs.onDetached         gr3  from index:1
  15184ms  tabs.onAttached         gr3  to index:2  [winA]
  15184ms  tabGroups.onMoved       🟥  title:"G" color:blue collapsed:false  [winA]
  15185ms  tabs.onRemoved          unknown1  isWindowClosing:false  [winA]
  15185ms  tabs.onActivated        gr3  previous:-  [winA]
  ```

- **A hidden member travels with the group and arrives VISIBLE — silently.** No
  `tabs.onUpdated {hidden}` fires anywhere; the reveal is observable only by re-reading the tab.
  The reveal itself matches a cross-window `tabs.move` (BEHAVIOR-MOVE-TABS.md §1, R7.02); the
  no-event part is this run's addition. (R9.02)

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before (scene) | keep1* | 🟥 gr1 | 🟥 hid1(h) | 🟥 gr2 | keep2 |
  | `USER: header context menu → move group to new window` | | | | | |
  | after (scene) | keep1* | keep2 | | | |
  | after (new window) | 🟥 gr1 | 🟥 hid1 | 🟥 gr2* | | |

  The events are those of a group without a hidden tab, in the same order (R9.02, re-run in November
  2026 on Firefox 161):

  ```text
  29119ms  windows.onCreated       winA  type:normal
  29157ms  windows.onFocusChanged  none
  29173ms  windows.onFocusChanged  winA
  29265ms  tabs.onDetached         gr1  from index:1
  29265ms  tabs.onAttached         gr1  to index:0  [winA]
  29266ms  tabs.onDetached         hid1  from index:1
  29266ms  tabs.onAttached         hid1  to index:1  [winA]
  29266ms  tabs.onDetached         gr2  from index:1
  29266ms  tabs.onAttached         gr2  to index:2  [winA]
  29266ms  tabGroups.onMoved       🟥  title:"G" color:blue collapsed:false  [winA]
  29268ms  tabs.onRemoved          unknown1  isWindowClosing:false  [winA]
  29271ms  tabs.onActivated        gr2  previous:-  [winA]
  ```

- **A member that was the active tab of its window is the active tab of the new window** — not the
  last member, as in the logs above, where the active tab stayed behind. After its
  `tabs.onActivated` the window the group left tells the tab that takes the focus there, the next
  visible tab to the right, both with no `previousTabId`. (R46.28; `born` is the new window,
  `unknown1` its initial tab)

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before (scene) | keep1 | 🟥 gr1* | 🟥 gr2 | keep2 |
  | `USER: header context menu → move group to new window; gr1, a tab of the group, is the active tab` | | | | |
  | after (scene) | keep1 | keep2* | | |
  | after (born) | 🟥 gr1* | 🟥 gr2 | | |

  ```text
  14715ms  windows.onCreated       born  type:normal focused:false
  14741ms  windows.onFocusChanged  none
  14755ms  windows.onFocusChanged  born
  14838ms  tabs.onDetached         gr1  from index:1
  14838ms  tabs.onAttached         gr1  to index:0  [born]
  14839ms  tabs.onDetached         gr2  from index:1
  14840ms  tabs.onAttached         gr2  to index:1  [born]
  14840ms  tabGroups.onMoved       🟥  title:"G" color:blue collapsed:false  [born]
  14840ms  tabs.onRemoved          unknown1  isWindowClosing:false  [born]
  14841ms  tabs.onActivated        gr1  previous:-  [born]
  14842ms  tabs.onActivated        keep2  previous:-
  ```

- **A single tab dragged out to empty space (its own new window): the attach is delivered
  FIRST.** `tabs.onDetached` + `tabs.onAttached` arrive before `windows.onCreated` — same
  millisecond, attach ahead in the queue. The tab arrives UNGROUPED (extends §16/R8.09 to the
  new-window case), the source group survives, and the new window has NO initial tab at all —
  no `tabs.onCreated`, no `tabs.onRemoved`. (R9.03)

  ```text
  28943ms  tabs.onDetached       gr2  from index:2
  28943ms  tabs.onAttached       gr2  to index:0  [winA]
  28943ms  windows.onCreated     winA  type:normal
  28989ms  tabs.onActivated      keep2  previous:-
  28989ms  tabs.onActivated      gr2  previous:gr2  [winA]
  ```

  The same drag with `windows.onFocusChanged` watched (re-run in November 2026 on Firefox 161): the
  press activates the dragged tab first (§13), and the new window takes the focus by way of no
  window right after `windows.onCreated`, before the two `tabs.onActivated`.

  ```text
  19528ms  tabs.onActivated        gr2  previous:keep1
  20942ms  tabs.onDetached         gr2  from index:2
  20942ms  tabs.onAttached         gr2  to index:0  [winA]
  20942ms  windows.onCreated       winA  type:normal
  20952ms  windows.onFocusChanged  none
  20957ms  windows.onFocusChanged  winA
  20997ms  tabs.onActivated        keep2  previous:-
  20997ms  tabs.onActivated        gr2  previous:gr2  [winA]
  ```

- **`windows.create({tabId})` with a group member behaves exactly like the mouse drag**: attach
  delivered before `windows.onCreated`, no initial tab, the tab arrives ungrouped, the source
  group survives. (R9.05) The focus and the `tabs.onActivated` of the moved tab come the same way;
  the tab was not the active one of its window, so no other tab is activated there. Where the
  resolve stands — BEHAVIOR-CREATE-TABS.md §69.

  ```text
     90ms  tabs.onDetached         gr2  from index:2
     90ms  tabs.onAttached         gr2  to index:0  [winA]
     90ms  windows.onCreated       winA  type:normal
     99ms  windows.onFocusChanged  none
    103ms  windows.onFocusChanged  winA
    134ms  tabs.onActivated        gr2  previous:gr2  [winA]
  (1 tabs.onUpdated dropped, only these keys were kept: groupId/hidden)
  ```

The two orders are the trap: a moved GROUP announces the window first, a moved single tab
announces the tab first. Per-window state initialized in `windows.onCreated` is already too late
for the single-tab paths.

## 18. Undo close window (Ctrl+Shift+N)

Scene closed with the window's X button, restored with Ctrl+Shift+N — came back exactly the same:
`res1* | 🟥 resGr1 | 🟥 resHid1(h) | 🟥 resGr2 | resHid2(h)`, group title/color included. (R9.04)

- **The restored window is populated ONLY through `tabs.onCreated`, with FRESH tab ids** — 0 of 5
  ids reused, not a single `tabs.onAttached`. (R9.04)
- **The first tab's `tabs.onCreated` is delivered BEFORE `windows.onCreated`** — 1 ms ahead in
  the queue. (R9.04)
- **The native group returns with the SAME live id it had before the close** — the one known
  exception to "grouping again produces a different id" (§5). Its `tabGroups.onCreated` fires
  between the first and the remaining tab creations. (R9.04)
- **Grouped tabs are born already grouped** (`tabs.onCreated` reports the group, like §7);
  **hidden tabs are born and immediately hidden by a follow-up `tabs.onUpdated {hidden: true}`**
  in the same millisecond. Hidden state and membership are fully restored, including the hidden
  tab inside the group. (R9.04)

  ```text
  10518ms  tabs.onCreated        res1  index:0 group:-1  [restored]
  10518ms  tabs.onActivated      res1  previous:-  [restored]
  10519ms  windows.onCreated     winB  type:normal
  10528ms  tabGroups.onCreated   🟥  title:"R" color:blue collapsed:false  [winB]
  10529ms  tabs.onCreated        resGr1  index:1 group:🟥  [restored]
  10530ms  tabs.onCreated        resHid1  index:2 group:🟥  [restored]
  10530ms  tabs.onCreated        resGr2  index:3 group:🟥  [restored]
  10530ms  tabs.onCreated        resHid2  index:4 group:-1  [restored]
  10530ms  tabs.onUpdated        unknown1  {hidden: true}  [winB]
  10530ms  tabs.onUpdated        unknown2  {hidden: true}  [winB]
  ```

  `unknown1`/`unknown2` are resHid1/resHid2 under their fresh ids — the harness had not learned
  their names yet at event time; the final state confirms exactly those two tabs are hidden.

- **The restored window takes the focus after its last tab is created**: `windows.onFocusChanged`
  to no window, then to the restored window, a few ms after the `{hidden: true}` updates. (R9.04,
  re-run in November 2026 on Firefox 161 with `windows.onFocusChanged` watched; `winB` and
  `restored` are one window)

  ```text
   6111ms  tabs.onCreated          res1  index:0 group:-1  [restored]
   6111ms  tabs.onActivated        res1  previous:-  [restored]
   6111ms  windows.onCreated       winB  type:normal
   6124ms  tabGroups.onCreated     🟥  title:"R" color:blue collapsed:false  [winB]
   6125ms  tabs.onCreated          resGr1  index:1 group:🟥  [restored]
   6125ms  tabs.onCreated          resHid1  index:2 group:🟥  [restored]
   6125ms  tabs.onCreated          resGr2  index:3 group:🟥  [restored]
   6125ms  tabs.onCreated          resHid2  index:4 group:-1  [restored]
   6127ms  tabs.onUpdated          resHid1  {hidden: true}  [restored]
   6127ms  tabs.onUpdated          resHid2  {hidden: true}  [restored]
   6130ms  windows.onFocusChanged  none
   6134ms  windows.onFocusChanged  restored
  ```

## 19. Pinning a member (`tabs.update({pinned})`)

**Pinning a grouped tab is a clean detach: the browser itself strips the membership.** The tab
moves into the pinned zone and loses its group in one operation — `tabs.onMoved` first, then
`tabs.onUpdated {groupId: -1}`, then `tabs.onUpdated {pinned: true}`. The group survives while it
still has members. (R10.01)

| tab index | 0 | 1 | 2 | 3 |
| - | - | - | - | - |
| before | keep1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 |
| `tabs.update(gr2, {pinned: true})` settled 260 ms | | | | |
| after | gr2(p) | keep1* | 🟥 gr1 | 🟥 gr3 |
| `tabs.update(gr2, {pinned: false})` settled 259 ms | | | | |
| after 2 | gr2 | keep1* | 🟥 gr1 | 🟥 gr3 |

```text
    3ms  tabs.onMoved          gr2  2 → 0
    3ms  tabs.onUpdated        gr2  {groupId: -1}
    3ms  tabs.onUpdated        gr2  {pinned: true}
    1ms  tabs.onUpdated        gr2  {pinned: false}
```

- **Unpinning does NOT restore the membership and does not move the tab** — it stays where the
  pinned zone ends, as the window's first normal tab, ungrouped; the only event is
  `tabs.onUpdated {pinned: false}`. (R10.01)
- **Pinning the LAST member destroys the group** — `tabGroups.onRemoved` fires between the move
  and the `{groupId: -1}` event. A pinned active tab stays active. (R10.02)

  ```text
      3ms  tabs.onMoved          gr1  1 → 0
      3ms  tabGroups.onRemoved   🟥  title:"G" collapsed:false
      4ms  tabs.onUpdated        gr1  {groupId: -1}
      4ms  tabs.onUpdated        gr1  {pinned: true}
  ```

- **`sessions` values survive both pin and unpin** — a value set before the pin reads back
  unchanged after each step. (R10.01)
- **`tabs.hide` silently SKIPS a tab sharing the microphone** — the call resolves with `[]`, no
  error, the tab stays visible. Same shape as the active-tab skip (§9). (R10.03)
- **Pinning works on a sharing tab**: `tabs.update({pinned: true})` on a tab with a live
  microphone resolves normally, the tab is pinned, the microphone and its tab-bar indicator stay
  live — behavior identical to a plain tab (👁️). (R10.03)

## 20. Moving an array to the end of the strip, and cross-window index moves

- **Same window: outsiders moved to the end of a strip that ends with a span → the movers JOIN
  the group.** An explicit index equal to the tabs count (R1.14) and `{index: -1}` (R1.20)
  behave identically: the call is accepted, the tabs land at the end, `tabs.onUpdated {groupId}`
  fires for each. Same family as the all-tabs `{index: -1}` bug of §2.

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before | m1* | m2 | keep1 | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 |
  | `tabs.move([m1, m2], {index: 6})  — index === tabs count` | | | | | | |
  | after | keep1 | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | 🟥 m1* | 🟥 m2 |

- **Cross-window: an array arriving past the end does NOT join the trailing span** — neither with
  an explicit index equal to the target's tabs count (R1.15) nor with `{index: -1}` (R1.18). The
  end of the strip is membership-safe only for arrivals from another window.

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before (source window) | src1* | m1 | m2 | | | |
  | before (target window) | keep1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | | |
  | `tabs.move([m1, m2], {windowId: target, index: 4})` | | | | | | |
  | after (target window) | keep1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | m1 | m2 |
  | after (source window) | src1* | | | | | |

- **Cross-window arrivals at an inner index obey the §1/§11 occupant rule**: a MEMBER's slot joins
  the group, in array order (R1.16); the outsider slot right after the span joins nothing (R1.17).
  **The cross-window join is SILENT**: only `tabs.onDetached`/`tabs.onAttached` fire per tab — no
  `tabs.onUpdated {groupId}`, unlike the same-window moves of §1/§11 and R1.14 above. (R1.16)

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
  | - | - | - | - | - | - | - | - |
  | before (source window) | src1* | m1 | m2 | | | | |
  | before (target window) | keep1* | 🟥 gr1 | 🟥 gr2 | 🟥 gr3 | keep2 | | |
  | `tabs.move([m1, m2], {windowId: target, index: 2})` | | | | | | | |
  | after (target window) | keep1* | 🟥 gr1 | 🟥 m1 | 🟥 m2 | 🟥 gr2 | 🟥 gr3 | keep2 |
  | after (source window) | src1* | | | | | | |

  ```text
   10ms  tabs.onDetached       m1  from index:1  [other window]
   10ms  tabs.onAttached       m1  to index:2
   10ms  tabs.onDetached       m2  from index:1  [other window]
   10ms  tabs.onAttached       m2  to index:3
  ```

## 21. An array moves as a block

- **The array lands as one contiguous block in array order, starting at the requested index** —
  not tab-by-tab. Movers taken from beyond the target index would come out reversed under a
  one-by-one model; the real result keeps the array order. (R1.19; the §11 landing agrees.)
  "Starting at the requested index" holds while every other mover stands beyond it: a mover
  standing before the target slides the block one slot left — BEHAVIOR-MOVE-TABS.md §5
  (R15.03, R15.04).

- **A block that lands between the members of a live span is swallowed whole.** The first mover —
  the span's own first member — was "moved" to its own slot; the free tabs of the block slid in
  after it, before the span's second member, and every mover reported the span's `groupId`. The
  displaced member keeps its membership. Gathering an in-window set at its first tab's slot is
  therefore membership-neutral ONLY when the first tab is span-free. (R1.19)

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before | 🟥 m1* | 🟥 s2 | free1 | free2 |
  | `tabs.move([m1, free1, free2], {index: 0})  — index of m1 itself` | | | | |
  | after | 🟥 m1* | 🟥 free1 | 🟥 free2 | 🟥 s2 |

  events:

  ```text
    2ms  tabs.onMoved          free1  2 → 1
    2ms  tabs.onMoved          free2  3 → 2
    2ms  tabs.onUpdated        free1  {groupId: 🟥}
    2ms  tabs.onUpdated        free2  {groupId: 🟥}
  ```

## 22. `tabs.ungroup` of a tab outside any group, pinned or not

- **The call resolves and touches nothing: no event, no move** — for a plain outsider (R26.01)
  and for a pinned one (R26.03). A member in the same array leaves the group normally, the
  outsider next to it is left alone (R26.02, R26.04).

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before | x* | 🟥 gr1 | 🟥 gr2 | y |
  | `tabs.ungroup([gr2, y])  — gr2 is a member, y is not` | | | | |
  | after | x* | 🟥 gr1 | gr2 | y |

  events:

  ```text
    2ms  tabs.onUpdated        gr2  {groupId: -1}
  ```

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before | p1*(p) | x | 🟥 gr1 | 🟥 gr2 |
  | `tabs.ungroup([gr2, p1])  — gr2 is a member, p1 is pinned` | | | | |
  | after | p1*(p) | x | 🟥 gr1 | gr2 |

## 23. `tabs.group({tabIds, groupId})` joining an EXISTING group

- **A tab standing right next to the span, on either side, joins IN PLACE: no move, only
  `tabs.onUpdated {groupId}`** (R26.05, R26.06). An array of such tabs from both sides does the
  same, whatever the array order (R26.13). The §3 rule "the first tabId does not move, the rest
  are pulled to it" is about creation; on a join the span is the anchor.

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before | k* | x | 🟥 gr1 | 🟥 gr2 | y |
  | `tabs.group({tabIds: [x], groupId: 🟥})  — x is right before the first member` | | | | | |
  | after | k* | 🟥 x | 🟥 gr1 | 🟥 gr2 | y |

  | tab index | 0 | 1 | 2 | 3 | 4 |
  | - | - | - | - | - | - |
  | before | k* | x | 🟥 gr1 | 🟥 gr2 | y |
  | `tabs.group({tabIds: [y, x], groupId: 🟥})  — y after the span, x before it, y first in the array` | | | | | |
  | after | k* | 🟥 x | 🟥 gr1 | 🟥 gr2 | 🟥 y |

  events:

  ```text
    3ms  tabs.onUpdated        x  {groupId: 🟥}
    3ms  tabs.onUpdated        y  {groupId: 🟥}
  ```

- **A tab standing away from the span is moved to the span's near edge and joins** — coming
  from before, it lands right before the first member (R26.07).

  | tab index | 0 | 1 | 2 | 3 | 4 | 5 |
  | - | - | - | - | - | - | - |
  | before | x* | k1 | k2 | 🟥 gr1 | 🟥 gr2 | y |
  | `tabs.group({tabIds: [x], groupId: 🟥})  — two outsiders between x and the span` | | | | | | |
  | after | k1 | k2 | 🟥 x* | 🟥 gr1 | 🟥 gr2 | y |

  events:

  ```text
    2ms  tabs.onMoved          x  0 → 2
    2ms  tabs.onUpdated        x  {groupId: 🟥}
  ```

- **A tab that already is a member: the call resolves with the group id, nothing moves, no
  event** — the first member and a middle one alike (R26.08).

## 24. `tabs.hide` of an already hidden tab

- **Resolves with an empty list, no event.** In an array with a visible tab it resolves with the
  visible one only, and only that one gets `tabs.onUpdated {hidden: true}` (R26.09).

  | tab index | 0 | 1 | 2 |
  | - | - | - | - |
  | before | a* | b(h) | c |
  | `tabs.hide([b])  — b is hidden already` | | | |
  | after | a* | b(h) | c |
  | `tabs.hide([b, c])  — b hidden, c visible` | | | |
  | after 2 | a* | b(h) | c(h) |

  events:

  ```text
    2ms  tabs.onUpdated        c  {hidden: true}
  ```

## 25. `tabs.create` at the slot of a SINGLE-member span

- **The boundary rule of §7 holds for a span of one: the new tab lands before it and joins
  nothing** (R26.10).

  | tab index | 0 | 1 | 2 | 3 |
  | - | - | - | - | - |
  | before | x* | 🟥 gr1 | y | |
  | `tabs.create(new1, {index: 1})  — that slot held 🟥 gr1, the only member` | | | | |
  | after | x* | ➕new1 | 🟥 gr1 | y |

  events:

  ```text
    7ms  tabs.onCreated        new1  index:1 group:-1
  ```

## 26. Closing every member of a live group

- **One `tabs.remove` with the whole span leaves a SAVED group in the "List all tabs" menu (the
  ⌄ button at the right end of the tab strip)**, with the group's title; no API lists or removes
  it, the user deletes it by hand (R26.11 + 👁️). The members closed one by one, two
  `tabs.remove` calls — the group dies without a trace (R26.14 + 👁️); ungrouped first, then
  closed in one call — no trace either (R26.12 + 👁️). A window closed with a live group inside
  leaves a saved group too (R26.15 + 👁️).

  | tab index | 0 | 1 | 2 |
  | - | - | - | - |
  | before | keep* | 🟥 gr1 | 🟥 gr2 |
  | `tabs.remove([gr1, gr2])  — the whole span in one call` | | | |
  | after | keep* | | |

  events:

  ```text
    6ms  tabs.onRemoved        gr1  isWindowClosing:false
    6ms  tabs.onRemoved        gr2  isWindowClosing:false
    6ms  tabGroups.onRemoved   🟥  title:"SAVED-BY-ONE-REMOVE" collapsed:false
  ```

  | tab index | 0 | 1 | 2 |
  | - | - | - | - |
  | before | keep* | 🟥 gr1 | 🟥 gr2 |
  | `tabs.remove([gr1])  — the first member alone` | | | |
  | after | keep* | 🟥 gr2 | |
  | `tabs.remove([gr2])  — the last member, the group dies now` | | | |
  | after 2 | keep* | | |

## 27. The events of `tabs.group`, `tabs.ungroup` and `tabGroups.update` come before the resolve; groups left without a tab by one call tell it in the order they were made in

§27–§37 come from `round-46`, run in November 2026 on Firefox 161. The line "<call> resolved" in a
log stands where the promise of the call settled, "<call> rejected" where it was refused. A
`windows.onFocusChanged` line with the name of the scene window, which was in focus and stays in
focus, is no event of the call: a listener that was just added is told the window in focus once, at
the first change of the active tab of that window (BEHAVIOR-CREATE-TABS.md §70).

- **Every event of the three calls comes before the resolve.** (R46.01–R46.05; the logs of
  R46.02 and R46.03: §3)

  R46.01, `tabs.group({tabIds: [gr3, gr1, gr2]})`, the table of §3:

  ```text
      4ms  tabGroups.onCreated   🟥  title:"" color:blue collapsed:false
      4ms  tabs.onMoved          gr1  0 → 4
      5ms  tabs.onMoved          gr2  1 → 4
      5ms  tabs.onUpdated        gr3  {groupId: 🟥}
      5ms  tabs.onUpdated        gr1  {groupId: 🟥}
      5ms  tabs.onUpdated        gr2  {groupId: 🟥}
      6ms  tabs.group resolved   the group 🟥
  ```

- **One `tabs.ungroup` that leaves several groups without a tab: `tabGroups.onRemoved` of every
  group comes first, in the order the groups were MADE in** — not the order of the array and not
  the order of the strip. Then `tabs.onUpdated {groupId: -1}` of the tabs, in the order of the
  array. (R46.04; the groups were made 🟥, 🟩, 🟦, each of one tab)

| tab index | 0 | 1 | 2 | 3 |
| - | - | - | - | - |
| before | x* | 🟩 a | 🟦 b | 🟥 c |
| `tabs.ungroup([b, c, a])  // each is the only tab of its group` — settled 257 ms | | | | |
| after | x* | a | b | c |

```text
    7ms  tabGroups.onRemoved    🟥  title:"made first" color:blue collapsed:false isWindowClosing:false
    7ms  tabGroups.onRemoved    🟩  title:"made second" color:purple collapsed:false isWindowClosing:false
    7ms  tabGroups.onRemoved    🟦  title:"made third" color:cyan collapsed:false isWindowClosing:false
    7ms  tabs.onUpdated         b  {groupId: -1}
    7ms  tabs.onUpdated         c  {groupId: -1}
    8ms  tabs.onUpdated         a  {groupId: -1}
    8ms  tabs.ungroup resolved
```

- **`tabGroups.update` with several properties tells one `tabGroups.onUpdated` for each property
  that changes, in the order `collapsed`, `color`, `title`**, each with the group as it is by then.
  The same call again tells nothing and resolves; the resolve carries the group. (R46.05:
  `{title: "T", color: "red", collapsed: true}` twice, then `{collapsed: false}`)

```text
    3ms  tabGroups.onUpdated        🟥  title:"" color:blue collapsed:true
    3ms  tabGroups.onUpdated        🟥  title:"" color:red collapsed:true
    3ms  tabGroups.onUpdated        🟥  title:"T" color:red collapsed:true
    3ms  tabGroups.update resolved  🟥  title:"T" color:red collapsed:true
    1ms  tabGroups.update resolved  🟥  title:"T" color:red collapsed:true
    2ms  tabGroups.onUpdated        🟥  title:"T" color:red collapsed:false
    2ms  tabGroups.update resolved  🟥  title:"T" color:red collapsed:false
```

## 28. `tabGroups.move`: the index is the one the first tab of the group is asked to stand at; inside a window the tabs tell `tabs.onMoved`, in another window they are detached and attached and tell the group once more

- **Inside the window: `tabs.onMoved` of every tab of the group, then `tabGroups.onMoved`, then the
  resolve with the group.** On the way towards the end of the strip the LAST tab of the group tells
  its move first, on the way towards the start the first one. `{index: -1}` is the end of the strip.
  A move to the index the group stands at tells nothing and resolves. (R46.06)

| tab index | 0 | 1 | 2 | 3 | 4 |
| - | - | - | - | - | - |
| before | a* | 🟥 g1 | 🟥 g2 | b | c |
| `tabGroups.move(🟥, {index: -1})` — settled 263 ms | | | | | |
| after | a* | b | c | 🟥 g1 | 🟥 g2 |
| `tabGroups.move(🟥, {index: 0})` — settled 258 ms | | | | | |
| after 2 | 🟥 g1 | 🟥 g2 | a* | b | c |
| `tabGroups.move(🟥, {index: 2})` — settled 261 ms | | | | | |
| after 3 | a* | b | 🟥 g1 | 🟥 g2 | c |
| `tabGroups.move(🟥, {index: 2})  // the index the group stands at` — settled 262 ms | | | | | |
| after 4 | a* | b | 🟥 g1 | 🟥 g2 | c |

```text
    4ms  tabs.onMoved             g2  2 → 4
    4ms  tabs.onMoved             g1  1 → 3
    4ms  tabGroups.onMoved        🟥  title:"G" color:blue collapsed:false
    5ms  tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false
    2ms  tabs.onMoved             g1  3 → 0
    2ms  tabs.onMoved             g2  4 → 1
    2ms  tabGroups.onMoved        🟥  title:"G" color:blue collapsed:false
    2ms  tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false
    2ms  tabs.onMoved             g2  1 → 3
    4ms  tabs.onMoved             g1  0 → 2
    4ms  tabGroups.onMoved        🟥  title:"G" color:blue collapsed:false
    4ms  tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false
    2ms  tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false
```

- **An index between the tabs of another group, and an index among the pinned tabs, are refused**;
  the index is read with the group taken out of the strip. A group steps over another group as a
  whole. (R46.07)

| tab index | 0 | 1 | 2 | 3 | 4 | 5 |
| - | - | - | - | - | - | - |
| before | p*(p) | 🟥 g1 | 🟥 g2 | a | 🟩 h1 | 🟩 h2 |
| `tabGroups.move(🟥, {index: 3})  // with the group taken out, index 3 is between h1 and h2` — settled 255 ms | | | | | | |
| after | p*(p) | 🟥 g1 | 🟥 g2 | a | 🟩 h1 | 🟩 h2 |
| `tabGroups.move(🟥, {index: 0})  // the index of the pinned tab` — settled 261 ms | | | | | | |
| after 2 | p*(p) | 🟥 g1 | 🟥 g2 | a | 🟩 h1 | 🟩 h2 |
| `tabGroups.move(🟥, {index: 4})  // past the other group` — settled 266 ms | | | | | | |
| after 3 | p*(p) | a | 🟩 h1 | 🟩 h2 | 🟥 g1 | 🟥 g2 |

```text
    1ms  tabGroups.move rejected  Cannot move the group to an index that is in the middle of another group.
    2ms  tabGroups.move rejected  Cannot move the group to an index that is in the middle of pinned tabs.
    3ms  tabs.onMoved             g2  2 → 5
    3ms  tabs.onMoved             g1  1 → 4
    4ms  tabGroups.onMoved        🟥  title:"G" color:blue collapsed:false
    4ms  tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false
```

- **To another window the group goes with the id it had**: `tabs.onDetached` and `tabs.onAttached`
  of every tab, in the order of the group, then `tabGroups.onMoved` with the new window, then
  **`tabs.onUpdated {groupId}` of every tab, with the same id** — which the menu item "Move Group
  to New Window" does not tell (§16, §17) — then the resolve with the group in its new window. The
  window in focus stays in focus. (R46.08; the active tab of the scene window is not in the group)

| tab index | 0 | 1 | 2 | 3 |
| - | - | - | - | - |
| before (scene) | a* | 🟥 g1 | 🟥 g2 | b |
| before (second) | s1* | s2 | | |
| `tabGroups.move(🟥, {windowId: second, index: 1})  // the scene window is in focus, the active tab is not in the group` — settled 265 ms | | | | |
| after (scene) | a* | b | | |
| after (second) | s1* | 🟥 g1 | 🟥 g2 | s2 |

```text
   32ms  tabs.onDetached          g1  from index:1
   32ms  tabs.onAttached          g1  to index:1  [second]
   33ms  tabs.onDetached          g2  from index:1
   33ms  tabs.onAttached          g2  to index:2  [second]
   34ms  tabGroups.onMoved        🟥  title:"G" color:blue collapsed:false  [second]
   35ms  tabs.onUpdated           g1  {groupId: 🟥}  [second]
   35ms  tabs.onUpdated           g2  {groupId: 🟥}  [second]
   35ms  tabGroups.move resolved  🟥  title:"G" color:blue collapsed:false  [second]
(4 tabs.onUpdated dropped, only these keys were kept: groupId/hidden/pinned/mutedInfo)
```

## 29. `tabs.group` with a `groupId` takes the window in focus as the window of the call: a tab right before a group of ANOTHER window goes to the end of the group

- **Without `createProperties` the join of §23 holds only while the window of the group is the
  window in focus.** With another window in focus, a tab that stands right before the group does
  not join in place: it is moved to the END of the group, with `tabs.onMoved`. (R46.09, the scene of
  R26.05; the call comes from the background)
- **`createProperties: {windowId}` next to `groupId` is accepted, and with the window of the group
  named the tab joins in place**, whatever window is in focus. (R46.09)

| tab index | 0 | 1 | 2 | 3 | 4 |
| - | - | - | - | - | - |
| before | k* | x | 🟥 gr1 | 🟥 gr2 | y |
| `tabs.group({tabIds: [x], groupId: 🟥})  // no createProperties; x stands right before the group, another window is in focus` — settled 260 ms | | | | | |
| after | k* | 🟥 gr1 | 🟥 gr2 | 🟥 x | y |
| `tabs.group({tabIds: [k], groupId: 🟥, createProperties: {windowId: scene}})  // the window of the group named; k stands right before the group` — settled 264 ms | | | | | |
| after 2 | 🟥 k* | 🟥 gr1 | 🟥 gr2 | 🟥 x | y |

```text
    3ms  tabs.onMoved          x  1 → 3
    3ms  tabs.onUpdated        x  {groupId: 🟥}
    4ms  tabs.group resolved   the group 🟥
    4ms  tabs.onUpdated        k  {groupId: 🟥}
    4ms  tabs.group resolved   the group 🟥
```

## 30. `tabs.create` with an opener that is in a group: the tab is born in the group of its opener, whatever the index

- **With an `index`: the group of the opener wins over the rule of §7.** An index held by a tab of
  no group, and an index held by a tab of ANOTHER group, both put the tab right after the last tab
  of the opener's group. The index of the FIRST tab of the opener's group is kept, and the tab is
  born in the group there — where a tab without an opener lands before the group and joins nothing
  (§7). (R46.10)

| tab index | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| - | - | - | - | - | - | - | - | - | - | - |
| before | x* | 🟥 p | 🟥 g2 | y | 🟩 h1 | 🟩 h2 | z | | | |
| `tabs.create(c1, {openerTabId: p, index: <the index of z>})  // z is in no group, far from the group of p` — settled 245 ms | | | | | | | | | | |
| after | x* | 🟥 p | 🟥 g2 | 🟥 ➕c1→p | y | 🟩 h1 | 🟩 h2 | z | | |
| `tabs.create(c2, {openerTabId: p, index: <the index of h2>})  // h2 is the second tab of ANOTHER group` — settled 270 ms | | | | | | | | | | |
| after 2 | x* | 🟥 p | 🟥 g2 | 🟥 ➕c1→p | 🟥 ➕c2→p | y | 🟩 h1 | 🟩 h2 | z | |
| `tabs.create(c3, {openerTabId: p, index: <the index of p>})  // p is the first tab of its own group` — settled 272 ms | | | | | | | | | | |
| after 3 | x* | 🟥 ➕c3→p | 🟥 p | 🟥 g2 | 🟥 ➕c1→p | 🟥 ➕c2→p | y | 🟩 h1 | 🟩 h2 | z |

```text
    9ms  tabs.onCreated        c1  index:3 group:🟥 active:false hidden:false pinned:false
    9ms  tabs.create resolved  c1  index:3 group:🟥 active:false hidden:false pinned:false
   14ms  tabs.onCreated        c2  index:4 group:🟥 active:false hidden:false pinned:false
   14ms  tabs.create resolved  c2  index:4 group:🟥 active:false hidden:false pinned:false
   13ms  tabs.onCreated        c3  index:1 group:🟥 active:false hidden:false pinned:false
   13ms  tabs.create resolved  c3  index:1 group:🟥 active:false hidden:false pinned:false
```

- **Without an index: under `relatedAfterCurrent` the tab lands right after its opener, the next
  one of the same opener right after the first, both in the group; under `atEnd` the tab lands
  right after the last tab of the group, not at the end of the strip.** The opener is not the
  active tab. (R46.11; `c1`, `c2` under `relatedAfterCurrent`, `c3` under `atEnd`)

| tab index | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| - | - | - | - | - | - | - | - |
| before | x* | 🟥 p | 🟥 g2 | y | | | |
| `tabs.create(c1, {openerTabId: p})  // relatedAfterCurrent; p is not the active tab` — settled 247 ms | | | | | | | |
| after | x* | 🟥 p | 🟥 ➕c1→p | 🟥 g2 | y | | |
| `tabs.create(c2, {openerTabId: p})  // the second tab of the same opener` — settled 245 ms | | | | | | | |
| after 2 | x* | 🟥 p | 🟥 ➕c1→p | 🟥 ➕c2→p | 🟥 g2 | y | |
| `tabs.create(c3, {openerTabId: p})  // atEnd` — settled 264 ms | | | | | | | |
| after 3 | x* | 🟥 p | 🟥 ➕c1→p | 🟥 ➕c2→p | 🟥 g2 | 🟥 ➕c3→p | y |

```text
   10ms  tabs.onCreated        c1  index:2 group:🟥 active:false hidden:false pinned:false
   10ms  tabs.create resolved  c1  index:2 group:🟥 active:false hidden:false pinned:false
    5ms  tabs.onCreated        c2  index:3 group:🟥 active:false hidden:false pinned:false
    5ms  tabs.create resolved  c2  index:3 group:🟥 active:false hidden:false pinned:false
   13ms  tabs.onCreated        c3  index:5 group:🟥 active:false hidden:false pinned:false
   13ms  tabs.create resolved  c3  index:5 group:🟥 active:false hidden:false pinned:false
```

## 31. A tab that arrives in a COLLAPSED group expands it

- **`tabs.create` at an index inside a collapsed group: the group expands, `tabGroups.onUpdated
  {collapsed: false}` comes first, then `tabs.onCreated` with the group, then the resolve.** The
  call has `active: false`. (R46.12)

| tab index | 0 | 1 | 2 | 3 | 4 |
| - | - | - | - | - | - |
| before | x* | 🟥 gr1 | 🟥 gr2 | y | |
| `tabs.create(n1, {index: 2})  // that index holds gr2, the second tab of the collapsed group` — settled 248 ms | | | | | |
| after | x* | 🟥 gr1 | 🟥 ➕n1 | 🟥 gr2 | y |

```text
    7ms  tabGroups.onUpdated   🟥  title:"G" color:blue collapsed:false
    7ms  tabs.onCreated        n1  index:2 group:🟥 active:false hidden:false pinned:false
    7ms  tabs.create resolved  n1  index:2 group:🟥 active:false hidden:false pinned:false
```

- **`tabs.move` of a tab of another window to such an index: the same `tabGroups.onUpdated`, before
  `tabs.onDetached` and `tabs.onAttached`**; the tab joins the group silently, as §20 says.
  (R46.13)

| tab index | 0 | 1 | 2 | 3 | 4 |
| - | - | - | - | - | - |
| before (scene) | x* | 🟥 gr1 | 🟥 gr2 | y | |
| before (second) | s1* | m | | | |
| `tabs.move(m, {windowId: scene, index: 2})  // that index holds gr2, the second tab of the collapsed group` — settled 262 ms | | | | | |
| after (scene) | x* | 🟥 gr1 | 🟥 m | 🟥 gr2 | y |
| after (second) | s1* | | | | |

```text
   11ms  tabGroups.onUpdated   🟥  title:"G" color:blue collapsed:false
   11ms  tabs.onDetached       m  from index:1  [second]
   11ms  tabs.onAttached       m  to index:2
   12ms  tabs.move resolved    m index:2 group:🟥
```

## 32. The last tabs of a group leave its window: the group is gone, the tabs tell no `groupId`

- **`tabs.move` of every tab of a group to another window: the tabs arrive without a group, and
  `tabGroups.onRemoved` comes after the last `tabs.onAttached` and before the resolve.** No
  `tabs.onUpdated {groupId: -1}` is told, as for a single tab that leaves (§16). (R46.14; the
  active tab of the scene window is not in the group)

| tab index | 0 | 1 | 2 | 3 |
| - | - | - | - | - |
| before (scene) | a* | 🟥 g1 | 🟥 g2 | b |
| before (second) | s1* | | | |
| `tabs.move([g1, g2], {windowId: second, index: -1})  // the whole group; the active tab of the scene window is not in it` — settled 264 ms | | | | |
| after (scene) | a* | b | | |
| after (second) | s1* | g1 | g2 | |

```text
   16ms  tabs.onDetached       g1  from index:1
   16ms  tabs.onAttached       g1  to index:1  [second]
   16ms  tabs.onDetached       g2  from index:1
   16ms  tabs.onAttached       g2  to index:2  [second]
   17ms  tabGroups.onRemoved   🟥  title:"G" color:blue collapsed:false isWindowClosing:false
   19ms  tabs.move resolved    g1 index:1 group:-1  [second] | g2 index:2 group:-1  [second]
```

- **`windows.create({tabId})` with the only tab of a group: `tabGroups.onRemoved` comes late** —
  after the new window took the focus, right before the `tabs.onActivated` of the moved tab and
  before the resolve. (R46.15; the tab is not the active one of its window; the events of such a
  window: §17, BEHAVIOR-CREATE-TABS.md §69)

| tab index | 0 | 1 | 2 |
| - | - | - | - |
| before (scene) | a* | 🟥 g1 | b |
| before (born) | not created yet | | |
| `windows.create({tabId: g1})  // g1 is the only tab of its group and not the active tab` — settled 276 ms | | | |
| after (scene) | a* | b | |
| after (born) | g1* | | |

```text
  137ms  tabs.onDetached          g1  from index:1
  137ms  tabs.onAttached          g1  to index:0  [born]
  137ms  windows.onCreated        born  type:normal focused:false
  151ms  windows.onFocusChanged   none
  161ms  windows.onFocusChanged   born
  213ms  tabGroups.onRemoved      🟥  title:"G" color:blue collapsed:false isWindowClosing:false
  213ms  tabs.onActivated         g1  previous:g1  [born]
  226ms  windows.create resolved  type:normal focused:true tabs: g1 index:0 group:-1  [a window outside the test]
```

## 33. Every tab of a group closes: the order of `tabs.onRemoved`, and when the group tells that it is gone

- **`tabs.remove` of a whole group with the active tab among its tabs: the active tab closes last,
  then `tabs.onActivated` of the tab that takes the focus, then `tabGroups.onRemoved`, then the
  resolve** (R46.16). The only tab of a group, the active one, closes the same way (R46.17).

| tab index | 0 | 1 | 2 | 3 |
| - | - | - | - | - |
| before | keep | 🟥 gr1* | 🟥 gr2 | x |
| `tabs.remove([gr1, gr2])  // the whole group, gr1 is the active tab` — settled 266 ms | | | | |
| after | keep | x* | | |

```text
    6ms  tabs.onRemoved          gr2  isWindowClosing:false
   15ms  tabs.onRemoved          gr1  isWindowClosing:false
   16ms  tabs.onActivated        x  previous:-
   17ms  tabGroups.onRemoved     🟥  title:"R46.16" color:blue collapsed:false isWindowClosing:false
   17ms  windows.onFocusChanged  scene
   17ms  tabs.remove resolved
```

- **The tabs of a WHOLE group close after the listed tabs that are not in such a group, and in the
  order of the strip, whatever the order of the array** (R46.18: `[a2, o1, a1]` closes `o1`, `a1`,
  `a2`). **Several whole groups close in the order the array names them, and tell
  `tabGroups.onRemoved` in the order they were MADE in**, after every `tabs.onRemoved` and before
  the resolve (R46.18: the groups were made 🟥, 🟩, 🟦, 🟨).

| tab index | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| - | - | - | - | - | - | - | - | - |
| before | keep* | 🟥 a1 | 🟥 a2 | o1 | 🟨 d1 | 🟩 b1 | 🟦 c1 | z |
| `tabs.remove([a2, o1, a1])  // the whole group 🟥 and o1, a tab outside it that stands after it` — settled 272 ms | | | | | | | | |
| after | keep* | 🟨 d1 | 🟩 b1 | 🟦 c1 | z | | | |
| `tabs.remove([c1, d1, b1])  // three whole groups of one tab each` — settled 272 ms | | | | | | | | |
| after 2 | keep* | z | | | | | | |

```text
    7ms  tabs.onRemoved        o1  isWindowClosing:false
   14ms  tabs.onRemoved        a1  isWindowClosing:false
   14ms  tabs.onRemoved        a2  isWindowClosing:false
   17ms  tabGroups.onRemoved   🟥  title:"R46.18 A" color:blue collapsed:false isWindowClosing:false
   30ms  tabs.remove resolved
   12ms  tabs.onRemoved        c1  isWindowClosing:false
   12ms  tabs.onRemoved        d1  isWindowClosing:false
   13ms  tabs.onRemoved        b1  isWindowClosing:false
   14ms  tabGroups.onRemoved   🟩  title:"R46.18 B" color:purple collapsed:false isWindowClosing:false
   16ms  tabGroups.onRemoved   🟦  title:"R46.18 C" color:cyan collapsed:false isWindowClosing:false
   16ms  tabGroups.onRemoved   🟨  title:"R46.18 D" color:orange collapsed:false isWindowClosing:false
   22ms  tabs.remove resolved
```

- **A tab the USER closes stays a tab of its group until it has left the strip** — the time of
  BEHAVIOR-REMOVE-TABS.md §4. The only tab of a group: `tabGroups.onRemoved` comes some 110 ms
  after `tabs.onRemoved` (R46.26). A group of two: the other tab ungrouped right at the
  `tabs.onRemoved` of the closed one leaves a group that still exists at the resolve of
  `tabs.ungroup`, and `tabGroups.onRemoved` comes when the closed tab is gone (R46.27). Both closed
  tabs were not the active one; the close was animated.

  R46.26, `keep* | 🟥 gr1 | x`, the user closes `gr1`:

  ```text
  26843ms  tabs.onRemoved          gr1  isWindowClosing:false
  26954ms  tabGroups.onRemoved     🟥  title:"G" color:blue collapsed:false isWindowClosing:false
  ```

  R46.27, `keep* | 🟥 g1 | 🟥 g2 | x`, the user closes `g1`:

  ```text
  13384ms  tabs.onRemoved             g1  isWindowClosing:false
  13413ms  tabs.onUpdated             g2  {groupId: -1}
  13421ms  tabs.ungroup(g2) resolved  at the call g1 was still in the strip; the group is still there
  13500ms  tabGroups.onRemoved        🟥  title:"G" color:blue collapsed:false isWindowClosing:false
  ```

## 34. A window that closes with a group in it: `tabGroups.onRemoved {isWindowClosing: true}` stands next to `windows.onRemoved`, on the side its listener was added on

- **After the `tabs.onRemoved` of every tab come `tabGroups.onRemoved` with `isWindowClosing: true`
  and `windows.onRemoved`, then the resolve of `windows.remove`.** Which of the two comes first is
  the order the add-on ADDED the listeners of the two events in: the listener of
  `tabGroups.onRemoved` added first — the group first (R46.19); the listener of `windows.onRemoved`
  added first — the window first (R46.20). The window is not the one in focus.

| tab index | 0 | 1 | 2 |
| - | - | - | - |
| before (scene) | keep* | | |
| before (second) | w1* | 🟥 g1 | 🟥 g2 |
| `windows.remove(second)  // not the window in focus; a group of two tabs and a tab outside it` — settled 283 ms | | | |
| after (scene) | keep* | | |
| after (second) | closed | | |

R46.19, the listener of `tabGroups.onRemoved` was added first:

```text
   10ms  tabs.onRemoved           w1  isWindowClosing:true  [second]
   10ms  tabs.onRemoved           g1  isWindowClosing:true  [second]
   10ms  tabs.onRemoved           g2  isWindowClosing:true  [second]
   10ms  tabGroups.onRemoved      🟥  title:"R46.19" color:blue collapsed:false  [second] isWindowClosing:true
   10ms  windows.onRemoved        second
   10ms  windows.remove resolved
```

R46.20, the listener of `windows.onRemoved` was added first:

```text
   17ms  tabs.onRemoved           w1  isWindowClosing:true  [second]
   18ms  tabs.onRemoved           g1  isWindowClosing:true  [second]
   18ms  tabs.onRemoved           g2  isWindowClosing:true  [second]
   18ms  windows.onRemoved        second
   18ms  tabGroups.onRemoved      🟥  title:"R46.20" color:blue collapsed:false  [second] isWindowClosing:true
   18ms  windows.remove resolved
```

## 35. `tabs.group` of a pinned tab, of tabs that are in a group, of a tab of another window

- **A pinned tab is unpinned and grouped**: `tabGroups.onCreated`, `tabs.onUpdated {pinned:
  false}`, then `tabs.onUpdated {groupId}` of every tab. (R46.21; the only pinned tab of the
  window, it does not move)

| tab index | 0 | 1 | 2 |
| - | - | - | - |
| before | p*(p) | a | b |
| `tabs.group({tabIds: [p, a]})  // p is pinned` — settled 258 ms | | | |
| after | 🟥 p* | 🟥 a | b |

```text
    4ms  tabGroups.onCreated   🟥  title:"" color:blue collapsed:false
    5ms  tabs.onUpdated        p  {pinned: false}
    5ms  tabs.onUpdated        p  {groupId: 🟥}
    5ms  tabs.onUpdated        a  {groupId: 🟥}
    5ms  tabs.group resolved   the group 🟥
```

- **A new group never stands inside another one.** When the first tab of `tabIds` is a tab of a
  group and not the first one, the new group is made right AFTER that group, and the tab moves
  there — the rule of §3, "the first tab does not move", does not hold for it. The ONLY tab of a
  group put into a new group stays in place. **A tab that goes from a group to
  another tells the new `groupId` alone**; a group left without a tab tells `tabGroups.onRemoved`
  after `tabGroups.onCreated` of the new one and before the `tabs.onUpdated`. A join (§23) takes a
  tab of another group like any other tab. (R46.22)

| tab index | 0 | 1 | 2 | 3 | 4 |
| - | - | - | - | - | - |
| before | x* | 🟥 a1 | 🟥 a2 | 🟥 a3 | y |
| `tabs.group({tabIds: [a2, y]})  // a2 is the middle tab of 🟥, y is in no group` — settled 255 ms | | | | | |
| after | x* | 🟥 a1 | 🟥 a3 | 🟩 a2 | 🟩 y |
| `tabs.group({tabIds: [a1], groupId: <the new group>})  // a tab of 🟥 joins the other group` — settled 260 ms | | | | | |
| after 2 | x* | 🟥 a3 | 🟩 a1 | 🟩 a2 | 🟩 y |
| `tabs.group({tabIds: [a3]})  // the last tab of 🟥 into a new group` — settled 259 ms | | | | | |
| after 3 | x* | 🟦 a3 | 🟩 a1 | 🟩 a2 | 🟩 y |

```text
    3ms  tabGroups.onCreated   🟩  title:"" color:purple collapsed:false
    3ms  tabs.onMoved          a2  2 → 3
    4ms  tabs.onUpdated        a2  {groupId: 🟩}
    4ms  tabs.onUpdated        y  {groupId: 🟩}
    4ms  tabs.group resolved   the group 🟩
    1ms  tabs.onMoved          a1  1 → 2
    1ms  tabs.onUpdated        a1  {groupId: 🟩}
    1ms  tabs.group resolved   the group 🟩
    6ms  tabGroups.onCreated   🟦  title:"" color:cyan collapsed:false
    6ms  tabGroups.onRemoved   🟥  title:"A" color:blue collapsed:false isWindowClosing:false
    7ms  tabs.onUpdated        a3  {groupId: 🟦}
    7ms  tabs.group resolved   the group 🟦
```

- **A tab of another window comes to the window of the group**: `tabs.onDetached` and
  `tabs.onAttached` at the end of the strip, then it tells its group like the tabs of the window —
  for a new group and for a join alike. (R46.23; the tabs of the other window are not its active
  tab, the window of the group is in focus)

| tab index | 0 | 1 | 2 | 3 |
| - | - | - | - | - |
| before (scene) | a* | b | | |
| before (second) | s1* | m | n | |
| `tabs.group({tabIds: [b, m], createProperties: {windowId: scene}})  // m is a tab of the other window` — settled 263 ms | | | | |
| after (scene) | a* | 🟥 b | 🟥 m | |
| after (second) | s1* | n | | |
| `tabs.group({tabIds: [n], groupId: 🟥})  // n is a tab of the other window, the scene window is in focus` — settled 264 ms | | | | |
| after 2 (scene) | a* | 🟥 b | 🟥 m | 🟥 n |
| after 2 (second) | s1* | | | |

```text
   12ms  tabGroups.onCreated   🟥  title:"" color:blue collapsed:false
   13ms  tabs.onDetached       m  from index:1  [second]
   13ms  tabs.onAttached       m  to index:2
   14ms  tabs.onUpdated        b  {groupId: 🟥}
   15ms  tabs.onUpdated        m  {groupId: 🟥}
   15ms  tabs.group resolved   the group 🟥
   12ms  tabs.onDetached       n  from index:1  [second]
   12ms  tabs.onAttached       n  to index:3
   13ms  tabs.onUpdated        n  {groupId: 🟥}
   13ms  tabs.group resolved   the group 🟥
(4 tabs.onUpdated dropped, only these keys were kept: groupId/hidden/pinned/mutedInfo)
```

## 36. `tabs.move` of the active tab of a window into a window with a group, together with a tab of that window: the tab tells its group after the window that lost its active tab told the next one

- **The order is: the detach and the attach of the tab that arrives, `tabs.onMoved` of the tab of
  the window, `tabs.onActivated` of the tab that takes the focus in the window that lost its active
  tab, then `tabs.onUpdated {groupId}` of the tab that changed its group by the rule of §11, then
  the resolve.** The tab that arrived joined silently (§20). (R46.24)

| tab index | 0 | 1 | 2 | 3 | 4 |
| - | - | - | - | - | - |
| before (scene) | a* | n | | | |
| before (second) | k* | 🟥 g1 | 🟥 g2 | s | |
| `tabs.move([a, s], {windowId: second, index: 2})  // a is the active tab of the scene window; index 2 of second holds g2; s is a tab of second` — settled 267 ms | | | | | |
| after (scene) | n* | | | | |
| after (second) | k* | 🟥 g1 | 🟥 a | 🟥 s | 🟥 g2 |

```text
   14ms  tabs.onDetached         a  from index:0
   15ms  tabs.onAttached         a  to index:2  [second]
   15ms  tabs.onMoved            s  4 → 3  [second]
   16ms  tabs.onActivated        n  previous:-
   16ms  windows.onFocusChanged  scene
   16ms  tabs.onUpdated          s  {groupId: 🟥}  [second]
   16ms  tabs.move resolved      a index:2 group:🟥  [second] | s index:3 group:🟥  [second]
(2 tabs.onUpdated dropped, only these keys were kept: groupId/hidden/pinned/mutedInfo)
```

## 37. `tabs.update` that pins a tab and mutes or activates it by the same call: `tabs.onMoved` of the pin comes first

- **The move of the pin is told before what the call did to the tab before the pin**: `tabs.onMoved`,
  then `tabs.onUpdated {mutedInfo}`, then `tabs.onUpdated {pinned: true}`; with `active: true` —
  `tabs.onMoved`, `tabs.onActivated`, `tabs.onUpdated {pinned: true}`. (R46.25; the tabs are in no
  group)

| tab index | 0 | 1 | 2 |
| - | - | - | - |
| before | a* | b | c |
| `tabs.update(c, {muted: true, pinned: true})` — settled 261 ms | | | |
| after | c(p) | a* | b |
| `tabs.update(b, {active: true, pinned: true})` — settled 261 ms | | | |
| after 2 | c(p) | b*(p) | a |

```text
    4ms  tabs.onMoved            c  2 → 0
    4ms  tabs.onUpdated          c  {mutedInfo: {"muted":true,"reason":"extension","extensionId":"stg-behavior-tests@drive4ik"}}
    4ms  tabs.onUpdated          c  {pinned: true}
    4ms  tabs.update resolved    index:0 group:-1 active:false hidden:false pinned:true mutedInfo:{"muted":true,"reason":"extension","extensionId":"stg-behavior-tests@drive4ik"}
   11ms  tabs.onMoved            b  2 → 1
   12ms  tabs.onActivated        b  previous:a
   13ms  tabs.onUpdated          b  {pinned: true}
   13ms  tabs.update resolved    index:1 group:-1 active:true hidden:false pinned:true mutedInfo:{"muted":false}
   18ms  windows.onFocusChanged  scene
```

## Implications for STG code

1. **Do not move tabs as an array to `{index: -1}`/`{index: 0}` if their native groups must be
   preserved.** For "reorder without changing positions" (creating an STG group from all window
   tabs) — `tabs.move(ids, {index: tabs[0].index})` or do not move them at all.
2. **Never do `move(allWindowTabs, {index: -1})`** — §2, the bug that assigns the group to them all.
3. Group (`tabs.group`) only visible tabs; before `hide` — ungroup (§3, §4), and before a
   `tabs.remove` of a whole span — ungroup too, or the browser keeps it as a saved group (§26):
   `Tabs.hide` and `Tabs.remove` do it themselves by default (`ungroupNative`); an ungroup of a
   tab outside any group costs nothing (§22).
4. Membership on insertion is decided by **the tab that currently occupies the target index**, for
   both `tabs.move` and `tabs.create` (§1, §7) — with one creation-only exception: at the FIRST
   member's slot `tabs.create` lands before the span and joins nothing, while `tabs.move` joins
   (§7 R7.12/R7.13 vs §1 R2.01). To place a tab outside every group, aim at an index held by a tab
   that is itself outside every group — computing the "final order" and reasoning about which tabs
   it ends up between gives the wrong answer, as §1 shows.
5. The order in `tabs.group({tabIds})` is controlled by us — the browser preserves it (§3). The
   first id is the anchor that stays put, so put the tab whose position should survive first.
6. **`tabs.hide` never hides the window's active tab** (§9) — hiding a whole group takes two
   steps (hide the rest, hand activity to another tab, hide the former active tab), and the state
   between the steps is observable from outside: the former active tab sits visible and ungrouped.
   `Tabs.hide` with `activateOther` hands the activity over first.
7. **Tabs appended past the end of the strip with explicit indexes can never join a live group**
   (§10). A tab created WITHOUT an index CAN be born inside a group under `afterCurrent` (§10) —
   `Tabs.hide` ungroups first by default; `Tabs.createMultiple` passes `ungroupNative: false` only
   for the tabs it appended past the end.
8. **`tabs.onAttached` must not treat every arrival as a membership loss**: a group moved to
   another window arrives with its members and the same live id (§16), while a single dragged
   member arrives ungrouped with no `groupId` event (§16) — the arrived tab's own `groupId` is
   the only signal, decide by it.
9. **Array moves change membership by the same occupant rule as single moves** (§11) — sorting or
   moving arrays of tabs around live spans can silently join them to a group; §2 destruction rules
   and §11 join rules together mean no array move near spans is membership-neutral.
10. **A restored window and a window assembled from moved tabs differ by MECHANISM, not by
    heuristics**: a restored window repopulates only through `tabs.onCreated` with fresh ids
    (§18), moved tabs arrive through `tabs.onAttached` keeping their ids (§17). But the order
    relative to `windows.onCreated` varies by path — for single-tab windows the attach, and for
    restored windows the first creation, are delivered BEFORE `windows.onCreated` (§17, §18).
    Per-tab events must never be gated on state initialized in `windows.onCreated`.
11. **The browser reveals hidden tabs it moves between windows silently** — no `{hidden}` event
    at all (§17). Hidden-state bookkeeping driven by `tabs.onUpdated` misses the transition;
    re-read the tab.
12. **Pin-and-detach is one call**: pinning strips the native membership itself (§19) — no
    ungroup needed first; unpin does not bring the group back, and session values ride through
    both, so state for a later return can live in the session.
13. **The end of the strip is membership-safe only for arrivals from another window** (§20):
    a same-window move to the end joins a trailing span, a cross-window arrival joins nothing —
    explicit past-the-end index and `{index: -1}` alike, on both sides. Same-window tabs can be
    placed after a span only onto an outsider slot — or need an ungroup afterwards.
14. **A cross-window arrival that joins by the occupant rule joins SILENTLY** — only
    `tabs.onDetached`/`tabs.onAttached`, no `tabs.onUpdated {groupId}` (§20). Membership after
    a cross-window move must be re-read from the tabs, never derived from events.
15. **Gathering an in-window array at its first tab's slot is not membership-neutral** (§21):
    a first mover inside a live span swallows the whole set. A same-window gather is safe only
    with a span-free first mover and final positions equal to the initial ones (§2).
16. **A join into an existing span keeps an adjacent tab in place and pulls a distant one to the
    near edge; a join of a member is a no-op** (§23) — `Tabs.recreate` places a copy at its
    original's slot, one slot further for the first member of a span (§7, §25), and joins the
    copies the occupant rule left out: they stand next to the span, so the join moves nothing —
    while the window of the span is the window of the call (§29, item 17).
17. **A join into a live span must name the window of the span**: without `createProperties` the
    browser takes the window in focus as the window of the call, and a tab that stands right before
    a span of another window lands at its END (§29). `tabs.group({tabIds, groupId,
    createProperties: {windowId}})` is accepted and joins by the window named.
18. **A tab created with an opener that is in a live span is born in that span, whatever the
    index** (§30). A tab that must land by the occupant rule of §7 is created without an opener and
    linked by `tabs.update` afterwards — `Tabs.createMultiple` and `Tabs.recreate` do so.
19. **A tab that arrives in a collapsed span expands it** (§31): a `tabGroups.onUpdated
    {collapsed: false}` may be the browser's answer to a `tabs.create` or a `tabs.move`, not a
    gesture of the user.
20. **A span whose last tabs leave the window or close ends by `tabGroups.onRemoved` alone** — no
    tab tells `groupId: -1` (§32, §33). At a window close the event stands before or after
    `windows.onRemoved` by the order of the subscriptions (§34): a handler of one must not rely on
    the other having run.
21. **A span whose tab the user closed lives until that tab has left the strip** (§33): after the
    `tabs.onRemoved` of that tab, with every other member taken out, `tabGroups.get` still finds
    the span.
