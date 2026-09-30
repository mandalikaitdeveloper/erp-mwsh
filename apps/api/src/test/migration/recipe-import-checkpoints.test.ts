import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20260930010000_add_recipe_import_checkpoints/migration.sql",
  import.meta.url,
);
const schemaName = `test_recipe_checkpoints_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(await Bun.file(MIGRATION_PATH).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: recipe import retry checkpoints", () => {
  test("creates a unique import-FG checkpoint with bounded outcome and row count", async () => {
    const importId = crypto.randomUUID();
    const insert = `INSERT INTO fg_recipe_import_checkpoints
      (import_id, fg_code, outcome, row_count, reasons)
      VALUES ($1, $2, $3, $4, $5::jsonb)`;

    await client.query(insert, [importId, "FG-A", "appended", 3, "[]"]);

    await expect(client.query(insert, [importId, "FG-A", "appended", 3, "[]"])).rejects.toThrow();
    await expect(client.query(insert, [importId, "FG-B", "unknown", 3, "[]"])).rejects.toThrow(
      /recipe_import_checkpoint_outcome_check/,
    );
    await expect(client.query(insert, [importId, "FG-C", "skipped", 0, "[]"])).rejects.toThrow(
      /recipe_import_checkpoint_rows_check/,
    );

    await client.query(insert, [crypto.randomUUID(), "FG-A", "appended", 3, "[]"]);
    const rows = await client.query<{ total: number }>(
      "SELECT COUNT(*)::int AS total FROM fg_recipe_import_checkpoints",
    );
    expect(rows.rows[0]?.total).toBe(2);
  });

  test("does not add foreign keys to recipe or master tables", async () => {
    const constraints = await client.query<{ type: string; name: string }>(
      `SELECT c.contype AS type, c.conname AS name
       FROM pg_constraint c
       JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = $1 AND c.conrelid = 'fg_recipe_import_checkpoints'::regclass`,
      [schemaName],
    );

    expect(constraints.rows.filter((row) => row.type === "f")).toEqual([]);
    expect(constraints.rows.map((row) => row.name)).toContain("fg_recipe_import_checkpoints_pkey");
  });
});
