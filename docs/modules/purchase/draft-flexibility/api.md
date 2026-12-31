# Purchase — Draft PO flexibility — API

Changed by [draft-move-panel](../draft-move-panel/api.md) (2026-12-31): the supplier change also takes `lines[]` with a quantity per
line, the current supplier, and an empty note with the current supplier. The panels "Ubah Supplier" and "Gabung Draft" now consume
the routes that this file maps to the pages. No screen sends the split with `kind=LINES`; the endpoint stays.

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/purchase/po/`,
`packages/shared/src/forecast/rm/`) and the route files in `apps/api/src/modules/application/purchase/po/` and
`apps/api/src/modules/application/forecast/rm/`. This file lists endpoints, permissions, and error cases. It does not copy Zod
fields. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`. Base path: `/api/app/purchase/po`.

Status of every row: `implemented` on `feature/purchase-draft-flexibility` ([plan](../../../plans/2026-12-29-purchase-draft-flexibility.md), records T70). Screens: [ui.md](ui.md). Rules: [README](README.md). Fields: [data.md](data.md).
Flows: [flow.md](flow.md). PU1 contract: [draft-po-management api.md](../draft-po-management/api.md).

## Endpoints

The union of the `Elements` endpoint cells of [ui.md](ui.md). Writes stay on the PO resource that owns the invariant (D12–D14,
S10). `<category>` is the key category of a PO (`fragrance`, `import`, `local`), derived from its supplier
(`purchase-order.shared.ts:138-152`). Every new route is allowed under act-as (README Actors), as `PUT /:slug`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/purchase/po/:slug/supplier-options?line_slugs` | Supplier picker: active suppliers linked to at least one named line ([Supplier options](#supplier-options)) | `requireAnyPerm(purchase:po:<category>:write …)`; the service checks `:write` of the PO category | 200 | 400, 401, 403, 404 | implemented |
| POST | `/api/app/purchase/po/:slug/supplier-change/preview` | Preview of a supplier change; writes nothing | as above | 200 | 400, 401, 403, 404 | implemented |
| POST | `/api/app/purchase/po/:slug/supplier-change` | Change the supplier of the whole draft (BR1) or move lines to another supplier (BR2) | as above; the service also checks `:write` of the new supplier category (BR6) | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/purchase/po/merge/preview` | Preview of a merge; writes nothing | `requireAnyPerm(write keys)`; the service checks `:write` of each draft category | 200 | 400, 401, 403, 404 | implemented |
| POST | `/api/app/purchase/po/merge` | Merge 2–10 drafts into the main draft (BR7, BR8, BR13, BR22–BR24) | as above | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/purchase/po/:slug/split/preview` | Preview of a split; writes nothing | `requireAnyPerm(write keys)`; the service checks `:write` of the PO category | 200 | 400, 401, 403, 404 | implemented |
| POST | `/api/app/purchase/po/:slug/split` | Split a draft by lines and quantity, or by Priority (BR10, BR11, BR13, BR14) | as above | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| GET | `/api/app/purchase/po/:slug` (existing) | Detail gains `supplier_changes[]` ([Response fields](#response-fields-additive)) | existing | 200 | existing | implemented |
| GET | `/api/app/purchase/po/approvals` (existing) | Rows gain `supplier_changed` | existing | 200 | existing | implemented |
| GET | `/api/app/purchase/po/:slug/history` (existing) | Rows of the new types `SUPPLIER_CHANGED`, `DRAFT_MERGED`, `DRAFT_SPLIT` ([History](#history-rows)) | existing | 200 | existing | implemented |
| GET | `/api/app/forecast/rm?…` (existing, forecast module) | RM rows gain `work_order_unbought[]` ([RM row field](#rm-row-field-work_order_unbought)) | existing | 200 | existing | implemented |
| GET | `/api/app/forecast/recommendation/unit/history` (existing, recommendation module) | Rows of the new event types | existing | 200 | existing | implemented |

Route order: `POST /merge` and `POST /merge/preview` mount in a PU2 sub-router before the `/:slug` handlers, as the PU1
sub-routers (`po.route.ts:79-92`). No other route matches `/merge`. The `/:slug/...` paths are new suffixes.

## Request rules

Every request schema is `.strict()`: an unknown key answers 400 (AB2: the client never sends `recommendation_sign_off_id`,
`work_order_priority`, a line Priority, a price, or a total). The server reads the stored values (S10).

### Supplier change (`POST /:slug/supplier-change`, preview without `note` and `idempotency_key`)

| Field | JSON form of "empty" | Rule |
|---|---|---|
| `expected_version` | – (required) | integer ≥ 1; another value than the stored version answers 409 `STALE_PURCHASE_ORDER_VERSION` (BR17) |
| `supplier_slug` | missing key, `null`, or `""` → 400 | the new supplier; the same supplier as now answers 400 on `supplier_slug` ("Pilih supplier lain") |
| `line_slugs` | `null` or missing key → the whole draft (BR1) | 1–100 unique line slugs of this draft; every line named → a whole-draft change. An unknown slug answers 400 on `line_slugs` |
| `target` | missing key → `{ "kind": "NEW" }` | `{ "kind": "NEW" }` or `{ "kind": "EXISTING", "slug", "expected_version" }`. Only with a part of the lines (BR2). The target is a `DRAFT` of the new supplier with the same currency and the BR7 rules; else 422 `PO_ACTION_BLOCKED` |
| `note` | missing key, `null`, or text empty after the trim and control-character strip → 400 on `note` | 1–500 characters (BR21, AC30); stored as the history `reason` |
| `idempotency_key` | – (required) | UUID, lowercased before the lookup, the hash, and the stored row (L469) |

### Merge (`POST /merge`, preview without `reason` and `idempotency_key`)

| Field | JSON form of "empty" | Rule |
|---|---|---|
| `drafts` | `[]` or one item → 400 | 2–10 items of `{ slug, expected_version }`, unique `slug` (S22, data.md → Bounds) |
| `main_slug` | – (required) | one of `drafts[].slug`; else 400 |
| `reason` | missing key, `null`, or empty after the strip → `null` | at most 500 characters (BR15: optional) |
| `idempotency_key` | – (required) | UUID, lowercased |

### Split (`POST /:slug/split`, preview without `reason` and `idempotency_key`)

| Field | JSON form of "empty" | Rule |
|---|---|---|
| `expected_version` | – (required) | as the supplier change |
| `kind` | – (required) | `PRIORITY` or `LINES` |
| `parts` | `kind = PRIORITY`: must be missing or `[]`; else 400 | `kind = LINES`: 1–10 parts. A part is `{ lines: [{ line_slug, quantity }] }` with 1–100 unique lines. `quantity` > 0 in the precision of the line unit (whole for FG, 2 decimals for RM); 0, a negative, or a finer value answers 400 on that cell (AC18) |
| `keep` | `kind = PRIORITY`: must be missing or `[]` | `kind = LINES`: one `{ line_slug, quantity ≥ 0 }` per line that a part names. For each such line, `keep.quantity` + Σ part quantities = the line `ordered_qty`; else 422 `PO_ACTION_BLOCKED` with `UNALLOCATED_QUANTITY` (sum below) or `QUANTITY_MISMATCH` (sum above) (BR11, AC17, AC20). A line that no part names stays whole in the origin. `keep.quantity` = 0 moves the whole line |
| `reason` | as the merge | as the merge |
| `idempotency_key` | – (required) | UUID, lowercased |

`kind = PRIORITY` needs `priority_summary` = `MIXED`; else 422 `PO_ACTION_BLOCKED` with `NOT_MIXED_PRIORITY`. A `LINES` split
that would leave the origin with 0 lines is allowed only when a part takes the rest; the origin then keeps 0 lines and stays a
draft (PU1 BR8 allows a draft with 0 lines).

## Responses

### Supplier options

`GET /:slug/supplier-options?line_slugs=<slug>,<slug>` (missing → every line). Response: `{ line_count, suppliers[] }`.
`suppliers[]` holds the active suppliers (`deleted_at` null) with an `item_suppliers` link to at least one named line item,
except the current supplier. It holds only suppliers of a category that the actor may write (S05, BR6; T25): the write
refuses the other categories with 403, so the picker never offers them. Order: the preferred supplier of a named line first, then by name. One row: `slug`, `name`,
`category`, `currency`, `covered_line_count`, `is_preferred_for[]` (line slugs), and `links[]` per covered line: `line_slug`,
`unit_price` (the link price, or `null` when 0 or missing), `currency`. Bound: at most 5 links per item
(`item-supplier.schema.ts:8`) × 100 lines.

### Preview responses

Each preview answers 200 with the result it would write and writes nothing:

| Preview | Fields |
|---|---|
| supplier change | `drafts[]` per touched draft (`slug` or `null` for a new draft, `label`, `version`, `total_before`, `total_after`, `category_before`, `category_after`, `currency_after`), `lines[]` per moved line (`line_slug`, `item_name`, `ordered_qty`, `unit_price_before`, `unit_price_after` or `null`, `line_total_after`, `work_order_ids[]`, `priority`), `targets[]` (only for a part of the lines: `slug`, `label`, `version`, `blocked_cause` or `null`), `blockers[]`, `warnings[]` |
| merge | `drafts[]` (`slug`, `label`, `version`, `priority_summary`, `item_count`, `total_amount`, `periods[]`, `work_order_ids[]`), `differences[]` (`field`, `line_slug` or `null`, `values[]` of `{ slug, value }`, `result`), `result` (`lines[]` with `item_name`, `unit`, `ordered_qty`, `allocated_qty`, `manual_qty`, `origin_slugs[]`, `work_order_ids[]`, `priority`; `total_amount`, `supplier_payable_amount`, `payment_terms[]` of `{ percent_of_total, due_date, amount }`, `priority_summary`, `periods[]`), `blockers[]` |
| split | `drafts[]` per resulting draft (`slug` or `null`, `label` "Draft baru <n>" for a new one, `item_count`, `total_amount`, `priority_summary`, `source`), `blockers[]` |

`blockers[]` and `warnings[]` use the PU1 shape (`cause`, `owners[]`, `action`, `item_slugs[]`; PU1 api.md → Blockers) plus
`details` (an object or `null`) for the values that a cause text names (currencies, months, counts). A preview with blockers
still answers 200; the write answers 422 with the same `blockers[]`.

### Write responses

| Write | Response `200` |
|---|---|
| supplier change | `{ origin: { slug, version, line_count }, target: { slug, version, created } or null, replayed }`. `target` is `null` for a whole-draft change |
| merge | `{ main: { slug, version, line_count }, removed: [{ slug, po_label }], replayed }` |
| split | `{ origin: { slug, version, line_count }, created: [{ slug, version, line_count }], replayed }` |

A replay returns the stored first result with `replayed: true`. The response holds slugs and counts only; the screen reads the
detail with the read key (L648).

## Blockers

New `cause` values of the PU1 enum (`packages/shared/src/purchase/po/`). New `owner` value: `PPIC`. New `action` values: every
code in the `action` column that the PU1 enum does not hold. A cause of an action page carries the action code of this table;
the PO detail keeps the PU1 action of `SUPPLIER_INACTIVE` (`CHANGE_SUPPLIER`, now the link "Ganti Supplier", ui.md). One
action code has one screen text. Screen texts:

| `cause` | Refuses the write | `owners` | `action` | Screen text (cause / action) | Rule |
|---|---|---|---|---|---|
| `SUPPLIER_INACTIVE` (existing) | yes | `PURCHASE_STAFF` | `PICK_ACTIVE_SUPPLIER` | "Supplier tidak aktif" / "Pilih supplier aktif" | BR5, AC7 |
| `SUPPLIER_NOT_LINKED` | yes | `PURCHASE_STAFF` | `ADD_SUPPLIER_LINK` | "Supplier tidak mendukung RM: <item>" / "Tambahkan supplier di master item" | BR3, BR5, AC2 |
| `SUPPLIER_PRICE_MISSING` | no (warning) | `PURCHASE_STAFF` | `FILL_PRICE` | "Harga supplier belum tersedia: <item>" / "Isi harga sebelum diajukan" | BR3, BR5 |
| `CURRENCY_ADJUSTMENT_NEEDED` | no (warning) | `PURCHASE_STAFF` | `FILL_PRICE_IN_DRAFT_CURRENCY` | "Currency membutuhkan penyesuaian: <item> (<link currency>)" / "Isi harga dalam <draft currency>" | BR3, AC3 |
| `IN_APPROVAL` (existing) | yes | `PO_APPROVER` | `VIEW_APPROVAL` (existing) | "PO sedang dalam proses Approval" / "Lihat persetujuan" | PU1 BR11, AC8 |
| `INCOMPATIBLE_SUPPLIER` | yes | `PURCHASE_STAFF` | `PICK_SAME_SUPPLIER` | "Incompatible Supplier" / "Pilih draft dari satu supplier" | BR7, AC12 |
| `CURRENCY_MISMATCH` | yes | `PURCHASE_STAFF` | `PICK_SAME_CURRENCY` | "Draft PO tidak dapat digabung" with "<draft> menggunakan currency <c>" per draft / "Pilih draft dengan currency sama" | BR7, AC11 |
| `PAID_TERM` | yes | `PURCHASE_STAFF` | `REMOVE_DRAFT_FROM_SELECTION` | "Draft memiliki termin yang sudah dibayar: <draft>" / "Keluarkan draft ini" | BR7 (`po.service.ts:58-71`) |
| `LEGACY_LINE` | yes | `PURCHASE_STAFF` | `REMOVE_DRAFT_FROM_SELECTION` | "Draft memiliki baris RM lama: <draft>" / "Keluarkan draft ini" | BR7 (po-qc-items BR3, L671) |
| `RESULT_OVER_LIMIT` | yes | `PURCHASE_STAFF` | `REDUCE_DRAFTS` | "Hasil lebih dari 100 baris (<n>)" / "Kurangi draft" | BR7, AC14 |
| `SAME_ITEM_OTHER_MONTH_WO` | yes | `PURCHASE_STAFF`, `PPIC` | `PPIC_REVISION` | "RM sama dari WO bulan berbeda: <item> (<bulan>, <bulan>)" / "Penggabungan kebutuhan ke bulan berikutnya diputuskan PPIC melalui revisi Rekomendasi" | BR22, AC35, AC38 |
| `SAME_ITEM_OTHER_WO` | yes | `PURCHASE_STAFF`, `PPIC` | `SPLIT_PER_WO` | "RM sama dari WO berbeda: <item>" / "Pisahkan draft per WO" | BR22, AC36 |
| `UNALLOCATED_QUANTITY` | yes | `PURCHASE_STAFF` | `ALLOCATE_ALL_QUANTITY` | "Unallocated Quantity: sisa <n> <unit> (<item>)" / "Bagi seluruh qty" | BR11, AC17 |
| `QUANTITY_MISMATCH` | yes | `PURCHASE_STAFF` | `MATCH_ORIGINAL_QUANTITY` | "Quantity Mismatch: <n> dari <m> <unit> (<item>)" / "Samakan total dengan qty awal" | BR11, BR12, AC20 |
| `NOT_MIXED_PRIORITY` | yes | `PURCHASE_STAFF` | `USE_LINE_SPLIT` | "Draft bukan Mixed Priority" / "Gunakan Pisah Draft" | BR13 |
| `ONE_ACTIVE_PO_PER_MONTH` | yes | `PURCHASE_STAFF` | `MOVE_MANUAL_LINES` | "Satu item hanya di satu PO aktif per bulan" with `message` / "Pindahkan seluruh baris" | BR19, AC29 |

A legacy WO allocation that would meet a Recommendation allocation is not a blocker row: it answers 409
`RECOMMENDATION_ALLOCATION_LOCKED` (existing code, AB8, AC13).

`ONE_ACTIVE_PO_PER_MONTH` is one row. When several result drafts of a split fail the rule, the answer keeps one row with the
first message: the cause alone is the dedupe key, because each message names another PO (`split.service.ts` →
`assertSaveRules`). The message of the error envelope is the same first message.

When the result drafts of a split conflict with each other, the plan refuses before any write (`split.service.ts` →
`dividedItemRefusal`). The preview returns the same row. `item_slugs` holds the lines, and `message` is "<items> tidak bisa dibagi ke
beberapa draft: satu item hanya boleh ada di satu PO aktif per bulan. Pindahkan seluruh jumlahnya ke satu draft."

The PO date rule (BR19, `po-date-rule.ts`) is not a blocker row. It stays the existing 422 `VALIDATION_ERROR` with a field
error on `po_date`; the supplier change adds the draft label in front of the message ("<draft>: Tanggal PO harus di bulan WO …").
The split, the merge, and the supplier change run it on every result draft. The merge runs it on the main draft inside the
transaction, before the one-active-PO rule; a refusal changes nothing.

### Blocker `details` keys

ARC decision of 2026-12-29 (the design named `details` without keys). An item cause gives one row per item; a draft cause gives
one row per draft. `item_slugs` keeps its PU1 meaning. The web fills the placeholders of the screen text from these keys and
falls back to the base text when a key is missing. A cause that is not listed has `details` `null`.

| `cause` | Row per | `details` keys (JSON form) |
|---|---|---|
| `SUPPLIER_NOT_LINKED`, `SUPPLIER_PRICE_MISSING` | item | `item_name` (string) |
| `CURRENCY_ADJUSTMENT_NEEDED` | item | `item_name` (string), `link_currency` (string), `draft_currency` (string) |
| `CURRENCY_MISMATCH` | draft | `draft_slug` (string), `draft_label` (string), `currency` (string) |
| `PAID_TERM`, `LEGACY_LINE` | draft | `draft_slug` (string), `draft_label` (string) |
| `RESULT_OVER_LIMIT` | – (one row) | `line_count` (number), `limit` (number, 100) |
| `SAME_ITEM_OTHER_MONTH_WO` | item | `item_name` (string), `periods` (array of `{ year, month }`, oldest first) |
| `SAME_ITEM_OTHER_WO` | item | `item_name` (string), `work_order_ids` (array of numbers, ascending) |
| `UNALLOCATED_QUANTITY` | item | `item_name` (string), `quantity` (number, the rest), `unit` (string) |
| `QUANTITY_MISMATCH` | item | `item_name` (string), `quantity` (number), `original_quantity` (number), `unit` (string). The WO sum guard after the writes (a defect guard, data.md → Allocation invariants) sends one row per WO with `work_order_id` (number), `before`, `after` (decimal strings) |
| `ONE_ACTIVE_PO_PER_MONTH` | – (one row) | `message` (string, the S4-1 BR11 text, which names the item and the PO, or the text of a divided item, which names no PO); no `item_name`, because the S4-1 helper reports the first conflict only. Merge, split, and the supplier change line move all send `{ message }`, and the same text is the error message |

### Merge `differences[].field` keys

ARC decision of 2026-12-29. A header row has `line_slug` `null`; a line row names the line of the main draft. `values[]` holds one
entry per selected draft; `result` is the value that the merge keeps (BR8, BR24).

| `field` | Row | `value` and `result` (JSON form) |
|---|---|---|
| `exchange_rate` | header | number |
| `po_date` | header | string `YYYY-MM-DD` |
| `expected_delivery_date` | header | string `YYYY-MM-DD` or `null` |
| `payment_terms` | header | string, terms in order: `"<percent>% <YYYY-MM-DD>"` joined with `"; "` |
| `charges` | header | number, the sum of the charges minus the discounts in the draft currency |
| `vat` | header | boolean (VAT on) |
| `notes` | header or line | string or `null` |
| `unit_price` | line | number |
| `manual_priority` | line | `PRIORITY`, `NON_PRIORITY`, or `null` |

## Response fields (additive)

`ResponsePurchaseOrderSchema` and the approval row schema are not `.strict()`, so a new optional key is additive (H06, L034).

| Field | Where | JSON form | Source |
|---|---|---|---|
| `supplier_changes` | detail | an array, oldest first; `[]` when the PO has no `SUPPLIER_CHANGED` row. One row: `created_at`, `actor`, `actor_name` (or `null`), `from_supplier` (`{ slug, name }`), `to_supplier`, `note`, `moved_from` (slug or `null`), `moved_to` (slug or `null`), `currency_before` and `currency_after` (the currency of the prices before and after the change; a supplier change can change the draft currency; the read walks the rows newest to oldest from the current PO currency, because the history row stores `header.currency` only when it changed), `lines[]` (`line_slug`, `item_name`, `unit_price_before`, `unit_price_after` or `null`). A line move writes `lines[]` on both rows, one entry per moved line, even when the price before and after are equal. On the origin row (`moved_to`) `unit_price_after` is `null`. On the target row (`moved_from`) `unit_price_before` is the price on the origin draft, in `currency_before` (the origin currency), and `unit_price_after` is the price of the new supplier, in `currency_after`. The currency walk does not carry `currency_before` of a `moved_from` row to older rows of the same PO. `lines[]` leaves out a line that has no price before (an old row written before the fix). A history row that does not parse is skipped, so the read never fails; this includes a row whose stored price is not a nonnegative decimal string (`po.service.ts` → `readSupplierChanges`) | the `SUPPLIER_CHANGED` history rows of the PO ([data.md](data.md#history-row-shape)); BR21 |
| `supplier_changed` | approval inbox row | `true` when the PO has at least one `SUPPLIER_CHANGED` row, else `false` | same; BR21 |

## History rows

`GET /:slug/history` returns the new types with the existing row shape (PU1 api.md → History read). `changes[]` gains the
fields of [data.md](data.md#history-row-shape): `supplier` (existing header key), `moved_lines`, `merged_from`, `split_to`,
`split_from`, and per line `ordered_qty`, `unit_price`, `origin_slug`. The `timeline` of the detail leaves out the new types, as
PU1 does for the `DRAFT_*` types, so a deployed web build never meets them (H06).

## RM row field `work_order_unbought`

`GET /api/app/forecast/rm` rows (`ResponseForecastRmSchema`) gain an optional `work_order_unbought`: an array of at most 24
entries `{ year, month, work_order_quantity, po_quantity }`, oldest first; missing or `[]` when no WO of the item matches
BR25. `po_quantity` is the ordered quantity of BR25 in the item unit; `work_order_quantity` > `po_quantity` ≥ 0 always holds.
The screen computes "Selisih" = `work_order_quantity` − `po_quantity`. Source: one statement per page beside
`fetchItemWorkOrderPoGapMap` (`rm-open-po.shared.ts:264-300`, D09). CSV and print reports do not include it.

## Idempotency and resend

| Write | Identity of the first attempt | Resend |
|---|---|---|
| `POST /:slug/supplier-change` | `purchase_order_action_requests` (scope `po-supplier-change:<actor id>`, key, `request_hash`, `response`), written first in the action transaction ([data.md](data.md#models)) | same key and body → the stored result, `replayed: true`; other body → 409 `IDEMPOTENCY_CONFLICT`. The lookup runs before every state check, outside and again inside the lock (L232, L578) |
| `POST /merge` | same table, scope `po-merge:<actor id>` | as above. A replay after the drafts changed still returns the first result (S11) |
| `POST /:slug/split` | same table, scope `po-split:<actor id>` | as above |
| previews | none (no write) | – |

`request_hash` is the SHA-256 of the canonical JSON of the request without `idempotency_key`: keys sorted, `line_slugs` and
`drafts` sorted by slug, parts in request order, an absent optional field and `null` hashed the same (L464). A parallel first
request with the same key waits on the unique index, then gets P2002, rolls back, and re-reads the row by scope and key (L393).

## Activity log

Each write POST writes one activity log row (S02, R002). The controller calls `logActivity` after the commit and only when
`replayed` is false, so a replay writes no second row (the pattern of `po.controller.ts:38-45`). A refusal writes no row.
`logActivity` adds the act-as prefix and cuts the text at 255 characters (`activity-logger.ts`). The full values (note,
reason, lines, quantities, slugs) stay in the history rows and unit events of the same transaction ([data.md](data.md)); the
activity log is operational, not the audit (S17).

| Write | `activity` | Description text (Indonesian) | Fields |
|---|---|---|---|
| `POST /:slug/supplier-change` | `UPDATE` | "Supplier Purchase Order draft diganti <origin slug>: <old supplier slug> → <new supplier slug>, <n> baris" and, for a line move, " ke <target slug>" | origin slug, old and new supplier slug, moved line count, target slug (new or existing draft) or none |
| `POST /merge` | `UPDATE` | "Purchase Order draft digabung ke <main slug>: <removed slug>, <removed slug>, …" | main slug, removed draft slugs in request order |
| `POST /:slug/split` | `UPDATE` | "Purchase Order draft dipisah <origin slug> (<PRIORITY or LINES>): <created slug>, <created slug>, …" | origin slug, split kind, created draft slugs |

The three preview POSTs write no activity log (D16). Each preview handler is named `previewHandler`, the name that the R002
checker exempts (`apps/api/scripts/conventions/r002-log-activity.ts:23-25`), as the Recommendation approve preview does
(`recommendation-approval.route.ts:14-22`).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | strict schema; empty `note`; bounds of `drafts`, `parts`, `line_slugs`; `main_slug` not in `drafts`; a quantity of 0, negative, or too fine; the same supplier; `parts` with `kind = PRIORITY` | implemented |
| 403 | `FORBIDDEN` | no `:write` of the route; supplier change and split: no `:write` of the PO category; supplier change: no `:write` of the new supplier category (BR6, AB3 keeps 403). In the supplier change write, a target draft of a category without `:write` answers 403 from the lock step (step 1) | implemented |
| 404 | `NOT_FOUND` | an unknown draft slug, checked after the shared domain lock and before the row locks; merge: a draft of a category without `:write`, from the service before the key row and every lock (AB4, S05); supplier change preview: an `EXISTING` target draft that is unknown or of a category without `:write`; an unknown supplier | implemented |
| 409 | `STALE_PURCHASE_ORDER_VERSION` | an `expected_version` differs (BR17, AC26); or a draft that existed at the slug check is gone when its row lock comes (a parallel merge, split, or delete removed it), in every action ([flow.md → Lock order](flow.md#lock-order)). `details.slugs` names the stale or vanished drafts | implemented (existing code) |
| 409 | `IDEMPOTENCY_CONFLICT` | same key, other body (BR18, AC28) | implemented (existing code) |
| 409 | `RECOMMENDATION_ALLOCATION_LOCKED` | a legacy WO allocation would meet a Recommendation allocation in one draft (AB8, AC13) | implemented (existing code) |
| 409 | `STALE_RM_WORK_ORDER` | a WO of a touched draft moved to another unit between the first read and the locks ([flow.md](flow.md#lock-order)) | implemented (existing code) |
| 422 | `PO_ACTION_BLOCKED` (new) | one or more refusing causes of [Blockers](#blockers); `details.blockers` lists every cause at once (BR20) | implemented |
| 422 | existing "Hanya draft yang dapat diganti" | a touched PO is `ORDERED` or later, or `CANCELLED`, under the lock (BR17, AC27). `PENDING_APPROVAL` answers `PO_ACTION_BLOCKED` with `IN_APPROVAL` (AC8) | planned (existing text) |

## Consumers

| Endpoint | Consumers |
|---|---|
| `GET /:slug/supplier-options` | Ganti Supplier page, supplier picker |
| `POST /:slug/supplier-change/preview`, `POST /:slug/supplier-change` | Ganti Supplier page |
| `POST /merge/preview`, `POST /merge` | Gabung Draft page, Gabungkan dialog |
| `POST /:slug/split/preview`, `POST /:slug/split` | Pisah Draft page |
| `GET /:slug` (`supplier_changes`) | PO detail section "Perubahan Supplier" |
| `GET /approvals` (`supplier_changed`) | Approval inbox badge |
| `GET /api/app/forecast/rm` (`work_order_unbought`) | RM Recommendation chip "WO belum dibelikan" |
| `GET unit/history` (new event types) | Recommendation unit panel tab "Riwayat" |

## Contract compatibility

| Change | Breaking (H06) | Note |
|---|---|---|
| New routes | no | |
| `supplier_changes`, `supplier_changed`, `work_order_unbought` | no (optional keys on non-strict objects) | `ResponseForecastRmSchema` keeps `work_order_po_gaps` unchanged |
| New `PurchaseOrderChangeType` values | no on the wire: `timeline` leaves them out; the history read already maps every type | enum parity (D06) |
| New `RecommendationUnitEventType` values | yes for a deployed web build that parses the unit history with a closed enum: deploy API and web together | `ResponseRecommendationHistoryRowSchema` (`recommendation.schema.ts:353`) |
| New blocker `cause` and `owner` values | yes for a deployed web build that parses `blockers[]` with a closed enum: the detail never returns the PU2 causes (only the previews and `PO_ACTION_BLOCKED` do), so the detail stays safe | PU1 enums in `packages/shared/src/purchase/po/` |
| Removal of `po_work_order_allocations_work_order_sign_off_key` | no on the wire | [data.md](data.md#migrations) |

## Postman

Add folder `Purchase / PO / Draft flexibility` with seven requests (`module-documentation` Postman rule, L655):
`GET /:slug/supplier-options`, `POST /:slug/supplier-change/preview`, `POST /:slug/supplier-change`, `POST /merge/preview`,
`POST /merge`, `POST /:slug/split/preview`, and `POST /:slug/split`. Each write request carries an `idempotency_key` variable
and an `expected_version`. Add the optional response keys `supplier_changes` (detail) and `supplier_changed` (approvals) to the
saved examples of `GET /:slug` and `GET /approvals` when the folder holds examples. Status: implemented (T70); the folder
holds no saved examples, so no example changed. Check: `bun run --cwd apps/api postman:validate`.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-29 | Design of PU2: supplier options, supplier change, merge, split (each with a preview), `supplier_changes`, `supplier_changed`, `work_order_unbought`, `PO_ACTION_BLOCKED`, new blocker causes, history types, unit event types | yes for the unit history event enum: deploy API and web together | [2026-12-29-purchase-draft-flexibility](../../../plans/2026-12-29-purchase-draft-flexibility.md) (implemented) |
| 2026-12-29 | ARC: blocker `details` keys and merge `differences[].field` keys ([Blocker details keys](#blocker-details-keys)); a draft that vanishes while its row lock waits answers 409 `STALE_PURCHASE_ORDER_VERSION` | no | same plan (implemented) |
