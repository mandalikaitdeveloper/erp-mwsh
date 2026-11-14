import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client, DatabaseError } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/rm-forecast-period-check.migration.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261114102523_rm_forecast_period_check/migration.sql",
  import.meta.url,
);

const schemaName = `test_rm_forecast_period_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

// "rm_forecasts" copies the columns of the real migrated table (L096), without its foreign keys.
const insertPeriod = (month: number, year: number) =>
  client.query(
    `INSERT INTO "rm_forecasts"
       ("rm_id", "month", "year", "base_forecast", "final_forecast", "forecast_for", "generated_in", "updated_at")
     VALUES ('rm-1', $1, $2, 0, 0, CURRENT_DATE, CURRENT_DATE, CURRENT_TIMESTAMP)`,
    [month, year],
  );

const sqlState = async (action: Promise<unknown>): Promise<string | null> => {
  try {
    await action;
    return null;
  } catch (error) {
    if (error instanceof DatabaseError) return error.code ?? null;
    throw error;
  }
};

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`CREATE TABLE "rm_forecasts" (LIKE public."rm_forecasts" INCLUDING DEFAULTS)`);
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("20261114102523_rm_forecast_period_check", () => {
  test("adds the named month and year CHECK constraints", async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint
        WHERE conrelid = '"${schemaName}"."rm_forecasts"'::regclass AND contype = 'c'
        ORDER BY conname`,
    );
    expect(rows.map((row) => row.conname)).toEqual(["rm_forecasts_month_check", "rm_forecasts_year_check"]);
  });

  test("rejects a year after 2100", async () => {
    expect(await sqlState(insertPeriod(1, 2101))).toBe("23514");
  });

  test("rejects a year before 2000", async () => {
    expect(await sqlState(insertPeriod(1, 1999))).toBe("23514");
  });

  test("rejects month 13 and month 0", async () => {
    expect(await sqlState(insertPeriod(13, 2026))).toBe("23514");
    expect(await sqlState(insertPeriod(0, 2026))).toBe("23514");
  });

  test("accepts the range limits", async () => {
    expect(await sqlState(insertPeriod(1, 2000))).toBeNull();
    expect(await sqlState(insertPeriod(12, 2100))).toBeNull();
  });
});
