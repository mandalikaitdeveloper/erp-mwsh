import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_CSV_COLUMNS, ItemImportStatusSchema } from "@erp/shared/item/import/import.schema";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import * as bulk from "../../../modules/application/item/import/bulk/bulk.upsert.js";
import * as importService from "../../../modules/application/item/import/import.service.js";
import type { ItemImportRecord } from "../../../modules/application/item/import/import.schema.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { processItemImportJob } from "../../../modules/application/item/import/queue/item-import.worker.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { unrestrictedSupplierAccess } from "../../../modules/application/item/shared/item-supplier.shared.js";
import * as conversionService from "../../../modules/application/master/unit-conversion/unit-conversion.service.js";

// Unit conversion and the item import (unit-conversion BR14, N6): a row that moves an item with a
// conversion to another unit is a row error in the preview and in the worker. The import never
// sets or clears a conversion (user Q17).

const PREFIX = "IMUC-";
const SLUG_PREFIX = PREFIX.toLowerCase();
const KG = `${PREFIX}KG`;
const PCS = `${PREFIX}PCS`;
const ACTOR = "item-import-unit-conversion@test.local";
const SIZE = 9941;
const BR14_MESSAGE = "Satuan harus sama dengan satuan dasar konversi item. Hapus konversi di item dulu";

type Type = "FG" | "RM";
let kgId: number;
let conversionId: number;

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const csv = (type: Type, rows: string[][]): string => {
    const width = ITEM_CSV_COLUMNS[type].length;
    const padded = (row: string[]): string[] => [...row, ...Array<string>(width - row.length).fill("")];
    return [ITEM_CSV_COLUMNS[type].join(","), ...rows.map((row) => padded(row).map(cell).join(","))].join("\n");
};
const row = (type: Type, sku: string, unit: string, name = `${PREFIX}Imported`): string[] =>
    type === "FG"
        ? [sku, name, `${PREFIX}Cat`, unit, "ACTIVE", String(SIZE), "WOMEN", "FALSE", ""]
        : [sku, name, `${PREFIX}Cat`, unit, "ACTIVE", "5", "FALSE", ""];

const seedWithConversion = (type: Type, sku: string) =>
    type === "FG"
        ? createItem({ type: "FG", data: { sku, name: `${PREFIX}Seed`, category: `${PREFIX}Cat`, unit: KG, size: SIZE, gender: "WOMEN", unit_conversion_id: conversionId } }, "seed@test.local")
        : createItem({ type: "RM", data: { sku, name: `${PREFIX}Seed`, category: `${PREFIX}Cat`, unit: KG, unit_conversion_id: conversionId } }, "seed@test.local");

const bySku = (sku: string) => prisma.item.findUniqueOrThrow({ where: { sku } });

const run = async (type: Type, content: string) => {
    const preview = await importService.preview(type, Buffer.from(content), ACTOR, unrestrictedSupplierAccess);
    await importService.execute(type, preview.import_id, ACTOR, "update", unrestrictedSupplierAccess);
    const job = await itemImportQueue.getJob(preview.import_id);
    await processItemImportJob(job!);
    return { preview, status: await importService.getStatus(type, preview.import_id, ACTOR) };
};

async function cleanup(): Promise<void> {
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

beforeEach(async () => {
    await cleanup();
    kgId = (await prisma.unit.create({ data: { name: KG, slug: KG.toLowerCase() } })).id;
    await prisma.unit.create({ data: { name: PCS, slug: PCS.toLowerCase() } });
    conversionId = (await conversionService.create({ name: `${PREFIX}Absorb`, base_unit_id: kgId, levels: [] }, ACTOR)).id;
});
afterEach(cleanup);
afterAll(cleanup);

describe.each(["FG", "RM"] as const)("%s item import with a unit conversion", (type) => {
    test("BR14: a row that moves an item to another unit than the conversion base is a row error, and the other rows still import", async () => {
        const kept = await seedWithConversion(type, `${PREFIX}KEEP`);
        const moved = await seedWithConversion(type, `${PREFIX}MOVE`);

        const { preview, status } = await run(type, csv(type, [
            row(type, `${PREFIX}NEW`, PCS),
            row(type, kept.sku, KG, `${PREFIX}Renamed`),
            row(type, moved.sku, PCS, `${PREFIX}Hijack`),
        ]));

        expect(preview.rows.map((r) => r.result)).toEqual(["create", "update", "error"]);
        expect(preview.rows[2]!.errors).toEqual([BR14_MESSAGE]);
        expect(ItemImportStatusSchema.parse(status)).toMatchObject({ state: "completed", created: 1, updated: 1, failed: 1 });
        expect(status.errors).toEqual([{ row: 4, sku: moved.sku, message: BR14_MESSAGE }]);
        expect(await bySku(`${PREFIX}NEW`)).toMatchObject({ unit_conversion_id: null });
        expect(await bySku(kept.sku)).toMatchObject({ name: `${PREFIX}Renamed`, unit_id: kgId, unit_conversion_id: conversionId });
        expect(await bySku(moved.sku)).toMatchObject({ name: `${PREFIX}Seed`, unit_id: kgId, unit_conversion_id: conversionId, version: moved.version });
    });

    test("BR14: the unit match ignores case and spacing, as the unit master does", async () => {
        const item = await seedWithConversion(type, `${PREFIX}CASE`);

        const { preview } = await run(type, csv(type, [row(type, item.sku, `  ${KG.toLowerCase()} `)]));

        expect(preview.rows.map((r) => r.result)).toEqual(["update"]);
        expect(await bySku(item.sku)).toMatchObject({ unit_id: kgId, unit_conversion_id: conversionId, version: item.version + 1 });
    });

    test("BR14: a trashed item keeps its conversion, so a restore row that changes the unit is a row error", async () => {
        const item = await seedWithConversion(type, `${PREFIX}TRASH`);
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });

        const { preview, status } = await run(type, csv(type, [row(type, item.sku, PCS), row(type, `${PREFIX}OTHER`, PCS)]));

        expect(preview.rows.map((r) => r.result)).toEqual(["error", "create"]);
        expect(preview.rows[0]!.errors).toEqual([BR14_MESSAGE]);
        expect(status).toMatchObject({ state: "completed", created: 1, restored: 0, failed: 1 });
        expect(await bySku(item.sku)).toMatchObject({ unit_id: kgId, unit_conversion_id: conversionId });
        expect((await bySku(item.sku)).deleted_at).not.toBeNull();
    });

    test("BR8: an item without a conversion changes its unit by import as before", async () => {
        const plain = await createItem(
            type === "FG"
                ? { type: "FG", data: { sku: `${PREFIX}PLAIN`, name: `${PREFIX}Plain`, category: `${PREFIX}Cat`, unit: KG, size: SIZE, gender: "WOMEN" } }
                : { type: "RM", data: { sku: `${PREFIX}PLAIN`, name: `${PREFIX}Plain`, category: `${PREFIX}Cat`, unit: KG } },
            "seed@test.local",
        );

        const { status } = await run(type, csv(type, [row(type, plain.sku, PCS)]));

        expect(status).toMatchObject({ state: "completed", updated: 1, failed: 0 });
        expect((await bySku(plain.sku)).unit_id).not.toBe(kgId);
    });

    test("BR14 in the worker: the locked re-check gives the same row error when the preview did not see the conversion", async () => {
        const item = await seedWithConversion(type, `${PREFIX}LOCK`);
        const record: ItemImportRecord = {
            sku: item.sku,
            name: `${PREFIX}Hijack`,
            category: `${PREFIX}Cat`,
            unit: PCS,
            status: "ACTIVE",
            size: type === "FG" ? SIZE : null,
            gender: type === "FG" ? "WOMEN" : null,
            min_stock: type === "RM" ? 5 : null,
            is_others: false,
        };

        const outcome = await prisma.$transaction((tx) => bulk.bulkUpsertItemBatch(tx, type, [{ row: 2, record }], ACTOR));

        expect(outcome).toMatchObject({ created: 0, updated: 0, errors: [{ row: 2, sku: item.sku, message: BR14_MESSAGE }] });
        expect(await bySku(item.sku)).toMatchObject({ unit_id: kgId, unit_conversion_id: conversionId, version: item.version });
    });

    test("BR14 held-lock race (D14): a conversion assigned while the batch waits on the item lock gives a row error, and the other rows import", async () => {
        const plain = await createItem(
            type === "FG"
                ? { type: "FG", data: { sku: `${PREFIX}RACE`, name: `${PREFIX}Seed`, category: `${PREFIX}Cat`, unit: KG, size: SIZE, gender: "WOMEN" } }
                : { type: "RM", data: { sku: `${PREFIX}RACE`, name: `${PREFIX}Seed`, category: `${PREFIX}Cat`, unit: KG } },
            "seed@test.local",
        );
        const other = await createItem(
            type === "FG"
                ? { type: "FG", data: { sku: `${PREFIX}FREE`, name: `${PREFIX}Seed`, category: `${PREFIX}Cat`, unit: KG, size: SIZE, gender: "WOMEN" } }
                : { type: "RM", data: { sku: `${PREFIX}FREE`, name: `${PREFIX}Seed`, category: `${PREFIX}Cat`, unit: KG } },
            "seed@test.local",
        );
        const record = (sku: string, unit: string, name: string): ItemImportRecord => ({
            sku,
            name,
            category: `${PREFIX}Cat`,
            unit,
            status: "ACTIVE",
            size: type === "FG" ? SIZE : null,
            gender: type === "FG" ? "WOMEN" : null,
            min_stock: type === "RM" ? 5 : null,
            is_others: false,
        });
        let release!: () => void;
        let ready!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        const holding = new Promise<void>((resolve) => { ready = resolve; });
        // The holder assigns the conversion to the item and keeps the row lock until the batch waits on it.
        const holder = prisma.$transaction(async (tx) => {
            await tx.item.update({ where: { id: plain.id }, data: { unit_conversion_id: conversionId } });
            ready();
            await released;
        }, { timeout: 20_000 });
        await holding;

        const batch = prisma.$transaction(
            (tx) => bulk.bulkUpsertItemBatch(tx, type, [
                { row: 2, record: record(plain.sku, PCS, `${PREFIX}Hijack`) },
                { row: 3, record: record(other.sku, KG, `${PREFIX}Renamed`) },
                { row: 4, record: record(`${PREFIX}NEW`, PCS, `${PREFIX}Created`) },
            ], ACTOR),
            { timeout: 20_000 },
        );
        try {
            let waiting = false;
            for (let attempt = 0; attempt < 400 && !waiting; attempt++) {
                const [state] = await prisma.$queryRaw<Array<{ count: number }>>`
                    SELECT COUNT(*)::int AS count FROM pg_stat_activity
                    WHERE datname = current_database() AND wait_event_type = 'Lock'
                      AND query ILIKE '%FOR UPDATE%' AND query ILIKE '%FROM items%'`;
                waiting = (state?.count ?? 0) >= 1;
                if (!waiting) await Bun.sleep(5);
            }
            expect(waiting).toBe(true);
        } finally {
            release();
            await holder;
        }
        const outcome = await batch;

        expect(outcome).toMatchObject({ created: 1, updated: 1, restored: 0, errors: [{ row: 2, sku: plain.sku, message: BR14_MESSAGE }] });
        expect(await bySku(plain.sku)).toMatchObject({ name: `${PREFIX}Seed`, unit_id: kgId, unit_conversion_id: conversionId });
        expect(await bySku(other.sku)).toMatchObject({ name: `${PREFIX}Renamed`, unit_id: kgId, unit_conversion_id: null });
        expect(await bySku(`${PREFIX}NEW`)).toMatchObject({ name: `${PREFIX}Created` });
    });
});
