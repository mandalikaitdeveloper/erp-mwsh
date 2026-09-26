# Purchase — Timeline Unknown Change Type Hardening (Design)

**Date:** 2026-09-24
**Branch:** `feature/purchase-v15-phase2`
**Source requirement:** none — this is a defect found while reviewing
activity/timeline duplication for Phase 2 (`Adjustment_Plan.md:629`). Carried
out of `2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md`
as debt **A3-1 / R8**, the highest-severity finding of that sub-phase.
**Classification:** backend + shared schema (bug fix; no database change)
**Related spec:** `2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md`

---

## 1. The defect

`mapPurchaseOrderTimeline` (`apps/api/src/modules/application/purchase/po/po.service.ts:934-1019`)
matches six change types with sequential `if` statements and then lets
**everything else fall through** to an unguarded final block that assumes the
row is `REMAINDER_CANCELLED`:

```ts
if (row.type === "SUBMITTED") { … }              // :938
if (row.type === "APPROVED") { … }               // :943
if (row.type === "CORRECTION_REQUESTED") { … }   // :948
if (row.type === "AMENDED") { … }                // :954
if (row.type === "PAYMENT_TERMS_AMENDED") { … }  // :977
if (row.type === "PAYMENT_TERM_PAID") { … }      // :993
const before = CancelledBodySchema.parse(row.before);   // :1005 ← catch-all
const after = CancelledBodySchema.parse(row.after);     // :1006
if (!row.reason?.trim()) {
    throw new ValidationError("Timeline REMAINDER_CANCELLED wajib memiliki alasan");  // :1008
}
return { type: "REMAINDER_CANCELLED", … };              // :1010-1017
```

There is no `else if (row.type === "REMAINDER_CANCELLED")` and no exhaustiveness
check. The seventh branch is not "the cancel case" — it is "everything that is
not one of the six above", and it silently claims to be the cancel case.

### 1.1 Why this is not merely dead code

**[Certain]** The Prisma enum `PurchaseOrderChangeType`
(`apps/api/prisma/schema.prisma:67-76`) has **8** values:

```prisma
SUBMITTED  APPROVED  CORRECTION_REQUESTED  ORDERED
AMENDED  REMAINDER_CANCELLED  PAYMENT_TERMS_AMENDED  PAYMENT_TERM_PAID
```

Six are matched, `REMAINDER_CANCELLED` is served by the fallback, and
**`ORDERED` is handled by nothing**. Feed the mapper an `ORDERED` row and:

1. `CancelledBodySchema.parse(row.before)` (`:1005`) **passes**. An `ORDERED`
   row's `before` is `{ status: "DRAFT", version }` (`:2445`), and
   `CancelledBodySchema` is `z.object({ version: z.number(), status: z.enum(PurchaseOrderStatus) })`
   (`:932`) — it accepts *any* status, so `"DRAFT"` slips through.
2. `CancelledBodySchema.parse(row.after)` **passes** for the same reason;
   `ORDERED` rows write `{ status: "ORDERED", version, po_number }` (`:2446-2447`)
   and the extra `po_number` key is stripped rather than rejected — the schema
   is not `.strict()`.
3. `if (!row.reason?.trim())` (`:1007`) **throws**, because `ORDERED` rows are
   written with `reason: null` (`:2444`).

The thrown `ValidationError` is a 422. `mapPurchaseOrderTimeline` is called from
`resolveDetail` (`:1321`), which is the single detail path behind `detail`,
`detailForWrite`, `createDraft`, `updateDraftFinancials`,
`transitionDraftPurchaseOrder`, `approvePurchaseOrder`,
`requestPurchaseOrderCorrection`, and every other PO mutation's response.

**One bad row makes that Purchase Order permanently unopenable and
permanently unmutable** — the detail endpoint 422s, and so does every mutation
that returns the detail. There is no recovery path through the application;
only a direct DB edit, which is exactly what `Adjustment_Plan.md:705` ("no
direct DB workaround required untuk supported flow") forbids.

### 1.2 Why this is [Likely] active, not latent

> **Corrected 2026-09-24.** This section originally claimed no `ORDERED` row
> exists in production and that "the fuse is unlit today". Git-history evidence
> gathered for
> `2026-09-24-purchase-ordered-change-type-retirement-design.md` §1 disproves
> that. The design below is unaffected — only the severity framing was wrong.

**[Certain]** `PATCH /purchase/po/:slug/order` was a live, permission-guarded
route on `main` for **41 days**, and every call wrote a `type: "ORDERED"` row:

| Commit | Date | Event |
|---|---|---|
| `54da7f2` | 2026-08-12 | service writes `type: "ORDERED"` |
| `e2d3104` | 2026-08-12 | `poRoute.patch("/:slug/order", …, orderHandler)` goes live |
| `166bd49` | 2026-09-22 | `/order` replaced by submit/approve routes |
| `d3ec987` | 2026-09-23 | `orderPurchaseOrder` deleted from the service |

All four are ancestors of `main`. **[Likely]** production therefore holds one
`ORDERED` change row per Purchase Order published in that window, and each such
PO is **422-ing right now** on detail and on every mutation.

`ORDERED` is unreachable **going forward** — `d3ec987` made it so. The surviving
write site is `po.service.ts:2443`:

```ts
type: targetStatus === "ORDERED" ? "ORDERED" : "SUBMITTED",
```

inside `transitionDraftPurchaseOrder`, whose signature still admits
`"ORDERED" | "PENDING_APPROVAL"` (`:2274`) but whose only caller is
`submitPurchaseOrder` (`:2457-2462`), always passing `"PENDING_APPROVAL"`. No
test reaches that arm either (see §3.2). Retiring it is
`2026-09-24-purchase-ordered-change-type-retirement-design.md` §2.1's job, not
this spec's.

Two further ways the same fallback bites, independent of the history above:

- a ninth enum value is added and the mapper is not updated — the fallback
  swallows it silently, with no compile error and no test failure;
- data is restored from an environment where the `/order` route was exercised.

**[Guessing]** the actual row count. §4.3's data check settles it, and is a hard
prerequisite precisely because it decides whether this is a repair or a
preventive fix (R4).

### 1.3 The second half of the defect

Fixing the `else` is **not sufficient**, and this is the finding that changes
the shape of the fix from what sub-phase 2d assumed.

`PurchaseOrderTimelineEntrySchema`
(`packages/shared/src/purchase/po/po.schema.ts:311-367`) is a
`z.discriminatedUnion("type", …)` over **7** variants — `SUBMITTED`,
`APPROVED`, `CORRECTION_REQUESTED`, `AMENDED`, `REMAINDER_CANCELLED`,
`PAYMENT_TERMS_AMENDED`, `PAYMENT_TERM_PAID`. There is **no `ORDERED`
variant**.

`mapPurchaseOrderTimeline`'s return feeds `payload.timeline` (`:1319-1324`),
which `mapPurchaseOrderDetail` passes to
`ResponsePurchaseOrderSchema.parse(raw)` (`:851`). Even if the mapper produced a
correct `{ type: "ORDERED", … }` entry, that parse would reject it — a
different 422 on the same endpoint.

Therefore "make the mapper exhaustive" alone converts a wrong-branch 422 into a
schema 422. The design must decide what an unrepresentable row becomes on the
wire, not just how the mapper branches.

---

## 2. Decision: skip unknown rows, do not extend the union

Three options were considered against a single criterion: **a PO must never
become unopenable because of one audit row.**

| Option | Mapper | Shared schema | Verdict |
|---|---|---|---|
| A — exhaustive `switch` that throws on unknown | throws a precise error | unchanged | **rejected.** Still 422s the whole PO. Better diagnostics, same outage |
| B — add an `ORDERED` variant to the union | 7 explicit branches + exhaustive guard | +1 variant | **rejected as the primary fix.** Legitimizes a type no route produces, and still leaves the *next* unknown type fatal |
| C — skip unknown rows | exhaustive over known types; unknown → `null`, filtered out | unchanged | **chosen** |

### 2.1 Chosen behavior

```ts
export function mapPurchaseOrderTimeline(
    rows: TimelinePayload,
): ResponsePurchaseOrderDTO["timeline"] {
    return rows
        .map((row) => { /* … per-type branches, unknown → null … */ })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}
```

with the catch-all replaced by an explicit `REMAINDER_CANCELLED` branch and a
final `default`/fallthrough that logs and returns `null`:

```ts
if (row.type === "REMAINDER_CANCELLED") {
    const before = CancelledBodySchema.parse(row.before);
    const after = CancelledBodySchema.parse(row.after);
    if (!row.reason?.trim()) {
        throw new ValidationError("Timeline REMAINDER_CANCELLED wajib memiliki alasan");
    }
    return { type: "REMAINDER_CANCELLED", … };
}
logger.warn("Unmapped purchase order timeline change type", {
    type: row.type, created_at: row.created_at, created_by: row.created_by,
});
return null;
```

### 2.2 What this trades away, stated plainly

**Skipping is data loss at the presentation boundary.** An `ORDERED` row would
exist in `purchase_order_changes` and not appear in the timeline the user sees.
That is a real cost and it is accepted for one reason: the alternative is not
"the user sees the row", it is "the user cannot open the PO at all". A timeline
missing one entry is degraded; a PO that 422s is destroyed.

The audit record itself is untouched — nothing is deleted, and the row remains
queryable in the database. The `logger.warn` is what makes the skip
discoverable rather than silent; without it this fix would merely trade a loud
failure for a quiet one, which is not an improvement.

### 2.3 Malformed-JSON behavior is deliberately unchanged

A **known** type whose JSON does not match its schema still throws
(`ZodError` from the `.parse` calls, or the explicit `ValidationError` for a
missing reason). This is pinned by an existing test —
`po.service.test.ts:36-45` "rejects malformed historical JSON instead of
silently mapping it" — and the fix must not weaken it.

The distinction the design draws:

| Situation | Behavior | Why |
|---|---|---|
| Unknown `type` | skip + warn | the mapper has no contract for it; it may be a future type, and the schema cannot carry it |
| Known `type`, malformed payload | throw | the contract exists and the data violates it; silently dropping would hide corruption |

**[Guessing]** Whether that line is drawn in the right place. The counter-case:
a corrupt `AMENDED` row still bricks the PO under this design. Widening the skip
to cover parse failures too would make the endpoint fully resilient, at the cost
of hiding genuine data corruption behind a log line and contradicting an
existing, deliberate test. The narrower fix is chosen; if corrupt-payload
resilience is later wanted, it is a separate decision with its own evidence.

### 2.4 Exhaustiveness enforcement

The `if`-chain is converted to a `switch (row.type)` with a `default` that
assigns to `never`:

```ts
default: {
    const _exhaustive: never = row.type;   // compile error if a new enum value is unhandled
    void _exhaustive;
    logger.warn(…);
    return null;
}
```

`row.type` is typed `PurchaseOrderChangeType` (`TimelinePayload`, `:673-680`),
so with all 8 values branched the `never` assignment compiles. Add a ninth enum
value without a branch and `tsc` fails — the mistake is caught at build time
rather than by a 422 in production.

This makes `ORDERED` an **explicitly handled** case that returns `null`, not an
accident of ordering. That is the substantive difference from today: the skip
becomes a decision recorded in code, and the *next* new type cannot reach it
unnoticed.

---

## 3. Scope

### 3.1 In scope

1. `mapPurchaseOrderTimeline` rewritten as an exhaustive `switch` with an
   explicit `REMAINDER_CANCELLED` branch, a `never` guard, `logger.warn` on
   unknown, and a `null` filter.
2. Tests covering the `ORDERED` row, the unknown-type path, the retained
   malformed-JSON throws, and the retained known-type mappings.

### 3.2 Out of scope, with reasons

| Excluded | Reason |
|---|---|
| Adding an `ORDERED` variant to `PurchaseOrderTimelineEntrySchema` | Option B. No route has produced the type since 2026-09-22 (§1.2); adding a wire contract for it would document a capability that no longer exists and would need FE label work for a retired row |
| Removing `ORDERED` from the Prisma enum | A destructive migration on an enum whose column may hold rows in some environment. Requires the §4.3 data check first. Tracked as **A3-2** in the 2d spec |
| Removing the `"ORDERED"` arm of `transitionDraftPurchaseOrder` (`:2443`, `:2274`) | Owned by `2026-09-24-purchase-ordered-change-type-retirement-design.md` §2.1. **Corrected 2026-09-24:** this row previously claimed the removal would break the test helper `publishPurchaseOrder`. It would not — `d3ec987` already migrated that helper to the submit→approve path (`po.service.test.ts:147-172`), so no test reaches the arm |
| `apps/web/` | §5. The FE already renders an unknown type gracefully; skipping simply means fewer entries arrive |
| Any database migration | No schema change (§3.1) |

---

## 4. Design detail

### 4.1 Branch order and behavior preservation

The rewrite must preserve every existing branch byte-for-byte in behavior:

| Type | Source lines today | Behavior to preserve |
|---|---|---|
| `SUBMITTED` | `:938-942` | inline `{status: "DRAFT", version}` parse; `reason: null` |
| `APPROVED` | `:943-947` | `ApprovedBeforeSchema` / `OrderedAfterSchema`; `reason: null` |
| `CORRECTION_REQUESTED` | `:948-953` | parses **then** checks reason — order matters for which error surfaces |
| `AMENDED` | `:954-976` | checks reason **before** parsing — the opposite order; preserve it |
| `PAYMENT_TERMS_AMENDED` | `:977-992` | reason check first; conditional spread of optional `term_count`/`terms` |
| `PAYMENT_TERM_PAID` | `:993-1004` | `reason: null`; `as const` |
| `REMAINDER_CANCELLED` | `:1005-1017` | parses **then** checks reason; becomes an explicit branch |

The inconsistent reason-check ordering between `CORRECTION_REQUESTED`
(parse-then-check) and `AMENDED` (check-then-parse) is **pre-existing and
retained**. Normalizing it would change which of two errors a doubly-invalid row
produces, with no request to do so.

### 4.2 Return type

`ResponsePurchaseOrderDTO["timeline"]` is
`PurchaseOrderTimelineEntryDTO[] | undefined` (optional in
`ResponsePurchaseOrderSchema:442`). The `.filter` narrowing predicate keeps the
element type intact, so the signature is unchanged and `mapPurchaseOrderDetail`
needs no edit.

### 4.3 Required data check before implementation

**[Certain]** this is a prerequisite, not optional:

```sql
SELECT type, count(*) FROM purchase_order_changes GROUP BY type;
```

Run against production and each non-production environment. Two outcomes:

- **`ORDERED` rows exist** — the **expected** case per §1.2. Those POs are
  422ing *right now*, so this is an incident repair, not a hardening task. The
  fix restores access to them immediately on deploy (the rows are skipped), and
  the affected PO list must be reported so their missing timeline entries are
  known. `max(created_at)` should fall on or before 2026-09-22; a later
  timestamp means an unidentified writer exists and §1.2 is incomplete.
- **No `ORDERED` rows anywhere** — that environment published no PO during the
  2026-08-12 → 2026-09-22 window. The fix stays preventive there.

Run this query **once** and share the result with
`2026-09-24-purchase-ordered-change-type-retirement-design.md` §3, which needs
the same data. That spec settles A3-2 without it: dropping the enum value is
rejected outright on audit-integrity grounds, whatever the count.

### 4.4 `logger` import

**[Certain]** `po.service.ts` does **not** currently import `logger` — it has no
logging of any kind. The fix adds:

```ts
import { logger } from "../../../../lib/logger.js";
```

`apps/api/src/lib/logger.ts` is a winston logger with `warn` available and a
redaction format already applied to metadata. The relative depth matches
`po.controller.ts:4`'s `../../../../lib/activity-logger.js`. Sibling services
already import it the same way (e.g.
`master/exchange-rate/exchange-rate.service.ts:2`), so this introduces no new
dependency direction.

---

## 5. Frontend: no change required

**[Certain]** `PurchaseOrderTimeline`
(`apps/web/src/features/purchase/po/components/po-timeline.tsx:9-34`) renders
whatever entries it receives:

```tsx
{TIMELINE_LABELS[entry.type] ?? entry.type}   // :18
```

`TIMELINE_LABELS` (`:3-7`) maps only `SUBMITTED`, `APPROVED`, and
`CORRECTION_REQUESTED`; every other type already falls back to the raw enum
string. The empty case is handled at `:10-12`. The component's only caller is
`po-detail.tsx:383`, which passes `(po.timeline ?? [])`.

Skipping an entry therefore produces one fewer `<li>` — no crash, no missing
label, no layout change. **Zero `apps/web/` files are modified**, which is what
licenses the frontend SOP N/A declaration in §8.

An unrelated observation, recorded but **not fixed** here: `TIMELINE_LABELS`
lacks entries for `AMENDED`, `REMAINDER_CANCELLED`, `PAYMENT_TERMS_AMENDED`, and
`PAYMENT_TERM_PAID`, so those four render as raw uppercase enum strings in the
UI today. That is a display gap in shipped behavior, independent of this bug.

---

## 6. Testing

Backend TDD is mandatory (`docs/conventions/testing-policy.md`). The existing
`describe("mapPurchaseOrderTimeline")` block
(`apps/api/src/test/purchase/po/po.service.test.ts:35-90`) already tests the
mapper as a pure function with hand-built rows and no database — new cases
follow that pattern exactly.

### 6.1 New tests

| # | Case | Assertion |
|---|---|---|
| T1 | an `ORDERED` row (`before: {status:"DRAFT",version:1}`, `after: {status:"ORDERED",version:2,po_number:"PO-001"}`, `reason: null`) | **does not throw**; returns `[]` |
| T2 | the same `ORDERED` row **between** two valid rows | returns exactly the 2 valid entries, in order; the `ORDERED` row is absent |
| T3 | an `ORDERED` row | `logger.warn` is called once with the row's `type` |
| T4 | only unknown rows | returns `[]`, not `undefined` — the `?? []` at `po-timeline.tsx:10` masks the difference in the UI, so the mapper's own contract must be pinned |

T1 is the regression test for the bug: on today's code it throws
`ValidationError("Timeline REMAINDER_CANCELLED wajib memiliki alasan")`.

T2 is the one that proves the fix is a *skip* and not a *truncate* — a `.filter`
mistake that dropped everything after the unknown row would still pass T1.

T3 exists because a silent skip is the failure mode this design explicitly
rejects (§2.2). Without it, a later refactor could delete the `logger.warn` and
no test would notice.

### 6.2 Tests that must keep passing unchanged

| # | Existing test | Line | Why it matters here |
|---|---|---|---|
| E1 | "rejects malformed historical JSON instead of silently mapping it" | `:36-45` | pins §2.3 — a known type with bad JSON still throws `ZodError` |
| E2 | "rejects an empty payment-terms amendment reason" | `:83-89` | pins that reason checks survive the `switch` conversion |
| E3 | "maps payment timeline details required by the shared contract" | `:47-65` | pins the conditional-spread behavior of `PAYMENT_TERMS_AMENDED` |
| E4 | "accepts persisted JSON values at the timeline boundary and narrows them" | `:67-81` | pins `APPROVED` narrowing |

**No existing test is edited.** If the rewrite requires changing any of E1-E4,
the rewrite is wrong — that is the check on whether this fix stayed surgical.

### 6.3 Missing coverage this fix should add while it is here

**[Likely]** `REMAINDER_CANCELLED` has no direct unit test today — it was only
ever reached through the fallback, and no case in `:35-90` exercises it. Turning
the fallback into an explicit branch is precisely the moment that gap becomes
dangerous, since nothing would catch a typo in the new branch:

| # | Case | Assertion |
|---|---|---|
| T5 | a valid `REMAINDER_CANCELLED` row | maps to `{type:"REMAINDER_CANCELLED", reason, before:{version,status}, after:{version,status}}` |
| T6 | a `REMAINDER_CANCELLED` row with `reason: " "` | throws `"Timeline REMAINDER_CANCELLED wajib memiliki alasan"` |

T6 pins the error message that today's fallback produces, ensuring the explicit
branch reproduces it rather than merely resembling it.

### 6.4 Compile-time test

**[Certain]** The `never` guard (§2.4) is verified by `bun run typecheck`, not
by a runtime test. There is no useful way to unit-test "adding a ninth enum
value fails to compile" — the gate is the typecheck run, and §6.6 lists it.

### 6.5 TDD order

```
1. T1-T4 + T5/T6 written against current code  → verify: T1-T4 red, T5/T6 green
2. Rewrite mapPurchaseOrderTimeline as a switch → verify: all new tests green
3. Run E1-E4 untouched                         → verify: green, zero edits
4. bun run typecheck                           → verify: never guard compiles
```

Step 3 is the surgical-change check, not a formality: E1-E4 passing without
modification is the evidence that only the fallback's behavior changed.

### 6.6 Verification gates

| Gate | Command | Relevance |
|---|---|---|
| BE tests | `bun run test` in `apps/api` | full suite — `resolveDetail` is on every PO mutation's response path |
| Typecheck | `bun run typecheck` (root, turbo) | the `never` exhaustiveness guard |
| BE conventions | `bun run check:conventions` | no controller/route change expected; confirm |
| BE architecture | `bun run check:arch` | — |
| Parity | `bun run check:parity` | no new module file |
| FE tests | `bun run test` in `apps/web` | no FE change; run to substantiate §5 |

### 6.7 Completion evidence

- full `bun test` output for `apps/api`
- `bun run typecheck` output
- output of the §4.3 data check per environment, with row counts
- if any `ORDERED` rows were found: the list of affected PO slugs, and a
  before/after showing their detail endpoint recovering from 422 to 200

---

## 7. Risks

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| R1 | The `switch` rewrite changes behavior of one of the six existing branches | medium | §4.1 tabulates each branch's exact current behavior, including the inconsistent reason-check ordering. E1-E4 must pass **unedited** (§6.2) |
| R2 | A real timeline entry is silently dropped | medium | accepted by design (§2.2), bounded by `logger.warn` (T3) and by the fact that only types with no schema variant can be dropped |
| R3 | A corrupt payload on a **known** type still bricks the PO | medium | out of scope by §2.3. The narrow fix leaves this case throwing, deliberately, to avoid masking corruption |
| R4 | `ORDERED` rows already exist somewhere and POs are broken now | **[Likely] realized** (§1.2) | the data check (§4.3) is a hard prerequisite and quantifies it. Treat this as a live incident repair unless the count comes back zero everywhere |
| R5 | Timeline entries the UI already renders as raw enum strings (§5) make the skip hard to notice in manual testing | low | T3's `logger.warn` assertion, not visual inspection, is the detection mechanism |
| R6 | The `never` guard is defeated by a future `default:` added for unrelated reasons | low | the guard lives *in* the `default`, so a replacement default deletes it visibly in review |

---

## 8. Acceptance criteria

1. `mapPurchaseOrderTimeline` is an exhaustive `switch` over all 8
   `PurchaseOrderChangeType` values with no catch-all fallthrough.
2. `REMAINDER_CANCELLED` is an explicit branch, behaviorally identical to
   today's fallback (T5, T6).
3. An `ORDERED` row does not throw and does not appear in the output (T1).
4. An unknown row does not truncate the rows around it (T2).
5. Every skipped row emits a `logger.warn` naming its type (T3).
6. A known type with malformed JSON still throws (E1 unchanged).
7. E1-E4 pass with **zero edits**.
8. Adding a new `PurchaseOrderChangeType` value without a mapper branch fails
   `bun run typecheck`.
9. Zero files under `apps/web/` are changed.
10. Zero database schema changes, zero migrations.
11. Zero changes to `packages/shared` — the timeline union keeps 7 variants.
12. The §4.3 data check is run and its results recorded in the completion
    evidence before the change is merged.
13. Six gates green (§6.6).

Criteria 9, 10, and 11 are the scope fence. Criterion 11 is what distinguishes
this design from option B; criterion 12 is what distinguishes a preventive fix
from an unnoticed live incident.

---

## 9. File change summary

| File | Nature |
|---|---|
| `apps/api/src/modules/application/purchase/po/po.service.ts` | `mapPurchaseOrderTimeline` (`:934-1019`) rewritten; possible `logger` import |
| `apps/api/src/test/purchase/po/po.service.test.ts` | T1-T6 added to the existing `describe` block (`:35-90`); E1-E4 untouched |

Two files. No migration, no shared schema change, no frontend file.

---

## 10. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `PurchaseOrderTimelineEntrySchema` stays the single source of truth in `packages/shared/src/purchase/po/po.schema.ts:311-367` and is **not** modified (criterion 11). Option B, which would have added a variant, was rejected partly on this basis — the BE mapper adapts to the shared contract rather than the contract bending to accommodate an unreachable enum value. |
| Schema 4-pair + Iron Law (R005) | N/A | No new endpoint and no new schema family. The response contract for `GET /purchase/po/:slug` is byte-identical before and after. |
| Mutation handler logActivity (R002) | N/A | No mutation handler is touched. `mapPurchaseOrderTimeline` is a pure read-path mapper; `po.controller.ts` is not modified. |
| ≥2 mutations → $transaction (R003) | N/A | No Prisma mutation is added, removed, or moved. |
| Single mutation try/catch (R007) | N/A | No Prisma mutation in range. The function performs no database access at all — it maps rows already fetched by `resolveDetail` (`:1321`). |
| ApiResponse not c.json (R004) | N/A | No controller file is modified. |
| Route default export (R006) | N/A | No route file is modified. |
| DB-isolation — only service touches prisma (D1) | Yes | The change is confined to a service-layer pure function. No Prisma access moves toward a controller, and none is introduced into the mapper. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | `po.service.ts` gains at most one import of `lib/logger`, a leaf utility already imported across services — no new module edge and no cycle. The function keeps its name, location, and export. |
| Index design (backend-database) | N/A | No table, column, or index changes (criterion 10). The `purchase_order_changes` query in `resolveDetail` (`orderBy: { created_at: "asc" }`) is unchanged. |
| Raw SQL safety (backend-service §B) | N/A | No raw SQL is added or modified. |
| HTTP status codes (backend-controller-routes) | Yes | The intended effect is precisely a status change on one path: PO detail for a PO carrying an unmappable row goes from **422 to 200**. No status code is redefined; an endpoint stops failing. Criterion 3 pins it. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | The `never` exhaustiveness guard (§2.4) is the central type-safety mechanism, turning a future unhandled enum value into a compile error. The `.filter` uses a typed narrowing predicate (`entry is NonNullable<typeof entry>`) rather than a cast, so the return type `ResponsePurchaseOrderDTO["timeline"]` is preserved without `any` or assertion. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | No `z.coerce.*` is introduced. The existing boundary parses (`CancelledBodySchema`, `AmendPayloadSchema`, `ApprovedBeforeSchema`, `OrderedAfterSchema`, `SubmittedAfterSchema`, `CorrectionAfterSchema`) are retained unchanged; §2.3 explicitly preserves their throwing behavior so the JSON boundary stays validated rather than coerced. |
| Testing — unit + integration (backend-testing) | Yes | §6 — T1-T6 are pure unit tests on hand-built rows, following the existing `describe` block's pattern (`:35-90`); §6.5 orders them test-first; §6.2 requires E1-E4 to pass unedited as the surgical-change check; §6.4 records that the `never` guard is a typecheck gate, not a runtime test. |
| Import pipeline (backend-import-pipeline) | N/A | No queue, worker, or bulk import. |
| Export CSV (backend-export-csv) | N/A | No export surface. |

---

## 11. Frontend SOP Compliance

**Not applicable — no file under `apps/web/` is created or modified.**

Stated explicitly rather than omitted. The frontend SOP
(`docs/conventions/frontend-sop-design-rules.md`) governs design-time work under
`apps/web/`; this fix is backend-only and criterion 9 enforces it.

§5 proves rather than asserts the claim: `PurchaseOrderTimeline`
(`po-timeline.tsx:9-34`) already falls back to the raw enum string for any type
absent from `TIMELINE_LABELS` (`:18`) and already handles the empty list
(`:10-12`), so receiving one fewer entry changes nothing structurally. The
shared timeline union is unchanged (criterion 11), so no FE type shifts either.

One frontend gap is recorded as debt, not fixed: `TIMELINE_LABELS` covers only
3 of the 7 renderable types, leaving `AMENDED`, `REMAINDER_CANCELLED`,
`PAYMENT_TERMS_AMENDED`, and `PAYMENT_TERM_PAID` displayed as raw uppercase
enum strings. When that is addressed, that work carries its own complete 10-row
frontend SOP table.

---

## 12. Handoff

### Required skills per layer

| Work | REQUIRED SKILL |
|---|---|
| `mapPurchaseOrderTimeline` rewrite | `backend-service`, `backend-type-safety` |
| T1-T6 | `backend-testing` |
| Post-implementation gate | `backend-code-review` |

### Hard prerequisite

§4.3: run the `purchase_order_changes` type-count query against production and
every non-production environment **before** implementation. The result decides
whether this is a preventive fix or a live incident repair (R4), and it is the
only input that can promote A3-2 (dropping the enum value) from blocked to
actionable.

### Relationship to Phase 2

This spec discharges **A3-1 / R8** from
`2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md`. It does
**not** discharge A3-2 (unreachable `ORDERED` enum value), A3-3
(`PAYMENT_TERMS_AMENDED` has no activity message of its own), or A3-4
(`logActivity` commit gap) — those remain named debt in that spec.

It is independent of sub-phases 2a-2d and can be implemented before, after, or
alongside any of them: the only file it shares with 2d is `po.service.ts`, and
within it 2d touches the stale-version throws and the two status guards
(`:1050`-`:3079`) while this fix touches only `:934-1019`. Disjoint ranges — but
if both are executed concurrently, serialize the edits to that one file.
