import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { getOrCreateSize, getOrCreateUnit } from "../../lib/get-or-create.js";
import { createFgItems, itemCreateData } from "../../modules/application/item/item-create.shared.js";
import { findOrCreateItemCategory } from "../../modules/application/item/category/category.service.js";
import { countingTx } from "../fixtures/counting-tx.js";
import { resetDatabase } from "../setup.js";

// N6, D09: the batched FG item create writes the item rows and the forecast parameter rows in 2 statements.

const PREFIX = "ICS-";
const ACTOR = "item-create-shared@test.local";

async function cleanup(): Promise<void> {
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
}

const masterRows = () =>
    prisma.$transaction(async (tx) => ({
        category: await findOrCreateItemCategory(tx, `${PREFIX}Parfum`),
        unit: await getOrCreateUnit(tx, `${PREFIX}UNIT`),
        size: await getOrCreateSize(tx, 9946),
    }));

describe("itemCreateData: the column mapping of one item create", () => {
    test("defaults the status to ACTIVE and the description to null, and sets updated_by", () => {
        const data = itemCreateData({ sku: "S", type: "RM", name: "N", category_id: 1, unit_id: 2 }, ACTOR);

        expect(data).toMatchObject({ sku: "S", type: "RM", status: "ACTIVE", description: null, updated_by: ACTOR });
    });

    test("keeps a given status and description", () => {
        const data = itemCreateData({ sku: "S", type: "FG", name: "N", category_id: 1, unit_id: 2, status: "NEW_LAUNCHING", description: "d" }, ACTOR);

        expect(data).toMatchObject({ status: "NEW_LAUNCHING", description: "d" });
    });
});

describe("createFgItems: N6, D09", () => {
    beforeEach(cleanup);
    afterAll(async () => {
        await cleanup();
        await resetDatabase();
    });

    test("creates three NEW_LAUNCHING FG items and their parameters in 2 statements, in the order given", async () => {
        const { category, unit, size } = await masterRows();
        const base = { category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN" as const, status: "NEW_LAUNCHING" as const };
        let calls = 0;

        const created = await prisma.$transaction((tx) =>
            createFgItems(
                countingTx(tx, () => { calls += 1; }),
                [
                    { item: { ...base, sku: `${PREFIX}C`, name: "MAG" }, forecast: { z_value: 1.28, lead_time: 2, safety_percentage: 10, distribution_percentage: 35, forecast_role: "MAIN_BOTTLE" } },
                    { item: { ...base, sku: `${PREFIX}A`, name: "MAG" } },
                    { item: { ...base, sku: `${PREFIX}B`, name: "MAG" } },
                ],
                ACTOR,
            ),
        );

        expect(calls).toBe(2);
        expect(created.map((row) => row.sku)).toEqual([`${PREFIX}C`, `${PREFIX}A`, `${PREFIX}B`]);
        const rows = await prisma.item.findMany({ where: { sku: { startsWith: PREFIX } }, orderBy: { sku: "asc" }, include: { forecast_params: true } });
        expect(rows.map((row) => [row.sku, row.type, row.status, row.plan_purchase, row.is_others, row.updated_by])).toEqual([
            [`${PREFIX}A`, "FG", "NEW_LAUNCHING", false, false, ACTOR],
            [`${PREFIX}B`, "FG", "NEW_LAUNCHING", false, false, ACTOR],
            [`${PREFIX}C`, "FG", "NEW_LAUNCHING", false, false, ACTOR],
        ]);
        const [a, , c] = rows;
        expect(a?.forecast_params[0]).toMatchObject({ item_type: "FG", lead_time: 30, forecast_role: null });
        expect(Number(a?.forecast_params[0]?.z_value)).toBe(1.65);
        expect(c?.forecast_params[0]).toMatchObject({ lead_time: 2, forecast_role: "MAIN_BOTTLE" });
        expect(Number(c?.forecast_params[0]?.z_value)).toBe(1.28);
        expect(Number(c?.forecast_params[0]?.distribution_percentage)).toBe(35);
    });

    test("a taken SKU raises the unique error and rolls the whole batch back", async () => {
        const { category, unit, size } = await masterRows();
        const base = { category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN" as const };

        const error = await prisma
            .$transaction((tx) => createFgItems(tx, [{ item: { ...base, sku: `${PREFIX}A`, name: "X" } }, { item: { ...base, sku: `${PREFIX}A`, name: "Y" } }], ACTOR))
            .catch((caught: unknown) => caught);

        expect(error).toMatchObject({ code: "P2002" });
        expect(await prisma.item.count({ where: { sku: { startsWith: PREFIX } } })).toBe(0);
    });

    test("an empty batch writes nothing", async () => {
        let calls = 0;

        const created = await prisma.$transaction((tx) => createFgItems(countingTx(tx, () => { calls += 1; }), [], ACTOR));

        expect(created).toEqual([]);
        expect(calls).toBe(0);
    });
});
