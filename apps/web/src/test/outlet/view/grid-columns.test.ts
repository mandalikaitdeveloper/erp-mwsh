import { expect, it } from "vitest";
import { createViewColumns, formatQuantity } from "@/features/outlet/view/components/grid-columns";
import type { ResponseOutletViewDTO } from "@erp/shared/outlet/view/view.schema";

it("retains zero, tiny positives and ordinary fractional quantities", () => {
    expect(formatQuantity(0)).toBe("0");
    expect(formatQuantity(1e-25)).toBe("0,0000000000000000000000001");
    expect(formatQuantity(0.125)).toBe("0,125");
    expect(formatQuantity(1.0000000000000002)).toBe("1,0000000000000002");
    expect(formatQuantity(Number.MAX_VALUE)).not.toContain("∞");
});
it("groups dates by outlet without changing sparse leaf keys", () => {
    const query = { month: 4, year: 2026, page: 1, take: 25 };
    const columns = [
        { key: JSON.stringify(["O-A", "2026-04-01"]), outlet_code: "O-A", outlet_name: "Outlet A", date: "2026-04-01" },
        { key: JSON.stringify(["O-A", "2026-04-02"]), outlet_code: "O-A", outlet_name: "Outlet A", date: "2026-04-02" },
        { key: JSON.stringify(["O-B", "2026-04-01"]), outlet_code: "O-B", outlet_name: null, date: "2026-04-01" },
    ];
    const data: ResponseOutletViewDTO = { kind: "SALES", ...query, query, has_data: true, revision: "a".repeat(64), columns, rows: [], total: 0, page_column_totals: {}, filtered_total_quantity: 0, outlet_options: [], product_options: [] };
    const result = createViewColumns(data);
    expect(result).toHaveLength(3);
    const a = result[1]!;
    const b = result[2]!;
    expect("columns" in a && a.columns?.map((column) => column.id)).toEqual(columns.slice(0, 2).map((column) => column.key));
    expect("columns" in b && b.columns?.map((column) => column.id)).toEqual([columns[2]!.key]);
    expect(createViewColumns()).toHaveLength(1);
    const labels = [a, b].flatMap((group) => ("columns" in group ? group.columns ?? [] : []).map((column) => column.meta?.label));
    expect(labels).toEqual(["O-A · 2026-04-01", "O-A · 2026-04-02", "O-B · 2026-04-01"]);
});
