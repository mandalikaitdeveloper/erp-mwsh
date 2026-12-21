import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path: bun test src/test/migration/qc-handover-receipt.migration.test.ts
// Checks 20261221090900_qc_handover_sent_status and 20261221091000_qc_handover_receipt (final-decision BR37 to BR39). Each case
// works on temp copies of the tables inside a rolled-back transaction, so the test needs no parent rows.
const client = new Client({ connectionString: env.DATABASE_URL });
beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});

const UUID = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
type Row = Record<string, string | number | null>;

const insert = async (table: string, row: Row) => {
    const columns = Object.keys(row);
    await client.query(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((_column, index) => `$${index + 1}`).join(", ")})`, Object.values(row));
};
const inTransaction = async <T>(work: () => Promise<T>): Promise<T> => {
    await client.query("BEGIN");
    try {
        return await work();
    } finally {
        await client.query("ROLLBACK");
    }
};
const copyOf = (table: string) => client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING CONSTRAINTS INCLUDING DEFAULTS) ON COMMIT DROP`);

/** The name of the constraint that refuses the row, or null when the table accepts it. */
const violated = (table: string, row: Row) => inTransaction(async () => {
    await copyOf(table);
    return insert(`pg_temp.${table}`, row).then(() => null, (error: { constraint?: string; message: string }) => error.constraint ?? error.message);
});

const document: Row = {
    id: UUID, slug: "qch-probe", handover_number: "QCH-1", status: "SENT", source_warehouse_id: "qc", destination_warehouse_id: "rm", occurred_on: "2026-12-17",
    created_by: "probe", created_by_id: "probe", surrendered_by_id: "qc-head", updated_at: "2026-12-17",
};
const received: Row = { ...document, status: "RECEIVED", received_at: "2026-12-17", receive_posting_group_id: UUID, received_by_id: "gudang" };
const item: Row = { id: UUID, slug: "qchi-probe", handover_id: UUID, lot_id: UUID, source_warehouse_id: "qc", destination_warehouse_id: "rm", qty: 10, updated_at: "2026-12-17" };

describe("20261221091000_qc_handover_receipt", () => {
    it("a sent document names its sender and has no receipt yet", async () => {
        expect(await violated("qc_handovers", document)).toBeNull();
        for (const extra of [{ surrendered_by_id: null }, { received_at: "2026-12-17" }, { receive_posting_group_id: UUID }] as Row[]) {
            expect(await violated("qc_handovers", { ...document, ...extra })).toBe("qc_handovers_sent_check");
        }
    });

    it("the sender never receives, and an old document without a receiver stays valid", async () => {
        expect(await violated("qc_handovers", received)).toBeNull();
        expect(await violated("qc_handovers", { ...received, received_by_id: null })).toBeNull();
        expect(await violated("qc_handovers", { ...received, received_by_id: "qc-head" })).toBe("qc_handovers_receiver_check");
    });

    it("a line receives from 0 to what QC sent", async () => {
        for (const received_qty of [null, 0, 10]) expect(await violated("qc_handover_items", { ...item, received_qty })).toBeNull();
        for (const received_qty of [-1, 10.01]) expect(await violated("qc_handover_items", { ...item, received_qty })).toBe("qc_handover_items_received_qty_check");
    });

    it("the backfill fills the lines of posted documents only", async () => {
        const sql = readFileSync(new URL("../../../prisma/migrations/20261221091000_qc_handover_receipt/migration.sql", import.meta.url), "utf8");
        const backfill = /UPDATE "qc_handover_items"[^;]+;/.exec(sql)![0];
        const rows = await inTransaction(async () => {
            await copyOf("qc_handovers");
            await copyOf("qc_handover_items");
            await insert("pg_temp.qc_handovers", received);
            await insert("pg_temp.qc_handovers", { ...document, id: OTHER, slug: "qch-draft", handover_number: "QCH-2", status: "DRAFT" });
            await insert("pg_temp.qc_handover_items", item);
            await insert("pg_temp.qc_handover_items", { ...item, id: OTHER, slug: "qchi-draft", handover_id: OTHER });
            await client.query(backfill);
            return (await client.query<{ slug: string; received_qty: string | null }>("SELECT slug, received_qty FROM pg_temp.qc_handover_items ORDER BY slug")).rows;
        });
        expect(rows).toEqual([{ slug: "qchi-draft", received_qty: null }, { slug: "qchi-probe", received_qty: "10.00" }]);
    });
});
