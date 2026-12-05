# QA: Forecast FG top 6 forecast groups

Date: 2026-12-05 · Branch: `feature/forecast-group-top6-gold` · Plan: [2026-12-05-forecast-group-top6](../plans/2026-12-05-forecast-group-top6.md)
Modules: [forecast / group-top6](../modules/forecast/group-top6/README.md)
Head commit: `892318e8c` · Team mode: team · QA holder: Mikael Aditya N
Result: PASS · Sign-off: Mikael Aditya N (QA, run by claude:claude-opus-5-5), 2026-12-05

## Environment

- API: `http://localhost:3100` · Web: `http://localhost:3101` · Database: `flamboyan_top6`, a `pg_dump` copy of the local development database (not production). Test suites: `flamboyan_top6_test`, `flamboyan_top6_be_test`.
- Accounts per role: developer account of the seed (system position); the API test tokens `forecast:read` and no permission (`apps/api/src/test/reports/forecast-reports.routes.test.ts`).
- Tools: Orca browser (live QA by claude:haiku, screenshots checked by the orchestrator), curl against the API, `bun test`, Vitest.
- Screenshots stay outside the repository (Orca screenshot folder of this machine).

## Black box

Expected ranks came from `GET /api/app/forecast?take=25&page=1|2` on the copy: page 1 = #1 GORGEOUS TUBEROSE, #2 ONLY THE BRAVE, #3 HOLY SWEET, #4 NO1 (4 rows); page 2 = #4 NO1 (3 rows), #5 UNSTOPPABLE, #6 SEDUCTION, #7 ROMANTICA EXOTICA, #8 HYPNOTIZED, #9 REMEMBER ME.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Read ranks on page 1 | Ranks follow group sales M−1, highest first | GORGEOUS TUBEROSE 1, ONLY THE BRAVE 2, HOLY SWEET 3, NO1 4 | PASS | API response; service test AC1 |
| BB2 | AC2 | boundary | Two groups with equal sales 400 | Name order: Alpha 1, Beta 2 | Alpha 1, Beta 2 | PASS | `forecast.service.test.ts` → "breaks equal last-month sales by group name key (BR1, AC2)" |
| BB3 | AC3 | negative | Groups with sales 0 | No rank, no highlight | rank null for the 3 zero-sales groups | PASS | service test AC3 |
| BB4 | AC4 | boundary | Open `/forecast?take=25&page=2` | Rest of #4 and #5, #6 highlighted; #7 not | NO1 `bg-highlight/20` "#4 NO1"; UNSTOPPABLE `bg-highlight/12` (now `/6`) "#5"; SEDUCTION `bg-highlight/20` "#6"; ROMANTICA first row `bg-primary/5 border-t-highlight`, no pill | PASS | live QA S2, S2b |
| BB5 | AC5 | main | Search "UNSTOPPABLE" | Group keeps "#5" and the light tint | 5 of 5 rows with "#5 UNSTOPPABLE" and the light tint | PASS | live QA S3 |
| BB6 | AC6 | main | Page 1 table | Odd ranks light, even ranks strong, pill on top 6 only, left gold edge | rank 1/3 `bg-highlight/6`, rank 2 `bg-highlight/20`, `border-l-highlight` on the first cell, pills "#1".."#4" | PASS | live QA recheck S5 (after the 6 % change) |
| BB7 | AC6 | boundary | Row after #6 | Thick gold line above the first non-top row | 4px line, computed `rgb(184, 147, 90)` | PASS | live QA S2b |
| BB8 | AC7 | main | Groups #7, #8, #9 and FG without a group | Adjacent groups differ, not gold; ungrouped rows plain | ROMANTICA `bg-primary/5`, HYPNOTIZED `bg-info/10`, REMEMBER ME `bg-secondary/60`; GS15-* (no group in the database) without tint | PASS | live QA S2; `psql` on the copy |
| BB9 | AC8 | main | Print PDF of page 1 query | Same tints, rank pills, boundary, cycle colors | `grp-top-light` rgb(251, 249, 245), `grp-top-strong` rgb(241, 233, 222), pills "#1 GORGEOUS TUBEROSE", ROMANTICA `grp-boundary grp-c0`, HYPNOTIZED `grp-c1` | PASS | live QA S4, S7 |
| BB10 | AC8 | negative | Group keys on CSV and Others routes; key without `fg_name` | 422 | 422 on `report/csv`, `others/report/print`, `others/report/csv`, and rank-only print | PASS | `forecast-reports.routes.test.ts` |
| BB11 | AC8 | permission | Print without token / without `forecast:read` | 401 / 403 | 401 / 403 | PASS | `forecast-reports.routes.test.ts` → "forecast report auth and typed response" |
| BB12 | AC9 | main | Palette test | `--highlight: #B8935A`, foreground token, no `gold` in screen source | 4 tests pass | PASS | `palette.arch.test.ts` → "defines highlight tokens for forecast group rank" |
| BB13 | – | state | Loading, empty, and error states of the list | Unchanged | No change in the diff to those states; full UI suite 3298 pass | PASS | O7 baseline |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:61` | `ROW_NUMBER() OVER (ORDER BY total_sales DESC, name_key, id)` | `forecast.service.test.ts` → AC1, AC2 tests | PASS | tagged template, one query |
| WB2 | BR2 | `forecast.read.shared.ts:61` | `WHERE COALESCE(total_sales, 0) > 0`; both sides | → "ranks only groups with last-month sales above zero (BR2, AC3)" | PASS | |
| WB3 | BR3 | `forecast.read.shared.ts:429` | rank map built before search and paging; Others → empty map | → AC4, AC5, "gives every Others tab row no rank" | PASS | |
| WB4 | BR4 | `apps/web/src/features/forecast/components/forecast-group-colors.ts:13` | odd → light, even → strong, rank 0 and 7 → not top | `forecast-group-colors.test.ts` → "assigns rank tints…", "alternates ranks three and four…" | PASS | |
| WB5 | BR5 | `forecast-product-label.tsx`, `forecast-group-label.tsx` (`isTopForecastRank`) | pill on rank 1–6; none on 0, 7, null, no group | `forecast-components.test.tsx` → "shows highlighted top group ranks when groups are hidden" | PASS | |
| WB6 | BR6 | `forecast-group-colors.ts:13` (`boundary`) | first non-top row after a top row; not when a page starts at rank 7 | `forecast-group-colors.test.ts` → "assigns rank tints, appearance cycle, and the boundary" | PASS | |
| WB7 | BR7 | `forecast-group-colors.ts:13` (cycle by first appearance) | adjacent groups differ; 7th group wraps to the 1st tint | → "alternates ranks three and four and cycles seven distinct groups" | PASS | |
| WB8 | BR8 | `apps/api/src/modules/application/forecast/forecast.service.ts:243-245`; `apps/web/src/features/forecast/forecast.service.ts:132`; `forecast-print.ts:123-133` | PRINT target only; name escaped | `forecast.service.test.ts` → "prints the group id, name, and rank…"; `forecast-reports.routes.test.ts:66`; `forecast-print.test.ts:409` | PASS | |
| WB9 | BR9 | `apps/web/src/styles.css` (`--highlight`) | token values locked | `palette.arch.test.ts:64` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-05-forecast-group-top6-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-05-forecast-group-top6-fe-security.md` | 0 (1 medium fixed: tint contrast) | PASS |

`bun run check:security -- --base 5cb886f1d --head HEAD`: PASS (31 changed files, 2 security scopes).

CODE review (other model family per track): be `codex:gpt-6-luna`, fe `claude:sonnet`; round 2 APPROVED (`docs/reviews/2026-12-05-forecast-group-top6-code-branch-r2.md`); scope-limited round 3 on the tint fix APPROVED (`docs/reviews/2026-12-05-forecast-group-top6-code-branch-r3.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB6 | The two gold levels were hard to tell apart after the contrast fix (12 % vs 20 %) | FE | fixed in `d88a993ea` (light tint 6 %, user decision) |
| Q2 | low | live QA | During a scripted scroll in the virtual table the URL changed to `take=500` once; a reload with `take=25` kept 25. The diff does not touch paging, route state, or the table | – | observation, not caused by this change; not reproduced |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (QA position, run by claude:claude-opus-5-5), 2026-12-05. The QA final review round follows on this commit.
