import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

export function planningSelectionKey(query: QueryForecastRmDTO, fgActive: boolean): string {
  return JSON.stringify([
    query.start_month, query.start_year, query.group, query.visibility,
    query.search, query.status, query.page, query.take, query.horizon,
    query.sortBy, query.sortOrder, query.work_order_review, query.category_slugs, fgActive,
  ]);
}

export function selectPlanningRows(
  rows: ReadonlyArray<{ rm_slug: string; planning?: { work_order_id: number | null; hidden_at: Date | null } }>,
  selection: Readonly<Record<string, boolean>>,
): { slugs: string[]; hideSlugs: string[]; unhideSlugs: string[] } {
  const selected = rows.filter(row => selection[row.rm_slug]);
  return {
    slugs: selected.map(row => row.rm_slug),
    hideSlugs: selected.filter(row => row.planning && row.planning.hidden_at === null).map(row => row.rm_slug),
    unhideSlugs: selected.filter(row => row.planning && row.planning.hidden_at !== null).map(row => row.rm_slug),
  };
}
