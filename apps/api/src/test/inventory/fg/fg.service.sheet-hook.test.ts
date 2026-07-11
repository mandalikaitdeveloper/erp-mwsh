import { describe, test, expect, beforeEach, afterAll, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import * as sheetQueue from "../../../modules/application/inventory/fg/sheet/sheet.queue.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueFGSheetSync");

const BASE_FG = {
    code:     "HK-FG-001",
    name:     "Hook Test FG",
    size:     77703,
    category: "HK-Category",
    unit:     "PCS",
};

async function cleanupHK() {
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "HK-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "HK-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { name: { startsWith: "HK-" } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [77703] } } });
}

beforeEach(async () => {
    await cleanupHK();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
});

afterEach(cleanupHK);

afterAll(() => {
    enqueueSpy.mockRestore();
});

describe("fg.service — sheet hooks", () => {
    test("create emits upsert job with fg.id", async () => {
        const fg = await fgService.create(BASE_FG as any, "test@test.local");
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "HK-FG-001" } });

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: dbFG!.id });
    });

    test("update emits upsert job", async () => {
        await fgService.create(BASE_FG as any, "test@test.local");
        enqueueSpy.mockClear();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "HK-FG-001" } });

        await fgService.update(dbFG!.slug, { name: "Updated Hook FG" }, "editor@test.local");

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: dbFG!.id });
    });

    test("softDelete emits delete job", async () => {
        await fgService.create(BASE_FG as any, "test@test.local");
        enqueueSpy.mockClear();
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "HK-FG-001" } });

        await fgService.softDelete(dbFG!.slug, "test@test.local");

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", fgId: dbFG!.id });
    });

    test("restore emits upsert job", async () => {
        await fgService.create(BASE_FG as any, "test@test.local");
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "HK-FG-001" } });
        await fgService.softDelete(dbFG!.slug, "test@test.local");
        enqueueSpy.mockClear();

        await fgService.restore(dbFG!.slug, "test@test.local");

        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: dbFG!.id });
    });

    test("clean emits delete job per cleaned FG", async () => {
        await fgService.create(BASE_FG as any, "test@test.local");
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "HK-FG-001" } });
        await fgService.softDelete(dbFG!.slug, "test@test.local");
        enqueueSpy.mockClear();

        await fgService.clean();

        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", fgId: dbFG!.id });
    });

    test("changeStatus does NOT emit", async () => {
        await fgService.create(BASE_FG as any, "test@test.local");
        const dbFG = await prisma.finishGood.findFirst({ where: { code: "HK-FG-001" } });
        enqueueSpy.mockClear();

        await fgService.changeStatus(dbFG!.slug, "FAVOURITE", "test@test.local");

        expect(enqueueSpy).not.toHaveBeenCalled();
    });
});
