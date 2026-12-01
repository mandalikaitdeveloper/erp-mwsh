import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { NotFoundError } from "../../lib/errors.js";
import { monthDate, monthKey, newItem, newWarehouse, postStock, cleanupItemStock } from "./item-stock/stock.fixture.js";
import * as scopedWarehouseService from "../../modules/application/warehouse/warehouse.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import { holdWarehouseLock, waitForLockWaiters } from "../fixtures/race.js";

// AB20 (BR48, D14, L354): Clean Trash against a restore and against a posting. The lock is held by the test, both
// racers wait on it, and the test releases it. One side wins, and no item stock row exists without its Warehouse.

const ACTOR = "wh.item-stock-race@test.local";
const PREFIX = "grr-";
const ALL: WarehouseScope = { all: true };
const CURRENT = () => monthDate(monthKey(0));

const service = {
    softDelete: (slug: string, actor: string) => scopedWarehouseService.softDelete(slug, actor, ALL),
    restore: (slug: string, actor: string) => scopedWarehouseService.restore(slug, actor, ALL),
    clean: (actor: string) => scopedWarehouseService.clean(actor),
};

type Settled<T> = { ok: true; value: T } | { ok: false; reason: unknown };
const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
    promise.then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));

afterEach(async () => {
    await cleanupItemStock(PREFIX);
});

describe("AB20: Clean Trash versus restore (held lock, BR48, D14)", () => {
    test("the lock holder releases: either the restore or the clean wins, and a protected Warehouse is never deleted", async () => {
        const free = await newWarehouse({ slug: `${PREFIX}free`, name: "GRR free", types: ["RAW_MATERIAL"] });
        const protectedId = await newWarehouse({ slug: `${PREFIX}prot`, name: "GRR prot", types: ["RAW_MATERIAL"] });
        const item = await newItem("RM", `${PREFIX}prot-rm`, "GRR prot RM");
        await postStock(protectedId, [{ itemId: item, itemType: "RM", period: CURRENT(), delta: 5 }]);
        await service.softDelete(`${PREFIX}free`, ACTOR);
        await service.softDelete(`${PREFIX}prot`, ACTOR);

        const holder = await holdWarehouseLock(free, "UPDATE");
        let clean: Promise<Settled<{ deleted: number; skipped: number }>> | undefined;
        let restore: Promise<Settled<{ restored: boolean }>> | undefined;
        try {
            // Both racers reach the database and wait on the held row (L042).
            clean = settle(service.clean(ACTOR));
            restore = settle(service.restore(`${PREFIX}free`, ACTOR));
            await waitForLockWaiters(2);
        } finally {
            await holder.release();
        }
        const cleanOutcome = await clean!;
        const restoreOutcome = await restore!;

        const freeRow = await prisma.warehouse.findUnique({ where: { id: free } });
        if (freeRow === null) {
            // The clean won: the restore found no row after the delete.
            expect(cleanOutcome).toEqual({ ok: true, value: { deleted: 1, skipped: 1 } });
            expect(restoreOutcome.ok).toBe(false);
            expect(!restoreOutcome.ok && restoreOutcome.reason).toBeInstanceOf(NotFoundError);
        } else {
            // The restore won: the Warehouse left the batch, and the clean kept only the protected one.
            expect(restoreOutcome).toEqual({ ok: true, value: { restored: true } });
            expect(freeRow.deleted_at).toBeNull();
            expect(cleanOutcome).toEqual({ ok: true, value: { deleted: 0, skipped: 1 } });
        }

        // The protected Warehouse stays in Trash with its item stock row.
        const kept = await prisma.warehouse.findUniqueOrThrow({ where: { id: protectedId } });
        expect(kept.deleted_at).not.toBeNull();
        expect(await prisma.itemStockBalance.count({ where: { warehouse_id: protectedId } })).toBe(1);
    });
});

describe("AB20: Clean Trash versus a posting (held lock, BR48, L354)", () => {
    test("a posting into a trashed Warehouse is refused and no item stock row is left without its Warehouse", async () => {
        const trashed = await newWarehouse({ slug: `${PREFIX}post`, name: "GRR post", types: ["RAW_MATERIAL"] });
        const item = await newItem("RM", `${PREFIX}post-rm`, "GRR post RM");
        await service.softDelete(`${PREFIX}post`, ACTOR);

        const holder = await holdWarehouseLock(trashed, "UPDATE");
        let clean: Promise<Settled<{ deleted: number; skipped: number }>> | undefined;
        let posting: Promise<Settled<unknown>> | undefined;
        try {
            clean = settle(service.clean(ACTOR));
            // The posting takes FOR SHARE on the Warehouse; it waits for the held lock as the clean does.
            posting = settle(postStock(trashed, [{ itemId: item, itemType: "RM", period: CURRENT(), delta: 2 }]));
            await waitForLockWaiters(2);
        } finally {
            await holder.release();
        }
        const cleanOutcome = await clean!;
        const postingOutcome = await posting!;

        // A posting never writes into a Warehouse in Trash: it answers 400 (still in Trash) or 404 (already deleted).
        expect(postingOutcome.ok).toBe(false);
        expect(!postingOutcome.ok && postingOutcome.reason).toMatchObject({
            code: expect.stringMatching(/^(STOCK_LOCATION_INVALID|STOCK_LOCATION_NOT_FOUND)$/),
        });
        expect(cleanOutcome).toEqual({ ok: true, value: { deleted: 1, skipped: 0 } });
        expect(await prisma.warehouse.count({ where: { id: trashed } })).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { warehouse_id: trashed } })).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { warehouse_id: trashed } })).toBe(0);
    });
});
