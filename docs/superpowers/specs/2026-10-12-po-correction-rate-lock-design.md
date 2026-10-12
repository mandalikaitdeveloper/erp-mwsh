# PO Correction Redesign + Rate/Price Lock on Approval — Design

- **Date:** 2026-10-12
- **Branch:** `feature/po-correction-rate-lock` (base `main` @ `dab87c4c`)
- **Status:** Design approved section-by-section in brainstorming; written spec pending user review
- **Scope:** `packages/shared`, `apps/api` (purchase/po), `apps/web` (purchase/po), Prisma schema + migration, purchase docs

## 1. Problem

The Purchase Order (PO) correction flow added in Purchase v1.5 phase 1
(`docs/superpowers/specs/2026-09-22-purchase-v15-phase-1-approval-design.md`
§4.6/§4.8) does not attach a correction to the thing being corrected:

1. The approver dialog (`request-correction-dialog.tsx`) collects only a scope
   (raw enum codes), a free-text `target_id` (a UUID the user cannot see) and a
   text reason. It never sends `field`, `previous_value` or `suggested_value`,
   so the corrections card always shows "Seluruh bagian" and the
   `previous → suggested` arrow is dead.
2. Draft save deletes and recreates all items, charges and payment terms with
   new ids (`po.service.ts` draft replace and `createChargesAndPaymentTerms`),
   so any stored `target_id` is orphaned after the first save.
3. Clearing the target input sends `null`, which the shared schema
   (`target_id` optional, not nullable) rejects; the form cannot submit.
4. `field` allows 255 chars in Zod but the column is `VarChar(100)` (500 instead of 400).
5. Resubmit marks every OPEN correction ADDRESSED regardless of whether
   anything changed.
6. The editor (drawer/page) has no awareness of corrections; the detail card
   is covered by the edit drawer.
7. The list badge counts only structured rows through an item join: a
   reason-only correction (the common case) and a PO with zero items show no badge.
8. Corrections render twice on detail (corrections card + approval history)
   with different labels.

Separately, PO money is not fully historical: the exchange rate is whatever the
client sent when the draft was saved, approval never touches it, and items store
only `unit_price` in PO currency (no IDR snapshot). The business needs every
approved PO to keep its negotiated price, currency and rate so that later price
movement per RM can be analysed per PO.

## 2. Goals

1. A correction is a **separate proposal** (same concept as the RM Work Order
   candidate correction): the approver never mutates PO data; each correction
   keeps its own data and status.
2. Structured corrections attach to real PO rows:
   - item → `ordered_qty` (total per line) and `unit_price`;
   - payment term → `percent_of_total` and `due_date`;
   - charge → `fixed_amount` or `percent_value` (matching the charge type).
3. The creator sees each suggestion next to the field it targets in the editor,
   can apply it with one click, and is free to disagree.
4. Resubmit freezes a per-correction outcome (`APPLIED | CHANGED | UNCHANGED | REMOVED`)
   that the next approver sees. Resubmit is never blocked.
5. On approval the server locks currency, price, exchange rate (latest master
   snapshot) and recomputes/freezes every amount in PO currency and IDR
   (header, items, charges, payment terms). Approved POs are historical.

## 3. Non-goals

- Price-trend report (separate spec later; this spec only lays the data).
- Structured corrections for header fields (supplier, warehouse, PO date,
  expected delivery, notes, currency). The mandatory general reason covers them.
- Approver editing the PO directly.
- Blocking approval on a stale (>26 h) exchange rate — warning only.
- Re-locking rates of POs already ORDERED before this change.
- Changing the delete-and-recreate persistence of draft children.
- The Forecast RM Work Order edit/delete permission report (parked; needs symptom evidence).

## 4. Decisions (from brainstorming)

| # | Decision |
|---|---|
| D1 | Correction = separate proposal; original PO data untouched by the approver. |
| D2 | Item corrections target total `ordered_qty` per line (not per WO allocation/manual split) and `unit_price`. |
| D3 | Header is not a structured correction target. |
| D4 | Term/charge anchors = `sort_order` + server snapshot of the previous value (approach A). Item anchor = `rm_id` (unique per PO). |
| D5 | Add item IDR snapshot columns + backfill; trend report out of scope. |
| D6 | Lock happens at approval. DRAFT/PENDING amounts are live estimates. |
| D7 | Approval locks the latest master exchange-rate snapshot; the approve dialog previews the rate and totals before confirm. |
| D8 | Resubmit not blocked; outcomes frozen and shown to the next approver. |
| D9 | Data model: extend `purchase_approval_corrections` (approach A). Legacy rows stay read-only as "Koreksi (format lama)". |

## 5. Design

### 5.1 Approver flow — Minta Koreksi

Trigger unchanged: **Minta Koreksi** on a `PENDING_APPROVAL` PO, category
`approve` key, creator/submitter forbidden (separation of duties, existing
check in `requestPurchaseOrderCorrection`).

Dialog (rewritten `request-correction-dialog.tsx`):

- General reason — required (unchanged rule).
- Sections listing the PO's real rows, read-only, each with an **Usulkan** toggle:
  - **Baris Item:** RM code + name, qty + UoM, unit price + currency →
    inputs: suggested qty, suggested unit price, note.
  - **Termin Pembayaran:** `#n`, %, due date → inputs: suggested %, suggested due date, note.
  - **Biaya Tambahan:** `#n`, label, type, value → input matching the type
    (nominal or %), note. Charge type cannot be changed.
- Each filled field becomes one correction row. Per-row note optional (≤ 500).
  Sending only the general reason stays valid.
- Client validation: suggestion ≠ current value; existing precision rules
  (qty/price 2 decimals, % 0.01–100 with 2 decimals); one suggestion per
  (anchor, field). The 100 % term total is **not** enforced on suggestions
  (the editor enforces it when the creator saves).

Server (`requestPurchaseOrderCorrection`, PO locked `FOR UPDATE`, one transaction):

1. Status `PENDING_APPROVAL`, `expected_version` match (409), separation of duties (403).
2. Resolve anchors against current rows: item via `rm_slug` → `rm_id` present
   in this PO; term/charge via `sort_order` present.
   Missing → 400 `PURCHASE_CORRECTION_ANCHOR_NOT_FOUND`.
3. Field/type check (e.g. `percent_value` on a FIXED charge) → 400 `PURCHASE_CORRECTION_FIELD_MISMATCH`.
4. `previous_value` read from the DB row. Suggestion equal to it → 400 `PURCHASE_CORRECTION_NO_CHANGE`.
5. Write corrections (`createMany`), approval decision `CORRECTION_REQUESTED`,
   PO → `DRAFT` with `version + 1`, `CORRECTION_REQUESTED` change row (existing behaviour).

### 5.2 Creator flow — editor and detail

Active corrections = corrections of the latest approval whose decision is
`CORRECTION_REQUESTED`, while the PO is `DRAFT`.

**Panel "Koreksi dari Approver"** at the top of the editor (edit drawer,
`po-edit` page, and the charges/terms subform drawer): submission number,
approver, general reason, and one row per correction:
`anchor label · field · previous → suggested · live state · [Terapkan]`.
Live state uses the shared `resolveCorrectionOutcome()` against current form
values, so what the creator sees equals what resubmit will freeze. Collapsible;
cannot be dismissed while any row is not APPLIED/REMOVED.

**Inline chips** under the targeted inputs (item qty/price, term %/due date,
charge value): `Usulan approver: 80 (sebelumnya 100) · note [Terapkan]`, with a
warning border until the value matches.

- **Terapkan** only sets the form value; nothing persists until Simpan.
- Applying a price suggestion when `override_reason` is empty pre-fills
  "Sesuai koreksi approval #<n>" (editable). Existing override validation
  stays. `sync_master_price` untouched.
- Term/charge chips follow the current position (`sort_order` = index). If the
  charge type at that position changed, the chip shows "tidak bisa diterapkan".
  Rows whose anchor no longer exists appear only in the panel, with their snapshot.

**Detail page:**

- Corrections card rewritten: Indonesian labels, RM/term/charge labels (no
  UUIDs), `previous → suggested`, live state; shows **active** corrections only.
- Lines / payment terms / charges tables mark corrected rows with a small
  "Dikoreksi" marker.
- Approval history keeps the full per-submission list with frozen outcomes.
  The duplicate `OPEN` label is removed.

**List:** badge **"Perlu Koreksi"** for every `DRAFT` PO whose latest approval
is `CORRECTION_REQUESTED` (reason-only included; no item join).

**Legacy rows:** shown read-only in approval history as "Koreksi (format lama)";
no chip, no Terapkan, no outcome.

### 5.3 Resubmit and outcome

In `transitionDraftPurchaseOrder` (same transaction, PO locked), replacing the
blanket `updateMany OPEN → ADDRESSED`:

1. Load OPEN corrections of the PO and the current item (by `rm_id`), term and
   charge (by `sort_order`) rows from the DB.
2. For each structured correction compute `resolveCorrectionOutcome(correction, currentRows)`:

| Outcome | Rule |
|---|---|
| `APPLIED` | current value = `suggested_value` (decimals compared at 2-dp column precision; dates by calendar day) |
| `CHANGED` | current ≠ previous and ≠ suggested; also when the charge type changed so the field no longer applies |
| `UNCHANGED` | current = `previous_value` |
| `REMOVED` | anchor not found |

3. Persist `outcome`, `outcome_value` (actual value; `null` for REMOVED),
   `status = ADDRESSED`, `addressed_at`. Rows are immutable afterwards.
4. Legacy rows: `ADDRESSED`, `outcome = null` (current behaviour).

Resubmit is never blocked by outcomes. A 409 rolls back and writes nothing.

Next approver sees "Hasil koreksi pengajuan #n" in detail and in the
approve/correction dialogs, with `UNCHANGED`/`CHANGED` highlighted as warning.
A new correction request starts a fresh set on the next submission.
Draft delete keeps cascading corrections (existing).

### 5.4 Lock on approval + IDR snapshot

**Draft/pending:** every draft save also computes item `unit_price_idr`,
`line_total`, `line_total_idr` using the draft rate (estimate). UI labels
amounts "Estimasi (kurs belum dikunci)".

**Approval** (`approvePurchaseOrder`, after PO + items are locked, same transaction):

1. Currency = `po.currency` (not re-read from supplier).
2. Non-IDR: latest `ExchangeRateHistory` snapshot (ordered by `fetched_at`
   desc) whose column for the PO currency is `> 0`. Validity is **per
   currency** — unlike the Work Order lock's `VALID_SNAPSHOT_WHERE`, a null/0
   value for another currency (e.g. `jpy_sell`) does not disqualify a snapshot
   for a USD PO. None → 400 `PURCHASE_EXCHANGE_RATE_UNAVAILABLE`.
   IDR: rate 1, no FK.
3. `expected_exchange_rate_history_id` from the body must equal the resolved
   snapshot id (both `null` for IDR) → else 409 `PURCHASE_EXCHANGE_RATE_CHANGED`.
4. Write `exchange_rate`, `exchange_rate_date` (= `fetched_at`), `exchange_rate_history_id`.
5. Keep `unit_price` and `ordered_qty`. Recompute with the locked rate using the
   existing helpers (`calculatePurchaseOrderTotals`,
   `calculatePurchaseOrderPaymentTerms`): item `unit_price_idr`,
   `line_total`, `line_total_idr`; charge `amount`/`amount_idr`
   (percent charges recomputed from subtotal); term `amount`/`amount_idr`;
   header subtotal/total (PO currency + IDR).
6. `APPROVED` change row records the locked rate and snapshot id.

Stale snapshot (> `STALE_THRESHOLD_MS`, 26 h): approval allowed; preview shows a warning.

**Approve dialog** calls `GET /purchase/po/:slug/approval-preview` and shows the
rate to lock (`fetched_at`, stale flag) and server-computed totals in PO
currency and IDR with the delta versus the draft estimate. On 409 rate-changed
the dialog reloads the preview.

**After ORDERED:** price, currency, rate and line snapshots are historical.
Later supplier master price or rate changes never affect the PO. Quantity
cancellation and payment-term amend keep using the locked rate (existing);
line snapshots are not overwritten; header totals follow cancellations as today.

**Writers:** every path that writes items (draft create, draft replace,
approval lock) sets the three snapshot columns. **Readers** fall back to
`round2(ordered_qty × unit_price)` (× `exchange_rate`) when a column is null —
only rows written by the previous API between `migrate deploy` and the new API
start can be null.

**Backfill:** migration fills item `unit_price_idr`, `line_total`,
`line_total_idr` for all existing POs from stored `unit_price`, `ordered_qty`,
`exchange_rate` using the same rounding as `calculatePurchaseOrderTotals`.
Existing ORDERED POs keep their stored rate; `exchange_rate_history_id` stays `null`.

### 5.5 Contract (`@erp/shared`)

Files: `src/enums.ts`, `src/purchase/approval/approval.schema.ts`,
`src/purchase/po/po.schema.ts`, new pure module
`src/purchase/approval/correction-outcome.ts` (+ tests).

1. **`RequestPurchaseOrderCorrectionSchema`** (breaking; FE + BE ship together):
   ```ts
   {
     expected_version: number,
     reason: string,            // required, trim, 1..500
     corrections?: Array<       // discriminated by scope + field, max 100
       | { scope: "PO_ITEM";      rm_slug: string;    field: "ordered_qty" | "unit_price";     suggested_value: number; reason?: string | null }
       | { scope: "PAYMENT_TERM"; sort_order: number; field: "percent_of_total";               suggested_value: number; reason?: string | null }
       | { scope: "PAYMENT_TERM"; sort_order: number; field: "due_date";                       suggested_value: Date;   reason?: string | null }
       | { scope: "CHARGE";       sort_order: number; field: "fixed_amount" | "percent_value"; suggested_value: number; reason?: string | null }
     >
   }
   ```
   Strict objects; no `previous_value`, `target_id` or `PO_HEADER` accepted;
   duplicate (anchor, field) rejected via `superRefine`; precision rules reuse
   the PO input schemas' rules. No `z.coerce`.
2. **Enums:** `PurchaseApprovalCorrectionField`
   (`ordered_qty | unit_price | percent_of_total | due_date | fixed_amount | percent_value`)
   and `PurchaseApprovalCorrectionOutcome` (`APPLIED | CHANGED | UNCHANGED | REMOVED`).
   `PO_HEADER` stays in the scope enum for reading legacy rows.
3. **`ResponsePurchaseApprovalCorrectionSchema`** adds `anchor_rm_slug`,
   `anchor_sort_order`, `anchor_label`, `outcome`, `outcome_value`,
   `is_legacy`; `field` typed as the enum or `null`; `reason` becomes nullable
   (per-row note optional; legacy rows always have one).
4. **Pure functions** `resolveCorrectionOutcome()` and `compareCorrectionValue()`
   used by the BE (resubmit) and the FE (live state).
5. **`RequestPurchaseOrderApproveSchema`** adds
   `expected_exchange_rate_history_id: string | null` (required key). The approve
   route switches from the generic `versionSchema` to this schema.
6. **New** `ResponsePurchaseOrderApprovalPreviewSchema`: `{ currency,
   exchange_rate, exchange_rate_history_id, fetched_at, stale, subtotal_amount,
   subtotal_amount_idr, total_amount, total_amount_idr, draft_total_amount_idr }`.
7. **PO response:** item adds `unit_price_idr`, `line_total`, `line_total_idr`;
   header adds `exchange_rate_history_id`, `rate_locked` (true when status is
   not `DRAFT` / `PENDING_APPROVAL`).
8. **List DTO:** `open_correction_count` replaced by `correction_requested: boolean`.

### 5.6 API and RBAC

| Endpoint | Change | Permission |
|---|---|---|
| `POST /purchase/po/:slug/request-correction` | new body (5.5-1) | category `approve` (unchanged) |
| `POST /purchase/po/:slug/submit` | freezes outcomes | `order` (unchanged) |
| `GET /purchase/po/:slug/approval-preview` | **new**, 200 | category `approve` (`requireAnyPerm(...approvePermissions)` at route + `assertPurchaseOrderPermission(..., "approve")` in service) |
| `POST /purchase/po/:slug/approve` | body adds `expected_exchange_rate_history_id`; locks rate + amounts | category `approve` (unchanged) |
| `GET /purchase/po`, `GET /purchase/po/:slug` | DTO additions (5.5-3, 7, 8) | `read` (unchanged) |

No new permission keys. Separation of duties unchanged.

Errors:

| Code | HTTP | When |
|---|---|---|
| `PURCHASE_CORRECTION_ANCHOR_NOT_FOUND` | 400 | `rm_slug` / `sort_order` not in the PO |
| `PURCHASE_CORRECTION_NO_CHANGE` | 400 | suggestion equals current value |
| `PURCHASE_CORRECTION_FIELD_MISMATCH` | 400 | field not applicable to the anchor (charge type) |
| `PURCHASE_EXCHANGE_RATE_CHANGED` | 409 | snapshot differs from the previewed one |
| `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` | 400 | no master rate for the PO currency |
| existing stale version | 409 | unchanged |
| existing separation of duties | 403 | unchanged |

### 5.7 Database

Additive migration `po_correction_rate_lock`:

- `PurchaseApprovalCorrection`: `anchor_rm_id String? @db.VarChar(36)` (FK →
  `RawMaterial`, `onDelete: Restrict`), `anchor_sort_order Int?`,
  `outcome PurchaseApprovalCorrectionOutcome?`, `outcome_value Json?`;
  enum `PurchaseApprovalCorrectionOutcome`. `reason` becomes nullable (per-row
  note optional). `field` stays `VarChar(100)`; the contract restricts it to
  the enum values. Existing `@@index([purchase_approval_id, status])` covers the
  OPEN lookup on resubmit; add `@@index([anchor_rm_id])` for the FK.
- `PurchaseOrder`: `exchange_rate_history_id String?` (FK → `ExchangeRateHistory`,
  `onDelete: Restrict`) + `@@index([exchange_rate_history_id])`.
- `PurchaseOrderItem`: `unit_price_idr`, `line_total`, `line_total_idr`
  `Decimal(18,2)` **nullable**, backfilled in the same migration. They are not
  made `NOT NULL`, so the API version still running during `migrate deploy`
  keeps writing drafts (rollout compatibility; plan review F1).
- List badge: list `findMany` includes the latest approval per PO
  (`approvals: { orderBy: { submission_no: "desc" }, take: 1 }`), covered by the
  existing `@@unique([purchase_order_id, submission_no])`.

## 6. Testing

Per `docs/conventions/testing-policy.md`: backend TDD mandatory; frontend TDD
for shared contracts, service, hooks and logic; presentation via browser.

| Layer | Tests |
|---|---|
| shared | request schema union/precision/duplicates/rejected legacy fields; `resolveCorrectionOutcome` 4 outcomes × 3 scopes, 2-dp decimals, day-level dates, charge-type change → CHANGED |
| API request-correction | anchors valid/missing, `previous_value` from DB not client, NO_CHANGE, FIELD_MISMATCH, 403 SoD, 409 version, PO → DRAFT atomically |
| API resubmit | outcomes frozen; UNCHANGED does not block; legacy → ADDRESSED/null; 409 writes nothing |
| API approve lock | non-IDR rate + FK + all IDR amounts recomputed; unit_price/qty unchanged; IDR rate 1/FK null; 409 rate changed; 400 unavailable incl. JPY null; stale allowed |
| API history | master price/rate change after ORDERED leaves PO untouched; cancellation uses locked rate, line snapshots kept |
| API preview + list | preview 401/403/200, totals equal the approve result; `correction_requested` true for reason-only and zero-item POs |
| Migration | backfill matches formula on sampled rows in the test DB |
| web service/hooks | correction payload, approve with snapshot id, 409 rate → preview reload |
| web logic | correction ↔ form-row matching (item by `rm_slug`, term/charge by index); Terapkan sets value + price override reason |
| Browser | correction dialog, editor panel + chips, detail card, approval history outcomes, approve dialog rate, list badge; desktop + mobile |

Gates: typecheck, check, test, build, `check:security` with security-review evidence (auth, transactions, money).

## 7. Rollout

- `prisma migrate deploy` in production first — safe with the current API
  running (additive nullable columns, backfill, `reason` relaxed).
- Then deploy the new API and web together (the final correction/approve
  contract is breaking between web and API). Implementation follows
  expand → migrate → contract so every intermediate commit stays green.
- Backfill runs inside the migration; verify on a production snapshot count.
- Docs: `docs/App/purchase/PRD.md` and `business-flow.md` (correction rules,
  approval lock, endpoints/errors), CHANGELOG.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Recompute at approval touches core money transactions | reuse existing calculation helpers; integration tests compare preview vs approve vs persisted values |
| Breaking correction contract | single PR, shared contract committed first, both tracks consume the same commit |
| Rate changes between preview and approve | `expected_exchange_rate_history_id` → 409 + preview reload |
| Backfill rounding differs from runtime | backfill uses the same rounding rule; tested on sampled rows |
| Component size growth (`po-detail.tsx` 383, `po-editor.tsx` 383, `po-line-editor.tsx` 330 lines) | extract correction panel/chip/card into new components; keep files ≤ 400 |

## 9. SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | All request/response/preview/enum schemas in `packages/shared`; `apps/api/.../po/po.schema.ts` already `export *` from shared; no local wire schemas |
| Schema 4-pair + Iron Law (R005) | yes | Adds `Request…Correction`, `Request…Approve`, `Response…ApprovalPreview`, `Response…Correction` pairs; no `RequestCreate*/Update*` exports |
| Mutation handler logActivity (R002) | yes | `request-correction`, `submit`, `approve` handlers keep/extend `logActivity`; preview is GET (none) |
| ≥2 mutations → $transaction (R003) | yes | correction request, resubmit outcome freeze, approval lock each run in the existing `prisma.$transaction` with `FOR UPDATE` locks |
| Single mutation try/catch (R007) | yes | no new standalone single mutation outside a transaction; any added one maps P2025/P2002 via `prisma-errors.ts` |
| ApiResponse not c.json (R004) | yes | new preview handler uses `sendSuccess` |
| Route default export (R006) | yes | `po.route.ts` keeps default export; new route registered there |
| DB-isolation — only service touches prisma (D1) | yes | snapshot lookup, recompute, outcome freeze live in `po.service.ts` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | pure outcome logic in `@erp/shared` (no cross-feature service import); exchange-rate snapshot read via Prisma in the PO service, not by importing the exchange-rate service |
| Index design (backend-database) | yes | `@@index([anchor_rm_id])`, `@@index([exchange_rate_history_id])`; resubmit lookup uses existing `[purchase_approval_id, status]`; badge uses existing unique `[purchase_order_id, submission_no]` |
| Raw SQL safety (backend-service §B) | yes | list badge rewrite uses tagged `Prisma.sql` with typed rows; no `$queryRawUnsafe` |
| HTTP status codes (backend-controller-routes) | yes | 200 reads/actions as today, 400 validation codes, 403 SoD, 409 version/rate change; no manual 500 |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | `outcome_value`/`suggested_value` parsed through shared Zod schemas on read and write; `Prisma.TransactionClient` everywhere |
| No z.coerce.* (R009/F007) | yes | strict `z.number()`; `due_date` via shared `zDate` |
| Testing — unit + integration (backend-testing) | yes | §6 API rows: service unit + `app.request` route integration incl. 401/403 |
| Import pipeline (backend-import-pipeline) | N/A | no file import |
| Export CSV (backend-export-csv) | N/A | no export |

## 10. SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety (F001) | yes | DTOs from `@erp/shared`; RHF `Control<FormType>`; no `any` |
| Return type `unknown` (F006) | yes | helpers return typed correction-state DTOs |
| Mutation-hook naming (F002) | yes | mutations stay in `useActionPurchaseOrder`; preview is a query hook |
| Component ≤400 lines (F003, advisory) | yes (advisory) | new `po-correction-panel.tsx`, `po-correction-chip.tsx`, rewritten corrections card; `po-detail`/`po-editor`/`po-line-editor` stay ≤ 400 |
| useMutation explicit generic (F004) | yes | `requestCorrection`/`approve` mutations keep `<Response, ApiClientError, Request>` generics |
| No schema mirror (F005, BLOCKING) | yes | dialog form uses the shared request schema (form-only fields via `.extend()` in `po.form.schema.ts` if needed) |
| No z.coerce.* (F007, BLOCKING) | yes | inputs converted to numbers/dates before `apiFetch` |
| No cross-feature .service.ts import (FS1) | yes | everything inside `features/purchase/po` |
| Layer direction (FL1-FL3) | yes | service → queries (`approval-preview` query options) → hooks → components |
| Leaf-prefix naming (FN1) | yes | `po-correction-*.tsx`, no dotted compounds |
