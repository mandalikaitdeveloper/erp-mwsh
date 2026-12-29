# Backend security review: purchase draft flexibility, track be-basis (T13)

Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md`, task T13 (self-review BE). Branch `feature/purchase-draft-flexibility-be-basis`.
Scan range: `1a4119ea32..HEAD` (T8 to T12, the two T12 follow-ups, and the T13 fixes).
The reviewer is the builder (self-review, BE holder). A self-review never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/po/draft-action, apps/api/src/modules/application/purchase/po/deleted-draft, apps/api/src/modules/application/purchase/internal
Skill: backend-security-review

## Routes reviewed: 0 (the basis adds no route)

The be-basis track adds shared cores only: the idempotency key row, the lock steps, the line effects, the history and unit event
writers, the blocker rows, and the draft removal with a merge option. The routes come in the be-supplier, be-merge, and be-split tracks.
Their `requirePerm`, `validate`, and `logActivity` checks belong to those tracks. The category permission check (S05) is part of the
basis and runs first in the lock steps (`assertCategoryPermissionBeforeLocks`, then `assertPurchaseOrderPermission` under the PO lock).

## Findings

All three findings are low. Each has a test or a gate run as its proof, and all are fixed.

1. **F-1 (low, S11, D14, flow.md → Failure paths): the allocation key conflict was not mapped.** `mapRecommendationAllocationConflict`
   existed, but no allocation write used it. A race that bypasses the planner (a second Recommendation allocation on one line) reached
   the client as a raw Prisma error (500). Fix: `withAllocationKeyMapping` wraps the raw allocation `UPDATE` and the allocation
   `createMany` of `draft-action.lines.shared.ts`; the answer is 409 `RECOMMENDATION_ALLOCATION_LOCKED`.
   Test first: a join that waits on a held row lock while another session adds a Recommendation allocation to the winner line
   (a real unique violation, no mock). Commit `a5c7c8b0c1`.
2. **F-2 (low, S22, D09): the lock helper had no bound on the draft count.** `lockDraftActionResources` runs one permission
   read (step 1) and one lock group (step 4) per draft, in order. The request schemas bound a merge to 10 drafts, but the helper
   trusted every caller. Fix: more than 11 distinct slugs answer 400 before any statement. Test first: 12 slugs answer 400, no step runs.
3. **F-3 (low, R003 of `check:conventions`): the gate was red.** `removeDraftInTransaction` (T12) held 8 Prisma mutations in one
   exported service function. The caller owns the transaction, so atomicity holds. Fix: the event write, the audit write, and the
   row deletes are three private helpers of the same file. Behavior is unchanged; the removal and delete tests stay green.

Notes weighed and closed:

- **N-1 (accepted):** `moveLine`, `joinLines`, and `divideLine` trust the caller for the locks, the DRAFT status, and the ownership of
  the target draft. This is the documented contract of the file header (N5, N6). The action services of the next tracks call
  `lockDraftActionResources` first and `assertWorkOrderSumsUnchanged` last. QA must keep a race test per action (T07).
- **N-2 (no change):** the `reason` of the history writers is not stripped again. The shared request schema strips control
  characters and bounds it to 500 (`po-action.schema.ts`), and the writers bound it again (`optionalReason`, `REASON_MAX`).
- **N-3 (not a security item, closed in `9c61df70f3`):** four existing tests build two Recommendation allocations on one
  line, a state that the new key `po_work_order_allocations_line_recommendation_key` (contract migration, D2) forbids by design.
  They fail with a unique violation at their own setup, before the code under test:
  `po.detail-recommendation.test.ts` (2 tests) and `amend/amend.recommendation.test.ts` (2 tests). Commit `9c61df70f3` keeps one
  Recommendation allocation per line in these fixtures, or turns the case into a refusal that asserts the key name (PU2 BR12, D2).
  The files are outside the ownership of this track, and the rule "never weaken an existing test" applies, so this launch did not edit them.

## Checklist

1. Idempotency (S11, T08): the key row is the first write of the action transaction (`poActionRequests.insert`). The replay lookup
   (`poActionRequests.find`) runs before any state read and outside the transaction. The scope holds the action and the actor id, the key is
   lowercased once, and the hash is the canonical request without the key (`null` equals absent; `line_slugs` and `drafts` are sets).
   Another hash answers 409 `IDEMPOTENCY_CONFLICT`. The P2002 loser rolls back, reads the winner row, and replays or conflicts.
   `response` is set in the same transaction, so a rollback leaves no key row. Tests: `draft-action.request.test.ts`.
2. Lock order and races (D14, N6): shared domain lock, category permission, unit locks, suppliers ascending, POs ascending, item rows,
   WO rows, and the allocation re-read with 409 `STALE_RM_WORK_ORDER`. Tests: `draft-action.locks.test.ts` (order probe, held-lock cases,
   L659, L660). The transaction `timeout` of the action is 60 s, equal to the Hono request timeout, never longer (S22).
3. WO sum guard (BR12): `readWorkOrderSums` reads Σ(allocated − cancelled) before and after the writes. A changed WO rolls the
   transaction back with 422 `PO_ACTION_BLOCKED` and one `QUANTITY_MISMATCH` row per WO. Tests: `draft-action.locks.test.ts`.
4. Server-computed values (S10): `recomputeDraft` computes the line snapshots, charges, totals, supplier payable, term amounts, and source
   with the calculators of the draft save, and bumps the version. The history writers take the quantities and prices from the caller's
   server read, never from a request field. The allocation columns (`recommendation_sign_off_id`, `work_order_priority`) are copied from stored rows.
5. SQL (D04, D05, BSEC003): every raw statement is a `Prisma.sql` tagged template with `Prisma.join` for lists. No `Unsafe` call and
   no `Prisma.raw` in the reviewed folders (grep run, no match).
6. N+1 (D09): the writers use one statement per table (`UPDATE … FROM (VALUES …)`, `createMany`). The two awaited loops are
   `assertCategoryPermissionBeforeLocks` and `lockPurchaseOrder` per draft. Both need the lock order. F-2 bounds them to 11.
7. Error leakage (E04): the plain `Error` throws (no stored response, a cancelled quantity on a draft allocation, a missing sign-off)
   are defects, not user errors. The error handler answers 500 "Internal Server Error" and logs the text. No Prisma text reaches the client.
8. Append-only history (S17): the writers only `create` and `createMany` change rows and unit events. The removal deletes the change rows of
   the removed draft after it copies them into the deletion audit snapshot (T12, existing behavior of the draft delete).
9. Data exposure (S03, H06): `publicAuditSnapshot` keeps `cancelled_line_qty` and ids out of the public read. The merge option adds only
   `merged_into` with the main `po_id` and slug.
10. Organization scope (S09): no tenant boundary is added.

## Abuse-case walk (README AB1–AB9 as far as the basis owns them)

| Case | Basis part | Result |
| --- | --- | --- |
| AB1 raise a WO total | `assertWorkOrderSumsUnchanged`, `planDivide` sum check | ok: 422, rolled back (tests in `locks` and `lines`) |
| AB2 forged allocation columns | the writers copy stored values | ok: no request field reaches them (S10) |
| AB3, AB4 category and scope | lock step 1 and step 4 permission checks | ok: 403 before any unit lock (test in `locks`) |
| AB5 double merge | key row first, replay before state | ok: one effect, replay returns the first result |
| AB6 merge during submit | PO row lock, status and version under the lock | ok: 409 or 422 (tests in `locks`) |
| AB8 legacy WO into a Recommendation line | `planJoin` and the key | ok: 409 `RECOMMENDATION_ALLOCATION_LOCKED`, also on a race (F-1) |
| AB9 oversized request | `LINES_MAX`, `MERGED_FROM_MAX`, `SPLIT_TO_MAX`, F-2 | ok: 400 before writes |

### Coverage (owasp.md)
- Idempotency: not found: checked the check order, the hash, the P2002 path, and the rollback in `draft-action.request.shared.ts`.
- Race conditions: found (low) and fixed: F-1 (key conflict on a race) and F-2 (unbounded lock loop); checked the lock order and the sum guard.
- N+1: found (low) and fixed by the bound of F-2; checked every `await` in a loop of the reviewed files.
- A01 Access control / API1 / API5: not found: checked the category permission before locks and under the PO lock; the routes come later.
- A02 Misconfiguration / API8: n/a: no config change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: the request hash keeps `hashRequest` of `lib/idempotency.ts`.
- A05 Injection: not found: checked every raw statement (tagged templates only).
- A06 Insecure design / API6: not found: the key and the sum guard back the rules at the database and the service.
- A07 Authentication / API2: n/a: no token or login change.
- A08 Data integrity: found (low) and fixed: F-1; checked D13 (the new partial unique index) and the sum guard.
- A09 Logging and alerting: n/a: the basis writes no activity log; the controllers of the next tracks do (D16).
- A10 Exceptional conditions: found (low) and fixed: F-1 (raw P2010 answered 500); the other answers are typed `AppError` values.
- API3 Object properties: not found: the writers take explicit fields only.
- API4 Resource consumption: found (low) and fixed: F-2; checked the bounds of the history rows.
- API9 Inventory: n/a: no new route.
- API10 Third-party APIs: n/a.

## Checks run before this record

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error, arch 131 pass, tsc clean).
- `bun run --cwd apps/api test` on `./src/test/purchase/po/draft-action`, the three draft delete tests, `./src/test/purchase/po/recommendation-approval`
  (with the key-drop file), and `recommendation-cross-track.approve-races.test.ts`: 256 pass, 0 fail, 27 files.
- `bun run --cwd apps/api test ./src/test/purchase/po/recommendation-approval/recommendation-approval.approve.key-drop.test.ts`: 5 pass, 0 fail.
- Full suite (`bun run --cwd apps/api test`, 4 parallel workers) on `537a5f194a`: 15216 pass, 5 fail. Four failures were N-3 (fixture shape
  against the new key). One failure was the held-lock approve test `(c)` of the key-drop file (5.4 s under the full load; 2.45 s alone).
- Full suite on `9c61df70f3` (N-3 fixtures updated, case `(c)` with a 20 s timeout): 15222 pass, 0 fail, 978 files; `gate` exit 0.

Findings: F-1, F-2, F-3 fixed (low). N-3 closed in `9c61df70f3`.
Remediation: F-1 test first and fixed; F-2 test first and fixed; F-3 gate red, then green after the split.
Re-review: `bun run check:security -- --base a26f39deb5 --head HEAD` on commit `537a5f194a`: `security-quality: PASS (61 changed files, 1 security scope(s))`.
Status: PASS
