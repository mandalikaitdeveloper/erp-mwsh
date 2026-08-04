import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20260804000000_backfill_stock_permission_keys/migration.sql",
  import.meta.url,
);
const schemaName = `test_stock_permission_backfill_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(`
    CREATE TABLE "positions" (
      "id" VARCHAR(36) PRIMARY KEY,
      "permissions" TEXT[] NOT NULL
    );
    INSERT INTO "positions" ("id", "permissions") VALUES
      ('fg-reader', ARRAY['inventory:fg:read']),
      ('fg-writer', ARRAY['inventory:fg:write']),
      ('rm-reader', ARRAY['inventory:rm:read']),
      ('rm-writer', ARRAY['inventory:rm:write']),
      ('dedicated', ARRAY['inventory:fg-stock:read']);
  `);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: stock permission backfill", () => {
  test("grants dedicated stock keys to existing parent inventory grants", async () => {
    const migrationFile = Bun.file(MIGRATION_PATH);
    if (await migrationFile.exists()) await client.query(await migrationFile.text());

    const rows = (await client.query<{ id: string; permissions: string[] }>(`
      SELECT "id", "permissions" FROM "positions" ORDER BY "id"
    `)).rows;

    expect(rows).toEqual([
      { id: "dedicated", permissions: ["inventory:fg-stock:read"] },
      { id: "fg-reader", permissions: ["inventory:fg:read", "inventory:fg-stock:read"] },
      { id: "fg-writer", permissions: ["inventory:fg:write", "inventory:fg-stock:write"] },
      { id: "rm-reader", permissions: ["inventory:rm:read", "inventory:rm-stock:read"] },
      { id: "rm-writer", permissions: ["inventory:rm:write", "inventory:rm-stock:write"] },
    ]);
  });
});
