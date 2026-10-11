# RM Work Order rate lock — CODE review round 1

- Reviewed range: `main...HEAD` on `feature/rm-work-order-rate-lock` (5 commits, contract `feat(shared)…` through `feat(purchase): candidate print…`) plus the uncommitted Task 9 doc changes.
- Reviewer: independent read-only subagent dispatched by the executor (not the author of the code), applying `backend-code-review` and `frontend-code-review`.
- Review date: 2026-10-12

## Findings (reviewer, verified by the executor against the code)

| ID | Severity | Location | Finding | Proposed disposition |
|---|---|---|---|---|
| C1 | low | `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx` rate note; `candidates-print.ts` total note | The previous `(stale)` / `, stale` marker for the live snapshot was dropped; a stale live rate now looks like a fresh one (date only). Spec drops staleness only for locked rows. | Fix: carry `stale` on non-locked `CandidateRowRate` and append ` (stale)` in `formatRateSourceLabel` when the source is not `locked`; tests in totals + print. |
| C2 | low | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` L25-30 | The pre-existing `// ponytail: fixed capacity…` comment moved from `MAX_CANDIDATES` to the end of the `isValidSnapshot` line. | Fix: move the comment back to `MAX_CANDIDATES`. |
| C3 | low (latent) | `apps/api/src/test/master/exchange-rate/service.test.ts` L52, L83 (unfiltered `exchangeRateHistory.deleteMany()`) | With the new RESTRICT FK, a leftover APPROVED Work Order that references a history row would make these deletes fail (P2003) depending on test order. No failing order exists today. | Fix: in those two places, null `rm_work_orders.exchange_rate_history_id` before the unfiltered delete (test-only change). |
| C4 | low | uncommitted `CHANGELOG.md` | "snapshot of that day" is inaccurate; the code locks the newest valid snapshot at approval time, which can be older. | Fix wording. |

Verified by the executor: C2 (comment now trails `isValidSnapshot`), C3 (`deleteMany()` at L52/L83), C1 (old `rateQuery.data.stale` suffix removed in commit `feat(purchase): candidate estimates…`), C4 (CHANGELOG text).

## Cross-agent CODE review (Codex, user-run, range `6fa774ba..f08969a8`)

Verdict: BLOCKED — no high/medium defect in lock, backfill, demotion/re-approval or estimate conversion; final approval withheld because quality-gate and security evidence for the range were not yet available.

- Codex F1 (low) = C1 above: stale marker lost for live / live-unlocked sources in list and PDF.
- Codex F2 (low) = C4 above: CHANGELOG "snapshot of that day" wording.
- Coverage reported: spec + plan, production/test diff, FK/index, backfill, transaction/version guard, audit, shared contract, mapper, query invalidation, list/total/Detail/PDF, RBAC, HTML escaping; Add to PO confirmed on the live rate.

## Disposition (user go-ahead 2026-10-12: "ya")

| ID | Outcome | Change | Evidence |
|---|---|---|---|
| C1 / Codex F1 | fixed | `CandidateRowRate.stale?: true` set from `liveSnapshot.stale` for live and live-unlocked sources only; `formatRateSourceLabel` appends ` (stale)`; list row, total note and print pick it up. | RED→GREEN: `candidates.totals.test.ts` "a stale live snapshot is flagged; a locked rate never is", `candidates-print.test.ts` "a stale live snapshot is flagged in the row and the total note" |
| C2 | fixed | comment moved back to `MAX_CANDIDATES` | diff |
| C3 | fixed | `apps/api/src/test/master/exchange-rate/service.test.ts`: release Work Order locks before both unfiltered `exchangeRateHistory.deleteMany()` calls | exchange-rate + candidates API suites 70/70 |
| C4 / Codex F2 | fixed | CHANGELOG: "latest valid master exchange-rate snapshot available at approval time" | diff |

Post-fix verification: web candidates 102/102, purchase + palette arch 372/372, `bun run check` (web) 0 error; API exchange-rate + candidates 70/70, `tsc` 0 error. Full-suite and build evidence: see the security evidence file.

Re-review: the fixes are confined to the four items above; a Codex re-review of the final range is requested before merge.

## Codex CODE review round 2 (range ending `d5d1c53f`)

Verdict: REVISE — F1/F2 resolved; one medium finding in the C3 test remediation.

- F3 (medium) `apps/api/src/test/master/exchange-rate/service.test.ts:53, 86`: the empty-DB cases released every Work Order lock and deleted the whole `exchange_rate_history` table without rollback, violating the plan's isolation rule; the timestamp-based `afterEach` delete could also hit rows still referenced by a Work Order (FK RESTRICT).

Verified [Certain]. A first attempt that stubbed `prisma.exchangeRateHistory.findFirst` with `spyOn` was discarded: the stub does not apply to the Prisma delegate (the empty-DB assertion only passed when the table happened to be empty; the isolation test caught it).

### Remediation

- `exchange-rate.service.ts`: `getLatest(client = prisma)` and `refresh(fetchFn, client = prisma)` accept an optional `Pick<Prisma.TransactionClient, "exchangeRateHistory">`. Every production caller still calls them without a client, so runtime behaviour is unchanged.
- `service.test.ts`: `withEmptyHistory(body)` empties history and releases locks **inside** `prisma.$transaction`, runs the body with that `tx`, and always rolls back via a sentinel, rethrowing the body's failure afterwards. `afterEach` deletes only ids created by this file (`track`). The unused `TEST_PREFIX` constant was removed.
- New test "empty-DB cases never delete or unlock rows owned by other fixtures, even when the assertion fails": seeds a foreign snapshot locked by an APPROVED Work Order, runs a passing and a failing `withEmptyHistory`, and asserts both the snapshot and the lock survive.

Verification: exchange-rate suites + `inventory/rm/rm.routes.test.ts` 55/55; the three empty-DB tests pass when run alone; API `tsc` 0 error; `bun run check` (conventions + arch 21/21).

## Codex CODE review round 3 (range ending `e4fe18c5`)

Verdict: REVISE — F1/F2/F3 resolved; one medium and one low finding, both in `apps/api/src/test/master/exchange-rate/service.test.ts`.

- F4 (medium) `:58`: the stale case seeded a 27-hour-old snapshot but called the global `getLatest()`; any newer shared snapshot wins `orderBy fetched_at desc`, so `stale` becomes false. The same fragility applied to the recent case (`:42`, USD assertion) and the refresh fallback case (`:90`).
- F5 (low) `:111`: the isolation test created snapshot, RM and Work Order before `try`; a failed RM create left the 2091 snapshot behind, where it could outrank 2090 approval fixtures in other suites.

Verified [Certain]. F4 reproduced RED with a scratch test (newer shared snapshot + 27-hour fixture + global `getLatest()` → `stale` false); the scratch file was deleted.

### Remediation (user go-ahead 2026-10-12: "ya")

- The recent, stale and refresh-fallback cases seed their fixture through `tx` inside `withEmptyHistory` and call `getLatest(tx)` / `refresh(fn, tx)`, so no other suite's snapshot can win.
- New regression "stale case is unaffected by a newer shared snapshot, which survives the test": a 10-minute-old shared snapshot outside the transaction; the stale case still reports `stale=true` with its own rate, and the shared row survives.
- Isolation test: all setup moved inside `try`; each id is recorded right after its create succeeds; `finally` deletes Work Order → raw material → snapshot only for ids that exist.

Verification: exchange-rate suites + `inventory/rm/rm.routes.test.ts` 56/56; `service.test.ts` alone 8/8; API `tsc` 0 error; `bun run check` (conventions + arch 21/21).
