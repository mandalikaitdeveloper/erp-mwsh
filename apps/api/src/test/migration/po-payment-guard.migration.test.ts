import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/po-payment-guard.migration.test.ts
// The migration is already applied to the test database. Every fixture lives in one transaction.
// A passing case ends with ROLLBACK; the failing commit case ends with a COMMIT that the guard refuses,
// which rolls the whole transaction back, so nothing stays in the database.
const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `popg-${process.pid}-${Date.now()}`;
let fixtureCount = 0;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

type DbError = Error & { code?: string; constraint?: string };

/** Inserts a PO with one term per amount (term total = sum). Runs inside the open transaction. */
async function insertPoWithTerms(termAmounts: number[]): Promise<string> {
  fixtureCount += 1;
  const id = `${tag}-po-${fixtureCount}`;
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`G${process.pid % 10000}${fixtureCount}`.slice(0, 15), id],
  );
  await client.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
       "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
       "payment_status", "created_by", "updated_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0,
       'UNPAID'::"PurchaseOrderPaymentStatus", 'test', 'test', CURRENT_TIMESTAMP)`,
    [id, supplier.rows[0]!.id],
  );
  for (const [index, amount] of termAmounts.entries()) {
    await client.query(
      `INSERT INTO "purchase_order_payment_terms" ("id", "slug", "po_id", "percent_of_total", "due_date", "amount",
         "amount_idr", "status", "sort_order", "updated_at")
       VALUES ($1::TEXT, $1::VARCHAR, $2, 50, CURRENT_DATE, $3::NUMERIC, $3::NUMERIC,'UNPAID'::"PurchaseOrderPaymentTermStatus", $4, CURRENT_TIMESTAMP)`,
      [`${id}-t${index + 1}`, id, amount, index],
    );
  }
  return id;
}

let paymentCount = 0;

type PaymentOptions = { status?: "ACTIVE" | "CANCELLED"; cancelKey?: string | null; cancelHash?: string | null };

/** Inserts a MANUAL payment. A CANCELLED one gets the cancel columns the status CHECK needs. */
async function insertPayment(
  poId: string, amount: number, options: PaymentOptions = {}, db: Client = client,
): Promise<void> {
  paymentCount += 1;
  const cancelled = options.status === "CANCELLED";
  await db.query(
    `INSERT INTO "purchase_order_payments" ("id", "slug", "po_id", "amount", "amount_idr", "paid_on", "status", "source",
       "idempotency_key", "request_hash", "created_by", "cancel_note", "cancelled_by", "cancelled_at",
       "cancel_idempotency_key", "cancel_request_hash")
     VALUES ($1::TEXT, $1::VARCHAR, $2, $3::NUMERIC, $3::NUMERIC, CURRENT_DATE, $4::"PurchaseOrderPaymentRecordStatus", 'MANUAL'::"PurchaseOrderPaymentSource",
       gen_random_uuid(), 'hash', 'test', $5, $6, $7::TIMESTAMP, $8::UUID, $9)`,
    [
      `${tag}-pay-${paymentCount}`, poId, amount, options.status ?? "ACTIVE",
      cancelled ? "wrong entry" : null, cancelled ? "test" : null, cancelled ? "2026-12-11 01:00:00" : null,
      options.cancelKey ?? null, options.cancelHash ?? null,
    ],
  );
}

/** Runs `body` in a transaction, forces the deferred checks, rolls back, and returns the error or null. */
async function errorWhenChecked(body: () => Promise<void>): Promise<DbError | null> {
  await client.query("BEGIN");
  try {
    await body();
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    return null;
  } catch (error) {
    return error as DbError;
  } finally {
    await client.query("ROLLBACK");
  }
}

describe("20261211150000_po_payment_guard: payment total guard (AC3b)", () => {
  it("AC3b: two active payments of 3.000 on a term total of 3.000 fail at commit and leave nothing behind", async () => {
    let poId = "";
    await client.query("BEGIN");
    let commitError: DbError | null = null;
    try {
      poId = await insertPoWithTerms([1500, 1500]);
      await insertPayment(poId, 3000);
      await insertPayment(poId, 3000);
      // The insert statements pass: the guard is deferred to the commit.
      await client.query("COMMIT");
    } catch (error) {
      commitError = error as DbError;
      await client.query("ROLLBACK");
    }
    expect(commitError).not.toBeNull();
    expect(commitError!.code).toBe("23514");
    expect(commitError!.message).toContain(poId);
    const left = await client.query(`SELECT 1 FROM "purchase_orders" WHERE "id" = $1`, [poId]);
    expect(left.rowCount).toBe(0);
  });

  it("accepts active payments that add up to the term total", async () => {
    const error = await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([1500, 1500]);
      await insertPayment(poId, 3000);
    });
    expect(error).toBeNull();
  });

  it("accepts payments in parts that add up to the term total, and refuses one cent above it", async () => {
    expect(await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([3000]);
      await insertPayment(poId, 1000);
      await insertPayment(poId, 2000);
    })).toBeNull();
    const over = await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([3000]);
      await insertPayment(poId, 1000);
      await insertPayment(poId, 2000.01);
    });
    expect(over?.code).toBe("23514");
  });

  it("does not count a cancelled payment", async () => {
    const error = await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([3000]);
      await insertPayment(poId, 3000, {
        status: "CANCELLED", cancelKey: "11111111-1111-4111-8111-111111111111", cancelHash: "a".repeat(64),
      });
      await insertPayment(poId, 3000);
    });
    expect(error).toBeNull();
  });

  it("checks an update too: reactivating a cancelled payment above the total is refused", async () => {
    const error = await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([3000]);
      await insertPayment(poId, 3000);
      await insertPayment(poId, 3000, { status: "CANCELLED" });
      await client.query(
        `UPDATE "purchase_order_payments" SET "status" = 'ACTIVE', "cancel_note" = NULL, "cancelled_by" = NULL,
           "cancelled_at" = NULL WHERE "po_id" = $1 AND "status" = 'CANCELLED'`,
        [poId],
      );
    });
    expect(error?.code).toBe("23514");
  });
});

describe("20261211150000_po_payment_guard: cancel key pair CHECK", () => {
  it("accepts an old cancelled row with both cancel columns null (L548)", async () => {
    const error = await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([3000]);
      await insertPayment(poId, 3000, { status: "CANCELLED" });
    });
    expect(error).toBeNull();
  });

  it("accepts a cancelled row with both cancel columns set", async () => {
    const error = await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([3000]);
      await insertPayment(poId, 3000, {
        status: "CANCELLED", cancelKey: "22222222-2222-4222-8222-222222222222", cancelHash: "b".repeat(64),
      });
    });
    expect(error).toBeNull();
  });

  it("refuses a half-set pair", async () => {
    for (const options of [
      { status: "CANCELLED" as const, cancelKey: "33333333-3333-4333-8333-333333333333", cancelHash: null },
      { status: "CANCELLED" as const, cancelKey: null, cancelHash: "c".repeat(64) },
    ]) {
      const error = await errorWhenChecked(async () => {
        const poId = await insertPoWithTerms([3000]);
        await insertPayment(poId, 3000, options);
      });
      expect(error?.code).toBe("23514");
      expect(error?.message).toContain("purchase_order_payments_cancel_key_check");
    }
  });

  it("refuses a full pair on an ACTIVE row", async () => {
    const error = await errorWhenChecked(async () => {
      const poId = await insertPoWithTerms([3000]);
      await insertPayment(poId, 3000, {
        status: "ACTIVE", cancelKey: "44444444-4444-4444-8444-444444444444", cancelHash: "d".repeat(64),
      });
    });
    expect(error?.code).toBe("23514");
  });
});

describe("20261211150000_po_payment_guard: concurrent writes (L321, L036)", () => {
  it("serializes two transactions of one PO: B waits on A's PO row lock, then B is refused", async () => {
    // Committed fixture: both transactions must see it. Removed in finally.
    await client.query("BEGIN");
    let poId = "";
    try {
      poId = await insertPoWithTerms([3000]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    const clientA = new Client({ connectionString: env.DATABASE_URL });
    const clientB = new Client({ connectionString: env.DATABASE_URL });
    let aOpen = false;
    let bOpen = false;
    try {
      await clientA.connect();
      await clientB.connect();
      const pidA = (await clientA.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
      const pidB = (await clientB.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;

      // A: insert 2.000 and run the guard now, so A holds the PO row lock (FOR UPDATE) while it stays open.
      await clientA.query("BEGIN");
      aOpen = true;
      await insertPayment(poId, 2000, {}, clientA);
      await clientA.query("SET CONSTRAINTS purchase_order_payments_total_guard_trigger IMMEDIATE");

      // B: insert 2.000 for the same PO. The insert needs a key-share lock on the PO row, which the
      // guard's FOR UPDATE of A refuses, so the insert waits. Without that lock line B would not wait.
      await clientB.query("BEGIN");
      bOpen = true;
      const bInsert = insertPayment(poId, 2000, {}, clientB).then(() => null, (error: DbError) => error);

      let blockers: number[] = [];
      for (let attempt = 0; attempt < 100 && !blockers.includes(pidA); attempt += 1) {
        const row = await client.query<{ blockers: number[] }>(
          "SELECT pg_blocking_pids($1::INT) AS blockers", [pidB],
        );
        blockers = row.rows[0]!.blockers;
        if (!blockers.includes(pidA)) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      expect(blockers).toContain(pidA); // evidence: B waits on A

      await clientA.query("COMMIT");
      aOpen = false;
      expect(await bInsert).toBeNull();

      // B's guard now sees A's committed 2.000 plus its own 2.000 against the term total 3.000.
      let guardError: DbError | null = null;
      try {
        await clientB.query("SET CONSTRAINTS purchase_order_payments_total_guard_trigger IMMEDIATE");
      } catch (error) {
        guardError = error as DbError;
      }
      expect(guardError?.code).toBe("23514");
      await clientB.query("ROLLBACK");
      bOpen = false;

      const total = await client.query<{ total: string }>(
        `SELECT COALESCE(SUM("amount"), 0)::TEXT AS total FROM "purchase_order_payments"
         WHERE "po_id" = $1 AND "status" = 'ACTIVE'`,
        [poId],
      );
      expect(Number(total.rows[0]!.total)).toBe(2000);
    } finally {
      if (aOpen) await clientA.query("ROLLBACK").catch(() => undefined);
      if (bOpen) await clientB.query("ROLLBACK").catch(() => undefined);
      await clientA.end().catch(() => undefined);
      await clientB.end().catch(() => undefined);
      const supplier = await client.query<{ supplier_id: number }>(
        `SELECT "supplier_id" FROM "purchase_orders" WHERE "id" = $1`, [poId],
      );
      await client.query(`DELETE FROM "purchase_order_payments" WHERE "po_id" = $1`, [poId]);
      await client.query(`DELETE FROM "purchase_orders" WHERE "id" = $1`, [poId]);
      if (supplier.rows[0]) await client.query(`DELETE FROM "suppliers" WHERE "id" = $1`, [supplier.rows[0].supplier_id]);
    }
  });
});
