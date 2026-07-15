# Module: Inventory / Transaction / Count / FG (Stock Opname)

> **Status:** ✅ Backend implemented + revamped 2026-06-09.
> **Spec original:** [`../../../../../superpowers/specs/2026-06-08-stock-opname-fg-design.md`](../../../../../superpowers/specs/2026-06-08-stock-opname-fg-design.md)
> **Spec revamp:** [`../../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md`](../../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md)
> **Plan revamp:** [`../../../../../superpowers/plans/2026-06-09-fg-count-workflow-revamp.md`](../../../../../superpowers/plans/2026-06-09-fg-count-workflow-revamp.md)

**Base path**: `/api/app/inventory/transaction/count/fg`
**Source**: `api/src/modules/application/inventory/transaction/count/fg/`
**Tests**: `api/src/test/inventory/transaction/count/fg/*.test.ts`
**Prisma models**: `FGCount`, `FGCountItem` (relasi `pic_account` → `Account`)
**Lock helper export**: `assertNoActiveFGCount(tx, location_id, excludeId?)` — dipakai `fg-transfer.service.ts` untuk block transfer di lokasi yang sedang opname.

---

## 1. Scope & Fitur (PRD ringkas)

Workflow opname fisik FG per lokasi: snapshot system stock → counter input physical → admin review → batch commit CORRECTION ke `fg_stocks` + StockMovement. Loop recount via `return-for-recount` saat Manager menolak item.

| #   | Fitur                                | Endpoint                           | Permission                 | Status         |
| --- | ------------------------------------ | ---------------------------------- | -------------------------- | -------------- |
| 1   | List sessions                        | `GET /`                            | Authenticated (scoped)     | 200            |
| 2   | Detail session                       | `GET /:id`                         | Authenticated + assignment | 200            |
| 3   | Create session (auto-snapshot items) | `POST /`                           | **MANAGER only**           | 201            |
| 4   | Start counting (re-snapshot)         | `POST /:id/start`                  | Authenticated + assignment | 200            |
| 5   | Set qty fisik per item               | `PUT /:id/items/:item_id`          | Authenticated + assignment | 200            |
| 6   | Add row manual (FG extra)            | `POST /:id/items/add`              | Authenticated + assignment | 201            |
| 7   | Submit ke REVIEW                     | `POST /:id/submit`                 | Authenticated + assignment | 200            |
| 8   | Approve item                         | `POST /:id/items/:item_id/approve` | **MANAGER only**           | 200            |
| 9   | Reject item                          | `POST /:id/items/:item_id/reject`  | **MANAGER only**           | 200            |
| 10  | Approve-all (commit batch)           | `POST /:id/approve-all`            | **MANAGER only**           | 200            |
| 11  | **Return for recount**               | `POST /:id/return-for-recount`     | **MANAGER only**           | 200            |
| 12  | Cancel                               | `POST /:id/cancel`                 | **MANAGER only**           | 200            |
| 13  | Export CSV                           | `GET /:id/export`                  | Authenticated + assignment | 200 (text/csv) |

**Permission semantics:**

- _MANAGER only_ = route gate `requireRole("MANAGER")`.
- _Authenticated + assignment_ = `authMiddleware` saja di route; service-level `assertPICAccess` melempar **404** (sengaja, no leak) untuk non-MANAGER/non-DEVELOPER yang `session.pic_account_id !== currentUser.id`. MANAGER/DEVELOPER bypassed (audit/oversight).
- PIC **bukan role** di RBAC — Manager menunjuk siapa pun (role apa pun) sebagai PIC saat create. Lihat spec revamp §6 untuk detail.

### Out of scope (phase 1)

- **RM Stock Opname** — spec terpisah.
- Cycle counting / spot count — phase 1 hanya full warehouse.
- Photo evidence per item.
- Threshold auto-approve.
- Multi-location per session (1 session = 1 lokasi).
- **Reopen** — DIHAPUS 2026-06-09 (tidak sesuai SOP).
- Cron auto-monthly create session — defer ke spec terpisah.

---

## 2. Arsitektur & Flow

```
HTTP (Hono) → controller (currentUser) → service ($transaction) → Prisma → fg_counts + fg_count_items + fg_stocks + stock_movements
```

State machine (revised):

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
                                           • clear submitted_at/submitted_by
   CANCELLED ← cancel (MANAGER, kecuali dari APPROVED) ← terminal
```

Item: `PENDING → COUNTED → APPROVED | REJECTED`. **`REJECTED` tidak bisa di-approve langsung** — wajib lewat `return-for-recount` → PIC ubah qty → status balik `COUNTED` → Manager review lagi.

`approveAll()` flow (commit batch dalam `$transaction`):

1. Validate session=REVIEW, **tidak ada item REJECTED**, semua items=APPROVED.
2. Per item: hitung `delta = qty_physical - qty_current_in_stock`.
3. Bila delta ≠ 0: INSERT StockMovement (CORRECTION, ref_type=FG_COUNT, `correction_of_id=item.movement_id` untuk chained correction di siklus revisi) → UPDATE fg_stocks → set item.movement_id.
4. UPDATE FGCount status=APPROVED.

`returnForRecount()` flow (dalam `$transaction`):

1. Validate session=REVIEW, ada ≥1 item REJECTED.
2. Item REJECTED → status COUNTED (qty_physical & note dipertahankan).
3. Item APPROVED tetap APPROVED → terkunci di setItemQty.
4. UPDATE FGCount: status=COUNTING, revision_count++, submitted_at/by=null.

---

## 3. DTO / Schema

Block Zod verbatim dari `fg-count.schema.ts`. Status enums mirror Prisma:

```ts
export const FGCountStatusSchema = z.enum(FGCountStatus);
// "DRAFT" | "COUNTING" | "REVIEW" | "APPROVED" | "CANCELLED"

export const FGCountItemStatusSchema = z.enum(FGCountItemStatus);
// "PENDING" | "COUNTED" | "APPROVED" | "REJECTED"
```

Request:

```ts
export const RequestFGCountSchema = z.object({
    location_id: z.number().int().positive("Lokasi wajib diisi"),
    notes: z.string().max(1000).optional(),
    scheduled_for: z.coerce.date().optional(), // NEW: default today bila kosong
    pic_account_id: z.string().guid("PIC wajib dipilih"), // NEW: WAJIB
});

export const RequestSetItemQtySchema = z.object({
    qty_physical: z.number().int().nonnegative("Qty fisik harus >= 0"),
});

export const RequestAddItemRowSchema = z.object({
    fg_id: z.number().int().positive("FG wajib diisi"),
});

export const RequestRejectItemSchema = z.object({
    note: z.string().min(1, "Alasan reject wajib diisi").max(255),
});

export const RequestReasonSchema = z.object({
    reason: z.string().min(1, "Alasan wajib diisi").max(255),
});
```

Query (list):

```ts
export const FG_COUNT_SORT_KEYS = [
    "created_at",
    "updated_at",
    "approved_at",
    "doc_number",
    "scheduled_for",
] as const;

export const QueryFGCountSchema = z.object({
    page,
    take,
    search,
    status,
    location_id,
    pic_account_id: z.string().guid().optional(), // NEW
    period: z
        .string()
        .regex(/^\d{4}-\d{2}$/)
        .optional(), // NEW: YYYY-MM
    sortBy: z.enum(FG_COUNT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
```

Response — field tambahan revamp di `ResponseFGCountListItemSchema` dan `ResponseFGCountSchema`:

- `scheduled_for: Date | null`
- `pic_account: { id, email, name } | null` (`name` = first_name + last_name fallback ke email)
- `revision_count: number`
- `accuracy_qty: number | null` — BE-derived `(1 − Σ|variance|/Σ qty_system) × 100`, clamp [0,100]
- `accuracy_item: number | null` — BE-derived `(matched / counted) × 100`

Dihapus dari Response: `reopened_at`, `reopened_by`.

---

## 4. Routing

Semua endpoint `authMiddleware + requireActive` (parent appRoutes).

Permission per endpoint:

- **MANAGER-only**: `POST /` (create), `POST /:id/items/:item_id/approve`, `POST /:id/items/:item_id/reject`, `POST /:id/approve-all`, `POST /:id/return-for-recount`, `POST /:id/cancel`.
- **Authenticated + assignment** (no route gate; service-level 404): `GET /`, `GET /:id`, `POST /:id/start`, `PUT /:id/items/:item_id`, `POST /:id/items/add`, `POST /:id/submit`, `GET /:id/export`.

Lihat tabel di §1. Semua POST sukses → 201 (create + add row) atau 200 (update). DELETE tidak digunakan; gunakan `POST /:id/cancel` untuk membatalkan.

---

## 5. Database / Index

```prisma
model FGCount {
  id              Int           @id @default(autoincrement())
  doc_number      String        @unique @db.VarChar(50)
  doc_barcode     String        @unique @db.VarChar(100)
  location_id     Int
  status          FGCountStatus @default(DRAFT)
  scheduled_for   DateTime?     @db.Date    // NEW
  pic_account_id  String?                    // NEW (FK uuid)
  revision_count  Int           @default(0)  // NEW
  // ...audit timestamps + items relation
  // (reopened_at, reopened_by — DROPPED 2026-06-09)

  pic_account     Account?  @relation("FGCountPIC", fields: [pic_account_id], references: [id], onDelete: SetNull)

  @@index([location_id, status])         // composite untuk lock pre-check
  @@index([scheduled_for, status])       // NEW: filter periode bulanan
  @@index([pic_account_id])              // NEW
  @@index([pic_account_id, status])      // NEW: "session aktif milik saya"
}

model FGCountItem {
  id           Int               @id @default(autoincrement())
  count_id     Int
  fg_id        Int
  qty_system   Int
  qty_physical Int?
  variance     Int?
  status       FGCountItemStatus @default(PENDING)
  movement_id  Int?              @unique
  @@unique([count_id, fg_id])
}
```

Migration: `prisma/migrations/20260609084449_fg_count_workflow_revamp/migration.sql`.

`MovementRefType` enum extended dengan `FG_COUNT` (lookup di StockMovement).

---

## 6. Error Catalog

| HTTP | Trigger                                                  | Message                                                |
| ---- | -------------------------------------------------------- | ------------------------------------------------------ |
| 404  | Lokasi/Session/Item/FG not found                         | "Lokasi/Session opname/Item opname/FG tidak ditemukan" |
| 404  | PIC tidak terdaftar atau tidak aktif                     | "PIC tidak ditemukan atau tidak aktif"                 |
| 404  | Non-MANAGER/non-DEV akses session bukan miliknya         | "Session opname tidak ditemukan" (sengaja tidak leak)  |
| 409  | Lokasi punya session aktif (DRAFT/COUNTING/REVIEW)       | `Lokasi sedang opname (#${doc_number})`                |
| 409  | Transfer create/SHIPMENT/FULFILLMENT vs lokasi terkunci  | sama (re-raised dari `assertNoActiveFGCount`)          |
| 400  | startCount dengan 0 items                                | "Tidak ada FG dengan stok > 0 di lokasi ini"           |
| 409  | setItemQty session ≠ COUNTING                            | "Session bukan dalam status counting"                  |
| 409  | setItemQty di item status=APPROVED (terkunci)            | "Item terkunci — sudah di-approve manager"             |
| 400  | submit dengan PENDING tersisa (skip APPROVED)            | `Masih ada ${pending} item belum ter-count`            |
| 409  | approveItem item ≠ COUNTED                               | "Hanya item COUNTED yang bisa di-approve"              |
| 409  | rejectItem item ≠ COUNTED                                | "Hanya item COUNTED yang bisa di-reject"               |
| 400  | approveAll dengan item REJECTED                          | "Masih ada item REJECTED, kirim untuk recount dahulu"  |
| 400  | approveAll masih ada COUNTED tersisa                     | `Masih ada ${N} item belum ter-approve / ter-reject`   |
| 400  | approveAll: item APPROVED tapi qty_physical null (guard) | "Item APPROVED tanpa qty_physical (data corrupt)"      |
| 409  | returnForRecount di non-REVIEW                           | "Hanya session REVIEW yang bisa dikirim untuk recount" |
| 400  | returnForRecount tanpa item REJECTED                     | "Tidak ada item yang ditolak"                          |
| 409  | cancel APPROVED/CANCELLED                                | "Session sudah final, tidak bisa dibatalkan"           |
| 409  | addItemRow duplicate fg (P2002)                          | "FG sudah ada di session ini"                          |
| 400  | qty_physical < 0                                         | "Qty fisik harus >= 0"                                 |
| 403  | non-MANAGER ke endpoint MANAGER-only                     | (middleware `requireRole`)                             |

---

## 7. Testing

| File                             | Coverage                                                           |
| -------------------------------- | ------------------------------------------------------------------ |
| `lock-helper.test.ts` (4)        | `assertNoActiveFGCount` logic                                      |
| `lifecycle.test.ts` (10)         | create + startCount + detail + list (Manager view)                 |
| `items.test.ts` (8)              | setItemQty + addItemRow + approveItem + rejectItem                 |
| `approve.test.ts` (5)            | approveAll commit + variance=0 + guards (REJECTED reject)          |
| `return-for-recount.test.ts` (6) | happy loop, guards, idempotent, locked items preserved             |
| `locked-item.test.ts` (3)        | APPROVED items immutable during revision cycle                     |
| `pic-access.test.ts` (6)         | non-MANAGER auto-scoped, Manager all, 404 untuk session orang lain |
| `period-filter.test.ts` (4)      | `?period=YYYY-MM` regex + AND with status                          |
| `accuracy.test.ts` (4)           | perfect, half, empty, clamp                                        |
| `lock.test.ts` (3)               | transfer block when count active                                   |
| `route.test.ts` (3)              | HTTP smoke (auth, Manager create, STAFF 403)                       |

Total: **57 tests pass / 0 fail**.

Run: `bun test src/test/inventory/transaction/count/fg/`

---

## 8. Checklist tambah fitur

Urutan: schema → migration → Zod → service → controller → route → test → docs/Postman.

---

## 9. Referensi silang

- Spec revamp: [`../../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md`](../../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md)
- Spec master/account (dependency): [`../../../../../superpowers/specs/2026-06-09-master-account-design.md`](../../../../../superpowers/specs/2026-06-09-master-account-design.md)
- Plan revamp: [`../../../../../superpowers/plans/2026-06-09-fg-count-workflow-revamp.md`](../../../../../superpowers/plans/2026-06-09-fg-count-workflow-revamp.md)
- Mockup driver (UX exploration): [`../../../../../../mock/fg-count.html`](../../../../../../mock/fg-count.html)
- Transfer module (consumer of lock helper): [`../../transfer/fg/README.md`](../../transfer/fg/README.md) (jika ada)
- Master/Account (consumer dropdown PIC): [`../../../master/account/README.md`](../../../master/account/README.md)
- Stock movement schema (audit): `prisma/schema.prisma → StockMovement`
- Konvensi global: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md), [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md), [`../../../../AUTH.md`](../../../../AUTH.md), [`../../../../DATABASE.md`](../../../../DATABASE.md)
