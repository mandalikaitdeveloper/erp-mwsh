import { useState, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { ISSUANCE_REPORT_COLUMN_LABEL, fixedReportColumns, type IssuanceReportScope } from "./issuance-report";
import { IssuanceTabs } from "./issuance-tabs";
import type { IssuanceRowTarget } from "./issuance-columns";

export interface IssuanceReportActions {
  /** `columns` is undefined until the user picks columns: the server then applies its default. */
  exportCsv: (scope: IssuanceReportScope, columns: string[] | undefined) => Promise<void>;
  printPdf: (scope: IssuanceReportScope, columns: string[] | undefined) => Promise<void>;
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
  /** The keys of the month or channel columns on screen. A picked column set includes them. */
  dynamicColumnKeys: string[];
  /** Builds the columns. An action is absent when the user lacks its key. */
  buildColumns: (actions: { onCatat?: (row: Row) => void; onLock?: (row: Row) => void }) => ColumnDef<Row>[];
  /** Opens the Catat page for a row. */
  onCatat: (row: Row) => void;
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
  const [chosenColumns, setChosenColumns] = useState<ReadonlySet<string> | null>(null);

  const fixedKeys = fixedReportColumns(tab, type);
  const shownKeys = chosenColumns ?? new Set(fixedKeys);
  const toggleColumn = (key: string) => setChosenColumns(() => {
    const next = new Set(shownKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const columnsOf = (): string[] | undefined => (chosenColumns === null
    ? undefined
    : [...fixedKeys.filter((key) => chosenColumns.has(key)), ...props.dynamicColumnKeys]);
  const noColumns = chosenColumns !== null && fixedKeys.every((key) => !chosenColumns.has(key));
  const busy = report.isPending || noColumns;
  const allScope: IssuanceReportScope = { scope: "ALL" };
  const selectedScope = (): IssuanceReportScope => ({ scope: "SELECTED", selected_ids: selection.selectedIds });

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
      selectedReports={(
        <>
          <Can perm={perms.export}>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void report.exportCsv(selectedScope(), columnsOf())}>CSV</Button>
          </Can>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void report.printPdf(selectedScope(), columnsOf())}>Cetak</Button>
        </>
      )}
      allReports={(
        <>
          <Can perm={perms.export}>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void report.exportCsv(allScope, columnsOf())}>CSV</Button>
          </Can>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void report.printPdf(allScope, columnsOf())}>Cetak</Button>
        </>
      )}
      exportOptions={(
        <div role="group" aria-label="Pilih Kolom" className="grid gap-2 border-t border-border pt-3">
          <p className="text-xs font-semibold text-muted-foreground">Pilih Kolom</p>
          {fixedKeys.map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm text-foreground">
              <Checkbox checked={shownKeys.has(key)} onCheckedChange={() => toggleColumn(key)} />
              {ISSUANCE_REPORT_COLUMN_LABEL[key] ?? key}
            </label>
          ))}
        </div>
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
          <Button asChild>
            {type === "fg" ? <Link to="/item/issuance/fg/catat">Catat</Link> : <Link to="/item/issuance/rm/catat">Catat</Link>}
          </Button>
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
              getRowId={(row: Row) => row.item_id}
              enableReorder={false}
            />
          ) : (
            <IssuanceEmptyState type={type} empty={emptyKind} onReset={props.onReset} onRefresh={onRefresh}
              isFetching={isFetching} canWrite={canWrite} />
          )}
        </CardContent>
      </Card>

      <IssuanceLockPanel type={type} target={lockTarget} onClose={() => setLockTarget(null)} />
    </div>
  );
}
