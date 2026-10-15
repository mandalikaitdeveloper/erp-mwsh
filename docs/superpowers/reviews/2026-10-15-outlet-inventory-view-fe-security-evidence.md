# Outlet inventory view — frontend security evidence

Scope: apps/web — `apps/web/src/features/outlet/stock/**`, `apps/web/src/features/outlet/components/detail.tsx`, `apps/web/src/features/outlet/components/table/columns.tsx`, `apps/web/src/app/(application)/outlet/stock/**`, `apps/web/src/app/(application)/outlet/$slug/**`, `apps/web/src/components/layout/sidebar.config.ts`, and `apps/web/src/test/outlet/stock/**`.

Skill: frontend-security-review (checklist §1–§7) with rbac-permissions (Checklist B). Branch `feature/outlet-inventory-view`. Diff: `git diff 978c6b38..HEAD -- apps/web` at HEAD `dedae95a`. Contract commit `978c6b38d351405511269491997be5ac132f5972`.

Reviewer: FE executor, task `task_457ddd119bc1`. This is a self-review by the implementer. The cross-agent code review is a separate stage.

## Review

| Area | Check | Evidence | Result |
|---|---|---|---|
| §1 Authorization | Route guards on all new pages | `outlet/stock/index.tsx:12`: `beforeLoad` requires `PERMISSIONS.outlet.stockRead`. `outlet/$slug/index.tsx:19`: `beforeLoad` requires `PERMISSIONS.outlet.read` or `PERMISSIONS.outlet.stockRead`. | Pass |
| §1 Component gating | Component level UI guards | `detail.tsx:90`, `:135`: `<Can perm={PERMISSIONS.outlet.read}>` guards master information. `<Can perm={PERMISSIONS.outlet.stockRead}>` guards the stock card. | Pass |
| §1 Navigation gating | Sidebar navigation gating | `sidebar.config.ts:39`, `:43`: "Stok Outlet" item requires `outlet:stock:read`. Toko group permission list includes `outlet:stock:read`. Tests pass. | Pass |
| §1 Write controls | Mutation and write controls | Read-only feature. No create, edit, delete, or import controls exist in the UI. | Pass (N/A) |
| §2 Token storage | No credentials in Web Storage | Tokens stay in memory and the httpOnly cookie flow. Zero use of `localStorage` or `sessionStorage` in the feature. | Pass |
| §3 Redirect safety | Safe navigation targets | No redirect uses user-supplied or query-string URLs. Back links use hardcoded application paths `/outlet` and `/outlet/stock`. | Pass |
| §4 Content rendering | No unescaped HTML | Zero instances of `dangerouslySetInnerHTML`. React renders all text through safe text nodes. | Pass |
| §5 Validation | Response validation boundary | `stock.service.ts:25`, `:48`: parse responses through `@erp/shared` Zod schemas. Invalid payloads throw `ApiClientError` with 502 status. | Pass |
| §6 Auth errors | Standard error handling | Service delegates HTTP requests to `apiFetch`. Handlers catch `ApiClientError` and show user messages. | Pass |
| §7 Secrets | No client credentials | No new `VITE_*` environment variables added. Zero secrets in client code. | Pass |
| Automated scan | `bun run check:security -- --base 978c6b38 --head HEAD` | Automated security scanner reports 0 code findings. | Pass |

Findings:

1. **Low — temporary flash of slug in detail header during stock-only initial load.** `apps/web/src/features/outlet/components/detail.tsx:55`. When a user has only `outlet:stock:read`, the outlet master query is skipped. The header falls back to `slug` as the outlet name until the stock detail query resolves.
   Proposed fix: Display a skeleton shimmer placeholder in `OutletHeaderCard` while the stock query is in loading state, rather than showing the raw slug string.
2. **Informational — missing explicit error boundary for unexpected React render errors in stock card.** `apps/web/src/features/outlet/stock/components/stock-card.tsx:28`. The route defines an `errorComponent`, but the inner card relies on local error state.
   Proposed fix: Wrap `OutletStockCard` in a component error boundary to isolate render issues without crashing the whole detail layout.

## Disposition

The coordinator decided each finding with receiving-code-review and verified it against the code (Task 14 dispatch `ctx_66640156fbc8`).

| Finding | Decision | Fix |
|---|---|---|
| 1 Low — temporary flash of slug in header | Accepted | `apps/web/src/features/outlet/components/detail.tsx`: while stock query is loading and user lacks `outlet:read`, render `Skeleton` components for name, code, and type. Logic extracted into pure helper `resolveOutletHeaderSource` (`detail-header.ts`). Tested in `src/test/outlet/stock/detail-header.test.ts`. |
| 2 Info — missing explicit error boundary | Rejected (YAGNI) | No code change. `OutletStockCard` handles query error states locally, and the route defines `errorComponent`. A boundary catches only render bugs and is outside the approved spec. |

Fix commit: `0070c1b3` (`fix(web): render skeleton header during stock-only initial load`).

Tests (RED before fix, then GREEN):
- `src/test/outlet/stock/detail-header.test.ts`: `resolveOutletHeaderSource` returns `state: "skeleton"` when `canInfo` is false and `isStockLoading` is true. RED received module not found error. GREEN passed 4 tests.

Remediation: finding 1 fixed in `0070c1b3`. Finding 2 rejected (YAGNI).

Re-review: frontend-security-review checklist §1–§7 repeated on `git diff 978c6b38..HEAD -- apps/web` at `0070c1b3`. Header rendering uses `Skeleton` during stock-only loading and avoids raw slug flash. Zero credentials in storage, no unvalidated redirects, no unescaped HTML, response shapes validated via Zod schemas. Full test suite passes: `cd apps/web && bun run gate` exits 0. `bun run check:security -- --base 978c6b38 --head HEAD`: exit 0.

Resolution: CLOSED — finding 1 fixed in 0070c1b3, finding 2 rejected (YAGNI)

Status: PASS
