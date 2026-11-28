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

/** Labels of the fixed report columns. The CSV export and the print share one picker. */
export const ISSUANCE_REPORT_COLUMN_LABEL: Record<string, string> = {
  sku: "SKU", name: "Nama", unit: "Satuan", size: "Ukuran", total_qty: "Total", locked: "Kunci", updated_at: "Diperbarui",
};

const FIXED_KEYS = {
  period: { fg: ITEM_ISSUANCE_FG_REPORT_COLUMN_KEYS, rm: ITEM_ISSUANCE_RM_REPORT_COLUMN_KEYS },
  rekap: { fg: ITEM_ISSUANCE_FG_REKAP_REPORT_COLUMN_KEYS, rm: ITEM_ISSUANCE_RM_REKAP_REPORT_COLUMN_KEYS },
} as const;

/** The fixed column keys the picker offers for one tab and type. */
export function fixedReportColumns(tab: Tab, type: ItemIssuanceType): readonly string[] {
  return FIXED_KEYS[tab][type];
}

export function periodReportRequest(
  query: QueryItemIssuanceDTO, scope: IssuanceReportScope, columns: string[] | undefined,
): RequestItemIssuanceReportFgDTO {
  const body = {
    ...scope,
    query: {
      start_year: query.start_year, start_month: query.start_month, end_year: query.end_year, end_month: query.end_month,
      channel_code: query.channel_code, search: query.search, sortBy: query.sortBy, sortOrder: query.sortOrder,
    },
    columns,
  };
  return body as RequestItemIssuanceReportFgDTO;
}

export function rekapReportRequest(
  query: QueryItemIssuanceRekapDTO, scope: IssuanceReportScope, columns: string[] | undefined,
): RequestItemIssuanceRekapReportFgDTO {
  const body = {
    ...scope,
    query: { year: query.year, month: query.month, search: query.search, sortBy: query.sortBy, sortOrder: query.sortOrder },
    columns,
  };
  return body as RequestItemIssuanceRekapReportFgDTO;
}

export const periodColumnKey = ({ year, month }: IssuancePeriod) => `period_${year}_${month}`;
export const channelColumnKey = (code: string) => `channel_${code}`;
