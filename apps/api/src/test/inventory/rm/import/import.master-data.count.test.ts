import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { resolveRMMasterData } from "../../../../modules/application/inventory/rm/import/queue/rm-import.worker.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { countingTx } from "../../../fixtures/counting-tx.js";

// D09, BR27, AC44, AB9: resolving the categories and units of an RM import runs the same number of statements for
// 300 rows with 100 categories as for 3 rows with 1 category. The row errors come from the preview, not from this step.
const PREFIX = "RMMD";

async function cleanup(): Promise<void> {
    await prisma.rawMatCategories.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
}
beforeEach(cleanup);
afterEach(cleanup);

const names = (kind: string, count: number): Set<string> => new Set(Array.from({ length: count }, (_, index) => `${PREFIX} ${kind} ${index}`));

const statementsFor = async (categories: Set<string>, units: Set<string>) => {
    let calls = 0;
    const result = await prisma.$transaction((tx) => resolveRMMasterData(categories, units, countingTx(tx, () => { calls += 1; })));
    return { calls, result };
};

describe("resolveRMMasterData statement count (D09, AC44)", () => {
    test("runs the same number of statements for 100 categories and 20 units as for 1 and 1", async () => {
        const few = await statementsFor(names("cat", 1), names("unit", 1));
        await cleanup();
        const many = await statementsFor(names("cat", 100), names("unit", 20));

        expect(many.calls).toBe(few.calls);
        expect(Object.keys(many.result.categoryMap)).toHaveLength(100);
        expect(Object.keys(many.result.unitMap)).toHaveLength(20);
    });

    test("returns the existing id for an existing name and creates only the missing ones", async () => {
        const existing = await prisma.rawMatCategories.create({ data: { slug: normalizeSlug(`${PREFIX} cat 0`), name: "nama lama" } });

        const { result } = await statementsFor(names("cat", 3), names("unit", 2));

        expect(result.categoryMap[`${PREFIX} cat 0`]).toBe(existing.id);
        const rows = await prisma.rawMatCategories.findMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
        expect(rows).toHaveLength(3);
        expect(rows.find((row) => row.id === existing.id)?.name).toBe("nama lama");
        expect(new Set(Object.values(result.categoryMap)).size).toBe(3);
    });

    test("two names with one slug get one id", async () => {
        const { result } = await statementsFor(new Set([`${PREFIX} Kain`, `${PREFIX}  kain`]), new Set());

        const ids = Object.values(result.categoryMap);
        expect(ids).toHaveLength(2);
        expect(ids[0]).toBe(ids[1]!);
        expect(await prisma.rawMatCategories.count({ where: { slug: { startsWith: PREFIX.toLowerCase() } } })).toBe(1);
    });

    test("is safe when the same names resolve in parallel", async () => {
        const run = () => prisma.$transaction((tx) => resolveRMMasterData(names("cat", 10), names("unit", 5), tx));

        const [left, right] = await Promise.all([run(), run()]);

        expect(left.categoryMap).toEqual(right.categoryMap);
        expect(await prisma.rawMatCategories.count({ where: { slug: { startsWith: PREFIX.toLowerCase() } } })).toBe(10);
    });
});
