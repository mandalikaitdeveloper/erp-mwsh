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

type PgFailure = Error & { code?: string; constraint?: string };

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
      coverage_rule: "COUNT", sj_number: `SJ-${tag}`, sj_date: new Date(), status: "INSPECTION_COMPLETED",
      received_on: new Date(), receipt_id: receipt.receipt_id, created_by: "mig@test.local", created_by_id: "mig",
    },
  });
  const incomingItem = await prisma.qCIncomingItem.create({
    data: {
      slug: `pyr-mig-ii-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!,
      item_id: line.item_id, item_type: line.item_type, sj_qty: 10, received_qty: 10, destination_kind: "RM",
      destination_warehouse_id: po.warehouse_id,
    },
  });
  const lot = await prisma.qCLot.create({
    data: {
      slug: `pyr-mig-lot-${tag}`, lot_code: `LOT-PM-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id,
      po_item_id: po.po_item_ids[0]!, item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id,
      receipt_item_id: receipt.receipt_item_id, received_qty: 10, accepted_qty: 10, good_qty: 10,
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

// A failed statement aborts the transaction; a savepoint keeps later statements of the test valid.
async function refused(run: () => Promise<unknown>): Promise<PgFailure | null> {
  await client.query("SAVEPOINT attempt");
  try {
    await run();
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    return error as PgFailure;
  }
  await client.query("RELEASE SAVEPOINT attempt");
  return null;
}

async function commitRefused(): Promise<PgFailure | null> {
  try {
    await client.query("COMMIT");
  } catch (error) {
    return error as PgFailure;
  }
  return null;
}

type Header = "DRAFT" | "POSTED" | "REVERSED";

async function insertHeader(status: Header, over: { kind?: "RM" | "FG" } = {}): Promise<string> {
  const id = randomUUID();
  const posted = status !== "DRAFT";
  const reversed = status === "REVERSED";
  await client.query(
    `INSERT INTO "qc_penyerahan"
       ("id","slug","penyerahan_number","status","incoming_id","qc_warehouse_id","destination_kind","destination_warehouse_id",
        "submitted_by","submitted_by_id","submitted_at","reversed_by","reversed_by_id","reversed_at","reverse_reason","updated_at")
     VALUES ($1::uuid,$1::text,$2,$3::"QCPenyerahanStatus",$4,$5,$6::"QCDestinationKind",$7,$8,$9,$10,$11,$12,$13,$14,now())`,
    [
      id,
      posted ? `QCP-${id.slice(0, 8)}` : null,
      status,
      seed.incomingId,
      seed.qcWarehouseId,
      over.kind ?? "RM",
      posted ? seed.destinationId : null,
      posted ? "Tester" : null,
      posted ? "mig" : null,
      posted ? new Date() : null,
      reversed ? "Tester" : null,
      reversed ? "mig" : null,
      reversed ? new Date() : null,
      reversed ? "salah hitung" : null,
    ],
  );
  return id;
}

async function insertLine(headerId: string, v: { qty?: string | null; posting?: boolean; reverse?: boolean }): Promise<unknown> {
  const id = randomUUID();
  return client.query(
    `INSERT INTO "qc_penyerahan_lines" ("id","slug","penyerahan_id","lot_id","qc_warehouse_id","qty","posting_group_id","reverse_posting_group_id","updated_at")
     VALUES ($1::uuid,$1::text,$2,$3,$4,$5,$6,$7,now())`,
    [id, headerId, seed.lotId, seed.qcWarehouseId, v.qty ?? null, v.posting ? randomUUID() : null, v.reverse ? randomUUID() : null],
  );
}

function expectGuard(failure: PgFailure | null, constraint: string) {
  expect(failure).not.toBeNull();
  expect(failure?.code).toBe("23514");
  expect(failure?.constraint).toBe(constraint);
}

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

describe("M2 migration: State guard (deferred, at COMMIT)", () => {
  test("a valid DRAFT, POSTED, and REVERSED header each commit", async () => {
    await insertHeader("DRAFT");
    const posted = await insertHeader("POSTED", { kind: "FG" });
    await insertLine(posted, { qty: "3.00", posting: true });
    expect(await commitRefused()).toBeNull();
    await client.query("BEGIN");
    const reversed = await insertHeader("REVERSED");
    await insertLine(reversed, { qty: "3.00", posting: true, reverse: true });
    const failure = await commitRefused();
    expect(failure).toBeNull();
    // The two committed headers are removed through TRUNCATE (no row trigger), as resetDatabase does.
    await client.query(`TRUNCATE TABLE "qc_penyerahan_lines", "qc_penyerahan"`);
    await client.query("COMMIT");
  });

  test("a POSTED header with a line without qty fails at COMMIT with 23514 qc_penyerahan_state_guard", async () => {
    const header = await insertHeader("POSTED");
    await insertLine(header, { qty: null, posting: false });
    expectGuard(await commitRefused(), "qc_penyerahan_state_guard");
  });

  test("a POSTED header without lines fails at COMMIT with 23514 qc_penyerahan_state_guard", async () => {
    await insertHeader("POSTED");
    expectGuard(await commitRefused(), "qc_penyerahan_state_guard");
  });

  test("a DRAFT header with a posted line fails at COMMIT with 23514 qc_penyerahan_state_guard", async () => {
    const header = await insertHeader("DRAFT");
    await insertLine(header, { qty: "3.00", posting: true });
    expectGuard(await commitRefused(), "qc_penyerahan_state_guard");
  });

  test("a REVERSED header with a line without reverse_posting_group_id fails at COMMIT with 23514 qc_penyerahan_state_guard", async () => {
    const header = await insertHeader("REVERSED");
    await insertLine(header, { qty: "3.00", posting: true, reverse: false });
    expectGuard(await commitRefused(), "qc_penyerahan_state_guard");
  });

  test("a refused COMMIT leaves no row behind", async () => {
    const header = await insertHeader("POSTED");
    expectGuard(await commitRefused(), "qc_penyerahan_state_guard");
    const { rows } = await client.query(`SELECT 1 FROM "qc_penyerahan" WHERE "id" = $1`, [header]);
    expect(rows).toHaveLength(0);
  });
});

describe("M2 migration: delete guards, one DRAFT key, and line CHECKs", () => {
  test("a delete of a POSTED header fails with 23514 qc_penyerahan_delete_guard", async () => {
    const header = await insertHeader("POSTED");
    await insertLine(header, { qty: "3.00", posting: true });
    const failure = await refused(() => client.query(`DELETE FROM "qc_penyerahan" WHERE "id" = $1`, [header]));
    expectGuard(failure, "qc_penyerahan_delete_guard");
  });

  test("a delete of a posted line fails with 23514 qc_penyerahan_lines_delete_guard", async () => {
    const header = await insertHeader("POSTED");
    await insertLine(header, { qty: "3.00", posting: true });
    const failure = await refused(() => client.query(`DELETE FROM "qc_penyerahan_lines" WHERE "penyerahan_id" = $1`, [header]));
    expectGuard(failure, "qc_penyerahan_lines_delete_guard");
  });

  test("a DRAFT header and its DRAFT line delete and commit", async () => {
    const header = await insertHeader("DRAFT");
    await insertLine(header, {});
    await client.query(`DELETE FROM "qc_penyerahan" WHERE "id" = $1`, [header]);
    expect(await commitRefused()).toBeNull();
  });

  test("a second DRAFT of one incoming and destination kind fails with 23505 qc_penyerahan_one_draft_key", async () => {
    await insertHeader("DRAFT");
    const failure = await refused(() => insertHeader("DRAFT"));
    expect(failure?.code).toBe("23505");
    expect(failure?.constraint).toBe("qc_penyerahan_one_draft_key");
  });

  test("a DRAFT of the other destination kind, and a POSTED header beside a DRAFT, pass the one DRAFT key", async () => {
    await insertHeader("DRAFT");
    expect(await refused(() => insertHeader("DRAFT", { kind: "FG" }))).toBeNull();
    const posted = await insertHeader("POSTED");
    await insertLine(posted, { qty: "1.00", posting: true });
    expect(await commitRefused()).toBeNull();
    await client.query("BEGIN");
    await client.query(`TRUNCATE TABLE "qc_penyerahan_lines", "qc_penyerahan"`);
    await client.query("COMMIT");
  });

  test("the line CHECK refuses qty 0 with 23514 qc_penyerahan_lines_qty_check", async () => {
    const header = await insertHeader("DRAFT");
    const failure = await refused(() => insertLine(header, { qty: "0", posting: true }));
    expectGuard(failure, "qc_penyerahan_lines_qty_check");
  });

  test("the line CHECK refuses a qty without a posting group with 23514 qc_penyerahan_lines_posting_check", async () => {
    const header = await insertHeader("DRAFT");
    const failure = await refused(() => insertLine(header, { qty: "3.00", posting: false }));
    expectGuard(failure, "qc_penyerahan_lines_posting_check");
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
