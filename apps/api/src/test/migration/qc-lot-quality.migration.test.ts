import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun run --cwd apps/api test:migration
// T4 of docs/plans/2026-12-16-qc-lot-quality-release.md: the real migration.sql runs on a scratch schema that holds the QC
// tables as they were before it, with old rows, as qc-lot-count.migration.test.ts does. Public tables are only read. Every
// statement is a constant, and a run that crashed is cleaned by the first statement.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const SCHEMA = "test_qc_lot_quality_migration";
const uuid = (tail: number): string => `7a1d2c3b-0000-4000-9000-${String(tail).padStart(12, "0")}`;

// Old rows: one DIRECT and one COUNT incoming. Each lot has 100 counted.
const DIRECT = uuid(1);
const COUNT = uuid(2);
const LOT = { release: uuid(11), reject: uuid(12), partReject: uuid(13), undecided: uuid(14), corrected: uuid(15), qcRelease: uuid(16), handedOver: uuid(17) };
const DECISION = { release: uuid(21), reject: uuid(22), partReject: uuid(23), corrected: uuid(25), qcRelease: uuid(26), handedOver: uuid(27) };
const ISSUE_ID = uuid(31);
const NEW_DECISION = uuid(41);
const DEFECT_ID = uuid(42);

const client = new Client({ connectionString: env.DATABASE_URL });
let oldRowsBefore: unknown;

const lotRow = (id: string, incoming: string, q: { good?: number; hold?: number; reject?: number; handedOver?: number }): string => `
    ('${id}', 'lot-${id}', 'LOT-${id.slice(-2)}', '${incoming}', gen_random_uuid(), 'poi', 'rm', 'wh-qc', 'ri-${id}', 100, 100,
      ${q.good ?? 0}, ${q.hold ?? 0}, ${q.reject ?? 0}, ${q.handedOver ?? 0}, '2026-11-30')`;
const decisionRow = (id: string, incoming: string, lot: string, good: number, reject: number): string => `
    ('${id}', 'qcd-${id}', '${incoming}', '${lot}', ${good}, ${reject}, ${reject > 0 ? "'Rusak'" : "NULL"}, gen_random_uuid(), '2026-11-30', 'qc', 'qc')`;

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc lot quality migration test needs a _test database");
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.query(`CREATE SCHEMA "${SCHEMA}"`);
    await client.query(`SET search_path TO "${SCHEMA}", public`);
    // The copies go back to the columns and rules before the migration. A dropped column drops the CHECK rules and indexes that use it.
    // The fills only read the first two tables, so these copies need no rules.
    for (const table of ["qc_incomings", "qc_incoming_corrections"]) await client.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS)`);
    for (const table of ["qc_lots", "qc_decisions", "qc_issues", "qc_attachments", "qc_handovers"]) {
        await client.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    }
    await client.query(`ALTER TABLE "qc_lots" DROP COLUMN IF EXISTS "quality_status", DROP COLUMN IF EXISTS "stock_place"`);
    await client.query(`ALTER TABLE "qc_decisions" DROP COLUMN IF EXISTS "result", DROP COLUMN IF EXISTS "defect_qty", DROP COLUMN IF EXISTS "recommendation",
        DROP COLUMN IF EXISTS "deviation_reason", DROP COLUMN IF EXISTS "sample_decision_id", DROP COLUMN IF EXISTS "held_qty",
        DROP COLUMN IF EXISTS "ba_number", ALTER COLUMN "posting_group_id" SET NOT NULL,
        DROP CONSTRAINT IF EXISTS "qc_decisions_quantity_check", DROP CONSTRAINT IF EXISTS "qc_decisions_reason_check"`);
    await client.query(`ALTER TABLE "qc_decisions"
        ADD CONSTRAINT "qc_decisions_quantity_check" CHECK ("good_qty" >= 0 AND "reject_qty" >= 0 AND "good_qty" + "reject_qty" > 0),
        ADD CONSTRAINT "qc_decisions_reason_check" CHECK ("reject_qty" = 0 OR "reason" IS NOT NULL)`);
    await client.query(`ALTER TABLE "qc_issues" DROP COLUMN IF EXISTS "decision_id"`);
    await client.query(`ALTER TABLE "qc_attachments" DROP COLUMN IF EXISTS "decision_id", DROP CONSTRAINT IF EXISTS "qc_attachments_owner_check",
        DROP CONSTRAINT IF EXISTS "qc_attachments_document_type_owner_check"`);
    await client.query(`ALTER TABLE "qc_attachments"
        ADD CONSTRAINT "qc_attachments_owner_check" CHECK (("owner_type" = 'INCOMING') = ("incoming_id" IS NOT NULL)
          AND ("owner_type" = 'ISSUE') = ("issue_id" IS NOT NULL) AND ("owner_type" = 'HANDOVER') = ("handover_id" IS NOT NULL)),
        ADD CONSTRAINT "qc_attachments_document_type_owner_check" CHECK ("document_type" = 'OTHER' OR "owner_type" = 'INCOMING')`);
    await client.query(`ALTER TABLE "qc_handovers" DROP CONSTRAINT "qc_handovers_receive_check", ADD CONSTRAINT "qc_handovers_receive_check" CHECK (
        "status" NOT IN ('RECEIVED', 'REVERSED') OR ("received_at" IS NOT NULL AND "received_by_id" IS NOT NULL AND "surrendered_by_id" IS NOT NULL
          AND "receive_posting_group_id" IS NOT NULL))`);

    await client.query(`
        INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "status", "coverage_rule", "created_by", "created_by_id", "updated_at")
        VALUES ('${DIRECT}', 'qci-direct', 'QCI-1', 'po', 'wh-qc', 'INSPECTION_COMPLETED', 'DIRECT', 'qc', 'qc', NOW()),
               ('${COUNT}', 'qci-count', 'QCI-2', 'po', 'wh-qc', 'INSPECTION_COMPLETED', 'COUNT', 'qc', 'qc', NOW())`);
    await client.query(`
        INSERT INTO "qc_lots" ("id", "slug", "lot_code", "incoming_id", "incoming_item_id", "po_item_id", "rm_id", "qc_warehouse_id", "receipt_item_id",
          "received_qty", "accepted_qty", "good_qty", "hold_qty", "reject_qty", "handed_over_qty", "updated_at")
        VALUES ${[
            lotRow(LOT.release, DIRECT, { good: 60, hold: 30, reject: 10 }),
            lotRow(LOT.reject, DIRECT, { reject: 100 }),
            lotRow(LOT.partReject, DIRECT, { hold: 90, reject: 10 }),
            lotRow(LOT.undecided, DIRECT, { hold: 100 }),
            lotRow(LOT.corrected, COUNT, { hold: 100 }),
            lotRow(LOT.qcRelease, COUNT, { good: 100 }),
            lotRow(LOT.handedOver, COUNT, { handedOver: 100 }),
        ].join(",")}`);
    await client.query(`
        INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "reason", "posting_group_id", "occurred_on", "created_by", "created_by_id")
        VALUES ${[
            decisionRow(DECISION.release, DIRECT, LOT.release, 60, 10),
            decisionRow(DECISION.reject, DIRECT, LOT.reject, 0, 100),
            decisionRow(DECISION.partReject, DIRECT, LOT.partReject, 0, 10),
            decisionRow(DECISION.corrected, COUNT, LOT.corrected, 100, 0),
            decisionRow(DECISION.qcRelease, COUNT, LOT.qcRelease, 100, 0),
            decisionRow(DECISION.handedOver, COUNT, LOT.handedOver, 100, 0),
        ].join(",")}`);
    await client.query(`
        INSERT INTO "qc_incoming_corrections" ("id", "slug", "incoming_id", "kind", "decision_id", "reason", "occurred_on", "created_by", "created_by_id")
        VALUES (gen_random_uuid(), 'qcx-1', '${COUNT}', 'DECISION', '${DECISION.corrected}', 'Salah lot', '2026-11-30', 'qc', 'qc')`);
    await client.query(`
        INSERT INTO "qc_issues" ("id", "slug", "issue_number", "type", "purpose", "qc_warehouse_id", "occurred_on", "recipient_name", "reason", "created_by", "created_by_id", "updated_at")
        VALUES ('${ISSUE_ID}', 'qis-old', 'QIS-1', 'CONSUMPTION', 'SAMPLING', 'wh-qc', '2026-11-30', 'Lab', 'Uji', 'qc', 'qc', NOW())`);
    oldRowsBefore = await oldRows();
    await runMigration("qc_lot_quality");
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.end();
});

async function runMigration(name: string): Promise<void> {
    const folder = readdirSync(MIGRATIONS).find((candidate) => new RegExp(`^\\d{14}_${name}$`).test(candidate));
    if (!folder) throw new Error(`the migration ${name} does not exist`);
    await client.query(await Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text());
}

/** The columns that existed before the migration. */
async function oldRows(): Promise<unknown> {
    const { rows } = await client.query(`
        SELECT (SELECT jsonb_agg(to_jsonb(l) - 'quality_status' - 'stock_place' ORDER BY l."id") FROM "${SCHEMA}"."qc_lots" l) AS "lots",
               (SELECT jsonb_agg(to_jsonb(d) - 'result' - 'defect_qty' - 'recommendation' - 'deviation_reason' - 'sample_decision_id' - 'held_qty' - 'ba_number' ORDER BY d."id")
                  FROM "${SCHEMA}"."qc_decisions" d) AS "decisions",
               (SELECT jsonb_agg(to_jsonb(i) - 'decision_id') FROM "${SCHEMA}"."qc_issues" i) AS "issues"`);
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

type DecisionValues = {
    id?: string; lot?: string; good?: string; reject?: string; reason?: string; group?: string; result?: string; defect?: string;
    recommendation?: string; deviation?: string; sample?: string; held?: string; ba?: string;
};
const decision = (values: DecisionValues = {}): string => `
    INSERT INTO "qc_decisions" ("id", "slug", "incoming_id", "lot_id", "good_qty", "reject_qty", "reason", "posting_group_id", "occurred_on", "created_by", "created_by_id",
      "result", "defect_qty", "recommendation", "deviation_reason", "sample_decision_id", "held_qty", "ba_number")
    VALUES (${values.id ? `'${values.id}'` : "gen_random_uuid()"}, 'qcd-' || gen_random_uuid(), '${DIRECT}', '${values.lot ?? LOT.undecided}', ${values.good ?? "90"},
      ${values.reject ?? "0"}, ${values.reason ?? "NULL"}, ${values.group ?? "gen_random_uuid()"}, CURRENT_DATE, 'qc', 'qc', ${values.result ?? "'DECIDED'"},
      ${values.defect ?? "NULL"}, ${values.recommendation ?? "NULL"}, ${values.deviation ?? "NULL"}, ${values.sample ?? "NULL"}, ${values.held ?? "NULL"}, ${values.ba ?? "NULL"})`;
const HOLD: DecisionValues = { good: "0", reject: "0", group: "NULL", result: "'HOLD'", defect: "9", recommendation: "'HOLD'", held: "100", ba: "'BAH-202612-00001'" };
const defect = (values: { id?: string; position?: string; source?: string; qty?: string; reason?: string } = {}): string => `
    INSERT INTO "qc_decision_defects" ("id", "decision_id", "position", "source", "defect_qty", "reason")
    VALUES (${values.id ? `'${values.id}'` : "gen_random_uuid()"}, '${NEW_DECISION}', ${values.position ?? "1"}, ${values.source ?? "'SAMPLE'"}, ${values.qty ?? "2"},
      ${values.reason ?? "'Tutup bocor'"})`;
const photo = (values: { position?: string; mime?: string; size?: string; key?: string; sha?: string } = {}): string => `
    INSERT INTO "qc_decision_defect_photos" ("id", "slug", "defect_id", "position", "file_key", "original_name", "mime_type", "size_bytes", "sha256")
    VALUES (gen_random_uuid(), 'qdp-' || gen_random_uuid(), '${DEFECT_ID}', ${values.position ?? "1"}, ${values.key ?? "'qc/defects/a.jpg'"}, 'a.jpg',
      ${values.mime ?? "'image/jpeg'"}, ${values.size ?? "1000"}, ${values.sha ?? "repeat('a', 64)"})`;
const savedDecision = decision({ id: NEW_DECISION, defect: "2", recommendation: "'ACCEPT'" });
const savedDefect = defect({ id: DEFECT_ID });

describe("qc_lot_quality on the schema before the migration", () => {
    test("keeps each old value", async () => {
        expect(await oldRows()).toEqual(oldRowsBefore);
        const { rows } = await client.query(`
            SELECT DISTINCT "result"::text, "defect_qty", "recommendation", "deviation_reason", "sample_decision_id", "held_qty", "ba_number" FROM "qc_decisions"`);
        expect(rows).toEqual([{
            result: "DECIDED", defect_qty: null, recommendation: null, deviation_reason: null, sample_decision_id: null, held_qty: null, ba_number: null,
        }]);
    });

    test("fills the place: DESTINATION for a DIRECT incoming, QC_WAREHOUSE for the others (lot-release data.md)", async () => {
        const { rows } = await client.query<{ id: string; stock_place: string }>(`SELECT "id", "stock_place"::text FROM "qc_lots"`);
        expect(Object.fromEntries(rows.map((row) => [row.id, row.stock_place]))).toEqual({
            [LOT.release]: "DESTINATION", [LOT.reject]: "DESTINATION", [LOT.partReject]: "DESTINATION", [LOT.undecided]: "DESTINATION",
            [LOT.corrected]: "QC_WAREHOUSE", [LOT.qcRelease]: "QC_WAREHOUSE", [LOT.handedOver]: "QC_WAREHOUSE",
        });
    });

    test("fills the quality status from the active decisions only (lot-release BR6)", async () => {
        const { rows } = await client.query<{ id: string; quality_status: string | null }>(`SELECT "id", "quality_status"::text FROM "qc_lots"`);
        expect(Object.fromEntries(rows.map((row) => [row.id, row.quality_status]))).toEqual({
            [LOT.release]: "RELEASE", [LOT.reject]: "REJECT", [LOT.partReject]: null, [LOT.undecided]: null,
            [LOT.corrected]: null, [LOT.qcRelease]: "RELEASE", [LOT.handedOver]: "RELEASE",
        });
    });

    test("I5: a decision has its own Jumlah cacat or a link, not both, and a recommendation needs an own one", async () => {
        const rule = check("qc_decisions_defects_check");
        expect(await refusalOf(decision())).toBeNull();
        expect(await refusalOf(decision({ defect: "0", recommendation: "'ACCEPT'" }))).toBeNull();
        expect(await refusalOf(decision({ defect: "5" }))).toBeNull();
        expect(await refusalOf(decision({ lot: LOT.release, sample: `'${DECISION.release}'` }))).toBeNull();
        expect(await refusalOf(decision({ lot: LOT.release, sample: `'${DECISION.release}'`, defect: "1" }))).toEqual(rule);
        expect(await refusalOf(decision({ recommendation: "'ACCEPT'" }))).toEqual(rule);
        expect(await refusalOf(decision({ lot: LOT.release, sample: `'${DECISION.release}'`, recommendation: "'ACCEPT'" }))).toEqual(rule);
        expect(await refusalOf(decision({ defect: "-1" }))).toEqual(rule);
        expect(await refusalOf(decision({ id: NEW_DECISION, sample: `'${NEW_DECISION}'` }))).toEqual(rule);
    });

    test("I6: the linked decision belongs to the same lot (BR44), and it cannot be deleted before the later one", async () => {
        expect(await refusalOf(decision({ lot: LOT.undecided, sample: `'${DECISION.release}'` }))).toEqual({ code: "23503", constraint: "qc_decisions_sample_decision_lot_fkey" });
        expect(await refusalOf(decision({ lot: LOT.release, sample: `'${DECISION.release}'` }), `DELETE FROM "qc_decisions" WHERE "id" = '${DECISION.release}'`))
            .toEqual(restricted("qc_decisions_sample_decision_lot_fkey"));
    });

    test("I7: only a REJECT of a new decision needs no text in reason (BR38)", async () => {
        expect(await refusalOf(decision({ reject: "3", defect: "3" }))).toBeNull();
        expect(await refusalOf(decision({ lot: LOT.release, reject: "3", sample: `'${DECISION.release}'` }))).toBeNull();
        expect(await refusalOf(decision({ reject: "3", reason: "'Rusak'" }))).toBeNull();
        expect(await refusalOf(decision({ reject: "3" }))).toEqual(check("qc_decisions_reason_check"));
    });

    test("I8: a baris cacat has a number above 0 and a reason that is not blank (BR45)", async () => {
        expect(await refusalOf(savedDecision, defect(), defect({ position: "2", source: "'SORTING'" }))).toBeNull();
        for (const values of [{ position: "0" }, { qty: "0" }, { qty: "-1" }, { reason: "''" }, { reason: "E' \\t\\n'" }]) {
            expect(await refusalOf(savedDecision, defect(values))).toEqual(check("qc_decision_defects_values_check"));
        }
        expect(await refusalOf(savedDecision, defect(), defect())).toEqual(unique("qc_decision_defects_decision_id_position_key"));
    });

    test("I9: a photo is JPEG, PNG, or WebP, from 1 byte to 10 MiB, and a photo used again keeps its key", async () => {
        for (const mime of ["'image/jpeg'", "'image/png'", "'image/webp'"]) expect(await refusalOf(savedDecision, savedDefect, photo({ mime }))).toBeNull();
        expect(await refusalOf(savedDecision, savedDefect, photo({ size: "10485760" }), photo({ position: "2" }))).toBeNull();
        for (const values of [{ position: "0" }, { mime: "'application/pdf'" }, { size: "0" }, { size: "10485761" }, { sha: "'abc'" }]) {
            expect(await refusalOf(savedDecision, savedDefect, photo(values))).toEqual(check("qc_decision_defect_photos_values_check"));
        }
        expect(await refusalOf(savedDecision, savedDefect, photo(), photo())).toEqual(unique("qc_decision_defect_photos_defect_id_position_key"));
    });

    test("I10: a saved baris cacat or photo refuses an update and a delete (BR41, S13)", async () => {
        const frozen = check("qc_inspection_lines_frozen");
        const saved = [savedDecision, savedDefect];
        expect(await refusalOf(...saved, `UPDATE "qc_decision_defects" SET "reason" = 'x'`)).toEqual(frozen);
        expect(await refusalOf(...saved, `DELETE FROM "qc_decision_defects"`)).toEqual(frozen);
        expect(await refusalOf(...saved, photo(), `UPDATE "qc_decision_defect_photos" SET "position" = 2`)).toEqual(frozen);
        expect(await refusalOf(...saved, photo(), `DELETE FROM "qc_decision_defect_photos"`)).toEqual(frozen);
        expect(await refusalOf(...saved, photo(), `TRUNCATE "qc_decision_defect_photos", "qc_decision_defects"`)).toBeNull();
        expect(await refusalOf(...saved, `DELETE FROM "qc_decisions" WHERE "id" = '${NEW_DECISION}'`)).toEqual(restricted("qc_decision_defects_decision_id_fkey"));
    });

    test("I12: a HOLD has a held quantity and a BA number, and no GOOD, REJECT, or posting (BR39, BR51)", async () => {
        const rule = check("qc_decisions_quantity_check");
        expect(await refusalOf(decision(HOLD))).toBeNull();
        for (const values of [{ good: "1" }, { reject: "1" }, { held: "NULL" }, { held: "0" }, { ba: "NULL" }, { group: "gen_random_uuid()" }]) {
            expect(await refusalOf(decision({ ...HOLD, ...values }))).toEqual(rule);
        }
        for (const values of [{ good: "0" }, { held: "1" }, { ba: "'BAH-202612-00002'" }, { group: "NULL" }]) expect(await refusalOf(decision(values))).toEqual(rule);
        expect(await refusalOf(decision(HOLD), decision({ ...HOLD, lot: LOT.partReject, held: "90" }))).toEqual(unique("qc_decisions_ba_number_key"));
    });

    test("I12: a HOLD without the recommendation HOLD needs a typed reason (BR49), and no typed reason is blank", async () => {
        const rule = check("qc_decisions_deviation_reason_check");
        expect(await refusalOf(decision({ ...HOLD, recommendation: "'ACCEPT'", deviation: "'Tunggu hasil lab'" }))).toBeNull();
        expect(await refusalOf(decision({ ...HOLD, defect: "0", recommendation: "NULL", deviation: "'Tunggu hasil lab'" }))).toBeNull();
        expect(await refusalOf(decision({ ...HOLD, recommendation: "'ACCEPT'" }))).toEqual(rule);
        expect(await refusalOf(decision({ ...HOLD, recommendation: "NULL" }))).toEqual(rule);
        expect(await refusalOf(decision({ ...HOLD, recommendation: "'ACCEPT'", deviation: "E' \\t'" }))).toEqual(rule);
        expect(await refusalOf(decision({ deviation: "''" }))).toEqual(rule);
    });

    test("I13: the quality status agrees with the quantities of the lot", async () => {
        const status = (lot: string, value: string): string => `UPDATE "qc_lots" SET "quality_status" = '${value}' WHERE "id" = '${lot}'`;
        const rule = check("qc_lots_quality_status_check");
        expect(await refusalOf(status(LOT.undecided, "HOLD"))).toBeNull();
        expect(await refusalOf(status(LOT.release, "HOLD"))).toBeNull();
        expect(await refusalOf(status(LOT.qcRelease, "HOLD"))).toEqual(rule);
        expect(await refusalOf(status(LOT.partReject, "REJECT"))).toEqual(rule);
        expect(await refusalOf(status(LOT.partReject, "RELEASE"))).toEqual(rule);
        expect(await refusalOf(status(LOT.reject, "RELEASE"))).toEqual(rule);
        expect(await refusalOf(status(LOT.undecided, "RELEASE"))).toEqual(rule);
    });

    test("I14: a BA file belongs to a decision, and a decision has no other file type (BR52)", async () => {
        const attachment = (owner: string, type: string, column: string, id: string): string => `
            INSERT INTO "qc_attachments" ("id", "slug", "owner_type", "${column}", "document_type", "title", "file_key", "original_name", "mime_type", "size_bytes",
              "uploaded_by", "idempotency_key", "request_hash")
            VALUES (gen_random_uuid(), 'qca-new', '${owner}', '${id}', '${type}', 'BA', 'key-new', 'ba.pdf', 'application/pdf', 10, 'qc', gen_random_uuid(), 'hash')`;
        const typeRule = check("qc_attachments_document_type_owner_check");
        expect(await refusalOf(attachment("DECISION", "BERITA_ACARA", "decision_id", DECISION.release))).toBeNull();
        expect(await refusalOf(attachment("INCOMING", "DELIVERY_NOTE", "incoming_id", DIRECT))).toBeNull();
        expect(await refusalOf(attachment("ISSUE", "OTHER", "issue_id", ISSUE_ID))).toBeNull();
        expect(await refusalOf(attachment("DECISION", "OTHER", "decision_id", DECISION.release))).toEqual(typeRule);
        expect(await refusalOf(attachment("DECISION", "DELIVERY_NOTE", "decision_id", DECISION.release))).toEqual(typeRule);
        expect(await refusalOf(attachment("INCOMING", "BERITA_ACARA", "incoming_id", DIRECT))).toEqual(typeRule);
        expect(await refusalOf(attachment("ISSUE", "BERITA_ACARA", "issue_id", ISSUE_ID))).toEqual(typeRule);
        expect(await refusalOf(attachment("DECISION", "BERITA_ACARA", "incoming_id", DIRECT))).toEqual(check("qc_attachments_owner_check"));
        expect(await refusalOf(attachment("INCOMING", "OTHER", "decision_id", DECISION.release))).toEqual(check("qc_attachments_owner_check"));
    });

    test("a Goods Issue can name its decision, and that decision cannot be deleted (BR55)", async () => {
        const link = `UPDATE "qc_issues" SET "decision_id" = '${DECISION.partReject}' WHERE "id" = '${ISSUE_ID}'`;
        expect(await refusalOf(link)).toBeNull();
        expect(await refusalOf(link, `DELETE FROM "qc_decisions" WHERE "id" = '${DECISION.partReject}'`)).toEqual(restricted("qc_issues_decision_id_fkey"));
    });

    test("lot-release I3: a posted document needs who handed over, when, and its posting, but no receiver", async () => {
        const handover = (values: { surrendered?: string; at?: string; group?: string } = {}): string => `
            INSERT INTO "qc_handovers" ("id", "slug", "handover_number", "status", "source_warehouse_id", "destination_warehouse_id", "occurred_on", "surrendered_by_id",
              "received_at", "receive_posting_group_id", "created_by", "created_by_id", "updated_at")
            VALUES (gen_random_uuid(), 'qch-new', 'QCH-202612-00001', 'RECEIVED', 'wh-qc', 'wh-rm', CURRENT_DATE, ${values.surrendered ?? "'qc'"}, ${values.at ?? "NOW()"},
              ${values.group ?? "gen_random_uuid()"}, 'qc', 'qc', NOW())`;
        expect(await refusalOf(handover())).toBeNull();
        for (const values of [{ surrendered: "NULL" }, { at: "NULL" }, { group: "NULL" }]) expect(await refusalOf(handover(values))).toEqual(check("qc_handovers_receive_check"));
    });

    test("lot-release I6: a lot of the direct flow has no Penyerahan, and an empty place is still possible (BR5)", async () => {
        const place = (value: string): string => `UPDATE "qc_lots" SET "stock_place" = ${value} WHERE "id" = '${LOT.handedOver}'`;
        expect(await refusalOf(place("NULL"))).toBeNull();
        expect(await refusalOf(place("'DESTINATION'"))).toEqual(check("qc_lots_stock_place_check"));
    });
});

// T7: the next migration runs on the same rows, after two lots lost their place, as in a developer database between the two.
describe("qc_lot_stock_place_required", () => {
    const placesOf = async () => {
        const { rows } = await client.query<{ id: string; stock_place: string | null }>(`SELECT "id", "stock_place"::text FROM "qc_lots" ORDER BY "id"`);
        return Object.fromEntries(rows.map((row) => [row.id, row.stock_place]));
    };

    test("fills only the empty places, then refuses a lot without one; the column has no default", async () => {
        // This lot moved at the release step (BR5): its place differs from what the rule of its incoming gives.
        await client.query(`UPDATE "qc_lots" SET "stock_place" = 'QC_WAREHOUSE' WHERE "id" = '${LOT.undecided}'`);
        const before = await placesOf();
        const rest = await oldRows();
        await client.query(`UPDATE "qc_lots" SET "stock_place" = NULL WHERE "id" IN ('${LOT.release}', '${LOT.qcRelease}')`);

        await runMigration("qc_lot_stock_place_required");

        expect(await placesOf()).toEqual(before);
        expect(before).toMatchObject({ [LOT.release]: "DESTINATION", [LOT.qcRelease]: "QC_WAREHOUSE", [LOT.undecided]: "QC_WAREHOUSE" });
        expect(await oldRows()).toEqual(rest);
        expect(await refusalOf(`UPDATE "qc_lots" SET "stock_place" = NULL WHERE "id" = '${LOT.release}'`)).toMatchObject({ code: "23502" });
        const { rows } = await client.query(`SELECT "is_nullable", "column_default" FROM information_schema.columns
            WHERE "table_schema" = 'public' AND "table_name" = 'qc_lots' AND "column_name" = 'stock_place'`);
        expect(rows).toEqual([{ is_nullable: "NO", column_default: null }]);
    });
});

describe("qc_lot_quality on the migrated database", () => {
    test("the public tables carry the rules, the triggers, and the index of the Penyerahan list", async () => {
        const names = ["qc_decisions_quantity_check", "qc_decisions_reason_check", "qc_decisions_defects_check", "qc_decisions_deviation_reason_check",
            "qc_decisions_sample_decision_lot_fkey", "qc_decision_defects_values_check", "qc_decision_defect_photos_values_check", "qc_lots_quality_status_check",
            "qc_lots_stock_place_check", "qc_attachments_owner_check", "qc_attachments_document_type_owner_check", "qc_handovers_receive_check"];
        const { rows: constraints } = await client.query<{ conname: string }>(`
            SELECT c."conname"::text AS "conname" FROM pg_constraint c JOIN pg_namespace n ON n."oid" = c."connamespace"
             WHERE n."nspname" = 'public' AND c."conname" = ANY($1)`, [names]);
        expect(constraints.map((row) => row.conname).sort()).toEqual([...names].sort());
        const { rows: triggers } = await client.query<{ table: string }>(`
            SELECT c."relname"::text AS "table" FROM pg_trigger t JOIN pg_class c ON c."oid" = t."tgrelid" JOIN pg_namespace n ON n."oid" = c."relnamespace"
             WHERE n."nspname" = 'public' AND t."tgfoid" = 'public.qc_inspection_lines_frozen_guard'::regproc ORDER BY 1`);
        expect(triggers.map((row) => row.table)).toEqual(["qc_count_box_findings", "qc_count_box_lines", "qc_decision_defect_photos", "qc_decision_defects", "qc_lot_box_lines"]);
        const { rows: indexes } = await client.query(`SELECT 1 FROM pg_indexes WHERE "schemaname" = 'public' AND "indexname" = 'qc_lots_handover_list_idx'`);
        expect(indexes).toHaveLength(1);
    });
});
