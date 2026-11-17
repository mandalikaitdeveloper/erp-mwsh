import { describe, expect, it } from "vitest";
import { getForecastOthersColumns } from "@/features/forecast/others/components/columns";

const columns = () =>
    getForecastOthersColumns({
        periods: [{ month: 3, year: 2026 }],
        salesHistoryView: 3,
        onEditBase: () => {},
        onResetRow: () => {},
    });

describe("getForecastOthersColumns", () => {
    it("does not render engine-only columns", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).not.toContain("mape");
        expect(ids).not.toContain("work_order");
        expect(ids).not.toContain("add_ss_ratio");
    });

    it("renders the Others-specific columns", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).toContain("sales-history");
        expect(ids).toContain("forecast-values");
    });

    it("omits the safety columns (BR5)", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).not.toContain("safety_percentage");
        expect(ids).not.toContain("safety_stock");
    });

    it("uses FG identity and omits RM purchasing fields", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).toContain("fg_code");
        expect(ids).toContain("fg_name");
        expect(ids).not.toContain("rm_code");
        expect(ids).not.toContain("open_po_quantity");
        expect(ids).not.toContain("recommendation_quantity");
    });
});
