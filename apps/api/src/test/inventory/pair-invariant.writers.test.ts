import { describe, test, expect, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import { PAIR_UNIT_LOCKED } from "@erp/shared/inventory/fg/fg.schema";
import prisma from "../../config/prisma.js";
import * as fgService from "../../modules/application/inventory/fg/fg.service.js";
import * as rmService from "../../modules/application/inventory/rm/rm.service.js";
import * as fgSheetQueue from "../../queues/fg-sheet.queue.js";
import * as rmSheetQueue from "../../modules/application/inventory/rm/sheet/sheet.queue.js";
import {
    PAIR_UNIT_LOCKED_OTHERS_MESSAGE,
    PAIR_UNIT_LOCKED_UNIT_MESSAGE,
} from "../../modules/application/inventory/shared/pair-invariant.shared.js";
import { pairTestUnitId } from "../fixtures/pair-unit.js";

// FG README P11–P13: FG edit, RM edit, and the RM Others bulk action keep every pair on one unit.
const ACTOR = "pinvw.actor@test.local";
const OTHER_UNIT = "PINVW Other";
const fgSheetSpy = spyOn(fgSheetQueue, "enqueueFGSheetSync");
const rmSheetSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");

async function cleanup(): Promise<void> {
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { slug: { startsWith: "pinvw-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "pinvw-" } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "PINVW-" } } });
    await prisma.unit.deleteMany({ where: { slug: "pinvw-other" } });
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

async function createPair(code: string) {
    const unit_id = await pairTestUnitId();
    const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: `FG ${code}`, unit_id }, select: { id: true, slug: true } });
    const rm = await prisma.rawMaterial.create({
        data: { slug: `pinvw-${code.toLowerCase()}`, name: `RM ${code}`, unit_id, paired_fg_id: fg.id },
        select: { id: true, slug: true },
    });
    return { fg, rm, unit_id };
}

async function createLoneRm(slug: string) {
    return prisma.rawMaterial.create({ data: { slug, name: slug, unit_id: await pairTestUnitId() }, select: { id: true, slug: true } });
}

async function catchError(run: Promise<unknown>): Promise<unknown> {
    try {
        await run;
    } catch (err) {
        return err;
    }
    throw new Error("expected a rejection");
}

async function units(pair: { fg: { id: string }; rm: { id: string } }) {
    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { id: pair.fg.id }, select: { unit_id: true } });
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: pair.rm.id }, select: { unit_id: true, is_others: true } });
    return { fg: fg.unit_id, rm: rm.unit_id, rmIsOthers: rm.is_others };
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

const unitLocked = { statusCode: 422, code: PAIR_UNIT_LOCKED, message: PAIR_UNIT_LOCKED_UNIT_MESSAGE };
const othersLocked = { statusCode: 422, code: PAIR_UNIT_LOCKED, message: PAIR_UNIT_LOCKED_OTHERS_MESSAGE };

describe("FG edit (P12)", () => {
    test("refuses a unit change of a paired FG, also to empty, and changes nothing", async () => {
        const pair = await createPair("PINVW-F1");

        expect(await catchError(fgService.update(pair.fg.slug, { unit: OTHER_UNIT }, ACTOR))).toMatchObject(unitLocked);
        expect(await catchError(fgService.update(pair.fg.slug, { unit: null }, ACTOR))).toMatchObject(unitLocked);
        expect(await units(pair)).toEqual({ fg: pair.unit_id, rm: pair.unit_id, rmIsOthers: false });
    });

    test("accepts a save of a paired FG that keeps its unit, and any unit change of an unpaired FG", async () => {
        const pair = await createPair("PINVW-F2");
        const lone = await prisma.finishGood.create({ data: { code: "PINVW-F3", slug: "pinvw-f3", name: "FG F3", unit_id: pair.unit_id } });

        await fgService.update(pair.fg.slug, { name: "Renamed", unit: "Test Pair Unit" }, ACTOR);
        await fgService.update(lone.slug, { unit: OTHER_UNIT }, ACTOR);

        expect((await units(pair)).fg).toBe(pair.unit_id);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: lone.id }, include: { unit: true } })).unit?.name).toBe(OTHER_UNIT);
    });
});

describe("RM edit (P12)", () => {
    test("refuses a unit change or Others on a paired RM with their messages, and changes nothing", async () => {
        const pair = await createPair("PINVW-R1");

        expect(await catchError(rmService.update(pair.rm.slug, { unit: OTHER_UNIT }, ACTOR))).toMatchObject(unitLocked);
        expect(await catchError(rmService.update(pair.rm.slug, { is_others: true }, ACTOR))).toMatchObject(othersLocked);
        expect(await units(pair)).toEqual({ fg: pair.unit_id, rm: pair.unit_id, rmIsOthers: false });
    });

    test("accepts a save of a paired RM that keeps the pair, and a unit change of an unpaired RM", async () => {
        const pair = await createPair("PINVW-R2");
        const lone = await createLoneRm("pinvw-lone-r2");

        await rmService.update(pair.rm.slug, { name: "Renamed RM", unit: "Test Pair Unit", is_others: false }, ACTOR);
        await rmService.update(lone.slug, { unit: OTHER_UNIT, is_others: true }, ACTOR);

        expect(await units(pair)).toEqual({ fg: pair.unit_id, rm: pair.unit_id, rmIsOthers: false });
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: lone.id } })).is_others).toBe(true);
    });
});

describe("RM Others bulk action (P13, AB21)", () => {
    test("refuses the whole batch when it sets Others on a paired RM", async () => {
        const pair = await createPair("PINVW-B1");
        const lone = await createLoneRm("pinvw-lone-b1");

        const err = await catchError(rmService.setForecastEligibility([lone.slug, pair.rm.slug], true, ACTOR));

        expect(err).toMatchObject(othersLocked);
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: lone.id } })).is_others).toBe(false);
        expect((await units(pair)).rmIsOthers).toBe(false);
    });

    test("clears Others on any RM, and sets Others on unpaired RM", async () => {
        const pair = await createPair("PINVW-B2");
        const lone = await createLoneRm("pinvw-lone-b2");

        expect(await rmService.setForecastEligibility([lone.slug], true, ACTOR)).toEqual({ affected: 1 });
        expect(await rmService.setForecastEligibility([lone.slug, pair.rm.slug], false, ACTOR)).toEqual({ affected: 2 });
    });
});

describe("parallel FG edit and RM edit of one pair (AB20)", () => {
    test("both wait for the FG row lock, both are refused, and the pair keeps one unit", async () => {
        const pair = await createPair("PINVW-X1");
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked = false;
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${pair.fg.id} FOR UPDATE`;
            locked = true;
            await held;
        }, { timeout: 20_000 });
        await waitUntil(async () => locked);

        const before = await lockWaiters();
        const fgEdit = fgService.update(pair.fg.slug, { unit: OTHER_UNIT }, ACTOR).then((value) => value);
        const rmEdit = rmService.update(pair.rm.slug, { unit: OTHER_UNIT }, ACTOR).then((value) => value);
        await waitUntil(async () => (await lockWaiters()) >= before + 2);
        release();
        await holder;
        const results = await Promise.allSettled([fgEdit, rmEdit]);

        for (const result of results) {
            expect(result.status).toBe("rejected");
            expect(result.status === "rejected" ? result.reason : null).toMatchObject({ statusCode: 422, code: PAIR_UNIT_LOCKED });
        }
        expect(await units(pair)).toEqual({ fg: pair.unit_id, rm: pair.unit_id, rmIsOthers: false });
    });
});
