import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/warehouse-main-mark.migration.test.ts
// Migration 20261215090000_warehouse_main_mark_qc_guard (supply data.md "Main mark", po-qc-items data.md
// "One QC Warehouse", BR9, BR13, BR35, AC24). Runs on the real migrated tables (L021). Every fixture
// lives inside one transaction that rolls back at the end; DDL is transactional in PostgreSQL.
const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const RAISE_EXCEPTION = "P0001";
const QC_KEY = "warehouses_one_qc_incoming_key";
const MAIN_KEY = "warehouses_one_main_per_kind_key";
const MAIN_CHECK = "warehouses_main_kind_check";
const MIGRATION_SQL = new URL("../../../prisma/migrations/20261215090000_warehouse_main_mark_qc_guard/migration.sql", import.meta.url);

const client = new Client({ connectionString: env.DATABASE_URL });

const RM = `ARRAY['RAW_MATERIAL']::"WarehouseType"[]`;
const FG = `ARRAY['FINISH_GOODS']::"WarehouseType"[]`;
const BOTH = `ARRAY['RAW_MATERIAL','FINISH_GOODS']::"WarehouseType"[]`;

type Failure = { code: string | null; constraint: string | null; message: string | null };

let savepoint = 0;
// Runs the statements, rolls back to the savepoint, and returns the failure of the first failing statement (null: all pass).
async function attempt(...statements: string[]): Promise<Failure | null> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    for (const statement of statements) await client.query(statement);
    return null;
  } catch (error) {
    const failure = error as { code?: string; constraint?: string; message?: string };
    return { code: failure.code ?? null, constraint: failure.constraint ?? null, message: failure.message ?? null };
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
  }
}

// Splits the migration file into statements. A `$$` block counts as one statement.
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inDollar = false;
  for (const line of sql.split("\n")) {
    if (line.trimStart().startsWith("--") && !inDollar) continue;
    current += `${line}\n`;
    if (line.includes("$$")) inDollar = !inDollar;
    if (!inDollar && line.trimEnd().endsWith(";")) {
      statements.push(current.trim());
      current = "";
    }
  }
  if (current.trim() !== "") statements.push(current.trim());
  return statements;
}

const insertWarehouse = (slug: string, type: string, extra: { role?: string; main?: string; deleted?: boolean } = {}): string => `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "main_kind", "deleted_at", "updated_at")
  VALUES ('${slug}', '${slug}', '${slug}', ${type}, '${extra.role ?? "STANDARD"}',
    ${extra.main ? `'${extra.main}'::"WarehouseType"` : "NULL"}, ${extra.deleted ? "now()" : "NULL"}, now())`;

let statements: string[] = [];

beforeAll(async () => {
  statements = splitStatements(await readFile(MIGRATION_SQL, "utf8"));
  await client.connect();
  await client.query("BEGIN");
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

describe("Migration 20261215090000_warehouse_main_mark_qc_guard: catalog", () => {
  test("main_kind is a nullable WarehouseType column and the three constraints exist", async () => {
    const column = (await client.query<{ is_nullable: string; udt_name: string; column_default: string | null }>(`
      SELECT is_nullable, udt_name, column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'warehouses' AND column_name = 'main_kind'`)).rows;
    expect(column).toEqual([{ is_nullable: "YES", udt_name: "WarehouseType", column_default: null }]);

    const indexes = (await client.query<{ indexname: string; indexdef: string }>(`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'warehouses' AND indexname IN ('${QC_KEY}', '${MAIN_KEY}') ORDER BY indexname`)).rows;
    expect(indexes.map((row) => row.indexname)).toEqual([MAIN_KEY, QC_KEY]);
    for (const row of indexes) expect(row.indexdef).toContain("CREATE UNIQUE INDEX");
    expect(indexes[0]?.indexdef).toContain("main_kind IS NOT NULL");
    expect(indexes[1]?.indexdef).toContain("stock_role = 'QC_INCOMING'");

    const check = (await client.query<{ conname: string }>(`
      SELECT conname FROM pg_constraint WHERE conrelid = 'public.warehouses'::regclass AND conname = '${MAIN_CHECK}'`)).rows;
    expect(check).toEqual([{ conname: MAIN_CHECK }]);
  });

  test("the migration file writes no row and drops nothing", () => {
    const text = statements.join("\n");
    expect(text).not.toMatch(/\bUPDATE\b\s+"?warehouses/i);
    expect(text).not.toMatch(/\bDELETE\b/i);
    expect(text).not.toMatch(/\bINSERT\b/i);
    expect(text).not.toMatch(/\bDROP\b/i);
  });
});

describe("Migration 20261215090000_warehouse_main_mark_qc_guard: data kept (AC24)", () => {
  test("every Warehouse column keeps its value and no row holds a mark after the DDL runs on old rows", async () => {
    await client.query("SAVEPOINT old_rows");
    // Back to the state before M1: no constraints, no index, no column.
    await client.query(`ALTER TABLE "warehouses" DROP CONSTRAINT "${MAIN_CHECK}"`);
    await client.query(`DROP INDEX "${MAIN_KEY}"`);
    await client.query(`DROP INDEX "${QC_KEY}"`);
    await client.query(`ALTER TABLE "warehouses" DROP COLUMN "main_kind"`);
    await client.query(`
      INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "address", "opname_tolerance_pct", "updated_by", "updated_at", "deleted_at") VALUES
        ('wmm-old-rm', 'wmm-old-rm', 'Old RM', ${RM}, 'STANDARD', 'Jl. Satu', 1.50, 'a@test.local', now(), NULL),
        ('wmm-old-fg', 'wmm-old-fg', 'Old FG', ${FG}, 'STANDARD', NULL, 0, NULL, now(), NULL),
        ('wmm-old-qc', 'wmm-old-qc', 'Old QC', ${RM}, 'QC_INCOMING', NULL, 0, NULL, now(), NULL),
        ('wmm-old-trash', 'wmm-old-trash', 'Old trash', ${BOTH}, 'STANDARD', NULL, 2.25, 'b@test.local', now(), now())`);
    const before = (await client.query(`SELECT * FROM "warehouses" ORDER BY "id"`)).rows;
    expect(before.length).toBeGreaterThanOrEqual(4);

    // Run the whole migration file: pre-check first, then the DDL.
    for (const statement of statements) await client.query(statement);

    const after = (await client.query(`SELECT * FROM "warehouses" ORDER BY "id"`)).rows;
    expect(after.length).toBe(before.length);
    for (const [index, row] of after.entries()) {
      const { main_kind: mark, ...rest } = row as Record<string, unknown>;
      expect(mark).toBeNull();
      expect(rest).toEqual(before[index] as Record<string, unknown>);
    }
    expect(after.filter((row) => (row as { main_kind: unknown }).main_kind !== null)).toEqual([]);
    await client.query("ROLLBACK TO SAVEPOINT old_rows");
    await client.query("RELEASE SAVEPOINT old_rows");
  });
});

describe("Migration 20261215090000_warehouse_main_mark_qc_guard: one QC Warehouse (BR35)", () => {
  test("a second QC_INCOMING row fails with warehouses_one_qc_incoming_key, live or trashed", async () => {
    await client.query(insertWarehouse("wmm-qc-1", RM, { role: "QC_INCOMING" }));
    const live = await attempt(insertWarehouse("wmm-qc-live", RM, { role: "QC_INCOMING" }));
    expect(live).toMatchObject({ code: UNIQUE_VIOLATION, constraint: QC_KEY });
    const trashed = await attempt(insertWarehouse("wmm-qc-trash", RM, { role: "QC_INCOMING", deleted: true }));
    expect(trashed).toMatchObject({ code: UNIQUE_VIOLATION, constraint: QC_KEY });
    // A role change to QC_INCOMING on another row hits the same key.
    const roleChange = await attempt(insertWarehouse("wmm-std", RM), `UPDATE "warehouses" SET "stock_role" = 'QC_INCOMING' WHERE "id" = 'wmm-std'`);
    expect(roleChange).toMatchObject({ code: UNIQUE_VIOLATION, constraint: QC_KEY });
    // The key allows many STANDARD rows.
    expect(await attempt(insertWarehouse("wmm-std-a", RM), insertWarehouse("wmm-std-b", RM))).toBeNull();
    await client.query(`DELETE FROM "warehouses" WHERE "id" = 'wmm-qc-1'`);
  });

  test("the pre-check stops on two QC_INCOMING rows and names the slugs, and passes with one", async () => {
    const precheck = statements.find((statement) => statement.startsWith("DO $$"));
    expect(precheck).toBeDefined();
    await client.query("SAVEPOINT precheck_run");
    await client.query(`DROP INDEX "${QC_KEY}"`);
    await client.query(insertWarehouse("wmm-pc-1", RM, { role: "QC_INCOMING" }));
    expect(await attempt(precheck as string)).toBeNull();
    await client.query(insertWarehouse("wmm-pc-2", RM, { role: "QC_INCOMING", deleted: true }));
    const stopped = await attempt(precheck as string);
    expect(stopped?.code).toBe(RAISE_EXCEPTION);
    expect(stopped?.message).toContain("wmm-pc-1");
    expect(stopped?.message).toContain("wmm-pc-2 (trashed)");
    // The pre-check changes no row.
    const count = (await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM "warehouses" WHERE "slug" LIKE 'wmm-pc-%'`)).rows[0]?.n;
    expect(count).toBe("2");
    await client.query("ROLLBACK TO SAVEPOINT precheck_run");
    await client.query("RELEASE SAVEPOINT precheck_run");
  });
});

describe("Migration 20261215090000_warehouse_main_mark_qc_guard: main mark (BR9, BR13)", () => {
  test("a valid mark is accepted: live, STANDARD, and the type holds the mark", async () => {
    expect(await attempt(insertWarehouse("wmm-ok-rm", RM, { main: "RAW_MATERIAL" }))).toBeNull();
    expect(await attempt(insertWarehouse("wmm-ok-fg", FG, { main: "FINISH_GOODS" }))).toBeNull();
    expect(await attempt(insertWarehouse("wmm-ok-both", BOTH, { main: "FINISH_GOODS" }))).toBeNull();
  });

  test("a mark on a trashed, non-STANDARD, or wrong-type row fails with 23514 warehouses_main_kind_check", async () => {
    expect(await attempt(insertWarehouse("wmm-bad-trash", RM, { main: "RAW_MATERIAL", deleted: true }))).toMatchObject({
      code: CHECK_VIOLATION, constraint: MAIN_CHECK,
    });
    expect(await attempt(insertWarehouse("wmm-bad-qc", RM, { role: "QC_INCOMING", main: "RAW_MATERIAL" }))).toMatchObject({
      code: CHECK_VIOLATION, constraint: MAIN_CHECK,
    });
    expect(await attempt(insertWarehouse("wmm-bad-transit", `ARRAY[]::"WarehouseType"[]`, { role: "IN_TRANSIT", main: "RAW_MATERIAL" }))).toMatchObject({
      code: CHECK_VIOLATION, constraint: MAIN_CHECK,
    });
    expect(await attempt(insertWarehouse("wmm-bad-type", RM, { main: "FINISH_GOODS" }))).toMatchObject({
      code: CHECK_VIOLATION, constraint: MAIN_CHECK,
    });
    expect(await attempt(insertWarehouse("wmm-bad-empty", `ARRAY[]::"WarehouseType"[]`, { main: "RAW_MATERIAL" }))).toMatchObject({
      code: CHECK_VIOLATION, constraint: MAIN_CHECK,
    });
  });

  test("a holder cannot be trashed, change its role, or lose the type of its mark", async () => {
    await client.query(insertWarehouse("wmm-holder", BOTH, { main: "RAW_MATERIAL" }));
    expect(await attempt(`UPDATE "warehouses" SET "deleted_at" = now() WHERE "id" = 'wmm-holder'`)).toMatchObject({ code: CHECK_VIOLATION, constraint: MAIN_CHECK });
    expect(await attempt(`UPDATE "warehouses" SET "stock_role" = 'QC_INCOMING' WHERE "id" = 'wmm-holder'`)).toMatchObject({ code: CHECK_VIOLATION, constraint: MAIN_CHECK });
    expect(await attempt(`UPDATE "warehouses" SET "type" = ${FG} WHERE "id" = 'wmm-holder'`)).toMatchObject({ code: CHECK_VIOLATION, constraint: MAIN_CHECK });
    // After the mark is cleared, the same updates pass.
    expect(await attempt(`UPDATE "warehouses" SET "main_kind" = NULL WHERE "id" = 'wmm-holder'`, `UPDATE "warehouses" SET "deleted_at" = now() WHERE "id" = 'wmm-holder'`)).toBeNull();
    await client.query(`DELETE FROM "warehouses" WHERE "id" = 'wmm-holder'`);
  });

  test("a second holder of one mark fails with warehouses_one_main_per_kind_key; the other mark and a move pass", async () => {
    await client.query(insertWarehouse("wmm-h1", BOTH, { main: "RAW_MATERIAL" }));
    expect(await attempt(insertWarehouse("wmm-h2", RM, { main: "RAW_MATERIAL" }))).toMatchObject({ code: UNIQUE_VIOLATION, constraint: MAIN_KEY });
    expect(await attempt(insertWarehouse("wmm-h3", RM), `UPDATE "warehouses" SET "main_kind" = 'RAW_MATERIAL' WHERE "id" = 'wmm-h3'`)).toMatchObject({
      code: UNIQUE_VIOLATION, constraint: MAIN_KEY,
    });
    // The other mark is free, and one Warehouse cannot hold two marks (one column).
    expect(await attempt(insertWarehouse("wmm-h4", FG, { main: "FINISH_GOODS" }))).toBeNull();
    // A move: clear the old holder, then set the new one.
    expect(await attempt(
      insertWarehouse("wmm-h5", RM),
      `UPDATE "warehouses" SET "main_kind" = NULL WHERE "id" = 'wmm-h1'`,
      `UPDATE "warehouses" SET "main_kind" = 'RAW_MATERIAL' WHERE "id" = 'wmm-h5'`,
    )).toBeNull();
    await client.query(`DELETE FROM "warehouses" WHERE "id" = 'wmm-h1'`);
  });
});
