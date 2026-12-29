import { describe, expect, test } from "vitest";
import { workOrderUnboughtLines, workOrderUnboughtMark } from "@/features/forecast/rm/components/work-order-unbought";

describe("work order unbought mark (PU2 BR25, BR26)", () => {
    test("AC39: one entry reads month · WO · PO · Selisih", () => {
        const lines = workOrderUnboughtLines({ work_order_unbought: [{ month: 12, year: 2026, work_order_quantity: 10000, po_quantity: 0 }] });
        expect(lines).toEqual(["Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000"]);
    });

    test("AC42: the difference is the WO quantity minus the ordered PO quantity", () => {
        const lines = workOrderUnboughtLines({ work_order_unbought: [{ month: 12, year: 2026, work_order_quantity: 3000, po_quantity: 500 }] });
        expect(lines).toEqual(["Desember 2026 · WO 3.000 · PO 500 · Selisih 2.500"]);
    });

    test("several entries list oldest first, whatever the input order", () => {
        const lines = workOrderUnboughtLines({
            work_order_unbought: [
                { month: 1, year: 2027, work_order_quantity: 20, po_quantity: 5 },
                { month: 11, year: 2026, work_order_quantity: 10, po_quantity: 0 },
            ],
        });
        expect(lines).toEqual(["November 2026 · WO 10 · PO 0 · Selisih 10", "Januari 2027 · WO 20 · PO 5 · Selisih 15"]);
    });

    test("the difference is rounded to 2 decimals", () => {
        const lines = workOrderUnboughtLines({ work_order_unbought: [{ month: 12, year: 2026, work_order_quantity: 0.3, po_quantity: 0.1 }] });
        expect(lines[0]).toContain("Selisih 0,2");
    });

    test("a missing or empty field gives no lines and no mark", () => {
        expect(workOrderUnboughtLines({})).toEqual([]);
        expect(workOrderUnboughtLines({ work_order_unbought: [] })).toEqual([]);
        expect(workOrderUnboughtMark({})).toBeNull();
        expect(workOrderUnboughtMark({ work_order_unbought: [] })).toBeNull();
    });

    test("the mark holds the label and the tooltip text for the aria-label", () => {
        const mark = workOrderUnboughtMark({ work_order_unbought: [{ month: 12, year: 2026, work_order_quantity: 10000, po_quantity: 0 }] });
        expect(mark).toEqual({
            label: "WO belum dibelikan",
            lines: ["Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000"],
            text: "Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000",
        });
    });
});
