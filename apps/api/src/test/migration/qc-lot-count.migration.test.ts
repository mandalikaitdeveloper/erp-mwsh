import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun run --cwd apps/api test:migration
// T4 of docs/plans/2026-12-16-qc-lot-quantity.md: the real migration.sql runs on a scratch schema that holds qc_counts and
// notifications as they were before it, with one old row each, as qc-sampling-standard.migration.test.ts does. Public
// tables are only read. Every statement is a constant, and a run that crashed is cleaned by the first statement.
const MIGRATION = new URL("../../../prisma/migrations/20261221090100_qc_lot_count/migration.sql", import.meta.url);
const COUNT_ID = "7a1d2c3b-0000-4000-8000-000000000001";
const LINE_ID = "7a1d2c3b-0000-4000-8000-000000000002";
const FINDING_ID = "7a1d2c3b-0000-4000-8000-000000000003";

const client = new Client({ connectionString: env.DATABASE_URL });
let oldRowsBefore: unknown;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc lot count migration test needs a _test database");
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "test_qc_lot_count_migration" CASCADE`);
    await client.query(`CREATE SCHEMA "test_qc_lot_count_migration"`);
    await client.query(`SET search_path TO "test_qc_lot_count_migration", public`);
    // The copies go back to the columns and rules before the migration. A dropped column drops the CHECK rules and indexes that use it.
    await client.query(`CREATE TABLE "qc_counts" (LIKE public."qc_counts" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    // 20261221100200_qc_delivery_note_names renamed matches_sj later; the migration under test still uses the old name.
    await client.query(`ALTER TABLE "qc_counts" RENAME COLUMN "matches_delivery_note" TO "matches_sj"`);
    await client.query(`ALTER TABLE "qc_counts" DROP COLUMN IF EXISTS "opened_box_count", DROP COLUMN IF EXISTS "minimum_opened_box_count",
        DROP COLUMN IF EXISTS "opened_box_reason", DROP CONSTRAINT IF EXISTS "qc_counts_reason_check"`);
    await client.query(`ALTER TABLE "qc_counts" ADD CONSTRAINT "qc_counts_reason_check" CHECK (("matches_sj" AND "actual_qty" = "expected_qty")
        OR (NOT "matches_sj" AND ("reason" IS NOT NULL OR "actual_qty" = "expected_qty")))`);
    await client.query(`CREATE TABLE "notifications" (LIKE public."notifications" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await client.query(`ALTER TABLE "notifications" DROP COLUMN IF EXISTS "count_id", ALTER COLUMN "payment_id" SET NOT NULL`);
    await client.query(`
        INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_sj", "expected_qty", "previous_qty", "actual_qty", "delta_qty",
          "reason", "posting_group_id", "occurred_on", "created_by", "created_by_id", "created_at")
        VALUES ('${COUNT_ID}', 'qcc-old', gen_random_uuid(), gen_random_uuid(), FALSE, 100, 100, 98, -2, 'Kurang 2', gen_random_uuid(),
          '2026-11-30', 'qc@test.local', 'qc', '2026-11-30 03:00:00')`);
    await client.query(`
        INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "category", "created_at")
        VALUES ('old', 'ntf-old', 'acc', 'PO_PAYMENT_RECORDED', 'po', 'pay', 'IMPORT', '2026-12-12 03:00:00')`);
    oldRowsBefore = await oldRows();
    await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "test_qc_lot_count_migration" CASCADE`);
    await client.end();
});

/** The columns that existed before the migration. */
async function oldRows(): Promise<unknown> {
    const { rows } = await client.query(`
        SELECT (SELECT jsonb_agg(to_jsonb(c) - 'opened_box_count' - 'minimum_opened_box_count' - 'opened_box_reason')
                  FROM "test_qc_lot_count_migration"."qc_counts" c WHERE c."slug" = 'qcc-old') AS "counts",
               (SELECT jsonb_agg(to_jsonb(n) - 'count_id') FROM "test_qc_lot_count_migration"."notifications" n WHERE n."id" = 'old') AS "notifications"`);
    return rows[0];
}

type Refusal = { code: string; constraint?: string | undefined } | null;

/** Runs the statements in one transaction that always rolls back. Returns the first refusal, or null. */
async function refusalOf(...statements: string[]): Promise<Refusal> {
    await client.query("BEGIN");
    try {
        for (const statement of statements) await client.query(statement);
        return null;
    } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code: code ?? "unknown", constraint };
    } finally {
        await client.query("ROLLBACK");
    }
}
const check = (constraint: string): Refusal => ({ code: "23514", constraint });
const unique = (constraint: string): Refusal => ({ code: "23505", constraint });
// ON DELETE RESTRICT answers 23001 or 23503, by PostgreSQL version (L358).
const restricted = (constraint: string) => ({ code: expect.stringMatching(/^(23001|23503)$/), constraint });

const count = (values: { opened?: string; minimum?: string; openedReason?: string; matches?: string; actual?: string; reason?: string }): string => `
    INSERT INTO "qc_counts" ("id", "slug", "incoming_id", "lot_id", "matches_sj", "expected_qty", "previous_qty", "actual_qty", "delta_qty", "reason",
      "posting_group_id", "occurred_on", "created_by", "created_by_id", "opened_box_count", "minimum_opened_box_count", "opened_box_reason")
    VALUES (gen_random_uuid(), 'qcc-new', gen_random_uuid(), gen_random_uuid(), ${values.matches ?? "TRUE"}, 100, 100, ${values.actual ?? "100"},
      ${values.actual ?? "100"} - 100, ${values.reason ?? "NULL"}, ${values.actual ? "gen_random_uuid()" : "NULL"}, CURRENT_DATE, 'qc', 'qc',
      ${values.opened ?? "NULL"}, ${values.minimum ?? "NULL"}, ${values.openedReason ?? "NULL"})`;
const line = (values: { id?: string; position?: string; content?: string; boxes?: string; remainder?: string } = {}): string => `
    INSERT INTO "qc_count_box_lines" ("id", "count_id", "position", "box_content_qty", "box_count", "remainder_qty")
    VALUES (${values.id ? `'${values.id}'` : "gen_random_uuid()"}, '${COUNT_ID}', ${values.position ?? "1"}, ${values.content ?? "30"},
      ${values.boxes ?? "34"}, ${values.remainder ?? "NULL"})`;
const finding = (values: { id?: string; position?: string; boxes?: string; content?: string; tolerance?: string; isRemainder?: string } = {}): string => `
    INSERT INTO "qc_count_box_findings" ("id", "line_id", "position", "box_count", "content_qty", "tolerance_qty", "is_remainder_box")
    VALUES (${values.id ? `'${values.id}'` : "gen_random_uuid()"}, '${LINE_ID}', ${values.position ?? "1"}, ${values.boxes ?? "1"}, ${values.content ?? "28"},
      ${values.tolerance ?? "NULL"}, ${values.isRemainder ?? "FALSE"})`;
const parentLine = line({ id: LINE_ID });

describe("qc_lot_count on the schema before the migration", () => {
    test("keeps the old count and the old notification (BR43)", async () => {
        expect(await oldRows()).toEqual(oldRowsBefore);
        const { rows } = await client.query(`SELECT "opened_box_count", "minimum_opened_box_count", "opened_box_reason" FROM "qc_counts" WHERE "slug" = 'qcc-old'`);
        expect(rows).toEqual([{ opened_box_count: null, minimum_opened_box_count: null, opened_box_reason: null }]);
    });

    test("I1: the three columns are all empty, or both numbers are set", async () => {
        expect(await refusalOf(count({}))).toBeNull();
        expect(await refusalOf(count({ opened: "7", minimum: "7" }))).toBeNull();
        expect(await refusalOf(count({ opened: "0", minimum: "0" }))).toBeNull();
        expect(await refusalOf(count({ opened: "7" }))).toEqual(check("qc_counts_opened_boxes_check"));
        expect(await refusalOf(count({ minimum: "7" }))).toEqual(check("qc_counts_opened_boxes_check"));
        expect(await refusalOf(count({ openedReason: "'Forklift rusak'" }))).toEqual(check("qc_counts_opened_boxes_check"));
        expect(await refusalOf(count({ opened: "-1", minimum: "0", openedReason: "'x'" }))).toEqual(check("qc_counts_opened_boxes_check"));
    });

    test("I1: fewer opened boxes than the minimum need a reason that is not blank (BR10)", async () => {
        expect(await refusalOf(count({ opened: "16", minimum: "17", openedReason: "'Forklift rusak'" }))).toBeNull();
        expect(await refusalOf(count({ opened: "16", minimum: "17" }))).toEqual(check("qc_counts_opened_boxes_check"));
        expect(await refusalOf(count({ opened: "16", minimum: "17", openedReason: "E' \\t\\n'" }))).toEqual(check("qc_counts_opened_boxes_check"));
    });

    test("I2: only a count with opened boxes may differ without a typed reason (BR12)", async () => {
        expect(await refusalOf(count({ matches: "FALSE", actual: "98", opened: "7", minimum: "7" }))).toBeNull();
        expect(await refusalOf(count({ matches: "FALSE", actual: "98", reason: "'Kurang 2'" }))).toBeNull();
        expect(await refusalOf(count({ matches: "FALSE", actual: "98" }))).toEqual(check("qc_counts_reason_check"));
        expect(await refusalOf(count({ matches: "TRUE", actual: "98", opened: "7", minimum: "7" }))).toEqual(check("qc_counts_reason_check"));
    });

    test("I3: a baris isi has contents above 0, 0 or more boxes, and a box sisa below its contents", async () => {
        expect(await refusalOf(line())).toBeNull();
        expect(await refusalOf(line({ boxes: "0" }))).toBeNull();
        expect(await refusalOf(line({ remainder: "10" }))).toBeNull();
        for (const values of [
            { position: "0" }, { content: "0" }, { boxes: "-1" }, { remainder: "0" }, { remainder: "30" }, { boxes: "0", remainder: "10" },
        ]) expect(await refusalOf(line(values))).toEqual(check("qc_count_box_lines_values_check"));
        expect(await refusalOf(line(), line())).toEqual(unique("qc_count_box_lines_count_id_position_key"));
    });

    test("I4: a baris temuan has 1 or more boxes and 0 or more contents; a weighed row has one box and a T", async () => {
        expect(await refusalOf(parentLine, finding())).toBeNull();
        expect(await refusalOf(parentLine, finding({ boxes: "3", content: "0" }))).toBeNull();
        expect(await refusalOf(parentLine, finding({ tolerance: "0.0045" }))).toBeNull();
        for (const values of [
            { position: "0" }, { boxes: "0" }, { content: "-0.01" }, { tolerance: "0" }, { boxes: "2", tolerance: "0.25" }, { isRemainder: "TRUE" },
        ]) expect(await refusalOf(parentLine, finding(values))).toEqual(check("qc_count_box_findings_values_check"));
        expect(await refusalOf(parentLine, finding(), finding())).toEqual(unique("qc_count_box_findings_line_id_position_key"));
    });

    test("I4: one weighed box sisa per baris isi", async () => {
        const remainder = { tolerance: "0.15", isRemainder: "TRUE" };
        expect(await refusalOf(parentLine, finding(remainder), finding({ position: "2", tolerance: "0.25" }))).toBeNull();
        expect(await refusalOf(parentLine, finding(remainder), finding({ ...remainder, position: "2" }))).toEqual(unique("qc_count_box_findings_one_remainder_per_line"));
    });

    test("I10: a saved line or finding refuses an update and a delete (BR13)", async () => {
        const frozen = check("qc_inspection_lines_frozen");
        const saved = [parentLine, finding({ id: FINDING_ID })];
        expect(await refusalOf(...saved, `UPDATE "qc_count_box_lines" SET "box_count" = 33 WHERE "id" = '${LINE_ID}'`)).toEqual(frozen);
        expect(await refusalOf(parentLine, `DELETE FROM "qc_count_box_lines" WHERE "id" = '${LINE_ID}'`)).toEqual(frozen);
        expect(await refusalOf(...saved, `UPDATE "qc_count_box_findings" SET "content_qty" = 29 WHERE "id" = '${FINDING_ID}'`)).toEqual(frozen);
        expect(await refusalOf(...saved, `DELETE FROM "qc_count_box_findings" WHERE "id" = '${FINDING_ID}'`)).toEqual(frozen);
        expect(await refusalOf(...saved, `TRUNCATE "qc_count_box_findings", "qc_count_box_lines"`)).toBeNull();
    });

    test("D11: a count with lines cannot be deleted", async () => {
        expect(await refusalOf(parentLine, `DELETE FROM "qc_counts" WHERE "id" = '${COUNT_ID}'`)).toEqual(restricted("qc_count_box_lines_count_id_fkey"));
    });

    test("I11: a notification has exactly the source of its type", async () => {
        const notification = (type: string, payment: string, countId: string, id = "new"): string => `
            INSERT INTO "notifications" ("id", "slug", "account_id", "type", "po_id", "payment_id", "count_id", "category")
            VALUES ('${id}', 'ntf-${id}', 'acc', '${type}', 'po', ${payment}, ${countId}, 'IMPORT')`;
        const countId = `'${COUNT_ID}'`;
        expect(await refusalOf(notification("PO_PAYMENT_RECORDED", "'pay-2'", "NULL"))).toBeNull();
        expect(await refusalOf(notification("QC_COUNT_DIFFERENCE", "NULL", countId))).toBeNull();
        for (const statement of [
            notification("PO_PAYMENT_RECORDED", "NULL", "NULL"), notification("PO_PAYMENT_RECORDED", "'pay-2'", countId),
            notification("QC_COUNT_DIFFERENCE", "NULL", "NULL"), notification("QC_COUNT_DIFFERENCE", "'pay-2'", countId),
            notification("QC_COUNT_DIFFERENCE", "'pay-2'", "NULL"), notification("PO_PAYMENT_RECORDED", "NULL", countId),
        ]) expect(await refusalOf(statement)).toEqual(check("notifications_source_check"));
        expect(await refusalOf(notification("QC_COUNT_DIFFERENCE", "NULL", countId, "a"), notification("QC_COUNT_DIFFERENCE", "NULL", countId, "b")))
            .toEqual(unique("notifications_account_id_count_id_key"));
        expect(await refusalOf(notification("QC_COUNT_DIFFERENCE", "NULL", countId), `DELETE FROM "qc_counts" WHERE "id" = ${countId}`))
            .toEqual(restricted("notifications_count_id_fkey"));
    });
});

describe("qc_lot_count on the migrated database", () => {
    test("the public tables carry the rules and the triggers", async () => {
        const { rows: constraints } = await client.query<{ conname: string }>(`
            SELECT c."conname"::text AS "conname" FROM pg_constraint c JOIN pg_namespace n ON n."oid" = c."connamespace"
             WHERE n."nspname" = 'public' AND c."conname" IN ('qc_counts_opened_boxes_check', 'qc_counts_reason_check', 'qc_count_box_lines_values_check',
               'qc_count_box_findings_values_check', 'notifications_source_check', 'qc_count_box_lines_count_id_fkey', 'qc_count_box_findings_line_id_fkey',
               'notifications_count_id_fkey')`);
        expect(constraints).toHaveLength(8);
        const { rows: triggers } = await client.query<{ table: string }>(`
            SELECT c."relname"::text AS "table" FROM pg_trigger t JOIN pg_class c ON c."oid" = t."tgrelid" JOIN pg_namespace n ON n."oid" = c."relnamespace"
             WHERE n."nspname" = 'public' AND t."tgfoid" = 'public.qc_inspection_lines_frozen_guard'::regproc ORDER BY 1`);
        expect(triggers.map((row) => row.table)).toEqual(expect.arrayContaining(["qc_count_box_findings", "qc_count_box_lines"]));
    });
});
