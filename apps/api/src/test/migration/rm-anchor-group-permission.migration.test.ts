import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/rm-anchor-group-permission.migration.test.ts
// Runs against the real migrated schema (divisions, positions, roles) of the test database.
// Everything happens in one transaction that is rolled back, so no row is left behind.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261021090000_rm_anchor_group_permission/migration.sql",
  import.meta.url,
);

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `anchor-perm-${process.pid}-${Date.now()}`;

beforeAll(async () => {
  await client.connect();
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO "divisions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
    [`${tag}-div`],
  );
  for (const key of ["planner", "already", "reader"]) {
    await client.query(
      `INSERT INTO "positions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
      [`${tag}-${key}`],
    );
  }
  const roles: Array<[string, string[]]> = [
    ["planner", ["forecast:rm:read", "forecast:rm:horizon-settings"]],
    ["already", ["forecast:rm:horizon-settings", "forecast:rm:anchor-groups"]],
    ["reader", ["forecast:rm:read"]],
  ];
  for (const [key, permissions] of roles) {
    await client.query(
      `INSERT INTO "roles" ("id", "slug", "division_id", "position_id", "permissions", "updated_at")
       VALUES ($1::TEXT, $1::VARCHAR, $2, $3, $4::TEXT[], CURRENT_TIMESTAMP)`,
      [`${tag}-${key}`, `${tag}-div`, `${tag}-${key}`, permissions],
    );
  }
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

const readRoles = async () =>
  (
    await client.query<{ id: string; permissions: string[] }>(
      `SELECT id, permissions FROM "roles" WHERE id LIKE $1 ORDER BY id`,
      [`${tag}-%`],
    )
  ).rows;

describe("20261021090000_rm_anchor_group_permission", () => {
  it("grants forecast:rm:anchor-groups only to roles holding forecast:rm:horizon-settings", async () => {
    await client.query(await Bun.file(MIGRATION).text());

    expect(await readRoles()).toEqual([
      { id: `${tag}-already`, permissions: ["forecast:rm:horizon-settings", "forecast:rm:anchor-groups"] },
      {
        id: `${tag}-planner`,
        permissions: ["forecast:rm:read", "forecast:rm:horizon-settings", "forecast:rm:anchor-groups"],
      },
      { id: `${tag}-reader`, permissions: ["forecast:rm:read"] },
    ]);
  });

  it("is idempotent: a second run changes nothing", async () => {
    const before = await readRoles();

    await client.query(await Bun.file(MIGRATION).text());

    expect(await readRoles()).toEqual(before);
  });
});
