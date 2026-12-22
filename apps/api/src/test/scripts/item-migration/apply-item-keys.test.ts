import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import { createLegacyOpname, createLegacyTransfer, createRm, createWarehouse } from "./legacy-fixture.js";
import { itemBySku, NOTHING_WRITTEN, resetApplyWorld, seedFg, seedPair, seedRm, stageOneTwoCounts } from "./apply-fixture.js";
import { FG_KEY_TABLES, RM_KEY_TABLES, seedFgKeyRows, seedPoChain, seedRmKeyRows } from "./key-table-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const quote = (name: string) => Prisma.raw(`"${name}"`);

type KeyRow = { item_id: string | null; item_type: string | null; old_key: string | null };

/** The rows of one table that belong to the item (after the stage) or to the old id (before it). */
async function rowsOfOwner(table: string, oldKey: string, itemId: string, oldId: string, hasType = true): Promise<{ owned: KeyRow[]; stillOld: number }> {
    const type = hasType ? Prisma.sql`item_type::text` : Prisma.sql`NULL::text`;
    const owned = await prisma.$queryRaw<KeyRow[]>(
        Prisma.sql`SELECT item_id, ${type} AS item_type, ${quote(oldKey)} AS old_key FROM ${quote(table)} WHERE item_id = ${itemId}`);
    const [still] = await prisma.$queryRaw<Array<{ rows: number }>>(Prisma.sql`SELECT count(*)::int AS rows FROM ${quote(table)} WHERE ${quote(oldKey)} = ${oldId}`);
    return { owned, stillOld: still!.rows };
}

const TYPELESS = new Set(["prodev_sales_copies", "prodev_forecasts"]);

describe("runApply stage 3: item keys of the 22 ADR 0029 tables (BR11, Q22)", () => {
    test("N3: one row per table gets item_id and item_type from the map and loses its old key; a paired RM lands on the FG item", async () => {
        const gor = await seedFg("GOR-30");
        const reference = await seedFg("REF-30");
        const botol = await seedRm("BTL-30");
        const { rm: pairedRm } = await seedPair("A30-GOR");
        await seedFgKeyRows(gor.id, { referenceFgId: reference.id, anchorRmId: botol.id });
        await seedRmKeyRows(botol.id);
        await seedRmKeyRows(pairedRm.id);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const gorItem = (await itemBySku("GOR-30"))!;
        const botolItem = (await itemBySku("BTL-30"))!;
        const pairedItem = (await itemBySku("A30-GOR"))!;
        for (const [table, oldKey] of Object.entries(FG_KEY_TABLES)) {
            const { owned, stillOld } = await rowsOfOwner(table, oldKey, gorItem.id, gor.id, !TYPELESS.has(table));
            expect(owned, table).toHaveLength(1);
            expect(owned[0], table).toMatchObject({ old_key: null, item_type: TYPELESS.has(table) ? null : "FG" });
            expect(stillOld, table).toBe(0);
        }
        for (const [table, oldKey] of Object.entries(RM_KEY_TABLES)) {
            const unpaired = await rowsOfOwner(table, oldKey, botolItem.id, botol.id, !TYPELESS.has(table));
            expect(unpaired.owned, `${table} RM`).toHaveLength(1);
            expect(unpaired.owned[0], `${table} RM`).toMatchObject({ old_key: null, item_type: "RM" });
            expect(unpaired.stillOld, `${table} RM`).toBe(0);
            const paired = await rowsOfOwner(table, oldKey, pairedItem.id, pairedRm.id);
            expect(paired.owned, `${table} paired`).toHaveLength(1);
            expect(paired.owned[0], `${table} paired`).toMatchObject({ old_key: null, item_type: "FG" });
            expect(paired.stillOld, `${table} paired`).toBe(0);
        }
    });

    test("the second key of a row maps too: the reference FG of a prodev member and the anchor RM of a discontinue anchor", async () => {
        const gor = await seedFg("GOR-30");
        const reference = await seedFg("REF-30");
        const botol = await seedRm("BTL-30");
        await seedFgKeyRows(gor.id, { referenceFgId: reference.id, anchorRmId: botol.id });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const referenceItem = (await itemBySku("REF-30"))!;
        const botolItem = (await itemBySku("BTL-30"))!;
        const member = await prisma.prodevProjectionMember.findFirstOrThrow({ where: { item: { sku: "GOR-30" } } });
        expect(member).toMatchObject({ fg_id: null, reference_fg_id: null, reference_item_id: referenceItem.id, reference_item_type: "FG" });
        const anchor = await prisma.discontinueAnchor.findFirstOrThrow({ where: { item: { sku: "GOR-30" } } });
        expect(anchor).toMatchObject({ fg_id: null, anchor_rm_id: null, anchor_item_id: botolItem.id, anchor_item_type: "RM" });
    });

    test("a PO line gets the unit of its item and the factor 1/1, and its QC incoming item and lot follow it", async () => {
        const botol = await seedRm("BTL-30");
        await seedPoChain(botol.id);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("BTL-30"))!;
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { item_id: item.id } });
        expect(line).toMatchObject({ rm_id: null, item_type: "RM", unit_id: item.unit_id });
        expect([Number(line.item_unit_ratio_n), Number(line.item_unit_ratio_d)]).toEqual([1, 1]);
        expect(await prisma.qCIncomingItem.count({ where: { item_id: item.id, rm_id: null, po_item_id: line.id } })).toBe(1);
        expect(await prisma.qCLot.count({ where: { item_id: item.id, rm_id: null, po_item_id: line.id } })).toBe(1);
    });

    test("AC18: a forecast row of FG GOR-30 gets the item id, its fg_id is NULL, and the report maps the old FG id to the item", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        await seedFgKeyRows(gor.id, { referenceFgId: gor.id, anchorRmId: botol.id });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("GOR-30"))!;
        const forecast = await prisma.forecast.findFirstOrThrow({ where: { item_id: item.id } });
        expect(forecast).toMatchObject({ fg_id: null, item_type: "FG", month: 1, year: 2027 });
        expect(result.report.item_map).toContainEqual({ source: "FG", old_id: gor.id, item_id: item.id, sku: "GOR-30" });
        expect(result.report.item_map).toContainEqual({ source: "RM", old_id: botol.id, item_id: (await itemBySku("BTL-30"))!.id, sku: "BTL-30" });
    });

    test("the report maps a paired RM id to its FG item", async () => {
        const { rm } = await seedPair("A30-GOR");

        const result = await runApply(prisma, { mapping: null });

        const item = (await itemBySku("A30-GOR"))!;
        expect(result.report.item_map).toContainEqual({ source: "RM", old_id: rm.id, item_id: item.id, sku: "A30-GOR" });
    });

    test("AC35 (changed by S12f BR32, Q62): the lines of a POSTED legacy opname and a COMPLETED legacy transfer become item lines", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        const warehouseA = await createWarehouse();
        const warehouseB = await createWarehouse();
        const opname = await createLegacyOpname("POSTED", "IMIG-OP-1", warehouseA);
        const opnameLine = await prisma.stockOpnameItem.create({
            data: { stock_opname_id: opname.id, stock_domain: "LEGACY", entity_type: "FG", entity_id: gor.id, system_qty: 4 },
        });
        const transfer = await createLegacyTransfer("COMPLETED", "IMIG-TR-1", [warehouseA, warehouseB]);
        const transferLine = await prisma.stockTransferItem.create({
            data: { transfer_id: transfer.id, stock_domain: "LEGACY", rm_id: botol.id, stock_condition: "GOOD", requested_qty: 2 },
        });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const gorItem = (await itemBySku("GOR-30"))!;
        const botolItem = (await itemBySku("BTL-30"))!;
        expect(await prisma.stockOpnameItem.findUniqueOrThrow({ where: { id: opnameLine.id } })).toMatchObject({ stock_domain: "ITEM", entity_type: null, entity_id: null, item_id: gorItem.id, item_type: "FG" });
        expect(await prisma.stockTransferItem.findUniqueOrThrow({ where: { id: transferLine.id } })).toMatchObject({ stock_domain: "ITEM", rm_id: null, fg_id: null, item_id: botolItem.id, item_type: "RM" });
        expect(result.report.control_totals).toContainEqual({ name: "legacy_documents_left", source: "0", target: "0" });
    });

    test("a control total per table: rows with an old key before the stage equal rows with item_id after it", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        await seedFgKeyRows(gor.id, { referenceFgId: gor.id, anchorRmId: botol.id });
        await seedRmKeyRows(botol.id);

        const result = await runApply(prisma, { mapping: null });

        const totals = result.report.control_totals ?? [];
        for (const table of [...Object.keys(FG_KEY_TABLES), ...Object.keys(RM_KEY_TABLES)]) {
            expect(totals, table).toContainEqual({ name: `item_key_rows:${table}`, source: "1", target: "1" });
        }
    });
});

describe("dry run: collisions on a mirror unique key (BR3, AC19)", () => {
    // The old unique keys make the map injective on every table (a paired RM has one FG; `purchase_order_items` has
    // UNIQUE (po_id, rm_id)), so legacy rows cannot collide: AC19 holds as a guard. The blocker text is tested in
    // blockers.test.ts; here the guard query must run on all 22 tables and find no false positive.
    test("AC19 guard: an FG and its paired RM with rows in the same month on every table give no collision, and the query runs on every table", async () => {
        const gor = await seedFg("A30-GOR");
        const { rm: pairedRm } = await seedPair("B30-GOR");
        const botol = await seedRm("BTL-30");
        await seedFgKeyRows(gor.id, { referenceFgId: gor.id, anchorRmId: botol.id });
        await seedRmKeyRows(pairedRm.id);
        await seedRmKeyRows(botol.id);

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.blockers).toEqual([]);
        expect(dry.exitCode).toBe(0);
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
        expect(await prisma.forecast.count({ where: { fg_id: gor.id, item_id: null } })).toBe(1);
    });
});

describe("dry run: FG and RM that cannot become an item (BR3 via Q18)", () => {
    const incomplete = async () => (await runDryRun(prisma, { mapping: null })).blockers.filter((blocker) => blocker.kind === "ITEM_INCOMPLETE");

    test("an FG without category, without unit, and without size is one blocker each, named by SKU and by the missing column", async () => {
        await seedFg("NO-CAT", { category_id: null });
        await seedFg("NO-UNIT", { unit_id: null });
        await seedFg("NO-SIZE", { size_id: null });
        await seedFg("FG-OK");

        const blockers = await incomplete();

        expect(blockers.map((blocker) => blocker.message).sort()).toEqual([
            "FG NO-CAT belum lengkap untuk menjadi item: tanpa kategori",
            "FG NO-SIZE belum lengkap untuk menjadi item: tanpa size",
            "FG NO-UNIT belum lengkap untuk menjadi item: tanpa unit",
        ]);
        expect(blockers.every((blocker) => blocker.resolvers.length === 0)).toBe(true);
    });

    test("an RM without category and without unit is a blocker", async () => {
        await seedRm("RM-NO-CAT", { category_id: null });
        await seedRm("RM-NO-UNIT", { unit_id: null });
        await seedRm("RM-OK");

        const blockers = await incomplete();

        expect(blockers.map((blocker) => blocker.message).sort()).toEqual([
            "RM RM-NO-CAT belum lengkap untuk menjadi item: tanpa kategori",
            "RM RM-NO-UNIT belum lengkap untuk menjadi item: tanpa unit",
        ]);
    });

    test("a paired RM without category does not block: its FG is the item", async () => {
        const { rm } = await seedPair("A30-GOR");
        await prisma.rawMaterial.update({ where: { id: rm.id }, data: { raw_mat_categories_id: null } });

        expect(await incomplete()).toEqual([]);
    });

    test("--apply refuses with the blocker list, not with a rollback, and writes nothing", async () => {
        await seedFg("NO-CAT", { category_id: null });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.lines.join("\n")).toContain("ITEM_INCOMPLETE");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });
});

describe("dry run: an RM without a barcode has a stable label in the ITEM_INCOMPLETE text (QA Q4)", () => {
    test("a null and a blank barcode print the name and the id", async () => {
        const nullBarcode = await createRm({ barcode: null, name: "Botol null", category_id: null });
        const blankBarcode = await createRm({ barcode: "", name: "Botol kosong", category_id: null });

        const messages = (await runDryRun(prisma, { mapping: null })).blockers.filter((blocker) => blocker.kind === "ITEM_INCOMPLETE").map((blocker) => blocker.message);

        expect(messages).toContain(`RM tanpa barcode Botol null (id:${nullBarcode.id}) belum lengkap untuk menjadi item: tanpa kategori`);
        expect(messages).toContain(`RM tanpa barcode Botol kosong (id:${blankBarcode.id}) belum lengkap untuk menjadi item: tanpa kategori`);
    });
});
