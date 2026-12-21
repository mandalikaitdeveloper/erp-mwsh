import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import { sql } from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T8 of docs/plans/2026-12-19-qc-supplier-batch.md: the real migration.sql of qc_lot_batch_changes runs on a scratch schema that
// holds qc_lots as it was before it, with old rows, as qc-lot-quality.migration.test.ts does. Public tables are only read. Every
// fixture value is a bind parameter of the `sql` tag, and a run that crashed is cleaned by the first statement. Rules: final-decision data.md I12 to I17.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_lot_batch_changes_migration";
const uuid = (tail: number): string => `8b2e3d4c-0000-4000-9000-${String(tail).padStart(12, "0")}`;

const INCOMING = uuid(1);
const ITEM = { a: uuid(2), b: uuid(3), c: uuid(4) };
// Old rows: open lots have an undecided quantity (hold_qty above 0); closed lots have none (I15).
const LOT = {
    batchA: uuid(11), nullA1: uuid(12), nullA2: uuid(13), swapA: uuid(14),
    closedB: uuid(21), rejectedB: uuid(22), partB: uuid(23), closedC: uuid(31),
};
const CHANGE = uuid(51);

const client = new Client({ connectionString: env.DATABASE_URL });
let migrationSql = "";
let oldRowsBefore: unknown;
let precheck: { duplicate: Refusal; malformed: Refusal[] };

/** A fixture statement: a constant text, or a `sql` query whose values are bind parameters, never SQL text (D04, BR1-S1-08). */
type Statement = string | QueryConfig<unknown[]>;

type LotQuantities = { good?: number; hold?: number; reject?: number; status?: "RELEASE" | "REJECT" };
/** One old lot. A test that needs several lots in one transaction passes one statement per lot to refusalOf. */
const insertLot = (id: string, item: string, batch: string | null, q: LotQuantities): Statement => sql`
    INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id", "supplier_batch",
      "receipt_item_id", "received_qty", "accepted_qty", "good_qty", "hold_qty", "reject_qty", "quality_status", "stock_place", "updated_at")
    VALUES (${id}, ${`lot-${id}`}, ${`LOT-${id.slice(-2)}`}, ${INCOMING}, ${item}, 'poi', 'rm', 'wh-qc', ${batch}, ${`ri-${id}`}, 100, 100,
      ${q.good ?? 0}, ${q.hold ?? 0}, ${q.reject ?? 0}, ${q.status ?? null}, 'QC_WAREHOUSE', '2026-12-19')`;
const setBatch = (lot: string, batch: string | null): Statement => sql`UPDATE "qc_lots" SET "supplier_batch" = ${batch} WHERE "id" = ${lot}`;
const change = (values: { id?: string; lot?: string; old: string | null; next: string }): Statement => sql`
    INSERT INTO "qc_lot_batch_changes" ("id", "slug", "lot_id", "old_value", "new_value", "changed_by", "changed_by_id")
    VALUES (${values.id ?? crypto.randomUUID()}, 'qclbc-' || gen_random_uuid(), ${values.lot ?? LOT.nullA1}, ${values.old},
      ${values.next}, 'gudang@test.local', 'account-gudang')`;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc lot batch changes migration test needs a _test database");
    migrationSql = await readMigration("qc_lot_batch_changes");
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.query(`CREATE SCHEMA "${SCHEMA}"`);
    await client.query(`SET search_path TO "${SCHEMA}", public`);
    // The copy goes back to qc_lots before the migration: LIKE copies no index and no trigger, so it has no index of I12 and no
    // trigger of I15. Only the CHECK of I17 is dropped by hand. The key is the target of the history foreign key.
    await client.query(`CREATE TABLE "qc_lots" (LIKE public."qc_lots" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`);
    await client.query(`ALTER TABLE "qc_lots" DROP CONSTRAINT "qc_lots_supplier_batch_check", ADD PRIMARY KEY ("id")`);
    for (const statement of [
        insertLot(LOT.batchA, ITEM.a, "B-2411", { hold: 100 }),
        insertLot(LOT.nullA1, ITEM.a, null, { hold: 100 }),
        insertLot(LOT.nullA2, ITEM.a, null, { hold: 100 }),
        insertLot(LOT.swapA, ITEM.a, "B-2412", { hold: 100 }),
        insertLot(LOT.closedB, ITEM.b, "B-2411", { good: 100, status: "RELEASE" }),
        insertLot(LOT.rejectedB, ITEM.b, "B-9", { reject: 100, status: "REJECT" }),
        // An older lot with a part decision and an undecided rest (BR13). Whitespace inside a batch is valid (I17).
        insertLot(LOT.partB, ITEM.b, "B\u00A02411", { good: 60, hold: 40, status: "RELEASE" }),
        insertLot(LOT.closedC, ITEM.c, null, { good: 100, status: "RELEASE" }),
    ]) await client.query(statement);
    oldRowsBefore = await oldRows();
    // Each refused run rolls back whole, so the committed run below starts from the same rows. migration.sql runs as one file.
    precheck = {
        duplicate: await refusalOf(insertLot(uuid(41), ITEM.a, "B-2411", { hold: 100 }), migrationSql),
        malformed: [],
    };
    for (const batch of ["", " B-2411", "B-2411 ", "\tB-2411", "B-2411\n", "\u00A0B-2411", "B-2411\u3000", "\uFEFFB-2411"]) {
        precheck.malformed.push(await refusalOf(insertLot(uuid(42), ITEM.c, batch, { hold: 100 }), migrationSql));
    }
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

/** Every column of every old lot, by id. */
async function oldRows(): Promise<unknown> {
    const { rows } = await client.query(`SELECT jsonb_agg(to_jsonb(l) ORDER BY l."id") AS "lots" FROM "${SCHEMA}"."qc_lots" l`);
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
// ON DELETE RESTRICT answers 23001 or 23503, by PostgreSQL version (L358).
const restricted = (constraint: string) => ({ code: expect.stringMatching(/^(23001|23503)$/), constraint });

describe("qc_lot_batch_changes on the schema before the migration", () => {
    test("the precheck refuses two lots of one item with the same batch by the name of I12", () => {
        expect(precheck.duplicate).toMatchObject({
            code: "P0001",
            message: "qc_lot_batch_changes precheck: 1 item and supplier batch pairs of qc_lots are on more than one lot (I12)",
        });
    });

    test("the precheck refuses an empty batch and a batch with whitespace at an end by the name of I17", () => {
        expect(precheck.malformed).toHaveLength(8);
        for (const refusal of precheck.malformed) {
            expect(refusal).toMatchObject({
                code: "P0001",
                message: "qc_lot_batch_changes precheck: 1 supplier batches of qc_lots are empty or start or end with whitespace (I17)",
            });
        }
    });

    test("keeps every old lot, with a NULL batch or a set batch, equal by id, and writes no history", async () => {
        expect(await oldRows()).toEqual(oldRowsBefore);
        const { rows } = await client.query<{ empty: string; set: string; history: string }>(`
            SELECT COUNT(*) FILTER (WHERE "supplier_batch" IS NULL)::text AS "empty", COUNT("supplier_batch")::text AS "set",
                   (SELECT COUNT(*) FROM "qc_lot_batch_changes")::text AS "history"
              FROM "qc_lots"`);
        expect(rows).toEqual([{ empty: "3", set: "5", history: "0" }]);
    });

    test("I12: two lots of one item never share a batch, closed lots too; another item and several NULL values pass", async () => {
        const rule = unique("qc_lots_item_supplier_batch_key");
        expect(await refusalOf(insertLot(uuid(61), ITEM.a, "B-2411", { hold: 100 }))).toMatchObject(rule);
        expect(await refusalOf(setBatch(LOT.nullA1, "B-2411"))).toMatchObject(rule);
        expect(await refusalOf(insertLot(uuid(62), ITEM.b, "B-2411", { hold: 100 }))).toMatchObject(rule);
        expect(await refusalOf(insertLot(uuid(63), ITEM.c, "B-2411", { hold: 100 }))).toBeNull();
        expect(await refusalOf(insertLot(uuid(64), ITEM.a, null, { hold: 100 }), insertLot(uuid(65), ITEM.a, null, { hold: 100 }))).toBeNull();
    });

    test("I13: a change row has a valid old and new value, and the new value differs from the old one", async () => {
        const rule = check("qc_lot_batch_changes_values_check");
        expect(await refusalOf(change({ old: null, next: "B-2412" }))).toBeNull();
        expect(await refusalOf(change({ old: "B-2411", next: "B-2412" }))).toBeNull();
        expect(await refusalOf(change({ old: "B 2411", next: "B\u00A02412" }))).toBeNull();
        for (const next of ["", " B-2412", "B-2412 ", "\tB-2412", "B-2412\u00A0", "\u00A0B-2412"]) {
            expect(await refusalOf(change({ old: null, next }))).toMatchObject(rule);
        }
        for (const old of ["", " B-2411", "B-2411\n", "\u00A0B-2411", "B-2411\u00A0"]) {
            expect(await refusalOf(change({ old, next: "B-2412" }))).toMatchObject(rule);
        }
        expect(await refusalOf(change({ old: "B-2412", next: "B-2412" }))).toMatchObject(rule);
    });

    test("I14: a change row refuses an update and a delete; TRUNCATE passes, and the row restricts its lot", async () => {
        const saved = change({ id: CHANGE, lot: LOT.batchA, old: null, next: "B-2411" });
        const frozen = guard("qc_lot_batch_changes_frozen_guard");
        expect(await refusalOf(saved, sql`UPDATE "qc_lot_batch_changes" SET "new_value" = ${"B-2413"} WHERE "id" = ${CHANGE}`)).toMatchObject(frozen);
        expect(await refusalOf(saved, sql`DELETE FROM "qc_lot_batch_changes" WHERE "id" = ${CHANGE}`)).toMatchObject(frozen);
        expect(await refusalOf(saved, `TRUNCATE "qc_lot_batch_changes"`)).toBeNull();
        expect(await refusalOf(saved, sql`DELETE FROM "qc_lots" WHERE "id" = ${LOT.batchA}`)).toMatchObject(restricted("qc_lot_batch_changes_lot_id_fkey"));
    });

    test("I15: a closed lot keeps its batch; a reopened lot, a lot with a part decision, and an open swap change it", async () => {
        const closed = guard("qc_lots_closed_batch_guard");
        expect(await refusalOf(setBatch(LOT.closedB, "B-2413"))).toMatchObject(closed);
        expect(await refusalOf(setBatch(LOT.closedB, null))).toMatchObject(closed);
        expect(await refusalOf(setBatch(LOT.rejectedB, "B-10"))).toMatchObject(closed);
        expect(await refusalOf(setBatch(LOT.closedC, "B-2413"))).toMatchObject(closed);
        // The guard fires only on a changed batch.
        expect(await refusalOf(setBatch(LOT.closedB, "B-2411"))).toBeNull();
        expect(await refusalOf(sql`UPDATE "qc_lots" SET "version" = "version" + 1 WHERE "id" = ${LOT.closedB}`)).toBeNull();

        // A corrected decision gives the quantity back first; the guard reads the old hold_qty, so one statement cannot do both.
        const reopen = sql`UPDATE "qc_lots" SET "good_qty" = 0, "hold_qty" = 100, "quality_status" = NULL WHERE "id" = ${LOT.closedC}`;
        expect(await refusalOf(reopen, setBatch(LOT.closedC, "B-2413"))).toBeNull();
        expect(await refusalOf(sql`UPDATE "qc_lots" SET "good_qty" = 0, "hold_qty" = 100, "quality_status" = NULL, "supplier_batch" = ${"B-2413"}
            WHERE "id" = ${LOT.closedC}`)).toMatchObject(closed);
        expect(await refusalOf(setBatch(LOT.partB, "B-2414"))).toBeNull();

        // A swap of two open lots sets one to NULL for a moment (I17), then writes one history row per changed lot.
        expect(await refusalOf(
            setBatch(LOT.batchA, null), setBatch(LOT.swapA, "B-2411"), setBatch(LOT.batchA, "B-2412"),
            change({ lot: LOT.batchA, old: "B-2411", next: "B-2412" }), change({ lot: LOT.swapA, old: "B-2412", next: "B-2411" }),
        )).toBeNull();
        expect(await refusalOf(setBatch(LOT.swapA, "B-2411"))).toMatchObject(unique("qc_lots_item_supplier_batch_key"));
    });

    test("I17: a stored batch has no whitespace at an end; whitespace inside, an apostrophe, and 100 characters pass", async () => {
        const rule = check("qc_lots_supplier_batch_check");
        for (const batch of ["B", "B 2411", "B\u00A02411", "B'2411", "x".repeat(100)]) expect(await refusalOf(setBatch(LOT.nullA1, batch))).toBeNull();
        for (const batch of ["", " B-2411", "B-2411 ", "\tB-2411", "B-2411\n", "\u00A0B-2411", "B-2411\u00A0", "\u3000B-2411", "\uFEFFB-2411",
            "B-2411\u2028", "\u200AB-2411"]) {
            expect(await refusalOf(setBatch(LOT.nullA1, batch))).toMatchObject(rule);
        }
        // VARCHAR(100) bounds the length (data.md I17): a value too long, not a named rule.
        expect(await refusalOf(setBatch(LOT.nullA1, "x".repeat(101)))).toMatchObject({ code: "22001" });
    });
});

describe("qc_lot_batch_changes on the migrated database", () => {
    test("the public tables carry the index of I12, the history index, the CHECK rules, and both triggers", async () => {
        const { rows: indexes } = await client.query(`
            SELECT c."relname"::text AS "index", t."relname"::text AS "table", i."indisunique" AS "unique", i."indpred" IS NULL AS "no_where",
                   ARRAY(SELECT a."attname"::text FROM unnest(i."indkey"::int2[]) WITH ORDINALITY AS k("attnum", "position")
                           JOIN pg_attribute a ON a."attrelid" = i."indrelid" AND a."attnum" = k."attnum" ORDER BY k."position") AS "columns"
              FROM pg_index i JOIN pg_class c ON c."oid" = i."indexrelid" JOIN pg_class t ON t."oid" = i."indrelid"
              JOIN pg_namespace n ON n."oid" = c."relnamespace"
             WHERE n."nspname" = 'public' AND c."relname" IN ('qc_lots_item_supplier_batch_key', 'qc_lot_batch_changes_lot_id_changed_at_idx')
             ORDER BY 1`);
        expect(indexes).toEqual([
            { index: "qc_lot_batch_changes_lot_id_changed_at_idx", table: "qc_lot_batch_changes", unique: false, no_where: true, columns: ["lot_id", "changed_at"] },
            { index: "qc_lots_item_supplier_batch_key", table: "qc_lots", unique: true, no_where: true, columns: ["incoming_item_id", "supplier_batch"] },
        ]);

        const names = ["qc_lots_supplier_batch_check", "qc_lot_batch_changes_values_check", "qc_lot_batch_changes_lot_id_fkey"];
        const { rows: constraints } = await client.query<{ conname: string }>(`
            SELECT c."conname"::text AS "conname" FROM pg_constraint c JOIN pg_namespace n ON n."oid" = c."connamespace"
             WHERE n."nspname" = 'public' AND c."conname" = ANY($1)`, [names]);
        expect(constraints.map((row) => row.conname).sort()).toEqual([...names].sort());

        const { rows: triggers } = await client.query(`
            SELECT t."tgname"::text AS "trigger", c."relname"::text AS "table", p."proname"::text AS "function"
              FROM pg_trigger t JOIN pg_class c ON c."oid" = t."tgrelid" JOIN pg_namespace n ON n."oid" = c."relnamespace"
              JOIN pg_proc p ON p."oid" = t."tgfoid"
             WHERE n."nspname" = 'public' AND t."tgname" IN ('qc_lot_batch_changes_frozen_guard', 'qc_lots_closed_batch_guard')
             ORDER BY 1`);
        expect(triggers).toEqual([
            { trigger: "qc_lot_batch_changes_frozen_guard", table: "qc_lot_batch_changes", function: "qc_lot_batch_changes_frozen_guard" },
            { trigger: "qc_lots_closed_batch_guard", table: "qc_lots", function: "qc_lots_closed_batch_guard" },
        ]);
    });
});
