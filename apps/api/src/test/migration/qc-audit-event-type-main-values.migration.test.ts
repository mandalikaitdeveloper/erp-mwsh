import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { createReplayDatabase, readMigration, refusal, type ReplayDatabase } from "./qc-migration-replay.js";

// bun test --serial src/test/migration/qc-audit-event-type-main-values.migration.test.ts
// T9 of docs/plans/2026-12-21-back-merge-qc-final-decision.md: AC9 (the enum has no PENYERAHAN_*), BR12, Design -> Migrations 3.
// The real migrations run in order in a disposable database, up to 20261221100000 (the data move), then each case writes
// audit rows in one transaction, runs the real 20261221100100 file, reads the result, and rolls back.
const MIGRATION = "20261221100100_qc_audit_event_type_main_values";
const BEFORE = "20261221100000_qc_penyerahan_to_handovers";

// Main's set plus the dormant S4-2c release values (A1). Prisma does not care about the order; the test sorts both sides.
const FINAL_VALUES = [
    "INCOMING_CREATED", "INCOMING_UPDATED", "INCOMING_CANCELLED", "INCOMING_RECEIVED", "INCOMING_COUNTED", "INCOMING_DECIDED",
    "INCOMING_CORRECTED", "ISSUE_POSTED", "ISSUE_RETURNED", "ISSUE_SETTLED", "ISSUE_REVERSED", "ISSUE_RETURN_REVERSED",
    "ISSUE_SETTLEMENT_REVERSED", "HANDOVER_CREATED", "HANDOVER_REVISED", "HANDOVER_SUBMITTED", "HANDOVER_QC_APPROVED",
    "HANDOVER_RM_APPROVED", "HANDOVER_REJECTED", "HANDOVER_CANCELLED", "HANDOVER_RECEIVED", "HANDOVER_REVERSED", "ATTACHMENT_ADDED",
    "ATTACHMENT_DELETED", "LOT_PLACE_DECIDED", "ISSUE_RELEASED", "ISSUE_RELEASE_REVERSED",
].sort();

let replay: ReplayDatabase;
let client: Client;
let realClient: Client;

beforeAll(async () => {
    replay = await createReplayDatabase("aud", BEFORE);
    client = replay.client;
    realClient = new Client({ connectionString: env.DATABASE_URL });
    await realClient.connect();
}, 120_000);
// DROP DATABASE of the replay can take longer than the 5 s hook default right after a parallel API suite.
afterAll(async () => {
    await realClient.end();
    await replay.drop();
}, 120_000);

const labels = async (db: Client): Promise<string[]> => {
    const { rows } = await db.query<{ enumlabel: string }>(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'QCAuditEventType' AND t.typnamespace = 'public'::regnamespace`,
    );
    return rows.map((row) => row.enumlabel).sort();
};

async function inTransaction<T>(run: () => Promise<T>): Promise<T> {
    await client.query("BEGIN");
    try {
        // No parent rows are needed for an audit row: foreign keys are off for this transaction, every CHECK stays on.
        await client.query("SET LOCAL session_replication_role = replica");
        return await run();
    } finally {
        await client.query("ROLLBACK");
    }
}

async function audit(slug: string, eventType: string): Promise<void> {
    await client.query(
        `INSERT INTO qc_audit_events (id, slug, event_type, actor_id, actor_email, incoming_id) VALUES ($1, $2, $3, 'acc', 'a@test.local', gen_random_uuid())`,
        [randomUUID(), slug, eventType],
    );
}

describe("20261221100100_qc_audit_event_type_main_values (AC9, BR12)", () => {
    test("before the migration the enum still has the two PENYERAHAN_* values (the data move leaves the enum alone)", async () => {
        const before = await labels(client);
        expect(before).toContain("PENYERAHAN_POSTED");
        expect(before).toContain("PENYERAHAN_REVERSED");
        expect(before.filter((label) => !label.startsWith("PENYERAHAN_"))).toEqual(FINAL_VALUES);
    });

    test("AC9: the rebuilt enum is main's set plus ISSUE_RELEASED and ISSUE_RELEASE_REVERSED, with no PENYERAHAN_* value", async () => {
        await inTransaction(async () => {
            await client.query(readMigration(MIGRATION));
            const after = await labels(client);
            expect(after).toEqual(FINAL_VALUES);
            expect(after.filter((label) => label.startsWith("PENYERAHAN_"))).toEqual([]);
        });
    });

    test("the migrated test database holds the same value set as the rebuild", async () => {
        expect(await labels(realClient)).toEqual(FINAL_VALUES);
    });

    test("every row keeps its value through the cast: one row per final value", async () => {
        await inTransaction(async () => {
            for (const [index, value] of FINAL_VALUES.entries()) await audit(`ev-${index}`, value);
            await client.query(readMigration(MIGRATION));
            const { rows } = await client.query<{ slug: string; event_type: string }>(`SELECT slug, event_type::text AS event_type FROM qc_audit_events`);
            expect(rows.map((row) => row.event_type).sort()).toEqual(FINAL_VALUES);
            const column = await client.query<{ udt_name: string }>(
                `SELECT udt_name FROM information_schema.columns WHERE table_name = 'qc_audit_events' AND column_name = 'event_type'`,
            );
            expect(column.rows).toEqual([{ udt_name: "QCAuditEventType" }]);
            const leftovers = await client.query(`SELECT 1 FROM pg_type WHERE typname = 'QCAuditEventType_new'`);
            expect(leftovers.rows).toEqual([]);
        });
    });

    test.each(["PENYERAHAN_POSTED", "PENYERAHAN_REVERSED"])("a %s row that the data move did not remap stops the cast and keeps the old enum", async (value) => {
        await inTransaction(async () => {
            await audit("ev-left", value);
            const refused = await refusal(client, readMigration(MIGRATION));
            expect(refused).toMatchObject({ code: "22P02" });
            expect(refused?.message).toContain(value);
            expect(await labels(client)).toContain(value);
        });
    });
});
