import type { QueryForecastRmDTO, ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

export function planningSelectionKey(query: QueryForecastRmDTO, fgActive: boolean): string {
  return JSON.stringify([
    query.start_month, query.start_year, query.group, query.visibility,
    query.search, query.status, query.page, query.take, query.horizon,
    query.sortBy, query.sortOrder, query.work_order_review, query.category_slugs, fgActive,
  ]);
}

/** Splits the selected rows into the item ids for the horizon, hide, and unhide actions (BR19). */
export function selectPlanningRows(
  rows: ReadonlyArray<{ item_id: string; planning?: { work_order_id: number | null; hidden_at: Date | null } }>,
  selection: Readonly<Record<string, boolean>>,
): { itemIds: string[]; hideItemIds: string[]; unhideItemIds: string[] } {
  const selected = rows.filter(row => selection[row.item_id]);
  return {
    itemIds: selected.map(row => row.item_id),
    hideItemIds: selected.filter(row => row.planning && row.planning.hidden_at === null).map(row => row.item_id),
    unhideItemIds: selected.filter(row => row.planning && row.planning.hidden_at !== null).map(row => row.item_id),
  };
}

type ReviewSource = Pick<ResponseForecastRmDTO, "item_id" | "sku" | "name" | "work_order_priority">;
export type SelectedMaterial = ReviewSource & { page?: number };

/** Remember display labels only. Only a currently loaded row can supply a write target. */
export function reviewRows(
  previous: readonly SelectedMaterial[],
  ids: readonly string[],
  rows: readonly ReviewSource[],
  page: number | undefined,
  sameOrder: boolean,
): SelectedMaterial[] {
  const known = new Map(previous.map(row => [row.item_id, row]));
  const current = new Map(rows.map(row => [row.item_id, row]));
  return ids.map(item_id => {
    const row = current.get(item_id);
    if (row) return { item_id, sku: row.sku, name: row.name, work_order_priority: row.work_order_priority, page };
    const last = known.get(item_id);
    const hint = sameOrder && last?.page !== page ? last?.page : undefined;
    return { item_id, sku: last?.sku ?? item_id, name: last?.name ?? "", work_order_priority: last?.work_order_priority, page: hint };
  });
}

export function isRecommendationGroup(group: QueryForecastRmDTO["group"]) {
  return group === "FFO" || group === "FP_IMPORT" || group === "FP_LOCAL" || group === "TESTER";
}
