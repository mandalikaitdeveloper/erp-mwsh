# Table export and print — backend security and quality review

Scope: apps/api, retained report changes against `772206d9`, including new untracked report helpers/tests.
Skills: backend-security-review, backend-code-review, rbac-permissions
Status: PASS
Quality correction review: RM findings corrected; final correction check is explicitly implementer self-review.
Findings: No blocking authorization, SQL injection, sensitive-data projection or report-boundary security finding. The two RM display regressions below are resolved.
Reviewer: Independent of the backend implementation. Review-only; no backend source edits or database/heavy runner launched.

## Code Review Summary

Two confirmed issues were corrected:

### 1. Master RM selects planning values using the CSV mode

FilePath: `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` lines 503, 507, 512–515.

The new report chooses need, monthly forecast and safety values with `query.export_mode === "table"`. The existing frontend sends that mode for both Master RM and recommendation tables. Existing `renderRmPlanningReport` chooses recommendations with `query.group !== undefined`: Master RM prints engine final/base monthly values, first-month forecast minus stock, engine safety, `row.total_need` and `row.total_need_horizon_effective`. Reused `singleValue` additionally always prefers planning total_need. Consequently a Master RM report can contain planning values that differ from its previous printed table.

Resolution: the report now selects recommendation projection with `query.group !== undefined`, matching the original renderer. Master monthly values and first-month-minus-stock need use the existing returned engine fields; grouped values use existing planning fields. Total need, recommendation, safety and effective horizon follow the same distinction. The targeted fixture uses inactive FG source mode, an engine forecast of 70 and a planning override of 20, asserting Master FC 70/Pembelian 70 and grouped NEED 20. Existing `applyRmPlanning` calculations remain unchanged.

### 2. RM report loses existing titles and period header labels

FilePath: `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` line 515.

The new response hard-codes `Forecast RM` and derives labels with `key.replaceAll("_", " ")`. This produces raw dynamic identifiers such as `forecast-values:2026:10` instead of the prior FC/NEED/ACT/PO period labels, and discards the Master RM/Rekomendasi FFO/FP Import/FP Local titles. The typed frontend directly uses these server titles/labels.

Resolution: the response restores Master RM/Rekomendasi FFO/FP Import/FP Local titles, original static labels, and FC/NEED/ACT/PO month-name/year headers. Source comparison checked all group title branches against the original renderer; the targeted test verifies Master and FFO titles plus FC/NEED Jan 2026 headers.

## Security evidence

The retained twelve datasets are master FG/RM, Suppliers/Fragrance, issuance FG/RM normal and rekap, Forecast FG/Others/RM and Recipe. Excluded stock/channel/admin/purchase/Unit/Outlet/Warehouse/Groups/History/Materials report additions are outside the final implementation. Existing RM supplier-form and issuance-import changes visible against the baseline are separate work.

- Every new POST report route explicitly applies `requirePerm`, 16 MiB `bodyLimit`, and canonical shared JSON validation before its controller. Master/forecast/recipe reports use their existing read permission. Issuance print uses read and CSV uses the pre-existing export permission; lock/write/import permissions remain separate. Static report paths precede dynamic slug handlers. No new permission key or auth mechanism is introduced.
- Canonical requests distinguish ALL from SELECTED, reject mixed/empty/duplicate selection, bound selection to 50,000 IDs, allowlist columns/sort values, and reject paging/legacy query fields. ALL does not receive selection. Product slug membership is checked against the same active dataset/filter before a complete report is emitted; generic 409 errors do not enumerate missing IDs.
- Reports use read-only repeatable-read transactions. Master resolvers count before relation loading; issuance uses count-only scope before ID/product/issuance loading; forecast scope counts before loading the batched forecast rows; recipe preflights final expanded ingredient row count. Caps apply to emitted report rows. Selected bindings use one parameterized PostgreSQL array or batches of 1,000 ORM IDs; the 50,000 selected limit does not become 50,000 SQL placeholders.
- Raw SQL uses Prisma tagged templates/Sql fragments; dynamic ordering uses fixed allowlisted expressions and deterministic identity tie-breaks. Existing row mappers and domain calculations are reused. Reporting adds no forecast/stock/recipe/planning writes, lock operations, transaction mutations or queue jobs.
- Master FG/RM controllers derive separate forecast read permission through `hasPerm`; resolvers remove unauthorized forecast columns before the public projection and reject requests with no permitted columns. Flat rows contain only selected allowed export keys, without raw model IDs, deleted_at, credentials or nested private entities. Supplier/Fragrance membership retains its domain predicate. Typed forecast/issuance/recipe responses are parsed against canonical response schemas.
- Each successful POST report controller calls `logActivity` after service success (R002), recording dataset/format/scope/column count, without selected IDs, report bodies, search values, tokens or row payloads. Print returns `sendSuccess` (R004); CSV uses existing `csvResponse`. Base schema objects remain in shared (R005); routes retain default exports (R006). No added coercion or any/unsafe raw-query API was found (R001/R009).
- CSV responses retain UTF-8 BOM, CRLF, quoted/escaped cells and spreadsheet formula-prefix protection. Existing canonical import/export headers remain for default master and normal issuance CSV; report-specific column projections are deliberate. No new upload, S3 filename, worker payload, Redis key or remote fetch boundary is introduced.
- Existing GET route permission/validation chains remain. Legacy paginated list wrappers retain their response envelopes and write handlers. Shared internal reads add an optional report scope rather than forcing unpaginated behavior on normal lists. Existing committed RM issuance-order/exclusion corrections are separate baseline-visible changes, not newly invented report behavior.

## Verification and limits

Service and app.request route suites exist for retained master, issuance and forecast reports, covering complete scopes, selected membership, invalid bodies, authorization, report metadata, CSV framing, cap/bind-limit boundaries and projections. Coordinator evidence: focused C/issuance 22 tests / 488 assertions passed; final FG surplus/coverage and invalid-column case passed (1 test / 5 assertions); final RM Master/group projection and valid 50,000-row Others selection case passed (1 test / 14 assertions, 7.42 seconds); final API typecheck exited 0. The coordinator restored PostgreSQL and Redis after the affected suites. Final API build, workflow/parity checks and diff check also exited 0; previously reported architecture gates passed. Final consolidated gate reporting remains coordinator-owned.

Re-review: Both RM corrections were checked against the original `renderRmPlanningReport` projection, title/header mappings and existing `applyRmPlanning` behavior. The direct-RM Others report count/read uses a parameterized slug array before batched hydration, and the final valid 50,000-row test passed without a bind-limit failure. Empty PURE projections and duplicate expanded columns now produce a controlled 400 error. No remaining confirmed blocker was found in this bounded source check.

Review limitation: the original security/quality findings were independently reviewed. The final correction source check and this evidence update were performed by the implementing backend worker because the documentation reviewer could not complete its follow-up due to a network permission failure. This is an explicit self-review, not an independent final approval, and no runner or additional production edit was performed during closeout.

Remediation: RM projection and title corrections applied. Recipe CSV now uses canonical headers, ingredient rows and reversible text encoding. FG issuance CSV preserves channel quantities and uses channel codes as headers. Authorization, parameterized reads, snapshot isolation and row caps are retained. Scoped round-trip and route regressions passed; API build/typecheck/conventions/architecture passed.
