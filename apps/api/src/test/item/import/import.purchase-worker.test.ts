import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import type { RequestItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { ITEM_CSV_COLUMNS } from "@erp/shared/item/import/import.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { bulkUpsertItemBatch, type ItemImportBatchRow } from "../../../modules/application/item/import/bulk/bulk.upsert.js";
import type { ItemImportRecord } from "../../../modules/application/item/import/import.schema.js";
import { readItemImportStatus } from "../../../modules/application/item/import/import-status.shared.js";
import * as importService from "../../../modules/application/item/import/import.service.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { processItemImportJob } from "../../../modules/application/item/import/queue/item-import.worker.js";
import { createItem, updateItem } from "../../../modules/application/item/shared/item.shared.js";
import type { SupplierReadAccess } from "../../../modules/application/item/shared/item-supplier.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { lineOf, seedRecipe } from "../../production/recipe/recipe.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";

// S2B worker and bulk upsert (BR4–BR8, BR13, BR15; api.md → Import cell rules; flow.md → Import execute and worker).
// Real Postgres and Redis. The worker runs through `processItemImportJob` with a queued job, as the worker process does.

const PREFIX = "IPW-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9951;
const ACTOR = "item-import-purchase-worker@test.local";
const SEED = "seed@test.local";
const TOKEN_EMAIL = "item-import-purchase-worker-editor@test.local";

const NO_FRAGRANCE: SupplierReadAccess = { general: true, fragrance: false };
const FRAGRANCE: SupplierReadAccess = { general: true, fragrance: true };

// Supplier codes of the fixture. KJ-01 and CBB-01 are general (IDR), AP-01 is fragrance (USD),
// OLD-01 is in Trash, S1 to S6 fill an item to its limit of five rows.
const KJ = `${PREFIX}KJ-01`;
const CBB = `${PREFIX}CBB-01`;
const AP = `${PREFIX}AP-01`;
const OLD = `${PREFIX}OLD-01`;
const FIVE_PLUS_ONE = [1, 2, 3, 4, 5, 6].map((n) => `${PREFIX}S${n}`);

const FRAGRANCE_MESSAGE = "Tidak memiliki akses supplier fragrance";
const PLAN_ON_MESSAGE = "Rencanakan Pembelian harus Ya untuk menyimpan supplier";
const MAX_SUPPLIERS_MESSAGE = "Maksimal 5 supplier per item";
const TRASHED_MESSAGE = "Supplier sudah dihapus, restore dulu via halaman Supplier";

type Type = "FG" | "RM";
type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";
type Cells = Record<string, string>;

const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const rowOf = (type: Type, values: Cells): string[] => ITEM_CSV_COLUMNS[type].map((column) => values[column] ?? "");
const fileOf = (type: Type, rows: Cells[]): string =>
    [ITEM_CSV_COLUMNS[type].join(","), ...rows.map((values) => rowOf(type, values).map(cell).join(","))].join("\n");

// A row with SKU, NAME, CATEGORY, UNIT, STATUS, OTHERS, and the type column (SIZE and GENDER, or MIN STOCK).
const base = (type: Type, sku: string): Cells => ({
    SKU: sku,
    NAME: `${PREFIX}Item`,
    CATEGORY: `${PREFIX}Botol`,
    UNIT,
    STATUS: "ACTIVE",
    OTHERS: "FALSE",
    ...(type === "FG" ? { SIZE: String(SIZE), GENDER: "WOMEN" } : { "MIN STOCK": "5" }),
});

const supplier = (code: string, name: string, extra: { is_fragrance?: boolean; currency?: Currency; deleted_at?: Date } = {}) => ({
    code,
    name,
    slug: code.toLowerCase(),
    country: "Indonesia",
    source: "LOCAL" as const,
    currency: extra.currency ?? "IDR",
    is_fragrance: extra.is_fragrance ?? false,
    deleted_at: extra.deleted_at,
});

const seedSuppliers = () =>
    prisma.supplier.createMany({
        data: [
            supplier(KJ, "PT Kaca Jaya"),
            supplier(CBB, "CV Botol Baru"),
            supplier(AP, "Aroma Prima", { is_fragrance: true, currency: "USD" }),
            supplier(OLD, "PT Kaca Lama", { deleted_at: new Date() }),
            ...FIVE_PLUS_ONE.map((code) => supplier(code, `Pemasok ${code}`)),
        ],
    });

// A supplier row of an item seed or of the side panel. The slug follows the supplier code.
const link = (code: string, unit_price: number, currency: Currency = "IDR", is_preferred = true): RequestItemSupplierDTO => ({
    supplier_slug: code.toLowerCase(),
    unit_price,
    currency,
    min_buy: null,
    lead_time: null,
    is_preferred,
});

const rmSeed = (sku: string, suppliers?: RequestItemSupplierDTO[]) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Seed`, category: `${PREFIX}Botol`, unit: UNIT, ...(suppliers ? { suppliers } : {}) } }, SEED);

const fgSeed = (sku: string, extra: { plan_purchase?: boolean; suppliers?: RequestItemSupplierDTO[] } = {}) =>
    createItem({
        type: "FG",
        data: { sku, name: `${PREFIX}Seed`, category: `${PREFIX}Botol`, unit: UNIT, size: SIZE, gender: "WOMEN", ...extra },
    }, SEED);

const bySku = (sku: string) => prisma.item.findUniqueOrThrow({ where: { sku } });

// The supplier rows of an item in the order of the supplier code, as the tests compare them.
const linksOf = async (sku: string) =>
    (await prisma.itemSupplier.findMany({
        where: { item: { sku } },
        include: { supplier: true },
        orderBy: { supplier: { code: "asc" } },
    })).map((entry) => ({
        code: entry.supplier.code,
        unit_price: Number(entry.unit_price),
        currency: entry.currency,
        is_preferred: entry.is_preferred,
    }));

const record = (sku: string, extra: Partial<ItemImportRecord> = {}): ItemImportRecord => ({
    sku,
    name: `${PREFIX}Item`,
    category: `${PREFIX}Botol`,
    unit: UNIT,
    status: "ACTIVE",
    size: null,
    gender: null,
    min_stock: 5,
    is_others: false,
    ...extra,
});

const buy = (code: string, unit_price: number, currency: Currency | null = null): NonNullable<ItemImportRecord["purchase"]> => ({
    supplier_code: code,
    unit_price,
    currency,
    min_buy: null,
    lead_time: null,
});

// Preview, execute, and run the queued job the way the worker process does.
const run = async (type: Type, content: string, access: SupplierReadAccess = FRAGRANCE, mode: "update" | "skip" = "update") => {
    const preview = await importService.preview(type, Buffer.from(content), ACTOR, access);
    await importService.execute(type, preview.import_id, ACTOR, mode, access);
    await processItemImportJob((await itemImportQueue.getJob(preview.import_id))!);
    return { preview, status: await importService.getStatus(type, preview.import_id, ACTOR) };
};

// Writes one batch in one transaction, as the worker does, without the preview (the worker's own checks).
const batchOf = (type: Type, rows: ItemImportBatchRow[], access: SupplierReadAccess = FRAGRANCE, mode: "update" | "skip" = "update") =>
    prisma.$transaction((tx) => bulkUpsertItemBatch(tx, type, rows, ACTOR, mode, access), { timeout: 60_000, maxWait: 10_000 });

const countStatements = async (run: (tx: Prisma.TransactionClient) => Promise<unknown>): Promise<number> => {
    let calls = 0;
    await prisma.$transaction((tx) => run(countingTx(tx, () => { calls += 1; })), { timeout: 60_000, maxWait: 10_000 });
    return calls;
};

const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: TOKEN_EMAIL });
const RM_EDITOR_FRAGRANCE = ["item:rm:read", "item:rm:write", "supplier:read", "supplier:fragrance:read"];

async function cleanup(): Promise<void> {
    // Recipe lines and headers go before the items they point to (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // Items cascade their supplier rows (BR14); the suppliers go after them (Restrict FK).
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, TOKEN_EMAIL] } } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

beforeEach(async () => {
    await cleanup();
    await seedSuppliers();
});
afterEach(cleanup);
// The queue connection stays open: the other test files of this folder share the queue module.
afterAll(cleanup);

describe("RM import writes the supplier row of a filled SUPPLIER cell", () => {
    test("AC3: a row with SUPPLIER CBB-01 and PRICE 2600 makes CBB-01 preferred and KJ-01 not preferred at 2500.5", async () => {
        const sku = `${PREFIX}BTL-30`;
        await rmSeed(sku, [link(KJ, 2500.5, "IDR", true), link(CBB, 2400, "IDR", false)]);

        const { status } = await run("RM", fileOf("RM", [{ ...base("RM", sku), SUPPLIER: CBB, PRICE: "2600" }]));

        expect(status).toMatchObject({ state: "completed", updated: 1, failed: 0 });
        expect(await linksOf(sku)).toEqual([
            { code: CBB, unit_price: 2600, currency: "IDR", is_preferred: true },
            { code: KJ, unit_price: 2500.5, currency: "IDR", is_preferred: false },
        ]);
    });

    test("AC4: a row with every supplier cell blank changes the name and keeps the two rows and the preferred mark", async () => {
        const sku = `${PREFIX}BTL-30`;
        await rmSeed(sku, [link(KJ, 2500.5, "IDR", false), link(CBB, 2600, "IDR", true)]);
        const before = await linksOf(sku);

        const { status } = await run("RM", fileOf("RM", [{ ...base("RM", sku), NAME: `${PREFIX}Nama Baru` }]));

        expect(status).toMatchObject({ updated: 1, failed: 0 });
        expect((await bySku(sku)).name).toBe(`${PREFIX}Nama Baru`);
        expect(await linksOf(sku)).toEqual(before);
    });

    test("AC5: a new SKU with SUPPLIER KJ-01 and PRICE 3000 gets one preferred row in IDR", async () => {
        const sku = `${PREFIX}BTL-50`;

        const { status } = await run("RM", fileOf("RM", [{ ...base("RM", sku), SUPPLIER: KJ, PRICE: "3000" }]));

        expect(status).toMatchObject({ created: 1, failed: 0 });
        expect(await linksOf(sku)).toEqual([{ code: KJ, unit_price: 3000, currency: "IDR", is_preferred: true }]);
    });

    test("AC7: SUPPLIER NAME is information only: the row links KJ-01 and the supplier name stays PT Kaca Jaya", async () => {
        const sku = `${PREFIX}BTL-30`;
        await rmSeed(sku);

        const { status } = await run("RM", fileOf("RM", [{ ...base("RM", sku), SUPPLIER: KJ, "SUPPLIER NAME": "Nama Lain", PRICE: "2000" }]));

        expect(status).toMatchObject({ updated: 1, failed: 0 });
        expect(await linksOf(sku)).toEqual([{ code: KJ, unit_price: 2000, currency: "IDR", is_preferred: true }]);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { code: KJ } })).name).toBe("PT Kaca Jaya");
    });

    test("AC9: a blank CURRENCY gives the new row the supplier currency IDR and keeps the CNY of the existing row", async () => {
        const lbl = `${PREFIX}LBL-01`;
        const fo = `${PREFIX}FO-AAA`;
        await rmSeed(lbl);
        await rmSeed(fo, [link(AP, 1000, "CNY", true)]);

        const { status } = await run("RM", fileOf("RM", [
            { ...base("RM", lbl), SUPPLIER: KJ, PRICE: "1000" },
            { ...base("RM", fo), SUPPLIER: AP, PRICE: "1500" },
        ]));

        expect(status).toMatchObject({ updated: 2, failed: 0 });
        expect(await linksOf(lbl)).toEqual([{ code: KJ, unit_price: 1000, currency: "IDR", is_preferred: true }]);
        expect(await linksOf(fo)).toEqual([{ code: AP, unit_price: 1500, currency: "CNY", is_preferred: true }]);
    });

    test("AC10: a sixth supplier is a row error 'Maksimal 5 supplier per item', and a row with one of the five updates that row", async () => {
        const full = FIVE_PLUS_ONE.slice(0, 5);
        const first = `${PREFIX}BTL-30`;
        const second = `${PREFIX}BTL-60`;
        await rmSeed(first, full.map((code, index) => link(code, 1000 + index, "IDR", index === 0)));
        await rmSeed(second, full.map((code, index) => link(code, 1000 + index, "IDR", index === 0)));
        const firstBefore = await linksOf(first);

        const { status } = await run("RM", fileOf("RM", [
            { ...base("RM", first), SUPPLIER: FIVE_PLUS_ONE[5]!, PRICE: "100" },
            { ...base("RM", second), SUPPLIER: FIVE_PLUS_ONE[0]!, PRICE: "777" },
        ]));

        expect(status).toMatchObject({ updated: 1, failed: 1 });
        expect(status.errors).toEqual([{ row: 2, sku: first, message: MAX_SUPPLIERS_MESSAGE }]);
        expect(await linksOf(first)).toEqual(firstBefore);
        expect(await linksOf(second)).toContainEqual({ code: FIVE_PLUS_ONE[0]!, unit_price: 777, currency: "IDR", is_preferred: true });
        expect(await linksOf(second)).toHaveLength(5);
    });

    test("AC14 and AB2: without the fragrance key, a fragrance supplier and a fragrance item are row errors, and a blank supplier row still updates the name", async () => {
        const btl = `${PREFIX}BTL-30`;
        const aaa = `${PREFIX}FO-AAA`;
        const bbb = `${PREFIX}FO-BBB`;
        await rmSeed(btl);
        await rmSeed(aaa, [link(AP, 2000, "USD", true)]);
        await rmSeed(bbb, [link(AP, 2000, "USD", true)]);

        const { status } = await run("RM", fileOf("RM", [
            { ...base("RM", btl), SUPPLIER: AP, PRICE: "1000" },
            { ...base("RM", aaa), SUPPLIER: KJ, PRICE: "900" },
            { ...base("RM", bbb), NAME: `${PREFIX}Nama Baru` },
        ]), NO_FRAGRANCE);

        expect(status).toMatchObject({ state: "completed", total: 3, updated: 1, failed: 2 });
        expect(status.errors).toEqual([
            { row: 2, sku: btl, message: FRAGRANCE_MESSAGE },
            { row: 3, sku: aaa, message: FRAGRANCE_MESSAGE },
        ]);
        expect(await linksOf(btl)).toEqual([]);
        expect(await linksOf(aaa)).toEqual([{ code: AP, unit_price: 2000, currency: "USD", is_preferred: true }]);
        expect((await bySku(bbb)).name).toBe(`${PREFIX}Nama Baru`);
    });

    test("AC25: in skip mode BTL-30 is left alone with its rows, and new BTL-60 gets KJ-01 as its preferred row", async () => {
        const existing = `${PREFIX}BTL-30`;
        const added = `${PREFIX}BTL-60`;
        await rmSeed(existing, [link(CBB, 2400, "IDR", true)]);

        const { status } = await run("RM", fileOf("RM", [
            { ...base("RM", existing), SUPPLIER: CBB, PRICE: "9999" },
            { ...base("RM", added), SUPPLIER: KJ, PRICE: "3000" },
        ]), FRAGRANCE, "skip");

        expect(status).toMatchObject({ failed: 0, created: 1, updated: 0 });
        expect(await linksOf(existing)).toEqual([{ code: CBB, unit_price: 2400, currency: "IDR", is_preferred: true }]);
        expect(await linksOf(added)).toEqual([{ code: KJ, unit_price: 3000, currency: "IDR", is_preferred: true }]);
    });

    test("a row with SUPPLIER kj-01 links to the supplier with code KJ-01", async () => {
        const sku = `${PREFIX}BTL-70`;

        const { status } = await run("RM", fileOf("RM", [{ ...base("RM", sku), SUPPLIER: KJ.toLowerCase(), PRICE: "1200" }]));

        expect(status).toMatchObject({ created: 1, failed: 0 });
        expect(await linksOf(sku)).toEqual([{ code: KJ, unit_price: 1200, currency: "IDR", is_preferred: true }]);
    });

    test("AC15: a fragrance supplier that the side panel adds before execute fails the row in the worker and writes no KJ-01 row", async () => {
        const sku = `${PREFIX}LBL-01`;
        const lbl = await rmSeed(sku);
        const preview = await importService.preview(
            "RM",
            Buffer.from(fileOf("RM", [{ ...base("RM", sku), SUPPLIER: KJ, PRICE: "1000" }])),
            ACTOR,
            NO_FRAGRANCE,
        );
        expect(preview).toMatchObject({ invalid: 0, update: 1 });
        // The side panel adds the fragrance row after the preview and before the execute.
        await updateItem({
            id: lbl.id,
            type: "RM",
            data: { name: `${PREFIX}Seed`, category: `${PREFIX}Botol`, unit: UNIT, version: lbl.version, suppliers: [link(AP, 1500, "IDR", true)] },
        }, SEED);

        await importService.execute("RM", preview.import_id, ACTOR, "update", NO_FRAGRANCE);
        await processItemImportJob((await itemImportQueue.getJob(preview.import_id))!);
        const status = await importService.getStatus("RM", preview.import_id, ACTOR);

        expect(status).toMatchObject({ updated: 0, failed: 1 });
        expect(status.errors).toEqual([{ row: 2, sku, message: FRAGRANCE_MESSAGE }]);
        expect(await linksOf(sku)).toEqual([{ code: AP, unit_price: 1500, currency: "IDR", is_preferred: true }]);
    });

    test("L5: a stored supplier access with string booleans reads as no access, and the worker refuses a fragrance row", async () => {
        const sku = `${PREFIX}L5-01`;
        await rmSeed(sku);
        const preview = await importService.preview(
            "RM",
            Buffer.from(fileOf("RM", [{ ...base("RM", sku), SUPPLIER: AP, PRICE: "1500" }])),
            ACTOR,
            FRAGRANCE,
        );
        expect(preview).toMatchObject({ invalid: 0, update: 1 });
        await importService.execute("RM", preview.import_id, ACTOR, "update", FRAGRANCE);

        // A damaged status value: the booleans are strings, as a bad write to Redis would leave them.
        const key = `item-import:status:${preview.import_id}`;
        const envelope = JSON.parse((await redisClient.get(key)) ?? "{}") as { owner: string; data: Record<string, unknown> };
        envelope.data.supplier_access = { general: "false", fragrance: "true" };
        await redisClient.set(key, JSON.stringify(envelope), "KEEPTTL");

        expect((await readItemImportStatus(preview.import_id, ACTOR))?.supplier_access).toEqual({ general: false, fragrance: false });
        await processItemImportJob((await itemImportQueue.getJob(preview.import_id))!);
        const status = await importService.getStatus("RM", preview.import_id, ACTOR);

        expect(status).toMatchObject({ updated: 0, failed: 1 });
        expect(status.errors).toEqual([{ row: 2, sku, message: FRAGRANCE_MESSAGE }]);
        expect(await linksOf(sku)).toEqual([]);
    });
});

describe("FG import sets PLAN PURCHASE and its supplier row", () => {
    test("AC11: a row with SUPPLIER KJ-01 and PLAN PURCHASE blank on an item with the setting off is a row error, and the other row runs", async () => {
        const sku = `${PREFIX}GOR-30`;
        const other = `${PREFIX}GOR-60`;
        await fgSeed(sku);

        const { status } = await run("FG", fileOf("FG", [
            { ...base("FG", sku), SUPPLIER: KJ, PRICE: "500" },
            base("FG", other),
        ]));

        expect(status).toMatchObject({ created: 1, failed: 1 });
        expect(status.errors).toEqual([{ row: 2, sku, message: PLAN_ON_MESSAGE }]);
        expect(await bySku(sku)).toMatchObject({ plan_purchase: false });
        expect(await linksOf(sku)).toEqual([]);
        expect(await linksOf(other)).toEqual([]);
    });

    test("AC11: PLAN PURCHASE TRUE turns the setting on and KJ-01 becomes the preferred row", async () => {
        const sku = `${PREFIX}GOR-30`;
        await fgSeed(sku);

        const { status } = await run("FG", fileOf("FG", [{ ...base("FG", sku), "PLAN PURCHASE": "TRUE", SUPPLIER: KJ, PRICE: "500" }]));

        expect(status).toMatchObject({ updated: 1, failed: 0 });
        expect(await bySku(sku)).toMatchObject({ plan_purchase: true });
        expect(await linksOf(sku)).toEqual([{ code: KJ, unit_price: 500, currency: "IDR", is_preferred: true }]);
    });

    test("AC13: a new SKU with PLAN PURCHASE blank and no supplier has the setting off and no supplier row", async () => {
        const sku = `${PREFIX}GOR-50`;

        const { status } = await run("FG", fileOf("FG", [base("FG", sku)]));

        expect(status).toMatchObject({ created: 1, failed: 0 });
        expect(await bySku(sku)).toMatchObject({ plan_purchase: false });
        expect(await linksOf(sku)).toEqual([]);
    });
});

describe("races and statement count of the worker batch", () => {
    test("AB3: a side panel save that holds the item lock makes the import wait, and one preferred row remains", async () => {
        const sku = `${PREFIX}BTL-30`;
        const item = await rmSeed(sku, [link(CBB, 2400, "IDR", true), link(KJ, 2500.5, "IDR", false)]);
        // The side panel save: it takes the item lock, moves the preferred mark to KJ-01, and holds the lock.
        const panel = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR UPDATE`;
            await tx.itemSupplier.updateMany({ where: { item_id: item.id, is_preferred: true }, data: { is_preferred: false } });
            await tx.itemSupplier.updateMany({ where: { item_id: item.id, supplier: { code: KJ } }, data: { is_preferred: true } });
        });
        try {
            const batch = batchOf("RM", [{ row: 2, record: record(sku, { purchase: buy(CBB, 2600) }) }]);
            await waitForLockWaiters(1);
            await panel.release();
            const outcome = await batch;

            expect(outcome).toMatchObject({ created: 0, updated: 1, errors: [] });
        } finally {
            await panel.release();
        }
        expect(await linksOf(sku)).toEqual([
            { code: CBB, unit_price: 2600, currency: "IDR", is_preferred: true },
            { code: KJ, unit_price: 2500.5, currency: "IDR", is_preferred: false },
        ]);
    });

    test("AC27: a side panel save at version 3 after an import answers 409 STALE_VERSION, and the item keeps one preferred row", async () => {
        const sku = `${PREFIX}BTL-30`;
        const item = await rmSeed(sku, [link(CBB, 2400, "IDR", true), link(KJ, 2500, "IDR", false)]);
        await prisma.item.update({ where: { id: item.id }, data: { version: 3 } });
        // The import updates the item, so the version becomes 4 while the editor still holds 3.
        await run("RM", fileOf("RM", [{ ...base("RM", sku), NAME: `${PREFIX}Baru` }]));

        const response = await app.request(`/api/app/item/rm/${item.id}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${await token(RM_EDITOR_FRAGRANCE)}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                name: `${PREFIX}Editor`,
                category: `${PREFIX}Botol`,
                unit: UNIT,
                version: 3,
                suppliers: [{ supplier_slug: KJ.toLowerCase(), unit_price: 2700, currency: "IDR", is_preferred: true }],
            }),
        });

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "STALE_VERSION" });
        const links = await linksOf(sku);
        expect(links.filter((link) => link.is_preferred)).toHaveLength(1);
        expect(links.length).toBeLessThanOrEqual(5);
        expect(await bySku(sku)).toMatchObject({ name: `${PREFIX}Baru`, version: 4 });
    });

    test("N9: a supplier trashed while the batch waits for its lock is a row error, and the item keeps its row", async () => {
        const sku = `${PREFIX}BTL-30`;
        await rmSeed(sku, [link(KJ, 2500, "IDR", true)]);
        const before = await bySku(sku);
        const trash = await holdLock(async (tx) => {
            await tx.supplier.update({ where: { code: CBB }, data: { deleted_at: new Date() } });
        });
        try {
            const batch = batchOf("RM", [{ row: 2, record: record(sku, { purchase: buy(CBB, 2600) }) }]);
            await waitForLockWaiters(1);
            await trash.release();
            const outcome = await batch;

            expect(outcome).toMatchObject({ created: 0, updated: 0 });
            expect(outcome.errors).toEqual([{ row: 2, sku, message: TRASHED_MESSAGE }]);
        } finally {
            await trash.release();
        }
        expect(await linksOf(sku)).toEqual([{ code: KJ, unit_price: 2500, currency: "IDR", is_preferred: true }]);
        expect(await bySku(sku)).toMatchObject({ name: before.name, version: before.version });
    });

    test("fixed statement count: one row and twenty rows issue the same number of statements", async () => {
        // The first batch creates the category and the unit, so both counted batches find them.
        await batchOf("RM", [{ row: 2, record: record(`${PREFIX}W-0`, { purchase: buy(KJ, 1000) }) }]);
        const one = await countStatements((tx) =>
            bulkUpsertItemBatch(tx, "RM", [{ row: 2, record: record(`${PREFIX}C-1`, { purchase: buy(KJ, 1000) }) }], ACTOR, "update", FRAGRANCE));
        const twenty: ItemImportBatchRow[] = Array.from({ length: 20 }, (_, index) => ({
            row: index + 2,
            record: record(`${PREFIX}C-${index + 10}`, { purchase: buy(KJ, 1000 + index) }),
        }));
        const many = await countStatements((tx) => bulkUpsertItemBatch(tx, "RM", twenty, ACTOR, "update", FRAGRANCE));

        expect(await prisma.item.count({ where: { sku: { startsWith: `${PREFIX}C-` } } })).toBe(21);
        expect(one).toBeGreaterThan(0);
        expect(many).toBe(one);
    });
});

// BR30: the worker re-checks a turned-off component under the item lock, after the preview (N9).
const RECIPE_USED_MESSAGE = "Rencanakan Pembelian tidak bisa dimatikan selama item dipakai di resep";

describe("AC59: the worker refuses a row whose component entered a live recipe after the preview", () => {
    test("AC59 a row becomes a row error, the other row runs, and the component keeps the setting", async () => {
        const sku = `${PREFIX}KEM-GIF`;
        const other = `${PREFIX}GOR-60`;
        const kem = await fgSeed(sku, { plan_purchase: true });
        await fgSeed(other, { plan_purchase: true });
        const gift = await fgSeed(`${PREFIX}GS15-B`);
        const content = fileOf("FG", [
            { ...base("FG", sku), "PLAN PURCHASE": "FALSE" },
            { ...base("FG", other), "PLAN PURCHASE": "FALSE" },
        ]);
        // The preview passes: no recipe uses the component yet.
        const preview = await importService.preview("FG", Buffer.from(content), ACTOR, FRAGRANCE);
        expect(preview.invalid).toBe(0);
        // A recipe saves the component after the preview and before the worker runs.
        await seedRecipe(gift.id, [lineOf(kem.id, 1)]);

        await importService.execute("FG", preview.import_id, ACTOR, "update", FRAGRANCE);
        await processItemImportJob((await itemImportQueue.getJob(preview.import_id))!);
        const status = await importService.getStatus("FG", preview.import_id, ACTOR);

        expect(status).toMatchObject({ updated: 1, failed: 1 });
        expect(status.errors).toEqual([{ row: 2, sku, message: RECIPE_USED_MESSAGE }]);
        expect(await bySku(sku)).toMatchObject({ plan_purchase: true, version: kem.version });
        expect(await bySku(other)).toMatchObject({ plan_purchase: false });
    });
});
