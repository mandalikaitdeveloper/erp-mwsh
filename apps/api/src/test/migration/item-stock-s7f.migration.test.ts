import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-s7f.migration.test.ts
// Covers 20261205170727_item_stock_s7f_outlet_columns (item-stock data.md → S7f; ADR 0028).
// Runs on the real migrated tables inside one transaction that rolls back (L021). The target must be a `_test` database.
// Phase one (T4) is additive: the Warehouse columns stay NOT NULL and no CHECK exists yet. The T6 migration adds both.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261205170727_item_stock_s7f_outlet_columns/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock S7f migration test needs a _test database");
  await client.connect();
});
afterAll(async () => {
  await client.end();
});
beforeEach(async () => {
  await client.query("BEGIN");
});
afterEach(async () => {
  await client.query("ROLLBACK");
});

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

const OUTLET_COLUMNS: Array<[string, string]> = [
  ["item_stock_balances", "outlet_id"],
  ["item_stock_movements", "outlet_id"],
  ["item_stock_condition_documents", "outlet_id"],
  ["stock_transfers", "source_outlet_id"],
  ["stock_transfers", "destination_outlet_id"],
];

const OUTLET_FOREIGN_KEYS = [
  "item_stock_balances_outlet_id_fkey",
  "item_stock_condition_documents_outlet_id_fkey",
  "item_stock_movements_outlet_id_fkey",
  "stock_transfers_destination_outlet_id_fkey",
  "stock_transfers_source_outlet_id_fkey",
];

const PARTIAL_INDEXES = ["prqc_reject_replace_one_per_followup", "prqc_reject_replace_reversal_one_per_followup", "stock_opnames_one_active_per_warehouse"];

describe("item stock S7f outlet columns", () => {
  test("the five outlet columns exist and are nullable", async () => {
    const { rows } = await client.query<{ table_name: string; column_name: string; is_nullable: string; data_type: string }>(
      `SELECT table_name, column_name, is_nullable, data_type FROM information_schema.columns
       WHERE table_schema = current_schema() AND (table_name, column_name) IN (${OUTLET_COLUMNS.map((_, index) => `($${index * 2 + 1}, $${index * 2 + 2})`).join(",")})
       ORDER BY table_name, column_name`,
      OUTLET_COLUMNS.flat(),
    );
    expect(rows.map((row) => `${row.table_name}.${row.column_name}`)).toEqual(
      [...OUTLET_COLUMNS].map(([table, column]) => `${table}.${column}`).sort(),
    );
    for (const row of rows) {
      expect(row.is_nullable).toBe("YES");
      expect(row.data_type).toBe("text");
    }
  });

  test("the Warehouse columns stay NOT NULL in this additive lock (L212)", async () => {
    const { rows } = await client.query<{ table_name: string; column_name: string; is_nullable: string }>(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND (table_name, column_name) IN (('item_stock_balances','warehouse_id'),('item_stock_movements','warehouse_id'),('item_stock_condition_documents','warehouse_id'),('stock_transfers','source_warehouse_id'),('stock_transfers','destination_warehouse_id'))`,
    );
    expect(rows).toHaveLength(5);
    for (const row of rows) expect(row.is_nullable).toBe("NO");
  });

  test("the five outlet foreign keys use ON DELETE RESTRICT and ON UPDATE RESTRICT", async () => {
    const { rows } = await client.query<{ conname: string; confdeltype: string; confupdtype: string; target: string }>(
      `SELECT conname, confdeltype, confupdtype, confrelid::regclass::text AS target FROM pg_constraint
       WHERE contype = 'f' AND conname = ANY($1::text[]) ORDER BY conname`,
      [OUTLET_FOREIGN_KEYS],
    );
    expect(rows).toEqual(OUTLET_FOREIGN_KEYS.map((conname) => ({ conname, confdeltype: "r", confupdtype: "r", target: "outlets" })));
  });

  test("the outlet unique keys exist next to the Warehouse unique keys", async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = current_schema() AND tablename IN ('item_stock_balances','item_stock_movements') AND indexdef LIKE 'CREATE UNIQUE INDEX%' ORDER BY indexname`,
    );
    const defs = rows.map((row) => row.indexdef);
    expect(defs.some((def) => def.includes("ON public.item_stock_balances") && def.includes("(item_id, outlet_id, stock_condition)"))).toBe(true);
    expect(defs.some((def) => def.includes("ON public.item_stock_balances") && def.includes("(item_id, warehouse_id, stock_condition)"))).toBe(true);
    expect(defs.some((def) => def.includes("ON public.item_stock_movements") && def.includes("(posting_group_id, item_id, outlet_id, stock_condition)"))).toBe(true);
    expect(defs.some((def) => def.includes("ON public.item_stock_movements") && def.includes("(posting_group_id, item_id, warehouse_id, stock_condition)"))).toBe(true);
  });

  test("the outlet indexes exist", async () => {
    const { rows } = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()
       AND indexname IN ('item_stock_condition_documents_outlet_id_created_at_idx','item_stock_movements_item_id_outlet_id_stock_condition_crea_idx','item_stock_movements_outlet_id_created_at_idx','stock_transfers_source_outlet_id_created_at_idx','stock_transfers_destination_outlet_id_created_at_idx')
       ORDER BY indexname`,
    );
    expect(rows.map((row) => row.indexname)).toEqual([
      "item_stock_condition_documents_outlet_id_created_at_idx",
      "item_stock_movements_item_id_outlet_id_stock_condition_crea_idx",
      "item_stock_movements_outlet_id_created_at_idx",
      "stock_transfers_destination_outlet_id_created_at_idx",
      "stock_transfers_source_outlet_id_created_at_idx",
    ]);
  });

  test("a second balance row of one outlet, item, and condition is refused by the outlet unique key", async () => {
    const suffix = randomUUID().slice(0, 8);
    const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7f-unit-${suffix}`]);
    const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987655) RETURNING id`);
    const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7f-cat-${suffix}`]);
    const fg = await client.query<{ id: string }>(
      `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
       VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
      [`S7F-FG-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
    );
    const warehouses: string[] = [];
    for (const index of [1, 2]) {
      const warehouse = await client.query<{ id: string }>(
        `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
         VALUES (gen_random_uuid()::text,$1,'S7f Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
        [`s7f-wh-${index}-${suffix}`],
      );
      warehouses.push(warehouse.rows[0]!.id);
    }
    const outlet = await client.query<{ id: string }>(
      `INSERT INTO "outlets" ("id","slug","code","name","updated_at") VALUES (gen_random_uuid()::text,$1,$2,'S7f Outlet',now()) RETURNING id`,
      [`s7f-outlet-${suffix}`, `S7F-${suffix}`],
    );
    // The Warehouse column is still NOT NULL here, so the two rows use two Warehouses and share the outlet.
    // T6 adds the one-location CHECK and rewrites this insert.
    const insert = (warehouseId: string) =>
      client.query(
        `INSERT INTO "item_stock_balances" ("item_id","item_type","warehouse_id","outlet_id","stock_condition","qty","updated_at")
         VALUES ($1,'FG',$2,$3,'GOOD',1,now())`,
        [fg.rows[0]!.id, warehouseId, outlet.rows[0]!.id],
      );
    expect(await refused(() => insert(warehouses[0]!))).toBe("");
    expect(await refused(() => insert(warehouses[1]!))).toContain("item_stock_balances_item_id_outlet_id_stock_condition_key");
  });

  test("a role with outlet:stock:read gains outlet:item-stock:read and the grant is idempotent", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    const grant = sql.slice(sql.indexOf('UPDATE "roles"'));
    expect(grant).toContain("outlet:item-stock:read");
    expect(grant).not.toContain("outlet:item-stock:write");

    const suffix = randomUUID().slice(0, 8);
    const division = await client.query<{ id: string }>(`INSERT INTO "divisions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'S7f',$1,now()) RETURNING id`, [`s7f-div-${suffix}`]);
    const makePosition = async (name: string) =>
      (await client.query<{ id: string }>(`INSERT INTO "positions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'S7f',$1,now()) RETURNING id`, [`s7f-pos-${name}-${suffix}`])).rows[0]!.id;
    const makeRole = async (name: string, permissions: string[]) =>
      (
        await client.query<{ id: string }>(
          `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at") VALUES (gen_random_uuid()::text,$1,$2,$3,$4::text[],now()) RETURNING id`,
          [`s7f-role-${name}-${suffix}`, division.rows[0]!.id, await makePosition(name), permissions],
        )
      ).rows[0]!.id;
    const reader = await makeRole("reader", ["outlet:stock:read", "supplier:read"]);
    const already = await makeRole("already", ["outlet:stock:read", "outlet:item-stock:read"]);
    const none = await makeRole("none", ["supplier:read"]);

    const permissionsOf = async (id: string) => (await client.query<{ permissions: string[] }>(`SELECT permissions FROM "roles" WHERE id = $1`, [id])).rows[0]!.permissions;
    // The migration ran before these roles existed, so the same statement runs again here: that is the grant and the idempotence check in one.
    await client.query(grant);
    await client.query(grant);
    expect(await permissionsOf(reader)).toEqual(["outlet:stock:read", "supplier:read", "outlet:item-stock:read"]);
    expect(await permissionsOf(already)).toEqual(["outlet:stock:read", "outlet:item-stock:read"]);
    expect(await permissionsOf(none)).toEqual(["supplier:read"]);
  });

  test("the hand-written partial indexes of earlier migrations still exist (L261)", async () => {
    const { rows } = await client.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname = ANY($1::text[]) ORDER BY indexname`, [PARTIAL_INDEXES]);
    expect(rows.map((row) => row.indexname)).toEqual(PARTIAL_INDEXES);
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql).not.toMatch(/DROP\s+(INDEX|CONSTRAINT)/i);
  });
});
