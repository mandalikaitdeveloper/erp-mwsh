import { describe, expect, test } from "vitest";
import { buildPurchaseOrderAmendPayload } from "@/features/purchase/po/po-amend-payload";

const base = {
    expectedVersion: 3,
    reason: "Perubahan jadwal",
    initialExpectedDeliveryDate: undefined,
    currentExpectedDeliveryDate: undefined,
    initialPaymentTerms: [],
    currentPaymentTerms: [],
};

describe("buildPurchaseOrderAmendPayload", () => {
    test("omits an untouched ETA instead of defaulting it to null", () => {
        expect(buildPurchaseOrderAmendPayload(base)).toEqual({
            expected_version: 3,
            reason: "Perubahan jadwal",
        });
    });

    test("sends null when an existing ETA is cleared", () => {
        expect(buildPurchaseOrderAmendPayload({
            ...base,
            initialExpectedDeliveryDate: new Date("2026-10-12T00:00:00.000Z"),
            currentExpectedDeliveryDate: "",
        })).toMatchObject({ expected_delivery_date: null });
    });

    test("sends a changed ETA as a valid canonical date", () => {
        expect(buildPurchaseOrderAmendPayload({
            ...base,
            currentExpectedDeliveryDate: new Date("2026-11-03T00:00:00.000Z"),
        })).toMatchObject({ expected_delivery_date: expect.any(Date) });
    });

    test("omits unchanged payment terms", () => {
        const terms = [{ slug: "term-a", percent_of_total: 100, due_date: "2026-12-01" }];
        expect(buildPurchaseOrderAmendPayload({
            ...base,
            initialPaymentTerms: terms,
            currentPaymentTerms: terms,
        })).not.toHaveProperty("payment_terms");
    });

    test("preserves payment term slugs when a term changes", () => {
        const payload = buildPurchaseOrderAmendPayload({
            ...base,
            initialPaymentTerms: [{ slug: "term-a", percent_of_total: 100, due_date: "2026-12-01" }],
            currentPaymentTerms: [{ slug: "term-a", percent_of_total: 100, due_date: "2026-12-15" }],
        });
        expect(payload.payment_terms).toEqual([{ slug: "term-a", percent_of_total: 100, due_date: expect.any(Date) }]);
    });

    test("does not mutate caller terms when validation fails", () => {
        const terms = [{ slug: "term-a", percent_of_total: 90, due_date: "2026-12-01" }];
        expect(() => buildPurchaseOrderAmendPayload({
            ...base,
            initialPaymentTerms: [],
            currentPaymentTerms: terms,
        })).toThrow();
        expect(terms).toEqual([{ slug: "term-a", percent_of_total: 90, due_date: "2026-12-01" }]);
    });
});
