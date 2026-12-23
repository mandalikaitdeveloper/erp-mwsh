import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import { waitForLockWaiters } from "../fixtures/race.js";
import { sql } from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T10 of docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md: the real migration.sql of qc_hold_actions runs on a scratch
// schema that holds the two check tables, as qc-lot-batch-changes.migration.test.ts does. Public tables are only read. Every fixture
// value is a bind parameter of the `sql` tag, and a run that crashed is cleaned by the first statement. Rules: form-templates
// data.md I1 to I6. A refusal is proved by the name of its constraint or trigger.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_hold_actions_migration";
const uuid = (tail: number): string => `7c1d2e3f-0000-4000-9000-${String(tail).padStart(12, "0")}`;

const INCOMING = uuid(1);
const LOT = uuid(2);
const DECISION = { HOLD: uuid(11), RECHECK: uuid(12), RELEASED: uuid(13), DECIDED: uuid(14) };
const COUNT = { HOLD: uuid(21), RECHECK: uuid(22), RELEASED: uuid(23) };
/** The two owner kinds of a revision, each with its HOLD. */
const OWNERS = [["quality", { decision: DECISION.HOLD }], ["quantity", { count: COUNT.HOLD }]] as const;
const TEXTS = ["root_cause", "corrective_action", "preventive_action", "conclusion"] as const;
type Texts = Partial<Record<(typeof TEXTS)[number], string>>;

const client = new Client({ connectionString: env.DATABASE_URL });
/** The second session of a parallel insert. */
const rival = new Client({ connectionString: env.DATABASE_URL });
type Statement = string | QueryConfig<unknown[]>;

const insertDecision = (result: keyof typeof DECISION): Statement => {
    const hold = result === "HOLD";
    const decided = result === "DECIDED";
    return sql`
        INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "result", "good_qty", "reject_qty", "held_qty", "ba_number", "deviation_reason",
          "posting_group_id", "occurred_on", "created_by", "created_by_id")
        VALUES (${DECISION[result]}, ${`qcd-${result}`}, ${INCOMING}, ${LOT}, ${result}, ${decided ? 100 : 0}, 0, ${hold ? 100 : null}, ${hold ? "BA-KUA" : null},
          ${hold ? "Menunggu supplier" : null}, ${decided ? uuid(31) : null}, '2026-12-22', 'qc@test.local', 'account-qc')`;
};
const insertCount = (outcome: keyof typeof COUNT): Statement => sql`
    INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "outcome", "matches_delivery_note", "expected_qty", "previous_qty", "actual_qty", "delta_qty", "reason",
      "ba_number", "posting_group_id", "occurred_on", "created_by", "created_by_id")
    VALUES (${COUNT[outcome]}, ${`qcc-${outcome}`}, ${INCOMING}, ${LOT}, ${outcome}, false, 100, 100, 98, ${outcome === "RELEASED" ? -2 : 0}, 'Kurang 2',
      ${outcome === "HOLD" ? "BA-KUN" : null}, ${outcome === "RELEASED" ? uuid(32) : null}, '2026-12-22', 'qc@test.local', 'account-qc')`;

type Owner = { decision?: string; count?: string };
const revision = (owner: Owner, number: number, texts: Texts = { root_cause: "Segel box rusak" }): Statement => sql`
    INSERT INTO "qc_hold_actions" ("id", "slug", "decision_id", "count_id", "revision", "root_cause", "corrective_action", "preventive_action", "conclusion",
      "changed_by", "changed_by_id", "changed_at")
    VALUES (gen_random_uuid(), 'qcha-' || gen_random_uuid(), ${owner.decision ?? null}, ${owner.count ?? null}, ${number}, ${texts.root_cause ?? null},
      ${texts.corrective_action ?? null}, ${texts.preventive_action ?? null}, ${texts.conclusion ?? null}, 'qc@test.local', 'account-qc', '2026-12-22')`;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc hold actions migration test needs a _test database");
    const folder = readdirSync(MIGRATIONS).find((candidate) => /^\d{14}_qc_hold_actions$/.test(candidate));
    if (!folder) throw new Error("the migration qc_hold_actions does not exist");
    const migrationSql = await Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text();
    await Promise.all([client.connect(), rival.connect()]);
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.query(`CREATE SCHEMA "${SCHEMA}"`);
    for (const session of [client, rival]) await session.query(`SET search_path TO "${SCHEMA}", public`);
    // LIKE copies the columns and the CHECK rules, and no foreign key, so the checks need no lot. The key is the target of the new
    // foreign keys.
    for (const table of ["qc_decisions", "qc_counts"]) {
        await client.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`);
        await client.query(`ALTER TABLE "${table}" ADD PRIMARY KEY ("id")`);
    }
    for (const result of ["HOLD", "RECHECK", "RELEASED", "DECIDED"] as const) await client.query(insertDecision(result));
    for (const outcome of ["HOLD", "RECHECK", "RELEASED"] as const) await client.query(insertCount(outcome));
    await client.query(migrationSql);
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await Promise.all([client.end(), rival.end()]);
});

type Refusal = { code: string; constraint?: string | undefined; message: string } | null;
const toRefusal = (error: unknown): Refusal => {
    const { code, constraint, message } = error as { code?: string; constraint?: string; message?: string };
    return { code: code ?? "unknown", constraint, message: message ?? "" };
};
/** Runs the statements in one transaction that always rolls back. Returns the first refusal, or null. */
async function refusalOf(...statements: Statement[]): Promise<Refusal> {
    await client.query("BEGIN");
    try {
        for (const statement of statements) await client.query(statement);
        return null;
    } catch (error) {
        return toRefusal(error);
    } finally {
        await client.query("ROLLBACK");
    }
}
const check = (constraint: string) => ({ code: "23514", constraint });
// The guards raise check_violation with the trigger name as CONSTRAINT and as the message prefix (isPrismaCheckViolationOn).
const guard = (trigger: string) => ({ code: "23514", constraint: trigger, message: expect.stringMatching(new RegExp(`^${trigger}: `)) });
const INSERT_GUARD = guard("qc_hold_actions_insert_guard");
// ON DELETE RESTRICT answers 23001 or 23503, by PostgreSQL version (L358).
const restricted = (constraint: string) => ({ code: expect.stringMatching(/^(23001|23503)$/), constraint });

describe("qc_hold_actions on the schema of the migration", () => {
    test("I1: a revision has exactly one owner", async () => {
        const rule = check("qc_hold_actions_owner_check");
        expect(await refusalOf(revision({ decision: DECISION.HOLD, count: COUNT.HOLD }, 1))).toMatchObject(rule);
        expect(await refusalOf(revision({}, 1))).toMatchObject(rule);
        for (const [, owner] of OWNERS) expect(await refusalOf(revision(owner, 1))).toBeNull();
    });

    test("I2: the owner is a HOLD, never a Cek ulang, a Release, or a final decision", async () => {
        for (const decision of [DECISION.RECHECK, DECISION.RELEASED, DECISION.DECIDED]) expect(await refusalOf(revision({ decision }, 1))).toMatchObject(INSERT_GUARD);
        for (const count of [COUNT.RECHECK, COUNT.RELEASED]) expect(await refusalOf(revision({ count }, 1))).toMatchObject(INSERT_GUARD);
        expect(await refusalOf(revision({ decision: uuid(99) }, 1))).toMatchObject({ code: "23503", constraint: "qc_hold_actions_decision_id_fkey" });
        expect(await refusalOf(revision({ count: uuid(99) }, 1))).toMatchObject({ code: "23503", constraint: "qc_hold_actions_count_id_fkey" });
    });

    test.each(TEXTS)("I3: %s refuses a text of whitespace only and a text above 2.000 characters", async (field) => {
        // Another text is set, so the rule of the first revision (I5) never answers.
        const other = field === "conclusion" ? "root_cause" : "conclusion";
        const withText = (text: string) => refusalOf(revision({ decision: DECISION.HOLD }, 1, { [other]: "Barang diretur", [field]: text }));
        for (const blank of ["", " ", "\n\r\n", "\t\v\f", "\u00A0\u3000\u2028\uFEFF"]) {
            expect(await withText(blank)).toMatchObject(check(`qc_hold_actions_${field}_check`));
        }
        for (const text of ["x", "Baris satu\n\nBaris dua", "x".repeat(2_000)]) expect(await withText(text)).toBeNull();
        // VARCHAR(2000) bounds the length: a value too long, not a named rule.
        expect(await withText("x".repeat(2_001))).toMatchObject({ code: "22001" });
    });

    test.each(OWNERS)("I4: the revisions of a %s HOLD are 1, 2, 3; a repeated number and a gap meet the insert guard", async (_kind, owner) => {
        expect(await refusalOf(revision(owner, 1), revision(owner, 2), revision(owner, 3))).toBeNull();
        expect(await refusalOf(revision(owner, 1), revision(owner, 1))).toMatchObject(INSERT_GUARD);
        expect(await refusalOf(revision(owner, 1), revision(owner, 3))).toMatchObject(INSERT_GUARD);
        for (const first of [0, 2]) expect(await refusalOf(revision(owner, first))).toMatchObject(INSERT_GUARD);
    });

    test("I4: each HOLD has its own numbers", async () => {
        expect(await refusalOf(revision({ decision: DECISION.HOLD }, 1), revision({ count: COUNT.HOLD }, 1), revision({ decision: DECISION.HOLD }, 2))).toBeNull();
    });

    // The guard of the second session does not see the uncommitted first row, so only the unique index stops it.
    test.each([
        ["quality", { decision: DECISION.HOLD }, "qc_hold_actions_decision_id_revision_key"],
        ["quantity", { count: COUNT.HOLD }, "qc_hold_actions_count_id_revision_key"],
    ] as const)("I4: a parallel insert of the same revision of a %s HOLD meets the unique index", async (_kind, owner, index) => {
        await client.query("BEGIN");
        try {
            await client.query(revision(owner, 1));
            const second = rival.query(revision(owner, 1)).then(() => null, toRefusal);
            // It reads from another session: pg_stat_activity stays the same inside one transaction.
            await waitForLockWaiters(1);
            await client.query("COMMIT");

            expect(await second).toMatchObject({ code: "23505", constraint: index });
        } finally {
            // A failed wait leaves the transaction open; after the COMMIT this is a no-op with a warning.
            await client.query("ROLLBACK");
            await client.query(`TRUNCATE "${SCHEMA}"."qc_hold_actions"`);
        }
    });

    test("I5: the first revision has at least one text; a later revision with four nulls is stored", async () => {
        for (const [, owner] of OWNERS) {
            expect(await refusalOf(revision(owner, 1, {}))).toMatchObject(check("qc_hold_actions_first_revision_check"));
            for (const field of TEXTS) expect(await refusalOf(revision(owner, 1, { [field]: "A" }))).toBeNull();
            expect(await refusalOf(revision(owner, 1), revision(owner, 2, {}), revision(owner, 3, { conclusion: "B" }))).toBeNull();
        }
    });

    test("I6: a revision refuses an update and a delete; TRUNCATE passes, and the row restricts its HOLD", async () => {
        const frozen = guard("qc_hold_actions_frozen_guard");
        for (const [, owner] of OWNERS) {
            expect(await refusalOf(revision(owner, 1), sql`UPDATE "qc_hold_actions" SET "root_cause" = ${"Lain"}`)).toMatchObject(frozen);
            expect(await refusalOf(revision(owner, 1), `DELETE FROM "qc_hold_actions"`)).toMatchObject(frozen);
            expect(await refusalOf(revision(owner, 1), `TRUNCATE "qc_hold_actions"`)).toBeNull();
        }
        expect(await refusalOf(revision({ decision: DECISION.HOLD }, 1), sql`DELETE FROM "qc_decisions" WHERE "id" = ${DECISION.HOLD}`))
            .toMatchObject(restricted("qc_hold_actions_decision_id_fkey"));
        expect(await refusalOf(revision({ count: COUNT.HOLD }, 1), sql`DELETE FROM "qc_counts" WHERE "id" = ${COUNT.HOLD}`))
            .toMatchObject(restricted("qc_hold_actions_count_id_fkey"));
    });
});

describe("qc_hold_actions on the migrated database", () => {
    test("the public table carries every CHECK, both foreign keys, both unique indexes, and both triggers", async () => {
        const { rows: constraints } = await client.query<{ name: string }>(`
            SELECT "conname"::text AS "name" FROM pg_constraint WHERE "conrelid" = 'public.qc_hold_actions'::regclass AND "contype" IN ('c', 'f') ORDER BY 1`);
        expect(constraints.map((row) => row.name).sort()).toEqual([
            ...TEXTS.map((field) => `qc_hold_actions_${field}_check`), "qc_hold_actions_owner_check", "qc_hold_actions_first_revision_check",
            "qc_hold_actions_decision_id_fkey", "qc_hold_actions_count_id_fkey",
        ].sort());

        const { rows: indexes } = await client.query(`
            SELECT c."relname"::text AS "index", ARRAY(SELECT a."attname"::text FROM unnest(i."indkey"::int2[]) WITH ORDINALITY AS k("attnum", "position")
                     JOIN pg_attribute a ON a."attrelid" = i."indrelid" AND a."attnum" = k."attnum" ORDER BY k."position") AS "columns"
              FROM pg_index i JOIN pg_class c ON c."oid" = i."indexrelid"
             WHERE i."indrelid" = 'public.qc_hold_actions'::regclass AND i."indisunique" AND i."indpred" IS NULL AND NOT i."indisprimary" ORDER BY 1`);
        expect(indexes).toEqual([
            { index: "qc_hold_actions_count_id_revision_key", columns: ["count_id", "revision"] },
            { index: "qc_hold_actions_decision_id_revision_key", columns: ["decision_id", "revision"] },
            { index: "qc_hold_actions_slug_key", columns: ["slug"] },
        ]);

        const { rows: triggers } = await client.query(`
            SELECT t."tgname"::text AS "trigger", p."proname"::text AS "function" FROM pg_trigger t JOIN pg_proc p ON p."oid" = t."tgfoid"
             WHERE t."tgrelid" = 'public.qc_hold_actions'::regclass AND NOT t."tgisinternal" AND t."tgenabled" = 'O' ORDER BY 1`);
        expect(triggers).toEqual([
            { trigger: "qc_hold_actions_frozen_guard", function: "qc_hold_actions_frozen_guard" },
            { trigger: "qc_hold_actions_insert_guard", function: "qc_hold_actions_insert_guard" },
        ]);
    });
});
