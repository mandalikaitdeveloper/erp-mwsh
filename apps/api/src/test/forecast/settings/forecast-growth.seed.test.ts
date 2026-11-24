import { beforeEach, afterAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resetDatabase } from "../../setup.js";

import outletWarehouses from "../../../../prisma/seed-data/outlet-warehouses.json" with { type: "json" };

const YEARS = [2026, 2027, 2099];
const EXPECTED = [
    { year: 2026, values: [0, 0, 25, -22, 22, -19, 3, -3, -5, 8, -1, 18] },
    { year: 2027, values: [8, 35, -10, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
];

/** The last line of `prisma/seed.ts`, after every awaited write of the seed. */
const SEED_DONE_LINE = "Seed complete.";

async function runSeed(): Promise<void> {
    // The seed guard (src/lib/seed-guard.ts) needs the target named explicitly. The preload
    // already refused any database without `_test`, so confirm exactly that database.
    const database = new URL(process.env.DATABASE_URL ?? "").pathname.replace(/^\//, "");
    const child = Bun.spawn(["bun", "prisma/seed.ts"], {
        cwd: new URL("../../../../", import.meta.url).pathname,
        env: { ...process.env, SEED_TARGET_DB: database },
        stdout: "pipe",
        stderr: "pipe",
    });
    // The pg pool of src/config/prisma.ts keeps the child alive for its 10 s idle timeout after the
    // last write; the seed closes the Prisma client only. Stop the child on its own completion line, so
    // the helper costs one seed (about 0.7 s) instead of the seed plus 10 s of idle pool (BR2).
    const stderr = new Response(child.stderr).text();
    const reader = child.stdout.getReader();
    const decoder = new TextDecoder();
    let stdout = "";
    let completed = false;
    try {
        while (!completed) {
            const chunk = await reader.read();
            if (chunk.done) break;
            stdout += decoder.decode(chunk.value, { stream: true });
            if (stdout.includes(SEED_DONE_LINE)) {
                completed = true;
                child.kill();
            }
        }
    } finally {
        reader.releaseLock();
    }
    const [exitCode, stderrText] = await Promise.all([child.exited, stderr]);
    // A stopped child reports 128 + the signal (143 for the SIGTERM above): the completion line, which
    // is the last awaited step of the seed, proves the work finished.
    const stoppedAfterDone = completed && exitCode === 143;
    if (!completed || (exitCode !== 0 && !stoppedAfterDone)) throw new Error(`Seed failed (${exitCode}): ${stdout}\n${stderrText}`);
}

async function seedDataSnapshot() {
    const [fg, rm, recipes, supplierLinks, fgStocks, rmStocks, issuances, junctions, groups] = await Promise.all([
        prisma.finishGood.findMany({ select: { code: true }, orderBy: { code: "asc" } }),
        prisma.rawMaterial.findMany({ select: { slug: true }, orderBy: { slug: "asc" } }),
        prisma.fGRecipeItem.findMany({ include: { recipe: { select: { fg: { select: { code: true } } } }, rm: { select: { slug: true } } } }),
        prisma.supplierMaterial.findMany({ include: { supplier: { select: { code: true, currency: true } }, raw_material: { select: { slug: true } } } }),
        prisma.fGStock.findMany({ include: { fg: { select: { code: true } } } }),
        prisma.rMStock.findMany({ include: { rm: { select: { slug: true } } } }),
        prisma.fGIssuance.findMany({ include: { fg: { select: { code: true } }, channel: { select: { code: true } } } }),
        prisma.outletWarehouse.findMany({ include: { outlet: { select: { code: true } }, warehouse: { select: { slug: true } } } }),
        prisma.forecastGroup.findMany({ where: { name: { in: ["GORGEOUS TUBEROSE", "HOLY SWEET"] } }, select: { name: true, members: { select: { fg_id: true } } }, orderBy: { name: "asc" } }),
    ]);
    const sorted = <T>(rows: T[]) => rows.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    return {
        fg, rm,
        recipes: sorted(recipes.map((row) => ({ fg_code: row.recipe.fg.code, rm_slug: row.rm.slug, quantity: Number(row.quantity), use_size_calc: row.use_size_calc }))),
        supplierLinks: sorted(supplierLinks.map((row) => ({ supplier_code: row.supplier.code, currency: row.currency, supplier_currency: row.supplier.currency, rm_slug: row.raw_material.slug, unit_price: Number(row.unit_price), min_buy: row.min_buy === null ? null : Number(row.min_buy), lead_time: row.lead_time, is_preferred: row.is_preferred }))),
        fgStocks: sorted(fgStocks.map((row) => ({ fg_code: row.fg.code, location_id: row.location_id, period: row.period_month.toISOString(), qty: row.qty, qty_before: row.qty_before }))),
        rmStocks: sorted(rmStocks.map((row) => ({ rm_slug: row.rm.slug, location_id: row.location_id, period: row.period_month.toISOString(), qty: Number(row.qty), qty_before: Number(row.qty_before) }))),
        issuances: sorted(issuances.map((row) => ({ fg_code: row.fg.code, channel: row.channel.code, year: row.year, month: row.month, qty: row.qty }))),
        junctions: sorted(junctions.map((row) => ({ outlet_code: row.outlet.code, warehouse_slug: row.warehouse.slug, priority: row.priority }))),
        groups: groups.map((row) => ({ name: row.name, members: row.members.length })),
    };
}

beforeEach(async () => {
    await resetDatabase();
    await prisma.forecastPercentage.deleteMany({ where: { year: { in: YEARS } } });
});
afterAll(resetDatabase);

describe("monthly Growth seed", () => {
    test("stores the source's 24 months as percentage points, retaining negatives and explicit zeros", async () => {
        await runSeed();
        const snapshot = await seedDataSnapshot();
        expect(snapshot.fg).toHaveLength(24);
        expect(snapshot.fg.every((row) => /-(GOR|HOL)$/.test(row.code))).toBe(true);
        expect(snapshot.rm).toHaveLength(57);
        expect(snapshot.supplierLinks.length).toBeGreaterThan(0);
        expect(snapshot.supplierLinks.every((link) => link.currency === link.supplier_currency)).toBe(true);
        expect(snapshot.recipes).toHaveLength(136);
        expect(snapshot.fgStocks).toHaveLength(493);
        expect(snapshot.rmStocks).toHaveLength(790);
        expect(snapshot.issuances).toHaveLength(1034);
        expect(snapshot.groups).toEqual([{ name: "GORGEOUS TUBEROSE", members: 9 }, { name: "HOLY SWEET", members: 9 }]);
        expect(snapshot.junctions).toEqual([...outletWarehouses].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
        const rows = await prisma.forecastPercentage.findMany({
            where: { year: { in: [2026, 2027] } },
            orderBy: [{ year: "asc" }, { month: "asc" }],
        });
        expect(rows.map((row) => ({ year: row.year, month: row.month, value: Number(row.value) })))
            .toEqual(EXPECTED.flatMap(({ year, values }) => values.map((value, index) => ({
                year, month: index + 1, value,
            }))));
    }, 60_000);

    test("replaces seeded periods without duplicate rows or changing unrelated years", async () => {
        const existing = await prisma.forecastPercentage.create({
            data: { year: 2026, month: 3, value: 999, updated_by: "growth-test@local" },
        });
        const unrelated = await prisma.forecastPercentage.create({
            data: { year: 2099, month: 1, value: 12, updated_by: "growth-test@local" },
        });
        await runSeed();
        const firstSnapshot = await seedDataSnapshot();
        await runSeed();
        expect(await seedDataSnapshot()).toEqual(firstSnapshot);
        expect(await prisma.forecastPercentage.count({ where: { year: { in: [2026, 2027] } } })).toBe(24);
        const corrected = await prisma.forecastPercentage.findUniqueOrThrow({ where: { id: existing.id } });
        expect(Number(corrected.value)).toBe(25);
        expect(corrected.updated_by).toBe("system@flamboyan.local");
        expect(await prisma.forecastPercentage.findUniqueOrThrow({ where: { id: unrelated.id } })).toEqual(unrelated);
    }, 60_000);
});
