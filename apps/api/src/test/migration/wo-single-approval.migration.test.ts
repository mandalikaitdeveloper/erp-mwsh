import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/wo-single-approval.migration.test.ts
// Runs against the real migrated tables of the test database. A test either rolls back its
// transaction or expects COMMIT to fail, so no row is left behind.
const MIGRATION = new URL(
  "../../../prisma/migrations/20261028125042_wo_single_approval/migration.sql",
  import.meta.url,
);
const ROLE_GRANT_MARKER = "-- Role grant (BR8, BR16)";

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `wosa-${process.pid}-${Date.now()}`;
let fixtureCount = 0;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

type ChargeTreatment = "LANDED_COST" | "INPUT_VAT";

/** Inserts a supplier, a charge category, and a draft PO inside the open transaction; returns the PO id. */
async function insertDraftPo(flags: { no_additional_charges: boolean; vat_exempt: boolean }): Promise<string> {
  fixtureCount += 1;
  const id = `${tag}-${fixtureCount}`;
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`W${process.pid % 10000}${fixtureCount}`.slice(0, 15), id],
  );
  await client.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
       "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
       "no_additional_charges", "vat_exempt", "created_by", "updated_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0, $3, $4, 'test', 'test', CURRENT_TIMESTAMP)`,
    [id, supplier.rows[0]!.id, flags.no_additional_charges, flags.vat_exempt],
  );
  return id;
}

async function insertCharge(poId: string, treatment: ChargeTreatment): Promise<void> {
  fixtureCount += 1;
  const slug = `${tag}-charge-${fixtureCount}`;
  const category = await client.query<{ id: number }>(
    `INSERT INTO "purchase_charge_categories" ("slug", "name", "treatment", "billed_by", "updated_at")
     VALUES ($1::VARCHAR, $1::VARCHAR, $2::"PurchaseChargeTreatment", 'SUPPLIER', CURRENT_TIMESTAMP) RETURNING "id"`,
    [slug, treatment],
  );
  await client.query(
    `INSERT INTO "purchase_order_charges" ("id", "slug", "po_id", "label", "charge_type", "amount", "amount_idr",
       "sort_order", "category_id", "treatment", "billed_by", "updated_at")
     VALUES ($1::TEXT, $1::TEXT, $2, 'Biaya', 'FIXED', 1000, 1000, $3, $4, $5::"PurchaseChargeTreatment", 'SUPPLIER', CURRENT_TIMESTAMP)`,
    [slug, poId, fixtureCount, category.rows[0]!.id, treatment],
  );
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

/** Runs `body` in a transaction, fires the deferred triggers, and rolls back. Returns the trigger error or null. */
async function deferredCheckError(body: () => Promise<void>): Promise<Error | null> {
  await client.query("BEGIN");
  try {
    await body();
    await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    return null;
  } catch (error) {
    return error as Error;
  } finally {
    await client.query("ROLLBACK");
  }
}

describe("20261028125042_wo_single_approval: charge choice trigger (AC14 DB part)", () => {
  it("refuses a direct insert of a charge on a no-charges PO at commit, not at the statement", async () => {
    const error = await commitError(async () => {
      const poId = await insertDraftPo({ no_additional_charges: true, vat_exempt: false });
      await insertCharge(poId, "LANDED_COST");
    });
    expect(error?.message).toContain("purchase_order_charge_choice_check");
  });

  it("refuses an INPUT_VAT charge on a vat-exempt PO at commit", async () => {
    const error = await commitError(async () => {
      const poId = await insertDraftPo({ no_additional_charges: false, vat_exempt: true });
      await insertCharge(poId, "INPUT_VAT");
    });
    expect(error?.message).toContain("purchase_order_charge_choice_check");
  });

  it("refuses a flag update on a PO that already has a conflicting charge", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ no_additional_charges: false, vat_exempt: false });
      await insertCharge(poId, "INPUT_VAT");
      await client.query(`UPDATE "purchase_orders" SET "vat_exempt" = true WHERE "id" = $1`, [poId]);
    });
    expect(error?.message).toContain("purchase_order_charge_choice_check");
  });

  it("accepts a charge that removes the conflict in the same transaction (checked once at commit)", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ no_additional_charges: true, vat_exempt: false });
      await insertCharge(poId, "LANDED_COST");
      await client.query(`UPDATE "purchase_orders" SET "no_additional_charges" = false WHERE "id" = $1`, [poId]);
    });
    expect(error).toBeNull();
  });

  it("accepts a non-VAT charge on a vat-exempt PO and a no-charges PO without charges", async () => {
    const error = await deferredCheckError(async () => {
      const vatExempt = await insertDraftPo({ no_additional_charges: false, vat_exempt: true });
      await insertCharge(vatExempt, "LANDED_COST");
      await insertDraftPo({ no_additional_charges: true, vat_exempt: true });
    });
    expect(error).toBeNull();
  });

  it("is a deferrable, initially deferred constraint trigger on both tables", async () => {
    const rows = await client.query<{ table: string; deferrable: boolean; deferred: boolean }>(
      `SELECT c.relname AS "table", t.tgdeferrable AS deferrable, t.tginitdeferred AS deferred
       FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
       WHERE t.tgname = 'purchase_order_charge_choice_check' ORDER BY c.relname`,
    );
    expect(rows.rows).toEqual([
      { table: "purchase_order_charges", deferrable: true, deferred: true },
      { table: "purchase_orders", deferrable: true, deferred: true },
    ]);
  });
});

describe("20261028125042_wo_single_approval: decision request scope (AC23)", () => {
  it("stores a scope of 84 characters (po:<uuid>:approve:<uuid>)", async () => {
    const error = await deferredCheckError(async () => {
      const poId = await insertDraftPo({ no_additional_charges: false, vat_exempt: false });
      const scope = `po:${crypto.randomUUID()}:approve:${crypto.randomUUID()}`;
      expect(scope).toHaveLength(84);
      await client.query(
        `INSERT INTO "purchase_order_decision_requests" ("id", "idempotency_scope", "idempotency_key", "request_hash",
           "po_id", "response") VALUES ($1, $2, $3, $4, $5, '{}'::jsonb)`,
        [crypto.randomUUID(), scope, crypto.randomUUID(), "0".repeat(64), poId],
      );
      const stored = await client.query<{ scope: string }>(
        `SELECT "idempotency_scope" AS scope FROM "purchase_order_decision_requests" WHERE "po_id" = $1`,
        [poId],
      );
      expect(stored.rows[0]?.scope).toBe(scope);
    });
    expect(error).toBeNull();
  });
});

describe("20261028125042_wo_single_approval: Role grant (BR8, BR16)", () => {
  const readRoles = async () =>
    (
      await client.query<{ id: string; permissions: string[] }>(
        `SELECT id, permissions FROM "roles" WHERE id LIKE $1 ORDER BY id`,
        [`${tag}-role-%`],
      )
    ).rows;

  it("appends amend and publish where order is held, only when absent, and is idempotent", async () => {
    const sql = await Bun.file(MIGRATION).text();
    const markerAt = sql.indexOf(ROLE_GRANT_MARKER);
    expect(markerAt).toBeGreaterThan(-1);
    const grantSql = sql.slice(markerAt);

    await client.query("BEGIN");
    try {
      await client.query(
        `INSERT INTO "divisions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
        [`${tag}-div`],
      );
      const roles: Array<[string, string[]]> = [
        ["local", ["purchase:po:local:read", "purchase:po:local:order"]],
        ["partial", ["purchase:po:import:order", "purchase:po:import:amend", "purchase:po:fragrance:order"]],
        ["reader", ["purchase:po:local:read"]],
      ];
      for (const [key, permissions] of roles) {
        await client.query(
          `INSERT INTO "positions" ("id", "name", "slug", "updated_at") VALUES ($1::TEXT, $1::VARCHAR, $1::VARCHAR, CURRENT_TIMESTAMP)`,
          [`${tag}-role-${key}`],
        );
        await client.query(
          `INSERT INTO "roles" ("id", "slug", "division_id", "position_id", "permissions", "updated_at")
           VALUES ($1::TEXT, $1::VARCHAR, $2, $1, $3::TEXT[], CURRENT_TIMESTAMP)`,
          [`${tag}-role-${key}`, `${tag}-div`, permissions],
        );
      }

      await client.query(grantSql);
      const granted = await readRoles();
      expect(granted).toEqual([
        {
          id: `${tag}-role-local`,
          permissions: [
            "purchase:po:local:read", "purchase:po:local:order",
            "purchase:po:local:amend", "purchase:po:local:publish",
          ],
        },
        {
          id: `${tag}-role-partial`,
          permissions: [
            "purchase:po:import:order", "purchase:po:import:amend", "purchase:po:fragrance:order",
            "purchase:po:fragrance:amend", "purchase:po:fragrance:publish", "purchase:po:import:publish",
          ],
        },
        { id: `${tag}-role-reader`, permissions: ["purchase:po:local:read"] },
      ]);

      await client.query(grantSql);
      expect(await readRoles()).toEqual(granted);
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
