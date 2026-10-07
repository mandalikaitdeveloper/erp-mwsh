import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { assertCurrentTestEnvironment } from "../test-environment.js";

// Run only this path (preload skips shared DB/Redis resets for migration tests):
// bun test src/test/migration/purchase-database-contract.test.ts
// Accept the existing .env.test database or CI's disposable database. Fixtures
// live only in uniquely named schemas; public tables are never reset here.
const MIGRATION = new URL(
  "../../../prisma/migrations/20260907090000_harden_purchase_database/migration.sql",
  import.meta.url,
);
const databaseUrl = process.env.DATABASE_URL;

function assertLocalTestDatabase(): URL {
  if (!databaseUrl) throw new Error("DATABASE_URL must explicitly select the local purchase test database");
  const url = new URL(databaseUrl);
  const ciDatabase = url.hostname === "127.0.0.1" && url.port === "55439"
    && url.pathname === "/purchase_hardening_test" && url.username === "purchase_test" && !url.search;
  const localDatabase = ["localhost", "127.0.0.1"].includes(url.hostname) && (url.port || "5432") === "5432"
    && url.pathname === "/flamboyan_test" && url.username.length > 0
    && (!url.search || url.search === "?schema=public");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol)
    || (!ciDatabase && !localDatabase) || url.hash
  ) throw new Error("Refusing migration test: require the approved local flamboyan_test or CI purchase_hardening_test database");
  return url;
}

// Fail during discovery, before preload's beforeAll can reset public tables.
assertLocalTestDatabase();
await assertCurrentTestEnvironment(true);
if (process.env.ARCH_ONLY !== "1" && !process.argv.some((arg) => arg.includes("src/test/migration/"))) {
  throw new Error("Run with the explicit src/test/migration/ path to bypass shared DB/Redis resets");
}

const prefix = `test_purchase_contract_${process.pid}_${Date.now()}`;
const schemaName = `${prefix}_valid`;

// ponytail: only migration-touched columns and their existing integrity/index
// dependencies; extend this pre-state when the migration touches another column.
const PRE_STATE = `
  CREATE TYPE "PurchaseOrderChargeType" AS ENUM ('PERCENT', 'FIXED');
  CREATE TYPE "PurchaseOrderPaymentTermStatus" AS ENUM ('UNPAID', 'PAID');
  CREATE TABLE "raw_materials" (
    id VARCHAR(36) PRIMARY KEY, name VARCHAR(255) NOT NULL, barcode VARCHAR(100)
  );
  CREATE TABLE "purchase_orders" (
    id TEXT PRIMARY KEY, slug VARCHAR(255) NOT NULL UNIQUE, po_number VARCHAR(20) UNIQUE,
    exchange_rate DECIMAL(18,6) NOT NULL,
    subtotal_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
    subtotal_amount_idr DECIMAL(18,2) NOT NULL DEFAULT 0,
    total_amount DECIMAL(18,2) NOT NULL, total_amount_idr DECIMAL(18,2) NOT NULL
  );
  CREATE TABLE "purchase_order_items" (
    id TEXT PRIMARY KEY, po_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    rm_id VARCHAR(36) NOT NULL REFERENCES raw_materials(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    ordered_qty DECIMAL(18,2) NOT NULL, cancelled_qty DECIMAL(18,2) NOT NULL DEFAULT 0,
    manual_qty DECIMAL(18,2) NOT NULL DEFAULT 0, unit_price DECIMAL(18,2) NOT NULL,
    CONSTRAINT purchase_order_items_po_id_rm_id_key UNIQUE (po_id, rm_id),
    CONSTRAINT purchase_order_items_quantity_check CHECK (
      ordered_qty > 0 AND cancelled_qty >= 0 AND cancelled_qty <= ordered_qty
      AND manual_qty >= 0 AND manual_qty <= ordered_qty AND unit_price >= 0
    )
  );
  CREATE TABLE "purchase_order_charges" (
    id TEXT PRIMARY KEY, po_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
    charge_type "PurchaseOrderChargeType" NOT NULL, percent_value DECIMAL(6,2),
    amount DECIMAL(18,2) NOT NULL, amount_idr DECIMAL(18,2) NOT NULL, sort_order INTEGER NOT NULL,
    CONSTRAINT purchase_order_charges_po_id_sort_order_key UNIQUE (po_id, sort_order)
  );
  CREATE TABLE "purchase_order_payment_terms" (
    id TEXT PRIMARY KEY, po_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
    percent_of_total DECIMAL(6,2) NOT NULL, amount DECIMAL(18,2) NOT NULL, amount_idr DECIMAL(18,2) NOT NULL,
    status "PurchaseOrderPaymentTermStatus" NOT NULL DEFAULT 'UNPAID',
    paid_at TIMESTAMP(3), paid_by TEXT, sort_order INTEGER NOT NULL,
    CONSTRAINT purchase_order_payment_terms_po_id_sort_order_key UNIQUE (po_id, sort_order)
  );
  CREATE TABLE "rm_work_orders" (id INTEGER PRIMARY KEY);
  CREATE TABLE "po_work_order_allocations" (
    id TEXT PRIMARY KEY,
    work_order_id INTEGER NOT NULL REFERENCES rm_work_orders(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    po_item_id TEXT NOT NULL REFERENCES purchase_order_items(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT po_work_order_allocations_work_order_id_po_item_id_key UNIQUE (work_order_id, po_item_id)
  );
  CREATE TABLE "purchase_receipts" (
    id TEXT PRIMARY KEY, po_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    idempotency_key UUID NOT NULL,
    CONSTRAINT purchase_receipt_po_idempotency_unique UNIQUE (po_id, idempotency_key)
  );
  CREATE TABLE "purchase_receipt_items" (
    id TEXT PRIMARY KEY, receipt_id TEXT NOT NULL, po_item_id TEXT NOT NULL,
    CONSTRAINT purchase_receipt_items_receipt_id_fkey FOREIGN KEY (receipt_id)
      REFERENCES purchase_receipts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT purchase_receipt_items_po_item_id_fkey FOREIGN KEY (po_item_id)
      REFERENCES purchase_order_items(id) ON DELETE RESTRICT ON UPDATE CASCADE
  );
  CREATE INDEX purchase_order_items_rm_id_idx ON purchase_order_items(rm_id);
  CREATE INDEX purchase_order_items_po_id_idx ON purchase_order_items(po_id);
  CREATE INDEX purchase_order_items_rm_id_po_id_idx ON purchase_order_items(rm_id, po_id);
  CREATE INDEX purchase_order_charges_po_id_idx ON purchase_order_charges(po_id);
  CREATE INDEX purchase_order_payment_terms_po_id_idx ON purchase_order_payment_terms(po_id);
  CREATE INDEX purchase_order_payment_terms_po_id_status_idx ON purchase_order_payment_terms(po_id, status);
  CREATE INDEX po_work_order_allocations_work_order_id_idx ON po_work_order_allocations(work_order_id);
  CREATE INDEX po_work_order_allocations_po_item_id_idx ON po_work_order_allocations(po_item_id);
  CREATE INDEX purchase_receipt_items_receipt_id_idx ON purchase_receipt_items(receipt_id);
  CREATE INDEX purchase_receipt_items_po_item_id_idx ON purchase_receipt_items(po_item_id);

  INSERT INTO raw_materials VALUES ('rm-1', 'Sample', 'SAMPLE');
  INSERT INTO purchase_orders VALUES
    ('po-1', 'po-1', 'PO-1', 1, 0, 0, 0, 0), ('po-2', 'po-2', 'PO-2', 1, 0, 0, 0, 0);
  INSERT INTO purchase_order_items (id, po_id, rm_id, ordered_qty, unit_price) VALUES
    ('item-1', 'po-1', 'rm-1', 1, 0), ('item-2', 'po-2', 'rm-1', 1, 0);
  INSERT INTO purchase_order_charges VALUES
    ('charge-1', 'po-1', 'PERCENT', 10, 0, 0, 0), ('charge-2', 'po-1', 'FIXED', NULL, 1, 1, 1);
  INSERT INTO purchase_order_payment_terms (id, po_id, percent_of_total, amount, amount_idr, sort_order) VALUES
    ('term-1', 'po-1', 50, 0, 0, 0), ('term-2', 'po-1', 50, 0, 0, 1);
  INSERT INTO purchase_receipts VALUES
    ('receipt-1', 'po-1', '00000000-0000-4000-8000-000000000001'),
    ('receipt-2', 'po-2', '00000000-0000-4000-8000-000000000001');
  INSERT INTO purchase_receipt_items VALUES ('legacy', 'receipt-1', 'item-1');
`;

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

async function openSchema(schema: string): Promise<Client> {
  const url = assertLocalTestDatabase(); // Guard before every connection, including rollback fixture.
  const db = new Client({
    host: url.hostname, port: Number(url.port), database: url.pathname.slice(1),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    connectionTimeoutMillis: 5_000,
  });
  await db.connect();
  try {
    await db.query(`CREATE SCHEMA ${quoteIdentifier(schema)}`);
    // pg_trgm may already live outside this fixture. Only use that namespace for
    // operator resolution; every migration table and old index is created locally.
    const extension = await db.query<{ schema: string }>(`
      SELECT n.nspname AS schema FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'
    `);
    const path = [schema, ...extension.rows.map((row) => row.schema)];
    await db.query(`SET search_path TO ${path.map(quoteIdentifier).join(", ")}`);
    await db.query(PRE_STATE);
    return db;
  } catch (error) {
    await closeSchema(db, schema);
    throw error;
  }
}

async function closeSchema(db: Client, schema: string): Promise<void> {
  try {
    assertLocalTestDatabase();
    if (![`${prefix}_valid`, `${prefix}_rollback`].includes(schema)) {
      throw new Error("Refusing to drop a schema not owned by this test run");
    }
    await db.query("ROLLBACK");
    await db.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(schema)} CASCADE`);
  } finally {
    await db.end();
  }
}

async function migrate(db: Client): Promise<void> {
  // Send statements separately: one pg simple-query batch is implicitly atomic
  // and would hide missing BEGIN/COMMIT in the migration being tested.
  // ponytail: this migration has plain SQL only; use a SQL parser if it gains
  // dollar-quoted blocks or semicolons inside literals/comments.
  for (const statement of (await Bun.file(MIGRATION).text()).split(";")) {
    if (statement.trim()) await db.query(statement);
  }
}

const financialColumns = [
  ["purchase_orders", "subtotal_amount", "po-1", "purchase_orders_amounts_check"],
  ["purchase_orders", "subtotal_amount_idr", "po-1", "purchase_orders_amounts_check"],
  ["purchase_orders", "total_amount", "po-1", "purchase_orders_amounts_check"],
  ["purchase_orders", "total_amount_idr", "po-1", "purchase_orders_amounts_check"],
  ["purchase_order_charges", "amount", "charge-1", "purchase_order_charges_contract_check"],
  ["purchase_order_charges", "amount_idr", "charge-1", "purchase_order_charges_contract_check"],
  ["purchase_order_payment_terms", "amount", "term-1", "purchase_order_payment_terms_contract_check"],
  ["purchase_order_payment_terms", "amount_idr", "term-1", "purchase_order_payment_terms_contract_check"],
] as const;

type ConstraintRow = { conname: string; contype: string; convalidated: boolean; definition: string };
async function constraints(db: Client, schema: string): Promise<ConstraintRow[]> {
  return (await db.query<ConstraintRow>(`
    SELECT conname, contype, convalidated, pg_get_constraintdef(c.oid) AS definition
    FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = $1 ORDER BY conname
  `, [schema])).rows;
}

type IndexRow = { indexname: string; indexdef: string; indisunique: boolean; indisvalid: boolean };
async function indexes(db: Client, schema: string): Promise<IndexRow[]> {
  return (await db.query<IndexRow>(`
    SELECT p.indexname, p.indexdef, i.indisunique, i.indisvalid
    FROM pg_indexes p JOIN pg_namespace n ON n.nspname = p.schemaname
    JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = p.indexname
    JOIN pg_index i ON i.indexrelid = c.oid WHERE p.schemaname = $1 ORDER BY p.indexname
  `, [schema])).rows;
}

describe("Migration: purchase database contract", () => {
  let db: Client | undefined;
  function client(): Client {
    if (!db) throw new Error("Purchase migration fixture was not initialized");
    return db;
  }
  beforeAll(async () => {
    db = await openSchema(schemaName);
    await migrate(db);
    // COMMIT must be in the migration too, not merely BEGIN. SET LOCAL reverts
    // immediately outside a transaction, but persists if COMMIT was omitted.
    await db.query("SET statement_timeout = '10s'");
    await db.query("SET LOCAL statement_timeout = '9s'");
    expect((await db.query<{ statement_timeout: string }>("SHOW statement_timeout")).rows)
      .toEqual([{ statement_timeout: "10s" }]);
  }, 15_000);
  afterAll(async () => { if (db) await closeSchema(db, schemaName); });
  beforeEach(async () => { await client().query("BEGIN"); });
  afterEach(async () => { if (db) await db.query("ROLLBACK"); });

  for (const [table, column, id, constraint] of financialColumns) {
    for (const value of ["-0.01", "NaN"]) {
      it(`rejects ${value} in ${table}.${column}`, async () => {
        await expect(client().query(`UPDATE "${table}" SET "${column}" = $1 WHERE id = $2`, [value, id]))
          .rejects.toMatchObject({ code: "23514", constraint });
      });
    }
  }

  for (const value of ["-1", "0", "1000000.000001", "NaN"]) {
    it(`rejects exchange rate ${value}`, async () => {
      await expect(client().query("UPDATE purchase_orders SET exchange_rate = $1 WHERE id = 'po-1'", [value]))
        .rejects.toMatchObject({ code: "23514", constraint: "purchase_orders_exchange_rate_check" });
    });
  }
  it("accepts both exchange rate boundaries", async () => {
    for (const value of ["0.000001", "1000000.000000"]) {
      const result = await client().query<{ exchange_rate: string }>(
        "UPDATE purchase_orders SET exchange_rate = $1 WHERE id = 'po-1' RETURNING exchange_rate", [value],
      );
      expect(result.rows).toEqual([{ exchange_rate: value }]);
    }
  });

  for (const [label, assignment] of [
    ["missing percentage", "percent_value = NULL"],
    ["zero percentage", "percent_value = 0"],
    ["negative percentage", "percent_value = -0.01"],
    ["percentage above 100", "percent_value = 100.01"],
    ["NaN percentage", "percent_value = 'NaN'"],
    ["percentage on FIXED charge", "charge_type = 'FIXED', percent_value = 10, amount = 1"],
    ["zero FIXED amount", "charge_type = 'FIXED', percent_value = NULL, amount = 0"],
    ["negative sort order", "sort_order = -1"],
  ] as const) {
    it(`rejects charge ${label}`, async () => {
      await expect(client().query(`UPDATE purchase_order_charges SET ${assignment} WHERE id = 'charge-1'`))
        .rejects.toMatchObject({ code: "23514", constraint: "purchase_order_charges_contract_check" });
    });
  }
  for (const value of ["0", "-0.01", "100.01", "NaN"]) {
    it(`rejects payment percentage ${value}`, async () => {
      await expect(client().query("UPDATE purchase_order_payment_terms SET percent_of_total = $1 WHERE id = 'term-1'", [value]))
        .rejects.toMatchObject({ code: "23514", constraint: "purchase_order_payment_terms_contract_check" });
    });
  }
  it("retains the NOT NULL payment percentage contract", async () => {
    await expect(client().query("UPDATE purchase_order_payment_terms SET percent_of_total = NULL WHERE id = 'term-1'"))
      .rejects.toMatchObject({ code: "23502", column: "percent_of_total" });
  });
  for (const assignment of [
    "status = 'PAID'",
    "status = 'PAID', paid_at = CURRENT_TIMESTAMP",
    "status = 'PAID', paid_by = 'payer@test.local'",
    "paid_at = CURRENT_TIMESTAMP",
    "paid_by = 'payer@test.local'",
    "paid_at = CURRENT_TIMESTAMP, paid_by = 'payer@test.local'",
    "sort_order = -1",
  ]) {
    it(`rejects inconsistent payment term: ${assignment}`, async () => {
      await expect(client().query(`UPDATE purchase_order_payment_terms SET ${assignment} WHERE id = 'term-1'`))
        .rejects.toMatchObject({ code: "23514", constraint: "purchase_order_payment_terms_contract_check" });
    });
  }

  it("preserves free samples, zero-valued PERCENT charges/terms, and complete paid metadata", async () => {
    for (const percent of ["0.01", "100.00"]) {
      for (const [table, column, id] of [
        ["purchase_order_charges", "percent_value", "charge-1"],
        ["purchase_order_payment_terms", "percent_of_total", "term-1"],
      ] as const) {
        const result = await client().query<{ amount: string; amount_idr: string }>(
          `UPDATE ${table} SET ${column} = $1, amount = 0, amount_idr = 0 WHERE id = $2 RETURNING amount, amount_idr`, [percent, id],
        );
        expect(result.rows).toEqual([{ amount: "0.00", amount_idr: "0.00" }]);
      }
    }
    expect((await client().query<{ unit_price: string }>(
      "UPDATE purchase_order_items SET unit_price = 0 WHERE id = 'item-1' RETURNING unit_price",
    )).rows).toEqual([{ unit_price: "0.00" }]);
    expect((await client().query<{ status: string }>(`
      UPDATE purchase_order_payment_terms SET status = 'PAID', paid_at = CURRENT_TIMESTAMP,
      paid_by = 'payer@test.local' WHERE id = 'term-1' RETURNING status
    `)).rows).toEqual([{ status: "PAID" }]);
  });

  it("backfills legacy receipt ownership and accepts a matching new receipt item", async () => {
    expect((await client().query<{ po_id: string }>("SELECT po_id FROM purchase_receipt_items WHERE id = 'legacy'")).rows)
      .toEqual([{ po_id: "po-1" }]);
    expect((await client().query(`
      INSERT INTO purchase_receipt_items (id, receipt_id, po_item_id, po_id)
      VALUES ('new-valid', 'receipt-2', 'item-2', 'po-2')
    `)).rowCount).toBe(1);
  });
  for (const [poId, constraint] of [
    ["po-1", "purchase_receipt_items_po_item_po_id_fkey"],
    ["po-2", "purchase_receipt_items_receipt_po_id_fkey"],
  ] as const) {
    it(`rejects cross-PO receipt via ${constraint}`, async () => {
      await expect(client().query(`
        INSERT INTO purchase_receipt_items (id, receipt_id, po_item_id, po_id)
        VALUES ('cross-po', 'receipt-1', 'item-2', $1)
      `, [poId])).rejects.toMatchObject({ code: "23503", constraint });
    });
  }
  it("requires ownership on new receipt items", async () => {
    await expect(client().query(`
      INSERT INTO purchase_receipt_items (id, receipt_id, po_item_id) VALUES ('missing-po', 'receipt-1', 'item-1')
    `)).rejects.toMatchObject({ code: "23502", column: "po_id" });
  });

  for (const [sql, constraint] of [
    ["UPDATE purchase_order_charges SET sort_order = 0 WHERE id = 'charge-2'", "purchase_order_charges_po_id_sort_order_key"],
    ["UPDATE purchase_order_payment_terms SET sort_order = 0 WHERE id = 'term-2'", "purchase_order_payment_terms_po_id_sort_order_key"],
    ["INSERT INTO purchase_order_items (id, po_id, rm_id, ordered_qty, unit_price) VALUES ('duplicate', 'po-1', 'rm-1', 1, 0)", "purchase_order_items_po_id_rm_id_key"],
    ["INSERT INTO purchase_receipts VALUES ('duplicate', 'po-1', '00000000-0000-4000-8000-000000000001')", "purchase_receipt_po_idempotency_unique"],
  ] as const) {
    it(`preserves unique enforcement: ${constraint}`, async () => {
      await expect(client().query(sql)).rejects.toMatchObject({ code: "23505", constraint });
    });
  }

  it("registers validated named checks and composite ownership FKs", async () => {
    const rows = await constraints(client(), schemaName);
    for (const conname of ["purchase_orders_exchange_rate_check", "purchase_orders_amounts_check", "purchase_order_charges_contract_check", "purchase_order_payment_terms_contract_check"]) {
      expect(rows).toContainEqual(expect.objectContaining({ conname, contype: "c", convalidated: true }));
    }
    for (const [conname, definition] of [
      ["purchase_receipt_items_receipt_po_id_fkey", "FOREIGN KEY (receipt_id, po_id) REFERENCES purchase_receipts(id, po_id) ON UPDATE CASCADE ON DELETE RESTRICT"],
      ["purchase_receipt_items_po_item_po_id_fkey", "FOREIGN KEY (po_item_id, po_id) REFERENCES purchase_order_items(id, po_id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ] as const) {
      expect(rows).toContainEqual({ conname, contype: "f", convalidated: true, definition });
    }
    expect(rows.map((row) => row.conname)).not.toContain("purchase_receipt_items_receipt_id_fkey");
    expect(rows.map((row) => row.conname)).not.toContain("purchase_receipt_items_po_item_id_fkey");
  });

  it("creates valid trigram/composite indexes and removes only redundant indexes", async () => {
    const rows = await indexes(client(), schemaName);
    for (const [name, columns, unique] of [
      ["purchase_receipts_id_po_id_key", "USING btree (id, po_id)", true],
      ["purchase_order_items_id_po_id_key", "USING btree (id, po_id)", true],
      ["purchase_receipt_items_po_id_idx", "USING btree (po_id)", false],
      ["purchase_orders_po_number_trgm_idx", "USING gin (po_number", false],
      ["purchase_orders_slug_trgm_idx", "USING gin (slug", false],
      ["raw_materials_name_trgm_idx", "USING gin (name", false],
      ["raw_materials_barcode_trgm_idx", "USING gin (barcode", false],
    ] as const) {
      const row = rows.find((entry) => entry.indexname === name);
      expect(row).toMatchObject({ indisunique: unique, indisvalid: true });
      expect(row?.indexdef).toContain(columns);
      if (name.endsWith("_trgm_idx")) expect(row?.indexdef).toContain("gin_trgm_ops");
    }
    const names = rows.map((row) => row.indexname);
    for (const name of ["purchase_order_items_rm_id_idx", "purchase_order_items_po_id_idx", "purchase_order_charges_po_id_idx", "purchase_order_payment_terms_po_id_idx", "po_work_order_allocations_work_order_id_idx"]) {
      expect(names).not.toContain(name);
    }
    for (const name of ["purchase_order_items_rm_id_po_id_idx", "purchase_order_items_po_id_rm_id_key", "purchase_order_charges_po_id_sort_order_key", "purchase_order_payment_terms_po_id_sort_order_key", "purchase_order_payment_terms_po_id_status_idx", "po_work_order_allocations_work_order_id_po_item_id_key", "po_work_order_allocations_po_item_id_idx", "purchase_receipt_items_receipt_id_idx", "purchase_receipt_items_po_item_id_idx"]) {
      expect(names).toContain(name);
    }
  });
});

it("Migration: late invalid legacy receipt rolls back earlier checks, backfill DDL, indexes and FK changes", async () => {
  const schema = `${prefix}_rollback`;
  const db = await openSchema(schema);
  try {
    // Both old single-column FKs accept this, but the new PO ownership FK must not.
    await db.query("INSERT INTO purchase_receipt_items VALUES ('legacy-cross-po', 'receipt-1', 'item-2')");
    const beforeConstraints = await constraints(db, schema);
    const beforeIndexes = await indexes(db, schema);
    const beforeRows = (await db.query<{ id: string; receipt_id: string; po_item_id: string }>(
      "SELECT * FROM purchase_receipt_items ORDER BY id",
    )).rows;
    await expect(migrate(db)).rejects.toMatchObject({
      code: "23503", constraint: "purchase_receipt_items_po_item_po_id_fkey",
    });
    // Proves the SQL itself started a transaction, not the test harness.
    await expect(db.query("SELECT 1")).rejects.toMatchObject({ code: "25P02" });
    await db.query("ROLLBACK");
    expect(await constraints(db, schema)).toEqual(beforeConstraints);
    expect(await indexes(db, schema)).toEqual(beforeIndexes);
    expect((await db.query<{ column_name: string }>(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = 'purchase_receipt_items' AND column_name = 'po_id'
    `, [schema])).rows).toEqual([]);
    expect((await db.query<{ id: string; receipt_id: string; po_item_id: string }>(
      "SELECT * FROM purchase_receipt_items ORDER BY id",
    )).rows).toEqual(beforeRows);
    // Earlier financial CHECKs really disappeared, not merely became unvalidated.
    expect((await db.query("UPDATE purchase_orders SET total_amount = -1 WHERE id = 'po-1'")).rowCount).toBe(1);
  } finally {
    await closeSchema(db, schema);
  }
}, 15_000);
