import { useState, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Download, Printer } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import type { ItemIssuanceType } from "../issuance.service";
import { IssuanceEmptyState, type IssuanceEmptyKind } from "./issuance-empty-state";
import { IssuanceLockPanel, type IssuanceLockTarget } from "./issuance-lock-panel";
import { ISSUANCE_IMPORT_PATH, ISSUANCE_PERMS, ISSUANCE_TITLE, type IssuancePeriod } from "./issuance-labels";
import { issuancePrintKeys, type IssuanceReportScope } from "./issuance-report";
import { IssuanceTabs } from "./issuance-tabs";
import type { IssuanceRowTarget } from "./issuance-columns";

export interface IssuanceReportActions {
  /** The CSV always has the import format (BR6): it sends no column list. */
  exportCsv: (scope: IssuanceReportScope) => Promise<void>;
  /** The print holds the visible columns only, in table order (BR6). */
  printPdf: (scope: IssuanceReportScope, columns: string[]) => Promise<void>;
  isPending: boolean;
}

interface IssuanceListScreenProps<Row extends IssuanceRowTarget> {
  type: ItemIssuanceType;
  tab: "period" | "rekap";
  filterRow: ReactNode;
  rows: Row[];
  total?: number;
  page: number;
  take: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (take: number) => void;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  onRefresh: () => void;
  hasFilters: boolean;
  onReset: () => void;
  /** The empty text when the server found no row and no filter is active. */
  emptyKind: Exclude<IssuanceEmptyKind, { kind: "filtered" | "error" }>;
  /** The filters of the list. A change of them clears the row selection. */
  reportQuery: object;
  report: IssuanceReportActions;
  /** Builds the columns. An action is absent when the user lacks its key. */
  buildColumns: (actions: { onCatat?: (row: Row) => void; onLock?: (row: Row) => void }) => ColumnDef<Row>[];
  /** Opens the Catat side panel for a row. */
  onCatat: (row: Row) => void;
  /** Opens the Catat side panel with no item (header and empty state). */
  onOpenCatat: () => void;
  /** The Catat side panel, rendered while its URL keys are set. Shown to a `:write` user only. */
  catatPanel: ReactNode;
  /** The period a lock opens with: the latest closed period on "Per Periode", the month on "Rekap Bulanan". */
  lockPeriod: IssuancePeriod;
}

/** One list report for both tabs: header, tabs, filters, toolbar, table, empty states, lock panel (ui.md). */
export function IssuanceListScreen<Row extends IssuanceRowTarget>(props: IssuanceListScreenProps<Row>) {
  const { type, tab, rows, report, isLoading, isError, isFetching, onRefresh } = props;
  const perms = ISSUANCE_PERMS[type];
  const { has } = usePermissions();
  const user = useAtomValue(currentUserAtom);
  const canWrite = has(perms.write);
  const canLock = has(perms.lock);
  const selection = useTableReportSelection({
    actor: user?.id ?? null,
    dataset: `item.issuance.${type}.${tab}`,
    query: props.reportQuery,
  });
  const [lockTarget, setLockTarget] = useState<IssuanceLockTarget | null>(null);
  // The print follows the visible table columns (BR6). It waits for the first report of the table.
  const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
  const printKeys = visibleColumnIds === undefined ? undefined : issuancePrintKeys(tab, type, visibleColumnIds);
  const printDisabled = report.isPending || printKeys === undefined;
  const allScope: IssuanceReportScope = { scope: "ALL" };
  const selectedScope = (): IssuanceReportScope => ({ scope: "SELECTED", selected_ids: selection.selectedIds });
  const printAll = () => { if (printKeys) void report.printPdf(allScope, printKeys); };
  const printSelected = () => { if (printKeys) void report.printPdf(selectedScope(), printKeys); };

  const columns = props.buildColumns({
    onCatat: canWrite ? props.onCatat : undefined,
    onLock: canLock
      ? (row) => setLockTarget({ item: { item_id: row.item_id, sku: row.sku, name: row.name }, period: props.lockPeriod })
      : undefined,
  });

  const toolbar = (columnSettings?: ReactNode) => (
    <ListReportToolbar
      entityLabel="Item"
      title="Item"
      total={props.total}
      selectedCount={selection.selectedCount}
      columnSettings={columnSettings}
      reloadLabel="Muat Ulang Daftar"
      onClearSelection={selection.clearSelection}
      reports={(
        <>
          <Can perm={perms.export}>
            <Button variant="outline" size="sm" disabled={report.isPending} onClick={() => void report.exportCsv(allScope)}>
              <Download aria-hidden="true" /> CSV
            </Button>
          </Can>
          <Button variant="outline" size="sm" disabled={printDisabled} onClick={printAll}>
            <Printer aria-hidden="true" /> Print PDF
          </Button>
        </>
      )}
      selectionMenu={(
        <>
          <Can perm={perms.export}>
            <DropdownMenuItem disabled={report.isPending} onSelect={() => void report.exportCsv(selectedScope())}>CSV Terpilih</DropdownMenuItem>
          </Can>
          <DropdownMenuItem disabled={printDisabled} onSelect={printSelected}>Print PDF Terpilih</DropdownMenuItem>
        </>
      )}
      manageData={(has(perms.import) || (canLock && canWrite)) && (
        <>
          {has(perms.import) && (
            <Button variant="ghost" size="sm" className="justify-start" asChild>
              <Link to={ISSUANCE_IMPORT_PATH[type]}>Import</Link>
            </Button>
          )}
          {/* The item lookup of the panel needs :write, so a lock-only user opens the panel from a row (N8). */}
          {canLock && canWrite && (
            <Button variant="ghost" size="sm" className="justify-start"
              onClick={() => setLockTarget({ item: null, period: props.lockPeriod })}>
              Kunci atau Buka Kunci
            </Button>
          )}
        </>
      )}
      isFetching={isFetching}
      onRefresh={onRefresh}
    />
  );

  const failed = isError && rows.length === 0;
  const emptyKind: IssuanceEmptyKind = failed ? { kind: "error" } : props.hasFilters ? { kind: "filtered" } : props.emptyKind;

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{ISSUANCE_TITLE[type]}</h1>
        <Can perm={perms.write}>
          <Button onClick={props.onOpenCatat}>Catat</Button>
        </Can>
      </header>

      <Card className="min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
        <CardHeader className="gap-0 p-0">
          <IssuanceTabs type={type} active={tab} />
          {props.filterRow}
        </CardHeader>
        <CardContent className="min-w-0 space-y-3 px-3 pb-3 sm:px-4 sm:pb-4 [&_table]:border-separate [&_table]:border-spacing-0 [&_thead]:border-b-0">
          {(isLoading || rows.length === 0) && toolbar()}
          {isLoading ? (
            <TableSkeleton />
          ) : rows.length > 0 ? (
            <DataTable
              renderToolbar={toolbar}
              tableId={`item-issuance-${type}-${tab}-table`}
              columns={columns}
              data={rows}
              page={props.page}
              pageSize={props.take}
              total={props.total ?? 0}
              onPageChange={props.onPageChange}
              onPageSizeChange={props.onPageSizeChange}
              enableMultiSelect
              rowSelection={selection.rowSelection}
              onRowSelectionChange={selection.onRowSelectionChange}
              onVisibleColumnIdsChange={setVisibleColumnIds}
              getRowId={(row: Row) => row.item_id}
              enableReorder={false}
            />
          ) : (
            <IssuanceEmptyState empty={emptyKind} onReset={props.onReset} onRefresh={onRefresh}
              isFetching={isFetching} canWrite={canWrite} onCatat={props.onOpenCatat} />
          )}
        </CardContent>
      </Card>

      <IssuanceLockPanel type={type} target={lockTarget} onClose={() => setLockTarget(null)} />
      {canWrite && props.catatPanel}
    </div>
  );
}
