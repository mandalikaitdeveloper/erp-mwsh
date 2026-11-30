import {
  ITEM_ISSUANCE_FG_REKAP_REPORT_COLUMN_KEYS, ITEM_ISSUANCE_FG_REPORT_COLUMN_KEYS,
  ITEM_ISSUANCE_RM_REKAP_REPORT_COLUMN_KEYS, ITEM_ISSUANCE_RM_REPORT_COLUMN_KEYS,
  type RequestItemIssuanceRekapReportFgDTO, type RequestItemIssuanceReportFgDTO,
} from "@erp/shared/item/issuance/issuance.report.schema";
import type { QueryItemIssuanceDTO, QueryItemIssuanceRekapDTO } from "@erp/shared/item/issuance/issuance.schema";
import type { ItemIssuanceType } from "../issuance.service";
import type { IssuancePeriod } from "./issuance-labels";

export type IssuanceReportScope = { scope: "ALL" } | { scope: "SELECTED"; selected_ids: string[] };
type Tab = "period" | "rekap";

const FIXED_KEYS = {
  period: { fg: ITEM_ISSUANCE_FG_REPORT_COLUMN_KEYS, rm: ITEM_ISSUANCE_RM_REPORT_COLUMN_KEYS },
  rekap: { fg: ITEM_ISSUANCE_FG_REKAP_REPORT_COLUMN_KEYS, rm: ITEM_ISSUANCE_RM_REKAP_REPORT_COLUMN_KEYS },
} as const;

/** The fixed column keys the picker offers for one tab and type. */
export function fixedReportColumns(tab: Tab, type: ItemIssuanceType): readonly string[] {
  return FIXED_KEYS[tab][type];
}

/** The print keys of the visible issuance columns, in table order (BR6). Only report keys pass. */
export function issuancePrintKeys(tab: Tab, type: ItemIssuanceType, visibleColumnIds: readonly string[]): string[] {
  const fixed = fixedReportColumns(tab, type);
  const dynamicPrefix = tab === "period" ? "period_" : "channel_";
  return visibleColumnIds.filter((id) => fixed.includes(id) || id.startsWith(dynamicPrefix));
}

/** The page adds the months or channels again to a chosen set, so a repeated key is sent once. */
const uniqueColumns = (columns: string[] | undefined) => (columns === undefined ? undefined : [...new Set(columns)]);

export function periodReportRequest(
  query: QueryItemIssuanceDTO, scope: IssuanceReportScope, columns: string[] | undefined,
): RequestItemIssuanceReportFgDTO {
  const body = {
    ...scope,
    query: {
      start_year: query.start_year, start_month: query.start_month, end_year: query.end_year, end_month: query.end_month,
      channel_code: query.channel_code, search: query.search, sortBy: query.sortBy, sortOrder: query.sortOrder,
    },
    columns: uniqueColumns(columns),
  };
  return body as RequestItemIssuanceReportFgDTO;
}

export function rekapReportRequest(
  query: QueryItemIssuanceRekapDTO, scope: IssuanceReportScope, columns: string[] | undefined,
): RequestItemIssuanceRekapReportFgDTO {
  const body = {
    ...scope,
    query: { year: query.year, month: query.month, search: query.search, sortBy: query.sortBy, sortOrder: query.sortOrder },
    columns: uniqueColumns(columns),
  };
  return body as RequestItemIssuanceRekapReportFgDTO;
}

export const periodColumnKey = ({ year, month }: IssuancePeriod) => `period_${year}_${month}`;
export const channelColumnKey = (code: string) => `channel_${code}`;
