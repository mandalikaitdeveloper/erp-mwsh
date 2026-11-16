import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as stockService from "../../../../modules/application/inventory/fg/stock/stock.service.js";
import * as rejectService from "../../../../modules/application/inventory/fg/stock/reject/reject.service.js";
import { applyFGStockImport } from "../../../../modules/application/inventory/fg/stock/import/bulk/bulk.upsert.js";
import { deleteItems, seedItem } from "../fg-item.fixture.js";

// Plan 2 (BR6, AC13, AB9): ERP FG writers refuse or skip an outlet that an integration client writes.
const P = "IGM-";
const ACTOR = { id: "igm-actor", email: "igm@test.local" };
const ids = { fg: "", outlet: "", free: "", client: "" };
const OUTLET_CODE = `${P}OUT`;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const currentPeriod = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
const managed = { statusCode: 409, code: "STOCK_LOCATION_INTEGRATION_MANAGED" };

// Documents (reversals first, attachments before documents) and movements of the items of this file.
async function cleanupDocuments() {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: P } }, select: { id: true } });
    const itemIds = items.map((item) => item.id);
    const docs = await prisma.stockConditionDocument.findMany({
        where: { OR: [{ item_id: { in: itemIds } }, { entity_id: { in: itemIds } }, { created_by: ACTOR.email }] }, select: { id: true },
    });
    const docIds = docs.map((doc) => doc.id);
    await prisma.stockMovement.deleteMany({ where: { OR: [{ created_by: ACTOR.email }, { item_id: { in: itemIds } }, { entity_id: { in: itemIds } }] } });
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: docIds } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds }, reversal_of_id: { not: null } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds } } });
}

async function cleanupRows() {
    await prisma.integrationStockLocation.deleteMany({ where: { outlet: { code: { startsWith: P } } } });
    await cleanupDocuments();
    await prisma.itemStock.deleteMany({ where: { item: { sku: { startsWith: P } } } });
}

beforeAll(async () => {
    await prisma.integrationStockLocation.deleteMany({ where: { outlet: { code: { startsWith: P } } } });
    await cleanupDocuments();
    await deleteItems({ sku: { startsWith: P } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.integrationClient.deleteMany({ where: { code: "igm_pos" } });
    ids.fg = (await seedItem({ sku: `${P}FG`, slug: "igm-fg", name: "IGM FG", roles: ["FG"] })).id;
    ids.outlet = (await prisma.outlet.create({ data: { code: OUTLET_CODE, slug: "igm-outlet", name: "IGM Outlet" } })).id;
    ids.free = (await prisma.outlet.create({ data: { code: `${P}FREE`, slug: "igm-free", name: "IGM Free" } })).id;
    ids.client = (await prisma.integrationClient.create({
        data: { code: "igm_pos", name: "IGM POS", scopes: ["integration:stock:write"], created_by: ACTOR.email },
    })).id;
});

afterEach(cleanupRows);

afterAll(async () => {
    await cleanupRows();
    await deleteItems({ sku: { startsWith: P } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.integrationClient.deleteMany({ where: { code: "igm_pos" } });
});

const assign = (outletId = ids.outlet) =>
    prisma.integrationStockLocation.create({ data: { client_id: ids.client, outlet_id: outletId, created_by: ACTOR.email } });
const seedGood = (qty: number) =>
    prisma.itemStock.create({ data: { item_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", period_month: currentPeriod, qty } });
const goodQty = async (locationId = ids.outlet) => {
    const row = await prisma.itemStock.findFirst({
        where: { item_id: ids.fg, location_id: locationId, stock_condition: "GOOD", period_month: currentPeriod },
    });
    return row ? Number(row.qty) : null;
};

const adjustInput = (key = crypto.randomUUID()) => ({
    fg_slug: "igm-fg", location_slug: OUTLET_CODE, mode: "IN" as const, qty: 2, reason: "IGM adjust", idempotency_key: key,
});
const rejectInput = (key = crypto.randomUUID()) => ({
    fg_slug: "igm-fg", location_type: "OUTLET" as const, location_slug: "igm-outlet", occurred_on: today, qty: 1, reason: "IGM reject", idempotency_key: key,
});

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

function gate() {
    let open!: () => void;
    const opened = new Promise<void>((resolve) => { open = resolve; });
    return { open, opened };
}

/**
 * Plan N10: the original request waits on the item lock; a client save then waits on the outlet lock; the retry
 * passes its first replay check and waits behind them. After the original and the save commit, the retry
 * must answer its replay, not 409.
 */
async function retryWhileSaveAssigns<T>(run: () => Promise<T>): Promise<[T, T]> {
    const fgLock = gate();
    const fgHeld = gate();
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM items WHERE id = ${ids.fg} FOR UPDATE`;
        fgHeld.open();
        await fgLock.opened;
    }, { timeout: 20_000 });
    await fgHeld.opened;
    const original = run();
    await waitUntil(async () => (await lockWaiters()) >= 1);

    const saveRelease = gate();
    const saveDone = gate();
    const save = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${ids.outlet} FOR UPDATE`;
        await tx.integrationStockLocation.create({ data: { client_id: ids.client, outlet_id: ids.outlet, created_by: ACTOR.email } });
        saveDone.open();
        await saveRelease.opened;
    }, { timeout: 20_000 });
    await waitUntil(async () => (await lockWaiters()) >= 2);

    const retry = run();
    await waitUntil(async () => (await lockWaiters()) >= 3);
    fgLock.open();
    await holder;
    const first = await original;
    await saveDone.opened;
    saveRelease.open();
    await save;
    return [first, await retry];
}

describe("FG adjust at an outlet of a client", () => {
    test("answers 409 STOCK_LOCATION_INTEGRATION_MANAGED and writes nothing; a free outlet still adjusts", async () => {
        await assign();

        await expect(stockService.adjust(adjustInput(), ACTOR)).rejects.toMatchObject(managed);
        await stockService.adjust({ ...adjustInput(), location_slug: `${P}FREE` }, ACTOR);

        expect(await goodQty()).toBeNull();
        expect(await goodQty(ids.free)).toBe(2);
    });

    test("a retry that waits on the outlet lock of a save answers its replay with one movement (N10)", async () => {
        const key = crypto.randomUUID();

        const [first, retry] = await retryWhileSaveAssigns(() => stockService.adjust(adjustInput(key), ACTOR));

        expect(first.replayed).toBe(false);
        expect(retry.replayed).toBe(true);
        expect(retry.movement_id).toBe(first.movement_id);
        expect(await prisma.stockMovement.count({ where: { idempotency_key: key } })).toBe(1);
        expect(await goodQty()).toBe(2);
    }, 30_000);
});

describe("FG reject at an outlet of a client", () => {
    test("create and reverse answer 409 and write nothing", async () => {
        await seedGood(5);
        const { document } = await rejectService.create(rejectInput(), ACTOR);
        await assign();

        await expect(rejectService.create(rejectInput(), ACTOR)).rejects.toMatchObject(managed);
        await expect(rejectService.reverse(document.slug, { expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: "IGM" }, ACTOR))
            .rejects.toMatchObject(managed);

        expect(await goodQty()).toBe(4);
    });

    test("a refused create or reverse at a managed outlet uses no document number (#135 pre-check)", async () => {
        await seedGood(5);
        const { document } = await rejectService.create(rejectInput(), ACTOR);
        await assign();
        const counter = async (type: "RJF" | "RJR") =>
            (await prisma.stockDocumentSequence.findMany({ where: { document_type: type }, select: { next_value: true } })).map((row) => row.next_value);
        const before = { rjf: await counter("RJF"), rjr: await counter("RJR") };

        await expect(rejectService.create(rejectInput(), ACTOR)).rejects.toMatchObject(managed);
        await expect(rejectService.reverse(document.slug, { expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: "IGM" }, ACTOR))
            .rejects.toMatchObject(managed);

        expect(await counter("RJF")).toEqual(before.rjf);
        expect(await counter("RJR")).toEqual(before.rjr);
    });

    test("a create retry that waits behind a save answers its replay with two movements (N10)", async () => {
        await seedGood(5);
        const key = crypto.randomUUID();

        const [first, retry] = await retryWhileSaveAssigns(() => rejectService.create(rejectInput(key), ACTOR));

        expect(first.replayed).toBe(false);
        expect(retry.replayed).toBe(true);
        expect(retry.document.slug).toBe(first.document.slug);
        const group = await prisma.stockConditionDocument.findUniqueOrThrow({ where: { slug: first.document.slug }, select: { posting_group_id: true } });
        expect(await prisma.stockMovement.count({ where: { posting_group_id: group.posting_group_id } })).toBe(2);
        expect(await goodQty()).toBe(4);
    }, 30_000);

    test("a reverse retry that waits behind a save answers its replay with two movements (N10)", async () => {
        await seedGood(5);
        const { document } = await rejectService.create(rejectInput(), ACTOR);
        const input = { expected_version: document.version, idempotency_key: crypto.randomUUID(), reason: "IGM reverse" };

        const [first, retry] = await retryWhileSaveAssigns(() => rejectService.reverse(document.slug, input, ACTOR));

        expect(first.replayed).toBe(false);
        expect(retry.replayed).toBe(true);
        const group = await prisma.stockConditionDocument.findUniqueOrThrow({ where: { slug: first.document.slug }, select: { posting_group_id: true } });
        expect(await prisma.stockMovement.count({ where: { posting_group_id: group.posting_group_id } })).toBe(2);
        expect(await goodQty()).toBe(5);
    }, 30_000);
});

describe("FG stock import at an outlet of a client (N5)", () => {
    test("skips every row of the managed outlet, zero rows too, with a warning each, and applies a free outlet", async () => {
        await assign();

        const result = await applyFGStockImport([
            { item_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", qty: 7 },
            { item_id: ids.fg, location_id: ids.free, stock_condition: "GOOD", qty: 3 },
            { item_id: ids.fg, location_id: ids.outlet, stock_condition: "REJECT", qty: 0 },
        ], ACTOR.email, currentPeriod);

        expect(result).toMatchObject({ applied: 1, skipped: 2, unchanged: 0 });
        expect(result.warnings).toEqual([
            `Outlet ${OUTLET_CODE} dikelola client integrasi — baris FG ${P}FG (GOOD) dilewati`,
            `Outlet ${OUTLET_CODE} dikelola client integrasi — baris FG ${P}FG (REJECT) dilewati`,
        ]);
        expect(await goodQty()).toBeNull();
        expect(await goodQty(ids.free)).toBe(3);
    });

    test("a row that waits on the outlet lock of a save sees the new assignment and is skipped", async () => {
        const release = gate();
        const held = gate();
        const save = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${ids.outlet} FOR UPDATE`;
            await tx.integrationStockLocation.create({ data: { client_id: ids.client, outlet_id: ids.outlet, created_by: ACTOR.email } });
            held.open();
            await release.opened;
        }, { timeout: 20_000 });
        await held.opened;

        const run = applyFGStockImport([{ item_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", qty: 7 }], ACTOR.email, currentPeriod);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release.open();
        await save;

        expect(await run).toMatchObject({ applied: 0, skipped: 1 });
        expect(await goodQty()).toBeNull();
    }, 30_000);
});
