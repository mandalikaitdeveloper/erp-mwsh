import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database.
// Docs: docs/modules/item/purchase-csv/data.md → Data migration, Constraint trigger (BR9, AC18).
const MIGRATION = "20261129200000_item_supplier_one_preferred";
const TRIGGER = "item_suppliers_one_preferred_check";
const FUNCTION = "item_suppliers_one_preferred";
const migrationFile = new URL(`../../../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url);

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `isop-${process.pid}-${Date.now()}`;
let fixtureCount = 0;

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-supplier-one-preferred migration test needs a _test database");
  await client.connect();
});
afterAll(async () => { await client.end(); });
beforeEach(async () => { await client.query("BEGIN"); });
afterEach(async () => { await client.query("ROLLBACK"); });

type Refusal = { code?: string; message: string } | null;

// A failed statement aborts the transaction; a savepoint keeps later statements of the test valid.
async function refused(run: () => Promise<unknown>): Promise<Refusal> {
  await client.query("SAVEPOINT attempt");
  try {
    await run();
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    return error as Error & { code?: string };
  }
  await client.query("RELEASE SAVEPOINT attempt");
  return null;
}

// The trigger is deferred to commit. The test never commits, so it forces the check now.
const runDeferredCheck = () => client.query(`SET CONSTRAINTS "${TRIGGER}" IMMEDIATE`);
const restoreDeferral = () => client.query(`SET CONSTRAINTS "${TRIGGER}" DEFERRED`);

type Base = { unitId: number; categoryId: number };

async function base(): Promise<Base> {
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`${tag}-unit`]);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`${tag}-cat`]);
  return { unitId: unit.rows[0]!.id, categoryId: category.rows[0]!.id };
}

async function insertItem(fixtures: Base): Promise<string> {
  fixtureCount += 1;
  const sku = `${tag}-item-${fixtureCount}`;
  const item = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,$1,'RM',$1,$2,$3,true,now()) RETURNING id`,
    [sku, fixtures.categoryId, fixtures.unitId],
  );
  return item.rows[0]!.id;
}

async function insertSupplier(): Promise<number> {
  fixtureCount += 1;
  const slug = `${tag}-supplier-${fixtureCount}`;
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code","name","slug","currency","updated_at")
     VALUES ($1,$2::VARCHAR,$2::TEXT,'IDR'::"SupplierCurrency",CURRENT_TIMESTAMP) RETURNING "id"`,
    [`P${process.pid % 10000}${fixtureCount}`.slice(0, 15), slug],
  );
  return supplier.rows[0]!.id;
}

async function insertRow(itemId: string, preferred: boolean): Promise<number> {
  const supplierId = await insertSupplier();
  const row = await client.query<{ id: number }>(
    `INSERT INTO "item_suppliers" ("item_id","supplier_id","unit_price","currency","is_preferred","updated_at")
     VALUES ($1,$2,10,'IDR'::"SupplierCurrency",$3,CURRENT_TIMESTAMP) RETURNING id`,
    [itemId, supplierId, preferred],
  );
  return row.rows[0]!.id;
}

type Row = { id: number; is_preferred: boolean };
async function rowsOf(itemId: string): Promise<Row[]> {
  const rows = await client.query<Row>(`SELECT id, is_preferred FROM "item_suppliers" WHERE item_id = $1 ORDER BY id`, [itemId]);
  return rows.rows;
}

/** The state before this migration: no trigger and no function (the rollback restores them). */
async function restorePreMigrationState(): Promise<void> {
  await client.query(`DROP TRIGGER IF EXISTS "${TRIGGER}" ON "item_suppliers"`);
  await client.query(`DROP FUNCTION IF EXISTS "${FUNCTION}"()`);
}

describe(`${MIGRATION}: data migration (BR9, AC18)`, () => {
  test("AC18: the oldest row of an item without a preferred row becomes preferred; other items are unchanged", async () => {
    await restorePreMigrationState();
    const fixtures = await base();
    const itemA = await insertItem(fixtures);
    const itemB = await insertItem(fixtures);
    const itemC = await insertItem(fixtures);
    const a10 = await insertRow(itemA, false);
    const a11 = await insertRow(itemA, false);
    const b1 = await insertRow(itemB, false);
    const b2 = await insertRow(itemB, true);

    await client.query(await Bun.file(migrationFile).text());

    expect(await rowsOf(itemA)).toEqual([{ id: a10, is_preferred: true }, { id: a11, is_preferred: false }]);
    expect(await rowsOf(itemB)).toEqual([{ id: b1, is_preferred: false }, { id: b2, is_preferred: true }]);
    expect(await rowsOf(itemC)).toEqual([]);
  });

  test("AC18: the update touches updated_at only on the row it marks", async () => {
    await restorePreMigrationState();
    const fixtures = await base();
    const itemA = await insertItem(fixtures);
    const itemB = await insertItem(fixtures);
    const aOld = await insertRow(itemA, false);
    const bPreferred = await insertRow(itemB, true);
    await client.query(`UPDATE "item_suppliers" SET "updated_at" = '2020-01-01T00:00:00Z' WHERE id IN ($1,$2)`, [aOld, bPreferred]);

    await client.query(await Bun.file(migrationFile).text());

    const stamps = await client.query<{ id: number; changed: boolean }>(
      `SELECT id, updated_at > '2020-01-01T00:00:00Z' AS changed FROM "item_suppliers" WHERE id IN ($1,$2) ORDER BY id`, [aOld, bPreferred]);
    expect(stamps.rows).toEqual([{ id: aOld, changed: true }, { id: bPreferred, changed: false }].sort((x, y) => x.id - y.id));
  });
});

describe(`${MIGRATION}: constraint trigger (BR9, D13)`, () => {
  test("declares one deferrable, initially deferred constraint trigger on INSERT, UPDATE, and DELETE per row", async () => {
    const trigger = await client.query<{ tgdeferrable: boolean; tginitdeferred: boolean; tgtype: number; isconstraint: boolean }>(
      `SELECT t.tgdeferrable, t.tginitdeferred, t.tgtype::int AS tgtype, t.tgconstraint <> 0 AS isconstraint
       FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
       WHERE c.relname = 'item_suppliers' AND t.tgname = $1`,
      [TRIGGER],
    );
    expect(trigger.rows).toHaveLength(1);
    const row = trigger.rows[0]!;
    expect(row.isconstraint).toBe(true);
    expect(row.tgdeferrable).toBe(true);
    expect(row.tginitdeferred).toBe(true);
    // tgtype bits: 1 ROW, 4 INSERT, 8 DELETE, 16 UPDATE; BEFORE (2) and INSTEAD (64) stay off.
    expect(row.tgtype & 1).toBe(1);
    expect(row.tgtype & (4 | 8 | 16)).toBe(4 | 8 | 16);
    expect(row.tgtype & (2 | 64)).toBe(0);
  });

  test("a commit with rows and no preferred row is refused with check_violation and the constraint prefix", async () => {
    const fixtures = await base();
    const item = await insertItem(fixtures);
    await insertRow(item, false);
    await insertRow(item, false);

    const refusal = await refused(runDeferredCheck);

    expect(refusal?.code).toBe("23514");
    expect(refusal?.message.startsWith(`${TRIGGER}:`)).toBe(true);
  });

  test("a commit with one preferred row passes", async () => {
    const fixtures = await base();
    const item = await insertItem(fixtures);
    await insertRow(item, true);
    await insertRow(item, false);

    expect(await refused(runDeferredCheck)).toBeNull();
  });

  test("the check is deferred: a writer may clear the old mark and set the new one in one transaction", async () => {
    const fixtures = await base();
    const item = await insertItem(fixtures);
    const oldPreferred = await insertRow(item, true);
    const next = await insertRow(item, false);
    await restoreDeferral();

    await client.query(`UPDATE "item_suppliers" SET is_preferred = false WHERE id = $1`, [oldPreferred]);
    await client.query(`UPDATE "item_suppliers" SET is_preferred = true WHERE id = $1`, [next]);

    expect(await refused(runDeferredCheck)).toBeNull();
    expect(await rowsOf(item)).toEqual([{ id: oldPreferred, is_preferred: false }, { id: next, is_preferred: true }]);
  });

  test("an update that clears the only preferred mark is refused", async () => {
    const fixtures = await base();
    const item = await insertItem(fixtures);
    const preferred = await insertRow(item, true);
    await insertRow(item, false);
    expect(await refused(runDeferredCheck)).toBeNull();
    await restoreDeferral();

    await client.query(`UPDATE "item_suppliers" SET is_preferred = false WHERE id = $1`, [preferred]);

    const refusal = await refused(runDeferredCheck);
    expect(refusal?.code).toBe("23514");
    expect(refusal?.message.startsWith(`${TRIGGER}:`)).toBe(true);
  });

  test("a delete of the preferred row while other rows stay is refused; a delete of every row passes", async () => {
    const fixtures = await base();
    const item = await insertItem(fixtures);
    const preferred = await insertRow(item, true);
    const other = await insertRow(item, false);
    expect(await refused(runDeferredCheck)).toBeNull();
    await restoreDeferral();

    await client.query(`DELETE FROM "item_suppliers" WHERE id = $1`, [preferred]);
    const refusal = await refused(runDeferredCheck);
    expect(refusal?.code).toBe("23514");
    expect(refusal?.message.startsWith(`${TRIGGER}:`)).toBe(true);

    await client.query(`DELETE FROM "item_suppliers" WHERE id = $1`, [other]);
    expect(await refused(runDeferredCheck)).toBeNull();
  });

  test("a row that moves to another item checks the old item too (OLD.item_id)", async () => {
    const fixtures = await base();
    const from = await insertItem(fixtures);
    const to = await insertItem(fixtures);
    const preferred = await insertRow(from, true);
    await insertRow(from, false);
    expect(await refused(runDeferredCheck)).toBeNull();
    await restoreDeferral();

    await client.query(`UPDATE "item_suppliers" SET item_id = $1 WHERE id = $2`, [to, preferred]);

    const refusal = await refused(runDeferredCheck);
    expect(refusal?.code).toBe("23514");
  });

  test("a permanent delete of the item cascades to its rows and passes (BR14)", async () => {
    const fixtures = await base();
    const item = await insertItem(fixtures);
    await insertRow(item, true);
    await insertRow(item, false);
    expect(await refused(runDeferredCheck)).toBeNull();
    await restoreDeferral();

    await client.query(`DELETE FROM "items" WHERE id = $1`, [item]);

    expect(await refused(runDeferredCheck)).toBeNull();
    expect(await rowsOf(item)).toEqual([]);
  });
});

describe(`${MIGRATION}: file shape and checksum (N1, L014, D01)`, () => {
  test("runs the data update, then the function, then the constraint trigger; drops and deletes nothing", async () => {
    const sql = await Bun.file(migrationFile).text();
    const position = (pattern: RegExp): number => sql.search(pattern);

    expect(sql).not.toMatch(/\bDROP\s+INDEX\b/i);
    expect(sql).not.toMatch(/\bDROP\s+(TABLE|COLUMN)\b/i);
    expect(sql).not.toMatch(/^\s*(DELETE|TRUNCATE)\b/im);
    expect(sql.match(/^\s*UPDATE\b/gim)).toHaveLength(1);
    expect(position(/^\s*UPDATE\b/m)).toBeGreaterThanOrEqual(0);
    expect(position(/^\s*UPDATE\b/m)).toBeLessThan(position(/CREATE (OR REPLACE )?FUNCTION/));
    expect(position(/CREATE (OR REPLACE )?FUNCTION/)).toBeLessThan(position(/CREATE CONSTRAINT TRIGGER/));
    expect(sql).toContain("ERRCODE = '23514'");
    expect(sql).toContain(`${TRIGGER}:`);
    expect(sql).toMatch(/DEFERRABLE INITIALLY DEFERRED/);
  });

  test("the applied checksum equals the sha256 of the migration file", async () => {
    const bytes = await Bun.file(migrationFile).bytes();
    const fileChecksum = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
    const applied = await client.query<{ checksum: string; finished: boolean }>(
      `SELECT checksum, finished_at IS NOT NULL AS finished FROM "_prisma_migrations"
       WHERE migration_name = $1 AND rolled_back_at IS NULL`,
      [MIGRATION],
    );

    expect(applied.rows).toEqual([{ checksum: fileChecksum, finished: true }]);
  });
});
