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
