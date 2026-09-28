import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as SupplierService from "../../modules/application/suppliers/supplier.service.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import { ResponseSupplierSchema } from "../../modules/application/suppliers/supplier.schema.js";
import {
    SUPPLIER_EXPORT_MAX_ROWS,
    SupplierImportRowSchema,
} from "../../modules/application/suppliers/import/import.schema.js";

describe("SupplierService", () => {
    const actor = "test-actor@flamboyan.com";

    beforeEach(async () => {
        await prisma.supplier.deleteMany();
    });

    // ─── create ───────────────────────────────────────────────────────────────
    describe("create", () => {
        it("should create supplier and response includes code", async () => {
            const res = await SupplierService.create({
                name: "PT Mitra Sejahtera",
                addresses: "Jl. Sudirman No 10",
                country: "Indonesia",
                phone: "08123456789",
                source: "LOCAL",
                currency: "IDR",
            }, actor);

            expect(res.name).toBe("PT Mitra Sejahtera");
            expect(res.slug).toBe("pt-mitra-sejahtera");
            expect(res.updated_by).toBe(actor);
            expect(res.code).toBeDefined();
            expect(ResponseSupplierSchema.safeParse(res).success).toBe(true);
        });

        it("auto-generates code in SUP-XXXXX-0001 format when code not provided", async () => {
            const res = await SupplierService.create({
                name: "PT Sumber Makmur",
                source: "LOCAL",
                currency: "IDR",
            }, actor);

            expect(res.code).toMatch(/^SUP-[A-Z0-9]{5}-\d{4}$/);
            expect(res.code).toBe("SUP-PTSUM-0001");
        });

        it("uses provided code (uppercase) when given", async () => {
            const res = await SupplierService.create({
                name: "PT Alpha",
                source: "LOCAL",
                currency: "IDR",
                code: "custom-abc",
            }, actor);

            expect(res.code).toBe("CUSTOM-ABC");
        });

        it("auto-generates sequential code for same prefix", async () => {
            const a = await SupplierService.create({ name: "PT Sumber Makmur", source: "LOCAL", currency: "IDR" }, actor);
            const b = await SupplierService.create({ name: "PT Sumber Barokah", source: "LOCAL", currency: "IDR" }, actor);

            expect(a.code).toBe("SUP-PTSUM-0001");
            expect(b.code).toBe("SUP-PTSUM-0002");
        });

        it("pads prefix with X for short names", async () => {
            const res = await SupplierService.create({ name: "CV A", source: "LOCAL", currency: "IDR" }, actor);
            expect(res.code).toBe("SUP-CVAXX-0001");
        });

        it("strips special chars from name for prefix", async () => {
            const res = await SupplierService.create({ name: "PT. Maju & Jaya", source: "LOCAL", currency: "IDR" }, actor);
            expect(res.code).toBe("SUP-PTMAJ-0001");
        });

        it("throws BadRequestError on duplicate name", async () => {
            await SupplierService.create({ name: "PT Mitra", source: "LOCAL", currency: "IDR" }, actor);
            await expect(
                SupplierService.create({ name: "PT Mitra", source: "LOCAL", currency: "IDR" }, actor),
            ).rejects.toThrow(BadRequestError);
            await expect(
                SupplierService.create({ name: "PT Mitra", source: "LOCAL", currency: "IDR" }, actor),
            ).rejects.toThrow("Nama supplier sudah digunakan");
        });

        it("throws BadRequestError on duplicate phone", async () => {
            await SupplierService.create({ name: "PT Alpha", phone: "0811111111", source: "LOCAL", currency: "IDR" }, actor);
            await expect(
                SupplierService.create({ name: "PT Beta", phone: "0811111111", source: "LOCAL", currency: "IDR" }, actor),
            ).rejects.toThrow("Nomor telepon supplier sudah digunakan");
        });

        it("throws BadRequestError on duplicate code (user-provided)", async () => {
            await SupplierService.create({ name: "PT Alpha", code: "DUPCODE", source: "LOCAL", currency: "IDR" }, actor);
            await expect(
                SupplierService.create({ name: "PT Beta", code: "DUPCODE", source: "LOCAL", currency: "IDR" }, actor),
            ).rejects.toThrow("Code supplier sudah digunakan");
        });
    });

    // ─── list ─────────────────────────────────────────────────────────────────
    describe("list", () => {
        it("lists active suppliers paginated with code in response", async () => {
            await SupplierService.create({ name: "Sup A", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "Sup B", source: "LOCAL", currency: "IDR" }, actor);

            const res = await SupplierService.list({ page: 1, take: 10 });
            expect(res.items).toHaveLength(2);
            expect(res.total).toBe(2);
            expect(res.items[0]!.code).toBeDefined();
        });

        it("searches by code", async () => {
            const created = await SupplierService.create({ name: "PT Sumber", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "CV Berbeda", source: "LOCAL", currency: "IDR" }, actor);

            const res = await SupplierService.list({ search: created.code });
            expect(res.items).toHaveLength(1);
            expect(res.items[0]!.code).toBe(created.code);
        });

        it("searches by name (regression)", async () => {
            await SupplierService.create({ name: "Kain Tekstil Abadi", country: "Indonesia", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "Impor Mesin China", country: "China", source: "IMPORT", currency: "USD" }, actor);

            const res = await SupplierService.list({ search: "Tekstil" });
            expect(res.items).toHaveLength(1);
            expect(res.items[0]!.name).toBe("Kain Tekstil Abadi");
        });

        it("filters by source before pagination and keeps general Supplier family only", async () => {
            await SupplierService.create({ name: "Source Scope Local A", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "Source Scope Local B", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "Source Scope Local C", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "Source Scope Import A", source: "IMPORT", currency: "USD" }, actor);
            await SupplierService.create({ name: "Source Scope Import B", source: "IMPORT", currency: "USD" }, actor);
            const deletedImport = await SupplierService.create({ name: "Source Scope Import Deleted", source: "IMPORT", currency: "USD" }, actor);
            await SupplierService.softDelete(deletedImport.slug, actor);
            await prisma.supplier.create({
                data: {
                    code: "SUP-FRAG-0001",
                    slug: "fragrance-source-import",
                    name: "Source Scope Fragrance Import",
                    source: "IMPORT",
                    currency: "USD",
                    is_fragrance: true,
                    updated_by: actor,
                },
            });

            const first = await SupplierService.list({ search: "Source Scope", source: "IMPORT", page: 1, take: 1, sortBy: "name", sortOrder: "asc" });
            const second = await SupplierService.list({ search: "Source Scope", source: "IMPORT", page: 2, take: 1, sortBy: "name", sortOrder: "asc" });
            const allGeneral = await SupplierService.list({ search: "Source Scope", page: 1, take: 10 });

            expect(first.total).toBe(2);
            expect(second.total).toBe(2);
            expect(first.items).toHaveLength(1);
            expect(second.items).toHaveLength(1);
            expect(first.items[0]?.source).toBe("IMPORT");
            expect(second.items[0]?.source).toBe("IMPORT");
            expect(first.items[0]?.slug).not.toBe(second.items[0]?.slug);
            expect(allGeneral.total).toBe(5);
            expect(allGeneral.items.some((supplier) => supplier.slug === "fragrance-source-import")).toBe(false);
            expect(allGeneral.items.some((supplier) => supplier.slug === deletedImport.slug)).toBe(false);
            expect(allGeneral.items.map((supplier) => supplier.source).sort()).toEqual([
                "IMPORT", "IMPORT", "LOCAL", "LOCAL", "LOCAL",
            ]);
        });

        it("omitted source keeps both active general sources", async () => {
            await SupplierService.create({ name: "General Local", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "General Import", source: "IMPORT", currency: "USD" }, actor);

            const result = await SupplierService.list({ page: 1, take: 10 });

            expect(result.total).toBe(2);
            expect(result.items.map((supplier) => supplier.source).sort()).toEqual(["IMPORT", "LOCAL"]);
        });

        it("lists trashed suppliers when trash=true", async () => {
            await SupplierService.create({ name: "Sup Active", source: "LOCAL", currency: "IDR" }, actor);
            const b = await SupplierService.create({ name: "Sup Trashed", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.softDelete(b.slug, actor);

            const active = await SupplierService.list({ trash: false });
            expect(active.items).toHaveLength(1);
            expect(active.items[0]!.name).toBe("Sup Active");

            const trashed = await SupplierService.list({ trash: true });
            expect(trashed.items).toHaveLength(1);
            expect(trashed.items[0]!.name).toBe("Sup Trashed");
        });
    });

    // ─── detail ───────────────────────────────────────────────────────────────
    describe("detail", () => {
        it("returns supplier with code field", async () => {
            const created = await SupplierService.create({ name: "PT Detail", source: "LOCAL", currency: "IDR" }, actor);
            const res = await SupplierService.detail(created.slug);
            expect(res.slug).toBe("pt-detail");
            expect(res.code).toBeDefined();
            expect(ResponseSupplierSchema.safeParse(res).success).toBe(true);
        });

        it("throws NotFoundError for unknown or soft-deleted slug", async () => {
            await expect(SupplierService.detail("unknown-slug")).rejects.toThrow(NotFoundError);

            const created = await SupplierService.create({ name: "PT To Delete", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.softDelete(created.slug, actor);
            await expect(SupplierService.detail(created.slug)).rejects.toThrow(NotFoundError);
        });
    });

    // ─── update ───────────────────────────────────────────────────────────────
    describe("update", () => {
        it("slug DOES NOT change when name is updated (immutable fix)", async () => {
            const created = await SupplierService.create({ name: "PT Lama", source: "LOCAL", currency: "IDR" }, actor);
            const originalSlug = created.slug;

            const updated = await SupplierService.update(created.slug, { name: "PT Baru Updated", addresses: "Alamat Baru" }, actor);

            expect(updated.name).toBe("PT Baru Updated");
            expect(updated.slug).toBe(originalSlug); // IMMUTABLE — must not change
            expect(updated.addresses).toBe("Alamat Baru");
        });

        it("updates code when provided (uppercase normalized)", async () => {
            const created = await SupplierService.create({ name: "PT Code Test", source: "LOCAL", currency: "IDR" }, actor);
            const updated = await SupplierService.update(created.slug, { code: "new-code" }, actor);
            expect(updated.code).toBe("NEW-CODE");
        });

        it("does not touch code when code absent from payload", async () => {
            const created = await SupplierService.create({ name: "PT No Code Change", source: "LOCAL", currency: "IDR" }, actor);
            const originalCode = created.code;

            const updated = await SupplierService.update(created.slug, { addresses: "Baru" }, actor);
            expect(updated.code).toBe(originalCode);
        });

        it("throws BadRequestError on duplicate code", async () => {
            const a = await SupplierService.create({ name: "PT A", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.create({ name: "PT B", code: "TAKEN-CODE", source: "LOCAL", currency: "IDR" }, actor);

            await expect(
                SupplierService.update(a.slug, { code: "TAKEN-CODE" }, actor),
            ).rejects.toThrow("Code supplier sudah digunakan");
        });

        it("throws NotFoundError on unknown slug", async () => {
            await expect(
                SupplierService.update("unknown-slug", { addresses: "Baru" }, actor),
            ).rejects.toThrow(NotFoundError);
        });
    });

    // ─── softDelete & restore ─────────────────────────────────────────────────
    describe("softDelete & restore", () => {
        it("soft deletes and restores a supplier", async () => {
            const created = await SupplierService.create({ name: "PT Lifecycle", source: "LOCAL", currency: "IDR" }, actor);

            const del = await SupplierService.softDelete(created.slug, actor);
            expect(del.deleted).toBe(true);

            const res = await SupplierService.restore(created.slug, actor);
            expect(res.restored).toBe(true);
        });

        it("throws BadRequestError on double soft-delete", async () => {
            const created = await SupplierService.create({ name: "PT Double", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.softDelete(created.slug, actor);
            await expect(SupplierService.softDelete(created.slug, actor)).rejects.toThrow(BadRequestError);
        });
    });

    // ─── cleanTrash ───────────────────────────────────────────────────────────
    describe("cleanTrash", () => {
        it("should permanently delete trashed suppliers", async () => {
            const s1 = await SupplierService.create({ name: "Trash 1", source: "LOCAL", currency: "IDR" }, actor);
            await SupplierService.softDelete(s1.slug, actor);

            const cleanRes = await SupplierService.cleanTrash(actor);
            expect(cleanRes.deleted).toBe(1);

            const cleanEmpty = await SupplierService.cleanTrash(actor);
            expect(cleanEmpty.deleted).toBe(0);
        });
    });

    // ─── race condition ───────────────────────────────────────────────────────
    describe("race condition", () => {
        it("should handle parallel create requests cleanly with 1 success and 1 error 400", async () => {
            const req = {
                name: "PT Race Condition",
                addresses: "Jl. Balapan No 1",
                source: "LOCAL" as const,
                currency: "IDR" as const,
            };

            const results = await Promise.allSettled([
                SupplierService.create(req, actor),
                SupplierService.create(req, actor),
            ]);

            const fulfilled = results.filter((r) => r.status === "fulfilled");
            const rejected = results.filter((r) => r.status === "rejected");

            expect(fulfilled).toHaveLength(1);
            expect(rejected).toHaveLength(1);
            if (rejected[0] && rejected[0].status === "rejected") {
                expect(rejected[0].reason).toBeInstanceOf(BadRequestError);
            }
        });
    });

    // ─── is_fragrance isolation guard (real-world usecases) ───────────────────
    describe("is_fragrance isolation guard", () => {
        it("list excludes fragrance suppliers (e.g. Firmenich & Givaudan) from general supplier list", async () => {
            await SupplierService.create({
                name: "PT Kemasan Jaya Makmur",
                phone: "081122334455",
                source: "LOCAL",
                currency: "IDR",
            }, actor);

            await prisma.supplier.create({
                data: {
                    name: "PT Firmenich Aromatics Indonesia",
                    slug: "pt-firmenich-aromatics-indonesia",
                    code: "SUP-FIRME-0001",
                    phone: "02188997766",
                    source: "IMPORT",
                    currency: "USD",
                    is_fragrance: true,
                },
            });

            const res = await SupplierService.list({ page: 1, take: 25 });
            expect(res.total).toBe(1);
            expect(res.items[0]!.name).toBe("PT Kemasan Jaya Makmur");
        });

        it("detail returns 404 when querying a fragrance supplier slug via main supplier service", async () => {
            await prisma.supplier.create({
                data: {
                    name: "PT Givaudan Fragrance Indonesia",
                    slug: "pt-givaudan-fragrance-indonesia",
                    code: "SUP-GIVAU-0001",
                    phone: "02155667788",
                    source: "IMPORT",
                    currency: "EUR",
                    is_fragrance: true,
                },
            });
            await expect(SupplierService.detail("pt-givaudan-fragrance-indonesia")).rejects.toThrow(NotFoundError);
        });

        it("create via main supplier service explicitly locks is_fragrance to false in database", async () => {
            const res = await SupplierService.create({
                name: "PT Botol Kaca Nusantara",
                addresses: "Kawasan Industri Cikarang",
                phone: "081299887766",
                source: "LOCAL",
                currency: "IDR",
            }, actor);
            const raw = await prisma.supplier.findUnique({ where: { slug: res.slug } });
            expect(raw!.is_fragrance).toBe(false);
        });

        it("update returns 404 when trying to update a fragrance supplier via main supplier service", async () => {
            await prisma.supplier.create({
                data: {
                    name: "PT Symrise Fragrance",
                    slug: "pt-symrise-fragrance",
                    code: "SUP-SYMRI-0001",
                    phone: "02144332211",
                    source: "IMPORT",
                    currency: "USD",
                    is_fragrance: true,
                },
            });
            await expect(
                SupplierService.update("pt-symrise-fragrance", { addresses: "Gedung Baru Cikarang" }, actor)
            ).rejects.toThrow(NotFoundError);
        });

        it("softDelete returns 404 when trying to soft-delete a fragrance supplier via main supplier service", async () => {
            await prisma.supplier.create({
                data: {
                    name: "PT IFF Fragrances",
                    slug: "pt-iff-fragrances",
                    code: "SUP-IFFRA-0001",
                    phone: "02133221100",
                    source: "IMPORT",
                    currency: "USD",
                    is_fragrance: true,
                },
            });
            await expect(SupplierService.softDelete("pt-iff-fragrances", actor)).rejects.toThrow(NotFoundError);
        });

        it("restore returns 404 when trying to restore a trashed fragrance supplier via main supplier service", async () => {
            await prisma.supplier.create({
                data: {
                    name: "PT Takasago Aroma",
                    slug: "pt-takasago-aroma",
                    code: "SUP-TAKAS-0001",
                    phone: "02177889900",
                    source: "IMPORT",
                    currency: "USD",
                    is_fragrance: true,
                    deleted_at: new Date(),
                },
            });
            await expect(SupplierService.restore("pt-takasago-aroma", actor)).rejects.toThrow(NotFoundError);
        });

        it("cleanTrash only purges non-fragrance trash and preserves trashed fragrance suppliers", async () => {
            const nonFrag = await SupplierService.create({
                name: "PT Kardus Packing Bekas",
                phone: "081333444555",
                source: "LOCAL",
                currency: "IDR",
            }, actor);
            await SupplierService.softDelete(nonFrag.slug, actor);

            await prisma.supplier.create({
                data: {
                    name: "PT Mane Fragrance Trash",
                    slug: "pt-mane-fragrance-trash",
                    code: "SUP-MANEF-0001",
                    phone: "02166554433",
                    source: "IMPORT",
                    currency: "EUR",
                    is_fragrance: true,
                    deleted_at: new Date(),
                },
            });

            const res = await SupplierService.cleanTrash(actor);
            expect(res.deleted).toBe(1);

            const fragranceStillExists = await prisma.supplier.findUnique({ where: { slug: "pt-mane-fragrance-trash" } });
            expect(fragranceStillExists).not.toBeNull();
            expect(fragranceStillExists!.is_fragrance).toBe(true);
        });
    });
});

// ── exportCsv ────────────────────────────────────────────────────────────────

const mockSupplierForExport = {
    id:          1,
    slug:        "pt-export-test",
    code:        "SUP-PTEST-0001",
    name:        "PT Export Test",
    country:     "Indonesia",
    phone:       "+62811111111",
    currency:    "IDR"   as const,
    source:      "LOCAL" as const,
    addresses:   "Jl Test No 1",
    is_fragrance: false,
    updated_by:  "admin@test.local",
    created_at:  new Date("2026-01-01T00:00:00Z"),
    updated_at:  new Date("2026-06-01T00:00:00Z"),
    deleted_at:  null,
};

const parseCsvHeaders = (buf: Buffer): string[] => {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    return (text.split(/\r?\n/)[0] ?? "")
        .split(",")
        .map((h) => h.trim().replace(/^"|"$/g, ""));
};

describe("SupplierService.exportCsv", () => {
    let origCount:   typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount    = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count    = (() => Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() => Promise.resolve([mockSupplierForExport])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count    = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns Buffer with all 11 headers by default", async () => {
        const buf = await SupplierService.exportCsv({});
        expect(buf).toBeInstanceOf(Buffer);
        const headers = parseCsvHeaders(buf);
        expect(headers).toContain("SLUG");
        expect(headers).toContain("CODE");
        expect(headers).toContain("NAME");
        expect(headers).toContain("UPDATED BY");
        expect(headers.length).toBe(11);
    });

    it("visibleColumns=slug,code,name — only 3 columns", async () => {
        const buf = await SupplierService.exportCsv({ visibleColumns: "slug,code,name" });
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(3);
        expect(headers[0]).toBe("SLUG");
        expect(headers[1]).toBe("CODE");
        expect(headers[2]).toBe("NAME");
    });

    it("invalid visibleColumns keys are silently filtered out", async () => {
        const buf = await SupplierService.exportCsv({ visibleColumns: "slug,INVALID_KEY,code" });
        const headers = parseCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers).toContain("SLUG");
        expect(headers).toContain("CODE");
        expect(headers).not.toContain("INVALID_KEY");
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() => Promise.resolve(SUPPLIER_EXPORT_MAX_ROWS + 1)) as typeof prisma.supplier.count;
        await expect(SupplierService.exportCsv({})).rejects.toMatchObject({ statusCode: 400 });
    });

    it("round-trip: import-compatible columns pass SupplierImportRowSchema", async () => {
        // Exclude addresses to avoid split(",") issue on free-text; addresses tested separately
        const buf = await SupplierService.exportCsv({
            visibleColumns: "slug,code,name,country,phone,currency,source",
        });
        const text  = buf.toString("utf8").replace(/^﻿/, "");
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        expect(lines.length).toBeGreaterThan(1);

        const headers = (lines[0] ?? "").split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
        const values  = (lines[1] ?? "").split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => { obj[h] = values[i] ?? ""; });

        const result = SupplierImportRowSchema.safeParse(obj);
        expect(result.success).toBe(true);
    });
});

describe("SupplierService.exportRows", () => {
    let origCount:   typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount    = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count    = (() => Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() => Promise.resolve([mockSupplierForExport])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count    = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns all 11 columns by default, same shape as exportCsv", async () => {
        const data = await SupplierService.exportRows({});
        expect(data.columns).toHaveLength(11);
        expect(data.columns.map((c) => c.key)).toContain("slug");
        expect(data.columns.map((c) => c.key)).toContain("updated_by");
        expect(data.rows).toHaveLength(1);
        expect(data.rows[0]!.slug).toBe("pt-export-test");
    });

    it("applies source scope to count and rows for export", async () => {
        const whereClauses: Array<Prisma.SupplierWhereInput | undefined> = [];
        prisma.supplier.count = ((args) => {
            whereClauses.push(args?.where);
            return Promise.resolve(1);
        }) as typeof prisma.supplier.count;
        prisma.supplier.findMany = ((args) => {
            whereClauses.push(args?.where);
            return Promise.resolve([mockSupplierForExport]);
        }) as typeof prisma.supplier.findMany;

        await SupplierService.exportRows({ source: "IMPORT" });

        expect(whereClauses).toHaveLength(2);
        expect(whereClauses[0]?.source).toBe("IMPORT");
        expect(whereClauses[1]?.source).toBe("IMPORT");
    });

    it("visibleColumns filters both columns and each row's keys", async () => {
        const data = await SupplierService.exportRows({ visibleColumns: "slug,code,name" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug", "code", "name"]);
        expect(Object.keys(data.rows[0]!).sort()).toEqual(["code", "name", "slug"]);
    });

    it("invalid visibleColumns keys are silently ignored", async () => {
        const data = await SupplierService.exportRows({ visibleColumns: "slug,INVALID_KEY" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug"]);
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() => Promise.resolve(SUPPLIER_EXPORT_MAX_ROWS + 1)) as typeof prisma.supplier.count;
        await expect(SupplierService.exportRows({})).rejects.toMatchObject({ statusCode: 400 });
    });
});
