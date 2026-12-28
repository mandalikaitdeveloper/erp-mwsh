import { describe, expect, test } from "vitest";
import { planningSelectionKey, reviewRows, selectPlanningRows } from "@/features/forecast/rm/planning-state";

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
test("review labels survive paging, but a sort drops page hints and stale WO targets", () => {
  const row = { item_id: "a", sku: "SKU1", name: "Botol", work_order_priority: "PRIORITY" as const, work_order_version: 9 };
  const one = reviewRows([], ["a"], [row], 1, true);
  const two = reviewRows(one, ["a","b"], [{ ...row, item_id:"b" }], 2, true);
  expect(two.map(item => item.page)).toEqual([1,2]);
  expect(two[0]).not.toHaveProperty("work_order_version");
  expect(reviewRows(two, ["a"], [], 2, false)).toEqual([{ ...one[0], page: undefined }]);
  expect(reviewRows(two, ["a"], [], 1, true)[0]?.page).toBeUndefined();
  expect(reviewRows(two, [], [], 1, true)).toEqual([]);
});
