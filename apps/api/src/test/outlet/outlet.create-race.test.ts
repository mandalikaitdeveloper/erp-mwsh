import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";

// SEC-6 (ux-flow BE security re-review 2): an Outlet create and a soft delete of the Warehouse that the create names
// meet on the Warehouse row lock (D14). The create takes FOR SHARE before it reads the Warehouse. Slugs use the prefix `outsec6-`.
const ALL = { all: true } as const;
const PREFIX = "outsec6-";
const NAME = "OUTSEC6 CREATE";
const ACTOR = "outlet.sec6@test.local";

type Fx = { id: string; slug: string };

async function warehouse(key: string): Promise<Fx> {
    return prisma.warehouse.create({
        data: { slug: `${PREFIX}${key}`, name: `OUTSEC6 ${key.toUpperCase()}`, type: ["FINISH_GOODS"] },
        select: { id: true, slug: true },
    });
}

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "OUTSEC6 " } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

type Outcome = { ok: true } | { ok: false; reason: { statusCode?: number; code?: string; message?: string } };
const settle = (p: Promise<unknown>): Promise<Outcome> =>
    p.then(() => ({ ok: true as const }), (reason: { statusCode?: number; code?: string; message?: string }) => ({ ok: false as const, reason }));

describe("Outlet create and a soft delete of its Warehouse: held-lock race (SEC-6)", () => {
    test("a create that waits for a soft delete is answered 400 after the delete commits, and writes no Outlet row", async () => {
        const w = await warehouse("w");
        // The soft delete of W: FOR UPDATE on W, then the trash write. The delete holds the lock until release.
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${w.id} FOR UPDATE`;
            await tx.warehouse.update({ where: { id: w.id }, data: { deleted_at: new Date(), updated_by: ACTOR } });
        });

        const create = settle(outletService.create({ name: NAME, primary_warehouse_slug: w.slug }, ACTOR, ALL));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await create;
        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? undefined : outcome.reason).toMatchObject({ statusCode: 400 });
        expect(await prisma.outlet.count({ where: { name: NAME } })).toBe(0);
        expect(await prisma.outletWarehouse.count({ where: { warehouse_id: w.id } })).toBe(0);
    });
});
