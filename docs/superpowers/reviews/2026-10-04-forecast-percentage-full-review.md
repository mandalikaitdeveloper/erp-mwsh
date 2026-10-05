# Code Review Summary

Remediation authorized after this review. Implementation and fresh verification
are tracked in [2026-10-05 remediation evidence](2026-10-05-forecast-percentage-remediation.md).
Findings below retain the reviewed pre-fix state; they are not the current status.

Review date: 2026-10-04. Branch: `feature/forecast-percentages`. Reviewed implementation: `11e65ac7..85966415`, against the approved Percentage engine spec and plan. Scope includes backend engine, shared contracts, frontend consumers, seed/repair, diagnostics, documentation, and test coverage. This is review evidence; no remediation was applied.

Skills applied: backend/frontend code review, security review, type safety and testing; requesting-code-review; local API contract review through Postman api-engineer. Independent reviewers covered backend engine, seed/repair, and frontend contracts. Security checks found no additional auth, injection, or credential issue. Business correctness and data integrity findings below still block approval.

Found 2 critical issues need to be fixed:

## 🔴 Critical (Must Fix)

### 1. Percentage Need Produce subtracts stock twice — P1

FilePath: `apps/web/src/features/forecast/components/columns.tsx` line 366

Related consumers: `apps/web/src/features/forecast/components/forecast-print.ts` line 10; `apps/api/src/modules/application/forecast/forecast.service.ts` line 81.

```ts
(anchor.final_forecast ?? anchor.base_forecast) - row.original.current_stock
```

#### Explanation

The Percentage engine persists `final_forecast` after deducting stock (spec D16). Existing table, print and CSV consumers deduct stock again. Gross demand 1,000 and stock 800 produce final/API need 200, but table/print report surplus 600 and CSV NEED_PRODUCE becomes -600. CSV RECOMMENDATION_QUANTITY remains 200, contradicting its own need column. Review reproduced the print calculation with stubbed document/window; no browser verification was performed.

#### Suggested Fix

1. Use persisted net final directly when the anchor row has `model_used=PERCENTAGE`; preserve MODEL, RM and Others semantics.
2. Test table, print totals and CSV with positive stock, stock exceeding gross demand, and MODEL controls. Do not change a shared print helper globally without checking RM callers.

### 2. Repair commits parameters before repairing groups (R003) — P1

FilePath: `apps/api/scripts/repair-forecast-percentage-data.ts` line 146

```ts
await client.query("COMMIT");
// Group repair runs later on another connection.
await prisma.$transaction(/* ... */);
```

#### Explanation

Parameter changes commit through pg before group assignment changes begin through Prisma. A group failure leaves the first changes committed; the catch-block ROLLBACK cannot reverse them. Plan Task 10 requires parameter/group repair and verification in one transaction.

#### Suggested Fix

1. Execute parameters, group changes and postconditions through one transaction/client.
2. Add a real-DB test that forces a group failure and proves all parameter and assignment changes roll back.

Found 7 suggestions for improvement:

## 🟡 Suggestions (Should Consider)

All P2 findings below require resolution or explicit acceptance before claiming spec/plan completion.

### 1. Repair scope, eligibility and dry-run differ from apply — P2

FilePath: `apps/api/scripts/repair-forecast-percentage-data.ts` line 75

Related locations: lines 109–112, 124–126 and 164–170; `apps/api/prisma/seed-data/forecast-groups.ts` lines 163–170 and 195–216.

#### Explanation

Parameter selection uses fixture code without checking whether the current assignment is seed-managed. The group helper skips user-created groups, but parameter repair does not: a fixture FG moved to a user group can have an intentional EDAR 1 changed to 100. Eligibility uses fixture status instead of current FG status; a fixture PENDING now ACTIVE still gets EDAR 0, while a fixture ACTIVE now ineligible can get a nonzero value. Dry-run previews only parameter patches; apply also re-seeds group assignments even when it reports zero parameter repairs. Group updates rewrite timestamps even when unchanged, so repeat apply is not a true no-op.

#### Suggested Fix

1. Build one explicit before/after plan using current status and seed-managed ownership for both parameters and assignments.
2. Preview every proposed write; apply only changed fields and verify the same plan atomically.
3. Add DB tests for user-owned assignments, both status transitions, dry-run/apply parity and a second apply with zero writes.

### 2. EDAR change also changes ACUAN diagnostics — P2

FilePath: `apps/api/src/modules/application/forecast/settings/settings.diagnostics.engine.ts` line 138

#### Explanation

ACUAN now aggregates separately for eligible MAIN_BOTTLE/VIAL roles. Spec §9 changes EDAR only; Task 9 requires preserving ACUAN behavior. MAIN_BOTTLE ACUAN 60 plus VIAL ACUAN 40 previously had no warning; current implementation emits two. Atomizer, Single and inactive members also stop contributing.

#### Suggested Fix

1. Preserve previous ACUAN aggregation; split only EDAR by the specified roles.
2. Add a regression fixture proving unchanged ACUAN results alongside new EDAR diagnostics.

### 3. Percentage persists fabricated accuracy error 0 — P2

FilePath: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` line 795

```ts
absolute_error: 0,
mape: null,
```

#### Explanation

Spec §5.5/§5.7 (D14) requires unavailable accuracy metrics to remain null. Zero implies perfect measured accuracy. BatchRow also restricts absolute_error to number. The service test at `apps/api/src/test/forecast/forecast.percentage.service.test.ts:96` uses `Number(error ?? 0)`, masking the null/zero distinction.

#### Suggested Fix

1. Allow and persist null for Percentage absolute_error; preserve MODEL metrics.
2. Assert actual database null and response serialization without null-coalescing in the assertion.

### 4. Global run can persist demand from a stale eligibility pool — P2

FilePath: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` line 757

Related locked-write path: lines 315–340.

#### Explanation

Group demand is calculated before row locks. For a global run, locked-write validation skips a member that became ineligible but does not recompute remaining group demand. Example: A and B each average 100 with EDAR 50 gives A=100 and B=100. If B changes to PENDING before locking, B is skipped while A remains 100; current eligible pool requires A=50. Targeted runs have an additional failure guard; this finding concerns global runs. Static race path confirmed; concurrent DB reproduction was not run.

#### Suggested Fix

1. Validate the complete group snapshot under transaction before persistence; retry/recompute or reject when eligibility, membership or percentage inputs changed.
2. Add a controlled concurrent DB test, including groups spanning write chunks.

### 5. Inactive Percentage fallback omits required explanation — P2

FilePath: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` line 891

#### Explanation

Dispatch correctly falls back to MODEL when Percentage is selected but inactive. Returned success message remains generic (line 1066). Spec §5.0 and Task 4 require explaining the fallback; current test asserts model marker only.

#### Suggested Fix

1. Include the inactive-Percentage fallback reason in normal and zero-result completion messages.
2. Assert the explanation along with persisted MODEL behavior.

### 6. Cached settings can advertise the wrong execution scope — P2

FilePath: `apps/web/src/features/forecast/components/run-dialog.tsx` line 43

Related configuration: `apps/web/src/features/forecast/settings/settings.queries.ts:24`; `apps/web/src/lib/query.ts:15`.

#### Explanation

Cached settings count as ready. Settings have a 15-minute stale window, no window-focus refresh, and the mounted dialog does not refresh on opening. Another admin switching MODEL to Percentage leaves this dialog showing a single-FG MODEL run without the group/draft warning, while the worker uses the new group-wide Percentage engine. A QueryObserver reproduction retained MODEL/ready=true after server state changed to Percentage, with only one request.

#### Suggested Fix

1. Refresh settings when opening; block submission until the fresh settings request succeeds, including cached-data refresh failures.
2. Test cached MODEL→Percentage and the reverse switch, and verify displayed scope/warnings before submit.

### 7. Growth draft can save old values into a new year — P2

FilePath: `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx` line 73

Related locations: lines 45–66, 202–205 and 257.

#### Explanation

Growth draft values and dirty state are not bound to the loaded year. Year navigation changes growthYear immediately, while Save remains enabled during the next query's loading/error state. Edit 2026, navigate to 2027, then save before the fetch succeeds: old 2026 values are sent with year 2027. This latent path becomes reachable through activation of the formerly disabled Percentage settings. Static state/handler path reviewed; browser reproduction was not run.

#### Suggested Fix

1. Bind drafts to their loaded year; disable save until that year's data is ready. Reset or preserve separate drafts intentionally on navigation.
2. Test delayed and failed year fetches, navigation with dirty values, and return to the original year.

## ✅ What's Good

- Shared contracts remain canonical in `@erp/shared`; persisted engine markers support consumer-specific handling.
- Pure engine and percentage conversion tests pass. FE loading/error guards and skip-detail feedback cover several important paths.
- Security/parity scans passed; no additional auth/injection/credential finding from this review.

## Verification and delivery gaps

Fresh review checks:

| Check | Result |
| --- | --- |
| Shared forecast/RM/settings schemas | 109 passed, 0 failed |
| Pure Percentage engine (`ARCH_ONLY=1`) | 18 passed, 0 failed |
| Seed/repair pure tests (`ARCH_ONLY=1`, reviewer) | 20 passed, 0 failed |
| `bun run check:parity` | Passed; zero enum errors/module warnings |
| `bun run check:security` | Passed; 89 changed files, 2 scopes |

Earlier FE delivery evidence records 231 files / 1,566 tests passing, typecheck/check/build passing. Those were not repeated for this read-only review. Passing checks do not resolve the findings above. No live DB repair/seed, browser, live Postman or concurrent DB test was performed. Browser verification remains skipped by the user's explicit choice.

Documentation and integration coverage still incomplete against the plan:

- Task 0's `apps/api/docs/application/forecast/percentage/README.md` and `frontend-integration.md` are absent.
- Local Postman collection has no Percentage/skipped-details/409/422 examples; repair usage is absent from the API README.
- Plan execution context and BE task checkboxes are stale relative to the committed implementation.
- Add feature-specific regression evidence for MODEL numerical baseline, unchanged RM under both settings, worker/list/detail/CSV serialization, 409/422/finalize/reset, null metrics, MODEL↔Percentage reruns, stock consumption, groups larger than one write chunk, and actual repair DB rollback/idempotence/ownership. Pure repair planner tests are not DB repair evidence.

Would you like me to apply the suggested fixes?
