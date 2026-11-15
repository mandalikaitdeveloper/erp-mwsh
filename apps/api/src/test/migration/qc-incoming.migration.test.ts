import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/qc-incoming.migration.test.ts
// Part 1 reads the catalog of the migrated public schema.
// Part 2 writes fixtures into the migrated public schema inside one transaction, then rolls back.
const MIGRATION_NAME = "20261019090000_qc_incoming";
const MIGRATIONS_DIR = new URL("../../../prisma/migrations/", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

const UNIQUE_VIOLATION = "23505";
const FK_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
// An ON DELETE RESTRICT block reports 23001 from PostgreSQL 17 and 23503 before it (CI runs 16).
// The catalog check in the RESTRICT test proves the action itself on every version.
const RESTRICT_VIOLATIONS: readonly (string | null)[] = ["23001", FK_VIOLATION];
const HASH = "a".repeat(64);

const QC_TABLES = [
  "purchase_receipt_quantity_corrections",
  "qc_approvals",
  "qc_attachments",
  "qc_audit_events",
  "qc_counts",
  "qc_decisions",
  "qc_handover_items",
  "qc_handovers",
  "qc_incoming_corrections",
  "qc_incoming_items",
  "qc_incomings",
  "qc_issue_corrections",
  "qc_issue_items",
  "qc_issues",
  "qc_loan_settlements",
  "qc_lots",
  "qc_returns",
];

const QC_ENUMS: Record<string, string[]> = {
  QCApprovalDecision: ["APPROVED", "REJECTED"],
  QCApprovalStage: ["QC", "RM"],
  QCAttachmentOwnerType: ["INCOMING", "ISSUE", "HANDOVER"],
  QCHandoverStatus: ["DRAFT", "PENDING_QC_APPROVAL", "PENDING_RM_APPROVAL", "APPROVED", "RECEIVED", "REJECTED", "CANCELLED", "REVERSED"],
  QCIncomingCorrectionKind: ["RECEIVE", "COUNT", "DECISION"],
  QCIncomingStatus: ["AWAITING_RECEIPT", "QUANTITY_CHECK", "QUALITY_CHECK", "INSPECTION_COMPLETED", "CANCELLED"],
  QCIssueCorrectionKind: ["ISSUE", "RETURN", "SETTLEMENT"],
  QCIssuePurpose: ["SAMPLING", "CUSTOMS", "OTHER"],
  QCIssueStatus: ["POSTED", "PARTIALLY_RETURNED", "RETURNED", "SETTLED", "REVERSED"],
  QCIssueType: ["CONSUMPTION", "LOAN"],
};

// Fixed ids for the transactional fixture (rolled back at the end).
const INC_A = "a0000000-0000-4000-8000-000000000001";
const INC_A2 = "a0000000-0000-4000-8000-000000000002";
const ITEM_A1 = "b0000000-0000-4000-8000-000000000001";
const ITEM_A2 = "b0000000-0000-4000-8000-000000000002";
const LOT_A1 = "c0000000-0000-4000-8000-000000000001";
const LOT_A2 = "c0000000-0000-4000-8000-000000000002";
const COUNT_A1 = "d0000000-0000-4000-8000-000000000001";
const DECISION_A2 = "d0000000-0000-4000-8000-000000000002";
const ISSUE_1 = "e0000000-0000-4000-8000-000000000001";
const ISSUE_ITEM_1 = "e0000000-0000-4000-8000-000000000002";
const RETURN_1 = "e0000000-0000-4000-8000-000000000003";
const HANDOVER_1 = "f0000000-0000-4000-8000-000000000001";

const FIXTURE = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('qcmig-wh-qc', 'qcmig-wh-qc', 'QC 1', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now()),
    ('qcmig-wh-qc-2', 'qcmig-wh-qc-2', 'QC 2', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now()),
    ('qcmig-wh-rm', 'qcmig-wh-rm', 'RM 1', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now()),
    ('qcmig-wh-rm-2', 'qcmig-wh-rm-2', 'RM 2', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990001, 'QCMIG-S', 'QC Mig', 'qcmig-s', now());
  -- Item master FK graph: purchase_order_items.rm_id references items (IM15); these items carry the RM role.
  INSERT INTO "items" ("id", "sku", "slug", "name", "updated_at") VALUES ('qcmig-rm-1', 'qcmig-rm-1', 'qcmig-rm-1', 'RM 1', now()),
    ('qcmig-rm-2', 'qcmig-rm-2', 'qcmig-rm-2', 'RM 2', now()), ('qcmig-rm-3', 'qcmig-rm-3', 'qcmig-rm-3', 'RM 3', now());
  INSERT INTO "raw_material_details" ("item_id", "updated_at") VALUES ('qcmig-rm-1', now()), ('qcmig-rm-2', now()), ('qcmig-rm-3', now());
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('qcmig-po-a', 'qcmig-po-a', 990001, 'qcmig-wh-rm', 'MANUAL', 'PARTIALLY_RECEIVED', 'IDR', 1, '2026-10-01', 0, 0, 0, 0, 'a@test.local', 'a@test.local', now()),
    ('qcmig-po-b', 'qcmig-po-b', 990001, 'qcmig-wh-rm', 'MANUAL', 'PARTIALLY_RECEIVED', 'IDR', 1, '2026-10-01', 0, 0, 0, 0, 'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_order_items" ("id", "slug", "po_id", "rm_id", "rm_name_snapshot", "ordered_qty", "unit_price", "updated_at") VALUES
    ('qcmig-poi-a1', 'qcmig-poi-a1', 'qcmig-po-a', 'qcmig-rm-1', 'RM 1', 100, 1, now()),
    ('qcmig-poi-a2', 'qcmig-poi-a2', 'qcmig-po-a', 'qcmig-rm-2', 'RM 2', 100, 1, now()),
    ('qcmig-poi-a3', 'qcmig-poi-a3', 'qcmig-po-a', 'qcmig-rm-3', 'RM 3', 100, 1, now()),
    ('qcmig-poi-b1', 'qcmig-poi-b1', 'qcmig-po-b', 'qcmig-rm-1', 'RM 1', 100, 1, now());
  INSERT INTO "purchase_receipts" ("id", "slug", "receipt_number", "po_id", "warehouse_id", "type", "receipt_date",
    "idempotency_key", "request_hash", "po_version", "created_by") VALUES
    ('qcmig-rc-a', 'qcmig-rc-a', 'QCMIG-RC-A', 'qcmig-po-a', 'qcmig-wh-qc', 'RECEIPT', '2026-10-05', gen_random_uuid(), '${HASH}', 1, 'a@test.local'),
    ('qcmig-rc-a2', 'qcmig-rc-a2', 'QCMIG-RC-A2', 'qcmig-po-a', 'qcmig-wh-qc', 'RECEIPT', '2026-10-06', gen_random_uuid(), '${HASH}', 1, 'a@test.local'),
    ('qcmig-rc-b', 'qcmig-rc-b', 'QCMIG-RC-B', 'qcmig-po-b', 'qcmig-wh-qc', 'RECEIPT', '2026-10-05', gen_random_uuid(), '${HASH}', 1, 'a@test.local');
  INSERT INTO "purchase_receipt_items" ("id", "slug", "receipt_id", "po_id", "po_item_id", "type", "qty", "created_by") VALUES
    ('qcmig-ri-a1', 'qcmig-ri-a1', 'qcmig-rc-a', 'qcmig-po-a', 'qcmig-poi-a1', 'RECEIPT', 60, 'a@test.local'),
    ('qcmig-ri-a1b', 'qcmig-ri-a1b', 'qcmig-rc-a', 'qcmig-po-a', 'qcmig-poi-a1', 'RECEIPT', 10, 'a@test.local'),
    ('qcmig-ri-a2', 'qcmig-ri-a2', 'qcmig-rc-a', 'qcmig-po-a', 'qcmig-poi-a2', 'RECEIPT', 40, 'a@test.local'),
    ('qcmig-ri-a2b', 'qcmig-ri-a2b', 'qcmig-rc-a', 'qcmig-po-a', 'qcmig-poi-a2', 'RECEIPT', 5, 'a@test.local'),
    ('qcmig-ri-b1', 'qcmig-ri-b1', 'qcmig-rc-b', 'qcmig-po-b', 'qcmig-poi-b1', 'RECEIPT', 50, 'a@test.local');

  INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
    "sj_number", "sj_date", "status", "received_on", "receipt_id", "created_by", "created_by_id", "updated_at") VALUES
    ('${INC_A}', 'qcmig-inc-a', 'QCMIG-INC-A', 'qcmig-po-a', 'qcmig-wh-qc', 'qcmig-wh-rm', 'SJ-1', '2026-10-04',
     'QUANTITY_CHECK', '2026-10-05', 'qcmig-rc-a', 'a@test.local', 'actor-1', now());
  INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "sj_qty", "received_qty", "updated_at") VALUES
    ('${ITEM_A1}', 'qcmig-item-a1', '${INC_A}', 'qcmig-po-a', 'qcmig-poi-a1', 'qcmig-rm-1', 70, 70, now()),
    ('${ITEM_A2}', 'qcmig-item-a2', '${INC_A}', 'qcmig-po-a', 'qcmig-poi-a2', 'qcmig-rm-2', 40, 40, now());
  INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id",
    "destination_warehouse_id", "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "updated_at") VALUES
    ('${LOT_A1}', 'qcmig-lot-a1', 'QCMIG-LOT-A1', '${INC_A}', '${ITEM_A1}', 'qcmig-poi-a1', 'qcmig-rm-1', 'qcmig-wh-qc', 'qcmig-wh-rm', 'qcmig-ri-a1', 60, 60, 60, now()),
    ('${LOT_A2}', 'qcmig-lot-a2', 'QCMIG-LOT-A2', '${INC_A}', '${ITEM_A2}', 'qcmig-poi-a2', 'qcmig-rm-2', 'qcmig-wh-qc', 'qcmig-wh-rm', 'qcmig-ri-a2', 40, 40, 40, now());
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

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

describe(`Migration ${MIGRATION_NAME}: files and catalog`, () => {
  test("the migration exists and sorts after every earlier migration", async () => {
    const names = (await readdir(MIGRATIONS_DIR)).filter((name) => /^\d{14}_/.test(name)).sort();
    expect(names).toContain(MIGRATION_NAME);
    expect(names.indexOf(MIGRATION_NAME)).toBeGreaterThan(names.indexOf("20261016130000_position_name_index"));
    expect(names.indexOf(MIGRATION_NAME)).toBeLessThan(names.indexOf("20261019110000_qc_list_indexes"));
  });

  test("every QC table exists", async () => {
    const rows = (await client.query<{ name: string }>(`
      SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = ANY($1::text[]) ORDER BY table_name`, [QC_TABLES])).rows;
    expect(rows.map((row) => row.name)).toEqual(QC_TABLES);
  });

  test("QC enum types carry the contract values in order", async () => {
    const rows = (await client.query<{ name: string; label: string }>(`
      SELECT t.typname AS name, e.enumlabel AS label FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE t.typname = ANY($1::text[]) ORDER BY t.typname, e.enumsortorder`, [Object.keys(QC_ENUMS)])).rows;
    const actual: Record<string, string[]> = {};
    for (const row of rows) (actual[row.name] ??= []).push(row.label);
    expect(actual).toEqual(QC_ENUMS);
  });

  test("list, lookup, idempotency, and allocation columns have indexes", async () => {
    const rows = (await client.query<{ tablename: string; indexdef: string }>(`
      SELECT tablename, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = ANY($1::text[])`, [QC_TABLES])).rows;
    const has = (table: string, prefix: string) =>
      rows.some((row) => row.tablename === table && row.indexdef.includes(prefix));
    expect(has("qc_incomings", "(status, created_at")).toBe(true);
    expect(has("qc_incomings", "(qc_warehouse_id, created_at")).toBe(true);
    expect(has("qc_incomings", "(po_id, created_at")).toBe(true);
    expect(has("qc_incomings", "gin (incoming_number gin_trgm_ops)")).toBe(true);
    expect(has("qc_incoming_items", "(po_item_id")).toBe(true);
    expect(has("qc_lots", "(incoming_item_id")).toBe(true);
    expect(has("qc_lots", "(supplier_batch")).toBe(true);
    expect(has("qc_lots", "(qc_warehouse_id, rm_id")).toBe(true);
    expect(has("qc_issues", "(type, status, created_at")).toBe(true);
    expect(has("qc_issues", "(recipient_name")).toBe(true);
    expect(has("qc_issues", "(due_date")).toBe(true);
    expect(has("qc_issue_items", "(lot_id")).toBe(true);
    expect(has("qc_handovers", "(status, created_at")).toBe(true);
    expect(has("qc_handovers", "(source_warehouse_id, created_at")).toBe(true);
    expect(has("qc_handovers", "(destination_warehouse_id, created_at")).toBe(true);
    expect(has("qc_handover_items", "(lot_id")).toBe(true);
    expect(has("qc_approvals", "UNIQUE INDEX qc_approvals_handover_id_revision_stage_key")).toBe(true);
    expect(has("qc_audit_events", "UNIQUE INDEX qc_audit_events_idempotency_scope_idempotency_key_key")).toBe(true);
    expect(has("purchase_receipt_quantity_corrections", "(po_item_id")).toBe(true);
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

  test("Incoming items and lots reject a PO, item, RM, or warehouse from another document (QC-02)", async () => {
    // Incoming item from PO B on an Incoming of PO A.
    expect(await sqlState(`INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "sj_qty", "updated_at")
      VALUES (gen_random_uuid(), 'x-1', '${INC_A}', 'qcmig-po-a', 'qcmig-poi-b1', 'qcmig-rm-1', 5, now())`)).toBe(FK_VIOLATION);
    // Incoming item with an RM that is not the RM of the PO item.
    expect(await sqlState(`INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "sj_qty", "updated_at")
      VALUES (gen_random_uuid(), 'x-2', '${INC_A}', 'qcmig-po-a', 'qcmig-poi-a3', 'qcmig-rm-1', 5, now())`)).toBe(FK_VIOLATION);
    // A second Incoming item for the same PO item.
    expect(await sqlState(`INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "sj_qty", "updated_at")
      VALUES (gen_random_uuid(), 'x-3', '${INC_A}', 'qcmig-po-a', 'qcmig-poi-a1', 'qcmig-rm-1', 5, now())`)).toBe(UNIQUE_VIOLATION);
    // Lot whose PO item is not the PO item of its Incoming item.
    const lot = (slug: string, values: { item?: string; poItem?: string; rm?: string; qc?: string; dest?: string; receiptItem?: string }) => `
      INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id",
        "destination_warehouse_id", "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "updated_at")
      VALUES (gen_random_uuid(), '${slug}', '${slug}', '${INC_A}', '${values.item ?? ITEM_A1}', '${values.poItem ?? "qcmig-poi-a1"}',
        '${values.rm ?? "qcmig-rm-1"}', '${values.qc ?? "qcmig-wh-qc"}', '${values.dest ?? "qcmig-wh-rm"}',
        '${values.receiptItem ?? "qcmig-ri-a1b"}', 10, 10, 10, now())`;
    expect(await sqlState(lot("lot-x1", { poItem: "qcmig-poi-a2", rm: "qcmig-rm-2" }))).toBe(FK_VIOLATION);
    // Lot in a QC warehouse that is not the QC warehouse of its Incoming.
    expect(await sqlState(lot("lot-x2", { qc: "qcmig-wh-qc-2" }))).toBe(FK_VIOLATION);
    // Lot with a destination that is not the destination of its Incoming.
    expect(await sqlState(lot("lot-x3", { dest: "qcmig-wh-rm-2" }))).toBe(FK_VIOLATION);
    // Lot linked to a receipt item of another PO item.
    expect(await sqlState(lot("lot-x4", { receiptItem: "qcmig-ri-a2b" }))).toBe(FK_VIOLATION);
    // Two lots cannot share one receipt item.
    expect(await sqlState(lot("lot-x5", { receiptItem: "qcmig-ri-a1" }))).toBe(UNIQUE_VIOLATION);
    // A second lot of the same item with its own receipt item is accepted (another supplier batch).
    expect(await sqlState(lot("lot-ok", {}))).toBeNull();
  });

  test("an Incoming links one receipt of its own PO and follows the receipt order", async () => {
    const incoming = (id: string, slug: string, status: string, receipt: string | null, receivedOn: string | null) => `
      INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
        "sj_number", "sj_date", "status", "received_on", "receipt_id", "created_by", "created_by_id", "updated_at")
      VALUES ('${id}', '${slug}', '${slug}', 'qcmig-po-a', 'qcmig-wh-qc', 'qcmig-wh-rm', 'SJ-2', '2026-10-04', '${status}',
        ${receivedOn ? `'${receivedOn}'` : "NULL"}, ${receipt ? `'${receipt}'` : "NULL"}, 'a@test.local', 'actor-1', now())`;
    // Receipt of another PO.
    expect(await sqlState(incoming(INC_A2, "inc-x1", "QUANTITY_CHECK", "qcmig-rc-b", "2026-10-05"))).toBe(FK_VIOLATION);
    // One receipt cannot belong to two Incoming documents.
    expect(await sqlState(incoming(INC_A2, "inc-x2", "QUANTITY_CHECK", "qcmig-rc-a", "2026-10-05"))).toBe(UNIQUE_VIOLATION);
    // A received state needs the receipt and received_on; AWAITING_RECEIPT has no receipt.
    expect(await sqlState(incoming(INC_A2, "inc-x3", "QUANTITY_CHECK", null, null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(incoming(INC_A2, "inc-x4", "AWAITING_RECEIPT", "qcmig-rc-a2", "2026-10-06"))).toBe(CHECK_VIOLATION);
    // received_on cannot be before sj_date.
    expect(await sqlState(incoming(INC_A2, "inc-x5", "QUANTITY_CHECK", "qcmig-rc-a2", "2026-10-03"))).toBe(CHECK_VIOLATION);
    // CANCELLED needs a reason; the QC warehouse cannot be the destination.
    expect(await sqlState(incoming(INC_A2, "inc-x6", "CANCELLED", null, null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(`INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
      "sj_number", "sj_date", "created_by", "created_by_id", "updated_at")
      VALUES ('${INC_A2}', 'inc-x7', 'inc-x7', 'qcmig-po-a', 'qcmig-wh-rm', 'qcmig-wh-rm', 'SJ-2', '2026-10-04', 'a@test.local', 'actor-1', now())`)).toBe(CHECK_VIOLATION);
    expect(await sqlState(incoming(INC_A2, "inc-ok", "AWAITING_RECEIPT", null, null))).toBeNull();
    // Item quantities and the allocation stay positive or zero.
    expect(await sqlState(`INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "sj_qty", "allocated_qty", "updated_at")
      VALUES (gen_random_uuid(), 'x-alloc', '${INC_A2}', 'qcmig-po-a', 'qcmig-poi-a1', 'qcmig-rm-1', 5, -1, now())`)).toBe(CHECK_VIOLATION);
    expect(await sqlState(`INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "sj_qty", "updated_at")
      VALUES (gen_random_uuid(), 'x-sj', '${INC_A2}', 'qcmig-po-a', 'qcmig-poi-a1', 'qcmig-rm-1', 0, now())`)).toBe(CHECK_VIOLATION);
  });

  test("lot balances stay nonnegative and reconcile with the accepted quantity (QC-09, QC-21)", async () => {
    expect(await sqlState(`UPDATE "qc_lots" SET hold_qty = -1, accepted_qty = -1 WHERE id = '${LOT_A1}'`)).toBe(CHECK_VIOLATION);
    // GOOD + HOLD + REJECT + permanent issue + outstanding loan + handed over = accepted.
    expect(await sqlState(`UPDATE "qc_lots" SET hold_qty = 50 WHERE id = '${LOT_A1}'`)).toBe(CHECK_VIOLATION);
    expect(await sqlState(`UPDATE "qc_lots" SET hold_qty = 5, good_qty = 40, reject_qty = 10, issued_permanent_qty = 3,
      loan_outstanding_qty = 2 WHERE id = '${LOT_A1}'`)).toBeNull();
    // Active handover allocation cannot exceed GOOD (QC-14).
    expect(await sqlState(`UPDATE "qc_lots" SET allocated_good_qty = 41 WHERE id = '${LOT_A1}'`)).toBe(CHECK_VIOLATION);
    expect(await sqlState(`UPDATE "qc_lots" SET allocated_good_qty = 40 WHERE id = '${LOT_A1}'`)).toBeNull();
    // A count of zero empties the lot; version stays positive.
    expect(await sqlState(`UPDATE "qc_lots" SET version = 0 WHERE id = '${LOT_A2}'`)).toBe(CHECK_VIOLATION);
    expect(await sqlState(`UPDATE "qc_lots" SET hold_qty = 0, accepted_qty = 0 WHERE id = '${LOT_A2}'`)).toBeNull();
    await client.query(`UPDATE "qc_lots" SET hold_qty = 60, good_qty = 0, reject_qty = 0, issued_permanent_qty = 0,
      loan_outstanding_qty = 0, allocated_good_qty = 0, accepted_qty = 60 WHERE id = '${LOT_A1}'`);
    await client.query(`UPDATE "qc_lots" SET hold_qty = 40, accepted_qty = 40 WHERE id = '${LOT_A2}'`);
  });

  test("counts and receipt quantity corrections record one immutable delta per source (QC-05)", async () => {
    const count = (id: string, slug: string, values: { lot?: string; incoming?: string; matches: boolean; actual: number; delta: number; reason?: string; group?: boolean }) => `
      INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_sj", "expected_qty", "previous_qty", "actual_qty",
        "delta_qty", "reason", "posting_group_id", "occurred_on", "created_by", "created_by_id")
      VALUES ('${id}', '${slug}', '${values.incoming ?? INC_A}', '${values.lot ?? LOT_A1}', ${values.matches}, 60, 60, ${values.actual},
        ${values.delta}, ${values.reason ? `'${values.reason}'` : "NULL"}, ${values.group ? "gen_random_uuid()" : "NULL"},
        '2026-10-05', 'a@test.local', 'actor-1')`;
    // A lot of another Incoming.
    expect(await sqlState(count(COUNT_A1, "cnt-x1", { incoming: INC_A2, matches: true, actual: 60, delta: 0 }))).toBe(FK_VIOLATION);
    // matches_sj needs actual = expected; a difference needs a reason; delta = actual - previous.
    expect(await sqlState(count(COUNT_A1, "cnt-x2", { matches: true, actual: 58, delta: -2, group: true }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(count(COUNT_A1, "cnt-x3", { matches: false, actual: 58, delta: -2, group: true }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(count(COUNT_A1, "cnt-x4", { matches: false, actual: 58, delta: -1, reason: "Kurang", group: true }))).toBe(CHECK_VIOLATION);
    // A nonzero delta posts stock; a zero delta does not.
    expect(await sqlState(count(COUNT_A1, "cnt-x5", { matches: false, actual: 58, delta: -2, reason: "Kurang" }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(count(COUNT_A1, "cnt-x6", { matches: true, actual: 60, delta: 0, group: true }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(count(COUNT_A1, "cnt-1", { matches: false, actual: 58, delta: -2, reason: "Kurang", group: true }))).toBeNull();
    // Actual zero is a valid count result.
    expect(await sqlState(`INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_sj", "expected_qty", "previous_qty",
      "actual_qty", "delta_qty", "reason", "posting_group_id", "occurred_on", "created_by", "created_by_id")
      VALUES (gen_random_uuid(), 'cnt-zero', '${INC_A}', '${LOT_A2}', false, 40, 40, 0, -40, 'Habis', gen_random_uuid(),
      '2026-10-05', 'a@test.local', 'actor-1')`)).toBeNull();

    const correction = (slug: string, values: { delta: number; count?: string | null; correction?: string | null; reversalOf?: string | null; receiptItem?: string; poItem?: string }) => `
      INSERT INTO "purchase_receipt_quantity_corrections" ("id", "slug", "po_id", "po_item_id", "receipt_item_id", "count_id",
        "incoming_correction_id", "reversal_of_id", "delta_qty", "occurred_on", "created_by")
      VALUES (gen_random_uuid(), '${slug}', 'qcmig-po-a', '${values.poItem ?? "qcmig-poi-a1"}', '${values.receiptItem ?? "qcmig-ri-a1"}',
        ${values.count ? `'${values.count}'` : "NULL"}, ${values.correction ? `'${values.correction}'` : "NULL"},
        ${values.reversalOf ? `'${values.reversalOf}'` : "NULL"}, ${values.delta}, '2026-10-05', 'a@test.local')`;
    expect(await sqlState(correction("prqc-x1", { delta: 0, count: COUNT_A1 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("prqc-x2", { delta: -2 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("prqc-x3", { delta: -2, count: COUNT_A1, receiptItem: "qcmig-ri-a2" }))).toBe(FK_VIOLATION);
    expect(await sqlState(correction("prqc-1", { delta: -2, count: COUNT_A1 }))).toBeNull();
    expect(await sqlState(correction("prqc-x4", { delta: -2, count: COUNT_A1 }))).toBe(UNIQUE_VIOLATION);
  });

  test("an Incoming correction reverses exactly one source event once", async () => {
    await client.query(`INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "reason",
      "posting_group_id", "occurred_on", "created_by", "created_by_id")
      VALUES ('${DECISION_A2}', 'dec-1', '${INC_A}', '${LOT_A2}', 30, 10, 'Rusak', gen_random_uuid(), '2026-10-06', 'a@test.local', 'actor-1')`);
    const correction = (slug: string, kind: string, values: { lot?: string; count?: string; decision?: string; reversalItem?: string }) => `
      INSERT INTO "qc_incoming_corrections" ("id", "slug", "incoming_id", "kind", "lot_id", "count_id", "decision_id",
        "reversal_receipt_item_id", "reason", "occurred_on", "created_by", "created_by_id")
      VALUES (gen_random_uuid(), '${slug}', '${INC_A}', '${kind}', ${values.lot ? `'${values.lot}'` : "NULL"},
        ${values.count ? `'${values.count}'` : "NULL"}, ${values.decision ? `'${values.decision}'` : "NULL"},
        ${values.reversalItem ? `'${values.reversalItem}'` : "NULL"}, 'Salah input', '2026-10-06', 'a@test.local', 'actor-1')`;
    expect(await sqlState(correction("cor-x1", "COUNT", { lot: LOT_A1 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("cor-x2", "COUNT", { count: COUNT_A1, decision: DECISION_A2 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("cor-x3", "RECEIVE", { lot: LOT_A1 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("cor-1", "COUNT", { count: COUNT_A1 }))).toBeNull();
    expect(await sqlState(correction("cor-x4", "COUNT", { count: COUNT_A1 }))).toBe(UNIQUE_VIOLATION);
    expect(await sqlState(correction("cor-2", "DECISION", { decision: DECISION_A2 }))).toBeNull();
    expect(await sqlState(correction("cor-x5", "DECISION", { decision: DECISION_A2 }))).toBe(UNIQUE_VIOLATION);
    // Decisions need a positive total and a reason for REJECT.
    const decision = (slug: string, good: number, reject: number, reason: string | null) => `
      INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "reason", "posting_group_id",
        "occurred_on", "created_by", "created_by_id")
      VALUES (gen_random_uuid(), '${slug}', '${INC_A}', '${LOT_A1}', ${good}, ${reject}, ${reason ? `'${reason}'` : "NULL"},
        gen_random_uuid(), '2026-10-06', 'a@test.local', 'actor-1')`;
    expect(await sqlState(decision("dec-x1", 0, 0, null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(decision("dec-x2", 0, 5, null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(decision("dec-x3", -1, 5, "Rusak"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(decision("dec-ok", 5, 0, null))).toBeNull();
  });

  test("Goods Issue items, returns, and corrections keep the lot source and the loan totals", async () => {
    const issue = (slug: string, values: { type: string; purpose?: string; detail?: string | null; due?: string | null; reason?: string | null; status?: string }) => `
      INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "purpose_detail", "status", "qc_warehouse_id",
        "occurred_on", "recipient_name", "due_date", "reason", "created_by", "created_by_id", "updated_at")
      VALUES (gen_random_uuid(), '${slug}', '${slug}', '${values.type}', '${values.purpose ?? "SAMPLING"}',
        ${values.detail ? `'${values.detail}'` : "NULL"}, '${values.status ?? "POSTED"}', 'qcmig-wh-qc', '2026-10-06', 'Lab',
        ${values.due ? `'${values.due}'` : "NULL"}, ${values.reason ? `'${values.reason}'` : "NULL"}, 'a@test.local', 'actor-1', now())`;
    expect(await sqlState(issue("iss-x1", { type: "CONSUMPTION", due: "2026-10-10", reason: "Sampel" }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(issue("iss-x2", { type: "CONSUMPTION" }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(issue("iss-x3", { type: "LOAN", purpose: "OTHER" }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(issue("iss-x4", { type: "LOAN", due: "2026-10-01" }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(issue("iss-x5", { type: "CONSUMPTION", reason: "Sampel", status: "RETURNED" }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(issue("iss-x6", { type: "LOAN", status: "REVERSED" }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(issue("iss-ok", { type: "CONSUMPTION", purpose: "OTHER", detail: "Uji kemasan", reason: "Sampel" }))).toBeNull();
    await client.query(`INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "qc_warehouse_id", "occurred_on",
      "recipient_name", "due_date", "created_by", "created_by_id", "updated_at")
      VALUES ('${ISSUE_1}', 'iss-1', 'ISS-1', 'LOAN', 'CUSTOMS', 'qcmig-wh-qc', '2026-10-06', 'Bea Cukai', '2026-10-20', 'a@test.local', 'actor-1', now())`);

    const item = (id: string, slug: string, values: { lot?: string; warehouse?: string; issued: number; returned?: number; settled?: number; condition?: string }) => `
      INSERT INTO "qc_issue_items" ("id", "slug", "issue_id", "lot_id", "qc_warehouse_id", "source_condition", "issued_qty",
        "returned_qty", "settled_qty", "updated_at")
      VALUES ('${id}', '${slug}', '${ISSUE_1}', '${values.lot ?? LOT_A1}', '${values.warehouse ?? "qcmig-wh-qc"}',
        '${values.condition ?? "HOLD"}', ${values.issued}, ${values.returned ?? 0}, ${values.settled ?? 0}, now())`;
    // A lot in another QC warehouse cannot be issued from this document (QC-14).
    expect(await sqlState(item(ISSUE_ITEM_1, "ii-x1", { warehouse: "qcmig-wh-qc-2", issued: 2 }))).toBe(FK_VIOLATION);
    expect(await sqlState(item(ISSUE_ITEM_1, "ii-x2", { issued: 0 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(item(ISSUE_ITEM_1, "ii-x3", { issued: 5, returned: 3, settled: 3 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(item(ISSUE_ITEM_1, "ii-1", { issued: 5, returned: 2, settled: 1 }))).toBeNull();
    expect(await sqlState(item(crypto.randomUUID(), "ii-x4", { issued: 1 }))).toBe(UNIQUE_VIOLATION);

    expect(await sqlState(`INSERT INTO "qc_returns" ("id", "slug", "issue_id", "issue_item_id", "qty", "posting_group_id",
      "occurred_on", "created_by", "created_by_id") VALUES ('${RETURN_1}', 'ret-1', '${ISSUE_1}', '${ISSUE_ITEM_1}', 2,
      gen_random_uuid(), '2026-10-07', 'a@test.local', 'actor-1')`)).toBeNull();
    expect(await sqlState(`INSERT INTO "qc_returns" ("id", "slug", "issue_id", "issue_item_id", "qty", "posting_group_id",
      "occurred_on", "created_by", "created_by_id") VALUES (gen_random_uuid(), 'ret-x1', '${ISSUE_1}', '${ISSUE_ITEM_1}', 0,
      gen_random_uuid(), '2026-10-07', 'a@test.local', 'actor-1')`)).toBe(CHECK_VIOLATION);
    expect(await sqlState(`INSERT INTO "qc_loan_settlements" ("id", "slug", "issue_id", "issue_item_id", "qty", "reason",
      "occurred_on", "created_by", "created_by_id") VALUES (gen_random_uuid(), 'set-1', '${ISSUE_1}', '${ISSUE_ITEM_1}', 1,
      'Habis dipakai', '2026-10-08', 'a@test.local', 'actor-1')`)).toBeNull();

    const correction = (slug: string, kind: string, returnId: string | null) => `
      INSERT INTO "qc_issue_corrections" ("id", "slug", "issue_id", "kind", "return_id", "reason", "occurred_on", "created_by", "created_by_id")
      VALUES (gen_random_uuid(), '${slug}', '${ISSUE_1}', '${kind}', ${returnId ? `'${returnId}'` : "NULL"}, 'Salah', '2026-10-08',
        'a@test.local', 'actor-1')`;
    expect(await sqlState(correction("ic-x1", "RETURN", null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("ic-x2", "ISSUE", RETURN_1))).toBe(CHECK_VIOLATION);
    expect(await sqlState(correction("ic-1", "RETURN", RETURN_1))).toBeNull();
    expect(await sqlState(correction("ic-x3", "RETURN", RETURN_1))).toBe(UNIQUE_VIOLATION);
    expect(await sqlState(correction("ic-2", "ISSUE", null))).toBeNull();
    expect(await sqlState(correction("ic-x4", "ISSUE", null))).toBe(UNIQUE_VIOLATION);
  });

  test("handover items keep one QC source and one RM destination; approvals are unique per revision and stage (QC-17)", async () => {
    const handover = (id: string, slug: string, source: string, destination: string, status = "DRAFT") => `
      INSERT INTO "qc_handovers" ("id", "slug", "handover_number", "status", "source_warehouse_id", "destination_warehouse_id",
        "occurred_on", "created_by", "created_by_id", "updated_at")
      VALUES ('${id}', '${slug}', '${slug}', '${status}', '${source}', '${destination}', '2026-10-08', 'a@test.local', 'actor-1', now())`;
    expect(await sqlState(handover(HANDOVER_1, "ho-x1", "qcmig-wh-rm", "qcmig-wh-rm"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(handover(HANDOVER_1, "ho-x2", "qcmig-wh-qc", "qcmig-wh-rm", "RECEIVED"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(handover(HANDOVER_1, "ho-x3", "qcmig-wh-qc", "qcmig-wh-rm", "REVERSED"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(handover(HANDOVER_1, "ho-x4", "qcmig-wh-qc", "qcmig-wh-rm", "CANCELLED"))).toBe(CHECK_VIOLATION);
    expect(await sqlState(handover(HANDOVER_1, "ho-1", "qcmig-wh-qc", "qcmig-wh-rm"))).toBeNull();
    const second = "f0000000-0000-4000-8000-000000000002";
    expect(await sqlState(handover(second, "ho-2", "qcmig-wh-qc", "qcmig-wh-rm-2"))).toBeNull();

    const item = (slug: string, handoverId: string, destination: string, qty: number, lot = LOT_A1) => `
      INSERT INTO "qc_handover_items" ("id", "slug", "handover_id", "lot_id", "source_warehouse_id", "destination_warehouse_id", "qty", "updated_at")
      VALUES (gen_random_uuid(), '${slug}', '${handoverId}', '${lot}', 'qcmig-wh-qc', '${destination}', ${qty}, now())`;
    // A lot with destination RM 1 cannot go to a handover for RM 2 (QC_DESTINATION_MISMATCH).
    expect(await sqlState(item("hi-x1", second, "qcmig-wh-rm-2", 5))).toBe(FK_VIOLATION);
    expect(await sqlState(item("hi-x2", HANDOVER_1, "qcmig-wh-rm", 0))).toBe(CHECK_VIOLATION);
    expect(await sqlState(item("hi-1", HANDOVER_1, "qcmig-wh-rm", 5))).toBeNull();
    expect(await sqlState(item("hi-x3", HANDOVER_1, "qcmig-wh-rm", 5))).toBe(UNIQUE_VIOLATION);
    // Changing the destination of a handover with lots for RM 1 fails through the item constraint.
    expect(await sqlState(`UPDATE "qc_handovers" SET destination_warehouse_id = 'qcmig-wh-rm-2' WHERE id = '${HANDOVER_1}'`)).toBe(FK_VIOLATION);

    const approval = (slug: string, revision: number, stage: string, decision: string, reason: string | null) => `
      INSERT INTO "qc_approvals" ("id", "slug", "handover_id", "revision", "stage", "decision", "reason", "actor_id", "actor_email", "actor_name")
      VALUES (gen_random_uuid(), '${slug}', '${HANDOVER_1}', ${revision}, '${stage}', '${decision}', ${reason ? `'${reason}'` : "NULL"},
        'actor-2', 'b@test.local', 'Kepala QC')`;
    expect(await sqlState(approval("ap-1", 1, "QC", "APPROVED", null))).toBeNull();
    expect(await sqlState(approval("ap-x1", 1, "QC", "APPROVED", null))).toBe(UNIQUE_VIOLATION);
    expect(await sqlState(approval("ap-x2", 1, "RM", "REJECTED", null))).toBe(CHECK_VIOLATION);
    expect(await sqlState(approval("ap-x3", 0, "RM", "APPROVED", null))).toBe(CHECK_VIOLATION);
    // A new revision keeps the old approval and accepts a new QC approval.
    expect(await sqlState(approval("ap-2", 2, "QC", "APPROVED", null))).toBeNull();
  });

  test("attachments and audit events have exactly one owner and a unique idempotency key", async () => {
    const attachment = (slug: string, ownerType: string, owners: { incoming?: string; issue?: string; handover?: string }, size = 10) => `
      INSERT INTO "qc_attachments" ("id", "slug", "owner_type", "incoming_id", "issue_id", "handover_id", "title", "file_key",
        "original_name", "mime_type", "size_bytes", "uploaded_by", "idempotency_key", "request_hash")
      VALUES (gen_random_uuid(), '${slug}', '${ownerType}', ${owners.incoming ? `'${owners.incoming}'` : "NULL"},
        ${owners.issue ? `'${owners.issue}'` : "NULL"}, ${owners.handover ? `'${owners.handover}'` : "NULL"}, 'Foto',
        'qc/${slug}', 'foto.png', 'image/png', ${size}, 'a@test.local', gen_random_uuid(), '${HASH}')`;
    expect(await sqlState(attachment("att-x1", "INCOMING", {}))).toBe(CHECK_VIOLATION);
    expect(await sqlState(attachment("att-x2", "INCOMING", { incoming: INC_A, issue: ISSUE_1 }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(attachment("att-x3", "ISSUE", { incoming: INC_A }))).toBe(CHECK_VIOLATION);
    expect(await sqlState(attachment("att-x4", "HANDOVER", { handover: HANDOVER_1 }, 52_428_801))).toBe(CHECK_VIOLATION);
    expect(await sqlState(attachment("att-1", "HANDOVER", { handover: HANDOVER_1 }, 52_428_800))).toBeNull();
    expect(await sqlState(attachment("att-2", "INCOMING", { incoming: INC_A }))).toBeNull();

    const KEY = "99999999-0000-4000-8000-000000000001";
    const event = (slug: string, owners: { incoming?: string; issue?: string }, key: string | null) => `
      INSERT INTO "qc_audit_events" ("id", "slug", "event_type", "incoming_id", "issue_id", "idempotency_scope",
        "idempotency_key", "request_hash", "actor_id", "actor_email")
      VALUES (gen_random_uuid(), '${slug}', 'INCOMING_RECEIVED', ${owners.incoming ? `'${owners.incoming}'` : "NULL"},
        ${owners.issue ? `'${owners.issue}'` : "NULL"}, ${key ? "'QC_INCOMING_RECEIVE:actor-1'" : "NULL"},
        ${key ? `'${key}'` : "NULL"}, ${key ? `'${HASH}'` : "NULL"}, 'actor-1', 'a@test.local')`;
    expect(await sqlState(event("ev-x1", {}, KEY))).toBe(CHECK_VIOLATION);
    expect(await sqlState(event("ev-x2", { incoming: INC_A, issue: ISSUE_1 }, KEY))).toBe(CHECK_VIOLATION);
    expect(await sqlState(event("ev-1", { incoming: INC_A }, KEY))).toBeNull();
    expect(await sqlState(event("ev-x3", { incoming: INC_A }, KEY))).toBe(UNIQUE_VIOLATION);
    // Secondary events of one mutation carry no idempotency key.
    expect(await sqlState(event("ev-2", { issue: ISSUE_1 }, null))).toBeNull();
    expect(await sqlState(`INSERT INTO "qc_audit_events" ("id", "slug", "event_type", "incoming_id", "idempotency_scope",
      "actor_id", "actor_email") VALUES (gen_random_uuid(), 'ev-x4', 'INCOMING_RECEIVED', '${INC_A}', 'QC_INCOMING_RECEIVE:actor-1',
      'actor-1', 'a@test.local')`)).toBe(CHECK_VIOLATION);
  });

  test("QC rows block the delete of a referenced PO, receipt item, lot, or warehouse (ON DELETE RESTRICT)", async () => {
    expect(RESTRICT_VIOLATIONS).toContain(await sqlState(`DELETE FROM "purchase_receipt_items" WHERE id = 'qcmig-ri-a1'`));
    expect(RESTRICT_VIOLATIONS).toContain(await sqlState(`DELETE FROM "purchase_orders" WHERE id = 'qcmig-po-a'`));
    expect(RESTRICT_VIOLATIONS).toContain(await sqlState(`DELETE FROM "warehouses" WHERE id = 'qcmig-wh-qc'`));
    expect(RESTRICT_VIOLATIONS).toContain(await sqlState(`DELETE FROM "qc_lots" WHERE id = '${LOT_A1}'`));
    // 23503 alone would also match NO ACTION: the catalog proves RESTRICT on every QC foreign key to these tables.
    const actions = await client.query<{ action: string }>(`SELECT DISTINCT c.confdeltype::text AS action FROM pg_constraint c
      WHERE c.contype = 'f' AND c.conrelid::regclass::text LIKE 'qc\\_%'
        AND c.confrelid::regclass::text IN ('purchase_receipt_items', 'purchase_orders', 'warehouses', 'qc_lots')`);
    expect(actions.rows.map((row) => row.action)).toEqual(["r"]);
  });

  test("the composite QC chain keeps its targets after the item master retarget, and its PO item points at items (IM15)", async () => {
    const rows = await client.query<{ name: string; target: string; action: string; definition: string }>(`
      SELECT c.conname AS name, t.relname AS target, c.confdeltype::text AS action, pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
      WHERE c.conname IN ('qc_incoming_items_po_item_fkey', 'qc_lots_incoming_item_fkey', 'purchase_order_items_rm_id_fkey')
      ORDER BY c.conname`);
    expect(rows.rows.map(({ name, target, action }) => ({ name, target, action }))).toEqual([
      { name: "purchase_order_items_rm_id_fkey", target: "items", action: "r" },
      { name: "qc_incoming_items_po_item_fkey", target: "purchase_order_items", action: "r" },
      { name: "qc_lots_incoming_item_fkey", target: "qc_incoming_items", action: "r" },
    ]);
    expect(rows.rows[1]!.definition).toContain("FOREIGN KEY (po_item_id, po_id, rm_id) REFERENCES purchase_order_items(id, po_id, rm_id)");
    expect(rows.rows[2]!.definition).toContain(
      "FOREIGN KEY (incoming_item_id, incoming_id, po_item_id, rm_id) REFERENCES qc_incoming_items(id, incoming_id, po_item_id, rm_id)");
  });
});
