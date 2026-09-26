# Purchase — Amend Activity Message for Payment-Term Amendments (Design)

**Date:** 2026-09-24
**Branch:** `feature/purchase-v15-phase2`
**Source requirement:** none — debt **A3-3** carried out of
`2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md:448`,
raised during the Phase 2 "review activity/timeline duplication" task
(`Adjustment_Plan.md:629`).
**Classification:** audit-legibility fix. Two lines of production code.
**Related specs:** `…-phase-2d-error-contract-and-guards-design.md` (parent),
`2026-09-24-purchase-timeline-unknown-change-type-design.md` (A3-1),
`2026-09-24-purchase-ordered-change-type-retirement-design.md` (A3-2)

---

## 1. A3-3's proposed fix is wrong, even though the defect is real

A3-3 was filed with the proposal **"one additional `logActivity` line"**
(2d spec `:448`). Taken literally that means: when an amend touches payment
terms, write a *second* activity row alongside the existing one. **I disagree.**

The risk: one HTTP request would then produce two `logging_activities` rows with
`activity: "UPDATE"` for a single operation. Anyone counting activity rows —
which is exactly what the existing PO route tests do
(`po.routes.test.ts:602`, `:625`) and what the receipt tests do
(`receipt.routes.test.ts:182`, `:201-209`) — now reads one amend as two
operations. The activity log's unit has always been *one row per accepted
mutation request*; every one of the 11 PO handlers upholds it
(`po.controller.ts:46, 55, 64, 73, 82, 91, 100, 112, 121, 130`).

**Instead:** keep exactly one row and make its `description` say which kind of
amend happened (§3). Same information gained, invariant preserved, one fewer
row written.

The underlying defect A3-3 names is real and is restated precisely in §2.

---

## 2. The defect

### 2.1 One handler, two materially different operations

`PATCH /purchase/po/:slug/amend` (`po.route.ts:115`) reaches
`amendPurchaseOrder` (`po.service.ts:2546-2645`), which writes **one or two**
`purchase_order_changes` rows depending on the payload:

| Payload | Change rows written |
|---|---|
| `expected_version` + `reason` (+ `expected_delivery_date`) | `AMENDED` only (`po.service.ts:2623-2640`) |
| the same **plus `payment_terms`** | `PAYMENT_TERMS_AMENDED` (`:2601`) **and** `AMENDED` (`:2623`) |

The `PAYMENT_TERMS_AMENDED` write at `:2601` sits inside the
`if (body.payment_terms !== undefined)` block opened at `:2573` and closed at
`:2602`. That branch also deletes and recreates every payment term row
(`:2594`, `:2595-2600`) and recomputes `payment_status` (`:2608-2612`).

### 2.2 The activity log cannot tell them apart

`amendHandler` writes the same sentence either way:

```ts
// po.controller.ts:112
await logActivity(c, "UPDATE", `Purchase Order di-amend ${slug}`);
```

That string is the only occurrence in the repo
(`grep -rn "di-amend"` → `po.controller.ts:112` and a `ValidationError` message
at `po.service.ts:2562`). So in `logging_activities`, a header-date tweak and a
full payment-schedule rewrite are byte-identical apart from the timestamp.

**[Certain]** `LogActivities` cannot carry the distinction either — the enum has
six values (`schema.prisma:223-230`: `CREATE`, `UPDATE`, `DELETE`, `CLEAN`,
`LOGIN`, `LOGOUT`), all cross-module. The distinguishing information has to live
in `description`, a `VarChar(255)` column (`schema.prisma:236`) truncated to
252 chars + `"..."` by `truncateDescription` (`activity-logger.ts:6-9`).

### 2.3 Severity: low, and I am not inflating it

Nothing breaks. The timeline (`purchase_order_changes`) *does* record the
distinction correctly, is exposed on PO detail
(`mapPurchaseOrderTimeline:977-992`), is typed in the shared union
(`po.schema.ts:357-361`), and carries full before/after term snapshots. The
activity log is the **cross-module** trail — "what did this user do today across
the ERP" — and that is the view where an amend of money looks like an amend of a
date.

The 2d spec's own conclusion applies (`:441`): both logs are kept because each
carries what the other does not. This spec closes one of the four named gaps in
the activity-log half.

---

## 3. Design

### 3.1 Branch the message in the handler

`po.controller.ts:104-114`, replacing the single call at `:112`:

```ts
await logActivity(
    c,
    "UPDATE",
    body.payment_terms === undefined
        ? `Purchase Order di-amend ${slug}`
        : `Purchase Order di-amend beserta termin pembayaran ${slug}`,
);
```

Two lines of behavior change. No service signature changes, no new export, no
schema change, no migration.

### 3.2 Why the handler's predicate cannot drift from the service's

**[Certain]** The service writes the `PAYMENT_TERMS_AMENDED` row **iff**
`body.payment_terms !== undefined` — that is literally the condition at
`po.service.ts:2573` guarding `:2601`, evaluated on the same `body` object the
handler holds and passes at `po.controller.ts:111`. The handler's branch is the
same expression on the same value, so the two cannot disagree.

The partial-failure case is also closed: every throw inside the payment-terms
branch (`PAID_PAYMENT_TERM_LOCKED` `:2583`, `PAID_PAYMENT_TERM_AMOUNT_LOCKED`
`:2591`, `STALE_PURCHASE_ORDER_VERSION` `:2618`) propagates out of
`prisma.$transaction` (`:2557`), so `await poService.amendPurchaseOrder(...)` at
`po.controller.ts:111` rejects and line `:112` never runs. There is no path where
the message claims a payment-term amendment that did not commit.

### 3.3 Message length

Longest form: `"Purchase Order di-amend beserta termin pembayaran "` (49 chars)
+ a PO slug. PO slugs are `makeSlug`-generated and nowhere near 200 chars, so
`truncateDescription` (`activity-logger.ts:6-9`) never fires. No test is needed
for truncation here; `receipt.routes.test.ts:331` already covers the truncation
path generally.

### 3.4 Rejected alternatives

| Option | Why rejected |
|---|---|
| **A — extra `logActivity` line** (as filed, 2d `:448`) | §1. Breaks the one-row-per-request invariant that every PO handler and the receipt tests rely on. |
| **C — service returns which change types it wrote**, controller logs from that (receipt's `auditLogged` shape, `receipt.service.ts:694-695`, `receipt.controller.ts:25-29`) | Correct in the long run, wrong now. It changes `amendPurchaseOrder`'s return type from `ResponsePurchaseOrderDTO` (`po.service.ts:2553`) to a wrapper, which is precisely the 11-handler migration filed as **A3-4** (2d `:449`). Doing it for one handler produces an inconsistent module and pre-empts a decision A3-4 has not made. §3.2 shows the cheap predicate is exact, so the wrapper buys nothing here. |
| **D — add a `LogActivities` value** (e.g. `AMEND`) | Enum is cross-module and deliberately coarse (`schema.prisma:223-230`); a PO-specific value would leak one module's vocabulary into every other module's activity feed, and the enum-parity gate would need a shared-package change for a cosmetic gain. |
| **E — put the term-count delta in the message** (`3 → 4 termin`) | Speculative detail not asked for. The delta already lives in the timeline row's `before.term_count` / `after.term_count` (`po.service.ts:2601`, typed at `po.schema.ts:359-360`). Violates SOP simplicity. |

---

## 4. Scope

### In scope

1. `apps/api/src/modules/application/purchase/po/po.controller.ts:112` — the
   branch in §3.1.
2. `apps/api/src/test/purchase/po/po.routes.test.ts` — the two tests in §5.

### Out of scope (each with its owner)

| Excluded | Owner |
|---|---|
| Moving `logActivity` inside the transaction / the commit gap across 11 handlers | **A3-4**, unspecced |
| The other 9 PO activity messages | none — they are already unambiguous, one handler to one operation |
| `mapPurchaseOrderTimeline` unknown-type handling | A3-1 spec |
| Any `purchase_order_changes` payload change | nobody — `:2601` is correct as written |
| Any frontend change | §9 |

### Acceptance criteria

1. An amend **with** `payment_terms` writes exactly **one** `logging_activities`
   row whose `description` contains `termin pembayaran`.
2. A header-only amend writes exactly **one** row whose `description` does **not**
   contain `termin pembayaran`.
3. `activity` is `"UPDATE"` in both cases.
4. `apps/api/prisma/schema.prisma` is unmodified; `prisma migrate diff` is empty.
5. `packages/shared/` is unmodified.
6. `apps/web/` is unmodified.
7. `bun run typecheck` and the full existing suite pass with no pre-existing test
   edited.

---

## 5. Testing

Backend TDD is mandatory (`docs/conventions/testing-policy.md`). Tests first,
then the two-line change.

Both tests go in `apps/api/src/test/purchase/po/po.routes.test.ts`, which already
owns PO activity-log assertions (`:98` cleanup, `:536-540` the existing
CREATE/UPDATE/DELETE test) and already drives amend end-to-end (`:509-521`,
`:737-751`). `ACTOR` scoping (`:27`) keeps the counts deterministic.

| ID | Test | Assertion |
|---|---|---|
| T1 | amend with `payment_terms` | count for `ACTOR` increases by exactly **1**; the newest row has `activity: "UPDATE"` and `description` containing `"termin pembayaran"` |
| T2 | header-only amend (`expected_delivery_date` + `reason`, no `payment_terms`) | count increases by exactly **1**; newest row's `description` does **not** contain `"termin pembayaran"` |

Both follow the existing count-before/count-after shape
(`po.routes.test.ts:602`, `:625`). T1 fails before the change (message lacks the
phrase); T2 passes before and after and exists to pin that the branch did not
flip the default arm.

No unit test is added for the service — `amendPurchaseOrder` is unchanged, and
the `PAYMENT_TERMS_AMENDED` timeline row is already covered by
`po.service.test.ts:47-65` and `:83-89`.

---

## 6. Risks

| # | Risk | Assessment | Mitigation |
|---|---|---|---|
| R1 | Handler predicate drifts from the service's write condition | **Not realizable today** (§3.2 — same expression, same object) | If A3-4 later moves the write, T1 fails loudly rather than silently mislabeling |
| R2 | An existing test asserts the exact old string | **[Certain] no** — `grep -rn "di-amend"` finds only `po.controller.ts:112` and `po.service.ts:2562`; no test references either | none needed |
| R3 | Historical rows written before this change remain ambiguous | **Accepted.** Not backfillable — the activity log has no link to `purchase_order_changes`, only `email` + `created_at` | Correlate by timestamp against `purchase_order_changes` if a past amend must be classified |
| R4 | The log write still happens outside the transaction, so the improved message can be lost | **Real, and explicitly not fixed here** | A3-4. `logActivityFor` swallows failures into `logger.error` (`activity-logger.ts:30-46`), so this is a missing row, never a failed request |

---

## 7. Relationship to A3-4

A3-3 changes **what** the row says. A3-4 changes **how** the row is delivered
(fail-safe `logActivity` → transactional `logActivityForTransaction`,
`activity-logger.ts:11-24`, the pattern `receipt.service.ts` already uses). They
are orthogonal and can land in either order; this spec deliberately does not
pre-decide A3-4 (§3.4 option C).

If A3-4 lands first, this spec's §3.1 edit moves into whatever shape A3-4
chooses, but the branch condition and both tests survive verbatim.

---

## 8. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | N/A | No schema is defined, moved, or duplicated. `packages/shared/` is untouched (criterion 5). |
| Schema 4-pair + Iron Law (R005) | N/A | No new endpoint and no request/response contract change. `amendSchema` (`po.route.ts:87-94`) and `ResponsePurchaseOrderSchema` are unchanged; the amend payload already carries `payment_terms` (`po.route.ts:93`). |
| Mutation handler logActivity (R002) | **Yes — this is the rule the spec exists to serve** | `amendHandler` keeps exactly one `logActivity` call (`po.controller.ts:112`); only its description argument becomes conditional. §1 rejects the two-row variant precisely to preserve one-row-per-mutation. |
| ≥2 mutations → $transaction (R003) | N/A | No Prisma mutation is added. `amendPurchaseOrder`'s existing `prisma.$transaction` (`po.service.ts:2557-2643`) is not touched. |
| Single mutation try/catch (R007) | N/A | No new Prisma call. `logActivityFor` already has its own try/catch (`activity-logger.ts:35-45`). |
| ApiResponse not c.json (R004) | Yes | `amendHandler` keeps `return sendSuccess(c, data, 200)` (`po.controller.ts:113`). No `c.json`. |
| Route default export (R006) | N/A | `po.route.ts` is not modified. |
| DB-isolation — only service touches prisma (D1) | Yes | The controller change touches no Prisma client. `logActivity` is the sanctioned lib helper already imported at `po.controller.ts:4` and used by all 10 sibling handlers. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No import added or removed; no file created; no module edge changes. Controller → lib is the existing direction. |
| Index design (backend-database) | Yes, as a negative | No table, column, index, or enum change (criterion 4). The existing `@@index([email, activity])` and `@@index([activity, created_at])` (`schema.prisma:239, 241`) already serve the tests' lookups. |
| Raw SQL safety (backend-service §B) | N/A | No raw SQL anywhere in this change. |
| HTTP status codes (backend-controller-routes) | Yes | Unchanged — 200 on success, and every amend error path keeps its current status (`ValidationError` 422, `BadRequestError` 400 with code, `ConflictError` 409). The activity write happens only after a committed transaction (§3.2). |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | The branch reads `body.payment_terms`, already typed on the handler's `getValidated<…>` generic (`po.controller.ts:106-109`) as `Pick<RequestPurchaseOrderDTO, "expected_delivery_date" \| "payment_terms">`. No cast, no assertion, no `any`. `bun run typecheck` is the gate. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | None introduced. The handler keeps reading through `getValidated`, the shared validated-boundary helper. |
| Testing — unit + integration (backend-testing) | Yes | §5: T1/T2 are route-level integration tests written before the change, in the file that already owns PO activity assertions. No pre-existing test is edited (criterion 7). |
| Import pipeline (backend-import-pipeline) | N/A | No queue, worker, or bulk import. |
| Export CSV (backend-export-csv) | N/A | No export surface. |

---

## 9. Frontend SOP Compliance

**Not applicable — no file under `apps/web/` is created or modified.**

`logging_activities` has no purchase-module frontend surface; PO detail renders
the *timeline*, not the activity log, via `PurchaseOrderTimeline`
(`apps/web/src/features/purchase/po/components/po-timeline.tsx`), which is fed by
`ResponsePurchaseOrderDTO["timeline"]` and is unaffected. Any generic
activity-log viewer renders `description` as free text, so a changed sentence
needs no FE type, label, or fixture change. No shared schema changes (criterion
5), so there is no contract for the FE to follow.

---

## 10. Handoff

Implementation is **not** authorized by this document. When it is:

### TASK 1: Add T1/T2 activity-message tests (failing)
**REQUIRED SKILL:** `backend-testing`
`apps/api/src/test/purchase/po/po.routes.test.ts` — §5.

### TASK 2: Branch the amend activity message
**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`
`apps/api/src/modules/application/purchase/po/po.controller.ts:112` — §3.1.

### TASK 3: Review
**REQUIRED SKILL:** `backend-code-review`
Verify criteria 1-7 (§4), including that `packages/shared/`, `apps/web/`, and
`schema.prisma` are untouched.

Sequencing against the sibling specs: independent of A3-1 and A3-2 — it shares
no file with either (`po.controller.ts` vs `po.service.ts`/`po.schema.ts`) and
can land in any order. It must **precede** A3-4 if A3-4 is ever executed, or be
folded into it (§7).
