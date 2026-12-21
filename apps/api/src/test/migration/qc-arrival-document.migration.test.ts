import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/qc-arrival-document.migration.test.ts
// Migration 20261210052813_qc_arrival_document_optional_sj (docs/modules/qc/arrival-document/data.md:
// Invariants I1-I4, Trigger change). Runs on the real migrated tables (L021). One transaction holds the
// fixture and rolls back at the end. The trigger is deferred, so each case forces the commit-time check
// inside a savepoint with SET CONSTRAINTS ALL IMMEDIATE.
// Migration 20261221090800_qc_receive_packing_list replaces I1 and I3: the receive needs a Packing List, and the Surat Jalan data
// is optional (docs/modules/qc/final-decision/data.md I8).
const CHECK_VIOLATION = "23514";
const HASH = "a".repeat(64);
const SJ_CONSTRAINT = "qc_arrival_delivery_note_document";
const NEEDS_SJ_OR_PL = "needs at least one active DELIVERY_NOTE or PACKING_LIST file";
const NEEDS_PL = "needs at least one active PACKING_LIST file";
const NEEDS_SJ = "needs at least one active DELIVERY_NOTE file";
const FLAG_BACK_TO_FALSE = "cannot go back to false";
const FLUSH = ["SET CONSTRAINTS ALL IMMEDIATE", "SET CONSTRAINTS ALL DEFERRED"];

const client = new Client({ connectionString: env.DATABASE_URL });

const FIXTURE = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('qcdoc-wh-qc', 'qcdoc-wh-qc', 'QC', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now()),
    ('qcdoc-wh-rm', 'qcdoc-wh-rm', 'RM', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990102, 'QCDOC-S', 'QC Doc', 'qcdoc-s', now());
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('qcdoc-po', 'qcdoc-po', 990102, 'qcdoc-wh-rm', 'MANUAL', 'PARTIALLY_RECEIVED', 'IDR', 1, '2026-11-01', 0, 0, 0, 0,
     'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_receipts" ("id", "slug", "po_id", "po_version", "receipt_number", "receipt_date", "type",
    "warehouse_id", "idempotency_key", "request_hash", "created_by") VALUES
    ('qcdoc-rcpt', 'qcdoc-rcpt', 'qcdoc-po', 1, 'RCPT-QCDOC', '2026-11-03', 'RECEIPT', 'qcdoc-wh-rm',
     gen_random_uuid(), '${HASH}', 'a@test.local');
`;

// An arrival row. Defaults: AWAITING_RECEIPT, SJ number and SJ date set, flag false.
type IncomingOptions = {
  status?: "AWAITING_RECEIPT" | "QUANTITY_CHECK" | "CANCELLED";
  sjNumber?: boolean;
  sjDate?: boolean;
  required?: boolean;
};

const incomingSql = (id: string, slug: string, options: IncomingOptions = {}): string => {
  const status = options.status ?? "AWAITING_RECEIPT";
  const received = status === "QUANTITY_CHECK";
  const cancelled = status === "CANCELLED";
  const sjNumber = options.sjNumber ?? true;
  const sjDate = options.sjDate ?? true;
  return `INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
    "delivery_note_number", "delivery_note_date", "delivery_note_document_required", "status", "receipt_id", "received_on", "cancelled_at", "cancel_reason",
    "created_by", "created_by_id", "updated_at")
  VALUES ('${id}', '${slug}', 'QCDOC-${slug}', 'qcdoc-po', 'qcdoc-wh-qc', 'qcdoc-wh-rm',
    ${sjNumber ? `'SJ-${slug}'` : "NULL"}, ${sjDate ? "'2026-11-02'" : "NULL"}, ${options.required ?? false}, '${status}',
    ${received ? "'qcdoc-rcpt'" : "NULL"}, ${received ? "'2026-11-03'" : "NULL"},
    ${cancelled ? "now()" : "NULL"}, ${cancelled ? "'Uji'" : "NULL"}, 'a@test.local', 'actor-1', now())`;
};

// The receive: moves an AWAITING_RECEIPT arrival to QUANTITY_CHECK with SJ data and a receipt.
const receiveSql = (id: string, flag: boolean): string => `
  UPDATE "qc_incomings" SET "status" = 'QUANTITY_CHECK', "delivery_note_number" = 'SJ-QCDOC', "delivery_note_date" = '2026-11-02',
    "receipt_id" = 'qcdoc-rcpt', "received_on" = '2026-11-03', "delivery_note_document_required" = ${flag}
  WHERE "id" = '${id}'`;

const attachmentSql = (slug: string, incomingId: string, documentType: string): string => `
  INSERT INTO "qc_attachments" ("id", "slug", "owner_type", "incoming_id", "issue_id", "document_type", "title", "file_key",
    "original_name", "mime_type", "size_bytes", "uploaded_by", "idempotency_key", "request_hash")
  VALUES (gen_random_uuid(), '${slug}', 'INCOMING', '${incomingId}', NULL, '${documentType}', 'Judul', 'qc/${slug}', 'f.pdf',
    'application/pdf', 10, 'a@test.local', gen_random_uuid(), '${HASH}')`;

const softDeleteSql = (slug: string): string =>
  `UPDATE "qc_attachments" SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE slug = '${slug}'`;

type Refusal = { code: string | null; constraint: string | null; message: string | null };
const ACCEPTED: Refusal = { code: null, constraint: null, message: null };

let savepoint = 0;
// Runs the statements, then forces the deferred triggers to fire. Success and refusal both roll back
// to the savepoint, so every case starts from the same fixture.
async function attempt(...statements: string[]): Promise<Refusal> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    for (const statement of statements) await client.query(statement);
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    return ACCEPTED;
  } catch (error) {
    const failure = error as { code?: string; constraint?: string; message?: string };
    return { code: failure.code ?? null, constraint: failure.constraint ?? null, message: failure.message ?? null };
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    await client.query("SET CONSTRAINTS ALL DEFERRED");
  }
}

// Returns the error message of the first failing statement, or null when every statement succeeds.
async function runInSavepoint(...statements: string[]): Promise<string | null> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    for (const statement of statements) await client.query(statement);
    return null;
  } catch (error) {
    return (error as Error).message;
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    await client.query("SET CONSTRAINTS ALL DEFERRED");
  }
}

beforeAll(async () => {
  await client.connect();
  await client.query("BEGIN");
  await client.query(FIXTURE);
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

describe("the SJ number and SJ date are optional in every status (final-decision BR24)", () => {
  test("accepts NULL SJ data before and after the receive, and on a cancelled arrival", async () => {
    for (const [index, status] of (["AWAITING_RECEIPT", "QUANTITY_CHECK", "CANCELLED"] as const).entries()) {
      expect(await attempt(incomingSql(`b1000000-0000-4000-8000-00000000000${index + 1}`, `i1-${index}`, { status, sjNumber: false, sjDate: false }))).toEqual(ACCEPTED);
    }
  });
});

describe("AC1, AC13, AB5 / I2 AWAITING_RECEIPT accepts a Packing List file", () => {
  test("AC1 / I2: commits an AWAITING_RECEIPT arrival with NULL SJ data and one Packing List file", async () => {
    const refusal = await attempt(
      incomingSql("b2000000-0000-4000-8000-000000000001", "pl-only", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-pl-only", "b2000000-0000-4000-8000-000000000001", "PACKING_LIST"),
    );
    expect(refusal).toEqual(ACCEPTED);
  });

  test("AC13 / I2: refuses the soft delete of the last Packing List file of an AWAITING_RECEIPT arrival", async () => {
    const id = "b2000000-0000-4000-8000-000000000002";
    const refusal = await attempt(
      incomingSql(id, "pl-soft", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-pl-soft", id, "PACKING_LIST"),
      ...FLUSH,
      softDeleteSql("qcdoc-pl-soft"),
    );
    expect(refusal).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(refusal.message).toContain(NEEDS_SJ_OR_PL);
  });

  test("AB5 / I2: refuses the hard delete of the last Packing List file of an AWAITING_RECEIPT arrival", async () => {
    const id = "b2000000-0000-4000-8000-000000000003";
    const refusal = await attempt(
      incomingSql(id, "pl-hard", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-pl-hard", id, "PACKING_LIST"),
      ...FLUSH,
      `DELETE FROM "qc_attachments" WHERE slug = 'qcdoc-pl-hard'`,
    );
    expect(refusal).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
  });

  test("AB5 / I2: refuses a type change of the last Packing List file to OTHER", async () => {
    const id = "b2000000-0000-4000-8000-000000000004";
    const refusal = await attempt(
      incomingSql(id, "pl-type", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-pl-type", id, "PACKING_LIST"),
      ...FLUSH,
      `UPDATE "qc_attachments" SET document_type = 'OTHER' WHERE slug = 'qcdoc-pl-type'`,
    );
    expect(refusal).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
  });
});

describe("I8 QUANTITY_CHECK needs an active Packing List file (final-decision BR24)", () => {
  test("AC33 / I8: refuses the receive with only a Surat Jalan file", async () => {
    const id = "b3000000-0000-4000-8000-000000000001";
    const refusal = await attempt(
      incomingSql(id, "rcv-no-pl", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-rcv-sj", id, "DELIVERY_NOTE"),
      ...FLUSH,
      receiveSql(id, true),
    );
    expect(refusal).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(refusal.message).toContain(NEEDS_PL);
  });

  test("AC32 / I8: commits the receive with only a Packing List file", async () => {
    const id = "b3000000-0000-4000-8000-000000000002";
    const refusal = await attempt(
      incomingSql(id, "rcv-pl", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-rcv-pl", id, "PACKING_LIST"),
      ...FLUSH,
      receiveSql(id, true),
    );
    expect(refusal).toEqual(ACCEPTED);
  });

  test("I8: a received arrival keeps its last Packing List, also when a Surat Jalan stays", async () => {
    const id = "b3000000-0000-4000-8000-000000000004";
    const refusal = await attempt(
      incomingSql(id, "rcv-both", { required: true }),
      attachmentSql("qcdoc-both-pl", id, "PACKING_LIST"),
      attachmentSql("qcdoc-both-sj", id, "DELIVERY_NOTE"),
      ...FLUSH,
      receiveSql(id, true),
      ...FLUSH,
      softDeleteSql("qcdoc-both-pl"),
    );
    expect(refusal).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(refusal.message).toContain(NEEDS_PL);
  });

  // The old rule let an arrival with a Surat Jalan only through. No statement can make such a row now, so the trigger is off for it.
  const receivedBefore = (id: string, slug: string, files: string[]): string[] => [
    `ALTER TABLE "qc_incomings" DISABLE TRIGGER "qc_arrival_delivery_note_document_incoming_insert"`,
    incomingSql(id, slug, { status: "QUANTITY_CHECK", required: true }),
    ...files.map((file) => attachmentSql(file, id, "DELIVERY_NOTE")),
    `ALTER TABLE "qc_incomings" ENABLE TRIGGER "qc_arrival_delivery_note_document_incoming_insert"`,
    ...FLUSH,
  ];

  test("I8: an arrival received before the rule keeps one of its two Surat Jalan files, and not zero", async () => {
    const id = "b3000000-0000-4000-8000-000000000005";
    expect(await attempt(...receivedBefore(id, "old-two", ["qcdoc-old-1", "qcdoc-old-2"]), softDeleteSql("qcdoc-old-1"))).toEqual(ACCEPTED);
    const last = await attempt(...receivedBefore("b3000000-0000-4000-8000-000000000006", "old-one", ["qcdoc-old-3"]), softDeleteSql("qcdoc-old-3"));
    expect(last).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(last.message).toContain(NEEDS_SJ);
  });

  test("AC7 / I3: a count or decision status change after QUANTITY_CHECK queues no event", async () => {
    const id = "b3000000-0000-4000-8000-000000000003";
    const message = await runInSavepoint(
      incomingSql(id, "cnt", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-cnt-pl", id, "PACKING_LIST"),
      ...FLUSH,
      receiveSql(id, true),
      ...FLUSH,
      `UPDATE "qc_incomings" SET "status" = 'QUALITY_CHECK' WHERE "id" = '${id}'`,
      ...FLUSH,
      `UPDATE "qc_incomings" SET "status" = 'INSPECTION_COMPLETED' WHERE "id" = '${id}'`,
      "ALTER TABLE \"qc_incomings\" ADD COLUMN \"sjdoc_probe\" TEXT",
      "ALTER TABLE \"qc_incomings\" DROP COLUMN \"sjdoc_probe\"",
    );
    expect(message).toBeNull();
  });
});

describe("A1 / I2, I3 legacy arrival with delivery_note_document_required = false", () => {
  test("A1 / I3: a legacy arrival with the flag false moves to QUANTITY_CHECK without an SJ file and queues no event", async () => {
    const id = "b4000000-0000-4000-8000-000000000001";
    const refusal = await attempt(
      incomingSql(id, "legacy-rcv", { sjNumber: false, sjDate: false }),
      ...FLUSH,
      receiveSql(id, false),
    );
    expect(refusal).toEqual(ACCEPTED);
  });

  test("A1 / I3: setting the flag of that legacy arrival to true needs a Packing List file", async () => {
    const id = "b4000000-0000-4000-8000-000000000002";
    const refusal = await attempt(
      incomingSql(id, "legacy-flag", { sjNumber: false, sjDate: false }),
      ...FLUSH,
      receiveSql(id, true),
    );
    expect(refusal).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(refusal.message).toContain(NEEDS_PL);
  });

  test("A1 / I3: the same legacy arrival commits with a Packing List file when its flag goes true", async () => {
    const id = "b4000000-0000-4000-8000-000000000003";
    const refusal = await attempt(
      incomingSql(id, "legacy-ok", { sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-legacy-pl", id, "PACKING_LIST"),
      ...FLUSH,
      receiveSql(id, true),
    );
    expect(refusal).toEqual(ACCEPTED);
  });
});

describe("I4 delivery_note_document_required never goes from true to false", () => {
  test("I4: refuses true to false on an AWAITING_RECEIPT arrival that has a Packing List file", async () => {
    const id = "b5000000-0000-4000-8000-000000000001";
    const refusal = await attempt(
      incomingSql(id, "i4-await", { required: true, sjNumber: false, sjDate: false }),
      attachmentSql("qcdoc-i4-pl", id, "PACKING_LIST"),
      ...FLUSH,
      `UPDATE "qc_incomings" SET delivery_note_document_required = false WHERE id = '${id}'`,
    );
    expect(refusal).toMatchObject({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(refusal.message).toContain(FLAG_BACK_TO_FALSE);
  });
});
