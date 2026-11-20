import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Project, Node } from "ts-morph";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { GetPagination } from "../../lib/utils/pagination.js";
import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import { assertCurrentTestEnvironment, isMigrationTestDatabaseUrl } from "../test-environment.js";

// bun test src/test/migration/purchase-index-plans.test.ts
// Accept .env.test locally and the disposable database in CI; all fixture DDL
// and data stay inside one transaction in a uniquely named schema, then roll back.
// No application imports: migration preload skips BOTH public reset and Redis.
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Explicit disposable DATABASE_URL required");
const url = new URL(databaseUrl);
if (!isMigrationTestDatabaseUrl(url)) {
  throw new Error("Refusing migration test: require a local _test database or the CI purchase_hardening_test database");
}
await assertCurrentTestEnvironment(true);
if (!process.argv.some((arg) => arg.includes("src/test/migration/"))) {
  throw new Error("Explicit src/test/migration/ path required to bypass preload resets");
}

// One pool connection: fixture DDL, Prisma and EXPLAIN share the same rollback-only transaction.
const db = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
const schema = `purchase_index_plans_${process.pid}_${Date.now()}`;
// LIKE retains public enum types. Rewrite ONLY adapter-schema enum casts (capital
// names), never table qualifiers or query predicates. Explain the same sent SQL.
const publicEnums = (sql: string): string => sql.replaceAll(`"${schema}"."PurchaseOrderStatus"`, '"public"."PurchaseOrderStatus"')
  .replaceAll(`"${schema}"."SupplierSource"`, '"public"."SupplierSource"')
  .replaceAll(`"${schema}"."PurchaseOrderPaymentStatus"`, '"public"."PurchaseOrderPaymentStatus"');
const adapter = new PrismaPg(db, { schema });
const connect = adapter.connect.bind(adapter);
adapter.connect = async () => {
  const connection = await connect();
  const queryRaw = connection.queryRaw.bind(connection);
  connection.queryRaw = (query) => queryRaw({ ...query, sql: publicEnums(query.sql) });
  return connection;
};
const orm = new PrismaClient({ adapter, log: [{ emit: "event", level: "query" }] });
const captured: Prisma.QueryEvent[] = [];
orm.$on("query", (event) => captured.push(event));
const quote = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const ROWS = 20_000;
const MATCHES = 4;
const pattern = "%qzxneedle%";
const tables = ["suppliers", "raw_materials", "supplier_materials", "purchase_orders",
  "purchase_order_items", "purchase_receipts", "purchase_receipt_items",
  "purchase_order_charges", "purchase_order_payment_terms", "po_work_order_allocations",
  "purchase_approvals"]; // the list reads the latest approval decision (d510ebea)
const ginCases = [
  ["purchase_orders", "po_number", "purchase_orders_po_number_trgm_idx"],
  ["purchase_orders", "slug", "purchase_orders_slug_trgm_idx"],
  ["raw_materials", "name", "raw_materials_name_trgm_idx"],
  ["raw_materials", "barcode", "raw_materials_barcode_trgm_idx"],
] as const;
const indexNames = new Map<string, string>();

const PlanNode = z.object({
  "Node Type": z.string(), "Index Name": z.string().optional(),
  "Relation Name": z.string().optional(), "Actual Rows": z.number(),
  "Actual Loops": z.number(), "Actual Total Time": z.number(),
  "Rows Removed by Filter": z.number().optional(),
  "Shared Hit Blocks": z.number().optional(), "Shared Read Blocks": z.number().optional(),
  get Plans() { return z.array(PlanNode).optional(); },
});
type Plan = z.infer<typeof PlanNode>;
const Explain = z.array(z.object({ Plan: PlanNode, "Planning Time": z.number(), "Execution Time": z.number() }));
function nodes(plan: Plan): Plan[] { return [plan, ...(plan.Plans ?? []).flatMap(nodes)]; }

async function explain(label: string, sql: string, values: (string | number | boolean | null | number[])[] = []) {
  const result = await db.query<{ "QUERY PLAN": unknown }>(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, values,
  );
  const [plan] = Explain.parse(result.rows[0]?.["QUERY PLAN"]);
  if (!plan) throw new Error("Missing EXPLAIN result");
  console.log(JSON.stringify({ label, planning_ms: plan["Planning Time"], execution_ms: plan["Execution Time"],
    rows: plan.Plan["Actual Rows"], shared_hit: plan.Plan["Shared Hit Blocks"],
    shared_read: plan.Plan["Shared Read Blocks"], scans: nodes(plan.Plan)
      .filter((node) => node["Relation Name"] || node["Index Name"])
      .map((node) => ({ type: node["Node Type"], table: node["Relation Name"],
        index: node["Index Name"], public_index: [...indexNames].find(([, cloned]) => cloned === node["Index Name"])?.[0],
        rows: node["Actual Rows"], removed: node["Rows Removed by Filter"], loops: node["Actual Loops"],
        ms: node["Actual Total Time"] })) }));
  return plan.Plan;
}

function uses(plan: Plan, original: string): boolean {
  const cloned = indexNames.get(original);
  if (!cloned) throw new Error(`Missing copied index: ${original}`);
  return nodes(plan).some((node) => node["Index Name"] === cloned && node["Actual Loops"] > 0);
}

// Read the actual raw-SQL templates, not a shortened facsimile of their joins,
// receipt aggregation, missing quantities, category scope, sort or limit.
// ponytail: these templates have simple interpolations; fail closed on source
// changes, use an AST reader if nested interpolations are introduced.
async function serviceSql(file: string, start: string, end: string,
  bindings: Record<string, string>): Promise<string> {
  const source = await Bun.file(new URL(`../../modules/application/purchase/po/${file}`, import.meta.url)).text();
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`Service SQL anchors changed: ${file}`);
  return source.slice(from + start.length, to).replace(/\$\{([^}]+)\}/g, (_, key: string) => {
    const value = bindings[key];
    if (value === undefined) throw new Error(`Unrecognized SQL binding: ${key}`);
    return value;
  });
}

async function openLinesCte(_search: boolean, _filters: Record<string, string> = {}): Promise<string> {
  throw new Error("PO Open SQL was retired");
}

// Execute the actual list query-building/hydration statements with a real Prisma
// client. AST slicing avoids importing application DB/Redis; no SQL translation,
// module mocks or edits to production exports. Financial response mapping is outside this test.
async function actualPoList(query: QueryPurchaseOrderDTO, legacy = false,
  actor = { is_system: true, perms: [] as string[] }) {
  const source = await Bun.file(new URL("../../modules/application/purchase/po/po.service.ts", import.meta.url)).text();
  const file = new Project({ useInMemoryFileSystem: true }).createSourceFile("po.ts", source);
  const list = file.getVariableDeclarationOrThrow("list").getInitializerOrThrow();
  if (!Node.isArrowFunction(list)) throw new Error("list is no longer an arrow function");
  const body = list.getBody();
  if (!Node.isBlock(body)) throw new Error("list body changed");
  const statements = body.getStatements();
  const stop = statements.findIndex((statement) => Node.isVariableStatement(statement)
    // The first hydration statement after rows/total; renamed from `aggregates` in d510ebea.
    && statement.getDeclarations().some((declaration) => declaration.getName() === "coverageRows"));
  if (stop < 0) throw new Error("list hydration boundary changed");
  // The three helpers moved to internal/purchase-order.shared.ts in 18e150a7; po.service imports them.
  const shared = new Project({ useInMemoryFileSystem: true }).createSourceFile("shared.ts",
    await Bun.file(new URL("../../modules/application/purchase/internal/purchase-order.shared.ts", import.meta.url)).text());
  const helpers = ["PURCHASE_ORDER_PERMISSIONS", "purchaseOrderCategoriesForAction", "supplierCategoryFilter", "supplierCategoryWhere"]
    .map((name) => `const ${shared.getVariableDeclarationOrThrow(name).getText()};`)
    // The list status scope (T9) lives in po.service.ts beside the builder; inject the real declarations, not copies.
    .concat(["DRAFT_LIST_STATUSES", "OPEN_LIST_STATUSES", "listStatusFilter", "listStatusSql"]
      .map((name) => `const ${file.getVariableDeclarationOrThrow(name).getText()};`))
    // The list filter moved to a function declaration in d510ebea.
    .concat(file.getFunctionOrThrow("buildPurchaseOrderListWhere").getText()).join("\n");
  // Baseline oracle: original Prisma OR, with the SAME current filter/order
  // construction. Disable only the search optimization; retain real ORM count.
  const queryStatements = statements.slice(0, stop).map((statement) => legacy && Node.isIfStatement(statement)
    && statement.getExpression().getText() === "query.search" ? `if (query.search) where.OR = [
      { po_number: { contains: query.search, mode: 'insensitive' } },
      { slug: { contains: query.search, mode: 'insensitive' } },
      { items: { some: { rm_code_snapshot: { contains: query.search, mode: 'insensitive' } } } },
      { items: { some: { rm_name_snapshot: { contains: query.search, mode: 'insensitive' } } } },
      { supplier: { is: { name: { contains: query.search, mode: 'insensitive' } } } }
    ];` : statement.getText()).join("\n");
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(`${helpers}
    return async (query, actor) => { ${queryStatements}
      return { rows, total }; };`);
  const execute: (query: QueryPurchaseOrderDTO, actor: { is_system: boolean; perms: string[] }) => Promise<unknown>
    = new Function("Prisma", "prisma", "GetPagination", "PERMISSIONS", js)(Prisma, orm, GetPagination, PERMISSIONS);
  const result = z.object({ rows: z.array(z.object({ id: z.string() })).optional(),
    items: z.array(z.unknown()).optional(), total: z.number() }).parse(await execute(query, actor));
  return { rows: result.rows ?? [], total: result.total };
}

describe("Purchase hardening: measured normal-planner access", () => {
  beforeAll(async () => {
    await db.query("BEGIN");
    await db.query("SET LOCAL statement_timeout = '30s'");
    await db.query(`CREATE SCHEMA ${quote(schema)}`);
    // public supplies enum/operator definitions only; all fixture tables resolve locally.
    await db.query(`SET LOCAL search_path TO ${quote(schema)}, public`);
    const settings = await db.query<{ name: string; setting: string }>(
      "SELECT name, setting FROM pg_settings WHERE name IN ('enable_seqscan','enable_indexscan','enable_bitmapscan','random_page_cost','work_mem','server_version') ORDER BY name",
    );
    console.log("planner", settings.rows);
    for (const name of ["enable_seqscan", "enable_indexscan", "enable_bitmapscan"]) {
      expect(settings.rows.find((row) => row.name === name)?.setting).toBe("on");
    }
    for (const table of tables) {
      await db.query(`CREATE TABLE ${quote(schema)}.${quote(table)} (LIKE public.${quote(table)} INCLUDING ALL)`);
      // LIKE renames indexes. Match the whole definition suffix, not guessed names.
      const indexes = await db.query<{ original: string; cloned: string; definition: string }>(`
        SELECT p.indexname AS original, c.indexname AS cloned, p.indexdef AS definition
        FROM pg_indexes p JOIN pg_indexes c ON c.tablename = p.tablename
          AND substring(c.indexdef FROM ' USING .*') = substring(p.indexdef FROM ' USING .*')
          AND (c.indexdef LIKE 'CREATE UNIQUE%') = (p.indexdef LIKE 'CREATE UNIQUE%')
        WHERE p.schemaname = 'public' AND c.schemaname = $1 AND p.tablename = $2
      `, [schema, table]);
      const originals = await db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM pg_indexes WHERE schemaname='public' AND tablename=$1", [table],
      );
      expect(originals.rows[0]?.count).toBe(indexes.rows.length);
      for (const row of indexes.rows) indexNames.set(row.original, row.cloned);
    }
    expect((await db.query<{ count: number }>(`SELECT count(*)::int AS count FROM pg_constraint c
      JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname=$1 AND c.contype='f'`, [schema])).rows[0]?.count).toBe(0);
    for (const [, , index] of ginCases) expect(indexNames.has(index)).toBe(true);
    for (const removed of ["purchase_order_items_rm_id_idx", "purchase_order_items_po_id_idx",
      "purchase_order_charges_po_id_idx", "purchase_order_payment_terms_po_id_idx",
      "po_work_order_allocations_work_order_id_idx"]) expect(indexNames.has(removed)).toBe(false);

    // Explicit IDs avoid advancing sequences copied from public defaults.
    // Deterministic, varied strings; 4/20,000 matches, not repeated filler padding.
    await db.query(`
      INSERT INTO suppliers (id, code, name, slug, source, updated_at)
      SELECT i, 'SUP-'||i, 'Supplier '||i, 'supplier-'||i, 'LOCAL', timestamp '2026-01-01'
      FROM generate_series(1, 100) i;
      INSERT INTO raw_materials (id, slug, name, barcode)
      SELECT 'rm-'||i, 'rm-'||i, 'Material '||md5(i::text)||CASE WHEN i%5000=0 THEN ' qzxneedle' ELSE '' END,
        'RM-'||CASE WHEN i%5000=0 THEN 'qzxneedle-' ELSE '' END||i FROM generate_series(1, ${ROWS}) i;
      INSERT INTO purchase_orders (id, slug, po_number, supplier_id, source, status, currency,
        exchange_rate, po_date, subtotal_amount, subtotal_amount_idr, total_amount, total_amount_idr,
        supplier_payable_amount, supplier_payable_amount_idr, created_by, updated_by, created_at, updated_at)
      SELECT 'po-'||i, 'purchase-'||md5(i::text)||CASE WHEN i%5000=0 THEN '-qzxneedle' ELSE '' END,
        'PO-'||CASE WHEN i%5000=0 THEN 'qzxneedle-' ELSE '' END||i, 1+(i%100), 'MANUAL', 'ORDERED', 'IDR',
        1, date '2026-01-01'+(i%240), 100, 100, 100, 100, 100, 100, 'plan@test.local', 'plan@test.local',
        timestamp '2026-01-01'+i*interval '1 minute', timestamp '2026-01-01'
      FROM generate_series(1, ${ROWS}) i;
      INSERT INTO purchase_order_items (id, slug, po_id, rm_id, rm_code_snapshot, rm_name_snapshot,
        rm_uom_snapshot, ordered_qty, manual_qty, unit_price, updated_at)
      SELECT 'item-'||i, 'item-'||i, 'po-'||i, rm.id, rm.barcode, rm.name, 'kg', 10, 10, 10,
        timestamp '2026-01-01' FROM generate_series(1, ${ROWS}) i JOIN raw_materials rm ON rm.id='rm-'||i;
      INSERT INTO supplier_materials (id, supplier_id, raw_material_id, unit_price, currency, lead_time, updated_at)
      SELECT i, 1+(i%100), 'rm-'||i, 10, 'IDR', 7, timestamp '2026-01-01' FROM generate_series(1, ${ROWS}) i;
      INSERT INTO purchase_receipts (id, slug, receipt_number, po_id, warehouse_id, type, receipt_date,
        idempotency_key, request_hash, po_version, created_by)
      SELECT 'receipt-'||i, 'receipt-'||i, 'PR-'||i, 'po-'||i, 'warehouse-fixture', 'RECEIPT', date '2026-09-01',
        md5(i::text)::uuid, md5(i::text), 1, 'plan@test.local' FROM generate_series(1, ${ROWS}) i;
      INSERT INTO purchase_receipt_items (id, slug, receipt_id, po_id, po_item_id, type, qty, missing_qty, created_by)
      SELECT 'received-'||i, 'received-'||i, 'receipt-'||i, 'po-'||i, 'item-'||i,
        'RECEIPT', 2, 1, 'plan@test.local' FROM generate_series(1, ${ROWS}) i;
      INSERT INTO purchase_order_charges (id, slug, po_id, label, charge_type, amount, amount_idr, sort_order, category_id, treatment, billed_by, updated_at)
      SELECT 'charge-'||i, 'charge-'||i, 'po-'||i, 'Freight', 'FIXED', 1, 1, 0,
        (SELECT id FROM purchase_charge_categories WHERE slug = 'legacy-other'), 'LANDED_COST', 'SUPPLIER', timestamp '2026-01-01'
      FROM generate_series(1, ${ROWS}) i;
      INSERT INTO purchase_order_payment_terms (id, slug, po_id, percent_of_total, due_date, amount, amount_idr, sort_order, updated_at)
      SELECT 'term-'||i, 'term-'||i, 'po-'||i, 100, date '2026-10-01', 101, 101, 0, timestamp '2026-01-01'
      FROM generate_series(1, ${ROWS}) i;
      INSERT INTO po_work_order_allocations (id, work_order_id, po_item_id, allocated_qty, created_by, updated_at)
      SELECT 'allocation-'||i, i, 'item-'||i, 10, 'plan@test.local', timestamp '2026-01-01'
      FROM generate_series(1, ${ROWS}) i;
      INSERT INTO purchase_approvals (id, purchase_order_id, submission_no, po_version, submitted_by,
        submitted_at, decision, decided_by, decided_at)
      SELECT 'approval-'||i, 'po-'||i, 1, 1, 'plan@test.local', timestamp '2026-01-01', 'APPROVED',
        'plan@test.local', timestamp '2026-01-02'
      FROM generate_series(1, ${ROWS}) i;
    `);
    // A rollback-only schema cannot receive autovacuum. Drain bulk-load pending
    // lists explicitly, as normal GIN maintenance would, without altering indexes.
    const ginIndexes = await db.query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE schemaname=$1 AND indexdef LIKE '% USING gin %'", [schema],
    );
    for (const { indexname } of ginIndexes.rows) {
      const cleaned = await db.query<{ pages: string }>("SELECT gin_clean_pending_list($1::regclass) AS pages", [`${quote(schema)}.${quote(indexname)}`]);
      console.log("GIN pending-list maintenance", indexname, cleaned.rows[0]?.pages, "pages");
    }
    for (const table of tables) {
      await db.query(`ANALYZE ${quote(schema)}.${quote(table)}`);
      expect((await db.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${quote(table)}`)).rows[0]?.count)
        .toBe(table === "suppliers" ? 100 : ROWS);
    }
    console.log(`fixture: ${ROWS} rows/table (100 suppliers), ${MATCHES} substring matches; LIKE INCLUDING ALL; rollback-only; no copied FKs`);
  }, 60_000);

  afterAll(async () => {
    try {
      await db.query("ROLLBACK");
      expect((await db.query<{ count: number }>("SELECT count(*)::int AS count FROM pg_namespace WHERE nspname=$1", [schema])).rows[0]?.count).toBe(0);
      console.log("cleanup: ROLLBACK verified isolated schema absent; no public fixture writes or Redis");
    } finally { await orm.$disconnect(); await db.end(); }
  });

  for (const [table, column, index] of ginCases) {
    test(`selective substring uses ${index}`, async () => {
      // Individual service predicates prove index eligibility, NOT joined-OR speedup.
      const plan = await explain(index, `SELECT id FROM ${quote(table)} WHERE ${quote(column)} ILIKE $1
        ${table === "raw_materials" ? "AND deleted_at IS NULL" : "AND status <> 'DRAFT'"}`, [pattern]);
      expect(plan["Actual Rows"]).toBe(MATCHES);
      expect(uses(plan, index)).toBe(true);
    });
  }

  const prefixes = [
    ["purchase_order_items", "rm_id", "rm-5000", ["purchase_order_items_rm_id_po_id_idx"]],
    ["purchase_order_items", "po_id", "po-5000", ["purchase_order_items_po_id_rm_id_key"]],
    ["purchase_order_charges", "po_id", "po-5000", ["purchase_order_charges_po_id_sort_order_key"]],
    ["purchase_order_payment_terms", "po_id", "po-5000", ["purchase_order_payment_terms_po_id_sort_order_key", "purchase_order_payment_terms_po_id_status_idx"]],
    ["po_work_order_allocations", "work_order_id", 5000, ["po_work_order_allocations_work_order_id_po_item_id_key"]],
    ["purchase_receipt_items", "receipt_id", "receipt-5000", ["purchase_receipt_items_receipt_id_idx"]],
    ["purchase_receipt_items", "po_item_id", "item-5000", ["purchase_receipt_items_po_item_id_idx"]],
    ["purchase_receipt_items", "po_id", "po-5000", ["purchase_receipt_items_po_id_idx"]],
  ] as const;
  for (const [table, column, value, indexes] of prefixes) {
    test(`FK prefix ${table}.${column} remains indexed`, async () => {
      const plan = await explain(`${table}.${column}`, `SELECT * FROM ${quote(table)} WHERE ${quote(column)} = $1`, [value]);
      expect(plan["Actual Rows"]).toBe(1);
      expect(indexes.some((index) => uses(plan, index))).toBe(true);
    });
  }

  test.skip("actual selective open-lines data/count SQL avoids large full scans", async () => {
    const cte = await openLinesCte(true);
    for (const [label, start] of [["data", "prisma.$queryRaw<OpenLineRow[]>(Prisma.sql`"],
      ["count", "prisma.$queryRaw<CountRow[]>(Prisma.sql`"]] as const) {
      const sql = await serviceSql("open-lines/open-lines.service.ts", start, "`)", {
        cte, sortColumn: "po_date", sortDirection: "DESC", take: "25", skip: "0",
      });
      // Template-literal escape decoding (the service writes ESCAPE '\\').
      const decoded = sql.replaceAll("'\\\\'", "'\\'");
      const plan = await explain(`actual open-lines ${label} indexed search`, decoded, [pattern]);
      expect(plan["Actual Rows"]).toBe(label === "data" ? MATCHES : 1);
      const result = await db.query<{ total?: string; open_qty?: string }>(decoded, [pattern]);
      if (label === "count") expect(Number(result.rows[0]?.total)).toBe(MATCHES);
      else expect(result.rows.map((row) => Number(row.open_qty))).toEqual([7, 7, 7, 7]);
      expect(nodes(plan).filter((node) => node["Relation Name"] !== "suppliers"
        && node["Node Type"] === "Seq Scan" && node["Actual Loops"] > 0)).toEqual([]);
      for (const index of ["raw_materials_name_trgm_idx", "raw_materials_barcode_trgm_idx",
        "purchase_orders_po_number_trgm_idx", "purchase_receipt_items_po_item_id_idx"]) {
        expect(uses(plan, index)).toBe(true);
      }
    }
  });

  test.skip("open-lines preserves independent search branches, deduplication, literal wildcards and scope", async () => {
    await db.query("SAVEPOINT search_semantics");
    try {
      const cte = (await openLinesCte(true)).replaceAll("'\\\\'", "'\\'");
      const matching = async (value: string): Promise<string[]> => (await db.query<{ rm_slug: string }>(
        `${cte} SELECT rm_slug FROM eligible_lines ORDER BY rm_slug`, [value],
      )).rows.map((row) => row.rm_slug);
      // One name-only, one barcode-only, one PO-only and one overlapping match.
      await db.query(`
        UPDATE raw_materials SET barcode='plain-5000' WHERE id='rm-5000';
        UPDATE raw_materials SET name='Plain material' WHERE id IN ('rm-10000','rm-15000');
        UPDATE raw_materials SET barcode='plain-15000' WHERE id='rm-15000';
        UPDATE purchase_orders SET po_number='PLAIN-'||id WHERE id IN ('po-5000','po-10000');
      `);
      expect(await matching("%QZXNEEDLE%")).toEqual(["rm-10000", "rm-15000", "rm-20000", "rm-5000"]);
      const unsearched = await openLinesCte(false);
      expect(Number((await db.query<{ total: string }>(`${unsearched} SELECT count(*) AS total FROM eligible_lines`)).rows[0]?.total)).toBe(ROWS);
      await db.query("UPDATE raw_materials SET name=$1 WHERE id='rm-1'", ["literal%_\\needle"]);
      await db.query("UPDATE raw_materials SET name=$1 WHERE id='rm-2'", ["literalXYneedle"]);
      // Same escaped parameter produced by the unchanged escapeLike helper.
      expect(await matching("%literal\\%\\_\\\\needle%")).toEqual(["rm-1"]);
      const filtered = (await openLinesCte(true, { supplierSlug: "'supplier-2'", poMonth: "1", poYear: "2026" })).replaceAll("'\\\\'", "'\\'");
      expect((await db.query(`${filtered} SELECT * FROM eligible_lines`, [pattern])).rows).toEqual([]);
      await db.query(`
        UPDATE raw_materials SET deleted_at=timestamp '2026-09-01' WHERE id='rm-5000';
        UPDATE purchase_orders SET status='DRAFT' WHERE id='po-10000';
        UPDATE purchase_order_items SET cancelled_qty=7 WHERE id='item-15000';
      `);
      expect(await matching(pattern)).toEqual(["rm-20000"]);
      await db.query("UPDATE suppliers SET is_fragrance=TRUE WHERE id=1");
      expect(await matching(pattern)).toEqual([]);
    } finally { await db.query("ROLLBACK TO SAVEPOINT search_semantics"); }
  });

  test.skip("actual open-by-rm SQL uses RM composite prefix and receipt lookup", async () => {
    const sql = await serviceSql("open-by-rm/open-by-rm.service.ts", "prisma.$queryRaw<OpenPoLineRow[]>(Prisma.sql`", "`);", {
      "rm.id": "$1", canFragrance: "FALSE", canImport: "FALSE", canLocal: "TRUE", MAX_OPEN_PO_LINES: "500",
    });
    const plan = await explain("actual open-by-rm", sql, ["rm-5000"]);
    expect(plan["Actual Rows"]).toBe(1);
    expect(uses(plan, "purchase_order_items_rm_id_po_id_idx")).toBe(true);
    expect(uses(plan, "purchase_receipt_items_po_item_id_idx")).toBe(true);
    const result = await db.query<{ open_qty: string; total_open_qty: string }>(sql, ["rm-5000"]);
    expect(Number(result.rows[0]?.open_qty)).toBe(7);
    expect(Number(result.rows[0]?.total_open_qty)).toBe(7);
  });

  test("actual Prisma PO list selective search has no large scans", async () => {
    captured.length = 0;
    const baseline = await actualPoList({ search: "qzxneedle", category: "LOCAL", take: 25 }, true);
    const baselineCount = captured.find((event) => event.query.startsWith("SELECT COUNT(*)"));
    if (!baselineCount) throw new Error("Missing actual legacy Prisma count SQL");
    console.log("BASELINE ACTUAL PRISMA COUNT", baselineCount.query, "PARAMS", baselineCount.params);
    await explain("baseline actual Prisma count", publicEnums(baselineCount.query),
      z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).parse(JSON.parse(baselineCount.params)));
    captured.length = 0;
    const result = await actualPoList({ search: "qzxneedle", category: "LOCAL", take: 25 });
    expect(result.total).toBe(MATCHES);
    expect(result.rows).toHaveLength(MATCHES);
    expect(result).toEqual(baseline);
    expect(captured.length).toBeGreaterThan(0);
    const plans: Plan[] = [];
    let searchPlan: Plan | undefined;
    for (const event of captured.filter((event) => /SELECT|WITH/.test(event.query))) {
      console.log("ACTUAL PRISMA SQL", event.query, "PARAMS", event.params);
      const params = z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).parse(JSON.parse(event.params));
      const plan = await explain("actual Prisma PO list", publicEnums(event.query), params);
      plans.push(plan);
      // The supplier-name lookup runs first (T9); the id search is the statement with the matched_ids CTE.
      if (event.query.includes("matched_ids")) searchPlan = plan;
    }
    for (const plan of plans) {
      expect(nodes(plan).filter((node) => node["Node Type"] === "Seq Scan"
        && node["Relation Name"] !== "suppliers" && node["Actual Loops"] > 0)).toEqual([]);
      expect(nodes(plan).filter((node) => node["Relation Name"] !== "suppliers"
        && (node["Rows Removed by Filter"] ?? 0) >= 10_000)).toEqual([]);
    }
    if (!searchPlan) throw new Error("Missing search plan");
    for (const index of ["purchase_orders_po_number_trgm_idx", "purchase_orders_slug_trgm_idx",
      "purchase_order_items_rm_code_snapshot_trgm_idx", "purchase_order_items_rm_name_snapshot_trgm_idx"]) {
      expect(uses(searchPlan, index)).toBe(true);
    }
  });

  // T9 supplier-name search: selective match, deduplication with another branch, category scope, and a broad sanity case.
  test("actual PO list supplier-name search: selective plan, no duplicates, scoped, equal to the Prisma oracle", async () => {
    await db.query("SAVEPOINT po_supplier_search");
    try {
      await db.query(`
        UPDATE suppliers SET name='Zephyrquux Trading' WHERE id=1;
        UPDATE purchase_orders SET po_number='PO-zephyrquux-5000' WHERE id='po-5000';
      `);
      const searchPlanOf = async (query: QueryPurchaseOrderDTO) => {
        captured.length = 0;
        const result = await actualPoList(query);
        let found: Plan | undefined;
        // The supplier-id lookup stays a separate statement (a CTE seq scans purchase_orders); it is scoped by category.
        const lookups = captured.filter((event) => /FROM suppliers supplier WHERE supplier\.name ILIKE/.test(event.query));
        expect(lookups).toHaveLength(1);
        expect(lookups[0]?.query).toContain("supplier.is_fragrance");
        for (const event of captured.filter((event) => event.query.includes("matched_ids"))) {
          // The supplier ids arrive as one int[] parameter.
          const params = z.array(z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.number())])).parse(JSON.parse(event.params));
          found = await explain("supplier-name id search", publicEnums(event.query), params);
        }
        return { result, plan: found };
      };
      // Mid-size match: supplier 1 owns 200 of 20,000 POs (1%). Correct and deduplicated; the planner may scan, so the plan is reported only.
      const mid = await searchPlanOf({ search: "zephyrquux", take: 500 });
      expect(mid.result.total).toBe(200);
      expect(new Set(mid.result.rows.map((row) => row.id)).size).toBe(200);
      expect(mid.result).toEqual(await actualPoList({ search: "zephyrquux", take: 500 }, true));
      console.log("MID SUPPLIER SEARCH (200 of 20000 POs) execution_ms", mid.plan?.["Actual Total Time"], "shared_hit", mid.plan?.["Shared Hit Blocks"]);
      // Selective match: supplier 1 keeps 4 POs, and po-5000 also matches by po_number, so it must count once.
      await db.query(`
        UPDATE purchase_orders SET supplier_id=2 WHERE supplier_id=1 AND id NOT IN ('po-5000','po-100','po-200','po-300');
        ANALYZE purchase_orders;
      `);
      const selective = await searchPlanOf({ search: "zephyrquux", take: 500 });
      expect(selective.result.total).toBe(4);
      expect(selective.result.rows).toHaveLength(4);
      expect(new Set(selective.result.rows.map((row) => row.id)).size).toBe(4);
      expect(selective.result).toEqual(await actualPoList({ search: "zephyrquux", take: 500 }, true));
      if (!selective.plan) throw new Error("Missing supplier-name id search plan");
      expect(nodes(selective.plan).filter((node) => node["Node Type"] === "Seq Scan"
        && node["Relation Name"] === "purchase_orders" && node["Actual Loops"] > 0)).toEqual([]);
      expect(uses(selective.plan, "purchase_orders_supplier_id_po_date_idx")).toBe(true);
      console.log("SELECTIVE SUPPLIER SEARCH (4 POs) execution_ms", selective.plan["Actual Total Time"], "shared_hit", selective.plan["Shared Hit Blocks"]);
      // Paging and ordering over the supplier match equal the oracle.
      for (const query of [{ search: "zephyrquux", page: 2, take: 3 }, { search: "ZEPHYR", sort_by: "po_date" as const, sort_order: "asc" as const, take: 50 }]) {
        expect(await actualPoList(query)).toEqual(await actualPoList(query, true));
      }
      // Category scope: supplier 1 turns IMPORT; LOCAL then finds none, IMPORT finds all 4.
      await db.query("UPDATE suppliers SET source='IMPORT' WHERE id=1");
      expect((await actualPoList({ search: "zephyrquux", category: "LOCAL" })).total).toBe(0);
      expect((await actualPoList({ search: "zephyrquux", category: "IMPORT", take: 500 })).total).toBe(4);
      // Broad sanity: a match on every supplier name is the wide case. Equal to the oracle; its plan is reported, not asserted.
      const broad = await searchPlanOf({ search: "Supplier", take: 25 });
      expect(broad.result.total).toBe((await actualPoList({ search: "Supplier", take: 25 }, true)).total);
      console.log("BROAD SUPPLIER SEARCH total", broad.result.total, "execution_ms", broad.plan?.["Actual Total Time"], "shared_hit", broad.plan?.["Shared Hit Blocks"]);
    } finally { await db.query("ROLLBACK TO SAVEPOINT po_supplier_search"); }
  });

  test("actual PO list is equivalent to original Prisma OR for filters, paging and wildcards", async () => {
    await db.query("SAVEPOINT po_search_semantics");
    try {
      await db.query(`
        UPDATE purchase_orders SET po_number='PLAIN-'||id WHERE id IN ('po-10000','po-15000','po-20000');
        UPDATE purchase_orders SET slug='plain-'||id WHERE id IN ('po-5000','po-15000','po-20000');
        UPDATE purchase_order_items SET rm_code_snapshot='plain' WHERE po_id IN ('po-5000','po-10000','po-20000');
        UPDATE purchase_order_items SET rm_name_snapshot='plain' WHERE po_id IN ('po-5000','po-10000','po-15000');
      `);
      expect((await actualPoList({ search: "QZXNEEDLE" })).total).toBe(4);
      await db.query(`
        UPDATE suppliers SET is_fragrance=TRUE WHERE id=2;
        UPDATE suppliers SET source='IMPORT' WHERE id=3;
        UPDATE purchase_orders SET supplier_id=2 WHERE id='po-10000';
        UPDATE purchase_orders SET supplier_id=3, payment_status='PAID' WHERE id='po-15000';
      `);
      await db.query("UPDATE purchase_order_items SET rm_name_snapshot=$1 WHERE id='item-1'", ["literal%_\\needle"]);
      await db.query("UPDATE purchase_order_items SET rm_name_snapshot=$1 WHERE id='item-2'", ["literalXYneedle"]);
      const queries: QueryPurchaseOrderDTO[] = [
        { search: "qzxneedle" }, { search: "absent-needle" }, { search: "" }, {},
        { search: "qzxneedle", page: 2, take: 2 }, { search: "qzxneedle", page: 10, take: 2 },
        { search: "literal%" }, { search: "literal_" }, { search: "literal\\%\\_\\\\needle" },
        { search: "qzxneedle", category: "LOCAL", supplier_slug: "supplier-1" },
        { search: "qzxneedle", category: "IMPORT" }, { search: "qzxneedle", category: "FRAGRANCE" },
        { search: "qzxneedle", supplier_slug: "supplier-2" },
        { search: "qzxneedle", rm_slug: "rm-5000" },
        { search: "qzxneedle", status: "DRAFT" }, { search: "qzxneedle", status: "ORDERED" },
        { search: "qzxneedle", payment_status: "PAID" }, { search: "qzxneedle", payment_status: "UNPAID" },
        { search: "qzxneedle", po_month: 1 }, { search: "qzxneedle", po_year: 2025 },
        { search: "qzxneedle", po_year: 2026 }, { search: "qzxneedle", po_year: 2026, po_month: 3 },
      ];
      for (const sort_by of ["po_date", "po_number", "total_amount", "created_at"] as const) {
        for (const sort_order of ["asc", "desc"] as const) queries.push({ search: "qzxneedle", sort_by, sort_order, take: 2 });
      }
      for (const query of queries) expect(await actualPoList(query)).toEqual(await actualPoList(query, true));
      for (const actor of [{ is_system: false, perms: [] },
        { is_system: false, perms: [PERMISSIONS.purchase.localRead] }]) {
        for (const category of [undefined, "LOCAL", "IMPORT"] as const) {
          expect(await actualPoList({ search: "qzxneedle", category }, false, actor))
            .toEqual(await actualPoList({ search: "qzxneedle", category }, true, actor));
        }
      }
      // Count survives an empty page; no unbounded match-ID array returned.
      expect(await actualPoList({ search: "qzxneedle", take: 2, page: 10 })).toEqual({ rows: [], total: 4 });
    } finally { await db.query("ROLLBACK TO SAVEPOINT po_search_semantics"); }
    console.log("LIMITATION: actual Prisma list query construction/hydration captured via AST + real adapter; only enum schema casts remapped to LIKE-retained public types. Warm-cache selective plans after GIN maintenance are not HTTP/concurrency benchmarks; broad/absent searches may scan.");
  }, 30_000);
});
