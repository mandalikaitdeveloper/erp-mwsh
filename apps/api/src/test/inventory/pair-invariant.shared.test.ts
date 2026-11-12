import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { Prisma } from "@prisma/client";
import { PAIR_UNIT_LOCKED } from "@erp/shared/inventory/fg/fg.schema";
import prisma from "../../config/prisma.js";
import {
    assertPairConsistent,
    lockPairForFg,
    lockPairForRm,
    lockPairsForImport,
    throwPairWriteError,
    PAIR_UNIT_LOCKED_OTHERS_MESSAGE,
    PAIR_UNIT_LOCKED_UNIT_MESSAGE,
} from "../../modules/application/inventory/shared/pair-invariant.shared.js";

const PREFIX = "pinv-";

async function cleanup(): Promise<void> {
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

async function unit(name: string): Promise<number> {
    return (await prisma.unit.create({ data: { name, slug: `${PREFIX}${name.toLowerCase()}` } })).id;
}

async function fg(code: string, unitId: number | null): Promise<string> {
    return (await prisma.finishGood.create({ data: { code, slug: `${PREFIX}${code.toLowerCase()}`, name: code, unit_id: unitId } })).id;
}

async function rm(slug: string, unitId: number | null, pairedFgId: string | null): Promise<string> {
    return (await prisma.rawMaterial.create({ data: { slug: `${PREFIX}${slug}`, name: slug, unit_id: unitId, paired_fg_id: pairedFgId } })).id;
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

describe("assertPairConsistent (P11)", () => {
    test("accepts a pair with the same unit and an RM that is not Others", () => {
        expect(() => assertPairConsistent({ fg_unit_id: 1, rm_unit_id: 1, rm_is_others: false })).not.toThrow();
    });

    test("refuses a different or an empty unit with the unit message", () => {
        for (const state of [
            { fg_unit_id: 1, rm_unit_id: 2, rm_is_others: false },
            { fg_unit_id: null, rm_unit_id: 2, rm_is_others: false },
            { fg_unit_id: 1, rm_unit_id: null, rm_is_others: false },
        ]) {
            expect(() => assertPairConsistent(state)).toThrow(expect.objectContaining({
                statusCode: 422, code: PAIR_UNIT_LOCKED, message: PAIR_UNIT_LOCKED_UNIT_MESSAGE,
            }));
        }
    });

    test("refuses an RM that becomes Others with the Others message", () => {
        expect(() => assertPairConsistent({ fg_unit_id: 1, rm_unit_id: 1, rm_is_others: true })).toThrow(expect.objectContaining({
            statusCode: 422, code: PAIR_UNIT_LOCKED, message: PAIR_UNIT_LOCKED_OTHERS_MESSAGE,
        }));
    });
});

describe("throwPairWriteError (P10, P14)", () => {
    test("maps the trigger check_violation of a unit change to 422 PAIR_UNIT_LOCKED", async () => {
        const pcs = await unit("PCS");
        const kg = await unit("KG");
        const fgId = await fg("PINV-T1", pcs);
        const rmId = await rm("t1", pcs, fgId);

        const err = await catchError(prisma.rawMaterial.update({ where: { id: rmId }, data: { unit_id: kg } }));

        expect(() => throwPairWriteError(err)).toThrow(expect.objectContaining({ statusCode: 422, code: PAIR_UNIT_LOCKED, message: PAIR_UNIT_LOCKED_UNIT_MESSAGE }));
    });

    test("maps the trigger check_violation of a paired RM set to Others to the Others message", async () => {
        const pcs = await unit("PCS");
        const fgId = await fg("PINV-T2", pcs);
        const rmId = await rm("t2", pcs, fgId);

        const err = await catchError(prisma.rawMaterial.update({ where: { id: rmId }, data: { is_others: true } }));

        expect(() => throwPairWriteError(err)).toThrow(expect.objectContaining({ statusCode: 422, code: PAIR_UNIT_LOCKED, message: PAIR_UNIT_LOCKED_OTHERS_MESSAGE }));
    });

    test("maps a deadlock to 409 and passes any other error through", () => {
        const deadlock = new Prisma.PrismaClientKnownRequestError("Raw query failed", {
            code: "P2010", clientVersion: Prisma.prismaVersion.client, meta: { driverAdapterError: { cause: { originalCode: "40P01" } } },
        });
        const other = new Error("boom");

        expect(() => throwPairWriteError(deadlock)).toThrow(expect.objectContaining({ statusCode: 409, message: "Data sedang diproses. Coba lagi." }));
        expect(() => throwPairWriteError(other)).toThrow(other);
    });
});

describe("pair locks (P13)", () => {
    test("lockPairForFg returns the pair of a paired FG and null for an unpaired FG", async () => {
        const pcs = await unit("PCS");
        const pairedFg = await fg("PINV-L1", pcs);
        const rmId = await rm("l1", pcs, pairedFg);
        const loneFg = await fg("PINV-L2", pcs);

        const [pair, none] = await prisma.$transaction(async (tx) => [await lockPairForFg(tx, pairedFg), await lockPairForFg(tx, loneFg)]);

        expect(pair).toEqual({ fg_id: pairedFg, fg_unit_id: pcs, rm_id: rmId, rm_unit_id: pcs, rm_is_others: false });
        expect(none).toBeNull();
    });

    test("lockPairForRm returns the pair of a paired RM and null for an unpaired RM", async () => {
        const pcs = await unit("PCS");
        const fgId = await fg("PINV-L3", pcs);
        const pairedRm = await rm("l3", pcs, fgId);
        const loneRm = await rm("l4", pcs, null);

        const [pair, none] = await prisma.$transaction(async (tx) => [await lockPairForRm(tx, pairedRm), await lockPairForRm(tx, loneRm)]);

        expect(pair).toEqual({ fg_id: fgId, fg_unit_id: pcs, rm_id: pairedRm, rm_unit_id: pcs, rm_is_others: false });
        expect(none).toBeNull();
    });

    test("lockPairForRm locks the FG first: it waits while another transaction holds the FG row", async () => {
        const pcs = await unit("PCS");
        const fgId = await fg("PINV-L5", pcs);
        const rmId = await rm("l5", pcs, fgId);
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked = false;
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${fgId} FOR UPDATE`;
            locked = true;
            await held;
        }, { timeout: 20_000 });
        await waitUntil(async () => locked);

        const before = await lockWaiters();
        const waiter = prisma.$transaction(async (tx) => lockPairForRm(tx, rmId), { timeout: 20_000 }).then((pair) => pair);
        await waitUntil(async () => (await lockWaiters()) > before);
        const rmFree = await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM raw_materials WHERE id = ${rmId} FOR UPDATE SKIP LOCKED`;
        release();
        await holder;

        expect(rmFree).toHaveLength(1);
        expect(await waiter).toMatchObject({ fg_id: fgId, rm_id: rmId });
    });

    test("lockPairsForImport returns the pairs of the given FG and RM ids, also the other side", async () => {
        const pcs = await unit("PCS");
        const fgA = await fg("PINV-I1", pcs);
        const rmA = await rm("i1", pcs, fgA);
        const fgB = await fg("PINV-I2", pcs);
        const rmB = await rm("i2", pcs, fgB);
        const loneFg = await fg("PINV-I3", pcs);

        const pairs = await prisma.$transaction(async (tx) => lockPairsForImport(tx, { fgIds: [fgA, loneFg], rmIds: [rmB] }));

        expect(pairs.sort((a, b) => a.fg_id.localeCompare(b.fg_id))).toEqual([
            { fg_id: fgA, fg_unit_id: pcs, rm_id: rmA, rm_unit_id: pcs, rm_is_others: false },
            { fg_id: fgB, fg_unit_id: pcs, rm_id: rmB, rm_unit_id: pcs, rm_is_others: false },
        ].sort((a, b) => a.fg_id.localeCompare(b.fg_id)));
        expect(await prisma.$transaction(async (tx) => lockPairsForImport(tx, { fgIds: [], rmIds: [] }))).toEqual([]);
    });
});
