# Purchase V1.5 — Phase 2d: Error Contract, Stale-Version Normalization, and Status Guards (Design)

**Date:** 2026-09-24
**Branch:** `feature/purchase-v15-phase2`
**Source requirement:** `docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md` §"Phase 2 — Operational Hardening" lines 627-630, 637; §8.4 (lines 498-506)
**Classification:** backend-only (cross-cutting middleware + purchase guards + review)
**Sibling specs:** `2026-09-24-purchase-v15-phase-2a-payment-unpay-design.md`,
`2026-09-24-purchase-v15-phase-2b-discrepancy-report-design.md`,
`2026-09-24-purchase-v15-phase-2c-deleted-draft-audit-design.md`

---

## 1. Purpose and scope

This sub-phase closes the four cross-cutting Phase 2 tasks that the three
earlier sub-phases deliberately left alone:

```text
- normalize stale-version error;
- review permission guards;
- review activity/timeline duplication;
- harden error payload consistency.
```

and the exit criterion:

```text
- concurrency error konsisten.
```

### 1.1 The uncomfortable finding that shapes this spec

"Normalize stale-version error" is, on its own, **invisible on the wire**.

`apps/api/src/middleware/error.handler.ts` never emits the `code` field.
`AppError` carries `code` (`apps/api/src/lib/errors.ts:6`), every purchase
`ConflictError` sets it, and the handler drops it on the floor. All 14
`STALE_PURCHASE_ORDER_VERSION` codes in `po.service.ts` and all 4
`PURCHASE_PO_STALE_VERSION` codes in `receipt.service.ts` die at the HTTP
boundary.

Unifying the two code strings without fixing the handler would satisfy the
letter of the exit criterion and none of its intent: the client would still
have nothing but `status === 409` to branch on, which is exactly what
`use.po.ts:300` and `use.receipt.ts:52,59` do today.

Therefore the error-contract work is a **prerequisite** of the stale-version
work, not a sibling of it. This spec sequences them accordingly.

### 1.2 In scope

1. One error body shape across every branch of `error.handler.ts` plus
   `app.notFound`, with `code` always present.
2. One stale-version code and message across all 18 purchase call sites, via a
   shared helper.
3. `payPurchaseOrderPaymentTerm` and `cancelPurchaseOrder` converted from
   status blacklists to explicit whitelists.
4. The default Zod-failure message changed to Indonesian.
5. `apps/api/docs/ERROR_HANDLING.md` corrected to match the code.
6. Activity/timeline duplication **reviewed**; findings recorded as named debt.

### 1.3 Out of scope, with reasons

| Excluded | Reason |
|---|---|
| The 400-vs-422 Zod status split (43 vs 200 call sites) | Decision Q3. `handleApiFormError` (`apps/web/src/lib/utils/error.ts:75-76`) treats both identically and no FE code branches on them, so the inconsistency is cosmetic. A second cross-domain change in the same diff would destroy regression attribution. |
| Any code change from the activity/timeline review | Decision Q5. The review found no true duplication to remove — see §4. |
| `mapPurchaseOrderTimeline` fallback-`else` fix (A3-1 / R8) | Found during this review (§4.3). Touches a builder spanning 7 change types and 7 shared-schema variants; merits its own spec. |
| Any file under `apps/web/` | Acceptance criterion 10. No FE change is required — proven in §5.4. |
| Ten module READMEs quoting `"Validation failed"` | §2.5. Would drag six unrelated modules into a purchase diff. |
| `apps/api/src/lib/errors.ts` | Its `ValidationError` default message is dead: zero `new ValidationError()` calls without an explicit message exist in `apps/api/src`. Changing it would add diff with no effect. |

---

## 2. Section 1 — Error contract normalization

### 2.1 Current state: three shapes, not one

| Shape | Source | Body |
|---|---|---|
| 1 | `error.handler.ts:10-12` — `ValidationError` at status 400 | `{ errors }` — no `success`, no `message`, no `code` |
| 2 | `error.handler.ts:13-63` — every other branch | `{ success, error, message, requestId }` (+ `details` for 422 ValidationError) |
| 3 | `app.ts:130-141` — `app.notFound` | shape 2 + `path` + `method` |

Shape 1 is not a contract worth preserving; it is a broken one:

- **No FE code reads it.** `ApiClientError.body` is read in exactly two places,
  both in `apps/web/src/lib/utils/error.ts` (`:40`, `:77-82`), and both look for
  `details`. The 19 `.errors` hits in `apps/web` are all `row.errors` from
  import-preview payloads — a domain shape, unrelated to HTTP errors.
- **It already breaks the FE.** `handleApiFormError` accepts status 400
  (`error.ts:75-76`) and then requires `body.details`, which shape 1 never
  sends. Every 400 validation failure therefore fails to map to form fields.
- **It degrades every 400 toast.** Shape 1 has no `message`, so `apiFetch`
  (`apps/web/src/lib/api.ts:162-165`) falls back to `Request gagal (400)` for
  all 43 `validate(..., 400)` call sites.

### 2.2 Target shape

```ts
{
  success: false,
  error:   string,      // constructor name — "ValidationError", "ConflictError", …
  message: string,      // human-readable, always present
  code:    string,      // AppError.code — SCREAMING_SNAKE, always present   ← NEW
  details?: unknown,    // ValidationError only; Zod issues
  requestId?: string,
}
```

Per-branch changes:

| Branch | Now | After |
|---|---|---|
| `ValidationError` 400 (`:10-12`) | `{ errors }` | full shape; `errors` payload moves to `details`; `code: "VALIDATION_ERROR"` |
| `ValidationError` other (`:13-22`) | full minus `code` | `+ code` |
| `AppError` (`:25-35`) | full minus `code` | `+ code` from `err.code` |
| `HTTPException` (`:37-46`) | full minus `code` | `+ code: "HTTP_EXCEPTION"` |
| fallback 500 (`:55-63`) | full minus `code` | `+ code: "INTERNAL_SERVER_ERROR"` |
| `app.notFound` (`app.ts:130-141`) | shape 3 | `+ code: "NOT_FOUND"`; `path` and `method` **retained** |

`path`/`method` are kept deliberately: they are diagnostic and additive, and the
single-shape rule requires that the core fields are always present, not that no
branch may add anything.

No invented values. `ValidationError` already carries
`code = "VALIDATION_ERROR"` from its constructor (`errors.ts:39`); `code` merely
forwards what the error object already holds.

### 2.3 Stale-version unification

| | Before | After |
|---|---|---|
| Code | `STALE_PURCHASE_ORDER_VERSION` (14x, `po.service.ts`) / `PURCHASE_PO_STALE_VERSION` (4x, `receipt.service.ts:294,671,820,1075`) | **`STALE_PURCHASE_ORDER_VERSION`** |
| Message | `"Purchase Order telah berubah; muat ulang data terbaru"` / `"Versi PO sudah berubah; muat ulang data"` | **`"Versi Purchase Order sudah berubah; muat ulang data"`** |

The code is **dictated by the source document**, not chosen here.
`Adjustment_Plan.md` §8.4 (`:498-506`) names it outright:

```text
### 8.4 Normalize stale-version error

Satukan error optimistic concurrency menjadi satu contract:

STALE_PURCHASE_ORDER_VERSION

Gunakan pada seluruh Purchase mutation yang memerlukan `expected_version`.
```

It is also the majority string by count (14 sites vs 4), so the plan and the
existing code agree; only the 4 receipt sites move.

**Recorded trade-off, not a reopened decision.** `STALE_PURCHASE_ORDER_VERSION`
is the one purchase error code that does **not** carry the `PURCHASE_*` prefix
every sibling uses — `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT` (`:212`),
`PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED` (`:552`, `:986`),
`PURCHASE_RECEIPT_ALREADY_REVERSED` (`:909`),
`PURCHASE_RECEIPT_REVERSAL_TARGET_CHANGED` (`:920`). Following the plan
therefore keeps one naming outlier in the codebase. That cost is accepted: the
plan is the approved baseline, the exit criterion asks for *one* code rather
than a particular one, and nothing downstream reads either string today (R2).
The message is still normalized, since §8.4 constrains only the code.

Implementation: one shared helper, not 18 literals.

```ts
const stalePurchaseOrder = (): never => {
  throw new ConflictError(
    "Versi Purchase Order sudah berubah; muat ulang data",
    "STALE_PURCHASE_ORDER_VERSION",
  );
};
```

Exported from `po.service.ts` so `receipt.service.ts` uses the same source
rather than a string that happens to match. The `never` return type preserves
TypeScript narrowing at every existing `if (…) throw` site.

All 18 sites:
`po.service.ts:1050, 2286, 2417, 2475, 2509, 2567, 2619, 2658, 2669, 2694,
2870, 2908, 3043, 3079`; `receipt.service.ts:294, 671, 820, 1075`.

### 2.4 Default validation message

One change, at `apps/api/src/lib/validator.ts:16`:

```ts
throw new ValidationError('Validation failed', result.error.issues, statusCode);
//                         ^^^^^^^^^^^^^^^^^  →  'Validasi gagal'
```

Rationale: once §2.2 lands, 400 responses gain a `message`, so the toast moves
from the Indonesian fallback `Request gagal (400)` to the hardcoded English
`Validation failed`. That is a user-visible regression in an
otherwise-Indonesian application.

Not changed at `errors.ts:39` — that default parameter is dead (§1.3).

Corroboration that Indonesian is the expected contract: four existing frontend
tests already construct `new ApiClientError(400, "Validasi gagal", …)`
(`apps/web/src/test/lib/error.test.ts:27,79`,
`test/purchase/po/components/po-editor.test.tsx:1371`,
`test/purchase/po/components/po-actions.test.tsx:284`), while two use the
English string — the contract is already inconsistent in developers' heads.

### 2.5 `ERROR_HANDLING.md` corrections

Three factual errors in the document, corrected to match the code:

| Line | Claim | Fact |
|---|---|---|
| `:10-16` | shape `{ status: "error", message, code }` | actual shape is `{ success: false, error, message, … }`; `status: "error"` appears nowhere in the codebase |
| `:18` | "Shape dihandle oleh error middleware di `src/app.ts`" | it lives in `src/middleware/error.handler.ts`; `app.ts:29` only mounts it |
| `:33` | 422 = Zod parse failure | true, but silent about the 43 call sites that force 400 for the same condition |

The document is corrected to the code, not the reverse. The 400/422 split is
recorded explicitly as a known state rather than removed.

Ten other module READMEs quote `"Validation failed"` (`auth`, `rbac/division`,
`rbac/position`, `suppliers/fragrance/sheet` x2, `suppliers/sheet` x2, `user`,
`outlet`, `me`). They are **not** corrected here — see R5.

### 2.6 Consequences

**[Certain]** One test breaks, and should:
`apps/api/src/test/inventory/issuance/fg/issuance.routes.test.ts:323` asserts
`expect(Object.keys(body)).toEqual(["errors"])`, locking shape 1 exactly.

**[Certain]** One fix arrives free, with zero frontend edits:
`handleApiFormError` starts working for all 43 `validate(..., 400)` sites —
`po.route.ts` (14), `candidates.route.ts` (9), `issuance/rm` (6),
`issuance/fg` (6), `issuance/fg/import` (3), `forecast/rm` (3),
`receipt.route.ts` (2). Zod errors that were generic toasts become per-field
messages. This is the intent, but it is a visible behavior change and needs
browser evidence per module (R4).

---

## 3. Section 2 — Status guards: `pay` and `cancel`

### 3.1 Current state: eight whitelists, two blacklists

| Function | Line | Form | Statuses admitted |
|---|---|---|---|
| `updateDraftFinancials` | `:1048` | `!== "DRAFT"` | DRAFT |
| `transitionDraftPurchaseOrder` | `:2281` | `!== "DRAFT"` | DRAFT |
| `approvePurchaseOrder` | `:2474` | `!== "PENDING_APPROVAL"` | PENDING_APPROVAL |
| `requestPurchaseOrderCorrection` | `:2508` | `!== "PENDING_APPROVAL"` | PENDING_APPROVAL |
| `amendPurchaseOrder` | `:2560` | `!== "ORDERED" && !== "PARTIALLY_RECEIVED"` | ORDERED, PARTIALLY_RECEIVED |
| `replaceDraft` | `:2903` | `!== "DRAFT"` | DRAFT |
| `deleteDraft` | `:3074` | `!== "DRAFT"` | DRAFT |
| **`payPurchaseOrderPaymentTerm`** | **`:2657`** | **`=== "DRAFT"`** | **PENDING_APPROVAL, ORDERED, PARTIALLY_RECEIVED, RECEIVED, CANCELLED** |
| **`cancelPurchaseOrder`** | **`:2687`** | **`=== "DRAFT" \|\| === "CANCELLED"`** | **PENDING_APPROVAL, ORDERED, PARTIALLY_RECEIVED, RECEIVED** |

Two concrete holes:

- **`pay` on PENDING_APPROVAL and CANCELLED** — paying a term on a PO that was
  never approved, or one already cancelled.
- **`cancel` on PENDING_APPROVAL** — the more serious one. It writes
  `REMAINDER_CANCELLED` (`:2877`), cancels item quantities, and moves the PO to
  `CANCELLED` while `po_number` is still `null` and the `purchaseApproval` row
  is still `PENDING`. The approval workflow is bypassed entirely and the
  approval row is orphaned.

Both violate `Adjustment_Plan.md:779` ("PENDING_APPROVAL read-only"). The
`cancel` hole is a new finding; sub-phase 2a's carry-over R5 covered only `pay`.

### 3.2 Change

```ts
const MUTABLE_ORDERED_PO_STATUSES = new Set<PurchaseOrderStatusDTO>([
  "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED",
]);
```

| | Before | After |
|---|---|---|
| `pay` `:2657` | `if (po.status === "DRAFT") throw new ValidationError("Termin Purchase Order DRAFT tidak dapat dibayar")` | `if (!MUTABLE_ORDERED_PO_STATUSES.has(po.status)) throw new ValidationError("Termin Purchase Order tidak dapat dibayar pada status ini")` |
| `cancel` `:2687` | `if (po.status === "DRAFT" \|\| po.status === "CANCELLED") throw new ValidationError("Purchase Order tidak dapat dibatalkan pada status ini")` | `if (!MUTABLE_ORDERED_PO_STATUSES.has(po.status)) throw …` — **message unchanged** |

Guard position is unchanged: after `assertPurchaseOrderPermission`, before the
version check. That ordering is already pinned by tests (§3.4).

**[Guessing]** The constant is named neutrally rather than `PAYABLE_*` because
the same set governs two unrelated operations; the shared name should not imply
that cancelling is a kind of paying. Naming only — no behavioral consequence.

### 3.3 Behavior changes

| Action | Status | Now | After | Assessment |
|---|---|---|---|---|
| pay | PENDING_APPROVAL | allowed | 422 | **[Certain]** bug — violates `:779` |
| cancel | PENDING_APPROVAL | allowed | 422 | **[Certain]** bug — violates `:779`, bypasses approval |
| pay | CANCELLED | allowed | 422 | **[Guessing]** business assumption with no document backing |

The third row is labeled a guess honestly. No sentence in `Adjustment_Plan.md`
says a cancelled PO's terms may not be paid, and it is arguable both ways: a PO
may be cancelled after a down-payment term has already been transferred to the
supplier, and recording that transfer needs a path — today that path is this
button. If it turns out DP-after-cancellation must be recordable, the fix is to
add `"CANCELLED"` to the set; the whitelist makes that a one-token change.

### 3.4 Test impact — stricter than first assessed

Converting to whitelists is safe with respect to *transitions* (no test relies
on pay-on-CANCELLED or cancel-on-PENDING_APPROVAL), but **three tests assert the
message text exactly**, and the text changes because "DRAFT" leaves the
sentence:

| File | Line | Assertion |
|---|---|---|
| `po.routes.test.ts` | `:642` | `toMatchObject({ message: "Termin Purchase Order DRAFT tidak dapat dibayar" })` |
| `po.service.test.ts` | `:1760` | `{ statusCode: 422, message: "Termin Purchase Order DRAFT tidak dapat dibayar" }` |
| `po.service.test.ts` | `:1780` | same, inside a 2-case `test.each` |

Keeping the old message would avoid the edits, and is rejected: "DRAFT tidak
dapat dibayar" would lie when the rejected PO is CANCELLED.

Verified **not** broken:

- `po.routes.test.ts:523-534` — cancel from ORDERED (the PO is amended first at
  `:518`), inside the whitelist.
- `po.routes.test.ts:755` — `expect([400, 404, 422]).toContain(res.status)`.
- `po.routes.test.ts:61, 440` — RBAC 403 probes; never reach the status guard.
- The structure of `po.routes.test.ts:628-649` still holds (DRAFT still
  rejected, PO snapshot still unchanged); only the expected string moves.

### 3.5 Frontend: no change required

**[Certain]** and load-bearing for acceptance criterion 10.

- `cancel`: the button is already gated on
  `po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED"`
  (`po-detail.tsx:217`) — stricter than the backend whitelist. No button
  disappears.
- `pay`: the "Bayar" button is gated on permission only —
  `canPay = has(poPermission(po.category, "pay"))` (`po-detail.tsx:95`), with no
  status check at all (`po-payment-terms-card.tsx:8`). The FE can therefore show
  "Bayar" on a CANCELLED PO whose term is not yet PAID.

Consequence: that button becomes one that always fails. Not broken — the 422 is
caught by `setError` at `po-detail.tsx:285` and rendered — but poor UX, recorded
as R6. Gating `canPay` on status is a one-line FE fix deliberately excluded so
this sub-phase does not pull in the 10-row frontend SOP table for a single
boolean.

---

## 4. Section 3 — Activity/timeline duplication review (no code change)

### 4.1 Two audit systems running in parallel

| | `logging_activity` | `purchase_order_changes` |
|---|---|---|
| Written by | `logActivity(c, …)` in the controller | `tx.purchaseOrderChange.create` in the service |
| Timing | **after** the transaction commits | **inside** the transaction |
| On failure | swallowed silently (`activity-logger.ts:40`) | aborts the transaction |
| Content | one free-form string + CREATE/UPDATE/DELETE | structured `before`/`after` JSON + `reason` |
| Read by | global activity log page | `timeline` in the PO detail response (`po.service.ts:1196`) |

These are not pure duplicates — one is a cross-module operator trail, the other
a per-PO version history. But their coverage overlaps without a rule.

### 4.2 Coverage map — 11 activities vs 8 change types

| Action | `logActivity` | `purchase_order_changes` | Shown in FE timeline |
|---|---|---|---|
| createDraft | `:46` CREATE | — | — |
| replaceDraft | `:55` UPDATE | — | — |
| updateDraftFinancials | `:64` UPDATE | — | — |
| deleteDraft | `:73` DELETE | — | — |
| submit | `:82` UPDATE | `SUBMITTED` (`:2443`) | yes |
| approve | `:91` UPDATE | `APPROVED` (`:2493`) | yes |
| requestCorrection | `:100` UPDATE | `CORRECTION_REQUESTED` (`:2517`) | yes |
| amend | `:112` UPDATE | `AMENDED` (`:2626`) | yes |
| amend (terms portion) | — (rides on `:112`) | `PAYMENT_TERMS_AMENDED` (`:2601`) | yes |
| pay | `:121` UPDATE | `PAYMENT_TERM_PAID` (`:2670`) | yes |
| cancel | `:130` UPDATE | `REMAINDER_CANCELLED` (`:2877`) | yes |
| — | — | **`ORDERED`** (`:2443`) | **unreachable** |

Four draft actions have an activity entry and no structured version trace. One
action (`PAYMENT_TERMS_AMENDED`) has the structured trace but rides on the
generic "Purchase Order di-amend" activity message, so the global log cannot
distinguish a delivery-date amendment from a payment-term amendment.

### 4.3 New finding — `ORDERED` is a dead branch with a live hazard

**[Certain]** The Prisma enum `PurchaseOrderChangeType`
(`apps/api/prisma/schema.prisma:67-76`) has 8 values but only 7 can be born.
`ORDERED` is written at `po.service.ts:2443` via `targetStatus === "ORDERED"`,
and `transitionDraftPurchaseOrder` has exactly one production caller —
`submitPurchaseOrder` (`:2463`), which always passes `"PENDING_APPROVAL"`. The
`ORDERED` path survives only in a test helper (`po.service.test.ts:147`).

The consequence is not merely dead code. `mapPurchaseOrderTimeline`
(`:934-1018`) matches six types with `if` statements and lets **everything else
fall through** to a final branch that parses the row as `REMAINDER_CANCELLED`
(`:1005-1017`). For a hypothetical `ORDERED` row:

- `CancelledBodySchema.parse(row.before)` happens to pass, because an `ORDERED`
  row's `before` is `{ status: "DRAFT", version }` and the schema accepts any
  `PurchaseOrderStatus`; then
- `if (!row.reason?.trim()) throw new ValidationError("Timeline REMAINDER_CANCELLED wajib memiliki alasan")`
  fires, because `ORDERED` rows always carry `reason: null` (`:2444`).

The PO detail endpoint would then return 422 permanently for that PO — it could
never be opened again. The unguarded `else` is the design defect; `ORDERED` is
just its nearest trigger.

**[Likely]** No `ORDERED` row exists in production, because no route produces
one. The risk is latent, not active.

### 4.4 The commit gap

`logActivity` is called after `await poService.…` returns — after commit. Three
consequences:

1. **Transaction succeeds, log lost.** A crash between commit and `logActivity`
   records the PO change with no operator trail. Compounded by `logActivityFor`
   swallowing its own errors (`activity-logger.ts:40`).
2. **No log for failures.** When the service throws, the controller never
   reaches `logActivity`. A rejected payment attempt on a CANCELLED PO (§3.3)
   leaves no trace at all.
3. **The same module already solved this and PO does not use it.**
   `receipt.service.ts:680,1036` call `logActivityForTransaction` inside the
   transaction and return `auditLogged: true`; `receipt.controller.ts:25,47`
   log only `if (result.created && !result.auditLogged)`. The pattern is proven
   in the direct sibling of `po.service.ts`.

**[Guessing]** Whether migrating PO to that pattern is worth it — the cost is 11
handlers plus changed return types on 10 service functions, and there is no
evidence of an actual lost log in production.

### 4.5 Review conclusion: nothing to delete

No genuinely redundant pair was found. Every `logActivity` carries information
`purchase_order_changes` does not (cross-module trail, actor email, operator
verb) and vice versa. **Removing either would lose data, not remove
duplication.**

The recommendation is therefore to keep both. What needs fixing is not the
duplication but four gaps, none of which is implemented here:

| # | Finding | Severity | Proposal |
|---|---|---|---|
| A3-1 | `mapPurchaseOrderTimeline:1005` `else` fallback makes an unknown type a permanent 422 on PO detail | **high** — latent bug | separate spec: exhaustive `switch`, or skip unknown rows |
| A3-2 | Enum value `ORDERED` unreachable from any route | medium | separate spec; do not drop the enum value without a data check |
| A3-3 | `PAYMENT_TERMS_AMENDED` has no activity message of its own | low | one additional `logActivity` line |
| A3-4 | `logActivity` commit gap across 11 handlers | medium | migrate to receipt's `auditLogged` pattern |

### 4.6 Status of `Adjustment_Plan.md:629`

Satisfied **as a document, not as code**. No line of code changes because of
that plan item, and the four findings above leave as named debt. This must be
written verbatim into the completion notes; ticking the checklist line without
it would make the checklist lie.

---

## 5. Testing

Backend TDD is mandatory (`docs/conventions/testing-policy.md`).

The largest gap: **no test exercises `error.handler.ts` directly today.**
`apps/api/src/test/middleware/` contains only `permission.test.ts` and
`rate.limit.test.ts`. The contract changed in §2 is application-wide and
currently unguarded.

### 5.1 New: error-contract tests

New file: **`apps/api/src/test/middleware/error.handler.test.ts`**

A pure unit test over a minimal Hono app whose routes throw each error kind — no
database, no PO fixtures. The contract is app-wide, so its test must not ride on
the Purchase module.

| # | Case | Assertion |
|---|---|---|
| T1 | `ValidationError` at 400 | 400; `success:false`, `error:"ValidationError"`, `message`, `code:"VALIDATION_ERROR"`, `details` array; **no `errors` key** |
| T2 | `ValidationError` at 422 | 422; same shape; `details` populated |
| T3 | `ConflictError` with a custom code | 409; `code` equals the thrown code, not `"CONFLICT"` |
| T4 | `NotFoundError` default | 404; `code:"NOT_FOUND"` |
| T5 | `ForbiddenError` | 403; `code:"FORBIDDEN"` |
| T6 | `HTTPException` | original status; `code:"HTTP_EXCEPTION"` |
| T7 | plain `Error` | 500; `code:"INTERNAL_SERVER_ERROR"`; message stays generic; **no stack in the body** |
| T8 | unknown route (`app.notFound`) | 404; `code:"NOT_FOUND"`; `path` and `method` still present |
| T9 | cross-branch invariant | for T1-T8: `success`, `error`, `message`, `code` all present and correctly typed |

T9 is the point of §2.2 — one assertion that keeps "one shape" one shape. A
future branch added without `code` is caught here, not by a module test that
happens to pass through.

T7 is included although no decision demanded it: adding `code` to the 500 branch
touches the unexpected-error path, and the only thing keeping the stack out of
the body is `logger.error` (`:49-53`) rather than the response. T7 pins that adding `code`
does not also leak.

### 5.2 Mandatory edits to existing tests

| File | Line | Edit | Reason |
|---|---|---|---|
| `inventory/issuance/fg/issuance.routes.test.ts` | `:322-323` | `Array.isArray(body.errors)` → `Array.isArray(body.details)`; **delete** `expect(Object.keys(body)).toEqual(["errors"])`, replace with `expect(body.code).toBe("VALIDATION_ERROR")` | locks shape 1 exactly |
| `purchase/po/po.routes.test.ts` | `:642` | message → `"Termin Purchase Order tidak dapat dibayar pada status ini"` | text changed by §3.2 |
| `purchase/po/po.service.test.ts` | `:1760` | same | same |
| `purchase/po/po.service.test.ts` | `:1780` | same (`test.each`, 2 cases) | same |

The exact-keys assertion is deliberately **not** replaced with an updated key
list. That style of assertion is what made this contract change expensive;
rewriting it just moves the mine. T9 guards the invariant in the right place.

### 5.3 New: guard tests

In `po.service.test.ts`, following the `snapshotPurchaseOrder` pattern already
used at `:1775`:

| # | Case | Assertion |
|---|---|---|
| T10 | `pay` on PENDING_APPROVAL | 422; PO snapshot identical |
| T11 | `pay` on CANCELLED | 422; PO snapshot identical |
| T12 | `cancel` on PENDING_APPROVAL | 422; snapshot identical; **`purchaseApproval` still `PENDING`** |
| T13 | `pay` on RECEIVED | **succeeds** — proves the whitelist did not narrow too far |
| T14 | `cancel` on ORDERED (regression) | still succeeds — `po.routes.test.ts:523` covers the route path; T14 covers the service |

In `po.routes.test.ts`, one route test mirroring `:628-649`:

| # | Case | Assertion |
|---|---|---|
| T15 | `cancel` on PENDING_APPROVAL | 422; PO + approval + changes unchanged (`toEqual(before)`) |

T12 and T15 are the pair that proves the real hole. The "approval still PENDING"
assertion is not decoration — it separates "rejected" from "rejected after
damaging the approval flow".

T13 exists because whitelist conversion carries the opposite risk: it can
accidentally close a legitimate status. RECEIVED has no payment test coverage at
all today.

### 5.4 Deliberately not tested

- **Unified stale message.** No backend test asserts the stale text (grep: 0).
  No test is added to pin the string across 18 sites — that locks wording, not
  behavior. What deserves a test is that the *code* reaches the client:

  | # | Case | Assertion |
  |---|---|---|
  | T16 | `pay` with a stale `expected_version` on an ORDERED PO | 409 **and** `body.code === "STALE_PURCHASE_ORDER_VERSION"` |

  T16 is what actually demonstrates `Adjustment_Plan.md:786` ("optimistic lock
  error konsisten"), because before §2.2 that code never reached the wire.

- **The Indonesian validation message.** Covered by T1/T2 asserting `message`
  exists and is a string. Asserting the literal `"Validasi gagal"` would repeat
  the mistake §5.2 just cleaned up.

- **Frontend.** Zero new tests, zero edits. §3.5 proves no `apps/web/` file
  changes. The now-working `handleApiFormError` (§2.6) is verified by browser
  evidence, not unit tests, per `testing-policy.md` for presentation layers.

### 5.5 TDD order

```
1. T1-T9 (error.handler.test.ts, new file) → verify: red, `code` absent
2. Change error.handler.ts + app.ts notFound → verify: T1-T9 green
3. Fix issuance.routes.test.ts:322-323       → verify: green
4. validator.ts "Validasi gagal"             → verify: full BE suite green
5. T10-T15 (guards)                          → verify: red
6. Whitelist pay + cancel                    → verify: T10-T15 green
7. Fix the 3 message assertions (§5.2)       → verify: green
8. stale helper + 18 sites + T16             → verify: T16 green, suite green
9. ERROR_HANDLING.md                         → verify: no gate; human review
```

Steps 3 and 7 repair tests that the preceding step intentionally broke. That is
not a TDD violation as long as the reason is recorded — it is, in §5.2.

### 5.6 Verification gates

| Gate | Command | Relevance |
|---|---|---|
| BE tests | `bun run test` in `apps/api` | whole suite — mandatory, §2 touches global middleware |
| BE conventions | `bun run check:conventions` | R004 (`sendSuccess`) — `error.handler.ts` uses `c.json` directly and is exempt today; confirm it stays exempt |
| BE architecture | `bun run check:arch` | — |
| Typecheck | `bun run typecheck` (root, turbo) | `stalePurchaseOrder(): never`; `Set<PurchaseOrderStatusDTO>` |
| Parity | `bun run check:parity` | no new module file/directory; the new test file under `test/middleware/` is not a module |
| FE tests | `bun run test` in `apps/web` | no FE change, run to substantiate the §3.5 claim |

**[Likely]** R004 is the only gate that could surprise. `error.handler.ts` lives
in `src/middleware/`, while the R004 checker
(`scripts/conventions/r004-api-response.js`) filters on `*.controller.ts` — its
own fixture at `r004.test.ts:7` creates `user.controller.ts`. It should not
fire. Confirm during execution rather than assume.

### 5.7 Completion evidence

- full `bun test` output for `apps/api` (not only touched files)
- output of the other five gates
- one `curl` per error shape — 400, 409, 404, 500 — showing `code` in the body
- explicit note that A3-1 through A3-4 leave as named debt, not as completed work

---

## 6. Risks

| # | Risk | Severity | Evidence / mitigation |
|---|---|---|---|
| **R1** | `error.handler.ts` is app-wide; one mistake affects every endpoint | **high** | purely additive except the 400 branch. T9 plus the full BE suite, not just touched files |
| **R2** | An undetected consumer reads `body.errors` | low | FE grep: 0 readers of `ApiClientError.body.errors`; the 19 `.errors` hits are `row.errors` import previews. BE tests: 1 (`issuance.routes.test.ts:322`). e2e script reads no body keys |
| **R3** | `pay` on a CANCELLED PO becomes rejected — business assumption without document backing | medium | **[Guessing]**. Reversible by adding `"CANCELLED"` to the set if DP-after-cancellation must be recordable |
| **R4** | 43 forms start showing per-field errors that were previously silent | medium | intended, but user-visible across 7 route files. Needs browser evidence per module, not just a green suite |
| **R5** | 10 module READMEs quote `"Validation failed"`, no longer returned | low | named documentation debt (§2.5). Only `ERROR_HANDLING.md` corrected here |
| **R6** | "Bayar" still renders on a CANCELLED PO and now always fails | low | `canPay` (`po-detail.tsx:95`) checks permission only. The 422 is caught and displayed — poor, not broken. One-line FE fix, out of scope by criterion 10 |
| **R7** | The shared stale helper changes 18 call sites at once | low | no BE test asserts the text; `never` preserves narrowing at each `if (…) throw` |
| **R8** | `mapPurchaseOrderTimeline` `else` fallback turns an unknown type into a permanent 422 on PO detail | **high, latent** | found in §4.3, **not fixed here**. No route produces `ORDERED`, so it is not active in production |

R8 is the heaviest risk identified in this sub-phase and the only one left
unaddressed. Fixing it means changing a timeline builder spanning 7 types and 7
shared-schema variants — worth its own spec, and folding it in would mix three
change domains in one diff. That trade-off is arguable; pulling it in costs one
additional design section.

---

## 7. Explicit carry-over

| Origin | Content | Status |
|---|---|---|
| **Q3** | 43 `validate(…, 400)` vs ~200 defaulting to 422 — Zod status inconsistency across 7 files | deferred. `handleApiFormError:75-76` treats both identically and no FE code branches on them, so the impact is cosmetic. Candidate for a separate spec |
| **Q5 / §4** | A3-1 timeline `else` fallback (= R8), A3-2 unreachable `ORDERED`, A3-3 `PAYMENT_TERMS_AMENDED` without its own activity, A3-4 commit gap across 11 handlers | review complete, **zero lines of code changed**. `Adjustment_Plan.md:629` satisfied as a document, not as code |
| **§2.5** | 10 module READMEs quoting the old message | not corrected |
| **§3.5** | Status gating for `canPay` on the frontend | not corrected |
| **2a R5** | `pay` guard on PENDING_APPROVAL | **resolved here** (§3.2), and extended: the same hole in `cancel` was found and closed |

---

## 8. Acceptance criteria

1. Every error response from every endpoint carries `success`, `error`,
   `message`, `code` — proven by T9 across eight branches.
2. The `ValidationError` 400 branch no longer returns `{ errors }`; the issue
   payload is in `details`.
3. `app.notFound` returns `code: "NOT_FOUND"` with `path` and `method` retained.
4. All 18 stale sites throw `STALE_PURCHASE_ORDER_VERSION` with one identical
   message, through one shared helper — the code named by
   `Adjustment_Plan.md:503`.
5. Clients receive `code: "STALE_PURCHASE_ORDER_VERSION"` on 409 — proven by T16.
   This is what satisfies `Adjustment_Plan.md:786`.
6. Automatic Zod failures carry `"Validasi gagal"`; call-site custom messages
   are unchanged.
7. `pay` is accepted only on ORDERED / PARTIALLY_RECEIVED / RECEIVED — T10, T11, T13.
8. `cancel` is accepted only on ORDERED / PARTIALLY_RECEIVED / RECEIVED — T12, T14, T15.
9. A rejected `cancel` on PENDING_APPROVAL leaves no side effects and the
   approval row stays `PENDING` — T12, T15.
10. Zero files under `apps/web/` are changed.
11. Zero database schema changes, zero migrations.
12. Zero HTTP status codes change; only response bodies.
13. Four existing test assertions are updated (§5.2), each with its reason recorded.
14. Six gates green (§5.6), including the full BE suite and the full FE suite.
15. The four carry-overs in §7 are written explicitly into the completion notes.

16. `Adjustment_Plan.md` §8.4 and the shipped code name the same string; no
    document is left contradicting behavior.

Criteria 10 and 11 are the scope fence: violating either means this is no longer
the approved sub-phase. Criterion 10 is also what lets the frontend SOP table be
declared N/A with a reason rather than omitted.

---

## 9. File change summary

| File | Nature |
|---|---|
| `apps/api/src/middleware/error.handler.ts` | core — five branches |
| `apps/api/src/app.ts` | one line in `notFound` |
| `apps/api/src/lib/validator.ts` | one string |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | stale helper + 14 sites + 2 guards |
| `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts` | 4 stale sites |
| `apps/api/docs/ERROR_HANDLING.md` | three factual corrections |
| `apps/api/src/test/middleware/error.handler.test.ts` | **new** — T1-T9 |
| `apps/api/src/test/purchase/po/po.service.test.ts` | T10-T14, T16 + 2 updated assertions |
| `apps/api/src/test/purchase/po/po.routes.test.ts` | T15 + 1 updated assertion |
| `apps/api/src/test/inventory/issuance/fg/issuance.routes.test.ts` | 1 updated assertion |

Ten files, zero migrations, zero frontend files. `apps/api/src/lib/errors.ts` is
**not** touched (§1.3).

---

## 10. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | N/A | No request or response schema is added or changed. The error body is produced by middleware, not by a Zod contract, and no endpoint's payload shape changes. `packages/shared` is untouched. |
| Schema 4-pair + Iron Law (R005) | N/A | No new endpoint and no new schema family; nothing to pair. |
| Mutation handler logActivity (R002) | Yes | All 11 `logActivity` calls in `po.controller.ts:46-130` are kept exactly as they are. §4 reviews them and explicitly changes nothing; the commit gap leaves as debt A3-4 rather than being silently restructured. |
| ≥2 mutations → $transaction (R003) | Yes | No mutation is added, removed, or moved. The `pay` and `cancel` guards stay inside the existing `prisma.$transaction`, in the same position relative to `lockPurchaseOrder` and the version check, so transaction boundaries are unchanged. |
| Single mutation try/catch (R007) | N/A | No new Prisma mutation is introduced. The changed lines are guards and thrown errors, not writes. |
| ApiResponse not c.json (R004) | Yes | No controller changes. `error.handler.ts` uses `c.json` directly, as it does today — the R004 checker filters on `*.controller.ts` (fixture: `r004.test.ts:7`), so middleware is outside its scope. §5.6 records this as the one gate to confirm rather than assume. |
| Route default export (R006) | N/A | No route file is modified; `po.route.ts` and `receipt.route.ts` are untouched. |
| DB-isolation — only service touches prisma (D1) | Yes | The stale helper and both guards live in `po.service.ts`; the helper is imported by `receipt.service.ts`, service-to-service within the same module. No Prisma call moves toward a controller or middleware. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | `receipt.service.ts` already imports from its parent `po.service.ts` (e.g. `lockPurchaseOrder`); `stalePurchaseOrder` follows the same existing direction and creates no new edge, hence no new cycle. `error.handler.ts` remains a leaf that imports only `lib/errors` and `lib/logger`. |
| Index design (backend-database) | N/A | No table, column, or index changes (acceptance criterion 11). |
| Raw SQL safety (backend-service §B) | N/A | No raw SQL is added. The existing `lockPurchaseOrder` query (`po.service.ts:485-499`) is unchanged and already parameterized. |
| HTTP status codes (backend-controller-routes) | Yes | Acceptance criterion 12: zero status codes change. The 422s from the widened guards are the same status the narrower guards already returned for DRAFT; only the set of statuses reaching them widens. Body contents change, status semantics do not. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | `stalePurchaseOrder(): never` preserves narrowing at all 18 `if (…) throw` sites without casts. `MUTABLE_ORDERED_PO_STATUSES` is typed `Set<PurchaseOrderStatusDTO>`, so an invalid status is a compile error. The `code` field forwards `AppError.code`, already typed `string`; no `any` and no widening in the handler. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | N/A | No schema is written. §1.3 defers the 400/422 status question, which is the only validation-boundary concern in range, and no coercion is introduced anywhere. |
| Testing — unit + integration (backend-testing) | Yes | §5 — T1-T9 unit-test the error contract with no database, T10-T16 are service/route integration tests over real fixtures, and §5.5 orders them test-first per `testing-policy.md`. §5.2 records every edited legacy assertion with its reason. |
| Import pipeline (backend-import-pipeline) | N/A | No queue, worker, or bulk import. |
| Export CSV (backend-export-csv) | N/A | No export surface. |

---

## 11. Frontend SOP Compliance

**Not applicable — no file under `apps/web/` is created or modified.**

Stated explicitly rather than left as an empty table. The frontend SOP
(`docs/conventions/frontend-sop-design-rules.md`) governs design-time work under
`apps/web/`; this sub-phase is backend-only, and acceptance criterion 10
enforces it. §3.5 proves the claim rather than asserting it: the cancel button is
already gated more strictly than the new backend whitelist
(`po-detail.tsx:217`), and `handleApiFormError` already accepts the shape the
backend starts sending (`lib/utils/error.ts:75-82`).

Two frontend consequences are recorded as debt rather than work: R4 (43 forms
begin surfacing per-field validation errors — intended, but needing browser
evidence) and R6 (`canPay` lacks a status gate). When either is addressed, that
sub-phase carries its own complete 10-row frontend SOP table.

---

## 12. Handoff

### Required skills per layer

| Work | REQUIRED SKILL |
|---|---|
| `error.handler.ts`, `app.ts` notFound, `validator.ts` | `backend-controller-routes`, `backend-type-safety` |
| `po.service.ts` stale helper + guards, `receipt.service.ts` stale sites | `backend-service`, `backend-type-safety` |
| Guard semantics review | `rbac-permissions` (guards sit directly after `assertPurchaseOrderPermission`) |
| `error.handler.test.ts`, guard tests, updated assertions | `backend-testing` |
| `ERROR_HANDLING.md` | `module-documentation` |
| Post-implementation gate | `backend-code-review`, then `backend-security-review` (the error body now exposes a `code` on every response, including 500) |

### Sequencing note

§5.5 is binding: the error-contract change (steps 1-2) must land before the
stale-version unification (step 8), because T16 — the test that actually proves
`Adjustment_Plan.md:786` — cannot pass until `code` reaches the client.

### What this sub-phase does not close

`Adjustment_Plan.md:629` ("review activity/timeline duplication") is closed by
review, not by code. A3-1 through A3-4 (§4.5) and the Q3 deferral (§7) are named
debt. A3-1/R8 is a high-severity latent bug and should be scheduled next, ahead
of A3-2, A3-3, and A3-4.
