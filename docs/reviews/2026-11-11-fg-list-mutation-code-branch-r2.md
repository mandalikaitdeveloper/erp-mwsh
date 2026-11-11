# CODE review round 2 for Finished Goods list updates

- Reviewed commit: `c4b1e91d03d85eaf3bb93391f402496b0cb46cbb`.
- Base commit: `14e5f39184cbba2ee7d6e3e78759b7878be4c786`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.
- Scope: Rule and caller coverage.

## Reviewer response

Verdict: APPROVED

## Summary

I found no high or medium findings. The three round-1 lows stay low, and F1 is the only one I would not defer without a small test. This round adds three new lows: F4 (generic empty-row text), F5 (`ui.md` is silent) and F6 (out-of-order PATCH). The fix still patches cached rows only after a server 200, and every invalidation cancels older GETs and refetches. The three FG routes keep `requirePerm(inventory:fgWrite)` and `validate(...)` (`fg.route.ts:91-114`). That matches the security evidence file.

## Findings

All lows.

- **F1: helper branches untested (round 1 F1). Defer with a condition.**
  - Rule: FQ01 says a pure helper MUST be tested, and testing-policy covers "cache invalidation, mutations, races".
  - Path: `fg-list-cache.ts:92-118`.
  - Evidence: the hook tests only drive `exclude_status` and `{}`. The `trash` skip, the `status` filter, the `is_others` filter and the unparseable-key fallback have no test.
  - Why deferral is only conditionally safe: these branches decide which cached pages are edited. A bug there is a wrong-data bug, not cosmetic.
  - Fix: add one direct unit test on `updateFGListRows`. It is cheap and has no extra infrastructure.
  - Safe to defer: the overlap test beyond the requested flow. That mechanism is TanStack's `cancelRefetch` behavior, not repo logic.

- **F2: bulk paths patch less metadata (round 1 F2). Disposition safe.**
  - Single-row status uses the confirmed `updated_at` and `updated_by` from the response (`use.fg.ts:138-139`).
  - Bulk status and Others have no per-row response, so they patch only `{ status }` or `{ is_others }` (`use.fg.ts:155`, `:242-244`). Inventing metadata in the browser would break FD09.
  - Order and total stay server-owned (FU06), and the revalidation that follows corrects them.

- **F3: empty page keeps the table (round 1 F3). Disposition safe, but the rationale is incomplete.**
  - Pagination does render in that state. `data.tsx:394` renders `DataTablePagination` with `total` > 0. `data-table-pagination.tsx:109-118` enables Next and Last when `page < totalPages`. The first and previous buttons (`:91`, `:100`) are enabled when `page > 1`. The user can navigate away.
  - What the user sees in the body is the shared grid's generic "Tidak ada data ditemukan." (`data-table-grid.tsx:287`). DS-G06 forbids that generic text.
  - It is a transient, recoverable state. I did not confirm whether the server clamps an out-of-range `page` (`fg.service.ts:200` uses `GetPagination`). Record it as accepted, not as "no text".

- **F4: generic empty-row text now reachable (new). Low, DS-G06.**
  - The text is in the shared `data-table-grid.tsx` and the component is not in this diff.
  - `hasProducts` makes this body reachable on the FG list. Fix later with a prop on `DataTable`, or clamp `page` when an empty page has a nonzero total.

- **F5: `docs/modules/inventory/fg/ui.md` does not cover the changed list behavior (new). Low.**
  - The file has no list loading mode line for "Daftar Produk". It does not say that confirmed rows are patched in place, that the refresh icon spins only for a manual refresh, or that a zero-row page keeps the table.
  - `frontend-code-review` step 3 expects a recorded mode.
  - Fix: add three short lines.

- **F6: out-of-order PATCH responses (new, informational). Low, not actionable.** I separated the two cases:
  - **Cancelled older GETs: handled.**
    - Every mutation `onSuccess` calls `invalidate()` with `queryKey: [INVENTORY_FG_KEY], type: "all"`, which cancels in-flight GETs and starts a new one.
    - A stale GET therefore cannot overwrite the newer cache. Round 1 reached the same conclusion.
  - **Out-of-order PATCH responses: only a transient value.**
    - If the older write's response arrives last, `setQueryData` briefly shows the older value.
    - The invalidation runs in that same `onSuccess`. Both server writes have committed by then, so the final GET returns the server's last committed state.
    - The window is bounded by one GET, and the server is the source of truth.
    - An `updated_at` monotonic guard would be extra code for a flicker. I would not add it.
  - The save dialog and the bulk bar already prevent most overlap, so I see no actionable risk.

Not findings:
- **Others during a background refresh:** `isFetching={isFetching && !meta}` (`index.tsx:135`) keeps the Others action enabled during a background refresh. That is correct per DS-M04, and the new test covers it.
- **Remaining literal `["inventory.fg", …]`:** the `mutationKey` literals (`use.fg.ts:152`, `:241`) are still plain strings. They are not query keys, so FA06 is not breached. It is a cosmetic nit.

## Coverage

**Sections applied:**
- **Prompt and review:** the full diff in four slices of at most 150 lines, and the round-1 review in full.
- **`AGENTS.md` and `CLAUDE.md`:** Communication rules, Coding guidelines 3, 5 and 6, Fast path, Standard path (gates and evidence), Frontend rules summary, and Docs table.
- **`docs/product-context.md`:** only the vocabulary hits for FG and Produk (grep, not a full read). The diff adds no new domain term.
- **`docs/modules/inventory/fg/ui.md`:** read in full. See F5.
- **`docs/DESIGN.md`:** DS-G05 (the row checkbox stays enabled, untouched), DS-G06 and DS-M04.
- **`frontend-code-review/SKILL.md`:** read in full, including the high-miss table. I applied the rows FS01, FA06/FD05, FD06, FD09-related, FU04-FU06, FU10 and FQ01.
- **`frontend-dev-flow/references/rules.md`:**
  - FA06, FD06, FD09, FU04, FU05, FU06 and FQ01 read by grep.
  - FD04 and FD05 lines were truncated ("long line omitted"), so I used the high-miss table text for them.
  - FU04: the loading, empty and error states exist.
  - FU05: the refresh button keeps its `aria-label`.
  - FU06: the browser filters cached rows only to mirror a server-confirmed change.
- **`docs/conventions/testing-policy.md`:** read in full. Scope rows for hooks and state, and for presentation. The tests include the RED/GREEN-style hold-the-GET pattern.
- **`fg.route.ts`:** the status, bulk status and forecast-eligibility routes.
- **`list-report-toolbar.tsx`:** read in full. `disabled={isFetching}`, the label switching between "Memuat" and "Muat Ulang", and the spin icon.
- **`fg-toolbar.tsx`:** only the `isFetching` and `onRefresh` props, by grep.
- **Security evidence file:** read in full. Its claims about route permissions and about patching only after success match what I read.

**OWASP report block (frontend-only diff):**
- Idempotency: n/a. No new POST. PATCH is idempotent by value.
- Race conditions: found F6, benign and bounded. No server-side change.
- N+1: not found. I checked that the patch is in memory and that one invalidation runs per mutation.
- A01 / API1 / API5 / API7: not found. Routes verified (`requirePerm`) and the client holds no authority.
- A02 / API8: n/a.
- A03: n/a. No new dependency.
- A04: n/a.
- A05: n/a. No HTML sink and no query construction.
- A06 / API6: n/a.
- A07 / API2: n/a.
- A08: not found. The cache changes only after a server success.
- A09: n/a. The existing activity log is untouched.
- A10: not found. A failed save leaves the cache unchanged (tested).
- API3: n/a.
- API4: n/a.
- API9: n/a.
- API10: n/a.

## Limitations

- I ran no tests, gate or browser.
- I did not read the `DataTable` internals beyond the empty body and the pagination wiring.
- I did not confirm whether `GetPagination` clamps an out-of-range page.
- I did not open `fg-forecast-cache.ts`, so I did not compare the new helper's pattern with it.
- I read `product-context.md` and the OWASP table only partially.

## Author dispositions

- F1: Added the direct cache test. The helper is at lines 6–33 in the reviewed file.
- F2: Accepted. The cache displays only metadata the write response confirms.
- F3 and F4: Accepted. An empty page can show the shared grid's generic message. Pagination lets the user navigate to matching rows.
- F5: Added the paged loading and revalidation behavior to the Finished Goods UI docs.
- F6: Accepted. If writes overlap, an older PATCH response can briefly update a row. The next successful GET restores the server's value.
- Follow-up: Review the test, UI docs, and lesson on `5e9f8cadc885d8ce7a8d95456873732d3b98ba24`. The production diff stays the same.
