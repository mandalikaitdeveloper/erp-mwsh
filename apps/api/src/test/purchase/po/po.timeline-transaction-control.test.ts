import { describe, expect, test } from "bun:test";
import type { PurchaseOrderChangeType } from "@prisma/client";
import { PurchaseOrderTimelineEntrySchema } from "@erp/shared/purchase/po/po.schema";
import { hasSkippedPurchaseOrderTimeline, mapPurchaseOrderTimeline, type TimelinePayload } from "../../../modules/application/purchase/internal/purchase-order.mapper.shared.js";

// bun run --cwd apps/api test ./src/test/purchase/po/po.timeline-transaction-control.test.ts
// PU3 T8 (BR19, BR27; api.md → History rows; H06): the timeline maps the five types that an Ordered PO can hold and leaves out
// the two draft types, as PU1 does for DRAFT_*.
const AT = new Date("2027-01-05T08:00:00.000Z");
const row = (type: PurchaseOrderChangeType, reason: string | null, before: unknown, after: unknown): TimelinePayload[number] =>
    ({ type, reason, before: before as TimelinePayload[number]["before"], after: after as TimelinePayload[number]["after"], created_by: "buyer@test.local", created_at: AT });

const REF = { po_id: "po-b-id", slug: "po-b", po_number: "PO-001-B" };

describe("mapPurchaseOrderTimeline: PU3 types", () => {
    test("maps the five Ordered-PO types, each entry valid against the shared timeline schema", () => {
        const timeline = mapPurchaseOrderTimeline([
            row("REVISION_REQUESTED", "Harga naik", { version: 3 }, { version: 3, revision_slug: "rev-1", type: "AMEND", fields: ["unit_price"] }),
            row("REVISION_RETURNED", "Kurang jelas", { version: 3 }, { version: 3, revision_slug: "rev-1", type: "AMEND" }),
            row("REVISION_WITHDRAWN", "Batal", { version: 3 }, { version: 3, revision_slug: "rev-2", type: "SPLIT" }),
            row("SPLIT_APPLIED", "Pisah", { version: 3 }, { version: 4, split_to: REF, revision_no: 1, signed_document_slug: "doc-a" }),
            row("SPLIT_CREATED", "Pisah", { version: 0 }, { version: 1, split_from: { ...REF, po_number: "PO-001-A" }, signed_document_slug: null }),
        ]) ?? [];

        expect(timeline.map((entry) => entry.type)).toEqual(["REVISION_REQUESTED", "REVISION_RETURNED", "REVISION_WITHDRAWN", "SPLIT_APPLIED", "SPLIT_CREATED"]);
        for (const entry of timeline) expect(PurchaseOrderTimelineEntrySchema.safeParse(entry).success).toBe(true);
        expect(timeline[0]).toMatchObject({ reason: "Harga naik", actor: "buyer@test.local", after: { revision_slug: "rev-1", fields: ["unit_price"] } });
        expect(timeline[3]).toMatchObject({ after: { split_to: REF, revision_no: 1, signed_document_slug: "doc-a" } });
    });

    test("leaves out WORK_ORDERS_RETURNED and DRAFT_ADJUSTED and does not count them as skipped legacy rows", () => {
        const rows = [
            row("WORK_ORDERS_RETURNED", "WO salah", { version: 1 }, { version: 2, work_orders: [{ work_order_id: 1, quantity: "5.0000" }] }),
            row("DRAFT_ADJUSTED", "Revisi Recommendation FFO", { version: 2 }, { version: 3, source: "RECOMMENDATION_REVISION" }),
        ];

        expect(mapPurchaseOrderTimeline(rows)).toEqual([]);
        expect(hasSkippedPurchaseOrderTimeline(rows)).toBe(false);
    });

    test("the five mapped types are not counted as skipped legacy rows", () => {
        const rows = [row("REVISION_REQUESTED", "x", { version: 1 }, { revision_slug: "r", type: "AMEND", fields: [] })];

        expect(hasSkippedPurchaseOrderTimeline(rows)).toBe(false);
    });
});
