import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { Client, Pool, type PoolClient } from "pg";
import { env } from "../../../config/env.js";
import prisma from "../../../config/prisma.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";
import { resolveSuppliers, syncSuppliers } from "../../../modules/application/inventory/shared/rm-write.shared.js";
import { RequestSupplierMaterialSchema, ResponseRMSchema } from "../../../modules/application/inventory/rm/rm.schema.js";
import * as importService from "../../../modules/application/inventory/rm/import/import.service.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

const ACTOR = "rm.test@test.local";

const BASE_RM = {
    name:             "RM-TEST-Patchouli Oil",
    unit:             "RM-Unit-KG",
    raw_mat_category: "RM-Cat-Fragrance",
};

async function cleanupRM() {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: "RM-TEST-" } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { name: { startsWith: "RM-TEST-" } } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { name: { startsWith: "RM-TEST-" } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { name: { startsWith: "RM-TEST-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { name: { startsWith: "RM-TEST-" } } });
    await prisma.rawMatCategories.deleteMany({ where: { name: { startsWith: "RM-Cat-" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "RM-Supp-" } } });
    await prisma.unit.deleteMany({ where: { name: { startsWith: "RM-Unit-" } } });
}

async function createTestRM(overrides: Partial<{ name: string; min_stock: number; deleted_at: Date | null; category_slug: string; is_others: boolean }> = {}) {
    const unit = await prisma.unit.upsert({
        where: { slug: "rm-unit-kg" },
        create: { name: "RM-Unit-KG", slug: "rm-unit-kg" },
        update: {},
    });
    const catSlug = overrides.category_slug ?? "rm-cat-fragrance";
    const catName = catSlug === "rm-cat-fragrance" ? "RM-Cat-Fragrance" : `RM-Cat-${catSlug}`;
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: catSlug },
        create: { name: catName, slug: catSlug },
        update: {},
    });
    const name = overrides.name ?? "RM-TEST-Patchouli Oil";
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return prisma.rawMaterial.create({
        data: {
            name,
            slug,
            barcode: `BC-${slug}`,
            min_stock: overrides.min_stock ?? null,
            unit_id: unit.id,
            raw_mat_categories_id: cat.id,
            updated_by: ACTOR,
            deleted_at: overrides.deleted_at ?? null,
            is_others: overrides.is_others ?? false,
        },
        include: {
            unit: true,
            raw_mat_category: true,
            supplier_materials: { include: { supplier: true } },
        },
    });
}

beforeEach(cleanupRM);
afterEach(cleanupRM);

describe("rmService.list pair filters (FG paired RM link P3, N6)", () => {
    test("paired=false and paired=true split RM by pair; is_paired stays true for an FG in Trash", async () => {
        const lone = await createTestRM({ name: "RM-TEST-PF-Lone" });
        const pairedRm = await createTestRM({ name: "RM-TEST-PF-Paired" });
        const fg = await prisma.finishGood.create({ data: { code: "RM-TEST-PFFG", slug: "rm-test-pffg", name: "RM-TEST PF FG", deleted_at: new Date() } });
        try {
            await prisma.rawMaterial.update({ where: { id: pairedRm.id }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });

            const unpaired = await rmService.list({ search: "RM-TEST-PF", paired: false });
            const paired = await rmService.list({ search: "RM-TEST-PF", paired: true });

            expect(unpaired.items.map((item) => item.slug)).toEqual([lone.slug]);
            expect(unpaired.items[0]?.is_paired).toBe(false);
            expect(paired.items.map((item) => item.slug)).toEqual([pairedRm.slug]);
            expect(paired.items[0]).toMatchObject({ is_paired: true, paired_fg: null });
        } finally {
            await prisma.rawMaterial.update({ where: { id: pairedRm.id }, data: { paired_fg_id: null } });
            await prisma.finishGood.delete({ where: { id: fg.id } });
        }
    });

    test("barcode matches the whole barcode only, and also an RM in Trash", async () => {
        const live = await createTestRM({ name: "RM-TEST-BC-Live" });
        const trashed = await createTestRM({ name: "RM-TEST-BC-Trash", deleted_at: new Date() });
        await prisma.rawMaterial.update({ where: { id: live.id }, data: { barcode: "RMTEST-BC-1" } });
        await prisma.rawMaterial.update({ where: { id: trashed.id }, data: { barcode: "RMTEST-BC-2" } });

        expect((await rmService.list({ barcode: "RMTEST-BC-1" })).items.map((item) => item.slug)).toEqual([live.slug]);
        expect((await rmService.list({ barcode: "RMTEST-BC-2" })).items.map((item) => item.slug)).toEqual([trashed.slug]);
        expect((await rmService.list({ barcode: "RMTEST-BC" })).items).toEqual([]);
    });
});

describe("rmService.list", () => {
    test("maps the paired FG of a Kertas Tester RM, and null when the FG is deleted", async () => {
        const rm = await createTestRM({ name: "RM-TEST-Paired" });
        const fg = await prisma.finishGood.create({ data: { code: "RM-TEST-PAIRFG", slug: "rm-test-pairfg", name: "RM-TEST Pair FG", updated_by: "rm-test" } });
        try {
            await prisma.rawMaterial.update({ where: { id: rm.id }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
            const first = await rmService.list({ search: "RM-TEST-Paired" });
            expect(first.items.find((item) => item.slug === rm.slug)?.paired_fg).toEqual({ code: "RM-TEST-PAIRFG", name: "RM-TEST Pair FG" });
            await prisma.finishGood.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });
            const second = await rmService.list({ search: "RM-TEST-Paired" });
            expect(second.items.find((item) => item.slug === rm.slug)?.paired_fg).toBeNull();
        } finally {
            await prisma.rawMaterial.update({ where: { id: rm.id }, data: { paired_fg_id: null } });
            await prisma.finishGood.delete({ where: { id: fg.id } });
        }
    });

    test("filters and maps forecast eligibility", async () => {
        const enabled = await createTestRM({ is_others: true });
        const result = await rmService.list({ is_others: true });
        expect(result.items.find((item) => item.slug === enabled.slug)?.is_others).toBe(true);
        expect(result.query.is_others).toBe(true);
    });
    test("returns paginated list with items/total/page/take/query shape", async () => {
        await createTestRM();
        const result = await rmService.list({});
        expect(Array.isArray(result.items)).toBe(true);
        expect(typeof result.total).toBe("number");
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
        expect(result.query).toBeDefined();
    });

    test("excludes soft-deleted by default", async () => {
        const rm = await createTestRM({ deleted_at: new Date() });
        const result = await rmService.list({});
        expect(result.items.find((i) => i.slug === rm.slug)).toBeUndefined();
    });

    test("includes soft-deleted when trash=true", async () => {
        const rm = await createTestRM({ deleted_at: new Date() });
        const result = await rmService.list({ trash: true });
        expect(result.items.find((i) => i.slug === rm.slug)).toBeDefined();
    });

    test("filter by category_slug", async () => {
        const rm = await createTestRM({ category_slug: "rm-cat-fragrance" });
        const result = await rmService.list({ category_slug: "rm-cat-fragrance" });
        expect(result.items.find((i) => i.slug === rm.slug)).toBeDefined();
        const resultOther = await rmService.list({ category_slug: "rm-cat-nonexistent" });
        expect(resultOther.items.find((i) => i.slug === rm.slug)).toBeUndefined();
    });

    test("Decimal fields returned as number", async () => {
        const rm = await createTestRM({ min_stock: 10.5 });
        const result = await rmService.list({});
        const found = result.items.find((i) => i.slug === rm.slug)!;
        expect(typeof found.min_stock).toBe("number");
        expect(found.min_stock).toBe(10.5);
    });

    test("matches barcode substring, not only prefix", async () => {
        const rm = await createTestRM({ name: "RM-TEST-BarcodeSearch" });
        // barcode = "BC-rm-test-barcodesearch"; search a mid-string fragment.
        const result = await rmService.list({ search: "barcodesearch" });
        expect(result.items.find((i) => i.slug === rm.slug)).toBeDefined();
    });
});

describe("rmService.detail", () => {
    test("returns RM with unit, category, suppliers", async () => {
        const rm = await createTestRM();
        const result = await rmService.detail(rm.slug);
        expect(result.slug).toBe(rm.slug);
        expect(result.name).toBe("RM-TEST-Patchouli Oil");
        expect(result.unit).toBe("RM-Unit-KG");
        expect(result.raw_mat_category?.name).toBe("RM-Cat-Fragrance");
        expect(Array.isArray(result.suppliers)).toBe(true);
    });

    test("throws 404 for unknown slug", async () => {
        await expect(rmService.detail("slug-does-not-exist-999")).rejects.toMatchObject({
            statusCode: 404,
        });
    });
});

describe("rmService.create", () => {
    test("defaults z_value to 1.65 when omitted", async () => {
        const result = await rmService.create(BASE_RM, ACTOR);
        expect(result.z_value).toBe(1.65);

        const stored = await prisma.rawMaterialForecastParam.findFirst({
            where: { rm: { slug: result.slug } },
        });
        expect(stored).not.toBeNull();
        expect(Number(stored?.z_value)).toBe(1.65);
    });

    test("defaults forecast eligibility to false", async () => {
        const result = await rmService.create(BASE_RM, ACTOR);
        expect(result.is_others).toBe(false);
    });

    test("persists explicit forecast eligibility true", async () => {
        const result = await rmService.create({ ...BASE_RM, is_others: true }, ACTOR);
        expect(result.is_others).toBe(true);
    });
    test("creates RM with slug from name", async () => {
        const result = await rmService.create(BASE_RM, ACTOR);
        expect(result.name).toBe("RM-TEST-Patchouli Oil");
        expect(result.slug).toBe("rm-test-patchouli-oil");
        expect(result.unit).toBe("RM-Unit-KG");
        expect(result.raw_mat_category?.name).toBe("RM-Cat-Fragrance");
        expect(result.updated_by).toBe(ACTOR);
    });

    test("slug collision appends -2 suffix", async () => {
        await rmService.create(BASE_RM, ACTOR);
        const result2 = await rmService.create(BASE_RM, ACTOR);
        expect(result2.slug).toBe("rm-test-patchouli-oil-2");
    });

    test("inline-creates unit and category on first use", async () => {
        await rmService.create(BASE_RM, ACTOR);
        const unit = await prisma.unit.findFirst({ where: { name: "RM-Unit-KG" } });
        const cat  = await prisma.rawMatCategories.findFirst({ where: { name: "RM-Cat-Fragrance" } });
        expect(unit).not.toBeNull();
        expect(cat).not.toBeNull();
    });

    test("reuses existing unit on second RM", async () => {
        await rmService.create(BASE_RM, ACTOR);
        await rmService.create({ ...BASE_RM, name: "RM-TEST-Rose Oil" }, ACTOR);
        const units = await prisma.unit.findMany({ where: { name: "RM-Unit-KG" } });
        expect(units.length).toBe(1);
    });

    test("links existing supplier via supplier_slug", async () => {
        const supplier = await prisma.supplier.create({
            data: { code: "SUP-RM-ALPH", name: "RM-Supp-Alpha", slug: "rm-supp-alpha", country: "ID", source: "LOCAL", currency: "IDR" },
        });
        const result = await rmService.create({
            ...BASE_RM,
            suppliers: [{ supplier_slug: supplier.slug, unit_price: 50000, currency: "IDR" }],
        }, ACTOR);
        expect(result.suppliers[0]!.supplier_name).toBe("RM-Supp-Alpha");
        expect(result.suppliers[0]!.unit_price).toBe(50000);
    });

    test("inline-creates supplier via supplier object", async () => {
        const result = await rmService.create({
            ...BASE_RM,
            suppliers: [{
                supplier: { name: "RM-Supp-Beta", country: "SG", source: "IMPORT", currency: "CNY" },
                unit_price: 75000,
                currency: "CNY",
                is_preferred: true,
            }],
        }, ACTOR);
        expect(result.suppliers[0]!.supplier_name).toBe("RM-Supp-Beta");
        expect(result.suppliers[0]!.supplier_currency).toBe("CNY");
        expect(result.suppliers[0]!.is_preferred).toBe(true);
    });

    test("throws 400 on duplicate barcode", async () => {
        await rmService.create({ ...BASE_RM, barcode: "RM-TEST-BC-001" }, ACTOR);
        await expect(
            rmService.create({ ...BASE_RM, name: "RM-TEST-Other", barcode: "RM-TEST-BC-001" }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 when supplier_slug not found", async () => {
        await expect(
            rmService.create({
                ...BASE_RM,
                suppliers: [{ supplier_slug: "nonexistent-supplier-999", unit_price: 100, currency: "IDR" }],
            }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("throws 400 when supplier_slug points to soft-deleted supplier", async () => {
        await prisma.supplier.create({
            data: {
                code: "SUP-RM-DEL",
                name: "RM-Supp-Deleted", slug: "rm-supp-deleted",
                country: "ID", source: "LOCAL", currency: "IDR",
                deleted_at: new Date(),
            },
        });
        await expect(
            rmService.create({
                ...BASE_RM,
                suppliers: [{ supplier_slug: "rm-supp-deleted", unit_price: 100, currency: "IDR" }],
            }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("race condition: parallel creates with same barcode result in 1 success and 1 error 400", async () => {
        const results = await Promise.allSettled([
            rmService.create({ ...BASE_RM, name: "RM-TEST-Race 1", barcode: "RM-TEST-RACE-BC" }, ACTOR),
            rmService.create({ ...BASE_RM, name: "RM-TEST-Race 2", barcode: "RM-TEST-RACE-BC" }, ACTOR),
        ]);
        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected  = results.filter((r) => r.status === "rejected");
        expect(fulfilled.length).toBe(1);
        expect(rejected.length).toBe(1);
        expect((rejected[0]! as PromiseRejectedResult).reason).toMatchObject({ statusCode: 400 });
    });
});

describe("rmService.update", () => {
    test("persists the default z_value when explicitly cleared", async () => {
        const rm = await rmService.create({ ...BASE_RM, z_value: 1.8 }, ACTOR);
        const result = await rmService.update(rm.slug, { z_value: null }, ACTOR);

        expect(result.z_value).toBe(1.65);
        const stored = await prisma.rawMaterialForecastParam.findFirst({
            where: { rm: { slug: rm.slug } },
        });
        expect(Number(stored?.z_value)).toBe(1.65);
    });

    test("omitting eligibility preserves its current value", async () => {
        const rm = await rmService.create({ ...BASE_RM, is_others: true }, ACTOR);
        const result = await rmService.update(rm.slug, { name: "RM-TEST-Eligibility Preserved" }, ACTOR);
        expect(result.is_others).toBe(true);
    });
    test("partial update — absent fields not changed", async () => {
        const rm = await rmService.create({ ...BASE_RM, barcode: "RM-TEST-BC-UPD" }, ACTOR);
        const result = await rmService.update(rm.slug, { name: "RM-TEST-Updated Oil" }, ACTOR);
        expect(result.name).toBe("RM-TEST-Updated Oil");
        expect(result.barcode).toBe("RM-TEST-BC-UPD");
        expect(result.unit).toBe("RM-Unit-KG");
        expect(result.updated_by).toBe(ACTOR);
    });

    test("suppliers absent → relasi tidak disentuh", async () => {
        const supplier = await prisma.supplier.create({
            data: { code: "SUP-RM-KEEP", name: "RM-Supp-Keep", slug: "rm-supp-keep", country: "ID", source: "LOCAL", currency: "IDR" },
        });
        const rm = await rmService.create({
            ...BASE_RM,
            suppliers: [{ supplier_slug: supplier.slug, unit_price: 10000, currency: "IDR" }],
        }, ACTOR);
        const result = await rmService.update(rm.slug, { name: "RM-TEST-Updated Keep" }, ACTOR);
        expect(result.suppliers.length).toBe(1);
        expect(result.suppliers[0]!.supplier_name).toBe("RM-Supp-Keep");
    });

    test("suppliers [] → clears all supplier relations", async () => {
        const supplier = await prisma.supplier.create({
            data: { code: "SUP-RM-CLR", name: "RM-Supp-Clear", slug: "rm-supp-clear", country: "ID", source: "LOCAL", currency: "IDR" },
        });
        const rm = await rmService.create({
            ...BASE_RM,
            suppliers: [{ supplier_slug: supplier.slug, unit_price: 10000, currency: "IDR" }],
        }, ACTOR);
        const result = await rmService.update(rm.slug, { suppliers: [] }, ACTOR);
        expect(result.suppliers.length).toBe(0);
    });

    test("throws 400 on barcode duplicate", async () => {
        await rmService.create({ ...BASE_RM, barcode: "RM-TEST-BC-DUP1" }, ACTOR);
        const rm2 = await rmService.create({ ...BASE_RM, name: "RM-TEST-Oil 2", barcode: "RM-TEST-BC-DUP2" }, ACTOR);
        await expect(
            rmService.update(rm2.slug, { barcode: "RM-TEST-BC-DUP1" }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(
            rmService.update("rm-unknown-9999", { name: "RM-TEST-X" }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("syncSuppliers — link currency (BR3)", () => {
    const createSupplier = (suffix: string, currency: "IDR" | "USD" = "IDR") => prisma.supplier.create({
        data: { code: `SUP-RM-${suffix}`, name: `RM-Supp-${suffix}`, slug: `rm-supp-${suffix.toLowerCase()}`, country: "ID", source: "LOCAL", currency },
    });
    const linkOf = (rmSlug: string, supplierId: number) => prisma.supplierMaterial.findFirstOrThrow({
        where: { raw_material: { slug: rmSlug }, supplier_id: supplierId },
    });

    test("AC2: two RMs of one supplier keep their own link currency", async () => {
        const supplier = await createSupplier("Mix");

        const usdRm = await rmService.create({ ...BASE_RM, name: "RM-TEST-Usd Oil", suppliers: [{ supplier_slug: supplier.slug, unit_price: 12.5, currency: "USD" }] }, ACTOR);
        const idrRm = await rmService.create({ ...BASE_RM, name: "RM-TEST-Idr Oil", suppliers: [{ supplier_slug: supplier.slug, unit_price: 185000, currency: "IDR" }] }, ACTOR);

        const usdLink = await linkOf(usdRm.slug, supplier.id);
        const idrLink = await linkOf(idrRm.slug, supplier.id);
        expect([usdLink.currency, Number(usdLink.unit_price)]).toEqual(["USD", 12.5]);
        expect([idrLink.currency, Number(idrLink.unit_price)]).toEqual(["IDR", 185000]);
    });

    test("AC4a: an RM form save writes its price and its currency over a link that a PO sync made USD", async () => {
        const supplier = await createSupplier("Sync");
        const rm = await rmService.create({ ...BASE_RM, suppliers: [{ supplier_slug: supplier.slug, unit_price: 185000, currency: "IDR" }] }, ACTOR);
        await prisma.supplierMaterial.updateMany({ where: { supplier_id: supplier.id }, data: { unit_price: 12, currency: "USD" } });

        await rmService.update(rm.slug, { suppliers: [{ supplier_slug: supplier.slug, unit_price: 185000, currency: "IDR" }] }, ACTOR);

        const link = await linkOf(rm.slug, supplier.id);
        expect([link.currency, Number(link.unit_price)]).toEqual(["IDR", 185000]);
    });

    test("a row without currency is refused; a sent row writes its currency over the stored link and the supplier default (H06)", async () => {
        expect(RequestSupplierMaterialSchema.safeParse({ supplier_slug: "rm-supp-any", unit_price: 11 }).success).toBe(false);

        const usdSupplier = await createSupplier("NewUsd", "USD");
        const idrSupplier = await createSupplier("KeepIdr");
        const rm = await rmService.create({ ...BASE_RM, suppliers: [{ supplier_slug: idrSupplier.slug, unit_price: 10, currency: "EUR" }] }, ACTOR);

        await rmService.update(rm.slug, { suppliers: [
            { supplier_slug: idrSupplier.slug, unit_price: 11, currency: "JPY" },
            { supplier_slug: usdSupplier.slug, unit_price: 3, currency: "CNY" },
        ] }, ACTOR);

        const existing = await linkOf(rm.slug, idrSupplier.id);
        expect([existing.currency, Number(existing.unit_price)]).toEqual(["JPY", 11]);
        expect((await linkOf(rm.slug, usdSupplier.id)).currency).toBe("CNY");
    });

    test("a supplier sent twice keeps the last row, as before", async () => {
        const supplier = await createSupplier("Twice");

        const rm = await rmService.create({ ...BASE_RM, suppliers: [
            { supplier_slug: supplier.slug, unit_price: 1, currency: "IDR", is_preferred: true },
            { supplier_slug: supplier.slug, unit_price: 2, currency: "USD" },
        ] }, ACTOR);

        const link = await linkOf(rm.slug, supplier.id);
        expect([link.currency, Number(link.unit_price), link.is_preferred]).toEqual(["USD", 2, false]);
    });

    test("D09: one call runs the same number of queries for 1 and 3 supplier rows", async () => {
        const suppliers = await Promise.all(["Q1", "Q2", "Q3"].map((suffix) => createSupplier(suffix)));
        const one = await createTestRM({ name: "RM-TEST-Query One" });
        const three = await createTestRM({ name: "RM-TEST-Query Three" });
        const rows = suppliers.map((supplier, index) => ({ supplier_slug: supplier.slug, unit_price: index + 1, currency: "USD" as const, is_preferred: index === 0 }));
        const countQueries = async (rmId: string, entries: typeof rows): Promise<number> => {
            const querySpy = spyOn(Client.prototype, "query");
            try {
                await prisma.$transaction(async (tx) => syncSuppliers(tx, rmId, await resolveSuppliers(tx, entries)));
                return querySpy.mock.calls.length;
            } finally {
                querySpy.mockRestore();
            }
        };

        const oneCount = await countQueries(one.id, rows.slice(0, 1));
        const threeCount = await countQueries(three.id, rows);

        expect(oneCount).toBeGreaterThan(0);
        expect(threeCount).toBe(oneCount);
        expect(await prisma.supplierMaterial.count({ where: { raw_material_id: three.id, currency: "USD" } })).toBe(3);
    });
});

describe("rmService.setForecastEligibility", () => {
    test("updates only selected active slugs and enqueues changed rows", async () => {
        const selected = await createTestRM({ is_others: false });
        const untouched = await createTestRM({ name: "RM-TEST-Untouched", is_others: false });
        const deleted = await createTestRM({ name: "RM-TEST-Deleted Eligibility", deleted_at: new Date() });

        const result = await rmService.setForecastEligibility(
            [selected.slug, deleted.slug, "missing-rm"],
            true,
            "eligibility@test.local",
        );

        expect(result).toEqual({ affected: 1 });
        expect((await prisma.rawMaterial.findUnique({ where: { slug: selected.slug } }))?.is_others).toBe(true);
        expect((await prisma.rawMaterial.findUnique({ where: { slug: untouched.slug } }))?.is_others).toBe(false);
        expect((await prisma.rawMaterial.findUnique({ where: { slug: deleted.slug } }))?.is_others).toBe(false);
        expect((await prisma.rawMaterial.findUnique({ where: { slug: selected.slug } }))?.updated_by).toBe("eligibility@test.local");
    });

    test("disabling eligibility preserves issuance quantity and lock", async () => {
        const rm = await createTestRM({ is_others: true });
        const channel = await prisma.issuanceChannel.create({
            data: { code: `RM-T3-${crypto.randomUUID().slice(0, 8)}`, name: "RM Task 3", created_by: ACTOR },
        });
        const issuance = await prisma.rMIssuance.create({
            data: {
                rm_id: rm.id,
                channel_id: channel.id,
                year: 2026,
                month: 7,
                qty: 12.5,
                locked_at: new Date(),
                locked_by: ACTOR,
                created_by: ACTOR,
            },
        });

        await rmService.setForecastEligibility([rm.slug], false, ACTOR);

        const preserved = await prisma.rMIssuance.findUnique({ where: { id: issuance.id } });
        expect(preserved?.qty.toString()).toBe("12.5");
        expect(preserved?.locked_at).not.toBeNull();
        await prisma.rMIssuance.deleteMany({ where: { id: issuance.id } });
        await prisma.issuanceChannel.delete({ where: { id: channel.id } });
    });
});

describe("rmService.softDelete", () => {
    test("sets deleted_at and updated_by on RM", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, "deleter@test.local");
        const row = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });
        expect(row?.deleted_at).not.toBeNull();
        expect(row?.updated_by).toBe("deleter@test.local");
    });

    test("throws 400 if already deleted", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        await expect(rmService.softDelete(rm.slug, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(rmService.softDelete("unknown-slug-999", ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("rmService.softDelete with an anchor group (BR18)", () => {
    /** One group with an anchor and two members; the item rows are written directly. */
    async function createGroup() {
        const anchor = await createTestRM({ name: "RM-TEST-Anchor" });
        const memberA = await createTestRM({ name: "RM-TEST-Member A" });
        const memberB = await createTestRM({ name: "RM-TEST-Member B" });
        const group = await prisma.rmAnchorGroup.create({
            data: {
                name: "RM-TEST-group",
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: 1,
                items: {
                    create: [
                        { rm_id: anchor.id, role: "ANCHOR" },
                        { rm_id: memberA.id, role: "MEMBER", yield_per_anchor_unit: 256 },
                        { rm_id: memberB.id, role: "MEMBER", yield_per_anchor_unit: 128 },
                    ],
                },
            },
        });
        return { anchor, memberA, memberB, group };
    }
    const itemRmIds = async (groupId: number) =>
        (await prisma.rmAnchorGroupItem.findMany({ where: { group_id: groupId }, orderBy: { id: "asc" }, select: { rm_id: true } })).map((item) => item.rm_id);

    test("a member RM: its item is removed, the group and the other items stay", async () => {
        const { anchor, memberA, memberB, group } = await createGroup();

        const result = await rmService.softDelete(memberA.slug, ACTOR);

        expect(result).toEqual({ deleted: true, removed_anchor_group_item: { group_name: "RM-TEST-group", role: "MEMBER", yield_per_anchor_unit: 256 } });
        expect(await itemRmIds(group.id)).toEqual([anchor.id, memberB.id]);
        expect(await prisma.rmAnchorGroup.count({ where: { id: group.id } })).toBe(1);
    });

    test("the anchor RM: its item is removed, the group and its members stay", async () => {
        const { anchor, memberA, memberB, group } = await createGroup();

        const result = await rmService.softDelete(anchor.slug, ACTOR);

        expect(result.removed_anchor_group_item).toEqual({ group_name: "RM-TEST-group", role: "ANCHOR", yield_per_anchor_unit: null });

        expect(await itemRmIds(group.id)).toEqual([memberA.id, memberB.id]);
        expect(await prisma.rmAnchorGroup.count({ where: { id: group.id } })).toBe(1);
    });

    test("the last member RM: the group stays with the anchor item only", async () => {
        const { anchor, memberA, memberB, group } = await createGroup();

        await rmService.softDelete(memberA.slug, ACTOR);
        await rmService.softDelete(memberB.slug, ACTOR);

        expect(await itemRmIds(group.id)).toEqual([anchor.id]);
        expect(await prisma.rmAnchorGroup.count({ where: { id: group.id } })).toBe(1);
    });

    test("restore does not recreate the removed item", async () => {
        const { anchor, memberA, memberB, group } = await createGroup();
        await rmService.softDelete(memberA.slug, ACTOR);

        await rmService.restore(memberA.slug, ACTOR);

        expect(await itemRmIds(group.id)).toEqual([anchor.id, memberB.id]);
    });

    test("a failed soft delete (already deleted) removes no item", async () => {
        const { anchor, memberA, memberB, group } = await createGroup();
        // A row from before BR18: the RM is deleted and its item is still stored.
        await prisma.rawMaterial.update({ where: { id: memberA.id }, data: { deleted_at: new Date() } });

        await expect(rmService.softDelete(memberA.slug, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

        expect(await itemRmIds(group.id)).toEqual([anchor.id, memberA.id, memberB.id]);
    });

    /** Polls pg_stat_activity until another backend waits on a lock, so the test never depends on a fixed delay. */
    async function waitForLockWait(connection: PoolClient): Promise<void> {
        for (let attempt = 0; attempt < 200; attempt += 1) {
            const { rows } = await connection.query(
                "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()",
            );
            if (rows.length > 0) return;
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
        throw new Error("the soft delete never waited on the RM row lock");
    }

    test("race: a group save that adds the RM commits while the soft delete waits; no item of the deleted RM remains", async () => {
        const { group } = await createGroup();
        const late = await createTestRM({ name: "RM-TEST-Late member" });
        // A second real connection plays the group save: it holds the RM row FOR SHARE and adds the item
        // (anchor-group.service prepareItems). The soft delete must wait for it, then remove the new item.
        const saver = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
        const connection = await saver.connect();
        try {
            await connection.query("BEGIN");
            await connection.query("SELECT id FROM raw_materials WHERE id = $1 FOR SHARE", [late.id]);
            await connection.query(
                "INSERT INTO rm_anchor_group_items (group_id, rm_id, role, yield_per_anchor_unit, updated_at) VALUES ($1, $2, 'MEMBER', 64, now())",
                [group.id, late.id],
            );
            const pending = rmService.softDelete(late.slug, ACTOR);
            await waitForLockWait(connection);
            await connection.query("COMMIT");
            await pending;
        } finally {
            await connection.query("ROLLBACK").catch(() => undefined);
            connection.release();
            await saver.end();
        }

        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: late.id } })).deleted_at).not.toBeNull();
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: late.id } })).toBe(0);
    });
});

describe("rmService.restore", () => {
    test("clears deleted_at and sets updated_by", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        await rmService.restore(rm.slug, "restorer@test.local");
        const row = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });
        expect(row?.deleted_at).toBeNull();
        expect(row?.updated_by).toBe("restorer@test.local");
    });

    test("throws 400 if not deleted", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await expect(rmService.restore(rm.slug, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(rmService.restore("unknown-slug-999", ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("rmService.forceDelete", () => {
    test("hard delete cascades issuance history", async () => {
        const rm = await createTestRM({ is_others: true, deleted_at: new Date() });
        const channel = await prisma.issuanceChannel.create({
            data: { code: `RM-DEL-${crypto.randomUUID().slice(0, 8)}`, name: "RM Delete", created_by: ACTOR },
        });
        const issuance = await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: channel.id, year: 2026, month: 7, qty: 1, created_by: ACTOR },
        });

        await rmService.forceDelete(rm.slug, ACTOR);

        expect(await prisma.rMIssuance.findUnique({ where: { id: issuance.id } })).toBeNull();
        await prisma.issuanceChannel.delete({ where: { id: channel.id } });
    });
    test("permanently deletes RM from trash; SupplierMaterial cascades", async () => {
        const supplier = await prisma.supplier.create({
            data: { code: "SUP-RM-FRC", name: "RM-Supp-Force", slug: "rm-supp-force", country: "ID", source: "LOCAL", currency: "IDR" },
        });
        const rm = await rmService.create({
            ...BASE_RM,
            suppliers: [{ supplier_slug: supplier.slug, unit_price: 10000, currency: "IDR" }],
        }, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        await rmService.forceDelete(rm.slug, ACTOR);
        const row  = await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } });
        const pivs = await prisma.supplierMaterial.findMany({ where: { supplier_id: supplier.id } });
        expect(row).toBeNull();
        expect(pivs.length).toBe(0);
    });

    test("throws 400 if not in trash", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await expect(rmService.forceDelete(rm.slug, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(rmService.forceDelete("unknown-slug-999", ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("maps correction history FK restriction to a domain conflict", async () => {
        const rm = await createTestRM({ name: "RM-TEST-Audited RM", deleted_at: new Date() });
        await prisma.rMRecommendationCorrection.create({
            data: { rm_id: rm.id, month: 7, year: 2026, quantity: 10, created_by: ACTOR },
        });

        await expect(rmService.forceDelete(rm.slug, ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "RM_DELETE_RESTRICTED",
        });
    });
});

describe("rmService.clean", () => {
    test("permanently deletes all soft-deleted RMs", async () => {
        const rm1 = await rmService.create(BASE_RM, ACTOR);
        const rm2 = await rmService.create({ ...BASE_RM, name: "RM-TEST-Oil 2" }, ACTOR);
        await rmService.softDelete(rm1.slug, ACTOR);
        await rmService.softDelete(rm2.slug, ACTOR);
        const result = await rmService.clean(ACTOR);
        expect(result.deleted).toBe(2);
        expect(await prisma.rawMaterial.findFirst({ where: { slug: rm1.slug } })).toBeNull();
    });

    test("throws 400 if no soft-deleted RMs exist", async () => {
        await rmService.create(BASE_RM, ACTOR);
        await expect(rmService.clean(ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("maps audit history FK restriction to a domain conflict", async () => {
        const rm = await createTestRM({ name: "RM-TEST-Clean Audited RM", deleted_at: new Date() });
        await prisma.rMWorkOrderChange.create({
            data: { rm_id: rm.id, month: 7, year: 2026, type: "CORRECTION_UPDATED", after: { quantity: 10 }, created_by: ACTOR },
        });

        await expect(rmService.clean(ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "RM_DELETE_RESTRICTED",
        });
    });
});

// ── Shared mock rates ──────────────────────────────────────────────────────
const MOCK_RATES = { USD: 16_000, CNY: 2_200, EUR: 17_500, JPY: 108 };

describe("rmService.exportCsv", () => {
    test("returns Buffer with UTF-8 BOM as first 3 bytes", async () => {
        await createTestRM();
        const buf = await rmService.exportCsv({}, MOCK_RATES, { includeForecast: true });
        expect(Buffer.isBuffer(buf)).toBe(true);
        expect(buf[0]).toBe(0xef);
        expect(buf[1]).toBe(0xbb);
        expect(buf[2]).toBe(0xbf);
    });

    test("CSV header includes CURRENCY and PRICE IDR", async () => {
        await createTestRM();
        const buf  = await rmService.exportCsv({}, MOCK_RATES, { includeForecast: true });
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).toContain("CURRENCY");
        expect(header).toContain("PRICE IDR");
        expect(header).toContain("OTHERS");
    });

    test("visibleColumns filters to only requested columns", async () => {
        await createTestRM();
        const buf  = await rmService.exportCsv({ visibleColumns: "slug,name" }, MOCK_RATES, { includeForecast: true });
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).toContain("SLUG");
        expect(header).toContain("MATERIAL NAME");
        expect(header).not.toContain("CATEGORY");
        expect(header).not.toContain("CURRENCY");
    });

    test("visibleColumns invalid keys are silently ignored", async () => {
        await createTestRM();
        const buf  = await rmService.exportCsv({ visibleColumns: "slug,__invalid__" }, MOCK_RATES, { includeForecast: true });
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).toContain("SLUG");
        expect(header).not.toContain("__invalid__");
    });

    test("round-trip: exported CSV passes import preview with 0 invalid", async () => {
        const rm     = await createTestRM();
        // Export only this test's RM: in a serial run, earlier files leave other RM rows in the database (L432).
        const buf    = await rmService.exportCsv({ search: rm.barcode ?? rm.slug }, MOCK_RATES, { includeForecast: true });
        const result = await importService.preview(buf, ACTOR);
        expect(result.total).toBe(1);
        expect(result.invalid).toBe(0);
    });

    test("includeForecast: false — Z_VALUE column absent", async () => {
        await createTestRM();
        const buf  = await rmService.exportCsv({}, MOCK_RATES, { includeForecast: false });
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).not.toContain("Z_VALUE");
    });

    test("includeForecast: true — Z_VALUE column present", async () => {
        await createTestRM();
        const buf  = await rmService.exportCsv({}, MOCK_RATES, { includeForecast: true });
        const text = buf.toString("utf8").replace(/^﻿/, "");
        const header = text.split("\n")[0];
        expect(header).toContain("Z_VALUE");
    });
});

describe("rmService.exportRows", () => {
    test("returns all 15 columns by default, same shape as exportCsv", async () => {
        await createTestRM();
        const data = await rmService.exportRows({}, MOCK_RATES, { includeForecast: true });
        expect(data.columns).toHaveLength(15);
        expect(data.columns.map((c) => c.key)).toContain("currency");
        expect(data.columns.map((c) => c.key)).toContain("priceIdr");
        expect(data.columns.map((c) => c.key)).toContain("zValue");
        expect(data.rows.length).toBeGreaterThanOrEqual(1);
    });

    test("zValue column reflects the RM's forecast_param z_value override", async () => {
        const rm = await createTestRM();
        await rmService.update(rm.slug, { z_value: 1.9 }, "test@local");
        const data = await rmService.exportRows({}, MOCK_RATES, { includeForecast: true });
        const row = data.rows.find((r) => r.slug === rm.slug);
        expect(row?.zValue).toBe(1.9);
    });

    test("zValue column falls back to the default when forecast_param is missing", async () => {
        const rm = await createTestRM();
        const data = await rmService.exportRows({}, MOCK_RATES, { includeForecast: true });
        const row = data.rows.find((r) => r.slug === rm.slug);
        expect(row?.zValue).toBe(1.65);
    });

    test("visibleColumns filters to only requested columns", async () => {
        await createTestRM();
        const data = await rmService.exportRows({ visibleColumns: "slug,name" }, MOCK_RATES, { includeForecast: true });
        expect(data.columns.map((c) => c.key)).toEqual(["slug", "name"]);
        expect(Object.keys(data.rows[0]!).sort()).toEqual(["name", "slug"]);
    });

    test("visibleColumns invalid keys are silently ignored", async () => {
        await createTestRM();
        const data = await rmService.exportRows({ visibleColumns: "slug,__invalid__" }, MOCK_RATES, { includeForecast: true });
        expect(data.columns.map((c) => c.key)).toEqual(["slug"]);
    });

    test("includeForecast: false — zValue column absent from both columns and rows", async () => {
        await createTestRM();
        const data = await rmService.exportRows({}, MOCK_RATES, { includeForecast: false });
        expect(data.columns.map((c) => c.key)).not.toContain("zValue");
        expect(Object.keys(data.rows[0]!)).not.toContain("zValue");
    });
});

describe("AC11: RM readers use the link currency", () => {
    const createUsdLinkOfIdrSupplier = async () => {
        const rm = await createTestRM();
        const supplier = await prisma.supplier.create({
            data: { code: "SUP-RM-AC11", name: "RM-Supp-Ac11", slug: "rm-supp-ac11", country: "ID", source: "LOCAL", currency: "IDR" },
        });
        await prisma.supplierMaterial.create({
            data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 12.5, currency: "USD", is_preferred: true },
        });
        return rm;
    };

    test("list and detail return the link currency and keep supplier_currency", async () => {
        const rm = await createUsdLinkOfIdrSupplier();

        const listed = (await rmService.list({ search: rm.name })).items.find((item) => item.slug === rm.slug);
        const detailed = await rmService.detail(rm.slug);

        for (const result of [listed!, detailed]) {
            expect(ResponseRMSchema.safeParse(result).success).toBe(true);
            expect(result.suppliers.map((s) => [s.currency, s.supplier_currency])).toEqual([["USD", "IDR"]]);
        }
    });

    test("export rows show the link currency and convert with its rate", async () => {
        const rm = await createUsdLinkOfIdrSupplier();

        const data = await rmService.exportRows({ search: rm.name }, MOCK_RATES, { includeForecast: true });

        const row = data.rows.find((r) => r.slug === rm.slug);
        expect([row?.currency, row?.priceIdr]).toEqual(["USD", 200_000]);
    });
});

describe("rmService.update — supplier link limit (rm-supplier-limit BR5)", () => {
    const createSuppliers = async (count: number) => {
        await prisma.supplier.createMany({
            data: Array.from({ length: count }, (_, index) => ({
                code: `SUP-RM-LIM-${index}`, name: `RM-Supp-Limit-${index}`, slug: `rm-supp-limit-${index}`, country: "ID", source: "LOCAL" as const, currency: "IDR" as const,
            })),
        });
        return prisma.supplier.findMany({ where: { slug: { startsWith: "rm-supp-limit-" } }, orderBy: { id: "asc" } });
    };
    const row = (supplier: { slug: string }) => ({ supplier_slug: supplier.slug, unit_price: 1000, currency: "IDR" as const });
    // Links above the limit come from a writer outside the form (the RM import), so the fixture inserts them directly.
    const storeLinks = (rmId: string, suppliers: ReadonlyArray<{ id: number }>) => prisma.supplierMaterial.createMany({
        data: suppliers.map((supplier) => ({ supplier_id: supplier.id, raw_material_id: rmId, unit_price: 1000, currency: "IDR" as const })),
    });
    const linkedSupplierIds = async (rmId: string) => (await prisma.supplierMaterial.findMany({
        where: { raw_material_id: rmId }, orderBy: { supplier_id: "asc" },
    })).map((link) => link.supplier_id);
    const LIMIT_ERROR = (limit: number) => ({ statusCode: 422, code: "VALIDATION_ERROR", message: `Maksimal ${limit} supplier untuk bahan baku ini` });

    test("AC5: an RM with 3 links refuses 6 suppliers and keeps its links; 5 suppliers are saved", async () => {
        const suppliers = await createSuppliers(6);
        const rm = await createTestRM();
        await storeLinks(rm.id, suppliers.slice(0, 3));

        await expect(rmService.update(rm.slug, { suppliers: suppliers.map(row) }, ACTOR)).rejects.toMatchObject(LIMIT_ERROR(5));

        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.slice(0, 3).map((supplier) => supplier.id));

        await rmService.update(rm.slug, { suppliers: suppliers.slice(0, 5).map(row) }, ACTOR);

        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.slice(0, 5).map((supplier) => supplier.id));
    });

    test("AC5: the limit error names the suppliers field", async () => {
        const suppliers = await createSuppliers(6);
        const rm = await createTestRM();

        await expect(rmService.update(rm.slug, { suppliers: suppliers.map(row) }, ACTOR)).rejects.toMatchObject({
            details: [{ path: ["suppliers"], message: "Maksimal 5 supplier untuk bahan baku ini" }],
        });
    });

    test("AC6: an RM with 7 links saves the same 7 suppliers, and 7 with one replaced, and refuses 8", async () => {
        const suppliers = await createSuppliers(9);
        const rm = await createTestRM();
        await storeLinks(rm.id, suppliers.slice(0, 7));

        await rmService.update(rm.slug, { suppliers: suppliers.slice(0, 7).map(row) }, ACTOR);
        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.slice(0, 7).map((supplier) => supplier.id));

        await rmService.update(rm.slug, { suppliers: suppliers.slice(1, 8).map(row) }, ACTOR);
        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.slice(1, 8).map((supplier) => supplier.id));

        await expect(rmService.update(rm.slug, { suppliers: suppliers.slice(1, 9).map(row) }, ACTOR)).rejects.toMatchObject(LIMIT_ERROR(7));
        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.slice(1, 8).map((supplier) => supplier.id));
    });

    test("AC7: after an RM with 7 links is saved with 4, a later save with 6 is refused", async () => {
        const suppliers = await createSuppliers(7);
        const rm = await createTestRM();
        await storeLinks(rm.id, suppliers);

        await rmService.update(rm.slug, { suppliers: suppliers.slice(0, 4).map(row) }, ACTOR);
        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.slice(0, 4).map((supplier) => supplier.id));

        await expect(rmService.update(rm.slug, { suppliers: suppliers.slice(0, 6).map(row) }, ACTOR)).rejects.toMatchObject(LIMIT_ERROR(5));
        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.slice(0, 4).map((supplier) => supplier.id));
    });

    test("the limit counts distinct suppliers: a supplier sent twice is one link", async () => {
        const suppliers = await createSuppliers(5);
        const rm = await createTestRM();

        await rmService.update(rm.slug, { suppliers: [...suppliers.map(row), row(suppliers[0]!)] }, ACTOR);

        expect(await linkedSupplierIds(rm.id)).toEqual(suppliers.map((supplier) => supplier.id));
    });

    test("an inline supplier of a refused request is not created", async () => {
        const suppliers = await createSuppliers(5);
        const rm = await createTestRM();
        const inline = { supplier: { name: "RM-Supp-Limit-Inline", country: "ID" }, unit_price: 1000, currency: "IDR" as const };

        await expect(rmService.update(rm.slug, { suppliers: [...suppliers.map(row), inline] }, ACTOR)).rejects.toMatchObject(LIMIT_ERROR(5));

        expect(await prisma.supplier.count({ where: { name: "RM-Supp-Limit-Inline" } })).toBe(0);
    });
});
