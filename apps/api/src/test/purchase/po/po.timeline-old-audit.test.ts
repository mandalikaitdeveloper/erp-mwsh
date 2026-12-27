import { describe, expect, test } from "bun:test";
import { hasSkippedPurchaseOrderTimeline, mapPurchaseOrderTimeline } from "../../../modules/application/purchase/internal/purchase-order.mapper.shared.js";

const draftRow = (type: "DRAFT_CREATED" | "DRAFT_GENERATED" | "DRAFT_UPDATED") => ({
    type, reason: null,
    before: { note: "old" }, after: { note: "new" },
    created_by: "actor@test.local", created_at: new Date("2026-12-28T08:00:00.000Z"),
});

describe("PO timeline leaves out the draft history types (BR13, H06)", () => {
    for (const type of ["DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED"] as const) {
        test(`${type} is not in the timeline and does not set timeline_legacy_skipped`, () => {
            const rows = [draftRow(type)];
            expect(mapPurchaseOrderTimeline(rows)).toEqual([]);
            expect(hasSkippedPurchaseOrderTimeline(rows)).toBe(false);
        });
    }

    test("a draft row beside a readable row keeps only the readable row", () => {
        const rows = [
            draftRow("DRAFT_UPDATED"),
            { type: "SUBMITTED" as const, reason: null, before: { status: "DRAFT", version: 1 }, after: { status: "PENDING_APPROVAL", version: 2 }, created_by: "a@test.local", created_at: new Date() },
        ];
        expect((mapPurchaseOrderTimeline(rows) ?? []).map((entry) => entry.type)).toEqual(["SUBMITTED"]);
        expect(hasSkippedPurchaseOrderTimeline(rows)).toBe(false);
    });

    test("an ORDERED row still sets timeline_legacy_skipped", () => {
        expect(hasSkippedPurchaseOrderTimeline([{ ...draftRow("DRAFT_UPDATED"), type: "ORDERED" }])).toBe(true);
    });
});
