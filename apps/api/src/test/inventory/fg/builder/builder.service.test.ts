import { test, expect, describe, beforeEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { resetDatabase } from "../../../setup.js";
import * as builderService from "../../../../modules/application/inventory/fg/builder/builder.service.js";

import * as supplierQueue from "../../../../modules/application/suppliers/sheet/sheet.queue.js";
import { givePairUnit } from "../../../fixtures/pair-unit.js";

const ACTOR = "tester@example.com";

const baseFG = {
    code: "FG_PX_100",
    name: "Parfum X 100ml",
    size: 100,
    gender: "UNISEX" as const,
    status: "ACTIVE" as const,
    unit: "PCS",
};

beforeEach(async () => {
    await resetDatabase();
});

// Other inventory suites (e.g. rm/stock) assume raw_materials is empty between
// files and only clean their own prefixed rows. This file writes arbitrary
// rows, so it must not leave residue for the next file.
afterAll(async () => {
    await resetDatabase();
});

describe("builder.create — success paths", () => {
    test("creates a plain FG with no RM and no recipe", async () => {
        const res = await builderService.create(
            { fg: baseFG, create_paired_rm: false }, ACTOR,
        );

        expect(res.paired_rm_slug).toBeNull();
        expect(res.recipe_item_count).toBe(0);
        expect(res.created_rm_slugs).toEqual([]);
        expect(await prisma.rawMaterial.count()).toBe(0);
        expect(await prisma.fGRecipe.count()).toBe(0);
    });

    test("creates FG with a recipe of EXISTING materials", async () => {
        const unit = await prisma.unit.create({ data: { name: "LITER", slug: "liter" } });
        await prisma.rawMaterial.create({
            data: { slug: "alkohol-96", name: "Alkohol 96%", unit_id: unit.id, is_others: false },
        });

        const res = await builderService.create({
            fg: baseFG,
            create_paired_rm: false,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "alkohol-96", quantity: 2, use_size_calc: false }] },
        }, ACTOR);

        expect(res.recipe_item_count).toBe(1);
        expect(res.created_rm_slugs).toEqual([]);
        expect(await prisma.fGRecipeItem.count()).toBe(1);
    });

    test("creates FG with a NEW material and its supplier", async () => {
        const res = await builderService.create({
            fg: baseFG,
            create_paired_rm: false,
            recipe: {
                items: [{
                    mode: "NEW",
                    rm: {
                        name: "Alkohol 96%", unit: "LITER",
                        suppliers: [{ supplier: { name: "PT Kimia Jaya", country: "Indonesia" }, unit_price: 50000, currency: "IDR", is_preferred: true }],
                    },
                    quantity: 2, use_size_calc: false,
                }],
            },
        }, ACTOR);

        expect(res.created_rm_slugs).toHaveLength(1);
        expect(res.created_supplier_slugs).toHaveLength(1);
        expect(await prisma.supplierMaterial.count()).toBe(1);
    });

    test("creates FG with a paired RM and the automatic 1:1 recipe", async () => {
        const res = await builderService.create(
            { fg: baseFG, create_paired_rm: true }, ACTOR,
        );

        expect(res.paired_rm_slug).not.toBeNull();
        expect(res.recipe_item_count).toBe(1);

        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
        const rm = await prisma.rawMaterial.findFirstOrThrow({
            where: { paired_fg_id: fg.id }, include: { unit: true, forecast_param: true },
        });

        expect(rm.name).toBe("Parfum X 100ml");
        expect(rm.barcode).toBe("FG_PX_100");
        expect(rm.unit?.name).toBe("PCS");
        expect(rm.is_others).toBe(false);
        expect(Number(rm.forecast_param?.z_value)).toBe(1.65);

        const item = await prisma.fGRecipeItem.findFirstOrThrow({ where: { rm_id: rm.id } });
        expect(Number(item.quantity)).toBe(1);
        expect(item.use_size_calc).toBe(false);
    });

    test("honours paired_rm_quantity on the 1:1 row", async () => {
        await builderService.create(
            { fg: baseFG, create_paired_rm: true, paired_rm_quantity: 2 }, ACTOR,
        );
        const item = await prisma.fGRecipeItem.findFirstOrThrow({});
        expect(Number(item.quantity)).toBe(2);
    });

    test("creates a paired RM with suppliers", async () => {
        const res = await builderService.create({
            fg: baseFG,
            create_paired_rm: true,
            paired_rm_suppliers: [
                { supplier: { name: "PT Beli Jadi", country: "Indonesia" }, unit_price: 120000, currency: "IDR", is_preferred: true },
            ],
        }, ACTOR);

        expect(res.created_supplier_slugs).toHaveLength(1);
        expect(await prisma.supplierMaterial.count()).toBe(1);
    });

    test("BR3: the paired RM row and a NEW material row store their own link currency for one supplier", async () => {
        const supplier = await prisma.supplier.create({ data: { code: "SUP-FGB-CUR", name: "PT Dua Mata Uang", slug: "pt-dua-mata-uang", country: "Indonesia", currency: "IDR" } });

        await builderService.create({
            fg: baseFG,
            create_paired_rm: true,
            paired_rm_suppliers: [{ supplier_slug: supplier.slug, unit_price: 12.5, currency: "USD", is_preferred: true }],
            recipe: { items: [{ mode: "NEW", rm: { name: "Alkohol 96%", unit: "LITER", suppliers: [{ supplier_slug: supplier.slug, unit_price: 50000, currency: "IDR" }] }, quantity: 2, use_size_calc: false }] },
        }, ACTOR);

        const links = await prisma.supplierMaterial.findMany({ where: { supplier_id: supplier.id }, include: { raw_material: true } });
        const byName = Object.fromEntries(links.map((link) => [link.raw_material.name, [link.currency, Number(link.unit_price)]]));
        expect(byName).toEqual({ "Parfum X 100ml": ["USD", 12.5], "Alkohol 96%": ["IDR", 50000] });
    });

    test("combines a paired RM with additional recipe materials", async () => {
        const unit = await prisma.unit.create({ data: { name: "LITER", slug: "liter" } });
        await prisma.rawMaterial.create({
            data: { slug: "alkohol-96", name: "Alkohol 96%", unit_id: unit.id, is_others: false },
        });

        const res = await builderService.create({
            fg: baseFG,
            create_paired_rm: true,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "alkohol-96", quantity: 2, use_size_calc: false }] },
        }, ACTOR);

        expect(res.recipe_item_count).toBe(2);
    });

    test("pairing works for an is_others FG", async () => {
        const res = await builderService.create(
            { fg: { ...baseFG, is_others: true }, create_paired_rm: true }, ACTOR,
        );
        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
        expect(fg.is_others).toBe(true);

        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });
        expect(rm.is_others).toBe(false);
        expect(res.paired_rm_slug).toBe(rm.slug);
    });
});

describe("builder.create — rollback leaves nothing behind", () => {
    const expectEmpty = async () => {
        expect(await prisma.finishGood.count()).toBe(0);
        expect(await prisma.rawMaterial.count()).toBe(0);
        expect(await prisma.fGRecipe.count()).toBe(0);
        expect(await prisma.fGRecipeItem.count()).toBe(0);
        expect(await prisma.supplierMaterial.count()).toBe(0);
    };

    test("duplicate FG code rolls everything back", async () => {
        await builderService.create({ fg: baseFG, create_paired_rm: false }, ACTOR);
        const before = await prisma.finishGood.count();

        await expect(
            builderService.create({ fg: baseFG, create_paired_rm: true }, ACTOR),
        ).rejects.toThrow();

        expect(await prisma.finishGood.count()).toBe(before);
        expect(await prisma.rawMaterial.count()).toBe(0);
    });

    test("paired RM barcode collision rolls everything back", async () => {
        const unit = await prisma.unit.create({ data: { name: "PCS2", slug: "pcs2" } });
        await prisma.rawMaterial.create({
            data: { slug: "lain", name: "Lain", barcode: "FG_PX_100", unit_id: unit.id },
        });

        await expect(
            builderService.create({ fg: baseFG, create_paired_rm: true }, ACTOR),
        ).rejects.toThrow("Kode produk sudah dipakai sebagai barcode RM lain");

        expect(await prisma.finishGood.count()).toBe(0);
        expect(await prisma.rawMaterial.count()).toBe(1); // only the pre-existing one
    });

    test("unknown EXISTING material rolls everything back", async () => {
        await expect(builderService.create({
            fg: baseFG, create_paired_rm: false,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "tidak-ada", quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");

        await expectEmpty();
    });

    test("is_others EXISTING material is rejected and rolls back", async () => {
        const unit = await prisma.unit.create({ data: { name: "LITER2", slug: "liter2" } });
        await prisma.rawMaterial.create({
            data: { slug: "rm-others", name: "RM Others", unit_id: unit.id, is_others: true },
        });

        await expect(builderService.create({
            fg: baseFG, create_paired_rm: false,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "rm-others", quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow();

        expect(await prisma.finishGood.count()).toBe(0);
    });

    test("soft-deleted EXISTING material is rejected and rolls back", async () => {
        const unit = await prisma.unit.create({ data: { name: "LITER3", slug: "liter3" } });
        await prisma.rawMaterial.create({
            data: { slug: "rm-hapus", name: "RM Hapus", unit_id: unit.id, is_others: false, deleted_at: new Date() },
        });

        await expect(builderService.create({
            fg: baseFG, create_paired_rm: false,
            recipe: { items: [{ mode: "EXISTING", rm_slug: "rm-hapus", quantity: 1, use_size_calc: false }] },
        }, ACTOR)).rejects.toThrow();

        expect(await prisma.finishGood.count()).toBe(0);
    });

    test("unknown supplier slug rolls everything back", async () => {
        await expect(builderService.create({
            fg: baseFG, create_paired_rm: true,
            paired_rm_suppliers: [{ supplier_slug: "tidak-ada", unit_price: 1000, currency: "IDR", is_preferred: false }],
        }, ACTOR)).rejects.toThrow();

        await expectEmpty();
    });
});

describe("FG-RM pair database invariant", () => {
    test("rejects attaching two raw materials to the same FG", async () => {
        const fg = await prisma.finishGood.create({
            data: { code: "PAIR-CONFLICT-FG", slug: "pair-conflict-fg", name: "Pair Conflict", updated_by: ACTOR },
        });
        const first = await prisma.rawMaterial.create({
            data: { slug: "pair-conflict-rm-1", name: "Pair Conflict RM 1", unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id },
        });
        const second = await prisma.rawMaterial.create({
            data: { slug: "pair-conflict-rm-2", name: "Pair Conflict RM 2" },
        });

        let rejected = false;
        try {
            await prisma.rawMaterial.update({ where: { id: second.id }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
        } catch {
            rejected = true;
        }
        expect(rejected).toBe(true);
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: first.id } })).paired_fg_id).toBe(fg.id);
    });
});

describe("builder.create — created supplier reporting", () => {
    test("reports only newly created suppliers, not reused ones", async () => {
        await prisma.supplier.create({
            data: { code: "SUP001", name: "PT Lama", slug: "pt-lama", country: "Indonesia" },
        });

        const res = await builderService.create({
            fg: baseFG,
            create_paired_rm: true,
            paired_rm_suppliers: [
                { supplier_slug: "pt-lama", unit_price: 1000, currency: "IDR", is_preferred: false },
                { supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 2000, currency: "IDR", is_preferred: true },
            ],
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
            fg: baseFG, create_paired_rm: true,
            paired_rm_suppliers: [
                { supplier_slug: "old", unit_price: 1, currency: "IDR" },
                { supplier: { name: "New", country: "Indonesia" }, unit_price: 1, currency: "IDR" },
            ],
            recipe: { items: [{ mode: "NEW", rm: { name: "Bottle", unit: "PCS", suppliers: [{ supplier: { name: "New", country: "Indonesia" }, unit_price: 2, currency: "IDR" }] }, quantity: 1 }] },
        }, ACTOR);
        await Promise.all(checks);
        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ action: "upsert", slug: "new" }));
    });

    test("does not enqueue suppliers when the transaction rolls back", async () => {
        enqueue.mockResolvedValue(undefined);
        await expect(builderService.create({ fg: baseFG, create_paired_rm: true,
            paired_rm_suppliers: [{ supplier: { name: "New", country: "Indonesia" }, unit_price: 1, currency: "IDR" }],
            recipe: { items: [{ mode: "EXISTING", rm_slug: "missing", quantity: 1 }] },
        }, ACTOR)).rejects.toThrow();
        expect(enqueue).not.toHaveBeenCalled();
        expect(await prisma.supplier.count()).toBe(0);
    });
});

describe("builder.create — master data hygiene", () => {
    test("blank unit falls back to PCS instead of creating an empty unit", async () => {
        await builderService.create({ fg: { ...baseFG, unit: "" }, create_paired_rm: false }, ACTOR);

        const fg = await prisma.finishGood.findUniqueOrThrow({
            where: { code: baseFG.code },
            include: { unit: true },
        });
        expect(fg.unit?.name).toBe("PCS");
        expect(await prisma.unit.findFirst({ where: { slug: "" } })).toBeNull();
    });

    test("blank category stores null instead of creating an empty category", async () => {
        await builderService.create({ fg: { ...baseFG, category: "   " }, create_paired_rm: false }, ACTOR);

        const fg = await prisma.finishGood.findUniqueOrThrow({
            where: { code: baseFG.code },
            select: { category_id: true },
        });
        expect(fg.category_id).toBeNull();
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
                name: `Bulk Material ${index}`,
                unit: "PCS",
                suppliers: [{ supplier: { name: `Bulk Supplier ${index}`, country: "Indonesia" }, unit_price: 1000, currency: "IDR" as const }],
            },
            quantity: 1,
            use_size_calc: false,
        }));

        const res = await builderService.create({
            fg: { ...baseFG, code: "FG_BULK_100" },
            create_paired_rm: false,
            recipe: { items },
        }, ACTOR);

        expect(res.created_rm_slugs).toHaveLength(8);
        expect(res.created_supplier_slugs).toHaveLength(8);
        expect(res.recipe_item_count).toBe(8);
        expect(await prisma.fGRecipeItem.count()).toBe(8);
    });
});
