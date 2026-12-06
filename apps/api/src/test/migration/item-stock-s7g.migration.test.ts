import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-s7g.migration.test.ts
// Covers 20261206041310_item_stock_s7g_sales_import (item-stock data.md → S7g; README BR89–BR93).
// Runs on the real migrated tables inside one transaction that rolls back (L021). The target must be a `_test` database.
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock S7g migration test needs a _test database");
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

// Inserts one row. The callers pass every id and every value; enum columns take the text value.
async function insertRow(table: string, row: Record<string, unknown>): Promise<void> {
  const columns = Object.keys(row);
  await client.query(
    `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(",")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(",")})`,
    columns.map((column) => row[column]),
  );
}

async function fixtures() {
  const suffix = randomUUID().slice(0, 8);
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7g-unit-${suffix}`]);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987655) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7g-cat-${suffix}`]);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [`S7G-FG-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
  );
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,$1,'RM','Rm',$2,$3,true,now()) RETURNING id`,
    [`S7G-RM-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id],
  );
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'S7g Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`s7g-wh-${suffix}`],
  );
  const destination = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'S7g Dst',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`s7g-dst-${suffix}`],
  );
  const outlet = await client.query<{ id: string }>(
    `INSERT INTO "outlets" ("id","slug","code","name","updated_at") VALUES (gen_random_uuid()::text,$1,$2,'S7g Outlet',now()) RETURNING id`,
    [`s7g-outlet-${suffix}`, `S7GA-${suffix}`],
  );
  const outletTwo = await client.query<{ id: string }>(
    `INSERT INTO "outlets" ("id","slug","code","name","updated_at") VALUES (gen_random_uuid()::text,$1,$2,'S7g Outlet 2',now()) RETURNING id`,
    [`s7g-outlet2-${suffix}`, `S7GB-${suffix}`],
  );
  return {
    fg: fg.rows[0]!.id,
    rm: rm.rows[0]!.id,
    warehouse: warehouse.rows[0]!.id,
    destination: destination.rows[0]!.id,
    outlet: outlet.rows[0]!.id,
    outletTwo: outletTwo.rows[0]!.id,
  };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

const CANCEL_FIELDS = {
  cancelled_at: new Date(),
  cancelled_by: "s7g@test.local",
  cancel_reason: "Salah tanggal",
  cancel_posting_group_id: null as string | null,
  cancel_idempotency_scope: "ITEM_STOCK_SALES_IMPORT_CANCEL",
  cancel_idempotency_key: null as string | null,
  cancel_request_hash: "a".repeat(64),
};

// A sales import header. Default: POSTED, no cancel fields, valid totals. Overrides use column names.
async function insertImport(o: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID();
  await insertRow("item_stock_sales_imports", {
    id,
    slug: randomUUID(),
    document_number: `IPO-${randomUUID().slice(0, 8)}`,
    sales_date: "2026-12-05",
    status: "POSTED",
    original_filename: "penjualan.csv",
    outlet_count: 1,
    line_count: 1,
    sales_qty: 3,
    customer_return_qty: 0,
    created_by: "s7g@test.local",
    posted_at: new Date(),
    updated_at: new Date(),
    ...o,
  });
  return id;
}

function cancelFields(): Record<string, unknown> {
  return { ...CANCEL_FIELDS, cancel_posting_group_id: randomUUID(), cancel_idempotency_key: randomUUID() };
}

async function insertImportOutlet(importId: string, outletId: string, o: Record<string, unknown> = {}): Promise<void> {
  await insertRow("item_stock_sales_import_outlets", { import_id: importId, outlet_id: outletId, sales_date: "2026-12-05", is_active: true, ...o });
}

async function insertImportLine(importId: string, outletId: string, itemId: string, itemType: "FG" | "RM", qty: number | string): Promise<void> {
  await insertRow("item_stock_sales_import_lines", { id: randomUUID(), import_id: importId, outlet_id: outletId, item_id: itemId, item_type: itemType, qty });
}

// A movement of the fixture FG item. Default: an outlet GOOD OUT of one sales import. Overrides use column names.
async function insertMovement(f: Fixtures, o: Record<string, unknown> = {}): Promise<void> {
  await insertRow("item_stock_movements", {
    item_id: f.fg,
    item_type: "FG",
    warehouse_id: null,
    outlet_id: f.outlet,
    stock_condition: "GOOD",
    movement_type: "OUT",
    qty: 1,
    qty_before: 5,
    qty_after: 4,
    reason: "Impor penjualan",
    actor: "s7g@test.local",
    posting_group_id: randomUUID(),
    ...o,
  });
}

async function insertTransfer(f: Fixtures): Promise<string> {
  const id = randomUUID();
  const number = `S7G-${randomUUID().slice(0, 8)}`;
  await insertRow("stock_transfers", {
    id,
    slug: number,
    document_number: number,
    entity_type: "FG",
    stock_domain: "ITEM",
    source_warehouse_id: f.warehouse,
    destination_warehouse_id: f.destination,
    created_by_id: "u-1",
    created_by: "Pembuat",
    updated_at: new Date(),
  });
  return id;
}

describe("S7g migration: enum and tables", () => {
  test("ItemStockSalesImportStatus has POSTED and CANCELLED", async () => {
    const { rows } = await client.query<{ enumlabel: string }>(
      `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'ItemStockSalesImportStatus'`,
    );
    expect(rows.map((row) => row.enumlabel).sort()).toEqual(["CANCELLED", "POSTED"]);
  });

  test("the three tables and the movement column exist", async () => {
    const { rows } = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name IN ('item_stock_sales_imports','item_stock_sales_import_outlets','item_stock_sales_import_lines')`,
    );
    expect(rows.map((row) => row.table_name).sort()).toEqual([
      "item_stock_sales_import_lines",
      "item_stock_sales_import_outlets",
      "item_stock_sales_imports",
    ]);
    const column = await client.query<{ is_nullable: string; data_type: string }>(
      `SELECT is_nullable, data_type FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'item_stock_movements' AND column_name = 'sales_import_id'`,
    );
    expect(column.rows).toEqual([{ is_nullable: "YES", data_type: "uuid" }]);
  });

  test("the hand-written partial indexes of earlier migrations survive (S7f had the same drift)", async () => {
    const { rows } = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()
       AND indexname IN ('prqc_reject_replace_one_per_followup','prqc_reject_replace_reversal_one_per_followup','stock_opnames_one_active_per_warehouse')`,
    );
    expect(rows.map((row) => row.indexname).sort()).toEqual([
      "prqc_reject_replace_one_per_followup",
      "prqc_reject_replace_reversal_one_per_followup",
      "stock_opnames_one_active_per_warehouse",
    ]);
  });
});

describe("S7g migration: header status CHECK (BR93)", () => {
  test("a POSTED import with no cancel field and a CANCELLED import with all seven are accepted", async () => {
    expect(await refused(() => insertImport())).toBe("");
    expect(await refused(() => insertImport({ status: "CANCELLED", ...cancelFields() }))).toBe("");
  });

  test("a POSTED import with a cancel field is refused by item_stock_sales_imports_status_check", async () => {
    expect(await refused(() => insertImport({ cancelled_by: "s7g@test.local" }))).toContain("item_stock_sales_imports_status_check");
    expect(await refused(() => insertImport({ cancel_posting_group_id: randomUUID() }))).toContain("item_stock_sales_imports_status_check");
    expect(await refused(() => insertImport({ cancel_request_hash: "a".repeat(64) }))).toContain("item_stock_sales_imports_status_check");
  });

  test("a CANCELLED import with a missing cancel field is refused by item_stock_sales_imports_status_check", async () => {
    expect(await refused(() => insertImport({ status: "CANCELLED" }))).toContain("item_stock_sales_imports_status_check");
    expect(await refused(() => insertImport({ status: "CANCELLED", ...cancelFields(), cancel_reason: null }))).toContain(
      "item_stock_sales_imports_status_check",
    );
    expect(await refused(() => insertImport({ status: "CANCELLED", ...cancelFields(), cancel_idempotency_key: null }))).toContain(
      "item_stock_sales_imports_status_check",
    );
    expect(await refused(() => insertImport({ status: "CANCELLED", ...cancelFields(), cancel_request_hash: null }))).toContain(
      "item_stock_sales_imports_status_check",
    );
  });
});

describe("S7g migration: header totals CHECK", () => {
  test("a negative total, zero outlets, or zero lines is refused by item_stock_sales_imports_totals_check", async () => {
    expect(await refused(() => insertImport({ sales_qty: -1 }))).toContain("item_stock_sales_imports_totals_check");
    expect(await refused(() => insertImport({ customer_return_qty: -1 }))).toContain("item_stock_sales_imports_totals_check");
    expect(await refused(() => insertImport({ outlet_count: 0 }))).toContain("item_stock_sales_imports_totals_check");
    expect(await refused(() => insertImport({ line_count: 0 }))).toContain("item_stock_sales_imports_totals_check");
  });

  test("a file with returns only is accepted: sales_qty may be 0", async () => {
    expect(await refused(() => insertImport({ sales_qty: 0, customer_return_qty: 2 }))).toBe("");
  });
});

describe("S7g migration: line quantity CHECK (BR89, BR90)", () => {
  test("a signed whole FG quantity is accepted", async () => {
    const f = await fixtures();
    const importId = await insertImport();
    await insertImportOutlet(importId, f.outlet);
    await insertImportOutlet(importId, f.outletTwo);
    expect(await refused(() => insertImportLine(importId, f.outlet, f.fg, "FG", 3))).toBe("");
    expect(await refused(() => insertImportLine(importId, f.outletTwo, f.fg, "FG", -2))).toBe("");
  });

  test("zero, a fraction, and an RM item are refused by item_stock_sales_import_lines_qty_check", async () => {
    const f = await fixtures();
    const importId = await insertImport();
    await insertImportOutlet(importId, f.outlet);
    expect(await refused(() => insertImportLine(importId, f.outlet, f.fg, "FG", 0))).toContain("item_stock_sales_import_lines_qty_check");
    expect(await refused(() => insertImportLine(importId, f.outlet, f.fg, "FG", "1.5"))).toContain("item_stock_sales_import_lines_qty_check");
    expect(await refused(() => insertImportLine(importId, f.outlet, f.rm, "RM", 1))).toContain("item_stock_sales_import_lines_qty_check");
  });

  test("a second line for one import, outlet, and item is refused by its unique key", async () => {
    const f = await fixtures();
    const importId = await insertImport();
    await insertImportOutlet(importId, f.outlet);
    await insertImportLine(importId, f.outlet, f.fg, "FG", 3);
    expect(await refused(() => insertImportLine(importId, f.outlet, f.fg, "FG", 1))).toContain(
      "item_stock_sales_import_lines_import_id_outlet_id_item_id_key",
    );
  });
});

describe("S7g migration: one active import per outlet and sales date (BR92)", () => {
  test("the index is partial: it covers active rows only", async () => {
    const { rows } = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'item_stock_sales_import_outlets_active_key'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain("UNIQUE");
    expect(rows[0]!.indexdef).toContain("(outlet_id, sales_date)");
    expect(rows[0]!.indexdef).toContain("WHERE is_active");
  });

  test("a second ACTIVE row for one outlet and sales date is refused by the partial unique index", async () => {
    const f = await fixtures();
    const first = await insertImport();
    const second = await insertImport();
    await insertImportOutlet(first, f.outlet);
    expect(await refused(() => insertImportOutlet(second, f.outlet))).toContain("item_stock_sales_import_outlets_active_key");
  });

  test("an inactive duplicate is accepted, and so is a new active row after a cancel", async () => {
    const f = await fixtures();
    const first = await insertImport();
    const second = await insertImport();
    const third = await insertImport();
    await insertImportOutlet(first, f.outlet, { is_active: false });
    expect(await refused(() => insertImportOutlet(second, f.outlet))).toBe("");
    // The cancel transaction sets is_active = false; the date is then free again.
    await client.query(`UPDATE "item_stock_sales_import_outlets" SET "is_active" = false WHERE "import_id" = $1`, [second]);
    expect(await refused(() => insertImportOutlet(third, f.outlet))).toBe("");
  });

  test("another outlet or another sales date is accepted", async () => {
    const f = await fixtures();
    const first = await insertImport();
    const otherDate = await insertImport({ sales_date: "2026-12-06" });
    const otherOutlet = await insertImport();
    await insertImportOutlet(first, f.outlet);
    expect(await refused(() => insertImportOutlet(otherDate, f.outlet, { sales_date: "2026-12-06" }))).toBe("");
    expect(await refused(() => insertImportOutlet(otherOutlet, f.outletTwo))).toBe("");
  });

  test("the outlet row copies the sales date of its header: another date is refused by the composite FK", async () => {
    const f = await fixtures();
    const importId = await insertImport();
    expect(await refused(() => insertImportOutlet(importId, f.outlet, { sales_date: "2026-12-06" }))).toContain(
      "item_stock_sales_import_outlets_import_id_sales_date_fkey",
    );
  });
});

describe("S7g migration: movements of a sales import (BR90)", () => {
  test("an outlet GOOD or RETURN movement may name the import", async () => {
    const f = await fixtures();
    const importId = await insertImport();
    expect(await refused(() => insertMovement(f, { sales_import_id: importId }))).toBe("");
    expect(await refused(() => insertMovement(f, { sales_import_id: importId, stock_condition: "RETURN", movement_type: "IN", qty_before: 0, qty_after: 1 }))).toBe("");
  });

  test("a movement at a Warehouse location is refused by item_stock_movements_sales_import_check", async () => {
    const f = await fixtures();
    const importId = await insertImport();
    expect(await refused(() => insertMovement(f, { sales_import_id: importId, warehouse_id: f.warehouse, outlet_id: null }))).toContain(
      "item_stock_movements_sales_import_check",
    );
  });

  test("a movement of a Warehouse location without an import is still accepted", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { warehouse_id: f.warehouse, outlet_id: null }))).toBe("");
  });

  test("a movement that names an import that does not exist is refused by its FK", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { sales_import_id: randomUUID() }))).toContain("item_stock_movements_sales_import_id_fkey");
  });

  test("a movement may name one document link; the import plus a transfer is refused by item_stock_movements_one_document_check", async () => {
    const f = await fixtures();
    const importId = await insertImport();
    const transferId = await insertTransfer(f);
    expect(await refused(() => insertMovement(f, { sales_import_id: importId }))).toBe("");
    expect(await refused(() => insertMovement(f, { stock_transfer_id: transferId }))).toBe("");
    expect(await refused(() => insertMovement(f, { sales_import_id: importId, stock_transfer_id: transferId }))).toContain(
      "item_stock_movements_one_document_check",
    );
  });

  test("the one-document CHECK names sales_import_id in its definition", async () => {
    const { rows } = await client.query<{ def: string }>(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'item_stock_movements_one_document_check'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.def).toContain("sales_import_id");
    expect(rows[0]!.def).toContain("<= 1");
  });
});
