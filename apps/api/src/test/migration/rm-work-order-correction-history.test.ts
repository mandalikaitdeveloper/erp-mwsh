import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION_PATH = new URL(
  "../../../prisma/migrations/20261010080000_rm_work_order_correction_history/migration.sql",
  import.meta.url,
);
const schemaName = `test_rm_wo_history_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`
    CREATE TABLE "raw_materials" ("id" VARCHAR(36) PRIMARY KEY);
    CREATE TYPE "RMWorkOrderStatus" AS ENUM ('DRAFT', 'APPROVED');
    CREATE TABLE "rm_work_orders" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "quantity" DECIMAL(18,2) NOT NULL,
      "status" "RMWorkOrderStatus" NOT NULL DEFAULT 'DRAFT'
    );
    CREATE TABLE "positions" ("id" VARCHAR(36) PRIMARY KEY, "permissions" TEXT[] NOT NULL);
    INSERT INTO "raw_materials" VALUES ('rm-history');
    INSERT INTO "rm_work_orders" ("rm_id", "month", "year", "quantity") VALUES ('rm-history', 10, 2026, 50);
    INSERT INTO "positions" VALUES
      ('writer', ARRAY['forecast:rm:adjust']),
      ('approver', ARRAY['forecast:rm:finalize']),
      ('unrelated', ARRAY['forecast:rm:read']);
  `);
  await client.query(await Bun.file(MIGRATION_PATH).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: RM Work Order correction and history", () => {
  test("adds optimistic versioning and backfills separated permissions", async () => {
    const workOrder = await client.query<{ version: number }>(
      `SELECT version FROM "rm_work_orders" WHERE rm_id = 'rm-history'`,
    );
    const positions = await client.query<{ id: string; permissions: string[] }>(
      `SELECT id, permissions FROM "positions" ORDER BY id`,
    );
    expect(workOrder.rows[0]?.version).toBe(1);
    expect(positions.rows).toEqual([
      { id: "approver", permissions: ["forecast:rm:finalize", "forecast:rm:workorder-approve"] },
      { id: "unrelated", permissions: ["forecast:rm:read"] },
      { id: "writer", permissions: ["forecast:rm:adjust", "forecast:rm:workorder-write"] },
    ]);
  });

  test("stores nullable corrections and history independently of Work Order deletion", async () => {
    await client.query(`
      INSERT INTO "rm_recommendation_corrections"
        (id, rm_id, month, year, quantity, created_by, updated_at)
      VALUES ('correction-1', 'rm-history', 10, 2026, NULL, 'actor@test.local', now());
      INSERT INTO "rm_work_order_changes"
        (id, rm_id, month, year, work_order_id, type, before, after, created_by)
      VALUES ('change-1', 'rm-history', 10, 2026, 1, 'CORRECTION_UPDATED', NULL,
        '{"quantity": null}'::jsonb, 'actor@test.local');
      DELETE FROM "rm_work_orders" WHERE rm_id = 'rm-history';
    `);
    const rows = await client.query<{ work_order_id: number | null; after: { quantity: null } }>(
      `SELECT work_order_id, after FROM "rm_work_order_changes" WHERE id = 'change-1'`,
    );
    expect(rows.rows[0]).toEqual({ work_order_id: 1, after: { quantity: null } });
    await expect(client.query(`DELETE FROM "raw_materials" WHERE id = 'rm-history'`)).rejects.toThrow();
  });
});
