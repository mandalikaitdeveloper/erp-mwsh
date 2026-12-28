import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { RESTRICT_SQLSTATES } from "../fixtures/restrict-sqlstates.js";

// bun test --serial src/test/migration/purchase-tracking.test.ts
// Part 1 reads the catalog of the migrated public schema.
// Part 2 writes fixtures into the migrated public schema inside one transaction, then rolls back.
const MIGRATION_NAME = "20261120130000_purchase_order_tracking";
const MIGRATIONS_DIR = new URL("../../../prisma/migrations/", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

const UNIQUE_VIOLATION = "23505";
const FK_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
const HASH = "a".repeat(64);

const TRACKING_TABLES = [
  "purchase_tracking_changes",
  "purchase_tracking_productions",
  "purchase_tracking_shipment_items",
  "purchase_tracking_shipments",
];

const FIXTURE = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('ptmig-wh', 'ptmig-wh', 'RM 1', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990011, 'PTMIG-S', 'PT Mig', 'ptmig-s', now());
  INSERT INTO "raw_materials" ("id", "slug", "name") VALUES ('ptmig-rm-1', 'ptmig-rm-1', 'RM 1'), ('ptmig-rm-2', 'ptmig-rm-2', 'RM 2');
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('ptmig-po-a', 'ptmig-po-a', 990011, 'ptmig-wh', 'MANUAL', 'ORDERED', 'IDR', 1, '2026-10-01', 0, 0, 0, 0, 'a@test.local', 'a@test.local', now()),
    ('ptmig-po-b', 'ptmig-po-b', 990011, 'ptmig-wh', 'MANUAL', 'ORDERED', 'IDR', 1, '2026-10-01', 0, 0, 0, 0, 'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_order_items" ("id", "slug", "po_id", "rm_id", "rm_name_snapshot", "ordered_qty", "unit_price", "updated_at") VALUES
    ('ptmig-poi-a1', 'ptmig-poi-a1', 'ptmig-po-a', 'ptmig-rm-1', 'RM 1', 100, 1, now()),
    ('ptmig-poi-a2', 'ptmig-poi-a2', 'ptmig-po-a', 'ptmig-rm-2', 'RM 2', 100, 1, now()),
    ('ptmig-poi-b1', 'ptmig-poi-b1', 'ptmig-po-b', 'ptmig-rm-1', 'RM 1', 100, 1, now());
  INSERT INTO "purchase_tracking_productions" ("id", "po_id", "po_item_id", "created_by", "updated_by", "updated_at") VALUES
    ('ptmig-prod-a1', 'ptmig-po-a', 'ptmig-poi-a1', 'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_tracking_shipments" ("id", "slug", "po_id", "transport_method", "created_by", "updated_by", "updated_at") VALUES
    ('ptmig-sh-a', 'ptmig-sh-a', 'ptmig-po-a', 'SEA', 'a@test.local', 'a@test.local', now()),
    ('ptmig-sh-b', 'ptmig-sh-b', 'ptmig-po-b', 'SEA', 'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_tracking_shipment_items" ("id", "shipment_id", "po_id", "po_item_id", "quantity", "updated_at") VALUES
    ('ptmig-si-a1', 'ptmig-sh-a', 'ptmig-po-a', 'ptmig-poi-a1', 60, now());
  INSERT INTO "purchase_tracking_changes" ("id", "po_id", "target", "target_id", "operation", "idempotency_key", "request_hash",
    "actor_id", "created_by", "after", "response") VALUES
    ('a0000000-0000-4000-8000-0000000000c1', 'ptmig-po-a', 'SHIPMENT', 'ptmig-sh-a', 'CREATE', 'a0000000-0000-4000-8000-0000000000d1',
     '${HASH}', 'actor-1', 'a@test.local', '{}'::jsonb, '{}'::jsonb);
`;

let savepoint = 0;
async function sqlState(sql: string): Promise<string | null> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    await client.query(sql);
    await client.query(`RELEASE SAVEPOINT ${name}`);
    return null;
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    if (error instanceof Error && "code" in error && typeof error.code === "string") return error.code;
    throw error;
  }
}

const shipmentItem = (shipment: string, po: string, poItem: string, quantity: string): string => `
  INSERT INTO "purchase_tracking_shipment_items" ("id", "shipment_id", "po_id", "po_item_id", "quantity", "updated_at")
  VALUES (gen_random_uuid(), '${shipment}', '${po}', '${poItem}', ${quantity}, now())`;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

describe(`Migration ${MIGRATION_NAME}: files and catalog`, () => {
  test("the migration exists", async () => {
    const names = (await readdir(MIGRATIONS_DIR)).filter((name) => /^\d{14}_/.test(name)).sort();
    expect(names).toContain(MIGRATION_NAME);
  });

  test("every tracking table exists", async () => {
    const rows = (await client.query<{ name: string }>(`
      SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = ANY($1::text[]) ORDER BY table_name`, [TRACKING_TABLES])).rows;
    expect(rows.map((row) => row.name)).toEqual(TRACKING_TABLES);
  });

  test("the production stage enum carries the contract values in order", async () => {
    const rows = (await client.query<{ label: string }>(`
      SELECT e.enumlabel AS label FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE t.typname = 'PurchaseTrackingProductionStage' ORDER BY e.enumsortorder`)).rows;
    expect(rows.map((row) => row.label)).toEqual(["WAITING", "IN_PRODUCTION", "READY_TO_SHIP"]);
  });

  test("list and replay paths have the documented indexes with their exact columns", async () => {
    const rows = (await client.query<{ indexname: string; indexdef: string }>(`
      SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = ANY($1::text[])`, [TRACKING_TABLES])).rows;
    // "CREATE UNIQUE INDEX <name> ON public.<table> USING btree (<columns>)" reduced to table and columns.
    const defs =Object.fromEntries(rows.map((row) => [row.indexname, row.indexdef.replace(/^(CREATE (?:UNIQUE )?INDEX) \S+ ON public\.(\S+) USING btree /, "$1 $2 ")]));

    // Replay scope: one command key per PO and effective actor, in exactly this column order.
    expect(defs["purchase_tracking_changes_po_id_actor_id_idempotency_key_key"]).toBe("CREATE UNIQUE INDEX purchase_tracking_changes (po_id, actor_id, idempotency_key)");
    // One production record per PO Item.
    expect(defs["purchase_tracking_productions_po_item_id_key"]).toBe("CREATE UNIQUE INDEX purchase_tracking_productions (po_item_id)");
    expect(defs["purchase_tracking_shipments_slug_key"]).toBe("CREATE UNIQUE INDEX purchase_tracking_shipments (slug)");
    expect(defs["purchase_tracking_shipment_items_shipment_id_po_item_id_key"]).toBe("CREATE UNIQUE INDEX purchase_tracking_shipment_items (shipment_id, po_item_id)");
    // Fixed list orders with an ID tie-break.
    expect(defs["purchase_tracking_shipments_po_id_created_at_id_idx"]).toBe("CREATE INDEX purchase_tracking_shipments (po_id, created_at DESC, id DESC)");
    expect(defs["purchase_tracking_changes_po_id_created_at_id_idx"]).toBe("CREATE INDEX purchase_tracking_changes (po_id, created_at DESC, id DESC)");
    expect(defs["purchase_tracking_shipment_items_po_item_id_idx"]).toBe("CREATE INDEX purchase_tracking_shipment_items (po_item_id)");
  });

  test("the tracking foreign keys are exactly these, with their column mappings, and every one restricts deletion", async () => {
    const rows = (await client.query<{ name: string; definition: string }>(`
      SELECT conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE contype = 'f' AND conrelid::regclass::text = ANY($1::text[]) ORDER BY conname`, [TRACKING_TABLES])).rows;

    expect(Object.fromEntries(rows.map((row) => [row.name, row.definition]))).toEqual({
      purchase_tracking_changes_po_id_fkey: "FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON UPDATE CASCADE ON DELETE RESTRICT",
      purchase_tracking_productions_po_id_fkey: "FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON UPDATE CASCADE ON DELETE RESTRICT",
      purchase_tracking_productions_po_item_id_po_id_fkey: "FOREIGN KEY (po_item_id, po_id) REFERENCES purchase_order_items(id, po_id) ON UPDATE CASCADE ON DELETE RESTRICT",
      purchase_tracking_shipment_items_po_id_fkey: "FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON UPDATE CASCADE ON DELETE RESTRICT",
      purchase_tracking_shipment_items_po_item_id_po_id_fkey: "FOREIGN KEY (po_item_id, po_id) REFERENCES purchase_order_items(id, po_id) ON UPDATE CASCADE ON DELETE RESTRICT",
      purchase_tracking_shipment_items_shipment_id_po_id_fkey: "FOREIGN KEY (shipment_id, po_id) REFERENCES purchase_tracking_shipments(id, po_id) ON UPDATE CASCADE ON DELETE RESTRICT",
      purchase_tracking_shipments_po_id_fkey: "FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON UPDATE CASCADE ON DELETE RESTRICT",
    });
  });
});

describe(`Migration ${MIGRATION_NAME}: constraints`, () => {
  beforeAll(async () => {
    await client.query("BEGIN");
    await client.query(FIXTURE);
  });

  afterAll(async () => {
    await client.query("ROLLBACK");
  });

  test("one production record per PO Item, and the PO Item belongs to the PO", async () => {
    const insert = (po: string, poItem: string) => `
      INSERT INTO "purchase_tracking_productions" ("id", "po_id", "po_item_id", "created_by", "updated_by", "updated_at")
      VALUES (gen_random_uuid(), '${po}', '${poItem}', 'a@test.local', 'a@test.local', now())`;
    expect(await sqlState(insert("ptmig-po-a", "ptmig-poi-a1"))).toBe(UNIQUE_VIOLATION);
    expect(await sqlState(insert("ptmig-po-a", "ptmig-poi-b1"))).toBe(FK_VIOLATION);
    expect(await sqlState(insert("ptmig-po-a", "ptmig-poi-a2"))).toBeNull();
  });

  test("production keeps coherent dates, a nonblank note and a positive revision", async () => {
    const update = (set: string) => `UPDATE "purchase_tracking_productions" SET ${set} WHERE id = 'ptmig-prod-a1'`;
    expect(await sqlState(update(`planned_start_date = '2026-10-10', planned_finish_date = '2026-10-09'`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`actual_start_date = '2026-10-10', actual_finish_date = '2026-10-09'`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`blocker_note = '  '`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`revision = 0`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`planned_start_date = '2026-10-10', planned_finish_date = '2026-10-10', blocker_note = 'Port delay'`))).toBeNull();
  });

  test("a shipment item needs a positive quantity within the bound", async () => {
    expect(await sqlState(shipmentItem("ptmig-sh-a", "ptmig-po-a", "ptmig-poi-a2", "0"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(shipmentItem("ptmig-sh-a", "ptmig-po-a", "ptmig-poi-a2", "-1"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(shipmentItem("ptmig-sh-a", "ptmig-po-a", "ptmig-poi-a2", "1000000000.01"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(shipmentItem("ptmig-sh-a", "ptmig-po-a", "ptmig-poi-a2", "0.01"))).toBeNull();
  });

  test("one item entry per shipment, and the shipment and PO Item stay in one PO", async () => {
    expect(await sqlState(shipmentItem("ptmig-sh-a", "ptmig-po-a", "ptmig-poi-a1", "5"))).toBe(UNIQUE_VIOLATION);
    // PO Item of PO B on a shipment of PO A.
    expect(await sqlState(shipmentItem("ptmig-sh-a", "ptmig-po-a", "ptmig-poi-b1", "5"))).toBe(FK_VIOLATION);
    // Shipment of PO B referenced with PO A.
    expect(await sqlState(shipmentItem("ptmig-sh-b", "ptmig-po-a", "ptmig-poi-a2", "5"))).toBe(FK_VIOLATION);
    expect(await sqlState(shipmentItem("ptmig-sh-b", "ptmig-po-b", "ptmig-poi-b1", "5"))).toBeNull();
  });

  test("shipment text, dates and revision stay valid", async () => {
    const update = (set: string) => `UPDATE "purchase_tracking_shipments" SET ${set} WHERE id = 'ptmig-sh-a'`;
    expect(await sqlState(update(`transport_method = ''`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`transport_method = ' SEA'`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`reference = '  '`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`revision = 0`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`shipped_on = '2026-10-10', arrived_on = '2026-10-09'`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`shipped_on = '2026-10-10', arrived_on = '2026-10-12', eta_date = '2026-10-11'`))).toBeNull();
    expect(await sqlState(`INSERT INTO "purchase_tracking_shipments" ("id", "slug", "po_id", "transport_method", "created_by", "updated_by", "updated_at")
      VALUES (gen_random_uuid(), 'ptmig-sh-a', 'ptmig-po-a', 'AIR', 'a@test.local', 'a@test.local', now())`)).toBe(UNIQUE_VIOLATION);
  });

  test("a change command key is unique per PO and actor, and its hash is hex", async () => {
    const change = (actor: string, key: string, hash: string) => `
      INSERT INTO "purchase_tracking_changes" ("id", "po_id", "target", "target_id", "operation", "idempotency_key", "request_hash",
        "actor_id", "created_by", "after", "response")
      VALUES (gen_random_uuid(), 'ptmig-po-a', 'SHIPMENT', 'x', 'CREATE', '${key}', '${hash}', '${actor}', 'a@test.local', '{}'::jsonb, '{}'::jsonb)`;
    const key = "a0000000-0000-4000-8000-0000000000d1";
    expect(await sqlState(change("actor-1", key, HASH))).toBe(UNIQUE_VIOLATION);
    expect(await sqlState(change("actor-1", key, "xyz"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(change("actor-2", key, HASH))).toBeNull();
  });

  test("a change journal row accepts only the contract target and operation values", async () => {
    const change = (target: string, operation: string) => `
      INSERT INTO "purchase_tracking_changes" ("id", "po_id", "target", "target_id", "operation", "idempotency_key", "request_hash",
        "actor_id", "created_by", "after", "response")
      VALUES (gen_random_uuid(), 'ptmig-po-a', '${target}', 'x', '${operation}', gen_random_uuid(), '${HASH}', 'actor-3', 'a@test.local', '{}'::jsonb, '{}'::jsonb)`;
    expect(await sqlState(change("OTHER", "CREATE"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(change("SHIPMENT", "PURGE"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(change("PRODUCTION", "SET"))).toBeNull();
    // The production batches migration adds the target PRODUCTION_BATCH and the operation DELETE (PB-BR12).
    expect(await sqlState(change("PRODUCTION_BATCH", "DELETE"))).toBeNull();
    expect(await sqlState(change("SHIPMENT", "UPDATE"))).toBeNull();
    // The PO ETA migration adds the target PO_ETA (PU4 BR7).
    expect(await sqlState(change("PO_ETA", "UPDATE"))).toBeNull();
  });

  test("deleting a referenced PO, PO Item or shipment is restricted", async () => {
    expect(RESTRICT_SQLSTATES).toContain(await sqlState(`DELETE FROM "purchase_order_items" WHERE id = 'ptmig-poi-a1'`));
    expect(RESTRICT_SQLSTATES).toContain(await sqlState(`DELETE FROM "purchase_tracking_shipments" WHERE id = 'ptmig-sh-a'`));
    expect(RESTRICT_SQLSTATES).toContain(await sqlState(`DELETE FROM "purchase_orders" WHERE id = 'ptmig-po-a'`));
  });
});
