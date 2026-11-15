import { describe, test, expect, beforeEach, afterAll, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import * as sheetQueue from "../../../queues/fg-sheet.queue.js";
import * as rmSheetQueue from "../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import type { RequestFGDTO } from "@erp/shared/inventory/fg/fg.schema";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "./fg-item.fixture.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueFGSheetSync");
const enqueueRmSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");
const actor = itemActor("test@test.local");

const BASE_FG: RequestFGDTO = {
    sku:      "HK-FG-001",
    name:     "Hook Test FG",
    size:     77703,
    category: "HK-Category",
    unit:     "PCS",
};

async function cleanupHK() {
    await deleteItems({ sku: { startsWith: "HK-" } });
    await deleteItemLeftovers("HK-");
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: "HK-" } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [77703] } } });
}

beforeEach(async () => {
    await cleanupHK();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
    enqueueRmSpy.mockClear();
    enqueueRmSpy.mockImplementation(async () => {});
});

afterEach(cleanupHK);

afterAll(() => {
    enqueueSpy.mockRestore();
    enqueueRmSpy.mockRestore();
});

const itemOf = (sku: string) => prisma.item.findUniqueOrThrow({ where: { sku } });

describe("fg.service — sheet hooks (IM20)", () => {
    test("create emits upsert job with the item id", async () => {
        await fgService.create(BASE_FG, actor);
        const dbFG = await itemOf("HK-FG-001");

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: dbFG.id });
        expect(enqueueRmSpy).not.toHaveBeenCalled();
    });

    test("update emits upsert job", async () => {
        await fgService.create(BASE_FG, actor);
        enqueueSpy.mockClear();
        const dbFG = await itemOf("HK-FG-001");

        await fgService.update(dbFG.slug, { name: "Updated Hook FG" }, actor);

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: dbFG.id });
    });

    test("softDelete emits delete job", async () => {
        await fgService.create(BASE_FG, actor);
        enqueueSpy.mockClear();
        const dbFG = await itemOf("HK-FG-001");

        await fgService.softDelete(dbFG.slug, actor);

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", fgId: dbFG.id });
    });

    test("restore emits upsert job", async () => {
        await fgService.create(BASE_FG, actor);
        const dbFG = await itemOf("HK-FG-001");
        await fgService.softDelete(dbFG.slug, actor);
        enqueueSpy.mockClear();

        await fgService.restore(dbFG.slug, actor);

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: dbFG.id });
    });

    test("clean emits delete job per cleaned FG", async () => {
        await fgService.create(BASE_FG, actor);
        const dbFG = await itemOf("HK-FG-001");
        // A new FG has a forecast parameter only: no Restrict reference, so clean deletes it.
        await fgService.softDelete(dbFG.slug, actor);
        enqueueSpy.mockClear();

        await fgService.clean(actor);

        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", fgId: dbFG.id });
    });

    test("changeStatus emits an upsert job: the status is in the sheet row (IM20)", async () => {
        await fgService.create(BASE_FG, actor);
        const dbFG = await itemOf("HK-FG-001");
        enqueueSpy.mockClear();

        await fgService.changeStatus(dbFG.slug, "DISCONTINUE", actor);

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: dbFG.id });
    });

    test("a dual-role item refreshes both sheets; Trash deletes both rows", async () => {
        const item = await seedItem({ sku: "HK-DUAL", slug: "hk-dual", roles: ["FG", "RM"] });

        await fgService.update(item.slug, { name: "HK dual renamed" }, actor);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: item.id });
        expect(enqueueRmSpy).toHaveBeenCalledWith({ action: "upsert", rawMaterialId: item.id });

        enqueueSpy.mockClear();
        enqueueRmSpy.mockClear();
        await fgService.softDelete(item.slug, actor);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", fgId: item.id });
        expect(enqueueRmSpy).toHaveBeenCalledWith({ action: "delete", rawMaterialId: item.id, slug: item.slug });
    });
});
