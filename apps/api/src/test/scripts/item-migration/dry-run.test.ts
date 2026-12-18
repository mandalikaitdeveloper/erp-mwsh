import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runDryRun, withReadOnlyTransaction } from "../../../../scripts/item-migration/index.js";
import {
    cleanupLegacyFixtures, createChannel, createFg, createFgCategory, createFgIssuance, createFgStock, createItemRow, createLegacyTransfer,
    createPair, createRm, createRmCategory, createRmIssuance, createSupplier, createSupplierMaterial, createWarehouse, cutoverMonthDate,
} from "./legacy-fixture.js";
import { legacyCategoryNameCount, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";

// T8: an FG needs a category, a unit, and a size, and an RM a category and a unit, or the dry run lists an ITEM_INCOMPLETE
// blocker. The tests of clean data use the complete fixtures of apply-fixture.ts.
beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const csv = (...lines: string[]): Buffer => Buffer.from(["KIND,SOURCE_TYPE,SOURCE_CODE,VALUE", ...lines].join("\n"), "utf8");
const output = (result: { lines: string[] }): string => result.lines.join("\n");

async function itemWorldRowCounts() {
    return [
        await prisma.item.count(), await prisma.itemCategory.count(), await prisma.itemSupplier.count(), await prisma.itemIssuance.count(),
        await prisma.itemStockMovement.count(), await prisma.itemStockBalance.count(), await prisma.productionRecipe.count(),
    ];
}

describe("runDryRun: blockers refuse and write nothing", () => {
    test("AC4: FG and unpaired RM with one SKU, no mapping: exit 1, blocker listed, nothing written", async () => {
        await createFg({ code: "A10M-GOR" });
        await createRm({ barcode: "A10M-GOR" });

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("SKU A10M-GOR dipakai FG dan RM");
        expect(await itemWorldRowCounts()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    });

    test("AC6: an RM without a barcode is listed and nothing is written", async () => {
        const rm = await createRm({ barcode: null, name: "Botol lama" });

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain(`id:${rm.id}`);
        expect(await itemWorldRowCounts()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    });

    test("AC7: an RM with 2 supplier rows and none preferred is listed", async () => {
        const rm = await createRm({ barcode: "ALK-96" });
        await createSupplierMaterial(rm.id, await createSupplier("IMIG-S1"), false);
        await createSupplierMaterial(rm.id, await createSupplier("IMIG-S2"), false);

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("ALK-96");
    });

    test("AC9: an FG with status PENDING is listed", async () => {
        await createFg({ code: "NEW-50", status: "PENDING" });

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("NEW-50");
    });

    test("an issuance collision of an FG and its paired RM in one channel and month is listed (Q20)", async () => {
        const { fg, rm } = await createPair("A30-GOR");
        const channel = await createChannel("IMIG-ONLINE");
        await createFgIssuance(fg.id, channel, 2026, 11, 10);
        await createRmIssuance(rm.id, channel, 2026, 11, 5);

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("A30-GOR");
        expect(output(result)).toContain("2026-11");
    });

    test("a nonzero stock row at a location that is no Warehouse and no outlet is listed", async () => {
        const fg = await createFg({ code: "GOR-30" });
        await createFgStock(fg.id, "nowhere-id", 3, await cutoverMonthDate());

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("nowhere-id");
    });

    test("every blocker shows in one run, grouped by kind", async () => {
        await seedFg("A10M-GOR");
        await seedRm("A10M-GOR");
        await seedFg("NEW-50", { status: "PENDING" });
        await seedRm(null);

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.blockers.map((blocker) => blocker.kind).sort()).toEqual(["FG_STATUS_PENDING", "SKU_COLLISION", "SKU_MISSING"]);
    });
});

describe("runDryRun: mapping file", () => {
    test("AC5: a mapping row resolves the collision; the dry run exits 0 and still writes nothing", async () => {
        await seedFg("A10M-GOR");
        await seedRm("A10M-GOR");

        const result = await runDryRun(prisma, { mapping: csv("SKU,RM,A10M-GOR,A10M-GOR-AT") });

        expect(result.exitCode).toBe(0);
        expect(result.blockers).toEqual([]);
        expect(result.report.counts).toMatchObject({ items: 2, items_fg: 1, items_rm: 1 });
        expect(await itemWorldRowCounts()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    });

    test("AB3: a tampered file is refused with the line number and nothing is written", async () => {
        await createFg({ code: "A10M-GOR" });
        await createRm({ barcode: "A10M-GOR" });

        const result = await runDryRun(prisma, {
            mapping: csv("SKU,RM,A10M-GOR,=HYPERLINK(1)", "SKU,RM,A10M-GOR,A10M-GOR", "SKU,FG,NOPE,X-1"),
        });

        expect(result.exitCode).toBe(1);
        expect(result.refusals.map((refusal) => refusal.line)).toEqual([2, 3, 4]);
        expect(output(result)).toContain("baris 2");
        expect(await itemWorldRowCounts()).toEqual([0, 0, 0, 0, 0, 0, 0]);
    });

    test("a row for a code that is no blocker is refused", async () => {
        await createFg({ code: "GOR-30" });
        await createRm({ barcode: "BTL-30" });

        const result = await runDryRun(prisma, { mapping: csv("SKU,RM,BTL-30,BTL-NEW") });

        expect(result.exitCode).toBe(1);
        expect(result.refusals.map((refusal) => refusal.line)).toEqual([2]);
    });
});

describe("runDryRun: preconditions", () => {
    test("AC20: an item exists: refuses with 'Tabel item sudah berisi' and computes no blocker", async () => {
        await createItemRow({ sku: "ITEM-1" });
        await createFg({ code: "A10M-GOR" });
        await createRm({ barcode: "A10M-GOR" });

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("Tabel item sudah berisi");
        expect(result.blockers).toEqual([]);
    });

    test("AC21: a legacy transfer in transit refuses and lists its number", async () => {
        const [a, b] = [await createWarehouse(), await createWarehouse()];
        await createLegacyTransfer("IN_TRANSIT", "IMIG-TR-0100", [a, b]);

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("IMIG-TR-0100");
    });
});

describe("runDryRun: clean data", () => {
    test("AC1, AC3, AC10: planned counts follow the identity map; categories merge by name", async () => {
        const fgCategory = await createFgCategory("Botol");
        const rmCategory = await createRmCategory(" botol ");
        const { fg, rm } = await seedPair("A30-GOR");
        await seedFg("GOR-30", { category_id: fgCategory });
        await seedRm("BTL-30", { category_id: rmCategory });
        const warehouse = await createWarehouse();
        const month = await cutoverMonthDate();
        await createFgStock(fg.id, warehouse, 40, month);
        const supplier = await createSupplier("IMIG-S1");
        await createSupplierMaterial(rm.id, supplier, true);
        const legacyNames = await legacyCategoryNameCount();

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(result.report.counts).toMatchObject({
            fg: 2, rm: 2, rm_paired: 1, items: 3, items_fg: 2, items_rm: 1, categories: legacyNames, supplier_rows: 1, stock_rows: 1,
        });
        expect(output(result)).toContain("DRY RUN");
    });
});

describe("withReadOnlyTransaction", () => {
    test("a write inside the dry-run transaction fails (READ ONLY, SQLSTATE 25006)", async () => {
        await createFg({ code: "GOR-30" });

        await expect(withReadOnlyTransaction(prisma, (tx) => tx.$executeRaw`UPDATE finish_goods SET name = name`)).rejects.toThrow(/read-only/i);
    });

    test("a read inside it works", async () => {
        await createFg({ code: "GOR-31" });

        const count = await withReadOnlyTransaction(prisma, (tx) => tx.finishGood.count());

        expect(count).toBe(1);
    });
});
