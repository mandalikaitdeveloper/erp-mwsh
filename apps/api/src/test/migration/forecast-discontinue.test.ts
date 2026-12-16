import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables. Every test works in one transaction and rolls it back (L021).
const MIGRATION = new URL(
  "../../../prisma/migrations/20261111080000_forecast_discontinue/migration.sql",
  import.meta.url,
);
const SOURCE_START = "-- AlterTable: Work Order source (D1, N2)";
const SOURCE_END = "-- CreateTable: Discontinue anchor (D2)";

const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function inRolledBackTransaction(run: () => Promise<void>): Promise<void> {
  await client.query("BEGIN");
  try {
    await run();
  } finally {
    await client.query("ROLLBACK");
  }
}

// A failed statement aborts the transaction; a savepoint keeps the later statements usable.
// Only a unique violation (23505) or a check violation (23514) counts as refused; any other error fails the test.
async function expectRefused(sql: string, code: "23505" | "23514", params: unknown[], constraint: string): Promise<void> {
  await client.query("SAVEPOINT refused");
  let refusedWith: string | undefined;
  let violated: string | undefined;
  try {
    await client.query(sql, params);
  } catch (error) {
    refusedWith = (error as { code?: string }).code;
    violated = (error as { constraint?: string }).constraint;
  }
  await client.query("ROLLBACK TO SAVEPOINT refused");
  expect(refusedWith).toBe(code);
  expect(violated).toBe(constraint);
}

async function seedRawMaterial(id: string): Promise<void> {
  await client.query(`INSERT INTO "raw_materials" (id, slug, name) VALUES ($1::text, $1::text, $1::text)`, [id]);
}

async function seedFinishGood(id: string): Promise<void> {
  await client.query(
    `INSERT INTO "finish_goods" (id, code, slug, name, status, updated_at)
     VALUES ($1::text, $1::text, $1::text, $1::text, 'DISCONTINUE', now())`,
    [id],
  );
}

async function seedProjection(id: string): Promise<void> {
  for (const group of [`${id}-new`, `${id}-ref`]) {
    await client.query(
      `INSERT INTO "forecast_groups" (id, name, name_key, updated_at) VALUES ($1::text, $1::text, $1::text, now())`,
      [group],
    );
  }
  await client.query(
    `INSERT INTO "prodev_projections"
       (id, forecast_group_id, reference_group_id, launch_month, launch_year, horizon, created_by, updated_at)
     VALUES ($1, $2, $3, 11, 2026, 6, 'actor@test.local', now())`,
    [id, `${id}-new`, `${id}-ref`],
  );
}

const INSERT_WORK_ORDER = `
  INSERT INTO "rm_work_orders" (rm_id, month, year, quantity, created_by, updated_at, source, prodev_projection_id)
  VALUES ($1, 11, 2026, 10, 'actor@test.local', now(), $2::"RMWorkOrderSource", $3)`;

const INSERT_ANCHOR = `
  INSERT INTO "discontinue_anchors" (id, fg_id, month, year, anchor_rm_id, quantity, created_by, updated_at)
  VALUES (gen_random_uuid()::text, $1, $2, 2026, $3, $4, 'actor@test.local', now())`;

const INSERT_BATCH = `
  INSERT INTO "discontinue_work_order_batches" (id, month, year, idempotency_scope, idempotency_key, request_hash, result, created_by)
  VALUES (gen_random_uuid()::text, 11, 2026, $1, $2::uuid, $3, '{}'::jsonb, 'actor@test.local')`;

// The shape of rm_work_orders before this migration (prodev_new_launching_tables): no source column,
// uniques keyed on prodev_projection_id. Rebuilt inside the rolled-back transaction.
const PRE_MIGRATION_SHAPE = `
  ALTER TABLE "rm_work_orders" DROP CONSTRAINT "rm_work_orders_source_projection_check";
  DROP INDEX "rm_work_orders_general_period_key";
  DROP INDEX "rm_work_orders_discontinue_period_key";
  DROP INDEX "rm_work_orders_prodev_period_key";
  ALTER TABLE "rm_work_orders" DROP COLUMN "source";
  CREATE UNIQUE INDEX "rm_work_orders_general_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE prodev_projection_id IS NULL;
  CREATE UNIQUE INDEX "rm_work_orders_prodev_period_key" ON "rm_work_orders"("rm_id", "month", "year", "prodev_projection_id") WHERE prodev_projection_id IS NOT NULL;`;

async function sourceStatements(): Promise<string> {
  const sql = await Bun.file(MIGRATION).text();
  const start = sql.indexOf(SOURCE_START);
  const end = sql.indexOf(SOURCE_END);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end);
}

describe("20261111080000_forecast_discontinue: Work Order source backfill (D1, N2)", () => {
  test("an existing Prodev row becomes PRODEV, a General row stays GENERAL, and no other column changes", async () => {
    const statements = await sourceStatements();
    await inRolledBackTransaction(async () => {
      await client.query(PRE_MIGRATION_SHAPE);
      await seedRawMaterial("rm-fdisc-backfill");
      await seedProjection("proj-fdisc-backfill");
      await client.query(
        `INSERT INTO "rm_work_orders"
           (rm_id, month, year, quantity, status, version, approved_by, approved_at, created_by, updated_by, updated_at, prodev_projection_id)
         VALUES
           ('rm-fdisc-backfill', 11, 2026, 12.34, 'APPROVED', 3, 'approver@test.local', '2026-11-01T00:00:00Z', 'actor@test.local', 'editor@test.local', '2026-11-02T00:00:00Z', NULL),
           ('rm-fdisc-backfill', 11, 2026, 5.5, 'DRAFT', 1, NULL, NULL, 'actor@test.local', NULL, '2026-11-03T00:00:00Z', 'proj-fdisc-backfill')`,
      );
      const snapshot = `
        SELECT to_jsonb(w) - 'source' AS row, prodev_projection_id
        FROM "rm_work_orders" w WHERE rm_id = 'rm-fdisc-backfill' ORDER BY id`;
      const before = await client.query<{ row: Record<string, unknown> }>(snapshot);

      await client.query(statements);

      const after = await client.query<{ row: Record<string, unknown> }>(snapshot);
      expect(after.rows).toEqual(before.rows);
      const sources = await client.query<{ source: string; prodev_projection_id: string | null }>(
        `SELECT source::text AS source, prodev_projection_id FROM "rm_work_orders"
         WHERE rm_id = 'rm-fdisc-backfill' ORDER BY id`,
      );
      expect(sources.rows).toEqual([
        { source: "GENERAL", prodev_projection_id: null },
        { source: "PRODEV", prodev_projection_id: "proj-fdisc-backfill" },
      ]);
      const mismatched = await client.query(
        `SELECT 1 FROM "rm_work_orders" WHERE (source = 'PRODEV') <> (prodev_projection_id IS NOT NULL)`,
      );
      expect(mismatched.rowCount).toBe(0);
    });
  });

  test("a new row without a source is GENERAL", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-fdisc-default");
      await client.query(
        `INSERT INTO "rm_work_orders" (rm_id, month, year, quantity, created_by, updated_at)
         VALUES ('rm-fdisc-default', 11, 2026, 0, 'actor@test.local', now())`,
      );
      const rows = await client.query<{ source: string }>(
        `SELECT source::text AS source FROM "rm_work_orders" WHERE rm_id = 'rm-fdisc-default'`,
      );
      expect(rows.rows).toEqual([{ source: "GENERAL" }]);
    });
  });
});

describe("20261111080000_forecast_discontinue: Work Order source uniques and CHECK (D1)", () => {
  test("allows one General, one Discontinue, and one Prodev Work Order for the same RM and month", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-fdisc-a");
      await seedProjection("proj-fdisc-a");
      await client.query(INSERT_WORK_ORDER, ["rm-fdisc-a", "GENERAL", null]);
      await client.query(INSERT_WORK_ORDER, ["rm-fdisc-a", "DISCONTINUE", null]);
      await client.query(INSERT_WORK_ORDER, ["rm-fdisc-a", "PRODEV", "proj-fdisc-a"]);
      const rows = await client.query(`SELECT 1 FROM "rm_work_orders" WHERE rm_id = 'rm-fdisc-a'`);
      expect(rows.rowCount).toBe(3);
    });
  });

  test("refuses a second Discontinue Work Order for the same RM and month, and allows one in another month", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-fdisc-b");
      await client.query(INSERT_WORK_ORDER, ["rm-fdisc-b", "DISCONTINUE", null]);
      await expectRefused(INSERT_WORK_ORDER, "23505", ["rm-fdisc-b", "DISCONTINUE", null], "rm_work_orders_discontinue_period_key");
      await client.query(
        `INSERT INTO "rm_work_orders" (rm_id, month, year, quantity, created_by, updated_at, source)
         VALUES ('rm-fdisc-b', 12, 2026, 10, 'actor@test.local', now(), 'DISCONTINUE')`,
      );
    });
  });

  test("refuses a second General Work Order for the same RM and month", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-fdisc-c");
      await client.query(INSERT_WORK_ORDER, ["rm-fdisc-c", "GENERAL", null]);
      await expectRefused(INSERT_WORK_ORDER, "23505", ["rm-fdisc-c", "GENERAL", null], "rm_work_orders_general_period_key");
    });
  });

  test("refuses PRODEV without a Projection, and a Projection on GENERAL or DISCONTINUE", async () => {
    await inRolledBackTransaction(async () => {
      await seedRawMaterial("rm-fdisc-d");
      await seedProjection("proj-fdisc-d");
      const check = "rm_work_orders_source_projection_check";
      await expectRefused(INSERT_WORK_ORDER, "23514", ["rm-fdisc-d", "PRODEV", null], check);
      await expectRefused(INSERT_WORK_ORDER, "23514", ["rm-fdisc-d", "GENERAL", "proj-fdisc-d"], check);
      await expectRefused(INSERT_WORK_ORDER, "23514", ["rm-fdisc-d", "DISCONTINUE", "proj-fdisc-d"], check);
      await client.query(INSERT_WORK_ORDER, ["rm-fdisc-d", "DISCONTINUE", null]);
      await expectRefused(`UPDATE "rm_work_orders" SET source = 'PRODEV' WHERE rm_id = 'rm-fdisc-d'`, "23514", [], check);
    });
  });

  test("scopes each partial unique by source and names the CHECK", async () => {
    const indexes = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'rm_work_orders' AND indexname LIKE 'rm_work_orders_%_period_key'
       ORDER BY indexname`,
    );
    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      // S9 (ADR 0029): the item key adds one partial unique for DISCONTINUE and one for PRODEV item rows.
      "rm_work_orders_discontinue_item_period_key",
      "rm_work_orders_discontinue_period_key",
      // S3b-1 (ADR 0029): the item key adds one partial unique for GENERAL item rows; the legacy three stay.
      "rm_work_orders_general_item_period_key",
      "rm_work_orders_general_period_key",
      "rm_work_orders_prodev_item_period_key",
      "rm_work_orders_prodev_period_key",
    ]);
    const definition = (name: string) => indexes.rows.find((row) => row.indexname === name)?.indexdef ?? "";
    expect(definition("rm_work_orders_general_period_key")).toContain("(rm_id, month, year) WHERE (source = 'GENERAL'");
    expect(definition("rm_work_orders_discontinue_period_key")).toContain("(rm_id, month, year) WHERE (source = 'DISCONTINUE'");
    expect(definition("rm_work_orders_prodev_period_key")).toContain(
      "(rm_id, month, year, prodev_projection_id) WHERE (source = 'PRODEV'",
    );
    const checks = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint
       WHERE conrelid = 'rm_work_orders'::regclass AND contype = 'c' AND conname = 'rm_work_orders_source_projection_check'`,
    );
    expect(checks.rowCount).toBe(1);
  });
});

describe("20261111080000_forecast_discontinue: discontinue_anchors (D2)", () => {
  test("allows one anchor per FG and month, and refuses a second one", async () => {
    await inRolledBackTransaction(async () => {
      await seedFinishGood("fg-fdisc-a");
      await seedRawMaterial("rm-fdisc-anchor-a");
      await seedRawMaterial("rm-fdisc-anchor-b");
      await client.query(INSERT_ANCHOR, ["fg-fdisc-a", 11, "rm-fdisc-anchor-a", 100]);
      await expectRefused(INSERT_ANCHOR, "23505", ["fg-fdisc-a", 11, "rm-fdisc-anchor-b", 50], "discontinue_anchors_fg_id_month_year_key");
      await client.query(INSERT_ANCHOR, ["fg-fdisc-a", 12, "rm-fdisc-anchor-b", 50]);
    });
  });

  test("refuses quantity 0, -1, above 999,999,999, and more than 6 decimals; allows 0.000001 and 999,999,999 (N10)", async () => {
    await inRolledBackTransaction(async () => {
      await seedFinishGood("fg-fdisc-q");
      await seedRawMaterial("rm-fdisc-q");
      const check = "discontinue_anchors_quantity_check";
      for (const quantity of ["0", "-1", "999999999.00000001", "1000000000", "0.0000001", "0.00000001"]) {
        await expectRefused(INSERT_ANCHOR, "23514", ["fg-fdisc-q", 11, "rm-fdisc-q", quantity], check);
      }
      // The column keeps DECIMAL(24,8): the CHECK bounds the value and the scale (6 decimals).
      await client.query(INSERT_ANCHOR, ["fg-fdisc-q", 11, "rm-fdisc-q", "0.000001"]);
      await client.query(INSERT_ANCHOR, ["fg-fdisc-q", 12, "rm-fdisc-q", "999999999"]);
      await expectRefused(
        `UPDATE "discontinue_anchors" SET quantity = $1 WHERE fg_id = 'fg-fdisc-q' AND month = 11`,
        "23514",
        ["0"],
        check,
      );
      const stored = await client.query<{ quantity: string }>(
        `SELECT quantity::text AS quantity FROM "discontinue_anchors" WHERE fg_id = 'fg-fdisc-q' ORDER BY month`,
      );
      expect(stored.rows).toEqual([{ quantity: "0.00000100" }, { quantity: "999999999.00000000" }]);
    });
  });

  test("restricts the delete of an FG or an RM that an anchor references", async () => {
    await inRolledBackTransaction(async () => {
      await seedFinishGood("fg-fdisc-r");
      await seedRawMaterial("rm-fdisc-r");
      await client.query(INSERT_ANCHOR, ["fg-fdisc-r", 11, "rm-fdisc-r", 1]);
      const deletes = [
        { sql: `DELETE FROM "finish_goods" WHERE id = 'fg-fdisc-r'`, constraint: "discontinue_anchors_fg_id_fkey" },
        { sql: `DELETE FROM "raw_materials" WHERE id = 'rm-fdisc-r'`, constraint: "discontinue_anchors_anchor_rm_id_fkey" },
      ];
      for (const { sql, constraint } of deletes) {
        const { rows } = await client.query<{ action: string }>(`
          SELECT confdeltype AS action FROM pg_constraint
          WHERE conrelid = 'public.discontinue_anchors'::regclass AND contype = 'f' AND conname = $1
        `, [constraint]);
        expect(rows).toEqual([{ action: "r" }]);

        await client.query("SAVEPOINT restricted");
        await expect(client.query(sql)).rejects.toMatchObject({
          code: expect.stringMatching(/^(23001|23503)$/), constraint,
        });
        await client.query("ROLLBACK TO SAVEPOINT restricted");
      }
    });
  });
});

describe("20261111080000_forecast_discontinue: discontinue_work_order_batches (D2, S11)", () => {
  test("refuses a second batch with the same scope and key, and allows the key under another scope", async () => {
    await inRolledBackTransaction(async () => {
      const key = crypto.randomUUID();
      const scope = "DISCONTINUE_WORK_ORDER_SAVE:actor-a";
      await client.query(INSERT_BATCH, [scope, key, "a".repeat(64)]);
      await expectRefused(
        INSERT_BATCH,
        "23505",
        [scope, key, "b".repeat(64)],
        "discontinue_work_order_batches_idempotency_scope_idempotenc_key",
      );
      await client.query(INSERT_BATCH, ["DISCONTINUE_WORK_ORDER_SAVE:actor-b", key, "a".repeat(64)]);
    });
  });
});
