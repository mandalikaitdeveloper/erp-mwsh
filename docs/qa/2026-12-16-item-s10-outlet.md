# QA: item slice S10 — Outlet on items

Date: 2026-12-16 · Branch: `feature/item-s10-outlet` · Plan: [2026-12-16-item-s10-outlet](../plans/2026-12-16-item-s10-outlet.md)
Modules: [outlet items](../modules/outlet/items/README.md)
Head commit: `cb5722c7d` (the last code commit; later commits hold docs and review records only) · Team mode: team · QA holder: mikaeladityan.99@gmail.com
Result: PASS for the automated black box and white box; PENDING for the live browser QA (user decision, see Open items) · Sign-off: mikaeladityan.99@gmail.com (QA), 2026-12-16, scoped to the automated evidence

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

## Environment

- Tests: API route, service, and migration tests through `app.request()` and `bun test` (database `flamboyan_s10_contract_test`,
  parallel workers on the test Redis 6380 for the full suite) · Web: Vitest jsdom (logic and UI projects) · Shared: `bun test`.
- Gates on `76ee219da` (code equal to `cb5722c7d`): `backend-verify` all 11 steps green (bun, prisma, migrate, conventions, arch,
  typecheck, shared, test, parity, web, security); `frontend-verify`: web gate exit 0, `test:ui` exit 0, `build` exit 0,
  `verify-greps --include-ui` exit 0; `test:migration` on `dd9d50318`: 1100 pass, 0 fail.
- Live: not run. The run rules of the job say "Ask before live browser QA", and the user asked for a run to the PR with no
  questions. No API or web server was started.
- Accounts per role: test tokens per permission set (`encryptAccess`); no password is used.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main (service test) | Sales row with code = SKU of a DISCONTINUE FG item; preview | Row valid | As expected | PASS | `api:outlet/upload/upload.validation.test.ts` → `AC1: accepts a DISCONTINUE FG item whose SKU equals the product code` |
| BB2 | AC2 | negative (service test) | BARDAT row with a code that only `finish_goods` has | Invalid, "Produk '<code>' tidak ditemukan" | As expected | PASS | `upload.validation.test.ts` → `AC2: a finish_goods row without an item is invalid` |
| BB3 | AC3 | negative (service test) | RM item SKU and FG item in Trash | Both invalid | As expected | PASS | `upload.validation.test.ts` → `AC3: an RM item SKU and an FG item in Trash are invalid` |
| BB4 | AC4 | race (route test) | Old active file stored; preview with item A; A to Trash; execute | 409 "Master berubah sejak preview, buat preview ulang"; file bytes unchanged | As expected | PASS | `api:outlet/upload/upload.routes.test.ts` → `AC4: an item sent to Trash after the preview answers 409 and keeps the old file`; service case in `upload.execute.test.ts` |
| BB5 | AC5 | main and empty (route test) | Saved file with a code of an FG item in Trash and a code without item; grid | Name of the item in Trash; no name (null) for the other | As expected | PASS | `api:outlet/view/view.routes.test.ts` → `snapshot grid retains historical master, missing names, zero and stable paginated headers` |
| BB6 | AC6 | negative (service test) | Sales for an FG item, an RM SKU, a legacy-only code, an item in Trash | Only the FG item row; the others counted as excluded | As expected (3 excluded: Trash, RM, legacy) | PASS | `api:outlet/safety-stock/safety-stock.service.test.ts` → `AC6: …` |
| BB7 | AC7 | main and sort (service test, UI test) | Items ACTIVE, NEW_LAUNCHING, DISCONTINUE; no `status`; then all three with sort desc | ACTIVE only; then ACTIVE, NEW_LAUNCHING, DISCONTINUE groups | As expected | PASS | `safety-stock.service.test.ts` → `AC7: …`; `web:outlet/safety-stock/scope-panel.test.tsx` → `…shows ACTIVE by default and lists the item statuses with the item labels (AC7)` |
| BB8 | AC8 | negative (route test, contract test) | `status=FAVOURITE` on detail and summary | 422 | As expected | PASS | `api:outlet/safety-stock/safety-stock.routes.test.ts` → `AC8: …`; `shared:outlet/safety-stock/safety-stock.schema.test.ts` |
| BB9 | AC9 | filter (service test, UI test) | `category_slug=parfum`; open the category combobox | Only the parfum item; picker lists item categories with typed search | As expected | PASS | `safety-stock.service.test.ts` → `AC9: …`; `scope-panel.test.tsx` → `…category combobox lists item categories… (AC9)` |
| BB10 | AC10 | filter (service test) | `include_others=false` | Item with `is_others` hidden | As expected | PASS | `safety-stock.service.test.ts` → `AC10: …` |
| BB11 | AC11 | boundary (logic test) | v1 storage value with FAVOURITE | Default selection (ACTIVE, level 80, Others on); key `.v2` | As expected | PASS | `web:outlet/safety-stock/preferences.test.ts` → `…v1 key, with FAVOURITE, is not read; the default applies (BR8, AC11)` |
| BB12 | AC12 | removal (route test) | `GET /api/app/outlet/stock` and `/stock/<slug>` with every outlet key | 404 | As expected | PASS | `api:outlet/outlet.routes.test.ts` → `the old outlet stock endpoints are removed (AC12)` |
| BB13 | AC13 | routes (logic test) | Route tree after the move | 8 routes at `/outlet/stock/*` with their guards; no `/outlet/item-stock` | As expected | PASS | `web:outlet/outlet-stock-routes.test.ts`; `web:warehouse/stock/outlet/outlet-route-guards.test.ts` |
| BB14 | AC14 | menu (logic test) | Sidebar for `outlet:item-stock:read` | One "Stok Outlet" at `/outlet/stock`; no "Stok Item Outlet" | As expected | PASS | `web:layout/sidebar.permissions.test.ts` → `outlet stock menu (AC14, BR10)` |
| BB15 | AC15 | permission (UI and route tests) | Detail with both keys; `outlet:read` only; outlet in Trash; `outlet:item-stock:read` only | Lihat Stok → `/outlet/stock?outlet=out-1`; hidden; hidden; no-access redirect | As expected | PASS | `web:outlet/components/outlet-detail.test.tsx` (4 AC15 cases); `web:outlet/outlet-detail-route.test.tsx` → `redirects a user with outlet:item-stock:read only (AC15)` |
| BB16 | AC16 | data (migration test) | Roles with and without the key; migration twice | Key removed, order kept, others unchanged, idempotent | As expected | PASS | `api:migration/remove-outlet-stock-role-permission.migration.test.ts` |
| BB17 | AC17 | permission (route test) | Role permission save with `outlet:stock:read` | 422 "Permission key tidak valid: outlet:stock:read" | As expected | PASS | `api:rbac/role.route.test.ts` → `AC17: …` |
| BB18 | AC18 | regression (suite) | S8 forecast tests after S10 | Green, unchanged | As expected | PASS | `backend-verify` step `test` (full parallel suite) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/outlet/upload/upload.service.ts` (preview lookup) | FG item, live, any status; RM, Trash, legacy refused; batches of 1000 | BB1–BB3; `upload.validation.test.ts` → `D09: …2501 codes` | PASS | Upload batching is new in S10 (data.md) |
| WB2 | BR2 | `upload.service.ts` `revalidateMaster` | Master changed between preview and execute → 409 | BB4 | PASS | Existing leases and mutex kept (flow.md) |
| WB3 | BR3 | `apps/api/src/modules/application/outlet/view/view.service.ts` | Name lookup includes Trash; missing → null | BB5 | PASS | |
| WB4 | BR4 | `apps/api/src/modules/application/outlet/safety-stock/safety-stock.service.ts` `loadMasters` | Live FG items; excluded count | BB6; `safety-stock.service.test.ts` D09 over 1000 codes | PASS | |
| WB5 | BR5 | `safety-stock.service.ts` `STATUS_RANK`, `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts` | Item statuses only, default ACTIVE, group order | BB7, BB8 | PASS | |
| WB6 | BR6 | `safety-stock.service.ts` `passes` (category) | Item category slug | BB9 | PASS | |
| WB7 | BR7 | `safety-stock.service.ts` `passes` (Others) | `Item.is_others` | BB10 | PASS | |
| WB8 | BR8 | `apps/web/src/features/outlet/safety-stock/safety-stock-preferences.ts` | Key `.v2`; schema parse fallback | BB11 | PASS | |
| WB9 | BR9 | `apps/api/src/modules/application/outlet/outlet.route.ts` (no `/stock` mount); deleted `outlet/stock/`, `packages/shared/src/outlet/stock/`, `features/outlet/stock/` | Old API, contract, and screen gone | BB12; T8 and T13 greps | PASS | `fg_stocks` rows untouched |
| WB10 | BR10 | `apps/web/src/app/(application)/outlet/stock/**`, `sidebar.config.ts`, `scripts/parity/allowlist.ts` | Routes moved; one menu entry; parity entry renamed | BB13, BB14; `check-parity --strict` exit 0 | PASS | |
| WB11 | BR11 | `apps/web/src/features/outlet/components/detail.tsx`, `app/(application)/outlet/$slug/index.tsx` | Guard `outlet:read`; action by key and Trash | BB15 | PASS | |
| WB12 | BR12 | `apps/api/prisma/migrations/20261216180000_remove_outlet_stock_role_permission/migration.sql`; `packages/shared/src/rbac/permissions.ts` | Data-only removal; registry without the key | BB16, BB17 | PASS | |
| WB13 | BR13 | `forecast/internal/forecast.outlet-safety-stock.shared.ts` (unchanged); integration modules (unchanged) | No change | BB18 | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-16-item-s10-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-16-item-s10-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna` effort low. be track APPROVED at r3
(`docs/reviews/2026-12-16-item-s10-code-be-r3.md`), fe track APPROVED at r1 (`docs/reviews/2026-12-16-item-s10-code-fe-r1.md`),
whole branch APPROVED at r2 (`docs/reviews/2026-12-16-item-s10-code-branch-r2.md`). `check:security` passed inside `backend-verify`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | be security review | `outlet-sales.isolation.test.ts` seeded the old upload with a `finishGood` (caller missing from plan N3) | BE | fixed in `f4bc8bf41` |
| Q2 | medium | be continuation | Benchmark fixture used `finish_goods` codes for the outlet import (caller missing from plan N3) | BE | fixed in `2d35fb908` |
| Q3 | medium | T16 | Parity allowlist still named `(application)/outlet/item-stock` (missed in T13) | FE | fixed in `cb5722c7d` |
| Q4 | low | be fix run | `outlet.service.test.ts` race test ("a trash that holds the outlet first wins") failed once, passed 3 of 3 reruns and the full suite | – | accepted risk (pre-existing flaky race test, no S10 change in that file) |

## Open items (not findings)

- Live browser QA of `/outlet/stock`, one sub-route, the sidebar, the outlet detail "Lihat Stok", and the Safety Stock scope
  panel: not run (job rule "Ask before live browser QA"). The user decides on the draft PR.
- Staging data: no FG item exists in the development databases, so the outlet upload refuses every row and Safety Stock is
  empty until FG items with the same SKUs exist (README weak point 2, by design).

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: mikaeladityan.99@gmail.com, 2026-12-16, for the automated evidence. Live browser QA: pending the user.
