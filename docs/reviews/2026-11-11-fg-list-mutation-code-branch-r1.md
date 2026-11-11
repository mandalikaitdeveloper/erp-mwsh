# CODE review round 1 for Finished Goods list updates

- Reviewed commit: `c4b1e91d03d85eaf3bb93391f402496b0cb46cbb`.
- Base commit: `14e5f39184cbba2ee7d6e3e78759b7878be4c786`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.
- Scope: Initial product list mutation fix.

## Reviewer response

Verdict: APPROVED

Summary: The fix is at the root cause. Confirmed rows are patched only after a successful PATCH, then `invalidate()` runs. That cancels and restarts any in-flight list fetch, so an older result cannot overwrite the newer view. The server stays the source of truth for order, page boundaries and total. I found no high or medium findings, only three low ones, all about test coverage and consistency.

Findings:
- id: F1
  severity: low
  rule: FT (testing policy)
  path: apps/web/src/features/inventory/fg/fg-list-cache.ts:92-118
  evidence: `updateFGListRows` has several branches: the `trash` skip, `status` against `exclude_status`, the `is_others` filter, a failed `QueryFGSchema.safeParse` and multiple cached pages. Only `exclude_status: DISCONTINUE` and `{}` are exercised (`use.fg-bulk-status.test.tsx:79,95,116`). Nothing tests the trash skip, a `status` filter, an `is_others` filter, or the unparseable-key fallback. Nothing tests overlapping writes either: a second PATCH while the first list revalidation is held, which relies on `invalidateQueries` cancelling the in-flight fetch.
  fix: Add a direct unit test for `updateFGListRows` covering a `trash` key, a `status` filter, an `is_others` filter, an unparseable key and two cached pages. Add one overlap test in which a second mutation resolves while the first revalidation is held, then release the stale first fetch and assert that the view stays at the newer state.
  Scope: new test coverage in this diff.

- id: F2
  severity: low
  rule: -
  path: apps/web/src/features/inventory/fg/use.fg.ts:155 and :247
  evidence: The single-row path patches `updated_at` and `updated_by`. The bulk status path patches only `{ status }`, and the Others path only `{ is_others }`. Under the default `sortBy=updated_at desc`, the order is stale until revalidation completes. The cached `updated_by` and `updated_at` values are stale until then too. Order and total are server-owned, so this stays correct once the refetch lands.
  fix: Either accept this and note it in the comment, or have the cache helper leave `updated_*` out for all three paths. Consistency is the only point.
  Scope: new behaviour in this diff.

- id: F3
  severity: low
  rule: -
  path: apps/web/src/features/inventory/fg/components/index.tsx:99 and :270
  evidence: `hasProducts` stays true while `meta.total > 0`, even if `data` is empty. Scenario: the user is on the last page, a status change removes that page's only row, and the revalidated server response is an out-of-range empty page with a nonzero total. The user then sees an empty DataTable instead of the empty state. Pagination still renders from `total`, so the user can recover and nothing is trapped. Before this diff, the empty state showed in that case.
  fix: Optionally clamp `page` to the last page once revalidation returns an empty page with a nonzero total, or add a test that documents the behaviour.
  Scope: regression in this diff. It is cosmetic and recoverable.

Coverage:
- Files opened: all seven changed files (the diff and the full `use.fg.ts` / `index.tsx` regions), the bug report and `.agents/prompt-review.md`. I also read the shared `QueryFGSchema`, `FGListResult`, `builder.queries.ts`, and `fg.service.ts` (`changeStatus`, `changeBulkStatus`, bulk Others).
- Not opened: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/DESIGN.md`, the frontend rule catalog, the `frontend-code-review` skill, `docs/modules/inventory/fg/ui.md` and the `owasp.md` report block. I did not apply those checklists. Where I cite a rule above, it comes from the review prompt, not the catalog.
- Atomic bulk status:
  - The service runs in a single transaction. A blocked row throws a 409 and nothing is written, so patching every slug on success is correct.
  - `changed_count` of 0 is harmless.
- Partial Others:
  - `affected` is the count of live locked rows. The patch applies only when `affected === new Set(slugs).size`.
  - A partial result falls back to revalidation. This is correct.
- In-flight revalidation and overlapping writes:
  - `setQueryData` runs before `invalidateQueries`. Its default `cancelRefetch` discards the older fetch.
  - A later write's patch plus invalidation supersedes an earlier revalidation.
  - I found no path where an older result overwrites a newer one.
- Manual refresh:
  - Its state is local, and the `finally` block resets it.
  - Cancellation by an invalidation still resolves, because `refetch` does not throw.
- Cache scoping:
  - The predicate limits patching to object-param keys.
  - Detail keys are strings and are skipped.
  - The only other `inventory.fg` prefix users are invalidations.
  - Trash queries are skipped.
  - A key that fails to parse falls back to plain revalidation.
- Authorization and idempotency:
  - The client holds no authority. Patching follows a server 200.
  - The routes keep `requirePerm` for `inventory:fg:write`. I did not re-check the route wiring line by line.
  - The status and Others PATCHes are idempotent by value.
  - No new POST is added.
- Races on the server:
  - Row locks (`lockFGRow`, `lockLiveFGsBySlug`) are unchanged.
  - No new check-then-act is introduced.
- HTTP N+1: no new per-row requests. The patch is in memory, and the same invalidation runs once per mutation.
- OWASP:
  - A01: no new client-side authority.
  - A03/XSS: no new HTML sink.
  - A04/A05: no new data store or transport.
  - A09: the existing activity log is untouched.
  - The remaining API Top 10 rows are n/a for a client-cache change. I did not fill the `owasp.md` report block line by line.
- Evidence: the bug report's RED/GREEN and Chrome results are consistent with the tests I read (the tests that hold the GET deferred and assert no skeleton, a stable table and an enabled Others action).

Limitations:
- I did not run tests, the gate or the browser cases. The browser and gate evidence is taken from the bug report.
- I did not trace `fg.route.ts` line by line. I relied on the controller and service grep and on the bug report's statement that the routes require `inventory:fg:write`.
- I did not read the `FGToolbar` implementation, so the refresh icon and aria-label wiring is verified only through the permissions test.
- I did not open the `FG_INCLUDE` / `mapFGResponse` mapping, so I cannot confirm that `updated_by` in the PATCH response matches the list shape.

## Author dispositions

- F1: Added a direct cache test for status, Others, Trash, malformed query keys, and two cached pages.
- F1 overlap: Deferred the additional test for TanStack Query's fetch cancellation. Round 2 agreed.
- F2: Accepted. The bulk response omits per-row metadata. Revalidation supplies that metadata and the server's order.
- F3: Accepted. Keep pagination available when another page still has matching products.
- Coverage: Round 2 checked the required rules and callers omitted in this round.
