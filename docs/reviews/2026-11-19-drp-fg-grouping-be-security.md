# Security review: DRP FG Grouping, ERP integration read (be-erp, T7)

Scope: apps/api (modules/integration/forecast-group, integration.routes.ts, lib/integration-openapi.ts, test/integration/forecast-group.*)
Skill: backend-security-review
Findings: F1 (S22, D10, yellow), F2 (S22, nit), F3 (H06, nit). No red finding.
Remediation: F1 fixed in `c6330ca13` (statement timeout, bounded member read, grouped issuance aggregate). F2 fixed in `fbb2542e9` (status test). F3 rejected: sibling integration routes set no `Cache-Control`, so one change for all integration routes belongs in its own change. Details under each finding.
Re-review: test and typecheck commands are listed under "Re-review results"; the check:security result there is superseded: after the FE evidence file `docs/reviews/2026-11-19-drp-fg-grouping-fe-security.md` was added, `bun run check:security -- --base 56efb12d4 --head HEAD` exited 0 (`security-quality: PASS (33 changed files, 2 security scope(s))`). After CODE review r1 (F1, F2): query plans measured at volume (see "Query plan evidence (D02)"), member read rewritten in `472c96832`, Coverage lines aligned (four queries, 5 s timeout); the final scan result is in the last line of "Query plan evidence (D02)".
Status: PASS

Diff reviewed: `56efb12d4..HEAD` plus the uncommitted T7 work (API part). Commit `25a97cc85` (T4 contract) is in the range; its API part is the scope registry and the shared schema, both read.

## Routes reviewed: 1

- `GET /api/integration/v1/forecast-groups` (`forecast-group.route.ts`): `requireScope("integration:forecast-group:read")` → `validate("query", QueryIntegrationForecastGroupPageSchema)` → `pageHandler`. No other method, no path param.

## Business rules without a test (L007)

None. BR3, BR4, BR5, BR6, BR7, BR8, BR9, BR10, and BR14 each map to a test in `forecast-group.routes.test.ts` or `forecast-group.service.test.ts` (AC5, AC6, AC8–AC14, AC18, AC19, AC21, AB4, AB5). BR1, BR2, BR11, BR12, BR13, and BR15 belong to the DRP tracks.

## Findings

### F1 (yellow, S22, D10): cost of one request is bounded by data size, not by constants

- Where: `forecast-group.service.ts`, the section-key query and the member query.
- Facts: the section-key query computes the issuance sum for every matching group on every page request, because the sort needs all sums. The member query runs `ROW_NUMBER()` and `COUNT(*) OVER` over all members of every section on the page, then keeps 500 per section. A section with 100,000 members is sorted in full for each request. The database has no `statement_timeout` (S22 gap). The integration rate limit is per client (`INTEGRATION_RATE_LIMIT_PER_MIN`).
- Risk: a client key (or a loop in DRP) can run many page requests that each scan the issuance table and sort large groups. [Guessing] The cost is acceptable at the current data size; nobody measured it with 1,000+ groups and 50,000+ FG.
- Disposition: ACCEPTED, fixed in `c6330ca13` (items 2, 3 and the 1b; item 1 below was replaced by the tests). Proposed fix, in order:
  1. Run `EXPLAIN (ANALYZE, BUFFERS)` on both queries with a volume fixture in `/tmp/fg-grouping/` (for example 1,000 groups, 50,000 FG, 12 months of issuance). Record the numbers in the plan ledger.
  2. Add `SET LOCAL statement_timeout = '5s'` as the first statement of the transaction (the DRP budget is 5 s; the Hono timeout is 60 s). A slow read then fails fast instead of holding a connection.
  3. If step 1 shows a slow plan: replace the correlated issuance subquery with one grouped aggregate joined to `forecast_groups`, and bound the member read with a `LATERAL (... ORDER BY role, code LIMIT 500)` per section plus a separate grouped count.

### F2 (nit, S22): raw `role` and `status` are typed, not parsed

- Where: `forecast-group.service.ts`, `MemberRow`.
- Facts: `$queryRaw` returns text for `role` and `status`. The type claims the shared enum values. A new `FGStatus` value in Prisma without the shared enum would reach the wire unchecked. `bun scripts/check-parity.ts --strict` already blocks that drift in CI.
- Disposition: ACCEPTED, fixed in `fbb2542e9`. Fix: added a service test that creates one FG per `FG_STATUS` value and parses the page with `ResponseIntegrationForecastGroupPageSchema`.

### F3 (nit, H06): no `Cache-Control` on the response

- Facts: the sibling integration routes (warehouse, catalog) set none. The DRP API sets `private, no-store` on its own endpoint. The ERP route is server-to-server behind an API key.
- Disposition: REJECTED. No change. Reason: the sibling routes set none, and the DRP API sets `no-store` itself. Fix not applied: add `Cache-Control: private, no-store` for all integration routes in one change if the owner wants it; do not do it for this route alone.

## Coverage (owasp.md)

- Idempotency: n/a. The route is a GET and posts no stock, money, or document.
- Race conditions: not found. The read is one `RepeatableRead` transaction (count, section keys, group members, UNGROUPED members), so the up to four queries see one snapshot. The route writes nothing.
- N+1: not found. Hand review: at most four queries per request (count, section keys, group members, UNGROUPED members), none in a loop and none per section. `fillSections` is a pure in-memory pass over rows already read. ERP has no statement-count helper (T09).
- A01 Access control / API1 / API5 / API7: not found. `requireScope` is the first middleware. A key with only `integration:catalog:read` or only `integration:warehouse:read` gets 403 `INTEGRATION_FORBIDDEN_SCOPE` (AC5, AB4, tested). The group scope does not open the catalog routes (tested). No path id, so no object scope. No outbound request. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No new env var, header, or CORS change. `secureHeaders` and the 60 s timeout are unchanged. See F3 for `Cache-Control`.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. No secret, token, or key code changed.
- A05 Injection: not found. Every raw query is a tagged template (`$queryRaw`) with `Prisma.sql` fragments; no `$queryRawUnsafe`, no `Prisma.raw`. The search value is bound as a parameter after `%`, `_`, and `\` are escaped; the escaping is tested. The group ids in `IN (...)` go through `Prisma.join`. Sort order is fixed in SQL. No user text in a log message or a header.
- A06 Insecure design / API6: not found. The abuse-case walk below is done. The integration rate limit applies per client (`integrationRateLimit`). See F1 for cost per request.
- A07 Authentication / API2: not found. The route sits under `authenticateIntegration` in `integration.routes.ts`; a missing key is 401 (tested). A PASETO user token is not an integration key (S20, existing integration auth tests).
- A08 Data integrity: n/a. The route is read-only and writes no row, so there is no activity log.
- A09 Logging and alerting: not found. No new log line. The search text is not a secret. Alerting has no rule (existing gap).
- A10 Exceptional conditions: not found. Errors come from `validate` and `requireScope` (`AppError`). The service throws nothing of its own; a database failure goes to `errorHandler`.
- API3 Object properties: not found. Strict response schema; the test lists the exact keys of a page, a section, and a member, and rejects `issu|qty|percent|version|deleted_at|updated_by|created_by|warning|eligib` in the body text (AB5, AC7). Issuance only orders the sections inside SQL and never leaves the query. Accepted: the group id and name of an OPEN Prodev group are visible (AB6, user decision Q6).
- API4 Resource consumption: found, F1. Bounded: `take` 1–100, `search` ≤ 100 characters, offset ≤ int32 (422), 500 members per section, 5,000 members and 3 MiB per page (tested with 4-byte UTF-8 data), search columns have trigram indexes (`forecast_groups_name_trgm_idx`, `finish_goods_name_trgm_idx`, `finish_goods_code_trgm_idx`). The database work per request is bounded by a transaction-local `statement_timeout` of 5 s (F1, fixed in `c6330ca13`); the plans are measured under "Query plan evidence (D02)". The database has no global `statement_timeout` (existing gap).
- API9 Inventory: not found. The route is in `docs/integration/openapi.v1.json` (generated; `openapi.test.ts` compares the file with the generator) and in `docs/integration/README.md`.
- API10 Third-party APIs: n/a. The route calls no third party.

## Checked, no issue

- Authorization: 1 route gated by scope; 401, 403 (catalog-only and warehouse-only keys) tests exist. No `requirePerm` applies to integration routes (`requireScope` is the integration equivalent, same as the warehouse route).
- SQL and N+1: tagged templates only; at most four queries; the member query skips when `skip >= total`; count and reads share one snapshot.
- Input: strict query schema; unknown key, `take` 0 and 101, `page` 0, text page, 101-character search, and an offset above int32 each give 422 (tested). An empty `search` means no search.
- Deleted rows: a deleted FG is never a member, never counts in `member_count`, never lifts a group or UNGROUPED through a search match, and never adds issuance to a group (tested, including a deleted FG that matches the search).
- Time zone: the latest closed month uses `latestClosedPeriod` (Asia/Jakarta); a test uses 2026-11-30 20:00 UTC, which is already December in Jakarta.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /forecast-groups | n/a (no body; unknown query key is 422) | ok (read-only, same snapshot rules) | ok (catalog-only and warehouse-only keys get 403) | n/a (no id; no tenant, S09) | ok (`take`, `page`, `search` bounded, 422) | n/a | n/a |

## Not run in this launch

- `bun run check:security` was not run (orchestrator O7 runs it after the source and this file are committed).
- `bun audit` was not run: no dependency changed.

## Remediation detail

- F1 (a): `SET LOCAL statement_timeout = '5s'` is the first statement of the RepeatableRead transaction. No test observes it (a 5 s timeout needs a slow query); verified by reading the service and by the tests staying green. [Likely] it works as intended, because `SET LOCAL` lasts for the transaction.
- F1 (b): the member read is one `LATERAL` per group on the page: a per-group live count and the first 500 members in role then code order (`unnest(ids)` joined to both laterals). UNGROUPED has its own query with `COUNT(*) OVER ()` and `LIMIT 500`. Query count per page is now 4 at most and never depends on the section count. `fillSections` still applies the 5,000-member and 3 MiB budgets.
- F1 (c): the issuance sums come from one grouped aggregate (`GROUP BY forecast_group_id`) joined to `forecast_groups`, not a correlated subquery.
- F1 tests: the existing assertions (AC5, AC6, AC8–AC14, AC18, AC19, AC21) are unchanged and stay green. New test: a section of 600 members sends 500 and keeps `member_count` 600 (it passed before and after the change: it guards behavior, so no RED run exists for it). Not measured: `EXPLAIN ANALYZE` at 1,000 groups and 50,000 FG was not run in this launch.
- F2 test: one FG per `FG_STATUS` value; the page parses with `ResponseIntegrationForecastGroupPageSchema` (passed on first run for the same reason).
- Web caller fix `eec7a353f`: `ENDPOINT_PURPOSE.listForecastGroups` and the endpoint lists in the two integration-docs tests.

## Re-review results

Run from the repo root on `HEAD` after commit `eec7a353f` (slot `flamboyan_fgg_test`, `REDIS_DB` 11):

- `bun run --cwd apps/api test src/test/integration/forecast-group.routes.test.ts src/test/integration/forecast-group.service.test.ts src/test/integration/openapi.test.ts`: exit 0, 56 pass, 0 fail.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/web`: exit 0.
- `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts`: exit 0, 16 pass. `test:ui` on `integration-docs.panel.test.tsx`: exit 0, 6 pass.
- `bun run check:security -- --base 56efb12d4 --head HEAD`: exit 1. Output: `EVIDENCE Evidence is missing frontend-security-review` and `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The scan reports 0 code findings. The range holds `apps/web` changes (the T4 caller fix and `eec7a353f`), so the scan also needs an evidence file with `Scope: apps/web` and `frontend-security-review`. That file is outside this track's ownership; the orchestrator or the FE owner must add it before the scan can pass.

## Query plan evidence (D02)

CODE review r1 F1 asked for `EXPLAIN (ANALYZE, BUFFERS)` of the new queries at volume. Done in the track dev database `flamboyan_fgg` (127.0.0.1, PostgreSQL 18.4). The script refuses any other database.

- Script: `/tmp/fg-grouping/volume.ts` (outside the repo). Commands, run from `apps/api`: `bun /tmp/fg-grouping/volume.ts seed`, `... explain` (`OLD=1` adds the old two-scan member query), `... clean`, `... counts`. Raw output: `/tmp/fg-grouping/vol-explain3.txt`, `vol-explain4.txt`, `plans.json`.
- Fixture: 1,000 forecast groups; 50,000 finish goods (2 % soft-deleted); 40,000 FG in groups with roles (skewed: group 1 has about 1,265 members, the first 25 groups about 6,300), 5,000 FG with a param row without group, 5,000 FG without a param row; 2 channels; 12 months of `fg_issuances` ending at the latest closed month for 34,000 live FG (816,000 rows). `ANALYZE` ran after the seed. Seeding took 328 s.
- Each query was run once cold (first) and five times warm; the table shows the warm minimum and median. Plans are the SQL text of `forecast-group.service.ts` with the same parameters.
- **Caveat: the machine was overloaded.** Load average was 170 to 770 during the runs (12 users, other workers and test runs). Timings inflate and vary a lot: the same plan ran from 15 ms to 1,900 ms. The warm **minimum** is the most reliable column. Treat all absolute numbers as an upper bound. [Likely] unloaded runs are well under half of them; no unloaded run was possible.

| Scenario | Query | Cold ms | Warm min ms | Warm median ms | Main plan nodes |
|---|---|---|---|---|---|
| S1 page 1, take 25, no search | count | 2 | 0 | 0 | Seq forecast_groups; Index finish_goods_pkey, params_pkey (EXISTS stops early) |
| S1 | section keys | 676 | 271 | 289 | Seq forecast_groups; Bitmap fg_issuances_year_month_idx (68k rows); Seq params; Seq finish_goods (hash joins) |
| S1 | group members, 25 groups (about 7,900 rows) | 874 | 352 / 501 | 576 / 533 | Bitmap params (group_id, role) idx; Index finish_goods_pkey per member |
| S1 | UNGROUPED members (last page only) | 132 | 107 | 150 | Seq finish_goods; Seq params |
| S2 page 40, take 25 | count | 0 | 0 | 0 | as S1 |
| S2 | section keys | 244 | 240 | 250 | as S1 |
| S2 | group members, 25 groups | 23 | 15 | 16 | as S1 |
| S3 page 41 (UNGROUPED page) | section keys | 739 | 245 | 248 | as S1 |
| S3 | UNGROUPED members | 137 | 122 | 140 | Seq finish_goods; Seq params |
| S4 search `alp` | count | 94 | 70 | 84 | Seq forecast_groups; Bitmap finish_goods_code_trgm_idx and name_trgm_idx |
| S4 | section keys | 307 | 309 | 326 | trigram bitmaps; Bitmap fg_issuances_year_month_idx |
| S4 | group members, 25 groups | 442 | 403 / 688 | 448 / 1904 | as S1 |
| S4 | UNGROUPED members | 87 | 90 | 99 | Bitmap finish_goods trigram idx; Seq params |
| S5 search `FGGVOL-0123` (code) | count | 150 | 12 | 12 | Bitmap finish_goods_code_trgm_idx (hashed subplan) |
| S5 | section keys | 379 | 253 | 275 | trigram bitmap; Bitmap fg_issuances_year_month_idx |
| S5 | group members, 3 groups | 7 | 5 | 6 | as S1 |
| S5 | UNGROUPED members | 7 | 7 | 7 | Bitmap finish_goods trigram idx |

Where a cell has two values, the first run is the explain3 run (load 190) and the second is the explain4 run (load 210 to 770). Planning time was 0.3 to 3.5 ms in every case.

Findings from the plans:

1. The search path uses the trigram indexes (`finish_goods_code_trgm_idx`, `finish_goods_name_trgm_idx`). The group name scan is a seq scan of 1,000 rows, which is fine. No index is missing for search.
2. The section keys query seq-scans `finish_good_forecast_params` and `finish_goods` (45,000 and 50,000 rows) and bitmap-scans 68,000 issuance rows through `fg_issuances_year_month_idx`. The joins are hash joins over a large share of each table, so a seq scan is the right plan and no index fits. Warm minimum is 240 to 310 ms in every scenario. It is the largest fixed cost per request.
3. The UNGROUPED member query seq-scans `finish_goods` and the params table. UNGROUPED is the complement of the grouped set (10,000 rows here), so no index helps. Warm minimum is 107 to 184 ms. It runs on the last page only.
4. The member read cost grows with the number of member rows read, because each member needs one `finish_goods_pkey` lookup. S1 reads about 7,900 rows (the 25 largest groups, capped at 500 each); the page budget keeps at most 5,000 of them. This skew is deliberately heavy.
5. Old against new member query (same groups, same session, `OLD=1` run): the old query scanned each group twice (one scan for the count, one for the members). The new one scans once and takes the count from `COUNT(*) OVER ()` before `LIMIT`.

| Scenario | Old two-scan, warm min / median ms | New one-scan, warm min / median ms |
|---|---|---|
| S1 (25 groups, about 7,900 rows) | 1,622 / 2,195 | 501 / 533 |
| S2 (25 small groups) | 112 / 131 | 26 / 32 |
| S4 (25 groups) | 1,100 / 1,623 | 688 / 1,904 |
| S5 (3 groups) | 10 / 11 | 4 / 6 |

The new query is faster on the warm minimum in all four cases (3.2×, 4.3×, 1.6×, 2.5×). The S4 median is noise from load (the 25-group page there reads the same 7,900 rows as S1).

Disposition of the queries over 500 ms:

- Group members S1 and S4 reach 500 ms or more on the warm minimum under load 200 or higher. The rewrite (`472c96832`, `perf(integration): read forecast group members and count in one scan`) cut them by 1.6× to 4×. No index migration is proposed: the cost is one primary-key lookup per member row, and the only index that would remove it is a covering index on `finish_goods` that duplicates `slug`, `code`, `name`, and `status`. [Guessing] An unloaded machine reads the same plan well under 500 ms. Residual risk: a page of 25 groups with 500 members each can still cost about 500 ms or more under heavy load; the 5 s `statement_timeout` bounds the worst case. Owner decision if the unloaded number is still too high: stop reading rows beyond the 5,000-member page budget (needs the count and the member rows split again), or add the covering index with the two-phase migration flow.
- Section keys cold runs reached 676 to 739 ms (first run after other activity); warm runs are 240 to 330 ms. No fix: the plan is a hash join over a large share of the tables.

Fixture cleanup: `bun /tmp/fg-grouping/volume.ts clean` deleted the rows by marker (`fg_issuances.created_by = 'fgg-volume'`, `finish_goods.slug LIKE 'fggvol-%'`, `forecast_groups.created_by = 'fgg-volume'`, `issuance_channels.created_by = 'fgg-volume'`) and ran `ANALYZE`. Counts before the seed: groups 0, fgs 0, params 0, issuances 0, channels 0. Counts after the cleanup: groups 0, fgs 0, params 0, issuances 0, channels 0. The database `erp_drp_fgg_trial` and the API on port 3000 were not touched.

Tests on the rewritten query (slot `flamboyan_fgg_test`, `REDIS_DB` 11): `forecast-group.routes.test.ts` and `forecast-group.service.test.ts`: exit 0, 39 pass, 0 fail. One earlier run of the same files at load 200 or higher failed 4 tests (`57014` statement timeout in the 5 s guard and 60 s test timeouts while inserting 12,500 FG); the rerun after the load dropped passed with no code change. The assertions are unchanged.
