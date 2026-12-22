import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-s12f.migration.test.ts
// Covers 20261221150000_item_s12f_history and 20261221150100_item_s12f_english_names
// (item release data.md → §9, §10; README BR30–BR33, BR36–BR38, AC58 part 1, AC60, AC62, AC66, AB9).
// The catalog tests run on the real migrated tables. Data tests run in one transaction that rolls back (L021).
// The rename test runs the rename SQL on a scratch schema of copies that hold rows (L483). The target must be a `_test` database.
const HISTORY_SQL = new URL("../../../prisma/migrations/20261221150000_item_s12f_history/migration.sql", import.meta.url);
const NAMES_SQL = new URL("../../../prisma/migrations/20261221150100_item_s12f_english_names/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item S12f migration test needs a _test database");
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

async function insertRow(table: string, row: Record<string, unknown>): Promise<void> {
  const columns = Object.keys(row);
  await client.query(
    `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(",")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(",")})`,
    columns.map((column) => row[column]),
  );
}

async function names(sql: string, params: unknown[] = []): Promise<string[]> {
  return (await client.query<{ name: string }>(sql, params)).rows.map((row) => row.name);
}

// Every catalog name of schema public that the N0 query reads: columns (index attributes included), enum values,
// functions, triggers, relations, and constraints.
const PUBLIC_CATALOG_NAMES = `
  SELECT a.attname::text AS name FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND a.attnum > 0 AND NOT a.attisdropped
  UNION ALL SELECT e.enumlabel::text FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public'
  UNION ALL SELECT p.proname::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
  UNION ALL SELECT g.tgname::text FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT g.tgisinternal
  UNION ALL SELECT c.relname::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'
  UNION ALL SELECT k.conname::text FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace WHERE n.nspname = 'public'`;

/** PostgreSQL 18 and later name each NOT NULL constraint; CI runs postgres:16, which has none. */
async function serverHasNamedNotNull(): Promise<boolean> {
  const { rows } = await client.query<{ v: string }>("SELECT current_setting('server_version_num') AS v");
  return Number(rows[0]!.v) >= 180000;
}

async function fixtures() {
  const suffix = randomUUID().slice(0, 8);
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s12f-unit-${suffix}`]);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987654) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s12f-cat-${suffix}`]);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [`S12F-FG-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
  );
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'S12f Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`s12f-wh-${suffix}`],
  );
  const outlet = await client.query<{ id: string }>(
    `INSERT INTO "outlets" ("id","slug","code","name","updated_at") VALUES (gen_random_uuid()::text,$1,$2,'S12f Outlet',now()) RETURNING id`,
    [`s12f-outlet-${suffix}`, `S12F-${suffix}`],
  );
  return { fg: fg.rows[0]!.id, warehouse: warehouse.rows[0]!.id, outlet: outlet.rows[0]!.id };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

function historyMovement(f: Fixtures, o: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: Math.floor(Math.random() * 1_000_000_000),
    item_id: f.fg,
    item_type: "FG",
    source_type: "FG",
    warehouse_id: f.warehouse,
    outlet_id: null,
    stock_condition: "GOOD",
    movement_type: "IN",
    qty: 5,
    qty_before: 0,
    qty_after: 5,
    reason: "S12f test",
    period_month: "2026-12-01",
    actor: "s12f@test.local",
    ...o,
  };
}

function historySnapshot(f: Fixtures, o: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: randomUUID(),
    source_type: "FG",
    source_id: Math.floor(Math.random() * 1_000_000_000),
    item_id: f.fg,
    item_type: "FG",
    warehouse_id: f.warehouse,
    outlet_id: null,
    stock_condition: "GOOD",
    period_month: "2026-11-01",
    qty: 5,
    qty_before: 0,
    ...o,
  };
}

describe("S12f history tables (BR30, BR31, D13)", () => {
  test("a history movement with one location is accepted", async () => {
    const f = await fixtures();
    expect(await refused(() => insertRow("item_stock_history_movements", historyMovement(f)))).toBe("");
    expect(await refused(() => insertRow("item_stock_history_movements", historyMovement(f, { warehouse_id: null, outlet_id: f.outlet })))).toBe("");
  });

  test("a history movement with both or neither of warehouse_id and outlet_id fails the location CHECK", async () => {
    const f = await fixtures();
    const both = await refused(() => insertRow("item_stock_history_movements", historyMovement(f, { outlet_id: f.outlet })));
    const neither = await refused(() => insertRow("item_stock_history_movements", historyMovement(f, { warehouse_id: null })));
    expect(both).toContain("item_stock_history_movements_one_location_check");
    expect(neither).toContain("item_stock_history_movements_one_location_check");
  });

  test("a history snapshot with both or neither of warehouse_id and outlet_id fails the location CHECK", async () => {
    const f = await fixtures();
    expect(await refused(() => insertRow("item_stock_history_snapshots", historySnapshot(f)))).toBe("");
    const both = await refused(() => insertRow("item_stock_history_snapshots", historySnapshot(f, { outlet_id: f.outlet })));
    const neither = await refused(() => insertRow("item_stock_history_snapshots", historySnapshot(f, { warehouse_id: null })));
    expect(both).toContain("item_stock_history_snapshots_one_location_check");
    expect(neither).toContain("item_stock_history_snapshots_one_location_check");
  });

  test("the snapshot source key is unique per source type and source id", async () => {
    const f = await fixtures();
    await insertRow("item_stock_history_snapshots", historySnapshot(f, { source_id: 424242 }));
    const second = await refused(() => insertRow("item_stock_history_snapshots", historySnapshot(f, { source_id: 424242 })));
    expect(second).toContain("item_stock_history_snapshots_source_type_source_id_key");
  });

  test("the receipt CHECK allows at most one of the three movement columns", async () => {
    const definition = await client.query<{ def: string }>(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'purchase_receipt_items_movement_one_check'`,
    );
    expect(definition.rows).toHaveLength(1);
    const def = definition.rows[0]!.def;
    expect(def).toContain("stock_movement_id");
    expect(def).toContain("item_stock_movement_id");
    expect(def).toContain("item_stock_history_movement_id");
    expect(def).toMatch(/<= 1/);
  });

  test("purchase_receipt_items has the history movement column with a unique index and an FK", async () => {
    const column = await names(
      `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'purchase_receipt_items' AND column_name = 'item_stock_history_movement_id'`,
    );
    expect(column).toEqual(["item_stock_history_movement_id"]);
    expect(await names(`SELECT indexname AS name FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'purchase_receipt_items_item_stock_history_movement_id_key'`)).toHaveLength(1);
    expect(await names(`SELECT conname AS name FROM pg_constraint WHERE conname = 'purchase_receipt_items_item_stock_history_movement_id_fkey'`)).toHaveLength(1);
  });

  test("stock_opnames.stock_domain defaults to ITEM", async () => {
    const result = await client.query<{ column_default: string }>(
      `SELECT column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'stock_opnames' AND column_name = 'stock_domain'`,
    );
    expect(result.rows[0]!.column_default).toContain("'ITEM'");
  });
});

describe("S12f English names (BR36, AC66, AC58 part 1)", () => {
  test("AC66: stock_opnames has the pic names and none of the old pj names", async () => {
    expect(await names(`SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'stock_opnames' AND column_name = 'pic_account_id'`)).toHaveLength(1);
    expect(await names(`SELECT indexname AS name FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'stock_opnames' AND indexname = 'stock_opnames_pic_account_id_idx'`)).toHaveLength(1);
    expect(await names(`SELECT conname AS name FROM pg_constraint WHERE conrelid = 'public.stock_opnames'::regclass AND contype = 'f' AND conname = 'stock_opnames_pic_account_id_fkey'`)).toHaveLength(1);
    expect(await names(`SELECT conname AS name FROM pg_constraint WHERE conrelid = 'public.stock_opnames'::regclass AND conname = 'stock_opnames_pic_account_id_not_null'`)).toHaveLength(
      (await serverHasNamedNotNull()) ? 1 : 0,
    );
    // The index attribute is the column name of the index relation.
    expect(
      await names(
        `SELECT a.attname::text AS name FROM pg_attribute a WHERE a.attrelid = 'public.stock_opnames_pic_account_id_idx'::regclass AND a.attnum > 0 AND NOT a.attisdropped`,
      ),
    ).toEqual(["pic_account_id"]);
    const old = (await names(PUBLIC_CATALOG_NAMES)).filter((name) => /(^|_)pj(_|$)/.test(name));
    expect(old).toEqual([]);
  });

  test("AC58 part 1: no catalog name of schema public has sj_ or SURAT_JALAN, index attributes included", async () => {
    const found = (await names(PUBLIC_CATALOG_NAMES)).filter((name) => /(^|_)sj_|surat_jalan/i.test(name));
    expect(found).toEqual([]);
    expect(await names(`SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'qc_incomings' AND column_name = 'delivery_note_number'`)).toHaveLength(1);
    const qcIndexAttributes = await names(
      `SELECT a.attname::text AS name FROM pg_attribute a WHERE a.attrelid IN ('public.qc_incomings_delivery_note_date_idx'::regclass, 'public.qc_incomings_delivery_note_number_trgm_idx'::regclass) AND a.attnum > 0 AND NOT a.attisdropped ORDER BY 1`,
    );
    expect(qcIndexAttributes).toEqual(["delivery_note_date", "delivery_note_number"]);
  });

  test("AB9: the rename SQL keeps every value (run on a scratch schema that holds rows)", async () => {
    const schema = `s12f_rename_${process.pid}_${Date.now()}`;
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET LOCAL search_path TO "${schema}"`);
    // The state before the rename: the pj names on stock_opnames, the sj index attributes of the port on qc_incomings.
    await client.query(`
      CREATE TABLE "accounts" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "stock_opnames" ("id" INTEGER PRIMARY KEY, "pj_account_id" TEXT NOT NULL);
      ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_pj_account_id_fkey" FOREIGN KEY ("pj_account_id") REFERENCES "accounts"("id");
      CREATE INDEX "stock_opnames_pj_account_id_idx" ON "stock_opnames"("pj_account_id");
      CREATE TABLE "qc_incomings" ("id" INTEGER PRIMARY KEY, "delivery_note_date" DATE, "delivery_note_number" TEXT);
      CREATE INDEX "qc_incomings_delivery_note_date_idx" ON "qc_incomings"("delivery_note_date");
      CREATE INDEX "qc_incomings_delivery_note_number_trgm_idx" ON "qc_incomings"("delivery_note_number");
      ALTER TABLE "qc_incomings_delivery_note_date_idx" RENAME COLUMN "delivery_note_date" TO "sj_date";
      ALTER TABLE "qc_incomings_delivery_note_number_trgm_idx" RENAME COLUMN "delivery_note_number" TO "sj_number";
      INSERT INTO "accounts" ("id") VALUES ('a-1'), ('a-2');
      INSERT INTO "stock_opnames" ("id","pj_account_id") VALUES (1,'a-1'), (2,'a-2'), (3,'a-1');
      INSERT INTO "qc_incomings" ("id","delivery_note_date","delivery_note_number") VALUES (1,'2026-12-01','SJ-001');
    `);
    const before = (await client.query(`SELECT id, pj_account_id AS account_id FROM "stock_opnames" ORDER BY id`)).rows;
    expect(before).toHaveLength(3);

    await client.query(await Bun.file(NAMES_SQL).text());

    const after = (await client.query(`SELECT id, pic_account_id AS account_id FROM "stock_opnames" ORDER BY id`)).rows;
    expect(after).toEqual(before);
    const attributes = await names(
      `SELECT a.attname::text AS name FROM pg_attribute a WHERE a.attrelid IN ('stock_opnames_pic_account_id_idx'::regclass, 'qc_incomings_delivery_note_date_idx'::regclass, 'qc_incomings_delivery_note_number_trgm_idx'::regclass) AND a.attnum > 0 ORDER BY 1`,
    );
    expect(attributes).toEqual(["delivery_note_date", "delivery_note_number", "pic_account_id"]);
    expect(await names(`SELECT conname AS name FROM pg_constraint WHERE conrelid = 'stock_opnames'::regclass AND conname ~ '_(pic|pj)_account_id_' ORDER BY 1`)).toEqual(
      (await serverHasNamedNotNull())
        ? ["stock_opnames_pic_account_id_fkey", "stock_opnames_pic_account_id_not_null"]
        : ["stock_opnames_pic_account_id_fkey"],
    );
  });

  // PostgreSQL before 18 has no named NOT NULL constraint (CI runs postgres:16). The scratch column names its NOT NULL
  // constraint otherwise, so the stock_opnames_pj_account_id_not_null rename has nothing to rename there.
  test("AB9: the rename SQL runs when stock_opnames has no stock_opnames_pj_account_id_not_null constraint (PostgreSQL before 18)", async () => {
    const schema = `s12f_rename_pre18_${process.pid}_${Date.now()}`;
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET LOCAL search_path TO "${schema}"`);
    await client.query(`
      CREATE TABLE "accounts" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "stock_opnames" ("id" INTEGER PRIMARY KEY, "pj_account_id" TEXT CONSTRAINT "pre18_pj_required" NOT NULL);
      ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_pj_account_id_fkey" FOREIGN KEY ("pj_account_id") REFERENCES "accounts"("id");
      CREATE INDEX "stock_opnames_pj_account_id_idx" ON "stock_opnames"("pj_account_id");
      CREATE TABLE "qc_incomings" ("id" INTEGER PRIMARY KEY, "delivery_note_date" DATE, "delivery_note_number" TEXT);
      CREATE INDEX "qc_incomings_delivery_note_date_idx" ON "qc_incomings"("delivery_note_date");
      CREATE INDEX "qc_incomings_delivery_note_number_trgm_idx" ON "qc_incomings"("delivery_note_number");
      ALTER TABLE "qc_incomings_delivery_note_date_idx" RENAME COLUMN "delivery_note_date" TO "sj_date";
      ALTER TABLE "qc_incomings_delivery_note_number_trgm_idx" RENAME COLUMN "delivery_note_number" TO "sj_number";
      INSERT INTO "accounts" ("id") VALUES ('a-1');
      INSERT INTO "stock_opnames" ("id","pj_account_id") VALUES (1,'a-1');
    `);

    const error = await refused(async () => client.query(await Bun.file(NAMES_SQL).text()));

    expect(error).toBe("");
    expect((await client.query(`SELECT id, pic_account_id AS account_id FROM "stock_opnames"`)).rows).toEqual([{ id: 1, account_id: "a-1" }]);
    const attributes = await names(
      `SELECT a.attname::text AS name FROM pg_attribute a WHERE a.attrelid IN ('stock_opnames_pic_account_id_idx'::regclass, 'qc_incomings_delivery_note_date_idx'::regclass, 'qc_incomings_delivery_note_number_trgm_idx'::regclass) AND a.attnum > 0 ORDER BY 1`,
    );
    expect(attributes).toEqual(["delivery_note_date", "delivery_note_number", "pic_account_id"]);
    // PostgreSQL before 18 stores no pg_constraint row for a NOT NULL, named or not.
    expect(await names(`SELECT conname AS name FROM pg_constraint WHERE conrelid = 'stock_opnames'::regclass AND conname ~ '(_(pic|pj)_account_id_|pre18)' ORDER BY 1`)).toEqual(
      (await serverHasNamedNotNull()) ? ["pre18_pj_required", "stock_opnames_pic_account_id_fkey"] : ["stock_opnames_pic_account_id_fkey"],
    );
    const notNull = await client.query(`SELECT a.attnotnull FROM pg_attribute a WHERE a.attrelid = 'stock_opnames'::regclass AND a.attname = 'pic_account_id'`);
    expect(notNull.rows).toEqual([{ attnotnull: true }]);
  });

  test("the rename migration holds only RENAME statements (BR36, AB9)", async () => {
    const sql = (await Bun.file(NAMES_SQL).text())
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join(" ");
    const alters = sql.match(/ALTER\s+(TABLE|INDEX)[^;]*;/gi) ?? [];
    // 7 renames: column, index, FK, the guarded NOT NULL constraint, and 3 index attributes.
    expect(alters).toHaveLength(7);
    for (const statement of alters) expect(statement).toMatch(/\bRENAME\b/);
    expect(sql).not.toMatch(/\bDROP\b|\bADD\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b|\bCREATE\b/i);
  });
});

describe("S12f keeps roles and legacy tables (BR37, BR38, AC60, AC62)", () => {
  test("AC60: a role keeps qc:penyerahan:read and warehouse:opname:read; no S12f SQL touches roles or permissions", async () => {
    const suffix = randomUUID().slice(0, 8);
    const division = await client.query<{ id: string }>(`INSERT INTO "divisions" ("id","slug","name","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`, [`s12f-d-${suffix}`]);
    const position = await client.query<{ id: string }>(`INSERT INTO "positions" ("id","slug","name","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`, [`s12f-p-${suffix}`]);
    await client.query(
      `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at") VALUES (gen_random_uuid()::text,$1,$2,$3,ARRAY['qc:penyerahan:read','warehouse:opname:read'],now())`,
      [`s12f-r-${suffix}`, division.rows[0]!.id, position.rows[0]!.id],
    );
    const role = await client.query<{ permissions: string[] }>(`SELECT permissions FROM "roles" WHERE slug = $1`, [`s12f-r-${suffix}`]);
    expect(role.rows[0]!.permissions).toEqual(["qc:penyerahan:read", "warehouse:opname:read"]);
    for (const url of [HISTORY_SQL, NAMES_SQL]) {
      const sql = await Bun.file(url).text();
      expect(sql).not.toMatch(/"roles"|"role_permissions"|"permissions"/);
    }
  });

  // The backup table fg_recipe_items_bak_20261123_shr exists only in the mandalika clone, not in this test database.
  // The 374 and 59 row counts are checked on the clone by the orchestrator; here the SQL text and the legacy table are checked.
  test("AC62: the legacy table still exists; no S12f SQL drops, truncates, or deletes a table or either legacy table", async () => {
    const tables = await names(
      `SELECT c.relname::text AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'finish_goods'`,
    );
    expect(tables).toEqual(["finish_goods"]);
    for (const url of [HISTORY_SQL, NAMES_SQL]) {
      const sql = await Bun.file(url).text();
      expect(sql).not.toMatch(/DROP\s+TABLE|TRUNCATE|DELETE\s+FROM/i);
      expect(sql).not.toMatch(/finish_goods|fg_recipe_items_bak_20261123_shr/);
    }
  });
});

describe("S12f history migration keeps hand-written objects (D01)", () => {
  test("the five hand-written indexes still exist", async () => {
    const indexes = await names(
      `SELECT indexname AS name FROM pg_indexes WHERE schemaname = 'public' AND indexname = ANY($1::text[]) ORDER BY 1`,
      [
        [
          "item_stock_sales_import_outlets_active_key",
          "notifications_account_id_category_unread_idx",
          "prqc_reject_replace_one_per_followup",
          "prqc_reject_replace_reversal_one_per_followup",
          "stock_opnames_one_active_per_warehouse",
        ],
      ],
    );
    expect(indexes).toHaveLength(5);
  });
});
