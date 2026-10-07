import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test --serial src/test/migration/forecast-history-removal.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261006140000_forecast_history/migration.sql",
  import.meta.url,
);

const schemaName = `test_history_removal_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

const FG_GENERAL_ID = "a1a1a1a1-1111-1111-1111-111111111111";
const FG_OTHERS_ID = "a2a2a2a2-2222-2222-2222-222222222222";
const RM_REGULAR_ID = "b1b1b1b1-1111-1111-1111-111111111111";
const RM_OTHERS_ID = "b2b2b2b2-2222-2222-2222-222222222222";

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(`
    CREATE TYPE "ForecastStatus" AS ENUM ('DRAFT', 'FINALIZED', 'ADJUSTED');
    CREATE TYPE "ForecastTrend" AS ENUM ('UP', 'DOWN', 'STABLE');
    CREATE TYPE "ForecastModel" AS ENUM ('LINEAR_REGRESSION', 'MA3');

    CREATE TABLE "finish_goods" (
      "id" VARCHAR(36) PRIMARY KEY,
      "code" VARCHAR(100) NOT NULL,
      "slug" VARCHAR(150) NOT NULL,
      "name" VARCHAR(100) NOT NULL,
      "is_others" BOOLEAN NOT NULL DEFAULT false
    );
    CREATE TABLE "forecasts" (
      "id" SERIAL PRIMARY KEY,
      "fg_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "trend" "ForecastTrend" NOT NULL DEFAULT 'STABLE',
      "model_used" "ForecastModel" NOT NULL DEFAULT 'LINEAR_REGRESSION',
      "status" "ForecastStatus" NOT NULL DEFAULT 'DRAFT',
      "base_forecast" DECIMAL(18,2) NOT NULL,
      "final_forecast" DECIMAL(18,2) NOT NULL,
      "system_ratio" DECIMAL(7,2),
      "additional_ratio" DECIMAL(7,2),
      "need_produce" DECIMAL(18,2) NOT NULL DEFAULT 0,
      "is_actionable" BOOLEAN NOT NULL DEFAULT false,
      "safety_percentage_snapshot" DECIMAL(5,2),
      "distribution_percentage_snapshot" DECIMAL(5,2),
      "reference_distribution_percentage_snapshot" DECIMAL(5,2)
    );
    CREATE TABLE "fg_safety_stocks" (
      "id" SERIAL PRIMARY KEY,
      "fg_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "mean_absolute_error" DECIMAL(18,2),
      "safety_stock_quantity" DECIMAL(18,2),
      "safety_stock_ratio" DECIMAL(18,2)
    );
    CREATE TABLE "raw_materials" (
      "id" VARCHAR(36) PRIMARY KEY,
      "barcode" VARCHAR(50),
      "slug" VARCHAR(255) NOT NULL,
      "name" VARCHAR(255) NOT NULL,
      "is_others" BOOLEAN NOT NULL DEFAULT false
    );
    CREATE TABLE "rm_forecasts" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "trend" "ForecastTrend" NOT NULL DEFAULT 'STABLE',
      "model_used" "ForecastModel" NOT NULL DEFAULT 'LINEAR_REGRESSION',
      "status" "ForecastStatus" NOT NULL DEFAULT 'DRAFT',
      "base_forecast" DECIMAL(18,2) NOT NULL,
      "final_forecast" DECIMAL(18,2) NOT NULL,
      "system_ratio" DECIMAL(7,2),
      "additional_ratio" DECIMAL(7,2),
      "need_produce" DECIMAL(18,2) NOT NULL DEFAULT 0,
      "is_actionable" BOOLEAN NOT NULL DEFAULT false
    );
    CREATE TABLE "rm_safety_stocks" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "mean_absolute_error" DECIMAL(18,2),
      "safety_stock_quantity" DECIMAL(18,2),
      "safety_stock_ratio" DECIMAL(18,2)
    );

    INSERT INTO "finish_goods" ("id","code","slug","name","is_others") VALUES
      ('${FG_GENERAL_ID}','FG-GEN','fg-gen','FG General', false),
      ('${FG_OTHERS_ID}','FG-OTH','fg-oth','FG Others', true);
    INSERT INTO "raw_materials" ("id","barcode","slug","name","is_others") VALUES
      ('${RM_REGULAR_ID}','RM-REG','rm-reg','RM Regular', false),
      ('${RM_OTHERS_ID}','RM-OTH','rm-oth','RM Others', true);

    INSERT INTO "forecasts" ("fg_id","month","year","status","base_forecast","final_forecast","need_produce","safety_percentage_snapshot")
      VALUES ('${FG_GENERAL_ID}', 10, 2026, 'FINALIZED', 100, 120, 250, 3.5);
    INSERT INTO "forecasts" ("fg_id","month","year","status","base_forecast","final_forecast","need_produce")
      VALUES ('${FG_GENERAL_ID}', 11, 2026, 'DRAFT', 100, 120, 250);
    INSERT INTO "forecasts" ("fg_id","month","year","status","base_forecast","final_forecast","need_produce")
      VALUES ('${FG_OTHERS_ID}', 10, 2026, 'FINALIZED', 50, 60, 90);
    INSERT INTO "fg_safety_stocks" ("fg_id","month","year","safety_stock_quantity","safety_stock_ratio","mean_absolute_error")
      VALUES ('${FG_GENERAL_ID}', 10, 2026, 18, 2, 4);
    INSERT INTO "rm_forecasts" ("rm_id","month","year","status","base_forecast","final_forecast","need_produce")
      VALUES ('${RM_REGULAR_ID}', 10, 2026, 'FINALIZED', 30, 40, 500);
    INSERT INTO "rm_forecasts" ("rm_id","month","year","status","base_forecast","final_forecast","need_produce")
      VALUES ('${RM_OTHERS_ID}', 10, 2026, 'FINALIZED', 10, 12, 99);
  `);

  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: remove Forecast History", () => {
  it("drops populated History tables while preserving Forecast and master data", async () => {
    await client.query(`INSERT INTO "forecast_period_gates" (scope, year, month) VALUES ('RM', 2026, 10)`);
    const tables = ["forecasts", "rm_forecasts", "finish_goods", "raw_materials", "fg_safety_stocks", "rm_safety_stocks"];
    const snapshots = async (): Promise<string[]> => {
      const values: string[] = [];
      for (const table of tables) {
        const result = await client.query<{ snapshot: string }>(`SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id), '[]')::text AS snapshot FROM "${table}" t`);
        values.push(result.rows[0]!.snapshot);
      }
      return values;
    };
    const before = await snapshots();
    expect((await client.query(`SELECT count(*)::int AS count FROM forecast_archive_rows`)).rows[0]?.count).toBeGreaterThan(0);
    const removal = await Bun.file(new URL("../../../prisma/migrations/20261007120000_remove_forecast_history/migration.sql", import.meta.url)).text();
    await client.query(removal);
    const remaining = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = $1 AND tablename = ANY($2::text[])",
      [schemaName, ["forecast_archives", "forecast_archive_rows", "forecast_period_gates"]],
    );
    expect(remaining.rows).toEqual([]);
    expect(await snapshots()).toEqual(before);
    await client.query(removal);
    expect((await client.query(`SELECT count(*)::int AS count FROM forecasts`)).rows[0]?.count).toBe(3);
  });
});
