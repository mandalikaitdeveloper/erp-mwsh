import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-s7f.migration.test.ts
// Covers 20261205170727_item_stock_s7f_outlet_columns (phase A, additive) and 20261205172115_item_stock_s7f_outlet_checks
// (phase B: nullable Warehouse ends and the CHECKs). Item-stock data.md → S7f; ADR 0028.
// Runs on the real migrated tables inside one transaction that rolls back (L021). The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261205170727_item_stock_s7f_outlet_columns/migration.sql", import.meta.url);
const CHECKS_MIGRATION_PATH = new URL("../../../prisma/migrations/20261205172115_item_stock_s7f_outlet_checks/migration.sql", import.meta.url);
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

  test("the five Warehouse columns are nullable after phase B (L212)", async () => {
    const { rows } = await client.query<{ table_name: string; column_name: string; is_nullable: string }>(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND (table_name, column_name) IN (('item_stock_balances','warehouse_id'),('item_stock_movements','warehouse_id'),('item_stock_condition_documents','warehouse_id'),('stock_transfers','source_warehouse_id'),('stock_transfers','destination_warehouse_id'))`,
    );
    expect(rows).toHaveLength(5);
    for (const row of rows) expect(row.is_nullable).toBe("YES");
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
    const outlet = await client.query<{ id: string }>(
      `INSERT INTO "outlets" ("id","slug","code","name","updated_at") VALUES (gen_random_uuid()::text,$1,$2,'S7f Outlet',now()) RETURNING id`,
      [`s7f-outlet-${suffix}`, `S7F-${suffix}`],
    );
    const insert = () =>
      client.query(
        `INSERT INTO "item_stock_balances" ("item_id","item_type","outlet_id","stock_condition","qty","updated_at")
         VALUES ($1,'FG',$2,'GOOD',1,now())`,
        [fg.rows[0]!.id, outlet.rows[0]!.id],
      );
    expect(await refused(insert)).toBe("");
    expect(await refused(insert)).toContain("item_stock_balances_item_id_outlet_id_stock_condition_key");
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
    for (const path of [MIGRATION_PATH, CHECKS_MIGRATION_PATH]) {
      const sql = await Bun.file(path).text();
      expect(sql).not.toMatch(/DROP\s+(INDEX|CONSTRAINT)/i);
    }
  });
});

const NEW_CHECKS: Array<[string, string]> = [
  ["item_stock_balances", "item_stock_balances_one_location_check"],
  ["item_stock_balances", "item_stock_balances_outlet_condition_check"],
  ["item_stock_balances", "item_stock_balances_outlet_reserved_check"],
  ["item_stock_movements", "item_stock_movements_one_location_check"],
  ["item_stock_movements", "item_stock_movements_outlet_condition_check"],
  ["item_stock_condition_documents", "item_stock_cd_one_location_check"],
  ["item_stock_condition_documents", "item_stock_cd_outlet_direction_check"],
  ["stock_transfers", "stock_transfers_one_source_check"],
  ["stock_transfers", "stock_transfers_one_destination_check"],
  ["stock_transfers", "stock_transfers_one_outlet_end_check"],
  ["stock_transfers", "stock_transfers_outlet_item_check"],
];

type Fixtures = { fg: string; rm: string; warehouse: string; warehouseTwo: string; outlet: string; outletTwo: string };

// One FG item, one RM item, two Warehouses, and two outlets, all inside the open transaction.
async function fixtures(): Promise<Fixtures> {
  const suffix = randomUUID().slice(0, 8);
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7f-unit-${suffix}`]);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987654) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7f-cat-${suffix}`]);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [`S7F-FG-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
  );
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","updated_at")
     VALUES (gen_random_uuid()::text,$1,'RM','Rm',$2,$3,now()) RETURNING id`,
    [`S7F-RM-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id],
  );
  const warehouse = async (index: number) =>
    (
      await client.query<{ id: string }>(
        `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
         VALUES (gen_random_uuid()::text,$1,'S7f Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
        [`s7f-wh-${index}-${suffix}`],
      )
    ).rows[0]!.id;
  const outlet = async (index: number) =>
    (
      await client.query<{ id: string }>(
        `INSERT INTO "outlets" ("id","slug","code","name","updated_at") VALUES (gen_random_uuid()::text,$1,$2,'S7f Outlet',now()) RETURNING id`,
        [`s7f-outlet-${index}-${suffix}`, `S7F${index}-${suffix}`],
      )
    ).rows[0]!.id;
  return { fg: fg.rows[0]!.id, rm: rm.rows[0]!.id, warehouse: await warehouse(1), warehouseTwo: await warehouse(2), outlet: await outlet(1), outletTwo: await outlet(2) };
}

type Row = Record<string, unknown>;
function insertRow(table: string, row: Row) {
  const columns = Object.keys(row);
  return client.query(
    `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(",")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(",")})`,
    Object.values(row),
  );
}

const balance = (f: Fixtures, o: Row = {}) =>
  insertRow("item_stock_balances", { item_id: f.fg, item_type: "FG", warehouse_id: f.warehouse, stock_condition: "GOOD", qty: 5, updated_at: new Date(), ...o });
const movement = (f: Fixtures, o: Row = {}) =>
  insertRow("item_stock_movements", {
    item_id: f.fg, item_type: "FG", warehouse_id: f.warehouse, stock_condition: "GOOD", movement_type: "OUT", qty: 1, qty_before: 5, qty_after: 4,
    reason: "S7f", actor: "s7f@test.local", posting_group_id: randomUUID(), ...o,
  });
const conditionDocument = (f: Fixtures, o: Row = {}) =>
  insertRow("item_stock_condition_documents", {
    id: randomUUID(), slug: randomUUID(), document_number: `IRJ-${randomUUID().slice(0, 8)}`, version: 1, status: "POSTED", operation: "RECLASSIFY",
    item_id: f.fg, item_type: "FG", warehouse_id: f.warehouse, from_condition: "GOOD", to_condition: "REJECT", qty: 3, occurred_on: "2026-12-06",
    reason: "S7f", idempotency_scope: "ITEM_STOCK_REJECT", idempotency_key: randomUUID(), request_hash: "a".repeat(64), created_by: "s7f@test.local",
    updated_at: new Date(), ...o,
  });
const transfer = (o: Row = {}) =>
  insertRow("stock_transfers", {
    id: randomUUID(), slug: randomUUID(), document_number: randomUUID().slice(0, 12), entity_type: "FG", stock_domain: "ITEM",
    created_by_id: "u-1", created_by: "Pembuat", updated_at: new Date(), ...o,
  });

describe("item stock S7f CHECKs (phase B)", () => {
  test("each new CHECK exists on its table", async () => {
    const { rows } = await client.query<{ conrelid: string; conname: string }>(
      `SELECT conrelid::regclass::text AS conrelid, conname FROM pg_constraint WHERE contype = 'c' AND conname = ANY($1::text[]) ORDER BY conname`,
      [NEW_CHECKS.map(([, name]) => name)],
    );
    expect(rows.map((row) => [row.conrelid, row.conname]).sort()).toEqual([...NEW_CHECKS].sort());
  });

  test("an existing-style Warehouse row passes every table", async () => {
    const f = await fixtures();
    expect(await refused(() => balance(f))).toBe("");
    expect(await refused(() => movement(f))).toBe("");
    expect(await refused(() => conditionDocument(f))).toBe("");
    expect(await refused(() => transfer({ source_warehouse_id: f.warehouse, destination_warehouse_id: f.warehouseTwo, stock_domain: "LEGACY" }))).toBe("");
  });

  test("a balance names exactly one location", async () => {
    const f = await fixtures();
    expect(await refused(() => balance(f, { warehouse_id: null }))).toContain("item_stock_balances_one_location_check");
    expect(await refused(() => balance(f, { outlet_id: f.outlet }))).toContain("item_stock_balances_one_location_check");
  });

  test("an outlet balance holds FG in GOOD or RETURN; REJECT, HOLD, and RM are refused", async () => {
    const f = await fixtures();
    expect(await refused(() => balance(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "GOOD" }))).toBe("");
    expect(await refused(() => balance(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "RETURN" }))).toBe("");
    expect(await refused(() => balance(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "REJECT" }))).toContain("item_stock_balances_outlet_condition_check");
    expect(await refused(() => balance(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "HOLD" }))).toContain("item_stock_balances_outlet_condition_check");
    expect(await refused(() => balance(f, { warehouse_id: null, outlet_id: f.outletTwo, item_id: f.rm, item_type: "RM" }))).toContain("item_stock_balances_outlet_condition_check");
  });

  test("an outlet reserves only RETURN stock", async () => {
    const f = await fixtures();
    expect(await refused(() => balance(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "GOOD", reserved_qty: 1 }))).toContain("item_stock_balances_outlet_reserved_check");
    expect(await refused(() => balance(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "RETURN", reserved_qty: 1 }))).toBe("");
  });

  test("a movement names exactly one location and follows the outlet condition rule", async () => {
    const f = await fixtures();
    expect(await refused(() => movement(f, { warehouse_id: null }))).toContain("item_stock_movements_one_location_check");
    expect(await refused(() => movement(f, { outlet_id: f.outlet }))).toContain("item_stock_movements_one_location_check");
    expect(await refused(() => movement(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "GOOD" }))).toBe("");
    expect(await refused(() => movement(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "RETURN" }))).toBe("");
    expect(await refused(() => movement(f, { warehouse_id: null, outlet_id: f.outlet, stock_condition: "REJECT" }))).toContain("item_stock_movements_outlet_condition_check");
    expect(await refused(() => movement(f, { warehouse_id: null, outlet_id: f.outlet, item_id: f.rm, item_type: "RM" }))).toContain("item_stock_movements_outlet_condition_check");
  });

  test("a condition document names exactly one location", async () => {
    const f = await fixtures();
    expect(await refused(() => conditionDocument(f, { warehouse_id: null }))).toContain("item_stock_cd_one_location_check");
    expect(await refused(() => conditionDocument(f, { outlet_id: f.outlet }))).toContain("item_stock_cd_one_location_check");
  });

  test("an outlet condition document moves GOOD to RETURN, or RETURN back to GOOD, and nothing else", async () => {
    const f = await fixtures();
    const outletEnd = { warehouse_id: null, outlet_id: f.outlet };
    const reclassify = randomUUID();
    expect(await refused(() => conditionDocument(f, { ...outletEnd, id: reclassify, to_condition: "RETURN" }))).toBe("");
    expect(
      await refused(() => conditionDocument(f, { ...outletEnd, operation: "REVERSAL", from_condition: "RETURN", to_condition: "GOOD", reversal_of_id: reclassify })),
    ).toBe("");
    expect(await refused(() => conditionDocument(f, { ...outletEnd, to_condition: "REJECT" }))).toContain("item_stock_cd_outlet_direction_check");
    expect(await refused(() => conditionDocument(f, { ...outletEnd, from_condition: "RETURN", to_condition: "REJECT" }))).toContain("item_stock_cd_outlet_direction_check");
    expect(
      await refused(() => conditionDocument(f, { ...outletEnd, operation: "REVERSAL", from_condition: "REJECT", to_condition: "GOOD", reversal_of_id: reclassify })),
    ).toContain("item_stock_cd_outlet_direction_check");
  });

  test("a transfer has one source and one destination", async () => {
    const f = await fixtures();
    expect(await refused(() => transfer({ destination_warehouse_id: f.warehouse }))).toContain("stock_transfers_one_source_check");
    expect(await refused(() => transfer({ source_warehouse_id: f.warehouse, source_outlet_id: f.outlet, destination_warehouse_id: f.warehouseTwo }))).toContain("stock_transfers_one_source_check");
    expect(await refused(() => transfer({ source_warehouse_id: f.warehouse }))).toContain("stock_transfers_one_destination_check");
    expect(await refused(() => transfer({ source_warehouse_id: f.warehouse, destination_warehouse_id: f.warehouseTwo, destination_outlet_id: f.outlet }))).toContain("stock_transfers_one_destination_check");
  });

  test("a transfer has at most one outlet end", async () => {
    const f = await fixtures();
    expect(await refused(() => transfer({ source_outlet_id: f.outlet, destination_outlet_id: f.outletTwo }))).toContain("stock_transfers_one_outlet_end_check");
    expect(await refused(() => transfer({ source_warehouse_id: f.warehouse, destination_outlet_id: f.outlet }))).toBe("");
    expect(await refused(() => transfer({ source_outlet_id: f.outlet, destination_warehouse_id: f.warehouse }))).toBe("");
  });

  test("an outlet end moves ITEM FG only; a LEGACY or RM transfer with an outlet end is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => transfer({ source_warehouse_id: f.warehouse, destination_outlet_id: f.outlet, stock_domain: "LEGACY" }))).toContain("stock_transfers_outlet_item_check");
    expect(await refused(() => transfer({ source_outlet_id: f.outlet, destination_warehouse_id: f.warehouse, stock_domain: "LEGACY" }))).toContain("stock_transfers_outlet_item_check");
    expect(await refused(() => transfer({ source_warehouse_id: f.warehouse, destination_outlet_id: f.outlet, entity_type: "RM" }))).toContain("stock_transfers_outlet_item_check");
  });
});
