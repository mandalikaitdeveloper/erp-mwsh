# Module: Inventory / Transaction / Count / RM (Stock Opname)

> **Status:** ✅ Backend implemented 2026-06-09 (mirror FG revamped, Decimal qty).
> **Spec:** [`../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md`](../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md)
> **Plan:** [`../../../../../superpowers/plans/2026-06-09-rm-count-workflow.md`](../../../../../superpowers/plans/2026-06-09-rm-count-workflow.md)
> **Reference (mirror source):** [`../fg/README.md`](../fg/README.md) — FG revamped pattern.

**Base path**: `/api/app/inventory/transaction/count/rm`
**Source**: `api/src/modules/application/inventory/transaction/count/rm/`
**Tests**: `api/src/test/inventory/transaction/count/rm/*.test.ts`
**Prisma models**: `RMCount`, `RMCountItem` (qty `Decimal(18,2)`)
**Lock helper export**: `assertNoActiveRMCount(tx, location_id, excludeId?)` — dipakai `rm-transfer.service.ts` (create + handleShipment + handleFulfillment).

---

## 1. Scope & Fitur

Workflow opname fisik RM per **warehouse** lokasi (RM tidak di outlet): snapshot system stock → counter input physical → manager review → batch commit CORRECTION ke `rm_stocks` + StockMovement. Loop recount via `return-for-recount`.

| #   | Fitur                                | Endpoint                           | Permission                 | Status         |
| --- | ------------------------------------ | ---------------------------------- | -------------------------- | -------------- |
| 1   | List sessions                        | `GET /`                            | Authenticated (scoped)     | 200            |
| 2   | Detail session                       | `GET /:id`                         | Authenticated + assignment | 200            |
| 3   | Create session (auto-snapshot items) | `POST /`                           | **MANAGER only**           | 201            |
| 4   | Start counting (re-snapshot)         | `POST /:id/start`                  | Authenticated + assignment | 200            |
| 5   | Set qty fisik (Decimal)              | `PUT /:id/items/:item_id`          | Authenticated + assignment | 200            |
| 6   | Add row manual (RM extra)            | `POST /:id/items/add`              | Authenticated + assignment | 201            |
| 7   | Submit ke REVIEW                     | `POST /:id/submit`                 | Authenticated + assignment | 200            |
| 8   | Approve item                         | `POST /:id/items/:item_id/approve` | **MANAGER only**           | 200            |
| 9   | Reject item                          | `POST /:id/items/:item_id/reject`  | **MANAGER only**           | 200            |
| 10  | Approve-all (commit batch)           | `POST /:id/approve-all`            | **MANAGER only**           | 200            |
| 11  | **Return for recount**               | `POST /:id/return-for-recount`     | **MANAGER only**           | 200            |
| 12  | Cancel                               | `POST /:id/cancel`                 | **MANAGER only**           | 200            |
| 13  | Export CSV                           | `GET /:id/export`                  | Authenticated + assignment | 200 (text/csv) |

**Out of scope** (sama dengan FG): cycle counting, photo evidence, multi-location per session, threshold auto-approve, cron auto-monthly.

**Yang spesifik RM (delta dari FG):**

- Location: **WAREHOUSE only** — RM tidak di outlet. Service `create()` throws 400 untuk lokasi OUTLET.
- Qty type: `Decimal(18, 2)` — input `multipleOf(0.01)`, display 2-decimal.
- Doc prefix: `OPN-RM`.

---

## 2. Arsitektur & Flow

```
HTTP (Hono) → controller (currentUser) → service ($transaction, Prisma.Decimal) → Prisma → rm_counts + rm_count_items + rm_stocks + stock_movements
```

State machine (identik FG revamped):

```
                                       ┌────────────────┐
                                       │   APPROVED     │  terminal final
                                       └────────▲───────┘
                                                │ approveAll (MANAGER)
   DRAFT  ──→ COUNTING  ──submit──→ REVIEW ─────┘
                  ▲                    │
                  │                    │ returnForRecount (MANAGER, ≥1 REJECTED)
                  └────────────────────┘   • revision_count++
                                           • item REJECTED → COUNTED (qty dipertahankan)
                                           • item APPROVED tetap & locked di COUNTING
   CANCELLED ← cancel (MANAGER, kecuali dari APPROVED) ← terminal
```

`approveAll()` flow (Decimal arithmetic dalam `$transaction`):

1. Validate session=REVIEW, no REJECTED, semua items=APPROVED.
2. Per item: `delta = qty_physical.minus(qty_current)` (Prisma.Decimal exact, no float drift).
3. Bila delta ≠ 0: INSERT StockMovement (CORRECTION, ref_type=RM_COUNT) → UPDATE rm_stocks → set item.movement_id.
4. UPDATE RMCount status=APPROVED.

---

## 3. DTO / Schema

Block Zod verbatim dari `rm-count.schema.ts`:

```ts
// Decimal qty: WAJIB multipleOf(0.01) sesuai @db.Decimal(18, 2)
export const RequestSetItemQtySchema = z.object({
    qty_physical: z
        .number()
        .nonnegative("Qty fisik harus >= 0")
        .multipleOf(0.01, "Maks 2 desimal"),
});
```

Request create:

```ts
export const RequestRMCountSchema = z.object({
    location_id: z.number().int().positive("Lokasi wajib diisi"),
    notes: z.string().max(1000).optional(),
    scheduled_for: z.coerce.date().optional(),
    pic_account_id: z.string().guid("PIC wajib dipilih"),
});
```

Response — field tambahan:

- `scheduled_for: Date | null`
- `pic_account: { id, email, name } | null`
- `revision_count: number`
- `accuracy_qty: number | null` — Decimal-aware `(1 − Σ|variance|/Σ qty_system) × 100`, clamp [0,100]
- `accuracy_item: number | null` — `(matched / counted) × 100`

`Decimal` field di response di-serialize ke `number` (via `.toNumber()` di service `toItemDTO`).

---

## 4. Routing

Permission per endpoint:

- **MANAGER-only**: `POST /` (create), `POST /:id/items/:item_id/approve`, `/reject`, `/approve-all`, `/return-for-recount`, `/cancel`.
- **Authenticated + assignment** (service-level 404 untuk non-MANAGER/non-DEV yang bukan ditunjuk): `GET /`, `GET /:id`, `POST /:id/start`, `PUT /:id/items/:item_id`, `POST /:id/items/add`, `POST /:id/submit`, `GET /:id/export`.

Auth gate `authMiddleware + requireActive` diwarisi dari parent appRoutes.

---

## 5. Database / Index

```prisma
model RMCount {
  id              Int           @id @default(autoincrement())
  doc_number      String        @unique @db.VarChar(50)
  doc_barcode     String        @unique @db.VarChar(100)
  location_id     Int
  status          RMCountStatus @default(DRAFT)
  scheduled_for   DateTime?     @db.Date
  pic_account_id  String?
  revision_count  Int           @default(0)
  // ...audit timestamps + items relation

  pic_account     Account?  @relation("RMCountPIC", fields: [pic_account_id], references: [id], onDelete: SetNull)

  @@index([location_id, status])
  @@index([scheduled_for, status])
  @@index([pic_account_id])
  @@index([pic_account_id, status])
}

model RMCountItem {
  id           Int @id @default(autoincrement())
  count_id     Int
  rm_id        Int
  qty_system   Decimal           @db.Decimal(18, 2)
  qty_physical Decimal?          @db.Decimal(18, 2)
  variance     Decimal?          @db.Decimal(18, 2)
  status       RMCountItemStatus @default(PENDING)
  movement_id  Int?              @unique
  @@unique([count_id, rm_id])
}
```

Migration: `prisma/migrations/20260609093623_rm_count_workflow/migration.sql`.

`MovementRefType` extended dengan `RM_COUNT`.

---

## 6. Error Catalog

| HTTP | Trigger                                                    | Message                                                                     |
| ---- | ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| 400  | location bukan WAREHOUSE                                   | "RM Count hanya untuk lokasi WAREHOUSE"                                     |
| 400  | qty_physical bukan multiple 0.01                           | "Maks 2 desimal" (Zod)                                                      |
| 400  | qty_physical < 0                                           | "Qty fisik harus >= 0"                                                      |
| 400  | submit dengan PENDING tersisa                              | `Masih ada ${pending} item belum ter-count`                                 |
| 400  | approveAll dengan item REJECTED                            | "Masih ada item REJECTED, kirim untuk recount dahulu"                       |
| 400  | approveAll: item APPROVED qty_physical null                | "Item APPROVED tanpa qty_physical (data corrupt)"                           |
| 400  | returnForRecount tanpa REJECTED                            | "Tidak ada item yang ditolak"                                               |
| 404  | Lokasi/Session/Item/RM/PIC not found                       | "Lokasi/Session opname/Item opname/RM/PIC tidak ditemukan atau tidak aktif" |
| 404  | Non-MANAGER/non-DEV akses session bukan miliknya           | "Session opname tidak ditemukan"                                            |
| 409  | Lokasi punya session aktif                                 | `Lokasi sedang opname (#${doc_number})`                                     |
| 409  | RM Transfer create/SHIPMENT/FULFILLMENT vs locked location | sama (re-raised `assertNoActiveRMCount`)                                    |
| 409  | setItemQty session ≠ COUNTING                              | "Session bukan dalam status counting"                                       |
| 409  | setItemQty di item APPROVED                                | "Item terkunci — sudah di-approve manager"                                  |
| 409  | approveItem item ≠ COUNTED                                 | "Hanya item COUNTED yang bisa di-approve"                                   |
| 409  | returnForRecount di non-REVIEW                             | "Hanya session REVIEW yang bisa dikirim untuk recount"                      |
| 409  | cancel APPROVED/CANCELLED                                  | "Session sudah final, tidak bisa dibatalkan"                                |
| 409  | addItemRow duplicate rm                                    | "RM sudah ada di session ini"                                               |
| 403  | non-MANAGER ke endpoint MANAGER-only                       | (middleware `requireRole`)                                                  |

---

## 7. Testing

| File                         | Tests                                                          |
| ---------------------------- | -------------------------------------------------------------- |
| `accuracy.test.ts`           | 5 — Decimal-aware perfect/half/fractional/empty/clamp          |
| `decimal-validation.test.ts` | 4 — multipleOf(0.01) Zod                                       |
| `lifecycle.test.ts`          | 6 — create/startCount/detail/list + WAREHOUSE-only             |
| `items.test.ts`              | 8 — setItemQty Decimal + addItemRow + approveItem + rejectItem |
| `approve.test.ts`            | 5 — approveAll Decimal commit + REJECTED guard + variance=0    |
| `return-for-recount.test.ts` | 6 — happy loop, guards, idempotent, locked items               |
| `locked-item.test.ts`        | 3 — APPROVED items immutable during revision                   |
| `pic-access.test.ts`         | 6 — scoping & 404                                              |
| `period-filter.test.ts`      | 4 — YYYY-MM regex + status combination                         |
| `lock-helper.test.ts`        | 4 — assertNoActiveRMCount logic                                |
| `lock.test.ts`               | 3 — RM Transfer block when count active                        |
| `route.test.ts`              | 3 — HTTP smoke (auth, Manager create, STAFF 403)               |

**Total: 57 tests pass / 0 fail.**

Run: `bun test src/test/inventory/transaction/count/rm/`

---

## 8. Checklist tambah fitur

Schema → migration → Zod → service → controller → route → test → docs/Postman.

---

## 9. Referensi silang

- Spec: [`../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md`](../../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md)
- Plan: [`../../../../../superpowers/plans/2026-06-09-rm-count-workflow.md`](../../../../../superpowers/plans/2026-06-09-rm-count-workflow.md)
- FG count (mirror source): [`../fg/README.md`](../fg/README.md)
- RM transfer (consumer of lock helper): [`../../transfer/rm/`](../../transfer/rm/) (file kalau ada)
- Master/Account (dropdown PIC source): [`../../../master/account/README.md`](../../../master/account/README.md)
- Mockup: [`../../../../../../../mock/rm-count.html`](../../../../../../../mock/rm-count.html)
- Stock movement schema (audit): `prisma/schema.prisma → StockMovement`
- Konvensi: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md), [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md), [`../../../../AUTH.md`](../../../../AUTH.md), [`../../../../DATABASE.md`](../../../../DATABASE.md)
