# Supplier is_fragrance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tambah field `is_fragrance` ke model `Supplier` dan buat sub-module `suppliers/fragrance/` dengan CRUD lengkap dan RBAC terpisah dari main suppliers.

**Architecture:** Field `is_fragrance Boolean @default(false)` ditambah ke tabel `suppliers`. Main module auto-filter `is_fragrance: false`; semua data fragrance hanya accessible via sub-module `/fragrance/`. Tidak ada toggle endpoint — klasifikasi ditentukan oleh module mana yang create record.

**Tech Stack:** Hono + Prisma v6 + Bun + Zod. Test runner: `bun test`. DB test: real integration (bukan mock).

## Global Constraints

- `is_fragrance` TIDAK boleh masuk ke Request schema manapun — hanya set otomatis oleh service
- Guard polarity wajib benar: main service `row.is_fragrance` → 404; fragrance service `!row.is_fragrance` → 404
- `try/catch` di `update` kedua service TIDAK boleh dihapus — menangkap P2025 race antara pre-check dan update
- `/trash/clean` HARUS didaftarkan sebelum `/:slug` di route files
- `fragranceRoute` di-mount sebelum dynamic `/:slug` routes di `supplier.route.ts`
- Cross-contamination tests HARUS hijau sebelum PR merge
- `buildCode` di `fragrance.service.ts` adalah duplikasi identik dari `supplier.service.ts` (S1 compliance)
- `rtk tsc --noEmit` green sebelum setiap commit
- `bun test` green sebelum setiap commit
- Semua mutating handler wajib `logActivity` (R002)
- `sendSuccess(c, data, status)` — tidak pernah `c.json()`
- Spec: `docs/superpowers/specs/2026-07-01-supplier-is-fragrance-design.md`

---

## File Map

| Status | File | Perubahan |
|---|---|---|
| Modify | `src/lib/permissions.ts` | Tambah 5 entri `SUPPLIER.FRAGRANCE_*` |
| Modify | `prisma/schema.prisma` | Tambah `is_fragrance` + 6 indexes |
| Modify | `src/modules/application/suppliers/supplier.service.ts` | Guard `is_fragrance: false` di 7 functions |
| Create | `src/modules/application/suppliers/fragrance/fragrance.schema.ts` | Re-export 4 pairs dari parent schema |
| Create | `src/modules/application/suppliers/fragrance/fragrance.service.ts` | Full CRUD dengan `is_fragrance: true` guard |
| Create | `src/modules/application/suppliers/fragrance/fragrance.controller.ts` | 7 thin handlers + logActivity |
| Create | `src/modules/application/suppliers/fragrance/fragrance.route.ts` | 7 routes + requirePerm |
| Modify | `src/modules/application/suppliers/supplier.route.ts` | Mount `fragranceRoute` sebelum `/:slug` |
| Modify | `src/test/suppliers/supplier.service.test.ts` | Tambah 6 guard test cases |
| Create | `src/test/suppliers/fragrance.service.test.ts` | Full unit tests fragrance service |
| Create | `src/test/suppliers/fragrance.routes.test.ts` | Integration tests fragrance routes |
| Modify | `src/test/suppliers/supplier.routes.test.ts` | Tambah 3 cross-contamination tests |

---

## Task 1: Permissions + Database Migration

**Files:**
- Modify: `src/lib/permissions.ts`
- Modify: `prisma/schema.prisma`
- Auto-create: migration file via `bunx prisma migrate dev`

**Interfaces:**
- Produces: `Supplier.is_fragrance: Boolean`, 6 compound indexes, permission keys `supplier:fragrance:read|create|update|delete|restore`

---

- [x] **Step 1.1: Tambah fragrance permissions ke `src/lib/permissions.ts`**

Cari blok `SUPPLIER` (baris 30-36), ganti dengan:

```ts
SUPPLIER: {
    READ:             { key: 'supplier:read',             description: 'Lihat data supplier' },
    CREATE:           { key: 'supplier:create',           description: 'Tambah supplier baru' },
    UPDATE:           { key: 'supplier:update',           description: 'Edit data supplier' },
    DELETE:           { key: 'supplier:delete',           description: 'Hapus/soft-delete supplier' },
    RESTORE:          { key: 'supplier:restore',          description: 'Restore supplier dari trash' },
    FRAGRANCE_READ:   { key: 'supplier:fragrance:read',   description: 'Lihat data supplier fragrance' },
    FRAGRANCE_CREATE: { key: 'supplier:fragrance:create', description: 'Tambah supplier fragrance' },
    FRAGRANCE_UPDATE: { key: 'supplier:fragrance:update', description: 'Edit supplier fragrance' },
    FRAGRANCE_DELETE: { key: 'supplier:fragrance:delete', description: 'Hapus supplier fragrance' },
    FRAGRANCE_RESTORE:{ key: 'supplier:fragrance:restore',description: 'Restore supplier fragrance dari trash' },
},
```

- [x] **Step 1.2: Tambah `is_fragrance` + indexes ke `prisma/schema.prisma`**

Cari `model Supplier {` (baris ~283). Tambah field setelah `currency`:

```prisma
  is_fragrance Boolean          @default(false)
```

Tambah 6 indexes baru setelah baris `@@index([deleted_at, name])`:

```prisma
  @@index([is_fragrance])
  @@index([is_fragrance, deleted_at])
  @@index([is_fragrance, deleted_at, updated_at])
  @@index([is_fragrance, deleted_at, name])
  @@index([is_fragrance, deleted_at, country])
  @@index([is_fragrance, deleted_at, created_at])
```

- [x] **Step 1.3: Jalankan migration**

```bash
bunx prisma migrate dev --name add_supplier_is_fragrance
```

Expected: migration file created, DB schema updated, sukses tanpa error.

- [x] **Step 1.4: Generate Prisma client**

```bash
bunx prisma generate
```

Expected: `✓ Generated Prisma Client`

- [x] **Step 1.5: Verifikasi tsc**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [x] **Step 1.6: Commit**

```bash
rtk git add prisma/schema.prisma prisma/migrations/ src/lib/permissions.ts
rtk git commit -m "feat(supplier): add is_fragrance field + fragrance permissions"
```

---

## Task 2: Main Supplier Service Guards (TDD)

**Files:**
- Modify: `src/test/suppliers/supplier.service.test.ts` (tambah describe block)
- Modify: `src/modules/application/suppliers/supplier.service.ts`

**Interfaces:**
- Consumes: `Supplier.is_fragrance` dari Task 1
- Produces: semua functions `supplier.service.ts` auto-filter `is_fragrance: false`

---

- [x] **Step 2.1: Tambah failing tests ke `supplier.service.test.ts`**

Tambah describe block baru di akhir file, sebelum `});` penutup `describe("SupplierService")`:

```ts
// ─── is_fragrance isolation guard ────────────────────────────────────────────
describe("is_fragrance isolation guard", () => {
    it("list excludes fragrance suppliers", async () => {
        await SupplierService.create({ name: "Non Frag", source: "LOCAL", currency: "IDR" }, actor);
        await prisma.supplier.create({
            data: { name: "Frag Sup", slug: "frag-sup", code: "FRG-001", source: "LOCAL", currency: "IDR", is_fragrance: true },
        });

        const res = await SupplierService.list({ page: 1, take: 25 });
        expect(res.total).toBe(1);
        expect(res.items[0]!.name).toBe("Non Frag");
    });

    it("detail returns 404 for fragrance supplier slug", async () => {
        await prisma.supplier.create({
            data: { name: "Frag Only", slug: "frag-only", code: "FRG-002", source: "LOCAL", currency: "IDR", is_fragrance: true },
        });
        await expect(SupplierService.detail("frag-only")).rejects.toThrow(NotFoundError);
    });

    it("create always sets is_fragrance: false in DB", async () => {
        const res = await SupplierService.create({ name: "PT Guard Test", source: "LOCAL", currency: "IDR" }, actor);
        const raw = await prisma.supplier.findUnique({ where: { slug: res.slug } });
        expect(raw!.is_fragrance).toBe(false);
    });

    it("update returns 404 for fragrance supplier slug", async () => {
        await prisma.supplier.create({
            data: { name: "Frag Update", slug: "frag-update", code: "FRG-003", source: "LOCAL", currency: "IDR", is_fragrance: true },
        });
        await expect(
            SupplierService.update("frag-update", { addresses: "Baru" }, actor)
        ).rejects.toThrow(NotFoundError);
    });

    it("softDelete returns 404 for fragrance supplier", async () => {
        await prisma.supplier.create({
            data: { name: "Frag Delete", slug: "frag-delete", code: "FRG-004", source: "LOCAL", currency: "IDR", is_fragrance: true },
        });
        await expect(SupplierService.softDelete("frag-delete", actor)).rejects.toThrow(NotFoundError);
    });

    it("cleanTrash only deletes non-fragrance trash", async () => {
        const nonFrag = await SupplierService.create({ name: "Trash Non Frag", source: "LOCAL", currency: "IDR" }, actor);
        await SupplierService.softDelete(nonFrag.slug, actor);
        await prisma.supplier.create({
            data: { name: "Trash Frag", slug: "trash-frag-guard", code: "FRG-005", source: "LOCAL", currency: "IDR", is_fragrance: true, deleted_at: new Date() },
        });

        const res = await SupplierService.cleanTrash(actor);
        expect(res.deleted).toBe(1);

        const fragranceStillExists = await prisma.supplier.findUnique({ where: { slug: "trash-frag-guard" } });
        expect(fragranceStillExists).not.toBeNull();
    });
});
```

- [x] **Step 2.2: Jalankan tests — verifikasi failing**

```bash
bun test src/test/suppliers/supplier.service.test.ts --test-name-pattern="is_fragrance"
```

Expected: 6 tests FAIL (service belum diupdate).

- [x] **Step 2.3: Modifikasi `supplier.service.ts` — function `list`**

Cari `const where: Prisma.SupplierWhereInput = {` di function `list`. Tambah `is_fragrance: false` sebagai baris pertama dalam objek where:

```ts
const where: Prisma.SupplierWhereInput = {
    is_fragrance: false,
    deleted_at: query.trash ? { not: null } : null,
    ...(query.search && {
        OR: [
            { code:    { contains: query.search, mode: "insensitive" } },
            { name:    { contains: query.search, mode: "insensitive" } },
            { country: { contains: query.search, mode: "insensitive" } },
            { phone:   { contains: query.search, mode: "insensitive" } },
        ],
    }),
};
```

- [x] **Step 2.4: Modifikasi `supplier.service.ts` — function `detail`**

Ganti baris:
```ts
if (!row || row.deleted_at !== null) throw new NotFoundError("Supplier tidak ditemukan");
```
dengan:
```ts
if (!row || row.deleted_at !== null || row.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
```

- [x] **Step 2.5: Modifikasi `supplier.service.ts` — function `create`**

Ganti baris `data: { ...data, code, slug, updated_by: actorEmail }` dengan:
```ts
data: { ...data, code, slug, is_fragrance: false, updated_by: actorEmail },
```

- [x] **Step 2.6: Modifikasi `supplier.service.ts` — function `update`**

Ganti seluruh function `update` dengan versi berikut (tambah pre-check sebelum try block):

```ts
export const update = async (
    slug: string,
    data: Partial<RequestSupplierDTO>,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const existing = await prisma.supplier.findUnique({
        where: { slug },
        select: { is_fragrance: true, deleted_at: true },
    });
    if (!existing || existing.deleted_at !== null || existing.is_fragrance)
        throw new NotFoundError("Supplier tidak ditemukan");

    const { code: rawCode, ...restData } = data;
    const normalizedCode = rawCode?.toUpperCase();

    try {
        const row = await prisma.supplier.update({
            where: { slug },
            data:  {
                ...restData,
                ...(normalizedCode !== undefined && { code: normalizedCode }),
                // slug TIDAK pernah diubah — immutable after create
                updated_by: actorEmail,
            },
        });
        return mapResponse(row);
    } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError) {
            if (err.code === "P2025") throw new NotFoundError("Supplier tidak ditemukan");
            if (err.code === "P2002") {
                if (isUniqueConflict(err, "code"))  throw new BadRequestError("Code supplier sudah digunakan");
                if (isUniqueConflict(err, "phone")) throw new BadRequestError("Nomor telepon supplier sudah digunakan");
                throw new BadRequestError("Nama supplier sudah digunakan");
            }
        }
        throw err;
    }
};
```

- [x] **Step 2.7: Modifikasi `supplier.service.ts` — function `softDelete`**

Tambah guard setelah `if (!existing)` check, dan tambah `is_fragrance: false` ke `updateMany` where:

```ts
export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: boolean }> => {
    const existing = await prisma.supplier.findUnique({ where: { slug } });
    if (!existing || existing.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
    if (existing.deleted_at !== null) throw new BadRequestError("Supplier sudah ada di trash");

    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: null, is_fragrance: false },
        data:  { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0) throw new BadRequestError("Supplier sudah ada di trash");
    return { deleted: true };
};
```

- [x] **Step 2.8: Modifikasi `supplier.service.ts` — function `restore`**

```ts
export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<{ restored: boolean }> => {
    const existing = await prisma.supplier.findUnique({ where: { slug } });
    if (!existing || existing.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
    if (existing.deleted_at === null) throw new BadRequestError("Supplier tidak ada di trash");

    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: { not: null }, is_fragrance: false },
        data:  { deleted_at: null, updated_by: actorEmail },
    });
    if (result.count === 0) throw new BadRequestError("Supplier tidak ada di trash");
    return { restored: true };
};
```

- [x] **Step 2.9: Modifikasi `supplier.service.ts` — function `cleanTrash`**

```ts
export const cleanTrash = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const result = await prisma.supplier.deleteMany({ where: { deleted_at: { not: null }, is_fragrance: false } });
    return { deleted: result.count };
};
```

- [x] **Step 2.10: Jalankan semua supplier service tests — verifikasi pass**

```bash
bun test src/test/suppliers/supplier.service.test.ts
```

Expected: all tests PASS.

- [x] **Step 2.11: Verifikasi tsc**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [x] **Step 2.12: Commit**

```bash
rtk git add src/modules/application/suppliers/supplier.service.ts src/test/suppliers/supplier.service.test.ts
rtk git commit -m "feat(supplier): add is_fragrance:false guard to all service functions"
```

---

## Task 3: Fragrance Sub-Module — Schema + Service (TDD)

**Files:**
- Create: `src/modules/application/suppliers/fragrance/fragrance.schema.ts`
- Create: `src/test/suppliers/fragrance.service.test.ts`
- Create: `src/modules/application/suppliers/fragrance/fragrance.service.ts`

**Interfaces:**
- Consumes: `supplier.schema.ts` (re-export), `Supplier.is_fragrance` dari Task 1
- Produces: `FragranceService.{list, detail, create, update, softDelete, restore, cleanTrash}` — semua dengan `is_fragrance: true` guard

---

- [x] **Step 3.1: Buat direktori dan `fragrance.schema.ts`**

Buat file baru `src/modules/application/suppliers/fragrance/fragrance.schema.ts`:

```ts
// Re-exports supplier schema — review setiap kali supplier.schema.ts berubah.
// Pisah jika fragrance memerlukan field berbeda di masa depan.
export {
    RequestSupplierSchema  as RequestFragranceSchema,
    RequestSupplierDTO     as RequestFragranceDTO,
    ResponseSupplierSchema as ResponseFragranceSchema,
    ResponseSupplierDTO    as ResponseFragranceDTO,
    QuerySupplierSchema    as QueryFragranceSchema,
    QuerySupplierDTO       as QueryFragranceDTO,
    ParamSupplierSchema    as ParamFragranceSchema,
    ParamSupplierDTO       as ParamFragranceDTO,
    SUPPLIER_SORT_KEYS     as FRAGRANCE_SORT_KEYS,
} from "../supplier.schema.js";
```

- [x] **Step 3.2: Buat failing tests `src/test/suppliers/fragrance.service.test.ts`**

```ts
import { describe, it, expect, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import * as FragranceService from "../../modules/application/suppliers/fragrance/fragrance.service.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import { ResponseFragranceSchema } from "../../modules/application/suppliers/fragrance/fragrance.schema.js";

describe("FragranceService", () => {
    const actor = "test-actor@flamboyan.com";

    beforeEach(async () => {
        await prisma.supplier.deleteMany();
    });

    // ─── create ───────────────────────────────────────────────────────────────
    describe("create", () => {
        it("creates supplier with is_fragrance:true in DB", async () => {
            const res = await FragranceService.create({
                name: "PT Aroma Sejati",
                source: "LOCAL",
                currency: "IDR",
            }, actor);

            expect(res.name).toBe("PT Aroma Sejati");
            expect(res.code).toMatch(/^SUP-[A-Z0-9]{5}-\d{4}$/);
            expect(ResponseFragranceSchema.safeParse(res).success).toBe(true);

            const raw = await prisma.supplier.findUnique({ where: { slug: res.slug } });
            expect(raw!.is_fragrance).toBe(true);
        });

        it("auto-generates code in SUP-XXXXX-0001 format", async () => {
            const res = await FragranceService.create({ name: "PT Aroma Makmur", source: "LOCAL", currency: "IDR" }, actor);
            expect(res.code).toBe("SUP-PTARO-0001");
        });

        it("throws BadRequestError on duplicate name", async () => {
            await FragranceService.create({ name: "PT Aroma", source: "LOCAL", currency: "IDR" }, actor);
            await expect(
                FragranceService.create({ name: "PT Aroma", source: "LOCAL", currency: "IDR" }, actor),
            ).rejects.toThrow(BadRequestError);
        });

        it("throws BadRequestError on duplicate phone", async () => {
            await FragranceService.create({ name: "PT Frag A", phone: "0811111111", source: "LOCAL", currency: "IDR" }, actor);
            await expect(
                FragranceService.create({ name: "PT Frag B", phone: "0811111111", source: "LOCAL", currency: "IDR" }, actor),
            ).rejects.toThrow("Nomor telepon supplier sudah digunakan");
        });

        it("race: 2 parallel creates same code → 1 success + 1 BadRequestError", async () => {
            const req = { source: "LOCAL" as const, currency: "IDR" as const, code: "FRACE-001" };
            const results = await Promise.allSettled([
                FragranceService.create({ ...req, name: "PT Frag Race A" }, actor),
                FragranceService.create({ ...req, name: "PT Frag Race B" }, actor),
            ]);
            expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
            expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
            const rejected = results.find(r => r.status === "rejected");
            if (rejected && rejected.status === "rejected") {
                expect(rejected.reason).toBeInstanceOf(BadRequestError);
            }
        });
    });

    // ─── list ─────────────────────────────────────────────────────────────────
    describe("list", () => {
        it("only returns is_fragrance:true suppliers", async () => {
            await FragranceService.create({ name: "Frag A", source: "LOCAL", currency: "IDR" }, actor);
            await prisma.supplier.create({
                data: { name: "Non Frag", slug: "non-frag-list", code: "NF-LST-01", source: "LOCAL", currency: "IDR", is_fragrance: false },
            });

            const res = await FragranceService.list({ page: 1, take: 25 });
            expect(res.total).toBe(1);
            expect(res.items[0]!.name).toBe("Frag A");
        });

        it("lists trashed fragrance when trash:true", async () => {
            const f = await FragranceService.create({ name: "Frag Trash", source: "LOCAL", currency: "IDR" }, actor);
            await FragranceService.softDelete(f.slug, actor);

            const active = await FragranceService.list({ trash: false });
            expect(active.total).toBe(0);

            const trashed = await FragranceService.list({ trash: true });
            expect(trashed.total).toBe(1);
        });
    });

    // ─── detail ───────────────────────────────────────────────────────────────
    describe("detail", () => {
        it("returns fragrance supplier detail", async () => {
            const created = await FragranceService.create({ name: "PT Frag Detail", source: "LOCAL", currency: "IDR" }, actor);
            const res = await FragranceService.detail(created.slug);
            expect(res.name).toBe("PT Frag Detail");
            expect(ResponseFragranceSchema.safeParse(res).success).toBe(true);
        });

        it("returns 404 for non-fragrance supplier slug", async () => {
            await prisma.supplier.create({
                data: { name: "Non Frag", slug: "non-frag-dtl", code: "NF-DTL-01", source: "LOCAL", currency: "IDR", is_fragrance: false },
            });
            await expect(FragranceService.detail("non-frag-dtl")).rejects.toThrow(NotFoundError);
        });

        it("returns 404 for soft-deleted fragrance supplier", async () => {
            const created = await FragranceService.create({ name: "PT Frag Deleted", source: "LOCAL", currency: "IDR" }, actor);
            await FragranceService.softDelete(created.slug, actor);
            await expect(FragranceService.detail(created.slug)).rejects.toThrow(NotFoundError);
        });
    });

    // ─── update ───────────────────────────────────────────────────────────────
    describe("update", () => {
        it("slug immutable after update", async () => {
            const created = await FragranceService.create({ name: "PT Frag Up", source: "LOCAL", currency: "IDR" }, actor);
            const updated = await FragranceService.update(created.slug, { name: "PT Frag Updated" }, actor);
            expect(updated.name).toBe("PT Frag Updated");
            expect(updated.slug).toBe(created.slug);
        });

        it("returns 404 for non-fragrance supplier slug", async () => {
            await prisma.supplier.create({
                data: { name: "Non Frag Up", slug: "non-frag-upd", code: "NF-UPD-01", source: "LOCAL", currency: "IDR", is_fragrance: false },
            });
            await expect(
                FragranceService.update("non-frag-upd", { addresses: "Baru" }, actor)
            ).rejects.toThrow(NotFoundError);
        });

        it("throws BadRequestError on duplicate code update", async () => {
            const a = await FragranceService.create({ name: "PT Frag A", source: "LOCAL", currency: "IDR" }, actor);
            await FragranceService.create({ name: "PT Frag B", code: "TAKEN-FRAG", source: "LOCAL", currency: "IDR" }, actor);
            await expect(
                FragranceService.update(a.slug, { code: "TAKEN-FRAG" }, actor)
            ).rejects.toThrow("Code supplier sudah digunakan");
        });
    });

    // ─── softDelete & restore ─────────────────────────────────────────────────
    describe("softDelete & restore", () => {
        it("soft deletes and restores a fragrance supplier", async () => {
            const created = await FragranceService.create({ name: "PT Frag Lifecycle", source: "LOCAL", currency: "IDR" }, actor);
            const del = await FragranceService.softDelete(created.slug, actor);
            expect(del.deleted).toBe(true);
            const res = await FragranceService.restore(created.slug, actor);
            expect(res.restored).toBe(true);
        });

        it("throws BadRequestError on double soft-delete", async () => {
            const created = await FragranceService.create({ name: "PT Frag Double", source: "LOCAL", currency: "IDR" }, actor);
            await FragranceService.softDelete(created.slug, actor);
            await expect(FragranceService.softDelete(created.slug, actor)).rejects.toThrow(BadRequestError);
        });

        it("returns 404 softDelete for non-fragrance slug", async () => {
            await prisma.supplier.create({
                data: { name: "Non Frag Del", slug: "non-frag-del", code: "NF-DEL-01", source: "LOCAL", currency: "IDR", is_fragrance: false },
            });
            await expect(FragranceService.softDelete("non-frag-del", actor)).rejects.toThrow(NotFoundError);
        });

        it("returns 404 restore for non-fragrance slug", async () => {
            await prisma.supplier.create({
                data: { name: "Non Frag Rst", slug: "non-frag-rst", code: "NF-RST-01", source: "LOCAL", currency: "IDR", is_fragrance: false, deleted_at: new Date() },
            });
            await expect(FragranceService.restore("non-frag-rst", actor)).rejects.toThrow(NotFoundError);
        });
    });

    // ─── cleanTrash ───────────────────────────────────────────────────────────
    describe("cleanTrash", () => {
        it("only deletes is_fragrance:true trash, preserves non-fragrance trash", async () => {
            const f = await FragranceService.create({ name: "Frag Trash Clean", source: "LOCAL", currency: "IDR" }, actor);
            await FragranceService.softDelete(f.slug, actor);
            await prisma.supplier.create({
                data: { name: "Non Frag Trash", slug: "non-frag-trash-c", code: "NF-TRC-01", source: "LOCAL", currency: "IDR", is_fragrance: false, deleted_at: new Date() },
            });

            const res = await FragranceService.cleanTrash(actor);
            expect(res.deleted).toBe(1);

            const nonFragStillExists = await prisma.supplier.findUnique({ where: { slug: "non-frag-trash-c" } });
            expect(nonFragStillExists).not.toBeNull();
        });
    });
});
```

- [x] **Step 3.3: Jalankan tests — verifikasi failing**

```bash
bun test src/test/suppliers/fragrance.service.test.ts
```

Expected: FAIL — `fragrance.service.ts` belum ada.

- [x] **Step 3.4: Buat `src/modules/application/suppliers/fragrance/fragrance.service.ts`**

```ts
import prisma from "../../../../config/prisma.js";
import { Prisma, type Supplier } from "@prisma/client";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    RequestFragranceDTO,
    ResponseFragranceDTO,
    QueryFragranceDTO,
} from "./fragrance.schema.js";

// ── Private helpers ──────────────────────────────────────────────────────────

const isUniqueConflict = (err: Prisma.PrismaClientKnownRequestError, field: string): boolean => {
    const target = err.meta?.target;
    if (
        (Array.isArray(target) && target.includes(field)) ||
        (typeof target === "string" && target.includes(field))
    ) {
        return true;
    }
    if (typeof err.message === "string") {
        return (
            err.message.includes(`(\`${field}\`)`) ||
            err.message.includes(`(${field})`) ||
            err.message.includes(`_${field}_key`)
        );
    }
    return false;
};

// Duplicated from supplier.service.ts — S1 compliance (no cross-service import).
// If code format changes in supplier.service.ts, update here too.
export const buildCode = async (
    name: string,
    client: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<string> => {
    const prefix = name
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 5)
        .padEnd(5, "X")
        .toUpperCase();
    const existing = await client.supplier.findMany({
        where:  { code: { startsWith: `SUP-${prefix}-` } },
        select: { code: true },
    });
    const maxSeq = existing.reduce((max, s) => {
        const seq = parseInt(s.code.slice(-4), 10);
        return isNaN(seq) ? max : Math.max(max, seq);
    }, 0);
    return `SUP-${prefix}-${String(maxSeq + 1).padStart(4, "0")}`;
};

const mapResponse = (row: Supplier): ResponseFragranceDTO => ({
    code:       row.code,
    name:       row.name,
    slug:       row.slug,
    addresses:  row.addresses,
    country:    row.country,
    phone:      row.phone,
    source:     row.source,
    currency:   row.currency,
    updated_by: row.updated_by,
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
});

// ── Exported service functions ───────────────────────────────────────────────

export const list = async (
    query: QueryFragranceDTO,
): Promise<PaginatedResponse<ResponseFragranceDTO, QueryFragranceDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const where: Prisma.SupplierWhereInput = {
        is_fragrance: true,
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && {
            OR: [
                { code:    { contains: query.search, mode: "insensitive" } },
                { name:    { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone:   { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const sortBy    = query.sortBy    ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput = { [sortBy]: sortOrder };

    const [items, total] = await Promise.all([
        prisma.supplier.findMany({ where, skip, take, orderBy }),
        prisma.supplier.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseFragranceDTO> => {
    const row = await prisma.supplier.findUnique({ where: { slug } });
    // Guard polarity: !row.is_fragrance → 404 (opposite of main supplier service)
    if (!row || row.deleted_at !== null || !row.is_fragrance)
        throw new NotFoundError("Supplier tidak ditemukan");
    return mapResponse(row);
};

export const create = async (
    data: RequestFragranceDTO,
    actorEmail: string,
): Promise<ResponseFragranceDTO> => {
    const slug = normalizeSlug(data.name);
    const code = data.code?.toUpperCase() ?? await buildCode(data.name);

    try {
        const row = await prisma.supplier.create({
            data: { ...data, code, slug, is_fragrance: true, updated_by: actorEmail },
        });
        return mapResponse(row);
    } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            if (isUniqueConflict(err, "code"))
                throw new BadRequestError(
                    data.code ? "Code supplier sudah digunakan" : "Gagal generate code unik, coba lagi",
                );
            if (isUniqueConflict(err, "phone"))
                throw new BadRequestError("Nomor telepon supplier sudah digunakan");
            throw new BadRequestError("Nama supplier sudah digunakan");
        }
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestFragranceDTO>,
    actorEmail: string,
): Promise<ResponseFragranceDTO> => {
    const existing = await prisma.supplier.findUnique({
        where: { slug },
        select: { is_fragrance: true, deleted_at: true },
    });
    // Guard polarity: !existing.is_fragrance → 404 (opposite of main supplier service)
    if (!existing || existing.deleted_at !== null || !existing.is_fragrance)
        throw new NotFoundError("Supplier tidak ditemukan");

    const { code: rawCode, ...restData } = data;
    const normalizedCode = rawCode?.toUpperCase();

    try {
        const row = await prisma.supplier.update({
            where: { slug },
            data:  {
                ...restData,
                ...(normalizedCode !== undefined && { code: normalizedCode }),
                // slug TIDAK pernah diubah — immutable after create
                updated_by: actorEmail,
            },
        });
        return mapResponse(row);
    } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError) {
            if (err.code === "P2025") throw new NotFoundError("Supplier tidak ditemukan");
            if (err.code === "P2002") {
                if (isUniqueConflict(err, "code"))  throw new BadRequestError("Code supplier sudah digunakan");
                if (isUniqueConflict(err, "phone")) throw new BadRequestError("Nomor telepon supplier sudah digunakan");
                throw new BadRequestError("Nama supplier sudah digunakan");
            }
        }
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: boolean }> => {
    const existing = await prisma.supplier.findUnique({ where: { slug } });
    if (!existing || !existing.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
    if (existing.deleted_at !== null) throw new BadRequestError("Supplier sudah ada di trash");

    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: null, is_fragrance: true },
        data:  { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0) throw new BadRequestError("Supplier sudah ada di trash");
    return { deleted: true };
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<{ restored: boolean }> => {
    const existing = await prisma.supplier.findUnique({ where: { slug } });
    if (!existing || !existing.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
    if (existing.deleted_at === null) throw new BadRequestError("Supplier tidak ada di trash");

    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: { not: null }, is_fragrance: true },
        data:  { deleted_at: null, updated_by: actorEmail },
    });
    if (result.count === 0) throw new BadRequestError("Supplier tidak ada di trash");
    return { restored: true };
};

export const cleanTrash = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const result = await prisma.supplier.deleteMany({
        where: { deleted_at: { not: null }, is_fragrance: true },
    });
    return { deleted: result.count };
};
```

- [x] **Step 3.5: Jalankan fragrance service tests — verifikasi pass**

```bash
bun test src/test/suppliers/fragrance.service.test.ts
```

Expected: all tests PASS.

- [x] **Step 3.6: Jalankan semua supplier tests untuk verifikasi tidak ada regresi**

```bash
bun test src/test/suppliers/
```

Expected: all tests PASS.

- [x] **Step 3.7: Verifikasi tsc**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [x] **Step 3.8: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/fragrance.schema.ts \
            src/modules/application/suppliers/fragrance/fragrance.service.ts \
            src/test/suppliers/fragrance.service.test.ts
rtk git commit -m "feat(supplier-fragrance): add fragrance sub-module schema + service"
```

---

## Task 4: Fragrance HTTP Layer + Integration Tests + Cross-Contamination Gate

**Files:**
- Create: `src/modules/application/suppliers/fragrance/fragrance.controller.ts`
- Create: `src/modules/application/suppliers/fragrance/fragrance.route.ts`
- Modify: `src/modules/application/suppliers/supplier.route.ts`
- Create: `src/test/suppliers/fragrance.routes.test.ts`
- Modify: `src/test/suppliers/supplier.routes.test.ts`

**Interfaces:**
- Consumes: `FragranceService.*` dari Task 3, `RequestFragranceSchema`, `QueryFragranceSchema`, `ParamFragranceSchema` dari Task 3
- Produces: HTTP endpoints `/api/app/suppliers/fragrance/*` dengan RBAC `supplier:fragrance:*`

---

- [x] **Step 4.1: Buat `src/modules/application/suppliers/fragrance/fragrance.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as fragranceService from "./fragrance.service.js";
import type {
    RequestFragranceDTO,
    QueryFragranceDTO,
    ParamFragranceDTO,
} from "./fragrance.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFragranceDTO>(c, "query");
    const data  = await fragranceService.list(query);
    return sendSuccess(c, data, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFragranceDTO>(c, "param");
    const data     = await fragranceService.detail(slug);
    return sendSuccess(c, data, 200);
};

export const createHandler = async (c: Context) => {
    const body       = getValidated<RequestFragranceDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Fragrance supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamFragranceDTO>(c, "param");
    const body       = getValidated<Partial<RequestFragranceDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Fragrance supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamFragranceDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft deleted fragrance supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamFragranceDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restored fragrance supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanTrashHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.cleanTrash(actorEmail);
    await logActivity(c, "CLEAN", `Cleaned ${data.deleted} trashed fragrance suppliers`);
    return sendSuccess(c, data, 200);
};
```

- [x] **Step 4.2: Buat `src/modules/application/suppliers/fragrance/fragrance.route.ts`**

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestFragranceSchema,
    QueryFragranceSchema,
    ParamFragranceSchema,
} from "./fragrance.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanTrashHandler,
} from "./fragrance.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const fragranceRoute = new Hono<{ Variables: { user: RequestUser } }>();

fragranceRoute.get("/",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceSchema),
    listHandler,
);

fragranceRoute.post("/",
    requirePerm("supplier:fragrance:create"),
    validate("json", RequestFragranceSchema),
    createHandler,
);

// Static route HARUS sebelum dynamic /:slug — Hono top-down match
fragranceRoute.delete("/trash/clean",
    requirePerm("supplier:fragrance:delete"),
    cleanTrashHandler,
);

fragranceRoute.get("/:slug",
    requirePerm("supplier:fragrance:read"),
    validate("param", ParamFragranceSchema),
    detailHandler,
);

fragranceRoute.put("/:slug",
    requirePerm("supplier:fragrance:update"),
    validate("param", ParamFragranceSchema),
    validate("json", RequestFragranceSchema.partial()),
    updateHandler,
);

fragranceRoute.delete("/:slug",
    requirePerm("supplier:fragrance:delete"),
    validate("param", ParamFragranceSchema),
    softDeleteHandler,
);

fragranceRoute.post("/:slug/restore",
    requirePerm("supplier:fragrance:restore"),
    validate("param", ParamFragranceSchema),
    restoreHandler,
);

export default fragranceRoute;
```

- [x] **Step 4.3: Mount fragranceRoute di `supplier.route.ts`**

Tambah import di atas file `supplier.route.ts`:

```ts
import fragranceRoute from "./fragrance/fragrance.route.js";
```

Tambah mount SEBELUM baris `supplierRoute.get("/", ...)` (sebelum semua route lain):

```ts
// Fragrance sub-module — mount sebelum dynamic /:slug routes
supplierRoute.route("/fragrance", fragranceRoute);
```

File `supplier.route.ts` setelah modifikasi:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestSupplierSchema,
    QuerySupplierSchema,
    ParamSupplierSchema,
} from "./supplier.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanTrashHandler,
} from "./supplier.controller.js";
import fragranceRoute from "./fragrance/fragrance.route.js";
import type { RequestUser } from "../../../types/index.js";

const supplierRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Fragrance sub-module — mount sebelum dynamic /:slug routes
supplierRoute.route("/fragrance", fragranceRoute);

supplierRoute.get(
    "/",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema),
    listHandler,
);

supplierRoute.post(
    "/",
    requirePerm("supplier:create"),
    validate("json", RequestSupplierSchema),
    createHandler,
);

// Static routes MUST be registered before dynamic /:slug
supplierRoute.delete(
    "/trash/clean",
    requirePerm("supplier:delete"),
    cleanTrashHandler,
);

// Dynamic /:slug routes
supplierRoute.get(
    "/:slug",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierSchema),
    detailHandler,
);

supplierRoute.put(
    "/:slug",
    requirePerm("supplier:update"),
    validate("param", ParamSupplierSchema),
    validate("json", RequestSupplierSchema.partial()),
    updateHandler,
);

supplierRoute.delete(
    "/:slug",
    requirePerm("supplier:delete"),
    validate("param", ParamSupplierSchema),
    softDeleteHandler,
);

supplierRoute.post(
    "/:slug/restore",
    requirePerm("supplier:restore"),
    validate("param", ParamSupplierSchema),
    restoreHandler,
);

export default supplierRoute;
```

- [x] **Step 4.4: Verifikasi tsc**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [x] **Step 4.5: Buat `src/test/suppliers/fragrance.routes.test.ts`**

```ts
import { describe, it, expect, beforeAll, beforeEach } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });
});

beforeEach(async () => {
    await prisma.supplier.deleteMany();
});

describe("Fragrance Supplier Routes (/api/app/suppliers/fragrance)", () => {
    const baseFragrance = {
        name: "PT Aroma Route Test",
        addresses: "Jl. Wewangian No 1",
        country: "Indonesia",
        phone: "0812345678",
        source: "LOCAL",
        currency: "IDR",
    };

    describe("Authentication & Authorization", () => {
        it("returns 401 when unauthenticated", async () => {
            const res = await app.request("/api/app/suppliers/fragrance");
            expect(res.status).toBe(401);
        });

        it("returns 403 without supplier:fragrance:read", async () => {
            const res = await app.request("/api/app/suppliers/fragrance", { headers: auth(noPermToken) });
            expect(res.status).toBe(403);
        });

        it("returns 403 on POST without supplier:fragrance:create", async () => {
            const res = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(noPermToken),
                body: JSON.stringify(baseFragrance),
            });
            expect(res.status).toBe(403);
        });
    });

    describe("CRUD Flow", () => {
        it("creates (201), lists (200), details (200), updates (200) — slug immutable", async () => {
            const createRes = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseFragrance),
            });
            expect(createRes.status).toBe(201);
            const { data: created } = (await createRes.json()) as { data: { slug: string; name: string; code: string } };
            expect(created.code).toMatch(/^SUP-[A-Z0-9]{5}-\d{4}$/);

            const listRes = await app.request("/api/app/suppliers/fragrance", { headers: auth(superToken) });
            expect(listRes.status).toBe(200);
            const { data: listed } = (await listRes.json()) as { data: { total: number; items: unknown[] } };
            expect(listed.total).toBe(1);

            const detailRes = await app.request(`/api/app/suppliers/fragrance/${created.slug}`, { headers: auth(superToken) });
            expect(detailRes.status).toBe(200);

            const updateRes = await app.request(`/api/app/suppliers/fragrance/${created.slug}`, {
                method: "PUT",
                headers: json(superToken),
                body: JSON.stringify({ name: "PT Aroma Updated" }),
            });
            expect(updateRes.status).toBe(200);
            const { data: updated } = (await updateRes.json()) as { data: { name: string; slug: string } };
            expect(updated.name).toBe("PT Aroma Updated");
            expect(updated.slug).toBe(created.slug); // slug immutable
        });

        it("returns 400 on duplicate name", async () => {
            await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseFragrance),
            });
            const res2 = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseFragrance, phone: "0899999999" }),
            });
            expect(res2.status).toBe(400);
        });

        it("returns 422 on invalid body (missing name)", async () => {
            const res = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ source: "LOCAL", currency: "IDR" }),
            });
            expect(res.status).toBe(422);
        });
    });

    describe("Soft Delete & Restore", () => {
        it("soft deletes (200) → detail 404 → restore (200) → detail 200", async () => {
            const createRes = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseFragrance, name: "PT Frag Lifecycle", phone: "0877777777" }),
            });
            const { data } = (await createRes.json()) as { data: { slug: string } };

            const delRes = await app.request(`/api/app/suppliers/fragrance/${data.slug}`, {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(delRes.status).toBe(200);

            const detailRes = await app.request(`/api/app/suppliers/fragrance/${data.slug}`, { headers: auth(superToken) });
            expect(detailRes.status).toBe(404);

            const restRes = await app.request(`/api/app/suppliers/fragrance/${data.slug}/restore`, {
                method: "POST",
                headers: auth(superToken),
            });
            expect(restRes.status).toBe(200);

            const detailAfterRestore = await app.request(`/api/app/suppliers/fragrance/${data.slug}`, { headers: auth(superToken) });
            expect(detailAfterRestore.status).toBe(200);
        });
    });

    describe("Trash Clean", () => {
        it("DELETE /trash/clean returns 200 and deleted count", async () => {
            const createRes = await app.request("/api/app/suppliers/fragrance", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseFragrance, name: "Frag Trash Target", phone: "0866666666" }),
            });
            const { data } = (await createRes.json()) as { data: { slug: string } };
            await app.request(`/api/app/suppliers/fragrance/${data.slug}`, {
                method: "DELETE",
                headers: auth(superToken),
            });

            const cleanRes = await app.request("/api/app/suppliers/fragrance/trash/clean", {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(cleanRes.status).toBe(200);
            const { data: cleanData } = (await cleanRes.json()) as { data: { deleted: number } };
            expect(cleanData.deleted).toBeGreaterThanOrEqual(1);
        });
    });

    describe("Race condition", () => {
        it("2 concurrent POSTs same code → statuses [201, 400]", async () => {
            const [r1, r2] = await Promise.all([
                app.request("/api/app/suppliers/fragrance", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({ name: "PT Frag Race A", source: "LOCAL", currency: "IDR", code: "FRACE-001" }),
                }),
                app.request("/api/app/suppliers/fragrance", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({ name: "PT Frag Race B", source: "LOCAL", currency: "IDR", code: "FRACE-001" }),
                }),
            ]);
            const statuses = [r1!.status, r2!.status].sort((a, b) => a - b);
            expect(statuses).toEqual([201, 400]);
        });
    });
});
```

- [x] **Step 4.6: Tambah cross-contamination tests ke `supplier.routes.test.ts`**

Tambah describe block baru di akhir file, sebelum penutup `});` terluar:

```ts
describe("RBAC Isolation — cross-contamination gate", () => {
    it("GET /api/app/suppliers does NOT return fragrance suppliers", async () => {
        await app.request("/api/app/suppliers", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({ name: "PT Non Frag Isolation", source: "LOCAL", currency: "IDR", phone: "0811100001" }),
        });
        await prisma.supplier.create({
            data: {
                name: "PT Frag Leak Test",
                slug: "frag-leak-test",
                code: "FLT-001",
                source: "LOCAL",
                currency: "IDR",
                is_fragrance: true,
            },
        });

        const res = await app.request("/api/app/suppliers", { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const { data } = (await res.json()) as { data: { items: Array<{ name: string }>; total: number } };
        expect(data.total).toBe(1);
        expect(data.items.every(i => i.name !== "PT Frag Leak Test")).toBe(true);
    });

    it("GET /api/app/suppliers/:slug for fragrance slug returns 404", async () => {
        await prisma.supplier.create({
            data: {
                name: "PT Frag Guard",
                slug: "frag-guard-slug",
                code: "FGS-001",
                source: "LOCAL",
                currency: "IDR",
                is_fragrance: true,
            },
        });
        const res = await app.request("/api/app/suppliers/frag-guard-slug", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });

    it("GET /api/app/suppliers/fragrance/:slug for non-fragrance slug returns 404", async () => {
        await app.request("/api/app/suppliers", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({ name: "PT Non Frag Guard", source: "LOCAL", currency: "IDR", phone: "0812200002" }),
        });
        const res = await app.request("/api/app/suppliers/fragrance/pt-non-frag-guard", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });
});
```

- [x] **Step 4.7: Jalankan fragrance route tests**

```bash
bun test src/test/suppliers/fragrance.routes.test.ts
```

Expected: all tests PASS.

- [x] **Step 4.8: Jalankan supplier route tests (termasuk cross-contamination)**

```bash
bun test src/test/suppliers/supplier.routes.test.ts
```

Expected: all tests PASS, termasuk 3 cross-contamination tests.

- [x] **Step 4.9: Jalankan full test suite suppliers**

```bash
bun test src/test/suppliers/
```

Expected: all tests PASS.

- [x] **Step 4.10: Final tsc check**

```bash
rtk tsc --noEmit
```

Expected: no errors.

- [x] **Step 4.11: Commit**

```bash
rtk git add src/modules/application/suppliers/fragrance/fragrance.controller.ts \
            src/modules/application/suppliers/fragrance/fragrance.route.ts \
            src/modules/application/suppliers/supplier.route.ts \
            src/test/suppliers/fragrance.routes.test.ts \
            src/test/suppliers/supplier.routes.test.ts
rtk git commit -m "feat(supplier-fragrance): add HTTP layer + integration + cross-contamination tests"
```

---

## Pre-Merge Final Checklist

Sebelum buka PR ke `dev`:

- [x] Guard polarity verified: main `row.is_fragrance` → 404; fragrance `!row.is_fragrance` → 404
- [x] `try/catch` ada di `update` kedua service (tidak dihapus)
- [x] `fragranceRoute` di-mount sebelum `/:slug` routes di `supplier.route.ts`
- [x] `/trash/clean` sebelum `/:slug` di `fragrance.route.ts`
- [x] Cross-contamination tests hijau (3 tests di `supplier.routes.test.ts`)
- [x] `buildCode` identik di kedua service
- [x] `rtk tsc --noEmit` green
- [x] `bun test` green (semua suite)
- [ ] Invoke `superpowers:finishing-a-development-branch` untuk PR
