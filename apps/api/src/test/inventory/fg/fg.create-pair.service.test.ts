import { describe, test, expect, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import { PAIR_UNIT_MISMATCH, RM_ALREADY_PAIRED, RM_BARCODE_TAKEN, ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import * as fgSheetQueue from "../../../queues/fg-sheet.queue.js";
import * as rmSheetQueue from "../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { pairTestUnitId } from "../../fixtures/pair-unit.js";

// FG README PC1, PC2, AC17, AC18: Tambah Produk creates the FG and its pair in one transaction.
const ACTOR = "fcp.actor@test.local";
const READ = { canReadRm: true };
const PAIR_UNIT = "Test Pair Unit";
const fgSheetSpy = spyOn(fgSheetQueue, "enqueueFGSheetSync");
const rmSheetSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");

async function cleanup(): Promise<void> {
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: "FCP-" } } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { OR: [{ slug: { startsWith: "fcp-" } }, { barcode: { startsWith: "FCP-" } }] } } });
    await prisma.rawMaterial.deleteMany({ where: { OR: [{ slug: { startsWith: "fcp-" } }, { barcode: { startsWith: "FCP-" } }] } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "FCP-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "FCP-" } } });
    await prisma.unit.deleteMany({ where: { slug: "fcp-other" } });
}

beforeEach(async () => {
    await cleanup();
    for (const spy of [fgSheetSpy, rmSheetSpy]) {
        spy.mockClear();
        spy.mockImplementation(async () => {});
    }
});
afterEach(cleanup);
afterAll(() => {
    fgSheetSpy.mockRestore();
    rmSheetSpy.mockRestore();
});

const body = (code: string, extra: Record<string, unknown> = {}) => ({ code, name: `FG ${code}`, size: 30, unit: PAIR_UNIT, ...extra });

async function createRM(slug: string, options: { barcode?: string; unitId?: number; pairedFgId?: string; others?: boolean } = {}) {
    return prisma.rawMaterial.create({
        data: {
            slug, name: `RM ${slug}`, barcode: options.barcode ?? null, unit_id: options.unitId ?? await pairTestUnitId(),
            paired_fg_id: options.pairedFgId ?? null, is_others: options.others ?? false,
        },
        select: { id: true, slug: true },
    });
}

async function catchError(run: Promise<unknown>): Promise<unknown> {
    try {
        await run;
    } catch (err) {
        return err;
    }
    throw new Error("expected a rejection");
}

describe("fgService.createWithOutcome with a pair (PC1, PC2)", () => {
    test("without a pair it creates the FG only, as before", async () => {
        const result = await fgService.createWithOutcome(body("FCP-A0"), ACTOR, READ);

        expect(result.pair).toBeNull();
        expect(result.fg.paired_rm).toBeNull();
        expect(rmSheetSpy).not.toHaveBeenCalled();
    });

    test("mode NEW creates the FG and its RM (FG name, unit, code as barcode), paired and in the recipe (AC17)", async () => {
        const result = await fgService.createWithOutcome(body("FCP-N1", { paired_rm: { mode: "NEW" } }), ACTOR, READ);

        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FCP-N1" } });
        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });
        expect(rm).toMatchObject({ name: "FG FCP-N1", barcode: "FCP-N1", unit_id: fg.unit_id, is_others: false });
        expect(ResponseFGSchema.parse(result.fg).paired_rm).toMatchObject({ slug: rm.slug, barcode: "FCP-N1", is_deleted: false });
        expect(result.pair).toMatchObject({ rm_id: rm.id, created: true, recipe_item_added: true });
        expect(await prisma.fGRecipeItem.count({ where: { fg_id: fg.id, rm_id: rm.id } })).toBe(1);
        expect(rmSheetSpy).toHaveBeenCalledWith({ action: "upsert", rawMaterialId: rm.id });
    });

    test("mode EXISTING links an unpaired RM of the same unit", async () => {
        const rm = await createRM("fcp-rm-e1", { barcode: "FCP-E1" });

        const result = await fgService.createWithOutcome(body("FCP-E1", { paired_rm: { mode: "EXISTING", rm_slug: rm.slug } }), ACTOR, READ);

        const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FCP-E1" } });
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).paired_fg_id).toBe(fg.id);
        expect(result.pair).toMatchObject({ rm_id: rm.id, created: false, recipe_item_added: true });
    });

    test("a refused pair creates no FG (AC18)", async () => {
        const kg = (await prisma.unit.create({ data: { slug: "fcp-other", name: "FCP Other" } })).id;
        const otherUnit = await createRM("fcp-rm-kg", { unitId: kg });
        const holder = await prisma.finishGood.create({ data: { code: "FCP-HOLDER", slug: "fcp-holder", name: "Holder", unit_id: await pairTestUnitId() } });
        const paired = await createRM("fcp-rm-paired", { pairedFgId: holder.id });
        const others = await createRM("fcp-rm-others", { others: true });
        await createRM("fcp-rm-taken", { barcode: "FCP-R4" });

        const cases: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
            ["FCP-R1", { mode: "EXISTING", rm_slug: otherUnit.slug }, { statusCode: 422, code: PAIR_UNIT_MISMATCH }],
            ["FCP-R2", { mode: "EXISTING", rm_slug: paired.slug }, { statusCode: 409, code: RM_ALREADY_PAIRED }],
            ["FCP-R3", { mode: "EXISTING", rm_slug: others.slug }, { statusCode: 422 }],
            ["FCP-R4", { mode: "NEW" }, { statusCode: 409, code: RM_BARCODE_TAKEN }],
            [`FCP-R5-${"X".repeat(45)}`, { mode: "NEW" }, { statusCode: 422 }],
        ];
        for (const [code, pair, expected] of cases) {
            const err = await catchError(fgService.createWithOutcome(body(code, { paired_rm: pair }), ACTOR, READ));
            expect(err).toMatchObject(expected);
            expect(await prisma.finishGood.count({ where: { code } })).toBe(0);
        }
        expect(fgSheetSpy).not.toHaveBeenCalled();
    });

    test("two creates that link the same RM at once leave one FG and one pair", async () => {
        const rm = await createRM("fcp-rm-race");

        const results = await Promise.allSettled([
            fgService.createWithOutcome(body("FCP-X1", { paired_rm: { mode: "EXISTING", rm_slug: rm.slug } }), ACTOR, READ),
            fgService.createWithOutcome(body("FCP-X2", { paired_rm: { mode: "EXISTING", rm_slug: rm.slug } }), ACTOR, READ),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected");
        expect(rejected?.status === "rejected" ? rejected.reason : null).toMatchObject({ statusCode: 409, code: RM_ALREADY_PAIRED });
        expect(await prisma.finishGood.count({ where: { code: { in: ["FCP-X1", "FCP-X2"] } } })).toBe(1);
    });

    test("create without the access flag keeps the old signature for callers without a pair", async () => {
        const fg = await fgService.create(body("FCP-OLD"), ACTOR);

        expect(fg.code).toBe("FCP-OLD");
    });
});
