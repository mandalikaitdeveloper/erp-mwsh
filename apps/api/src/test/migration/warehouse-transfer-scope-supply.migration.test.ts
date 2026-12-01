import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables (L021). Every case seeds in one transaction and rolls it back (L154).
// Covers 20261122150100_stock_transfers (reserved-slug rename block, transfer data.md A20) and
// 20261122150500_warehouse_supplies_resolution_fk (supply data.md, transfer data.md AB17, N9).
const TRANSFERS_MIGRATION = new URL("../../../prisma/migrations/20261122150100_stock_transfers/migration.sql", import.meta.url);
const BLOCK_START = "-- BEGIN reserved-slug rename";
const BLOCK_END = "-- END reserved-slug rename";

const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function inRolledBackTransaction(run: () => Promise<void>): Promise<void> {
  await client.query("BEGIN");
  try {
    await run();
  } finally {
    await client.query("ROLLBACK");
  }
}

// A failed statement aborts the transaction; a savepoint keeps the later statements usable.
async function refusedWith(sql: string, params: unknown[]): Promise<{ code?: string; constraint?: string }> {
  await client.query("SAVEPOINT refused");
  let result: { code?: string; constraint?: string } = {};
  try {
    await client.query(sql, params);
  } catch (error) {
    result = error as { code?: string; constraint?: string };
  }
  await client.query("ROLLBACK TO SAVEPOINT refused");
  return { code: result.code, constraint: result.constraint };
}

const md5Suffix = async (id: string): Promise<string> => {
  const { rows } = await client.query<{ suffix: string }>(`SELECT left(md5($1::text), 8) AS suffix`, [id]);
  return rows[0]!.suffix;
};

async function seedWarehouse(slug: string, role: "STANDARD" | "IN_TRANSIT" = "STANDARD"): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at")
     VALUES ($1, $2, $3, $4::"WarehouseType"[], $5::"WarehouseStockRole", NOW())`,
    [id, slug, `Gudang ${slug}`, role === "IN_TRANSIT" ? "{}" : "{FINISH_GOODS}", role],
  );
  return id;
}

async function seedRole(permissions: string[]): Promise<string> {
  const division = randomUUID();
  const position = randomUUID();
  const role = randomUUID();
  await client.query(`INSERT INTO "divisions" ("id", "name", "slug", "updated_at") VALUES ($1, $2, $2, NOW())`, [division, `d-${division}`]);
  await client.query(`INSERT INTO "positions" ("id", "name", "slug", "updated_at") VALUES ($1, $2, $2, NOW())`, [position, `p-${position}`]);
  await client.query(
    `INSERT INTO "roles" ("id", "slug", "division_id", "position_id", "permissions", "updated_at") VALUES ($1, $2, $3, $4, $5, NOW())`,
    [role, `r-${role}`, division, position, permissions],
  );
  return role;
}

const permissionsOf = async (roleId: string): Promise<string[]> => {
  const { rows } = await client.query<{ permissions: string[] }>(`SELECT "permissions" FROM "roles" WHERE "id" = $1`, [roleId]);
  return rows[0]!.permissions;
};

const slugOf = async (id: string): Promise<string> => {
  const { rows } = await client.query<{ slug: string }>(`SELECT "slug" FROM "warehouses" WHERE "id" = $1`, [id]);
  return rows[0]!.slug;
};

// The block is plain SQL between two marker comments; it needs no migration runner.
function renameBlock(): string {
  const sql = readFileSync(TRANSFERS_MIGRATION, "utf8");
  const start = sql.indexOf(BLOCK_START);
  const end = sql.indexOf(BLOCK_END);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end);
}

describe("20261122150100_stock_transfers: reserved-slug rename block (A20)", () => {
  test("a Warehouse `transfer` with `transfer-1` present keeps two unique slugs; the new slug is transfer- plus 8 lowercase hex", async () => {
    await inRolledBackTransaction(async () => {
      const old = await seedWarehouse("transfer");
      const other = await seedWarehouse("transfer-1");
      await client.query(renameBlock());

      const slug = await slugOf(old);
      expect(slug).toMatch(/^transfer-[0-9a-f]{8}$/);
      expect(slug).toBe(`transfer-${await md5Suffix(old)}`);
      expect(await slugOf(other)).toBe("transfer-1");
      const unique = await client.query<{ total: string; distinct: string }>(
        `SELECT count(*) AS total, count(DISTINCT "slug") AS distinct FROM "warehouses"`,
      );
      expect(unique.rows[0]!.total).toBe(unique.rows[0]!.distinct);
    });
  });

  test("the system row `dalam-perjalanan` stays unchanged, also when the block runs again", async () => {
    await inRolledBackTransaction(async () => {
      const system = await client.query<{ id: string }>(`SELECT "id" FROM "warehouses" WHERE "stock_role" = 'IN_TRANSIT'`);
      expect(system.rows).toHaveLength(1);
      await client.query(renameBlock());
      await client.query(renameBlock());
      expect(await slugOf(system.rows[0]!.id)).toBe("dalam-perjalanan");
    });
  });

  test("a Role that holds both reserved keys gets both rewritten, in the same order, with no duplicate", async () => {
    await inRolledBackTransaction(async () => {
      // The system row owns `dalam-perjalanan` here; move it aside so a legacy row can hold the slug, as before the migration.
      await client.query(`UPDATE "warehouses" SET "slug" = 'sistem-sementara' WHERE "stock_role" = 'IN_TRANSIT'`);
      const transfer = await seedWarehouse("transfer");
      const transit = await seedWarehouse("dalam-perjalanan");
      const bystander = await seedWarehouse("gudang-lain");
      const roleId = await seedRole([
        "warehouse:transfer:read",
        "warehouse:read:dalam-perjalanan",
        "warehouse:read:gudang-lain",
        "warehouse:read:transfer",
        "warehouse:read:transfer",
      ]);
      const untouched = await seedRole(["warehouse:read:gudang-lain", "warehouse:transfer:read"]);
      await client.query(renameBlock());

      const newTransfer = `warehouse:read:transfer-${await md5Suffix(transfer)}`;
      const newTransit = `warehouse:read:dalam-perjalanan-${await md5Suffix(transit)}`;
      expect(await permissionsOf(roleId)).toEqual(["warehouse:transfer:read", newTransit, "warehouse:read:gudang-lain", newTransfer]);
      expect(await permissionsOf(untouched)).toEqual(["warehouse:read:gudang-lain", "warehouse:transfer:read"]);
      expect(await slugOf(bystander)).toBe("gudang-lain");
    });
  });
});

describe("20261122150500_warehouse_supplies_resolution_fk: warehouse_supplies (supply data.md)", () => {
  const receivingFk = "warehouse_supplies_warehouse_id_fkey";
  const supplierFk = "warehouse_supplies_supplier_warehouse_id_fkey";

  test("has the composite primary key, the CHECK, and the supplier index", async () => {
    const pk = await client.query<{ columns: string[] }>(
      `SELECT array_agg(a.attname::text ORDER BY k.ord) AS columns
       FROM pg_constraint c
       CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
       WHERE c.conrelid = 'warehouse_supplies'::regclass AND c.contype = 'p'`,
    );
    expect(pk.rows[0]?.columns).toEqual(["warehouse_id", "supplier_warehouse_id"]);

    const check = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'warehouse_supplies'::regclass AND contype = 'c'`,
    );
    expect(check.rows.map((row) => row.conname)).toEqual(["warehouse_supplies_not_self_check"]);

    const index = await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'warehouse_supplies' AND indexname = 'warehouse_supplies_supplier_warehouse_id_idx'`,
    );
    expect(index.rows[0]?.indexdef).toContain("(supplier_warehouse_id)");
  });

  test("both foreign keys go to warehouses with ON DELETE RESTRICT", async () => {
    const { rows } = await client.query<{ conname: string; confdeltype: string; target: string }>(
      `SELECT c.conname, c.confdeltype, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
       WHERE c.conrelid = 'public.warehouse_supplies'::regclass AND c.contype = 'f' ORDER BY c.conname`,
    );
    expect(rows).toEqual([
      { conname: supplierFk, confdeltype: "r", target: "warehouses" },
      { conname: receivingFk, confdeltype: "r", target: "warehouses" },
    ]);
  });

  test("stores a pair once, refuses a self pair, and refuses a Warehouse delete while a row names it", async () => {
    await inRolledBackTransaction(async () => {
      const a = await seedWarehouse("gudang-a");
      const b = await seedWarehouse("gudang-b");
      await client.query(`INSERT INTO "warehouse_supplies" ("warehouse_id", "supplier_warehouse_id") VALUES ($1, $2)`, [b, a]);

      const duplicate = await refusedWith(`INSERT INTO "warehouse_supplies" ("warehouse_id", "supplier_warehouse_id") VALUES ($1, $2)`, [b, a]);
      expect(duplicate.code).toBe("23505");
      const self = await refusedWith(`INSERT INTO "warehouse_supplies" ("warehouse_id", "supplier_warehouse_id") VALUES ($1, $1)`, [a]);
      expect(self).toEqual({ code: "23514", constraint: "warehouse_supplies_not_self_check" });

      const deleteWarehouse = `DELETE FROM "warehouses" WHERE "id" = $1`;
      const restrictCode = expect.stringMatching(/^(23001|23503)$/);
      expect(await refusedWith(deleteWarehouse, [a])).toEqual({ code: restrictCode, constraint: supplierFk });
      expect(await refusedWith(deleteWarehouse, [b])).toEqual({ code: restrictCode, constraint: receivingFk });

      // The other direction is a different row: A may also be supplied from B.
      await client.query(`INSERT INTO "warehouse_supplies" ("warehouse_id", "supplier_warehouse_id") VALUES ($1, $2)`, [a, b]);

      for (const id of [a, b]) {
        const restricted = await refusedWith(deleteWarehouse, [id]);
        expect(restricted.code).toEqual(restrictCode);
        expect([receivingFk, supplierFk]).toContain(restricted.constraint ?? "");
      }
    });
  });
});

describe("20261122150500_warehouse_supplies_resolution_fk: composite key of a return or loss (AB17)", () => {
  async function seedTransferLine(source: string, destination: string, number: string): Promise<{ transfer: string; line: string }> {
    const transfer = randomUUID();
    const line = randomUUID();
    const rm = randomUUID();
    await client.query(
      `INSERT INTO "stock_transfers" ("id", "slug", "document_number", "entity_type", "source_warehouse_id", "destination_warehouse_id", "created_by_id", "created_by", "updated_at")
       VALUES ($1, $2::varchar, $2::varchar, 'RM', $3, $4, 'u-1', 'Pembuat', NOW())`,
      [transfer, number, source, destination],
    );
    await client.query(`INSERT INTO "raw_materials" ("id", "slug", "name") VALUES ($1, $2, 'Bahan uji')`, [rm, `bahan-${rm}`]);
    await client.query(
      `INSERT INTO "stock_transfer_items" ("id", "transfer_id", "rm_id", "stock_condition", "requested_qty", "updated_at")
       VALUES ($1, $2, $3, 'GOOD', 10, NOW())`,
      [line, transfer, rm],
    );
    return { transfer, line };
  }

  const insertResolution = `INSERT INTO "stock_transfer_resolutions" ("id", "transfer_id", "transfer_item_id", "kind", "qty", "reason", "recorded_by_id", "recorded_by", "updated_at")
     VALUES ($1, $2, $3, $4::"StockTransferResolutionKind", 1, 'uji', 'u-2', 'Penerima', NOW())`;

  test("StockTransferItem has a unique (id, transfer_id) and the resolution key is composite and RESTRICT", async () => {
    const unique = await client.query<{ columns: string[] }>(
      `SELECT array_agg(a.attname::text ORDER BY k.ord) AS columns
       FROM pg_index i
       CROSS JOIN LATERAL unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
       JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
       WHERE i.indrelid = 'stock_transfer_items'::regclass AND i.indisunique
       GROUP BY i.indexrelid`,
    );
    expect(unique.rows.map((row) => row.columns)).toContainEqual(["id", "transfer_id"]);

    const fk = await client.query<{ columns: string[]; targets: string[]; confdeltype: string }>(
      `SELECT (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS columns,
              (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS targets,
              c.confdeltype
       FROM pg_constraint c
       WHERE c.conrelid = 'stock_transfer_resolutions'::regclass AND c.contype = 'f' AND c.confrelid = 'stock_transfer_items'::regclass`,
    );
    expect(fk.rows).toEqual([{ columns: ["transfer_item_id", "transfer_id"], targets: ["id", "transfer_id"], confdeltype: "r" }]);
  });

  test("a return or loss on a line of its own transfer is accepted; on a line of another transfer it is refused", async () => {
    await inRolledBackTransaction(async () => {
      const source = await seedWarehouse("gudang-asal");
      const destination = await seedWarehouse("gudang-tujuan");
      const own = await seedTransferLine(source, destination, "tf-own");
      const other = await seedTransferLine(source, destination, "tf-other");

      await client.query(insertResolution, [randomUUID(), own.transfer, own.line, "RETURN"]);
      for (const kind of ["RETURN", "LOSS"]) {
        const refused = await refusedWith(insertResolution, [randomUUID(), own.transfer, other.line, kind]);
        expect(refused.code).toBe("23503");
        expect(refused.constraint).toBe("stock_transfer_resolutions_transfer_item_id_transfer_id_fkey");
      }
    });
  });

  test("no row of this database names a line of another transfer", async () => {
    const { rows } = await client.query<{ broken: string }>(
      `SELECT count(*) AS broken FROM "stock_transfer_resolutions" r
       JOIN "stock_transfer_items" i ON i."id" = r."transfer_item_id" WHERE i."transfer_id" <> r."transfer_id"`,
    );
    expect(rows[0]!.broken).toBe("0");
  });
});

describe("item option search indexes (be security F5, N9)", () => {
  test("the four trigram indexes exist", async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE indexname = ANY ($1::text[]) ORDER BY indexname`,
      [["finish_goods_code_trgm_idx", "finish_goods_name_trgm_idx", "raw_materials_barcode_trgm_idx", "raw_materials_name_trgm_idx"]],
    );
    expect(rows.map((row) => row.indexname)).toEqual([
      "finish_goods_code_trgm_idx",
      "finish_goods_name_trgm_idx",
      "raw_materials_barcode_trgm_idx",
      "raw_materials_name_trgm_idx",
    ]);
    for (const row of rows) expect(row.indexdef).toMatch(/USING gin .*gin_trgm_ops/);
  });
});
