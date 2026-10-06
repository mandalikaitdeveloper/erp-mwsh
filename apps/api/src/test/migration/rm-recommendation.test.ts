import { afterAll, beforeEach, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/rm-recommendation.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261006090000_rm_recommendation_planning/migration.sql",
  import.meta.url,
);

const schemaName = `test_rm_recommendation_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

const RM_BASE_ID = "11111111-1111-1111-1111-111111111111";
const WO_RM_ID = "22222222-2222-2222-2222-222222222222";

type IndexRow = { indexname: string; indexdef: string };

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  // Minimal pre-state for the tables/columns the migration touches.
  await client.query(`
    CREATE TABLE "raw_materials" (
      "id" VARCHAR(36) PRIMARY KEY,
      "name" VARCHAR(255) NOT NULL
    );
    CREATE TYPE "RMWorkOrderStatus" AS ENUM ('DRAFT', 'APPROVED');
    CREATE TABLE "rm_work_orders" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "quantity" DECIMAL(18,2) NOT NULL,
      "status" "RMWorkOrderStatus" NOT NULL DEFAULT 'DRAFT',
      "approved_by" VARCHAR(100),
      "approved_at" TIMESTAMP(3),
      "created_by" VARCHAR(100) NOT NULL,
      "updated_by" VARCHAR(100),
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL,
      CONSTRAINT "rm_work_orders_rm_id_month_year_key" UNIQUE ("rm_id", "month", "year")
    );
    INSERT INTO "raw_materials" ("id","name")
      VALUES ('${RM_BASE_ID}','RM Base'), ('${WO_RM_ID}','RM WO');
    INSERT INTO "rm_work_orders" ("rm_id","month","year","quantity","created_by","updated_at")
      VALUES ('${WO_RM_ID}', 12, 2026, 100, 'migration-test', now());
  `);

  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

beforeEach(async () => {
  await client.query(`DELETE FROM "rm_need_overrides"`);
});

describe("Migration: RM recommendation planning persistence", () => {
  it("creates the override table with a unique (rm_id, month, year) key", async () => {
    await client.query(
      `INSERT INTO "rm_need_overrides" ("rm_id","month","year","quantity","created_by","updated_at")
       VALUES ($1, 12, 2026, 10, 'migration-test', now())`,
      [RM_BASE_ID],
    );
    await expect(
      client.query(
        `INSERT INTO "rm_need_overrides" ("rm_id","month","year","quantity","created_by","updated_at")
         VALUES ($1, 12, 2026, 20, 'migration-test', now())`,
        [RM_BASE_ID],
      ),
    ).rejects.toThrow(/rm_need_overrides_rm_id_month_year_key/);
  });

  it("allows a zero-quantity override (zero is a valid present value)", async () => {
    await client.query(
      `INSERT INTO "rm_need_overrides" ("rm_id","month","year","quantity","created_by","updated_at")
       VALUES ($1, 1, 2026, 0, 'migration-test', now())`,
      [RM_BASE_ID],
    );
    const row = await client.query<{ quantity: string }>(
      `SELECT quantity FROM "rm_need_overrides" WHERE rm_id = $1 AND month = 1 AND year = 2026`,
      [RM_BASE_ID],
    );
    expect(Number(row.rows[0]!.quantity)).toBe(0);
  });

  it("enforces month/year/quantity CHECK constraints", async () => {
    const insert = (month: number, year: number, quantity: number) =>
      client.query(
        `INSERT INTO "rm_need_overrides" ("rm_id","month","year","quantity","created_by","updated_at")
         VALUES ($1, $2, $3, $4, 'migration-test', now())`,
        [RM_BASE_ID, month, year, quantity],
      );
    await expect(insert(0, 2026, 1)).rejects.toThrow(/rm_need_overrides_month_check/);
    await expect(insert(13, 2026, 1)).rejects.toThrow(/rm_need_overrides_month_check/);
    await expect(insert(1, 1999, 1)).rejects.toThrow(/rm_need_overrides_year_check/);
    await expect(insert(1, 2101, 1)).rejects.toThrow(/rm_need_overrides_year_check/);
    await expect(insert(1, 2026, -1)).rejects.toThrow(/rm_need_overrides_quantity_check/);
  });

  it("adds hidden_at to rm_work_orders defaulting to NULL", async () => {
    const row = await client.query<{ hidden_at: Date | null }>(
      `SELECT hidden_at FROM "rm_work_orders" WHERE rm_id = $1 AND month = 12 AND year = 2026`,
      [WO_RM_ID],
    );
    expect(row.rows[0]!.hidden_at).toBeNull();
  });

  it("cascades override deletion when the RM is deleted", async () => {
    await client.query(
      `INSERT INTO "rm_need_overrides" ("rm_id","month","year","quantity","created_by","updated_at")
       VALUES ($1, 2, 2026, 5, 'migration-test', now())`,
      [RM_BASE_ID],
    );
    await client.query(`DELETE FROM "raw_materials" WHERE id = $1`, [RM_BASE_ID]);
    const remaining = await client.query(`SELECT 1 FROM "rm_need_overrides" WHERE rm_id = $1`, [RM_BASE_ID]);
    expect(remaining.rowCount).toBe(0);
    await client.query(
      `INSERT INTO "raw_materials" ("id","name") VALUES ($1,'RM Base')`,
      [RM_BASE_ID],
    );
  });

  it("leaves no override rows after an aborted transaction", async () => {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO "rm_need_overrides" ("rm_id","month","year","quantity","created_by","updated_at")
       VALUES ($1, 3, 2026, 7, 'migration-test', now())`,
      [RM_BASE_ID],
    );
    await client.query("ROLLBACK");
    const remaining = await client.query(`SELECT 1 FROM "rm_need_overrides"`);
    expect(remaining.rowCount).toBe(0);
  });

  it("creates the planning indexes", async () => {
    const indexes = (
      await client.query<IndexRow>(
        `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1`,
        [schemaName],
      )
    ).rows.map((row) => row.indexname);
    expect(indexes).toContain("rm_need_overrides_rm_id_month_year_key");
    expect(indexes).toContain("rm_need_overrides_year_month_idx");
    expect(indexes).toContain("rm_work_orders_year_month_hidden_at_rm_id_idx");
  });
});
