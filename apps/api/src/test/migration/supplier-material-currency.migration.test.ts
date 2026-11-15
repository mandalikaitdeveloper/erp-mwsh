import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { fkTarget, insertItemParent } from "./item-parents.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/supplier-material-currency.migration.test.ts
// Runs against the real migrated tables of the test database (L021). Every test rolls back its
// transaction, so no row, column, or trigger change is left behind.
const MIGRATION = "20261111083831_supplier_material_currency";
const TRIGGER = "supplier_materials_fill_currency";
const migrationFile = new URL(`../../../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url);

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `smcur-${process.pid}-${Date.now()}`;
let fixtureCount = 0;

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

type Currency = "IDR" | "USD" | "CNY" | "EUR" | "JPY";
type Link = { id: number; currency: Currency | null; unit_price: string };

/** Runs `body` in a transaction and rolls back. */
async function inRollback<T>(body: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    return await body();
  } finally {
    await client.query("ROLLBACK");
  }
}

/** Inserts a supplier inside the open transaction; returns its id. */
async function insertSupplier(currency: Currency): Promise<number> {
  fixtureCount += 1;
  const slug = `${tag}-supplier-${fixtureCount}`;
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "currency", "updated_at")
     VALUES ($1, $2::VARCHAR, $2::TEXT, $3::"SupplierCurrency", CURRENT_TIMESTAMP) RETURNING "id"`,
    [`C${process.pid % 10000}${fixtureCount}`.slice(0, 15), slug, currency],
  );
  return supplier.rows[0]!.id;
}

/** Inserts an item with the RM role inside the open transaction (the FK targets items, IM26); returns its id. */
async function insertRm(): Promise<string> {
  fixtureCount += 1;
  const id = `${tag}-rm-${fixtureCount}`;
  await insertItemParent(client, id, { rm: true });
  return id;
}

/** Inserts a link the way the old API version does: no currency column in the statement. */
async function insertLinkWithoutCurrency(supplierId: number, rmId: string, unitPrice: string): Promise<number> {
  const link = await client.query<{ id: number }>(
    `INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "updated_at")
     VALUES ($1, $2, $3::NUMERIC, CURRENT_TIMESTAMP) RETURNING "id"`,
    [supplierId, rmId, unitPrice],
  );
  return link.rows[0]!.id;
}

async function readLink(id: number): Promise<Link> {
  const link = await client.query<Link>(
    `SELECT "id", "currency"::TEXT AS "currency", "unit_price"::TEXT AS "unit_price" FROM "supplier_materials" WHERE "id" = $1`,
    [id],
  );
  return link.rows[0]!;
}

/** Puts supplier_materials back to its shape before this migration, inside the open transaction. */
async function restorePreMigrationTable(): Promise<void> {
  await client.query(`DROP TRIGGER IF EXISTS "${TRIGGER}" ON "supplier_materials"`);
  await client.query(`DROP FUNCTION IF EXISTS "${TRIGGER}"()`);
  await client.query(`ALTER TABLE "supplier_materials" DROP COLUMN IF EXISTS "currency"`);
}

describe(`${MIGRATION}: BR2, the backfill takes the supplier currency and keeps the price (AC1, AC13)`, () => {
  it("gives both links of a USD supplier USD with equal prices, and an IDR supplier link IDR", async () => {
    const result = await inRollback(async () => {
      await restorePreMigrationTable();
      const usdSupplier = await insertSupplier("USD");
      const idrSupplier = await insertSupplier("IDR");
      const usdFirst = await insertLinkWithoutCurrency(usdSupplier, await insertRm(), "0.0035");
      const usdSecond = await insertLinkWithoutCurrency(usdSupplier, await insertRm(), "1250000.5000");
      const idrLink = await insertLinkWithoutCurrency(idrSupplier, await insertRm(), "185000.0000");

      await client.query(await Bun.file(migrationFile).text());

      return [await readLink(usdFirst), await readLink(usdSecond), await readLink(idrLink)];
    });

    expect(result.map(({ currency, unit_price }) => ({ currency, unit_price }))).toEqual([
      { currency: "USD", unit_price: "0.0035" },
      { currency: "USD", unit_price: "1250000.5000" },
      { currency: "IDR", unit_price: "185000.0000" },
    ]);
  });
});

describe(`${MIGRATION}: BR1, every link has a currency (AC13)`, () => {
  it("fills an insert without currency from the supplier, after the migration", async () => {
    const link = await inHistoricalRollback(async () => {
      const supplier = await insertSupplier("USD");
      return readLink(await insertLinkWithoutCurrency(supplier, await insertRm(), "12.3400"));
    });

    expect(link).toMatchObject({ currency: "USD", unit_price: "12.3400" });
  });

  it("fills an explicit NULL currency from the supplier", async () => {
    const link = await inHistoricalRollback(async () => {
      const supplier = await insertSupplier("EUR");
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "currency", "updated_at")
         VALUES ($1, $2, 5, NULL, CURRENT_TIMESTAMP) RETURNING "id"`,
        [supplier, await insertRm()],
      );
      return readLink(inserted.rows[0]!.id);
    });

    expect(link.currency).toBe("EUR");
  });

  it("keeps a currency the writer sent, also when it differs from the supplier currency", async () => {
    const link = await inHistoricalRollback(async () => {
      const supplier = await insertSupplier("IDR");
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "currency", "updated_at")
         VALUES ($1, $2, 7, 'USD', CURRENT_TIMESTAMP) RETURNING "id"`,
        [supplier, await insertRm()],
      );
      return readLink(inserted.rows[0]!.id);
    });

    expect(link.currency).toBe("USD");
  });

  it("refuses an update that sets currency to NULL (NOT NULL, the trigger covers only inserts)", async () => {
    const error = await inHistoricalRollback(async () => {
      const supplier = await insertSupplier("USD");
      const id = await insertLinkWithoutCurrency(supplier, await insertRm(), "1");
      try {
        await client.query(`UPDATE "supplier_materials" SET "currency" = NULL WHERE "id" = $1`, [id]);
        return null;
      } catch (caught) {
        return caught as Error & { code?: string; column?: string };
      }
    });

    expect(error?.code).toBe("23502");
    expect(error?.column).toBe("currency");
  });

  it("declares the column NOT NULL of type SupplierCurrency without a default, and one BEFORE INSERT trigger", async () => {
    await inHistoricalRollback(async () => {
      const column = await client.query(
        `SELECT is_nullable, udt_name, column_default FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'supplier_materials' AND column_name = 'currency'`,
      );
      const trigger = await client.query(
        `SELECT action_timing, event_manipulation, action_orientation FROM information_schema.triggers
         WHERE event_object_table = 'supplier_materials' AND trigger_name = $1`,
        [TRIGGER],
      );

      expect(column.rows).toEqual([{ is_nullable: "NO", udt_name: "SupplierCurrency", column_default: null }]);
      expect(trigger.rows).toEqual([{ action_timing: "BEFORE", event_manipulation: "INSERT", action_orientation: "ROW" }]);
    });
  });
});

describe(`${MIGRATION}: data safety and order (N1, L014)`, () => {
  it("runs add nullable → trigger → backfill → NOT NULL, and drops or deletes nothing", async () => {
    const sql = await Bun.file(migrationFile).text();
    const position = (pattern: RegExp): number => sql.search(pattern);

    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/^\s*(DELETE|INSERT|TRUNCATE)\b/im);
    expect(sql.match(/^\s*UPDATE\b/gim)).toHaveLength(1);
    expect(sql).toMatch(/ADD COLUMN\s+"currency"\s+"SupplierCurrency"\s*;/);
    expect(position(/ADD COLUMN/)).toBeGreaterThanOrEqual(0);
    expect(position(/ADD COLUMN/)).toBeLessThan(position(/CREATE FUNCTION/));
    expect(position(/CREATE FUNCTION/)).toBeLessThan(position(/CREATE TRIGGER/));
    expect(position(/CREATE TRIGGER/)).toBeLessThan(position(/^\s*UPDATE\b/m));
    expect(position(/^\s*UPDATE\b/m)).toBeLessThan(position(/SET NOT NULL/));
  });

  it("the applied checksum equals the sha256 of the migration file", async () => {
    const bytes = await Bun.file(migrationFile).bytes();
    const fileChecksum = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
    const applied = await client.query<{ checksum: string; finished: boolean }>(
      `SELECT checksum, finished_at IS NOT NULL AS finished FROM "_prisma_migrations"
       WHERE migration_name = $1 AND rolled_back_at IS NULL`,
      [MIGRATION],
    );

    expect(applied.rows).toEqual([{ checksum: fileChecksum, finished: true }]);
  });
});

/** Reconstructs the rollout state without changing the current database after rollback. */
async function inHistoricalRollback<T>(body: () => Promise<T>): Promise<T> {
  return inRollback(async () => {
    await restorePreMigrationTable();
    await client.query(await Bun.file(migrationFile).text());
    return body();
  });
}

describe("supplier material currency guard after rollout", () => {
  for (const explicitNull of [false, true]) {
    it("rejects an insert with " + (explicitNull ? "null" : "omitted") + " currency", async () => {
      await expect(inRollback(async () => {
        const supplier = await insertSupplier("USD");
        const rm = await insertRm();
        if (!explicitNull) return insertLinkWithoutCurrency(supplier, rm, "2");
        return client.query(
          'INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "currency", "updated_at") VALUES ($1, $2, 2, NULL, CURRENT_TIMESTAMP)',
          [supplier, rm],
        );
      })).rejects.toMatchObject({ code: "23502", column: "currency" });
    });
  }

  it("rejects an omitted-currency conflict upsert and preserves the stored price and currency", async () => {
    await inRollback(async () => {
      const supplier = await insertSupplier("IDR");
      const rm = await insertRm();
      const inserted = await client.query<{ id: number }>(
        'INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "currency", "updated_at") VALUES ($1, $2, 7, \'USD\', CURRENT_TIMESTAMP) RETURNING id',
        [supplier, rm],
      );
      await client.query("SAVEPOINT omitted_currency");
      await expect(client.query(
        'INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "updated_at") VALUES ($1, $2, 99, CURRENT_TIMESTAMP) ON CONFLICT (supplier_id, raw_material_id) DO UPDATE SET currency = EXCLUDED.currency, unit_price = EXCLUDED.unit_price',
        [supplier, rm],
      )).rejects.toMatchObject({ code: "23502", column: "currency" });
      await client.query("ROLLBACK TO SAVEPOINT omitted_currency");
      expect(await readLink(inserted.rows[0]!.id)).toMatchObject({ currency: "USD", unit_price: "7.0000" });
    });
  });

  it("accepts explicit insert and upsert currencies that differ from the supplier default", async () => {
    await inRollback(async () => {
      const supplier = await insertSupplier("IDR");
      const rm = await insertRm();
      const write = (currency: Currency, price: string) => client.query<{ id: number }>(
        'INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "currency", "updated_at") VALUES ($1, $2, $3::NUMERIC, $4::"SupplierCurrency", CURRENT_TIMESTAMP) ON CONFLICT (supplier_id, raw_material_id) DO UPDATE SET currency = EXCLUDED.currency, unit_price = EXCLUDED.unit_price RETURNING id',
        [supplier, rm, price, currency],
      );
      const first = await write("USD", "0.0035");
      expect(await readLink(first.rows[0]!.id)).toMatchObject({ currency: "USD", unit_price: "0.0035" });
      const second = await write("EUR", "0.0045");
      expect(second.rows[0]!.id).toBe(first.rows[0]!.id);
      expect(await readLink(first.rows[0]!.id)).toMatchObject({ currency: "EUR", unit_price: "0.0045" });
    });
  });

  it("keeps the column required without a default and removes the fill trigger and function", async () => {
    const column = await client.query(
      "SELECT is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'supplier_materials' AND column_name = 'currency'",
    );
    const trigger = await client.query("SELECT 1 FROM information_schema.triggers WHERE event_object_table = 'supplier_materials' AND trigger_name = $1", [TRIGGER]);
    const fn = await client.query("SELECT to_regprocedure('supplier_materials_fill_currency()') AS function");
    expect(column.rows).toEqual([{ is_nullable: "NO", column_default: null }]);
    expect(trigger.rows).toEqual([]);
    expect(fn.rows).toEqual([{ function: null }]);
  });

  it("links raw_material_id to items with Restrict (item master FK graph, IM26)", async () => {
    expect(await fkTarget(client, "supplier_materials_raw_material_id_fkey"))
      .toEqual({ target: "items", confdeltype: "r" });
  });
});

describe("supplier material guard migration transition", () => {
  it("preserves stored prices and currencies while removing the rollout fallback", async () => {
    await inHistoricalRollback(async () => {
      const supplier = await insertSupplier("USD");
      const id = await insertLinkWithoutCurrency(supplier, await insertRm(), "0.0035");
      const before = await readLink(id);
      const idrSupplier = await insertSupplier("IDR");
      const mixedLink = await client.query<{ id: number }>(
        `INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "currency", "updated_at")
         VALUES ($1, $2, 12.3456, 'USD', CURRENT_TIMESTAMP) RETURNING id`,
        [idrSupplier, await insertRm()],
      );
      const mixedBefore = await readLink(mixedLink.rows[0]!.id);
      const sql = await Bun.file(new URL(
        "../../../prisma/migrations/20261113090000_supplier_material_currency_guard/migration.sql", import.meta.url,
      )).text();
      // Keep the migration inside the test transaction so all DDL and fixtures roll back.
      await client.query(migrationWithinSavepoint(sql));
      expect(await readLink(id)).toEqual(before);
      expect(await readLink(mixedLink.rows[0]!.id)).toEqual(mixedBefore);
      await expect(insertLinkWithoutCurrency(supplier, await insertRm(), "99"))
        .rejects.toMatchObject({ code: "23502", column: "currency" });
    });
  });
});

function migrationWithinSavepoint(sql: string): string {
  // L154: refuse transaction SQL that could escape the rollback test.
  const rewritten = sql
    .replace(/^[ \t]*BEGIN;[ \t]*\r?$/m, "SAVEPOINT guard_migration;")
    .replace(/^[ \t]*COMMIT;[ \t]*\r?$/m, "RELEASE SAVEPOINT guard_migration;");
  if (/^\s*(BEGIN|COMMIT|START\s+TRANSACTION)\b/im.test(rewritten)
    || !/^SAVEPOINT guard_migration;$/m.test(rewritten)
    || !/^RELEASE SAVEPOINT guard_migration;$/m.test(rewritten)) {
    throw new Error("Migration transaction wrapper must be rewritten before execution.");
  }
  return rewritten;
}

describe("guard migration rollback wrapper", () => {
  it("rewrites CRLF and whitespace transaction boundaries before execution", () => {
    const rewritten = migrationWithinSavepoint("  BEGIN;  \r\nSELECT 1;\r\nCOMMIT;\r\n");
    expect(rewritten).toContain("SAVEPOINT guard_migration;");
    expect(rewritten).toContain("RELEASE SAVEPOINT guard_migration;");
    expect(rewritten).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;/im);
  });

  it("refuses an unsupported commit boundary before execution", () => {
    expect(() => migrationWithinSavepoint("BEGIN;\nSELECT 1;\nCOMMIT; -- changed wrapper\n"))
      .toThrow("Migration transaction wrapper must be rewritten before execution.");
  });
});

for (const boundary of ["BEGIN TRANSACTION;", "START TRANSACTION;"]) {
  it(`refuses the unsupported transaction start ${boundary} before execution`, () => {
    expect(() => migrationWithinSavepoint(`${boundary}\nSELECT 1;\nCOMMIT;\n`))
      .toThrow("Migration transaction wrapper must be rewritten before execution.");
  });
}
