import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { resetDatabase } from "../setup.js";
import { NO_LEGACY_ROWS, countLegacyRows } from "../fixtures/legacy-rows.js";
import { runSeed } from "./run-seed.js";

import fgFixture from "../../../prisma/seed-data/fg.json" with { type: "json" };
import rmFixture from "../../../prisma/seed-data/rm.json" with { type: "json" };
import fgRecipeFixture from "../../../prisma/seed-data/fg-recipes.json" with { type: "json" };
import fgStockFixture from "../../../prisma/seed-data/fg-stocks.json" with { type: "json" };
import rmStockFixture from "../../../prisma/seed-data/rm-stocks.json" with { type: "json" };
import fgIssuanceFixture from "../../../prisma/seed-data/fg-issuances.json" with { type: "json" };
import supplierMaterialFixture from "../../../prisma/seed-data/supplier-materials.json" with { type: "json" };

// BR16, AC27: the development seed fills items, not the legacy tables.

type StockRow = { warehouse_slug: string; year: number; month: number; qty: number };

// BR2, D4: an RM whose barcode equals an FG code is the paired RM of that FG; its rows land on the FG item.
const fgCodes = new Set(fgFixture.map((fg) => fg.code.toLowerCase()));
const pairedRms = rmFixture.filter((rm) => fgCodes.has(rm.barcode.toLowerCase()));
const pairedSlugs = new Set(pairedRms.map((rm) => rm.slug));
const fgCodeOfPairedRm = new Map(pairedRms.map((rm) => [rm.slug, fgFixture.find((fg) => fg.code.toLowerCase() === rm.barcode.toLowerCase())!.code]));
const skuOfRm = (slug: string): string => fgCodeOfPairedRm.get(slug) ?? rmFixture.find((rm) => rm.slug === slug)!.barcode;

/** The opening quantity of one (SKU, Warehouse) is the sum of the closing quantities of its latest periods. Zero posts nothing. */
function expectedOpeningQty(): Map<string, number> {
    const latest = new Map<string, StockRow & { sku: string }>();
    const rows = [
        ...fgStockFixture.map((row) => ({ ...row, sku: row.fg_code, source: `FG:${row.fg_code}` })),
        ...rmStockFixture.map((row) => ({ ...row, sku: skuOfRm(row.rm_slug), source: `RM:${row.rm_slug}` })),
    ];
    for (const row of rows) {
        const key = `${row.source}|${row.warehouse_slug}`;
        const current = latest.get(key);
        if (!current || row.year * 12 + row.month > current.year * 12 + current.month) latest.set(key, row);
    }
    const sums = new Map<string, number>();
    for (const row of latest.values()) sums.set(`${row.sku}|${row.warehouse_slug}`, (sums.get(`${row.sku}|${row.warehouse_slug}`) ?? 0) + row.qty);
    return new Map([...sums].filter(([, qty]) => qty > 0));
}
const expectedBalances = expectedOpeningQty();
const expectedBalanceKeys = expectedBalances.size;

// BR8, Q19: a recipe line whose component is the recipe's own paired RM is dropped; an empty recipe is not created.
const expectedRecipes = fgRecipeFixture
    .map((recipe) => ({ fg_code: recipe.fg_code, lines: recipe.items.filter((line) => fgCodeOfPairedRm.get(line.rm_slug) !== recipe.fg_code).length }))
    .filter((recipe) => recipe.lines > 0);

async function itemSnapshot() {
    const [items, recipeLines, suppliers, balances, issuances] = await Promise.all([
        prisma.item.findMany({ select: { sku: true, type: true, status: true, size: { select: { size: true } } }, orderBy: { sku: "asc" } }),
        prisma.productionRecipeLine.findMany({ select: { recipe: { select: { item: { select: { sku: true } } } }, component: { select: { sku: true } }, quantity: true, use_size_calc: true } }),
        prisma.itemSupplier.findMany({ select: { item: { select: { sku: true } }, supplier: { select: { code: true } }, unit_price: true, is_preferred: true } }),
        prisma.itemStockBalance.findMany({ select: { item: { select: { sku: true } }, warehouse_id: true, stock_condition: true, qty: true } }),
        prisma.itemIssuance.findMany({ select: { item: { select: { sku: true } }, channel: { select: { code: true } }, year: true, month: true, qty: true } }),
    ]);
    const sorted = <T>(rows: T[]) => rows.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    return {
        items,
        recipeLines: sorted(recipeLines.map((row) => ({ fg: row.recipe.item.sku, rm: row.component.sku, quantity: Number(row.quantity), use_size_calc: row.use_size_calc }))),
        suppliers: sorted(suppliers.map((row) => ({ sku: row.item.sku, supplier: row.supplier.code, unit_price: Number(row.unit_price), is_preferred: row.is_preferred }))),
        balances: sorted(balances.map((row) => ({ sku: row.item.sku, warehouse_id: row.warehouse_id, condition: row.stock_condition, qty: Number(row.qty) }))),
        issuances: sorted(issuances.map((row) => ({ sku: row.item.sku, channel: row.channel.code, year: row.year, month: row.month, qty: Number(row.qty) }))),
    };
}

beforeEach(resetDatabase);
afterAll(resetDatabase);

describe("item seed (BR16, AC27)", () => {
    test("fills items, recipes, item suppliers, item stock, and item issuance on an empty database and leaves the legacy tables empty", async () => {
        await runSeed();

        expect(await countLegacyRows()).toEqual(NO_LEGACY_ROWS);

        const snapshot = await itemSnapshot();
        expect(snapshot.items.filter((item) => item.type === "FG")).toHaveLength(fgFixture.length);
        // BR2, D4: a paired RM (barcode = FG code) gets no item of its own.
        expect(pairedRms.length).toBe(8);
        expect(snapshot.items.filter((item) => item.type === "RM")).toHaveLength(rmFixture.length - pairedRms.length);
        expect(snapshot.items.filter((item) => item.type === "RM").map((item) => item.sku).sort())
            .toEqual(rmFixture.filter((rm) => !fgCodes.has(rm.barcode.toLowerCase())).map((rm) => rm.barcode).sort());
        expect(snapshot.items.filter((item) => item.type === "FG").map((item) => item.sku).sort()).toEqual(fgFixture.map((fg) => fg.code).sort());
        expect(snapshot.items.some((item) => item.sku.endsWith("-RM"))).toBe(false);
        expect(await prisma.productionRecipe.count()).toBe(expectedRecipes.length);
        expect(snapshot.recipeLines).toHaveLength(expectedRecipes.reduce((sum, recipe) => sum + recipe.lines, 0));
        expect(snapshot.suppliers).toHaveLength(supplierMaterialFixture.length);
        expect(snapshot.issuances).toHaveLength(fgIssuanceFixture.length);
        expect(snapshot.balances.every((row) => row.condition === "GOOD")).toBe(true);
        expect(snapshot.balances).toHaveLength(expectedBalanceKeys);
        expect(await prisma.itemStockMovement.count()).toBe(snapshot.balances.length);
        expect(await prisma.finishGoodForecastParam.count({ where: { item_id: { not: null } } })).toBe(fgFixture.length);
        expect(await prisma.finishGoodForecastParam.count({ where: { fg_id: { not: null } } })).toBe(0);
        const groups = await prisma.forecastGroup.findMany({ where: { name: { in: ["GORGEOUS TUBEROSE", "HOLY SWEET"] } }, select: { name: true, members: { select: { item_id: true } } }, orderBy: { name: "asc" } });
        expect(groups.map((group) => ({ name: group.name, members: group.members.length }))).toEqual([{ name: "GORGEOUS TUBEROSE", members: 9 }, { name: "HOLY SWEET", members: 9 }]);
    }, 60_000);

    test("a paired FG holds the stock and the supplier rows of its paired RM and plans purchase (BR2, BR6, D4)", async () => {
        await runSeed();

        const items = await prisma.item.findMany({ where: { type: "FG" }, select: { sku: true, plan_purchase: true } });
        const planned = items.filter((item) => item.plan_purchase).map((item) => item.sku).sort();
        expect(planned).toEqual([...new Set(fgCodeOfPairedRm.values())].sort());

        const balances = await prisma.itemStockBalance.findMany({ select: { item: { select: { sku: true } }, warehouse: { select: { slug: true } }, qty: true } });
        const actual = new Map(balances.map((row) => [`${row.item.sku}|${row.warehouse?.slug}`, Number(row.qty)]));
        expect(actual.size).toBe(expectedBalances.size);
        for (const [key, qty] of expectedBalances) expect(actual.get(key)).toBeCloseTo(qty, 2);
        const latestPaired = new Map<string, StockRow & { rm_slug: string }>();
        for (const row of rmStockFixture.filter((stock) => pairedSlugs.has(stock.rm_slug))) {
            const key = `${row.rm_slug}|${row.warehouse_slug}`;
            const current = latestPaired.get(key);
            if (!current || row.year * 12 + row.month > current.year * 12 + current.month) latestPaired.set(key, row);
        }
        const pairedStock = [...latestPaired.values()].filter((row) => row.qty > 0);
        expect(pairedStock.length).toBeGreaterThan(0);
        for (const row of pairedStock) expect(actual.has(`${fgCodeOfPairedRm.get(row.rm_slug)}|${row.warehouse_slug}`)).toBe(true);

        const supplierSkus = new Set((await prisma.itemSupplier.findMany({ select: { item: { select: { sku: true } } } })).map((row) => row.item.sku));
        for (const link of supplierMaterialFixture.filter((row) => pairedSlugs.has(row.rm_slug))) {
            expect(supplierSkus.has(fgCodeOfPairedRm.get(link.rm_slug)!)).toBe(true);
        }
    }, 60_000);

    test("a second run changes no item row, stock balance, movement, or issuance", async () => {
        await runSeed();
        const first = await itemSnapshot();
        const movements = await prisma.itemStockMovement.count();

        await runSeed();

        expect(await itemSnapshot()).toEqual(first);
        expect(await prisma.itemStockMovement.count()).toBe(movements);
        expect(await countLegacyRows()).toEqual(NO_LEGACY_ROWS);
    }, 60_000);
});
