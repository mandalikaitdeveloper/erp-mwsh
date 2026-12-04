import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { usePageTitle } from "@/components/providers/page-title";
import { RMIssuanceDisabled } from "@/features/auth/components/rm-issuance-disabled";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { useActionItemIssuanceReport, useItemIssuanceList } from "../use.issuance";
import type { ItemIssuanceType } from "../issuance.service";
import { IssuancePeriodColumns, periodsOf } from "./issuance-columns";
import { IssuanceListFilterRow } from "./issuance-filter-row";
import { ISSUANCE_TITLE } from "./issuance-labels";
import { useIssuanceListState } from "./issuance-list-state";
import { IssuanceListScreen } from "./issuance-list-screen";
import { periodReportRequest } from "./issuance-report";
import { CatatPanel } from "../catat/catat-panel";

/**
 * Tab "Per Periode" (BR10, BR20): the quantity per month over a period range, paged. While FG Forecast is active, the RM page is
 * the info page and no query runs (BR4, AC12); the FG page does not depend on the mode.
 */
export function IssuanceListPage({ type }: { type: ItemIssuanceType }) {
  const rmEnabled = useRmIssuanceEnabled();
  return type === "rm" && !rmEnabled ? <RMIssuanceDisabled title={ISSUANCE_TITLE.rm} /> : <IssuanceListContent type={type} />;
}

function IssuanceListContent({ type }: { type: ItemIssuanceType }) {
  usePageTitle(ISSUANCE_TITLE[type]);
  const state = useIssuanceListState(type);
  const list = useItemIssuanceList(type, state.query);
  const report = useActionItemIssuanceReport(type);
  const rows = list.data?.items ?? [];
  const periods = periodsOf(rows);
  const latestClosed = latestClosedPeriod();
  const { query } = state;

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
        exportCsv: (scope) => report.exportCsv(periodReportRequest(query, scope, undefined)),
        printPdf: (scope, columns) => report.printPdf(periodReportRequest(query, scope, columns)),
      }}
      buildColumns={(actions) => IssuancePeriodColumns({
        type, periods, sortBy: query.sortBy, sortOrder: query.sortOrder, onSort: state.onSort, ...actions,
      })}
      onCatat={(row) => state.openCatat({ itemId: row.item_id, period: latestClosed })}
      onOpenCatat={() => state.openCatat()}
      catatPanel={state.catat && <CatatPanel type={type} target={state.catat} onClose={state.closeCatat} />}
      lockPeriod={latestClosed}
    />
  );
}
