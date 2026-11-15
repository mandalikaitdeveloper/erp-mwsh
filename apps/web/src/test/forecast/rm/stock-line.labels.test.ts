import { describe, expect, test } from "vitest";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { stockLineLabel, stockLineText } from "@/features/forecast/rm/stock-line.labels";

type StockRow = Pick<ResponseForecastRmDTO, "current_stock" | "planning">;

// IM13: a dual-role item counts its one balance once. current_stock is that balance; there is no RM + FG split.
const plain: StockRow = { current_stock: 50 };

function anchorRow(role: "ANCHOR" | "MEMBER"): StockRow {
    return {
        current_stock: 890,
        planning: {
            source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null, effective_horizon: 1, monthly: [],
            safety_stock: 0, total_need: 0, total_need_two_months: 0, recommendation_quantity: 0,
            anchor: { role, group_id: 1, group_name: "Grup Kertas", sheets: 100, packs: 1, coverage_months: 0, anchor_overridden: false, minimum_order_packs: null, minimum_order_stock_quantity: null },
        },
    };
}

describe("stock sub-line text (IM13: one balance, no RM + FG split)", () => {
    test("a plain row shows the physical stock", () => {
        expect(stockLineLabel(plain)).toBe("Stok fisik");
        expect(stockLineText(plain)).toBe("Stok fisik: 50");
    });

    test("the number keeps the screen format", () => {
        expect(stockLineText({ current_stock: 3.75 })).toBe("Stok fisik: 3,75");
    });

    test.each([["ANCHOR", "Stok fisik"], ["MEMBER", "Stok FG"]] as const)("an %s row keeps its own label and shows no breakdown", (role, label) => {
        const row = anchorRow(role);
        expect(stockLineLabel(row)).toBe(label);
        expect(stockLineText(row)).toBe(`${label}: 890`);
    });
});
