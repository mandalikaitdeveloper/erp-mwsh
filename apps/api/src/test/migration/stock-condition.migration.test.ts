import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/stock-condition.migration.test.ts
// Part 1 reads the catalog of the migrated public schema.
// Part 2 applies the migration SQL to a legacy copy inside one transaction, then rolls back.
const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20261016043000_inventory_stock_condition/migration.sql",
  import.meta.url,
);
const schemaName = `stock_condition_case_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

// Baseline DDL (migrations up to 20261015110000) for the tables that the migration changes.
const LEGACY_DDL = `
  CREATE TYPE "MovementEntityType" AS ENUM ('FG', 'RM');
  CREATE TYPE "MovementType" AS ENUM ('IN', 'OUT', 'CORRECTION');
  CREATE TYPE "WarehouseType" AS ENUM ('FINISH_GOODS', 'RAW_MATERIAL');
  CREATE TABLE "warehouses" (
    "id" TEXT NOT NULL, "slug" VARCHAR(255) NOT NULL, "name" VARCHAR(100) NOT NULL,
    "type" "WarehouseType"[], "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL, "deleted_at" TIMESTAMP(3),
    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
  );
  CREATE UNIQUE INDEX "warehouses_slug_key" ON "warehouses"("slug");
  CREATE TABLE "rm_stocks" (
    "id" SERIAL NOT NULL, "rm_id" VARCHAR(36) NOT NULL, "location_id" VARCHAR(255) NOT NULL,
    "period_month" DATE NOT NULL, "qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "qty_before" DECIMAL(18,2) NOT NULL DEFAULT 0, "updated_by" VARCHAR(100),
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "rm_stocks_pkey" PRIMARY KEY ("id")
  );
  ALTER TABLE "rm_stocks" ADD CONSTRAINT "rm_stocks_rm_id_location_id_period_month_key" UNIQUE ("rm_id", "location_id", "period_month");
  CREATE INDEX "rm_stocks_period_month_location_id_rm_id_idx" ON "rm_stocks"("period_month", "location_id", "rm_id");
  CREATE INDEX "rm_stocks_period_month_rm_id_idx" ON "rm_stocks"("period_month", "rm_id");
  CREATE INDEX "rm_stocks_updated_at_idx" ON "rm_stocks"("updated_at");
  CREATE TABLE "fg_stocks" (
    "id" SERIAL NOT NULL, "fg_id" VARCHAR(36) NOT NULL, "location_id" VARCHAR(255) NOT NULL,
    "period_month" DATE NOT NULL, "qty" INTEGER NOT NULL DEFAULT 0,
    "qty_before" INTEGER NOT NULL DEFAULT 0, "updated_by" VARCHAR(100),
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "fg_stocks_pkey" PRIMARY KEY ("id")
  );
  ALTER TABLE "fg_stocks" ADD CONSTRAINT "fg_stocks_fg_id_location_id_period_month_key" UNIQUE ("fg_id", "location_id", "period_month");
  CREATE INDEX "fg_stocks_period_month_location_id_fg_id_idx" ON "fg_stocks"("period_month", "location_id", "fg_id");
  CREATE INDEX "fg_stocks_period_month_fg_id_idx" ON "fg_stocks"("period_month", "fg_id");
  CREATE INDEX "fg_stocks_updated_at_idx" ON "fg_stocks"("updated_at");
  CREATE TABLE "stock_movements" (
    "id" SERIAL NOT NULL, "entity_type" "MovementEntityType" NOT NULL, "entity_id" VARCHAR(36) NOT NULL,
    "location_id" VARCHAR(255) NOT NULL, "period_month" DATE NOT NULL, "type" "MovementType" NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL, "qty_before" DECIMAL(18,2) NOT NULL, "qty_after" DECIMAL(18,2) NOT NULL,
    "reason" VARCHAR(255) NOT NULL, "correction_of_id" INTEGER, "ref_type" VARCHAR(50), "ref_id" INTEGER,
    "created_by" VARCHAR(100) NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
  );
  CREATE INDEX "stock_movements_entity_type_entity_id_idx" ON "stock_movements"("entity_type", "entity_id");
  CREATE INDEX "stock_movements_entity_type_entity_id_created_at_idx" ON "stock_movements"("entity_type", "entity_id", "created_at");
  CREATE INDEX "stock_movements_entity_type_entity_id_period_month_idx" ON "stock_movements"("entity_type", "entity_id", "period_month");
  CREATE INDEX "stock_movements_location_id_idx" ON "stock_movements"("location_id");
  CREATE INDEX "stock_movements_correction_of_id_idx" ON "stock_movements"("correction_of_id");
  ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_correction_of_id_fkey"
    FOREIGN KEY ("correction_of_id") REFERENCES "stock_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
`;

// Legacy data: two RM locations, several periods, FG in a warehouse and an outlet, legacy movements.
const LEGACY_DATA = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "updated_at") VALUES
    ('wh-rm-1', 'wh-rm-1', 'RM 1', ARRAY['RAW_MATERIAL']::"WarehouseType"[], now()),
    ('wh-rm-2', 'wh-rm-2', 'RM 2', ARRAY['RAW_MATERIAL']::"WarehouseType"[], now()),
    ('wh-fg-1', 'wh-fg-1', 'FG 1', ARRAY['FINISH_GOODS']::"WarehouseType"[], now());
  INSERT INTO "rm_stocks" ("rm_id", "location_id", "period_month", "qty", "qty_before", "updated_by", "updated_at") VALUES
    ('rm-a', 'wh-rm-1', '2026-08-01', 50.25, 0, 'legacy@test.local', now()),
    ('rm-a', 'wh-rm-1', '2026-09-01', 47.10, 50.25, 'legacy@test.local', now()),
    ('rm-a', 'wh-rm-2', '2026-09-01', 20.00, 5.00, 'legacy@test.local', now()),
    ('rm-b', 'wh-rm-1', '2026-09-01', 12.34, 12.34, 'legacy@test.local', now()),
    ('rm-b', 'wh-rm-2', '2026-10-01', 0, 3.50, 'legacy@test.local', now());
  INSERT INTO "fg_stocks" ("fg_id", "location_id", "period_month", "qty", "qty_before", "updated_by", "updated_at") VALUES
    ('fg-x', 'wh-fg-1', '2026-09-01', 50, 40, 'legacy@test.local', now()),
    ('fg-x', 'outlet-1', '2026-09-01', 20, 20, 'legacy@test.local', now()),
    ('fg-x', 'outlet-1', '2026-10-01', 18, 20, 'legacy@test.local', now()),
    ('fg-y', 'outlet-2', '2026-10-01', 7, 0, 'legacy@test.local', now());
  INSERT INTO "stock_movements" ("id", "entity_type", "entity_id", "location_id", "period_month", "type",
    "qty", "qty_before", "qty_after", "reason", "correction_of_id", "ref_type", "ref_id", "created_by") VALUES
    (1, 'RM', 'rm-a', 'wh-rm-1', '2026-08-01', 'IN', 50.25, 0, 50.25, 'Receipt', NULL, 'PURCHASE_ORDER', 41, 'legacy@test.local'),
    (2, 'RM', 'rm-a', 'wh-rm-1', '2026-09-01', 'CORRECTION', 3.15, 50.25, 47.10, 'Koreksi', 1, 'MANUAL', NULL, 'legacy@test.local'),
    (3, 'FG', 'fg-x', 'outlet-1', '2026-10-01', 'OUT', 2, 20, 18, 'Adjust', NULL, NULL, NULL, 'legacy@test.local');
  SELECT setval(pg_get_serial_sequence('stock_movements', 'id'), 3);
`;

type Totals = Array<{ key: string; qty: string; qty_before: string }>;
const RM_TOTALS = `SELECT rm_id || '|' || location_id || '|' || period_month::text AS key,
  SUM(qty)::text AS qty, SUM(qty_before)::text AS qty_before FROM "rm_stocks" GROUP BY 1 ORDER BY 1`;
const FG_TOTALS = `SELECT fg_id || '|' || location_id || '|' || period_month::text AS key,
  SUM(qty)::text AS qty, SUM(qty_before)::text AS qty_before FROM "fg_stocks" GROUP BY 1 ORDER BY 1`;

let savepoint = 0;
async function sqlState(sql: string): Promise<string | null> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    await client.query(sql);
    await client.query(`RELEASE SAVEPOINT ${name}`);
    return null;
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    if (error instanceof Error && "code" in error && typeof error.code === "string") return error.code;
    throw error;
  }
}

const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";
const HASH = "a".repeat(64);

const docInsert = (values: {
  id: string; slug: string; number: string; entity: "RM" | "FG"; from: string; to: string;
  qty: string; key: string; operation?: string; reversalOf?: string | null;
}): string => `
  INSERT INTO "stock_condition_documents" ("id", "slug", "document_number", "entity_type", "entity_id",
    "location_type", "location_id", "operation", "from_condition", "to_condition", "qty", "occurred_on",
    "reason", "posting_group_id", "idempotency_scope", "idempotency_key", "request_hash", "reversal_of_id",
    "created_by", "updated_at")
  VALUES ('${values.id}', '${values.slug}', '${values.number}', '${values.entity}', 'item-1', 'WAREHOUSE', 'wh-1',
    '${values.operation ?? "RECLASSIFY"}', '${values.from}', '${values.to}', ${values.qty}, '2026-10-16', 'Reject',
    gen_random_uuid(), 'FG_REJECT:actor-1', '${values.key}', '${HASH}',
    ${values.reversalOf ? `'${values.reversalOf}'` : "NULL"}, 'actor@test.local', now())`;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

describe("Migration 20261016043000_inventory_stock_condition: public schema", () => {
  test("stock rows, movements, and warehouses carry the new columns with safe defaults", async () => {
    const rows = (await client.query<{ key: string; nullable: string; default_value: string | null }>(`
      SELECT table_name || '.' || column_name AS key, is_nullable AS nullable, column_default AS default_value
      FROM information_schema.columns
      WHERE table_schema = 'public' AND (
            (table_name IN ('rm_stocks', 'fg_stocks', 'stock_movements') AND column_name = 'stock_condition')
         OR (table_name = 'warehouses' AND column_name = 'stock_role')
         OR (table_name = 'stock_movements' AND column_name IN
              ('posting_group_id', 'condition_document_id', 'idempotency_scope', 'idempotency_key', 'request_hash')))
      ORDER BY key`)).rows;
    expect(rows).toEqual([
      { key: "fg_stocks.stock_condition", nullable: "NO", default_value: "'GOOD'::\"StockCondition\"" },
      { key: "rm_stocks.stock_condition", nullable: "NO", default_value: "'GOOD'::\"StockCondition\"" },
      { key: "stock_movements.condition_document_id", nullable: "YES", default_value: null },
      { key: "stock_movements.idempotency_key", nullable: "YES", default_value: null },
      { key: "stock_movements.idempotency_scope", nullable: "YES", default_value: null },
      { key: "stock_movements.posting_group_id", nullable: "YES", default_value: null },
      { key: "stock_movements.request_hash", nullable: "YES", default_value: null },
      { key: "stock_movements.stock_condition", nullable: "NO", default_value: "'GOOD'::\"StockCondition\"" },
      { key: "warehouses.stock_role", nullable: "NO", default_value: "'STANDARD'::\"WarehouseStockRole\"" },
    ]);
  });

  test("balance unique keys include stock_condition and the idempotency key is unique", async () => {
    const rows = (await client.query<{ indexname: string; indexdef: string }>(`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND indexdef LIKE 'CREATE UNIQUE INDEX%'
        AND tablename IN ('rm_stocks', 'fg_stocks', 'stock_movements')
        AND indexname NOT LIKE '%_pkey'
      ORDER BY indexname`)).rows;
    expect(rows.map((row) => row.indexname)).toEqual([
      "fg_stocks_fg_id_location_id_stock_condition_period_month_key",
      "rm_stocks_rm_id_location_id_stock_condition_period_month_key",
      "stock_movements_idempotency_scope_idempotency_key_key",
    ]);
  });

  test("database constraints reject FG HOLD, negative balances, and an invalid QC role", async () => {
    const rows = (await client.query<{ name: string }>(`
      SELECT conname AS name FROM pg_constraint
      WHERE contype = 'c' AND connamespace = 'public'::regnamespace
        AND conrelid::regclass::text IN ('rm_stocks', 'fg_stocks', 'stock_movements', 'warehouses',
          'stock_condition_documents', 'stock_document_attachments')
      ORDER BY conname`)).rows;
    expect(rows.map((row) => row.name)).toEqual([
      "fg_stocks_condition_check",
      "fg_stocks_no_return_check",
      "fg_stocks_qty_nonnegative_check",
      "rm_stocks_no_return_check",
      "rm_stocks_qty_nonnegative_check",
      "stock_condition_documents_conditions_check",
      "stock_condition_documents_fg_condition_check",
      "stock_condition_documents_fg_qty_integer_check",
      "stock_condition_documents_no_return_check",
      "stock_condition_documents_qty_positive_check",
      "stock_condition_documents_reversal_check",
      "stock_condition_documents_version_positive_check",
      "stock_document_attachments_size_check",
      "stock_movements_fg_condition_check",
      "stock_movements_no_return_check",
      "warehouses_in_transit_type_check",
      "warehouses_main_kind_check",
      "warehouses_opname_tolerance_pct_check",
      "warehouses_qc_incoming_type_check",
    ]);
  });
});

describe("Migration 20261016043000_inventory_stock_condition: legacy data", () => {
  test("backfills GOOD, keeps every total, and enforces the condition rules", async () => {
    const migration = await Bun.file(MIGRATION_PATH).text();
    await client.query("BEGIN");
    try {
      await client.query(`CREATE SCHEMA "${schemaName}"`);
      await client.query(`SET LOCAL search_path TO "${schemaName}"`);
      await client.query(LEGACY_DDL);
      await client.query(LEGACY_DATA);
      const rmBefore = (await client.query<Totals[number]>(RM_TOTALS)).rows;
      const fgBefore = (await client.query<Totals[number]>(FG_TOTALS)).rows;

      await client.query(migration);

      // ST-11: totals per item/location/period stay the same; every legacy row becomes GOOD.
      expect((await client.query<Totals[number]>(RM_TOTALS)).rows).toEqual(rmBefore);
      expect((await client.query<Totals[number]>(FG_TOTALS)).rows).toEqual(fgBefore);
      const conditions = (await client.query<{ source: string; condition: string; n: number }>(`
        SELECT 'rm' AS source, stock_condition::text AS condition, COUNT(*)::int AS n FROM "rm_stocks" GROUP BY 2
        UNION ALL SELECT 'fg', stock_condition::text, COUNT(*)::int FROM "fg_stocks" GROUP BY 2
        UNION ALL SELECT 'movement', stock_condition::text, COUNT(*)::int FROM "stock_movements" GROUP BY 2
        ORDER BY 1, 2`)).rows;
      expect(conditions).toEqual([
        { source: "fg", condition: "GOOD", n: 4 },
        { source: "movement", condition: "GOOD", n: 3 },
        { source: "rm", condition: "GOOD", n: 5 },
      ]);

      // Legacy movements keep qty, references, and correction links; new references stay null.
      const movements = (await client.query(`
        SELECT id, qty::text, qty_before::text, qty_after::text, correction_of_id, ref_type, ref_id,
          posting_group_id, condition_document_id, idempotency_scope, idempotency_key, request_hash
        FROM "stock_movements" ORDER BY id`)).rows;
      expect(movements).toEqual([
        { id: 1, qty: "50.25", qty_before: "0.00", qty_after: "50.25", correction_of_id: null, ref_type: "PURCHASE_ORDER", ref_id: 41,
          posting_group_id: null, condition_document_id: null, idempotency_scope: null, idempotency_key: null, request_hash: null },
        { id: 2, qty: "3.15", qty_before: "50.25", qty_after: "47.10", correction_of_id: 1, ref_type: "MANUAL", ref_id: null,
          posting_group_id: null, condition_document_id: null, idempotency_scope: null, idempotency_key: null, request_hash: null },
        { id: 3, qty: "2.00", qty_before: "20.00", qty_after: "18.00", correction_of_id: null, ref_type: null, ref_id: null,
          posting_group_id: null, condition_document_id: null, idempotency_scope: null, idempotency_key: null, request_hash: null },
      ]);
      const roles = (await client.query<{ role: string; n: number }>(
        `SELECT stock_role::text AS role, COUNT(*)::int AS n FROM "warehouses" GROUP BY 1`)).rows;
      expect(roles).toEqual([{ role: "STANDARD", n: 3 }]);

      // ST-01: RM accepts GOOD/HOLD/REJECT for one item, location, and period; the key stays unique.
      expect(await sqlState(`INSERT INTO "rm_stocks" ("rm_id", "location_id", "stock_condition", "period_month", "qty", "updated_at")
        VALUES ('rm-a', 'wh-rm-1', 'HOLD', '2026-09-01', 10, now()), ('rm-a', 'wh-rm-1', 'REJECT', '2026-09-01', 5, now())`)).toBeNull();
      expect(await sqlState(`INSERT INTO "rm_stocks" ("rm_id", "location_id", "stock_condition", "period_month", "qty", "updated_at")
        VALUES ('rm-a', 'wh-rm-1', 'GOOD', '2026-09-01', 1, now())`)).toBe(UNIQUE_VIOLATION);

      // ST-01: FG accepts REJECT and the database rejects HOLD.
      expect(await sqlState(`INSERT INTO "fg_stocks" ("fg_id", "location_id", "stock_condition", "period_month", "qty", "updated_at")
        VALUES ('fg-x', 'outlet-1', 'REJECT', '2026-10-01', 2, now())`)).toBeNull();
      expect(await sqlState(`INSERT INTO "fg_stocks" ("fg_id", "location_id", "stock_condition", "period_month", "qty", "updated_at")
        VALUES ('fg-x', 'wh-fg-1', 'HOLD', '2026-09-01', 1, now())`)).toBe(CHECK_VIOLATION);
      expect(await sqlState(`INSERT INTO "stock_movements" ("entity_type", "entity_id", "location_id", "period_month", "type",
        "qty", "qty_before", "qty_after", "reason", "created_by", "stock_condition")
        VALUES ('FG', 'fg-x', 'wh-fg-1', '2026-09-01', 'IN', 1, 0, 1, 'Hold', 'actor@test.local', 'HOLD')`)).toBe(CHECK_VIOLATION);

      // Balances cannot become negative.
      expect(await sqlState(`UPDATE "rm_stocks" SET qty = -0.01 WHERE rm_id = 'rm-b' AND period_month = '2026-09-01'`)).toBe(CHECK_VIOLATION);
      expect(await sqlState(`UPDATE "fg_stocks" SET qty = -1 WHERE fg_id = 'fg-y'`)).toBe(CHECK_VIOLATION);

      // Step 3b: two movements with the same scope and key are rejected; legacy null keys stay allowed.
      const movementWithKey = (key: string): string => `INSERT INTO "stock_movements" ("entity_type", "entity_id", "location_id",
        "period_month", "type", "qty", "qty_before", "qty_after", "reason", "created_by",
        "idempotency_scope", "idempotency_key", "request_hash")
        VALUES ('RM', 'rm-a', 'wh-rm-1', '2026-10-01', 'IN', 5, 0, 5, 'Adjust', 'actor@test.local',
        'RM_STOCK_ADJUST:actor-1', '${key}', '${HASH}')`;
      expect(await sqlState(movementWithKey(UUID_A))).toBeNull();
      expect(await sqlState(movementWithKey(UUID_A))).toBe(UNIQUE_VIOLATION);
      expect(await sqlState(movementWithKey(UUID_B))).toBeNull();
      expect(await sqlState(`INSERT INTO "stock_movements" ("entity_type", "entity_id", "location_id", "period_month", "type",
        "qty", "qty_before", "qty_after", "reason", "created_by")
        VALUES ('RM', 'rm-a', 'wh-rm-1', '2026-10-01', 'IN', 1, 0, 1, 'Legacy', 'actor@test.local'),
               ('RM', 'rm-a', 'wh-rm-1', '2026-10-01', 'IN', 1, 1, 2, 'Legacy', 'actor@test.local')`)).toBeNull();

      // QC_INCOMING requires the RAW_MATERIAL type.
      expect(await sqlState(`INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at")
        VALUES ('wh-qc-fg', 'wh-qc-fg', 'QC FG', ARRAY['FINISH_GOODS']::"WarehouseType"[], 'QC_INCOMING', now())`)).toBe(CHECK_VIOLATION);
      expect(await sqlState(`INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at")
        VALUES ('wh-qc-rm', 'wh-qc-rm', 'QC RM', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now())`)).toBeNull();

      // Condition documents: FG HOLD, zero qty, FG fractions, and a second reversal are rejected.
      const DOC_1 = "33333333-3333-4333-8333-333333333333";
      expect(await sqlState(docInsert({ id: DOC_1, slug: "doc-1", number: "SCD-1", entity: "FG", from: "GOOD", to: "REJECT", qty: "3", key: UUID_A }))).toBeNull();
      expect(await sqlState(docInsert({ id: "44444444-4444-4444-8444-444444444444", slug: "doc-2", number: "SCD-2", entity: "FG", from: "GOOD", to: "HOLD", qty: "3", key: UUID_B }))).toBe(CHECK_VIOLATION);
      expect(await sqlState(docInsert({ id: "55555555-5555-4555-8555-555555555555", slug: "doc-3", number: "SCD-3", entity: "FG", from: "GOOD", to: "REJECT", qty: "1.5", key: UUID_B }))).toBe(CHECK_VIOLATION);
      expect(await sqlState(docInsert({ id: "66666666-6666-4666-8666-666666666666", slug: "doc-4", number: "SCD-4", entity: "RM", from: "GOOD", to: "REJECT", qty: "0", key: UUID_B }))).toBe(CHECK_VIOLATION);
      expect(await sqlState(docInsert({ id: "77777777-7777-4777-8777-777777777777", slug: "doc-5", number: "SCD-5", entity: "RM", from: "GOOD", to: "GOOD", qty: "1", key: UUID_B }))).toBe(CHECK_VIOLATION);
      expect(await sqlState(docInsert({ id: "88888888-8888-4888-8888-888888888888", slug: "doc-6", number: "SCD-6", entity: "FG", from: "GOOD", to: "REJECT", qty: "3", key: UUID_A }))).toBe(UNIQUE_VIOLATION);
      expect(await sqlState(docInsert({ id: "77777777-0000-4777-8777-777777777777", slug: "doc-5b", number: "SCD-5B", entity: "FG", from: "REJECT", to: "GOOD", qty: "1", key: UUID_B, operation: "REVERSAL" }))).toBe(CHECK_VIOLATION);
      const REVERSAL = "99999999-9999-4999-8999-999999999999";
      expect(await sqlState(docInsert({ id: REVERSAL, slug: "doc-7", number: "SCD-7", entity: "FG", from: "REJECT", to: "GOOD", qty: "3", key: UUID_B, operation: "REVERSAL", reversalOf: DOC_1 }))).toBeNull();
      expect(await sqlState(docInsert({ id: "aaaaaaaa-9999-4999-8999-999999999999", slug: "doc-8", number: "SCD-8", entity: "FG", from: "REJECT", to: "GOOD", qty: "3", key: "bbbbbbbb-9999-4999-8999-999999999999", operation: "REVERSAL", reversalOf: DOC_1 }))).toBe(UNIQUE_VIOLATION);

      // Movements and attachments reference the document; an attachment over 50 MiB is rejected.
      expect(await sqlState(`INSERT INTO "stock_movements" ("entity_type", "entity_id", "location_id", "period_month", "type",
        "qty", "qty_before", "qty_after", "reason", "created_by", "stock_condition", "posting_group_id", "condition_document_id")
        VALUES ('FG', 'fg-x', 'wh-fg-1', '2026-10-01', 'IN', 3, 0, 3, 'Reject', 'actor@test.local', 'REJECT', gen_random_uuid(), '${DOC_1}')`)).toBeNull();
      const attachment = (slug: string, size: number, key: string): string => `INSERT INTO "stock_document_attachments"
        ("id", "slug", "document_id", "title", "file_key", "original_name", "mime_type", "size_bytes", "uploaded_by",
         "idempotency_key", "request_hash")
        VALUES (gen_random_uuid(), '${slug}', '${DOC_1}', 'Foto', 'stock-documents/${slug}', 'foto.png', 'image/png', ${size},
         'actor@test.local', '${key}', '${HASH}')`;
      expect(await sqlState(attachment("att-1", 52_428_800, UUID_A))).toBeNull();
      expect(await sqlState(attachment("att-2", 52_428_801, UUID_B))).toBe(CHECK_VIOLATION);
      expect(await sqlState(attachment("att-3", 10, UUID_A))).toBe(UNIQUE_VIOLATION);
    } finally {
      await client.query("ROLLBACK");
    }
  });
});

describe("Migration 20261016050000_stock_condition_indexes: public schema (SEC-BE-08/09)", () => {
  test("location lookups and occurred_on filters have indexes", async () => {
    const rows = (await client.query<{ tablename: string; indexname: string; indexdef: string }>(`
      SELECT tablename, indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename IN ('rm_stocks', 'fg_stocks', 'stock_movements', 'stock_condition_documents')
    `)).rows;
    const startsWith = (table: string, columns: string) =>
      rows.some((row) => row.tablename === table && row.indexdef.includes(`USING btree (${columns}`));
    expect(startsWith("rm_stocks", "location_id")).toBe(true);
    expect(startsWith("fg_stocks", "location_id")).toBe(true);
    expect(startsWith("stock_movements", "location_id")).toBe(true);
    expect(rows.some((row) => row.indexname === "stock_condition_documents_occurred_on_idx")).toBe(true);
    expect(rows.some((row) => row.indexname === "stock_condition_documents_entity_type_occurred_on_idx")).toBe(true);
  });
});
