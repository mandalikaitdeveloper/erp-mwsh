import { describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";

const MIGRATION = new URL("../../../prisma/migrations/20261015090000_unit_price_four_decimals/migration.sql", import.meta.url);
class Rollback extends Error {}

describe("unit_price_four_decimals migration", () => {
    test("unit price columns are numeric(20,4): 4 decimals without losing the old 16 integer digits", async () => {
        const rows = await prisma.$queryRaw<Array<{ key: string; numeric_precision: number; numeric_scale: number }>>`
            SELECT table_name || '.' || column_name AS key, numeric_precision, numeric_scale FROM information_schema.columns
            WHERE table_schema = 'public' AND (
                  (table_name = 'supplier_materials' AND column_name = 'unit_price')
               OR (table_name = 'purchase_order_items' AND column_name IN ('unit_price', 'unit_price_idr')))
            ORDER BY key`;
        expect(rows).toEqual([
            { key: "purchase_order_items.unit_price", numeric_precision: 20, numeric_scale: 4 },
            { key: "purchase_order_items.unit_price_idr", numeric_precision: 20, numeric_scale: 4 },
            { key: "supplier_materials.unit_price", numeric_precision: 20, numeric_scale: 4 },
        ]);
    });

    test("migrating keeps the largest values the old numeric(18,2) columns could hold", async () => {
        const sql = await Bun.file(MIGRATION).text();
        let result: Array<{ v: string }> = [];
        await prisma.$transaction(async (tx) => {
            await tx.$executeRawUnsafe(`CREATE SCHEMA unit_price_case`);
            await tx.$executeRawUnsafe(`SET LOCAL search_path TO unit_price_case`);
            await tx.$executeRawUnsafe(`CREATE TABLE "supplier_materials" ("unit_price" numeric(18,2) NOT NULL)`);
            await tx.$executeRawUnsafe(`CREATE TABLE "purchase_order_items" ("unit_price" numeric(18,2) NOT NULL, "unit_price_idr" numeric(18,2))`);
            await tx.$executeRawUnsafe(`INSERT INTO "supplier_materials" VALUES (9999999999999999.99)`);
            await tx.$executeRawUnsafe(`INSERT INTO "purchase_order_items" VALUES (9999999999999999.99, 9999999999999999.99)`);
            await tx.$executeRawUnsafe(sql);
            result = await tx.$queryRawUnsafe<Array<{ v: string }>>(`
                SELECT unit_price::text AS v FROM "supplier_materials"
                UNION ALL SELECT unit_price::text FROM "purchase_order_items"
                UNION ALL SELECT unit_price_idr::text FROM "purchase_order_items"`);
            throw new Rollback();
        }).catch((error: unknown) => { if (!(error instanceof Rollback)) throw error; });
        expect(result.map((row) => row.v)).toEqual(["9999999999999999.9900", "9999999999999999.9900", "9999999999999999.9900"]);
    });
});
