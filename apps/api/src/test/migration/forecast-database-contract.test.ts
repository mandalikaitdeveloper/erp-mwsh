import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const HARDEN_MIGRATION = new URL(
  "../../../prisma/migrations/20260728000000_harden_forecast_database_contract/migration.sql",
  import.meta.url,
);
const CODE_TRGM_MIGRATION = new URL(
  "../../../prisma/migrations/20260728010000_add_finish_goods_code_trgm/migration.sql",
  import.meta.url,
);

const ITEM_KEY_MIGRATION = new URL(
  "../../../prisma/migrations/20261208120000_forecast_item_key/migration.sql",
  import.meta.url,
);

const schemaName = `test_forecast_contract_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

type ConstraintRow = { conname: string };
type IndexRow = { indexname: string; indexdef: string };

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  // Include `public` so gin_trgm_ops (installed in public via pg_trgm) resolves.
  await client.query(`SET search_path TO "${schemaName}", public`);
  // Minimal pre-state matching the tables the migration touches.
  await client.query(`
    CREATE TABLE "finish_goods" (
      "id" VARCHAR(36) PRIMARY KEY,
      "code" VARCHAR(40) NOT NULL,
      "name" VARCHAR(200) NOT NULL
    );
    CREATE TABLE "forecasts" (
      "id" SERIAL PRIMARY KEY,
      "fg_id" VARCHAR(36) NOT NULL,
      "month" INTEGER NOT NULL,
      "year" INTEGER NOT NULL,
      "status" VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
      "system_ratio" DECIMAL(5,2),
      "additional_ratio" DECIMAL(5,2),
      "version" INTEGER NOT NULL DEFAULT 1,
      "is_latest" BOOLEAN NOT NULL DEFAULT true,
      "updated_by" VARCHAR(36)
    );
    CREATE INDEX "forecasts_is_latest_status_year_month_idx"
      ON "forecasts"("is_latest", "status", "year", "month");
    CREATE TABLE "fg_safety_stocks" (
      "id" SERIAL PRIMARY KEY,
      "fg_id" VARCHAR(36) NOT NULL,
      "month" INTEGER NOT NULL,
      "year" INTEGER NOT NULL,
      "additional_ratio" DECIMAL(5,2) NOT NULL DEFAULT 0
    );
    CREATE TYPE "ItemType" AS ENUM ('FG', 'RM');
    CREATE TABLE "items" (
      "id" TEXT PRIMARY KEY,
      "type" "ItemType" NOT NULL,
      UNIQUE ("id", "type")
    );
    CREATE TABLE "finish_good_forecast_params" (
      "fg_id" TEXT PRIMARY KEY
    );
    CREATE TABLE "forecast_settings" (
      "id" INTEGER PRIMARY KEY,
      "use_lead_time" BOOLEAN NOT NULL DEFAULT false,
      "updated_by" VARCHAR(36)
    );
  `);

  // Apply both migrations once. ADD CONSTRAINT / DROP COLUMN are not idempotent
  // and must not be re-run per-test.
  await client.query(await Bun.file(HARDEN_MIGRATION).text());
  await client.query(await Bun.file(CODE_TRGM_MIGRATION).text());
  await client.query(await Bun.file(ITEM_KEY_MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: forecast database contract (CHECK + GIN)", () => {
  it("registers all named CHECK constraints in pg_constraint", async () => {
    const constraints = (
      await client.query<ConstraintRow>(
        `SELECT c.conname FROM pg_constraint c
         JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = $1 AND c.contype = 'c'`,
        [schemaName],
      )
    ).rows.map((r) => r.conname);

    expect(constraints).toContain("forecast_settings_id_check");
    expect(constraints).toContain("forecasts_month_check");
    expect(constraints).toContain("forecasts_year_check");
    expect(constraints).toContain("forecasts_additional_ratio_check");
    expect(constraints).toContain("fg_safety_stocks_month_check");
    expect(constraints).toContain("fg_safety_stocks_year_check");
    expect(constraints).toContain("fg_safety_stocks_additional_ratio_check");
  });

  it("registers the item key CHECKs of the S8 migration", async () => {
    const constraints = (
      await client.query<ConstraintRow>(
        `SELECT c.conname FROM pg_constraint c
         JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = $1 AND c.contype = 'c'`,
        [schemaName],
      )
    ).rows.map((r) => r.conname);

    for (const prefix of ["forecasts", "fg_safety_stocks", "fg_forecast_params"]) {
      expect(constraints).toContain(`${prefix}_owner_check`);
      expect(constraints).toContain(`${prefix}_item_pair_check`);
      expect(constraints).toContain(`${prefix}_item_type_check`);
    }
  });

  it("enforces forecast_settings.id = 1", async () => {
    await expect(
      client.query(`INSERT INTO "forecast_settings" ("id") VALUES (2)`),
    ).rejects.toThrow(/forecast_settings_id_check/);
    await client.query(`INSERT INTO "forecast_settings" ("id") VALUES (1)`);
  });

  it("enforces forecasts month/year bounds", async () => {
    await expect(
      client.query(
        `INSERT INTO "forecasts" ("fg_id","month","year") VALUES ('fg-x',0,2026)`,
      ),
    ).rejects.toThrow(/forecasts_month_check/);
    await expect(
      client.query(
        `INSERT INTO "forecasts" ("fg_id","month","year") VALUES ('fg-x',13,2026)`,
      ),
    ).rejects.toThrow(/forecasts_month_check/);
    await expect(
      client.query(
        `INSERT INTO "forecasts" ("fg_id","month","year") VALUES ('fg-x',1,1999)`,
      ),
    ).rejects.toThrow(/forecasts_year_check/);
    await expect(
      client.query(
        `INSERT INTO "forecasts" ("fg_id","month","year") VALUES ('fg-x',1,2101)`,
      ),
    ).rejects.toThrow(/forecasts_year_check/);
  });

  it("enforces forecasts.additional_ratio window (NULL allowed)", async () => {
    await expect(
      client.query(
        `INSERT INTO "forecasts" ("fg_id","month","year","additional_ratio") VALUES ('fg-x',1,2026,-100.01)`,
      ),
    ).rejects.toThrow(/forecasts_additional_ratio_check/);
    await expect(
      client.query(
        `INSERT INTO "forecasts" ("fg_id","month","year","additional_ratio") VALUES ('fg-x',1,2026,1000)`,
      ),
    ).rejects.toThrow(/forecasts_additional_ratio_check/);
    await client.query(
      `INSERT INTO "forecasts" ("fg_id","month","year","additional_ratio") VALUES ('fg-x',1,2026,NULL)`,
    );
  });

  it("enforces fg_safety_stocks month/year and additional_ratio window", async () => {
    await expect(
      client.query(
        `INSERT INTO "fg_safety_stocks" ("fg_id","month","year","additional_ratio") VALUES ('fg-x',0,2026,0)`,
      ),
    ).rejects.toThrow(/fg_safety_stocks_month_check/);
    await expect(
      client.query(
        `INSERT INTO "fg_safety_stocks" ("fg_id","month","year","additional_ratio") VALUES ('fg-x',1,2101,0)`,
      ),
    ).rejects.toThrow(/fg_safety_stocks_year_check/);
    await expect(
      client.query(
        `INSERT INTO "fg_safety_stocks" ("fg_id","month","year","additional_ratio") VALUES ('fg-x',1,2026,-100.01)`,
      ),
    ).rejects.toThrow(/fg_safety_stocks_additional_ratio_check/);
  });

  it("creates GIN trigram indexes on finish_goods name and code", async () => {
    const indexes = (
      await client.query<IndexRow>(
        `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1`,
        [schemaName],
      )
    ).rows;

    const nameIdx = indexes.find((r) => r.indexname === "finish_goods_name_trgm");
    const codeIdx = indexes.find((r) => r.indexname === "finish_goods_code_trgm");

    expect(nameIdx).toBeDefined();
    expect(nameIdx!.indexdef).toMatch(/USING gin/i);
    expect(nameIdx!.indexdef).toMatch(/gin_trgm_ops/i);

    expect(codeIdx).toBeDefined();
    expect(codeIdx!.indexdef).toMatch(/USING gin/i);
    expect(codeIdx!.indexdef).toMatch(/gin_trgm_ops/i);
  });

  it("replaces the is_latest composite index with the status-led composite", async () => {
    const names = (
      await client.query<IndexRow>(
        `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename = 'forecasts'`,
        [schemaName],
      )
    ).rows.map((r) => r.indexname);

    expect(names).not.toContain("forecasts_is_latest_status_year_month_idx");
    expect(names).toContain("forecasts_status_year_month_idx");
  });

  it("widens ratio columns to DECIMAL(7,2) and updated_by to VARCHAR(100)", async () => {
    type ColRow = {
      table_name: string;
      column_name: string;
      numeric_precision: number | null;
      numeric_scale: number | null;
      character_maximum_length: number | null;
    };
    const cols = (
      await client.query<ColRow>(
        `SELECT table_name, column_name, numeric_precision, numeric_scale, character_maximum_length
         FROM information_schema.columns
         WHERE table_schema = $1
           AND ((table_name = 'forecasts' AND column_name IN ('system_ratio','additional_ratio','updated_by'))
             OR (table_name = 'fg_safety_stocks' AND column_name = 'additional_ratio')
             OR (table_name = 'forecast_settings' AND column_name = 'updated_by'))`,
        [schemaName],
      )
    ).rows;

    const get = (t: string, c: string) =>
      cols.find((r) => r.table_name === t && r.column_name === c);

    expect(get("forecasts", "system_ratio")!.numeric_precision).toBe(7);
    expect(get("forecasts", "system_ratio")!.numeric_scale).toBe(2);
    expect(get("forecasts", "additional_ratio")!.numeric_precision).toBe(7);
    expect(get("forecasts", "additional_ratio")!.numeric_scale).toBe(2);
    expect(get("forecasts", "updated_by")!.character_maximum_length).toBe(100);
    expect(get("fg_safety_stocks", "additional_ratio")!.numeric_precision).toBe(7);
    expect(get("fg_safety_stocks", "additional_ratio")!.numeric_scale).toBe(2);
    expect(get("forecast_settings", "updated_by")!.character_maximum_length).toBe(100);
  });

  it("drops the forecast revision columns (version, is_latest)", async () => {
    const cols = (
      await client.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = 'forecasts'`,
        [schemaName],
      )
    ).rows.map((r) => r.column_name);

    expect(cols).not.toContain("version");
    expect(cols).not.toContain("is_latest");
  });
});
