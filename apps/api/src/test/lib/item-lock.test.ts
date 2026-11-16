import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { lockItems } from "../../lib/item-lock.js";

// N3 / flow.md#locks step 3: every item id of an operation, sorted, one SELECT … FOR UPDATE; roles read after the lock.
const PREFIX = "ilk-";
const ids = { dual: "", fg: "", rm: "", general: "" };

async function cleanup() {
    const items = await prisma.item.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const itemIds = items.map((item) => item.id);
    await prisma.finishGoodDetail.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.rawMaterialDetail.deleteMany({ where: { item_id: { in: itemIds } } });
    await prisma.item.deleteMany({ where: { id: { in: itemIds } } });
}

async function createItem(key: string, roles: { fg: boolean; rm: boolean }): Promise<string> {
    const item = await prisma.item.create({ data: { sku: `ILK-${key.toUpperCase()}`, slug: `${PREFIX}${key}`, name: `ILK ${key}` } });
    if (roles.fg) await prisma.finishGoodDetail.create({ data: { item_id: item.id } });
    if (roles.rm) await prisma.rawMaterialDetail.create({ data: { item_id: item.id } });
    return item.id;
}

beforeAll(async () => {
    await cleanup();
    ids.dual = await createItem("dual", { fg: true, rm: true });
    ids.fg = await createItem("fg", { fg: true, rm: false });
    ids.rm = await createItem("rm", { fg: false, rm: true });
    ids.general = await createItem("general", { fg: false, rm: false });
});

afterEach(async () => {
    await prisma.rawMaterialDetail.updateMany({ where: { item_id: { in: Object.values(ids) } }, data: { removed_at: null } });
    await prisma.finishGoodDetail.updateMany({ where: { item_id: { in: Object.values(ids) } }, data: { removed_at: null } });
});

afterAll(cleanup);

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

describe("lockItems", () => {
    test("answers the active roles of each locked item; a missing id is absent and duplicates collapse", async () => {
        await prisma.rawMaterialDetail.update({ where: { item_id: ids.dual }, data: { removed_at: new Date() } });

        const locked = await prisma.$transaction((tx) => lockItems(tx, [ids.rm, ids.dual, "00000000-0000-0000-0000-000000000000", ids.fg, ids.general, ids.rm]));

        expect(locked.size).toBe(4);
        expect(locked.get(ids.dual)).toMatchObject({ id: ids.dual, fg_role: true, rm_role: false, status: "ACTIVE", deleted_at: null });
        expect(locked.get(ids.fg)).toMatchObject({ fg_role: true, rm_role: false });
        expect(locked.get(ids.rm)).toMatchObject({ fg_role: false, rm_role: true });
        expect(locked.get(ids.general)).toMatchObject({ fg_role: false, rm_role: false });
    });

    test("an empty id list locks nothing", async () => {
        expect(await prisma.$transaction((tx) => lockItems(tx, []))).toEqual(new Map());
    });

    test("holds the item row lock until the caller commits", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await lockItems(tx, [ids.fg]);
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        // A PrismaPromise is lazy: .then() starts the query now (L042).
        const update = prisma.$executeRaw`UPDATE items SET name = name WHERE id = ${ids.fg}`.then(() => undefined);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();

        await Promise.all([holder, update]);
    }, 30_000);

    test("reads the roles after the wait: a role removal committed meanwhile is seen (IM4, AC6)", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const removal = prisma.$transaction(async (tx) => {
            await lockItems(tx, [ids.dual]);
            await tx.rawMaterialDetail.update({ where: { item_id: ids.dual }, data: { removed_at: new Date() } });
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const writer = prisma.$transaction((tx) => lockItems(tx, [ids.dual]), { timeout: 20_000 });
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await removal;

        expect((await writer).get(ids.dual)).toMatchObject({ fg_role: true, rm_role: false });
    }, 30_000);

    test("two operations over the same items in opposite order never deadlock (sorted, one statement)", async () => {
        const forward = [ids.dual, ids.fg, ids.rm, ids.general];
        const backward = [...forward].reverse();

        const results = await Promise.allSettled(Array.from({ length: 10 }, (_, index) => prisma.$transaction(async (tx) => {
            const locked = await lockItems(tx, index % 2 === 0 ? forward : backward);
            await tx.$executeRaw`UPDATE items SET updated_at = updated_at WHERE id IN (${ids.dual}, ${ids.general})`;
            return locked.size;
        }, { timeout: 20_000 })));

        expect(results.filter((result) => result.status === "rejected")).toEqual([]);
    }, 30_000);
});
