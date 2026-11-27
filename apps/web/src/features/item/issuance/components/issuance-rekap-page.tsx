import { useMemo } from "react";
import { usePageTitle } from "@/components/providers/page-title";
import { useAllChannels } from "@/features/inventory/issuance/fg/use.issuance";
import { useActionItemIssuanceRekapReport, useItemIssuanceRekap } from "../use.issuance";
import type { ItemIssuanceType } from "../issuance.service";
import { IssuanceRekapColumns } from "./issuance-columns";
import { IssuanceRekapFilterRow } from "./issuance-filter-row";
import { ISSUANCE_TITLE, periodLabel } from "./issuance-labels";
import { useIssuanceRekapState } from "./issuance-list-state";
import { IssuanceListScreen } from "./issuance-list-screen";
import { useOpenIssuanceCatat } from "./issuance-navigation";
import { channelColumnKey, rekapReportRequest } from "./issuance-report";

/** Tab "Rekap Bulanan" (BR10, BR20): the quantity per channel of one month, paged. */
export function IssuanceRekapPage({ type }: { type: ItemIssuanceType }) {
  usePageTitle(`Rekap ${ISSUANCE_TITLE[type]}`);
  const state = useIssuanceRekapState(type);
  const { query } = state;
  const list = useItemIssuanceRekap(type, query);
  const report = useActionItemIssuanceRekapReport(type);
  const openCatat = useOpenIssuanceCatat(type);
  const rows = list.data?.items ?? [];
  // One column per channel of the lookup, in code order, so the column set does not change from page to page (ui.md).
  const { channels: channelLookup } = useAllChannels();
  const channels = useMemo(
    () => channelLookup.map(({ code, name }) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code)),
    [channelLookup],
  );
  const period = { year: query.year, month: query.month };
  const channelKeys = channels.map((channel) => channelColumnKey(channel.code));
  const withDynamic = (columns: string[] | undefined) => (columns ? [...columns, ...channelKeys] : undefined);

  return (
    <IssuanceListScreen
      type={type}
      tab="rekap"
      filterRow={<IssuanceRekapFilterRow state={state} />}
      rows={rows}
      total={list.data?.total}
      page={query.page}
      take={query.take}
      onPageChange={state.setPage}
      onPageSizeChange={state.setPageSize}
      isLoading={list.isLoading}
      isError={list.isError}
      isFetching={list.isFetching}
      onRefresh={() => void list.refetch()}
      hasFilters={state.hasFilters}
      onReset={state.resetFilters}
      emptyKind={{ kind: "empty-month", monthText: periodLabel(period) }}
      reportQuery={{ ...query }}
      report={{
        isPending: report.isPending,
        exportCsv: (scope, columns) => report.exportCsv(rekapReportRequest(query, scope, withDynamic(columns))),
        printPdf: (scope, columns) => report.printPdf(rekapReportRequest(query, scope, withDynamic(columns))),
      }}
      dynamicColumnKeys={channelKeys}
      buildColumns={(actions) => IssuanceRekapColumns({
        channels, sortBy: query.sortBy, sortOrder: query.sortOrder, onSort: state.onSort, ...actions,
      })}
      onCatat={(row) => openCatat(row.item_id, period)}
      lockPeriod={period}
    />
  );
}
