import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import { createFgStock, createRmStock, createWarehouse, cutoverMonthDate } from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const TRASHED = new Date("2026-11-25T03:00:00Z");
const lines = (result: { lines: string[] }): string => result.lines.join("\n");

describe("the carried stock of an item in Trash (S12c-2 T28, Q40)", () => {
    test("apply posts no balance of an FG in Trash, posts the live item, and lists the skipped key", async () => {
        const gone = await seedFg("GONE-30", { deleted_at: TRASHED });
        const live = await seedFg("LIVE-30");
        const warehouse = await createWarehouse();
        await createFgStock(gone.id, warehouse, 12, await cutoverMonthDate());
        await createFgStock(live.id, warehouse, 5, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const goneItem = (await itemBySku("GONE-30"))!;
        expect(goneItem.deleted_at).not.toBeNull();
        expect(await prisma.itemStockMovement.count({ where: { item_id: goneItem.id } })).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { item_id: goneItem.id } })).toBe(0);
        expect(await prisma.itemStockBalance.count()).toBe(1);
        expect(result.report.stock_skipped_trash).toEqual([{ sku: "GONE-30", location_id: warehouse, stock_condition: "GOOD", qty: "12.00" }]);
        expect(lines(result)).toContain(`GONE-30 ${warehouse} GOOD 12.00`);
    });

    test("control totals hold: posted keys compare source to target and the skipped part is explicit", async () => {
        const gone = await seedFg("GONE-30", { deleted_at: TRASHED });
        const live = await seedFg("LIVE-30");
        const warehouse = await createWarehouse();
        await createFgStock(gone.id, warehouse, 12, await cutoverMonthDate());
        await createFgStock(live.id, warehouse, 5, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const totals = result.report.control_totals ?? [];
        expect(totals).toContainEqual({ name: "stock_rows", source: "1", target: "1" });
        expect(totals).toContainEqual({ name: `stock_qty:${warehouse}:GOOD`, source: "5.00", target: "5.00" });
        expect(totals).toContainEqual({ name: "stock_skipped_trash_rows", source: "1", target: "1" });
        expect(totals).toContainEqual({ name: "stock_skipped_trash_qty", source: "12.00", target: "12.00" });
        expect(totals.filter((total) => total.source !== total.target)).toEqual([]);
    });

    test("the dry run lists the skipped key and leaves it out of the stock rows", async () => {
        const gone = await seedFg("GONE-30", { deleted_at: TRASHED });
        const live = await seedFg("LIVE-30");
        const warehouse = await createWarehouse();
        await createFgStock(gone.id, warehouse, 12, await cutoverMonthDate());
        await createFgStock(live.id, warehouse, 5, await cutoverMonthDate());

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(result.report.counts!.stock_rows).toBe(1);
        expect(result.report.stock_skipped_trash).toEqual([{ sku: "GONE-30", location_id: warehouse, stock_condition: "GOOD", qty: "12.00" }]);
        expect(lines(result)).toContain(`GONE-30 ${warehouse} GOOD 12.00`);
    });

    test("an unpaired RM in Trash is skipped too", async () => {
        const gone = await seedRm("BTL-GONE", { deleted_at: TRASHED });
        const warehouse = await createWarehouse();
        await createRmStock(gone.id, warehouse, 3, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(await prisma.itemStockBalance.count()).toBe(0);
        expect(result.report.stock_skipped_trash).toEqual([{ sku: "BTL-GONE", location_id: warehouse, stock_condition: "GOOD", qty: "3.00" }]);
    });

    test("a paired RM in Trash follows its live FG: the balance lands on the FG item", async () => {
        const { fg, rm } = await seedPair("A30-GOR");
        await prisma.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: TRASHED } });
        const warehouse = await createWarehouse();
        await createFgStock(fg.id, warehouse, 10, await cutoverMonthDate());
        await createRmStock(rm.id, warehouse, 40, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = (await itemBySku("A30-GOR"))!;
        const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: item.id } });
        expect(Number(balance.qty)).toBe(50);
        expect(result.report.stock_skipped_trash).toEqual([]);
    });

    test("a live paired RM follows its FG in Trash: both rows are skipped and add up", async () => {
        const { fg, rm } = await seedPair("A30-GOR", { deleted_at: TRASHED });
        const warehouse = await createWarehouse();
        await createFgStock(fg.id, warehouse, 10, await cutoverMonthDate());
        await createRmStock(rm.id, warehouse, 40, await cutoverMonthDate());

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(await prisma.itemStockBalance.count()).toBe(0);
        expect(result.report.stock_skipped_trash).toEqual([{ sku: "A30-GOR", location_id: warehouse, stock_condition: "GOOD", qty: "50.00" }]);
    });

    test("no blocker or refusal fires for a key that is skipped: negative, fractional", async () => {
        const { fg: gone, rm } = await seedPair("GONE-30", { deleted_at: TRASHED });
        const warehouse = await createWarehouse();
        await createFgStock(gone.id, warehouse, -4, await cutoverMonthDate());
        await createRmStock(rm.id, warehouse, 2.5, await cutoverMonthDate(), "HOLD");

        const dry = await runDryRun(prisma, { mapping: null });
        expect(dry.preconditionRefusals).toEqual([]);
        expect(dry.blockers).toEqual([]);
        expect(dry.exitCode).toBe(0);

        const result = await runApply(prisma, { mapping: null });
        expect(result.exitCode).toBe(0);
        expect(result.report.stock_skipped_trash).toHaveLength(2);
    });

    test("S12f: a snapshot row of an item in Trash at an unknown location still blocks, because BR31 copies every snapshot row", async () => {
        const gone = await seedFg("GONE-30", { deleted_at: TRASHED });
        await createFgStock(gone.id, `no-such-location-${crypto.randomUUID()}`, 1, await cutoverMonthDate());

        const dry = await runDryRun(prisma, { mapping: null });

        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["HISTORY_LOCATION_UNKNOWN"]);
        expect(dry.exitCode).toBe(1);
    });

    test("a live item still gets its blockers next to a skipped one", async () => {
        const gone = await seedFg("GONE-30", { deleted_at: TRASHED });
        const live = await seedFg("LIVE-30");
        const warehouse = await createWarehouse();
        await createFgStock(gone.id, warehouse, -4, await cutoverMonthDate());
        await createFgStock(live.id, warehouse, -1, await cutoverMonthDate());

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.preconditionRefusals.map((refusal) => refusal.message)).toEqual([`Saldo negatif: LIVE-30 ${warehouse} GOOD`]);
    });
});
