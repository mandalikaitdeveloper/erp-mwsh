import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261130072720_production_recipe/migration.sql", import.meta.url);
const GRANT_MARKER = "-- Hand-written SQL: a role that holds a forecast recipe key";
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("production-recipe migration test needs a _test database");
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

async function fixtures() {
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ('pr-unit','Pr Unit') RETURNING id`);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987601) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('pr-cat','Pr Cat') RETURNING id`);
  const insertFg = (sku: string) => client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [sku, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id]);
  const fg = await insertFg("PR-FG");
  const fgOther = await insertFg("PR-FG-2");
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","updated_at")
     VALUES (gen_random_uuid()::text,'PR-RM','RM','Rm',$1,$2,now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id]);
  return { fg: fg.rows[0]!.id, fgOther: fgOther.rows[0]!.id, rm: rm.rows[0]!.id };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

function insertRecipe(itemId: string, itemType: "FG" | "RM") {
  return client.query(
    `INSERT INTO "production_recipes" ("item_id","item_type","created_by","updated_at") VALUES ($1,$2::"ItemType",'pr@test.local',now())`,
    [itemId, itemType]);
}

function insertLine(recipeItemId: string, componentItemId: string, quantity: number | string = 1) {
  return client.query(
    `INSERT INTO "production_recipe_lines" ("recipe_item_id","component_item_id","quantity","updated_at") VALUES ($1,$2,$3,now())`,
    [recipeItemId, componentItemId, quantity]);
}

async function count(table: string): Promise<number> {
  return (await client.query(`SELECT 1 FROM "${table}"`)).rowCount ?? 0;
}

describe("Migration: production recipe, constraints exist", () => {
  test("the three CHECK names of data.md and the three FK names exist", async () => {
    const rows = await client.query<{ conname: string; contype: string }>(
      `SELECT conname, contype FROM pg_constraint WHERE conrelid IN ('production_recipes'::regclass, 'production_recipe_lines'::regclass)`);
    const checks = rows.rows.filter((row) => row.contype === "c").map((row) => row.conname).sort();
    expect(checks).toEqual([
      "production_recipe_lines_not_self_check",
      "production_recipe_lines_quantity_check",
      "production_recipes_fg_only_check",
    ]);
    const foreignKeys = rows.rows.filter((row) => row.contype === "f").map((row) => row.conname).sort();
    expect(foreignKeys).toEqual([
      "production_recipe_lines_component_item_id_fkey",
      "production_recipe_lines_recipe_item_id_fkey",
      "production_recipe_lines_unit_id_fkey",
      "production_recipes_item_id_item_type_fkey",
    ]);
  });
});

describe("Migration: production recipe, FG-only recipe (BR1)", () => {
  test("accepts a recipe for an FG item", async () => {
    const f = await fixtures();
    expect(await refused(() => insertRecipe(f.fg, "FG"))).toBe("");
  });

  test("the composite FK refuses an RM item id with item_type FG", async () => {
    const f = await fixtures();
    expect(await refused(() => insertRecipe(f.rm, "FG"))).toContain("production_recipes_item_id_item_type_fkey");
    expect(await count("production_recipes")).toBe(0);
  });

  test("an FG item id with item_type RM is refused (Postgres evaluates the CHECK before the FK)", async () => {
    const f = await fixtures();
    expect(await refused(() => insertRecipe(f.fg, "RM"))).toContain("production_recipes_fg_only_check");
    expect(await count("production_recipes")).toBe(0);
  });

  test("the CHECK refuses a recipe for an RM item even with a matching item_type", async () => {
    const f = await fixtures();
    expect(await refused(() => insertRecipe(f.rm, "RM"))).toContain("production_recipes_fg_only_check");
    expect(await count("production_recipes")).toBe(0);
  });

  test("a second recipe for the same FG item is refused by the primary key", async () => {
    const f = await fixtures();
    await insertRecipe(f.fg, "FG");
    expect(await refused(() => insertRecipe(f.fg, "FG"))).toContain("production_recipes_pkey");
  });

  test("a description of 501 characters is refused", async () => {
    const f = await fixtures();
    const message = await refused(() => client.query(
      `INSERT INTO "production_recipes" ("item_id","item_type","description","created_by","updated_at") VALUES ($1,'FG'::"ItemType",$2,'pr@test.local',now())`,
      [f.fg, "x".repeat(501)]));
    expect(message).toContain("value too long");
  });
});

describe("Migration: production recipe, line CHECKs (BR3, BR6, BR34)", () => {
  async function recipeWithRecipe(): Promise<Fixtures> {
    const f = await fixtures();
    await insertRecipe(f.fg, "FG");
    return f;
  }

  test("AC4: accepts the smallest and the largest quantity, and an FG item as a component", async () => {
    const f = await recipeWithRecipe();
    expect(await refused(() => insertLine(f.fg, f.rm, "0.000001"))).toBe("");
    expect(await refused(() => insertLine(f.fg, f.rm, "999999999999.999999"))).toBe("");
    expect(await refused(() => insertLine(f.fg, f.fgOther, 2))).toBe("");
  });

  test("AB1: refuses 0, a negative value, and 0.0000001 (rounds to 0)", async () => {
    const f = await recipeWithRecipe();
    for (const quantity of ["0", "-1", "0.0000001"]) {
      expect(await refused(() => insertLine(f.fg, f.rm, quantity))).toContain("production_recipe_lines_quantity_check");
    }
    expect(await count("production_recipe_lines")).toBe(0);
  });

  test("AB1: 1,000,000,000,000 does not fit Decimal(18,6); the column refuses it before the CHECK upper bound", async () => {
    const f = await recipeWithRecipe();
    expect(await refused(() => insertLine(f.fg, f.rm, "1000000000000"))).toContain("numeric field overflow");
    expect(await count("production_recipe_lines")).toBe(0);
  });

  test("BR34: a line whose component is its own recipe is refused", async () => {
    const f = await recipeWithRecipe();
    expect(await refused(() => insertLine(f.fg, f.fg))).toContain("production_recipe_lines_not_self_check");
  });

  test("the flag use_size_calc defaults to false", async () => {
    const f = await recipeWithRecipe();
    await insertLine(f.fg, f.rm);
    const rows = await client.query<{ use_size_calc: boolean }>(`SELECT use_size_calc FROM "production_recipe_lines"`);
    expect(rows.rows).toEqual([{ use_size_calc: false }]);
  });

  test("a component can repeat in one recipe (BR35)", async () => {
    const f = await recipeWithRecipe();
    await insertLine(f.fg, f.rm, 1);
    expect(await refused(() => insertLine(f.fg, f.rm, 2))).toBe("");
    expect(await count("production_recipe_lines")).toBe(2);
  });

  test("a line without a recipe is refused by the FK", async () => {
    const f = await fixtures();
    expect(await refused(() => insertLine(f.fgOther, f.rm))).toContain("production_recipe_lines_recipe_item_id_fkey");
  });
});

describe("Migration: production recipe, delete behavior (BR10, BR26)", () => {
  test("Cascade: deleting a recipe deletes its lines and leaves the items", async () => {
    const f = await fixtures();
    await insertRecipe(f.fg, "FG");
    await insertLine(f.fg, f.rm);
    await insertLine(f.fg, f.fgOther);

    await client.query(`DELETE FROM "production_recipes" WHERE "item_id" = $1`, [f.fg]);

    expect(await count("production_recipe_lines")).toBe(0);
    expect((await client.query(`SELECT 1 FROM "items" WHERE "id" = ANY($1)`, [[f.fg, f.rm, f.fgOther]])).rowCount).toBe(3);
  });

  test("Restrict: the delete of an FG item that has a recipe is refused", async () => {
    const f = await fixtures();
    await insertRecipe(f.fg, "FG");

    const message = await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.fg]));

    expect(message).toContain("production_recipes_item_id_item_type_fkey");
    expect((await client.query(`SELECT 1 FROM "items" WHERE "id" = $1`, [f.fg])).rowCount).toBe(1);
  });

  test("Restrict: the delete of a component item that is on a line is refused", async () => {
    const f = await fixtures();
    await insertRecipe(f.fg, "FG");
    await insertLine(f.fg, f.rm);

    const message = await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.rm]));

    expect(message).toContain("production_recipe_lines_component_item_id_fkey");
    expect(await count("production_recipe_lines")).toBe(1);
  });

  test("Restrict: a change of the item id of a recipe is refused", async () => {
    const f = await fixtures();
    await insertRecipe(f.fg, "FG");

    const message = await refused(() => client.query(`UPDATE "items" SET "id" = gen_random_uuid()::text WHERE "id" = $1`, [f.fg]));

    expect(message).toContain("production_recipes_item_id_item_type_fkey");
  });
});

describe("Migration: production recipe, role grant (BR12, AC15)", () => {
  test("AC15: a role with forecast:recipe:read or write gets exactly the matching production key, and a second run adds nothing", async () => {
    const division = await client.query<{ id: string }>(
      `INSERT INTO "divisions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'Pr Div','pr-div',now()) RETURNING id`);
    // One position per role: (division_id, position_id) is unique.
    const insertRole = async (slug: string, permissions: string[]) => {
      const position = await client.query<{ id: string }>(
        `INSERT INTO "positions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`, [slug]);
      await client.query(
        `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at") VALUES (gen_random_uuid()::text,$1,$2,$3,$4,now())`,
        [slug, division.rows[0]!.id, position.rows[0]!.id, permissions]);
    };
    await insertRole("pr-reader", ["forecast:recipe:read"]);
    await insertRole("pr-writer", ["forecast:recipe:read", "forecast:recipe:write"]);
    await insertRole("pr-other-keys", ["forecast:recipe:read", "forecast:recipe:import", "inventory:fg-stock:read"]);
    await insertRole("pr-unrelated", ["inventory:fg-stock:read"]);
    await insertRole("pr-already", ["forecast:recipe:read", "production:recipe:read"]);

    const sql = await Bun.file(MIGRATION_PATH).text();
    const grant = sql.slice(sql.indexOf(GRANT_MARKER));
    expect(grant.length).toBeGreaterThan(0);
    await client.query(grant);
    await client.query(grant); // idempotent

    const rows = await client.query<{ slug: string; permissions: string[] }>(
      `SELECT slug, permissions FROM "roles" WHERE slug LIKE 'pr-%' ORDER BY slug`);
    expect(rows.rows).toEqual([
      { slug: "pr-already", permissions: ["forecast:recipe:read", "production:recipe:read"] },
      { slug: "pr-other-keys", permissions: ["forecast:recipe:read", "forecast:recipe:import", "inventory:fg-stock:read", "production:recipe:read"] },
      { slug: "pr-reader", permissions: ["forecast:recipe:read", "production:recipe:read"] },
      { slug: "pr-unrelated", permissions: ["inventory:fg-stock:read"] },
      { slug: "pr-writer", permissions: ["forecast:recipe:read", "forecast:recipe:write", "production:recipe:read", "production:recipe:write"] },
    ]);
  });

  test("the migration SQL has no DROP and no DELETE (data-preserving)", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/\bDELETE FROM\b/i);
  });
});
