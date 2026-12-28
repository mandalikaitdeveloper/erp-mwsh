# Purchase — PO cancel allocation unit — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/`. Route:
`apps/web/src/app/(application)/purchase/po/$slug` (existing PO detail). QA report (black box per AC):
`docs/qa/2026-12-24-po-cancel-allocation-unit.md`.

No new screen. The change touches the existing cancel dialog and its place on the PO detail page. No list screen, so no
list loading mode question (AGENTS.md → Open decisions).

## Screen design decisions

| Decision | Choice | Reason |
|---|---|---|
| Floorplan | Keep the existing dialog `components/actions/cancel-dialog.tsx`, opened by "Batalkan Sisa" (`po-detail-actions.tsx:175`) | The fix changes units, rooms, and sent values, not the task flow |
| Room source | The PO-level map `cancel_capacity` of the PO detail (api.md → PO detail). The line room `cancel_room_qty` is `cancel_capacity[<item slug>].room_qty`. The bucket room `active_line_qty` is `cancel_capacity[<item slug>].allocations[<work_order_id>]`. No item or allocation object carries a room key | H06, L034 (DC1); the item object is `.strict()`, and its allocation entries are a plain `z.object()` that strips a new key (DE1) |
| Allocation bucket unit | The PO line unit, room from `active_line_qty`; the label shows the line unit. One room function feeds the label and `distributeAllocationFirst` | BR5; a conversion of `active_qty` loses the residue (AC9) |
| Line room and close | The partial room is `cancel_room_qty`. "Batalkan sisa" fills `open_qty` and is on only when `cancel_room_qty` equals `open_qty`; otherwise it is off with its reason under it. When the map or its line key is absent (an old API), the room is unknown: "Batalkan sisa" is hidden with its own reason text, the typed total is bounded by `open_qty`, and the server decides (BR13) | BR13 (Q-D9-1); DS: no control without a reason; no `title` tooltip (DS-N04); the dialog never takes `open_qty` as the cancel room (D1-R2-F7, P2-R2-F3) |
| Reason texts | The room-known text names the cause and tells the user to wait for the QC count for a received quantity, because QC refuses an Incoming cancel after a receipt (`incoming.service.ts:189-194`). It offers a partial cancel only when the room is above 0 | DC6; D1-R3-F5 |
| Sums | The dialog adds the buckets and compares the line total in whole cents (integer hundredths), or with the shared decimal helper | BR9; `0.10 + 0.20` must be 0.30 (AC32) |
| Sent values | Every cancellation carries `cancel_unit: "LINE"`. Zero allocation entries left out of the body; a close sends the empty split | BR16 (DC1, L544); BR9, RA3 |
| Form schema | A request-level form schema built from the shared schemas: `reason` and `expected_version` keep their shared rules; each `cancellations[]` row extends `PurchaseOrderCancellationSchema` so that the line `cancel_qty` and each bucket may be 0. The submit converter drops each row with `cancel_qty` 0 and each zero allocation entry, then the request parses with the shared request schema. No local wire copy | FF01, FF02; the resolver validates every row before the submit filter (`cancel-dialog.tsx:163-171`) |
| Page slot kind | A new command kind `cancel`. The page maps it to the permission `order` (`po-detail-page.tsx:97`), and the action bar accepts it as an attempt kind (`po-detail-actions.tsx:55`), so "Buka Form" reopens the cancel dialog | DS-M07; P2-R2-F4 |
| Manual bucket | Shows no manual room: the wire carries none (api.md → Manual remainder). A manual value in a close is a form display of the split | BR6; D1-R1-F8 |
| Lost answer | DS-M07 through the version guard, no `idempotency_key`. The dialog claims the page command slot (`use.po-command.ts`, `po-detail.tsx:361-364`) like the approve and amend dialogs, so the page keeps the active detail while the attempt is open | L510 (`docs/DESIGN.md:706-715`, `:944`, `:949`); A30; AC34 |
| 409 reload | One owner: the cancel command refresh of `purchasePoKeys.detail(slug)` after 409. The dialog reads the reloaded PO from the query cache. The `PoConflictNotice` button and "Periksa Data" run the same refresh | P2-R1-F5 |
| After a 409 reload | The dialog stays open, keeps each sent line, and shows a line with open 0 read-only | AC23 |
| After a success | Close the dialog and refresh the PO detail. A PO that stays active shows "Dibatalkan" and "Open" in the line table. A PO that ends `CANCELLED` shows the cancelled summary. A failed refresh shows the page notice "PO tersimpan. Data terbaru gagal dimuat." | AC34; `po-detail-page.tsx:83`, `:96` |

## Screen flow

```mermaid
flowchart LR
  detail["/purchase/po/$slug PO detail"] -->|"Batalkan Sisa"| cancel{{"Cancel dialog"}}
  cancel -->|"Simpan Pembatalan 200, PO active"| detail
  cancel -->|"Simpan Pembatalan 200, PO cancelled"| summary["Cancelled summary on /purchase/po/$slug"]
  cancel -->|"Simpan Pembatalan 422"| cancel
  cancel -->|"lost answer"| uncertain{{"Cancel dialog, uncertain outcome"}}
  uncertain -->|"Kirim Ulang 200"| detail
  uncertain -->|"Kirim Ulang 409 or Periksa Data"| reloaded{{"Cancel dialog, PO reloaded"}}
  reloaded -->|"Tutup, PO cancelled"| summary
  reloaded -->|"Simpan Pembatalan"| cancel
  uncertain -->|"Tutup, confirm"| detail
```

Entry point: Purchase with `purchase:po:<category>:order` on an ORDERED or PARTIALLY_RECEIVED PO.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` | PO detail with the cancel dialog and the cancelled summary | `purchase:po:<category>:read` | Batalkan Sisa (`purchase:po:<category>:order`, existing) | implemented (changed) |

## Elements

### Cancel dialog of a PO line

Floorplan: the existing dialog (title "Batalkan Sisa PO", 299 lines; split into a sibling file to stay under 400 lines).
This change touches the unit of the allocation buckets, so it is a touched write dialog (L510). The cancel request has no
`idempotency_key`, so the FS12 key layer stays a Known Deviation. The dialog adopts DS-M07 through the version guard (A30,
BR11).

```wireframe
Dialog "Batalkan Sisa PO" @primary
Alert "Status penyimpanan belum pasti" | Periksa Data @muted
Line: item name, Open 2 ROLL, Bisa dibatalkan 2 ROLL | [x] Batalkan sisa
  Batal alokasi WO 41 (sisa 1 ROLL) [ 1 ]
  Manual [ 1 ]
  Jumlah dibatalkan [ 2 ]
Catatan pembatalan [ ... ]
Batal | Simpan Pembatalan @primary
```

The `Alert` row shows only after a lost answer. Then the footer primary becomes "Kirim Ulang".

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line header | `open_qty` ("Open") and `cancel_room_qty` (`cancel_capacity[<item slug>].room_qty`, "Bisa dibatalkan") with the line unit. Without the map or its line key (an old API) it shows "Bisa dibatalkan —" | – | `purchase:po:<category>:read` | AC26, AC33 |
| Allocation bucket "Batal alokasi WO <id>" | Room `active_line_qty` (`cancel_capacity[<item slug>].allocations[<work_order_id>]`) with the line unit, "sisa <active_line_qty> <line unit>". The same room function feeds the label and `distributeAllocationFirst`; it never reads `active_qty`. A closed allocation shows room 0. An allocation without its key (an old API) shows no bucket | – | `purchase:po:<category>:order` | AC8, AC9, AC33 |
| Manual bucket `Manual` | The typed value; no room shown. In a close it shows the rest of the split | – | `purchase:po:<category>:order` | AC10, AC29 |
| "Batalkan sisa" | On only when `cancel_room_qty` equals `open_qty`; it fills `open_qty` allocation first. When `cancel_room_qty` is below `open_qty`, it is off, and the text under it says: "Tidak bisa batalkan semua sisa: sebagian sisa masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC." Only when `cancel_room_qty` is above 0, a second sentence follows: "Anda bisa membatalkan sebagian sampai <cancel_room_qty> <line unit>." (the room-0 text has no partial offer, DC6). When the room is unknown (an old API), it is hidden, and the text says: "Sisa yang bisa dibatalkan belum tersedia. Muat ulang halaman, atau isi pembatalan sebagian." | – | `purchase:po:<category>:order` | AC8, AC12, AC26, AC33 |
| Line total "Jumlah dibatalkan" | The sum of the buckets in whole cents. When the room is known, a total above `cancel_room_qty` shows the field message "Qty pembatalan melebihi sisa yang bisa dibatalkan (<cancel_room_qty> <line unit>)" and blocks the submit, so no request goes out. When the room is unknown, the bound is `open_qty`: a total above it shows the room-unknown field message "Qty pembatalan melebihi Open (<open_qty> <line unit>)" and blocks the submit. Then the server answers a close or a total above its room with 422 | – | – | AC26, AC32, AC33 |
| Sent values | `cancel_qty`, `allocation_cancellations[].cancel_qty`, `manual_cancel_qty`, all in the line unit, and `cancel_unit: "LINE"` on every cancellation (BR16). Each zero allocation entry is left out of the body. A close (`cancel_qty` equal to `open_qty`, typed or through "Batalkan sisa") sends `allocation_cancellations: []` and `manual_cancel_qty: 0`. A partial cancel sends its non-zero buckets | `PATCH /api/app/purchase/po/:slug/cancel` (`po.route.ts:102`) | `purchase:po:<category>:order` | AC8, AC12, AC13, AC15, AC32, AC33, AC36 |
| Lost answer | – | DS-M07: the form becomes read-only. The warning `Alert` "Status penyimpanan belum pasti" shows the body of DS-M07 and "Periksa Data". The footer primary becomes "Kirim Ulang", which sends the same body with the same `expected_version`. A close asks "Tutup tanpa memastikan status?" with "Tutup" and "Batal". The web service sends the cancel with `throwOnUnknownOutcome: true` (`lib/api.ts:152`); the notice reuses `components/ui/mutation-outcome-notice.tsx` | `purchase:po:<category>:order` | AC23 |
| "Periksa Data" | Runs the cancel command refresh and shows the result like the 409 reload below. The dialog stays open | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC23 |
| After a 409 reload | The `PoConflictNotice` (`cancel-dialog.tsx:199-208`) shows; its button runs the same refresh. The dialog keeps each line that the body sent. A line whose open quantity is now 0 shows read-only: the line `cancelled_qty` with the line unit, and per allocation its `cancelled_qty` with the item unit and `active_line_qty` (from `cancel_capacity`) with the line unit. A line that is still open gets new buckets from the reloaded values. While the dialog is open the page keeps the active detail, also when the PO is now `CANCELLED` | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC22, AC23, AC34 |
| Field and form errors | 400 and 422 → the field or form message, as today; the close message of BR13 goes to `cancellations[i].cancel_qty`. The new dialog always sends the marker, so it gets the BR16 reload message "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan." only from a broken body. Its detail has the path `["root"]`, so `handleApiFormError` (`lib/utils/error.ts:81-91`) sets the form `root` error, which the dialog renders under "Catatan pembatalan" (the old dialog does too, `cancel-dialog.tsx:211-222`, DD2) | – | – | AC2, AC10, AC12, AC26, AC36 |

Messages. A success shows the existing success toast and closes the dialog. A 409 shows the conflict notice, never an
error toast. A lost answer never shows an error toast (DS-M07).

### PO detail `/purchase/po/$slug`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table "Dibatalkan" and "Open" (`PurchaseOrderLinesTable`, `po-lines-table.tsx:99-100`) | The line `cancelled_qty` and `open_qty` in the line unit, unchanged, through `formatQuantity` (id-ID: `0.01` shows "0,01", `0` shows "0"); shown after a success when the PO stays active. `PurchaseOrderItemViewTable` (`po-item-view-table.tsx`) is the per-item view of the PO list, not of this page | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC12, AC13 |
| Cancelled summary (`PurchaseOrderCancelledSummary`) | Shown after a success that ends the PO `CANCELLED`, and after the dialog closes on a reloaded `CANCELLED` PO | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC34 |
| Page notice "PO tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" (`po-detail-page.tsx:83`, `:96`) | Shown when a confirmed cancel cannot refresh the detail | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC34 |

The PO detail shows no per-allocation cancel after the dialog closes. The API test proves the per-allocation values. The UI
test proves the result on the screen that stays: the `PurchaseOrderLinesTable` cells (the "Dibatalkan" cell "0,01" and the
"Open" cell "0" for a close on an active PO, DC6) or
the cancelled summary, and the refresh-failure notice through `PurchaseOrderDetailPage`, which renders it outside
`PurchaseOrderDetail`.

## Permission matrix

| Action (permission) | Purchase (order) | Purchase reader (read only) |
|---|---|---|
| read the PO detail (`purchase:po:<category>:read`) | allow | allow |
| open the cancel dialog and cancel (`purchase:po:<category>:order`) | allow | deny |
| "Kirim Ulang" after a lost answer (`purchase:po:<category>:order`) | allow | deny |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| cancel | `expected_version`, `reason` (shared rules kept), `cancellations[]` from `PurchaseOrderCancellationSchema` (`item_slug`, `cancel_qty`, `allocation_cancellations[]`, `manual_cancel_qty`, `cancel_unit`), extended so a row `cancel_qty` and each bucket may be 0; the converter drops the zero rows and zero entries before the request | 400 and 422 → field or form message; 409 `STALE_PURCHASE_ORDER_VERSION` → reload; lost answer → DS-M07 | implemented (changed) |

## States

| State | Behavior |
|---|---|
| Loading | The submit button shows the busy state, as today |
| Uncertain outcome | DS-M07 (above) |
| Conflict | `PoConflictNotice` with the reload (above) |
| Refresh fails after a confirmed save | The success toast, the dialog closes, and the page shows "PO tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" (DS-M07, existing page notice) |
| No permission | The "Batalkan Sisa" action is hidden (`<Can>`), as today |
