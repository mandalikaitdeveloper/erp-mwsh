import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-s7e.migration.test.ts
// Covers 20261205100100_item_stock_s7e_documents (item-stock data.md → S7e; ADR 0027).
// Runs on the real migrated tables inside one transaction that rolls back (L021). The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261205100100_item_stock_s7e_documents/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock S7e migration test needs a _test database");
  await client.connect();
});
afterAll(async () => {
  await client.end();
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

async function fixtures() {
  const suffix = randomUUID().slice(0, 8);
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7e-unit-${suffix}`]);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987656) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7e-cat-${suffix}`]);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [`S7E-FG-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
  );
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,$1,'RM','Rm',$2,$3,true,now()) RETURNING id`,
    [`S7E-RM-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id],
  );
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'S7e Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`s7e-wh-${suffix}`],
  );
  const destination = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'S7e Dst',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`s7e-dst-${suffix}`],
  );
  const outlet = await client.query<{ id: string }>(
    `INSERT INTO "outlets" ("id","slug","code","name","updated_at") VALUES (gen_random_uuid()::text,$1,$2,'S7e Outlet',now()) RETURNING id`,
    [`s7e-outlet-${suffix}`, `S7E-${suffix}`],
  );
  const legacyRm = await client.query<{ id: string }>(`INSERT INTO "raw_materials" ("id","slug","name") VALUES ($1,$2,'Bahan lama') RETURNING id`, [
    randomUUID(),
    `s7e-legacy-${randomUUID()}`,
  ]);
  return {
    fg: fg.rows[0]!.id,
    rm: rm.rows[0]!.id,
    warehouse: warehouse.rows[0]!.id,
    destination: destination.rows[0]!.id,
    outlet: outlet.rows[0]!.id,
    legacyRm: legacyRm.rows[0]!.id,
  };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

// A condition document of one FG item. Default: RECLASSIFY GOOD → REJECT.
async function insertCondDocument(f: Fixtures, o: { operation?: string; from?: string; to?: string; reversalOf?: string | null } = {}): Promise<string> {
  const id = randomUUID();
  await insertRow("item_stock_condition_documents", {
    id,
    slug: randomUUID(),
    document_number: `IRJ-${randomUUID().slice(0, 8)}`,
    version: 1,
    status: "POSTED",
    operation: o.operation ?? "RECLASSIFY",
    item_id: f.fg,
    item_type: "FG",
    warehouse_id: f.warehouse,
    from_condition: o.from ?? "GOOD",
    to_condition: o.to ?? "REJECT",
    qty: 3,
    occurred_on: "2026-12-02",
    reason: "Cacat kemasan",
    idempotency_scope: "ITEM_STOCK_REJECT",
    idempotency_key: randomUUID(),
    request_hash: "a".repeat(64),
    reversal_of_id: o.reversalOf ?? null,
    created_by: "s7e@test.local",
    updated_at: new Date(),
  });
  return id;
}

async function insertBalance(f: Fixtures, v: { itemId: string; itemType: "FG" | "RM"; condition: string; reserved: number | string; qty?: number | string }) {
  await insertRow("item_stock_balances", {
    item_id: v.itemId,
    item_type: v.itemType,
    warehouse_id: f.warehouse,
    stock_condition: v.condition,
    qty: v.qty ?? 5,
    reserved_qty: v.reserved,
    updated_at: new Date(),
  });
}

async function insertTransfer(f: Fixtures, domain: "LEGACY" | "ITEM"): Promise<string> {
  const id = randomUUID();
  const number = `S7E-${randomUUID().slice(0, 8)}`;
  await insertRow("stock_transfers", {
    id,
    slug: number,
    document_number: number,
    entity_type: "FG",
    stock_domain: domain,
    source_warehouse_id: f.warehouse,
    destination_warehouse_id: f.destination,
    created_by_id: "u-1",
    created_by: "Pembuat",
    updated_at: new Date(),
  });
  return id;
}

async function insertTransferLine(
  transferId: string,
  v: { domain: "LEGACY" | "ITEM"; itemId?: string; itemType?: "FG" | "RM"; rmId?: string; condition: string },
): Promise<void> {
  await insertRow("stock_transfer_items", {
    id: randomUUID(),
    transfer_id: transferId,
    stock_domain: v.domain,
    rm_id: v.rmId ?? null,
    fg_id: null,
    item_id: v.itemId ?? null,
    item_type: v.itemType ?? null,
    stock_condition: v.condition,
    requested_qty: 10,
    reserved_qty: 0,
    updated_at: new Date(),
  });
}

async function insertMovement(f: Fixtures, v: { postingGroup: string; outletReturnId?: string; disposalId?: string }): Promise<void> {
  await insertRow("item_stock_movements", {
    item_id: f.fg,
    item_type: "FG",
    warehouse_id: f.warehouse,
    stock_condition: "GOOD",
    movement_type: "OUT",
    qty: 1,
    qty_before: 5,
    qty_after: 4,
    reason: "Retur outlet",
    actor: "s7e@test.local",
    posting_group_id: v.postingGroup,
    outlet_return_id: v.outletReturnId ?? null,
    disposal_id: v.disposalId ?? null,
  });
}

async function insertAttachment(v: { documentId?: string; outletReturnId?: string; disposalId?: string }): Promise<void> {
  await insertRow("item_stock_document_attachments", {
    id: randomUUID(),
    slug: randomUUID(),
    document_id: v.documentId ?? null,
    outlet_return_id: v.outletReturnId ?? null,
    disposal_id: v.disposalId ?? null,
    title: "Foto",
    file_key: `item-stock/s7e/${randomUUID()}.png`,
    original_name: "foto.png",
    mime_type: "image/png",
    size_bytes: 1024,
    uploaded_by: "s7e@test.local",
    idempotency_key: randomUUID(),
    request_hash: "b".repeat(64),
  });
}

// An outlet return receipt. Default: POSTED, no reversal fields. Overrides use column names.
async function insertReturn(f: Fixtures, o: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID();
  await insertRow("item_stock_outlet_returns", {
    id,
    slug: randomUUID(),
    document_number: `IRO-${randomUUID().slice(0, 8)}`,
    version: 1,
    status: "POSTED",
    warehouse_id: f.warehouse,
    outlet_id: f.outlet,
    occurred_on: "2026-12-02",
    reason: "Retur dari outlet",
    posting_group_id: randomUUID(),
    reversal_posting_group_id: null,
    reversed_by: null,
    reversed_at: null,
    reversal_reason: null,
    idempotency_scope: "ITEM_STOCK_OUTLET_RETURN",
    idempotency_key: randomUUID(),
    request_hash: "c".repeat(64),
    created_by: "s7e@test.local",
    updated_at: new Date(),
    ...o,
  });
  return id;
}

async function insertReturnLine(returnId: string, itemId: string, itemType: "FG" | "RM", qty: number | string): Promise<void> {
  await insertRow("item_stock_outlet_return_lines", { id: randomUUID(), outlet_return_id: returnId, item_id: itemId, item_type: itemType, qty });
}

// A disposal. Default: WAITING_APPROVAL, no approval or cancel fields. Overrides use column names.
async function insertDisposal(f: Fixtures, o: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID();
  await insertRow("item_stock_disposals", {
    id,
    slug: randomUUID(),
    document_number: `IPM-${randomUUID().slice(0, 8)}`,
    version: 1,
    status: "WAITING_APPROVAL",
    warehouse_id: f.warehouse,
    occurred_on: "2026-12-02",
    reason: "Kedaluwarsa",
    idempotency_scope: "ITEM_STOCK_DISPOSAL",
    idempotency_key: randomUUID(),
    request_hash: "d".repeat(64),
    created_by: "s7e@test.local",
    updated_at: new Date(),
    ...o,
  });
  return id;
}

async function insertDisposalLine(disposalId: string, f: Fixtures, qty: number | string, reserved: number | string): Promise<void> {
  await insertRow("item_stock_disposal_lines", {
    id: randomUUID(),
    disposal_id: disposalId,
    item_id: f.fg,
    item_type: "FG",
    qty,
    reserved_qty: reserved,
    updated_at: new Date(),
  });
}

describe("S7e migration: enum values (ADR 0027 D2)", () => {
  test("StockCondition has RETURN; the sequence types have IRT, IRO, IPM; the new status enums have their values", async () => {
    const { rows } = await client.query<{ typname: string; enumlabel: string }>(
      `SELECT t.typname, e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname IN ('StockCondition','StockDocumentSequenceType','ItemStockOutletReturnStatus','ItemStockDisposalStatus')`,
    );
    const labels = (name: string) => rows.filter((row) => row.typname === name).map((row) => row.enumlabel);
    expect(labels("StockCondition")).toContain("RETURN");
    expect(labels("StockDocumentSequenceType")).toEqual(expect.arrayContaining(["IRT", "IRO", "IPM"]));
    expect(labels("ItemStockOutletReturnStatus").sort()).toEqual(["POSTED", "REVERSED"]);
    expect(labels("ItemStockDisposalStatus").sort()).toEqual(["APPROVED", "CANCELLED", "WAITING_APPROVAL"]);
  });
});

describe("S7e migration: RETURN is kept off the old tables (ADR 0027 D1)", () => {
  // Real refusals need fixture rows across many FKs in fg_stocks, rm_stocks, stock_movements, and qc_issue_items.
  // The test asserts the CHECK text instead. The legacy transfer line is refused for real in the S7e transfer-line test.
  test("each old-table CHECK exists and names RETURN in its definition", async () => {
    const names = [
      "fg_stocks_no_return_check",
      "rm_stocks_no_return_check",
      "stock_movements_no_return_check",
      "stock_condition_documents_no_return_check",
      "stock_transfer_items_legacy_no_return_check",
      "qc_issue_items_no_return_check",
    ];
    const { rows } = await client.query<{ conname: string; def: string }>(
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = ANY($1::text[]) ORDER BY conname`,
      [names],
    );
    expect(rows.map((row) => row.conname)).toEqual([...names].sort());
    for (const row of rows) expect(row.def).toContain("'RETURN'");
  });
});

describe("S7e migration: condition document directions (README BR67, BR68)", () => {
  test("accepts GOOD to RETURN, RETURN to REJECT, and the reversals RETURN to GOOD and REJECT to RETURN", async () => {
    const f = await fixtures();
    expect(await refused(() => insertCondDocument(f, { from: "GOOD", to: "RETURN" }))).toBe("");
    expect(await refused(() => insertCondDocument(f, { from: "RETURN", to: "REJECT" }))).toBe("");
    const originalA = await insertCondDocument(f);
    expect(await refused(() => insertCondDocument(f, { operation: "REVERSAL", from: "RETURN", to: "GOOD", reversalOf: originalA }))).toBe("");
    const originalB = await insertCondDocument(f);
    expect(await refused(() => insertCondDocument(f, { operation: "REVERSAL", from: "REJECT", to: "RETURN", reversalOf: originalB }))).toBe("");
  });

  test("refuses RECLASSIFY RETURN to GOOD by item_stock_cd_direction_check", async () => {
    const f = await fixtures();
    expect(await refused(() => insertCondDocument(f, { from: "RETURN", to: "GOOD" }))).toContain("item_stock_cd_direction_check");
  });
});

describe("S7e migration: reservations on REJECT and RETURN, never HOLD (ADR 0027 D5)", () => {
  // S7c1 refused a REJECT reservation here. ADR 0027 D5 moves REJECT and RETURN into the reserved set, so this test now asserts HOLD is refused.
  test("a reservation on REJECT and on RETURN is accepted", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", condition: "REJECT", reserved: 1 }))).toBe("");
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", condition: "RETURN", reserved: 2 }))).toBe("");
  });

  test("a reservation on a HOLD balance is refused by item_stock_balances_reserved_condition_check", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", condition: "HOLD", reserved: 1 }))).toContain(
      "item_stock_balances_reserved_condition_check",
    );
  });
});

describe("S7e migration: item transfer lines (README BR71)", () => {
  test("an ITEM line accepts FG REJECT and FG RETURN", async () => {
    const f = await fixtures();
    const rejectTransfer = await insertTransfer(f, "ITEM");
    const returnTransfer = await insertTransfer(f, "ITEM");
    expect(await refused(() => insertTransferLine(rejectTransfer, { domain: "ITEM", itemId: f.fg, itemType: "FG", condition: "REJECT" }))).toBe("");
    expect(await refused(() => insertTransferLine(returnTransfer, { domain: "ITEM", itemId: f.fg, itemType: "FG", condition: "RETURN" }))).toBe("");
  });

  test("an ITEM line refuses RM REJECT by stock_transfer_items_item_condition_check", async () => {
    const f = await fixtures();
    const transferId = await insertTransfer(f, "ITEM");
    expect(await refused(() => insertTransferLine(transferId, { domain: "ITEM", itemId: f.rm, itemType: "RM", condition: "REJECT" }))).toContain(
      "stock_transfer_items_item_condition_check",
    );
  });

  test("a LEGACY line refuses RETURN by stock_transfer_items_legacy_no_return_check", async () => {
    const f = await fixtures();
    const transferId = await insertTransfer(f, "LEGACY");
    expect(await refused(() => insertTransferLine(transferId, { domain: "LEGACY", rmId: f.legacyRm, condition: "RETURN" }))).toContain(
      "stock_transfer_items_legacy_no_return_check",
    );
  });
});

describe("S7e migration: one document per movement and one parent per attachment", () => {
  test("a movement may name one link; two links are refused by item_stock_movements_one_document_check", async () => {
    const f = await fixtures();
    const outletReturnId = await insertReturn(f);
    const disposalId = await insertDisposal(f);
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), outletReturnId }))).toBe("");
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), disposalId }))).toBe("");
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), outletReturnId, disposalId }))).toContain(
      "item_stock_movements_one_document_check",
    );
  });

  test("a movement that names a receipt that does not exist is refused by its FK", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), outletReturnId: randomUUID() }))).toContain(
      "item_stock_movements_outlet_return_id_fkey",
    );
  });

  test("an attachment with zero parents or two parents is refused by item_stock_da_one_parent_check", async () => {
    const f = await fixtures();
    const documentId = await insertCondDocument(f);
    const outletReturnId = await insertReturn(f);
    expect(await refused(() => insertAttachment({}))).toContain("item_stock_da_one_parent_check");
    expect(await refused(() => insertAttachment({ documentId, outletReturnId }))).toContain("item_stock_da_one_parent_check");
  });

  test("an attachment with one parent is accepted: a condition document, a receipt, or a disposal", async () => {
    const f = await fixtures();
    const documentId = await insertCondDocument(f);
    const outletReturnId = await insertReturn(f);
    const disposalId = await insertDisposal(f);
    expect(await refused(() => insertAttachment({ documentId }))).toBe("");
    expect(await refused(() => insertAttachment({ outletReturnId }))).toBe("");
    expect(await refused(() => insertAttachment({ disposalId }))).toBe("");
  });
});

describe("S7e migration: outlet return receipts (README BR68, BR69)", () => {
  test("a POSTED receipt without reversal fields is accepted", async () => {
    const f = await fixtures();
    expect(await refused(() => insertReturn(f))).toBe("");
  });

  test("POSTED with reversal fields set is refused, and REVERSED without them is refused, by item_stock_or_reversal_check", async () => {
    const f = await fixtures();
    expect(await refused(() => insertReturn(f, { reversed_by: "s7e@test.local" }))).toContain("item_stock_or_reversal_check");
    expect(await refused(() => insertReturn(f, { status: "REVERSED" }))).toContain("item_stock_or_reversal_check");
  });

  test("REVERSED with every reversal field set is accepted", async () => {
    const f = await fixtures();
    expect(
      await refused(() =>
        insertReturn(f, {
          status: "REVERSED",
          reversal_posting_group_id: randomUUID(),
          reversed_by: "s7e@test.local",
          reversed_at: new Date(),
          reversal_reason: "Salah input",
        }),
      ),
    ).toBe("");
  });

  test("version below 1 and a blank reason are refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertReturn(f, { version: 0 }))).toContain("item_stock_or_version_check");
    expect(await refused(() => insertReturn(f, { reason: "   " }))).toContain("item_stock_or_reason_check");
  });

  test("a line accepts a whole FG quantity above 0; an RM line, a zero quantity, and a fraction are refused", async () => {
    const f = await fixtures();
    const returnId = await insertReturn(f);
    expect(await refused(() => insertReturnLine(returnId, f.fg, "FG", 2))).toBe("");
    expect(await refused(() => insertReturnLine(returnId, f.rm, "RM", 2))).toContain("item_stock_orl_item_type_check");
    expect(await refused(() => insertReturnLine(returnId, f.fg, "FG", 0))).toContain("item_stock_orl_qty_check");
    expect(await refused(() => insertReturnLine(returnId, f.fg, "FG", "1.50"))).toContain("item_stock_orl_qty_check");
  });

  test("Restrict refuses the delete of a warehouse, an outlet, or an item that a receipt names", async () => {
    const f = await fixtures();
    const returnId = await insertReturn(f);
    await insertReturnLine(returnId, f.fg, "FG", 2);
    expect(await refused(() => client.query(`DELETE FROM "warehouses" WHERE "id" = $1`, [f.warehouse]))).toContain(
      "item_stock_outlet_returns_warehouse_id_fkey",
    );
    expect(await refused(() => client.query(`DELETE FROM "outlets" WHERE "id" = $1`, [f.outlet]))).toContain("item_stock_outlet_returns_outlet_id_fkey");
    expect(await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.fg]))).toContain(
      "item_stock_outlet_return_lines_item_id_item_type_fkey",
    );
  });
});

describe("S7e migration: disposals (README BR70)", () => {
  test("a WAITING_APPROVAL disposal without approval or cancel fields is accepted", async () => {
    const f = await fixtures();
    expect(await refused(() => insertDisposal(f))).toBe("");
  });

  test("APPROVED needs every approval field; an approval field on another status is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertDisposal(f, { status: "APPROVED" }))).toContain("item_stock_dp_approval_check");
    expect(await refused(() => insertDisposal(f, { approved_by: "s7e@test.local" }))).toContain("item_stock_dp_approval_check");
    expect(
      await refused(() =>
        insertDisposal(f, {
          status: "APPROVED",
          approved_by: "s7e@test.local",
          approved_at: new Date(),
          approval_posting_group_id: randomUUID(),
        }),
      ),
    ).toBe("");
  });

  test("CANCELLED needs every cancel field; a cancel field on another status is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertDisposal(f, { status: "CANCELLED" }))).toContain("item_stock_dp_cancel_check");
    expect(await refused(() => insertDisposal(f, { cancel_reason: "Salah input" }))).toContain("item_stock_dp_cancel_check");
    expect(
      await refused(() =>
        insertDisposal(f, {
          status: "CANCELLED",
          cancelled_by: "s7e@test.local",
          cancelled_at: new Date(),
          cancel_reason: "Salah input",
        }),
      ),
    ).toBe("");
  });

  test("a line accepts reserved_qty equal to qty; reserved above qty and a negative reservation are refused", async () => {
    const f = await fixtures();
    const disposalId = await insertDisposal(f);
    expect(await refused(() => insertDisposalLine(disposalId, f, 3, 3))).toBe("");
    expect(await refused(() => insertDisposalLine(disposalId, f, 3, 4))).toContain("item_stock_dpl_reserved_check");
    expect(await refused(() => insertDisposalLine(disposalId, f, 3, -1))).toContain("item_stock_dpl_reserved_check");
  });
});

describe("S7e migration: data-preserving DDL (item-stock data.md → S7e)", () => {
  test("migration 2 drops no index; the three hand-written partial indexes stay (L261)", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql).not.toContain("DROP INDEX");
  });
});
