import { useState } from "react";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";
import { RmItemFormDialog } from "@/features/item/rm/components/rm-item-form-dialog";
import { useActionRmItem, useActionRmItemReport, useRmItems } from "@/features/item/rm/use.rm";
import { ItemListScreen } from "./item-list-screen";
import type { ItemListState } from "./item-list-state";

interface RmDialogState {
  open: boolean;
  /** The row being edited, or null for a new item. It stays set while the dialog closes. */
  item: ResponseItemDTO | null;
}

/** RM list container. Tambah and the row Ubah action open the RM create and edit dialog (BR19). */
export function RmItemList({ state }: { state: ItemListState }) {
  const list = useRmItems(state.query);
  const actions = useActionRmItem();
  const report = useActionRmItemReport();
  const [dialog, setDialog] = useState<RmDialogState>({ open: false, item: null });

  return (
    <>
      <ItemListScreen
        type="rm"
        state={state}
        items={list.data?.items ?? []}
        total={list.data?.total}
        isLoading={list.isLoading}
        isError={list.isError}
        isFetching={list.isFetching}
        onRefresh={() => void list.refetch()}
        actions={actions}
        report={report}
        headerAction={(
          <Can perm={PERMISSIONS.item.rmWrite}>
            <Button onClick={() => setDialog({ open: true, item: null })}>Tambah</Button>
          </Can>
        )}
        onEdit={(row) => setDialog({ open: true, item: row })}
      />
      <RmItemFormDialog
        open={dialog.open}
        item={dialog.item}
        onOpenChange={(open) => setDialog((prev) => ({ ...prev, open }))}
      />
    </>
  );
}
