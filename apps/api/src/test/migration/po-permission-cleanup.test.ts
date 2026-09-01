import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20260831010000_remove_legacy_po_permission_keys/migration.sql",
  import.meta.url,
);
const schemaName = `test_po_permission_cleanup_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(`
    CREATE TABLE "positions" (
      "id" TEXT PRIMARY KEY,
      "permissions" TEXT[] NOT NULL
    );
    INSERT INTO "positions" ("id", "permissions") VALUES
      ('mixed', ARRAY[
        'inventory:rm:read',
        'purchase:po:read',
        'system:position:manage',
        'purchase:candidates:fragrance:create'
      ]),
      ('legacy-only', ARRAY[
        'purchase:po:create',
        'purchase:receipt:create'
      ]),
      ('unrelated', ARRAY['warehouse:read']);
  `);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: replace legacy PO permission keys", () => {
  test("preserves each legacy grant's category-equivalent lifecycle access", async () => {
    const migration = Bun.file(MIGRATION_PATH);
    expect(await migration.exists()).toBe(true);
    await client.query(await migration.text());

    const rows = (await client.query<{ id: string; permissions: string[] }>(
      `SELECT id, permissions FROM positions ORDER BY id`,
    )).rows;

    expect(rows).toEqual([
      {
        id: "legacy-only",
        permissions: [
          "purchase:po:fragrance:write",
          "purchase:po:import:write",
          "purchase:po:local:write",
          "purchase:po:fragrance:receive",
          "purchase:po:import:receive",
          "purchase:po:local:receive",
        ],
      },
      {
        id: "mixed",
        permissions: [
          "inventory:rm:read",
          "purchase:po:fragrance:read",
          "purchase:po:import:read",
          "purchase:po:local:read",
          "system:position:manage",
          "purchase:po:fragrance:write",
        ],
      },
      { id: "unrelated", permissions: ["warehouse:read"] },
    ]);
    expect(rows.flatMap((row) => row.permissions)).not.toEqual(expect.arrayContaining([
      "purchase:po:read",
      "purchase:po:create",
      "purchase:receipt:create",
      "purchase:candidates:fragrance:create",
    ]));
  });
});
