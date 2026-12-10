import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun run --cwd apps/api test:migration
// Case T9.17 of docs/plans/2026-12-04-qc-sampling-standard.md (L483): the real migration.sql runs on a scratch
// schema that holds a copy of qc_decisions with one decision recorded before the change, as
// forecast-model-switch-margin.migration.test.ts does. Public tables are never touched. Every statement is a
// constant: the scratch schema has a fixed name, and a run that crashed is cleaned by the first statement.
const MIGRATION = new URL("../../../prisma/migrations/20261206125745_qc_sampling_standard/migration.sql", import.meta.url);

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

describe("20261206125745_qc_sampling_standard on the schema before the migration (T9.17)", () => {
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

// Plan 2026-12-09 T9, note N1: the two folders of the simplified standard run on a scratch schema that holds the
// sampling tables of the two migrations before them, two published versions, a draft, a decision with its plan, an
// event, and four roles, each written before the change. The scratch schema holds its own copies of qc_decisions
// and roles, so the role UPDATE of the migration resolves to the copy (search_path) and public is never touched.
const SIMPLIFY_MIGRATIONS = [
    "20261206125745_qc_sampling_standard",
    "20261206174748_qc_sampling_plan_published_standard",
].map((folder) => new URL(`../../../prisma/migrations/${folder}/migration.sql`, import.meta.url));
const SIMPLIFY_ENUMS = new URL("../../../prisma/migrations/20261210090000_qc_sampling_standard_simplify_enums/migration.sql", import.meta.url);
const SIMPLIFY = new URL("../../../prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql", import.meta.url);

describe("20261209100000 and 20261209100100 qc_sampling_standard_simplify on data from before the change (plan 2026-12-09 N1)", () => {
    const scratch = new Client({ connectionString: env.DATABASE_URL });
    const ids = {
        v1: "7a1d2c3b-0000-4000-8000-000000000001",
        v2: "7a1d2c3b-0000-4000-8000-000000000002",
        draft: "7a1d2c3b-0000-4000-8000-000000000003",
        decision: "7a1d2c3b-0000-4000-8000-000000000004",
    };
    let planBefore: string;
    let datesBefore: Array<{ id: string; effective_from: string }>;

    const rolePermissions = async (): Promise<Record<string, string[]>> => {
        const { rows } = await scratch.query<{ slug: string; permissions: string[] }>(`SELECT "slug", "permissions" FROM "roles" ORDER BY "slug"`);
        return Object.fromEntries(rows.map((row) => [row.slug, [...row.permissions].sort()]));
    };
    const effectiveDates = async () => {
        const { rows } = await scratch.query<{ id: string; effective_from: string }>(
            `SELECT "id"::text AS "id", "effective_from"::text AS "effective_from" FROM "qc_sampling_standards" ORDER BY "id"`);
        return rows;
    };
    const plan = async (): Promise<string> => {
        const { rows } = await scratch.query<{ row: string }>(
            `SELECT (to_jsonb(p) - 'chosen_reason' - 'was_default')::text AS "row" FROM "qc_decision_sampling_plans" p`);
        return rows[0]!.row;
    };

    beforeAll(async () => {
        if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc sampling standard migration test needs a _test database");
        await scratch.connect();
        await scratch.query(`DROP SCHEMA IF EXISTS "test_qc_sampling_standard_simplify" CASCADE`);
        await scratch.query(`CREATE SCHEMA "test_qc_sampling_standard_simplify"`);
        await scratch.query(`SET search_path TO "test_qc_sampling_standard_simplify", public`);
        await scratch.query(`CREATE TABLE "qc_decisions" (LIKE public."qc_decisions" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
        await scratch.query(`CREATE TABLE "roles" (LIKE public."roles" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
        for (const migration of SIMPLIFY_MIGRATIONS) await scratch.query(await Bun.file(migration).text());

        // Data written before the change: version 1 from 2026-07-13, version 2 from a date after any run of this test,
        // and a draft; one range of seven cells each (the old range policy). The decision stored a plan of version 1.
        await scratch.query(`
            INSERT INTO "qc_sampling_standards" ("id", "slug", "document_code", "revision", "aql", "default_level", "full_inspection_limit", "effective_from", "created_by", "updated_at")
            VALUES ('${ids.v1}', 'qcs-old-1', 'IK.QC.01.01', '00', 2.5, 'II', 3, '2026-07-13', 'kepala-qc@test.local', '2026-07-01 03:00:00');
            INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES ('7a1d2c3b-0000-4000-8000-000000000011', '${ids.v1}', 2, NULL);
            INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac")
            SELECT '7a1d2c3b-0000-4000-8000-000000000011', l, 2, 0 FROM unnest(enum_range(NULL::"QCInspectionLevel")) AS l;
            UPDATE "qc_sampling_standards" SET "status" = 'PUBLISHED', "version_number" = 1, "published_by" = 'kepala-qc@test.local', "published_at" = '2026-07-01 03:00:00' WHERE "id" = '${ids.v1}';
            INSERT INTO "qc_sampling_standards" ("id", "slug", "document_code", "revision", "aql", "default_level", "full_inspection_limit", "effective_from", "created_by", "updated_at")
            VALUES ('${ids.v2}', 'qcs-old-2', 'IK.QC.01.01', '01', 1.0, 'III', 3, '2099-12-20', 'kepala-qc@test.local', '2026-12-01 03:00:00');
            INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES ('7a1d2c3b-0000-4000-8000-000000000012', '${ids.v2}', 2, NULL);
            INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac")
            SELECT '7a1d2c3b-0000-4000-8000-000000000012', l, 3, 0 FROM unnest(enum_range(NULL::"QCInspectionLevel")) AS l;
            UPDATE "qc_sampling_standards" SET "status" = 'PUBLISHED', "version_number" = 2, "published_by" = 'kepala-qc@test.local', "published_at" = '2026-12-01 03:00:00' WHERE "id" = '${ids.v2}';
            INSERT INTO "qc_sampling_standards" ("id", "slug", "aql", "default_level", "full_inspection_limit", "effective_from", "created_by", "updated_at")
            VALUES ('${ids.draft}', 'qcs-old-draft', 3.0, 'II', 0, '2026-12-08', 'kepala-qc@test.local', '2026-12-08 03:00:00');
            INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "posting_group_id", "occurred_on", "created_by", "created_by_id")
            VALUES ('${ids.decision}', 'qcs-old-decision', '7a1d2c3b-0000-4000-8000-000000000021', '7a1d2c3b-0000-4000-8000-000000000022', 90, 0,
                    '7a1d2c3b-0000-4000-8000-000000000023', '2026-11-30', 'qc-staff@test.local', 'qc-staff');
            INSERT INTO "qc_decision_sampling_plans" ("decision_id", "standard_id", "level", "lot_min", "lot_max", "lot_qty", "cell_sample_size", "cell_ac", "sample_size", "ac", "full_inspection_reason")
            VALUES ('${ids.decision}', '${ids.v1}', 'II', 2, NULL, 90, 2, 0, 2, 0, NULL);
            INSERT INTO "qc_sampling_standard_events" ("id", "event_type", "standard_id", "standard_slug", "actor_id", "actor_email", "idempotency_scope", "idempotency_key", "request_hash", "before_state", "after_state", "result")
            VALUES ('7a1d2c3b-0000-4000-8000-000000000031', 'PUBLISHED', '${ids.v2}', 'qcs-old-2', 'kepala-qc', 'kepala-qc@test.local', 'QC_SAMPLING_STANDARD_PUBLISH:kepala-qc',
                    '7a1d2c3b-0000-4000-8000-000000000032', '${"b".repeat(64)}', '{"status":"DRAFT"}', '{"status":"PUBLISHED"}', '{"slug":"qcs-old-2"}');
            INSERT INTO "roles" ("id", "slug", "division_id", "position_id", "permissions", "updated_at") VALUES
              ('r-manage', 'role-r-manage', 'd', 'p-r', ARRAY['qc:sampling-standard:manage', 'qc:incoming:read', 'purchase:po:read'], now()),
              ('r-read', 'role-q-incoming-read', 'd', 'p-q', ARRAY['qc:incoming:read'], now()),
              ('r-both', 'role-s-has-read', 'd', 'p-s', ARRAY['qc:incoming:read', 'qc:sampling-standard:read'], now()),
              ('r-other', 'role-t-other', 'd', 'p-t', ARRAY['purchase:po:read'], now());`);
        planBefore = await plan();
        datesBefore = await effectiveDates();

        // Two transactions, as prisma migrate deploy runs two folders: PostgreSQL cannot use a new enum value in the
        // transaction that adds it. Each file opens and commits its own transaction.
        await scratch.query(await Bun.file(SIMPLIFY_ENUMS).text());
        await scratch.query(await Bun.file(SIMPLIFY).text());
    });

    afterAll(async () => {
        await scratch.query(`DROP SCHEMA IF EXISTS "test_qc_sampling_standard_simplify" CASCADE`);
        await scratch.end();
    });

    test("N1 names: each published version is Versi <n>, the draft is Draft (AC25, BR17)", async () => {
        const { rows } = await scratch.query<{ id: string; name: string }>(`SELECT "id"::text AS "id", "name" FROM "qc_sampling_standards" ORDER BY "id"`);

        expect(rows).toEqual([{ id: ids.v1, name: "Versi 1" }, { id: ids.v2, name: "Versi 2" }, { id: ids.draft, name: "Draft" }]);
    });

    test("N1 the default is the version active on the deploy date (Versi 1), not the highest number (AC25, BR17)", async () => {
        const { rows } = await scratch.query<{ id: string; is_default: boolean }>(`SELECT "id"::text AS "id", "is_default" FROM "qc_sampling_standards" ORDER BY "id"`);

        expect(rows).toEqual([{ id: ids.v1, is_default: true }, { id: ids.v2, is_default: false }, { id: ids.draft, is_default: false }]);
    });

    test("N1 iso_based is false on every old row, the effective dates do not change, and the stored plan does not change (BR17, BR19)", async () => {
        const { rows } = await scratch.query<{ iso_based: boolean }>(`SELECT DISTINCT "iso_based" FROM "qc_sampling_standards"`);

        expect(rows).toEqual([{ iso_based: false }]);
        expect(await effectiveDates()).toEqual(datesBefore);
        expect(datesBefore.map((row) => row.effective_from)).toEqual(["2026-07-13", "2099-12-20", "2026-12-08"]);
        expect(await plan()).toBe(planBefore);
        const { rows: added } = await scratch.query(`SELECT "chosen_reason", "was_default" FROM "qc_decision_sampling_plans"`);
        expect(added).toEqual([{ chosen_reason: null, was_default: null }]);
    });

    test("N1 the old event has result_version 1; a new row gets iso_based true and a new event result_version 2 by default (BR20)", async () => {
        const { rows } = await scratch.query<{ result_version: number }>(`SELECT "result_version" FROM "qc_sampling_standard_events"`);
        const { rows: defaults } = await scratch.query<{ column_name: string; column_default: string }>(`
            SELECT "column_name"::text AS "column_name", "column_default"::text AS "column_default" FROM information_schema.columns
             WHERE "table_schema" = 'test_qc_sampling_standard_simplify'
               AND (("table_name" = 'qc_sampling_standards' AND "column_name" = 'iso_based') OR ("table_name" = 'qc_sampling_standard_events' AND "column_name" = 'result_version'))
             ORDER BY "column_name"`);

        expect(rows).toEqual([{ result_version: 1 }]);
        expect(defaults).toEqual([{ column_name: "iso_based", column_default: "true" }, { column_name: "result_version", column_default: "2" }]);
    });

    test("N1 roles: manage becomes read, write, and publish; qc:incoming:read gains read; no key twice; no choose key; other roles unchanged (AC24, BR16)", async () => {
        expect(await rolePermissions()).toEqual({
            "role-q-incoming-read": ["qc:incoming:read", "qc:sampling-standard:read"],
            "role-r-manage": ["purchase:po:read", "qc:incoming:read", "qc:sampling-standard:publish", "qc:sampling-standard:read", "qc:sampling-standard:write"],
            "role-s-has-read": ["qc:incoming:read", "qc:sampling-standard:read"],
            "role-t-other": ["purchase:po:read"],
        });
        const { rows } = await scratch.query<{ total: number }>(`
            SELECT count(*)::int AS "total" FROM "roles"
             WHERE "permissions" && ARRAY['qc:sampling-standard:manage', 'qc:incoming:sampling-choose']::TEXT[]`);
        expect(rows).toEqual([{ total: 0 }]);
    });
});
