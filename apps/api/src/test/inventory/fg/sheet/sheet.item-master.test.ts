import { describe, test, expect, beforeEach, afterAll, spyOn } from "bun:test";
import type { Job } from "bullmq";
import prisma from "../../../../config/prisma.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { FG_SHEET_HEADERS } from "@erp/shared/inventory/fg/import/import.schema";
import { handle as handleFG } from "../../../../modules/application/inventory/fg/sheet/sheet.service.js";
import { handle as handleRM, processResyncAll as rmResyncAll } from "../../../../modules/application/inventory/rm/sheet/sheet.service.js";
import * as fgSheetQueue from "../../../../modules/application/inventory/fg/sheet/sheet.queue.js";
import * as rmSheetQueue from "../../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { processItemSheetRekeyJob } from "../../../../modules/application/inventory/sheet-rekey/sheet-rekey.worker.js";
import type { ItemSheetRekeyJobDTO } from "../../../../modules/application/inventory/sheet-rekey/sheet-rekey.schema.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg-item.fixture.js";

/*
 * Plan T6: the FG and RM sheets on the item master (flow.md "Refresh both views", IM20, IM1b) and the
 * one-time release rekey job. Google Sheets is never called (spyOn, sheet-sync tests).
 */

const PREFIX = "SHIM6-";
const SLUG = "shim6-";
const RM_HEADERS = ["SKU", "CATEGORY", "MATERIAL NAME", "UOM", "SUPPLIER", "CURRENCY", "PRICE", "MOQ", "LEAD TIME", "MIN STOCK", "LOCAL/IMPORT", "OTHERS"];

let sheetRows: string[][] = [];
const readRangeSpy = spyOn(GoogleSheetsClient.prototype, "readRange");
const writeRangeSpy = spyOn(GoogleSheetsClient.prototype, "writeRange");
const appendRangeSpy = spyOn(GoogleSheetsClient.prototype, "appendRange");
const deleteRowSpy = spyOn(GoogleSheetsClient.prototype, "deleteRow");
const clearRangeSpy = spyOn(GoogleSheetsClient.prototype, "clearRange");

const cleanup = async () => {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
};

beforeEach(async () => {
    await cleanup();
    sheetRows = [];
    for (const spy of [readRangeSpy, writeRangeSpy, appendRangeSpy, deleteRowSpy, clearRangeSpy]) spy.mockReset();
    readRangeSpy.mockImplementation(async (range: string) => {
        if (range === "A1:J1") return [[...FG_SHEET_HEADERS]];
        if (range === "B1:M1") return [RM_HEADERS];
        return sheetRows;
    });
    writeRangeSpy.mockImplementation(async () => undefined);
    appendRangeSpy.mockImplementation(async () => undefined);
    deleteRowSpy.mockImplementation(async () => undefined);
    clearRangeSpy.mockImplementation(async () => undefined);
});

afterAll(async () => {
    await cleanup();
    for (const spy of [readRangeSpy, writeRangeSpy, appendRangeSpy, deleteRowSpy, clearRangeSpy]) spy.mockRestore();
});

describe("FG and RM sheet jobs on items (T6, IM20)", () => {
    test("the FG delete job after an FG role removal deletes the row of the item slug", async () => {
        const item = await seedItem({ sku: `${PREFIX}FGDEL`, slug: `${SLUG}fgdel`, roles: ["FG", "RM"] });
        await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });
        sheetRows = [["other-slug"], [item.slug]];

        await handleFG({ action: "delete", fgId: item.id });

        expect(deleteRowSpy).toHaveBeenCalledWith(3);
    });

    test("an FG upsert job for an item whose FG role was removed writes nothing", async () => {
        const item = await seedItem({ sku: `${PREFIX}FGOLD`, slug: `${SLUG}fgold`, roles: ["FG", "RM"] });
        await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });

        await handleFG({ action: "upsert", fgId: item.id });

        expect(appendRangeSpy).not.toHaveBeenCalled();
        expect(writeRangeSpy).not.toHaveBeenCalled();
    });

    test("the FG upsert job writes the SKU in column B", async () => {
        const item = await seedItem({ sku: `${PREFIX}FGUP`, slug: `${SLUG}fgup`, roles: ["FG"] });

        await handleFG({ action: "upsert", fgId: item.id });

        const [, values] = appendRangeSpy.mock.calls[0] as [string, string[][]];
        expect(values[0]?.slice(0, 2)).toEqual([item.slug, item.sku]);
    });

    test("the RM upsert job reads the item and writes its SKU and minimum stock", async () => {
        const item = await seedItem({ sku: `${PREFIX}RMUP`, slug: `${SLUG}rmup`, roles: ["RM"] });
        await prisma.rawMaterialDetail.update({ where: { item_id: item.id }, data: { min_stock: 7 } });

        await handleRM({ action: "upsert", rawMaterialId: item.id });

        const [, values] = appendRangeSpy.mock.calls[0] as [string, string[][]];
        expect(values[0]?.[0]).toBe(item.slug);
        expect(values[0]?.[1]).toBe(item.sku);
        expect(values[0]?.[10]).toBe("7");
    });
});

describe("release rekey (T6, flow.md IM20)", () => {
    test("the RM resync-all rewrites the sheet from items: SKU header, canonical slugs only, rows below cleared", async () => {
        const live = await seedItem({ sku: `${PREFIX}RK1`, slug: `${SLUG}rk1`, roles: ["FG", "RM"] });
        await seedItem({ sku: `${PREFIX}RK2`, slug: `${SLUG}rk2`, roles: ["FG"] });
        // reason: processResyncAll reads updateProgress only.
        const job = { updateProgress: async () => undefined } as unknown as Job;

        const result = await rmResyncAll(job);

        expect(writeRangeSpy.mock.calls[0]).toEqual(["A1:M1", [["SLUG", ...RM_HEADERS]]]);
        const written = writeRangeSpy.mock.calls.slice(1).flatMap((call) => (call as [string, string[][]])[1]);
        const ours = written.filter((r) => String(r[1]).startsWith(PREFIX));
        expect(ours.map((r) => r[0])).toEqual([live.slug]);
        expect(clearRangeSpy).toHaveBeenCalledWith(`A${result.total + 2}:M`);
    });

    test("the rekey job queues the FG and the RM resync-all once each", async () => {
        const fgSpy = spyOn(fgSheetQueue, "enqueueFGSheetResyncAll").mockResolvedValue("queued");
        const rmSpy = spyOn(rmSheetQueue, "enqueueRMSheetResyncAll").mockResolvedValue("already_running");
        fgSpy.mockClear();
        rmSpy.mockClear();
        try {
            // reason: the processor reads data only.
            const result = await processItemSheetRekeyJob({ data: { reason: "item-master-release" } } as unknown as Job<ItemSheetRekeyJobDTO>);

            expect(result).toEqual({ fg: "queued", rm: "already_running" });
            expect(fgSpy).toHaveBeenCalledTimes(1);
            expect(rmSpy).toHaveBeenCalledTimes(1);
        } finally {
            fgSpy.mockRestore();
            rmSpy.mockRestore();
        }
    });

    test("the rekey job refuses an unknown payload (J06)", async () => {
        // reason: a tampered payload from Redis.
        const job = { data: { reason: "other" } } as unknown as Job<ItemSheetRekeyJobDTO>;

        await expect(processItemSheetRekeyJob(job)).rejects.toThrow();
    });
});
