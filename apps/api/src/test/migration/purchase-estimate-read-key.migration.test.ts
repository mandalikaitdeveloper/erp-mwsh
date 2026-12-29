import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// AC13 / BR10: migration M3 grants `forecast:rm:purchase-estimate:read` to every role that holds
// `forecast:rm:submit` or `forecast:rm:approve`, once and idempotent.
// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   env NODE_ENV=test bun test --serial ./src/test/migration/purchase-estimate-read-key.migration.test.ts
// The fixture lives in a throwaway schema, so no real role changes.
const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20261231080200_purchase_estimate_read_key/migration.sql",
  import.meta.url,
);
const NEW_KEY = "forecast:rm:purchase-estimate:read";
const schemaName = `test_purchase_estimate_read_key_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

async function readRoles(): Promise<Record<string, string[]>> {
  const rows = (await client.query<{ id: string; permissions: string[] }>(
    `SELECT id, permissions FROM roles ORDER BY id`,
  )).rows;
  return Object.fromEntries(rows.map((row) => [row.id, row.permissions]));
}

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(`
    CREATE TABLE "roles" (
      "id" TEXT PRIMARY KEY,
      "permissions" TEXT[] NOT NULL
    );
    INSERT INTO "roles" ("id", "permissions") VALUES
      ('ppic', ARRAY['forecast:rm:read', 'forecast:rm:submit', 'warehouse:read']),
      ('manager-sc', ARRAY['forecast:rm:approve', 'forecast:rm:read']),
      ('gudang', ARRAY['warehouse:read', 'forecast:rm:read']),
      ('already', ARRAY['forecast:rm:submit', '${NEW_KEY}', 'forecast:rm:read']),
      ('empty', ARRAY[]::TEXT[]);
  `);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration M3: purchase estimate read key", () => {
  test("grants the key once to submit and approve roles, and runs twice without a change", async () => {
    const migration = Bun.file(MIGRATION_PATH);
    expect(await migration.exists()).toBe(true);
    const sql = await migration.text();

    await client.query(sql);
    const afterFirst = await readRoles();

    expect(afterFirst["ppic"]).toEqual(["forecast:rm:read", "forecast:rm:submit", "warehouse:read", NEW_KEY]);
    expect(afterFirst["manager-sc"]).toEqual(["forecast:rm:approve", "forecast:rm:read", NEW_KEY]);
    // A role without submit or approve stays unchanged.
    expect(afterFirst["gudang"]).toEqual(["warehouse:read", "forecast:rm:read"]);
    expect(afterFirst["empty"]).toEqual([]);
    // A role that already holds the key is not touched: same order, one copy.
    expect(afterFirst["already"]).toEqual(["forecast:rm:submit", NEW_KEY, "forecast:rm:read"]);

    await client.query(sql);
    const afterSecond = await readRoles();

    expect(afterSecond).toEqual(afterFirst);
    for (const permissions of Object.values(afterSecond)) {
      expect(permissions.filter((key) => key === NEW_KEY).length).toBeLessThanOrEqual(1);
    }
  });
});
