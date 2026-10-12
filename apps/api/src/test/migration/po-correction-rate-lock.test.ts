import { describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";

type ColumnRow = { table_name: string; column_name: string; is_nullable: "YES" | "NO"; data_type: string };
const MIGRATION = new URL("../../../prisma/migrations/20261012170000_po_correction_rate_lock/migration.sql", import.meta.url);

const backfillBlock = async (): Promise<string> => {
    const sql = await Bun.file(MIGRATION).text();
    const start = sql.indexOf("-- backfill:start");
    const end = sql.indexOf("-- backfill:end");
    if (start < 0 || end < 0) throw new Error("backfill markers missing");
    return sql.slice(start, end);
};

class Rollback extends Error {}

describe("po_correction_rate_lock migration", () => {
    test("adds correction anchors, outcome, nullable reason", async () => {
        const rows = await prisma.$queryRaw<ColumnRow[]>`
            SELECT table_name, column_name, is_nullable, data_type FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'purchase_approval_corrections'
              AND column_name IN ('anchor_rm_id', 'anchor_sort_order', 'outcome', 'outcome_value', 'reason')`;
        const byName = new Map(rows.map((row) => [row.column_name, row]));
        expect(byName.get("anchor_rm_id")?.is_nullable).toBe("YES");
        expect(byName.get("anchor_sort_order")?.data_type).toBe("integer");
        expect(byName.get("outcome")?.is_nullable).toBe("YES");
        expect(byName.get("outcome_value")?.data_type).toBe("jsonb");
        expect(byName.get("reason")?.is_nullable).toBe("YES");
    });

    test("adds nullable PO rate snapshot FK and nullable item snapshots (old writer stays valid)", async () => {
        const rows = await prisma.$queryRaw<ColumnRow[]>`
            SELECT table_name, column_name, is_nullable, data_type FROM information_schema.columns
            WHERE table_schema = 'public' AND (
                  (table_name = 'purchase_orders' AND column_name = 'exchange_rate_history_id')
               OR (table_name = 'purchase_order_items' AND column_name IN ('unit_price_idr', 'line_total', 'line_total_idr')))`;
        const byName = new Map(rows.map((row) => [`${row.table_name}.${row.column_name}`, row]));
        expect(byName.get("purchase_orders.exchange_rate_history_id")?.is_nullable).toBe("YES");
        for (const column of ["unit_price_idr", "line_total", "line_total_idr"]) {
            expect(byName.get(`purchase_order_items.${column}`)?.is_nullable).toBe("YES");
            expect(byName.get(`purchase_order_items.${column}`)?.data_type).toBe("numeric");
        }
    });

    test("indexes the new foreign keys", async () => {
        const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
            SELECT indexname FROM pg_indexes
            WHERE schemaname = 'public' AND tablename IN ('purchase_approval_corrections', 'purchase_orders')`;
        const names = rows.map((row) => row.indexname);
        expect(names).toContain("purchase_approval_corrections_anchor_rm_id_idx");
        expect(names).toContain("purchase_orders_exchange_rate_history_id_idx");
    });

    test("backfill block fills all three snapshots on pre-migration rows (non-IDR rounding + IDR)", async () => {
        const block = await backfillBlock();
        type Row = { id: string; unit_price_idr: string; line_total: string; line_total_idr: string };
        let result: Row[] = [];
        await prisma.$transaction(async (tx) => {
            // Isolated schema shaped like the pre-migration tables; dropped by the rollback.
            await tx.$executeRawUnsafe(`CREATE SCHEMA po_backfill_case`);
            await tx.$executeRawUnsafe(`SET LOCAL search_path TO po_backfill_case`);
            await tx.$executeRawUnsafe(`CREATE TABLE "purchase_orders" ("id" text PRIMARY KEY, "exchange_rate" numeric(18,6) NOT NULL)`);
            await tx.$executeRawUnsafe(`CREATE TABLE "purchase_order_items" ("id" text PRIMARY KEY, "po_id" text NOT NULL, "ordered_qty" numeric(18,2) NOT NULL, "unit_price" numeric(18,2) NOT NULL,
                "unit_price_idr" numeric(18,2), "line_total" numeric(18,2), "line_total_idr" numeric(18,2))`);
            await tx.$executeRawUnsafe(`INSERT INTO "purchase_orders" VALUES ('usd', 16245.555555), ('idr', 1)`);
            await tx.$executeRawUnsafe(`INSERT INTO "purchase_order_items" ("id", "po_id", "ordered_qty", "unit_price") VALUES
                ('a', 'usd', 3.33, 2.67), ('b', 'idr', 7, 1500.55)`);
            await tx.$executeRawUnsafe(block);
            result = await tx.$queryRawUnsafe<Row[]>(`SELECT id, unit_price_idr::text, line_total::text, line_total_idr::text FROM "purchase_order_items" ORDER BY id`);
            throw new Rollback();
        }).catch((error: unknown) => { if (!(error instanceof Rollback)) throw error; });
        expect(result).toEqual([
            // 2.67 × 16245.555555 = 43375.63333 → 43375.63; 3.33 × 2.67 = 8.8911 → 8.89; 8.89 × 16245.555555 = 144422.9889 → 144422.99
            { id: "a", unit_price_idr: "43375.63", line_total: "8.89", line_total_idr: "144422.99" },
            { id: "b", unit_price_idr: "1500.55", line_total: "10503.85", line_total_idr: "10503.85" },
        ]);
    });
});
