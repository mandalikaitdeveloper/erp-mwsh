import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../../config/env.js";

const MIGRATION = new URL(
  "../../../../prisma/migrations/20260803000000_forecast_settings_grouping/migration.sql",
  import.meta.url,
);

const schemaName = `test_settings_migration_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  // Include `public` so pg_trgm / enum types created there resolve.
  await client.query(`SET search_path TO "${schemaName}", public`);

  // Pre-state: tables the migration extends, matching the schema BEFORE this
  // migration (no group/percentage/history models, no ACUAN/group/role columns).
  await client.query(`
    CREATE TABLE "finish_goods" (
      "id" VARCHAR(36) PRIMARY KEY,
      "code" VARCHAR(40) NOT NULL,
      "name" VARCHAR(200) NOT NULL,
      "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
      "deleted_at" TIMESTAMP(3)
    );
    CREATE TABLE "finish_good_forecast_params" (
      "fg_id" VARCHAR(36) PRIMARY KEY,
      "z_value" DECIMAL(5,2),
      "lead_time" INTEGER,
      "distribution_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
      "safety_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL
    );
    CREATE TABLE "forecast_settings" (
      "id" INTEGER PRIMARY KEY,
      "use_lead_time" BOOLEAN NOT NULL DEFAULT false,
      "updated_by" VARCHAR(100),
      "updated_at" TIMESTAMP(3) NOT NULL
    );
  `);

  // Seed rows that must survive the migration untouched.
  await client.query(
    `INSERT INTO "finish_good_forecast_params"
       ("fg_id","z_value","lead_time","distribution_percentage","safety_percentage","updated_at")
     VALUES ('fg-seed-1', 1.65, 30, 25.00, 10.00, now())`,
  );
  await client.query(
    `INSERT INTO "forecast_settings" ("id","use_lead_time","updated_by","updated_at")
     VALUES (1, true, 'seed@test.local', now())`,
  );

  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: forecast_settings_grouping preservation", () => {
  it("preserves existing ForecastSetting fields and seeds MODEL/3/4 defaults", async () => {
    const rows = (
      await client.query<{
        use_lead_time: boolean;
        forecast_method: string;
        sales_history_months: number;
        safety_window_months: number;
      }>(`SELECT use_lead_time, forecast_method, sales_history_months, safety_window_months
          FROM "forecast_settings" WHERE id = 1`)
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.use_lead_time).toBe(true);
    expect(rows[0]!.forecast_method).toBe("MODEL");
    expect(rows[0]!.sales_history_months).toBe(3);
    expect(rows[0]!.safety_window_months).toBe(4);
  });

  it("preserves existing FinishGoodForecastParam EDAR/safety/z/lead-time", async () => {
    const rows = (
      await client.query<{
        distribution_percentage: string;
        safety_percentage: string;
        z_value: string | null;
        lead_time: number | null;
      }>(`SELECT distribution_percentage, safety_percentage, z_value, lead_time
          FROM "finish_good_forecast_params" WHERE fg_id = 'fg-seed-1'`)
    ).rows;
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.distribution_percentage)).toBe(25);
    expect(Number(rows[0]!.safety_percentage)).toBe(10);
    expect(Number(rows[0]!.z_value!)).toBe(1.65);
    expect(rows[0]!.lead_time).toBe(30);
  });

  it("leaves new grouping columns NULL for pre-existing rows", async () => {
    const rows = (
      await client.query<{
        reference_distribution_percentage: string | null;
        forecast_group_id: string | null;
        forecast_role: string | null;
        mirror_source_fg_id: string | null;
      }>(`SELECT reference_distribution_percentage, forecast_group_id, forecast_role, mirror_source_fg_id
          FROM "finish_good_forecast_params" WHERE fg_id = 'fg-seed-1'`)
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reference_distribution_percentage).toBeNull();
    expect(rows[0]!.forecast_group_id).toBeNull();
    expect(rows[0]!.forecast_role).toBeNull();
    expect(rows[0]!.mirror_source_fg_id).toBeNull();
  });

  it("adds the new tables with the expected indexes", async () => {
    const names = (
      await client.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = $1
           AND tablename IN ('forecast_groups','forecast_percentages','forecast_config_histories')`,
        [schemaName],
      )
    ).rows.map((r) => r.tablename);
    expect(names).toContain("forecast_groups");
    expect(names).toContain("forecast_percentages");
    expect(names).toContain("forecast_config_histories");

    const indexes = (
      await client.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = $1`,
        [schemaName],
      )
    ).rows.map((r) => r.indexname);
    expect(indexes).toContain("forecast_groups_name_key_key");
    expect(indexes).toContain("forecast_percentages_year_month_key");
    expect(indexes).toContain("forecast_config_histories_group_id_created_at_idx");
  });

  it("does not drop the existing distribution_percentage column", async () => {
    const cols = (
      await client.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = 'finish_good_forecast_params'`,
        [schemaName],
      )
    ).rows.map((r) => r.column_name);
    expect(cols).toContain("distribution_percentage");
  });
});
