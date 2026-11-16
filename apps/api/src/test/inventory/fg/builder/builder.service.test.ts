import { test, expect, describe, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { resetDatabase } from "../../../setup.js";
import * as builderService from "../../../../modules/application/inventory/fg/builder/builder.service.js";

import * as supplierQueue from "../../../../modules/application/suppliers/sheet/sheet.queue.js";
import { createRmItem } from "../../../purchase/purchase-item.fixture.js";

// Plan T16 (N9): the FG builder service on the item master. The builder creates one FG item (one role);
// the pair fields are gone (IM2), so the old paired-RM cases are replaced by the item cases below.

const ACTOR = "tester@example.com";

const baseFG = {
    sku: "FG_PX_100",
    name: "Parfum X 100ml",
    size: 100,
    gender: "UNISEX" as const,
    status: "ACTIVE" as const,
    unit: "PCS",
};

const counts = async () => ({
    items: await prisma.item.count(),
    fgRoles: await prisma.finishGoodDetail.count(),
    rmRoles: await prisma.rawMaterialDetail.count(),
    recipes: await prisma.fGRecipe.count(),
    recipeItems: await prisma.fGRecipeItem.count(),
    links: await prisma.supplierMaterial.count(),
});

beforeEach(async () => {
    await resetDatabase();
});

// Other inventory suites assume the item tables are empty between files and only clean their own
// prefixed rows. This file writes arbitrary rows, so it must not leave residue for the next file.
afterAll(async () => {
    await resetDatabase();
});

describe("builder.create — success paths", () => {
    test("creates a plain FG item with no recipe: one FG role, no RM role, SKU in the registry", async () => {
        const res = await builderService.create({ fg: baseFG }, ACTOR);

        expect(res.recipe_item_count).toBe(0);
        expect(res.created_rm_slugs).toEqual([]);
        expect(await counts()).toMatchObject({ items: 1, fgRoles: 1, rmRoles: 0, recipes: 0 });
        const item = await prisma.item.findUniqueOrThrow({ where: { sku: "FG_PX_100" }, include: { fg_detail: true, rm_detail: true } });
        expect(item.fg_detail).not.toBeNull();
        expect(item.rm_detail).toBeNull();
        expect(await prisma.itemSkuRegistry.count({ where: { sku: "FG_PX_100", item_id: item.id } })).toBe(1);
    });

    test("creates FG with a recipe of EXISTING materials", async () => {
        const unit = await prisma.unit.create({ data: { name: "LITER", slug: "liter" } });
        await createRmItem({ slug: "alkohol-96", sku: "ALK-96", name: "Alkohol 96%", unit_id: unit.id });

        const res = await builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "alkohol-96", quantity: 2, use_size_calc: false }] },
        }, ACTOR);

        expect(res.recipe_item_count).toBe(1);
        expect(res.created_rm_slugs).toEqual([]);
        expect(await prisma.fGRecipeItem.count()).toBe(1);
    });

    test("creates FG with a NEW material (RM role, SKU registered) and its supplier", async () => {
        const res = await builderService.create({
            fg: baseFG,
            recipe: {
                items: [{
                    mode: "NEW",
                    rm: {
                        sku: "ALK-NEW", name: "Alkohol 96%", unit: "LITER",
                        suppliers: [{ supplier: { name: "PT Kimia Jaya", country: "Indonesia" }, unit_price: 50000, currency: "IDR", is_preferred: true }],
                    },
                    quantity: 2, use_size_calc: false,
                }],
            },
        }, ACTOR);

        expect(res.created_rm_slugs).toHaveLength(1);
        expect(res.created_supplier_slugs).toHaveLength(1);
        expect(await counts()).toMatchObject({ items: 2, fgRoles: 1, rmRoles: 1, links: 1 });
        const material = await prisma.item.findUniqueOrThrow({ where: { sku: "ALK-NEW" }, include: { rm_detail: true } });
        expect(material.rm_detail).not.toBeNull();
        expect(await prisma.itemSkuRegistry.count({ where: { sku: "ALK-NEW" } })).toBe(1);
    });

    test("BR3: a NEW material stores its own link currency for one supplier", async () => {
        const supplier = await prisma.supplier.create({ data: { code: "SUP-FGB-CUR", name: "PT Dua Mata Uang", slug: "pt-dua-mata-uang", country: "Indonesia", currency: "IDR" } });

        await builderService.create({
            fg: baseFG,
            recipe: { items: [
                { mode: "NEW", rm: { sku: "ALK-A", name: "Alkohol 96%", unit: "LITER", suppliers: [{ supplier_slug: supplier.slug, unit_price: 50000, currency: "IDR" }] }, quantity: 2, use_size_calc: false },
                { mode: "NEW", rm: { sku: "BTL-B", name: "Botol", unit: "PCS", suppliers: [{ supplier_slug: supplier.slug, unit_price: 12.5, currency: "USD" }] }, quantity: 1, use_size_calc: false },
            ] },
        }, ACTOR);

        const links = await prisma.supplierMaterial.findMany({ where: { supplier_id: supplier.id }, include: { raw_material: true } });
        const byName = Object.fromEntries(links.map((link) => [link.raw_material.name, [link.currency, Number(link.unit_price)]]));
        expect(byName).toEqual({ "Botol": ["USD", 12.5], "Alkohol 96%": ["IDR", 50000] });
    });

    test("an is_others FG creates an FG item that is_others and no RM", async () => {
        await builderService.create({ fg: { ...baseFG, is_others: true } }, ACTOR);
        const item = await prisma.item.findUniqueOrThrow({ where: { sku: "FG_PX_100" } });
        expect(item.is_others).toBe(true);
        expect(await prisma.rawMaterialDetail.count()).toBe(0);
    });
});

describe("builder.create — rollback leaves nothing behind", () => {
    test("a duplicate SKU rolls everything back and answers 400 on fg.sku", async () => {
        await builderService.create({ fg: baseFG }, ACTOR);
        const before = await counts();

        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "NEW", rm: { sku: "ALK-DUP", name: "Alkohol", unit: "LITER" }, quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

        expect(await counts()).toEqual(before);
    });

    test("a NEW material SKU already held by another item rolls everything back", async () => {
        await createRmItem({ slug: "lain", sku: "TAKEN-1", name: "Lain" });
        const before = await counts();

        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "NEW", rm: { sku: "TAKEN-1", name: "Alkohol", unit: "LITER" }, quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });

        expect(await counts()).toEqual(before);
    });

    test("unknown EXISTING material rolls everything back", async () => {
        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "tidak-ada", quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");

        expect(await counts()).toMatchObject({ items: 0, fgRoles: 0, recipes: 0, recipeItems: 0, links: 0 });
    });

    test("an is_others EXISTING material is rejected and rolls back", async () => {
        await createRmItem({ slug: "rm-others", sku: "RM-OTH", name: "RM Others", is_others: true });
        const before = await counts();

        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "rm-others", quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow();

        expect(await counts()).toEqual(before);
    });

    test("an EXISTING material in Trash is rejected and rolls back", async () => {
        await createRmItem({ slug: "rm-hapus", sku: "RM-DEL", name: "RM Hapus", deleted_at: new Date() });
        const before = await counts();

        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "rm-hapus", quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow();

        expect(await counts()).toEqual(before);
    });

    test("an EXISTING item without the RM role (FG-only) is rejected and rolls back", async () => {
        await createRmItem({ slug: "fg-only-item", sku: "FG-ONLY", name: "FG Only", roles: ["FG"] });
        const before = await counts();

        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "fg-only-item", quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow();

        expect(await counts()).toEqual(before);
    });

    test("an unknown supplier slug rolls everything back", async () => {
        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [{ mode: "NEW", rm: { sku: "ALK-X", name: "Alkohol", unit: "LITER", suppliers: [{ supplier_slug: "tidak-ada", unit_price: 1000, currency: "IDR", is_preferred: false }] }, quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow();

        expect(await counts()).toMatchObject({ items: 0, fgRoles: 0, rmRoles: 0, recipes: 0, links: 0 });
    });
});

describe("builder.create — created supplier reporting", () => {
    test("reports only newly created suppliers, not reused ones", async () => {
        await prisma.supplier.create({
            data: { code: "SUP001", name: "PT Lama", slug: "pt-lama", country: "Indonesia" },
        });

        const res = await builderService.create({
            fg: baseFG,
            recipe: { items: [{
                mode: "NEW",
                rm: {
                    sku: "BTL-1", name: "Botol", unit: "PCS",
                    suppliers: [
                        { supplier_slug: "pt-lama", unit_price: 1000, currency: "IDR", is_preferred: false },
                        { supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 2000, currency: "IDR", is_preferred: true },
                    ],
                },
                quantity: 1, use_size_calc: false,
            }] },
        }, ACTOR);

        expect(res.created_supplier_slugs).toEqual(["pt-baru"]);
    });
});

describe("builder supplier sheet hooks", () => {
    const enqueue = spyOn(supplierQueue, "enqueueSupplierSheetSync");
    beforeEach(() => enqueue.mockClear());
    afterAll(() => enqueue.mockRestore());

    test("syncs each newly created supplier once, after commit, excluding reused suppliers", async () => {
        const checks: Promise<void>[] = [];
        enqueue.mockImplementation(({ supplierId }) => {
            const check = prisma.supplier.findUnique({ where: { id: supplierId } }).then((row) => {
                expect(row).not.toBeNull();
            });
            checks.push(check);
            return check;
        });
        await prisma.supplier.create({ data: { code: "SUP_OLD", slug: "old", name: "Old", country: "Indonesia" } });
        await builderService.create({
            fg: baseFG,
            recipe: { items: [
                { mode: "NEW", rm: { sku: "BTL-S1", name: "Bottle", unit: "PCS", suppliers: [{ supplier_slug: "old", unit_price: 1, currency: "IDR" }, { supplier: { name: "New", country: "Indonesia" }, unit_price: 2, currency: "IDR" }] }, quantity: 1 },
                { mode: "NEW", rm: { sku: "CAP-S2", name: "Cap", unit: "PCS", suppliers: [{ supplier: { name: "New", country: "Indonesia" }, unit_price: 2, currency: "IDR" }] }, quantity: 1 },
            ] },
        }, ACTOR);
        await Promise.all(checks);
        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ action: "upsert", slug: "new" }));
    });

    test("does not enqueue suppliers when the transaction rolls back", async () => {
        enqueue.mockResolvedValue(undefined);
        await expect(builderService.create({
            fg: baseFG,
            recipe: { items: [
                { mode: "NEW", rm: { sku: "BTL-S3", name: "Bottle", unit: "PCS", suppliers: [{ supplier: { name: "New", country: "Indonesia" }, unit_price: 1, currency: "IDR" }] }, quantity: 1 },
                { mode: "EXISTING", rm_slug: "missing", quantity: 1 },
            ] },
        }, ACTOR)).rejects.toThrow();
        expect(enqueue).not.toHaveBeenCalled();
        expect(await prisma.supplier.count()).toBe(0);
    });
});

describe("builder.create — master data hygiene", () => {
    test("blank unit falls back to PCS instead of creating an empty unit", async () => {
        await builderService.create({ fg: { ...baseFG, unit: "" } }, ACTOR);

        const item = await prisma.item.findUniqueOrThrow({ where: { sku: baseFG.sku }, include: { unit: true } });
        expect(item.unit?.name).toBe("PCS");
        expect(await prisma.unit.findFirst({ where: { slug: "" } })).toBeNull();
    });

    test("blank category stores null instead of creating an empty category", async () => {
        await builderService.create({ fg: { ...baseFG, category: "   " } }, ACTOR);

        const item = await prisma.item.findUniqueOrThrow({ where: { sku: baseFG.sku }, select: { category_id: true } });
        expect(item.category_id).toBeNull();
    });
});

describe("builder.create — transaction options", () => {
    // The Prisma client method cannot be spied cleanly (adapter + proxy), so the
    // option constant is asserted directly and a large batch proves the composite
    // interactive transaction still executes end-to-end.
    test("declares an explicit interactive-transaction timeout above the Prisma default", () => {
        expect(builderService.BUILDER_TRANSACTION_OPTIONS).toEqual({ timeout: 15_000, maxWait: 10_000 });
        expect(builderService.BUILDER_TRANSACTION_OPTIONS.timeout).toBeGreaterThan(5_000);
    });

    test("creates a large multi-material batch in one transaction", async () => {
        const items = Array.from({ length: 8 }, (_, index) => ({
            mode: "NEW" as const,
            rm: {
                sku: `BULK-${index}`,
                name: `Bulk Material ${index}`,
                unit: "PCS",
                suppliers: [{ supplier: { name: `Bulk Supplier ${index}`, country: "Indonesia" }, unit_price: 1000, currency: "IDR" as const }],
            },
            quantity: 1,
            use_size_calc: false,
        }));

        const res = await builderService.create({
            fg: { ...baseFG, sku: "FG_BULK_100" },
            recipe: { items },
        }, ACTOR);

        expect(res.created_rm_slugs).toHaveLength(8);
        expect(res.created_supplier_slugs).toHaveLength(8);
        expect(res.recipe_item_count).toBe(8);
        expect(await prisma.fGRecipeItem.count()).toBe(8);
    });
});
