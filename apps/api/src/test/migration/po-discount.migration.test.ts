import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/po-discount.migration.test.ts
// Runs against the real migrated tables of the test database (L021). A test either rolls back its
// transaction or expects COMMIT to fail, so no row is left behind.
const TREATMENT_MIGRATION = "20261111040118_po_discount_treatment";
const CONSTRAINTS_MIGRATION = "20261111050000_po_discount_constraints";
const migrationFile = (name: string): URL =>
  new URL(`../../../prisma/migrations/${name}/migration.sql`, import.meta.url);

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `podisc-${process.pid}-${Date.now()}`;
let fixtureCount = 0;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

type Treatment = "LANDED_COST" | "INPUT_VAT" | "DISCOUNT";
type BilledBy = "SUPPLIER" | "THIRD_PARTY";

/** Inserts a supplier and a draft PO inside the open transaction; returns the PO id. */
async function insertDraftPo(subtotal: { amount: number; amount_idr: number }): Promise<string> {
  fixtureCount += 1;
  const id = `${tag}-${fixtureCount}`;
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`D${process.pid % 10000}${fixtureCount}`.slice(0, 15), id],
  );
  await client.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
       "subtotal_amount", "subtotal_amount_idr", "total_amount", "total_amount_idr",
       "supplier_payable_amount", "supplier_payable_amount_idr", "created_by", "updated_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, 'MANUAL', 'IDR', 1, CURRENT_DATE, $3, $4, 0, 0, 0, 0, 'test', 'test', CURRENT_TIMESTAMP)`,
    [id, supplier.rows[0]!.id, subtotal.amount, subtotal.amount_idr],
  );
  return id;
}

/** Inserts a charge category inside the open transaction; returns its id. */
async function insertCategory(treatment: Treatment, billedBy: BilledBy): Promise<number> {
  fixtureCount += 1;
  const slug = `${tag}-category-${fixtureCount}`;
  const category = await client.query<{ id: number }>(
    `INSERT INTO "purchase_charge_categories" ("slug", "name", "treatment", "billed_by", "updated_at")
     VALUES ($1::VARCHAR, $1::VARCHAR, $2::"PurchaseChargeTreatment", $3::"PurchaseChargeBilledBy", CURRENT_TIMESTAMP)
     RETURNING "id"`,
    [slug, treatment, billedBy],
  );
  return category.rows[0]!.id;
}

type ChargeFixture = {
  treatment: Treatment;
  billed_by?: BilledBy;
  label?: string;
  charge_type?: "FIXED" | "PERCENT";
  amount: number;
  amount_idr: number;
};

/** Inserts a charge row with its own category (SUPPLIER, so BR1 holds on the master). */
async function insertCharge(poId: string, charge: ChargeFixture): Promise<void> {
  const categoryId = await insertCategory(charge.treatment, "SUPPLIER");
  fixtureCount += 1;
  const slug = `${tag}-charge-${fixtureCount}`;
  const chargeType = charge.charge_type ?? "FIXED";
  await client.query(
    `INSERT INTO "purchase_order_charges" ("id", "slug", "po_id", "label", "charge_type", "percent_value", "amount",
       "amount_idr", "sort_order", "category_id", "treatment", "billed_by", "updated_at")
     VALUES ($1::TEXT, $1::TEXT, $2, $3, $4::"PurchaseOrderChargeType", $5, $6, $7, $8, $9,
       $10::"PurchaseChargeTreatment", $11::"PurchaseChargeBilledBy", CURRENT_TIMESTAMP)`,
    [
      slug, poId, charge.label ?? "Biaya", chargeType, chargeType === "PERCENT" ? 10 : null,
      charge.amount, charge.amount_idr, fixtureCount, categoryId, charge.treatment, charge.billed_by ?? "SUPPLIER",
    ],
  );
}

/** Runs `body` in a transaction and rolls back. Returns the first statement error, or null. */
async function statementError(body: () => Promise<void>): Promise<(Error & { constraint?: string }) | null> {
  await client.query("BEGIN");
  try {
    await body();
    return null;
  } catch (error) {
    return error as Error & { constraint?: string };
  } finally {
    await client.query("ROLLBACK");
  }
}

/** Runs `body` in a transaction, fires the deferred triggers, and rolls back. Returns the error or null. */
async function deferredCheckError(body: () => Promise<void>): Promise<Error | null> {
  return statementError(async () => {
    await body();
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
  });
}

/** Runs `body` in a transaction and returns the COMMIT error, or null when COMMIT passed. */
async function commitError(body: () => Promise<void>): Promise<Error | null> {
  await client.query("BEGIN");
  try {
    await body();
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  try {
    await client.query("COMMIT");
    return null;
  } catch (error) {
    return error as Error;
  }
}

describe(`${CONSTRAINTS_MIGRATION}: BR1, DISCOUNT is billed by the supplier (AC18)`, () => {
  it("refuses a DISCOUNT category billed by a third party", async () => {
    const error = await statementError(async () => {
      await insertCategory("DISCOUNT", "THIRD_PARTY");
    });

    expect(error?.constraint).toBe("purchase_charge_categories_discount_billed_by_check");
  });

  it("refuses a DISCOUNT charge snapshot billed by a third party", async () => {
    const error = await statementError(async () => {
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "DISCOUNT", billed_by: "THIRD_PARTY", amount: 100, amount_idr: 100 });
    });

    expect(error?.constraint).toBe("purchase_order_charges_discount_billed_by_check");
  });

  it("accepts a DISCOUNT category and charge billed by the supplier, and a third-party LANDED_COST charge", async () => {
    const error = await deferredCheckError(async () => {
      await insertCategory("DISCOUNT", "SUPPLIER");
      await insertCategory("LANDED_COST", "THIRD_PARTY");
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 100, amount_idr: 100 });
      await insertCharge(poId, { treatment: "LANDED_COST", billed_by: "THIRD_PARTY", amount: 50, amount_idr: 50 });
    });

    expect(error).toBeNull();
  });
});

describe(`${CONSTRAINTS_MIGRATION}: BR2, a discount amount is never negative (AC18)`, () => {
  // purchase_order_charges_contract_check also refuses a negative amount on every row. The test drops it
  // inside the rolled-back transaction, so it proves the discount CHECK alone.
  const withoutContractCheck = async (charge: ChargeFixture): Promise<(Error & { constraint?: string }) | null> =>
    statementError(async () => {
      await client.query(`ALTER TABLE "purchase_order_charges" DROP CONSTRAINT "purchase_order_charges_contract_check"`);
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, charge);
    });

  it("refuses a discount row with an amount below 0", async () => {
    const error = await withoutContractCheck({ treatment: "DISCOUNT", amount: -1, amount_idr: 0 });

    expect(error?.constraint).toBe("purchase_order_charges_discount_amount_check");
  });

  it("refuses a discount row with an amount_idr below 0", async () => {
    const error = await withoutContractCheck({ treatment: "DISCOUNT", amount: 1, amount_idr: -1 });

    expect(error?.constraint).toBe("purchase_order_charges_discount_amount_check");
  });

  it("covers only discount rows: a LANDED_COST row keeps its current rules", async () => {
    const error = await withoutContractCheck({ treatment: "LANDED_COST", amount: -1, amount_idr: -1 });

    expect(error).toBeNull();
  });

  it("accepts a discount amount of 0 (a rounded percent, or an IDR amount capped by BR6)", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "DISCOUNT", charge_type: "PERCENT", amount: 0, amount_idr: 0 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 0.01, amount_idr: 0 });
    });

    expect(error).toBeNull();
  });
});

describe(`${CONSTRAINTS_MIGRATION}: BR3, the discount sum is not more than the subtotal (AC18, AB3)`, () => {
  it("refuses discount rows above the subtotal in the PO currency at commit", async () => {
    const error = await commitError(async () => {
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 600, amount_idr: 500 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 401, amount_idr: 500 });
    });

    expect(error?.message).toContain("purchase_order_charge_choice_check");
    expect(error?.message).toContain("discount");
  });

  it("refuses discount rows above the subtotal in IDR when the PO currency sum fits", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ amount: 100, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 50, amount_idr: 1000.01 });
    });

    expect(error?.message).toContain("purchase_order_charge_choice_check");
    expect(error?.message).toContain("discount");
  });

  it("accepts a discount sum equal to the subtotal (AC6: net goods 0)", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 400, amount_idr: 400 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 600, amount_idr: 600 });
    });

    expect(error).toBeNull();
  });

  it("counts only DISCOUNT snapshots: a stored LANDED_COST row named Diskon above the subtotal passes", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "LANDED_COST", label: "Diskon", amount: 5000, amount_idr: 5000 });
    });

    expect(error).toBeNull();
  });

  it("keeps the existing charge choice rules", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "INPUT_VAT", amount: 110, amount_idr: 110 });
      await client.query(`UPDATE "purchase_orders" SET "vat_exempt" = true WHERE "id" = $1`, [poId]);
    });

    expect(error?.message).toContain("purchase_order_charge_choice_check");
    expect(error?.message).toContain("INPUT_VAT");
  });
});

describe(`${CONSTRAINTS_MIGRATION}: a subtotal update fires the trigger (AC26)`, () => {
  /** Inserts a valid PO with a discount, fires its insert events, then runs `update` as the only queued event. */
  const lowerSubtotal = (update: string): Promise<Error | null> =>
    commitError(async () => {
      const poId = await insertDraftPo({ amount: 1000, amount_idr: 1000 });
      await insertCharge(poId, { treatment: "DISCOUNT", amount: 800, amount_idr: 800 });
      await client.query("SET CONSTRAINTS ALL IMMEDIATE");
      await client.query("SET CONSTRAINTS ALL DEFERRED");
      await client.query(`UPDATE "purchase_orders" SET ${update} WHERE "id" = $1`, [poId]);
    });

  it("fails the commit of a direct update that lowers subtotal_amount below the discount sum", async () => {
    const error = await lowerSubtotal(`"subtotal_amount" = 500`);

    expect(error?.message).toContain("purchase_order_charge_choice_check");
    expect(error?.message).toContain("discount");
  });

  it("fails the commit of a direct update that lowers subtotal_amount_idr below the discount sum", async () => {
    const error = await lowerSubtotal(`"subtotal_amount_idr" = 500`);

    expect(error?.message).toContain("purchase_order_charge_choice_check");
    expect(error?.message).toContain("discount");
  });

  it("keeps both triggers deferrable and initially deferred, with the subtotal columns in the PO trigger", async () => {
    const rows = await client.query<{ table: string; deferrable: boolean; deferred: boolean; columns: string[] }>(
      `SELECT c.relname AS "table", t.tgdeferrable AS deferrable, t.tginitdeferred AS deferred,
         COALESCE(ARRAY(
           SELECT a.attname::TEXT FROM unnest(t.tgattr::SMALLINT[]) AS k(attnum)
           JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = k.attnum ORDER BY a.attname
         ), ARRAY[]::TEXT[]) AS columns
       FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
       WHERE t.tgname = 'purchase_order_charge_choice_check' ORDER BY c.relname`,
    );

    expect(rows.rows).toEqual([
      { table: "purchase_order_charges", deferrable: true, deferred: true, columns: [] },
      {
        table: "purchase_orders", deferrable: true, deferred: true,
        columns: ["no_additional_charges", "subtotal_amount", "subtotal_amount_idr", "vat_exempt"],
      },
    ]);
  });
});

describe("po discount migrations: data safety and checksums (N1)", () => {
  it("migration 1 only adds the enum value", async () => {
    const sql = await Bun.file(migrationFile(TREATMENT_MIGRATION)).text();
    const statements = sql.split("\n").filter((line) => line.trim() !== "" && !line.trim().startsWith("--"));

    expect(statements).toEqual([`ALTER TYPE "PurchaseChargeTreatment" ADD VALUE 'DISCOUNT';`]);
  });

  it("migration 2 updates, deletes, inserts, and drops no row or constraint", async () => {
    const sql = await Bun.file(migrationFile(CONSTRAINTS_MIGRATION)).text();

    expect(sql).not.toMatch(/^\s*(UPDATE|DELETE|INSERT|TRUNCATE)\b/im);
    expect(sql).not.toMatch(/DROP\s+(TABLE|CONSTRAINT|INDEX|COLUMN|FUNCTION)/i);
  });

  it("each applied checksum equals the sha256 of its migration file", async () => {
    for (const name of [TREATMENT_MIGRATION, CONSTRAINTS_MIGRATION]) {
      const bytes = await Bun.file(migrationFile(name)).bytes();
      const fileChecksum = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
      const applied = await client.query<{ checksum: string; finished: boolean }>(
        `SELECT checksum, finished_at IS NOT NULL AS finished FROM "_prisma_migrations"
         WHERE migration_name = $1 AND rolled_back_at IS NULL`,
        [name],
      );

      expect(applied.rows).toEqual([{ checksum: fileChecksum, finished: true }]);
    }
  });
});
