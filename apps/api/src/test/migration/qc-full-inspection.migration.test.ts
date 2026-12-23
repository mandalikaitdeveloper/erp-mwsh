import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, DatabaseError, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import { sql } from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T10 of docs/plans/2026-12-22-qc-full-inspection.md (notes N13, N16; L021, L483), and note M6 of the plan for main. The real migration.sql runs on a scratch schema
// that holds copies of the migrated check tables minus the objects of this change, with old rows. Public tables are only read.
// Each refused case of N16 runs twice with the same statements:
// - with every guard: the refusal carries the name of its constraint or trigger rule, and a deferred rule answers at the COMMIT;
// - RED proof: in one transaction that rolls back, the scratch schema loses only the guards that the case names, and the same
//   statements pass. So the named guard, and no other rule, makes the refusal.
// The cases with two clients take a guard away with a committed statement, and give it back.
// Rules: docs/modules/qc/full-inspection/data.md -> Data rules, I1 to I7.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_full_inspection_migration";
const uuid = (tail: number): string => `7f1a5c3e-0000-4000-9000-${String(tail).padStart(12, "0")}`;
const INCOMING = uuid(1);
const OLD = { lot: uuid(2), count: uuid(3), decision: uuid(4) };

/** A fixture statement: a constant text, or a `sql` query whose values are bind parameters, never SQL text (D04). */
type Statement = string | QueryConfig<unknown[]>;
type Refusal = { phase: "statement" | "commit"; code: string; constraint: string | undefined; message: string } | null;

/** Each guard of the migration, with the statement that takes it away. */
const GUARD_OFF = {
    ownerCheck: `ALTER TABLE "qc_full_inspections" DROP CONSTRAINT "qc_full_inspections_owner_check"`,
    reasonCheck: `ALTER TABLE "qc_full_inspections" DROP CONSTRAINT "qc_full_inspections_reason_check"`,
    ownerHold: `ALTER TABLE "qc_full_inspections" DISABLE TRIGGER "qc_full_inspections_owner_guard"`,
    orderFrozen: `ALTER TABLE "qc_full_inspections" DISABLE TRIGGER "qc_full_inspections_frozen_guard"`,
    fullCountCheck: `ALTER TABLE "qc_counts" DROP CONSTRAINT "qc_counts_full_count_check"`,
    boxesOfHeader: `ALTER TABLE "qc_counts" DISABLE TRIGGER "qc_counts_full_count_boxes"`,
    boxesOfLine: `ALTER TABLE "qc_count_box_lines" DISABLE TRIGGER "qc_count_box_lines_full_count_boxes"`,
    checkedQtyCheck: `ALTER TABLE "qc_decisions" DROP CONSTRAINT "qc_decisions_checked_qty_check"`,
    countOrder: `ALTER TABLE "qc_counts" DISABLE TRIGGER "qc_counts_full_count_order_guard"`,
    sortOrder: `ALTER TABLE "qc_decisions" DISABLE TRIGGER "qc_decisions_checked_qty_order_guard"`,
    recheckReasonCheck: `ALTER TABLE "qc_decisions" DROP CONSTRAINT "qc_decisions_recheck_reason_check"`,
    countFrozen: `ALTER TABLE "qc_counts" DISABLE TRIGGER "qc_counts_full_inspection_frozen_guard"`,
    decisionFrozen: `ALTER TABLE "qc_decisions" DISABLE TRIGGER "qc_decisions_full_inspection_frozen_guard"`,
} as const;
type Guard = keyof typeof GUARD_OFF;

const client = new Client({ connectionString: env.DATABASE_URL });
/** The second session of the cases that need two transactions at once. */
const other = new Client({ connectionString: env.DATABASE_URL });
let oldRowsBefore: unknown;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc full inspection migration test needs a _test database");
    const migrationSql = await readMigration("qc_full_inspection");
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.query(`CREATE SCHEMA "${SCHEMA}"`);
    await client.query(`SET search_path TO "${SCHEMA}", public`);
    // LIKE copies no foreign key and no trigger, so a case needs no Incoming row. The I5 guards lock the lot, so each case has its lot rows.
    // DROP COLUMN takes the CHECKs of this change with it.
    for (const table of ["qc_lots", "qc_counts", "qc_count_box_lines", "qc_decisions", "qc_incoming_corrections"]) {
        await client.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    }
    await client.query(`ALTER TABLE "qc_counts" DROP COLUMN "full_count"`);
    await client.query(`ALTER TABLE "qc_decisions" DROP COLUMN "checked_qty", DROP COLUMN "recheck_reason"`);
    await client.query(countInsert(OLD.count, OLD.lot));
    await client.query(decisionInsert(OLD.decision, OLD.lot));
    oldRowsBefore = await oldRows();
    await client.query(migrationSql);
    await other.connect();
    await other.query(`SET search_path TO "${SCHEMA}", public`);
});

afterAll(async () => {
    await other.end();
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.end();
});

async function readMigration(name: string): Promise<string> {
    const folder = readdirSync(MIGRATIONS).find((candidate) => new RegExp(`^\\d{14}_${name}$`).test(candidate));
    if (!folder) throw new Error(`the migration ${name} does not exist`);
    return Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text();
}

/** The two old rows without the new columns, so a read before and a read after the change compare equal. */
async function oldRows(): Promise<unknown> {
    const { rows } = await client.query(sql`
        SELECT (SELECT to_jsonb(c) - 'full_count' FROM "qc_counts" c WHERE c."id" = ${OLD.count}) AS "count",
               (SELECT to_jsonb(d) - 'checked_qty' - 'recheck_reason' FROM "qc_decisions" d WHERE d."id" = ${OLD.decision}) AS "decision"`);
    return rows[0];
}

const refusalOf = (phase: "statement" | "commit", error: unknown): Refusal => {
    if (!(error instanceof DatabaseError)) throw error;
    // A statement in an aborted transaction says nothing about its own rule (L480).
    if (error.code === "25P02") throw new Error(`the transaction was aborted before this statement: ${error.message}`);
    return { phase, code: error.code ?? "unknown", constraint: error.constraint, message: error.message };
};

/** The first statement of a transaction, by isolation level. */
const BEGIN = {
    "read committed": "BEGIN ISOLATION LEVEL READ COMMITTED",
    "repeatable read": "BEGIN ISOLATION LEVEL REPEATABLE READ",
    serializable: "BEGIN ISOLATION LEVEL SERIALIZABLE",
} as const;
type Isolation = keyof typeof BEGIN;

/** Runs the statements in one transaction and commits it, so the deferred rules run at the COMMIT. Returns the refusal, or null. */
async function commitOf(statements: Statement[], isolation: Isolation = "read committed"): Promise<Refusal> {
    let phase: "statement" | "commit" = "statement";
    await client.query(BEGIN[isolation]);
    try {
        for (const statement of statements) await client.query(statement);
        phase = "commit";
        await client.query("COMMIT");
        return null;
    } catch (error) {
        await client.query("ROLLBACK");
        return refusalOf(phase, error);
    }
}

/** Runs the statements without the named guards. The transaction rolls back, so the guards come back. Returns the refusal, or null. */
async function withoutGuards(guards: Guard[], statements: Statement[], isolation: Isolation = "read committed"): Promise<Refusal> {
    await client.query(BEGIN[isolation]);
    try {
        for (const guard of guards) await client.query(GUARD_OFF[guard]);
        for (const statement of statements) await client.query(statement);
        await client.query("SET CONSTRAINTS ALL IMMEDIATE");
        return null;
    } catch (error) {
        return refusalOf("statement", error);
    } finally {
        await client.query("ROLLBACK");
    }
}

// ─── Fixture statements ─────────────────────────────────────────────────────────────────────────────

const HOLD_AT = "2026-12-22 10:00:00";
const RESULT_AT = "2026-12-22 11:00:00";
const LATER = "2026-12-22 12:00:00";
/** A no-break space: the request trim takes it away, and the class [:space:] does not hold it in every collation (I1, I6). */
const NBSP = "\u00A0";

/** An RM lot of 100 that is still undecided. */
const lotInsert = (id: string): QueryConfig<unknown[]> => sql`
    INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id",
      "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "stock_place", "updated_at")
    VALUES (${id}, ${`qcl-${id}`}, ${`LOT-${id}`}, ${INCOMING}, ${INCOMING}, 'po-item', 'rm', 'gudang-qc', ${`receipt-${id}`}, 100, 100, 100,
            'QC_WAREHOUSE', now())`;

type CountInput = { at?: string; outcome?: "HOLD" | "RECHECK" | "RELEASED"; opened?: number | null };
/** A count as the old table holds it: 100 pcs in 4 boxes of 25, all opened. A HOLD has a BA number. */
function countInsert(id: string, lot: string, input: CountInput = {}): QueryConfig<unknown[]> {
    const { at = HOLD_AT, outcome = "HOLD", opened = 4 } = input;
    return sql`
        INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_delivery_note", "expected_qty", "previous_qty", "actual_qty",
          "delta_qty", "occurred_on", "created_by", "created_by_id", "created_at", "opened_box_count", "minimum_opened_box_count", "outcome", "ba_number")
        VALUES (${id}, ${`qcc-${id}`}, ${INCOMING}, ${lot}, true, 100, 100, 100, 0, '2026-12-22', 'qc-staff@test.local', 'qc-staff', ${at},
                ${opened}, ${opened === null ? null : 3}, ${outcome}, ${outcome === "HOLD" ? `KTS-${id.slice(-20)}` : null})`;
}
const fullCountInsert = (id: string, lot: string, input: CountInput = {}): Statement => {
    const { at = RESULT_AT, outcome = "RELEASED", opened = 4 } = input;
    return sql`
        INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_delivery_note", "expected_qty", "previous_qty", "actual_qty",
          "delta_qty", "occurred_on", "created_by", "created_by_id", "created_at", "opened_box_count", "minimum_opened_box_count", "outcome",
          "ba_number", "full_count")
        VALUES (${id}, ${`qcc-${id}`}, ${INCOMING}, ${lot}, true, 100, 100, 100, 0, '2026-12-22', 'qc-staff@test.local', 'qc-staff', ${at},
                ${opened}, ${opened === null ? null : 3}, ${outcome}, ${outcome === "HOLD" ? `KTS-${id.slice(-20)}` : null}, true)`;
};
const lineInsert = (count: string, position = 1, boxes = 4): Statement => sql`
    INSERT INTO "qc_count_box_lines" ("id", "count_id", "position", "box_content_qty", "box_count")
    VALUES (${crypto.randomUUID()}, ${count}, ${position}, 25, ${boxes})`;

type DecisionInput = { at?: string; result?: "HOLD" | "RECHECK" | "RELEASED"; ownSample?: boolean; reason?: string | null };
/** A quality check with its own sample of 9 issues; `ownSample: false` gives a check without one, with a typed reason by default. */
function decisionInsert(id: string, lot: string, input: DecisionInput = {}): QueryConfig<unknown[]> {
    const { at = HOLD_AT, result = "HOLD", ownSample = true, reason = ownSample ? null : "Diputuskan Kepala QC" } = input;
    return sql`
        INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "occurred_on", "created_by", "created_by_id",
          "created_at", "result", "defect_qty", "recommendation", "deviation_reason", "held_qty", "ba_number")
        VALUES (${id}, ${`qcd-${id}`}, ${INCOMING}, ${lot}, 0, 0, '2026-12-22', 'qc-staff@test.local', 'qc-staff', ${at}, ${result},
                ${ownSample ? 9 : null}, ${ownSample ? "HOLD" : null}, ${reason},
                ${result === "HOLD" ? 100 : null}, ${result === "HOLD" ? `KUA-${id.slice(-20)}` : null})`;
}
type SortInput = { at?: string; result?: "RECHECK" | "RELEASED"; checked?: number };
/** A sort result: a Release that uses the sample of `sample` and has a Jumlah diperiksa. */
const sortInsert = (id: string, lot: string, sample: string | null, input: SortInput = {}): Statement => sql`
    INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "occurred_on", "created_by", "created_by_id",
      "created_at", "result", "sample_decision_id", "checked_qty")
    VALUES (${id}, ${`qcd-${id}`}, ${INCOMING}, ${lot}, 0, 0, '2026-12-22', 'qc-staff@test.local', 'qc-staff', ${input.at ?? RESULT_AT},
            ${input.result ?? "RELEASED"}, ${sample}, ${input.checked ?? 91})`;

type OrderInput = { count?: string; decision?: string; atCheck?: boolean; reason?: string };
const orderInsert = (owner: OrderInput): Statement => {
    const id = crypto.randomUUID();
    return sql`
        INSERT INTO "qc_full_inspections" ("id", "slug", "count_id", "decision_id", "at_check", "reason", "created_by", "created_by_id")
        VALUES (${id}, ${`qcfi-${id}`}, ${owner.count ?? null}, ${owner.decision ?? null}, ${owner.atCheck ?? true}, ${owner.reason ?? null},
                'qc-staff@test.local', 'qc-staff')`;
};
/** One statement that writes the order first and its owner after it. The owner insert has the id of the owner as $1. */
const orderBeforeOwner = (column: "count_id" | "decision_id", owner: QueryConfig<unknown[]>): Statement => ({
    text: `WITH "owner" AS (${owner.text})
        INSERT INTO "qc_full_inspections" ("id", "slug", "${column}", "at_check", "created_by", "created_by_id")
        VALUES (gen_random_uuid(), 'qcfi-' || gen_random_uuid(), $1, true, 'qc-staff@test.local', 'qc-staff')`,
    values: owner.values ?? [],
});
const correctionInsert = (target: { count: string } | { decision: string }): Statement => {
    const id = crypto.randomUUID();
    return "count" in target
        ? sql`INSERT INTO "qc_incoming_corrections" ("id", "slug", "incoming_id", "kind", "count_id", "reason", "occurred_on", "created_by", "created_by_id")
            VALUES (${id}, ${`qcx-${id}`}, ${INCOMING}, 'COUNT', ${target.count}, 'Salah input', '2026-12-22', 'korektor@test.local', 'korektor')`
        : sql`INSERT INTO "qc_incoming_corrections" ("id", "slug", "incoming_id", "kind", "decision_id", "reason", "occurred_on", "created_by", "created_by_id")
            VALUES (${id}, ${`qcx-${id}`}, ${INCOMING}, 'DECISION', ${target.decision}, 'Salah input', '2026-12-22', 'korektor@test.local', 'korektor')`;
};

/** The ids of one case: each case has its own lots, so no case reads the checks of another. */
type Ids = { lot: string; otherLot: string; hold: string; other: string; result: string; second: string };
const newIds = (): Ids => ({
    lot: crypto.randomUUID(), otherLot: crypto.randomUUID(), hold: crypto.randomUUID(), other: crypto.randomUUID(),
    result: crypto.randomUUID(), second: crypto.randomUUID(),
});
/** The ids of one case, with its two lots committed. */
async function newCase(): Promise<Ids> {
    const ids = newIds();
    expect(await commitOf([lotInsert(ids.lot), lotInsert(ids.otherLot)])).toBeNull();
    return ids;
}
const orderedCount = (ids: Ids): Statement[] => [countInsert(ids.hold, ids.lot), orderInsert({ count: ids.hold })];
const orderedDecision = (ids: Ids): Statement[] => [decisionInsert(ids.hold, ids.lot), orderInsert({ decision: ids.hold })];
const fullCount = (ids: Ids): Statement[] => [...orderedCount(ids), fullCountInsert(ids.result, ids.lot), lineInsert(ids.result)];
const sortResult = (ids: Ids): Statement[] => [...orderedDecision(ids), sortInsert(ids.result, ids.lot, ids.hold)];

type RefusedCase = {
    name: string;
    rule: string;
    phase?: "commit";
    /** The guards that refuse these statements. The first one is the guard of the clause. */
    off: Guard[];
    /** Rows that a transaction of their own commits first, with every guard on. */
    before?: (ids: Ids) => Statement[];
    /** The isolation of the refused transaction; read committed when absent. */
    isolation?: Isolation;
    statements: (ids: Ids) => Statement[];
};

/** Commits the statements with every guard on, then runs the same statements without the named guards (RED proof). */
const testRefused = (item: RefusedCase): void => {
    test(`${item.name}: refused by ${item.rule}, and accepted without that guard`, async () => {
        const ids = await newCase();
        if (item.before) expect(await commitOf(item.before(ids))).toBeNull();
        const statements = item.statements(ids);

        expect(await commitOf(statements, item.isolation)).toMatchObject({ phase: item.phase ?? "statement", code: "23514", constraint: item.rule });
        expect(await withoutGuards(item.off, statements, item.isolation)).toBeNull();
    });
};

const testAccepted = (name: string, statements: (ids: Ids) => Statement[]): void => {
    test(`${name}: accepted`, async () => {
        expect(await commitOf(statements(await newCase()))).toBeNull();
    });
};

/** True when the second session waits on a lock of the first one; false when its statements ended without a wait. */
async function secondWaits(pid: number, ended: () => boolean): Promise<boolean> {
    for (let attempt = 0; attempt < 400; attempt += 1) {
        const { rows } = await client.query<{ waits: boolean }>(sql`SELECT pg_backend_pid() = ANY(pg_blocking_pids(${pid})) AS "waits"`);
        if (rows[0]!.waits) return true;
        if (ended()) return false;
        await Bun.sleep(10);
    }
    throw new Error("the second session neither waited nor ended");
}

/** Two open transactions write one result each. The first one commits while the second one waits, or after it ended without a wait. */
async function twoAtOnce(first: Statement[], second: Statement[]): Promise<{ waited: boolean; refusal: Refusal }> {
    const { rows } = await other.query<{ pid: number }>(`SELECT pg_backend_pid() AS "pid"`);
    await client.query("BEGIN");
    await other.query("BEGIN");
    try {
        for (const statement of first) await client.query(statement);
        let ended = false;
        const writing = (async (): Promise<Refusal> => {
            for (const statement of second) await other.query(statement);
            return null;
        })().catch((error: unknown) => refusalOf("statement", error)).finally(() => { ended = true; });
        const waited = await secondWaits(rows[0]!.pid, () => ended);
        await client.query("COMMIT");
        const refusal = await writing;
        if (refusal === null) await other.query("COMMIT");
        return { waited, refusal };
    } finally {
        // After a COMMIT these only warn; after a refusal they end the transaction.
        await client.query("ROLLBACK");
        await other.query("ROLLBACK");
    }
}

/** Runs the work while a trigger is off for every session, then gives the trigger back. */
async function withTriggerOff<T>(guard: "countOrder" | "sortOrder", work: () => Promise<T>): Promise<T> {
    await client.query(GUARD_OFF[guard]);
    try {
        return await work();
    } finally {
        await client.query(GUARD_OFF[guard].replace("DISABLE", "ENABLE"));
    }
}

// ─── Cases ──────────────────────────────────────────────────────────────────────────────────────────

describe("20261222090500 on rows from before the change (BR17)", () => {
    test("an old count and an old decision keep every column; the new columns say that they are no result", async () => {
        expect(await oldRows()).toEqual(oldRowsBefore);
        const { rows } = await client.query(sql`
            SELECT c."full_count", d."checked_qty", d."recheck_reason", (SELECT count(*)::int FROM "qc_full_inspections") AS "orders"
              FROM "qc_counts" c, "qc_decisions" d WHERE c."id" = ${OLD.count} AND d."id" = ${OLD.decision}`);
        expect(rows).toEqual([{ full_count: false, checked_qty: null, recheck_reason: null, orders: 0 }]);
    });
});

describe("I1: one owner, and the reason of an order", () => {
    testRefused({ name: "no owner", rule: "qc_full_inspections_owner_check", off: ["ownerCheck"], statements: () => [orderInsert({})] });
    testRefused({
        name: "two owners", rule: "qc_full_inspections_owner_check", off: ["ownerCheck"],
        statements: (ids) => [countInsert(ids.hold, ids.lot), decisionInsert(ids.other, ids.lot), orderInsert({ count: ids.hold, decision: ids.other })],
    });
    testRefused({
        name: "a blank reason of a move", rule: "qc_full_inspections_reason_check", off: ["reasonCheck"],
        statements: (ids) => [countInsert(ids.hold, ids.lot), orderInsert({ count: ids.hold, atCheck: false, reason: " \n\t" })],
    });
    testRefused({
        name: "a reason of a move with only U+00A0", rule: "qc_full_inspections_reason_check", off: ["reasonCheck"],
        statements: (ids) => [countInsert(ids.hold, ids.lot), orderInsert({ count: ids.hold, atCheck: false, reason: NBSP })],
    });
    testRefused({
        name: "a reason on an order of the check itself", rule: "qc_full_inspections_reason_check", off: ["reasonCheck"],
        statements: (ids) => [countInsert(ids.hold, ids.lot), orderInsert({ count: ids.hold, atCheck: true, reason: "Uji bakar gagal" })],
    });
    testAccepted("an order of a check without a reason", orderedCount);
    testAccepted("a move without a reason", (ids) => [countInsert(ids.hold, ids.lot), orderInsert({ count: ids.hold, atCheck: false })]);
    testAccepted("a move with a reason", (ids) => [decisionInsert(ids.hold, ids.lot), orderInsert({ decision: ids.hold, atCheck: false, reason: "Uji bakar gagal" })]);
});

describe("I2: the owner is a HOLD, and an order never changes", () => {
    for (const outcome of ["RELEASED", "RECHECK"] as const) {
        testRefused({
            name: `a count that is ${outcome}`, rule: "qc_full_inspections_owner_hold", off: ["ownerHold"],
            statements: (ids) => [countInsert(ids.hold, ids.lot, { outcome }), orderInsert({ count: ids.hold })],
        });
        testRefused({
            name: `a decision that is ${outcome}`, rule: "qc_full_inspections_owner_hold", off: ["ownerHold"],
            statements: (ids) => [decisionInsert(ids.hold, ids.lot, { result: outcome }), orderInsert({ decision: ids.hold })],
        });
    }
    testRefused({
        name: "a quality HOLD without its own sample", rule: "qc_full_inspections_owner_hold", off: ["ownerHold"],
        statements: (ids) => [decisionInsert(ids.hold, ids.lot, { ownSample: false }), orderInsert({ decision: ids.hold })],
    });
    // Without the guard the foreign key accepts the owner: it reads it at the end of the statement.
    testRefused({
        name: "a count HOLD written later in the same statement", rule: "qc_full_inspections_owner_hold", off: ["ownerHold"],
        statements: (ids) => [orderBeforeOwner("count_id", countInsert(ids.hold, ids.lot))],
    });
    testRefused({
        name: "a quality HOLD written later in the same statement", rule: "qc_full_inspections_owner_hold", off: ["ownerHold"],
        statements: (ids) => [orderBeforeOwner("decision_id", decisionInsert(ids.hold, ids.lot))],
    });
    testRefused({
        name: "an update of an order", rule: "qc_full_inspections_frozen", off: ["orderFrozen"], before: orderedCount,
        statements: (ids) => [sql`UPDATE "qc_full_inspections" SET "at_check" = false WHERE "count_id" = ${ids.hold}`],
    });
    testRefused({
        name: "a delete of an order", rule: "qc_full_inspections_frozen", off: ["orderFrozen"], before: orderedDecision,
        statements: (ids) => [sql`DELETE FROM "qc_full_inspections" WHERE "decision_id" = ${ids.hold}`],
    });
    testAccepted("an order of a count HOLD", orderedCount);
    testAccepted("an order of a quality HOLD", orderedDecision);
});

describe("I3: a full count is RELEASED, and its opened boxes are the sum of its box lines", () => {
    for (const outcome of ["HOLD", "RECHECK"] as const) {
        testRefused({
            name: `a full count that is ${outcome}`, rule: "qc_counts_full_count_check", off: ["fullCountCheck"],
            statements: (ids) => [...orderedCount(ids), fullCountInsert(ids.result, ids.lot, { outcome }), lineInsert(ids.result)],
        });
    }
    // The deferred rule refuses a null opened count too, so the RED proof takes both guards away.
    testRefused({
        name: "a null opened count", rule: "qc_counts_full_count_check", off: ["fullCountCheck", "boxesOfHeader", "boxesOfLine"],
        statements: (ids) => [...orderedCount(ids), fullCountInsert(ids.result, ids.lot, { opened: null }), lineInsert(ids.result)],
    });
    testRefused({
        name: "no lines", rule: "qc_counts_full_count_boxes", phase: "commit", off: ["boxesOfHeader"],
        statements: (ids) => [...orderedCount(ids), fullCountInsert(ids.result, ids.lot)],
    });
    testRefused({
        name: "no lines at 0 opened boxes", rule: "qc_counts_full_count_boxes", phase: "commit", off: ["boxesOfHeader"],
        statements: (ids) => [
            ...orderedCount(ids),
            sql`INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_delivery_note", "expected_qty", "previous_qty", "actual_qty",
                  "delta_qty", "occurred_on", "created_by", "created_by_id", "created_at", "opened_box_count", "minimum_opened_box_count", "full_count")
                VALUES (${ids.result}, ${`qcc-${ids.result}`}, ${INCOMING}, ${ids.lot}, true, 0, 0, 0, 0, '2026-12-22', 'qc-staff@test.local',
                        'qc-staff', ${RESULT_AT}, 0, 0, true)`,
        ],
    });
    testRefused({
        name: "another sum of boxes", rule: "qc_counts_full_count_boxes", phase: "commit", off: ["boxesOfHeader", "boxesOfLine"],
        statements: (ids) => [...orderedCount(ids), fullCountInsert(ids.result, ids.lot), lineInsert(ids.result, 1, 3)],
    });
    // Only the trigger of the line table sees this insert: the header is committed.
    testRefused({
        name: "a line with boxes added after the commit", rule: "qc_counts_full_count_boxes", phase: "commit", off: ["boxesOfLine"], before: fullCount,
        statements: (ids) => [lineInsert(ids.result, 2, 1)],
    });
    testAccepted("the header first, then its two lines", (ids) => [
        ...orderedCount(ids), fullCountInsert(ids.result, ids.lot), lineInsert(ids.result, 1, 1), lineInsert(ids.result, 2, 3),
    ]);
    testAccepted("a line of an ordinary count with another sum", (ids) => [countInsert(ids.hold, ids.lot), lineInsert(ids.hold, 1, 2)]);
});

describe("I4: checked_qty is above 0, on a RELEASED check with a sample_decision_id", () => {
    testRefused({
        name: "checked_qty 0", rule: "qc_decisions_checked_qty_check", off: ["checkedQtyCheck"],
        statements: (ids) => [...orderedDecision(ids), sortInsert(ids.result, ids.lot, ids.hold, { checked: 0 })],
    });
    testRefused({
        name: "checked_qty NaN", rule: "qc_decisions_checked_qty_check", off: ["checkedQtyCheck"],
        statements: (ids) => [...orderedDecision(ids), sortInsert(ids.result, ids.lot, ids.hold, { checked: Number.NaN })],
    });
    testRefused({
        name: "checked_qty on a RECHECK", rule: "qc_decisions_checked_qty_check", off: ["checkedQtyCheck"],
        statements: (ids) => [...orderedDecision(ids), sortInsert(ids.result, ids.lot, ids.hold, { result: "RECHECK" })],
    });
    test("checked_qty without sample_decision_id: refused by I5 first, by qc_decisions_checked_qty_check without I5, and accepted without both", async () => {
        const ids = await newCase();
        const statements = [...orderedDecision(ids), sortInsert(ids.result, ids.lot, null)];

        // The BEFORE trigger of I5 runs before a CHECK, and a null sample is never the HOLD.
        expect(await commitOf(statements)).toMatchObject({ code: "23514", constraint: "qc_decisions_checked_qty_order" });
        expect(await withoutGuards(["sortOrder"], statements)).toMatchObject({ code: "23514", constraint: "qc_decisions_checked_qty_check" });
        expect(await withoutGuards(["sortOrder", "checkedQtyCheck"], statements)).toBeNull();
    });
    testAccepted("checked_qty above 0 on a RELEASED check with the sample of its HOLD", sortResult);
});

describe("I5: a result closes the newest check of its kind and lot, and that check is a HOLD with an order", () => {
    const sortRule = { rule: "qc_decisions_checked_qty_order", off: ["sortOrder"] as Guard[] };
    const countRule = { rule: "qc_counts_full_count_order", off: ["countOrder"] as Guard[] };

    testRefused({ name: "a sort without a check before it", ...sortRule, statements: (ids) => [sortInsert(ids.result, ids.lot, ids.hold)] });
    testRefused({ name: "a full count without a check before it", ...countRule, statements: (ids) => [fullCountInsert(ids.result, ids.lot), lineInsert(ids.result)] });
    testRefused({
        name: "a sort after a HOLD without an order", ...sortRule,
        statements: (ids) => [decisionInsert(ids.hold, ids.lot), sortInsert(ids.result, ids.lot, ids.hold)],
    });
    testRefused({
        name: "a full count after a HOLD without an order", ...countRule,
        statements: (ids) => [countInsert(ids.hold, ids.lot), fullCountInsert(ids.result, ids.lot), lineInsert(ids.result)],
    });
    testRefused({
        name: "a sort with the order of another lot", ...sortRule,
        statements: (ids) => [...orderedDecision(ids), sortInsert(ids.result, ids.otherLot, ids.hold)],
    });
    testRefused({
        name: "a full count with the order of another lot", ...countRule,
        statements: (ids) => [...orderedCount(ids), fullCountInsert(ids.result, ids.otherLot), lineInsert(ids.result)],
    });
    testRefused({ name: "a sort with the order of a count", ...sortRule, statements: (ids) => [...orderedCount(ids), sortInsert(ids.result, ids.lot, ids.hold)] });
    testRefused({
        name: "a full count with the order of a quality check", ...countRule,
        statements: (ids) => [...orderedDecision(ids), fullCountInsert(ids.result, ids.lot), lineInsert(ids.result)],
    });
    testRefused({
        name: "a sort after a corrected HOLD", ...sortRule,
        statements: (ids) => [...orderedDecision(ids), correctionInsert({ decision: ids.hold }), sortInsert(ids.result, ids.lot, ids.hold)],
    });
    testRefused({
        name: "a full count after a corrected HOLD", ...countRule,
        statements: (ids) => [...orderedCount(ids), correctionInsert({ count: ids.hold }), fullCountInsert(ids.result, ids.lot), lineInsert(ids.result)],
    });
    testRefused({
        name: "a second sort result", ...sortRule,
        statements: (ids) => [...sortResult(ids), sortInsert(ids.second, ids.lot, ids.hold, { at: LATER })],
    });
    testRefused({
        name: "a second full count", ...countRule,
        statements: (ids) => [...fullCount(ids), fullCountInsert(ids.second, ids.lot, { at: LATER }), lineInsert(ids.second)],
    });
    testRefused({
        name: "a sort with the sample of an older HOLD", ...sortRule,
        statements: (ids) => [
            decisionInsert(ids.other, ids.lot, { at: "2026-12-22 09:00:00" }), ...orderedDecision(ids), sortInsert(ids.result, ids.lot, ids.other),
        ],
    });
    for (const [label, at] of [["the same", HOLD_AT], ["an earlier", "2026-12-22 09:59:59.999"]] as const) {
        testRefused({
            name: `a sort with ${label} created_at as its HOLD (N13)`, ...sortRule,
            statements: (ids) => [...orderedDecision(ids), sortInsert(ids.result, ids.lot, ids.hold, { at })],
        });
        testRefused({
            name: `a full count with ${label} created_at as its HOLD (N13)`, ...countRule,
            statements: (ids) => [...orderedCount(ids), fullCountInsert(ids.result, ids.lot, { at }), lineInsert(ids.result)],
        });
    }

    for (const isolation of ["repeatable read", "serializable"] as const) {
        testRefused({
            name: `a sort at ${isolation}`, rule: "qc_full_inspections_read_committed", off: ["sortOrder"], before: orderedDecision, isolation,
            statements: (ids) => [sortInsert(ids.result, ids.lot, ids.hold)],
        });
        testRefused({
            name: `a full count at ${isolation}`, rule: "qc_full_inspections_read_committed", off: ["countOrder"], before: orderedCount, isolation,
            statements: (ids) => [fullCountInsert(ids.result, ids.lot), lineInsert(ids.result)],
        });
    }

    const kinds = [
        { kind: "sort result", guard: "sortOrder", rule: sortRule.rule, ordered: orderedDecision, result: (ids: Ids, id: string, at: string) => [sortInsert(id, ids.lot, ids.hold, { at })] },
        {
            kind: "full count", guard: "countOrder", rule: countRule.rule, ordered: orderedCount,
            result: (ids: Ids, id: string, at: string) => [fullCountInsert(id, ids.lot, { at }), lineInsert(id)],
        },
    ] as const;
    for (const { kind, guard, rule, ordered, result } of kinds) {
        test(`the second ${kind} of two at once: it waits on the lot and is refused by ${rule}; both are stored without that guard`, async () => {
            const run = async () => {
                const ids = await newCase();
                expect(await commitOf(ordered(ids))).toBeNull();
                return twoAtOnce(result(ids, ids.result, RESULT_AT), result(ids, ids.second, LATER));
            };

            expect(await run()).toMatchObject({ waited: true, refusal: { code: "23514", constraint: rule } });
            expect(await withTriggerOff(guard, run)).toEqual({ waited: false, refusal: null });
        });

        test(`a ${kind} of a lot that another transaction has not committed: refused by qc_full_inspections_lot_visible, and accepted without that guard or after the commit`, async () => {
            const ids = newIds();
            const statements = [...ordered(ids), ...result(ids, ids.result, RESULT_AT)];
            await other.query("BEGIN");
            try {
                await other.query(lotInsert(ids.lot));

                expect(await commitOf(statements)).toMatchObject({ phase: "statement", code: "23514", constraint: "qc_full_inspections_lot_visible" });
                expect(await withoutGuards([guard], statements)).toBeNull();
                await other.query("COMMIT");
            } finally {
                await other.query("ROLLBACK");
            }
            // The history is valid, so only the missing lot made the refusal.
            expect(await commitOf(statements)).toBeNull();
        });
    }

    testAccepted("a sort 1 ms after its HOLD", (ids) => [...orderedDecision(ids), sortInsert(ids.result, ids.lot, ids.hold, { at: "2026-12-22 10:00:00.001" })]);
    testAccepted("a full count 1 ms after its HOLD", (ids) => [
        ...orderedCount(ids), fullCountInsert(ids.result, ids.lot, { at: "2026-12-22 10:00:00.001" }), lineInsert(ids.result),
    ]);
    testAccepted("a new sort result after the correction of the first", (ids) => [
        ...sortResult(ids), correctionInsert({ decision: ids.result }), sortInsert(ids.second, ids.lot, ids.hold, { at: LATER }),
    ]);
    testAccepted("a new full count after the correction of the first", (ids) => [
        ...fullCount(ids), correctionInsert({ count: ids.result }), fullCountInsert(ids.second, ids.lot, { at: LATER }), lineInsert(ids.second),
    ]);
});

describe("I6: recheck_reason", () => {
    const recheck = (ids: Ids, reason: string | null): Statement => sql`
        INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "occurred_on", "created_by", "created_by_id",
          "created_at", "result", "defect_qty", "recommendation", "recheck_reason")
        VALUES (${ids.result}, ${`qcd-${ids.result}`}, ${INCOMING}, ${ids.lot}, 0, 0, '2026-12-22', 'qc-staff@test.local', 'qc-staff', ${RESULT_AT},
                'RELEASED', 0, 'ACCEPT', ${reason})`;
    testRefused({
        name: "a blank recheck_reason", rule: "qc_decisions_recheck_reason_check", off: ["recheckReasonCheck"],
        statements: (ids) => [recheck(ids, " \n\t")],
    });
    testRefused({
        name: "a recheck_reason with only U+00A0", rule: "qc_decisions_recheck_reason_check", off: ["recheckReasonCheck"],
        statements: (ids) => [recheck(ids, NBSP)],
    });
    testAccepted("no recheck_reason", (ids) => [recheck(ids, null)]);
    testAccepted("a recheck_reason", (ids) => [recheck(ids, "Diganti supplier")]);
});

describe("I7: a check with an order and a result never change", () => {
    const frozen = {
        count: { rule: "qc_counts_full_inspection_frozen", off: ["countFrozen"] as Guard[] },
        decision: { rule: "qc_decisions_full_inspection_frozen", off: ["decisionFrozen"] as Guard[] },
    };
    testRefused({
        name: "an update of a count with an order", ...frozen.count, before: orderedCount,
        statements: (ids) => [sql`UPDATE "qc_counts" SET "created_by" = 'lain@test.local' WHERE "id" = ${ids.hold}`],
    });
    testRefused({
        name: "an update of a full count", ...frozen.count, before: fullCount,
        statements: (ids) => [sql`UPDATE "qc_counts" SET "full_count" = false WHERE "id" = ${ids.result}`],
    });
    testRefused({
        name: "an update of a decision with an order", ...frozen.decision, before: orderedDecision,
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "notes" = 'lain' WHERE "id" = ${ids.hold}`],
    });
    testRefused({
        name: "an update of a sort result", ...frozen.decision, before: sortResult,
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "checked_qty" = NULL WHERE "id" = ${ids.result}`],
    });

    // The guard is a BEFORE trigger, so it answers before a CHECK, a NOT NULL, or a unique index can refuse the new value.
    const everyColumn = async (table: "qc_counts" | "qc_decisions", id: string, rule: string): Promise<void> => {
        const { rows: columns } = await client.query<{ name: string; type: string; udt: string }>(sql`
            SELECT "column_name"::text AS "name", "data_type"::text AS "type", "udt_name"::text AS "udt"
              FROM information_schema.columns WHERE "table_schema" = ${SCHEMA} AND "table_name" = ${table}`);
        expect(columns.length).toBeGreaterThan(20);
        for (const { name, type, udt } of columns) {
            // Catalog names only: no fixture value is SQL text (D04).
            const changed: Record<string, string> = {
                uuid: "gen_random_uuid()", "character varying": "'nilai lain'", numeric: "987654", integer: "987654", boolean: `NOT "${name}"`,
                date: "'2000-01-01'", "timestamp without time zone": "'2000-01-01'",
                "USER-DEFINED": `(SELECT v FROM unnest(enum_range(NULL::"${udt}")) v WHERE v IS DISTINCT FROM "${name}" LIMIT 1)`,
            };
            const value = changed[type];
            if (value === undefined) throw new Error(`no changed value for ${name} (${type})`);
            const refusal = await commitOf([`UPDATE "${table}" SET "${name}" = ${value} WHERE "id" = '${id}'`]);
            expect({ name, code: refusal?.code, constraint: refusal?.constraint }).toEqual({ name, code: "23514", constraint: rule });
        }
    };
    test("every column of a count with an order and of a full count refuses a change", async () => {
        const ids = await newCase();
        expect(await commitOf(fullCount(ids))).toBeNull();
        await everyColumn("qc_counts", ids.hold, frozen.count.rule);
        await everyColumn("qc_counts", ids.result, frozen.count.rule);
    });
    test("every column of a decision with an order and of a sort result refuses a change", async () => {
        const ids = await newCase();
        expect(await commitOf(sortResult(ids))).toBeNull();
        await everyColumn("qc_decisions", ids.hold, frozen.decision.rule);
        await everyColumn("qc_decisions", ids.result, frozen.decision.rule);
    });

    testRefused({
        name: "an update that sets only full_count on an ordinary count", ...frozen.count,
        before: (ids) => [countInsert(ids.hold, ids.lot, { outcome: "RELEASED" }), lineInsert(ids.hold)],
        statements: (ids) => [sql`UPDATE "qc_counts" SET "full_count" = true WHERE "id" = ${ids.hold}`],
    });
    // A Release without a sample after a HOLD: the CHECK of I4 accepts a checked_qty on it, so only this guard refuses.
    testRefused({
        name: "an update that sets only checked_qty on an ordinary decision", ...frozen.decision,
        before: (ids) => [
            decisionInsert(ids.hold, ids.lot),
            sql`INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "occurred_on", "created_by", "created_by_id",
                  "created_at", "result", "sample_decision_id", "deviation_reason")
                VALUES (${ids.result}, ${`qcd-${ids.result}`}, ${INCOMING}, ${ids.lot}, 0, 0, '2026-12-22', 'kepala-qc@test.local', 'kepala-qc',
                        ${RESULT_AT}, 'RELEASED', ${ids.hold}, 'Diterima Kepala QC')`,
        ],
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "checked_qty" = 91 WHERE "id" = ${ids.result}`],
    });
    testRefused({
        name: "an update that sets only recheck_reason on an ordinary decision", ...frozen.decision, before: (ids) => [decisionInsert(ids.hold, ids.lot)],
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "recheck_reason" = 'Diganti supplier' WHERE "id" = ${ids.hold}`],
    });

    // BR19, A8, M6: the result and the reason of a "Cek ulang" decide if its issues count, so neither changes, from or to a RECHECK.
    const recheckWith = (reason: string | null) => (ids: Ids): Statement[] => [decisionInsert(ids.hold, ids.lot, { result: "RECHECK", reason })];
    testRefused({
        name: "an update that clears the reason of a RECHECK", ...frozen.decision, before: recheckWith("Sampel kurang jelas"),
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "deviation_reason" = NULL WHERE "id" = ${ids.hold}`],
    });
    testRefused({
        name: "an update that adds a reason to an older RECHECK", ...frozen.decision, before: recheckWith(null),
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "deviation_reason" = 'Sampel kurang jelas' WHERE "id" = ${ids.hold}`],
    });
    testRefused({
        name: "an update that changes a RECHECK to a RELEASED check", ...frozen.decision, before: recheckWith("Sampel kurang jelas"),
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "result" = 'RELEASED' WHERE "id" = ${ids.hold}`],
    });
    testRefused({
        name: "an update that changes a RELEASED check to a RECHECK", ...frozen.decision,
        before: (ids) => [decisionInsert(ids.hold, ids.lot, { result: "RELEASED", reason: "Diterima Kepala QC" })],
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "result" = 'RECHECK' WHERE "id" = ${ids.hold}`],
    });
    testAccepted("an insert of a RECHECK without a reason", recheckWith(null));
    testAccepted("an update of another column of a RECHECK", (ids) => [
        ...recheckWith("Sampel kurang jelas")(ids), sql`UPDATE "qc_decisions" SET "notes" = 'Catatan' WHERE "id" = ${ids.hold}`,
    ]);

    // The same update is accepted at read committed, in the case below.
    testRefused({
        name: "an update of an ordinary count at repeatable read", rule: "qc_full_inspections_read_committed", off: ["countFrozen"], isolation: "repeatable read",
        before: (ids) => [countInsert(ids.hold, ids.lot)],
        statements: (ids) => [sql`UPDATE "qc_counts" SET "reason" = 'Selisih' WHERE "id" = ${ids.hold}`],
    });
    testRefused({
        name: "an update of an ordinary decision at repeatable read", rule: "qc_full_inspections_read_committed", off: ["decisionFrozen"], isolation: "repeatable read",
        before: (ids) => [decisionInsert(ids.hold, ids.lot)],
        statements: (ids) => [sql`UPDATE "qc_decisions" SET "notes" = 'Catatan' WHERE "id" = ${ids.hold}`],
    });
    testAccepted("an update of another column of an ordinary check", (ids) => [
        countInsert(ids.hold, ids.lot), decisionInsert(ids.other, ids.lot),
        sql`UPDATE "qc_counts" SET "reason" = 'Selisih' WHERE "id" = ${ids.hold}`,
        sql`UPDATE "qc_decisions" SET "notes" = 'Catatan' WHERE "id" = ${ids.other}`,
    ]);
});

describe("20261222090500 on the migrated database", () => {
    test("the public tables carry every CHECK and every trigger, and each trigger is on", async () => {
        const { rows: checks } = await client.query<{ name: string }>(`
            SELECT c."conname"::text AS "name" FROM pg_constraint c JOIN pg_namespace n ON n."oid" = c."connamespace"
             WHERE n."nspname" = 'public' AND c."contype" = 'c' AND c."convalidated" AND c."conname" = ANY($1)`, [[
            "qc_full_inspections_owner_check", "qc_full_inspections_reason_check", "qc_counts_full_count_check",
            "qc_decisions_checked_qty_check", "qc_decisions_recheck_reason_check",
        ]]);
        expect(checks).toHaveLength(5);

        const { rows: triggers } = await client.query<{ name: string; table: string; deferred: boolean }>(`
            SELECT t."tgname"::text AS "name", c."relname"::text AS "table", t."tginitdeferred" AS "deferred"
              FROM pg_trigger t JOIN pg_class c ON c."oid" = t."tgrelid" JOIN pg_namespace n ON n."oid" = c."relnamespace"
             WHERE n."nspname" = 'public' AND t."tgenabled" = 'O' AND t."tgname" ~ '(full_inspection|full_count|checked_qty)' AND NOT t."tgisinternal"`);
        expect(triggers.sort((a, b) => (a.name < b.name ? -1 : 1))).toEqual([
            { name: "qc_count_box_lines_full_count_boxes", table: "qc_count_box_lines", deferred: true },
            { name: "qc_counts_full_count_boxes", table: "qc_counts", deferred: true },
            { name: "qc_counts_full_count_order_guard", table: "qc_counts", deferred: false },
            { name: "qc_counts_full_inspection_frozen_guard", table: "qc_counts", deferred: false },
            { name: "qc_decisions_checked_qty_order_guard", table: "qc_decisions", deferred: false },
            { name: "qc_decisions_full_inspection_frozen_guard", table: "qc_decisions", deferred: false },
            { name: "qc_full_inspections_frozen_guard", table: "qc_full_inspections", deferred: false },
            { name: "qc_full_inspections_owner_guard", table: "qc_full_inspections", deferred: false },
        ]);
    });
});
