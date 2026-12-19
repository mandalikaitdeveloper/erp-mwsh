import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { compareExports } from "../../../../scripts/item-gate/compare.js";
import type { GateExport } from "../../../../scripts/item-gate/index.js";
import { GateRefusal } from "../../../../scripts/item-gate/allow-list.js";
import { DATA_GROUPS, exportData, readRmIdsBySlug, runDataExport, withExportTransaction, type DataExport, type DataGroup, type DataRow } from "../../../../scripts/item-gate/export-data.js";
import {
    cleanupLegacyFixtures, createChannel, createFg, createFgCategory, createFgIssuance, createFgStock, createPair, createRm, createRmCategory,
    createRmIssuance, createRmStock, createSupplier, createSupplierMaterial, createWarehouse, cutoverMonthDate, fixtureUnit,
} from "../item-migration/legacy-fixture.js";

const PREFIX = "GATE-";

const made = {
    items: [] as string[], categories: [] as number[], sizes: [] as number[],
    pos: [] as string[], workOrders: [] as number[],
};

async function cleanupGate(): Promise<void> {
    await prisma.rmAnchorGroupItem.deleteMany({ where: { group: { name: { startsWith: PREFIX } } } });
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { id: { in: made.workOrders } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: made.pos } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: made.pos } } });
    await prisma.itemStockBalance.deleteMany({ where: { item_id: { in: made.items } } });
    await prisma.itemIssuance.deleteMany({ where: { item_id: { in: made.items } } });
    await prisma.productionRecipe.deleteMany({ where: { item_id: { in: made.items } } });
    await prisma.itemSupplier.deleteMany({ where: { item_id: { in: made.items } } });
    await prisma.item.deleteMany({ where: { id: { in: made.items } } });
    await prisma.itemCategory.deleteMany({ where: { id: { in: made.categories } } });
    await prisma.finishGoodSize.deleteMany({ where: { id: { in: made.sizes } } });
    for (const list of Object.values(made)) list.length = 0;
}

beforeEach(async () => { await cleanupGate(); await cleanupLegacyFixtures(); });
afterEach(async () => { await cleanupGate(); await cleanupLegacyFixtures(); });

const gateRows = (data: DataExport, group: DataGroup) => data.groups[group].filter((row) => String(row.sku).startsWith(PREFIX));

// Side A rows also carry their source (src_*); the compare step uses it for the mapping and never compares it.
const withoutSource = (rows: DataRow[]): DataRow[] => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => !/(^|_)src_(type|id)$/.test(column))));

/** One fixture in both worlds: the legacy rows (side A) and the rows the script would write (side B). */
async function buildFixture() {
    const unitId = await fixtureUnit();
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: unitId } });
    const month = await cutoverMonthDate();
    const warehouse = await createWarehouse();
    const channel = await createChannel(`${PREFIX}CH`);
    const supplierId = await createSupplier(`${PREFIX}S1`);
    const size = await prisma.finishGoodSize.create({ data: { size: 910_001 } });
    made.sizes.push(size.id);
    const fgCategory = await createFgCategory("GATE Cat FG");
    const rmCategory = await createRmCategory("GATE Cat RM");

    // Legacy world: a paired FG (its RM twin is the paired RM) and one unpaired RM.
    const fg = await createFg({ code: `${PREFIX}FG1`, category_id: fgCategory, unit_id: unitId });
    await prisma.finishGood.update({ where: { id: fg.id }, data: { size_id: size.id } });
    const pairedRm = await createRm({ barcode: `${PREFIX}FG1`, paired_fg_id: fg.id, category_id: rmCategory, unit_id: unitId });
    const rm = await createRm({ barcode: `${PREFIX}RM1`, category_id: rmCategory, unit_id: unitId });
    await prisma.rawMaterial.update({ where: { id: rm.id }, data: { min_stock: 4 } });
    await createFgStock(fg.id, warehouse, 5, month);
    await createRmStock(pairedRm.id, warehouse, 2, month);
    await createRmStock(rm.id, warehouse, 10, month);
    await createRmStock(rm.id, warehouse, 1, month, "REJECT");
    await createFgIssuance(fg.id, channel, 2026, 11, 3);
    await createRmIssuance(rm.id, channel, 2026, 11, 4);
    await createSupplierMaterial(rm.id, supplierId, true, 1500);
    await createSupplierMaterial(pairedRm.id, supplierId, true, 700);
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: [{ rm_id: rm.id, quantity: 0.5 }, { rm_id: rm.id, quantity: 2, use_size_calc: true }] } } });

    // Item world: the same data on item tables.
    const itemCategoryFg = await prisma.itemCategory.create({ data: { slug: `${PREFIX}ic-fg`, name: "GATE Cat FG" } });
    const itemCategoryRm = await prisma.itemCategory.create({ data: { slug: `${PREFIX}ic-rm`, name: "GATE Cat RM" } });
    made.categories.push(itemCategoryFg.id, itemCategoryRm.id);
    const itemFg = await prisma.item.create({
        data: { sku: `${PREFIX}FG1`, type: "FG", name: fg.name, category_id: itemCategoryFg.id, unit_id: unitId, size_id: size.id, gender: "UNISEX", status: "ACTIVE" },
    });
    const itemRm = await prisma.item.create({
        data: { sku: `${PREFIX}RM1`, type: "RM", name: rm.name, category_id: itemCategoryRm.id, unit_id: unitId, min_stock: 4, status: "ACTIVE" },
    });
    made.items.push(itemFg.id, itemRm.id);
    await prisma.itemStockBalance.createMany({
        data: [
            { item_id: itemFg.id, item_type: "FG", warehouse_id: warehouse, stock_condition: "GOOD", qty: 7 },
            { item_id: itemRm.id, item_type: "RM", warehouse_id: warehouse, stock_condition: "GOOD", qty: 10 },
            { item_id: itemRm.id, item_type: "RM", warehouse_id: warehouse, stock_condition: "REJECT", qty: 1 },
        ],
    });
    await prisma.itemIssuance.createMany({
        data: [
            { item_id: itemFg.id, item_type: "FG", channel_id: channel, year: 2026, month: 11, qty: 3, created_by: "gate-test" },
            { item_id: itemRm.id, item_type: "RM", channel_id: channel, year: 2026, month: 11, qty: 4, created_by: "gate-test" },
        ],
    });
    await prisma.itemSupplier.createMany({
        data: [
            { item_id: itemRm.id, supplier_id: supplierId, unit_price: 1500, currency: "IDR", is_preferred: true },
            { item_id: itemFg.id, supplier_id: supplierId, unit_price: 700, currency: "IDR", is_preferred: true },
        ],
    });
    await prisma.productionRecipe.create({
        data: {
            item_id: itemFg.id, item_type: "FG", created_by: "gate-test",
            lines: { create: [{ component_item_id: itemRm.id, quantity: 0.5 }, { component_item_id: itemRm.id, quantity: 2, use_size_calc: true }] },
        },
    });

    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po1`, po_number: `${PREFIX}PO1`, supplier_id: supplierId, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
            po_date: new Date("2026-12-01"), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: "gate-test", updated_by: "gate-test",
        },
    });
    made.pos.push(po.id);
    const received = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po2`, po_number: `${PREFIX}PO2`, supplier_id: supplierId, source: "MANUAL", status: "RECEIVED", currency: "IDR", exchange_rate: 1,
            po_date: new Date("2026-12-01"), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: "gate-test", updated_by: "gate-test",
        },
    });
    made.pos.push(received.id);
    // CHECK purchase_order_items_owner_check: a line holds rm_id or item_id, never both. Side A reads the rm_id lines,
    // side B the item_id lines (which carry a unit and a 1/1 ratio, CHECK purchase_order_items_item_unit_check).
    const rmLine = (poId: string, rmId: string, slug: string, qty: number) => ({
        slug, po_id: poId, rm_id: rmId, rm_name_snapshot: "snap", ordered_qty: qty, unit_price: 10,
    });
    const itemLine = (poId: string, itemId: string, itemType: "FG" | "RM", slug: string, qty: number) => ({
        slug, po_id: poId, item_id: itemId, item_type: itemType, unit_id: unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
        rm_name_snapshot: "snap", ordered_qty: qty, unit_price: 10,
    });
    await prisma.purchaseOrderItem.createMany({
        data: [
            rmLine(po.id, rm.id, `${PREFIX}l1`, 12),
            rmLine(po.id, pairedRm.id, `${PREFIX}l2`, 6),
            rmLine(received.id, rm.id, `${PREFIX}l3`, 99),
            itemLine(po.id, itemRm.id, "RM", `${PREFIX}l4`, 12),
            itemLine(po.id, itemFg.id, "FG", `${PREFIX}l5`, 6),
            itemLine(received.id, itemRm.id, "RM", `${PREFIX}l6`, 99),
        ],
    });
    // CHECK rm_work_orders_owner_check: one owner per row, as for the lines above.
    const workOrderRm = await prisma.rMWorkOrder.create({
        data: { rm_id: rm.id, month: 1, year: 2027, quantity: 25, status: "DRAFT", created_by: "gate-test" },
    });
    const workOrderItem = await prisma.rMWorkOrder.create({
        data: { item_id: itemRm.id, item_type: "RM", month: 1, year: 2027, quantity: 25, status: "DRAFT", created_by: "gate-test" },
    });
    made.workOrders.push(workOrderRm.id, workOrderItem.id);

    return { itemFg, itemRm, warehouse, rm, pairedRm };
}

describe("withExportTransaction (AB6, N5)", () => {
    test("a write inside the export transaction fails", async () => {
        await expect(
            withExportTransaction(prisma, (tx) => tx.$executeRaw`UPDATE units SET name = name WHERE false`),
        ).rejects.toThrow(/read-only/i);
    });

    test("a read inside the export transaction works", async () => {
        const rows = await withExportTransaction(prisma, (tx) => tx.$queryRaw<Array<{ ro: string }>>`SELECT current_setting('transaction_read_only') AS ro`);
        expect(rows[0]!.ro).toBe("on");
    });
});

describe("exportData: recipe line unit ratios of side B (d1-F2)", () => {
    test("lists a converted line with its ratio to the item unit; a line with no unit and side A list nothing", async () => {
        const suffix = crypto.randomUUID().slice(0, 8);
        const base = await prisma.unit.create({ data: { slug: `gate-base-${suffix}`, name: `GATE Base ${suffix}` } });
        const pack = await prisma.unit.create({ data: { slug: `gate-pack-${suffix}`, name: `GATE Pack ${suffix}` } });
        const conversion = await prisma.unitConversion.create({
            data: { name: `GATE-CONV ${suffix}`, base_unit_id: base.id, levels: { create: [{ parent_unit_id: base.id, parent_quantity: 12, child_unit_id: pack.id, child_quantity: 1 }] } },
        });
        const category = await prisma.itemCategory.create({ data: { slug: `${PREFIX}ic-ratio-${suffix}`, name: `GATE Cat ${suffix}` } });
        made.categories.push(category.id);
        const size = await prisma.finishGoodSize.create({ data: { size: 910_100 + Math.floor(Math.random() * 80_000) } });
        made.sizes.push(size.id);
        try {
            const fg = await prisma.item.create({ data: { sku: `${PREFIX}RFG-${suffix}`, type: "FG", name: "fg", category_id: category.id, unit_id: base.id, size_id: size.id, gender: "UNISEX", status: "ACTIVE" } });
            const converted = await prisma.item.create({ data: { sku: `${PREFIX}RCV-${suffix}`, type: "RM", name: "rm", category_id: category.id, unit_id: base.id, unit_conversion_id: conversion.id, status: "ACTIVE" } });
            const plain = await prisma.item.create({ data: { sku: `${PREFIX}RPL-${suffix}`, type: "RM", name: "rm", category_id: category.id, unit_id: base.id, status: "ACTIVE" } });
            made.items.push(fg.id, converted.id, plain.id);
            const recipe = await prisma.productionRecipe.create({
                data: {
                    item_id: fg.id, item_type: "FG", created_by: "gate-test",
                    lines: { create: [{ component_item_id: converted.id, quantity: 1, unit_id: pack.id }, { component_item_id: plain.id, quantity: 3 }] },
                },
                include: { lines: true },
            });
            const convertedLine = recipe.lines.find((line) => line.component_item_id === converted.id)!;

            const b = await withExportTransaction(prisma, (tx) => exportData(tx, "B"));
            const a = await withExportTransaction(prisma, (tx) => exportData(tx, "A"));

            expect(b.recipe_line_ratios.filter((row) => row.sku === fg.sku)).toEqual([{ line_id: String(convertedLine.id), sku: fg.sku, component_sku: converted.sku, n: "12", d: "1" }]);
            // The recipe_lines row of the same line carries the same id, so the ratio matches its own line.
            expect(b.groups.recipe_lines.filter((row) => row.sku === fg.sku && row.component_sku === converted.sku).map((row) => row.line_id)).toEqual([String(convertedLine.id)]);
            expect(a.recipe_line_ratios).toEqual([]);
        } finally {
            await prisma.productionRecipe.deleteMany({ where: { item_id: { in: made.items } } });
            await prisma.item.deleteMany({ where: { id: { in: made.items } } });
            await prisma.unitConversion.deleteMany({ where: { id: conversion.id } });
            await prisma.unit.deleteMany({ where: { id: { in: [base.id, pack.id] } } });
        }
    });
});

describe("runDataExport (AB6)", () => {
    test("refuses a database that is not on the allow list before it connects", async () => {
        await expect(runDataExport("postgresql://u:p@localhost:5432/flamboyan_prod", "A")).rejects.toThrow(GateRefusal);
    });

    test("exports through its own connection when the database is allowed", async () => {
        const url = process.env.DATABASE_URL!;
        const name = decodeURIComponent(new URL(url).pathname.slice(1));
        const data = await runDataExport(url, "A", [name]);
        expect(data.side).toBe("A");
        expect(Object.keys(data.groups).sort()).toEqual([...DATA_GROUPS].sort());
    });
});

describe("exportData: side A (legacy tables) equals side B (item tables) for one fixture", () => {
    test("every data group of BR20 gives the same rows per SKU", async () => {
        await buildFixture();

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        for (const group of DATA_GROUPS) {
            // `line_id` is a side B only column (the recipe line id for the X1 ratio), so it is not part of the parity.
            expect({ group, rows: withoutSource(gateRows(a, group)) }).toEqual({ group, rows: gateRows(b, group).map(({ line_id: _lineId, ...row }) => row) });
        }
    });

    test("Q2: side A rows carry the source type, and an unpaired RM row also carries its id; a paired RM row is an FG row", async () => {
        const { rm } = await buildFixture();

        const a = await withExportTransaction(prisma, (tx) => exportData(tx, "A"));

        expect(gateRows(a, "master").map((row) => [row.sku, row.src_type, row.src_id])).toEqual([[`${PREFIX}FG1`, "FG", null], [`${PREFIX}RM1`, "RM", rm.id]]);
        expect(gateRows(a, "stock").map((row) => [row.sku, row.src_type, row.src_id])).toEqual([
            [`${PREFIX}FG1`, "FG", null], [`${PREFIX}RM1`, "RM", rm.id], [`${PREFIX}RM1`, "RM", rm.id],
        ]);
        expect(gateRows(a, "suppliers").map((row) => [row.sku, row.src_type, row.src_id])).toEqual([[`${PREFIX}FG1`, "FG", null], [`${PREFIX}RM1`, "RM", rm.id]]);
        expect(gateRows(a, "open_po_lines").map((row) => [row.sku, row.src_type, row.src_id])).toEqual([[`${PREFIX}FG1`, "FG", null], [`${PREFIX}RM1`, "RM", rm.id]]);
        expect(gateRows(a, "work_orders").map((row) => [row.sku, row.src_type, row.src_id])).toEqual([[`${PREFIX}RM1`, "RM", rm.id]]);
        expect(gateRows(a, "issuance").map((row) => [row.sku, row.src_type, row.src_id])).toEqual(expect.arrayContaining([[`${PREFIX}FG1`, "FG", null]]));
        for (const row of gateRows(a, "recipe_lines")) {
            expect([row.src_type, row.src_id]).toEqual(["FG", null]);
            expect([row.component_src_type, row.component_src_id]).toEqual(row.component_sku === `${PREFIX}RM1` ? ["RM", rm.id] : ["FG", null]);
        }
    });

    test("Q2a: an unpaired RM with a NULL or blank barcode stays in every side A data group, with an empty-or-blank SKU, src_type RM, and its id", async () => {
        const unitId = await fixtureUnit();
        const month = await cutoverMonthDate();
        const warehouse = await createWarehouse();
        const channel = await createChannel(`${PREFIX}CH`);
        const supplierId = await createSupplier(`${PREFIX}S1`);
        const fgCategory = await createFgCategory("GATE Cat FG");
        const rmCategory = await createRmCategory("GATE Cat RM");
        const fg = await createFg({ code: `${PREFIX}FGQ`, category_id: fgCategory, unit_id: unitId });
        const nullRm = await createRm({ barcode: null, category_id: rmCategory, unit_id: unitId });
        const blankRm = await createRm({ barcode: "   ", category_id: rmCategory, unit_id: unitId });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: `${PREFIX}poq`, po_number: `${PREFIX}POQ`, supplier_id: supplierId, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
                po_date: new Date("2026-12-01"), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
                created_by: "gate-test", updated_by: "gate-test",
            },
        });
        made.pos.push(po.id);
        const rms = [nullRm, blankRm];
        for (const [index, rm] of rms.entries()) {
            await createRmStock(rm.id, warehouse, 3, month);
            await createRmIssuance(rm.id, channel, 2026, 11, 2);
            await createSupplierMaterial(rm.id, supplierId, true, 900);
            await prisma.purchaseOrderItem.create({ data: { slug: `${PREFIX}lq${index}`, po_id: po.id, rm_id: rm.id, rm_name_snapshot: "snap", ordered_qty: 5, unit_price: 10 } });
            const workOrder = await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: 1, year: 2027, quantity: 8, status: "DRAFT", created_by: "gate-test" } });
            made.workOrders.push(workOrder.id);
        }
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: rms.map((rm) => ({ rm_id: rm.id, quantity: 1 })) } } });

        const a = await withExportTransaction(prisma, (tx) => exportData(tx, "A"));

        const expectedSku = new Map([[nullRm.id, ""], [blankRm.id, "   "]]);
        for (const group of ["master", "stock", "issuance", "suppliers", "open_po_lines", "work_orders"] as const) {
            const found = a.groups[group].filter((row) => expectedSku.has(String(row.src_id)));
            expect({ group, rows: found.map((row) => [row.src_id, row.sku, row.src_type]).sort() }).toEqual({
                group, rows: rms.map((rm) => [rm.id, expectedSku.get(rm.id), "RM"]).sort(),
            });
        }
        const lines = gateRows(a, "recipe_lines").filter((row) => expectedSku.has(String(row.component_src_id)));
        expect(lines.map((row) => [row.component_src_id, row.component_sku, row.component_src_type]).sort()).toEqual(
            rms.map((rm) => [rm.id, expectedSku.get(rm.id), "RM"]).sort(),
        );
    });

    test("each group holds the rows of the fixture (the equal check is not empty)", async () => {
        await buildFixture();

        const a = await withExportTransaction(prisma, (tx) => exportData(tx, "A"));

        expect(gateRows(a, "master").map((row) => [row.sku, row.type])).toEqual([[`${PREFIX}FG1`, "FG"], [`${PREFIX}RM1`, "RM"]]);
        // The paired RM stock joins the FG SKU and adds up: 5 + 2.
        expect(gateRows(a, "stock").map((row) => [row.sku, row.condition, row.qty])).toEqual([
            [`${PREFIX}FG1`, "GOOD", "7.00"], [`${PREFIX}RM1`, "GOOD", "10.00"], [`${PREFIX}RM1`, "REJECT", "1.00"],
        ]);
        expect(gateRows(a, "issuance")).toHaveLength(2);
        expect(gateRows(a, "recipe_lines")).toHaveLength(2);
        expect(gateRows(a, "suppliers").map((row) => row.sku)).toEqual([`${PREFIX}FG1`, `${PREFIX}RM1`]);
        // The RECEIVED PO line (99) is not an open line.
        expect(gateRows(a, "open_po_lines").map((row) => [row.sku, row.ordered_qty])).toEqual([[`${PREFIX}FG1`, "6.00"], [`${PREFIX}RM1`, "12.00"]]);
        expect(gateRows(a, "work_orders").map((row) => [row.sku, row.quantity])).toEqual([[`${PREFIX}RM1`, "25.00"]]);
    });

    test("side A lists the FG SKU of the live paired RM, and the unpaired RM is not listed; side B lists none", async () => {
        await buildFixture();

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        expect(a.paired_fg_skus.filter((sku) => sku.startsWith(PREFIX))).toEqual([`${PREFIX}FG1`]);
        expect(b.paired_fg_skus).toEqual([]);
    });

    test("q2-F2: side A lists each paired RM with its id, barcode, and FG SKU; side B lists none", async () => {
        const { pairedRm } = await buildFixture();

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        expect(a.paired_rms.filter((row) => row.fg_sku.startsWith(PREFIX))).toEqual([{ rm_id: pairedRm.id, barcode: `${PREFIX}FG1`, fg_sku: `${PREFIX}FG1` }]);
        expect(b.paired_rms).toEqual([]);
    });

    test("T8g: side A lists each member of a frozen anchor group with its yield, anchor SKU, and KG per sheet; the anchor row is not listed; side B lists none", async () => {
        const unitId = await fixtureUnit();
        const fgCategory = await createFgCategory("GATE Cat FG anchor");
        const rmCategory = await createRmCategory("GATE Cat RM anchor");
        const fg = await createFg({ code: `${PREFIX}KTM`, category_id: fgCategory, unit_id: unitId });
        const member = await createRm({ barcode: `${PREFIX}KTM`, paired_fg_id: fg.id, category_id: rmCategory, unit_id: unitId });
        const anchor = await createRm({ barcode: `${PREFIX}KA`, category_id: rmCategory, unit_id: unitId });
        await prisma.rmAnchorGroup.create({
            data: {
                name: `${PREFIX}GROUP`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: "0.244389231",
                items: { create: [
                    { rm_id: anchor.id, role: "ANCHOR" },
                    { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: "144" },
                ] },
            },
        });

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        expect(a.anchor_members.filter((row) => row.sku.startsWith(PREFIX))).toEqual([
            { sku: `${PREFIX}KTM`, anchor_sku: `${PREFIX}KA`, anchor_src_id: anchor.id, yield: "144.000000", kg_per_sheet: "0.244389231" },
        ]);
        expect(b.anchor_members).toEqual([]);
    });

    test("T8h: lists the outstanding open PO of every RM on side A and of every item on side B, in one transaction; a closed PO is not listed", async () => {
        const unitId = await fixtureUnit();
        const fgCategory = await createFgCategory("GATE Cat FG open");
        const rmCategory = await createRmCategory("GATE Cat RM open");
        const supplierId = await createSupplier(`${PREFIX}S1`);
        const fg = await createFg({ code: `${PREFIX}KTO`, category_id: fgCategory, unit_id: unitId });
        const member = await createRm({ barcode: `${PREFIX}KTO`, paired_fg_id: fg.id, category_id: rmCategory, unit_id: unitId });
        const anchor = await createRm({ barcode: `${PREFIX}KAO`, category_id: rmCategory, unit_id: unitId });
        const loose = await createRm({ barcode: `${PREFIX}LOOSE`, category_id: rmCategory, unit_id: unitId });
        await prisma.rmAnchorGroup.create({
            data: {
                name: `${PREFIX}GROUP-O`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: "0.25",
                items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: "100" }] },
            },
        });
        const itemCategory = await prisma.itemCategory.create({ data: { slug: `${PREFIX}ic-open`, name: "GATE Cat open" } });
        made.categories.push(itemCategory.id);
        const size = await prisma.finishGoodSize.create({ data: { size: 910_002 } });
        made.sizes.push(size.id);
        const fgFields = { type: "FG" as const, category_id: itemCategory.id, unit_id: unitId, size_id: size.id, gender: "UNISEX" as const, status: "ACTIVE" as const };
        const flagged = await prisma.item.create({ data: { ...fgFields, sku: `${PREFIX}KTO`, name: "flagged", plan_purchase: true } });
        const unflagged = await prisma.item.create({ data: { ...fgFields, sku: `${PREFIX}KTU`, name: "unflagged" } });
        made.items.push(flagged.id, unflagged.id);
        const newPo = async (slug: string, status: "ORDERED" | "RECEIVED") => {
            const po = await prisma.purchaseOrder.create({
                data: {
                    slug: `${PREFIX}${slug}`, po_number: `${PREFIX}${slug.toUpperCase()}`, supplier_id: supplierId, source: "MANUAL", status, currency: "IDR", exchange_rate: 1,
                    po_date: new Date("2026-12-01"), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
                    created_by: "gate-test", updated_by: "gate-test",
                },
            });
            made.pos.push(po.id);
            return po;
        };
        const open = await newPo("poo1", "ORDERED");
        const closed = await newPo("poo2", "RECEIVED");
        const itemLine = (poId: string, itemId: string, slug: string, qty: number) => ({
            slug, po_id: poId, item_id: itemId, item_type: "FG" as const, unit_id: unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_name_snapshot: "snap", ordered_qty: qty, unit_price: 10,
        });
        await prisma.purchaseOrderItem.createMany({
            data: [
                { slug: `${PREFIX}lo1`, po_id: open.id, rm_id: member.id, rm_name_snapshot: "snap", ordered_qty: 40, unit_price: 10 },
                { slug: `${PREFIX}lo2`, po_id: closed.id, rm_id: member.id, rm_name_snapshot: "snap", ordered_qty: 99, unit_price: 10 },
                itemLine(open.id, flagged.id, `${PREFIX}lo3`, 40),
                itemLine(open.id, unflagged.id, `${PREFIX}lo4`, 7),
                { slug: `${PREFIX}lo5`, po_id: open.id, rm_id: loose.id, rm_name_snapshot: "snap", ordered_qty: 25, unit_price: 10 },
            ],
        });

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        // Side A names the source like the data groups: a paired RM by its FG SKU, an RM with no FG by its barcode and RM id (the mapping key).
        expect(a.open_po_outstanding.filter((row) => row.sku.startsWith(PREFIX))).toEqual([
            { sku: `${PREFIX}KTO`, quantity: "40", src_type: "FG", src_id: null },
            { sku: `${PREFIX}LOOSE`, quantity: "25", src_type: "RM", src_id: loose.id },
        ]);
        expect(b.open_po_outstanding.filter((row) => row.sku.startsWith(PREFIX))).toEqual([
            { sku: `${PREFIX}KTO`, quantity: "40" },
            { sku: `${PREFIX}KTU`, quantity: "7" },
        ]);
    });

    test("security finding 4: an item or RM in Trash with an open PO line adds nothing to the outstanding open PO of either side", async () => {
        const unitId = await fixtureUnit();
        const fgCategory = await createFgCategory("GATE Cat FG trash");
        const rmCategory = await createRmCategory("GATE Cat RM trash");
        const supplierId = await createSupplier(`${PREFIX}S2`);
        const fg = await createFg({ code: `${PREFIX}KTD`, category_id: fgCategory, unit_id: unitId });
        const member = await createRm({ barcode: `${PREFIX}KTD`, paired_fg_id: fg.id, category_id: rmCategory, unit_id: unitId });
        const anchor = await createRm({ barcode: `${PREFIX}KAD`, category_id: rmCategory, unit_id: unitId });
        await prisma.rmAnchorGroup.create({
            data: {
                name: `${PREFIX}GROUP-D`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: "0.25",
                items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: "100" }] },
            },
        });
        const itemCategory = await prisma.itemCategory.create({ data: { slug: `${PREFIX}ic-trash`, name: "GATE Cat trash" } });
        made.categories.push(itemCategory.id);
        const size = await prisma.finishGoodSize.create({ data: { size: 910_003 } });
        made.sizes.push(size.id);
        const trashed = await prisma.item.create({
            data: {
                type: "FG", category_id: itemCategory.id, unit_id: unitId, size_id: size.id, gender: "UNISEX", status: "ACTIVE",
                sku: `${PREFIX}KTD`, name: "trashed", plan_purchase: true, deleted_at: new Date(),
            },
        });
        made.items.push(trashed.id);
        await prisma.rawMaterial.update({ where: { id: member.id }, data: { deleted_at: new Date() } });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: `${PREFIX}pod1`, po_number: `${PREFIX}POD1`, supplier_id: supplierId, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
                po_date: new Date("2026-12-01"), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
                created_by: "gate-test", updated_by: "gate-test",
            },
        });
        made.pos.push(po.id);
        await prisma.purchaseOrderItem.createMany({
            data: [
                { slug: `${PREFIX}ld1`, po_id: po.id, rm_id: member.id, rm_name_snapshot: "snap", ordered_qty: 40, unit_price: 10 },
                {
                    slug: `${PREFIX}ld2`, po_id: po.id, item_id: trashed.id, item_type: "FG", unit_id: unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
                    rm_name_snapshot: "snap", ordered_qty: 40, unit_price: 10,
                },
            ],
        });

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        expect(a.open_po_outstanding.filter((row) => row.sku.startsWith(PREFIX))).toEqual([]);
        expect(b.open_po_outstanding.filter((row) => row.sku.startsWith(PREFIX))).toEqual([]);
    });

    test("q2-F1: readRmIdsBySlug maps a slug to the RM id in a READ ONLY transaction; an unknown slug has no entry", async () => {
        const { rm } = await buildFixture();
        const row = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });

        const ids = await withExportTransaction(prisma, (tx) => readRmIdsBySlug(tx, [row.slug, "no-such-slug"]));

        expect([...ids.entries()]).toEqual([[row.slug, rm.id]]);
        expect((await withExportTransaction(prisma, (tx) => readRmIdsBySlug(tx, []))).size).toBe(0);
    });

    test("count_fg_stock_skus lists only a flagged FG with a live paired RM (ID1); side B lists none", async () => {
        await buildFixture();
        const fgCategory = await createFgCategory("GATE Cat FG2");
        const rmCategory = await createRmCategory("GATE Cat RM2");
        const unitId = await fixtureUnit();
        const flaggedLive = await createFg({ code: `${PREFIX}FG2`, category_id: fgCategory, unit_id: unitId });
        await createRm({ barcode: `${PREFIX}FG2`, paired_fg_id: flaggedLive.id, category_id: rmCategory, unit_id: unitId });
        const flaggedNoPair = await createFg({ code: `${PREFIX}FG3`, category_id: fgCategory, unit_id: unitId });
        const flaggedDeletedPair = await createFg({ code: `${PREFIX}FG4`, category_id: fgCategory, unit_id: unitId });
        await createRm({ barcode: `${PREFIX}FG4`, paired_fg_id: flaggedDeletedPair.id, category_id: rmCategory, unit_id: unitId, deleted_at: new Date() });
        const flaggedDeletedFg = await createFg({ code: `${PREFIX}FG5`, category_id: fgCategory, unit_id: unitId, deleted_at: new Date() });
        await createRm({ barcode: `${PREFIX}FG5`, paired_fg_id: flaggedDeletedFg.id, category_id: rmCategory, unit_id: unitId });
        // FG1 of the fixture has a live pair but no flag.
        await prisma.finishGood.updateMany({
            where: { id: { in: [flaggedLive.id, flaggedNoPair.id, flaggedDeletedPair.id, flaggedDeletedFg.id] } },
            data: { count_fg_stock_in_rm_planning: true },
        });

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        expect(a.count_fg_stock_skus.filter((sku) => sku.startsWith(PREFIX))).toEqual([`${PREFIX}FG2`]);
        expect(b.count_fg_stock_skus).toEqual([]);
    });

    test("side A exports the carried balance: an older-month row shows, a newer zero row hides it (Q38)", async () => {
        const { warehouse } = await buildFixture();
        const month = await cutoverMonthDate();
        const older = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1));
        const carried = await createFg({ code: `${PREFIX}FG-CARRY`, category_id: await createFgCategory("GATE Cat FG"), unit_id: await fixtureUnit() });
        const hidden = await createFg({ code: `${PREFIX}FG-ZERO`, category_id: await createFgCategory("GATE Cat FG"), unit_id: await fixtureUnit() });
        await createFgStock(carried.id, warehouse, 9, older);
        await createFgStock(hidden.id, warehouse, 4, older);
        await createFgStock(hidden.id, warehouse, 0, month);

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        expect(gateRows(a, "stock").filter((row) => row.sku === `${PREFIX}FG-CARRY`).map((row) => [row.condition, row.qty])).toEqual([["GOOD", "9.00"]]);
        expect(gateRows(a, "stock").filter((row) => row.sku === `${PREFIX}FG-ZERO`)).toEqual([]);
        expect(gateRows(b, "stock").filter((row) => row.sku === `${PREFIX}FG-CARRY`)).toEqual([]);
    });

    test("side A leaves out the stock of an FG or RM in Trash; a paired RM follows its FG (Q40)", async () => {
        const { warehouse } = await buildFixture();
        const month = await cutoverMonthDate();
        const category = await createFgCategory("GATE Cat FG");
        const rmCategory = await createRmCategory("GATE Cat RM");
        const trashed = new Date("2026-11-25T03:00:00Z");
        const goneFg = await createFg({ code: `${PREFIX}FG-TRASH`, category_id: category, unit_id: await fixtureUnit(), deleted_at: trashed });
        const goneRm = await createRm({ barcode: `${PREFIX}RM-TRASH`, category_id: rmCategory, unit_id: await fixtureUnit(), deleted_at: trashed });
        const liveFg = await createFg({ code: `${PREFIX}FG-PAIR`, category_id: category, unit_id: await fixtureUnit() });
        const pairedInTrash = await createRm({ barcode: `${PREFIX}FG-PAIR`, paired_fg_id: liveFg.id, category_id: rmCategory, unit_id: await fixtureUnit(), deleted_at: trashed });
        await createFgStock(goneFg.id, warehouse, 6, month);
        await createRmStock(goneRm.id, warehouse, 7, month);
        await createFgStock(liveFg.id, warehouse, 1, month);
        await createRmStock(pairedInTrash.id, warehouse, 2, month);

        const a = await withExportTransaction(prisma, (tx) => exportData(tx, "A"));

        const rows = gateRows(a, "stock").filter((row) => String(row.sku).startsWith(`${PREFIX}FG-`) || row.sku === `${PREFIX}RM-TRASH`);
        expect(rows.map((row) => [row.sku, row.qty])).toEqual([[`${PREFIX}FG-PAIR`, "3.00"]]);
    });

    test("compareExports: a carried key in the side A export and missing on side B is a stock GAP (S12c-2 F5)", async () => {
        const { warehouse } = await buildFixture();
        const month = await cutoverMonthDate();
        const older = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1));
        const carried = await createFg({ code: `${PREFIX}FG-MISS`, category_id: await createFgCategory("GATE Cat FG"), unit_id: await fixtureUnit() });
        await createFgStock(carried.id, warehouse, 9, older);

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);
        const gate = (data: DataExport): GateExport => ({ side: data.side, data: { ...Object.fromEntries(DATA_GROUPS.map((group) => [group, []])) as unknown as Record<DataGroup, DataRow[]>, stock: gateRows(data, "stock").filter((row) => row.sku === `${PREFIX}FG-MISS`) }, results: { fg: [], rm: [] } });

        const gaps = compareExports(gate(a), gate(b));

        expect(gaps.map((gap) => [gap.group, gap.sku, gap.kind])).toEqual([["stock", `${PREFIX}FG-MISS`, "missing_in_b"]]);
    });

    test("carried_only_stock: side A sums the GOOD balance of keys with no row in the cutover month; side B lists none (S12c-2 F1)", async () => {
        const { warehouse } = await buildFixture();
        const month = await cutoverMonthDate();
        const older = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1));
        const category = await createFgCategory("GATE Cat FG");
        const rmCategory = await createRmCategory("GATE Cat RM");
        const trashed = new Date("2026-11-25T03:00:00Z");
        const onlyOlder = await createFg({ code: `${PREFIX}FG-OLD`, category_id: category, unit_id: await fixtureUnit() });
        const hasCurrent = await createFg({ code: `${PREFIX}FG-CUR`, category_id: category, unit_id: await fixtureUnit() });
        const goneFg = await createFg({ code: `${PREFIX}FG-GONE`, category_id: category, unit_id: await fixtureUnit(), deleted_at: trashed });
        const pairFg = await createFg({ code: `${PREFIX}FG-PAIR`, category_id: category, unit_id: await fixtureUnit() });
        const pairRm = await createRm({ barcode: `${PREFIX}FG-PAIR`, paired_fg_id: pairFg.id, category_id: rmCategory, unit_id: await fixtureUnit() });
        const plainRm = await createRm({ barcode: `${PREFIX}RM-OLD`, category_id: rmCategory, unit_id: await fixtureUnit() });
        await createFgStock(onlyOlder.id, warehouse, 9, older);
        await createRmStock(plainRm.id, warehouse, 2, older, "HOLD");
        await createFgStock(hasCurrent.id, warehouse, 4, older);
        await createFgStock(hasCurrent.id, warehouse, 5, month);
        await createFgStock(goneFg.id, warehouse, 6, older);
        await createFgStock(pairFg.id, warehouse, 1, older);
        await createRmStock(pairRm.id, warehouse, 3, older);
        await createRmStock(plainRm.id, warehouse, 8, older);

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        const mine = a.carried_only_stock.filter((row) => row.sku.startsWith(PREFIX));
        expect(mine).toEqual([
            { sku: `${PREFIX}FG-OLD`, src_type: "FG", src_id: null, qty: "9.00" },
            { sku: `${PREFIX}FG-PAIR`, src_type: "FG", src_id: null, qty: "4.00" },
            { sku: `${PREFIX}RM-OLD`, src_type: "RM", src_id: plainRm.id, qty: "8.00" },
        ]);
        expect(b.carried_only_stock).toEqual([]);
    });

    test("a changed value on side B shows as a different row", async () => {
        const { itemRm, warehouse } = await buildFixture();
        await prisma.itemStockBalance.update({
            where: { item_id_warehouse_id_stock_condition: { item_id: itemRm.id, warehouse_id: warehouse, stock_condition: "GOOD" } },
            data: { qty: 11 },
        });

        const [a, b] = await withExportTransaction(prisma, async (tx) => [await exportData(tx, "A"), await exportData(tx, "B")] as const);

        expect(gateRows(a, "stock")).not.toEqual(gateRows(b, "stock"));
        expect(withoutSource(gateRows(a, "master"))).toEqual(gateRows(b, "master"));
    });

    test("the export writes nothing", async () => {
        await buildFixture();
        const before = [await prisma.item.count(), await prisma.itemStockBalance.count(), await prisma.finishGood.count(), await prisma.fGStock.count()];

        await withExportTransaction(prisma, async (tx) => { await exportData(tx, "A"); await exportData(tx, "B"); });

        expect([await prisma.item.count(), await prisma.itemStockBalance.count(), await prisma.finishGood.count(), await prisma.fGStock.count()]).toEqual(before);
    });
});
