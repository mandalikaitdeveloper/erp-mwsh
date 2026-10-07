import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test --serial src/test/migration/forecast-finalized-freeze.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261007150000_forecast_finalized_freeze/migration.sql",
  import.meta.url,
);

const schemaName = `test_finalized_freeze_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(`
    CREATE TYPE "ForecastStatus" AS ENUM ('DRAFT', 'FINALIZED', 'ADJUSTED');
    CREATE TYPE "ForecastModel" AS ENUM ('LINEAR_REGRESSION', 'PERCENTAGE');
    CREATE TABLE "finish_goods" ("id" VARCHAR(36) PRIMARY KEY, "is_others" BOOLEAN NOT NULL DEFAULT false);
    CREATE TABLE "finish_good_forecast_params" ("fg_id" VARCHAR(36) PRIMARY KEY, "safety_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0);
    CREATE TABLE "forecasts" (
      "id" SERIAL PRIMARY KEY, "fg_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL, "year" SMALLINT NOT NULL,
      "status" "ForecastStatus" NOT NULL DEFAULT 'DRAFT',
      "model_used" "ForecastModel" NOT NULL DEFAULT 'LINEAR_REGRESSION',
      "safety_percentage_snapshot" DECIMAL(5,2)
    );
    INSERT INTO "finish_goods" VALUES ('fg-gen', false), ('fg-oth', true), ('fg-pct', false), ('fg-noparam', false);
    INSERT INTO "finish_good_forecast_params" VALUES ('fg-gen', 12), ('fg-oth', 7), ('fg-pct', 9);
    INSERT INTO "forecasts" ("fg_id","month","year","status","model_used","safety_percentage_snapshot") VALUES
      ('fg-gen', 1, 2026, 'FINALIZED', 'LINEAR_REGRESSION', NULL),
      ('fg-oth', 1, 2026, 'FINALIZED', 'LINEAR_REGRESSION', NULL),
      ('fg-pct', 1, 2026, 'FINALIZED', 'PERCENTAGE', NULL),
      ('fg-noparam', 1, 2026, 'FINALIZED', 'LINEAR_REGRESSION', NULL),
      ('fg-gen', 2, 2026, 'DRAFT', 'LINEAR_REGRESSION', NULL);
  `);
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("forecast finalized freeze migration", () => {
  it("backfills is_others and MODEL safety snapshot only on FINALIZED rows", async () => {
    const { rows } = await client.query<{
      fg_id: string;
      month: number;
      is_others_snapshot: boolean | null;
      safety: string | null;
    }>(`SELECT fg_id, month, is_others_snapshot, safety_percentage_snapshot::text AS safety
        FROM "forecasts" ORDER BY fg_id, month`);
    expect(rows).toEqual([
      { fg_id: "fg-gen", month: 1, is_others_snapshot: false, safety: "12.00" },
      { fg_id: "fg-gen", month: 2, is_others_snapshot: null, safety: null },
      { fg_id: "fg-noparam", month: 1, is_others_snapshot: false, safety: "0.00" },
      { fg_id: "fg-oth", month: 1, is_others_snapshot: true, safety: "7.00" },
      { fg_id: "fg-pct", month: 1, is_others_snapshot: false, safety: null },
    ]);
  });
});
