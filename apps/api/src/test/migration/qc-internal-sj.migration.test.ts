import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import { sql } from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T25 of docs/plans/2026-12-22-qc-auto-sj.md: the real migration.sql of qc_internal_sj runs on a scratch schema that holds
// qc_incomings as it was before it, with old rows (L483). search_path puts the scratch schema first, so the trigger function of the
// migration lands in the scratch schema and guards the scratch table. Public tables are only read. Every fixture value is a bind
// parameter of the `sql` tag, and a run that crashed is cleaned by the first statement. Rules: final-decision data.md I22 and I23.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_internal_sj_migration";
const uuid = (tail: number): string => `5a1e7c2b-0000-4000-9000-${String(tail).padStart(12, "0")}`;

// A waits for its receipt. B was received with an SJ number equal to its internal number, so equal texts without the mark (I22).
// C was received with a real SJ number. D was received, then cancelled by a full correction that keeps its receipt.
// E and F were received with an empty and a padded SJ number: no CHECK on "delivery_note_number" existed, so such old rows can exist (C1).
const INCOMING = { a: uuid(1), b: uuid(2), c: uuid(3), d: uuid(4), e: uuid(6), f: uuid(7) };
const NUMBER = "SJ-2612-IMP-005";
const RECEIVED_ON = "2026-12-22";
const REAL_NUMBER = "SJ/XII/778";

const client = new Client({ connectionString: env.DATABASE_URL });
let migrationSql = "";
let oldRowsBefore: unknown;

/** A fixture statement: a constant text, or a `sql` query whose values are bind parameters, never SQL text (D04). */
type Statement = string | QueryConfig<unknown[]>;

type IncomingRow = {
    id: string;
    status: "AWAITING_RECEIPT" | "QUANTITY_CHECK" | "CANCELLED";
    delivery_note_number: string | null;
    delivery_note_date: string | null;
    internal_batch_number: string | null;
    received_on: string | null;
};

const waiting = (id: string): IncomingRow => ({ id, status: "AWAITING_RECEIPT", delivery_note_number: null, delivery_note_date: null, internal_batch_number: null, received_on: null });
const received = (id: string, sjNumber: string, internalNumber: string | null): IncomingRow =>
    ({ id, status: "QUANTITY_CHECK", delivery_note_number: sjNumber, delivery_note_date: "2026-12-01", internal_batch_number: internalNumber, received_on: "2026-12-02" });

/** One Incoming; a row past the receipt has a receipt, and a cancelled one the cancel data. After the migration, `marked` sets the mark. */
const insertIncoming = (row: IncomingRow, marked?: boolean): Statement => {
    const receiptId = row.received_on === null ? null : `rcpt-${row.id}`;
    const cancelledAt = row.status === "CANCELLED" ? "2026-12-03" : null;
    const cancelReason = row.status === "CANCELLED" ? "Koreksi penuh" : null;
    return marked === undefined
        ? sql`
            INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id", "delivery_note_number",
              "delivery_note_date", "internal_batch_number", "status", "received_on", "receipt_id", "cancelled_at", "cancel_reason", "delivery_note_document_required",
              "created_by", "created_by_id", "updated_at")
            VALUES (${row.id}, ${`qci-${row.id}`}, ${`QCI-${row.id.slice(-2)}`}, 'po', 'wh-qc', 'wh-rm', ${row.delivery_note_number}, ${row.delivery_note_date},
              ${row.internal_batch_number}, ${row.status}, ${row.received_on}, ${receiptId}, ${cancelledAt}, ${cancelReason}, false,
              'a@test.local', 'actor-1', '2026-12-01')`
        : sql`
            INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id", "delivery_note_number",
              "delivery_note_date", "internal_batch_number", "status", "received_on", "receipt_id", "cancelled_at", "cancel_reason", "delivery_note_document_required",
              "created_by", "created_by_id", "updated_at", "delivery_note_number_internal")
            VALUES (${row.id}, ${`qci-${row.id}`}, ${`QCI-${row.id.slice(-2)}`}, 'po', 'wh-qc', 'wh-rm', ${row.delivery_note_number}, ${row.delivery_note_date},
              ${row.internal_batch_number}, ${row.status}, ${row.received_on}, ${receiptId}, ${cancelledAt}, ${cancelReason}, false,
              'a@test.local', 'actor-1', '2026-12-01', ${marked})`;
};

/**
 * "Tidak ada nomor SJ" in the write order of the receive (data.md I23): the Incoming stores the number (I19), then the SJ data while
 * the status is still AWAITING_RECEIPT, then the receipt, the status, and the mark in one update. The SJ date is Tanggal terima (BR65).
 */
const receiveMarked = (id: string, sjDate: string | null = RECEIVED_ON): Statement[] => [
    sql`UPDATE "qc_incomings" SET "internal_batch_number" = ${NUMBER} WHERE "id" = ${id}`,
    sql`UPDATE "qc_incomings" SET "delivery_note_number" = ${NUMBER}, "delivery_note_date" = ${sjDate}, "delivery_note_document_required" = true WHERE "id" = ${id}`,
    sql`
        UPDATE "qc_incomings" SET "status" = 'QUANTITY_CHECK', "received_on" = ${RECEIVED_ON}, "receipt_id" = ${`rcpt-${id}`},
          "version" = "version" + 1, "delivery_note_number_internal" = true
        WHERE "id" = ${id}`,
];
/** "Ubah Terima Fisik" replaces the internal SJ number with the real number and its date; the mark goes (BR68, BR69). */
const replaceSj = (id: string, number: string, sjDate: string | null): Statement =>
    sql`UPDATE "qc_incomings" SET "delivery_note_number" = ${number}, "delivery_note_date" = ${sjDate}, "delivery_note_number_internal" = false WHERE "id" = ${id}`;
const setSj = (id: string, number: string | null, sjDate: string | null): Statement =>
    sql`UPDATE "qc_incomings" SET "delivery_note_number" = ${number}, "delivery_note_date" = ${sjDate} WHERE "id" = ${id}`;
const setSjDate = (id: string, sjDate: string): Statement => sql`UPDATE "qc_incomings" SET "delivery_note_date" = ${sjDate} WHERE "id" = ${id}`;
const setMark = (id: string, marked: boolean): Statement => sql`UPDATE "qc_incomings" SET "delivery_note_number_internal" = ${marked} WHERE "id" = ${id}`;
/** The internal number, its date, and the mark of a marked receipt, back in one statement. */
const restoreMarked = (id: string): Statement =>
    sql`UPDATE "qc_incomings" SET "delivery_note_number" = ${NUMBER}, "delivery_note_date" = ${RECEIVED_ON}, "delivery_note_number_internal" = true WHERE "id" = ${id}`;
/** A full correction cancels the Incoming and keeps its receipt (data.md I22). */
const cancel = (id: string): Statement =>
    sql`UPDATE "qc_incomings" SET "status" = 'CANCELLED', "cancelled_at" = '2026-12-23', "cancel_reason" = 'Koreksi penuh' WHERE "id" = ${id}`;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc internal SJ migration test needs a _test database");
    migrationSql = await readMigration("qc_internal_sj");
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.query(`CREATE SCHEMA "${SCHEMA}"`);
    await client.query(`SET search_path TO "${SCHEMA}", public`);
    // The copy goes back to the table before the migration: LIKE copies no index, no trigger, and no foreign key. The dropped column
    // takes the CHECK of I22 with it, so the copy keeps only the CHECK rules of the older migrations.
    await client.query(`CREATE TABLE "qc_incomings" (LIKE public."qc_incomings" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`);
    await client.query(`ALTER TABLE "qc_incomings" DROP COLUMN "delivery_note_number_internal", ADD PRIMARY KEY ("id")`);
    for (const statement of [
        insertIncoming({ ...waiting(INCOMING.a), delivery_note_number: "SJ-A", delivery_note_date: "2026-12-01" }),
        insertIncoming(received(INCOMING.b, "SJ-2612-IMP-001", "SJ-2612-IMP-001")),
        insertIncoming(received(INCOMING.c, "SJ/XII/100", null)),
        insertIncoming({ ...received(INCOMING.d, "SJ-D", null), status: "CANCELLED" }),
        insertIncoming(received(INCOMING.e, "", null)),
        insertIncoming(received(INCOMING.f, " SJ-F ", null)),
    ]) await client.query(statement);
    oldRowsBefore = await oldRows();
    await client.query(migrationSql);});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.end();
});

async function readMigration(name: string): Promise<string> {
    const folder = readdirSync(MIGRATIONS).find((candidate) => new RegExp(`^\\d{14}_${name}$`).test(candidate));
    if (!folder) throw new Error(`the migration ${name} does not exist`);
    return Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text();
}

/** Every column of every old row that existed before the migration, by id; the new column is left out. */
async function oldRows(): Promise<unknown> {
    const { rows } = await client.query(
        `SELECT jsonb_agg(to_jsonb(i) - 'delivery_note_number_internal' ORDER BY i."id") AS "incomings" FROM "${SCHEMA}"."qc_incomings" i`,
    );
    return rows[0];
}

type Refusal = { code: string; constraint?: string | undefined; message: string } | null;

/** Runs the statements in one transaction that always rolls back. Returns the first refusal, or null. */
async function refusalOf(...statements: Statement[]): Promise<Refusal> {
    await client.query("BEGIN");
    try {
        for (const statement of statements) await client.query(statement);
        return null;
    } catch (error) {
        const { code, constraint, message } = error as { code?: string; constraint?: string; message?: string };
        return { code: code ?? "unknown", constraint, message: message ?? "" };
    } finally {
        await client.query("ROLLBACK");
    }
}

type SjState = { status: string; delivery_note_number: string | null; delivery_note_date: string | null; delivery_note_number_internal: boolean; receipt_id: string | null };

/** Runs the statements in one transaction that always rolls back, and returns the SJ data of the Incoming before the rollback. */
async function sjAfter(id: string, ...statements: Statement[]): Promise<SjState | undefined> {
    await client.query("BEGIN");
    try {
        for (const statement of statements) await client.query(statement);
        const { rows } = await client.query<SjState>(sql`
            SELECT "status"::text AS "status", "delivery_note_number", to_char("delivery_note_date", 'YYYY-MM-DD') AS "delivery_note_date", "delivery_note_number_internal", "receipt_id"
            FROM "qc_incomings" WHERE "id" = ${id}`);
        return rows[0];
    } finally {
        await client.query("ROLLBACK");
    }
}

const check = (constraint: string) => ({ code: "23514", constraint });
// The guard raises check_violation with the trigger name as CONSTRAINT and as the message prefix (isPrismaCheckViolationOn).
const guard = (trigger: string) => ({ code: "23514", constraint: trigger, message: expect.stringMatching(new RegExp(`^${trigger}: `)) });
const I22 = check("qc_incomings_internal_delivery_note_check");
const I23 = guard("qc_incomings_delivery_note_guard");

describe("qc_internal_sj on the schema before the migration", () => {
    test("keeps every old row equal by id; every old row gets false, also the one whose SJ number equals its internal number", async () => {
        expect(await oldRows()).toEqual(oldRowsBefore);
        const { rows } = await client.query(`
            SELECT "id", "delivery_note_number" = "internal_batch_number" AS "equal_texts", "delivery_note_number_internal" FROM "qc_incomings" ORDER BY "id"`);
        expect(rows).toEqual([
            { id: INCOMING.a, equal_texts: null, delivery_note_number_internal: false },
            { id: INCOMING.b, equal_texts: true, delivery_note_number_internal: false },
            { id: INCOMING.c, equal_texts: null, delivery_note_number_internal: false },
            { id: INCOMING.d, equal_texts: null, delivery_note_number_internal: false },
            { id: INCOMING.e, equal_texts: null, delivery_note_number_internal: false },
            { id: INCOMING.f, equal_texts: null, delivery_note_number_internal: false },
        ]);
    });

    test("I23 skips a status update of an old received row with an empty or a padded SJ number", async () => {
        for (const id of [INCOMING.e, INCOMING.f]) {
            expect(await refusalOf(sql`UPDATE "qc_incomings" SET "status" = 'QUALITY_CHECK', "version" = "version" + 1 WHERE "id" = ${id}`)).toBeNull();
        }
    });

    test("I23 accepts: edits of the SJ number and date before the receipt, to a value and back to NULL", async () => {
        expect(await refusalOf(setSj(INCOMING.a, "SJ-A2", "2026-12-05"), setSj(INCOMING.a, null, null))).toBeNull();
        expect(await sjAfter(INCOMING.a, setSj(INCOMING.a, "SJ-A2", "2026-12-05")))
            .toMatchObject({ status: "AWAITING_RECEIPT", delivery_note_number: "SJ-A2", delivery_note_date: "2026-12-05", delivery_note_number_internal: false });
    });

    test("I22, I23 accept the write order of the receive with Tidak ada nomor SJ; the receipt holds the mark", async () => {
        expect(await sjAfter(INCOMING.a, ...receiveMarked(INCOMING.a))).toEqual({
            status: "QUANTITY_CHECK", delivery_note_number: NUMBER, delivery_note_date: RECEIVED_ON, delivery_note_number_internal: true, receipt_id: `rcpt-${INCOMING.a}`,
        });
    });

    test("I23 accepts the first replacement: the real number and its date, without the mark", async () => {
        expect(await sjAfter(INCOMING.a, ...receiveMarked(INCOMING.a), replaceSj(INCOMING.a, REAL_NUMBER, "2026-12-21"))).toEqual({
            status: "QUANTITY_CHECK", delivery_note_number: REAL_NUMBER, delivery_note_date: "2026-12-21", delivery_note_number_internal: false, receipt_id: `rcpt-${INCOMING.a}`,
        });
    });

    test("I22 accepts a full correction that keeps the receipt and the mark", async () => {
        expect(await sjAfter(INCOMING.a, ...receiveMarked(INCOMING.a), cancel(INCOMING.a))).toEqual({
            status: "CANCELLED", delivery_note_number: NUMBER, delivery_note_date: RECEIVED_ON, delivery_note_number_internal: true, receipt_id: `rcpt-${INCOMING.a}`,
        });
    });

    test("I23 skips an update that changes none of the SJ columns of a marked receipt", async () => {
        const marked = receiveMarked(INCOMING.a);
        expect(await refusalOf(...marked, sql`UPDATE "qc_incomings" SET "version" = "version" + 1 WHERE "id" = ${INCOMING.a}`)).toBeNull();
        // Prisma sends unchanged values too.
        expect(await refusalOf(...marked, setSj(INCOMING.a, NUMBER, RECEIVED_ON), setMark(INCOMING.a, true))).toBeNull();
    });

    test("I22 refuses a marked waiting row, by insert and by update", async () => {
        const row = { ...waiting(uuid(5)), delivery_note_number: "SJ-2612-IMP-006", delivery_note_date: "2026-12-01", internal_batch_number: "SJ-2612-IMP-006" };
        expect(await refusalOf(insertIncoming(row, true))).toMatchObject(I22);
        expect(await refusalOf(insertIncoming(row, false))).toBeNull();
        expect(await refusalOf(
            sql`UPDATE "qc_incomings" SET "internal_batch_number" = ${NUMBER}, "delivery_note_number" = ${NUMBER}, "delivery_note_number_internal" = true WHERE "id" = ${INCOMING.a}`,
        )).toMatchObject(I22);
    });

    test("I22 refuses a mark without an SJ date at the receipt", async () => {
        expect(await refusalOf(...receiveMarked(INCOMING.a, null))).toMatchObject(I22);
    });

    test("I23 refuses a second replacement, and the mark back after the first", async () => {
        const replaced = [...receiveMarked(INCOMING.a), replaceSj(INCOMING.a, REAL_NUMBER, "2026-12-21")];
        expect(await refusalOf(...replaced, replaceSj(INCOMING.a, "SJ/XII/779", "2026-12-21"))).toMatchObject(I23);
        expect(await refusalOf(...replaced, setSjDate(INCOMING.a, "2026-12-20"))).toMatchObject(I23);
        // The number, the date, and the mark back in one statement: I22 holds for that row, so only I23 refuses it (C8).
        expect(await refusalOf(...replaced, restoreMarked(INCOMING.a))).toMatchObject(I23);
    });

    test("I23 refuses a replacement with the internal number or without a date", async () => {
        const marked = receiveMarked(INCOMING.a);
        expect(await refusalOf(...marked, replaceSj(INCOMING.a, NUMBER, "2026-12-21"))).toMatchObject(I23);
        expect(await refusalOf(...marked, replaceSj(INCOMING.a, REAL_NUMBER, null))).toMatchObject(I23);
    });

    // I17 whitespace set (C1): an empty number, whitespace only, and the internal number with padding are no real number.
    test.each([
        ["an empty number", ""],
        ["whitespace only", " \t\u00A0"],
        ["the internal number with padding", ` ${NUMBER} `],
    ])("I23 refuses a replacement with %s", async (_name, number) => {
        expect(await refusalOf(...receiveMarked(INCOMING.a), replaceSj(INCOMING.a, number, "2026-12-21"))).toMatchObject(I23);
    });

    test("I23 refuses a date-only change after the receipt, with the mark and on an old real number", async () => {
        expect(await refusalOf(...receiveMarked(INCOMING.a), setSjDate(INCOMING.a, "2026-12-20"))).toMatchObject(I23);
        expect(await refusalOf(setSjDate(INCOMING.c, "2026-11-30"))).toMatchObject(I23);
        // A real SJ number stays fixed (BR69).
        expect(await refusalOf(setSj(INCOMING.c, REAL_NUMBER, "2026-12-01"))).toMatchObject(I23);
    });

    test("I23 refuses the mark after the receipt, also on an old row whose SJ number equals its internal number", async () => {
        expect(await refusalOf(setMark(INCOMING.b, true))).toMatchObject(I23);
    });

    test("I23 refuses a change after a cancellation, of a marked receipt and of an old cancelled row", async () => {
        expect(await refusalOf(...receiveMarked(INCOMING.a), cancel(INCOMING.a), replaceSj(INCOMING.a, REAL_NUMBER, "2026-12-21"))).toMatchObject(I23);
        expect(await refusalOf(setSj(INCOMING.d, REAL_NUMBER, "2026-12-01"))).toMatchObject(I23);
    });
});

describe("qc_internal_sj on the migrated database", () => {
    test("the public table carries the column with false as default, the CHECK of I22, and the trigger of I23", async () => {
        const { rows: columns } = await client.query(`
            SELECT "data_type", "is_nullable", "column_default" FROM information_schema.columns
             WHERE "table_schema" = 'public' AND "table_name" = 'qc_incomings' AND "column_name" = 'delivery_note_number_internal'`);
        expect(columns).toEqual([{ data_type: "boolean", is_nullable: "NO", column_default: "false" }]);

        const { rows: constraints } = await client.query(`
            SELECT c."conname"::text AS "conname" FROM pg_constraint c JOIN pg_namespace n ON n."oid" = c."connamespace"
             WHERE n."nspname" = 'public' AND c."conname" = 'qc_incomings_internal_delivery_note_check'`);
        expect(constraints).toEqual([{ conname: "qc_incomings_internal_delivery_note_check" }]);

        const { rows: triggers } = await client.query(`
            SELECT t."tgname"::text AS "trigger", c."relname"::text AS "table", p."proname"::text AS "function"
              FROM pg_trigger t JOIN pg_class c ON c."oid" = t."tgrelid" JOIN pg_namespace n ON n."oid" = c."relnamespace"
              JOIN pg_proc p ON p."oid" = t."tgfoid"
             WHERE n."nspname" = 'public' AND t."tgname" = 'qc_incomings_delivery_note_guard'`);
        expect(triggers).toEqual([{ trigger: "qc_incomings_delivery_note_guard", table: "qc_incomings", function: "qc_incomings_delivery_note_guard" }]);
    });
});
