import { describe, expect, test } from "bun:test";
import { parseHistoryChanges } from "../../../../modules/application/purchase/internal/purchase-order-history.shared.js";

// bun run --cwd apps/api test ./src/test/purchase/po/history/history.transaction-control.test.ts
// PU3 T8 (BR19, BR27; data.md → History row shape): the history parser reads the seven new types and the new `after` keys of the
// three old types. A broken row gives `changes: []`.
const REF = { po_id: "po-b-id", slug: "po-b", po_number: "PO-001-B" };
const pairs = (changes: ReturnType<typeof parseHistoryChanges>) => changes.map((c) => [c.field, c.line_slug, c.before, c.after]);

describe("parseHistoryChanges: PU3 types", () => {
    test("REVISION_REQUESTED reads revision_slug, type, and fields only", () => {
        const changes = parseHistoryChanges("REVISION_REQUESTED", { version: 3 }, { version: 3, revision_slug: "rev-1", type: "AMEND", fields: ["unit_price", "notes"], junk: "x" });

        expect(pairs(changes)).toEqual([
            ["revision_slug", null, null, "rev-1"],
            ["type", null, null, "AMEND"],
            ["fields", null, null, JSON.stringify(["unit_price", "notes"])],
        ]);
    });

    test("REVISION_RETURNED and REVISION_WITHDRAWN read revision_slug and type", () => {
        for (const type of ["REVISION_RETURNED", "REVISION_WITHDRAWN"] as const) {
            expect(pairs(parseHistoryChanges(type, { version: 3 }, { revision_slug: "rev-9", type: "SPLIT", fields: ["x"] }))).toEqual([
                ["revision_slug", null, null, "rev-9"],
                ["type", null, null, "SPLIT"],
            ]);
        }
    });

    test("SPLIT_APPLIED reads the numbers, split_to, revision keys, line quantities, charge amounts, and terms", () => {
        const changes = parseHistoryChanges(
            "SPLIT_APPLIED",
            { po_number: "PO-001", lines: { "line-a": { ordered_qty: "10.0000" } }, charges: { "chg-1": { amount: "100.00" } }, terms: [{ percent: 100 }] },
            {
                po_number: "PO-001-A", split_to: REF, revision_no: 2, signed_document_slug: "doc-a", signed_document_slug_b: "doc-b",
                lines: { "line-a": { ordered_qty: "6.0000", unit_price: "9" } }, charges: { "chg-1": { amount: "60.00" } }, terms: [{ percent: 100 }, { percent: 0 }],
            },
        );

        expect(pairs(changes)).toEqual([
            ["po_number", null, "PO-001", "PO-001-A"],
            ["split_to", null, null, JSON.stringify(REF)],
            ["revision_no", null, null, 2],
            ["signed_document_slug", null, null, "doc-a"],
            ["signed_document_slug_b", null, null, "doc-b"],
            ["terms", null, JSON.stringify([{ percent: 100 }]), JSON.stringify([{ percent: 100 }, { percent: 0 }])],
            ["ordered_qty", "line-a", "10.0000", "6.0000"],
            ["charge_amount", "chg-1", "100.00", "60.00"],
        ]);
    });

    test("SPLIT_CREATED reads split_from, terms, signed_document_slug, every line, and every charge with its split_mode", () => {
        const changes = parseHistoryChanges(
            "SPLIT_CREATED",
            { version: 0 },
            { split_from: REF, signed_document_slug: "doc-b", lines: { "line-a": { ordered_qty: "4.0000" } }, charges: { "chg-1": { amount: "40.00", split_mode: "PROPORTIONAL" } }, terms_b_mode: "SAME", terms: [{ percent: 100 }] },
        );

        expect(pairs(changes)).toEqual([
            ["split_from", null, null, JSON.stringify(REF)],
            ["signed_document_slug", null, null, "doc-b"],
            ["terms_b_mode", null, null, "SAME"],
            ["terms", null, null, JSON.stringify([{ percent: 100 }])],
            ["ordered_qty", "line-a", null, "4.0000"],
            ["charge_amount", "chg-1", null, "40.00"],
            ["split_mode", "chg-1", null, "PROPORTIONAL"],
        ]);
    });

    test("WORK_ORDERS_RETURNED reads work_orders, line quantities, and removed lines", () => {
        const changes = parseHistoryChanges(
            "WORK_ORDERS_RETURNED",
            { lines: { "line-a": { ordered_qty: "10.0000" } } },
            { work_orders: [{ work_order_id: 7, quantity: "4.0000" }], removed_lines: ["line-b"], lines: { "line-a": { ordered_qty: "6.0000" } } },
        );

        expect(pairs(changes)).toEqual([
            ["work_orders", null, null, JSON.stringify([{ work_order_id: 7, quantity: "4.0000" }])],
            ["removed_lines", null, null, JSON.stringify(["line-b"])],
            ["ordered_qty", "line-a", "10.0000", "6.0000"],
        ]);
    });

    test("DRAFT_ADJUSTED reads line quantity and priority, removed lines, and source", () => {
        const changes = parseHistoryChanges(
            "DRAFT_ADJUSTED",
            { lines: { "line-a": { ordered_qty: "10.0000", work_order_priority: "NON_PRIORITY" } } },
            { source: "RECOMMENDATION_REVISION", removed_lines: [], lines: { "line-a": { ordered_qty: "8.0000", work_order_priority: "PRIORITY" } } },
        );

        expect(pairs(changes)).toEqual([
            ["removed_lines", null, null, JSON.stringify([])],
            ["source", null, null, "RECOMMENDATION_REVISION"],
            ["ordered_qty", "line-a", "10.0000", "8.0000"],
            ["work_order_priority", "line-a", "NON_PRIORITY", "PRIORITY"],
        ]);
    });

    test("AMENDED, REMAINDER_CANCELLED, and APPROVED read the new after keys; an old row without them gives []", () => {
        expect(pairs(parseHistoryChanges("AMENDED", { version: 1 }, { version: 2, revision_no: 1, revision_slug: "rev-1", signed_document_slug: null }))).toEqual([
            ["revision_no", null, null, 1],
            ["revision_slug", null, null, "rev-1"],
            ["signed_document_slug", null, null, null],
        ]);
        expect(pairs(parseHistoryChanges("REMAINDER_CANCELLED", { version: 1 }, { version: 2, revision_no: 3, revision_slug: "rev-3" }))).toEqual([
            ["revision_no", null, null, 3],
            ["revision_slug", null, null, "rev-3"],
        ]);
        expect(pairs(parseHistoryChanges("APPROVED", { version: 1 }, { version: 2, signed_document_slug: "doc-a" }))).toEqual([["signed_document_slug", null, null, "doc-a"]]);
        expect(parseHistoryChanges("AMENDED", { version: 1 }, { version: 2 })).toEqual([]);
        expect(parseHistoryChanges("APPROVED", { version: 1 }, { version: 2 })).toEqual([]);
    });

    test("a broken row gives changes: [] for every new type", () => {
        for (const type of ["REVISION_REQUESTED", "REVISION_RETURNED", "REVISION_WITHDRAWN", "SPLIT_APPLIED", "SPLIT_CREATED", "WORK_ORDERS_RETURNED", "DRAFT_ADJUSTED", "AMENDED", "APPROVED", "REMAINDER_CANCELLED"] as const) {
            expect(parseHistoryChanges(type, "text", null)).toEqual([]);
            expect(parseHistoryChanges(type, { version: 1 }, ["array"])).toEqual([]);
            expect(parseHistoryChanges(type, { version: 1 }, { lines: "broken", charges: 5 })).toEqual([]);
        }
    });
});
