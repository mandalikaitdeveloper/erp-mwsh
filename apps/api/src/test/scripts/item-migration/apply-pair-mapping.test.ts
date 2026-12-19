import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import { parseMappingFile } from "../../../../scripts/item-migration/mapping-file.js";
import {
    createChannel, createFgIssuance, createFgStock, createRmIssuance, createRmStock, createSupplier, createSupplierMaterial, createUnit, createWarehouse,
    createFgRecipe, cutoverMonthDate,
} from "./legacy-fixture.js";
import { csvOf, itemBySku, NOTHING_WRITTEN, resetApplyWorld, seedFg, seedRm, stageOneTwoCounts } from "./apply-fixture.js";
import { seedPoChain } from "./key-table-fixture.js";

// S12c-2 T30 (Q42): the rehearsal's data steps in the old system become mapping rows. PAIR joins an RM to the FG with the
// same SKU, UNIT sets a unit, OTHERS clears Others of a paired FG. The script reads the legacy tables and never writes them.
beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const output = (result: { lines: string[] }): string => result.lines.join("\n");

/** An FG and an unpaired RM whose barcode equals the FG code: the SKU collision of production (not yet paired). */
async function seedCollision(code: string, rmExtra: Parameters<typeof seedRm>[1] = {}, fgExtra: Parameters<typeof seedFg>[1] = {}) {
    const fg = await seedFg(code, fgExtra);
    const rm = await seedRm(code, { unit_id: fg.unit_id, ...rmExtra });
    return { fg, rm };
}

describe("parseMappingFile: the kinds PAIR, UNIT, OTHERS", () => {
    test("reads the three kinds with their physical lines", () => {
        const result = parseMappingFile(Buffer.from(
            ["KIND,SOURCE_TYPE,SOURCE_CODE,VALUE", "PAIR,RM,A10M-CHA,A10M-CHA", "UNIT,RM,A10M-CHA,PCS", "OTHERS,FG,A10M-CHA,false"].join("\n"), "utf8"));

        expect(result.refusals).toEqual([]);
        expect(result.rows.map((row) => [row.line, row.kind, row.source_type, row.source_code, row.value])).toEqual([
            [2, "PAIR", "RM", "A10M-CHA", "A10M-CHA"], [3, "UNIT", "RM", "A10M-CHA", "PCS"], [4, "OTHERS", "FG", "A10M-CHA", "false"],
        ]);
    });

    test.each([
        ["PAIR,FG,A10M-CHA,A10M-CHA", "PAIR"],
        ["OTHERS,RM,A10M-CHA,false", "OTHERS"],
        ["OTHERS,FG,A10M-CHA,true", "OTHERS"],
    ])("a row of the wrong shape is refused with its line: %s", (row) => {
        const result = parseMappingFile(Buffer.from(["KIND,SOURCE_TYPE,SOURCE_CODE,VALUE", row].join("\n"), "utf8"));

        expect(result.rows).toEqual([]);
        expect(result.refusals).toEqual([{ line: 2, reason: expect.any(String) }]);
    });
});

describe("runApply: a PAIR row joins an RM to the FG item (Q34, Q42)", () => {
    test("the collision blocks without a row and PAIR resolves it", async () => {
        await seedCollision("A10M-CHA");

        const blocked = await runApply(prisma, { mapping: null });
        expect(blocked.exitCode).toBe(1);
        expect(output(blocked)).toContain("SKU_COLLISION");

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,A10M-CHA,A10M-CHA") });
        expect(output(result)).not.toContain("DITOLAK");
        expect(result.exitCode).toBe(0);
        expect(await prisma.item.count()).toBe(1);
        expect(await itemBySku("A10M-CHA")).toMatchObject({ type: "FG", plan_purchase: true });
    });

    test("stock, issuance, suppliers, recipe, and PO line follow the FG item; the legacy rows stay as they were", async () => {
        const { fg, rm } = await seedCollision("A10M-GOR");
        const warehouse = await createWarehouse();
        const month = await cutoverMonthDate();
        await createFgStock(fg.id, warehouse, 10, month);
        await createRmStock(rm.id, warehouse, 40, month);
        const channel = await createChannel("ONLINE");
        await createFgIssuance(fg.id, channel, 2026, 10, 3);
        await createRmIssuance(rm.id, channel, 2026, 11, 9);
        const supplier = await createSupplier("IMIG-PAIR-S1");
        await createSupplierMaterial(rm.id, supplier, true);
        const other = await seedRm("BTL-30");
        await createFgRecipe(fg.id, [{ rm_id: rm.id, quantity: 1 }, { rm_id: other.id, quantity: 2 }]);
        const { poItemId } = await seedPoChain(rm.id);
        const before = {
            rm: await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } }),
            fg: await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } }),
        };

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,A10M-GOR,A10M-GOR") });

        expect(output(result)).not.toContain("DITOLAK");
        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("A10M-GOR"))!;
        expect(await prisma.item.findMany({ where: { sku: "A10M-GOR" } })).toHaveLength(1);
        const balances = await prisma.itemStockBalance.findMany({ where: { item_id: item.id } });
        expect(balances.map((row) => Number(row.qty))).toEqual([50]);
        const issuances = await prisma.itemIssuance.findMany({ where: { item_id: item.id }, orderBy: { month: "asc" } });
        expect(issuances.map((row) => [row.item_type, row.month, Number(row.qty)])).toEqual([["FG", 10, 3], ["FG", 11, 9]]);
        expect(await prisma.itemSupplier.count({ where: { item_id: item.id } })).toBe(1);
        const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: item.id } });
        expect(lines).toHaveLength(1);
        expect(lines[0]!.component_item_id).toBe((await itemBySku("BTL-30"))!.id);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: poItemId } })).item_id).toBe(item.id);

        const after = {
            rm: await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } }),
            fg: await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } }),
        };
        expect(after.rm.paired_fg_id).toBeNull();
        expect(after.rm.unit_id).toBe(before.rm.unit_id);
        expect(after.rm.is_others).toBe(before.rm.is_others);
        expect(after.fg.unit_id).toBe(before.fg.unit_id);
        expect(after.fg.is_others).toBe(before.fg.is_others);
        expect(after.rm.updated_at?.toISOString()).toBe(before.rm.updated_at?.toISOString());
        // The report map lists the RM against the FG item.
        expect(result.report.item_map?.filter((entry) => entry.old_id === rm.id).map((entry) => entry.item_id)).toEqual([item.id]);
    });

    test("an RM source named by id works like a barcode source", async () => {
        const { rm } = await seedCollision("A10M-HOL");

        const result = await runApply(prisma, { mapping: csvOf(`PAIR,RM,id:${rm.id},A10M-HOL`) });

        expect(result.exitCode).toBe(0);
        expect(await prisma.item.count()).toBe(1);
    });

    test("an FG and an RM issuance on one channel and month block like a legacy pair (Q20)", async () => {
        const { fg, rm } = await seedCollision("A10M-HOL-EX");
        const channel = await createChannel("ONLINE");
        await createFgIssuance(fg.id, channel, 2026, 11, 3);
        await createRmIssuance(rm.id, channel, 2026, 11, 9);

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,A10M-HOL-EX,A10M-HOL-EX") });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("ISSUANCE_COLLISION");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("the dry run lists the applied PAIR row and exits 0", async () => {
        await seedCollision("A10M-NO1");

        const result = await runDryRun(prisma, { mapping: csvOf("PAIR,RM,A10M-NO1,A10M-NO1") });

        expect(result.exitCode).toBe(0);
        expect(output(result)).toContain("PAIR");
        expect(output(result)).toContain("A10M-NO1");
        expect(await prisma.item.count()).toBe(0);
    });

    test.each([
        ["the RM barcode differs from the FG code", async () => { await seedFg("PB15-HS"); await seedRm("PB15-HS-X"); }, "PAIR,RM,PB15-HS-X,PB15-HS", "sama"],
        ["the FG code does not exist", async () => { await seedCollision("GB-3ML"); }, "PAIR,RM,GB-3ML,NO-SUCH-FG", "tidak ditemukan"],
        ["the RM is already paired", async () => {
            const fg = await seedFg("KT-PP"); await seedRm("KT-PP", { paired_fg_id: fg.id, unit_id: fg.unit_id });
            const second = await seedFg("KT-PP2"); await seedRm("KT-PP2", { unit_id: second.unit_id });
        }, "PAIR,RM,KT-PP,KT-PP", "sudah berpasangan"],
        ["the FG already has a paired RM", async () => {
            const fg = await seedFg("PP-01"); await seedRm("PP-01-LEGACY", { paired_fg_id: fg.id, unit_id: fg.unit_id }); await seedRm("PP-01", { unit_id: fg.unit_id });
        }, "PAIR,RM,PP-01,PP-01", "sudah punya RM pasangan"],
        ["the RM is Others", async () => { await seedCollision("SP100XJ", { is_others: true }); }, "PAIR,RM,SP100XJ,SP100XJ", "Others"],
    ])("refused with its line, nothing written: %s", async (_name, seed, row, fragment) => {
        await seed();

        const result = await runApply(prisma, { mapping: csvOf(row) });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("baris 2");
        expect(output(result)).toContain(fragment);
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });
});

describe("runApply: UNIT rows (Q36)", () => {
    test("a PAIR with different units is refused; with a UNIT row on the RM it is accepted and the item keeps the FG unit", async () => {
        const rmUnit = await createUnit();
        const fg = await seedFg("MB100XJ-HM");
        await seedRm("MB100XJ-HM", { unit_id: rmUnit });
        const unit = await prisma.unit.findUniqueOrThrow({ where: { id: fg.unit_id! } });

        const refused = await runApply(prisma, { mapping: csvOf("PAIR,RM,MB100XJ-HM,MB100XJ-HM") });
        expect(refused.exitCode).toBe(1);
        expect(output(refused)).toContain("baris 2");
        expect(output(refused)).toContain("baris UNIT");

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,MB100XJ-HM,MB100XJ-HM", `UNIT,RM,MB100XJ-HM,${unit.name}`) });
        expect(output(result)).not.toContain("DITOLAK");
        expect(result.exitCode).toBe(0);
        expect((await itemBySku("MB100XJ-HM"))?.unit_id).toBe(fg.unit_id!);
        expect((await prisma.rawMaterial.findFirstOrThrow({ where: { barcode: "MB100XJ-HM" } })).unit_id).toBe(rmUnit);
    });

    test("a UNIT row on the FG changes the unit of the FG item", async () => {
        const rmUnit = await createUnit();
        const fg = await seedFg("MB100XJ-PM");
        await seedRm("MB100XJ-PM", { unit_id: rmUnit });
        const unit = await prisma.unit.findUniqueOrThrow({ where: { id: rmUnit } });

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,MB100XJ-PM,MB100XJ-PM", `UNIT,FG,MB100XJ-PM,${unit.name}`) });

        expect(result.exitCode).toBe(0);
        expect((await itemBySku("MB100XJ-PM"))?.unit_id).toBe(rmUnit);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).unit_id).toBe(fg.unit_id!);
    });

    test("a PO line of a paired RM takes the unit of the FG item", async () => {
        const rmUnit = await createUnit();
        const fg = await seedFg("SPRG-FP100");
        const rm = await seedRm("SPRG-FP100", { unit_id: rmUnit });
        const unit = await prisma.unit.findUniqueOrThrow({ where: { id: fg.unit_id! } });
        const { poItemId } = await seedPoChain(rm.id);

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,SPRG-FP100,SPRG-FP100", `UNIT,RM,SPRG-FP100,${unit.name}`) });

        expect(result.exitCode).toBe(0);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: poItemId } })).unit_id).toBe(fg.unit_id!);
    });

    test.each([
        ["the source is in no pair", async () => { await seedFg("LONE-FG"); }, () => "UNIT,FG,LONE-FG,PCS"],
        ["the unit name does not exist", async () => {
            const fg = await seedFg("GB-3ML"); await seedRm("GB-3ML", { unit_id: await createUnit() }); void fg;
        }, () => "PAIR,RM,GB-3ML,GB-3ML\nUNIT,RM,GB-3ML,NO SUCH UNIT 123"],
    ])("refused with its line, nothing written: %s", async (_name, seed, rows) => {
        await seed();

        const result = await runApply(prisma, { mapping: csvOf(...rows().split("\n")) });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("DITOLAK");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("a UNIT row for a pair whose units are equal is refused", async () => {
        const { fg } = await seedCollision("KT-PP");
        const other = await createUnit();
        const unit = await prisma.unit.findUniqueOrThrow({ where: { id: other } });
        void fg;

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,KT-PP,KT-PP", `UNIT,RM,KT-PP,${unit.name}`) });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("baris 3");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });
});

describe("runApply: UNIT rows resolve one open condition each (CODE review T30 r1)", () => {
    test("two UNIT rows, one per side, to a third unit both resolve the pair (GB-3ML: FG ML, RM CC, both PCS)", async () => {
        const fgUnit = await createUnit();
        const rmUnit = await createUnit();
        const third = await prisma.unit.findUniqueOrThrow({ where: { id: await createUnit() } });
        await seedFg("GB-3ML", { unit_id: fgUnit });
        await seedRm("GB-3ML", { unit_id: rmUnit });

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,GB-3ML,GB-3ML", `UNIT,FG,GB-3ML,${third.name}`, `UNIT,RM,GB-3ML,${third.name}`) });

        expect(output(result)).not.toContain("DITOLAK");
        expect(result.exitCode).toBe(0);
        expect((await itemBySku("GB-3ML"))?.unit_id).toBe(third.id);
    });

    test("a UNIT row to a third unit that the partner does not take is refused with its line", async () => {
        const fgUnit = await createUnit();
        const rmUnit = await createUnit();
        const third = await prisma.unit.findUniqueOrThrow({ where: { id: await createUnit() } });
        await seedFg("GB-3ML", { unit_id: fgUnit });
        await seedRm("GB-3ML", { unit_id: rmUnit });

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,GB-3ML,GB-3ML", `UNIT,RM,GB-3ML,${third.name}`) });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("baris 3");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("a second UNIT row for the same source is refused with its line (mapping file parser)", async () => {
        const rmUnit = await createUnit();
        const fg = await seedFg("MB100XJ-HM");
        await seedRm("MB100XJ-HM", { unit_id: rmUnit });
        const unit = await prisma.unit.findUniqueOrThrow({ where: { id: fg.unit_id! } });

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,MB100XJ-HM,MB100XJ-HM", `UNIT,RM,MB100XJ-HM,${unit.name}`, `UNIT,RM,MB100XJ-HM,${unit.name}`) });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("baris 4");
        expect(output(result)).toContain("Baris ganda");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("a UNIT row on the partner after the pair is already equal is refused", async () => {
        const rmUnit = await createUnit();
        const fg = await seedFg("MB100XJ-PM");
        await seedRm("MB100XJ-PM", { unit_id: rmUnit });
        const fgUnitRow = await prisma.unit.findUniqueOrThrow({ where: { id: fg.unit_id! } });
        const rmUnitRow = await prisma.unit.findUniqueOrThrow({ where: { id: rmUnit } });

        // Row 3 makes the RM unit equal to the FG unit; row 4 changes the FG to the old RM unit and opens the difference again.
        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,MB100XJ-PM,MB100XJ-PM", `UNIT,RM,MB100XJ-PM,${fgUnitRow.name}`, `UNIT,FG,MB100XJ-PM,${rmUnitRow.name}`) });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("baris 4");
    });
});

describe("runApply: OTHERS rows (Q37)", () => {
    test("a second OTHERS row for the same FG is refused with its line (mapping file parser)", async () => {
        await seedCollision("A10M-UNS", {}, { is_others: true });

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,A10M-UNS,A10M-UNS", "OTHERS,FG,A10M-UNS,false", "OTHERS,FG,A10M-UNS,false") });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("baris 4");
        expect(output(result)).toContain("Baris ganda");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("an Others FG paired with an RM that is not Others becomes a non-Others item; the FG row stays Others", async () => {
        const { fg } = await seedCollision("A10M-ONL", {}, { is_others: true });

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,A10M-ONL,A10M-ONL", "OTHERS,FG,A10M-ONL,false") });

        expect(output(result)).not.toContain("DITOLAK");
        expect(result.exitCode).toBe(0);
        expect((await itemBySku("A10M-ONL"))?.is_others).toBe(false);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).is_others).toBe(true);
    });

    test("without an OTHERS row the paired FG item keeps Others", async () => {
        await seedCollision("A10M-UNS", {}, { is_others: true });

        await runApply(prisma, { mapping: csvOf("PAIR,RM,A10M-UNS,A10M-UNS") });

        expect((await itemBySku("A10M-UNS"))?.is_others).toBe(true);
    });

    test.each([
        ["the FG is not Others", async () => { await seedCollision("A"); }, ["PAIR,RM,A,A", "OTHERS,FG,A,false"]],
        ["the FG has no pair", async () => { await seedFg("B", { is_others: true }); }, ["OTHERS,FG,B,false"]],
    ])("refused with its line, nothing written: %s", async (_name, seed, rows) => {
        await seed();

        const result = await runApply(prisma, { mapping: csvOf(...rows) });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain(`baris ${rows.length + 1}`);
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });
});

describe("runApply: a PAIR row that has no open condition", () => {
  test("an extra PAIR row for an RM that is paired in the old data is refused", async () => {
        const fg = await seedFg("PP-01");
        await seedRm("PP-01", { paired_fg_id: fg.id, unit_id: fg.unit_id });

        const result = await runApply(prisma, { mapping: csvOf("PAIR,RM,PP-01,PP-01") });

        expect(result.exitCode).toBe(1);
        expect(output(result)).toContain("baris 2");
    });
});
