import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/rm-planning-visibility.test.ts
// Fixtures live only in a uniquely named schema; public tables are never touched.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261012080000_rm_planning_visibility/migration.sql",
  import.meta.url,
);

const schemaName = `test_rm_planning_visibility_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });
const HIDDEN_RM = "11111111-1111-1111-1111-111111111111";
const VISIBLE_RM = "22222222-2222-2222-2222-222222222222";

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);
  await client.query(`
    CREATE TABLE "raw_materials" ("id" VARCHAR(36) PRIMARY KEY);
    CREATE TABLE "rm_work_orders" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "hidden_at" TIMESTAMP(3),
      "created_by" VARCHAR(100) NOT NULL,
      "updated_by" VARCHAR(100)
    );
    CREATE INDEX "rm_work_orders_year_month_hidden_at_rm_id_idx" ON "rm_work_orders"("year", "month", "hidden_at", "rm_id");
    INSERT INTO "raw_materials" ("id") VALUES ('${HIDDEN_RM}'), ('${VISIBLE_RM}');
    INSERT INTO "rm_work_orders" ("rm_id","month","year","hidden_at","created_by","updated_by") VALUES
      ('${HIDDEN_RM}', 12, 2026, '2026-12-05 10:00:00', 'creator', 'hider'),
      ('${VISIBLE_RM}', 12, 2026, NULL, 'creator', NULL);
  `);
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("20261012080000_rm_planning_visibility", () => {
  it("carries hidden Work Orders into rm_planning_visibilities", async () => {
    const rows = await client.query<{ rm_id: string; month: number; year: number; hidden_by: string; hidden_at: Date }>(
      `SELECT rm_id, month, year, hidden_by, hidden_at FROM "rm_planning_visibilities"`,
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ rm_id: HIDDEN_RM, month: 12, year: 2026, hidden_by: "hider" });
    expect(rows.rows[0]!.hidden_at.getUTCDate()).toBe(5);
  });

  it("drops rm_work_orders.hidden_at and keeps one row per RM × period", async () => {
    const columns = await client.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'rm_work_orders' AND column_name = 'hidden_at'`,
      [schemaName],
    );
    expect(columns.rowCount).toBe(0);
    await client.query(`INSERT INTO "rm_planning_visibilities" ("rm_id","month","year","hidden_by") VALUES ('${VISIBLE_RM}', 12, 2026, 'a')`);
    await expect(client.query(`INSERT INTO "rm_planning_visibilities" ("rm_id","month","year","hidden_by") VALUES ('${VISIBLE_RM}', 12, 2026, 'b')`)).rejects.toThrow();
  });
});
