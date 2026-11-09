import { describe, expect, it } from "vitest";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { findWorkOrderPoGap, workOrderPoGapLabel } from "@/features/forecast/rm/components/work-order-po-gap";

const gaps: NonNullable<ResponseForecastRmDTO["work_order_po_gaps"]> = [
    { month: 1, year: 2026, work_order_quantity: 100, po_quantity: 40 },
    { month: 3, year: 2026, work_order_quantity: 10, po_quantity: 12.5 },
];

describe("work order PO gap", () => {
    it("finds the gap of the exact month and year", () => {
        expect(findWorkOrderPoGap({ work_order_po_gaps: gaps }, { month: 1, year: 2026 })).toEqual(gaps[0]);
        expect(findWorkOrderPoGap({ work_order_po_gaps: gaps }, { month: 3, year: 2026 })).toEqual(gaps[1]);
    });

    it("returns undefined for a month without an entry, another year, or no field", () => {
        expect(findWorkOrderPoGap({ work_order_po_gaps: gaps }, { month: 2, year: 2026 })).toBeUndefined();
        expect(findWorkOrderPoGap({ work_order_po_gaps: gaps }, { month: 1, year: 2027 })).toBeUndefined();
        expect(findWorkOrderPoGap({}, { month: 1, year: 2026 })).toBeUndefined();
        expect(findWorkOrderPoGap({ work_order_po_gaps: [] }, { month: 1, year: 2026 })).toBeUndefined();
    });

    it("builds the label as PO, WO, and PO minus WO", () => {
        expect(workOrderPoGapLabel(gaps[0]!)).toBe("PO 40 · WO 100 · selisih -60");
        expect(workOrderPoGapLabel(gaps[1]!)).toBe("PO 12,5 · WO 10 · selisih 2,5");
    });
});
