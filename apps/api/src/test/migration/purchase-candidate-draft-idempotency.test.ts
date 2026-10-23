import { describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";

type IndexRow = { indexname: string; indexdef: string };
type ConstraintRow = { conname: string; confdeltype: string };

describe("purchase_candidate_draft_idempotency migration", () => {
    test("creates the key table with a unique (scope, key) index and a po_id index", async () => {
        const rows = await prisma.$queryRaw<IndexRow[]>`
            SELECT indexname, indexdef FROM pg_indexes
            WHERE schemaname = 'public' AND tablename = 'purchase_candidate_draft_requests'`;
        const unique = rows.find((row) => row.indexdef.includes("(idempotency_scope, idempotency_key)"));
        expect(unique?.indexdef).toContain("UNIQUE");
        expect(rows.some((row) => row.indexdef.includes("(po_id)"))).toBe(true);
    });

    test("cascades key rows when a draft PO is deleted", async () => {
        const rows = await prisma.$queryRaw<ConstraintRow[]>`
            SELECT conname, confdeltype::text AS confdeltype FROM pg_constraint
            WHERE conrelid = 'purchase_candidate_draft_requests'::regclass AND contype = 'f'`;
        expect(rows).toEqual([{ conname: "purchase_candidate_draft_requests_po_id_fkey", confdeltype: "c" }]);
    });
});
