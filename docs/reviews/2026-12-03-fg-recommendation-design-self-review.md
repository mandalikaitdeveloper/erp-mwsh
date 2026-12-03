# FG Recommendation Design Self-review

## Part A — BR/AC coverage

| Design rule | Screen/API coverage | Check |
|---|---|---|
| BR1–BR3, AC1–AC3 | Eligible FG and pair rows, stable order, FG-group paging, recipe placeholder | Implemented; no DB fixture run in this worktree. |
| BR4–BR6, AC4–AC6 | Off-page RM contributors, known subtotal and missing signal, independent RM recommendation | Implemented through BOM projection and RM read reuse; no DB fixture run. |
| BR7–BR9, AC7–AC9 | URL period inputs, canonical category correction panel, separate read and correction permissions | Implemented; correction uses existing Purchase APIs. |
| BR10–BR12, AC10–AC12 | ALL/SELECTED CSV and print, stable pair IDs, dedupe, membership check, 50,000-row cap | Implemented; shared schema tests cover dedupe and strict report query. API endpoint tests remain open. |
| AC13 | Flat List Report, stable FG/RM order, repeated FG identity, alternating FG group surface, group border, no expand | Implemented; browser visual comparison remains open. |

The persistence decision in `data.md` selects a read-only model and adds no migration. It is a design choice, not a BR row.

## Part B — abuse cases

| Abuse case | Control | Status |
|---|---|---|
| AB1 unauthorized list/report | Dedicated `requirePerm` on each route | Reviewed; endpoint test missing because test DB configuration is absent. |
| AB2 cross-category correction | Existing candidate correction route and server category/scope checks | Reused canonical path. |
| AB3 stale correction | Existing expected-version correction workflow | Reused canonical path. |
| AB4 tenant boundary assumption | Feature adds no organization boundary | No isolation claim made. |
| AB5 duplicate contribution or correction | Pair line aggregation; one RM-period correction | Implemented by grouping duplicate recipe lines and stable pair IDs. |
| AB6 forged report selection | Deduplicate, validate exact current membership, cap rows and request body | Implemented; API integration test missing. |
| AB7 missing recipe/forecast | FG placeholder and explicit incomplete signals | Implemented; no DB fixture run. |

## Decisions and open gaps

- Reuse current forecast, recipe, BOM, RM, stock, Open PO, and Work Order reads. Add no tables or migrations.
- Keep RM recommendation and planning values visibly RM-scoped; calculate pair needs from BOM allocation.
- Reuse the canonical Purchase correction panel and correction endpoints; add no parallel lifecycle.
- API DB-backed tests and browser visual comparison remain unverified because the worktree lacks database configuration and browser verification was not requested.
- Full API verification stopped at migration discovery because no `DATABASE_URL`, `.env`, or `.env.test` is present.
