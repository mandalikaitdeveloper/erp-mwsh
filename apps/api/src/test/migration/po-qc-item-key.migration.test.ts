import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// S4-1 migration: item key and line unit on purchase_order_items, item key on qc_incoming_items and qc_lots (ADR 0029).
// The test builds the tables as they were before the migration in a private schema, seeds old rows,
// applies the real migration SQL, and checks that old rows stay and the new CHECKs, keys, and FKs refuse bad rows.
const MIGRATION = new URL("../../../prisma/migrations/20261214130000_po_qc_item_key/migration.sql", import.meta.url);

const schemaName = `test_po_qc_item_key_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

type Row = Record<string, unknown>;

const OLD_PO_LINES = `SELECT id, po_id, rm_id, qty::text AS qty, price::text AS price FROM "purchase_order_items" ORDER BY id`;
const OLD_INCOMING = `SELECT id, incoming_id, po_id, po_item_id, rm_id, sj_qty::text AS sj_qty FROM "qc_incoming_items" ORDER BY id`;
const OLD_LOTS = `SELECT id, incoming_item_id, incoming_id, po_item_id, rm_id, qc_warehouse_id, received_qty::text AS received_qty FROM "qc_lots" ORDER BY id`;

const INCOMING_A = "00000000-0000-4000-8000-0000000000a1";
const INCOMING_B = "00000000-0000-4000-8000-0000000000a2";
const INCOMING_ITEM_A = "00000000-0000-4000-8000-0000000000b1";
const INCOMING_ITEM_B = "00000000-0000-4000-8000-0000000000b2";
const LOT_A = "00000000-0000-4000-8000-0000000000c1";
const LOT_B = "00000000-0000-4000-8000-0000000000c2";

let before: { lines: Row[]; incoming: Row[]; lots: Row[] };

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

const INSERT_LINE = `INSERT INTO "purchase_order_items" ("id", "po_id", "rm_id", "item_id", "item_type", "unit_id", "item_unit_ratio_n", "item_unit_ratio_d", "qty", "price")
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 10, 1000)`;

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}", public`);

  // Pre-migration shape of the tables the migration touches (only the columns the migration or its FKs use).
  await client.query(`
    CREATE TYPE "ItemType" AS ENUM ('FG', 'RM');
    CREATE TABLE "items" (
      "id" VARCHAR(36) PRIMARY KEY,
      "type" "ItemType" NOT NULL,
      UNIQUE ("id", "type")
    );
    CREATE TABLE "units" ("id" SERIAL PRIMARY KEY);
    CREATE TABLE "purchase_order_items" (
      "id" TEXT PRIMARY KEY,
      "po_id" TEXT NOT NULL,
      "rm_id" VARCHAR(36) NOT NULL,
      "qty" DECIMAL(18,2) NOT NULL,
      "price" DECIMAL(18,2) NOT NULL
    );
    CREATE TABLE "qc_incoming_items" (
      "id" UUID PRIMARY KEY,
      "incoming_id" UUID NOT NULL,
      "po_id" TEXT NOT NULL,
      "po_item_id" TEXT NOT NULL,
      "rm_id" VARCHAR(36) NOT NULL,
      "sj_qty" DECIMAL(18,2) NOT NULL
    );
    CREATE TABLE "qc_lots" (
      "id" UUID PRIMARY KEY,
      "incoming_id" UUID NOT NULL,
      "incoming_item_id" UUID NOT NULL,
      "po_item_id" TEXT NOT NULL,
      "rm_id" VARCHAR(36) NOT NULL,
      "qc_warehouse_id" VARCHAR(255) NOT NULL,
      "received_qty" DECIMAL(18,2) NOT NULL
    );
    CREATE TABLE "integration_clients" (
      "id" TEXT PRIMARY KEY,
      "scopes" TEXT[] NOT NULL
    );
  `);

  // AC3 seed: 3 PO lines, 2 QC incoming items, 2 QC lots, all with rm_id. Two clients with scopes.
  await client.query(`
    INSERT INTO "purchase_order_items" ("id", "po_id", "rm_id", "qty", "price") VALUES
      ('line-1', 'po-1', 'rm-1', 10.50, 1000.25), ('line-2', 'po-1', 'rm-2', 20.00, 2000.00), ('line-3', 'po-2', 'rm-1', 30.75, 3000.50);
    INSERT INTO "qc_incoming_items" ("id", "incoming_id", "po_id", "po_item_id", "rm_id", "sj_qty") VALUES
      ('${INCOMING_ITEM_A}', '${INCOMING_A}', 'po-1', 'line-1', 'rm-1', 10.50),
      ('${INCOMING_ITEM_B}', '${INCOMING_B}', 'po-1', 'line-2', 'rm-2', 20.00);
    INSERT INTO "qc_lots" ("id", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id", "received_qty") VALUES
      ('${LOT_A}', '${INCOMING_A}', '${INCOMING_ITEM_A}', 'line-1', 'rm-1', 'wh-qc', 10.50),
      ('${LOT_B}', '${INCOMING_B}', '${INCOMING_ITEM_B}', 'line-2', 'rm-2', 'wh-qc', 20.00);
    INSERT INTO "integration_clients" ("id", "scopes") VALUES
      ('client-a', ARRAY['integration:purchase-order:fragrance:read', 'integration:stock:read', 'integration:purchase-order:import:read']),
      ('client-b', ARRAY['integration:purchase-order:local:read', 'integration:purchase-order:fragrance:read']),
      ('client-c', ARRAY['integration:stock:read', 'integration:forecast:read']);
  `);
  before = {
    lines: (await client.query(OLD_PO_LINES)).rows,
    incoming: (await client.query(OLD_INCOMING)).rows,
    lots: (await client.query(OLD_LOTS)).rows,
  };

  // Apply once. ADD CONSTRAINT is not idempotent.
  await client.query(await Bun.file(MIGRATION).text());

  await client.query(`INSERT INTO "items" ("id", "type") VALUES ('item-1', 'RM'), ('item-2', 'RM'), ('item-fg', 'FG')`);
  await client.query(`INSERT INTO "units" DEFAULT VALUES`);
  await client.query(`INSERT INTO "units" DEFAULT VALUES`);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("Migration: PO and QC item key (AC3, BR2)", () => {
  it("AC3: Given 3 PO lines, 2 QC incoming items, and 2 QC lots with `rm_id` before the migration, when the migration runs, then the tables hold the same rows with the same values and an empty `item_id`", async () => {
    const lines = (await client.query(OLD_PO_LINES)).rows;
    const incoming = (await client.query(OLD_INCOMING)).rows;
    const lots = (await client.query(OLD_LOTS)).rows;

    expect(lines).toHaveLength(3);
    expect(incoming).toHaveLength(2);
    expect(lots).toHaveLength(2);
    expect(lines).toEqual(before.lines);
    expect(incoming).toEqual(before.incoming);
    expect(lots).toEqual(before.lots);

    for (const table of ["purchase_order_items", "qc_incoming_items", "qc_lots"]) {
      const { rows } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM "${table}" WHERE item_id IS NOT NULL OR item_type IS NOT NULL`,
      );
      expect(rows[0]!.n).toBe("0");
    }
    const { rows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM "purchase_order_items"
       WHERE unit_id IS NOT NULL OR item_unit_ratio_n IS NOT NULL OR item_unit_ratio_d IS NOT NULL`,
    );
    expect(rows[0]!.n).toBe("0");
  });

  it("registers the eight hand-written CHECKs", async () => {
    const names = (
      await client.query<{ conname: string }>(
        `SELECT c.conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = $1 AND c.contype = 'c'`,
        [schemaName],
      )
    ).rows.map((r) => r.conname);

    for (const name of [
      "purchase_order_items_owner_check",
      "purchase_order_items_item_pair_check",
      "purchase_order_items_item_unit_check",
      "purchase_order_items_item_unit_ratio_check",
      "qc_incoming_items_owner_check",
      "qc_incoming_items_item_pair_check",
      "qc_lots_owner_check",
      "qc_lots_item_pair_check",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("owner CHECK refuses a PO line with both keys", async () => {
    await expectRefused(
      INSERT_LINE,
      ["both", "po-3", "rm-1", "item-1", "RM", 1, 1, 1],
      "23514",
      "purchase_order_items_owner_check",
    );
  });

  it("owner CHECK refuses a PO line with no key", async () => {
    await expectRefused(
      INSERT_LINE,
      ["none", "po-3", null, null, null, null, null, null],
      "23514",
      "purchase_order_items_owner_check",
    );
  });

  it("owner CHECK refuses a QC incoming item and a QC lot with both keys or no key", async () => {
    await client.query(INSERT_LINE, ["line-item", "po-4", null, "item-1", "RM", 1, 1, 1]);
    const incomingSql = `INSERT INTO "qc_incoming_items" ("id", "incoming_id", "po_id", "po_item_id", "rm_id", "item_id", "item_type", "sj_qty")
                         VALUES (gen_random_uuid(), gen_random_uuid(), 'po-4', 'line-item', $1, $2, $3, 1)`;
    await expectRefused(incomingSql, ["rm-1", "item-1", "RM"], "23514", "qc_incoming_items_owner_check");
    await expectRefused(incomingSql, [null, null, null], "23514", "qc_incoming_items_owner_check");

    const lotSql = `INSERT INTO "qc_lots" ("id", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "item_id", "item_type", "qc_warehouse_id", "received_qty")
                    VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'line-item', $1, $2, $3, 'wh-qc', 1)`;
    await expectRefused(lotSql, ["rm-1", "item-1", "RM"], "23514", "qc_lots_owner_check");
    await expectRefused(lotSql, [null, null, null], "23514", "qc_lots_owner_check");
  });

  it("pair CHECK refuses an item_id without item_type", async () => {
    await expectRefused(
      INSERT_LINE,
      ["pair", "po-3", null, "item-1", null, 1, 1, 1],
      "23514",
      "purchase_order_items_item_pair_check",
    );
  });

  it("composite FK refuses an item_type that differs from items.type", async () => {
    await expectRefused(
      INSERT_LINE,
      ["type", "po-3", null, "item-1", "FG", 1, 1, 1],
      "23503",
      "purchase_order_items_item_id_item_type_fkey",
    );
  });

  it("unit CHECK refuses an item line without unit_id or a ratio part", async () => {
    await expectRefused(
      INSERT_LINE,
      ["no-unit", "po-3", null, "item-1", "RM", null, 1, 1],
      "23514",
      "purchase_order_items_item_unit_check",
    );
    await expectRefused(
      INSERT_LINE,
      ["no-n", "po-3", null, "item-1", "RM", 1, null, 1],
      "23514",
      "purchase_order_items_item_unit_check",
    );
    await expectRefused(
      INSERT_LINE,
      ["no-d", "po-3", null, "item-1", "RM", 1, 1, null],
      "23514",
      "purchase_order_items_item_unit_check",
    );
  });

  it("unit CHECK refuses an old row with a unit or a ratio", async () => {
    await expectRefused(
      INSERT_LINE,
      ["old-unit", "po-3", "rm-1", null, null, 1, null, null],
      "23514",
      "purchase_order_items_item_unit_check",
    );
  });

  it("ratio CHECK refuses 0 and a fraction", async () => {
    await expectRefused(
      INSERT_LINE,
      ["zero-n", "po-3", null, "item-1", "RM", 1, 0, 1],
      "23514",
      "purchase_order_items_item_unit_ratio_check",
    );
    await expectRefused(
      INSERT_LINE,
      ["zero-d", "po-3", null, "item-1", "RM", 1, 1, 0],
      "23514",
      "purchase_order_items_item_unit_ratio_check",
    );
    await expectRefused(
      INSERT_LINE,
      ["frac-n", "po-3", null, "item-1", "RM", 1, 1.5, 1],
      "23514",
      "purchase_order_items_item_unit_ratio_check",
    );
    await expectRefused(
      INSERT_LINE,
      ["frac-d", "po-3", null, "item-1", "RM", 1, 1, 2.25],
      "23514",
      "purchase_order_items_item_unit_ratio_check",
    );
  });

  it("accepts a whole-number ratio such as 500 / 1", async () => {
    await client.query(INSERT_LINE, ["ok-ratio", "po-5", null, "item-1", "RM", 1, 500, 1]);
    const { rows } = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM "purchase_order_items" WHERE id = 'ok-ratio'`);
    expect(rows[0]!.n).toBe("1");
  });

  it("unique (po_id, item_id, unit_id) refuses a second line of the same item and unit", async () => {
    await client.query(INSERT_LINE, ["dup-1", "po-6", null, "item-1", "RM", 1, 1, 1]);
    await expectRefused(
      INSERT_LINE,
      ["dup-2", "po-6", null, "item-1", "RM", 1, 1, 1],
      "23505",
      "purchase_order_items_po_id_item_id_unit_id_key",
    );
    // Same item with another unit, and another item with the same unit, stay allowed.
    await client.query(INSERT_LINE, ["dup-3", "po-6", null, "item-1", "RM", 2, 500, 1]);
    await client.query(INSERT_LINE, ["dup-4", "po-6", null, "item-2", "RM", 1, 1, 1]);
  });

  it("keeps old rows out of the item unique key (NULL item_id never collides)", async () => {
    await client.query(`INSERT INTO "purchase_order_items" ("id", "po_id", "rm_id", "qty", "price") VALUES ('old-a', 'po-7', 'rm-9', 1, 1), ('old-b', 'po-7', 'rm-9', 1, 1)`);
    const { rows } = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM "purchase_order_items" WHERE po_id = 'po-7'`);
    expect(rows[0]!.n).toBe("2");
  });

  it("QC FK refuses an incoming item whose item_id differs from its PO line", async () => {
    await client.query(INSERT_LINE, ["qc-line", "po-8", null, "item-1", "RM", 1, 1, 1]);
    const incomingSql = `INSERT INTO "qc_incoming_items" ("id", "incoming_id", "po_id", "po_item_id", "item_id", "item_type", "sj_qty")
                         VALUES ($1, $2, 'po-8', 'qc-line', $3, 'RM', 1)`;
    const incomingId = "00000000-0000-4000-8000-0000000000d1";
    await expectRefused(
      incomingSql,
      ["00000000-0000-4000-8000-0000000000e1", incomingId, "item-2"],
      "23503",
      "qc_incoming_items_po_item_item_fkey",
    );
    await client.query(incomingSql, ["00000000-0000-4000-8000-0000000000e2", incomingId, "item-1"]);
  });

  it("QC FK refuses a lot whose item_id differs from its incoming item", async () => {
    const lotSql = `INSERT INTO "qc_lots" ("id", "incoming_id", "incoming_item_id", "po_item_id", "item_id", "item_type", "qc_warehouse_id", "received_qty")
                    VALUES ($1, '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e2', 'qc-line', $2, 'RM', 'wh-qc', 1)`;
    await expectRefused(
      lotSql,
      ["00000000-0000-4000-8000-0000000000f1", "item-2"],
      "23503",
      "qc_lots_incoming_item_item_fkey",
    );
    await client.query(lotSql, ["00000000-0000-4000-8000-0000000000f2", "item-1"]);
  });

  it("scope step removed the three purchase order scopes and kept the others", async () => {
    const { rows } = await client.query<{ id: string; scopes: string[] }>(
      `SELECT id, scopes FROM "integration_clients" ORDER BY id`,
    );
    expect(rows).toEqual([
      { id: "client-a", scopes: ["integration:stock:read"] },
      { id: "client-b", scopes: [] },
      { id: "client-c", scopes: ["integration:stock:read", "integration:forecast:read"] },
    ]);
  });
});
