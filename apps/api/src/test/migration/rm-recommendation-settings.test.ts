import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/rm-recommendation-settings.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261012160000_rm_recommendation_settings/migration.sql",
  import.meta.url,
);

const schemaName = `test_rm_recommendation_settings_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`
    CREATE TABLE "positions" ("id" VARCHAR(36) PRIMARY KEY, "permissions" TEXT[] NOT NULL);
    INSERT INTO "positions" VALUES
      ('adjuster', ARRAY['forecast:rm:read', 'forecast:rm:adjust']),
      ('already', ARRAY['forecast:rm:adjust', 'forecast:rm:horizon-settings']),
      ('reader', ARRAY['forecast:rm:read']);
  `);
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("20261012160000_rm_recommendation_settings", () => {
  it("seeds one default row (4 / 3) per planning group", async () => {
    const rows = await client.query<{ group: string; need_horizon: number; open_po_months: number; updated_by: string | null }>(
      `SELECT "group", need_horizon, open_po_months, updated_by FROM "rm_recommendation_settings" ORDER BY "group"`,
    );
    expect(rows.rows).toEqual([
      { group: "FFO", need_horizon: 4, open_po_months: 3, updated_by: null },
      { group: "FP_IMPORT", need_horizon: 4, open_po_months: 3, updated_by: null },
      { group: "FP_LOCAL", need_horizon: 4, open_po_months: 3, updated_by: null },
    ]);
  });

  it("rejects a second row for the same group and an unknown group", async () => {
    await expect(client.query(`INSERT INTO "rm_recommendation_settings" ("group", "updated_at") VALUES ('FFO', CURRENT_TIMESTAMP)`)).rejects.toThrow();
    await expect(client.query(`INSERT INTO "rm_recommendation_settings" ("group", "updated_at") VALUES ('OTHER', CURRENT_TIMESTAMP)`)).rejects.toThrow();
  });

  it("grants forecast:rm:horizon-settings only to positions holding forecast:rm:adjust, once", async () => {
    const positions = await client.query<{ id: string; permissions: string[] }>(
      `SELECT id, permissions FROM "positions" ORDER BY id`,
    );
    expect(positions.rows).toEqual([
      { id: "adjuster", permissions: ["forecast:rm:read", "forecast:rm:adjust", "forecast:rm:horizon-settings"] },
      { id: "already", permissions: ["forecast:rm:adjust", "forecast:rm:horizon-settings"] },
      { id: "reader", permissions: ["forecast:rm:read"] },
    ]);
  });
});
