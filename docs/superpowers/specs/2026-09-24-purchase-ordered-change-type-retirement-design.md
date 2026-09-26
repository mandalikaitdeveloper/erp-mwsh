# Purchase — `ORDERED` Change Type Retirement (Design)

**Date:** 2026-09-24
**Branch:** `feature/purchase-v15-phase2`
**Source requirement:** none — debt **A3-2** carried out of
`2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md`, raised
during the Phase 2 "review activity/timeline duplication" task
(`Adjustment_Plan.md:629`).
**Classification:** documentation + code-path cleanup. **No enum value is dropped.**
**Related specs:** `2026-09-24-purchase-timeline-unknown-change-type-design.md`
(A3-1), `2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md`

---

## 1. The premise of A3-2 does not survive contact with git history

A3-2 was filed as "remove the unreachable `ORDERED` value from
`PurchaseOrderChangeType`". The word *unreachable* was doing the work, and it is
wrong for historical data.

**[Certain]** `PATCH /purchase/po/:slug/order` was a live, permission-guarded
route on `main` for **41 days**, and every call wrote a
`purchase_order_changes` row with `type: "ORDERED"`:

| Commit | Date | Event |
|---|---|---|
| `54da7f2` `feat(api): publish purchase orders` | 2026-08-12 | service writes `type: "ORDERED"` |
| `e2d3104` `feat(api): expose purchase order routes` | 2026-08-12 | `poRoute.patch("/:slug/order", …, orderHandler)` goes live (`po.route.ts:62` at that commit) |
| `166bd49` `feat(purchase): expose approval routes` | 2026-09-22 | `orderHandler` replaced by `submitHandler`/`approveHandler`; the `/order` route is removed |
| `d3ec987` `refactor(purchase): remove the direct DRAFT to ORDERED transition` | 2026-09-23 | `orderPurchaseOrder` deleted from the service |

All four are ancestors of `main`. The write at `e2d3104` was not behind a flag:

```ts
// po.service.ts @ e2d3104, :652
await tx.purchaseOrderChange.create({
    data: {
        po_id: po.id,
        type: "ORDERED",
        reason: null,
        before: { status: "DRAFT", version: po.version },
        after: { status: "ORDERED", version: po.version + 1, po_number: poNumber },
        created_by: actorEmail,
    },
});
```

**[Likely]** production therefore contains one `ORDERED` change row for every
Purchase Order published between 2026-08-12 and 2026-09-22. Only a data check
(§3) converts this to [Certain], and that check is the gate on everything below.

`ORDERED` is unreachable **going forward** — that part of A3-1 §1.2 holds, and
`d3ec987` is what made it so. It was never unreachable **historically**.

### 1.1 Consequence: A3-1 is not preventive

**This is the finding that matters most, and it is not about A3-2.**

`2026-09-24-purchase-timeline-unknown-change-type-design.md` §1.2 says "the fuse
is unlit today" and classifies the bug as latent. Given the 41-day window, that
is **[Likely] false**: every PO published in that window carries an `ORDERED`
row, and `mapPurchaseOrderTimeline`'s unguarded fallback
(`po.service.ts:1005-1017`) throws `ValidationError` on it, which
`resolveDetail` (`:1321`) propagates to detail **and to every mutation
response**.

If the §3 count is non-zero, A3-1 stops being a hardening task and becomes an
**active incident repair**: those POs cannot be opened, amended, received
against, cancelled, or paid through the API today. A3-1's §4.3 already made the
data check a hard prerequisite, and its R4 already named this outcome — this
spec supplies the evidence that R4 is the expected branch, not the unlikely one.

**Required correction to the committed A3-1 spec** (`3840e3c`): §1.2's "[Likely]
No `ORDERED` row exists in production" and "the fuse is unlit today" must be
replaced with the history above and a reference to this spec. That edit is
listed in §7 and is the only change this spec makes to another document.

### 1.2 Why A3-2 as filed must be rejected

Dropping a Postgres enum value requires every row using it to be gone or
rewritten. The options and why each fails:

| Approach | Verdict |
|---|---|
| `ALTER TYPE … DROP VALUE` | **does not exist** in Postgres. There is no such statement at any supported version |
| Recreate the type (`RENAME`, `CREATE`, `ALTER COLUMN … USING`, `DROP`) | rewrites `purchase_order_changes.type` for every row and needs a target value for existing `ORDERED` rows. There is no correct target — see below |
| `UPDATE … SET type = 'APPROVED'` then recreate | **falsifies an immutable audit log.** An `ORDERED` row records a DRAFT→ORDERED transition that had no approval step; relabelling it `APPROVED` asserts an approval that never happened |
| Delete the rows | destroys audit history. `Adjustment_Plan.md:211` — "Approval history tidak boleh dihapus atau ditulis ulang" |
| Leave the enum, retire the code paths | **chosen** |

There is also no precedent in the repo: zero of the 66 migrations under
`apps/api/prisma/migrations/` contain `DROP TYPE` or `ALTER TYPE … RENAME TO`.
Every enum change to date has been additive
(`20260922133000_purchase_v15_timeline_enums/migration.sql:2-4`,
`20260903010000_po_charges_and_payment_terms/migration.sql:40-41`). This fix
would be the first destructive enum migration in the codebase, and it would be
performed on the audit table, to delete a value the audit table is actively
using.

**Decision: `ORDERED` stays in `PurchaseOrderChangeType`, permanently.** It is
not dead — it is a retired value with live historical rows. That is a normal,
correct state for an audit enum, and the goal changes from *removal* to *making
the retirement explicit and safe*.

---

## 2. What this spec does instead

Three things, none of which touch the database.

### 2.1 Retire the `ORDERED` write path in `transitionDraftPurchaseOrder`

`transitionDraftPurchaseOrder` (`po.service.ts:2270-2456`) still accepts
`targetStatus: "ORDERED" | "PENDING_APPROVAL"` (`:2275`) and branches on it in
five places:

| Line | Branch |
|---|---|
| `:2391` | `const poNumber = targetStatus === "ORDERED" ? …` |
| `:2403` | `po_number: targetStatus === "ORDERED" ? poNumber : undefined` |
| `:2410` | `ordered_by: targetStatus === "ORDERED" ? actorEmail : undefined` |
| `:2411` | `ordered_at: targetStatus === "ORDERED" ? new Date() : undefined` |
| `:2443` | `type: targetStatus === "ORDERED" ? "ORDERED" : "SUBMITTED"` |
| `:2446-2447` | `after: targetStatus === "ORDERED" ? {…po_number} : {…}` |

Since `d3ec987`, the only caller is `submitPurchaseOrder` (`:2457-2462`), which
always passes `"PENDING_APPROVAL"`. Every `ORDERED` arm above is dead code that
reads as supported capability.

**Change:** narrow the parameter to `targetStatus: "PENDING_APPROVAL"` and
collapse the six conditionals to their `PENDING_APPROVAL` result.

**[Certain]** this is safe: `tsc` proves the parameter has exactly one caller
passing exactly one literal. It is also the only change in this spec that
removes the possibility of a *new* `ORDERED` row ever being written.

This is the narrow exception to "don't remove pre-existing dead code" — A3-1's
scope note deferred it precisely so it could be decided here, and the live
defect in A3-1 exists because this arm is still writable.

#### 2.1.1 The test helper does not block this

A3-1 §3.2 claimed removing the `ORDERED` arm "would break the test helper
`publishPurchaseOrder`". **[Certain] that claim is false** — verified by reading
`po.service.test.ts:147-172`. The helper already goes through the approval
route:

```ts
const submitted = await submitPurchaseOrderService(slug, data, actor, email);
return approvePurchaseOrderService(slug, { expected_version: submitted.version }, systemActor, `${email}.approver`);
```

`d3ec987` migrated it (86 lines of that commit's diff are this test file). No
test reaches the `ORDERED` arm of `transitionDraftPurchaseOrder` today. A3-1's
§3.2 row for this item should be corrected along with §1.2 (§7).

**This also means `ORDERED` has zero reachable writers in the entire
repository** — not merely zero production writers. Confirmed by
`grep -rn 'type: "ORDERED"' apps/api packages`, whose only hit is a shared-schema
test asserting the timeline union *rejects* it
(`packages/shared/src/purchase/po/po.schema.test.ts:653-660`).

### 2.2 Record the retirement where a future reader will look

**[Certain]** `apps/api/docs/DATABASE.md:273` is stale and actively misleading:

```
- `PurchaseOrderChangeType`: `ORDERED`, `AMENDED`, `REMAINDER_CANCELLED`.
```

Three of eight values. It predates the two additive migrations and describes a
schema that has not existed since 2026-09-03. Corrected to list all eight with
`ORDERED` marked retired:

```
- `PurchaseOrderChangeType`: `SUBMITTED`, `APPROVED`, `CORRECTION_REQUESTED`,
  `ORDERED` (retired — written only by the pre-approval `PATCH /:slug/order`
  route, removed 2026-09-22; historical rows remain and must not be rewritten),
  `AMENDED`, `REMAINDER_CANCELLED`, `PAYMENT_TERMS_AMENDED`,
  `PAYMENT_TERM_PAID`.
```

A matching comment goes on the Prisma enum member (`schema.prisma:71`), which is
where someone about to "clean up" the value will actually be reading:

```prisma
enum PurchaseOrderChangeType {
  SUBMITTED
  APPROVED
  CORRECTION_REQUESTED
  /// Retired 2026-09-22. No code writes this. Historical rows exist from the
  /// removed PATCH /:slug/order route and are immutable audit records —
  /// do not drop this value or rewrite those rows.
  ORDERED
  …
}
```

**[Guessing]** whether a `///` doc comment on an enum member survives
`prisma generate` cleanly in Prisma 7 — verify at implementation time and fall
back to a `//` comment if it does not. The enum-parity gate is unaffected
either way: `parsePrismaEnums` (`scripts/parity/enum-parity.ts:14-28`) strips
`//`-comments and takes the first whitespace-delimited token per line, so a
comment line yields no member.

Neither `schema.prisma` comment nor `DATABASE.md` is a schema change: `prisma
migrate diff` produces nothing, so **no migration is generated** (criterion 5).

### 2.3 Leave `packages/shared/src/enums.ts:54` alone

`PurchaseOrderChangeType` in `@erp/shared` lists all eight values, and it must
keep doing so. The enum-parity gate (`scripts/parity/enum-parity.ts:48-54`)
compares the shared array against the Prisma enum set-wise and fails on any
difference in either direction. Removing `ORDERED` from the shared array while
Prisma keeps it produces an `onlyPrisma: ["ORDERED"]` mismatch and a red
pre-commit hook — which is the gate working correctly, because a row read out of
the database really can carry that value.

The shared **timeline union** (`po.schema.ts:311-367`) still has no `ORDERED`
variant and still should not (A3-1 §2, option B rejected). The distinction is
deliberate: the enum describes what the column can hold; the union describes
what the API will emit. `ORDERED` is in the first and not the second, and A3-1's
skip-and-warn is what reconciles them.

---

## 3. The data check — hard prerequisite, shared with A3-1

```sql
SELECT type, count(*), min(created_at), max(created_at)
FROM purchase_order_changes
GROUP BY type
ORDER BY type;
```

Run against production and every non-production environment. This is the same
query A3-1 §4.3 requires; run it **once** and use the result for both.

| Outcome | Meaning |
|---|---|
| `ORDERED` count > 0 | **expected.** A3-1 is a live incident repair; those POs are 422ing now. This spec's §2.1 stops new rows; A3-1's skip restores access. `max(created_at)` should fall on or before 2026-09-22 — a later timestamp means an unidentified writer exists and this spec's §1 is incomplete |
| `ORDERED` count = 0 | the window produced no published POs in that environment. §2.1 and §2.2 still apply; A3-1 stays preventive there |

If a **ninth** unexpected type appears in the output, stop — this spec and A3-1
both assume the 8-value enum is complete.

Additionally, list the affected POs so the timeline gap A3-1 accepts is known
rather than discovered:

```sql
SELECT po.slug, po.po_number, c.created_at
FROM purchase_order_changes c
JOIN purchase_orders po ON po.id = c.po_id
WHERE c.type = 'ORDERED'
ORDER BY c.created_at;
```

---

## 4. Scope

### 4.1 In scope

1. `transitionDraftPurchaseOrder` — narrow `targetStatus` to
   `"PENDING_APPROVAL"`, collapse six conditionals (§2.1).
2. `schema.prisma:71` — retirement comment on the `ORDERED` member (§2.2).
3. `apps/api/docs/DATABASE.md:273` — correct all eight values, mark `ORDERED`
   retired (§2.2).
4. The §7 corrections to the committed A3-1 spec.
5. The §3 data check, recorded as evidence.

### 4.2 Out of scope

| Excluded | Reason |
|---|---|
| Dropping `ORDERED` from the Prisma enum | §1.2. Rejected on audit-integrity grounds, permanently — this is a decision, not a deferral |
| Any migration | §2.2. Comments produce no schema diff |
| `packages/shared/src/enums.ts` | §2.3. Removing the value breaks enum parity, correctly |
| The timeline union in `po.schema.ts` | §2.3. A3-1 settled this |
| `mapPurchaseOrderTimeline` | A3-1 owns it. This spec must not touch `:934-1019` |
| `PurchaseOrderStatus.ORDERED` | a **different enum** (`schema.prisma`, `enums.ts:54` is the change-type one; the status enum is `enums.ts`'s `PurchaseOrderStatus`). The PO *status* `ORDERED` is current, correct, and central to the lifecycle (`Adjustment_Plan.md:32-36`). Nothing here touches it |

The last row is the most likely way this work gets broken by a hurried
implementer: `grep ORDERED` returns hits for both enums, and the status one must
not be touched. Criterion 7 pins it.

---

## 5. Testing

Backend TDD is mandatory (`docs/conventions/testing-policy.md`), but §2.1 is a
type-level narrowing of dead code and §2.2 is comments — neither has runtime
behavior to test first. The verification is therefore weighted to the typecheck
and to the existing suite proving nothing regressed.

### 5.1 What actually verifies §2.1

| # | Check | How |
|---|---|---|
| V1 | no caller passes `"ORDERED"` | `bun run typecheck` — the narrowed parameter makes any such call a compile error |
| V2 | submit still behaves identically | existing submit/approve tests in `po.service.test.ts` pass unedited |
| V3 | `publishPurchaseOrder` still works | it never used the arm (§2.1.1); the full suite proves it |
| V4 | no `ORDERED` change row can be written | `grep -rn 'type: "ORDERED"' apps/api/src` returns nothing outside tests |

**No new test is added for §2.1.** Writing one would require calling a code path
that, after the change, cannot be called — the type system is the test. Stating
this explicitly rather than inventing a test that asserts a tautology.

### 5.2 One new test is warranted

| # | Case | Assertion |
|---|---|---|
| T1 | `PurchaseOrderChangeTypeEnumSchema.safeParse("ORDERED")` | `.success === true` |

Added to `packages/shared/src/purchase/po/po.schema.test.ts` beside the existing
enum assertions at `:482-483`. It pins §2.3 — that the *enum* keeps accepting
`ORDERED` even though the *timeline union* rejects it, which the neighbouring
test already asserts (`:653-659`). Without T1, a later cleanup could strip the
value from `enums.ts` and only the parity hook would object, which a
`--no-verify` commit bypasses.

### 5.3 Gates

| Gate | Command |
|---|---|
| Typecheck | `bun run typecheck` — V1, the primary gate |
| BE tests | `bun run test` in `apps/api` |
| Shared tests | `bun run test` in `packages/shared` — T1 |
| Enum parity | `bun run check:parity` — must stay 0 error (§2.3) |
| Prisma diff | `bunx prisma migrate diff --from-schema-datamodel … --to-schema-datasource …` — must be empty (§2.2) |
| Conventions / arch | `bun run check:conventions`, `bun run check:arch` |

### 5.4 Completion evidence

- `bun run typecheck` output
- full `bun test` for `apps/api` and `packages/shared`
- `check:parity` showing 0 error
- the empty `prisma migrate diff` output
- §3 query results per environment, with `min`/`max` timestamps
- if `ORDERED` rows exist: the affected PO slug list from §3

---

## 6. Risks

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| R1 | Someone later "finishes" A3-2 by dropping the enum value | **high** | §2.2's comment sits on the enum member itself; T1 fails if `enums.ts` is stripped; this spec records the rejection as permanent |
| R2 | An implementer greps `ORDERED` and edits `PurchaseOrderStatus` | **high** | §4.2's last row; criterion 7; the full BE suite fails loudly since the status is load-bearing |
| R3 | `ORDERED` rows exist and POs are broken now | **[Likely] realized** | §3 quantifies it; A3-1 fixes it. This spec's §1.1 is the escalation |
| R4 | `max(created_at)` for `ORDERED` is after 2026-09-22 | medium | §3 flags it as a stop condition — it would mean an unidentified writer this spec did not find |
| R5 | The `///` comment breaks `prisma generate` | low | **[Guessing]**, §2.2 names the `//` fallback; parity is unaffected either way |
| R6 | §2.1 collapses a conditional wrongly and changes submit behavior | medium | six sites enumerated with line numbers (§2.1); V2 requires existing tests to pass **unedited** |

---

## 7. Corrections to the committed A3-1 spec

`docs/superpowers/specs/2026-09-24-purchase-timeline-unknown-change-type-design.md`
(committed `3840e3c`) contains two claims this spec disproves. Both are edited
as part of this work, since leaving them would mislead whoever implements A3-1:

| A3-1 location | Current claim | Correction |
|---|---|---|
| §1.2 "Why it is latent, not active" | "**[Likely]** No `ORDERED` row exists in production" / "the fuse is unlit today" | replaced with the 41-day live-route history (§1) and a pointer here. The section is retitled — the bug is [Likely] **active**, and §4.3's data check decides |
| §3.2 out-of-scope table | removing the `ORDERED` arm "would break the test helper `publishPurchaseOrder`" | false (§2.1.1). The row is replaced with a pointer to this spec, which performs that removal |

A3-1's §4.3, R4, and its acceptance criteria need no change — they already
handle the non-zero case correctly. The defect was in the severity framing, not
the design.

---

## 8. Acceptance criteria

1. `transitionDraftPurchaseOrder`'s `targetStatus` is `"PENDING_APPROVAL"`; all
   six `=== "ORDERED"` conditionals are collapsed.
2. `grep -rn 'type: "ORDERED"' apps/api/src` returns no production hit.
3. `schema.prisma`'s `ORDERED` member carries a retirement comment.
4. `apps/api/docs/DATABASE.md` lists all eight values with `ORDERED` marked
   retired.
5. **Zero migrations generated**; `prisma migrate diff` is empty.
6. `packages/shared/src/enums.ts` still lists all eight values; `check:parity`
   is 0 error.
7. `PurchaseOrderStatus.ORDERED` is untouched.
8. `mapPurchaseOrderTimeline` (`po.service.ts:934-1019`) is untouched — A3-1
   owns it.
9. T1 passes; no existing test is edited.
10. The §3 queries are run and recorded before merge.
11. The §7 corrections are applied to the A3-1 spec.

Criteria 5, 6, and 7 are the fence that keeps this from becoming the destructive
migration A3-2 originally asked for.

---

## 9. File change summary

| File | Nature |
|---|---|
| `apps/api/src/modules/application/purchase/po/po.service.ts` | `:2275` parameter narrowed; six conditionals collapsed (`:2391`, `:2403`, `:2410`, `:2411`, `:2443`, `:2446-2447`) |
| `apps/api/prisma/schema.prisma` | comment on the `ORDERED` enum member (`:71`) |
| `apps/api/docs/DATABASE.md` | `:273` corrected |
| `packages/shared/src/purchase/po/po.schema.test.ts` | T1 added near `:482` |
| `docs/superpowers/specs/2026-09-24-purchase-timeline-unknown-change-type-design.md` | §7 corrections |

Five files. No migration, no `enums.ts` change, no `po.schema.ts` change.

---

## 10. Sequencing against A3-1

These two are **not** independent, and the order matters:

```
§3 data check  (shared prerequisite — run once)
      |
      v
A3-2 §2.1      stop new ORDERED rows from being writable
      |
      v
A3-1           skip unknown rows so existing ORDERED rows stop 422-ing
```

A3-2 first is the cheaper ordering — it is a type narrowing with no runtime
risk, and it closes the write path before the read path is made tolerant, so
there is no window in which the mapper silently swallows rows a live code path
is still producing. If the §3 count is non-zero, **A3-1 is the urgent half** and
may be shipped first; A3-2 §2.1 is then cleanup behind it. Either order works
because the changes are disjoint (A3-2 touches `:2275`-`:2447`, A3-1 touches
`:934-1019`), but if both are in flight, serialize the edits to `po.service.ts`.

---

## 11. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `packages/shared/src/enums.ts:54` stays the single source for `PurchaseOrderChangeType` and is **unmodified** (criterion 6). §2.3 explains why: the enum-parity gate compares it set-wise against Prisma, so trimming it while the column still holds `ORDERED` would fail the gate — correctly. T1 pins the shared enum's acceptance of the value. |
| Schema 4-pair + Iron Law (R005) | N/A | No new endpoint, no new schema family. No request/response contract changes; `transitionDraftPurchaseOrder` is an internal helper with no DTO surface of its own. |
| Mutation handler logActivity (R002) | N/A | No controller handler is added or modified. `submitHandler`'s existing `logActivity` is untouched. |
| ≥2 mutations → $transaction (R003) | Yes | `transitionDraftPurchaseOrder`'s existing `prisma.$transaction` is preserved verbatim; §2.1 only collapses conditionals **inside** it. No mutation is added, removed, or moved out of the transaction boundary. |
| Single mutation try/catch (R007) | N/A | No new Prisma mutation. The existing error handling in the transaction is unchanged. |
| ApiResponse not c.json (R004) | N/A | No controller file is modified. |
| Route default export (R006) | N/A | No route file is modified. The `/order` route was already removed by `166bd49`. |
| DB-isolation — only service touches prisma (D1) | Yes | All code changes stay inside `po.service.ts`. No Prisma access is introduced anywhere else, and the `schema.prisma` edit is a comment. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No import is added or removed. `transitionDraftPurchaseOrder` keeps its name, location, and module-private visibility; `submitPurchaseOrder` keeps its export. No new module edge, no cycle. |
| Index design (backend-database) | Yes, as a negative | No table, column, index, or enum-value change (criterion 5). §1.2 rejects the destructive enum migration outright, and §5.3 makes an empty `prisma migrate diff` a gate rather than an assumption. |
| Raw SQL safety (backend-service §B) | Yes | The §3 queries are read-only analysis SQL run by a human against the database, not application code — no raw SQL enters `apps/api/src`. They are fully literal with no interpolation and no user input. |
| HTTP status codes (backend-controller-routes) | N/A | No endpoint's status behavior changes here. The 422→200 recovery belongs to A3-1 (§10). |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | The core mechanism is *narrowing* a union parameter from `"ORDERED" \| "PENDING_APPROVAL"` to `"PENDING_APPROVAL"` (§2.1), making the dead arm a compile error rather than a runtime possibility. No `any`, no assertion, no cast. `bun run typecheck` is the primary gate (V1, §5.1). |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | No `z.coerce.*` introduced. T1 exercises `PurchaseOrderChangeTypeEnumSchema` (`enums.ts:93`), a strict `z.enum`, with no coercion. |
| Testing — unit + integration (backend-testing) | Yes | §5. T1 is a shared-package unit test beside the existing enum assertions (`po.schema.test.ts:482-483`). §5.1 states plainly that §2.1 gets **no** new runtime test, because after the narrowing the removed path cannot be called — the typecheck is the verification, and V2/V3 require the existing suite to pass **unedited** as the regression check. |
| Import pipeline (backend-import-pipeline) | N/A | No queue, worker, or bulk import. |
| Export CSV (backend-export-csv) | N/A | No export surface. |

---

## 12. Frontend SOP Compliance

**Not applicable — no file under `apps/web/` is created or modified.**

The frontend never consumed the `ORDERED` change type. `PurchaseOrderTimeline`
(`apps/web/src/features/purchase/po/components/po-timeline.tsx:3-7`) has no
`TIMELINE_LABELS` entry for it, and the shared timeline union has never emitted
it (`po.schema.ts:311-367`; asserted by `po.schema.test.ts:653-660`), so no FE
type, label, or fixture references it. Narrowing an internal service parameter
and editing two comments produce no contract change for the FE to follow.

`PurchaseOrderStatus.ORDERED` — which the FE *does* consume throughout the PO
lifecycle UI — is explicitly out of scope (§4.2, criterion 7).

---

## 13. Handoff

### Required skills per layer

| Work | REQUIRED SKILL |
|---|---|
| `transitionDraftPurchaseOrder` narrowing (§2.1) | `backend-service`, `backend-type-safety` |
| `schema.prisma` comment (§2.2) | `backend-database` |
| T1 (§5.2) | `backend-testing` |
| `DATABASE.md`, A3-1 spec corrections (§2.2, §7) | none — documentation |
| Post-implementation gate | `backend-code-review` |

### Hard prerequisite

§3 — run the data check before any code change. It is shared with A3-1; run it
once. Its result determines whether A3-1 is urgent (§1.1) and is the only input
that could invalidate §1's history reconstruction (R4).

### Remaining Phase 2 debt, unaffected by this spec

**A3-3** (`PAYMENT_TERMS_AMENDED` has no activity message of its own),
**A3-4** (`logActivity` commit gap across 11 handlers), **Q3** (the Zod 400/422
split) — all still open in
`2026-09-24-purchase-v15-phase-2d-error-contract-and-guards-design.md`.
