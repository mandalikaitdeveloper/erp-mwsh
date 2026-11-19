import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { assertCurrentTestEnvironment, isMigrationTestDatabaseUrl } from "../test-environment.js";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
if (!isMigrationTestDatabaseUrl(databaseUrl)) {
  throw new Error("Purchase approval policy migration tests require an isolated test database");
}
await assertCurrentTestEnvironment(true);
if (!process.argv.some((arg) => arg.includes("src/test/migration/"))) {
  throw new Error("Run with the explicit src/test/migration/ path to bypass shared resets");
}

const db = new Client({ connectionString: databaseUrl.href, connectionTimeoutMillis: 5_000 });
const insertPolicy = (id: number, revision: number) => db.query(
  `INSERT INTO public.purchase_order_approval_policies (id, revision, po_approval_enabled, updated_at)
   VALUES ($1, $2, false, CURRENT_TIMESTAMP)`,
  [id, revision],
);
const insertChange = (id: string, revision: number, afterEnabled: boolean, reason: string) => db.query(
  `INSERT INTO public.purchase_order_approval_policy_changes
     (id, policy_id, revision, before_enabled, after_enabled, actor_id, actor_email, reason)
   VALUES ($1, 1, $2, true, $3, 'fixture-actor', 'actor@example.test', $4)`,
  [id, revision, afterEnabled, reason],
);

describe("Migration: Purchase approval policy and supplier search", () => {
  beforeAll(async () => { await db.connect(); });
  afterAll(async () => { await db.end(); });
  beforeEach(async () => { await db.query("BEGIN"); });
  afterEach(async () => { await db.query("ROLLBACK"); });

  test("leaves the policy and history empty before the first mode change", async () => {
    const { rows } = await db.query<{ has_policy: boolean; has_history: boolean }>(`
      SELECT EXISTS (SELECT 1 FROM public.purchase_order_approval_policies) AS has_policy,
             EXISTS (SELECT 1 FROM public.purchase_order_approval_policy_changes) AS has_history
    `);
    expect(rows).toEqual([{ has_policy: false, has_history: false }]);
  });

  test.each([
    [2, 1, "purchase_order_approval_policies_singleton_check"],
    [1, 0, "purchase_order_approval_policies_revision_check"],
  ] as const)("rejects policy id %i and revision %i with %s", async (id, revision, constraint) => {
    await expect(insertPolicy(id, revision)).rejects.toMatchObject({ code: "23514", constraint });
  });

  test.each([
    [0, false, "Policy change", "purchase_order_approval_policy_changes_revision_check"],
    [1, true, "Policy change", "purchase_order_approval_policy_changes_mode_check"],
    [1, false, " \t\n", "purchase_order_approval_policy_changes_reason_check"],
  ] as const)("rejects invalid history at revision %i with mode %p and reason %p", async (revision, afterEnabled, reason, constraint) => {
    await insertPolicy(1, 1);

    await expect(insertChange("invalid", revision, afterEnabled, reason))
      .rejects.toMatchObject({ code: "23514", constraint });
  });

  test("allows one history entry per revision", async () => {
    await insertPolicy(1, 1);
    await insertChange("first", 1, false, "Policy change");

    await expect(insertChange("duplicate", 1, false, "Policy change")).rejects.toMatchObject({
      code: "23505", constraint: "purchase_order_approval_policy_changes_policy_id_revision_key",
    });
  });

  test("restricts deletion of a policy with history", async () => {
    const constraint = "purchase_order_approval_policy_changes_policy_id_fkey";
    const { rows } = await db.query<{ action: string }>(`
      SELECT confdeltype::text AS action FROM pg_constraint
      WHERE conrelid = 'public.purchase_order_approval_policy_changes'::regclass AND conname = $1
    `, [constraint]);
    expect(rows).toEqual([{ action: "r" }]);
    await insertPolicy(1, 1);
    await insertChange("first", 1, false, "Policy change");

    await expect(db.query("DELETE FROM public.purchase_order_approval_policies WHERE id = 1"))
      .rejects.toMatchObject({
        code: expect.stringMatching(/^(23001|23503)$/), constraint,
      });
  });

  test("adds a valid trigram GIN index on supplier name", async () => {
    const { rows } = await db.query<{ indisvalid: boolean; definition: string }>(`
      SELECT i.indisvalid, pg_get_indexdef(i.indexrelid) AS definition
      FROM pg_index i
      JOIN pg_class idx ON idx.oid = i.indexrelid
      WHERE i.indrelid = 'public.suppliers'::regclass AND idx.relname = 'suppliers_name_trgm_idx'
    `);
    expect(rows).toEqual([{
      indisvalid: true,
      definition: expect.stringMatching(/USING gin \(name (?:\w+\.)?gin_trgm_ops\)$/),
    }]);
  });
});
