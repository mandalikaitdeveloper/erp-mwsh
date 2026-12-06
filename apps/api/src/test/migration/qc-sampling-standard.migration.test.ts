import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun run --cwd apps/api test:migration
// Case T9.17 of docs/plans/2026-12-04-qc-sampling-standard.md (L483): the real migration.sql runs on a scratch
// schema that holds a copy of qc_decisions with one decision recorded before the change, as
// forecast-model-switch-margin.migration.test.ts does. Public tables are never touched. Every statement is a
// constant: the scratch schema has a fixed name, and a run that crashed is cleaned by the first statement.
const MIGRATION = new URL("../../../prisma/migrations/20261205063921_qc_sampling_standard/migration.sql", import.meta.url);

const client = new Client({ connectionString: env.DATABASE_URL });
let oldDecisionBefore: string;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc sampling standard migration test needs a _test database");
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "test_qc_sampling_standard_migration" CASCADE`);
    await client.query(`CREATE SCHEMA "test_qc_sampling_standard_migration"`);
    await client.query(`SET search_path TO "test_qc_sampling_standard_migration", public`);
    // The copy keeps the defaults, the CHECK rules, and the primary key that the new plan foreign key references.
    await client.query(`CREATE TABLE "qc_decisions" (LIKE public."qc_decisions" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await client.query(`
        INSERT INTO "qc_decisions"
          ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "reason", "notes", "posting_group_id",
           "occurred_on", "created_by", "created_by_id", "created_at")
        VALUES ('6f1d2c3b-0000-4000-8000-000000000001', 'qcs-migration-old-decision', '6f1d2c3b-0000-4000-8000-000000000002',
                '6f1d2c3b-0000-4000-8000-000000000003', 90.00, 10.00, 'Rusak di kemasan', NULL,
                '6f1d2c3b-0000-4000-8000-000000000004', '2026-11-30', 'qc-staff@test.local', 'qc-staff', '2026-11-30 03:00:00')`);
    oldDecisionBefore = await oldDecision();
    await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "test_qc_sampling_standard_migration" CASCADE`);
    await client.end();
});

async function oldDecision(): Promise<string> {
    const { rows } = await client.query<{ row: string }>(
        `SELECT row_to_json(d)::text AS "row" FROM "test_qc_sampling_standard_migration"."qc_decisions" d`);
    expect(rows).toHaveLength(1);
    return rows[0]!.row;
}

describe("20261205063921_qc_sampling_standard on the schema before the migration (T9.17)", () => {
    test("T9.17 the five new tables exist in the scratch schema", async () => {
        const { rows } = await client.query<{ relname: string }>(`
            SELECT c."relname"::text AS "relname" FROM pg_class c JOIN pg_namespace n ON n."oid" = c."relnamespace"
             WHERE n."nspname" = 'test_qc_sampling_standard_migration' AND c."relkind" = 'r'`);

        expect(rows.map((row) => row.relname).sort()).toEqual([
            "qc_decision_sampling_plans",
            "qc_decisions",
            "qc_sampling_cells",
            "qc_sampling_ranges",
            "qc_sampling_standard_events",
            "qc_sampling_standards",
        ]);
    });

    test("T9.17 the five new tables are empty: the migration inserts no standard", async () => {
        const { rows } = await client.query<Record<string, number>>(`
            SELECT (SELECT count(*)::int FROM "test_qc_sampling_standard_migration"."qc_sampling_standards") AS "qc_sampling_standards",
                   (SELECT count(*)::int FROM "test_qc_sampling_standard_migration"."qc_sampling_ranges") AS "qc_sampling_ranges",
                   (SELECT count(*)::int FROM "test_qc_sampling_standard_migration"."qc_sampling_cells") AS "qc_sampling_cells",
                   (SELECT count(*)::int FROM "test_qc_sampling_standard_migration"."qc_decision_sampling_plans") AS "qc_decision_sampling_plans",
                   (SELECT count(*)::int FROM "test_qc_sampling_standard_migration"."qc_sampling_standard_events") AS "qc_sampling_standard_events"`);

        expect(rows).toEqual([{
            qc_sampling_standards: 0,
            qc_sampling_ranges: 0,
            qc_sampling_cells: 0,
            qc_decision_sampling_plans: 0,
            qc_sampling_standard_events: 0,
        }]);
    });

    test("T9.17 the old decision equals its row before the migration", async () => {
        expect(await oldDecision()).toBe(oldDecisionBefore);
    });

    test("T9.17 the old decision has no plan row", async () => {
        const { rows } = await client.query<{ total: number }>(`
            SELECT count(*)::int AS "total" FROM "test_qc_sampling_standard_migration"."qc_decision_sampling_plans"
             WHERE "decision_id" = '6f1d2c3b-0000-4000-8000-000000000001'`);

        expect(rows).toEqual([{ total: 0 }]);
    });

    test("T9.17 the plan foreign key of the migration references the scratch copy of qc_decisions", async () => {
        const { rows } = await client.query<{ schema: string; target: string }>(`
            SELECT n."nspname"::text AS "schema", t."relname"::text AS "target"
              FROM pg_constraint c
              JOIN pg_class t ON t."oid" = c."confrelid"
              JOIN pg_namespace n ON n."oid" = t."relnamespace"
             WHERE c."conrelid" = '"test_qc_sampling_standard_migration"."qc_decision_sampling_plans"'::regclass
               AND c."conname" = 'qc_decision_sampling_plans_decision_id_fkey'`);

        expect(rows).toEqual([{ schema: "test_qc_sampling_standard_migration", target: "qc_decisions" }]);
    });
});
