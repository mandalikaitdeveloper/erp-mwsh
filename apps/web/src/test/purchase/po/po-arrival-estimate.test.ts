// po-eta-lead-time BR7, BR11: one arrival estimate per item line. The detailed date when the chain is complete, else the global estimate.
import { describe, expect, test } from "vitest";
import type { PurchaseOrderArrivalSegmentsDTO } from "@erp/shared/purchase/po/po.schema";
import { arrivalEstimate } from "@/features/purchase/po/po-arrival-estimate";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

const segments = (over: Partial<PurchaseOrderArrivalSegmentsDTO> = {}): PurchaseOrderArrivalSegmentsDTO => ({
    approval: { days: 7, source: "ORDER_DEADLINE" },
    payment_wait: { days: 3, source: "TERM_DUE" },
    production: { days: 23, source: "HISTORY" },
    shipping: { days: 16, source: "HISTORY" },
    total_days: 49,
    estimated_arrival_date: day("2027-02-23"),
    ...over,
});
const incomplete = segments({
    production: { days: null, source: null }, shipping: { days: null, source: null },
    total_days: null, estimated_arrival_date: null,
});
const line = (arrival: PurchaseOrderArrivalSegmentsDTO | null | undefined, leadTime: number | null = 45, global: Date | null = day("2027-02-19")) =>
    ({ estimated_arrival_date: global, lead_time_days: leadTime, arrival_segments: arrival });

describe("arrivalEstimate", () => {
    test("AC1, AC20: a chain that is not complete gives the global date, LT global, and no comparison", () => {
        expect(arrivalEstimate(line(incomplete))).toEqual({ date: day("2027-02-19"), basis: "GLOBAL", days: 45, comparison: null });
    });

    test("AC21: a complete chain gives the detailed date, its total, and the global estimate as the comparison", () => {
        expect(arrivalEstimate(line(segments()))).toEqual({
            date: day("2027-02-23"), basis: "DETAIL", days: 49, comparison: { date: day("2027-02-19"), days: 45 },
        });
    });

    test("AC22: a partial chain (production known, shipping empty) keeps the global estimate", () => {
        const partial = segments({ shipping: { days: null, source: null }, total_days: null, estimated_arrival_date: null });
        expect(arrivalEstimate(line(partial))).toEqual({ date: day("2027-02-19"), basis: "GLOBAL", days: 45, comparison: null });
    });

    test("AC23: an arrived item gives the ATA with its total, also when production is empty", () => {
        const arrived = segments({
            production: { days: null, source: null }, shipping: { days: null, source: null },
            total_days: 46, estimated_arrival_date: day("2027-02-20"),
        });
        expect(arrivalEstimate(line(arrived))).toMatchObject({ date: day("2027-02-20"), basis: "DETAIL", days: 46 });
    });

    test("AC24: without a master lead time and without a complete chain there is no date, basis, or days", () => {
        expect(arrivalEstimate(line(incomplete, null, null))).toEqual({ date: null, basis: null, days: null, comparison: null });
    });

    test("a complete chain without a master lead time has no comparison", () => {
        expect(arrivalEstimate(line(segments(), null, null))).toEqual({ date: day("2027-02-23"), basis: "DETAIL", days: 49, comparison: null });
    });

    test("a total of 0 days stays 0", () => {
        expect(arrivalEstimate(line(segments({ total_days: 0 }))).days).toBe(0);
    });

    test.each([null, undefined])("a line with arrival_segments %s reads the global fields", (arrival) => {
        expect(arrivalEstimate(line(arrival))).toEqual({ date: day("2027-02-19"), basis: "GLOBAL", days: 45, comparison: null });
    });

    test("a global date without a lead time has no basis", () => {
        expect(arrivalEstimate(line(null, null))).toEqual({ date: day("2027-02-19"), basis: null, days: null, comparison: null });
    });
});
