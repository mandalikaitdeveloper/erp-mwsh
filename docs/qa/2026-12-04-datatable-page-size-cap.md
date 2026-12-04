# QA: paged list take 1–500 (#694)

Date: 2026-12-04 · Branch: `bugfix/warehouse-stock-page-size` · Plan: [2026-12-04-datatable-page-size-cap](../plans/2026-12-04-datatable-page-size-cap.md)
Modules: platform ([ADR 0026](../architecture/0026-paged-list-take-500.md)); deltas in prodev, act-as, warehouse, forecast
Head commit: see the plan ledger row `qa` · Team mode: solo · QA holder: Mikael Aditya N
Result: PASS · Sign-off: user, 2026-12-04 (black box)

## Environment

- API: branch build on `:3100` · Web: branch build on `:3002` (Vite proxy to `:3100`) · Database: `flamboyan_wh694` (branch development database, seeded); tests: `flamboyan_wh694_test`
- Accounts per role: seeded developer account (system role)
- Tools: Orca built-in browser (split pane, run by a Haiku subagent; screenshots checked by the coordinator), `bun test`, Vitest

Screenshots: `.design-board/qa/datatable-page-size-cap/` (local, gitignored).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC2 | main | Open `/warehouse/grm-prd?period_month=2026-10&include_zero=false&page=1&take=500&sortBy=code&sortOrder=asc&opname_page=1` (issue #694 URL shape) | Stok table renders all rows on one page; no "Gagal memuat data gudang" | "Menampilkan 1-44 dari 44", page 1/1, Baris 500 | PASS | `W1.png`, `W2.png` |
| BB2 | AC2, BR6 | main | Open "per halaman" on the same page | Options 10, 25, 50, 100, 250, 500 | Exactly those six options | PASS | `W2.png` |
| BB3 | AC2 | boundary | Pick 25, then 500 | 1–25 of 44 with `take=25`; 1–44 with `take=500` | As expected | PASS | `W2-pick25.png`, `W2-pick500.png` |
| BB4 | AC6 | negative | `/warehouse/grm-prd?period_month=2026-10&take=900` | No error; take 25; period kept | `take=25`, Oktober 2026, 1–25 of 44 | PASS | `W3.png` |
| BB5 | AC6 | negative | `/warehouse/gfg-bdg?take=900&sortBy=name` | No error; take 25; sort kept | `take=25&sortBy=name` | PASS | `C4.png` |
| BB6 | AC1, AC6 | main + negative | `/prodev?take=500`; `/prodev?take=900&search=x` | List loads; second URL keeps `x`, take 25 | Empty state "Belum ada Proyeksi"; search `x`, `take=25` | PASS | `C6a.png`, `C6b.png` |
| BB7 | AC7 | negative | `/qc/incoming?take=900&status=QUANTITY_CHECK` | Filter stays; take 25 | Chip "Hitung Kuantitas" active, `take=25` | PASS | `C7.png` |
| BB8 | AC4 | main | `/outlet/stock?take=500` | Summary loads | 29 outlets, select 500 | PASS | `C8.png` |
| BB9 | AC4 | main | `/warehouse/stock-opname?take=500` | Loads without error | Empty state | PASS | `C9.png` |
| BB10 | AC4 | main | `/integration-client?take=500` | Loads without error | "Menampilkan 0-0 dari 0", Baris 500 | PASS | `C10.png` |
| BB11 | AC5 | main | `/user?take=500` (act-as targets read the same URL take) | Loads without error | 2 users, Baris 500 | PASS | `C11.png` |
| BB12 | AC9 | main | `/inventory/fg`, open "per halaman" | 250 and 500 present | 10, 25, 50, 100, 250, 500 | PASS | `C12-open.png` |
| BB13 | AC4 | main | `/forecast/settings` → Audit History | No error | Empty state | PASS | `C13.png` |
| BB14 | AC3, AC4, AC5 | API boundary | `take=500` → 200 with `take: 500`; `take=501` → 422 (anchor group 400); no take → 25, on 12 list routes | As expected | 298 pass | PASS | T3 route tests (plan ledger `build T3`) |
| BB15 | – | permission | No session / no permission on the list routes | 401 / 403 unchanged | Existing route tests green in T3 files | PASS | T3 route tests |

Data limits: the seed has no QC documents, projections, or opnames, so BB6, BB7, BB9, BB13 show the empty state. The API tests of BB14 cover those lists with rows at take 500.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR2 | `packages/shared/src/lib/boundary.ts` (`zListTake`) | 1, 500 accepted; 0, 501 refused; default 25 | `packages/shared/src/lib/boundary.test.ts`; `list-take.contract.test.ts` (15 schemas) | PASS | |
| WB2 | BR2 | `prodev/prodev.fields.ts` (`prodevListPageFields`) | lists 500; option lookups stay 100 | `list-take.contract.test.ts` (Prodev FG option and integration outlet option capped at 100) | PASS | |
| WB3 | BR4 | `apps/web/src/lib/list-search.ts` | success; drop key and retry (loop); `parse({})` fallback | `apps/web/src/test/lib/list-search.test.ts` | PASS | |
| WB4 | BR4 | 11 route `validateSearch` | bad `take` keeps the other keys | `warehouse-detail-route.test.ts`, `prodev/logic/prodev-list-route.test.ts` | PASS | |
| WB5 | BR1, BR6 | `stock-section.tsx`, `anchor-group-section.tsx`, `buffer-section.tsx`, `prodev/components/recommendation/index.tsx` | DataTable default options | `stock-section.test.tsx`, `anchor-group-section.test.tsx`, `prodev/ui/list.test.tsx` | PASS | |
| WB6 | BR5 | `qc/handover/handover.service.ts`, `qc/issue/issue.service.ts` (list `select`) | list and detail output equal the pre-change output | `handover.service.test.ts`, `issue.service.test.ts` (literal pins; bite check) | PASS | |
| WB7 | BR5 | `qc/incoming/incoming.service.ts`; `purchase/internal/purchase.coverage.shared.ts` (`= ANY(text[])`) | empty list, many POs, 1,500 ids | `incoming.service.test.ts`; callers' tests in `src/test/purchase` | PASS | |
| WB8 | BR5 | migration `20261204045617_paged_list_indexes` | add-only | `test:migration` 486 pass; EXPLAIN before/after in the ledger | PASS | |
| WB10 | BR5, Q1 | `qc/internal/qc.shared.ts` (`readsEveryPurchaseCategory`), `issue.service.ts`, `handover.service.ts` list | all categories → no `every` filter; one or two → filter kept | `src/test/qc/qc.shared.categories.test.ts`; issue and handover service tests (LOCAL-only, mixed-category, all-category, system) | PASS | |
| WB9 | BR5 | `prodev/recommendation/recommendation.service.ts` (`groupByRm`) | append in place | `src/test/prodev` 262 pass | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-04-datatable-page-size-cap-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-04-datatable-page-size-cap-fe-security.md` | 0 | PASS |

CODE review (another model family): be + contract `codex:gpt-6-luna` medium, round 2, APPROVED
(`docs/reviews/2026-12-04-datatable-page-size-cap-code-be-r2.md`); fe `claude:sonnet` medium, round 3,
APPROVED (`docs/reviews/2026-12-04-datatable-page-size-cap-code-fe.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | EXPLAIN T7 | QC issue and handover count runs a category-scope anti-join (20–50 ms at 20k documents). It exists before this branch and does not depend on `take`; a fix changes an authorization filter | BE | fixed in `fae0ab981` (T17; CODE review r3 APPROVED) |
| Q2 | low | BB1 | The first QA spec expected 57 rows; 57 includes zero-stock rows (`include_zero=true`). The app is right | QA | fixed (spec) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent run), 2026-12-04. Black box sign-off (solo mode): user, 2026-12-04.
