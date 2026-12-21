import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path: bun test src/test/migration/qc-counts-reason-check.migration.test.ts
// Checks 20261123100000_qc_counts_reason_check_relax: a count that differs from the reference quantity still needs a
// reason, a count equal to the reference quantity does not (README BR5). Each case copies the CHECK constraints of the
// migrated qc_counts into a temp table inside a rolled-back transaction, so the test needs no parent rows.
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});

type CountRow = { matches_delivery_note: boolean; expected_qty: number; actual_qty: number; reason: string | null };

const insert = async (row: CountRow): Promise<{ code?: string; constraint?: string }> => {
    await client.query("BEGIN");
    try {
        await client.query(`CREATE TEMP TABLE qc_counts_probe (LIKE qc_counts INCLUDING CONSTRAINTS INCLUDING DEFAULTS) ON COMMIT DROP`);
        await client.query(
            `INSERT INTO qc_counts_probe (id, slug, incoming_id, lot_id, matches_delivery_note, expected_qty, previous_qty, actual_qty, delta_qty, reason, posting_group_id, occurred_on, created_by, created_by_id)
             VALUES (gen_random_uuid(), 'qcc-probe', gen_random_uuid(), gen_random_uuid(), $1::boolean, $2::numeric, $2::numeric, $3::numeric, $3::numeric - $2::numeric, $4::varchar, CASE WHEN $3::numeric = $2::numeric THEN NULL ELSE gen_random_uuid() END, CURRENT_DATE, 'probe', 'probe')`,
            [row.matches_delivery_note, row.expected_qty, row.actual_qty, row.reason],
        );
        return {};
    } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string };
        return { code: code ?? "unknown", ...(constraint !== undefined && { constraint }) };
    } finally {
        await client.query("ROLLBACK");
    }
};

describe("20261123100000_qc_counts_reason_check_relax", () => {
    it("accepts matches_delivery_note = false with actual_qty = expected_qty and no reason", async () => {
        expect(await insert({ matches_delivery_note: false, expected_qty: 100, actual_qty: 100, reason: null })).toEqual({});
    });

    it("refuses matches_delivery_note = false with actual_qty <> expected_qty and no reason (23514)", async () => {
        expect(await insert({ matches_delivery_note: false, expected_qty: 100, actual_qty: 98, reason: null })).toEqual({ code: "23514", constraint: "qc_counts_reason_check" });
    });

    it("keeps accepting matches_delivery_note = false with a reason and a difference", async () => {
        expect(await insert({ matches_delivery_note: false, expected_qty: 100, actual_qty: 98, reason: "Kurang 2" })).toEqual({});
    });

    it("refuses matches_delivery_note = true with actual_qty <> expected_qty (23514)", async () => {
        expect(await insert({ matches_delivery_note: true, expected_qty: 100, actual_qty: 98, reason: "Kurang 2" })).toEqual({ code: "23514", constraint: "qc_counts_reason_check" });
    });

    it("keeps accepting matches_delivery_note = true with actual_qty = expected_qty", async () => {
        expect(await insert({ matches_delivery_note: true, expected_qty: 100, actual_qty: 100, reason: null })).toEqual({});
    });
});
