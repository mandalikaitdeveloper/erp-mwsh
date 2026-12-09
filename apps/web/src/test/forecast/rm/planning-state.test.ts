import { describe, expect, test } from "vitest";
import { planningSelectionKey, selectPlanningRows } from "@/features/forecast/rm/planning-state";

describe("planning selection scope", () => {
  test("changes with every data scope including source mode", () => {
    const base = { start_month: 12, start_year: 2026, page: 1 };
    const key = planningSelectionKey(base, true);
    for (const change of [{ group: "FFO" as const }, { visibility: "HIDDEN" as const }, { search: "oil" }, { page: 2 }, { horizon: 2 }, { sortOrder: "desc" as const }, { work_order_review: "CORRECTION" as const }, { category_slugs: "botol" }]) {
      expect(planningSelectionKey({ ...base, ...change }, true)).not.toBe(key);
    }
    expect(planningSelectionKey(base, false)).not.toBe(key);
  });
  test("only selects visible dataset IDs and separates visibility regardless of Work Order", () => {
    const rows = [
      { item_id: "a", planning: { work_order_id: 1, hidden_at: null } },
      { item_id: "b", planning: { work_order_id: 2, hidden_at: new Date() } },
      { item_id: "c", planning: { work_order_id: null, hidden_at: null } },
    ];
    const result = selectPlanningRows(rows, { a: true, b: true, c: true, stale: true });
    expect(result.itemIds).toEqual(["a", "b", "c"]);
    expect(result.hideItemIds).toEqual(["a", "c"]);
    expect(result.unhideItemIds).toEqual(["b"]);
    const hiddenWithoutWo = selectPlanningRows([{ item_id: "d", planning: { work_order_id: null, hidden_at: new Date() } }], { d: true });
    expect(hiddenWithoutWo.unhideItemIds).toEqual(["d"]);
  });
});
