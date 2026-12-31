# Purchase — Draft PO move panel — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/purchase/po/`) and the route files.
Base path: `/api/app/purchase/po`. Status of every row: `implemented` on `feature/po-change-supplier-sheet` ([plan](../../../plans/2026-12-31-draft-move-panel.md)), unless a row says another status.
The base contract is PU2 ([draft-flexibility api.md](../draft-flexibility/api.md)). This file lists only the delta.

## Endpoints

No route is added or removed. Permissions, status codes, and response shapes stay as PU2.

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/:slug/supplier-options?line_slugs` | none; the panel adds the current supplier from the PO detail | existing | 200 | existing | implemented |
| POST | `/:slug/supplier-change/preview` | accepts `lines[]`, the current supplier, and a part of a quantity; new causes | existing | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/supplier-change` | the same, and an empty `note` with the current supplier | existing | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/merge/preview`, `/merge` | none; the consumer is the panel | existing | 200 | existing | implemented |
| POST | `/:slug/split/preview`, `/:slug/split` | none; the web sends only `kind = PRIORITY` ([Compatibility](#compatibility-h06)) | existing | 200 | existing | implemented |

## Request rules (supplier change)

| Field | JSON form of "empty" | Rule |
|---|---|---|
| `lines` | missing key → the PU2 request with `line_slugs` | 1–100 rows of `{ line_slug, quantity }`, unique `line_slug`. A row with `quantity` = the line quantity moves the whole line |
| `lines[].quantity` | – (required in a row) | above 0, at most 2 decimals, in the line unit → else 400. A value that the unit does not allow (a fraction of a whole unit) → 400 on `lines.<n>.quantity`. More than the line quantity → 422 `PO_ACTION_BLOCKED` with `QUANTITY_MISMATCH` |
| `line_slugs` | as PU2 | together with `lines` → 400 on `lines` |
| `supplier_slug` | as PU2 | with `lines`: the current supplier is valid (BR5). With `line_slugs`: the current supplier stays 400 "Pilih supplier lain" |
| `target` | missing key → `{ "kind": "NEW" }` | as PU2. A whole-draft change with an `EXISTING` target in a `lines` request → 400 on `target` |
| `note` | `""` | 0–500 characters after the strip. An empty note with another supplier → 400 on `note` (BR11). A missing key or `null` stays 400 |

The request stays `.strict()`: a price, a total, a sign-off id, or a Priority answers 400 (AB2).

## Result per case

| Supplier | Lines | Target | Result | History | Status |
|---|---|---|---|---|---|
| another | every line, full quantity | – | whole-draft change, `target` = `null` in the answer (BR8) | `SUPPLIER_CHANGED` | implemented |
| another | any other set | new or existing | move (BR4) | `SUPPLIER_CHANGED` on both drafts | implemented |
| current | every line, full quantity | new or existing | 422 `PO_ACTION_BLOCKED` with `NOTHING_LEFT_IN_ORIGIN` (BR7) | – | implemented |
| current | any other set | new or existing | move (BR4) | `DRAFT_SPLIT` on both drafts | implemented |

## Response notes

- `lines[]` of the preview: `line_slug` is the origin line. `ordered_qty` is the moved quantity.
- `unit_price_after` of a line that joins a line of the destination is the price of that line (BR10).
- `targets[]` lists the drafts of the chosen supplier in the currency of the move. The origin never shows.
- `origin.line_count` of the write counts the lines that stay, a divided line included.

## Blockers

The shared enums gain two causes and two actions. The other causes keep their PU2 rules.

| `cause` | Refuses the write | `owners` | `action` | Screen text (cause / action) | `details` keys | Rule |
|---|---|---|---|---|---|---|
| `BELOW_MIN_ORDER_QUANTITY` | no (warning) | `PURCHASE_STAFF` | `CHECK_MIN_ORDER_QUANTITY` | "Qty di bawah MOQ supplier: <item>" / "Tambah qty, atau lanjutkan bila supplier setuju" | `item_name` (string), `quantity` (number), `min_quantity` (number), `unit` (string), all in the item unit | BR9, AC12, AC13 |
| `NOTHING_LEFT_IN_ORIGIN` | yes | `PURCHASE_STAFF` | `KEEP_QUANTITY_IN_ORIGIN` | "Tidak ada qty yang tersisa di draft asal" / "Kurangi qty pindah, atau gunakan Gabung Draft" | `null` | BR7, AC10 |

`BELOW_MIN_ORDER_QUANTITY` has one row per moved item. Its quantity is the total of that item on the destination after the move.
`ONE_ACTIVE_PO_PER_MONTH` also covers a divided item (BR13), with the PU2 text that names the item.

Two existing action texts change: `CHANGE_SUPPLIER` reads "Ubah Supplier", and `USE_LINE_SPLIT` reads "Gunakan Ubah Supplier".
The refusal message of `NOT_MIXED_PRIORITY` follows the second text.

## Compatibility (H06)

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-31 | `lines` optional; `note` accepts `""`; the current supplier is valid with `lines` | no, the request accepts more | [plan](../../../plans/2026-12-31-draft-move-panel.md) |
| 2026-12-31 | two causes and two actions in the blocker enums | additive. An open old tab has no text for them. The API and the web deploy together (PU2 practice) | [plan](../../../plans/2026-12-31-draft-move-panel.md) |

`kind = LINES` of the split has no screen after this change. The API keeps it for this release, because an open old tab can
still send it. Its removal is a follow-up.

The idempotency scope `supplier-change`, the replay, and the activity log follow PU2. With the current supplier, the log text says
that lines moved, not that the supplier changed.
