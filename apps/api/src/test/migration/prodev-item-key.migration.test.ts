import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// S9 migration: item key on the Prodev tables and on discontinue_anchors (ADR 0029, S9a D01, S9b data.md).
// The test builds the tables as they were before the migration in a private schema, seeds an old Projection
// (members, copies, forecasts, corrections, a PRODEV Work Order) and an old anchor with a DISCONTINUE Work Order,
// applies the real migration SQL, and checks that the old rows stay and the new CHECKs, keys, and uniques work.
const MIGRATION = new URL("../../../prisma/migrations/20261216150000_prodev_item_key/migration.sql", import.meta.url);

const schemaName = `test_prodev_item_key_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

type Row = Record<string, unknown>;

// Old columns only: the item columns the migration adds are checked on their own.
const OLD_QUERIES: Record<string, string> = {
  prodev_projection_members: `SELECT fg_id, projection_id, reference_fg_id, fg_created FROM "prodev_projection_members" ORDER BY fg_id`,
  prodev_sales_copies: `SELECT id, projection_id, fg_id, year, month, qty FROM "prodev_sales_copies" ORDER BY id`,
  prodev_forecasts: `SELECT id, projection_id, fg_id, year, month, model_used, base_forecast, final_forecast, safety_quantity FROM "prodev_forecasts" ORDER BY id`,
  prodev_recommendation_corrections: `SELECT id, projection_id, rm_id, quantity, reason FROM "prodev_recommendation_corrections" ORDER BY id`,
  discontinue_anchors: `SELECT id, fg_id, month, year, anchor_rm_id, quantity FROM "discontinue_anchors" ORDER BY id`,
  rm_work_orders: `SELECT id, rm_id, month, year, quantity, source, prodev_projection_id FROM "rm_work_orders" ORDER BY id`,
};

const EXPECTED_COUNTS: Record<string, number> = {
  prodev_projection_members: 2,
  prodev_sales_copies: 3,
  prodev_forecasts: 2,
  prodev_recommendation_corrections: 2,
  discontinue_anchors: 1,
  rm_work_orders: 3,
};

const NEW_COLUMNS: Record<string, string[]> = {
  prodev_projection_members: ["item_id", "item_type", "reference_item_id", "reference_item_type"],
  prodev_sales_copies: ["item_id"],
  prodev_forecasts: ["item_id"],
  prodev_recommendation_corrections: ["item_id", "item_type"],
  discontinue_anchors: ["item_id", "item_type", "anchor_item_id", "anchor_item_type"],
};

let before: Record<string, Row[]> = {};

async function readOld(table: string): Promise<Row[]> {
  return (await client.query(OLD_QUERIES[table]!)).rows;
}

async function count(table: string): Promise<number> {
  return Number((await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM "${table}"`)).rows[0]!.n);
}

// A failed statement aborts the transaction; a savepoint keeps the later statements usable.
async function expectRefused(sql: string, code: "23505" | "23514" | "23503", constraint: string): Promise<void> {
  await client.query("SAVEPOINT refused");
  let refusedWith: string | undefined;
  let violated: string | undefined;
  try {
    await client.query(sql);
  } catch (error) {
    refusedWith = (error as { code?: string }).code;
    violated = (error as { constraint?: string }).constraint;
  }
  await client.query("ROLLBACK TO SAVEPOINT refused");
  expect(refusedWith).toBe(code);
  expect(violated).toBe(constraint);
}

async function inRolledBackTransaction(run: () => Promise<void>): Promise<void> {
  await client.query("BEGIN");
  try {
    await run();
  } finally {
    await client.query("ROLLBACK");
  }
}

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);

  // Pre-migration shape (columns that matter to the migration and to the checks).
  await client.query(`
    CREATE TYPE "ItemType" AS ENUM ('FG', 'RM');
    CREATE TYPE "RMWorkOrderSource" AS ENUM ('GENERAL', 'DISCONTINUE', 'PRODEV');
    CREATE TABLE "items" (
      "id" VARCHAR(36) PRIMARY KEY,
      "type" "ItemType" NOT NULL,
      UNIQUE ("id", "type")
    );
    CREATE TABLE "finish_goods" ("id" VARCHAR(36) PRIMARY KEY);
    CREATE TABLE "raw_materials" ("id" VARCHAR(36) PRIMARY KEY);
    CREATE TABLE "prodev_projections" ("id" VARCHAR(36) PRIMARY KEY);

    CREATE TABLE "prodev_projection_members" (
      "fg_id" VARCHAR(36) NOT NULL PRIMARY KEY REFERENCES "finish_goods"("id") ON DELETE RESTRICT,
      "projection_id" VARCHAR(36) NOT NULL REFERENCES "prodev_projections"("id") ON DELETE CASCADE,
      "reference_fg_id" VARCHAR(36) NOT NULL REFERENCES "finish_goods"("id") ON DELETE RESTRICT,
      "fg_created" BOOLEAN NOT NULL DEFAULT false
    );
    CREATE TABLE "prodev_sales_copies" (
      "id" SERIAL PRIMARY KEY,
      "projection_id" VARCHAR(36) NOT NULL REFERENCES "prodev_projections"("id") ON DELETE CASCADE,
      "fg_id" VARCHAR(36) NOT NULL,
      "year" SMALLINT NOT NULL,
      "month" SMALLINT NOT NULL,
      "qty" INTEGER NOT NULL,
      CONSTRAINT "prodev_sales_copies_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "prodev_projection_members"("fg_id") ON DELETE CASCADE ON UPDATE CASCADE,
      UNIQUE ("fg_id", "year", "month")
    );
    CREATE TABLE "prodev_forecasts" (
      "id" SERIAL PRIMARY KEY,
      "projection_id" VARCHAR(36) NOT NULL REFERENCES "prodev_projections"("id") ON DELETE CASCADE,
      "fg_id" VARCHAR(36) NOT NULL,
      "year" SMALLINT NOT NULL,
      "month" SMALLINT NOT NULL,
      "model_used" VARCHAR(40) NOT NULL,
      "base_forecast" DECIMAL(18,2) NOT NULL,
      "final_forecast" DECIMAL(18,2) NOT NULL,
      "safety_quantity" DECIMAL(18,2) NOT NULL DEFAULT 0,
      CONSTRAINT "prodev_forecasts_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "prodev_projection_members"("fg_id") ON DELETE CASCADE ON UPDATE CASCADE,
      UNIQUE ("fg_id", "year", "month")
    );
    CREATE TABLE "prodev_recommendation_corrections" (
      "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      "projection_id" VARCHAR(36) NOT NULL REFERENCES "prodev_projections"("id") ON DELETE CASCADE,
      "rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE CASCADE,
      "quantity" DECIMAL(18,2),
      "reason" VARCHAR(500),
      CONSTRAINT "prodev_recommendation_corrections_quantity_nonnegative" CHECK ("quantity" IS NULL OR "quantity" >= 0),
      UNIQUE ("projection_id", "rm_id")
    );
    CREATE TABLE "discontinue_anchors" (
      "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      "fg_id" VARCHAR(36) NOT NULL REFERENCES "finish_goods"("id") ON DELETE RESTRICT,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "anchor_rm_id" VARCHAR(36) NOT NULL REFERENCES "raw_materials"("id") ON DELETE RESTRICT,
      "quantity" DECIMAL(24,8) NOT NULL,
      CONSTRAINT "discontinue_anchors_quantity_check" CHECK ("quantity" >= 0),
      UNIQUE ("fg_id", "month", "year")
    );
    CREATE TABLE "rm_work_orders" (
      "id" SERIAL PRIMARY KEY,
      "rm_id" VARCHAR(36) REFERENCES "raw_materials"("id") ON DELETE RESTRICT,
      "item_id" VARCHAR(36),
      "item_type" "ItemType",
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "quantity" DECIMAL(18,2) NOT NULL,
      "source" "RMWorkOrderSource" NOT NULL DEFAULT 'GENERAL',
      "prodev_projection_id" VARCHAR(36) REFERENCES "prodev_projections"("id") ON DELETE RESTRICT,
      CONSTRAINT "rm_work_orders_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT,
      CONSTRAINT "rm_work_orders_source_projection_check" CHECK (("source" = 'PRODEV') = ("prodev_projection_id" IS NOT NULL)),
      CONSTRAINT "rm_work_orders_owner_check" CHECK (num_nonnulls("rm_id", "item_id") = 1),
      CONSTRAINT "rm_work_orders_item_pair_check" CHECK (("item_id" IS NULL) = ("item_type" IS NULL)),
      CONSTRAINT "rm_work_orders_item_source_check" CHECK ("item_id" IS NULL OR "source" = 'GENERAL'),
      CONSTRAINT "rm_work_orders_prodev_quantity_positive" CHECK ("source" <> 'PRODEV' OR "quantity" > 0)
    );
    CREATE UNIQUE INDEX "rm_work_orders_general_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE source = 'GENERAL';
    CREATE UNIQUE INDEX "rm_work_orders_discontinue_period_key" ON "rm_work_orders"("rm_id", "month", "year") WHERE source = 'DISCONTINUE';
    CREATE UNIQUE INDEX "rm_work_orders_prodev_period_key" ON "rm_work_orders"("rm_id", "month", "year", "prodev_projection_id") WHERE source = 'PRODEV';
  `);

  // Old data: one Projection with two members, three sales copies, two forecasts, two corrections, a PRODEV Work
  // Order; one anchor with a DISCONTINUE Work Order. Every row holds an old key (fg_id or rm_id).
  await client.query(`
    INSERT INTO "items" ("id", "type") VALUES ('item-fg-1', 'FG'), ('item-fg-2', 'FG'), ('item-fg-3', 'FG'), ('item-rm-1', 'RM');
    INSERT INTO "finish_goods" ("id") VALUES ('fg-1'), ('fg-2'), ('fg-ref');
    INSERT INTO "raw_materials" ("id") VALUES ('rm-1'), ('rm-2');
    INSERT INTO "prodev_projections" ("id") VALUES ('proj-1'), ('proj-2');
    INSERT INTO "prodev_projection_members" ("fg_id", "projection_id", "reference_fg_id", "fg_created") VALUES
      ('fg-1', 'proj-1', 'fg-ref', true), ('fg-2', 'proj-1', 'fg-ref', false);
    INSERT INTO "prodev_sales_copies" ("projection_id", "fg_id", "year", "month", "qty") VALUES
      ('proj-1', 'fg-1', 2026, 10, 100), ('proj-1', 'fg-1', 2026, 11, 80), ('proj-1', 'fg-2', 2026, 10, 60);
    INSERT INTO "prodev_forecasts" ("projection_id", "fg_id", "year", "month", "model_used", "base_forecast", "final_forecast", "safety_quantity") VALUES
      ('proj-1', 'fg-1', 2027, 1, 'LINEAR', 120.50, 130.25, 5.00), ('proj-1', 'fg-2', 2027, 1, 'LINEAR', 40.00, 40.00, 0);
    INSERT INTO "prodev_recommendation_corrections" ("projection_id", "rm_id", "quantity", "reason") VALUES
      ('proj-1', 'rm-1', 12.50, 'manual'), ('proj-1', 'rm-2', NULL, NULL);
    INSERT INTO "discontinue_anchors" ("fg_id", "month", "year", "anchor_rm_id", "quantity") VALUES ('fg-1', 12, 2026, 'rm-1', 33.33333333);
    INSERT INTO "rm_work_orders" ("rm_id", "month", "year", "quantity", "source", "prodev_projection_id") VALUES
      ('rm-1', 1, 2027, 100.50, 'PRODEV', 'proj-1'),
      ('rm-2', 1, 2027, 20.25, 'DISCONTINUE', NULL),
      ('rm-1', 1, 2027, 7.00, 'GENERAL', NULL);
  `);
  for (const table of Object.keys(OLD_QUERIES)) before[table] = await readOld(table);

  // Apply once. ADD CONSTRAINT is not idempotent.
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: Prodev item key keeps old rows (D01)", () => {
  for (const [table, expected] of Object.entries(EXPECTED_COUNTS)) {
    it(`${table}: keeps ${expected} rows with equal values`, async () => {
      expect(await count(table)).toBe(expected);
      expect(await readOld(table)).toEqual(before[table]!);
    });
  }

  for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
    it(`${table}: old rows hold no item key`, async () => {
      const where = columns.map((column) => `"${column}" IS NOT NULL`).join(" OR ");
      const { rows } = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM "${table}" WHERE ${where}`);
      expect(rows[0]!.n).toBe("0");
    });
  }

  it("moves the member primary key to a distinct surrogate id and keeps fg_id unique", async () => {
    const pk = await client.query<{ attname: string }>(
      `SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
       WHERE i.indrelid = 'prodev_projection_members'::regclass AND i.indisprimary`,
    );
    expect(pk.rows.map((row) => row.attname)).toEqual(["id"]);
    const ids = await client.query<{ id: number }>(`SELECT id FROM "prodev_projection_members" ORDER BY id`);
    expect(new Set(ids.rows.map((row) => row.id)).size).toBe(2);
    const unique = await client.query(
      `SELECT 1 FROM pg_indexes WHERE schemaname = $1 AND indexname = 'prodev_projection_members_fg_id_key'`,
      [schemaName],
    );
    expect(unique.rowCount).toBe(1);
  });

  it("keeps the copy and forecast FKs on fg_id with cascade", async () => {
    await inRolledBackTransaction(async () => {
      await client.query(`DELETE FROM "prodev_projection_members" WHERE fg_id = 'fg-1'`);
      expect(await count("prodev_sales_copies")).toBe(1);
      expect(await count("prodev_forecasts")).toBe(1);
    });
  });

  it("drops the item source CHECK of the Work Order table", async () => {
    const checks = await client.query(
      `SELECT 1 FROM pg_constraint WHERE conrelid = 'rm_work_orders'::regclass AND conname = 'rm_work_orders_item_source_check'`,
    );
    expect(checks.rowCount).toBe(0);
  });
});

describe("Migration: Prodev item key CHECKs refuse a broken row (D13)", () => {
  const MEMBER = (columns: string, values: string) =>
    `INSERT INTO "prodev_projection_members" ("projection_id", ${columns}) VALUES ('proj-2', ${values})`;

  it("members: owner CHECK needs exactly one of fg_id and item_id", async () => {
    await inRolledBackTransaction(async () => {
      const check = "prodev_projection_members_owner_check";
      await expectRefused(MEMBER(`"fg_id", "reference_fg_id"`, `NULL, NULL`), "23514", check);
      await expectRefused(
        MEMBER(
          `"fg_id", "reference_fg_id", "item_id", "item_type", "reference_item_id", "reference_item_type"`,
          `'fg-ref', 'fg-ref', 'item-fg-3', 'FG', 'item-fg-1', 'FG'`,
        ),
        "23514",
        check,
      );
    });
  });

  it("members: pair CHECK refuses item_id without item_type", async () => {
    await inRolledBackTransaction(async () => {
      await expectRefused(
        MEMBER(
          `"item_id", "reference_item_id", "reference_item_type"`,
          `'item-fg-3', 'item-fg-1', 'FG'`,
        ),
        "23514",
        "prodev_projection_members_item_pair_check",
      );
    });
  });

  it("members: reference pair CHECK refuses reference_item_id without its type", async () => {
    await inRolledBackTransaction(async () => {
      await expectRefused(
        MEMBER(`"item_id", "item_type", "reference_item_id"`, `'item-fg-3', 'FG', 'item-fg-1'`),
        "23514",
        "prodev_projection_members_reference_item_pair_check",
      );
    });
  });

  it("members: reference owner CHECK refuses an item member with an old reference", async () => {
    await inRolledBackTransaction(async () => {
      await expectRefused(
        MEMBER(`"item_id", "item_type", "reference_fg_id"`, `'item-fg-3', 'FG', 'fg-ref'`),
        "23514",
        "prodev_projection_members_reference_owner_check",
      );
    });
  });

  it("members: type CHECK refuses an RM type on the member and on the reference", async () => {
    await inRolledBackTransaction(async () => {
      await expectRefused(
        MEMBER(
          `"item_id", "item_type", "reference_item_id", "reference_item_type"`,
          `'item-rm-1', 'RM', 'item-fg-1', 'FG'`,
        ),
        "23514",
        "prodev_projection_members_item_type_check",
      );
      await expectRefused(
        MEMBER(
          `"item_id", "item_type", "reference_item_id", "reference_item_type"`,
          `'item-fg-3', 'FG', 'item-rm-1', 'RM'`,
        ),
        "23514",
        "prodev_projection_members_reference_item_type_check",
      );
    });
  });

  it("copies and forecasts: owner CHECK refuses a row with no key", async () => {
    await inRolledBackTransaction(async () => {
      await expectRefused(
        `INSERT INTO "prodev_sales_copies" ("projection_id", "year", "month", "qty") VALUES ('proj-1', 2026, 9, 1)`,
        "23514",
        "prodev_sales_copies_owner_check",
      );
      await expectRefused(
        `INSERT INTO "prodev_forecasts" ("projection_id", "year", "month", "model_used", "base_forecast", "final_forecast")
         VALUES ('proj-1', 2027, 2, 'LINEAR', 1, 1)`,
        "23514",
        "prodev_forecasts_owner_check",
      );
    });
  });

  it("corrections: owner and pair CHECKs", async () => {
    await inRolledBackTransaction(async () => {
      const insert = (columns: string, values: string) =>
        `INSERT INTO "prodev_recommendation_corrections" ("projection_id", ${columns}) VALUES ('proj-2', ${values})`;
      await expectRefused(insert(`"quantity"`, `1`), "23514", "prodev_recommendation_corrections_owner_check");
      await expectRefused(
        insert(`"rm_id", "item_id", "item_type"`, `'rm-1', 'item-rm-1', 'RM'`),
        "23514",
        "prodev_recommendation_corrections_owner_check",
      );
      await expectRefused(
        insert(`"item_id"`, `'item-rm-1'`),
        "23514",
        "prodev_recommendation_corrections_item_pair_check",
      );
    });
  });

  it("anchors: owner, anchor owner, pair, and type CHECKs", async () => {
    await inRolledBackTransaction(async () => {
      const insert = (columns: string, values: string) =>
        `INSERT INTO "discontinue_anchors" (${columns}, "month", "year", "quantity") VALUES (${values}, 6, 2027, 1)`;
      await expectRefused(
        `INSERT INTO "discontinue_anchors" ("month", "year", "quantity") VALUES (6, 2027, 1)`,
        "23514",
        "discontinue_anchors_owner_check",
      );
      await expectRefused(
        insert(`"item_id", "item_type"`, `'item-fg-3', 'FG'`),
        "23514",
        "discontinue_anchors_anchor_owner_check",
      );
      await expectRefused(
        insert(`"item_id", "anchor_item_id", "anchor_item_type"`, `'item-fg-3', 'item-rm-1', 'RM'`),
        "23514",
        "discontinue_anchors_item_pair_check",
      );
      await expectRefused(
        insert(`"item_id", "item_type", "anchor_item_id"`, `'item-fg-3', 'FG', 'item-rm-1'`),
        "23514",
        "discontinue_anchors_anchor_item_pair_check",
      );
      await expectRefused(
        insert(`"item_id", "item_type", "anchor_item_id", "anchor_item_type"`, `'item-rm-1', 'RM', 'item-rm-1', 'RM'`),
        "23514",
        "discontinue_anchors_item_type_check",
      );
    });
  });
});

describe("Migration: Prodev item key FKs and uniques (D01)", () => {
  const ITEM_MEMBER = (item: string, type: string) =>
    `INSERT INTO "prodev_projection_members" ("projection_id", "item_id", "item_type", "reference_item_id", "reference_item_type")
     VALUES ('proj-2', '${item}', '${type}', 'item-fg-1', 'FG')`;

  it("a composite FK refuses an RM item as a member, an anchor item, and a correction item", async () => {
    await inRolledBackTransaction(async () => {
      await expectRefused(
        ITEM_MEMBER("item-rm-1", "FG"),
        "23503",
        "prodev_projection_members_item_id_item_type_fkey",
      );
      await expectRefused(
        `INSERT INTO "discontinue_anchors" ("item_id", "item_type", "anchor_item_id", "anchor_item_type", "month", "year", "quantity")
         VALUES ('item-rm-1', 'FG', 'item-rm-1', 'RM', 6, 2027, 1)`,
        "23503",
        "discontinue_anchors_item_id_item_type_fkey",
      );
      await expectRefused(
        `INSERT INTO "prodev_recommendation_corrections" ("projection_id", "item_id", "item_type") VALUES ('proj-2', 'item-fg-3', 'RM')`,
        "23503",
        "prodev_recommendation_corrections_item_id_item_type_fkey",
      );
    });
  });

  it("accepts an FG item member and refuses a second row for the same item", async () => {
    await inRolledBackTransaction(async () => {
      await client.query(ITEM_MEMBER("item-fg-3", "FG"));
      await expectRefused(ITEM_MEMBER("item-fg-3", "FG"), "23505", "prodev_projection_members_item_id_key");
    });
  });

  it("an item member takes item copies and forecasts, one per month", async () => {
    await inRolledBackTransaction(async () => {
      await client.query(ITEM_MEMBER("item-fg-3", "FG"));
      const copy = `INSERT INTO "prodev_sales_copies" ("projection_id", "item_id", "year", "month", "qty") VALUES ('proj-2', 'item-fg-3', 2026, 10, 5)`;
      await client.query(copy);
      await expectRefused(copy, "23505", "prodev_sales_copies_item_id_year_month_key");
      const forecast = `INSERT INTO "prodev_forecasts" ("projection_id", "item_id", "year", "month", "model_used", "base_forecast", "final_forecast")
        VALUES ('proj-2', 'item-fg-3', 2027, 1, 'LINEAR', 1, 1)`;
      await client.query(forecast);
      await expectRefused(forecast, "23505", "prodev_forecasts_item_id_year_month_key");
    });
  });

  it("the PRODEV item partial unique refuses a second row; another Projection is allowed", async () => {
    await inRolledBackTransaction(async () => {
      const insert = (projection: string) =>
        `INSERT INTO "rm_work_orders" ("item_id", "item_type", "month", "year", "quantity", "source", "prodev_projection_id")
         VALUES ('item-fg-1', 'FG', 3, 2027, 10, 'PRODEV', '${projection}')`;
      await client.query(insert("proj-1"));
      await expectRefused(insert("proj-1"), "23505", "rm_work_orders_prodev_item_period_key");
      await client.query(insert("proj-2"));
    });
  });

  it("the DISCONTINUE item partial unique refuses a second row", async () => {
    await inRolledBackTransaction(async () => {
      const insert = `INSERT INTO "rm_work_orders" ("item_id", "item_type", "month", "year", "quantity", "source")
        VALUES ('item-fg-1', 'FG', 3, 2027, 10, 'DISCONTINUE')`;
      await client.query(insert);
      await expectRefused(insert, "23505", "rm_work_orders_discontinue_item_period_key");
    });
  });

  it("an item Work Order with source PRODEV or DISCONTINUE inserts; a General one for the same month too", async () => {
    await inRolledBackTransaction(async () => {
      await client.query(
        `INSERT INTO "rm_work_orders" ("item_id", "item_type", "month", "year", "quantity", "source", "prodev_projection_id") VALUES
           ('item-fg-2', 'FG', 4, 2027, 10, 'PRODEV', 'proj-1'),
           ('item-fg-2', 'FG', 4, 2027, 10, 'DISCONTINUE', NULL),
           ('item-fg-2', 'FG', 4, 2027, 10, 'GENERAL', NULL)`,
      );
      expect(await count("rm_work_orders")).toBe(EXPECTED_COUNTS.rm_work_orders! + 3);
    });
  });
});
