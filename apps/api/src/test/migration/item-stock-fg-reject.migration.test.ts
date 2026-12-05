import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-fg-reject.migration.test.ts
// S7b contract lock (docs/modules/warehouse/item-stock/data.md → Data rules 8, 11, 12).
// Runs on the real migrated tables inside one transaction that rolls back (L021). The target must be a `_test` database.
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock-fg-reject migration test needs a _test database");
  await client.connect();
});
afterAll(async () => { await client.end(); });
beforeEach(async () => { await client.query("BEGIN"); });
afterEach(async () => { await client.query("ROLLBACK"); });

type Fixtures = { item: string; warehouse: string };

async function fixtures(): Promise<Fixtures> {
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ('isr-unit','Isr Unit') RETURNING id`);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987654) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('isr-cat','Isr Cat') RETURNING id`);
  const item = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,'FR-AAA','FG','Fr Aaa',$1,$2,$3,'UNISEX'::"GENDER",now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id]);
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,'isr-prd','Isr Prd',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`);
  return { item: item.rows[0]!.id, warehouse: warehouse.rows[0]!.id };
}

type DocumentOverrides = Partial<{
  item_type: string; operation: string; from_condition: string; to_condition: string; qty: number | string;
  status: string; version: number; reason: string; reversal_of_id: string | null; number: string; key: string; id: string;
}>;

async function insertDocument(f: Fixtures, o: DocumentOverrides = {}): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO "item_stock_condition_documents"
       ("id","slug","document_number","version","status","operation","item_id","item_type","warehouse_id","from_condition","to_condition",
        "qty","occurred_on","reason","idempotency_scope","idempotency_key","request_hash","reversal_of_id","created_by","updated_at")
     VALUES (COALESCE($1::uuid, gen_random_uuid()), gen_random_uuid()::text, $2, $3, $4::"ConditionDocumentStatus", $5::"ConditionDocumentOperation",
        $6, $7::"ItemType", $8, $9::"StockCondition", $10::"StockCondition", $11, '2026-12-02', $12, 'ITEM_STOCK_REJECT',
        COALESCE($13::uuid, gen_random_uuid()), repeat('a', 64), $14::uuid, 'isr@test.local', now())
     RETURNING id`,
    [
      o.id ?? null,
      o.number ?? `IRJ-202612-${Math.floor(Math.random() * 90000 + 10000)}`,
      o.version ?? 1,
      o.status ?? "POSTED",
      o.operation ?? "RECLASSIFY",
      f.item,
      o.item_type ?? "FG",
      f.warehouse,
      o.from_condition ?? "GOOD",
      o.to_condition ?? "REJECT",
      o.qty ?? 3,
      o.reason ?? "Cacat kemasan",
      o.key ?? null,
      o.reversal_of_id ?? null,
    ]);
  return rows[0]!.id;
}

function insertMovement(f: Fixtures, group: string, documentId: string | null) {
  return client.query(
    `INSERT INTO "item_stock_movements"
       ("item_id","item_type","warehouse_id","stock_condition","movement_type","qty","qty_before","qty_after","reason","actor","posting_group_id","condition_document_id")
     VALUES ($1,'FG',$2,'GOOD','OUT'::"MovementType",3,10,7,'Reject','isr@test.local',$3::uuid,$4::uuid)`,
    [f.item, f.warehouse, group, documentId]);
}

function insertAttachment(documentId: string, o: { size?: number; mime?: string; title?: string; fileKey?: string } = {}) {
  return client.query(
    `INSERT INTO "item_stock_document_attachments"
       ("id","slug","document_id","title","file_key","original_name","mime_type","size_bytes","uploaded_by","idempotency_key","request_hash")
     VALUES (gen_random_uuid(), gen_random_uuid()::text, $1::uuid, $2, $3, 'foto.png', $4, $5, 'isr@test.local', gen_random_uuid(), repeat('b', 64))`,
    [documentId, o.title ?? "Foto", o.fileKey ?? `item-stock/reject/${documentId}/${crypto.randomUUID()}.png`, o.mime ?? "image/png", o.size ?? 1024]);
}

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

describe("Migration: item stock FG reject (data.md Data rules 8, 11, 12)", () => {
  test("a valid reject document and a valid reversal document are accepted", async () => {
    const f = await fixtures();
    const original = await insertDocument(f);
    const reversal = await insertDocument(f, {
      operation: "REVERSAL", from_condition: "REJECT", to_condition: "GOOD", reversal_of_id: original, number: "IRR-202612-00001",
    });
    expect(reversal).not.toBe(original);
  });

  const documentCases: Array<[string, string, DocumentOverrides]> = [
    ["item_stock_cd_item_type_check", "item type RM", { item_type: "RM" }],
    ["item_stock_cd_qty_check", "qty 0", { qty: 0 }],
    ["item_stock_cd_whole_qty_check", "qty 1.50", { qty: "1.50" }],
    ["item_stock_cd_direction_check", "reject GOOD to HOLD", { to_condition: "HOLD" }],
    ["item_stock_cd_direction_check", "reject REJECT to GOOD", { from_condition: "REJECT", to_condition: "GOOD" }],
    ["item_stock_cd_reversal_check", "reversal without reversal_of_id", { operation: "REVERSAL", from_condition: "REJECT", to_condition: "GOOD" }],
    ["item_stock_cd_reversal_status_check", "reversal with status REVERSED", { operation: "REVERSAL", from_condition: "REJECT", to_condition: "GOOD", status: "REVERSED" }],
    ["item_stock_cd_version_check", "version 0", { version: 0 }],
    ["item_stock_cd_reason_check", "blank reason", { reason: "   " }],
  ];

  for (const [name, label, overrides] of documentCases) {
    test(`${name} refuses ${label}`, async () => {
      const f = await fixtures();
      const original = overrides.operation === "REVERSAL" && !("reversal_of_id" in overrides) && name !== "item_stock_cd_reversal_check"
        ? await insertDocument(f)
        : null;
      const message = await refused(() => insertDocument(f, { ...(original ? { reversal_of_id: original } : {}), ...overrides }));
      expect(message).toContain(name);
    });
  }

  test("reversal_of_id is unique: a document is reversed once (AC17)", async () => {
    const f = await fixtures();
    const original = await insertDocument(f);
    const reversal = { operation: "REVERSAL", from_condition: "REJECT", to_condition: "GOOD", reversal_of_id: original };
    await insertDocument(f, { ...reversal, number: "IRR-202612-00001" });
    const message = await refused(() => insertDocument(f, { ...reversal, number: "IRR-202612-00002" }));
    expect(message).toContain("item_stock_condition_documents_reversal_of_id_key");
  });

  test("the same idempotency scope and key is refused", async () => {
    const f = await fixtures();
    const key = crypto.randomUUID();
    await insertDocument(f, { key });
    const message = await refused(() => insertDocument(f, { key }));
    expect(message).toContain("item_stock_condition_documents_idempotency_key");
  });

  test("a movement of a document needs the same posting group; a null column is accepted (rule 11)", async () => {
    const f = await fixtures();
    const documentId = await insertDocument(f);
    await insertMovement(f, documentId, documentId);
    const other = crypto.randomUUID();
    const message = await refused(() => insertMovement(f, other, documentId));
    expect(message).toContain("item_stock_movements_document_group_check");
    await insertMovement(f, other, null);
    const row = await client.query<{ condition_document_id: string | null }>(
      `SELECT condition_document_id FROM "item_stock_movements" WHERE posting_group_id = $1::uuid`, [other]);
    expect(row.rows[0]?.condition_document_id).toBeNull();
  });

  test("the foreign key refuses a delete of a document that has a movement", async () => {
    const f = await fixtures();
    const documentId = await insertDocument(f);
    await insertMovement(f, documentId, documentId);
    const message = await refused(() => client.query(`DELETE FROM "item_stock_condition_documents" WHERE id = $1::uuid`, [documentId]));
    expect(message).toContain("item_stock_movements_condition_document_id_fkey");
  });

  test("the foreign key refuses a delete of a document that has an attachment", async () => {
    const f = await fixtures();
    const documentId = await insertDocument(f);
    await insertAttachment(documentId);
    const message = await refused(() => client.query(`DELETE FROM "item_stock_condition_documents" WHERE id = $1::uuid`, [documentId]));
    expect(message).toContain("item_stock_document_attachments_document_id_fkey");
  });

  test("an attachment of 50 MiB with an allowed MIME type is accepted", async () => {
    const f = await fixtures();
    const documentId = await insertDocument(f);
    for (const mime of ["application/pdf", "image/jpeg", "image/png", "image/webp"]) {
      await insertAttachment(documentId, { size: 52428800, mime });
    }
  });

  const attachmentCases: Array<[string, string, { size?: number; mime?: string; title?: string }]> = [
    ["item_stock_da_size_check", "size 0", { size: 0 }],
    ["item_stock_da_size_check", "size above 50 MiB", { size: 52428801 }],
    ["item_stock_da_mime_check", "text/html", { mime: "text/html" }],
    ["item_stock_da_title_check", "blank title", { title: "  " }],
  ];

  for (const [name, label, overrides] of attachmentCases) {
    test(`${name} refuses ${label}`, async () => {
      const f = await fixtures();
      const documentId = await insertDocument(f);
      const message = await refused(() => insertAttachment(documentId, overrides));
      expect(message).toContain(name);
    });
  }

  test("an old movement row keeps a null condition_document_id", async () => {
    const column = await client.query<{ is_nullable: string }>(
      `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'item_stock_movements' AND column_name = 'condition_document_id'`);
    expect(column.rows[0]?.is_nullable).toBe("YES");
    const f = await fixtures();
    await insertMovement(f, crypto.randomUUID(), null);
    const nonNull = await client.query(`SELECT 1 FROM "item_stock_movements" WHERE condition_document_id IS NOT NULL`);
    expect(nonNull.rowCount).toBe(0);
  });

  test("the document number search index uses gin_trgm_ops, and the partial indexes of other modules stay", async () => {
    const index = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'item_stock_cd_number_trgm_idx'`);
    expect(index.rows[0]?.indexdef).toContain("gin_trgm_ops");
    const kept = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE indexname IN ('prqc_reject_replace_one_per_followup','prqc_reject_replace_reversal_one_per_followup','stock_opnames_one_active_per_warehouse')`);
    expect(kept.rowCount).toBe(3);
  });

  // S7e (migration 1) appends IRT, IRO, IPM after IRR.
  test("the document sequence type has IRJ and IRR after SO, and the S7e values after them", async () => {
    const { rows } = await client.query<{ value: string }>(`SELECT unnest(enum_range(NULL::"StockDocumentSequenceType"))::text AS value`);
    expect(rows.map((row) => row.value)).toEqual(["RJF", "RJR", "TRF", "SO", "IRJ", "IRR", "IRT", "IRO", "IPM"]);
  });
});
