import { describe, expect, it } from "vitest";
import { getForecastOthersColumns } from "@/features/forecast/others/components/columns";

const columns = () =>
    getForecastOthersColumns({
        periods: [{ month: 3, year: 2026 }],
        safetyWindowMonths: 4,
        salesHistoryMonths: 3,
        onEditBase: () => {},
        onResetRow: () => {},
    });

describe("getForecastOthersColumns", () => {
    it("does not render engine-only columns", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).not.toContain("mape");
        expect(ids).not.toContain("work_order");
        expect(ids).not.toContain("safety_stock");
    });

    it("renders the Others-specific columns", () => {
        const ids = columns().map((column) => column.id);
        expect(ids).toContain("safety_percentage");
        expect(ids).toContain("effective_safety_stock");
        expect(ids).toContain("sales-history");
        expect(ids).toContain("forecast-values");
    });
});
