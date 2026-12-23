import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, DatabaseError, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import {
    backendPidOf,
    eventInsert,
    insertPublishedStandard,
    insertStandard,
    planInsert,
    sql,
    validPlan,
    waitForLockWait,
} from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T16 of docs/plans/2026-12-22-qc-no-destructive-test.md (N5; BR29, AC54, AB15). Rules: docs/modules/qc/special-test/data.md ->
// "Change 2026-12-22", Migration rules. The real migration.sql runs on scratch schemas that stop at the migration before it:
// copies of the tables as they were before 20261222090400_qc_special_test, then the real files of the sampling chain and of the
// special test. No other folder between them and this change names a removed part (a case reads each one; other branches add
// folders there), so the four tables of this change are the same as on a migrated database. Public tables are
// only read. Every fixture value is a bind parameter of the `sql` tag, and a run that crashed is cleaned by the first statement.
// - Main schema: rows without destructive data. The migration commits; the removed objects are gone, the kept ones still refuse,
//   and every other row is equal by value and by xmin (no row was written).
// - Guard schema: one build per AB15 case, with one guard count above 0. The migration is refused with the three counts, and
//   the schema and every row stay as they were. A last case proves that the lock comes before the guard.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_no_destructive_test_migration";
const GUARD_SCHEMA = "test_qc_no_destructive_test_migration_guard";
/** The migration of the other open branch (hotfix/qc-auto-sj-number, main #1079, folder kept on staging); this change must sort after it (plan, Dependencies). */
const LATEST_OTHER_BRANCH_MIGRATION = "20261222230000";
const SAMPLING_CHAIN = [
    "qc_sampling_standard",
    "qc_sampling_plan_published_standard",
    "qc_sampling_standard_simplify_enums",
    "qc_sampling_standard_simplify",
];
const SPECIAL_TEST_CHAIN = ["qc_special_test_event", "qc_special_test"];
const uuid = (tail: number): string => `6a2d9b4f-0000-4000-9000-${String(tail).padStart(12, "0")}`;

const INCOMING = uuid(1);
const INCOMING_ITEM = uuid(2);
const WAREHOUSE = "wh-qc-no-destructive-test";
const LOT_QTY = 1000;
/** n unit of "Uji Bocor" on a lot of 1.000 in the range 501–1.200 (special-test BR11 example). */
const SAMPLE = 13;
const HELD = LOT_QTY - SAMPLE;

/** The guard of the migration: check_violation, this rule name as CONSTRAINT and as the message prefix, then the three counts. */
const GUARD_RULE = "qc_no_destructive_test_guard";
type GuardCounts = { tests: number; issues: number; lots: number };
const guardRefusal = (counts: GuardCounts) => ({
    code: "23514",
    constraint: GUARD_RULE,
    message: expect.stringMatching(
        new RegExp(`^${GUARD_RULE}: destructive_tests=${counts.tests} special_test_issues=${counts.issues} special_sample_lots=${counts.lots}\\b`),
    ),
});

/** Every object that the migration drops (data.md -> Change 2026-12-22). */
const REMOVED = {
    columns: ["qc_decision_special_tests.destructive", "qc_issues.special_test_id", "qc_lots.special_sample_qty"],
    // A NOT NULL constraint has a name from PostgreSQL 18; it goes with its column.
    constraints: [
        "qc_decision_special_tests_destructive_check",
        "qc_decision_special_tests_destructive_not_null",
        "qc_issues_special_test_check",
        "qc_issues_special_test_fkey",
        "qc_lots_special_sample_qty_check",
        "qc_lots_special_sample_qty_not_null",
    ],
    indexes: ["qc_issues_special_test_id_key"],
    triggers: [
        "qc_issues_special_test_fixed_guard",
        "qc_issue_items_special_test_fixed_guard",
        "qc_decision_special_tests_issue_match",
        "qc_issues_special_test_match",
        "qc_issues_special_sample_balance",
        "qc_issue_items_special_test_match",
        "qc_issue_items_special_test_match_update",
        "qc_lots_special_sample_balance_insert",
        "qc_lots_special_sample_balance_update",
    ],
    functions: [
        "qc_issues_special_test_fixed_guard()",
        "qc_issue_items_special_test_fixed_guard()",
        "qc_decision_special_tests_assert_issue_match(uuid)",
        "qc_lots_assert_special_sample_balance(uuid)",
        "qc_decision_special_tests_issue_match_check()",
        "qc_issues_special_test_check()",
        "qc_issue_items_special_test_check()",
        "qc_lots_special_sample_balance_check()",
    ],
} as const;
/** The tables whose rows the migration must not write; key column and the removed column of each. */
const ROW_TABLES: ReadonlyArray<{ table: string; key: string; removed?: string }> = [
    { table: "qc_sampling_standards", key: "id" },
    { table: "qc_sampling_standard_events", key: "id" },
    { table: "qc_decisions", key: "id" },
    { table: "qc_decision_sampling_plans", key: "decision_id" },
    { table: "qc_decision_special_tests", key: "id", removed: "destructive" },
    { table: "qc_decision_defects", key: "id" },
    { table: "qc_lots", key: "id", removed: "special_sample_qty" },
    { table: "qc_issues", key: "id", removed: "special_test_id" },
    { table: "qc_issue_items", key: "id" },
];

/** A fixture statement: a constant text, or a `sql` query whose values are bind parameters, never SQL text (D04). */
type Statement = string | QueryConfig<unknown[]>;
type Refusal = { code: string; constraint: string | undefined; message: string } | null;
type SchemaFacts = {
    columns: string[];
    constraints: Record<string, string>;
    indexes: Record<string, string>;
    triggers: Record<string, string>;
    functions: Record<string, string>;
};

const client = new Client({ connectionString: env.DATABASE_URL });
const guardClient = new Client({ connectionString: env.DATABASE_URL });
/** The second session of the lock case. */
const other = new Client({ connectionString: env.DATABASE_URL });
let migrationSql = "";
let earlierStatusCheck = "";
let standardId = "";
let draftId = "";
/** Version 2: the Default Uji Khusus. Version 1 is the visual default, whose own archive guard answers first. */
let markedId = "";
let factsBefore: SchemaFacts;
let factsAfter: SchemaFacts;
let rowsBefore: unknown;
let rowsAfter: unknown;
let mainRun: Refusal;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc no destructive test migration test needs a _test database");
    // Connect first: afterAll ends the three clients, also after a failed read of the migration.
    await client.connect();
    await guardClient.connect();
    await other.connect();
    migrationSql = await readMigration("qc_no_destructive_test");

    earlierStatusCheck = await buildBefore(client, SCHEMA);
    ({ standardId, draftId, markedId } = await seedMain(client));
    factsBefore = await schemaFacts(client);
    rowsBefore = await rowsOf(client, { withoutRemoved: true });
    mainRun = await runMigration(client, migrationSql);
    factsAfter = await schemaFacts(client);
    rowsAfter = await rowsOf(client, { withoutRemoved: true });
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.query(`DROP SCHEMA IF EXISTS "${GUARD_SCHEMA}" CASCADE`);
    await client.end();
    await guardClient.end();
    await other.end();
});

function migrationFolders(): string[] {
    return readdirSync(MIGRATIONS).filter((candidate) => /^\d{14}_/.test(candidate)).sort();
}

function folderOf(name: string): string {
    const folder = migrationFolders().find((candidate) => new RegExp(`^\\d{14}_${name}$`).test(candidate));
    if (!folder) throw new Error(`the migration ${name} does not exist`);
    return folder;
}

async function readMigration(name: string): Promise<string> {
    return Bun.file(new URL(`${folderOf(name)}/migration.sql`, MIGRATIONS)).text();
}

/** The statements of a migration file without comments, with single spaces. A `;` inside a function body splits it too. */
const statementsOf = (text: string): string[] =>
    text
        .replace(/--.*$/gm, "")
        .split(";")
        .map((statement) => statement.replace(/\s+/g, " ").trim())
        .filter((statement) => statement.length > 0);

/**
 * A statement names a part that this migration removes or rewrites: a removed column, the name of a removed constraint, index,
 * trigger, or function, or qc_lots_quality_status_check, which it restores. An earlier change to that CHECK would be overwritten.
 * qc_decision_defects.special_test_id stays, so special_test_id counts only beside qc_issues.
 */
const namesRemovedPart = (statement: string): boolean => {
    const names = [
        ...REMOVED.constraints, ...REMOVED.indexes, ...REMOVED.triggers, ...REMOVED.functions.map((name) => name.replace(/\(.*$/, "")),
        "qc_lots_quality_status_check",
    ];
    return (
        /"destructive"|\bspecial_sample_qty\b/.test(statement) ||
        (/\bqc_issues\b/.test(statement) && /\bspecial_test_id\b/.test(statement)) ||
        names.some((name) => new RegExp(`\\b${name}\\b`).test(statement))
    );
};

/**
 * A new scratch schema at the migration before this change; `db` keeps it first on its search_path. The tables of
 * 20261222090400 are copied as they were before it, then the real files of the sampling chain and the special test run.
 * Returns the earlier text of qc_lots_quality_status_check (20261216094251_qc_lot_quality:199-204), as PostgreSQL prints it.
 */
async function buildBefore(db: Client, schema: string): Promise<string> {
    await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.query(`SET search_path TO "${schema}", public`);
    await db.query(`CREATE TABLE "qc_decisions" (LIKE public."qc_decisions" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await db.query(`CREATE TABLE "roles" (LIKE public."roles" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    for (const name of SAMPLING_CHAIN) await db.query(await readMigration(name));
    for (const table of ["qc_lots", "qc_issues", "qc_issue_items", "qc_decision_defects"]) {
        await db.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    }
    // IF EXISTS: the public tables hold these columns before this change and not after it. DROP COLUMN takes the CHECKs and
    // the index on the column with it; the status CHECK comes back with its earlier text either way.
    await db.query(`ALTER TABLE "qc_lots" DROP COLUMN IF EXISTS "special_sample_qty"`);
    await db.query(`ALTER TABLE "qc_lots" DROP CONSTRAINT IF EXISTS "qc_lots_quality_status_check"`);
    await db.query(`
        ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_quality_status_check" CHECK (
          "quality_status" IS NULL
          OR ("quality_status" = 'HOLD' AND "hold_qty" > 0)
          OR ("quality_status" = 'REJECT' AND "accepted_qty" > 0 AND "reject_qty" = "accepted_qty")
          OR ("quality_status" = 'RELEASE' AND "accepted_qty" > "hold_qty" + "reject_qty")
        )`);
    await db.query(`ALTER TABLE "qc_issues" DROP COLUMN IF EXISTS "special_test_id"`);
    await db.query(`ALTER TABLE "qc_decision_defects" DROP COLUMN IF EXISTS "special_test_id"`);
    const earlier = await statusCheckOf(db);
    // Two transactions, as prisma migrate deploy runs two folders: the enum value commits before the CHECK that names it.
    for (const name of SPECIAL_TEST_CHAIN) await db.query(await readMigration(name));
    return earlier;
}

async function statusCheckOf(db: Client): Promise<string> {
    const { rows } = await db.query<{ definition: string }>(`
        SELECT pg_get_constraintdef(c."oid") AS "definition" FROM pg_constraint c
         WHERE c."conrelid" = '"qc_lots"'::regclass AND c."conname" = 'qc_lots_quality_status_check'`);
    return rows[0]!.definition;
}

/** The objects of the scratch schema by name: columns of this change, constraints (not the trigger ones), indexes, triggers, functions. */
async function schemaFacts(db: Client): Promise<SchemaFacts> {
    const { rows } = await db.query<SchemaFacts>(`
        SELECT
          (SELECT coalesce(array_agg(t."relname" || '.' || a."attname" ORDER BY t."relname" || '.' || a."attname" COLLATE "C"), '{}')
             FROM pg_attribute a JOIN pg_class t ON t."oid" = a."attrelid"
            WHERE t."relnamespace" = current_schema()::regnamespace AND t."relkind" = 'r' AND NOT a."attisdropped"
              AND a."attname" IN ('destructive', 'special_test_id', 'special_sample_qty')) AS "columns",
          (SELECT coalesce(jsonb_object_agg(c."conname", pg_get_constraintdef(c."oid")), '{}')
             FROM pg_constraint c
            WHERE c."connamespace" = current_schema()::regnamespace AND c."contype" <> 't') AS "constraints",
          (SELECT coalesce(jsonb_object_agg(i."indexname", i."indexdef"), '{}')
             FROM pg_indexes i WHERE i."schemaname" = current_schema()) AS "indexes",
          (SELECT coalesce(jsonb_object_agg(g."tgname", g."tgrelid"::regclass::text || ' ' || g."tgenabled"::text || ' ' || pg_get_triggerdef(g."oid")), '{}')
             FROM pg_trigger g JOIN pg_class t ON t."oid" = g."tgrelid"
            WHERE t."relnamespace" = current_schema()::regnamespace AND NOT g."tgisinternal") AS "triggers",
          (SELECT coalesce(jsonb_object_agg(p."oid"::regprocedure::text, md5(p."prosrc")), '{}')
             FROM pg_proc p WHERE p."pronamespace" = current_schema()::regnamespace) AS "functions"`);
    return rows[0]!;
}

/** The facts that the migration must leave: `before` without the removed objects, and the status CHECK with its earlier text. */
function expectedAfter(before: SchemaFacts): SchemaFacts {
    const without = (record: Record<string, string>, names: readonly string[]) =>
        Object.fromEntries(Object.entries(record).filter(([name]) => !names.includes(name)));
    return {
        columns: before.columns.filter((column) => !(REMOVED.columns as readonly string[]).includes(column)),
        constraints: { ...without(before.constraints, REMOVED.constraints), qc_lots_quality_status_check: earlierStatusCheck },
        indexes: without(before.indexes, REMOVED.indexes),
        triggers: without(before.triggers, REMOVED.triggers),
        functions: without(before.functions, REMOVED.functions),
    };
}

/** Every row of the tables of this change, by key, with its xmin: a written row gets a new xmin. */
async function rowsOf(db: Client, options: { withoutRemoved: boolean }): Promise<unknown> {
    const parts = ROW_TABLES.map(({ table, key, removed }) => {
        const row = options.withoutRemoved && removed ? `to_jsonb(t) - '${removed}'` : "to_jsonb(t)";
        return `'${table}', (SELECT coalesce(jsonb_agg(jsonb_build_object('xmin', t."xmin"::text, 'row', ${row}) ORDER BY t."${key}"), '[]') FROM "${table}" t)`;
    });
    const { rows } = await db.query(`SELECT jsonb_build_object(${parts.join(", ")}) AS "rows"`);
    return rows[0];
}

const refusalOf = (error: unknown): Refusal => {
    if (!(error instanceof DatabaseError)) throw error;
    // A statement in an aborted transaction says nothing about its own rule (L480).
    if (error.code === "25P02") throw new Error(`the transaction was aborted before this statement: ${error.message}`);
    return { code: error.code ?? "unknown", constraint: error.constraint, message: error.message };
};

/** Runs the migration file as prisma migrate deploy does: one script that opens and commits its own transaction. */
async function runMigration(db: Client, text: string): Promise<Refusal> {
    try {
        await db.query(text);
        return null;
    } catch (error) {
        // The file opened the transaction; a refused statement leaves it aborted.
        await db.query("ROLLBACK");
        return refusalOf(error);
    }
}

/** Runs the statements in one transaction that always rolls back. Returns the first refusal, or null. */
async function probeIn(db: Client, ...statements: Statement[]): Promise<Refusal> {
    await db.query("BEGIN");
    try {
        for (const statement of statements) await db.query(statement);
        await db.query("SET CONSTRAINTS ALL IMMEDIATE");
        return null;
    } catch (error) {
        return refusalOf(error);
    } finally {
        await db.query("ROLLBACK");
    }
}

/** Runs the statements in one transaction and commits it. Returns the refusal, or null. */
async function commitOf(db: Client, ...statements: Statement[]): Promise<Refusal> {
    await db.query("BEGIN");
    try {
        for (const statement of statements) await db.query(statement);
        await db.query("COMMIT");
        return null;
    } catch (error) {
        await db.query("ROLLBACK");
        return refusalOf(error);
    }
}

const ruleRefusal = (code: string, constraint: string) => ({ code, constraint });
/** A guard trigger raises check_violation with the rule name as CONSTRAINT and as the message prefix. */
const guardOf = (rule: string) => ({ code: "23514", constraint: rule, message: expect.stringMatching(new RegExp(`^${rule}: `)) });

// ─── Fixture statements ─────────────────────────────────────────────────────────────────────────────

type CaseIds = { lot: string; decision: string; test: string; issue: string; item: string };
const caseIds = (): CaseIds => ({
    lot: crypto.randomUUID(), decision: crypto.randomUUID(), test: crypto.randomUUID(), issue: crypto.randomUUID(), item: crypto.randomUUID(),
});

type LotQuantities = { accepted?: number; good?: number; hold?: number; reject?: number; issued?: number; status?: "HOLD" | "REJECT" | "RELEASE" | null };
/** One lot without special_sample_qty, so the insert runs before and after the change. */
const lotInsert = (id: string, q: LotQuantities): Statement => sql`
    INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "item_id", "item_type", "qc_warehouse_id",
      "receipt_item_id", "received_qty", "accepted_qty", "good_qty", "hold_qty", "reject_qty", "issued_permanent_qty",
      "quality_status", "stock_place", "updated_at")
    VALUES (${id}, ${`lot-${id}`}, ${`LOT-${id}`}, ${INCOMING}, ${INCOMING_ITEM}, 'poi', 'item', 'FG', ${WAREHOUSE}, ${`ri-${id}`},
            ${q.accepted ?? LOT_QTY}, ${q.accepted ?? LOT_QTY}, ${q.good ?? 0}, ${q.hold ?? 0}, ${q.reject ?? 0}, ${q.issued ?? 0},
            ${q.status ?? null}, 'QC_WAREHOUSE', '2026-12-21')`;
/** A lot that holds 13 destroyed units in special_sample_qty: a Hold of 987 after a destructive test. Before the change only. */
const lotWithSamplesInsert = (id: string): Statement => sql`
    INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "item_id", "item_type", "qc_warehouse_id",
      "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "issued_permanent_qty", "special_sample_qty",
      "quality_status", "stock_place", "updated_at")
    VALUES (${id}, ${`lot-${id}`}, ${`LOT-${id}`}, ${INCOMING}, ${INCOMING_ITEM}, 'poi', 'item', 'FG', ${WAREHOUSE}, ${`ri-${id}`},
            ${LOT_QTY}, ${LOT_QTY}, ${HELD}, ${SAMPLE}, ${SAMPLE}, 'HOLD', 'QC_WAREHOUSE', '2026-12-21')`;
const lotSet = (id: string, q: Required<Pick<LotQuantities, "hold" | "reject" | "issued" | "status">>): Statement => sql`
    UPDATE "qc_lots" SET "hold_qty" = ${q.hold}, "reject_qty" = ${q.reject}, "issued_permanent_qty" = ${q.issued}, "quality_status" = ${q.status}
     WHERE "id" = ${id}`;
/** Before the change: the post of a destructive test also writes special_sample_qty. */
const lotSetWithSamples = (id: string): Statement => sql`
    UPDATE "qc_lots" SET "hold_qty" = ${HELD}, "issued_permanent_qty" = ${SAMPLE}, "special_sample_qty" = ${SAMPLE}, "quality_status" = 'HOLD'
     WHERE "id" = ${id}`;

/** A Hold of the lot: held 987, with a BA number. */
const decisionInsert = (ids: Pick<CaseIds, "decision" | "lot">): Statement => sql`
    INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "result", "defect_qty",
      "recommendation", "held_qty", "ba_number", "occurred_on", "created_by", "created_by_id")
    VALUES (${ids.decision}, ${`qcd-${ids.decision}`}, ${INCOMING}, ${ids.lot}, 0, 0, 'HOLD', 1, 'HOLD', ${HELD},
            ${`BA-${ids.decision.slice(-12)}`}, '2026-12-21', 'qc-staff@test.local', 'qc-staff')`;

type SpecialTestInput = { position?: number; name?: string; defectQty?: number; standard?: string; fullInspectionReason?: "LIMIT" | null };
/** A special test as the table holds it before the change: `destructive` is required there. */
const specialTestBefore = (ids: Pick<CaseIds, "decision" | "test">, standard: string, destructive: boolean, input: SpecialTestInput = {}): Statement => sql`
    INSERT INTO "qc_decision_special_tests" ("id", "decision_id", "position", "name", "destructive", "defect_qty", "recommendation",
      "standard_id", "level", "lot_min", "lot_max", "lot_qty", "cell_sample_size", "cell_ac", "sample_size", "ac",
      "full_inspection_reason", "chosen_reason", "was_default")
    VALUES (${ids.test}, ${ids.decision}, ${input.position ?? 1}, ${input.name ?? "Uji Bocor"}, ${destructive}, ${input.defectQty ?? 1}, 'HOLD',
            ${standard}, 'II', 501, 1200, ${LOT_QTY}, ${SAMPLE}, 0, ${SAMPLE}, 0, NULL, NULL, true)`;
/** A special test after the change: the same columns without `destructive`. */
const specialTestAfter = (ids: Pick<CaseIds, "decision" | "test">, input: SpecialTestInput = {}): Statement => sql`
    INSERT INTO "qc_decision_special_tests" ("id", "decision_id", "position", "name", "defect_qty", "recommendation",
      "standard_id", "level", "lot_min", "lot_max", "lot_qty", "cell_sample_size", "cell_ac", "sample_size", "ac",
      "full_inspection_reason", "chosen_reason", "was_default")
    VALUES (${ids.test}, ${ids.decision}, ${input.position ?? 3}, ${input.name ?? "Uji Tekan Ulang"}, ${input.defectQty ?? 1}, 'HOLD',
            ${input.standard ?? standardId}, 'II', 501, 1200, ${LOT_QTY}, ${SAMPLE}, 0, ${SAMPLE}, 0,
            ${input.fullInspectionReason ?? null}, NULL, true)`;
/** One baris issue; `specialTest` null is a line of the visual test. */
const defectInsert = (decision: string, position: number, specialTest: string | null): Statement => sql`
    INSERT INTO "qc_decision_defects" ("id", "decision_id", "position", "source", "defect_qty", "reason", "special_test_id")
    VALUES (${crypto.randomUUID()}, ${decision}, ${position}, 'SAMPLE', 1, 'Bocor di tutup', ${specialTest})`;
/** A plain sampling CONSUMPTION of the decision: it names no special test, so it runs before and after the change. */
const plainIssueInsert = (ids: Pick<CaseIds, "issue" | "decision">): Statement => sql`
    INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "status", "qc_warehouse_id", "occurred_on",
      "recipient_name", "reason", "created_by", "created_by_id", "decision_id", "updated_at")
    VALUES (${ids.issue}, ${`qcg-${ids.issue}`}, ${`QCG-${ids.issue.slice(-12)}`}, 'CONSUMPTION', 'SAMPLING', 'POSTED', ${WAREHOUSE},
            '2026-12-21', 'Lab QC', 'Sampel lab', 'qc-staff@test.local', 'qc-staff', ${ids.decision}, '2026-12-21 03:00:00')`;
/** The Goods Issue of the destroyed units of a test. Before the change only. */
const testIssueInsert = (ids: Pick<CaseIds, "issue" | "decision" | "test">): Statement => sql`
    INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "status", "qc_warehouse_id", "occurred_on",
      "recipient_name", "reason", "created_by", "created_by_id", "decision_id", "special_test_id", "updated_at")
    VALUES (${ids.issue}, ${`qcg-${ids.issue}`}, ${`QCG-${ids.issue.slice(-12)}`}, 'CONSUMPTION', 'SAMPLING', 'POSTED', ${WAREHOUSE},
            '2026-12-21', 'Lab QC', 'Uji Bocor', 'qc-staff@test.local', 'qc-staff', ${ids.decision}, ${ids.test}, '2026-12-21 03:00:00')`;
const itemInsert = (ids: Pick<CaseIds, "issue" | "lot" | "item">, qty = SAMPLE): Statement => sql`
    INSERT INTO "qc_issue_items" ("id", "slug", "issue_id", "lot_id", "qc_warehouse_id", "source_condition", "issued_qty", "updated_at")
    VALUES (${ids.item}, ${`qcgi-${ids.item}`}, ${ids.issue}, ${ids.lot}, ${WAREHOUSE}, 'HOLD', ${qty}, '2026-12-21 03:00:00')`;
const reversal = (issue: string): Statement => sql`
    UPDATE "qc_issues" SET "status" = 'REVERSED', "reversed_by" = 'qc-staff@test.local', "reversed_at" = '2026-12-21 04:00:00',
           "reverse_reason" = 'Salah input', "version" = "version" + 1
     WHERE "id" = ${issue}`;
const setMark = (id: string, marked = true): Statement => sql`UPDATE "qc_sampling_standards" SET "is_special_default" = ${marked} WHERE "id" = ${id}`;
const specialDefaultEvent = (standard: { id: string; slug: string }, before: object | null): Statement => sql`
    INSERT INTO "qc_sampling_standard_events" ("id", "event_type", "standard_id", "standard_slug", "actor_id", "actor_email",
      "idempotency_scope", "idempotency_key", "request_hash", "before_state", "after_state", "result")
    VALUES (${crypto.randomUUID()}, 'SPECIAL_DEFAULT_SET', ${standard.id}, ${standard.slug}, 'kepala-qc', 'kepala-qc@test.local',
            'QC_SAMPLING_STANDARD_SPECIAL_DEFAULT:kepala-qc', ${crypto.randomUUID()}, ${"c".repeat(64)},
            ${before === null ? null : JSON.stringify(before)}, ${JSON.stringify({ slug: standard.slug })}, ${JSON.stringify({ slug: standard.slug })})`;

/** The ids of the main rows, which the kept-object cases reuse. */
const MAIN = {
    lotOpen: uuid(11), lotReject: uuid(12), lotRelease: uuid(13), decision: uuid(14), otherDecision: uuid(15),
    bocor: uuid(16), tekan: uuid(17), plainIssue: uuid(18), plainItem: uuid(19), reversedIssue: uuid(20), reversedItem: uuid(21),
};

/**
 * Rows without destructive data (AC54): the Default Uji Khusus on version 1 and its event, a check with its visual plan, two
 * special tests that are not destructive with their baris issue, a REJECT, a RELEASE, and an open lot, a posted and a reversed
 * plain sampling Goods Issue. All of it commits with every guard of 20261222090400 on.
 */
async function seedMain(db: Client): Promise<{ standardId: string; draftId: string; markedId: string }> {
    const published = await insertPublishedStandard(db, 1, { slug: "qcs-main-1" });
    const marked = await insertPublishedStandard(db, 2, { slug: "qcs-main-2" });
    const draft = await insertStandard(db, { slug: "qcs-main-draft" });
    await db.query(eventInsert({ standard: published, event_type: "PUBLISHED", before_state: { status: "DRAFT" }, after_state: { status: "PUBLISHED" } }));
    const seeded = await commitOf(
        db,
        setMark(marked.id),
        specialDefaultEvent(marked, { slug: null }),
        lotInsert(MAIN.lotOpen, { hold: HELD, issued: SAMPLE, status: "HOLD" }),
        lotInsert(MAIN.lotReject, { accepted: 100, reject: 100, status: "REJECT" }),
        lotInsert(MAIN.lotRelease, { accepted: 100, good: 90, reject: 10, status: "RELEASE" }),
        decisionInsert({ decision: MAIN.decision, lot: MAIN.lotOpen }),
        decisionInsert({ decision: MAIN.otherDecision, lot: MAIN.lotRelease }),
        planInsert(MAIN.decision, validPlan(published.id)),
        specialTestBefore({ decision: MAIN.decision, test: MAIN.bocor }, published.id, false),
        specialTestBefore({ decision: MAIN.decision, test: MAIN.tekan }, published.id, false, { position: 2, name: "Uji Tekan", defectQty: 0 }),
        defectInsert(MAIN.decision, 1, null),
        defectInsert(MAIN.decision, 2, MAIN.bocor),
        plainIssueInsert({ issue: MAIN.plainIssue, decision: MAIN.decision }),
        itemInsert({ issue: MAIN.plainIssue, lot: MAIN.lotOpen, item: MAIN.plainItem }),
        plainIssueInsert({ issue: MAIN.reversedIssue, decision: MAIN.decision }),
        itemInsert({ issue: MAIN.reversedIssue, lot: MAIN.lotOpen, item: MAIN.reversedItem }, 5),
    );
    if (seeded) throw new Error(`the main rows did not commit: ${seeded.message}`);
    const reversed = await commitOf(db, reversal(MAIN.reversedIssue));
    if (reversed) throw new Error(`the reversal did not commit: ${reversed.message}`);
    return { standardId: published.id, draftId: draft.id, markedId: marked.id };
}

// ─── The migration file ─────────────────────────────────────────────────────────────────────────────

describe("BR29 the migration file", () => {
    test("its folder sorts after 20261222230000 of the other open branch", () => {
        expect(folderOf("qc_no_destructive_test").slice(0, 14) > LATEST_OTHER_BRANCH_MIGRATION).toBe(true);
    });

    // Back-merge BR11: the repair of the delivery note names must run after this change, so it sorts after it.
    test("its folder sorts before the repair folder of the delivery note names", () => {
        expect(folderOf("qc_no_destructive_test") < folderOf("qc_internal_delivery_note_repair")).toBe(true);
    });

    test("the harness stops at the folder before it: no other folder between 20261222090400 and it names a removed part", async () => {
        const folders = migrationFolders();
        const between = folders.slice(folders.indexOf(folderOf("qc_special_test")) + 1, folders.indexOf(folderOf("qc_no_destructive_test")));

        expect(between.length).toBeGreaterThan(0);
        const named = [];
        for (const folder of between) {
            const text = await Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text();
            for (const statement of statementsOf(text)) if (namesRemovedPart(statement)) named.push(`${folder}: ${statement.slice(0, 120)}`);
        }
        expect(named).toEqual([]);
    });

    test("its first statement after BEGIN locks qc_lots, qc_decision_special_tests, qc_issues, qc_issue_items in ACCESS EXCLUSIVE mode", () => {
        const [begin, lock] = statementsOf(migrationSql);

        expect(begin).toMatch(/^BEGIN$/i);
        expect(lock).toMatch(/^LOCK TABLE "qc_lots", "qc_decision_special_tests", "qc_issues", "qc_issue_items" IN ACCESS EXCLUSIVE MODE$/i);
    });

    test("it uses no CASCADE and writes no row: no INSERT, UPDATE, or DELETE", () => {
        const text = statementsOf(migrationSql).join(";\n");

        expect(text).not.toMatch(/\bCASCADE\b/i);
        expect(text).not.toMatch(/\bINSERT\s+INTO\b|\bUPDATE\s+"?\w+"?\s+SET\b|\bDELETE\s+FROM\b/i);
    });
});

// ─── AC54: a database without destructive data ─────────────────────────────────────────────────────

describe("AC54 on a database without destructive data the migration commits", () => {
    test("AC54 the migration commits", () => {
        expect(mainRun).toBeNull();
    });

    test("AC54 the three columns are gone; qc_decision_defects.special_test_id stays", () => {
        expect(factsBefore.columns).toEqual([...REMOVED.columns, "qc_decision_defects.special_test_id"].sort());
        expect(factsAfter.columns).toEqual(["qc_decision_defects.special_test_id"]);
    });

    test("AC54 no trigger, function, constraint, or index of the removed parts is left", () => {
        for (const trigger of REMOVED.triggers) expect(factsBefore.triggers).toHaveProperty(trigger);
        for (const name of REMOVED.functions) expect(factsBefore.functions).toHaveProperty([name]);
        for (const name of REMOVED.indexes) expect(factsBefore.indexes).toHaveProperty(name);
        for (const name of ["qc_decision_special_tests_destructive_check", "qc_issues_special_test_check", "qc_issues_special_test_fkey", "qc_lots_special_sample_qty_check"]) {
            expect(factsBefore.constraints).toHaveProperty(name);
        }

        // The scratch schema name holds "destructive", so the scan reads each text without it.
        const left = (record: Record<string, string>) =>
            Object.entries(record).filter(([name, text]) =>
                /destructive|special_sample|qc_issues_special_test|special_test_(fixed|match)/.test(`${name} ${text.replaceAll(`${SCHEMA}.`, "")}`),
            );
        expect(left(factsAfter.triggers)).toEqual([]);
        expect(left(factsAfter.constraints)).toEqual([]);
        expect(left(factsAfter.indexes)).toEqual([]);
        expect(Object.keys(factsAfter.functions).filter((name) => (REMOVED.functions as readonly string[]).includes(name))).toEqual([]);
    });

    test("AC54 every other object stays as it was; qc_lots_quality_status_check has its earlier text", () => {
        expect(factsBefore.constraints.qc_lots_quality_status_check).toContain("special_sample_qty");
        expect(earlierStatusCheck).toContain("(reject_qty = accepted_qty)");

        expect(factsAfter).toEqual(expectedAfter(factsBefore));
    });

    test("AC54 every other row and every special test stay the same, by value and by xmin (no row was written)", () => {
        expect(rowsAfter).toEqual(rowsBefore);
    });

    test("AC54 a check with a special test, a sampling Goods Issue, and its lot write commit after the migration", async () => {
        const ids = caseIds();

        const written = await commitOf(
            client,
            lotInsert(ids.lot, { hold: LOT_QTY, status: "HOLD" }),
            decisionInsert(ids),
            specialTestAfter(ids, { position: 1, name: "Uji Bocor" }),
            defectInsert(ids.decision, 1, ids.test),
            plainIssueInsert(ids),
            itemInsert(ids),
            lotSet(ids.lot, { hold: HELD, reject: 0, issued: SAMPLE, status: "HOLD" }),
            reversal(ids.issue),
        );

        expect(written).toBeNull();
    });
});

describe("AC54 every kept object still refuses after the migration", () => {
    // Built at the call: the describe body runs before beforeAll sets the ids of the versions.
    const cases: Array<{ name: string; statements: () => Statement[]; refusal: object; off: string }> = [
        {
            name: "the frozen guard refuses an update of a special test",
            statements: () => [sql`UPDATE "qc_decision_special_tests" SET "name" = 'Uji Bocor 2' WHERE "id" = ${MAIN.bocor}`],
            refusal: guardOf("qc_decision_special_tests_frozen"),
            off: `ALTER TABLE "qc_decision_special_tests" DISABLE TRIGGER "qc_decision_special_tests_frozen_guard"`,
        },
        {
            name: "the published-standard guard refuses a test on a draft version",
            statements: () => [specialTestAfter({ decision: MAIN.decision, test: crypto.randomUUID() }, { standard: draftId })],
            refusal: guardOf("qc_decision_special_tests_published_standard"),
            off: `ALTER TABLE "qc_decision_special_tests" DISABLE TRIGGER "qc_decision_special_tests_published_standard_guard"`,
        },
        {
            name: "the name key refuses '  uji BOCOR ' beside 'Uji Bocor' in one check",
            statements: () => [specialTestAfter({ decision: MAIN.decision, test: crypto.randomUUID() }, { name: "  uji BOCOR " })],
            refusal: ruleRefusal("23505", "qc_decision_special_tests_name_key"),
            off: `DROP INDEX "qc_decision_special_tests_name_key"`,
        },
        {
            name: "the position CHECK refuses a fourth test",
            statements: () => [specialTestAfter({ decision: MAIN.decision, test: crypto.randomUUID() }, { position: 4 })],
            refusal: ruleRefusal("23514", "qc_decision_special_tests_position_check"),
            off: `ALTER TABLE "qc_decision_special_tests" DROP CONSTRAINT "qc_decision_special_tests_position_check"`,
        },
        {
            name: "the defect_qty CHECK refuses 14 issues in n unit 13",
            statements: () => [specialTestAfter({ decision: MAIN.decision, test: crypto.randomUUID() }, { defectQty: SAMPLE + 1 })],
            refusal: ruleRefusal("23514", "qc_decision_special_tests_defect_qty_check"),
            off: `ALTER TABLE "qc_decision_special_tests" DROP CONSTRAINT "qc_decision_special_tests_defect_qty_check"`,
        },
        {
            name: "the plan CHECK refuses a full-inspection reason on a sample smaller than the lot",
            statements: () => [specialTestAfter({ decision: MAIN.decision, test: crypto.randomUUID() }, { fullInspectionReason: "LIMIT" })],
            refusal: ruleRefusal("23514", "qc_decision_special_tests_full_inspection_reason_check"),
            off: `ALTER TABLE "qc_decision_special_tests" DROP CONSTRAINT "qc_decision_special_tests_full_inspection_reason_check"`,
        },
        {
            name: "the composite foreign key refuses a baris issue of a test on another check",
            statements: () => [defectInsert(MAIN.otherDecision, 1, MAIN.bocor)],
            refusal: ruleRefusal("23503", "qc_decision_defects_special_test_fkey"),
            off: `ALTER TABLE "qc_decision_defects" DROP CONSTRAINT "qc_decision_defects_special_test_fkey"`,
        },
        {
            name: "the Default Uji Khusus key refuses a second mark",
            statements: () => [setMark(standardId)],
            refusal: ruleRefusal("23505", "qc_sampling_standards_one_special_default_key"),
            off: `DROP INDEX "qc_sampling_standards_one_special_default_key"`,
        },
        {
            name: "the published CHECK refuses the mark on a draft",
            statements: () => [setMark(markedId, false), setMark(draftId)],
            refusal: ruleRefusal("23514", "qc_sampling_standards_special_default_published_check"),
            off: `ALTER TABLE "qc_sampling_standards" DROP CONSTRAINT "qc_sampling_standards_special_default_published_check"`,
        },
        {
            // The same statement clears the mark, so without the guard the published CHECK lets the archive pass.
            name: "the state guard refuses an archive of the marked version that clears the mark",
            statements: () => [sql`UPDATE "qc_sampling_standards" SET "is_special_default" = false, "status" = 'ARCHIVED' WHERE "id" = ${markedId}`],
            refusal: guardOf("qc_sampling_standards_special_default_archive"),
            off: `ALTER TABLE "qc_sampling_standards" DISABLE TRIGGER "qc_sampling_standards_state_guard"`,
        },
        {
            name: "the event states CHECK refuses SPECIAL_DEFAULT_SET without before_state",
            statements: () => [specialDefaultEvent({ id: markedId, slug: "qcs-main-2" }, null)],
            refusal: ruleRefusal("23514", "qc_sampling_standard_events_states_check"),
            off: `ALTER TABLE "qc_sampling_standard_events" DROP CONSTRAINT "qc_sampling_standard_events_states_check"`,
        },
        {
            name: "the restored status CHECK refuses REJECT 987 of 1.000",
            statements: () => [lotSet(MAIN.lotOpen, { hold: SAMPLE, reject: HELD, issued: 0, status: "REJECT" })],
            refusal: ruleRefusal("23514", "qc_lots_quality_status_check"),
            off: `ALTER TABLE "qc_lots" DROP CONSTRAINT "qc_lots_quality_status_check"`,
        },
    ];

    for (const row of cases) {
        test(`AC54 ${row.name}`, async () => {
            expect(await probeIn(client, ...row.statements())).toMatchObject(row.refusal);
        });

        test(`AC54 RED: without it, the same statements pass; so the case above sees ${row.name.split(" refuses")[0]}`, async () => {
            expect(await probeIn(client, row.off, ...row.statements())).toBeNull();
        });
    }

    test("AC54 the restored status CHECK accepts REJECT 1.000 of 1.000", async () => {
        expect(await probeIn(client, lotSet(MAIN.lotOpen, { hold: 0, reject: LOT_QTY, issued: 0, status: "REJECT" }))).toBeNull();
    });
});

// ─── AB15: the guard ────────────────────────────────────────────────────────────────────────────────

/** The four tables of the guard, whose user triggers a seed turns off to write one forged count alone. */
const GUARDED_TABLES = ["qc_lots", "qc_decision_special_tests", "qc_issues", "qc_issue_items"];

/** A fresh guard schema with one published version; returns its id. */
async function buildGuardSchema(): Promise<string> {
    await buildBefore(guardClient, GUARD_SCHEMA);
    return (await insertPublishedStandard(guardClient, 1)).id;
}

/** Commits `statements` with the user triggers of the four tables off, so one count can exist without the others; then turns them on. */
async function seedForged(statements: Statement[]): Promise<void> {
    const triggers = (state: "DISABLE" | "ENABLE") => GUARDED_TABLES.map((table) => `ALTER TABLE "${table}" ${state} TRIGGER USER`);
    const seeded = await commitOf(guardClient, ...triggers("DISABLE"), ...statements, ...triggers("ENABLE"));
    if (seeded) throw new Error(`the forged rows did not commit: ${seeded.message}`);
}

describe("AB15 the migration stops before the first change when destructive data exists", () => {
    const cases: Array<{ name: string; counts: GuardCounts; seed: (ids: CaseIds, standard: string) => Promise<void> }> = [
        {
            name: "a destructive test",
            counts: { tests: 1, issues: 0, lots: 0 },
            seed: (ids, standard) => seedForged([decisionInsert(ids), specialTestBefore(ids, standard, true)]),
        },
        {
            name: "a REVERSED Goods Issue of a test",
            counts: { tests: 0, issues: 1, lots: 0 },
            seed: (ids, standard) =>
                seedForged([
                    lotInsert(ids.lot, { hold: LOT_QTY, status: "HOLD" }),
                    decisionInsert(ids),
                    specialTestBefore(ids, standard, false),
                    testIssueInsert(ids),
                    itemInsert(ids),
                    reversal(ids.issue),
                ]),
        },
        {
            name: "a lot with special_sample_qty above 0",
            counts: { tests: 0, issues: 0, lots: 1 },
            seed: (ids) => seedForged([lotWithSamplesInsert(ids.lot)]),
        },
        {
            name: "a posted destructive test, committed with every guard on",
            counts: { tests: 1, issues: 1, lots: 1 },
            seed: async (ids, standard) => {
                const posted = await commitOf(
                    guardClient,
                    lotInsert(ids.lot, { hold: LOT_QTY, status: "HOLD" }),
                    decisionInsert(ids),
                    specialTestBefore(ids, standard, true),
                    testIssueInsert(ids),
                    itemInsert(ids),
                    lotSetWithSamples(ids.lot),
                );
                if (posted) throw new Error(`the post did not commit: ${posted.message}`);
            },
        },
    ];

    for (const row of cases) {
        test(`AB15 ${row.name}: refused with the counts ${row.counts.tests}, ${row.counts.issues}, ${row.counts.lots}; nothing changes`, async () => {
            const ids = caseIds();
            const standard = await buildGuardSchema();
            await row.seed(ids, standard);
            const facts = await schemaFacts(guardClient);
            const rows = await rowsOf(guardClient, { withoutRemoved: false });

            expect(await runMigration(guardClient, migrationSql)).toMatchObject(guardRefusal(row.counts));
            expect(await schemaFacts(guardClient)).toEqual(facts);
            expect(await rowsOf(guardClient, { withoutRemoved: false })).toEqual(rows);
        });
    }

    test("AB15 a lot write that commits while the migration waits on its lock is counted: refused, and the lot keeps its units", async () => {
        const ids = caseIds();
        await buildGuardSchema();
        // The balance trigger would refuse the forged lot at its commit; it stays off for this case.
        expect(await commitOf(guardClient, `ALTER TABLE "qc_lots" DISABLE TRIGGER USER`)).toBeNull();
        const facts = await schemaFacts(guardClient);
        const migrationPid = await backendPidOf(guardClient);
        await other.query(`SET search_path TO "${GUARD_SCHEMA}", public`);
        await other.query("BEGIN");
        await other.query(lotWithSamplesInsert(ids.lot));

        const running = runMigration(guardClient, migrationSql);
        await waitForLockWait(other, (wait) => wait.pid === migrationPid && wait.relation === "qc_lots", "the migration waits for the open lot write");
        await other.query("COMMIT");

        expect(await running).toMatchObject(guardRefusal({ tests: 0, issues: 0, lots: 1 }));
        expect(await schemaFacts(guardClient)).toEqual(facts);
        const { rows } = await guardClient.query(sql`SELECT "special_sample_qty"::text AS "special" FROM "qc_lots" WHERE "id" = ${ids.lot}`);
        expect(rows).toEqual([{ special: "13.00" }]);
    });
});
