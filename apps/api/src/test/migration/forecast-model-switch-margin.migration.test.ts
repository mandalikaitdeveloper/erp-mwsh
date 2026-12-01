import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client, DatabaseError } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/forecast-model-switch-margin.migration.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
// Covers T4a and T8b of docs/plans/2026-11-30-forecast-model-switch-margin.md (data.md → Data rules).
const MIGRATION = new URL(
  "../../../prisma/migrations/20261130080058_forecast_model_switch_margin/migration.sql",
  import.meta.url,
);
// T8b: widens the three decision MAPE columns to DECIMAL(14,2).
const MAPE_WIDTH_MIGRATION = new URL(
  "../../../prisma/migrations/20261130084623_forecast_model_decision_mape_width/migration.sql",
  import.meta.url,
);

const schemaName = `test_forecast_msm_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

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

const checkViolation = (constraint: string): Violation => ({ code: "23514", constraint });

type DecisionValue = string | number | null;
type DecisionFields = {
  rm_id: string;
  year: number;
  month: number;
  previous_model: DecisionValue;
  previous_mape: DecisionValue;
  best_model: DecisionValue;
  best_mape: DecisionValue;
  chosen_model: DecisionValue;
  chosen_mape: DecisionValue;
  margin_used: DecisionValue;
};

// AC1 shape: previous THETA 18.50, best ETS 16.00, chosen ETS, margin 2.
const insertDecision = (overrides: Partial<DecisionFields>) => {
  const row: DecisionFields = {
    rm_id: "rm-1",
    year: 2026,
    month: 11,
    previous_model: "THETA",
    previous_mape: 18.5,
    best_model: "ETS",
    best_mape: 16,
    chosen_model: "ETS",
    chosen_mape: 16,
    margin_used: 2,
    ...overrides,
  };
  return client.query(
    `INSERT INTO "rm_forecast_model_decisions"
       ("rm_id", "year", "month", "previous_model", "previous_mape", "best_model", "best_mape",
        "chosen_model", "chosen_mape", "reason", "margin_used", "updated_at")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'MARGIN', $10, CURRENT_TIMESTAMP)`,
    [
      row.rm_id,
      row.year,
      row.month,
      row.previous_model,
      row.previous_mape,
      row.best_model,
      row.best_mape,
      row.chosen_model,
      row.chosen_mape,
      row.margin_used,
    ],
  );
};

const setMargin = (value: number) =>
  client.query(`UPDATE "forecast_settings" SET "auto_switch_margin" = $1 WHERE "id" = 1`, [value]);

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  // A session time zone other than UTC: the release time must still be written in UTC (BR3, D-2).
  await client.query(`SET TIME ZONE 'Asia/Jakarta'`);
  // Copies of the real migrated tables (L021, L096). The copy drops the two columns this migration adds,
  // so the existing singleton has the pre-migration shape before and after `migrate deploy` of the test database.
  await client.query(`CREATE TABLE "forecast_settings" (LIKE public."forecast_settings" INCLUDING DEFAULTS)`);
  await client.query(
    `ALTER TABLE "forecast_settings" DROP COLUMN IF EXISTS "auto_switch_margin", DROP COLUMN IF EXISTS "model_decisions_since"`,
  );
  await client.query(`INSERT INTO "forecast_settings" ("id", "updated_at") VALUES (1, CURRENT_TIMESTAMP)`);
  // INCLUDING INDEXES copies the primary key that the new foreign key references.
  await client.query(`CREATE TABLE "raw_materials" (LIKE public."raw_materials" INCLUDING DEFAULTS INCLUDING INDEXES)`);
  await client.query(
    `INSERT INTO "raw_materials" ("id", "slug", "name") VALUES ('rm-1', 'rm-1', 'RM 1'), ('rm-2', 'rm-2', 'RM 2')`,
  );
  await client.query(await Bun.file(MIGRATION).text());
  await client.query(await Bun.file(MAPE_WIDTH_MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("20261130080058_forecast_model_switch_margin", () => {
  test("gives the existing settings row auto_switch_margin 2", async () => {
    const { rows } = await client.query<{ auto_switch_margin: string }>(
      `SELECT "auto_switch_margin"::TEXT AS auto_switch_margin FROM "forecast_settings" WHERE "id" = 1`,
    );

    expect(rows).toEqual([{ auto_switch_margin: "2.00" }]);
  });

  test("sets model_decisions_since of the existing row to the migration time in UTC", async () => {
    const { rows } = await client.query<{ lag_seconds: number }>(
      `SELECT EXTRACT(EPOCH FROM ((NOW() AT TIME ZONE 'UTC') - "model_decisions_since"))::FLOAT8 AS lag_seconds
         FROM "forecast_settings" WHERE "id" = 1`,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]!.lag_seconds).toBeGreaterThan(-1);
    expect(rows[0]!.lag_seconds).toBeLessThan(60);
  });

  test("adds the named CHECK constraints", async () => {
    const { rows } = await client.query<{ table_name: string; conname: string }>(
      `SELECT conrelid::regclass::TEXT AS table_name, conname FROM pg_constraint
        WHERE conrelid IN ('"${schemaName}"."forecast_settings"'::regclass, '"${schemaName}"."rm_forecast_model_decisions"'::regclass)
          AND contype = 'c'
        ORDER BY conname`,
    );

    expect(rows.map((row) => row.conname)).toEqual([
      "forecast_settings_auto_switch_margin_check",
      "rm_forecast_model_decisions_concrete_model_check",
      "rm_forecast_model_decisions_mape_check",
      "rm_forecast_model_decisions_margin_used_check",
      "rm_forecast_model_decisions_month_check",
      "rm_forecast_model_decisions_year_check",
    ]);
  });

  test("rejects auto_switch_margin -1 and 100.01", async () => {
    expect(await violation(setMargin(-1))).toEqual(checkViolation("forecast_settings_auto_switch_margin_check"));
    expect(await violation(setMargin(100.01))).toEqual(checkViolation("forecast_settings_auto_switch_margin_check"));
  });

  test("accepts auto_switch_margin 0 and 100", async () => {
    expect(await violation(setMargin(0))).toBeNull();
    expect(await violation(setMargin(100))).toBeNull();

    await setMargin(2);
  });

  test("rejects a second decision for the same RM and period", async () => {
    expect(await violation(insertDecision({ year: 2026, month: 11 }))).toBeNull();

    expect(await violation(insertDecision({ year: 2026, month: 11, chosen_model: "THETA" }))).toEqual({
      code: "23505",
      constraint: "rm_forecast_model_decisions_rm_id_year_month_key",
    });
  });

  test("deletes the decisions of a raw material together with it", async () => {
    await insertDecision({ rm_id: "rm-2", year: 2026, month: 10 });
    await insertDecision({ rm_id: "rm-2", year: 2026, month: 11 });

    await client.query(`DELETE FROM "raw_materials" WHERE "id" = 'rm-2'`);

    const { rows } = await client.query<{ rm_id: string; total: number }>(
      `SELECT "rm_id", COUNT(*)::INT AS total FROM "rm_forecast_model_decisions" GROUP BY "rm_id" ORDER BY "rm_id"`,
    );
    expect(rows).toEqual([{ rm_id: "rm-1", total: 1 }]);
  });

  test("rejects month 13 and month 0", async () => {
    expect(await violation(insertDecision({ month: 13 }))).toEqual(checkViolation("rm_forecast_model_decisions_month_check"));
    expect(await violation(insertDecision({ month: 0 }))).toEqual(checkViolation("rm_forecast_model_decisions_month_check"));
  });

  test("rejects year 1999 and year 2101", async () => {
    expect(await violation(insertDecision({ year: 1999, month: 1 }))).toEqual(checkViolation("rm_forecast_model_decisions_year_check"));
    expect(await violation(insertDecision({ year: 2101, month: 1 }))).toEqual(checkViolation("rm_forecast_model_decisions_year_check"));
  });

  test("rejects AUTO or PERCENTAGE as a previous, best, or chosen model", async () => {
    const concrete = checkViolation("rm_forecast_model_decisions_concrete_model_check");

    expect(await violation(insertDecision({ month: 1, chosen_model: "AUTO" }))).toEqual(concrete);
    expect(await violation(insertDecision({ month: 1, best_model: "PERCENTAGE" }))).toEqual(concrete);
    expect(await violation(insertDecision({ month: 1, previous_model: "AUTO" }))).toEqual(concrete);
  });

  test("rejects a negative previous, best, or chosen MAPE", async () => {
    const mape = checkViolation("rm_forecast_model_decisions_mape_check");

    expect(await violation(insertDecision({ month: 1, previous_mape: -0.01 }))).toEqual(mape);
    expect(await violation(insertDecision({ month: 1, best_mape: -1 }))).toEqual(mape);
    expect(await violation(insertDecision({ month: 1, chosen_mape: -1 }))).toEqual(mape);
  });

  test("rejects margin_used -1 and 100.01", async () => {
    const marginUsed = checkViolation("rm_forecast_model_decisions_margin_used_check");

    expect(await violation(insertDecision({ month: 1, margin_used: -1 }))).toEqual(marginUsed);
    expect(await violation(insertDecision({ month: 1, margin_used: 100.01 }))).toEqual(marginUsed);
  });

  test("accepts the range limits and the null columns of a NO_MAPE or new-RM decision", async () => {
    expect(await violation(insertDecision({ year: 2000, month: 1, margin_used: 0, chosen_mape: 0 }))).toBeNull();
    expect(await violation(insertDecision({ year: 2100, month: 12, margin_used: 100 }))).toBeNull();
    expect(
      await violation(
        insertDecision({
          year: 2026,
          month: 12,
          previous_model: null,
          previous_mape: null,
          best_model: null,
          best_mape: null,
          chosen_model: "LINEAR_REGRESSION",
          chosen_mape: null,
        }),
      ),
    ).toBeNull();
  });
});

describe("20261130084623_forecast_model_decision_mape_width", () => {
  test("accepts a previous, best, and chosen MAPE of 99999999999.99", async () => {
    const large = "99999999999.99";

    expect(
      await violation(insertDecision({ year: 2027, month: 1, previous_mape: large, best_mape: large, chosen_mape: large })),
    ).toBeNull();

    const { rows } = await client.query<{ previous_mape: string; best_mape: string; chosen_mape: string }>(
      `SELECT "previous_mape"::TEXT AS previous_mape, "best_mape"::TEXT AS best_mape, "chosen_mape"::TEXT AS chosen_mape
         FROM "rm_forecast_model_decisions" WHERE "rm_id" = 'rm-1' AND "year" = 2027 AND "month" = 1`,
    );
    expect(rows).toEqual([{ previous_mape: large, best_mape: large, chosen_mape: large }]);
  });

  test("still rejects a negative MAPE with the named CHECK", async () => {
    const mape = checkViolation("rm_forecast_model_decisions_mape_check");

    expect(await violation(insertDecision({ year: 2027, month: 2, previous_mape: -0.01 }))).toEqual(mape);
    expect(await violation(insertDecision({ year: 2027, month: 2, best_mape: -1 }))).toEqual(mape);
    expect(await violation(insertDecision({ year: 2027, month: 2, chosen_mape: -1 }))).toEqual(mape);
  });
});
