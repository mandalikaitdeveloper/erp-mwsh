import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips the shared DB and Redis resets for migration tests):
//   bun test src/test/migration/po-number-six-digits.migration.test.ts
// Runs against the real migrated tables of the test database (L021), inside one transaction that is rolled
// back, so no row is left behind. A SAVEPOINT isolates each case that expects a database error.
// Covers plan T4: BR3, BR5, BR8, BR9, AB1 of docs/plans/2026-11-26-po-number-six-digits.md.
const MIGRATION = "20261126111219_po_number_six_digits";
const migrationSql = readFileSync(
  new URL(`../../../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url),
  "utf8",
);

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `po6-${process.pid}-${Date.now()}`;
let fixtureCount = 0;
let supplierId = 0;

type RegistryRow = {
  po_number: string;
  po_id: string;
  current_po_id: string | null;
  retired_at: Date | null;
};

/** The statement of one marked section of the migration SQL (`-- [name]` to the next `-- [`). */
const section = (name: string): string => {
  const start = migrationSql.indexOf(`-- [${name}]`);
  if (start < 0) throw new Error(`Migration section [${name}] is missing`);
  const next = migrationSql.indexOf("\n-- [", start + 1);
  return migrationSql.slice(start, next < 0 ? undefined : next);
};

/** Inserts a PO on a given connection; returns its id. */
const insertPoOn = async (db: Client, poNumber: string | null, supplier: number): Promise<string> => {
  fixtureCount += 1;
  const id = `${tag}-${fixtureCount}`;
  await db.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "po_number", "supplier_id", "source", "currency", "exchange_rate",
       "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
       "created_by", "updated_by", "ordered_at", "ordered_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, $3, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0,
       'test', 'creator@example.test', NULL, NULL, CURRENT_TIMESTAMP)`,
    [id, poNumber, supplier],
  );
  return id;
};

/** Inserts a PO inside the open transaction; returns its id. */
const insertPo = (poNumber: string | null): Promise<string> => insertPoOn(client, poNumber, supplierId);

const setNumber = (poId: string, poNumber: string | null, actor = "editor@example.test") =>
  client.query(`UPDATE "purchase_orders" SET "po_number" = $1, "updated_by" = $2 WHERE "id" = $3`, [
    poNumber,
    actor,
    poId,
  ]);

const numberStateOf = async (poId: string): Promise<{ po_number: string | null; po_number_sort: string | null }> => {
  const { rows } = await client.query<{ po_number: string | null; po_number_sort: string | null }>(
    `SELECT "po_number", "po_number_sort" FROM "purchase_orders" WHERE "id" = $1`,
    [poId],
  );
  return rows[0]!;
};

const registryOf = async (poId: string): Promise<RegistryRow[]> => {
  const { rows } = await client.query<RegistryRow>(
    `SELECT "po_number", "po_id", "current_po_id", "retired_at"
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

/** True when the backend `pid` waits on a lock. Scoped to the blocked session (L153). */
const isBlocked = async (pid: number): Promise<boolean> => {
  const { rows } = await client.query<{ blocked: boolean }>(
    `SELECT COALESCE(wait_event_type = 'Lock', false) AS "blocked"
     FROM pg_stat_activity WHERE datname = current_database() AND pid = $1`,
    [pid],
  );
  return rows[0]?.blocked ?? false;
};

const waitUntil = async (done: () => Promise<boolean>): Promise<void> => {
  for (let attempt = 0; attempt < 250; attempt += 1) {
    if (await done()) return;
    await Bun.sleep(20);
  }
  throw new Error("race setup timed out");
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
  describe("CHECK purchase_document_sequences_next_value_check", () => {
    const insertSequence = (nextValue: number) =>
      client.query(
        `INSERT INTO "purchase_document_sequences" ("document_type", "period_key", "next_value", "updated_at")
         VALUES ('PO', '9912', $1, CURRENT_TIMESTAMP)`,
        [nextValue],
      );

    it("accepts the last number 999999 and the next_value 1000000 (BR3)", async () => {
      await insertSequence(1000000);

      const { rows } = await client.query<{ next_value: number }>(
        `SELECT "next_value" FROM "purchase_document_sequences" WHERE "document_type" = 'PO' AND "period_key" = '9912'`,
      );
      expect(rows[0]?.next_value).toBe(1_000_000);
    });

    it("refuses 1000001, one above the next_value bound (23514)", async () => {
      expect(await sqlState(() => insertSequence(1_000_001))).toBe("23514");
    });

    it("refuses 0 (23514)", async () => {
      expect(await sqlState(() => insertSequence(0))).toBe("23514");
    });
  });

  describe("function purchase_po_number_sort_key", () => {
    const sortKey = async (value: string | null): Promise<string | null> => {
      const { rows } = await client.query<{ key: string | null }>(
        `SELECT "purchase_po_number_sort_key"($1::text) AS "key"`,
        [value],
      );
      return rows[0]!.key;
    };

    it("adds two zeros before the 4-digit sequence (BR9)", async () => {
      expect(await sortKey("PO-202611-0123")).toBe("PO-202611-000123");
    });

    it("returns a 6-digit number unchanged (BR9)", async () => {
      expect(await sortKey("PO-202611-000124")).toBe("PO-202611-000124");
    });

    it("returns any other value unchanged", async () => {
      expect(await sortKey("PO-FRM-DRILL")).toBe("PO-FRM-DRILL");
    });

    it("keeps NULL as NULL", async () => {
      expect(await sortKey(null)).toBeNull();
    });
  });

  describe("trigger purchase_orders_po_number_sort", () => {
    it("fills po_number_sort on insert and on an update of po_number (BR9)", async () => {
      const id = await insertPo("PO-202611-0123");

      expect((await numberStateOf(id)).po_number_sort).toBe("PO-202611-000123");

      await setNumber(id, "PO-202611-000124");

      expect((await numberStateOf(id)).po_number_sort).toBe("PO-202611-000124");
    });

    it("clears po_number_sort when po_number becomes NULL", async () => {
      const id = await insertPo("PO-202611-0125");

      await setNumber(id, null);

      expect(await numberStateOf(id)).toEqual({ po_number: null, po_number_sort: null });
    });
  });

  describe("trigger purchase_order_numbers_equivalent_check (BR8)", () => {
    it("refuses the same value in the other width for another PO (23505)", async () => {
      await insertPo("PO-202611-0123");
      const other = await insertPo(null);

      const state = await sqlState(() => setNumber(other, "PO-202611-000123"));

      expect(state).toBe("23505");
    });

    it("refuses a retired number of another PO in the other width (23505)", async () => {
      const first = await insertPo("PO-202611-0124");
      await setNumber(first, "PO-202611-000125");
      const other = await insertPo(null);

      const state = await sqlState(() => setNumber(other, "PO-202611-000124"));

      expect(state).toBe("23505");
    });

    it("lets the same PO retire its 4-digit number and take the 6-digit form (BR8)", async () => {
      const id = await insertPo("PO-202611-0123");

      await setNumber(id, "PO-202611-000123");

      expect(await numberStateOf(id)).toEqual({ po_number: "PO-202611-000123", po_number_sort: "PO-202611-000123" });
      const rows = await registryOf(id);
      expect(rows).toHaveLength(2);
      const old = rows.find((row) => row.po_number === "PO-202611-0123")!;
      const next = rows.find((row) => row.po_number === "PO-202611-000123")!;
      expect(old.current_po_id).toBeNull();
      expect(old.retired_at).not.toBeNull();
      expect(next).toMatchObject({ current_po_id: id, retired_at: null });
    });
  });

  describe("backfill", () => {
    it("fills po_number_sort of an existing row and adds no registry row", async () => {
      const id = await insertPo("PO-202610-0999");
      await client.query(`UPDATE "purchase_orders" SET "po_number_sort" = NULL WHERE "id" = $1`, [id]);
      const registered = (await registryOf(id)).length;

      await client.query(section("backfill"));

      expect((await numberStateOf(id)).po_number_sort).toBe("PO-202610-000999");
      expect(await registryOf(id)).toHaveLength(registered);
      expect(registered).toBe(1);
    });

    it("leaves an unnumbered PO null", async () => {
      const id = await insertPo(null);

      await client.query(section("backfill"));

      expect((await numberStateOf(id)).po_number_sort).toBeNull();
    });
  });

  describe("AB1 equivalent number race", () => {
    // Two real transactions: the first holds the advisory lock of the key, the second starts with
    // `.then()` and waits on it (L036, L042). Exactly one commits; the other fails with 23505.
    it("commits one of two inserts of one value in the two widths and refuses the other (23505)", async () => {
      const clientA = new Client({ connectionString: env.DATABASE_URL });
      const clientB = new Client({ connectionString: env.DATABASE_URL });
      await clientA.connect();
      await clientB.connect();
      let holderId: string | undefined;
      let raceSupplier = 0;
      try {
        const supplier = await clientA.query<{ id: number }>(
          `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
           VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
          [`R${process.pid % 10000}${Date.now() % 100000}`.slice(0, 15), `${tag}-race-supplier`],
        );
        raceSupplier = supplier.rows[0]!.id;

        await clientA.query("BEGIN");
        holderId = await insertPoOn(clientA, "PO-202611-0123", raceSupplier);

        await clientB.query("BEGIN");
        const pid = (await clientB.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
        let otherSettled = false;
        const other = insertPoOn(clientB, "PO-202611-000123", raceSupplier)
          .then((id) => ({ ok: true as const, id }))
          .catch((error: { code?: string }) => ({ ok: false as const, code: error.code }))
          .finally(() => {
            otherSettled = true;
          });

        await waitUntil(async () => otherSettled || isBlocked(pid));
        await clientA.query("COMMIT");
        const outcome = await other;

        expect(outcome).toEqual({ ok: false, code: "23505" });
        const holder = await clientA.query<{ po_number: string; po_number_sort: string }>(
          `SELECT "po_number", "po_number_sort" FROM "purchase_orders" WHERE "id" = $1`,
          [holderId],
        );
        expect(holder.rows[0]).toEqual({ po_number: "PO-202611-0123", po_number_sort: "PO-202611-000123" });
        const count = await clientA.query<{ total: string }>(
          `SELECT COUNT(*) AS "total" FROM "purchase_orders" WHERE "supplier_id" = $1`,
          [raceSupplier],
        );
        expect(count.rows[0]!.total).toBe("1");
        await clientB.query("ROLLBACK");
      } finally {
        await clientB.query("ROLLBACK").catch(() => {});
        if (holderId) await clientA.query(`DELETE FROM "purchase_orders" WHERE "id" = $1`, [holderId]).catch(() => {});
        if (raceSupplier) await clientA.query(`DELETE FROM "suppliers" WHERE "id" = $1`, [raceSupplier]).catch(() => {});
        await clientA.end();
        await clientB.end();
      }
    });
  });
});
