# FG Issuance — Implementation TODO

Checklist layer-by-layer untuk implementasi BE. **Status: ✅ BE complete (FE TBD).**

> Konteks: spec → [`docs/superpowers/specs/2026-06-03-fg-issuance-design.md`](../../../../superpowers/specs/2026-06-03-fg-issuance-design.md) · plan → [`docs/superpowers/plans/2026-06-03-fg-issuance.md`](../../../../superpowers/plans/2026-06-03-fg-issuance.md).

---

## Fase 1 — Foundation ✅ DONE

- [x] **F1.1 Prisma model** — `model FGIssuance` + enum `IssuanceType` + reverse relation `fg_issuances FGIssuance[]` di `FinishGood`. Commit `3e69e05`.
- [x] **F1.2 Migration** — `20260603042050_add_fg_issuance_and_issuance_type` applied. FK `RESTRICT` ke `finish_goods`, unique `(fg_id, year, month, type)`, 2 secondary index (`year_month`, `fg_id_year_month`).
- [x] **F1.3 Test DB sync** — `erp_v1_test` migrated via `NODE_ENV=test bunx prisma migrate deploy`.
- [x] **F1.4 Constants** — appended to `src/lib/constants.ts` (BUKAN file terpisah seperti rencana awal — pakai existing convention dgn `MAX_DEVICES`). `ISSUANCE_CHANNELED_FROM_PERIOD = 24318` + `ISSUANCE_CHANNELED_TYPES` array. Commit `99ecd62`.
- [x] **F1.5 Schema (Zod)** — `issuance.schema.ts` 22 schema + DTO (R005 export rule pass). Pakai `z.enum([...])` literal (BUKAN nativeEnum) — schema independen dari Prisma client (match neighbor `fg-transfer.schema.ts`).
- [x] **F1.6 tsc clean.**

## Fase 2 — Service ✅ DONE

- [x] **F2.1 Helpers** — `isRowEditable`, `isPeriodChanneled`, `resolvePeriod`, `getRangePeriods`, `calculateTrendSeries`. Exported untuk unit-test isolation. Commit `036436d`.
- [x] **F2.2 `saveBulkIssuance`** — invariant I1-I8 chain di `validateBulkInvariants` helper + `ensureFGValid` + `$transaction` Serializable isolation + `ensureNotLocked` + Promise.all parallel upsert + P2002/P2025/P2034 mapping.
- [x] **F2.3 `listIssuance`** — Prisma ORM (BUKAN raw SQL) + `resolveListRange` + `aggregateByPeriodWithCutover` JS post-processing + sort/paginate JS untuk aggregated column.
- [x] **F2.4 `rekapIssuance`** — Prisma ORM + `aggregateByChannel` JS + `buildRekapItem` mapping + sort/paginate JS untuk channel column.
- [x] **F2.5 `lockIssuance`** — single-row find+update di `$transaction`; period-wide `updateMany`+`findMany` idempotent.
- [x] **F2.6 `deleteIssuance`** — find+delete di `$transaction` dgn lock guard.
- [x] **F2.7 `exportIssuance` + `exportRekapIssuance`** — RFC 4180 manual CSV (`buildCsv` helper) + `filterBySelectedIds` + `sortColsByOrder` overlay. BUKAN exceljs.csv.

> **Perubahan vs plan awal:**
> - **Full ORM Prisma** (rule B): raw SQL pivot di-replace JS aggregation. Trade-off: 2 queries per list/rekap (FG + issuances) + JS sort untuk aggregated columns. OK untuk MVP scale.
> - **Serializable isolation** (rule D.2) menggantikan `SELECT FOR UPDATE`. PG SSI handle race via P2034 → 409 mapping. Semantik setara.
> - **Status FG actual enum** `{PENDING, ACTIVE, FAVOURITE}` (bukan `BLOCK/DELETE/PENDING` di spec). `BLOCKED_FG_STATUS = ["PENDING"]` only.

## Fase 3 — Controller + Routes ✅ DONE

- [x] **F3.1 Controller** `issuance.controller.ts` — 7 handler thin (93 baris). `getValidated<DTO>()` → service → `await logActivity()` (mutations) → `ApiResponse.sendSuccess(c, data, 200, query?)`. Export handler set `Content-Type: text/csv` + `Content-Disposition` dengan timestamp. Commit `76c103a`.
- [x] **F3.2 Routes** `issuance.route.ts` — 7 endpoint + `validate("json"|"query", Schema)` middleware. Specific paths first (`/rekap/export`, `/rekap`, `/export`, `/lock`), root last. Default export Hono instance (R006).
- [x] **F3.3 Mount** — `transactionRoute.route("/issuance", issuanceRoute)` di `transaction.route.ts`.

## Fase 4 — Tests ✅ DONE

- [x] **F4.1-F4.4 Unit tests** — split di 6 file (helpers/save-bulk/list/rekap/lock-delete/export). 48/48 pass. Setiap invariant I1-I8 ada test eksplisit.
- [x] **F4.5 `routes.test.ts`** — 20 integration scenarios via `app.request()`. Real auth flow (register + login → Bearer). Per endpoint × happy + critical errors. CSV round-trip. Commit `7a051d4`.
- [x] **F4.6 Sitewide green** — 680/680 tests pass, tsc 0, conventions 0/0 (R002/R003/R004/R005/R006/R007).

## Fase 5 — Docs gate ✅ DONE

- [x] **F5.1 Schema mirror status** — frontend-integration.md updated: BE ✅ implemented, FE TBD (diff akan diverifikasi saat FE schema file dibuat).
- [x] **F5.2 Contract test (CSV round-trip)** — `routes.test.ts` "CSV round-trip" describe block: export → split CRLF → header includes CODE/PRODUK/OFFLINE/ONLINE/TOTAL.
- [x] **F5.3 Postman folder** — `Inventory → Transaction → Issuance` (7 items): List, Save (Bulk Upsert), Rekap, Export CSV, Rekap Export CSV, Lock (period-wide), Delete. JSON valid.
- [x] **F5.4 Inventory README** — status `🟡 Design-first (BE TBD)` → `✅ BE implemented (FE TBD)`.
- [x] **F5.5 Transaction README** — Concept "Issuance" status `🟡 FG design-first (BE TBD)` → `✅ FG active`.
- [x] **F5.6 Scope README §3** — BE column `🚧 TBD` → `✅ Ready` semua 7 endpoint.

---

## Definition of Done (DoD) — ✅ ALL MET

- [x] Semua 7 endpoint return status code sesuai tabel [README §3](./README.md#3-endpoint).
- [x] Semua invariant I1-I8 punya test eksplisit (di `save-bulk.test.ts`).
- [x] Lock semantics manual: default editable, admin `lock` → 409 sampai `unlock`; period-wide & per-row keduanya jalan.
- [x] Cutover constant respected di list, rekap, export, saveBulk.
- [x] Export CSV: BOM + CRLF + escape quote + dynamic period header.
- [x] `bunx tsc --noEmit` clean, `bun run check:conventions` 0/0, `bun test src/test/inventory/fg/issuance` 68/68 pass.
- [x] Postman 7 item ada + valid JSON.
- [x] Doc README + frontend-integration update status ke `✅ Ready` (BE).

---

## Phase 2/3 — Deferred (tetap relevan untuk roadmap)

> Tidak masuk MVP. Catat di sini supaya tidak hilang.

- [ ] **P2 — Import sub-module** CSV/XLSX bulk upload (BullMQ + Redis). Clone pola `inventory/fg/import`. Schema preview/execute/status terpisah.
- [ ] **P2 — RBAC** untuk `POST /lock`: middleware `requireRole("admin"|"supervisor")`. Update `AUTH.md` matrix.
- [ ] **P2 — FE implementation** — schema mirror + service + 5 hooks per `frontend-integration.md` kontrak. Akan trigger gate §C #2 verification.
- [ ] **P3 — StockMovement bridge** kolom `channel: IssuanceType?` di `StockMovement` + nightly reconcile (issuance manual vs ledger fisik).
- [ ] **P3 — Forecast engine bridge** modul `forecast/` read-only consume `fg_issuances` untuk demand projection (z-score × `safety_percentage` × `distribution_percentage` × `lead_time`).
- [ ] **P3 — Cutover migration tooling** kalau cutover digeser: data migration script split row `ALL` → 7 channel (weight = `distribution_percentage` FG).

---

## Implementation Commits

| Phase | Commits | Net change |
|---|---|---|
| 1 Database | `3e69e05`, `99ecd62` | model + migration + constants + Zod schema |
| 2 Service | `036436d` → `0b92b2a` → `1214b05` → `c5f0c54` → `c47222f` → `2cd813e` → `abc8d7d` → `0771f2d` → `96685cc` → `6826450` | TDD per function → refactor (DRY → ORM-first → SOP top-down) |
| 3 Controller + Routes | `76c103a` | 3 files (controller + route + mount) |
| 4 Tests | `7a051d4` | routes.test.ts (20 integration) |
| 5 Docs gate | (next commit) | status flip + TODO update |

**Sitewide verification:** 680/680 tests pass, tsc 0, conventions 0/0.
