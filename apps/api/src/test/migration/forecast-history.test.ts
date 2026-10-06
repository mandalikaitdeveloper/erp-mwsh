import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test --serial src/test/migration/forecast-history.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261006140000_forecast_history/migration.sql",
  import.meta.url,
);

const schemaName = `test_forecast_history_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

const FG_GENERAL_ID = "a1a1a1a1-1111-1111-1111-111111111111";
const FG_OTHERS_ID = "a2a2a2a2-2222-2222-2222-222222222222";
const RM_REGULAR_ID = "b1b1b1b1-1111-1111-1111-111111111111";
const RM_OTHERS_ID = "b2b2b2b2-2222-2222-2222-222222222222";

type ArchiveRow = {
  scope: string;
  year: number;
  month: number;
  completeness: string;
  schema_version: number;
  horizon: number | null;
  classification_basis: string | null;
};

type PayloadRow = {
  captured_slug: string | null;
  need_quantity: string | null;
  payload: Record<string, unknown>;
  provenance: Record<string, unknown>;
  entity_key: string;
};

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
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

describe("Migration: immutable forecast history", () => {
  it("registers finalized FG rows as incomplete archives and excludes DRAFT", async () => {
    const rows = (
      await client.query<ArchiveRow>(
        `SELECT scope, year, month, completeness, schema_version, horizon,
                context->>'classification_basis' AS classification_basis
         FROM "forecast_archives"
         WHERE scope IN ('FG_GENERAL','FG_OTHERS')
         ORDER BY scope`,
      )
    ).rows;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.year).toBe(2026);
      expect(row.month).toBe(10);
      expect(row.completeness).toBe("LEGACY_INCOMPLETE");
      expect(row.schema_version).toBe(0);
      expect(row.horizon).toBeNull();
      expect(row.classification_basis).toBe("CURRENT_MASTER_AT_MIGRATION");
    }
    const draftMonth = await client.query(
      `SELECT 1 FROM "forecast_archives" WHERE scope = 'FG_GENERAL' AND month = 11`,
    );
    expect(draftMonth.rowCount).toBe(0);
  });

  it("preserves stored numbers and leaves unknown context absent, not zero", async () => {
    const rows = (
      await client.query<PayloadRow>(
        `SELECT entity_key, captured_slug, need_quantity, payload, provenance
         FROM "forecast_archive_rows" r
         JOIN "forecast_archives" a ON a.id = r.archive_id
         WHERE a.scope = 'FG_GENERAL'`,
      )
    ).rows;
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.captured_slug).toBe("fg-gen");
    expect(Number(row.need_quantity)).toBe(250);
    expect(row.payload.kind).toBe("LEGACY_FG");
    expect(Number(row.payload.final_forecast)).toBe(120);
    expect(Number(row.payload.safety_stock_quantity)).toBe(18);
    expect(Number(row.payload.safety_percentage_snapshot)).toBe(3.5);
    // Unknown historical context must be null, never a fabricated value.
    for (const key of ["stock", "sales_history", "windows", "bom"]) {
      expect(row.payload[key]).toBeUndefined();
    }
    expect(row.provenance.legacy).toBe(true);
  });

  it("registers regular RM only and leaves RM Others untouched", async () => {
    const rmRows = (
      await client.query<PayloadRow>(
        `SELECT entity_key, payload FROM "forecast_archive_rows" r
         JOIN "forecast_archives" a ON a.id = r.archive_id
         WHERE a.scope = 'RM'`,
      )
    ).rows;
    expect(rmRows).toHaveLength(1);
    expect(rmRows[0]!.entity_key).toBe(RM_REGULAR_ID);
    expect(rmRows[0]!.payload.kind).toBe("LEGACY_RM");
  });

  it("enforces archive header uniqueness per (scope, year, month)", async () => {
    await expect(
      client.query(
        `INSERT INTO "forecast_archives"
           ("id","scope","year","month","completeness","schema_version","context")
         VALUES (gen_random_uuid()::text, 'FG_GENERAL', 2026, 10, 'LEGACY_INCOMPLETE', 0, '{}'::jsonb)`,
      ),
    ).rejects.toThrow(/forecast_archives_scope_year_month_key/);
  });

  it("enforces scope/completeness CHECK constraints", async () => {
    await expect(
      client.query(
        `INSERT INTO "forecast_archives"
           ("id","scope","year","month","completeness","schema_version","context")
         VALUES (gen_random_uuid()::text, 'NOPE', 2026, 10, 'LEGACY_INCOMPLETE', 0, '{}'::jsonb)`,
      ),
    ).rejects.toThrow(/forecast_archives_scope_check/);
    await expect(
      client.query(
        `INSERT INTO "forecast_archives"
           ("id","scope","year","month","completeness","schema_version","context")
         VALUES (gen_random_uuid()::text, 'RM', 2026, 5, 'COMPLETE', 1, '{}'::jsonb)`,
      ),
    ).rejects.toThrow(/forecast_archives_complete_fields_check/);
  });

  it("retains archived values after a master is changed or deleted", async () => {
    await client.query(`UPDATE "finish_goods" SET "name" = 'Renamed', "is_others" = true WHERE id = $1`, [
      FG_GENERAL_ID,
    ]);
    await client.query(`DELETE FROM "finish_goods" WHERE id = $1`, [FG_GENERAL_ID]);
    const archived = await client.query<{ captured_name: string }>(
      `SELECT captured_name FROM "forecast_archive_rows" WHERE entity_key = $1`,
      [FG_GENERAL_ID],
    );
    expect(archived.rows[0]!.captured_name).toBe("FG General");
  });

  it("creates the period gate table with a composite primary key", async () => {
    await client.query(
      `INSERT INTO "forecast_period_gates" ("scope","year","month","revision")
       VALUES ('FG_GENERAL', 2026, 10, 1)
       ON CONFLICT (scope, year, month) DO UPDATE SET revision = "forecast_period_gates"."revision" + 1`,
    );
    await client.query(
      `INSERT INTO "forecast_period_gates" ("scope","year","month","revision")
       VALUES ('FG_GENERAL', 2026, 10, 1)
       ON CONFLICT (scope, year, month) DO UPDATE SET revision = "forecast_period_gates"."revision" + 1`,
    );
    const gate = await client.query<{ revision: string }>(
      `SELECT revision FROM "forecast_period_gates" WHERE scope = 'FG_GENERAL' AND year = 2026 AND month = 10`,
    );
    expect(Number(gate.rows[0]!.revision)).toBe(2);
  });

  it("cascades row deletion only from the archive header", async () => {
    const header = await client.query<{ id: string }>(
      `SELECT id FROM "forecast_archives" WHERE scope = 'FG_OTHERS'`,
    );
    await client.query(`DELETE FROM "forecast_archives" WHERE id = $1`, [header.rows[0]!.id]);
    const remaining = await client.query(`SELECT 1 FROM "forecast_archive_rows" WHERE archive_id = $1`, [
      header.rows[0]!.id,
    ]);
    expect(remaining.rowCount).toBe(0);
  });
});
