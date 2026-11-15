import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { deleteItemLeftovers, deleteItems, itemActor } from "../fg/fg-item.fixture.js";
import * as sheetQueue from "../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueRMSheetSync");
// Item master (T6): RM service writers take an ItemActor and write items.
const HOOK = itemActor("hook@test.local");

async function cleanupHooks() {
    enqueueSpy.mockClear();
    await deleteItems({ sku: { startsWith: "HK-RM-" } });
    await deleteItemLeftovers("HK-RM-");
}

beforeEach(cleanupHooks);
afterEach(cleanupHooks);

async function makeRM() {
    return rmService.create({ sku: "HK-RM-Hook", name: "HK-RM-Hook", unit: "KG" }, HOOK);
}

describe("rm.service hooks — sheet sync", () => {
    test("create → enqueues upsert", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        await makeRM();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("upsert");
        expect(typeof (call as any).rawMaterialId).toBe("string");
    });

    test("update → enqueues upsert", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        enqueueSpy.mockClear();
        await rmService.update(rm.slug, { name: "HK-RM-Updated" }, HOOK);
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy.mock.calls[0]![0].action).toBe("upsert");
    });

    test("softDelete → enqueues delete with slug", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        enqueueSpy.mockClear();
        await rmService.softDelete(rm.slug, HOOK);
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("delete");
        expect((call as any).slug).toBe(rm.slug);
    });

    test("restore → enqueues upsert", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, HOOK);
        enqueueSpy.mockClear();
        await rmService.restore(rm.slug, HOOK);
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy.mock.calls[0]![0].action).toBe("upsert");
    });

    test("forceDelete → enqueues delete with slug (pre-deletion)", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, HOOK);
        enqueueSpy.mockClear();
        await rmService.forceDelete(rm.slug, HOOK);
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("delete");
        expect((call as any).slug).toBe(rm.slug);
    });

    test("clean → enqueues no upsert (a repeated delete of the trashed row is idempotent, IM20)", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, HOOK);
        enqueueSpy.mockClear();
        await rmService.clean(HOOK);
        expect(enqueueSpy.mock.calls.every(([payload]) => payload.action === "delete")).toBe(true);
    });
});
