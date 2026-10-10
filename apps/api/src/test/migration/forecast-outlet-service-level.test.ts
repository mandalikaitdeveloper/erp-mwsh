import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20261010160000_forecast_outlet_service_level/migration.sql",
  import.meta.url,
);
const schemaName = `test_outlet_service_level_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`
    CREATE TABLE "forecast_settings" ("id" INTEGER PRIMARY KEY, "sales_history_months" INTEGER NOT NULL DEFAULT 3);
    INSERT INTO "forecast_settings" ("id") VALUES (1);
  `);
  await client.query(await Bun.file(MIGRATION_PATH).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: forecast outlet service level", () => {
  test("adds outlet_service_level defaulting to 80 for the existing row", async () => {
    const rows = await client.query<{ outlet_service_level: string }>(`SELECT outlet_service_level FROM "forecast_settings" WHERE id = 1`);
    expect(Number(rows.rows[0]?.outlet_service_level)).toBe(80);
    await expect(client.query(`UPDATE "forecast_settings" SET outlet_service_level = NULL WHERE id = 1`)).rejects.toThrow();
  });
});
