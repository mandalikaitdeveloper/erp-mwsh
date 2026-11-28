import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import type { Prisma, WarehouseType } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { saveOutletSupplies } from "../../../modules/application/warehouse/outlet-supply/outlet-supply.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";

// Outlet supply save of Detail Gudang (ux-flow BR8-BR12, flow.md → Outlet supply save, Lock order):
// AC10, AC14 (a, b), AB4, and the scope check (404). Warehouse slugs and Outlet slugs use the prefix `ostest-`.
const ALL: WarehouseScope = { all: true };
const PREFIX = "ostest-";
const FG: WarehouseType[] = ["FINISH_GOODS"];

type Fx = { id: string; slug: string };

async function warehouse(key: string, type: WarehouseType[] = FG): Promise<Fx> {
    return prisma.warehouse.create({
        data: { slug: `${PREFIX}${key}`, name: `OSTEST ${key.toUpperCase()}`, type },
        select: { id: true, slug: true },
    });
}

async function outlet(key: string): Promise<Fx> {
    return prisma.outlet.create({
        data: { slug: `${PREFIX}${key}`, code: `OSTEST-${key.toUpperCase()}`, name: `OSTEST ${key.toUpperCase()}` },
        select: { id: true, slug: true },
    });
}

async function link(o: Fx, w: Fx, priority: number): Promise<void> {
    await prisma.outletWarehouse.create({ data: { outlet_id: o.id, warehouse_id: w.id, priority } });
}

// The rows of one Outlet as `warehouse-slug:priority`, ordered by priority.
async function rowsOf(outletId: string): Promise<string[]> {
    const rows = await prisma.outletWarehouse.findMany({
        where: { outlet_id: outletId },
        orderBy: { priority: "asc" },
        select: { priority: true, warehouse: { select: { slug: true } } },
    });
    return rows.map((r) => `${r.warehouse.slug}:${r.priority}`);
}

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

type Outcome = { ok: true } | { ok: false; reason: { statusCode?: number; code?: string; message?: string } };
const settle = (p: Promise<unknown>): Promise<Outcome> =>
    p.then(() => ({ ok: true as const }), (reason: { statusCode?: number; code?: string; message?: string }) => ({ ok: false as const, reason }));

describe("outlet supply: AC10 priorities after add and remove", () => {
    test("AC10: adding O2 from Pusat SBY makes it the last priority; removing O2 from Bali renumbers 1..n", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        await warehouse("sby");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);

        await saveOutletSupplies(`${PREFIX}sby`, [o2.slug], ALL);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`, `${PREFIX}sby:3`]);

        await saveOutletSupplies(`${PREFIX}bali`, [], ALL);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}sby:2`]);
    });
});

describe("outlet supply: AC14 held-lock races, both cases commit with 1..n priorities", () => {
    test("AC14 (a): an Outlet update of O2 (a new name) holds the O2 lock; Pusat SBY then adds O2, no deadlock, priorities 1..n", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        const sby = await warehouse("sby");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);
        // The Outlet update (outlet.service.ts:188-201): lock O2, then change its name. It writes no supply row (BR23).
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT code FROM outlets WHERE id = ${o2.id} FOR UPDATE`;
            await tx.outlet.update({ where: { id: o2.id }, data: { name: "OSTEST O2 BARU" } });
        });

        const add = settle(saveOutletSupplies(sby.slug, [o2.slug], ALL));
        await waitForLockWaiters(1);
        await held.release();

        expect((await add).ok).toBe(true);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`, `${PREFIX}sby:3`]);
    });

    test("AC14 (b): a Cibubur save that adds O2 holds the O2 lock; Pusat SBY then adds O2 after it, no deadlock", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        const cbb = await warehouse("cbb");
        const sby = await warehouse("sby");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);
        // The Cibubur save: lock O2, then append Cibubur at the last priority (3).
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${o2.id} FOR UPDATE`;
            await tx.outletWarehouse.create({ data: { outlet_id: o2.id, warehouse_id: cbb.id, priority: 3 } });
        });

        const add = settle(saveOutletSupplies(sby.slug, [o2.slug], ALL));
        await waitForLockWaiters(1);
        await held.release();

        expect((await add).ok).toBe(true);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`, `${PREFIX}cbb:3`, `${PREFIX}sby:4`]);
    });
});

// BR25 / AC33: "Jadikan utama" on an Outlet makes this Warehouse priority 1; the others keep their order after it.
describe("outlet supply: AC33 Jadikan utama (BR25)", () => {
    test("AC33: Cibubur picks Jadikan utama on O2; O2 ends gfg-cbb 1, gfg-bdg 2, gfg-bali 3", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        const cbb = await warehouse("cbb");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);
        await link(o2, cbb, 3);

        await saveOutletSupplies(cbb.slug, [o2.slug], ALL, [o2.slug]);

        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}cbb:1`, `${PREFIX}bdg:2`, `${PREFIX}bali:3`]);
    });

    test("AC33: Jadikan utama moves only the listed Outlets; an unlisted Outlet keeps its order", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        const cbb = await warehouse("cbb");
        const o2 = await outlet("o2");
        const o4 = await outlet("o4");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);
        await link(o2, cbb, 3);
        await link(o4, bdg, 1);
        await link(o4, cbb, 2);

        await saveOutletSupplies(cbb.slug, [o2.slug, o4.slug], ALL, [o2.slug]);

        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}cbb:1`, `${PREFIX}bdg:2`, `${PREFIX}bali:3`]);
        expect(await rowsOf(o4.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}cbb:2`]);
    });

    test("AC33: a primary Outlet that already has this Warehouse at 1 is a no-op; its rows are not rewritten", async () => {
        const bdg = await warehouse("bdg");
        const cbb = await warehouse("cbb");
        const o2 = await outlet("o2");
        await link(o2, cbb, 1);
        await link(o2, bdg, 2);
        // A rewrite of the rows sets a new created_at; an unchanged row keeps the one from link().
        const createdAt = async () =>
            (await prisma.outletWarehouse.findMany({ where: { outlet_id: o2.id }, orderBy: { priority: "asc" }, select: { created_at: true } }))
                .map((r) => r.created_at.toISOString());
        const before = await createdAt();

        await saveOutletSupplies(cbb.slug, [o2.slug], ALL, [o2.slug]);

        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}cbb:1`, `${PREFIX}bdg:2`]);
        expect(await createdAt()).toEqual(before);
    });

    test("AC33: a primary Outlet outside outlet_slugs answers 422 and changes no row", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        const cbb = await warehouse("cbb");
        const o1 = await outlet("o1");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);
        await link(o2, cbb, 3);

        // o1 is not in the Warehouse list of Outlets to supply, so the save would also remove cbb from o2 if it ran.
        await expect(saveOutletSupplies(cbb.slug, [o1.slug], ALL, [o2.slug]))
            .rejects.toMatchObject({ statusCode: 422 });
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`, `${PREFIX}cbb:3`]);
        expect(await rowsOf(o1.id)).toEqual([]);
    });
});

describe("outlet supply: AB4 last supplier race", () => {
    test("AB4: two removals of O2 from Bdg and from Bali run in parallel; one commits, one is refused, O2 keeps one supplier", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${o2.id} FOR UPDATE`;
        });

        const fromBdg = settle(saveOutletSupplies(bdg.slug, [], ALL));
        const fromBali = settle(saveOutletSupplies(bali.slug, [], ALL));
        await waitForLockWaiters(2);
        await held.release();
        const outcomes = await Promise.all([fromBdg, fromBali]);

        const committed = outcomes.filter((o) => o.ok);
        const refused = outcomes.filter((o): o is Extract<Outcome, { ok: false }> => !o.ok);
        expect(committed).toHaveLength(1);
        expect(refused).toHaveLength(1);
        expect(refused[0]!.reason).toMatchObject({ statusCode: 400, code: "WAREHOUSE_OUTLET_SUPPLY_INVALID" });
        expect(refused[0]!.reason.message).toContain("OSTEST O2");
        expect(await rowsOf(o2.id)).toHaveLength(1);
    });
});

describe("outlet supply: held-lock race with a hard delete of a requested Outlet", () => {
    test("400 naming the Outlet when a trash clean hard-deletes it while the save waits; no row changes", async () => {
        const bdg = await warehouse("bdg");
        const sby = await warehouse("sby");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await prisma.outlet.update({ where: { id: o2.id }, data: { deleted_at: new Date() } });
        // The trash clean: lock the trashed Outlet, then hard-delete it (its links cascade). It commits on release.
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${o2.id} FOR UPDATE`;
            await tx.outlet.delete({ where: { id: o2.id } });
        });

        const save = settle(saveOutletSupplies(sby.slug, [o2.slug], ALL));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await save;
        expect(outcome.ok).toBe(false);
        if (outcome.ok) throw new Error("the save must be refused");
        expect(outcome.reason).toMatchObject({ statusCode: 400, code: "WAREHOUSE_OUTLET_SUPPLY_INVALID" });
        expect(outcome.reason.message).toContain(o2.slug);
        expect(await prisma.outletWarehouse.count({ where: { warehouse_id: sby.id } })).toBe(0);
    });
});

describe("outlet supply: SEC-2 stale lock set retry", () => {
    test("SEC-2: a link to an Outlet outside the first read appears before the lock; the save retries, answers 200, priorities 1..n", async () => {
        const sby = await warehouse("sby");
        const bali = await warehouse("bali");
        const o1 = await outlet("o1");
        const o3 = await outlet("o3");
        await link(o1, sby, 1);
        await link(o3, bali, 1);
        // Another save commits a new link of Pusat SBY to O3 after the first read of the save below, and holds O1.
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${o1.id} FOR UPDATE`;
            await tx.outletWarehouse.create({ data: { outlet_id: o3.id, warehouse_id: sby.id, priority: 2 } });
        });

        // The first attempt reads only O1 and waits on its lock. After release it sees O3 and throws OutletLockSetStale.
        const save = settle(saveOutletSupplies(sby.slug, [o1.slug], ALL));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await save;
        expect(outcome.ok).toBe(true);
        expect(await rowsOf(o1.id)).toEqual([`${PREFIX}sby:1`]);
        expect(await rowsOf(o3.id)).toEqual([`${PREFIX}bali:1`]);
    });
});

describe("outlet supply: retry budget of the stale lock set", () => {
    test("409 when every attempt finds a link outside its lock set; the save writes no row", async () => {
        const sby = await warehouse("sby");
        const bdg = await warehouse("bdg");
        const o1 = await outlet("o1");
        const late = await outlet("late");
        await link(o1, bdg, 1);

        // Each attempt: another save links Pusat SBY to Outlet late after the first read and before the row lock.
        // The link sits in the same transaction, so the attempt sees it after the lock and refuses it (stale).
        // The rollback removes it, so each attempt starts from the same state.
        let injected = 0;
        const real = prisma.$transaction;
        const injectBeforeLock = (tx: Prisma.TransactionClient): Prisma.TransactionClient =>
            new Proxy(tx, {
                get(target, key) {
                    if (key !== "$queryRaw") return Reflect.get(target, key, target);
                    return async (strings: TemplateStringsArray, ...values: unknown[]) => {
                        if (strings.join("").includes("FOR UPDATE")) {
                            injected += 1;
                            await target.outletWarehouse.create({ data: { outlet_id: late.id, warehouse_id: sby.id, priority: 1 } });
                        }
                        return target.$queryRaw(strings, ...values);
                    };
                },
            });
        prisma.$transaction = ((fn: (tx: Prisma.TransactionClient) => Promise<unknown>, opts?: object) =>
            real.call(prisma, (tx: Prisma.TransactionClient) => fn(injectBeforeLock(tx)), opts)) as typeof prisma.$transaction;
        let outcome: Outcome;
        try {
            outcome = await settle(saveOutletSupplies(sby.slug, [o1.slug], ALL));
        } finally {
            prisma.$transaction = real;
        }

        expect(injected).toBe(3);
        expect(outcome.ok).toBe(false);
        if (outcome.ok) throw new Error("the save must be refused after the retry budget");
        expect(outcome.reason).toMatchObject({ statusCode: 409 });
        expect(await rowsOf(o1.id)).toEqual([`${PREFIX}bdg:1`]);
        expect(await rowsOf(late.id)).toEqual([]);
    });
});

describe("outlet supply: scope and writes", () => {
    test("404: a scope without Pusat SBY answers 404 and changes no row", async () => {
        const bdg = await warehouse("bdg");
        await warehouse("sby");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);

        await expect(saveOutletSupplies(`${PREFIX}sby`, [o2.slug], { all: false, slugs: [`${PREFIX}bdg`] }))
            .rejects.toMatchObject({ statusCode: 404 });
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`]);
    });

    test("a save with the same set changes no priority", async () => {
        const bdg = await warehouse("bdg");
        const bali = await warehouse("bali");
        const o2 = await outlet("o2");
        await link(o2, bdg, 1);
        await link(o2, bali, 2);

        const saved = await saveOutletSupplies(bdg.slug, [o2.slug], ALL);

        expect(saved.data.outlets?.map((o) => o.slug)).toEqual([o2.slug]);
        expect(await rowsOf(o2.id)).toEqual([`${PREFIX}bdg:1`, `${PREFIX}bali:2`]);
    });
});
