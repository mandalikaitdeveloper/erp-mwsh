import { describe, test, expect } from "vitest";
import { recommendationBulkCandidate } from "@/features/forecast/rm/recommendation-state";

type Input = Parameters<typeof recommendationBulkCandidate>[0];
const pending: Input = {
    rm_slug: "kain-katun",
    work_order_status: "DRAFT",
    work_order_id: 7,
    work_order_version: 2,
    recommendation_correction: null,
    planning: { purchase_category: "LOCAL" },
};

describe("recommendationBulkCandidate (AC24)", () => {
    test("a Pending row with a purchase category is eligible", () => {
        expect(recommendationBulkCandidate(pending)).toEqual({ key: "kain-katun", workOrderId: 7, version: 2, category: "LOCAL" });
    });

    test.each([
        ["no Work Order", { work_order_status: null, work_order_id: null, work_order_version: null }],
        ["an Approved Work Order", { work_order_status: "APPROVED" as const }],
        ["an open correction", { recommendation_correction: { quantity: 5, reason: null, version: 1, updated_by: null, updated_at: null } }],
        ["no purchase category", { planning: { purchase_category: null } }],
        ["no planning", { planning: undefined }],
        ["no Work Order version", { work_order_version: null }],
    ] as const)("%s is not eligible", (_label, patch) => {
        expect(recommendationBulkCandidate({ ...pending, ...patch })).toBeNull();
    });
});
