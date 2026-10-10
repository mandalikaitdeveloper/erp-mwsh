import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20261010130000_candidate_approval_permissions/migration.sql",
  import.meta.url,
);
const schemaName = `test_candidate_approval_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`
    CREATE TABLE "positions" ("id" VARCHAR(36) PRIMARY KEY, "permissions" TEXT[] NOT NULL);
    INSERT INTO "positions" VALUES
      ('approver', ARRAY['forecast:rm:read', 'forecast:rm:workorder-approve']),
      ('corrector', ARRAY['forecast:rm:workorder-correction', 'purchase:po:local:candidate-correction']),
      ('both', ARRAY['forecast:rm:workorder-approve', 'forecast:rm:workorder-correction']),
      ('unrelated', ARRAY['forecast:rm:workorder-write', 'purchase:po:local:read']);
  `);
  await client.query(await Bun.file(MIGRATION_PATH).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: candidate approval permissions", () => {
  test("grants category-scoped Purchase keys and retires the Forecast keys", async () => {
    const positions = await client.query<{ id: string; permissions: string[] }>(
      `SELECT id, permissions FROM "positions" ORDER BY id`,
    );
    expect(positions.rows).toEqual([
      { id: "approver", permissions: [
        "forecast:rm:read",
        "purchase:po:fragrance:candidate-approve", "purchase:po:import:candidate-approve", "purchase:po:local:candidate-approve",
      ] },
      { id: "both", permissions: [
        "purchase:po:fragrance:candidate-approve", "purchase:po:import:candidate-approve", "purchase:po:local:candidate-approve",
        "purchase:po:fragrance:candidate-correction", "purchase:po:import:candidate-correction", "purchase:po:local:candidate-correction",
      ] },
      { id: "corrector", permissions: [
        "purchase:po:local:candidate-correction",
        "purchase:po:fragrance:candidate-correction", "purchase:po:import:candidate-correction",
      ] },
      { id: "unrelated", permissions: ["forecast:rm:workorder-write", "purchase:po:local:read"] },
    ]);
  });
});
