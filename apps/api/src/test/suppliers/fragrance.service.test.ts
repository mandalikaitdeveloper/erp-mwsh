import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import * as FragranceService from "../../modules/application/suppliers/fragrance/fragrance.service.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import { ResponseFragranceSchema } from "../../modules/application/suppliers/fragrance/fragrance.schema.js";
import {
    SUPPLIER_EXPORT_MAX_ROWS,
    SupplierImportRowSchema,
} from "../../modules/application/suppliers/import/import.schema.js";

describe("FragranceService", () => {
    const actor = "test-actor@flamboyan.com";

    beforeEach(async () => {
        await prisma.supplier.deleteMany();
    });

    // ─── create ───────────────────────────────────────────────────────────────
    describe("create", () => {
        it("creates supplier with is_fragrance:true in DB", async () => {
            const res = await FragranceService.create({
                name: "PT Firmenich Aromatics Indonesia",
                source: "IMPORT",
                currency: "USD",
            }, actor);

            expect(res.name).toBe("PT Firmenich Aromatics Indonesia");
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
            await FragranceService.create({ name: "PT Givaudan Fragrance", source: "IMPORT", currency: "EUR" }, actor);
            await prisma.supplier.create({
                data: { name: "Non Frag Raw Mat", slug: "non-frag-list", code: "NF-LST-01", source: "LOCAL", currency: "IDR", is_fragrance: false },
            });

            const res = await FragranceService.list({ page: 1, take: 25 });
            expect(res.total).toBe(1);
            expect(res.items[0]!.name).toBe("PT Givaudan Fragrance");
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
            const created = await FragranceService.create({ name: "PT Symrise Fragrance", source: "IMPORT", currency: "USD" }, actor);
            const res = await FragranceService.detail(created.slug);
            expect(res.name).toBe("PT Symrise Fragrance");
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

// ── exportCsv ────────────────────────────────────────────────────────────────

const mockFragranceForExport = {
    id:          2,
    slug:        "fragrance-export-test",
    code:        "SUP-FTEST-0001",
    name:        "Fragrance Export Test",
    country:     "France",
    phone:       "+33111111111",
    currency:    "EUR"    as const,
    source:      "IMPORT" as const,
    addresses:   "10 Rue Test",
    is_fragrance: true,
    updated_by:  "admin@test.local",
    created_at:  new Date("2026-01-01T00:00:00Z"),
    updated_at:  new Date("2026-06-01T00:00:00Z"),
    deleted_at:  null,
};

const parseFCsvHeaders = (buf: Buffer): string[] => {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    return (text.split(/\r?\n/)[0] ?? "")
        .split(",")
        .map((h) => h.trim().replace(/^"|"$/g, ""));
};

describe("fragranceService.exportCsv", () => {
    let origCount:   typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount    = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count    = (() => Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() => Promise.resolve([mockFragranceForExport])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count    = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns Buffer with all 11 headers by default", async () => {
        const buf = await FragranceService.exportCsv({});
        expect(buf).toBeInstanceOf(Buffer);
        const headers = parseFCsvHeaders(buf);
        expect(headers).toContain("SLUG");
        expect(headers).toContain("CODE");
        expect(headers).toContain("NAME");
        expect(headers).toContain("UPDATED BY");
        expect(headers.length).toBe(11);
    });

    it("visibleColumns=slug,code,name — only 3 columns", async () => {
        const buf = await FragranceService.exportCsv({ visibleColumns: "slug,code,name" });
        const headers = parseFCsvHeaders(buf);
        expect(headers).toHaveLength(3);
        expect(headers[0]).toBe("SLUG");
        expect(headers[1]).toBe("CODE");
        expect(headers[2]).toBe("NAME");
    });

    it("invalid visibleColumns keys are silently filtered out", async () => {
        const buf = await FragranceService.exportCsv({ visibleColumns: "slug,INVALID_KEY,code" });
        const headers = parseFCsvHeaders(buf);
        expect(headers).toHaveLength(2);
        expect(headers).not.toContain("INVALID_KEY");
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() => Promise.resolve(SUPPLIER_EXPORT_MAX_ROWS + 1)) as typeof prisma.supplier.count;
        await expect(FragranceService.exportCsv({})).rejects.toMatchObject({ statusCode: 400 });
    });

    it("round-trip: import-compatible columns pass SupplierImportRowSchema", async () => {
        const buf = await FragranceService.exportCsv({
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

describe("fragranceService.exportRows", () => {
    let origCount:   typeof prisma.supplier.count;
    let origFindMany: typeof prisma.supplier.findMany;

    beforeEach(() => {
        origCount    = prisma.supplier.count;
        origFindMany = prisma.supplier.findMany;
        prisma.supplier.count    = (() => Promise.resolve(1)) as typeof prisma.supplier.count;
        prisma.supplier.findMany = (() => Promise.resolve([mockFragranceForExport])) as typeof prisma.supplier.findMany;
    });

    afterEach(() => {
        prisma.supplier.count    = origCount;
        prisma.supplier.findMany = origFindMany;
    });

    it("returns all 11 columns by default, same shape as exportCsv", async () => {
        const data = await FragranceService.exportRows({});
        expect(data.columns).toHaveLength(11);
        expect(data.rows).toHaveLength(1);
    });

    it("visibleColumns filters both columns and each row's keys", async () => {
        const data = await FragranceService.exportRows({ visibleColumns: "slug,code,name" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug", "code", "name"]);
        expect(Object.keys(data.rows[0]!).sort()).toEqual(["code", "name", "slug"]);
    });

    it("invalid visibleColumns keys are silently ignored", async () => {
        const data = await FragranceService.exportRows({ visibleColumns: "slug,INVALID_KEY" });
        expect(data.columns.map((c) => c.key)).toEqual(["slug"]);
    });

    it("throws BadRequestError when count > SUPPLIER_EXPORT_MAX_ROWS", async () => {
        prisma.supplier.count = (() => Promise.resolve(SUPPLIER_EXPORT_MAX_ROWS + 1)) as typeof prisma.supplier.count;
        await expect(FragranceService.exportRows({})).rejects.toMatchObject({ statusCode: 400 });
    });
});
