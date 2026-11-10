# Bulk FG status backend code review, round 2

Reviewed commit `53c004456bbb1c30cd176d747d2f394536f8080c`

Reviewer Claude Code 2.1.310, Opus, high effort.

**Verdict:** APPROVED

**Summary:** [Certain] Commit `53c00445` fixes both accepted low findings. Both FG bulk writers now call one helper, `lockLiveFGsBySlug` (`fg.service.ts:440-445`). It runs the same `slug IN (...) AND deleted_at IS NULL ORDER BY id FOR UPDATE` query as both removed copies. Each caller still gets every field it reads. The overlap test name now matches its assertions. The fix adds no new issue.

**Findings:** None.

- **F1, closed [Certain].** The test at `fg.service.test.ts:491` is now named "the second overlapping batch sees the committed status and changes nothing". It asserts two things:
  - The sorted `changed_count` values equal `[0, 2]` (`:500`).
  - Both rows are `PENDING` with `updated_by: ACTOR` (`:501-503`).

  This is exactly what the name says. It no longer claims anything about lock order. The missing multi-row lock-order test is still a known gap, which R1 allowed.
- **F2, closed [Certain].** One local, non-exported helper in `fg.service.ts` holds the lock query. Nothing moved to `src/lib/`, so A08 holds. Both callers use it: `setForecastEligibility` (`:454`) and `changeBulkStatus` (`:476`). No third copy of this live-slug query remains in `fg.service.ts`. The other `FOR UPDATE` sites at `:307` and `:579-584` lock by a single slug or by trashed IDs, which are different queries.

**Coverage:**

- **Lock behavior [Certain].** The SQL `WHERE`, `ORDER BY id`, and `FOR UPDATE` clauses match the removed queries character for character. The order also matches Prodev's `lockFgs` (`prodev.lock.shared.ts:53`, `ORDER BY id FOR UPDATE`). Lock order is therefore unchanged for both writers.
- **`setForecastEligibility` behavior [Certain].** It still reads only `id` and `is_others`. The helper now also returns `slug`, `code`, and `status`, which only adds columns to the result. The `changing` filter, the Prodev guard, the `updateMany` over all locked IDs, and the sheet sync for each active ID are unchanged. Slugs are still not de-duplicated, same as before, and `IN` does not care about duplicates.
- **`changeBulkStatus` behavior [Certain].** It reads `id`, `slug`, `code`, and `status`, and all four come from the helper. The de-duplication, the blocker order, the 409 details, and the no-op path are unchanged. The transaction options (`maxWait: 5_000, timeout: 15_000`) are unchanged.
- **Types [Likely].** The result type is `Pick<FinishGood, "id" | "slug" | "code" | "status" | "is_others">`, with `is_others` as `Boolean` in the schema. Before the fix, `changeBulkStatus` already used the same `Pick` pattern. The R2 diff does not show `FinishGood` imported as a type at `:7`; I saw it in the file, not in the diff, so it was already there. I did not run a typecheck.
- **Scope [Certain].** The R2 diff changes only `fg.service.ts` and `fg.service.test.ts`.
- **Comment note, not a finding.** The old comment in `setForecastEligibility` also cited BR12. The new shared comment at `:439` mentions only BR19. The BR12 guard itself is still there (`:456`, `prodevOpenFgError`).

**Limitations:** As instructed, I used only Read, Grep, and Glob. I ran no tests, typecheck, gate, or `check:security`. The "114 pass, 0 fail" result for the three API suites is the author's claim, and I did not see it. I did not check how Prodev's `lockFgs` interleaves with a running bulk call beyond the matching `ORDER BY id` clause.
