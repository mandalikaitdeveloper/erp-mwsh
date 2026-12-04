import type { z } from "zod";
import { ParamItemSchema } from "@erp/shared/item/item.schema";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import {
  QueryItemIssuanceEntrySchema,
  QueryItemIssuanceRekapSchema,
  QueryItemIssuanceSchema,
  type QueryItemIssuanceEntryDTO,
} from "@erp/shared/item/issuance/issuance.schema";
import { parseSearchFieldByField } from "@/lib/search-params";

// The `validateSearch` functions of the item issuance routes. The router passes URL values as parsed JSON, so a
// number-like text (`123`) arrives as a number. Each field falls back to its default when its value is invalid
// (BR20, AC28). Unknown keys are dropped.

// The router merges the raw search of a parent route without validateSearch into the child result.
// Every key is set to undefined here, so an invalid value never survives as the raw value (A16).
function unsetKeys(schema: z.ZodObject) {
  return Object.fromEntries(Object.keys(schema.shape).map((key) => [key, undefined]));
}

const TEXT_KEYS = ["search", "channel_code"] as const;

/**
 * The Catat side panel keys (ui.md → Catat side panel). The rekap already uses `year` and `month` for its period,
 * so the panel keys have their own names on the list and the rekap (ARC decision, 2026-11-30).
 */
export interface CatatPanelSearch {
  panel?: "catat";
  catat_item_id?: string;
  catat_year?: number;
  catat_month?: number;
}

/** Keeps a valid panel. Any other `panel` value opens no panel. Year and month are valid together or both dropped (BR12). */
export function validateCatatPanelSearch(raw: Record<string, unknown>): CatatPanelSearch {
  if (raw.panel !== "catat") return { panel: undefined, catat_item_id: undefined, catat_year: undefined, catat_month: undefined };
  const itemId = ParamItemSchema.shape.id.safeParse(raw.catat_item_id);
  const year = QueryItemIssuanceEntrySchema.shape.year.safeParse(raw.catat_year);
  const month = QueryItemIssuanceEntrySchema.shape.month.safeParse(raw.catat_month);
  const hasPeriod = year.success && month.success;
  return {
    panel: "catat",
    catat_item_id: itemId.success ? itemId.data : undefined,
    catat_year: hasPeriod ? year.data : undefined,
    catat_month: hasPeriod ? month.data : undefined,
  };
}

/** Tab "Per Periode". An invalid or missing period stays undefined: the server applies the 7-month default (BR10). */
export function validateIssuanceListSearch(raw: Record<string, unknown>) {
  return {
    ...unsetKeys(QueryItemIssuanceSchema),
    ...parseSearchFieldByField(QueryItemIssuanceSchema, raw, { textKeys: TEXT_KEYS }),
    ...validateCatatPanelSearch(raw),
  } as z.output<typeof QueryItemIssuanceSchema> & CatatPanelSearch;
}

/** Tab "Rekap Bulanan". An invalid or missing month is the latest closed period (BR10). */
export function validateIssuanceRekapSearch(raw: Record<string, unknown>) {
  const { year, month } = latestClosedPeriod();
  return {
    ...unsetKeys(QueryItemIssuanceRekapSchema),
    ...parseSearchFieldByField(QueryItemIssuanceRekapSchema, raw, { textKeys: TEXT_KEYS, defaults: { year, month } }),
    ...validateCatatPanelSearch(raw),
  } as z.output<typeof QueryItemIssuanceRekapSchema> & CatatPanelSearch;
}

/** The list search without the panel keys. The API schemas are strict, so only the filters go to the server. */
export function listSearchOf<Search extends CatatPanelSearch>(search: Search): Omit<Search, keyof CatatPanelSearch> {
  const { panel, catat_item_id, catat_year, catat_month, ...filters } = search;
  return filters;
}

/** The entry of the Catat panel, or null while the panel is closed. */
export function catatTargetOf(search: CatatPanelSearch): Partial<QueryItemIssuanceEntryDTO> | null {
  if (search.panel !== "catat") return null;
  return { item_id: search.catat_item_id, year: search.catat_year, month: search.catat_month };
}

export interface CatatOpenTarget {
  itemId?: string;
  period?: { year: number; month: number };
}

// Search updaters for navigate. Each keeps every other key and changes only the panel keys.
export function openCatatSearch(target: CatatOpenTarget = {}) {
  return <T extends object>(prev: T): T & CatatPanelSearch => ({
    ...prev,
    panel: "catat",
    catat_item_id: target.itemId,
    catat_year: target.period?.year,
    catat_month: target.period?.month,
  });
}

export function closeCatatSearch<T extends object>(prev: T): T & CatatPanelSearch {
  return { ...prev, panel: undefined, catat_item_id: undefined, catat_year: undefined, catat_month: undefined };
}
