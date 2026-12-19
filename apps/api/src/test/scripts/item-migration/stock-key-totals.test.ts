import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { findMismatches } from "../../../../scripts/item-migration/control-totals.js";
import { stockStage } from "../../../../scripts/item-migration/stage-stock.js";
import { createFgStock, createWarehouse, cutoverMonthDate } from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedFg } from "./apply-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const TRASHED = new Date("2026-11-25T03:00:00Z");

describe("stock control totals per key (S12c-2 CODE review F2)", () => {
    test("a swap of two item balances at one location and condition fails the totals", async () => {
        const first = await seedFg("SWAP-A");
        const second = await seedFg("SWAP-B");
        const warehouse = await createWarehouse();
        await createFgStock(first.id, warehouse, 3, await cutoverMonthDate());
        await createFgStock(second.id, warehouse, 7, await cutoverMonthDate());
        const result = await runApply(prisma, { mapping: null });
        expect(result.exitCode).toBe(0);
        expect(findMismatches(result.report.control_totals ?? [])).toEqual([]);

        // Swap the two balances after the run: row count and the sum per location and condition stay equal.
        const a = (await itemBySku("SWAP-A"))!;
        const b = (await itemBySku("SWAP-B"))!;
        await prisma.itemStockBalance.updateMany({ where: { item_id: a.id }, data: { qty: 7 } });
        await prisma.itemStockBalance.updateMany({ where: { item_id: b.id }, data: { qty: 3 } });

        const totals = await prisma.$transaction((tx) => stockStage.totals({
            tx, month: result.report.cutover_month!, itemMap: result.report.item_map!,
        } as Parameters<typeof stockStage.totals>[0]));

        expect(totals).toContainEqual({ name: "stock_rows", source: "2", target: "2" });
        expect(totals).toContainEqual({ name: `stock_qty:${warehouse}:GOOD`, source: "10.00", target: "10.00" });
        expect(findMismatches(totals).map((total) => total.name)).toEqual(["stock_key_hash"]);
    });

    test("a skipped Trash key must sit on an item in Trash: a live target item fails the skipped hash", async () => {
        const gone = await seedFg("GONE-HASH", { deleted_at: TRASHED });
        const warehouse = await createWarehouse();
        await createFgStock(gone.id, warehouse, 12, await cutoverMonthDate());
        const result = await runApply(prisma, { mapping: null });
        expect(result.exitCode).toBe(0);
        expect(findMismatches(result.report.control_totals ?? [])).toEqual([]);

        const item = (await itemBySku("GONE-HASH"))!;
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: null } });

        const totals = await prisma.$transaction((tx) => stockStage.totals({
            tx, month: result.report.cutover_month!, itemMap: result.report.item_map!,
        } as Parameters<typeof stockStage.totals>[0]));

        expect(findMismatches(totals).map((total) => total.name)).toContain("stock_skipped_trash_key_hash");
    });
});
