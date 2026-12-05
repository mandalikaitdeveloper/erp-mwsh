import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client, DatabaseError } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/forecast-warehouse-safety-scopes.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
// Covers AC13 and BR3 of docs/plans/2026-12-05-forecast-percentage-settings.md (data.md → Migrations).
// Migration 1 adds the six scope columns and the CHECKs; migration 2 (contract final) drops the old column.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261205063321_forecast_warehouse_safety_scopes/migration.sql",
  import.meta.url,
);
const MIGRATION_DROP_OLD = new URL(
  "../../../prisma/migrations/20261205102910_forecast_drop_global_warehouse_safety/migration.sql",
  import.meta.url,
);
const OLD_COLUMN_MIGRATION = new URL(
  "../../../prisma/migrations/20261110090000_forecast_warehouse_safety_stock_percentage/migration.sql",
  import.meta.url,
);

const SCOPE_COLUMNS = [
  "warehouse_safety_top6_percentage",
  "warehouse_safety_top6_sales_window_months",
  "warehouse_safety_top6_application_months",
  "warehouse_safety_others_percentage",
  "warehouse_safety_others_sales_window_months",
  "warehouse_safety_others_application_months",
] as const;
const CHECK_NAMES = [
  "fs_wsafety_others_months_check",
  "fs_wsafety_others_pct_check",
  "fs_wsafety_others_window_check",
  "fs_wsafety_top6_months_check",
  "fs_wsafety_top6_pct_check",
  "fs_wsafety_top6_window_check",
];

const schemaName = `test_forecast_wss_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });
let oldColumnAfterMigration1: Array<{ warehouse_safety_stock_percentage: number }> = [];

type Violation = { code: string | null; constraint: string | null };

const violation = async (action: Promise<unknown>): Promise<Violation | null> => {
  try {
    await action;
    return null;
  } catch (error) {
    if (error instanceof DatabaseError) return { code: error.code ?? null, constraint: error.constraint ?? null };
    throw error;
  }
};

const setColumn = (column: (typeof SCOPE_COLUMNS)[number], value: number) =>
  client.query(`UPDATE "forecast_settings" SET "${column}" = $1 WHERE "id" = 1`, [value]);

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  // A copy of the real migrated table (L021, L096). The real table has no old column any more, so the copy
  // drops the six scope columns and adds the old column back with its original migration SQL: the singleton
  // has the pre-migration shape. INCLUDING DEFAULTS copies no CHECK, so the CHECK names below come only
  // from the migrations. The old column keeps its test value p 20.
  await client.query(`CREATE TABLE "forecast_settings" (LIKE public."forecast_settings" INCLUDING DEFAULTS)`);
  await client.query(`ALTER TABLE "forecast_settings" ${SCOPE_COLUMNS.map((column) => `DROP COLUMN IF EXISTS "${column}"`).join(", ")}`);
  await client.query(await Bun.file(OLD_COLUMN_MIGRATION).text());
  await client.query(
    `INSERT INTO "forecast_settings" ("id", "updated_at", "warehouse_safety_stock_percentage") VALUES (1, CURRENT_TIMESTAMP, 20)`,
  );
  await client.query(await Bun.file(MIGRATION).text());
  // The state after migration 1 and before migration 2: the old column is still there.
  const afterMigration1 = await client.query<{ warehouse_safety_stock_percentage: number }>(
    `SELECT "warehouse_safety_stock_percentage" FROM "forecast_settings" WHERE "id" = 1`,
  );
  oldColumnAfterMigration1 = afterMigration1.rows;
  await client.query(await Bun.file(MIGRATION_DROP_OLD).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("20261205063321_forecast_warehouse_safety_scopes", () => {
  test("AC13: gives both scopes the old percentage 20, sales window 1, and months 6 and 3", async () => {
    const { rows } = await client.query<Record<(typeof SCOPE_COLUMNS)[number], number>>(
      `SELECT ${SCOPE_COLUMNS.map((column) => `"${column}"`).join(", ")} FROM "forecast_settings" WHERE "id" = 1`,
    );

    expect(rows).toEqual([
      {
        warehouse_safety_top6_percentage: 20,
        warehouse_safety_top6_sales_window_months: 1,
        warehouse_safety_top6_application_months: 6,
        warehouse_safety_others_percentage: 20,
        warehouse_safety_others_sales_window_months: 1,
        warehouse_safety_others_application_months: 3,
      },
    ]);
  });

  test("migration 1 keeps the old column and its value; migration 2 drops the column and its CHECK", async () => {
    expect(oldColumnAfterMigration1).toEqual([{ warehouse_safety_stock_percentage: 20 }]);

    const column = await client.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'forecast_settings' AND column_name = 'warehouse_safety_stock_percentage'`,
      [schemaName],
    );
    expect(column.rows).toEqual([]);
    const check = await client.query(
      `SELECT 1 FROM pg_constraint
        WHERE conrelid = '"${schemaName}"."forecast_settings"'::regclass
          AND conname = 'forecast_settings_warehouse_safety_stock_percentage_check'`,
    );
    expect(check.rows).toEqual([]);
  });

  test("adds the six named CHECK constraints", async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint
        WHERE conrelid = '"${schemaName}"."forecast_settings"'::regclass AND contype = 'c' AND conname LIKE 'fs\\_wsafety\\_%'
        ORDER BY conname`,
    );

    expect(rows.map((row) => row.conname)).toEqual(CHECK_NAMES);
  });

  test("rejects a percentage outside 0 to 70 in steps of 10, per scope", async () => {
    expect(await violation(setColumn("warehouse_safety_top6_percentage", 35))).toEqual({ code: "23514", constraint: "fs_wsafety_top6_pct_check" });
    expect(await violation(setColumn("warehouse_safety_top6_percentage", 80))).toEqual({ code: "23514", constraint: "fs_wsafety_top6_pct_check" });
    expect(await violation(setColumn("warehouse_safety_others_percentage", 75))).toEqual({ code: "23514", constraint: "fs_wsafety_others_pct_check" });
    expect(await violation(setColumn("warehouse_safety_others_percentage", -10))).toEqual({ code: "23514", constraint: "fs_wsafety_others_pct_check" });
  });

  test("rejects a sales window of 0 or 13, per scope", async () => {
    expect(await violation(setColumn("warehouse_safety_top6_sales_window_months", 0))).toEqual({ code: "23514", constraint: "fs_wsafety_top6_window_check" });
    expect(await violation(setColumn("warehouse_safety_top6_sales_window_months", 13))).toEqual({ code: "23514", constraint: "fs_wsafety_top6_window_check" });
    expect(await violation(setColumn("warehouse_safety_others_sales_window_months", 0))).toEqual({ code: "23514", constraint: "fs_wsafety_others_window_check" });
    expect(await violation(setColumn("warehouse_safety_others_sales_window_months", 13))).toEqual({ code: "23514", constraint: "fs_wsafety_others_window_check" });
  });

  test("rejects application months of 0 or 13, per scope", async () => {
    expect(await violation(setColumn("warehouse_safety_top6_application_months", 0))).toEqual({ code: "23514", constraint: "fs_wsafety_top6_months_check" });
    expect(await violation(setColumn("warehouse_safety_top6_application_months", 13))).toEqual({ code: "23514", constraint: "fs_wsafety_top6_months_check" });
    expect(await violation(setColumn("warehouse_safety_others_application_months", 0))).toEqual({ code: "23514", constraint: "fs_wsafety_others_months_check" });
    expect(await violation(setColumn("warehouse_safety_others_application_months", 13))).toEqual({ code: "23514", constraint: "fs_wsafety_others_months_check" });
  });

  test("accepts the limits: percentage 0 and 70, window and months 1 and 12", async () => {
    for (const value of [0, 70]) {
      expect(await violation(setColumn("warehouse_safety_top6_percentage", value))).toBeNull();
      expect(await violation(setColumn("warehouse_safety_others_percentage", value))).toBeNull();
    }
    for (const value of [1, 12]) {
      expect(await violation(setColumn("warehouse_safety_top6_sales_window_months", value))).toBeNull();
      expect(await violation(setColumn("warehouse_safety_top6_application_months", value))).toBeNull();
      expect(await violation(setColumn("warehouse_safety_others_sales_window_months", value))).toBeNull();
      expect(await violation(setColumn("warehouse_safety_others_application_months", value))).toBeNull();
    }
  });
});
