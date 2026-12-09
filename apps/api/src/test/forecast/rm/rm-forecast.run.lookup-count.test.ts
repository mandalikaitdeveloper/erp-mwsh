import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { findEligibleRmsForRun, type RmRunLookupDb } from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";

// D09, BR27, AC44: the per-row fallback of the RM run lookup (a corrupt text value fails the global read) reads the RMs
// in batches. With no corrupt RM the number of statements is the same for 3 and for 30 RMs; a corrupt RM is still skipped.
const PREFIX = "RMLC-";

async function cleanup(): Promise<void> {
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
}

const seed = async (count: number, tag: string): Promise<string[]> => {
    await prisma.rawMaterial.createMany({
        data: Array.from({ length: count }, (_, index) => ({ barcode: `${PREFIX}${tag}${index}`, slug: `${PREFIX}${tag}${index}`.toLowerCase(), name: `RM ${tag}${index}`, is_others: false })),
    });
    return (await prisma.rawMaterial.findMany({ where: { barcode: { startsWith: `${PREFIX}${tag}` } }, select: { id: true } })).map((row) => row.id);
};

type FindManyArgs = Parameters<RmRunLookupDb["rawMaterial"]["findMany"]>[0];

// The global read fails like a corrupt row; a read that includes a corrupt id fails too. The others use the real database.
const lookupDb = (corruptIds: ReadonlySet<string>): RmRunLookupDb => ({
    rawMaterial: {
        findMany: async (args: FindManyArgs) => {
            const filter = (args.where as { id?: string | { in: string[] } }).id;
            if (filter === undefined) throw new Error("Invalid byte sequence");
            const ids = typeof filter === "string" ? [filter] : filter.in;
            if (ids.some((id) => corruptIds.has(id))) throw new Error("Invalid byte sequence");
            return prisma.rawMaterial.findMany(args);
        },
    },
    $queryRaw: ((...args: unknown[]) => (prisma.$queryRaw as (...rest: unknown[]) => unknown)(...args)) as RmRunLookupDb["$queryRaw"],
});

const statementsFor = async (corrupt: ReadonlySet<string>) => {
    let calls = 0;
    const result = await findEligibleRmsForRun(countingTx(lookupDb(corrupt), () => { calls += 1; }), undefined);
    return { calls, result };
};

describe("findEligibleRmsForRun per-row fallback (D09, AC44)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("runs the same number of statements for 3 and for 30 RMs", async () => {
        await seed(3, "a");
        const few = await statementsFor(new Set());
        await cleanup();
        await seed(30, "b");
        const many = await statementsFor(new Set());

        expect(few.result.rms).toHaveLength(3);
        expect(many.result.rms).toHaveLength(30);
        expect(many.calls).toBe(few.calls);
    });

    test("skips only the corrupt RM and returns every other RM in id order", async () => {
        const ids = await seed(9, "c");
        const corrupt = [...ids].sort()[4]!;

        const { result } = await statementsFor(new Set([corrupt]));

        expect(result.skippedRmIds).toEqual([corrupt]);
        expect(result.rms.map((rm) => rm.id)).toEqual([...ids].sort().filter((id) => id !== corrupt));
    });
});
