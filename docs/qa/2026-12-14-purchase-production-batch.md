# QA: PO Tracking production batches

Date: 2026-12-14 · Branch: `feature/purchase-production-batch` (stacked on `feature/purchase-tracking-inline-production`) · Plan: [2026-12-14-purchase-production-batch](../plans/2026-12-14-purchase-production-batch.md)
Modules: [purchase/tracking](../modules/purchase/tracking/README.md)
Head commit: `d2ccbcd99` (docs commits may follow) · Team mode: team · QA holder: Mikael Aditya N
Result: PENDING (user black box sign-off) · Sign-off: pending

## Environment

- API: `localhost:3000` · Web: `localhost:3001` (this branch) · Database: `flamboyan_pbqa`, a clone of the development database migrated with the batch migration (never production). Redis 6391 (own instance).
- Accounts per role: account A = tracking writer of all PO categories. A reader and a completed PO were checked by tests only, not live.
- Tools: Orca browser driven by a Haiku subagent; the main session read the screenshots and the database. Evidence: `.design-board/qa/purchase-batch/shots/B-*.png` (gitignored).
- The clone held no production rows, so the backfill ran on no live row; it is proved by the migration test (WB1).

## Black box

IDs of the rules and examples use the prefix `PB-`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | PB-AC1 | main | PO with no batch: `Atur Produksi`, quantity 600, days 7, Simpan | Batch 1 · 600 Pcs, stage `Diproduksi supplier`, `Belum dialokasikan 400 Pcs`, footer `Tambah Batch` | As expected; the dialog proposed 1.000 (the unallocated quantity) | PASS | `B-1.png`, `B-2.png` |
| BB2 | PB-AC1 | main | `Tambah Batch` 400 without days | Batch 2 · 400, stage `Menunggu`; no `Tambah Batch`, no unallocated line | As expected | PASS | `B-3.png` |
| BB3 | PB-AC2 | negative | Batch 2 quantity 500 (total 1.100) | Error `Total batch melebihi jumlah pesanan.` at the field; nothing saved | As expected | PASS | `B-4.png` |
| BB4 | PB-AC12 | main | `Tandai Selesai` on batch 1 | Toast, stage `Siap kirim`, finish pill, button `Batalkan Selesai` | As expected | PASS | `B-5.png` |
| BB5 | PB-AC3, PB-AC17 | main | PO Delivery of the PO | `Kirim` shows for the item (600 released); the sheet proposes 600 and `Sisa dapat dikirim 600 Pcs` | As expected (the shipment was not saved: it needs a document and a warehouse) | PASS | `B-6.png` |
| BB6 | PB-AC9 | main | `Batalkan Selesai` with nothing shipped, then `Tandai Selesai` again | Undo accepted, stage back to `Diproduksi supplier`, then finished again | As expected | PASS | `B-7.png` |
| BB7 | PB-AC18 | main | Batch 2: `Ubah Progres`, `Hapus Batch`, `Hapus` | Batch 2 gone, unallocated 400 back, `Tambah Batch` back | As expected | PASS | `B-8.png` |
| BB8 | PB-BR10 | main | Riwayat Perubahan | Titles `Batch produksi ditambahkan`, `Progres batch diatur`, `Batch produksi dihapus` with the batch number | 6 entries as expected | PASS | `B-9.png` |
| BB9 | PB-AC9 | negative | Undo while shipped quantity exceeds the finished quantity | 422 `QUANTITY_ALREADY_SHIPPED` | Not run live (a saved shipment needs documents); proved by tests | Test only | WB6 |
| BB10 | PB-AC4, PB-AC5 | negative | Shipment of 601 and of 1 after 600 shipped | 422 with the BR31 or the batch message | Not run live | Test only | WB7 |
| BB11 | PB-AC10, PB-AC16 | negative | Stale revision, same key with another body, legacy PUT with two batches, completed PO | 409 codes and 422 reason | Not run live (forced failures) | Test only | WB5, WB8 |
| BB12 | PB-AC11 | permission | Reader, no write key | No batch controls; API 403 | Not run live | Test only | WB9 |
| BB13 | PB-AC6 | main | First payment of a PO | Batch 1 with the whole net quantity and `Cek Produksi` | Not run live (needs a payment flow) | Test only | WB10 |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | PB-BR6, PB-AC8, PB-AC15 | `prisma/migrations/20261214130000_tracking_production_batches/migration.sql` | Backfill: net above 0, copied fields, zero net row, second run | `src/test/migration/purchase-production-batches.migration.test.ts` → `backfill: batch 1 for every production row` | PASS | The `DROP INDEX` lines of `migrate dev` were removed from the file |
| WB2 | PB-BR2, PB-AC13 | same SQL, trigger `purchase_tracking_batch_quantity_guard`; `tracking.service.ts:922,974` | Sum at most net on insert and update; an amendment does not fire it; the service refuses the next write | migration test → `quantity sum trigger`; `tracking.batch.test.ts` → `PB-AC13` | PASS | |
| WB3 | PB-BR1, PB-BR9, PB-AC12 | `tracking.service.ts:869` (`deriveBatchValues`), `internal/production-batch.shared.ts` (`deriveBatchStage`) | Start set by the server, days to finish, stage derived | `tracking.batch.test.ts` → `PB-AC12`, `tracking.batch-shared.test.ts` → `stage of a batch` | PASS | |
| WB4 | PB-BR5, PB-AC7, PB-AC14 | `production-batch.shared.ts:88,127` (`summarizeBatches`, `recomputeItemSummary`) | Item summary: ETA latest, ATA only when all finished, stage; row removed with the last batch | `tracking.batch-shared.test.ts` → `summary of the batches`, `recompute of the item summary row` | PASS | Corrected design: an unallocated remainder follows BR21, not a new status |
| WB5 | PB-BR10, PB-AC10, PB-AC16 | `tracking.service.ts:974,1025` | Stale 409, same key replay and conflict, RECEIVED rules, no add or remove on a completed PO | `tracking.batch.test.ts` → `set the progress of a batch`, `remove a batch`, `add a batch` | PASS | A no-op save reserves no key (documented, api.md) |
| WB6 | PB-BR7, PB-AC9 | `tracking.service.ts:845,912` | Undo or lowered quantity refused when shipments use the quantity (net minus the BR31 room) | `tracking.batch.test.ts` → `PB-AC9` (three cases) | PASS | |
| WB7 | PB-BR3, PB-AC3 to PB-AC5 | `tracking.service.ts:1078,1198`, `production-batch.shared.ts:42` | BR31 first, then the batch hold; pre-lock check refuses an item with no finished batch before any file is stored; QC shortage follow-up still works | `tracking.shippable.test.ts`, `tracking.shipment-documents.test.ts` → `a shipment carries only finished items`, `tracking.batch-shared.test.ts` → `shippable quantity by batches` | PASS | |
| WB8 | PB-AC16 | `tracking.service.ts:763` | Legacy PUT acts on batch 1, creates it on the first save, 409 `BATCH_REQUIRED` with two batches | `tracking.batch.test.ts` → `legacy PUT`; `tracking.write.test.ts` (71) | PASS | The legacy command keeps its stage rule |
| WB9 | PB-AC11 | `tracking.route.ts` (3 routes) | 401, 403 for a reader and a PO read only user, 404 outside the category, 422 for a date or a stage | `tracking.routes.test.ts` → `production batches: POST, PUT, DELETE`; `tracking.routes.limits.test.ts` | PASS | |
| WB10 | PB-BR4, PB-AC6 | `internal/tracking-auto-start.shared.ts:118` | Batch 1 on the first payment; a started or multi-batch item is left alone | `payment.auto-start.test.ts` | PASS | |
| WB11 | PB-BR8 | `tracking-form.schema.ts` (`canShipItem`), `tracking-item-card.tsx:67-71` | `Kirim` follows `shippable_qty`; the footer has `Atur Produksi` or `Tambah Batch` | `tracking-form.test.ts` → `shipment eligibility`, `tracking-item-list.test.tsx` → `batch rows` | PASS | |
| WB12 | PB-BR11, PB-BR12, PB-AC1, PB-AC18 | `tracking-batch-row.tsx`, `tracking-batch-dialog.tsx` | Batch rows (two buttons), dialog add, change, remove, CORRECTION and read only, uncertain answer lock and no close | `tracking-batch-dialog.test.tsx` (20), `tracking-item-list.test.tsx`, `tracking-detail.test.tsx` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-14-purchase-production-batch-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-14-purchase-production-batch-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna medium`, 4 rounds, verdict APPROVED (round 4), records
`docs/reviews/2026-12-14-purchase-production-batch-code-branch-r1.md` and `-r2.md`. DESIGN+PLAN review: 2 rounds before the build (`/tmp/purchase-production-batch/out-doc-r*.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | WB5 | Batch writes need the same decision as BR37 for old data: the migration gives every production row a batch 1, so no old item loses its shipping right. A production DB run of the migration was not done here | BE | open: run `migrate deploy` on a copy of production before release |
| Q2 | low | BB5 | The link `PO Delivery` opens the shipment sheet for the item at once (existing behavior of the card change) | FE | accepted: unchanged |
| Q3 | low | BB1 | The progress bar summary shows `Belum dikirim 1.000 Pcs` while a batch is finished: it counts shipments, not production | FE | accepted: by design (BR31 quantities) |
| Q4 | low | WB5 | The change history shows `Progres batch diatur` for a finish and for a plain save | FE | open: needs one more title per command; not in this plan |
| Q5 | medium | Merge | The parallel job `Items-S4` moves `production-items.shared.ts` and edits `tracking.schema.ts`; a conflict with this branch is likely | ARC | open: rebase on the one that merges second |

## Sign-off

- [ ] Every BB and WB row is PASS. BB9 to BB13 are test only.
- [ ] No high or medium finding is open. Q1 and Q5 are medium and open for the user's decision.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending. Black box sign-off: pending (user).
