import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/qc-arrival-sj-document.migration.test.ts
// Runs on the real migrated tables (L021). One transaction holds the fixture and rolls back at the end.
// The trigger is deferred, so each case ends with SET CONSTRAINTS ALL IMMEDIATE inside a savepoint
// to make the commit-time check run on the spot.
const CHECK_VIOLATION = "23514";
const HASH = "a".repeat(64);
const OWNER_CHECK = "qc_attachments_document_type_owner_check";
const SJ_CONSTRAINT = "qc_arrival_delivery_note_document";

const INC_NEW = "a1000000-0000-4000-8000-000000000001";
const INC_REQUIRED = "a1000000-0000-4000-8000-000000000002";
const INC_LEGACY = "a1000000-0000-4000-8000-000000000003";
const ISSUE_1 = "e1000000-0000-4000-8000-000000000001";

const client = new Client({ connectionString: env.DATABASE_URL });

const FIXTURE = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('sjdoc-wh-qc', 'sjdoc-wh-qc', 'QC', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now()),
    ('sjdoc-wh-rm', 'sjdoc-wh-rm', 'RM', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990101, 'SJDOC-S', 'SJ Doc', 'sjdoc-s', now());
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('sjdoc-po', 'sjdoc-po', 990101, 'sjdoc-wh-rm', 'MANUAL', 'PARTIALLY_RECEIVED', 'IDR', 1, '2026-11-01', 0, 0, 0, 0,
     'a@test.local', 'a@test.local', now());
`;

const incomingSql = (id: string, slug: string, required: boolean): string => `
  INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
    "delivery_note_number", "delivery_note_date", "delivery_note_document_required", "created_by", "created_by_id", "updated_at")
  VALUES ('${id}', '${slug}', 'SJDOC-${slug}', 'sjdoc-po', 'sjdoc-wh-qc', 'sjdoc-wh-rm', 'SJ-${slug}', '2026-11-02',
    ${required}, 'a@test.local', 'actor-1', now())`;

const attachmentSql = (slug: string, ownerType: string, owner: { incoming?: string; issue?: string }, documentType: string): string => `
  INSERT INTO "qc_attachments" ("id", "slug", "owner_type", "incoming_id", "issue_id", "document_type", "title", "file_key",
    "original_name", "mime_type", "size_bytes", "uploaded_by", "idempotency_key", "request_hash")
  VALUES (gen_random_uuid(), '${slug}', '${ownerType}', ${owner.incoming ? `'${owner.incoming}'` : "NULL"},
    ${owner.issue ? `'${owner.issue}'` : "NULL"}, '${documentType}', 'Judul', 'qc/${slug}', 'f.pdf', 'application/pdf', 10,
    'a@test.local', gen_random_uuid(), '${HASH}')`;

type Refusal = { code: string | null; constraint: string | null };

let savepoint = 0;
// Runs the statements, then forces the deferred triggers to fire. Success and refusal both roll back
// to the savepoint, so every case starts from the same fixture.
async function attempt(...statements: string[]): Promise<Refusal> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    for (const statement of statements) await client.query(statement);
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    await client.query("SET CONSTRAINTS ALL DEFERRED");
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    return { code: null, constraint: null };
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    await client.query("SET CONSTRAINTS ALL DEFERRED");
    const failure = error as { code?: string; constraint?: string };
    return { code: failure.code ?? null, constraint: failure.constraint ?? null };
  }
}

beforeAll(async () => {
  await client.connect();
  await client.query("BEGIN");
  await client.query(FIXTURE);
  await client.query(incomingSql(INC_NEW, "new", false));
  await client.query(incomingSql(INC_LEGACY, "legacy", false));
  await client.query(`
    INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "qc_warehouse_id", "occurred_on",
      "recipient_name", "due_date", "created_by", "created_by_id", "updated_at")
    VALUES ('${ISSUE_1}', 'sjdoc-issue', 'SJDOC-ISS', 'LOAN', 'CUSTOMS', 'sjdoc-wh-qc', '2026-11-02',
      'Bea Cukai', '2026-11-20', 'a@test.local', 'actor-1', now())`);
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

describe("columns (BR1)", () => {
  test("document_type is a not null enum with default OTHER, delivery_note_document_required defaults to false", async () => {
    const { rows } = await client.query<{ column_name: string; is_nullable: string; column_default: string | null; udt_name: string }>(`
      SELECT column_name, is_nullable, column_default, udt_name FROM information_schema.columns
      WHERE table_schema = 'public' AND (
        (table_name = 'qc_attachments' AND column_name = 'document_type') OR
        (table_name = 'qc_incomings' AND column_name = 'delivery_note_document_required'))
      ORDER BY column_name`);
    expect(rows).toHaveLength(2);
    const documentType = rows.find((row) => row.column_name === "document_type")!;
    expect(documentType.udt_name).toBe("QCAttachmentDocumentType");
    expect(documentType.is_nullable).toBe("NO");
    expect(documentType.column_default).toContain("'OTHER'");
    const required = rows.find((row) => row.column_name === "delivery_note_document_required")!;
    expect(required.is_nullable).toBe("NO");
    expect(required.column_default).toBe("false");
  });

  test("the enum carries the contract values in order", async () => {
    const { rows } = await client.query<{ label: string }>(`
      SELECT e.enumlabel AS label FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'QCAttachmentDocumentType' ORDER BY e.enumsortorder`);
    expect(rows.map((row) => row.label)).toEqual(["DELIVERY_NOTE", "PACKING_LIST", "OTHER", "BERITA_ACARA"]);
  });
});

describe(`CHECK ${OWNER_CHECK}`, () => {
  test("refuses a Surat Jalan or Packing List file on an ISSUE owner and accepts OTHER", async () => {
    for (const documentType of ["DELIVERY_NOTE", "PACKING_LIST"]) {
      const refusal = await attempt(attachmentSql(`sjdoc-bad-${documentType}`, "ISSUE", { issue: ISSUE_1 }, documentType));
      expect(refusal).toEqual({ code: CHECK_VIOLATION, constraint: OWNER_CHECK });
    }
    expect((await attempt(attachmentSql("sjdoc-issue-other", "ISSUE", { issue: ISSUE_1 }, "OTHER"))).code).toBeNull();
  });

  test("accepts every document type on an INCOMING owner", async () => {
    for (const documentType of ["DELIVERY_NOTE", "PACKING_LIST", "OTHER"]) {
      expect((await attempt(attachmentSql(`sjdoc-inc-${documentType}`, "INCOMING", { incoming: INC_NEW }, documentType))).code).toBeNull();
    }
  });
});

describe(`constraint trigger ${SJ_CONSTRAINT}`, () => {
  test("refuses an arrival that requires a Surat Jalan file and has none at commit", async () => {
    const refusal = await attempt(incomingSql(INC_REQUIRED, "required", true));
    expect(refusal).toEqual({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
  });

  test("accepts the arrival when its Surat Jalan file is inserted after it in the same transaction", async () => {
    const refusal = await attempt(
      incomingSql(INC_REQUIRED, "required", true),
      attachmentSql("sjdoc-req-sj", "INCOMING", { incoming: INC_REQUIRED }, "DELIVERY_NOTE"),
    );
    expect(refusal.code).toBeNull();
  });

  test("refuses to soft delete, delete, or retype the last active Surat Jalan file", async () => {
    const last = "a1000000-0000-4000-8000-000000000006";
    await client.query(incomingSql(last, "last", true));
    await client.query(attachmentSql("sjdoc-last-sj", "INCOMING", { incoming: last }, "DELIVERY_NOTE"));
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    await client.query("SET CONSTRAINTS ALL DEFERRED");
    expect(await attempt(`UPDATE "qc_attachments" SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE slug = 'sjdoc-last-sj'`))
      .toEqual({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(await attempt(`UPDATE "qc_attachments" SET document_type = 'OTHER' WHERE slug = 'sjdoc-last-sj'`))
      .toEqual({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(await attempt(`DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-last-sj'`))
      .toEqual({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
  });

  test("accepts a soft delete of a Surat Jalan file while another active one remains", async () => {
    const refusal = await attempt(
      incomingSql("a1000000-0000-4000-8000-000000000004", "two", true),
      attachmentSql("sjdoc-two-a", "INCOMING", { incoming: "a1000000-0000-4000-8000-000000000004" }, "DELIVERY_NOTE"),
      attachmentSql("sjdoc-two-b", "INCOMING", { incoming: "a1000000-0000-4000-8000-000000000004" }, "DELIVERY_NOTE"),
      `UPDATE "qc_attachments" SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE slug = 'sjdoc-two-a'`,
    );
    expect(refusal.code).toBeNull();
  });

  test("an arrival saved before the change (flag false) stays valid with no file or with any file change", async () => {
    expect((await attempt(
      attachmentSql("sjdoc-legacy-sj", "INCOMING", { incoming: INC_LEGACY }, "DELIVERY_NOTE"),
      `UPDATE "qc_attachments" SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE slug = 'sjdoc-legacy-sj'`,
      `DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-legacy-sj'`,
    )).code).toBeNull();
  });

  test("refuses delivery_note_document_required going back to false, and refuses true on an arrival without a file", async () => {
    const withFile = "a1000000-0000-4000-8000-000000000005";
    expect(await attempt(
      incomingSql(withFile, "flag", true),
      attachmentSql("sjdoc-flag-sj", "INCOMING", { incoming: withFile }, "DELIVERY_NOTE"),
      `UPDATE "qc_incomings" SET delivery_note_document_required = false WHERE id = '${withFile}'`,
    )).toEqual({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
    expect(await attempt(`UPDATE "qc_incomings" SET delivery_note_document_required = true WHERE id = '${INC_LEGACY}'`))
      .toEqual({ code: CHECK_VIOLATION, constraint: SJ_CONSTRAINT });
  });
});

// N14 (T38): a row that cannot break the invariant must queue no deferred event. A pending event makes
// ALTER TABLE fail with "cannot ALTER TABLE because it has pending trigger events" (main's receipt-flow
// migration test hit this). These cases run no SET CONSTRAINTS, so a queued event stays pending.
describe(`constraint trigger ${SJ_CONSTRAINT} queues events only for rows that can break it`, () => {
  // The trigger on each table queues events on that table, so every case alters both tables.
  const ALTER_TABLE = `ALTER TABLE "qc_incomings" ADD COLUMN "sjdoc_probe" TEXT;
    ALTER TABLE "qc_attachments" ADD COLUMN "sjdoc_probe" TEXT`;
  const DROP_COLUMN = `ALTER TABLE "qc_incomings" DROP COLUMN "sjdoc_probe";
    ALTER TABLE "qc_attachments" DROP COLUMN "sjdoc_probe"`;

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

  test("an arrival with delivery_note_document_required = false allows ALTER TABLE in the same transaction", async () => {
    expect(await runInSavepoint(incomingSql("a1000000-0000-4000-8000-000000000011", "alter-false", false), ALTER_TABLE, DROP_COLUMN))
      .toBeNull();
  });

  // The insert is flushed first: Postgres drops the pending event of a row that is inserted and then
  // changed in one transaction, which would hide the event under test.
  const FLUSH = ["SET CONSTRAINTS ALL IMMEDIATE", "SET CONSTRAINTS ALL DEFERRED"];

  // A WHEN clause cannot read another table, so a change of an ACTIVE Surat Jalan file queues an event
  // whatever the arrival flag is (the function then accepts a flag-false arrival). The next three cases
  // cover the files the clause does exclude.
  test("a change of an already soft deleted Surat Jalan file allows ALTER TABLE", async () => {
    expect(await runInSavepoint(
      attachmentSql("sjdoc-alter-soft", "INCOMING", { incoming: INC_LEGACY }, "DELIVERY_NOTE"),
      `UPDATE "qc_attachments" SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE slug = 'sjdoc-alter-soft'`,
      ...FLUSH,
      `UPDATE "qc_attachments" SET document_type = 'OTHER' WHERE slug = 'sjdoc-alter-soft'`,
      `DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-alter-soft'`,
      ALTER_TABLE,
      DROP_COLUMN,
    )).toBeNull();
  });

  test("a delete of an OTHER file allows ALTER TABLE", async () => {
    expect(await runInSavepoint(
      attachmentSql("sjdoc-alter-other", "INCOMING", { incoming: INC_LEGACY }, "OTHER"),
      ...FLUSH,
      `DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-alter-other'`,
      ALTER_TABLE,
      DROP_COLUMN,
    )).toBeNull();
  });

  test("a change of a file owned by an ISSUE allows ALTER TABLE", async () => {
    expect(await runInSavepoint(
      attachmentSql("sjdoc-alter-issue", "ISSUE", { issue: ISSUE_1 }, "OTHER"),
      ...FLUSH,
      `UPDATE "qc_attachments" SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE slug = 'sjdoc-alter-issue'`,
      `DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-alter-issue'`,
      ALTER_TABLE,
      DROP_COLUMN,
    )).toBeNull();
  });

  test("a delete of an active Surat Jalan file still queues the event (ALTER TABLE is refused)", async () => {
    const message = await runInSavepoint(
      attachmentSql("sjdoc-alter-active", "INCOMING", { incoming: INC_LEGACY }, "DELIVERY_NOTE"),
      ...FLUSH,
      `DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-alter-active'`,
      `ALTER TABLE "qc_attachments" ADD COLUMN "sjdoc_probe" TEXT`,
    );
    expect(message).toContain("pending trigger events");
  });

  // Changed by arrival-document (data.md, Trigger change): the attachment trigger now watches PACKING_LIST too.
  test("a delete of a Packing List file queues the event (ALTER TABLE is refused)", async () => {
    const required = "a1000000-0000-4000-8000-000000000013";
    const message = await runInSavepoint(
      incomingSql(required, "alter-pl-req", true),
      attachmentSql("sjdoc-alter-pl-sj", "INCOMING", { incoming: required }, "DELIVERY_NOTE"),
      attachmentSql("sjdoc-alter-pl-pl", "INCOMING", { incoming: required }, "PACKING_LIST"),
      ...FLUSH,
      `DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-alter-pl-pl'`,
      `ALTER TABLE "qc_attachments" ADD COLUMN "sjdoc_probe" TEXT`,
    );
    expect(message).toContain("pending trigger events");
  });

  test("an unrelated attachment or arrival update queues no event", async () => {
    expect(await runInSavepoint(
      attachmentSql("sjdoc-alter-pl", "INCOMING", { incoming: INC_LEGACY }, "OTHER"),
      ...FLUSH,
      `UPDATE "qc_attachments" SET title = 'Baru' WHERE slug = 'sjdoc-alter-pl'`,
      `DELETE FROM "qc_attachments" WHERE slug = 'sjdoc-alter-pl'`,
      `UPDATE "qc_incomings" SET delivery_note_document_required = false WHERE id = '${INC_LEGACY}'`,
      ALTER_TABLE,
      DROP_COLUMN,
    )).toBeNull();
  });

  test("an arrival with delivery_note_document_required = true still queues the event (ALTER TABLE is refused)", async () => {
    const message = await runInSavepoint(incomingSql("a1000000-0000-4000-8000-000000000012", "alter-true", true), ALTER_TABLE);
    expect(message).toContain("pending trigger events");
  });
});
