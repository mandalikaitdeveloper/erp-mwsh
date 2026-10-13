# Verification Report — PO Lifecycle Item View

- Branch: `feature/po-open-item-view`
- Base: `main` @ `dd54f512`, merged with `main` @ `0aa73087` (merge `401a0461`)
- Contract commit: `f9848a4f` (strictness hardened in `4273042e`)
- Mode: `1 = FULL EXECUTION`
- Executor: inline (executing-plans), Claude Code session
- Spec: `docs/superpowers/specs/2026-10-13-po-lifecycle-item-view-design.md`
- Plan + ledger: `docs/superpowers/plans/2026-10-13-po-lifecycle-item-view.md`

## Scope delivered

- `GET /purchase/po/lines`:
  - Per-item lifecycle list, paginated per line.
  - Includes PO-group continuation flags.
  - RBAC: `read` plus category scoping.
  - Validated by a strict lifecycle query.
- Shared contract: `QueryPurchaseOrderLineSchema` / `ResponsePurchaseOrderLineSchema`.
- Frontend:
  - "Per PO | Per Item" toggle on the Local/Import/Fragrance lifecycle pages, saved per user in `localStorage`.
  - Item table with PO info on each group's first row and two alternating group tones.
  - "Lanjutan" badge on continued groups, plus a note when a group continues on the next page.
  - ETA column matches PO detail.
  - Loader skips the per-PO list prefetch when the user's view is "item".
- No Prisma schema or migration change. `/open-lines` and `/open/by-rm` stay 404 tombstones.

## Final gates

| Gate | Command | Result |
|---|---|---|
| Shared | `cd packages/shared && bun run gate` | exit 0 (round 2, after review fixes) |
| API static | `cd apps/api && NODE_OPTIONS=--max-old-space-size=4096 bun run gate` | exit 0 (round 1; API production code unchanged since, only tests were added) |
| API full suite | `cd apps/api && bun run test` | 3116 pass / **1 fail** (round 1): `forecast.service.get > uses a constant number of database calls` (expected 10 queries, received 11). The same failure reproduces on base `dd54f512` in a temporary worktree, so it predates this branch. |
| API focused (after review fixes) | `bun test --serial po.lines.service.test.ts` / `po.routes.test.ts` | 11 pass / 63 pass |
| Web | `cd apps/web && bun run gate` (conventions, arch, typecheck, logic) | exit 0 (round 2) |
| Web UI | `cd apps/web && bun run test:ui` | see the round-2 result in the PR description (round 1: 136 files / 991 pass) |
| Security | `bun run check:security` | round 1: PASS (26 changed files, 2 scopes); round 2 in the PR description |
| Parity / workflow / whitespace | `bun run check:parity`, `bun run check:workflow`, `git diff --check main...HEAD` | round 1: all 0; round 2 in the PR description |

## Reviews

- Backend security review and code review: `backend-security-evidence.md`. Status: PASS.
- Frontend security review and code review: `frontend-security-evidence.md`. Status: PASS, including the post-review update.
- Whole-branch review by an independent read-only subagent, range `dd54f512..42f41d97`:
  - Verdict: "With fixes". 0 critical, 1 important, 7 minor.
  - The user approved all fixes, and all are applied (see the plan's Execution Deviations and ledger rows 15–18).
  - One minor item is unchanged: an empty page past page 1 shows no pager. The existing per-PO mode behaves the same way.

## Remaining risks (not verified)

1. **Browser and visual behavior is unverified.** The user declined browser verification (`webapp-testing`) for this scope, so no run in a real browser checked:
   - the two group tones and the "Lanjutan" badge;
   - the toggle's keyboard focus;
   - horizontal scroll at about 375 px;
   - the loading, empty and error states;
   - that the choice survives reload and logout/login.

   RTL tests cover grouping, the badge and continuation note, permission-gated links and the ETA rule. Hook tests cover per-user persistence. Recommended: a quick manual check on staging before release.
2. **Search performance at volume is unproven.** The item search uses a Prisma relation `OR` (PO number/slug plus RM snapshots) and a sort on PO columns before OFFSET. The dev DB has only 65 POs and 284 items, so `EXPLAIN` was not meaningful. Watch latency as `RECEIVED` history grows. If it degrades, move to a UNION/raw-SQL search like the existing `list`.
3. **`po.service.ts` is 3,787 lines.** Splitting it is out of scope (spec §8).
4. **A pre-existing red test remains:** the `forecast.service.get` query-count test (see Final gates). It needs a separate fix outside this branch.
5. **Environment notes:**
   - The test DB had missed migration `20261012170000_po_correction_rate_lock`, which was applied with `migrate deploy` against the `.env.test` URL.
   - API `tsc` needs a 4 GB heap on this host.
   - Pre-commit is reliable with `TURBO_CONCURRENCY=1`.

## Readiness

Implementation is complete. **Ready for PR** once the round-2 gates in the PR description pass. This branch is not "Ready to merge" until PR CI is green and the reviews are acknowledged, and not "Ready to deploy" until risk 1 (visual check) is accepted or done.
