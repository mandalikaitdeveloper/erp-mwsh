import { describe, test, expect, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    FG_ALREADY_PAIRED,
    PAIR_UNIT_MISMATCH,
    RM_ALREADY_PAIRED,
    RM_BARCODE_TAKEN,
    RMBarcodeTakenDetailsSchema,
    ResponseFGSchema,
} from "@erp/shared/inventory/fg/fg.schema";
import prisma from "../../../../config/prisma.js";
import * as pairedRmService from "../../../../modules/application/inventory/fg/paired-rm/paired-rm.service.js";
import * as rmSheetQueue from "../../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import * as pairInvariant from "../../../../modules/application/inventory/shared/pair-invariant.shared.js";
import { pairTestUnitId } from "../../../fixtures/pair-unit.js";

const ACTOR = "fpr.actor@test.local";
const READ = { canReadRm: true };
const rmSheetSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");

async function cleanup(): Promise<void> {
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: "FPR-" } } } });
    await prisma.prodevProjectionMember.deleteMany({ where: { fg: { code: { startsWith: "FPR-" } } } });
    await prisma.prodevProjection.deleteMany({ where: { created_by: ACTOR } });
    await prisma.forecastGroup.deleteMany({ where: { name: { startsWith: "FPR-" } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { OR: [{ slug: { startsWith: "fpr-" } }, { barcode: { startsWith: "FPR-" } }] } } });
    await prisma.rawMaterial.deleteMany({ where: { OR: [{ slug: { startsWith: "fpr-" } }, { barcode: { startsWith: "FPR-" } }] } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "FPR-" } } });
    await prisma.unit.deleteMany({ where: { slug: "fpr-other-unit" } });
}

beforeEach(async () => {
    await cleanup();
    rmSheetSpy.mockClear();
    rmSheetSpy.mockImplementation(async () => {});
});

afterEach(cleanup);

afterAll(() => {
    rmSheetSpy.mockRestore();
});

async function otherUnit(): Promise<number> {
    return (await prisma.unit.create({ data: { slug: "fpr-other-unit", name: "FPR Other" } })).id;
}

async function createFG(code: string, options: { unitId?: number | null; deleted?: boolean } = {}) {
    const unit_id = options.unitId === undefined ? await pairTestUnitId() : options.unitId;
    return prisma.finishGood.create({
        data: { code, slug: code.toLowerCase(), name: `FG ${code}`, unit_id, deleted_at: options.deleted ? new Date() : null },
        select: { id: true, slug: true, code: true },
    });
}

async function createRM(slug: string, options: { barcode?: string | null; unitId?: number | null; pairedFgId?: string; others?: boolean; deleted?: boolean } = {}) {
    const unit_id = options.unitId === undefined ? await pairTestUnitId() : options.unitId;
    return prisma.rawMaterial.create({
        data: {
            slug, name: `RM ${slug}`, barcode: options.barcode === undefined ? null : options.barcode, unit_id,
            paired_fg_id: options.pairedFgId ?? null, is_others: options.others ?? false, deleted_at: options.deleted ? new Date() : null,
        },
        select: { id: true, slug: true },
    });
}

async function recipeItems(fgId: string) {
    return prisma.fGRecipeItem.findMany({ where: { fg_id: fgId }, orderBy: { id: "asc" } });
}

async function catchError(run: Promise<unknown>): Promise<unknown> {
    try {
        await run;
    } catch (err) {
        return err;
    }
    throw new Error("expected a rejection");
}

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

describe("pairedRmService.pair mode EXISTING (P2, P6)", () => {
    test("links an unpaired RM, adds it to the recipe with quantity 1, and enqueues the RM sheet upsert", async () => {
        const fg = await createFG("FPR-L1");
        const rm = await createRM("fpr-rm-l1", { barcode: "FPR-L1" });

        const result = await pairedRmService.pair(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ);

        expect(ResponseFGSchema.parse(result.fg).paired_rm).toEqual({ slug: rm.slug, barcode: "FPR-L1", name: "RM fpr-rm-l1", is_deleted: false });
        expect(result).toMatchObject({ rm_id: rm.id, rm_barcode: "FPR-L1", created: false, recipe_item_added: true });
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).paired_fg_id).toBe(fg.id);
        const items = await recipeItems(fg.id);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ rm_id: rm.id, use_size_calc: false });
        expect(Number(items[0]!.quantity)).toBe(1);
        expect(rmSheetSpy).toHaveBeenCalledWith({ action: "upsert", rawMaterialId: rm.id });
    });

    test("keeps an existing recipe item of the RM unchanged", async () => {
        const fg = await createFG("FPR-L2");
        const rm = await createRM("fpr-rm-l2");
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, items: { create: [{ rm_id: rm.id, quantity: 3, use_size_calc: true }] } } });

        const result = await pairedRmService.pair(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ);

        expect(result.recipe_item_added).toBe(false);
        const items = await recipeItems(fg.id);
        expect(items).toHaveLength(1);
        expect(Number(items[0]!.quantity)).toBe(3);
        expect(items[0]!.use_size_calc).toBe(true);
    });

    test("refuses an FG that already has a paired RM, also one in Trash, and writes nothing", async () => {
        for (const deleted of [false, true]) {
            const fg = await createFG(`FPR-P1-${deleted ? "T" : "L"}`);
            await createRM(`fpr-rm-p1-own-${deleted}`, { pairedFgId: fg.id, deleted });
            const rm = await createRM(`fpr-rm-p1-${deleted}`);

            const err = await catchError(pairedRmService.pair(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ));

            expect(err).toMatchObject({ statusCode: 409, code: FG_ALREADY_PAIRED });
            expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).paired_fg_id).toBeNull();
            expect(await recipeItems(fg.id)).toHaveLength(0);
        }
    });

    test("refuses a missing, trashed, Others, paired, or other-unit RM with its status and writes nothing", async () => {
        const fg = await createFG("FPR-P2");
        const otherFg = await createFG("FPR-P2-OTHER");
        const kg = await otherUnit();
        const trashed = await createRM("fpr-rm-p2-trash", { deleted: true });
        const others = await createRM("fpr-rm-p2-others", { others: true });
        const paired = await createRM("fpr-rm-p2-paired", { pairedFgId: otherFg.id });
        const otherUnitRm = await createRM("fpr-rm-p2-kg", { unitId: kg });
        const noUnitRm = await createRM("fpr-rm-p2-none", { unitId: null });

        const cases: Array<[string, Record<string, unknown>]> = [
            ["fpr-rm-p2-missing", { statusCode: 404 }],
            [trashed.slug, { statusCode: 404 }],
            [others.slug, { statusCode: 422 }],
            [paired.slug, { statusCode: 409, code: RM_ALREADY_PAIRED }],
            [otherUnitRm.slug, { statusCode: 422, code: PAIR_UNIT_MISMATCH }],
            [noUnitRm.slug, { statusCode: 422, code: PAIR_UNIT_MISMATCH }],
        ];
        for (const [slug, expected] of cases) {
            const err = await catchError(pairedRmService.pair(fg.slug, { mode: "EXISTING", rm_slug: slug }, ACTOR, READ));
            expect(err).toMatchObject(expected);
        }
        expect(await prisma.rawMaterial.count({ where: { paired_fg_id: fg.id } })).toBe(0);
        expect(await recipeItems(fg.id)).toHaveLength(0);
    });

    test("refuses a missing or trashed FG with 404", async () => {
        const trashedFg = await createFG("FPR-P3", { deleted: true });
        const rm = await createRM("fpr-rm-p3");

        for (const slug of ["fpr-missing", trashedFg.slug]) {
            const err = await catchError(pairedRmService.pair(slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ));
            expect(err).toMatchObject({ statusCode: 404 });
        }
    });
});

describe("pairedRmService.pair mode NEW (P4, P5)", () => {
    test("creates the RM from the FG data, pairs it, and adds it to the recipe", async () => {
        const fg = await createFG("FPR-N1");

        const result = await pairedRmService.pair(fg.slug, { mode: "NEW" }, ACTOR, READ);

        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id }, include: { forecast_param: true } });
        expect(rm).toMatchObject({ name: "FG FPR-N1", barcode: "FPR-N1", unit_id: await pairTestUnitId(), is_others: false, updated_by: ACTOR });
        expect(rm.forecast_param).not.toBeNull();
        expect(result).toMatchObject({ rm_id: rm.id, rm_barcode: "FPR-N1", created: true, recipe_item_added: true });
        expect((await recipeItems(fg.id)).map((item) => item.rm_id)).toEqual([rm.id]);
        expect(await prisma.supplierMaterial.count({ where: { raw_material_id: rm.id } })).toBe(0);
    });

    test("refuses an FG without a unit or with a code over 50 characters", async () => {
        const noUnit = await createFG("FPR-N2", { unitId: null });
        const longCode = await createFG(`FPR-N3-${"X".repeat(45)}`);

        for (const slug of [noUnit.slug, longCode.slug]) {
            const err = await catchError(pairedRmService.pair(slug, { mode: "NEW" }, ACTOR, READ));
            expect(err).toMatchObject({ statusCode: 422 });
        }
        expect(await prisma.rawMaterial.count({ where: { barcode: { startsWith: "FPR-N" } } })).toBe(0);
    });

    test("refuses when an RM has the FG code as barcode, live or in Trash, and names it only to an RM reader", async () => {
        const fg = await createFG("FPR-N4");
        const taken = await createRM("fpr-rm-n4", { barcode: "FPR-N4", deleted: true });

        const withRead = await catchError(pairedRmService.pair(fg.slug, { mode: "NEW" }, ACTOR, READ));
        const withoutRead = await catchError(pairedRmService.pair(fg.slug, { mode: "NEW" }, ACTOR, { canReadRm: false }));

        expect(withRead).toMatchObject({ statusCode: 409, code: RM_BARCODE_TAKEN });
        expect(RMBarcodeTakenDetailsSchema.parse((withRead as { details: unknown }).details)).toEqual({ rm_slug: taken.slug, rm_name: "RM fpr-rm-n4", is_deleted: true });
        expect(withoutRead).toMatchObject({ statusCode: 409, code: RM_BARCODE_TAKEN });
        expect((withoutRead as { details?: unknown }).details).toBeUndefined();
        expect(await prisma.rawMaterial.count({ where: { paired_fg_id: fg.id } })).toBe(0);
    });
});

describe("pairedRmService.pair integrity (P7, P8, P10, AB12, AB13, AB15)", () => {
    test("refuses an open Prodev member FG when a recipe item must be added, and writes nothing", async () => {
        const fg = await createFG("FPR-D1");
        const rm = await createRM("fpr-rm-d1");
        const [group, reference] = await Promise.all([
            prisma.forecastGroup.create({ data: { name: "FPR-NEW", name_key: "fpr-new" } }),
            prisma.forecastGroup.create({ data: { name: "FPR-REF", name_key: "fpr-ref" } }),
        ]);
        await prisma.prodevProjection.create({
            data: {
                forecast_group_id: group.id, reference_group_id: reference.id, launch_month: 11, launch_year: 2026, horizon: 6, created_by: ACTOR,
                members: { create: [{ fg_id: fg.id, reference_fg_id: fg.id }] },
            },
        });

        const err = await catchError(pairedRmService.pair(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ));

        expect(err).toMatchObject({ statusCode: 409, code: "PRODEV_OPEN_MEMBER" });
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).paired_fg_id).toBeNull();
    });

    test("pairs one RM to only one of two FG that try it at the same time", async () => {
        const fgA = await createFG("FPR-R1");
        const fgB = await createFG("FPR-R2");
        const rm = await createRM("fpr-rm-r1");

        const results = await Promise.allSettled([
            pairedRmService.pair(fgA.slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ),
            pairedRmService.pair(fgB.slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected");
        expect(rejected?.status === "rejected" ? rejected.reason : null).toMatchObject({ statusCode: 409, code: RM_ALREADY_PAIRED });
        expect(await prisma.fGRecipeItem.count({ where: { rm_id: rm.id } })).toBe(1);
    });

    test("a second create for one FG waits for the first and answers FG_ALREADY_PAIRED, so one RM exists", async () => {
        const fg = await createFG("FPR-R3");
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked = false;
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${fg.id} FOR UPDATE`;
            locked = true;
            await held;
        }, { timeout: 20_000 });
        await waitUntil(async () => locked);

        const before = await lockWaiters();
        const first = pairedRmService.pair(fg.slug, { mode: "NEW" }, ACTOR, READ).then((value) => value);
        const second = pairedRmService.pair(fg.slug, { mode: "NEW" }, ACTOR, READ).then((value) => value);
        await waitUntil(async () => (await lockWaiters()) >= before + 2);
        release();
        await holder;
        const results = await Promise.allSettled([first, second]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected");
        expect(rejected?.status === "rejected" ? rejected.reason : null).toMatchObject({ statusCode: 409 });
        expect(await prisma.rawMaterial.count({ where: { barcode: "FPR-R3" } })).toBe(1);
    });

    test("maps a deadlock to 409 and writes nothing", async () => {
        const fg = await createFG("FPR-R4");
        const rm = await createRM("fpr-rm-r4");
        const deadlock = new Prisma.PrismaClientKnownRequestError("Raw query failed", {
            code: "P2010", clientVersion: Prisma.prismaVersion.client, meta: { driverAdapterError: { cause: { originalCode: "40P01" } } },
        });
        const spy = spyOn(pairInvariant, "lockPairForFg").mockImplementationOnce(() => Promise.reject(deadlock));
        try {
            const err = await catchError(pairedRmService.pair(fg.slug, { mode: "EXISTING", rm_slug: rm.slug }, ACTOR, READ));
            expect(err).toMatchObject({ statusCode: 409, message: "Data sedang diproses. Coba lagi." });
        } finally {
            spy.mockRestore();
        }
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).paired_fg_id).toBeNull();
    });
});
