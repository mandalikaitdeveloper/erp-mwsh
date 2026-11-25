import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Project, Node } from "ts-morph";
import { z } from "zod";
import { GetPagination } from "../../lib/utils/pagination.js";
import { MAX_LIST_WINDOW } from "@erp/shared/lib/boundary";
import type { QueryActivityLogDTO } from "../../modules/application/activity-log/activity-log.schema.js";
import { assertCurrentTestEnvironment, isMigrationTestDatabaseUrl } from "../test-environment.js";

// bun test src/test/migration/activity-log-index-plans.test.ts
// AC19 (plan Amendment 1, BR14): the activity log `contains` filters use the trigram indexes.
// Same isolation as purchase-index-plans.test.ts: a uniquely named schema in one rollback-only
// transaction, no application imports (the migration preload skips the public reset and Redis).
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
const schema = `activity_log_index_plans_${process.pid}_${Date.now()}`;
const publicEnums = (sql: string): string => sql.replaceAll(`"${schema}"."LogActivities"`, '"public"."LogActivities"');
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
const NEEDLE = "qzxneedle";
const TABLE = "logging_activities";
const DESCRIPTION_INDEX = "logging_activities_description_trgm_idx";
const EMAIL_INDEX = "logging_activities_email_trgm_idx";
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
const Params = z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]));
function nodes(plan: Plan): Plan[] { return [plan, ...(plan.Plans ?? []).flatMap(nodes)]; }

async function explain(label: string, sql: string, values: (string | number | boolean | null)[]) {
  const result = await db.query<{ "QUERY PLAN": unknown }>(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, values);
  const [plan] = Explain.parse(result.rows[0]?.["QUERY PLAN"]);
  if (!plan) throw new Error("Missing EXPLAIN result");
  console.log(JSON.stringify({ label, planning_ms: plan["Planning Time"], execution_ms: plan["Execution Time"],
    rows: plan.Plan["Actual Rows"], shared_hit: plan.Plan["Shared Hit Blocks"], shared_read: plan.Plan["Shared Read Blocks"],
    scans: nodes(plan.Plan).filter((node) => node["Relation Name"] || node["Index Name"])
      .map((node) => ({ type: node["Node Type"], table: node["Relation Name"], index: node["Index Name"],
        rows: node["Actual Rows"], removed: node["Rows Removed by Filter"], loops: node["Actual Loops"], ms: node["Actual Total Time"] })) }));
  return plan.Plan;
}

function uses(plan: Plan, original: string): boolean {
  const cloned = indexNames.get(original);
  return cloned !== undefined && nodes(plan).some((node) => node["Index Name"] === cloned && node["Actual Loops"] > 0);
}

// Run the real `listActivityLogs` body (AST slice) on a real Prisma client over the isolated schema.
// The service imports the application database module, so the test cannot import it (see the header).
// The slice keeps its module bindings out of scope, so `MAX_LIST_WINDOW` is passed in like `prisma`.
async function actualList(query: QueryActivityLogDTO) {
  const source = await Bun.file(new URL("../../modules/application/activity-log/activity-log.service.ts", import.meta.url)).text();
  const file = new Project({ useInMemoryFileSystem: true }).createSourceFile("activity-log.service.ts", source);
  const list = file.getFunctionOrThrow("listActivityLogs");
  if (!Node.isFunctionDeclaration(list)) throw new Error("listActivityLogs is no longer a function declaration");
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(`${list.getText().replace(/^export /, "")}\nreturn listActivityLogs;`);
  const run: (query: QueryActivityLogDTO) => Promise<unknown>
    = new Function("prisma", "GetPagination", "MAX_LIST_WINDOW", js)(orm, GetPagination, MAX_LIST_WINDOW);
  return z.object({ items: z.array(z.object({ id: z.number() })), total: z.number() }).parse(await run(query));
}

/** Executes the filter and explains every SELECT the service sent (the list and the count). */
async function plansFor(query: QueryActivityLogDTO) {
  captured.length = 0;
  const result = await actualList(query);
  const plans: Plan[] = [];
  for (const event of captured.filter((item) => /SELECT/.test(item.query))) {
    console.log("ACTUAL PRISMA SQL", event.query, "PARAMS", event.params);
    plans.push(await explain("actual activity log", publicEnums(event.query), Params.parse(JSON.parse(event.params))));
  }
  return { result, plans };
}

describe("Activity log: trigram indexes for the contains filters (AC19)", () => {
  beforeAll(async () => {
    await db.query("BEGIN");
    await db.query("SET LOCAL statement_timeout = '30s'");
    await db.query(`CREATE SCHEMA ${quote(schema)}`);
    await db.query(`SET LOCAL search_path TO ${quote(schema)}, public`);
    const settings = await db.query<{ name: string; setting: string }>(
      "SELECT name, setting FROM pg_settings WHERE name IN ('enable_seqscan','enable_indexscan','enable_bitmapscan') ORDER BY name",
    );
    for (const row of settings.rows) expect(row.setting).toBe("on");
    await db.query(`CREATE TABLE ${quote(schema)}.${quote(TABLE)} (LIKE public.${quote(TABLE)} INCLUDING ALL)`);
    // LIKE renames the indexes. Match each clone to its original by the definition suffix.
    const indexes = await db.query<{ original: string; cloned: string }>(`
      SELECT p.indexname AS original, c.indexname AS cloned
      FROM pg_indexes p JOIN pg_indexes c ON c.tablename = p.tablename
        AND substring(c.indexdef FROM ' USING .*') = substring(p.indexdef FROM ' USING .*')
        AND (c.indexdef LIKE 'CREATE UNIQUE%') = (p.indexdef LIKE 'CREATE UNIQUE%')
      WHERE p.schemaname = 'public' AND c.schemaname = $1 AND p.tablename = $2
    `, [schema, TABLE]);
    for (const row of indexes.rows) indexNames.set(row.original, row.cloned);
    // Explicit ids avoid the sequence copied from public. 4 of 20,000 rows match the needle.
    await db.query(`
      INSERT INTO ${quote(TABLE)} (id, email, activity, description, created_at)
      SELECT i, 'user-'||md5(i::text)||CASE WHEN i%5000=0 THEN '-${NEEDLE}' ELSE '' END||'@example.test',
        (enum_range(NULL::public."LogActivities"))[1], 'Did '||md5((i*7)::text)||CASE WHEN i%5000=0 THEN ' ${NEEDLE}' ELSE '' END,
        timestamp '2026-01-01' + i * interval '1 minute'
      FROM generate_series(1, ${ROWS}) i
    `);
    for (const { indexname } of (await db.query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE schemaname=$1 AND indexdef LIKE '% USING gin %'", [schema])).rows) {
      await db.query("SELECT gin_clean_pending_list($1::regclass)", [`${quote(schema)}.${quote(indexname)}`]);
    }
    await db.query(`ANALYZE ${quote(schema)}.${quote(TABLE)}`);
    expect((await db.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${quote(TABLE)}`)).rows[0]?.count).toBe(ROWS);
    console.log(`fixture: ${ROWS} rows, ${MATCHES} matches; LIKE INCLUDING ALL; rollback-only`);
  }, 60_000);

  afterAll(async () => {
    try {
      await db.query("ROLLBACK");
      expect((await db.query<{ count: number }>("SELECT count(*)::int AS count FROM pg_namespace WHERE nspname=$1", [schema])).rows[0]?.count).toBe(0);
    } finally { await orm.$disconnect(); await db.end(); }
  });

  test("the migration created both trigram indexes on the public table", () => {
    expect(indexNames.has(DESCRIPTION_INDEX)).toBe(true);
    expect(indexNames.has(EMAIL_INDEX)).toBe(true);
  });

  for (const [filter, query, index] of [
    ["description", { search: NEEDLE }, DESCRIPTION_INDEX],
    ["email", { email: NEEDLE }, EMAIL_INDEX],
  ] as const) {
    test(`the list and count queries with a ${filter} contains filter use ${index}, not a Seq Scan`, async () => {
      const { result, plans } = await plansFor(query);

      expect(result.total).toBe(MATCHES);
      expect(result.items).toHaveLength(MATCHES);
      expect(plans).toHaveLength(2);
      for (const plan of plans) {
        expect(nodes(plan).filter((node) => node["Node Type"] === "Seq Scan" && node["Relation Name"] === TABLE && node["Actual Loops"] > 0)).toEqual([]);
        expect(uses(plan, index)).toBe(true);
      }
    });
  }
});
