import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { assertCurrentTestEnvironment, isMigrationTestDatabaseUrl } from "../test-environment.js";

// bun test src/test/migration/notifications-index-plans.test.ts
// Query plans of the bell queries (testing-policy: a migration proves its indexes with a plan).
// Same isolation as purchase-index-plans.test.ts: a uniquely named schema in one rollback-only
// transaction. The fixture table copies the indexes of "notifications" without its foreign keys,
// so the test inserts rows without parent rows. No application imports.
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

const db = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5_000 });
const schema = `notification_index_plans_${process.pid}_${Date.now()}`;
const TARGET = "acc-target";
const ACCOUNTS = 2_000;
const PER_ACCOUNT = 10;
const TARGET_ROWS = 500;
const TARGET_UNREAD = 20;
const LIST_INDEX = "notifications_account_id_created_at_id_idx";
const UNREAD_INDEX = "notifications_account_id_category_unread_idx";

type PlanNode = { "Node Type": string; "Index Name"?: string; Plans?: PlanNode[] };

function indexNames(node: PlanNode): string[] {
  return [node["Index Name"] ?? [], ...(node.Plans ?? []).flatMap(indexNames)].flat();
}

function nodeTypes(node: PlanNode): string[] {
  return [node["Node Type"], ...(node.Plans ?? []).flatMap(nodeTypes)];
}

async function plan(sql: string, params: unknown[]): Promise<PlanNode> {
  const result = await db.query<{ "QUERY PLAN": [{ Plan: PlanNode }] }>(
    `EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`,
    params,
  );
  return result.rows[0]!["QUERY PLAN"][0].Plan;
}

beforeAll(async () => {
  await db.query("BEGIN");
  await db.query(`CREATE SCHEMA "${schema}"`);
  await db.query(`CREATE TABLE "${schema}"."notifications" (LIKE "public"."notifications" INCLUDING DEFAULTS)`);
  // Re-create the real indexes with their real names (LIKE would rename them). An index is created in its table's schema.
  const defs = await db.query<{ indexdef: string }>(
    `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'notifications'
       AND indexname NOT IN ('notifications_pkey')`,
  );
  for (const { indexdef } of defs.rows) {
    await db.query(indexdef.replace(" ON public.notifications ", ` ON "${schema}".notifications `));
  }
  await db.query(`SET LOCAL search_path TO "${schema}", public`);
  // Other accounts: PER_ACCOUNT rows each, a third of them unread.
  await db.query(
    `INSERT INTO notifications ("id", "slug", "account_id", "type", "po_id", "payment_id", "category", "read_at", "created_at")
     SELECT 'o' || g || '-' || n, 'o' || g || '-' || n, 'acc-' || g, 'PO_PAYMENT_RECORDED', 'po', 'pay-' || g || '-' || n,
            (ARRAY['FRAGRANCE','IMPORT','LOCAL'])[1 + n % 3],
            CASE WHEN n % 3 = 0 THEN NULL ELSE now() END,
            now() - (n || ' minutes')::interval
     FROM generate_series(1, $1::int) g, generate_series(1, $2::int) n`,
    [ACCOUNTS, PER_ACCOUNT],
  );
  // Target account: TARGET_ROWS rows, TARGET_UNREAD of them unread.
  await db.query(
    `INSERT INTO notifications ("id", "slug", "account_id", "type", "po_id", "payment_id", "category", "read_at", "created_at")
     SELECT 't' || n, 't' || n, $1, 'PO_PAYMENT_RECORDED', 'po', 'tpay-' || n,
            (ARRAY['FRAGRANCE','IMPORT','LOCAL'])[1 + n % 3],
            CASE WHEN n <= $3::int THEN NULL ELSE now() END,
            now() - (n || ' minutes')::interval
     FROM generate_series(1, $2::int) n`,
    [TARGET, TARGET_ROWS, TARGET_UNREAD],
  );
  await db.query(`ANALYZE "${schema}"."notifications"`);
});

afterAll(async () => {
  try {
    await db.query("ROLLBACK");
  } finally {
    await db.end();
  }
});

describe("notifications index plans (BR31, BR32)", () => {
  test("the fixture table has both indexes", async () => {
    const result = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = 'notifications'`,
      [schema],
    );
    const names = result.rows.map((row) => row.indexname);
    expect(names).toContain(LIST_INDEX);
    expect(names).toContain(UNREAD_INDEX);
  });

  test("the bell list reads the list index and needs no sort", async () => {
    const root = await plan(
      `SELECT "id" FROM notifications WHERE "account_id" = $1 AND "category" IN ('IMPORT', 'LOCAL')
       ORDER BY "created_at" DESC, "id" DESC LIMIT 50`,
      [TARGET],
    );
    expect(indexNames(root)).toContain(LIST_INDEX);
    expect(nodeTypes(root)).not.toContain("Sort");
    expect(nodeTypes(root)).not.toContain("Seq Scan");
  });

  test("the unread count reads the partial unread index", async () => {
    const root = await plan(
      `SELECT count(*) FROM notifications WHERE "account_id" = $1 AND "category" IN ('IMPORT', 'LOCAL')
       AND "read_at" IS NULL`,
      [TARGET],
    );
    expect(indexNames(root)).toContain(UNREAD_INDEX);
    expect(nodeTypes(root)).not.toContain("Seq Scan");
  });
});
