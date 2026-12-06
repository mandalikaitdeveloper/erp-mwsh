import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock.migration.test.ts
// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261130215634_item_stock_s7a/migration.sql", import.meta.url);
const GRANT_MARKER = "-- Hand-written SQL: a role that holds an old inventory stock key";
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock migration test needs a _test database");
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
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ('is-unit','Is Unit') RETURNING id`);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987654) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('is-cat','Is Cat') RETURNING id`);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,'IS-FG','FG','Fg',$1,$2,$3,'UNISEX'::"GENDER",now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id]);
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,'IS-RM','RM','Rm',$1,$2,true,now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id]);
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,'is-wh','Is Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`);
  return { fg: fg.rows[0]!.id, rm: rm.rows[0]!.id, warehouse: warehouse.rows[0]!.id };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

function insertBalance(f: Fixtures, v: { itemId: string; itemType: "FG" | "RM"; qty: number | string; condition?: string; warehouseId?: string }) {
  return client.query(
    `INSERT INTO "item_stock_balances" ("item_id","item_type","warehouse_id","stock_condition","qty","updated_at")
     VALUES ($1,$2::"ItemType",$3,$4::"StockCondition",$5,now())`,
    [v.itemId, v.itemType, v.warehouseId ?? f.warehouse, v.condition ?? "GOOD", v.qty]);
}

interface MovementInput {
  itemId: string;
  itemType: "FG" | "RM";
  type?: "IN" | "OUT" | "CORRECTION";
  qty: number | string;
  before: number | string;
  after: number | string;
  condition?: string;
  warehouseId?: string;
  postingGroup?: string;
  scope?: string | null;
  key?: string | null;
  hash?: string | null;
}

const GROUP_A = "11111111-1111-4111-8111-111111111111";
const GROUP_B = "22222222-2222-4222-8222-222222222222";
const KEY_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function insertMovement(f: Fixtures, v: MovementInput) {
  return client.query(
    `INSERT INTO "item_stock_movements"
       ("item_id","item_type","warehouse_id","stock_condition","movement_type","qty","qty_before","qty_after",
        "reason","actor","posting_group_id","idempotency_scope","idempotency_key","request_hash")
     VALUES ($1,$2::"ItemType",$3,$4::"StockCondition",$5::"MovementType",$6,$7,$8,'Adjust','is@test.local',$9::uuid,$10,$11::uuid,$12)`,
    [v.itemId, v.itemType, v.warehouseId ?? f.warehouse, v.condition ?? "GOOD", v.type ?? "IN", v.qty, v.before, v.after,
      v.postingGroup ?? GROUP_A, v.scope ?? null, v.key ?? null, v.hash ?? null]);
}

describe("Migration: item stock balance, CHECK constraints (Data rules 1, 2)", () => {
  test("accepts a whole FG quantity, a zero, and a decimal RM quantity", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 12 }))).toBe("");
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 0, condition: "REJECT" }))).toBe("");
    expect(await refused(() => insertBalance(f, { itemId: f.rm, itemType: "RM", qty: "2.50" }))).toBe("");
  });

  test("a negative quantity is refused for FG and RM (BR5)", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: -1 }))).toContain("item_stock_balances_qty_check");
    expect(await refused(() => insertBalance(f, { itemId: f.rm, itemType: "RM", qty: "-0.01" }))).toContain("item_stock_balances_qty_check");
  });

  test("an FG quantity with a fraction is refused (BR3)", async () => {
    const f = await fixtures();
    const message = await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: "2.50" }));
    expect(message).toContain("item_stock_balances_fg_whole_qty_check");
    expect((await client.query(`SELECT 1 FROM "item_stock_balances"`)).rowCount).toBe(0);
  });
});

describe("Migration: item stock movement, CHECK constraints (Data rules 2, 5, 6)", () => {
  test("accepts an IN, an OUT, an FG whole quantity, and an RM decimal quantity", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { itemId: f.fg, itemType: "FG", type: "IN", qty: 5, before: 10, after: 15 }))).toBe("");
    expect(await refused(() => insertMovement(f, { itemId: f.fg, itemType: "FG", type: "OUT", qty: 5, before: 15, after: 10, postingGroup: GROUP_B }))).toBe("");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", type: "IN", qty: "0.25", before: "1.50", after: "1.75" }))).toBe("");
  });

  test("a quantity of 0 or below is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 0, before: 5, after: 5 }))).toContain("item_stock_movements_qty_check");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", qty: -1, before: 5, after: 4 }))).toContain("item_stock_movements_qty_check");
  });

  test("an FG quantity, before, or after with a fraction is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { itemId: f.fg, itemType: "FG", qty: "1.5", before: 0, after: "1.5" }))).toContain("item_stock_movements_fg_whole_qty_check");
    expect(await refused(() => insertMovement(f, { itemId: f.fg, itemType: "FG", qty: 1, before: "0.5", after: "1.5" }))).toContain("item_stock_movements_fg_whole_qty_check");
  });

  test("the arithmetic must match the movement type (BR4)", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", type: "IN", qty: 5, before: 10, after: 14 }))).toContain("item_stock_movements_arithmetic_check");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", type: "OUT", qty: 5, before: 10, after: 15 }))).toContain("item_stock_movements_arithmetic_check");
  });

  test("CORRECTION fails the arithmetic CHECK", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", type: "CORRECTION", qty: 5, before: 10, after: 15 }))).toContain("item_stock_movements_arithmetic_check");
  });

  test("a negative before or after is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", type: "OUT", qty: 5, before: 3, after: -2 }))).toContain("item_stock_movements_after_check");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", type: "IN", qty: 5, before: -3, after: 2 }))).toContain("item_stock_movements_after_check");
  });

  test("the idempotency scope, key, and hash are set together or not at all (BR9)", async () => {
    const f = await fixtures();
    const base = { itemId: f.rm, itemType: "RM" as const, qty: 1, before: 0, after: 1 };
    expect(await refused(() => insertMovement(f, { ...base, scope: "ITEM_STOCK_ADJUST:1", key: KEY_A, hash: "h".repeat(64) }))).toBe("");
    expect(await refused(() => insertMovement(f, { ...base, postingGroup: GROUP_B, scope: "ITEM_STOCK_ADJUST:1" }))).toContain("item_stock_movements_idempotency_check");
    expect(await refused(() => insertMovement(f, { ...base, postingGroup: GROUP_B, key: KEY_A }))).toContain("item_stock_movements_idempotency_check");
    expect(await refused(() => insertMovement(f, { ...base, postingGroup: GROUP_B, hash: "h".repeat(64) }))).toContain("item_stock_movements_idempotency_check");
    expect(await refused(() => insertMovement(f, { ...base, postingGroup: GROUP_B, scope: "S", key: KEY_A }))).toContain("item_stock_movements_idempotency_check");
  });
});

describe("Migration: item stock, foreign keys (BR3, BR19, BR27)", () => {
  test("the composite FK refuses an RM item id with item_type FG, and the reverse, on both tables", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.rm, itemType: "FG", qty: 1 }))).toContain("item_stock_balances_item_id_item_type_fkey");
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "RM", qty: 1 }))).toContain("item_stock_balances_item_id_item_type_fkey");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "FG", qty: 1, before: 0, after: 1 }))).toContain("item_stock_movements_item_id_item_type_fkey");
    expect(await refused(() => insertMovement(f, { itemId: f.fg, itemType: "RM", qty: 1, before: 0, after: 1 }))).toContain("item_stock_movements_item_id_item_type_fkey");
    expect((await client.query(`SELECT 1 FROM "item_stock_balances"`)).rowCount).toBe(0);
    expect((await client.query(`SELECT 1 FROM "item_stock_movements"`)).rowCount).toBe(0);
  });

  test("the FKs refuse an item id and a Warehouse id that do not exist", async () => {
    const f = await fixtures();
    const missing = "00000000-0000-4000-8000-000000000000";
    expect(await refused(() => insertBalance(f, { itemId: missing, itemType: "FG", qty: 1 }))).toContain("item_stock_balances_item_id_item_type_fkey");
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 1, warehouseId: missing }))).toContain("item_stock_balances_warehouse_id_fkey");
    expect(await refused(() => insertMovement(f, { itemId: missing, itemType: "FG", qty: 1, before: 0, after: 1 }))).toContain("item_stock_movements_item_id_item_type_fkey");
    expect(await refused(() => insertMovement(f, { itemId: f.fg, itemType: "FG", qty: 1, before: 0, after: 1, warehouseId: missing }))).toContain("item_stock_movements_warehouse_id_fkey");
  });

  test("AC21 FK part: Restrict refuses the delete of an item that has a balance or a movement", async () => {
    const f = await fixtures();
    await insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 3 });
    await insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 1, before: 0, after: 1 });

    const fgMessage = await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.fg]));
    const rmMessage = await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.rm]));

    expect(fgMessage).toContain("item_stock_balances_item_id_item_type_fkey");
    expect(rmMessage).toContain("item_stock_movements_item_id_item_type_fkey");
    expect((await client.query(`SELECT 1 FROM "items" WHERE "id" = ANY($1)`, [[f.fg, f.rm]])).rowCount).toBe(2);
  });

  test("AC81 FK part: Restrict refuses the delete of a Warehouse that has a balance or a movement", async () => {
    const f = await fixtures();
    await insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 3 });
    expect(await refused(() => client.query(`DELETE FROM "warehouses" WHERE "id" = $1`, [f.warehouse]))).toContain("item_stock_balances_warehouse_id_fkey");

    await client.query(`DELETE FROM "item_stock_balances"`);
    await insertMovement(f, { itemId: f.fg, itemType: "FG", qty: 1, before: 0, after: 1 });
    expect(await refused(() => client.query(`DELETE FROM "warehouses" WHERE "id" = $1`, [f.warehouse]))).toContain("item_stock_movements_warehouse_id_fkey");
    expect((await client.query(`SELECT 1 FROM "warehouses" WHERE "id" = $1`, [f.warehouse])).rowCount).toBe(1);
  });

  test("both composite FKs use ON DELETE RESTRICT and ON UPDATE RESTRICT (D13)", async () => {
    const rows = await client.query<{ conname: string; confdeltype: string; confupdtype: string }>(
      `SELECT conname, confdeltype, confupdtype FROM pg_constraint
       WHERE conname IN ('item_stock_balances_item_id_item_type_fkey', 'item_stock_movements_item_id_item_type_fkey')
       ORDER BY conname`);
    // 'r' = RESTRICT
    expect(rows.rows).toEqual([
      { conname: "item_stock_balances_item_id_item_type_fkey", confdeltype: "r", confupdtype: "r" },
      { conname: "item_stock_movements_item_id_item_type_fkey", confdeltype: "r", confupdtype: "r" },
    ]);
  });
});

describe("Migration: item stock, unique keys (BR1, BR9, BR44)", () => {
  test("BR1: a second balance for the same item, Warehouse, and condition is refused (no month key)", async () => {
    const f = await fixtures();
    await insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 3 });

    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 4 }))).toContain("item_stock_balances_item_id_warehouse_id_stock_condition_key");
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 4, condition: "REJECT" }))).toBe("");
  });

  test("BR44: a second movement for the same posting group, item, Warehouse, and condition is refused", async () => {
    const f = await fixtures();
    await insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 1, before: 0, after: 1 });

    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 2, before: 1, after: 3 }))).toContain("item_stock_movements_posting_group_id_item_id_warehouse_id__key");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 2, before: 1, after: 3, condition: "HOLD" }))).toBe("");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 2, before: 1, after: 3, postingGroup: GROUP_B }))).toBe("");
  });

  test("BR9: a repeated idempotency scope and key is refused; null keys repeat", async () => {
    const f = await fixtures();
    const keyed = { itemId: f.rm, itemType: "RM" as const, qty: 1, before: 0, after: 1, scope: "ITEM_STOCK_ADJUST:1", key: KEY_A, hash: "h".repeat(64) };
    await insertMovement(f, keyed);

    expect(await refused(() => insertMovement(f, { ...keyed, postingGroup: GROUP_B }))).toContain("item_stock_movements_idempotency_scope_idempotency_key_key");
    expect(await refused(() => insertMovement(f, { ...keyed, postingGroup: GROUP_B, scope: "ITEM_STOCK_ADJUST:2" }))).toBe("");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 1, before: 0, after: 1, postingGroup: "33333333-3333-4333-8333-333333333333", condition: "REJECT" }))).toBe("");
    expect(await refused(() => insertMovement(f, { itemId: f.rm, itemType: "RM", qty: 1, before: 0, after: 1, postingGroup: "44444444-4444-4444-8444-444444444444", condition: "HOLD" }))).toBe("");
  });
});

describe("Migration: item stock, the own-tables rule (BR21, AC59)", () => {
  test("AC59: both new tables are empty and the migration touches no old stock table", async () => {
    expect((await client.query(`SELECT 1 FROM "item_stock_balances"`)).rowCount).toBe(0);
    expect((await client.query(`SELECT 1 FROM "item_stock_movements"`)).rowCount).toBe(0);

    const sql = await Bun.file(MIGRATION_PATH).text();
    for (const old of ["fg_stocks", "rm_stocks", "stock_movements", "stock_condition_documents", "stock_document_attachments", "finish_goods", "raw_materials"]) {
      expect(sql).not.toContain(`"${old}"`);
    }
    expect(sql).not.toMatch(/\bDROP\b/i);
  });

  // S7b: the movement points to its own document table (item_stock_condition_documents), never to an old stock table.
  // S7c1: the movement also points to the transfer header (stock_transfers). That is a document table, not an old stock table.
  // S7c2: the movement also points to the opname header (stock_opnames), the same kind of document table.
  // S7f: the balance and the movement also point to the outlet (outlets) as the second location kind (ADR 0028).
  // S7g: the movement also points to the sales import header (item_stock_sales_imports), the same kind of document table.
  test("BR21: the new tables have foreign keys to items, warehouses, outlets, and the own document tables only", async () => {
    const rows = await client.query<{ referenced: string }>(
      `SELECT DISTINCT confrelid::regclass::text AS referenced
       FROM pg_constraint
       WHERE contype = 'f' AND conrelid IN ('item_stock_balances'::regclass, 'item_stock_movements'::regclass)
       ORDER BY 1`);
    // Sort in JavaScript (code unit order): the SQL order depends on the database locale. glibc en_US ignores "_", so
    // "items" sorts before "item_stock_condition_documents" in CI, and macOS sorts it after.
    expect(rows.rows.map((r) => r.referenced).sort()).toEqual([
      "item_stock_condition_documents",
      "item_stock_disposals",
      "item_stock_outlet_returns",
      "item_stock_sales_imports",
      "items",
      "outlets",
      "stock_opnames",
      "stock_transfers",
      "warehouses",
    ]);
  });
});

describe("Migration: item stock, role grant (A3)", () => {
  const PAIRS: Array<[string, string]> = [
    ["inventory:fg-stock:read", "warehouse:item-stock:fg:read"],
    ["inventory:fg-stock:write", "warehouse:item-stock:fg:write"],
    ["inventory:fg-stock:reject", "warehouse:item-stock:fg:reject"],
    ["inventory:fg-stock:reverse-reject", "warehouse:item-stock:fg:reverse-reject"],
    ["inventory:rm-stock:read", "warehouse:item-stock:rm:read"],
    ["inventory:rm-stock:write", "warehouse:item-stock:rm:write"],
  ];

  test("each of the six old keys maps to its own new key, and a second run adds nothing", async () => {
    const division = await client.query<{ id: string }>(
      `INSERT INTO "divisions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'Is Div','is-div',now()) RETURNING id`);
    // One position per role: (division_id, position_id) is unique.
    const insertRole = async (slug: string, permissions: string[]) => {
      const position = await client.query<{ id: string }>(
        `INSERT INTO "positions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`, [slug]);
      await client.query(
        `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at") VALUES (gen_random_uuid()::text,$1,$2,$3,$4,now())`,
        [slug, division.rows[0]!.id, position.rows[0]!.id, permissions]);
    };
    await insertRole("is-all", PAIRS.map(([old]) => old));
    for (const [old, next] of PAIRS) {
      await insertRole(`is-only-${next.replaceAll(":", "-")}`, [old]);
    }
    await insertRole("is-unrelated", ["inventory:fg:read", "warehouse:stock:read"]);
    await insertRole("is-already", ["inventory:fg-stock:read", "warehouse:item-stock:fg:read"]);

    const sql = await Bun.file(MIGRATION_PATH).text();
    const grant = sql.slice(sql.indexOf(GRANT_MARKER));
    expect(grant.length).toBeGreaterThan(0);
    await client.query(grant);
    await client.query(grant); // idempotent

    const rows = await client.query<{ slug: string; permissions: string[] }>(
      `SELECT slug, permissions FROM "roles" WHERE slug LIKE 'is-%' ORDER BY slug`);
    const bySlug = new Map(rows.rows.map((r) => [r.slug, r.permissions]));

    expect(bySlug.get("is-all")).toEqual([...PAIRS.map(([old]) => old), ...PAIRS.map(([, next]) => next)]);
    for (const [old, next] of PAIRS) {
      expect(bySlug.get(`is-only-${next.replaceAll(":", "-")}`)).toEqual([old, next]);
    }
    expect(bySlug.get("is-unrelated")).toEqual(["inventory:fg:read", "warehouse:stock:read"]);
    expect(bySlug.get("is-already")).toEqual(["inventory:fg-stock:read", "warehouse:item-stock:fg:read"]);
  });
});
