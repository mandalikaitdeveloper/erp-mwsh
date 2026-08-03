import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { env } from "../../../config/env.js";

const MIGRATIONS_DIRECTORY = new URL("../../../../prisma/migrations/", import.meta.url);
const TARGET_MIGRATION = "20260803000000_forecast_settings_grouping";
const CORRECTIVE_MIGRATION = "20260803010000_drop_redundant_forecast_percentage_index";

const schemaName = `test_settings_migration_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  // Extensions remain installed in public; all application objects are created
  // in this isolated schema by the real migration chain.
  await client.query(`SET search_path TO "${schemaName}", public`);

  const migrationDirectories = (await readdir(fileURLToPath(MIGRATIONS_DIRECTORY), {
    withFileTypes: true,
  }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const migrationsBeforeTarget = migrationDirectories.filter(
    (directory) => directory < TARGET_MIGRATION,
  );
  expect(migrationsBeforeTarget.length).toBeGreaterThan(0);
  for (const directory of migrationsBeforeTarget) {
    const migration = new URL(`${directory}/migration.sql`, MIGRATIONS_DIRECTORY);
    await client.query(await Bun.file(migration).text());
  }

  // Seed rows that must survive the migration untouched.
  await client.query(
    `INSERT INTO "finish_goods" ("id","code","slug","name","updated_at")
     VALUES ('fg-seed-1', 'FG-SEED-1', 'fg-seed-1', 'FG Seed 1', now())`,
  );
  await client.query(
    `INSERT INTO "finish_good_forecast_params"
       ("fg_id","z_value","lead_time","distribution_percentage","safety_percentage","updated_at")
     VALUES ('fg-seed-1', 1.65, 30, 25.00, 10.00, now())`,
  );
  await client.query(
    `INSERT INTO "forecast_settings" ("id","use_lead_time","updated_by","updated_at")
     VALUES (1, true, 'seed@test.local', now())`,
  );

  await client.query(
    await Bun.file(new URL(`${TARGET_MIGRATION}/migration.sql`, MIGRATIONS_DIRECTORY)).text(),
  );
  await client.query(
    await Bun.file(new URL(`${CORRECTIVE_MIGRATION}/migration.sql`, MIGRATIONS_DIRECTORY)).text(),
  );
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
    expect(indexes).not.toContain("forecast_percentages_year_month_idx");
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
