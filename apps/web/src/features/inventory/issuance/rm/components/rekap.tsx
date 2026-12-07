import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { useActionIssuanceRekapReport, buildIssuanceRekapReportRequest } from "../use.issuance";
import { useMemo, useState } from "react";
import { Database, Download, FilterX, Printer, Search } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Link, useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import {
  useRMIssuanceRekapQuery,
  useRMIssuanceRekapTableState,
  useAllChannels,
} from "../use.issuance";
import { RMRekapColumns } from "./table/rekap-columns";
import { RMIssuanceDisabled } from "@/features/auth/components/rm-issuance-disabled";
import type { ResponseRMIssuanceRekapDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";

/** The rekap screen, or the info page while FG Forecast is active (BR4, AC12). The screen's queries run only when it renders. */
export function RMIssuanceRekap() {
  const enabled = useRmIssuanceEnabled();
  return enabled ? <RMIssuanceRekapScreen /> : <RMIssuanceDisabled title="Pengeluaran RM" />;
}

function RMIssuanceRekapScreen() {
  usePageTitle("Rekap Pengeluaran RM");
  const navigate = useNavigate();
  const table = useRMIssuanceRekapTableState();
  const { data, meta, isLoading, isFetching, isError, refetch } = useRMIssuanceRekapQuery(
    table.queryParams,
  );
  const user = useAtomValue(currentUserAtom);
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: "issuance.rm.rekap", query: table.queryParams });
    const report = useActionIssuanceRekapReport();
    const [columnIds, setColumnIds] = useState<string[] | undefined>();
    const snapshot = (scope: "ALL" | "SELECTED") => buildIssuanceRekapReportRequest(table.queryParams, scope, selection.selectedIds, columnIds);
  const { channels: channelCatalog } = useAllChannels();

  const channelCols = useMemo<Array<[string, string]>>(() => {
    return channelCatalog
      .map((channel) => [channel.code, channel.name] as [string, string])
      .sort(([a], [b]) => a.localeCompare(b));
  }, [channelCatalog]);

  const columns = useMemo(
    () =>
      RMRekapColumns({
        channelCols,
        sortBy: table.sortBy,
        sortOrder: table.sortOrder,
        onSort: table.onSort,
      }),
    [channelCols, table.sortBy, table.sortOrder, table.onSort],
  );

    const onExport = () => void report.exportCsvSnapshot(() => snapshot("ALL"));
    const onPrint = () => void report.printPdfSnapshot(() => snapshot("ALL"));

    const isTableLoading = isLoading || isFetching;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
            Rekap Pengeluaran RM
          </h1>
          <p className="text-sm text-muted-foreground font-medium">
            Pivot qty per channel untuk satu periode.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              navigate({
                to: "/inventory/issuance/rm",
                search: {
                  page: 1,
                  take: 10,
                  sortBy: "total_qty",
                  sortOrder: "desc",
                },
              })
            }
            className="font-bold text-muted-foreground hover:bg-muted rounded-md"
          >
            <Database /> List Pengeluaran RM
          </Button>
          <Can perm={PERMISSIONS.inventory.rmIssuanceImport}>
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="font-bold text-muted-foreground hover:bg-muted rounded-md"
            >
              <Link to="/inventory/issuance/rm/import">Import CSV</Link>
            </Button>
          </Can>
          <Can perm={PERMISSIONS.inventory.rmIssuanceExport}>
            <Button
              variant="outline"
              size="sm"
              className="font-bold"
              onClick={onExport}
              disabled={report.isPending}
            >
              <Download className="h-4 w-4 mr-1" />{" "}
              {report.isPending ? "Mengekspor..." : "Export"}
            </Button>
          </Can>
          <Button
            variant="outline"
            size="sm"
            className="font-bold"
            onClick={onPrint}
            disabled={report.isPending}
          >
            <Printer className="h-4 w-4 mr-1" /> Print
          </Button>
        </div>
      </div>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="space-y-3 p-4 md:p-6">
          <div className="flex min-w-0 flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <InputGroup className="w-full min-w-0 md:w-64 bg-card">
                <InputGroupAddon>
                  <Search className="h-4 w-4 text-muted-foreground" />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Cari nama atau barcode..."
                  value={table.search}
                  className="h-9 text-xs font-medium"
                  onChange={(e) => table.setSearch(e.target.value)}
                />
              </InputGroup>
              <div className="w-56">
                <MonthPicker
                  value={{
                    month: table.queryParams.month,
                    year: table.queryParams.year,
                  }}
                  onChange={({ month, year }) => table.setPeriod(year, month)}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn("h-9", !table.hasActiveFilters && "invisible")}
                    onClick={table.resetFilters}
                    aria-label="Reset filter"
                  >
                    <FilterX className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top">Reset filter</TooltipContent>
              </Tooltip>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-6 border-t border-border">
          {isError ? (
            <TableLoadError object="rekap pengeluaran RM" onRetry={() => void refetch()} />
          ) : isTableLoading ? (
            <div className="p-6">
              <TableSkeleton />
            </div>
          ) : (
            <DataTable
              tableId="rm-issuance-rekap-table"
              columns={columns}
              data={data}
              page={table.queryParams.page || 1}
              pageSize={table.queryParams.take || 25}
              total={meta?.total ?? 0}
              onPageChange={table.setPage}
              onPageSizeChange={table.setPageSize}
                            onVisibleColumnIdsChange={setColumnIds}
                            enableMultiSelect
                            rowSelection={selection.rowSelection}
                            onRowSelectionChange={selection.onRowSelectionChange}
                            selectedCount={selection.selectedCount}
                            renderSelectedActions={() => <div className="flex items-center gap-2">
                                <Can perm={PERMISSIONS.inventory.rmIssuanceExport}><Button size="sm" variant="outline" disabled={report.isPending} onClick={() => void report.exportCsvSnapshot(() => snapshot("SELECTED"))}>CSV Terpilih</Button></Can>
                                <Button size="sm" variant="outline" disabled={report.isPending} onClick={() => void report.printPdfSnapshot(() => snapshot("SELECTED"))}>Cetak / PDF Terpilih</Button>
                                <Button size="sm" variant="ghost" disabled={report.isPending} onClick={selection.clearSelection}>Batal pilih</Button>
                            </div>}
              getRowId={(row: ResponseRMIssuanceRekapDTO) => row.rm_slug}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
