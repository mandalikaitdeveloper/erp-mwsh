// po-eta-lead-time ui.md → Elements (BR2, BR5, BR6): the Indonesian label of each wire source, and the note of a segment without a source.
import { describe, expect, test } from "vitest";
import type { PurchaseOrderArrivalSegmentsDTO } from "@erp/shared/purchase/po/po.schema";
import { arrivalBasisText, arrivalSegmentRows, arrivalTotalText, leadTimeText } from "@/features/purchase/po/po-arrival-segment-text";

const segments = (over: Partial<PurchaseOrderArrivalSegmentsDTO> = {}): PurchaseOrderArrivalSegmentsDTO => ({
    approval: { days: 7, source: "ORDER_DEADLINE" },
    payment_wait: { days: 3, source: "TERM_DUE" },
    production: { days: 23, source: "HISTORY" },
    shipping: { days: 16, source: "HISTORY" },
    total_days: 49,
    estimated_arrival_date: new Date("2027-02-23T00:00:00.000Z"),
    ...over,
});

describe("arrivalSegmentRows", () => {
    test("the rows follow the chain order with their labels and day texts", () => {
        expect(arrivalSegmentRows(segments()).map((row) => [row.label, row.days, row.source, row.note])).toEqual([
            ["Approval", "7 hari", "Batas Ordered", null],
            ["Menunggu Pembayaran", "3 hari", "Jatuh Tempo", null],
            ["Produksi", "23 hari", "Histori", null],
            ["Pengiriman", "16 hari", "Histori", null],
        ]);
    });

    test.each([
        ["ACTUAL", "Aktual"],
        ["PURCHASE_INPUT", "Input Purchase"],
        ["HISTORY", "Histori"],
    ] as const)("a %s production and shipping source reads %s", (source, label) => {
        const rows = arrivalSegmentRows(segments({ production: { days: 1, source }, shipping: { days: 2, source } }));
        expect([rows[2]!.source, rows[3]!.source]).toEqual([label, label]);
    });

    test.each([
        [{ days: 0, source: "ACTUAL" }, "Aktual"],
        [{ days: 0, source: "TERM_DUE" }, "Jatuh Tempo"],
        [{ days: 0, source: "NO_TERM" }, "Tanpa termin"],
    ] as const)("the payment wait source %o reads %s, and 0 days stays 0 hari", (payment_wait, label) => {
        const row = arrivalSegmentRows(segments({ payment_wait }))[1]!;
        expect([row.days, row.source]).toEqual(["0 hari", label]);
    });

    test("the approval source ACTUAL reads Aktual", () => {
        expect(arrivalSegmentRows(segments({ approval: { days: 3, source: "ACTUAL" } }))[0]!.source).toBe("Aktual");
    });

    test("a segment without a source reads — and the note of its segment", () => {
        const rows = arrivalSegmentRows(segments({ production: { days: null, source: null }, shipping: { days: null, source: null } }));
        expect(rows.slice(2).map((row) => [row.days, row.source, row.note])).toEqual([
            ["—", null, "Menunggu estimasi produksi dari Purchase"],
            ["—", null, "Menunggu estimasi pengiriman dari Purchase"],
        ]);
    });
});

describe("arrivalTotalText and leadTimeText", () => {
    test("the total reads its days, or — when empty", () => {
        expect(arrivalTotalText(49)).toBe("Total 49 hari");
        expect(arrivalTotalText(0)).toBe("Total 0 hari");
        expect(arrivalTotalText(null)).toBe("Total —");
    });

    test("AC20, AC21: the basis reads LT global or Rinci, with its days", () => {
        expect(arrivalBasisText("GLOBAL", 45)).toBe("LT global · 45 hari");
        expect(arrivalBasisText("DETAIL", 49)).toBe("Rinci · 49 hari");
        expect(arrivalBasisText("DETAIL", 0)).toBe("Rinci · 0 hari");
        expect(arrivalBasisText(null, null)).toBeNull();
    });

    test("the lead time reads LT <n> hari, and nothing when not set", () => {
        expect(leadTimeText(45)).toBe("LT 45 hari");
        expect(leadTimeText(0)).toBe("LT 0 hari");
        expect(leadTimeText(null)).toBeNull();
        expect(leadTimeText(undefined)).toBeNull();
    });
});
