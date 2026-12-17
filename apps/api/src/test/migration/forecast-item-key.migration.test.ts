import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { RESTRICT_SQLSTATES } from "../fixtures/restrict-sqlstates.js";

// S8 migration: item key on forecasts, finish_good_forecast_params, and fg_safety_stocks (ADR 0029).
// The test builds the tables as they were before the migration in a private schema, seeds old rows,
// applies the real migration SQL, and checks that the old rows stay and the new CHECKs and keys refuse bad rows.
const MIGRATION = new URL("../../../prisma/migrations/20261208120000_forecast_item_key/migration.sql", import.meta.url);

const schemaName = `test_forecast_item_key_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

type Row = Record<string, unknown>;

const OLD_FORECASTS = `SELECT id, fg_id, month, year, base_forecast::text AS base_forecast FROM "forecasts" ORDER BY id`;
const OLD_PARAMS = `SELECT fg_id, z_value::text AS z_value, lead_time, distribution_percentage::text AS distribution_percentage
                    FROM "finish_good_forecast_params" ORDER BY fg_id`;
const OLD_SAFETY = `SELECT id, fg_id, month, year, safety_stock_quantity::text AS safety_stock_quantity FROM "fg_safety_stocks" ORDER BY id`;

let before: { forecasts: Row[]; params: Row[]; safety: Row[] };

async function expectRefused(sql: string, params: unknown[], code: string, constraint: string): Promise<void> {
  let refusedWith: string | undefined;
  let violated: string | undefined;
  try {
    await client.query(sql, params);
  } catch (error) {
    refusedWith = (error as { code?: string }).code;
    violated = (error as { constraint?: string }).constraint;
  }
  expect(refusedWith).toBe(code);
  expect(violated).toBe(constraint);
}

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);

  // Pre-migration shape of the tables the migration touches.
  await client.query(`
    CREATE TYPE "ItemType" AS ENUM ('FG', 'RM');
    CREATE TABLE "items" (
      "id" TEXT PRIMARY KEY,
      "type" "ItemType" NOT NULL,
      UNIQUE ("id", "type")
    );
    CREATE TABLE "finish_goods" ("id" TEXT PRIMARY KEY);
    CREATE TABLE "forecasts" (
      "id" SERIAL PRIMARY KEY,
      "fg_id" VARCHAR(36) NOT NULL REFERENCES "finish_goods"("id") ON DELETE CASCADE,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "base_forecast" DECIMAL(18,2) NOT NULL,
      UNIQUE ("fg_id", "month", "year")
    );
    CREATE TABLE "finish_good_forecast_params" (
      "fg_id" TEXT PRIMARY KEY,
      "z_value" DECIMAL(5,2) DEFAULT 1.65,
      "lead_time" INTEGER DEFAULT 30,
      "distribution_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
      CONSTRAINT "finish_good_forecast_params_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id") ON DELETE CASCADE ON UPDATE CASCADE
    );
    CREATE TABLE "fg_safety_stocks" (
      "id" SERIAL PRIMARY KEY,
      "fg_id" VARCHAR(36) NOT NULL REFERENCES "finish_goods"("id") ON DELETE CASCADE,
      "month" SMALLINT NOT NULL,
      "year" SMALLINT NOT NULL,
      "safety_stock_quantity" DECIMAL(18,2) NOT NULL,
      UNIQUE ("fg_id", "month", "year")
    );
  `);

  // AC6 seed: 3 forecasts, 2 params, 4 safety rows, all with fg_id.
  await client.query(`
    INSERT INTO "finish_goods" ("id") VALUES ('fg-a'), ('fg-b'), ('fg-c');
    INSERT INTO "forecasts" ("fg_id", "month", "year", "base_forecast") VALUES
      ('fg-a', 1, 2026, 100.50), ('fg-a', 2, 2026, 200.25), ('fg-b', 1, 2026, 300.00);
    INSERT INTO "finish_good_forecast_params" ("fg_id", "z_value", "lead_time", "distribution_percentage") VALUES
      ('fg-a', 1.65, 30, 12.50), ('fg-b', 2.33, 45, 0);
    INSERT INTO "fg_safety_stocks" ("fg_id", "month", "year", "safety_stock_quantity") VALUES
      ('fg-a', 1, 2026, 10.10), ('fg-a', 2, 2026, 20.20), ('fg-b', 1, 2026, 30.30), ('fg-c', 1, 2026, 40.40);
  `);
  before = {
    forecasts: (await client.query(OLD_FORECASTS)).rows,
    params: (await client.query(OLD_PARAMS)).rows,
    safety: (await client.query(OLD_SAFETY)).rows,
  };

  // Apply once. ADD CONSTRAINT is not idempotent.
  await client.query(await Bun.file(MIGRATION).text());

  await client.query(`INSERT INTO "items" ("id", "type") VALUES ('item-fg-1', 'FG'), ('item-fg-2', 'FG'), ('item-rm-1', 'RM')`);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: forecast item key (AC6, BR4)", () => {
  it("keeps every old row and value, with item_id and item_type empty", async () => {
    const forecasts = (await client.query(OLD_FORECASTS)).rows;
    const params = (await client.query(OLD_PARAMS)).rows;
    const safety = (await client.query(OLD_SAFETY)).rows;

    expect(forecasts).toHaveLength(3);
    expect(params).toHaveLength(2);
    expect(safety).toHaveLength(4);
    expect(forecasts).toEqual(before.forecasts);
    expect(params).toEqual(before.params);
    expect(safety).toEqual(before.safety);

    for (const table of ["forecasts", "finish_good_forecast_params", "fg_safety_stocks"]) {
      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM "${table}" WHERE item_id IS NOT NULL OR item_type IS NOT NULL`,
      );
      expect(rows[0]!.n).toBe("0");
    }
  });

  it("gives each old parameter row a distinct surrogate id", async () => {
    const { rows } = await client.query<{ id: number }>(`SELECT id FROM "finish_good_forecast_params" ORDER BY id`);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => Number.isInteger(r.id))).toBe(true);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
  });

  it("registers the nine hand-written CHECKs", async () => {
    const names = (
      await client.query<{ conname: string }>(
        `SELECT c.conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = $1 AND c.contype = 'c'`,
        [schemaName],
      )
    ).rows.map((r) => r.conname);

    for (const name of [
      "fg_forecast_params_owner_check",
      "fg_forecast_params_item_pair_check",
      "fg_forecast_params_item_type_check",
      "forecasts_owner_check",
      "forecasts_item_pair_check",
      "forecasts_item_type_check",
      "fg_safety_stocks_owner_check",
      "fg_safety_stocks_item_pair_check",
      "fg_safety_stocks_item_type_check",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("accepts a valid FG item row in each table", async () => {
    await client.query(`INSERT INTO "forecasts" ("item_id", "item_type", "month", "year", "base_forecast") VALUES ('item-fg-1', 'FG', 3, 2026, 1)`);
    await client.query(`INSERT INTO "finish_good_forecast_params" ("item_id", "item_type") VALUES ('item-fg-1', 'FG')`);
    await client.query(
      `INSERT INTO "fg_safety_stocks" ("item_id", "item_type", "month", "year", "safety_stock_quantity") VALUES ('item-fg-1', 'FG', 3, 2026, 1)`,
    );
  });
});

describe("Migration: forecast item key refusals (BR4, BR6)", () => {
  const TABLES = [
    {
      table: "forecasts",
      prefix: "forecasts",
      columns: `"month", "year", "base_forecast"`,
      values: `4, 2026, 1`,
    },
    {
      table: "fg_safety_stocks",
      prefix: "fg_safety_stocks",
      columns: `"month", "year", "safety_stock_quantity"`,
      values: `4, 2026, 1`,
    },
    {
      table: "finish_good_forecast_params",
      prefix: "fg_forecast_params",
      columns: `"z_value"`,
      values: `1.65`,
    },
  ] as const;

  for (const t of TABLES) {
    it(`${t.table}: refuses a row with both fg_id and item_id`, async () => {
      await expectRefused(
        `INSERT INTO "${t.table}" ("fg_id", "item_id", "item_type", ${t.columns}) VALUES ('fg-c', 'item-fg-2', 'FG', ${t.values})`,
        [],
        "23514",
        `${t.prefix}_owner_check`,
      );
    });

    it(`${t.table}: refuses a row with neither fg_id nor item_id`, async () => {
      await expectRefused(`INSERT INTO "${t.table}" (${t.columns}) VALUES (${t.values})`, [], "23514", `${t.prefix}_owner_check`);
    });

    it(`${t.table}: refuses item_id without item_type and item_type without item_id`, async () => {
      await expectRefused(
        `INSERT INTO "${t.table}" ("item_id", ${t.columns}) VALUES ('item-fg-2', ${t.values})`,
        [],
        "23514",
        `${t.prefix}_item_pair_check`,
      );
      await expectRefused(
        `INSERT INTO "${t.table}" ("fg_id", "item_type", ${t.columns}) VALUES ('fg-c', 'FG', ${t.values})`,
        [],
        "23514",
        `${t.prefix}_item_pair_check`,
      );
    });

    it(`${t.table}: refuses an RM item`, async () => {
      await expectRefused(
        `INSERT INTO "${t.table}" ("item_id", "item_type", ${t.columns}) VALUES ('item-rm-1', 'RM', ${t.values})`,
        [],
        "23514",
        `${t.prefix}_item_type_check`,
      );
    });

    it(`${t.table}: refuses an item_type that differs from items.type`, async () => {
      await expectRefused(
        `INSERT INTO "${t.table}" ("item_id", "item_type", ${t.columns}) VALUES ('item-rm-1', 'FG', ${t.values})`,
        [],
        "23503",
        `${t.table}_item_id_item_type_fkey`,
      );
    });

    it(`${t.table}: refuses an unknown item_id`, async () => {
      await expectRefused(
        `INSERT INTO "${t.table}" ("item_id", "item_type", ${t.columns}) VALUES ('item-missing', 'FG', ${t.values})`,
        [],
        "23503",
        `${t.table}_item_id_item_type_fkey`,
      );
    });
  }

  it("refuses a second parameter row for one item", async () => {
    await expectRefused(
      `INSERT INTO "finish_good_forecast_params" ("item_id", "item_type") VALUES ('item-fg-1', 'FG')`,
      [],
      "23505",
      "finish_good_forecast_params_item_id_key",
    );
  });

  it("refuses a duplicate (item_id, month, year) in forecasts and fg_safety_stocks", async () => {
    await expectRefused(
      `INSERT INTO "forecasts" ("item_id", "item_type", "month", "year", "base_forecast") VALUES ('item-fg-1', 'FG', 3, 2026, 2)`,
      [],
      "23505",
      "forecasts_item_id_month_year_key",
    );
    await expectRefused(
      `INSERT INTO "fg_safety_stocks" ("item_id", "item_type", "month", "year", "safety_stock_quantity") VALUES ('item-fg-1', 'FG', 3, 2026, 2)`,
      [],
      "23505",
      "fg_safety_stocks_item_id_month_year_key",
    );
  });

  it("refuses a permanent delete of an item that owns a forecast row", async () => {
    // Three tables hold a row for item-fg-1; which foreign key reports first is not fixed.
    // ON DELETE RESTRICT reports 23001 (PostgreSQL 18) or 23503 (16); the next describe proves the RESTRICT action (L369).
    let refusedWith: string | undefined;
    let violated: string | undefined;
    try {
      await client.query(`DELETE FROM "items" WHERE "id" = 'item-fg-1'`);
    } catch (error) {
      refusedWith = (error as { code?: string }).code;
      violated = (error as { constraint?: string }).constraint;
    }
    expect(RESTRICT_SQLSTATES).toContain(refusedWith ?? null);
    expect(violated).toMatch(/_item_id_item_type_fkey$/);
    const rule = await client.query<{ confdeltype: string }>(
      `SELECT c.confdeltype FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = $1 AND c.conname = $2 AND c.contype = 'f'`,
      [schemaName, violated],
    );
    expect(rule.rows.map((row) => row.confdeltype)).toEqual(["r"]);
  });
});

// Contract fix 2: the parameter row is item configuration and follows its item.
// The forecasts FK keeps RESTRICT, so an item with a forecast row stays protected.
const CASCADE_MIGRATION = new URL("../../../prisma/migrations/20261208150000_forecast_item_param_cascade/migration.sql", import.meta.url);

describe("Migration: forecast parameter cascade", () => {
  beforeAll(async () => {
    await client.query(await Bun.file(CASCADE_MIGRATION).text());
    await client.query(`INSERT INTO "items" ("id", "type") VALUES ('item-fg-cascade', 'FG'), ('item-fg-guarded', 'FG')`);
    await client.query(`INSERT INTO "finish_good_forecast_params" ("item_id", "item_type") VALUES ('item-fg-cascade', 'FG'), ('item-fg-guarded', 'FG')`);
    await client.query(
      `INSERT INTO "forecasts" ("item_id", "item_type", "month", "year", "base_forecast") VALUES ('item-fg-guarded', 'FG', 5, 2026, 1)`,
    );
  });

  it("deletes the parameter row together with its item", async () => {
    await client.query(`DELETE FROM "items" WHERE "id" = 'item-fg-cascade'`);
    const { rows } = await client.query(`SELECT 1 FROM "finish_good_forecast_params" WHERE "item_id" = 'item-fg-cascade'`);
    expect(rows).toHaveLength(0);
  });

  it("still refuses to delete an item that owns a forecast row", async () => {
    let refusedWith: string | undefined;
    let violated: string | undefined;
    try {
      await client.query(`DELETE FROM "items" WHERE "id" = 'item-fg-guarded'`);
    } catch (error) {
      refusedWith = (error as { code?: string }).code;
      violated = (error as { constraint?: string }).constraint;
    }
    expect(RESTRICT_SQLSTATES).toContain(refusedWith ?? null);
    expect(violated).toBe("forecasts_item_id_item_type_fkey");
    const rule = await client.query<{ confdeltype: string }>(
      `SELECT c.confdeltype FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = $1 AND c.conname = 'forecasts_item_id_item_type_fkey' AND c.contype = 'f'`,
      [schemaName],
    );
    expect(rule.rows.map((row) => row.confdeltype)).toEqual(["r"]);
    const { rows } = await client.query(`SELECT 1 FROM "finish_good_forecast_params" WHERE "item_id" = 'item-fg-guarded'`);
    expect(rows).toHaveLength(1);
  });
});
