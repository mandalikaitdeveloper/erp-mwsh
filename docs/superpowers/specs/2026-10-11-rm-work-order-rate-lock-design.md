# Lock the exchange rate on RM Work Order approval

**Date:** 2026-10-11
**Branch:** `feature/rm-work-order-rate-lock`
**Status:** Draft, awaiting user review
**Scope:** `rm_work_orders` migration, candidate bucket contract, approval transaction, candidate estimates (list, totals, Detail sheet, print). Add to PO is **not** changed.

## 1. Problem

The candidate estimates on the Purchase Draft pages (`Estimasi` per row, `Estimasi Pembayaran`, the Detail sheet's `Estimasi Harga`, and the Cetak / PDF report) convert non-IDR prices with the live master exchange-rate snapshot. The master rate is refreshed daily, so the IDR figure of an already **APPROVED** Work Order drifts every day. Purchasing wants an approved recommendation to be a fixed number.

Add to PO already locks its own rate: the PO stores `exchange_rate` + `exchange_rate_date` taken on the day the RM is added to the draft. That stays as is (user decision 2026-10-11).

## 2. Goals

1. On approval, the Work Order records which exchange-rate snapshot was in force (rate + date).
2. Every estimate surface for an APPROVED Work Order uses that locked snapshot and shows its date; DRAFT Work Orders keep using the live snapshot, labelled as such.
3. The print report shows the locked date per row and in the grand-total note.
4. Existing APPROVED Work Orders in production get a backfilled lock (the snapshot in force at `approved_at`), so historical rows are consistent too.

### Non-goals

- Changing how Add to PO picks `exchange_rate` (stays: live rate at add time).
- Blocking approval when the rate table is empty (fallback below).
- Forecast RM pages (they show no price today).

## 3. Design

### 3.1 Database (`backend-database`)

`RMWorkOrder` gains an optional link to the immutable `ExchangeRateHistory` row:

```prisma
model RMWorkOrder {
  ...
  exchange_rate_history_id String?
  exchange_rate_history    ExchangeRateHistory? @relation(fields: [exchange_rate_history_id], references: [id], onDelete: Restrict)
  @@index([exchange_rate_history_id])
}
model ExchangeRateHistory {
  ...
  work_orders RMWorkOrder[]
}
```

Why a FK and not copied columns: history rows are append-only and already hold all four rates + `fetched_at`; one id is enough and cannot drift.

Migration `20261011_rm_work_order_rate_lock`:

```sql
ALTER TABLE "rm_work_orders" ADD COLUMN "exchange_rate_history_id" TEXT;
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_exchange_rate_history_id_fkey"
  FOREIGN KEY ("exchange_rate_history_id") REFERENCES "exchange_rate_history"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "rm_work_orders_exchange_rate_history_id_idx" ON "rm_work_orders"("exchange_rate_history_id");
-- Backfill: snapshot in force at approval time (latest complete row fetched at or before approved_at).
UPDATE "rm_work_orders" wo
SET "exchange_rate_history_id" = (
  SELECT h.id FROM "exchange_rate_history" h
  WHERE h.usd_sell > 0 AND h.cny_sell > 0 AND h.eur_sell > 0 AND h.jpy_sell > 0
    AND h.fetched_at <= wo.approved_at
  ORDER BY h.fetched_at DESC LIMIT 1
)
WHERE wo.status = 'APPROVED' AND wo.approved_at IS NOT NULL AND wo."exchange_rate_history_id" IS NULL;
```

Rows approved before the first snapshot stay `NULL` and fall back to the live rate (see 3.5).

### 3.2 Shared contract (`backend-schema-dto` / `frontend-schema-dto`)

`packages/shared/src/purchase/po/candidates/candidates.schema.ts`, `ResponsePurchaseRmCandidateBucketSchema` gains:

```ts
locked_rate: z.object({
  rates: z.object({ USD: z.number().positive(), CNY: z.number().positive(), EUR: z.number().positive(), JPY: z.number().positive() }),
  fetched_at: zDate,
}).nullable(),
```

`null` for DRAFT Work Orders and for APPROVED rows without a snapshot. Shape mirrors `ResponseExchangeRateDTO.rates` so the frontend's `resolveRate` works on both. No new request/query/param schema. The approve response is unchanged: the approve mutation already invalidates the candidates query, so the refreshed list delivers `locked_rate` to the open Detail sheet.

### 3.3 Backend service (`backend-service`)

`approveWorkOrderWithClient` (forecast/rm/internal/rm-work-order.shared.ts), inside the existing `FOR UPDATE` transaction:

1. `tx.exchangeRateHistory.findFirst({ where: VALID_SNAPSHOT_WHERE, orderBy: { fetched_at: "desc" } })` where a **valid snapshot** has all four rates `> 0` (JPY present). One exported predicate is shared with the backfill SQL and mirrored by the list mapper, so a locked row always satisfies the `.positive()` contract; invalid latest rows are skipped in favour of the newest valid one.
2. `update` sets `exchange_rate_history_id = snapshot?.id ?? null` together with status/approved_at.
3. The `RMWorkOrderChange` row of type `APPROVED` adds `after.exchange_rate_fetched_at` (ISO string or null) and `after.exchange_rate_history_id`, so the history dialog can show when the rate was locked.

`listCandidatesForSupplierWhere` includes `exchange_rate_history` (select the four rates + `fetched_at`) and maps `locked_rate` only when `status === "APPROVED"` and the snapshot is valid; otherwise `null`. One query, no N+1 (it is a belongs-to include). Candidates already load at most 500 rows.

Lock lifecycle: a quantity edit on an APPROVED Work Order demotes it to DRAFT (`rm-forecast.service.ts` save path) and must clear `exchange_rate_history_id` in the same update; the next approval locks afresh. Reset deletes the row.

### 3.4 Frontend (`frontend-query-hooks` / `frontend-ui-design`)

`candidates.totals.ts`:
- `rateForRow(row, liveSnapshot)`: APPROVED with `locked_rate` → locked rates; otherwise live snapshot. Returns `{ rate, source: "locked" | "live" | null, fetched_at }`.
- `summarizeCandidateTotals(rows, liveSnapshot)` uses `rateForRow` per row. The summary also reports `rateSources`: the set of `(currency, source, fetched_at)` actually used, so the UI and the print can list them (`USD 1 = Rp17.979 · terkunci 09/10/2026` and/or `USD 1 = Rp18.120 · kurs live 11/10/2026`).
- `candidateLineTotal` unchanged.

`candidates-list.tsx`: per-row `≈ Rp` uses `rateForRow`; APPROVED rows append `· kurs terkunci 09/10/2026`, DRAFT rows `· kurs live`. The totals block replaces the single rate line with one line per `rateSources` entry. Live rate query stays enabled only when a row actually needs it (non-IDR and not locked).

`rm-supplier-compare-dialog.tsx` / `candidate-work-order-panel.tsx`: the `estimate` passed to the panel takes the locked rate for an APPROVED Work Order (with its date) and the live rate for DRAFT; the unit-price line reads `kurs terkunci USD 1 = Rp17.979 (09/10/2026)` or `kurs live …`. The supplier compare table and the Add to PO payload keep using the live snapshot (unchanged).

`candidates-print.ts`: the Estimasi cell's sub-line carries the per-row rate label (`≈ Rp… · kurs terkunci 9/10/2026`, `… · kurs live 11/10/2026`, or `belum terkunci` when an APPROVED row has neither lock nor live rate); the Status WO cell stays `APPROVED` / `DRAFT`; the grand-total note lists every `rateSources` entry with its source and date.

### 3.5 Fallback and edge cases

- No valid snapshot at approval (empty table or only invalid rows): approval succeeds, `locked_rate = null`, estimates use the live rate and the UI/print label the row `kurs live (belum terkunci) <tanggal>`. No block. The frontend distinguishes `locked` / `live` (DRAFT) / `live-unlocked` (APPROVED without snapshot) so the label is exact.
- Lock status is shown independently of rate availability: an APPROVED foreign row without a lock reads `belum terkunci` even when the live rate is unavailable (`lockStatusLabel`), next to `Kurs X belum tersedia`.
- Work Order reset (`RESET` in `rm-forecast.service.ts`) deletes the row, so a re-created Work Order starts without a lock and locks again on its next approval. Nothing to clear.
- A locked snapshot never changes; a stale flag is irrelevant for locked rows (the date is shown instead).
- IDR rows ignore the lock entirely.

### 3.6 Error handling

No new error codes. The approval keeps its 404/409/400 contract. A missing history row is not an error.

## 4. Testing (`backend-testing`, `frontend-testing`)

- Shared: bucket schema accepts `locked_rate` object/null, rejects missing field, non-positive rates, bad date.
- Backend service: approving stores the newest **valid** snapshot id (zero/incomplete rows skipped) and the change log carries `exchange_rate_fetched_at`; approving with no valid snapshot stores null (run inside a rolled-back transaction so the shared history table is never emptied for real); `listCandidates` maps `locked_rate` for APPROVED rows with a valid snapshot and null for DRAFT rows, legacy DRAFT rows that still point at a snapshot, and APPROVED rows pointing at an invalid snapshot; a quantity edit demotes to DRAFT and clears the lock; re-approval locks the newer snapshot. Routes test: after approve, the bucket list row carries `locked_rate` with the seeded snapshot's rates.
- Migration: local `prisma migrate deploy` against `flamboyan_test` plus a backfill test that runs the UPDATE inside a rolled-back transaction (`resetDatabase()` does not clear `exchange_rate_history`, and the FK is RESTRICT, so tests never delete history globally): fixtures dated 2090 / approved 1990 give deterministic expectations regardless of real snapshots; invalid snapshots are skipped.
- Frontend: `rateForRow`, `candidatesNeedLiveRate` and `summarizeCandidateTotals` (locked / live / live-unlocked / missing, mixed rows, `rateSources`, `needsLiveRate`); list test (locked label, live label, `belum terkunci` label, rate query not fired when every foreign row is locked); card test (Cetak / PDF enabled without the live rate when every foreign row is locked); panel test (locked date line); print test (per-row date, `belum terkunci`, total note).
- Browser verification: pending user go-ahead (ask-before-browser).

## 5. SOP Compliance (backend)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `locked_rate` added to the shared bucket + WO schemas; `candidates.schema.ts` in BE stays a re-export |
| Schema 4-pair + Iron Law (R005) | yes | Only base `Response*` schemas touched; no derived exports |
| Mutation handler logActivity (R002) | yes | Approval handler already logs; unchanged |
| ≥2 mutations → $transaction (R003) | yes | Snapshot lookup, WO update and change row run in the existing approval transaction |
| Single mutation try/catch (R007) | N/A | No new single-mutation path; approval already maps P2025 via `FOR UPDATE` + NotFound |
| ApiResponse not c.json (R004) | yes | No controller change |
| Route default export (R006) | yes | No route change |
| DB-isolation — only service touches prisma (D1) | yes | Lookup/update stay in `rm-work-order.shared.ts` / candidates service |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | No new files in BE; `purchase-po-contract-boundary` export list unchanged |
| Index design (backend-database) | yes | `@@index([exchange_rate_history_id])`; `exchange_rate_history.fetched_at DESC` index already exists for the lookup |
| Raw SQL safety (backend-service §B) | yes | Backfill SQL is a static migration; runtime uses Prisma client |
| HTTP status codes (backend-controller-routes) | yes | Unchanged (200/201/400/404/409) |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Prisma generated types for the include; `locked_rate` typed via Zod |
| No z.coerce.* (R009/F007) | yes | `zDate` for `fetched_at`, `z.number()` for rates |
| Testing — unit + integration (backend-testing) | yes | §4 |
| Import pipeline (backend-import-pipeline) | N/A | No import |
| Export CSV (backend-export-csv) | N/A | No export |

## 6. SOP Compliance (frontend)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | DTO types from `@erp/shared`; `rateForRow` returns a typed union |
| Return type `unknown` — use specific DTO (F006) | yes | Services unchanged; helpers return explicit types |
| Mutation-hook naming (F002) | N/A | No new mutation hook |
| Component ≤400 lines (F003, advisory) | yes | `rm-supplier-compare-dialog.tsx` 357 lines, `candidate-work-order-panel.tsx` 234, `candidates-list.tsx` 200; each change adds ≤15 lines |
| useMutation explicit generic (F004) | N/A | No new mutation |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | `locked_rate` consumed from the shared schema |
| No z.coerce.* (F007, BLOCKING) | yes | None |
| No cross-feature .service.ts import (FS1) | yes | Rate query via `exchangeRateQueries` (queries file, already used) |
| Layer direction (FL1-FL3) | yes | Helpers in `candidates.totals.ts`, components consume |
| Leaf-prefix naming (FN1) | yes | Existing files only |

## 7. Documentation

`apps/api/docs/application/purchase/po/README.md` + `frontend-integration.md` (bucket field table, approve response), `CHANGELOG.md`, security evidence in `docs/superpowers/reviews/`.
