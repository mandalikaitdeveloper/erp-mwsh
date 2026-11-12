import { describe, expect, test } from "vitest";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { formatQty } from "@/features/forecast/components/period-label";
import { pairedFgStockBreakdown, stockLineLabel, stockLineText } from "@/features/forecast/rm/paired-fg-stock.labels";

type StockRow = Pick<ResponseForecastRmDTO, "current_stock" | "paired_fg_stock" | "planning">;

// KEM-GIF (paired-fg-stock README AC1): RM stock 0, FG contribution 890, current_stock is the sum.
const paired: StockRow = { current_stock: 890, paired_fg_stock: { fg_code: "KEM-GIF", rm_stock: 0, fg_stock: 890 } };
const plain: StockRow = { current_stock: 50 };

function anchorRow(role: "ANCHOR" | "MEMBER"): StockRow {
    return {
        ...paired,
        planning: {
            source: "FG_BOM", group: "TESTER", supplier_priority_valid: true, work_order_id: null, hidden_at: null, effective_horizon: 1, monthly: [],
            safety_stock: 0, total_need: 0, total_need_two_months: 0, recommendation_quantity: 0,
            anchor: { role, group_id: 1, group_name: "Grup Kertas", sheets: 100, packs: 1, paired_fg_stock: 12, coverage_months: 0, anchor_overridden: false, minimum_order_packs: null, minimum_order_stock_quantity: null },
        },
    };
}

describe("paired FG stock text (paired-fg-stock ui.md)", () => {
    test("a row with paired_fg_stock shows the sum, then (RM x + FG y)", () => {
        expect(pairedFgStockBreakdown(paired)).toBe("RM 0 + FG 890");
        expect(stockLineLabel(paired)).toBe("Stok");
        expect(stockLineText(paired)).toBe("Stok: 890 (RM 0 + FG 890)");
    });

    test("the parts keep the screen number format", () => {
        const row: StockRow = { current_stock: 3.75, paired_fg_stock: { fg_code: "FG-A", rm_stock: 1.5, fg_stock: 2.25 } };
        expect(pairedFgStockBreakdown(row)).toBe("RM 1,5 + FG 2,25");
        expect(pairedFgStockBreakdown(row, formatQty)).toBe("RM 2 + FG 2");
        expect(stockLineText(row)).toBe("Stok: 3,75 (RM 1,5 + FG 2,25)");
    });

    test("a row without paired_fg_stock stays as today", () => {
        expect(pairedFgStockBreakdown(plain)).toBeNull();
        expect(stockLineLabel(plain)).toBe("Stok fisik");
        expect(stockLineText(plain)).toBe("Stok fisik: 50");
    });

    test.each([["ANCHOR", "Stok fisik"], ["MEMBER", "Stok FG"]] as const)("an %s row keeps its own label and shows no breakdown", (role, label) => {
        const row = anchorRow(role);
        expect(pairedFgStockBreakdown(row)).toBeNull();
        expect(stockLineLabel(row)).toBe(label);
        expect(stockLineText(row)).toBe(`${label}: 890`);
    });
});
