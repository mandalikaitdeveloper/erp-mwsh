import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { describeUnexpectedError, main, runDryRun } from "../../../../scripts/item-migration/index.js";
import { legacyCategoryNameCount, NOTHING_WRITTEN, resetApplyWorld, seedFg, stageOneTwoCounts } from "./apply-fixture.js";
import { createFgCategory, createRmCategory, createSupplier } from "./legacy-fixture.js";

// Fixes of CODE review r1 (docs/reviews/2026-12-17-item-s12a-code-be-r1.md): s2-F2 and s3-F1 (locks), s3-F2 (category
// name), s4-F1 (safe message), s4-F2 (parallel runs).

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const databaseUrl = (): string => process.env.DATABASE_URL!;

class ReleaseHolder extends Error {}

/** Runs `hold` in an open transaction of a second connection until `release()` is called; the transaction rolls back. */
async function holdTransaction(hold: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<unknown>): Promise<{ release: () => Promise<void> }> {
    let release = () => {};
    let ready = () => {};
    const released = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await hold(tx);
        ready();
        await released;
        throw new ReleaseHolder();
    }, { timeout: 60_000 }).catch((error: unknown) => {
        if (!(error instanceof ReleaseHolder)) throw error;
    });
    await Promise.race([locked, holder]);
    return { release: async () => { release(); await holder; } };
}

describe("s2-F2, s3-F1: the table lock covers suppliers and the item target tables (D14)", () => {
    test("a concurrent update of a supplier code ends the run with a lock timeout and nothing written", async () => {
        await seedFg("GOR-30");
        const supplierId = await createSupplier("IMIG-LOCK-1");
        const held = await holdTransaction((tx) => tx.$executeRaw`UPDATE suppliers SET code = 'IMIG-LOCK-2' WHERE id = ${supplierId}`);

        try {
            const result = await runApply(prisma, { mapping: null, lockTimeout: "1s" });

            expect(result.exitCode).toBe(1);
            expect(result.lines.join("\n")).toMatch(/mengunci/i);
            expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
        } finally {
            await held.release();
        }
    }, 20_000);

    for (const table of ["items", "item_categories", "item_suppliers", "production_recipes", "production_recipe_lines", "item_issuances"]) {
        test(`a writer lock on ${table} ends the run with a lock timeout and nothing written`, async () => {
            await seedFg("GOR-30");
            const held = await holdTransaction((tx) => tx.$executeRawUnsafe(`LOCK TABLE "${table}" IN ROW EXCLUSIVE MODE`));

            try {
                const result = await runApply(prisma, { mapping: null, lockTimeout: "1s" });

                expect(result.exitCode).toBe(1);
                expect(result.lines.join("\n")).toMatch(/mengunci/i);
                expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
            } finally {
                await held.release();
            }
        }, 20_000);
    }
});

describe("s3-F2: legacy category names that item_categories cannot hold", () => {
    test("an RM category name of 255 characters is the blocker CATEGORY_NAME_TOO_LONG in the dry run, and apply writes nothing", async () => {
        await seedFg("GOR-30");
        await createRmCategory("k".repeat(255));

        const dry = await runDryRun(prisma, { mapping: null });
        const applied = await runApply(prisma, { mapping: null });

        expect(dry.blockers.map((blocker) => blocker.kind)).toEqual(["CATEGORY_NAME_TOO_LONG"]);
        expect(dry.lines.join("\n")).toContain("[CATEGORY_NAME_TOO_LONG] 1");
        expect(applied.exitCode).toBe(1);
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("a name of exactly 100 characters is no blocker, and two names with one slug get slugs that fit 100 characters", async () => {
        const fgCategory = await createFgCategory(`${"a".repeat(99)}!`);
        await createRmCategory(`${"a".repeat(99)}?`);
        await seedFg("GOR-30", { category_id: fgCategory });
        const legacyNames = await legacyCategoryNameCount();

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const categories = await prisma.itemCategory.findMany({ select: { slug: true } });
        expect(categories).toHaveLength(legacyNames);
        expect(await prisma.itemCategory.count({ where: { name: { startsWith: "a".repeat(99) } } })).toBe(2);
        expect(Math.max(...categories.map((category) => category.slug.length))).toBeLessThanOrEqual(100);
    });

    // CODE review r2 (low): the write uses JavaScript `trim()`, which also removes tab, CR, and LF; the check must match.
    test("a 100-character name wrapped in tab, CR, and LF is no blocker; 101 characters is, with the trimmed length", async () => {
        await seedFg("GOR-30");
        await createRmCategory(`\t\r\n${"a".repeat(100)}\n\r\t`);
        await createRmCategory(` \t${"b".repeat(101)}\t `);

        const dry = await runDryRun(prisma, { mapping: null });

        const tooLong = dry.blockers.filter((blocker) => blocker.kind === "CATEGORY_NAME_TOO_LONG");
        expect(tooLong).toHaveLength(1);
        expect(dry.lines.join("\n")).toContain("101");
    });
});

describe("s4-F1: the safe message of an unexpected error", () => {
    test("describeUnexpectedError holds the error name only, never the message with a URL or password", () => {
        const error = new Error("connect ECONNREFUSED postgresql://appuser:s3cret@localhost/x");

        const text = describeUnexpectedError(error);

        expect(text).toBe("Kesalahan tak terduga (Error); transaksi dibatalkan, tidak ada yang ditulis.");
        expect(text).not.toContain("s3cret");
        expect(text).not.toContain("postgresql://");
        expect(describeUnexpectedError("plain string")).toBe("Kesalahan tak terduga (unknown); transaksi dibatalkan, tidak ada yang ditulis.");
    });

    test("a real connection fault returns 3 and prints no host, port, user, or password", async () => {
        const pool = new Pool({ connectionString: "postgresql://appuser:s3cret@127.0.0.1:1/nodb", connectionTimeoutMillis: 3_000 });
        const unreachable = new PrismaClient({ adapter: new PrismaPg(pool) });
        const error = spyOn(console, "error").mockImplementation(() => {});

        try {
            const code = await main([], { DATABASE_URL: databaseUrl() }, unreachable);

            expect(code).toBe(3);
            const printed = error.mock.calls.map((call) => String(call[0])).join("\n");
            expect(printed).toMatch(/Kesalahan tak terduga/);
            for (const secret of ["s3cret", "appuser", "127.0.0.1", "nodb"]) expect(printed).not.toContain(secret);
        } finally {
            error.mockRestore();
            await unreachable.$disconnect();
            await pool.end().catch(() => {});
        }
    }, 20_000);
});

describe("s4-F2: two runs in parallel (BR12, D14)", () => {
    test("exactly one run succeeds, the other is refused, and every count shows one effect", async () => {
        await seedFg("GOR-30");
        const legacyNames = await legacyCategoryNameCount();

        const results = await Promise.all([runApply(prisma, { mapping: null }), runApply(prisma, { mapping: null })]);

        expect(results.map((result) => result.exitCode).sort()).toEqual([0, 1]);
        const refused = results.find((result) => result.exitCode === 1)!;
        expect(refused.lines.join("\n")).toContain("Tabel item sudah berisi: items");
        expect(await stageOneTwoCounts()).toEqual({ items: 1, categories: legacyNames, suppliers: 0, recipes: 0, lines: 0 });
        expect(await prisma.loggingActivity.count({ where: { description: { contains: "Migrasi item dari FG/RM" } } })).toBe(1);
    }, 30_000);
});
