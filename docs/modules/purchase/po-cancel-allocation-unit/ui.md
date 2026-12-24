# Purchase — PO cancel allocation unit — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/`. Route:
`apps/web/src/app/(application)/purchase/po/$slug` (existing PO detail). QA report (black box per AC):
`docs/qa/2026-12-24-po-cancel-allocation-unit.md`.

No new screen. The change touches the existing cancel dialog of the PO detail. No list screen, so no list loading mode
question (AGENTS.md → Open decisions).

## Screen design decisions

| Decision | Choice | Reason |
|---|---|---|
| Floorplan | Keep the existing dialog `components/actions/cancel-dialog.tsx`, opened by "Batalkan Sisa" (`po-detail-actions.tsx:175`) | The fix changes units and sent values, not the task flow |
| Allocation bucket unit | The PO line unit, filled from `active_line_qty`; the label shows the line unit | BR5; a conversion of `active_qty` loses the residue (AC9) |
| Sent values | Zero allocation entries left out of the body; a close sends the empty split | BR9, RA3 |
| Lost answer | DS-M07 through the version guard, no `idempotency_key` | L510: a touched write dialog adopts its Known Deviations row (`docs/DESIGN.md:706-715`, `:949`); A30 |
| After a 409 reload | The dialog stays open, shows the current values of each sent line read-only when its open quantity is 0 | AC23; the user decides again |
| After a success | Close the dialog, refresh the PO detail; the line shows "Dibatalkan" and "Open" | Existing behavior (`use.po.ts:597-610`, `po-item-view-table.tsx:126`) |

## Screen flow

```mermaid
flowchart LR
  detail["/purchase/po/$slug PO detail"] -->|"Batalkan Sisa"| cancel{{"Cancel dialog"}}
  cancel -->|"Simpan Pembatalan 200"| detail
  cancel -->|"Simpan Pembatalan 422"| cancel
  cancel -->|"lost answer"| uncertain{{"Cancel dialog, uncertain outcome"}}
  uncertain -->|"Kirim Ulang 200"| detail
  uncertain -->|"Kirim Ulang 409"| reloaded{{"Cancel dialog, PO reloaded"}}
  reloaded -->|"Simpan Pembatalan"| cancel
  uncertain -->|"Tutup, confirm"| detail
```

Entry point: Purchase with `purchase:po:<category>:order` on an ORDERED or PARTIALLY_RECEIVED PO.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` | PO detail with the cancel dialog | `purchase:po:<category>:read` | Batalkan Sisa (`purchase:po:<category>:order`, existing) | changed (planned) |

## Elements

### Cancel dialog of a PO line

Floorplan: the existing dialog (title "Batalkan Sisa PO", 299 lines). This change touches the unit of the allocation
buckets, so it is a touched write dialog (L510). The cancel request has no `idempotency_key`, so the FS12 key layer stays
a Known Deviation. The dialog adopts DS-M07 through the version guard (A30, BR11).

```wireframe
Dialog "Batalkan Sisa PO" @primary
Alert "Status penyimpanan belum pasti" | Periksa Data @muted
Line: item name, Open 2 ROLL | [x] Batalkan sisa
  Batal alokasi WO 41 (sisa 1 ROLL) [ 1 ]
  Manual (sisa 1 ROLL) [ 1 ]
  Jumlah dibatalkan [ 2 ]
Catatan pembatalan [ ... ]
Batal | Simpan Pembatalan @primary
```

The `Alert` row shows only after a lost answer. Then the footer primary becomes "Kirim Ulang".

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Allocation bucket "Batal alokasi WO <id>" | Room `allocations[].active_line_qty` with the line unit, "sisa <active_line_qty> <line unit>". `distributeAllocationFirst` fills it from `active_line_qty`, never from `active_qty`. A line without a ratio gets `active_line_qty` = the active quantity | – | `purchase:po:<category>:order` | AC8, AC9 |
| Manual bucket | The manual room of the line in the line unit, as today | – | `purchase:po:<category>:order` | AC10 |
| "Batalkan sisa" and the line `cancel_qty` | A close: `cancel_qty` equal to the open quantity (`open_qty`). The form still shows the bucket fill. The bucket fill is a display; the server derives the split | – | `purchase:po:<category>:order` | AC8, AC12 |
| Sent values | `cancel_qty`, `allocation_cancellations[].cancel_qty`, `manual_cancel_qty`, all in the line unit. Each zero allocation entry is left out of the body. A close sends `allocation_cancellations: []` and `manual_cancel_qty: 0`. A partial cancel sends its non-zero buckets | `PATCH /api/app/purchase/po/:slug/cancel` (`po.route.ts:102`) | `purchase:po:<category>:order` | AC8, AC12, AC13, AC15 |
| Lost answer | – | DS-M07: the form becomes read-only. The warning `Alert` "Status penyimpanan belum pasti" shows the body of DS-M07 and "Periksa Data". The footer primary becomes "Kirim Ulang", which sends the same body with the same `expected_version`. A close asks "Tutup tanpa memastikan status?" with "Tutup" and "Batal". The web service sends the cancel with `throwOnUnknownOutcome: true` (`lib/api.ts:152`); the notice reuses `components/ui/mutation-outcome-notice.tsx` | `purchase:po:<category>:order` | AC23 |
| "Periksa Data" | Reloads the PO detail and shows the result like the 409 reload below. The dialog stays open | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC23 |
| After a 409 reload | The existing `PoConflictNotice` (`cancel-dialog.tsx:199-208`) reloads the PO. The dialog keeps each line that the body sent. A line whose open quantity is now 0 shows read-only: the line `cancelled_qty` with the line unit, and per allocation its `cancelled_qty` with the item unit and `active_line_qty` with the line unit. A line that is still open gets new buckets from the reloaded values | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC22, AC23 |
| Field and form errors | 400 and 422 → the field or form message, as today | – | – | AC2, AC10, AC12 |

Messages. A success shows the existing success toast and closes the dialog. A 409 shows the conflict notice, never an
error toast. A lost answer never shows an error toast (DS-M07).

### PO detail `/purchase/po/$slug`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table "Dibatalkan" and "Open" (`po-item-view-table.tsx:126`) | The line `cancelled_qty` and `open_qty` in the line unit, unchanged | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC12, AC13 |

The PO detail shows no per-allocation cancel after the dialog closes. The API test proves the per-allocation values
(P1-R25-F3, P4-R25-F4).

## Permission matrix

| Action (permission) | Purchase (order) | Purchase reader (read only) |
|---|---|---|
| read the PO detail (`purchase:po:<category>:read`) | allow | allow |
| open the cancel dialog and cancel (`purchase:po:<category>:order`) | allow | deny |
| "Kirim Ulang" after a lost answer (`purchase:po:<category>:order`) | allow | deny |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| cancel | `expected_version`, `reason`, `cancellations[].item_slug`, `cancel_qty`, `allocation_cancellations[]`, `manual_cancel_qty` | 400 and 422 → field or form message; 409 `STALE_PURCHASE_ORDER_VERSION` → reload; lost answer → DS-M07 | changed (planned) |

## States

| State | Behavior |
|---|---|
| Loading | The submit button shows the busy state, as today |
| Uncertain outcome | DS-M07 (above) |
| Conflict | `PoConflictNotice` with the reload (above) |
| Refresh fails after a confirmed save | The success toast, the dialog closes, and the PO detail shows the warning `Alert` "Purchase Order tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" (DS-M07) |
| No permission | The "Batalkan Sisa" action is hidden (`<Can>`), as today |
