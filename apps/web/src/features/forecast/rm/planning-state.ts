import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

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
