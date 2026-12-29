# Backend security review: purchase draft flexibility, integration (T67)

Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md`, task T67 (self-review BE, integration). Branch `feature/purchase-draft-flexibility`.
Scan range: files changed since `fbc5f844db` (the BE integration fixes and the T66 test file).
The reviewer is the builder (self-review, BE holder). A self-review never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/po/draft-action, apps/api/src/modules/application/purchase/po/merge, apps/api/src/modules/application/purchase/po/split, apps/api/src/modules/application/purchase/po/supplier-change, apps/api/src/test/purchase/po
Skill: backend-security-review

## Files reviewed

Production source (4 areas, 6 files): `draft-action.locks.shared.ts`, `draft-action.lines.shared.ts`, `merge.service.ts`, `split.service.ts`,
`supplier-change.service.ts`. Tests: `draft-action.lines.test.ts`, `draft-action.locks.test.ts`, `split.races.test.ts`, `split.service.test.ts`,
`supplier-change.move.test.ts`, `supplier-change.races.test.ts`, and the new `draft-flexibility.cross-track.test.ts` (T66).
No route, schema, permission key, or migration changed. The route list of the touched module is unchanged since the track reviews.

## Findings

None. Each change was read against the checklist:

1. **Shared domain lock first (`lockDraftActionResources`)**: `takeSharedDomainLock` is the first statement, then the slug check, then the
   row locks (D14, lock order of the track reviews). A slug that never existed answers 404 and the transaction ends at once, so the domain lock is held
   for one short statement group. The caller needs a `:write` key (route gate) and the service-level category check ran before the transaction (AB4),
   so a caller without scope does not reach this lock. The merged-away draft answers 409 `STALE_PURCHASE_ORDER_VERSION` (BR17), not a stale-state leak.
   The category permission check still runs before any allocation read and any unit lock (`assertCategoryPermissionBeforeLocks`, step 1).
2. **`writeLineJoins` (one batch per kind)**: all SQL is a tagged `Prisma.sql` template with bound values and `Prisma.join`; no `Prisma.raw`, no `Unsafe` call (BSEC003).
   The allocation update still goes through `updateAllocations` and `withAllocationKeyMapping`, so a unique-key clash maps to the 409 of
   `mapRecommendationAllocationConflict` as before. The supplier change lost its own `try/catch` and keeps the same mapping through the shared helper.
   Statements per request stay constant (D09): one delete, one update, one delete, one update for any number of joins.
3. **`recomputeDraft` `bumpVersion: false`**: used only for a draft that the same transaction created. The version stays 1 (`purchase_orders_version_check`
   refuses 0). A caller cannot set it from the request: it is a code argument. The queries now run in sequence (no `pg` concurrent-query warning source).
4. **Idempotency, races, integrity (S11, D12, D14, T07)**: unchanged contract. T66 adds the AB6 race (a merge and a split of one draft, parallel): one 200, one 4xx, the
   draft is never both merged and split. The WO sum guard still runs after the writes.
5. **T66 test file**: test code only. Tokens use fixed test emails; no secret; cleanup is scoped by prefix and by the fixture supplier codes.
   The test sets `PURCHASE_PO_APPROVAL_ENABLED` for the file and restores it in `afterAll`.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
| --- | --- | --- | --- | --- | --- | --- | --- |
| POST /:slug/supplier-change | ok (strict schema, server prices) | ok (key replay) | ok (403, track tests) | ok (404, AB4) | ok (unchanged) | ok (only DRAFT) | n/a |
| POST /merge | ok (strict schema) | ok (key replay, AB6 parallel in T66) | ok (403) | ok (404) | ok (unchanged) | ok (`IN_APPROVAL` blocker) | n/a |
| POST /:slug/split | ok (strict schema) | ok (key replay, AB6 parallel in T66) | ok (403) | ok (404) | ok (unchanged) | ok (`IN_APPROVAL` blocker) | n/a |

### Coverage (owasp.md)
- Idempotency: not found: no route or key change; checked the three action services still call `runPoAction`.
- Race conditions: not found: checked the lock order (domain lock first) and the T66 AB6 parallel proof with a break-and-restore run (version check removed, the test fails).
- N+1: not found: `writeLineJoins` batches the join writes (D09); no await in a loop over rows was added.
- A01 Access control / API1 / API5 / API7: not found: no route change; category check before locks (step 1) is unchanged.
- A02 Misconfiguration / API8: n/a: no config change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: tagged `Prisma.sql` templates only.
- A06 Insecure design / API6: not found: version 1 for a new draft is a code constant, not request data.
- A07 Authentication / API2: n/a.
- A08 Data integrity: not found: the WO sum guard and the history rows are unchanged.
- A09 Logging and alerting: not found: no log change.
- A10 Exceptional conditions: not found: the stale-version 409 for a merged-away draft is a typed `ConflictError`.
- API3 Object properties: n/a: no schema change.
- API4 Resource consumption: not found: batch statements; the 10-draft bound stays.
- API9 Inventory: n/a: no route added.
- API10 Third-party APIs: n/a.

## Checks run before this record

- `bun run --cwd apps/api test ./src/test/purchase/po/draft-flexibility.cross-track.test.ts`: 8 pass, 0 fail.
- `bun run --cwd apps/api typecheck:heap`: no output, exit 0.
- Break-and-restore proofs of T66 are in the worker report of the task (7 breaks, each failed the named case, each restored with `git checkout`).

Findings: none.
Remediation: none needed.
Re-review: `bun run check:security -- --base a26f39deb5bc26eab7ca456b938604705b4c914b --head HEAD` on commit `7ed1d4ff1a`: `security-quality: PASS (211 changed files, 2 security scope(s))`.
Status: PASS
