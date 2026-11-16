import { beforeEach, afterAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resetDatabase } from "../../setup.js";

import outletWarehouses from "../../../../prisma/seed-data/outlet-warehouses.json" with { type: "json" };

const YEARS = [2026, 2027, 2099];
const EXPECTED = [
    { year: 2026, values: [0, 0, 25, -22, 22, -19, 3, -3, -5, 8, -1, 18] },
    { year: 2027, values: [8, 35, -10, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
];

async function runSeed(): Promise<void> {
    // The seed guard (src/lib/seed-guard.ts) needs the target named explicitly. The preload
    // already refused any database without `_test`, so confirm exactly that database.
    const database = new URL(process.env.DATABASE_URL ?? "").pathname.replace(/^\//, "");
    const child = Bun.spawn(["bun", process.env.SEED_FILE ?? "prisma/seed.ts"], {
        cwd: new URL("../../../../", import.meta.url).pathname,
        env: { ...process.env, SEED_TARGET_DB: database },
        stdout: "pipe",
        stderr: "pipe",
    });
    const [exitCode, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
    ]);
    if (exitCode !== 0) throw new Error(`Seed failed (${exitCode}): ${stdout}\n${stderr}`);
}

async function seedDataSnapshot() {
    const [fg, rm, recipes, supplierLinks, fgStocks, rmStocks, issuances, junctions, groups] = await Promise.all([
        prisma.item.findMany({ where: { fg_detail: { isNot: null } }, select: { sku: true }, orderBy: { sku: "asc" } }),
        prisma.item.findMany({ where: { rm_detail: { isNot: null } }, select: { slug: true }, orderBy: { slug: "asc" } }),
        prisma.fGRecipeItem.findMany({ include: { recipe: { select: { fg: { select: { item: { select: { sku: true } } } } } }, rm: { select: { item: { select: { slug: true } } } } } }),
        prisma.supplierMaterial.findMany({ include: { supplier: { select: { code: true, currency: true } }, raw_material: { select: { slug: true } } } }),
        prisma.itemStock.findMany({ where: { item: { fg_detail: { isNot: null } } }, include: { item: { select: { sku: true } } } }),
        prisma.itemStock.findMany({ where: { item: { rm_detail: { isNot: null } } }, include: { item: { select: { slug: true } } } }),
        prisma.itemIssuance.findMany({ include: { item: { select: { sku: true } }, channel: { select: { code: true } } } }),
        prisma.outletWarehouse.findMany({ include: { outlet: { select: { code: true } }, warehouse: { select: { slug: true } } } }),
        prisma.forecastGroup.findMany({ where: { name: { in: ["GORGEOUS TUBEROSE", "HOLY SWEET"] } }, select: { name: true, members: { select: { fg_id: true } } }, orderBy: { name: "asc" } }),
    ]);
    const sorted = <T>(rows: T[]) => rows.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    return {
        fg, rm,
        recipes: sorted(recipes.map((row) => ({ fg_code: row.recipe.fg.item.sku, rm_slug: row.rm.item.slug, quantity: Number(row.quantity), use_size_calc: row.use_size_calc }))),
        supplierLinks: sorted(supplierLinks.map((row) => ({ supplier_code: row.supplier.code, currency: row.currency, supplier_currency: row.supplier.currency, rm_slug: row.raw_material.slug, unit_price: Number(row.unit_price), min_buy: row.min_buy === null ? null : Number(row.min_buy), lead_time: row.lead_time, is_preferred: row.is_preferred }))),
        fgStocks: sorted(fgStocks.map((row) => ({ fg_code: row.item.sku, location_id: row.location_id, period: row.period_month.toISOString(), qty: Number(row.qty), qty_before: Number(row.qty_before) }))),
        rmStocks: sorted(rmStocks.map((row) => ({ rm_slug: row.item.slug, location_id: row.location_id, period: row.period_month.toISOString(), qty: Number(row.qty), qty_before: Number(row.qty_before) }))),
        issuances: sorted(issuances.map((row) => ({ fg_code: row.item.sku, channel: row.channel.code, year: row.year, month: row.month, qty: Number(row.qty) }))),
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
        expect(snapshot.fg.every((row) => /-(GOR|HOL)$/.test(row.sku))).toBe(true);
        expect(snapshot.rm).toHaveLength(57);
        expect(snapshot.supplierLinks.length).toBeGreaterThan(0);
        expect(snapshot.supplierLinks.every((link) => link.currency === link.supplier_currency)).toBe(true);
        expect(snapshot.recipes).toHaveLength(136);
        // 8 FG codes equal an RM barcode: each pair is one dual-role item (IM12), so its balance rows
        // count under both roles, and 3 FG/RM rows of one item, location, and period collapse into one.
        expect(snapshot.fgStocks).toHaveLength(592);
        // The RM role of a dual item also owns the FG rows of that item (157), so 787 + 157.
        expect(snapshot.rmStocks).toHaveLength(944);
        expect(await prisma.itemStock.count()).toBe(493 + 790 - 3);
        expect(await prisma.item.count()).toBe(24 + 57 - 8);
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

    // IM1, IM16: the seed writes items with role rows and a registry row each; the frozen tables stay empty.
    test("seeds items with role rows and the SKU registry and writes no frozen table (IM16)", async () => {
        await runSeed();

        expect(await prisma.item.count({ where: { fg_detail: { isNot: null } } })).toBe(24);
        expect(await prisma.item.count({ where: { rm_detail: { isNot: null } } })).toBe(57);
        expect(await prisma.itemSkuRegistry.count()).toBe(await prisma.item.count());
        expect(await prisma.finishGoodForecastParam.count()).toBe(24);
        for (const table of ["finish_goods", "raw_materials", "fg_stocks", "rm_stocks", "fg_issuances", "rm_issuances"]) {
            const [row] = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`SELECT COUNT(*) AS count FROM "${table}"`);
            expect(Number(row?.count)).toBe(0);
        }
    }, 60_000);

    test("a second seed run changes no item, role, registry, or stock row", async () => {
        await runSeed();
        const first = await seedDataSnapshot();
        const itemRows = async () => prisma.item.findMany({ orderBy: { sku: "asc" } });
        const firstItems = await itemRows();
        const firstRegistry = await prisma.itemSkuRegistry.count();

        await runSeed();

        expect(await seedDataSnapshot()).toEqual(first);
        expect(await itemRows()).toEqual(firstItems);
        expect(await prisma.itemSkuRegistry.count()).toBe(firstRegistry);
    }, 120_000);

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
