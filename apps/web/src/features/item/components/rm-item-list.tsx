import { useActionRmItem, useActionRmItemReport, useRmItems } from "@/features/item/rm/use.rm";
import { ItemListScreen } from "./item-list-screen";
import type { ItemListState } from "./item-list-state";

/** RM list container. Its Tambah and Edit actions wait for the RM dialog (plan T17). */
export function RmItemList({ state }: { state: ItemListState }) {
  const list = useRmItems(state.query);
  const actions = useActionRmItem();
  const report = useActionRmItemReport();

  return (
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
    />
  );
}
