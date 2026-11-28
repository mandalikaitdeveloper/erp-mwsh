# QA: `zPaginated` list envelope

Date: 2026-11-29 · Branch: `refactor/zpaginated-list` · Plan: [2026-11-29-zpaginated-list](../plans/2026-11-29-zpaginated-list.md)
Modules: none (contract hygiene across `packages/shared`; consumers in `apps/api` and `apps/web`). ADR: [0022](../architecture/0022-zpaginated-list-envelope.md)
Head commit: `7d7f10f06` (last code commit `a2d7d88c7`; later commits add review, QA, and ledger records only) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA position, this session under the autonomous run approved 2026-11-29)

## Environment

- API and web: not started. The change keeps every endpoint and screen. The black box runs the gates
  and the API route suites, which call the list endpoints through `app.request()` and parse the
  responses with the migrated schemas; the web suites parse list fixtures with the same schemas.
- Database: `flamboyan_test`, test Redis on port 6380. Never the production database.
- Logs: `/tmp/milestone-46/verify-537.log` (full run at `eeb11cfcb`), `/tmp/milestone-46/verify-537b.log`
  (rerun of the affected steps after the R014 fix and the test fix).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | `bun run --cwd packages/shared gate` | exit 0; R014 baseline = 4 integration rows | `0 error, 0 warn`; 2235 pass, 0 fail | PASS | verify-537b log; `r014-baseline.ts:12-16` |
| BB2 | AC2 | negative | plant a hand-written envelope in a shared schema file, run `check:conventions` | exit 1 | exit 1, reverted (T4); plant of an imported paging helper in `rbac/role/role.schema.ts` → 2 R014 hits, reverted (C1-1 fix) | PASS | ledger T4, fix `b9d75979d` |
| BB3 | AC3 | boundary | `paginated.test.ts` | `page: 0`, `take: 0`, `total: -1`, non-integer page fail; unknown key stripped; no `query` in the one-argument form | all pass; failed first (missing module) | PASS | ledger T3 |
| BB4 | AC4 | main | `tsc --noEmit` in the shared gate, type tests in `paginated.test.ts:83-100` | `z.infer` fits `PaginatedResponse` | pass | PASS | BB1 |
| BB5 | AC5 | main | `bun run --cwd apps/api test` | all list route and service suites pass | 8899 pass, 0 fail, 584 files | PASS | verify-537 log |
| BB6 | AC5 | main | `bun run --cwd apps/web gate` (conventions, arch, typecheck, logic) and `test:ui` | pass | logic 4404 pass (490 files); UI 3350 pass (328 files) after T10b | PASS | verify-537 and 537b logs |
| BB7 | AC6 | negative | `git grep -n "ResponseList[A-Z]\|ResponseRmNoteListHistory" -- packages apps/api/src apps/web/src` | no hit | exit 1, no output | PASS | T12 report; CODE r2 reran it |
| BB8 | AC7 | main | `bun run --cwd apps/api build`; turbo typecheck `@erp/api` + `@erp/web` | exit 0 | 3 tasks successful | PASS | ledger T7, T12 |
| BB9 | AC8 | boundary | `git diff 95d9cdbd7..HEAD -- packages/shared/src/integration packages/shared/src/outlet/view packages/shared/src/outlet/safety-stock` | empty | empty | PASS | CODE r1 slice C2 |
| BB10 | AC9 | negative | `git grep -n "prodevListShape\|recipePaginationFields\|PagingSchema\|const pageInfo" -- packages` | no hit | exit 1 | PASS | T12 report |
| BB11 | AC10 | main | read `rules/api.md` H01 list rule; `git grep -n "not built" .agents/skills/backend-dev-flow` | rule says required and names `zPaginated`; no hit | as expected | PASS | CODE r1 slice D1 |
| BB12 | – | main | `bun scripts/check-parity.ts --strict`; `bun run test:scripts`; `check:arch` without env files (L065) | exit 0 | 0 error; 322 pass; 76 pass | PASS | verify-537b log |

No permission case: no route, role, or permission changed.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/scripts/conventions/r014-list-envelope.ts` | literal with `items` + `total`; local helper; same-file, imported, aliased, and called spread helpers; request body passes | `r014-list-envelope.test.ts` → "R014 flags a hand-written list envelope …", "… a paging helper imported from another file …", "… called, same file …", "R014 passes a request body …", "R014 is registered in the conventions runner (C1-2)" | PASS | C1-1 fixed |
| WB2 | BR1 | `packages/shared/scripts/conventions/r014-baseline.ts:12` | baseline rows only for integration; stale row fails | "R014 flags a baseline entry that no longer matches a hit (stale entry)"; "R014 baseline holds only the 4 integration page envelopes …" | PASS | |
| WB3 | BR2 | `packages/shared/src/lib/paginated.ts` | both overloads; `query` only when given | `paginated.test.ts` → "zPaginated(item, query)", "zPaginated(item)" groups | PASS | |
| WB4 | BR3 | `paginated.ts` overload return types | `z.infer` vs `PaginatedResponse` | "z.infer of zPaginated(item, query) fits PaginatedResponse (AC4)" | PASS | |
| WB5 | BR4 | 35 list schemas (plan inventory) | extra fields via `.extend`, `.strict()` kept, take cap 100 kept, upload parent `superRefine` kept; inventory min tightening only | shared schema tests; API route suites (BB5); web suites (BB6); CODE r1 slices C2–C8 compared each schema field by field | PASS | |
| WB6 | BR5 | renamed exports in `forecast/rm/{buffer,note}.schema.ts`, `prodev/{projection,recommendation,options}.schema.ts`; 16 API files; 2 web services | old name → new name only | BB7; CODE r1 slices B1–B3, F1 (rename-only) | PASS | |
| WB7 | BR6 | integration envelopes, `rows`/`data` reports | untouched | BB9 | PASS | |
| WB8 | BR7 | `prodev/prodev.fields.ts`, `forecast/recipe`, `item/issuance`, `purchase/tracking` | local helpers deleted | BB10 | PASS | |
| WB9 | – | `apps/web/src/test/item/ui/sidebar.item-menu.test.tsx` | missing `useMyTasksCount` mock (pre-existing on `staging`) | the file: 4 fail before `02221c3e0`, 4 pass after | PASS | L352 |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-29-zpaginated-list-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-29-zpaginated-list-fe-security.md` | 0 | PASS |

`check:security`: `security-quality: PASS (96 changed files, 2 security scope(s))`.

CODE review (another model family): `codex:gpt-6-luna` medium. r1: 12 of 14 slices APPROVED, C1 and
F1 REVISE; r2 APPROVED; r3 APPROVED with one low; r4 APPROVED. Records:
`docs/reviews/2026-11-29-zpaginated-list-code-r{1,2,3}.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | CODE r1 C1-1 | R014 missed imported and called paging helpers | ARC | fixed in `b9d75979d` |
| Q2 | low | CODE r1 C1-2 | no proof that the runner registers R014 | ARC | fixed in `b9d75979d` |
| Q3 | medium | verify `test:ui` | `sidebar.item-menu.test.tsx` lacked the `useMyTasksCount` mock (pre-existing on `staging`) | FE | fixed in `02221c3e0`; lesson L352 |
| Q4 | low | CODE r3 R3-1 | L352 index date | ARC | fixed in `a2d7d88c7` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position), 2026-11-29.
