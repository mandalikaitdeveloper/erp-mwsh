# QC special test required per item — API

Status: implemented (branch `feature/item-s12d-followups`, plan c). Rules: [README](README.md). Screens: [ui.md](ui.md).
No new endpoint. Every change is additive to an existing contract (H06).

## Item endpoints (`/api/app/item`)

| Method and path | Permission | Change |
|---|---|---|
| `POST /rm`, `PUT /rm/:id` | `item:rm:write` | Request: optional `special_test_required: boolean` (`RequestCreateRmItemSchema`, `RequestUpdateRmItemSchema` in `packages/shared/src/item/item.schema.ts`) |
| `POST /fg`, `PUT /fg/:id` | `item:fg:write` | Request: optional `special_test_required: boolean` (`RequestCreateFgItemSchema`, `RequestUpdateFgItemSchema`). `true` without `plan_purchase` after the request → 422 `ITEM_SPECIAL_TEST_NOT_PURCHASABLE`, message "Wajib uji khusus hanya untuk item yang direncanakan pembelian" |
| `PATCH /fg/plan-purchase` | `item:fg:write` | No contract change; `plan_purchase: false` also clears the flag (data.md §3) |
| `GET /rm`, `GET /fg`, item detail reads | read keys | Response: `special_test_required: boolean` in `ResponseItemSchema` (optional in the schema, as `plan_purchase` at `:221`; the service always sends it) |
| CSV import (`/fg/import/*`, `/rm/import/*`), report CSV and print | as today | Column `SPECIAL TEST REQUIRED` (`ITEM_CSV_COLUMNS` RM and FG, `import.schema.ts:9-17`); report key `special_test_required` (`item.schema.ts:18-26`). Values `Ya` / `Tidak`; empty keeps the stored value |

## QC Incoming (`/api/app/qc/incoming`)

| Method and path | Permission | Change |
|---|---|---|
| `GET /:slug` | `qc:incoming:read` + category scope | Each lot of the decision part gets `special_test_required: boolean` (the flag of the lot item). Sent on every lot; the web uses it only where `special_plan` is offered |
| `POST /:slug/decisions` | `qc:incoming:decide` + category scope | New refusal 422 `QC_SPECIAL_TEST_REQUIRED` (path `decision_items.0.special_tests`) |

### Refusal `QC_SPECIAL_TEST_REQUIRED`

Raised by `planDecision` when all of these hold: the lot item has `special_test_required`; the check takes a new sample
(`history.sample` is undefined); the result is not REJECT_LOT; the live plan is APPLICABLE (README BR7); and the request
has no `special_tests`. The REJECT_LOT condition is explicit, because `assertSpecialTestsAllowed` refuses special tests on a
REJECT_LOT (`incoming-decision-rules.shared.ts:168-170`): without it a REJECT_LOT of a flagged lot could never save. A follow-up
that reuses the sample leaves `planDecision` before this point (`history.sample` branch).

| Case | Message |
|---|---|
| A Default Uji Khusus exists | "Item ini wajib uji khusus. Tambahkan minimal satu uji khusus." |
| No version holds the mark | "Item ini wajib uji khusus. Minta Kepala QC menetapkan Default Uji Khusus." (BR8) |

A user with `qc:incoming:sampling-choose` can still name a version for each test; the existing
`QC_SPECIAL_DEFAULT_MISSING` stays for a test without a version while no default exists.

The refusal happens before any write, inside the save transaction, after the lot lock and the replay read. A replay of
an earlier stored request returns its stored answer (unchanged idempotency rules).

## Error codes

| Code | Status | Where |
|---|---|---|
| `ITEM_SPECIAL_TEST_NOT_PURCHASABLE` | 422 | item create and update, CSV row error text |
| `QC_SPECIAL_TEST_REQUIRED` | 422 | check save |
