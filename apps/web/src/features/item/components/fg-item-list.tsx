import { useNavigate } from "@tanstack/react-router";
import { RequestReportFgItemSchema } from "@erp/shared/item/item.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { openCreatePanel, openEditPanel } from "@/features/item/fg/builder/builder-search";
import { FgBuilderPanelHost } from "@/features/item/fg/builder/components/fg-builder-panel-host";
import { useActionFgItem, useActionFgItemReport, useActionFgPlanPurchase, useFgItems, useFgTrashTotal } from "@/features/item/fg/use.fg";
import { useItemRefreshNotice } from "@/features/item/item-refresh-notice";
import { PERMISSIONS } from "@/shared/permissions";
import { ItemListScreen, type ItemListReport } from "./item-list-screen";
import type { ItemListState } from "./item-list-state";

/** FG list container: reads the Finish Goods hooks and hands the data to the shared screen. */
export function FgItemList({ state }: { state: ItemListState }) {
  // Tambah and Ubah open the FG Builder side panel through the URL (BR19). The list filters stay.
  const navigate = useNavigate({ from: "/item/fg/" });
  const list = useFgItems(state.query);
  // A confirmed save whose refetch failed shows its notice here, and the generic list error waits (DS-M07).
  const refresh = useItemRefreshNotice(() => list.refetch());
  // The whole Trash count is read only while a filter narrows Sampah (DS-B06).
  const trashCount = useFgTrashTotal(state.view === "trash" && state.hasFilters);
  const actions = useActionFgItem();
  const planPurchase = useActionFgPlanPurchase();
  const report = useActionFgItemReport();
  // The shared screen sends one request shape; the FG schema checks it for the FG columns.
  const fgReport: ItemListReport = {
    isPending: report.isPending,
    exportCsv: (body) => report.exportCsv(RequestReportFgItemSchema.parse(body)),
    printPdf: (body) => report.printPdf(RequestReportFgItemSchema.parse(body)),
  };

  // FG items are created and edited only in the FG Builder side panel, opened by the URL (BR19).
  return (
    <>
      <ItemListScreen
        type="fg"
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
        bulkPlanPurchase={planPurchase.bulkPlanPurchase}
        report={fgReport}
        headerAction={(
          <Can perm={PERMISSIONS.item.fgWrite}>
            <Button onClick={() => void navigate({ search: openCreatePanel })}>Tambah</Button>
          </Can>
        )}
        onCreate={() => void navigate({ search: openCreatePanel })}
        onEdit={(row) => void navigate({ search: openEditPanel(row.id) })}
      />
      <FgBuilderPanelHost onSavedRefreshFailed={refresh.reportSavedRefreshFailed} />
    </>
  );
}
