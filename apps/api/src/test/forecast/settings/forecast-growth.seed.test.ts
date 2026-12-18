import { beforeEach, afterAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { resetDatabase } from "../../setup.js";
import { runSeed } from "../../seed/run-seed.js";

import outletWarehouses from "../../../../prisma/seed-data/outlet-warehouses.json" with { type: "json" };

const YEARS = [2026, 2027, 2099];
const EXPECTED = [
    { year: 2026, values: [0, 0, 25, -22, 22, -19, 3, -3, -5, 8, -1, 18] },
    { year: 2027, values: [8, 35, -10, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
];

async function seedDataSnapshot() {
    const [items, recipes, supplierLinks, stocks, issuances, junctions, groups] = await Promise.all([
        prisma.item.findMany({ select: { sku: true, type: true }, orderBy: { sku: "asc" } }),
        prisma.productionRecipeLine.findMany({ include: { recipe: { select: { item: { select: { sku: true } } } }, component: { select: { sku: true } } } }),
        prisma.itemSupplier.findMany({ include: { supplier: { select: { code: true, currency: true } }, item: { select: { sku: true } } } }),
        prisma.itemStockBalance.findMany({ include: { item: { select: { sku: true } } } }),
        prisma.itemIssuance.findMany({ include: { item: { select: { sku: true } }, channel: { select: { code: true } } } }),
        prisma.outletWarehouse.findMany({ include: { outlet: { select: { code: true } }, warehouse: { select: { slug: true } } } }),
        prisma.forecastGroup.findMany({ where: { name: { in: ["GORGEOUS TUBEROSE", "HOLY SWEET"] } }, select: { name: true, members: { select: { item_id: true } } }, orderBy: { name: "asc" } }),
    ]);
    const sorted = <T>(rows: T[]) => rows.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    return {
        fg: items.filter((row) => row.type === "FG"), rm: items.filter((row) => row.type === "RM"),
        recipes: sorted(recipes.map((row) => ({ fg_sku: row.recipe.item.sku, rm_sku: row.component.sku, quantity: Number(row.quantity), use_size_calc: row.use_size_calc }))),
        supplierLinks: sorted(supplierLinks.map((row) => ({ supplier_code: row.supplier.code, currency: row.currency, supplier_currency: row.supplier.currency, rm_sku: row.item.sku, unit_price: Number(row.unit_price), min_buy: row.min_buy === null ? null : Number(row.min_buy), lead_time: row.lead_time, is_preferred: row.is_preferred }))),
        stocks: sorted(stocks.map((row) => ({ sku: row.item.sku, warehouse_id: row.warehouse_id, condition: row.stock_condition, qty: Number(row.qty) }))),
        issuances: sorted(issuances.map((row) => ({ sku: row.item.sku, channel: row.channel.code, year: row.year, month: row.month, qty: Number(row.qty) }))),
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
        // 8 of the 57 fixture RM are paired with an FG (barcode = FG code): they get no item of their own (BR2, D4).
        expect(snapshot.rm).toHaveLength(49);
        expect(snapshot.supplierLinks.length).toBeGreaterThan(0);
        expect(snapshot.supplierLinks.every((link) => link.currency === link.supplier_currency)).toBe(true);
        // 136 fixture lines minus 8 lines whose component is the recipe's own paired RM (BR8, Q19).
        expect(snapshot.recipes).toHaveLength(128);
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
