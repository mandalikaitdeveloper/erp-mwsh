import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import { sql } from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T8 of docs/plans/2026-12-21-qc-receipt-batch-per-row.md: the real migration.sql of qc_internal_batch runs on a scratch schema that
// holds qc_incomings, qc_lots, and qc_lot_batch_changes as they were before it, with old rows (L483). search_path puts the scratch
// schema first, so the trigger functions of the migration read the scratch tables. Public tables are only read. Every fixture value
// is a bind parameter of the `sql` tag, and a run that crashed is cleaned by the first statement. Rules: final-decision data.md I17 to I21.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_internal_batch_migration";
const uuid = (tail: number): string => `9c3f4e5d-0000-4000-9000-${String(tail).padStart(12, "0")}`;

// Incoming A gets the number in the tests; B never has one. Lot A3 holds a supplier batch equal to a number that A may not take (I19).
const INCOMING = { a: uuid(1), b: uuid(2) };
const ITEM = { a: uuid(3), b: uuid(4) };
const LOT = { a1: uuid(11), a2: uuid(12), a3: uuid(13), b1: uuid(21) };
const NUMBER = "SJ-2612-IMP-001";
const LOT_A3_BATCH = "SJ-2612-IMP-009";

const client = new Client({ connectionString: env.DATABASE_URL });
let migrationSql = "";
let oldRowsBefore: unknown;

/** A fixture statement: a constant text, or a `sql` query whose values are bind parameters, never SQL text (D04). */
type Statement = string | QueryConfig<unknown[]>;

const insertIncoming = (id: string, number?: string): Statement => number === undefined
    ? sql`
        INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
          "delivery_note_number", "delivery_note_date", "delivery_note_document_required", "created_by", "created_by_id", "updated_at")
        VALUES (${id}, ${`qci-${id}`}, ${`QCI-${id.slice(-2)}`}, 'po', 'wh-qc', 'wh-rm', ${`SJ-${id.slice(-2)}`}, '2026-12-01', false,
          'a@test.local', 'actor-1', '2026-12-01')`
    : sql`
        INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
          "delivery_note_number", "delivery_note_date", "delivery_note_document_required", "created_by", "created_by_id", "updated_at", "internal_batch_number")
        VALUES (${id}, ${`qci-${id}`}, ${`QCI-${id.slice(-2)}`}, 'po', 'wh-qc', 'wh-rm', ${`SJ-${id.slice(-2)}`}, '2026-12-01', false,
          'a@test.local', 'actor-1', '2026-12-01', ${number})`;
/** One open lot (hold_qty above 0). After the migration, `marked` sets supplier_batch_internal. */
const insertLot = (id: string, incoming: string, item: string, batch: string | null, marked?: boolean): Statement => marked === undefined
    ? sql`
        INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "item_id", "item_type", "qc_warehouse_id",
          "supplier_batch", "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "stock_place", "updated_at")
        VALUES (${id}, ${`lot-${id}`}, ${`LOT-${id.slice(-2)}`}, ${incoming}, ${item}, 'poi', 'itm', 'RM', 'wh-qc', ${batch}, ${`ri-${id}`}, 100, 100,
          100, 'QC_WAREHOUSE', '2026-12-01')`
    : sql`
        INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "item_id", "item_type", "qc_warehouse_id",
          "supplier_batch", "receipt_item_id", "received_qty", "accepted_qty", "hold_qty", "stock_place", "updated_at", "supplier_batch_internal")
        VALUES (${id}, ${`lot-${id}`}, ${`LOT-${id.slice(-2)}`}, ${incoming}, ${item}, 'poi', 'itm', 'RM', 'wh-qc', ${batch}, ${`ri-${id}`}, 100, 100,
          100, 'QC_WAREHOUSE', '2026-12-01', ${marked})`;
const insertChange = (lot: string, old: string | null, next: string, marks?: { old: boolean; next: boolean }): Statement => marks === undefined
    ? sql`
        INSERT INTO "qc_lot_batch_changes" ("id", "slug", "lot_id", "old_value", "new_value", "changed_by", "changed_by_id")
        VALUES (gen_random_uuid(), 'qcbc-' || gen_random_uuid(), ${lot}, ${old}, ${next}, 'gudang@test.local', 'account-gudang')`
    : sql`
        INSERT INTO "qc_lot_batch_changes" ("id", "slug", "lot_id", "old_value", "new_value", "changed_by", "changed_by_id", "old_internal", "new_internal")
        VALUES (gen_random_uuid(), 'qcbc-' || gen_random_uuid(), ${lot}, ${old}, ${next}, 'gudang@test.local', 'account-gudang', ${marks.old}, ${marks.next})`;
const setNumber = (incoming: string, number: string | null): Statement =>
    sql`UPDATE "qc_incomings" SET "internal_batch_number" = ${number} WHERE "id" = ${incoming}`;
const setLot = (lot: string, batch: string | null, marked: boolean): Statement =>
    sql`UPDATE "qc_lots" SET "supplier_batch" = ${batch}, "supplier_batch_internal" = ${marked} WHERE "id" = ${lot}`;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc internal batch migration test needs a _test database");
    migrationSql = await readMigration("qc_internal_batch");
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.query(`CREATE SCHEMA "${SCHEMA}"`);
    await client.query(`SET search_path TO "${SCHEMA}", public`);
    // The copies go back to the tables before the migration: LIKE copies no index, no trigger, and no foreign key. A dropped column
    // takes its CHECK with it (I17 on the number, I20, I21), so each copy keeps only the CHECK rules of the older migrations.
    for (const table of ["qc_incomings", "qc_lots", "qc_lot_batch_changes"]) {
        await client.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`);
    }
    await client.query(`ALTER TABLE "qc_incomings" DROP COLUMN "internal_batch_number", ADD PRIMARY KEY ("id")`);
    await client.query(`ALTER TABLE "qc_lots" DROP COLUMN "supplier_batch_internal", ADD PRIMARY KEY ("id")`);
    await client.query(`ALTER TABLE "qc_lot_batch_changes" DROP COLUMN "old_internal", DROP COLUMN "new_internal"`);
    for (const statement of [
        insertIncoming(INCOMING.a),
        insertIncoming(INCOMING.b),
        insertLot(LOT.a1, INCOMING.a, ITEM.a, "B-2411"),
        insertLot(LOT.a2, INCOMING.a, ITEM.a, null),
        insertLot(LOT.a3, INCOMING.a, ITEM.b, LOT_A3_BATCH),
        insertLot(LOT.b1, INCOMING.b, ITEM.a, null),
        insertChange(LOT.a1, null, "B-2411"),
    ]) await client.query(statement);
    oldRowsBefore = await oldRows();
    await client.query(migrationSql);
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.end();
});

async function readMigration(name: string): Promise<string> {
    const folder = readdirSync(MIGRATIONS).find((candidate) => new RegExp(`^\\d{14}_${name}$`).test(candidate));
    if (!folder) throw new Error(`the migration ${name} does not exist`);
    return Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text();
}

/** Every column of every old row that existed before the migration, by table and id; the new columns are left out. */
async function oldRows(): Promise<unknown> {
    const { rows } = await client.query(`
        SELECT (SELECT jsonb_agg(to_jsonb(i) - 'internal_batch_number' ORDER BY i."id") FROM "${SCHEMA}"."qc_incomings" i) AS "incomings",
               (SELECT jsonb_agg(to_jsonb(l) - 'supplier_batch_internal' ORDER BY l."id") FROM "${SCHEMA}"."qc_lots" l) AS "lots",
               (SELECT jsonb_agg(to_jsonb(c) - 'old_internal' - 'new_internal' ORDER BY c."id") FROM "${SCHEMA}"."qc_lot_batch_changes" c) AS "changes"`);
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
const check = (constraint: string) => ({ code: "23514", constraint });
const unique = (constraint: string) => ({ code: "23505", constraint });
// The guards raise check_violation with the trigger name as CONSTRAINT and as the message prefix (isPrismaCheckViolationOn).
const guard = (trigger: string) => ({ code: "23514", constraint: trigger, message: expect.stringMatching(new RegExp(`^${trigger}: `)) });

describe("qc_internal_batch on the schema before the migration", () => {
    test("keeps every old row equal by id; old Incomings get NULL, old lots and old change rows get false", async () => {
        expect(await oldRows()).toEqual(oldRowsBefore);
        const { rows } = await client.query(`
            SELECT (SELECT jsonb_agg("internal_batch_number") FROM "qc_incomings") AS "numbers",
                   (SELECT jsonb_agg("supplier_batch_internal") FROM "qc_lots") AS "marks",
                   (SELECT jsonb_agg(jsonb_build_array("old_internal", "new_internal")) FROM "qc_lot_batch_changes") AS "change_marks"`);
        expect(rows).toEqual([{ numbers: [null, null], marks: [false, false, false, false], change_marks: [[false, false]] }]);
    });

    test("I17: the number has no whitespace at an end; whitespace inside and 100 characters pass", async () => {
        const rule = check("qc_incomings_internal_batch_number_check");
        for (const number of [NUMBER, "SJ 2612", "SJ\u00A02612", "x".repeat(100)]) expect(await refusalOf(setNumber(INCOMING.b, number))).toBeNull();
        for (const number of ["", ` ${NUMBER}`, `${NUMBER} `, `\t${NUMBER}`, `${NUMBER}\n`, `\u00A0${NUMBER}`, `${NUMBER}\u3000`, `\uFEFF${NUMBER}`]) {
            expect(await refusalOf(setNumber(INCOMING.b, number))).toMatchObject(rule);
        }
        // VARCHAR(100) bounds the length (data.md I17): a value too long, not a named rule.
        expect(await refusalOf(setNumber(INCOMING.b, "x".repeat(101)))).toMatchObject({ code: "22001" });
    });

    test("I18: a second Incoming with the same number fails, by update and by insert; several NULL values pass", async () => {
        const rule = unique("qc_incomings_internal_batch_number_key");
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER), setNumber(INCOMING.b, NUMBER))).toMatchObject(rule);
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER), insertIncoming(uuid(5), NUMBER))).toMatchObject(rule);
        expect(await refusalOf(insertIncoming(uuid(5)), insertIncoming(uuid(6)))).toBeNull();
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER), setNumber(INCOMING.b, "SJ-2612-IMP-002"))).toBeNull();
    });

    test("I19: NULL to a value passes once; a change of a set number and a set number back to NULL fail", async () => {
        const rule = guard("qc_incomings_internal_batch_guard");
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER))).toBeNull();
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER), setNumber(INCOMING.a, "SJ-2612-IMP-002"))).toMatchObject(rule);
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER), setNumber(INCOMING.a, null))).toMatchObject(rule);
        // The trigger fires only on a changed number, so another column of a numbered Incoming still updates.
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER), setNumber(INCOMING.a, NUMBER))).toBeNull();
        expect(await refusalOf(setNumber(INCOMING.a, NUMBER), sql`UPDATE "qc_incomings" SET "version" = "version" + 1 WHERE "id" = ${INCOMING.a}`)).toBeNull();
    });

    test("I19: NULL to a value equal to the batch of an unmarked lot of the Incoming fails; a lot of another Incoming does not count", async () => {
        const rule = guard("qc_incomings_internal_batch_guard");
        expect(await refusalOf(setNumber(INCOMING.a, LOT_A3_BATCH))).toMatchObject(rule);
        expect(await refusalOf(setNumber(INCOMING.a, "B-2411"))).toMatchObject(rule);
        expect(await refusalOf(setNumber(INCOMING.b, LOT_A3_BATCH))).toBeNull();
    });

    test("I20: a marked lot has the number of its Incoming; an unmarked lot never has it", async () => {
        const rule = guard("qc_lots_internal_batch_guard");
        const numbered = setNumber(INCOMING.a, NUMBER);
        expect(await refusalOf(numbered, setLot(LOT.a2, NUMBER, true))).toBeNull();
        expect(await refusalOf(numbered, insertLot(uuid(14), INCOMING.a, ITEM.a, NUMBER, true))).toBeNull();
        // BR62: a supplier batch replaces the number, and the mark goes.
        expect(await refusalOf(numbered, setLot(LOT.a2, NUMBER, true), setLot(LOT.a2, "B-2413", false))).toBeNull();

        expect(await refusalOf(numbered, setLot(LOT.a2, "B-2413", true))).toMatchObject(rule);
        expect(await refusalOf(numbered, insertLot(uuid(14), INCOMING.a, ITEM.a, "B-2413", true))).toMatchObject(rule);
        expect(await refusalOf(numbered, setLot(LOT.a2, NUMBER, false))).toMatchObject(rule);
        expect(await refusalOf(numbered, insertLot(uuid(14), INCOMING.a, ITEM.a, NUMBER, false))).toMatchObject(rule);
        expect(await refusalOf(numbered, setLot(LOT.a2, null, true))).toMatchObject(rule);
        // An Incoming without a number: the mark has no value to equal, and a marked lot without a batch meets the CHECK.
        expect(await refusalOf(setLot(LOT.b1, "B-2413", true))).toMatchObject(rule);
        expect(await refusalOf(setLot(LOT.b1, null, true))).toMatchObject(check("qc_lots_internal_batch_check"));
    });

    test("I20: a lot never moves to another Incoming; an update of another column passes", async () => {
        const rule = guard("qc_lots_internal_batch_guard");
        expect(await refusalOf(sql`UPDATE "qc_lots" SET "incoming_id" = ${INCOMING.b} WHERE "id" = ${LOT.a1}`)).toMatchObject(rule);
        expect(await refusalOf(sql`UPDATE "qc_lots" SET "version" = "version" + 1 WHERE "id" = ${LOT.a1}`)).toBeNull();
        expect(await refusalOf(setLot(LOT.a1, "B-2412", false))).toBeNull();
    });

    test("I21: a marked value of a change row is the number of the Incoming of the lot; a row has at most one mark", async () => {
        const rule = guard("qc_lot_batch_changes_internal_guard");
        const numbered = setNumber(INCOMING.a, NUMBER);
        expect(await refusalOf(numbered, insertChange(LOT.a2, null, NUMBER, { old: false, next: true }))).toBeNull();
        expect(await refusalOf(numbered, insertChange(LOT.a2, NUMBER, "B-2413", { old: true, next: false }))).toBeNull();
        // A row without a mark skips the trigger, as every old row does.
        expect(await refusalOf(numbered, insertChange(LOT.a2, "B-2412", "B-2413", { old: false, next: false }))).toBeNull();

        expect(await refusalOf(numbered, insertChange(LOT.a2, null, "B-2413", { old: false, next: true }))).toMatchObject(rule);
        expect(await refusalOf(numbered, insertChange(LOT.a2, "B-2412", "B-2413", { old: true, next: false }))).toMatchObject(rule);
        expect(await refusalOf(insertChange(LOT.b1, null, NUMBER, { old: false, next: true }))).toMatchObject(rule);

        // Both marks: the trigger passes when both values are the number, so the CHECK refuses the row.
        expect(await refusalOf(numbered, insertChange(LOT.a2, NUMBER, NUMBER, { old: true, next: true })))
            .toMatchObject(check("qc_lot_batch_changes_internal_check"));
        // A marked old value exists: an Incoming without a number lets the trigger pass, and the CHECK refuses the row.
        expect(await refusalOf(insertChange(LOT.b1, null, "B-2413", { old: true, next: false })))
            .toMatchObject(check("qc_lot_batch_changes_internal_check"));
    });
});

describe("qc_internal_batch on the migrated database", () => {
    test("the public tables carry the unique index of I18, the CHECK rules of I17, I20, and I21, and the three triggers", async () => {
        const { rows: indexes } = await client.query(`
            SELECT c."relname"::text AS "index", t."relname"::text AS "table", i."indisunique" AS "unique", i."indpred" IS NULL AS "no_where",
                   ARRAY(SELECT a."attname"::text FROM unnest(i."indkey"::int2[]) WITH ORDINALITY AS k("attnum", "position")
                           JOIN pg_attribute a ON a."attrelid" = i."indrelid" AND a."attnum" = k."attnum" ORDER BY k."position") AS "columns"
              FROM pg_index i JOIN pg_class c ON c."oid" = i."indexrelid" JOIN pg_class t ON t."oid" = i."indrelid"
              JOIN pg_namespace n ON n."oid" = c."relnamespace"
             WHERE n."nspname" = 'public' AND c."relname" = 'qc_incomings_internal_batch_number_key'`);
        expect(indexes).toEqual([
            { index: "qc_incomings_internal_batch_number_key", table: "qc_incomings", unique: true, no_where: true, columns: ["internal_batch_number"] },
        ]);

        const names = ["qc_incomings_internal_batch_number_check", "qc_lots_internal_batch_check", "qc_lot_batch_changes_internal_check"];
        const { rows: constraints } = await client.query<{ conname: string }>(`
            SELECT c."conname"::text AS "conname" FROM pg_constraint c JOIN pg_namespace n ON n."oid" = c."connamespace"
             WHERE n."nspname" = 'public' AND c."conname" = ANY($1)`, [names]);
        expect(constraints.map((row) => row.conname).sort()).toEqual([...names].sort());

        const { rows: triggers } = await client.query(`
            SELECT t."tgname"::text AS "trigger", c."relname"::text AS "table", p."proname"::text AS "function"
              FROM pg_trigger t JOIN pg_class c ON c."oid" = t."tgrelid" JOIN pg_namespace n ON n."oid" = c."relnamespace"
              JOIN pg_proc p ON p."oid" = t."tgfoid"
             WHERE n."nspname" = 'public'
               AND t."tgname" IN ('qc_incomings_internal_batch_guard', 'qc_lots_internal_batch_guard', 'qc_lot_batch_changes_internal_guard')
             ORDER BY 1`);
        expect(triggers).toEqual([
            { trigger: "qc_incomings_internal_batch_guard", table: "qc_incomings", function: "qc_incomings_internal_batch_guard" },
            { trigger: "qc_lot_batch_changes_internal_guard", table: "qc_lot_batch_changes", function: "qc_lot_batch_changes_internal_guard" },
            { trigger: "qc_lots_internal_batch_guard", table: "qc_lots", function: "qc_lots_internal_batch_guard" },
        ]);
    });
});
