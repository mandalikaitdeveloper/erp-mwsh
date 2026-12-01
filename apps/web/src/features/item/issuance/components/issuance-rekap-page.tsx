import { useMemo } from "react";
import { usePageTitle } from "@/components/providers/page-title";
import { RMIssuanceDisabled } from "@/features/auth/components/rm-issuance-disabled";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { useActionItemIssuanceRekapReport, useItemIssuanceAllChannels, useItemIssuanceRekap } from "../use.issuance";
import type { ItemIssuanceType } from "../issuance.service";
import { IssuanceRekapColumns } from "./issuance-columns";
import { IssuanceRekapFilterRow } from "./issuance-filter-row";
import { ISSUANCE_TITLE, periodLabel } from "./issuance-labels";
import { useIssuanceRekapState } from "./issuance-list-state";
import { IssuanceListScreen } from "./issuance-list-screen";
import { rekapReportRequest } from "./issuance-report";
import { CatatPanel } from "../catat/catat-panel";

/**
 * Tab "Rekap Bulanan" (BR10, BR20): the quantity per channel of one month, paged. While FG Forecast is active, the RM page is
 * the info page and no query runs (BR4, AC12); the FG page does not depend on the mode.
 */
export function IssuanceRekapPage({ type }: { type: ItemIssuanceType }) {
  const rmEnabled = useRmIssuanceEnabled();
  return type === "rm" && !rmEnabled
    ? <RMIssuanceDisabled title={`Rekap ${ISSUANCE_TITLE.rm}`} />
    : <IssuanceRekapContent type={type} />;
}

function IssuanceRekapContent({ type }: { type: ItemIssuanceType }) {
  usePageTitle(`Rekap ${ISSUANCE_TITLE[type]}`);
  const state = useIssuanceRekapState(type);
  const { query } = state;
  const list = useItemIssuanceRekap(type, query);
  const report = useActionItemIssuanceRekapReport(type);
  const rows = list.data?.items ?? [];
  // One column per channel of the lookup, in code order, so the column set does not change from page to page (ui.md).
  const { channels: channelLookup } = useItemIssuanceAllChannels();
  const channels = useMemo(
    () => channelLookup.map(({ code, name }) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code)),
    [channelLookup],
  );
  const period = { year: query.year, month: query.month };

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
        exportCsv: (scope) => report.exportCsv(rekapReportRequest(query, scope, undefined)),
        printPdf: (scope, columns) => report.printPdf(rekapReportRequest(query, scope, columns)),
      }}
      buildColumns={(actions) => IssuanceRekapColumns({
        type, channels, sortBy: query.sortBy, sortOrder: query.sortOrder, onSort: state.onSort, ...actions,
      })}
      onCatat={(row) => state.openCatat({ itemId: row.item_id, period })}
      onOpenCatat={() => state.openCatat()}
      catatPanel={state.catat && <CatatPanel type={type} target={state.catat} onClose={state.closeCatat} />}
      lockPeriod={period}
    />
  );
}
