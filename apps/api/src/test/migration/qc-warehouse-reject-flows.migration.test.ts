import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import prisma from "../../config/prisma.js";
import { resetDatabase } from "../setup.js";
import { cleanupItemQcPos, seedItemOrderedPo, seedItemReceipt } from "../purchase/po/po-item-qc.fixture.js";

// bun test --serial src/test/migration/qc-warehouse-reject-flows.migration.test.ts
// Covers 20261215120000_qc_warehouse_reject_flows (po-qc-items data.md → Goods issue, release, and audit columns;
// Disposal of RM items at the QC Warehouse; BR47, BR48). The lot row commits through Prisma (pattern of
// qc-item-flow-penyerahan.migration.test.ts); every other row is written in one pg transaction that rolls back.
// The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261215120000_qc_warehouse_reject_flows/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

let seed: { lotId: string; qcWarehouseId: string };

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("QC warehouse reject flows migration test needs a _test database");
  await resetDatabase();
  await cleanupItemQcPos();
  const po = await seedItemOrderedPo([10]);
  const receipt = await seedItemReceipt(po, { qty: 10 });
  const tag = randomUUID().slice(0, 8);
  const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { item_id: true, item_type: true } });
  const incoming = await prisma.qCIncoming.create({
    data: {
      slug: `qrf-mig-in-${tag}`, incoming_number: `QCI-RF-${tag}`, po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
      coverage_rule: "COUNT", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(), status: "INSPECTION_COMPLETED",
      received_on: new Date(), receipt_id: receipt.receipt_id, created_by: "mig@test.local", created_by_id: "mig",
    },
  });
  const incomingItem = await prisma.qCIncomingItem.create({
    data: {
      slug: `qrf-mig-ii-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!,
      item_id: line.item_id, item_type: line.item_type, delivery_note_qty: 10, received_qty: 10, destination_kind: "RM",
      destination_warehouse_id: po.warehouse_id,
    },
  });
  const lot = await prisma.qCLot.create({
    data: {
      slug: `qrf-mig-lot-${tag}`, lot_code: `LOT-RF-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id,
      po_item_id: po.po_item_ids[0]!, item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id,
      receipt_item_id: receipt.receipt_item_id, received_qty: 10, accepted_qty: 10, good_qty: 10, stock_place: "QC_WAREHOUSE",
    },
  });
  seed = { lotId: lot.id, qcWarehouseId: po.qc_warehouse_id };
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
  await client.query("ROLLBACK");
});

// A failed statement aborts the transaction; a savepoint keeps later statements of the test valid.
async function refused(run: () => Promise<unknown>): Promise<string> {
  await client.query("SAVEPOINT attempt");
  try {
    await run();
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
  }
  await client.query("RELEASE SAVEPOINT attempt");
  return "";
}

// Inserts one row. The callers pass every id and every value; enum columns take the text value.
async function insertRow(table: string, row: Record<string, unknown>): Promise<void> {
  const columns = Object.keys(row);
  await client.query(
    `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(",")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(",")})`,
    columns.map((column) => row[column]),
  );
}

async function count(sql: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>(sql);
  return Number(rows[0]!.n);
}

// One CONSUMPTION-free LOAN issue with one line (issued 5, returned 3, nothing released). Overrides use column names.
async function insertIssueLine(over: Record<string, unknown> = {}): Promise<{ issueId: string; itemId: string }> {
  const issueId = randomUUID();
  const itemId = randomUUID();
  await insertRow("qc_issues", {
    id: issueId, slug: issueId, issue_number: `QIS-${issueId.slice(0, 8)}`, type: "LOAN", purpose: "SAMPLING",
    qc_warehouse_id: seed.qcWarehouseId, occurred_on: "2026-12-15", recipient_name: "Tester",
    created_by: "mig@test.local", created_by_id: "mig", updated_at: new Date(),
  });
  await insertRow("qc_issue_items", {
    id: itemId, slug: itemId, issue_id: issueId, lot_id: seed.lotId, qc_warehouse_id: seed.qcWarehouseId,
    source_condition: "GOOD", issued_qty: 5, returned_qty: 3, settled_qty: 0, updated_at: new Date(), ...over,
  });
  return { issueId, itemId };
}

// A release row. Default: whole, no reversal fields. Overrides use column names.
async function insertRelease(line: { issueId: string; itemId: string }, over: Record<string, unknown> = {}): Promise<void> {
  const id = randomUUID();
  await insertRow("qc_issue_releases", {
    id, slug: id, issue_id: line.issueId, issue_item_id: line.itemId, qty: 1, reason: "Lolos uji ulang",
    posting_group_id: randomUUID(), occurred_on: "2026-12-15", created_by: "mig@test.local", created_by_id: "mig", ...over,
  });
}

async function disposalFixtures() {
  const suffix = randomUUID().slice(0, 8);
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`qrf-unit-${suffix}`]);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987657) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`qrf-cat-${suffix}`]);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [`QRF-FG-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
  );
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,$1,'RM','Rm',$2,$3,true,now()) RETURNING id`,
    [`QRF-RM-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id],
  );
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'Qrf Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`qrf-wh-${suffix}`],
  );
  return { fg: fg.rows[0]!.id, rm: rm.rows[0]!.id, warehouse: warehouse.rows[0]!.id };
}

type DisposalFixtures = Awaited<ReturnType<typeof disposalFixtures>>;

// A WAITING_APPROVAL disposal. Overrides use column names (item_type defaults to FG in the table).
async function insertDisposal(f: DisposalFixtures, over: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID();
  await insertRow("item_stock_disposals", {
    id, slug: id, document_number: `IPM-${id.slice(0, 8)}`, version: 1, status: "WAITING_APPROVAL", warehouse_id: f.warehouse,
    occurred_on: "2026-12-15", reason: "Kedaluwarsa", idempotency_scope: "ITEM_STOCK_DISPOSAL", idempotency_key: randomUUID(),
    request_hash: "e".repeat(64), created_by: "mig@test.local", updated_at: new Date(), ...over,
  });
  return id;
}

async function insertDisposalLine(disposalId: string, itemId: string, itemType: "FG" | "RM", qty: number | string, reserved: number | string): Promise<void> {
  await insertRow("item_stock_disposal_lines", {
    id: randomUUID(), disposal_id: disposalId, item_id: itemId, item_type: itemType, qty, reserved_qty: reserved, updated_at: new Date(),
  });
}

describe("M3 migration: existing rows keep their meaning (data.md; no UPDATE)", () => {
  test("every disposal is FG: the column default is FG and no row holds another type", async () => {
    expect(await count(`SELECT count(*) AS n FROM "item_stock_disposals" WHERE "item_type" <> 'FG'`)).toBe(0);
    const f = await disposalFixtures();
    const id = await insertDisposal(f);
    const { rows } = await client.query<{ item_type: string }>(`SELECT "item_type" FROM "item_stock_disposals" WHERE "id" = $1`, [id]);
    expect(rows[0]!.item_type).toBe("FG");
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql).toContain(`"item_type" "ItemType" NOT NULL DEFAULT 'FG'`);
    expect(sql).not.toMatch(/^\s*UPDATE\b/im);
  });

  test("released_qty is 0 on every issue line: the column default is 0 and no row holds another value", async () => {
    expect(await count(`SELECT count(*) AS n FROM "qc_issue_items" WHERE "released_qty" <> 0`)).toBe(0);
    const line = await insertIssueLine();
    const { rows } = await client.query<{ released_qty: string }>(`SELECT "released_qty" FROM "qc_issue_items" WHERE "id" = $1`, [line.itemId]);
    expect(Number(rows[0]!.released_qty)).toBe(0);
  });
});

describe("M3 migration: released_qty limit (BR48)", () => {
  test("released_qty equal to returned_qty is accepted", async () => {
    const line = await insertIssueLine();
    expect(await refused(() => client.query(`UPDATE "qc_issue_items" SET "released_qty" = 3 WHERE "id" = $1`, [line.itemId]))).toBe("");
  });

  test("released_qty above returned_qty is refused by qc_issue_items_release_check", async () => {
    const line = await insertIssueLine();
    expect(await refused(() => client.query(`UPDATE "qc_issue_items" SET "released_qty" = 3.01 WHERE "id" = $1`, [line.itemId]))).toContain(
      "qc_issue_items_release_check",
    );
  });

  test("a negative released_qty is refused by qc_issue_items_release_check", async () => {
    const line = await insertIssueLine();
    expect(await refused(() => client.query(`UPDATE "qc_issue_items" SET "released_qty" = -1 WHERE "id" = $1`, [line.itemId]))).toContain(
      "qc_issue_items_release_check",
    );
  });

  test("a return reversal that drops returned_qty below released_qty is refused by qc_issue_items_release_check", async () => {
    const line = await insertIssueLine({ released_qty: 2 });
    expect(await refused(() => client.query(`UPDATE "qc_issue_items" SET "returned_qty" = 1 WHERE "id" = $1`, [line.itemId]))).toContain(
      "qc_issue_items_release_check",
    );
  });
});

describe("M3 migration: release rows (BR48)", () => {
  test("a whole release without reversal fields is accepted; a fully reversed release is accepted", async () => {
    const line = await insertIssueLine();
    expect(await refused(() => insertRelease(line))).toBe("");
    expect(
      await refused(() =>
        insertRelease(line, {
          reversed_by: "mig@test.local", reversed_by_id: "mig", reversed_at: new Date(), reverse_reason: "Salah input",
          reverse_posting_group_id: randomUUID(),
        }),
      ),
    ).toBe("");
  });

  test("qty 0 is refused by qc_issue_releases_qty_check", async () => {
    const line = await insertIssueLine();
    expect(await refused(() => insertRelease(line, { qty: 0 }))).toContain("qc_issue_releases_qty_check");
  });

  test("an empty or blank reason is refused by qc_issue_releases_reason_check", async () => {
    const line = await insertIssueLine();
    expect(await refused(() => insertRelease(line, { reason: "" }))).toContain("qc_issue_releases_reason_check");
    expect(await refused(() => insertRelease(line, { reason: "   " }))).toContain("qc_issue_releases_reason_check");
  });

  test("half-set reversal fields are refused by qc_issue_releases_reversal_check", async () => {
    const line = await insertIssueLine();
    expect(await refused(() => insertRelease(line, { reversed_by: "mig@test.local" }))).toContain("qc_issue_releases_reversal_check");
    expect(
      await refused(() =>
        insertRelease(line, {
          reversed_by: "mig@test.local", reversed_by_id: "mig", reversed_at: new Date(), reverse_reason: "Salah input",
        }),
      ),
    ).toContain("qc_issue_releases_reversal_check");
  });

  test("a release whose issue does not own the line is refused by qc_issue_releases_issue_item_fkey", async () => {
    const line = await insertIssueLine();
    const other = await insertIssueLine();
    expect(await refused(() => insertRelease({ issueId: other.issueId, itemId: line.itemId }))).toContain("qc_issue_releases_issue_item_fkey");
  });
});

describe("M3 migration: disposal lines (BR47)", () => {
  test("an RM line with 2.5 passes in an RM disposal, quantity and reservation", async () => {
    const f = await disposalFixtures();
    const disposalId = await insertDisposal(f, { item_type: "RM" });
    expect(await refused(() => insertDisposalLine(disposalId, f.rm, "RM", "2.50", "2.50"))).toBe("");
  });

  test("an FG line with 2.5 fails by item_stock_dpl_qty_check; a reservation of 2.5 fails by item_stock_dpl_reserved_check", async () => {
    const f = await disposalFixtures();
    const disposalId = await insertDisposal(f);
    expect(await refused(() => insertDisposalLine(disposalId, f.fg, "FG", "2.50", 0))).toContain("item_stock_dpl_qty_check");
    expect(await refused(() => insertDisposalLine(disposalId, f.fg, "FG", 3, "2.50"))).toContain("item_stock_dpl_reserved_check");
    expect(await refused(() => insertDisposalLine(disposalId, f.fg, "FG", 3, 3))).toBe("");
  });

  test("a zero quantity is refused for both types by item_stock_dpl_qty_check", async () => {
    const f = await disposalFixtures();
    const rmDisposal = await insertDisposal(f, { item_type: "RM" });
    const fgDisposal = await insertDisposal(f);
    expect(await refused(() => insertDisposalLine(rmDisposal, f.rm, "RM", 0, 0))).toContain("item_stock_dpl_qty_check");
    expect(await refused(() => insertDisposalLine(fgDisposal, f.fg, "FG", 0, 0))).toContain("item_stock_dpl_qty_check");
  });

  test("a line whose type differs from its document fails the composite FK, both ways", async () => {
    const f = await disposalFixtures();
    const fgDisposal = await insertDisposal(f);
    const rmDisposal = await insertDisposal(f, { item_type: "RM" });
    expect(await refused(() => insertDisposalLine(fgDisposal, f.rm, "RM", 2, 0))).toContain("item_stock_disposal_lines_disposal_id_item_type_fkey");
    expect(await refused(() => insertDisposalLine(rmDisposal, f.fg, "FG", 2, 0))).toContain("item_stock_disposal_lines_disposal_id_item_type_fkey");
  });

  test("the old FG-only CHECK item_stock_dpl_item_type_check is gone", async () => {
    expect(await count(`SELECT count(*) AS n FROM pg_constraint WHERE conname = 'item_stock_dpl_item_type_check'`)).toBe(0);
  });
});
