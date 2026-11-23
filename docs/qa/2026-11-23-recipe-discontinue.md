# QA: Discontinue FG in Recipes

Date: 2026-11-23 · Branch: `bugfix/recipe-show-discontinue` · Plan: [2026-11-23-recipe-discontinue](../plans/2026-11-23-recipe-discontinue.md)
Modules: [forecast/recipe-discontinue](../modules/forecast/recipe-discontinue/README.md)
Live QA commit: `c17cb3046` · Integrated commit checked: `b161e43cf` · Team mode: solo · QA holder: Mikael Aditya N
Result: PASS · Black box sign-off: Mikael Aditya N, 2026-11-23

## Environment

- API: `:3100` · Web: `:3101` (`VITE_API_URL=http://localhost:3100`) · Database: `flamboyan_rd_qa` (clone of the development database, never production)
- Accounts: developer account (seed) for the browser; PASETO tokens with explicit perms for API cases
- Tools: Orca browser, `curl`/`fetch` harness `.design-board/qa/recipe-discontinue/bb-api.ts`; screenshots in `.design-board/qa/recipe-discontinue/shots/`

## Black box

| ID | AC | Type | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| BB1 | AC1, AC11 | main | missing tab, search PRI, lists PW110P-PRI, DW110P-PRI, V2P-PRI with `fg_status` DISCONTINUE | 200, three rows DISCONTINUE | PASS | `bb-api-result.json` |
| BB2 | AC2 | main | recipes tab lists KTL-PRI | 200, KTL-PRI DISCONTINUE | PASS | `bb-api-result.json` |
| BB3 | AC3 | negative | NEW_LAUNCHING PW110E-HOL-EX absent in both tabs | 0/0 rows | PASS | `bb-api-result.json` |
| BB4 | AC4 | negative | soft-deleted DISCONTINUE V2P-24H absent in both tabs | 0/0 rows and detail 404. The QA clone row was restored. | PASS | `bb4.ts` output: `PASS BB4 AC4 — rows 0/0; detail 404` |
| BB5 | AC5 | main | report CSV and export CSV contain PW110P-PRI | 200/200, code in both | PASS | `bb-api-result.json` |
| BB6 | AC6 | main | detail of PW110P-PRI 200 with `fg_status` | 200 DISCONTINUE | PASS | `bb-api-result.json` |
| BB7 | AC7 | negative | detail of NEW_LAUNCHING 404 | 404 "FG tidak ditemukan" | PASS | `bb-api-result.json` |
| BB8 | AC8 | main | save recipe on V2P-PRI, then Forecast Discontinue lists it | PUT 200; listed | PASS | `bb-api-result.json` |
| BB9 | AC9 | main | DISCONTINUE row BOM not available | `available` false ×4; screen label "FG tidak memenuhi syarat" | PASS | `bb-api-result.json`, `shots/bb17-recipes-tab-pri.png` |
| BB10 | AC11 | main | ACTIVE row has `fg_status` ACTIVE | A10M-PRI ACTIVE | PASS | `bb-api-result.json` |
| BB11 | AC12 | main | status filter; report rows equal list total | DISCONTINUE 102, ACTIVE 17, report 102 | PASS | `bb-api-result.json` |
| BB12 | AC13, AB1 | negative | `fg_status=NEW_LAUNCHING` 422 on list, export, report | 422/422/422 VALIDATION_ERROR | PASS | `bb-api-result.json` |
| BB13 | AB2 | permission | no session 401, no permission 403 | 401/403 | PASS | `bb-api-result.json` |
| BB14 | AC10 | main | RM usage does not list DISCONTINUE V2P-PRI | not listed | PASS | `bb-api-result.json` |
| BB15 | AC1, AC11 | UI | missing tab shows rows with "DISCONTINUE" badge | DW110P-PRI, PW110P-PRI with badge | PASS | `shots/bb15-missing-tab-pri.png` |
| BB16 | AC12 | UI | Status FG options without New Launching; filter in URL; count badge | Pending/Aktif/Favorit/Discontinue; `missing_fg_status=DISCONTINUE`; 101 rows; "1" | PASS | `shots/bb16-filter-dialog.png`, `shots/bb16-filtered-discontinue.png` |
| BB17 | AC11, AC9 | UI | badge only on DISCONTINUE rows in recipes tab | V2P/KTP/KTL badge; V2E/A10M none | PASS | `shots/bb17-recipes-tab-pri.png` |
| BB18 | AC6 | UI | "Buat resep" opens for DW110P-PRI | detail 200, dialog "Resep — PRINCESS" | PASS | `shots/bb18-create-recipe-dialog.png` |

## White box

| ID | BR | Code location | Test |
|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts:39` | `recipe.service.test.ts` → "shows Discontinue FG in every recipe scope, hides New Launching, and counts both"; "hides a deleted Discontinue FG in both tabs" — PASS |
| WB2 | BR2 | `recipe.service.ts:152` | `recipe.routes.test.ts` → "200 with fg_status when opening a Discontinue FG BOM directly (AC6)" — PASS |
| WB3 | BR3 | `apps/api/src/modules/application/forecast/recipe/recipe.service.ts:167` | `recipe.routes.test.ts` → "saving a recipe with one counted RM for a Discontinue FG lists it on Forecast Discontinue" — PASS |
| WB4 | BR4 | `recipe-bom.shared.ts:58` (unchanged) | "every list row carries its fg_status and the Discontinue row has no BOM amounts"; existing BOM/materials tests — PASS |
| WB5 | BR5 | `recipe-read.shared.ts:32`; `fg-status-badge.tsx:6` | "detail row of an Active FG carries fg_status"; `columns.test.tsx` badge cases — PASS |
| WB6 | BR6 | `recipe-read.shared.ts:41`; `recipe.schema.ts:103-108,172` | contract `recipe.schema.test.ts`; "fg_status filter keeps only that status..."; report and route 422 tests — PASS |
| WB7 | BR7 | `apps/api/src/modules/application/forecast/discontinue/discontinue.read.shared.ts:29` | `recipe.routes.test.ts` → "saving a recipe with one counted RM for a Discontinue FG lists it on Forecast Discontinue" — PASS |
| WB8 | AB3 | `apps/api/src/modules/application/forecast/recipe/recipe-export.service.ts:102` | `recipe.export.test.ts` → "checks the item row cap before materializing an oversized export" — PASS |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-23-recipe-discontinue-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-23-recipe-discontinue-fe-security.md` | 0 | PASS |

CODE review: codex gpt-6-luna, branch r2 (fix-only) APPROVED, `docs/reviews/2026-11-23-recipe-discontinue-code-branch-r2.md`.
Independent CODE delta and QA final review: deferred by the user. Both AGY attempts returned HTTP 429 before a verdict.

## Findings

| ID | Severity | Found in | Description | Owner | Status |
|---|---|---|---|---|---|
| Q1 | low | BB17 | AC9 and ui.md said "—"; the existing `BomAmount` shows "FG tidak memenuhi syarat" | ARC | fixed in docs (this commit) |
| Q2 | low | env | With `VITE_API_URL` unset, the browser calls `localhost:3000` (`ssr.ts:17-22`) | QA | fixed in the QA environment. [L205](../lessons/L205-worktree-own-ports.md) records the setup. |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA evidence sign-off: Codex, 2026-11-23. Black box sign-off (solo mode): Mikael Aditya N, 2026-11-23.
