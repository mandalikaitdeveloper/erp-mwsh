import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips the shared DB and Redis resets for migration tests):
//   bun test src/test/migration/po-number-format.migration.test.ts
// Runs against the real migrated tables of the test database (L021), inside one transaction that is rolled
// back, so no row is left behind. A SAVEPOINT isolates each case that expects a database error. The race
// cases use their own connections, commit their fixtures, and delete them in `finally`.
// Covers plan T4: AC36, AC54 (SQL side), AB4, AB11, the CHECKs, the backfill, and the lock order of
// docs/plans/2026-12-02-po-number-format.md (data.md → Changes, Locks, Migration).
const MIGRATION = "20261202041237_po_number_format";
const migrationSql = readFileSync(
  new URL(`../../../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url),
  "utf8",
);

const EQUIVALENT_LOCK_NAMESPACE = 7302002;
const SERIES_LOCK_NAMESPACE = 7302003;

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `pnf-${process.pid}-${Date.now()}`;
let fixtureCount = 0;
let supplierCount = 0;
let supplierId = 0;

type RegistryRow = {
  po_number: string;
  po_id: string;
  current_po_id: string | null;
  retired_at: Date | null;
  series_key: string | null;
  series_value: number | null;
};

type Outcome = { ok: true } | { ok: false; code: string | undefined };

/** The statement of one marked section of the migration SQL (`-- [name]` to the next `-- [`). */
const section = (name: string): string => {
  const start = migrationSql.indexOf(`-- [${name}]`);
  if (start < 0) throw new Error(`Migration section [${name}] is missing`);
  const next = migrationSql.indexOf("\n-- [", start + 1);
  return migrationSql.slice(start, next < 0 ? undefined : next);
};

const insertSupplierOn = async (db: Client): Promise<number> => {
  supplierCount += 1;
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`F${supplierCount}${process.pid % 1000}${Date.now() % 100000}`.slice(0, 15), `${tag}-supplier-${supplierCount}`],
  );
  return rows[0]!.id;
};

/** Inserts a PO on a given connection; the registry trigger registers its number. Returns its id. */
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

/**
 * A direct SQL insert of a retired registry row, the way a writer outside the services would add one.
 * `series` sends the two derived columns too, so a test can show that the guard ignores them.
 */
const insertRegistryRowOn = (db: Client, poId: string, poNumber: string, series?: { key: string; value: number }) =>
  series === undefined
    ? db.query(
        `INSERT INTO "purchase_order_numbers" ("po_number", "po_id", "current_po_id", "assigned_at", "assigned_by", "retired_at")
         VALUES ($1, $2, NULL, CURRENT_TIMESTAMP, 'test', CURRENT_TIMESTAMP)`,
        [poNumber, poId],
      )
    : db.query(
        `INSERT INTO "purchase_order_numbers"
           ("po_number", "po_id", "current_po_id", "assigned_at", "assigned_by", "retired_at", "series_key", "series_value")
         VALUES ($1, $2, NULL, CURRENT_TIMESTAMP, 'test', CURRENT_TIMESTAMP, $3, $4)`,
        [poNumber, poId, series.key, series.value],
      );

const registryOf = async (poId: string): Promise<RegistryRow[]> => {
  const { rows } = await client.query<RegistryRow>(
    `SELECT "po_number", "po_id", "current_po_id", "retired_at", "series_key", "series_value"
     FROM "purchase_order_numbers" WHERE "po_id" = $1 ORDER BY "assigned_at", "po_number"`,
    [poId],
  );
  return rows;
};

const seriesOf = async (poNumber: string): Promise<{ series_key: string | null; series_value: number | null }> => {
  const { rows } = await client.query<{ series_key: string | null; series_value: number | null }>(
    `SELECT "series_key", "series_value" FROM "purchase_order_numbers" WHERE "po_number" = $1`,
    [poNumber],
  );
  return rows[0]!;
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

const backendPid = async (db: Client): Promise<number> =>
  (await db.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;

/** True when the backend `pid` waits on a lock. Scoped to the blocked session (L153). */
const isBlocked = async (pid: number): Promise<boolean> => {
  const { rows } = await client.query<{ blocked: boolean }>(
    `SELECT COALESCE(wait_event_type = 'Lock', false) AS "blocked"
     FROM pg_stat_activity WHERE datname = current_database() AND pid = $1`,
    [pid],
  );
  return rows[0]?.blocked ?? false;
};

/** The namespaces of the two-key advisory locks that the backend `pid` holds. */
const advisoryNamespacesOf = async (pid: number): Promise<number[]> => {
  const { rows } = await client.query<{ namespace: string }>(
    `SELECT "classid"::text AS "namespace" FROM pg_locks
     WHERE "pid" = $1 AND "locktype" = 'advisory' AND "objsubid" = 2 AND "granted"
     ORDER BY "classid"`,
    [pid],
  );
  return rows.map((row) => Number(row.namespace));
};

const waitUntil = async (done: () => Promise<boolean>): Promise<void> => {
  for (let attempt = 0; attempt < 250; attempt += 1) {
    if (await done()) return;
    await Bun.sleep(20);
  }
  throw new Error("race setup timed out");
};

/** Starts a statement with `.then()` so it runs now (L042), and reports when it settles. */
const startOutcome = (run: () => Promise<unknown>): { outcome: Promise<Outcome>; settled: () => boolean } => {
  let done = false;
  const outcome = run()
    .then((): Outcome => ({ ok: true }))
    .catch((error: { code?: string }): Outcome => ({ ok: false, code: error.code }))
    .finally(() => {
      done = true;
    });
  return { outcome, settled: () => done };
};

/**
 * Two own connections and a committed supplier. `finally` rolls both back, then deletes every PO of
 * that supplier (the cascade removes their registry rows) and the supplier.
 */
const withRaceClients = async (run: (a: Client, b: Client, supplier: number) => Promise<void>): Promise<void> => {
  const a = new Client({ connectionString: env.DATABASE_URL });
  const b = new Client({ connectionString: env.DATABASE_URL });
  await a.connect();
  await b.connect();
  let supplier = 0;
  try {
    supplier = await insertSupplierOn(a);
    await run(a, b, supplier);
  } finally {
    await a.query("ROLLBACK").catch(() => {});
    await b.query("ROLLBACK").catch(() => {});
    if (supplier) {
      await a.query(`DELETE FROM "purchase_orders" WHERE "supplier_id" = $1`, [supplier]).catch(() => {});
      await a.query(`DELETE FROM "suppliers" WHERE "id" = $1`, [supplier]).catch(() => {});
    }
    await a.end();
    await b.end();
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
  supplierId = await insertSupplierOn(client);
});

afterEach(async () => {
  await client.query("ROLLBACK");
});

describe(MIGRATION, () => {
  describe("migration file", () => {
    it("drops no object and writes no po_number (AC36, N2)", () => {
      const statements = migrationSql.replace(/--.*$/gm, "");

      expect(statements).not.toMatch(/\bDROP\s+(INDEX|TABLE|CONSTRAINT|TRIGGER|FUNCTION|COLUMN)\b/i);
      expect(statements).not.toMatch(/\bSET\s+"po_number"/i);
    });
  });

  describe("table purchase_order_number_sequences (BR3–BR6, D13)", () => {
    const insertSequence = (prefix: string, periodKey: string, lastValue: number) =>
      client.query(
        `INSERT INTO "purchase_order_number_sequences" ("prefix", "period_key", "last_value", "updated_at")
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)`,
        [prefix, periodKey, lastValue],
      );

    it("has the three named CHECKs", async () => {
      const { rows } = await client.query<{ conname: string }>(
        `SELECT "conname" FROM pg_constraint
         WHERE "conrelid" = '"purchase_order_number_sequences"'::regclass AND "contype" = 'c' ORDER BY "conname"`,
      );

      expect(rows.map((row) => row.conname)).toEqual([
        "purchase_order_number_sequences_last_value_check",
        "purchase_order_number_sequences_period_key_check",
        "purchase_order_number_sequences_prefix_check",
      ]);
    });

    it("accepts last_value 0 and 999 for a daily and a yearly series", async () => {
      await insertSequence("QZL", "20261203", 0);
      await insertSequence("QZF", "2026", 999);

      const { rows } = await client.query<{ prefix: string; period_key: string; last_value: number }>(
        `SELECT "prefix", "period_key", "last_value" FROM "purchase_order_number_sequences"
         WHERE "prefix" IN ('QZL', 'QZF') ORDER BY "prefix"`,
      );
      expect(rows).toEqual([
        { prefix: "QZF", period_key: "2026", last_value: 999 },
        { prefix: "QZL", period_key: "20261203", last_value: 0 },
      ]);
    });

    it("refuses last_value -1 and 1000 (23514)", async () => {
      expect(await sqlState(() => insertSequence("QZL", "20261203", -1))).toBe("23514");
      expect(await sqlState(() => insertSequence("QZL", "20261203", 1000))).toBe("23514");
    });

    it("refuses a prefix that is not 3 uppercase letters (23514)", async () => {
      for (const prefix of ["Qzl", "Q1L", "QZ"]) {
        expect(await sqlState(() => insertSequence(prefix, "20261203", 0))).toBe("23514");
      }
    });

    it("refuses a period_key that is not 4 or 8 digits (23514)", async () => {
      for (const periodKey of ["202612", "2026120", "ABCD", "026"]) {
        expect(await sqlState(() => insertSequence("QZL", periodKey, 0))).toBe("23514");
      }
    });

    it("refuses a second row of one series (primary key, 23505)", async () => {
      await insertSequence("QZL", "20261203", 0);

      expect(await sqlState(() => insertSequence("QZL", "20261203", 5))).toBe("23505");
    });
  });

  describe("functions purchase_po_number_series_key and purchase_po_number_series_value (AC54)", () => {
    const seriesOfText = async (value: string | null): Promise<{ key: string | null; value: number | null }> => {
      const { rows } = await client.query<{ key: string | null; value: number | null }>(
        `SELECT "purchase_po_number_series_key"($1::text) AS "key", "purchase_po_number_series_value"($1::text) AS "value"`,
        [value],
      );
      return rows[0]!;
    };

    const cases: Array<[string, string | null, number | null]> = [
      ["POL20261203001", "POL:20261203", 1],
      ["POL20260930005-A", "POL:20260930", 5],
      ["FOM22092026-026", "FOM:2026", 26],
      ["PRO20260827001", "PRO:20260827", 1],
      ["POL20261203000", null, null],
      ["FOM31022026-026", null, null],
      ["PRO2026051801", null, null],
      ["PO-202611-000124", null, null],
      ["ALK120260506", null, null],
      // Edge cases of the grammar, shared with po-number-series.test.ts.
      ["POI20280229999", "POI:20280229", 999],
      ["POI20260229001", null, null],
      ["FOM29022028-001", "FOM:2028", 1],
      ["FOM22092026-000", null, null],
      ["pol20261203001", null, null],
      ["POL20261203001-a", null, null],
      ["POL20261203001-AB", null, null],
      ["POL20261303001", null, null],
      ["FOM00092026-026", null, null],
      ["POL00001203001", null, null],
      ["FOM22092026026", null, null],
    ];

    for (const [text, key, value] of cases) {
      it(`reads ${text} as ${key === null ? "no series" : `${key} ${value}`}`, async () => {
        expect(await seriesOfText(text)).toEqual({ key, value });
      });
    }

    it("keeps NULL as NULL", async () => {
      expect(await seriesOfText(null)).toEqual({ key: null, value: null });
    });
  });

  describe("trigger purchase_order_numbers_series_guard (BR5, BR14, AB11)", () => {
    it("sets the series on insert and ignores the values that a writer sends", async () => {
      const id = await insertPo(null);

      await insertRegistryRowOn(client, id, "QZL20261203007", { key: "ZZZ:2000", value: 9 });

      expect(await seriesOf("QZL20261203007")).toEqual({ series_key: "QZL:20261203", series_value: 7 });
    });

    it("registers no series for an old-format number", async () => {
      const id = await insertPo("PO-202611-000124");

      expect(await registryOf(id)).toMatchObject([{ po_number: "PO-202611-000124", series_key: null, series_value: null }]);
    });

    it("keeps the columns computed when an update sets them to null", async () => {
      await insertPo("POL20260930005");

      await client.query(
        `UPDATE "purchase_order_numbers" SET "series_key" = NULL, "series_value" = NULL WHERE "po_number" = 'POL20260930005'`,
      );

      expect(await seriesOf("POL20260930005")).toEqual({ series_key: "POL:20260930", series_value: 5 });
    });

    it("refuses an update of po_number or po_id (23514)", async () => {
      const id = await insertPo("POL20260930005");
      const other = await insertPo(null);

      const numberChange = await sqlState(() =>
        client.query(`UPDATE "purchase_order_numbers" SET "po_number" = 'POL20260930006' WHERE "po_id" = $1`, [id]),
      );
      const ownerChange = await sqlState(() =>
        client.query(`UPDATE "purchase_order_numbers" SET "po_id" = $1 WHERE "po_id" = $2`, [other, id]),
      );

      expect(numberChange).toBe("23514");
      expect(ownerChange).toBe("23514");
    });

    it("refuses a suffix number of a value that another PO holds (23505)", async () => {
      await insertPo("POL20260930005");

      expect(await sqlState(() => insertPo("POL20260930005-A"))).toBe("23505");
    });

    it("refuses a value that another PO holds as a retired number (BR14, 23505)", async () => {
      const first = await insertPo("QZF20092026-026");
      await setNumber(first, "QZF21092026-027");

      expect(await sqlState(() => insertPo("QZF22092026-026"))).toBe("23505");
    });

    it("lets one PO hold one value in two numbers (BR10)", async () => {
      const id = await insertPo("QZF20092026-026");

      await setNumber(id, "QZF22092026-026");

      const rows = await registryOf(id);
      expect(rows.map((row) => [row.po_number, row.series_key, row.series_value])).toEqual([
        ["QZF20092026-026", "QZF:2026", 26],
        ["QZF22092026-026", "QZF:2026", 26],
      ]);
    });

    it("refuses the conflict with the message that isNumberTakenError reads", async () => {
      await insertPo("POL20260930005");
      await client.query("SAVEPOINT probe");

      const message = await insertPo("POL20260930005-B").then(
        () => "",
        (error: { message?: string }) => error.message ?? "",
      );
      await client.query("ROLLBACK TO SAVEPOINT probe");

      expect(message).toBe("Nomor PO sudah dipakai: POL20260930005-B");
    });
  });

  describe("CHECK purchase_order_numbers_series_pair_check (D13)", () => {
    it("refuses a series key without a series value while the guard is off (23514)", async () => {
      await insertPo("POL20260930005");

      const state = await sqlState(async () => {
        await client.query(`ALTER TABLE "purchase_order_numbers" DISABLE TRIGGER "purchase_order_numbers_series_guard"`);
        await client.query(`UPDATE "purchase_order_numbers" SET "series_value" = NULL WHERE "po_number" = 'POL20260930005'`);
      });

      expect(state).toBe("23514");
    });
  });

  describe("trigger purchase_order_numbers_delete_guard (BR14, BR16, AB11)", () => {
    it("refuses a direct delete of a registry row while its PO exists (23514)", async () => {
      const id = await insertPo("POL20260930005");

      const state = await sqlState(() => client.query(`DELETE FROM "purchase_order_numbers" WHERE "po_id" = $1`, [id]));

      expect(state).toBe("23514");
      expect(await registryOf(id)).toHaveLength(1);
    });

    it("lets the delete of a PO remove its current and retired rows by cascade", async () => {
      const id = await insertPo("POL20260930005");
      await setNumber(id, "POL20261001001");
      expect(await registryOf(id)).toHaveLength(2);

      await client.query(`DELETE FROM "purchase_orders" WHERE "id" = $1`, [id]);

      expect(await registryOf(id)).toHaveLength(0);
    });
  });

  describe("backfill (AC36)", () => {
    it("fills the series of every registry row, keeps a legacy pair, and changes no po_number", async () => {
      // The pair of two POs shares one value; the backfill runs before the guard exists, so it
      // is never checked (data.md → Invariants). Turn the guard off to rebuild that state.
      await client.query(`ALTER TABLE "purchase_order_numbers" DISABLE TRIGGER "purchase_order_numbers_series_guard"`);
      const pairA = await insertPo("POL20260930005-A");
      const pairB = await insertPo("POL20260930005-B");
      const oldFormat = await insertPo("PO-202611-000124");
      const legacy = await insertPo("PRO20260827001");
      const renumbered = await insertPo("PO-202610-0013");
      await setNumber(renumbered, "QZL20261001001");
      const ids = [pairA, pairB, oldFormat, legacy, renumbered];
      const identity = async () => {
        const registry = await client.query<{ po_number: string; po_id: string; current_po_id: string | null; retired_at: Date | null }>(
          `SELECT "po_number", "po_id", "current_po_id", "retired_at" FROM "purchase_order_numbers"
           WHERE "po_id" = ANY($1::text[]) ORDER BY "po_number"`,
          [ids],
        );
        const orders = await client.query<{ id: string; po_number: string | null }>(
          `SELECT "id", "po_number" FROM "purchase_orders" WHERE "id" = ANY($1::text[]) ORDER BY "id"`,
          [ids],
        );
        return { registry: registry.rows, orders: orders.rows };
      };
      const before = await identity();
      expect((await registryOf(pairA))[0]).toMatchObject({ series_key: null, series_value: null });

      await client.query(section("backfill"));

      expect(await identity()).toEqual(before);
      const series = await client.query<{ po_number: string; series_key: string | null; series_value: number | null }>(
        `SELECT "po_number", "series_key", "series_value" FROM "purchase_order_numbers"
         WHERE "po_id" = ANY($1::text[]) ORDER BY "po_number"`,
        [ids],
      );
      expect(series.rows).toEqual([
        { po_number: "PO-202610-0013", series_key: null, series_value: null },
        { po_number: "PO-202611-000124", series_key: null, series_value: null },
        { po_number: "POL20260930005-A", series_key: "POL:20260930", series_value: 5 },
        { po_number: "POL20260930005-B", series_key: "POL:20260930", series_value: 5 },
        { po_number: "PRO20260827001", series_key: "PRO:20260827", series_value: 1 },
        { po_number: "QZL20261001001", series_key: "QZL:20261001", series_value: 1 },
      ]);
      const { rows } = await client.query<{ stale: string }>(
        `SELECT COUNT(*) AS "stale" FROM "purchase_order_numbers"
         WHERE "series_key" IS DISTINCT FROM "purchase_po_number_series_key"("po_number")
            OR "series_value" IS DISTINCT FROM "purchase_po_number_series_value"("po_number")`,
      );
      expect(rows[0]!.stale).toBe("0");
    });
  });

  describe("AB4 fragrance value on two dates", () => {
    // Two real transactions: the first holds the series lock of QZF:2026 value 30, the second starts
    // with `.then()` and waits on it (L036, L042). Exactly one commits; the other fails with 23505.
    it("commits one of two inserts of 030 on two dates of one year and refuses the other (23505)", async () => {
      await withRaceClients(async (a, b, supplier) => {
        await a.query("BEGIN");
        await insertPoOn(a, "QZF01032026-030", supplier);
        await b.query("BEGIN");
        const pid = await backendPid(b);
        const other = startOutcome(() => insertPoOn(b, "QZF15062026-030", supplier));

        await waitUntil(async () => other.settled() || isBlocked(pid));
        await a.query("COMMIT");

        expect(await other.outcome).toEqual({ ok: false, code: "23505" });
        await b.query("ROLLBACK");
        const held = await a.query<{ po_number: string }>(
          `SELECT r."po_number" FROM "purchase_order_numbers" r
           JOIN "purchase_orders" p ON p."id" = r."po_id"
           WHERE p."supplier_id" = $1 AND r."series_key" = 'QZF:2026' AND r."series_value" = 30`,
          [supplier],
        );
        expect(held.rows.map((row) => row.po_number)).toEqual(["QZF01032026-030"]);
      });
    });
  });

  describe("lock order: the owner PO row before each advisory lock (D14, L346)", () => {
    it("waits on a held PO row before it takes any advisory lock, then takes both namespaces", async () => {
      await withRaceClients(async (a, b, supplier) => {
        const poId = await insertPoOn(a, null, supplier);
        await a.query("BEGIN");
        await a.query(`SELECT 1 FROM "purchase_orders" WHERE "id" = $1 FOR UPDATE`, [poId]);
        await b.query("BEGIN");
        const pid = await backendPid(b);
        const insert = startOutcome(() => insertRegistryRowOn(b, poId, "QZL20261203001"));

        await waitUntil(async () => insert.settled() || isBlocked(pid));

        expect(insert.settled()).toBe(false);
        expect(await advisoryNamespacesOf(pid)).toEqual([]);
        await a.query("ROLLBACK");
        expect(await insert.outcome).toEqual({ ok: true });
        expect(await advisoryNamespacesOf(pid)).toEqual([EQUIVALENT_LOCK_NAMESPACE, SERIES_LOCK_NAMESPACE]);
      });
    });

    it("the series guard alone also waits on the PO row before its advisory lock", async () => {
      await withRaceClients(async (a, b, supplier) => {
        const poId = await insertPoOn(a, null, supplier);
        await a.query("BEGIN");
        await a.query(`SELECT 1 FROM "purchase_orders" WHERE "id" = $1 FOR UPDATE`, [poId]);
        await b.query("BEGIN");
        await b.query(`ALTER TABLE "purchase_order_numbers" DISABLE TRIGGER "purchase_order_numbers_equivalent_check"`);
        const pid = await backendPid(b);
        const insert = startOutcome(() => insertRegistryRowOn(b, poId, "QZL20261203002"));

        await waitUntil(async () => insert.settled() || isBlocked(pid));

        expect(insert.settled()).toBe(false);
        expect(await advisoryNamespacesOf(pid)).toEqual([]);
        await a.query("ROLLBACK");
        expect(await insert.outcome).toEqual({ ok: true });
        expect(await advisoryNamespacesOf(pid)).toEqual([SERIES_LOCK_NAMESPACE]);
      });
    });
  });
});
