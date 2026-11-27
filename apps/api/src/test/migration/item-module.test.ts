import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261127120000_item_module/migration.sql", import.meta.url);
const GRANT_MARKER = "-- Hand-written SQL: a role that holds an inventory FG or RM key";
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-module migration test needs a _test database");
  await client.connect();
});
afterAll(async () => { await client.end(); });
beforeEach(async () => { await client.query("BEGIN"); });
afterEach(async () => { await client.query("ROLLBACK"); });

async function fixtures() {
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ('im-unit','Im Unit') RETURNING id`);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987654) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('im-cat','Im Cat') RETURNING id`);
  return { unit: unit.rows[0]!.id, size: size.rows[0]!.id, category: category.rows[0]!.id };
}

async function insertItem(f: Awaited<ReturnType<typeof fixtures>>, v: {
  sku: string; type: "FG" | "RM"; size?: boolean; gender?: string | null; minStock?: number | null; isOthers?: boolean | null; deleted?: boolean;
}) {
  // `undefined` leaves is_others out, so the column default applies (N8).
  const withOthers = v.isOthers !== undefined;
  await client.query(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","min_stock",${withOthers ? '"is_others",' : ""}"updated_at","deleted_at")
     VALUES (gen_random_uuid()::text,$1,$2::"ItemType",'Name',$3,$4,$5,$6::"GENDER",$7,${withOthers ? "$8," : ""}now(),$${withOthers ? 9 : 8})`,
    [v.sku, v.type, f.category, f.unit, v.size ? f.size : null, v.gender ?? null, v.minStock ?? null, ...(withOthers ? [v.isOthers] : []), v.deleted ? new Date() : null],
  );
}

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

describe("Migration: items.type is immutable (BR1, CODE r1 F1)", () => {
  async function insertedFg() {
    const f = await fixtures();
    await insertItem(f, { sku: "FG-IMM", type: "FG", size: true, gender: "UNISEX" });
    return f;
  }

  test("a raw UPDATE of an FG row to RM with matching field changes is refused", async () => {
    await insertedFg();
    const message = await refused(() =>
      client.query(`UPDATE "items" SET "type" = 'RM', "size_id" = NULL, "gender" = NULL, "min_stock" = NULL, "is_others" = false WHERE "sku" = 'FG-IMM'`));
    expect(message).toContain("items_type_immutable");
    const row = await client.query(`SELECT "type" FROM "items" WHERE "sku" = 'FG-IMM'`);
    expect(row.rows[0]!.type).toBe("FG");
  });

  test("an UPDATE that keeps the type passes", async () => {
    await insertedFg();
    const message = await refused(() =>
      client.query(`UPDATE "items" SET "type" = 'FG', "name" = 'Renamed' WHERE "sku" = 'FG-IMM'`));
    expect(message).toBe("");
    const row = await client.query(`SELECT "name" FROM "items" WHERE "sku" = 'FG-IMM'`);
    expect(row.rows[0]!.name).toBe("Renamed");
  });

  test("an UPDATE that does not touch type passes", async () => {
    await insertedFg();
    const message = await refused(() => client.query(`UPDATE "items" SET "name" = 'Other' WHERE "sku" = 'FG-IMM'`));
    expect(message).toBe("");
  });
});

describe("Migration: item module, CHECK items_type_fields_check (BR6)", () => {
  test("accepts a complete FG and a complete RM", async () => {
    const f = await fixtures();
    await insertItem(f, { sku: "FG-OK", type: "FG", size: true, gender: "UNISEX" });
    await insertItem(f, { sku: "RM-OK", type: "RM", isOthers: false, minStock: 5 });
    const rows = await client.query(`SELECT 1 FROM "items" WHERE sku IN ('FG-OK','RM-OK')`);
    expect(rows.rowCount).toBe(2);
  });

  test("AC2: an RM row with a size is refused", async () => {
    const f = await fixtures();
    const message = await refused(() => insertItem(f, { sku: "RM-SIZE", type: "RM", size: true, isOthers: false }));
    expect(message).toContain("items_type_fields_check");
  });

  test("an RM row with a gender is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertItem(f, { sku: "RM-G", type: "RM", gender: "MEN", isOthers: false }))).toContain("items_type_fields_check");
  });

  test("an FG row without size or gender, or with an RM field, is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertItem(f, { sku: "FG-NS", type: "FG", gender: "MEN" }))).toContain("items_type_fields_check");
    expect(await refused(() => insertItem(f, { sku: "FG-NG", type: "FG", size: true }))).toContain("items_type_fields_check");
    expect(await refused(() => insertItem(f, { sku: "FG-MS", type: "FG", size: true, gender: "MEN", minStock: 1 }))).toContain("items_type_fields_check");
  });

  test("AC2a: an FG row with Others on is accepted; a row without Others stores false; null is refused", async () => {
    const f = await fixtures();
    await insertItem(f, { sku: "FG-ON", type: "FG", size: true, gender: "MEN", isOthers: true });
    await insertItem(f, { sku: "FG-DEF", type: "FG", size: true, gender: "MEN" });
    await insertItem(f, { sku: "RM-DEF", type: "RM" });
    const rows = await client.query<{ sku: string; is_others: boolean }>(
      `SELECT sku, is_others FROM "items" WHERE sku IN ('FG-ON','FG-DEF','RM-DEF') ORDER BY sku`);
    expect(rows.rows).toEqual([
      { sku: "FG-DEF", is_others: false }, { sku: "FG-ON", is_others: true }, { sku: "RM-DEF", is_others: false },
    ]);
    const message = await refused(() => insertItem(f, { sku: "RM-NULL", type: "RM", isOthers: null }));
    expect(message).toContain("is_others");
  });

  test("a negative min stock is refused", async () => {
    const f = await fixtures();
    const message = await refused(() => insertItem(f, { sku: "RM-NEG", type: "RM", isOthers: false, minStock: -1 }));
    expect(message).toContain("items_min_stock_check");
  });
});

describe("Migration: item module, SKU unique (BR2)", () => {
  test("AC4: a duplicate SKU is refused for the other type, also when the first item is in Trash", async () => {
    const f = await fixtures();
    await insertItem(f, { sku: "A10M-GOR", type: "RM", isOthers: false, deleted: true });
    const message = await refused(() => insertItem(f, { sku: "A10M-GOR", type: "FG", size: true, gender: "UNISEX" }));
    expect(message).toContain("items_sku_key");
  });

  test("the archive keeps no unique on SKU", async () => {
    const f = await fixtures();
    for (const id of ["a1", "a2"]) {
      await client.query(
        `INSERT INTO "items_archive" ("id","sku","type","name","category_id","unit_id","status","is_others","version","created_at","updated_at")
         VALUES ($1,'DUP','RM','N',$2,$3,'ACTIVE',false,1,now(),now())`, [id, f.category, f.unit]);
    }
    const rows = await client.query(`SELECT 1 FROM "items_archive" WHERE sku = 'DUP'`);
    expect(rows.rowCount).toBe(2);
  });
});

describe("Migration: item module, role grant (BR15)", () => {
  test("AC17: a role with inventory:fg:read and inventory:rm:write gets exactly item:fg:read and item:rm:write", async () => {
    const division = await client.query<{ id: string }>(
      `INSERT INTO "divisions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'Im Div','im-div',now()) RETURNING id`);
    // One position per role: (division_id, position_id) is unique.
    const insertRole = async (slug: string, permissions: string[]) => {
      const position = await client.query<{ id: string }>(
        `INSERT INTO "positions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`, [slug]);
      await client.query(
        `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at") VALUES (gen_random_uuid()::text,$1,$2,$3,$4,now())`,
        [slug, division.rows[0]!.id, position.rows[0]!.id, permissions]);
    };
    await insertRole("im-staff-gudang", ["inventory:fg:read", "inventory:rm:write"]);
    await insertRole("im-unrelated", ["inventory:fg-stock:read"]);
    await insertRole("im-already", ["inventory:fg:read", "item:fg:read"]);

    const sql = await Bun.file(MIGRATION_PATH).text();
    const grant = sql.slice(sql.indexOf(GRANT_MARKER));
    expect(grant.length).toBeGreaterThan(0);
    await client.query(grant);
    await client.query(grant); // idempotent

    const rows = await client.query<{ slug: string; permissions: string[] }>(
      `SELECT slug, permissions FROM "roles" WHERE slug LIKE 'im-%' ORDER BY slug`);
    expect(rows.rows).toEqual([
      { slug: "im-already", permissions: ["inventory:fg:read", "item:fg:read"] },
      { slug: "im-staff-gudang", permissions: ["inventory:fg:read", "inventory:rm:write", "item:fg:read", "item:rm:write"] },
      { slug: "im-unrelated", permissions: ["inventory:fg-stock:read"] },
    ]);
  });
});
