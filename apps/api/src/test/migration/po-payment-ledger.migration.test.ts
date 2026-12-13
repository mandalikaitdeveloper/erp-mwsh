import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/po-payment-ledger.migration.test.ts
// The migration is already applied to the test database. A backfill case rebuilds the pre-migration
// state inside one transaction (payments emptied, the new term CHECK dropped, old-style fixture rows
// inserted), runs the real backfill and CHECK statements read from the migration file, and rolls back.
const MIGRATION = "20261211120000_po_payment_ledger";
const migrationSql = await Bun.file(
  new URL(`../../../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url),
).text();
const BACKFILL_MARK = "-- Backfill";
const CHECK_MARK = "-- CHECK constraints";
const backfillSql = migrationSql.slice(migrationSql.indexOf(BACKFILL_MARK), migrationSql.indexOf(CHECK_MARK));
const checkSql = migrationSql.slice(migrationSql.indexOf(CHECK_MARK));

const TERM_CHECK = "purchase_order_payment_terms_paid_amount_check";
const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `popl-${process.pid}-${Date.now()}`;
let fixtureCount = 0;

beforeAll(async () => {
  expect(migrationSql.length).toBeGreaterThan(0);
  expect(backfillSql).toContain("INSERT INTO \"purchase_order_payments\"");
  expect(checkSql).toContain("ADD CONSTRAINT");
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

type PoStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID";
type TermFixture = { amount: number; amount_idr?: number; paid?: { at: string; by: string } };

async function insertPo(paymentStatus: PoStatus): Promise<string> {
  fixtureCount += 1;
  const id = `${tag}-po-${fixtureCount}`;
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`P${process.pid % 10000}${fixtureCount}`.slice(0, 15), id],
  );
  await client.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
       "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
       "payment_status", "created_by", "updated_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0,
       $3::"PurchaseOrderPaymentStatus", 'test', 'test', CURRENT_TIMESTAMP)`,
    [id, supplier.rows[0]!.id, paymentStatus],
  );
  return id;
}

/** Inserts terms as the old code wrote them: no planned and no paid amount. Returns the term ids by order. */
async function insertOldTerms(poId: string, terms: TermFixture[]): Promise<string[]> {
  const ids: string[] = [];
  for (const [index, term] of terms.entries()) {
    const id = `${poId}-t${index + 1}`;
    ids.push(id);
    await client.query(
      `INSERT INTO "purchase_order_payment_terms" ("id", "slug", "po_id", "percent_of_total", "due_date", "amount",
         "amount_idr", "status", "paid_at", "paid_by", "sort_order", "updated_at")
       VALUES ($1, $1, $2, 33.33, CURRENT_DATE, $3, $4, $5::"PurchaseOrderPaymentTermStatus", $6::TIMESTAMP, $7, $8, CURRENT_TIMESTAMP)`,
      [
        id, poId, term.amount, term.amount_idr ?? term.amount, term.paid ? "PAID" : "UNPAID",
        term.paid?.at ?? null, term.paid?.by ?? null, index,
      ],
    );
  }
  return ids;
}

/** Runs `body` in a transaction and always rolls back. Returns the body result. */
async function inRolledBackTransaction<T>(body: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    return await body();
  } finally {
    await client.query("ROLLBACK");
  }
}

/** Runs `body` in a transaction, rolls back, and returns the first statement error or null. */
async function statementError(body: () => Promise<void>): Promise<(Error & { code?: string; constraint?: string }) | null> {
  await client.query("BEGIN");
  try {
    await body();
    return null;
  } catch (error) {
    return error as Error & { code?: string; constraint?: string };
  } finally {
    await client.query("ROLLBACK");
  }
}

/** Puts the transaction in the pre-migration state: no payment rows, no term CHECK. */
async function toPreMigrationState(): Promise<void> {
  await client.query(`DELETE FROM "purchase_order_payments"`);
  await client.query(`ALTER TABLE "purchase_order_payment_terms" DROP CONSTRAINT "${TERM_CHECK}"`);
}

async function runMigrationBackfill(): Promise<void> {
  await client.query(backfillSql);
  await client.query(checkSql.replace(/ALTER TABLE "purchase_order_payments"[\s\S]*?;\n\n/, "").trim());
}

type TermRow = {
  id: string; amount: string; amount_idr: string; planned_amount: string; planned_amount_idr: string;
  paid_amount: string; paid_amount_idr: string; status: string; paid_by: string | null; paid_at: Date | null;
};
type PaymentRow = {
  id: string; slug: string; po_id: string; amount: string; amount_idr: string; paid_on: Date; status: string;
  source: string; legacy_term_id: string | null; idempotency_key: string | null; request_hash: string | null;
  created_by: string; created_at: Date;
};

async function termsOf(poId: string): Promise<TermRow[]> {
  const result = await client.query<TermRow>(
    `SELECT "id", "amount"::text, "amount_idr"::text, "planned_amount"::text, "planned_amount_idr"::text,
       "paid_amount"::text, "paid_amount_idr"::text, "status"::text, "paid_by", "paid_at"
     FROM "purchase_order_payment_terms" WHERE "po_id" = $1 ORDER BY "sort_order"`,
    [poId],
  );
  return result.rows;
}

async function paymentsOf(poId: string): Promise<PaymentRow[]> {
  const result = await client.query<PaymentRow>(
    `SELECT "id", "slug", "po_id", "amount"::text, "amount_idr"::text, to_char("paid_on", 'YYYY-MM-DD') AS paid_on,
       "status"::text, "source"::text, "legacy_term_id", "idempotency_key"::text, "request_hash", "created_by", "created_at"
     FROM "purchase_order_payments" WHERE "po_id" = $1 ORDER BY "created_at", "id"`,
    [poId],
  );
  return result.rows as unknown as PaymentRow[];
}

describe(`${MIGRATION}: backfill (BR12, AC13)`, () => {
  it("AC13: PAID term 1 and UNPAID term 2 give one LEGACY payment pinned to term 1; the PO stays PARTIALLY_PAID", async () => {
    await inRolledBackTransaction(async () => {
      await toPreMigrationState();
      const poId = await insertPo("PARTIALLY_PAID");
      const [term1, term2] = await insertOldTerms(poId, [
        { amount: 1000, paid: { at: "2026-12-10 20:30:00", by: "payer@example.test" } },
        { amount: 1000 },
      ]);
      await runMigrationBackfill();

      const payments = await paymentsOf(poId);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        amount: "1000.00", amount_idr: "1000.00", status: "ACTIVE", source: "LEGACY", legacy_term_id: term1,
        created_by: "payer@example.test", idempotency_key: null, request_hash: null,
      });
      // 20:30 UTC on 2026-12-10 is 03:30 on 2026-12-11 in Asia/Jakarta.
      expect(payments[0]!.paid_on as unknown as string).toBe("2026-12-11");
      expect(payments[0]!.created_at.toISOString()).toBe("2026-12-10T20:30:00.000Z");
      expect(payments[0]!.slug.length).toBeLessThanOrEqual(255);

      const terms = await termsOf(poId);
      expect(terms.map((term) => term.id)).toEqual([term1!, term2!]);
      expect(terms[0]).toMatchObject({ amount: "1000.00", planned_amount: "1000.00", paid_amount: "1000.00", status: "PAID", paid_by: "payer@example.test" });
      expect(terms[0]!.paid_at!.toISOString()).toBe("2026-12-10T20:30:00.000Z");
      expect(terms[1]).toMatchObject({ amount: "1000.00", planned_amount: "1000.00", paid_amount: "0.00", paid_amount_idr: "0.00", status: "UNPAID" });
      const po = await client.query<{ payment_status: string }>(`SELECT "payment_status"::text FROM "purchase_orders" WHERE "id" = $1`, [poId]);
      expect(po.rows[0]!.payment_status).toBe("PARTIALLY_PAID");
    });
  });

  it("keeps an out-of-order PAID term 2 (term 1 UNPAID) paid and pinned", async () => {
    await inRolledBackTransaction(async () => {
      await toPreMigrationState();
      const poId = await insertPo("PARTIALLY_PAID");
      const [term1, term2] = await insertOldTerms(poId, [
        { amount: 500 },
        { amount: 700, amount_idr: 10_500_000, paid: { at: "2026-12-01 03:00:00", by: "payer@example.test" } },
      ]);
      await runMigrationBackfill();

      const payments = await paymentsOf(poId);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ amount: "700.00", amount_idr: "10500000.00", source: "LEGACY", legacy_term_id: term2 });
      const terms = await termsOf(poId);
      expect(terms[0]).toMatchObject({ id: term1, status: "UNPAID", paid_amount: "0.00", planned_amount: "500.00" });
      expect(terms[1]).toMatchObject({ id: term2, status: "PAID", paid_amount: "700.00", paid_amount_idr: "10500000.00", planned_amount_idr: "10500000.00" });
    });
  });

  it("migrates an UNPAID term and a PAID term with amount 0: no payment for the PAID 0 term, nothing else changes", async () => {
    await inRolledBackTransaction(async () => {
      await toPreMigrationState();
      const poId = await insertPo("PARTIALLY_PAID");
      const [unpaidZero, paidZero, paidReal] = await insertOldTerms(poId, [
        { amount: 0 },
        { amount: 0, paid: { at: "2026-11-01 01:00:00", by: "a@example.test" } },
        { amount: 400, paid: { at: "2026-11-02 01:00:00", by: "b@example.test" } },
      ]);
      await runMigrationBackfill();

      const payments = await paymentsOf(poId);
      expect(payments.map((payment) => payment.legacy_term_id)).toEqual([paidReal!]);
      const terms = await termsOf(poId);
      expect(terms[0]).toMatchObject({ id: unpaidZero, status: "UNPAID", amount: "0.00", planned_amount: "0.00", paid_amount: "0.00" });
      expect(terms[1]).toMatchObject({ id: paidZero, status: "PAID", amount: "0.00", planned_amount: "0.00", paid_amount: "0.00", paid_by: "a@example.test" });
      expect(terms[2]).toMatchObject({ id: paidReal, status: "PAID", amount: "400.00", paid_amount: "400.00" });
      const po = await client.query<{ payment_status: string }>(`SELECT "payment_status"::text FROM "purchase_orders" WHERE "id" = $1`, [poId]);
      expect(po.rows[0]!.payment_status).toBe("PARTIALLY_PAID");
    });
  });

  it("changes no term amount and no payment_status, and recomputing the status by amount gives zero differences", async () => {
    await inRolledBackTransaction(async () => {
      await toPreMigrationState();
      const unpaid = await insertPo("UNPAID");
      const partly = await insertPo("PARTIALLY_PAID");
      const paid = await insertPo("PAID");
      await insertOldTerms(unpaid, [{ amount: 300 }, { amount: 300 }]);
      await insertOldTerms(partly, [
        { amount: 300, paid: { at: "2026-11-01 01:00:00", by: "a@example.test" } },
        { amount: 300 },
      ]);
      await insertOldTerms(paid, [
        { amount: 300, paid: { at: "2026-11-01 01:00:00", by: "a@example.test" } },
        { amount: 300, paid: { at: "2026-11-02 01:00:00", by: "b@example.test" } },
      ]);
      const before = await client.query(
        `SELECT "id", "amount"::text, "amount_idr"::text, "status"::text, "paid_at", "paid_by"
         FROM "purchase_order_payment_terms" WHERE "po_id" = ANY($1) ORDER BY "id"`,
        [[unpaid, partly, paid]],
      );
      await runMigrationBackfill();
      const after = await client.query(
        `SELECT "id", "amount"::text, "amount_idr"::text, "status"::text, "paid_at", "paid_by"
         FROM "purchase_order_payment_terms" WHERE "po_id" = ANY($1) ORDER BY "id"`,
        [[unpaid, partly, paid]],
      );
      expect(after.rows).toEqual(before.rows);

      const differences = await client.query(
        `SELECT po."id" FROM "purchase_orders" po
         WHERE po."id" = ANY($1)
           AND po."payment_status"::text <> (
             SELECT CASE
               WHEN COALESCE(SUM(p."amount"), 0) = 0 THEN 'UNPAID'
               WHEN COALESCE(SUM(p."amount"), 0) < (SELECT SUM(t."amount") FROM "purchase_order_payment_terms" t WHERE t."po_id" = po."id") THEN 'PARTIALLY_PAID'
               ELSE 'PAID' END
             FROM "purchase_order_payments" p WHERE p."po_id" = po."id" AND p."status" = 'ACTIVE')`,
        [[unpaid, partly, paid]],
      );
      expect(differences.rows).toEqual([]);
    });
  });
});

describe(`${MIGRATION}: CHECK constraints`, () => {
  async function insertManualPayment(poId: string, overrides: Record<string, string | number | null> = {}): Promise<void> {
    fixtureCount += 1;
    const row = {
      id: `${tag}-pay-${fixtureCount}`, slug: `${tag}-pay-${fixtureCount}`, po_id: poId, amount: 100, amount_idr: 100,
      paid_on: "2026-12-11", status: "ACTIVE", source: "MANUAL", legacy_term_id: null,
      idempotency_key: "11111111-1111-4111-8111-111111111111", created_by: "tester@example.test",
      cancel_note: null, cancelled_by: null, cancelled_at: null, ...overrides,
    };
    await client.query(
      `INSERT INTO "purchase_order_payments" ("id", "slug", "po_id", "amount", "amount_idr", "paid_on", "status", "source",
         "legacy_term_id", "idempotency_key", "created_by", "cancel_note", "cancelled_by", "cancelled_at")
       VALUES ($1, $2, $3, $4, $5, $6::date, $7::"PurchaseOrderPaymentRecordStatus", $8::"PurchaseOrderPaymentSource",
         $9, $10::uuid, $11, $12, $13, $14::timestamp)`,
      [row.id, row.slug, row.po_id, row.amount, row.amount_idr, row.paid_on, row.status, row.source, row.legacy_term_id,
        row.idempotency_key, row.created_by, row.cancel_note, row.cancelled_by, row.cancelled_at],
    );
  }

  it("accepts a valid MANUAL payment, a valid CANCELLED payment, and a valid LEGACY payment", async () => {
    const error = await statementError(async () => {
      const poId = await insertPo("UNPAID");
      const [termId] = await insertOldTerms(poId, [{ amount: 100 }]);
      await insertManualPayment(poId);
      await insertManualPayment(poId, {
        idempotency_key: "22222222-2222-4222-8222-222222222222", status: "CANCELLED",
        cancel_note: "salah input", cancelled_by: "tester@example.test", cancelled_at: "2026-12-11 01:00:00",
      });
      await insertManualPayment(poId, { source: "LEGACY", legacy_term_id: termId!, idempotency_key: null });
    });
    expect(error).toBeNull();
  });

  const invalidPayments: Array<[string, Record<string, string | number | null>, string]> = [
    ["amount 0", { amount: 0 }, "purchase_order_payments_amount_check"],
    ["negative amount", { amount: -5 }, "purchase_order_payments_amount_check"],
    ["negative amount_idr", { amount_idr: -1 }, "purchase_order_payments_amount_check"],
    ["ACTIVE with a cancel note", { cancel_note: "x" }, "purchase_order_payments_status_check"],
    ["ACTIVE with cancelled_at", { cancelled_at: "2026-12-11 01:00:00" }, "purchase_order_payments_status_check"],
    ["CANCELLED without a note", { status: "CANCELLED", cancelled_by: "a", cancelled_at: "2026-12-11 01:00:00" }, "purchase_order_payments_status_check"],
    ["CANCELLED without cancelled_by", { status: "CANCELLED", cancel_note: "x", cancelled_at: "2026-12-11 01:00:00" }, "purchase_order_payments_status_check"],
    ["MANUAL without an idempotency key", { idempotency_key: null }, "purchase_order_payments_source_check"],
    ["LEGACY without a term", { source: "LEGACY", idempotency_key: null }, "purchase_order_payments_source_check"],
  ];
  for (const [label, overrides, constraint] of invalidPayments) {
    it(`refuses a payment: ${label}`, async () => {
      const error = await statementError(async () => {
        const poId = await insertPo("UNPAID");
        await insertManualPayment(poId, overrides);
      });
      expect(error).toMatchObject({ code: "23514", constraint });
    });
  }

  it("refuses a LEGACY payment that carries an idempotency key, and a MANUAL payment that carries a term", async () => {
    const legacyWithKey = await statementError(async () => {
      const poId = await insertPo("UNPAID");
      const [termId] = await insertOldTerms(poId, [{ amount: 100 }]);
      await insertManualPayment(poId, { source: "LEGACY", legacy_term_id: termId! });
    });
    expect(legacyWithKey).toMatchObject({ code: "23514", constraint: "purchase_order_payments_source_check" });
    const manualWithTerm = await statementError(async () => {
      const poId = await insertPo("UNPAID");
      const [termId] = await insertOldTerms(poId, [{ amount: 100 }]);
      await insertManualPayment(poId, { legacy_term_id: termId! });
    });
    expect(manualWithTerm).toMatchObject({ code: "23514", constraint: "purchase_order_payments_source_check" });
  });

  it("refuses a second payment with the same (po_id, created_by, idempotency_key)", async () => {
    const error = await statementError(async () => {
      const poId = await insertPo("UNPAID");
      await insertManualPayment(poId);
      await insertManualPayment(poId);
    });
    expect(error).toMatchObject({ code: "23505" });
  });

  async function updateTerm(set: string): Promise<(Error & { code?: string; constraint?: string }) | null> {
    return statementError(async () => {
      const poId = await insertPo("UNPAID");
      const [termId] = await insertOldTerms(poId, [{ amount: 1000 }]);
      await client.query(`UPDATE "purchase_order_payment_terms" SET ${set} WHERE "id" = $1`, [termId]);
    });
  }

  it("accepts valid term states", async () => {
    expect(await updateTerm(`"paid_amount" = 400`)).toBeNull();
    expect(await updateTerm(`"paid_amount" = 1000, "status" = 'PAID', "paid_at" = CURRENT_TIMESTAMP, "paid_by" = 'a'`)).toBeNull();
    expect(await updateTerm(`"planned_amount" = 0`)).toBeNull();
    // A zero-amount term: UNPAID with nothing paid, or PAID with nothing paid.
    expect(await updateTerm(`"amount" = 0, "amount_idr" = 0, "paid_amount" = 0`)).toBeNull();
    expect(await updateTerm(`"amount" = 0, "amount_idr" = 0, "paid_amount" = 0, "status" = 'PAID', "paid_at" = CURRENT_TIMESTAMP, "paid_by" = 'a'`)).toBeNull();
  });

  it("refuses invalid term states", async () => {
    const cases: string[] = [
      `"paid_amount" = -1`,
      `"paid_amount" = 1000.01`,
      `"paid_amount" = 1000`, // UNPAID but fully covered
      `"status" = 'PAID', "paid_at" = CURRENT_TIMESTAMP, "paid_by" = 'a', "paid_amount" = 400`, // PAID but not covered
      `"planned_amount" = -1`,
      `"paid_amount_idr" = -1`,
    ];
    for (const set of cases) {
      const error = await updateTerm(set);
      expect({ set, constraint: error?.constraint }).toEqual({ set, constraint: TERM_CHECK });
    }
  });

  it("keeps the existing term contract CHECK next to the new one", async () => {
    const result = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'purchase_order_payment_terms'::regclass AND contype = 'c' ORDER BY conname`,
    );
    const names = result.rows.map((row) => row.conname);
    expect(names).toContain("purchase_order_payment_terms_contract_check");
    expect(names).toContain(TERM_CHECK);
  });
});
