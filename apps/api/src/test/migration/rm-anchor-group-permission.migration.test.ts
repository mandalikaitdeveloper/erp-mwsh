import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/rm-anchor-group-permission.migration.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261021090000_rm_anchor_group_permission/migration.sql",
  import.meta.url,
);

const schemaName = `test_rm_anchor_group_permission_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`
    CREATE TABLE "positions" ("id" VARCHAR(36) PRIMARY KEY, "permissions" TEXT[] NOT NULL);
    INSERT INTO "positions" VALUES
      ('planner', ARRAY['forecast:rm:read', 'forecast:rm:horizon-settings']),
      ('already', ARRAY['forecast:rm:horizon-settings', 'forecast:rm:anchor-groups']),
      ('reader', ARRAY['forecast:rm:read']);
  `);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

const readPositions = async () =>
  (await client.query<{ id: string; permissions: string[] }>(`SELECT id, permissions FROM "positions" ORDER BY id`)).rows;

describe("20261021090000_rm_anchor_group_permission", () => {
  it("grants forecast:rm:anchor-groups only to positions holding forecast:rm:horizon-settings", async () => {
    await client.query(await Bun.file(MIGRATION).text());

    expect(await readPositions()).toEqual([
      { id: "already", permissions: ["forecast:rm:horizon-settings", "forecast:rm:anchor-groups"] },
      { id: "planner", permissions: ["forecast:rm:read", "forecast:rm:horizon-settings", "forecast:rm:anchor-groups"] },
      { id: "reader", permissions: ["forecast:rm:read"] },
    ]);
  });

  it("is idempotent: a second run changes nothing", async () => {
    const before = await readPositions();

    await client.query(await Bun.file(MIGRATION).text());

    expect(await readPositions()).toEqual(before);
  });
});
