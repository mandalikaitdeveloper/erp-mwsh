import { useState, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import { Link } from "@tanstack/react-router";
import {
  ITEM_BULK_STATUS_MAX_IDS, type BulkOthersItemDTO, type BulkStatusItemDTO, type ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { formatNumber } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import {
  ITEM_ENTITY_LABEL, ITEM_LIST_TITLE, ITEM_VIEW_TABS, sentenceCase, type ItemListType, type ItemStatus,
} from "./item-labels";
import type { ItemListState, ItemReportQuery } from "./item-list-state";
import { ItemBulkStatusDialog } from "./item-bulk-status-dialog";
import { ItemEmptyState, type ItemEmptyKind } from "./item-empty-state";
import { ItemFilterRow } from "./item-filter-row";
import { ItemReportColumnPicker } from "./item-report-column-picker";
import { itemReportColumnKeys, type ItemReportColumnKey } from "./item-report-columns";
import { ItemColumns } from "./table/columns";
import type { ItemRowTarget } from "./table/row-actions";

export interface ItemListActions {
  trash: { mutateAsync: (id: string) => Promise<unknown>; isPending: boolean };
  restore: { mutateAsync: (id: string) => Promise<unknown>; isPending: boolean };
  permanentDelete: { mutateAsync: (id: string) => Promise<unknown>; isPending: boolean };
  cleanTrash: { mutateAsync: () => Promise<unknown>; isPending: boolean };
  bulkStatus: { mutateAsync: (body: BulkStatusItemDTO) => Promise<unknown>; isPending: boolean };
  bulkOthers: { mutateAsync: (body: BulkOthersItemDTO) => Promise<unknown>; isPending: boolean };
}

/** One shape serves the FG and the RM report request (N7). The columns come from the picker (BR25). */
export type ItemReportRequest =
  | { scope: "ALL"; columns: ItemReportColumnKey[]; query: ItemReportQuery }
  | { scope: "SELECTED"; selected_ids: string[]; columns: ItemReportColumnKey[]; query: ItemReportQuery };

export interface ItemListReport {
  exportCsv: (body: ItemReportRequest) => Promise<void>;
  printPdf: (body: ItemReportRequest) => Promise<void>;
  isPending: boolean;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  variant: "destructive" | "default";
  run: () => Promise<void>;
}

interface ItemListScreenProps {
  type: ItemListType;
  state: ItemListState;
  items: ResponseItemDTO[];
  total?: number;
  /** The whole Trash count of the type, without the list filters (DS-B06). */
  trashTotal?: number;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  onRefresh: () => void;
  actions: ItemListActions;
  report: ItemListReport;
  /** The create action of the header. The container sets its permission gate. Sampah hides it. */
  headerAction?: ReactNode;
  /** Opens the create flow from the no-item state, as a secondary Tambah (DS-B01). */
  onCreate?: () => void;
  /** Opens the edit flow of a row. Sampah has no edit action. */
  onEdit?: (row: ResponseItemDTO) => void;
}

const ITEM_PERMISSIONS = {
  fg: { read: PERMISSIONS.item.fgRead, write: PERMISSIONS.item.fgWrite, delete: PERMISSIONS.item.fgDelete },
  rm: { read: PERMISSIONS.item.rmRead, write: PERMISSIONS.item.rmWrite, delete: PERMISSIONS.item.rmDelete },
} as const;

function emptyKindOf(state: ItemListState): ItemEmptyKind {
  if (state.hasFilters) return "filtered";
  if (state.view === "trash") return "trash";
  if (state.view === "discontinue") return "discontinue";
  return "main";
}

export function ItemListScreen({
  type, state, items, total, trashTotal, isLoading, isError, isFetching, onRefresh, actions, report, headerAction,
  onCreate, onEdit,
}: ItemListScreenProps) {
  const user = useAtomValue(currentUserAtom);
  const { has } = usePermissions();
  const perms = ITEM_PERMISSIONS[type];
  const canWrite = has(perms.write);
  const canDelete = has(perms.delete);
  const isTrash = state.view === "trash";
  const entity = ITEM_ENTITY_LABEL[type];
  const entityNoun = entity.toLowerCase();
  const trashCount = trashTotal ?? 0;

  const selection = useTableReportSelection({
    actor: user?.id ?? null,
    dataset: `item.${type}`,
    query: state.reportQuery,
  });
  // The report columns: all of them by default, in the import order (BR11, BR25).
  const typeColumnKeys = itemReportColumnKeys(type);
  const [chosenColumns, setChosenColumns] = useState<ReadonlySet<ItemReportColumnKey>>(() => new Set(typeColumnKeys));
  const reportColumns = typeColumnKeys.filter((key) => chosenColumns.has(key));
  const noReportColumns = reportColumns.length === 0;
  const toggleColumn = (key: ItemReportColumnKey) => setChosenColumns((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  // The ids of the status dialog: the selection (many) or one row. Null means the dialog is closed.
  const [statusIds, setStatusIds] = useState<string[] | null>(null);
  const overLimit = selection.selectedCount > ITEM_BULK_STATUS_MAX_IDS;

  // F-1: a double click sends one change. The isPending prop updates too late to block a second click.
  const setOthers = useSingleFlight(async (isOthers: boolean) => {
    // The action hook shows the error toast; the rejection is not shown twice.
    await actions.bulkOthers.mutateAsync({ ids: selection.selectedIds, is_others: isOthers }).catch(() => undefined);
  });

  const askPermanentDelete = (row: ItemRowTarget) => setConfirm({
    title: `Hapus permanen ${entityNoun} ${row.sku}?`,
    description: `"${row.name}" dihapus dari Sampah. SKU-nya bisa dipakai lagi.`,
    confirmLabel: "Hapus Permanen",
    variant: "destructive",
    run: async () => { await actions.permanentDelete.mutateAsync(row.id); },
  });

  const askTrash = (row: ItemRowTarget) => setConfirm({
    title: `Hapus ${entityNoun} ${row.sku}?`,
    description: `"${row.name}" pindah ke Sampah. Pulihkan dari Sampah bila perlu.`,
    confirmLabel: "Hapus",
    variant: "destructive",
    run: async () => { await actions.trash.mutateAsync(row.id); },
  });

  // A reversible action runs at once without a confirmation (DS-M03). The hook shows the error toast.
  const restoreRow = (row: ItemRowTarget) => {
    void actions.restore.mutateAsync(row.id).catch(() => undefined);
  };

  const allBody = (): ItemReportRequest => ({ scope: "ALL", columns: reportColumns, query: state.reportQuery });
  const selectedBody = (): ItemReportRequest => ({
    scope: "SELECTED",
    selected_ids: selection.selectedIds,
    columns: reportColumns,
    query: state.reportQuery,
  });
  const exportAll = () => void report.exportCsv(allBody());
  const exportSelected = () => void report.exportCsv(selectedBody());
  const printAll = () => void report.printPdf(allBody());
  const printSelected = () => void report.printPdf(selectedBody());

  const columns = ItemColumns({
    type,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
    onSort: state.onSort,
    isTrash,
    canDelete,
    canWrite,
    onEdit: isTrash || !canWrite ? undefined : onEdit,
    onChangeStatus: (row: ItemRowTarget) => setStatusIds([row.id]),
    onTrash: askTrash,
    onRestore: restoreRow,
    onDeletePermanent: askPermanentDelete,
  });

  const trashDescription = `Hapus permanen ${formatNumber(trashCount)} item di Sampah? SKU-nya bisa dipakai lagi.`
    + (state.hasFilters ? " Termasuk item di luar filter." : "");

  const toolbar = (columnSettings?: ReactNode) => (
    <ListReportToolbar
      entityLabel={entity}
      title={isTrash ? `${entity} di Sampah` : entity}
      total={total}
      selectedCount={isTrash ? 0 : selection.selectedCount}
      columnSettings={columnSettings}
      showTableTools={!isTrash}
      reloadLabel="Muat Ulang Daftar"
      onClearSelection={selection.clearSelection}
      selectedActions={canWrite && !isTrash && (
        <>
          <Button size="sm" variant="outline" disabled={overLimit || actions.bulkStatus.isPending}
            onClick={() => setStatusIds(selection.selectedIds)}>Ubah Status</Button>
          <Button size="sm" variant="outline" disabled={overLimit || actions.bulkOthers.isPending}
            onClick={() => void setOthers(true)}>Tandai Others</Button>
          <Button size="sm" variant="outline" disabled={overLimit || actions.bulkOthers.isPending}
            onClick={() => void setOthers(false)}>Batal Others</Button>
        </>
      )}
      selectedReports={(
        <Can perm={perms.read}>
          <Button size="sm" variant="outline" disabled={report.isPending || noReportColumns} onClick={exportSelected}>CSV</Button>
          <Button size="sm" variant="outline" disabled={report.isPending || noReportColumns} onClick={printSelected}>Cetak</Button>
        </Can>
      )}
      allReports={(
        <Can perm={perms.read}>
          <Button size="sm" variant="outline" disabled={report.isPending || noReportColumns} onClick={exportAll}>CSV</Button>
          <Button size="sm" variant="outline" disabled={report.isPending || noReportColumns} onClick={printAll}>Cetak</Button>
        </Can>
      )}
      exportOptions={(
        <Can perm={perms.read}>
          <ItemReportColumnPicker keys={typeColumnKeys} selected={chosenColumns} onToggle={toggleColumn} />
        </Can>
      )}
      manageData={has(perms.read) && !isTrash && (
        <Button variant="ghost" size="sm" className="justify-start" asChild>
          <Link to={type === "fg" ? "/item/fg/import" : "/item/rm/import"}>Import</Link>
        </Button>
      )}
      trashAction={isTrash && canDelete && trashCount > 0 && (
        <ConfirmDialog
          trigger={<Button variant="outline" size="sm" className="text-destructive">Kosongkan Sampah</Button>}
          title="Kosongkan Sampah"
          description={trashDescription}
          confirmLabel="Kosongkan Sampah"
          variant="destructive"
          isPending={actions.cleanTrash.isPending}
          onConfirm={async () => { await actions.cleanTrash.mutateAsync(); }}
        />
      )}
      isFetching={isFetching}
      onRefresh={onRefresh}
    />
  );

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{ITEM_LIST_TITLE[type]}</h1>
        {!isTrash && headerAction}
      </header>

      <Card className="min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
        <CardHeader className="gap-0 p-0">
          <div role="group" aria-label={`Tampilan Daftar ${entity}`}
            className="flex flex-wrap items-center gap-1 border-b border-border px-3 pt-2 sm:px-4">
            {ITEM_VIEW_TABS.map(({ view, label }) => (
              <Button key={view} type="button" variant="ghost" aria-pressed={state.view === view}
                className="h-10 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
                onClick={() => state.setView(view)}>
                {label}
              </Button>
            ))}
          </div>
          <ItemFilterRow state={state} type={type} />
        </CardHeader>

        <CardContent className="min-w-0 space-y-3 px-3 pb-3 sm:px-4 sm:pb-4 [&_table]:border-separate [&_table]:border-spacing-0 [&_thead]:border-b-0">
          {(isLoading || items.length === 0) && toolbar()}
          {isError && (
            <Alert variant="destructive" className="rounded-md">
              <AlertTitle>
                {items.length > 0
                  ? `Daftar ${entityNoun} tidak dapat diperbarui`
                  : sentenceCase(`${entityNoun} tidak dapat dimuat`)}
              </AlertTitle>
              <AlertDescription>
                <p>Periksa koneksi, lalu muat ulang daftar.</p>
                <Button variant="outline" size="sm" disabled={isFetching} onClick={onRefresh}>Muat Ulang Daftar</Button>
              </AlertDescription>
            </Alert>
          )}
          {isLoading ? (
            <TableSkeleton />
          ) : items.length > 0 ? (
            <DataTable
              renderToolbar={toolbar}
              tableId={isTrash ? `item-${type}-trash-table` : `item-${type}-table`}
              columns={columns}
              data={items}
              page={state.page}
              pageSize={state.take}
              total={total ?? 0}
              onPageChange={state.setPage}
              onPageSizeChange={state.setPageSize}
              enableMultiSelect={!isTrash}
              rowSelection={isTrash ? undefined : selection.rowSelection}
              onRowSelectionChange={isTrash ? undefined : selection.onRowSelectionChange}
              getRowId={(row: ResponseItemDTO) => row.id}
            />
          ) : !isError && (
            <ItemEmptyState type={type} kind={emptyKindOf(state)} onReset={state.resetFilters}
              onCreate={canWrite ? onCreate : undefined} />
          )}
        </CardContent>
      </Card>

      <ItemBulkStatusDialog
        open={statusIds !== null}
        onOpenChange={(open) => { if (!open) setStatusIds(null); }}
        count={statusIds?.length ?? 0}
        isPending={actions.bulkStatus.isPending}
        onSubmit={(status: ItemStatus) => actions.bulkStatus.mutateAsync({ ids: statusIds ?? [], status })}
      />

      {confirm && (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open) setConfirm(null); }}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          variant={confirm.variant}
          onConfirm={confirm.run}
        />
      )}
    </div>
  );
}
