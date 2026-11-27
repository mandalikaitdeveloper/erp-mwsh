import { useState } from "react";
import { RequestReportRmItemSchema, type ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";
import { RmItemFormSheet } from "@/features/item/rm/components/rm-item-form-sheet";
import { useItemRefreshNotice } from "@/features/item/item-refresh-notice";
import { useActionRmItem, useActionRmItemReport, useRmItems, useRmTrashTotal } from "@/features/item/rm/use.rm";
import { ItemListScreen, type ItemListReport } from "./item-list-screen";
import type { ItemListState } from "./item-list-state";

interface RmPanelState {
  /** True while the RM side panel is open. */
  open: boolean;
  /** The row being edited, or null for a new item. */
  item: ResponseItemDTO | null;
}

/** RM list container. Tambah and the row Ubah action open the RM create and edit side panel (BR19). */
export function RmItemList({ state }: { state: ItemListState }) {
  const list = useRmItems(state.query);
  // A confirmed save whose refetch failed shows its notice here, and the generic list error waits (DS-M07).
  const refresh = useItemRefreshNotice(() => list.refetch());
  // The whole Trash count is read only while a filter narrows Sampah (DS-B06).
  const trashCount = useRmTrashTotal(state.view === "trash" && state.hasFilters);
  const actions = useActionRmItem();
  const report = useActionRmItemReport();
  // The shared screen sends one request shape; the RM schema checks it for the RM columns.
  const rmReport: ItemListReport = {
    isPending: report.isPending,
    exportCsv: (body) => report.exportCsv(RequestReportRmItemSchema.parse(body)),
    printPdf: (body) => report.printPdf(RequestReportRmItemSchema.parse(body)),
  };
  const [panel, setPanel] = useState<RmPanelState>({ open: false, item: null });
  const openCreate = () => setPanel({ open: true, item: null });

  return (
    <>
      <ItemListScreen
        type="rm"
        state={state}
        items={list.data?.items ?? []}
        total={list.data?.total}
        trashTotal={state.hasFilters ? trashCount.data?.total : list.data?.total}
        isLoading={list.isLoading}
        isError={list.isError && !refresh.failed}
        isFetching={list.isFetching}
        onRefresh={() => void list.refetch()}
        refreshNotice={refresh.notice}
        actions={actions}
        report={rmReport}
        headerAction={(
          <Can perm={PERMISSIONS.item.rmWrite}>
            <Button onClick={openCreate}>Tambah</Button>
          </Can>
        )}
        onCreate={openCreate}
        onEdit={(row) => setPanel({ open: true, item: row })}
      />
      {panel.open && (
        <RmItemFormSheet
          key={panel.item?.id ?? "create"}
          item={panel.item}
          onClose={() => setPanel({ open: false, item: null })}
          onSavedRefreshFailed={refresh.reportSavedRefreshFailed}
        />
      )}
    </>
  );
}
