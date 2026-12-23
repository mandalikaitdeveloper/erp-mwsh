import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { createReplayDatabase, insertRow, readMigration, refusal, type ReplayDatabase } from "./qc-migration-replay.js";

// bun test --serial src/test/migration/qc-delivery-note-names.migration.test.ts
// T9 of docs/plans/2026-12-21-back-merge-qc-final-decision.md: AC13 / BR15, the English names of the QC delivery note objects.
// The real migrations run in order in a disposable database, up to 20261221100100. Each case writes old rows with the old
// names in one transaction, runs the real 20261221100200 file, reads the result, and rolls back. The catalog case also reads
// the migrated test database, which has every migration. Foreign keys are off for the transaction
// (session_replication_role = replica); the CHECK rules stay on.
const MIGRATION = "20261221100200_qc_delivery_note_names";
const BEFORE = "20261221100100_qc_audit_event_type_main_values";

let replay: ReplayDatabase;
let client: Client;
let realClient: Client;

beforeAll(async () => {
    replay = await createReplayDatabase("dn", BEFORE);
    client = replay.client;
    realClient = new Client({ connectionString: env.DATABASE_URL });
    await realClient.connect();
}, 120_000);
// DROP DATABASE of the replay can take longer than the 5 s hook default right after a parallel API suite.
afterAll(async () => {
    await realClient.end();
    await replay.drop();
}, 120_000);

async function inTransaction<T>(run: () => Promise<T>): Promise<T> {
    await client.query("BEGIN");
    try {
        await client.query("SET LOCAL session_replication_role = replica");
        return await run();
    } finally {
        await client.query("ROLLBACK");
    }
}

/**
 * Every object of schema public whose name holds `pattern`, columns, enum values, functions, triggers, indexes, and
 * constraints. With `bodies`, an object whose definition or body holds it counts too (function body, trigger, index, and CHECK).
 */
async function catalog(db: Client, pattern: string, bodies: boolean): Promise<string[]> {
    const { rows } = await db.query<{ item: string }>(
        `SELECT 'column ' || table_name || '.' || column_name AS item FROM information_schema.columns WHERE table_schema = 'public' AND column_name ~ $1
         UNION ALL SELECT 'enum ' || t.typname || '.' || e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
                    WHERE t.typnamespace = 'public'::regnamespace AND e.enumlabel ~ $1
         UNION ALL SELECT 'function ' || proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND (proname ~ $1 OR ($2 AND prosrc ~ $1))
         UNION ALL SELECT 'trigger ' || tgname FROM pg_trigger WHERE NOT tgisinternal AND (tgname ~ $1 OR ($2 AND pg_get_triggerdef(oid) ~ $1))
         UNION ALL SELECT 'index ' || indexname FROM pg_indexes WHERE schemaname = 'public' AND (indexname ~ $1 OR ($2 AND indexdef ~ $1))
         UNION ALL SELECT 'constraint ' || conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND (conname ~ $1 OR ($2 AND pg_get_constraintdef(oid) ~ $1))`,
        [pattern, bodies],
    );
    return rows.map((row) => row.item).sort();
}

// The old tokens: a name part sj, as in sj_number and matches_sj, and the enum value. The new tokens: the new name parts.
const OLD = "(^|_)sj(_|$)|SURAT_JALAN";
const NEW = "delivery_note|DELIVERY_NOTE";

async function serverHasNamedNotNull(db: Client): Promise<boolean> {
    const { rows } = await db.query<{ v: string }>("SELECT current_setting('server_version_num') AS v");
    return Number(rows[0]!.v) >= 180000;
}

/** Every name that the migration creates (BR15). The named NOT NULL constraints exist on PostgreSQL 18 and later only. */
async function expectedNewNames(db: Client, allMigrations = false): Promise<string[]> {
    const names = [
        "column qc_counts.matches_delivery_note",
        "column qc_incoming_items.delivery_note_qty",
        "column qc_incomings.delivery_note_date",
        "column qc_incomings.delivery_note_document_required",
        "column qc_incomings.delivery_note_number",
        "constraint qc_arrival_delivery_note_document_attachment",
        "constraint qc_arrival_delivery_note_document_incoming_insert",
        "constraint qc_arrival_delivery_note_document_incoming_update",
        "enum QCAttachmentDocumentType.DELIVERY_NOTE",
        "function qc_arrival_delivery_note_document_check",
        "index qc_incomings_delivery_note_date_idx",
        "index qc_incomings_delivery_note_number_trgm_idx",
        "trigger qc_arrival_delivery_note_document_attachment",
        "trigger qc_arrival_delivery_note_document_incoming_insert",
        "trigger qc_arrival_delivery_note_document_incoming_update",
    ];
    if (await serverHasNamedNotNull(db)) {
        names.push(
            "constraint qc_counts_matches_delivery_note_not_null",
            "constraint qc_incoming_items_delivery_note_qty_not_null",
            "constraint qc_incomings_delivery_note_document_required_not_null",
        );
    }
    // 20261222230000_qc_internal_sj (main #1079) adds its objects with the delivery note names (BR5). Only the full database has them.
    if (allMigrations) {
        names.push(
            "column qc_incomings.delivery_note_number_internal",
            "constraint qc_incomings_internal_delivery_note_check",
            "function qc_incomings_delivery_note_guard",
            "trigger qc_incomings_delivery_note_guard",
        );
        if (await serverHasNamedNotNull(db)) names.push("constraint qc_incomings_delivery_note_number_internal_not_null");
    }
    return names.sort();
}

describe("AC13 / BR15: the catalog", () => {
    test("before the migration the old names exist, so the scan below can fail", async () => {
        const found = await catalog(client, OLD, true);
        for (const item of [
            "column qc_incomings.sj_number",
            "column qc_incomings.sj_date",
            "column qc_incomings.sj_document_required",
            "column qc_incoming_items.sj_qty",
            "column qc_counts.matches_sj",
            "enum QCAttachmentDocumentType.SURAT_JALAN",
            "function qc_arrival_sj_document_check",
            "trigger qc_arrival_sj_document_attachment",
            "trigger qc_arrival_sj_document_incoming_insert",
            "trigger qc_arrival_sj_document_incoming_update",
            "index qc_incomings_sj_date_idx",
            "index qc_incomings_sj_number_trgm_idx",
        ]) {
            expect(found).toContain(item);
        }
        expect(await catalog(client, NEW, false)).toEqual([]);
    });

    test("after the migration schema public has no name or body with sj_ or SURAT_JALAN, and each new name is there", async () => {
        await inTransaction(async () => {
            await client.query(readMigration(MIGRATION));
            expect(await catalog(client, OLD, true)).toEqual([]);
            expect(await catalog(client, NEW, false)).toEqual(await expectedNewNames(client));
        });
    });

    test("the migrated test database (every migration) is clean in the same way", async () => {
        expect(await catalog(realClient, OLD, true)).toEqual([]);
        expect(await catalog(realClient, NEW, false)).toEqual(await expectedNewNames(realClient, true));
    });
});

describe("AC13 / BR15: every value is kept, only the names change", () => {
    test("an incoming, an item, a count, and an attachment hold the same values before and after", async () => {
        await inTransaction(async () => {
            const ids = {
                incoming: "a0000000-0000-4000-8000-000000000001",
                item: "a0000000-0000-4000-8000-000000000002",
                count: "a0000000-0000-4000-8000-000000000003",
                attachment: "a0000000-0000-4000-8000-000000000004",
            };
            await insertRow(client, "qc_incomings", {
                id: ids.incoming, slug: "dn-incoming", sj_number: "SJ-1", sj_date: "2026-12-01", sj_document_required: false,
            });
            await insertRow(client, "qc_incoming_items", { id: ids.item, slug: "dn-item", incoming_id: ids.incoming, item_id: "itm-1", item_type: "RM", sj_qty: "10" });
            await insertRow(client, "qc_counts", {
                id: ids.count, slug: "dn-count", incoming_id: ids.incoming, matches_sj: true, expected_qty: "10", previous_qty: "10",
                actual_qty: "10", delta_qty: "0",
            });
            await insertRow(client, "qc_attachments", {
                id: ids.attachment, slug: "dn-file", owner_type: "INCOMING", document_type: "SURAT_JALAN", incoming_id: ids.incoming, size_bytes: 1,
            });
            const incomingBefore = (await client.query(`SELECT * FROM qc_incomings WHERE id = $1`, [ids.incoming])).rows[0] as Record<string, unknown>;
            const itemBefore = (await client.query(`SELECT * FROM qc_incoming_items WHERE id = $1`, [ids.item])).rows[0] as Record<string, unknown>;
            const countBefore = (await client.query(`SELECT * FROM qc_counts WHERE id = $1`, [ids.count])).rows[0] as Record<string, unknown>;
            const attachmentBefore = (await client.query(`SELECT * FROM qc_attachments WHERE id = $1`, [ids.attachment])).rows[0] as Record<string, unknown>;
            expect([incomingBefore.sj_number, incomingBefore.sj_date, itemBefore.sj_qty, countBefore.matches_sj, attachmentBefore.document_type])
                .toEqual(["SJ-1", new Date("2026-12-01"), "10.00", true, "SURAT_JALAN"]);

            await client.query(readMigration(MIGRATION));

            const incoming = (await client.query(`SELECT * FROM qc_incomings WHERE id = $1`, [ids.incoming])).rows[0] as Record<string, unknown>;
            const item = (await client.query(`SELECT * FROM qc_incoming_items WHERE id = $1`, [ids.item])).rows[0] as Record<string, unknown>;
            const count = (await client.query(`SELECT * FROM qc_counts WHERE id = $1`, [ids.count])).rows[0] as Record<string, unknown>;
            const attachment = (await client.query(`SELECT * FROM qc_attachments WHERE id = $1`, [ids.attachment])).rows[0] as Record<string, unknown>;
            expect(incoming.delivery_note_number).toBe("SJ-1");
            expect(incoming.delivery_note_date).toEqual(new Date("2026-12-01"));
            expect(incoming.delivery_note_document_required).toBe(false);
            expect(item.delivery_note_qty).toBe("10.00");
            expect(count.matches_delivery_note).toBe(true);
            expect(attachment.document_type).toBe("DELIVERY_NOTE");

            // Whole rows: the same values under the new column names, nothing else moved.
            const renamed = (row: Record<string, unknown>, map: Record<string, string>): Record<string, unknown> =>
                Object.fromEntries(Object.entries(row).map(([key, value]) => [map[key] ?? key, value]));
            expect(incoming).toEqual(renamed(incomingBefore, { sj_number: "delivery_note_number", sj_date: "delivery_note_date", sj_document_required: "delivery_note_document_required" }));
            expect(item).toEqual(renamed(itemBefore, { sj_qty: "delivery_note_qty" }));
            expect(count).toEqual(renamed(countBefore, { matches_sj: "matches_delivery_note" }));
            expect(attachment).toEqual({ ...attachmentBefore, document_type: "DELIVERY_NOTE" });
        });
    });

    test("an index of the renamed column still serves it: the index keeps its column, only its name changes", async () => {
        await inTransaction(async () => {
            await client.query(readMigration(MIGRATION));
            const { rows } = await client.query<{ indexname: string; indexdef: string }>(
                `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'qc_incomings' AND indexname LIKE '%delivery_note%' ORDER BY 1`,
            );
            expect(rows.map((row) => row.indexname)).toEqual(["qc_incomings_delivery_note_date_idx", "qc_incomings_delivery_note_number_trgm_idx"]);
            expect(rows[0]!.indexdef).toContain("(delivery_note_date)");
            expect(rows[1]!.indexdef).toContain("gin (delivery_note_number gin_trgm_ops)");
        });
    });
});

describe("AC13 / BR15: the arrival document check still refuses", () => {
    const INCOMING = "b0000000-0000-4000-8000-000000000001";
    const FILE = "b0000000-0000-4000-8000-000000000002";

    /** The three constraint triggers fire in a replica session too; the case then sees the rule as it runs in production. */
    async function arm(): Promise<void> {
        await client.query(readMigration(MIGRATION));
        for (const [table, trigger] of [
            ["qc_incomings", "qc_arrival_delivery_note_document_incoming_insert"],
            ["qc_incomings", "qc_arrival_delivery_note_document_incoming_update"],
            ["qc_attachments", "qc_arrival_delivery_note_document_attachment"],
        ] as const) {
            await client.query(`ALTER TABLE "${table}" ENABLE ALWAYS TRIGGER "${trigger}"`);
        }
    }

    async function arrivalWithPackingList(): Promise<void> {
        await insertRow(client, "qc_incomings", { id: INCOMING, slug: "dn-arrival", delivery_note_document_required: true, status: "AWAITING_RECEIPT" });
        await insertRow(client, "qc_attachments", { id: FILE, slug: "dn-pl", owner_type: "INCOMING", document_type: "PACKING_LIST", incoming_id: INCOMING, size_bytes: 1 });
        await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    }

    const refusedBy = { code: "23514", constraint: "qc_arrival_delivery_note_document" };

    test("a required arrival without any file is refused at the insert", async () => {
        await inTransaction(async () => {
            await arm();
            await insertRow(client, "qc_incomings", { id: INCOMING, slug: "dn-arrival", delivery_note_document_required: true, status: "AWAITING_RECEIPT" });
            const refused = await refusal(client, "SET CONSTRAINTS ALL IMMEDIATE");
            expect(refused).toMatchObject(refusedBy);
            expect(refused?.message).toContain("needs at least one active DELIVERY_NOTE or PACKING_LIST file");
        });
    });

    test("an arrival with a Packing List passes; the last file cannot be soft deleted", async () => {
        await inTransaction(async () => {
            await arm();
            await arrivalWithPackingList();
            const refused = await refusal(client, `UPDATE qc_attachments SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE id = '${FILE}'`);
            expect(refused).toMatchObject(refusedBy);
            expect(refused?.message).toContain("DELIVERY_NOTE or PACKING_LIST");
        });
    });

    test("the receive needs a Packing List: a Delivery Note file alone is refused once the arrival leaves AWAITING_RECEIPT", async () => {
        await inTransaction(async () => {
            await arm();
            await arrivalWithPackingList();
            await client.query(`UPDATE qc_attachments SET document_type = 'DELIVERY_NOTE' WHERE id = '${FILE}'`);
            const refused = await refusal(client, `UPDATE qc_incomings SET status = 'QUANTITY_CHECK', receipt_id = 'dn-receipt', received_on = '2026-12-02' WHERE id = '${INCOMING}'`);
            expect(refused).toMatchObject(refusedBy);
            expect(refused?.message).toContain("needs at least one active PACKING_LIST file");
        });
    });

    test("delivery_note_document_required never goes from true to false", async () => {
        await inTransaction(async () => {
            await arm();
            await arrivalWithPackingList();
            const refused = await refusal(client, `UPDATE qc_incomings SET delivery_note_document_required = false WHERE id = '${INCOMING}'`);
            expect(refused).toMatchObject(refusedBy);
            expect(refused?.message).toContain("delivery_note_document_required of arrival");
        });
    });
});
