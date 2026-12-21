import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import prisma from "../../config/prisma.js";
import { resetDatabase } from "../setup.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt } from "../purchase/po/po-item-qc.fixture.js";

// bun test --serial src/test/migration/qc-item-flow-penyerahan.migration.test.ts
// Covers 20261215100000_qc_item_flow_penyerahan (po-qc-items data.md → Penyerahan tables, State guard, Goods issue columns).
// The receipt, incoming, and lot rows commit through Prisma (pattern of setup.reset.test.ts, N3 of plan S4-2b). Each
// case then writes Penyerahan rows in one pg transaction that rolls back. A deferred state guard fires at COMMIT, so
// the guard cases COMMIT: a refused COMMIT rolls the transaction back and leaves no row. The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261215100000_qc_item_flow_penyerahan/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

interface Seed {
  incomingId: string;
  lotId: string;
  qcWarehouseId: string;
  destinationId: string;
  receiptItemId: string;
}
let seed: Seed;

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("Penyerahan migration test needs a _test database");
  await resetDatabase();
  await cleanupItemQcPos();
  const po = await seedItemOrderedPo([10]);
  const receipt = await seedItemReceipt(po, { qty: 10 });
  const tag = randomUUID().slice(0, 8);
  const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { item_id: true, item_type: true } });
  const incoming = await prisma.qCIncoming.create({
    data: {
      slug: `pyr-mig-in-${tag}`, incoming_number: `QCI-PM-${tag}`, po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
      coverage_rule: "COUNT", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(), status: "INSPECTION_COMPLETED",
      received_on: new Date(), receipt_id: receipt.receipt_id, created_by: "mig@test.local", created_by_id: "mig",
    },
  });
  const incomingItem = await prisma.qCIncomingItem.create({
    data: {
      slug: `pyr-mig-ii-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!,
      item_id: line.item_id, item_type: line.item_type, delivery_note_qty: 10, received_qty: 10, destination_kind: "RM",
      destination_warehouse_id: po.warehouse_id,
    },
  });
  const lot = await prisma.qCLot.create({
    data: {
      slug: `pyr-mig-lot-${tag}`, lot_code: `LOT-PM-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id,
      po_item_id: po.po_item_ids[0]!, item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id,
      receipt_item_id: receipt.receipt_item_id, received_qty: 10, accepted_qty: 10, good_qty: 10, stock_place: "QC_WAREHOUSE",
    },
  });
  seed = {
    incomingId: incoming.id, lotId: lot.id, qcWarehouseId: po.qc_warehouse_id, destinationId: po.warehouse_id,
    receiptItemId: receipt.receipt_item_id,
  };
  await client.connect();
});
afterAll(async () => {
  await client.end();
  await resetDatabase();
  await cleanupItemQcPos();
});
beforeEach(async () => {
  await client.query("BEGIN");
});
afterEach(async () => {
  // A refused COMMIT has already ended the transaction; ROLLBACK then only warns.
  await client.query("ROLLBACK");
});


describe("M2 migration: old rows are kept", () => {
  test("the new columns read NULL on a receipt, incoming, and lot row of the old insert shape; every row is still there", async () => {
    const receipt = await client.query(`SELECT "item_stock_movement_id" FROM "purchase_receipt_items" WHERE "id" = $1`, [seed.receiptItemId]);
    expect(receipt.rows).toEqual([{ item_stock_movement_id: null }]);
    const counts = await client.query<{ incomings: string; lots: string }>(
      `SELECT (SELECT count(*) FROM "qc_incomings" WHERE "id" = $1) AS incomings, (SELECT count(*) FROM "qc_lots" WHERE "id" = $2) AS lots`,
      [seed.incomingId, seed.lotId],
    );
    expect(counts.rows).toEqual([{ incomings: "1", lots: "1" }]);
  });

  test("the issue and loan settlement posting columns are NULL-able with no default", async () => {
    const { rows } = await client.query<{ table_name: string; column_name: string; column_default: string | null; is_nullable: string }>(
      `SELECT table_name, column_name, column_default, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public'
         AND ((table_name = 'qc_issue_items' AND column_name IN ('posting_group_id', 'reverse_posting_group_id'))
           OR (table_name = 'qc_loan_settlements' AND column_name = 'posting_group_id')
           OR (table_name = 'purchase_receipt_items' AND column_name = 'item_stock_movement_id'))
       ORDER BY table_name, column_name`,
    );
    expect(rows).toEqual([
      { table_name: "purchase_receipt_items", column_name: "item_stock_movement_id", column_default: null, is_nullable: "YES" },
      { table_name: "qc_issue_items", column_name: "posting_group_id", column_default: null, is_nullable: "YES" },
      { table_name: "qc_issue_items", column_name: "reverse_posting_group_id", column_default: null, is_nullable: "YES" },
      { table_name: "qc_loan_settlements", column_name: "posting_group_id", column_default: null, is_nullable: "YES" },
    ]);
  });

  test("the SQL file has no UPDATE, DELETE, DROP, TRUNCATE, or ALTER COLUMN statement (data-preserving)", () => {
    const sql = readFileSync(MIGRATION_PATH, "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(sql).not.toMatch(/^\s*(UPDATE|DELETE\s+FROM|DROP|TRUNCATE)\b/im);
    expect(sql).not.toMatch(/ALTER\s+COLUMN|DROP\s+(COLUMN|CONSTRAINT|INDEX|TABLE)/i);
  });
});

// The State guard, delete guards, one DRAFT key, and line CHECKs of M2 lived on qc_penyerahan and qc_penyerahan_lines.
// Migration 20261221100000_qc_penyerahan_to_handovers drops both tables (BR6), so those cases cannot run on the migrated
// schema any more. The data move, its prechecks, and the drop are tested in qc-penyerahan-to-handovers.migration.test.ts.
describe("M2 migration: the Penyerahan model is dropped by 20261221100000 (BR6)", () => {
  test("no table, function, or enum of the staging Penyerahan model is left", async () => {
    const tables = await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'qc\\_penyerahan%'`);
    expect(tables.rows).toEqual([]);
    const functions = await client.query(`SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'qc\\_penyerahan%'`);
    expect(functions.rows).toEqual([]);
    const types = await client.query(`SELECT typname FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typname = 'QCPenyerahanStatus'`);
    expect(types.rows).toEqual([]);
  });
});

// M2b (20261215110000_qc_return_posting_nullable, N3): one DROP NOT NULL on qc_returns.posting_group_id.
describe("M2b migration: qc_returns.posting_group_id is NULL-able and old rows keep their value", () => {
  async function insertIssueItem(): Promise<{ issueId: string; issueItemId: string }> {
    const issueId = randomUUID();
    const issueItemId = randomUUID();
    await client.query(
      `INSERT INTO "qc_issues" ("id","slug","issue_number","type","purpose","qc_warehouse_id","occurred_on","recipient_name","custodian_location","due_date","created_by","created_by_id","updated_at")
       VALUES ($1::uuid,$1::text,$2,'LOAN','SAMPLING',$3,current_date,'Lab QC','Lab R&D',current_date + 7,'mig@test.local','mig',now())`,
      [issueId, `QCG-${issueId.slice(0, 8)}`, seed.qcWarehouseId],
    );
    await client.query(
      `INSERT INTO "qc_issue_items" ("id","slug","issue_id","lot_id","qc_warehouse_id","source_condition","issued_qty","updated_at")
       VALUES ($1::uuid,$1::text,$2,$3,$4,'GOOD',5,now())`,
      [issueItemId, issueId, seed.lotId, seed.qcWarehouseId],
    );
    return { issueId, issueItemId };
  }

  function insertReturn(ids: { issueId: string; issueItemId: string }, postingGroupId: string | null) {
    const id = randomUUID();
    return client
      .query(
        `INSERT INTO "qc_returns" ("id","slug","issue_id","issue_item_id","qty","posting_group_id","occurred_on","created_by","created_by_id")
         VALUES ($1::uuid,$1::text,$2,$3,1,$4,current_date,'mig@test.local','mig') RETURNING "posting_group_id"`,
        [id, ids.issueId, ids.issueItemId, postingGroupId],
      )
      .then((result) => result.rows[0] as { posting_group_id: string | null });
  }

  test("every qc_returns row keeps its posting_group_id: a row with a group still reads it", async () => {
    const ids = await insertIssueItem();
    const group = randomUUID();
    expect(await insertReturn(ids, group)).toEqual({ posting_group_id: group });
  });

  test("a row with a NULL posting_group_id now inserts (an item LOAN return posts no stock, BR33)", async () => {
    const ids = await insertIssueItem();
    expect(await insertReturn(ids, null)).toEqual({ posting_group_id: null });
  });

  test("the column is NULL-able and the migration holds one DROP NOT NULL statement only", () => {
    const sql = readFileSync(new URL("../../../prisma/migrations/20261215110000_qc_return_posting_nullable/migration.sql", import.meta.url), "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .trim();
    expect(sql).toBe('ALTER TABLE "qc_returns" ALTER COLUMN "posting_group_id" DROP NOT NULL;');
  });
});
