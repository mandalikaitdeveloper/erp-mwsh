import { useState, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import { Link } from "@tanstack/react-router";
import {
  type BulkOthersItemDTO, type BulkPlanPurchaseItemDTO, type BulkStatusItemDTO, type ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { cleanTrashDescription } from "@/features/item/item-messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar, ToolbarMenuItem } from "@/components/ui/table/list-report-toolbar";
import { ReportButtons, type ReportScope } from "@/components/ui/table/report-buttons";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { usePermissions } from "@/features/auth/use.permissions";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { formatNumber } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import {
  ITEM_ENTITY_LABEL, ITEM_LIST_TITLE, ITEM_VIEW_TABS, sentenceCase, type ItemListType,
} from "./item-labels";
import type { ItemListState, ItemReportQuery } from "./item-list-state";
import { ItemEmptyState, type ItemEmptyKind } from "./item-empty-state";
import { ItemMassEditSheet, sharedItemValue, type MassEditChange, type MassEditTarget } from "./item-mass-edit-sheet";
import { ItemTrashConfirm, type TrashRecipeNote } from "./item-trash-confirm";
import { ItemFilterRow } from "./item-filter-row";
import type { ItemReportColumnKey } from "./item-report-columns";
import { fgPrintKeys, itemCsvKeys, rmPrintKeys } from "./item-report-keys";
import { ItemColumns } from "./table/columns";
import type { ItemRowTarget } from "./table/row-actions";

export interface ItemListActions {
  trash: { mutateAsync: (target: { id: string; sku: string; recipe?: { version: number } }) => Promise<unknown>; isPending: boolean };
  restore: { mutateAsync: (target: { id: string; sku: string }) => Promise<unknown>; isPending: boolean };
  permanentDelete: { mutateAsync: (target: { id: string; sku: string }) => Promise<unknown>; isPending: boolean };
  cleanTrash: { mutateAsync: () => Promise<unknown>; isPending: boolean };
  bulkStatus: { mutateAsync: (body: BulkStatusItemDTO) => Promise<unknown>; isPending: boolean };
  bulkOthers: { mutateAsync: (body: BulkOthersItemDTO) => Promise<unknown>; isPending: boolean };
}

/** One shape serves the FG and the RM report request (N7). The columns follow the visible table columns (BR5). */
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
  /** The notice of a confirmed save whose list refetch failed (DS-M07). It shows above the table. */
  refreshNotice?: ReactNode;
  actions: ItemListActions;
  report: ItemListReport;
  /** The create action of the header. The container sets its permission gate. Sampah hides it. */
  headerAction?: ReactNode;
  /** Opens the create flow from the no-item state, as a secondary Tambah (DS-B01). */
  onCreate?: () => void;
  /** Opens the edit flow of a row. Sampah has no edit action. */
  onEdit?: (row: ResponseItemDTO) => void;
  /** The bulk Rencanakan Pembelian action. Only the FG list passes it, so only FG offers the action (BR10). */
  bulkPlanPurchase?: { mutateAsync: (body: BulkPlanPurchaseItemDTO) => Promise<unknown>; isPending: boolean };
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
  type, state, items, total, trashTotal, isLoading, isError, isFetching, onRefresh, refreshNotice, actions, report, headerAction,
  onCreate, onEdit, bulkPlanPurchase,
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
  // BR5: the RM list offers Ubah Others only while RM Issuance is on. The FG list always offers it.
  const rmIssuanceEnabled = useRmIssuanceEnabled();
  const canBulkOthers = type === "fg" || rmIssuanceEnabled;

  const selection = useTableReportSelection({
    actor: user?.id ?? null,
    dataset: `item.${type}`,
    query: state.reportQuery,
  });
  // The report columns follow the visible table columns (BR5). Both report buttons wait for the first report of the table.
  const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
  const printKeys = visibleColumnIds === undefined
    ? undefined
    : (type === "fg" ? fgPrintKeys(visibleColumnIds) : rmPrintKeys(visibleColumnIds));
  const csvKeys = printKeys === undefined ? undefined : itemCsvKeys(type, printKeys);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  // The row whose Hapus confirm is open. Null means closed.
  const [trashTarget, setTrashTarget] = useState<ItemRowTarget | null>(null);
  // The mass-edit side panel for Ubah Status or Ubah Others, for the selection or one row. Null means closed.
  const [massEdit, setMassEdit] = useState<MassEditTarget | null>(null);

  // The current value of the selected rows comes from the rows on screen; a row not on screen counts as mixed.
  const openStatus = (ids: string[]) => setMassEdit({
    kind: "status",
    ids,
    current: sharedItemValue(ids, items, (item) => item.status),
  });
  const openOthers = (ids: string[]) => setMassEdit({
    kind: "others",
    ids,
    current: sharedItemValue(ids, items, (item) => item.is_others),
  });
  const openPlan = (ids: string[]) => setMassEdit({
    kind: "plan",
    ids,
    current: sharedItemValue(ids, items, (item) => item.plan_purchase ?? false),
  });
  const sendChange = (change: MassEditChange): Promise<unknown> => {
    if (change.kind === "status") return actions.bulkStatus.mutateAsync({ ids: change.ids, status: change.status });
    if (change.kind === "others") return actions.bulkOthers.mutateAsync({ ids: change.ids, is_others: change.isOthers });
    if (!bulkPlanPurchase) return Promise.reject(new Error("Rencanakan Pembelian tidak tersedia di daftar ini."));
    return bulkPlanPurchase.mutateAsync({ ids: change.ids, plan_purchase: change.planPurchase });
  };
  // A changed row can leave this view. Its selection must not reach the next bulk action, so a success clears it.
  // A failed change throws before the clear, and the selection stays for a retry.
  const applyMassEdit = async (change: MassEditChange) => {
    await sendChange(change);
    selection.clearSelection();
  };

  const askPermanentDelete = (row: ItemRowTarget) => setConfirm({
    title: `Hapus permanen ${entityNoun} ${row.sku}?`,
    description: `"${row.name}" dihapus dari Sampah. SKU-nya bisa dipakai lagi.`,
    confirmLabel: "Hapus Permanen",
    variant: "destructive",
    run: async () => { await actions.permanentDelete.mutateAsync({ id: row.id, sku: row.sku }); },
  });

  const askTrash = (row: ItemRowTarget) => setTrashTarget(row);

  // An FG row with recipe lines has the recipe question. A row without lines, or a user without the read key, has none (BR36).
  const trashRecipeOf = (row: ItemRowTarget): TrashRecipeNote | null => (
    type === "fg" && row.recipe_line_count
      ? { lineCount: row.recipe_line_count, canDelete: has(PERMISSIONS.production.recipeWrite) }
      : null
  );

  // A reversible action runs at once without a confirmation (DS-M03). The hook shows the error toast.
  const restoreRow = (row: ItemRowTarget) => {
    void actions.restore.mutateAsync({ id: row.id, sku: row.sku }).catch(() => undefined);
  };

  const allBody = (columns: ItemReportColumnKey[]): ItemReportRequest => ({ scope: "ALL", columns, query: state.reportQuery });
  const selectedBody = (columns: ItemReportColumnKey[]): ItemReportRequest => ({
    scope: "SELECTED",
    selected_ids: selection.selectedIds,
    columns,
    query: state.reportQuery,
  });
  const exportReport = (scope: ReportScope) => {
    if (csvKeys) void report.exportCsv(scope === "SELECTED" ? selectedBody(csvKeys) : allBody(csvKeys));
  };
  const printReport = (scope: ReportScope) => {
    if (printKeys) void report.printPdf(scope === "SELECTED" ? selectedBody(printKeys) : allBody(printKeys));
  };

  const columns = ItemColumns({
    type,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
    onSort: state.onSort,
    isTrash,
    canDelete,
    canWrite,
    onEdit: isTrash || !canWrite ? undefined : onEdit,
    onChangeStatus: (row: ItemRowTarget) => openStatus([row.id]),
    onTrash: askTrash,
    onRestore: restoreRow,
    onDeletePermanent: askPermanentDelete,
  });

  const trashDescription = cleanTrashDescription(formatNumber(trashCount), entityNoun, state.hasFilters);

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
      reports={(
        <ReportButtons
          selectedCount={selection.selectedCount}
          isPending={report.isPending}
          printDisabled={printKeys === undefined}
          canCsv={has(perms.read)}
          canPrint={has(perms.read)}
          onCsv={exportReport}
          onPrint={printReport}
        />
      )}
      selectionMenu={canWrite && !isTrash && (
        <>
          <ToolbarMenuItem afterMenuClose={() => openStatus(selection.selectedIds)}>Ubah Status</ToolbarMenuItem>
          {canBulkOthers && (
            <ToolbarMenuItem afterMenuClose={() => openOthers(selection.selectedIds)}>Ubah Others</ToolbarMenuItem>
          )}
          {bulkPlanPurchase && (
            <ToolbarMenuItem afterMenuClose={() => openPlan(selection.selectedIds)}>Rencanakan Pembelian</ToolbarMenuItem>
          )}
        </>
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
          {refreshNotice}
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
              onVisibleColumnIdsChange={setVisibleColumnIds}
              getRowId={(row: ResponseItemDTO) => row.id}
            />
          ) : !isError && (
            <ItemEmptyState type={type} kind={emptyKindOf(state)} onReset={state.resetFilters}
              onCreate={canWrite ? onCreate : undefined} />
          )}
        </CardContent>
      </Card>

      <ItemMassEditSheet
        target={massEdit}
        isPending={actions.bulkStatus.isPending || actions.bulkOthers.isPending || (bulkPlanPurchase?.isPending ?? false)}
        onClose={() => setMassEdit(null)}
        onApply={applyMassEdit}
      />

      {trashTarget && (
        <ItemTrashConfirm
          noun={entityNoun}
          row={trashTarget}
          recipe={trashRecipeOf(trashTarget)}
          onTrash={(recipe) => actions.trash.mutateAsync(
            recipe ? { id: trashTarget.id, sku: trashTarget.sku, recipe } : { id: trashTarget.id, sku: trashTarget.sku },
          )}
          onReload={onRefresh}
          onClose={() => setTrashTarget(null)}
        />
      )}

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
