import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-live.migration.test.ts
// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database.
// The test rebuilds the month shape of the S7a migration inside the transaction, inserts the data,
// runs the live-balance migration SQL (README BR8, data.md → Data rules 4), and asserts the result.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261201110538_item_stock_live/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock-live migration test needs a _test database");
  await client.connect();
});
afterAll(async () => { await client.end(); });
beforeEach(async () => { await client.query("BEGIN"); });
afterEach(async () => { await client.query("ROLLBACK"); });

const GROUP_1 = "11111111-1111-4111-8111-111111111111";
const GROUP_2 = "22222222-2222-4222-8222-222222222222";

// Puts the two tables back in the shape before the live-balance migration. It runs only when the
// migration is already applied, so the test passes on a database before and after the deploy.
async function rebuildMonthShape(): Promise<void> {
  const column = await client.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'item_stock_balances' AND column_name = 'period_month'`);
  if (column.rowCount === 1) return;
  await client.query(`
    DROP INDEX "item_stock_balances_item_id_warehouse_id_stock_condition_key";
    DROP INDEX "item_stock_balances_warehouse_id_idx";
    DROP INDEX "item_stock_movements_item_id_warehouse_id_stock_condition_c_idx";
    ALTER TABLE "item_stock_balances" ADD COLUMN "period_month" DATE NOT NULL DEFAULT '2026-11-01';
    ALTER TABLE "item_stock_balances" ALTER COLUMN "period_month" DROP DEFAULT;
    ALTER TABLE "item_stock_movements" ADD COLUMN "period_month" DATE NOT NULL DEFAULT '2026-11-01';
    ALTER TABLE "item_stock_movements" ALTER COLUMN "period_month" DROP DEFAULT;
    ALTER TABLE "item_stock_movements" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;
    CREATE UNIQUE INDEX "item_stock_balances_item_id_warehouse_id_stock_condition_pe_key"
      ON "item_stock_balances"("item_id", "warehouse_id", "stock_condition", "period_month");
    CREATE INDEX "item_stock_balances_period_month_item_id_idx" ON "item_stock_balances"("period_month", "item_id");
    CREATE INDEX "item_stock_balances_warehouse_id_period_month_idx" ON "item_stock_balances"("warehouse_id", "period_month");
  `);
}

async function fixtures() {
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ('isl-unit','Isl Unit') RETURNING id`);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987655) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('isl-cat','Isl Cat') RETURNING id`);
  const item = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,'FO-AAA','FG','Fo Aaa',$1,$2,$3,'UNISEX'::"GENDER",now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id]);
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,'grm-prd','Grm Prd',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`);
  return { item: item.rows[0]!.id, warehouse: warehouse.rows[0]!.id };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

function insertBalance(f: Fixtures, month: string, qty: number) {
  return client.query(
    `INSERT INTO "item_stock_balances" ("item_id","item_type","warehouse_id","stock_condition","period_month","qty","updated_at")
     VALUES ($1,'FG',$2,'GOOD',$3::date,$4,now())`,
    [f.item, f.warehouse, month, qty]);
}

function insertMovement(f: Fixtures, v: { type: "IN" | "OUT"; qty: number; before: number; after: number; month: string; group: string }) {
  return client.query(
    `INSERT INTO "item_stock_movements"
       ("item_id","item_type","warehouse_id","stock_condition","period_month","movement_type","qty","qty_before","qty_after","reason","actor","posting_group_id")
     VALUES ($1,'FG',$2,'GOOD',$3::date,$4::"MovementType",$5,$6,$7,'Adjust','isl@test.local',$8::uuid)`,
    [f.item, f.warehouse, v.month, v.type, v.qty, v.before, v.after, v.group]);
}

async function runMigration(): Promise<void> {
  await client.query(await Bun.file(MIGRATION_PATH).text());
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

describe("Migration: item stock live balance (README BR1, BR8)", () => {
  test("AC12: the latest month row stays, the older row goes, and every movement stays", async () => {
    await rebuildMonthShape();
    const f = await fixtures();
    await insertBalance(f, "2026-10-01", 10);
    await insertBalance(f, "2026-11-01", 6);
    await insertMovement(f, { type: "IN", qty: 10, before: 0, after: 10, month: "2026-10-01", group: GROUP_1 });
    await insertMovement(f, { type: "OUT", qty: 4, before: 10, after: 6, month: "2026-11-01", group: GROUP_2 });

    await runMigration();

    const balances = await client.query<{ qty: string }>(`SELECT qty FROM "item_stock_balances" WHERE item_id = $1`, [f.item]);
    expect(balances.rows.map((r) => Number(r.qty))).toEqual([6]);
    const movements = await client.query<{ movement_type: string; qty: string }>(
      `SELECT movement_type, qty FROM "item_stock_movements" WHERE item_id = $1 ORDER BY id`, [f.item]);
    expect(movements.rows.map((r) => [r.movement_type, Number(r.qty)])).toEqual([["IN", 10], ["OUT", 4]]);

    const columns = await client.query(
      `SELECT 1 FROM information_schema.columns WHERE column_name = 'period_month' AND table_name IN ('item_stock_balances','item_stock_movements')`);
    expect(columns.rowCount).toBe(0);
    const unique = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'item_stock_balances_item_id_warehouse_id_stock_condition_key'`);
    expect(unique.rows[0]?.indexdef).toContain("(item_id, warehouse_id, stock_condition)");
  });

  test("a movement of a key with no balance row and a sum of 0 passes", async () => {
    await rebuildMonthShape();
    const f = await fixtures();
    await insertMovement(f, { type: "IN", qty: 3, before: 0, after: 3, month: "2026-11-01", group: GROUP_1 });
    await insertMovement(f, { type: "OUT", qty: 3, before: 3, after: 0, month: "2026-11-01", group: GROUP_2 });

    expect(await refused(runMigration)).toBe("");
  });

  test("AC13: a latest month row that differs from the movements stops the migration and changes nothing", async () => {
    await rebuildMonthShape();
    const f = await fixtures();
    await insertBalance(f, "2026-10-01", 8);
    await insertBalance(f, "2026-11-01", 6);
    await insertMovement(f, { type: "IN", qty: 10, before: 0, after: 10, month: "2026-10-01", group: GROUP_1 });
    await insertMovement(f, { type: "OUT", qty: 3, before: 10, after: 7, month: "2026-11-01", group: GROUP_2 });

    const message = await refused(runMigration);

    expect(message).toContain(f.item);
    expect(message).toContain(f.warehouse);
    expect(message).toContain("GOOD");
    expect(message).toContain("6");
    expect(message).toContain("7");
    // The statement ran in a savepoint, so the rows are as inserted.
    const balances = await client.query<{ qty: string }>(`SELECT qty FROM "item_stock_balances" WHERE item_id = $1 ORDER BY period_month`, [f.item]);
    expect(balances.rows.map((r) => Number(r.qty))).toEqual([8, 6]);
    expect((await client.query(`SELECT 1 FROM "item_stock_movements" WHERE item_id = $1`, [f.item])).rowCount).toBe(2);
  });

  test("a movement of a key with no balance row and a sum above 0 stops the migration", async () => {
    await rebuildMonthShape();
    const f = await fixtures();
    await insertMovement(f, { type: "IN", qty: 5, before: 0, after: 5, month: "2026-11-01", group: GROUP_1 });

    const message = await refused(runMigration);

    expect(message).toContain(f.item);
  });

  test("the SQL checks first, deletes second, and holds only the statements of data.md (L014)", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql.indexOf("RAISE EXCEPTION")).toBeGreaterThan(-1);
    expect(sql.indexOf("RAISE EXCEPTION")).toBeLessThan(sql.indexOf("DELETE FROM"));
    expect(sql.indexOf("DELETE FROM")).toBeLessThan(sql.indexOf("DROP INDEX"));
    for (const unrelated of ["prqc_reject_replace_one_per_followup", "prqc_reject_replace_reversal_one_per_followup", "stock_opnames_one_active_per_warehouse"]) {
      expect(sql).not.toContain(unrelated);
    }
    for (const old of ["fg_stocks", "rm_stocks", "stock_movements", "finish_goods", "raw_materials"]) {
      expect(sql).not.toContain(`"${old}"`);
    }
  });
});
