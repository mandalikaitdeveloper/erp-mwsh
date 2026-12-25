import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import { ITEM_CSV_COLUMNS, ItemImportPreviewResponseSchema, ItemImportStatusSchema } from "@erp/shared/item/import/import.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as bulk from "../../../modules/application/item/import/bulk/bulk.upsert.js";
import * as importService from "../../../modules/application/item/import/import.service.js";
import type { ItemImportRecord } from "../../../modules/application/item/import/import.schema.js";
import { writeItemImportStatus } from "../../../modules/application/item/import/import-status.shared.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { processItemImportJob } from "../../../modules/application/item/import/queue/item-import.worker.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { unrestrictedSupplierAccess } from "../../../modules/application/item/item-supplier.service.js";
import { TEST_STAFF_ID } from "../../setup.js";

// T11: the import worker and the bulk upsert (BR2, BR8, BR10, AC12, AC13, AC14 import half, D09, D14, N4).

const PREFIX = "IMW-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9932;
const ACTOR = "item-import-worker@test.local";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;
const OTHER: Record<Type, Type> = { FG: "RM", RM: "FG" };

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
// The rows hold the slice 1 cells. The S2B purchase columns follow them as blank cells, which change nothing.
const csv = (type: Type, rows: string[][]): string => {
    const width = ITEM_CSV_COLUMNS[type].length;
    const padded = (row: string[]): string[] => [...row, ...Array<string>(width - row.length).fill("")];
    return [ITEM_CSV_COLUMNS[type].join(","), ...rows.map((row) => padded(row).map(cell).join(","))].join("\n");
};
const row = (type: Type, sku: string, name = `${PREFIX}Item`, category = `${PREFIX}Cat`): string[] =>
    type === "FG"
        ? [sku, name, category, UNIT, "ACTIVE", String(SIZE), "WOMEN", "FALSE", ""]
        : [sku, name, category, UNIT, "ACTIVE", "5", "FALSE", ""];

const seed = (type: Type, sku: string, name = `${PREFIX}Seed`) =>
    type === "FG"
        ? createItem({ type: "FG", data: { sku, name, category: `${PREFIX}Cat`, unit: UNIT, size: SIZE, gender: "WOMEN" } }, "seed@test.local")
        : createItem({ type: "RM", data: { sku, name, category: `${PREFIX}Cat`, unit: UNIT } }, "seed@test.local");

const trash = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });
const bySku = (sku: string) => prisma.item.findUniqueOrThrow({ where: { sku } });

// Preview, execute, and run the queued job the way the worker process does.
const run = async (type: Type, content: string, mode: "update" | "skip" = "update") => {
    const preview = await importService.preview(type, Buffer.from(content), ACTOR, unrestrictedSupplierAccess);
    await importService.execute(type, preview.import_id, ACTOR, mode, unrestrictedSupplierAccess);
    const job = await itemImportQueue.getJob(preview.import_id);
    await processItemImportJob(job!);
    return { preview, status: await importService.getStatus(type, preview.import_id, ACTOR) };
};

async function cleanup(): Promise<void> {
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [SIZE, SIZE + 1] } } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

beforeEach(cleanup);
afterEach(cleanup);
// The queue connection stays open: both test files of this folder share the queue module.
afterAll(cleanup);

describe.each(["FG", "RM"] as const)("%s item import worker", (type) => {
    test("AC12: execute creates the new SKU, updates the live SKU, and writes nothing for the other type", async () => {
        const live = await seed(type, `${PREFIX}AAA`, `${PREFIX}Old name`);
        const other = await seed(OTHER[type], `${PREFIX}GOR-30`, `${PREFIX}Other name`);

        const { preview, status } = await run(type, csv(type, [
            row(type, `${PREFIX}NEW`),
            row(type, live.sku, `${PREFIX}New name`),
            row(type, other.sku, `${PREFIX}Hijack`),
        ]));

        expect(preview.rows.map((r) => r.result)).toEqual(["create", "update", "error"]);
        expect(await bySku(`${PREFIX}NEW`)).toMatchObject({ type, name: `${PREFIX}Item`, version: 1, updated_by: ACTOR, deleted_at: null });
        expect(await bySku(live.sku)).toMatchObject({ type, name: `${PREFIX}New name`, version: live.version + 1, updated_by: ACTOR });
        expect(await bySku(other.sku)).toMatchObject({ type: OTHER[type], name: `${PREFIX}Other name`, version: other.version });
        expect(ItemImportStatusSchema.parse(status)).toMatchObject({
            state: "completed", total: 3, processed: 3, created: 1, updated: 1, restored: 0, failed: 1, failed_reason: null,
        });
        expect(status.errors).toEqual([{ row: 4, sku: other.sku, message: expect.stringContaining(OTHER[type]) }]);
    });

    test("AC13: execute restores a trashed SKU of the same type and updates it", async () => {
        const old = await seed(type, `${PREFIX}FO-OLD`, `${PREFIX}Old name`);
        await trash(old.id);

        const { status } = await run(type, csv(type, [row(type, old.sku, `${PREFIX}Revived`)]));

        expect(await bySku(old.sku)).toMatchObject({ name: `${PREFIX}Revived`, deleted_at: null, version: old.version + 1, type });
        expect(status).toMatchObject({ state: "completed", created: 0, updated: 0, restored: 1, failed: 0 });
    });

    test("BR8: a missing category and a missing unit are created once and shared by the rows", async () => {
        const { status } = await run(type, csv(type, [
            row(type, `${PREFIX}C1`, undefined, `${PREFIX}Brand new category`),
            row(type, `${PREFIX}C2`, undefined, `${PREFIX}brand new category`),
        ]));

        expect(status.created).toBe(2);
        expect(await prisma.itemCategory.count({ where: { name: { startsWith: `${PREFIX}Brand` } } })).toBe(1);
        expect((await bySku(`${PREFIX}C1`)).category_id).toBe((await bySku(`${PREFIX}C2`)).category_id);
        expect(await prisma.unit.count({ where: { name: UNIT } })).toBe(1);
    });

    test("an update keeps the type columns of its own type and a restore clears the Trash mark only for that row", async () => {
        const a = await seed(type, `${PREFIX}KA`);
        const b = await seed(type, `${PREFIX}KB`);
        await trash(b.id);

        await run(type, csv(type, [row(type, a.sku, `${PREFIX}A2`)]));

        expect((await bySku(a.sku)).deleted_at).toBeNull();
        expect((await bySku(b.sku)).deleted_at).not.toBeNull();
        expect((await bySku(b.sku)).version).toBe(b.version);
        const aRow = await bySku(a.sku);
        expect([aRow.size_id !== null, aRow.gender, aRow.min_stock === null ? null : Number(aRow.min_stock), aRow.is_others])
            .toEqual(type === "FG" ? [true, "WOMEN", null, false] : [false, null, 5, false]);
    });

    test("a SKU that a parallel writer takes between the lock and the insert is a row error; the other rows are written (D13)", async () => {
        const ref = await seed(type, `${PREFIX}REF`);
        const preview = await importService.preview(type, Buffer.from(csv(type, [
            row(type, `${PREFIX}NEW-A`),
            row(type, `${PREFIX}RACE`),
            row(type, `${PREFIX}NEW-B`),
        ])), ACTOR, unrestrictedSupplierAccess);
        await importService.execute(type, preview.import_id, ACTOR, "update", unrestrictedSupplierAccess);
        const job = await itemImportQueue.getJob(preview.import_id);

        let release: () => void = () => {};
        let held: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const holding = new Promise<void>((resolve) => { held = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.item.create({
                data: {
                    sku: `${PREFIX}RACE`, type, name: `${PREFIX}Holder`, category_id: ref.category.id, unit_id: (await tx.unit.findFirstOrThrow({ where: { name: UNIT } })).id,
                    ...(type === "FG" ? { size_id: (await tx.finishGoodSize.findFirstOrThrow({ where: { size: SIZE } })).id, gender: "WOMEN" as const } : { min_stock: null, is_others: false }),
                },
            });
            held();
            await gate;
        }, { timeout: 30_000, maxWait: 10_000 });
        await holding;

        const running = processItemImportJob(job!);
        // The batch insert waits on the uncommitted holder row: wait until it blocks, then commit the holder.
        for (let attempt = 0; attempt < 100; attempt++) {
            const blocked = await prisma.$queryRaw<Array<{ pid: number }>>`
                SELECT pid FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%INSERT INTO items%' AND pid <> pg_backend_pid()`;
            if (blocked.length > 0) break;
            await Bun.sleep(50);
        }
        release();
        await holder;
        await running;

        const status = await importService.getStatus(type, preview.import_id, ACTOR);
        expect(status).toMatchObject({ state: "completed", total: 3, processed: 3, created: 2, failed: 1 });
        expect(status.errors).toEqual([{ row: 3, sku: `${PREFIX}RACE`, message: expect.stringContaining("SKU") }]);
        expect((await bySku(`${PREFIX}RACE`)).name).toBe(`${PREFIX}Holder`);
        expect(await prisma.item.count({ where: { sku: { in: [`${PREFIX}NEW-A`, `${PREFIX}NEW-B`] } } })).toBe(2);
    });

    test("1,001 rows run as three batches; a failed batch rolls back whole, its rows become row errors, and the next batch continues", async () => {
        const rows = Array.from({ length: 1001 }, (_, index) => row(type, `${PREFIX}B${String(index).padStart(4, "0")}`));
        const spy = spyOn(bulk, "bulkUpsertItemBatch");
        spy.mockClear();
        spy.mockRejectedValueOnce(new Error("boom"));

        const { status } = await run(type, csv(type, rows));
        spy.mockRestore();

        expect(status).toMatchObject({ state: "completed", total: 1001, processed: 1001, created: 501, failed: 500 });
        expect(status.errors).toHaveLength(100);
        expect(status.errors[0]).toMatchObject({ row: 2, sku: `${PREFIX}B0000` });
        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}B` } } })).toBe(501);
        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}B0` }, AND: { sku: { lt: `${PREFIX}B0500` } } } })).toBe(0);
    }, 60_000);

    test("1,001 rows are all written in three bulk calls", async () => {
        const rows = Array.from({ length: 1001 }, (_, index) => row(type, `${PREFIX}B${String(index).padStart(4, "0")}`));
        const spy = spyOn(bulk, "bulkUpsertItemBatch");
        spy.mockClear();

        const { status } = await run(type, csv(type, rows));

        expect(spy.mock.calls.map((call) => call[2].length)).toEqual([500, 500, 1]);
        spy.mockRestore();
        expect(status).toMatchObject({ state: "completed", processed: 1001, created: 1001, failed: 0 });
    }, 60_000);

    test("the worker refuses to run while another run holds the lock, and writes nothing", async () => {
        const preview = await importService.preview(type, Buffer.from(csv(type, [row(type, `${PREFIX}L`)])), ACTOR, unrestrictedSupplierAccess);
        await importService.execute(type, preview.import_id, ACTOR, "update", unrestrictedSupplierAccess);
        const job = await itemImportQueue.getJob(preview.import_id);
        await redisClient.set(`item-import:${preview.import_id}`, "other-run", "EX", 60);

        await expect(processItemImportJob(job!)).rejects.toThrow();
        expect(await prisma.item.count({ where: { sku: `${PREFIX}L` } })).toBe(0);
        expect(await redisClient.get(`item-import:${preview.import_id}`)).toBe("other-run");

        await redisClient.del(`item-import:${preview.import_id}`);
        await processItemImportJob(job!);

        expect(await prisma.item.count({ where: { sku: `${PREFIX}L` } })).toBe(1);
        expect(await redisClient.get(`item-import:${preview.import_id}`)).toBeNull();
    });

    test("the worker fails when the preview expired, and releases its lock", async () => {
        const preview = await importService.preview(type, Buffer.from(csv(type, [row(type, `${PREFIX}X`)])), ACTOR, unrestrictedSupplierAccess);
        await importService.execute(type, preview.import_id, ACTOR, "update", unrestrictedSupplierAccess);
        const job = await itemImportQueue.getJob(preview.import_id);
        await redisClient.del(...(await redisClient.keys("item-import:preview*")));

        await expect(processItemImportJob(job!)).rejects.toThrow(/kedaluwarsa/);

        expect(await redisClient.get(`item-import:${preview.import_id}`)).toBeNull();
        expect(await prisma.item.count({ where: { sku: `${PREFIX}X` } })).toBe(0);
    });

    test("the worker rejects a job payload that does not match the schema", async () => {
        const job = { data: { import_id: "not-a-guid", type, actorEmail: ACTOR }, updateProgress: async () => {} };

        await expect(processItemImportJob(job as unknown as Parameters<typeof processItemImportJob>[0])).rejects.toThrow();
    });
});

describe.each(["FG", "RM"] as const)("%s import mode and OTHERS (BR6, BR23)", (type) => {
    const withOthers = (sku: string, others: string): string[] => {
        const cells = row(type, sku);
        cells[ITEM_CSV_COLUMNS[type].indexOf("OTHERS")] = others;
        return cells;
    };

    test("OTHERS: TRUE and FALSE are stored; an empty cell is false on a new row and keeps the stored value on an update", async () => {
        const keep = await seed(type, `${PREFIX}KEEP`);
        const flip = await seed(type, `${PREFIX}FLIP`);
        await prisma.item.updateMany({ where: { id: { in: [keep.id, flip.id] } }, data: { is_others: true } });

        const { status } = await run(type, csv(type, [
            withOthers(`${PREFIX}NEW-ON`, "TRUE"),
            withOthers(`${PREFIX}NEW-OFF`, "FALSE"),
            withOthers(`${PREFIX}NEW-EMPTY`, ""),
            withOthers(keep.sku, ""),
            withOthers(flip.sku, "FALSE"),
        ]));

        expect(status).toMatchObject({ state: "completed", created: 3, updated: 2, failed: 0 });
        const stored = await prisma.item.findMany({ where: { sku: { startsWith: PREFIX } }, orderBy: { sku: "asc" }, select: { sku: true, is_others: true } });
        expect(stored.map((item) => [item.sku, item.is_others])).toEqual([
            [`${PREFIX}FLIP`, false],
            [`${PREFIX}KEEP`, true],
            [`${PREFIX}NEW-EMPTY`, false],
            [`${PREFIX}NEW-OFF`, false],
            [`${PREFIX}NEW-ON`, true],
        ]);
    });

    test("AC25: Skip mode creates only the new SKU and skips a live and a trashed SKU without a row error", async () => {
        const live = await seed(type, `${PREFIX}AAA`, `${PREFIX}Live name`);
        const old = await seed(type, `${PREFIX}OLD`, `${PREFIX}Old name`);
        await trash(old.id);

        const { preview, status } = await run(type, csv(type, [
            row(type, live.sku, `${PREFIX}Changed`),
            row(type, old.sku, `${PREFIX}Changed`),
            row(type, `${PREFIX}NEW`),
        ]), "skip");

        expect(preview).toMatchObject({ total: 3, create: 1, update: 1, restore: 1, invalid: 0 });
        expect(status).toMatchObject({ state: "completed", total: 3, processed: 3, created: 1, updated: 0, restored: 0, failed: 0, errors: [] });
        expect(await bySku(`${PREFIX}NEW`)).toMatchObject({ type, deleted_at: null, version: 1 });
        expect(await bySku(live.sku)).toMatchObject({ name: `${PREFIX}Live name`, version: live.version, deleted_at: null });
        const stillTrashed = await bySku(old.sku);
        expect(stillTrashed).toMatchObject({ name: `${PREFIX}Old name`, version: old.version });
        expect(stillTrashed.deleted_at).not.toBeNull();
    });

    test("Skip mode still reports a SKU of the other type as a row error", async () => {
        const other = await seed(OTHER[type], `${PREFIX}GOR-30`);

        const { status } = await run(type, csv(type, [row(type, other.sku), row(type, `${PREFIX}NEW`)]), "skip");

        expect(status).toMatchObject({ state: "completed", created: 1, failed: 1 });
        expect(status.errors).toEqual([{ row: 2, sku: other.sku, message: expect.stringContaining(OTHER[type]) }]);
    });

    test("I1: a retried job starts from zero counters and writes every row, with stale counters in the status", async () => {
        const skus = [`${PREFIX}RT1`, `${PREFIX}RT2`, `${PREFIX}RT3`];
        const preview = await importService.preview(type, Buffer.from(csv(type, skus.map((sku) => row(type, sku)))), ACTOR, unrestrictedSupplierAccess);
        const queued = await importService.execute(type, preview.import_id, ACTOR, "update", unrestrictedSupplierAccess);
        // The state a failed attempt could leave: counters that do not match the database.
        await writeItemImportStatus(preview.import_id, ACTOR, {
            type,
            mode: "update",
            status: { ...queued, state: "running", processed: 1, created: 1, failed: 0 },
        });
        const job = (await itemImportQueue.getJob(preview.import_id))!;

        await processItemImportJob(job);
        const first = await importService.getStatus(type, preview.import_id, ACTOR);

        expect(first).toMatchObject({ state: "completed", total: 3, processed: 3, created: 3, updated: 0, failed: 0 });
        expect(await prisma.item.count({ where: { sku: { in: skus } } })).toBe(3);

        // A second run of the same job: the rows exist now. The counts describe this run, not the sum of both.
        await processItemImportJob(job);
        const second = await importService.getStatus(type, preview.import_id, ACTOR);

        expect(second).toMatchObject({ state: "completed", processed: 3, created: 0, updated: 3, failed: 0 });
        expect(second.created + second.updated + second.restored).toBe(second.total);
        expect(await prisma.item.count({ where: { sku: { in: skus } } })).toBe(3);
    });

    test("I2: a preview cache that fails its schema reads as an expired session", async () => {
        const importId = crypto.randomUUID();
        await redisClient.setex(`item-import:preview:${importId}`, 60, JSON.stringify({ owner: ACTOR, data: { type, rows: "not an array" } }));

        await expect(importService.getPreview(type, importId, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(importService.execute(type, importId, ACTOR, "update", unrestrictedSupplierAccess)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("Skip mode skips a SKU that a parallel writer took after the preview, without a row error", async () => {
        const preview = await importService.preview(type, Buffer.from(csv(type, [row(type, `${PREFIX}RACE`), row(type, `${PREFIX}FREE`)])), ACTOR, unrestrictedSupplierAccess);
        await seed(type, `${PREFIX}RACE`, `${PREFIX}Winner`);
        await importService.execute(type, preview.import_id, ACTOR, "skip", unrestrictedSupplierAccess);
        await processItemImportJob((await itemImportQueue.getJob(preview.import_id))!);

        const status = await importService.getStatus(type, preview.import_id, ACTOR);

        expect(status).toMatchObject({ state: "completed", created: 1, updated: 0, failed: 0 });
        expect((await bySku(`${PREFIX}RACE`)).name).toBe(`${PREFIX}Winner`);
    });
});

describe("AC14 import half: an exported file imports again", () => {
    test("3 FG items exported by the report route preview as 3 update rows without errors, and execute keeps the values", async () => {
        const skus = [`${PREFIX}E1`, `${PREFIX}E2`, `${PREFIX}E3`];
        for (const sku of skus) await seed("FG", sku, `${PREFIX}=Formula ${sku}`);
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["item:fg:read"], is_system: false, email: ACTOR });
        const exported = await app.request("/api/app/item/fg/report/csv", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ scope: "ALL", query: { search: PREFIX } }),
        });
        const content = (await exported.text()).replace(/^﻿/, "");

        const { preview, status } = await run("FG", content);

        expect(ItemImportPreviewResponseSchema.parse(preview)).toMatchObject({ total: 3, create: 0, update: 3, restore: 0, invalid: 0 });
        expect(status).toMatchObject({ state: "completed", updated: 3, failed: 0 });
        expect((await bySku(skus[0]!)).name).toBe(`${PREFIX}=Formula ${skus[0]}`);
    });

    test("an FG export keeps Others on both ways: an item with Others on exports TRUE and imports back with Others on", async () => {
        const on = await seed("FG", `${PREFIX}O-ON`);
        const off = await seed("FG", `${PREFIX}O-OFF`);
        await prisma.item.update({ where: { id: on.id }, data: { is_others: true } });
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["item:fg:read"], is_system: false, email: ACTOR });
        const exported = await app.request("/api/app/item/fg/report/csv", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ scope: "ALL", query: { search: `${PREFIX}O-` } }),
        });
        const content = (await exported.text()).replace(/^﻿/, "");
        await prisma.item.update({ where: { id: on.id }, data: { is_others: false } });
        await prisma.item.update({ where: { id: off.id }, data: { is_others: true } });

        const { status } = await run("FG", content);

        expect(status).toMatchObject({ state: "completed", updated: 2, failed: 0 });
        expect([(await bySku(on.sku)).is_others, (await bySku(off.sku)).is_others]).toEqual([true, false]);
    });
});

// BR7: the import never reads DESCRIPTION. An old file may still hold the header (AC18, AC19, AB6).
describe.each(["FG", "RM"] as const)("BR7: %s import and the DESCRIPTION column", (type) => {
    const withDescription = (cellOfDescription: string, sku: string): string => {
        const header = [...ITEM_CSV_COLUMNS[type], "DESCRIPTION"];
        const cells = row(type, sku, `${PREFIX}New name`);
        const filled = [...cells, ...Array<string>(ITEM_CSV_COLUMNS[type].length - cells.length).fill("")];
        return [header.join(","), [...filled, cellOfDescription].map(cell).join(",")].join("\n");
    };

    test("AC18: the template header has no DESCRIPTION, and a file with exactly those headers imports", async () => {
        expect(ITEM_CSV_COLUMNS[type]).not.toContain("DESCRIPTION");

        const { status } = await run(type, csv(type, [row(type, `${PREFIX}T1`)]));

        expect(status).toMatchObject({ state: "completed", created: 1, failed: 0 });
        expect((await bySku(`${PREFIX}T1`)).description).toBeNull();
    });

    test("AC19: an old file with DESCRIPTION imports, and the stored description stays", async () => {
        const live = await seed(type, `${PREFIX}D1`);
        await prisma.item.update({ where: { id: live.id }, data: { description: "Botol kaca" } });

        const { preview, status } = await run(type, withDescription("Lain", live.sku));

        expect(preview).toMatchObject({ invalid: 0, update: 1 });
        expect(status).toMatchObject({ state: "completed", updated: 1, failed: 0 });
        expect(await bySku(live.sku)).toMatchObject({ name: `${PREFIX}New name`, description: "Botol kaca" });
    });

    test("an old file with DESCRIPTION creates a new item without a description", async () => {
        const { status } = await run(type, withDescription("Lain", `${PREFIX}D2`));

        expect(status).toMatchObject({ state: "completed", created: 1, failed: 0 });
        expect((await bySku(`${PREFIX}D2`)).description).toBeNull();
    });

    test.each([
        ["a formula", "=HYPERLINK(\"http://x\")"],
        ["10,000 characters", "x".repeat(10_000)],
    ])("AB6: a DESCRIPTION cell with %s is ignored", async (_label, value) => {
        const live = await seed(type, `${PREFIX}D3`);
        await prisma.item.update({ where: { id: live.id }, data: { description: "Botol kaca" } });

        const { preview, status } = await run(type, withDescription(value, live.sku));

        expect(preview).toMatchObject({ invalid: 0, update: 1, rows: [{ errors: [] }] });
        expect(status).toMatchObject({ state: "completed", updated: 1, failed: 0 });
        expect((await bySku(live.sku)).description).toBe("Botol kaca");
    });
});

describe.each(["FG", "RM"] as const)("N4: %s query count of one batch (D09)", (type) => {
    const record = (sku: string, index: number): ItemImportRecord => ({
        sku,
        name: `${PREFIX}Item ${index}`,
        category: `${PREFIX}Cat${index % 3}`,
        unit: `${UNIT}`,
        status: "ACTIVE",
        size: type === "FG" ? SIZE + (index % 2) : null,
        gender: type === "FG" ? "UNISEX" : null,
        min_stock: type === "RM" ? 1 : null,
        is_others: false,
    });

    // 40% new, 40% live, 20% in Trash: the same mix at every batch size.
    const batchOf = async (size: number) => {
        const category = await prisma.itemCategory.upsert({ where: { slug: "imw-seed" }, create: { slug: "imw-seed", name: `${PREFIX}seed` }, update: {} });
        const unit = await prisma.unit.upsert({ where: { slug: `${PREFIX}unit`.toLowerCase() }, create: { slug: `${PREFIX}unit`.toLowerCase(), name: UNIT }, update: {} });
        const sizeRow = await prisma.finishGoodSize.upsert({ where: { size: SIZE }, create: { size: SIZE }, update: {} });
        const existing = Array.from({ length: Math.round(size * 0.6) }, (_, index) => ({
            sku: `${PREFIX}${type}${size}-E${index}`,
            type,
            name: `${PREFIX}Old`,
            category_id: category.id,
            unit_id: unit.id,
            size_id: type === "FG" ? sizeRow.id : null,
            gender: type === "FG" ? ("WOMEN" as const) : null,
            min_stock: null,
            is_others: false,
            deleted_at: index % 3 === 2 ? new Date() : null,
        }));
        await prisma.item.createMany({ data: existing });
        const fresh = Array.from({ length: size - existing.length }, (_, index) => `${PREFIX}${type}${size}-N${index}`);
        return [...fresh, ...existing.map((item) => item.sku)].map((sku, index) => ({ row: index + 2, record: record(sku, index) }));
    };

    const countQueries = async (rows: Awaited<ReturnType<typeof batchOf>>) => {
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        const outcome = await prisma.$transaction((tx) => bulk.bulkUpsertItemBatch(tx, type, rows, ACTOR), { timeout: 60_000 });
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        return { calls, outcome };
    };

    test("a batch of 500 rows sends as many statements as a batch of 50 rows, and every row has its effect", async () => {
        const small = await countQueries(await batchOf(50));
        const large = await countQueries(await batchOf(500));

        expect(large.calls).toBe(small.calls);
        // BEGIN, lock, [Prodev member read for FG, S9a BR14], 2 category, 2 unit, [2 size for FG], insert, update, [parameter row insert for FG, S8], COMMIT: the spy must see them all.
        // Recommendation approval T26 (PE3, P2-R5-F2) adds 21 statements to this mix of new, live, and restored rows, the same at every
        // batch size: the planning group read and the unit locks, the re-read after the item locks, the stage guard, and the move rows.
        // The CODE review r1 fixes (T34, C1-R1-F1 to F6) add 17 more, also the same at every batch size: the SUPPLIER_CATEGORY lock and
        // the second plan under it (the batch has restore rows), the group read of the trashed items, the Trash state re-read under the
        // item locks, and the group move of the restore rows (the guard and the re-read of their groups).
        // The CODE branch review r2 fix (BE-R2-F1) adds 1 more, also the same at every batch size: the one read of the items that hold
        // a General WO after the write.
        expect(large.calls).toBe(type === "FG" ? 52 : 48);
        expect(small.outcome).toMatchObject({ created: 20, updated: 20, restored: 10, errors: [] });
        expect(large.outcome).toMatchObject({ created: 200, updated: 200, restored: 100, errors: [] });
        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}${type}500-`, }, deleted_at: null } })).toBe(500);
    }, 60_000);
});
