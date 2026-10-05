import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION = new URL(
  "../../../prisma/migrations/20261004210000_add_forecast_percentage_model/migration.sql",
  import.meta.url,
);

const schemaName = `test_forecast_percentage_model_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

const STATISTICAL_MODELS = [
  "SIMPLE_MOVING_AVERAGE",
  "MA3",
  "WEIGHTED_MOVING_AVERAGE",
  "EXPONENTIAL_SMOOTHING",
  "HOLT_WINTERS",
  "LINEAR_REGRESSION",
  "ETS",
  "THETA",
  "AUTO",
] as const;

type EnumRow = { values: string[] };

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(
    `CREATE TYPE "ForecastModel" AS ENUM (${STATISTICAL_MODELS.map((m) => `'${m}'`).join(", ")});`,
  );
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("ForecastModel PERCENTAGE migration", () => {
  it("adds PERCENTAGE while keeping every statistical model value", async () => {
    const { rows } = await client.query<EnumRow>(
      `SELECT enum_range(NULL::"ForecastModel")::text[] AS values`,
    );
    const values = rows[0]!.values;
    expect(values).toContain("PERCENTAGE");
    for (const model of STATISTICAL_MODELS) {
      expect(values).toContain(model);
    }
    expect(values).toHaveLength(STATISTICAL_MODELS.length + 1);
  });
});
