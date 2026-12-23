import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, DatabaseError, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import {
    eventInsert,
    insertMatrix,
    insertPublishedStandard,
    insertStandard,
    ISO_BOUNDS,
    planInsert,
    publishUpdate,
    sql,
    validPlan,
} from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T10 of docs/plans/2026-12-21-qc-special-test.md (note N11; L120, L483). The two real folders of the change run on scratch
// schemas that hold the tables as they were before them, as qc-sampling-standard.migration.test.ts and
// qc-lot-batch-changes.migration.test.ts do. The sampling tables come from their own four migrations (their types, guards, and
// event states CHECK); qc_lots, qc_issues, qc_issue_items, and qc_decision_defects are copies of the migrated tables minus the
// objects of 20261222090400. Public tables are only read. Every fixture value is a bind parameter of the `sql` tag, and a run
// that crashed is cleaned by the first statement.
// History: 20261223090000_qc_no_destructive_test (BR29) later removes the destructive test, its Goods Issue link,
// special_sample_qty, and their triggers. The BR11, BR22, BR23, and AB12 cases below prove the historical 20261221152205 file
// on its own scratch schema; qc-no-destructive-test.migration.test.ts proves the removal.
// - Main schema: old rows before the change prove the data migration and the order of the two folders. Each AB12 case then runs
//   on the migrated schema and is refused at the commit, by the name of its deferred rule (special-test data.md -> Data rules).
// - RED schema: the same build; for each AB12 case the function of that one rule gets an empty body, and the same forged
//   writes commit. A trigger here serves both rules (a Goods Issue insert runs the match and the balance), so N11's
//   "ALTER TABLE ... DISABLE TRIGGER" would switch off both; the empty function switches off exactly one.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_special_test_migration";
const RED_SCHEMA = "test_qc_special_test_migration_red";
const SAMPLING_CHAIN = [
    "qc_sampling_standard",
    "qc_sampling_plan_published_standard",
    "qc_sampling_standard_simplify_enums",
    "qc_sampling_standard_simplify",
];
const uuid = (tail: number): string => `5e7c1d2a-0000-4000-9000-${String(tail).padStart(12, "0")}`;

const INCOMING = uuid(1);
const INCOMING_ITEM = uuid(2);
const WAREHOUSE = "wh-qc-special-test";
const OLD = { decision: uuid(11), lotReject: uuid(12), lotRelease: uuid(13), lotOpen: uuid(14), issue: uuid(15), defect: uuid(16) };

// The balance bounds of BR11 and BR22 of docs/modules/qc/special-test/README.md on a lot of 1.000 units: the destructive test
// "Uji Bocor" destroys n unit 13 at a Hold, so the Hold keeps 987 (1.000 − 13) and the Goods Issue carries 13
// (issued_permanent_qty, as every CONSUMPTION). "Tolak seluruh lot" then rejects 987, and the REJECT branch holds: 987 + 13 = 1.000.
// The rows carry only what the constraints read (no visual lines, no photos); the full AC32 and AC41 scenarios are service tests.
const LOT_QTY = 1000;
const DESTROYED = 13;
const HELD = LOT_QTY - DESTROYED;

const RULE = {
    match: "qc_decision_special_tests_issue_match",
    balance: "qc_lots_special_sample_balance",
    lotStatus: "qc_lots_quality_status_check",
    nameKey: "qc_decision_special_tests_name_key",
    frozen: "qc_decision_special_tests_frozen",
    specialDefaultArchive: "qc_sampling_standards_special_default_archive",
    specialDefaultKey: "qc_sampling_standards_one_special_default_key",
    eventStates: "qc_sampling_standard_events_states_check",
} as const;
/** The function that holds each deferred rule, with the name of its one parameter (CREATE OR REPLACE keeps the name). */
const RULE_FUNCTION = {
    match: { name: "qc_decision_special_tests_assert_issue_match", parameter: "p_test_id" },
    balance: { name: "qc_lots_assert_special_sample_balance", parameter: "p_lot_id" },
} as const;
type DeferredRule = keyof typeof RULE_FUNCTION;

/** A fixture statement: a constant text, or a `sql` query whose values are bind parameters, never SQL text (D04). */
type Statement = string | QueryConfig<unknown[]>;
type Refusal = { phase: "statement" | "commit"; code: string; constraint: string | undefined; message: string } | null;
type SchemaFacts = { special_tests_table: boolean; special_sample_qty_column: boolean; event_types: string[] };

const client = new Client({ connectionString: env.DATABASE_URL });
const red = new Client({ connectionString: env.DATABASE_URL });
let standardId = "";
let oldDraftId = "";
let redStandardId = "";
let oldRowsBefore: unknown;
let factsBefore: SchemaFacts;
let precheck: { mainFirst: Refusal; oneTransaction: Refusal; eventBefore: Refusal };

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc special test migration test needs a _test database");
    const enumFolder = await readMigration("qc_special_test_event");
    const mainFolder = await readMigration("qc_special_test");
    await client.connect();
    await red.connect();

    await buildBefore(client, SCHEMA);
    standardId = await insertOldRows();
    oldRowsBefore = await oldRows();
    // Each refused run rolls back whole, so the committed run below starts from the same rows.
    precheck = {
        mainFirst: await refusalOfFile(mainFolder),
        oneTransaction: await refusalOfFile(enumFolder, mainFolder),
        eventBefore: await probeIn(client, specialDefaultEvent({ before: { slug: null }, after: { slug: "qcs-old-1" } })),
    };
    factsBefore = await schemaFacts(client);
    // Two transactions, as prisma migrate deploy runs two folders: the enum value commits before the CHECK that names it.
    await client.query(enumFolder);
    await client.query(mainFolder);

    await buildBefore(red, RED_SCHEMA);
    await red.query(enumFolder);
    await red.query(mainFolder);
    redStandardId = (await insertPublishedStandard(red, 1)).id;
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await red.query(`DROP SCHEMA IF EXISTS "${RED_SCHEMA}" CASCADE`);
    await client.end();
    await red.end();
});

async function readMigration(name: string): Promise<string> {
    const folder = readdirSync(MIGRATIONS).find((candidate) => new RegExp(`^\\d{14}_${name}$`).test(candidate));
    if (!folder) throw new Error(`the migration ${name} does not exist`);
    return Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text();
}

/** A new scratch schema with the tables of the two folders as they were before them; `db` keeps it first on its search_path. */
async function buildBefore(db: Client, schema: string): Promise<void> {
    await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.query(`SET search_path TO "${schema}", public`);
    // The sampling migrations create their own types in the scratch schema, and need a qc_decisions key and roles.
    await db.query(`CREATE TABLE "qc_decisions" (LIKE public."qc_decisions" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await db.query(`CREATE TABLE "roles" (LIKE public."roles" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    for (const name of SAMPLING_CHAIN) await db.query(await readMigration(name));
    for (const table of ["qc_lots", "qc_issues", "qc_issue_items", "qc_decision_defects"]) {
        await db.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    }
    // DROP COLUMN takes the CHECKs and the index on that column with it; the REJECT branch of
    // 20261216094251_qc_lot_quality:199-204 comes back, so the main folder finds the constraint that it replaces.
    // IF EXISTS: 20261223090000_qc_no_destructive_test removed the columns from the public tables and restored that CHECK there.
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
    await db.query(`ALTER TABLE "qc_decision_defects" DROP COLUMN "special_test_id"`);
}

/** Rows written before the change: two versions, an event, a decision with its plan and baris cacat, three lots, a Goods Issue. */
async function insertOldRows(): Promise<string> {
    const published = await insertPublishedStandard(client, 1, { slug: "qcs-old-1" });
    oldDraftId = (await insertStandard(client, { slug: "qcs-old-draft" })).id;
    await client.query(eventInsert({ standard: published, event_type: "PUBLISHED", before_state: { status: "DRAFT" }, after_state: { status: "PUBLISHED" } }));
    await client.query(sql`
        INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "reason", "posting_group_id",
          "occurred_on", "created_by", "created_by_id", "created_at")
        VALUES (${OLD.decision}, 'qcd-old', ${INCOMING}, ${OLD.lotRelease}, 90, 10, 'Rusak di kemasan', ${uuid(17)}, '2026-12-01',
                'qc-staff@test.local', 'qc-staff', '2026-12-01 03:00:00')`);
    await client.query(planInsert(OLD.decision, validPlan(published.id)));
    await client.query(sql`
        INSERT INTO "qc_decision_defects" ("id", "decision_id", "position", "source", "defect_qty", "reason")
        VALUES (${OLD.defect}, ${OLD.decision}, 1, 'SAMPLE', 10, 'Rusak di kemasan')`);
    await client.query(lotInsert(OLD.lotReject, { accepted: 100, reject: 100, status: "REJECT" }));
    await client.query(lotInsert(OLD.lotRelease, { accepted: 100, good: 90, reject: 10, status: "RELEASE" }));
    await client.query(lotInsert(OLD.lotOpen, { hold: 995, issued: 5 }));
    // A plain sampling Goods Issue of an old decision: decision_id existed before the change, special_test_id did not.
    await client.query(sql`
        INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "status", "qc_warehouse_id", "occurred_on",
          "recipient_name", "reason", "created_by", "created_by_id", "decision_id", "created_at", "updated_at")
        VALUES (${OLD.issue}, 'qcg-old', 'QCG-OLD', 'CONSUMPTION', 'SAMPLING', 'POSTED', ${WAREHOUSE}, '2026-12-01', 'Lab QC',
                'Sampel lab', 'qc-staff@test.local', 'qc-staff', ${OLD.decision}, '2026-12-01 03:00:00', '2026-12-01 03:00:00')`);
    await client.query(itemInsert({ issue: OLD.issue, lot: OLD.lotOpen }, { id: uuid(18), qty: 5 }));
    return published.id;
}

/** Every old row, by table and id. The new columns are left out, so one read before and one after compare equal. */
async function oldRows(): Promise<unknown> {
    const { rows } = await client.query(`
        SELECT jsonb_build_object(
          'standards', (SELECT jsonb_agg(to_jsonb(t) - 'is_special_default' ORDER BY t."id") FROM "qc_sampling_standards" t),
          'events', (SELECT jsonb_agg(to_jsonb(t) ORDER BY t."id") FROM "qc_sampling_standard_events" t),
          'decisions', (SELECT jsonb_agg(to_jsonb(t) ORDER BY t."id") FROM "qc_decisions" t),
          'plans', (SELECT jsonb_agg(to_jsonb(t) ORDER BY t."decision_id") FROM "qc_decision_sampling_plans" t),
          'defects', (SELECT jsonb_agg(to_jsonb(t) - 'special_test_id' ORDER BY t."id") FROM "qc_decision_defects" t),
          'lots', (SELECT jsonb_agg(to_jsonb(t) - 'special_sample_qty' ORDER BY t."id") FROM "qc_lots" t),
          'issues', (SELECT jsonb_agg(to_jsonb(t) - 'special_test_id' ORDER BY t."id") FROM "qc_issues" t),
          'items', (SELECT jsonb_agg(to_jsonb(t) ORDER BY t."id") FROM "qc_issue_items" t)
        ) AS "rows"`);
    return rows[0];
}

async function schemaFacts(db: Client): Promise<SchemaFacts> {
    const { rows } = await db.query<SchemaFacts>(`
        SELECT to_regclass(format('%I.%I', current_schema(), 'qc_decision_special_tests')) IS NOT NULL AS "special_tests_table",
               EXISTS (SELECT 1 FROM pg_attribute WHERE "attrelid" = '"qc_lots"'::regclass AND "attname" = 'special_sample_qty'
                          AND NOT "attisdropped") AS "special_sample_qty_column",
               (SELECT array_agg("enumlabel"::text ORDER BY "enumsortorder") FROM pg_enum
                 WHERE "enumtypid" = '"QCSamplingStandardEventType"'::regtype) AS "event_types"`);
    return rows[0]!;
}

const refusalOf = (phase: "statement" | "commit", error: unknown): Refusal => {
    if (!(error instanceof DatabaseError)) throw error;
    // A statement in an aborted transaction says nothing about its own rule (L480).
    if (error.code === "25P02") throw new Error(`the transaction was aborted before this statement: ${error.message}`);
    return { phase, code: error.code ?? "unknown", constraint: error.constraint, message: error.message };
};

/** Runs one or more migration files in one transaction that always rolls back. Returns the refusal, or null. */
async function refusalOfFile(...files: string[]): Promise<Refusal> {
    await client.query("BEGIN");
    try {
        for (const file of files) await client.query(file);
        return null;
    } catch (error) {
        return refusalOf("statement", error);
    } finally {
        await client.query("ROLLBACK");
    }
}

/** Runs the statements in one transaction that always rolls back, so a deferred rule never runs. Returns the first refusal, or null. */
async function probeIn(db: Client, ...statements: Statement[]): Promise<Refusal> {
    await db.query("BEGIN");
    try {
        for (const statement of statements) await db.query(statement);
        return null;
    } catch (error) {
        return refusalOf("statement", error);
    } finally {
        await db.query("ROLLBACK");
    }
}

/** Runs the statements in one transaction and commits it: the deferred rules run at the COMMIT. Returns the refusal, or null. */
async function commitOf(db: Client, ...statements: Statement[]): Promise<Refusal> {
    await db.query("BEGIN");
    for (const statement of statements) {
        try {
            await db.query(statement);
        } catch (error) {
            await db.query("ROLLBACK");
            return refusalOf("statement", error);
        }
    }
    try {
        await db.query("COMMIT");
        return null;
    } catch (error) {
        // A refused COMMIT has already ended the transaction; the ROLLBACK only answers a warning.
        await db.query("ROLLBACK");
        return refusalOf("commit", error);
    }
}

/** Runs `work` with the function of one deferred rule emptied in the RED schema, then restores its stored text. */
async function withRuleOff<T>(rule: DeferredRule, work: () => Promise<T>): Promise<T> {
    const { name, parameter } = RULE_FUNCTION[rule];
    const definition = async (): Promise<string> => {
        const { rows } = await red.query<{ definition: string }>(`SELECT pg_get_functiondef('"${name}"(uuid)'::regprocedure) AS "definition"`);
        return rows[0]!.definition;
    };
    const original = await definition();
    await red.query(`CREATE OR REPLACE FUNCTION "${name}"(${parameter} UUID) RETURNS void LANGUAGE plpgsql VOLATILE AS $$ BEGIN END; $$`);
    try {
        return await work();
    } finally {
        await red.query(original);
        expect(await definition()).toBe(original);
    }
}

// The guards raise check_violation with the rule name as CONSTRAINT and as the message prefix (isPrismaCheckViolationOn).
const atCommit = (rule: string) => ({ phase: "commit", code: "23514", constraint: rule, message: expect.stringMatching(new RegExp(`^${rule}: `)) });
const atStatement = (code: string, constraint: string) => ({ phase: "statement", code, constraint });
const guard = (rule: string) => ({ phase: "statement", code: "23514", constraint: rule, message: expect.stringMatching(new RegExp(`^${rule}: `)) });

// ─── Fixture statements ──────────────────────────────────────────────────────────────────────────────

type LotQuantities = { accepted?: number; good?: number; hold?: number; reject?: number; issued?: number; special?: number; status?: "HOLD" | "REJECT" | "RELEASE" | null };
/** One lot as the old table holds it: special_sample_qty is not named, so the insert runs before and after the change. */
const lotInsert = (id: string, q: LotQuantities): Statement => sql`
    INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "item_id", "item_type", "qc_warehouse_id",
      "receipt_item_id", "received_qty", "accepted_qty", "good_qty", "hold_qty", "reject_qty", "issued_permanent_qty",
      "quality_status", "stock_place", "updated_at")
    VALUES (${id}, ${`lot-${id}`}, ${`LOT-${id}`}, ${INCOMING}, ${INCOMING_ITEM}, 'poi', 'itm', 'RM', ${WAREHOUSE}, ${`ri-${id}`},
            ${q.accepted ?? LOT_QTY}, ${q.accepted ?? LOT_QTY}, ${q.good ?? 0}, ${q.hold ?? 0}, ${q.reject ?? 0}, ${q.issued ?? 0},
            ${q.status ?? null}, 'QC_WAREHOUSE', '2026-12-21')`;
/** AB12: a lot inserted as REJECT 987 with special_sample_qty 13, and no Goods Issue behind it. */
const forgedLotInsert = (id: string): Statement => sql`
    INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "item_id", "item_type", "qc_warehouse_id",
      "receipt_item_id", "received_qty", "accepted_qty", "reject_qty", "issued_permanent_qty", "special_sample_qty",
      "quality_status", "stock_place", "updated_at")
    VALUES (${id}, ${`lot-${id}`}, ${`LOT-${id}`}, ${INCOMING}, ${INCOMING_ITEM}, 'poi', 'itm', 'RM', ${WAREHOUSE}, ${`ri-${id}`},
            ${LOT_QTY}, ${LOT_QTY}, ${HELD}, ${DESTROYED}, ${DESTROYED}, 'REJECT', 'QC_WAREHOUSE', '2026-12-21')`;
const lotSet = (id: string, q: Required<Pick<LotQuantities, "hold" | "issued" | "special" | "status">> & Pick<LotQuantities, "reject">): Statement => sql`
    UPDATE "qc_lots" SET "hold_qty" = ${q.hold}, "reject_qty" = ${q.reject ?? 0}, "issued_permanent_qty" = ${q.issued},
           "special_sample_qty" = ${q.special}, "quality_status" = ${q.status}
     WHERE "id" = ${id}`;

/** The ids of one forged or valid special-test write: each case has its own lot. */
type CaseIds = { lot: string; decision: string; test: string; issue: string; item: string };
const caseIds = (): CaseIds => ({
    lot: crypto.randomUUID(), decision: crypto.randomUUID(), test: crypto.randomUUID(), issue: crypto.randomUUID(), item: crypto.randomUUID(),
});
/** A Hold of BR11: held 987, with a BA number; recommendation HOLD, because the test found 1 unit with Ac 0. */
const decisionInsert = (ids: Pick<CaseIds, "decision" | "lot">): Statement => sql`
    INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "result", "defect_qty",
      "recommendation", "held_qty", "ba_number", "occurred_on", "created_by", "created_by_id")
    VALUES (${ids.decision}, ${`qcd-${ids.decision}`}, ${INCOMING}, ${ids.lot}, 0, 0, 'HOLD', 1, 'HOLD', ${HELD},
            ${`BA-${ids.decision.slice(-12)}`}, '2026-12-21', 'qc-staff@test.local', 'qc-staff')`;
/** "Uji Bocor" of the BR11 post: n unit 13, Ac 0, baris issue 1, the plan of a lot of 1.000 in the range 501–1.200 of the version. */
const specialTestInsert = (
    ids: Pick<CaseIds, "decision" | "test">,
    standard: string,
    input: { destructive: boolean; position?: number; name?: string },
): Statement => sql`
    INSERT INTO "qc_decision_special_tests" ("id", "decision_id", "position", "name", "destructive", "defect_qty", "recommendation",
      "standard_id", "level", "lot_min", "lot_max", "lot_qty", "cell_sample_size", "cell_ac", "sample_size", "ac",
      "full_inspection_reason", "chosen_reason", "was_default")
    VALUES (${ids.test}, ${ids.decision}, ${input.position ?? 1}, ${input.name ?? "Uji Bocor"}, ${input.destructive}, 1, 'HOLD',
            ${standard}, 'II', 501, 1200, ${LOT_QTY}, ${DESTROYED}, 0, ${DESTROYED}, 0, NULL, NULL, true)`;
/** A sampling CONSUMPTION of the decision; `specialTest` null gives a plain Goods Issue. */
const issueInsert = (ids: Pick<CaseIds, "issue" | "decision">, specialTest: string | null): Statement => sql`
    INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "status", "qc_warehouse_id", "occurred_on",
      "recipient_name", "reason", "created_by", "created_by_id", "decision_id", "special_test_id", "updated_at")
    VALUES (${ids.issue}, ${`qcg-${ids.issue}`}, ${`QCG-${ids.issue.slice(-12)}`}, 'CONSUMPTION', 'SAMPLING', 'POSTED', ${WAREHOUSE},
            '2026-12-21', 'Lab QC', 'Uji Bocor', 'qc-staff@test.local', 'qc-staff', ${ids.decision}, ${specialTest}, now())`;
const itemInsert = (ids: Pick<CaseIds, "issue" | "lot">, input: { id: string; condition?: "HOLD" | "GOOD"; qty?: number }): Statement => sql`
    INSERT INTO "qc_issue_items" ("id", "slug", "issue_id", "lot_id", "qc_warehouse_id", "source_condition", "issued_qty", "updated_at")
    VALUES (${input.id}, ${`qcgi-${input.id}`}, ${ids.issue}, ${ids.lot}, ${WAREHOUSE}, ${input.condition ?? "HOLD"},
            ${input.qty ?? DESTROYED}, now())`;
const reversal = (issue: string): Statement => sql`
    UPDATE "qc_issues" SET "status" = 'REVERSED', "reversed_by" = 'qc-staff@test.local', "reversed_at" = now(),
           "reverse_reason" = 'Salah input', "version" = "version" + 1
     WHERE "id" = ${issue}`;
/** A forged status write: a REVERSED Goods Issue set back to POSTED, with the reversal fields cleared (qc_issues_reversal_check). */
const unreversal = (issue: string): Statement => sql`
    UPDATE "qc_issues" SET "status" = 'POSTED', "reversed_by" = NULL, "reversed_at" = NULL, "reverse_reason" = NULL,
           "version" = "version" + 1
     WHERE "id" = ${issue}`;
const specialDefaultEvent = (states: { before: object | null; after: object }): Statement => sql`
    INSERT INTO "qc_sampling_standard_events" ("id", "event_type", "standard_id", "standard_slug", "actor_id", "actor_email",
      "idempotency_scope", "idempotency_key", "request_hash", "before_state", "after_state", "result")
    VALUES (${crypto.randomUUID()}, 'SPECIAL_DEFAULT_SET', ${uuid(19)}, 'qcs-old-1', 'kepala-qc', 'kepala-qc@test.local',
            'QC_SAMPLING_STANDARD_SPECIAL_DEFAULT:kepala-qc', ${crypto.randomUUID()}, ${"c".repeat(64)},
            ${states.before === null ? null : JSON.stringify(states.before)}, ${JSON.stringify(states.after)}, '{"slug":"qcs-old-1"}')`;

/** The BR11 post on an open lot of 1.000: the Hold, the destructive test, its Goods Issue of 13 from HOLD, the balance. */
const post = (ids: CaseIds, standard: string): Statement[] => [
    decisionInsert(ids),
    specialTestInsert(ids, standard, { destructive: true }),
    issueInsert(ids, ids.test),
    itemInsert(ids, { id: ids.item }),
    lotSet(ids.lot, { hold: HELD, issued: DESTROYED, special: DESTROYED, status: "HOLD" }),
];
/** "Tolak seluruh lot" of BR22: REJECT 987 beside the 13 destroyed units. */
const rejectWholeLot = (lot: string): Statement => lotSet(lot, { hold: 0, reject: HELD, issued: DESTROYED, special: DESTROYED, status: "REJECT" });

async function lotState(db: Client, lot: string) {
    const { rows } = await db.query<{ hold: string; reject: string; issued: string; special: string; status: string | null }>(sql`
        SELECT "hold_qty"::text AS "hold", "reject_qty"::text AS "reject", "issued_permanent_qty"::text AS "issued",
               "special_sample_qty"::text AS "special", "quality_status"::text AS "status"
          FROM "qc_lots" WHERE "id" = ${lot}`);
    return rows[0] ?? null;
}

// ─── Before the change ──────────────────────────────────────────────────────────────────────────────

describe("20261222090300 and 20261222090400 on the schema before the change", () => {
    test("the scratch schema starts before the change: no special test table, no special_sample_qty, no SPECIAL_DEFAULT_SET", () => {
        expect(factsBefore).toEqual({
            special_tests_table: false,
            special_sample_qty_column: false,
            event_types: ["CREATED", "UPDATED", "PUBLISHED", "DELETED", "DEFAULT_SET", "ARCHIVED", "RESTORED"],
        });
        expect(precheck.eventBefore).toMatchObject({ code: "22P02", message: expect.stringContaining("SPECIAL_DEFAULT_SET") });
    });

    test("the main folder before the enum folder is refused on SPECIAL_DEFAULT_SET (22P02) and rolls back whole", () => {
        expect(precheck.mainFirst).toMatchObject({ code: "22P02", message: expect.stringContaining("SPECIAL_DEFAULT_SET") });
        expect(factsBefore.special_tests_table).toBe(false);
    });

    test("both folders in one transaction are refused (55P04): the enum value must commit before the CHECK that names it", () => {
        expect(precheck.oneTransaction).toMatchObject({ code: "55P04", message: expect.stringContaining("SPECIAL_DEFAULT_SET") });
    });

    test("in order, as two transactions, both folders apply: the table, the column, and the event type exist", async () => {
        expect(await schemaFacts(client)).toEqual({
            special_tests_table: true,
            special_sample_qty_column: true,
            event_types: ["CREATED", "UPDATED", "PUBLISHED", "DELETED", "DEFAULT_SET", "ARCHIVED", "RESTORED", "SPECIAL_DEFAULT_SET"],
        });
    });

    test("every old row stays equal by id; the old REJECT lot passes the replaced status CHECK", async () => {
        expect(await oldRows()).toEqual(oldRowsBefore);
        expect(await lotState(client, OLD.lotReject)).toEqual({ hold: "0.00", reject: "100.00", issued: "0.00", special: "0.00", status: "REJECT" });
    });

    test("old lots get special_sample_qty 0, old Goods Issues and baris cacat get no special test, no version holds the mark", async () => {
        const { rows } = await client.query(`
            SELECT (SELECT count(*) FROM "qc_lots")::int AS "lots",
                   (SELECT count(*) FROM "qc_lots" WHERE "special_sample_qty" = 0)::int AS "lots_at_zero",
                   (SELECT count(*) FROM "qc_issues" WHERE "special_test_id" IS NULL)::int AS "issues_unlinked",
                   (SELECT count(*) FROM "qc_decision_defects" WHERE "special_test_id" IS NULL)::int AS "defects_unlinked",
                   (SELECT count(*) FROM "qc_sampling_standards" WHERE "is_special_default")::int AS "special_defaults",
                   (SELECT count(*) FROM "qc_decision_special_tests")::int AS "special_tests"`);

        expect(rows).toEqual([{ lots: 3, lots_at_zero: 3, issues_unlinked: 1, defects_unlinked: 1, special_defaults: 0, special_tests: 0 }]);
    });
});

// ─── On the migrated schema ─────────────────────────────────────────────────────────────────────────

describe("BR11, BR22, BR23: a valid post, then a reversal or Tolak seluruh lot, commits", () => {
    test("BR11, BR23 the post of 13 destroyed units commits; its reversal gives them back and commits", async () => {
        const ids = caseIds();
        expect(await commitOf(client, lotInsert(ids.lot, { hold: LOT_QTY }))).toBeNull();

        expect(await commitOf(client, ...post(ids, standardId))).toBeNull();
        expect(await lotState(client, ids.lot)).toEqual({ hold: "987.00", reject: "0.00", issued: "13.00", special: "13.00", status: "HOLD" });

        expect(await commitOf(client, reversal(ids.issue), lotSet(ids.lot, { hold: LOT_QTY, issued: 0, special: 0, status: "HOLD" }))).toBeNull();
        expect(await lotState(client, ids.lot)).toEqual({ hold: "1000.00", reject: "0.00", issued: "0.00", special: "0.00", status: "HOLD" });
    });

    test("BR22 Tolak seluruh lot after the post commits REJECT 987 (987 + 13 = 1.000); a later reversal is refused by the status CHECK", async () => {
        const ids = caseIds();
        expect(await commitOf(client, lotInsert(ids.lot, { hold: LOT_QTY }))).toBeNull();
        expect(await commitOf(client, ...post(ids, standardId))).toBeNull();

        expect(await commitOf(client, rejectWholeLot(ids.lot))).toBeNull();
        expect(await lotState(client, ids.lot)).toEqual({ hold: "0.00", reject: "987.00", issued: "13.00", special: "13.00", status: "REJECT" });

        // The 13 units come back to HOLD, so the REJECT lot would hold 987 + 0 of 1.000.
        const refused = await commitOf(client, reversal(ids.issue), lotSet(ids.lot, { hold: DESTROYED, reject: HELD, issued: 0, special: 0, status: "REJECT" }));
        expect(refused).toMatchObject(atStatement("23514", RULE.lotStatus));
        expect(await lotState(client, ids.lot)).toEqual({ hold: "0.00", reject: "987.00", issued: "13.00", special: "13.00", status: "REJECT" });
    });
});

describe("BR22 the REJECT branch of qc_lots_quality_status_check counts special_sample_qty", () => {
    const lot = uuid(31);

    beforeAll(async () => {
        expect(await commitOf(client, lotInsert(lot, { hold: LOT_QTY }))).toBeNull();
    });

    test("BR22 REJECT 987 without destroyed units is refused (987 + 0 ≠ 1.000); REJECT 1.000 passes", async () => {
        const reject987 = lotSet(lot, { hold: DESTROYED, reject: HELD, issued: 0, special: 0, status: "REJECT" });

        expect(await probeIn(client, reject987)).toMatchObject(atStatement("23514", RULE.lotStatus));
        expect(await probeIn(client, lotSet(lot, { hold: 0, reject: LOT_QTY, issued: 0, special: 0, status: "REJECT" }))).toBeNull();
    });

    test("BR22 RED: with the CHECK dropped, REJECT 987 without destroyed units passes; so the case above sees the CHECK", async () => {
        const reject987 = lotSet(lot, { hold: DESTROYED, reject: HELD, issued: 0, special: 0, status: "REJECT" });

        expect(await probeIn(client, `ALTER TABLE "qc_lots" DROP CONSTRAINT "qc_lots_quality_status_check"`, reject987)).toBeNull();
    });
});

describe("AB12 a forged special balance is refused at the commit by its deferred rule (BR22, D13)", () => {
    // setup: transactions committed first; forge: the one transaction that must not commit. Each case has its own lot.
    const cases: Array<{ name: string; rule: DeferredRule; setup: (ids: CaseIds, standard: string) => Statement[][]; forge: (ids: CaseIds, standard: string) => Statement[] }> = [
        {
            name: "a Goods Issue linked to a test that is not destructive",
            rule: "match",
            setup: (ids) => [[lotInsert(ids.lot, { hold: LOT_QTY })]],
            forge: (ids, standard) => [
                decisionInsert(ids),
                specialTestInsert(ids, standard, { destructive: false }),
                issueInsert(ids, ids.test),
                itemInsert(ids, { id: ids.item }),
                lotSet(ids.lot, { hold: HELD, issued: DESTROYED, special: DESTROYED, status: "HOLD" }),
            ],
        },
        {
            name: "a changed condition of the item (HOLD to GOOD)",
            rule: "match",
            setup: (ids, standard) => [[lotInsert(ids.lot, { hold: LOT_QTY })], post(ids, standard)],
            forge: (ids) => [sql`UPDATE "qc_issue_items" SET "source_condition" = 'GOOD' WHERE "id" = ${ids.item}`],
        },
        {
            name: "a second item of 13 GOOD units, with the balance raised to 26",
            rule: "match",
            setup: (ids, standard) => [[lotInsert(ids.lot, { hold: LOT_QTY })], post(ids, standard)],
            forge: (ids) => [
                itemInsert(ids, { id: crypto.randomUUID(), condition: "GOOD" }),
                lotSet(ids.lot, { hold: HELD - DESTROYED, issued: 2 * DESTROYED, special: 2 * DESTROYED, status: "HOLD" }),
            ],
        },
        {
            name: "a lot inserted as REJECT 987 with special_sample_qty 13",
            rule: "balance",
            setup: () => [],
            forge: (ids) => [forgedLotInsert(ids.lot)],
        },
        {
            name: "a special-test Goods Issue of 13 without the raised balance",
            rule: "balance",
            setup: (ids) => [[lotInsert(ids.lot, { hold: LOT_QTY })]],
            forge: (ids, standard) => [
                decisionInsert(ids),
                specialTestInsert(ids, standard, { destructive: true }),
                issueInsert(ids, ids.test),
                itemInsert(ids, { id: ids.item }),
                lotSet(ids.lot, { hold: HELD, issued: DESTROYED, special: 0, status: "HOLD" }),
            ],
        },
        {
            name: "special_sample_qty raised to 13 without a Goods Issue, to reach REJECT 987",
            rule: "balance",
            setup: (ids) => [[lotInsert(ids.lot, { hold: LOT_QTY })]],
            forge: (ids) => [rejectWholeLot(ids.lot)],
        },
        {
            name: "special_sample_qty raised to 13 beside a plain sampling Goods Issue of 13, which never counts",
            rule: "balance",
            setup: (ids) => [[lotInsert(ids.lot, { hold: LOT_QTY })]],
            forge: (ids) => [decisionInsert(ids), issueInsert(ids, null), itemInsert(ids, { id: ids.item }), rejectWholeLot(ids.lot)],
        },
        {
            // BE-SEC-03: only qc_issues_special_sample_balance (AFTER UPDATE OF status) queues an event for this write.
            name: "a special-test Goods Issue set to REVERSED without the lowered balance",
            rule: "balance",
            setup: (ids, standard) => [[lotInsert(ids.lot, { hold: LOT_QTY })], post(ids, standard)],
            forge: (ids) => [reversal(ids.issue)],
        },
        {
            name: "a reversed special-test Goods Issue set back to POSTED without the raised balance",
            rule: "balance",
            setup: (ids, standard) => [
                [lotInsert(ids.lot, { hold: LOT_QTY })],
                post(ids, standard),
                [reversal(ids.issue), lotSet(ids.lot, { hold: LOT_QTY, issued: 0, special: 0, status: "HOLD" })],
            ],
            forge: (ids) => [unreversal(ids.issue)],
        },
    ];

    for (const row of cases) {
        test(`AB12 ${row.name} is refused at the commit by ${RULE[row.rule]}; the lot does not change`, async () => {
            const ids = caseIds();
            for (const transaction of row.setup(ids, standardId)) expect(await commitOf(client, ...transaction)).toBeNull();
            const before = await lotState(client, ids.lot);

            expect(await commitOf(client, ...row.forge(ids, standardId))).toMatchObject(atCommit(RULE[row.rule]));
            expect(await lotState(client, ids.lot)).toEqual(before);
        });

        test(`AB12 RED: ${row.name} commits in the RED schema with only ${RULE[row.rule]} off`, async () => {
            const ids = caseIds();
            for (const transaction of row.setup(ids, redStandardId)) expect(await commitOf(red, ...transaction)).toBeNull();

            const forged = await withRuleOff(row.rule, () => commitOf(red, ...row.forge(ids, redStandardId)));

            expect(forged).toBeNull();
        });
    }
});

describe("BR3 the name of a special test is unique in its check (case and outer spaces ignored)", () => {
    const ids = { decision: uuid(41), lot: uuid(42), test: uuid(43) };
    // Built at the call: the describe body runs before beforeAll sets standardId.
    const first = (): Statement => specialTestInsert(ids, standardId, { destructive: false });
    const second = (name: string, decision = ids.decision): Statement =>
        specialTestInsert({ decision, test: crypto.randomUUID() }, standardId, { destructive: false, position: 2, name });

    test("BR3 a second test named '  uji BOCOR ' is refused with 23505 qc_decision_special_tests_name_key; another name passes", async () => {
        // The tests insert in a transaction that rolls back: the deferred match of a test never runs here.
        expect(await probeIn(client, decisionInsert(ids), first(), second("  uji BOCOR "))).toMatchObject(atStatement("23505", RULE.nameKey));
        expect(await probeIn(client, decisionInsert(ids), first(), second("Uji Tekan"))).toBeNull();
    });

    test("BR3 the same name in another check passes", async () => {
        const other = { decision: uuid(44), lot: uuid(45) };

        expect(await probeIn(client, decisionInsert(ids), first(), decisionInsert(other), second("Uji Bocor", other.decision))).toBeNull();
    });

    test("BR3 RED: with the index dropped, the second 'uji bocor' passes; so the case above sees the index", async () => {
        expect(await probeIn(client, `DROP INDEX "qc_decision_special_tests_name_key"`, decisionInsert(ids), first(), second("uji bocor"))).toBeNull();
    });
});

describe("S13 a special test is frozen", () => {
    const ids = { decision: uuid(51), lot: uuid(52), test: uuid(53) };
    const saved = (): Statement[] => [decisionInsert(ids), specialTestInsert(ids, standardId, { destructive: false })];

    test("S13 an update and a delete of a special test are refused by the frozen guard", async () => {
        expect(await probeIn(client, ...saved(), sql`UPDATE "qc_decision_special_tests" SET "name" = 'Uji Tekan' WHERE "id" = ${ids.test}`))
            .toMatchObject(guard(RULE.frozen));
        expect(await probeIn(client, ...saved(), sql`DELETE FROM "qc_decision_special_tests" WHERE "id" = ${ids.test}`)).toMatchObject(guard(RULE.frozen));
    });

    test("S13 RED: with the frozen guard disabled, the update passes; so the case above sees the guard", async () => {
        // The ALTER TABLE runs first: it needs a table without pending trigger events, and the test insert queues the match.
        const disable = `ALTER TABLE "qc_decision_special_tests" DISABLE TRIGGER "qc_decision_special_tests_frozen_guard"`;

        expect(await probeIn(client, disable, ...saved(), sql`UPDATE "qc_decision_special_tests" SET "name" = 'Uji Tekan' WHERE "id" = ${ids.test}`)).toBeNull();
    });
});

describe("BR6 the Default Uji Khusus mark on the migrated sampling tables", () => {
    let second = "";

    beforeAll(async () => {
        // Version 1 is the old published default; the old draft is published after the change as version 2, without the
        // visual default.
        await insertMatrix(client, oldDraftId, ISO_BOUNDS);
        await client.query(publishUpdate(oldDraftId, 2));
        second = oldDraftId;
    });

    const setMark = (id: string, marked = true): Statement => sql`UPDATE "qc_sampling_standards" SET "is_special_default" = ${marked} WHERE "id" = ${id}`;

    test("BR6 a PUBLISHED version takes the mark, and it moves to the visual default; a second mark is refused", async () => {
        expect(await probeIn(client, setMark(second))).toBeNull();
        expect(await probeIn(client, setMark(second), setMark(second, false), setMark(standardId))).toBeNull();
        expect(await probeIn(client, setMark(second), setMark(standardId))).toMatchObject(atStatement("23505", RULE.specialDefaultKey));
    });

    test("AC13 an archive of the marked version is refused by the state guard, also when the same statement clears the mark", async () => {
        const archive = sql`UPDATE "qc_sampling_standards" SET "status" = 'ARCHIVED' WHERE "id" = ${second}`;
        const clearAndArchive = sql`UPDATE "qc_sampling_standards" SET "is_special_default" = false, "status" = 'ARCHIVED' WHERE "id" = ${second}`;

        expect(await probeIn(client, setMark(second), archive)).toMatchObject(guard(RULE.specialDefaultArchive));
        expect(await probeIn(client, setMark(second), clearAndArchive)).toMatchObject(guard(RULE.specialDefaultArchive));
        expect(await probeIn(client, setMark(standardId), archive)).toBeNull();
    });

    test("BR6 a SPECIAL_DEFAULT_SET event stores both states; one without before_state is refused by the states CHECK", async () => {
        expect(await probeIn(client, specialDefaultEvent({ before: { slug: null }, after: { slug: "qcs-old-1" } }))).toBeNull();
        expect(await probeIn(client, specialDefaultEvent({ before: null, after: { slug: "qcs-old-1" } }))).toMatchObject(
            atStatement("23514", RULE.eventStates),
        );
    });
});
