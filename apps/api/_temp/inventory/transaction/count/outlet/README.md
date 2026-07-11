# Module: Inventory / Transaction / Count / Outlet

> **Status:** ✅ **BACKEND IMPLEMENTED 2026-06-10.** Kode di `api/src/modules/application/inventory/transaction/count/outlet/` (schema/service/controller/route/export/pos-import) + test `api/src/test/inventory/transaction/count/outlet/` (21/21 hijau, full lifecycle + POS reconciliation). Migrasi `20260610040247_outlet_count_workflow`. **FE belum** → `frontend-dev-flow`. Spec: [`../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md`](../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md). Plan: [`../../../../superpowers/plans/2026-06-10-outlet-count-async-reconciliation.md`](../../../../superpowers/plans/2026-06-10-outlet-count-async-reconciliation.md). Mockup: [`/mock/outlet-count.html`](../../../../../../mock/outlet-count.html).

**Base path:** `/api/app/inventory/transaction/count/outlet` (di-mount `transaction.route.ts` via `transactionRoute.route("/count/outlet", outletCountRoute)`)
**Source:** `api/src/modules/application/inventory/transaction/count/outlet/`
**Tests:** `api/src/test/inventory/transaction/count/outlet/*.test.ts`
**Prisma model:** `OutletCount`, `OutletCountItem`

Stock opname untuk lokasi **OUTLET** dengan pola **async POS reconciliation**. Beda dari FG/RM Count (WAREHOUSE-only freeze pattern): POS MOKA tetap aktif selama opname, lalu CSV report di-import di tahap `RECONCILING` untuk derive `qty_expected` dan `qty_variance`.

> **Catatan khusus:**
> 1. **State machine 5-state.** `DRAFT → COUNTING → RECONCILING → REVIEW → APPROVED` + `CANCELLED`. State `RECONCILING` adalah tambahan dari Outlet — di sinilah CSV POS di-upload.
> 2. **Lock policy hybrid.** Transfer in/out + manual adjustment + bulk import di-block via `assertNoActiveOutletCount`. **POS path EXEMPT** (saat POS internal lahir, akan bypass dengan flag).
> 3. **CSV NOT persisted.** File hanya dibaca → parsed → validated → cached Redis (TTL 300s) → diapply → cache dihapus. Pattern mirip `inventory/fg/import` tapi **sinkron** (volume kecil, no BullMQ).
> 4. **REPLACE semantics.** Re-upload CSV reset semua `qty_pos_sold` dulu, lalu re-aggregate. Idempoten.
> 5. **POS sales NOT a movement.** Saat `approveAll`, hanya `qty_variance` yang ter-commit ke `StockMovement` (ref_type=`OUTLET_COUNT`). Stock balance bertambah variance (signed).
> 6. **Match SKU by FG.code.** Asumsi MOKA SKU = `finish_goods.code`. SKU tidak match → counted di `unmatched_skus`, surfaced di summary, **tidak block** apply.
> 7. **Per-session PIC access.** Non-MANAGER non-DEV hanya bisa lihat/edit session di mana `pic_account_id === currentUser.id` → 404 jika bukan (info-leak guard).

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
|---|---|---|
| Create session | `POST /` | MANAGER only, lokasi.kind=OUTLET, lock check, snapshot FGStock qty>0 |
| List | `GET /` | filter: status, location_id, pic_account_id, period (YYYY-MM); PIC scope di service |
| Detail | `GET /:id` | assertPICAccess; full DTO |
| Start counting | `POST /:id/start` | DRAFT→COUNTING; re-snapshot qty_system_start |
| Set item qty | `PUT /:id/items/:item_id` | COUNTING only; status item → COUNTED |
| Add item row manual | `POST /:id/items/add` | COUNTING only; FG harus aktif |
| Move to reconciling | `POST /:id/move-to-reconciling` | semua item ≥ COUNTED; COUNTING→RECONCILING |
| POS Preview | `POST /:id/pos-import/preview` | multipart CSV → 201 `{import_id, total, valid, matched, unmatched, period_start, period_end}` |
| Get POS Preview | `GET /:id/pos-import/preview/:import_id` | Redis cached rows |
| POS Apply | `POST /:id/pos-import/apply` | `{import_id}` → REPLACE qty_pos_sold; recompute expected/variance; items → RECONCILED |
| Submit | `POST /:id/submit` | RECONCILING→REVIEW; CSV harus sudah apply |
| Approve item | `POST /:id/items/:item_id/approve` | MANAGER only; RECONCILED→APPROVED |
| Reject item | `POST /:id/items/:item_id/reject` | MANAGER only; RECONCILED→REJECTED |
| Approve all | `POST /:id/approve-all` | MANAGER only; commit StockMovement(OUTLET_COUNT) + FGStock; REVIEW→APPROVED |
| Return for recount | `POST /:id/return-for-recount` | MANAGER only; REVIEW→COUNTING; revision_count++; clear POS |
| Cancel | `POST /:id/cancel` | MANAGER only; non-APPROVED state |
| Export CSV | `GET /:id/export` | detail + reconciliation columns |

### Out of scope (deferred)
- **Auto-monthly cron creation** — separate spec.
- **POS internal sync** — when built, replaces CSV import with movement query.
- **Multi-outlet bulk opname** — current design is one session per outlet.
- **Variance threshold auto-flag** — UI sugar later.

---

## 2. Arsitektur

```text
┌─ transaction.route.ts → transactionRoute.route("/count/outlet", outletCountRoute) ┐
│  Auth gate (Bearer PASETO + ACTIVE) diwarisi dari parent appRoutes                │
└────────────────────────────┬──────────────────────────────────────────────────────┘
                             ▼
┌─ outlet-count.route.ts ──────────────────────────────────────────────────────┐
│  17 routes: GET list/detail/export, POST create/start/items/POS/submit/...   │
│  + requireRole("MANAGER") gate untuk create/approve*/cancel/return           │
│  + validate("param/json/query", Schema)                                       │
└────────────────────────────┬──────────────────────────────────────────────────┘
                             ▼
┌─ outlet-count.controller.ts ─────────────────────────────────────────────────┐
│  17 handlers: getValidated → service → ApiResponse.sendSuccess + logActivity │
└────────────────────────────┬──────────────────────────────────────────────────┘
                             ▼
┌─ outlet-count.service.ts ────────────────────────────────────────────────────┐
│  13 exported fns + 3 helpers (assertNoActiveOutletCount, assertPICAccess,    │
│  computeAccuracy). State machine guards via $transaction. POS reconciliation │
│  via outlet-count.pos-import.ts (parse → cache → apply REPLACE)               │
└────────────────────────────┬──────────────────────────────────────────────────┘
                             ▼
┌─ Prisma + Redis ──────────────────────────────────────────────────────────────┐
│  outlet_counts, outlet_count_items, stock_movements (ref_type=OUTLET_COUNT)   │
│  Redis: outlet-count:pos:<import_id> (cache TTL 300s),                        │
│         outlet-count:pos-lock:<id>  (NX lock TTL 60s)                          │
└──────────────────────────────────────────────────────────────────────────────┘
```

### State machine

```
       Manager.create + assign PIC + scheduled_for
                    ↓
                 [DRAFT]
                    │  PIC.startCount → re-snapshot qty_system_start
                    ↓
              [COUNTING] ─────────────┐
                    │                 │  PIC.setItemQty per FG
                    │                 │  (item: PENDING → COUNTED)
                    │
        PIC.moveToReconciling
        (semua item ≥ COUNTED)
                    ↓
            [RECONCILING] ────────────┐
                    │                 │  PIC.previewPOSImport (CSV → cache)
                    │                 │  PIC.applyPOSImport (REPLACE → RECONCILED)
                    │
        PIC.submit (semua RECONCILED + POS applied)
                    ↓
              [REVIEW] ────────────────┐
                    │                  │  Manager.approveItem
                    │                  │  Manager.rejectItem
       ┌────────────┼──────────────┐
       │            │              │
Manager.approveAll  │  Manager.returnForRecount
(semua APPROVED;    │  (any REJECTED → revision_count++,
 commit movements)  │   items reset PENDING, POS cleared)
       ↓            │              ↓
   [APPROVED]       │         [COUNTING] (re-enter)
   (terminal)       │
                    │
              Manager.cancel (non-APPROVED state)
                    ↓
              [CANCELLED] (terminal)
```

---

## 3. DTO / Schema (SSOT)

Source: `api/src/modules/application/inventory/transaction/count/outlet/outlet-count.schema.ts`.

Key schemas:
- `RequestOutletCountSchema` — create: `{ location_id, pic_account_id, notes?, scheduled_for? }`
- `RequestSetItemQtySchema` — `{ qty_physical: int >= 0 }`
- `RequestAddItemRowSchema` — `{ fg_id }`
- `RequestApplyPOSImportSchema` — `{ import_id: uuid }`
- `RequestRejectItemSchema` — `{ note: string >= 1 }`
- `RequestReasonSchema` — cancel: `{ reason: string >= 1 }`
- `OutletPOSRowSchema` — CSV row: `{ SKU, QTY (int >= 1), SOLD_AT (date) }`
- `QueryOutletCountSchema` — pagination + filters (status, location_id, pic_account_id, period)
- `ResponseOutletCountSchema` — full detail incl. `pos_import` audit, `items[]`, `accuracy_rate`

CSV header constant: `OUTLET_POS_HEADERS = { sku: "SKU", qty: "QTY", soldAt: "SOLD_AT" }`.

---

## 4. Routing

| # | Method | Path | Body / Query | Role | Resp |
|---|---|---|---|---|---|
| 1 | POST | `/inventory/transaction/count/outlet` | `RequestOutletCountDTO` | MANAGER | 201 `ResponseOutletCountDTO` |
| 2 | GET | `/inventory/transaction/count/outlet` | `QueryOutletCountDTO` | * | 200 list + meta |
| 3 | GET | `/inventory/transaction/count/outlet/:id` | — | * (PIC scope) | 200 detail |
| 4 | POST | `/inventory/transaction/count/outlet/:id/start` | — | * (PIC) | 200 |
| 5 | PUT | `/inventory/transaction/count/outlet/:id/items/:item_id` | `RequestSetItemQtyDTO` | * (PIC) | 200 |
| 6 | POST | `/inventory/transaction/count/outlet/:id/items/add` | `RequestAddItemRowDTO` | * (PIC) | 201 |
| 7 | POST | `/inventory/transaction/count/outlet/:id/move-to-reconciling` | — | * (PIC) | 200 |
| 8 | POST | `/inventory/transaction/count/outlet/:id/pos-import/preview` | multipart `file` | * (PIC) | 201 preview summary |
| 9 | GET | `/inventory/transaction/count/outlet/:id/pos-import/preview/:import_id` | — | * (PIC) | 200 rows |
| 10 | POST | `/inventory/transaction/count/outlet/:id/pos-import/apply` | `RequestApplyPOSImportDTO` | * (PIC) | 200 summary |
| 11 | POST | `/inventory/transaction/count/outlet/:id/submit` | — | * (PIC) | 200 |
| 12 | POST | `/inventory/transaction/count/outlet/:id/items/:item_id/approve` | — | MANAGER | 200 |
| 13 | POST | `/inventory/transaction/count/outlet/:id/items/:item_id/reject` | `RequestRejectItemDTO` | MANAGER | 200 |
| 14 | POST | `/inventory/transaction/count/outlet/:id/approve-all` | — | MANAGER | 200 |
| 15 | POST | `/inventory/transaction/count/outlet/:id/return-for-recount` | — | MANAGER | 200 |
| 16 | POST | `/inventory/transaction/count/outlet/:id/cancel` | `RequestReasonDTO` | MANAGER | 200 |
| 17 | GET | `/inventory/transaction/count/outlet/:id/export` | — | * (PIC scope) | 200 text/csv |

---

## 5. Database / Index

Tables `outlet_counts`, `outlet_count_items`. Key indexes:
- `outlet_counts @@index([location_id, status])` — lock query
- `outlet_counts @@index([pic_account_id, status])` — list scope
- `outlet_counts @@index([location_id, period])` — monthly filter
- `outlet_count_items @@unique([count_id, fg_id])` — idempotent add
- `outlet_count_items @@index([count_id, status])` — pending/reconciled count

Movement type: `MovementRefType.OUTLET_COUNT` (enum extension).

---

## 6. Error catalog

| HTTP | Message | Trigger |
|---|---|---|
| 400 | `"Outlet Count hanya untuk lokasi OUTLET"` | create with location.kind != OUTLET |
| 400 | `"Tidak ada FG dengan stok > 0 di lokasi ini"` | startCount with empty items |
| 400 | `` `Masih ada ${n} item PENDING` `` | moveToReconciling with PENDING items |
| 400 | `"CSV POS harus di-apply dulu sebelum submit"` | submit without pos_import_applied_at |
| 400 | `` `Masih ada ${n} item belum RECONCILED` `` | submit with non-RECONCILED items |
| 400 | `"CSV kosong"` | preview with empty CSV |
| 400 | `"Tidak ada baris valid untuk diimport"` | apply with no valid rows |
| 400 | `"Import session tidak ditemukan atau sudah kadaluarsa"` | apply with expired cache |
| 404 | `"Lokasi tidak ditemukan"` | invalid location_id |
| 404 | `"PIC tidak ditemukan atau tidak aktif"` | invalid pic_account_id |
| 404 | `"Session opname tidak ditemukan"` | not found OR assertPICAccess rejects |
| 404 | `"Item opname tidak ditemukan"` | item not in this session |
| 404 | `"FG tidak ditemukan"` | addItemRow w/ invalid fg_id |
| 404 | `"Preview tidak ditemukan atau sudah kadaluarsa"` | getPOSPreview cache miss |
| 409 | `` `Outlet sedang opname (#${doc}, status ${status})` `` | assertNoActiveOutletCount |
| 409 | `"FG sudah ada di session ini"` | addItemRow duplicate |
| 409 | `"Hanya session DRAFT yang dapat di-start"` | start outside DRAFT |
| 409 | `"Hanya session COUNTING yang dapat lanjut ke RECONCILING"` | wrong state |
| 409 | `"Session harus berstatus RECONCILING"` | POS preview/apply outside RECONCILING |
| 409 | `"Hanya session RECONCILING yang dapat di-submit"` | submit outside RECONCILING |
| 409 | `"Hanya session REVIEW yang dapat di-approve"` | approveAll outside REVIEW |
| 409 | `"Reconciliation sedang diproses, coba lagi sebentar"` | Redis lock held |
| 409 | `"Item terkunci — sudah di-approve manager"` | setItemQty on APPROVED item |
| 409 | `"Hanya item RECONCILED yang bisa di-approve"` | approveItem on wrong status |
| 409 | `"Hanya item RECONCILED yang bisa di-reject"` | rejectItem on wrong status |
| 409 | `"Session sudah final, tidak bisa dibatalkan"` | cancel APPROVED/CANCELLED |
| 413 | `` `File melebihi batas maksimum ${POS_MAX_ROWS} baris` `` | CSV > 5000 rows |

---

## 7. Activity log

| Operasi | activity | description |
|---|---|---|
| create | CREATE | `Outlet Count session ${doc_number}` |
| start | UPDATE | `Outlet Count #${id} start counting` |
| setItemQty | UPDATE | `Outlet Count #${id} item #${item_id} qty=${qty_physical}` |
| addItemRow | CREATE | `Outlet Count #${id} add FG #${fg_id}` |
| moveToReconciling | UPDATE | `Outlet Count #${id} → RECONCILING` |
| posPreview | CREATE | `Outlet Count #${id} POS preview ${matched}/${total} match` |
| posApply | UPDATE | `Outlet Count #${id} POS apply (${matched} match, ${unmatched} unmatched)` |
| submit | UPDATE | `Outlet Count #${id} submit to review` |
| approveItem | UPDATE | `Outlet Count #${id} approve item #${item_id}` |
| rejectItem | UPDATE | `Outlet Count #${id} reject item #${item_id}` |
| approveAll | UPDATE | `Outlet Count #${id} approve-all → APPROVED` |
| returnForRecount | UPDATE | `Outlet Count #${id} return-for-recount (rev N)` |
| cancel | DELETE | `Outlet Count #${id} cancel: ${reason}` |

---

## 8. Testing

Lokasi: `api/src/test/inventory/transaction/count/outlet/`

**Coverage (21 tests):**
- `lifecycle.test.ts`: full state machine (create→start→count→recon→submit→approve), reject/return-for-recount, cancel, POS preview/apply, REPLACE semantics, variance commit, unmatched SKU, lock helper.

**Pre-req setup:** `resetDatabase()` di `src/test/setup.ts` membersihkan `outletCountItem` + `outletCount` sebelum `stockLocation` (FK Restrict).

```bash
DATABASE_URL="postgresql://.../erp_v1_test" rtk bun test src/test/inventory/transaction/count/outlet/
```

---

## 9. Checklist tambah fitur

- [ ] Update `outlet-count.schema.ts` (Request/Response/Query); jaga BE↔FE 1:1.
- [ ] TDD: test service → implement → test route.
- [ ] Schema model change → migration baru via `prisma migrate dev`.
- [ ] Update doc ini + `frontend-integration.md` + parent count README.
- [ ] `rtk tsc --noEmit` bersih; `rtk bun test src/test/inventory/transaction/count/outlet` hijau.
- [ ] Postman folder `Inventory → Count → Outlet` lengkap.

---

## 10. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md)
- **Parent Count README:** [`../README.md`](../README.md)
- **Sibling FG Count (warehouse):** [`../fg/README.md`](../fg/README.md)
- **Sibling RM Count:** [`../rm/README.md`](../rm/README.md)
- **Spec:** [`../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md`](../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md)
- **Plan:** [`../../../../superpowers/plans/2026-06-10-outlet-count-async-reconciliation.md`](../../../../superpowers/plans/2026-06-10-outlet-count-async-reconciliation.md)
- **Mockup:** [`/mock/outlet-count.html`](../../../../../../mock/outlet-count.html)
- **Master pickers (FE source):**
  - [`docs/application/master/README.md`](../../../master/README.md) — index foundation lookup module
  - [`docs/application/master/outlet/`](../../../master/outlet/) — Outlet location picker `GET /master/outlet`
  - [`docs/application/master/account/`](../../../master/account/) — PIC picker `GET /master/account?status=ACTIVE`
  - [`docs/application/master/fg/`](../../../master/fg/) — FG row picker `GET /master/fg` untuk Add Item Row
- **Skill:** `backend-dev-flow`, `backend-database`, `backend-service`, `backend-import-pipeline` (CSV preview/apply pattern reference), `backend-testing`, `module-documentation`.
