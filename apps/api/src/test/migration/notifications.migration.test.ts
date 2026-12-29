import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { RESTRICT_SQLSTATES } from "../fixtures/restrict-sqlstates.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/notifications.migration.test.ts
// The migration is already applied to the test database. Every case runs in one transaction that ends
// with ROLLBACK, so no fixture stays in the database.
const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `ntf-${process.pid}-${Date.now()}`;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

type DbError = Error & { code?: string; constraint?: string };

// ON DELETE RESTRICT answers 23001 or 23503, by PostgreSQL version (L358).
const RESTRICTED = /^(23001|23503)$/;

type Fixture = { accountId: string; poId: string; paymentId: string };

/** Inserts division, position, role, account, supplier, PO (no terms), and one payment in the open transaction. */
async function insertFixture(suffix: string): Promise<Fixture> {
  const id = `${tag}-${suffix}`;
  await client.query(
    `INSERT INTO "divisions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
    [id],
  );
  await client.query(
    `INSERT INTO "positions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
    [id],
  );
  await client.query(
    `INSERT INTO "roles" ("id", "division_id", "position_id", "slug", "updated_at")
     VALUES ($1::TEXT, $1, $1, $1::VARCHAR, CURRENT_TIMESTAMP)`,
    [id],
  );
  await client.query(
    `INSERT INTO "accounts" ("id", "email", "password", "role_id", "updated_at")
     VALUES ($1::TEXT, $2, 'x', $1, CURRENT_TIMESTAMP)`,
    [id, `${id}@test.local`],
  );
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`N${process.pid % 10000}${suffix}`.slice(0, 15), id],
  );
  await client.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
       "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
       "payment_status", "created_by", "updated_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0,
       'UNPAID'::"PurchaseOrderPaymentStatus", 'test', 'test', CURRENT_TIMESTAMP)`,
    [id, supplier.rows[0]!.id],
  );
  await client.query(
    `INSERT INTO "purchase_order_payments" ("id", "slug", "po_id", "amount", "amount_idr", "paid_on", "source",
       "idempotency_key", "request_hash", "created_by")
     VALUES ($1::TEXT, $1::VARCHAR, $1, 1, 1, CURRENT_DATE, 'MANUAL'::"PurchaseOrderPaymentSource",
       gen_random_uuid(), 'hash', 'test')`,
    [id],
  );
  return { accountId: id, poId: id, paymentId: id };
}

async function insertNotification(f: Fixture, slug: string, category = "IMPORT"): Promise<void> {
  await client.query(
    `INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "category")
     VALUES ($1::TEXT, $1::VARCHAR, $2, 'PO_PAYMENT_RECORDED'::"NotificationType", $3, $4, $5)`,
    [`${tag}-${slug}`, f.accountId, f.poId, f.paymentId, category],
  );
}

/** Runs `body` in a transaction, rolls back, and returns the error or null. */
async function errorOf(body: (f: Fixture) => Promise<void>): Promise<DbError | null> {
  await client.query("BEGIN");
  try {
    await body(await insertFixture("a"));
    return null;
  } catch (error) {
    return error as DbError;
  } finally {
    await client.query("ROLLBACK");
  }
}

describe("20261211190100_notifications", () => {
  it("accepts one notification per account, payment, and type", async () => {
    expect(await errorOf((f) => insertNotification(f, "n1"))).toBeNull();
  });

  it("refuses a second notification for the same account, payment, and type", async () => {
    const error = await errorOf(async (f) => {
      await insertNotification(f, "n1");
      await insertNotification(f, "n2");
    });
    expect(error?.code).toBe("23505");
    expect(error?.constraint).toBe("notifications_account_id_payment_id_type_key");
  });

  it("refuses a category outside the PO categories", async () => {
    const error = await errorOf((f) => insertNotification(f, "n1", "X"));
    expect(error?.code).toBe("23514");
    expect(error?.constraint).toBe("notifications_category_valid");
  });

  it("accepts the three PO categories", async () => {
    for (const category of ["FRAGRANCE", "IMPORT", "LOCAL"]) {
      expect(await errorOf((f) => insertNotification(f, "n1", category))).toBeNull();
    }
  });

  it("deletes the notifications with the account (Cascade)", async () => {
    await client.query("BEGIN");
    try {
      const f = await insertFixture("a");
      await insertNotification(f, "n1");
      await client.query(`DELETE FROM "accounts" WHERE "id" = $1`, [f.accountId]);
      const left = await client.query(`SELECT 1 FROM "notifications" WHERE "id" = $1`, [`${tag}-n1`]);
      expect(left.rowCount).toBe(0);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("refuses to delete a payment that has a notification (Restrict)", async () => {
    const error = await errorOf(async (f) => {
      await insertNotification(f, "n1");
      await client.query(`DELETE FROM "purchase_order_payments" WHERE "id" = $1`, [f.paymentId]);
    });
    // 23001 (PostgreSQL 18) or 23503 (16): the catalog test below proves the RESTRICT action (L369).
    expect(RESTRICT_SQLSTATES).toContain(error?.code ?? null);
    expect(error?.constraint).toBe("notifications_payment_id_fkey");
  });

  it("refuses to delete a PO that has a notification (Restrict)", async () => {
    const error = await errorOf(async (f) => {
      await insertNotification(f, "n1");
      await client.query(`DELETE FROM "purchase_orders" WHERE "id" = $1`, [f.poId]);
    });
    expect(RESTRICT_SQLSTATES).toContain(error?.code ?? null);
  });

  it("keeps the delete rules in the catalog: account Cascade, PO and payment Restrict", async () => {
    const rows = await client.query<{ conname: string; confdeltype: string }>(
      `SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'notifications'::regclass AND contype = 'f'`,
    );
    const rule = Object.fromEntries(rows.rows.map((r) => [r.conname, r.confdeltype]));
    expect(rule["notifications_account_id_fkey"]).toBe("c");
    expect(rule["notifications_po_id_fkey"]).toBe("r");
    expect(rule["notifications_payment_id_fkey"]).toBe("r");
  });

  it("has the partial index for the unread count", async () => {
    const result = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'notifications'
         AND indexname = 'notifications_account_id_category_unread_idx'`,
    );
    expect(result.rowCount).toBe(1);
    expect(result.rows[0]!.indexdef).toContain("(account_id, category)");
    expect(result.rows[0]!.indexdef).toContain("WHERE (read_at IS NULL)");
  });

  it("has the list index with created_at and id descending", async () => {
    const result = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'notifications'
         AND indexname = 'notifications_account_id_created_at_id_idx'`,
    );
    expect(result.rows[0]?.indexdef).toContain("created_at DESC, id DESC");
  });
});

// receive-quantity-difference T13 (N5): the real 20261222090100 migration.sql runs on a scratch schema that holds
// notifications, qc_incoming_items, and purchase_receipts as they were before it, with one old payment and one old count
// row, as qc-lot-count.migration.test.ts does. The enum value of 20261222090000 is a public type and exists already.
describe("20261222090100_qc_receive_notification", () => {
  const SCHEMA = "test_qc_receive_notification";
  const TYPE_MIGRATION = new URL("../../../prisma/migrations/20261222090000_qc_receive_notification_type/migration.sql", import.meta.url);
  const MIGRATION = new URL("../../../prisma/migrations/20261222090100_qc_receive_notification/migration.sql", import.meta.url);
  const RECEIPT = "7a1d2c3b-0000-4000-8000-0000000000a1";
  const OTHER_PO_RECEIPT = "7a1d2c3b-0000-4000-8000-0000000000a2";
  const scratch = new Client({ connectionString: env.DATABASE_URL });
  let oldRowsBefore: unknown;

  type Refusal = { code: string; constraint?: string | undefined } | null;
  const check = (constraint: string): Refusal => ({ code: "23514", constraint });
  const restricted = (constraint: string) => ({ code: expect.stringMatching(RESTRICTED), constraint });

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

  const oldRows = async (): Promise<unknown> =>
    (await scratch.query(`SELECT jsonb_agg(to_jsonb(n) - 'receipt_id' ORDER BY n."id") AS "rows" FROM "${SCHEMA}"."notifications" n`)).rows[0];

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc receive notification migration test needs a _test database");
    await scratch.connect();
    await scratch.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await scratch.query(`CREATE SCHEMA "${SCHEMA}"`);
    await scratch.query(`SET search_path TO "${SCHEMA}", public`);
    // LIKE copies no foreign key. A dropped column drops the CHECK rules and indexes that use it; the old source rule comes back.
    await scratch.query(`CREATE TABLE "purchase_receipts" (LIKE public."purchase_receipts" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await scratch.query(`CREATE TABLE "qc_incoming_items" (LIKE public."qc_incoming_items" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await scratch.query(`ALTER TABLE "qc_incoming_items" DROP COLUMN "receive_reference_qty"`);
    await scratch.query(`CREATE TABLE "notifications" (LIKE public."notifications" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await scratch.query(`ALTER TABLE "notifications" DROP COLUMN "receipt_id"`);
    await scratch.query(`ALTER TABLE "notifications" DROP CONSTRAINT IF EXISTS "notifications_source_check"`);
    // The pre-T6 enum lives in the scratch schema, so the type migration upgrades this copy and not public (search_path).
    await scratch.query(`CREATE TYPE "NotificationType" AS ENUM ('PO_PAYMENT_RECORDED', 'QC_COUNT_DIFFERENCE')`);
    await scratch.query(`ALTER TABLE "notifications" ALTER COLUMN "type" TYPE "${SCHEMA}"."NotificationType" USING "type"::text::"${SCHEMA}"."NotificationType"`);
    await scratch.query(`ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_check" CHECK (
      ("type" = 'PO_PAYMENT_RECORDED' AND "payment_id" IS NOT NULL AND "count_id" IS NULL)
      OR ("type" = 'QC_COUNT_DIFFERENCE' AND "count_id" IS NOT NULL AND "payment_id" IS NULL))`);
    await scratch.query(`
      INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "count_id", "category", "created_at") VALUES
        ('old-pay', 'ntf-old-pay', 'acc', 'PO_PAYMENT_RECORDED', 'po', 'pay', NULL, 'IMPORT', '2026-12-12 03:00:00'),
        ('old-count', 'ntf-old-count', 'acc', 'QC_COUNT_DIFFERENCE', 'po', NULL, '7a1d2c3b-0000-4000-8000-000000000001', 'LOCAL', '2026-12-17 03:00:00')`);
    await scratch.query(`
      INSERT INTO "purchase_receipts" ("id", "slug", "receipt_number", "po_id", "warehouse_id", "type", "receipt_date", "idempotency_key", "request_hash", "po_version", "created_by") VALUES
        ('${RECEIPT}', 'rcv-1', 'RCV-1', 'po', 'wh', 'RECEIPT', '2026-12-21', gen_random_uuid(), 'hash', 1, 'qc@test.local'),
        ('${OTHER_PO_RECEIPT}', 'rcv-2', 'RCV-2', 'po-2', 'wh', 'RECEIPT', '2026-12-21', gen_random_uuid(), 'hash', 1, 'qc@test.local')`);
    oldRowsBefore = await oldRows();
    // Two queries, as Prisma runs two migrations: a new enum value cannot be used in the transaction that adds it.
    await scratch.query(await Bun.file(TYPE_MIGRATION).text());
    await scratch.query(await Bun.file(MIGRATION).text());
  });

  afterAll(async () => {
    await scratch.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await scratch.end();
  });

  const notification = (type: string, sources: { payment?: string; count?: string; receipt?: string; po?: string; id?: string; account?: string }): string => `
    INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "count_id", "receipt_id", "category")
    VALUES ('${sources.id ?? "new"}', 'ntf-${sources.id ?? "new"}', '${sources.account ?? "acc-new"}', '${type}', '${sources.po ?? "po"}',
      ${sources.payment ? `'${sources.payment}'` : "NULL"}, ${sources.count ? `'${sources.count}'` : "NULL"}, ${sources.receipt ? `'${sources.receipt}'` : "NULL"}, 'LOCAL')`;
  const COUNT = "7a1d2c3b-0000-4000-8000-000000000001";

  it("upgrade: the old payment and count rows keep every value and get no receipt", async () => {
    expect(await oldRows()).toEqual(oldRowsBefore);
    const { rows } = await scratch.query<{ receipt_id: string | null }>(`SELECT "receipt_id" FROM "notifications" ORDER BY "id"`);
    expect(rows).toEqual([{ receipt_id: null }, { receipt_id: null }]);
  });

  it("upgrade: the scratch enum gets QC_RECEIVE_DIFFERENCE from the type migration", async () => {
    const { rows } = await scratch.query<{ value: string }>(
      `SELECT e.enumlabel AS value FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
         WHERE t.typname = 'NotificationType' AND t.typnamespace = '"${SCHEMA}"'::regnamespace ORDER BY e.enumsortorder`,
    );
    expect(rows.map((row) => row.value)).toEqual(["PO_PAYMENT_RECORDED", "QC_COUNT_DIFFERENCE", "QC_RECEIVE_DIFFERENCE"]);
  });

  it("I11: each type takes exactly its own source; every other set of 0, 1, 2, or 3 sources is refused", async () => {
    const SOURCES = { payment: "pay-2", count: COUNT, receipt: RECEIPT } as const;
    const OWN = { PO_PAYMENT_RECORDED: "payment", QC_COUNT_DIFFERENCE: "count", QC_RECEIVE_DIFFERENCE: "receipt" } as const;
    const names = Object.keys(SOURCES) as Array<keyof typeof SOURCES>;
    const sets = [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => names.filter((_, index) => (mask >> index) & 1));
    for (const [type, own] of Object.entries(OWN)) {
      for (const set of sets) {
        const statement = notification(type, Object.fromEntries(set.map((name) => [name, SOURCES[name]])));
        const expected = set.length === 1 && set[0] === own ? null : check("notifications_source_check");
        expect({ type, set, refusal: await refusalOf(statement) }).toEqual({ type, set, refusal: expected });
      }
    }
  });

  it("AB5: a receipt of another PO is refused by the composite foreign key", async () => {
    expect(await refusalOf(notification("QC_RECEIVE_DIFFERENCE", { receipt: OTHER_PO_RECEIPT }))).toEqual({ code: "23503", constraint: "notifications_receipt_po_id_fkey" });
  });

  it("D11: a receipt with a notification cannot be deleted (Restrict)", async () => {
    expect(await refusalOf(notification("QC_RECEIVE_DIFFERENCE", { receipt: RECEIPT }), `DELETE FROM "purchase_receipts" WHERE "id" = '${RECEIPT}'`))
      .toEqual(restricted("notifications_receipt_po_id_fkey"));
  });

  it("BR6: one notification per account and receipt; another account gets its own", async () => {
    expect(await refusalOf(notification("QC_RECEIVE_DIFFERENCE", { receipt: RECEIPT, id: "a" }), notification("QC_RECEIVE_DIFFERENCE", { receipt: RECEIPT, id: "b" })))
      .toEqual({ code: "23505", constraint: "notifications_account_id_receipt_id_key" });
    expect(await refusalOf(notification("QC_RECEIVE_DIFFERENCE", { receipt: RECEIPT, id: "a" }), notification("QC_RECEIVE_DIFFERENCE", { receipt: RECEIPT, id: "b", account: "acc-2" })))
      .toBeNull();
  });

  it("BR1: receive_reference_qty takes null and 0 and refuses -1", async () => {
    const item = (value: string): string => `
      INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "item_id", "item_type", "delivery_note_qty", "updated_at", "receive_reference_qty")
      VALUES (gen_random_uuid(), 'qii-${value}', gen_random_uuid(), 'po', 'poi', 'itm', 'RM', 10, now(), ${value})`;
    expect(await refusalOf(item("NULL"))).toBeNull();
    expect(await refusalOf(item("0"))).toBeNull();
    expect(await refusalOf(item("-1"))).toEqual(check("qc_incoming_items_receive_reference_qty_check"));
  });

  it("the public tables carry the same rules: FK Restrict, unique key, lookup index, and CHECK", async () => {
    const { rows: fks } = await client.query<{ confdeltype: string }>(
      `SELECT confdeltype FROM pg_constraint WHERE conrelid = 'public.notifications'::regclass AND conname = 'notifications_receipt_po_id_fkey'`,
    );
    expect(fks).toEqual([{ confdeltype: "r" }]);
    const { rows: indexes } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'notifications'
         AND indexname IN ('notifications_account_id_receipt_id_key', 'notifications_receipt_id_po_id_idx') ORDER BY indexname`,
    );
    expect(indexes.map((row) => row.indexname)).toEqual(["notifications_account_id_receipt_id_key", "notifications_receipt_id_po_id_idx"]);
    expect(indexes[0]!.indexdef).toContain("UNIQUE INDEX");
    expect(indexes[1]!.indexdef).toContain("(receipt_id, po_id)");
    const { rows: checks } = await client.query<{ conname: string }>(
      `SELECT conname::text AS conname FROM pg_constraint WHERE contype = 'c' AND conname IN ('qc_incoming_items_receive_reference_qty_check', 'notifications_source_check')
         AND connamespace = 'public'::regnamespace ORDER BY 1`,
    );
    expect(checks.map((row) => row.conname)).toEqual(["notifications_source_check", "qc_incoming_items_receive_reference_qty_check"]);
  });
});

// purchase transaction-control T24 (BR11, BR18): the real 20261231070200 migration is applied to the test database.
// Every case runs in one transaction that ends with ROLLBACK, as the cases above do.
describe("20261231070200_po_transaction_control_notification_source", () => {
  const NEW_TYPES = ["RECOMMENDATION_WO_RETURNED", "DRAFT_PO_ADJUSTED"] as const;

  async function insertUnitEvent(suffix: string): Promise<string> {
    const id = `${tag}-ue-${suffix}`;
    await client.query(
      `INSERT INTO "recommendation_unit_events" ("id", "scope", "month", "year", "event_type", "actor_email", "work_order_id")
       VALUES ($1, 'DISCONTINUE'::"RecommendationSignOffScope", 12, 2026, 'WO_MOVED_IN'::"RecommendationUnitEventType", 'qa@test.local', 1)`,
      [id],
    );
    return id;
  }

  async function insertSourceRow(f: Fixture, slug: string, type: string, poId: string | null, unitEventId: string | null): Promise<void> {
    await client.query(
      `INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "unit_event_id", "category")
       VALUES ($1::TEXT, $1::VARCHAR, $2, $3::"NotificationType", $4, $5, 'IMPORT')`,
      [`${tag}-${slug}`, f.accountId, type, poId, unitEventId],
    );
  }

  it("accepts each new type with a unit event and no PO", async () => {
    for (const type of NEW_TYPES) {
      const error = await errorOf(async (f) => insertSourceRow(f, "n1", type, null, await insertUnitEvent("a")));
      expect(error).toBeNull();
    }
  });

  it("refuses each new type that also holds a po_id", async () => {
    for (const type of NEW_TYPES) {
      const error = await errorOf(async (f) => insertSourceRow(f, "n1", type, f.poId, await insertUnitEvent("a")));
      expect({ type, code: error?.code, constraint: error?.constraint }).toEqual({ type, code: "23514", constraint: "notifications_source_check" });
    }
  });

  it("refuses each new type without a unit event", async () => {
    for (const type of NEW_TYPES) {
      const error = await errorOf((f) => insertSourceRow(f, "n1", type, null, null));
      expect({ type, code: error?.code, constraint: error?.constraint }).toEqual({ type, code: "23514", constraint: "notifications_source_check" });
    }
  });

  it("refuses an old type with a null po_id or with a unit event", async () => {
    const withoutPo = await errorOf(async (f) => {
      await client.query(
        `INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "category")
         VALUES ($1::TEXT, $1::VARCHAR, $2, 'PO_PAYMENT_RECORDED'::"NotificationType", NULL, $3, 'IMPORT')`,
        [`${tag}-n1`, f.accountId, f.paymentId],
      );
    });
    expect({ code: withoutPo?.code, constraint: withoutPo?.constraint }).toEqual({ code: "23514", constraint: "notifications_source_check" });
    const withEvent = await errorOf(async (f) => {
      const eventId = await insertUnitEvent("a");
      await client.query(
        `INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "unit_event_id", "category")
         VALUES ($1::TEXT, $1::VARCHAR, $2, 'PO_PAYMENT_RECORDED'::"NotificationType", $3, $4, $5, 'IMPORT')`,
        [`${tag}-n1`, f.accountId, f.poId, f.paymentId, eventId],
      );
    });
    expect({ code: withEvent?.code, constraint: withEvent?.constraint }).toEqual({ code: "23514", constraint: "notifications_source_check" });
  });

  it("refuses a second notification of one account for the same unit event", async () => {
    const error = await errorOf(async (f) => {
      const eventId = await insertUnitEvent("a");
      await insertSourceRow(f, "n1", "RECOMMENDATION_WO_RETURNED", null, eventId);
      await insertSourceRow(f, "n2", "DRAFT_PO_ADJUSTED", null, eventId);
    });
    expect({ code: error?.code, constraint: error?.constraint }).toEqual({ code: "23505", constraint: "notifications_account_id_unit_event_id_key" });
  });

  it("refuses to delete a unit event that has a notification (Restrict)", async () => {
    const error = await errorOf(async (f) => {
      const eventId = await insertUnitEvent("a");
      await insertSourceRow(f, "n1", "RECOMMENDATION_WO_RETURNED", null, eventId);
      await client.query(`DELETE FROM "recommendation_unit_events" WHERE "id" = $1`, [eventId]);
    });
    expect(RESTRICT_SQLSTATES).toContain(error?.code ?? null);
    expect(error?.constraint).toBe("notifications_unit_event_id_fkey");
  });
});
