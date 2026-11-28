import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { saveOutletSupplies } from "../../modules/application/warehouse/outlet-supply/outlet-supply.service.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";

// SEC-1 (ux-flow BE security checkpoint): a soft delete of a Warehouse and an Outlet supply save of the same
// Warehouse meet on the Warehouse row lock (flow.md → Lock order, D14). Slugs and Outlet codes use the prefix `sdrace-`.
const ALL: WarehouseScope = { all: true };
const PREFIX = "sdrace-";
const ACTOR = "soft-delete.race@test.local";

type Fx = { id: string; slug: string };

async function warehouse(key: string): Promise<Fx> {
    return prisma.warehouse.create({
        data: { slug: `${PREFIX}${key}`, name: `SDRACE ${key.toUpperCase()}`, type: ["FINISH_GOODS"] },
        select: { id: true, slug: true },
    });
}

async function outlet(key: string): Promise<Fx> {
    return prisma.outlet.create({
        data: { slug: `${PREFIX}${key}`, code: `SDRACE-${key.toUpperCase()}`, name: `SDRACE ${key.toUpperCase()}` },
        select: { id: true, slug: true },
    });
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

describe("soft delete of a Warehouse and the Outlet supply save: held-lock races", () => {
    test("a soft delete that waits for an Outlet save is refused after the save commits, and the Warehouse stays active", async () => {
        const w = await warehouse("w");
        const o2 = await outlet("o2");
        // The Outlet supply save of W: FOR SHARE on W, FOR UPDATE on O2, then the new link. The save holds these locks.
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${w.id} FOR SHARE`;
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${o2.id} FOR UPDATE`;
            await tx.outletWarehouse.create({ data: { outlet_id: o2.id, warehouse_id: w.id, priority: 1 } });
        });

        const trash = settle(warehouseService.softDelete(w.slug, ACTOR, ALL));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await trash;
        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? undefined : outcome.reason).toMatchObject({ statusCode: 400 });
        expect(outcome.ok ? "" : outcome.reason.message).toContain("SDRACE-O2");
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { id: w.id }, select: { deleted_at: true } });
        expect(row.deleted_at).toBeNull();
    });

    test("a Warehouse save that waits for a soft delete is answered 400 after the delete commits (W is in the trash)", async () => {
        const w = await warehouse("w");
        const o2 = await outlet("o2");
        // The soft delete of W: FOR UPDATE on W, then the trash write. The delete holds the lock until release.
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${w.id} FOR UPDATE`;
            await tx.warehouse.update({ where: { id: w.id }, data: { deleted_at: new Date(), updated_by: ACTOR } });
        });

        const save = settle(saveOutletSupplies(w.slug, [o2.slug], ALL));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await save;
        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? undefined : outcome.reason).toMatchObject({ statusCode: 400, code: "WAREHOUSE_OUTLET_SUPPLY_INVALID" });
        expect(await prisma.outletWarehouse.count({ where: { outlet_id: o2.id } })).toBe(0);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { id: w.id }, select: { deleted_at: true } });
        expect(row.deleted_at).not.toBeNull();
    });
});
