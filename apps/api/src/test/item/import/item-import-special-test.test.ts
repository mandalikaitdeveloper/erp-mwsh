import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_CSV_COLUMNS } from "@erp/shared/item/import/import.schema";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import * as importService from "../../../modules/application/item/import/import.service.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { processItemImportJob } from "../../../modules/application/item/import/queue/item-import.worker.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { unrestrictedSupplierAccess } from "../../../modules/application/item/item-supplier.service.js";

// qc special-test-required BR4, AC5, AB2, N2: the column SPECIAL TEST REQUIRED of the item import.

const PREFIX = "ISI-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9952;
const ACTOR = "item-import-special@test.local";
const SEED = "seed@test.local";
const NOT_PURCHASABLE = "Wajib uji khusus hanya untuk item yang direncanakan pembelian";

type Type = "FG" | "RM";
type Cells = Record<string, string>;
const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const fileOf = (type: Type, rows: Cells[]): Buffer =>
    Buffer.from(
        [ITEM_CSV_COLUMNS[type].join(","), ...rows.map((values) => ITEM_CSV_COLUMNS[type].map((column) => cell(values[column] ?? "")).join(","))].join("\n"),
    );
const row = (type: Type, sku: string, extra: Cells = {}): Cells => ({
    SKU: sku, NAME: `${PREFIX}Item`, CATEGORY: `${PREFIX}Cat`, UNIT, STATUS: "ACTIVE", OTHERS: "FALSE",
    ...(type === "FG" ? { SIZE: String(SIZE), GENDER: "WOMEN" } : {}),
    ...extra,
});

async function runImport(type: Type, rows: Cells[]) {
    const preview = await importService.preview(type, fileOf(type, rows), ACTOR, unrestrictedSupplierAccess);
    await importService.execute(type, preview.import_id, ACTOR, "update", unrestrictedSupplierAccess);
    await processItemImportJob((await itemImportQueue.getJob(preview.import_id))!);
    return { preview, status: await importService.getStatus(type, preview.import_id, ACTOR) };
}
const previewOf = (type: Type, rows: Cells[]) => importService.preview(type, fileOf(type, rows), ACTOR, unrestrictedSupplierAccess);
const stored = (sku: string) => prisma.item.findUniqueOrThrow({ where: { sku } });

async function cleanup(): Promise<void> {
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("item import: SPECIAL TEST REQUIRED (BR4, AC5)", () => {
    test("an RM row with Ya creates the item with the flag", async () => {
        const { status } = await runImport("RM", [row("RM", `${PREFIX}RM-1`, { "SPECIAL TEST REQUIRED": "Ya" })]);

        expect(status).toMatchObject({ state: "completed", created: 1, failed: 0 });
        expect((await stored(`${PREFIX}RM-1`)).special_test_required).toBe(true);
    });

    test("a blank cell keeps the stored flag on update; Tidak clears it", async () => {
        await createItem({ type: "RM", data: { sku: `${PREFIX}RM-2`, name: "x", category: `${PREFIX}Cat`, unit: UNIT, special_test_required: true } }, SEED);

        await runImport("RM", [row("RM", `${PREFIX}RM-2`)]);
        const kept = (await stored(`${PREFIX}RM-2`)).special_test_required;
        await runImport("RM", [row("RM", `${PREFIX}RM-2`, { "SPECIAL TEST REQUIRED": "tidak" })]);
        const cleared = (await stored(`${PREFIX}RM-2`)).special_test_required;

        expect([kept, cleared]).toEqual([true, false]);
    });

    test("a value other than Ya or Tidak is a row error", async () => {
        const preview = await previewOf("RM", [row("RM", `${PREFIX}RM-3`, { "SPECIAL TEST REQUIRED": "maybe" })]);

        expect(preview.rows[0]).toMatchObject({ result: "error" });
        expect(preview.rows[0]!.errors).toContain("SPECIAL TEST REQUIRED harus Ya atau Tidak");
    });

    test("AB2 an FG row with Ya and no PLAN PURCHASE is a row error in the preview and writes nothing", async () => {
        const preview = await previewOf("FG", [row("FG", `${PREFIX}FG-1`, { "SPECIAL TEST REQUIRED": "Ya" })]);

        expect(preview.rows[0]).toMatchObject({ result: "error" });
        expect(preview.rows[0]!.errors).toContain(NOT_PURCHASABLE);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}FG-1` } })).toBe(0);
    });

    test("an FG row with Ya and PLAN PURCHASE TRUE creates the item with both", async () => {
        const { status } = await runImport("FG", [row("FG", `${PREFIX}FG-2`, { "PLAN PURCHASE": "TRUE", "SPECIAL TEST REQUIRED": "Ya" })]);

        expect(status).toMatchObject({ state: "completed", created: 1, failed: 0 });
        expect(await stored(`${PREFIX}FG-2`)).toMatchObject({ plan_purchase: true, special_test_required: true });
    });

    test("an FG row with Ya, a blank PLAN PURCHASE, and a stored setting on keeps the setting and sets the flag", async () => {
        await createItem({ type: "FG", data: { sku: `${PREFIX}FG-3`, name: "x", category: `${PREFIX}Cat`, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase: true } }, SEED);

        await runImport("FG", [row("FG", `${PREFIX}FG-3`, { "SPECIAL TEST REQUIRED": "Ya" })]);

        expect(await stored(`${PREFIX}FG-3`)).toMatchObject({ plan_purchase: true, special_test_required: true });
    });

    test("N2 an FG row turning PLAN PURCHASE off writes the flag false and the batch passes the CHECK", async () => {
        await createItem({ type: "FG", data: { sku: `${PREFIX}FG-4`, name: "x", category: `${PREFIX}Cat`, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase: true, special_test_required: true } }, SEED);
        await createItem({ type: "FG", data: { sku: `${PREFIX}FG-5`, name: "x", category: `${PREFIX}Cat`, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase: true, special_test_required: true } }, SEED);

        const { status } = await runImport("FG", [
            row("FG", `${PREFIX}FG-4`, { "PLAN PURCHASE": "FALSE" }),
            row("FG", `${PREFIX}FG-5`),
        ]);

        expect(status).toMatchObject({ state: "completed", updated: 2, failed: 0 });
        expect(await stored(`${PREFIX}FG-4`)).toMatchObject({ plan_purchase: false, special_test_required: false });
        expect(await stored(`${PREFIX}FG-5`)).toMatchObject({ plan_purchase: true, special_test_required: true });
    });

    test("an FG row with PLAN PURCHASE FALSE and Ya is a row error (the setting after the row decides)", async () => {
        await createItem({ type: "FG", data: { sku: `${PREFIX}FG-6`, name: "x", category: `${PREFIX}Cat`, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase: true } }, SEED);

        const preview = await previewOf("FG", [row("FG", `${PREFIX}FG-6`, { "PLAN PURCHASE": "FALSE", "SPECIAL TEST REQUIRED": "Ya" })]);

        expect(preview.rows[0]).toMatchObject({ result: "error" });
        expect(preview.rows[0]!.errors).toContain(NOT_PURCHASABLE);
    });
});
