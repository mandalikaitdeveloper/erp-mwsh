import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/unit-conversion.migration.test.ts
// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database. Each hand-written constraint is asserted here (L261).
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("unit-conversion migration test needs a _test database");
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

async function insertUnit(slug: string): Promise<number> {
  const result = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`uc-${slug}`]);
  return result.rows[0]!.id;
}

async function fixtures() {
  const kg = await insertUnit("kg");
  const pack = await insertUnit("pack");
  const lembar = await insertUnit("lembar");
  const conversion = await client.query<{ id: number }>(
    `INSERT INTO "unit_conversions" ("name","base_unit_id","updated_at") VALUES ('Uc Kertas',$1,now()) RETURNING id`, [kg]);
  return { kg, pack, lembar, conversionId: conversion.rows[0]!.id };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

function insertLevel(f: Fixtures, v: { parent?: number; child?: number; parentQty?: number | string; childQty?: number | string }) {
  return client.query(
    `INSERT INTO "unit_conversion_levels" ("conversion_id","parent_unit_id","child_unit_id","parent_quantity","child_quantity","updated_at")
     VALUES ($1,$2,$3,$4,$5,now())`,
    [f.conversionId, v.parent ?? f.kg, v.child ?? f.pack, v.parentQty ?? 5000, v.childQty ?? 150]);
}

async function insertCategory(): Promise<number> {
  const result = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('uc-cat','Uc Cat') RETURNING id`);
  return result.rows[0]!.id;
}

function insertRmItem(v: { sku: string; categoryId: number; unitId: number; conversionId: number | null }) {
  return client.query(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","unit_conversion_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,$1,'RM','Rm',$2,$3,$4,true,now())`,
    [v.sku, v.categoryId, v.unitId, v.conversionId]);
}

describe("Migration: unit conversion level, hand-written CHECK constraints (BR2, BR18)", () => {
  test("both constraints exist in the catalog", async () => {
    const result = await client.query<{ conname: string; contype: string }>(
      `SELECT conname, contype FROM pg_constraint
       WHERE conrelid = 'unit_conversion_levels'::regclass AND conname = ANY($1) ORDER BY conname`,
      [["unit_conversion_levels_quantity_check", "unit_conversion_levels_not_self_check"]]);
    expect(result.rows).toEqual([
      { conname: "unit_conversion_levels_not_self_check", contype: "c" },
      { conname: "unit_conversion_levels_quantity_check", contype: "c" },
    ]);
  });

  test("accepts a level `5000 KG = 150 PACK` and the upper bound 1000000000", async () => {
    const f = await fixtures();
    expect(await refused(() => insertLevel(f, {}))).toBe("");
    expect(await refused(() => insertLevel(f, { parent: f.pack, child: f.lembar, parentQty: "1000000000", childQty: "0.000001" }))).toBe("");
  });

  test("a quantity of 0, below 0, or above 1000000000 is refused on either side (AB5)", async () => {
    const f = await fixtures();
    const cases = [{ parentQty: 0 }, { parentQty: -1 }, { parentQty: "1000000000.000001" }, { childQty: 0 }, { childQty: -1 }, { childQty: "1000000000.000001" }];
    for (const quantities of cases) {
      expect(await refused(() => insertLevel(f, quantities))).toContain("unit_conversion_levels_quantity_check");
    }
    expect((await client.query(`SELECT 1 FROM "unit_conversion_levels"`)).rowCount).toBe(0);
  });

  test("a level whose parent unit equals its child unit is refused (BR3)", async () => {
    const f = await fixtures();
    expect(await refused(() => insertLevel(f, { parent: f.kg, child: f.kg }))).toContain("unit_conversion_levels_not_self_check");
    expect((await client.query(`SELECT 1 FROM "unit_conversion_levels"`)).rowCount).toBe(0);
  });

  test("a unit is a child at most once per conversion (BR3)", async () => {
    const f = await fixtures();
    await insertLevel(f, {});
    expect(await refused(() => insertLevel(f, { parent: f.lembar, child: f.pack }))).toContain("unit_conversion_levels_conversion_id_child_unit_id_key");
  });
});

describe("Migration: unit conversion name, unique index on lower(name) (BR1)", () => {
  test("the unique index on lower(name) exists", async () => {
    const result = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'unit_conversions' AND indexname = 'unit_conversions_name_lower_key'`);
    expect(result.rowCount).toBe(1);
    expect(result.rows[0]!.indexdef).toContain("UNIQUE");
    expect(result.rows[0]!.indexdef).toContain("lower((name)::text)");
  });

  test("a second name that differs only by case is refused", async () => {
    const f = await fixtures();
    const message = await refused(() => client.query(
      `INSERT INTO "unit_conversions" ("name","base_unit_id","updated_at") VALUES ('UC KERTAS',$1,now())`, [f.kg]));
    expect(message).toContain("unit_conversions_name_lower_key");
    expect(await refused(() => client.query(
      `INSERT INTO "unit_conversions" ("name","base_unit_id","updated_at") VALUES ('Uc Lain',$1,now())`, [f.kg]))).toBe("");
  });
});

describe("Migration: unit conversion name, trigram index for the contains search (S22)", () => {
  test("a GIN index with gin_trgm_ops exists on unit_conversions(name)", async () => {
    const result = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'unit_conversions' AND indexname = 'unit_conversions_name_trgm_idx'`);
    expect(result.rowCount).toBe(1);
    expect(result.rows[0]!.indexdef).toContain("USING gin");
    expect(result.rows[0]!.indexdef).toContain("(name gin_trgm_ops)");
  });
});

describe("Migration: item composite foreign key (BR7, BR11, BR12, BR14)", () => {
  test("the composite FK exists with ON DELETE RESTRICT and ON UPDATE RESTRICT", async () => {
    const result = await client.query<{ confdeltype: string; confupdtype: string; source: string[]; target: string[] }>(
      `SELECT c.confdeltype, c.confupdtype,
              ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, ord) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.ord) AS source,
              ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, ord) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.ord) AS target
       FROM pg_constraint c
       WHERE c.conname = 'items_unit_conversion_id_unit_id_fkey' AND c.conrelid = 'items'::regclass AND c.confrelid = 'unit_conversions'::regclass`);
    expect(result.rowCount).toBe(1);
    expect(result.rows[0]).toEqual({ confdeltype: "r", confupdtype: "r", source: ["unit_conversion_id", "unit_id"], target: ["id", "base_unit_id"] });
  });

  test("an item accepts a conversion whose base unit is its unit, and no conversion", async () => {
    const f = await fixtures();
    const categoryId = await insertCategory();
    expect(await refused(() => insertRmItem({ sku: "UC-A", categoryId, unitId: f.kg, conversionId: f.conversionId }))).toBe("");
    expect(await refused(() => insertRmItem({ sku: "UC-B", categoryId, unitId: f.pack, conversionId: null }))).toBe("");
  });

  test("an item unit that differs from the base unit of its conversion is refused (BR7)", async () => {
    const f = await fixtures();
    const categoryId = await insertCategory();
    const message = await refused(() => insertRmItem({ sku: "UC-C", categoryId, unitId: f.pack, conversionId: f.conversionId }));
    expect(message).toContain("items_unit_conversion_id_unit_id_fkey");
  });

  test("the item unit cannot change away from the base unit while it holds the conversion (BR14)", async () => {
    const f = await fixtures();
    const categoryId = await insertCategory();
    await insertRmItem({ sku: "UC-D", categoryId, unitId: f.kg, conversionId: f.conversionId });
    const message = await refused(() => client.query(`UPDATE "items" SET "unit_id" = $1 WHERE "sku" = 'UC-D'`, [f.pack]));
    expect(message).toContain("items_unit_conversion_id_unit_id_fkey");
  });

  test("the base unit of a conversion that an item uses cannot change (BR11)", async () => {
    const f = await fixtures();
    const categoryId = await insertCategory();
    await insertRmItem({ sku: "UC-E", categoryId, unitId: f.kg, conversionId: f.conversionId });
    const message = await refused(() => client.query(`UPDATE "unit_conversions" SET "base_unit_id" = $1 WHERE "id" = $2`, [f.pack, f.conversionId]));
    expect(message).toContain("items_unit_conversion_id_unit_id_fkey");
  });

  test("a conversion that an item uses cannot be deleted (BR12)", async () => {
    const f = await fixtures();
    const categoryId = await insertCategory();
    await insertRmItem({ sku: "UC-F", categoryId, unitId: f.kg, conversionId: f.conversionId });
    const message = await refused(() => client.query(`DELETE FROM "unit_conversions" WHERE "id" = $1`, [f.conversionId]));
    expect(message).toContain("items_unit_conversion_id_unit_id_fkey");
    expect((await client.query(`SELECT 1 FROM "unit_conversions" WHERE "id" = $1`, [f.conversionId])).rowCount).toBe(1);
  });

  test("deleting an unused conversion deletes its levels", async () => {
    const f = await fixtures();
    await insertLevel(f, {});
    await client.query(`DELETE FROM "unit_conversions" WHERE "id" = $1`, [f.conversionId]);
    expect((await client.query(`SELECT 1 FROM "unit_conversion_levels" WHERE "conversion_id" = $1`, [f.conversionId])).rowCount).toBe(0);
  });
});

describe("Migration: indexes that older migrations created stay in place (L014)", () => {
  test("the three raw-SQL indexes exist after the migration", async () => {
    const result = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE indexname = ANY($1) ORDER BY indexname`,
      [["prqc_reject_replace_one_per_followup", "prqc_reject_replace_reversal_one_per_followup", "stock_opnames_one_active_per_warehouse"]]);
    expect(result.rows.map((row) => row.indexname)).toEqual([
      "prqc_reject_replace_one_per_followup",
      "prqc_reject_replace_reversal_one_per_followup",
      "stock_opnames_one_active_per_warehouse",
    ]);
  });
});
