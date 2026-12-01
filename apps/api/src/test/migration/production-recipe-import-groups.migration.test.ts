import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database.
const client = new Client({ connectionString: env.DATABASE_URL });
const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("production-recipe-import-groups migration test needs a _test database");
  await client.connect();
});
afterAll(async () => { await client.end(); });
beforeEach(async () => { await client.query("BEGIN"); });
afterEach(async () => { await client.query("ROLLBACK"); });

// A failed statement aborts the transaction; a savepoint keeps later statements of the test valid.
async function refused(run: () => Promise<unknown>): Promise<string> {
  await client.query("SAVEPOINT attempt");
  try {
    await run();
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
  }
  await client.query("RELEASE SAVEPOINT attempt");
  return "";
}

async function fgItem(sku: string): Promise<string> {
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,'Rig Unit') RETURNING id`, [`rig-unit-${sku}`]);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987602) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,'Rig Cat') RETURNING id`, [`rig-cat-${sku}`]);
  const item = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [sku, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id]);
  return item.rows[0]!.id;
}

function insertMarker(importId: string, fgItemId: string) {
  return client.query(`INSERT INTO "production_recipe_import_groups" ("import_id","fg_item_id") VALUES ($1::uuid,$2)`, [importId, fgItemId]);
}

describe("Migration: production recipe import group marker", () => {
  test("the table has the primary key (import_id, fg_item_id)", async () => {
    const rows = await client.query<{ attname: string }>(
      `SELECT a.attname FROM pg_index i
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = 'production_recipe_import_groups'::regclass AND i.indisprimary
        ORDER BY array_position(i.indkey::int2[], a.attnum)`);
    expect(rows.rows.map((row) => row.attname)).toEqual(["import_id", "fg_item_id"]);
  });

  test("the created_at index exists", async () => {
    const rows = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'production_recipe_import_groups'`);
    expect(rows.rows.map((row) => row.indexname)).toContain("production_recipe_import_groups_created_at_idx");
  });

  test("a second marker for the same import and item is refused by the primary key", async () => {
    const fg = await fgItem("RIG-FG-1");
    await insertMarker(IMPORT_ID, fg);
    expect(await refused(() => insertMarker(IMPORT_ID, fg))).toContain("production_recipe_import_groups_pkey");
  });

  test("the same item in another import is accepted", async () => {
    const fg = await fgItem("RIG-FG-2");
    await insertMarker(IMPORT_ID, fg);
    expect(await refused(() => insertMarker("22222222-2222-4222-8222-222222222222", fg))).toBe("");
  });

  test("the FK refuses a marker for an item that does not exist", async () => {
    expect(await refused(() => insertMarker(IMPORT_ID, "missing-item"))).toContain("production_recipe_import_groups_fg_item_id_fkey");
  });

  test("deleting the item cascades its markers", async () => {
    const fg = await fgItem("RIG-FG-3");
    await insertMarker(IMPORT_ID, fg);
    await client.query(`DELETE FROM "items" WHERE id = $1`, [fg]);
    const rows = await client.query(`SELECT 1 FROM "production_recipe_import_groups" WHERE fg_item_id = $1`, [fg]);
    expect(rows.rowCount).toBe(0);
  });
});
