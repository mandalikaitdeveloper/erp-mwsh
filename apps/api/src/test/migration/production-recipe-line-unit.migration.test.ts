import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path: NODE_ENV=test bun test --serial src/test/migration/production-recipe-line-unit.migration.test.ts
// Checks 20261207120000_production_recipe_line_unit on the real migrated tables (L021). Every test runs in one
// transaction that rolls back. The transaction first drops the new column, which brings the table back to its
// state before the migration, seeds the lines, and then runs the migration file.
const MIGRATION = new URL(
    "../../../prisma/migrations/20261207120000_production_recipe_line_unit/migration.sql",
    import.meta.url,
);

const client = new Client({ connectionString: env.DATABASE_URL });

const unique = `rlu${process.pid}`;
const ids = {
    category: 910_001,
    size: 910_002,
    unitKg: 910_003,
    unitPcs: 910_004,
    unitBox: 910_005,
    fgA: "00000000-0000-4000-8000-0000000f1001",
    fgB: "00000000-0000-4000-8000-0000000f1002",
    fgC: "00000000-0000-4000-8000-0000000f1003",
    rmA: "00000000-0000-4000-8000-0000000a1001",
    rmB: "00000000-0000-4000-8000-0000000a1002",
};

type LineSnapshot = {
    id: number;
    recipe_item_id: string;
    component_item_id: string;
    quantity: string;
    use_size_calc: boolean;
    created_at: string;
    updated_at: string;
};

// The detail of every recipe, without the new column: the same text before and after the migration.
async function snapshotLines(): Promise<LineSnapshot[]> {
    const { rows } = await client.query<LineSnapshot>(
        `SELECT id, recipe_item_id, component_item_id, quantity::text AS quantity, use_size_calc,
                created_at::text AS created_at, updated_at::text AS updated_at
         FROM production_recipe_lines WHERE recipe_item_id = ANY($1) ORDER BY recipe_item_id, id`,
        [[ids.fgA, ids.fgB, ids.fgC]],
    );
    return rows;
}

// A failed statement aborts the transaction, so each refusal runs inside a savepoint.
async function expectRefused(run: () => Promise<unknown>, constraint: string): Promise<void> {
    await client.query("SAVEPOINT attempt");
    let message = "";
    try {
        await run();
    } catch (error) {
        message = (error as { message: string }).message;
    }
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    expect(message).toContain(constraint);
}

async function insertItem(id: string, type: "FG" | "RM", unitId: number): Promise<void> {
    await client.query(
        `INSERT INTO items (id, sku, type, name, category_id, unit_id, size_id, gender, updated_at)
         VALUES ($1, $2, $3::"ItemType", $2, $4, $5, $6, $7::"GENDER", now())`,
        [id, `${unique}-${id.slice(-5)}`, type, ids.category, unitId, type === "FG" ? ids.size : null, type === "FG" ? "UNISEX" : null],
    );
}

async function insertRecipe(itemId: string): Promise<void> {
    await client.query(
        `INSERT INTO production_recipes (item_id, item_type, created_by, updated_at) VALUES ($1, 'FG'::"ItemType", 'migration-test', now())`,
        [itemId],
    );
}

async function insertLine(recipeItemId: string, componentItemId: string, quantity: string, useSizeCalc: boolean): Promise<void> {
    await client.query(
        `INSERT INTO production_recipe_lines (recipe_item_id, component_item_id, quantity, use_size_calc, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [recipeItemId, componentItemId, quantity, useSizeCalc],
    );
}

beforeAll(async () => {
    // This file drops a column inside a transaction, so it runs on a test database only.
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("production-recipe-line-unit migration test needs a _test database");
    await client.connect();
});
afterAll(async () => {
    await client.query("ROLLBACK");
    await client.end();
});
beforeEach(async () => {
    await client.query("ROLLBACK");
    await client.query("BEGIN");
});

describe("20261207120000_production_recipe_line_unit", () => {
    it("AC107, BR48: 3 recipes with 5 lines keep every line, quantity, and flag, and every line has the item unit (null)", async () => {
        // The table before the migration: no unit_id, no FK, no index.
        await client.query(`ALTER TABLE production_recipe_lines DROP COLUMN IF EXISTS unit_id`);
        await client.query(`INSERT INTO item_categories (id, slug, name) VALUES ($1, $2, $2)`, [ids.category, `${unique}-category`]);
        await client.query(`INSERT INTO finish_good_sizes (id, size) VALUES ($1, $1)`, [ids.size]);
        await client.query(`INSERT INTO units (id, slug, name) VALUES ($1, $3, $3), ($2, $4, $4)`, [ids.unitKg, ids.unitPcs, `${unique}-kg`, `${unique}-pcs`]);
        await insertItem(ids.rmA, "RM", ids.unitKg);
        await insertItem(ids.rmB, "RM", ids.unitPcs);
        for (const fg of [ids.fgA, ids.fgB, ids.fgC]) {
            await insertItem(fg, "FG", ids.unitPcs);
            await insertRecipe(fg);
        }
        await insertLine(ids.fgA, ids.rmA, "1.500000", false);
        await insertLine(ids.fgA, ids.rmB, "0.000001", true);
        await insertLine(ids.fgB, ids.rmA, "999999999999.999999", false);
        await insertLine(ids.fgB, ids.rmA, "2.000000", true);
        await insertLine(ids.fgC, ids.rmB, "12.345678", false);

        const before = await snapshotLines();
        expect(before).toHaveLength(5);

        await client.query(await Bun.file(MIGRATION).text());

        const after = await snapshotLines();
        expect(after).toHaveLength(5);
        // No line is removed or rewritten: same ids, same order, same quantity text, same timestamps.
        expect(after).toEqual(before);

        const { rows } = await client.query<{ total: string; with_unit: string }>(
            `SELECT count(*)::text AS total, count(unit_id)::text AS with_unit FROM production_recipe_lines WHERE recipe_item_id = ANY($1)`,
            [[ids.fgA, ids.fgB, ids.fgC]],
        );
        expect(rows[0]).toEqual({ total: "5", with_unit: "0" });
    });

    it("the new FK refuses an unknown unit and a unit delete while a line uses it (Restrict)", async () => {
        await client.query(`ALTER TABLE production_recipe_lines DROP COLUMN IF EXISTS unit_id`);
        await client.query(`INSERT INTO item_categories (id, slug, name) VALUES ($1, $2, $2)`, [ids.category, `${unique}-category`]);
        await client.query(`INSERT INTO finish_good_sizes (id, size) VALUES ($1, $1)`, [ids.size]);
        await client.query(`INSERT INTO units (id, slug, name) VALUES ($1, $3, $3), ($2, $4, $4)`, [ids.unitKg, ids.unitPcs, `${unique}-kg`, `${unique}-pcs`]);
        // A unit that no item uses, so only the new FK can refuse its delete.
        await client.query(`INSERT INTO units (id, slug, name) VALUES ($1, $2, $2)`, [ids.unitBox, `${unique}-box`]);
        await insertItem(ids.rmA, "RM", ids.unitKg);
        await insertItem(ids.fgA, "FG", ids.unitPcs);
        await insertRecipe(ids.fgA);
        await insertLine(ids.fgA, ids.rmA, "1", false);
        await client.query(await Bun.file(MIGRATION).text());

        await expectRefused(
            () => client.query(`UPDATE production_recipe_lines SET unit_id = 2147483647 WHERE recipe_item_id = $1`, [ids.fgA]),
            "production_recipe_lines_unit_id_fkey",
        );
        await client.query(`UPDATE production_recipe_lines SET unit_id = $2 WHERE recipe_item_id = $1`, [ids.fgA, ids.unitBox]);
        await expectRefused(
            () => client.query(`DELETE FROM units WHERE id = $1`, [ids.unitBox]),
            "production_recipe_lines_unit_id_fkey",
        );
        await client.query(`UPDATE production_recipe_lines SET unit_id = NULL WHERE recipe_item_id = $1`, [ids.fgA]);
    });

    it("the migrated database has the nullable column, the Restrict FK, and the index", async () => {
        // No seed and no drop: this reads the table as `prisma migrate deploy` left it.
        const column = await client.query<{ is_nullable: string; data_type: string }>(
            `SELECT is_nullable, data_type FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'production_recipe_lines' AND column_name = 'unit_id'`,
        );
        expect(column.rows).toEqual([{ is_nullable: "YES", data_type: "integer" }]);

        const fk = await client.query<{ confdeltype: string; confupdtype: string; target: string }>(
            `SELECT confdeltype, confupdtype, confrelid::regclass::text AS target FROM pg_constraint
             WHERE conname = 'production_recipe_lines_unit_id_fkey' AND conrelid = 'production_recipe_lines'::regclass`,
        );
        // 'r' is RESTRICT.
        expect(fk.rows).toEqual([{ confdeltype: "r", confupdtype: "r", target: "units" }]);

        const index = await client.query<{ indexdef: string }>(
            `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'production_recipe_lines_unit_id_idx'`,
        );
        expect(index.rows).toHaveLength(1);
        expect(index.rows[0]?.indexdef).toContain("(unit_id)");
    });
});
