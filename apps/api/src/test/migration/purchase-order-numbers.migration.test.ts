import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips the shared DB and Redis resets for migration tests):
//   bun test src/test/migration/purchase-order-numbers.migration.test.ts
// Runs against the real migrated tables of the test database (L021), inside one transaction that is rolled
// back, so no row is left behind. A SAVEPOINT isolates each case that expects a database error.
// Covers plan T4: BR10, BR11, D13 of docs/plans/2026-11-25-po-number-edit.md.
const MIGRATION = "20261125050202_purchase_order_numbers";
const migrationSql = readFileSync(
  new URL(`../../../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url),
  "utf8",
);

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `ponum-${process.pid}-${Date.now()}`;
let fixtureCount = 0;
let supplierId = 0;

type RegistryRow = {
  po_number: string;
  po_id: string;
  current_po_id: string | null;
  assigned_by: string;
  retired_at: Date | null;
  retired_by: string | null;
};

/** The statement of one marked section of the migration SQL (`-- [name]` to the next `-- [`). */
const section = (name: string): string => {
  const start = migrationSql.indexOf(`-- [${name}]`);
  if (start < 0) throw new Error(`Migration section [${name}] is missing`);
  const next = migrationSql.indexOf("\n-- [", start + 1);
  return migrationSql.slice(start, next < 0 ? undefined : next);
};

/** Inserts a PO inside the open transaction; returns its id. */
const insertPo = async (
  poNumber: string | null,
  extra: { orderedAt?: string; orderedBy?: string; updatedBy?: string } = {},
): Promise<string> => {
  fixtureCount += 1;
  const id = `${tag}-${fixtureCount}`;
  await client.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "po_number", "supplier_id", "source", "currency", "exchange_rate",
       "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
       "created_by", "updated_by", "ordered_at", "ordered_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, $3, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0,
       'test', $4, $5::timestamp, $6, CURRENT_TIMESTAMP)`,
    [id, poNumber, supplierId, extra.updatedBy ?? "creator@example.test", extra.orderedAt ?? null, extra.orderedBy ?? null],
  );
  return id;
};

const setNumber = (poId: string, poNumber: string | null, actor = "editor@example.test") =>
  client.query(`UPDATE "purchase_orders" SET "po_number" = $1, "updated_by" = $2 WHERE "id" = $3`, [
    poNumber,
    actor,
    poId,
  ]);

const registryOf = async (poId: string): Promise<RegistryRow[]> => {
  const { rows } = await client.query<RegistryRow>(
    `SELECT "po_number", "po_id", "current_po_id", "assigned_by", "retired_at", "retired_by"
     FROM "purchase_order_numbers" WHERE "po_id" = $1 ORDER BY "assigned_at", "po_number"`,
    [poId],
  );
  return rows;
};

/** Runs a statement that must fail; returns its SQLSTATE and rolls back to the savepoint. */
const sqlState = async (run: () => Promise<unknown>): Promise<string | undefined> => {
  await client.query("SAVEPOINT probe");
  try {
    await run();
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT probe");
  }
};

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

beforeEach(async () => {
  await client.query("BEGIN");
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`N${process.pid % 10000}${Date.now() % 100000}`.slice(0, 15), `${tag}-supplier`],
  );
  supplierId = supplier.rows[0]!.id;
});

afterEach(async () => {
  await client.query("ROLLBACK");
});

describe(MIGRATION, () => {
  describe("backfill", () => {
    it("gives one current row per numbered PO and none for an unnumbered PO", async () => {
      const ordered = await insertPo("PO-202610-0001", { orderedAt: "2026-10-05 03:00:00", orderedBy: "buyer@example.test" });
      const noOrderedBy = await insertPo("PO-202610-0002", { updatedBy: "fallback@example.test" });
      const draft = await insertPo(null);
      // po-number-format (data.md → Reference check): the delete guard refuses this DELETE while the
      // POs exist, and the series guard refuses a legacy pair that the backfill inserts again. Both
      // are off only inside this rolled-back transaction; the rollback restores them.
      await client.query(
        `ALTER TABLE "purchase_order_numbers"
           DISABLE TRIGGER "purchase_order_numbers_delete_guard",
           DISABLE TRIGGER "purchase_order_numbers_series_guard"`,
      );
      await client.query(`DELETE FROM "purchase_order_numbers"`);

      await client.query(section("backfill"));

      const orderedRows = await registryOf(ordered);
      expect(orderedRows).toHaveLength(1);
      expect(orderedRows[0]).toMatchObject({
        po_number: "PO-202610-0001",
        current_po_id: ordered,
        assigned_by: "buyer@example.test",
        retired_at: null,
      });
      const fallbackRows = await registryOf(noOrderedBy);
      expect(fallbackRows).toHaveLength(1);
      expect(fallbackRows[0]).toMatchObject({ assigned_by: "migration", current_po_id: noOrderedBy });
      expect(await registryOf(draft)).toHaveLength(0);
      const { rows } = await client.query<{ total: string; numbered: string }>(
        `SELECT (SELECT COUNT(*) FROM "purchase_order_numbers") AS total,
                (SELECT COUNT(*) FROM "purchase_orders" WHERE "po_number" IS NOT NULL) AS numbered`,
      );
      expect(rows[0]!.total).toBe(rows[0]!.numbered);
    });
  });

  describe("trigger purchase_orders_number_registry", () => {
    it("registers the number of an inserted PO as current, with the actor of updated_by", async () => {
      const id = await insertPo("PO-202610-0010", { updatedBy: "creator@example.test" });

      const rows = await registryOf(id);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        po_number: "PO-202610-0010",
        current_po_id: id,
        assigned_by: "creator@example.test",
        retired_at: null,
        retired_by: null,
      });
    });

    it("registers nothing for a PO inserted without a number", async () => {
      const id = await insertPo(null);

      expect(await registryOf(id)).toHaveLength(0);
    });

    it("registers the number when a draft gets its first number", async () => {
      const id = await insertPo(null);

      await setNumber(id, "PO-202610-0011", "approver@example.test");

      const rows = await registryOf(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ po_number: "PO-202610-0011", current_po_id: id, assigned_by: "approver@example.test" });
    });

    it("retires the old row and inserts the new row when the number changes", async () => {
      const id = await insertPo("PO-202610-0012");

      await setNumber(id, "PO-202611-0003", "editor@example.test");

      const rows = await registryOf(id);
      expect(rows).toHaveLength(2);
      const old = rows.find((row) => row.po_number === "PO-202610-0012")!;
      const next = rows.find((row) => row.po_number === "PO-202611-0003")!;
      expect(old.current_po_id).toBeNull();
      expect(old.retired_at).not.toBeNull();
      expect(old.retired_by).toBe("editor@example.test");
      expect(next).toMatchObject({ current_po_id: id, retired_at: null, assigned_by: "editor@example.test" });
    });

    it("writes nothing when an UPDATE keeps the same number", async () => {
      const id = await insertPo("PO-202610-0013");

      await setNumber(id, "PO-202610-0013", "editor@example.test");

      const rows = await registryOf(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ current_po_id: id, retired_at: null });
    });

    it("refuses to set a PO back to its own retired number (23505)", async () => {
      const id = await insertPo("PO-202610-0014");
      await setNumber(id, "PO-202611-0004");

      const state = await sqlState(() => setNumber(id, "PO-202610-0014"));

      expect(state).toBe("23505");
    });

    it("refuses a number that another PO holds as current (23505)", async () => {
      await insertPo("PO-202610-0015");
      const other = await insertPo("PO-202610-0016");

      const state = await sqlState(() => setNumber(other, "PO-202610-0015"));

      expect(state).toBe("23505");
    });

    it("refuses a number that another PO holds as retired (23505)", async () => {
      const first = await insertPo("PO-202610-0017");
      await setNumber(first, "PO-202611-0005");
      const other = await insertPo("PO-202610-0018");

      const state = await sqlState(() => setNumber(other, "PO-202610-0017"));

      expect(state).toBe("23505");
    });

    it("refuses an INSERT of a PO with a number that the registry already holds (23505)", async () => {
      await insertPo("PO-202610-0019");

      const state = await sqlState(() => insertPo("PO-202610-0019"));

      expect(state).toBe("23505");
    });
  });

  describe("table constraints", () => {
    const insertRow = (poId: string, number: string, current: string | null, retiredAt: string | null) =>
      client.query(
        `INSERT INTO "purchase_order_numbers" ("po_number", "po_id", "current_po_id", "assigned_at", "assigned_by", "retired_at")
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP, 'test', $4::timestamp)`,
        [number, poId, current, retiredAt],
      );

    it("rejects a current row without current_po_id (CHECK current_matches_retired, 23514)", async () => {
      const id = await insertPo(null);

      const state = await sqlState(() => insertRow(id, "PO-202610-0020", null, null));

      expect(state).toBe("23514");
    });

    it("rejects a retired row that still has current_po_id (CHECK current_matches_retired, 23514)", async () => {
      const id = await insertPo(null);

      const state = await sqlState(() => insertRow(id, "PO-202610-0021", id, "2026-10-01 00:00:00"));

      expect(state).toBe("23514");
    });

    it("rejects a current_po_id that differs from po_id (CHECK current_is_owner, 23514)", async () => {
      const owner = await insertPo(null);
      const other = await insertPo(null);

      const state = await sqlState(() => insertRow(owner, "PO-202610-0022", other, null));

      expect(state).toBe("23514");
    });

    it("rejects a second current number for one PO (unique current_po_id, 23505)", async () => {
      const id = await insertPo("PO-202610-0023");

      const state = await sqlState(() => insertRow(id, "PO-202610-0024", id, null));

      expect(state).toBe("23505");
    });

    it("deletes the current and retired registry rows with their PO and keeps another PO's rows (FK Cascade, N7)", async () => {
      const id = await insertPo("PO-202610-0025");
      await setNumber(id, "PO-202611-0025");
      const other = await insertPo("PO-202610-0026");
      expect(await registryOf(id)).toHaveLength(2);
      const kept = await registryOf(other);
      expect(kept).toHaveLength(1);

      await client.query(`DELETE FROM "purchase_orders" WHERE "id" = $1`, [id]);

      expect(await registryOf(id)).toHaveLength(0);
      expect(await registryOf(other)).toEqual(kept);
    });
  });
});
