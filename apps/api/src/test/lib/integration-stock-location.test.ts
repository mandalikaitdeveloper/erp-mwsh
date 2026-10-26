import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { lockOutletsForStockWrite } from "../../lib/integration-stock-location.js";

const PREFIX = "isl-";
const ids = { client: "", other: "", free: "", held: "", ended: "", warehouse: "" };

async function cleanupRows() {
    await prisma.integrationStockLocation.deleteMany({ where: { outlet: { slug: { startsWith: PREFIX } } } });
}

beforeAll(async () => {
    await cleanupRows();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "isl_" } } });
    const client = (code: string) => prisma.integrationClient.create({
        data: { code, name: code, scopes: ["integration:stock:write"], created_by: "isl@test.local" },
    });
    ids.client = (await client("isl_pos")).id;
    ids.other = (await client("isl_pos2")).id;
    const outlet = (key: string) => prisma.outlet.create({ data: { slug: `${PREFIX}${key}`, code: `ISL-${key.toUpperCase()}`, name: key } });
    ids.free = (await outlet("free")).id;
    ids.held = (await outlet("held")).id;
    ids.ended = (await outlet("ended")).id;
    ids.warehouse = (await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: "ISL WH", type: ["FINISH_GOODS"] } })).id;
});

const assign = (outletId: string, clientId = ids.client) =>
    prisma.integrationStockLocation.create({ data: { outlet_id: outletId, client_id: clientId, created_by: "isl@test.local" } });

afterEach(cleanupRows);

afterAll(async () => {
    await cleanupRows();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "isl_" } } });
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

describe("lockOutletsForStockWrite", () => {
    test("answers the active client per outlet: free and ended are null, a warehouse id is absent", async () => {
        await assign(ids.held);
        const ended = await assign(ids.ended, ids.other);
        await prisma.integrationStockLocation.update({ where: { id: ended.id }, data: { removed_at: new Date(), removed_by: "isl@test.local" } });

        const result = await prisma.$transaction((tx) => lockOutletsForStockWrite(tx, [ids.held, ids.free, ids.ended, ids.warehouse, ids.held]));

        expect(result).toEqual(new Map([[ids.free, null], [ids.held, ids.client], [ids.ended, null]]));
        expect(await prisma.$transaction((tx) => lockOutletsForStockWrite(tx, []))).toEqual(new Map());
    });

    test("holds the outlet share lock until the caller commits", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let locked!: () => void;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const writer = prisma.$transaction(async (tx) => {
            await lockOutletsForStockWrite(tx, [ids.free]);
            locked();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        // A PrismaPromise is lazy: .then() starts the query now.
        const update = prisma.$executeRaw`UPDATE outlets SET name = name WHERE id = ${ids.free}`.then(() => undefined);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();

        await Promise.all([writer, update]);
    }, 30_000);

    test("reads the assignment after the wait: a save that ended it meanwhile is seen (plan review r1 F1)", async () => {
        const row = await assign(ids.held);
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let locked!: () => void;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        // The "save": outlet FOR UPDATE, then end the assignment, then commit after the writer waits.
        const save = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${ids.held} FOR UPDATE`;
            await tx.integrationStockLocation.update({ where: { id: row.id }, data: { removed_at: new Date(), removed_by: "isl@test.local" } });
            locked();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const writer = prisma.$transaction((tx) => lockOutletsForStockWrite(tx, [ids.held]), { timeout: 20_000 });
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await save;

        expect(await writer).toEqual(new Map([[ids.held, null]]));
    }, 30_000);
});
