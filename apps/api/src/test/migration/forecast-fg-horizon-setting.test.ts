import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/forecast-fg-horizon-setting.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261110130000_forecast_fg_horizon_setting/migration.sql",
  import.meta.url,
);

const schemaName = `test_forecast_fg_horizon_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  // "roles" copies the columns of the real migrated table, so a grant that names a table or a
  // column the schema does not have fails here (L096). The first draft updated "positions".
  await client.query(`
    CREATE TABLE "forecast_settings" ("id" INTEGER PRIMARY KEY, "sales_history_months" INTEGER NOT NULL DEFAULT 3);
    INSERT INTO "forecast_settings" ("id") VALUES (1);
    CREATE TABLE "roles" (LIKE public."roles" INCLUDING DEFAULTS);
    INSERT INTO "roles" ("id", "slug", "position_id", "division_id", "permissions", "updated_at") VALUES
      ('adjuster', 'adjuster', 'p', 'd', ARRAY['forecast:read', 'forecast:adjust'], CURRENT_TIMESTAMP),
      ('already', 'already', 'p', 'd', ARRAY['forecast:adjust', 'forecast:horizon-settings'], CURRENT_TIMESTAMP),
      ('reader', 'reader', 'p', 'd', ARRAY['forecast:read'], CURRENT_TIMESTAMP),
      ('rm-adjuster', 'rm-adjuster', 'p', 'd', ARRAY['forecast:rm:adjust'], CURRENT_TIMESTAMP);
  `);
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("20261110130000_forecast_fg_horizon_setting", () => {
  test("adds fg_horizon_months = 4 to the existing row and keeps it inside 1–12", async () => {
    const rows = await client.query<{ fg_horizon_months: number }>(`SELECT fg_horizon_months FROM "forecast_settings" WHERE id = 1`);
    expect(rows.rows).toEqual([{ fg_horizon_months: 4 }]);
    await client.query(`UPDATE "forecast_settings" SET fg_horizon_months = 12 WHERE id = 1`);
    for (const invalid of [0, 13]) {
      await expect(client.query(`UPDATE "forecast_settings" SET fg_horizon_months = ${invalid} WHERE id = 1`)).rejects.toThrow();
    }
    await expect(client.query(`UPDATE "forecast_settings" SET fg_horizon_months = NULL WHERE id = 1`)).rejects.toThrow();
  });

  test("grants forecast:horizon-settings only to roles holding forecast:adjust, once", async () => {
    const roles = await client.query<{ id: string; permissions: string[] }>(`SELECT id, permissions FROM "roles" ORDER BY id`);
    expect(roles.rows).toEqual([
      { id: "adjuster", permissions: ["forecast:read", "forecast:adjust", "forecast:horizon-settings"] },
      { id: "already", permissions: ["forecast:adjust", "forecast:horizon-settings"] },
      { id: "reader", permissions: ["forecast:read"] },
      { id: "rm-adjuster", permissions: ["forecast:rm:adjust"] },
    ]);
  });
});
