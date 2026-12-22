import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import { createReplayDatabase, insertRow, readMigration, refusal, type ReplayDatabase } from "./qc-migration-replay.js";

// bun test --serial src/test/migration/qc-penyerahan-to-handovers.migration.test.ts
// T9 of docs/plans/2026-12-21-back-merge-qc-final-decision.md: AC5, AC7, AC8, AC9 and the prechecks of BR10 and BR12.
// The real migrations run in order in a disposable database, up to the one before 20261221100000, so the old
// qc_penyerahan tables, their CHECK rules, and the #995 qc_handovers tables are the real ones. Each case writes old rows in
// one transaction, runs the real 20261221100000 file, reads the result, and rolls back. Foreign keys are off for the
// transaction (session_replication_role = replica) so a case needs no PO, receipt, or Warehouse rows; every CHECK stays on.
const MIGRATION = "20261221100000_qc_penyerahan_to_handovers";
const BEFORE = "20261221091100_qc_lot_batch_changes";
const QC = "wh-qc";
const DEST = "wh-dest";

let replay: ReplayDatabase;
let client: Client;

beforeAll(async () => {
    replay = await createReplayDatabase("pyr", BEFORE);
    client = replay.client;
}, 120_000);
// DROP DATABASE of the replay can take longer than the 5 s hook default right after a parallel API suite.
afterAll(async () => {
    await replay.drop();
}, 120_000);

type Row = Record<string, unknown>;
const insert = (table: string, over: Row): Promise<void> => insertRow(client, table, over);

/** One transaction that always rolls back, with the foreign keys off. */
async function inTransaction<T>(run: () => Promise<T>): Promise<T> {
    await client.query("BEGIN");
    try {
        await client.query("SET LOCAL session_replication_role = replica");
        return await run();
    } finally {
        await client.query("ROLLBACK");
    }
}

const at = (minute: number): string => `2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`;

async function lot(id: string, over: Row = {}): Promise<void> {
    await insert("qc_lots", { id, qc_warehouse_id: QC, item_id: "itm-1", item_type: "RM", received_qty: "10", accepted_qty: "10", good_qty: "10", ...over });
}

type Document = { number: string | null; status: "DRAFT" | "POSTED" | "REVERSED"; kind?: "RM" | "FG"; destination?: string | null };

async function document(id: string, doc: Document): Promise<void> {
    const posted = doc.status !== "DRAFT";
    const reversed = doc.status === "REVERSED";
    await insert("qc_penyerahan", {
        id,
        slug: `pyr-${id}`,
        penyerahan_number: doc.number,
        status: doc.status,
        incoming_id: randomUUID(),
        qc_warehouse_id: QC,
        destination_kind: doc.kind ?? "RM",
        destination_warehouse_id: doc.destination === undefined ? (posted ? DEST : null) : doc.destination,
        submitted_by: posted ? "Tester" : null,
        submitted_by_id: posted ? "acc-submit" : null,
        submitted_at: posted ? at(0) : null,
        reversed_by: reversed ? "Pembatal" : null,
        reversed_by_id: reversed ? "acc-reverse" : null,
        reversed_at: reversed ? at(30) : null,
        reverse_reason: reversed ? "salah hitung" : null,
        updated_at: at(0),
    });
}

type Line = { qty?: string | null; posting?: string | null; reverse?: string | null; minute?: number; lotId?: string };

async function line(documentId: string, over: Line): Promise<string> {
    const id = randomUUID();
    await insert("qc_penyerahan_lines", {
        id,
        slug: `pyr-line-${id}`,
        penyerahan_id: documentId,
        lot_id: over.lotId ?? randomUUID(),
        qc_warehouse_id: QC,
        qty: over.qty === undefined ? "5.00" : over.qty,
        posting_group_id: over.posting === undefined ? randomUUID() : over.posting,
        reverse_posting_group_id: over.reverse ?? null,
        created_at: at(over.minute ?? 0),
        updated_at: at(0),
    });
    return id;
}

/** A POSTED line with its lot in the QC Warehouse of the line. */
async function postedLine(documentId: string, over: Line = {}): Promise<{ lotId: string; posting: string }> {
    const lotId = over.lotId ?? randomUUID();
    await lot(lotId);
    const posting = over.posting ?? randomUUID();
    await line(documentId, { ...over, lotId, posting });
    return { lotId, posting };
}

async function runMigration(): Promise<void> {
    replay.notices.length = 0;
    await client.query(readMigration(MIGRATION));
}

async function tablesLeft(): Promise<string[]> {
    const { rows } = await client.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'qc\\_penyerahan%' ORDER BY 1`,
    );
    return rows.map((row) => row.table_name);
}

describe("AC7 / BR10: a POSTED document moves into one qc_handovers document per line", () => {
    test("QCP-001 with lines of 5 and 3 and a DRAFT: QCP-001 and QCP-001-2 are RECEIVED, the DRAFT is dropped with a notice", async () => {
        await inTransaction(async () => {
            const posted = randomUUID();
            await document(posted, { number: "QCP-001", status: "POSTED" });
            const first = await postedLine(posted, { qty: "5.00", minute: 1 });
            const second = await postedLine(posted, { qty: "3.00", minute: 2 });
            const draft = randomUUID();
            await document(draft, { number: null, status: "DRAFT" });
            await line(draft, { qty: null, posting: null });

            await runMigration();

            const { rows } = await client.query<Row>(
                `SELECT h.handover_number, h.status::text AS status, h.source_warehouse_id, h.destination_warehouse_id, h.destination_kind::text AS kind,
                        h.occurred_on::text AS occurred_on, h.surrendered_by_id, h.surrendered_by_name, h.received_by_id, h.received_by_name,
                        h.receive_posting_group_id, h.reverse_posting_group_id, h.created_by, h.created_by_id,
                        i.lot_id, i.qty::text AS qty, i.received_qty::text AS received_qty, i.fg_id
                   FROM qc_handovers h JOIN qc_handover_items i ON i.handover_id = h.id
                  ORDER BY h.handover_number`,
            );
            const common = {
                status: "RECEIVED", source_warehouse_id: QC, destination_warehouse_id: DEST, kind: "RM", occurred_on: "2026-12-01",
                surrendered_by_id: "acc-submit", surrendered_by_name: "Tester", received_by_id: null,
                received_by_name: "Penyerahan lama (langsung diterima)", reverse_posting_group_id: null, created_by: "Tester",
                created_by_id: "acc-submit", fg_id: null,
            };
            expect(rows).toEqual([
                { ...common, handover_number: "QCP-001", receive_posting_group_id: first.posting, lot_id: first.lotId, qty: "5.00", received_qty: "5.00" },
                { ...common, handover_number: "QCP-001-2", receive_posting_group_id: second.posting, lot_id: second.lotId, qty: "3.00", received_qty: "3.00" },
            ]);
            expect(replay.notices).toContain("qc_penyerahan: 1 DRAFT documents with 1 lines are dropped (BR10)");
            expect(await tablesLeft()).toEqual([]);
            const { rows: enums } = await client.query(`SELECT 1 FROM pg_type WHERE typname = 'QCPenyerahanStatus'`);
            expect(enums).toEqual([]);
        });
    });

    test("a REVERSED line becomes a REVERSED document with its reversal fields and reverse posting group", async () => {
        await inTransaction(async () => {
            const reversed = randomUUID();
            await document(reversed, { number: "QCP-002", status: "REVERSED", kind: "FG" });
            const reverse = randomUUID();
            const moved = await postedLine(reversed, { qty: "4.00", reverse });

            await runMigration();

            const { rows } = await client.query<Row>(
                `SELECT handover_number, status::text AS status, destination_kind::text AS kind, reversed_by, reversed_by_id, reverse_reason,
                        receive_posting_group_id, reverse_posting_group_id FROM qc_handovers`,
            );
            expect(rows).toEqual([
                {
                    handover_number: "QCP-002", status: "REVERSED", kind: "FG", reversed_by: "Pembatal", reversed_by_id: "acc-reverse",
                    reverse_reason: "salah hitung", receive_posting_group_id: moved.posting, reverse_posting_group_id: reverse,
                },
            ]);
        });
    });

    test("with no qc_penyerahan row the migration moves nothing and still drops the staging model", async () => {
        await inTransaction(async () => {
            await runMigration();
            const { rows } = await client.query(`SELECT 1 FROM qc_handovers`);
            expect(rows).toEqual([]);
            expect(replay.notices).toContain("qc_penyerahan: 0 DRAFT documents with 0 lines are dropped (BR10)");
            expect(await tablesLeft()).toEqual([]);
        });
    });
});

describe("AC8 / BR11: a lot handed over from a staging Penyerahan is in the QC Warehouse", () => {
    test("handed_over_qty 10 with stock_place QC_WAREHOUSE passes qc_lots_stock_place_check; DESTINATION is refused", async () => {
        await inTransaction(async () => {
            const posted = randomUUID();
            await document(posted, { number: "QCP-003", status: "POSTED" });
            const lotId = randomUUID();
            await lot(lotId, { good_qty: "0", handed_over_qty: "10", stock_place: "QC_WAREHOUSE" });
            await line(posted, { lotId, qty: "10.00" });

            await runMigration();

            const { rows } = await client.query<{ stock_place: string; handed_over_qty: string }>(
                `SELECT stock_place::text AS stock_place, handed_over_qty::text AS handed_over_qty FROM qc_lots WHERE id = $1`,
                [lotId],
            );
            expect(rows).toEqual([{ stock_place: "QC_WAREHOUSE", handed_over_qty: "10.00" }]);
            const refused = await refusal(client, `UPDATE qc_lots SET stock_place = 'DESTINATION' WHERE id = '${lotId}'`);
            expect(refused).toMatchObject({ code: "23514", constraint: "qc_lots_stock_place_check" });
            // The migration adds no stock_place update of its own (BR11): the moved document leaves the lot as it was.
            expect(await refusal(client, `UPDATE qc_lots SET stock_place = 'QC_WAREHOUSE' WHERE id = '${lotId}'`)).toBeNull();
        });
    });
});

describe("AC9 / BR12: the audit rows follow the moved document by posting group", () => {
    test("PENYERAHAN_POSTED → HANDOVER_RECEIVED and PENYERAHAN_REVERSED → HANDOVER_REVERSED, owner and source on the new document", async () => {
        await inTransaction(async () => {
            const reversed = randomUUID();
            await document(reversed, { number: "QCP-004", status: "REVERSED" });
            const reverse = randomUUID();
            const moved = await postedLine(reversed, { reverse });
            const other = randomUUID();
            await document(other, { number: "QCP-005", status: "POSTED" });
            const otherLine = await postedLine(other);
            const incomingId = randomUUID();
            const audit = async (slug: string, type: string, group: string | null, over: Row = {}): Promise<void> =>
                insert("qc_audit_events", {
                    id: randomUUID(), slug, event_type: type, actor_id: "acc", actor_email: "a@test.local", incoming_id: incomingId,
                    posting_group_id: group, source_type: "QC_PENYERAHAN", source_id: reversed, ...over,
                });
            await audit("ev-posted", "PENYERAHAN_POSTED", moved.posting);
            await audit("ev-reversed", "PENYERAHAN_REVERSED", reverse);
            await audit("ev-other-posted", "PENYERAHAN_POSTED", otherLine.posting, { source_id: other });
            await audit("ev-unrelated", "INCOMING_RECEIVED", null, { source_type: null, source_id: null });

            await runMigration();

            const { rows } = await client.query<Row>(
                `SELECT e.slug, e.event_type::text AS event_type, h.handover_number, e.incoming_id, e.source_type, (e.source_id = e.handover_id) AS source_is_owner
                   FROM qc_audit_events e LEFT JOIN qc_handovers h ON h.id = e.handover_id ORDER BY e.slug`,
            );
            expect(rows).toEqual([
                { slug: "ev-other-posted", event_type: "HANDOVER_RECEIVED", handover_number: "QCP-005", incoming_id: null, source_type: "QC_HANDOVER", source_is_owner: true },
                { slug: "ev-posted", event_type: "HANDOVER_RECEIVED", handover_number: "QCP-004", incoming_id: null, source_type: "QC_HANDOVER", source_is_owner: true },
                { slug: "ev-reversed", event_type: "HANDOVER_REVERSED", handover_number: "QCP-004", incoming_id: null, source_type: "QC_HANDOVER", source_is_owner: true },
                { slug: "ev-unrelated", event_type: "INCOMING_RECEIVED", handover_number: null, incoming_id: incomingId, source_type: null, source_is_owner: null },
            ]);
        });
    });

    test("PENYERAHAN_* is still an enum value after this migration; the rebuild is the next migration", async () => {
        const { rows } = await client.query<{ enumlabel: string }>(
            `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'QCAuditEventType' AND e.enumlabel LIKE 'PENYERAHAN%' ORDER BY 1`,
        );
        expect(rows.map((row) => row.enumlabel)).toEqual(["PENYERAHAN_POSTED", "PENYERAHAN_REVERSED"]);
    });
});

// Each precheck raises on a bad row and names its rule; the data stays where it was (the statement is refused whole).
describe("prechecks raise on a bad row and move nothing", () => {
    async function expectRefused(prepare: () => Promise<void>, message: RegExp, dropConstraints: string[] = []): Promise<void> {
        await inTransaction(async () => {
            // A case that needs a row the old CHECK rules refuse drops those rules inside its rolled-back transaction.
            for (const constraint of dropConstraints) {
                const table = constraint.startsWith("qc_penyerahan_lines_") ? "qc_penyerahan_lines" : "qc_penyerahan";
                await client.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${constraint}"`);
            }
            await prepare();
            const countHandovers = async (): Promise<string> => (await client.query<{ n: string }>(`SELECT count(*) AS n FROM qc_handovers`)).rows[0]!.n;
            const handoversBefore = await countHandovers();
            const refused = await refusal(client, readMigration(MIGRATION));
            expect(refused?.message).toMatch(message);
            expect(await tablesLeft()).toEqual(["qc_penyerahan", "qc_penyerahan_lines"]);
            expect(await countHandovers()).toBe(handoversBefore);
        });
    }

    test("BR10: a posted line with qty 0 is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-010", status: "POSTED" });
            await postedLine(id, { qty: "0" });
        }, /^BR10: 1 non-DRAFT qc_penyerahan_lines without qty > 0/, ["qc_penyerahan_lines_qty_check"]);
    });

    test("BR10: a posted line without a posting group is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-011", status: "POSTED" });
            const lotId = randomUUID();
            await lot(lotId);
            await line(id, { lotId, qty: "5.00", posting: null });
        }, /^BR10: 1 non-DRAFT qc_penyerahan_lines without qty > 0, posting_group_id/, ["qc_penyerahan_lines_posting_check"]);
    });

    test("BR10: a line whose lot is not in the QC Warehouse of the line is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-012", status: "POSTED" });
            const lotId = randomUUID();
            await lot(lotId, { qc_warehouse_id: "wh-other" });
            await line(id, { lotId });
        }, /^BR10: 1 non-DRAFT qc_penyerahan_lines without qty > 0, posting_group_id, or a lot in the QC Warehouse/);
    });

    test("BR10: a line whose lot does not exist is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-013", status: "POSTED" });
            await line(id, {});
        }, /^BR10: 1 non-DRAFT qc_penyerahan_lines without qty > 0/);
    });

    test("BR10: a posted document with the QC Warehouse as destination is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-014", status: "POSTED", destination: QC });
            await postedLine(id);
        }, /^BR10: 1 non-DRAFT qc_penyerahan without number, destination Warehouse, or submit fields/, ["qc_penyerahan_warehouses_check"]);
    });

    test("BR10: a posted document without a destination Warehouse is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-015", status: "POSTED", destination: null });
            await postedLine(id);
        }, /^BR10: 1 non-DRAFT qc_penyerahan without number, destination Warehouse, or submit fields/, ["qc_penyerahan_draft_check"]);
    });

    test("BR10: a REVERSED line without reverse_posting_group_id is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-016", status: "REVERSED" });
            await postedLine(id);
        }, /^BR10: 1 REVERSED qc_penyerahan_lines without reverse_posting_group_id/);
    });

    test("BR10: a line of a POSTED document that holds a reverse posting group is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-017", status: "POSTED" });
            await postedLine(id, { reverse: randomUUID() });
        }, /^BR10: 1 lines of a POSTED qc_penyerahan hold a reverse_posting_group_id/);
    });

    test("BR10: a line group that a handover already uses is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-018", status: "POSTED" });
            const moved = await postedLine(id);
            await insert("qc_handovers", {
                id: randomUUID(), slug: "held", handover_number: "QCH-1", status: "SENT", source_warehouse_id: QC, destination_warehouse_id: DEST,
                occurred_on: "2026-12-01", created_by: "t", created_by_id: "t", surrendered_by_id: "x", receive_posting_group_id: null,
                reverse_posting_group_id: moved.posting, updated_at: at(0),
            });
        }, /^BR10: 1 qc_penyerahan_lines already used as a posting group of qc_handovers/);
    });

    test("BR10: a target number that qc_handovers already holds is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-019", status: "POSTED" });
            await postedLine(id);
            await insert("qc_handovers", {
                id: randomUUID(), slug: "taken", handover_number: "QCP-019", status: "DRAFT", source_warehouse_id: QC, destination_warehouse_id: DEST,
                occurred_on: "2026-12-01", created_by: "t", created_by_id: "t", updated_at: at(0),
            });
        }, /^BR10: 1 target handover numbers longer than 30 characters or already in qc_handovers/);
    });

    test("BR10: a second line whose number with the suffix passes 30 characters is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "N".repeat(30), status: "POSTED" });
            await postedLine(id, { minute: 1 });
            await postedLine(id, { minute: 2 });
        }, /^BR10: 1 target handover numbers longer than 30 characters or already in qc_handovers/);
    });

    test("BR10: two moved lines that would get the same number are refused", async () => {
        await expectRefused(async () => {
            const first = randomUUID();
            await document(first, { number: "QCP-020", status: "POSTED" });
            await postedLine(first, { minute: 1 });
            await postedLine(first, { minute: 2 });
            const clash = randomUUID();
            await document(clash, { number: "QCP-020-2", status: "POSTED" });
            await postedLine(clash);
        }, /^BR10: 1 duplicate target handover numbers among the moved lines/);
    });

    test("BR12: a PENYERAHAN_* audit row that matches no moved line is refused", async () => {
        await expectRefused(async () => {
            const id = randomUUID();
            await document(id, { number: "QCP-021", status: "POSTED" });
            await postedLine(id);
            await insert("qc_audit_events", {
                id: randomUUID(), slug: "ev-lost", event_type: "PENYERAHAN_POSTED", actor_id: "acc", actor_email: "a@test.local",
                incoming_id: randomUUID(), posting_group_id: randomUUID(),
            });
        }, /^BR12: 1 PENYERAHAN_\* audit rows, 0 matched a moved line by posting group, 0 distinct; each row must match exactly one line/);
    });

    test("BR12: a PENYERAHAN_* audit row of a DRAFT line (no stock effect) matches nothing and is refused", async () => {
        await expectRefused(async () => {
            const draft = randomUUID();
            await document(draft, { number: null, status: "DRAFT" });
            const group = randomUUID();
            await line(draft, { qty: null, posting: null });
            await insert("qc_audit_events", {
                id: randomUUID(), slug: "ev-draft", event_type: "PENYERAHAN_POSTED", actor_id: "acc", actor_email: "a@test.local",
                incoming_id: randomUUID(), posting_group_id: group,
            });
        }, /^BR12: 1 PENYERAHAN_\* audit rows, 0 matched/);
    });
});
