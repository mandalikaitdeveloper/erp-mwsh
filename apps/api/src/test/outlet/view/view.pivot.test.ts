import { expect, test } from "bun:test";
import { buildGrid } from "../../../modules/application/outlet/view/view.utils.js";
import { ResponseOutletViewSchema } from "@erp/shared/outlet/view/view.schema";
const query = { month: 4, year: 2026, page: 1, take: 1 };
test("pivot orders FG deterministically and derives page totals from sparse values", () => {
    const data = buildGrid("SALES", query, [
        { outlet_code: "O|1", product_code: "Z", date: "2026-04-02", quantity: 8 },
        { outlet_code: "O|1", product_code: "A", date: "2026-04-01", quantity: 0.125 },
    ], "a".repeat(64), new Map(), new Map());
    expect(data.rows[0]?.product_code).toBe("A");
    expect(data.filtered_total_quantity).toBe(8.125);
    expect(data.page_column_totals[JSON.stringify(["O|1", "2026-04-02"])]).toBe(0);
    expect(ResponseOutletViewSchema.safeParse(data).success).toBe(true);
});
test("aggregate overflow fails closed instead of sending Infinity", () => {
    expect(() => buildGrid("SALES", query, [
        { outlet_code: "O", product_code: "A", date: "2026-04-01", quantity: Number.MAX_VALUE },
        { outlet_code: "O", product_code: "B", date: "2026-04-01", quantity: Number.MAX_VALUE },
    ], "a".repeat(64), new Map(), new Map())).toThrow("Total quantity");
});
