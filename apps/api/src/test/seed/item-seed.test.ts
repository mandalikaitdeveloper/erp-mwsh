import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { resetDatabase } from "../setup.js";
import { NO_LEGACY_ROWS, countLegacyRows } from "./legacy-rows.fixture.js";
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

/** The opening quantity of one (item, Warehouse) is the closing quantity of its latest period. Zero rows post nothing. */
function expectedOpeningRows(rows: Array<StockRow & { key: string }>): number {
    const latest = new Map<string, StockRow>();
    for (const row of rows) {
        const key = `${row.key}|${row.warehouse_slug}`;
        const current = latest.get(key);
        if (!current || row.year * 12 + row.month > current.year * 12 + current.month) latest.set(key, row);
    }
    return [...latest.values()].filter((row) => row.qty > 0).length;
}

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
        expect(snapshot.items.filter((item) => item.type === "RM")).toHaveLength(rmFixture.length);
        expect(snapshot.items.filter((item) => item.type === "FG").map((item) => item.sku).sort()).toEqual(fgFixture.map((fg) => fg.code).sort());
        // 8 RM barcodes equal an FG code; a SKU is unique across both types, so those RM items take the suffix "-RM".
        const fgCodes = new Set(fgFixture.map((fg) => fg.code.toLowerCase()));
        const expectedRmSkus = rmFixture.map((rm) => (fgCodes.has(rm.barcode.toLowerCase()) ? `${rm.barcode}-RM` : rm.barcode));
        expect(expectedRmSkus.filter((sku) => sku.endsWith("-RM"))).toHaveLength(8);
        expect(snapshot.items.filter((item) => item.type === "RM").map((item) => item.sku).sort()).toEqual(expectedRmSkus.sort());
        expect(await prisma.productionRecipe.count()).toBe(fgRecipeFixture.length);
        expect(snapshot.recipeLines).toHaveLength(fgRecipeFixture.reduce((sum, recipe) => sum + recipe.items.length, 0));
        expect(snapshot.suppliers).toHaveLength(supplierMaterialFixture.length);
        expect(snapshot.issuances).toHaveLength(fgIssuanceFixture.length);
        expect(snapshot.balances.every((row) => row.condition === "GOOD")).toBe(true);
        expect(snapshot.balances).toHaveLength(
            expectedOpeningRows(fgStockFixture.map((row) => ({ ...row, key: row.fg_code })))
            + expectedOpeningRows(rmStockFixture.map((row) => ({ ...row, key: row.rm_slug }))),
        );
        expect(await prisma.itemStockMovement.count()).toBe(snapshot.balances.length);
        expect(await prisma.finishGoodForecastParam.count({ where: { item_id: { not: null } } })).toBe(fgFixture.length);
        expect(await prisma.finishGoodForecastParam.count({ where: { fg_id: { not: null } } })).toBe(0);
        const groups = await prisma.forecastGroup.findMany({ where: { name: { in: ["GORGEOUS TUBEROSE", "HOLY SWEET"] } }, select: { name: true, members: { select: { item_id: true } } }, orderBy: { name: "asc" } });
        expect(groups.map((group) => ({ name: group.name, members: group.members.length }))).toEqual([{ name: "GORGEOUS TUBEROSE", members: 9 }, { name: "HOLY SWEET", members: 9 }]);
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
