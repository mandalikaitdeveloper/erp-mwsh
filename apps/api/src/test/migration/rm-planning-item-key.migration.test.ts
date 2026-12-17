import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { RESTRICT_SQLSTATES } from "../fixtures/restrict-sqlstates.js";

// S3b-1 migration: item key on the eleven RM planning tables (ADR 0029, BR2, AC3).
// The test builds the tables as they were before the migration in a private schema, seeds old rows,
// applies the real migration SQL, and checks that the old rows stay and the new CHECKs and keys refuse bad rows.
const MIGRATION = new URL("../../../prisma/migrations/20261209120000_rm_planning_item_key/migration.sql", import.meta.url);

const schemaName = `test_rm_planning_item_key_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

type Row = Record<string, unknown>;

// One entry per table: the owner CHECK prefix, the columns an insert needs beside the owner key, and the unique
// key name (when the table has one) that refuses a second row for one item and period.
type TableSpec = {
  table: string;
  columns: string;
  values: (month: number) => string;
  uniqueName?: string;
  onDelete: "CASCADE" | "RESTRICT";
};

const TABLES: TableSpec[] = [
  {
    table: "raw_material_forecast_params",
    columns: `"z_value"`,
    values: () => `1.65`,
    uniqueName: "raw_material_forecast_params_item_id_key",
    onDelete: "CASCADE",
  },
  {
    table: "rm_forecast_model_decisions",
    columns: `"year", "month", "chosen_mape"`,
    values: (m) => `2027, ${m}, 5.5`,
    uniqueName: "rm_forecast_model_decisions_item_id_year_month_key",
    onDelete: "RESTRICT",
  },
  {
    table: "rm_forecasts",
    columns: `"month", "year", "base_forecast"`,
    values: (m) => `${m}, 2027, 10`,
    uniqueName: "rm_forecasts_item_id_month_year_key",
    onDelete: "RESTRICT",
  },
  {
    table: "rm_need_overrides",
    columns: `"month", "year", "quantity"`,
    values: (m) => `${m}, 2027, 7`,
    uniqueName: "rm_need_overrides_item_id_month_year_key",
    onDelete: "CASCADE",
  },
  {
    table: "rm_planning_note_revisions",
    columns: `"month", "year", "note_after"`,
    values: (m) => `${m}, 2027, 'rev'`,
    onDelete: "RESTRICT",
  },
  {
    table: "rm_planning_notes",
    columns: `"month", "year", "note"`,
    values: (m) => `${m}, 2027, 'note'`,
    uniqueName: "rm_planning_notes_item_id_month_year_key",
    onDelete: "RESTRICT",
  },
  {
    table: "rm_planning_visibilities",
    columns: `"month", "year", "hidden_by"`,
    values: (m) => `${m}, 2027, 'u'`,
    uniqueName: "rm_planning_visibilities_item_id_month_year_key",
    onDelete: "CASCADE",
  },
  {
    table: "rm_recommendation_corrections",
    columns: `"month", "year", "quantity"`,
    values: (m) => `${m}, 2027, 3`,
    uniqueName: "rm_recommendation_corrections_item_id_month_year_key",
    onDelete: "RESTRICT",
  },
  {
    table: "rm_safety_stocks",
    columns: `"month", "year", "safety_stock_quantity"`,
    values: (m) => `${m}, 2027, 4`,
    uniqueName: "rm_safety_stocks_item_id_month_year_key",
    onDelete: "RESTRICT",
  },
  {
    table: "rm_work_order_changes",
    columns: `"month", "year", "reason"`,
    values: (m) => `${m}, 2027, 'r'`,
    onDelete: "RESTRICT",
  },
  {
    table: "rm_work_orders",
    columns: `"month", "year", "quantity", "source"`,
    values: (m) => `${m}, 2027, 5, 'GENERAL'`,
    onDelete: "RESTRICT",
  },
];

const OLD_ROWS = `SELECT * FROM "%T" ORDER BY 1`;

let before: Record<string, Row[]>;

async function readOld(table: string): Promise<Row[]> {
  // Old columns only: the new item columns are checked on their own.
  return (await client.query(OLD_ROWS.replace("%T", table))).rows.map((row: Row) => {
    const { item_id: _itemId, item_type: _itemType, ...rest } = row;
    return rest;
  });
}

async function expectRefused(sql: string, code: string, constraint: string): Promise<void> {
  let refusedWith: string | undefined;
  let violated: string | undefined;
  try {
    await client.query(sql);
  } catch (error) {
    refusedWith = (error as { code?: string }).code;
    violated = (error as { constraint?: string }).constraint;
  }
  expect(refusedWith).toBe(code);
  expect(violated).toBe(constraint);
}

// An ON DELETE RESTRICT block reports 23001 (PostgreSQL 18) or 23503 (16). The catalog check proves the RESTRICT action (L369).
async function expectRestricted(sql: string, constraint: string): Promise<void> {
  let refusedWith: string | undefined;
  let violated: string | undefined;
  try {
    await client.query(sql);
  } catch (error) {
    refusedWith = (error as { code?: string }).code;
    violated = (error as { constraint?: string }).constraint;
  }
  expect(RESTRICT_SQLSTATES).toContain(refusedWith ?? null);
  expect(violated).toBe(constraint);
  const rule = await client.query<{ confdeltype: string }>(
    `SELECT c.confdeltype FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE n.nspname = $1 AND c.conname = $2 AND c.contype = 'f'`,
    [schemaName, constraint],
  );
  expect(rule.rows.map((row) => row.confdeltype)).toEqual(["r"]);
}

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);

  // Pre-migration shape of the tables the migration touches (columns that matter to the migration and to the checks).
  await client.query(`
    CREATE TYPE "ItemType" AS ENUM ('FG', 'RM');
    CREATE TYPE "RMWorkOrderSource" AS ENUM ('GENERAL', 'DISCONTINUE', 'PRODEV');
    CREATE TABLE "items" (
      "id" TEXT PRIMARY KEY,
      "type" "ItemType" NOT NULL,
      UNIQUE ("id", "type")
    );
    CREATE TABLE "raw_materials" ("id" TEXT PRIMARY KEY);
    CREATE TABLE "prodev_projections" ("id" TEXT PRIMARY KEY);

    CREATE TABLE "raw_material_forecast_params" (
      "rm_id" TEXT PRIMARY KEY REFERENCES "raw_materials"("id") ON DELETE CASCADE,
      "z_value" DECIMAL(5,2) DEFAULT 1.65,
      "safety_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0
    );
    CREATE TABLE "rm_forecast_model_decisions" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE CASCADE,
      "year" SMALLINT NOT NULL,
      "month" SMALLINT NOT NULL,
      "chosen_mape" DECIMAL(14,2),
      UNIQUE ("rm_id", "year", "month")
    );
    CREATE TABLE "rm_forecasts" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE CASCADE,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "base_forecast" DECIMAL(18,2) NOT NULL,
      UNIQUE ("rm_id", "month", "year")
    );
    CREATE TABLE "rm_need_overrides" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE CASCADE,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "quantity" DECIMAL(18,2) NOT NULL,
      UNIQUE ("rm_id", "month", "year")
    );
    CREATE TABLE "rm_planning_note_revisions" (
      "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE RESTRICT,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "note_after" VARCHAR(2000),
      "changed_at" TIMESTAMP NOT NULL DEFAULT now(),
      "seq" SERIAL
    );
    CREATE TABLE "rm_planning_notes" (
      "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE RESTRICT,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "note" VARCHAR(2000) NOT NULL,
      UNIQUE ("rm_id", "month", "year")
    );
    CREATE TABLE "rm_planning_visibilities" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE CASCADE,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "hidden_by" VARCHAR(100) NOT NULL,
      UNIQUE ("rm_id", "month", "year")
    );
    CREATE TABLE "rm_recommendation_corrections" (
      "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE RESTRICT,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "quantity" DECIMAL(18,2),
      UNIQUE ("rm_id", "month", "year")
    );
    CREATE TABLE "rm_safety_stocks" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE CASCADE,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "safety_stock_quantity" DECIMAL(18,2) NOT NULL,
      UNIQUE ("rm_id", "month", "year")
    );
    CREATE TABLE "rm_work_order_changes" (
      "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE RESTRICT,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "reason" VARCHAR(500),
      "created_at" TIMESTAMP NOT NULL DEFAULT now()
    );
    CREATE TABLE "rm_work_orders" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE RESTRICT,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "quantity" DECIMAL(18,2) NOT NULL,
      "source" "RMWorkOrderSource" NOT NULL DEFAULT 'GENERAL',
      "prodev_projection_id" VARCHAR(36) REFERENCES "prodev_projections"("id") ON DELETE RESTRICT,
      CONSTRAINT "rm_work_orders_source_projection_check" CHECK (("source" = 'PRODEV') = ("prodev_projection_id" IS NOT NULL))
    );
    CREATE UNIQUE INDEX "rm_work_orders_general_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE source = 'GENERAL';
    CREATE UNIQUE INDEX "rm_work_orders_discontinue_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE source = 'DISCONTINUE';
    CREATE UNIQUE INDEX "rm_work_orders_prodev_period_key" ON "rm_work_orders"("rm_id", "month", "year", "prodev_projection_id") WHERE source = 'PRODEV';
  `);

  // AC3 seed: 3 Work Orders, 2 notes, 4 visibility rows, 1 correction, plus rows in the other tables. All hold rm_id.
  await client.query(`
    INSERT INTO "raw_materials" ("id") VALUES ('rm-a'), ('rm-b'), ('rm-c');
    INSERT INTO "prodev_projections" ("id") VALUES ('proj-1');
    INSERT INTO "rm_work_orders" ("rm_id", "month", "year", "quantity", "source", "prodev_projection_id") VALUES
      ('rm-a', 1, 2026, 100.50, 'GENERAL', NULL),
      ('rm-a', 1, 2026, 20.25, 'DISCONTINUE', NULL),
      ('rm-b', 1, 2026, 30.00, 'PRODEV', 'proj-1');
    INSERT INTO "rm_planning_notes" ("rm_id", "month", "year", "note") VALUES ('rm-a', 1, 2026, 'one'), ('rm-b', 1, 2026, 'two');
    INSERT INTO "rm_planning_visibilities" ("rm_id", "month", "year", "hidden_by") VALUES
      ('rm-a', 1, 2026, 'u1'), ('rm-a', 2, 2026, 'u1'), ('rm-b', 1, 2026, 'u2'), ('rm-c', 3, 2026, 'u3');
    INSERT INTO "rm_recommendation_corrections" ("rm_id", "month", "year", "quantity") VALUES ('rm-a', 1, 2026, 12.34);
    INSERT INTO "raw_material_forecast_params" ("rm_id", "z_value", "safety_percentage") VALUES ('rm-a', 1.65, 10), ('rm-b', 2.33, 0);
    INSERT INTO "rm_forecasts" ("rm_id", "month", "year", "base_forecast") VALUES ('rm-a', 1, 2026, 55.55), ('rm-b', 1, 2026, 66.66);
    INSERT INTO "rm_safety_stocks" ("rm_id", "month", "year", "safety_stock_quantity") VALUES ('rm-a', 1, 2026, 9.90);
    INSERT INTO "rm_forecast_model_decisions" ("rm_id", "year", "month", "chosen_mape") VALUES ('rm-a', 2026, 1, 4.25);
    INSERT INTO "rm_need_overrides" ("rm_id", "month", "year", "quantity") VALUES ('rm-a', 1, 2026, 8.80);
    INSERT INTO "rm_planning_note_revisions" ("rm_id", "month", "year", "note_after") VALUES ('rm-a', 1, 2026, 'one');
    INSERT INTO "rm_work_order_changes" ("rm_id", "month", "year", "reason") VALUES ('rm-a', 1, 2026, 'edit');
  `);
  before = {};
  for (const spec of TABLES) before[spec.table] = await readOld(spec.table);

  // Apply once. ADD CONSTRAINT is not idempotent.
  await client.query(await Bun.file(MIGRATION).text());

  await client.query(
    `INSERT INTO "items" ("id", "type") VALUES ('item-rm-1', 'RM'), ('item-rm-2', 'RM'), ('item-fg-1', 'FG')`,
  );
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: RM planning item key keeps old rows (AC3, BR2)", () => {
  it("keeps the AC3 counts: 3 Work Orders, 2 notes, 4 visibility rows, 1 correction", async () => {
    const count = async (table: string) =>
      Number((await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM "${table}"`)).rows[0]!.n);
    expect(await count("rm_work_orders")).toBe(3);
    expect(await count("rm_planning_notes")).toBe(2);
    expect(await count("rm_planning_visibilities")).toBe(4);
    expect(await count("rm_recommendation_corrections")).toBe(1);
  });

  for (const spec of TABLES) {
    it(`${spec.table}: keeps every old row and value, with item_id and item_type empty`, async () => {
      const after = await readOld(spec.table);
      expect(after.length).toBeGreaterThan(0);
      // The parameter table gets a new surrogate id column; compare the old columns only.
      const strip = (rows: Row[]) =>
        spec.table === "raw_material_forecast_params" ? rows.map(({ id: _id, ...rest }) => rest) : rows;
      expect(strip(after)).toEqual(strip(before[spec.table]!));

      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM "${spec.table}" WHERE item_id IS NOT NULL OR item_type IS NOT NULL`,
      );
      expect(rows[0]!.n).toBe("0");
    });
  }

  it("gives each old parameter row a distinct surrogate id", async () => {
    const { rows } = await client.query<{ id: number }>(`SELECT id FROM "raw_material_forecast_params" ORDER BY id`);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => Number.isInteger(r.id))).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
  });

  it("registers the 22 owner and pair CHECKs and the Work Order source CHECK", async () => {
    const names = (
      await client.query<{ conname: string }>(
        `SELECT c.conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = $1 AND c.contype = 'c'`,
        [schemaName],
      )
    ).rows.map((r) => r.conname);

    for (const spec of TABLES) {
      expect(names).toContain(`${spec.table}_owner_check`);
      expect(names).toContain(`${spec.table}_item_pair_check`);
    }
    expect(names).toContain("rm_work_orders_item_source_check");
  });

  it("still accepts a new old-style row with rm_id and no item key", async () => {
    for (const spec of TABLES) {
      await client.query(`INSERT INTO "${spec.table}" ("rm_id", ${spec.columns}) VALUES ('rm-c', ${spec.values(9)})`);
    }
  });
});

describe("Migration: RM planning item key accepts item rows", () => {
  it("accepts a valid RM item row in each table", async () => {
    for (const spec of TABLES) {
      await client.query(
        `INSERT INTO "${spec.table}" ("item_id", "item_type", ${spec.columns}) VALUES ('item-rm-1', 'RM', ${spec.values(3)})`,
      );
    }
  });

  it("accepts a valid FG item row in rm_forecasts (the key pins the item type, not RM only)", async () => {
    await client.query(
      `INSERT INTO "rm_forecasts" ("item_id", "item_type", "month", "year", "base_forecast") VALUES ('item-fg-1', 'FG', 3, 2027, 1)`,
    );
  });
});

describe("Migration: RM planning item key refusals (BR2)", () => {
  for (const spec of TABLES) {
    it(`${spec.table}: refuses a row with both rm_id and item_id`, async () => {
      await expectRefused(
        `INSERT INTO "${spec.table}" ("rm_id", "item_id", "item_type", ${spec.columns}) VALUES ('rm-b', 'item-rm-2', 'RM', ${spec.values(4)})`,
        "23514",
        `${spec.table}_owner_check`,
      );
    });

    it(`${spec.table}: refuses a row with neither rm_id nor item_id`, async () => {
      await expectRefused(
        `INSERT INTO "${spec.table}" (${spec.columns}) VALUES (${spec.values(4)})`,
        "23514",
        `${spec.table}_owner_check`,
      );
    });

    it(`${spec.table}: refuses item_id without item_type and item_type without item_id`, async () => {
      await expectRefused(
        `INSERT INTO "${spec.table}" ("item_id", ${spec.columns}) VALUES ('item-rm-2', ${spec.values(4)})`,
        "23514",
        `${spec.table}_item_pair_check`,
      );
      await expectRefused(
        `INSERT INTO "${spec.table}" ("rm_id", "item_type", ${spec.columns}) VALUES ('rm-b', 'RM', ${spec.values(4)})`,
        "23514",
        `${spec.table}_item_pair_check`,
      );
    });

    it(`${spec.table}: refuses an item_type that differs from items.type`, async () => {
      await expectRefused(
        `INSERT INTO "${spec.table}" ("item_id", "item_type", ${spec.columns}) VALUES ('item-rm-2', 'FG', ${spec.values(4)})`,
        "23503",
        `${spec.table}_item_id_item_type_fkey`,
      );
    });

    it(`${spec.table}: refuses an unknown item_id`, async () => {
      await expectRefused(
        `INSERT INTO "${spec.table}" ("item_id", "item_type", ${spec.columns}) VALUES ('item-missing', 'RM', ${spec.values(4)})`,
        "23503",
        `${spec.table}_item_id_item_type_fkey`,
      );
    });

    if (spec.uniqueName) {
      it(`${spec.table}: refuses a second row for one item and period`, async () => {
        await expectRefused(
          `INSERT INTO "${spec.table}" ("item_id", "item_type", ${spec.columns}) VALUES ('item-rm-1', 'RM', ${spec.values(3)})`,
          "23505",
          spec.uniqueName!,
        );
      });
    }
  }

  it("rm_work_orders: refuses a second GENERAL row for one item and period", async () => {
    await expectRefused(
      `INSERT INTO "rm_work_orders" ("item_id", "item_type", "month", "year", "quantity", "source") VALUES ('item-rm-1', 'RM', 3, 2027, 9, 'GENERAL')`,
      "23505",
      "rm_work_orders_general_item_period_key",
    );
  });

  it("rm_work_orders: refuses a PRODEV row with item_id", async () => {
    await expectRefused(
      `INSERT INTO "rm_work_orders" ("item_id", "item_type", "month", "year", "quantity", "source", "prodev_projection_id")
       VALUES ('item-rm-2', 'RM', 5, 2027, 9, 'PRODEV', 'proj-1')`,
      "23514",
      "rm_work_orders_item_source_check",
    );
  });

  it("rm_work_orders: refuses a DISCONTINUE row with item_id", async () => {
    await expectRefused(
      `INSERT INTO "rm_work_orders" ("item_id", "item_type", "month", "year", "quantity", "source") VALUES ('item-rm-2', 'RM', 5, 2027, 9, 'DISCONTINUE')`,
      "23514",
      "rm_work_orders_item_source_check",
    );
  });
});

describe("Migration: RM planning item key delete rules (L514)", () => {
  for (const spec of TABLES) {
    if (spec.onDelete === "RESTRICT") {
      it(`${spec.table}: refuses a permanent delete of an item that owns a row`, async () => {
        const id = `item-del-${TABLES.indexOf(spec)}`;
        await client.query(`INSERT INTO "items" ("id", "type") VALUES ('${id}', 'RM')`);
        await client.query(
          `INSERT INTO "${spec.table}" ("item_id", "item_type", ${spec.columns}) VALUES ('${id}', 'RM', ${spec.values(6)})`,
        );
        await expectRestricted(`DELETE FROM "items" WHERE "id" = '${id}'`, `${spec.table}_item_id_item_type_fkey`);
      });
    } else {
      it(`${spec.table}: deletes its configuration row together with the item`, async () => {
        const id = `item-del-${TABLES.indexOf(spec)}`;
        await client.query(`INSERT INTO "items" ("id", "type") VALUES ('${id}', 'RM')`);
        await client.query(
          `INSERT INTO "${spec.table}" ("item_id", "item_type", ${spec.columns}) VALUES ('${id}', 'RM', ${spec.values(6)})`,
        );
        await client.query(`DELETE FROM "items" WHERE "id" = '${id}'`);
        const { rows } = await client.query(`SELECT 1 FROM "${spec.table}" WHERE "item_id" = '${id}'`);
        expect(rows).toHaveLength(0);
      });
    }
  }
});
