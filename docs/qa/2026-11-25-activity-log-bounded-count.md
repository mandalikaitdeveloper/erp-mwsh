# QA: Activity log bounded list count (#441)

Date: 2026-11-25 · Branch: `feature/activity-log-bounded-count` · Plan: [2026-11-25-activity-log-bounded-count](../plans/2026-11-25-activity-log-bounded-count.md)
Modules: [activity-log](../modules/activity-log/README.md)
Head commit: `03a7a73b2` (report after QA final review r1; code unchanged since `33485d207`) · Team mode: solo · QA holder: Mikael Aditya N (run by claude:claude-opus-5-5)
Result: PASS · Sign-off: Mikael Aditya N, 2026-11-25 (black box signed by the user in the end stop)

## Environment

- API: `localhost:3110` (API black box) and `localhost:3000` (behind the web proxy) · Web: `localhost:3001` (Vite dev) · Database: `flamboyan_albc_be` (track development database, seeded; never the production database)
- QA data: 10,050 rows `qa-capped@albc.local`, 25 rows `qa-exact@albc.local`, 3 rows `qa-tie@albc.local` with one equal `created_at`.
- Accounts per role: `qa-activity-log@albc.local` (role `developer`, system position) for the screen; a local token of the seeded superadmin (all permissions) and of `staff-purchasing@flamboyan.local` (no permission) for `curl`. No password or token appears in this report.
- Tools: Orca built-in browser (Orca 1.4.271), `curl`.
- Screenshots: `.design-board/qa/activity-log-bounded-count/` (local, gitignored).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC16, AC21 | main | `GET /api/app/activity-logs?email=qa-capped@albc.local&take=20` | `total` 10000, `total_capped` true | 10000, true | PASS | response excerpt |
| BB2 | AC24 | boundary | same with `take=30` | 10000, true | 10000, true | PASS | response excerpt |
| BB3 | AC25 | boundary | same with `take=500&page=20` | 200, rows 9,501–10,000 | 200, first id 9501 | PASS | response excerpt |
| BB4 | AC22 | main | `email=qa-exact@albc.local&take=20` | `total` 25, `total_capped` false | 25, false | PASS | response excerpt |
| BB5 | AC18 | boundary | `email=qa-none@albc.local` | empty items, 0, false | [], 0, false | PASS | response excerpt |
| BB6 | AC12 | boundary | `email=qa-tie@albc.local&take=2`, page 1 and page 2 | [10078, 10077], then [10076] | [10078, 10077], [10076] | PASS | response excerpt |
| BB7 | AC23 | permission | no token | 401 | 401 | PASS | status code |
| BB8 | AC23 | permission | token without `activity_log:read` | 403 | 403 | PASS | status code |
| BB9 | AB6 | negative | `take=20&page=501` | 422 `VALIDATION_ERROR` "Halaman melebihi batas data" | 422 | PASS | response excerpt |
| BB10 | S22 (N4) | negative | `search` and `email` of 101 characters | 422 `VALIDATION_ERROR` | 422 and 422 | PASS | response excerpt |
| BB11 | AC27 | main | `search=qa capped row&take=20` | 10000, true (trigram count path) | 10000, true | PASS | response excerpt |
| BB12 | AC21 | main (screen) | Open `/activity-log?email=qa-capped@albc.local&take=20` | Footer "Menampilkan 1-20 dari 10.000+", pager "1 / 500", info text | as expected | PASS | `bb-ui1-capped-take20.png` |
| BB13 | AC21, BR11 | main (screen) | Click "Halaman terakhir" | page 500; "Menampilkan 9.981-10.000 dari 10.000+"; "500 / 500" | as expected | PASS | `bb-ui2-capped-take20-last-page.png` |
| BB14 | AC24 | boundary (screen) | `take=30`, then "Halaman terakhir" | "1-30 dari 10.000+", "1 / 333"; page 333; info text | as expected | PASS | `bb-ui-capped-take30-last-page.png` |
| BB15 | AC25 | boundary (screen) | `take=500`, then "Halaman terakhir" | "1-500 dari 10.000+", "1 / 20"; page 20; info text | as expected | PASS | `bb-ui-capped-take500-last-page.png` |
| BB16 | AC22 | main (screen) | `email=qa-exact@albc.local&take=20` | "Menampilkan 1-20 dari 25", "1 / 2", no info text | as expected | PASS | `bb-ui-exact-25.png` |
| BB17 | AC18 | empty state (screen) | `email=qa-none@albc.local` | "Menampilkan 0-0 dari 0", "Tidak ada data ditemukan." | as expected | PASS | `bb-ui-empty.png` |
| BB18 | S22 (N4) | boundary (screen) | Type 105 characters into "Cari deskripsi..." | The input keeps 100; URL `search` has 100; the page loads | input 100, URL 100, page loaded | PASS | `bb-ui-search-maxlength.png` |

Loading state: unchanged legacy skeleton (`ui.md` → States); not part of this change.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR7 | `apps/api/src/modules/application/activity-log/activity-log.service.ts:43` | `orderBy` `created_at desc, id desc` | `apps/api/src/test/activity-log/service.test.ts` → AC12, AC13, AC14, AC15 | PASS | plan check: Incremental Sort, no full Sort (`docs/benchmarks/2026-11-25-activity-log-bounded-count/plans/plan-check.out`) |
| WB2 | BR8 | `apps/api/src/modules/application/activity-log/activity-log.service.ts:53` | `take` set (no text filter) and not set (`search` or `email`) | AC16, AC17 (no text filter); AC26 search, AC26 email, AC27 (text filter); `apps/api/src/test/migration/activity-log-index-plans.test.ts` (trigram plan) | PASS | benchmark n5: 10,001 rows without a text filter; Bitmap Index Scan with one |
| WB3 | BR9 | `apps/api/src/modules/application/activity-log/activity-log.service.ts:57-58` | `counted > 10000` true and false | AC16 (true), AC17 (false at exactly 10,000), AC18 (0), AC27 (true with search) | PASS | |
| WB4 | BR9 contract | `packages/shared/src/activity-log/activity-log.schema.ts:43` (`total_capped` optional) | present, absent, non-boolean | `packages/shared/src/activity-log/activity-log.schema.test.ts:76` → BR9 group | PASS | optional by design (N1) |
| WB5 | BR10 | `apps/web/src/components/ui/table/data-table-pagination.tsx:36-37` | prop true, false, absent | `apps/web/src/test/components/table/data-table-pagination.test.tsx` (capped cases, "without totalCapped" fallback cases, exact 10000 `take=30` false) | PASS | CODE fe r1 F1 fixed |
| WB6 | BR10 | `apps/web/src/features/activity-log/components/index.tsx:36` | `total_capped ?? false` | `apps/web/src/test/activity-log/activity-log-total.test.tsx` → AC21, AC22, AC24, AC25, exact 10000 `take=30` | PASS | real `ActivityLogPage` and `DataTable`, mocked hook |
| WB7 | BR11 | `apps/web/src/components/ui/table/data-table-pagination.tsx:35` (`listPageCount`) | last page at `take` 20, 30, 500 | AC21, AC24, AC25 tests assert `onPageChange` 500, 333, 20 | PASS | |
| WB8 | BR12 | `apps/api/src/modules/application/activity-log/activity-log.service.ts:26` (one `where` for both queries) | each filter | AC19 (activity), AC26 search, AC26 email, AC26 date range | PASS | |
| WB9 | S22 (N4) | `packages/shared/src/activity-log/activity-log.schema.ts:6-7`; `apps/web/src/features/activity-log/components/filter-bar.tsx:44,54` | 100 accepted, 101 refused; input `maxLength` | `packages/shared/src/activity-log/activity-log.schema.test.ts:46` (S22 group); `apps/api/src/test/activity-log/route.test.ts:65`; `apps/web/src/test/activity-log/activity-log-filter-bar.test.tsx:21` | PASS | |
| WB10 | AC23 | `apps/api/src/modules/application/activity-log/activity-log.route.ts:19,26,33` (`requirePerm`) | 401, 403 on `GET /`, `POST /clean`, `GET /clean/:jobId` | `apps/api/src/test/activity-log/route.test.ts` | PASS | `GET /clean/:jobId` cases added (CODE branch r1 F1) |

Error paths: the service throws no new `AppError`; the list has no transaction or lock. N+1: two fixed queries in one `Promise.all` (D09).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-25-activity-log-bounded-count-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-25-activity-log-bounded-count-fe-security.md` | 0 | PASS |

`check:security` on the merged branch: security-quality PASS (40 files, 2 scopes; plan ledger row `baseline O7`).

CODE review (another model family): `codex:gpt-6-luna` (medium), whole branch round 2, verdict APPROVED, record
`docs/reviews/2026-11-25-activity-log-bounded-count-code-branch-r2.md`.

## Findings

No QA finding. Review findings of the run (all closed) are in the plan ledger and `docs/reviews/2026-11-25-activity-log-bounded-count-*`.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (QA position, solo; run by claude:claude-opus-5-5), 2026-11-25. Black box sign-off (solo mode): Mikael Aditya N (user), 2026-11-25, end stop answer "Ya, OK".
