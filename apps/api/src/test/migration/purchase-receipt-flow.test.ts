import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/purchase-receipt-flow.test.ts
// Covers plan notes N1 (20261121151721_purchase_receipt_flow) and N6 (20261122014036_qc_destination_nullable).
// Part 1 reads the catalog of the migrated public schema.
// Part 2 writes fixtures into the migrated public schema inside one transaction, then rolls back.
const FLOW_MIGRATION = "20261121151721_purchase_receipt_flow";
const NULLABLE_MIGRATION = "20261122014036_qc_destination_nullable";
const MIGRATIONS_DIR = new URL("../../../prisma/migrations/", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

const UNIQUE_VIOLATION = "23505";
const FK_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
const HASH = "a".repeat(64);

const INC_A = "a0000000-0000-4000-8000-000000000001";
const ITEM_A1 = "b0000000-0000-4000-8000-000000000001";
const LOT_A1 = "c0000000-0000-4000-8000-000000000001";
const LOT_A2 = "c0000000-0000-4000-8000-000000000002";
const ITEM_A2 = "b0000000-0000-4000-8000-000000000002";
const COUNT_1 = "d0000000-0000-4000-8000-000000000001";
const COUNT_2 = "d0000000-0000-4000-8000-000000000002";
const DECISION_1 = "d0000000-0000-4000-8000-000000000011";
const DECISION_2 = "d0000000-0000-4000-8000-000000000012";
const FOLLOWUP_1 = "e0000000-0000-4000-8000-000000000001";
const HANDOVER_1 = "f0000000-0000-4000-8000-000000000001";

const FIXTURE = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('prfmig-wh-qc', 'prfmig-wh-qc', 'QC 1', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now()),
    -- A second QC_INCOMING row is refused since warehouses_one_qc_incoming_key (BR35). The FK mismatch cases need only another Warehouse.
    ('prfmig-wh-qc-2', 'prfmig-wh-qc-2', 'Other QC-side 2', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now()),
    ('prfmig-wh-rm', 'prfmig-wh-rm', 'RM 1', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now()),
    ('prfmig-wh-rm-2', 'prfmig-wh-rm-2', 'RM 2', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990021, 'PRFMIG-S', 'PRF Mig', 'prfmig-s', now());
  INSERT INTO "raw_materials" ("id", "slug", "name") VALUES ('prfmig-rm-1', 'prfmig-rm-1', 'RM 1'), ('prfmig-rm-2', 'prfmig-rm-2', 'RM 2');
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('prfmig-po-a', 'prfmig-po-a', 990021, 'prfmig-wh-rm', 'MANUAL', 'PARTIALLY_RECEIVED', 'IDR', 1, '2026-10-01', 0, 0, 0, 0, 'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_order_items" ("id", "slug", "po_id", "rm_id", "rm_name_snapshot", "ordered_qty", "unit_price", "updated_at") VALUES
    ('prfmig-poi-a1', 'prfmig-poi-a1', 'prfmig-po-a', 'prfmig-rm-1', 'RM 1', 100, 1, now()),
    ('prfmig-poi-a2', 'prfmig-poi-a2', 'prfmig-po-a', 'prfmig-rm-2', 'RM 2', 100, 1, now());
  INSERT INTO "purchase_receipts" ("id", "slug", "receipt_number", "po_id", "warehouse_id", "type", "receipt_date",
    "idempotency_key", "request_hash", "po_version", "created_by") VALUES
    ('prfmig-rc-a', 'prfmig-rc-a', 'PRFMIG-RC-A', 'prfmig-po-a', 'prfmig-wh-qc', 'RECEIPT', '2026-10-05', gen_random_uuid(), '${HASH}', 1, 'a@test.local');
  INSERT INTO "purchase_receipt_items" ("id", "slug", "receipt_id", "po_id", "po_item_id", "type", "qty", "created_by") VALUES
    ('prfmig-ri-a1', 'prfmig-ri-a1', 'prfmig-rc-a', 'prfmig-po-a', 'prfmig-poi-a1', 'RECEIPT', 60, 'a@test.local'),
    ('prfmig-ri-a2', 'prfmig-ri-a2', 'prfmig-rc-a', 'prfmig-po-a', 'prfmig-poi-a2', 'RECEIPT', 40, 'a@test.local');
  INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
    "delivery_note_number", "delivery_note_date", "status", "received_on", "receipt_id", "created_by", "created_by_id", "updated_at") VALUES
    ('${INC_A}', 'prfmig-inc-a', 'PRFMIG-INC-A', 'prfmig-po-a', 'prfmig-wh-qc', 'prfmig-wh-rm', 'SJ-1', '2026-10-04',
     'QUANTITY_CHECK', '2026-10-05', 'prfmig-rc-a', 'a@test.local', 'actor-1', now());
  INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "delivery_note_qty", "received_qty", "updated_at") VALUES
    ('${ITEM_A1}', 'prfmig-item-a1', '${INC_A}', 'prfmig-po-a', 'prfmig-poi-a1', 'prfmig-rm-1', 60, 60, now()),
    ('${ITEM_A2}', 'prfmig-item-a2', '${INC_A}', 'prfmig-po-a', 'prfmig-poi-a2', 'prfmig-rm-2', 40, 40, now());
  INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id", "stock_place",
    "destination_warehouse_id", "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "updated_at") VALUES
    ('${LOT_A1}', 'prfmig-lot-a1', 'PRFMIG-LOT-A1', '${INC_A}', '${ITEM_A1}', 'prfmig-poi-a1', 'prfmig-rm-1', 'prfmig-wh-qc', 'QC_WAREHOUSE', 'prfmig-wh-rm', 'prfmig-ri-a1', 60, 60, 60, now());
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

async function columnInfo(table: string, column: string): Promise<{ is_nullable: string; column_default: string | null }> {
  const { rows } = await client.query<{ is_nullable: string; column_default: string | null }>(
    `SELECT is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [table, column],
  );
  const row = rows[0];
  if (!row) throw new Error(`column ${table}.${column} is missing`);
  return row;
}

async function constraintDefinition(name: string): Promise<string | undefined> {
  const { rows } = await client.query<{ def: string }>(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = $1`, [name]);
  return rows[0]?.def;
}

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

describe(`Migrations ${FLOW_MIGRATION} and ${NULLABLE_MIGRATION}: files and catalog`, () => {
  test("both migrations exist in order", async () => {
    const names = (await readdir(MIGRATIONS_DIR)).filter((name) => /^\d{14}_/.test(name)).sort();
    expect(names).toContain(FLOW_MIGRATION);
    expect(names.indexOf(NULLABLE_MIGRATION)).toBeGreaterThan(names.indexOf(FLOW_MIGRATION));
  });

  test("the nullable migration only relaxes columns and rebuilds the two lot keys; it drops no index", async () => {
    const sql = await readFile(new URL(`${NULLABLE_MIGRATION}/migration.sql`, MIGRATIONS_DIR), "utf8");
    expect(sql).not.toMatch(/DROP INDEX/);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|UPDATE "/);
    const created = sql.indexOf(`CREATE UNIQUE INDEX "qc_incomings_id_qc_warehouse_id_key"`);
    const lotKey = sql.indexOf(`ADD CONSTRAINT "qc_lots_incoming_warehouses_fkey"`);
    expect(created).toBeGreaterThan(-1);
    expect(lotKey).toBeGreaterThan(created);
  });

  test("destinations are nullable and a new incoming has no destination_kind default (N6)", async () => {
    expect(await columnInfo("qc_incomings", "destination_warehouse_id")).toMatchObject({ is_nullable: "YES" });
    expect(await columnInfo("qc_incomings", "destination_kind")).toEqual({ is_nullable: "YES", column_default: null });
    expect(await columnInfo("qc_lots", "destination_warehouse_id")).toMatchObject({ is_nullable: "YES" });
    // The handover keeps its required destination and its RM default.
    expect(await columnInfo("qc_handovers", "destination_warehouse_id")).toMatchObject({ is_nullable: "NO" });
    expect(await columnInfo("qc_handovers", "destination_kind")).toEqual({ is_nullable: "NO", column_default: `'RM'::"QCDestinationKind"` });
  });

  test("the lot FK and the handover item FK use two columns (N6)", async () => {
    expect(await constraintDefinition("qc_lots_incoming_warehouses_fkey")).toBe(
      "FOREIGN KEY (incoming_id, qc_warehouse_id) REFERENCES qc_incomings(id, qc_warehouse_id) ON UPDATE CASCADE ON DELETE RESTRICT",
    );
    expect(await constraintDefinition("qc_handover_items_lot_warehouses_fkey")).toBe(
      "FOREIGN KEY (lot_id, source_warehouse_id) REFERENCES qc_lots(id, qc_warehouse_id) ON UPDATE CASCADE ON DELETE RESTRICT",
    );
  });

  test("coverage_rule and source_kind default to COUNT for new rows (N1)", async () => {
    expect((await columnInfo("qc_incomings", "coverage_rule")).column_default).toBe(`'COUNT'::"QCIncomingCoverageRule"`);
    expect((await columnInfo("purchase_receipt_quantity_corrections", "source_kind")).column_default).toBe(
      `'COUNT'::"PurchaseReceiptQuantityCorrectionSourceKind"`,
    );
  });

  test("the partial unique indexes of the contract migration survive the second migration", async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE 'prqc_reject_replace%'`,
    );
    const byName = Object.fromEntries(rows.map((row) => [row.indexname, row.indexdef]));
    expect(byName["prqc_reject_replace_one_per_followup"]).toContain(`WHERE (source_kind = 'REJECT_REPLACE'`);
    expect(byName["prqc_reject_replace_reversal_one_per_followup"]).toContain(`WHERE (source_kind = 'REJECT_REPLACE_REVERSAL'`);
  });
});

describe(`Migrations ${FLOW_MIGRATION} and ${NULLABLE_MIGRATION}: constraints`, () => {
  beforeAll(async () => {
    await client.query("BEGIN");
    await client.query(FIXTURE);
  });

  afterAll(async () => {
    await client.query("ROLLBACK");
  });

  test("a new incoming and its lot accept null destinations; the lot keeps its incoming (N6)", async () => {
    const incoming = (id: string, slug: string, warehouse: string) => `
      INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "delivery_note_number", "delivery_note_date",
        "created_by", "created_by_id", "updated_at")
      VALUES ('${id}', '${slug}', '${slug}', 'prfmig-po-a', '${warehouse}', 'SJ-N', '2026-10-06', 'a@test.local', 'actor-1', now())`;
    const second = "a0000000-0000-4000-8000-000000000002";
    expect(await sqlState(incoming(second, "prfmig-inc-null", "prfmig-wh-qc"))).toBeNull();
    const row = (await client.query<{ destination_warehouse_id: string | null; destination_kind: string | null; coverage_rule: string }>(
      `SELECT destination_warehouse_id, destination_kind, coverage_rule FROM "qc_incomings" WHERE id = '${second}'`,
    )).rows[0];
    expect(row).toEqual({ destination_warehouse_id: null, destination_kind: null, coverage_rule: "COUNT" });

    const lot = (slug: string, incomingId: string, qcWarehouse: string, destination: string | null, receiptItem: string) => `
      INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id", "stock_place",
        "destination_warehouse_id", "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "updated_at")
      VALUES (gen_random_uuid(), '${slug}', '${slug}', '${incomingId}', '${ITEM_A2}', 'prfmig-poi-a2', 'prfmig-rm-2', '${qcWarehouse}', 'QC_WAREHOUSE',
        ${destination ? `'${destination}'` : "NULL"}, '${receiptItem}', 40, 40, 40, now())`;
    // The incoming item belongs to the first incoming, so the item key rejects a lot of the second incoming.
    expect(await sqlState(lot("prfmig-lot-x1", second, "prfmig-wh-qc", null, "prfmig-ri-a2"))).toBe(FK_VIOLATION);
    // A lot in another QC warehouse than its incoming still fails the two-column lot key.
    expect(await sqlState(lot("prfmig-lot-x2", INC_A, "prfmig-wh-qc-2", null, "prfmig-ri-a2"))).toBe(FK_VIOLATION);
    // A null destination and a destination other than the incoming one are both accepted.
    expect(await sqlState(lot("prfmig-lot-a2", INC_A, "prfmig-wh-qc", null, "prfmig-ri-a2"))).toBeNull();
    await client.query(`UPDATE "qc_lots" SET destination_warehouse_id = 'prfmig-wh-rm-2' WHERE slug = 'prfmig-lot-a2'`);
  });

  test("a handover item for a lot with a null or other destination follows its handover destination (N6)", async () => {
    await client.query(`UPDATE "qc_lots" SET destination_warehouse_id = NULL WHERE id = '${LOT_A1}'`);
    await client.query(`INSERT INTO "qc_handovers" ("id", "slug", "handover_number", "status", "source_warehouse_id", "destination_warehouse_id",
      "occurred_on", "created_by", "created_by_id", "updated_at")
      VALUES ('${HANDOVER_1}', 'prfmig-ho-1', 'PRFMIG-HO-1', 'DRAFT', 'prfmig-wh-qc', 'prfmig-wh-rm-2', '2026-10-08', 'a@test.local', 'actor-1', now())`);
    const item = (slug: string, source: string, destination: string) => `
      INSERT INTO "qc_handover_items" ("id", "slug", "handover_id", "lot_id", "source_warehouse_id", "destination_warehouse_id", "qty", "updated_at")
      VALUES (gen_random_uuid(), '${slug}', '${HANDOVER_1}', '${LOT_A1}', '${source}', '${destination}', 5, now())`;
    // The item destination must equal its handover destination (handover key stays on three columns).
    expect(await sqlState(item("prfmig-hi-x1", "prfmig-wh-qc", "prfmig-wh-rm"))).toBe(FK_VIOLATION);
    // The item source must be the QC warehouse of the lot.
    expect(await sqlState(item("prfmig-hi-x2", "prfmig-wh-qc-2", "prfmig-wh-rm-2"))).toBe(FK_VIOLATION);
    expect(await sqlState(item("prfmig-hi-1", "prfmig-wh-qc", "prfmig-wh-rm-2"))).toBeNull();
    // The lot destination stays as history: the migration never copies the handover destination into it.
    const lot = (await client.query<{ destination_warehouse_id: string | null }>(
      `SELECT destination_warehouse_id FROM "qc_lots" WHERE id = '${LOT_A1}'`,
    )).rows[0];
    expect(lot?.destination_warehouse_id).toBeNull();
  });

  test("a reject follow-up keeps its status shape, quantity, and one row per decision and per PO key (N1)", async () => {
    const decision = (id: string, slug: string, lot: string) => `
      INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "reason", "posting_group_id",
        "occurred_on", "created_by", "created_by_id")
      VALUES ('${id}', '${slug}', '${INC_A}', '${lot}', 50, 10, 'Rusak', gen_random_uuid(), '2026-10-06', 'a@test.local', 'actor-1')`;
    await client.query(decision(DECISION_1, "prfmig-dec-1", LOT_A1));
    await client.query(decision(DECISION_2, "prfmig-dec-2", LOT_A1));

    const followup = (id: string, decisionId: string, columns: string, values: string, key = "gen_random_uuid()", qty = "10") => `
      INSERT INTO "purchase_reject_followups" ("id", "slug", "po_id", "po_item_id", "qc_lot_id", "qc_decision_id", "reject_qty",
        "idempotency_key", "request_hash", "updated_at"${columns})
      VALUES ('${id}', 'prfmig-${id.slice(-2)}', 'prfmig-po-a', 'prfmig-poi-a1', '${LOT_A1}', '${decisionId}', ${qty},
        ${key}, '${HASH}', now()${values})`;
    expect(await sqlState(followup("e0000000-0000-4000-8000-0000000000a0", DECISION_1, "", "", "gen_random_uuid()", "0"))).toBe(CHECK_VIOLATION);
    // PENDING carries no outcome, DONE needs every decision column, VOIDED needs its void columns.
    expect(await sqlState(followup("e0000000-0000-4000-8000-0000000000a1", DECISION_1, `, "outcome"`, `, 'REPLACE'`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(followup("e0000000-0000-4000-8000-0000000000a2", DECISION_1, `, "status"`, `, 'DONE'`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(followup("e0000000-0000-4000-8000-0000000000a3", DECISION_1, `, "status"`, `, 'VOIDED'`))).toBe(CHECK_VIOLATION);
    const done = `, "status", "outcome", "reason", "decided_by", "decided_at"`;
    const doneValues = `, 'DONE', 'CLOSE_SHORT', 'Supplier tutup', 'a@test.local', now()`;
    expect(await sqlState(followup("e0000000-0000-4000-8000-0000000000a4", DECISION_1, done, doneValues))).toBeNull();
    // One follow-up per decision.
    expect(await sqlState(followup("e0000000-0000-4000-8000-0000000000a5", DECISION_1, "", ""))).toBe(UNIQUE_VIOLATION);
    // One idempotency key per PO.
    const key = "'a0000000-0000-4000-8000-0000000000e1'";
    expect(await sqlState(followup(FOLLOWUP_1, DECISION_2, "", "", key))).toBeNull();
    await client.query(`DELETE FROM "purchase_reject_followups" WHERE id = '${FOLLOWUP_1}'`);
    await client.query(`INSERT INTO "purchase_reject_followups" ("id", "slug", "po_id", "po_item_id", "qc_lot_id", "qc_decision_id",
      "reject_qty", "idempotency_key", "request_hash", "updated_at")
      VALUES ('${FOLLOWUP_1}', 'prfmig-fu-1', 'prfmig-po-a', 'prfmig-poi-a1', '${LOT_A1}', '${DECISION_2}', 10, ${key}, '${HASH}', now())`);
    expect(await sqlState(followup("e0000000-0000-4000-8000-0000000000a6", DECISION_1, "", "", key))).toBe(UNIQUE_VIOLATION);
  });

  test("a quantity correction ties source_kind to its follow-up, one REPLACE and one REVERSAL per follow-up (N1)", async () => {
    const count = (id: string, slug: string) => `
      INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_delivery_note", "expected_qty", "previous_qty", "actual_qty",
        "delta_qty", "reason", "posting_group_id", "occurred_on", "created_by", "created_by_id")
      VALUES ('${id}', '${slug}', '${INC_A}', '${LOT_A1}', false, 60, 60, 58, -2, 'Kurang', gen_random_uuid(), '2026-10-05', 'a@test.local', 'actor-1')`;
    await client.query(count(COUNT_1, "prfmig-cnt-1"));
    await client.query(count(COUNT_2, "prfmig-cnt-2"));
    const correction = (slug: string, countId: string | null, kind: string, followup: string | null) => `
      INSERT INTO "purchase_receipt_quantity_corrections" ("id", "slug", "po_id", "po_item_id", "receipt_item_id", "count_id",
        "delta_qty", "occurred_on", "created_by", "source_kind", "reject_followup_id")
      VALUES (gen_random_uuid(), '${slug}', 'prfmig-po-a', 'prfmig-poi-a1', 'prfmig-ri-a1', ${countId ? `'${countId}'` : "NULL"}, -2, '2026-10-05',
        'a@test.local', '${kind}', ${followup ? `'${followup}'` : "NULL"})`;
    expect(await sqlState(correction("prfmig-q-x1", COUNT_1, "REJECT_REPLACE", null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("prfmig-q-x2", COUNT_1, "COUNT", FOLLOWUP_1))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("prfmig-q-1", null, "REJECT_REPLACE", FOLLOWUP_1))).toBeNull();
    expect(await sqlState(correction("prfmig-q-x3", null, "REJECT_REPLACE", FOLLOWUP_1))).toBe(UNIQUE_VIOLATION);
    expect(await sqlState(correction("prfmig-q-2", COUNT_2, "REJECT_REPLACE_REVERSAL", FOLLOWUP_1))).toBeNull();
  });

  test("a REJECT_REPLACE row has neither a count nor a correction reference; other kinds keep exactly one (REJECT_REPLACE_SOURCE)", async () => {
    // The previous test inserted COUNT_1 and a valid REJECT_REPLACE row (no references) for FOLLOWUP_1; its accept case is there.
    const row =(slug: string, countId: string | null, kind: string, followup: string | null) => `
      INSERT INTO "purchase_receipt_quantity_corrections" ("id", "slug", "po_id", "po_item_id", "receipt_item_id", "count_id",
        "delta_qty", "occurred_on", "created_by", "source_kind", "reject_followup_id")
      VALUES (gen_random_uuid(), '${slug}', 'prfmig-po-a', 'prfmig-poi-a1', 'prfmig-ri-a1', ${countId ? `'${countId}'` : "NULL"}, 30, '2026-10-05',
        'a@test.local', '${kind}', ${followup ? `'${followup}'` : "NULL"})`;
    expect(await sqlState(row("prfmig-s-1", COUNT_1, "REJECT_REPLACE", FOLLOWUP_1))).toBe(CHECK_VIOLATION);
    expect(await sqlState(row("prfmig-s-2", null, "COUNT", null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(row("prfmig-s-3", COUNT_1, "COUNT", null))).toBeNull();
  });
});

describe(`Migration ${FLOW_MIGRATION}: backfills on existing rows`, () => {
  // L021: the statements run on the real tables inside a transaction, which the last step rolls back.
  beforeAll(async () => {
    await client.query("BEGIN");
    await client.query(FIXTURE);
  });

  afterAll(async () => {
    await client.query("ROLLBACK");
  });

  test("existing incomings become LEGACY and only later incomings default to COUNT (BR12)", async () => {
    const sql = await readFile(new URL(`${FLOW_MIGRATION}/migration.sql`, MIGRATIONS_DIR), "utf8");
    const add = `"coverage_rule" "QCIncomingCoverageRule" NOT NULL DEFAULT 'LEGACY'`;
    expect(sql).toContain(add);
    expect(sql).toContain(`ALTER TABLE "qc_incomings" ALTER COLUMN "coverage_rule" SET DEFAULT 'COUNT'`);
    // Replay the two statements on a table that already holds the fixture incoming.
    await client.query(`ALTER TABLE "qc_incomings" DROP COLUMN "coverage_rule"`);
    await client.query(`ALTER TABLE "qc_incomings" ADD COLUMN ${add}`);
    await client.query(`ALTER TABLE "qc_incomings" ALTER COLUMN "coverage_rule" SET DEFAULT 'COUNT'`);
    const existing = (await client.query<{ coverage_rule: string }>(`SELECT coverage_rule FROM "qc_incomings" WHERE id = '${INC_A}'`)).rows[0];
    expect(existing?.coverage_rule).toBe("LEGACY");
    await client.query(`INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "delivery_note_number", "delivery_note_date",
      "created_by", "created_by_id", "updated_at")
      VALUES (gen_random_uuid(), 'prfmig-inc-new', 'PRFMIG-INC-NEW', 'prfmig-po-a', 'prfmig-wh-qc', 'SJ-N', '2026-10-06', 'a@test.local', 'actor-1', now())`);
    const created = (await client.query<{ coverage_rule: string }>(`SELECT coverage_rule FROM "qc_incomings" WHERE slug = 'prfmig-inc-new'`)).rows[0];
    expect(created?.coverage_rule).toBe("COUNT");
  });

  test("existing quantity corrections read as COUNT with no follow-up (N1)", async () => {
    const sql = await readFile(new URL(`${FLOW_MIGRATION}/migration.sql`, MIGRATIONS_DIR), "utf8");
    const add = `"source_kind" "PurchaseReceiptQuantityCorrectionSourceKind" NOT NULL DEFAULT 'COUNT'`;
    expect(sql).toContain(add);
    await client.query(`INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_delivery_note", "expected_qty", "previous_qty", "actual_qty",
      "delta_qty", "reason", "posting_group_id", "occurred_on", "created_by", "created_by_id")
      VALUES ('${COUNT_1}', 'prfmig-cnt-b', '${INC_A}', '${LOT_A1}', false, 60, 60, 58, -2, 'Kurang', gen_random_uuid(), '2026-10-05', 'a@test.local', 'actor-1')`);
    await client.query(`INSERT INTO "purchase_receipt_quantity_corrections" ("id", "slug", "po_id", "po_item_id", "receipt_item_id", "count_id",
      "delta_qty", "occurred_on", "created_by")
      VALUES (gen_random_uuid(), 'prfmig-q-old', 'prfmig-po-a', 'prfmig-poi-a1', 'prfmig-ri-a1', '${COUNT_1}', -2, '2026-10-05', 'a@test.local')`);
    // Drop the column with the constraint and the partial indexes that use it, then replay the migration statement.
    await client.query(`ALTER TABLE "purchase_receipt_quantity_corrections" DROP COLUMN "source_kind"`);
    await client.query(`ALTER TABLE "purchase_receipt_quantity_corrections" ADD COLUMN ${add}`);
    const old = (await client.query<{ source_kind: string; reject_followup_id: string | null }>(
      `SELECT source_kind, reject_followup_id FROM "purchase_receipt_quantity_corrections" WHERE slug = 'prfmig-q-old'`,
    )).rows[0];
    expect(old).toEqual({ source_kind: "COUNT", reject_followup_id: null });
  });
});
