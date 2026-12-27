import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// purchase-payment T18 (BR11, BR12, BR13; D09, D10, D11, D14). Run only this path:
//   NODE_ENV=test bun test --serial src/test/migration/purchase-payment.migration.test.ts
// The real SQL of the three T5 migrations runs on a scratch schema. The schema holds notifications, term documents, roles,
// and purchase orders as they were before T5, with old rows in each. LIKE copies no foreign key, so the new foreign keys
// point at the scratch tables. Every refusal case runs in one transaction that always rolls back.
const SCHEMA = "test_purchase_payment";
const MIGRATION_DIR = "../../../prisma/migrations";
const TYPE_MIGRATION = new URL(`${MIGRATION_DIR}/20261231050000_purchase_payment_reminder_type/migration.sql`, import.meta.url);
const TABLE_MIGRATION = new URL(`${MIGRATION_DIR}/20261231050100_purchase_payment_reminder/migration.sql`, import.meta.url);
const KEY_MIGRATION = new URL(`${MIGRATION_DIR}/20261231050200_purchase_payment_read_key/migration.sql`, import.meta.url);

type DbError = Error & { code?: string; constraint?: string };
type Refusal = { code: string; constraint?: string | undefined } | null;

const COUNT = "7a1d2c3b-0000-4000-8000-000000000001";
const KEY_A = "7a1d2c3b-0000-4000-8000-0000000000b1";
const KEY_B = "7a1d2c3b-0000-4000-8000-0000000000b2";
const PAYMENT_READ = "purchase:payment:read";
// ON DELETE RESTRICT answers 23001 or 23503, by PostgreSQL version (L358).
const RESTRICTED = /^(23001|23503)$/;

describe("20261231050000..20261231050200 purchase payment", () => {
  const scratch = new Client({ connectionString: env.DATABASE_URL });
  const check = (constraint: string): Refusal => ({ code: "23514", constraint });
  const restricted = (constraint: string) => ({ code: expect.stringMatching(RESTRICTED), constraint });
  let oldNotificationsBefore: unknown;
  let oldDocumentsBefore: unknown;

  /** Runs the statements in one transaction that always rolls back. Returns the first refusal, or null. */
  async function refusalOf(...statements: string[]): Promise<Refusal> {
    await scratch.query("BEGIN");
    try {
      for (const statement of statements) await scratch.query(statement);
      return null;
    } catch (error) {
      const { code, constraint } = error as DbError;
      return { code: code ?? "unknown", constraint };
    } finally {
      await scratch.query("ROLLBACK");
    }
  }

  const oldNotifications = async (): Promise<unknown> =>
    (await scratch.query(`SELECT jsonb_agg(to_jsonb(n) - 'reminder_id' ORDER BY n."id") AS "rows" FROM "${SCHEMA}"."notifications" n`)).rows[0];
  const oldDocuments = async (): Promise<unknown> =>
    (await scratch.query(
      `SELECT jsonb_agg(to_jsonb(d) - 'invoice_number' - 'invoice_date' - 'idempotency_key' - 'request_hash' ORDER BY d."id") AS "rows"
         FROM "${SCHEMA}"."purchase_order_payment_term_documents" d`,
    )).rows[0];

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the purchase payment migration test needs a _test database");
    await scratch.connect();
    await scratch.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await scratch.query(`CREATE SCHEMA "${SCHEMA}"`);
    await scratch.query(`SET search_path TO "${SCHEMA}", public`);
    // LIKE copies no foreign key. A dropped column drops the CHECK rules, unique keys, and indexes that use it.
    await scratch.query(`CREATE TABLE "purchase_orders" (LIKE public."purchase_orders" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await scratch.query(`CREATE TABLE "roles" (LIKE public."roles" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await scratch.query(`CREATE TABLE "notifications" (LIKE public."notifications" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await scratch.query(`ALTER TABLE "notifications" DROP COLUMN "reminder_id"`);
    await scratch.query(`ALTER TABLE "notifications" DROP CONSTRAINT IF EXISTS "notifications_source_check"`);
    // The pre-T5 enum lives in the scratch schema, so the type migration upgrades this copy and not public (search_path).
    await scratch.query(`CREATE TYPE "NotificationType" AS ENUM ('PO_PAYMENT_RECORDED', 'QC_COUNT_DIFFERENCE', 'QC_RECEIVE_DIFFERENCE')`);
    await scratch.query(`ALTER TABLE "notifications" ALTER COLUMN "type" TYPE "${SCHEMA}"."NotificationType" USING "type"::text::"${SCHEMA}"."NotificationType"`);
    // The rule of 20261222090100_qc_receive_notification, before T5.
    await scratch.query(`ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_check" CHECK (
      ("type" = 'PO_PAYMENT_RECORDED' AND "payment_id" IS NOT NULL AND "count_id" IS NULL AND "receipt_id" IS NULL)
      OR ("type" = 'QC_COUNT_DIFFERENCE' AND "count_id" IS NOT NULL AND "payment_id" IS NULL AND "receipt_id" IS NULL)
      OR ("type" = 'QC_RECEIVE_DIFFERENCE' AND "receipt_id" IS NOT NULL AND "payment_id" IS NULL AND "count_id" IS NULL))`);
    await scratch.query(`CREATE TABLE "purchase_order_payment_term_documents" (LIKE public."purchase_order_payment_term_documents" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    for (const column of ["invoice_number", "invoice_date", "idempotency_key", "request_hash"]) {
      await scratch.query(`ALTER TABLE "purchase_order_payment_term_documents" DROP COLUMN "${column}"`);
    }

    // Old rows. The purchase orders carry no terms: they only give the reminder foreign key a target.
    for (const id of ["po", "po-2"]) {
      await scratch.query(
        `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
           "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
           "payment_status", "created_by", "updated_by", "updated_at")
         VALUES ($1::TEXT, $1::VARCHAR, 1, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0,
           'UNPAID'::"PurchaseOrderPaymentStatus", 'test', 'test', CURRENT_TIMESTAMP)`,
        [id],
      );
    }
    await scratch.query(`
      INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "count_id", "receipt_id", "category", "created_at") VALUES
        ('old-pay', 'ntf-old-pay', 'acc', 'PO_PAYMENT_RECORDED', 'po', 'pay', NULL, NULL, 'IMPORT', '2026-12-12 03:00:00'),
        ('old-count', 'ntf-old-count', 'acc', 'QC_COUNT_DIFFERENCE', 'po', NULL, '${COUNT}', NULL, 'LOCAL', '2026-12-17 03:00:00'),
        ('old-recv', 'ntf-old-recv', 'acc', 'QC_RECEIVE_DIFFERENCE', 'po', NULL, NULL, 'rcv', 'FRAGRANCE', '2026-12-22 03:00:00')`);
    await scratch.query(`
      INSERT INTO "purchase_order_payment_term_documents" ("id", "slug", "po_id", "term_slug", "document_type", "title", "file_key", "original_name", "mime_type", "size_bytes", "uploaded_by", "created_at") VALUES
        ('old-inv', 'doc-old-inv', 'po', 'term-1', 'SUPPLIER_INVOICE', 'Faktur', 'k/inv', 'inv.pdf', 'application/pdf', 10, 'old@test.local', '2026-11-01 03:00:00'),
        ('old-proof', 'doc-old-proof', 'po', 'term-1', 'PAYMENT_PROOF', 'Bukti', 'k/proof', 'proof.pdf', 'application/pdf', 20, 'old@test.local', '2026-11-02 03:00:00'),
        ('old-other', 'doc-old-other', 'po', 'term-1', 'OTHER', 'Lain', 'k/other', 'other.pdf', 'application/pdf', 30, 'old@test.local', '2026-11-03 03:00:00')`);
    await scratch.query(`
      INSERT INTO "roles" ("id", "slug", "division_id", "position_id", "permissions", "updated_at") VALUES
        ('r-local', 'r-local', 'd1', 'p1', ARRAY['purchase:po:local:read', 'purchase:po:local:pay'], CURRENT_TIMESTAMP),
        ('r-import', 'r-import', 'd1', 'p2', ARRAY['purchase:po:import:pay'], CURRENT_TIMESTAMP),
        ('r-fragrance', 'r-fragrance', 'd1', 'p3', ARRAY['purchase:po:fragrance:pay', 'purchase:po:fragrance:read'], CURRENT_TIMESTAMP),
        ('r-has', 'r-has', 'd1', 'p4', ARRAY['purchase:po:local:pay', '${PAYMENT_READ}'], CURRENT_TIMESTAMP),
        ('r-read', 'r-read', 'd1', 'p5', ARRAY['purchase:po:local:read', 'purchase:po:import:approve'], CURRENT_TIMESTAMP),
        ('r-empty', 'r-empty', 'd1', 'p6', ARRAY[]::TEXT[], CURRENT_TIMESTAMP)`);
    oldNotificationsBefore = await oldNotifications();
    oldDocumentsBefore = await oldDocuments();

    // Three queries, as Prisma runs three migrations: a new enum value cannot be used in the transaction that adds it.
    await scratch.query(await Bun.file(TYPE_MIGRATION).text());
    await scratch.query(await Bun.file(TABLE_MIGRATION).text());
    await scratch.query(await Bun.file(KEY_MIGRATION).text());

    // Two reminders for the composite foreign key cases: one of each PO.
    await scratch.query(reminder({ id: "rem-1", po: "po", term: "persist" }));
    await scratch.query(reminder({ id: "rem-2", po: "po-2", term: "persist" }));
  });

  afterAll(async () => {
    await scratch.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await scratch.end();
  });

  type ReminderOver = { id?: string; po?: string; term?: string; number?: number; due?: string; offset?: number; remaining?: string; category?: string };
  const reminder = (over: ReminderOver = {}): string => `
    INSERT INTO "purchase_order_payment_reminders" ("id", "po_id", "term_slug", "term_number", "due_date", "offset_days", "remaining_amount",
      "currency", "missing_invoice", "category")
    VALUES ('${over.id ?? "rem-new"}', '${over.po ?? "po"}', '${over.term ?? "term-1"}', ${over.number ?? 1}, '${over.due ?? "2026-12-31"}',
      ${over.offset ?? -7}, ${over.remaining ?? "100"}, 'IDR', true, '${over.category ?? "LOCAL"}')`;

  type Sources = { payment?: string; count?: string; receipt?: string; reminder?: string; po?: string; id?: string; account?: string };
  const notification = (type: string, sources: Sources): string => `
    INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "count_id", "receipt_id", "reminder_id", "category")
    VALUES ('${sources.id ?? "new"}', 'ntf-${sources.id ?? "new"}', '${sources.account ?? "acc-new"}', '${type}', '${sources.po ?? "po"}',
      ${sources.payment ? `'${sources.payment}'` : "NULL"}, ${sources.count ? `'${sources.count}'` : "NULL"},
      ${sources.receipt ? `'${sources.receipt}'` : "NULL"}, ${sources.reminder ? `'${sources.reminder}'` : "NULL"}, 'LOCAL')`;

  type DocumentOver = { id?: string; type?: string; number?: string; date?: string; key?: string; hash?: string; by?: string };
  const literal = (value: string | undefined): string => (value === undefined ? "NULL" : `'${value}'`);
  const document = (over: DocumentOver = {}): string => `
    INSERT INTO "purchase_order_payment_term_documents" ("id", "slug", "po_id", "term_slug", "document_type", "title", "file_key", "original_name",
      "mime_type", "size_bytes", "uploaded_by", "invoice_number", "invoice_date", "idempotency_key", "request_hash")
    VALUES ('${over.id ?? "doc-new"}', 'doc-${over.id ?? "new"}', 'po', 'term-1', '${over.type ?? "SUPPLIER_INVOICE"}', 'T', 'k/new', 'n.pdf',
      'application/pdf', 1, '${over.by ?? "new@test.local"}', ${literal(over.number)}, ${literal(over.date)}, ${literal(over.key)}, ${literal(over.hash)})`;

  it("upgrade: the old notification rows keep every value and get no reminder", async () => {
    expect(await oldNotifications()).toEqual(oldNotificationsBefore);
    const { rows } = await scratch.query<{ reminder_id: string | null }>(`SELECT "reminder_id" FROM "notifications" ORDER BY "id"`);
    expect(rows).toEqual([{ reminder_id: null }, { reminder_id: null }, { reminder_id: null }]);
  });

  it("upgrade: the old document rows keep every value; the four new columns stay NULL (A4)", async () => {
    expect(await oldDocuments()).toEqual(oldDocumentsBefore);
    const { rows } = await scratch.query(
      `SELECT "invoice_number", "invoice_date", "idempotency_key", "request_hash" FROM "purchase_order_payment_term_documents" ORDER BY "id"`,
    );
    expect(rows).toEqual(Array(3).fill({ invoice_number: null, invoice_date: null, idempotency_key: null, request_hash: null }));
  });

  it("upgrade: an old invoice without fields can still be soft deleted (the UPDATE re-checks the row, AC10)", async () => {
    expect(await refusalOf(`UPDATE "purchase_order_payment_term_documents" SET "deleted_at" = now(), "deleted_by" = 'x' WHERE "id" = 'old-inv'`)).toBeNull();
  });

  it("upgrade: the scratch enum gets PO_PAYMENT_TERM_REMINDER from the type migration", async () => {
    const { rows } = await scratch.query<{ value: string }>(
      `SELECT e.enumlabel AS value FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
         WHERE t.typname = 'NotificationType' AND t.typnamespace = '"${SCHEMA}"'::regnamespace ORDER BY e.enumsortorder`,
    );
    expect(rows.map((row) => row.value)).toEqual(["PO_PAYMENT_RECORDED", "QC_COUNT_DIFFERENCE", "QC_RECEIVE_DIFFERENCE", "PO_PAYMENT_TERM_REMINDER"]);
  });

  it("D14: each of the four types takes exactly its own source; every other set of 0 to 4 sources is refused", async () => {
    const SOURCES = { payment: "pay-2", count: COUNT, receipt: "rcv", reminder: "rem-1" } as const;
    const OWN = {
      PO_PAYMENT_RECORDED: "payment",
      QC_COUNT_DIFFERENCE: "count",
      QC_RECEIVE_DIFFERENCE: "receipt",
      PO_PAYMENT_TERM_REMINDER: "reminder",
    } as const;
    const names = Object.keys(SOURCES) as Array<keyof typeof SOURCES>;
    const sets = Array.from({ length: 16 }, (_, mask) => names.filter((_, index) => (mask >> index) & 1));
    for (const [type, own] of Object.entries(OWN)) {
      for (const set of sets) {
        const statement = notification(type, Object.fromEntries(set.map((name) => [name, SOURCES[name]])));
        const expected = set.length === 1 && set[0] === own ? null : check("notifications_source_check");
        expect({ type, set, refusal: await refusalOf(statement) }).toEqual({ type, set, refusal: expected });
      }
    }
  });

  it("D13: a reminder of another PO is refused by the composite foreign key", async () => {
    expect(await refusalOf(notification("PO_PAYMENT_TERM_REMINDER", { reminder: "rem-2" })))
      .toEqual({ code: "23503", constraint: "notifications_reminder_po_id_fkey" });
    expect(await refusalOf(notification("PO_PAYMENT_TERM_REMINDER", { reminder: "rem-2", po: "po-2" }))).toBeNull();
  });

  it("D11: a reminder with a notification cannot be deleted, and a PO with a reminder cannot be deleted (Restrict)", async () => {
    expect(await refusalOf(notification("PO_PAYMENT_TERM_REMINDER", { reminder: "rem-1" }), `DELETE FROM "purchase_order_payment_reminders" WHERE "id" = 'rem-1'`))
      .toEqual(restricted("notifications_reminder_po_id_fkey"));
    expect(await refusalOf(`DELETE FROM "purchase_orders" WHERE "id" = 'po-2'`))
      .toEqual(restricted("purchase_order_payment_reminders_po_id_fkey"));
  });

  it("BR13: one notification per account and reminder; another account gets its own", async () => {
    expect(await refusalOf(
      notification("PO_PAYMENT_TERM_REMINDER", { reminder: "rem-1", id: "a" }),
      notification("PO_PAYMENT_TERM_REMINDER", { reminder: "rem-1", id: "b" }),
    )).toEqual({ code: "23505", constraint: "notifications_account_id_reminder_id_key" });
    expect(await refusalOf(
      notification("PO_PAYMENT_TERM_REMINDER", { reminder: "rem-1", id: "a" }),
      notification("PO_PAYMENT_TERM_REMINDER", { reminder: "rem-1", id: "b", account: "acc-2" }),
    )).toBeNull();
  });

  it("BR13: one reminder per PO, term, due date, and stage; a new due date or stage starts a new one", async () => {
    expect(await refusalOf(reminder({ id: "a" }), reminder({ id: "b" })))
      .toMatchObject({ code: "23505", constraint: expect.stringContaining("purchase_order_payment_reminders_po_id_term_slug_due_date") });
    expect(await refusalOf(reminder({ id: "a" }), reminder({ id: "b", due: "2027-01-15" }))).toBeNull();
    expect(await refusalOf(reminder({ id: "a" }), reminder({ id: "b", offset: -3 }))).toBeNull();
  });

  it("BR12: the offset CHECK takes every value the job writes and refuses the others", async () => {
    for (const offset of [-7, -3, -1, 0, 1, 8, 15, 22, 29, 365]) {
      expect({ offset, refusal: await refusalOf(reminder({ offset })) }).toEqual({ offset, refusal: null });
    }
    for (const offset of [2, -2, -5, -8, 7, 9, 14, 16, -100]) {
      expect({ offset, refusal: await refusalOf(reminder({ offset })) })
        .toEqual({ offset, refusal: check("purchase_order_payment_reminders_offset_check") });
    }
  });

  it("BR12: the remaining CHECK refuses 0 and a negative amount, and takes a positive one", async () => {
    expect(await refusalOf(reminder({ remaining: "0" }))).toEqual(check("purchase_order_payment_reminders_remaining_check"));
    expect(await refusalOf(reminder({ remaining: "-1" }))).toEqual(check("purchase_order_payment_reminders_remaining_check"));
    expect(await refusalOf(reminder({ remaining: "0.01" }))).toBeNull();
  });

  it("the term number CHECK takes 1 and a high number, and refuses 0", async () => {
    expect(await refusalOf(reminder({ number: 1 }))).toBeNull();
    expect(await refusalOf(reminder({ number: 40 }))).toBeNull();
    expect(await refusalOf(reminder({ number: 0 }))).toEqual(check("purchase_order_payment_reminders_term_number_check"));
  });

  it("the category CHECK takes the three PO categories and refuses another", async () => {
    for (const category of ["FRAGRANCE", "IMPORT", "LOCAL"]) expect(await refusalOf(reminder({ category }))).toBeNull();
    expect(await refusalOf(reminder({ category: "X" }))).toEqual(check("purchase_order_payment_reminders_category_check"));
  });

  it("BR11: the document CHECKs follow the validity table of data.md", async () => {
    const cases: Array<{ name: string; over: DocumentOver; refusal: Refusal }> = [
      { name: "new invoice with fields", over: { type: "SUPPLIER_INVOICE", number: "INV-1", date: "2026-12-01", key: KEY_A, hash: "h" }, refusal: null },
      { name: "new invoice without fields", over: { type: "SUPPLIER_INVOICE", key: KEY_A, hash: "h" }, refusal: check("purchase_order_payment_term_documents_invoice_required_check") },
      { name: "new proof without fields", over: { type: "PAYMENT_PROOF", key: KEY_A, hash: "h" }, refusal: null },
      { name: "new other without fields", over: { type: "OTHER", key: KEY_A, hash: "h" }, refusal: null },
      { name: "new proof with fields", over: { type: "PAYMENT_PROOF", number: "INV-1", date: "2026-12-01", key: KEY_A, hash: "h" }, refusal: check("purchase_order_payment_term_documents_invoice_type_check") },
      { name: "new other with fields", over: { type: "OTHER", number: "INV-1", date: "2026-12-01", key: KEY_A, hash: "h" }, refusal: check("purchase_order_payment_term_documents_invoice_type_check") },
      { name: "old invoice without key and fields (A4)", over: { type: "SUPPLIER_INVOICE" }, refusal: null },
      { name: "key without hash", over: { type: "PAYMENT_PROOF", key: KEY_A }, refusal: check("purchase_order_payment_term_documents_idempotency_pair_check") },
      { name: "hash without key", over: { type: "PAYMENT_PROOF", hash: "h" }, refusal: check("purchase_order_payment_term_documents_idempotency_pair_check") },
      { name: "invoice number without date", over: { type: "SUPPLIER_INVOICE", number: "INV-1" }, refusal: check("purchase_order_payment_term_documents_invoice_pair_check") },
      { name: "invoice date without number", over: { type: "SUPPLIER_INVOICE", date: "2026-12-01" }, refusal: check("purchase_order_payment_term_documents_invoice_pair_check") },
      { name: "blank invoice number", over: { type: "SUPPLIER_INVOICE", number: "   ", date: "2026-12-01" }, refusal: check("purchase_order_payment_term_documents_invoice_number_check") },
      { name: "invoice date before 2000", over: { type: "SUPPLIER_INVOICE", number: "INV-1", date: "1999-12-31" }, refusal: check("purchase_order_payment_term_documents_invoice_date_check") },
    ];
    for (const { name, over, refusal } of cases) {
      expect({ name, refusal: await refusalOf(document(over)) }).toEqual({ name, refusal });
    }
  });

  it("S11: one document per PO, actor, and key; a null key never collides", async () => {
    const upload = (id: string, over: DocumentOver): string => document({ id, type: "PAYMENT_PROOF", ...over });
    expect(await refusalOf(upload("a", { key: KEY_A, hash: "h" }), upload("b", { key: KEY_A, hash: "h" })))
      .toMatchObject({ code: "23505", constraint: expect.stringContaining("purchase_order_payment_term_documents_po_id_uploaded_by_ide") });
    expect(await refusalOf(upload("a", { key: KEY_A, hash: "h" }), upload("b", { key: KEY_A, hash: "h", by: "other@test.local" }))).toBeNull();
    expect(await refusalOf(upload("a", { key: KEY_A, hash: "h" }), upload("b", { key: KEY_B, hash: "h" }))).toBeNull();
    expect(await refusalOf(upload("a", {}), upload("b", {}))).toBeNull();
  });

  it("D4: the key grant reaches only roles with a pay key, and a second run adds no second key", async () => {
    const permissions = async (): Promise<Record<string, string[]>> => {
      const { rows } = await scratch.query<{ id: string; permissions: string[] }>(`SELECT "id", "permissions" FROM "roles" ORDER BY "id"`);
      return Object.fromEntries(rows.map((row) => [row.id, row.permissions]));
    };
    const expected = {
      "r-empty": [],
      "r-fragrance": ["purchase:po:fragrance:pay", "purchase:po:fragrance:read", PAYMENT_READ],
      "r-has": ["purchase:po:local:pay", PAYMENT_READ],
      "r-import": ["purchase:po:import:pay", PAYMENT_READ],
      "r-local": ["purchase:po:local:read", "purchase:po:local:pay", PAYMENT_READ],
      "r-read": ["purchase:po:local:read", "purchase:po:import:approve"],
    };
    expect(await permissions()).toEqual(expected);

    await scratch.query(await Bun.file(KEY_MIGRATION).text());

    const after = await permissions();
    expect(after).toEqual(expected);
    for (const keys of Object.values(after)) expect(keys.filter((key) => key === PAYMENT_READ).length).toBeLessThanOrEqual(1);
  });

  it("the public tables carry the same rules: constraints, unique keys, and Restrict foreign keys", async () => {
    // Schema-qualified names: the scratch tables come first in the search_path of this connection.
    const { rows: checks } = await scratch.query<{ conname: string }>(
      `SELECT conname::text AS conname FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace
         AND (conrelid = 'public.purchase_order_payment_reminders'::regclass OR conrelid = 'public.purchase_order_payment_term_documents'::regclass
           OR conname = 'notifications_source_check') ORDER BY 1`,
    );
    expect(checks.map((row) => row.conname)).toEqual([
      "notifications_source_check",
      "purchase_order_payment_reminders_category_check",
      "purchase_order_payment_reminders_offset_check",
      "purchase_order_payment_reminders_remaining_check",
      "purchase_order_payment_reminders_term_number_check",
      "purchase_order_payment_term_documents_idempotency_pair_check",
      "purchase_order_payment_term_documents_invoice_date_check",
      "purchase_order_payment_term_documents_invoice_number_check",
      "purchase_order_payment_term_documents_invoice_pair_check",
      "purchase_order_payment_term_documents_invoice_required_check",
      "purchase_order_payment_term_documents_invoice_type_check",
    ]);
    const { rows: fks } = await scratch.query<{ conname: string; confdeltype: string }>(
      `SELECT conname::text AS conname, confdeltype::text AS confdeltype FROM pg_constraint
         WHERE contype = 'f' AND connamespace = 'public'::regnamespace
           AND conname IN ('notifications_reminder_po_id_fkey', 'purchase_order_payment_reminders_po_id_fkey') ORDER BY 1`,
    );
    expect(fks).toEqual([
      { conname: "notifications_reminder_po_id_fkey", confdeltype: "r" },
      { conname: "purchase_order_payment_reminders_po_id_fkey", confdeltype: "r" },
    ]);
  });
});
