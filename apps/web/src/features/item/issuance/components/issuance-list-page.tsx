import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { usePageTitle } from "@/components/providers/page-title";
import { useActionItemIssuanceReport, useItemIssuanceList } from "../use.issuance";
import type { ItemIssuanceType } from "../issuance.service";
import { IssuancePeriodColumns, periodsOf } from "./issuance-columns";
import { IssuanceListFilterRow } from "./issuance-filter-row";
import { ISSUANCE_TITLE } from "./issuance-labels";
import { useIssuanceListState } from "./issuance-list-state";
import { IssuanceListScreen } from "./issuance-list-screen";
import { useOpenIssuanceCatat } from "./issuance-navigation";
import { periodColumnKey, periodReportRequest } from "./issuance-report";

/** Tab "Per Periode" (BR10, BR20): the quantity per month over a period range, paged. */
export function IssuanceListPage({ type }: { type: ItemIssuanceType }) {
  usePageTitle(ISSUANCE_TITLE[type]);
  const state = useIssuanceListState(type);
  const list = useItemIssuanceList(type, state.query);
  const report = useActionItemIssuanceReport(type);
  const openCatat = useOpenIssuanceCatat(type);
  const rows = list.data?.items ?? [];
  const periods = periodsOf(rows);
  const latestClosed = latestClosedPeriod();
  const { query } = state;
  // A chosen column set adds the months on screen; an unchosen set leaves the server default (BR11).
  const withDynamic = (columns: string[] | undefined) => (columns ? [...columns, ...periods.map(periodColumnKey)] : undefined);

  return (
    <IssuanceListScreen
      type={type}
      tab="period"
      filterRow={<IssuanceListFilterRow state={state} />}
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
      emptyKind={{ kind: "empty-range" }}
      reportQuery={{ ...query }}
      report={{
        isPending: report.isPending,
        exportCsv: (scope, columns) => report.exportCsv(periodReportRequest(query, scope, withDynamic(columns))),
        printPdf: (scope, columns) => report.printPdf(periodReportRequest(query, scope, withDynamic(columns))),
      }}
      dynamicColumnKeys={periods.map(periodColumnKey)}
      buildColumns={(actions) => IssuancePeriodColumns({
        type, periods, sortBy: query.sortBy, sortOrder: query.sortOrder, onSort: state.onSort, ...actions,
      })}
      onCatat={(row) => openCatat(row.item_id, latestClosed)}
      lockPeriod={latestClosed}
    />
  );
}
