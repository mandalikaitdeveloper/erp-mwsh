# Forecast Others Beralih ke Finish Good

**Date:** 2026-09-29
**Branch:** `feature/forecast-member-order`
**Status:** Implemented, independently reviewed, and pushed; tests, package gates, security scan, and parity checks pass. PR #56 is open and ready for review against `main`.

## Outcome

Pindahkan halaman `/forecast/others` dari Raw Material Others ke Finish Good
dengan `FinishGood.is_others = true` sebagai sumber data. Halaman mempertahankan
alur forecast manual Others, sementara Forecast FG reguler dan auto-run tetap
mengecualikan FG Others.

## Verified context

- Forecast FG list dan auto-run saat ini menyaring `is_others = false`.
- Forecast Others saat ini mengambil `QueryForecastRmDTO`, memakai endpoint dan
mutation RM, serta membutuhkan permission Forecast RM.
- Alur RM Others mengizinkan planner membuat forecast tanpa auto-run, menulis
forecast untuk bulan yang diedit, lalu meneruskan base forecast ke 11 bulan
berikutnya tanpa menimpa baris yang sudah disesuaikan/finalized.
- Skema FG sudah memiliki `is_others`, `FinishGoodForecastParam.safety_percentage`,
`Forecast`, dan `FGSafetyStock`. Tidak dibutuhkan perubahan database.
- Kontrak forecast FG saat ini belum memfilter `is_others` dan belum
memaparkan nilai `safety_percentage`.

## Approved decisions

1. RM `is_others` dan seluruh alur Forecast RM tetap ada; penghapusannya di luar
   scope ini.
2. `/forecast/others` menjadi halaman FG Others, tetap terpisah dari Forecast
   FG reguler.
3. FG Others dikelola manual dan tidak ikut batch maupun targeted auto-run.
4. Edit base forecast membuat/memperbarui bulan pilihan, lalu mempropagasi base
   yang sama ke 11 bulan berikutnya sebagai DRAFT. Bulan ADJUSTED/FINALIZED
   dilewati dan tidak ditimpa.
5. Safety stock Others memakai rumus halaman Others sekarang:
   `(rata-rata actual N bulan sebelumnya × safety_percentage) / 100`, dengan N
   berasal dari `ForecastSetting.safety_window_months`. Sumber actual untuk FG
   adalah issuance FG langsung, bukan penjualan BOM. Nilai ini adalah reserve
   terpisah: forecast manual tetap sesuai input planner, sedangkan
   `need_produce = max(0, final_forecast + safety_reserve - current_stock)` untuk
   bulan actionable. Bulan propagasi non-actionable tetap memiliki
   `need_produce = 0`.
6. Gunakan `FinishGoodForecastParam.safety_percentage` yang sudah ada; tidak ada
   kolom database baru.
7. `% Safety` dapat diedit dari halaman Others, disimpan pada parameter
   forecast FG yang sudah ada, dan dipakai pada jalur Others. Endpoint harus
   mengotorisasi lewat permission adjust Forecast FG serta memastikan FG
   target memang `is_others = true`.

## Scope

### Backend and shared contract

- Add optional `is_others` to the canonical Forecast FG query schema. Omitted
  and `false` preserve the current regular-list behavior; `true` returns only
  eligible, non-deleted FG Others. Boolean query parsing must use the shared
  boundary helper.
- Extend the FG forecast response with `safety_percentage`, populated from
  `FinishGoodForecastParam` (zero when unset), so the Others page uses the
  canonical FG DTO.
- Keep the FG read response limited to persisted forecast/safety values; the
  Others mutation service reads direct issuance history and the configured
  safety window when recalculating safety reserve. Do not widen regular FG
  `sales_history` solely for the Others formula.
- Add a Forecast FG adjustment endpoint for editing the existing FG
  `safety_percentage`; reject non-Others FG targets. Keep the update
  transactional, authorized with `forecast:adjust`, and use the existing
  parameter row rather than adding a database field. The mutating handler logs
  activity.
- Add an Others-only period-finalize endpoint so finalizing the Others page
  cannot finalize regular FG rows. It uses the existing `forecast:finalize`
  permission and logs the mutation; the existing general FG finalize endpoint
  remains unchanged.
- Add an Others-specific manual mutation branch for FG. For a true Others FG,
  an absent forecast row is valid: create an ADJUSTED/actionable row for the
  edited month, keep `base_forecast` and `final_forecast` equal to the planner's
  entered forecast, and calculate `need_produce` as
  `max(0, final_forecast + safety_reserve - current_stock)`. Create/update the
  associated safety-stock record with the reserve quantity and a zero system
  ratio; do not apply the safety reserve as a forecast ratio. Existing
  regular-FG behavior remains unchanged.
- Compute the Others safety reserve for each forecast period from direct FG
  issuance history over the configured safety window and the FG's
  `safety_percentage`. Use zero reserve when history or percentage is zero.
  Never use the regular auto-run's MAE/Z-derived system ratio for Others.
- Editing `% Safety` updates the existing FG forecast parameter and refreshes
  safety-reserve / `need_produce` values for that FG's non-finalized Others
  forecast periods in one transaction. FINALIZED forecast periods are not
  modified.
- Preserve normal Forecast FG auto-run and regular listing exclusions. Other
  FG consumers that omit `is_others` must retain existing behavior.
- No RM fields, RM endpoints, RM data, permissions, migrations, or backfills are
  removed or changed.
- Add the Forecast Others FG scope README, BE→FE contract document, Postman
  entries, and a browser/UI test checklist. Reuse the existing global API docs
  and Postman collection; do not create duplicate global documentation.

### Frontend

- Keep the route `/forecast/others`; replace RM service/query/DTO usage with the
  FG forecast service and canonical FG DTO, requesting `is_others=true`.
- Keep search, period/horizon controls, sorting, pagination, manual forecast
  editing, safety percentage editing, finalization, print, and CSV export where
  applicable. Convert labels, columns, and print/export content to FG fields;
  remove RM-only supplier, MOQ, work-order, and open-PO data.
- Switch route authorization/navigation from Forecast RM read to Forecast FG
  read. Mutations use Forecast FG adjust/finalize permissions, and Others
  finalization must call the Others-only endpoint. Do not add a new permission
  key.
- Mutations invalidate both the Others-page query and any FG Forecast query
  namespace that can display matching FG records; regular FG remains filtered
  out by default.

## Non-goals

- Removing `RawMaterial.is_others` or migrating RM master/import/export/issuance.
- Adding FG Others to the auto-run engine or changing Forecast FG regular
  calculations, ordering, grouping, or rank display.
- Changing FG master-data edit behavior outside the Forecast Others workflow.
- Database migration, new tables, permission keys, or a new page URL.

## Acceptance criteria

1. `/forecast/others` lists only eligible, non-deleted FG rows with
   `is_others=true`; search, period, status, sorting, and pagination return
   consistent FG counts and DTOs.
2. The ordinary Forecast FG list and both batch/targeted auto-run continue to
   exclude FG Others; all existing callers omitting the new query flag remain
   backward-compatible.
3. Editing an FG Others forecast succeeds without a prior run, creates an
   ADJUSTED actionable period, keeps `base_forecast` and `final_forecast` equal
   to the planner input, and computes `need_produce` from forecast + safety
   reserve − stock.
4. The edit propagates base forecast into exactly the next 11 periods as DRAFT;
   existing ADJUSTED and FINALIZED periods are preserved, and a repeated edit
   is idempotent for still-DRAFT propagated periods.
5. Manual safety percentage is persisted on the existing FG forecast-param
   row, is visible after refresh, and cannot be changed through the Others
   endpoint for a regular FG.
6. Safety-reserve calculation uses the configured previous-N-month direct FG
   issuance average and percentage; January/year-boundary windows and zero
   history/percentage are handled correctly without changing forecast values.
7. Editing `% Safety` updates the FG parameter and recomputes reserve and
   `need_produce` for non-finalized Others forecast periods atomically;
   FINALIZED periods remain unchanged.
8. Manual changes update Forecast and FGSafetyStock values atomically;
   concurrent edits/finalization cannot overwrite finalized data.
9. Finalized periods remain immutable to Others manual forecast/safety edits.
10. FE empty/loading/error states, print, CSV, and permission-denial behavior
   remain coherent after switching to FG DTOs.
11. Tests cover shared query parsing/backward compatibility, backend read,
    manual create/update/propagation/finalized guards/safety math/authorization,
    and frontend query and mutation cache behavior.
12. Contract documentation and Postman describe the exact shared schema,
   endpoint paths, permissions, and status codes. A separate UI/UAT checklist
   and browser verification are intentionally omitted per the user's request.
13. Finalizing an Others period affects only eligible FG rows with
    `is_others=true`; regular FG rows for the same period remain unchanged.

## Database and contract gate

- **Database:** no schema change. Confirm the existing FG `is_others` and
  `safety_percentage` fields and forecast/safety-stock relations; record Prisma
  validation/no-migration evidence in the plan.
- **Shared contract:** extend `packages/shared/src/forecast/forecast.schema.ts`
  first, test query boolean parsing and response shape, then checkpoint the
  shared contract before BE and FE consumers proceed.

## Review notes

The user approved retaining the Others workflow, 11-month propagation, using FG
`safety_percentage` with the existing Others formula, and editing `% Safety`
directly from the page using the existing FG parameter. The user then instructed
to continue with the `writing-plans` skill; this document is approved for
implementation planning.

## Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Query, request, and response contracts are authored only in the canonical shared Forecast schema. |
| Schema 4-pair + Iron Law (R005) | Yes | Extend base Request/Response/Query pairs only; derive route-specific validators inline at consumers. |
| Mutation handler `logActivity` (R002) | Yes | The `% Safety` PATCH handler logs activity after service success. |
| ≥2 mutations → `$transaction` (R003) | Yes | Manual forecast/safety mutations touching Forecast and FGSafetyStock execute atomically. |
| Single mutation try/catch (R007) | Yes | Map Prisma not-found/unique errors in the service using project error helpers. |
| ApiResponse, not `c.json` (R004) | Yes | Controllers use named `sendSuccess` responses with explicit status codes. |
| Route default export (R006) | Yes | Keep the existing default-exported Forecast Hono router. |
| DB isolation — only service touches Prisma (D1) | Yes | All list, safety-parameter, forecast, and safety-stock DB work stays in Forecast service/internal helpers. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1/C2, S1) | Yes | Extend existing Forecast module layers; no repository or cross-feature service import. |
| Index design (`backend-database`) | N/A | No new query column or database field; existing FG/indexes are reused. |
| Raw SQL safety (`backend-service` §B) | Yes | Any lock/query stays parameterized with explicitly typed rows and inside a transaction. |
| HTTP status codes (`backend-controller-routes`) | Yes | GET/PATCH return 200; validation/auth/domain errors use established 4xx mapping. |
| Type safety (R001) | Yes | Typed DTOs, transaction clients, Prisma rows; no `any`, lazy `unknown`, or unchecked casts. |
| No `z.coerce.*` (R009/F007) | Yes | URL booleans use shared `zQueryBool`; JSON numbers use strict `z.number()`. |
| Unit + route integration testing (`backend-testing`) | Yes | Test pure/service behavior and authenticated Hono route flows, including 401/403 and finalized guards. |
| Import pipeline (`backend-import-pipeline`) | N/A | No import or worker behavior changes. |
| Export CSV (`backend-export-csv`) | Yes | Existing Forecast CSV endpoint remains CSV/BOM/CRLF compliant, respects `is_others`, and retains its row cap. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety (F001) | Yes | Use shared FG DTOs and explicit function/mutation types; no `any` or unchecked casts. |
| Return type `unknown` (F006) | Yes | Services and exported hooks retain concrete response/request types. |
| Mutation-hook naming (F002) | Yes | Keep mutations named `useForm*`/`useAction*`. |
| Component ≤400 lines (F003, advisory) | Yes | Preserve component boundaries and split only if an affected component exceeds 400 lines. |
| `useMutation` explicit generic (F004) | Yes | Declare response, error, and request DTO generics for forecast mutations. |
| No schema mirror — `@erp/shared` (F005) | Yes | FE imports `QueryForecastDTO`, `RequestForecastDTO`, and `ResponseForecastDTO` directly. |
| No `z.coerce.*` (F007) | Yes | Query parsing uses shared boundary helpers; form values become strict numbers before `apiFetch`. |
| No cross-feature `.service.ts` import (FS1) | Yes | Forecast Others calls Forecast-owned API service functions and does not import RM services. |
| Layer direction (FL1-FL3) | Yes | Route → query factory → hook/component; service remains below queries/hooks. |
| Leaf-prefix naming (FN1) | Yes | Existing `forecast/others` files retain `others.*` naming. |
