import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import { createReplayDatabase, insertRow, migrationNames, readMigration, refusal, type ReplayDatabase } from "./qc-migration-replay.js";

// bun test --serial src/test/migration/tracking-po-eta.migration.test.ts
// T11 of docs/plans/2026-12-28-purchase-tracking-delivery.md: PU4 BR7, BR8, BR11, BR19, AC28, AB1.
// The real migrations run in order in a disposable database, up to the one before 20261231040000_tracking_po_eta. The case
// data (old POs and their change rows) is written first, then the real migration file runs once, then each case reads the
// result. Foreign keys are off (session_replication_role = replica); the CHECK rules stay on, and a case that needs a
// trigger arms it with ENABLE ALWAYS.
// QC_MIGRATION_SQL_OVERRIDE (mutation checks of the plan ledger only) replaces the migration with a scratch copy.
const MIGRATION = "20261231040000_tracking_po_eta";
const BEFORE = migrationNames()[migrationNames().indexOf(MIGRATION) - 1]!;
const HASH = "a".repeat(64);
const CHECK_VIOLATION = "23514";

let replay: ReplayDatabase;
let client: Client;

/** One PO of the backfill fixture: its status, current ETA, and the AMENDED rows it carries. */
interface PoCase {
    id: string;
    status: string;
    eta: string | null;
    // Rows of purchase_order_changes in the order they are written. `at` is the created_at that sets the real order.
    changes?: Array<{ type?: string; at: string; before: string | null; after: string | null }>;
}

const PO_CASES: PoCase[] = [
    // AC28, second half: no AMENDED row, so the first ETA is the current ETA.
    { id: "eta-no-amend", status: "ORDERED", eta: "2027-01-20" },
    // AC28, first half: one AMENDED row moved the ETA from 2027-01-08 to 2027-01-12.
    { id: "eta-one-amend", status: "ORDERED", eta: "2027-01-12", changes: [{ at: "2026-12-10T08:00:00Z", before: "2027-01-08", after: "2027-01-12" }] },
    // The newest row is written first. The oldest ETA-changing row wins; an older row without an ETA change is skipped; a full ISO value is cut to a date.
    {
        id: "eta-oldest-wins",
        status: "PARTIALLY_RECEIVED",
        eta: "2027-01-15",
        changes: [
            { at: "2026-12-12T08:00:00Z", before: "2027-01-12", after: "2027-01-15" },
            { at: "2026-12-11T08:00:00Z", before: "2027-01-05T00:00:00.000Z", after: "2027-01-12" },
            { at: "2026-12-09T08:00:00Z", before: "2027-01-01", after: "2027-01-01", type: "AMENDED" },
        ],
    },
    // The ETA was empty before the first change: the first ETA is the `after` ETA of that row.
    { id: "eta-set-late", status: "ORDERED", eta: "2027-02-03", changes: [{ at: "2026-12-10T08:00:00Z", before: null, after: "2027-02-03" }] },
    // Only a row of another type or an AMENDED row without an ETA change: the current ETA is the first ETA.
    {
        id: "eta-other-rows",
        status: "ORDERED",
        eta: "2027-03-01",
        changes: [
            { at: "2026-12-10T08:00:00Z", before: "2027-02-20", after: "2027-02-20" },
            { at: "2026-12-10T09:00:00Z", before: "2027-02-01", after: "2027-03-01", type: "ORDERED" },
        ],
    },
    // One backfill case per eligible status (PR-S2-F1).
    { id: "eta-status-ordered", status: "ORDERED", eta: "2027-04-01" },
    { id: "eta-status-partial", status: "PARTIALLY_RECEIVED", eta: "2027-04-02" },
    { id: "eta-status-received", status: "RECEIVED", eta: "2027-04-03" },
    { id: "eta-status-cancelled", status: "CANCELLED", eta: "2027-04-04" },
    // No row: no ETA at all, a draft, and a PO that waits for approval.
    { id: "eta-null", status: "ORDERED", eta: null },
    { id: "eta-draft", status: "DRAFT", eta: "2027-05-01" },
    { id: "eta-pending", status: "PENDING_APPROVAL", eta: "2027-05-02" },
];
const ELIGIBLE = ["eta-no-amend", "eta-one-amend", "eta-oldest-wins", "eta-set-late", "eta-other-rows", "eta-status-ordered", "eta-status-partial", "eta-status-received", "eta-status-cancelled"];
const EXPECTED: Record<string, { initial: string; eta: string }> = {
    "eta-no-amend": { initial: "2027-01-20", eta: "2027-01-20" },
    "eta-one-amend": { initial: "2027-01-08", eta: "2027-01-12" },
    "eta-oldest-wins": { initial: "2027-01-05", eta: "2027-01-15" },
    "eta-set-late": { initial: "2027-02-03", eta: "2027-02-03" },
    "eta-other-rows": { initial: "2027-03-01", eta: "2027-03-01" },
    "eta-status-ordered": { initial: "2027-04-01", eta: "2027-04-01" },
    "eta-status-partial": { initial: "2027-04-02", eta: "2027-04-02" },
    "eta-status-received": { initial: "2027-04-03", eta: "2027-04-03" },
    "eta-status-cancelled": { initial: "2027-04-04", eta: "2027-04-04" },
};

async function seedPurchaseOrders(): Promise<void> {
    for (const po of PO_CASES) {
        await insertRow(client, "purchase_orders", { id: po.id, slug: po.id, status: po.status, expected_delivery_date: po.eta, po_date: "2026-12-01", exchange_rate: 1 });
        for (const change of po.changes ?? []) {
            await insertRow(client, "purchase_order_changes", {
                po_id: po.id,
                type: change.type ?? "AMENDED",
                before: JSON.stringify({ expected_delivery_date: change.before }),
                after: JSON.stringify({ expected_delivery_date: change.after }),
                created_at: change.at,
            });
        }
    }
}

/** The backfill statement of step 2, cut out of the migration file that runs (the real one or a mutation copy). */
function backfillStatement(): string {
    const sql = readMigration(MIGRATION);
    const start = sql.indexOf('INSERT INTO "purchase_tracking_po_etas"');
    const end = sql.indexOf("-- Step 3", start);
    if (start < 0 || end < 0) throw new Error("the backfill statement of the migration was not found");
    return sql.slice(start, end);
}

async function etaRows(): Promise<Map<string, { initial: string; eta: string; version: number; updated_by: string }>> {
    const { rows } = await client.query<{ po_id: string; initial: string; eta: string; version: number; updated_by: string }>(
        `SELECT po_id, to_char(initial_eta_date, 'YYYY-MM-DD') AS initial, to_char(eta_date, 'YYYY-MM-DD') AS eta, version, updated_by
         FROM purchase_tracking_po_etas`,
    );
    return new Map(rows.map((row) => [row.po_id, row]));
}

async function inTransaction<T>(run: () => Promise<T>): Promise<T> {
    await client.query("BEGIN");
    try {
        await client.query("SET LOCAL session_replication_role = replica");
        return await run();
    } finally {
        await client.query("ROLLBACK");
    }
}

beforeAll(async () => {
    replay = await createReplayDatabase("poeta", BEFORE);
    client = replay.client;
    await client.query("SET session_replication_role = replica");
    await seedPurchaseOrders();
    await client.query(readMigration(MIGRATION));
}, 180_000);
afterAll(async () => {
    await replay.drop();
}, 120_000);

describe("BR19 / AC28: the backfill of the first and latest PO ETA", () => {
    test("a PO ordered before the release with one ETA-changing AMENDED row has the `before` ETA as first ETA (AC28)", async () => {
        const row = (await etaRows()).get("eta-one-amend");
        expect(row).toMatchObject({ initial: "2027-01-08", eta: "2027-01-12" });
    });

    test("a PO without an AMENDED row has its current ETA as first and latest ETA (AC28)", async () => {
        const row = (await etaRows()).get("eta-no-amend");
        expect(row).toMatchObject({ initial: "2027-01-20", eta: "2027-01-20" });
    });

    test("the oldest ETA-changing AMENDED row decides; a row without an ETA change is skipped", async () => {
        const row = (await etaRows()).get("eta-oldest-wins");
        expect(row).toMatchObject({ initial: "2027-01-05", eta: "2027-01-15" });
    });

    test("an ETA that was empty before its first change makes that row's `after` ETA the first ETA", async () => {
        const row = (await etaRows()).get("eta-set-late");
        expect(row).toMatchObject({ initial: "2027-02-03", eta: "2027-02-03" });
    });

    test("an AMENDED row without an ETA change and a row of another type do not set the first ETA", async () => {
        const row = (await etaRows()).get("eta-other-rows");
        expect(row).toMatchObject({ initial: "2027-03-01", eta: "2027-03-01" });
    });

    for (const [id, status] of [
        ["eta-status-ordered", "ORDERED"],
        ["eta-status-partial", "PARTIALLY_RECEIVED"],
        ["eta-status-received", "RECEIVED"],
        ["eta-status-cancelled", "CANCELLED"],
    ] as const) {
        test(`a ${status} PO gets exactly one row with the current ETA as first and latest ETA (PR-S2-F1)`, async () => {
            const { rows } = await client.query<{ n: string }>(`SELECT count(*) AS n FROM purchase_tracking_po_etas WHERE po_id = $1`, [id]);
            expect(rows[0]!.n).toBe("1");
            expect((await etaRows()).get(id)).toMatchObject(EXPECTED[id]!);
        });
    }

    test("every eligible PO has one row with version 1 and the migration actor", async () => {
        const rows = await etaRows();
        for (const id of ELIGIBLE) {
            expect(rows.get(id)).toMatchObject({ ...EXPECTED[id]!, version: 1, updated_by: "system:migration" });
        }
    });

    test("a PO without an ETA, a draft PO, and a PO that waits for approval get no row", async () => {
        const rows = await etaRows();
        expect(rows.has("eta-null")).toBe(false);
        expect(rows.has("eta-draft")).toBe(false);
        expect(rows.has("eta-pending")).toBe(false);
        expect([...rows.keys()].sort()).toEqual([...ELIGIBLE].sort());
    });

    test("a second run of the backfill adds no row and changes no row", async () => {
        const before = [...(await etaRows())].sort(([a], [b]) => a.localeCompare(b));
        await client.query(backfillStatement());
        const after = [...(await etaRows())].sort(([a], [b]) => a.localeCompare(b));
        expect(after).toEqual(before);
    });
});

describe("BR7 / BR8 / AB1: the constraints of purchase_tracking_po_etas", () => {
    test("the first ETA is frozen: an update of initial_eta_date is refused (AB1)", async () => {
        await inTransaction(async () => {
            await client.query(`ALTER TABLE purchase_tracking_po_etas ENABLE ALWAYS TRIGGER purchase_tracking_po_etas_initial_frozen`);
            const refused = await refusal(client, `UPDATE purchase_tracking_po_etas SET initial_eta_date = '2027-06-01' WHERE po_id = 'eta-one-amend'`);
            expect(refused).toMatchObject({ code: CHECK_VIOLATION, constraint: "purchase_tracking_po_etas_initial_frozen" });
            expect(refused?.message).toContain("initial_eta_date of PO eta-one-amend cannot change");
        });
    });

    test("a revision moves eta_date and the version, and the first ETA stays", async () => {
        await inTransaction(async () => {
            await client.query(`ALTER TABLE purchase_tracking_po_etas ENABLE ALWAYS TRIGGER purchase_tracking_po_etas_initial_frozen`);
            // An update that sets initial_eta_date to its own value is no change.
            const refused = await refusal(client, `UPDATE purchase_tracking_po_etas SET eta_date = '2027-01-30', version = version + 1, initial_eta_date = '2027-01-08' WHERE po_id = 'eta-one-amend'`);
            expect(refused).toBeNull();
            expect((await etaRows()).get("eta-one-amend")).toMatchObject({ initial: "2027-01-08", eta: "2027-01-30", version: 2 });
        });
    });

    test("the version is at least 1", async () => {
        await inTransaction(async () => {
            const refused = await refusal(client, `UPDATE purchase_tracking_po_etas SET version = 0 WHERE po_id = 'eta-one-amend'`);
            expect(refused).toMatchObject({ code: CHECK_VIOLATION, constraint: "purchase_tracking_po_etas_version_check" });
            expect(await refusal(client, `UPDATE purchase_tracking_po_etas SET version = 2 WHERE po_id = 'eta-one-amend'`)).toBeNull();
        });
    });

    test("one row per PO", async () => {
        await inTransaction(async () => {
            const refused = await refusal(
                client,
                `INSERT INTO purchase_tracking_po_etas (po_id, initial_eta_date, eta_date, updated_by, updated_at) VALUES ('eta-one-amend', '2027-07-01', '2027-07-01', 'a@test.local', now())`,
            );
            expect(refused).toMatchObject({ code: "23505" });
        });
    });
});

describe("BR7: the target CHECK of purchase_tracking_changes", () => {
    const change = (target: string, operation = "UPDATE"): string => `
        INSERT INTO purchase_tracking_changes (id, po_id, target, target_id, operation, idempotency_key, request_hash, actor_id, created_by, after, response)
        VALUES (gen_random_uuid(), 'eta-one-amend', '${target}', 'x', '${operation}', gen_random_uuid(), '${HASH}', 'actor-1', 'a@test.local', '{}'::jsonb, '{}'::jsonb)`;

    test("PO_ETA is a valid target", async () => {
        await inTransaction(async () => {
            expect(await refusal(client, change("PO_ETA"))).toBeNull();
        });
    });

    test("the earlier targets stay valid and an unknown target is refused", async () => {
        await inTransaction(async () => {
            for (const target of ["PRODUCTION", "SHIPMENT", "REMARK", "PRODUCTION_BATCH"]) {
                expect(await refusal(client, change(target))).toBeNull();
            }
            expect(await refusal(client, change("OTHER"))).toMatchObject({ code: CHECK_VIOLATION, constraint: "purchase_tracking_changes_target_valid" });
        });
    });
});

describe("BR11: the Packing List branch of qc_arrival_delivery_note_document_check", () => {
    const INCOMING = "c0000000-0000-4000-8000-000000000001";
    const FILE_1 = "c0000000-0000-4000-8000-000000000011";
    const FILE_2 = "c0000000-0000-4000-8000-000000000012";
    const refusedBy = { code: CHECK_VIOLATION, constraint: "qc_arrival_delivery_note_document" };

    /** The triggers are constraint triggers; they fire in a replica session when armed with ENABLE ALWAYS. */
    async function arm(): Promise<void> {
        await client.query(`ALTER TABLE qc_attachments ENABLE ALWAYS TRIGGER qc_arrival_delivery_note_document_attachment`);
    }

    async function incoming(over: Record<string, unknown>): Promise<void> {
        await insertRow(client, "qc_incomings", { id: INCOMING, slug: "eta-arrival", delivery_note_document_required: false, tracking_shipment_id: "eta-shipment", po_id: "eta-one-amend", ...over });
    }

    async function file(id: string, documentType: string): Promise<void> {
        await insertRow(client, "qc_attachments", { id, slug: `eta-${id}`, owner_type: "INCOMING", document_type: documentType, incoming_id: INCOMING, size_bytes: 1 });
    }

    test("the last Packing List of a shipment arrival that awaits receipt cannot be deleted", async () => {
        await inTransaction(async () => {
            await arm();
            await incoming({ status: "AWAITING_RECEIPT" });
            await file(FILE_1, "PACKING_LIST");
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            const refused = await refusal(client, `DELETE FROM qc_attachments WHERE id = '${FILE_1}'`);
            expect(refused).toMatchObject(refusedBy);
            expect(refused?.message).toContain("needs at least one active PACKING_LIST file before receipt");
        });
    });

    test("the last Packing List cannot be soft deleted either", async () => {
        await inTransaction(async () => {
            await arm();
            await incoming({ status: "AWAITING_RECEIPT" });
            await file(FILE_1, "PACKING_LIST");
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            const refused = await refusal(client, `UPDATE qc_attachments SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE id = '${FILE_1}'`);
            expect(refused).toMatchObject(refusedBy);
            expect(refused?.message).toContain("PACKING_LIST file before receipt");
        });
    });

    test("one of two Packing Lists can be deleted", async () => {
        await inTransaction(async () => {
            await arm();
            await incoming({ status: "AWAITING_RECEIPT" });
            await file(FILE_1, "PACKING_LIST");
            await file(FILE_2, "PACKING_LIST");
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            expect(await refusal(client, `DELETE FROM qc_attachments WHERE id = '${FILE_1}'`)).toBeNull();
            expect(await refusal(client, `DELETE FROM qc_attachments WHERE id = '${FILE_2}'`)).toMatchObject(refusedBy);
        });
    });

    test("a legacy arrival with a Delivery Note only stays updatable", async () => {
        await inTransaction(async () => {
            await arm();
            await incoming({ status: "AWAITING_RECEIPT", delivery_note_document_required: true });
            await file(FILE_1, "DELIVERY_NOTE");
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            expect(await refusal(client, `UPDATE qc_attachments SET size_bytes = 2 WHERE id = '${FILE_1}'`)).toBeNull();
            expect(await refusal(client, `UPDATE qc_incomings SET delivery_note_number = 'SJ-1' WHERE id = '${INCOMING}'`)).toBeNull();
        });
        // The trigger fires on a type, a deleted_at, or an incoming change. The new branch looks at Packing List files only, so a
        // Delivery Note file of an arrival that holds no Packing List can still be removed when the old rule does not need it.
        await inTransaction(async () => {
            await arm();
            await incoming({ status: "AWAITING_RECEIPT" });
            await file(FILE_1, "DELIVERY_NOTE");
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            expect(await refusal(client, `UPDATE qc_attachments SET deleted_at = now(), deleted_by = 'a@test.local', delete_reason = 'Uji' WHERE id = '${FILE_1}'`)).toBeNull();
        });
    });

    test("an arrival without a shipment, and an arrival past AWAITING_RECEIPT, keep the old rule", async () => {
        await inTransaction(async () => {
            await arm();
            await incoming({ status: "AWAITING_RECEIPT", tracking_shipment_id: null });
            await file(FILE_1, "PACKING_LIST");
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            expect(await refusal(client, `DELETE FROM qc_attachments WHERE id = '${FILE_1}'`)).toBeNull();
        });
        await inTransaction(async () => {
            await arm();
            await incoming({ status: "QUANTITY_CHECK", receipt_id: "eta-receipt", received_on: "2026-12-02" });
            await file(FILE_1, "PACKING_LIST");
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            expect(await refusal(client, `DELETE FROM qc_attachments WHERE id = '${FILE_1}'`)).toBeNull();
        });
    });
});
