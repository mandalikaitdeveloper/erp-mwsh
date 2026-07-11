import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../config/prisma.js";
import * as sheetQueue from "../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueRMSheetSync");

async function cleanupHooks() {
    enqueueSpy.mockClear();
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { name: { startsWith: "HK-RM-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { name: { startsWith: "HK-RM-" } } });
}

beforeEach(cleanupHooks);
afterEach(cleanupHooks);

async function makeRM() {
    return rmService.create({ name: "HK-RM-Hook", unit: "KG" }, "hook@test.local");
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
        await rmService.update(rm.slug, { name: "HK-RM-Updated" }, "hook@test.local");
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy.mock.calls[0]![0].action).toBe("upsert");
    });

    test("softDelete → enqueues delete with slug", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        enqueueSpy.mockClear();
        await rmService.softDelete(rm.slug, "hook@test.local");
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("delete");
        expect((call as any).slug).toBe(rm.slug);
    });

    test("restore → enqueues upsert", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, "hook@test.local");
        enqueueSpy.mockClear();
        await rmService.restore(rm.slug, "hook@test.local");
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy.mock.calls[0]![0].action).toBe("upsert");
    });

    test("forceDelete → enqueues delete with slug (pre-deletion)", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, "hook@test.local");
        enqueueSpy.mockClear();
        await rmService.forceDelete(rm.slug, "hook@test.local");
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        const call = enqueueSpy.mock.calls[0]![0];
        expect(call.action).toBe("delete");
        expect((call as any).slug).toBe(rm.slug);
    });

    test("clean → does NOT enqueue", async () => {
        enqueueSpy.mockResolvedValue(undefined);
        const rm = await makeRM();
        await rmService.softDelete(rm.slug, "hook@test.local");
        enqueueSpy.mockClear();
        await rmService.clean("hook@test.local");
        expect(enqueueSpy).not.toHaveBeenCalled();
    });
});
