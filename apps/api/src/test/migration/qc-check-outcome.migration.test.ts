import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path: bun test src/test/migration/qc-check-outcome.migration.test.ts
// Checks 20261221090600_qc_check_outcome (final-decision data.md I1-I3). Each case copies the CHECK constraints of the migrated
// table into a temp table inside a rolled-back transaction, so the test needs no parent rows.
const client = new Client({ connectionString: env.DATABASE_URL });
beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});

const UUID = "00000000-0000-4000-8000-000000000001";

/** The name of the constraint that refuses the row, or null when the table accepts it. */
async function violated(table: string, row: Record<string, string | number | boolean | null>): Promise<string | null> {
    await client.query("BEGIN");
    try {
        await client.query(`CREATE TEMP TABLE probe (LIKE ${table} INCLUDING CONSTRAINTS INCLUDING DEFAULTS) ON COMMIT DROP`);
        const columns = Object.keys(row);
        const places = columns.map((_column, index) => `$${index + 1}`);
        await client.query(`INSERT INTO probe (${columns.join(", ")}) VALUES (${places.join(", ")})`, Object.values(row));
        return null;
    } catch (error) {
        const { constraint, message } = error as { constraint?: string; message: string };
        return constraint ?? message;
    } finally {
        await client.query("ROLLBACK");
    }
}

const base = { id: UUID, incoming_id: UUID, lot_id: UUID, occurred_on: "2026-12-17", created_by: "probe", created_by_id: "probe" };

describe("qc_counts outcome (I1)", () => {
    const count = { ...base, slug: "qcc-probe", matches_delivery_note: false, expected_qty: 1000, previous_qty: 1000, actual_qty: 998, reason: "Kurang 2" };

    it("a Release moves the difference, and it is the default of every present count", async () => {
        expect(await violated("qc_counts", { ...count, delta_qty: -2, posting_group_id: UUID })).toBeNull();
        expect(await violated("qc_counts", { ...count, delta_qty: 0 })).toBe("qc_counts_quantity_check");
    });

    it("Cek ulang and Hold move nothing, and only a Hold has a BA number", async () => {
        expect(await violated("qc_counts", { ...count, outcome: "RECHECK", delta_qty: 0 })).toBeNull();
        expect(await violated("qc_counts", { ...count, outcome: "HOLD", delta_qty: 0, ba_number: "BAK-202612-00001" })).toBeNull();
        expect(await violated("qc_counts", { ...count, outcome: "RECHECK", delta_qty: -2, posting_group_id: UUID })).toBe("qc_counts_quantity_check");
        expect(await violated("qc_counts", { ...count, outcome: "RECHECK", delta_qty: 0, posting_group_id: UUID })).toBe("qc_counts_posting_check");
        expect(await violated("qc_counts", { ...count, outcome: "HOLD", delta_qty: 0 })).toBe("qc_counts_outcome_check");
        expect(await violated("qc_counts", { ...count, outcome: "RECHECK", delta_qty: 0, ba_number: "BAK-202612-00001" })).toBe("qc_counts_outcome_check");
    });
});

describe("qc_decisions result (I2)", () => {
    const check = { ...base, slug: "qcd-probe", good_qty: 0, reject_qty: 0, defect_qty: 3, recommendation: "ACCEPT" };

    it("Cek ulang and Release move nothing and hold nothing", async () => {
        for (const result of ["RECHECK", "RELEASED"]) {
            expect(await violated("qc_decisions", { ...check, result })).toBeNull();
            for (const extra of [{ good_qty: 1 }, { posting_group_id: UUID }, { held_qty: 1 }, { ba_number: "BAH-202612-00001" }] as Array<Record<string, string | number>>) {
                expect(await violated("qc_decisions", { ...check, result, ...extra })).toBe("qc_decisions_quantity_check");
            }
        }
    });

    it("a final decision still needs its quantity and its posting", async () => {
        const final = { ...check, result: "DECIDED", defect_qty: null, recommendation: null, sample_decision_id: "00000000-0000-4000-8000-000000000002" };
        expect(await violated("qc_decisions", { ...final, good_qty: 995, reject_qty: 3, posting_group_id: UUID })).toBeNull();
        expect(await violated("qc_decisions", { ...final, posting_group_id: UUID })).toBe("qc_decisions_quantity_check");
    });
});

describe("qc_attachments owner (I3)", () => {
    const file = {
        id: UUID, slug: "qcat-probe", owner_type: "COUNT", count_id: UUID, document_type: "BERITA_ACARA", title: "BA", file_key: "qc/probe",
        original_name: "ba.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: "probe", idempotency_key: UUID, request_hash: "a".repeat(64),
    };

    it("a count owns Berita Acara files only", async () => {
        expect(await violated("qc_attachments", file)).toBeNull();
        expect(await violated("qc_attachments", { ...file, document_type: "OTHER" })).toBe("qc_attachments_document_type_owner_check");
        expect(await violated("qc_attachments", { ...file, count_id: null })).toBe("qc_attachments_owner_check");
        expect(await violated("qc_attachments", { ...file, decision_id: UUID })).toBe("qc_attachments_owner_check");
    });
});

// Checks 20261221090700_qc_lot_box_lines (final-decision data.md I6).
describe("qc_lot_box_lines (I6)", () => {
    const line = { id: UUID, lot_id: UUID, position: 1, box_content_qty: 200, box_count: 10 };

    it("a line has a position, contents, and at least one box", async () => {
        expect(await violated("qc_lot_box_lines", line)).toBeNull();
        for (const wrong of [{ position: 0 }, { box_content_qty: 0 }, { box_count: 0 }]) {
            expect(await violated("qc_lot_box_lines", { ...line, ...wrong })).toBe("qc_lot_box_lines_values_check");
        }
    });

    it("a saved line is frozen", async () => {
        const { rows } = await client.query(`SELECT 1 FROM pg_trigger WHERE "tgrelid" = 'public.qc_lot_box_lines'::regclass
            AND "tgfoid" = 'public.qc_inspection_lines_frozen_guard'::regproc`);
        expect(rows).toHaveLength(1);
    });
});
