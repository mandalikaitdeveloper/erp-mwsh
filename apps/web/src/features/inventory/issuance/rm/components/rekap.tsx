import { useMemo } from "react";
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
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { downloadBlob } from "@/lib/utils";
import {
  useRMIssuanceRekapQuery,
  useRMIssuanceRekapTableState,
  useActionRMIssuance,
  useAllChannels,
} from "../use.issuance";
import { RMRekapColumns } from "./table/rekap-columns";
import { printRMIssuanceRekap } from "./rm-issuance-print";
import type { ResponseRMIssuanceRekapDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";

export function RMIssuanceRekap() {
  usePageTitle("Rekap Pengeluaran RM");
  const navigate = useNavigate();
  const table = useRMIssuanceRekapTableState();
  const { data, meta, isLoading, isFetching } = useRMIssuanceRekapQuery(
    table.queryParams,
  );
  const { exportRekapCsv } = useActionRMIssuance();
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

  const onExport = () => {
    exportRekapCsv.mutate(table.queryParams, {
      onSuccess: (blob) =>
        downloadBlob(
          blob,
          `rekap-pengeluaran-rm-${table.queryParams.year}-${table.queryParams.month}.csv`,
        ),
    });
  };

  const onPrint = () => {
    const codes = channelCatalog.map((c) => c.code);
    printRMIssuanceRekap(data ?? [], codes);
  };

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
        <div className="flex items-center gap-2">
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
              disabled={exportRekapCsv.isPending}
            >
              <Download className="h-4 w-4 mr-1" />{" "}
              {exportRekapCsv.isPending ? "Mengekspor..." : "Export"}
            </Button>
          </Can>
          <Button
            variant="outline"
            size="sm"
            className="font-bold"
            onClick={onPrint}
            disabled={isTableLoading}
          >
            <Printer className="h-4 w-4 mr-1" /> Print
          </Button>
        </div>
      </div>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="space-y-3 p-4 md:p-6">
          <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <InputGroup className="w-full md:w-64 bg-card">
                <InputGroupAddon>
                  <Search className="h-4 w-4 text-muted-foreground" />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Cari nama produk..."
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
          {isTableLoading ? (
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
              getRowId={(row: ResponseRMIssuanceRekapDTO) => row.rm_slug}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
