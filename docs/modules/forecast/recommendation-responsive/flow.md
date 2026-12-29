# Responsive RM Recommendation — interaction delta

Implemented in the frontend. The [existing approval flow](../recommendation-approval/flow.md) remains authoritative.

## Selection lifecycle

```mermaid
flowchart TD
  normal["Cari · Filter · Unduh · Pengaturan"] -->|Select| selected["Total selected and persistent split"]
  selected -->|Count| review["Review by last known page"]
  review -->|Remove one or change page| selected
  selected -->|Aksi| local["Intersect IDs with current response"]
  local -->|No targets| reason["Show reason and keep selection"]
  local -->|Eligible| write["Apply existing command with current guards"]
  selected -->|Unduh| report["Snapshot all selected IDs"]
  normal -->|Unduh| all["Snapshot filtered result"]
  selected -->|Clear or new dataset| normal
  write -->|Failure| reason
  write -->|Bulk Priority success on same selection| normal
  write -->|Single-item success| selected
```

- Keep one `ForecastRmList` owner for the active query, selection, overlay, edit draft and in-flight commands.
- Apply the same fingerprint to ID and display metadata lifetime. Update labels and visited positions only from matching responses.
- Retain IDs through sort, page size, paging and resize. Drop page hints after sort, page-size change or invalidation.
- Hide unknown page jumps. Verify the item on arrival. Remove stale location hints if it moved.
- Guard against in-flight page changes. Never use placeholder rows, a stale menu snapshot or a different account to form targets.
- Resolve the current list again before dispatch. Require reconfirmation if eligibility or counts changed while the menu was open.
- Example: IDs span two pages. Three local rows include two versioned WOs. Warn about one missing WO and two remote selections.
- Show two WO targets, three local material targets when eligible, and five report IDs. Never silently batch over the contract limit.
- Only bulk Priority success clears the submitted selection. Use `clearSelectionIfCurrent` to protect newer choices.
  A direct row, detail or card edit preserves all selections. Preserve other commands' existing completion rules.
- On stale WO conflict, block retry in the RM host. Show the existing error and refetch the current list and unit.
  Require fresh versions before retry. Keep retry blocked on failed refresh. Never replay signed actions automatically.
- Keep unit identity separate. Reading, printing or signing a unit never uses a partial list as the unit total.

Keep one RM Priority mutation and one monthly sheet mounted above breakpoints. Move triggers only.
Keep note edit and history dialogs at the same stable owner. Key them by material and period, never viewport.

## Table and layout

Use the shared table with explicit opt-in. Retain `rm-recommendation-table-v1` and compatible saved order, pinning and visibility.
Use the saved Qty WO position and pin for the full Work Order group. Ignore old independent positions for its other fields.
Keep individual controls in the detail sheet. Expand the group into the original report fields once in staging order.
Honor saved field visibility for reports. Keep correction in CSV only. Status remains a display field.
Retain `forecast-values`, `sales-history` and `open_po_monthly` as indivisible leaves. A header drop updates side, order and sticky offsets together.
Keep the center usable with the V2 200 px minimum. Measure the actual content area after sidebar, resize and zoom.
Reject an oversized drop with an accessible reason. Temporarily suspend extra pins as needed without overwriting preferences.
Restore them as space returns. If required anchors cannot fit, request a matched mockup iteration before shipping a fallback.
Drive a single lower control from center scroll metrics. Synchronize wheel, touch and keyboard movement. Hide it without overflow.
Over a center header or cell, wheel down moves right and wheel up moves left. Use the current pin positions after each move.
Ease large vertical wheel steps unless the user prefers reduced motion. Keep direct horizontal gestures immediate.
Retain the gesture axis during small diagonal fluctuations. Cancel unfinished movement when the user reverses direction or uses the keyboard or pointer.
At either end, let the next outward wheel event scroll vertically. Pinned cells and the surrounding page retain vertical scrolling.
Keep one accessible grid and logical reading order. Reuse the current preference model for report projection even on a cold mobile load.
Never mount a hidden second table to supply report columns. Preserve focus, scroll anchor and drafts by item ID across layout changes.

## SOP decisions

| Decision | Source and check |
|---|---|
| Use the V2 layout with one list toolbar. Aksi opens a menu. The eligible unit action remains the finishing action. | DS-B01, DS-G04–05. Treat Aksi as a contextual menu trigger. In selection mode, keep Aksi and the eligible Ajukan solid blue at every width. Preserve their positions, permissions and behavior. The user authorized this DS-B01 exception only for the four included groups. |
| Group CSV and Print PDF under Unduh before settings at every width. Preserve output and guards. | User exception only for the four views. `docs/DESIGN.md:652–668`, `docs/design.rules.json:455–461`, DS-B02, review enforcement. |
| Keep live search and staged filters. Never save shared horizons from the filter draft. | DS-G01, FD04. Apply one URL transition. Preserve explicit group-setting writes. |
| Use real button names, tooltips, focus return and a non-drag equivalent. | DS-B05, FU05, WCAG 2.5.7. Test with keyboard and touch. |
| Maintain one read and mutation context. Preserve server errors and invalidation. | FA06, FD03, FD05, FT05, FU06. No new data store. |
| Keep monthly worklist and unit purchase totals separate. | BR8, BR11. Reuse existing destinations, lazy reads and real permissions. |

Compare [V2](README.md) before changing a visible decision. Record the constraint, affected state, current result and proposed revision. Wait for user agreement.
