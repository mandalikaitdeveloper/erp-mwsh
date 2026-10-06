# Forecast Recipes frontend UIT

## BOM calculation extension — 2026-10-06

Frontend scope: Recipes list/expanded ingredients and
`/forecast/recipe/materials/$rm_slug`. User declined browser verification for this
scope on 2026-10-06. All cases below remain unverified in a real browser; unit
tests and build evidence do not constitute browser acceptance. No servers,
accounts, fixtures or database writes were created by this frontend execution.

| Case | Actor / fixture | Actions and expected evidence | Status |
| --- | --- | --- | --- |
| BOM01 | Non-system Recipes reader | Enter list; concrete UTC anchor/default horizon 4 in URL and requests; history 4 months | Skipped — user declined browser |
| BOM02 | Recipes reader; Forecast horizons 1/4/12 | Navigate from General/Others; inherit horizon, current UTC BOM anchor; verify exact column count and year rollover | Skipped — user declined browser |
| BOM03 | Recipes reader; duplicate RM ingredient lines | Expand; preserve composition order and distinct line calculations; link valid RM; one aggregate allocation per FG in detail | Skipped — user declined browser |
| BOM04 | Recipes reader; known stock and fractional requirements | Compare list/detail/request periods and raw response quantities; six decimal display; footer uses BE totals | Skipped — user declined browser |
| BOM05 | Recipes reader; missing Forecast/Safety and recorded zero | Distinguish missing values from zero; incomplete demand never reports sufficient stock | Skipped — user declined browser |
| BOM06 | Recipes reader; zero demand | Stock status/progress remain finite; empty allocation explanation appears | Skipped — user declined browser |
| BOM07 | Recipes reader without inventory RM read; authorized commercial reader | Restricted response has no supplier/price; commercial response renders nullable/zero price correctly | Skipped — user declined browser |
| BOM08 | Denied non-system actor | Direct material URL redirects or receives API 403; no commercial disclosure | Skipped — user declined browser |
| BOM09 | Recipes reader; missing RM/network failure | Verify 404/403/error messages, retry and safe return path | Skipped — user declined browser |
| BOM10 | Recipes reader; scoped filters/page | Detail/back/reload preserve tabs, independent filters, pagination and BOM period | Skipped — user declined browser |
| BOM11 | Authorized writer; isolated fixtures | Save/delete recipe, partial failed import, Forecast update/reset/finalize/run, FG/RM stock adjustment/import invalidate BOM reads once | Skipped — user declined browser |
| BOM12 | Recipes reader; wide allocations | Desktop 1280×900/mobile 390×844; table-only overflow, keyboard expand/back/retry, visible focus | Skipped — user declined browser |

Backend serialized-response parity and permission enforcement remain the backend
handoff's responsibility. Frontend verification tracking:
[BOM FE report](../superpowers/reviews/2026-10-06-recipe-bom-forecast-fe-verification.md).

## Scope, environment and authorization

Date: 2026-10-01. Branch `feature/recipes-import-export`; list `/forecast/recipe`, wizard `/forecast/recipe/import`. Intended browser origin `http://localhost:3001` with existing API/Vite proxy and existing dev DB. Unit/integration tests separately use `apps/api/.env.test` without DB overrides.

**BLOCKED / DEFERRED by user:** browser UIT was explicitly deferred on 2026-10-01. E2E credentials were unavailable; no accounts or dev fixtures were created, no servers/browser launched for this matrix, no UI case claimed passed. Fixture names below are planned definitions, not verified existing record IDs. Exact IDs/actor credentials and cleanup snapshots must be recorded before execution. Excel macOS CSV opening is also pending; raw CSV contract tests do not prove spreadsheet behavior.

## Actors and authentication

R: ACTIVE, non-system read-only Recipes. W: ACTIVE, non-system read+write Recipes. X: ACTIVE, non-system no Recipes permissions. Also verify write-only actor direct import entry. Route guards redirect to `/` when denied; API must independently return 403. Import preview/status/execute require write and owner isolation. Use environment credentials, never hardcoded/committed secrets.

## Fixtures

| Fixture | Definition |
| --- | --- |
| UIT-RCP-A | FG with normal RM barcode `00123`; description `Deskripsi lama`; item qty9 false |
| UIT-RCP-B | FG without recipe |
| UIT-RCP-C | FG Others, no recipe |
| UIT-RCP-E | FG with empty header/no items |
| UIT-RCP-D | Soft-deleted FG (negative case) |
| UIT-RM-1 | Normal non-deleted RM barcode `00123`, unit KG |
| UIT-RM-N | Normal RM without barcode, used by a separate existing recipe |
| UIT-RM-O | RM Others with barcode `UIT-OTH` (invalid ingredient) |
| UIT-RCP-MULTI | Recipe with enough existing items for >1 print page, order known |

  Actor R: non-system read-only Recipes. Actor W: non-system read+write.
  Actor X: non-system no Recipes permissions. Browser viewport1280×900 and
  390×844; API via existing Vite proxy at :3001, auth helper prerequisites
  from frontend-testing references. Exact matrix:


## Full acceptance matrix

All cases use desktop1280×900 plus mobile390×844 for U22. Capture console/page errors, relevant method/path/status and screenshots. Keyboard expansion: focus button and Enter/Space, verify aria-expanded. File mode buttons: keyboard accessible and aria-pressed. On any unexpected failure record current URL/visible state/network then stop and diagnose; reuse healthy servers/browser, rerun affected cases only. No production writes. Cases U15/U16 require isolated worker/cache harness and must not kill shared workers or flush shared Redis.

| Case | Actor/precondition | Actions | Observable expected result  Status | Scope / cleanup |
| --- | --- | --- | --- | --- | --- |
| U01 | R, A/B/C/E exist | Open Recipes | Two tables, A in top, B/C/E bottom, no Import/Buat/Hapus | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U02 | X | Direct Recipes and import URLs | Permission redirect/403; no data leak | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U03 | W | Direct import URL | Wizard only; no parent list rendered | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U04 | R | Search A top, C bottom; change each page/take | Independent URL/query changes and counts; history restores both | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U05 | R, A repeats RM | Expand/collapse by keyboard | aria-expanded, exact duplicate rows/quantities/order/flags, no per-row network lookup | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U06 | R | Trigger each table loading/error/empty using controlled network | Independent states and no false “no data” on error | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U07 | W, B/C empty | Upload valid CSV; inspect preview with mode unset | FG/baris counts, no execution until mode explicitly selected | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U08 | W, A qty9 old description | Replace with qty1 TRUE, qty1 FALSE, qty5 FALSE and new description | A has exactly3 rows/new description; unrelated recipe untouched | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U09 | W, A baseline restored | Append same3 rows | Old row first, then3 CSV rows; old description retained | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U10 | W, B/C/E | Import both modes on new/empty recipes | Description CSV used; FG Others accepted; records move to top | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U11 | W | Mixed CSV: A valid+unknown barcode; B valid | Entire A skipped, B applied; all A preview rows marked skipped | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U12 | W | Blank code, negative/7-decimal qty, flag blank, RM Others, conflicting descriptions | Row/group reasons in Indonesian; eligible group continues | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U13 | W, UIT-RM-N | Export its recipe then import | Export keeps row/blank barcode; import skips FG with exact helpful message | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U14 | W | Double-click execute/reload retained session | One job; no repeat append; mode locked after execute | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U15 | W, backend crash harness | Commit chunk then kill/restart isolated worker | Retry same job; item IDs/counts unchanged for committed groups | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U16 | W, missing cache harness | Expire cache before remaining chunk | Failed with partial counts; no false full success or silent replay | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U17 | W, another actor job | Preview/status/execute foreign import ID | 404 and no owner/count leak | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U18 | R, search matching >page size | Export each table | All filtered rows, correct scope/headers/BOM/CRLF, FG-only CSV explained | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U19 | R, A and MULTI | Print one and list with collapse closed | Entire ingredients, repeating header/page breaks/signatures, no app shell | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U20 | R | Print missing list; deny popup once; fail report request once | Correct columns and actionable popup/error state; no blank orphan popup | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |
| U21 | W | Create/delete/import then return list, page now empty | Both counts refresh and only affected out-of-range page corrects | BLOCKED — user deferred browser UIT | fixture writes; snapshot and restore only authorized fixture |
| U22 | W/R | Repeat key UI cases mobile/keyboard | Bordered readable tables, horizontal overflow, reachable controls/focus, no hidden mode descriptions | BLOCKED — user deferred browser UIT | read-only UI/network checks; restore route interception and viewport |

## Prepared flow and stop conditions

1. Resolve exact authorized fixture IDs and actor permissions; snapshot A/E/MULTI ingredients and descriptions. Stop before browser if prerequisite missing.
2. Reuse one server lifecycle and browser; create authenticated actor contexts without editing permissions mid-run. Capture response/error events before navigation.
3. Run read-only U01–U06 first; namespace fields must independently survive history.
4. Run W wizard U07–U17; restore A baseline before each replace/append case, wait on API-authoritative terminal status, compare ingredient order and duplicates. U15/U16 only with isolated prepared harness.
5. R export/print U18–U20: compare complete-filter output rather than current page; capture popup and print preview/page evidence. Explicitly block popup once and fail report request once, then remove interception.
6. U21 fixture mutation and count/page correction; U22 mobile/keyboard repeat; check horizontal overflow and focus.
7. Restore fixture snapshots and delete only records created by this run. Preserve logs/screenshots for review, then clean only known generated temporary cache/artifacts.

No executable Playwright flow was started because browser UIT is deferred. Resume requires completing an executable harness against resolved fixture IDs; this document is the case contract and ordered flow, not execution evidence.

## Network and non-browser evidence

Real serialized preview/enqueue/status/report shared-schema parsing: `apps/api/src/test/forecast/recipe/import/import.routes.test.ts`, 4 pass/24 assertions on 2026-10-01. FE query/hook/transport/print tests pass; these do not establish visual/real-auth/browser/Excel acceptance.

## Sign-off

| Area | Result | Evidence |
| --- | --- | --- |
| Browser U01–U22 | BLOCKED — user deferred | Explicit user reply 2026-10-01 |
| Responsive/keyboard visual | BLOCKED | No browser lifecycle run |
| Print page layout | BLOCKED | Pure HTML assertions only |
| Excel both CSV variants | PENDING | No macOS Excel run |
| Contract HTTP parsing | PASS | 4 route tests /24 assertions |
| Final feature sign-off | PENDING | Security/quality gates and deferred UIT remain |

TestSprite: skipped — not requested.
